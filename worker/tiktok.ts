import { seal, unseal } from './auth/crypto.ts';
import { HttpError } from './lib/http.ts';
import { errorFields, log } from './lib/log.ts';

// Publishing a superadmin's video to TikTok, through its Content Posting API: straight to the
// profile (Direct Post, scope video.publish) or to the creator's TikTok inbox as a draft
// (video.upload). The account is connected once with Login Kit (routes/tiktok.ts). docs/video-library.md
// §7 has the flow, how the TikTok app is set up, and the posting window TikTok's guidelines require.
//
// Unlike Meta's and Google's, TikTok's grant changes as it is used: an access token lasts two hours,
// and refreshing it returns a new refresh token (valid 180 days) in place of the one sent, which
// stops working at once. So the grant lives in D1 (channel_tokens, sealed with a key drawn from the
// client secret) and is written back on every refresh. Until TikTok approves the app, posts are
// private and only to a private account (the API says so: unaudited_client_can_only_post_to_private_accounts).

const AUTHORIZE = 'https://www.tiktok.com/v2/auth/authorize/';
const API = 'https://open.tiktokapis.com/v2';
/** What the app asks for, and the review was told: the account's name and picture, posting, drafts. */
export const TIKTOK_SCOPES = ['user.info.basic', 'video.publish', 'video.upload'];
const PLATFORM = 'tiktok';
/** Keeps the tokens' key apart from any other use of the client secret. */
const SEAL_PURPOSE = 'tiktok-grant';

interface Client {
  key: string;
  secret: string;
}

/** The TikTok app's credentials (sandbox's or live, both Worker secrets); fails closed, saying so. */
export function tiktokClient(env: Env): Client {
  if (!env.TIKTOK_CLIENT_KEY || !env.TIKTOK_CLIENT_SECRET) {
    throw new HttpError(503, 'tiktok_off', 'Publishing to TikTok is not set up: the Worker needs TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET.');
  }
  return { key: env.TIKTOK_CLIENT_KEY, secret: env.TIKTOK_CLIENT_SECRET };
}

/** TikTok's consent page for the app's scopes; `state` comes back with the code, as the cookie holds it. */
export function authorizeUrl(env: Env, redirectUri: string, state: string): string {
  const url = new URL(AUTHORIZE);
  url.search = new URLSearchParams({
    client_key: tiktokClient(env).key,
    scope: TIKTOK_SCOPES.join(','),
    response_type: 'code',
    redirect_uri: redirectUri,
    state,
  }).toString();
  return url.toString();
}

// ── The grant ──────────────────────────────────────────────────────────────

/** What is kept sealed in channel_tokens. Times are epoch milliseconds. */
interface Grant {
  accessToken: string;
  accessUntil: number;
  refreshToken: string;
  refreshUntil: number;
  openId: string;
  scope: string;
  /** The account's @name, for its posts' links (from creator_info at connect). */
  username: string;
}

