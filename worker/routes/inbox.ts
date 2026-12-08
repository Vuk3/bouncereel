import type { AdminThreadResponse, AdminThreadsResponse, InboxResponse, ThreadResponse } from '../../shared/api.ts';
import { findUserById } from '../auth/store.ts';
import { avatarUrl } from '../files.ts';
import {
  countUnread,
  countUnreadThreads,
  deliver,
  giftNotice,
  inboxOf,
  insertMessage,
  insertNotice,
  insertThread,
  markRead,
  markThreadRead,
  noticeEndedPlan,
  selectAdminThreads,
  selectNotices,
  selectSuperadminIds,
  selectThread,
  setAdminSeen,
  setThreadClosed,
} from '../inbox.ts';
import { HttpError, json, noContent, readJsonObject } from '../lib/http.ts';
import { log } from '../lib/log.ts';
import { logChange, planFeaturesOf, selectExtras, setExtras } from '../plans.ts';
import { extrasValue, idParam, messageValue, noticeIdsValue, subjectValue } from '../validate.ts';
import { signedIn, type RouteContext } from './context.ts';

// The inbox's routes (worker/inbox.ts): an account's notices and the conversations Support started
// with it under /api/inbox, its live connection, and the superadmins' side under /api/admin (what
// they give an account, the conversations they start, answer and close).

const noThread = (id: number) => new HttpError(404, 'not_found', `There is no conversation ${id}.`);
const closed = () => new HttpError(409, 'thread_closed', 'This conversation is closed.');

// ── The account's side ────────────────────────────────────────────────────

/**
 * GET /api/inbox: the account's latest notices and how many are unread. Read on every page the
 * inbox is on, so it is also where a plan that ended since the last visit is told (noticeEndedPlan).
 */
export async function getInbox(context: RouteContext): Promise<Response> {
  const user = signedIn(context);
  const me = user.id;
  if (user.role !== 'superadmin') await noticeEndedPlan(context.env.DB, me, context.now);
  const [notices, unread] = await Promise.all([selectNotices(context.env.DB, me), countUnread(context.env.DB, me)]);
  const body: InboxResponse = { notices, unread };
  return json(body);
}

/**
 * GET /api/inbox/live: the page's live connection, a WebSocket to the account's own Inbox. Only the
 * site's own pages open it: a browser sends cookies with another site's WebSocket too, so its Origin
 * is checked here as a write's is.
 */
export async function getLive(context: RouteContext): Promise<Response> {
  const { request, url, env } = context;
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') throw new HttpError(426, 'upgrade_required', 'Open this as a WebSocket.');
  if (request.headers.get('Origin') !== url.origin) throw new HttpError(403, 'cross_origin', 'Cross-origin requests are not allowed.');
  return inboxOf(env, signedIn(context).id).fetch(request);
}

/** POST /api/inbox/read { ids? }: those notices read, or every one; the account's other pages follow. */
export async function postRead(context: RouteContext): Promise<Response> {
  const me = signedIn(context).id;
  const body = await readJsonObject(context.request);
  const ids = body.ids === undefined ? null : noticeIdsValue(body.ids);
  const changed = await markRead(context.env.DB, me, ids, context.now.toISOString());
  const unread = await countUnread(context.env.DB, me);
  if (changed.length) deliver(context.env, context.ctx, [me], { type: 'read', ids: ids === null ? null : changed, unread });
  return json({ unread });
}

/** GET /api/inbox/threads/:id: a conversation Support started with the account; its notices are read with it. */
export async function getThread(context: RouteContext): Promise<Response> {
  const me = signedIn(context).id;
  const id = idParam(context.params);
  const thread = await selectThread(context.env.DB, id, me);
  if (!thread) throw noThread(id);
  const changed = await markThreadRead(context.env.DB, me, id, context.now.toISOString());
  if (changed.length) deliver(context.env, context.ctx, [me], { type: 'read', ids: changed, unread: await countUnread(context.env.DB, me) });
  const { userId: _, ...open } = thread;
  const body: ThreadResponse = { thread: open };
  return json(body);
}

/** POST /api/inbox/threads/:id/messages { body }: the account answers, while the conversation is open. */
export async function postReply(context: RouteContext): Promise<Response> {
  const me = signedIn(context).id;
  const id = idParam(context.params);
  const text = messageValue((await readJsonObject(context.request)).body);
  const thread = await selectThread(context.env.DB, id, me);
  if (!thread) throw noThread(id);
  if (thread.closedAt) throw closed();
  const message = await insertMessage(context.env.DB, id, me, false, text, context.now.toISOString());
  const [admins, unread] = await Promise.all([selectSuperadminIds(context.env.DB), countUnreadThreads(context.env.DB)]);
  deliver(context.env, context.ctx, [me, ...admins], { type: 'message', threadId: id, message });
  deliver(context.env, context.ctx, admins, { type: 'support', unread });
  return json({ message });
}

// ── The superadmins' side ─────────────────────────────────────────────────

/**
 * PUT /api/admin/users/:id/extras { library, perDay }: what the account gets beyond its plan, written
 * with its change_log line. More than before is a gift, told to the account at once; less is not.
 */
