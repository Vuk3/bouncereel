import { HttpError } from './lib/http.ts';
import { errorFields, log } from './lib/log.ts';

// Publishing a superadmin's video as a Short on BounceReel's YouTube channel (@bounce_reel), through
// the YouTube Data API. The client is its own Google Cloud project, BounceReel Publishing
// (YOUTUBE_CLIENT_ID in wrangler.jsonc, its secret YOUTUBE_CLIENT_SECRET), apart from Google
// sign-in's so the customers' sign-in never asks for YouTube; the channel granted it upload and
// comments once, and the refresh token from then (YOUTUBE_REFRESH_TOKEN) gets a one-hour token
// whenever one is needed. Google keeps a refresh token until it is revoked or goes six months
// unused. docs/video-library.md §7 has the flow and how the project is set up.
//
// A Short goes up public: Google's quota and compliance guide (read December 2026) says uploads
// from a project that was never audited are not held private. The answer still says what YouTube
// made of it, and the Videos page says so if it is ever anything else.
//
// Quota, per project and day: 100 uploads, a bucket of their own (the audit, YouTube's form, is only
// for more), and 10,000 units for the rest, of which a comment or a thumbnail is 50 and a look at
// whether a video is processed 1.

interface Credentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

/** The client and the channel's grant; fails closed, saying so, while one is missing. */
function credentials(env: Env): Credentials {
  if (!env.YOUTUBE_CLIENT_ID || !env.YOUTUBE_CLIENT_SECRET || !env.YOUTUBE_REFRESH_TOKEN) {
    throw new HttpError(503, 'youtube_off', 'Publishing to YouTube is not set up: the Worker needs YOUTUBE_CLIENT_SECRET and YOUTUBE_REFRESH_TOKEN.');
  }
  return { clientId: env.YOUTUBE_CLIENT_ID, clientSecret: env.YOUTUBE_CLIENT_SECRET, refreshToken: env.YOUTUBE_REFRESH_TOKEN };
}

interface GoogleError {
  error?: string | { message?: string; errors?: { reason?: string; message?: string }[] };
  error_description?: string;
}

/** What Google's refusal says, for the page. The token's own refusal (`invalid_grant`) means the channel must grant it again. */
function refused(what: string, status: number, data: GoogleError | null): HttpError {
  const e = data?.error;
  const reason = typeof e === 'object' ? e.errors?.[0]?.reason : e;
  const message = typeof e === 'object' ? e.message : data?.error_description;
  log('warn', 'YouTube refused a call', { what, status, reason, error: message });
  if (reason === 'invalid_grant') {
    return new HttpError(502, 'youtube_grant', 'YouTube no longer takes the channel’s grant: get a new refresh token (docs/video-library.md §7).');
  }
  if (reason === 'quotaExceeded' || reason === 'uploadLimitExceeded') {
    return new HttpError(429, 'youtube_quota', 'YouTube’s limit for today is used: publish it tomorrow.');
  }
  return new HttpError(502, 'youtube_error', `YouTube said: ${(message || `it answered ${status}`).replace(/\.$/, '')}.`);
}

function unreachable(what: string, err: unknown): HttpError {
  log('warn', 'YouTube not reached', { what, ...errorFields(err) });
  return new HttpError(502, 'youtube_unreachable', 'YouTube could not be reached. Try again.');
}

async function call(what: string, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    throw unreachable(what, err);
  }
}

/**
 * A token for the next hour, kept while it lasts: the Videos page asks every few seconds whether a
 * Short is processed, and one token serves them all. An isolate that starts again simply asks anew.
 */
let held: { token: string; until: number } | null = null;

async function token(env: Env): Promise<string> {
  if (held && held.until > Date.now()) return held.token;
  const fresh = await accessToken(credentials(env));
  held = { token: fresh, until: Date.now() + 50 * 60_000 };
  return fresh;
}

async function accessToken(c: Credentials): Promise<string> {
  const res = await call('token', 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: 'refresh_token' }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => null)) as ({ access_token?: string } & GoogleError) | null;
  if (!res.ok || !data?.access_token) throw refused('token', res.status, data);
  return data.access_token;
}

export interface ShortDetails {
  title: string;
  description: string;
  tags: string[];
}

/** A range of the clip, read from the bucket. */
export type ReadRange = (offset: number, length: number) => Promise<R2ObjectBody>;

/**
 * Publishes a clip as a Short with its title, description and tags, set as every BounceReel video
 * is: Entertainment, not made for kids, no altered content (a vertical video under three minutes is
 * a Short by itself), then comments its pinned comment under it. Answers its id, what YouTube made
 * of it (`public`, as asked, unless YouTube holds it back), and whether the comment
 * went up. The bytes stream from the bucket to YouTube in pieces (`upload`), without passing
 * through the Worker's code.
 */
export async function publishShort(env: Env, details: ShortDetails, size: number, read: ReadRange, comment: string): Promise<{ id: string; privacy: string; commented: boolean | null }> {
  const bearer = await token(env);
  const { id, privacy } = await upload(bearer, details, size, read);
  log('info', 'Published to YouTube', { youtubeId: id, privacy });
  return { id, privacy, commented: comment ? await commentOn(bearer, id, comment) : null };
}

