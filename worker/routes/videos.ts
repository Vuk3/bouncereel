import {
  PLATFORM_LABELS,
  type ClipPartResponse,
  type ClipResponse,
  type ClipUploadResponse,
  type CreatedResponse,
  type NewVideo,
  type Platform,
  type PostResponse,
  type PostTexts,
  type ReelCheckResponse,
  type ReelResponse,
  type TextsResponse,
  type ThumbnailResponse,
  type TikTokCheckResponse,
  type TikTokStartResponse,
  type VideoResponse,
  type VideosResponse,
  type YoutubeResponse,
} from '../../shared/api.ts';
import { GAME_LABELS, gameAllowed, SOUNDS, soundAllowed, type Features, type Look, type Sound } from '../../shared/features.ts';
import { parsePostLink } from '../../shared/links.ts';
import { parseTexts } from '../../shared/texts.ts';
import { CLIP_MAX_PARTS, CLIP_PART_BYTES, COVER_MAX_BYTES, clipKey, coverKey, deleteFile, downloadClip, finishClip, putClipPart, serveClip, serveFile, startClip, storeCover, sweepClips } from '../files.ts';
import { clipLink, commentOn, instagramAccount, publishReel, readClipLink, reelState, startReel } from '../instagram.ts';
import { HttpError, json, noContent, readJsonObject } from '../lib/http.ts';
import { errorFields, log } from '../lib/log.ts';
import { entitlements } from '../plans.ts';
import { siteOrigin } from '../site.ts';
import { clipPart, clipParts, containerValue, parseNewVideo, platformParam, publishIdValue, tiktokChoices, videoId } from '../validate.ts';
import { releaseIfPublished } from '../publisher.ts';
import { clearClip, deletePost, deleteVideo, forgetMissingClips, insertVideo, postOwner, selectClipDays, selectClipFile, selectForPublish, setAutoOff, setTikTokChoices, selectVideo, selectVideos, updateClip, updateTexts, upsertPost, videoExists } from '../videos.ts';
import { postStatus, startPost } from '../tiktok.ts';
import { publishShort, setThumbnail, shortState } from '../youtube.ts';
import { signedIn, type RouteContext } from './context.ts';

// The video library, each account its own: every handler passes the signed-in account to the
// query, so another account's video is a 404 exactly like a missing one.

function noVideo(id: number): HttpError {
  return new HttpError(404, 'video_not_found', `There is no video ${id}.`);
}

function notInPlan(message: string): HttpError {
  return new HttpError(403, 'not_in_plan', message);
}

/**
 * The sound a recording was made with, from its config (`sound.track`). A config from before
 * the choice existed was recorded with the narrator, when it had one.
 */
function soundOf(video: NewVideo): Sound {
  const sound = (video.config.sound as { track?: unknown } | undefined)?.track;
  return SOUNDS.find((s) => s === sound) ?? 'narrator';
}

/**
 * What passes through the server is checked against the plan: the game, the length the video was
 * made for, the sound it was recorded with, its look, (a race's) its powers and the follow button.
 * The studio never sends one that breaks them (it disables what the plan does not include); this
 * is for a hand-made request or a stale page.
 */
function checkPlan(video: NewVideo, features: Features, superadmin: boolean): void {
  const config = video.config as {
    timing?: { video?: unknown };
    look?: { skin?: unknown; follow?: unknown };
    a?: Ball;
    b?: Ball;
    battle?: { winner?: unknown };
    match?: { winner?: unknown };
    voice?: { script?: unknown };
  };
  // A game still being made (DRAFT_GAMES) is a superadmin's alone, whatever the plan says.
  if (!gameAllowed(features, video.game, superadmin)) throw notInPlan(`Your plan does not include ${GAME_LABELS[video.game]}.`);
  const length = config.timing?.video;
  if (video.videoLength > features.maxSeconds || (typeof length === 'number' && length > features.maxSeconds)) {
    throw notInPlan(`Your plan makes videos up to ${features.maxSeconds} s.`);
  }
  if (!soundAllowed(features, soundOf(video))) throw notInPlan('Your plan does not include that sound for a recording.');
  const skin = config.look?.skin;
  if (typeof skin === 'string' && !features.looks.includes(skin as Look)) throw notInPlan('Your plan does not include that look.');
  if (video.game === 'ball-race' && !features.powers && [config.a, config.b].some((ball) => ball?.special !== 'none' && Number(ball?.amount) > 0)) {
    throw notInPlan('Your plan does not include powers.');
  }
  if (!features.follow && config.look?.follow === true) throw notInPlan('Your plan does not include the follow button.');
  // A winner picked for the game played: the other game's winner may linger in a config, unused.
  const winner = video.game === 'arena-clash' ? config.battle?.winner : video.game === 'goal-rush' ? config.match?.winner : '';
  if (!features.chooseWinner && typeof winner === 'string' && winner !== '') throw notInPlan('Your plan does not include picking who wins.');
  // The narrator's opening written by hand. The question and the last lines a plan without words of
  // its own may still take from the dice's lists, which live in the studio: it checks those.
  if (!features.customText && typeof config.voice?.script === 'string' && config.voice.script.trim() !== '') {
    throw notInPlan('Your plan does not include your own words for the narrator.');
  }
}

