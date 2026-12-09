import { CHECKOUT_REUSE_MINUTES, PRICE_INTERVALS, type BillingRedirect, type CheckoutState, type PaddleClient, type PriceInterval, type SwitchPreview } from '../../shared/api.ts';
import { throttleCount, throttleHit } from '../auth/store.ts';
import { countUnread, deliver, insertNotice } from '../inbox.ts';
import { HttpError, json, readJsonObject, readText } from '../lib/http.ts';
import { log } from '../lib/log.ts';
import { billingLine, money, notify } from '../mail/notices.ts';
import type { NoticeFacts } from '../mail/templates.ts';
import {
  applySwitch,
  cancelNow,
  cancelTransaction,
  checkoutPage,
  closeTransaction,
  createCheckout,
  creditBalance,
  customerFor,
  eventTime,
  getSubscription,
  getTransaction,
  inForce,
  keepSubscription,
  paddleClient,
  paddleReady,
  paidPeriodInForce,
  portalUrl,
  previewSwitch,
  priceProblem,
  providerState,
  renews,
  signatureValid,
  signedAccount,
  sitePrice,
  standing,
  transactionPaid,
  type PaddleAdjustment,
  type PaddleEvent,
  type PaddleSubscription,
  type PaddleTransaction,
} from '../paddle.ts';
import {
  billingEventSeen,
  claimCheckout,
  clearCheckout,
  logChange,
  markCheckoutPaid,
  OPENING,
  recordBillingEvent,
  selectBilling,
  selectPlan,
  selectPlanByPaddlePrice,
  selectUserByProviderCustomer,
  selectUserByProviderSubscription,
  setCheckout,
  setCredit,
  setProviderSubscription,
  type BillingRow,
} from '../plans.ts';
import { siteOrigin } from '../site.ts';
import { signedIn, type RouteContext } from './context.ts';

// Payments, through Paddle (worker/paddle.ts; docs/accounts-and-billing.md §11). Billing is on
// once its four settings are (paddleReady): GET /api/plans and GET /api/account say so, and the
// pricing and account pages open the checkout and the portal. Until then each route answers that
// billing is not configured, and the admin area's manual changes are the only way a plan changes.

/** Whether payments work: GET /api/plans and GET /api/account send it to the pages. */
export function billingOn(env: Env): boolean {
  return paddleReady(env);
}

function notConfigured(): HttpError {
  return new HttpError(501, 'billing_not_configured', 'Payments are not set up yet: upgrades open soon.');
}

/**
 * Calls that reach Paddle, per account an hour: each makes a transaction, a quote or a portal
 * session there, and a script repeating one would fill Paddle with drafts and spend the site's
 * share of Paddle's rate limit, which real buyers need too. Far above what a person clicks: a
 * switch is two (its price, then the move). Every attempt counts, a refused one too.
 */
const BILLING_WINDOW = 60 * 60_000;
const BILLING_PER_HOUR = { checkout: 10, switch: 30, portal: 20, look: 60 } as const;

async function throttle(context: RouteContext, kind: keyof typeof BILLING_PER_HOUR): Promise<void> {
  const { env, now } = context;
  const key = `${kind}:user:${signedIn(context).id}`;
  const windowStart = new Date(now.getTime() - BILLING_WINDOW).toISOString();
  if ((await throttleCount(env.DB, [key], windowStart)) >= BILLING_PER_HOUR[kind]) {
    throw new HttpError(429, 'too_many_attempts', 'Too many payment requests from this account. Try again in an hour.', { 'Retry-After': '3600' });
  }
  await throttleHit(env.DB, key, now.toISOString(), windowStart).run();
}

const longDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const byPeriod = (period: string | null) => (period === 'year' ? 'by the year' : period === 'month' ? 'by the month' : '');

/**
 * Where an account's Paddle subscription stands, for the checks that guard money: in force (it keeps
 * the plan: charging, retrying a failed payment, or set to end and not yet ended), whether Paddle
 * will charge it again, and what is set for the end of its period. From the row's provider side,
 * which Paddle's webhook alone writes, never the plan side a superadmin edits; a row whose
 * provider side is only migration 0024's reading of a hand-edited row (no provider_event_at) is
 * asked of Paddle instead.
 */
export interface PaddleHold {
  inForce: boolean;
  renews: boolean;
  change: 'cancel' | 'pause' | null;
  changeAt: string | null;
}

