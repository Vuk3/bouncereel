import { CLIP_DAYS_DEFAULT, CLIP_DAYS_MAX, CLIP_DAYS_MIN, type SettingChange, type BattleSummary, type MatchSummary, type NewVideo, type Platform, type Post, type VideoClip, type VideoDetail, type VideoSummary, type VideoTexts } from '../shared/api.ts';
import { cleanSchedule, DEFAULT_SCHEDULE, scheduleProblem, type Schedule } from '../shared/schedule.ts';
import type { PostLink } from '../shared/links.ts';

// Every D1 query of the video library, and the mappers from rows (migrations/0001_initial.sql,
// 0002_accounts.sql, 0007_video_texts.sql, 0011_flag_battle.sql, 0012_goal_rush.sql, 0018_video_clips.sql) to the API's shapes
// (shared/api.ts).
// Handlers never write SQL themselves.
//
// Every query names the account (`user_id`): a video or link of another account is not found,
// exactly like one that does not exist, so no answer tells one from the other.

interface VideoRow {
  id: number;
  game: string;
  recorded_at: string;
  title: string;
  file_name: string;
  format: string;
  seconds: number;
  stopped_early: number;
  video_length: number;
  seed: string;
  app_version: string;
  a_name: string | null;
  a_sequence: string | null;
  a_special: string | null;
  b_name: string | null;
  b_sequence: string | null;
  b_special: string | null;
  winner: 'a' | 'b' | null;
  margin: number | null;
  lead_changes: number | null;
  /** An Arena Clash's BattleSummary as JSON; NULL for the other games. */
  battle: string | null;
  /** A Goal Rush's MatchSummary as JSON; NULL for the other games (not `match`, an SQLite operator). */
  match_result: string | null;
  has_texts: number;
  a_color: unknown;
  b_color: unknown;
  clip_at: string | null;
  clip_bytes: number | null;
}

interface PostRow {
  video_id: number;
  platform: Platform;
  url: string | null;
  external_id: string | null;
  added_at: string;
}

/**
 * Everything but `config` and `texts`, which only the single-video read needs: parsing them for
 * every row of a long list would not fit the Worker's CPU time (worker/CLAUDE.md). The balls'
 * colours for the list's thumbnails are read out of the config by D1 (json_extract), whose time is
 * not the Worker's.
 */
const SUMMARY_COLUMNS = `id, game, recorded_at, title, file_name, format, seconds, stopped_early, video_length, seed,
  app_version, a_name, a_sequence, a_special, b_name, b_sequence, b_special, winner, margin, lead_changes, battle, match_result,
  texts IS NOT NULL AS has_texts, json_extract(config, '$.a.color') AS a_color, json_extract(config, '$.b.color') AS b_color, clip_at, clip_bytes`;
const POST_COLUMNS = 'video_id, platform, url, external_id, added_at';

function toPost(row: PostRow): Post {
  return { platform: row.platform, url: row.url, externalId: row.external_id, addedAt: row.added_at };
}

function toSummary(row: VideoRow, posts: Post[], now: Date, clipDays: number): VideoSummary {
  return {
    id: row.id,
    game: row.game,
    recordedAt: row.recorded_at,
    title: row.title,
    fileName: row.file_name,
    format: row.format,
    seconds: row.seconds,
    stoppedEarly: row.stopped_early === 1,
    videoLength: row.video_length,
    seed: row.seed,
    appVersion: row.app_version,
    race:
      row.game === 'ball-race'
        ? {
            a: { name: row.a_name ?? '', sequence: row.a_sequence ?? '', special: row.a_special ?? '' },
            b: { name: row.b_name ?? '', sequence: row.b_sequence ?? '', special: row.b_special ?? '' },
            winner: row.winner,
            margin: row.margin,
            leadChanges: row.lead_changes ?? 0,
          }
        : null,
    // A hundred bytes of JSON a row, unlike the config: parsing it for the whole list costs nothing.
    battle: row.game === 'arena-clash' && row.battle ? (JSON.parse(row.battle) as BattleSummary) : null,
    match: row.game === 'goal-rush' && row.match_result ? (JSON.parse(row.match_result) as MatchSummary) : null,
    colors: row.game === 'ball-race' && typeof row.a_color === 'string' && typeof row.b_color === 'string' ? { a: row.a_color, b: row.b_color } : null,
    posts,
    hasTexts: row.has_texts === 1,
    clip: toClip(row.clip_at, row.clip_bytes, now, clipDays),
  };
}

