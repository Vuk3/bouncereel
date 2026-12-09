import { paddleInForce, type AccountResponse, type CheckoutState, type OpenCheckout, type PaddleClient } from '../../shared/api.ts';
import { api } from '../api.ts';
import { memberAccount } from '../session.ts';
import { openCheckout } from '../ui/dock.ts';
import './chrome.ts';

// The checkout page (/checkout?_ptxn=txn_…): Paddle.js's overlay for a transaction the Worker made
// (POST /api/billing/checkout) or one Paddle links to from its mails, this page being the default
// payment link. Paddle's window, Paddle's card form: no card number touches the site.
//
// Under the overlay, the page says where the purchase stands, in three steps (plan chosen, payment,
// plan on), and the way on for each state: a checkout a newer one replaced (or canceled) says so and
// leads to the newer one, instead of Paddle's bare "Page Not Found"; one paid in another tab follows
// the plan until it is on; a payment made here follows it too, before Paddle takes the browser to
// the account page. The account's own checkout is asked of the Worker first (signed in only).
//
// This one page goes without cross-origin isolation (public/_headers, vite.config.ts): with it,
// Paddle's frame could not load (COEP) nor its card checks open their windows (COOP). Nothing here
// needs SharedArrayBuffer; the studio, which does, is a full page load away either way.

/** The part of Paddle.js (v2) this page calls. */
interface PaddleJs {
  Environment: { set(environment: 'sandbox'): void };
  Initialize(options: { token: string; eventCallback(event: { name?: string }): void }): void;
  Checkout: {
    open(options: {
      transactionId: string;
      settings: { displayMode: 'overlay'; theme: 'light' | 'dark'; locale: string; successUrl: string; allowLogout: boolean };
    }): void;
  };
}

declare global {
  interface Window {
    Paddle?: PaddleJs;
  }
}

/** Paddle's own address for Paddle.js v2: it is not on npm, and Paddle asks that it be loaded from here. */
const PADDLE_JS = 'https://cdn.paddle.com/paddle/v2/paddle.js';
/** Paddle's ids are prefix + 26 lowercase letters and digits. */
const TRANSACTION = /^txn_[a-z0-9]{26}$/;
/** How long a payment may take to be confirmed before the page says it is taking longer. */
const SLOW_AFTER = 2 * 60_000;

type State = 'loading' | 'open' | 'closed' | 'paid' | 'on' | 'error';
type Step = 'done' | 'active' | 'todo' | 'stop';

interface Way {
  label: string;
  href?: string;
  run?: () => void;
  primary?: boolean;
}

const page = document.querySelector<HTMLElement>('#main')!;
const mark = document.querySelector<HTMLElement>('#checkout-mark')!;
const title = document.querySelector<HTMLElement>('#checkout-title')!;
const text = document.querySelector<HTMLElement>('#checkout-text')!;
const planLine = document.querySelector<HTMLElement>('#checkout-plan')!;
const ways = document.querySelector<HTMLElement>('#checkout-actions')!;

const ICONS: Partial<Record<State, string>> = {
  open: '<svg viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18M7 14.5h4" /></svg>',
  closed: '<svg viewBox="0 0 24 24"><path d="m7.5 7.5 9 9M16.5 7.5l-9 9" /></svg>',
  on: '<svg viewBox="0 0 24 24"><path d="m6.5 12.5 3.5 3.5 7.5-8" /></svg>',
  error: '<svg viewBox="0 0 24 24"><path d="M12 4.5 21 19.5H3Z" /><path d="M12 10v4.5M12 17h.01" /></svg>',
};

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency, minimumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100);

/** "Pro · monthly · $9 a month" */
function planWords(c: OpenCheckout): string {
  const price = c.price ? ` · ${money(c.price.amount, c.price.currency)} ${c.period === 'year' ? 'a year' : 'a month'}` : '';
  return `${c.planName ?? 'Your plan'} · ${c.period === 'year' ? 'yearly' : 'monthly'}${price}`;
}

/** Draws one state: its field's colour, its mark, the three steps, the words and the ways on. */
function paint(state: State, steps: [Step, Step, Step], heading: string, line: string, on: Way[], plan: string | null = null): void {
  page.dataset.state = state;
  mark.innerHTML = ICONS[state] ?? '';
  mark.classList.toggle('busy', state === 'loading' || state === 'paid');
  document.querySelectorAll<HTMLElement>('.checkout-steps li').forEach((li, i) => (li.dataset.state = steps[i]));
  title.textContent = heading;
  text.textContent = line;
  planLine.textContent = plan ?? '';
  planLine.hidden = !plan;
  ways.replaceChildren(
    ...on.map((way) => {
      const node = way.href ? Object.assign(document.createElement('a'), { href: way.href }) : Object.assign(document.createElement('button'), { type: 'button' });
      node.className = way.primary ? 'button button-primary button-large' : way.href && !way.primary ? 'text-link' : 'button button-large';
      node.textContent = way.label;
      if (way.run) node.addEventListener('click', way.run);
      return node;
    }),
  );
}

const toPlans: Way = { label: 'See the plans', href: '/pricing' };
const toAccount: Way = { label: 'Your account', href: '/account' };