export async function paddleHold(env: Env, row: BillingRow | null): Promise<PaddleHold> {
  if (!row?.provider_subscription_id) return { inForce: false, renews: false, change: null, changeAt: null };
  if (row.provider_event_at === null && paddleReady(env)) {
    const state = providerState(await getSubscription(env, row.provider_subscription_id));
    return holdOf(state.status, state.change, state.changeAt);
  }
  return holdOf(row.provider_status, row.provider_change, row.provider_change_at);
}

function holdOf(status: string | null, change: string | null, changeAt: string | null): PaddleHold {
  const scheduled = change === 'cancel' || change === 'pause' ? change : null;
  return { inForce: inForce(status), renews: renews({ status, change: scheduled }), change: scheduled, changeAt: scheduled ? changeAt : null };
}

/**
 * Whether Paddle will charge the account again. Such an account is not deleted until that stops
 * (routes/account.ts, routes/admin.ts), so nobody is billed for an account that is gone, whatever a
 * superadmin set on its plan by hand.
 */
export async function chargedAgain(env: Env, userId: number): Promise<boolean> {
  return (await paddleHold(env, await selectBilling(env.DB, userId))).renews;
}

/** A subscription set to end or pause is kept first (Keep my plan), then changed: a switch or a new checkout never quietly undoes what the account set. */
function ending(held: PaddleHold): HttpError {
  const on = held.changeAt ? ` on ${longDay.format(new Date(held.changeAt))}` : '';
  return new HttpError(409, 'subscription_ending', `Your plan is set to ${held.change === 'pause' ? 'pause' : 'end'}${on}: choose Keep my plan on your account page first, then switch.`);
}

/**
 * GET /api/billing/client: the environment and the client-side token the checkout page starts
 * Paddle.js with. Public (router.ts): the page also opens for the links in Paddle's mails, whose
 * reader may not be signed in, and a client-side token is made to be seen in a page.
 */
export async function client({ env }: RouteContext): Promise<Response> {
  const body: PaddleClient | null = paddleClient(env);
  if (!body) throw notConfigured();
  return json(body);
}

/** The plan and period a body asks for, and its Paddle price: one that is for sale, or 400. */
async function priceFor(context: RouteContext): Promise<{ plan: NonNullable<Awaited<ReturnType<typeof selectPlan>>>; period: PriceInterval; priceId: string }> {
  const body = await readJsonObject(context.request);
  const planId = Number(body.planId);
  const period = PRICE_INTERVALS.find((p) => p === body.period);
  if (!Number.isInteger(planId) || planId < 1) throw new HttpError(400, 'invalid_planId', 'planId must be a plan id.');
  if (!period) throw new HttpError(400, 'invalid_period', 'period must be month or year.');
  const plan = await selectPlan(context.env.DB, planId);
  const priceId = plan && !plan.archivedAt && plan.visible && !plan.isDefault ? plan.paddle[period] : null;
  if (!plan || !priceId) throw new HttpError(400, 'plan_not_for_sale', `That plan cannot be bought ${byPeriod(period)} yet.`);
  return { plan, period, priceId };
}

/**
 * One account has one payable checkout at a time (checkout_txn, migration 0025), so it cannot pay
 * twice: two tabs, a double click, an old checkout link. A second click on the same plan and period
 * within CHECKOUT_REUSE gets the same transaction, which Paddle takes payment for once; anything
 * else closes the open one at Paddle first; one already paid, its subscription in force but not yet
 * confirmed by the webhook, refuses a new one. The lock is taken in one statement before Paddle is
 * called (claimCheckout), so two requests at once cannot both make a transaction. It stays until a
 * subscription lands (setProviderSubscription clears it) or the account goes; past CHECKOUT_REUSE a
 * click makes a fresh transaction and closes the old. It never keeps anyone from paying: only from
 * paying twice.
 */
const CHECKOUT_REUSE = CHECKOUT_REUSE_MINUTES * 60_000;
/** A checkout being made holds the lock this long at most: past it, the request that took it is taken to have died. */
const CHECKOUT_OPENING = 20_000;

function paymentPending(): HttpError {
  return new HttpError(409, 'payment_pending', 'Your payment went through: your plan switches on in a moment, on your account page. If it has not within a few minutes, write to hello@bouncereel.com.');
}

/** A paid checkout whose subscription Paddle has in force (or is still making): what refuses a second payment until the webhook confirms it. */
async function paidAndInForce(env: Env, transaction: PaddleTransaction): Promise<boolean> {
  if (!transaction.subscription_id) return true;
  return inForce((await getSubscription(env, transaction.subscription_id)).status);
}

