import type { InboxResponse, LiveEvent, Notice, NoticeKind, Thread, ThreadMessage, ThreadResponse } from '../shared/api.ts';
import { api } from './api.ts';
import { onConnect, onLive } from './live.ts';

// The account's inbox on its own pages (the studio, Videos, Account; bindAccountChrome in
// src/ui/plan.ts starts it): what BounceReel Support gives and tells it (worker/inbox.ts).
//
//   - A bell beside the theme button, with the unread count.
//   - The drop: a notice arriving is shown at once in the middle of the screen, its colour its kind
//     (a gift violet, a plan sky, a message yellow) and its one big word ("+30", the plan) set large;
//     closing it, by its button, Escape or a click outside, reads it. Several wait their turn. On
//     arrival at a page, the unread ones (three at most) are shown the same way: a notice sent
//     while the account was away is not missed.
//   - The inbox, under the bell: every notice, the unread tinted, Mark all as read; a notice opens
//     in the drop again, a message opens its conversation in place, where the account answers while
//     Support keeps it open.
//
// Its styles are src/inbox.css, linked in the head of every page behind the sign-in.
// What arrives comes over the page's live connection (src/live.ts); on each connection the inbox is
// read again from D1, so nothing sent while the page was closed or offline is lost.

const SVG = 'http://www.w3.org/2000/svg';

/** Each kind's mark in the inbox, drawn as the site's icons are (24 px, a 1.8 stroke). */
const PATHS: Record<NoticeKind | 'bell' | 'back' | 'send' | 'close', string[]> = {
  gift: ['M4 11h16v9H4z', 'M3 7.5h18V11H3z', 'M12 7.5V20', 'M12 7.5C10.5 4 7 4 7 6s3.5 1.5 5 1.5c1.5 0 5 .5 5-1.5s-3.5-2-5 1.5Z'],
  plan: ['m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z'],
  message: ['M20 12.5a7.5 7.5 0 0 1-11 6.6L4 20l1.1-4.2A7.5 7.5 0 1 1 20 12.5Z'],
  bell: ['M18 16.5H6c1.2-1.3 1.8-2.6 1.8-4.6V10a4.2 4.2 0 0 1 8.4 0v1.9c0 2 .6 3.3 1.8 4.6Z', 'M10 19.5a2 2 0 0 0 4 0'],
  back: ['M15 5 8 12l7 7'],
  send: ['M4.5 12 20 4.5 15.5 20l-3.2-6.3Z', 'm12.3 13.7 7.7-9.2'],
  close: ['M6 6l12 12M18 6 6 18'],
};

function icon(name: keyof typeof PATHS): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of PATHS[name]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

type Child = Node | string | null | false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const child of children) if (child !== null && child !== false) node.append(child);
  return node;
}

function button(className: string, label: Child | Child[], onClick: () => void, aria?: string): HTMLButtonElement {
  const b = el('button', className, ...(Array.isArray(label) ? label : [label]));
  b.type = 'button';
  if (aria) b.setAttribute('aria-label', aria);
  b.addEventListener('click', onClick);
  return b;
}

const SUPPORT = 'BounceReel Support';
const KIND_NAMES: Record<NoticeKind, string> = { gift: 'A gift', plan: 'Your plan', message: 'A message' };

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