/** An account's videos, newest first, each with its posts. Two queries, whatever the count. */
export async function selectVideos(db: D1Database, userId: number, now: Date): Promise<VideoSummary[]> {
  const [videos, posts, clipDays] = await Promise.all([
    db.prepare(`SELECT ${SUMMARY_COLUMNS} FROM videos WHERE user_id = ?1 ORDER BY recorded_at DESC, id DESC`).bind(userId).all<VideoRow>(),
    db.prepare(`SELECT ${POST_COLUMNS} FROM posts WHERE user_id = ?1 ORDER BY platform`).bind(userId).all<PostRow>(),
    selectClipDays(db),
  ]);
  const byVideo = new Map<number, Post[]>();
  for (const row of posts.results) {
    const list = byVideo.get(row.video_id) ?? [];
    list.push(toPost(row));
    byVideo.set(row.video_id, list);
  }
  return videos.results.map((row) => toSummary(row, byVideo.get(row.id) ?? [], now, clipDays));
}

/** A video's file on the server, while its days last: after that it is gone, whatever the bucket still holds until the next sweep (files.ts). */
function toClip(at: string | null, bytes: number | null, now: Date, days: number): VideoClip | null {
  if (!at || bytes === null) return null;
  const expires = Date.parse(at) + days * 86_400_000;
  return expires > now.getTime() ? { uploadedAt: at, expiresAt: new Date(expires).toISOString(), bytes } : null;
}

export async function selectVideo(db: D1Database, id: number, userId: number, now: Date): Promise<VideoDetail | null> {
  const [video, posts, clipDays] = await Promise.all([
    db
      .prepare(`SELECT ${SUMMARY_COLUMNS}, config, texts FROM videos WHERE id = ?1 AND user_id = ?2`)
      .bind(id, userId)
      .first<VideoRow & { config: string; texts: string | null }>(),
    db.prepare(`SELECT ${POST_COLUMNS} FROM posts WHERE video_id = ?1 AND user_id = ?2 ORDER BY platform`).bind(id, userId).all<PostRow>(),
    selectClipDays(db),
  ]);
  if (!video) return null;
  return {
    ...toSummary(video, posts.results.map(toPost), now, clipDays),
    config: JSON.parse(video.config),
    texts: video.texts ? (JSON.parse(video.texts) as VideoTexts) : null,
  };
}

/** Records that a video's file is on the server for `days`; null when the account has no such video (deleted while it went up). */
export async function updateClip(db: D1Database, id: number, userId: number, now: Date, bytes: number, days: number): Promise<VideoClip | null> {
  const at = now.toISOString();
  const result = await db.prepare('UPDATE videos SET clip_at = ?1, clip_bytes = ?2 WHERE id = ?3 AND user_id = ?4').bind(at, bytes, id, userId).run();
  return result.meta.changes > 0 ? toClip(at, bytes, now, days) : null;
}

/** Forgets a video's file: one that replaced it was refused and deleted (files.ts finishClip), taking the old one's place in the bucket with it. */
export async function clearClip(db: D1Database, id: number, userId: number): Promise<void> {
  await db.prepare('UPDATE videos SET clip_at = NULL, clip_bytes = NULL WHERE id = ?1 AND user_id = ?2').bind(id, userId).run();
}

// ── The Publishing page's settings (migrations/0020_site_settings.sql) ─────

/** A stored value as a number of days: a whole number within the Publishing page's range, else none (the default stands). */
function storedClipDays(value: string | null | undefined): number | null {
  const days = Number(value);
  return value != null && Number.isInteger(days) && days >= CLIP_DAYS_MIN && days <= CLIP_DAYS_MAX ? days : null;
}

