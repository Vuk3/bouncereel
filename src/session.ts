import type { AccountResponse } from '../shared/api.ts';
import { api, ApiError } from './api.ts';

// The signed-in account, for the pages behind the sign-in (the studio, Videos, the account page,
// the admin area). The Worker only serves those pages to a signed-in browser (worker/pages.ts);
// a session that ends while one is open (expired, signed out elsewhere, suspended) lands here.

/** Sends the visitor to the login page, which brings them back here afterwards. */
export function toLogin(): never {
  location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  throw new ApiError(401, 'unauthenticated', 'Sign in first');
}

/** GET /api/account; a page whose session has ended goes to the login page instead. */
export async function loadAccount(): Promise<AccountResponse> {
  try {
    return await api<AccountResponse>('GET', '/api/account');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) toLogin();
    throw err;
  }
}

let member: Promise<AccountResponse | null> | null = null;

/**
 * On a public page: the signed-in account, asked once however many parts want it (the header's
 * account menu, the plans' "Your plan", a preview's tab), and only where the head found the hint
 * cookie, so a visitor who is not signed in costs the Worker nothing. A hint whose session has
 * ended (401) is cleared, with the page's signed-in look, so the next page does not ask again.
 */
export function memberAccount(): Promise<AccountResponse | null> {
  member ??= document.documentElement.hasAttribute('data-member')
    ? api<AccountResponse>('GET', '/api/account').catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) {
          document.cookie = `br_hint=; Max-Age=0; Path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
          delete document.documentElement.dataset.member;
        }
        return null;
      })
    : Promise.resolve(null);
  return member;
}

/**
 * Saved settings that belong to one account and leave this browser with it: the studio's
 * config (and a plan preview's) and whether its first-visit hint was seen. The theme and the
 * dice's switch stay; they are the device's.
 */
export function forgetAccount(id: number): void {
  try {
    localStorage.removeItem(`bouncereel:config:v1:${id}`);
    localStorage.removeItem(`bouncereel:hints:v1:${id}`);
  } catch {
    // Storage unavailable: there is nothing saved to forget.
  }
  forgetPreview(id);
}

/**
 * The studio's config while a plan is previewed (src/app.ts configKey): kept apart, so the plan's
 * limits never change the superadmin's own, and forgotten as a preview starts or ends, so each
 * starts from the superadmin's own config again.
 */
export function forgetPreview(id: number): void {
  try {
    localStorage.removeItem(`bouncereel:config:v1:${id}:preview`);
  } catch {
    // Storage unavailable: there is nothing saved to forget.
  }
}

/** Signs out of this browser and goes to the home page. */
export async function logout(id: number): Promise<void> {
  forgetAccount(id);
  await api('POST', '/api/auth/logout').catch(() => undefined);
  location.assign('/');
}
