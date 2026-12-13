import {
  PLAN_TONES,
  CLIP_DAYS_MAX,
  CLIP_DAYS_MIN,
  EXTRA_MAX,
  MAIL_ON_BY_DEFAULT,
  PRICE_INTERVALS,
  R2_FREE_BYTES,
  SUBSCRIPTION_STATUSES,
  type AccountResponse,
  type AdminOverview,
  type AdminPlan,
  type AdminPlansResponse,
  type AdminThreadResponse,
  type AdminThreadsResponse,
  type AdminUser,
  type SignupVia,
  SIGNUP_VIAS,
  SUBSCRIBER_STATUSES,
  type SubscriberSource,
  type SubscriberStatus,
  type SubscribersResponse,
  type SyncResponse,
  type AdminUserResponse,
  type AdminUsersResponse,
  type LogEntry,
  type LogPerson,
  type LogResponse,
  type MailKind,
  type MailResult,
  type MailSetting,
  type MailsResponse,
  type PaddleStanding,
  type PlanBody,
  type PlanTone,
  type Price,
  type PriceInterval,
  type Platform,
  type PublishJob,
  type PublishingResponse,
  type ServerClip,
  type SweepResponse,
  type ThreadMessage,
  type UserSort,
  type UserStatus,
} from '../../shared/api.ts';
import { GAME_LABELS, LOOK_LABELS, LOOKS, MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS, RELEASED_GAMES, SOUND_LABELS, SOUNDS, describeFeatures, type Features, type Game } from '../../shared/features.ts';
import {
  addDays,
  assignClips,
  goesTo,
  SCHEDULE_PRESETS,
  SCHEDULE_TIME_ZONE,
  scheduleProblem,
  SLOTS_MAX,
  SLOTS_MIN,
  slotsFrom,
  TIKTOK_AUTO,
  toMinutes,
  zonedDate,
  waitingClips,
  zonedInstant,
  type ScheduleWindow,
  type Slot,
} from '../../shared/schedule.ts';
import { api } from '../api.ts';
import { downloadClip, downloadClips } from '../clip.ts';
import { onConnect, onLive } from '../live.ts';
import { loadAccount } from '../session.ts';
import { formatPrice, planEmblem, priceLines } from '../site/pricing.ts';
import { avatar, displayName, type Person } from '../ui/avatar.ts';
import { ask, pickMany } from '../ui/ask.ts';
import { paintPreview, startPreview } from '../ui/preview.ts';
import { bindThemeToggle } from '../ui/theme.ts';

// The admin area (/admin, superadmins only: the Worker serves these pages to nobody else, and
// checks the role again on every /api/admin request). One script for its pages, told apart by
// <body data-view>: the overview, the users and one user, the plans, the log, the emails, the publishing, the messages. Lists are
// filtered, sorted and paged by the server; this page only draws what it gets. The look is
// src/console.css; the sidebar is the admin:nav partial.

const $ = <T extends HTMLElement>(selector: string) => document.querySelector(selector) as T;
const root = $('#view');
const view = document.body.dataset.view ?? 'overview';
/** The signed-in superadmin, once loaded (Start): the plans' Preview buttons need its id. */
let me: AccountResponse;

// An end date is the end of a day in UTC (endOfDay), so it is shown in UTC; a moment (joined, last
// sign-in, a change) is shown in the viewer's own time.
const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

type Child = string | Node | null | undefined | false;

/** An element with a class, and its children (strings become text). */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((c): c is string | Node => c !== null && c !== undefined && c !== false));
  return node;
}

/** Line icons on a 24 px grid; console.css sets their size, stroke and colour. */
const ICONS = {
  plus: 'M12 5v14M5 12h14',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  edit: 'M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4',
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
  close: 'M6 6l12 12M18 6 6 18',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  archive: 'M3 4h18v4H3ZM5 8v12h14V8M10 12h4',
  restore: 'M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5M3.5 3.5v5h5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  download: 'M12 4v11M7 10.5l5 5 5-5M5 19.5h14',
  mail: 'M3 6h18v12H3ZM3 7l9 6 9-6',
  pause: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM10 9v6M14 9v6',
  play: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM10 8.5l5 3.5-5 3.5Z',
  eye: 'M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  card: 'M3 6h18v12H3ZM3 10h18M7 15h4',
  shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6Z',
  layers: 'M12 3 2 8l10 5 10-5ZM2 13l10 5 10-5',
  alert: 'M12 3 2 20h20ZM12 10v4M12 17h.01',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  terminal: 'M4 17l6-5-6-5M12 19h8',
} as const;

function icon(name: keyof typeof ICONS): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

function button(label: Child | Child[], className: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', `button small ${className}`.trim(), ...(Array.isArray(label) ? label : [label]));
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** A round button with only an icon: what it does is its label, read out and shown on hover. */
function iconButton(name: keyof typeof ICONS, label: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', 'icon-button small', icon(name));
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

function link(href: string, text: Child | Child[], className = ''): HTMLAnchorElement {
  return Object.assign(el('a', className, ...(Array.isArray(text) ? text : [text])), { href });
}

let toastTimer = 0;
function flash(message: string, kind: 'ok' | 'error' | 'info' = 'info'): void {
  const toast = $('#toast');
  toast.dataset.kind = kind;
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.hidden = true), 6000);
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Runs a change; says how it went. Resolves false when it failed (the message is already shown). */
async function act(work: () => Promise<unknown>, done: string): Promise<boolean> {
  try {
    await work();
    flash(done, 'ok');
    return true;
  } catch (err) {
    flash(errorText(err), 'error');
    return false;
  }
}

const day = (iso: string | null) => (iso ? dayFormat.format(new Date(iso)) : '—');
const date = (iso: string | null) => (iso ? dateFormat.format(new Date(iso)) : '—');
const when = (iso: string | null) => (iso ? timeFormat.format(new Date(iso)) : 'never');
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** How an account was made (migrations/0028), on its page in the admin area. */
const SIGNUP_VIA: Record<SignupVia, string> = {
  email: 'With an email address and a password',
  google: 'With Google',
  terminal: 'In the terminal (npm run admin)',
};
/** The same, short, for a list's column, and as its filter offers it. */
const SIGNUP_SHORT: Record<SignupVia, string> = { email: 'Email', google: 'Google', terminal: 'Terminal' };
const SIGNUP_FILTER: Record<SignupVia, string> = { email: 'With email', google: 'With Google', terminal: 'In the terminal' };
/** Google's own G (its brand colours, as the sign-in button draws it), so an account made with Google reads at a glance in a list. */
function googleMark(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('aria-hidden', 'true');
  for (const [fill, d] of [
    ['#EA4335', 'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z'],
    ['#4285F4', 'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z'],
    ['#FBBC05', 'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z'],
    ['#34A853', 'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z'],
  ]) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    // Inline, so the console's rule for its line icons (no fill, a stroke) leaves the colours alone.
    path.style.fill = fill;
    path.style.stroke = 'none';
    svg.append(path);
  }
  return svg;
}
/** How an account was made, as a mark and words: Google's G, a letter for the form, a prompt for the terminal. */
const signupMark = (u: AdminUser, words = SIGNUP_SHORT[u.signupVia]) =>
  el('span', `signup-via ${u.signupVia}`, u.signupVia === 'google' ? googleMark() : icon(u.signupVia === 'terminal' ? 'terminal' : 'mail'), words);
/** How it can sign in now, which can differ from how it was made: a form account tied to Google since, a Google one that set a password. */
const signsInWith = (u: AdminUser) => (u.google && u.hasPassword ? 'Google or its password' : u.google ? 'Google only' : u.hasPassword ? 'Its password' : 'Nothing yet: it needs a password reset');

const STATUS_LABELS: Record<UserStatus, string> = { active: 'Active', canceled: 'Canceled', expired: 'Ended', suspended: 'Suspended' };

function statusPill(status: UserStatus): HTMLElement {
  return el('span', `pill ${status}`, STATUS_LABELS[status]);
}

function tag(text: string, accent = false): HTMLElement {
  return el('span', accent ? 'tag accent' : 'tag', text);
}

/**
 * The account's initial on one of the two balls' colours, by its id, so a list of accounts has
 * the video's two teams in it. Both deepened until white on them reads (4.9:1 and 5.1:1).
 */
/** A page's head: its title, a line on what it is for, and its actions on the right. */
function viewHead(title: Child | Child[], text: string | null, ...actions: Child[]): HTMLElement {
  return el(
    'header',
    'view-head',
    el('div', 'titles', el('h1', '', ...(Array.isArray(title) ? title : [title])), text ? el('p', '', text) : null),
    actions.some(Boolean) ? el('div', 'row-actions', ...actions) : null,
  );
}

function cardHead(title: Child | Child[], ...extra: Child[]): HTMLElement {
  return el('div', 'card-head', el('h2', '', ...(Array.isArray(title) ? title : [title])), ...extra);
}

function table(head: (string | HTMLTableCellElement)[], rows: HTMLTableRowElement[], empty: string, className = ''): HTMLElement {
  if (!rows.length) return el('p', 'empty', empty);
  const thead = el('thead', '', el('tr', '', ...head.map((h) => (typeof h === 'string' ? el('th', '', h) : h))));
  return el('div', 'table-scroll', el('table', `data ${className}`.trim(), thead, el('tbody', '', ...rows)));
}

function row(...cells: Child[]): HTMLTableRowElement {
  return el('tr', '', ...cells.map((c) => (c instanceof HTMLTableCellElement ? c : el('td', '', c))));
}

function cell(className: string, ...children: Child[]): HTMLTableCellElement {
  return el('td', className, ...children);
}

function pager(page: number, pageSize: number, total: number, go: (page: number) => void): HTMLElement {
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  const prev = iconButton('left', 'Previous page', () => go(page - 1));
  const next = iconButton('right', 'Next page', () => go(page + 1));
  prev.disabled = page <= 1;
  next.disabled = to >= total;
  return el('div', 'pager', el('span', '', `${from}–${to} of ${total.toLocaleString('en-US')}`), prev, next);
}

/** How much of `of` is used, as a bar: a plan's accounts, on the overview. */
function meter(label: Child[], value: string, used: number, of: number, note: string | null = null): HTMLElement {
  const bar = el('div', 'meter-bar', el('i'));
  bar.style.setProperty('--fill', `${of > 0 ? Math.min(100, (used / of) * 100) : 0}%`);
  bar.setAttribute('aria-hidden', 'true');
  return el('div', 'meter', el('div', 'meter-label', el('span', '', ...label), el('strong', '', value)), bar, note ? el('small', '', note) : null);
}

/** The plan column: a superadmin is on none, since it has every feature whatever its plan (worker/admin.ts ACCOUNTS). */
function planOf(u: AdminUser): string {
  return u.role === 'superadmin' ? 'Everything' : (u.planName ?? '—');
}

/**
 * An account in a list, as the users' list draws it: its picture, its name with the address under
 * it, or the address alone when it has no name (and in the log, whose rows carry only the address).
 */
function person(u: Person): HTMLElement {
  const email = u.email ?? `account ${u.id} (deleted)`;
  return el('div', 'person', avatar({ ...u, email }), u.email ? el('div', 'person-names', ...nameAndEmail(u)) : el('span', '', email));
}

/** A person's name with the address under it, or the address alone when the account has no name. */
function nameAndEmail(u: Person): Child[] {
  const named = Boolean(u.firstName || u.lastName);
  return [link(`/admin/user?id=${u.id}`, displayName(u)), named ? el('small', 'person-email', u.email ?? '') : null];
}

// ── Overview ──────────────────────────────────────────────────────────────

async function overview(): Promise<void> {
  const [o, recent, newest] = await Promise.all([
    api<AdminOverview>('GET', '/api/admin/overview'),
    api<LogResponse>('GET', '/api/admin/log?page=1'),
    api<AdminUsersResponse>('GET', '/api/admin/users?sort=joined&dir=desc'),
    loadPlanNames(),
  ]);
  const kpi = (label: string, value: number, alert = false) => el('div', alert && value > 0 ? 'kpi alert' : 'kpi', el('span', '', label), el('strong', '', value.toLocaleString('en-US')));

  const plans = el(
    'section',
    'card',
    cardHead('Plans', link('/admin/plans', 'Edit the plans', 'card-link')),
    el(
      'div',
      'meters',
      ...o.plans.map((p) =>
        meter(
          [p.name, p.archived ? ' ' : null, p.archived ? tag('archived') : null],
          `${count(p.inForce, 'account')} now`,
          p.inForce,
          o.users.total,
          p.subscribers === p.inForce ? null : `${count(p.subscribers, 'subscription')} name it, ended ones included`,
        ),
      ),
      // Superadmins have every feature and are on no plan: their own bar, last, so the bars add up to every account.
      o.users.superadmins ? meter(['Superadmin ', tag('every feature')], `${count(o.users.superadmins, 'account')} now`, o.users.superadmins, o.users.total, null) : null,
    ),
    el('p', 'card-text', 'A subscription stops being in force when its end date passes, or at once when it is canceled without one; the account is then on the default plan.'),
  );

  const changes = el(
    'section',
    'card flush',
    cardHead('Latest changes', link('/admin/log', 'The whole log', 'card-link')),
    recent.entries.length ? el('ol', 'log-list compact', ...recent.entries.slice(0, 6).map((e) => logItem(e, true))) : el('p', 'empty', 'Nothing has changed yet.'),
  );

  const accounts = el(
    'section',
    'card flush',
    cardHead('Newest accounts', link('/admin/users', 'Every account', 'card-link')),
    table(
      ['Account', 'Plan', 'Status', 'Signed up', 'Joined'],
      newest.users.slice(0, 6).map((u) => row(person(u), planOf(u), statusPill(u.status), el('td', '', signupMark(u)), cell('quiet', date(u.createdAt)))),
      'Nobody has signed up yet.',
    ),
  );

  root.replaceChildren(
    viewHead('Overview', 'Who has signed up, which plans they are on, and what changed last.'),
    el(
      'section',
      'kpis',
      kpi('Accounts', o.users.total),
      kpi('New in 7 days', o.users.last7),
      kpi('New in 30 days', o.users.last30),
      kpi('With Google', o.users.google),
      kpi('Suspended', o.users.suspended, true),
      kpi('Videos saved', o.videos),
    ),
    el('div', 'columns', plans, changes),
    accounts,
  );
}

// ── Subscribers: the newsletter's list ────────────────────────────────────

const SUBSCRIBER_LABELS: Record<SubscriberStatus, string> = { subscribed: 'Subscribed', pending: 'Waiting', unsubscribed: 'Unsubscribed' };
/** The pill's colour by status, as the accounts' pills have theirs. */
const SUBSCRIBER_PILLS: Record<SubscriberStatus, string> = { subscribed: 'active', pending: 'canceled', unsubscribed: 'expired' };
const SOURCE_LABELS: Record<SubscriberSource, string> = { footer: 'The footer', signup: 'Sign-up', account: 'Account page' };

/**
 * The Subscribers page (docs/accounts-and-billing.md §13): who asked for the news by email, from
 * where, where each stands and whether Resend has it; the footer's confirmation switch and the Resend
 * segment; Sync with Resend; the CSV; and how to send a newsletter, written where it is done.
 */
