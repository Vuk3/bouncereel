import {
  PLAN_TONES,
  PRICE_INTERVALS,
  SUBSCRIPTION_STATUSES,
  SIGNUP_VIAS,
  USER_SORTS,
  type AdminPlan,
  type AdminPlansResponse,
  type AdminUserResponse,
  type AdminUsersResponse,
  type LogResponse,
  type MailResult,
  type MailsResponse,
  type PlanBody,
  type PreviewResponse,
  type Price,
  type PublishingResponse,
  type ServerClip,
  type SweepResponse,
  type Subscription,
  type SubscriptionStatus,
  type UserStatus,
} from '../../shared/api.ts';
import { featuresProblem, readFeatures } from '../../shared/features.ts';
import { previewCookie } from '../auth/session.ts';
import { countActiveSuperadmins, deleteUser, deleteUserSessions, findUserById, setSuspended } from '../auth/store.ts';
import { listMailSettings, selectAdminUser, selectOverview, selectUsers, setMailEnabled } from '../admin.ts';
import { clipKey, countClips, deleteFile, sweepClips } from '../files.ts';
import { HttpError, json, noContent, readJsonObject } from '../lib/http.ts';
import { errorFields, log } from '../lib/log.ts';
import {
  defaultPlan,
  deletePlan,
  insertPlan,
  logChange,
  planFeaturesOf,
  planSnapshot,
  selectLog,
  selectPlan,
  selectExtras,
  selectPlans,
  selectSubscription,
  selectSuperadminSubscriptions,
  setPlanArchived,
  setPlanOrder,
  updatePlan,
  updateSubscription,
} from '../plans.ts';
import { sendTestNotice } from '../mail/notices.ts';
import { paddleReady, pricesProblem } from '../paddle.ts';
import { chargedAgain, settleCheckout } from './billing.ts';
import { clipDaysValue, idParam, mailKindParam, queueOrderValue, scheduleValue } from '../validate.ts';
import { forgetMissingClips, selectClipAccounts, selectClipRows, selectPublishingSettings, selectRecentJobs, selectVideos, setAutoPublishing, setClipDays, setLastTurn, setQueueOrder, setSchedule } from '../videos.ts';
import { publisher, publishNextNow } from '../publisher.ts';
import { deleteContactLater } from '../newsletter.ts';
import { countUnread, deliver, insertNotice, planNotice, selectAdminThreads } from '../inbox.ts';
import { appEnvironment } from '../site.ts';
import { sendReset } from './auth.ts';
import { signedIn, type RouteContext } from './context.ts';

// The admin area's API, /api/admin/*. The router has checked the superadmin role before any of
// these is even matched. Every change to a subscription, a plan or an account's standing is
// written to the change log in the same batch as the change itself.

const PAGE_SIZE = 50;
const STATUSES: UserStatus[] = [...SUBSCRIPTION_STATUSES, 'expired', 'suspended'];

