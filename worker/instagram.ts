import { seal, unseal } from './auth/crypto.ts';
import { HttpError } from './lib/http.ts';
import { errorFields, log } from './lib/log.ts';

// Publishing a superadmin's video as a Reel on the site's Instagram account (INSTAGRAM_ACCOUNT_ID,
// wrangler.jsonc), through Meta's Instagram API with Unified login: a system user's token
// (INSTAGRAM_TOKEN, a Worker secret) that never expires, so there is no sign-in to Instagram here
// and nothing to refresh. docs/video-library.md §7 has the flow and how the Meta app is set up.
//
// A Reel goes up in three steps: a container with the caption and a link Instagram fetches the file
// from (`clipLink`), and once Instagram has it and has prepared it (a few seconds to a minute or
// two, which the Videos page waits out by asking) the publish itself. The token travels in a
// header, never in an address, so no log or error carries it.

/**
 * The Graph API version every call names: the Meta app's own when it was made (December 2026), so
 * a newer default never changes an answer under the code. Meta keeps a version for two years.
 */
const VERSION = 'v27.0';
const GRAPH = `https://graph.facebook.com/${VERSION}`;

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
 * Reels (the owner's choice) and the first frame as its cover, as every BounceReel post has, and
 * the link Instagram fetches the file from (`clipLink`). Answers the container's id, which
 * `reelState` and `publishReel` name; a file Instagram could not fetch or take shows there as
 * refused.
 */
export async function startReel(env: Env, caption: string, videoUrl: string): Promise<string> {
  const account = instagramAccount(env);
  const { id } = await graph<{ id: string }>(account, 'POST', `${account.id}/media`, {
    media_type: 'REELS',
    video_url: videoUrl,
    caption,
    share_to_feed: 'true',
    thumb_offset: '0',
  });
  return id;
}

/**
 * Instagram fetches the clip itself, from a link to this Worker, rather than being sent it. A take
 * (110–200 MB) cannot be sent in one request: Cloudflare lets none out of a Worker with a body over
 * 100 MB (it came back 413). Nor in pieces: Instagram's upload host keeps no part of a file sent
 * short (tested December 2026: "Partial request (did not match length of file)", nothing kept).
 * The link carries the account and the video sealed with the Instagram token, so it can be neither
 * guessed nor altered, and an expiry: an hour, while Instagram fetches within a minute or two.
 */
const LINK_MINUTES = 60;
const LINK_PURPOSE = 'clip-link';

export async function clipLink(env: Env, origin: string, userId: number, videoId: number, now: Date): Promise<string> {
  const { token } = instagramAccount(env);
  const sealed = await seal(token, LINK_PURPOSE, JSON.stringify({ u: userId, v: videoId, e: now.getTime() + LINK_MINUTES * 60_000 }));
  return `${origin}/api/clip-links/${sealed}.mp4`;
}

/** The clip a link names, or null for one that is altered, sealed under another token, or past its hour. */
export async function readClipLink(env: Env, sealed: string, now: Date): Promise<{ userId: number; videoId: number } | null> {
  if (!env.INSTAGRAM_TOKEN) return null;
  const text = await unseal(env.INSTAGRAM_TOKEN, LINK_PURPOSE, sealed);
  if (!text) return null;
  const { u, v, e } = JSON.parse(text) as { u: unknown; v: unknown; e: unknown };
  if (typeof u !== 'number' || typeof v !== 'number' || typeof e !== 'number' || e <= now.getTime()) return null;
  return { userId: u, videoId: v };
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