/**
 * POST /api/billing/checkout { planId, period }: the site's checkout page for that plan, by the
 * month or by the year, for the signed-in account. An account with a Paddle subscription in force
 * switches plans or keeps its plan instead (409 `subscription_exists`, `subscription_ending`); the
 * account's open checkout is reused, closed or waited for (above: 409 `payment_pending`,
 * `checkout_opening`). A new transaction's price is checked against the plan's before the address
 * is handed out: a price changed at Paddle and not on the site is refused, not charged. Should two
 * subscriptions still come (one made in Paddle's dashboard), the webhook cancels the second
 * (duplicate below).
 */
export async function checkout(context: RouteContext): Promise<Response> {
  const { env, url, now } = context;
  if (!paddleReady(env)) throw notConfigured();
  await throttle(context, 'checkout');
  const user = signedIn(context);
  const { plan, period, priceId } = await priceFor(context);
  const current = await selectBilling(env.DB, user.id);
  const held = await paddleHold(env, current);
  if (held.inForce && held.change) throw ending(held);
  if (held.inForce) throw new HttpError(409, 'subscription_exists', 'You already have a subscription: switch plans on the pricing page, or cancel it in Manage billing.');
  const nowIso = now.toISOString();
  const seen = { txn: current?.checkout_txn ?? null, priceId: current?.checkout_price_id ?? null, at: current?.checkout_at ?? null, paidAt: current?.checkout_paid_at ?? null };
  if (!(await claimCheckout(env.DB, user.id, seen.txn, priceId, nowIso, new Date(now.getTime() - CHECKOUT_OPENING).toISOString()))) {
    throw new HttpError(409, 'checkout_opening', 'Your checkout is already opening, here or in another tab. Wait a moment, then try again.');
  }
  // Put back what was there: the open checkout kept, or none. A no-op once this request has written its own.
  const putBack = () => setCheckout(env.DB, user.id, seen.txn && seen.txn !== OPENING && seen.priceId && seen.at ? { txn: seen.txn, priceId: seen.priceId, at: seen.at, paidAt: seen.paidAt } : null).run();
  // Found paid at Paddle: the checkout kept, marked paid, so every page's payment dock says it is going through.
  const pending = async (txn: string) => {
    await putBack();
    await markCheckoutPaid(env.DB, user.id, txn, nowIso).run();
    return paymentPending();
  };
  try {
    if (seen.txn && seen.txn !== OPENING) {
      const open = await getTransaction(env, seen.txn);
      if (transactionPaid(open.status)) {
        // Paid in another tab, the webhook not here yet: no second payment.
        if (await paidAndInForce(env, open)) throw await pending(seen.txn);
      } else if (open.status === 'draft' || open.status === 'ready') {
        // The same plan again, soon: the same transaction, payable once.
        if (seen.priceId === priceId && seen.at && now.getTime() - Date.parse(seen.at) < CHECKOUT_REUSE) {
          await putBack();
          const redirect: BillingRedirect = { url: checkoutPage(siteOrigin(env, url), seen.txn) };
          return json(redirect);
        }
        if ((await closeTransaction(env, seen.txn)) === 'paid') throw await pending(seen.txn);
      }
    }
    const customerId = current?.provider_customer_id ?? (await customerFor(env, user.email));
    const made = await createCheckout(env, siteOrigin(env, url), priceId, customerId, user.id);
    const problem = priceProblem(made.price, period, sitePrice(plan.price, period));
    if (problem) {
      await cancelTransaction(env, made.transactionId);
      await setCheckout(env.DB, user.id, null).run();
      log('error', 'paddle price does not match the plan', { planId: plan.id, period, priceId, problem });
      const facts: NoticeFacts = { kind: 'billing_problem', problem: 'price_mismatch', plan: plan.name, billing: byPeriod(period), detail: `${priceId}: ${problem}` };
      notify(context, facts, null, `price-${plan.id}-${period}-${nowIso.slice(0, 10)}`);
      throw new HttpError(409, 'price_mismatch', `${plan.name} cannot be bought ${byPeriod(period)} right now. Try again later, or write to hello@bouncereel.com.`);
    }
    await setCheckout(env.DB, user.id, { txn: made.transactionId, priceId, at: nowIso, paidAt: null }).run();
    const redirect: BillingRedirect = { url: made.url };
    return json(redirect);
  } catch (err) {
    await putBack();
    throw err;
  }
}

