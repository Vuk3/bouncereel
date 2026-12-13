import { readSignupVia, type Role, type SignupVia } from '../../shared/api.ts';
import { HttpError } from '../lib/http.ts';
import { randomToken, sha256Hex } from './crypto.ts';
import { deleteExpiredSessions, findSessionUser, insertSession, touchLogin, type UserRow } from './store.ts';

// Cookie sessions (ported from Hoops). The browser holds a random token in an HttpOnly cookie;
// the database holds only its SHA-256. On https the cookie has the `__Host-` prefix (Secure,
// Path=/, no Domain), so no other subdomain can set or override it. SameSite=Lax and the
// Origin check below keep other sites from acting with it.
//
// Next to it, `br_hint` is a plain cookie with no secret in it, readable by the pages: the
// public pages show "Open studio" and the account's picture instead of "Sign in" from it, and
// only with it ask for the account (src/session.ts memberAccount). It is a hint only; nothing on
// the server ever trusts it.
//
// `br_preview` is a superadmin's plan preview (PUT /api/admin/preview): the plan's id and its
// card's tone, readable by the pages so the head draws the preview's frame before first paint.
// The server reads only the id, and only for a superadmin (currentUser), whose features it can
// only take away (worker/plans.ts entitlements): set by hand on any other account, it does nothing.

export interface AuthUser {
  id: number;
  email: string;
  role: Role;
  verified: boolean;
  createdAt: string;
  firstName: string | null;
  lastName: string | null;
  avatarKey: string | null;
  hasPassword: boolean;
  google: boolean;
  signupVia: SignupVia;
  /**
   * The plan a superadmin is previewing in this browser (the preview cookie); null for every other
   * account, and when there is none. entitlements gives that plan's features instead of everything.
   */
  preview: number | null;
}

const SESSION_DAYS = 30;
const SECURE_COOKIE = '__Host-br_session';
/** Plain http (local dev and preview) cannot use the __Host- prefix. */
const DEV_COOKIE = 'br_session';
export const HINT_COOKIE = 'br_hint';
const PREVIEW_COOKIE = 'br_preview';

function readToken(request: Request): string | null {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if ((name === SECURE_COOKIE || name === DEV_COOKIE) && value.length > 0 && value.join('=')) return value.join('=');
  }
  return null;
}

/** The plan id in the preview cookie (`<id>.<tone>`), or null. */
function readPreview(request: Request): number | null {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [name, value = ''] = part.trim().split('=');
    if (name !== PREVIEW_COOKIE) continue;
    const id = Number(/^(\d{1,15})\./.exec(value)?.[1]);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  return null;
}

export function hasHint(request: Request): boolean {
  return (request.headers.get('Cookie') ?? '').split(';').some((part) => part.trim().startsWith(`${HINT_COOKIE}=`));
}

/** A cookie on the whole site; with no `maxAgeSeconds` it lasts until the browser closes. */
function cookie(url: URL, name: string, value: string, maxAgeSeconds: number | null, httpOnly: boolean): string {
  const parts = [`${name}=${value}`, 'Path=/', 'SameSite=Lax'];
  if (maxAgeSeconds !== null) parts.push(`Max-Age=${maxAgeSeconds}`);
  if (httpOnly) parts.push('HttpOnly');
  if (url.protocol === 'https:') parts.push('Secure');
  return parts.join('; ');
}

/**
 * Set-Cookie headers for a new session and its hint. Any plan preview ends with them, signing in
 * or out: a browser that changes hands never opens the studio framed as someone else's preview.
 */
function sessionCookies(url: URL, token: string, maxAge: number): [string, string][] {
  return [
    ['Set-Cookie', cookie(url, url.protocol === 'https:' ? SECURE_COOKIE : DEV_COOKIE, token, maxAge, true)],
    ['Set-Cookie', cookie(url, HINT_COOKIE, token ? '1' : '', maxAge, false)],
    previewCookie(url, null),
  ];
}

/**
 * The Set-Cookie header that starts previewing `plan`, or ends the preview with null. It lasts
 * until the browser closes, so a preview left on is not still there days later.
 */
export function previewCookie(url: URL, plan: { id: number; tone: string } | null): [string, string] {
  return ['Set-Cookie', plan ? cookie(url, PREVIEW_COOKIE, `${plan.id}.${plan.tone}`, null, false) : cookie(url, PREVIEW_COOKIE, '', 0, false)];
}

/** Starts a session for the account; returns the Set-Cookie headers to send with the answer. */
export async function startSession(db: D1Database, userId: number, url: URL, now: Date): Promise<[string, string][]> {
  const token = randomToken();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000).toISOString();
  await db.batch([deleteExpiredSessions(db, nowIso), insertSession(db, await sha256Hex(token), userId, nowIso, expiresAt), touchLogin(db, userId, nowIso)]);
  return sessionCookies(url, token, SESSION_DAYS * 86_400);
}

/** Set-Cookie headers that remove the session cookie and the hint. */
export function clearSessionCookies(url: URL): [string, string][] {
  return sessionCookies(url, '', 0);
}

/** The hash of the request's session token, if it carries one. */
export async function sessionTokenHash(request: Request): Promise<string | null> {
  const token = readToken(request);
  return token ? sha256Hex(token) : null;
}

export function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    verified: row.email_verified_at !== null,
    createdAt: row.created_at,
    firstName: row.first_name,
    lastName: row.last_name,
    avatarKey: row.avatar_key,
    hasPassword: row.password_hash !== '',
    google: row.google_sub !== null,
    signupVia: readSignupVia(row.signup_via),
    preview: null,
  };
}

/** The signed-in account, or null: no cookie, an expired or deleted session, or a suspended account. */
export async function currentUser(request: Request, db: D1Database, now: Date): Promise<AuthUser | null> {
  const hash = await sessionTokenHash(request);
  if (!hash) return null;
  const row = await findSessionUser(db, hash, now.toISOString());
  if (!row) return null;
  return { ...toAuthUser(row), preview: row.role === 'superadmin' ? readPreview(request) : null };
}

export async function requireUser(request: Request, db: D1Database, now: Date): Promise<AuthUser> {
  const user = await currentUser(request, db, now);
  if (!user) throw new HttpError(401, 'unauthenticated', 'Sign in first.');
  return user;
}

export function requireSuperadmin(user: AuthUser): AuthUser {
  if (user.role !== 'superadmin') throw new HttpError(403, 'forbidden', 'Only a superadmin can do this.');
  return user;
}

/** Only the site's own pages may change anything: browsers always send Origin on a cross-origin write. */
export function assertSameOrigin(request: Request, url: URL): void {
  if (request.method === 'GET' || request.method === 'HEAD') return;
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  if ((origin !== null && origin !== url.origin) || site === 'cross-site') {
    throw new HttpError(403, 'cross_origin', 'Cross-origin requests are not allowed.');
  }
}
