import type { AdminSubscriber, NewsletterSettings, SubscriberSource, SubscriberStatus } from '../shared/api.ts';
import { randomToken, sha256Hex } from './auth/crypto.ts';
import { errorFields, log } from './lib/log.ts';
import { deliver } from './mail/resend.ts';
import { newsletterMail } from './mail/templates.ts';
import { siteOrigin } from './site.ts';

// The newsletter's list (migrations/0029_newsletter.sql, docs/accounts-and-billing.md §13): who
// asked for the news, from where, and where each stands. BounceReel keeps the list and the proof of
// each consent; Resend sends the newsletter itself, as Broadcasts to a segment, with its own
// unsubscribe link and one-click unsubscribe. So every change of status here is told to Resend
// (`pushContact`, after the answer), and an unsubscribe made from a Broadcast is read back from
// Resend on the Subscribers page (`pullUnsubscribes`).

interface SubscriberRow {
  id: number;
  email: string;
  status: SubscriberStatus;
  source: SubscriberSource;
  created_at: string;
  confirmed_at: string | null;
  unsubscribed_at: string | null;
  synced_at: string | null;
  sync_error: string | null;
  account_id: number | null;
}

const toSubscriber = (r: SubscriberRow): AdminSubscriber => ({
  id: r.id,
  email: r.email,
  status: r.status,
  source: r.source,
  createdAt: r.created_at,
  confirmedAt: r.confirmed_at,
  unsubscribedAt: r.unsubscribed_at,
  accountId: r.account_id,
  syncedAt: r.synced_at,
  syncError: r.sync_error,
});

// ── The settings (site_settings) ───────────────────────────────────────

export async function selectNewsletterSettings(env: Env): Promise<NewsletterSettings> {
  const rows = await env.DB.prepare("SELECT key, value FROM site_settings WHERE key IN ('newsletter_confirm', 'newsletter_segment')").all<{ key: string; value: string }>();
  const value = (key: string) => rows.results.find((r) => r.key === key)?.value ?? null;
  return { confirm: value('newsletter_confirm') === '1', segmentId: value('newsletter_segment') || null, mail: Boolean(env.RESEND_API_KEY?.trim()) };
}

export function setNewsletterSetting(db: D1Database, key: 'newsletter_confirm' | 'newsletter_segment', value: string | null, userId: number, now: string): D1PreparedStatement {
  if (value === null) return db.prepare('DELETE FROM site_settings WHERE key = ?1').bind(key);
  return db
    .prepare(
      `INSERT INTO site_settings (key, value, updated_at, user_id) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, user_id = excluded.user_id`,
    )
    .bind(key, value, now, userId);
}

// ── The list ───────────────────────────────────────────────────────────

const SELECT = `SELECT s.id, s.email, s.status, s.source, s.created_at, s.confirmed_at, s.unsubscribed_at, s.synced_at, s.sync_error,
    (SELECT u.id FROM users u WHERE u.email = s.email COLLATE NOCASE) AS account_id
  FROM subscribers s`;

export function findSubscriberByEmail(db: D1Database, email: string): Promise<{ id: number; status: SubscriberStatus } | null> {
  return db.prepare('SELECT id, status FROM subscribers WHERE email = ?1').bind(email).first<{ id: number; status: SubscriberStatus }>();
}

/**
 * Puts an address on the list as `status` (a new row, or the existing one moved), from `source`. A
 * row already subscribed stays so, with its source and its first confirmation (an account that ticks
 * the box after the footer did is not set back to waiting). With `mail`, a new token is made for the
 * links of the mail about to go, and answered; without, the row keeps the token its last mail had,
 * so that mail's unsubscribe link still works.
 */
export async function putSubscriber(db: D1Database, email: string, status: 'subscribed' | 'pending', source: SubscriberSource, now: string, mail: boolean): Promise<string | null> {
  const token = mail ? randomToken() : null;
  await db
    .prepare(
      `INSERT INTO subscribers (email, status, source, created_at, confirmed_at, token_hash) VALUES (?1, ?2, ?3, ?4, CASE WHEN ?2 = 'subscribed' THEN ?4 END, ?5)
       ON CONFLICT (email) DO UPDATE SET
         status = CASE WHEN subscribers.status = 'subscribed' THEN 'subscribed' ELSE excluded.status END,
         source = CASE WHEN subscribers.status = 'subscribed' THEN subscribers.source ELSE excluded.source END,
         confirmed_at = CASE WHEN subscribers.status = 'subscribed' THEN subscribers.confirmed_at WHEN excluded.status = 'subscribed' THEN ?4 END,
         unsubscribed_at = NULL,
         token_hash = COALESCE(excluded.token_hash, subscribers.token_hash),
         synced_at = NULL,
         sync_error = NULL`,
    )
    .bind(email, status, source, now, token ? await sha256Hex(token) : null)
    .run();
  return token;
}