/**
 * GET /api/billing/checkout/:txn: whether the checkout page should open a transaction, for a reader
 * signed in. One replaced by a newer checkout (or canceled) would show Paddle's bare "Page Not
 * Found", one paid in another tab Paddle's own error: the page says what happened instead. Only the
 * account's own transactions are read, by the signature the checkout gave them (Paddle copies it to
 * the subscription and every later transaction, its mails' card updates included); any other reads
 * `open`, and Paddle decides. Not signed in (a link in Paddle's mail), the page opens it as before.
 */
export async function checkoutState(context: RouteContext): Promise<Response> {
  const { env, params } = context;
  if (!paddleReady(env)) throw notConfigured();
  await throttle(context, 'look');
  const transaction = await getTransaction(env, params.txn!);
  const own = transaction.customer_id !== null && (await signedAccount(env.PADDLE_WEBHOOK_SECRET!, transaction.custom_data, transaction.customer_id)) === signedIn(context).id;
  const body: CheckoutState = { state: !own ? 'open' : transactionPaid(transaction.status) ? 'paid' : transaction.status === 'canceled' ? 'closed' : 'open' };
  return json(body);
}

/**
 * POST /api/billing/checkout/paid { txn }: the account's browser saw its checkout paid (Paddle.js's
 * checkout.completed, src/site/checkout.ts), before Paddle's webhook confirms the subscription. Every
 * page's payment dock then says the payment is going through. What the pages say only: nothing is
 * refused on it (checkout asks Paddle), so the browser's word is enough, for its own checkout.
 */
export async function checkoutPaid(context: RouteContext): Promise<Response> {
  const body = await readJsonObject(context.request);
  const txn = typeof body.txn === 'string' && /^txn_[a-z0-9]{26}$/.test(body.txn) ? body.txn : null;
  if (!txn) throw new HttpError(400, 'invalid_txn', 'txn must be a Paddle transaction id.');
  await markCheckoutPaid(context.env.DB, signedIn(context).id, txn, context.now.toISOString()).run();
  return json({ ok: true });
}

/**
 * POST /api/billing/checkout/cancel: the account's open checkout closed at Paddle and forgotten (the
 * payment dock's Cancel), so its tab or link can no longer be paid. One paid that moment is a 409
 * `payment_pending`; none open is a no-op.
 */
export async function cancelCheckout(context: RouteContext): Promise<Response> {
  const { env } = context;
  if (!paddleReady(env)) throw notConfigured();
  await throttle(context, 'checkout');
  const userId = signedIn(context).id;
  const txn = (await selectBilling(env.DB, userId))?.checkout_txn;
  if (!txn || txn === OPENING) return json({ ok: true });
  if ((await closeTransaction(env, txn)) === 'paid') {
    await markCheckoutPaid(env.DB, userId, txn, context.now.toISOString()).run();
    throw paymentPending();
  }
  await clearCheckout(env.DB, userId, txn).run();
  return json({ ok: true });
}

/**
 * Before an account is deleted (routes/account.ts, routes/admin.ts): its open checkout closed at
 * Paddle, so nobody pays for an account that is gone. A payment that went through and whose
 * subscription Paddle has in force, not yet confirmed here, refuses the deletion, as a subscription
 * Paddle charges does (chargedAgain); so does a checkout being made that moment.
 */
export async function settleCheckout(env: Env, userId: number, now: Date): Promise<void> {
  if (!paddleReady(env)) return;
  const row = await selectBilling(env.DB, userId);
  const txn = row?.checkout_txn;
  if (!txn) return;
  const going = () => new HttpError(409, 'payment_pending', 'A payment for this account is going through: once its plan is on, cancel the subscription, then delete the account.');
  if (txn === OPENING) {
    if (row.checkout_at && now.getTime() - Date.parse(row.checkout_at) < CHECKOUT_OPENING) throw going();
    return;
  }
  const open = await getTransaction(env, txn);
  if (transactionPaid(open.status)) {
    if (await paidAndInForce(env, open)) throw going();
  } else if (open.status === 'draft' || open.status === 'ready') {
    if ((await closeTransaction(env, txn)) === 'paid') throw going();
  }
}

/**
 * Paddle's credit on the account's customer, written to its subscription row for the account page.
 * After the change it follows, never in its way: Paddle not answering leaves the last amount and a
 * warning in the log.
 */
async function refreshCredit(env: Env, userId: number, customerId: string): Promise<void> {
  try {
    await setCredit(env.DB, userId, await creditBalance(env, customerId)).run();
  } catch (err) {
    log('warn', 'paddle credit not refreshed', { userId, error: err instanceof Error ? err.message : String(err) });
  }
}

