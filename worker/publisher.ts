import { DurableObject } from 'cloudflare:workers';
import { PLATFORM_LABELS, postedEverywhere, type Platform } from '../shared/api.ts';
import { parsePostLink } from '../shared/links.ts';
import { goesTo, slotsBetween, slotsFrom, waitingClips, type Schedule } from '../shared/schedule.ts';
import { clipKey, coverKey, deleteFile } from './files.ts';
import { clipLink, commentOn, instagramAccount, publishReel, reelState, startReel } from './instagram.ts';
import { HttpError } from './lib/http.ts';
import { errorFields, log } from './lib/log.ts';
import { notify } from './mail/notices.ts';
import { isProduction, siteOrigin } from './site.ts';
import { account as tiktokAccount, postStatus, startPost } from './tiktok.ts';
import {
  clearClip,
  insertJob,
  selectClipRows,
  selectDueJobs,
  selectForAuto,
  selectLastTurn,
  selectNextJobAt,
  selectPosts,
  selectPublishingSettings,
  selectRunningVideoIds,
  setAutoFailed,
  setLastTurn,
  updateJob,
  upsertPost,
  type Job,
} from './videos.ts';
import { publishShort, setThumbnail, shortState } from './youtube.ts';

// Automatic publishing (docs/video-library.md §7, "Automatic publishing"): at each turn of the
// Publishing page's schedule, the next recording waiting goes to Instagram and YouTube, and to
// TikTok when its post was confirmed ahead in TikTok's posting window. The site has no cron (the account's five are Hoops'),
// so a Durable Object wakes it: one object for the whole site, whose alarm is always set to the next
// thing it owes, a turn or the next step of a publish under way, and cleared when it owes nothing.
//
// A publish takes several steps, minutes apart: Instagram prepares a Reel before it can be
// published, YouTube takes the thumbnail only once it has processed the Short, TikTok publishes in its
// own time. Each step is a row of publish_jobs (migration 0021), which is also the page's history;
// a wake takes the turns it owes, then one step, so no wake comes near the 50 requests out a Worker
// may make on the free plan (a 225 MB upload to YouTube is about a dozen).
//
// The plan the page draws and the turns taken here come from the same rules (shared/schedule.ts):
// the same minutes, the same order, the same recordings left out.

/**
 * A turn the publisher wakes for more than half an hour late is missed, not posted: after a long
 * sleep (an outage, the switch turned on mid-afternoon) it never posts a burst of them at once.
 */
const LATE_MS = 30 * 60_000;

/** How long a platform may take with a publish before it counts as failed: Instagram prepares a Reel in a minute or two, TikTok in about as long. */
const GIVE_UP_MS = 15 * 60_000;

/**
 * YouTube takes a thumbnail only once it has processed the Short (the Videos page asks for up to ten
 * minutes after the upload): the first frame stays that long, with a margin, when YouTube was the
 * last platform a recording went to.
 */
const THUMBNAIL_WAIT_MS = 15 * 60_000;

/** The pause before a step's next look: Instagram's preparation, TikTok's, YouTube's processing. */
const NEXT_LOOK_MS: Record<Platform, number> = { instagram: 20_000, tiktok: 15_000, youtube: 60_000 };

/** What a notice or a release needs besides the env: a way to finish work after the answer. */
type Waiter = Pick<ExecutionContext, 'waitUntil'>;

/** The one publisher of the site. */
export function publisher(env: Env): DurableObjectStub<Publisher> {
  return env.PUBLISHER.get(env.PUBLISHER.idFromName('site'));
}

export class Publisher extends DurableObject<Env> {
  /**
   * The alarm: whatever is owed now, then the alarm set to what is owed next. It never throws, so
   * Cloudflare's own retries (six) never stand in for this chain: a wake that fails as a whole tries
   * again in five minutes.
   */
  async alarm(): Promise<void> {
    const now = new Date();
    let next: Date | null;
    try {
      next = await wake(this.env, now, this.ctx);
    } catch (err) {
      log('error', 'Publisher wake failed', errorFields(err));
      next = new Date(now.getTime() + 5 * 60_000);
    }
    await this.arm(next);
  }