async function subscribers(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const state = { q: params.get('q') ?? '', status: params.get('status') ?? '', page: Math.max(1, Number(params.get('page')) || 1) };
  let data: SubscribersResponse;

  const search = Object.assign(el('input'), { type: 'search', name: 'q', placeholder: 'Search by email', value: state.q, spellcheck: false });
  search.setAttribute('aria-label', 'Search by email');
  const status = el('select', '', Object.assign(el('option', '', 'Any status'), { value: '' }), ...SUBSCRIBER_STATUSES.map((s) => Object.assign(el('option', '', SUBSCRIBER_LABELS[s]), { value: s })));
  status.setAttribute('aria-label', 'Status');
  status.value = state.status;
  const kpis = el('section', 'kpis');
  const settings = el('section', 'card');
  const results = el('section', 'card flush results');
  const exportLink = link('/api/admin/subscribers/export', [icon('download'), 'Export CSV'], 'button ghost');
  exportLink.setAttribute('download', '');
  root.replaceChildren(
    viewHead('Subscribers', 'Who asked for BounceReel’s news by email: from the footer, the sign-up page or the account page.', exportLink),
    kpis,
    settings,
    el('div', 'filters', el('label', 'search', icon('search'), search), status),
    results,
    el(
      'section',
      'card',
      cardHead('Sending a newsletter'),
      el(
        'ol',
        'news-steps',
        el('li', '', 'Press Sync with Resend above, so Resend has everyone subscribed and BounceReel knows who left from a Broadcast.'),
        el('li', '', 'In Resend, make a Broadcast to the segment whose id is above, from hello@bouncereel.com.'),
        el('li', '', 'Put the unsubscribe link at its foot, always: ', el('code', '', '{{{RESEND_UNSUBSCRIBE_URL}}}'), '. Resend also adds the one-click unsubscribe header for the inbox.'),
        el('li', '', 'Send yourself a test first, then send.'),
      ),
    ),
  );

  const drawSettings = () => {
    const s = data.settings;
    const confirm = Object.assign(el('input'), { type: 'checkbox', checked: s.confirm });
    confirm.setAttribute('role', 'switch');
    confirm.setAttribute('aria-label', 'Ask for a confirmation by mail');
    confirm.addEventListener('change', async () => {
      confirm.disabled = true;
      const ok = await act(async () => {
        data = await api<SubscribersResponse>('PUT', '/api/admin/newsletter', { confirm: confirm.checked });
      }, confirm.checked ? 'The footer asks for a confirmation by mail now.' : 'The footer puts an address on the list at once now, with a welcome.');
      if (!ok) confirm.checked = !confirm.checked;
      confirm.disabled = false;
      draw();
    });
    const segment = Object.assign(el('input'), { type: 'text', name: 'segment', value: s.segmentId ?? '', placeholder: 'The segment’s id, from Resend', spellcheck: false, autocomplete: 'off' });
    segment.setAttribute('aria-label', 'Resend segment id');
    const saveSegment = button('Save', 'ghost', async () => {
      const ok = await act(async () => {
        data = await api<SubscribersResponse>('PUT', '/api/admin/newsletter', { segmentId: segment.value.trim() || null });
      }, segment.value.trim() ? 'The segment is saved: subscribers go there.' : 'No segment: nothing goes to Resend.');
      if (ok) draw();
    });
    const sync = button([icon('restore'), 'Sync with Resend'], 'ghost', async () => {
      sync.disabled = true;
      try {
        const result = await api<SyncResponse>('POST', '/api/admin/subscribers/sync');
        data = result;
        const parts = [`${count(result.sent, 'address', 'addresses')} sent to Resend`];
        if (result.unsubscribedThere) parts.push(`${count(result.unsubscribedThere, 'address', 'addresses')} unsubscribed there, now off the list`);
        if (result.failed) parts.push(`${result.failed} refused (see the list)`);
        if (result.unsynced) parts.push(`${result.unsynced} left: press again`);
        flash(`${parts.join('; ')}.`, result.failed ? 'error' : 'ok');
      } catch (err) {
        flash(errorText(err), 'error');
      }
      draw();
    });
    sync.disabled = !s.mail || !s.segmentId;
    settings.replaceChildren(
      cardHead('Settings'),
      el(
        'dl',
        'facts',
        el('dt', '', 'Mail'),
        el('dd', '', s.mail ? 'On: welcomes and confirmations go out through Resend' : 'Off: no RESEND_API_KEY, so nothing is sent'),
        el('dt', '', 'Resend segment'),
        el('dd', 'news-segment', segment, saveSegment),
        el('dt', '', 'Confirmation'),
        el('dd', '', el('label', 'switch', confirm, el('span', '', 'The footer asks for a confirmation by mail before an address is on the list'))),
        el('dt', '', 'At Resend'),
        el('dd', '', data.unsynced ? `${count(data.unsynced, 'subscribed address', 'subscribed addresses')} not there yet` : 'Everyone subscribed is there', ' ', sync),
      ),
      el('p', 'card-text', 'Off, someone who subscribes in the footer is on the list at once and gets a welcome that says how to leave. On, they get a mail to confirm first. Sign-ups and the account page never ask: the address is confirmed with the account.'),
    );
  };

  const drawList = () => {
    const kpi = (label: string, value: number) => el('div', 'kpi', el('span', '', label), el('strong', '', value.toLocaleString('en-US')));
    kpis.replaceChildren(kpi('Subscribed', data.counts.subscribed), kpi('Waiting', data.counts.pending), kpi('Unsubscribed', data.counts.unsubscribed));
    const rows = data.subscribers.map((s) => {
      const remove = iconButton('trash', `Delete ${s.email} from the list`, async () => {
        if (!(await ask({ title: `Delete ${s.email}?`, text: 'The address goes from the list and from Resend, with no record that it was ever on it. For someone who asks to be forgotten; to stop the news, they unsubscribe.', yes: 'Delete it', danger: true }))) return;
        const ok = await act(() => api('DELETE', `/api/admin/subscribers/${s.id}`), `${s.email} is deleted from the list.`);
        if (ok) void load();
      });
      const resend = s.syncError ? el('span', 'news-sync error', s.syncError) : s.syncedAt ? el('span', 'news-sync', `Synced ${date(s.syncedAt)}`) : el('span', 'news-sync quiet', s.status === 'subscribed' ? 'Not yet' : '—');
      return row(
        cell('', s.accountId ? link(`/admin/user?id=${s.accountId}`, s.email) : s.email),
        el('span', `pill ${SUBSCRIBER_PILLS[s.status]}`, SUBSCRIBER_LABELS[s.status]),
        cell('quiet', SOURCE_LABELS[s.source]),
        cell('quiet', date(s.createdAt)),
        cell('', resend),
        cell('num', remove),
      );
    });
    results.replaceChildren(
      table(['Address', 'Status', 'From', 'Subscribed', 'Resend', ''], rows, state.q || state.status ? 'No address matches.' : 'Nobody has subscribed yet.', 'wide'),
      pager(data.page, data.pageSize, data.total, (page) => ((state.page = page), void load())),
    );
  };
  const draw = () => {
    drawSettings();
    drawList();
  };

  const load = async () => {
    const query = new URLSearchParams();
    if (state.q) query.set('q', state.q);
    if (state.status) query.set('status', state.status);
    if (state.page > 1) query.set('page', String(state.page));
    history.replaceState(null, '', `${location.pathname}${query.size ? `?${query}` : ''}`);
    results.setAttribute('aria-busy', 'true');
    try {
      data = await api<SubscribersResponse>('GET', `/api/admin/subscribers?${query}`);
      draw();
    } catch (err) {
      results.replaceChildren(el('p', 'empty', `The list could not be loaded: ${errorText(err)}.`));
    } finally {
      results.removeAttribute('aria-busy');
    }
  };
  let typing = 0;
  search.addEventListener('input', () => {
    window.clearTimeout(typing);
    typing = window.setTimeout(() => ((state.q = search.value.trim()), (state.page = 1), void load()), 250);
  });
  status.addEventListener('change', () => ((state.status = status.value), (state.page = 1), void load()));
  await load();
}

// ── Users ─────────────────────────────────────────────────────────────────

async function users(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const state = {
    q: params.get('q') ?? '',
    plan: params.get('plan') ?? '',
    status: params.get('status') ?? '',
    via: params.get('via') ?? '',
    sort: (params.get('sort') as UserSort | null) ?? 'joined',
    dir: params.get('dir') === 'asc' ? 'asc' : 'desc',
    page: Math.max(1, Number(params.get('page')) || 1),
  };
  const { plans } = await api<AdminPlansResponse>('GET', '/api/admin/plans');

  const search = Object.assign(el('input'), { type: 'search', name: 'q', placeholder: 'Search by email', value: state.q, spellcheck: false });
  search.setAttribute('aria-label', 'Search by email');
  const plan = el('select', '', Object.assign(el('option', '', 'Every plan'), { value: '' }), ...plans.map((p) => Object.assign(el('option', '', p.name), { value: String(p.id) })));
  plan.setAttribute('aria-label', 'Plan');
  plan.value = state.plan;
  const status = el('select', '', Object.assign(el('option', '', 'Any status'), { value: '' }), ...(Object.keys(STATUS_LABELS) as UserStatus[]).map((s) => Object.assign(el('option', '', STATUS_LABELS[s]), { value: s })));
  status.setAttribute('aria-label', 'Status');
  status.value = state.status;
  const via = el('select', '', Object.assign(el('option', '', 'Any sign-up'), { value: '' }), ...SIGNUP_VIAS.map((v) => Object.assign(el('option', '', SIGNUP_FILTER[v]), { value: v })));
  via.setAttribute('aria-label', 'Signed up');
  via.value = state.via;
  const results = el('section', 'card flush results');
  const total = el('p', '', '\u00a0');
  const head = viewHead('Users', null);
  head.querySelector('.titles')!.append(total);
  root.replaceChildren(head, el('div', 'filters', el('label', 'search', icon('search'), search), plan, status, via), results);

  const load = async () => {
    const query = new URLSearchParams();
    // Only what differs from the defaults goes in the address, so it stays short to share.
    const defaults: Record<string, unknown> = { q: '', plan: '', status: '', via: '', sort: 'joined', dir: 'desc', page: 1 };
    for (const [key, value] of Object.entries(state)) if (value !== defaults[key]) query.set(key, String(value));
    history.replaceState(null, '', `${location.pathname}${query.size ? `?${query}` : ''}`);
    results.setAttribute('aria-busy', 'true');
    try {
      const data = await api<AdminUsersResponse>('GET', `/api/admin/users?${query}`);
      const filtered = state.q || state.plan || state.status || state.via;
      total.textContent = filtered ? `${count(data.total, 'account')} match.` : `${count(data.total, 'account')} in all.`;
      results.replaceChildren(usersTable(data, state, load), pager(data.page, data.pageSize, data.total, (page) => ((state.page = page), void load())));
    } catch (err) {
      results.replaceChildren(el('p', 'empty', `Users could not be loaded: ${errorText(err)}.`));
    } finally {
      results.removeAttribute('aria-busy');
    }
  };
  let typing = 0;
  search.addEventListener('input', () => {
    window.clearTimeout(typing);
    typing = window.setTimeout(() => ((state.q = search.value.trim()), (state.page = 1), void load()), 250);
  });
  plan.addEventListener('change', () => ((state.plan = plan.value), (state.page = 1), void load()));
  status.addEventListener('change', () => ((state.status = status.value), (state.page = 1), void load()));
  via.addEventListener('change', () => ((state.via = via.value), (state.page = 1), void load()));
  await load();
}

function usersTable(data: AdminUsersResponse, state: { sort: UserSort; dir: string; page: number }, reload: () => Promise<void>): HTMLElement {
  if (!data.users.length) return el('p', 'empty', 'No account matches.');
  const header = (key: UserSort | null, label: string, className = '') => {
    const th = el('th', className);
    if (!key) {
      th.textContent = label;
      return th;
    }
    const b = el('button', '', label);
    b.type = 'button';
    b.addEventListener('click', () => {
      // A new column starts the way it is most often wanted: A to Z, newest, most.
      state.dir = state.sort === key ? (state.dir === 'asc' ? 'desc' : 'asc') : key === 'email' || key === 'plan' || key === 'endsAt' ? 'asc' : 'desc';
      state.sort = key;
      state.page = 1;
      void reload();
    });
    if (state.sort === key) th.setAttribute('aria-sort', state.dir === 'asc' ? 'ascending' : 'descending');
    th.append(b);
    return th;
  };
  const head = [
    header('email', 'Account'),
    header('plan', 'Plan'),
    header(null, 'Status'),
    header('endsAt', 'Ends'),
    header('joined', 'Joined'),
    header('lastLogin', 'Last sign-in'),
    header('videos', 'Videos', 'num'),
    header(null, 'Signed up'),
    header(null, 'Email'),
  ];
  const rows = data.users.map((u: AdminUser) =>
    row(
      el('td', '', el('div', 'person', avatar(u), el('div', 'person-names', ...nameAndEmail(u)), u.role === 'superadmin' ? tag('superadmin', true) : null)),
      planOf(u),
      statusPill(u.status),
      cell('quiet', day(u.endsAt)),
      cell('quiet', date(u.createdAt)),
      cell('quiet', u.lastLoginAt ? date(u.lastLoginAt) : 'never'),
      cell('num', String(u.videos)),
      el('td', '', signupMark(u)),
      cell('quiet', u.verified ? 'Confirmed' : 'Not yet'),
    ),
  );
  return table(head, rows, 'No account matches.', 'wide');
}

// ── One user ──────────────────────────────────────────────────────────────

/**
 * What Paddle charges, apart from the plan set here: a hand edit changes the plan the account has,
 * never Paddle's subscription, which is cancelled or refunded in Paddle's dashboard.
 */
function paddleLine(p: PaddleStanding): string {
  const status = { active: 'active', trialing: 'in its trial', past_due: 'a payment failed and Paddle is retrying', paused: 'paused', canceled: 'canceled' }[p.status];
  const price = p.price && p.interval ? `, ${formatPrice({ amount: p.price.amount, currency: p.price.currency, interval: p.interval, yearly: null })} a ${p.interval}` : '';
  const next = p.change ? `; set to ${p.change.action === 'pause' ? 'pause' : 'end'} on ${day(p.change.at)}` : p.nextBilledAt ? `; next charge ${day(p.nextBilledAt)}` : '';
  const live = p.status === 'active' || p.status === 'trialing' || p.status === 'past_due';
  return `Paddle: ${status}${price}${next}.${live ? ' Changing the plan here does not change what Paddle charges: cancel or refund in Paddle’s dashboard.' : ''}`;
}

/** A date input's value as the end of that day, UTC: "until 31 Dec" includes 31 Dec. */
function endOfDay(value: string): string | null {
  return value ? `${value}T23:59:59.999Z` : null;
}

