import { assertSameOrigin, requireSuperadmin, requireUser, type AuthUser } from './auth/session.ts';
import { HttpError, errorResponse } from './lib/http.ts';
import { errorFields, log } from './lib/log.ts';
import { siteOrigin } from './site.ts';
import { changePassword, deleteAccount, getAccount, getAvatar, logoutEverywhere, putAvatar, putProfile, removeAvatar, resendVerification, takeVideo } from './routes/account.ts';
import {
  archivePlan,
  createPlan,
  editPlan,
  endPreview,
  getLog,
  getUser,
  listAdminPlans,
  listUsers,
  overview,
  putPreview,
  putSubscription,
  removePlan,
  removeUser,
  getMails,
  getPublishing,
  putMail,
  putPublishing,
  putSchedule,
  putAutoPublishing,
  putQueueOrder,
  publishNow,
  sweepPublishing,
  reorderPlans,
  restorePlan,
  sendUserReset,
  suspendUser,
  testMail,
  unsuspendUser,
} from './routes/admin.ts';
import { forgot, googleCallback, googleStart, login, logout, reset, resetInfo, signup, verify } from './routes/auth.ts';
import { cancelCheckout, checkout, checkoutPaid, checkoutState, client, keepPlan, portal, switchPlan, switchPreview, webhook } from './routes/billing.ts';
import type { RouteHandler } from './routes/context.ts';
import { connectTikTok, deleteTikTok, deleteTikTokEvery, getTikTok, putTikTokEvery, tiktokCallback } from './routes/tiktok.ts';
import { getAdminThread, getInbox, getLive, getThread, getThreads, postClose, postRead, postReopen, postReply, postSupportMessage, postThread, putExtras } from './routes/inbox.ts';
import { listPlans } from './routes/plans.ts';
import { getSide, listSides } from './routes/sides.ts';
import {
  checkInstagram,
  checkTikTok,
  completeClipUpload,
  getClipByLink,
  deleteClip,
  deleteTikTokSchedule,
  putAuto,
  putTikTokSchedule,
  getClipCover,
  getClipFile,
  createVideo,
  getVideo,
  listVideos,
  putClipCover,
  putClipUploadPart,
  putPost,
  publishYoutube,
  setYoutubeThumbnail,
  putTexts,
  removePost,
  removeVideo,
  startClipUpload,
  startInstagram,
  startTikTok,
} from './routes/videos.ts';
import { confirmSubscription, exportSubscribers, listSubscribers, putNews, putNewsletter, removeSubscriber, subscribe, syncSubscribers, unsubscribe } from './routes/newsletter.ts';

interface Route {
  method: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE';
  pattern: RegExp;
  handler: RouteHandler;
}

// Which routes need what is decided by the path, before any route is matched (handleApi), so a
// caller who is not allowed cannot learn which routes exist:
//
//   public      PUBLIC below: signing up and in (Google too), the links in mails, the plans, the webhook, the checkout's Paddle settings, a clip's link for Instagram, the newsletter's form and its mails' links
//   signed in   everything else
//   superadmin  /api/admin/*
/** A clip's link for Instagram (worker/instagram.ts clipLink): its sealed name, "<iv>.<ciphertext>" in base64url. */
const CLIP_LINK = /^\/api\/clip-links\/(?<sealed>[\w-]+\.[\w-]+)\.mp4$/;

