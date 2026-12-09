import { PADDLE_STATUSES, PLAN_TONES, type OpenCheckout, type AdminPlan, type Day, type Extras, type LogEntry, type PaddlePrices, type PaddleStanding, type PlanBody, type PlanPreview, type PlanTone, type Price, type PublicPlan, type Subscription, type SubscriptionStatus } from '../shared/api.ts';
import { EVERYTHING, readFeatures, type Features } from '../shared/features.ts';
import type { AuthUser } from './auth/session.ts';
import { avatarUrl } from './files.ts';

// Plans, subscriptions and the change log (migrations/0003_plans.sql), and the day of a plan's
// daily allowance (0004_daily_videos.sql): every query, the mappers to the API's shapes, and
// `entitlements`, which works out what an account may do now.

interface PlanRow {
  id: number;
  name: string;
  description: string;
  price_amount: number | null;
  price_currency: string | null;
  price_interval: 'month' | 'year' | null;
  price_year_amount: number | null;
  sort_order: number;
  visible: number;
  is_default: number;
  archived_at: string | null;
  features: string;
  tone: string;
  badge: string | null;
  updated_at: string;
  paddle_price_month: string | null;
  paddle_price_year: string | null;
}

interface SubscriptionRow {
  user_id: number;
  plan_id: number;
  plan_name: string;
  status: SubscriptionStatus;
  source: string;
  ends_at: string | null;
  updated_at: string;
  credit_amount: number;
  credit_currency: string | null;
  provider_subscription_id: string | null;
  provider_status: string | null;
  provider_change: string | null;
  provider_change_at: string | null;
  provider_interval: string | null;
  provider_amount: number | null;
  provider_currency: string | null;
  provider_next_billed_at: string | null;
  checkout_txn: string | null;
  checkout_at: string | null;
  checkout_paid_at: string | null;
  checkout_plan_id: number | null;
  checkout_plan_name: string | null;
  checkout_period: string | null;
  checkout_amount: number | null;
  checkout_currency: string | null;
}

const PLAN_COLUMNS = 'id, name, description, price_amount, price_currency, price_interval, price_year_amount, sort_order, visible, is_default, archived_at, features, tone, badge, updated_at, paddle_price_month, paddle_price_year';

/**
 * A subscription in force at ?1, over `subscriptions s`: active until its end date if it has one;
 * canceled keeps the plan until its end date, and loses it at once without one.
 */
export const IN_FORCE = `((s.status = 'active' AND (s.ends_at IS NULL OR s.ends_at > ?1)) OR (s.status = 'canceled' AND s.ends_at > ?1))`;

function parseFeatures(json: string): Features {
  try {
    return readFeatures(JSON.parse(json));
  } catch {
    return readFeatures(null);
  }
}

function toPrice(row: PlanRow): Price | null {
  return row.price_amount === null || !row.price_currency ? null : { amount: row.price_amount, currency: row.price_currency, interval: row.price_interval, yearly: row.price_year_amount };
}

/** A tone the code no longer draws reads as plain, as a feature it no longer knows reads as the least. */
function toneOf(row: PlanRow): PlanTone {
  return PLAN_TONES.find((t) => t === row.tone) ?? 'plain';
}

function toPublicPlan(row: PlanRow): PublicPlan {
  return { id: row.id, name: row.name, description: row.description, price: toPrice(row), features: parseFeatures(row.features), isDefault: row.is_default === 1, tone: toneOf(row), badge: row.badge };
}

function toAdminPlan(row: PlanRow & { subscribers: number }): AdminPlan {
  return {
    ...toPublicPlan(row),
    sortOrder: row.sort_order,
    visible: row.visible === 1,
    archivedAt: row.archived_at,
    subscribers: row.subscribers,
    updatedAt: row.updated_at,
    paddle: { month: row.paddle_price_month, year: row.paddle_price_year },
  };
}

