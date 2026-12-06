import type { TikTokAccountResponse } from '../../shared/api.ts';
import { randomToken } from '../auth/crypto.ts';
import { json, noContent } from '../lib/http.ts';
import { errorFields, log } from '../lib/log.ts';
import { siteOrigin } from '../site.ts';
import { TIKTOK_SCOPES, account, authorizeUrl, creatorOf, disconnect, exchangeCode, saveGrant, tiktokClient } from '../tiktok.ts';
import { signedIn, type RouteContext } from './context.ts';

// Connecting the site's TikTok account (worker/tiktok.ts), a superadmin's: under /api/admin, so the
// router has required the role, on the page navigations too. /connect sends the browser to TikTok's
// consent page and TikTok sends it back to /callback with a code; between the two a short cookie
// holds the state, which the callback must bring back, so no page can make a superadmin's browser
// finish a connection it did not start. SameSite=Lax: TikTok's return is a top-level navigation from
// another site, which Lax lets through (the session cookie is Lax too). Either way the browser lands
// back on the Videos page, with ?tiktok=<what happened> for it to say.

const STATE_COOKIE = '__Host-br_tiktok';
/** Plain http (local dev and preview) cannot use the __Host- prefix. */
const STATE_DEV_COOKIE = 'br_tiktok';
const STATE_SECONDS = 600;

function stateCookie(url: URL, value: string, maxAge: number): [string, string] {
  const https = url.protocol === 'https:';
  const parts = [`${https ? STATE_COOKIE : STATE_DEV_COOKIE}=${value}`, 'Path=/', 'SameSite=Lax', `Max-Age=${maxAge}`, 'HttpOnly'];
  if (https) parts.push('Secure');
  return ['Set-Cookie', parts.join('; ')];
}

function readState(request: Request): string | null {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === STATE_COOKIE || name === STATE_DEV_COOKIE) return rest.join('=') || null;
  }
  return null;
}

function redirect(to: string, cookies: [string, string][] = []): Response {
  return new Response(null, { status: 302, headers: [['Location', to], ['Cache-Control', 'no-store'], ...cookies] });
}

/** Back to the Videos page, saying how it went, the state cookie gone. */
function back(url: URL, what: string): Response {
  return redirect(`${url.origin}/app/videos?tiktok=${what}`, [stateCookie(url, '', 0)]);
}

function callbackUri(env: Env, url: URL): string {
  return `${siteOrigin(env, url)}/api/admin/tiktok/callback`;
}

/** GET /api/admin/tiktok/connect: to TikTok's consent page. */
export async function connectTikTok({ env, url }: RouteContext): Promise<Response> {
  tiktokClient(env);
  const state = randomToken();
  return redirect(authorizeUrl(env, callbackUri(env, url), state), [stateCookie(url, state, STATE_SECONDS)]);
}

/** GET /api/admin/tiktok/callback?code&state: TikTok's answer; the grant kept, sealed, and the account's @name with it. */
export async function tiktokCallback(context: RouteContext): Promise<Response> {
  const { request, env, url, now } = context;
  const user = signedIn(context);
  if (url.searchParams.get('error')) return back(url, 'cancelled');
  const state = readState(request);
  const code = url.searchParams.get('code');
  if (!state || url.searchParams.get('state') !== state || !code) return back(url, 'expired');
  try {
    const grant = await exchangeCode(env, code, callbackUri(env, url), now);
    // Every scope the posting window uses, or a connection that would fail at the first post.
    const granted = grant.scope.split(',').map((s) => s.trim());
    if (!TIKTOK_SCOPES.every((s) => granted.includes(s))) return back(url, 'scopes');
    const creator = await creatorOf(grant);
    await saveGrant(env, { ...grant, username: creator.username }, user.id, now);
    log('info', 'TikTok connected', { userId: user.id });
    return back(url, 'connected');
  } catch (err) {
    log('warn', 'TikTok not connected', errorFields(err));
    return back(url, 'failed');
  }
}

/** GET /api/admin/tiktok: the connected account as the posting window shows it, asked afresh; null when none. */
export async function getTikTok(context: RouteContext): Promise<Response> {
  const { env, now } = context;
  tiktokClient(env);
  const body: TikTokAccountResponse = { account: await account(env, signedIn(context).id, now) };
  return json(body);
}

/** DELETE /api/admin/tiktok: the account forgotten here and its grant revoked at TikTok. */
export async function deleteTikTok({ env }: RouteContext): Promise<Response> {
  tiktokClient(env);
  await disconnect(env);
  return noContent();
}
