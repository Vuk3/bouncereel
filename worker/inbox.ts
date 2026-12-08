import { DurableObject } from 'cloudflare:workers';
import type { AdminThread, Extras, LiveEvent, Notice, NoticeKind, SubscriptionStatus, Thread, ThreadMessage } from '../shared/api.ts';
import { avatarUrl } from './files.ts';
import { errorFields, log } from './lib/log.ts';

// The inbox (migrations/0022_inbox.sql): the notices BounceReel Support sends an account, the
// conversations a superadmin starts with one, and their delivery the moment they happen.
//
// Delivery is an `Inbox` Durable Object per account, holding the WebSocket of each of its open pages
// (GET /api/inbox/live). It hibernates between messages, so an open page that hears nothing costs
// nothing; a ping every minute keeps the connection through Cloudflare's idle timeout and is
// answered without waking it. What it sends is only a nudge with the new thing in it: D1 is where
// the inbox is, and a page that was closed or lost its connection reads it from there on its return.

/** The account's live connections: one Durable Object each, named after it. */
export function inboxOf(env: Env, userId: number): DurableObjectStub<Inbox> {
  return env.INBOX.get(env.INBOX.idFromName(`user:${userId}`));
}

export class Inbox extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // The page's keep-alive, answered by Cloudflare itself: the object sleeps on.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /** A page's live connection, already checked to be the account's own (routes/inbox.ts getLive). */
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Sends one event to every open page of the account; a page gone meanwhile is skipped. */
  async send(event: LiveEvent): Promise<number> {
    const text = JSON.stringify(event);
    let sent = 0;
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(text);
        sent++;
      } catch {
        // Closed while the list was read: its own close handler tidies it.
      }
    }
    return sent;
  }

  /** The pages say nothing but their ping, answered above. */
  async webSocketMessage(): Promise<void> {}

  async webSocketClose(socket: WebSocket, code: number): Promise<void> {
    try {
      socket.close(code === 1005 || code === 1006 ? 1000 : code, 'Closed');
    } catch {
      // Already closed.
    }
  }
}

/**
 * Sends an event to the open pages of each account, after the answer (`waitUntil`): a delivery that
 * fails is logged, never the request's failure, since the inbox itself is already written.
 */
export function deliver(env: Env, ctx: Pick<ExecutionContext, 'waitUntil'>, userIds: number[], event: LiveEvent): void {
  for (const id of new Set(userIds)) {
    ctx.waitUntil(
      inboxOf(env, id)
        .send(event)
        .then(() => undefined)
        .catch((err: unknown) => log('warn', 'Live delivery failed', { userId: id, type: event.type, ...errorFields(err) })),
    );
  }
}

// ── Notices ───────────────────────────────────────────────────────────────

interface NoticeRow {
  id: number;
  kind: string;
  title: string;
  body: string;
  figure: string | null;
  thread_id: number | null;
  created_at: string;
  read_at: string | null;
}

const NOTICE_COLUMNS = 'id, kind, title, body, figure, thread_id, created_at, read_at';

function toNotice(r: NoticeRow): Notice {
  return { id: r.id, kind: r.kind as NoticeKind, title: r.title, body: r.body, figure: r.figure, threadId: r.thread_id, createdAt: r.created_at, readAt: r.read_at };
}

/** What a notice says, as the Worker writes it. */
export interface NoticeDraft {
  kind: NoticeKind;
  title: string;
  body: string;
  figure?: string | null;
  threadId?: number | null;
  /** The event it tells, for one that must reach the account once whoever writes it first (migration 0023). */
  key?: string | null;
}

/** Writes a notice for the account; answers it as its inbox shows it, or null when one with its key is there already. */
export async function insertNotice(db: D1Database, userId: number, actorId: number | null, draft: NoticeDraft, at: string): Promise<Notice | null> {
  const row = await db
    .prepare(
      `INSERT INTO notifications (user_id, kind, title, body, figure, thread_id, actor_id, created_at, key) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
       ON CONFLICT DO NOTHING RETURNING ${NOTICE_COLUMNS}`,
    )
    .bind(userId, draft.kind, draft.title, draft.body, draft.figure ?? null, draft.threadId ?? null, actorId, at, draft.key ?? null)
    .first<NoticeRow>();
  return row ? toNotice(row) : null;
}