function toSubscription(row: SubscriptionRow): Subscription {
  const credit = row.credit_amount > 0 && row.credit_currency ? { amount: row.credit_amount, currency: row.credit_currency } : null;
  return { planId: row.plan_id, planName: row.plan_name, status: row.status, source: row.source, endsAt: row.ends_at, updatedAt: row.updated_at, credit, paddle: toPaddleStanding(row), checkout: toOpenCheckout(row) };
}

/** The account's open checkout as the pages read it; null for none, or one still being made. */
function toOpenCheckout(row: SubscriptionRow): OpenCheckout | null {
  if (!row.checkout_txn || row.checkout_txn === OPENING || !row.checkout_at) return null;
  return {
    txn: row.checkout_txn,
    planId: row.checkout_plan_id,
    planName: row.checkout_plan_name,
    period: row.checkout_period === 'year' ? 'year' : 'month',
    price: row.checkout_amount !== null && row.checkout_currency ? { amount: row.checkout_amount, currency: row.checkout_currency } : null,
    openedAt: row.checkout_at,
    paidAt: row.checkout_paid_at,
  };
}

/** The row's Paddle side as the pages read it; null without a Paddle subscription. */
function toPaddleStanding(row: SubscriptionRow): PaddleStanding | null {
  const status = PADDLE_STATUSES.find((s) => s === row.provider_status);
  if (!row.provider_subscription_id || !status) return null;
  const action: 'cancel' | 'pause' | null = row.provider_change === 'cancel' ? 'cancel' : row.provider_change === 'pause' ? 'pause' : null;
  const change = action && row.provider_change_at ? { action, at: row.provider_change_at } : null;
  return {
    status,
    change,
    interval: row.provider_interval === 'month' || row.provider_interval === 'year' ? row.provider_interval : null,
    price: row.provider_amount !== null && row.provider_currency ? { amount: row.provider_amount, currency: row.provider_currency } : null,
    nextBilledAt: row.provider_next_billed_at,
  };
}

// ── Plans ─────────────────────────────────────────────────────────────────

/** The pricing page: visible plans that are not archived, in their order. */
export async function selectPublicPlans(db: D1Database): Promise<PublicPlan[]> {
  const { results } = await db
    .prepare(`SELECT ${PLAN_COLUMNS} FROM plans WHERE visible = 1 AND archived_at IS NULL ORDER BY sort_order, id`)
    .all<PlanRow>();
  return results.map(toPublicPlan);
}

/**
 * How many subscriptions name a plan, a superadmin's left out: it has every feature whatever its
 * plan, and counted, the owner's account would make the default plan read as taken.
 */
const SUBSCRIBERS = `(SELECT COUNT(*) FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE s.plan_id = plans.id AND u.role <> 'superadmin') AS subscribers`;

/** Every plan, archived ones last, with how many subscriptions name it. */
export async function selectPlans(db: D1Database): Promise<AdminPlan[]> {
  const { results } = await db
    .prepare(`SELECT ${PLAN_COLUMNS}, ${SUBSCRIBERS} FROM plans ORDER BY archived_at IS NOT NULL, sort_order, id`)
    .all<PlanRow & { subscribers: number }>();
  return results.map(toAdminPlan);
}

export async function selectPlan(db: D1Database, id: number): Promise<AdminPlan | null> {
  const row = await db
    .prepare(`SELECT ${PLAN_COLUMNS}, ${SUBSCRIBERS} FROM plans WHERE id = ?1`)
    .bind(id)
    .first<PlanRow & { subscribers: number }>();
  return row ? toAdminPlan(row) : null;
}

/** The plan every new account gets. */
export async function defaultPlan(db: D1Database): Promise<{ id: number; name: string }> {
  const plan = await db.prepare('SELECT id, name FROM plans WHERE is_default = 1').first<{ id: number; name: string }>();
  if (!plan) throw new Error('There is no default plan (plans.is_default): every sign-up needs one');
  return plan;
}