function pageParam(url: URL): number {
  const page = Number(url.searchParams.get('page') ?? '1');
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

function invalid(field: string, message: string): HttpError {
  return new HttpError(400, `invalid_${field}`, message);
}

function noUser(id: number): HttpError {
  return new HttpError(404, 'user_not_found', `There is no account ${id}.`);
}

function noPlan(id: number): HttpError {
  return new HttpError(404, 'plan_not_found', `There is no plan ${id}.`);
}

/** GET /api/admin/overview */
export async function overview({ env, now }: RouteContext): Promise<Response> {
  return json(await selectOverview(env.DB, now));
}

// ── Accounts ──────────────────────────────────────────────────────────────

/** GET /api/admin/users?q=&plan=&status=&sort=&dir=&page= */
export async function listUsers({ env, url, now }: RouteContext): Promise<Response> {
  const p = url.searchParams;
  const plan = Number(p.get('plan'));
  const status = STATUSES.find((s) => s === p.get('status')) ?? null;
  const signupVia = SIGNUP_VIAS.find((v) => v === p.get('via')) ?? null;
  const sort = USER_SORTS.find((s) => s === p.get('sort')) ?? 'joined';
  const page = pageParam(url);
  const { users, total } = await selectUsers(
    env.DB,
    {
      q: (p.get('q') ?? '').trim().slice(0, 200),
      planId: Number.isSafeInteger(plan) && plan > 0 ? plan : null,
      status,
      signupVia,
      sort,
      dir: p.get('dir') === 'asc' ? 'asc' : 'desc',
      page,
      pageSize: PAGE_SIZE,
    },
    now.toISOString(),
  );
  const body: AdminUsersResponse = { users, total, page, pageSize: PAGE_SIZE };
  return json(body);
}

/** GET /api/admin/users/:id: the account, its subscription and history, its videos (read-only). */
export async function getUser({ env, params, now }: RouteContext): Promise<Response> {
  const id = idParam(params);
  const [user, subscription, history, videos, extras, plan, threads] = await Promise.all([
    selectAdminUser(env.DB, id, now.toISOString()),
    selectSubscription(env.DB, id),
    selectLog(env.DB, 1, 100, id),
    selectVideos(env.DB, id, now),
    selectExtras(env.DB, id),
    planFeaturesOf(env.DB, id, now),
    selectAdminThreads(env.DB, id, 20),
  ]);
  if (!user) throw noUser(id);
  const body: AdminUserResponse = { user, subscription, history: history.entries, videos, extras, planLimits: { library: plan.library, perDay: plan.perDay }, threads };
  return json(body);
}

function snapshot(s: Subscription): Record<string, unknown> {
  return { planId: s.planId, plan: s.planName, status: s.status, endsAt: s.endsAt };
}

/**
 * PUT /api/admin/users/:id/subscription { planId?, endsAt?, status? }: change the plan, set or
 * clear the end date, cancel or reactivate. What is not sent stays as it is.
 */
export async function putSubscription(context: RouteContext): Promise<Response> {
  const admin = signedIn(context);
  const { env, request, params, now } = context;
  const id = idParam(params);
  const body = await readJsonObject(request);
  const current = await selectSubscription(env.DB, id);
  if (!current) throw noUser(id);

  let planId = current.planId;
  let planName = current.planName;
  if (body.planId !== undefined) {
    const plan = typeof body.planId === 'number' ? await selectPlan(env.DB, body.planId) : null;
    if (!plan) throw invalid('plan', 'planId must name a plan.');
    // An archived plan is kept by those who have it, and given to nobody new.
    if (plan.archivedAt && plan.id !== current.planId) throw new HttpError(409, 'plan_archived', `${plan.name} is archived: restore it first.`);
    planId = plan.id;
    planName = plan.name;
  }
  let endsAt = current.endsAt;
  if (body.endsAt !== undefined) {
    if (body.endsAt === null) endsAt = null;
    else if (typeof body.endsAt === 'string' && !Number.isNaN(Date.parse(body.endsAt))) endsAt = new Date(body.endsAt).toISOString();
    else throw invalid('ends_at', 'endsAt must be an ISO 8601 time, or null for no end.');
  }
  let status: SubscriptionStatus = current.status;
  if (body.status !== undefined) {
    const next = SUBSCRIPTION_STATUSES.find((s) => s === body.status);
    if (!next) throw invalid('status', `status must be one of ${SUBSCRIPTION_STATUSES.join(', ')}.`);
    status = next;
  }

  const nowIso = now.toISOString();
  await env.DB.batch([
    updateSubscription(env.DB, id, { planId, status, endsAt }, nowIso, admin.id),
    logChange(env.DB, {
      at: nowIso,
      actorId: admin.id,
      subject: 'subscription',
      userId: id,
      planId,
      action: 'changed',
      before: snapshot(current),
      after: { planId, plan: planName, status, endsAt },
    }),
  ]);
  // What changed for the account, told to it at once (worker/inbox.ts planNotice); a change it would not notice is not news.
  const draft = planNotice(current, { planName, status, endsAt }, now);
  if (draft) {
    const notice = await insertNotice(env.DB, id, admin.id, draft, nowIso);
    if (notice) deliver(env, context.ctx, [id], { type: 'notice', notice, unread: await countUnread(env.DB, id) });
  }
  return json({ subscription: await selectSubscription(env.DB, id) });
}

/** The account a superadmin acts on, refusing what would leave the site without a superadmin. */
async function target(context: RouteContext, what: string) {
  const id = idParam(context.params);
  const user = await findUserById(context.env.DB, id);
  if (!user) throw noUser(id);
  if (user.id === signedIn(context).id) throw new HttpError(409, 'cannot_change_self', `You cannot ${what} your own account here.`);
  if (user.role === 'superadmin' && !user.suspended_at && (await countActiveSuperadmins(context.env.DB)) <= 1) {
    throw new HttpError(409, 'last_superadmin', `The last superadmin cannot be ${what === 'delete' ? 'deleted' : 'suspended'}.`);
  }
  return user;
}

/** POST /api/admin/users/:id/suspend: it cannot sign in, and every session of it ends now. */
export async function suspendUser(context: RouteContext): Promise<Response> {
  const user = await target(context, 'suspend');
  const { env, now } = context;
  if (user.suspended_at) return noContent();
  const nowIso = now.toISOString();
  await env.DB.batch([
    setSuspended(env.DB, user.id, nowIso),
    deleteUserSessions(env.DB, user.id),
    logChange(env.DB, { at: nowIso, actorId: signedIn(context).id, subject: 'account', userId: user.id, action: 'suspended' }),
  ]);
  return noContent();
}

/** POST /api/admin/users/:id/unsuspend */
export async function unsuspendUser(context: RouteContext): Promise<Response> {
  const id = idParam(context.params);
  const user = await findUserById(context.env.DB, id);
  if (!user) throw noUser(id);
  if (!user.suspended_at) return noContent();
  const nowIso = context.now.toISOString();
  await context.env.DB.batch([
    setSuspended(context.env.DB, id, null),
    logChange(context.env.DB, { at: nowIso, actorId: signedIn(context).id, subject: 'account', userId: id, action: 'unsuspended' }),
  ]);
  return noContent();
}

/** POST /api/admin/users/:id/reset: mails the account a password link. The link itself is never shown here. */
export async function sendUserReset(context: RouteContext): Promise<Response> {
  const id = idParam(context.params);
  const user = await findUserById(context.env.DB, id);
  if (!user) throw noUser(id);
  if (user.suspended_at) throw new HttpError(409, 'account_suspended', 'Unsuspend the account first: a suspended account cannot sign in.');
  const mail: MailResult = await sendReset(context, user, true);
  return json({ mail });
}

/**
 * DELETE /api/admin/users/:id { confirm }: deletes the account and everything it made.
 * `confirm` must be the account's address, typed by hand in the admin area.
 */
export async function removeUser(context: RouteContext): Promise<Response> {
  const user = await target(context, 'delete');
  const { confirm } = await readJsonObject(context.request);
  if (typeof confirm !== 'string' || confirm.trim().toLowerCase() !== user.email.toLowerCase()) {
    throw invalid('confirm', 'Type the account’s email address to delete it.');
  }
  if (await chargedAgain(context.env, user.id)) {
    throw new HttpError(409, 'subscription_renews', 'Paddle still charges this account: cancel its subscription in Paddle’s dashboard (Subscriptions) first, then delete it.');
  }
  await settleCheckout(context.env, user.id, context.now);
  const nowIso = context.now.toISOString();
  await context.env.DB.batch([
    logChange(context.env.DB, { at: nowIso, actorId: signedIn(context).id, subject: 'account', userId: user.id, action: 'deleted by a superadmin' }),
    deleteUser(context.env.DB, user.id),
    // Its newsletter row goes with it, as when the account deletes itself (routes/account.ts).
    context.env.DB.prepare('DELETE FROM subscribers WHERE email = ?1').bind(user.email),
  ]);
  deleteContactLater(context.ctx, context.env, user.email);
  await deleteFile(context.env, user.avatar_key);
  return noContent();
}

// ── Plans ─────────────────────────────────────────────────────────────────

/** GET /api/admin/plans: every plan, archived ones last, with its subscriber count. */
export async function listAdminPlans({ env }: RouteContext): Promise<Response> {
  const body: AdminPlansResponse = { plans: await selectPlans(env.DB) };
  return json(body);
}

function priceValue(value: unknown): Price | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) throw invalid('price', 'price must be an object or null.');
  const p = value as Record<string, unknown>;
  if (typeof p.amount !== 'number' || !Number.isInteger(p.amount) || p.amount < 0 || p.amount > 10_000_000) {
    throw invalid('price', 'price.amount must be a whole number of cents.');
  }
  if (typeof p.currency !== 'string' || !/^[A-Za-z]{3}$/.test(p.currency)) throw invalid('price', 'price.currency must be a three-letter code: EUR, USD.');
  const interval = p.interval ?? null;
  if (interval !== null && !PRICE_INTERVALS.some((i) => i === interval)) throw invalid('price', 'price.interval must be month, year or null.');
  const yearly = p.yearly ?? null;
  if (yearly !== null && (typeof yearly !== 'number' || !Number.isInteger(yearly) || yearly < 0 || yearly > 100_000_000)) {
    throw invalid('price', 'price.yearly must be a whole number of cents, or null.');
  }
  // A price for a year beside one for a month: a yearly plan's own price is its year already.
  if (yearly !== null && interval !== 'month') throw invalid('price', 'A yearly price goes with a monthly one: set the interval to month.');
  return { amount: p.amount, currency: p.currency.toUpperCase(), interval: interval as Price['interval'], yearly };
}