  /** Sets the alarm to what is owed next, after the switch, the schedule or Publish now changed it; answers when that is. */
  async rearm(): Promise<string | null> {
    const next = await nextWake(this.env, new Date());
    await this.arm(next);
    return next?.toISOString() ?? null;
  }

  /** When the alarm rings next; null while it sleeps. */
  async alarmAt(): Promise<string | null> {
    const at = await this.ctx.storage.getAlarm();
    return at === null ? null : new Date(at).toISOString();
  }

  private async arm(next: Date | null): Promise<void> {
    if (next) await this.ctx.storage.setAlarm(next.getTime());
    else await this.ctx.storage.deleteAlarm();
  }
}

/** One wake: the turns owed, then one step due. Answers when the next wake is owed. */
async function wake(env: Env, now: Date, waiter: Waiter): Promise<Date | null> {
  const settings = await selectPublishingSettings(env.DB);
  if (settings.auto.on && settings.auto.userId !== null) await takeTurns(env, settings.schedule, settings.clipDays, settings.auto.userId, now);
  const [job] = await selectDueJobs(env.DB, now, 1);
  if (job) await runStep(env, job, now, waiter);
  return nextWake(env, now);
}

/** The earlier of the next step due and, while it is on, the next turn; null when nothing is owed. */
async function nextWake(env: Env, now: Date): Promise<Date | null> {
  const settings = await selectPublishingSettings(env.DB);
  const times: number[] = [];
  const jobAt = await selectNextJobAt(env.DB);
  // A step already due (more than one at once) goes a second later, in the next wake.
  if (jobAt) times.push(Math.max(Date.parse(jobAt), now.getTime() + 1000));
  if (settings.auto.on) {
    const [turn] = slotsFrom(settings.schedule, now, 2);
    if (turn) times.push(Date.parse(turn.at));
  }
  return times.length ? new Date(Math.min(...times)) : null;
}

/**
 * Each turn since the last one dealt with, at most two days back: too late for, missed; else the
 * first recording waiting (shared/schedule.ts waitingClips, the plan's own rule, leaving out one
 * whose publish is still under way) starts on every platform it goes to, or the turn is noted empty.
 */
async function takeTurns(env: Env, schedule: Schedule, clipDays: number, userId: number, now: Date): Promise<void> {
  const last = await selectLastTurn(env.DB);
  const after = new Date(Math.max(last ? Date.parse(last) : now.getTime(), now.getTime() - 2 * 86_400_000));
  const turns = slotsBetween(schedule, after, now);
  if (!turns.length) return;
  const stamp = now.toISOString();
  for (const turn of turns) {
    const writes: D1PreparedStatement[] = [setLastTurn(env.DB, turn.at, userId, stamp)];
    if (now.getTime() - Date.parse(turn.at) > LATE_MS) {
      writes.push(insertJob(env.DB, { videoId: null, userId, title: '', platform: null, turnAt: turn.at, state: 'missed', message: 'The server was not awake at this turn.' }, stamp));
    } else {
      const next = await nextClip(env, userId, clipDays, now);
      if (!next) writes.push(insertJob(env.DB, { videoId: null, userId, title: '', platform: null, turnAt: turn.at, state: 'empty', message: 'No recording was ready.' }, stamp));
      else for (const platform of next.platforms) writes.push(insertJob(env.DB, { videoId: next.id, userId, title: next.title, platform, turnAt: turn.at, state: 'running' }, stamp));
    }
    await env.DB.batch(writes);
  }
}

/** The recording a turn (or Publish now) takes: the first waiting, by the plan's rule, with no publish under way; null when none waits. */
export async function nextClip(env: Env, userId: number, clipDays: number, now: Date): Promise<{ id: number; title: string; platforms: Platform[] } | null> {
  const [rows, running, { tiktokEvery }] = await Promise.all([selectClipRows(env.DB, userId), selectRunningVideoIds(env.DB), selectPublishingSettings(env.DB)]);
  // With TikTok for every clip, each one goes there too, as the page's plan shows it.
  const clips = rows.map((r) => ({ ...r, tiktokReady: r.tiktokReady || tiktokEvery !== null, expiresAt: new Date(Date.parse(r.uploadedAt) + clipDays * 86_400_000).toISOString() }));
  const first = waitingClips(clips, now).find((c) => !running.has(c.id));
  return first ? { id: first.id, title: first.title, platforms: goesTo(first) } : null;
}

