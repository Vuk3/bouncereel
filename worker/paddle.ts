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

/** One call to Paddle's API; anything but a 2xx is logged (without the key) and answered as payments being unavailable. */
async function call<T>(env: Env, method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const response = await fetch(apiBase(env) + path, {
    method,
    headers: { Authorization: `Bearer ${env.PADDLE_API_KEY}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    log('error', 'paddle request failed', { path: path.split('?')[0], method, status: response.status, body: text.slice(0, 400) });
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
 * A checkout for one price: a transaction made here carries the account's id (custom_data, which
 * Paddle copies onto the subscription it creates and every event of it), and the site's /checkout
 * page opens it in Paddle.js's overlay (src/site/checkout.ts). `?_ptxn=` is the form Paddle itself
 * uses for the links in its mails, which go to the default payment link, the same page.
 */
export async function checkoutUrl(env: Env, origin: string, priceId: string, customerId: string, accountId: number): Promise<string> {
  const transaction = await call<{ id: string }>(env, 'POST', '/transactions', {
    items: [{ price_id: priceId, quantity: 1 }],
    customer_id: customerId,
    custom_data: { account_id: String(accountId) },
  });
  return `${origin}/checkout?_ptxn=${encodeURIComponent(transaction.id)}`;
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

/** The parts of a Paddle event and of its subscription that the Worker reads. */
export interface PaddleEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  data: unknown;
}

export interface PaddleSubscription {
  id: string;
  status: 'active' | 'canceled' | 'past_due' | 'paused' | 'trialing';
  customer_id: string;
  custom_data: Record<string, unknown> | null;
  items: { price: { id: string } }[];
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