function planBody(body: Record<string, unknown>): PlanBody {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 60) throw invalid('name', 'A plan needs a name of 1 to 60 characters.');
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (description.length > 300) throw invalid('description', 'The description is 300 characters at most.');
  if (typeof body.visible !== 'boolean') throw invalid('visible', 'visible must be true or false.');
  const tone = PLAN_TONES.find((t) => t === body.tone);
  if (!tone) throw invalid('tone', `tone must be one of ${PLAN_TONES.join(', ')}.`);
  const badge = typeof body.badge === 'string' ? body.badge.trim() : '';
  if (badge.length > 24) throw invalid('badge', 'The badge is 24 characters at most: a word or two.');
  const problem = featuresProblem(body.features);
  if (problem) throw invalid('features', `features: ${problem}.`);
  return { name, description, price: priceValue(body.price), visible: body.visible, tone, badge: badge || null, features: readFeatures(body.features), paddle: paddleValue(body.paddle) };
}

/** A Paddle price id as Paddle writes it (pri_ and 26 letters and digits), or none. */
const PADDLE_PRICE = /^pri_[a-z0-9]{26}$/;

function paddleValue(value: unknown): PlanBody['paddle'] {
  const p = (value ?? {}) as Record<string, unknown>;
  const one = (key: 'month' | 'year'): string | null => {
    const id = typeof p[key] === 'string' ? (p[key] as string).trim() : '';
    if (!id) return null;
    if (!PADDLE_PRICE.test(id)) throw invalid('paddle', `paddle.${key} must be a Paddle price id (pri_ and 26 letters and digits), or empty.`);
    return id;
  };
  return { month: one('month'), year: one('year') };
}

