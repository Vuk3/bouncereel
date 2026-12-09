import { PRICE_INTERVALS, type PaddlePrices, type PaddleStatus, type Price, type PriceInterval } from '../shared/api.ts';
import { HttpError } from './lib/http.ts';
import { log } from './lib/log.ts';
import { money } from './mail/notices.ts';

// Paddle, the payment provider and merchant of record (docs/accounts-and-billing.md §11): it sells
// the plans in its own name, charges, and collects and pays the tax of every buyer's country. Its
// API over fetch and its webhook signature with WebCrypto: no SDK, the Worker has no dependencies.
//
// Four settings, and billing is off until all four are set (fail closed):
//   PADDLE_ENVIRONMENT    'sandbox' (Paddle's test environment, test cards) or 'live'     wrangler.jsonc, .env
//   PADDLE_CLIENT_TOKEN   the client-side token Paddle.js opens the checkout with: public by design,
//                         test_… in the sandbox, live_… live (Authentication → Client-side tokens) wrangler.jsonc, .env
//   PADDLE_API_KEY        a server API key (pdl_live_apikey_… or pdl_sdbx_apikey_…)        a Worker secret, .env
//   PADDLE_WEBHOOK_SECRET the notification destination's secret (pdl_ntfset_…)            a Worker secret, .env

export function paddleReady(env: Env): boolean {
  return Boolean(apiKey(env) && env.PADDLE_WEBHOOK_SECRET && clientToken(env));
}

/**
 * The client-side token, only if it belongs to the environment: Paddle's sandbox tokens start
 * test_, live ones live_, and one from the other side would open a checkout that cannot find the
 * transaction. A mix-up turns billing off rather than half on.
 */
function clientToken(env: Env): string | null {
  const token = env.PADDLE_CLIENT_TOKEN?.trim() ?? '';
  if (env.PADDLE_ENVIRONMENT === 'sandbox') return token.startsWith('test_') ? token : null;
  if (env.PADDLE_ENVIRONMENT === 'live') return token.startsWith('live_') ? token : null;
  return null;
}

/**
 * The server API key, unless it plainly belongs to the other environment (pdl_sdbx_ live, pdl_live_
 * in the sandbox): Paddle would refuse every call, and the pages would say payments are not
 * answering. A key without either prefix (Paddle's older format) is let through.
 */
function apiKey(env: Env): string | null {
  const key = env.PADDLE_API_KEY?.trim() ?? '';
  if (!key) return null;
  if (env.PADDLE_ENVIRONMENT === 'live' && key.startsWith('pdl_sdbx_')) return null;
  if (env.PADDLE_ENVIRONMENT === 'sandbox' && key.startsWith('pdl_live_')) return null;
  return key;
}

/** What the checkout page hands Paddle.js (GET /api/billing/client); null while billing is off. */
export function paddleClient(env: Env): { environment: 'sandbox' | 'live'; token: string } | null {
  const token = paddleReady(env) ? clientToken(env) : null;
  return token ? { environment: env.PADDLE_ENVIRONMENT as 'sandbox' | 'live', token } : null;
}

function apiBase(env: Env): string {
  return env.PADDLE_ENVIRONMENT === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com';
}

/** Paddle saying no to this request (a 4xx with its reason): `message` is what the page shows, `paddleCode` Paddle's own code. */
export class PaddleRefusal extends HttpError {
  readonly paddleCode: string;

  constructor(paddleCode: string, detail: string) {
    super(409, 'billing_refused', `Paddle could not make this change${detail ? `: ${detail.replace(/\.$/, '')}` : ''}.`);
    this.paddleCode = paddleCode;
  }
}

function unavailable(): HttpError {
  return new HttpError(502, 'billing_unavailable', 'Payments are not answering right now. Try again in a minute.');
}

/**
 * One call to Paddle's API. Anything but a 2xx is logged (without the key) and answered as payments
 * being unavailable; with `refusal`, a 4xx (Paddle saying no: a past-due subscription, a declined
 * card, a renewal minutes away) is a PaddleRefusal with Paddle's own reason, which the page shows.
 * 401 and 403 (the key) and 429 (too many calls) are about the site, not the request: unavailable.
 */