/** A ball as the config has it, as far as its power goes. */
interface Ball {
  special?: unknown;
  amount?: unknown;
}

export async function listVideos(context: RouteContext): Promise<Response> {
  const body: VideosResponse = { videos: await selectVideos(context.env.DB, signedIn(context).id, context.now) };
  return json(body);
}

export async function createVideo(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, request, now } = context;
  const video = parseNewVideo(await readJsonObject(request));
  const { features } = await entitlements(env.DB, user, now);
  checkPlan(video, features, user.role === 'superadmin');
  // The day's video was taken when Record started (POST /api/account/day); a save only fills the
  // library, which has its own limit.
  const id = await insertVideo(env.DB, video, user.id, features.library);
  if (id === null) {
    throw new HttpError(403, 'library_full', `Your library is full: your plan keeps ${features.library} videos. Delete one on the Videos page, or upgrade.`);
  }
  const body: CreatedResponse = { id };
  return json(body, 201);
}

export async function getVideo(context: RouteContext): Promise<Response> {
  const id = videoId(context.params);
  const video = await selectVideo(context.env.DB, id, signedIn(context).id, context.now);
  if (!video) throw noVideo(id);
  const body: VideoResponse = { video };
  return json(body);
}

export async function removeVideo(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const id = videoId(context.params);
  const deleted = await deleteVideo(context.env.DB, id, user.id);
  if (!deleted) throw noVideo(id);
  // Its file and its first frame go with it, past its days or not: a key already swept is fine.
  if (deleted.clip) context.ctx.waitUntil(Promise.all([deleteFile(context.env, clipKey(user.id, id)), deleteFile(context.env, coverKey(user.id, id))]));
  return noContent();
}

/** releaseIfPublished after the answer, so a publish or a tick never waits on it; a failure is logged and the sweep has it later. */
function release(context: RouteContext, userId: number, id: number, thumbnailSet = false): void {
  context.ctx.waitUntil(
    releaseIfPublished(context.env, userId, id, context.now, thumbnailSet).catch((err: unknown) => log('warn', 'Clip not freed after publishing', { videoId: id, ...errorFields(err) })),
  );
}

export async function putPost(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { request, env, params, now } = context;
  const id = videoId(params);
  const platform = platformParam(params);
  const { url } = await readJsonObject(request);
  if (url !== undefined && url !== null && typeof url !== 'string') throw new HttpError(400, 'invalid_url', 'url must be text or null.');
  // No link is the tick alone: posted there, link to follow or never.
  const given = typeof url === 'string' && url.trim() !== '';
  const link = given ? parsePostLink(platform, url) : null;
  if (given && !link) throw new HttpError(400, 'invalid_url', `That is not a link to a post on ${PLATFORM_LABELS[platform]}.`);
  if (!(await videoExists(env.DB, id, user.id))) throw noVideo(id);
  const owner = link?.externalId ? await postOwner(env.DB, user.id, platform, link.externalId) : null;
  if (owner !== null && owner !== id) {
    throw new HttpError(409, 'post_taken', `That ${PLATFORM_LABELS[platform]} post is already linked to video ${owner}.`);
  }
  const body: PostResponse = { post: await upsertPost(env.DB, id, user.id, platform, link, now) };
  release(context, user.id, id);
  return json(body);
}