/** An address off the list, by the token in a mail's link; answers the address, or null for a link that is not one of ours. */
export async function unsubscribeByToken(db: D1Database, token: string, now: string): Promise<string | null> {
  return db
    .prepare("UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = COALESCE(unsubscribed_at, ?2), synced_at = NULL, sync_error = NULL WHERE token_hash = ?1 RETURNING email")
    .bind(await sha256Hex(token), now)
    .first<string>('email');
}

/** A footer subscription confirmed by its mail's link; answers the address, or null when the link is not one waiting. */
export async function confirmByToken(db: D1Database, token: string, now: string): Promise<string | null> {
  return db
    .prepare("UPDATE subscribers SET status = 'subscribed', confirmed_at = ?2, synced_at = NULL, sync_error = NULL WHERE token_hash = ?1 AND status IN ('pending', 'subscribed') RETURNING email")
    .bind(await sha256Hex(token), now)
    .first<string>('email');
}

export function unsubscribeEmail(db: D1Database, email: string, now: string): D1PreparedStatement {
  return db
    .prepare("UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = COALESCE(unsubscribed_at, ?2), synced_at = NULL, sync_error = NULL WHERE email = ?1 AND status <> 'unsubscribed'")
    .bind(email, now);
}

/** An account's address confirmed: what it asked for while it waited (the sign-up box, the account page's switch) starts now. Answers whether one did. */
export async function activateWaiting(db: D1Database, email: string, now: string): Promise<boolean> {
  const result = await db
    .prepare("UPDATE subscribers SET status = 'subscribed', confirmed_at = ?2, synced_at = NULL, sync_error = NULL WHERE email = ?1 AND status = 'pending' AND source IN ('signup', 'account')")
    .bind(email, now)
    .run();
  return result.meta.changes > 0;
}

/** Whether the address is on the list or waiting to be. */
export async function onList(db: D1Database, email: string): Promise<boolean> {
  const status = (await findSubscriberByEmail(db, email))?.status;
  return status === 'subscribed' || status === 'pending';
}

export interface SubscriberQuery {
  q: string;
  status: SubscriberStatus | null;
  page: number;
  pageSize: number;
}

/** One page of the list (newest first), how many match, how many in each status, and how many subscribed Resend has not taken. */
export async function selectSubscribers(db: D1Database, query: SubscriberQuery) {
  const like = `%${query.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const where = `WHERE (?1 = '' OR s.email LIKE ?2 ESCAPE '\\') AND (?3 IS NULL OR s.status = ?3)`;
  const [rows, total, counts] = await db.batch<Record<string, unknown>>([
    db.prepare(`${SELECT} ${where} ORDER BY s.created_at DESC, s.id DESC LIMIT ?4 OFFSET ?5`).bind(query.q, like, query.status, query.pageSize, (query.page - 1) * query.pageSize),
    db.prepare(`SELECT COUNT(*) AS n FROM subscribers s ${where}`).bind(query.q, like, query.status),
    db.prepare(
      `SELECT COALESCE(SUM(status = 'subscribed'), 0) AS subscribed, COALESCE(SUM(status = 'pending'), 0) AS pending,
              COALESCE(SUM(status = 'unsubscribed'), 0) AS unsubscribed, COALESCE(SUM(status = 'subscribed' AND synced_at IS NULL), 0) AS unsynced
         FROM subscribers`,
    ),
  ]);
  const c = counts.results[0];
  return {
    subscribers: (rows.results as unknown as SubscriberRow[]).map(toSubscriber),
    total: Number(total.results[0].n),
    counts: { subscribed: Number(c.subscribed), pending: Number(c.pending), unsubscribed: Number(c.unsubscribed) } as Record<SubscriberStatus, number>,
    unsynced: Number(c.unsynced),
  };
}

/** Every row, for the CSV: the list is small (Resend's free tier is 1,000), and an export is rare. */
export async function selectAllSubscribers(db: D1Database): Promise<AdminSubscriber[]> {
  return (await db.prepare(`${SELECT} ORDER BY s.created_at, s.id`).all<SubscriberRow>()).results.map(toSubscriber);
}

export function deleteSubscriber(db: D1Database, id: number): Promise<string | null> {
  return db.prepare('DELETE FROM subscribers WHERE id = ?1 RETURNING email').bind(id).first<string>('email');
}

// ── Resend: the contacts the Broadcasts go to ──────────────────────────

/** Resend's contacts API (https://resend.com/docs/api-reference/contacts): global contacts, a segment the Broadcasts go to. */
async function resend(env: Env, method: string, path: string, body?: unknown): Promise<{ ok: boolean; status: number; json: Record<string, unknown> | null; text: string }> {
  const res = await fetch(`https://api.resend.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY?.trim()}`, 'Content-Type': 'application/json', 'User-Agent': 'BounceReel' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    // Not JSON: the words are kept for the admin.
  }
  return { ok: res.ok, status: res.status, json, text };
}