/** Starts the next recording waiting now, out of turn (the Publishing page's Publish the next one now); null when none waits. */
export async function publishNextNow(env: Env, userId: number, now: Date): Promise<{ title: string; platforms: Platform[] } | null> {
  const { clipDays } = await selectPublishingSettings(env.DB);
  const next = await nextClip(env, userId, clipDays, now);
  if (!next) return null;
  const stamp = now.toISOString();
  await env.DB.batch(next.platforms.map((platform) => insertJob(env.DB, { videoId: next.id, userId, title: next.title, platform, turnAt: null, state: 'running' }, stamp)));
  return next;
}

// ── Steps ─────────────────────────────────────────────────────────────────

/** Where a step leaves its publish: another step to come, or its end. */
type Outcome =
  | { state: 'running'; step: string; external?: string; inMs: number; url?: string | null; message?: string | null }
  | { state: 'done'; url?: string | null; message?: string | null; thumbnailSet?: boolean }
  | { state: 'failed'; message: string };

/**
 * Runs one step and keeps where it got. A failure in words (a platform's refusal, a file gone, a
 * setting missing) ends the publish: the recording is set aside, so the next turn takes the next,
 * and a notice goes out if the superadmins turned it on. A post stored frees the file once the video
 * is posted everywhere.
 */
async function runStep(env: Env, job: Job, now: Date, waiter: Waiter): Promise<void> {
  let outcome: Outcome;
  try {
    outcome = job.videoId === null || job.userId === null || job.platform === null ? { state: 'failed', message: 'Nothing to publish.' } : await step(env, job, now);
  } catch (err) {
    log('warn', 'Publish step failed', { jobId: job.id, platform: job.platform, step: job.step, ...errorFields(err) });
    outcome = { state: 'failed', message: err instanceof HttpError ? err.message.replace(/\.$/, '') : 'Something went wrong on the server' };
  }
  const stamp = now.toISOString();
  if (outcome.state === 'running') {
    await updateJob(
      env.DB,
      job.id,
      { state: 'running', step: outcome.step, external: outcome.external, attempts: job.attempts + 1, nextAt: new Date(now.getTime() + outcome.inMs).toISOString(), url: outcome.url, message: outcome.message },
      stamp,
    ).run();
    return;
  }
  if (outcome.state === 'failed') {
    const writes = [updateJob(env.DB, job.id, { state: 'failed', message: outcome.message }, stamp)];
    if (job.videoId !== null && job.userId !== null) writes.push(setAutoFailed(env.DB, job.videoId, job.userId, stamp));
    await env.DB.batch(writes);
    log('warn', 'Not published', { jobId: job.id, videoId: job.videoId, platform: job.platform, message: outcome.message });
    // Outside production no mail goes either.
    if (!isProduction(env)) return;
    notify(
      { env, url: new URL(env.SITE_URL), ctx: waiter, now },
      { kind: 'publish_failed', title: job.title, platform: job.platform ? PLATFORM_LABELS[job.platform] : 'every platform', reason: `${outcome.message}.` },
      null,
      `publish-failed-${job.id}`,
    );
    return;
  }
  await updateJob(env.DB, job.id, { state: 'done', url: outcome.url, message: outcome.message }, stamp).run();
  if (job.videoId !== null && job.userId !== null) await releaseIfPublished(env, job.userId, job.videoId, now, outcome.thumbnailSet === true);
}

/** Whether a step has had longer than a platform takes. */
const overdue = (job: Job, now: Date) => now.getTime() - Date.parse(job.startedAt) > GIVE_UP_MS;