/**
 * The account's plan ended (its end date passed) and it has not been told: told now, once. There is
 * no cron to see a plan end, so the account's first visit after does (GET /api/inbox), whatever ended
 * it (a superadmin's date, Paddle's cancellation); a superadmin ending it there and then writes the
 * same notice under the same key, so it is never told twice. A default plan never ends.
 */
export async function noticeEndedPlan(db: D1Database, userId: number, now: Date): Promise<Notice | null> {
  const row = await db
    .prepare(
      `SELECT s.ends_at, p.name, p.is_default, (SELECT name FROM plans WHERE is_default = 1) AS fallback
         FROM subscriptions s JOIN plans p ON p.id = s.plan_id
        WHERE s.user_id = ?1 AND s.ends_at IS NOT NULL AND s.ends_at <= ?2`,
    )
    .bind(userId, now.toISOString())
    .first<{ ends_at: string; name: string; is_default: number; fallback: string | null }>();
  if (!row || row.is_default) return null;
  return insertNotice(db, userId, null, endedNotice(row.name, row.ends_at, row.fallback), now.toISOString());
}

/** The account's latest notices, newest first. */
export async function selectNotices(db: D1Database, userId: number, limit = 60): Promise<Notice[]> {
  const { results } = await db.prepare(`SELECT ${NOTICE_COLUMNS} FROM notifications WHERE user_id = ?1 ORDER BY id DESC LIMIT ?2`).bind(userId, limit).all<NoticeRow>();
  return results.map(toNotice);
}

