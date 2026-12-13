import { SUBSCRIBER_STATUSES, type SubscribeResponse, type SubscribersResponse, type SyncResponse } from '../../shared/api.ts';
import { purgeThrottle, throttleCount, throttleHit } from '../auth/store.ts';
import { HttpError, json, noContent, readJsonObject } from '../lib/http.ts';
import {
  confirmByToken,
  deleteContactLater,
  deleteSubscriber,
  findSubscriberByEmail,
  markSynced,
  pullUnsubscribes,
  pushContact,
  putSubscriber,
  selectAllSubscribers,
  selectNewsletterSettings,
  selectSubscribers,
  sendSubscribeMail,
  setNewsletterSetting,
  syncLater,
  unsubscribeByToken,
  unsubscribeEmail,
} from '../newsletter.ts';
import { emailValue, idParam, tokenValue } from '../validate.ts';
import { clientIp } from './auth.ts';
import { signedIn, type RouteContext } from './context.ts';

// The newsletter's routes (docs/accounts-and-billing.md §13). Three are public, on PUBLIC in the
// router: the footer's form, and the two links its mails carry (unsubscribe, confirm). The account
// page's switch is behind the sign-in, the Subscribers page's routes under /api/admin.

const HOUR = 3_600_000;
/** The footer's form from one network: a person subscribes once; a script trying addresses is stopped. */
const SUBSCRIBE_PER_IP = 10;
const PAGE_SIZE = 50;
/** Requests out to Resend one sync may make: a Worker may make 50 in all. */
const SYNC_PUSH = 35;
const SYNC_PAGES = 8;

/**
 * POST /api/newsletter { email, website }: the footer's form. `website` is a field no person sees
 * (the page hides it): filled in, it was a script, and the answer is the same as for anyone, with
 * nothing kept. On the list at once with a welcome that says how to leave, or, while the admin asks
 * for it, waiting for the confirmation mail. An address on the list already gets nothing new; one
 * that left and comes back is on it again.
 */
export async function subscribe(context: RouteContext): Promise<Response> {
  const { request, env, url, now, ctx } = context;
  const body = await readJsonObject(request);
  const email = emailValue(body.email);
  const nowIso = now.toISOString();
  const windowStart = new Date(now.getTime() - HOUR).toISOString();
  const ipKey = `news:ip:${clientIp(request)}`;
  if ((await throttleCount(env.DB, [ipKey], windowStart)) >= SUBSCRIBE_PER_IP) {
    throw new HttpError(429, 'too_many_attempts', 'Too many subscriptions from this network. Try again in an hour.', { 'Retry-After': String(HOUR / 1000) });
  }
  await env.DB.batch([throttleHit(env.DB, ipKey, nowIso, windowStart), purgeThrottle(env.DB, new Date(now.getTime() - 24 * HOUR).toISOString())]);

  const { confirm } = await selectNewsletterSettings(env);
  const answer: SubscribeResponse = { status: confirm ? 'pending' : 'subscribed' };
  if (typeof body.website === 'string' && body.website.trim()) return json(answer);
  const current = await findSubscriberByEmail(env.DB, email);
  if (current?.status === 'subscribed') return json({ status: 'subscribed' } satisfies SubscribeResponse);
  const token = (await putSubscriber(env.DB, email, confirm ? 'pending' : 'subscribed', 'footer', nowIso, true))!;
  sendSubscribeMail(ctx, env, url, email, token, confirm ? 'confirm' : 'welcome');
  if (!confirm) syncLater(ctx, env, email, true, nowIso);
  return json(answer);
}

/**
 * POST /api/newsletter/unsubscribe { token } or ?token=: the link in a mail (its page posts it after
 * a press, so a mail scanner opening links unsubscribes nobody), and the inbox's one-click
 * unsubscribe (RFC 8058: a POST to the List-Unsubscribe address, with the token in it). 204 either
 * way for one done; 404 link_invalid for a token that is none of ours.
 */
export async function unsubscribe(context: RouteContext): Promise<Response> {
  const { request, env, url, now, ctx } = context;
  const fromQuery = url.searchParams.get('token');
  const token = tokenValue(fromQuery ?? (await readJsonObject(request)).token);
  const email = await unsubscribeByToken(env.DB, token, now.toISOString());
  if (!email) throw new HttpError(404, 'link_invalid', 'This link is not one of ours, or the address is no longer on the list.');
  syncLater(ctx, env, email, false, now.toISOString());
  return noContent();
}

/** POST /api/newsletter/confirm { token }: the confirmation mail's link; the address is on the list. */
export async function confirmSubscription(context: RouteContext): Promise<Response> {
  const { request, env, now, ctx } = context;
  const token = tokenValue((await readJsonObject(request)).token);
  const email = await confirmByToken(env.DB, token, now.toISOString());
  if (!email) throw new HttpError(404, 'link_invalid', 'This link is invalid, or the address left the list since.');
  syncLater(ctx, env, email, true, now.toISOString());
  return noContent();
}

/**
 * PUT /api/account/news { on }: the account page's switch. On puts the account's address on the
 * list (waiting until the address is confirmed, as the sign-up box does), off takes it off.
 */
