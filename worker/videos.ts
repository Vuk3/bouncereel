import { CLIP_DAYS_DEFAULT, CLIP_DAYS_MAX, CLIP_DAYS_MIN, PLATFORMS, type PublishJob, type SettingChange, type TikTokChoices, type TikTokEvery, type BattleSummary, type MatchSummary, type MergeSummary, type NewVideo, type Platform, type Post, type VideoClip, type VideoDetail, type VideoSummary, type VideoTexts } from '../shared/api.ts';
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
  /** A Mega Merge's MergeSummary as JSON; NULL for the other games. */
  merge_result: string | null;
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
  merge_result, texts IS NOT NULL AS has_texts, json_extract(config, '$.a.color') AS a_color, json_extract(config, '$.b.color') AS b_color, clip_at, clip_bytes`;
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
    merge: row.game === 'mega-merge' && row.merge_result ? (JSON.parse(row.merge_result) as MergeSummary) : null,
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
      .prepare(`SELECT ${SUMMARY_COLUMNS}, config, texts, tiktok_choices FROM videos WHERE id = ?1 AND user_id = ?2`)
      .bind(id, userId)
      .first<VideoRow & { config: string; texts: string | null; tiktok_choices: string | null }>(),
    db.prepare(`SELECT ${POST_COLUMNS} FROM posts WHERE video_id = ?1 AND user_id = ?2 ORDER BY platform`).bind(id, userId).all<PostRow>(),
    selectClipDays(db),
  ]);
  if (!video) return null;
  return {
    ...toSummary(video, posts.results.map(toPost), now, clipDays),
    config: JSON.parse(video.config),
    texts: video.texts ? (JSON.parse(video.texts) as VideoTexts) : null,
    tiktokSchedule: video.tiktok_choices ? (JSON.parse(video.tiktok_choices) as TikTokChoices) : null,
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
export async function selectPublishingSettings(db: D1Database): Promise<{
  clipDays: number;
  clipDaysChange: SettingChange;
  schedule: Schedule;
  scheduleChange: SettingChange;
  auto: { on: boolean; userId: number | null; change: SettingChange };
  tiktokEvery: TikTokEvery | null;
}> {
  const { results } = await db
    .prepare(
      `SELECT s.key, s.value, s.updated_at, s.user_id,
              COALESCE(NULLIF(TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')), ''), u.email) AS updated_by
         FROM site_settings s LEFT JOIN users u ON u.id = s.user_id
        WHERE s.key IN ('clip_days', 'schedule', 'auto_publish', 'tiktok_every')`,
    )
    .all<{ key: string; value: string; updated_at: string; user_id: number | null; updated_by: string | null }>();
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
    // Off until a superadmin turns it on; it publishes that superadmin's recordings.
    auto: { on: rows.get('auto_publish')?.value === 'on', userId: rows.get('auto_publish')?.user_id ?? null, change: change('auto_publish') },
    tiktokEvery: storedTikTokEvery(rows.get('tiktok_every')?.value),
  };
}

/** The stored TikTok choices for every clip; anything that does not read is none (each clip confirmed alone). */
function storedTikTokEvery(value: string | undefined): TikTokEvery | null {
  if (!value) return null;
  try {
    const v = JSON.parse(value) as TikTokEvery;
    return typeof v.privacy === 'string' && v.privacy ? v : null;
  } catch {
    return null;
  }
}

/** TikTok for every clip, set from the posting window ("Every clip like this"), or stopped (null: the row goes). */
export function setTikTokEvery(db: D1Database, every: TikTokEvery | null, userId: number, now: string): D1PreparedStatement {
  return every ? setSetting(db, 'tiktok_every', JSON.stringify(every), userId, now) : db.prepare("DELETE FROM site_settings WHERE key = 'tiktok_every'");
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

/** Turns automatic publishing on or off; the one who turns it on is whose recordings it publishes. */
export function setAutoPublishing(db: D1Database, on: boolean, userId: number, now: string): D1PreparedStatement {
  return setSetting(db, 'auto_publish', on ? 'on' : 'off', userId, now);
}

/**
 * The last turn the publisher has dealt with (posted, found nothing for, or missed), so each turn is
 * dealt with once; null before the first. Kept beside the settings, written by the publisher alone.
 */
export async function selectLastTurn(db: D1Database): Promise<string | null> {
  return db.prepare("SELECT value FROM site_settings WHERE key = 'publisher_last_turn'").first<string>('value');
}

export function setLastTurn(db: D1Database, at: string, userId: number | null, now: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO site_settings (key, value, updated_at, user_id) VALUES ('publisher_last_turn', ?1, ?2, ?3)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, user_id = excluded.user_id`,
    )
    .bind(at, now, userId);
}