export async function insertPlan(db: D1Database, plan: PlanBody, now: string): Promise<number> {
  const id = await db
    .prepare(
      `INSERT INTO plans (name, description, price_amount, price_currency, price_interval, price_year_amount, sort_order, visible, features, tone, badge, created_at, updated_at, paddle_price_month, paddle_price_year)
       VALUES (?1, ?2, ?3, ?4, ?5, ?11, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM plans), ?6, ?7, ?9, ?10, ?8, ?8, ?12, ?13) RETURNING id`,
    )
    .bind(plan.name, plan.description, plan.price?.amount ?? null, plan.price?.currency ?? null, plan.price?.interval ?? null, plan.visible ? 1 : 0, JSON.stringify(plan.features), now, plan.tone, plan.badge, plan.price?.yearly ?? null, plan.paddle.month, plan.paddle.year)
    .first<number>('id');
  if (id === null) throw new Error('INSERT … RETURNING id returned no plan');
  return id;
}

export function updatePlan(db: D1Database, id: number, plan: PlanBody, now: string): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE plans SET name = ?2, description = ?3, price_amount = ?4, price_currency = ?5, price_interval = ?6, visible = ?7, features = ?8, updated_at = ?9,
              tone = ?10, badge = ?11, price_year_amount = ?12, paddle_price_month = ?13, paddle_price_year = ?14
        WHERE id = ?1`,
    )
    .bind(id, plan.name, plan.description, plan.price?.amount ?? null, plan.price?.currency ?? null, plan.price?.interval ?? null, plan.visible ? 1 : 0, JSON.stringify(plan.features), now, plan.tone, plan.badge, plan.price?.yearly ?? null, plan.paddle.month, plan.paddle.year);
}

export function setPlanArchived(db: D1Database, id: number, archivedAt: string | null, now: string): D1PreparedStatement {
  return db.prepare('UPDATE plans SET archived_at = ?2, updated_at = ?3 WHERE id = ?1').bind(id, archivedAt, now);
}

export function deletePlan(db: D1Database, id: number): D1PreparedStatement {
  return db.prepare('DELETE FROM plans WHERE id = ?1').bind(id);
}

export function setPlanOrder(db: D1Database, ids: number[]): D1PreparedStatement[] {
  return ids.map((id, i) => db.prepare('UPDATE plans SET sort_order = ?2 WHERE id = ?1').bind(id, i + 1));
}

/** The plan as the log keeps it: everything an admin can edit. */
export function planSnapshot(plan: PublicPlan & { visible?: boolean; archivedAt?: string | null; paddle?: PaddlePrices }): Record<string, unknown> {
  return { name: plan.name, description: plan.description, price: plan.price, visible: plan.visible, archivedAt: plan.archivedAt, tone: plan.tone, badge: plan.badge, features: plan.features, paddle: plan.paddle };
}

// ── Subscriptions ─────────────────────────────────────────────────────────

// The open checkout's plan, period and price, by its Paddle price (one plan has it, by the month or the year).
const SUBSCRIPTION_SELECT = `SELECT s.user_id, s.plan_id, p.name AS plan_name, s.status, s.source, s.ends_at, s.updated_at, s.credit_amount, s.credit_currency,
    s.provider_subscription_id, s.provider_status, s.provider_change, s.provider_change_at, s.provider_interval, s.provider_amount, s.provider_currency,
    s.provider_next_billed_at, s.checkout_txn, s.checkout_at, s.checkout_paid_at,
    cp.id AS checkout_plan_id, cp.name AS checkout_plan_name,
    CASE WHEN cp.paddle_price_year = s.checkout_price_id THEN 'year' ELSE 'month' END AS checkout_period,
    CASE WHEN cp.paddle_price_year = s.checkout_price_id THEN COALESCE(cp.price_year_amount, cp.price_amount) ELSE cp.price_amount END AS checkout_amount,
    cp.price_currency AS checkout_currency
  FROM subscriptions s JOIN plans p ON p.id = s.plan_id
  LEFT JOIN plans cp ON s.checkout_price_id IS NOT NULL AND (cp.paddle_price_month = s.checkout_price_id OR cp.paddle_price_year = s.checkout_price_id)`;

export async function selectSubscription(db: D1Database, userId: number): Promise<Subscription | null> {
  const row = await db.prepare(`${SUBSCRIPTION_SELECT} WHERE s.user_id = ?1`).bind(userId).first<SubscriptionRow>();
  return row ? toSubscription(row) : null;
}

/** The superadmins' subscriptions that name a plan: in no count (SUBSCRIBERS), yet D1 keeps a plan a subscription names. */
export async function selectSuperadminSubscriptions(db: D1Database, planId: number): Promise<(Subscription & { userId: number })[]> {
  const { results } = await db
    .prepare(`${SUBSCRIPTION_SELECT} JOIN users u ON u.id = s.user_id WHERE s.plan_id = ?1 AND u.role = 'superadmin'`)
    .bind(planId)
    .all<SubscriptionRow>();
  return results.map((row) => ({ ...toSubscription(row), userId: row.user_id }));
}

/** A new account's subscription: active, with no end; one it already has stays as it is. */
export function insertSubscription(db: D1Database, userId: number, planId: number, now: string, actorId: number | null): D1PreparedStatement {
  return db
    .prepare('INSERT INTO subscriptions (user_id, plan_id, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (user_id) DO NOTHING')
    .bind(userId, planId, now, actorId);
}

export function updateSubscription(
  db: D1Database,
  userId: number,
  next: { planId: number; status: SubscriptionStatus; endsAt: string | null },
  now: string,
  actorId: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE subscriptions SET plan_id = ?2, status = ?3, ends_at = ?4, source = 'manual', updated_at = ?5, updated_by = ?6 WHERE user_id = ?1`,
    )
    .bind(userId, next.planId, next.status, next.endsAt, now, actorId);
}

