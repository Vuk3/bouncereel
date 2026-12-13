import type { AccountResponse, SubscribeResponse } from '../../shared/api.ts';
import { api } from '../api.ts';
import { logout, memberAccount } from '../session.ts';
import { avatar, displayName } from '../ui/avatar.ts';
import { paintPreview } from '../ui/preview.ts';
import { startPaymentDock } from '../ui/dock.ts';
import { bindThemeToggle } from '../ui/theme.ts';

// What every public page runs: the theme toggle in the header (the same one as the studio's), a
// phone's menu, the signed-in account's menu at the header's right, and the tab of a superadmin's plan preview under
// way (the way into one is on the pages behind the sign-in). The signed-in hint, the saved theme
// and the preview's frame are applied before first paint, in the head (src/site/partials/head.html).

const toggle = document.querySelector<HTMLElement>('#theme');
if (toggle) bindThemeToggle(toggle);

// A phone's menu (under 761 px, site.css): the button opens the links under the header. A link
// followed (the home page's #how stays on the page), Escape, a tap outside it or a window grown
// past a phone's closes it.
const header = document.querySelector<HTMLElement>('.site-header');
const menuButton = document.querySelector<HTMLButtonElement>('#nav-toggle');
if (header && menuButton) {
  const setOpen = (open: boolean) => {
    header.toggleAttribute('data-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
  };
  menuButton.addEventListener('click', () => setOpen(!header.hasAttribute('data-open')));
  header.querySelector('#site-nav')?.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !header.hasAttribute('data-open')) return;
    setOpen(false);
    menuButton.focus();
  });
  document.addEventListener('pointerdown', (event) => {
    if (header.hasAttribute('data-open') && !header.contains(event.target as Node)) setOpen(false);
  });
  matchMedia('(min-width: 761px)').addEventListener('change', (event) => {
    if (event.matches) setOpen(false);
  });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** The menu's icons, drawn as the theme toggle's are (a 24-unit box, a 2 px stroke). */
const ICONS = {
  studio: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="m10 9 5 3-5 3Z" /></svg>',
  videos: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3.5" width="16" height="17" rx="3" /><path d="M4 8.5h16M4 15.5h16" /></svg>',
  account: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5" /></svg>',
  admin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 19 6v5.5c0 4.2-3 7.5-7 9-4-1.5-7-4.8-7-9V6Z" /></svg>',
  out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14M10 8l-4 4 4 4M6 12h9" /></svg>',
};

/** What the account is on, under its name: its plan, or what a superadmin is. */
function standing(account: AccountResponse): string {
  if (account.preview) return `Previewing ${account.preview.name}`;
  return account.account.role === 'superadmin' ? 'Superadmin' : `${account.plan.name} plan`;
}

/**
 * The header's account button becomes the account's picture (or initials), opening a menu: who is
 * signed in and on what, the ways into the studio, the videos, the account page and (a
 * superadmin's) the admin area, and signing out. A popover (light dismiss and Escape from the
 * browser); where a browser has none, it stays the link to the account page, with the picture.
 */
function accountMenu(account: AccountResponse): void {
  const link = document.querySelector<HTMLAnchorElement>('#account-button');
  if (!link) return;
  const me = account.account;
  if (!('popover' in HTMLElement.prototype)) {
    link.replaceChildren(avatar(me));
    return;
  }
  const button = el('button', 'account-button');
  button.type = 'button';
  button.id = 'account-button';
  button.dataset.member = '';
  button.setAttribute('aria-label', `Your account: ${displayName(me)}`);
  button.setAttribute('popovertarget', 'account-menu');
  button.append(avatar(me));

  const menu = el('div', 'account-menu');
  menu.id = 'account-menu';
  menu.popover = 'auto';
  const names = el('div', 'account-names');
  const named = Boolean(me.firstName || me.lastName);
  names.append(el('strong', '', displayName(me)));
  if (named) names.append(el('span', '', me.email));
  names.append(el('span', `account-standing${me.role === 'superadmin' && !account.preview ? ' super' : ''}`, standing(account)));
  const who = el('div', 'account-who');
  who.append(avatar(me, 'large'), names);

  const nav = el('nav', 'account-links');
  nav.setAttribute('aria-label', 'Account');
  const links: [string, string, string][] = [
    ['/app', 'Studio', ICONS.studio],
    ['/app/videos', 'Your videos', ICONS.videos],
    ['/account', 'Account', ICONS.account],
  ];
  if (me.role === 'superadmin') links.push(['/admin', 'Admin', ICONS.admin]);
  for (const [href, label, icon] of links) {
    const a = el('a');
    a.href = href;
    a.innerHTML = icon;
    a.append(label);
    nav.append(a);
  }
  const out = el('button', 'account-signout');
  out.type = 'button';
  out.innerHTML = ICONS.out;
  out.append('Sign out');
  out.addEventListener('click', () => {
    out.disabled = true;
    void logout(me.id);
  });
  menu.append(who, nav, out);

  // Under the picture, its right edge on the picture's, set as it opens: the header is sticky, and
  // the page may have been resized since.
  menu.addEventListener('beforetoggle', (event) => {
    if ((event as ToggleEvent).newState !== 'open') return;
    const r = button.getBoundingClientRect();
    menu.style.top = `${Math.round(r.bottom + 8)}px`;
    menu.style.right = `${Math.max(8, Math.round(document.documentElement.clientWidth - r.right))}px`;
  });
  link.replaceWith(button);
  button.after(menu);
}

// Signed in (the hint): the account, asked once for the menu, the plans and a preview's tab. A
// preview's frame needs the server's word; a session that has ended takes it away.
if (document.documentElement.hasAttribute('data-member')) {
  const previewing = document.documentElement.dataset.preview !== undefined;
  void memberAccount().then((account) => {
    if (account) {
      accountMenu(account);
      if (previewing) paintPreview(account, false);
      // The payment dock, but on the checkout page, which is the payment's own page.
      if (location.pathname !== '/checkout') startPaymentDock(account, { reload: () => api<AccountResponse>('GET', '/api/account').catch(() => null) });
    } else if (previewing && !document.documentElement.hasAttribute('data-member')) {
      paintPreview(null);
    }
  });
}

// The footer's newsletter form (docs/accounts-and-billing.md §13): the address to /api/newsletter,
// the answer in the line under it. The hidden "website" field goes too: only a script fills it.
const news = document.querySelector<HTMLFormElement>('#footer-news');
if (news) {
  const email = news.querySelector<HTMLInputElement>('input[name="email"]')!;
  const trap = news.querySelector<HTMLInputElement>('input[name="website"]')!;
  const note = news.querySelector<HTMLElement>('#footer-news-note')!;
  const submit = news.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const say = (text: string, state: 'ok' | 'error' | '') => {
    note.textContent = text;
    note.dataset.state = state;
  };
  news.addEventListener('submit', async (event) => {
    event.preventDefault();
    const address = email.value.trim();
    if (!email.checkValidity() || !address) {
      say('Enter your email address, like you@example.com.', 'error');
      email.focus();
      return;
    }
    submit.disabled = true;
    try {
      const { status } = await api<SubscribeResponse>('POST', '/api/newsletter', { email: address, website: trap.value });
      say(status === 'pending' ? `Almost there: open the mail we sent to ${address} and confirm.` : `You are on the list. A welcome is on its way to ${address}.`, 'ok');
      news.reset();
    } catch (err) {
      say(err instanceof Error ? `${err.message.replace(/[.!?]?$/, '.')}` : 'That did not work. Try again in a moment.', 'error');
    } finally {
      submit.disabled = false;
    }
  });
}