export async function removePost(context: RouteContext): Promise<Response> {
  const id = videoId(context.params);
  const platform = platformParam(context.params);
  if (!(await deletePost(context.env.DB, id, signedIn(context).id, platform))) {
    throw new HttpError(404, 'post_not_found', `Video ${id} has no ${PLATFORM_LABELS[platform]} link.`);
  }
  return noContent();
}

/**
 * PUT /api/admin/videos/:id/texts: what to post with one of the superadmin's own videos (the
 * bouncereel-post skill's answer, parsed on the page first). Under /api/admin, so the router has
 * required the role; the query still names the account, like every video query.
 */
export async function putTexts(context: RouteContext): Promise<Response> {
  const { request, env, params, now } = context;
  const id = videoId(params);
  const body = await readJsonObject(request);
  let texts: PostTexts;
  try {
    texts = parseTexts(body);
  } catch (err) {
    throw new HttpError(400, 'invalid_texts', err instanceof Error ? err.message : String(err));
  }
  const stored = { ...texts, savedAt: now.toISOString() };
  if (!(await updateTexts(env.DB, id, signedIn(context).id, stored))) throw noVideo(id);
  const response: TextsResponse = { texts: stored };
  return json(response);
}

// ── A superadmin's file, Instagram and YouTube ──────────────────────────────

/** Publishing refuses a video already marked posted there, by Publish or by hand: untick it first, so one take never goes up twice by a slip. */
function alreadyPosted(platform: Platform): HttpError {
  return new HttpError(409, 'already_posted', `This video is already marked as posted on ${PLATFORM_LABELS[platform]}: untick it first to publish it again.`);
}

function noTexts(): HttpError {
  return new HttpError(409, 'no_texts', 'Paste its texts first: what is posted with it comes from them.');
}

function noClip(): HttpError {
  return new HttpError(409, 'no_clip', 'Its file is not on the server: choose it to send it again.');
}
//
// Under /api/admin like the texts: the router has required the role, and each query still names
// the account. The studio sends a superadmin's take up as soon as it is saved (src/clip.ts), in
// parts that each fit a request (files.ts CLIP_PART_BYTES); the Videos page publishes it.

/** POST /api/admin/videos/:id/clip: starts the upload of the video's file, replacing any before. */
export async function startClipUpload(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params } = context;
  const id = videoId(params);
  if (!(await videoExists(env.DB, id, user.id))) throw noVideo(id);
  const body: ClipUploadResponse = { uploadId: await startClip(env, clipKey(user.id, id)), partBytes: CLIP_PART_BYTES };
  return json(body);
}

/** PUT /api/admin/videos/:id/clip/parts/:part?upload=…: one part, its bytes as the body. */
export async function putClipUploadPart(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params, request, url } = context;
  const id = videoId(params);
  const { part, uploadId } = clipPart(params, url, CLIP_MAX_PARTS);
  // R2 stores a stream only of known length: the browser sends a Blob's, always.
  const length = Number(request.headers.get('Content-Length'));
  if (!Number.isInteger(length) || length < 1 || !request.body) throw new HttpError(411, 'length_required', 'Send the part with its length.');
  if (length > CLIP_PART_BYTES) throw new HttpError(413, 'part_too_large', `A part is ${CLIP_PART_BYTES / 1024 / 1024} MiB at most.`);
  if (!(await videoExists(env.DB, id, user.id))) throw noVideo(id);
  const body: ClipPartResponse = { etag: await putClipPart(env, clipKey(user.id, id), uploadId, part, request.body) };
  return json(body);
}