// ── Paddle (docs/accounts-and-billing.md §11) ─────────────────────────────

/**
 * Where an account stands with Paddle: its subscription row, the plan side (which a superadmin may
 * edit by hand) and the provider side (migration 0024: Paddle's own word, written by its webhook
 * alone). `provider_event_at` is NULL while the provider side is only the migration's reading of
 * a row a superadmin had edited: then Paddle is asked where it matters (routes/billing.ts paddleHold).
 */
export interface BillingRow {
  plan_id: number;
  status: SubscriptionStatus;
  source: string;
  ends_at: string | null;
  provider_customer_id: string | null;
  provider_subscription_id: string | null;
  provider_status: string | null;
  provider_change: string | null;
  provider_change_at: string | null;
  provider_price_id: string | null;
  provider_interval: string | null;
  provider_event_at: string | null;
  /** The account's one open checkout (migration 0025): its transaction, or OPENING while one is made; its price; when; when it was seen paid (0026). */
  checkout_txn: string | null;
  checkout_price_id: string | null;
  checkout_at: string | null;
  checkout_paid_at: string | null;
  updated_at: string;
}

export async function selectBilling(db: D1Database, userId: number): Promise<BillingRow | null> {
  return db
    .prepare(
      `SELECT plan_id, status, source, ends_at, provider_customer_id, provider_subscription_id, provider_status, provider_change, provider_change_at,
              provider_price_id, provider_interval, provider_event_at, checkout_txn, checkout_price_id, checkout_at, checkout_paid_at, updated_at
         FROM subscriptions WHERE user_id = ?1`,
    )
    .bind(userId)
    .first<BillingRow>();
}

/** The account a Paddle subscription belongs to, by the subscription's id: how every event after the first finds it (routes/billing.ts webhook). */
export async function selectUserByProviderSubscription(db: D1Database, subscriptionId: string): Promise<number | null> {
  return db.prepare('SELECT user_id FROM subscriptions WHERE provider_subscription_id = ?1').bind(subscriptionId).first<number>('user_id');
}

/** The account a Paddle customer is, for an event about a subscription no longer on it (a refund of a second one). */
export async function selectUserByProviderCustomer(db: D1Database, customerId: string): Promise<number | null> {
  return db.prepare('SELECT user_id FROM subscriptions WHERE provider_customer_id = ?1').bind(customerId).first<number>('user_id');
}

