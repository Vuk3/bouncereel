import { CHECKOUT_REUSE_MINUTES, paddleInForce, type AccountResponse, type OpenCheckout } from '../../shared/api.ts';
import { api } from '../api.ts';

// The payment dock (docs/accounts-and-billing.md §11, "The payment dock"): one card at the bottom of
// every page where an account is signed in, while something about its payment is under way or
// needs it: a checkout it opened and has not paid, a payment going through until Paddle confirms
// it, the plan just switched on, a failed payment, a plan set to end. It says what is happening,
// what happens next and when the account can buy or switch again, with the one action that moves
// it on. Hidden, it stays as a small pill in the corner, so the state is never out of sight while
// it lasts; nothing to say, there is no dock. It follows the account by itself: while a payment
// goes through it asks the server every few seconds, a page with the live connection hears Paddle's
// word at once (src/inbox.ts, `account-changed`), and a tab coming back to the front looks again.
// Each change of state is told to the page (`billing-changed`, the account in `detail`), so the
// plans' buttons follow it.

type Kind = 'open' | 'paying' | 'slow' | 'arrived' | 'failed' | 'ending' | 'keeping' | 'kept' | 'closed';
type Tone = 'race' | 'ok' | 'danger' | 'sun' | 'night';

interface Action {
  label: string;
  primary?: boolean;
  /** A link, or what a button does (it shows it is working until the promise settles). */
  href?: string;
  run?: () => Promise<void>;
}

interface View {
  kind: Kind;
  /** One state, one key: hiding it holds for that state only (another checkout, another end date shows again). */
  key: string;
  tone: Tone;
  title: string;
  line: string;
  /** The pill's words, when hidden. */
  short: string;
  busy?: boolean;
  actions: Action[];
}

export interface DockOptions {
  /** Reads the account again: the page's own way (the pages behind the sign-in go to the login page on a lost session). */
  reload: () => Promise<AccountResponse | null>;
  /** States this page shows itself (the account page's plan card says the end date, the failed payment, the payment it follows). */
  skip?: Kind[];
  /** States that start as the pill on this page (the studio, where the card would cover the preview), until opened. */
  compact?: Kind[];
}

/** How long a payment may take to be confirmed before the dock says it is taking longer: Paddle's webhook usually takes seconds. */
const SLOW_AFTER = 2 * 60_000;
/** How long a state that only reports (the plan on, a cancellation taken back, a checkout closed) stays before the dock goes. */
const TRANSIENT = 9_000;

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency, minimumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100);
const per = (period: string) => (period === 'year' ? 'yearly' : 'monthly');

let account: AccountResponse | null = null;
let options: DockOptions | null = null;
let root: HTMLElement | null = null;
let shownKind: Kind | null = null;
let pollTimer = 0;
let transient: { view: View; until: number } | null = null;
/** Keep my plan asked: until Paddle's word arrives, the dock says it is keeping it. */
let keeping: { plan: string; until: number } | null = null;
let busyLabel: string | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const ICONS: Record<Kind, string> = {
  open: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18M7 14.5h4" /></svg>',
  paying: '',
  slow: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>',
  keeping: '',
  arrived: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 12.5 3.5 3.5 7.5-8" /></svg>',
  kept: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 12.5 3.5 3.5 7.5-8" /></svg>',
  failed: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5 21 19.5H3Z" /><path d="M12 10v4.5M12 17h.01" /></svg>',
  ending: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></svg>',
  closed: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>',
};

function hiddenKey(view: View): string {
  return `bouncereel:dock:v1:${account?.account.id ?? 0}:${view.key}`;
}

/** Hidden by the account (`1`), opened again (`0`), or as the page starts it (a compact state is the pill). */
function isHidden(view: View): boolean {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(hiddenKey(view));
  } catch {
    // Storage unavailable: as the page starts it.
  }
  return saved === null ? Boolean(options?.compact?.includes(view.kind)) : saved === '1';
}

function setHidden(view: View, hidden: boolean): void {
  try {
    localStorage.setItem(hiddenKey(view), hidden ? '1' : '0');
  } catch {
    // Storage unavailable: it stays as it is, which says no less.
  }
}

/** The account's open checkout while it can still be paid from here: not yet paid, opened within CHECKOUT_REUSE_MINUTES. */
export function openCheckout(a: AccountResponse | null): OpenCheckout | null {
  const c = a?.subscription?.checkout ?? null;
  if (!c || c.paidAt) return null;
  return Date.now() - Date.parse(c.openedAt) < CHECKOUT_REUSE_MINUTES * 60_000 ? c : null;
}

/** The account's checkout paid and not yet confirmed by Paddle: buying and switching wait for it. */
export function payingCheckout(a: AccountResponse | null): OpenCheckout | null {
  const c = a?.subscription?.checkout ?? null;
  return c?.paidAt && !paddleInForce(a?.subscription?.paddle ?? null) ? c : null;
}