/**
 * A plan's Paddle prices checked against its own before it is saved (paddle.ts pricesProblem), when
 * either changed and payments are on: a yearly id in the monthly field, a price that is not the
 * site's, or the tax added on top of it is refused here, not charged to a buyer. Paddle not
 * answering refuses the save too (502): an unchecked price is what this is for.
 */
async function checkPaddlePrices(env: Env, plan: PlanBody, before: AdminPlan | null): Promise<void> {
  if (!paddleReady(env) || (!plan.paddle.month && !plan.paddle.year)) return;
  if (before && JSON.stringify(before.paddle) === JSON.stringify(plan.paddle) && JSON.stringify(before.price) === JSON.stringify(plan.price)) return;
  const problem = await pricesProblem(env, plan);
  if (problem) throw invalid('paddle', problem);
}

/** POST /api/admin/plans: a new plan, last in the order. */
export async function createPlan(context: RouteContext): Promise<Response> {
  const { env, request, now } = context;
  const plan = planBody(await readJsonObject(request));
  await checkPaddlePrices(env, plan, null);
  const nowIso = now.toISOString();
  const id = await insertPlan(env.DB, plan, nowIso);
  await logChange(env.DB, { at: nowIso, actorId: signedIn(context).id, subject: 'plan', planId: id, action: 'created', after: planSnapshot({ ...plan, id, isDefault: false }) }).run();
  return json({ plan: await selectPlan(env.DB, id) }, 201);
}

/** PUT /api/admin/plans/:id: name, words, price, visibility and features. */
export async function editPlan(context: RouteContext): Promise<Response> {
  const { env, request, params, now } = context;
  const id = idParam(params);
  const before = await selectPlan(env.DB, id);
  if (!before) throw noPlan(id);
  const plan = planBody(await readJsonObject(request));
  if (before.isDefault && !plan.visible) throw new HttpError(409, 'default_plan', 'The plan every new account gets stays on the pricing page.');
  await checkPaddlePrices(env, plan, before);
  const nowIso = now.toISOString();
  await env.DB.batch([
    updatePlan(env.DB, id, plan, nowIso),
    logChange(env.DB, { at: nowIso, actorId: signedIn(context).id, subject: 'plan', planId: id, action: 'edited', before: planSnapshot(before), after: planSnapshot({ ...before, ...plan }) }),
  ]);
  return json({ plan: await selectPlan(env.DB, id) });
}