/** The plan a Paddle price belongs to, by the month or by the year. */
export async function selectPlanByPaddlePrice(db: D1Database, priceId: string): Promise<{ id: number; name: string } | null> {
  return db
    .prepare('SELECT id, name FROM plans WHERE paddle_price_month = ?1 OR paddle_price_year = ?1 ORDER BY archived_at IS NOT NULL LIMIT 1')
    .bind(priceId)
    .first<{ id: number; name: string }>();
}

export async function billingEventSeen(db: D1Database, eventId: string): Promise<boolean> {
  return (await db.prepare('SELECT 1 AS seen FROM billing_events WHERE id = ?1').bind(eventId).first<number>('seen')) !== null;
}

/** A Paddle event applied: batched with the change it makes, so a retry finds it and changes nothing. */
export function recordBillingEvent(db: D1Database, eventId: string, type: string, now: string): D1PreparedStatement {
  return db.prepare('INSERT INTO billing_events (id, type, received_at) VALUES (?1, ?2, ?3)').bind(eventId, type, now);
}

/** What checkout_txn holds while a checkout is being made, before Paddle has given its transaction an id. */
export const OPENING = 'opening';

/**
 * Takes the account's checkout lock (routes/billing.ts checkout): only if the row still holds what
 * the caller read (`seen`, so two clicks at once cannot both take it) and no other checkout is being
 * made, unless that one began before `staleBefore` (a request that died halfway). One statement,
 * so D1 settles a race; answers whether it took it.
 */
export async function claimCheckout(db: D1Database, userId: number, seen: string | null, priceId: string, now: string, staleBefore: string): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE subscriptions SET checkout_txn = ?5, checkout_price_id = ?3, checkout_at = ?4
        WHERE user_id = ?1 AND checkout_txn IS ?2 AND (checkout_txn IS NOT ?5 OR checkout_at < ?6)`,
    )
    .bind(userId, seen, priceId, now, OPENING, staleBefore)
    .run();
  return result.meta.changes === 1;
}

/** The account's open checkout written (a transaction made or kept), or cleared (all NULL), while this request holds the lock. */
export function setCheckout(db: D1Database, userId: number, checkout: { txn: string; priceId: string; at: string; paidAt: string | null } | null): D1PreparedStatement {
  return db
    .prepare(`UPDATE subscriptions SET checkout_txn = ?2, checkout_price_id = ?3, checkout_at = ?4, checkout_paid_at = ?6 WHERE user_id = ?1 AND checkout_txn = ?5`)
    .bind(userId, checkout?.txn ?? null, checkout?.priceId ?? null, checkout?.at ?? null, OPENING, checkout?.paidAt ?? null);
}

/** The account's open checkout seen paid (its first sighting kept): what the payment dock reads until the webhook confirms it. */
export function markCheckoutPaid(db: D1Database, userId: number, txn: string, at: string): D1PreparedStatement {
  return db.prepare('UPDATE subscriptions SET checkout_paid_at = COALESCE(checkout_paid_at, ?3) WHERE user_id = ?1 AND checkout_txn = ?2').bind(userId, txn, at);
}

/** The account's open checkout forgotten, if it is still `txn` (closed at Paddle by the account: Cancel in the payment dock). */
export function clearCheckout(db: D1Database, userId: number, txn: string): D1PreparedStatement {
  return db.prepare('UPDATE subscriptions SET checkout_txn = NULL, checkout_price_id = NULL, checkout_at = NULL, checkout_paid_at = NULL WHERE user_id = ?1 AND checkout_txn = ?2').bind(userId, txn);
}

/**
 * The subscription as Paddle says it is: the plan side (`source` 'paddle' from now; an admin's
 * change sets it back to 'manual', updateSubscription) and the provider side, Paddle's status, the
 * change it has scheduled, the price and when it charges next (paddle.ts providerState). A
 * subscription in force lands: the account's open checkout is done with (its lock cleared). `eventAt`
 * is the event's own time (paddle.ts eventTime), which later events compare against: Paddle may
 * deliver them out of order.
 */
export function setProviderSubscription(
  db: D1Database,
  userId: number,
  next: { planId: number; status: SubscriptionStatus; endsAt: string | null; customerId: string; subscriptionId: string },
  paddle: {
    status: string;
    change: string | null;
    changeAt: string | null;
    priceId: string | null;
    interval: string | null;
    amount: number | null;
    currency: string | null;
    nextBilledAt: string | null;
  },
  eventAt: string,
  now: string,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE subscriptions SET plan_id = ?2, status = ?3, ends_at = ?4, source = 'paddle', provider_customer_id = ?5, provider_subscription_id = ?6,
              updated_at = ?7, updated_by = NULL, provider_status = ?8, provider_change = ?9, provider_change_at = ?10, provider_price_id = ?11,
              provider_interval = ?12, provider_amount = ?13, provider_currency = ?14, provider_next_billed_at = ?15, provider_event_at = ?16,
              checkout_txn = CASE WHEN ?8 IN ('active', 'trialing', 'past_due') THEN NULL ELSE checkout_txn END,
              checkout_price_id = CASE WHEN ?8 IN ('active', 'trialing', 'past_due') THEN NULL ELSE checkout_price_id END,
              checkout_at = CASE WHEN ?8 IN ('active', 'trialing', 'past_due') THEN NULL ELSE checkout_at END,
              checkout_paid_at = CASE WHEN ?8 IN ('active', 'trialing', 'past_due') THEN NULL ELSE checkout_paid_at END
        WHERE user_id = ?1`,
    )
    .bind(
      userId,
      next.planId,
      next.status,
      next.endsAt,
      next.customerId,
      next.subscriptionId,
      now,
      paddle.status,
      paddle.change,
      paddle.changeAt,
      paddle.priceId,
      paddle.interval,
      paddle.amount,
      paddle.currency,
      paddle.nextBilledAt,
      eventAt,
    );
}

