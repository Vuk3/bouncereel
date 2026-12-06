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
// ⚠️ Until Google approves the project's audit (the YouTube API Services audit form), YouTube
// keeps every video it uploads private, whatever it asks for: the answer says which it got, and
// the Videos page says to make it public in YouTube Studio meanwhile.
//
// Quota: 10,000 units a day; an upload costs 1,600 and a comment 50, so about six Shorts a day.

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

/** A token for the next hour, from the channel's refresh token. Asked for each publish: one a request is plenty. */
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

/**
 * Publishes a clip as a Short with its title, description and tags, set as every BounceReel video
 * is: Entertainment, not made for kids, no altered content (a vertical video under three minutes is
 * a Short by itself), then comments its pinned comment under it. Answers its id, what YouTube made
 * of it (`public`, or `private` while the project's audit is pending), and whether the comment
 * went up. The bytes stream from the bucket to YouTube without passing through the Worker's code,
 * as Instagram's do.
 */
export async function publishShort(env: Env, details: ShortDetails, file: R2ObjectBody, comment: string): Promise<{ id: string; privacy: string; commented: boolean | null }> {
  const token = await accessToken(credentials(env));
  const { id, privacy } = await upload(token, details, file);
  log('info', 'Published to YouTube', { youtubeId: id, privacy });
  return { id, privacy, commented: comment ? await commentOn(token, id, comment) : null };
}

async function upload(token: string, details: ShortDetails, file: R2ObjectBody): Promise<{ id: string; privacy: string }> {
  const start = await call('upload', 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(file.size),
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
  // Of known length, so the upload carries its Content-Length.
  const { readable, writable } = new FixedLengthStream(file.size);
  const piped = file.body.pipeTo(writable).catch(() => undefined);
  const res = await call('upload', session, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'video/mp4' },
    body: readable,
    signal: AbortSignal.timeout(300_000),
  });
  await piped;
  const data = (await res.json().catch(() => null)) as ({ id?: string; status?: { privacyStatus?: string } } & GoogleError) | null;
  if (!res.ok || !data?.id) throw refused('upload', res.status, data);
  return { id: data.id, privacy: data.status?.privacyStatus ?? 'private' };
}

/**
 * Comments under the video from the channel: its pinned comment. YouTube lets no app pin one, so
 * it waits for a click in YouTube Studio; on a private video it may not go up at all. False when it
 * does not, and the post stays as it is.
 */
async function commentOn(token: string, videoId: string, text: string): Promise<boolean> {
  try {
    const res = await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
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