/** What the dock says for the account now; null for nothing. */
function viewOf(a: AccountResponse): View | null {
  if (transient && transient.until > Date.now()) return transient.view;
  transient = null;
  const paddle = a.subscription?.paddle ?? null;
  const live = paddleInForce(paddle) ? paddle : null;
  const plan = a.subscription?.planName ?? a.plan.name;
  const paying = payingCheckout(a);
  if (paying) {
    const name = paying.planName ?? 'your plan';
    const slow = Date.now() - Date.parse(paying.paidAt!) > SLOW_AFTER;
    return slow
      ? {
          kind: 'slow',
          key: `slow:${paying.txn}`,
          tone: 'race',
          title: 'Payment received',
          line: `Paddle is still confirming it, which can take a few minutes. Nothing more to pay: ${name} switches on by itself, and this card says so.`,
          short: 'Confirming payment',
          actions: [{ label: 'Write to us', href: 'mailto:hello@bouncereel.com' }],
        }
      : {
          kind: 'paying',
          key: `paying:${paying.txn}`,
          tone: 'race',
          busy: true,
          title: 'Payment received',
          line: `Switching ${name} on: a few seconds. Buying or switching plans opens again as soon as it is on.`,
          short: 'Switching on…',
          actions: location.pathname === '/account' ? [] : [{ label: 'Your account', href: '/account' }],
        };
  }
  if (keeping && keeping.until > Date.now() && live?.change) {
    return { kind: 'keeping', key: 'keeping', tone: 'race', busy: true, title: `Keeping ${keeping.plan}…`, line: 'Telling Paddle to carry on: a few seconds.', short: 'Keeping…', actions: [] };
  }
  keeping = null;
  if (live?.status === 'past_due') {
    return {
      kind: 'failed',
      key: `failed:${live.nextBilledAt ?? ''}`,
      tone: 'danger',
      title: 'Your last payment did not go through',
      line: `Paddle tries again over the next days. Update your card to keep ${plan}; until then it stays on.`,
      short: 'Payment failed',
      actions: [{ label: 'Update card', primary: true, run: openPortal }],
    };
  }
  const open = openCheckout(a);
  if (open) {
    const name = open.planName ?? 'A plan';
    const price = open.price ? `${money(open.price.amount, open.price.currency)} ${open.period === 'year' ? 'a year' : 'a month'}, nothing paid yet` : 'Nothing paid yet';
    return {
      kind: 'open',
      key: `open:${open.txn}`,
      tone: 'race',
      title: `Checkout open: ${name}, ${per(open.period)}`,
      line: `${price}. Finish it when you are ready; choosing another plan closes this one.`,
      short: 'Checkout open',
      actions: [
        { label: 'Continue to payment', primary: true, href: `/checkout?_ptxn=${encodeURIComponent(open.txn)}` },
        { label: 'Cancel it', run: cancelOpen },
      ],
    };
  }
  if (live?.change) {
    const pause = live.change.action === 'pause';
    return {
      kind: 'ending',
      key: `ending:${live.change.action}:${live.change.at}`,
      tone: 'sun',
      title: `${plan} ${pause ? 'pauses' : 'ends'} on ${day.format(new Date(live.change.at))}`,
      line: `Everything in it stays until then${pause ? '' : ', and you are not charged again'}. Changed your mind? Keep it, and it renews as before.`,
      short: `${pause ? 'Pauses' : 'Ends'} ${shortDay.format(new Date(live.change.at))}`,
      actions: [{ label: 'Keep my plan', primary: true, run: () => keepPlan(plan) }],
    };
  }
  return null;
}

function show(view: View, ms = TRANSIENT): void {
  transient = { view, until: Date.now() + ms };
  paint();
  window.setTimeout(() => paint(), ms + 50);
}

async function openPortal(): Promise<void> {
  const { url } = await api<{ url: string }>('POST', '/api/billing/portal', {});
  location.assign(url);
}

async function cancelOpen(): Promise<void> {
  await api('POST', '/api/billing/checkout/cancel', {});
  show({ kind: 'closed', key: 'closed', tone: 'night', title: 'Checkout closed', line: 'Nothing was paid. Pick a plan again whenever you want one.', short: 'Closed', actions: [{ label: 'See the plans', href: '/pricing' }] });
  await refresh();
}

async function keepPlan(plan: string): Promise<void> {
  await api('POST', '/api/billing/keep', {});
  keeping = { plan, until: Date.now() + 90_000 };
  paint();
  schedule(2500);
}

function schedule(ms: number): void {
  window.clearTimeout(pollTimer);
  pollTimer = window.setTimeout(() => void refresh(), ms);
}

