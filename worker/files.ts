import { CLIP_MAX_BYTES, type ClipTally } from '../shared/api.ts';
import { randomToken } from './auth/crypto.ts';
import { HttpError, privateFile } from './lib/http.ts';
import { errorFields, log } from './lib/log.ts';

// Files that are not rows, in R2 (the FILES bucket, wrangler.jsonc): profile pictures under
// avatars/<account id>/<random name>, and a superadmin's recordings under
// clips/<account id>/<video id>.mp4 for the days the Publishing page sets, with their first frame beside them (.jpg), to
// publish to Instagram, YouTube and TikTok (worker/instagram.ts, youtube.ts, tiktok.ts).
// Nothing in the bucket is public: GET /api/avatars/… serves a picture to its own account and to
// a superadmin (routes/account.ts getAvatar), and a clip leaves only for those three: sent to
// YouTube and TikTok by the Worker, fetched by Instagram through a sealed link that lasts an hour
// (serveClip).

/**
 * A picture as the account page makes it is 256 px square, a WebP or JPEG of 10–40 KB; Google's
 * at that size is about the same. 200 KB leaves room for a PNG from a browser that encodes
 * nothing smaller, and keeps an upload far from the Worker's limits.
 */
export const AVATAR_MAX_BYTES = 200_000;

const EXTENSIONS = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' } as const;
type ImageType = keyof typeof EXTENSIONS;

/** The picture's address on the site, from its key: "avatars/12/k3….webp" → "/api/avatars/12/k3….webp". */
export function avatarUrl(key: string | null): string | null {
  return key ? `/api/${key}` : null;
}

/**
 * What the bytes are, from their first bytes rather than from what the request says: anything but
 * the three image types is refused, so nothing else can be stored and served back as one.
 */