async function step(env: Env, job: Job, now: Date): Promise<Outcome> {
  const videoId = job.videoId!;
  const userId = job.userId!;
  const platform = job.platform!;
  const video = await selectForAuto(env.DB, videoId, userId);
  if (!video) return { state: 'failed', message: 'The video was deleted' };
  const posted = video.posts.find((p) => p.platform === platform);
  // Posted meanwhile, by hand or by Publish on the Videos page: never twice.
  if (posted && job.step === 'start') return { state: 'done', url: posted.url, message: `It was already on ${PLATFORM_LABELS[platform]}` };
  const key = clipKey(userId, videoId);
  // Outside production (APP_ENVIRONMENT, worker/site.ts), locally above all, beside keys that are
  // real: nothing leaves. The step does at home what a post would, the post marked without a link so
  // the plan moves on as it would, and says nothing was sent.
  if (!isProduction(env)) {
    if (!(await env.FILES.head(key))) return { state: 'failed', message: 'Its file is not on the server' };
    const post = await upsertPost(env.DB, videoId, userId, platform, null, now);
    return { state: 'done', url: post.url, message: 'Not production: nothing was sent' };
  }
  const read = async (offset: number, length: number) =>
    (await env.FILES.get(key, { range: { offset, length } })) ?? Promise.reject(new HttpError(409, 'no_clip', 'Its file is no longer on the server'));

  if (platform === 'instagram') {
    if (job.step === 'start') {
      const caption = video.texts?.instagram.caption;
      if (!caption) return { state: 'failed', message: 'It has no Instagram caption: paste its texts on the Videos page' };
      instagramAccount(env);
      if (!(await env.FILES.head(key))) return { state: 'failed', message: 'Its file is not on the server' };
      const link = await clipLink(env, siteOrigin(env, new URL(env.SITE_URL)), userId, videoId, now);
      return { state: 'running', step: 'check', external: await startReel(env, caption, link), inMs: 30_000 };
    }
    if (posted) return { state: 'done', url: posted.url };
    const state = await reelState(env, job.external!);
    if (state.state === 'processing') return overdue(job, now) ? { state: 'failed', message: 'Instagram took more than fifteen minutes to prepare it' } : { state: 'running', step: 'check', inMs: NEXT_LOOK_MS.instagram };
    if (state.state === 'failed') return { state: 'failed', message: `Instagram did not take it: ${state.message.replace(/\.$/, '')}` };
    if (state.state === 'published') return { state: 'done', message: 'Instagram had already published it: paste its link on the Videos page' };
    const media = await publishReel(env, job.external!);
    const post = await upsertPost(env.DB, videoId, userId, 'instagram', media.permalink ? parsePostLink('instagram', media.permalink) : null, now);
    const pinned = video.texts?.instagram.pinnedComment;
    const commented = pinned ? await commentOn(env, media.id, pinned) : null;
    return { state: 'done', url: post.url, message: commented === false ? 'Its pinned comment did not go up' : pinned ? 'Pin its comment in the app' : null };
  }

  if (platform === 'youtube') {
    if (job.step === 'start') {
      const texts = video.texts?.youtube;
      if (!texts) return { state: 'failed', message: 'It has no YouTube texts: paste them on the Videos page' };
      const file = await env.FILES.head(key);
      if (!file) return { state: 'failed', message: 'Its file is not on the server' };
      const short = await publishShort(env, { title: texts.title, description: texts.description, tags: texts.tags }, file.size, read, texts.pinnedComment);
      const post = await upsertPost(env.DB, videoId, userId, 'youtube', parsePostLink('youtube', `https://www.youtube.com/shorts/${short.id}`), now);
      const note = short.privacy === 'public' ? null : `YouTube put it up as ${short.privacy}: make it public in YouTube Studio`;
      // The video is up; the thumbnail follows once YouTube has processed it, when there is a first frame.
      if (!(await env.FILES.head(coverKey(userId, videoId)))) return { state: 'done', url: post.url, message: note ?? 'Set its thumbnail in YouTube Studio' };
      await releaseIfPublished(env, userId, videoId, now, false);
      return { state: 'running', step: 'thumbnail', external: short.id, inMs: NEXT_LOOK_MS.youtube, url: post.url, message: note };
    }
    const state = await shortState(env, job.external!);
    if (state.state === 'processing') return overdue(job, now) ? { state: 'done', message: 'Its thumbnail is not set: set it in YouTube Studio' } : { state: 'running', step: 'thumbnail', inMs: NEXT_LOOK_MS.youtube };
    if (state.state === 'failed') return { state: 'done', message: `YouTube could not process it (${state.message.replace(/\.$/, '')}): look in YouTube Studio` };
    const image = await env.FILES.get(coverKey(userId, videoId));
    if (!image) return { state: 'done', message: 'Its first frame was gone: set its thumbnail in YouTube Studio' };
    await setThumbnail(env, job.external!, image);
    return { state: 'done', thumbnailSet: true };
  }

  // TikTok: the creator's choices from the posting window, confirmed ahead.
  if (job.step === 'start') {
    // Its own Schedule first; else TikTok for every clip, with the video's own TikTok caption.
    const { tiktokEvery } = await selectPublishingSettings(env.DB);
    const choices = video.tiktok ?? (tiktokEvery ? { ...tiktokEvery, title: video.texts?.tiktok.caption ?? '' } : null);
    if (!choices) return { state: 'failed', message: 'Its TikTok post is not confirmed: Schedule it in the posting window' };
    // TikTok's guidelines: what the account may post is asked afresh before each post.
    const tiktok = await tiktokAccount(env, userId, now);
    if (!tiktok) return { state: 'failed', message: 'TikTok is not connected: connect it on the Videos page' };
    if (!tiktok.creator.privacyOptions.includes(choices.privacy)) return { state: 'failed', message: 'TikTok no longer offers the audience chosen for it: Schedule it again in the posting window' };
    if (tiktok.creator.maxSeconds && video.seconds > tiktok.creator.maxSeconds) return { state: 'failed', message: 'It is longer than this TikTok account may post' };
    const file = await env.FILES.head(key);
    if (!file) return { state: 'failed', message: 'Its file is not on the server' };
    return { state: 'running', step: 'check', external: await startPost(env, userId, now, 'post', choices, file.size, read), inMs: NEXT_LOOK_MS.tiktok };
  }
  if (posted) return { state: 'done', url: posted.url };
  const status = await postStatus(env, userId, now, job.external!);
  if (status.state === 'processing') return overdue(job, now) ? { state: 'failed', message: 'TikTok took more than fifteen minutes: look on the profile before trying again' } : { state: 'running', step: 'check', inMs: NEXT_LOOK_MS.tiktok };
  if (status.state === 'failed') return { state: 'failed', message: `TikTok did not take it: ${status.message}` };
  if (status.state === 'inbox') return { state: 'done', message: 'It went to the TikTok inbox: post it from the app' };
  const link = status.postId && status.username ? parsePostLink('tiktok', `https://www.tiktok.com/@${status.username}/video/${status.postId}`) : null;
  const post = await upsertPost(env.DB, videoId, userId, 'tiktok', link, now);
  return { state: 'done', url: post.url, message: link ? null : 'Its link comes once TikTok has checked it: paste it on the Videos page' };
}