async function call<T>(env: Env, method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown, refusal = false): Promise<T> {
  const response = await fetch(apiBase(env) + path, {
    method,
    headers: { Authorization: `Bearer ${apiKey(env)}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    log('error', 'paddle request failed', { path: path.split('?')[0], method, status: response.status, body: text.slice(0, 400) });
    if (refusal && response.status >= 400 && response.status < 500 && ![401, 403, 429].includes(response.status)) {
      let error: { code?: string; detail?: string } = {};
      try {
        error = (JSON.parse(text) as { error?: typeof error }).error ?? {};
      } catch {
        // Not JSON: the plain refusal below.
      }
      throw new PaddleRefusal(String(error.code ?? ''), String(error.detail ?? ''));
    }
    throw unavailable();
  }
  return (JSON.parse(text) as { data: T }).data;
}

/** The account's customer at Paddle: the one with its address, else a new one. */
export async function customerFor(env: Env, email: string): Promise<string> {
  const found = await call<{ id: string }[]>(env, 'GET', `/customers?email=${encodeURIComponent(email)}`);
  if (found[0]) return found[0].id;
  return (await call<{ id: string }>(env, 'POST', '/customers', { email })).id;
}

/**
 * A checkout for one price: a transaction made here carries the account's id, signed (custom_data,
 * accountData below, which Paddle copies onto the subscription it creates and every event of it),
 * and the site's /checkout page opens it in Paddle.js's overlay (src/site/checkout.ts). `?_ptxn=` is
 * the form Paddle itself uses for the links in its mails, which go to the default payment link, the
 * same page. Answers the transaction's price as well, which the caller checks against the plan's
 * before handing the address out (a price changed at Paddle and not on the site).
 */
export async function createCheckout(
  env: Env,
  origin: string,
  priceId: string,
  customerId: string,
  accountId: number,
): Promise<{ url: string; transactionId: string; price: PaddlePrice | undefined }> {
  const transaction = await call<{ id: string; items: { price: PaddlePrice }[] }>(env, 'POST', '/transactions', {
    items: [{ price_id: priceId, quantity: 1 }],
    customer_id: customerId,
    custom_data: await accountData(env.PADDLE_WEBHOOK_SECRET!, accountId, customerId),
  });
  return { url: checkoutPage(origin, transaction.id), transactionId: transaction.id, price: transaction.items[0]?.price };
}

/** The site's checkout page for a transaction (src/site/checkout.ts), in the form Paddle's own links use. */
export function checkoutPage(origin: string, transactionId: string): string {
  return `${origin}/checkout?_ptxn=${encodeURIComponent(transactionId)}`;
}

/** A checkout's transaction that must not be paid (its price did not match the plan's): canceled, or logged if Paddle will not. */
export async function cancelTransaction(env: Env, transactionId: string): Promise<void> {
  try {
    await call<unknown>(env, 'PATCH', `/transactions/${encodeURIComponent(transactionId)}`, { status: 'canceled' });
  } catch {
    log('warn', 'paddle transaction not canceled', { transactionId });
  }
}

/** A transaction's statuses once it is paid (`billed` is an invoice's, issued): it cannot be canceled, and its subscription exists. */
export function transactionPaid(status: string): boolean {
  return status === 'paid' || status === 'completed' || status === 'billed';
}

/**
 * The account's open checkout closed, so it can never be paid (routes/billing.ts: another plan
 * chosen, an old one replaced, the account deleted). Paddle refusing means it moved meanwhile: asked
 * again, `paid` if the payment went through in that moment (then the caller must not open another),
 * `closed` if it is canceled or was never payable. Anything else is a 502.
 */
export async function closeTransaction(env: Env, transactionId: string): Promise<'closed' | 'paid'> {
  try {
    await call<unknown>(env, 'PATCH', `/transactions/${encodeURIComponent(transactionId)}`, { status: 'canceled' }, true);
    return 'closed';
  } catch (err) {
    if (!(err instanceof PaddleRefusal)) throw err;
    return transactionPaid((await getTransaction(env, transactionId)).status) ? 'paid' : 'closed';
  }
}

/**
 * A subscription moved to another price: the whole items list is replaced (Paddle removes what is
 * left out), billed at once for the difference (`prorated_immediately`: a bigger plan charges what
 * the rest of the period costs more; a smaller one leaves the unused part as credit on the
 * customer's next bills). Paddle cannot schedule a price for the next period, so the change is
 * always now. Between the month and the year, Paddle starts a new period that day and charges the
 * new period less what is left of the old one (or credits the difference). If the charge fails,
 * nothing changes (`prevent_change`). Its event (subscription.updated) then moves the account's
 * plan, as for any other change.
 */
function switchBody(priceId: string) {
  return { items: [{ price_id: priceId, quantity: 1 }], proration_billing_mode: 'prorated_immediately', on_payment_failure: 'prevent_change' };
}

/** What a switch would cost, from Paddle's preview: charged or credited now, then each period, and when that is next billed. */
export interface SwitchQuote {
  now: { action: 'charge' | 'credit'; amount: number; currency: string } | null;
  recurring: { amount: number; currency: string } | null;
  nextBilledAt: string | null;
}

interface PreviewData {
  currency_code?: string;
  next_billed_at?: string | null;
  update_summary?: { result?: { action?: string; amount?: string; currency_code?: string } } | null;
  recurring_transaction_details?: { totals?: { grand_total?: string } } | null;
}

export async function previewSwitch(env: Env, subscriptionId: string, priceId: string): Promise<SwitchQuote> {
  const data = await call<PreviewData>(env, 'PATCH', `/subscriptions/${encodeURIComponent(subscriptionId)}/preview`, switchBody(priceId), true);
  const result = data.update_summary?.result;
  const currency = data.currency_code ?? result?.currency_code ?? 'USD';
  const recurring = data.recurring_transaction_details?.totals?.grand_total;
  return {
    now: result?.amount !== undefined && (result.action === 'charge' || result.action === 'credit') ? { action: result.action, amount: Number(result.amount), currency: result.currency_code ?? currency } : null,
    recurring: recurring !== undefined ? { amount: Number(recurring), currency } : null,
    nextBilledAt: data.next_billed_at ?? null,
  };
}

export async function applySwitch(env: Env, subscriptionId: string, priceId: string): Promise<void> {
  await call<unknown>(env, 'PATCH', `/subscriptions/${encodeURIComponent(subscriptionId)}`, switchBody(priceId), true);
}

/**
 * A cancellation or pause set for the end of the period, taken back (Keep my plan): Paddle's portal
 * cannot, only its API (`scheduled_change: null`). Refused within 30 minutes of the change.
 */
export async function keepSubscription(env: Env, subscriptionId: string): Promise<void> {
  await call<unknown>(env, 'PATCH', `/subscriptions/${encodeURIComponent(subscriptionId)}`, { scheduled_change: null }, true);
}

/**
 * The customer's credit at Paddle that its next payments can use (GET /customers/{id}/credit-balances:
 * one balance per currency, amounts as strings in the minor unit); null for none.
 */
export async function creditBalance(env: Env, customerId: string): Promise<{ amount: number; currency: string } | null> {
  const balances = await call<{ currency_code: string; balance: { available: string } }[]>(env, 'GET', `/customers/${encodeURIComponent(customerId)}/credit-balances`);
  const found = balances.find((b) => Number(b.balance.available) > 0);
  return found ? { amount: Number(found.balance.available), currency: found.currency_code } : null;
}

/**
 * A subscription ended now: a refund or a chargeback paid it back, it is a second one on the account,
 * or its account is gone. Paddle's subscription.canceled follows. Answers false when Paddle had
 * canceled it already. Any other refusal (a renewal under 30 minutes away locks the subscription)
 * is thrown as payments unavailable, so the webhook that asked answers 502 and Paddle sends its
 * event again, until the cancellation goes through: never recorded as done while Paddle still
 * charges.
 */
export async function cancelNow(env: Env, subscriptionId: string): Promise<boolean> {
  try {
    await call<unknown>(env, 'POST', `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, { effective_from: 'immediately' }, true);
    return true;
  } catch (err) {
    if (err instanceof PaddleRefusal && err.paddleCode === 'subscription_is_canceled_action_invalid') return false;
    if (err instanceof PaddleRefusal) {
      log('warn', 'paddle subscription not canceled yet', { subscription: subscriptionId, code: err.paddleCode });
      throw unavailable();
    }
    throw err;
  }
}

/** Paddle's page where the customer cancels or changes the card; a session is temporary, never kept. */
export async function portalUrl(env: Env, customerId: string): Promise<string> {
  const session = await call<{ urls: { general: { overview: string } } }>(env, 'POST', `/customers/${encodeURIComponent(customerId)}/portal-sessions`);
  return session.urls.general.overview;
}

/** A subscription as Paddle has it now (where the site's copy is only a guess, or a refund asks which period it paid). */
export async function getSubscription(env: Env, subscriptionId: string): Promise<PaddleSubscription> {
  return call<PaddleSubscription>(env, 'GET', `/subscriptions/${encodeURIComponent(subscriptionId)}`);
}

export async function getTransaction(env: Env, transactionId: string): Promise<PaddleTransaction> {
  return call<PaddleTransaction>(env, 'GET', `/transactions/${encodeURIComponent(transactionId)}`);
}

// ── Prices: what Paddle bills against what the site shows ────────────────

/** A plan's price at Paddle, as a transaction or a subscription carries it. */
export interface PaddlePrice {
  id: string;
  unit_price?: { amount: string; currency_code: string };
  billing_cycle?: { interval: string; frequency: number } | null;
}

/** What the site shows a plan costs by the month or by the year; null when it shows no such price. */
export function sitePrice(price: Price | null, period: PriceInterval): { amount: number; currency: string } | null {
  if (!price || price.amount === 0) return null;
  if (period === 'month') return price.interval === 'month' ? { amount: price.amount, currency: price.currency } : null;
  if (price.interval === 'year') return { amount: price.amount, currency: price.currency };
  return price.interval === 'month' && price.yearly !== null ? { amount: price.yearly, currency: price.currency } : null;
}

/**
 * Why a Paddle price does not sell what the site shows for that period (a yearly price in the
 * monthly field, $10 at Paddle against $9 on the pricing page); null when it does.
 */
export function priceProblem(paddle: PaddlePrice | undefined, period: PriceInterval, shown: { amount: number; currency: string } | null): string | null {
  const word = period === 'year' ? 'by the year' : 'by the month';
  if (!shown) return `the site shows no price ${word} to sell it for`;
  const cycle = paddle?.billing_cycle;
  if (!cycle || cycle.frequency !== 1 || cycle.interval !== period) {
    const every = cycle ? (cycle.frequency === 1 ? `every ${cycle.interval}` : `every ${cycle.frequency} ${cycle.interval}s`) : 'once';
    return `Paddle bills it ${every}, not ${word}`;
  }
  const unit = paddle.unit_price;
  if (!unit || unit.currency_code !== shown.currency.toUpperCase() || Number(unit.amount) !== shown.amount) {
    return `Paddle charges ${unit ? money(Number(unit.amount), unit.currency_code) : 'another amount'}, the site shows ${money(shown.amount, shown.currency)}`;
  }
  return null;
}

/**
 * The admin area's check of a plan's Paddle prices before it is saved: each must bill its field's
 * period at the site's price, with the tax included (the pricing page's number is what a buyer
 * pays, in the EU too). Paddle's preview of a transaction (Transactions permission; reading prices
 * would need another) for a buyer in Germany says all three. Answers what is wrong, or null.
 */
export async function pricesProblem(env: Env, plan: { price: Price | null; paddle: PaddlePrices }): Promise<string | null> {
  for (const period of PRICE_INTERVALS) {
    const id = plan.paddle[period];
    if (!id) continue;
    const field = period === 'year' ? 'The yearly price id' : 'The monthly price id';
    let preview: { items: { price: PaddlePrice }[]; details: { totals: { grand_total: string } } };
    try {
      preview = await call(env, 'POST', '/transactions/preview', { items: [{ price_id: id, quantity: 1 }], address: { country_code: 'DE' } }, true);
    } catch (err) {
      if (err instanceof PaddleRefusal) return `${field} (${id}): Paddle does not sell it (${err.paddleCode || 'refused'}).`;
      throw err;
    }
    const price = preview.items[0]?.price;
    const problem = priceProblem(price, period, sitePrice(plan.price, period));
    if (problem) return `${field} (${id}): ${problem}.`;
    const total = Number(preview.details.totals.grand_total);
    if (price?.unit_price && total !== Number(price.unit_price.amount)) {
      return `${field} (${id}): Paddle adds the tax on top (a buyer in Germany would pay ${money(total, price.unit_price.currency_code)}), while the site shows prices with the tax in them. Set the price's tax to included in Paddle.`;
    }
  }
  return null;
}

// ── The webhook: signature, the account, events ──────────────────────────

const encoder = new TextEncoder();

/**
 * Paddle-Signature: `ts=<unix seconds>;h1=<hex HMAC-SHA256 of "ts:body">` under the notification
 * destination's secret; more than one h1 while a secret is being rotated, any may match. The raw
 * body, exactly as it came. A timestamp more than five minutes from now is refused (Paddle's SDKs
 * allow seconds; minutes leave room for a clock off by a little, and an event applied twice
 * changes nothing anyway: billing_events).
 */
export async function signatureValid(secret: string, header: string | null, body: string, now: Date): Promise<boolean> {
  if (!header) return false;
  const fields = header.split(';').map((part) => part.split('=', 2) as [string, string | undefined]);
  const ts = fields.find(([key]) => key === 'ts')?.[1];
  const signatures = fields.filter(([key, value]) => key === 'h1' && value && /^[0-9a-f]{64}$/.test(value)).map(([, value]) => value!);
  if (!ts || !/^\d{1,12}$/.test(ts) || !signatures.length) return false;
  if (Math.abs(now.getTime() / 1000 - Number(ts)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const signed = encoder.encode(`${ts}:${body}`);
  for (const hex of signatures) {
    const bytes = new Uint8Array(32);
    for (let i = 0; i < 32; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    // crypto.subtle.verify compares in constant time.
    if (await crypto.subtle.verify('HMAC', key, bytes, signed)) return true;
  }
  return false;
}

/**
 * The account a checkout is for, signed so the webhook can trust it. Paddle.js opens a checkout with
 * any custom data its caller likes (the client-side token is public), so a bare `account_id` could
 * name someone else's account, and the subscription bought with it would replace theirs: their plan
 * gone, their portal another customer's, their own subscription still charging. The Worker signs the
 * account together with the customer it picked for it (HMAC-SHA256 under the webhook secret, which
 * never leaves the Worker): a signature copied out of one's own checkout holds for one's own account
 * and customer only.
 */
export async function accountData(secret: string, accountId: number, customerId: string): Promise<{ account_id: string; account_sig: string }> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, accountMessage(accountId, customerId)));
  return { account_id: String(accountId), account_sig: [...mac].map((b) => b.toString(16).padStart(2, '0')).join('') };
}

/** What accountData signs; the prefix keeps it from ever reading as anything else signed with the secret. */
function accountMessage(accountId: number, customerId: string): Uint8Array {
  return encoder.encode(`bouncereel-account:${accountId}:${customerId}`);
}

/** The account a subscription's custom data names, if accountData signed it for that account and the subscription's customer; else null. */
export async function signedAccount(secret: string, custom: Record<string, unknown> | null, customerId: string): Promise<number | null> {
  const id = Number(custom?.account_id);
  const sig = custom?.account_sig;
  if (!Number.isSafeInteger(id) || id < 1 || typeof sig !== 'string' || !/^[0-9a-f]{64}$/.test(sig)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(sig.slice(i * 2, i * 2 + 2), 16);
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  // crypto.subtle.verify compares in constant time.
  return (await crypto.subtle.verify('HMAC', key, bytes, accountMessage(id, customerId))) ? id : null;
}

/**
 * An RFC 3339 time as Paddle writes it, in UTC with six decimals, so two compare as text the way
 * they do as times. Paddle's carry two, three or six decimals ("…14.99Z", "…14.606208Z"), and as
 * they come "…05.9Z" sorts after "…05.95Z". null for anything else.
 */
export function eventTime(value: string): string | null {
  const parts = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?(Z|[+-]\d\d:\d\d)$/i.exec(value);
  if (!parts) return null;
  const seconds = Date.parse(`${parts[1]}${parts[3]}`);
  if (Number.isNaN(seconds)) return null;
  return `${new Date(seconds).toISOString().slice(0, 19)}.${(parts[2] ?? '').padEnd(6, '0').slice(0, 6)}Z`;
}

/** The parts of a Paddle event, its subscription and its adjustment (a refund, a chargeback) that the Worker reads. */
export interface PaddleEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  data: unknown;
}

export interface PaddleAdjustment {
  id: string;
  action: 'refund' | 'credit' | 'chargeback' | 'chargeback_reverse' | 'chargeback_warning' | 'credit_reverse' | string;
  /** full or partial; a full refund pays the whole transaction back. */
  type?: 'full' | 'partial' | null;
  status: 'pending_approval' | 'approved' | 'rejected' | 'reversed' | string;
  transaction_id: string;
  subscription_id: string | null;
  customer_id: string;
  /** What it pays back, in the currency's smallest unit (the superadmins' notice says how much). */
  totals?: { total: string; currency_code: string } | null;
}

export interface PaddleSubscription {
  id: string;
  status: PaddleStatus;
  customer_id: string;
  custom_data: Record<string, unknown> | null;
  /** Its price: the id the plan is found by, and what it bills. */
  items: { quantity?: number; price: PaddlePrice }[];
  current_billing_period: { starts_at: string; ends_at: string } | null;
  next_billed_at?: string | null;
  scheduled_change: { action: 'cancel' | 'pause' | 'resume'; effective_at: string } | null;
  canceled_at?: string | null;
}

/** The parts of a transaction the Worker reads: whether it is paid and for which subscription (the checkout lock), what started it and the period it paid (a refund). */
export interface PaddleTransaction {
  id: string;
  status: string;
  customer_id: string | null;
  custom_data: Record<string, unknown> | null;
  subscription_id: string | null;
  origin: string;
  billing_period: { starts_at: string; ends_at: string } | null;
  details?: { line_items?: { totals?: { total: string }; proration?: { billing_period: { starts_at: string } } | null }[] } | null;
}

/**
 * Whether a payment paid for the subscription's period in force from its start: the first payment,
 * the renewal that began the period, or the charge that began a new one (a move between the month
 * and the year, which starts the period that moment). Not a prorated charge for moving up part-way
 * through a period, whose lines start at the move, after the period does (51 seconds after, in the
 * sandbox's quickest try), nor the payment of a period gone by: refunding those leaves the plan
 * (docs/accounts-and-billing.md §11). Five seconds' slack: Paddle stamps the parts of one change
 * a few milliseconds apart.
 */
export function paidPeriodInForce(transaction: PaddleTransaction, sub: PaddleSubscription): boolean {
  const start = sub.current_billing_period?.starts_at;
  const paid = transaction.billing_period?.starts_at;
  if (!start || !paid || !inForce(sub.status)) return false;
  const from = Date.parse(paid);
  if (Math.abs(from - Date.parse(start)) > SAME_MOMENT) return false;
  return !(transaction.details?.line_items ?? []).some(
    (line) => Number(line.totals?.total ?? 0) > 0 && line.proration && Date.parse(line.proration.billing_period.starts_at) - from > SAME_MOMENT,
  );
}

const SAME_MOMENT = 5_000;

/** A Paddle status that keeps the plan: charging, or retrying a failed payment (Paddle's advice: keep access meanwhile). */
export function inForce(status: string | null): boolean {
  return status === 'active' || status === 'trialing' || status === 'past_due';
}

/**
 * What a Paddle subscription means for the account, in the subscription row's terms (IN_FORCE in
 * plans.ts): active, trialing and past due keep the plan; one that cancels or pauses at the end of
 * its period keeps it until then; canceled or paused, it ends now.
 */
export function standing(sub: PaddleSubscription, at: string): { status: 'active' | 'canceled'; endsAt: string | null } {
  if (sub.status === 'canceled') return { status: 'canceled', endsAt: sub.canceled_at ?? at };
  if (sub.status === 'paused') return { status: 'canceled', endsAt: at };
  if (sub.scheduled_change?.action === 'cancel' || sub.scheduled_change?.action === 'pause') return { status: 'canceled', endsAt: sub.scheduled_change.effective_at };
  return { status: 'active', endsAt: null };
}

/** Paddle's side of the subscription row (provider_* columns, migration 0024): what Paddle charges, apart from the plan. */
export interface ProviderState {
  status: PaddleStatus;
  change: 'cancel' | 'pause' | null;
  changeAt: string | null;
  priceId: string | null;
  interval: PriceInterval | null;
  amount: number | null;
  currency: string | null;
  nextBilledAt: string | null;
}

export function providerState(sub: PaddleSubscription): ProviderState {
  const item = sub.items[0];
  const cycle = item?.price.billing_cycle;
  const change = sub.scheduled_change?.action === 'cancel' || sub.scheduled_change?.action === 'pause' ? sub.scheduled_change : null;
  const unit = item?.price.unit_price;
  return {
    status: sub.status,
    change: change?.action === 'cancel' || change?.action === 'pause' ? change.action : null,
    changeAt: change?.effective_at ?? null,
    priceId: item?.price.id ?? null,
    interval: cycle && cycle.frequency === 1 && (cycle.interval === 'month' || cycle.interval === 'year') ? cycle.interval : null,
    amount: unit ? Number(unit.amount) * (item.quantity ?? 1) : null,
    currency: unit?.currency_code ?? null,
    nextBilledAt: sub.next_billed_at ?? null,
  };
}

/** Whether Paddle will charge it again: in force, and not set to end or pause. */
export function renews(state: { status: string | null; change: string | null }): boolean {
  return inForce(state.status) && state.change === null;
}