async function user(): Promise<void> {
  const id = Number(new URLSearchParams(location.search).get('id'));
  if (!Number.isSafeInteger(id) || id < 1) {
    root.replaceChildren(viewHead('No account named', 'Pick one on the Users page.'), link('/admin/users', 'Every account', 'card-link'));
    return;
  }
  const [data, { plans }] = await Promise.all([api<AdminUserResponse>('GET', `/api/admin/users/${id}`), api<AdminPlansResponse>('GET', '/api/admin/plans')]);
  planNames = new Map(plans.map((p) => [p.id, p.name]));
  const u = data.user;
  const sub = data.subscription;
  document.title = `${u.email} · Admin · BounceReel`;
  const reload = () => void user();

  // The subscription: plan, end date, status, all saved together.
  const planSelect = el(
    'select',
    '',
    ...plans
      .filter((p) => !p.archivedAt || p.id === sub?.planId)
      .map((p) => Object.assign(el('option', '', `${p.name}${p.archivedAt ? ' (archived)' : ''}`), { value: String(p.id) })),
  );
  planSelect.value = String(sub?.planId ?? '');
  const ends = el('input');
  ends.setAttribute('type', 'date');
  ends.value = sub?.endsAt ? sub.endsAt.slice(0, 10) : '';
  const statusSelect = el('select', '', ...SUBSCRIPTION_STATUSES.map((s) => Object.assign(el('option', '', s === 'active' ? 'Active' : 'Canceled'), { value: s })));
  statusSelect.value = sub?.status ?? 'active';
  const save = button('Save the subscription', '', () =>
    void act(
      () => api('PUT', `/api/admin/users/${id}/subscription`, { planId: Number(planSelect.value), endsAt: endOfDay(ends.value), status: statusSelect.value }),
      'Subscription saved',
    ).then((ok) => ok && reload()),
  );
  const subscription = el(
    'section',
    'card',
    cardHead('Subscription', sub ? statusPill(sub.status) : null),
    el(
      'p',
      'card-text',
      sub
        ? `${sub.planName}${sub.endsAt ? `, until ${day(sub.endsAt)}` : ', with no end date'}. Set ${sub.source === 'manual' ? 'by hand' : `by ${sub.source}`}, last changed ${when(sub.updatedAt)}.`
        : 'No subscription.',
    ),
    ...(sub?.paddle ? [el('p', 'card-text', paddleLine(sub.paddle))] : []),
    el(
      'div',
      'form-row',
      el('label', 'field', el('span', '', 'Plan'), planSelect),
      el('label', 'field', el('span', '', 'Ends'), ends, el('small', '', 'Empty: no end date')),
      el('label', 'field', el('span', '', 'Status'), statusSelect),
    ),
    el(
      'div',
      'row-actions',
      save,
      button('Clear the end date', 'ghost', () => ((ends.value = ''), save.click())),
      sub?.status === 'active'
        ? button('Cancel the subscription', 'ghost', async () => {
            const text = sub.endsAt ? `${u.email} keeps ${sub.planName} until ${day(sub.endsAt)}.` : `${u.email} moves to the default plan now.`;
            if (await ask({ title: 'Cancel the subscription?', text, yes: 'Cancel it', no: 'Keep it', danger: true })) {
              statusSelect.value = 'canceled';
              save.click();
            }
          })
        : button('Make it active again', 'ghost', () => ((statusSelect.value = 'active'), save.click())),
    ),
  );
  // A superadmin has every feature whatever its subscription names: no plan to set, in place of the form.
  const everything = el('section', 'card', cardHead('Plan'), el('p', 'card-text', 'Everything: a superadmin has every feature, whatever the plan, so there is none to set.'));

  // The account: what it is, suspend, a password mail.
  const account = el(
    'section',
    'card',
    cardHead('Account'),
    el(
      'dl',
      'facts',
      el('dt', '', 'Joined'),
      el('dd', '', when(u.createdAt)),
      el('dt', '', 'Signed up'),
      el('dd', '', signupMark(u, SIGNUP_VIA[u.signupVia])),
      el('dt', '', 'Signs in with'),
      el('dd', '', signsInWith(u)),
      el('dt', '', 'Last sign-in'),
      el('dd', '', when(u.lastLoginAt)),
      el('dt', '', 'Email'),
      el('dd', '', u.verified ? 'Confirmed' : 'Not confirmed yet'),
      el('dt', '', 'Videos'),
      el('dd', '', String(u.videos)),
      el('dt', '', 'Role'),
      el('dd', '', u.role === 'superadmin' ? 'Superadmin: every feature, whatever the plan' : 'User'),
      u.suspendedAt ? el('dt', '', 'Suspended') : null,
      u.suspendedAt ? el('dd', '', `Since ${when(u.suspendedAt)}`) : null,
    ),
    el(
      'div',
      'row-actions',
      u.suspendedAt
        ? button([icon('play'), 'Unsuspend'], 'ghost', () => void act(() => api('POST', `/api/admin/users/${id}/unsuspend`), 'Unsuspended').then((ok) => ok && reload()))
        : button([icon('pause'), 'Suspend'], 'ghost', async () => {
            if (await ask({ title: `Suspend ${u.email}?`, text: 'It is signed out everywhere and cannot sign in until unsuspended.', yes: 'Suspend', danger: true })) {
              void act(() => api('POST', `/api/admin/users/${id}/suspend`), 'Suspended').then((ok) => ok && reload());
            }
          }),
      button([icon('mail'), 'Send a password reset'], 'ghost', async () => {
        try {
          const { mail } = await api<{ mail: MailResult }>('POST', `/api/admin/users/${id}/reset`);
          flash(mail === 'sent' ? `A password link is on its way to ${u.email}` : mail === 'off' ? 'Mail is off (no RESEND_API_KEY): locally, the link is in the server log' : 'The mail could not be sent: see the log', mail === 'sent' ? 'ok' : mail === 'off' ? 'info' : 'error');
        } catch (err) {
          flash(errorText(err), 'error');
        }
      }),
    ),
  );

  // Deleting, with the address typed out.
  const confirmInput = Object.assign(el('input'), { type: 'text', placeholder: u.email, spellcheck: false, autocomplete: 'off' });
  const remove = button([icon('trash'), 'Delete the account'], 'danger', async () => {
    if (!(await ask({ title: `Delete ${u.email}?`, text: 'Its videos and links go too. This cannot be undone.', yes: 'Delete the account', danger: true }))) return;
    if (await act(() => api('DELETE', `/api/admin/users/${id}`, { confirm: confirmInput.value }), `${u.email} deleted`)) location.assign('/admin/users');
  });
  remove.disabled = true;
  confirmInput.addEventListener('input', () => (remove.disabled = confirmInput.value.trim().toLowerCase() !== u.email.toLowerCase()));
  const danger = el(
    'section',
    'card danger-zone',
    cardHead('Delete the account'),
    el('p', 'card-text', 'The account, its videos and their links go at once; the change log keeps its lines. This cannot be undone.'),
    el('div', 'danger-inline', el('label', 'field', el('span', '', `Type ${u.email} to confirm`), confirmInput), remove),
  );

  const changes = el(
    'section',
    'card flush',
    cardHead('History'),
    data.history.length ? el('ol', 'log-list compact', ...data.history.map((e) => logItem(e, true))) : el('p', 'empty', 'No changes yet.'),
  );
  const videos = el(
    'section',
    'card flush',
    cardHead(['Videos ', tag('read only')]),
    table(
      ['Recorded', 'Video', 'Length', 'Links'],
      data.videos.map((v) => row(cell('quiet', when(v.recordedAt)), v.title, cell('quiet', `${v.videoLength} s`), v.posts.map((p) => p.platform).join(', ') || '—')),
      'No videos.',
    ),
  );

  // From BounceReel Support: what the account gets beyond its plan, and a conversation with it. Both
  // reach its open pages the moment they are saved (worker/routes/inbox.ts).
  const support = u.role === 'superadmin' ? null : supportCards(id, u, data);

  root.replaceChildren(
    link('/admin/users', [icon('left'), 'Users'], 'back'),
    el(
      'header',
      'view-head',
      el(
        'div',
        'person',
        avatar(u, 'large'),
        el(
          'div',
          'titles',
          el('h1', '', displayName(u), statusPill(u.status), u.role === 'superadmin' ? tag('superadmin', true) : null),
          el('p', '', `${u.firstName || u.lastName ? `${u.email} · ` : ''}${u.role === 'superadmin' ? 'Every feature' : `On ${u.planName ?? 'no plan'}`}, joined ${date(u.createdAt)}`),
        ),
      ),
    ),
    el('div', 'columns wide-first', u.role === 'superadmin' ? everything : subscription, account),
    ...(support ? [support] : []),
    danger,
    changes,
    videos,
  );
}

/**
 * The account page's Support cards: Beyond the plan (extra room in the library, extra videos a day,
 * on top of what the plan gives, saved together and told to the account when it is more), and
 * Write to them (a conversation Support starts; the account answers while it is open), with the
 * conversations already had, each a link to it on the Messages page.
 */
function supportCards(id: number, u: AdminUserResponse['user'], data: AdminUserResponse): HTMLElement {
  const name = displayName(u);
  const extra = (label: string, plan: number | null, given: number, max: number, unit: string) => {
    const box = Object.assign(el('input'), { type: 'number', min: '0', max: String(max), step: '1', inputMode: 'numeric', value: String(given) });
    const note = el('small');
    const paint = () => {
      const n = Math.max(0, Math.floor(Number(box.value) || 0));
      note.textContent = plan === null ? `The plan has no limit here: nothing to add.` : `${count(plan + n, unit)} in all: the plan's ${plan.toLocaleString('en-US')}${n ? `, and ${n.toLocaleString('en-US')} from you` : ''}.`;
    };
    box.disabled = plan === null;
    box.addEventListener('input', paint);
    paint();
    return { box, field: el('label', 'field', el('span', '', label), el('span', 'extra-input', el('b', '', '+'), box), note) };
  };
  const library = extra('Extra room in the library', data.planLimits.library, data.extras.library, EXTRA_MAX.library, 'video');
  const perDay = extra('Extra videos a day', data.planLimits.perDay, data.extras.perDay, EXTRA_MAX.perDay, 'video');
  const give = button([icon('plus'), 'Save and tell them'], '', async () => {
    const next = { library: Math.max(0, Math.floor(Number(library.box.value) || 0)), perDay: Math.max(0, Math.floor(Number(perDay.box.value) || 0)) };
    const more = next.library > data.extras.library || next.perDay > data.extras.perDay;
    const ok = await act(() => api('PUT', `/api/admin/users/${id}/extras`, next), more ? `Saved: it is on ${name}’s screen now.` : 'Saved. Less than before is not sent as news.');
    if (ok) void user();
  });
  const beyond = el(
    'section',
    'card support-card',
    cardHead('Beyond the plan'),
    el('p', 'card-text', `On top of what ${data.subscription?.planName ?? 'the plan'} gives, for ${name} alone. More than before reaches them at once, from BounceReel Support.`),
    el('div', 'form-row', library.field, perDay.field),
    el('div', 'row-actions', give),
  );

  const subject = Object.assign(el('input'), { type: 'text', maxLength: 120, placeholder: 'A new game is in your studio' });
  const body = Object.assign(el('textarea'), { rows: 4, maxLength: 4000, placeholder: `Hi ${u.firstName || 'there'}, …` });
  const send = button([icon('mail'), 'Send'], '', async () => {
    try {
      const { threadId } = await api<{ threadId: number }>('POST', `/api/admin/users/${id}/threads`, { subject: subject.value, body: body.value });
      flash(`Sent: it is on ${name}’s screen now.`, 'ok');
      location.assign(`/admin/messages?thread=${threadId}`);
    } catch (err) {
      flash(errorText(err), 'error');
    }
  });
  const sync = () => (send.disabled = !subject.value.trim() || !body.value.trim());
  subject.addEventListener('input', sync);
  body.addEventListener('input', sync);
  sync();
  const past = data.threads.map((t) =>
    el(
      'li',
      '',
      link(`/admin/messages?thread=${t.id}`, [
        el('strong', '', t.subject),
        el('span', 'quiet', t.closedAt ? `Closed, ${date(t.closedAt)}` : `Open, last ${when(t.lastAt)}`),
        t.unread ? tag('new answer', true) : null,
      ]),
    ),
  );
  const write = el(
    'section',
    'card support-card',
    cardHead('Write to them'),
    el('p', 'card-text', `A conversation from BounceReel Support, in the middle of ${name}’s screen. They can answer until you close it, and cannot start one themselves.`),
    el('label', 'field', el('span', '', 'Subject'), subject),
    el('label', 'field', el('span', '', 'Message'), body),
    el('div', 'row-actions', send),
    past.length ? el('ul', 'thread-links', ...past) : null,
  );
  return el('div', 'columns', beyond, write);
}

// ── Messages ──────────────────────────────────────────────────────────────

/** The sidebar's count of conversations with an unread answer, kept live on every admin page (Start). */
function paintMessagesCount(n: number): void {
  const badge = document.getElementById('messages-count');
  if (!badge) return;
  badge.textContent = n > 99 ? '99+' : String(n);
  badge.hidden = n === 0;
}

const shortTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
/** A conversation's moment in the list: the hour today, else the day. */
const listTime = (iso: string) => (new Date(iso).toDateString() === new Date().toDateString() ? shortTime.format(new Date(iso)) : shortDay.format(new Date(iso)));

/**
 * The Messages page: Support's desk. Every conversation on the left, latest first, an unread answer
 * marked; the one open on the right, Support's messages on the right side as the account sees its
 * own, with the answer box, Close and Reopen. It follows the live connection: an answer arrives in
 * place, the list moves, the count in the sidebar with it.
 */
async function messages(): Promise<void> {
  let list = (await api<AdminThreadsResponse>('GET', '/api/admin/threads')).threads;
  let openId = Number(new URLSearchParams(location.search).get('thread')) || list[0]?.id || 0;
  let open: AdminThreadResponse['thread'] | null = null;
  const listBox = el('ul', 'desk-list');
  const pane = el('section', 'desk-thread');

  const paintList = () => {
    listBox.replaceChildren(
      ...list.map((t) => {
        const item = el(
          'button',
          `desk-item${t.id === openId ? ' current' : ''}${t.unread ? ' unread' : ''}`,
          avatar({ ...t.user, id: t.user.id }),
          el(
            'span',
            'desk-item-text',
            el('span', 'desk-item-top', el('strong', '', displayName({ ...t.user, id: t.user.id })), el('small', '', listTime(t.lastAt))),
            el('span', 'desk-item-subject', t.subject, t.closedAt ? el('em', '', 'Closed') : null),
            t.last ? el('span', 'desk-item-last', `${t.last.fromSupport ? 'You: ' : ''}${t.last.body}`) : null,
          ),
          t.unread ? el('i', 'desk-dot') : null,
        );
        item.type = 'button';
        item.addEventListener('click', () => void show(t.id));
        return el('li', '', item);
      }),
    );
    if (!list.length) listBox.replaceChildren(el('li', 'desk-empty', 'No conversation yet. Start one from an account’s page: Users, then the account, then Write to them.'));
  };

  const paintThread = () => {
    if (!open) {
      pane.replaceChildren(el('p', 'desk-none', list.length ? 'Pick a conversation.' : 'Conversations show here.'));
      return;
    }
    const t = open;
    const person = { ...t.user, id: t.user.id };
    const toggle = t.closedAt
      ? button([icon('restore'), 'Reopen'], 'ghost', () => void setClosed(false))
      : button([icon('check'), 'Close'], 'ghost', async () => {
          if (await ask({ title: 'Close this conversation?', text: `${displayName(person)} can no longer answer in it. You can reopen it later.`, yes: 'Close it' })) void setClosed(true);
        });
    const head = el(
      'header',
      'desk-head',
      avatar(person),
      el('div', 'desk-head-text', el('h2', '', t.subject), link(`/admin/user?id=${t.user.id}`, displayName(person), 'quiet')),
      t.closedAt ? tag('closed') : tag('open', true),
      toggle,
    );
    const bubbles = el(
      'ol',
      'bubbles desk-bubbles',
      ...t.messages.map((m) =>
        el('li', m.fromSupport ? 'bubble mine' : 'bubble them', el('p', '', m.body), el('small', '', `${m.fromSupport ? 'Support' : displayName(person)}, ${when(m.createdAt)}`)),
      ),
    );
    let foot: HTMLElement;
    if (t.closedAt) foot = el('p', 'thread-closed', `Closed ${when(t.closedAt)}. Reopen it to write again; ${displayName(person)} can answer then too.`);
    else {
      const box = Object.assign(el('textarea'), { rows: 2, maxLength: 4000, placeholder: `Write to ${displayName(person)} as BounceReel Support` });
      box.setAttribute('aria-label', 'Your message');
      const sendButton = button([icon('mail'), 'Send'], 'send', () => void sendMessage(box, sendButton));
      sendButton.disabled = true;
      box.addEventListener('input', () => {
        sendButton.disabled = !box.value.trim();
        box.style.height = 'auto';
        box.style.height = `${Math.min(200, box.scrollHeight)}px`;
      });
      box.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
          event.preventDefault();
          if (!sendButton.disabled) sendButton.click();
        }
      });
      foot = el('div', 'composer', box, sendButton);
    }
    pane.replaceChildren(head, bubbles, foot);
    bubbles.scrollTop = bubbles.scrollHeight;
  };

  const show = async (id: number) => {
    openId = id;
    history.replaceState(null, '', `/admin/messages?thread=${id}`);
    paintList();
    try {
      open = (await api<AdminThreadResponse>('GET', `/api/admin/threads/${id}`)).thread;
    } catch (err) {
      flash(errorText(err), 'error');
      return;
    }
    const row = list.find((t) => t.id === id);
    if (row) row.unread = false;
    paintList();
    paintThread();
  };

  const sendMessage = async (box: HTMLTextAreaElement, sendButton: HTMLButtonElement) => {
    const t = open;
    if (!t) return;
    sendButton.disabled = true;
    box.disabled = true;
    try {
      const { message } = await api<{ message: ThreadMessage }>('POST', `/api/admin/threads/${t.id}/messages`, { body: box.value });
      if (!t.messages.some((m) => m.id === message.id)) t.messages.push(message);
      touch(t.id, message);
      paintThread();
    } catch (err) {
      flash(errorText(err), 'error');
      box.disabled = false;
      sendButton.disabled = false;
    }
  };

  const setClosed = async (close: boolean) => {
    const t = open;
    if (!t) return;
    const ok = await act(() => api('POST', `/api/admin/threads/${t.id}/${close ? 'close' : 'reopen'}`), close ? 'Closed: they can no longer answer.' : 'Reopened: they can answer again.');
    if (!ok) return;
    t.closedAt = close ? new Date().toISOString() : null;
    const row = list.find((r) => r.id === t.id);
    if (row) row.closedAt = t.closedAt;
    paintList();
    paintThread();
  };

  /** A message in a conversation moves it to the top, with its last line. */
  const touch = (id: number, m: ThreadMessage) => {
    const row = list.find((t) => t.id === id);
    if (!row) return;
    row.lastAt = m.createdAt;
    row.last = { fromSupport: m.fromSupport, body: m.body.slice(0, 160) };
    list = [row, ...list.filter((t) => t !== row)];
    paintList();
  };

  onLive((event) => {
    if (event.type === 'message') {
      if (!list.some((t) => t.id === event.threadId)) {
        // A conversation started elsewhere: the list read again.
        void api<AdminThreadsResponse>('GET', '/api/admin/threads').then((r) => ((list = r.threads), paintList()));
        return;
      }
      if (open?.id === event.threadId) {
        if (!open.messages.some((m) => m.id === event.message.id)) {
          open.messages.push(event.message);
          paintThread();
        }
        // Read as it arrives, since it is on the screen: the server is told, the count follows.
        if (!event.message.fromSupport) void api('GET', `/api/admin/threads/${event.threadId}`).catch(() => undefined);
      } else if (!event.message.fromSupport) {
        const row = list.find((t) => t.id === event.threadId);
        if (row) row.unread = true;
      }
      touch(event.threadId, event.message);
    } else if (event.type === 'thread') {
      const row = list.find((t) => t.id === event.threadId);
      if (row) row.closedAt = event.closedAt;
      if (open?.id === event.threadId) {
        open.closedAt = event.closedAt;
        paintThread();
      }
      paintList();
    }
  });
  onConnect(() => {
    void api<AdminThreadsResponse>('GET', '/api/admin/threads').then((r) => {
      list = r.threads;
      paintList();
    });
  });

  root.replaceChildren(
    viewHead('Messages', 'Conversations BounceReel Support started. The account answers while one is open; close it when it is done. Start one from an account’s page.'),
    el('div', 'support-desk', el('aside', 'desk-side', listBox), pane),
  );
  paintList();
  if (openId) await show(openId);
  else paintThread();
}