interface TokenAnswer {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_expires_in?: number;
  open_id?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

/** POST /v2/oauth/token/: a code exchanged, or a refresh token used up for a new pair. */
async function token(env: Env, params: Record<string, string>, now: number): Promise<Omit<Grant, 'username'>> {
  const client = tiktokClient(env);
  let res: Response;
  try {
    res = await fetch(`${API}/oauth/token/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
      body: new URLSearchParams({ client_key: client.key, client_secret: client.secret, ...params }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw unreachable('token', err);
  }
  const data = (await res.json().catch(() => null)) as TokenAnswer | null;
  if (!res.ok || !data?.access_token || !data.refresh_token) {
    log('warn', 'TikTok refused a token', { grant: params.grant_type, status: res.status, error: data?.error, description: data?.error_description });
    throw new HttpError(502, 'tiktok_grant', 'TikTok no longer takes the connection: connect TikTok again.');
  }
  return {
    accessToken: data.access_token,
    accessUntil: now + (data.expires_in ?? 7200) * 1000,
    refreshToken: data.refresh_token,
    refreshUntil: now + (data.refresh_expires_in ?? 15_552_000) * 1000,
    openId: data.open_id ?? '',
    scope: data.scope ?? '',
  };
}

/** The code TikTok's consent page sent back, for the account's first grant. */
export async function exchangeCode(env: Env, code: string, redirectUri: string, now: Date): Promise<Omit<Grant, 'username'>> {
  return token(env, { code, grant_type: 'authorization_code', redirect_uri: redirectUri }, now.getTime());
}

async function readGrant(env: Env): Promise<Grant | null> {
  const row = await env.DB.prepare('SELECT sealed FROM channel_tokens WHERE platform = ?1').bind(PLATFORM).first<{ sealed: string }>();
  if (!row) return null;
  const text = await unseal(tiktokClient(env).secret, SEAL_PURPOSE, row.sealed);
  return text ? (JSON.parse(text) as Grant) : null;
}

export async function saveGrant(env: Env, grant: Grant, userId: number, now: Date): Promise<void> {
  const sealed = await seal(tiktokClient(env).secret, SEAL_PURPOSE, JSON.stringify(grant));
  await env.DB.prepare(
    `INSERT INTO channel_tokens (platform, sealed, updated_at, user_id) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (platform) DO UPDATE SET sealed = excluded.sealed, updated_at = excluded.updated_at, user_id = excluded.user_id`,
  )
    .bind(PLATFORM, sealed, now.toISOString(), userId)
    .run();
}

/** Forgets the account, telling TikTok to revoke the grant first; a refusal there still forgets it here. */
export async function disconnect(env: Env): Promise<void> {
  const grant = await readGrant(env).catch(() => null);
  if (grant) {
    const client = tiktokClient(env);
    await fetch(`${API}/oauth/revoke/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: client.key, client_secret: client.secret, token: grant.accessToken }),
      signal: AbortSignal.timeout(10_000),
    }).catch((err: unknown) => log('warn', 'TikTok revoke not reached', errorFields(err)));
  }
  await env.DB.prepare('DELETE FROM channel_tokens WHERE platform = ?1').bind(PLATFORM).run();
}

/** The account's grant with an access token good for a few more minutes, refreshed (and saved) when it is not; null when none is connected. */
async function liveGrant(env: Env, userId: number, now: Date): Promise<Grant | null> {
  const grant = await readGrant(env);
  if (!grant) return null;
  if (grant.accessUntil - now.getTime() > 5 * 60_000) return grant;
  if (grant.refreshUntil <= now.getTime()) throw new HttpError(409, 'tiktok_grant', 'The TikTok connection has run out: connect TikTok again.');
  const fresh: Grant = { ...(await token(env, { grant_type: 'refresh_token', refresh_token: grant.refreshToken }, now.getTime())), username: grant.username };
  await saveGrant(env, fresh, userId, now);
  return fresh;
}

async function grantOrThrow(env: Env, userId: number, now: Date): Promise<Grant> {
  const grant = await liveGrant(env, userId, now);
  if (!grant) throw new HttpError(409, 'tiktok_not_connected', 'Connect TikTok first.');
  return grant;
}

// ── Calls ──────────────────────────────────────────────────────────────────

interface Answer<T> {
  data?: T;
  error?: { code?: string; message?: string; log_id?: string };
}

/** What a refusal means for the page, in words to act on. */
const REFUSALS: Record<string, [number, string]> = {
  unaudited_client_can_only_post_to_private_accounts: [403, 'Until TikTok approves the app, it can post only to a private account: make the account private for now, or wait for the approval.'],
  spam_risk_too_many_posts: [429, 'TikTok’s limit of posts for today is reached on this account: post it tomorrow.'],
  spam_risk_user_banned_from_posting: [403, 'TikTok does not let this account post right now.'],
  reached_active_user_cap: [429, 'TikTok’s limit of accounts for this app is reached for today.'],
  privacy_level_option_mismatch: [400, 'That audience is not one this account offers: choose another.'],
  access_token_invalid: [409, 'The TikTok connection no longer works: connect TikTok again.'],
  scope_not_authorized: [409, 'The TikTok connection lacks a permission: connect TikTok again and allow everything it asks.'],
  rate_limit_exceeded: [429, 'TikTok asks to slow down: try again in a minute.'],
};