async function archive(context: RouteContext, archived: boolean): Promise<Response> {
  const { env, params, now } = context;
  const id = idParam(params);
  const plan = await selectPlan(env.DB, id);
  if (!plan) throw noPlan(id);
  if (plan.isDefault && archived) throw new HttpError(409, 'default_plan', 'The plan every new account gets cannot be archived.');
  const nowIso = now.toISOString();
  await env.DB.batch([
    setPlanArchived(env.DB, id, archived ? nowIso : null, nowIso),
    logChange(env.DB, { at: nowIso, actorId: signedIn(context).id, subject: 'plan', planId: id, action: archived ? 'archived' : 'restored' }),
  ]);
  return json({ plan: await selectPlan(env.DB, id) });
}

/** POST /api/admin/plans/:id/archive: off the pricing page and out of reach for new subscriptions; kept by its subscribers. */
export const archivePlan = (context: RouteContext) => archive(context, true);
/** POST /api/admin/plans/:id/restore */
export const restorePlan = (context: RouteContext) => archive(context, false);

/** DELETE /api/admin/plans/:id: only a plan nobody has; one with subscribers is archived instead. */
export async function removePlan(context: RouteContext): Promise<Response> {
  const { env, params, now } = context;
  const id = idParam(params);
  const plan = await selectPlan(env.DB, id);
  if (!plan) throw noPlan(id);
  if (plan.isDefault) throw new HttpError(409, 'default_plan', 'The plan every new account gets cannot be deleted.');
  if (plan.subscribers > 0) {
    throw new HttpError(409, 'plan_has_subscribers', `${plan.subscribers} account${plan.subscribers === 1 ? ' has' : 's have'} this plan: archive it instead.`);
  }
  // A superadmin's subscription is in no count, but still names its plan, and the foreign key
  // would refuse the delete: it moves to the default plan in the same batch, logged like any change.
  const kept = await selectSuperadminSubscriptions(env.DB, id);
  const fallback = kept.length > 0 ? await defaultPlan(env.DB) : null;
  const nowIso = now.toISOString();
  const actorId = signedIn(context).id;
  await env.DB.batch([
    ...kept.flatMap((s) => {
      const next = { planId: fallback!.id, status: s.status, endsAt: s.endsAt };
      return [
        updateSubscription(env.DB, s.userId, next, nowIso, actorId),
        logChange(env.DB, { at: nowIso, actorId, subject: 'subscription', userId: s.userId, planId: next.planId, action: 'changed', before: snapshot(s), after: { ...next, plan: fallback!.name } }),
      ];
    }),
    logChange(env.DB, { at: nowIso, actorId, subject: 'plan', planId: id, action: 'deleted', before: planSnapshot(plan) }),
    deletePlan(env.DB, id),
  ]);
  return noContent();
}

/** POST /api/admin/plans/order { ids }: every plan's id, each once, in the new order. */
export async function reorderPlans(context: RouteContext): Promise<Response> {
  const { env, request, now } = context;
  const { ids } = await readJsonObject(request);
  const plans = await selectPlans(env.DB);
  const known = new Set(plans.map((p) => p.id));
  if (!Array.isArray(ids) || ids.length !== known.size || new Set(ids).size !== ids.length || !ids.every((id) => known.has(id as number))) {
    throw invalid('order', 'ids must list every plan exactly once.');
  }
  const nowIso = now.toISOString();
  await env.DB.batch([
    ...setPlanOrder(env.DB, ids as number[]),
    logChange(env.DB, { at: nowIso, actorId: signedIn(context).id, subject: 'plan', action: 'reordered', before: plans.map((p) => p.id), after: ids }),
  ]);
  const body: AdminPlansResponse = { plans: await selectPlans(env.DB) };
  return json(body);
}

// ── The log ───────────────────────────────────────────────────────────────

/**
 * PUT /api/admin/preview { planId }: this browser sees the studio and the site as an account on
 * that plan does, its limits checked by the server too (worker/plans.ts entitlements), until
 * DELETE, a sign-in or a sign-out, or the browser closes (the preview cookie, auth/session.ts).
 * Any plan, a hidden or archived one too, so a plan can be looked at before it is shown. Nothing
 * is stored and no subscription changes, so the log has no line for it.
 */