export async function countUnread(db: D1Database, userId: number): Promise<number> {
  return (await db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ?1 AND read_at IS NULL').bind(userId).first<{ n: number }>())?.n ?? 0;
}

/** Marks the account's notices read: those named, or every one (ids null). Answers the ids it changed. */
export async function markRead(db: D1Database, userId: number, ids: number[] | null, at: string): Promise<number[]> {
  if (ids !== null && ids.length === 0) return [];
  const only = ids === null ? '' : ` AND id IN (${ids.map((_, i) => `?${i + 3}`).join(', ')})`;
  const { results } = await db
    .prepare(`UPDATE notifications SET read_at = ?1 WHERE user_id = ?2 AND read_at IS NULL${only} RETURNING id`)
    .bind(at, userId, ...(ids ?? []))
    .all<{ id: number }>();
  return results.map((r) => r.id);
}

/** Marks read the notices of one conversation (the account opened it). */
export async function markThreadRead(db: D1Database, userId: number, threadId: number, at: string): Promise<number[]> {
  const { results } = await db
    .prepare('UPDATE notifications SET read_at = ?1 WHERE user_id = ?2 AND thread_id = ?3 AND read_at IS NULL RETURNING id')
    .bind(at, userId, threadId)
    .all<{ id: number }>();
  return results.map((r) => r.id);
}

// ── Conversations ─────────────────────────────────────────────────────────

interface ThreadRow {
  id: number;
  user_id: number;
  subject: string;
  created_at: string;
  last_at: string;
  last_user_at: string | null;
  admin_seen_at: string | null;
  closed_at: string | null;
}

interface MessageRow {
  id: number;
  from_support: number;
  body: string;
  created_at: string;
}

function toMessage(r: MessageRow): ThreadMessage {
  return { id: r.id, fromSupport: r.from_support === 1, body: r.body, createdAt: r.created_at };
}

/** A conversation with its messages; the account's own only when `userId` is given (a superadmin reads any). */
export async function selectThread(db: D1Database, threadId: number, userId: number | null): Promise<(Thread & { userId: number }) | null> {
  const [threads, messages] = await db.batch<ThreadRow | MessageRow>([
    db.prepare('SELECT * FROM threads WHERE id = ?1 AND (?2 IS NULL OR user_id = ?2)').bind(threadId, userId),
    db.prepare('SELECT id, from_support, body, created_at FROM thread_messages WHERE thread_id = ?1 ORDER BY id').bind(threadId),
  ]);
  const t = threads.results[0] as ThreadRow | undefined;
  if (!t) return null;
  return { id: t.id, userId: t.user_id, subject: t.subject, createdAt: t.created_at, lastAt: t.last_at, closedAt: t.closed_at, messages: (messages.results as MessageRow[]).map(toMessage) };
}

/** Starts a conversation with its first message, Support's; answers its id and that message. */
export async function insertThread(db: D1Database, userId: number, adminId: number, subject: string, body: string, at: string): Promise<{ threadId: number; message: ThreadMessage }> {
  const thread = await db
    .prepare('INSERT INTO threads (user_id, admin_id, subject, created_at, last_at, admin_seen_at) VALUES (?1, ?2, ?3, ?4, ?4, ?4) RETURNING id')
    .bind(userId, adminId, subject, at)
    .first<{ id: number }>();
  if (!thread) throw new Error('The conversation was not started');
  const message = await insertMessage(db, thread.id, adminId, true, body, at);
  return { threadId: thread.id, message };
}

/** Adds a message, either side's, and moves the conversation's times with it. */
export async function insertMessage(db: D1Database, threadId: number, authorId: number, fromSupport: boolean, body: string, at: string): Promise<ThreadMessage> {
  const [inserted] = await db.batch<MessageRow>([
    db.prepare('INSERT INTO thread_messages (thread_id, author_id, from_support, body, created_at) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id, from_support, body, created_at').bind(threadId, authorId, fromSupport ? 1 : 0, body, at),
    fromSupport
      ? db.prepare('UPDATE threads SET last_at = ?1, admin_seen_at = ?1 WHERE id = ?2').bind(at, threadId)
      : db.prepare('UPDATE threads SET last_at = ?1, last_user_at = ?1 WHERE id = ?2').bind(at, threadId),
  ]);
  const row = inserted.results[0] as MessageRow | undefined;
  if (!row) throw new Error('The message was not written');
  return toMessage(row);
}

/** Closes a conversation (at) or opens it again (null); false when there is no such conversation. */
export async function setThreadClosed(db: D1Database, threadId: number, at: string | null): Promise<{ userId: number } | null> {
  return db.prepare('UPDATE threads SET closed_at = ?1 WHERE id = ?2 RETURNING user_id AS userId').bind(at, threadId).first<{ userId: number }>();
}

/** A superadmin read the conversation: its answers are no longer unread on the Messages page. */
export async function setAdminSeen(db: D1Database, threadId: number, at: string): Promise<void> {
  await db.prepare('UPDATE threads SET admin_seen_at = ?1 WHERE id = ?2').bind(at, threadId).run();
}

interface AdminThreadRow extends ThreadRow {
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  avatar_key: string | null;
  last_body: string | null;
  last_from_support: number | null;
}

const UNREAD = 't.last_user_at IS NOT NULL AND (t.admin_seen_at IS NULL OR t.last_user_at > t.admin_seen_at)';

function toAdminThread(r: AdminThreadRow): AdminThread {
  return {
    id: r.id,
    subject: r.subject,
    user: { id: r.user_id, email: r.email, firstName: r.first_name, lastName: r.last_name, avatarUrl: avatarUrl(r.avatar_key) },
    createdAt: r.created_at,
    lastAt: r.last_at,
    closedAt: r.closed_at,
    unread: r.last_user_at !== null && (r.admin_seen_at === null || r.last_user_at > r.admin_seen_at),
    last: r.last_body === null ? null : { fromSupport: r.last_from_support === 1, body: r.last_body.slice(0, 160) },
  };
}

/** Conversations for the Messages page (all) or one account's page, latest first, with whom and their last line. */
export async function selectAdminThreads(db: D1Database, userId: number | null, limit = 200): Promise<AdminThread[]> {
  const { results } = await db
    .prepare(
      `SELECT t.*, u.email, u.first_name, u.last_name, u.avatar_key,
              (SELECT m.body FROM thread_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_body,
              (SELECT m.from_support FROM thread_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_from_support
         FROM threads t JOIN users u ON u.id = t.user_id
        WHERE ?1 IS NULL OR t.user_id = ?1
        ORDER BY t.last_at DESC LIMIT ?2`,
    )
    .bind(userId, limit)
    .all<AdminThreadRow>();
  return results.map(toAdminThread);
}

/** Conversations with an answer no superadmin has read yet. */
export async function countUnreadThreads(db: D1Database): Promise<number> {
  return (await db.prepare(`SELECT COUNT(*) AS n FROM threads t WHERE ${UNREAD}`).first<{ n: number }>())?.n ?? 0;
}

/** Every superadmin, whose pages hear an answer. */
export async function selectSuperadminIds(db: D1Database): Promise<number[]> {
  const { results } = await db.prepare("SELECT id FROM users WHERE role = 'superadmin'").all<{ id: number }>();
  return results.map((r) => r.id);
}

// ── What the automatic notices say ────────────────────────────────────────

const longDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const videos = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'video' : 'videos'}`;
/** "30 more videos", "1 more video". */
const moreVideos = (n: number) => `${n.toLocaleString('en-US')} more ${n === 1 ? 'video' : 'videos'}`;

/**
 * What Support's gift says, from what was given before and after and the plan's own limits (null: no
 * limit); null when nothing went up, as taking back is not news to send. Its figure is the library's
 * rise when there is one, else the day's.
 */
export function giftNotice(before: Extras, after: Extras, plan: { library: number | null; perDay: number | null }): NoticeDraft | null {
  const library = plan.library === null ? 0 : Math.max(0, after.library - before.library);
  const perDay = plan.perDay === null ? 0 : Math.max(0, after.perDay - before.perDay);
  if (!library && !perDay) return null;
  const keeps = plan.library === null ? null : plan.library + after.library;
  const makes = plan.perDay === null ? null : plan.perDay + after.perDay;
  if (library && perDay) {
    return {
      kind: 'gift',
      figure: `+${library.toLocaleString('en-US')}`,
      title: `More room for your videos`,
      body: `BounceReel Support raised your limits: your library now keeps ${videos(keeps!)}, and you can make ${videos(makes!)} a day.`,
    };
  }
  if (library) {
    return {
      kind: 'gift',
      figure: `+${library.toLocaleString('en-US')}`,
      title: `${moreVideos(library)} in your library`,
      body: `BounceReel Support made room for you: your library now keeps ${videos(keeps!)}.`,
    };
  }
  return {
    kind: 'gift',
    figure: `+${perDay.toLocaleString('en-US')}`,
    title: `${moreVideos(perDay)} a day`,
    body: `BounceReel Support raised your daily limit: you can now make ${videos(makes!)} a day.`,
  };
}

interface Standing {
  planName: string;
  status: SubscriptionStatus;
  endsAt: string | null;
}

/**
 * What a superadmin's change to the subscription says to the account: a plan moved to, a plan back
 * on, a plan ending, a new end date; null when it changes nothing the account would notice.
 */
export function planNotice(before: Standing, after: Standing, now: Date): NoticeDraft | null {
  const until = after.endsAt ? longDay.format(new Date(after.endsAt)) : null;
  const over = after.status === 'canceled' && (after.endsAt === null || Date.parse(after.endsAt) <= now.getTime());
  const plan = after.planName;
  if (plan !== before.planName && !over) {
    return { kind: 'plan', figure: plan, title: `You're on ${plan} now`, body: until ? `BounceReel Support moved your account to ${plan}, until ${until}.` : `BounceReel Support moved your account to ${plan}.` };
  }
  if (before.status === 'canceled' && after.status === 'active') {
    return { kind: 'plan', figure: plan, title: `${plan} is back on`, body: until ? `BounceReel Support turned ${plan} back on for you, until ${until}.` : `BounceReel Support turned ${plan} back on for you.` };
  }
  if (before.status === 'active' && after.status === 'canceled') {
    return over
      ? { kind: 'plan', figure: plan, title: `Your ${plan} plan has ended`, body: 'BounceReel Support ended it today.', key: after.endsAt ? endedKey(after.endsAt) : null }
      : { kind: 'plan', figure: plan, title: `Your ${plan} plan ends on ${until}`, body: `BounceReel Support canceled it: everything in it stays yours until ${until}.` };
  }
  if (after.status === 'active' && after.endsAt !== before.endsAt) {
    return until
      ? { kind: 'plan', figure: plan, title: `${plan} now runs until ${until}`, body: 'BounceReel Support changed when your plan ends.' }
      : { kind: 'plan', figure: plan, title: `${plan} has no end date now`, body: 'BounceReel Support took the end date off your plan: it carries on.' };
  }
  return null;
}

/** The key of a plan's end, one per end date: a plan renewed and ended again is told again. */
const endedKey = (endsAt: string) => `plan-ended:${endsAt}`;

/** What a plan's end says on the account's first visit after it. */
function endedNotice(plan: string, endsAt: string, fallback: string | null): NoticeDraft {
  const on = longDay.format(new Date(endsAt));
  return {
    kind: 'plan',
    figure: plan,
    title: `Your ${plan} plan has ended`,
    body: `It ended on ${on}${fallback ? `, so your account is on ${fallback} now` : ''}. Pick a plan again whenever you want it back.`,
    key: endedKey(endsAt),
  };
}