function refused(what: string, status: number, error: Answer<unknown>['error']): HttpError {
  log('warn', 'TikTok refused a call', { what, status, code: error?.code, error: error?.message, logId: error?.log_id });
  const known = error?.code ? REFUSALS[error.code] : undefined;
  if (known) return new HttpError(known[0], error?.code === 'access_token_invalid' || error?.code === 'scope_not_authorized' ? 'tiktok_grant' : 'tiktok_refused', known[1]);
  return new HttpError(502, 'tiktok_error', `TikTok said: ${(error?.message || `it answered ${status}`).replace(/\.$/, '')}.`);
}

function unreachable(what: string, err: unknown): HttpError {
  log('warn', 'TikTok not reached', { what, ...errorFields(err) });
  return new HttpError(502, 'tiktok_unreachable', 'TikTok could not be reached. Try again.');
}

async function call<T>(what: string, grant: Grant, path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${grant.accessToken}`, 'Content-Type': 'application/json; charset=UTF-8' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw unreachable(what, err);
  }
  const answer = (await res.json().catch(() => null)) as Answer<T> | null;
  if (!res.ok || !answer?.data || (answer.error?.code && answer.error.code !== 'ok')) throw refused(what, res.status, answer?.error);
  return answer.data;
}

export interface Creator {
  nickname: string;
  username: string;
  avatarUrl: string;
  privacyOptions: string[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxSeconds: number;
}

interface CreatorAnswer {
  creator_avatar_url?: string;
  creator_username?: string;
  creator_nickname?: string;
  privacy_level_options?: string[];
  comment_disabled?: boolean;
  duet_disabled?: boolean;
  stitch_disabled?: boolean;
  max_video_post_duration_sec?: number;
}

function toCreator(c: CreatorAnswer): Creator {
  return {
    nickname: c.creator_nickname ?? '',
    username: c.creator_username ?? '',
    avatarUrl: c.creator_avatar_url ?? '',
    privacyOptions: c.privacy_level_options ?? [],
    commentDisabled: c.comment_disabled === true,
    duetDisabled: c.duet_disabled === true,
    stitchDisabled: c.stitch_disabled === true,
    maxSeconds: c.max_video_post_duration_sec ?? 0,
  };
}

/** creator_info for a grant just made at connect, before it is saved: the account's @name for its links. */
export async function creatorOf(grant: Omit<Grant, 'username'>): Promise<Creator> {
  return toCreator(await call<CreatorAnswer>('creator_info', { ...grant, username: '' }, '/post/publish/creator_info/query/', {}));
}

/**
 * The connected account as the posting window shows it, asked afresh each time (TikTok's guidelines
 * want the latest): its name and picture (user.info.basic) and what it may post (creator_info, which
 * also refuses when the account cannot post more today). Null when none is connected.
 */
export async function account(env: Env, userId: number, now: Date): Promise<{ displayName: string; avatarUrl: string; creator: Creator } | null> {
  const grant = await liveGrant(env, userId, now);
  if (!grant) return null;
  const [user, creator] = await Promise.all([
    call<{ user?: { display_name?: string; avatar_url?: string } }>('user_info', grant, '/user/info/?fields=open_id,display_name,avatar_url', undefined),
    call<CreatorAnswer>('creator_info', grant, '/post/publish/creator_info/query/', {}),
  ]);
  return { displayName: user.user?.display_name ?? '', avatarUrl: user.user?.avatar_url ?? '', creator: toCreator(creator) };
}

export interface PostChoices {
  title: string;
  privacy: string;
  comment: boolean;
  duet: boolean;
  stitch: boolean;
  yourBrand: boolean;
  brandedContent: boolean;
}

/**
 * The chunks TikTok takes a file in: 5 to 64 MB each, the last one carrying the rest (up to 128 MB),
 * as many as the size divided by the chunk, rounded down (its media transfer guide). Cloudflare lets
 * no request out of a Worker with a body over 100 MB (a whole take sent to YouTube came back 413),
 * so a file of 64 MB or less goes whole and a larger one in chunks of 40 MB: the last, which takes
 * the rest, is under 80, well inside it.
 */
function chunking(size: number): { chunkSize: number; count: number } {
  const whole = 64 * 1024 * 1024;
  if (size <= whole) return { chunkSize: size, count: 1 };
  const chunkSize = 40_000_000;
  return { chunkSize, count: Math.floor(size / chunkSize) };
}

/**
 * Starts a post (Direct Post, with the creator's choices) or a draft (to the inbox), then sends the
 * file in its chunks, read from the bucket a range at a time and streamed on without passing
 * through the Worker's code. Answers TikTok's id for it, which `postStatus` follows.
 */
export async function startPost(
  env: Env,
  userId: number,
  now: Date,
  mode: 'post' | 'draft',
  choices: PostChoices | null,
  size: number,
  read: (offset: number, length: number) => Promise<R2ObjectBody>,
): Promise<string> {
  const grant = await grantOrThrow(env, userId, now);
  const { chunkSize, count } = chunking(size);
  const source = { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunkSize, total_chunk_count: count };
  const body =
    mode === 'post' && choices
      ? {
          post_info: {
            title: choices.title,
            privacy_level: choices.privacy,
            disable_comment: !choices.comment,
            disable_duet: !choices.duet,
            disable_stitch: !choices.stitch,
            brand_organic_toggle: choices.yourBrand,
            brand_content_toggle: choices.brandedContent,
            // The first frame, the title frame every BounceReel post opens on.
            video_cover_timestamp_ms: 0,
          },
          source_info: source,
        }
      : { source_info: source };
  const path = mode === 'post' ? '/post/publish/video/init/' : '/post/publish/inbox/video/init/';
  const { publish_id: publishId, upload_url: uploadUrl } = await call<{ publish_id: string; upload_url: string }>(`init ${mode}`, grant, path, body);
  for (let i = 0; i < count; i++) {
    const offset = i * chunkSize;
    const length = i === count - 1 ? size - offset : chunkSize;
    const part = await read(offset, length);
    const { readable, writable } = new FixedLengthStream(length);
    const piped = part.body.pipeTo(writable).catch(() => undefined);
    let res: Response;
    try {
      res = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${offset}-${offset + length - 1}/${size}` },
        body: readable,
        signal: AbortSignal.timeout(300_000),
      });
    } catch (err) {
      throw unreachable('upload', err);
    }
    await piped;
    if (res.status !== 201 && res.status !== 206 && !res.ok) {
      log('warn', 'TikTok refused a chunk', { chunk: i + 1, of: count, status: res.status, body: (await res.text().catch(() => '')).slice(0, 300) });
      throw new HttpError(502, 'tiktok_error', `TikTok did not take the file (it answered ${res.status}). Try again.`);
    }
  }
  return publishId;
}

