import {
  PLAN_TONES,
  CLIP_DAYS_MAX,
  CLIP_DAYS_MIN,
  PRICE_INTERVALS,
  R2_FREE_BYTES,
  SUBSCRIPTION_STATUSES,
  type AccountResponse,
  type AdminOverview,
  type AdminPlan,
  type AdminPlansResponse,
  type AdminUser,
  type AdminUserResponse,
  type AdminUsersResponse,
  type LogEntry,
  type LogPerson,
  type LogResponse,
  type MailKind,
  type MailResult,
  type MailSetting,
  type MailsResponse,
  type PlanBody,
  type PlanTone,
  type Price,
  type PriceInterval,
  type Platform,
  type PublishJob,
  type PublishingResponse,
  type ServerClip,
  type SettingChange,
  type SweepResponse,
  type UserSort,
  type UserStatus,
} from '../../shared/api.ts';
import { GAME_LABELS, GAMES, LOOK_LABELS, LOOKS, MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS, SOUND_LABELS, SOUNDS, describeFeatures, type Features, type Game } from '../../shared/features.ts';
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
  toMinutes,
  zonedDate,
  waitingClips,
  zonedInstant,
  type ScheduleWindow,
  type Slot,
} from '../../shared/schedule.ts';
import { api } from '../api.ts';
import { loadAccount } from '../session.ts';
import { formatPrice, planEmblem, priceLines } from '../site/pricing.ts';
import { avatar, displayName, type Person } from '../ui/avatar.ts';
import { ask } from '../ui/ask.ts';
import { paintPreview, startPreview } from '../ui/preview.ts';
import { bindThemeToggle } from '../ui/theme.ts';

// The admin area (/admin, superadmins only: the Worker serves these pages to nobody else, and
// checks the role again on every /api/admin request). One script for its seven pages, told apart
// by <body data-view>: the overview, the users and one user, the plans, the log, the emails, the publishing. Lists are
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
  edit: 'M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4',
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
  close: 'M6 6l12 12M18 6 6 18',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  archive: 'M3 4h18v4H3ZM5 8v12h14V8M10 12h4',
  restore: 'M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5M3.5 3.5v5h5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  mail: 'M3 6h18v12H3ZM3 7l9 6 9-6',
  pause: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM10 9v6M14 9v6',
  play: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM10 8.5l5 3.5-5 3.5Z',
  eye: 'M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  card: 'M3 6h18v12H3ZM3 10h18M7 15h4',
  shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6Z',
  layers: 'M12 3 2 8l10 5 10-5ZM2 13l10 5 10-5',
  alert: 'M12 3 2 20h20ZM12 10v4M12 17h.01',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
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
      ['Account', 'Plan', 'Status', 'Joined'],
      newest.users.slice(0, 6).map((u) => row(person(u), planOf(u), statusPill(u.status), cell('quiet', date(u.createdAt)))),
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
      kpi('Suspended', o.users.suspended, true),
      kpi('Videos saved', o.videos),
    ),
    el('div', 'columns', plans, changes),
    accounts,
  );
}

// ── Users ─────────────────────────────────────────────────────────────────

async function users(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const state = {
    q: params.get('q') ?? '',
    plan: params.get('plan') ?? '',
    status: params.get('status') ?? '',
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
  const results = el('section', 'card flush results');
  const total = el('p', '', '\u00a0');
  const head = viewHead('Users', null);
  head.querySelector('.titles')!.append(total);
  root.replaceChildren(head, el('div', 'filters', el('label', 'search', icon('search'), search), plan, status), results);

  const load = async () => {
    const query = new URLSearchParams();
    // Only what differs from the defaults goes in the address, so it stays short to share.
    const defaults: Record<string, unknown> = { q: '', plan: '', status: '', sort: 'joined', dir: 'desc', page: 1 };
    for (const [key, value] of Object.entries(state)) if (value !== defaults[key]) query.set(key, String(value));
    history.replaceState(null, '', `${location.pathname}${query.size ? `?${query}` : ''}`);
    results.setAttribute('aria-busy', 'true');
    try {
      const data = await api<AdminUsersResponse>('GET', `/api/admin/users?${query}`);
      const filtered = state.q || state.plan || state.status;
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
      cell('quiet', u.verified ? 'Confirmed' : 'Not yet'),
    ),
  );
  return table(head, rows, 'No account matches.', 'wide');
}

// ── One user ──────────────────────────────────────────────────────────────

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
    danger,
    changes,
    videos,
  );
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
        el('div', 'choices', ...GAMES.filter((g) => g !== 'ball-race').map((g) => choice(`game-${g}`, GAME_LABELS[g], f.games.includes(g)))),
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
        games: GAMES.filter((g) => g !== 'ball-race' && data.has(`game-${g}`)),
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