/** "now", "5 min", "3 h", "yesterday", "8 Dec". */
function ago(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h`;
  if (minutes < 48 * 60) return 'yesterday';
  return dayFormat.format(new Date(iso));
}

/** A message's time in its conversation: the hour today, else the day and the hour. */
function stamp(iso: string): string {
  const at = new Date(iso);
  return at.toDateString() === new Date().toDateString() ? timeFormat.format(at) : `${dayFormat.format(at)}, ${timeFormat.format(at)}`;
}

// ── State ─────────────────────────────────────────────────────────────────

let notices: Notice[] = [];
let unread = 0;
let started = false;
/** Shown in the drop on this page already: a reconnection does not show them again. */
const shown = new Set<number>();
const queue: Notice[] = [];
/** The conversation open in the inbox, if one is. */
let conversation: Thread | null = null;

let bell: HTMLButtonElement;
let badge: HTMLElement;
let panel: HTMLElement;
let drop: HTMLDialogElement;

/** Puts the bell beside the theme button and starts listening; once a page, however often called. */
export function startInbox(): void {
  if (started) return;
  const anchor = document.getElementById('theme');
  if (!anchor) return;
  started = true;
  badge = el('span', 'inbox-badge');
  badge.hidden = true;
  // Its name shows in the studio alone, where every icon has one (style.css .quick).
  bell = button('icon-button inbox-bell', [icon('bell'), el('span', 'inbox-name', 'Inbox'), badge], () => (panel.hidden ? openPanel() : closePanel()));
  bell.setAttribute('aria-haspopup', 'dialog');
  bell.setAttribute('aria-expanded', 'false');
  bell.setAttribute('aria-controls', 'inbox-panel');
  anchor.before(bell);

  panel = el('section', 'inbox-panel');
  panel.id = 'inbox-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Inbox');
  panel.hidden = true;
  drop = el('dialog', 'drop');
  drop.addEventListener('close', () => {
    const id = Number(drop.dataset.notice);
    if (id) void read([id]);
    window.setTimeout(showNext, 260);
  });
  // A click outside the card, on the backdrop, closes it as its button does.
  drop.addEventListener('click', (event) => {
    if (event.target === drop) drop.close();
  });
  document.body.append(panel, drop);

  document.addEventListener('pointerdown', (event) => {
    if (!panel.hidden && !panel.contains(event.target as Node) && !bell.contains(event.target as Node) && !drop.open) closePanel();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden && !drop.open) {
      closePanel();
      bell.focus();
    }
  });
  window.addEventListener('resize', place);

  paintBadge();
  // Read at once, and again on each live connection: what came while away is there even when the
  // live part cannot connect. A notice shown is not shown twice (shown).
  void sync();
  onConnect(() => void sync());
  onLive(hear);
}

/** The inbox read again from D1: on each connection, so what came while away is there, and shown. */
async function sync(): Promise<void> {
  try {
    const answer = await api<InboxResponse>('GET', '/api/inbox');
    notices = answer.notices;
    unread = answer.unread;
  } catch {
    return;
  }
  paintBadge();
  if (!panel.hidden && !conversation) paintList();
  // Unread and not yet shown here, the latest three, oldest first.
  const waiting = notices.filter((n) => !n.readAt && !shown.has(n.id)).slice(0, 3).reverse();
  for (const n of waiting) enqueue(n);
}

function hear(event: LiveEvent): void {
  if (event.type === 'notice') {
    if (!notices.some((n) => n.id === event.notice.id)) notices.unshift(event.notice);
    unread = event.unread;
    paintBadge();
    if (!panel.hidden && !conversation) paintList();
    // A message in the conversation open on the screen is read there, as it arrives: no drop over it.
    if (event.notice.threadId !== null && conversation?.id === event.notice.threadId && !panel.hidden) {
      shown.add(event.notice.id);
      void read([event.notice.id]);
      return;
    }
    enqueue(event.notice);
    // What the account may do changed: the page's own numbers follow at once (each page listens).
    if (event.notice.kind !== 'message') document.dispatchEvent(new CustomEvent('account-changed'));
  } else if (event.type === 'read') {
    const at = new Date().toISOString();
    for (const n of notices) if (!n.readAt && (event.ids === null || event.ids.includes(n.id))) n.readAt = at;
    unread = event.unread;
    paintBadge();
    if (!panel.hidden && !conversation) paintList();
  } else if (event.type === 'message' && conversation?.id === event.threadId) {
    if (!conversation.messages.some((m) => m.id === event.message.id)) {
      conversation.messages.push(event.message);
      paintThread();
    }
  } else if (event.type === 'thread' && conversation?.id === event.threadId) {
    conversation.closedAt = event.closedAt;
    paintThread();
  } else if (event.type === 'billing') {
    // Paddle's word on a payment arrived: the payment dock and the plan card read the account again.
    document.dispatchEvent(new CustomEvent('account-changed'));
  }
}

/** Marks notices read (null: all), at once here and then on the server, whose answer is the count. */
async function read(ids: number[] | null): Promise<void> {
  const fresh = notices.filter((n) => !n.readAt && (ids === null || ids.includes(n.id)));
  if (!fresh.length) return;
  const at = new Date().toISOString();
  for (const n of fresh) n.readAt = at;
  unread = Math.max(0, unread - fresh.length);
  paintBadge();
  if (!panel.hidden && !conversation) paintList();
  try {
    ({ unread } = await api<{ unread: number }>('POST', '/api/inbox/read', ids === null ? {} : { ids: fresh.map((n) => n.id) }));
    paintBadge();
  } catch {
    // The next sync puts it right.
  }
}

function paintBadge(): void {
  badge.textContent = unread > 99 ? '99+' : String(unread);
  badge.hidden = unread === 0;
  const label = unread ? `Inbox, ${unread} unread` : 'Inbox';
  bell.setAttribute('aria-label', label);
  bell.title = label;
}

// ── The drop: a notice in the middle of the screen ────────────────────────

function enqueue(notice: Notice): void {
  if (shown.has(notice.id)) return;
  shown.add(notice.id);
  queue.push(notice);
  showNext();
}

function showNext(): void {
  if (drop.open) return;
  const next = queue.shift();
  if (!next) return;
  paintDrop(next);
  drop.showModal();
}

/** The card: its kind's colour above, Support's name and the moment, its big word; the words and what to do below. */
function paintDrop(n: Notice): void {
  drop.dataset.notice = n.readAt ? '' : String(n.id);
  drop.dataset.kind = n.kind;
  const titleId = `drop-title-${n.id}`;
  drop.setAttribute('aria-labelledby', titleId);
  const sender = el('div', 'drop-sender', el('span', 'drop-ball', el('span', 'logo')), el('span', 'drop-from', el('strong', '', SUPPORT), el('small', '', `${KIND_NAMES[n.kind]}, ${ago(n.createdAt)}`)));
  const close = button('drop-x', icon('close'), () => drop.close(), 'Close');
  const plane = el(
    'div',
    'drop-plane',
    el('div', 'drop-top', sender, close),
    n.figure ? el('p', 'drop-figure', n.figure) : el('p', 'drop-subject', n.title),
  );
  const more = queue.length ? el('span', 'drop-more', `${queue.length} more`) : null;
  const actions =
    n.kind === 'message' && n.threadId !== null
      ? el(
          'div',
          'drop-actions',
          more,
          button('button ghost', 'Later', () => drop.close()),
          Object.assign(
            button('button', 'Reply', () => {
              const thread = n.threadId!;
              drop.close();
              openPanel();
              void openConversation(thread);
            }),
            { autofocus: true },
          ),
        )
      : el('div', 'drop-actions', more, Object.assign(button('button', 'Got it', () => drop.close()), { autofocus: true }));
  const title = el('h2', 'drop-title', n.figure ? n.title : SUPPORT);
  title.id = titleId;
  // A message's own words are its body, as written; the others' are one sentence.
  const body = el('p', n.kind === 'message' ? 'drop-body drop-message' : 'drop-body', n.body);
  drop.replaceChildren(el('article', 'drop-card', plane, el('div', 'drop-words', n.figure ? title : null, body, actions)));
  if (!n.figure) {
    // The subject is the plane's big line; the heading the card is named by stays for screen readers.
    title.className = 'sr-only';
    drop.querySelector('.drop-words')!.prepend(title);
  }
}

// ── The inbox under the bell ──────────────────────────────────────────────

function openPanel(): void {
  panel.hidden = false;
  bell.setAttribute('aria-expanded', 'true');
  conversation = null;
  paintList();
  place();
}

function closePanel(): void {
  panel.hidden = true;
  bell.setAttribute('aria-expanded', 'false');
  conversation = null;
}

/** Under the bell, its right edge with the bell's, as far as the window's left edge lets it (the studio's bell is in the panel on the left); a phone's is a sheet from the bottom (inbox.css). */
function place(): void {
  if (panel.hidden) return;
  const box = bell.getBoundingClientRect();
  panel.style.top = `${Math.round(box.bottom + 10)}px`;
  panel.style.right = `${Math.max(12, Math.min(Math.round(window.innerWidth - box.right), window.innerWidth - panel.offsetWidth - 12))}px`;
}

function paintList(): void {
  const markAll = button('inbox-text', 'Mark all as read', () => void read(null));
  markAll.disabled = unread === 0;
  const head = el('header', 'inbox-head', el('h2', '', 'Inbox'), unread ? el('span', 'inbox-new', `${unread} new`) : null, el('span', 'inbox-spacer'), markAll);
  const items = notices.map((n) => {
    const item = button(
      `inbox-item${n.readAt ? '' : ' unread'}`,
      [
        el('span', `inbox-kind ${n.kind}`, icon(n.kind)),
        el('span', 'inbox-text-block', el('strong', '', n.title), el('span', '', n.body)),
        el('span', 'inbox-when', ago(n.createdAt), n.readAt ? null : el('i', 'inbox-dot')),
      ],
      () => {
        if (n.kind === 'message' && n.threadId !== null) void openConversation(n.threadId);
        else {
          void read([n.id]);
          shown.add(n.id);
          paintDrop({ ...n, readAt: n.readAt ?? new Date().toISOString() });
          drop.showModal();
        }
      },
    );
    item.dataset.kind = n.kind;
    return el('li', '', item);
  });
  const list = items.length
    ? el('ul', 'inbox-list', ...items)
    : el('div', 'inbox-empty', el('span', 'drop-ball', el('span', 'logo')), el('p', '', el('strong', '', 'Nothing here yet.'), ' When BounceReel Support gives you something or writes to you, it lands here.'));
  panel.replaceChildren(head, list);
}

// ── A conversation, in place of the list ──────────────────────────────────

async function openConversation(id: number): Promise<void> {
  panel.replaceChildren(el('p', 'inbox-loading', 'Opening the conversation…'));
  try {
    conversation = (await api<ThreadResponse>('GET', `/api/inbox/threads/${id}`)).thread;
  } catch {
    panel.replaceChildren(el('p', 'inbox-loading', 'It could not be opened. Try again in a moment.'));
    return;
  }
  // The server read its notices with it; the count follows here at once, its live answer after.
  const at = new Date().toISOString();
  for (const n of notices) {
    if (n.threadId === id && !n.readAt) {
      n.readAt = at;
      unread = Math.max(0, unread - 1);
    }
  }
  paintBadge();
  paintThread();
}

function bubble(m: ThreadMessage): HTMLElement {
  return el('li', m.fromSupport ? 'bubble support' : 'bubble mine', el('p', '', m.body), el('small', '', m.fromSupport ? `${SUPPORT}, ${stamp(m.createdAt)}` : stamp(m.createdAt)));
}

function paintThread(): void {
  if (!conversation || panel.hidden) return;
  const thread = conversation;
  const back = button('icon-button small', icon('back'), () => {
    conversation = null;
    paintList();
  }, 'Back to the inbox');
  const head = el('header', 'inbox-head thread', back, el('h2', '', thread.subject), thread.closedAt ? el('span', 'inbox-closed', 'Closed') : null);
  const list = el('ol', 'bubbles', ...thread.messages.map(bubble));
  let foot: HTMLElement;
  if (thread.closedAt) {
    foot = el('p', 'thread-closed', 'BounceReel Support closed this conversation. If they write again, it opens here.');
  } else {
    const box = el('textarea');
    box.rows = 2;
    box.maxLength = 4000;
    box.placeholder = 'Write to BounceReel Support';
    box.setAttribute('aria-label', 'Your answer');
    const send = button('button send', [icon('send'), 'Send'], () => void reply(box, send));
    send.disabled = true;
    box.addEventListener('input', () => {
      send.disabled = !box.value.trim();
      box.style.height = 'auto';
      box.style.height = `${Math.min(160, box.scrollHeight)}px`;
    });
    // Enter sends, Shift+Enter is a new line, as in every chat.
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (!send.disabled) send.click();
      }
    });
    foot = el('div', 'composer', box, send);
    window.setTimeout(() => box.focus(), 0);
  }
  panel.replaceChildren(head, list, foot);
  list.scrollTop = list.scrollHeight;
}

async function reply(box: HTMLTextAreaElement, send: HTMLButtonElement): Promise<void> {
  const thread = conversation;
  const body = box.value.trim();
  if (!thread || !body) return;
  send.disabled = true;
  box.disabled = true;
  try {
    const { message } = await api<{ message: ThreadMessage }>('POST', `/api/inbox/threads/${thread.id}/messages`, { body });
    if (conversation === thread && !thread.messages.some((m) => m.id === message.id)) thread.messages.push(message);
    paintThread();
  } catch (err) {
    box.disabled = false;
    send.disabled = false;
    const note = el('p', 'thread-error', err instanceof Error ? err.message.replace(/\.$/, '') : 'Not sent');
    panel.querySelector('.thread-error')?.remove();
    panel.append(note);
  }
}