const ROUTES: Route[] = [
  { method: 'POST', pattern: /^\/api\/auth\/signup$/, handler: signup },
  { method: 'POST', pattern: /^\/api\/auth\/login$/, handler: login },
  { method: 'POST', pattern: /^\/api\/auth\/logout$/, handler: logout },
  { method: 'POST', pattern: /^\/api\/auth\/forgot$/, handler: forgot },
  { method: 'GET', pattern: /^\/api\/auth\/reset$/, handler: resetInfo },
  { method: 'POST', pattern: /^\/api\/auth\/reset$/, handler: reset },
  { method: 'POST', pattern: /^\/api\/auth\/verify$/, handler: verify },
  { method: 'GET', pattern: /^\/api\/auth\/google$/, handler: googleStart },
  { method: 'GET', pattern: /^\/api\/auth\/google\/callback$/, handler: googleCallback },
  { method: 'GET', pattern: /^\/api\/plans$/, handler: listPlans },
  { method: 'POST', pattern: /^\/api\/billing\/webhook$/, handler: webhook },
  { method: 'GET', pattern: /^\/api\/billing\/client$/, handler: client },
  { method: 'POST', pattern: /^\/api\/newsletter$/, handler: subscribe },
  { method: 'POST', pattern: /^\/api\/newsletter\/unsubscribe$/, handler: unsubscribe },
  { method: 'POST', pattern: /^\/api\/newsletter\/confirm$/, handler: confirmSubscription },
  { method: 'PUT', pattern: /^\/api\/account\/news$/, handler: putNews },
  { method: 'GET', pattern: /^\/api\/admin\/subscribers$/, handler: listSubscribers },
  { method: 'GET', pattern: /^\/api\/admin\/subscribers\/export$/, handler: exportSubscribers },
  { method: 'POST', pattern: /^\/api\/admin\/subscribers\/sync$/, handler: syncSubscribers },
  { method: 'DELETE', pattern: /^\/api\/admin\/subscribers\/(?<id>\d+)$/, handler: removeSubscriber },
  { method: 'PUT', pattern: /^\/api\/admin\/newsletter$/, handler: putNewsletter },

  { method: 'GET', pattern: /^\/api\/inbox$/, handler: getInbox },
  { method: 'GET', pattern: /^\/api\/inbox\/live$/, handler: getLive },
  { method: 'POST', pattern: /^\/api\/inbox\/read$/, handler: postRead },
  { method: 'GET', pattern: /^\/api\/inbox\/threads\/(?<id>\d+)$/, handler: getThread },
  { method: 'POST', pattern: /^\/api\/inbox\/threads\/(?<id>\d+)\/messages$/, handler: postReply },
  { method: 'GET', pattern: /^\/api\/account$/, handler: getAccount },
  { method: 'DELETE', pattern: /^\/api\/account$/, handler: deleteAccount },
  { method: 'POST', pattern: /^\/api\/account\/day$/, handler: takeVideo },
  { method: 'POST', pattern: /^\/api\/account\/password$/, handler: changePassword },
  { method: 'POST', pattern: /^\/api\/account\/verify$/, handler: resendVerification },
  { method: 'POST', pattern: /^\/api\/account\/logout-everywhere$/, handler: logoutEverywhere },
  { method: 'PUT', pattern: /^\/api\/account\/profile$/, handler: putProfile },
  { method: 'PUT', pattern: /^\/api\/account\/avatar$/, handler: putAvatar },
  { method: 'DELETE', pattern: /^\/api\/account\/avatar$/, handler: removeAvatar },
  { method: 'GET', pattern: /^\/api\/avatars\/(?<id>\d+)\/(?<name>[A-Za-z0-9_-]{8,64}\.(?:webp|jpg|png))$/, handler: getAvatar },
  { method: 'POST', pattern: /^\/api\/billing\/checkout$/, handler: checkout },
  { method: 'GET', pattern: /^\/api\/billing\/checkout\/(?<txn>txn_[a-z0-9]{26})$/, handler: checkoutState },
  { method: 'POST', pattern: /^\/api\/billing\/checkout\/paid$/, handler: checkoutPaid },
  { method: 'POST', pattern: /^\/api\/billing\/checkout\/cancel$/, handler: cancelCheckout },
  { method: 'POST', pattern: /^\/api\/billing\/portal$/, handler: portal },
  { method: 'POST', pattern: /^\/api\/billing\/switch\/preview$/, handler: switchPreview },
  { method: 'POST', pattern: /^\/api\/billing\/switch$/, handler: switchPlan },
  { method: 'POST', pattern: /^\/api\/billing\/keep$/, handler: keepPlan },

  { method: 'GET', pattern: /^\/api\/videos$/, handler: listVideos },
  { method: 'POST', pattern: /^\/api\/videos$/, handler: createVideo },
  { method: 'GET', pattern: /^\/api\/videos\/(?<id>\d+)$/, handler: getVideo },
  { method: 'DELETE', pattern: /^\/api\/videos\/(?<id>\d+)$/, handler: removeVideo },
  { method: 'PUT', pattern: /^\/api\/videos\/(?<id>\d+)\/posts\/(?<platform>[a-z]+)$/, handler: putPost },
  { method: 'DELETE', pattern: /^\/api\/videos\/(?<id>\d+)\/posts\/(?<platform>[a-z]+)$/, handler: removePost },

  { method: 'GET', pattern: /^\/api\/admin\/overview$/, handler: overview },
  { method: 'GET', pattern: /^\/api\/admin\/users$/, handler: listUsers },
  { method: 'GET', pattern: /^\/api\/admin\/users\/(?<id>\d+)$/, handler: getUser },
  { method: 'DELETE', pattern: /^\/api\/admin\/users\/(?<id>\d+)$/, handler: removeUser },
  { method: 'PUT', pattern: /^\/api\/admin\/users\/(?<id>\d+)\/subscription$/, handler: putSubscription },
  { method: 'PUT', pattern: /^\/api\/admin\/users\/(?<id>\d+)\/extras$/, handler: putExtras },
  { method: 'POST', pattern: /^\/api\/admin\/users\/(?<id>\d+)\/threads$/, handler: postThread },
  { method: 'GET', pattern: /^\/api\/admin\/threads$/, handler: getThreads },
  { method: 'GET', pattern: /^\/api\/admin\/threads\/(?<id>\d+)$/, handler: getAdminThread },
  { method: 'POST', pattern: /^\/api\/admin\/threads\/(?<id>\d+)\/messages$/, handler: postSupportMessage },
  { method: 'POST', pattern: /^\/api\/admin\/threads\/(?<id>\d+)\/close$/, handler: postClose },
  { method: 'POST', pattern: /^\/api\/admin\/threads\/(?<id>\d+)\/reopen$/, handler: postReopen },
  { method: 'POST', pattern: /^\/api\/admin\/users\/(?<id>\d+)\/suspend$/, handler: suspendUser },
  { method: 'POST', pattern: /^\/api\/admin\/users\/(?<id>\d+)\/unsuspend$/, handler: unsuspendUser },
  { method: 'POST', pattern: /^\/api\/admin\/users\/(?<id>\d+)\/reset$/, handler: sendUserReset },
  { method: 'GET', pattern: /^\/api\/admin\/plans$/, handler: listAdminPlans },
  { method: 'POST', pattern: /^\/api\/admin\/plans$/, handler: createPlan },
  { method: 'POST', pattern: /^\/api\/admin\/plans\/order$/, handler: reorderPlans },
  { method: 'PUT', pattern: /^\/api\/admin\/plans\/(?<id>\d+)$/, handler: editPlan },
  { method: 'DELETE', pattern: /^\/api\/admin\/plans\/(?<id>\d+)$/, handler: removePlan },
  { method: 'POST', pattern: /^\/api\/admin\/plans\/(?<id>\d+)\/archive$/, handler: archivePlan },
  { method: 'POST', pattern: /^\/api\/admin\/plans\/(?<id>\d+)\/restore$/, handler: restorePlan },
  { method: 'GET', pattern: /^\/api\/admin\/log$/, handler: getLog },
  { method: 'GET', pattern: /^\/api\/admin\/mails$/, handler: getMails },
  { method: 'PUT', pattern: /^\/api\/admin\/mails\/(?<kind>[a-z_]+)$/, handler: putMail },
  { method: 'POST', pattern: /^\/api\/admin\/mails\/(?<kind>[a-z_]+)\/test$/, handler: testMail },
  { method: 'GET', pattern: /^\/api\/admin\/publishing$/, handler: getPublishing },
  { method: 'PUT', pattern: /^\/api\/admin\/publishing$/, handler: putPublishing },
  { method: 'PUT', pattern: /^\/api\/admin\/publishing\/schedule$/, handler: putSchedule },
  { method: 'PUT', pattern: /^\/api\/admin\/publishing\/auto$/, handler: putAutoPublishing },
  { method: 'PUT', pattern: /^\/api\/admin\/publishing\/order$/, handler: putQueueOrder },
  { method: 'POST', pattern: /^\/api\/admin\/publishing\/now$/, handler: publishNow },
  { method: 'POST', pattern: /^\/api\/admin\/publishing\/sweep$/, handler: sweepPublishing },
  { method: 'PUT', pattern: /^\/api\/admin\/preview$/, handler: putPreview },
  { method: 'DELETE', pattern: /^\/api\/admin\/preview$/, handler: endPreview },
  { method: 'PUT', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/texts$/, handler: putTexts },
  { method: 'POST', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/clip$/, handler: startClipUpload },
  { method: 'DELETE', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/clip$/, handler: deleteClip },
  { method: 'PUT', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/auto$/, handler: putAuto },
  { method: 'PUT', pattern: /^\/api\/admin\/tiktok\/every$/, handler: putTikTokEvery },
  { method: 'DELETE', pattern: /^\/api\/admin\/tiktok\/every$/, handler: deleteTikTokEvery },
  { method: 'PUT', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/tiktok\/schedule$/, handler: putTikTokSchedule },
  { method: 'DELETE', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/tiktok\/schedule$/, handler: deleteTikTokSchedule },
  { method: 'PUT', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/clip\/parts\/(?<part>\d{1,2})$/, handler: putClipUploadPart },
  { method: 'POST', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/clip\/complete$/, handler: completeClipUpload },
  { method: 'PUT', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/clip\/cover$/, handler: putClipCover },
  { method: 'GET', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/clip\/cover$/, handler: getClipCover },
  { method: 'GET', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/clip\/file$/, handler: getClipFile },
  { method: 'HEAD', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/clip\/file$/, handler: getClipFile },
  { method: 'GET', pattern: CLIP_LINK, handler: getClipByLink },
  { method: 'HEAD', pattern: CLIP_LINK, handler: getClipByLink },
  { method: 'POST', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/instagram$/, handler: startInstagram },
  { method: 'POST', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/instagram\/check$/, handler: checkInstagram },
  { method: 'POST', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/youtube$/, handler: publishYoutube },
  { method: 'POST', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/youtube\/thumbnail$/, handler: setYoutubeThumbnail },
  { method: 'POST', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/tiktok$/, handler: startTikTok },
  { method: 'POST', pattern: /^\/api\/admin\/videos\/(?<id>\d+)\/tiktok\/check$/, handler: checkTikTok },
  { method: 'GET', pattern: /^\/api\/admin\/tiktok$/, handler: getTikTok },
  { method: 'DELETE', pattern: /^\/api\/admin\/tiktok$/, handler: deleteTikTok },
  { method: 'GET', pattern: /^\/api\/admin\/tiktok\/connect$/, handler: connectTikTok },
  { method: 'GET', pattern: /^\/api\/admin\/tiktok\/callback$/, handler: tiktokCallback },
  { method: 'GET', pattern: /^\/api\/admin\/sides$/, handler: listSides },
  { method: 'GET', pattern: /^\/api\/admin\/sides\/(?<file>[a-z0-9-]{1,60}\.[0-9a-f]{8}\.(?:png|jpg|webp))$/, handler: getSide },
];

