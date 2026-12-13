# Accounts and billing

Who can sign in and how, what each account may do, and how that changes: accounts and
their roles, sessions and cookies, passwords and the one-time links in mails, throttling,
the session check in front of the API and the pages, plans and their features,
subscriptions, the change log, the admin area, and payments through Paddle.

| I need to change... | Touch |
| --- | --- |
| what a plan can unlock (a new feature) | `Features`, `EVERYTHING`, `readFeatures`, `featuresProblem`, `describeFeatures` in [shared/features.ts](../shared/features.ts); then where it is enforced: [src/app.ts](../src/app.ts) `applyPlan`, `planProblem`, `fitPlan`, and [worker/routes/videos.ts](../worker/routes/videos.ts) `checkPlan` if the server can check it; the admin's plan form in [src/admin/main.ts](../src/admin/main.ts) `planForm` |
| a plan's values (name, price, limits, its card on the pricing page) | the admin area, `/admin/plans`; no code |
| the cards a plan can have on the pricing page (`tone`) | `PLAN_TONES` in [shared/api.ts](../shared/api.ts); `.plan-<tone>` and `.compare .tone-<tone>` in [src/site/site.css](../src/site/site.css) (the pricing page) and [src/console.css](../src/console.css) (the admin's tiles) |
| who may call a route | `PUBLIC` and `isAdmin` in [worker/router.ts](../worker/router.ts) |
| which pages need a session | `GUARDED`, `ADMIN`, `GUEST_ONLY` in [worker/pages.ts](../worker/pages.ts) and `run_worker_first` in [wrangler.jsonc](../wrangler.jsonc) |
| cookies, the session length, the origin check | [worker/auth/session.ts](../worker/auth/session.ts) |
| password hashing | [worker/auth/crypto.ts](../worker/auth/crypto.ts) |
| account, session, link and throttling queries | [worker/auth/store.ts](../worker/auth/store.ts) |
| sign-up, login, forgot, reset, verify; throttle limits; link lifetimes | [worker/routes/auth.ts](../worker/routes/auth.ts) |
| the account page's API | [worker/routes/account.ts](../worker/routes/account.ts), the page [account.html](../account.html), [src/account.ts](../src/account.ts) |
| plans, subscriptions, what is in force, the log | [worker/plans.ts](../worker/plans.ts), [migrations/0003_plans.sql](../migrations/0003_plans.sql) |
| the daily allowance (`perDay`): how a day is counted | `utcDay`, `selectDay`, `claimDay` in [worker/plans.ts](../worker/plans.ts), `takeVideo` in [worker/routes/account.ts](../worker/routes/account.ts), [migrations/0004_daily_videos.sql](../migrations/0004_daily_videos.sql); in the studio `takeVideo`, `confirmRecord`, `syncDay` in [src/app.ts](../src/app.ts); the words `dayLine` in [src/ui/plan.ts](../src/ui/plan.ts) |
| how the studio tells a plan's limits (the plan card, the note on the preview) | `buildPlanCard`, `applyPlan` in [src/app.ts](../src/app.ts); `planChips`, `planHoldsBack` in [src/ui/plan.ts](../src/ui/plan.ts) |
| the admin area | [worker/routes/admin.ts](../worker/routes/admin.ts), [worker/admin.ts](../worker/admin.ts) (SQL), [admin.html](../admin.html), [admin/](../admin/), [src/admin/main.ts](../src/admin/main.ts); its sidebar is the `admin:nav` partial, [src/site/partials/admin-nav.html](../src/site/partials/admin-nav.html) |
| how the admin area, the account page and the Videos page look | [src/console.css](../src/console.css) |
| the mails | [worker/mail/templates.ts](../worker/mail/templates.ts) (words), [worker/mail/resend.ts](../worker/mail/resend.ts) (sending, `MAIL_FROM`) |
| the contact address | `CONTACT_EMAIL` in [shared/site.ts](../shared/site.ts) |
| making a superadmin | [scripts/admin.mjs](../scripts/admin.mjs) |
| a superadmin's plan preview: the frame, the tab and its menu, what it changes | [§9](#previewing-a-plan); [src/ui/preview.ts](../src/ui/preview.ts), [src/ui/preview.css](../src/ui/preview.css); `entitlements` in [worker/plans.ts](../worker/plans.ts), `previewCookie` in [worker/auth/session.ts](../worker/auth/session.ts) |
| payments | [worker/paddle.ts](../worker/paddle.ts), [worker/routes/billing.ts](../worker/routes/billing.ts), [section 11](#11-payments-paddle) |
| the inbox: what Support gives and tells an account, conversations, delivery the moment it happens | [section 12](#12-the-inbox-support-notices-and-conversations); [worker/inbox.ts](../worker/inbox.ts), [worker/routes/inbox.ts](../worker/routes/inbox.ts), [src/inbox.ts](../src/inbox.ts), [src/inbox.css](../src/inbox.css), [src/live.ts](../src/live.ts), [migrations/0022_inbox.sql](../migrations/0022_inbox.sql) |
| the sign-in pages | [docs/website.md](./website.md) |

## 1. Accounts and roles

Anyone can sign up with an email and a password (`/signup`) and gets a `user` account on
the default plan, signed in at once. **Confirming the address is not needed to use the
plan**: the sign-up mail carries a link (`/verify?token=…`), and until it is opened the
studio, the Videos page and the account page show a banner asking for it, with a button that
sends it again (three an hour).

### Closing sign-ups

**Sign-ups are open**: `SIGNUPS_OPEN` is on in [shared/site.ts](../shared/site.ts). Turned off, nobody
can make an account; everyone who has one signs in, resets a password and uses the studio and the
admin area as before, and a superadmin is still made from the terminal (below). What each place
says either way:

| Where | Open | Closed |
| --- | --- | --- |
| `POST /api/auth/signup` ([worker/routes/auth.ts](../worker/routes/auth.ts)) | makes the account | 403 `signups_closed`, before the body is read or the throttle counts |
| the header, the home page's hero and close | "Start free", a link to `/signup` | "Coming soon", a disabled button |
| the footer | "Start free" under Product | nothing |
| `/login` | "New here? Start free" | "New here? Sign-ups open soon." |
| `/signup` | the form, titled "Start free", with src/site/auth.ts | "Coming soon", a link to sign in, titled "Coming soon", with only src/site/chrome.ts |
| the plan cards, to a guest ([src/site/pricing.ts](../src/site/pricing.ts)) | Free "Start free"; Rookie, Pro and Champion "Upgrades open soon" (or "Choose …" once `BILLING` is on) | "Coming soon" on all three, and under them "BounceReel opens soon. These are the plans it will open with." |

Each place in the HTML is written twice, once marked `data-signups="open"` and once
`"closed"`, and the build keeps the side the flag names (`signups()` in
[vite.config.ts](../vite.config.ts), [website](./website.md#2-the-shared-parts)). A signed-in
visitor sees the plan cards as they work. Dev and preview follow the flag too.

**Switching**, when the owner says so: the flag in shared/site.ts; `npm run check`, then
`npx vite build`, and in `dist/client` no `data-signups` left in any HTML file and the side wanted
(open: `>Start free<` in index.html's header, hero, close and footer, and `id="form"` in
signup.html; closed: `>Coming soon<` in index.html, login.html and signup.html); in the preview,
open, sign up once with `delivered@resend.dev` (Resend's test address: the mail is accepted and goes
nowhere) and delete that account on its own account page; a dated line in both changelogs; the owner
releases, and `https://bouncereel.com/signup` shows what was chosen.


### Profile

Every account has a **profile** on its account page: a first and a last name and a **picture**
(`users.first_name`, `last_name`, `avatar_key`; [0010_profiles.sql](../migrations/0010_profiles.sql)).
**Sign-up asks for the first name** (required, "Enter your first name." on the page and from the
Worker) **and offers the last** (marked "optional" beside its label): many creators go by a first
name or a handle. Both are checked as the account page checks them (`nameValue` in
[worker/validate.ts](../worker/validate.ts): trimmed, spaces single, no control characters, 60
characters at most), and the welcome mail greets by the first. An account made with Google takes
Google's names.
The picture is cut in the browser: the photo opens in a dialog over a circle, is dragged and
zoomed into place, and the page draws that view at 256 px and sends it as WebP (JPEG where the
browser cannot write WebP; [src/account.ts](../src/account.ts) `cropPhoto`). The Worker does no
image work: it checks the first bytes are a WebP, JPEG or PNG and the size is 200 KB at most, and
stores it in R2 (the `FILES` bucket, `bouncereel`, under `avatars/<account>/<random>.<ext>`;
[worker/files.ts](../worker/files.ts)). A new picture is a new key, so its address is cached for
good (`private, immutable`) and the old file is deleted; removing the picture, or deleting the
account (by its owner or a superadmin), deletes the file too. A picture is served at
`/api/avatars/<account>/<name>` to its own account and to a superadmin; to anyone else it is a 404.
Without a picture the pages draw the initials on one of the balls' colours ([src/ui/avatar.ts](../src/ui/avatar.ts)):
on the account page, in place of the studio's person icon and before "Account" in the top bar
(`paintAccountLinks` in [src/ui/plan.ts](../src/ui/plan.ts)), and in the admin area, where the
users' list shows the name over the address and its search takes names too.

### Google sign-in

**Google sign-in is on**: `GOOGLE_LOGIN` in [shared/site.ts](../shared/site.ts). Off, the build
drops every `data-google="on"` element (the "Continue with Google" buttons on /login and on the
open side of /signup, the privacy page's lines on Google) and keeps the "off" ones, and
`/api/auth/google` answers 404 like any missing route.

On, it is the authorization code flow with PKCE, with no library ([worker/auth/google.ts](../worker/auth/google.ts),
`googleStart` and `googleCallback` in [worker/routes/auth.ts](../worker/routes/auth.ts)):

1. "Continue with Google" is a link to `/api/auth/google?next=…`. The Worker sets a 10-minute
   HttpOnly cookie (`__Host-br_google`, `br_google` on http; SameSite=Lax, since Google's return
   is a top-level navigation from another site) holding a random state, the PKCE verifier and
   where to go afterwards, and redirects to Google with the client id (`GOOGLE_CLIENT_ID` in
   wrangler.jsonc), scopes `openid email profile`, the state, the S256 challenge and the
   account chooser.
2. Google sends the browser back to `/api/auth/google/callback?code&state` (on `PUBLIC`; a GET,
   so outside the origin check). The state must match the cookie's, the callback is throttled
   (20 an IP per 15 minutes), and the code is traded at Google's token endpoint with the secret
   (`GOOGLE_CLIENT_SECRET`) and the verifier. The ID token comes straight from Google over TLS,
   so its signature is not checked again; its issuer, audience and expiry are.
3. The account is found by `google_sub`, else by the address, **only if Google says it is
   confirmed** (`email_verified`), which ties the two (`linkGoogle`: the address counts as
   confirmed here too, empty names take Google's). **If the address was never confirmed here, its
   password is removed and every session of the account ends** as the two are tied: anyone can
   sign up with someone else's address, and the password they chose must not outlive the owner's
   arrival; the owner sets one of their own with the password mail. An address whose account is
   tied to another Google account is refused. With no account: while `SIGNUPS_OPEN` is off nothing is made
   (`?google=closed`); on, an account is made on the default plan with no password
   (`password_hash` '', which no password matches), the address confirmed and Google's names.
   A suspended account is refused. An account without a picture takes the Google account's, at
   256 px, from Google's picture host only.
4. The session starts as after a password sign-in, the flow's cookie is removed, and the browser
   goes to `next` or the studio. Anything that goes wrong lands on /login as
   `?google=cancelled|expired|busy|failed|unavailable|unverified|suspended|other|closed`, which
   [src/site/auth.ts](../src/site/auth.ts) puts in words.

An account made with Google gets the welcome mail without a link to confirm (§3, "Mail"), and has **no password** until it sets one: its account page offers the
password mail instead of the form, and deleting it is confirmed by typing its address.

**Turning it on** (as it was), or back on after it is turned off:

1. Google Cloud (project BounceReel, Google Auth Platform): the app published, its branding
   verified, the scopes `openid`, `userinfo.email`, `userinfo.profile`, and the web client's
   redirect URIs `https://bouncereel.com/api/auth/google/callback` (and the two localhost ones,
   5173 and 4199). The client id is already in wrangler.jsonc.
2. The secret in production, `npx wrangler secret put GOOGLE_CLIENT_SECRET` (the owner; locally it
   is in `.env`).
3. `GOOGLE_LOGIN = true` in shared/site.ts, `npm run check`, `npx vite build`: /login has the
   button, the privacy page names Google and the third cookie, no `data-google` is left.
4. Locally, with the preview on 4199: sign in with a Google account that has an account here,
   and check it lands in the studio with its picture; then one that has none (with sign-ups
   closed, the login page says so).
5. This subsection's first two paragraphs say it is on, a dated line in the changelog, and the
   owner releases.

| Role | Can |
| --- | --- |
| `user` | the studio, its own library and account; what its plan includes |
| `superadmin` | the same with **every feature, whatever its plan** (`EVERYTHING`), and the admin area; it can also look at the site as an account on any plan sees it ([§9](#previewing-a-plan)) |

**A superadmin is made only from the terminal**, so nobody can claim the role first:

```sh
npm run admin -- you@example.com              # the local database
npm run admin -- you@example.com --remote     # production (the owner runs this)
```

[scripts/admin.mjs](../scripts/admin.mjs) (modelled on Hoops' `scripts/invite.mjs`) prints a
one-time link to set the password, valid 24 hours: `/reset?token=…`. Setting it creates the
account as a superadmin, or promotes the existing one. An address that already has an account
is promoted at once by the script too, and **nothing is lowered**: a suspended account is let
back in, a confirmed address stays confirmed. Sign-up and the API never write the role:
`insertUser` writes `'user'` in its SQL, and no route changes a role at all.

**The first superadmin receives every video and link without an owner**: the ones recorded
before accounts existed (the owner's), which [0002_accounts.sql](../migrations/0002_accounts.sql)
could not give to anyone (no account existed). Both ways of making a superadmin run
`claimOrphans`; after the first, there is nothing left to claim, and every new row names its
account. ⚠️ Until then those videos are invisible to everyone: a query scoped to an account
never returns a row whose `user_id` is NULL.

**The last superadmin** (one that can still sign in) cannot be deleted, by the admin area or
by itself, and cannot be suspended. Nobody can demote one: no route changes a role.

**Suspended** accounts cannot sign in (`account_suspended`, said only after the right
password), their sessions are deleted at once, and a session check refuses them anyway.

## 2. Sessions and cookies

Ported from Hoops ([worker/auth/session.ts](../worker/auth/session.ts)):

- A session is a random 256-bit token in an **HttpOnly** cookie, `__Host-br_session` on https
  (Secure, Path=/, no Domain, **SameSite=Lax**) and `br_session` on plain http (dev and
  preview, which cannot use the prefix). It lasts **30 days**.
- The database stores only the token's **SHA-256** (`sessions.token_hash`), so a leaked
  database holds no usable session. Expired rows are purged whenever someone signs in.
- Beside it, **`br_hint=1`**, a plain cookie with nothing in it, readable by the pages: the
  head of every public page reads it before first paint and swaps "Sign in / Start free" for
  "Open studio" and the account's picture, whose menu then asks for the account, once a page
  ([website §2](./website.md#2-the-shared-parts)). Nothing on the server trusts it. A hint left
  by an ended session is cleared the next time the Worker sees it on a page it guards, or by the
  public page whose question about the account is answered 401.
- **While signing in with Google**, a third: the flow's state, PKCE verifier and destination
  for 10 minutes (§1, "Google sign-in").
- **While a superadmin previews a plan**, `br_preview=<plan id>.<tone>` ([§9](#previewing-a-plan)):
  readable by the pages, whose heads draw the preview's frame from it before first paint, and with
  no lifetime of its own, so it ends when the browser closes. The server reads only the id, and
  only for a superadmin (`currentUser`), whose features it can only take away: set by hand on any
  other account it does nothing. Every sign-in and sign-out removes it.
- **Signing out** deletes the session row and the cookies. **Sign out everywhere** (the
  account page) deletes every session of the account. A **password change** keeps the
  current session and deletes the others; a **password reset** deletes them all and starts a
  new one.

On signing out, the page also removes the studio's saved config for that account from the
browser ([src/session.ts](../src/session.ts) `forgetAccount`). The theme and the dice's switch
stay: they belong to the device ([development](./development.md#6-what-the-pages-store)).

## 3. Passwords and one-time links

**Passwords** are PBKDF2-SHA256 with a random salt per password, written as
`pbkdf2_sha256$40000$<salt>$<hash>` ([worker/auth/crypto.ts](../worker/auth/crypto.ts)). The
iteration count is in the hash, so it can be raised later while old hashes keep verifying.
**40,000 iterations, ~3.6 ms** of CPU (measured; 60,000 take 5.3 ms, and workerd refuses more
than 100,000): the password change checks the current password and hashes the new one in
one request, and two hashes must stay inside the free plan's 10 ms of CPU with the queries
around them. Hoops uses 60,000 because it never hashes twice in a request. A login for an
unknown address still runs one hash check (`DUMMY_PASSWORD_HASH`), so its timing does not
tell which addresses exist. Passwords are 8 to 200 characters.

**One-time links** live in `tokens`, as SHA-256 only, each with a purpose:

| Purpose | Made by | Valid | Opening it |
| --- | --- | --- | --- |
| `verify` | sign-up (inside its welcome mail), the banner's button (alone) | 7 days | `/verify` posts the token; the address is confirmed (signed in or not: a phone's mail app works) |
| `reset` | the forgot form, the admin's "Send a password reset" | 1 hour | `/reset` asks for a new password, sets it, confirms the address, ends every session and signs in |
| `superadmin` | `npm run admin` | 24 hours | `/reset` too: creates or promotes the account (section 1) |

A link works once (`claimToken` marks it used in the same statement that checks it, so two
clicks at once cannot both use it), and a new link of the same purpose for an account voids
the older ones. Expired links are deleted whenever a new one is made. The pages take the
token out of the address bar as soon as they have read it; opened with no token at all, /reset
and /verify say the link is invalid at once, without asking the API (src/site/auth.ts `NO_LINK`).

**Forgot password** answers the same whether the address has an account or not ("If … has an
account, a link is on its way"), and sends the mail after the answer (`ctx.waitUntil`), so
neither the words nor the timing tell. **Sign-up does tell**: an address already taken is a
409 `email_taken`, because sign-up signs in at once and cannot pretend. The per-IP throttle
below is what slows a script testing addresses.

**Mail** goes through Resend ([worker/mail/resend.ts](../worker/mail/resend.ts), one `fetch`,
no SDK), from `MAIL_FROM` (`BounceReel <hello@bouncereel.com>`, a domain verified in
Resend: from an unverified one every mail is refused), replies to `CONTACT_EMAIL`
(`hello@bouncereel.com`, which Cloudflare Email Routing forwards to Vuk's own mailbox). **Without `RESEND_API_KEY` nothing is
sent**: on localhost the link goes to the Worker's log instead (`Mail is off (no
RESEND_API_KEY); the link it would carry`), so dev works; in production it is never logged
(a link is a password), and the forgot form answers 503 `mail_unavailable` to everyone.

**Each new account gets one mail, its welcome** (`welcomeMail`): made with a password, "Welcome
to BounceReel: confirm your email", what making a video takes in three steps, the **Confirm my
email** button (the `verify` link, so nobody gets a welcome and a confirmation at once) and the
studio's address; made with Google (whose address is confirmed already), "Welcome to BounceReel"
with the steps and **Open the studio**. The banner's "Send it again" sends the plain "Confirm
your email" (`verifyMail`); the forgot form and the admin's button "Set a new password"
(`resetMail`).

**Every mail has one look** ([worker/mail/templates.ts](../worker/mail/templates.ts) `layout`),
plain and modern (the owner's choice, no paper look): the logo (the site's touch icon, fetched
from the live site so it shows whichever server sent the mail) and the name over a white card on
light grey, a line along the card's top (the race's violet on people's mails, each notice its
own colour), the reader's own font, a violet button, and the link spelled out under it for a
client that breaks buttons. Light only, with a plain-text part.

## 4. Throttling

Counters in `throttle`, one per key in a sliding window (`throttleHit`, the same SQL as
Hoops' `login_failures`). Over a limit is a 429 `too_many_attempts` with `Retry-After`.

| What | Key | Limit |
| --- | --- | --- |
| failed logins | `login:email:<address>`, `login:ip:<ip>` | 5 per address, 20 per IP, in 15 minutes; a successful login clears the address's |
| sign-ups | `signup:ip:<ip>` | 5 per IP an hour, every attempt counting (taken addresses too) |
| password mails | `forgot:email:<address>`, `forgot:ip:<ip>` | 3 per address, 10 per IP, an hour |
| confirmation mails again | `verify:user:<id>` | 3 an hour |
| Google sign-ins coming back | `google:ip:<ip>` | 20 per IP in 15 minutes (§1) |
| calls that reach Paddle | `checkout:user:<id>`, `switch:user:<id>` (a switch's price and the switch together), `portal:user:<id>` | 10, 30 and 20 an hour per account, every attempt counting: each makes a transaction, a quote or a portal session at Paddle, and the site's share of Paddle's rate limit is every buyer's |
| new profile pictures | `avatar:user:<id>` | 20 an hour per account (each is a write to R2) |

The IP is `CF-Connecting-IP`. Counters older than a day are deleted by every write that counts
an attempt: there is no cron, so this is what keeps IP addresses from piling up. For more, a
Cloudflare rate-limiting rule on `/api/auth/*` (one rule is free).

## 5. The session check

**The API** ([worker/router.ts](../worker/router.ts) `handleApi`) checks, in this order and
**before any route is matched**, so a caller who may not use a route cannot learn whether it
exists:

1. **`SITE_URL`** ([worker/site.ts](../worker/site.ts)): missing or not https in production,
   every request is a 500 `not_configured`. **It fails closed.** Links in mails are built from
   it, never from the request. Localhost skips it.
2. **Same origin**: anything but GET and HEAD must come from the site's own pages (`Origin`,
   `Sec-Fetch-Site`), else 403 `cross_origin`. With SameSite=Lax this is the CSRF protection.
   The **one exception is `POST /api/billing/webhook`**: a payment provider's server is not on
   this origin.
3. **The session**: every path that is not on the explicit public list (`PUBLIC`:
   `/api/auth/<word>`, `/api/auth/google/callback`, `/api/plans`, `/api/billing/webhook`,
   `/api/billing/client`, and `/api/clip-links/<sealed>.mp4`, a clip Instagram's servers fetch
   through a sealed link that lasts an hour, [video-library §7](./video-library.md#7-publishing-to-instagram-youtube-and-tiktok))
   needs one, else 401 `unauthenticated`.
4. **The role**: every `/api/admin/*` path needs a superadmin, else 403 `forbidden`. So
   `GET /api/admin/anything` answers 401 or 403, never 404, to a caller who may not see it.

**The pages behind the sign-in** reach the Worker first (`run_worker_first` in
[wrangler.jsonc](../wrangler.jsonc)), and [worker/pages.ts](../worker/pages.ts) decides before
Workers Assets serves them, so nothing flashes first:

| Path | Signed out | Signed in |
| --- | --- | --- |
| `/app`, `/app/*`, `/account` | 302 to `/login?next=<path>` | the page |
| `/admin`, `/admin/*` | 302 to `/login?next=<path>` | a superadmin gets the page; anyone else the 404 page, as if it were not there |
| `/login`, `/signup` | the page | 302 to `next`, or `/app` |

A page served this way gets `Cache-Control: private, no-store`, `X-Robots-Tag: noindex,
nofollow` and the cross-origin isolation headers. `next` passes only if it resolves to a path
on the same origin ([shared/site.ts](../shared/site.ts) `safeNext`): `//evil.example`, a full
URL, or a path that resolves to one (`/.//evil.example` becomes `//evil.example`) is dropped. ⚠️ The page check only decides which page to show; the API checks the session
again on every request, which is what protects the data.

## 6. Plans and features

**What a plan can unlock is defined in code**, [shared/features.ts](../shared/features.ts);
**each plan's values live in D1** (`plans.features`, JSON), edited in the admin area:

| Key | Meaning | Who enforces it |
| --- | --- | --- |
| `sounds` | what Record may put in the file: `narrator` (and music), `music` only, `silent` | the studio's Sound field; the server on save (`sound.track` in the config) |
| `narrator` | the narrator in the video: Play with voice, the opening and the winner line. The `narrator` sound also needs it (`soundAllowed`) | the studio (the Voice tab's fields are locked; its voices can still be heard) |
| `maxSeconds` | the longest video, 20–90 s | the studio's Length slider stops there; the server on save (`videoLength` and `timing.video`) |
| `looks` | `paper`, `night`, `cards` | the studio's Look tiles; the server on save (`look.skin`) |
| `powers` | a ball with a power: the dice's switch, the Power field, the classics with one | the studio; Record refuses a matchup with one; the server on save |
| `perDay` | videos a day, 1 or more; null is no limit. A day is the UTC calendar day: a new one starts at midnight UTC | the server as Record starts (`POST /api/account/day`, `claimDay`); the studio's Record button shows it |
| `library` | videos kept; null is no limit | the server on save (inside the INSERT) |
| `watermark` | a small BounceReel watermark (the mark and the site's host) between the two cards of every video ([look and layout](./look-and-layout.md#10-the-power-tag-and-the-watermark)) | the studio: it draws the video, in the preview as in the file, and the preview alone has the preview marks across it. The server cannot see the pixels; the [terms](../terms.html#licence) ask that it stays on |
| `follow` | the follow button: the studio's Ask viewers to follow switch (`look.follow`), a follow button once in the race and under the winner card, and "Follow for more!" after the winner line ([look and layout](./look-and-layout.md#14-the-follow-button)) | the studio (the switch is locked; a config made with it, from the library or a file, loads with it off); the server on save (`look.follow`) |
| `allGames` | every game BounceReel makes, each new one the day it comes out. Ball races are in every plan (`gameAllowed`) | the studio's game switch (off, with a tag, without it; a saved battle or match opens as a race); Record; the server on save (`game`) |
| `games` | the games besides ball races a plan without `allGames` makes, by name (`arena-clash`, `goal-rush`): a new game reaches such a plan when the owner adds it here | as `allGames` |

A game still being made (`DRAFT_GAMES` in [shared/features.ts](../shared/features.ts): Mega Merge)
is in no plan, whatever `allGames` or `games` say: `gameAllowed` answers yes for it only to a
superadmin (the studio passes `superadminView`, the Worker the role on save), the admin area's form
offers it to no plan (`RELEASED_GAMES`), the pricing page and the plans' words leave it out. Released,
it reaches Champion the day it is taken off the list ([mega-merge](./mega-merge.md#8-releasing-it)).
| `chooseWinner` | picking the side that wins: an Arena Clash's flag (`battle.winner`), a Goal Rush's side (`match.winner`) | the studio (the Winner selects are locked at Random, tagged with the plans that have it; a saved config loads with none, balanced again); Record; the server on save (the played game's winner) |
| `customText` | words of your own: the question on the first frame (`look.question`), the narrator's opening (`voice.script`) and winner line (`voice.outro`), the winner card's last line (`look.cta`). Without it each is the automatic one or one the dice deals (`DEALT` in [src/app.ts](../src/app.ts)) | the studio (the four fields are locked; a saved config loads with the automatic question and opening and the dice's first lines in place of words typed, `ownWords`); Record; the server on save checks the opening alone, the dice's lists living in the studio |

**The studio says what the plan makes, and shows what it lacks instead of hiding it.** At the
top of the panel, a plan that holds anything back gets a card: "Your plan: Pro" and a few
words for each feature, a tick for what it makes and a dash for what it leaves out ("1 video a
day", "Up to 30 s", "Paper look", "5 videos kept"; "No narrator", "No powers", "With
watermark", "No follow button", "No picking who wins", "No words of your own"), with Compare
plans (`buildPlanCard`, `planChips`). A plan with nothing held back has none. What the plan
lacks stays in view, disabled, tagged "Paid plans" when every paid plan has it and else with
the plans that do ("Champion"), with a line saying which plan has it and an **Upgrade** link to `/pricing` (`applyPlan` in [src/app.ts](../src/app.ts), `planNote` in
[src/ui/plan.ts](../src/ui/plan.ts)). A saved config is fitted on load where that
changes nothing about the matchup (`fitPlan`: the look and sound fall back to ones the plan
has; a longer video is balanced again to the plan's longest); a ball with a power stays, and
Record says why it cannot record it (`planProblem`). A video opened from the library is loaded
exactly as recorded, and Record checks it the same way.

**The server checks what passes through it**: Record when the day's videos are made is a 403
`day_used`, before anything is recorded; a save of a video longer than the plan allows, with a
sound, a look, a power or the follow button it lacks is a 403 `not_in_plan`; a save into a full library is a 403
`library_full` (counted inside the `INSERT`, so two saves at once cannot both take the last
place). A refused save still has its file, downloaded first; the sheet after the take says why
it is not in Videos, with a See plans link.

**The daily allowance** (`perDay`) counts recordings, not previews and not what the library
holds. **Play is free**: a preview, as often as anyone likes, and the race it shows is the race
Record makes (the same seed plays the same race), so the way to work is to watch until one is
worth posting, then record it. **Record takes the day's video from the server as it starts**
(`POST /api/account/day`), once the narration is ready and before the first frame: `claimDay`
takes one in a single conditional `UPDATE`, or answers `day_used` and nothing is recorded. So a
second tab, a page left open since the last count, or a save that never arrives cannot make one
more. Recording the screen still can, but on a plan with the watermark the preview carries the
preview marks across the whole frame, which the file never has, so that recording is no video to
post ([look and layout](./look-and-layout.md#10-the-power-tag-and-the-watermark)); nothing in a
browser stops someone who changes the page's own code, since the video is made there. The save that follows does not count
again, and deleting a video does not give the day's video back, since its MP4 was made. Before
the day's last video the studio asks first ("Record this race? This uses your video for today…",
`confirmRecord`), since it cannot be had back until tomorrow; on a plan with a daily limit the
preview's Play button says, before anything plays, that previews are free and only Record
counts. What a day has used is kept on the account (`users.day_started_at`, the time of the
day's first video, and `users.day_videos`). **A day is the UTC calendar day** (`utcDay`):
everyone's day turns at midnight UTC, whenever their first video was made, so the allowance
comes back at a fixed hour instead of drifting with each day's first recording. A row whose
`day_started_at` is before today's midnight UTC is a day that has passed. A plan without a
limit counts too, so a change of plan mid-day finds the day as it is (and its recording starts
even if that count cannot be sent). A video the library has no room for was still made, and
used the day. `GET /api/account` says where the day stands (`day`:
used, limit, when it ends). The studio shows what is left of it beside Record, turns Record
off once it is used, says when the next video can be made (midnight UTC in the viewer's own
time: "Next video tomorrow at 02:00" in Belgrade's summer, "at 20:00" in New York's) and gives
it back when the day ends with the page open; the Videos page
and the account page say the same.

A stored plan missing a key, or with one that no longer reads, gets **the least** for it
(`readFeatures`): a feature added to the code later is off on every plan until the owner turns it on.
The admin's form is checked strictly (`featuresProblem`).

**Plan fields**: name, short description, price (amount in minor units, currency, interval
`month`/`year`/one-off; all optional: no price shows "Coming soon"; and, with a monthly price,
`yearly`, the price for a year paid at once, `price_year_amount`), sort order, visible on the
pricing page, archived, the features, and how its card looks on the pricing page: **`tone`**
(`bold`, the plan the page points at, raised and marked "Recommended" on the pricing page, where
each tone has its own colours ([website](./website.md#4-the-home-page)), and drawn in ink in the
admin's plan tiles, where `plain`, `soft` and `dark` are the same grey card; the plan
preview frame tells all four apart by colour) and an optional **`badge`** on the card's corner (up to 24
characters, such as "Recommended"). A tone the code no longer knows reads as plain. **The default plan** (`is_default`, one at most) is
the one every new account gets and every ended subscription falls back to; it cannot be
hidden, archived or deleted. **A plan with subscribers can only be archived**: off the pricing
page and out of reach for new subscriptions, kept by those who have it. Only a plan nobody has
can be deleted (409 `plan_has_subscribers` otherwise).

The four plans: Free, Pro and Champion as the owner set them on 2026-11-24
([0013_plan_prices.sql](../migrations/0013_plan_prices.sql); seeded before by 0003, 0004, 0005
and 0006), and Rookie between Free and Pro, added on 2026-12-05 at the owner's ask for a plan
of four or five dollars ([0014_rookie_plan.sql](../migrations/0014_rookie_plan.sql)), in dollars:

| Plan | Card | By the month | By the year | Games | A day | Longest | Looks | Powers | Sounds | Narrator | Follow | Pick who wins | Own words | Library | Watermark |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Free** (default) | plain | $0 | | Ball Race | 1 | 30 s | paper | no | music, silent | no | no | no | no | 5 | yes |
| **Rookie** | soft | $5 | $48 ($4 a month, 20% off) | Ball Race, Arena Clash | 2 | 45 s | paper, night | no | music, silent | no | no | no | no | 30 | no |
| **Pro** | bold | $9 | $84 ($7 a month, 22% off) | Ball Race, Arena Clash, Goal Rush | 5 | 60 s | all three | yes | music, silent | no | no | no | no | 100 | no |
| **Champion** | dark, "Everything" | $19 | $180 ($15 a month, 21% off) | every game, and each new one the day it comes out (`allGames`) | no limit | 90 s | all three | yes | all three | yes | yes | yes | yes | no limit | no |

The yearly prices are whole dollars a month (the owner's ask: $90 a year read as $7.50). The
pricing page shows them by the year first, with a switch to the month (§ in
[website](./website.md#4-the-home-page)). Free tries the format; Rookie is the first payment, for
those who will not pay $9: clean videos (no watermark) of Ball Race and Arena Clash, the
channel's best game; Pro makes the three games, with powers, the cards look, five a day and a
minute; Champion makes everything, and gets every new game first: a new game is on Champion the
day it ships, and on Rookie or Pro when the owner adds it to their `games`. Rookie is fenced so it
does not take Pro's buyers: Goal Rush, powers, the cards look, more videos and longer ones are
Pro's. Its card's line says so, and Pro's line ("All three games, five videos a day.") says what
Pro adds, the watermark no longer being its alone.

## 7. Subscriptions

One row per account (`subscriptions`, made at sign-up on the default plan): plan, `status`,
`source` (`manual`, or `paddle`), an optional `ends_at`, the provider's customer and subscription
ids (NULL until there is one), who changed it last and when. That is **the plan side**, what the
account may do, which a superadmin edits by hand. **The provider side** (`provider_status`,
`provider_change`, `provider_change_at`, `provider_price_id`, `provider_interval`,
`provider_amount`, `provider_currency`, `provider_next_billed_at`, `provider_event_at`; migration
0024) is Paddle's own word on its subscription, written by Paddle's webhook alone, and is what
every check that guards money reads (§11): a hand edit never hides what Paddle charges. Beside them,
`checkout_txn`, `checkout_price_id` and `checkout_at` (migration 0025) hold the account's one open checkout (§11).

**What an account may do is worked out on every request** from that row and the clock
(`entitlements` in [worker/plans.ts](../worker/plans.ts), two reads in one round trip). There
is **no cron** (the account's five cron triggers are all Hoops'; the one thing that runs on its own,
automatic publishing, wakes with a Durable Object's alarm), so nothing has to run for an
end date to take effect:

| Status | `ends_at` | In force |
| --- | --- | --- |
| `active` | none | always |
| `active` | a time | until then, then the default plan |
| `canceled` | a time | until then (canceled at the end of the period), then the default plan |
| `canceled` | none | never: the default plan at once |

`IN_FORCE` in [worker/plans.ts](../worker/plans.ts) is that table as SQL, used by the account's
plan, the overview's "in force now" and the users list. **A superadmin has every feature
whatever the row says**: the owner's account always has everything, unless it chooses to preview
a plan ([§9](#previewing-a-plan)), which changes no row. So in the admin area it is on no plan:
its Plan reads "Everything", it is active unless suspended, no plan's count or filter includes it
(`ACCOUNTS` in [worker/admin.ts](../worker/admin.ts), `SUBSCRIBERS` in
[worker/plans.ts](../worker/plans.ts)), its page has no subscription form, and the pricing page
marks no card as its own (a previewed plan's, during a preview). Its row still names a plan (the default, from sign-up), and the
foreign key keeps a plan a row names, so deleting that plan moves the row to the default plan
in the same batch, with its log line.

The admin sets a subscription by hand on a user's page: the plan (archived plans only for
whoever has one already), the end date (a day; it ends at that day's last moment, UTC), the
status (Cancel / Make it active again). Each save is `PUT /api/admin/users/:id/subscription`
and is logged.

## 8. The change log

`change_log` is **append-only**: no route updates or deletes a line. Each line is when, who
(`actor_id`: a superadmin, the account itself, or NULL for the server), what (`subject`
`subscription`, `plan` or `account`, and `action`), whose (`user_id`, `plan_id`) and the state
before and after as JSON. Every change is written **in the same batch** as the change itself,
so neither lands without the other:

| Subject | Actions |
| --- | --- |
| subscription | `created` (sign-up), `changed` (the admin) |
| plan | `created`, `edited`, `archived`, `restored`, `deleted`, `reordered` |
| account | `suspended`, `unsuspended`, `deleted by a superadmin`, `deleted by its owner`, `superadmin created`, `promoted to superadmin` |

Ids have no `REFERENCES`, and `users` and `plans` use AUTOINCREMENT, so a line outlives the
account or plan it names and an id never comes back as someone else. **No address is copied
into the log**: a deleted account leaves only its number ("account 12 (deleted)").

## 9. The admin area

`/admin`, superadmins only (section 5). The design system as a console
([src/console.css](../src/console.css), its tokens from style.css): a side nav on the night
(#0d0b26, white words, the focus ring yellow) with the six pages, then the studio, the Videos page
(the superadmin's own library) and the theme (a bar across the top on a narrow screen), the page on a whisper of the race's violet, each figure under a
bar in one of the games' colours,
tiles with a hairline edge and 18 px corners, ink for the action that matters, numbers on their
own set wide and heavy, tabular figures only in table columns. The account page uses the same
sheet, with a bar of its own instead of the side nav. **A note that comes and goes** (each page's
`flash()`, `#toast` in style.css) is on the night in either theme, with a round mark for its kind
(`data-kind`: `ok` green, `error` red, `info` violet) and a bold title when it has one.

**The admin is a home-screen app of its own**: [admin.html](../admin.html) names
[public/admin.webmanifest](../public/admin.webmanifest) ("BounceReel admin", "BR admin" under the
icon, opening on `/admin`), apart from the site's ([website §2](./website.md#2-the-shared-parts)).
Added from a fresh load of any admin page (Share → Add to Home Screen on an iPhone, Install app
in Chrome on Android), it opens without the browser's bars, on the sign-in first if that app has
no session yet; the narrow-screen layout is the one it shows. The manifest is public and outside
`/admin` (a browser fetches it without cookies); the pages themselves stay the superadmin's.

**The account page** opens on **its plan** (`#plan-card`, `renderPlan` in
[src/account.ts](../src/account.ts)): the plan's name large on its card tone's colour (Free on the
race's tint; Rookie the arena's deep blue, Pro the race's deep violet, Champion the night, the way
forward yellow on them), a word on its standing (Active, Free, Ends <date>, Pauses <date>,
Payment due), what Paddle charges ("Paid through Paddle: $5 a month, next payment on 9 January
2027", §11), Manage billing, Keep my plan (a cancellation taken back), Billing history (Paddle's
portal once a subscription is over) or Upgrade to <next plan>, the day's videos and the library as
bars, what it includes, and what the next plan up adds (from `GET /api/plans`, loaded beside the
account). Then the profile, the password, signing out and deleting.

- **Overview**: accounts, new in the last 7 and 30 days, made with Google, suspended; each plan's accounts in
  force as a bar against every account, then the superadmins' (on no plan, every feature), so the
  bars add up to the total; videos saved; the latest changes and the newest
  accounts (each with how it signed up). Three aggregate queries, then a page of the log and of the users.
- **Users** (`/admin/users`): search by address, filter by plan, status (`active`,
  `canceled`, `expired` for a passed end date, `suspended`) and how the account signed up
  (`via`: with email, with Google, in the terminal; a column shows it, Google's G in its colours,
  a letter for email, a prompt for the terminal), sort by address, plan, end date,
  joined, last sign-in or videos, 50 a page. **Filtering, sorting, counting and paging are all
  SQL** (`selectUsers` in [worker/admin.ts](../worker/admin.ts)): a request has 10 ms of CPU. The
  address bar keeps the filters, so a view can be shared and reloaded.
- **One user** (`/admin/user?id=`): details (among them **Signed up**: with an email address and a
  password, with Google, or in the terminal, from `users.signup_via`, migrations/0028, written by the
  way that made the account; and **Signs in with**: Google, its password, both, or nothing yet, from
  `google_sub` and the password, since an account can be tied to Google or given a password later),
  the subscription with its form (a superadmin's
  page says it has everything instead, section 7), Suspend /
  Unsuspend, Send a password reset (the mail only; the link is never shown), Delete (the
  address typed out, `confirm` on the server), the history from the log, the videos read-only.
- **Log** (`/admin/log`): every line, newest first, 50 a page, by day ("Today", "Yesterday", then the date), **a
  sentence a line** (`describe` in [src/admin/main.ts](../src/admin/main.ts): "Ana Admin edited
  the Pro plan", "x subscribed to Rookie through Paddle"), **people by name** (first and last, else
  the address, linked to their page, the address on hover; a deleted account "account 12
  (deleted)") and at the left **the picture** of who made the change, else of whom it is about,
  with the kind's icon on its corner in its colour (a payment green, a subscription violet, an
  account blue, a plan yellow, a failed payment amber, a deletion or suspension red; the icon
  alone for the server, a plan's order or a deleted account). **What changed as chips, field by
  field**: a subscription's plan, status, end and billing ("Plan Free → Rookie", "Billing by hand
  → Paddle"); a plan's name, price in words ("$9 a month or $84 a year → $10 a month…"), line,
  place on the pricing page, card, badge, each Paddle price (its id's tail) and each feature in the
  editor's words ("Videos a day 5 → 6", "Narrator off → on"); a new order by the plans' names. Then
  when and by whom (Paddle, the terminal, the server). `GET /api/admin/log` gives each person's
  names and picture (`LogPerson`). The overview's latest changes and a user's history are the same
  lines.
- **Plans** (`/admin/plans`): each plan as the pricing page draws it (its card's tone and
  badge, the price, the line, what it includes), with its tags (Default, Hidden, Archived), its
  subscriptions, and Edit, Preview (the eye: the studio as an account on the plan sees it, below),
  earlier and later on the pricing page, Archive / Restore, Delete when
  nobody has it; New plan. **Edit and New plan open a drawer**: the plan as the pricing page
  will show it, redrawn on every change (beside the fields on a wide screen, after them on a
  narrow one), then the fields in four groups: the plan (name, description, its card, its
  badge, on the pricing page), the price, the limits (videos a day, longest video, videos
  kept) and what it includes (sounds, looks, the narrator, powers, the watermark, the follow
  button, every game). A save the server refuses keeps the drawer open with its reason.
- **Emails** (`/admin/emails`): the notices the Worker mails every superadmin by itself, a row
  each with a switch, for all superadmins at once (below).
- **Publishing** (`/admin/publishing`): what goes out when, and automatic publishing. Its switch,
  the clips a day and their times, the plan they make of the recordings on the server, every
  recording with when its days end, and how many days a recording stays (below).

### The Emails page

**What reaches the superadmins' inboxes when something happens** ([worker/mail/notices.ts](../worker/mail/notices.ts),
`notify`): seven notices, each on or off for every superadmin at once (`mail_settings`,
migration 0017; `MAIL_KINDS` in shared/api.ts). **Every notice starts off but one**: the owner
turns on the ones he wants; Billing problem is on until he turns it off (`MAIL_ON_BY_DEFAULT`),
since it asks for a payment to be refunded.

| Notice | When |
| --- | --- |
| New member | an account is made, with an email address or with Google (routes/auth.ts `signup`, `googleCallback`): how, and the plan it starts on |
| New subscription | a Paddle subscription lands on an account for the first time and is in force: the plan, by the month or the year, and its price (Paddle's `unit_price` and `billing_cycle`) |
| Plan changed | the same subscription moves to another plan, or the same plan to the other period: from which to which, and what it now bills |
| Subscription cancelled | a paying subscription is cancelled, at the period's end or at once: the plan, and the day it ends |
| Refund or chargeback | Paddle approves an adjustment that pays money back (a full or partial refund, a chargeback) or a chargeback's reversal: the kind, how much, the plan, whether it ended the plan |
| Billing problem | something to put right in Paddle (routes/billing.ts): a second subscription the site canceled, one paid for a deleted account (both to refund), one no account can be found for, one billing a price no plan has, a checkout refused because a price at Paddle is not the site's. In magenta; on until turned off |
| Not published | automatic publishing could not post a recording at its turn (worker/publisher.ts): the recording, the platform, why. In orange, with the Publishing page as its link; no account |

**No notice names anyone** (the owner's choice): what happened, the plan, the account's number,
and **Open the account in admin** (`/admin/user?id=`). Each goes to every superadmin that can sign
in (`superadminAddresses`), through Resend, after the answer (`ctx.waitUntil`), so neither a
sign-up nor Paddle's webhook waits on it; a mail that fails is logged, never thrown; `ref` keys it
at Resend (the kind and the account or Paddle's event id, one per address), so a retried request
does not send it twice. Paddle's created and activated for one subscription send one notice: the
second finds the subscription already on the account. A notice nobody has turned on is off;
its switch is read just before it would go out ([worker/admin.ts](../worker/admin.ts)
`mailEnabled`), so a switch turned a moment ago counts.

**The mail has every mail's look** (§3, "Mail"; `noticeMail` in
[worker/mail/templates.ts](../worker/mail/templates.ts)), under "BounceReel Admin": the line along
the card's top in the kind's colour (a new member violet, a new subscription the question yellow,
a plan changed sky, a cancellation the night, a refund red, a billing problem magenta), the kind on a tint of it and when
(UTC), a heading ("Someone bought Pro", "Rookie → Pro"), a line, the facts in a table, the button,
and where to choose which notices arrive.

**The page**: a row per notice, its swatch in the colour of its mail's line, what it says, who
turned it last ("Turned on by …, 6 Dec 2026", "Off until you turn it on", or "On until you turn it off"), **Send me a test** (that
notice as it would arrive, about the asking superadmin's own account and the site's real plans, to
them alone, whether it is on or not; "Test:" in its subject and a note in it) and its switch. Without
`RESEND_API_KEY` it says that nothing goes out (a test goes to the Worker's log).

### The Publishing page

**What goes out when, on the owner's clock** (Europe/Belgrade, whatever the viewer's), for the
recordings a superadmin's takes leave on the server ([video-library §7](./video-library.md#7-publishing-to-instagram-youtube-and-tiktok)).
Settings in `site_settings` (migrations 0020, 0021): the schedule (`schedule`), the days
(`clip_days`), automatic publishing's switch (`auto_publish`) and TikTok for every clip
(`tiktok_every`). The rules of the schedule and the plan are in [shared/schedule.ts](../shared/schedule.ts),
shared by the page and the Worker, so the publisher posts the very plan the page shows. **A
recording leaves the server as soon as it is posted on Instagram, YouTube and TikTok**; the days are
only the safety for a take never posted everywhere.

**The page is the channel's control room, in the site's theme like every admin page** (white in the
light theme, on the console's ground; the night in the dark one), its colour in planes: the control
strip a violet plane with white tiles in it, the plan's columns in each clip of the day's colour, the
server's bar violet over its rows. Its colours are variables on `body[data-view='publishing']` in
console.css, set again under `:root[data-theme='dark']` (so `color-mix` takes them in either theme). Three parts, in the order the owner reads them: what goes out when,
what is on the server, what has been done. **Any recording on it opens the Videos page's own
drawer** (where it went up, its details, its texts, Publish, Delete): a plan turn, a row on the
server, a run's title. The Videos page's script is loaded here too, hosted (src/dashboard.ts,
`data-video-drawer="hosted"`, the dialogs from src/site/partials/video-dialogs.html), and opens it
on an `open-video` event; once it closes the page loads again what it may have changed.

- **The plan's head**, a lit strip: outside production (`APP_ENVIRONMENT`, `development` locally) an
  amber line first, **Development environment** (or **Test environment**), saying nothing is sent
  from there, switched on or not ([video-library §7](./video-library.md#7-publishing-to-instagram-youtube-and-tiktok));
  automatic publishing's **one switch**, large (turning it on asks
  first; `PUT /api/admin/publishing/auto`), with whether it is on and when the publisher wakes ("On.
  It wakes today at 20:42", in red when it is on without an alarm); **Publish the next one now**
  (asked first; `POST /api/admin/publishing/now`, 409 `nothing_waiting`); a glance at the **next**
  post (its time and how long until it; it opens the clip) and at how far the plan is **planned**
  (how many clips, through which day, in yellow with "Record more" when that is under a day and a
  half away); and **Each turn posts to**, a tile a platform with its colour down its edge:
  Instagram (Reels) and YouTube (Shorts) say **Always**; **TikTok says By hand**, greyed: it takes
  no part in automatic publishing until TikTok approves the app (`TIKTOK_AUTO` in
  [shared/schedule.ts](../shared/schedule.ts)), and has no switch of its own: **automatic publishing
  has one switch**, and once TikTok takes part the owner wants it under that one, not apart.
- **The plan**, a panel, **its schedule edited in place**: a row a day, from today to the last day
  with a clip (three at least), **a column a clip of the day**, its head in its colour (yellow, sky,
  violet, coral, green, red) holding its window as two time fields, and × to take it out of every
  day (while more than one is left); **Add a clip** adds a column, an hour long two hours after the
  last ends, or the suggested times for one more when the evening is full (`SCHEDULE_PRESETS`;
  for three, the default: 00:00–01:00 for America's evening, 12:30–13:30 for Europe's midday,
  18:30–19:30 for Europe's evening and New York's lunch, about six hours apart, taken from 2026's
  studies of when Shorts and Reels do best, to reach Europe and America at once). Each
  change is saved as it is made (`PUT /api/admin/publishing/schedule`, half a second after the last;
  "Saving…", "Saved", or what is wrong in red, which the plan does not follow). Under each window, the same hours
  in New York and Los Angeles. Each turn: its minute, the clip's first frame, title, and until when
  its file is on the server (no platforms:
  every turn goes where Each turn posts to says); a turn
  already past today, or with no clip, says so. The next turn to go is lit in its colour, "Up next, in 7 minutes". The page moves with the clock: each
  minute, turns gone by and the countdowns follow. **Which clip goes when**: the asking superadmin's
  recordings on the server within their days, with their texts, not skipped, not set aside by a
  failure and not under way, in their order into the next turns (`waitingClips`, `assignClips`).
  **The order is the recording order until the owner changes it**: a handle on each clip waiting to
  go, in a plan cell's corner and at a list row's left, drags it onto another clip of the same part,
  whose place it takes (the ones between move one along; the clip it would go to is ringed in
  violet, the page scrolls on near its edges), or moves it one place with the arrow keys. It is saved
  at once (`PUT /api/admin/publishing/order`, the page redrawn before the answer, "The new order is
  saved"), and the publisher takes them in it; a new take joins the end. **Back to recording order**,
  beside the plan's heading while an order is set, clears it. Under it, one whose days end before its
  turn, and those waiting for their texts.
- **On the server**, under a line saying what it is (every recording saved waits here until it is
  on all three, then its file goes and the video stays in the library): **one bar in three parts,
  each with its name, its control and a line on what it does**, ruled apart rather than boxed (one
  under another below 1100 px). **Space used**: what the bucket holds, every file
  counted (files.ts `countClips`, a list of `clips/`; "1.4 GB of the 10.0 GB free", past 10 GB R2
  bills $0.015 a GB-month and does not stop), and how many recordings. **Delete
  unposted clips after** N days (1 to 30, `CLIP_DAYS_DEFAULT` 30, saved on change: `PUT
  /api/admin/publishing`, which deletes nothing: a file past the new days stays until a sweep).
  **Clips past their days**: how many wait to be deleted (in the warning's colour) or none, and
  **Clean up now** (`POST /api/admin/publishing/sweep`: reads the time again, deletes every file past
  its days, says what it freed). Then **every recording of the asking superadmin whose file is in the bucket**, **in the order
  they go out**: those with a turn by its time (so the list reads as the plan does, and its handles
  move them the same way), then those waiting that run out before their turn, then the rest, the
  first to run out first: its first frame, title, game and where it is posted, its status (its turn, Needs its
  texts, Runs out before its turn, Waits for TikTok, Skipped, Failed, Past its days) with **the one
  thing to do about it beside it**: **Skip** on one on its way (off automatic publishing, it waits for
  a post by hand), **Put back** on a skipped one, **Try again** on a failed one with why it failed
  (all `PUT /api/admin/videos/:id/auto`); until when it stays (in how long, in the warning's colour
  on its last day), its size, its **download** mark (the file saved from the server under the name
  Record gave it, `GET /api/admin/videos/:id/clip/file`) and **Delete** (after the site's question,
  `DELETE /api/admin/videos/:id/clip`: its file and first frame go now, the video stays in the library).
  **Download**, over the list, asks which of the recordings within their days to save and saves those
  checked one after another ([video-library §7](./video-library.md#7-publishing-to-instagram-youtube-and-tiktok), Back down).
- **Last runs**, last on the page: a line a turn (or a start by hand), its time and day, the
  recording, and each platform as a mark, ✓ published (the mark links to the post), ✕ failed (why
  under it), … under way; a turn with nothing ready, or missed, says so. Four lines, the rest under
  "earlier runs". While a publish is under way the page asks again every ten seconds. Posts made by
  hand on the Videos page show in the plan and the list (the clip leaves them), not here.

**A sweep brings the rows in line with the bucket** (videos.ts `forgetMissingClips`): a video whose
MP4 is no longer there forgets it (`clip_at`, `clip_bytes` NULL), so days raised later never show a
file that is gone as on the server, nor offer it to Publish. Clean up now does it for every account with a
file or a row (`selectClipAccounts`), a take for its own.

### Previewing a plan

A superadmin can look at the studio and the site as an account on any plan sees them, to check
what the plan includes and how it reads (`PUT /api/admin/preview { planId }`). **The way in is on
every page behind the sign-in**: a slate tab on the window's top edge, "Preview", opens a menu of
the plans, each with its colour and a line on what it makes (`summary` in
[src/ui/preview.ts](../src/ui/preview.ts)), under the superadmin's own account; on the admin's
Plans page each tile has an eye as well. Any plan can be previewed, a hidden or an archived one
too, so a plan can be looked at before it is shown.

While a preview lasts:

- **A frame round the window** in the colour of the plan's card tone ([src/ui/preview.css](../src/ui/preview.css)):
  green for plain (Free), sky blue for soft (Rookie), the site's violet for bold (Pro), orange for dark (Champion). Its tab,
  "Previewing Pro", switches to another plan or exits. On a phone, and on the public site, whose
  header's links run across the top, the tab hangs from the bottom edge instead (on a phone its
  buttons 44 px tall, clear of the home bar). Every page has
  them, the public ones too; the heads draw the frame from the cookie before first paint, so no
  page shows without it first.
- **The server gives the plan's features**, everywhere a plan is checked (`entitlements` in
  [worker/plans.ts](../worker/plans.ts)): `GET /api/account`, Record's day (`day_used`), a save
  (`not_in_plan`, `library_full`). The counts are the superadmin's own, today's videos and the
  library as they stand, against the plan's limits: a library of 40 videos is full on Free.
- **The pages show what an account on it sees** (`superadminView`): the studio's plan card, its
  locks and the watermark; Goal Rush's drawn kits, not the real crests and photos; no Copy what it
  is about and no texts for posting; the account page names the plan; the pricing page marks its
  card "Your plan". The links to the admin area stay: they are the way back.
- **The studio keeps its config apart** (`bouncereel:config:v1:<id>:preview`), so the plan's
  limits (a shorter video, one look, no narrator) never change the superadmin's own. Each preview
  starts from the superadmin's own config, fitted to the plan (`fitPlan`).
- **A recording is a real one**: it goes into the superadmin's library like any other.

A choice in the menu recolours the frame at once, then the page loads again as the server now
answers it: the studio reads its plan once, as it starts. Nothing is logged, since no subscription
changes. A preview ends with Exit, at any sign-in or sign-out, when the browser closes, or when its
plan is deleted (the pages then drop the frame and the cookie).

## 10. The API

Shapes in [shared/api.ts](../shared/api.ts); errors are `{ "error": { "code", "message" } }`.
A body read as text (every JSON body, and Paddle's events) is 256 KB at most, refused with 413
`body_too_large` before it is parsed ([worker/lib/http.ts](../worker/lib/http.ts) `readText`): the
largest real one, a video's save, is about 70 KB. A profile picture has its own 200 KB.
The video routes (signed in, each account its own) are in
[video-library](./video-library.md#3-the-api).

| Method | Route | Access | Does |
| --- | --- | --- | --- |
| POST | `/api/auth/signup` | public | `{ firstName, lastName?, email, password }` → the account, signed in; 400 `invalid_firstName` without a first name; 409 `email_taken`; 403 `signups_closed` while sign-ups are closed (§1) |
| POST | `/api/auth/login` | public | `{ email, password }` → the account, signed in; 401 `invalid_credentials`, 403 `account_suspended` |
| POST | `/api/auth/logout` | public | ends this browser's session |
| POST | `/api/auth/forgot` | public | `{ email }` → `{ ok }` whatever the address; 503 `mail_unavailable` in production without a mail key |
| GET | `/api/auth/reset?token=` | public | who a password link is for: `{ email, purpose, existing }` |
| POST | `/api/auth/reset` | public | `{ token, password }` → the account, signed in |
| POST | `/api/auth/verify` | public | `{ token }` → `{ email }` confirmed |
| GET | `/api/auth/google` | public | `?next=`: to Google's sign-in, with the flow's cookie; 404 while `GOOGLE_LOGIN` is off |
| GET | `/api/auth/google/callback` | public | Google's return: signs in and redirects to `next` or `/app`, or to `/login?google=<what>`; 404 while off |
| GET | `/api/plans` | public | the visible plans that are not archived, and `billing` |
| POST | `/api/billing/webhook` | public, any origin | Paddle's events, signed (section 11); 501 while billing is off |
| GET | `/api/account` | signed in | the account, its plan in force, subscription, features, library count and limit, the day (`day`: used, limit, `endsAt`), `billing`, and `preview` (the plan a superadmin previews, or null; then `plan`, `features`, `library` and `day` are that plan's) |
| POST | `/api/account/day` | signed in | takes one of today's videos as a recording starts → `{ day }`; 403 `day_used` |
| DELETE | `/api/account` | signed in | `{ password }`, or `{ confirm: address }` for an account with no password: the account, everything it made and its picture, its open checkout closed at Paddle; 409 `last_superadmin`, `subscription_renews`, `payment_pending` |
| POST | `/api/account/password` | signed in | `{ current, password }`; 403 `wrong_password` |
| POST | `/api/account/verify` | signed in | the confirmation mail again |
| POST | `/api/account/logout-everywhere` | signed in | ends every session of the account |
| PUT | `/api/account/profile` | signed in | `{ firstName, lastName }`, 60 characters each, empty for none |
| PUT | `/api/account/avatar` | signed in | the picture's bytes (WebP, JPEG or PNG, 200 KB at most) → `{ avatarUrl }`; 413 `avatar_too_large`, 415 `invalid_avatar` |
| DELETE | `/api/account/avatar` | signed in | removes the picture → `{ avatarUrl: null }` |
| GET | `/api/avatars/:account/:name` | signed in | a picture, to its account or a superadmin; else 404 |
| POST | `/api/billing/checkout` `{ planId, period }`, `/api/billing/portal` | signed in | `{ url }` of Paddle's checkout or portal (section 11); the account's open checkout again for the same plan; 409 `subscription_exists`, `subscription_ending`, `payment_pending` (paid, not yet confirmed), `checkout_opening` (another request is making one), `price_mismatch` (the price at Paddle is not the plan's); 501 `billing_not_configured` while billing is off |
| GET | `/api/billing/checkout/:txn` | signed in | whether the account's own checkout is still open → `{ state: 'open' \| 'paid' \| 'closed' }` (`CheckoutState`); another's reads `open` |
| POST | `/api/billing/checkout/paid` | signed in | `{ txn }`: the account's browser saw its checkout paid → `{ ok }` (the payment dock's "going through"; nothing is refused on it) |
| POST | `/api/billing/checkout/cancel` | signed in | the account's open checkout closed at Paddle and forgotten → `{ ok }`; 409 `payment_pending` if it was paid that moment |
| POST | `/api/billing/switch/preview`, `/api/billing/switch` `{ planId, period }` | signed in | another plan, or the same by the other period, for a subscription Paddle charges: its price (`SwitchPreview`, with `restarts` when the period changes), then the move (`{ planId }`); 409 `no_subscription`, `subscription_ending`, `same_plan` (the price it already bills), or `billing_refused` with Paddle's reason (section 11) |
| POST | `/api/billing/keep` | signed in | a cancellation or pause set for the period's end taken back (Keep my plan) → `{ ok }`; 409 `nothing_to_keep`, `billing_refused` |
| GET | `/api/admin/overview` | superadmin | the overview's numbers |
| GET | `/api/admin/users?q=&plan=&status=&sort=&dir=&page=` | superadmin | one page of accounts and the total |
| GET | `/api/admin/users/:id` | superadmin | the account, subscription, history, videos |
| PUT | `/api/admin/users/:id/subscription` | superadmin | `{ planId?, endsAt?, status? }`; 409 `plan_archived`; a change the account would notice is a notice to it (§12) |
| PUT | `/api/admin/users/:id/extras` | superadmin | `{ library, perDay }`: what the account gets beyond its plan, whole numbers from 0 to `EXTRA_MAX`, with its change_log line; more than before is a notice to it (§12) |
| POST | `/api/admin/users/:id/threads` | superadmin | `{ subject, body }`: Support starts a conversation → `{ threadId }`; the account hears it at once |
| GET | `/api/admin/threads` | superadmin | every conversation, latest first, with whom and its last line → `{ threads, unread }` |
| GET | `/api/admin/threads/:id` | superadmin | one conversation, read by Support with it → `{ thread }` |
| POST | `/api/admin/threads/:id/messages` | superadmin | `{ body }`: Support writes; 409 `thread_closed` |
| POST | `/api/admin/threads/:id/close`, `…/reopen` | superadmin | no answer while closed → 204 |
| GET | `/api/inbox` | signed in | the account's latest notices (60) and how many are unread → `{ notices, unread }` |
| GET | `/api/inbox/live` | signed in | the page's live connection: a WebSocket to the account's own `Inbox` (its Origin must be the site's); 426 without an upgrade |
| POST | `/api/inbox/read` | signed in | `{ ids? }`: those notices read, or every one → `{ unread }` |
| GET | `/api/inbox/threads/:id` | signed in | a conversation Support started with the account, its notices read with it → `{ thread }`; another account's is a 404 |
| POST | `/api/inbox/threads/:id/messages` | signed in | `{ body }`: the account answers, 4,000 characters at most; 409 `thread_closed` |
| POST | `/api/admin/users/:id/suspend`, `/unsuspend` | superadmin | 409 `cannot_change_self`, `last_superadmin` |
| POST | `/api/admin/users/:id/reset` | superadmin | mails a password link → `{ mail: 'sent' \| 'failed' \| 'off' }` |
| DELETE | `/api/admin/users/:id` | superadmin | `{ confirm: <the address> }` |
| GET, POST | `/api/admin/plans` | superadmin | every plan with its subscriber count; a new plan; 400 `invalid_paddle` when its Paddle prices are not the site's (§11) |
| PUT, DELETE | `/api/admin/plans/:id` | superadmin | edit (400 `invalid_paddle` as above, 502 `billing_unavailable` while Paddle does not answer to check them); delete (409 `plan_has_subscribers`, `default_plan`) |
| POST | `/api/admin/plans/:id/archive`, `/restore` | superadmin | 409 `default_plan` |
| POST | `/api/admin/plans/order` | superadmin | `{ ids }`, every plan once |
| GET | `/api/admin/log?page=` | superadmin | the change log, newest first |
| PUT | `/api/admin/videos/:id/texts` | superadmin | texts for posting one of the superadmin's own videos ([video-library §6](./video-library.md#6-the-videos-page)); 400 `invalid_texts` |
| PUT | `/api/admin/preview` | superadmin | `{ planId }`: previews that plan in this browser (the preview cookie, [§9](#previewing-a-plan)) → `{ preview }`; 400 `invalid_plan` |
| DELETE | `/api/admin/preview` | superadmin | ends the preview → `{ preview: null }` |
| GET | `/api/admin/mails` | superadmin | every notice to the superadmins, on or off, and whether mail goes out → `{ mails, resend }` (§9, The Emails page) |
| PUT | `/api/admin/mails/:kind` | superadmin | `{ enabled }`: that notice on or off for every superadmin → `{ mails, resend }`; 404 for a kind there is not |
| POST | `/api/admin/mails/:kind/test` | superadmin | that notice as it would arrive, to the asking superadmin alone → `{ mail: 'sent' \| 'failed' \| 'off' }` |
| GET | `/api/admin/publishing` | superadmin | the settings, the asking superadmin's recordings on the server and what the bucket holds → `{ clipDays, clipDaysChange, schedule: { windows }, scheduleChange, clips, held: { clips, bytes }, expired: { clips, bytes } }` (§9, The Publishing page) |
| PUT | `/api/admin/publishing` | superadmin | `{ clipDays }`, a whole number from 1 to 30 → the same; deletes nothing; 400 `invalid_clipDays` |
| POST | `/api/newsletter` | public | `{ email, website }`: the footer's form (§13) → `{ status: 'subscribed' \| 'pending' }`; ten an hour per network (429); `website` filled is a script, answered alike and kept nowhere |
| POST | `/api/newsletter/unsubscribe` | public | `{ token }` or `?token=` (one-click, RFC 8058) → 204; 404 `link_invalid` |
| POST | `/api/newsletter/confirm` | public | `{ token }`: the confirmation mail's link → 204; 404 `link_invalid` |
| PUT | `/api/account/news` | signed in | `{ on }`: the account's address on the list (waiting while unconfirmed) or off it → `{ news }` |
| GET | `/api/admin/subscribers` | superadmin | `?q=&status=&page=` → `SubscribersResponse` (a page, counts, how many Resend lacks, the settings) |
| PUT | `/api/admin/newsletter` | superadmin | `{ confirm?, segmentId? }`: the footer's confirmation switch, the Resend segment → the page; 400 `invalid_confirm`, `invalid_segmentId` |
| POST | `/api/admin/subscribers/sync` | superadmin | unsubscribes read back from Resend, then up to 35 addresses sent → `SyncResponse`; 409 `mail_off`, `no_segment`; 502 `resend_refused` |
| DELETE | `/api/admin/subscribers/:id` | superadmin | the address off the list and out of Resend, no record kept → 204; 404 `subscriber_not_found` |
| GET | `/api/admin/subscribers/export` | superadmin | the whole list as CSV, with each row's proof |
| DELETE | `/api/admin/videos/:id/clip` | superadmin | the video's file and first frame off the server now (the Publishing page's Delete); the video stays → 204; 404 `video_not_found` |
| GET, HEAD | `/api/admin/videos/:id/clip/file` | superadmin | the asking superadmin's own video's file as a download under its file name, while its days last; 409 `no_clip` once it is gone, 404 `video_not_found` for another's |
| PUT | `/api/admin/publishing/order` | superadmin | `{ ids }`: the order automatic publishing takes the asking superadmin's recordings in, first to go first (places 0, 1, 2… on `queue_rank`; the others keep theirs, those with none go after, oldest take first); `ids: null` clears every place → the page; 400 `invalid_ids` |
| PUT | `/api/admin/publishing/auto` | superadmin | `{ on }`: automatic publishing on or off, for the asking superadmin's recordings; on, it owes the turns from now; the publisher's alarm set or cleared → the page; 400 `invalid_on` |
| POST | `/api/admin/publishing/now` | superadmin | the next recording waiting starts now, out of turn → the page; 409 `nothing_waiting` |
| PUT | `/api/admin/publishing/schedule` | superadmin | `{ windows: [{ from, to }] }`, 1 to 6 windows of "HH:MM" on Belgrade's clock, in order and apart → the same; 400 `invalid_schedule` with the reason |
| POST | `/api/admin/publishing/sweep` | superadmin | Clean up now: deletes every recording past its days from the bucket and forgets them on their rows → the same, `expired` empty, and `swept: { clips, bytes }` |

| Status | Codes |
| --- | --- |
| 400 | `invalid_email`, `invalid_password`, `invalid_<field>`, `invalid_json`, `invalid_body` |
| 401 | `unauthenticated`, `invalid_credentials` |
| 403 | `forbidden`, `cross_origin`, `account_suspended`, `wrong_password`, `not_in_plan`, `day_used`, `library_full` |
| 404 | `not_found`, `link_invalid`, `user_not_found`, `plan_not_found`, `video_not_found`, `post_not_found` |
| 405 | `method_not_allowed` |
| 409 | `email_taken`, `last_superadmin`, `cannot_change_self`, `plan_archived`, `plan_has_subscribers`, `default_plan`, `post_taken`, `subscription_renews`, `subscription_exists`, `subscription_ending`, `payment_pending`, `checkout_opening`, `price_mismatch`, `no_subscription`, `same_plan`, `nothing_to_keep`, `billing_refused` |
| 413 | `body_too_large`, `avatar_too_large` |
| 415 | `unsupported_media_type` |
| 429 | `too_many_attempts` |
| 500 | `not_configured`, `internal_error` |
| 501 | `billing_not_configured` |
| 503 | `mail_unavailable` |

## 11. Payments: Paddle

**Paddle** is the payment provider and the merchant of record: it sells the plans in its own name,
charges the card, collects and pays the tax of every buyer's country, sends the buyer the receipt,
and pays the owner out ([worker/paddle.ts](../worker/paddle.ts),
[worker/routes/billing.ts](../worker/routes/billing.ts)). Stripe does not take sellers from
Serbia; Paddle does.

**Four settings, and billing is off until all four are set** (`paddleReady`, fail closed):

| Setting | Where | What |
| --- | --- | --- |
| `PADDLE_ENVIRONMENT` | wrangler.jsonc `vars` ("live"); `.env` locally ("sandbox") | which Paddle: its test environment (test cards) or the real one |
| `PADDLE_CLIENT_TOKEN` | wrangler.jsonc `vars`; `.env` locally | the client-side token Paddle.js opens the checkout with (Authentication → Client-side tokens): public by design; `test_…` in the sandbox, `live_…` live, and one that does not match `PADDLE_ENVIRONMENT` keeps billing off |
| `PADDLE_API_KEY` | a Worker secret (`npx wrangler secret put`); `.env` locally | a server API key, `pdl_live_apikey_…` or `pdl_sdbx_apikey_…`, with these permissions and no others: Customers read and write, Transactions read and write, Customer portal sessions write, Subscriptions read and write |
| `PADDLE_WEBHOOK_SECRET` | a Worker secret; `.env` locally | the secret of the notification destination pointing at `https://bouncereel.com/api/billing/webhook` (`pdl_ntfset_…`) |

`billing` in `GET /api/plans` and `GET /api/account` is `paddleReady`; while it is false every
upgrade button reads "Upgrades open soon". An API key that plainly belongs to the other
environment (`pdl_sdbx_` live, `pdl_live_` in the sandbox) keeps billing off too.

**Each plan's prices at Paddle** (`pri_…`, by the month and by the year: `plans.paddle_price_month`,
`paddle_price_year`, migration 0015) are entered in the admin area's plan editor (Paddle → Price
id); a plan without the one asked for cannot be bought.

**The catalog at Paddle is the same live and in the sandbox** (the owner, 2026-12-09): one product
per paid plan, each with a monthly price billed every month and a yearly price billed every year,
in US dollars, **the tax included** (tax mode internal: a buyer anywhere pays the price the site
shows, and Paddle takes the VAT or sales tax out of it), no trial, no prices per country:

| Plan | By the month | By the year | Sandbox price ids (month, year) |
| --- | --- | --- | --- |
| Rookie | $5 | $48 | `pri_01m95mmkt5c2j2ea7e0wjzm9ea`, `pri_01m95mrmds28bybves7cg03jwb` |
| Pro | $9 | $84 | `pri_01m95mvb6gcb0r1e97rsnfn874`, `pri_01m95mw5k9tpn0nfw18cjhtj6e` |
| Champion | $19 | $180 | `pri_01m95my8cdnmphkpyjc0hwkw72`, `pri_01m95mz14ac65nfq9sj3hqbrdp` |

The live ids are in the production admin's plan editor only; the local database starts without
any, and the sandbox ones go in through the same editor to try payments locally. A price changed
at Paddle is changed on the plan too (§6), or the checks below refuse it.

**The checkout's settings at Paddle, live** (the owner, 2026-12-13). The site's
`Paddle.Checkout.open` names no payment methods ([src/site/checkout.ts](../src/site/checkout.ts)),
so what a buyer is offered is this list in Paddle's dashboard alone:

- **Payment methods** (Checkout → Checkout settings → Payment methods): cards, **PayPal**,
  **Apple Pay**, **Google Pay** (buyers on Android: creators work from their phones) and
  **Bancontact** are on. iDEAL, Pix, UPI, BLIK, MB WAY, WeChat Pay, Korean local cards, Naver Pay,
  KakaoPay, Samsung Pay and Payco are off: each is tied to one country and mostly to its own
  currency, and the site charges US dollars.
- **Website approval** (Checkout → Website approval): `bouncereel.com` is **Checkout approved**
  and **Apple Pay approved**, so Apple Pay opens on the site itself, not through a popup from a
  paddle.com page. Another domain or subdomain that opens the checkout is approved separately.

**The prices live at Paddle and are checked against the site's twice**:

- **On saving a plan** whose ids or price changed (payments on): Paddle's preview of a transaction
  for a buyer in Germany (`pricesProblem` in paddle.ts; the Transactions permission, reading prices
  would need another) must bill the field's period (the monthly id monthly, the yearly one yearly,
  every one period), the site's amount and currency, **with the tax included** (what a German
  buyer pays is the price, as the pricing page shows it). Anything else is a 400 `invalid_paddle`
  saying what differs ("Paddle bills it every year, not by the month", "Paddle charges $5.00, the
  site shows $9.00", "Paddle adds the tax on top"); Paddle not answering is a 502, the save waits.
- **At every checkout**: the transaction's price must still be the plan's (`priceProblem`), as a
  price can be changed at Paddle later. If not, the transaction is canceled, nothing is charged,
  the buyer gets a 409 `price_mismatch` ("cannot be bought by the month right now"), and the
  superadmins a Billing problem notice (once a day per plan and period).

**The subscription row has two sides** (§7): the plan side (plan, `status`, `ends_at`, `source`),
which says what the account may do and which a superadmin edits by hand, and **the provider side**
(migration 0024), Paddle's own word, written by the webhook alone: `provider_status` (Paddle's
status), `provider_change` and `provider_change_at` (a cancellation or pause set for the period's
end), `provider_price_id`, `provider_interval`, `provider_amount`, `provider_currency` (what it
bills), `provider_next_billed_at`, and `provider_event_at` (the last event applied). Everything that
guards money reads the provider side, never the plan side (`paddleHold` in routes/billing.ts): a
hand edit can change the plan, never hide what Paddle charges. A Paddle subscription is **in
force** while `active`, `trialing` or `past_due` (Paddle's advice: keep access while it retries a
failed payment), set to end or not, and **renews** while in force and not set to end or pause.
A row whose provider side is only migration 0024's reading of a row a superadmin had edited (no
`provider_event_at`) is asked of Paddle (`GET /subscriptions/{id}`) where it matters, until its
next event fills it. `Subscription.paddle` in the API (`PaddleStanding`) carries it to the pages.

- **Checkout** (`POST /api/billing/checkout { planId, period }`, signed in): the plan must be
  visible, not archived, not the default, and have the price id for that period. An account with a
  Paddle subscription in force gets 409 `subscription_exists` (switch plans instead) or, if it is
  set to end, 409 `subscription_ending` (Keep my plan first); one that is paused or over may buy
  anew. **One account has one payable checkout at a time** (`checkout_txn`, `checkout_price_id`,
  `checkout_at`; migration 0025), so it cannot pay twice (two tabs, a double click, an old checkout
  link): the lock is taken in one statement before Paddle is called (`claimCheckout` in plans.ts;
  a second request that moment gets 409 `checkout_opening`), then the account's open checkout is
  asked of Paddle. Not paid, the same plan and period within 30 minutes: **the same transaction
  again**, which Paddle takes payment for once. Not paid, another plan or period, or older: it is
  **canceled at Paddle** first (`closeTransaction`; paid in that very moment, it counts as paid),
  and a new one is made. **Paid**, its subscription in force but not yet confirmed by the webhook:
  409 `payment_pending` ("Your payment went through: your plan switches on in a moment"). The lock
  is cleared when a subscription in force lands (`setProviderSubscription`); it never keeps anyone
  from paying, only from paying twice. A request that dies halfway frees it after 20 seconds.
  The account's Paddle customer is reused, else found by its address, else made; a
  transaction is made for the price with `custom_data.account_id` and `custom_data.account_sig`
  (`accountData` in paddle.ts: an HMAC-SHA256 of the account and that customer under the webhook
  secret), its price is checked (above), and the answer is the site's own `/checkout?_ptxn=txn_…`.
  ⚠️ The signature is what the webhook trusts: Paddle.js opens a checkout with any custom data its
  caller writes (the client-side token is public), so a bare `account_id` could name anyone's
  account. A new webhook secret voids the signature of a checkout opened before it and paid after
  (a Billing problem notice: "a subscription the site cannot place", given by hand in the admin
  area); subscriptions already applied find their account by their id and are not touched.
  The pricing page's "Choose <plan>" posts it (a visitor not signed in signs in first and comes
  back to the plans) and goes there.
- **The checkout page** ([checkout.html](../checkout.html), [src/site/checkout.ts](../src/site/checkout.ts)):
  the payment's own page, under Paddle's overlay. It says where the purchase stands in three steps
  (Plan chosen → Payment → Plan on; on a phone a dot over each word, a third of the row each), a
  mark, the plan ("Pro · monthly · $9 a month") and the way on,
  on a field in the state's colour: the race's deep violet while it opens and is open, the pitch's
  deep green once paid, the night when closed. Signed in, it first asks
  `GET /api/billing/checkout/:txn` whether the account's own checkout is still open (read at
  Paddle; its own by the signature in its custom data, which Paddle copies to every later
  transaction of the subscription): one replaced by a newer checkout says **"This checkout was
  replaced"** with **Continue to the newer checkout**, one canceled "This checkout is closed" with
  the plans, both "Nothing was paid", instead of Paddle's bare "Page Not Found"; one paid in another
  tab follows the plan until it is on ("Payment received", then "Pro is on" with Open the studio).
  Any other, or a reader not signed in (a link in Paddle's mail), opens as before; Paddle.js that
  cannot load says so, with Try again.
  It reads `GET /api/billing/client` (public: the environment and the client-side token), loads
  Paddle.js from Paddle (`cdn.paddle.com/paddle/v2/paddle.js`, not on npm) and opens the
  transaction in Paddle's overlay: Paddle's card form, no card number on the site. Paid
  (Paddle.js's `checkout.completed`), the page tells the Worker at once
  (`POST /api/billing/checkout/paid { txn }`, kept alive through the navigation), so every page's
  payment dock says the payment is going through before Paddle's webhook confirms it, and Paddle
  goes to `/account?paid=1`: the plan section's banner says the payment is in and asks
  `GET /api/account` every two seconds (up to ninety) until the Paddle subscription is in force,
  then welcomes the plan ("You're on Rookie") with a toast; slower than that, it says so. While it
  waits, the plan's buttons wait too, so a second purchase cannot start before the first has
  landed (the account page follows a payment going through by itself too, however it was reached).
  Closed unpaid, back to the plans, where the dock leads back to it. It is also **Paddle's default payment link**
  (`https://bouncereel.com/checkout`, Checkout → Checkout settings), so the links in Paddle's mails
  (`?_ptxn=`) open the same way. **It is the one page without cross-origin isolation**
  (public/_headers detaches the two, vite.config.ts drops them in dev and preview): Paddle's frame
  would not load under COEP, nor its card checks' windows open under COOP. Paddle's hosted
  checkout page is not used: on live accounts Paddle offers it to mobile and desktop apps only.
- **The pricing page** for an account with a Paddle subscription in force: its own card says
  Manage billing; **Switch to yearly** (or monthly) when the switch over the cards shows the other
  period and the plan is sold so; **Keep my plan** when it is set to end. The other paid cards say
  Switch to <plan>, by the period the switch shows. With a checkout left open, its plan's card (that
  period) says **Continue to payment**, back to the same transaction; with a payment going through,
  every way to pay waits ("Payment going through" on its card, "Opens once it is on" on the others,
  a line under the cards), and the cards follow the dock as the plan lands (`billing-changed`).
- **The payment dock** ([src/ui/dock.ts](../src/ui/dock.ts), [src/ui/dock.css](../src/ui/dock.css)):
  a card at the bottom right of every page where an account is signed in (across the bottom on a
  phone), while something about its payment is under way or needs it: a deep field as the site's
  deep bands are, in the state's colour (the race's deep violet for a checkout or a payment under
  way, the pitch's deep green once a plan is on, a deep red for a failed payment, the night for a
  plan set to end), white words, the yellow of the way forward on its main action, the state's
  bright colour on its mark and along its top edge, a faint texture of the race's layers; the same
  in both themes. Each state has the one action that moves it on:

  | State | Says | Action |
  | --- | --- | --- |
  | a checkout open, unpaid, within 30 minutes (`Subscription.checkout`) | "Checkout open: Pro, monthly", "$9 a month, nothing paid yet… choosing another plan closes this one" | Continue to payment, Cancel it (`POST /api/billing/checkout/cancel`: closed at Paddle) |
  | paid, Paddle's word not here yet | "Payment received", "Switching Pro on: a few seconds. Buying or switching plans opens again as soon as it is on" (after two minutes: still confirming, nothing more to pay) | Your account; Write to us |
  | the plan landed | "Pro is on" (nine seconds) | Open the studio, or Reload the studio in it |
  | a payment failed (`past_due`) | "Your last payment did not go through… Update your card to keep Pro; until then it stays on" | Update card (the portal) |
  | set to end or pause | "Pro ends on 9 January 2027", "Everything in it stays until then, and you are not charged again" | Keep my plan, then "Keeping Pro…", "Pro carries on" |

  Hidden (its chevron), it folds to a pill in the same corner with the state in two words ("Checkout
  open", "Ends 9 Jan", "Payment failed"), per state, so a new state shows again; it is never out of
  sight while the state lasts, and with nothing to say there is none. In the studio what only waits
  (open, ending, failed) starts as the pill, clear of the preview; on the account page, whose plan
  card says the rest itself, it keeps to a checkout left open; on the checkout page there is none. It
  follows the account by itself: every three seconds while a payment goes through, at once on a page
  with the live connection when Paddle's word lands (the webhook sends `{ type: 'billing' }`, §12),
  and when a tab comes back to the front. A superadmin's own account and a plan preview have none.
- **Switching plans** (`POST /api/billing/switch/preview`, then `POST /api/billing/switch`, signed
  in; `previewSwitch` and `applySwitch` in paddle.ts): another plan, or **the same plan by the other
  period** (a switch is refused only to the price the subscription already bills, 409 `same_plan`;
  Paddle's portal changes no plan). Paddle's preview gives the price of the move, said in a dialog;
  its Switch moves **the same subscription** to the new price (`PATCH /subscriptions/{id}`, the
  whole items list, `prorated_immediately`, `on_payment_failure: prevent_change`). **The change is
  always at once**: Paddle cannot schedule a price for the next period. Within a period, a bigger
  plan charges what the rest of the period costs more ("$4.00 now, for what is left of this billing
  period") and a smaller one leaves the unused part as credit on the next bills. **Between the month
  and the year Paddle starts a new period that day** (`restarts` in `SwitchPreview`): it charges the
  new period less what is left of the old one ("$75.00 now: a year of Pro from today, less what is
  left of what you paid. Then $84 a year, from 9 December 2027"), or credits the difference.
  Paddle's subscription.updated then moves the account's plan, and the account page
  (`?switched=<plan>&period=<period>`) waits for the plan and the period as after a payment.
  Refused: no Paddle subscription in force (`no_subscription`), one set to end or pause
  (`subscription_ending`: Keep my plan first, so a switch never quietly undoes it), the price it
  already bills; Paddle's own refusals (past due, a declined card, a renewal under 30 minutes away)
  come back as 409 `billing_refused` with its reason.
- **Keep my plan** (`POST /api/billing/keep`, signed in; `keepSubscription` in paddle.ts): a
  cancellation (or a pause) set for the end of the period taken back (`PATCH /subscriptions/{id}`
  `{ scheduled_change: null }`), so the subscription renews again. Paddle's portal cannot do it,
  only its API; without it, an account that cancelled and changed its mind could neither switch nor
  buy until its period ended. On the account page and the pricing page's own card while the plan
  is set to end; the account page then waits for Paddle's word (`?kept=1`). 409 `nothing_to_keep`
  when nothing is set to end.
- **Credit** (`subscriptions.credit_amount`, `credit_currency`, migration 0016): what a smaller
  plan left at Paddle, taken off the customer's next payments. Kept in the row, not asked of Paddle
  on every page load: **the webhook refreshes it after each subscription event**, after its answer
  (Paddle asks for one within five seconds; a switch leaves credit, a renewal spends it;
  `creditBalance` in paddle.ts, `GET /customers/{id}/credit-balances`), and a switch refreshes it at
  once too. Paddle not answering leaves the last amount and a warning. The account page says it
  under the plan ("$2.00 of credit with Paddle: it comes off your next payment", or "your first
  payment if you subscribe again" once the subscription is set to end or over: Paddle keeps it on
  the customer); `Subscription.credit` in `GET /api/account`. A credit made by hand in Paddle's
  dashboard shows after the subscription's next event.
- **Portal** (`POST /api/billing/portal`): a session of Paddle's customer portal (cancel, the card,
  the bills) for the account's customer. The account page's **Manage billing** opens it while the
  Paddle subscription is in force (whatever plan a superadmin set by hand), **Billing history**
  once it is over (the receipts), and "Upgrade" goes to the plans otherwise.
- **The account page says what Paddle charges** (`Subscription.paddle`): "Paid through Paddle: $5 a
  month, next payment on 9 January 2027"; **Payment due** and "Your last payment did not go
  through… update your card in Manage billing" while Paddle retries a failed payment (`past_due`);
  "Ends <date>" or "Pauses <date>" with Keep my plan while one is set.
- **Webhook** (`POST /api/billing/webhook`, public, outside the session and origin checks):
  `Paddle-Signature` is `ts=…;h1=…`, an HMAC-SHA256 of `ts + ":" + raw body` under the
  webhook secret, checked with WebCrypto (`crypto.subtle.verify`, constant time; any of several
  `h1` while a secret rotates); a timestamp more than five minutes off is refused (400). The
  event's id goes into `billing_events` in the same batch as the change it makes, so a retry
  changes nothing, and two deliveries at once apply it once. Of the events, `subscription.created`,
  `activated`, `updated`, `canceled`, `past_due`, `paused`, `resumed` and `trialing` are applied
  (`subscriptionEvent` in routes/billing.ts):
  - **the account**: the one that already has the subscription's id, else `custom_data.account_id`
    only if `account_sig` holds for that account and the subscription's customer (`signedAccount`
    in paddle.ts; anything else is "account not signed by this site", not applied, and if Paddle
    charges it, a Billing problem notice: a subscription the site cannot place);
  - **in order**: an event older than the last applied for the same subscription is skipped. Times
    compare as `eventTime` writes them (UTC, six decimals): Paddle's carry two, three or six
    ("…14.99Z", "…14.606208Z"), and as they come "…05.9Z" sorts after "…05.95Z";
  - **one subscription per account**: one that is not the account's own never replaces one Paddle
    still has in force. In force itself, it is **a second subscription** (the checkout lock keeps
    the site from selling one; this is for one made in Paddle's dashboard): it is canceled at
    Paddle at once (`duplicate`), the account keeps the first and is told
    in its inbox ("You paid for a second subscription… its payment is refunded to you"), the
    superadmins get a Billing problem notice to refund it, and a change_log line ("paddle duplicate
    canceled"). Over, it is let be (its late events change nothing). One that arrives when the
    account's own is paused or over replaces it (a new purchase);
  - **the plan** from the first item's price id. A price no plan has keeps the account's plan for its
    own subscription (cancelling, pausing, a failed payment still apply: a price id replaced in the
    admin area never leaves a cancelled subscription on its plan), and gives a new subscription
    nothing (a Billing problem notice: give it by hand or refund it);
  - **an account deleted meanwhile** (a checkout left open while it went): a subscription Paddle
    would charge again is canceled at once, with a Billing problem notice to refund it;
  - **the standing** (`standing` in paddle.ts): active, trialing and past due keep the plan;
    cancelling or pausing at the period's end keeps it until then (`canceled` with `ends_at`);
    canceled or paused, it ends at once. The row becomes `source` `paddle` with Paddle's customer
    and subscription ids and its provider side (`providerState`); a `change_log` line ("paddle
    created", "paddle updated"…) goes with it, `actor_id` NULL, with Paddle's status and the period.

  What cannot be applied is logged and answered 200: retrying would not fix it. A call to Paddle the
  event needs that fails (a cancellation, Paddle's subscription) is a 502, and Paddle sends the
  event again: up to 60 times over two days live, 3 times in two minutes in the sandbox.
- **Deleting an account Paddle still charges** is refused (409 `subscription_renews`, on the
  account page and in the admin area; `chargedAgain` in routes/billing.ts, from the provider side):
  its subscription is cancelled first (Manage billing, or Paddle's dashboard), so nobody is billed
  for an account that is gone, whatever a superadmin set on its plan. One set to end may be deleted;
  its later events find no account and are logged. **The account's open checkout is closed at
  Paddle first** (`settleCheckout` in routes/billing.ts), so it cannot be paid for an account that
  is gone; one paid and not yet confirmed refuses the deletion (409 `payment_pending`).
- **A refund ends the plan it pays back, by itself**: Paddle does not cancel a subscription on a
  refund, so the webhook does. On `adjustment.created` / `adjustment.updated` (a refund waits for
  Paddle's approval, then comes as updated; auto-approved refunds and chargebacks come as created
  only), once approved: **a chargeback**, or **a full refund of the payment for the period in
  force, from its start** (`paidPeriodInForce` in paddle.ts: the first payment, the renewal that
  began the period, or the charge that began a new one, a move to the year), cancels the
  subscription at Paddle at once (`cancelNow`, `POST /subscriptions/{id}/cancel`,
  `effective_from: immediately`, which replaces any scheduled change), and Paddle's
  subscription.canceled then ends the plan here. **A refund that leaves the plan**: a partial one
  (a goodwill gesture), a full refund of a prorated charge for moving up (its lines start at the
  move, after the period does), or of a period gone by. Paddle answering "already canceled" is
  done; **any other refusal is a 502** (Paddle locks a subscription in the 30 minutes before its
  renewal), so the event comes again until the cancellation goes through, never recorded as done
  while Paddle still charges. The superadmins hear of every approved refund, chargeback and
  chargeback reversal (Paddle won the dispute; the plan the chargeback ended stays ended), with
  whether it ended the plan, once per adjustment. The notification destination must have the
  **Adjustment** events (`adjustment.created`, `adjustment.updated`) besides the Subscription ones.
- **An admin change and Paddle's**: a hand edit changes the plan side only (`source` back to
  `manual`); Paddle's next event for the subscription writes the plan side again. What Paddle
  charges is never changed here: refunds and cancellations of a paying account are made in
  Paddle's dashboard, and the user's page in the admin area says what Paddle charges beside the
  form ("Paddle: active, $9 a month; next charge 9 Jan 2027. Changing the plan here does not change
  what Paddle charges").

**To go live**: in Paddle's sandbox first (a sandbox account, its keys in `.env`, a test card),
then the live account once Paddle has verified the seller and approved the site (its default
payment link `https://bouncereel.com/checkout`); the live key and webhook secret as Worker
secrets and the two vars in wrangler.jsonc, then a deploy (all
with the owner, never without). The terms of use name Paddle as the seller before payments open
(`TODO(owner)` in terms.html, section 6).

## 12. The inbox: Support's notices and conversations

**BounceReel Support gives and tells, the account hears it the moment it happens** (migration
0022). Everything is written to D1 first; the live part only brings it to the open pages at once.

**What a superadmin does** (the account's page in the admin area, `supportCards` in
[src/admin/main.ts](../src/admin/main.ts)):
- **Beyond the plan**: extra room in the library and extra videos a day for this account alone
  (`users.extra_library`, `extra_per_day`), added to its plan's limits wherever a plan is checked
  (`entitlements`, `withExtras` in [worker/plans.ts](../worker/plans.ts)); a plan with no limit
  keeps none, and a plan previewed shows the plan alone. The total shows under each field as it is
  typed. A save writes its change_log line ("changed what … gets beyond the plan"); **more than
  before is a gift notice**, less is not sent.
- **Write to them**: a conversation, subject and message. The account answers in it while it is
  open, and **cannot start one**: only a superadmin does, and closes or reopens it.
- **Its plan**: a superadmin's change to the subscription that the account would notice (a plan
  moved to, a plan back on, a plan ending, a new end date) is a plan notice (`planNotice` in
  [worker/inbox.ts](../worker/inbox.ts)). Suspending sends nothing: the account cannot sign in. A
  superadmin is never sent a gift (it has everything).
- **A plan's end**, whoever ended it (a superadmin's end date, a cancellation at Paddle): with no
  cron to see it end, **the account's first visit after its end date tells it** ("Your Pro plan has
  ended", the day it ended and the plan it is on now). The inbox's read (`GET /api/inbox`, on every
  page the inbox is on) checks the subscription first (`noticeEndedPlan`); the notice has the key
  `plan-ended:<end date>` (migration 0023), one per account and key, so it is written once whether
  that visit or a superadmin ending the plan there and then writes it first. A default plan never
  ends; a plan renewed and ended again is told again.

**What the account sees** ([src/inbox.ts](../src/inbox.ts), [src/inbox.css](../src/inbox.css),
started by `bindAccountChrome` on the studio, Videos and Account pages):
- **The bell**, beside the theme button, with the unread count in red.
- **The drop**: a notice arriving is shown at once in the middle of the screen, a card whose top is
  its kind's colour (a gift the brand's violet with its figure, "+30", in the race's yellow; a plan
  a deep sky with the plan's name; a message the yellow with its subject), Support's mark on a
  white ball that drops in and bounces once (none with reduced motion), the words and **Got it**,
  or **Reply** and **Later** for a message. Closing it in any way reads it. Several wait their turn.
  Arriving at a page, the unread ones (three at most) are shown the same way, so a notice sent
  while the account was away is not missed. A message in the conversation open on the screen is
  read there instead, without a drop.
- **The inbox** under the bell (a sheet from the bottom on a phone): every notice, the unread
  tinted with a dot, **Mark all as read**; a gift or a plan opens in the drop again, a message opens
  its conversation in place, Support's words in yellow on the left, the account's in ink on the
  right, the answer box under them (Enter sends, Shift+Enter is a new line), or a line saying
  Support closed it.
- **The page's own numbers follow**: a gift or a plan notice raises `account-changed`, on which the
  Videos page and the account page read the account again, and the studio its day and library.

**The admin's Messages page** (`/admin/messages`, `messages` in main.ts): every conversation on the
left, latest first, an unread answer in bold with a dot; the one open on the right, Support's
messages on the right in violet, the account's on the left, the answer box, **Close** (asked first)
and **Reopen**. The sidebar's **Messages** link carries the count of conversations with an unread
answer, on every admin page. Unread is one for all superadmins (`threads.admin_seen_at`), as one
support desk.

**Delivery** ([worker/inbox.ts](../worker/inbox.ts)): an `Inbox` Durable Object per account
(binding `INBOX`, named `user:<id>`), holding the WebSocket of each of its open pages
(`GET /api/inbox/live`, [src/live.ts](../src/live.ts)). It uses the hibernation API: between
messages it sleeps and an open page costs nothing; the page pings every 50 s (Cloudflare closes a
WebSocket idle for 100 s) and the object answers without waking. A route that writes a notice or
a message then sends an event to the accounts concerned after the answer (`deliver`, `waitUntil`):
`notice`, `read` (other tabs follow), `message`, `thread` (closed or opened), `support` (the
superadmins' count), `billing` (Paddle's webhook applied an event for the account: the payment dock
and the plan card read the account again, §11). A delivery that fails is logged, never the request's failure. A page that was
closed, asleep or offline reads its inbox again on each (re)connection, which `src/live.ts` retries
after 1, 2, 4… s, at most a minute, and at once when a hidden tab comes back. The live route checks
the session like every route and the Origin like a write, since a browser sends cookies with
another site's WebSocket too.

**Words**: a notice's title, body and figure are stored as sent (`notifications`), so they read
the same later; a message's own words are its body, kept with their line breaks.

## 13. The newsletter

**News by email, only for whoever asks for it** ([worker/newsletter.ts](../worker/newsletter.ts),
[worker/routes/newsletter.ts](../worker/routes/newsletter.ts), `subscribers` in migrations/0029). The
consent is the newsletter's own: an unticked box or a form of its own, never part of the terms, never
a condition of an account.

**Three ways onto the list**, a row per address (`subscribers`: status, where it asked, when, when
confirmed, when it left), matched to an account by its address:

- **The footer's form** on every public page (`#footer-news` in
  [partials/footer.html](../src/site/partials/footer.html), posted by [chrome.ts](../src/site/chrome.ts)
  to `POST /api/newsletter`, public): an address and Subscribe. On the list at once, with a **welcome**
  that says what comes and how to leave ("Not you, or changed your mind? Unsubscribe"), so an address
  someone else typed in leaves with one click instead of a spam report; or, while the Subscribers
  page's **Confirmation** switch is on (`newsletter_confirm` in `site_settings`), waiting for a
  **confirmation mail** first. Throttled to ten an hour per network; a hidden field (`website`) only a
  script fills makes the answer the same and keeps nothing. No "I am not a robot": a third-party frame
  is ruled out on every page (cross-origin isolation, §5 of website). An address already on it gets
  nothing new; one that left and comes back is on it again.
- **The sign-up page's box**, unticked, over both ways in ("Email me news from BounceReel…"): sent with
  the form (`news`), and carried through Google's round trip (`?news=1` on the Google button, kept in
  the Google flow's cookie). An address from the form waits (`pending`) until the account's address is
  confirmed (`/api/auth/verify` starts it); Google's is confirmed already, so it is on the list at once.
  Ticked on /signup by an account that exists and comes back through Google, it subscribes too.
- **The account page's switch** (Newsletter, `PUT /api/account/news`): on or off at any time; on
  while the address waits for its confirmation waits too. `GET /api/account` says `news`.

**Leaving.** Every mail about the list carries the unsubscribe link (`/newsletter?unsubscribe=<token>`,
[newsletter.html](../newsletter.html): the page asks, then posts, so a mail scanner opening links
unsubscribes nobody) and the one-click headers (`List-Unsubscribe`, `List-Unsubscribe-Post`, RFC 8058,
to `POST /api/newsletter/unsubscribe?token=`). The confirmation's link is `/newsletter?confirm=<token>`
(`POST /api/newsletter/confirm`). Tokens are kept as hashes; a new one is made only for a mail about to
go, so an older mail's link keeps working until the next. An unsubscribed row stays, marked, as the
record of the opt-out and so the address is never added back by mistake; **Delete** on the
Subscribers page removes it with no record (someone who asks to be forgotten). Deleting an account
deletes its row.

**Sending is Resend's** (Broadcasts to a segment: free to 1,000 contacts, unlimited sends; $40 a month
to 5,000, resend.com/pricing). BounceReel keeps the list and the proof of each consent; every change of
status is told to Resend after the answer (`syncLater`: a contact created in the segment, or marked
unsubscribed; Resend's contacts are global, `PATCH /contacts/{email}`), and the row says when Resend
took it or why not (a full-access key is needed: a sending-only key cannot touch contacts). **Sync with
Resend** on the Subscribers page reads back who unsubscribed from a Broadcast (100 a page, eight pages)
and sends the addresses Resend has not taken, 35 at a time (a Worker may make 50 requests out).

**The Subscribers page** (`/admin/subscribers`, [admin/subscribers.html](../admin/subscribers.html),
`subscribers` in [src/admin/main.ts](../src/admin/main.ts)): how many are subscribed, waiting and
unsubscribed; the settings (whether mail is on, the **Resend segment**'s id, the **Confirmation**
switch, how many Resend has not taken and Sync with Resend); the list, newest first, searchable and by
status: the address (a link to its account when it has one), its status, where it asked, when, and
Resend's word on it, with Delete; **Export CSV** (every row with its proof); and **Sending a
newsletter**, the steps written where it is done.

**⚠️ Every newsletter has the unsubscribe link at its foot**: in a Resend Broadcast,
`{{{RESEND_UNSUBSCRIBE_URL}}}`, which Resend fills in for each contact (and it adds the one-click
header). The law asks for it in every marketing mail, and Gmail and Yahoo refuse bulk mail without
one-click unsubscribe. Send a test to yourself first.

## Changelog

- 2026-10-20 - page created: accounts and roles, sessions and the hint cookie, passwords and one-time links, throttling, the session check for the API and the pages, plans and features, subscriptions without a cron, the change log, the admin area, the payment skeleton.
- 2026-10-21 - the daily allowance (`perDay`, `day_used`, 0004_daily_videos.sql) with Free at one video a day; the server also checks the look and powers on save; the admin area and the account page in the site's look (src/console.css), plans drawn as on the pricing page and edited in a drawer with a live preview.
- 2026-10-21 - three plans (Rookie, Pro, Champion; 0005_three_plans.sql) with a card tone and a badge each; the `watermark` (on Rookie) and `allGames` (on Champion) features; the daily allowance is the UTC calendar day, back at midnight UTC.
- 2026-10-21 - Pro makes five videos a day, so only Champion is unlimited (0006_pro_five_a_day.sql); each plan's description is one line on who it is for.
- 2026-10-21 - Record takes the day's video from the server as it starts (`POST /api/account/day`), not on save; a question before the day's last video; the studio's plan card and the note that previews are free.
- 2026-10-23 - a refused save is explained in the studio's sheet after the take, with See plans; the studio loads the public plans beside the account to word what the paid plans add.
- 2026-10-24 - mail from `bouncereel@vukcvetkovic.com`, replies to `vuk@vukcvetkovic.com`; the watermark named without the address in the plans' lists and the admin.
- 2026-10-24 - `PUT /api/admin/videos/:id/texts`, a superadmin's texts for posting a video.
- 2026-10-24 - the Videos page in the console look (src/console.css), with the account page's top bar; the console's selects keep their chevron; a page under the top bar is centred.
- 2026-10-29 - a superadmin is on no plan in the admin area ("Everything", in no plan's count or filter, no subscription form) nor on the pricing page; deleting the plan its row names moves the row to the default plan.
- 2026-10-30 - the `follow` feature (0009_follow_button.sql: on every plan but the default one): the studio's Ask viewers to follow switch, locked on a plan without it, and checked on save.
- 2026-11-07 - mail from `hello@bouncereel.com`, replies to the same address (Cloudflare Email Routing forwards it).
- 2026-11-07 - sign-ups closed while the site is being finished (`SIGNUPS_OPEN`): the API answers 403 `signups_closed`, every "Start free" reads "Coming soon", /signup says the site opens soon, the plan cards wait alike; how to open them again.
- 2026-11-07 - a screen recording of the free preview carries the preview marks, which the file never has.
- 2026-11-07 - profiles (names and a picture cut in the browser, kept in R2; 0010_profiles.sql) on the account page, in the top bars and the admin area; Google sign-in built and switched off (`GOOGLE_LOGIN`), with how to turn it on; an account with no password confirms its deletion with its address.
- 2026-11-11 - `allGames` gates Arena Clash: the studio's game switch, Record and the server on save (`gameAllowed`); the plans' lists say "Every game: ball races, Arena Clash and each new one" or "Ball races; no Arena Clash", the studio's plan card "Arena Clash" or "No Arena Clash".
- 2026-11-23 - `allGames` gates Goal Rush too: the studio's switch, Record and the server on save; the plans' lists say "Every game: ball races, Arena Clash, Goal Rush and each new one" or "Ball races; no Arena Clash or Goal Rush". Goal Rush's real crests and photos are the superadmin's alone, served under `/api/admin/sides` (docs/goal-rush.md §3).
- 2026-11-24 - the plans as the owner set them (0013_plan_prices.sql): Free (Rookie renamed), Pro ($9, or $84 a year) and Champion ($19, or $180 a year), in dollars; a yearly price beside the monthly one (`Price.yearly`, `price_year_amount`); games per plan (`games`), picking the winner (`chooseWinner`) and words of your own (`customText`) as features, locked in the studio and checked on save; tags and notes that name the plan that has a feature.
- 2026-12-05 - a superadmin previews any plan (§9, "Previewing a plan"): `PUT`/`DELETE /api/admin/preview` and the `br_preview` cookie, ended by every sign-in and sign-out; `entitlements` gives the previewed plan's features to every check; a frame round the window in the plan's tone's colour and a tab on it with a menu of the plans, on every page; the studio's own config kept apart; `preview` in `GET /api/account`.
- 2026-12-05 - Rookie, a fourth plan between Free and Pro (0014_rookie_plan.sql): $5 a month or $48 a year, Ball Race and Arena Clash without the watermark, two a day up to 45 s, paper and night, thirty kept; the `soft` card tone; Pro's line "All three games, five videos a day."; the studio's lines group what the plan lacks by the plans that have it ("Arena Clash comes with the paid plans; Goal Rush with Pro and Champion.") and name the next plan up for a longer video.
- 2026-12-06 - /reset and /verify opened without a token say the link is invalid without asking the API (they logged two failed requests); the sign-in pages in the redesign's look (docs/website.md §3).
- 2026-12-06 - the console in the redesign's design system (§9): the side nav on the page's paper, the plan tiles as the pricing cards (bold in ink, the rest alike), ticks readable at night, numbers on their own in the wide face.
- 2026-12-06 - the console's colour pass: the side nav on the night, the page on a whisper of violet, the figures under the games' colours.
- 2026-12-06 - Paddle as the payment provider (§11): checkout on its hosted page, its customer portal, the signed webhook writing the subscription (`source` paddle, out-of-order and repeated events handled), each plan's Paddle price ids in the admin area (0015_paddle.sql), billing on once its four settings are; the account page's Upgrade goes to the plans.
- 2026-12-06 - the checkout on the site's own `/checkout` (Paddle.js's overlay for the transaction, the default payment link too, without cross-origin isolation) instead of Paddle's hosted checkout, which live accounts get only for apps; `PADDLE_CLIENT_TOKEN` replaces `PADDLE_CHECKOUT_URL`; `GET /api/billing/client`; the account page's note after paying.
- 2026-12-06 - the account page opens on its plan in the plan's colour (standing, Manage billing or Upgrade, bars, what it includes, what the next plan adds) and follows a payment until the plan is on; the pricing page rings the account's plan; the log as sentences by day with icons and chips (the overview and a user's history too); toasts on the night with a mark for their kind.
- 2026-12-06 - the overview's plans end with a Superadmin bar (`users.superadmins` in `GET /api/admin/overview`), so the bars add up to every account.
- 2026-12-06 - switching plans for a Paddle subscription: the pricing page's Switch to <plan>, Paddle's price in a dialog, the move at once (a bigger plan charges the rest of the period, a smaller one credits it), the account page waiting for it; the API key needs Subscriptions read and write.
- 2026-12-06 - Paddle's credit on a customer kept on the subscription row (0016_paddle_credit.sql), refreshed by the webhook and a switch, said on the account page.
- 2026-12-06 - an account Paddle still charges cannot be deleted until its subscription is cancelled (409 `subscription_renews`); a refund is paired with cancelling in Paddle's dashboard.
- 2026-12-06 - sign-ups open (`SIGNUPS_OPEN` on); the subsection says how to close them again.
- 2026-12-06 - a full refund or a chargeback ends the subscription it paid back: the webhook takes `adjustment.created` and `adjustment.updated` and cancels it at Paddle at once (`endsSubscription`, `cancelNow` in paddle.ts); the notification destination needs the Adjustment events.
- 2026-12-06 - Google sign-in on (`GOOGLE_LOGIN`): "Continue with Google" on /login and /signup, the privacy page's lines on Google and its cookie.
- 2026-12-06 - the log by name and picture (`LogPerson`: names and the picture of who changed and of whom), and what changed field by field: a plan's price in words, each Paddle price, each feature; a deleted account keeps the kind's icon.
- 2026-12-06 - security review: `safeNext` checks the path once resolved (`/.//evil.example` sent a signed-in visitor of /login, and a sign-in, to another site); a checkout's `custom_data` carries `account_sig` and the webhook finds an account by the subscription's id first, else by a signed `account_id` only (a checkout opened through Paddle.js with someone else's id could replace their subscription).
- 2026-12-06 - Google sign-in tying an account whose address was never confirmed removes its password and ends its sessions (someone who signed up with another person's address kept a way in after the owner arrived with Google), at Vuk's word.
- 2026-12-06 - per-account limits on the calls that reach Paddle (checkout 10, a switch's price and the switch 30, the portal 20, an hour) and on new profile pictures (20 an hour); every text body 256 KB at most (413 `body_too_large`); §4 lists the Google sign-in's limit too.
- 2026-12-06 - the admin as a home-screen app of its own (public/admin.webmanifest, "BR admin", opening on /admin).
- 2026-12-06 - the hint cookie also shows the account's picture and menu in the public header, which asks for the account once a page and clears a hint whose session has ended.
- 2026-12-06 - the Emails page (`/admin/emails`, migration 0017): notices mailed to every superadmin by themselves (a new member, a new subscription, a plan changed, a cancellation, a refund or chargeback), each a switch for all, every one off until turned on; none names anyone (the plan, the account's number, a link to it in admin); a plain mail with a line in the kind's colour; Send me a test.
- 2026-12-06 - one mail per new account, its welcome (with the button that confirms the address for one made with a password; Open the studio for one made with Google); every mail in one plain look with the logo, no paper look; the banner's Send it again keeps the plain confirmation.
- 2026-12-06 - sign-up asks for the first name and offers the last ("optional" beside its label), checked as the account page checks them; the welcome mail greets by the first name.
- 2026-12-07 - the public list names `/api/billing/client` and the clip links Instagram fetches a Reel's file from.
- 2026-12-07 - the account page's and the admin area's questions (remove the photo, sign out everywhere, delete, suspend, cancel a subscription, archive or delete a plan) are the site's own dialog (src/ui/ask.ts), not the browser's.
- 2026-12-08 - the Publishing page (`/admin/publishing`, migration 0020 `site_settings`): how many days a superadmin's recording stays on the server, in place of a constant of 7; its range, default and what the page shows of R2's free 10 GB.
- 2026-12-08 - the Publishing page reads what is on the server from the bucket (within the days and past them, first frames included) and has Refresh, which sweeps every recording past its days now; every sweep forgets the files it no longer finds on their rows, so raising the days never shows a deleted file as on the server.
- 2026-12-08 - the Publishing page plans what goes out when: a schedule (1 to 6 clips a day, each a window of Belgrade's clock in which a minute is drawn each day; `schedule` in `site_settings`, shared/schedule.ts), the plan it makes of the recordings on the server (oldest take first, those without texts or running out before their turn named), and every recording on the server with when its days end. Nothing is posted by itself yet.
- 2026-12-08 - a recording leaves the server once it is posted on Instagram, YouTube and TikTok; the days (30 by default) only keep a take never posted everywhere. The Publishing page leads with what the server holds, every file counted, and lists each recording with Delete.
- 2026-12-08 - automatic publishing on the Publishing page: its switch, when the publisher wakes, the next post, Publish the next one now, its history; each recording's Auto switch and Try again; the notice Not published on the Emails page.
- 2026-12-08 - the Publishing page says whether every clip goes to TikTok (set once in its posting window) and stops it.
- 2026-12-08 - the Publishing page redesigned as the channel's control room, always on the night: the control strip (one switch, the next post's clock, TikTok, last runs a line a turn), the plan with its schedule edited in its column heads (add or take out a clip of the day, saved as it changes), and what is on the server with Auto for all and the days in one bar.
- 2026-12-08 - the plan's turns and the next post no longer list platforms: every turn goes to the same ones, so they said nothing.
- 2026-12-08 - the Publishing page reads in order: the plan (automatic publishing's switch in its head), what is on the server, the last runs; any recording on it opens the Videos page's own drawer, hosted; the default three windows are eight hours apart (04, 12 and 20 in Belgrade).
- 2026-12-08 - the default three windows follow 2026's posting-time studies for Europe and America together (00:00, 15:30 and 18:30 in Belgrade) instead of an even eight hours.
- 2026-12-08 - the Publishing page: a glance at the next post and how far the plan is filled (with a nudge to record more), each window's hours in New York and Los Angeles, the next turn lit, the page following the clock each minute, a whole row on the server opening its recording.
- 2026-12-08 - the Publishing page's Each turn posts to: Instagram and YouTube always, TikTok's own switch opening its posting window for every clip right on the page; the admin sidebar links to the Videos page.
- 2026-12-08 - the Publishing page follows the site's theme, white in the light one, instead of always on the night.
- 2026-12-08 - the server's bar on the Publishing page says what each part does: Space used, Every clip in the plan (was Auto for all), Delete unposted clips after, Clips past their days with Clean up now (was Refresh); a clip's switch reads In the plan.
- 2026-12-08 - automatic publishing has one switch, at the top: Every clip in the plan and each row's switch are gone (`PUT /api/admin/publishing/auto-all` with them); a clip on its way has Skip beside its status, a skipped one Put back.
- 2026-12-08 - TikTok takes no part in automatic publishing until TikTok approves the app (`TIKTOK_AUTO`): its tile says By hand, its switch and the window for every clip are gone.
- 2026-12-08 - the Publishing page says Development (or Test) environment outside production (`APP_ENVIRONMENT`), where automatic publishing sends nothing.
- 2026-12-08 - the inbox (section 12): BounceReel Support gives more than the plan (library, videos a day), changes a plan and starts conversations the account answers while open; each reaches the account's open pages at once through an `Inbox` Durable Object per account, in the middle of the screen, and stays under a bell; the admin area's Messages page (migration 0022).
- 2026-12-08 - a plan's end is told once, on the account's first visit after its end date, or when a superadmin ends it (notice keys, migration 0023).
- 2026-12-09 - the payment dock on every signed-in page (a checkout open, a payment going through, the plan on, a failed payment, a plan set to end, each with its action; a pill when hidden; live on Paddle's word, `billing` events) and the checkout page as three steps in the state's colour, with Continue to the newer checkout for one replaced; the pricing cards lead back to an open checkout and wait while a payment goes through; `POST /api/billing/checkout/paid`, `/cancel`; `checkout_paid_at` (migration 0026).
- 2026-12-09 - one payable checkout per account (`checkout_txn`, migration 0025), so no account pays twice: the same plan again gets the same transaction, another plan cancels the first at Paddle, one paid and not yet confirmed refuses a new one (`payment_pending`), two requests at once get `checkout_opening`, deleting the account closes its open checkout; the checkout page says when a checkout is closed or paid (`GET /api/billing/checkout/:txn`) instead of Paddle's "Page Not Found".
- 2026-12-09 - the catalog at Paddle written down: live and sandbox alike, $5/$48, $9/$84, $19/$180, tax included, with the sandbox price ids.
- 2026-12-09 - payments audited end to end in Paddle's sandbox, and put right: the subscription row's provider side (migration 0024), Paddle's own word written by the webhook alone, guards deleting an account, a second checkout and the account page's Manage billing whatever a superadmin edits by hand; a second subscription on one account (two checkouts paid at once) is canceled at Paddle, the account told and the superadmins asked to refund it; a price no plan has keeps the plan of the account's own subscription, so its cancellation still applies; Paddle's event times compared in one form (two, three or six decimals); a refund or chargeback whose cancellation Paddle refuses (a renewal minutes away) is retried, not recorded as done; a full refund ends the plan only when it pays back the period in force from its start, never a prorated charge or a month gone by; the same plan moves between the month and the year (Switch to yearly), with the dialog saying the new period starts that day; Keep my plan takes back a cancellation (Paddle's portal cannot); the account page says the price, the period, the next payment, a failed payment, and Billing history once a subscription is over, and waits with its buttons off while Paddle's word is on its way; a plan's Paddle prices are checked on saving (period, amount, tax included) and at every checkout; a Billing problem notice, on until turned off; credit refreshed after the webhook's answer; an API key from the other environment keeps billing off.
- 2026-12-11 - the default second window is 12:30–13:30 (was 15:30–16:30), Europe's midday, so the three stand about six hours apart.
- 2026-12-12 - the Publishing page saves a recording's file back down: a download mark on each row, and Download over the list, which asks which (`GET /api/admin/videos/:id/clip/file`).
- 2026-12-13 - the checkout's settings at Paddle written down: payment methods on (cards, PayPal, Apple Pay, Google Pay, Bancontact) and bouncereel.com approved for the checkout and for Apple Pay.
- 2026-12-13 - phones: the checkout's three steps a dot over each word, a third of the row each; the plan preview's tab with 44 px buttons clear of the home bar; the account page's bar (in console.css) scrolls away with the page, its pages a row of four, every control 44 px.
- 2026-12-13 - the Publishing page's order set by hand: a handle on each waiting clip in the plan and the list, dragged onto another to take its place (or moved by the arrow keys), saved at once (`PUT /api/admin/publishing/order`, `queue_rank` in migrations/0027); the list in the order the clips go out; Back to recording order.
- 2026-12-13 - how an account was made kept on it (`users.signup_via`: `email`, `google`, `terminal`; migrations/0028, existing rows filled from what each way leaves behind) and shown on its admin page, with how it can sign in now.
- 2026-12-13 - how an account signed up everywhere it is shown: the users list (a column and a filter, `via`), the overview (accounts made with Google, and the newest accounts' column), its page, and the member's own account page ("You signed up with Google…"); the privacy policy says it is kept.
- 2026-12-13 - the newsletter (§13, migrations/0029 `subscribers`): the footer's form on every public page (on the list at once with a welcome that says how to leave, or a confirmation mail while the admin's switch asks), the sign-up page's unticked box (Google's way in too), the account page's switch; unsubscribe and confirm links (`/newsletter`) and one-click headers; Resend Broadcasts as the sender, the list synced to a segment; the admin's Subscribers page; an account deleted takes its row.
- 2026-12-13 - the newsletter's words say what it brings (new games, features and more) and not how often, at the owner's word: it may carry articles too.
- 2026-12-13 - games still being made (`DRAFT_GAMES`, `RELEASED_GAMES`, `isDraft`): Mega Merge is a superadmin's alone in the studio and on save, and no plan's, the admin form and the pricing page leaving it out.