/**
 * The account's Paddle subscription, if a switch can move it: in force, not set to end or pause
 * (kept first, so a switch never quietly undoes it), and billing another price than the one asked
 * for. The same plan by the other period is another price: a monthly Pro moves to a yearly Pro.
 */
async function switchable(
  context: RouteContext,
  plan: { name: string },
  period: PriceInterval,
  priceId: string,
): Promise<{ subscriptionId: string; customerId: string | null; interval: PriceInterval | null }> {
  const current = await selectBilling(context.env.DB, signedIn(context).id);
  const held = await paddleHold(context.env, current);
  if (!current?.provider_subscription_id || !held.inForce) throw new HttpError(409, 'no_subscription', 'There is no subscription to switch: choose a plan to start one.');
  if (held.change) throw ending(held);
  if (current.provider_price_id === priceId) throw new HttpError(409, 'same_plan', `You already pay for ${plan.name} ${byPeriod(period)}.`);
  const interval = current.provider_interval === 'month' || current.provider_interval === 'year' ? current.provider_interval : null;
  return { subscriptionId: current.provider_subscription_id, customerId: current.provider_customer_id, interval };
}

/** POST /api/billing/switch/preview { planId, period }: what moving the subscription to that plan costs, now and after. */
export async function switchPreview(context: RouteContext): Promise<Response> {
  if (!paddleReady(context.env)) throw notConfigured();
  await throttle(context, 'switch');
  const { plan, period, priceId } = await priceFor(context);
  const { subscriptionId, interval } = await switchable(context, plan, period, priceId);
  const quote = await previewSwitch(context.env, subscriptionId, priceId);
  const body: SwitchPreview = { planId: plan.id, plan: plan.name, period, ...quote, restarts: interval !== null && interval !== period };
  return json(body);
}

/**
 * POST /api/billing/switch { planId, period }: the subscription moved to that plan at Paddle. The
 * account's plan follows when Paddle's subscription.updated arrives (the webhook), as for every
 * change, so the account page waits for it (src/account.ts followPayment).
 */
export async function switchPlan(context: RouteContext): Promise<Response> {
  if (!paddleReady(context.env)) throw notConfigured();
  await throttle(context, 'switch');
  const { plan, period, priceId } = await priceFor(context);
  const { subscriptionId, customerId } = await switchable(context, plan, period, priceId);
  await applySwitch(context.env, subscriptionId, priceId);
  const userId = signedIn(context).id;
  log('info', 'paddle subscription switched', { userId, planId: plan.id, period });
  // A smaller plan leaves credit: on the account page at once, before Paddle's event refreshes it again.
  if (customerId) await refreshCredit(context.env, userId, customerId);
  return json({ planId: plan.id });
}

/**
 * POST /api/billing/keep: a cancellation (or a pause) set for the end of the period taken back, so
 * the subscription renews again. Paddle's portal cannot do it, only its API; without this, an
 * account that cancelled and changed its mind could neither switch nor buy until the period ended.
 * The account page waits for Paddle's subscription.updated, as after a switch.
 */
export async function keepPlan(context: RouteContext): Promise<Response> {
  const { env } = context;
  if (!paddleReady(env)) throw notConfigured();
  await throttle(context, 'switch');
  const userId = signedIn(context).id;
  const current = await selectBilling(env.DB, userId);
  const held = await paddleHold(env, current);
  if (!current?.provider_subscription_id || !held.inForce || !held.change) throw new HttpError(409, 'nothing_to_keep', 'Your plan is not set to end: there is nothing to keep.');
  await keepSubscription(env, current.provider_subscription_id);
  log('info', 'paddle subscription kept', { userId });
  return json({ ok: true });
}

/** POST /api/billing/portal: Paddle's page for the account's subscription (cancel, change the card, see the bills). */
export async function portal(context: RouteContext): Promise<Response> {
  const { env } = context;
  if (!paddleReady(env)) throw notConfigured();
  await throttle(context, 'portal');
  const user = signedIn(context);
  const current = await selectBilling(env.DB, user.id);
  if (!current?.provider_customer_id) throw new HttpError(404, 'no_subscription', 'There is no subscription to manage yet: pick a plan on the pricing page.');
  const body: BillingRedirect = { url: await portalUrl(env, current.provider_customer_id) };
  return json(body);
}

