import type { AccountResponse, AdminPlan, AdminPlansResponse } from '../../shared/api.ts';
import { GAMES, gameAllowed, type Features } from '../../shared/features.ts';
import { api } from '../api.ts';
import { forgetPreview } from '../session.ts';

// A superadmin's plan preview (docs/accounts-and-billing.md §9): the studio and the site as an
// account on one plan sees them. The Worker keeps which plan in a cookie and gives that plan's
// features while it lasts (worker/plans.ts entitlements). The pages draw a frame round the window
// in a colour for the plan's card tone (src/ui/preview.css): the heads' scripts from the cookie,
// before first paint, and this module once the account is known.
//
// This module also draws the tab on the frame's top edge: on every page behind the sign-in, a
// superadmin's way into a preview ("Preview", in slate, while there is none), and during one the
// plan's name in its colour, a menu of the other plans, and Exit. A choice recolours the frame
// at once, then the page loads again as the server now answers it: the studio reads its plan once,
// as it starts.

/**
 * Whether a page shows a superadmin's own tools (Goal Rush's real crests and photos, the texts for
 * posting): the role, and no plan previewed. A preview shows what an account on the plan sees.
 */
export function superadminView(account: AccountResponse): boolean {
  return account.account.role === 'superadmin' && account.preview === null;
}

/** Starts previewing a plan (a superadmin's), then opens `to`, or this page again. */
export async function startPreview(accountId: number, planId: number, to?: string): Promise<void> {
  await api('PUT', '/api/admin/preview', { planId });
  forgetPreview(accountId);
  if (to) location.assign(to);
  else location.reload();
}

/**
 * The frame and its tab, as the server says. A superadmin gets the tab: the preview's, or the way
 * into one, unless `offer` is false (the public pages, which show only a preview under way). A
 * frame the head drew from a cookie the server no longer honours (its plan deleted, the session
 * ended, another account signed in) goes, and the cookie with it.
 */