/** POST /api/admin/videos/:id/clip/complete: puts the parts together, checks the file, and keeps it for the days the Publishing page sets. */
export async function completeClipUpload(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params, request, now, ctx } = context;
  const id = videoId(params);
  const { uploadId, parts } = clipParts(await readJsonObject(request), CLIP_MAX_PARTS);
  const key = clipKey(user.id, id);
  let bytes: number;
  try {
    bytes = await finishClip(env, key, uploadId, parts);
  } catch (err) {
    // A file refused once it was whole was deleted, and it had replaced the one before under the same key.
    if (err instanceof HttpError && err.code !== 'upload_gone') await clearClip(env.DB, id, user.id);
    throw err;
  }
  const days = await selectClipDays(env.DB);
  const clip = await updateClip(env.DB, id, user.id, now, bytes, days);
  if (!clip) {
    await deleteFile(env, key);
    throw noVideo(id);
  }
  ctx.waitUntil(
    sweepClips(env, now, days, user.id)
      .then(({ kept }) => forgetMissingClips(env.DB, user.id, kept.get(user.id) ?? [], now))
      .catch((err: unknown) => log('warn', 'Old clips not swept', { userId: user.id, ...errorFields(err) })),
  );
  const body: ClipResponse = { clip };
  return json(body);
}

/**
 * PUT /api/admin/videos/:id/clip/cover: the clip's first frame as a JPEG, drawn by the page from the
 * file it sent (src/clip.ts), for YouTube's thumbnail. Sent after the clip, replacing any before.
 */
export async function putClipCover(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params, request } = context;
  const id = videoId(params);
  if (Number(request.headers.get('Content-Length') ?? 0) > COVER_MAX_BYTES) throw new HttpError(413, 'cover_too_large', 'The first frame is too large: 2 MB at most.');
  if (!(await videoExists(env.DB, id, user.id))) throw noVideo(id);
  await storeCover(env, coverKey(user.id, id), new Uint8Array(await request.arrayBuffer()));
  return noContent();
}

/**
 * DELETE /api/admin/videos/:id/clip: deletes a recording's file and its first frame from the server
 * now (the Publishing page's Delete, for a take that will not be posted). The video stays in the
 * library; Publish asks for the file again, from the disk, should it be wanted after all.
 */
export async function deleteClip(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const id = videoId(context.params);
  if (!(await videoExists(context.env.DB, id, user.id))) throw noVideo(id);
  await Promise.all([deleteFile(context.env, clipKey(user.id, id)), deleteFile(context.env, coverKey(user.id, id)), clearClip(context.env.DB, id, user.id)]);
  return noContent();
}

/**
 * PUT /api/admin/videos/:id/auto { on }: the Publishing page's Skip (off: kept out of automatic
 * publishing, left to post by hand) and Put back. Either way it clears a failure that set it aside
 * (Try again).
 */
export async function putAuto(context: RouteContext): Promise<Response> {
  const id = videoId(context.params);
  const { on } = await readJsonObject(context.request);
  if (typeof on !== 'boolean') throw new HttpError(400, 'invalid_on', 'on must be true or false.');
  if (!(await setAutoOff(context.env.DB, id, signedIn(context).id, !on))) throw noVideo(id);
  return noContent();
}

/**
 * PUT /api/admin/videos/:id/tiktok/schedule: the TikTok posting window's Schedule, the creator's
 * choices made and confirmed there now, kept for the video's turn, when the publisher posts it with
 * them (worker/publisher.ts). The same choices and checks as Post; nothing goes to TikTok here.
 */
export async function putTikTokSchedule(context: RouteContext): Promise<Response> {
  const id = videoId(context.params);
  const { choices } = tiktokChoices({ ...(await readJsonObject(context.request)), mode: 'post' });
  if (!(await setTikTokChoices(context.env.DB, id, signedIn(context).id, choices))) throw noVideo(id);
  return noContent();
}

/** DELETE /api/admin/videos/:id/tiktok/schedule: takes the confirmed TikTok post back; the turn posts it to Instagram and YouTube alone. */
export async function deleteTikTokSchedule(context: RouteContext): Promise<Response> {
  const id = videoId(context.params);
  if (!(await setTikTokChoices(context.env.DB, id, signedIn(context).id, null))) throw noVideo(id);
  return noContent();
}

/** GET /api/admin/videos/:id/clip/cover: the clip's first frame, the preview in TikTok's posting window and the Publishing page's thumbnails. */
export async function getClipCover(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params, now } = context;
  const id = videoId(params);
  const video = await selectForPublish(env.DB, id, user.id, 'tiktok', now);
  if (!video?.clip) throw new HttpError(404, 'not_found', 'No first frame for this video.');
  return serveFile(env, coverKey(user.id, id));
}