const SUBSCRIPTION_EVENT = /^subscription\.(created|activated|updated|canceled|past_due|paused|resumed|trialing)$/;
const ADJUSTMENT_EVENT = /^adjustment\.(created|updated)$/;

/**
 * POST /api/billing/webhook: Paddle's events. Outside the session check and the same-origin check
 * (router.ts): Paddle is neither signed in nor on this origin, and its signature is the only thing
 * it is trusted by. Each event is applied once (billing_events, in the same batch as its change)
 * and answered 200; what cannot be applied is logged and answered 200 too, so Paddle stops retrying
 * what retrying cannot fix. A call to Paddle that fails answers 502, and Paddle sends the event
 * again (up to 60 times over two days live).
 */
export async function webhook(context: RouteContext): Promise<Response> {
  const { env, request, now } = context;
  if (!paddleReady(env)) throw notConfigured();
  const raw = await readText(request);
  if (!(await signatureValid(env.PADDLE_WEBHOOK_SECRET!, request.headers.get('Paddle-Signature'), raw, now))) {
    throw new HttpError(400, 'invalid_signature', 'The signature does not match.');
  }
  const event = JSON.parse(raw) as PaddleEvent;
  if (await billingEventSeen(env.DB, event.event_id)) return json({ ok: true });
  if (ADJUSTMENT_EVENT.test(event.event_type)) return adjustmentEvent(context, event);
  if (SUBSCRIPTION_EVENT.test(event.event_type)) return subscriptionEvent(context, event);
  await recordBillingEvent(env.DB, event.event_id, event.event_type, now.toISOString()).run();
  return json({ ok: true });
}

/**
 * Whether a full refund ends the plan (the owner's rule, §11): only when it pays back the payment
 * for the period in force, from its start (the first payment, the renewal that began it, a move to
 * the year). Refunding a prorated charge for moving up, or a month gone by, leaves the plan.
 */
async function refundEndsPlan(env: Env, adjustment: PaddleAdjustment): Promise<boolean> {
  const [transaction, sub] = await Promise.all([getTransaction(env, adjustment.transaction_id), getSubscription(env, adjustment.subscription_id!)]);
  return paidPeriodInForce(transaction, sub);
}

/**
 * A refund or a chargeback (adjustment.created, or .updated when Paddle approves a refund that
 * waited): once approved, a chargeback, or a full refund of the period's payment, cancels the
 * subscription at Paddle now (Paddle never does on a refund), and Paddle's subscription.canceled
 * then ends the plan here. Paddle refusing to cancel for any reason but "already canceled" (a
 * renewal minutes away locks it) is a 502, so the event comes again until it goes through. The
 * superadmins hear of every approved refund, chargeback and reversal, keyed by the adjustment.
 */
async function adjustmentEvent(context: RouteContext, event: PaddleEvent): Promise<Response> {
  const { env, now } = context;
  const adjustment = event.data as PaddleAdjustment;
  const approved = adjustment.status === 'approved';
  const subscriptionId = adjustment.subscription_id;
  let ends = false;
  if (approved && subscriptionId) {
    ends = adjustment.action === 'chargeback' || (adjustment.action === 'refund' && adjustment.type === 'full' && (await refundEndsPlan(env, adjustment)));
    if (ends) {
      const canceled = await cancelNow(env, subscriptionId);
      log('info', 'paddle subscription ended by a refund', { adjustment: adjustment.id, action: adjustment.action, subscription: subscriptionId, canceled });
    }
  }
  await recordBillingEvent(env.DB, event.event_id, event.event_type, now.toISOString()).run();
  const told = { refund: adjustment.type === 'full' ? 'Full refund' : 'Partial refund', chargeback: 'Chargeback', chargeback_reverse: 'Chargeback reversed' } as const;
  const what = approved && adjustment.action in told ? told[adjustment.action as keyof typeof told] : null;
  if (what) {
    // The account the subscription is on; a subscription no longer on one (a second one, refunded) by its customer.
    const owner = (subscriptionId ? await selectUserByProviderSubscription(env.DB, subscriptionId) : null) ?? (await selectUserByProviderCustomer(env.DB, adjustment.customer_id));
    const row = owner ? await selectBilling(env.DB, owner) : null;
    const planName = row && row.provider_subscription_id === subscriptionId ? ((await selectPlan(env.DB, row.plan_id))?.name ?? null) : null;
    const amount = adjustment.totals ? money(Number(adjustment.totals.total), adjustment.totals.currency_code) : null;
    notify(context, { kind: 'refund', what, amount, plan: planName, ended: ends }, owner, `refund-${adjustment.id}-${adjustment.action}-${adjustment.status}`);
  }
  return json({ ok: true });
}