export async function putPreview(context: RouteContext): Promise<Response> {
  const body = await readJsonObject(context.request);
  const plan = typeof body.planId === 'number' ? await selectPlan(context.env.DB, body.planId) : null;
  if (!plan) throw invalid('plan', 'planId must name a plan.');
  const response: PreviewResponse = { preview: { planId: plan.id, name: plan.name, tone: plan.tone } };
  return json(response, 200, [previewCookie(context.url, plan)]);
}

/** DELETE /api/admin/preview: back to everything. */
export async function endPreview(context: RouteContext): Promise<Response> {
  const response: PreviewResponse = { preview: null };
  return json(response, 200, [previewCookie(context.url, null)]);
}

/** GET /api/admin/log?page=: every change, newest first. */
export async function getLog({ env, url }: RouteContext): Promise<Response> {
  const page = pageParam(url);
  const { entries, total } = await selectLog(env.DB, page, PAGE_SIZE);
  const body: LogResponse = { entries, total, page, pageSize: PAGE_SIZE };
  return json(body);
}

// ── The Emails page: the notices to superadmins ───────────────────────────

async function mailsResponse(env: Env): Promise<Response> {
  const body: MailsResponse = { mails: await listMailSettings(env.DB), resend: Boolean(env.RESEND_API_KEY?.trim()) };
  return json(body);
}

/** GET /api/admin/mails: every notice the Worker mails the superadmins by itself, each on or off. */
export async function getMails({ env }: RouteContext): Promise<Response> {
  return mailsResponse(env);
}

/** PUT /api/admin/mails/:kind { enabled }: one notice on or off, for every superadmin; the next of its kind reads it just before it would go. */
export async function putMail(context: RouteContext): Promise<Response> {
  const kind = mailKindParam(context.params);
  const { enabled } = await readJsonObject(context.request);
  if (typeof enabled !== 'boolean') throw invalid('enabled', 'enabled must be true or false.');
  await setMailEnabled(context.env.DB, kind, enabled, signedIn(context).id, context.now.toISOString()).run();
  return mailsResponse(context.env);
}

/** POST /api/admin/mails/:kind/test: that notice as it would arrive, to the asking superadmin alone, on or off. */
export async function testMail(context: RouteContext): Promise<Response> {
  const kind = mailKindParam(context.params);
  const me = signedIn(context);
  const mail: MailResult = await sendTestNotice(context, kind, me);
  return json({ mail });
}

// ── The Publishing page: the schedule, and how long a recording stays ─────

/** How many lines of what the publisher did the page shows: a week at three a day, with room. */
const JOBS_SHOWN = 40;

/** The settings, the asking superadmin's recordings on the server, what the bucket holds of everyone's, and automatic publishing's state and history. */
async function publishing(env: Env, now: Date, userId: number): Promise<PublishingResponse> {
  const settings = await selectPublishingSettings(env.DB);
  const [{ held, expired, present }, rows, jobs, alarmAt] = await Promise.all([
    countClips(env, now, settings.clipDays),
    selectClipRows(env.DB, userId),
    selectRecentJobs(env.DB, JOBS_SHOWN),
    // The alarm lives in the publisher; a page that cannot reach it still shows the rest.
    publisher(env)
      .alarmAt()
      .catch((err: unknown) => (log('warn', 'Publisher not reached', errorFields(err)), null)),
  ]);
  const clips: ServerClip[] = rows
    .filter((row) => present.has(clipKey(userId, row.id)))
    .map(({ ranked: _ranked, ...row }) => ({ ...row, tiktokReady: row.tiktokReady || settings.tiktokEvery !== null, expiresAt: new Date(Date.parse(row.uploadedAt) + settings.clipDays * 86_400_000).toISOString() }));
  return {
    clipDays: settings.clipDays,
    clipDaysChange: settings.clipDaysChange,
    schedule: settings.schedule,
    scheduleChange: settings.scheduleChange,
    clips,
    ordered: rows.some((row) => row.ranked),
    held,
    expired,
    auto: { on: settings.auto.on, change: settings.auto.change, alarmAt },
    tiktokEvery: settings.tiktokEvery,
    jobs,
    environment: appEnvironment(env),
  };
}

/** GET /api/admin/publishing: the schedule, the days a recording stays, the recordings on the server, and what the bucket holds. */
export async function getPublishing(context: RouteContext): Promise<Response> {
  return json(await publishing(context.env, context.now, signedIn(context).id));
}