/** How many days a recording stays on the server: what a superadmin set, else CLIP_DAYS_DEFAULT. Read per request, so a change counts at once. */
export async function selectClipDays(db: D1Database): Promise<number> {
  const value = await db.prepare("SELECT value FROM site_settings WHERE key = 'clip_days'").first<string>('value');
  return storedClipDays(value) ?? CLIP_DAYS_DEFAULT;
}

/** The Publishing page's settings with who set each last; a setting without a row, or one that does not read, is its default. */
export async function selectPublishingSettings(db: D1Database): Promise<{ clipDays: number; clipDaysChange: SettingChange; schedule: Schedule; scheduleChange: SettingChange }> {
  const { results } = await db
    .prepare(
      `SELECT s.key, s.value, s.updated_at,
              COALESCE(NULLIF(TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')), ''), u.email) AS updated_by
         FROM site_settings s LEFT JOIN users u ON u.id = s.user_id
        WHERE s.key IN ('clip_days', 'schedule')`,
    )
    .all<{ key: string; value: string; updated_at: string; updated_by: string | null }>();
  const rows = new Map(results.map((r) => [r.key, r]));
  const none: SettingChange = { updatedAt: null, updatedBy: null };
  const change = (key: string): SettingChange => {
    const row = rows.get(key);
    return row ? { updatedAt: row.updated_at, updatedBy: row.updated_by } : none;
  };
  const clipDays = storedClipDays(rows.get('clip_days')?.value);
  const schedule = storedSchedule(rows.get('schedule')?.value);
  return {
    clipDays: clipDays ?? CLIP_DAYS_DEFAULT,
    clipDaysChange: clipDays === null ? none : change('clip_days'),
    schedule: schedule ?? DEFAULT_SCHEDULE,
    scheduleChange: schedule === null ? none : change('schedule'),
  };
}

/** A stored schedule: JSON that passes the page's own check (shared/schedule.ts), else none (the default stands). */
function storedSchedule(value: string | undefined): Schedule | null {
  if (!value) return null;
  try {
    const schedule = JSON.parse(value) as Schedule;
    return scheduleProblem(schedule) === null ? cleanSchedule(schedule) : null;
  } catch {
    return null;
  }
}