/** What Resend said, short, for the admin's list. */
const refusal = (r: { status: number; json: Record<string, unknown> | null; text: string }) => `${r.status}: ${String(r.json?.message ?? r.text).slice(0, 160)}`;

/**
 * Tells Resend where an address stands: subscribed (created in the segment, or brought back) or
 * unsubscribed (marked so, kept as Resend's record of it). Answers null, or why it did not take it.
 * A full-access key is needed (Resend's sending-only keys cannot touch contacts).
 */
export async function pushContact(env: Env, email: string, subscribed: boolean, segmentId: string | null): Promise<string | null> {
  if (!env.RESEND_API_KEY?.trim()) return 'Mail is off (no RESEND_API_KEY)';
  try {
    if (!subscribed) {
      const r = await resend(env, 'PATCH', `/contacts/${encodeURIComponent(email)}`, { unsubscribed: true });
      return r.ok || r.status === 404 ? null : refusal(r);
    }
    if (!segmentId) return 'No Resend segment set (the Subscribers page)';
    const created = await resend(env, 'POST', '/contacts', { email, unsubscribed: false, segments: [{ id: segmentId }] });
    if (created.ok) return null;
    // There already (a contact Resend kept after an unsubscribe): brought back. Its segment stays from when it was made.
    const updated = await resend(env, 'PATCH', `/contacts/${encodeURIComponent(email)}`, { unsubscribed: false });
    return updated.ok ? null : refusal(created);
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

/** Writes what Resend said about a row: when it took it, or why not. */
export function markSynced(db: D1Database, email: string, error: string | null, now: string): D1PreparedStatement {
  return db.prepare('UPDATE subscribers SET synced_at = CASE WHEN ?2 IS NULL THEN ?3 END, sync_error = ?2 WHERE email = ?1').bind(email, error, now);
}

/** After the answer: Resend told, and the row says how that went. Never throws. */
export function syncLater(ctx: ExecutionContext, env: Env, email: string, subscribed: boolean, now: string): void {
  ctx.waitUntil(
    (async () => {
      const { segmentId } = await selectNewsletterSettings(env);
      const error = await pushContact(env, email, subscribed, segmentId);
      await markSynced(env.DB, email, error, now).run();
      if (error) log('warn', 'Newsletter contact not synced', { error });
    })().catch((err: unknown) => log('warn', 'Newsletter contact not synced', errorFields(err))),
  );
}

export function deleteContactLater(ctx: ExecutionContext, env: Env, email: string): void {
  if (!env.RESEND_API_KEY?.trim()) return;
  ctx.waitUntil(resend(env, 'DELETE', `/contacts/${encodeURIComponent(email)}`).then(() => undefined, (err: unknown) => log('warn', 'Newsletter contact not deleted at Resend', errorFields(err))));
}

/**
 * The addresses Resend has as unsubscribed in the segment (an unsubscribe link clicked in a
 * Broadcast, or one-click from the inbox), read a hundred at a time, at most `pages` pages: each
 * page is a request out, and a Worker may make 50.
 */
export async function pullUnsubscribes(env: Env, segmentId: string, pages: number): Promise<{ emails: string[]; error: string | null }> {
  const emails: string[] = [];
  let after: string | null = null;
  try {
    for (let i = 0; i < pages; i++) {
      const query = new URLSearchParams({ limit: '100', segment_id: segmentId });
      if (after) query.set('after', after);
      const r = await resend(env, 'GET', `/contacts?${query}`);
      if (!r.ok) return { emails, error: refusal(r) };
      const data = (r.json?.data ?? []) as { id: string; email: string; unsubscribed: boolean }[];
      for (const c of data) if (c.unsubscribed) emails.push(c.email);
      if (!r.json?.has_more || !data.length) break;
      after = data[data.length - 1].id;
    }
    return { emails, error: null };
  } catch (err) {
    return { emails, error: err instanceof Error ? err.message : String(err) };
  }
}

// ── The mails about the list ───────────────────────────────────────────

/**
 * The footer's mail: the welcome (on the list now, with "Not you? Unsubscribe") or, while the admin
 * asks for it, the confirmation. Each carries Resend's one-click unsubscribe headers (RFC 8058),
 * pointing at /api/newsletter/unsubscribe with the token. After the answer.
 */
export function sendSubscribeMail(ctx: ExecutionContext, env: Env, url: URL, email: string, token: string, kind: 'welcome' | 'confirm'): void {
  const origin = siteOrigin(env, url);
  const links = {
    confirm: `${origin}/newsletter?confirm=${token}`,
    unsubscribe: `${origin}/newsletter?unsubscribe=${token}`,
    games: `${origin}/games`,
  };
  const oneClick = `${origin}/api/newsletter/unsubscribe?token=${token}`;
  ctx.waitUntil(
    deliver(env, url, {
      to: email,
      ref: `news-${kind}-${token.slice(0, 16)}`,
      link: kind === 'confirm' ? links.confirm : links.unsubscribe,
      headers: { 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      ...newsletterMail(kind, links),
    }),
  );
}