/** Paddle's credit on the account's customer, as Paddle last said (paddle.ts creditBalance); 0 and NULL for none. */
export function setCredit(db: D1Database, userId: number, credit: { amount: number; currency: string } | null): D1PreparedStatement {
  return db.prepare('UPDATE subscriptions SET credit_amount = ?2, credit_currency = ?3 WHERE user_id = ?1').bind(userId, credit?.amount ?? 0, credit?.currency ?? null);
}

export interface Entitlements {
  plan: { id: number; name: string };
  subscription: Subscription | null;
  features: Features;
  /** The plan a superadmin is previewing (AuthUser.preview), while it exists; null otherwise. */
  preview: PlanPreview | null;
}

/**
 * What an account may do at `now`: its subscription's plan while that is in force (IN_FORCE),
 * the default plan once it is not, everything for a superadmin. A superadmin previewing a plan
 * gets that plan instead, everywhere a plan is checked (the day, a save, the library), so the
 * preview is what an account on it gets; a plan deleted meanwhile ends the preview. Two reads in
 * one round trip.
 */
export async function entitlements(db: D1Database, user: AuthUser, now: Date): Promise<Entitlements> {
  const at = now.toISOString();
  const previewing = user.role === 'superadmin' ? user.preview : null;
  const [subscription, plan, given] = await db.batch<SubscriptionRow | (PlanRow & { id: number }) | ExtrasRow>([
    db.prepare(`${SUBSCRIPTION_SELECT} WHERE s.user_id = ?1`).bind(user.id),
    db
      .prepare(
        `SELECT ${PLAN_COLUMNS} FROM plans WHERE id = COALESCE(
           (SELECT id FROM plans WHERE id = ?3),
           (SELECT s.plan_id FROM subscriptions s WHERE s.user_id = ?2 AND ${IN_FORCE}),
           (SELECT id FROM plans WHERE is_default = 1))`,
      )
      .bind(at, user.id, previewing),
    db.prepare('SELECT extra_library, extra_per_day FROM users WHERE id = ?1').bind(user.id),
  ]);
  const sub = subscription.results[0] as SubscriptionRow | undefined;
  const row = plan.results[0] as PlanRow | undefined;
  if (!row) throw new Error('There is no default plan (plans.is_default)');
  const preview = previewing !== null && row.id === previewing;
  // What Support gave the account rides on its plan; a plan previewed is shown as an account on it has it.
  const extras = toExtras(given.results[0] as ExtrasRow | undefined);
  return {
    plan: { id: row.id, name: row.name },
    subscription: sub ? toSubscription(sub) : null,
    features: user.role === 'superadmin' && !preview ? EVERYTHING : preview ? parseFeatures(row.features) : withExtras(parseFeatures(row.features), extras),
    preview: preview ? { planId: row.id, name: row.name, tone: toneOf(row) } : null,
  };
}