// ── Plans ─────────────────────────────────────────────────────────────────

/** What the pricing page shows of a plan: its name, price, line and what it includes. */
interface Face {
  name: string;
  description: string;
  price: Price | null;
  features: Features;
  tone: PlanTone;
  badge: string | null;
}

/** The pricing page's tones, as the editor offers them. */
const TONE_LABELS: Record<PlanTone, string> = {
  plain: 'Plain: white, for the free plan',
  soft: 'Soft: a violet wash, a step up from free',
  bold: 'Bold: violet, the plan to point at',
  dark: 'Dark: the top plan',
};

/** A plan tile's classes: its tone, as src/site/pricing.ts gives the pricing page's card. */
function toneClass(tone: PlanTone): string {
  return tone === 'plain' ? '' : ` tone-${tone}`;
}

/** A plan as src/site/pricing.ts draws it: the same drawing, price (by the year, the page's default), list, tone and badge. */
function planFace(plan: Face, heading: 'h2' | 'h3', tags: Child[] = []): HTMLElement[] {
  const price = el('p', 'plan-price');
  let billed: string | null = null;
  if (plan.price) {
    const lines = priceLines(plan.price, 'year');
    price.append(lines.amount);
    if (lines.per) price.append(el('small', '', lines.per));
    billed = lines.note && `${lines.note}; ${formatPrice(plan.price)} by the month`;
  } else {
    price.classList.add('soon');
    price.textContent = 'Coming soon';
  }
  const list = el('ul', 'ticks', ...describeFeatures(plan.features).map((f) => el('li', f.included ? '' : 'no', f.text)));
  list.setAttribute('aria-label', `What ${plan.name || 'the plan'} includes`);
  const badge = plan.badge ? el('span', 'plan-badge', plan.badge) : null;
  // The billed line always, a space when there is none, so the tiles' rows line up as the pricing page's cards do.
  return [
    el('div', 'plan-top', planEmblem(plan.tone), el(heading, '', plan.name || 'Untitled plan'), badge, ...tags),
    price,
    el('p', 'plan-billed', billed ?? '\u00a0'),
    el('p', 'plan-desc', plan.description || '\u00a0'),
    list,
  ];
}

/** The editor's checkbox and the line beside it. */
function choice(name: string, label: string, checked: boolean): HTMLLabelElement {
  return el('label', 'choice', Object.assign(el('input'), { type: 'checkbox', name, checked }), el('span', '', label));
}

function toggle(name: string, label: string, note: string, checked: boolean): HTMLLabelElement {
  const input = Object.assign(el('input'), { type: 'checkbox', name, checked });
  input.setAttribute('role', 'switch');
  return el('label', 'toggle-row', el('span', '', label, el('small', '', note)), el('span', 'switch', input));
}

/** A new plan starts as the free plan does: the smallest that still makes a video, with the watermark. */
const NEW_PLAN: Features = {
  sounds: ['music', 'silent'],
  narrator: false,
  maxSeconds: 30,
  looks: ['paper'],
  powers: false,
  perDay: 1,
  library: 5,
  watermark: true,
  follow: false,
  allGames: false,
  games: [],
  chooseWinner: false,
  customText: false,
};

/** The editor's fields for one plan (or a new one), prices in the currency's major unit. */
function planForm(plan: AdminPlan | null): { form: HTMLFormElement; read: () => PlanBody } {
  const f = plan?.features ?? NEW_PLAN;
  const input = (name: string, value: string, attrs: Record<string, string | number | boolean> = {}): HTMLInputElement => {
    const node = el('input');
    // The type as an attribute, which the stylesheets' input[type='…'] rules look for.
    node.setAttribute('type', String(attrs.type ?? 'text'));
    Object.assign(node, attrs);
    node.name = name;
    node.value = value;
    return node;
  };
  const interval = el(
    'select',
    '',
    ...[...PRICE_INTERVALS, ''].map((i) => Object.assign(el('option', '', i ? `per ${i}` : 'once'), { value: i })),
  );
  interval.name = 'interval';
  interval.value = plan?.price ? (plan.price.interval ?? '') : 'month';
  const tone = el('select', '', ...PLAN_TONES.map((t) => Object.assign(el('option', '', TONE_LABELS[t]), { value: t })));
  tone.name = 'tone';
  tone.value = plan?.tone ?? 'plain';
  const field = (label: string, control: HTMLElement, hint = '') => el('label', 'field', el('span', '', label), control, hint ? el('small', '', hint) : null);
  const limit = (value: number | null) => (value === null ? '' : String(value));
  const form = el(
    'form',
    '',
    el(
      'fieldset',
      'form-section',
      el('legend', '', 'The plan'),
      field('Name', input('name', plan?.name ?? '', { required: true, maxLength: 60 })),
      field('Description', input('description', plan?.description ?? '', { maxLength: 300 }), 'One line under the price on the pricing page.'),
      el(
        'div',
        'form-row',
        field('Card', tone),
        field('Badge', input('badge', plan?.badge ?? '', { maxLength: 24, placeholder: 'Recommended' }), 'On the card’s corner; empty for none'),
      ),
      el('div', 'toggles', toggle('visible', 'On the pricing page', 'Hidden, it can still be given to someone on their page.', plan?.visible ?? true)),
    ),
    el(
      'fieldset',
      'form-section',
      el('legend', '', 'Price'),
      el(
        'div',
        'form-row',
        field('Amount', input('amount', plan?.price ? (plan.price.amount / 100).toFixed(2) : '', { inputMode: 'decimal', placeholder: '9.00' }), 'Empty: “Coming soon”'),
        field('Currency', input('currency', plan?.price?.currency ?? 'USD', { maxLength: 3 })),
        field('Billed', interval),
      ),
      field(
        'A year at once',
        input('yearly', plan?.price?.yearly != null ? (plan.price.yearly / 100).toFixed(2) : '', { inputMode: 'decimal', placeholder: '84.00' }),
        'With a monthly price: the price for a year paid at once, which the pricing page shows first, as a month. Empty: by the month alone.',
      ),
    ),
    el(
      'fieldset',
      'form-section',
      el('legend', '', 'Paddle'),
      el(
        'div',
        'form-row',
        field('Price id, by the month', input('paddleMonth', plan?.paddle.month ?? '', { placeholder: 'pri_…', spellcheck: false }), 'From Paddle → Catalog → the product → its monthly price'),
        field('Price id, by the year', input('paddleYear', plan?.paddle.year ?? '', { placeholder: 'pri_…', spellcheck: false }), 'Its yearly price; empty if it is not sold by the year'),
      ),
    ),
    el(
      'fieldset',
      'form-section',
      el('legend', '', 'Limits'),
      el(
        'div',
        'form-row',
        field('Videos a day', input('perDay', limit(f.perDay), { type: 'number', min: '1', placeholder: 'No limit' }), 'A new day starts at midnight UTC'),
        field('Longest video', input('maxSeconds', String(f.maxSeconds), { type: 'number', min: String(MIN_VIDEO_SECONDS), max: String(MAX_VIDEO_SECONDS), step: '5' }), `${MIN_VIDEO_SECONDS} to ${MAX_VIDEO_SECONDS} seconds`),
        field('Videos kept', input('library', limit(f.library), { type: 'number', min: '0', placeholder: 'No limit' }), 'In the library at once'),
      ),
    ),
    el(
      'fieldset',
      'form-section',
      el('legend', '', 'What it includes'),
      el('div', 'field', el('span', '', 'Sounds a recording may have'), el('div', 'choices', ...SOUNDS.map((s) => choice(`sound-${s}`, SOUND_LABELS[s], f.sounds.includes(s))))),
      el('div', 'field', el('span', '', 'Looks'), el('div', 'choices', ...LOOKS.map((l) => choice(`look-${l}`, LOOK_LABELS[l], f.looks.includes(l))))),
      el(
        'div',
        'toggles',
        toggle('narrator', 'The narrator', 'The Voice tab, and a voice in the video. Needs the narrator sound too.', f.narrator),
        toggle('powers', 'Powers', 'Balls that speed up, slow down, grow or split.', f.powers),
        toggle('watermark', 'Watermark', 'A small BounceReel watermark between the two cards of every video.', f.watermark),
        toggle('follow', 'Follow button', 'The studio’s Ask viewers to follow switch: a follow button in the race and under the winner card, and “Follow for more!” from the narrator.', f.follow),
        toggle('allGames', 'Every game', 'Every game BounceReel makes, and each new one the day it comes out. Ball races are in every plan.', f.allGames),
        toggle('chooseWinner', 'Pick who wins', 'The winner of an Arena Clash or a Goal Rush, picked in the studio.', f.chooseWinner),
        toggle('customText', 'Words of your own', 'The question on the first frame, the narrator’s opening and winner line, the winner card’s last line. Without it, the automatic ones and the dice’s.', f.customText),
      ),
      el(
        'div',
        'field',
        el('span', '', 'Games besides Ball Race, without Every game'),
        // A game still being made (DRAFT_GAMES) is not offered: no plan makes it until it is released.
        el('div', 'choices', ...RELEASED_GAMES.filter((g) => g !== 'ball-race').map((g) => choice(`game-${g}`, GAME_LABELS[g], f.games.includes(g)))),
      ),
    ),
  );
  form.noValidate = true;
  const read = (): PlanBody => {
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const amount = text('amount');
    const optional = (name: string) => (text(name) === '' ? null : Number(text(name)));
    return {
      name: text('name'),
      description: text('description'),
      price: amount
        ? {
            amount: Math.round(Number(amount.replace(',', '.')) * 100),
            currency: text('currency').toUpperCase(),
            interval: (text('interval') || null) as PriceInterval | null,
            yearly: text('yearly') ? Math.round(Number(text('yearly').replace(',', '.')) * 100) : null,
          }
        : null,
      visible: data.has('visible'),
      tone: text('tone') as PlanTone,
      badge: text('badge') || null,
      paddle: { month: text('paddleMonth') || null, year: text('paddleYear') || null },
      features: {
        sounds: SOUNDS.filter((s) => data.has(`sound-${s}`)),
        narrator: data.has('narrator'),
        maxSeconds: Number(text('maxSeconds')),
        looks: LOOKS.filter((l) => data.has(`look-${l}`)),
        powers: data.has('powers'),
        perDay: optional('perDay'),
        library: optional('library'),
        watermark: data.has('watermark'),
        follow: data.has('follow'),
        allGames: data.has('allGames'),
        games: RELEASED_GAMES.filter((g) => g !== 'ball-race' && data.has(`game-${g}`)),
        chooseWinner: data.has('chooseWinner'),
        customText: data.has('customText'),
      },
    };
  };
  return { form, read };
}

/**
 * The editor, a drawer over the plans: the plan as the pricing page will show it on top, redrawn
 * as the fields change, then the fields. Saving closes it and draws the plans again.
 */