function sniff(b: Uint8Array): ImageType | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((byte, j) => b[i + j] === byte);
  if (b.length > 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (b.length > 3 && at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (b.length > 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  return null;
}

/** Stores a picture for the account under a new name and answers its key; the caller drops the old one. */
export async function storeAvatar(env: Env, userId: number, bytes: Uint8Array): Promise<string> {
  if (bytes.length === 0) throw new HttpError(400, 'invalid_avatar', 'The picture is empty.');
  if (bytes.length > AVATAR_MAX_BYTES) throw new HttpError(413, 'avatar_too_large', 'The picture is too large: 200 KB at most.');
  const type = sniff(bytes);
  if (!type) throw new HttpError(415, 'invalid_avatar', 'The picture must be a WebP, JPEG or PNG image.');
  // 16 random characters: the name cannot be guessed, and a new picture is a new address.
  const key = `avatars/${userId}/${randomToken().slice(0, 16)}.${EXTENSIONS[type]}`;
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
  return key;
}

// ── A superadmin's recordings (clips) ───────────────────────────────────────

/**
 * The parts a clip goes up in. A request body may carry 100 MB on the Workers free plan, and a take
 * is about 2.5 MB a second (16 Mbit/s of picture, src/record/recorder.ts, and what Chrome adds: a
 * 38 s take was 94 MB), over 200 MB at the longest, 90 s; parts of 32 MiB carry that in seven.
 * R2 wants every part but the last the same size, and 5 MiB at least.
 */
export const CLIP_PART_BYTES = 32 * 1024 * 1024;
/** Parts in the largest clip (CLIP_MAX_BYTES): the most an upload may have. */
export const CLIP_MAX_PARTS = Math.ceil(CLIP_MAX_BYTES / CLIP_PART_BYTES);

/** Where a video's clip is: one per video, a new upload replacing the last. */
export function clipKey(userId: number, videoId: number): string {
  return `clips/${userId}/${videoId}.mp4`;
}

/** Where its first frame is, the thumbnail YouTube is given: beside the clip, swept and deleted with it. */
export function coverKey(userId: number, videoId: number): string {
  return `clips/${userId}/${videoId}.jpg`;
}

/**
 * The one byte range a Range header asks for, as R2 takes it: from an offset (to an end or to the
 * file's end) or the last n bytes. Null for no header, or for one this does not serve (several
 * ranges, or malformed), which gets the whole file, as HTTP allows.
 */
function byteRange(header: string | null): R2Range | null {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!m || (m[1] === '' && m[2] === '')) return null;
  if (m[1] === '') return Number(m[2]) > 0 ? { suffix: Number(m[2]) } : null;
  const offset = Number(m[1]);
  if (m[2] === '') return { offset };
  const last = Number(m[2]);
  return last >= offset ? { offset, length: last - offset + 1 } : null;
}

/**
 * A clip for Instagram's fetcher, through its link (worker/instagram.ts clipLink): the whole file,
 * or the range it asks for (206), and for HEAD its headers alone. Streamed from the bucket without
 * passing through the Worker's code; a response, unlike a request, may carry any size. Nothing may
 * keep a copy.
 */
export async function serveClip(env: Env, request: Request, key: string): Promise<Response> {
  const headers = (object: R2Object) =>
    new Headers({ 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', ETag: object.httpEtag, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  const head = await env.FILES.head(key);
  if (!head) throw new HttpError(404, 'not_found', 'No such file.');
  const size = head.size;
  const h = headers(head);
  const asked = request.method === 'HEAD' ? null : byteRange(request.headers.get('Range'));
  // The bytes asked for, within the file: from an offset to the end asked (or the file's end), or the last n.
  const from = asked === null ? 0 : 'suffix' in asked ? Math.max(0, size - asked.suffix) : (asked.offset ?? 0);
  const to = asked === null ? size : 'suffix' in asked ? size : Math.min(size, asked.length === undefined ? size : from + asked.length);
  if (asked && from >= size) {
    h.set('Content-Range', `bytes */${size}`);
    return new Response(null, { status: 416, headers: h });
  }
  h.set('Content-Length', String(to - from));
  if (request.method === 'HEAD') return new Response(null, { headers: h });
  const object = await env.FILES.get(key, asked ? { range: { offset: from, length: to - from } } : {});
  if (!object) throw new HttpError(404, 'not_found', 'No such file.');
  if (!asked) return new Response(object.body, { headers: h });
  h.set('Content-Range', `bytes ${from}-${to - 1}/${size}`);
  return new Response(object.body, { status: 206, headers: h });
}

/**
 * A recording's file as a download, under the name Record gave it, for its owner (a take no longer in
 * Downloads). Whole, streamed from the bucket; HEAD answers without the
 * bytes, so the page can see the file is there before it asks the browser to save it.
 */
export async function downloadClip(env: Env, request: Request, key: string, fileName: string): Promise<Response> {
  const head = await env.FILES.head(key);
  if (!head) throw new HttpError(409, 'no_clip', 'Its file is not on the server any more.');
  // The name as given, and an ASCII one for an old browser: quotes and backslashes out, anything else as underscores.
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const headers = new Headers({
    'Content-Type': 'video/mp4',
    'Content-Length': String(head.size),
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  if (request.method === 'HEAD') return new Response(null, { headers });
  const object = await env.FILES.get(key);
  if (!object) throw new HttpError(409, 'no_clip', 'Its file is not on the server any more.');
  return new Response(object.body, { headers });
}

/**
 * A first frame as the page draws it is a 1080×1920 JPEG of 0.2–0.6 MB. YouTube takes a thumbnail
 * of 2 MB at most (the limit its older documents give; the newer say 50): what passes here passes
 * there.
 */
export const COVER_MAX_BYTES = 2_000_000;

/** Stores a clip's first frame, a JPEG by its bytes, replacing any before. */
export async function storeCover(env: Env, key: string, bytes: Uint8Array): Promise<void> {
  if (bytes.length === 0) throw new HttpError(400, 'invalid_cover', 'The first frame is empty.');
  if (bytes.length > COVER_MAX_BYTES) throw new HttpError(413, 'cover_too_large', 'The first frame is too large: 2 MB at most.');
  if (sniff(bytes) !== 'image/jpeg') throw new HttpError(415, 'invalid_cover', 'The first frame must be a JPEG.');
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
}

/** Starts a clip's upload in parts; answers R2's id for it, which each part names. */
export async function startClip(env: Env, key: string): Promise<string> {
  const upload = await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: 'video/mp4' } });
  return upload.uploadId;
}

/** R2 refuses a part or the end of an upload it does not have open: started under another key, finished, or too old. */
function uploadGone(): HttpError {
  return new HttpError(409, 'upload_gone', 'That upload is no longer open: start it again.');
}

/** Stores one part of a clip (its body streams straight into R2); answers its etag, which the end of the upload names. */
export async function putClipPart(env: Env, key: string, uploadId: string, part: number, body: ReadableStream): Promise<string> {
  try {
    return (await env.FILES.resumeMultipartUpload(key, uploadId).uploadPart(part, body)).etag;
  } catch (err) {
    log('warn', 'Clip part refused', { key, part, ...errorFields(err) });
    throw uploadGone();
  }
}

/**
 * Puts a clip's parts together; answers its size. What arrived is checked before anything uses
 * it: Instagram's limit, and the bytes of an MP4 (`ftyp` at the fifth byte) rather than what the
 * page said it sent. A clip that fails either is deleted.
 */
export async function finishClip(env: Env, key: string, uploadId: string, parts: R2UploadedPart[]): Promise<number> {
  let size: number;
  try {
    size = (await env.FILES.resumeMultipartUpload(key, uploadId).complete(parts)).size;
  } catch (err) {
    log('warn', 'Clip upload not completed', { key, parts: parts.length, ...errorFields(err) });
    throw uploadGone();
  }
  const head = await env.FILES.get(key, { range: { offset: 0, length: 12 } });
  const b = new Uint8Array(head ? await head.arrayBuffer() : new ArrayBuffer(0));
  const mp4 = b.length >= 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70;
  if (size > CLIP_MAX_BYTES || !mp4) {
    await env.FILES.delete(key);
    throw size > CLIP_MAX_BYTES
      ? new HttpError(413, 'clip_too_large', `The file is too large: Instagram takes ${CLIP_MAX_BYTES / 1e6} MB at most.`)
      : new HttpError(415, 'invalid_clip', 'The file must be an MP4.');
  }
  return size;
}

/** A recording's account and video from its key, "clips/12/345.mp4" → 12 and 345; null for a first frame (.jpg). */
function clipIds(key: string): { userId: number; videoId: number } | null {
  const m = /^clips\/(\d+)\/(\d+)\.mp4$/.exec(key);
  return m ? { userId: Number(m[1]), videoId: Number(m[2]) } : null;
}

function tally(objects: R2Object[]): ClipTally {
  return { clips: objects.filter((o) => clipIds(o.key)).length, bytes: objects.reduce((sum, o) => sum + o.size, 0) };
}

/**
 * The recordings' files, every account's (`userId` null) or one's, split at `days` before `now`:
 * within them, and past them. Page after page, as a list gives 1,000 at most; a month of takes is
 * some two hundred objects (a take and its first frame, three a day). A list is one of R2's Class A
 * operations, a million a month free.
 */
async function clipFiles(env: Env, now: Date, days: number, userId: number | null): Promise<{ held: R2Object[]; expired: R2Object[] }> {
  const before = now.getTime() - days * 86_400_000;
  const all: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.FILES.list({ prefix: userId === null ? 'clips/' : `clips/${userId}/`, cursor, limit: 1000 });
    all.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return { held: all.filter((o) => o.uploaded.getTime() >= before), expired: all.filter((o) => o.uploaded.getTime() < before) };
}

/**
 * What the bucket holds of every superadmin's recordings now, within their days and past them, and
 * the keys of the MP4s there (the Publishing page lists a superadmin's that are).
 */
export async function countClips(env: Env, now: Date, days: number): Promise<{ held: ClipTally; expired: ClipTally; present: Set<string> }> {
  const { held, expired } = await clipFiles(env, now, days, null);
  const present = new Set([...held, ...expired].map((o) => o.key).filter((key) => clipIds(key)));
  return { held: tally(held), expired: tally(expired), present };
}

/**
 * Deletes the recordings past their `days` (the Publishing page's setting, videos.ts
 * selectClipDays), every account's or one's. Their time is up whatever the rows say (videos.ts
 * reads `clip_at` against the request's time); nothing runs on a schedule here (worker/CLAUDE.md),
 * so each finished upload sweeps the account's, and the Publishing page's Refresh everyone's.
 * `kept` is each account's videos whose MP4 is still there, for videos.ts forgetMissingClips to
 * bring the rows in line with the bucket.
 */
export async function sweepClips(env: Env, now: Date, days: number, userId: number | null): Promise<{ held: ClipTally; swept: ClipTally; kept: Map<number, number[]> }> {
  const { held, expired } = await clipFiles(env, now, days, userId);
  // A delete takes 1,000 keys at most, and costs nothing (DeleteObject is one of R2's free operations).
  for (let i = 0; i < expired.length; i += 1000) await env.FILES.delete(expired.slice(i, i + 1000).map((o) => o.key));
  const kept = new Map<number, number[]>();
  for (const o of held) {
    const ids = clipIds(o.key);
    if (ids) kept.set(ids.userId, [...(kept.get(ids.userId) ?? []), ids.videoId]);
  }
  return { held: tally(held), swept: tally(expired), kept };
}

/** Deletes every clip of an account (one deleting itself). */
export async function deleteClips(env: Env, userId: number): Promise<void> {
  const listed = await env.FILES.list({ prefix: `clips/${userId}/`, limit: 1000 });
  if (listed.objects.length) await env.FILES.delete(listed.objects.map((o) => o.key));
}

/** Removes a stored file; a key already gone, or none, is fine. */
export async function deleteFile(env: Env, key: string | null): Promise<void> {
  if (key) await env.FILES.delete(key);
}

/** A stored file as an answer, or 404 when it is not there (a picture replaced since the page loaded). */
export async function serveFile(env: Env, key: string): Promise<Response> {
  const object = await env.FILES.get(key);
  if (!object) throw new HttpError(404, 'not_found', 'No such file.');
  return privateFile(object.body, object.httpMetadata?.contentType ?? 'application/octet-stream', object.httpEtag);
}

/**
 * Copies the Google account's picture as the profile picture (Google sign-in, an account with
 * none). Only from Google's own picture host, at 256 px; anything that goes wrong leaves the
 * account without a picture rather than failing the sign-in.
 */
export async function importGoogleAvatar(env: Env, userId: number, picture: string): Promise<string | null> {
  try {
    const url = new URL(picture);
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.googleusercontent.com')) return null;
    // Google's picture addresses end in their size, "=s96-c": ask for the size the page draws.
    url.pathname = url.pathname.replace(/=s\d+(-c)?$/, '=s256-c');
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    return await storeAvatar(env, userId, bytes);
  } catch (err) {
    log('warn', 'Google picture not copied', { userId, ...errorFields(err) });
    return null;
  }
}