/**
 * PUT /api/admin/publishing { clipDays }: sets the days. It counts at once for what the Videos page
 * shows and Publish accepts. No file goes here: a recording past the new days stays in the bucket
 * until a sweep (the next take's, or Refresh), so days raised again before it find it still there.
 */
export async function putPublishing(context: RouteContext): Promise<Response> {
  const { clipDays } = await readJsonObject(context.request);
  const me = signedIn(context).id;
  await setClipDays(context.env.DB, clipDaysValue(clipDays), me, context.now.toISOString()).run();
  return json(await publishing(context.env, context.now, me));
}

/** PUT /api/admin/publishing/schedule { windows }: the clips a day and their windows on Belgrade's clock; 400 invalid_schedule says what is wrong. The publisher wakes for the new turns. */
export async function putSchedule(context: RouteContext): Promise<Response> {
  const me = signedIn(context).id;
  await setSchedule(context.env.DB, scheduleValue(await readJsonObject(context.request)), me, context.now.toISOString()).run();
  await publisher(context.env).rearm();
  return json(await publishing(context.env, context.now, me));
}

/**
 * PUT /api/admin/publishing/order { ids }: the order automatic publishing takes the asking
 * superadmin's recordings in, first to go first (the Publishing page's drag); `ids: null` puts them
 * back in the order of their takes. The turns' times do not change, so the publisher's alarm stays.
 */
export async function putQueueOrder(context: RouteContext): Promise<Response> {
  const { ids } = await readJsonObject(context.request);
  const me = signedIn(context).id;
  await context.env.DB.batch(setQueueOrder(context.env.DB, me, queueOrderValue(ids)));
  return json(await publishing(context.env, context.now, me));
}

/**
 * PUT /api/admin/publishing/auto { on }: automatic publishing on or off, for the asking superadmin's
 * recordings. Turned on, it owes the turns from now on, never the ones already past today; the
 * publisher's alarm is set to the next turn, or cleared once nothing is under way.
 */
export async function putAutoPublishing(context: RouteContext): Promise<Response> {
  const { on } = await readJsonObject(context.request);
  if (typeof on !== 'boolean') throw invalid('on', 'on must be true or false.');
  const me = signedIn(context).id;
  const now = context.now.toISOString();
  await context.env.DB.batch([setAutoPublishing(context.env.DB, on, me, now), ...(on ? [setLastTurn(context.env.DB, now, me, now)] : [])]);
  await publisher(context.env).rearm();
  log('info', 'Automatic publishing switched', { by: me, on });
  return json(await publishing(context.env, context.now, me));
}

/**
 * POST /api/admin/publishing/now: the next recording waiting starts now, out of turn, on every
 * platform it goes to, by the same steps as a turn (worker/publisher.ts), whether automatic
 * publishing is on or not; 409 when none waits.
 */
export async function publishNow(context: RouteContext): Promise<Response> {
  const me = signedIn(context).id;
  const started = await publishNextNow(context.env, me, context.now);
  if (!started) throw new HttpError(409, 'nothing_waiting', 'No recording waits to go: one needs its texts, its switch on, and somewhere left to go.');
  await publisher(context.env).rearm();
  return json(await publishing(context.env, context.now, me));
}

/**
 * POST /api/admin/publishing/sweep: Refresh on the Publishing page. Reads the time again, deletes
 * every superadmin's recordings past their days from the bucket, and brings each account's rows in
 * line with what is left (videos.ts forgetMissingClips), the accounts with a file in the bucket and
 * those with one on a row. Answers with the page as it now stands, and what went.
 */
export async function sweepPublishing(context: RouteContext): Promise<Response> {
  const { env, now } = context;
  const me = signedIn(context).id;
  const { clipDays } = await selectPublishingSettings(env.DB);
  const { swept, kept } = await sweepClips(env, now, clipDays, null);
  const accounts = new Set([...kept.keys(), ...(await selectClipAccounts(env.DB))]);
  await Promise.all([...accounts].map((id) => forgetMissingClips(env.DB, id, kept.get(id) ?? [], now)));
  log('info', 'Clips swept', { by: me, days: clipDays, clips: swept.clips, bytes: swept.bytes });
  const body: SweepResponse = { ...(await publishing(env, now, me)), swept };
  return json(body);
}
