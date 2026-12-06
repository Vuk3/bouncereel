import { HttpError } from './lib/http.ts';
import { log } from './lib/log.ts';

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
  return Boolean(env.PADDLE_API_KEY && env.PADDLE_WEBHOOK_SECRET && clientToken(env));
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

/** What the checkout page hands Paddle.js (GET /api/billing/client); null while billing is off. */
export function paddleClient(env: Env): { environment: 'sandbox' | 'live'; token: string } | null {
  const token = paddleReady(env) ? clientToken(env) : null;
  return token ? { environment: env.PADDLE_ENVIRONMENT as 'sandbox' | 'live', token } : null;
}

function apiBase(env: Env): string {
  return env.PADDLE_ENVIRONMENT === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com';
}

/**
 * One call to Paddle's API. Anything but a 2xx is logged (without the key) and answered as payments
 * being unavailable; with `refusal`, a 4xx (Paddle saying no: a past-due subscription, a declined
 * card, a renewal minutes away) is answered 409 with Paddle's own reason, which the page shows.
 */
async function call<T>(env: Env, method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown, refusal = false): Promise<T> {
  const response = await fetch(apiBase(env) + path, {
    method,
    headers: { Authorization: `Bearer ${env.PADDLE_API_KEY}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    log('error', 'paddle request failed', { path: path.split('?')[0], method, status: response.status, body: text.slice(0, 400) });
    if (refusal && response.status >= 400 && response.status < 500 && response.status !== 401 && response.status !== 403) {
      let detail = '';
      try {
        detail = String((JSON.parse(text) as { error?: { detail?: string } }).error?.detail ?? '');
      } catch {
        // Not JSON: the plain refusal below.
      }
      throw new HttpError(409, 'billing_refused', `Paddle could not make this change${detail ? `: ${detail.replace(/\.$/, '')}` : ''}.`);
    }
    throw new HttpError(502, 'billing_unavailable', 'Payments are not answering right now. Try again in a minute.');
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
 * and the site's /checkout page opens it in Paddle.js's overlay (src/site/checkout.ts). `?_ptxn=` is the form Paddle itself
 * uses for the links in its mails, which go to the default payment link, the same page.
 */
export async function checkoutUrl(env: Env, origin: string, priceId: string, customerId: string, accountId: number): Promise<string> {
  const transaction = await call<{ id: string }>(env, 'POST', '/transactions', {
    items: [{ price_id: priceId, quantity: 1 }],
    customer_id: customerId,
    custom_data: await accountData(env.PADDLE_WEBHOOK_SECRET!, accountId, customerId),
  });
  return `${origin}/checkout?_ptxn=${encodeURIComponent(transaction.id)}`;
}

/**
 * A subscription moved to another price: the whole items list is replaced (Paddle removes what is
 * left out), billed at once for the difference (`prorated_immediately`: a bigger plan charges what
 * the rest of the period costs more; a smaller one leaves the unused part as credit on the
 * customer's next bills). Paddle cannot schedule a price for the next period, so the change is
 * always now; and if the charge fails, nothing changes (`prevent_change`). Its event
 * (subscription.updated) then moves the account's plan, as for any other change.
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
 * The customer's credit at Paddle that its next payments can use (GET /customers/{id}/credit-balances:
 * one balance per currency, amounts as strings in the minor unit); null for none.
 */
export async function creditBalance(env: Env, customerId: string): Promise<{ amount: number; currency: string } | null> {
  const balances = await call<{ currency_code: string; balance: { available: string } }[]>(env, 'GET', `/customers/${encodeURIComponent(customerId)}/credit-balances`);
  const found = balances.find((b) => Number(b.balance.available) > 0);
  return found ? { amount: Number(found.balance.available), currency: found.currency_code } : null;
}

/** A subscription ended now (a full refund or a chargeback paid it back): Paddle's subscription.canceled follows. */
export async function cancelNow(env: Env, subscriptionId: string): Promise<void> {
  await call<unknown>(env, 'POST', `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, { effective_from: 'immediately' }, true);
}

/** Paddle's page where the customer cancels or changes the card; a session is temporary, never kept. */
export async function portalUrl(env: Env, customerId: string): Promise<string> {
  const session = await call<{ urls: { general: { overview: string } } }>(env, 'POST', `/customers/${encodeURIComponent(customerId)}/portal-sessions`);
  return session.urls.general.overview;
}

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
  type?: 'full' | 'partial';
  status: 'pending_approval' | 'approved' | 'rejected' | 'reversed' | string;
  subscription_id: string | null;
  /** What it pays back, in the currency's smallest unit (the superadmins' notice says how much). */
  totals?: { total: string; currency_code: string } | null;
}

/**
 * Whether an adjustment pays a subscription's charge back, so the plan it bought ends now: a
 * full refund once approved (the refund policy says a refund ends the plan), or a chargeback (the
 * bank took the money back). A partial refund (goodwill) leaves the plan as it is.
 */
export function endsSubscription(adjustment: PaddleAdjustment): boolean {
  if (adjustment.status !== 'approved' || !adjustment.subscription_id) return false;
  return adjustment.action === 'chargeback' || (adjustment.action === 'refund' && adjustment.type === 'full');
}

export interface PaddleSubscription {
  id: string;
  status: 'active' | 'canceled' | 'past_due' | 'paused' | 'trialing';
  customer_id: string;
  custom_data: Record<string, unknown> | null;
  /** Its price: the id the plan is found by, and what it bills, for the superadmins' notice. */
  items: { price: { id: string; unit_price?: { amount: string; currency_code: string }; billing_cycle?: { interval: string; frequency: number } | null } }[];
  current_billing_period: { starts_at: string; ends_at: string } | null;
  scheduled_change: { action: 'cancel' | 'pause' | 'resume'; effective_at: string } | null;
  canceled_at?: string | null;
}

/**
 * What a Paddle subscription means for the account, in the subscription row's terms (IN_FORCE in
 * plans.ts): active, trialing and past due keep the plan (Paddle's own advice: a failed payment it
 * is still retrying keeps access); one that cancels at the end of its period keeps it until then;
 * canceled or paused, it ends now.
 */
export function standing(sub: PaddleSubscription, at: string): { status: 'active' | 'canceled'; endsAt: string | null } {
  if (sub.status === 'canceled') return { status: 'canceled', endsAt: sub.canceled_at ?? at };
  if (sub.status === 'paused') return { status: 'canceled', endsAt: at };
  if (sub.scheduled_change?.action === 'cancel') return { status: 'canceled', endsAt: sub.scheduled_change.effective_at };
  return { status: 'active', endsAt: null };
}