/** Sets the clips a day and their windows, and says who did. */
export function setSchedule(db: D1Database, schedule: Schedule, userId: number, now: string): D1PreparedStatement {
  return setSetting(db, 'schedule', JSON.stringify(cleanSchedule(schedule)), userId, now);
}

/**
 * An account's videos with a file on their row, in the order automatic publishing takes them (the
 * places the owner set on the Publishing page first, then oldest take first: migrations/0027), with
 * the platforms each is marked posted on: the Publishing page keeps those whose file the bucket
 * still has. Two queries.
 */
export interface ClipRow {
  id: number;
  title: string;
  game: string;
  recordedAt: string;
  uploadedAt: string;
  bytes: number;
  hasTexts: boolean;
  posted: Platform[];
  auto: boolean;
  autoFailedAt: string | null;
  tiktokReady: boolean;
  /** Whether the owner gave it a place in the order (queue_rank); false while it goes by its take's time. */
  ranked: boolean;
}

export async function selectClipRows(db: D1Database, userId: number): Promise<ClipRow[]> {
  const [videos, posts] = await Promise.all([
    db
      .prepare(
        `SELECT id, title, game, recorded_at, clip_at, clip_bytes, texts IS NOT NULL AS has_texts,
                auto_off, auto_failed_at, tiktok_choices IS NOT NULL AS tiktok_ready, queue_rank IS NOT NULL AS ranked
           FROM videos WHERE user_id = ?1 AND clip_at IS NOT NULL ORDER BY queue_rank IS NULL, queue_rank, recorded_at, id`,
      )
      .bind(userId)
      .all<{
        id: number;
        title: string;
        game: string;
        recorded_at: string;
        clip_at: string;
        clip_bytes: number | null;
        has_texts: number;
        auto_off: number;
        auto_failed_at: string | null;
        tiktok_ready: number;
        ranked: number;
      }>(),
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
    auto: v.auto_off === 0,
    autoFailedAt: v.auto_failed_at,
    tiktokReady: v.tiktok_ready === 1,
    ranked: v.ranked === 1,
  }));
}

/**
 * The order automatic publishing takes an account's recordings in: `ids` get places 0, 1, 2… in
 * that order (the others keep theirs, and those with none go after, oldest take first); null clears
 * every place, back to the order of the takes. Only the account's own videos with a file change.
 */
export function setQueueOrder(db: D1Database, userId: number, ids: number[] | null): D1PreparedStatement[] {
  if (ids === null) return [db.prepare('UPDATE videos SET queue_rank = NULL WHERE user_id = ?1').bind(userId)];
  return ids.map((id, i) => db.prepare('UPDATE videos SET queue_rank = ?1 WHERE id = ?2 AND user_id = ?3 AND clip_at IS NOT NULL').bind(i, id, userId));
}

// ── Automatic publishing (migrations/0021_auto_publishing.sql, worker/publisher.ts) ─

/** The Publishing page's switch for one recording: off keeps it out of automatic publishing. Clears a failure either way, as Try again does. */
export async function setAutoOff(db: D1Database, id: number, userId: number, off: boolean): Promise<boolean> {
  const result = await db.prepare('UPDATE videos SET auto_off = ?1, auto_failed_at = NULL WHERE id = ?2 AND user_id = ?3').bind(off ? 1 : 0, id, userId).run();
  return result.meta.changes > 0;
}

