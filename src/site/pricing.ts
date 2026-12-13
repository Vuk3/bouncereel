import { paddleInForce, type AccountResponse, type BillingRedirect, type OpenCheckout, type PaddleStanding, type PlanTone, type PlansResponse, type Price, type PublicPlan, type SwitchPreview } from '../../shared/api.ts';
import { GAME_LABELS, GAMES, LOOK_LABELS, LOOKS, RELEASED_GAMES, gameAllowed, gamePlans, soundAllowed, type Features, type Game } from '../../shared/features.ts';
import { SIGNUPS_OPEN } from '../../shared/site.ts';
import { api } from '../api.ts';
import { memberAccount } from '../session.ts';
import { openCheckout, payingCheckout, refreshPaymentDock } from '../ui/dock.ts';
import { superadminView } from '../ui/preview.ts';
import { drums } from './roll.ts';

// The plans, read from GET /api/plans: on the home page's pricing section and on /pricing.
// What each plan includes is written from its features (shared/features.ts), so the page always
// says what the studio and the server enforce. A plan without a price says "Price to come". A plan
// sold by the year too shows either price as the switch over the cards says (`#plans-period`),
// the year by default: the year's price as a month ("$7 / month"), what it is billed and saves
// under it.

/** "$9", "$9.50" */
export function formatPrice(price: Price): string {
  const money = new Intl.NumberFormat('en', {
    style: 'currency',
    currency: price.currency,
    minimumFractionDigits: price.amount % 100 ? 2 : 0,
  }).format(price.amount / 100);
  return money;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/**
 * The drawing at the top of a plan's card, by its tone, so the plans climb as a race does: a ball
 * on its first layer for the free plan, the ball cracking that layer for the soft one, the
 * BounceReel mark itself (the ball breaking through) on a white tile on the violet, the winner's
 * trophy on the top plan. Each gradient gets an id of its
 * own: the admin area can show one tone twice on a page.
 */
const EMBLEMS: Record<PlanTone, (id: string) => string> = {
  plain: () => `<svg viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="11.8" r="6.6" fill="#7c4dff" />
    <ellipse cx="13.7" cy="9.6" rx="2.2" ry="1.4" transform="rotate(-38 13.7 9.6)" fill="#fff" opacity=".6" />
    <rect x="4.5" y="22" width="23" height="4.6" rx="2.3" fill="#0ea5e9" />
  </svg>`,
  soft: () => `<svg viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="10.4" r="6.6" fill="#7c4dff" />
    <ellipse cx="13.7" cy="8.2" rx="2.2" ry="1.4" transform="rotate(-38 13.7 8.2)" fill="#fff" opacity=".6" />
    <path d="M4.5 22.6a2.3 2.3 0 0 1 2.3-2.3h7.4l1.4 2.3-1.4 2.3H6.8a2.3 2.3 0 0 1-2.3-2.3Z" fill="#0ea5e9" />
    <path d="M27.5 22.6a2.3 2.3 0 0 0-2.3-2.3h-7.6l1.2 2.3-1.2 2.3h7.6a2.3 2.3 0 0 0 2.3-2.3Z" fill="#0ea5e9" />
    <rect x="4.5" y="27.4" width="23" height="3.6" rx="1.8" fill="#0ea5e9" opacity=".4" />
  </svg>`,
  bold: (id) => `<svg viewBox="0 0 32 32" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="4" y1="2.6" x2="18.4" y2="12.4" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7c4dff" stop-opacity="0" /><stop offset="1" stop-color="#7c4dff" stop-opacity=".55" /></linearGradient></defs>
    <path d="M4 2.6 15.09 17.27 21.71 7.53Z" fill="url(#${id})" />
    <circle cx="18.4" cy="12.4" r="6.4" fill="#7c4dff" />
    <ellipse cx="16.2" cy="10.3" rx="2.1" ry="1.35" transform="rotate(-38 16.2 10.3)" fill="#fff" opacity=".6" />
    <rect x="3" y="21.2" width="14.6" height="4.2" rx="2.1" fill="#0ea5e9" />
    <rect x="20.6" y="21.2" width="8.4" height="4.2" rx="2.1" fill="#0ea5e9" opacity=".4" />
    <rect x="3" y="27.2" width="26" height="4.2" rx="2.1" fill="#0ea5e9" opacity=".72" />
  </svg>`,
  dark: (id) => `<svg viewBox="0 0 32 32" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="6" y1="4" x2="26" y2="28" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#a78bff" /><stop offset="1" stop-color="#38bdf8" /></linearGradient></defs>
    <path d="M9.5 7.5H7.2a1.2 1.2 0 0 0-1.2 1.2v.6a4.6 4.6 0 0 0 4.4 4.6M22.5 7.5h2.3a1.2 1.2 0 0 1 1.2 1.2v.6a4.6 4.6 0 0 1-4.4 4.6" fill="none" stroke="url(#${id})" stroke-width="2.2" stroke-linecap="round" />
    <path d="M9.5 5h13v6.4a6.5 6.5 0 0 1-13 0Z" fill="url(#${id})" />
    <path d="M14.5 17.4h3l.5 4.6h-4Z" fill="url(#${id})" />
    <rect x="10" y="22" width="12" height="5.4" rx="1.7" fill="url(#${id})" />
    <ellipse cx="13" cy="8.6" rx="1.2" ry="2" fill="#fff" opacity=".45" />
  </svg>`,
};
let emblems = 0;

/** A plan's drawing (`EMBLEMS`), in the rounded square that holds it; the admin's plan tiles use it too. */
export function planEmblem(tone: PlanTone): HTMLSpanElement {
  const emblem = el('span', 'plan-emblem');
  emblem.innerHTML = (EMBLEMS[tone] ?? EMBLEMS.plain)(`plan-emblem-${++emblems}`);
  return emblem;
}

/** Which price the cards show: by the year (the default) or by the month. */
export type Period = 'year' | 'month';

/** What a year by the month would cost that the year's price does not, in whole percent: 22 for $84 against $9 a month. */
export function yearSaving(price: Price): number {
  return price.yearly === null || price.amount === 0 ? 0 : Math.round((1 - price.yearly / (price.amount * 12)) * 100);
}

/**
 * The year's saving as whole months of the monthly price, rounded down so the claim is never more
 * than true: $84 a year against $9 a month saves $24, two months and a bit, so "2 months free".
 * 0 when it saves less than a month.
 */
export function freeMonths(price: Price): number {
  return price.yearly === null || price.amount === 0 || price.interval !== 'month' ? 0 : Math.floor((price.amount * 12 - price.yearly) / price.amount);
}

/**
 * A plan's price as its card says it. By the year: the month's price struck through beside the
 * year's as a month ("~~$9~~ $7 / month"), what the year gives in months ("2 months free", or "Save
 * $24" when it is under a month), and what is billed once a year with the dollars saved. By the
 * month: "$9 / month" and what the year would make it. "$0" for a free plan.
 */
export function priceLines(price: Price, period: Period): { amount: string; per: string | null; was: string | null; note: string | null; save: string | null } {
  const money = (amount: number) => formatPrice({ ...price, amount });
  if (price.yearly !== null && price.interval === 'month') {
    const monthly = Math.round(price.yearly / 12);
    if (period === 'year') {
      const saved = money(price.amount * 12 - price.yearly);
      const free = freeMonths(price);
      return free > 0
        ? { amount: money(monthly), per: '/ month', was: money(price.amount), note: `${money(price.yearly)} billed once a year, ${saved} less`, save: `${free} month${free === 1 ? '' : 's'} free` }
        : { amount: money(monthly), per: '/ month', was: money(price.amount), note: `${money(price.yearly)} billed once a year`, save: `Save ${saved}` };
    }
    return { amount: money(price.amount), per: '/ month', was: null, note: `or ${money(monthly)} a month, billed yearly`, save: null };
  }
  return { amount: money(price.amount), per: price.interval ? `/ ${price.interval}` : null, was: null, note: null, save: null };
}

function joinWords(words: string[]): string {
  return words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** A price's currency sign and number apart, so the card sets the number large and the sign small: "$" and "4". */
function moneyParts(price: Price, amount: number): { sign: string; number: string } {
  const parts = new Intl.NumberFormat('en', { style: 'currency', currency: price.currency, minimumFractionDigits: amount % 100 ? 2 : 0 }).formatToParts(amount / 100);
  // A sign after the number (some currencies) stays in it, whole.
  if (parts[0]?.type !== 'currency') return { sign: '', number: parts.map((p) => p.value).join('') };
  return { sign: parts[0].value, number: parts.slice(1).map((p) => p.value).join('').trim() };
}

/**
 * What a card's price row shows on its right, by the plan's tone: the race's story a step further on
 * each plan, as the plans climb. The ball landing on its first layer, the ball cracking it, the ball
 * breaking through (the mark), the winner's trophy. Drawn in the tile's own colours (site.css `--art-*`).
 */
const ART: Record<PlanTone, string> = {
  plain: `<circle class="art-ball" cx="48" cy="36" r="20" /><ellipse class="art-shine" cx="41" cy="29" rx="6.4" ry="4" transform="rotate(-38 41 29)" />
    <rect class="art-layer" x="8" y="60" width="80" height="12" rx="6" /><rect class="art-layer faint" x="8" y="77" width="80" height="12" rx="6" />`,
  soft: `<circle class="art-ball" cx="48" cy="36" r="20" /><ellipse class="art-shine" cx="41" cy="29" rx="6.4" ry="4" transform="rotate(-38 41 29)" />
    <path class="art-layer" d="M14 60h27.5l4.5 6-4.5 6H14a6 6 0 0 1 0-12Z" /><path class="art-layer" d="M82 60H56l-4 6 4 6h26a6 6 0 0 0 0-12Z" /><rect class="art-layer faint" x="8" y="77" width="80" height="12" rx="6" />`,
  bold: `<path class="art-trail" d="M12 2 34 48 62 26Z" /><circle class="art-ball" cx="51" cy="42" r="20" /><ellipse class="art-shine" cx="44" cy="35" rx="6.4" ry="4" transform="rotate(-38 44 35)" />
    <path class="art-layer" d="M13.6 55.6 34 60.4l1.6 7.6-5.6 3.8-19.2-4.5a6 6 0 0 1 2.8-11.7Z" /><path class="art-layer" d="M83.4 55.6 68 59.2l-2.6 6.6 5 5 15.8-3.5a6 6 0 0 0-2.8-11.7Z" /><rect class="art-layer faint" x="8" y="79" width="80" height="12" rx="6" />`,
  dark: `<path class="art-line" d="M28 20H18a4 4 0 0 0-4 4v3a16 16 0 0 0 16 16M68 20h10a4 4 0 0 1 4 4v3a16 16 0 0 1-16 16" />
    <path class="art-ball" d="M27 10h42v24a21 21 0 0 1-42 0Z" /><path class="art-ball" d="M44 54h8l2 14H42Z" /><rect class="art-ball" x="28" y="68" width="40" height="18" rx="5" /><ellipse class="art-shine" cx="37" cy="24" rx="3.6" ry="7" />`,
};

function planArt(tone: PlanTone): HTMLSpanElement {
  const art = el('span', 'plan-art');
  art.innerHTML = `<svg viewBox="0 0 96 96" aria-hidden="true">${ART[tone] ?? ART.plain}</svg>`;
  return art;
}

/** A game's icon (public/games, a tile in its colour), named for a screen reader when `alt` says so. */
function gameIcon(game: Game, size: number, alt = ''): HTMLImageElement {
  return Object.assign(el('img', 'game-tile'), { src: `/games/${game}.svg`, alt, title: alt, width: size, height: size, decoding: 'async' });
}

/** The games to come, as one more tile beside the games' own: a plus on the videos' yellow. */
function newGamesTile(): HTMLSpanElement {
  return el('span', 'new-tile');
}

/**
 * A plan's limits and its games as a spec sheet, a line each: what it counts on the left, how much on
 * the right, the same lines in the same order on every card.
 */
function planSpecs(f: Features): HTMLDListElement {
  const games = el('span', 'plan-games');
  games.append(...RELEASED_GAMES.filter((g) => gameAllowed(f, g)).map((g) => gameIcon(g, 24, GAME_LABELS[g])));
  if (f.allGames) games.append(newGamesTile(), el('span', 'visually-hidden', 'and every new game'));
  const rows: [string, string | HTMLElement][] = [
    ['Videos a day', f.perDay === null ? 'No limit' : String(f.perDay)],
    ['Longest video', `${f.maxSeconds} s`],
    ['Videos kept', f.library === null ? 'All' : String(f.library)],
    ['Games', games],
  ];
  const specs = el('dl', 'plan-specs');
  for (const [label, value] of rows) {
    const row = el('div');
    const dd = el('dd');
    dd.append(value);
    row.append(el('dt', '', label), dd);
    specs.append(row);
  }
  return specs;
}

/** A line on a card: a gain (a tick), a limit (a dash), a game it brings (its icon), or every new game first (the plus tile). */
type PlanLine = { text: string; kind: 'gain' | 'limit' | 'new' } | { text: string; kind: 'game'; game: Game };

/**
 * What a plan has that the plan before it has not, a line each, so the cards climb as the plans
 * do: its new games, looks, sounds and extras. The first plan lists what it has, its watermark too,
 * marked as a limit rather than a gain. The limits (a day, the longest, kept) are its spec sheet's
 * (planSpecs), not lines here.
 */
function planAdds(f: Features, prev: Features | null): PlanLine[] {
  const lines: PlanLine[] = [];
  const add = (text: string) => lines.push({ text, kind: 'gain' });
  for (const game of RELEASED_GAMES.filter((g) => gameAllowed(f, g) && !(prev && gameAllowed(prev, g)))) lines.push({ text: GAME_LABELS[game], kind: 'game', game });
  if (f.allGames && !prev?.allGames) lines.push({ text: 'Every new game, first', kind: 'new' });
  const looks = f.looks.filter((l) => !prev?.looks.includes(l));
  if (looks.length) add(`${joinWords(looks.map((l, i) => (i ? LOOK_LABELS[l].toLowerCase() : LOOK_LABELS[l])))} look${looks.length > 1 ? 's' : ''}`);
  if (!prev) add(soundAllowed(f, 'narrator') ? 'A narrator, music or silent' : 'Music or silent');
  else if (soundAllowed(f, 'narrator') && !soundAllowed(prev, 'narrator')) add('The narrator');
  if (!prev && f.watermark) lines.push({ text: 'A small watermark', kind: 'limit' });
  if (!f.watermark && (!prev || prev.watermark)) add('No watermark');
  if (f.powers && !prev?.powers) add('Powers');
  if (f.follow && !prev?.follow) add('The follow button');
  if (f.chooseWinner && !prev?.chooseWinner) add('Pick who wins');
  if (f.customText && !prev?.customText) add('Your own words');
  return lines;
}

/** Who is looking, and what they may press: the same for every card and every column head (renderPlans). */
interface Visitor {
  data: PlansResponse;
  /** The plan the account is on; null for a visitor, and for a superadmin, who is on none. */
  current: number | null;
  member: boolean;
  /** Its Paddle subscription in force (charging, retrying, or set to end): its own card manages or keeps it, the others switch it. */
  paddle: PaddleStanding | null;
  /** A checkout left open (its card leads back to it) or a payment going through (every card waits). */
  open: OpenCheckout | null;
  paying: OpenCheckout | null;
}

/**
 * The way into a plan, on its card and at the head of its column in the comparison: the same words
 * and the same action. Filled (`button-primary`, in the plan's own colour) where it gets the visitor
 * a plan, outlined where it only looks after the one they have; what cannot be had yet is a status,
 * not a dead button.
 */
function planAction(plan: PublicPlan, period: Period, { data, current, member, paddle, open, paying }: Visitor): HTMLElement {
  const mine = current === plan.id;
  const sold = periodOf(plan, period);
  const button = (label: string, press: (button: HTMLButtonElement) => void, primary = true) => {
    const node = el('button', primary ? 'button button-primary button-wide' : 'button button-wide', label);
    node.type = 'button';
    node.addEventListener('click', () => press(node));
    return node;
  };
  const link = (label: string, href: string, primary = true) => Object.assign(el('a', primary ? 'button button-primary button-wide' : 'button button-wide', label), { href });

  // Set to end (or pause) at the end of the period: taking that back is the way to any other change.
  if (mine && paddle && data.billing && paddle.change) return button('Keep my plan', (node) => void keepPlan(node));
  // The same plan by the other period (the switch over the cards says which): the same subscription moves.
  if (mine && paddle && data.billing && paddle.interval && sold !== paddle.interval) {
    return button(`Switch to ${sold === 'year' ? 'yearly' : 'monthly'}`, (node) => void openSwitch(node, plan, period));
  }
  // Paid through Paddle: its page for the subscription (the card, the bills, cancelling).
  if (mine && paddle && data.billing) return button('Manage billing', (node) => void openPortal(node), false);
  if (mine && plan.isDefault) return link('Open studio', '/app', false);
  if (mine) return el('p', 'plan-status', 'Your plan');
  // Sign-ups closed (shared/site.ts): no plan can be had yet, the free one neither, so every
  // card says so alike. A signed-in visitor (the owner) still sees the cards as they work.
  if (!member && !SIGNUPS_OPEN) return el('p', 'plan-status', 'Coming soon');
  if (plan.isDefault) return member ? link('Open studio', '/app', false) : link('Start free', '/signup');
  // Already paying through Paddle: the same subscription moves to this plan (openSwitch), never a second one.
  if (data.billing && paddle) return button(`Switch to ${plan.name}`, (node) => void openSwitch(node, plan, period));
  // A payment going through (the payment dock says so): every way to pay again waits for it.
  if (data.billing && paying) return el('p', 'plan-status', paying.planId === plan.id ? 'Payment going through' : 'Opens once it is on');
  // The checkout this account left open for this plan and period: back to it, the same payment.
  if (data.billing && open && open.planId === plan.id && open.period === sold) return link('Continue to payment', `/checkout?_ptxn=${encodeURIComponent(open.txn)}`);
  if (data.billing) return button(`Choose ${plan.name}`, (node) => void choosePlan(node, plan, period, member));
  // No payment provider yet: every upgrade waits (worker/routes/billing.ts).
  return el('p', 'plan-status', 'Upgrades open soon');
}

/**
 * A plan as a card, built the same way for every plan so the same thing sits at the same place on
 * each. Its face, a tile in the plan's colour, is the offer: the name and badges, who it is for (its
 * description, which the owner writes in the admin area), the price and the way in. Under it, on the
 * card's own ground, what it is: the spec sheet (planSpecs), then what it adds over the plan before
 * it (planAdds). The recommended plan (the `bold` tone), and the one the account is on, carry a flag
 * that raises the card over its neighbours where the four stand abreast (site.css `.plan-flag`).
 */
function planCard(plan: PublicPlan, prev: PublicPlan | null, heading: 'h2' | 'h3', period: Period, visitor: Visitor): HTMLLIElement {
  const f = plan.features;
  const mine = visitor.current === plan.id;
  // The plan the account is on says so, before anything else it is.
  const flag = mine ? 'Your plan' : plan.tone === 'bold' ? 'Recommended' : null;
  const li = el('li', `plan plan-${plan.tone}${mine ? ' plan-current' : ''}${flag ? ' plan-flagged' : ''}`);

  const head = el('div', 'plan-head');
  head.append(el(heading, 'plan-name', plan.name));
  if (flag) head.append(el('span', mine ? 'plan-flag plan-flag-mine' : 'plan-flag', flag));
  if (plan.badge) head.append(el('span', 'plan-badge', plan.badge));

  // The price: the number large with its sign small; beside it the month's price struck through (by
  // the year) over what it is per; then the deal, and what is billed. The deal's line is there either
  // way, the year's saving or the month's words, so the switch moves nothing under it.
  const cost = el('div', 'plan-cost');
  const price = el('p', 'plan-price');
  const deal = el('p', 'plan-deal');
  const billed = el('p', 'plan-billed');
  if (plan.price) {
    const p = plan.price;
    const lines = priceLines(p, period);
    const byYear = p.yearly !== null && p.interval === 'month' && period === 'year';
    const { sign, number } = moneyParts(p, byYear ? Math.round(p.yearly! / 12) : p.amount);
    const amount = el('span', 'plan-amount');
    if (sign) amount.append(el('span', 'plan-sign', sign));
    // Its own element, so the switch between the year and the month can roll its digits (renderPlans).
    amount.append(el('span', 'plan-num', number));
    const unit = el('span', 'plan-unit');
    if (lines.was) {
      const was = el('s', 'plan-was');
      was.append(lines.was, el('span', 'visually-hidden', ' billed monthly'));
      unit.append(was);
    }
    if (lines.per) unit.append(el('span', 'plan-per', lines.per));
    price.append(amount, unit);
    if (lines.save) {
      deal.append(el('span', 'plan-save', lines.save));
      billed.textContent = lines.note ?? '';
    } else {
      deal.textContent = lines.note ?? (p.amount === 0 ? 'Free, no card needed' : '');
    }
  } else {
    price.classList.add('soon');
    price.textContent = 'Price to come';
  }
  cost.append(price, deal, planArt(plan.tone), billed);

  const way = el('div', 'plan-way');
  way.append(planAction(plan, period, visitor));
  const face = el('div', 'plan-face');
  face.append(head, el('p', 'plan-desc', plan.description), cost, way);

  const adds = el('ul', 'plan-adds');
  adds.append(
    ...planAdds(f, prev?.features ?? null).map((line) => {
      const item = el('li', line.kind);
      if (line.kind === 'game') item.append(gameIcon(line.game, 22));
      if (line.kind === 'new') item.append(newGamesTile());
      item.append(line.text);
      return item;
    }),
  );
  const body = el('div', 'plan-body');
  body.append(el('p', 'plan-plus', prev ? `Everything in ${prev.name}, plus` : 'Included'), adds);
  li.append(face, planSpecs(f), body);
  return li;
}

/** The period a card sells a plan by: the year when the cards show the year and the plan is sold so. */
function periodOf(plan: PublicPlan, period: Period): 'month' | 'year' {
  return plan.price?.interval === 'year' || (period === 'year' && plan.price?.yearly != null) ? 'year' : 'month';
}

/** Under the cards while a payment goes through: why the buttons wait, and until when. */
function paintWaiting(paying: OpenCheckout | null): void {
  const note = document.querySelector<HTMLElement>('#plans-note');
  if (!note) return;
  if (paying) {
    note.textContent = `Your payment for ${paying.planName ?? 'a plan'} is going through. Buying and switching open again as soon as it is on: a few seconds.`;
    note.dataset.waiting = '';
    note.hidden = false;
  } else if (note.dataset.waiting !== undefined) {
    delete note.dataset.waiting;
    note.hidden = true;
  }
}

function sayUnderCards(message: string): void {
  const note = document.querySelector<HTMLElement>('#plans-note');
  if (note) {
    note.textContent = message;
    note.hidden = false;
    // Pressed at the head of a column of the comparison, the cards are off the screen above it.
    note.scrollIntoView({ block: 'nearest' });
  }
}

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency, minimumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100);
const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Another plan, or the same by the other period, for a subscription Paddle already charges:
 * Paddle's price for the move first (POST /api/billing/switch/preview), said in a dialog, and only
 * on its Switch the move itself (POST /api/billing/switch). Between the month and the year Paddle
 * starts a new period that day, so what is charged now is the new period less what is left of the
 * old one, and the dialog says so (`restarts`). The account page then waits for Paddle's word
 * (?switched=<plan>&period=<period>).
 */
async function openSwitch(button: HTMLButtonElement, plan: PublicPlan, period: Period): Promise<void> {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Checking the price…';
  const body = { planId: plan.id, period: periodOf(plan, period) };
  let quote: SwitchPreview;
  try {
    quote = await api<SwitchPreview>('POST', '/api/billing/switch/preview', body);
  } catch (err) {
    sayUnderCards(err instanceof Error ? err.message : String(err));
    return;
  } finally {
    button.disabled = false;
    button.textContent = label;
  }

  const dialog = el('dialog', 'switch-dialog');
  dialog.setAttribute('aria-labelledby', 'switch-title');
  const target = quote.restarts ? `${quote.plan} ${quote.period === 'year' ? 'yearly' : 'monthly'}` : quote.plan;
  const title = el('h2', 'switch-title', `Switch to ${target}`);
  title.id = 'switch-title';
  const per = quote.period === 'year' ? 'a year' : 'a month';
  const lines: HTMLElement[] = [];
  if (quote.now && quote.now.amount > 0) {
    const sum = el('p', 'switch-now');
    sum.append(el('strong', '', money(quote.now.amount, quote.now.currency)));
    if (quote.now.action === 'charge') {
      sum.append(quote.restarts ? ` now: ${per} of ${quote.plan} from today, less what is left of what you paid.` : ' now, for what is left of this billing period.');
    } else {
      sum.append(quote.restarts ? ` of what you paid is left after ${per} of ${quote.plan} from today: it comes off your next payments.` : ' you have not used comes off your next payments.');
    }
    lines.push(sum);
  } else if (quote.restarts) {
    lines.push(el('p', 'switch-now', `What is left of what you paid covers ${per} of ${quote.plan} from today.`));
  }
  if (quote.recurring) {
    const next = quote.nextBilledAt ? `, from ${longDate.format(new Date(quote.nextBilledAt))}` : '';
    lines.push(el('p', 'switch-then', `Then ${money(quote.recurring.amount, quote.recurring.currency)} ${per}${next}.`));
  }
  lines.push(el('p', 'switch-note', quote.now?.action === 'charge' ? `${target} starts at once, charged to the card you pay with. Paddle sends the receipt.` : `${target} starts at once.`));
  const error = el('p', 'switch-error');
  error.setAttribute('role', 'alert');
  error.hidden = true;
  // Not "Keep my plan": that is the account page's way to take back a cancellation.
  const cancel = el('button', 'button', 'Not now');
  cancel.type = 'button';
  const go = el('button', 'button button-primary', `Switch to ${target}`);
  go.type = 'button';
  const actions = el('div', 'switch-actions');
  actions.append(cancel, go);
  dialog.append(title, ...lines, error, actions);

  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  go.addEventListener('click', async () => {
    go.disabled = cancel.disabled = true;
    go.textContent = 'Switching…';
    try {
      await api('POST', '/api/billing/switch', body);
      location.assign(`/account?switched=${quote.planId}&period=${quote.period}`);
    } catch (err) {
      go.disabled = cancel.disabled = false;
      go.textContent = `Switch to ${target}`;
      error.textContent = err instanceof Error ? err.message : String(err);
      error.hidden = false;
    }
  });
  document.body.append(dialog);
  dialog.showModal();
  go.focus();
}

/**
 * A cancellation (or pause) set for the end of the period taken back (POST /api/billing/keep): the
 * subscription renews again, and the account page waits for Paddle's word (?kept=1). Paddle's own
 * portal cannot do this.
 */
async function keepPlan(button: HTMLButtonElement): Promise<void> {
  button.disabled = true;
  try {
    await api('POST', '/api/billing/keep', {});
    location.assign('/account?kept=1');
  } catch (err) {
    button.disabled = false;
    sayUnderCards(err instanceof Error ? err.message : String(err));
  }
}

/** Paddle's page for the account's subscription (POST /api/billing/portal); a failure is said under the cards. */
async function openPortal(button: HTMLButtonElement): Promise<void> {
  button.disabled = true;
  try {
    const { url } = await api<BillingRedirect>('POST', '/api/billing/portal', {});
    location.assign(url);
  } catch (err) {
    button.disabled = false;
    sayUnderCards(err instanceof Error ? err.message : String(err));
  }
}

/**
 * A plan chosen: Paddle's checkout page for it (POST /api/billing/checkout), by the year when the
 * cards show the year and the plan is sold so. A visitor not signed in signs in first and comes
 * back to the plans. The button says it is working, since Paddle takes a moment to answer.
 */
async function choosePlan(button: HTMLButtonElement, plan: PublicPlan, period: Period, member: boolean): Promise<void> {
  if (!member) {
    location.assign(`/login?next=${encodeURIComponent('/pricing')}`);
    return;
  }
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Opening checkout…';
  try {
    const { url } = await api<BillingRedirect>('POST', '/api/billing/checkout', { planId: plan.id, period: periodOf(plan, period) });
    location.assign(url);
  } catch (err) {
    button.disabled = false;
    button.textContent = label;
    sayUnderCards(err instanceof Error ? err.message : String(err));
    // Refused for a payment already made (payment_pending): the dock and the cards learn it now.
    refreshPaymentDock();
  }
}

const ARROW = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>';

/**
 * On a phone the cards are a row to swipe, a card at a time (site.css). Over it, a button a plan
 * that brings its card into view, the one in view marked, between a back and a next arrow; wider,
 * where the cards stand side by side, site.css hides it. Built once: the cards it moves to are the
 * list's children, whichever period drew them.
 */
function planNav(list: HTMLElement, plans: PublicPlan[]): { nav: HTMLElement; mark: () => void } {
  const nav = el('div', 'plans-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', 'Plans');
  const cards = () => [...list.children] as HTMLElement[];
  // Where a card starts, as the list's scroll position: the list's padding is its scroll padding.
  const start = (card: HTMLElement) => card.offsetLeft - (parseFloat(getComputedStyle(list).scrollPaddingInlineStart) || 0);
  const go = (i: number) => {
    const card = cards()[Math.max(0, Math.min(i, list.children.length - 1))];
    if (card) list.scrollTo({ left: start(card), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  let at = 0;
  const arrow = (label: string, step: number) => {
    const button = el('button', step < 0 ? 'plans-arrow back' : 'plans-arrow');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.innerHTML = ARROW;
    button.addEventListener('click', () => go(at + step));
    return button;
  };
  const back = arrow('Previous plan', -1);
  const next = arrow('Next plan', 1);
  const names = el('div', 'plans-names');
  const buttons = plans.map((plan, i) => {
    const button = el('button', 'plans-name', plan.name);
    button.type = 'button';
    button.addEventListener('click', () => go(i));
    return button;
  });
  names.append(...buttons);
  nav.append(back, names, next);

  // The card in view is the one whose start is nearest the list's; at the end of the row, the last.
  const mark = () => {
    const all = cards();
    if (!all.length) return;
    const x = list.scrollLeft;
    at = all.reduce((best, card, i) => (Math.abs(start(card) - x) < Math.abs(start(all[best]) - x) ? i : best), 0);
    if (x > 0 && x >= list.scrollWidth - list.clientWidth - 2) at = all.length - 1;
    buttons.forEach((button, i) => (i === at ? button.setAttribute('aria-current', 'true') : button.removeAttribute('aria-current')));
    back.disabled = at === 0;
    next.disabled = at === all.length - 1;
    // The row as tall as the card in view, so a short card leaves no field under it; wider, where
    // the cards stand side by side (and this nav is hidden), its own.
    list.style.height = getComputedStyle(nav).display === 'none' ? '' : `${all[at].offsetHeight}px`;
  };
  let frame = 0;
  list.addEventListener('scroll', () => {
    if (!frame) frame = requestAnimationFrame(() => ((frame = 0), mark()));
  }, { passive: true });
  addEventListener('resize', mark, { passive: true });
  // A card that grows or shrinks (its font arriving, the window turning) resizes the row with it;
  // watched again each time the cards are drawn, which is when the page calls this back.
  const sizes = new ResizeObserver(() => mark());
  const refresh = () => {
    sizes.disconnect();
    for (const card of cards()) sizes.observe(card);
    mark();
  };
  return { nav, mark: refresh };
}

/**
 * Writes which plans make each game into every `[data-game-plans]` on the page, the Games cards on
 * the home page, /games and the game pages: "Every plan", "Every paid plan, from $4 a month", or
 * "Pro and Champion, from $7 a month" (by the year, the least of them). A game no plan makes keeps
 * the words its card was written with.
 */
export function fillGamePlans(data: PlansResponse): void {
  const paid = data.plans.filter((p) => !p.isDefault);
  for (const tag of document.querySelectorAll<HTMLElement>('[data-game-plans]')) {
    const game = tag.dataset.gamePlans as Game;
    if (!GAMES.includes(game)) continue;
    let which = gamePlans(game, data.plans);
    if (!which) continue;
    // On every plan but the free one: said so, not as a list of every paid plan's name.
    if (which !== 'Every plan' && paid.length > 1 && paid.every((p) => gameAllowed(p.features, game))) which = 'Every paid plan';
    // From what a month, paid by the year where a plan is sold so: the least of the plans that make it.
    const monthly = data.plans
      .filter((p) => p.price && gameAllowed(p.features, game))
      .map((p) => (p.price!.yearly !== null ? { ...p.price!, amount: Math.round(p.price!.yearly / 12) } : p.price!))
      .filter((p) => p.amount > 0 && (p.interval === 'month' || p.yearly !== null))
      .sort((x, y) => x.amount - y.amount)[0];
    tag.textContent = which === 'Every plan' ? which : monthly ? `${which}, from ${formatPrice(monthly)} a month` : `With ${which}`;
  }
}

/** What a `[data-feature-plans]` tag names, as a test of a plan's features. */
const FEATURE_TESTS: Record<string, (f: Features) => boolean> = {
  narrator: (f) => soundAllowed(f, 'narrator'),
  follow: (f) => f.follow,
  powers: (f) => f.powers,
  chooseWinner: (f) => f.chooseWinner,
  customText: (f) => f.customText,
  noWatermark: (f) => !f.watermark,
};

/**
 * Writes which plans have a feature into every `[data-feature-plans]` on the page (the home page's
 * "Made for the first second."): "Every plan", "Every paid plan", or their names ("Champion",
 * "Pro and Champion"). A feature no plan has keeps the words its tag was written with.
 */
export function fillFeaturePlans(data: PlansResponse): void {
  const paid = data.plans.filter((p) => !p.isDefault);
  for (const tag of document.querySelectorAll<HTMLElement>('[data-feature-plans]')) {
    const test = FEATURE_TESTS[tag.dataset.featurePlans ?? ''];
    if (!test) continue;
    const having = data.plans.filter((p) => test(p.features));
    if (!having.length) continue;
    if (having.length === data.plans.length) tag.textContent = 'Every plan';
    else if (paid.length > 1 && having.length === paid.length && paid.every((p) => test(p.features))) tag.textContent = 'Every paid plan';
    else tag.textContent = joinWords(having.map((p) => p.name));
  }
}

/**
 * Fills `#plans` (and `#plans-note`); a signed-in visitor sees which plan is theirs. Returns the
 * plans for whatever else the page says about them, or null when they could not be had.
 */
export async function renderPlans(): Promise<PlansResponse | null> {
  const list = document.querySelector<HTMLElement>('#plans');
  if (!list) return null;
  try {
    // The account is the header's menu's too: asked once for both (memberAccount).
    const [data, first] = await Promise.all([api<PlansResponse>('GET', '/api/plans'), memberAccount()]);
    let account: AccountResponse | null = first;
    let period: Period = 'year';
    // A plan's name is one level under the heading above the list: h2 on /pricing, h3 in the home page's section.
    const heading = list.dataset.heading === 'h2' ? 'h2' : 'h3';
    const compare = document.querySelector<HTMLElement>('#plans-compare');
    const draw = (next: Period, roll = false) => {
      period = next;
      // The prices on show, by plan, so the switch can roll each to its new amount.
      const before = roll ? data.plans.map((_, i) => list.children[i]?.querySelector('.plan-num')?.textContent ?? null) : [];
      // A superadmin has every feature whatever its plan, so no card is its own; previewing a plan, that plan's is.
      const current = account && !superadminView(account) ? account.plan.id : null;
      const standing = account?.subscription?.paddle ?? null;
      const visitor: Visitor = {
        data,
        current,
        member: account !== null,
        paddle: current !== null && paddleInForce(standing) ? standing : null,
        open: openCheckout(account),
        paying: payingCheckout(account),
      };
      list.replaceChildren(...data.plans.map((plan, i) => planCard(plan, data.plans[i - 1] ?? null, heading, next, visitor)));
      if (compare) compare.replaceChildren(...compareTable(next, visitor));
      paintWaiting(visitor.paying);
      // Yearly / Monthly pressed: each price that changes rolls to the new one, down to the year's
      // and up to the month's, so the eye sees what the switch did (roll.ts).
      if (!roll) return;
      data.plans.forEach((_, i) => {
        const num = list.children[i]?.querySelector<HTMLElement>('.plan-num');
        const was = before[i];
        if (!num || !was || was === num.textContent) return;
        const value = (text: string) => Number(text.replace(/[^\d.]/g, ''));
        void drums(num, was, { trend: value(num.textContent ?? '') > value(was) ? 1 : -1, delay: i * 40 })?.();
      });
    };
    draw('year');
    // The payment dock read the account again (a payment landed, a checkout closed): the cards follow.
    // The row to swipe on a phone gets its buttons over it (planNav), once.
    const { nav, mark } = planNav(list, data.plans);
    document.addEventListener('billing-changed', (event) => {
      account = (event as CustomEvent<AccountResponse>).detail;
      draw(period);
      mark();
    });
    list.before(nav);
    mark();
    // The switch over the cards, once a plan is sold by the year: Yearly first, with what it saves at most.
    const switcher = document.querySelector<HTMLElement>('#plans-period');
    const best = Math.max(0, ...data.plans.map((p) => (p.price ? yearSaving(p.price) : 0)));
    if (switcher && best > 0) {
      switcher.hidden = false;
      // In months when every plan sold by the year gives at least one ("2 months free"), else the best percent.
      const yearly = data.plans.filter((p) => p.price?.yearly != null && p.price.interval === 'month');
      const months = yearly.length ? Math.min(...yearly.map((p) => freeMonths(p.price!))) : 0;
      const save = switcher.querySelector<HTMLElement>('.plans-save');
      if (save) save.textContent = months > 0 ? `${months} month${months === 1 ? '' : 's'} free` : `Save up to ${best}%`;
      for (const input of switcher.querySelectorAll<HTMLInputElement>('input[name="plans-period"]')) {
        input.addEventListener('change', () => {
          draw(input.value as Period, true);
          mark();
        });
      }
    }
    const note = document.querySelector<HTMLElement>('#plans-note');
    const free = data.plans.find((p) => p.isDefault);
    if (note && !SIGNUPS_OPEN && account === null) {
      note.textContent = 'BounceReel opens soon. These are the plans it will open with.';
      note.hidden = false;
    } else if (note && !data.billing && data.plans.some((p) => !p.isDefault)) {
      note.textContent = `Paid plans cannot be bought yet: upgrades open soon. Everything ${free?.name ?? 'the free plan'} includes works today.`;
      note.hidden = false;
    }
    return data;
  } catch (err) {
    list.replaceChildren(el('li', 'plans-note', `The plans could not be loaded (${err instanceof Error ? err.message : String(err)}). Try reloading the page.`));
    return null;
  } finally {
    list.classList.remove('plans-loading');
    list.removeAttribute('aria-busy');
  }
}

/** A row of the comparison: its name, a word on what it means, and a plan's value: yes or no, or the words. */
interface CompareRow {
  label: string;
  hint?: string;
  game?: Game | 'new';
  value: (f: Features) => string | boolean;
}

/** The comparison's rows, by what a creator is asking: which games, how much, how it looks and sounds, whose it is. */
const COMPARE: { title: string; rows: CompareRow[] }[] = [
  {
    title: 'Games',
    rows: [
      // A game still being made is on no plan yet: no row for it (DRAFT_GAMES).
      ...RELEASED_GAMES.map((game): CompareRow => ({ label: GAME_LABELS[game], game, value: (f) => gameAllowed(f, game) })),
      { label: 'Every new game, first', hint: 'The day it is out', game: 'new', value: (f) => f.allGames },
    ],
  },
  {
    title: 'Limits',
    rows: [
      { label: 'Videos a day', value: (f) => (f.perDay === null ? 'No limit' : String(f.perDay)) },
      { label: 'Longest video', value: (f) => `${f.maxSeconds} s` },
      { label: 'Videos kept', hint: 'In your library', value: (f) => (f.library === null ? 'All' : String(f.library)) },
    ],
  },
  {
    title: 'Look and sound',
    rows: [
      { label: 'No watermark', value: (f) => !f.watermark },
      { label: 'Looks', value: (f) => (f.looks.length === LOOKS.length ? 'All three' : joinWords(f.looks.map((l) => LOOK_LABELS[l]))) },
      { label: 'Music or silent', value: (f) => soundAllowed(f, 'music') || soundAllowed(f, 'silent') },
      { label: 'Powers', hint: 'Balls that speed up, grow or split', value: (f) => f.powers },
      { label: 'Narrator', hint: 'Reads the opening and the winner', value: (f) => soundAllowed(f, 'narrator') },
    ],
  },
  {
    title: 'Make it yours',
    rows: [
      { label: 'Pick who wins', value: (f) => f.chooseWinner },
      { label: 'Your own words', hint: 'The question, the narrator, the last line', value: (f) => f.customText },
      { label: 'Follow button', hint: 'Asks viewers to follow you', value: (f) => f.follow },
    ],
  },
];

/** The group a phone shows (its tabs over the table), kept while the table is drawn again. */
let compareGroup = 0;

/**
 * Every plan side by side (on /pricing, under the cards): the cards say what each adds, this says all
 * of it, in groups (COMPARE). Each column's head is its card's face again, small: the name, the price
 * by the period the switch says, and the same way in; it stays under the header while the table is in
 * view. The recommended plan's column is a lane all the way down. What a single plan has is ticked on
 * the yellow, and the key under the table says which plan that is.
 */
function compareTable(period: Period, visitor: Visitor): HTMLElement[] {
  const plans = visitor.data.plans;
  const table = el('table', 'compare');
  // How many plans: a phone lays each row out in that many columns (site.css).
  table.style.setProperty('--plans', String(plans.length));
  const said = (className: string, words: string) => {
    const mark = el('span', className);
    mark.append(el('span', 'visually-hidden', words));
    return mark;
  };
  const cell = (plan: PublicPlan) => el('td', `tone-${plan.tone}`);

  const head = el('thead');
  const top = el('tr');
  const yearly = plans.some((p) => p.price?.yearly != null);
  top.append(el('th', 'compare-corner', yearly ? `Prices billed ${period === 'year' ? 'yearly' : 'monthly'}` : ''));
  for (const plan of plans) {
    const th = el('th', `tone-${plan.tone}`);
    th.scope = 'col';
    const face = el('div', 'compare-face');
    const name = el('span', 'compare-name');
    const mine = visitor.current === plan.id;
    if (mine || plan.tone === 'bold') name.append(said(mine ? 'compare-pick mine' : 'compare-pick', mine ? 'Your plan: ' : 'Recommended: '));
    name.append(el('b', '', plan.name));
    const lines = plan.price ? priceLines(plan.price, period) : null;
    const price = el('span', 'compare-price');
    if (lines) price.append(el('strong', '', lines.amount), lines.per ? ` ${lines.per}` : '');
    else price.append('Price to come');
    const action = planAction(plan, period, visitor);
    if (action.classList.contains('button')) action.classList.add('button-small');
    face.append(name, price, action);
    th.append(face);
    top.append(th);
  }
  head.append(top);
  table.append(head);

  // The plans that alone have something, for the key.
  const alone = new Set<string>();
  const bodies: HTMLElement[] = [];
  for (const group of COMPARE) {
    const body = el('tbody');
    bodies.push(body);
    if (bodies.length - 1 === compareGroup) body.dataset.on = '';
    const title = el('tr', 'compare-group');
    const th = el('th', '', group.title);
    th.scope = 'rowgroup';
    // A cell a plan here too, empty, so the recommended plan's lane runs on through it.
    title.append(th, ...plans.map(cell));
    body.append(title);
    for (const row of group.rows) {
      const tr = el('tr');
      const name = el('th');
      name.scope = 'row';
      const words = el('span', 'compare-label', row.label);
      if (row.hint) words.append(el('small', '', row.hint));
      const label = el('div', 'compare-row');
      if (row.game) label.append(row.game === 'new' ? newGamesTile() : gameIcon(row.game, 28));
      label.append(words);
      name.append(label);
      tr.append(name);
      const values = plans.map((plan) => row.value(plan.features));
      const only = plans.length > 1 && values.filter((v) => v === true).length === 1 && !values.some((v) => typeof v === 'string');
      plans.forEach((plan, i) => {
        const v = values[i];
        const td = cell(plan);
        if (v === true) td.append(said(only ? 'compare-yes only' : 'compare-yes', 'Yes'));
        else if (v === false) td.append(said('compare-no', 'No'));
        else td.textContent = v;
        if (v === true && only) alone.add(plan.name);
        tr.append(td);
      });
      body.append(tr);
    }
    table.append(body);
  }
  // A phone shows one group at a time, picked by these tabs (site.css hides them wider, where the
  // whole table stands): fourteen stacked rows were three screens.
  const tabs = el('fieldset', 'segmented compare-tabs');
  tabs.append(el('legend', 'visually-hidden', 'Compare'));
  COMPARE.forEach((group, i) => {
    const label = el('label');
    const radio = Object.assign(el('input'), { type: 'radio', name: 'compare-group', value: String(i), checked: i === compareGroup });
    radio.addEventListener('change', () => {
      compareGroup = i;
      bodies.forEach((body, j) => (j === i ? (body.dataset.on = '') : delete body.dataset.on));
    });
    label.append(radio, el('span', '', group.title));
    tabs.append(label);
  });
  if (!alone.size) return [tabs, table];
  const key = el('p', 'compare-key');
  const mark = el('span', 'compare-yes only');
  mark.setAttribute('aria-hidden', 'true');
  key.append(mark, alone.size === 1 ? `Only on ${[...alone][0]}` : 'On one plan only');
  return [tabs, table, key];
}
