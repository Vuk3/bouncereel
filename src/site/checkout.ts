import type { CheckoutState, PaddleClient } from '../../shared/api.ts';
import { api } from '../api.ts';
import './chrome.ts';

// The checkout page (/checkout?_ptxn=txn_…): Paddle.js's overlay for a transaction the Worker made
// (POST /api/billing/checkout) or one Paddle links to from its mails, this page being the default
// payment link. Paddle's window, Paddle's card form: no card number touches the site.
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

const title = document.querySelector<HTMLElement>('#checkout-title')!;
const text = document.querySelector<HTMLElement>('#checkout-text')!;

function say(heading: string, line: string): void {
  title.textContent = heading;
  text.textContent = line;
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
    say('No payment to open.', 'This page opens a payment started on the plans page. Pick a plan there to begin.');
    return;
  }
  // Signed in, the account's own checkout is asked after first (GET /api/billing/checkout/:txn): one a
  // newer checkout replaced, or paid in another tab, is said here, not in Paddle's bare error. Not
  // signed in (a link in Paddle's mail), or the answer missing, Paddle's window opens as before.
  const state = await api<CheckoutState>('GET', `/api/billing/checkout/${transactionId}`).then(
    (r) => r.state,
    () => 'open' as const,
  );
  if (state === 'closed') {
    say('This payment is closed.', 'A newer checkout took its place, or it was canceled. Pick a plan again on the plans page.');
    return;
  }
  if (state === 'paid') {
    say('This payment is made.', 'Nothing more to pay: your plan is on your account page.');
    return;
  }
  let settings: PaddleClient;
  try {
    settings = await api<PaddleClient>('GET', '/api/billing/client');
  } catch (err) {
    say('Payments are not open yet.', err instanceof Error ? `${err.message}.` : 'Try again later.');
    return;
  }
  let paddle: PaddleJs;
  try {
    paddle = await loadPaddle();
  } catch {
    say('The checkout did not load.', 'Check your connection, or turn off a blocker for this page, and reload it.');
    return;
  }
  // Closed without paying: back to the plans. Paid: Paddle goes to successUrl, the account page,
  // which says the plan switches on once Paddle's word reaches the site (the webhook).
  let paid = false;
  if (settings.environment === 'sandbox') paddle.Environment.set('sandbox');
  paddle.Initialize({
    token: settings.token,
    eventCallback(event) {
      if (event.name === 'checkout.completed') paid = true;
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
  say('Checkout open.', 'Finish the payment in Paddle’s window. Closing it brings you back to the plans.');
}

void open();