/** A checkout that can no longer be paid: replaced by a newer one (the way to it), or canceled. */
function closed(account: AccountResponse | null, transactionId: string): void {
  const newer = openCheckout(account);
  if (newer && newer.txn !== transactionId) {
    paint(
      'closed',
      ['done', 'stop', 'todo'],
      'This checkout was replaced',
      'You opened a newer one after it, and that is the one to pay. Nothing was paid here.',
      [{ label: 'Continue to the newer checkout', primary: true, href: `/checkout?_ptxn=${encodeURIComponent(newer.txn)}` }, toPlans],
      planWords(newer),
    );
    return;
  }
  paint('closed', ['done', 'stop', 'todo'], 'This checkout is closed', 'It was replaced or canceled, and nothing was paid. Pick a plan again whenever you want one.', [{ ...toPlans, primary: true }, toAccount]);
}

/**
 * A payment made (here or in another tab): the plan followed until Paddle's word reaches the site,
 * every two and a half seconds; slower than SLOW_AFTER, it says so, and that nothing more is owed.
 */
async function followPaid(first: AccountResponse | null, plan: string | null): Promise<void> {
  const name = first?.subscription?.checkout?.planName ?? 'your plan';
  const since = Date.now();
  const waiting = () =>
    Date.now() - since > SLOW_AFTER
      ? paint('paid', ['done', 'done', 'active'], 'Payment received', `Paddle is still confirming it, which can take a few minutes. Nothing more to pay: ${name} switches on by itself.`, [toAccount, { label: 'Write to us', href: 'mailto:hello@bouncereel.com' }], plan)
      : paint('paid', ['done', 'done', 'active'], 'Payment received', `Switching ${name} on: a few seconds. Buying or switching plans opens again as soon as it is on.`, [toAccount], plan);
  let account = first;
  for (let tries = 0; tries < 160; tries++) {
    if (account && paddleInForce(account.subscription?.paddle ?? null) && !account.subscription?.checkout?.paidAt) {
      paint('on', ['done', 'done', 'done'], `${account.plan.name} is on`, 'Everything in it is open in the studio now. Thank you for backing BounceReel.', [{ label: 'Open the studio', primary: true, href: '/app' }, toAccount], plan);
      return;
    }
    waiting();
    await new Promise((resolve) => setTimeout(resolve, tries < 48 ? 2500 : 15_000));
    account = await api<AccountResponse>('GET', '/api/account').catch(() => account);
  }
}

function loadPaddle(): Promise<PaddleJs> {
  return new Promise((resolve, reject) => {
    const script = Object.assign(document.createElement('script'), { src: PADDLE_JS, async: true });
    script.onload = () => (window.Paddle ? resolve(window.Paddle) : reject(new Error('no Paddle')));
    script.onerror = () => reject(new Error('Paddle.js did not load'));
    document.head.append(script);
  });
}

async function open(): Promise<void> {
  const transactionId = new URLSearchParams(location.search).get('_ptxn') ?? '';
  if (!TRANSACTION.test(transactionId)) {
    paint('error', ['todo', 'todo', 'todo'], 'No payment to open', 'This page opens a payment started on the plans page. Pick a plan there to begin.', [{ ...toPlans, primary: true }]);
    return;
  }
  // Signed in, the account's own checkout is asked after first; not signed in (a link in Paddle's
  // mail), or the answer missing, Paddle's window opens as before and Paddle decides.
  const account = await memberAccount();
  const mine = account?.subscription?.checkout?.txn === transactionId ? account.subscription.checkout : null;
  const plan = mine ? planWords(mine) : null;
  const state = account ? await api<CheckoutState>('GET', `/api/billing/checkout/${transactionId}`).then((r) => r.state, () => 'open' as const) : 'open';
  if (state === 'closed') return closed(account, transactionId);
  if (state === 'paid') return void followPaid(account, plan);

  let settings: PaddleClient;
  try {
    settings = await api<PaddleClient>('GET', '/api/billing/client');
  } catch (err) {
    paint('error', ['done', 'stop', 'todo'], 'Payments are not open yet', err instanceof Error ? `${err.message}.` : 'Try again later.', [{ ...toPlans, primary: true }]);
    return;
  }
  let paddle: PaddleJs;
  try {
    paddle = await loadPaddle();
  } catch {
    paint('error', ['done', 'stop', 'todo'], 'The checkout did not load', 'Check your connection, or turn off a blocker for this page, then try again. Nothing was paid.', [
      { label: 'Try again', primary: true, run: () => location.reload() },
      toPlans,
    ]);
    return;
  }
  // Closed without paying: back to the plans, where the payment dock leads back to this checkout.
  // Paid: the site hears it at once (POST …/paid, so every page's dock says it is going through),
  // and Paddle goes to successUrl, the account page, which follows the plan until it is on.
  let paid = false;
  if (settings.environment === 'sandbox') paddle.Environment.set('sandbox');
  paddle.Initialize({
    token: settings.token,
    eventCallback(event) {
      if (event.name === 'checkout.completed' && !paid) {
        paid = true;
        void fetch('/api/billing/checkout/paid', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ txn: transactionId }),
          credentials: 'same-origin',
          keepalive: true,
        }).catch(() => undefined);
        paint('paid', ['done', 'done', 'active'], 'Payment received', 'Taking you to your account, where your plan switches on in a few seconds.', [toAccount], plan);
      }
      if (event.name === 'checkout.closed' && !paid) location.assign('/pricing');
    },
  });
  paddle.Checkout.open({
    transactionId,
    settings: {
      displayMode: 'overlay',
      theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
      locale: 'en',
      successUrl: `${location.origin}/account?paid=1`,
      allowLogout: false,
    },
  });
  paint('open', ['done', 'active', 'todo'], 'Checkout open', 'Finish the payment in Paddle’s window. Nothing is paid until you confirm it there; closing it brings you back to the plans.', [toPlans, toAccount], plan);
}

void open();