/**
 * A subscription's event: the account's subscription row written as Paddle says it is, its plan
 * side and its provider side (Paddle's status, scheduled change, price, next charge), with a
 * change_log line in the same batch.
 *
 * Which account: the one that has the subscription's id, else the one its custom data names, only
 * as the Worker signed it at checkout (paddle.ts accountData; a bare account_id can be anyone's).
 * An event older than the last applied for the same subscription is skipped (Paddle may deliver out
 * of order; times compared in paddle.ts eventTime's form). A subscription that is not the
 * account's own never replaces one Paddle still has in force: in force itself, it is a second one
 * (two checkouts paid at once) and is canceled (duplicate); over, it is let be. A price no plan
 * has keeps the account's plan for its own subscription (cancelling, pausing still apply) and gives
 * nothing to a new one. A subscription Paddle charges for an account that is gone is canceled.
 * Each problem a person must put right in Paddle is mailed to the superadmins (billing_problem).
 */
async function subscriptionEvent(context: RouteContext, event: PaddleEvent): Promise<Response> {
  const { env, now } = context;
  const nowIso = now.toISOString();
  const sub = event.data as PaddleSubscription;
  const state = providerState(sub);
  const at = eventTime(event.occurred_at) ?? eventTime(nowIso)!;
  const price = sub.items[0]?.price;
  const plan = price ? await selectPlanByPaddlePrice(env.DB, price.id) : null;
  const billing = billingLine(price);
  const skip = async (reason: string) => {
    log('warn', 'paddle event not applied', { reason, eventId: event.event_id, type: event.event_type, subscription: sub.id });
    await recordBillingEvent(env.DB, event.event_id, event.event_type, nowIso).run();
    return json({ ok: true });
  };

  const userId = (await selectUserByProviderSubscription(env.DB, sub.id)) ?? (await signedAccount(env.PADDLE_WEBHOOK_SECRET!, sub.custom_data, sub.customer_id));
  if (!userId) {
    // Not opened by this site's checkout (made in Paddle's dashboard), or signed under a webhook
    // secret replaced since: Paddle charges it and no account gets it, so a person must look.
    if (renews(state)) notify(context, { kind: 'billing_problem', problem: 'unplaced', plan: plan?.name ?? null, billing, detail: `${sub.id}, customer ${sub.customer_id}` }, null, `unplaced-${sub.id}`);
    return skip(sub.custom_data?.account_id !== undefined ? 'account not signed by this site' : 'no account');
  }
  const current = await selectBilling(env.DB, userId);
  if (!current) {
    // The account was deleted. One Paddle would charge again was paid after (a checkout left open
    // while the account went): it stops here, and its payment is a person's to refund.
    if (renews(state)) {
      await cancelNow(env, sub.id);
      notify(context, { kind: 'billing_problem', problem: 'no_account', plan: plan?.name ?? null, billing, detail: sub.id }, null, `no-account-${sub.id}`);
    }
    return skip('no account');
  }
  const own = current.provider_subscription_id === sub.id;
  if (own && current.provider_event_at && at < current.provider_event_at) return skip('older than the last change');
  if (!own && current.provider_subscription_id) {
    const held = await paddleHold(env, current);
    if (held.inForce && inForce(state.status)) return duplicate(context, event, sub, userId, plan);
    if (held.inForce || !inForce(state.status)) return skip('another subscription is the account’s');
  }
  const planId = plan?.id ?? (own ? current.plan_id : null);
  if (planId === null) {
    if (inForce(state.status)) notify(context, { kind: 'billing_problem', problem: 'no_plan', plan: null, billing, detail: price?.id ?? null }, userId, `no-plan-${sub.id}`);
    return skip('no plan has this price');
  }
  if (!plan) log('warn', 'paddle price on no plan: the account keeps its plan', { eventId: event.event_id, subscription: sub.id, price: price?.id });
  const planName = plan?.name ?? (await selectPlan(env.DB, planId))?.name ?? 'its plan';
  const standsAs = standing(sub, at);
  const next = { planId, status: standsAs.status, endsAt: standsAs.endsAt ? (eventTime(standsAs.endsAt) ?? standsAs.endsAt) : null, customerId: sub.customer_id, subscriptionId: sub.id };
  try {
    await env.DB.batch([
      recordBillingEvent(env.DB, event.event_id, event.event_type, nowIso),
      setProviderSubscription(env.DB, userId, next, state, at, nowIso),
      logChange(env.DB, {
        at: nowIso,
        actorId: null,
        subject: 'subscription',
        userId,
        planId,
        action: `paddle ${event.event_type.slice('subscription.'.length).replace('_', ' ')}`,
        before: { planId: current.plan_id, status: current.status, endsAt: current.ends_at, source: current.source, paddle: current.provider_status, period: current.provider_interval },
        after: { planId, plan: planName, status: next.status, endsAt: next.endsAt, source: 'paddle', paddle: state.status, period: state.interval },
      }),
    ]);
  } catch (err) {
    // The same event delivered twice at once: the other delivery's batch took the id first.
    if (await billingEventSeen(env.DB, event.event_id)) return json({ ok: true });
    throw err;
  }
  // What the superadmins hear of: a subscription that lands on the account and is in force (whichever
  // of Paddle's created and activated comes first; the other finds it there), a move to another plan
  // or period, and a cancellation, at the end of the period or at once.
  let notice: NoticeFacts | null = null;
  const before = current.provider_subscription_id ? renews({ status: current.provider_status, change: current.provider_change }) : false;
  if (!own && inForce(state.status)) notice = { kind: 'new_subscription', plan: planName, billing };
  else if (own && inForce(state.status) && (current.plan_id !== planId || (current.provider_price_id !== null && price !== undefined && current.provider_price_id !== price.id))) {
    const from = current.plan_id === planId ? `${planName}, ${byPeriod(current.provider_interval)}` : ((await selectPlan(env.DB, current.plan_id))?.name ?? 'Another plan');
    const to = current.plan_id === planId ? `${planName}, ${byPeriod(state.interval)}` : planName;
    notice = { kind: 'plan_switch', from, to, billing };
  } else if (own && before && (state.change === 'cancel' || state.status === 'canceled')) notice = { kind: 'cancellation', plan: planName, endsAt: next.endsAt };
  if (notice) notify(context, notice, userId, `${notice.kind}-${event.event_id}`);
  // A switch leaves credit and a renewal spends it: what is left, for the account page, after the
  // answer; then the account's open pages hear it (the payment dock, the plan card), not polling.
  context.ctx.waitUntil(refreshCredit(env, userId, sub.customer_id).then(() => deliver(env, context.ctx, [userId], { type: 'billing' })));
  return json({ ok: true });
}

