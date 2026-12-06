import { HttpError } from './lib/http.ts';
import { errorFields, log } from './lib/log.ts';

// Publishing a superadmin's video as a Reel on the site's Instagram account (INSTAGRAM_ACCOUNT_ID,
// wrangler.jsonc), through Meta's Instagram API with Unified login: a system user's token
// (INSTAGRAM_TOKEN, a Worker secret) that never expires, so there is no sign-in to Instagram here
// and nothing to refresh. docs/video-library.md §7 has the flow and how the Meta app is set up.
//
// A Reel goes up in three steps: a container with the caption, the file's bytes sent into it (from
// the bucket, by the Worker: the clip is never public), and once Instagram has prepared it (a few
// seconds to a minute or two, which the Videos page waits out by asking) the publish itself.
// The token travels in a header, never in an address, so no log or error carries it.

/**
 * The Graph API version every call names: the Meta app's own when it was made (December 2026), so
 * a newer default never changes an answer under the code. Meta keeps a version for two years.
 */
const VERSION = 'v27.0';
const GRAPH = `https://graph.facebook.com/${VERSION}`;
const UPLOAD = `https://rupload.facebook.com/ig-api-upload/${VERSION}`;

interface Account {
  id: string;
  token: string;
}

/** The account publishing goes to; fails closed, saying so, while the token is not set. */
export function instagramAccount(env: Env): Account {
  if (!env.INSTAGRAM_TOKEN || !env.INSTAGRAM_ACCOUNT_ID) {
    throw new HttpError(503, 'instagram_off', 'Publishing to Instagram is not set up: the Worker has no INSTAGRAM_TOKEN.');
  }
  return { id: env.INSTAGRAM_ACCOUNT_ID, token: env.INSTAGRAM_TOKEN };
}

/** A refusal: the Graph API's `error`, or the upload host's `debug_info`, which has a shape of its own. */
interface GraphError {
  error?: { message?: string; error_user_msg?: string; code?: number; error_subcode?: number };
  debug_info?: { type?: string; message?: string };
}

/** What Instagram's refusal says, for the page: its message for people when it has one. */
function refused(what: string, status: number, data: GraphError | null): HttpError {
  const e = data?.error;
  const debug = data?.debug_info;
  log('warn', 'Instagram refused a call', { what, status, code: e?.code, subcode: e?.error_subcode, error: e?.message ?? debug?.message, type: debug?.type });
  const said = (e?.error_user_msg || e?.message || debug?.message || `it answered ${status}`).replace(/\.$/, '');
  return new HttpError(502, 'instagram_error', `Instagram said: ${said}.`);
}

function unreachable(what: string, err: unknown): HttpError {
  log('warn', 'Instagram not reached', { what, ...errorFields(err) });
  return new HttpError(502, 'instagram_unreachable', 'Instagram could not be reached. Try again.');
}

/** One Graph API call: GET with its fields in the address, POST with them as a form. */
async function graph<T>(account: Account, method: 'GET' | 'POST', path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${GRAPH}/${path}`);
  if (method === 'GET') for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${account.token}` },
      body: method === 'POST' ? new URLSearchParams(params) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw unreachable(path, err);
  }
  const data = (await res.json().catch(() => null)) as (T & GraphError) | null;
  if (!res.ok || !data || data.error) throw refused(path.replace(/^\d+\//, ''), res.status, data);
  return data;
}

/**
 * Hands a clip to Instagram as a Reel, with its caption, shared to the profile's grid as well as
 * Reels (the owner's choice) and the first frame as its cover, as every BounceReel post has. Answers
 * the container's id, which `reelState` and `publishReel` name. The bytes stream from the bucket to
 * Instagram without passing through the Worker's own code, so a 200 MB take costs it no CPU time.
 *
 * Instagram's upload host now and then turns down a file it takes the next time (a 400 with nothing
 * said, seen in testing): one more try, in a fresh container from a fresh read (`open`), before the
 * page hears of it. The container left behind is never published and expires within a day.
 */
export async function startReel(env: Env, caption: string, open: () => Promise<R2ObjectBody>): Promise<string> {
  const account = instagramAccount(env);
  for (let tries = 1; ; tries++) {
    const { id } = await graph<{ id: string }>(account, 'POST', `${account.id}/media`, {
      media_type: 'REELS',
      upload_type: 'resumable',
      caption,
      share_to_feed: 'true',
      thumb_offset: '0',
    });
    try {
      await upload(account, id, await open());
      return id;
    } catch (err) {
      if (tries === 2 || !(err instanceof HttpError) || err.code === 'no_clip') throw err;
      log('warn', 'Instagram upload tried again', { container: id });
    }
  }
}

/** A clip's bytes into a container. */
async function upload(account: Account, id: string, file: R2ObjectBody): Promise<void> {
  // Of known length, so the upload carries the Content-Length Instagram checks against file_size.
  const { readable, writable } = new FixedLengthStream(file.size);
  const piped = file.body.pipeTo(writable).catch(() => undefined);
  let res: Response;
  try {
    res = await fetch(`${UPLOAD}/${id}`, {
      method: 'POST',
      headers: { Authorization: `OAuth ${account.token}`, offset: '0', file_size: String(file.size) },
      body: readable,
      signal: AbortSignal.timeout(300_000),
    });
  } catch (err) {
    throw unreachable('upload', err);
  }
  await piped;
  const data = (await res.json().catch(() => null)) as ({ success?: boolean } & GraphError) | null;
  if (!res.ok || !data?.success) throw refused('upload', res.status, data);
}

/** Where a container is: still being prepared, ready to publish, published already, or refused (in Instagram's words). */
export type ReelState = { state: 'processing' } | { state: 'ready' } | { state: 'published' } | { state: 'failed'; message: string };

export async function reelState(env: Env, container: string): Promise<ReelState> {
  const { status_code: code, status } = await graph<{ status_code?: string; status?: string }>(instagramAccount(env), 'GET', container, {
    fields: 'status_code,status',
  });
  if (code === 'FINISHED') return { state: 'ready' };
  if (code === 'PUBLISHED') return { state: 'published' };
  if (code === 'ERROR' || code === 'EXPIRED') {
    log('warn', 'Instagram did not take a Reel', { code, status });
    return { state: 'failed', message: status || (code === 'EXPIRED' ? 'It waited too long to be published.' : 'It could not be prepared.') };
  }
  return { state: 'processing' };
}

/** Publishes a prepared container; answers the post's id and its link, when Instagram gives one. */
export async function publishReel(env: Env, container: string): Promise<{ id: string; permalink: string | null }> {
  const account = instagramAccount(env);
  const { id } = await graph<{ id: string }>(account, 'POST', `${account.id}/media_publish`, { creation_id: container });
  // Published is published: a link that does not come only leaves the post without one, to paste.
  const media = await graph<{ permalink?: string }>(account, 'GET', id, { fields: 'permalink' }).catch(() => null);
  return { id, permalink: media?.permalink ?? null };
}

/**
 * Comments under a post from the account itself: the video's pinned comment. Instagram lets no app
 * pin one, so it waits there for a tap in the app. A comment that does not go up leaves the post
 * as it is; false says so.
 */
export async function commentOn(env: Env, mediaId: string, text: string): Promise<boolean> {
  try {
    await graph(instagramAccount(env), 'POST', `${mediaId}/comments`, { message: text });
    return true;
  } catch {
    return false;
  }
}
