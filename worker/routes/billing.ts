import { PRICE_INTERVALS, type BillingRedirect, type PaddleClient, type PriceInterval, type SwitchPreview } from '../../shared/api.ts';
import { throttleCount, throttleHit } from '../auth/store.ts';
import { HttpError, json, readJsonObject, readText } from '../lib/http.ts';
import { log } from '../lib/log.ts';
import { billingLine, money, notify } from '../mail/notices.ts';
import type { NoticeFacts } from '../mail/templates.ts';
import { applySwitch, cancelNow, checkoutUrl, creditBalance, customerFor, endsSubscription, paddleClient, paddleReady, portalUrl, previewSwitch, signatureValid, signedAccount, standing, type PaddleAdjustment, type PaddleEvent, type PaddleSubscription } from '../paddle.ts';
import {
  billingEventSeen,
  logChange,
  recordBillingEvent,
  selectBilling,
  selectPlan,
  selectPlanByPaddlePrice,
  selectUserByProviderSubscription,
  setCredit,
  setProviderSubscription,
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
const BILLING_PER_HOUR = { checkout: 10, switch: 30, portal: 20 } as const;

async function throttle(context: RouteContext, kind: keyof typeof BILLING_PER_HOUR): Promise<void> {
  const { env, now } = context;
  const key = `${kind}:user:${signedIn(context).id}`;
  const windowStart = new Date(now.getTime() - BILLING_WINDOW).toISOString();
  if ((await throttleCount(env.DB, [key], windowStart)) >= BILLING_PER_HOUR[kind]) {
    throw new HttpError(429, 'too_many_attempts', 'Too many payment requests from this account. Try again in an hour.', { 'Retry-After': '3600' });
  }
  await throttleHit(env.DB, key, now.toISOString(), windowStart).run();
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
  if (!plan || !priceId) throw new HttpError(400, 'plan_not_for_sale', `That plan cannot be bought ${period === 'year' ? 'by the year' : 'by the month'} yet.`);
  return { plan, period, priceId };
}

/**
 * POST /api/billing/checkout { planId, period }: the site's checkout page for that plan, by the
 * month or by the year, for the signed-in account. An account already paying through Paddle changes its
 * plan or cancels in the portal instead, so two subscriptions never charge one account.
 */
export async function checkout(context: RouteContext): Promise<Response> {
  const { env, url, now } = context;
  if (!paddleReady(env)) throw notConfigured();
  await throttle(context, 'checkout');
  const user = signedIn(context);
  const { priceId } = await priceFor(context);
  const current = await selectBilling(env.DB, user.id);
  const paying = current?.source === 'paddle' && current.provider_subscription_id && (current.status === 'active' || (current.ends_at !== null && current.ends_at > now.toISOString()));
  if (paying) throw new HttpError(409, 'subscription_exists', 'You already have a subscription: switch plans from the pricing page, or cancel it in Manage billing.');
  const customerId = current?.provider_customer_id ?? (await customerFor(env, user.email));
  const redirect: BillingRedirect = { url: await checkoutUrl(env, siteOrigin(env, url), priceId, customerId, user.id) };
  return json(redirect);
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
 * The account's Paddle subscription, if a switch can move it: in force and renewing (one that ends
 * is resumed in Manage billing first, so a switch never quietly undoes a cancellation), on another
 * plan than the one asked for.
 */
async function switchable(context: RouteContext, planId: number): Promise<{ subscriptionId: string; customerId: string | null }> {
  const user = signedIn(context);
  const current = await selectBilling(context.env.DB, user.id);
  if (current?.source !== 'paddle' || !current.provider_subscription_id || current.status !== 'active') {
    throw new HttpError(409, 'no_subscription', 'There is no subscription to switch: choose a plan to start one.');
  }
  if (current.ends_at !== null) throw new HttpError(409, 'subscription_ending', 'Your subscription is set to end: resume it in Manage billing, then switch.');
  if (current.plan_id === planId) throw new HttpError(409, 'same_plan', 'You are already on that plan.');
  return { subscriptionId: current.provider_subscription_id, customerId: current.provider_customer_id };
}

/** POST /api/billing/switch/preview { planId, period }: what moving the subscription to that plan costs, now and after. */
export async function switchPreview(context: RouteContext): Promise<Response> {
  if (!paddleReady(context.env)) throw notConfigured();
  await throttle(context, 'switch');
  const { plan, period, priceId } = await priceFor(context);
  const { subscriptionId } = await switchable(context, plan.id);
  const quote = await previewSwitch(context.env, subscriptionId, priceId);
  const body: SwitchPreview = { planId: plan.id, plan: plan.name, period, ...quote };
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
  const { plan, priceId } = await priceFor(context);
  const { subscriptionId, customerId } = await switchable(context, plan.id);
  await applySwitch(context.env, subscriptionId, priceId);
  const userId = signedIn(context).id;
  log('info', 'paddle subscription switched', { userId, planId: plan.id });
  // A smaller plan leaves credit: on the account page at once, before Paddle's event refreshes it again.
  if (customerId) await refreshCredit(context.env, userId, customerId);
  return json({ planId: plan.id });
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
 * it is trusted by. A subscription's event writes the account's subscription as Paddle says it is,
 * once (billing_events) and in order (an event older than the row's last change is skipped), with
 * a change_log line in the same batch. Anything that cannot be applied (no account, an account the
 * Worker did not sign, a price no plan has) is logged and answered 200, so Paddle stops retrying
 * what retrying cannot fix.
 */
export async function webhook(context: RouteContext): Promise<Response> {
  const { env, request, now } = context;
  if (!paddleReady(env)) throw notConfigured();
  const raw = await readText(request);
  if (!(await signatureValid(env.PADDLE_WEBHOOK_SECRET!, request.headers.get('Paddle-Signature'), raw, now))) {
    throw new HttpError(400, 'invalid_signature', 'The signature does not match.');
  }
  const event = JSON.parse(raw) as PaddleEvent;
  const nowIso = now.toISOString();
  if (await billingEventSeen(env.DB, event.event_id)) return json({ ok: true });
  // A full refund or a chargeback ends the subscription it paid back, at Paddle; Paddle's
  // subscription.canceled then ends the plan here. Paddle refusing (already canceled) is logged and
  // let be; Paddle not answering is a 502, and Paddle sends the event again.
  if (ADJUSTMENT_EVENT.test(event.event_type)) {
    const adjustment = event.data as PaddleAdjustment;
    if (endsSubscription(adjustment)) {
      try {
        await cancelNow(env, adjustment.subscription_id!);
        log('info', 'paddle subscription cancelled after a refund', { adjustment: adjustment.id, action: adjustment.action, subscription: adjustment.subscription_id });
      } catch (err) {
        if (!(err instanceof HttpError) || err.code !== 'billing_refused') throw err;
        log('warn', 'paddle subscription not cancelled after a refund', { adjustment: adjustment.id, subscription: adjustment.subscription_id, reason: err.message });
      }
    }
    await recordBillingEvent(env.DB, event.event_id, event.event_type, nowIso).run();
    // Money paid back, once it is (approved): the superadmins hear of it, a partial refund too.
    if (adjustment.status === 'approved' && (adjustment.action === 'refund' || adjustment.action === 'chargeback')) {
      const owner = adjustment.subscription_id ? await selectUserByProviderSubscription(env.DB, adjustment.subscription_id) : null;
      const row = owner ? await selectBilling(env.DB, owner) : null;
      const planName = row ? ((await selectPlan(env.DB, row.plan_id))?.name ?? null) : null;
      const what = adjustment.action === 'chargeback' ? 'Chargeback' : adjustment.type === 'full' ? 'Full refund' : 'Partial refund';
      const amount = adjustment.totals ? money(Number(adjustment.totals.total), adjustment.totals.currency_code) : null;
      notify(context, { kind: 'refund', what, amount, plan: planName }, owner, `refund-${event.event_id}`);
    }
    return json({ ok: true });
  }
  if (!SUBSCRIPTION_EVENT.test(event.event_type)) {
    await recordBillingEvent(env.DB, event.event_id, event.event_type, nowIso).run();
    return json({ ok: true });
  }
  const sub = event.data as PaddleSubscription;
  // The account the subscription already belongs to; a new one's from its custom data, only as the
  // Worker signed it at checkout (paddle.ts accountData): a bare account_id can be anyone's.
  const userId = (await selectUserByProviderSubscription(env.DB, sub.id)) ?? (await signedAccount(env.PADDLE_WEBHOOK_SECRET!, sub.custom_data, sub.customer_id));
  const priceId = sub.items[0]?.price.id;
  const plan = priceId ? await selectPlanByPaddlePrice(env.DB, priceId) : null;
  const current = userId ? await selectBilling(env.DB, userId) : null;
  const skip = (reason: string) => {
    log('warn', 'paddle event not applied', { reason, eventId: event.event_id, type: event.event_type, subscription: sub.id });
    return recordBillingEvent(env.DB, event.event_id, event.event_type, nowIso).run().then(() => json({ ok: true }));
  };
  if (!userId) return skip(sub.custom_data?.account_id !== undefined ? 'account not signed by this site' : 'no account');
  if (!current) return skip('no account');
  if (!plan) return skip('no plan has this price');
  // Out of order: a newer event for this subscription has already been applied.
  if (current.source === 'paddle' && current.provider_subscription_id === sub.id && current.updated_at > event.occurred_at) return skip('older than the last change');
  const next = { planId: plan.id, ...standing(sub, event.occurred_at), customerId: sub.customer_id, subscriptionId: sub.id };
  try {
    await env.DB.batch([
      recordBillingEvent(env.DB, event.event_id, event.event_type, nowIso),
      setProviderSubscription(env.DB, userId, next, event.occurred_at),
      logChange(env.DB, {
        at: nowIso,
        actorId: null,
        subject: 'subscription',
        userId,
        planId: plan.id,
        action: `paddle ${event.event_type.slice('subscription.'.length).replace('_', ' ')}`,
        before: { planId: current.plan_id, status: current.status, endsAt: current.ends_at, source: current.source },
        after: { planId: plan.id, plan: plan.name, status: next.status, endsAt: next.endsAt, source: 'paddle' },
      }),
    ]);
  } catch (err) {
    // The same event delivered twice at once: the other delivery's batch took the id first.
    if (await billingEventSeen(env.DB, event.event_id)) return json({ ok: true });
    throw err;
  }
  // What the superadmins hear of: a subscription that lands on the account for the first time and
  // is in force (whichever of Paddle's created and activated comes first; the other finds it
  // there), a move to another plan, and a cancellation, scheduled or at once.
  const fresh = current.provider_subscription_id !== sub.id;
  const billing = billingLine(sub.items[0]?.price);
  let notice: NoticeFacts | null = null;
  if (fresh && next.status === 'active') notice = { kind: 'new_subscription', plan: plan.name, billing };
  else if (!fresh && next.status === 'active' && current.plan_id !== plan.id) {
    notice = { kind: 'plan_switch', from: (await selectPlan(env.DB, current.plan_id))?.name ?? 'Another plan', to: plan.name, billing };
  } else if (!fresh && current.status === 'active' && next.status === 'canceled') notice = { kind: 'cancellation', plan: plan.name, endsAt: next.endsAt };
  if (notice) notify(context, notice, userId, `${notice.kind}-${event.event_id}`);
  // A switch leaves credit and a renewal spends it: what is left, for the account page.
  await refreshCredit(env, userId, sub.customer_id);
  return json({ ok: true });
}
