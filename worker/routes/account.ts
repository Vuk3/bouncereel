import type { AccountResponse, AvatarResponse, DayResponse } from '../../shared/api.ts';
import { hashPassword, verifyPassword } from '../auth/crypto.ts';
import { clearSessionCookies, sessionTokenHash } from '../auth/session.ts';
import { countActiveSuperadmins, deleteUser, deleteUserSessions, setAvatarKey, setPassword, setProfile, throttleCount, throttleHit } from '../auth/store.ts';
import { AVATAR_MAX_BYTES, avatarUrl, deleteClips, deleteFile, serveFile, storeAvatar } from '../files.ts';
import { billingOn, chargedAgain, settleCheckout } from './billing.ts';
import { HttpError, json, noContent, readJsonObject } from '../lib/http.ts';
import { claimDay, entitlements, logChange, selectDay } from '../plans.ts';
import { countVideos } from '../videos.ts';
import { deleteContactLater, onList } from '../newsletter.ts';
import { nameValue, passwordValue } from '../validate.ts';
import { accountRow, sendVerification } from './auth.ts';
import { signedIn, type RouteContext } from './context.ts';

// The signed-in account's own page (/account) and what the studio needs to know about it.

/** Confirmation mails from the banner: three an hour, so the button cannot fill an inbox. */
const VERIFY_WINDOW = 60 * 60_000;
const VERIFY_PER_HOUR = 3;
/** New pictures an hour: each is a write to R2, and nobody changes their photo twenty times in one. */
const AVATAR_WINDOW = 60 * 60_000;
const AVATAR_PER_HOUR = 20;

/** GET /api/account: the account, its plan, what it may do now, how full its library and its day are. */
export async function getAccount(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, now } = context;
  const [plan, count, news] = await Promise.all([entitlements(env.DB, user, now), countVideos(env.DB, user.id), onList(env.DB, user.email)]);
  const day = await selectDay(env.DB, user.id, plan.features.perDay, now);
  const body: AccountResponse = {
    news,
    account: {
      id: user.id,
      email: user.email,
      role: user.role,
      verified: user.verified,
      createdAt: user.createdAt,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: avatarUrl(user.avatarKey),
      hasPassword: user.hasPassword,
      google: user.google,
      signupVia: user.signupVia,
    },
    plan: plan.plan,
    subscription: plan.subscription,
    features: plan.features,
    library: { count, limit: plan.features.library },
    day,
    billing: billingOn(env),
    preview: plan.preview,
  };
  return json(body);
}

/**
 * POST /api/account/day: takes one of today's videos as a recording starts, before its first frame
 * (src/app.ts record). The day is counted here and nowhere else, so a second tab, or a page whose
 * save never arrives, cannot make one more; what goes into the library afterwards is the library's
 * own count. Answers the day as it now stands.
 */
export async function takeVideo(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, now } = context;
  const { features } = await entitlements(env.DB, user, now);
  if (!(await claimDay(env.DB, user.id, features.perDay, now))) {
    const limit = features.perDay ?? 0;
    throw new HttpError(403, 'day_used', `Your plan makes ${limit} video${limit === 1 ? '' : 's'} a day, and you have made today's.`);
  }
  const body: DayResponse = { day: await selectDay(env.DB, user.id, features.perDay, now) };
  return json(body);
}

async function checkPassword(context: RouteContext, password: unknown): Promise<void> {
  const row = await accountRow(context.env, signedIn(context));
  if (typeof password !== 'string' || !(await verifyPassword(password, row.password_hash))) {
    throw new HttpError(403, 'wrong_password', 'That is not your current password.');
  }
}

/**
 * POST /api/account/password { current, password }: checks the current password, sets the new
 * one and signs out every other browser. Two hashes in one request: the reason for crypto.ts's
 * iteration count.
 */
export async function changePassword(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const body = await readJsonObject(context.request);
  const password = passwordValue(body.password);
  await checkPassword(context, body.current);
  const keep = await sessionTokenHash(context.request);
  await context.env.DB.batch([setPassword(context.env.DB, user.id, await hashPassword(password)), deleteUserSessions(context.env.DB, user.id, keep)]);
  return json({ ok: true });
}

/** POST /api/account/verify: the confirmation mail again, from the banner. */
export async function resendVerification(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  if (user.verified) return json({ ok: true, verified: true });
  const { env, now } = context;
  const key = `verify:user:${user.id}`;
  const windowStart = new Date(now.getTime() - VERIFY_WINDOW).toISOString();
  if ((await throttleCount(env.DB, [key], windowStart)) >= VERIFY_PER_HOUR) {
    throw new HttpError(429, 'too_many_attempts', 'Three mails an hour at most. Check your spam folder, or try again later.', { 'Retry-After': '3600' });
  }
  await throttleHit(env.DB, key, now.toISOString(), windowStart).run();
  await sendVerification(context, user);
  return json({ ok: true, verified: false });
}