export async function putExtras(context: RouteContext): Promise<Response> {
  const admin = signedIn(context);
  const { env, now } = context;
  const id = idParam(context.params);
  const after = extrasValue(await readJsonObject(context.request));
  const user = await findUserById(env.DB, id);
  if (!user) throw new HttpError(404, 'not_found', `There is no account ${id}.`);
  const before = await selectExtras(env.DB, id);
  if (before.library === after.library && before.perDay === after.perDay) return json({ extras: after });
  const at = now.toISOString();
  await env.DB.batch([setExtras(env.DB, id, after), logChange(env.DB, { at, actorId: admin.id, subject: 'account', userId: id, action: 'extras changed', before, after })]);
  // A superadmin has everything already: nothing to tell.
  const plan = await planFeaturesOf(env.DB, id, now);
  const draft = user.role === 'superadmin' ? null : giftNotice(before, after, plan);
  if (draft) {
    const notice = await insertNotice(env.DB, id, admin.id, draft, at);
    if (notice) deliver(env, context.ctx, [id], { type: 'notice', notice, unread: await countUnread(env.DB, id) });
  }
  return json({ extras: after });
}

/** POST /api/admin/users/:id/threads { subject, body }: Support starts a conversation; the account hears it at once. */
export async function postThread(context: RouteContext): Promise<Response> {
  const admin = signedIn(context);
  const { env, now } = context;
  const id = idParam(context.params);
  const body = await readJsonObject(context.request);
  const subject = subjectValue(body.subject);
  const text = messageValue(body.body);
  if (!(await findUserById(env.DB, id))) throw new HttpError(404, 'not_found', `There is no account ${id}.`);
  const at = now.toISOString();
  const { threadId } = await insertThread(env.DB, id, admin.id, subject, text, at);
  const notice = await insertNotice(env.DB, id, admin.id, { kind: 'message', title: subject, body: text, threadId }, at);
  if (notice) deliver(env, context.ctx, [id], { type: 'notice', notice, unread: await countUnread(env.DB, id) });
  log('info', 'Conversation started', { by: admin.id, userId: id, threadId });
  return json({ threadId });
}

/** GET /api/admin/threads: every conversation, latest first, and how many have an unread answer. */
export async function getThreads(context: RouteContext): Promise<Response> {
  const [threads, unread] = await Promise.all([selectAdminThreads(context.env.DB, null), countUnreadThreads(context.env.DB)]);
  const body: AdminThreadsResponse = { threads, unread };
  return json(body);
}

/** GET /api/admin/threads/:id: one conversation, read by Support with it; the other superadmins' badges follow. */
export async function getAdminThread(context: RouteContext): Promise<Response> {
  const { env, now } = context;
  const id = idParam(context.params);
  const thread = await selectThread(env.DB, id, null);
  if (!thread) throw noThread(id);
  await setAdminSeen(env.DB, id, now.toISOString());
  const [user, admins, unread] = await Promise.all([findUserById(env.DB, thread.userId), selectSuperadminIds(env.DB), countUnreadThreads(env.DB)]);
  deliver(env, context.ctx, admins, { type: 'support', unread });
  const { userId, ...rest } = thread;
  const body: AdminThreadResponse = {
    thread: { ...rest, user: { id: userId, email: user?.email ?? null, firstName: user?.first_name ?? null, lastName: user?.last_name ?? null, avatarUrl: avatarUrl(user?.avatar_key ?? null) } },
  };
  return json(body);
}

/** POST /api/admin/threads/:id/messages { body }: Support writes in an open conversation; the account hears it at once. */
export async function postSupportMessage(context: RouteContext): Promise<Response> {
  const admin = signedIn(context);
  const { env, now } = context;
  const id = idParam(context.params);
  const text = messageValue((await readJsonObject(context.request)).body);
  const thread = await selectThread(env.DB, id, null);
  if (!thread) throw noThread(id);
  if (thread.closedAt) throw closed();
  const at = now.toISOString();
  const message = await insertMessage(env.DB, id, admin.id, true, text, at);
  const notice = await insertNotice(env.DB, thread.userId, admin.id, { kind: 'message', title: thread.subject, body: text, threadId: id }, at);
  const [admins, unread] = await Promise.all([selectSuperadminIds(env.DB), countUnread(env.DB, thread.userId)]);
  if (notice) deliver(env, context.ctx, [thread.userId], { type: 'notice', notice, unread });
  deliver(env, context.ctx, [thread.userId, ...admins], { type: 'message', threadId: id, message });
  return json({ message });
}

/** POST /api/admin/threads/:id/close and …/reopen: no answer while closed; both sides' pages follow. */
export async function postClose(context: RouteContext): Promise<Response> {
  return closeOrReopen(context, true);
}
export async function postReopen(context: RouteContext): Promise<Response> {
  return closeOrReopen(context, false);
}

async function closeOrReopen(context: RouteContext, close: boolean): Promise<Response> {
  const { env, now } = context;
  const id = idParam(context.params);
  const closedAt = close ? now.toISOString() : null;
  const thread = await setThreadClosed(env.DB, id, closedAt);
  if (!thread) throw noThread(id);
  deliver(env, context.ctx, [thread.userId, ...(await selectSuperadminIds(env.DB))], { type: 'thread', threadId: id, closedAt });
  return noContent();
}
