import type { Features } from './features.ts';
import type { Schedule } from './schedule.ts';

// The /api contract, imported by the Worker (worker/) and by the pages (src/). Field names
// are the JSON's; worker/videos.ts maps D1 rows to them. Nothing in shared/ may use the DOM
// or the Workers runtime: both sides compile it.

export const PLATFORMS = ['youtube', 'tiktok', 'instagram'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABELS: Record<Platform, string> = {
  youtube: 'YouTube',
  tiktok: 'TikTok',
  instagram: 'Instagram',
};

/** Every error the API returns; `code` is stable, `message` is English and says what to do. */
export interface ApiErrorBody {
  error: { code: string; message: string };
}

/** A link to where a video was published. */
/** That a video went up on a platform: ticked on the Videos page, with its link once pasted. */
export interface Post {
  platform: Platform;
  /** null when only the tick was given. */
  url: string | null;
  /** YouTube's video id, TikTok's video id or Instagram's shortcode; null without a link, or when the link does not carry it. */
  externalId: string | null;
  addedAt: string;
}

export interface RaceSide {
  name: string;
  sequence: string;
  special: string;
}

/** What a ball race came to, as the prediction knew it before the recording started. */
export interface RaceSummary {
  /** The top card. */
  a: RaceSide;
  /** The bottom card. */
  b: RaceSide;
  /** null only when nobody finished. */
  winner: 'a' | 'b' | null;
  /** Seconds between the two touching the line; null when the loser never would. */
  margin: number | null;
  leadChanges: number;
}

/** What an Arena Clash came to, as the prediction knew it before the recording started. */
export interface BattleSummary {
  /** The flags' codes (src/battle/countries.ts), in the order the battle was given them. */
  flags: string[];
  /** The last flag standing; null only if none was (it never is: time running out names one). */
  winner: string | null;
  /** The flags as they went out, first out first. */
  out: string[];
}

/** What a Goal Rush came to, as the prediction knew it before the recording started. */
export interface MatchSummary {
  /** Clubs or players (src/football/teams.ts). */
  mode: 'clubs' | 'players';
  /** The two sides by id: "real-madrid", "messi". */
  home: string;
  away: string;
  /** Home's goals, then away's. */
  score: [number, number];
  /** null only if neither won (never, a match always ends with one). */
  winner: 'home' | 'away' | null;
  /** Every goal, first first: whose, and its minute on the clock (91 and on in golden goal). */
  goals: { side: 'home' | 'away'; minute: number }[];
}

/** What a Mega Merge came to (src/sim/merge.ts). */
export interface MergeSummary {
  /** The set of forms, by id (src/merge/sets.ts): "animals". */
  set: string;
  /** How many forms were dropped in before the end. */
  drops: number;
  /** The score on screen at the end: every merge's points added up (src/sim/merge.ts formPoints). */
  score: number;
  /** Whether the final form was made (always, in a balanced merge). */
  reached: boolean;
}

/**
 * GET /api/admin/sides: the superadmin's real pictures for Goal Rush (worker/routes/sides.ts), by
 * club or player id: the file (GET /api/admin/sides/:file) and whether it is a crest or a photo.
 */
export interface SidesResponse {
  version: string;
  sides: Record<string, { file: string; kind: 'crest' | 'photo' }>;
}

/** A club's or a player's id as the library takes one. */
export const SIDE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A flag's code as the library takes one: "rs", "gb-eng". */
export const FLAG_CODE = /^[a-z]{2}(-[a-z]{3})?$/;

/** A video as the list shows it: everything but its config. */
export interface VideoSummary {
  id: number;
  game: string;
  /** ISO 8601, UTC. */
  recordedAt: string;
  title: string;
  fileName: string;
  format: string;
  /** The file's measured length. */
  seconds: number;
  stoppedEarly: boolean;
  /** The length it was balanced for. */
  videoLength: number;
  seed: string;
  appVersion: string;
  /** null for a game that is not a ball race. */
  race: RaceSummary | null;
  /** null for a game that is not an Arena Clash. */
  battle: BattleSummary | null;
  /** null for a game that is not a Goal Rush. */
  match: MatchSummary | null;
  /** null for a game that is not a Mega Merge. */
  merge: MergeSummary | null;
  /** The two balls' colours from its config, top then bottom, for the Videos page's thumbnail; null when the config has none. */
  colors: { a: string; b: string } | null;
  posts: Post[];
  /** Whether texts for posting it were pasted (a superadmin's, PUT /api/admin/videos/:id/texts). */
  hasTexts: boolean;
  /** Its file on the server, a superadmin's until it is posted everywhere (or its days end unposted); null without one. */
  clip: VideoClip | null;
}

/** What to post with a video on each platform: the bouncereel-post skill's answer, pasted on the Videos page. */
export interface PostTexts {
  youtube: { title: string; description: string; tags: string[]; pinnedComment: string };
  tiktok: { caption: string; pinnedComment: string };
  instagram: { caption: string; pinnedComment: string };
}

export interface VideoTexts extends PostTexts {
  /** ISO 8601, UTC. */
  savedAt: string;
}

/** PUT /api/admin/videos/:id/texts answers with what it stored. */
export interface TextsResponse {
  texts: VideoTexts;
}

export interface VideoDetail extends VideoSummary {
  /** The whole Config it was recorded with: loading it replays the same video. */
  config: unknown;
  /** What to post with it on each platform; null until pasted. */
  texts: VideoTexts | null;
  /** A superadmin's TikTok post confirmed ahead in the posting window (Schedule), posted at its turn; null without one. */
  tiktokSchedule: TikTokChoices | null;
}

/**
 * TikTok for every clip: the posting window's choices made once ("Every clip like this"), less the
 * caption, which is each video's own. With them every recording goes to TikTok at its turn too,
 * unless its own Schedule chose otherwise.
 */
export type TikTokEvery = Omit<TikTokChoices, 'title'>;

/** The TikTok posting window's choices, made by the creator: the caption, who can see it, what viewers may do, the disclosure. */
export interface TikTokChoices {
  title: string;
  privacy: string;
  comment: boolean;
  duet: boolean;
  stitch: boolean;
  yourBrand: boolean;
  brandedContent: boolean;
}

/**
 * How many days a superadmin's recording stays on the server when it is not posted everywhere, until
 * the Publishing page sets another. A recording posted on all three platforms leaves at once
 * (postedEverywhere), so this is only the safety for takes never posted: a month, long enough to
 * post a queue of them, and the most a forgotten take may hold on to R2's free 10 GB.
 */
export const CLIP_DAYS_DEFAULT = 30;
/** The Publishing page's range: a day at least; at most a month. */
export const CLIP_DAYS_MIN = 1;
export const CLIP_DAYS_MAX = 30;
/** What R2 stores free a month: the bar on the Publishing page is drawn against it. */
export const R2_FREE_BYTES = 10_000_000_000;
/** The largest file Instagram takes as a Reel; a BounceReel take is about 2.5 MB a second, some 225 MB at the longest (90 s). */
export const CLIP_MAX_BYTES = 300_000_000;

/**
 * Whether a video is marked posted on every platform, by Publish or by hand: then its file on the
 * server has nowhere left to go, and the Worker deletes it at once (routes/videos.ts
 * releaseIfPublished); the Videos page forgets it the same moment.
 */
export function postedEverywhere(posts: { platform: Platform }[]): boolean {
  return PLATFORMS.every((p) => posts.some((post) => post.platform === p));
}

/** A video's file on the server (worker/files.ts), there to be published to Instagram. */
export interface VideoClip {
  /** When it went up, and when its days are over: ISO 8601, UTC. */
  uploadedAt: string;
  expiresAt: string;
  bytes: number;
}

/** POST /api/admin/videos/:id/clip: an upload in parts started. Each part but the last is `partBytes` long. */
export interface ClipUploadResponse {
  uploadId: string;
  partBytes: number;
}

/** PUT /api/admin/videos/:id/clip/parts/:part?upload=…: the part stored, with the etag the end of the upload names. */
export interface ClipPartResponse {
  etag: string;
}

/** POST /api/admin/videos/:id/clip/complete: `{ uploadId, parts: [{ part, etag }] }` → the clip stored. */
export interface ClipResponse {
  clip: VideoClip;
}

/** POST /api/admin/videos/:id/instagram: the clip handed to Instagram, which prepares it under this id. */
export interface ReelResponse {
  container: string;
}

/**
 * POST /api/admin/videos/:id/youtube: the clip published as a Short, with its post and what YouTube
 * made of it (`public`, as asked, unless YouTube held it back); and whether the pinned
 * comment went up under it (null when there is none).
 */
export interface YoutubeResponse {
  post: Post;
  privacy: string;
  /** null: its texts have no pinned comment to post. */
  commented: boolean | null;
  /** Its first frame is on the server, to be set as the thumbnail once YouTube has processed it (`…/youtube/thumbnail`). */
  thumbnail: boolean;
}

/**
 * POST /api/admin/videos/:id/youtube/thumbnail, asked every few seconds after the upload: YouTube is
 * still processing the video; its first frame is now the thumbnail; or it was not set, and why.
 */
export type ThumbnailResponse = { state: 'processing' } | { state: 'set' } | { state: 'failed'; message: string };

/** The connected TikTok account as the posting window shows it (worker/tiktok.ts account). */
export interface TikTokAccount {
  /** user.info.basic: its display name and picture. */
  displayName: string;
  avatarUrl: string;
  /** creator_info, asked afresh: what this account may post now. */
  creator: {
    nickname: string;
    username: string;
    avatarUrl: string;
    /** PUBLIC_TO_EVERYONE, MUTUAL_FOLLOW_FRIENDS, FOLLOWER_OF_CREATOR, SELF_ONLY: those this account offers. */
    privacyOptions: string[];
    commentDisabled: boolean;
    duetDisabled: boolean;
    stitchDisabled: boolean;
    /** The longest video it may post, in seconds. */
    maxSeconds: number;
  };
}

/** GET /api/admin/tiktok: null while no account is connected (GET /api/admin/tiktok/connect connects one). */
export interface TikTokAccountResponse {
  account: TikTokAccount | null;
}

/**
 * POST /api/admin/videos/:id/tiktok: `post` publishes it with the creator's choices from the posting
 * window (none preset, as TikTok's guidelines require); `draft` sends it to the TikTok inbox alone.
 */
export interface TikTokPostBody {
  mode: 'post' | 'draft';
  title?: string;
  privacy?: string;
  comment?: boolean;
  duet?: boolean;
  stitch?: boolean;
  yourBrand?: boolean;
  brandedContent?: boolean;
}

/** The post or draft started and its file sent: TikTok's id for it, which the check follows. */
export interface TikTokStartResponse {
  publishId: string;
}

/**
 * POST /api/admin/videos/:id/tiktok/check `{ publishId }`: still processing; a draft in the inbox;
 * published (the post stored, `linked` once TikTok's moderation has given its id, which a public post
 * gets within a minute or so and a private one never); or failed, in words.
 */
export type TikTokCheckResponse =
  | { state: 'processing' }
  | { state: 'inbox' }
  | { state: 'published'; post: Post; linked: boolean }
  | { state: 'failed'; message: string };

/**
 * POST /api/admin/videos/:id/instagram/check `{ container }`: still being prepared; published, with
 * its post (the link Instagram gave it) and whether the pinned comment went up under it; or
 * refused, in Instagram's words.
 */
export type ReelCheckResponse =
  | { state: 'processing' }
  | { state: 'published'; post: Post; commented: boolean | null }
  | { state: 'failed'; message: string };

/** GET /api/videos, newest first. */
export interface VideosResponse {
  videos: VideoSummary[];
}

/** GET /api/videos/:id */
export interface VideoResponse {
  video: VideoDetail;
}

/** POST /api/videos: what Record sends once a file is saved, with what its game came to. */
export type NewVideo = NewVideoBase &
  (
    | { game: 'ball-race'; race: RaceSummary }
    | { game: 'arena-clash'; battle: BattleSummary }
    | { game: 'goal-rush'; match: MatchSummary }
    | { game: 'mega-merge'; merge: MergeSummary }
  );

interface NewVideoBase {
  recordedAt: string;
  title: string;
  fileName: string;
  format: string;
  seconds: number;
  stoppedEarly: boolean;
  videoLength: number;
  seed: string;
  appVersion: string;
  config: Record<string, unknown>;
}

/** POST /api/videos answers 201 with the new video's id. */
export interface CreatedResponse {
  id: number;
}

/** PUT /api/videos/:id/posts/:platform */
/** PUT /api/videos/:id/posts/:platform: posted there, with a link or (none, null or empty) without. */
export interface PostBody {
  url?: string | null;
}

export interface PostResponse {
  post: Post;
}

// ── Accounts ────────────────────────────────────────────────────────────────

/** `superadmin` is made only from the terminal (scripts/admin.mjs); sign-up and the API never grant it. */
export type Role = 'user' | 'superadmin';

/** The signed-in account. */
export interface Account {
  id: number;
  email: string;
  role: Role;
  /** The address has been confirmed through the link in the sign-up mail. */
  verified: boolean;
  createdAt: string;
  /** The profile's names, null until set (the account page, or Google at sign-in). */
  firstName: string | null;
  lastName: string | null;
  /** The profile picture, served to a signed-in browser (GET /api/avatars/…), or null. */
  avatarUrl: string | null;
  /** False for an account made with Google that has not set a password. */
  hasPassword: boolean;
  /** The account has signed in with Google. */
  google: boolean;
  /** How it was made: the sign-up form, Google, or the terminal. */
  signupVia: SignupVia;
}

/** PUT /api/account/profile: empty or missing clears a name. */
export interface ProfileBody {
  firstName?: string | null;
  lastName?: string | null;
}

/** PUT /api/account/avatar (the picture's bytes as the body), DELETE /api/account/avatar */
export interface AvatarResponse {
  avatarUrl: string | null;
}

/** POST /api/auth/signup, /api/auth/login */
export interface Credentials {
  email: string;
  password: string;
}

/** What sign-up, login and a password reset answer with, along with the session cookie. */
export interface SignedInResponse {
  account: Account;
}

/** GET /api/auth/reset?token=: who a one-time password link is for. */
export interface ResetInfo {
  email: string;
  /** `superadmin`: the link from `npm run admin`, which also makes the account a superadmin. */
  purpose: 'reset' | 'superadmin';
  /** The address already has an account (a superadmin link can create one). */
  existing: boolean;
}

/** POST /api/auth/reset */
export interface ResetBody {
  token: string;
  password: string;
}

/** POST /api/auth/verify answers with the address it confirmed. */
export interface VerifiedResponse {
  email: string;
}

// ── Plans and subscriptions ─────────────────────────────────────────────────

export const SUBSCRIPTION_STATUSES = ['active', 'canceled'] as const;
/**
 * `active` until `endsAt`, if it has one; `canceled` keeps the plan until `endsAt` and drops
 * to the default plan at once without one. Paddle's own statuses are kept apart (PaddleStanding).
 */
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const PRICE_INTERVALS = ['month', 'year'] as const;
export type PriceInterval = (typeof PRICE_INTERVALS)[number];

export interface Price {
  /** In the currency's minor unit: 900 is $9.00. */
  amount: number;
  /** ISO 4217, upper case: USD, EUR. */
  currency: string;
  /** null for a one-off price. */
  interval: PriceInterval | null;
  /**
   * A monthly plan's price for a year paid at once, in the same unit and currency (8400: $84, $7 a
   * month against $9); null when it is sold by the month alone. The pricing page shows the year by
   * default.
   */
  yearly: number | null;
}

/**
 * How a plan's card looks on the pricing page: `plain` (white), `bold` (the violet, the plan
 * the page points at), `dark` (the ink stage, the top plan).
 */
export const PLAN_TONES = ['plain', 'soft', 'bold', 'dark'] as const;
export type PlanTone = (typeof PLAN_TONES)[number];

/** A plan as the pricing page shows it. */
export interface PublicPlan {
  id: number;
  name: string;
  description: string;
  /** null: no price yet, shown as "Coming soon". */
  price: Price | null;
  features: Features;
  /** The plan every new account gets, and every ended subscription falls back to. */
  isDefault: boolean;
  tone: PlanTone;
  /** A word or two on the card's corner ("Recommended"); null for none. */
  badge: string | null;
}

/** GET /api/plans: the visible plans that are not archived, in their order. */
export interface PlansResponse {
  plans: PublicPlan[];
  /** false until a payment provider is connected: every upgrade button waits. */
  billing: boolean;
}

export interface Subscription {
  planId: number;
  planName: string;
  status: SubscriptionStatus;
  /** `manual` (set in the admin area) or, later, the payment provider's name. */
  source: string;
  endsAt: string | null;
  updatedAt: string;
  /** Paddle's credit on the customer (left by switching to a smaller plan), taken off the next payments; null for none. */
  credit: { amount: number; currency: string } | null;
  /** The account's Paddle subscription as Paddle last said, whatever the admin area set by hand; null for none ever. */
  paddle: PaddleStanding | null;
  /** The account's one open checkout (docs/accounts-and-billing.md §11), for the payment dock; null for none. */
  checkout: OpenCheckout | null;
}

/**
 * A checkout the account opened and has not finished: its transaction (the page to pay it is
 * `/checkout?_ptxn=<txn>`), the plan and period it is for and their price, when it was opened, and
 * when the account's browser saw it paid (then it is going through, until Paddle confirms the
 * subscription and it goes). One open longer than CHECKOUT_REUSE_MINUTES and unpaid is stale: the
 * pages leave it out, and the next checkout replaces it.
 */
export interface OpenCheckout {
  txn: string;
  planId: number | null;
  planName: string | null;
  period: PriceInterval;
  price: { amount: number; currency: string } | null;
  openedAt: string;
  paidAt: string | null;
}

/** How long a checkout stays the account's own to come back to (the Worker's CHECKOUT_REUSE). */
export const CHECKOUT_REUSE_MINUTES = 30;

/** Paddle's statuses: the first three are in force (past_due: a payment failed and Paddle is retrying), the last two are not. */
export const PADDLE_STATUSES = ['active', 'trialing', 'past_due', 'paused', 'canceled'] as const;
export type PaddleStatus = (typeof PADDLE_STATUSES)[number];

/**
 * A Paddle subscription as Paddle's webhook last told it (docs/accounts-and-billing.md §11). It says
 * what Paddle charges, apart from the plan the account has: a superadmin's hand edit changes the
 * plan, never this.
 */
export interface PaddleStanding {
  status: PaddleStatus;
  /** What Paddle does at the end of the period, and when: it ends (`cancel`) or pauses; null for none. */
  change: { action: 'cancel' | 'pause'; at: string } | null;
  /** How it is billed, and how much each period; null until Paddle's next event says (a row from before they were kept). */
  interval: PriceInterval | null;
  price: { amount: number; currency: string } | null;
  /** Paddle's next charge; null when there is none (set to end, paused, over). */
  nextBilledAt: string | null;
}

/** Whether a Paddle subscription is in force: charging, retrying a failed payment, or set to end and not yet ended. */
export function paddleInForce(p: PaddleStanding | null): p is PaddleStanding {
  return p !== null && (p.status === 'active' || p.status === 'trialing' || p.status === 'past_due');
}

/** GET /api/account: the account, its plan and what it may do now. */
/**
 * The plan's daily allowance as it stands (`perDay` in shared/features.ts): `used` of `limit`
 * (null: no daily limit) today, the UTC calendar day, and when today ends, midnight UTC; `endsAt`
 * is null until today's first video, which is also when `used` is 0.
 */
export interface Day {
  used: number;
  limit: number | null;
  endsAt: string | null;
}

/** POST /api/account/day: the day after a recording has taken one of its videos. */
export interface DayResponse {
  day: Day;
}

export interface AccountResponse {
  account: Account;
  /** The account's address is on the newsletter's list (subscribed, or waiting for the address to be confirmed). */
  news: boolean;
  /** The plan in force now: the subscription's, or the default plan once it has ended. */
  plan: { id: number; name: string };
  subscription: Subscription | null;
  /** What the account may do now; a superadmin's are everything, whatever the plan. */
  features: Features;
  library: { count: number; limit: number | null };
  day: Day;
  billing: boolean;
  /**
   * The plan a superadmin is previewing in this browser: `plan`, `features`, `library` and `day`
   * are then that plan's, as an account on it gets them. null for everyone else, and when not
   * previewing.
   */
  preview: PlanPreview | null;
}

/**
 * A plan a superadmin is looking at as its accounts see it (docs/accounts-and-billing.md §9): the
 * pages draw a frame in the colour of the plan's card tone, with its name.
 */
export interface PlanPreview {
  planId: number;
  name: string;
  tone: PlanTone;
}

/** PUT /api/admin/preview { planId } starts one; DELETE /api/admin/preview ends it (null). */
export interface PreviewResponse {
  preview: PlanPreview | null;
}

/** POST /api/account/password */
export interface PasswordBody {
  current: string;
  password: string;
}

// ── Admin ───────────────────────────────────────────────────────────────────

/** A user's standing as the admin's list shows it: suspended wins, then an ended subscription. */
export type UserStatus = SubscriptionStatus | 'expired' | 'suspended';

export interface AdminOverview {
  /** Superadmins are on no plan (they have everything), so the plans' bars and theirs add up to the total. */
  /** `google`: accounts made with Google (the rest with the form, or the terminal's superadmins). */
  users: { total: number; last7: number; last30: number; suspended: number; superadmins: number; google: number };
  /** Subscriptions naming each plan, and how many of them are in force now. */
  plans: { id: number; name: string; archived: boolean; subscribers: number; inForce: number }[];
  videos: number;
}

export const USER_SORTS = ['email', 'joined', 'lastLogin', 'videos', 'plan', 'endsAt'] as const;
export type UserSort = (typeof USER_SORTS)[number];

/** How an account was made: the sign-up form, Continue with Google, or `npm run admin` in the terminal (migrations/0028). */
export const SIGNUP_VIAS = ['email', 'google', 'terminal'] as const;
export type SignupVia = (typeof SIGNUP_VIAS)[number];
/** A stored way read as one this code knows; one a later way of signing up writes reads as the form until then. */
export const readSignupVia = (value: unknown): SignupVia => SIGNUP_VIAS.find((v) => v === value) ?? 'email';

export interface AdminUser {
  id: number;
  email: string;
  role: Role;
  signupVia: SignupVia;
  /** How it can sign in now: with Google (tied to a Google account), with a password (one is set). */
  google: boolean;
  hasPassword: boolean;
  planId: number | null;
  planName: string | null;
  status: UserStatus;
  endsAt: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  videos: number;
  verified: boolean;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
}

/** GET /api/admin/users?q=&plan=&status=&sort=&dir=&page= */
export interface AdminUsersResponse {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
}

/** One line of the append-only change log. Ids stay after an account or plan is deleted; the names do not. */
/** Someone in the log: the account's address, names and picture; all null once the account is deleted. */
export interface LogPerson {
  id: number;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
}

export interface LogEntry {
  id: number;
  at: string;
  /** Who made the change; null for the server itself (Paddle's events, the terminal). */
  actor: LogPerson | null;
  subject: 'subscription' | 'plan' | 'account';
  user: LogPerson | null;
  plan: { id: number; name: string | null } | null;
  action: string;
  before: unknown;
  after: unknown;
}

export interface LogResponse {
  entries: LogEntry[];
  total: number;
  page: number;
  pageSize: number;
}

/** GET /api/admin/users/:id */
export interface AdminUserResponse {
  user: AdminUser & { suspendedAt: string | null };
  subscription: Subscription | null;
  history: LogEntry[];
  videos: VideoSummary[];
  /** What a superadmin gave it beyond its plan, and that plan's own limits, to show both. */
  extras: Extras;
  planLimits: { library: number | null; perDay: number | null };
  /** The conversations Support started with it, newest first. */
  threads: AdminThread[];
}

// ── The inbox: what BounceReel Support gives and tells an account (worker/inbox.ts, src/inbox.ts) ──

/** Beyond the plan, per account, set by a superadmin; 0 is nothing given. Added wherever a plan is checked. */
export interface Extras {
  library: number;
  perDay: number;
}
/** The most a superadmin gives at once: a typo, not a gift, beyond. */
export const EXTRA_MAX = { library: 10_000, perDay: 100 } as const;

/** gift: more than the plan; plan: its plan changed; message: Support wrote in a conversation. */
export const NOTICE_KINDS = ['gift', 'plan', 'message'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

/** One notice, as the account's inbox shows it. */
export interface Notice {
  id: number;
  kind: NoticeKind;
  title: string;
  body: string;
  /** Its one big word in the middle of the screen: "+30", a plan's name; null for a message. */
  figure: string | null;
  /** The conversation a message opens. */
  threadId: number | null;
  createdAt: string;
  readAt: string | null;
}

/** GET /api/inbox: the latest notices, newest first, and how many of all are unread. */
export interface InboxResponse {
  notices: Notice[];
  unread: number;
}

export interface ThreadMessage {
  id: number;
  /** Shown as BounceReel Support, whoever of the superadmins wrote it. */
  fromSupport: boolean;
  body: string;
  createdAt: string;
}

/** A conversation Support started: the account answers in it while it is open. */
export interface Thread {
  id: number;
  subject: string;
  createdAt: string;
  lastAt: string;
  closedAt: string | null;
  messages: ThreadMessage[];
}
export interface ThreadResponse {
  thread: Thread;
}

/** A conversation on the admin's Messages page: whom it is with, and whether an answer is unread. */
export interface AdminThread {
  id: number;
  subject: string;
  user: { id: number; email: string | null; firstName: string | null; lastName: string | null; avatarUrl: string | null };
  createdAt: string;
  lastAt: string;
  closedAt: string | null;
  /** The account answered since a superadmin last read it. */
  unread: boolean;
  /** Its last message, a line of it. */
  last: { fromSupport: boolean; body: string } | null;
}
export interface AdminThreadsResponse {
  threads: AdminThread[];
  /** Conversations with an unread answer. */
  unread: number;
}
export interface AdminThreadResponse {
  thread: Thread & { user: AdminThread['user'] };
}

/** What an open page hears on its live connection (GET /api/inbox/live), the moment it happens. */
export type LiveEvent =
  /** A notice for this account, and its unread count after it. */
  | { type: 'notice'; notice: Notice; unread: number }
  /** Notices read in another tab (null: all of them), and the unread count after. */
  | { type: 'read'; ids: number[] | null; unread: number }
  /** A message in a conversation, either side's: the account's and the superadmins' pages follow it. */
  | { type: 'message'; threadId: number; message: ThreadMessage }
  /** A conversation closed or opened again. */
  | { type: 'thread'; threadId: number; closedAt: string | null }
  /** For a superadmin: conversations with an unread answer. */
  | { type: 'support'; unread: number }
  /** Paddle's word on the account's payment arrived (a subscription landed, changed or ended): the pages read the account again. */
  | { type: 'billing' };

/** PUT /api/admin/users/:id/subscription: any of the three. */
export interface SubscriptionBody {
  planId?: number;
  endsAt?: string | null;
  status?: SubscriptionStatus;
}

export interface AdminPlan extends PublicPlan {
  sortOrder: number;
  visible: boolean;
  archivedAt: string | null;
  subscribers: number;
  updatedAt: string;
  /** The plan's prices at Paddle (pri_…), by the month and by the year; null until entered. */
  paddle: PaddlePrices;
}

/** A plan's prices at Paddle, the payment provider (docs/accounts-and-billing.md §11). */
export interface PaddlePrices {
  month: string | null;
  year: string | null;
}

export interface AdminPlansResponse {
  plans: AdminPlan[];
}

/** POST /api/admin/plans, PUT /api/admin/plans/:id */
export interface PlanBody {
  name: string;
  description: string;
  price: Price | null;
  visible: boolean;
  tone: PlanTone;
  badge: string | null;
  features: Features;
  paddle: PaddlePrices;
}

/** POST /api/billing/checkout: the plan and how it is paid. */
export interface CheckoutBody {
  planId: number;
  period: PriceInterval;
}

/** POST /api/billing/checkout, POST /api/billing/portal: where to send the browser (the site's /checkout for a transaction, Paddle's portal). */
export interface BillingRedirect {
  url: string;
}

/**
 * POST /api/billing/switch/preview (body CheckoutBody): what moving a Paddle subscription to that
 * plan costs. `now` is charged (a bigger plan, for the rest of the period) or credited (a smaller
 * one, against the next bills), in the currency's minor unit; `recurring` is each period after.
 */
export interface SwitchPreview {
  planId: number;
  plan: string;
  period: PriceInterval;
  now: { action: 'charge' | 'credit'; amount: number; currency: string } | null;
  recurring: { amount: number; currency: string } | null;
  nextBilledAt: string | null;
  /**
   * The move changes the period (the month to the year, or back): Paddle starts a new period that
   * day, so `now` is the new period's price less what is left of the old one, not the rest of it.
   */
  restarts: boolean;
}

/**
 * GET /api/billing/checkout/:txn: where a checkout of the signed-in account stands before the page
 * opens it: `open` to pay, `paid` already, `closed` (replaced by a newer one, or canceled). One that
 * is not the account's own reads `open`: Paddle decides.
 */
export interface CheckoutState {
  state: 'open' | 'paid' | 'closed';
}

/** GET /api/billing/client: what the checkout page starts Paddle.js with (a client-side token is public by design). */
export interface PaddleClient {
  environment: 'sandbox' | 'live';
  token: string;
}

/** Mail a link was sent by: `off` is no RESEND_API_KEY (the link is in the log, local dev only). */
export type MailResult = 'sent' | 'failed' | 'off';

/**
 * The notices the Worker mails every superadmin by itself (worker/mail/notices.ts), in the order
 * the admin area's Emails page lists them. None carries a name or an address: what happened, the
 * plan, and a link to the account in the admin area.
 */
export const MAIL_KINDS = ['new_member', 'new_subscription', 'plan_switch', 'cancellation', 'refund', 'billing_problem', 'publish_failed'] as const;
export type MailKind = (typeof MAIL_KINDS)[number];

/**
 * The notices that are on until a superadmin turns them off (the others start off): a billing
 * problem asks a person to act in Paddle (a payment to refund), and must not wait to be found.
 */
export const MAIL_ON_BY_DEFAULT: readonly MailKind[] = ['billing_problem'];

/** One notice on the Emails page: on or off for every superadmin, and who turned it last. */
export interface MailSetting {
  kind: MailKind;
  enabled: boolean;
  updatedAt: string | null;
  /** The superadmin's name, else address; null for a notice nobody has turned yet (its default). */
  updatedBy: string | null;
}

/** GET /api/admin/mails, PUT /api/admin/mails/:kind: every notice; whether mail goes out at all (RESEND_API_KEY). */
export interface MailsResponse {
  mails: MailSetting[];
  resend: boolean;
}

/** Recordings' files in the bucket: how many recordings (MP4s), and the bytes of every file, their first frames with them. */
export interface ClipTally {
  clips: number;
  bytes: number;
}

/** A setting's last change on the Publishing page: when, and by whom (the superadmin's name, else address); both null while it is the default. */
export interface SettingChange {
  updatedAt: string | null;
  updatedBy: string | null;
}

/**
 * One of the signed-in superadmin's recordings whose file is in the bucket, within its days or past
 * them until a sweep deletes it: what the Publishing page plans and lists.
 */
export interface ServerClip {
  id: number;
  title: string;
  game: string;
  recordedAt: string;
  /** When its file went up, and when its days end (after which it is no longer offered, and the next sweep deletes it). ISO 8601, UTC. */
  uploadedAt: string;
  expiresAt: string;
  bytes: number;
  hasTexts: boolean;
  /** The platforms it is marked posted on, by hand or by Publish. */
  posted: Platform[];
  /** Whether automatic publishing may take it (the page's switch, on until turned off). */
  auto: boolean;
  /** When its last automatic publish failed: set aside until Try again; null otherwise. */
  autoFailedAt: string | null;
  /** Whether its TikTok post is confirmed ahead (the posting window's Schedule), so it goes to TikTok at its turn too. */
  tiktokReady: boolean;
}

/**
 * What automatic publishing did (worker/publisher.ts): a recording on a platform at a turn, or a turn
 * with nothing to post. `running` has more steps to come; the others are over.
 */
export interface PublishJob {
  id: number;
  videoId: number | null;
  title: string;
  /** Null for a turn's own line: one with no recording ready (`empty`), or one woken too late for (`missed`). */
  platform: Platform | null;
  /** The turn it went out at; null for Publish the next one now. ISO 8601, UTC. */
  turnAt: string | null;
  state: 'running' | 'done' | 'failed' | 'empty' | 'missed';
  startedAt: string;
  updatedAt: string;
  /** The post, once there is one. */
  url: string | null;
  /** What happened, in words: why it failed, or a note on one that went (no thumbnail, private on TikTok). */
  message: string | null;
}

/** Automatic publishing's switch, who turned it last, and when the publisher wakes next (its alarm); null when it sleeps. */
export interface AutoPublishing {
  on: boolean;
  change: SettingChange;
  alarmAt: string | null;
}

/**
 * GET /api/admin/publishing, PUT /api/admin/publishing `{ clipDays }`, PUT
 * /api/admin/publishing/schedule `{ windows }`: the Publishing page's settings, the signed-in
 * superadmin's recordings on the server, and what the bucket holds of every superadmin's, read from
 * the bucket itself: within their days, and past them until a sweep deletes them.
 */
/** Where the app runs (APP_ENVIRONMENT, worker/site.ts appEnvironment). */
export type AppEnvironment = 'development' | 'test' | 'production';

export interface PublishingResponse {
  /** How many days a recording stays on the server (CLIP_DAYS_MIN to CLIP_DAYS_MAX); CLIP_DAYS_DEFAULT until set. */
  clipDays: number;
  clipDaysChange: SettingChange;
  /** Clips a day and their windows (shared/schedule.ts); DEFAULT_SCHEDULE until set. */
  schedule: Schedule;
  scheduleChange: SettingChange;
  /** In the order the plan takes them in: the places the owner set first, then oldest take first. */
  clips: ServerClip[];
  /** Whether the owner set an order (PUT /api/admin/publishing/order); false while every clip goes by its take's time. */
  ordered: boolean;
  held: ClipTally;
  expired: ClipTally;
  auto: AutoPublishing;
  /** TikTok for every clip, once set in the posting window; null while each is confirmed alone. */
  tiktokEvery: TikTokEvery | null;
  /** The latest of what automatic publishing did, newest first. */
  jobs: PublishJob[];
  /** The app's environment (APP_ENVIRONMENT): it sends for real in production alone; elsewhere a turn sends nothing. */
  environment: AppEnvironment;
}

/** POST /api/admin/publishing/sweep: the page as it stands after the sweep (nothing past its days), and what it deleted. */
export interface SweepResponse extends PublishingResponse {
  swept: ClipTally;
}

// ── The newsletter (worker/newsletter.ts, migrations/0029) ───────────────

export const SUBSCRIBER_STATUSES = ['subscribed', 'pending', 'unsubscribed'] as const;
export type SubscriberStatus = (typeof SUBSCRIBER_STATUSES)[number];
/** Where the address asked for the news: the footer's form, the sign-up page's box, the account page's switch. */
export type SubscriberSource = 'footer' | 'signup' | 'account';

/** POST /api/newsletter { email }: on the list now, or waiting for the confirmation mail (while the admin asks for one). */
export interface SubscribeResponse {
  status: 'subscribed' | 'pending';
}

/** One address on the list, as the admin's Subscribers page shows it. */
export interface AdminSubscriber {
  id: number;
  email: string;
  status: SubscriberStatus;
  source: SubscriberSource;
  createdAt: string;
  confirmedAt: string | null;
  unsubscribedAt: string | null;
  /** The account with this address, if there is one. */
  accountId: number | null;
  /** The last time Resend was told of its status, and what went wrong if it did not take it. */
  syncedAt: string | null;
  syncError: string | null;
}

/** The newsletter's settings, on the Subscribers page. */
export interface NewsletterSettings {
  /** The footer's form asks for a confirmation by mail before an address is on the list. */
  confirm: boolean;
  /** The Resend segment the list is sent to (Broadcasts); null until set. */
  segmentId: string | null;
  /** Whether mail can be sent at all (RESEND_API_KEY set). */
  mail: boolean;
}

/** GET /api/admin/subscribers?q=&status=&page= */
export interface SubscribersResponse {
  subscribers: AdminSubscriber[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<SubscriberStatus, number>;
  /** Subscribed addresses Resend has not taken yet (never told, or it refused). */
  unsynced: number;
  settings: NewsletterSettings;
}

/** POST /api/admin/subscribers/sync: what it sent to Resend, what Resend said was unsubscribed there, and what is left to send. */
export interface SyncResponse extends SubscribersResponse {
  sent: number;
  failed: number;
  unsubscribedThere: number;
}