/** POST /api/account/logout-everywhere: ends every session of the account, this one too. */
export async function logoutEverywhere(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  await deleteUserSessions(context.env.DB, user.id).run();
  return json({ ok: true }, 200, clearSessionCookies(context.url));
}

/** PUT /api/account/profile { firstName, lastName } */
export async function putProfile(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const body = await readJsonObject(context.request);
  const firstName = nameValue(body.firstName, 'firstName');
  const lastName = nameValue(body.lastName, 'lastName');
  await setProfile(context.env.DB, user.id, firstName, lastName).run();
  return json({ firstName, lastName });
}

/**
 * PUT /api/account/avatar, the picture's bytes as the body: the account page has already cut it
 * to a 256 px square in the browser (src/account.ts), so the Worker only checks what it is and
 * stores it. The old picture goes once the new one is in.
 */
export async function putAvatar(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { env, request, now } = context;
  const declared = Number(request.headers.get('Content-Length') ?? 0);
  if (declared > AVATAR_MAX_BYTES) throw new HttpError(413, 'avatar_too_large', 'The picture is too large: 200 KB at most.');
  const throttleKey = `avatar:user:${user.id}`;
  const windowStart = new Date(now.getTime() - AVATAR_WINDOW).toISOString();
  if ((await throttleCount(env.DB, [throttleKey], windowStart)) >= AVATAR_PER_HOUR) {
    throw new HttpError(429, 'too_many_attempts', 'Twenty new photos an hour at most. Try again later.', { 'Retry-After': '3600' });
  }
  await throttleHit(env.DB, throttleKey, now.toISOString(), windowStart).run();
  const key = await storeAvatar(env, user.id, new Uint8Array(await request.arrayBuffer()));
  await setAvatarKey(env.DB, user.id, key).run();
  await deleteFile(env, user.avatarKey);
  const body: AvatarResponse = { avatarUrl: avatarUrl(key) };
  return json(body);
}

/** DELETE /api/account/avatar: back to the initials. */
export async function removeAvatar(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  await setAvatarKey(context.env.DB, user.id, null).run();
  await deleteFile(context.env, user.avatarKey);
  const body: AvatarResponse = { avatarUrl: null };
  return json(body);
}

/**
 * GET /api/avatars/:account/:name: a profile picture, to its own account and to a superadmin (the
 * admin area). Anyone else gets the 404 of a picture that does not exist.
 */
export async function getAvatar(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const { id, name } = context.params;
  if (String(user.id) !== id && user.role !== 'superadmin') throw new HttpError(404, 'not_found', 'No such file.');
  return serveFile(context.env, `avatars/${id}/${name}`);
}

/**
 * DELETE /api/account { password } or, for an account made with Google that has no password,
 * { confirm: its address }: the account and everything it made (videos, links, subscription,
 * sessions, its picture) go at once. The last superadmin cannot leave, nor an account Paddle would
 * still charge: its subscription is cancelled in Manage billing first.
 */
export async function deleteAccount(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const body = await readJsonObject(context.request);
  if (user.hasPassword) await checkPassword(context, body.password);
  else if (typeof body.confirm !== 'string' || body.confirm.trim().toLowerCase() !== user.email.toLowerCase()) {
    throw new HttpError(403, 'wrong_confirm', 'Type your email address to confirm.');
  }
  const { env, now } = context;
  if (user.role === 'superadmin' && (await countActiveSuperadmins(env.DB)) <= 1) {
    throw new HttpError(409, 'last_superadmin', 'The last superadmin cannot delete their account.');
  }
  if (await chargedAgain(env, user.id)) {
    throw new HttpError(409, 'subscription_renews', 'Your subscription still renews: cancel it in Manage billing first, so you are not charged again, then delete the account.');
  }
  // A checkout left open is closed at Paddle, so it cannot be paid for an account that is gone.
  await settleCheckout(env, user.id, now);
  // The newsletter's row goes with the account (an account deleted asks for its data to go), at Resend too.
  await env.DB.batch([
    logChange(env.DB, { at: now.toISOString(), actorId: user.id, subject: 'account', userId: user.id, action: 'deleted by its owner' }),
    deleteUser(env.DB, user.id),
    env.DB.prepare('DELETE FROM subscribers WHERE email = ?1').bind(user.email),
  ]);
  deleteContactLater(context.ctx, env, user.email);
  await deleteFile(env, user.avatarKey);
  // A superadmin's recordings kept for Instagram (files.ts) go with the account.
  if (user.role === 'superadmin') await deleteClips(env, user.id);
  const response = noContent();
  for (const [name, value] of clearSessionCookies(context.url)) response.headers.append(name, value);
  return response;
}