interface ExtrasRow {
  extra_library: number;
  extra_per_day: number;
}

function toExtras(row: ExtrasRow | undefined): Extras {
  return { library: row?.extra_library ?? 0, perDay: row?.extra_per_day ?? 0 };
}

/** A plan's limits with what Support gave on top; a limit the plan does not have stays absent. */
export function withExtras(features: Features, extras: Extras): Features {
  return {
    ...features,
    library: features.library === null ? null : features.library + extras.library,
    perDay: features.perDay === null ? null : features.perDay + extras.perDay,
  };
}

/** The features of the plan an account has at `now` (its subscription's while in force, else the default), without what Support gave. */
export async function planFeaturesOf(db: D1Database, userId: number, now: Date): Promise<Features> {
  const row = await db
    .prepare(`SELECT features FROM plans WHERE id = COALESCE((SELECT s.plan_id FROM subscriptions s WHERE s.user_id = ?2 AND ${IN_FORCE}), (SELECT id FROM plans WHERE is_default = 1))`)
    .bind(now.toISOString(), userId)
    .first<{ features: string }>();
  return parseFeatures(row?.features ?? '{}');
}

/** What Support gave an account beyond its plan; zeros for one that does not exist. */
export async function selectExtras(db: D1Database, userId: number): Promise<Extras> {
  return toExtras((await db.prepare('SELECT extra_library, extra_per_day FROM users WHERE id = ?1').bind(userId).first<ExtrasRow>()) ?? undefined);
}

/** Sets what Support gives an account beyond its plan; batched with its change_log line. */
export function setExtras(db: D1Database, userId: number, extras: Extras): D1PreparedStatement {
  return db.prepare('UPDATE users SET extra_library = ?1, extra_per_day = ?2 WHERE id = ?3').bind(extras.library, extras.perDay, userId);
}

// ── The daily allowance ───────────────────────────────────────────────────

/**
 * The day of the daily allowance (`perDay`) at `now`: the calendar day in UTC, from midnight to
 * midnight. One clock for everyone, so the allowance comes back at the same moment worldwide
 * (01:00 or 02:00 in Serbia) and the pages can say exactly when.
 */
function utcDay(now: Date): { start: string; end: string } {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { start: new Date(start).toISOString(), end: new Date(start + 24 * 60 * 60_000).toISOString() };
}

/** The account's day at `now`, against the plan's daily `limit`. */
export async function selectDay(db: D1Database, userId: number, limit: number | null, now: Date): Promise<Day> {
  const row = await db
    .prepare('SELECT day_started_at, day_videos FROM users WHERE id = ?1')
    .bind(userId)
    .first<{ day_started_at: string | null; day_videos: number }>();
  const day = utcDay(now);
  // The columns hold the day of the account's last video: today's, or one that has passed.
  const today = row?.day_started_at != null && row.day_started_at >= day.start;
  return { used: today ? row!.day_videos : 0, limit, endsAt: today ? day.end : null };
}

/**
 * Takes one of today's videos (the UTC day), or answers false when the plan's daily `limit` has
 * none left. One statement, so two tabs saving at once cannot both take the last one; the first
 * video of a new day starts its count at 1. Without a limit it counts all the same, so an
 * account that changes plan mid-day finds the day as it is.
 */