const FIELD_LABELS: Record<string, string> = { plan: 'Plan', status: 'Status', endsAt: 'Ends', role: 'Role', source: 'Billing' };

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
    v === null || v === undefined ? '—' : k === 'source' ? (v === 'paddle' ? 'Paddle' : 'by hand') : typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? day(v) : typeof v === 'object' ? '…' : String(v);
  for (const k of ['status', 'endsAt', 'role', 'source']) {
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
  refund: { title: 'Refund or chargeback', text: 'Money goes back: a refund made in Paddle, full or partial, or a bank’s chargeback, and how much.', band: '#d91f1a' },
  publish_failed: { title: 'Not published', text: 'Automatic publishing could not post a recording at its turn: which one, on which platform, and why.', band: '#f97316' },
};

/** Who turned a notice last; every notice starts off. */
function mailStatus(m: MailSetting): string {
  if (!m.updatedAt) return 'Off until you turn it on';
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

/** TikTok's audiences as its posting window names them. */
const TIKTOK_AUDIENCE: Record<string, string> = { PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends', FOLLOWER_OF_CREATOR: 'Followers', SELF_ONLY: 'Only me' };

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
 * their texts and not yet on Instagram or YouTube, oldest take first, into the turns from now on.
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

/**
 * What goes out when, and what the server holds: the schedule (clips a day, each a window of the
 * owner's clock in which its minute is drawn each day), the plan it makes of the recordings on the
 * server, every recording with when its days end, and how long they stay. The plan follows the
 * schedule as it is being edited, before it is saved.
 */
async function publishing(): Promise<void> {
  let data = await api<PublishingResponse>('GET', '/api/admin/publishing');
  let draft: ScheduleWindow[] = data.schedule.windows.map((w) => ({ ...w }));
  const same = (a: ScheduleWindow[], b: ScheduleWindow[]) => a.length === b.length && a.every((w, i) => w.from === b[i].from && w.to === b[i].to);

  // ── Automatic publishing ──
  const autoSwitch = Object.assign(el('input'), { type: 'checkbox' });
  autoSwitch.setAttribute('role', 'switch');
  autoSwitch.setAttribute('aria-label', 'Automatic publishing');
  const autoState = el('div', 'auto-state');
  const tiktokLine = el('div', 'auto-tiktok');
  const autoNext = el('div', 'auto-next');
  const history = el('div', '');
  autoSwitch.addEventListener('change', async () => {
    const on = autoSwitch.checked;
    if (
      on &&
      !(await ask({
        title: 'Turn on automatic publishing?',
        text: 'From the next turn of the schedule, the next recording waiting goes to Instagram and YouTube by itself, and to TikTok where its post was confirmed ahead. Turns already past today are not made up.',
        yes: 'Turn it on',
      }))
    ) {
      autoSwitch.checked = false;
      return;
    }
    autoSwitch.disabled = true;
    const ok = await act(async () => {
      data = await api<PublishingResponse>('PUT', '/api/admin/publishing/auto', { on });
    }, on ? 'Automatic publishing is on: the next turn goes by itself.' : 'Automatic publishing is off: nothing posts by itself.');
    if (!ok) autoSwitch.checked = !on;
    autoSwitch.disabled = false;
    draw();
  });
  const publishNow = button([icon('play'), 'Publish the next one now'], 'ghost', async () => {
    const next = nextPlanned();
    const title = next ? data.clips.find((c) => c.id === next.clipId)?.title : null;
    if (
      !(await ask({
        title: 'Publish the next one now?',
        text: title ? `“${title}” goes now, out of its turn, to ${listPlatforms(goesTo(data.clips.find((c) => c.id === next!.clipId)!))}.` : 'The next recording waiting goes now, out of its turn.',
        yes: 'Publish it now',
      }))
    )
      return;
    publishNow.disabled = true;
    await act(async () => {
      data = await api<PublishingResponse>('POST', '/api/admin/publishing/now');
    }, 'It is going up: its progress shows below.');
    publishNow.disabled = false;
    draw();
  });
  /** The first turn of the saved schedule with a recording in it: what the publisher posts next. */
  const nextPlanned = (): Planned | null => {
    const running = new Set(data.jobs.filter((j) => j.state === 'running' && j.videoId !== null).map((j) => j.videoId!));
    return makePlan(data.schedule.windows, data.clips, data.clipDays, new Date(), running).plan.find((t) => t.clipId !== null) ?? null;
  };
  const drawAuto = () => {
    const today = zonedDate(new Date());
    const when = (iso: string) => `${planDay(zonedDate(new Date(iso)), today).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase())} at ${slotClock.format(new Date(iso))}`;
    autoSwitch.checked = data.auto.on;
    const alarm = data.auto.alarmAt;
    autoState.replaceChildren(
      el('span', data.auto.on ? 'pill active' : 'pill', data.auto.on ? 'On' : 'Off'),
      el(
        'span',
        data.auto.on && !alarm ? 'auto-warn' : '',
        data.auto.on
          ? alarm
            ? `The publisher wakes ${when(alarm)}${data.auto.change.updatedBy ? `, for ${data.auto.change.updatedBy}’s recordings` : ''}.`
            : 'On, but the publisher has no alarm set: turn it off and on again.'
          : alarm
            ? `Nothing posts by itself; the publisher wakes ${when(alarm)} only to finish what is under way.`
            : 'Nothing posts by itself: publish from the Videos page, or turn it on.',
      ),
    );
    const next = nextPlanned();
    const clip = next ? data.clips.find((c) => c.id === next.clipId) : undefined;
    autoNext.replaceChildren(
      ...(next && clip
        ? [
            clipThumb(clip, Date.now()),
            el(
              'div',
              'auto-next-copy',
              el('small', '', data.auto.on ? 'Next' : 'Next, once it is on'),
              el('strong', '', `${when(next.at)} · ${clip.title}`),
              el('span', 'turn-platforms', ...goesTo(clip).map((p) => el('span', `platform-chip ${p}`, PLATFORM_NAMES[p]))),
            ),
          ]
        : [el('p', 'card-text', 'Nothing is planned: no recording waits with its texts and its switch on.')]),
    );
    publishNow.disabled = !next;
    // TikTok for every clip, set once in TikTok's posting window, or each clip confirmed alone.
    const every = data.tiktokEvery;
    if (every) {
      const stop = button('Stop', 'ghost', async () => {
        if (!(await ask({ title: 'Stop TikTok for every clip?', text: 'From now on a clip goes to TikTok only once it is scheduled alone in its posting window.', yes: 'Stop it' }))) return;
        await act(async () => {
          await api('DELETE', '/api/admin/tiktok/every');
          data = await api<PublishingResponse>('GET', '/api/admin/publishing');
        }, 'TikTok for every clip is stopped.');
        draw();
      });
      tiktokLine.replaceChildren(
        el('span', 'platform-chip tiktok', 'TikTok'),
        el('span', '', `Every clip, for ‘${TIKTOK_AUDIENCE[every.privacy] ?? every.privacy}’, each with its own caption.`),
        stop,
      );
    } else {
      tiktokLine.replaceChildren(
        el('span', 'platform-chip tiktok', 'TikTok'),
        el('span', 'muted', 'Only the clips scheduled alone. To send every clip, choose once in any clip’s TikTok window on the Videos page and press Every clip like this.'),
      );
    }
    const RESULT: Record<PublishJob['state'], [string, string]> = {
      running: ['pill canceled', 'Going up…'],
      done: ['pill active', 'Published'],
      failed: ['pill suspended', 'Failed'],
      empty: ['pill', 'No recording ready'],
      missed: ['pill canceled', 'Missed'],
    };
    history.replaceChildren(
      table(
        ['When', 'Recording', 'Where', 'Result', ''],
        data.jobs.map((j) =>
          row(
            el('div', 'clip-ends', el('span', '', momentFormat.format(new Date(j.turnAt ?? j.startedAt))), el('small', '', j.turnAt ? 'Its turn' : 'Started by hand')),
            j.title || '—',
            j.platform ? el('span', `platform-chip ${j.platform}`, PLATFORM_NAMES[j.platform]) : '—',
            // A turn with nothing ready says it in its pill alone.
            el('div', 'clip-status', el('span', RESULT[j.state][0], RESULT[j.state][1]), j.message && j.state !== 'empty' ? el('small', 'job-note', j.message) : null),
            cell('row-end', j.url ? Object.assign(link(j.url, 'Open'), { target: '_blank', rel: 'noopener' }) : null),
          ),
        ),
        'Nothing yet: each turn, and what went where, shows here.',
        'wide jobs-table',
      ),
    );
    // While a publish is under way the page follows it, every ten seconds, while it is in view.
    window.clearTimeout(following);
    if (data.jobs.some((j) => j.state === 'running')) {
      following = window.setTimeout(async () => {
        if (document.hidden) return drawAuto();
        try {
          data = await api<PublishingResponse>('GET', '/api/admin/publishing');
          draw();
        } catch {
          drawAuto();
        }
      }, 10_000);
    }
  };
  let following = 0;

  // ── The schedule ──
  const countPicker = el('div', 'count-picker');
  countPicker.setAttribute('role', 'radiogroup');
  countPicker.setAttribute('aria-label', 'Clips a day');
  const editors = el('div', 'slot-editors');
  const scheduleProblemLine = el('p', 'schedule-problem');
  const scheduleStatus = el('small', '');
  const saveSchedule = button('Save the schedule', '', async () => {
    const problem = scheduleProblem({ windows: draft });
    if (problem) return flash(problem, 'error');
    saveSchedule.disabled = true;
    await act(async () => {
      data = await api<PublishingResponse>('PUT', '/api/admin/publishing/schedule', { windows: draft });
      draft = data.schedule.windows.map((w) => ({ ...w }));
    }, `The schedule is saved: ${count(draft.length, 'clip')} a day.`);
    draw();
  });
  const drawSchedule = () => {
    countPicker.replaceChildren(
      ...Array.from({ length: SLOTS_MAX - SLOTS_MIN + 1 }, (_, i) => {
        const n = SLOTS_MIN + i;
        const b = el('button', n === draft.length ? 'on' : '', String(n));
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(n === draft.length));
        b.addEventListener('click', () => {
          if (n === draft.length) return;
          draft = SCHEDULE_PRESETS[n].map((w) => ({ ...w }));
          draw();
        });
        return b;
      }),
    );
    editors.replaceChildren(
      ...draft.map((w, i) => {
        const time = (which: 'from' | 'to') => {
          const input = el('input');
          input.setAttribute('type', 'time');
          Object.assign(input, { step: '60', value: w[which], required: true });
          input.setAttribute('aria-label', `Clip ${i + 1}, ${which === 'from' ? 'from' : 'until'}`);
          input.addEventListener('change', () => {
            draft[i] = { ...draft[i], [which]: input.value };
            drawLive();
          });
          return input;
        };
        const width = toMinutes(w.to) - toMinutes(w.from);
        const editor = el(
          'div',
          'slot-editor',
          el('span', 'slot-name', el('i', 'slot-dot'), `Clip ${i + 1}`),
          el('div', 'slot-times', time('from'), el('span', '', 'to'), time('to')),
          el('small', '', width > 0 ? `A minute drawn in this ${width}-minute window, new each day` : 'Set an end after the start'),
        );
        editor.style.setProperty('--slot', SLOT_COLOURS[i]);
        return editor;
      }),
    );
  };

  // ── How long a recording stays ──
  const days = el('input');
  days.setAttribute('type', 'number');
  Object.assign(days, { name: 'clipDays', min: String(CLIP_DAYS_MIN), max: String(CLIP_DAYS_MAX), step: '1', inputMode: 'numeric' });
  const daysStatus = el('small', '');
  const saveDays = button('Save', '', async () => {
    const n = Number(days.value);
    if (!Number.isInteger(n) || n < CLIP_DAYS_MIN || n > CLIP_DAYS_MAX) return flash(`Days must be a whole number from ${CLIP_DAYS_MIN} to ${CLIP_DAYS_MAX}.`, 'error');
    saveDays.disabled = true;
    await act(async () => {
      data = await api<PublishingResponse>('PUT', '/api/admin/publishing', { clipDays: n });
    }, `A recording now stays ${count(n, 'day')} on the server.`);
    draw();
  });

  // ── The plan and the server ──
  const planHead = el('div', 'publish-draft');
  const planTable = el('div', 'table-scroll');
  const planNotes = el('div', 'publish-notes');
  const total = el('div', 'storage-total');
  const totalBar = el('div', 'storage-bar', el('i'));
  totalBar.setAttribute('aria-hidden', 'true');
  const totalNote = el('p', 'card-text');
  const clipList = el('div', '');
  const refresh = button([icon('restore'), 'Refresh'], 'ghost', async () => {
    refresh.disabled = true;
    try {
      const result = await api<SweepResponse>('POST', '/api/admin/publishing/sweep');
      data = result;
      flash(
        result.swept.clips || result.swept.bytes
          ? `Deleted ${count(result.swept.clips, 'recording')} past ${count(result.clipDays, 'day')}: ${sizeText(result.swept.bytes)} freed.`
          : `Nothing to delete: every recording is within ${count(result.clipDays, 'day')}.`,
        'ok',
      );
    } catch (err) {
      flash(errorText(err), 'error');
    } finally {
      refresh.disabled = false;
      draw();
    }
  });
  refresh.title = 'Reads the time again and deletes the recordings past their days from the server';

  const changeLine = (c: SettingChange, fallback: string) => (c.updatedAt ? `Set by ${c.updatedBy ?? 'a deleted account'}, ${when(c.updatedAt)}.` : fallback);

  /** What follows the schedule as it is typed: the window lines, the plan and the list. */
  const drawLive = () => {
    const nowDate = new Date();
    const now = nowDate.getTime();
    const problem = scheduleProblem({ windows: draft });
    const edited = !same(draft, data.schedule.windows);
    scheduleProblemLine.textContent = problem ?? '';
    scheduleProblemLine.hidden = !problem;
    saveSchedule.disabled = Boolean(problem) || !edited;
    scheduleStatus.textContent = edited ? 'Not saved yet: the plan below shows it as it would be.' : changeLine(data.scheduleChange, `Not set yet: the suggested ${count(draft.length, 'clip')} a day.`);
    for (const [i, editor] of [...editors.children].entries()) {
      const w = draft[i];
      const width = toMinutes(w.to) - toMinutes(w.from);
      editor.querySelector('small')!.textContent = width > 0 ? `A minute drawn in this ${width}-minute window, new each day` : 'Set an end after the start';
    }

    const windows = problem ? data.schedule.windows : draft;
    const running = new Set(data.jobs.filter((j) => j.state === 'running' && j.videoId !== null).map((j) => j.videoId!));
    const { plan, late, needsTexts, waiting, status } = makePlan(windows, data.clips, data.clipDays, nowDate, running);
    drawAuto();
    const byId = new Map(data.clips.map((c) => [c.id, c]));
    const today = zonedDate(nowDate);

    // The plan: a row a day, a column a clip of the day, from today to the last day with a clip (three days at least).
    const lastPlanned = plan.filter((s) => s.clipId !== null).at(-1)?.date ?? today;
    const lastDay = [addDays(today, 2), lastPlanned].sort().at(-1)!;
    const turns = new Map(plan.map((s) => [`${s.date}|${s.index}`, s]));
    const head = el(
      'tr',
      '',
      el('th', '', 'Day'),
      ...windows.map((w, i) => {
        const th = el('th', 'turn-col', el('span', 'slot-name', el('i', 'slot-dot'), `Clip ${i + 1}`), el('small', '', `${w.from}–${w.to}`));
        th.style.setProperty('--slot', SLOT_COLOURS[i]);
        return th;
      }),
    );
    const rows: HTMLTableRowElement[] = [];
    for (let date = today; date <= lastDay; date = addDays(date, 1)) {
      const cells = windows.map((_, i) => {
        const turn = turns.get(`${date}|${i}`);
        const td = el('td', 'turn-td');
        td.style.setProperty('--slot', SLOT_COLOURS[i]);
        if (!turn) {
          td.append(el('div', 'turn-cell past', el('span', '', 'Past')));
          return td;
        }
        const at = slotClock.format(new Date(turn.at));
        const clip = turn.clipId === null ? undefined : byId.get(turn.clipId);
        if (!clip) {
          td.append(el('div', 'turn-cell empty', el('strong', 'turn-time', at), el('span', '', 'No clip ready')));
          return td;
        }
        const platforms = goesTo(clip);
        td.append(
          el(
            'div',
            'turn-cell filled',
            clipThumb(clip, now),
            el(
              'div',
              'turn-copy',
              el('strong', 'turn-time', at),
              el('span', 'turn-title', clip.title),
              el('span', 'turn-platforms', ...platforms.map((p) => el('span', `platform-chip ${p}`, PLATFORM_NAMES[p]))),
              el('small', '', `File until ${momentFormat.format(new Date(clip.expiresAt))}`),
            ),
          ),
        );
        return td;
      });
      rows.push(row(el('div', 'turn-day', el('strong', '', planDay(date, today)), el('small', '', date === today || date === addDays(today, 1) ? planDayFormat.format(zonedInstant(date, 720)) : '')), ...cells));
    }
    planTable.replaceChildren(el('table', 'data turns', el('thead', '', head), el('tbody', '', ...rows)));
    planHead.textContent = edited && !problem ? 'Draft' : '';
    planHead.hidden = !(edited && !problem);

    const titles = (ids: number[]) => ids.map((id) => `“${byId.get(id)?.title ?? id}”`).join(', ');
    const notes = [
      data.auto.on
        ? el('p', 'publish-note on', icon('play'), el('span', '', 'Automatic publishing is on: each turn above goes by itself, to Instagram and YouTube, and to TikTok where its post was confirmed ahead (Schedule in its posting window on the Videos page).'))
        : el('p', 'publish-note info', icon('pause'), el('span', '', 'Automatic publishing is off: this is the order it will follow once it is on. Until then, publish each one from the Videos page.')),
      late.length
        ? el('p', 'publish-note warn', icon('alert'), el('span', '', `${count(late.length, 'recording')} ${late.length === 1 ? 'runs' : 'run'} out before ${late.length === 1 ? 'its' : 'their'} turn: ${titles(late)}. Keep recordings longer below, or post more a day.`))
        : null,
      needsTexts.length
        ? el('p', 'publish-note', icon('edit'), el('span', '', `${count(needsTexts.length, 'recording')} ${needsTexts.length === 1 ? 'waits' : 'wait'} for ${needsTexts.length === 1 ? 'its' : 'their'} texts and ${needsTexts.length === 1 ? 'is' : 'are'} left out until they are pasted on the Videos page: ${titles(needsTexts.map((c) => c.id))}.`))
        : null,
      waiting.length ? null : el('p', 'publish-note', icon('layers'), el('span', '', 'Nothing waits to go out: record more, or paste the texts of those that need them.')),
    ];
    planNotes.replaceChildren(...notes.filter((n): n is HTMLParagraphElement => n !== null));

    // Every recording on the server, the first to run out first.
    const listed = [...data.clips].sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
    const statusPillFor = (s: ClipStatus | undefined): HTMLElement => {
      switch (s?.kind) {
        case 'planned':
          return el('span', 'pill active', `Goes ${planDay(s.slot.date, today).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase())}, ${slotClock.format(new Date(s.slot.at))}`);
        case 'tiktok':
          return el('span', 'pill', 'Waits for TikTok');
        case 'texts':
          return el('span', 'pill canceled', 'Needs its texts');
        case 'late':
          return el('span', 'pill canceled', 'Runs out before its turn');
        case 'expired':
          return el('span', 'pill suspended', 'Past its days');
        case 'off':
          return el('span', 'pill', 'Kept out');
        case 'failed':
          return el('span', 'pill suspended', 'Failed: set aside');
        default:
          return el('span', 'pill', 'Waiting');
      }
    };
    clipList.replaceChildren(
      table(
        ['', 'Recording', 'Recorded', 'Its days end', 'Status', 'Auto', 'Size', ''],
        listed.map((c) => {
          const ends = Date.parse(c.expiresAt);
          const lastDay = ends - now < 86_400_000;
          const remove = iconButton('trash', `Delete “${c.title}” from the server`, async () => {
            const sure = await ask({
              title: `Delete “${c.title}” from the server?`,
              text: `Its file goes now (${sizeText(c.bytes)}). The video stays in your library, and Publish asks for the file from your disk should you want it after all.`,
              yes: 'Delete the file',
              danger: true,
            });
            if (!sure) return;
            remove.disabled = true;
            const ok = await act(async () => {
              await api('DELETE', `/api/admin/videos/${c.id}/clip`);
              data = await api<PublishingResponse>('GET', '/api/admin/publishing');
            }, `“${c.title}” is off the server: ${sizeText(c.bytes)} freed.`);
            if (ok) draw();
            else remove.disabled = false;
          });
          // Its switch for automatic publishing: off keeps it out of the plan; either way a failure is cleared (Try again).
          const auto = Object.assign(el('input'), { type: 'checkbox', checked: c.auto });
          auto.setAttribute('role', 'switch');
          auto.setAttribute('aria-label', `${c.title}: publish automatically`);
          auto.addEventListener('change', async () => {
            auto.disabled = true;
            const on = auto.checked;
            const ok = await act(async () => {
              await api('PUT', `/api/admin/videos/${c.id}/auto`, { on });
              data = await api<PublishingResponse>('GET', '/api/admin/publishing');
            }, on ? `“${c.title}” goes at its turn.` : `“${c.title}” is kept out of automatic publishing.`);
            if (!ok) auto.checked = !on;
            draw();
          });
          const retry = c.autoFailedAt
            ? button('Try again', 'ghost', async () => {
                const ok = await act(async () => {
                  await api('PUT', `/api/admin/videos/${c.id}/auto`, { on: true });
                  data = await api<PublishingResponse>('GET', '/api/admin/publishing');
                }, `“${c.title}” is back in the plan.`);
                if (ok) draw();
              })
            : null;
          const failure = c.autoFailedAt ? data.jobs.find((j) => j.videoId === c.id && j.state === 'failed') : undefined;
          return row(
            cell('thumb-cell', clipThumb(c, now)),
            el(
              'div',
              'clip-name',
              el('strong', '', c.title),
              el('small', '', `${GAME_LABELS[c.game as Game] ?? c.game} · ${c.posted.length ? `on ${c.posted.map((p) => PLATFORM_NAMES[p]).join(', ')}` : 'not posted yet'}${c.tiktokReady && !c.posted.includes('tiktok') ? ' · TikTok confirmed' : ''}`),
              failure ? el('small', 'clip-failure', `${failure.platform ? PLATFORM_NAMES[failure.platform] : 'It'}: ${failure.message ?? 'it failed'}`) : null,
            ),
            date(c.recordedAt),
            ends > now
              ? el('div', 'clip-ends', el('span', '', momentFormat.format(new Date(ends))), el('small', lastDay ? 'soon' : '', inTime(c.expiresAt, now)))
              : el('div', 'clip-ends', el('span', '', momentFormat.format(new Date(ends))), el('small', 'soon', 'Deleted by the next take, or Refresh')),
            el('div', 'clip-status', statusPillFor(status.get(c.id)), retry),
            el('span', 'switch', auto),
            cell('num', sizeText(c.bytes)),
            cell('row-end', remove),
          );
        }),
        'No recording of yours is on the server: each take goes up as soon as it is saved, and leaves once it is on Instagram, YouTube and TikTok.',
        'wide clips-table',
      ),
    );
  };

  /** Everything, from `data` as the server last answered. */
  const draw = () => {
    days.value = String(data.clipDays);
    saveDays.disabled = false;
    daysStatus.textContent = changeLine(data.clipDaysChange, `Not set yet: the default, ${count(data.clipDays, 'day')}.`);
    // Everything in the bucket's clips, everyone's, first frames and files past their days included: what R2 counts.
    const bytes = data.held.bytes + data.expired.bytes;
    const clips = data.held.clips + data.expired.clips;
    total.replaceChildren(el('strong', '', sizeText(bytes)), el('span', '', `of ${sizeText(R2_FREE_BYTES)} free · ${count(clips, 'recording')}`));
    totalBar.style.setProperty('--fill', `${Math.min(100, (bytes / R2_FREE_BYTES) * 100)}%`);
    totalBar.classList.toggle('full', bytes >= R2_FREE_BYTES * 0.9);
    const one = data.expired.clips === 1;
    totalNote.textContent = data.expired.clips
      ? `${count(data.expired.clips, 'recording')} past ${count(data.clipDays, 'day')} (${sizeText(data.expired.bytes)}) ${one ? 'waits' : 'wait'} to be deleted: the next take deletes ${one ? 'it' : 'them'}, or Refresh now.`
      : 'A recording leaves as soon as it is on Instagram, YouTube and TikTok, or with Delete below. Past 10 GB, R2 bills $0.015 a GB a month.';
    drawSchedule();
    drawLive();
  };
  draw();

  root.replaceChildren(
    viewHead('Publishing', 'What goes out when, on your clock (Belgrade): the clips a day and their times, the plan they make of the recordings on the server, and what those take.'),
    el(
      'section',
      'card auto-card',
      cardHead('Automatic publishing', el('span', 'switch', autoSwitch)),
      autoState,
      tiktokLine,
      autoNext,
      el('div', 'row-actions', publishNow),
      history,
    ),
    el('section', 'card storage-card', cardHead('On the server', refresh), total, totalBar, totalNote),
    el(
      'div',
      'publish-grid',
      el(
        'section',
        'card schedule-card',
        cardHead('Schedule'),
        el('p', 'card-text', 'How many clips go out a day, and for each a window: its minute is drawn in it, new every day, so posts never land at the same time. Picking a number starts from suggested times.'),
        el('div', 'field', el('span', '', 'Clips a day'), countPicker),
        editors,
        scheduleProblemLine,
        el('div', 'row-actions', saveSchedule, scheduleStatus),
      ),
      el(
        'section',
        'card',
        cardHead('An unposted take stays'),
        el('p', 'card-text', 'Each take goes to the server and leaves as soon as it is on Instagram, YouTube and TikTok. One never posted everywhere is deleted after these days: a safety for takes you do not post.'),
        el('label', 'field', el('span', '', `Days (${CLIP_DAYS_MIN} to ${CLIP_DAYS_MAX})`), days),
        el('div', 'row-actions', saveDays, daysStatus),
      ),
    ),
    el('section', 'card publish-plan', cardHead('Plan', planHead), planTable, planNotes),
    el('section', 'card publish-clips', cardHead('Recordings on the server'), clipList),
  );
}

// ── Start ─────────────────────────────────────────────────────────────────

bindThemeToggle($('#theme'));
const current = view === 'user' ? 'users' : view;
for (const a of document.querySelectorAll<HTMLAnchorElement>('.side-nav a')) if (a.dataset.view === current) a.setAttribute('aria-current', 'page');

const VIEWS: Record<string, () => Promise<void>> = { overview, users, user, plans: plansView, log: () => log(), emails, publishing };
void loadAccount()
  .then((account) => {
    me = account;
    paintPreview(account);
    $('#me').replaceChildren(avatar(account.account), el('span', 'me-name', displayName(account.account)));
    return (VIEWS[view] ?? overview)();
  })
  .catch((err) => root.replaceChildren(el('p', 'empty', `This page could not be loaded: ${errorText(err)}.`)))
  .finally(() => root.removeAttribute('aria-busy'));