/** Sets a recording aside after a failed automatic publish, so the next turn takes the next one. */
export function setAutoFailed(db: D1Database, id: number, userId: number, at: string): D1PreparedStatement {
  return db.prepare('UPDATE videos SET auto_failed_at = ?1 WHERE id = ?2 AND user_id = ?3').bind(at, id, userId);
}

/** A TikTok post confirmed ahead in the posting window (Schedule), or none. */
export async function setTikTokChoices(db: D1Database, id: number, userId: number, choices: TikTokChoices | null): Promise<boolean> {
  const result = await db
    .prepare('UPDATE videos SET tiktok_choices = ?1, auto_failed_at = NULL WHERE id = ?2 AND user_id = ?3')
    .bind(choices ? JSON.stringify(choices) : null, id, userId)
    .run();
  return result.meta.changes > 0;
}

/** What the publisher needs to post a recording at its turn: its texts, its TikTok choices and its posts (the file is looked at in the bucket). */
export async function selectForAuto(
  db: D1Database,
  id: number,
  userId: number,
): Promise<{ title: string; seconds: number; texts: VideoTexts | null; tiktok: TikTokChoices | null; bytes: number | null; posts: Post[] } | null> {
  const [video, posts] = await Promise.all([
    db
      .prepare('SELECT title, seconds, texts, tiktok_choices, clip_bytes FROM videos WHERE id = ?1 AND user_id = ?2')
      .bind(id, userId)
      .first<{ title: string; seconds: number; texts: string | null; tiktok_choices: string | null; clip_bytes: number | null }>(),
    selectPosts(db, id, userId),
  ]);
  if (!video) return null;
  return {
    title: video.title,
    seconds: video.seconds,
    texts: video.texts ? (JSON.parse(video.texts) as VideoTexts) : null,
    tiktok: video.tiktok_choices ? (JSON.parse(video.tiktok_choices) as TikTokChoices) : null,
    bytes: video.clip_bytes,
    posts,
  };
}

interface JobRow {
  id: number;
  video_id: number | null;
  user_id: number | null;
  title: string;
  platform: string | null;
  turn_at: string | null;
  state: PublishJob['state'];
  step: string;
  external: string | null;
  attempts: number;
  next_at: string;
  started_at: string;
  updated_at: string;
  url: string | null;
  message: string | null;
}

/** A step of the publisher's work as it keeps it: the row, read back. */
export interface Job {
  id: number;
  videoId: number | null;
  userId: number | null;
  title: string;
  platform: Platform | null;
  turnAt: string | null;
  state: PublishJob['state'];
  step: string;
  external: string | null;
  attempts: number;
  nextAt: string;
  startedAt: string;
}

function toJob(r: JobRow): Job {
  const platform = PLATFORMS.find((p) => p === r.platform) ?? null;
  return { id: r.id, videoId: r.video_id, userId: r.user_id, title: r.title, platform, turnAt: r.turn_at, state: r.state, step: r.step, external: r.external, attempts: r.attempts, nextAt: r.next_at, startedAt: r.started_at };
}