/** TikTok's fail reasons, said in words for the page; anything else as TikTok names it. */
const FAILURES: Record<string, string> = {
  file_format_check_failed: 'TikTok did not take the file’s format',
  duration_check_failed: 'the video is longer than this account may post',
  publish_cancelled: 'it was cancelled',
  auth_removed: 'the TikTok connection was removed: connect TikTok again',
  spam_risk_too_many_posts: 'TikTok’s limit of posts for today is reached',
  spam_risk_user_banned_from_posting: 'TikTok does not let this account post right now',
  spam_risk_text: 'TikTok turned down the caption',
  spam_risk: 'TikTok turned it down',
};

export type PostStatus =
  | { state: 'processing' }
  | { state: 'inbox' }
  | { state: 'complete'; postId: string | null; username: string }
  | { state: 'failed'; message: string };

/**
 * Where a post or draft stands. A public post's id comes only once TikTok's moderation has passed
 * it (usually within a minute, sometimes hours), so `complete` may come first without one; a
 * private post never gets one.
 */
export async function postStatus(env: Env, userId: number, now: Date, publishId: string): Promise<PostStatus> {
  const grant = await grantOrThrow(env, userId, now);
  const data = await call<{ status?: string; fail_reason?: string; publicaly_available_post_id?: (number | string)[] }>('status', grant, '/post/publish/status/fetch/', {
    publish_id: publishId,
  });
  switch (data.status) {
    case 'SEND_TO_USER_INBOX':
      return { state: 'inbox' };
    case 'PUBLISH_COMPLETE': {
      const id = data.publicaly_available_post_id?.[0];
      return { state: 'complete', postId: id === undefined ? null : String(id), username: grant.username };
    }
    case 'FAILED':
      return { state: 'failed', message: FAILURES[data.fail_reason ?? ''] ?? data.fail_reason ?? 'it failed' };
    default:
      return { state: 'processing' };
  }
}