/**
 * The whole public API, as an explicit list: anything not on it needs a session. Google's return
 * (/api/auth/google/callback) is on it because it is how a session starts; its state cookie and
 * PKCE are what it trusts (routes/auth.ts googleCallback). The checkout page's Paddle settings
 * (/api/billing/client) are on it because Paddle's mails link to that page for readers who may not
 * be signed in, and what it answers (a client-side token) is meant to be seen. A clip's link
 * (/api/clip-links/…) is on it because Instagram's servers fetch the file from it, with no session;
 * its sealed name, which only Publish makes and which ends within the hour, is what it trusts
 * (routes/videos.ts getClipByLink).
 */
/*
 * The newsletter (/api/newsletter, …/unsubscribe, …/confirm) is on it because a visitor with no
 * account subscribes from the footer, and its mails' links, and an inbox's one-click unsubscribe
 * (a POST from the mail provider's servers, with no session), must work for anyone: the form is
 * throttled per network, and the links trust only their token.
 */
const PUBLIC = [/^\/api\/auth\/[a-z-]+$/, /^\/api\/auth\/google\/callback$/, /^\/api\/plans$/, /^\/api\/billing\/webhook$/, /^\/api\/billing\/client$/, CLIP_LINK, /^\/api\/newsletter(?:\/(?:unsubscribe|confirm))?$/];
/** The payment provider's events come from its servers: no session, not this origin. Its signature is checked instead. */
const WEBHOOK = '/api/billing/webhook';