export async function claimDay(db: D1Database, userId: number, limit: number | null, now: Date): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE users SET
         day_videos     = CASE WHEN day_started_at IS NULL OR day_started_at < ?2 THEN 1 ELSE day_videos + 1 END,
         day_started_at = CASE WHEN day_started_at IS NULL OR day_started_at < ?2 THEN ?3 ELSE day_started_at END
       WHERE id = ?1 AND (?4 IS NULL OR day_started_at IS NULL OR day_started_at < ?2 OR day_videos < ?4)`,
    )
    .bind(userId, utcDay(now).start, now.toISOString(), limit)
    .run();
  return result.meta.changes === 1;
}

// ── The change log ────────────────────────────────────────────────────────

export interface Change {
  at: string;
  actorId: number | null;
  subject: LogEntry['subject'];
  userId?: number | null;
  planId?: number | null;
  action: string;
  before?: unknown;
  after?: unknown;
}

/** Appends one line. Batched with the change it records, so neither lands without the other. */
export function logChange(db: D1Database, change: Change): D1PreparedStatement {
  return db
    .prepare('INSERT INTO change_log (at, actor_id, subject, user_id, plan_id, action, before, after) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
    .bind(
      change.at,
      change.actorId,
      change.subject,
      change.userId ?? null,
      change.planId ?? null,
      change.action,
      change.before === undefined ? null : JSON.stringify(change.before),
      change.after === undefined ? null : JSON.stringify(change.after),
    );
}

interface LogRow {
  id: number;
  at: string;
  actor_id: number | null;
  actor_email: string | null;
  actor_first: string | null;
  actor_last: string | null;
  actor_avatar: string | null;
  subject: LogEntry['subject'];
  user_id: number | null;
  user_email: string | null;
  user_first: string | null;
  user_last: string | null;
  user_avatar: string | null;
  plan_id: number | null;
  plan_name: string | null;
  action: string;
  before: string | null;
  after: string | null;
}

function parseJson(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function toLogEntry(row: LogRow): LogEntry {
  return {
    id: row.id,
    at: row.at,
    actor:
      row.actor_id === null
        ? null
        : { id: row.actor_id, email: row.actor_email, firstName: row.actor_first, lastName: row.actor_last, avatarUrl: avatarUrl(row.actor_avatar) },
    subject: row.subject,
    user:
      row.user_id === null
        ? null
        : { id: row.user_id, email: row.user_email, firstName: row.user_first, lastName: row.user_last, avatarUrl: avatarUrl(row.user_avatar) },
    plan: row.plan_id === null ? null : { id: row.plan_id, name: row.plan_name },
    action: row.action,
    before: parseJson(row.before),
    after: parseJson(row.after),
  };
}

// Who made a change and whom it was about, with their names and pictures: a deleted account has
// none of them (its row is gone), and the page says "account 12 (deleted)".
const LOG_SELECT = `SELECT l.id, l.at, l.actor_id, a.email AS actor_email, a.first_name AS actor_first, a.last_name AS actor_last,
    a.avatar_key AS actor_avatar, l.subject, l.user_id, u.email AS user_email, u.first_name AS user_first, u.last_name AS user_last,
    u.avatar_key AS user_avatar, l.plan_id, p.name AS plan_name, l.action, l.before, l.after
  FROM change_log l
  LEFT JOIN users a ON a.id = l.actor_id
  LEFT JOIN users u ON u.id = l.user_id
  LEFT JOIN plans p ON p.id = l.plan_id`;

/** The log, newest first, a page at a time; with `userId`, only the lines about that account. */
export async function selectLog(db: D1Database, page: number, pageSize: number, userId: number | null = null): Promise<{ entries: LogEntry[]; total: number }> {
  const where = userId === null ? '' : 'WHERE l.user_id = ?3';
  const [rows, count] = await db.batch<LogRow | { n: number }>([
    db.prepare(`${LOG_SELECT} ${where} ORDER BY l.id DESC LIMIT ?1 OFFSET ?2`).bind(pageSize, (page - 1) * pageSize, ...(userId === null ? [] : [userId])),
    db.prepare(`SELECT COUNT(*) AS n FROM change_log l ${userId === null ? '' : 'WHERE l.user_id = ?1'}`).bind(...(userId === null ? [] : [userId])),
  ]);
  return { entries: (rows.results as LogRow[]).map(toLogEntry), total: (count.results[0] as { n: number }).n };
}