/** Where YouTube is with a video it took: still processing, done (a thumbnail may be set now, not before), or failed. */
export async function shortState(env: Env, id: string): Promise<{ state: 'processing' } | { state: 'ready' } | { state: 'failed'; message: string }> {
  const res = await call('state', `https://www.googleapis.com/youtube/v3/videos?part=processingDetails&id=${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${await token(env)}` },
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => null)) as ({ items?: { processingDetails?: { processingStatus?: string; processingFailureReason?: string } }[] } & GoogleError) | null;
  if (!res.ok || !data) throw refused('state', res.status, data);
  const details = data.items?.[0]?.processingDetails;
  if (!data.items?.length) return { state: 'failed', message: 'YouTube no longer has the video.' };
  if (details?.processingStatus === 'succeeded') return { state: 'ready' };
  if (details?.processingStatus === 'failed' || details?.processingStatus === 'terminated') {
    return { state: 'failed', message: `YouTube could not process it (${details.processingFailureReason ?? details.processingStatus}).` };
  }
  return { state: 'processing' };
}

/** Sets a video's thumbnail: its first frame, as the page drew it from the file. */
export async function setThumbnail(env: Env, id: string, image: R2ObjectBody): Promise<void> {
  const res = await call('thumbnail', `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(id)}&uploadType=media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token(env)}`, 'Content-Type': 'image/jpeg' },
    body: await image.arrayBuffer(),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw refused('thumbnail', res.status, (await res.json().catch(() => null)) as GoogleError | null);
}

/**
 * The pieces a file goes to YouTube in. Cloudflare lets no request out of a Worker with a body
 * over 100 MB: a whole 150 MB take came back 413 (TikTok's chunks stay under it for the same
 * reason). A resumable upload takes pieces of any multiple of 256 KiB but the last; 64 MiB is 256.
 */
const PIECE = 64 * 1024 * 1024;

/**
 * A resumable upload: started with the video's details, then the file a piece at a time, each read
 * from the bucket as a range. YouTube answers every piece but the last with 308 and how far it has
 * the file (`Range: bytes=0-N`), and the next piece starts there; the last answers the video.
 */
async function upload(bearer: string, details: ShortDetails, size: number, read: ReadRange): Promise<{ id: string; privacy: string }> {
  const start = await call('upload', 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${bearer}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(size),
      'X-Upload-Content-Type': 'video/mp4',
    },
    body: JSON.stringify({
      snippet: { title: details.title, description: details.description, tags: details.tags, categoryId: '24', defaultLanguage: 'en', defaultAudioLanguage: 'en' },
      status: { privacyStatus: 'public', selfDeclaredMadeForKids: false, containsSyntheticMedia: false },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const session = start.headers.get('Location');
  if (!start.ok || !session) throw refused('upload', start.status, (await start.json().catch(() => null)) as GoogleError | null);
  let offset = 0;
  // A piece YouTube kept none of is sent once more; a second time, the upload stops.
  for (let stalled = 0; ; ) {
    const length = Math.min(PIECE, size - offset);
    const part = await read(offset, length);
    // Of known length, so the piece carries its Content-Length.
    const { readable, writable } = new FixedLengthStream(length);
    const piped = part.body.pipeTo(writable).catch(() => undefined);
    const res = await call('upload', session, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${offset}-${offset + length - 1}/${size}` },
      body: readable,
      // 308 here is YouTube's "resume incomplete", not a redirect to follow.
      redirect: 'manual',
      signal: AbortSignal.timeout(300_000),
    });
    await piped;
    if (res.status === 308) {
      await res.body?.cancel();
      const kept = /bytes=0-(\d+)/.exec(res.headers.get('Range') ?? '');
      const next = kept ? Number(kept[1]) + 1 : 0;
      stalled = next > offset ? 0 : stalled + 1;
      if (stalled === 2 || next >= size) {
        log('warn', 'YouTube stopped taking a file', { offset, next, size });
        throw new HttpError(502, 'youtube_error', 'YouTube stopped taking the file. Try again.');
      }
      offset = next;
      continue;
    }
    const data = (await res.json().catch(() => null)) as ({ id?: string; status?: { privacyStatus?: string } } & GoogleError) | null;
    if (!res.ok || !data?.id) throw refused('upload', res.status, data);
    return { id: data.id, privacy: data.status?.privacyStatus ?? 'private' };
  }
}

/**
 * Comments under the video from the channel: its pinned comment. YouTube lets no app pin one, so
 * it waits for a click in YouTube Studio; on a private video it may not go up at all. False when it
 * does not, and the post stays as it is.
 */
async function commentOn(bearer: string, videoId: string, text: string): Promise<boolean> {
  try {
    const res = await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
      method: 'POST',
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ snippet: { videoId, topLevelComment: { snippet: { textOriginal: text } } } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return true;
    refused('comment', res.status, (await res.json().catch(() => null)) as GoogleError | null);
    return false;
  } catch (err) {
    log('warn', 'YouTube comment not posted', errorFields(err));
    return false;
  }
}