function isAdmin(pathname: string): boolean {
  return pathname === '/api/admin' || pathname.startsWith('/api/admin/');
}

export async function handleApi(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  try {
    const now = new Date();
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    // Fails closed: without SITE_URL in production, nothing is answered.
    siteOrigin(env, url);
    if (pathname !== WEBHOOK) assertSameOrigin(request, url);
    // The session, then the role, before route matching: probing for routes answers 401 or 403.
    let user: AuthUser | null = null;
    if (!PUBLIC.some((p) => p.test(pathname))) user = await requireUser(request, env.DB, now);
    if (isAdmin(pathname)) requireSuperadmin(user!);

    const matching = ROUTES.filter((r) => r.pattern.test(pathname));
    if (matching.length === 0) throw new HttpError(404, 'not_found', `No API route for ${pathname}.`);
    const route = matching.find((r) => r.method === request.method);
    if (!route) {
      const allowed = matching.map((r) => r.method).join(', ');
      throw new HttpError(405, 'method_not_allowed', `Use ${allowed} for ${pathname}.`, { Allow: allowed });
    }
    const params = route.pattern.exec(pathname)?.groups ?? {};
    return await route.handler({ request, env, ctx, url, params, now, user });
  } catch (err) {
    if (err instanceof HttpError) return errorResponse(err.status, err.code, err.message, err.headers);
    log('error', 'Unhandled API error', { method: request.method, path: url.pathname, ...errorFields(err) });
    return errorResponse(500, 'internal_error', 'Unexpected server error.');
  }
}