/** Reads the account again; a payment that went through or a plan kept says so before the dock goes. */
async function refresh(): Promise<void> {
  if (!options) return;
  const before = account;
  const next = await options.reload().catch(() => null);
  if (!next) return;
  account = next;
  const was = before ? payingCheckout(before) : null;
  const live = paddleInForce(next.subscription?.paddle ?? null) ? next.subscription!.paddle! : null;
  if (was && !payingCheckout(next) && live) {
    const name = next.plan.name;
    const inStudio = location.pathname === '/app';
    show({
      kind: 'arrived',
      key: 'arrived',
      tone: 'ok',
      title: `${name} is on`,
      line: inStudio ? 'Reload the studio to record with everything in it.' : 'Everything in it is open in the studio now. Moving to another plan is open again too.',
      short: `${name} is on`,
      actions: [inStudio ? { label: 'Reload the studio', primary: true, run: async () => location.reload() } : { label: 'Open the studio', primary: true, href: '/app' }],
    });
  } else if (before && keeping && live && !live.change) {
    keeping = null;
    show({
      kind: 'kept',
      key: 'kept',
      tone: 'ok',
      title: `${next.plan.name} carries on`,
      line: live.nextBilledAt ? `It renews as before: next payment on ${day.format(new Date(live.nextBilledAt))}.` : 'It renews as before.',
      short: 'Kept',
      actions: [],
    });
  } else {
    paint();
  }
  // The page hears of a change only: polling every few seconds redraws nothing when nothing moved.
  const sign = (x: AccountResponse | null) => JSON.stringify([x?.plan.id, x?.subscription?.checkout, x?.subscription?.paddle]);
  if (sign(before) !== sign(next)) document.dispatchEvent(new CustomEvent('billing-changed', { detail: next }));
}

/** Draws the dock for the account as it stands (or takes it away), and keeps following what is under way. */
function paint(): void {
  if (!account || !options) return;
  const view = viewOf(account);
  window.clearTimeout(pollTimer);
  if (view?.kind === 'paying' || view?.kind === 'keeping') schedule(3000);
  else if (view?.kind === 'slow') schedule(20_000);
  if (!view || options.skip?.includes(view.kind)) {
    root?.remove();
    root = null;
    shownKind = null;
    return;
  }
  if (!root) {
    root = el('aside', 'pay-dock');
    root.setAttribute('aria-label', 'Payment');
    document.body.append(root);
  }
  const fresh = shownKind !== view.kind;
  shownKind = view.kind;
  root.dataset.tone = view.tone;
  root.dataset.kind = view.kind;
  root.classList.toggle('pay-dock-new', fresh);
  const hidden = isHidden(view);
  root.classList.toggle('pay-dock-min', hidden);

  const mark = el('span', `pay-dock-mark${view.busy ? ' busy' : ''}`);
  mark.innerHTML = ICONS[view.kind];
  if (hidden) {
    // The pill: the state in two or three words, the card again on a click.
    const pill = el('button', 'pay-dock-pill');
    pill.type = 'button';
    pill.setAttribute('aria-expanded', 'false');
    pill.setAttribute('aria-label', `${view.title}. Show`);
    pill.append(mark, el('span', '', view.short));
    pill.addEventListener('click', () => {
      setHidden(view, false);
      paint();
    });
    root.replaceChildren(pill);
    return;
  }
  const body = el('div', 'pay-dock-body');
  const words = el('div', 'pay-dock-words');
  words.setAttribute('role', 'status');
  words.append(el('strong', 'pay-dock-title', view.title), el('p', 'pay-dock-line', view.line));
  body.append(words);
  if (view.actions.length) {
    const actions = el('div', 'pay-dock-actions');
    for (const action of view.actions) {
      if (action.href) {
        const a = el('a', `pay-dock-act${action.primary ? ' primary' : ''}`, action.label);
        a.href = action.href;
        actions.append(a);
        continue;
      }
      const button = el('button', `pay-dock-act${action.primary ? ' primary' : ''}`, busyLabel === action.label ? 'One moment…' : action.label);
      button.type = 'button';
      button.disabled = busyLabel === action.label;
      button.addEventListener('click', async () => {
        busyLabel = action.label;
        paint();
        try {
          await action.run?.();
        } catch (err) {
          show({ kind: view.kind, key: view.key, tone: 'danger', title: view.title, line: err instanceof Error ? err.message : String(err), short: view.short, actions: view.actions }, 6000);
        } finally {
          busyLabel = null;
          paint();
        }
      });
      actions.append(button);
    }
    body.append(actions);
  }
  const hide = el('button', 'pay-dock-hide');
  hide.type = 'button';
  hide.setAttribute('aria-label', 'Hide: it stays as a small tag in the corner');
  hide.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>';
  hide.addEventListener('click', () => {
    setHidden(view, true);
    paint();
  });
  root.replaceChildren(mark, body, hide);
}

let started = false;

/**
 * Starts the dock for the signed-in account (once a page): the public pages from their header
 * (src/site/chrome.ts), the pages behind the sign-in from theirs (src/ui/plan.ts). A superadmin's
 * own account, and a plan being previewed, have none.
 */
export function startPaymentDock(a: AccountResponse, opts: DockOptions): void {
  if (started || a.preview || (a.account.role === 'superadmin' && !a.subscription?.paddle && !a.subscription?.checkout)) return;
  started = true;
  account = a;
  options = opts;
  paint();
  document.addEventListener('account-changed', () => void refresh());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refresh();
  });
  // A checkout left open drops out of the dock when it can no longer be come back to.
  window.setInterval(() => paint(), 30_000);
}

/** The page changed the account's payment itself (a checkout opened, a plan kept): the dock reads it again now. */
export function refreshPaymentDock(): void {
  void refresh();
}