function openEditor(plan: AdminPlan | null, saved: () => void): void {
  const dialog = el('dialog', 'drawer');
  dialog.setAttribute('aria-labelledby', 'editor-title');
  const { form, read } = planForm(plan);
  const preview = el('div', 'plan-tile');
  const redraw = () => {
    const body = read();
    // A number field left half-typed reads as NaN; the preview shows what is there so far.
    const features = { ...body.features, maxSeconds: Number.isFinite(body.features.maxSeconds) ? body.features.maxSeconds : 0 };
    preview.className = `plan-tile${toneClass(body.tone)}`;
    preview.replaceChildren(...planFace({ ...body, features }, 'h3'));
  };
  form.addEventListener('input', redraw);
  form.addEventListener('change', redraw);
  redraw();

  const error = el('p', 'drawer-error');
  error.setAttribute('role', 'alert');
  const close = () => dialog.close();
  const submit = button(plan ? 'Save the plan' : 'Create the plan', '', async () => {
    submit.disabled = true;
    error.textContent = '';
    try {
      await (plan ? api('PUT', `/api/admin/plans/${plan.id}`, read()) : api('POST', '/api/admin/plans', read()));
      flash(plan ? `${read().name} saved` : 'Plan created', 'ok');
      close();
      saved();
    } catch (err) {
      error.textContent = errorText(err);
      submit.disabled = false;
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit.click();
  });

  const title = el('h2', '', plan ? `Edit ${plan.name}` : 'New plan');
  title.id = 'editor-title';
  // The dialog opens on the name rather than on its close button, the first thing in it.
  (form.elements.namedItem('name') as HTMLInputElement).autofocus = true;
  dialog.append(
    el('header', 'drawer-head', title, iconButton('close', 'Close', close)),
    el('div', 'drawer-body', el('div', 'preview', el('span', '', 'On the pricing page'), preview), form),
    el('footer', 'drawer-foot', error, button('Cancel', 'ghost', close), submit),
  );
  // A click on the dimmed page beside the drawer closes it, as Escape does.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

async function plansView(): Promise<void> {
  const { plans } = await api<AdminPlansResponse>('GET', '/api/admin/plans');
  const reload = () => void plansView();
  const order = (from: number, to: number) => {
    const ids = plans.map((p) => p.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    void act(() => api('POST', '/api/admin/plans/order', { ids }), 'Order saved').then((ok) => ok && reload());
  };

  const tiles = plans.map((plan, i) => {
    const tags = [plan.isDefault ? tag('Default', true) : null, plan.visible ? null : tag('Hidden'), plan.archivedAt ? tag('Archived') : null];
    const earlier = iconButton('left', 'Earlier on the pricing page', () => order(i, i - 1));
    const later = iconButton('right', 'Later on the pricing page', () => order(i, i + 1));
    earlier.disabled = i === 0;
    later.disabled = i === plans.length - 1;
    const actions = el(
      'div',
      'plan-actions',
      button([icon('edit'), 'Edit'], '', () => openEditor(plan, reload)),
      // The studio as an account on the plan sees it, framed in the plan's colour (src/ui/preview.ts).
      iconButton('eye', `Preview ${plan.name}: the studio as an account on it sees it`, () => void startPreview(me.account.id, plan.id, '/app').catch((err) => flash(errorText(err), 'error'))),
      earlier,
      later,
      el('span', 'spacer'),
      plan.isDefault
        ? null
        : plan.archivedAt
          ? iconButton('restore', `Restore ${plan.name}`, () => void act(() => api('POST', `/api/admin/plans/${plan.id}/restore`), `${plan.name} restored`).then((ok) => ok && reload()))
          : iconButton('archive', `Archive ${plan.name}`, async () => {
              const text = `It leaves the pricing page and cannot be given to anyone new${plan.subscribers ? `; its ${count(plan.subscribers, 'subscriber')} keep it` : ''}.`;
              if (await ask({ title: `Archive ${plan.name}?`, text, yes: 'Archive' })) {
                void act(() => api('POST', `/api/admin/plans/${plan.id}/archive`), `${plan.name} archived`).then((ok) => ok && reload());
              }
            }),
      plan.isDefault || plan.subscribers > 0
        ? null
        : iconButton('trash', `Delete ${plan.name}`, async () => {
            if (await ask({ title: `Delete ${plan.name}?`, text: 'Nobody has it.', yes: 'Delete', danger: true })) {
              void act(() => api('DELETE', `/api/admin/plans/${plan.id}`), `${plan.name} deleted`).then((ok) => ok && reload());
            }
          }),
    );
    const meta = el(
      'p',
      'plan-meta',
      icon('users'),
      `${count(plan.subscribers, 'subscription')}. ${plan.isDefault ? 'Every new account gets it.' : plan.subscribers ? 'It can be archived, not deleted.' : 'Nobody has it.'}`,
    );
    const classes = `plan-tile${toneClass(plan.tone)}${plan.archivedAt ? ' archived' : ''}`;
    return el('article', classes, ...planFace(plan, 'h2', tags), meta, actions);
  });

  const fresh = el('button', 'plan-new', icon('plus'), 'New plan');
  fresh.type = 'button';
  fresh.addEventListener('click', () => openEditor(null, reload));

  root.replaceChildren(
    viewHead(
      'Plans',
      'What each plan gives and costs, in the order of the pricing page. A change applies to everyone on the plan at once. The eye previews a plan: the studio and the site as an account on it sees them.',
      button([icon('plus'), 'New plan'], '', () => openEditor(null, reload)),
    ),
    el('div', 'plan-grid', ...tiles, fresh),
  );
}

// ── The log ───────────────────────────────────────────────────────────────

/** Plans' names by id, archived ones too: a subscription's line keeps only the id it had before. */
let planNames = new Map<number, string>();

async function loadPlanNames(): Promise<void> {
  const { plans } = await api<AdminPlansResponse>('GET', '/api/admin/plans');
  planNames = new Map(plans.map((p) => [p.id, p.name]));
}

/** What kind of change a line is: its icon's colour (console.css .log-item.tone-*). */
type LogTone = 'pay' | 'sub' | 'account' | 'plan' | 'danger' | 'warn';

interface LogLine {
  tone: LogTone;
  icon: keyof typeof ICONS;
  text: Child[];
  /** Who made it, in a word under the line; null when the line already says. */
  by: string | null;
}

const fields = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const planOfFields = (f: Record<string, unknown>) => (typeof f.plan === 'string' ? f.plan : typeof f.planId === 'number' ? (planNames.get(f.planId) ?? `plan ${f.planId}`) : null);

/** A person in the log by name (first and last, else the address); a deleted account by its number. */
function personName(p: LogPerson): string {
  return p.email === null && !p.firstName && !p.lastName ? `account ${p.id} (deleted)` : displayName(p);
}

/** A person in a sentence: the name, to their page while the account exists, the address on hover. */
function who(p: LogPerson): Child {
  if (p.email === null) return personName(p);
  const a = link(`/admin/user?id=${p.id}`, personName(p));
  a.title = p.email;
  return a;
}

/** A log line as a sentence: who did what to whom, in the words of the admin area. */
function describe(e: LogEntry): LogLine {
  const user: Child = e.user ? who(e.user) : 'an account';
  const self = Boolean(e.actor && e.user && e.actor.id === e.user.id);
  const actor: Child = e.actor ? (self ? 'The account itself' : who(e.actor)) : 'The server';
  const plan = el('strong', '', planOfFields(fields(e.after)) ?? e.plan?.name ?? planOfFields(fields(e.before)) ?? 'a plan');
  const by = self ? 'by the account itself' : e.actor ? `by ${personName(e.actor)}` : 'by the server';
  if (e.action.startsWith('paddle ')) {
    const lines: Record<string, Omit<LogLine, 'by'>> = {
      created: { tone: 'pay', icon: 'card', text: [user, ' subscribed to ', plan, ' through Paddle'] },
      activated: { tone: 'pay', icon: 'card', text: [user, '’s ', plan, ' subscription is active'] },
      updated: { tone: 'sub', icon: 'card', text: ['Paddle updated ', user, '’s ', plan, ' subscription'] },
      canceled: { tone: 'danger', icon: 'card', text: [user, '’s ', plan, ' subscription was canceled'] },
      'past due': { tone: 'warn', icon: 'alert', text: [user, '’s payment for ', plan, ' failed; Paddle is retrying'] },
      'duplicate canceled': { tone: 'warn', icon: 'alert', text: ['A second ', plan, ' subscription of ', user, ' was canceled: refund its payment in Paddle'] },
      paused: { tone: 'warn', icon: 'pause', text: [user, '’s ', plan, ' subscription is paused'] },
      resumed: { tone: 'pay', icon: 'play', text: [user, '’s ', plan, ' subscription resumed'] },
      trialing: { tone: 'pay', icon: 'card', text: [user, ' started a ', plan, ' trial'] },
    };
    const line = lines[e.action.slice('paddle '.length)];
    if (line) return { ...line, by: 'by Paddle' };
  }
  const key = `${e.subject} ${e.action}`;
  switch (key) {
    case 'subscription created':
      return { tone: 'account', icon: 'user', text: [user, ' signed up, on ', plan], by: null };
    case 'subscription changed':
      return { tone: 'sub', icon: 'edit', text: [actor, ' changed ', user, '’s subscription'], by: null };
    case 'account superadmin created':
    case 'account promoted to superadmin':
      return { tone: 'account', icon: 'shield', text: [user, ' was made a superadmin'], by: e.actor ? by : 'from the terminal' };
    case 'account suspended':
      return { tone: 'danger', icon: 'pause', text: [actor, ' suspended ', user], by: null };
    case 'account unsuspended':
      return { tone: 'account', icon: 'play', text: [actor, ' let ', user, ' back in'], by: null };
    case 'account deleted by its owner':
      return { tone: 'danger', icon: 'trash', text: [user, ' deleted their account'], by: null };
    case 'account deleted by a superadmin':
      return { tone: 'danger', icon: 'trash', text: [actor, ' deleted ', user], by: null };
    case 'account extras changed':
      return { tone: 'account', icon: 'plus', text: [actor, ' changed what ', user, ' gets beyond the plan'], by: null };
    case 'plan created':
      return { tone: 'plan', icon: 'plus', text: [actor, ' created the ', plan, ' plan'], by: null };
    case 'plan edited':
      return { tone: 'plan', icon: 'edit', text: [actor, ' edited the ', plan, ' plan'], by: null };
    case 'plan archived':
      return { tone: 'plan', icon: 'archive', text: [actor, ' archived the ', plan, ' plan'], by: null };
    case 'plan restored':
      return { tone: 'plan', icon: 'restore', text: [actor, ' restored the ', plan, ' plan'], by: null };
    case 'plan deleted':
      return { tone: 'danger', icon: 'trash', text: [actor, ' deleted the ', plan, ' plan'], by: null };
    case 'plan reordered':
      return { tone: 'plan', icon: 'layers', text: [actor, ' reordered the plans'], by: null };
  }
  return { tone: e.subject === 'plan' ? 'plan' : e.subject === 'account' ? 'account' : 'sub', icon: 'edit', text: [`${e.subject} ${e.action}: `, e.user ? user : plan], by };
}

const FIELD_LABELS: Record<string, string> = { plan: 'Plan', status: 'Status', endsAt: 'Ends', role: 'Role', source: 'Billing', paddle: 'At Paddle', period: 'Paid', library: 'Extra in the library', perDay: 'Extra a day' };

/** A plan's price in a few words: "$9 a month or $84 a year", "Free". */
function priceWords(v: unknown): string {
  const p = v as Price | null;
  if (!p) return 'no price';
  if (p.amount === 0) return 'Free';
  const year = p.yearly != null && p.interval === 'month' ? ` or ${formatPrice({ ...p, amount: p.yearly })} a year` : '';
  return `${formatPrice(p)}${p.interval ? ` a ${p.interval}` : ''}${year}`;
}

/** A Paddle price id cut to its tail, enough to tell two apart: "…mkt5c2j2ea". */
const priceId = (v: unknown) => (typeof v === 'string' && v ? `…${v.slice(-10)}` : '—');
const onOff = (v: unknown) => (v ? 'on' : 'off');
const list = (v: unknown, labels: Record<string, string>) => (Array.isArray(v) && v.length ? v.map((x) => labels[x as string] ?? String(x)).join(', ') : 'none');

/** What a plan's features change into, a line each, in the plan editor's words. */
const FEATURE_WORDS: Record<string, [string, (v: unknown) => string]> = {
  perDay: ['Videos a day', (v) => (v === null ? 'no limit' : String(v))],
  maxSeconds: ['Longest video', (v) => `${v} s`],
  library: ['Videos kept', (v) => (v === null ? 'all' : String(v))],
  games: ['Games', (v) => list(v, GAME_LABELS)],
  allGames: ['Every new game first', onOff],
  looks: ['Looks', (v) => list(v, LOOK_LABELS)],
  sounds: ['Sounds', (v) => list(v, SOUND_LABELS)],
  narrator: ['Narrator', onOff],
  powers: ['Powers', onOff],
  watermark: ['Watermark', onOff],
  follow: ['Follow button', onOff],
  chooseWinner: ['Pick who wins', onOff],
  customText: ['Your own words', onOff],
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What changed, as chips: "Plan Free → Rookie", "Ends — → 31 Dec 2026"; a plan's edit field by
 * field, its price in words, each Paddle price, each feature in the editor's words; a new order of
 * the plans by name. A plan's id is read as its name.
 */
function chips(e: LogEntry): HTMLElement[] {
  const chip = (label: string, from: string | null, to: string) => el('span', 'log-chip', el('b', '', label), from === null ? '' : `${from} `, from === null ? '' : el('i', '', '→'), ` ${to}`);
  if (Array.isArray(e.after)) {
    return [chip('New order', null, (e.after as number[]).map((id) => planNames.get(id) ?? `plan ${id}`).join(', '))];
  }
  const before = fields(e.before);
  const after = fields(e.after);
  const had = Object.keys(before).length > 0;
  const from = (v: string) => (had ? v : null);
  if (e.subject === 'plan') {
    const out: HTMLElement[] = [];
    if (!same(before.name, after.name) && after.name !== undefined) out.push(chip('Name', from(String(before.name ?? '—')), String(after.name)));
    if (!same(before.price, after.price) && 'price' in after) out.push(chip('Price', from(priceWords(before.price)), priceWords(after.price)));
    if (!same(before.description, after.description) && after.description !== undefined) out.push(chip('Line', null, String(after.description)));
    if (!same(before.visible, after.visible) && after.visible !== undefined) out.push(chip('On the pricing page', from(before.visible ? 'shown' : 'hidden'), after.visible ? 'shown' : 'hidden'));
    if (!same(before.tone, after.tone) && after.tone !== undefined) out.push(chip('Card', from(String(before.tone ?? '—')), String(after.tone)));
    if (!same(before.badge, after.badge) && 'badge' in after) out.push(chip('Badge', from(String(before.badge ?? '—')), String(after.badge ?? '—')));
    const pb = fields(before.paddle);
    const pa = fields(after.paddle);
    if (!same(pb.month, pa.month) && 'month' in pa) out.push(chip('Paddle, by the month', from(priceId(pb.month)), priceId(pa.month)));
    if (!same(pb.year, pa.year) && 'year' in pa) out.push(chip('Paddle, by the year', from(priceId(pb.year)), priceId(pa.year)));
    const fb = fields(before.features);
    const fa = fields(after.features);
    if (had) {
      for (const [key, [label, words]] of Object.entries(FEATURE_WORDS)) {
        if (key in fa && !same(fb[key], fa[key])) out.push(chip(label, words(fb[key]), words(fa[key])));
      }
    }
    return out;
  }
  const out: HTMLElement[] = [];
  const fromPlan = planOfFields(before);
  const toPlan = planOfFields(after);
  if (toPlan && fromPlan !== toPlan) out.push(chip('Plan', fromPlan, toPlan));
  const show = (k: string, v: unknown) =>
    v === null || v === undefined
      ? '—'
      : k === 'source'
        ? v === 'paddle'
          ? 'Paddle'
          : 'by hand'
        : k === 'period'
          ? `by the ${String(v)}`
          : k === 'paddle'
            ? String(v).replace('_', ' ')
            : typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)
              ? day(v)
              : typeof v === 'object'
                ? '…'
                : String(v);
  // Paddle's status and the period are in a Paddle event's line (routes/billing.ts) from migration 0024 on.
  for (const k of ['status', 'endsAt', 'role', 'source', 'paddle', 'period', 'library', 'perDay']) {
    if (!(k in before) && !(k in after)) continue;
    if (same(before[k], after[k])) continue;
    out.push(chip(FIELD_LABELS[k], k in before ? show(k, before[k]) : null, show(k, after[k])));
  }
  return out;
}

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Whose line it is, at its left: the picture (or initials) of who made the change, else of whom it
 * is about (Paddle's events, a sign-up, the terminal), with the kind's icon on its corner; with
 * nobody (the server, a plan's order) or a deleted account, the kind's icon alone.
 */
function logFace(e: LogEntry, line: LogLine): HTMLElement {
  const person = e.actor ?? e.user;
  const mark = el('span', 'log-icon', icon(line.icon));
  // A deleted account has no name or picture left: its line keeps the kind's icon alone.
  if (!person || person.email === null) return mark;
  return el('span', 'log-face', avatar({ id: person.id, email: person.email, firstName: person.firstName, lastName: person.lastName, avatarUrl: person.avatarUrl }), el('span', 'log-badge', icon(line.icon)));
}

/** One line of the log: who, the sentence, what changed as chips, and when and by whom. */
function logItem(e: LogEntry, withDate: boolean): HTMLLIElement {
  const line = describe(e);
  const at = new Date(e.at);
  const time = el('time', 'log-time', withDate ? when(e.at) : clock.format(at));
  time.dateTime = e.at;
  time.title = when(e.at);
  const meta = el('p', 'log-meta', time, line.by ? el('span', '', line.by) : null);
  const changes = chips(e);
  return el(
    'li',
    `log-item tone-${line.tone}`,
    logFace(e, line),
    el('div', 'log-body', el('p', 'log-text', ...line.text), changes.length ? el('div', 'log-chips', ...changes) : null, meta),
  );
}

/** The log by day, newest first: "Today", "Yesterday", then the date in full. */
function logFeed(entries: LogEntry[]): HTMLElement {
  if (!entries.length) return el('p', 'empty', 'Nothing has changed yet.');
  const feed = el('div', 'log-feed');
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  let group: HTMLOListElement | null = null;
  let label = '';
  for (const e of entries) {
    const at = new Date(e.at);
    const name = sameDay(at, today) ? 'Today' : sameDay(at, yesterday) ? 'Yesterday' : longDay.format(at);
    if (name !== label || !group) {
      label = name;
      group = el('ol', 'log-list');
      feed.append(el('section', 'log-group', el('h3', 'log-day', name), group));
    }
    group.append(logItem(e, false));
  }
  return feed;
}

async function log(page = Math.max(1, Number(new URLSearchParams(location.search).get('page')) || 1)): Promise<void> {
  const [data] = await Promise.all([api<LogResponse>('GET', `/api/admin/log?page=${page}`), loadPlanNames()]);
  history.replaceState(null, '', page > 1 ? `?page=${page}` : location.pathname);
  root.replaceChildren(
    viewHead('Log', 'Every change to a subscription, a plan or an account’s standing, newest first. Lines are never edited or removed.'),
    el('section', 'card log-card', logFeed(data.entries), data.total ? pager(data.page, data.pageSize, data.total, (p) => void log(p)) : null),
  );
}

// ── The Emails page ────────────────────────────────────────────────────────

/**
 * Each notice in words, and the colour of the band it arrives under (worker/mail/templates.ts
 * noticeMail), so a row here looks like its mail in the inbox.
 */
const MAIL_COPY: Record<MailKind, { title: string; text: string; band: string }> = {
  new_member: { title: 'New member', text: 'Someone makes an account, with an email address or with Google: how they signed up, and the plan it starts on.', band: '#7c4dff' },
  new_subscription: { title: 'New subscription', text: 'Someone buys a plan: which one, by the month or by the year, and its price.', band: '#ffd23f' },
  plan_switch: { title: 'Plan changed', text: 'A paying account moves to another plan: from which to which, and what it now bills.', band: '#0ea5e9' },
  cancellation: { title: 'Subscription cancelled', text: 'A paying account cancels: its plan, and the day it ends.', band: '#0d0b26' },
  refund: { title: 'Refund or chargeback', text: 'Money goes back: a refund made in Paddle, full or partial, or a bank’s chargeback (or its reversal), how much, and whether it ended the plan.', band: '#d91f1a' },
  billing_problem: {
    title: 'Billing problem',
    text: 'Something to put right in Paddle: a second subscription the site canceled, one paid for a deleted account (both to refund), one no account can be found for, one billing a price no plan has, a checkout refused because a price at Paddle is not the site’s. On until you turn it off.',
    band: '#db2777',
  },
  publish_failed: { title: 'Not published', text: 'Automatic publishing could not post a recording at its turn: which one, on which platform, and why.', band: '#f97316' },
};

/** Who turned a notice last; every notice starts off, but the few on until turned off (MAIL_ON_BY_DEFAULT). */
function mailStatus(m: MailSetting): string {
  if (!m.updatedAt) return MAIL_ON_BY_DEFAULT.includes(m.kind) ? 'On until you turn it off' : 'Off until you turn it on';
  return `Turned ${m.enabled ? 'on' : 'off'} by ${m.updatedBy ?? 'a deleted account'}, ${date(m.updatedAt)}`;
}

/**
 * The notices the Worker mails every superadmin by itself, each on or off for all of them at once,
 * with a test of it to oneself. None names anyone: what happened, the plan, a link to the account.
 */
async function emails(): Promise<void> {
  let data = await api<MailsResponse>('GET', '/api/admin/mails');
  const list = el('ul', 'mail-list');
  const draw = () =>
    list.replaceChildren(
      ...data.mails.map((m) => {
        const copy = MAIL_COPY[m.kind];
        const input = Object.assign(el('input'), { type: 'checkbox', checked: m.enabled });
        input.setAttribute('role', 'switch');
        input.setAttribute('aria-label', `${copy.title}: mail it to the superadmins`);
        input.addEventListener('change', async () => {
          input.disabled = true;
          const enabled = input.checked;
          const ok = await act(async () => {
            data = await api<MailsResponse>('PUT', `/api/admin/mails/${m.kind}`, { enabled });
          }, `${copy.title}: ${enabled ? 'on' : 'off'} for every superadmin`);
          if (!ok) input.checked = !enabled;
          draw();
        });
        const test = button([icon('mail'), 'Send me a test'], 'ghost', async () => {
          test.disabled = true;
          try {
            const { mail } = await api<{ mail: MailResult }>('POST', `/api/admin/mails/${m.kind}/test`);
            if (mail === 'sent') flash(`A test of “${copy.title}” is on its way to ${me.account.email}.`, 'ok');
            else if (mail === 'off') flash('Mail is off here: the test is in the Worker’s log instead.', 'info');
            else flash('The test did not go out: Resend refused it. The Worker’s log says why.', 'error');
          } catch (err) {
            flash(errorText(err), 'error');
          } finally {
            test.disabled = false;
          }
        });
        const swatch = el('span', 'mail-swatch', icon('mail'));
        swatch.style.setProperty('--band', copy.band);
        const row = el(
          'li',
          m.enabled ? 'mail-row on' : 'mail-row',
          swatch,
          el('div', 'mail-copy', el('strong', '', copy.title), el('p', '', copy.text), el('small', '', mailStatus(m))),
          el('div', 'mail-actions', test, el('span', 'switch', input)),
        );
        row.dataset.kind = m.kind;
        return row;
      }),
    );
  draw();
  root.replaceChildren(
    viewHead('Emails', 'What reaches every superadmin’s inbox when something happens. No mail names anyone: what happened, the plan, and a link to the account here.'),
    ...(data.resend ? [] : [el('p', 'mails-off', 'Mail is off on this server (no RESEND_API_KEY): nothing goes out, and a test goes to the Worker’s log.')]),
    el('section', 'card mails-card', list),
  );
}

// ── The Publishing page ────────────────────────────────────────────────────

/** A size as the page says it: whole MB under a GB, a GB to one decimal above (decimal units, as R2 counts them). */
function sizeText(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6).toLocaleString('en-US')} MB`;
}

/**
 * Each clip of the day in its own colour, the same in the schedule, the plan's columns and the
 * list: the morning's yellow, the afternoon's sky, the evening's violet (the mails' band colours,
 * worker/mail/templates.ts), then coral, green and red for a fourth to sixth.
 */
const SLOT_COLOURS = ['#ffd23f', '#0ea5e9', '#7c4dff', '#ff7a59', '#16a34a', '#d91f1a'];
const PLATFORM_NAMES: Record<Platform, string> = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' };

/** "Instagram, YouTube and TikTok". */
function listPlatforms(platforms: Platform[]): string {
  const names = platforms.map((p) => PLATFORM_NAMES[p]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? 'nowhere');
}

// The plan is on the owner's clock (shared/schedule.ts), whatever the viewer's.
const zoned = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: SCHEDULE_TIME_ZONE });
const slotClock = zoned({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const planDayFormat = zoned({ weekday: 'short', day: 'numeric', month: 'short' });
const momentFormat = zoned({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** "in 3 days", "in 5 hours", "in 20 minutes". */
function inTime(iso: string, now: number): string {
  const minutes = Math.max(1, Math.round((Date.parse(iso) - now) / 60_000));
  if (minutes < 60) return `in ${count(minutes, 'minute')}`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `in ${count(hours, 'hour')}` : `in ${count(Math.round(hours / 24), 'day')}`;
}

/** A day of the plan: Today, Tomorrow, then "Thu 10 Dec". */
function planDay(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return planDayFormat.format(zonedInstant(date, 12 * 60));
}

/** A recording's first frame, 9:16, while its file is on the server; its game's initial on a tint otherwise. */
function clipThumb(clip: ServerClip, now: number): HTMLElement {
  const frame = el('span', 'clip-thumb');
  frame.dataset.game = clip.game;
  const initial = () => frame.replaceChildren(el('b', '', (GAME_LABELS[clip.game as Game] ?? clip.game).slice(0, 1)));
  if (Date.parse(clip.expiresAt) > now) {
    const img = Object.assign(el('img'), { src: `/api/admin/videos/${clip.id}/clip/cover`, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', initial, { once: true });
    frame.append(img);
  } else initial();
  return frame;
}

type Planned = Slot & { clipId: number | null };

/** Where a recording on the server stands, for the list: its turn, or why it has none. */
type ClipStatus = { kind: 'planned'; slot: Planned } | { kind: 'late' | 'texts' | 'tiktok' | 'expired' | 'off' | 'failed' };

/**
 * The plan from the schedule (the draft while it is being edited) and the recordings: those with
 * their texts and not yet on Instagram or YouTube, in their order (the owner's, else the oldest take
 * first), into the turns from now on.
 */
function makePlan(windows: ScheduleWindow[], clips: ServerClip[], clipDays: number, now: Date, running: Set<number>) {
  const live = clips.filter((c) => Date.parse(c.expiresAt) > now.getTime());
  const due = (c: ServerClip) => goesTo(c).length > 0;
  // The publisher's own rule (shared/schedule.ts), less one whose publish is under way, as it does.
  const waiting = waitingClips(clips, now).filter((c) => !running.has(c.id));
  // Today and the days a recording can still last: past them every clip has run out.
  const { plan, late } = assignClips(slotsFrom({ windows }, now, clipDays + 1), waiting.map((c) => ({ id: c.id, expiresAt: c.expiresAt })));
  const status = new Map<number, ClipStatus>();
  for (const c of clips) {
    if (Date.parse(c.expiresAt) <= now.getTime()) status.set(c.id, { kind: 'expired' });
    // On Instagram and YouTube both, TikTok not confirmed ahead: it waits on the server only for TikTok, by hand.
    else if (!due(c)) status.set(c.id, { kind: 'tiktok' });
    else if (!c.hasTexts) status.set(c.id, { kind: 'texts' });
    else if (!c.auto) status.set(c.id, { kind: 'off' });
    else if (c.autoFailedAt) status.set(c.id, { kind: 'failed' });
  }
  for (const id of late) status.set(id, { kind: 'late' });
  for (const slot of plan) if (slot.clipId !== null) status.set(slot.clipId, { kind: 'planned', slot });
  return { plan, late, needsTexts: live.filter((c) => !c.hasTexts && due(c)), waiting, status };
}

/** "17:00" from minutes into the day. */
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** A switch drawn as a button, for the page's own switches (automatic publishing's and TikTok's). */
function switchButton(on: boolean, label: string, onClick: () => void, className = ''): HTMLButtonElement {
  const b = el('button', `pub-toggle ${on ? 'on' : ''} ${className}`.trim(), el('span', 'pub-toggle-knob'));
  b.type = 'button';
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-checked', String(on));
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

/** A turn's line in the runs: when, which recording, and each platform with how it went. */
interface Run {
  at: string;
  byHand: boolean;
  title: string;
  jobs: PublishJob[];
}

/** The publisher's lines, newest first, as one run a turn (or a by-hand start): a recording's platforms side by side. */
function groupRuns(jobs: PublishJob[]): Run[] {
  const runs: Run[] = [];
  for (const j of jobs) {
    const at = j.turnAt ?? j.startedAt;
    const last = runs.at(-1);
    if (last && last.title === j.title && last.at.slice(0, 16) === at.slice(0, 16)) last.jobs.push(j);
    else runs.push({ at, byHand: j.turnAt === null, title: j.title, jobs: [j] });
  }
  return runs;
}

/**
 * The Publishing page, the channel's control room, in the site's theme like every admin page, in
 * three parts. The control strip: automatic publishing's one switch, the next post with its clock,
 * where each turn posts. The plan, whose schedule is edited in place: a column a clip of
 * the day, its window in its head, a column added or taken away, each change saved as it is made.
 * What is on the server: what it holds, the days an unposted clip stays, those past their days, and
 * every recording with when its days end, its status and what to do about it (Skip, Put back, Try again).
 */
async function publishing(): Promise<void> {
  let data = await api<PublishingResponse>('GET', '/api/admin/publishing');
  let windows: ScheduleWindow[] = data.schedule.windows.map((w) => ({ ...w }));
  const reload = async () => {
    data = await api<PublishingResponse>('GET', '/api/admin/publishing');
  };
  const running = () => new Set(data.jobs.filter((j) => j.state === 'running' && j.videoId !== null).map((j) => j.videoId!));
  const today = () => zonedDate(new Date());
  const dayWord = (iso: string) => planDay(zonedDate(new Date(iso)), today()).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase());
  /** The windows the plan follows: the ones being edited when they read, else the saved ones. */
  const planWindows = () => (scheduleProblem({ windows }) ? data.schedule.windows : windows);
  const plan = () => makePlan(planWindows(), data.clips, data.clipDays, new Date(), running());

  /** Makes a recording's part of the page open its drawer, the Videos page's own (src/dashboard.ts, hosted here). */
  const openable = <T extends HTMLElement>(node: T, id: number, title: string, asButton = true): T => {
    node.classList.add('pub-open');
    // A row holding its own controls is clicked with the mouse only; its title is the button (no button inside a button).
    if (asButton) {
      node.tabIndex = 0;
      node.setAttribute('role', 'button');
      node.setAttribute('aria-label', `Open “${title}”`);
    }
    const go = () => document.dispatchEvent(new CustomEvent('open-video', { detail: id }));
    // A row that opens may hold its own switch, buttons or fields: those keep their own click.
    const own = (event: Event) => event.target !== node && (event.target as Element).closest('button:not(.pub-clip-title), a, input, label, select') !== null;
    node.addEventListener('click', (event) => {
      if (!own(event)) go();
    });
    node.addEventListener('keydown', (event) => {
      if (own(event)) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        go();
      }
    });
    return node;
  };
  /**
   * The order the clips go in, changed by hand: a clip dragged by its handle onto another (in the plan
   * or the list) takes that one's place, the ones between move one along; the arrow keys move it one
   * place. Saved at once (PUT /api/admin/publishing/order), the page redrawn before the answer.
   */
  const queue = () => plan().waiting.map((c) => c.id);
  /** After a keyboard move the redrawn page gives the focus back to the moved clip's handle, in the part it was moved in. */
  let refocus: { id: number; view: string } | null = null;
  const saveOrder = async (ids: number[] | null) => {
    if (ids) {
      const byId = new Map(data.clips.map((c) => [c.id, c]));
      const set = new Set(ids);
      data = { ...data, ordered: true, clips: [...ids.map((id) => byId.get(id)).filter((c): c is ServerClip => c !== undefined), ...data.clips.filter((c) => !set.has(c.id))] };
      draw();
    }
    const ok = await act(async () => {
      data = await api<PublishingResponse>('PUT', '/api/admin/publishing/order', { ids });
    }, ids ? 'The new order is saved: the plan follows it.' : 'Back to the order of your takes.');
    if (!ok) await reload().catch(() => undefined);
    draw();
    refocus = null;
  };
  const reorder = (moved: number, target: number) => {
    const ids = queue();
    const from = ids.indexOf(moved);
    const to = ids.indexOf(target);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(from, 1);
    ids.splice(to, 0, moved);
    void saveOrder(ids);
  };
  /** A clip's handle, in `view` (the plan or the list): dragged onto another clip of the same part, or moved by the arrow keys. */
  const grip = (item: HTMLElement, clip: ServerClip, view: 'turns' | 'pub-clips'): HTMLButtonElement => {
    item.dataset.queueId = String(clip.id);
    const handle = el('button', 'queue-grip', icon('grip'));
    handle.type = 'button';
    handle.setAttribute('aria-label', `Move “${clip.title}”: drag it onto another clip, or use the arrow keys`);
    handle.title = 'Drag onto another clip to swap places in the order';
    handle.addEventListener('pointerdown', (down) => {
      if (down.button !== 0) return;
      down.preventDefault();
      handle.setPointerCapture(down.pointerId);
      const scope = item.closest(`.${view}`);
      const startY = scrollY;
      let at = { x: down.clientX, y: down.clientY };
      let dragging = false;
      let target: HTMLElement | null = null;
      let frame = 0;
      // The item under the finger follows it; the clip it is over is marked as where it goes.
      const follow = () => {
        item.style.translate = `${at.x - down.clientX}px ${at.y - down.clientY + scrollY - startY}px`;
        const over =
          document
            .elementsFromPoint(at.x, at.y)
            .map((node) => node.closest<HTMLElement>('[data-queue-id]'))
            .find((node) => node && node !== item && scope?.contains(node)) ?? null;
        if (over !== target) {
          target?.classList.remove('drop-target');
          target = over;
          target?.classList.add('drop-target');
        }
      };
      // Near the window's top or foot the page scrolls on, so a clip can go further than the screen.
      const edge = () => {
        const speed = at.y < 80 ? -(80 - at.y) / 5 : at.y > innerHeight - 80 ? (at.y - innerHeight + 80) / 5 : 0;
        if (speed) {
          scrollBy(0, speed);
          follow();
        }
        frame = requestAnimationFrame(edge);
      };
      const move = (event: PointerEvent) => {
        at = { x: event.clientX, y: event.clientY };
        if (!dragging && Math.hypot(at.x - down.clientX, at.y - down.clientY) < 5) return;
        if (!dragging) {
          dragging = true;
          item.classList.add('dragging');
          frame = requestAnimationFrame(edge);
        }
        follow();
      };
      const end = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
        cancelAnimationFrame(frame);
        item.classList.remove('dragging');
        item.style.translate = '';
        target?.classList.remove('drop-target');
        if (dragging && target) reorder(clip.id, Number(target.dataset.queueId));
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    });
    handle.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : 0;
      if (!step) return;
      event.preventDefault();
      const ids = queue();
      const next = ids[ids.indexOf(clip.id) + step];
      if (next === undefined) return;
      refocus = { id: clip.id, view };
      reorder(clip.id, next);
    });
    return handle;
  };
  // Each redraw while the move is saved (at once, then with the answer) gives it back.
  const restoreFocus = () => {
    if (refocus) document.querySelector<HTMLElement>(`.${refocus.view} [data-queue-id="${refocus.id}"] .queue-grip`)?.focus();
  };
  const backToTakes = button([icon('restore'), 'Back to recording order'], 'pub-ghost small-ghost', () => void saveOrder(null));
  backToTakes.title = 'Put the clips back in the order you recorded them';

  // What the drawer changed (a post, texts, a file deleted) shows once it closes.
  document.addEventListener('video-drawer-closed', () => {
    void reload()
      .then(draw)
      .catch(() => undefined);
  });

  // ── The control strip ──
  const control = el('div', 'pub-control');
  const toggleAuto = async () => {
    const on = !data.auto.on;
    if (
      on &&
      !(await ask({
        title: 'Turn on automatic publishing?',
        text: `From the next turn of the plan, the next recording waiting goes out by itself: to ${TIKTOK_AUTO ? 'Instagram, YouTube and TikTok' : 'Instagram and YouTube'}. Turns already past today are not made up.`,
        yes: 'Turn it on',
      }))
    )
      return;
    const ok = await act(async () => {
      data = await api<PublishingResponse>('PUT', '/api/admin/publishing/auto', { on });
    }, on ? 'Automatic publishing is on.' : 'Automatic publishing is off: nothing goes out by itself.');
    if (ok) draw();
  };
  const publishNow = async () => {
    const next = plan().plan.find((t) => t.clipId !== null);
    const clip = next ? data.clips.find((c) => c.id === next.clipId) : undefined;
    if (!(await ask({ title: 'Publish the next one now?', text: clip ? `“${clip.title}” goes out now, out of its turn, to ${listPlatforms(goesTo(clip))}.` : 'The next recording waiting goes out now.', yes: 'Publish it now' })))
      return;
    const ok = await act(async () => {
      data = await api<PublishingResponse>('POST', '/api/admin/publishing/now');
    }, 'It is going out: follow it under Last runs.');
    if (ok) draw();
  };
  /**
   * Where every turn posts, under the glance: Instagram and YouTube always; TikTok by hand until it
   * takes part (TIKTOK_AUTO, once TikTok approves the app), and then under the same one switch.
   */
  const where = (): HTMLElement => {
    const item = (platform: Platform, kind: string, line: string, end: HTMLElement, off = false) =>
      el('div', `pub-where-item ${platform}${off ? ' off' : ''}`, el('div', 'pub-where-copy', el('strong', '', PLATFORM_NAMES[platform], el('small', '', kind)), el('span', '', line)), end);
    const always = () => el('span', 'pub-where-always', 'Always');
    return el(
      'div',
      'pub-where',
      el('p', 'pub-where-head', 'Each turn posts to'),
      el(
        'div',
        'pub-where-list',
        item('instagram', 'Reels', 'Every turn', always()),
        item('youtube', 'Shorts', 'Every turn', always()),
        TIKTOK_AUTO
          ? item('tiktok', 'Videos', 'Every turn', always())
          : item('tiktok', 'Videos', 'Not yet: TikTok must approve the app first. Post there by hand from a clip.', el('span', 'pub-where-later', 'By hand'), true),
      ),
    );
  };
  const runLine = (r: Run): HTMLElement => {
    const lone = r.jobs.find((j) => j.platform === null);
    const marks = r.jobs
      .filter((j) => j.platform !== null)
      .reverse()
      .map((j) => {
        const sign = j.state === 'done' ? '✓' : j.state === 'failed' ? '✕' : '…';
        const mark = j.url ? Object.assign(link(j.url, [PLATFORM_NAMES[j.platform!], ` ${sign}`]), { target: '_blank', rel: 'noopener' }) : el('span', '', PLATFORM_NAMES[j.platform!], ` ${sign}`);
        mark.className = `pub-mark ${j.platform} ${j.state}`;
        if (j.message) mark.title = j.message;
        return mark;
      });
    const why = r.jobs.filter((j) => j.state === 'failed' && j.message).map((j) => el('small', 'pub-run-why', `${j.platform ? PLATFORM_NAMES[j.platform] : 'It'}: ${j.message}`));
    return el(
      'li',
      lone ? 'pub-run quiet' : 'pub-run',
      el('span', 'pub-run-when', el('strong', '', slotClock.format(new Date(r.at))), el('small', '', r.byHand ? `${dayWord(r.at)}, by hand` : dayWord(r.at))),
      (() => {
        const what = el('span', 'pub-run-what', lone ? (lone.state === 'missed' ? 'Missed: the server was not awake' : 'No clip was ready') : r.title, ...why);
        const id = r.jobs.find((j) => j.videoId !== null)?.videoId;
        return id != null && !lone ? openable(what, id, r.title) : what;
      })(),
      el('span', 'pub-run-marks', ...marks),
    );
  };
  const drawControl = () => {
    const on = data.auto.on;
    const alarm = data.auto.alarmAt;
    const state = on
      ? alarm
        ? `On. It wakes ${dayWord(alarm)} at ${slotClock.format(new Date(alarm))}.`
        : 'On, but not set to wake: switch it off and on again.'
      : 'Off. Nothing goes out by itself.';
    const master = el(
      'div',
      on ? 'pub-master on' : 'pub-master',
      switchButton(on, 'Automatic publishing', () => void toggleAuto(), 'big'),
      el('div', 'pub-master-copy', el('strong', '', 'Automatic publishing'), el('span', on && !alarm ? 'pub-warn' : '', state)),
    );
    const next = plan().plan.find((t) => t.clipId !== null);
    const nowButton = button([icon('play'), 'Publish the next one now'], 'pub-ghost', () => void publishNow());
    nowButton.disabled = !next;
    // Outside production (APP_ENVIRONMENT, as locally) it says so first: nothing leaves here.
    const test =
      data.environment === 'production'
        ? null
        : el(
            'p',
            'pub-test',
            el('strong', '', data.environment === 'test' ? 'Test environment.' : 'Development environment.'),
            ' Nothing is sent from here, switched on or not: a turn only marks its clip posted, without a link. Production sends for real.',
          );
    control.replaceChildren(...[el('div', 'pub-control-top', master, el('div', 'pub-control-act', nowButton)), test, glance(), where()].filter((n) => n !== null));
    drawRuns();
  };
  /**
   * The strip's glance: the next post and how long until it, and how far ahead recordings fill the
   * plan, with a warning when that is under a day and a half (time to record more).
   */
  const glance = (): HTMLElement => {
    const now = Date.now();
    const filled = plan().plan.filter((t) => t.clipId !== null);
    const next = filled[0];
    const clip = next ? data.clips.find((c) => c.id === next.clipId) : undefined;
    const last = filled.at(-1);
    const nextBox =
      next && clip
        ? openable(
            el('div', 'pub-glance-item', el('small', '', 'Next'), el('strong', '', `${slotClock.format(new Date(next.at))}, ${inTime(next.at, now)}`), el('span', '', clip.title)),
            clip.id,
            clip.title,
          )
        : el('div', 'pub-glance-item', el('small', '', 'Next'), el('strong', '', 'Nothing planned'), el('span', '', 'Record a clip, or paste its texts.'));
    const short = !last || Date.parse(last.at) - now < 36 * 3_600_000;
    const reach = el(
      'div',
      short ? 'pub-glance-item warn' : 'pub-glance-item',
      el('small', '', 'Planned'),
      el('strong', '', last ? `${count(filled.length, 'clip')}, through ${planDay(last.date, zonedDate(new Date())).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase())}` : 'No clips'),
      el('span', '', short ? 'Record more to keep the plan full.' : `The last goes at ${slotClock.format(new Date(last.at))}.`),
    );
    return el('div', 'pub-glance', nextBox, reach);
  };
  /** What the publisher did, last on the page: four runs, the rest folded. */
  const runsSection = el('section', 'pub-runs');
  const drawRuns = () => {
    const runs = groupRuns(data.jobs);
    const older = runs.slice(4);
    runsSection.replaceChildren(
      el('header', 'pub-section-head', el('h2', '', 'Last runs'), el('p', '', '✓ published: click to open the post. ✕ failed: the reason is under it.')),
      runs.length ? el('ul', '', ...runs.slice(0, 4).map(runLine)) : el('p', 'pub-muted', 'Nothing has run yet. Each turn shows here, with where its clip went.'),
      older.length ? el('details', 'pub-older', el('summary', '', `${count(older.length, 'earlier run')}`), el('ul', '', ...older.map(runLine))) : '',
    );
  };

  // ── The plan, with its schedule in its heads ──
  const board = el('section', 'pub-board');
  const saveState = el('span', 'pub-save');
  const thead = el('thead');
  const tbody = el('tbody');
  const notes = el('div', 'pub-notes');
  let saving = 0;
  const queueSave = () => {
    const problem = scheduleProblem({ windows });
    saveState.textContent = problem ?? 'Saving…';
    saveState.className = problem ? 'pub-save bad' : 'pub-save';
    drawBody();
    drawControl();
    window.clearTimeout(saving);
    if (problem) return;
    saving = window.setTimeout(async () => {
      try {
        data = await api<PublishingResponse>('PUT', '/api/admin/publishing/schedule', { windows });
        saveState.textContent = 'Saved';
      } catch (err) {
        saveState.textContent = errorText(err);
        saveState.className = 'pub-save bad';
      }
      drawBody();
      drawControl();
    }, 500);
  };
  /** The window a new column starts with: an hour, two hours after the last ends; with no room left, the suggested times for one more. */
  const addColumn = () => {
    const start = toMinutes(windows.at(-1)!.to) + 120;
    windows = start + 60 < 24 * 60 ? [...windows, { from: hhmm(start), to: hhmm(start + 60) }] : SCHEDULE_PRESETS[windows.length + 1].map((w) => ({ ...w }));
    drawHead();
    queueSave();
  };
  const drawHead = () => {
    const heads = windows.map((w, i) => {
      const time = (which: 'from' | 'to') => {
        const input = el('input');
        input.setAttribute('type', 'time');
        Object.assign(input, { step: '60', value: w[which], required: true });
        input.setAttribute('aria-label', `Clip ${i + 1}, ${which === 'from' ? 'from' : 'until'}`);
        input.addEventListener('change', () => {
          windows[i] = { ...windows[i], [which]: input.value };
          drawAbroad();
          queueSave();
        });
        return input;
      };
      const remove =
        windows.length > SLOTS_MIN
          ? iconButton('close', `Take clip ${i + 1} out of every day`, () => {
              windows = windows.filter((_, k) => k !== i);
              drawHead();
              queueSave();
            })
          : null;
      const abroad = el('div', 'pub-slot-abroad');
      const th = el('th', 'turn-col', el('div', 'pub-slot', el('span', 'slot-name', el('i', 'slot-dot'), `Clip ${i + 1}`), remove), el('div', 'pub-slot-times', time('from'), el('span', '', 'to'), time('to')), abroad);
      abroadLines.set(i, abroad);
      th.style.setProperty('--slot', SLOT_COLOURS[i]);
      return th;
    });
    const add = windows.length < SLOTS_MAX ? el('th', 'pub-add', button([icon('plus'), 'Add a clip'], 'pub-ghost', addColumn)) : null;
    thead.replaceChildren(el('tr', '', el('th', 'pub-day-head', 'Day'), ...heads, add));
    drawAbroad();
  };
  /** Each column's window in New York and Los Angeles, today, kept in step with its fields (the owner aims at America too). */
  const abroadLines = new Map<number, HTMLElement>();
  const drawAbroad = () => {
    const day = zonedDate(new Date());
    for (const [i, line] of abroadLines) {
      const w = windows[i];
      if (!w || Number.isNaN(toMinutes(w.from)) || Number.isNaN(toMinutes(w.to))) {
        line.replaceChildren();
        continue;
      }
      const span = (zone: string, label: string) => {
        const f = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone });
        return el('span', '', `${f.format(zonedInstant(day, toMinutes(w.from)))}–${f.format(zonedInstant(day, toMinutes(w.to)))} ${label}`);
      };
      line.replaceChildren(span('America/New_York', 'New York'), span('America/Los_Angeles', 'Los Angeles'));
    }
  };
  const drawBody = () => {
    const nowDate = new Date();
    const now = nowDate.getTime();
    const day = zonedDate(nowDate);
    const shown = planWindows();
    const { plan: turns, late, needsTexts } = plan();
    const byId = new Map(data.clips.map((c) => [c.id, c]));
    const lastPlanned = turns.filter((t) => t.clipId !== null).at(-1)?.date ?? day;
    const lastDay = [addDays(day, 2), lastPlanned].sort().at(-1)!;
    const at = new Map(turns.map((t) => [`${t.date}|${t.index}`, t]));
    const upNext = turns.find((t) => t.clipId !== null);
    const rows: HTMLTableRowElement[] = [];
    for (let date = day; date <= lastDay; date = addDays(date, 1)) {
      const cells = shown.map((_, i) => {
        const turn = at.get(`${date}|${i}`);
        const td = el('td', 'turn-td');
        td.style.setProperty('--slot', SLOT_COLOURS[i]);
        if (!turn) td.append(el('div', 'turn-cell past', el('span', '', 'Gone by')));
        else {
          const clip = turn.clipId === null ? undefined : byId.get(turn.clipId);
          const time = slotClock.format(new Date(turn.at));
          let cell: HTMLElement;
          if (clip) {
            // The title opens the clip, the handle moves it: the cell itself is no button, so neither sits in the other.
            cell = el(
              'div',
              turn === upNext ? 'turn-cell filled next' : 'turn-cell filled',
              clipThumb(clip, now),
              el(
                'div',
                'turn-copy',
                turn === upNext ? el('span', 'turn-next', `Up next, ${inTime(turn.at, now)}`) : null,
                el('strong', 'turn-time', time),
                Object.assign(el('button', 'pub-clip-title turn-title', clip.title), { type: 'button', title: `Open “${clip.title}”` }),
                el('small', '', `On the server until ${momentFormat.format(new Date(clip.expiresAt))}`),
              ),
            );
            cell.append(grip(cell, clip, 'turns'));
            openable(cell, clip.id, clip.title, false);
          } else cell = el('div', 'turn-cell empty', el('strong', 'turn-time', time), el('span', '', 'No clip ready'));
          td.append(cell);
        }
        return td;
      });
      // Under the add column, the rows keep its width empty.
      const spare = windows.length < SLOTS_MAX ? el('td', 'pub-add-td') : null;
      rows.push(row(el('div', 'turn-day', el('strong', '', planDay(date, day)), el('small', '', date === day || date === addDays(day, 1) ? planDayFormat.format(zonedInstant(date, 720)) : '')), ...cells, spare));
    }
    tbody.replaceChildren(...rows);
    const titles = (ids: number[]) => ids.map((id) => `“${byId.get(id)?.title ?? id}”`).join(', ');
    notes.replaceChildren(
      ...[
        late.length ? el('p', 'pub-note warn', `${titles(late)} ${late.length === 1 ? 'runs' : 'run'} out before ${late.length === 1 ? 'its' : 'their'} turn. Keep unposted takes longer, or add a clip a day.`) : null,
        needsTexts.length ? el('p', 'pub-note', `${titles(needsTexts.map((c) => c.id))} ${needsTexts.length === 1 ? 'waits' : 'wait'} for ${needsTexts.length === 1 ? 'its' : 'their'} texts: paste them on the Videos page to put ${needsTexts.length === 1 ? 'it' : 'them'} in the plan.`) : null,
      ].filter((n): n is HTMLParagraphElement => n !== null),
    );
  };
  board.append(
    control,
    el(
      'header',
      'pub-section-head',
      el('h2', '', 'Plan'),
      el('p', '', 'Each column is one clip a day, Belgrade time. Set its window in its head; the exact minute changes every day. Drag a clip by its handle onto another to swap their places.'),
      el('div', 'pub-head-tools', saveState, backToTakes),
    ),
    el('div', 'table-scroll pub-grid', el('table', 'data turns', thead, tbody)),
    notes,
  );

  // ── What is on the server ──
  const server = el('section', 'pub-server');
  const drawServer = () => {
    const now = Date.now();
    const { status } = plan();
    const bytes = data.held.bytes + data.expired.bytes;
    const files = data.held.clips + data.expired.clips;
    const bar = el('span', 'pub-meter', el('i'));
    bar.style.setProperty('--fill', `${Math.min(100, (bytes / R2_FREE_BYTES) * 100)}%`);
    bar.classList.toggle('full', bytes >= R2_FREE_BYTES * 0.9);
    const refresh = button([icon('restore'), 'Clean up now'], 'pub-ghost small-ghost', async () => {
      try {
        const result = await api<SweepResponse>('POST', '/api/admin/publishing/sweep');
        data = result;
        flash(result.swept.clips || result.swept.bytes ? `Deleted ${count(result.swept.clips, 'recording')} past ${count(result.clipDays, 'day')}: ${sizeText(result.swept.bytes)} freed.` : 'Nothing to delete: every recording is within its days.', 'ok');
      } catch (err) {
        flash(errorText(err), 'error');
      }
      draw();
    });
    const days = el('input');
    days.setAttribute('type', 'number');
    Object.assign(days, { name: 'clipDays', min: String(CLIP_DAYS_MIN), max: String(CLIP_DAYS_MAX), step: '1', inputMode: 'numeric', value: String(data.clipDays) });
    days.setAttribute('aria-label', 'Days an unposted clip stays on the server');
    days.addEventListener('change', async () => {
      const n = Number(days.value);
      if (!Number.isInteger(n) || n < CLIP_DAYS_MIN || n > CLIP_DAYS_MAX) return flash(`Days must be a whole number from ${CLIP_DAYS_MIN} to ${CLIP_DAYS_MAX}.`, 'error');
      const ok = await act(async () => {
        data = await api<PublishingResponse>('PUT', '/api/admin/publishing', { clipDays: n });
      }, `An unposted clip now stays ${count(n, 'day')}.`);
      if (ok) draw();
    });
    const STATUS: Record<ClipStatus['kind'], [string, string]> = {
      planned: ['pill active', ''],
      tiktok: ['pill', 'Waits for TikTok'],
      texts: ['pill canceled', 'Needs its texts'],
      late: ['pill canceled', 'Runs out before its turn'],
      expired: ['pill suspended', 'Past its days'],
      off: ['pill', 'Skipped'],
      failed: ['pill suspended', 'Failed'],
    };
    // In the order they go out: those with a turn by its time, then those waiting that run out first
    // (in the order they wait), then the rest, the first to run out first.
    const { waiting } = plan();
    const place = (c: ServerClip) => {
      const s = status.get(c.id);
      if (s?.kind === 'planned') return [0, Date.parse(s.slot.at)];
      const i = waiting.findIndex((w) => w.id === c.id);
      return i >= 0 ? [1, i] : [2, Date.parse(c.expiresAt)];
    };
    const listed = [...data.clips].sort((a, b) => {
      const [pa, ka] = place(a);
      const [pb, kb] = place(b);
      return pa - pb || ka - kb;
    });
    const queued = new Set(waiting.map((c) => c.id));
    const rows = listed.map((c) => {
      const s = status.get(c.id);
      const ends = Date.parse(c.expiresAt);
      const [pillClass, pillText] = s ? STATUS[s.kind] : ['pill', 'Waiting'];
      const pill = el('span', pillClass, s?.kind === 'planned' ? `${dayWord(s.slot.at).replace(/^./, (l) => l.toUpperCase())}, ${slotClock.format(new Date(s.slot.at))}` : pillText);
      const failure = c.autoFailedAt ? data.jobs.find((j) => j.videoId === c.id && j.state === 'failed') : undefined;
      // Beside its status, the one thing to do about it: a failure tried again, a skipped clip put
      // back, one on its way skipped (it then waits here to be posted by hand). Automatic publishing
      // itself has one switch, at the top: these only say which clips it takes.
      const setAuto = (on: boolean, done: string) => async () => {
        const ok = await act(async () => {
          await api('PUT', `/api/admin/videos/${c.id}/auto`, { on });
          await reload();
        }, done);
        if (ok) draw();
      };
      const kind = s?.kind;
      const action = c.autoFailedAt
        ? button('Try again', 'pub-ghost small-ghost', setAuto(true, `“${c.title}” is back in the plan.`))
        : kind === 'off'
          ? button('Put back', 'pub-ghost small-ghost', setAuto(true, `“${c.title}” is back in the plan.`))
          : kind === 'planned' || kind === 'late' || kind === 'texts'
            ? Object.assign(button('Skip', 'pub-ghost small-ghost', setAuto(false, `“${c.title}” is skipped: it waits here for you to post it by hand.`)), {
                title: 'Leave this clip out of automatic publishing: it waits here for you to post it by hand',
              })
            : null;
      const remove = iconButton('trash', `Delete “${c.title}” from the server`, async () => {
        if (!(await ask({ title: `Delete “${c.title}” from the server?`, text: `Its file goes now (${sizeText(c.bytes)}). The video stays in your library, and Publish asks for the file from your disk should you want it after all.`, yes: 'Delete the file', danger: true })))
          return;
        const ok = await act(async () => {
          await api('DELETE', `/api/admin/videos/${c.id}/clip`);
          await reload();
        }, `“${c.title}” is off the server: ${sizeText(c.bytes)} freed.`);
        if (ok) draw();
      });
      // Its file back down from the server, under the name Record gave it.
      const save =
        ends > now
          ? iconButton('download', `Download “${c.title}” from the server`, async () => {
              try {
                await downloadClip(c.id);
                flash(`Downloading “${c.title}”.`, 'ok');
              } catch (err) {
                flash(`Not downloaded: ${errorText(err)}`, 'error');
              }
            })
          : null;
      const where = c.posted.length ? `On ${listPlatforms(c.posted)}` : 'Not posted yet';
      const line = el('li', c.auto ? 'pub-clip' : 'pub-clip off');
      line.append(
        queued.has(c.id) ? grip(line, c, 'pub-clips') : el('span', 'queue-grip-none'),
        clipThumb(c, now),
        el(
          'div',
          'pub-clip-name',
          Object.assign(el('button', 'pub-clip-title', c.title), { type: 'button', title: `Open “${c.title}”` }),
          el('span', '', `${GAME_LABELS[c.game as Game] ?? c.game}. ${where}.`),
          failure ? el('small', 'pub-run-why', `${failure.platform ? PLATFORM_NAMES[failure.platform] : 'It'}: ${failure.message ?? 'it failed'}`) : null,
        ),
        el('div', 'pub-clip-status', pill, action),
        el('div', 'pub-clip-ends', el('span', '', ends > now ? `Until ${momentFormat.format(new Date(ends))}` : 'Its days are over'), el('small', ends - now < 86_400_000 ? 'soon' : '', ends > now ? inTime(c.expiresAt, now) : 'Goes with your next recording, or Clean up now')),
        el('span', 'pub-clip-size', sizeText(c.bytes)),
        el('span', 'pub-clip-tools', save, remove),
      );
      return openable(line, c.id, c.title, false);
    });
    // The files here within their days, the ones wanted checked and saved one after another.
    const held = listed.filter((c) => Date.parse(c.expiresAt) > now);
    const saveAll = held.length
      ? button([icon('download'), 'Download'], 'pub-ghost small-ghost', async () => {
          const ids = await pickMany({
            title: 'Download from the server',
            text: 'Check the recordings to save. Each goes to your Downloads under the name Record gave it.',
            items: held.map((c) => ({
              id: c.id,
              label: c.title,
              detail: `${planDayFormat.format(new Date(c.recordedAt))}, ${sizeText(c.bytes)}, ${c.posted.length ? `on ${listPlatforms(c.posted)}` : 'not posted yet'}`,
              image: `/api/admin/videos/${c.id}/clip/cover`,
            })),
            yes: (n) => (n ? `Download ${n}` : 'Download'),
          });
          if (!ids.length) return;
          saveAll!.disabled = true;
          const missed: string[] = [];
          const saved = await downloadClips(ids, (done, all, failed) => {
            saveAll!.lastChild!.textContent = `Downloading ${done} of ${all}…`;
            if (failed !== null) missed.push(held.find((c) => c.id === failed)?.title ?? String(failed));
          });
          if (missed.length) flash(`${saved} downloaded; not on the server any more: ${missed.join(', ')}.`, 'error');
          else flash(`${count(saved, 'file')} on the way to your Downloads${saved > 1 ? '. If Chrome asks about several downloads, allow it' : ''}.`, 'ok');
          draw();
        })
      : null;
    if (saveAll) saveAll.title = 'Choose which recordings here to save from the server';
    server.replaceChildren(
      el(
        'header',
        'pub-section-head',
        el('h2', '', 'On the server'),
        saveAll,
        el('p', '', 'Every recording you save waits here to be posted, in the order it goes out. Drag one by its handle onto another to swap their places. Once it is on Instagram, YouTube and TikTok its file is deleted from the server; the video stays in your library. Click one to open it.'),
      ),
      // One bar, three parts, each saying what it is for: what the server holds, then the two
      // that decide when a file leaves, each with its control and a line on it.
      el(
        'div',
        'pub-server-bar',
        el(
          'div',
          'pub-setting pub-storage',
          el('span', 'pub-setting-name', 'Space used'),
          el('div', 'pub-storage-figure', el('strong', '', sizeText(bytes)), el('span', '', `of the ${sizeText(R2_FREE_BYTES)} free`)),
          bar,
          el('p', '', `${count(files, 'recording')} on the server.`),
        ),
        el(
          'div',
          'pub-setting',
          el('label', 'pub-setting-control', el('span', 'pub-setting-name', 'Delete unposted clips after'), el('span', 'pub-inline', days, el('span', '', 'days'))),
          el('p', '', `A clip not yet on all three is deleted from the server after this, so the free ${sizeText(R2_FREE_BYTES)} never fills. Posted clips go at once.`),
        ),
        el(
          'div',
          data.expired.clips ? 'pub-setting warn' : 'pub-setting',
          el('div', 'pub-setting-control', el('span', 'pub-setting-name', 'Clips past their days'), refresh),
          el(
            'p',
            '',
            data.expired.clips
              ? `${count(data.expired.clips, 'clip')} (${sizeText(data.expired.bytes)}) ${data.expired.clips === 1 ? 'waits' : 'wait'} to be deleted. Your next recording deletes ${data.expired.clips === 1 ? 'it' : 'them'}, or clean up now.`
              : 'None now. Those past their days are deleted when you save your next recording, or when you clean up.',
          ),
        ),
      ),
      rows.length ? el('ul', 'pub-clips', ...rows) : el('p', 'pub-muted', 'No recording of yours is on the server. Each take goes up as soon as it is saved.'),
    );
  };

  // While a publish is under way the page follows it, every ten seconds, while it is in view.
  let following = 0;
  const follow = () => {
    window.clearTimeout(following);
    if (!data.jobs.some((j) => j.state === 'running')) return;
    following = window.setTimeout(async () => {
      if (!document.hidden) await reload().catch(() => undefined);
      draw();
    }, 10_000);
  };
  // The clock moves while the page is open: each minute, turns gone by and the countdowns follow.
  window.setInterval(() => {
    if (document.hidden) return;
    drawControl();
    drawBody();
  }, 60_000);
  const draw = () => {
    drawControl();
    drawBody();
    drawServer();
    follow();
    backToTakes.hidden = !data.ordered;
    restoreFocus();
  };
  drawHead();
  draw();
  root.replaceChildren(viewHead('Publishing', 'What goes out when, and what waits on the server to go. Click a recording to open it.'), board, server, runsSection);
}

// ── Start ─────────────────────────────────────────────────────────────────

bindThemeToggle($('#theme'));
const current = view === 'user' ? 'users' : view;
for (const a of document.querySelectorAll<HTMLAnchorElement>('.side-nav a')) if (a.dataset.view === current) a.setAttribute('aria-current', 'page');

const VIEWS: Record<string, () => Promise<void>> = { overview, users, user, plans: plansView, log: () => log(), emails, subscribers, publishing, messages };
// The sidebar's Messages count, live on every admin page: read on each connection, moved by what arrives.
onLive((event) => event.type === 'support' && paintMessagesCount(event.unread));
onConnect(() => void api<AdminThreadsResponse>('GET', '/api/admin/threads').then((r) => paintMessagesCount(r.unread), () => undefined));
void loadAccount()
  .then((account) => {
    me = account;
    paintPreview(account);
    $('#me').replaceChildren(avatar(account.account), el('span', 'me-name', displayName(account.account)));
    return (VIEWS[view] ?? overview)();
  })
  .catch((err) => root.replaceChildren(el('p', 'empty', `This page could not be loaded: ${errorText(err)}.`)))
  .finally(() => root.removeAttribute('aria-busy'));