/**
 * GET (and HEAD) /api/admin/videos/:id/clip/file: the recording's file from the server, as a download
 * under the name Record gave it, while its days last: a take no longer in the owner's Downloads. The
 * account's own video only, as everywhere.
 */
export async function getClipFile(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, request, params, now } = context;
  const id = videoId(params);
  const video = await selectClipFile(env.DB, id, user.id, now);
  if (!video) throw noVideo(id);
  if (!video.clip) throw noClip();
  return downloadClip(env, request, clipKey(user.id, id), video.fileName);
}

/**
 * POST /api/admin/videos/:id/instagram: hands the video's file to Instagram as a Reel with its
 * Instagram caption. Not for a video already marked posted there, by this or by hand: untick it
 * first, so one take is never published twice by a slip.
 */
export async function startInstagram(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params, url, now } = context;
  const id = videoId(params);
  instagramAccount(env);
  const video = await selectForPublish(env.DB, id, user.id, 'instagram', now);
  if (!video) throw noVideo(id);
  if (video.posted) throw alreadyPosted('instagram');
  const caption = video.texts?.instagram.caption;
  if (!caption) throw noTexts();
  // Looked at first, so Instagram is never given a link to a file the sweep has taken.
  if (!video.clip || !(await env.FILES.head(clipKey(user.id, id)))) throw noClip();
  const link = await clipLink(env, siteOrigin(env, url), user.id, id, now);
  const body: ReelResponse = { container: await startReel(env, caption, link) };
  return json(body);
}

/**
 * GET (and HEAD) /api/clip-links/<sealed>.mp4: a clip for Instagram's fetcher, public because it
 * comes from Meta's servers with no session. The sealed name is the whole check (worker/instagram.ts
 * clipLink): it names the account and the video, and it ends an hour after Publish made it. One
 * altered, expired or for a file no longer there is a 404 like any other.
 */
export async function getClipByLink(context: RouteContext): Promise<Response> {
  const { env, request, params, now } = context;
  const named = await readClipLink(env, params.sealed ?? '', now);
  if (!named) throw new HttpError(404, 'not_found', 'No such file.');
  return serveClip(env, request, clipKey(named.userId, named.videoId));
}

/**
 * POST /api/admin/videos/:id/instagram/check `{ container }`: asked every few seconds by the Videos
 * page while Instagram prepares the Reel. Once it is ready, publishes it, stores the post with its
 * link, and comments the video's pinned comment under it.
 */
export async function checkInstagram(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params, request, now } = context;
  const id = videoId(params);
  const container = containerValue((await readJsonObject(request)).container);
  const video = await selectForPublish(env.DB, id, user.id, 'instagram', now);
  if (!video) throw noVideo(id);
  // Published by an earlier check whose answer did not arrive: said again, never published twice.
  if (video.posted) return json({ state: 'published', post: video.posted, commented: null } satisfies ReelCheckResponse);
  const state = await reelState(env, container);
  if (state.state === 'processing') return json({ state: 'processing' } satisfies ReelCheckResponse);
  if (state.state === 'failed') return json({ state: 'failed', message: `Instagram did not take it: ${state.message}` } satisfies ReelCheckResponse);
  if (state.state === 'published') {
    return json({ state: 'failed', message: 'It is already published on Instagram: paste its link under Where it went up.' } satisfies ReelCheckResponse);
  }
  const media = await publishReel(env, container);
  const link = media.permalink ? parsePostLink('instagram', media.permalink) : null;
  const post = await upsertPost(env.DB, id, user.id, 'instagram', link, now);
  log('info', 'Published to Instagram', { videoId: id, mediaId: media.id });
  release(context, user.id, id);
  const pinned = video.texts?.instagram.pinnedComment;
  const commented = pinned ? await commentOn(env, media.id, pinned) : null;
  return json({ state: 'published', post, commented } satisfies ReelCheckResponse);
}

/**
 * POST /api/admin/videos/:id/youtube: publishes the video's file as a Short with its YouTube title,
 * description and tags, stores the post with its link, and comments its pinned comment under it.
 * One request: YouTube answers with the video once the bytes are in, and prepares it on its own.
 */