// ── Freeing the file ──────────────────────────────────────────────────────

/**
 * Frees a recording's file once the video is posted on every platform, by Publish, by the publisher
 * or marked by hand: it has nowhere left to go, so it leaves the server at once rather than waiting
 * out its days (the Publishing page's safety for takes never posted). Each post is stored only once
 * its platform no longer needs the file (Instagram has fetched it, YouTube and TikTok have been sent
 * it), so the third post is the moment. Its first frame stays while YouTube may still want it as the
 * thumbnail; the thumbnail's step or route deletes it once set (`thumbnailSet`), and a sweep in any
 * case. Cheap when it does nothing: one read of the video's posts.
 */
export async function releaseIfPublished(env: Env, userId: number, id: number, now: Date, thumbnailSet: boolean): Promise<void> {
  const posts = await selectPosts(env.DB, id, userId);
  if (!postedEverywhere(posts)) return;
  const youtube = posts.find((p) => p.platform === 'youtube');
  const keepCover = !thumbnailSet && youtube !== undefined && now.getTime() - Date.parse(youtube.addedAt) < THUMBNAIL_WAIT_MS;
  await Promise.all([deleteFile(env, clipKey(userId, id)), keepCover ? null : deleteFile(env, coverKey(userId, id)), clearClip(env.DB, id, userId)]);
  log('info', 'Clip freed after publishing everywhere', { videoId: id, keptCover: keepCover });
}
