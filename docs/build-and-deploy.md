# Build and deploy

How BounceReel runs on Cloudflare: the Worker and its local D1 in dev, the settings and
secrets it needs, the headers Kokoro needs on every page, which pages search engines may
list, the production cut-over on `bouncereel.com` with its mail, releases, and
the free plan's limits.
Accounts and the session check themselves: [accounts-and-billing](./accounts-and-billing.md).

| I need to change... | Touch |
| --- | --- |
| a script | [package.json](../package.json) |
| the Worker's config: domain, D1, vars, assets, which paths reach the Worker first | [wrangler.jsonc](../wrangler.jsonc), then `npm run cf-typegen` |
| a header on the pages or their files | [public/_headers](../public/_headers) (production), [vite.config.ts](../vite.config.ts) (dev and preview), [worker/pages.ts](../worker/pages.ts) (the pages behind the sign-in) |
| what search engines may list (the public pages) | `INDEXED` in [shared/site.ts](../shared/site.ts), [public/robots.txt](../public/robots.txt), [public/sitemap.xml](../public/sitemap.xml), [public/_headers](../public/_headers) ([website](./website.md#7-search-engines)) |
| a secret | `npx wrangler secret put NAME`, declared in [worker/env.d.ts](../worker/env.d.ts) |
| the build: pages, the Worker, the version | [vite.config.ts](../vite.config.ts) |
| the release flow | [release.js](../release.js) |
| the API and the database | [video-library.md](./video-library.md), [accounts-and-billing.md](./accounts-and-billing.md) |

## 1. Scripts

| Script | Does |
| --- | --- |
| `npm run dev` | Vite + the Worker + local D1 on http://localhost:5173 (applies local migrations first, `predev`) |
| `npm run check` | `tsc` for the pages, then `tsc -p worker` for the Worker: **the gate** |
| `npm run build` | `check`, then `vite build`: the pages into `dist/client/`, the Worker into `dist/bouncereel/` |
| `npm run preview` | build, then serve the production bundle with the Worker and local D1 |
| `npm run deploy` | build, **apply pending migrations to production D1**, `wrangler deploy` |
| `npm run db:migrate:local` / `:remote` | apply migrations only |
| `npm run admin -- <email> [--remote]` | make a superadmin: prints a one-time link to set the password ([accounts-and-billing](./accounts-and-billing.md#1-accounts-and-roles)) |
| `npm run cf-typegen` | regenerate [worker-configuration.d.ts](../worker-configuration.d.ts) after changing `wrangler.jsonc`. It reads no `.env` (`--env-file=/dev/null`): otherwise `wrangler types` types every local secret as a required string, which clashes with their optional declarations in [worker/env.d.ts](../worker/env.d.ts) |
| `npm run release -- patch\|minor\|major` | release `develop` to `main` (section 6) |
| `npm run tune` | the balance check ([development](./development.md#2-the-balance-check)) |

`@cloudflare/vite-plugin` puts the Worker inside Vite's dev and preview servers, so one
command serves the pages, `/api` and the database together, as production does. Only what
`run_worker_first` names reaches the Worker: `/api/*`, and the pages whose answer depends on
the session (`/app`, `/app/*`, `/account`, `/admin`, `/admin/*`, `/login`, `/signup`), which it
serves through the `ASSETS` binding once it has checked ([worker/pages.ts](../worker/pages.ts)).
Everything else is a file of the build, served by Workers Assets without running the Worker;
a path that matches no file gets `404.html` (`not_found_handling: "404-page"`). There is no SPA
fallback.

## 2. Local development

```sh
npm install
npm run dev                          # http://localhost:5173; applies local migrations first
npm run admin -- you@example.com     # a local superadmin: open the printed link, set a password
```

- **Signing up locally** works without mail: the confirmation and password links go to the
  dev server's output (`Mail is off (no RESEND_API_KEY); the link it would carry`).
- **The local database** lives in `.wrangler/state` (git-ignored). Query it with
  `npx wrangler d1 execute bouncereel --local --command "SELECT …"`.
  ⚠️ It holds the owner's real videos: reset it only on purpose
  (`rm -rf .wrangler/state && npm run db:migrate:local`). The videos recorded before accounts
  belong to nobody until the first local superadmin is made, which receives them.
- ⚠️ **The local database file is keyed by `database_id`** in
  [wrangler.jsonc](../wrangler.jsonc), not by its name. The id is a placeholder of zeros
  until `wrangler d1 create` prints the real one (section 5); replacing it opens a new,
  empty local database, and the old file stays in
  `.wrangler/state/v3/d1/miniflare-D1DatabaseObject/`.
- **On localhost the Worker relaxes two things, and only there** (it tells by host name,
  which Cloudflare never routes to it): `SITE_URL` is not required (links point at the dev
  server), and a mail that cannot be sent logs its link.
- **Local secrets go in `.env`** (git-ignored); Wrangler reads it when the dev server starts:
  `RESEND_API_KEY=re_…` to send real mail from dev. ⚠️ Never add a `.dev.vars`: when one exists,
  Wrangler reads it instead and ignores `.env` altogether.
- Agents do not run the dev server: they build and serve the production bundle on port
  4199 ([development](./development.md#4-checking-it-in-a-browser)).

## 3. Settings, headers and indexing

**Settings** ([wrangler.jsonc](../wrangler.jsonc) and secrets):

| Name | Kind | Without it |
| --- | --- | --- |
| `SITE_URL` | var, `https://bouncereel.com` (the same as in shared/site.ts) | in production every request the Worker answers is a 500 `not_configured`: **it fails closed** ([worker/site.ts](../worker/site.ts)) |
| `RESEND_API_KEY` | secret | no mail is sent; the forgot form answers 503 in production; sign-up still works, the confirmation waits for the banner's button |
| `GOOGLE_CLIENT_ID` | var, Google sign-in's public client id | Google sign-in cannot start (it is only used while `GOOGLE_LOGIN` is on) |
| `GOOGLE_CLIENT_SECRET` | secret | Google sign-in answers that it is unavailable (only asked for while `GOOGLE_LOGIN` is on) |
| `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET` | secrets | billing stays off (with `PADDLE_ENVIRONMENT` and `PADDLE_CLIENT_TOKEN` in `vars`, all four needed; [accounts-and-billing §11](./accounts-and-billing.md#11-payments-paddle)) |
| `INSTAGRAM_ACCOUNT_ID` | var, the Instagram account a superadmin's videos are published to (bounce.reel's id at Meta) | publishing to Instagram answers that it is not set up |
| `INSTAGRAM_TOKEN` | secret, the Meta app's system-user token (never expires) | publishing to Instagram answers 503 `instagram_off`; the rest of the site is unaffected ([video-library §7](./video-library.md#7-publishing-to-instagram-youtube-and-tiktok)) |
| `YOUTUBE_CLIENT_ID` | var, the Google client of the project BounceReel Publishing (not Google sign-in's) | publishing to YouTube answers that it is not set up |
| `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN` | secrets: that client's secret, and the channel's refresh token from Google's OAuth Playground | publishing to YouTube answers 503 `youtube_off`; the rest of the site is unaffected |
| `APP_ENVIRONMENT` | var, the app's environment (`appEnvironment` in [worker/site.ts](../worker/site.ts)): `production` here; `development` in `.env` locally, or `test` for a test setup; anything else counts as `development`. What reaches the world on its own runs in production alone: outside it automatic publishing sends nothing (no platform, no mail), the local keys being real ones | — (in `vars`, so always set; locally `.env` says `development`, and the Publishing page says so while it is) |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | secrets: the TikTok app's credentials, its sandbox's until TikTok approves it, then its live app's (a swap needs no deploy, and reads as not connected until TikTok is connected again) | publishing to TikTok answers 503 `tiktok_off`; the rest of the site is unaffected |
| `DB` | D1 binding | nothing works |
| `INBOX` | Durable Object binding, class `Inbox` ([worker/inbox.ts](../worker/inbox.ts)), one object per account holding its open pages' WebSockets, hibernating between messages; SQLite-backed (`new_sqlite_classes` in the migration tagged `v2`) | the deploy fails; the inbox still works, read on each page load, but nothing arrives live. The first deploy with it creates the class; nothing to set by hand |
| `PUBLISHER` | Durable Object binding, class `Publisher` ([worker/publisher.ts](../worker/publisher.ts)), SQLite-backed (`new_sqlite_classes` in the migration tagged `v1`; a tag is never edited once deployed, only added to) | the deploy fails; automatic publishing cannot wake. The first deploy with it creates the class; nothing to set by hand |
| `FILES` | R2 binding, the bucket `bouncereel` (profile pictures under `avatars/`, a superadmin's recordings under `clips/`, until posted on all three platforms, 30 days at most unposted) | the deploy fails while the bucket does not exist; locally Wrangler keeps its own |
| `ASSETS` | assets binding | the pages behind the sign-in cannot be served |

**Cross-origin isolation on every page.** Kokoro runs ONNX on every CPU core only with
`SharedArrayBuffer`, which needs `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: credentialless` on the page. Vite sends them in dev and
preview (`server.headers`, `preview.headers`); in production
[public/_headers](../public/_headers) does for every page and file Workers Assets serves, and
[worker/pages.ts](../worker/pages.ts) sets them again on the pages it serves. ⚠️ Without them
nothing fails loudly: Kokoro silently drops to one thread and an opening takes minutes.
`crossOriginIsolated` in the page's console says which it is. A consequence: **no page may
embed a third-party iframe or depend on a popup**.

`_headers` never applies to a Worker's own response, so the API sets its headers itself
([worker/lib/http.ts](../worker/lib/http.ts): `no-store`, `nosniff`, `noindex`).

**The other headers on every page**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy` without camera,
microphone or location, and a **Content-Security-Policy that limits nothing the site loads**:
`object-src 'none'; base-uri 'self'; frame-ancestors 'none'` (no plugins, no `<base>` to re-point
the relative scripts, no framing). The pages behind the sign-in get them too: the Worker serves
them through the assets binding, which applies `_headers`. Checked in the preview on /, /login,
/app, /account, /pricing and /checkout with Paddle.js open: no violation. A policy that also limits
scripts and connections is not on yet, because it has to be tried against Kokoro's first download
and a recording, and against a real Paddle checkout (3-D Secure included). Tried as
`Content-Security-Policy-Report-Only` first, it would be: `default-src 'self'`; `script-src 'self'
'wasm-unsafe-eval'` plus a `'sha256-…'` for each inline script (the theme scripts in
src/site/partials/head.html, src/site/partials/app-head.html and app.html, and the home page's
browser bar colour in index.html, whose hashes change with their text) and `https://cdn.paddle.com` on /checkout; `connect-src 'self'` plus Hugging Face
(`https://huggingface.co`, `https://*.huggingface.co`, `https://*.hf.co`) and, on /checkout,
Paddle's; `worker-src 'self' blob:`; `img-src 'self' data: blob:`; `media-src 'self' blob:`;
`style-src 'self' 'unsafe-inline'`; `frame-src` Paddle's checkout on /checkout; and the three above.

**Kokoro's wasm fits.** `ort-wasm-simd-threaded.jsep.wasm` is 21,596,019 bytes (20.6 MiB);
Workers Assets takes up to 25 MiB a file and 20,000 files a version. Files under `/assets/`
carry a content hash and are cached as `immutable`; the fonts, the site's images, the home
page's narrator clip (`/voice/`) and its gallery's videos (`/gallery/`) for a week.

⚠️ **Workers Assets answer a Range request with the whole file** (200, never 206), and Safari
(Mac, iPhone, iPad) plays a `<video>` or `<audio>` only from range answers. So the home page
fetches its media whole and plays it from a blob URL (`wholeFile` in
[src/site/gallery.ts](../src/site/gallery.ts), [website](./website.md#4-the-home-page)); a video or sound
linked straight from `public/` would not play in Safari.

**The public pages are indexed** ([website](./website.md#7-search-engines)): `INDEXED` on, a
[sitemap](../public/sitemap.xml), and [robots.txt](../public/robots.txt) keeping out `/app`,
`/account`, `/admin` and `/api`; the pages behind the sign-in and the API answer noindex.

`workers_dev` and `preview_urls` stay off: a `*.workers.dev` or preview URL would be a second
copy of the site under another name.

## 4. The pages behind the sign-in

`/app`, `/account` and `/admin` are served only after the Worker has checked the session (and
the role, for `/admin`); a signed-out visitor is sent to `/login?next=…` and never sees the
page first. The API checks the session again on every request. All of it, with the cookie,
the throttling and the order of the checks:
[accounts-and-billing](./accounts-and-billing.md#5-the-session-check).

## 5. The production cut-over

The site is on **`bouncereel.com`**, registered with Cloudflare Registrar, so its zone is in the
account with Cloudflare's nameservers. **The owner runs these steps**; agents never deploy or
run anything `--remote` without asking. The database is tied to the Worker (`database_id`), not
to the domain: a change of address keeps every account, password, video, plan and subscription.

1. **The database**, if production has none yet: `npx wrangler login`, then
   `npx wrangler d1 create bouncereel`, and the printed `database_id` into
   [wrangler.jsonc](../wrangler.jsonc) (⚠️ the local database follows the id: section 2).
2. **Files, before the deploy**: the R2 bucket `bouncereel` (Storage & databases → R2 →
   Create bucket; location Automatic, hint Eastern Europe; public access off: the Worker serves
   its files). Without it the deploy stops at the `FILES` binding.
3. **Mail, before the deploy**: `bouncereel.com` verified in Resend (Domains → Add domain, its
   DNS records into the zone), and `npx wrangler secret put RESEND_API_KEY` with a key of that
   Resend account if it is not set yet. The sender is `MAIL_FROM`
   ([worker/mail/resend.ts](../worker/mail/resend.ts), `BounceReel <hello@bouncereel.com>`);
   replies go to `CONTACT_EMAIL` ([shared/site.ts](../shared/site.ts), `hello@bouncereel.com`),
   which **Cloudflare Email Routing** forwards to the owner's own mailbox (the zone → Email →
   Email Routing, a custom address `hello`). ⚠️ From an unverified domain Resend refuses every
   mail: no sign-up can confirm its address and no one can set a new password.
4. **Deploy**: `npm run deploy`. It builds, applies the migrations to the production database,
   uploads the Worker and the files, and attaches `bouncereel.com` as its custom domain (DNS
   record and certificate; a new certificate takes a few minutes). It is the only address: the
   Worker has no other domain, workers.dev or preview URL.
5. **`www`**: in the bouncereel.com zone, a proxied `AAAA` record `www` → `100::` and a redirect
   rule from the template "Redirect from WWW to root" (301).
6. **The superadmin**, on a new production database: `npm run admin -- <your address> --remote`,
   then open the printed link and set the password. Making the first superadmin gives it the
   videos recorded before accounts.
7. **Sign in** on `https://bouncereel.com/login`, open the studio and the Videos page, record
   something short, and open `/admin`.
8. **Check from a private window**: `https://bouncereel.com/` shows the home page, `/app` goes to
   the login page, `/api/videos` answers 401 JSON, `/admin` goes to the login page, `/robots.txt`
   keeps out `/app`, `/account`, `/admin` and `/api` and names the sitemap, and
   `https://www.bouncereel.com/` answers 301 to `https://bouncereel.com/`.

**A change of address**: `SITE_URL` in [shared/site.ts](../shared/site.ts) and in
[wrangler.jsonc](../wrangler.jsonc) with its `routes`, `PRODUCTION_URL` in
[scripts/admin.mjs](../scripts/admin.mjs), the sitemap and robots.txt, `MAIL_FROM` and
`CONTACT_EMAIL` if the mail moves too, the share image made again
([website](./website.md#5-the-images)). The session cookie belongs to its host (`__Host-`), so
everyone signs in once more on a new address; a redirect rule in the old address's zone (301,
path and query kept) keeps links to it working, as long as it keeps a proxied DNS record.

**Every later deploy** is `npm run deploy` from `main`, or a push to `main` once Workers
Builds is connected (below). It **applies pending migrations to production before the new
code goes live**, so a migration must work with the code still running for those seconds
([migrations/CLAUDE.md](../migrations/CLAUDE.md)). New migration:
`npx wrangler d1 migrations create bouncereel <name>`.

⚠️ Agents never run `npm run deploy`, `wrangler deploy` or anything with `--remote`
without asking the owner first.

**Deploying on every push to `main`** (optional, as Hoops does): in the dashboard, the
Worker's Settings → Build → connect the GitHub repository; production branch `main`, no
builds for other branches, no build command, `npm run deploy` as the deploy command. It
installs the dependencies on the Node in [.nvmrc](../.nvmrc), the version the app is built
with locally.

Observability (Workers Logs) is on and source maps are uploaded, so an error carries real
file names. `npx wrangler tail bouncereel --format json` follows the logs live.

## 6. Releases

`main` is production and only ever receives `develop`. From `develop`, after pushing:

```sh
npm run release -- minor     # or patch / major
```

[release.js](../release.js) runs the build (which type-checks the pages and the Worker),
bumps the version (from the higher of `package.json` and the existing tags), commits
`Release: x.y.z`, pushes `develop`, fast-forwards `main` and pushes it, tags `vx.y.z` and
pushes the tag. It refuses rather than create a merge commit. With Workers Builds
connected, pushing `main` is the deploy. The version goes into every recorded video
(`app_version`), so a release also marks which code made which file.

⚠️ **Workers Builds must run `npm run deploy`**, as Hoops does: in the Worker's Settings →
Build, the build command empty and the deploy command `npm run deploy`. Its default,
`npx wrangler deploy` after `npm run build`, puts the new code live without applying the
migrations, and code that reads a column the database does not have yet fails: the Videos page
could not load its list until 0007 and 0008 were applied by hand. The build's API token needs D1
edit for the migrations step; check that step in the build's log after a release with a
migration. Missed once, `npm run db:migrate:remote` applies what is pending.

It needs a GitHub remote named `origin` with `develop` and `main`.

⚠️ **[.npmrc](../.npmrc) keeps `onnxruntime-node-install-cuda=skip`.** kokoro-js brings in
onnxruntime-node, whose install script on Linux x64 (the build machine, never a Mac) downloads ONNX
Runtime's GPU files from GitHub; when that download fails (a 404 for v1.21.0) `npm clean-install`
fails, and the build stops before anything deploys. The app never runs it in Node. npm warns that
the key is unknown to it and still passes it on; if a later npm stops, set
`ONNXRUNTIME_NODE_INSTALL_CUDA=skip` among the build's variables instead.

**`npm audit --omit=dev` stays red, and that is known**: `tar` (only that same install script
uses it, to unpack the CUDA download it skips) and `sharp` (transformers.js's image code for Node)
come in through kokoro-js, and neither runs in the browser build. `tar` is kept at the newest 7.x
(`npm update tar`); most of its advisories are fixed only in 8.x, which onnxruntime-node 1.21 does
not take, and `sharp` has no fix yet. ⚠️ Not `npm audit fix`: it also moves wrangler, the Vite
plugin and workerd to new versions. Both go once kokoro-js takes a newer transformers.js.

## Limits

Workers Free plan:

| Limit | Here |
| --- | --- |
| 100,000 Worker requests a day | the public pages and their files are served without running the Worker; the home and pricing pages make one request each for the plans (`/api/plans`). A page behind the sign-in is one request for the page and one or two for the API; a saved recording or a link one each |
| 10 ms CPU per request | a password hash is ~3.6 ms (40,000 PBKDF2 iterations) and no request does more than two; the admin's lists count, filter, sort and page in SQL |
| 25 MiB per file, 20,000 files a version | Kokoro's wasm is 20.6 MiB, the largest file |
| 5 cron triggers per account | **all five are Hoops'**. BounceReel has no cron, on purpose: an end date takes effect when it is read, and old throttle counters are cleared by the next write. Automatic publishing wakes with a Durable Object's alarm instead, which takes no cron trigger |
| Durable Objects: 100,000 requests and 13,000 GB-s a day, SQLite only, an alarm up to 15 minutes (read December 2026) | the publisher is one object; each alarm is a request, and it wakes a few times a turn (the turn, then a step every few seconds until each platform has the post): a few dozen a day. Past a daily limit, calls fail until midnight UTC; nothing is billed |
| D1: 5 M rows read, 100,000 written a day, 500 MB a database | a video is one row, a link one more; the Videos page reads the account's videos and links once a load; a sign-in reads and writes a handful |
| 100 MB per request body | a superadmin's recording goes up in parts of 32 MiB (a 90 s take is over 200 MB) and streams into R2. The same holds for a request out of the Worker (Cloudflare answers 413): YouTube gets the file in pieces of 64 MiB, TikTok in chunks of 40 MB, and Instagram fetches it through a sealed link, a response being of any size. None of it passes through the Worker's code, so it costs no CPU time ([video-library §7](./video-library.md#7-publishing-to-instagram-youtube-and-tiktok)) |
| R2: 10 GB stored, 1 M writes, 10 M reads a month free | a superadmin's recording leaves once it is posted on all three platforms, so the bucket holds what waits to be posted (a take of 90 s is some 225 MB: forty of them fill it); a take never posted everywhere goes after the Publishing page's days, 30 until set; that page shows what the bucket holds against the 10 GB, every file counted; past it R2 bills $0.015 a GB-month (on each day's peak; R2's pricing page, read December 2026), it does not stop; each part is one write, and so is each load of the Publishing page (a list of the recordings) |
| Resend free plan: 100 mails a day, 3,000 a month | a sign-up sends one (its welcome, with Google too), and one notice per superadmin once New member is turned on (the Emails page); a purchase one per superadmin once its notice is; forgot and the banner are throttled per address |

## Changelog

- 2026-10-19 - page created: Cloudflare deploy like Hoops, Access with the Worker's own
  token check, the isolation headers in production, noindex, releases, free-plan limits.
- 2026-10-20 - renamed before the first deploy: Worker and D1 database `bouncereel`, `bouncereel.vukcvetkovic.com`, the Access application BounceReel.
- 2026-10-20 - a public site on `bouncereel.com`: the Worker's own sign-in replaces Access, `SITE_URL` and `RESEND_API_KEY`, the pages behind the sign-in reach the Worker first, indexing split between public and private pages, the cut-over steps, `npm run admin`.
- 2026-10-21 - `/voice/*` (the home page's narrator clip) cached for a week, as the site's images.
- 2026-10-21 - `/gallery/*` (the home page's videos) cached for a week; Workers Assets' whole-file answer to a Range request, and why the home page plays its media from blob URLs.
- 2026-10-23 - `.nvmrc` pins Node 24.22.1, the Active LTS release with the October 2026 security fixes (a Brotli decoder RCE, TLS hostname checks) that 22.23.2 does not have.
- 2026-10-24 - the site goes on `bouncereel.vukcvetkovic.com` for now, kept out of search, mail from `bouncereel@vukcvetkovic.com` (verified in Resend for Hoops); the cut-over without Access (nothing was deployed before); the later move to the site's own domain in its own steps; `.gitignore` keeps the gallery's videos and drops `.DS_Store`.
- 2026-10-24 - Workers Builds runs `npm run deploy` (build command empty), so a release applies its migrations before the code goes live.
- 2026-11-07 - the site on `bouncereel.com`: `SITE_URL` and its custom domain, `bouncereel.vukcvetkovic.com` taken off the Worker (it was never used), `www` to the apex, mail from `hello@bouncereel.com` (Resend before the deploy, Email Routing for replies), the public pages indexed, the steps for a later change of address.
- 2026-11-07 - the R2 bucket `bouncereel` (`FILES`, profile pictures) made before the deploy; `GOOGLE_CLIENT_ID` and the secret `GOOGLE_CLIENT_SECRET` for Google sign-in, unused while it is off.
- 2026-11-24 - .npmrc skips onnxruntime-node's CUDA download: its 404 failed Workers Builds' `npm clean-install`, so release 1.2.8 never deployed.
- 2026-12-06 - Paddle's settings: `PADDLE_ENVIRONMENT` and `PADDLE_CHECKOUT_URL` in `vars`, the secrets `PADDLE_API_KEY` and `PADDLE_WEBHOOK_SECRET`; billing off until all four are set.
- 2026-12-06 - Instagram publishing's settings: `INSTAGRAM_ACCOUNT_ID` in `vars` and the secret `INSTAGRAM_TOKEN`; a superadmin's recordings under `clips/` in the bucket; `npm run cf-typegen` reads no `.env`.
- 2026-12-06 - `PADDLE_CLIENT_TOKEN` (the client-side token for the checkout page) in `vars` instead of `PADDLE_CHECKOUT_URL`; /checkout goes without cross-origin isolation (public/_headers).
- 2026-12-06 - a Content-Security-Policy on every page that limits nothing the site loads (`object-src 'none'; base-uri 'self'; frame-ancestors 'none'`), checked in the preview; the stricter policy to try as report-only first.
- 2026-12-06 - `tar` 7.5.24 (`npm update tar`); why `npm audit` stays red (Node-only code from kokoro-js) and why not `npm audit fix`.
- 2026-12-06 - migration 0017 (`mail_settings`, the Emails page's switches), applied by `npm run deploy` before the code; the notices to superadmins in Resend's daily count.
- 2026-12-06 - YouTube publishing's settings: `YOUTUBE_CLIENT_ID` in `vars`, the secrets `YOUTUBE_CLIENT_SECRET` and `YOUTUBE_REFRESH_TOKEN`.
- 2026-12-07 - TikTok publishing's settings: the secrets `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET` (sandbox until TikTok approves the app).
- 2026-12-07 - the 100 MB limit holds for requests out of the Worker too: how each platform gets a take over it.
- 2026-12-08 - migration 0020 (`site_settings`, the Publishing page's days), applied by `npm run deploy` before the code; R2's limit row follows the setting instead of a week.
- 2026-12-08 - R2's price past the free 10 GB ($0.015 a GB-month, on each day's peak) from its pricing page; each load of the Publishing page lists the bucket, one Class A operation.
- 2026-12-08 - R2's row: a recording leaves once posted everywhere, unposted takes after 30 days.
- 2026-12-08 - the `PUBLISHER` Durable Object (automatic publishing) and migration 0021, both applied by `npm run deploy`; Durable Objects' free limits.
- 2026-12-08 - `APP_ENVIRONMENT` in `vars` (`production`), `development` in `.env`: the app's environment, and automatic publishing sends for real in production alone.
- 2026-12-08 - the `INBOX` Durable Object (the inbox's live delivery, migration tag `v2`) and migration 0022, both applied by `npm run deploy`.