function setSetting(db: D1Database, key: string, value: string, userId: number, now: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO site_settings (key, value, updated_at, user_id) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, user_id = excluded.user_id`,
    )
    .bind(key, value, now, userId);
}

/** Sets how many days a recording stays, and says who did. */
export function setClipDays(db: D1Database, days: number, userId: number, now: string): D1PreparedStatement {
  return setSetting(db, 'clip_days', String(days), userId, now);
}

/** Sets the clips a day and their windows, and says who did. */
export function setSchedule(db: D1Database, schedule: Schedule, userId: number, now: string): D1PreparedStatement {
  return setSetting(db, 'schedule', JSON.stringify(cleanSchedule(schedule)), userId, now);
}

/**
 * An account's videos with a file on their row, oldest take first, with the platforms each is
 * marked posted on: the Publishing page keeps those whose file the bucket still has. Two queries.
 */
export async function selectClipRows(db: D1Database, userId: number): Promise<{ id: number; title: string; game: string; recordedAt: string; uploadedAt: string; bytes: number; hasTexts: boolean; posted: Platform[] }[]> {
  const [videos, posts] = await Promise.all([
    db
      .prepare(
        `SELECT id, title, game, recorded_at, clip_at, clip_bytes, texts IS NOT NULL AS has_texts
           FROM videos WHERE user_id = ?1 AND clip_at IS NOT NULL ORDER BY recorded_at, id`,
      )
      .bind(userId)
      .all<{ id: number; title: string; game: string; recorded_at: string; clip_at: string; clip_bytes: number | null; has_texts: number }>(),
    db
      .prepare('SELECT video_id, platform FROM posts WHERE user_id = ?1 AND video_id IN (SELECT id FROM videos WHERE user_id = ?1 AND clip_at IS NOT NULL)')
      .bind(userId)
      .all<{ video_id: number; platform: Platform }>(),
  ]);
  const posted = new Map<number, Platform[]>();
  for (const p of posts.results) posted.set(p.video_id, [...(posted.get(p.video_id) ?? []), p.platform]);
  return videos.results.map((v) => ({
    id: v.id,
    title: v.title,
    game: v.game,
    recordedAt: v.recorded_at,
    uploadedAt: v.clip_at,
    bytes: v.clip_bytes ?? 0,
    hasTexts: v.has_texts === 1,
    posted: posted.get(v.id) ?? [],
  }));
}

/**
 * The accounts with a recording on its row, so the Publishing page's Refresh can bring each one's
 * rows in line with the bucket. Only a superadmin's videos ever have one (the clip routes are
 * /api/admin/*). It reads ids alone, across accounts, as the admin overview's counts do; each write
 * after it names its account.
 */
export async function selectClipAccounts(db: D1Database): Promise<number[]> {
  const { results } = await db.prepare('SELECT DISTINCT user_id FROM videos WHERE clip_at IS NOT NULL AND user_id IS NOT NULL').all<{ user_id: number }>();
  return results.map((r) => r.user_id);
}

/**
 * Makes an account's rows say what the bucket holds, after a sweep (files.ts sweepClips): a video
 * whose MP4 is not among `kept` forgets its file (clip_at and clip_bytes back to NULL). Without it a
 * file swept past its days would show again as on the server, and be counted, once the days are
 * raised. A row stamped after `now`, the sweeping request's time (a take that finished after it
 * began), is left alone; one finishing in the moment between the list and this update would lose its
 * mark, and the Videos page would simply send its file again.
 */
export async function forgetMissingClips(db: D1Database, userId: number, kept: number[], now: Date): Promise<void> {
  await db
    .prepare(
      `UPDATE videos SET clip_at = NULL, clip_bytes = NULL
        WHERE user_id = ?1 AND clip_at IS NOT NULL AND clip_at <= ?2 AND id NOT IN (SELECT value FROM json_each(?3))`,
    )
    .bind(userId, now.toISOString(), JSON.stringify(kept))
    .run();
}

/** What publishing a video to a platform needs to know: its texts, its file while its days last, and its post there if it has one. */
export async function selectForPublish(
  db: D1Database,
  id: number,
  userId: number,
  platform: Platform,
  now: Date,
): Promise<{ texts: VideoTexts | null; clip: VideoClip | null; posted: Post | null } | null> {
  const [video, post, clipDays] = await Promise.all([
    db.prepare('SELECT texts, clip_at, clip_bytes FROM videos WHERE id = ?1 AND user_id = ?2').bind(id, userId).first<{ texts: string | null; clip_at: string | null; clip_bytes: number | null }>(),
    db.prepare(`SELECT ${POST_COLUMNS} FROM posts WHERE video_id = ?1 AND user_id = ?2 AND platform = ?3`).bind(id, userId, platform).first<PostRow>(),
    selectClipDays(db),
  ]);
  if (!video) return null;
  return {
    texts: video.texts ? (JSON.parse(video.texts) as VideoTexts) : null,
    clip: toClip(video.clip_at, video.clip_bytes, now, clipDays),
    posted: post ? toPost(post) : null,
  };
}

/** Replaces a video's texts for posting; false when the account has no such video. */
export async function updateTexts(db: D1Database, id: number, userId: number, texts: VideoTexts): Promise<boolean> {
  const result = await db.prepare('UPDATE videos SET texts = ?1 WHERE id = ?2 AND user_id = ?3').bind(JSON.stringify(texts), id, userId).run();
  return result.meta.changes > 0;
}

export async function videoExists(db: D1Database, id: number, userId: number): Promise<boolean> {
  return (await db.prepare('SELECT 1 FROM videos WHERE id = ?1 AND user_id = ?2').bind(id, userId).first()) !== null;
}

export async function countVideos(db: D1Database, userId: number): Promise<number> {
  return (await db.prepare('SELECT COUNT(*) AS n FROM videos WHERE user_id = ?1').bind(userId).first<number>('n')) ?? 0;
}

/**
 * Adds a video to the account's library; null when the library already holds `limit` videos.
 * The count is checked inside the INSERT, so two saves at once cannot both take the last place.
 */
export async function insertVideo(db: D1Database, video: NewVideo, userId: number, limit: number | null): Promise<number | null> {
  // A race fills the race's columns, a battle and a match their one each: the other games' stay NULL.
  const race = video.game === 'ball-race' ? video.race : null;
  const battle = video.game === 'arena-clash' ? JSON.stringify(video.battle) : null;
  const match = video.game === 'goal-rush' ? JSON.stringify(video.match) : null;
  const row = await db
    .prepare(
      `INSERT INTO videos (user_id, game, recorded_at, title, file_name, format, seconds, stopped_early, video_length, seed, config,
        app_version, a_name, a_sequence, a_special, b_name, b_sequence, b_special, winner, margin, lead_changes, battle, match_result)
       SELECT ?21, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?23, ?24
        WHERE ?22 IS NULL OR (SELECT COUNT(*) FROM videos WHERE user_id = ?21) < ?22
       RETURNING id`,
    )
    .bind(
      video.game,
      video.recordedAt,
      video.title,
      video.fileName,
      video.format,
      video.seconds,
      video.stoppedEarly ? 1 : 0,
      video.videoLength,
      video.seed,
      JSON.stringify(video.config),
      video.appVersion,
      race?.a.name ?? null,
      race?.a.sequence ?? null,
      race?.a.special ?? null,
      race?.b.name ?? null,
      race?.b.sequence ?? null,
      race?.b.special ?? null,
      race?.winner ?? null,
      race?.margin ?? null,
      race?.leadChanges ?? null,
      userId,
      limit,
      battle,
      match,
    )
    .first<{ id: number }>();
  return row?.id ?? null;
}

/**
 * Removes a video with its posts (ON DELETE CASCADE); null when the account has no such video,
 * else whether it had a file on the server, for the caller to delete.
 */
export async function deleteVideo(db: D1Database, id: number, userId: number): Promise<{ clip: boolean } | null> {
  const row = await db.prepare('DELETE FROM videos WHERE id = ?1 AND user_id = ?2 RETURNING clip_at').bind(id, userId).first<{ clip_at: string | null }>();
  return row ? { clip: row.clip_at !== null } : null;
}

/** The account's video that already has this post, if any: one published video belongs to one recording. */
export async function postOwner(db: D1Database, userId: number, platform: Platform, externalId: string): Promise<number | null> {
  const row = await db
    .prepare('SELECT video_id FROM posts WHERE user_id = ?1 AND platform = ?2 AND external_id = ?3')
    .bind(userId, platform, externalId)
    .first<{ video_id: number }>();
  return row?.video_id ?? null;
}

/** Marks a video posted on a platform, with its link or none, replacing what it had; the caller has checked the video is the account's. */
/** A video's posts, for deciding whether its file can go (routes/videos.ts releaseIfPublished). */
export async function selectPosts(db: D1Database, videoId: number, userId: number): Promise<Post[]> {
  const { results } = await db.prepare(`SELECT ${POST_COLUMNS} FROM posts WHERE video_id = ?1 AND user_id = ?2`).bind(videoId, userId).all<PostRow>();
  return results.map(toPost);
}

export async function upsertPost(db: D1Database, videoId: number, userId: number, platform: Platform, link: PostLink | null, now: Date): Promise<Post> {
  const row = await db
    .prepare(
      `INSERT INTO posts (video_id, user_id, platform, url, external_id, added_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (video_id, platform) DO UPDATE SET url = excluded.url, external_id = excluded.external_id, added_at = excluded.added_at
       RETURNING ${POST_COLUMNS}`,
    )
    .bind(videoId, userId, platform, link?.url ?? null, link?.externalId ?? null, now.toISOString())
    .first<PostRow>();
  if (!row) throw new Error('INSERT … RETURNING returned no post');
  return toPost(row);
}

export async function deletePost(db: D1Database, videoId: number, userId: number, platform: Platform): Promise<boolean> {
  const result = await db.prepare('DELETE FROM posts WHERE video_id = ?1 AND user_id = ?2 AND platform = ?3').bind(videoId, userId, platform).run();
  return result.meta.changes > 0;
}