/** A new line of the publisher's work: a recording's platform to start now, or a turn's own line (empty, missed). */
export function insertJob(
  db: D1Database,
  j: { videoId: number | null; userId: number | null; title: string; platform: Platform | null; turnAt: string | null; state: PublishJob['state']; message?: string | null },
  now: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO publish_jobs (video_id, user_id, title, platform, turn_at, state, step, next_at, started_at, updated_at, message)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'start', ?7, ?7, ?7, ?8)`,
    )
    .bind(j.videoId, j.userId, j.title, j.platform, j.turnAt, j.state, now, j.message ?? null);
}

/** The running steps due by `now`, the earliest first: the publisher takes a few each wake. */
export async function selectDueJobs(db: D1Database, now: Date, limit: number): Promise<Job[]> {
  const { results } = await db
    .prepare("SELECT * FROM publish_jobs WHERE state = 'running' AND next_at <= ?1 ORDER BY next_at, id LIMIT ?2")
    .bind(now.toISOString(), limit)
    .all<JobRow>();
  return results.map(toJob);
}

/** When the next running step is due; null when none runs. */
export async function selectNextJobAt(db: D1Database): Promise<string | null> {
  return db.prepare("SELECT MIN(next_at) AS at FROM publish_jobs WHERE state = 'running'").first<string | null>('at');
}

/** The videos with a step still running, which a turn must not take again. */
export async function selectRunningVideoIds(db: D1Database): Promise<Set<number>> {
  const { results } = await db.prepare("SELECT DISTINCT video_id FROM publish_jobs WHERE state = 'running' AND video_id IS NOT NULL").all<{ video_id: number }>();
  return new Set(results.map((r) => r.video_id));
}

/** Moves a step on: its next step and when, or its end with a link or a message. */
export function updateJob(
  db: D1Database,
  id: number,
  change: { state: PublishJob['state']; step?: string; external?: string | null; attempts?: number; nextAt?: string; url?: string | null; message?: string | null },
  now: string,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE publish_jobs SET state = ?1, step = COALESCE(?2, step), external = COALESCE(?3, external), attempts = COALESCE(?4, attempts),
              next_at = COALESCE(?5, next_at), url = COALESCE(?6, url), message = COALESCE(?7, message), updated_at = ?8
        WHERE id = ?9`,
    )
    .bind(change.state, change.step ?? null, change.external ?? null, change.attempts ?? null, change.nextAt ?? null, change.url ?? null, change.message ?? null, now, id);
}

/** The latest of what the publisher did, newest first, for the Publishing page. */
export async function selectRecentJobs(db: D1Database, limit: number): Promise<PublishJob[]> {
  const { results } = await db.prepare('SELECT * FROM publish_jobs ORDER BY started_at DESC, id DESC LIMIT ?1').bind(limit).all<JobRow>();
  return results.map((r) => {
    const j = toJob(r);
    return { id: j.id, videoId: j.videoId, title: j.title, platform: j.platform, turnAt: j.turnAt, state: j.state, startedAt: j.startedAt, updatedAt: r.updated_at, url: r.url, message: r.message };
  });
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

/** A video's file name and its file on the server (null past its days), for the file's download; null when the account has no such video. */
export async function selectClipFile(db: D1Database, id: number, userId: number, now: Date): Promise<{ fileName: string; clip: VideoClip | null } | null> {
  const [video, clipDays] = await Promise.all([
    db.prepare('SELECT file_name, clip_at, clip_bytes FROM videos WHERE id = ?1 AND user_id = ?2').bind(id, userId).first<{ file_name: string; clip_at: string | null; clip_bytes: number | null }>(),
    selectClipDays(db),
  ]);
  return video ? { fileName: video.file_name, clip: toClip(video.clip_at, video.clip_bytes, now, clipDays) } : null;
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
  // A race fills the race's columns, a battle, a match and a merge their one each: the other games' stay NULL.
  const race = video.game === 'ball-race' ? video.race : null;
  const battle = video.game === 'arena-clash' ? JSON.stringify(video.battle) : null;
  const match = video.game === 'goal-rush' ? JSON.stringify(video.match) : null;
  const merge = video.game === 'mega-merge' ? JSON.stringify(video.merge) : null;
  const row = await db
    .prepare(
      `INSERT INTO videos (user_id, game, recorded_at, title, file_name, format, seconds, stopped_early, video_length, seed, config,
        app_version, a_name, a_sequence, a_special, b_name, b_sequence, b_special, winner, margin, lead_changes, battle, match_result, merge_result)
       SELECT ?21, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?23, ?24, ?25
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
      merge,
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