/**
 * A second subscription on an account whose first Paddle still has in force. The checkout lock keeps
 * the site from selling one (checkout above); this catches any that comes anyway (made in Paddle's
 * dashboard, a race the lock cannot see). The account keeps the first; the second is canceled at
 * Paddle now, so it charges no more (a refusal other than "already canceled" is a 502 and the event
 * comes again), the superadmins are asked to refund its payment, and the account is told.
 */
async function duplicate(context: RouteContext, event: PaddleEvent, sub: PaddleSubscription, userId: number, plan: { id: number; name: string } | null): Promise<Response> {
  const { env, now } = context;
  const nowIso = now.toISOString();
  await cancelNow(env, sub.id);
  try {
    await env.DB.batch([
      recordBillingEvent(env.DB, event.event_id, event.event_type, nowIso),
      logChange(env.DB, {
        at: nowIso,
        actorId: null,
        subject: 'subscription',
        userId,
        planId: plan?.id ?? null,
        action: 'paddle duplicate canceled',
        after: { subscription: sub.id, plan: plan?.name ?? null },
      }),
    ]);
  } catch (err) {
    if (await billingEventSeen(env.DB, event.event_id)) return json({ ok: true });
    throw err;
  }
  log('warn', 'paddle second subscription canceled', { userId, subscription: sub.id });
  notify(context, { kind: 'billing_problem', problem: 'duplicate', plan: plan?.name ?? null, billing: billingLine(sub.items[0]?.price), detail: sub.id }, userId, `duplicate-${sub.id}`);
  const second = plan ? ` (${plan.name})` : '';
  const notice = await insertNotice(
    env.DB,
    userId,
    null,
    {
      kind: 'plan',
      figure: plan?.name ?? null,
      title: 'You paid for a second subscription',
      body: `You keep the plan you had; the second subscription${second} is canceled, so it will not charge again, and its payment is refunded to you.`,
      key: `duplicate:${sub.id}`,
    },
    nowIso,
  );
  if (notice) deliver(env, context.ctx, [userId], { type: 'notice', notice, unread: await countUnread(env.DB, userId) });
  return json({ ok: true });
}