export async function putNews(context: RouteContext): Promise<Response> {
  const { request, env, now, ctx } = context;
  const { on } = await readJsonObject(request);
  if (typeof on !== 'boolean') throw new HttpError(400, 'invalid_on', 'on must be true or false.');
  const user = signedIn(context);
  const nowIso = now.toISOString();
  if (on) {
    await putSubscriber(env.DB, user.email, user.verified ? 'subscribed' : 'pending', 'account', nowIso, false);
    if (user.verified) syncLater(ctx, env, user.email, true, nowIso);
  } else {
    await unsubscribeEmail(env.DB, user.email, nowIso).run();
    syncLater(ctx, env, user.email, false, nowIso);
  }
  return json({ news: on });
}

// ── The admin's Subscribers page ───────────────────────────────────────

async function subscribersResponse(env: Env, url: URL): Promise<SubscribersResponse> {
  const p = url.searchParams;
  const page = Math.max(1, Number(p.get('page')) || 1);
  const status = SUBSCRIBER_STATUSES.find((s) => s === p.get('status')) ?? null;
  const [list, settings] = await Promise.all([selectSubscribers(env.DB, { q: (p.get('q') ?? '').trim().slice(0, 200), status, page, pageSize: PAGE_SIZE }), selectNewsletterSettings(env)]);
  return { ...list, page, pageSize: PAGE_SIZE, settings };
}

/** GET /api/admin/subscribers?q=&status=&page=: a page of the list, the counts and the settings. */
export async function listSubscribers(context: RouteContext): Promise<Response> {
  return json(await subscribersResponse(context.env, context.url));
}

/** PUT /api/admin/newsletter { confirm?, segmentId? }: the footer asking for a confirmation by mail, and the Resend segment the list goes to. */
export async function putNewsletter(context: RouteContext): Promise<Response> {
  const { env, url, now } = context;
  const body = await readJsonObject(context.request);
  const me = signedIn(context).id;
  const nowIso = now.toISOString();
  const writes: D1PreparedStatement[] = [];
  if (body.confirm !== undefined) {
    if (typeof body.confirm !== 'boolean') throw new HttpError(400, 'invalid_confirm', 'confirm must be true or false.');
    writes.push(setNewsletterSetting(env.DB, 'newsletter_confirm', body.confirm ? '1' : null, me, nowIso));
  }
  if (body.segmentId !== undefined) {
    const id = typeof body.segmentId === 'string' ? body.segmentId.trim() : body.segmentId;
    if (id !== null && (typeof id !== 'string' || !/^[A-Za-z0-9_-]{6,80}$/.test(id))) throw new HttpError(400, 'invalid_segmentId', 'Paste the segment’s id from Resend (letters, digits and dashes), or leave it empty.');
    writes.push(setNewsletterSetting(env.DB, 'newsletter_segment', id || null, me, nowIso));
  }
  if (writes.length) await env.DB.batch(writes);
  return json(await subscribersResponse(env, url));
}

/** DELETE /api/admin/subscribers/:id: the address off the list and out of Resend, with no record kept (a person who asks to be forgotten). */
export async function removeSubscriber(context: RouteContext): Promise<Response> {
  const email = await deleteSubscriber(context.env.DB, idParam(context.params));
  if (!email) throw new HttpError(404, 'subscriber_not_found', 'No such address on the list.');
  deleteContactLater(context.ctx, context.env, email);
  return noContent();
}

/**
 * POST /api/admin/subscribers/sync: first reads back from Resend who unsubscribed there (a Broadcast's
 * link), then sends Resend the subscribed addresses it has not taken yet, SYNC_PUSH at a time (the
 * page says how many are left: press again).
 */
export async function syncSubscribers(context: RouteContext): Promise<Response> {
  const { env, url, now } = context;
  const nowIso = now.toISOString();
  const { segmentId, mail } = await selectNewsletterSettings(env);
  if (!mail) throw new HttpError(409, 'mail_off', 'Mail is off (no RESEND_API_KEY): nothing can reach Resend.');
  if (!segmentId) throw new HttpError(409, 'no_segment', 'Paste the Resend segment’s id first.');
  const pulled = await pullUnsubscribes(env, segmentId, SYNC_PAGES);
  if (pulled.error) throw new HttpError(502, 'resend_refused', `Resend refused the list: ${pulled.error}. A full-access API key is needed for contacts.`);
  let unsubscribedThere = 0;
  for (const email of pulled.emails) {
    const result = await unsubscribeEmail(env.DB, email, nowIso).run();
    unsubscribedThere += result.meta.changes;
  }
  const waiting = await env.DB.prepare("SELECT email FROM subscribers WHERE status = 'subscribed' AND synced_at IS NULL ORDER BY created_at LIMIT ?1").bind(SYNC_PUSH).all<{ email: string }>();
  let sent = 0;
  let failed = 0;
  for (const { email } of waiting.results) {
    const error = await pushContact(env, email, true, segmentId);
    await markSynced(env.DB, email, error, nowIso).run();
    if (error) failed++;
    else sent++;
  }
  const body: SyncResponse = { ...(await subscribersResponse(env, url)), sent, failed, unsubscribedThere };
  return json(body);
}

/** GET /api/admin/subscribers/export: the whole list as CSV, every row with its proof (when, from where, confirmed, left). */
export async function exportSubscribers(context: RouteContext): Promise<Response> {
  const rows = await selectAllSubscribers(context.env.DB);
  const cell = (v: string | number | null) => (v === null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const lines = [
    'email,status,source,subscribed_at,confirmed_at,unsubscribed_at,account_id',
    ...rows.map((r) => [r.email, r.status, r.source, r.createdAt, r.confirmedAt, r.unsubscribedAt, r.accountId].map(cell).join(',')),
  ];
  return new Response(`${lines.join('\n')}\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="bouncereel-subscribers-${context.now.toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