export async function publishYoutube(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params, now } = context;
  const id = videoId(params);
  const video = await selectForPublish(env.DB, id, user.id, 'youtube', now);
  if (!video) throw noVideo(id);
  if (video.posted) throw alreadyPosted('youtube');
  const texts = video.texts?.youtube;
  if (!texts) throw noTexts();
  const key = clipKey(user.id, id);
  // Looked at before YouTube is asked, so a file the sweep has taken never starts an upload.
  const file = video.clip ? await env.FILES.head(key) : null;
  if (!file) throw noClip();
  const read = async (offset: number, length: number) => (await env.FILES.get(key, { range: { offset, length } })) ?? Promise.reject(noClip());
  const short = await publishShort(env, { title: texts.title, description: texts.description, tags: texts.tags }, file.size, read, texts.pinnedComment);
  const post = await upsertPost(env.DB, id, user.id, 'youtube', parsePostLink('youtube', `https://www.youtube.com/shorts/${short.id}`), now);
  const thumbnail = (await env.FILES.head(coverKey(user.id, id))) !== null;
  release(context, user.id, id);
  return json({ post, privacy: short.privacy, commented: short.commented, thumbnail } satisfies YoutubeResponse);
}

/**
 * POST /api/admin/videos/:id/youtube/thumbnail: asked by the Videos page every few seconds after the
 * upload. YouTube applies a thumbnail only once it has processed the video, so until then this
 * answers that it is processing; then it sets the clip's first frame. The Short is the one its post
 * names, so nothing but the video's id is sent.
 */
export async function setYoutubeThumbnail(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params, now } = context;
  const id = videoId(params);
  const video = await selectForPublish(env.DB, id, user.id, 'youtube', now);
  if (!video) throw noVideo(id);
  const short = video.posted?.externalId;
  if (!short) throw new HttpError(409, 'not_on_youtube', 'This video has no YouTube post to give a thumbnail.');
  const state = await shortState(env, short);
  if (state.state !== 'ready') return json(state satisfies ThumbnailResponse);
  const image = await env.FILES.get(coverKey(user.id, id));
  if (!image) return json({ state: 'failed', message: 'Its first frame is no longer on the server.' } satisfies ThumbnailResponse);
  await setThumbnail(env, short, image);
  release(context, user.id, id, true);
  return json({ state: 'set' } satisfies ThumbnailResponse);
}

/**
 * POST /api/admin/videos/:id/tiktok: a post with the creator's choices from the posting window, or a
 * draft to the TikTok inbox; its file sent to TikTok from the bucket in TikTok's chunks. Not for a
 * video already marked posted on TikTok, as for the others.
 */
export async function startTikTok(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params, request, now } = context;
  const id = videoId(params);
  const { mode, choices } = tiktokChoices(await readJsonObject(request));
  const video = await selectForPublish(env.DB, id, user.id, 'tiktok', now);
  if (!video) throw noVideo(id);
  if (video.posted) throw alreadyPosted('tiktok');
  if (!video.clip) throw noClip();
  const key = clipKey(user.id, id);
  const read = async (offset: number, length: number) => (await env.FILES.get(key, { range: { offset, length } })) ?? Promise.reject(noClip());
  const body: TikTokStartResponse = { publishId: await startPost(env, user.id, now, mode, choices, video.clip.bytes, read) };
  return json(body);
}

/**
 * POST /api/admin/videos/:id/tiktok/check `{ publishId }`: asked every few seconds by the Videos page.
 * A post TikTok has published is stored at once, without its link until moderation gives the id;
 * asked again, it gains the link. A draft in the inbox is not a post: the creator posts it in the app.
 */
export async function checkTikTok(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, params, request, now } = context;
  const id = videoId(params);
  const publishId = publishIdValue((await readJsonObject(request)).publishId);
  if (!(await videoExists(env.DB, id, user.id))) throw noVideo(id);
  const status = await postStatus(env, user.id, now, publishId);
  if (status.state !== 'complete') return json(status satisfies TikTokCheckResponse);
  const link = status.postId && status.username ? parsePostLink('tiktok', `https://www.tiktok.com/@${status.username}/video/${status.postId}`) : null;
  const post = await upsertPost(env.DB, id, user.id, 'tiktok', link, now);
  release(context, user.id, id);
  return json({ state: 'published', post, linked: Boolean(link) } satisfies TikTokCheckResponse);
}