export function paintPreview(account: AccountResponse | null, offer = true): void {
  const root = document.documentElement;
  document.querySelector('.preview-tab')?.remove();
  const preview = account?.preview ?? null;
  if (preview) root.dataset.preview = preview.tone;
  else {
    delete root.dataset.preview;
    if (/(?:^|;\s*)br_preview=/.test(document.cookie)) {
      document.cookie = `br_preview=; Path=/; Max-Age=0; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
    }
  }
  if (account?.account.role === 'superadmin' && (preview || offer)) document.body.append(previewTab(account));
}

// ── The tab and its menu ──────────────────────────────────────────────────

const SVG = 'http://www.w3.org/2000/svg';

function icon(path: string, className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add(className);
  const shape = document.createElementNS(SVG, 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  return svg;
}

const EYE = 'M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z';
const CHEVRON = 'm7 10 5 5 5-5';
const CHECK = 'm5 12.5 4.5 4.5L19 7.5';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** What a plan makes, in one short line under its name: "1 video a day, up to 30 s, Ball Race only, watermark". */
function summary(f: Features): string {
  const games = GAMES.filter((g) => gameAllowed(f, g)).length;
  return [
    f.perDay === null ? 'Unlimited videos' : `${f.perDay} video${f.perDay === 1 ? '' : 's'} a day`,
    `up to ${f.maxSeconds} s`,
    f.allGames ? 'every game' : games === 1 ? 'Ball Race only' : `${games} games`,
    f.watermark ? 'watermark' : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** The plans, asked once a page: the menu opens on them at once when the page has had a moment. */
let plans: Promise<AdminPlan[]> | null = null;
function loadPlans(): Promise<AdminPlan[]> {
  if (!plans) {
    plans = api<AdminPlansResponse>('GET', '/api/admin/plans').then((r) => r.plans);
    // A list that failed is asked for again the next time the menu opens.
    plans.catch(() => (plans = null));
  }
  return plans;
}

function previewTab(account: AccountResponse): HTMLElement {
  const preview = account.preview;
  const tab = el('div', 'preview-tab');
  tab.setAttribute('role', 'region');
  tab.setAttribute('aria-label', 'Plan preview');

  const toggle = el('button', 'preview-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-haspopup', 'menu');
  toggle.setAttribute('aria-expanded', 'false');
  const label = el('span', 'preview-label');
  if (preview) label.append('Previewing ', el('b', '', preview.name));
  else label.textContent = 'Preview';
  toggle.title = preview ? 'Preview another plan' : 'See the site as an account on a plan sees it';
  toggle.append(icon(EYE, 'preview-eye'), label, icon(CHEVRON, 'preview-chevron'));
  tab.append(toggle);

  const exit = preview ? el('button', 'preview-exit', 'Exit') : null;
  if (exit) {
    exit.type = 'button';
    exit.title = 'Exit the preview: every feature again';
    tab.append(exit);
  }

  const menu = el('div', 'preview-menu');
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'See the site as');
  menu.hidden = true;
  const head = el('p', 'preview-menu-head', 'See the site as');
  head.setAttribute('aria-hidden', 'true');
  const list = el('div', 'preview-menu-list');
  const note = el('p', 'preview-menu-note');
  note.setAttribute('role', 'status');
  menu.append(head, list, note);
  tab.append(menu);

  /** One line of the menu: a plan, or the superadmin's own account (null). */
  const item = (plan: AdminPlan | null): HTMLButtonElement => {
    const current = plan ? preview?.planId === plan.id : !preview;
    const row = el('button', 'preview-item');
    row.type = 'button';
    row.setAttribute('role', 'menuitemradio');
    row.setAttribute('aria-checked', String(current));
    row.dataset.tone = plan ? plan.tone : 'self';
    const text = el('span', 'preview-item-text');
    const hidden = plan?.archivedAt ? 'Archived. ' : plan && !plan.visible ? 'Hidden from the pricing page. ' : '';
    text.append(el('b', '', plan ? plan.name : 'Your account'), el('small', '', plan ? `${hidden}${summary(plan.features)}` : 'Every feature, as a superadmin'));
    row.append(el('span', 'preview-swatch'), text, icon(CHECK, 'preview-check'));
    row.addEventListener('click', () => {
      if (current) close(true);
      else void choose(plan);
    });
    return row;
  };

  const fill = async () => {
    if (list.childElementCount) return;
    note.textContent = 'Loading the plans…';
    try {
      const all = await loadPlans();
      list.replaceChildren(item(null), ...all.map(item));
      note.textContent = '';
    } catch (err) {
      note.textContent = `The plans could not be loaded: ${err instanceof Error ? err.message : String(err)}. Try again.`;
    }
  };

  const items = () => [...list.querySelectorAll<HTMLButtonElement>('.preview-item')];
  const open = async () => {
    menu.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    tab.classList.add('open');
    await fill();
    (items().find((b) => b.getAttribute('aria-checked') === 'true') ?? items()[0])?.focus();
  };
  const close = (refocus = false) => {
    if (menu.hidden) return;
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    tab.classList.remove('open');
    if (refocus) toggle.focus();
  };

  /** The frame takes the new colour at once; the page loads again once the server has it. */
  const choose = async (plan: AdminPlan | null) => {
    const root = document.documentElement;
    const before = root.dataset.preview;
    tab.classList.add('busy');
    for (const b of [toggle, exit, ...items()]) if (b) b.disabled = true;
    if (plan) root.dataset.preview = plan.tone;
    else delete root.dataset.preview;
    label.replaceChildren(plan ? `Opening ${plan.name}…` : 'Leaving the preview…');
    note.textContent = '';
    try {
      if (plan) await api('PUT', '/api/admin/preview', { planId: plan.id });
      else await api('DELETE', '/api/admin/preview');
      forgetPreview(account.account.id);
      location.reload();
    } catch (err) {
      if (before === undefined) delete root.dataset.preview;
      else root.dataset.preview = before;
      tab.classList.remove('busy');
      for (const b of [toggle, exit, ...items()]) if (b) b.disabled = false;
      label.replaceChildren(...(preview ? ['Previewing ', el('b', '', preview.name)] : ['Preview']));
      note.textContent = `${plan ? `${plan.name} could not be opened` : 'The preview could not end'}: ${err instanceof Error ? err.message : String(err)}. Try again.`;
      if (menu.hidden) void open();
    }
  };

  toggle.addEventListener('click', () => (menu.hidden ? void open() : close()));
  exit?.addEventListener('click', () => void choose(null));
  // Up and down move through the plans, Escape closes, a click or focus elsewhere too.
  menu.addEventListener('keydown', (event) => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      all[(at + (event.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      all[event.key === 'Home' ? 0 : all.length - 1]?.focus();
    }
  });
  tab.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close(true);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!tab.contains(event.target as Node)) close();
  });
  tab.addEventListener('focusout', (event) => {
    if (!tab.contains(event.relatedTarget as Node | null)) close();
  });
  // At the bottom on a phone, and on the public site, whose header's links run across the top (preview.css).
  const narrow = matchMedia('(max-width: 720px)');
  const place = () => tab.classList.toggle('at-bottom', narrow.matches || document.querySelector('.site-header') !== null);
  place();
  narrow.addEventListener('change', place);
  // Asked ahead, once the page is up, so the menu opens on the list.
  window.setTimeout(() => void loadPlans().catch(() => undefined), 1500);
  return tab;
}
