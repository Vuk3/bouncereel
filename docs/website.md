# Website

The public site on `https://bouncereel.com` (`SITE_URL`), listed by search engines: which page is where, the parts the pages share,
the look, the home page and its live race, the images, speed, search engines, the words, and
the legal pages. Accounts, plans and the admin area are in
[accounts-and-billing](./accounts-and-billing.md); the studio is everywhere else.

| I need to change... | Touch |
| --- | --- |
| a page's words | its HTML file at the root: [index.html](../index.html), [pricing.html](../pricing.html), [games.html](../games.html), [signup.html](../signup.html), [login.html](../login.html), [forgot.html](../forgot.html), [reset.html](../reset.html), [verify.html](../verify.html), [terms.html](../terms.html), [privacy.html](../privacy.html), [refunds.html](../refunds.html), [contact.html](../contact.html), [checkout.html](../checkout.html), [404.html](../404.html) |
| the header, the footer, the shared head | [src/site/partials/](../src/site/partials/) (`header.html`, `footer.html`, `head.html`) |
| a new page | its HTML file, its line in `PAGES` in [vite.config.ts](../vite.config.ts), and its address in [public/sitemap.xml](../public/sitemap.xml) if search engines should list it (§7) |
| the look: colours, type, components | the design system: [src/ui/tokens.css](../src/ui/tokens.css) (every token, both themes, the faces) and [src/ui/base.css](../src/ui/base.css) (the parts), shown on `scripts/system.html` (§5); the public pages' own: [src/site/site.css](../src/site/site.css); the home page's alone: [src/site/home.css](../src/site/home.css), linked after it |
| the live race in the hero | [src/site/hero.ts](../src/site/hero.ts); when it loads: [src/site/home.ts](../src/site/home.ts), itself started by [src/site/home-start.ts](../src/site/home-start.ts) after the first paint (§6) |
| the live Arena Clash and Goal Rush in the hero, on /games, on the game pages and in How it works | [src/site/arena.ts](../src/site/arena.ts) `ArenaDemo`, [src/site/pitch.ts](../src/site/pitch.ts) `PitchDemo` (§4) |
| a game's own page | [games/ball-race.html](../games/ball-race.html), [games/arena-clash.html](../games/arena-clash.html), [games/goal-rush.html](../games/goal-rush.html); its phones and clips [src/site/game-page.ts](../src/site/game-page.ts) (§4, The game pages) |
| the recorded clips' player (home page, game pages) | [src/site/gallery.ts](../src/site/gallery.ts) `gallery`, `wholeFile`; the viewer a press opens: [src/site/viewer.ts](../src/site/viewer.ts), [viewer.css](../src/site/viewer.css) (§4) |
| the ball in every heading, and how the bands come in | §3, The ball; [src/site/ball.ts](../src/site/ball.ts), `.stop` in each page's HTML, its CSS in [site.css](../src/site/site.css) |
| the easings and durations every move uses | `--ease-*`, `--dur-*`, `--stagger` in [src/ui/tokens.css](../src/ui/tokens.css), read by scripts through [src/site/timing.ts](../src/site/timing.ts) (§3) |
| the home page's games as a scroll story (laptops) | [src/site/game-story.ts](../src/site/game-story.ts), [game-story.css](../src/site/game-story.css) (§4) |
| the home page's other motion: the headline landing, the crawl, the rolling numbers and prices, the reels of the dice, the light and the lift under a mouse, the reading along | §3; [src/site/home-motion.ts](../src/site/home-motion.ts), [src/site/roll.ts](../src/site/roll.ts), [src/site/reel.ts](../src/site/reel.ts), `followWords` in [home.ts](../src/site/home.ts), `.hero-title`, `.crawl`, `.roll` in [site.css](../src/site/site.css) |
| the scenes of "Made for the first second" | §4; [src/site/feed.ts](../src/site/feed.ts), `.scene` in [home.css](../src/site/home.css) |
| the header over the hero, the phone's bar and its "Send it to my computer", the end card's die | §4; [src/site/home-header.ts](../src/site/home-header.ts), [src/site/phone.ts](../src/site/phone.ts), [src/site/die.ts](../src/site/die.ts) |
| the pricing cards | [src/site/pricing.ts](../src/site/pricing.ts); what a plan includes, in words: `describeFeatures` in [shared/features.ts](../shared/features.ts) |
| the sign-in forms | [src/site/auth.ts](../src/site/auth.ts) |
| the hero's still frame, the looks, the share image | [scripts/stills.ts](../scripts/stills.ts) (section 5) |
| indexing: robots, noindex, the sitemap | `INDEXED` in [shared/site.ts](../shared/site.ts), [public/robots.txt](../public/robots.txt), [public/sitemap.xml](../public/sitemap.xml), [public/_headers](../public/_headers), `noindex` in a page's `site:head` line (§7) |
| BounceReel's own accounts (TikTok, Instagram, YouTube) | `SOCIAL` in [shared/site.ts](../shared/site.ts): the footer's marks, the follow cards under the gallery and `sameAs` in the home page's structured data all come from it (§2, §4, §7) |
| an old address that moved | [public/_redirects](../public/_redirects) |
| the newsletter's footer form, the sign-up page's box, the newsletter page | `#footer-news` in [partials/footer.html](../src/site/partials/footer.html) and [chrome.ts](../src/site/chrome.ts), `#news` in [signup.html](../signup.html) and [auth.ts](../src/site/auth.ts), [newsletter.html](../newsletter.html) and [src/site/newsletter.ts](../src/site/newsletter.ts); how the list works: [accounts-and-billing §13](./accounts-and-billing.md#13-the-newsletter) |
| the contact address, the canonical origin, who runs the site (the legal pages) | [shared/site.ts](../shared/site.ts) `CONTACT_EMAIL`, `SITE_URL`, `OPERATOR_NAME`, `OPERATOR_PLACE` |
| a game's icon, its card on the home page and its band on /games | [public/games/](../public/games/) `<id>.svg` (written into a page by `<!-- game:icon <id> -->`), `.gcard` (played by [src/site/game-cards.ts](../src/site/game-cards.ts)) and `.game-band` in [site.css](../src/site/site.css), which plans make it `fillGamePlans` in [src/site/pricing.ts](../src/site/pricing.ts) (§4) |
| the home-screen apps (the site's, the admin's) | [public/site.webmanifest](../public/site.webmanifest), [public/admin.webmanifest](../public/admin.webmanifest), linked by [src/site/partials/head.html](../src/site/partials/head.html) and [admin.html](../admin.html) (§2) |
| the logo | [public/mark.svg](../public/mark.svg) (`.mark` in site.css, `.logo` in src/style.css), [public/favicon.svg](../public/favicon.svg) and the PNG icons drawn from it (§5); on a canvas `drawMark` in [src/render/draw.ts](../src/render/draw.ts) |

## 1. Pages and addresses

A multi-page site with no framework and no SPA fallback: every page is one HTML file built by
Vite, and its address is the file's path without `.html` (Workers Assets'
`auto-trailing-slash`: `/pricing` is `pricing.html`, `/app/videos` is `app/videos.html`).
**Tokens go in the query string**, never in a path segment (`/reset?token=…`).

| Address | Who | File |
| --- | --- | --- |
| `/` | everyone | [index.html](../index.html) |
| `/pricing` | everyone | [pricing.html](../pricing.html) |
| `/games` | everyone | [games.html](../games.html): the games, a section each with the game playing |
| `/games/ball-race`, `/games/arena-clash`, `/games/goal-rush` | everyone | [games/](../games/): a page each game, everything about it (§4, The game pages) |
| `/signup`, `/login` | signed out (the Worker sends a signed-in visitor on) | [signup.html](../signup.html), [login.html](../login.html) |
| `/forgot`, `/reset?token=`, `/verify?token=` | everyone | [forgot.html](../forgot.html), [reset.html](../reset.html), [verify.html](../verify.html) |
| `/terms`, `/privacy`, `/refunds` | everyone | the three legal pages |
| `/contact` | everyone | [contact.html](../contact.html): the address to write to (§4, The contact page) |
| `/newsletter?unsubscribe=` or `?confirm=` | everyone (not listed: noindex) | [newsletter.html](../newsletter.html): where the newsletter's mails lead; it asks before it unsubscribes, and confirms at once ([accounts-and-billing §13](./accounts-and-billing.md#13-the-newsletter)) |
| `/checkout?_ptxn=` | everyone (not listed: noindex) | [checkout.html](../checkout.html): where the purchase stands (three steps, the state's colour, the way on) under Paddle's checkout, for a payment begun on the plans or linked from Paddle's mails; the one page without cross-origin isolation ([accounts-and-billing §11](./accounts-and-billing.md#11-payments-paddle)) |
| `/app` | signed in | [app.html](../app.html), the studio |
| `/app/videos` | signed in | [app/videos.html](../app/videos.html), the Videos page |
| `/account` | signed in | [account.html](../account.html) |
| `/admin`, `/admin/users`, `/admin/user?id=`, `/admin/plans`, `/admin/log` | superadmins | [admin.html](../admin.html), [admin/](../admin/) |

Who may see a page is decided by the Worker before it is served
([accounts-and-billing](./accounts-and-billing.md#5-the-session-check)). A path that matches no
file gets [404.html](../404.html) with a 404 status (`not_found_handling: "404-page"`).
`/dashboard`, the Videos page's old address, is a 301 to `/app/videos`
([public/_redirects](../public/_redirects)).

**Every page sends the cross-origin isolation headers** ([public/_headers](../public/_headers)),
the public ones too: the studio needs them for Kokoro, and with them on every page a link
between the site and the studio never needs a full reload to change context. So **no page may
embed a third-party iframe or depend on a popup**; `X-Frame-Options: DENY` keeps the site from
being framed itself.

## 2. The shared parts

The public pages are complete HTML when they leave the server, for crawlers and for the first
paint. Their shared parts are written in at build time (and on every request in dev) by a small
plugin in [vite.config.ts](../vite.config.ts), `sitePartials`, from
[src/site/partials/](../src/site/partials/):

| Placeholder | Becomes |
| --- | --- |
| `<!-- site:head /path -->` | charset, viewport, the canonical URL (`SITE_URL` + the path), Open Graph and Twitter tags built from the page's own `<title>` and `<meta name="description">`, the browser bar's colour (§3), the icons (§5), the sitemap link, the font preload, the boot script, the stylesheet. `<!-- site:head /path noindex -->` adds a robots `noindex` |
| `<!-- site:header -->`, `<!-- site:footer -->` | the header (Pricing, Sign in, Start free / Open studio, the theme toggle, and signed in the account's round picture with its menu) and the footer (the plans, the legal pages, the contact page and address) |
| `<!-- app:head -->`, `<!-- app:theme -->`, `<!-- admin:nav -->` | the same for the account page and the admin area, which use the studio's stylesheet |
| `data-signups="open\|closed"`, `data-google="on\|off"` on an element | one of the two versions of a place that depends on a switch in shared/site.ts (`SIGNUPS_OPEN`, `GOOGLE_LOGIN`): the build keeps the side the switch names, without the attribute, and drops the other, again until nothing changes, so a pair inside a kept one is picked too (`pairs()`). Sign-ups: the header, the footer, the hero and the close, /login and /signup (its title, description, section and script); Google: the "Continue with Google" button on /login and the open side of /signup, and the privacy page's lines on Google and its cookie. A marked element must not contain an element of its own tag. What each side says: [accounts-and-billing](./accounts-and-billing.md#closing-sign-ups) |
| `<!-- site:social -->`, `<!-- site:follow -->`, `<!-- site:marks -->`, `%SAME_AS%` | BounceReel's accounts, from `SOCIAL` in [shared/site.ts](../shared/site.ts): the footer's row of round marks (each named "BounceReel on …" for a screen reader), the home page's three follow cards, the bare marks of its library scene (§4), and the JSON list of their addresses. Each opens in a new tab with `rel="me"`. The marks are the networks' logos from Simple Icons 16.36 (CC0), inline in the text's colour |
| `%CONTACT_EMAIL%`, `%SITE_URL%`, `%SITE_HOST%`, `%OPERATOR_NAME%`, `%OPERATOR_PLACE%` | the constants in [shared/site.ts](../shared/site.ts) (`%SITE_HOST%` is the address without `https://`, as the legal pages name the site) |

**The boot script** in the head runs before first paint: a saved dark theme
(`bouncereel:theme`, shared with the studio, [src/ui/theme.ts](../src/ui/theme.ts)), and the
signed-in hint (`br_hint`, [accounts-and-billing](./accounts-and-billing.md#2-sessions-and-cookies)),
which sets `html[data-member]`: CSS then shows the elements marked `data-member` ("Open
studio", the account's picture) instead of those marked `data-guest`. No request is made to know
it, so a visitor from a link in a bio costs the Worker nothing; only a page with the hint asks for
the account, once (`memberAccount` in [src/session.ts](../src/session.ts)), for its menu and the
plans' "Your plan". A hint whose session has ended (401) is cleared there, with the signed-in look,
so the next page does not ask. With the hint, a superadmin's plan preview
(`br_preview`, [accounts-and-billing](./accounts-and-billing.md#previewing-a-plan)) sets
`html[data-preview]`, which draws the preview's frame ([src/ui/preview.css](../src/ui/preview.css),
imported first by site.css as by the studio's sheet).

Every public page loads [src/site/chrome.ts](../src/site/chrome.ts) (the theme toggle, the
account's menu, and during a plan preview its tab), and its own script where it has one.

**The account's menu** (`accountMenu` in chrome.ts): signed in, the header's right end is the
account's round picture (its initials on a colour where it has none, `avatar` in
[src/ui/avatar.ts](../src/ui/avatar.ts)) in a ring of the race's violet, an empty round until the
account arrives so the header does not shift. A press opens a popover under it: who is signed in on
the race's tint (the picture, the name, the address, and the plan on the race's deep violet, or
"Superadmin" on the yellow, or the plan a superadmin previews), then Studio, Your videos, Account,
Admin for a superadmin, and Sign out (`logout` in src/session.ts: this browser's settings for the
account go, and the home page). Outside it or Escape closes it (the browser's popover). Without a
popover (an old browser) the picture stays a link to the account page.

**A phone's menu** (to 760 px): the header keeps the name, the theme, the account's picture when
signed in, and a menu button at its right (two bars that cross into a close mark). It opens the
links under the header on the race's deep violet: Games, How it works, Pricing and Sign in, a line
each in big white words, then Start free (or Open studio) yellow and full width (`#site-nav` in
[partials/header.html](../src/site/partials/header.html), opened by [chrome.ts](../src/site/chrome.ts)).
A link followed, Escape, a tap outside it or a window grown past a phone's closes it. On a phone the
header's name, theme, picture and menu are each a 44 px target, 8 px apart.

**The newsletter's form** sits under the accounts in the footer, on every public page: what it is (news
of new games, features and more, with no promise of how often), the address and Subscribe on one line, and under them
what happened or "Unsubscribe anytime" with the privacy policy's line on it
([accounts-and-billing §13](./accounts-and-billing.md#13-the-newsletter)).

**The footer on a phone** (to 760 px) is one screen: the name with the three accounts across from
it, what BounceReel makes under them, then each column as a row (its name on the left, its links
wrapping on the right, each link a 44 px line 8 px from the next). The page's last band runs into
it with no gap of plain page between them.

**Two home-screen apps.** Every public page's head names
[public/site.webmanifest](../public/site.webmanifest) ("BounceReel", opening on the home page),
and [admin.html](../admin.html) names [public/admin.webmanifest](../public/admin.webmanifest)
("BounceReel admin", "BR admin" under the icon, opening on `/admin`; [accounts-and-billing](./accounts-and-billing.md#9-the-admin-area)).
Each has its own `id`, so a phone keeps them as two apps; both have the scope `/`, so signing in
(/login, Google's return) stays inside the app. Standalone, the icons drawn for them (§5), and
`apple-mobile-web-app-title` for the name iOS offers. Each HTML names its manifest itself, as
Safari reads only that (Hoops learned it: a manifest swapped by script reached no iPhone). The
admin's is outside `/admin` on purpose: a browser fetches a manifest without the session cookie,
and under `/admin` it would get the login redirect. No service worker: a page that loads is
always the latest build, and none is needed to install. ⚠️ An iPhone's home-screen app keeps its
own cookies, so it signs in once on its own; Google's sign-in, which leaves the site, may not
come back into it there, and the password does.

## 3. The look

**One wide heavy typeface, and colour from the games in large planes.** BounceReel makes
game videos for Shorts, TikTok and Reels, for short-form creators who post every day and do not
want to edit (faceless football and sports pages, flag and country rivalry pages, number and
simulation pages); they arrive on a phone and make the videos on a computer. The videos are loud
(saturated balls, flags and kits, heavy rounded capitals, scoreboards), and the site is the network
around those programmes: the games playing live as the thing to look at, each game owning one
colour, like a channel, and a bouncing ball, the one from the mark, that runs through the page
(below).

A rule about how the site looks or moves is here because it keeps the site fast, usable by
everyone, honest, or safe for the owner's data. What is only taste is his to change, and no page
of these docs holds it as a rule.

- **The system** is two sheets: [src/ui/tokens.css](../src/ui/tokens.css) (every colour in both
  themes, the type scale, space, radii, shadows and motion, at zero specificity) and
  [src/ui/base.css](../src/ui/base.css) (the parts: buttons, text link, status tag, theme toggle,
  fields, check and radio, switch, slider, segmented control, panel, tag, notice).
  [site.css](../src/site/site.css) imports base.css; the studio's and the console's sheets import
  the tokens. A page drawn in the system carries `.rd` on its body, which sets its lettering,
  colours and plain elements: every public page and sign-in page does. `scripts/system.html`
  (built with `STILLS=1`) shows every part in both themes.
- **Colour in planes** (the owner's colour passes: white alone read as empty next to the videos):
  the page is a rhythm of grounds, and no band is the white "paper". The hero is the deep field of
  the game on air (`--race-deep` #2b1680, `--arena-deep` #07335a, `--rush-deep` #0b4a2a; `data-air`
  on `.home-hero`, set by home.ts at the cut, eases the colour with the screen's slide), each with a
  faint texture from its video (the race's layers, the arena's fans of strings, the pitch's mown
  stripes), the screen in the light of its game (a round of its colour and the rings of its arena)
  and a finish line along its foot. Quiet bands take a game's light tint (`--race-tint`,
  `--arena-tint`, `--rush-tint`; `.band-tint`, its game from `data-game`, out to the screen's
  edges): the home page's games under 1024 px and the plans (the race's), the questions (the
  pitch's), the sign-in pages (the race's). On a laptop the games are their scroll story, each
  game's deep field in turn (§4). The mini studio sits on the night (`--night` #0d0b26,
  `.band-night`); the recordings on the arena's sky itself (`--arena` #0ea5e9, `.band-sky`: ink on
  it, 7.6:1, the muted words 5.2:1; at night the arena's deep field); "Made for the first second"
  on the videos' question yellow (`--sun` #ffd23f, `.band-sun`, a dark amber at night); each plan
  card a tile in its plan's colour on its own ground (lilac and the arena's blue on paper, the race's
  violet on its deep violet for the recommended one, the night edged in yellow; §4); **the end card**
  the whole band on every page, edge to edge, deep violet in the light of the three games with a
  finish line along its foot where the footer's night takes over (the home page's under three layers
  in the games' colours); the footer on the night. On a deep field (`.deep` in base.css) words are
  white and the way forward is the yellow; on the yellow and the sky they are ink. White stays only
  on the legal pages, where reading is all there is.
- **The paper and ink.** Paper `#ffffff` and ink `#000000`, greys for surfaces (`--surface`, `--surface-2`)
  and secondary text (`--muted`, 6.1:1); the night theme is true black with white ink, the arena's
  and the pitch's own stage, so a screen melts into the page. **Each game owns a colour**: Ball
  Race violet (`--race`), Arena Clash sky (`--arena`), Goal Rush green (`--rush`), with a darker
  `-text` of each for words on the page. **One red** (`--rec`) is what is live or recording.
- **The values** (light / night, contrast against the page): `--ink` #000000 / #ffffff (21:1),
  `--text` #26272c / #e6e7ea, `--muted` #5e626b / #a2a6ae (6.1 / 8.6:1), `--faint` #8b8f98 /
  #6e727a (never alone for meaning), `--line` #e3e4e8 / #26272c (decorative), `--field-line`
  #8e929b / #5a5d64 (a control's edge, 3.1 / 3.2:1), `--focus` #6a3df0 / #a98bff, `--rec` #d91f1a
  (white on it 5.1:1; #ff453a as a dot at night), `--race` #7c4dff / #9b7bff, `--arena` #0ea5e9 /
  #38bdf8 (marks only by day; words in `--arena-text` #0369a1, 5.9:1), `--rush` #16a34a / #22c55e.
  The type scale runs display 36 → 72 px, h1 36 → 64, h2 30 → 52, h3 20 → 24, lede 17 → 22, body
  17, interface 15, small 14; space on a 4 px base (sections 64 → 128 px apart).
- **Type: BounceReel Sans** for everything (Mona Sans, SIL OFL, instanced and renamed:
  [public/fonts/README.md](../public/fonts/README.md)). Width is the hierarchy: headings wide
  (112 %) and heavy (820–860), text at normal width (420, 17 px). Sentence case. Tabular figures only where figures line up or change in place (tables,
  timers). **Rubik** is the videos' lettering: in the canvases, and where a scene draws a video's own
  words (§4).
- **Shapes by what a thing is**: a screen (a video, live or recorded) 20 px corners, a panel 18, a
  control 12, a tag round. A screen in the light theme has one long shadow, in the night one a 1 px
  edge; on the home page a card under a mouse lifts off the page on a deeper one.
- **Actions**: one primary (ink) button a screen, an outline for the rest, words underlined
  (`.text-link`); the plans are the exception, each way in filled in its own plan's colours. On the
  home page the header's way in is the hero's yellow. What cannot be had yet is said as a state, not
  shown as a dead button: the "Coming soon" tag (`.status-tag`) while sign-ups are closed, a status
  on a plan card.
- **Bands**: a public page is a column of `.band` sections, each opening on `.band-head` (a wide
  heavy heading on the left and a line under it) inside `.band-inner` (the page's measure, 90rem
  at most, 16–64 px gutters); `.band-first` starts closer under the header, `.band-close` holds the
  end card.
- **The mark** ([public/mark.svg](../public/mark.svg)): the violet ball with a fading comet trail,
  falling onto three sky-blue layers, the top one broken: the video's own picture in one shape.
  It sits before the name in the header, the footer, the studio and the admin area; the favicon is
  the same mark on an ink tile, so it reads on any tab.

The phone's browser bar takes the page's colour (`<meta name="theme-color">` in every head:
`#ffffff` and `#000000` on every page: the system's `--bg` on the public pages, style.css's
`--paper` behind the sign-in), from its `data-light` and `data-dark`: the head's
boot script sets it before first paint, and the theme toggle with the theme
([src/ui/theme.ts](../src/ui/theme.ts)). On the home page it follows the header (§4): the hero's
colour while the header is over it, then the page's. ⚠️ It repeats those tokens, in the head and in
[home-header.ts](../src/site/home-header.ts), and has to change with them.

**The sign-in pages** (signup, login, forgot, reset, verify) are one band each, on the race's tint,
the headline's words landing: the form in a
narrow column (the system's fields and one wide primary button), the other ways (sign in, start
free, forgot) as text links, an error or a confirmation as a line on its state's colour, and a frame
of a game: beside the form on a laptop, and on a phone under it, its top rising out of a card of the
game's deep colour (`.auth-show`, 200 px tall; a lazy image, as it is under the form). Both sides of each switch are drawn: /signup closed is a "Sign-ups closed" tag, "Coming soon"
and See how it works; Google's button ("Continue with Google", its own mark on a neutral button)
and the "or with your email" line come only with `GOOGLE_LOGIN`.

Mobile first: one column, the header's links behind its menu on a phone (§2). Nothing scrolls the
page sideways at 360 px: a row to swipe (the game cards, the gallery, the plans, a game page's
moments) scrolls inside itself, out to the screen's edges, the next card's edge showing; no table
scrolls sideways. **A row scrolls sideways only** (`overflow: auto hidden`): with an `overflow-x` of
its own alone its `overflow-y` computes to `auto`, and anything reaching past its foot makes it
scroll up and down under a finger, so a phone moves the row, not the page, and the cards slide up
over an empty field (the game cards did, under their waiting drums). A plain
band just before a coloured one keeps the section's space at its foot, so its last thing does not
sit on the colour's edge.

**Phones** (to 760 px; the rules are in the "Phones" blocks at the end of site.css, console.css
and style.css, so nothing wider changes). What a phone page holds to, checked at 360×780,
375×667, 390×844, 393×659, 412×915 and 430×932 in both themes and in Chrome's and Safari's engines:
every target a finger presses is 44 × 44 px at least and 8 px from the next (the parts of one
segmented control or tab list touch, as one control does), no text under 12 px, nothing past the
screen's edge, no box that scrolls up and down inside the page, nothing under a sticky bar at the
page's end or a link's target, and no layout shift. A key unit (a game, a plan, a form) fits one
screen of 390 × 659 less the header and the bar; no section takes three. Where a page repeats on a
phone what the band under it says, the sentence is marked `.phone-cut` and a phone leaves it out
(the game pages' and /games' ledes).
Focus is a visible 2 px ring in `--focus` (white or ink on the ink cards). Under
`prefers-reduced-motion`, nothing moves by itself, and every control still works.

**Motion is taken from the videos**: balls fall and break layers, scoreboards roll, a narrator reads,
a story's bars fill. What keeps it good for a visitor: **transform and opacity only**, so nothing
moves around it (CLS 0) and the compositor runs it, not the main thread the engines share;
**nothing runs off screen or in a hidden tab**; nothing moves by itself under
`prefers-reduced-motion`; and what a script hides to bring it in, only that script hides, so without
one everything is there.

**One set of easings and durations** ([src/ui/tokens.css](../src/ui/tokens.css)): `--ease-out`
(what answers a press, a part coming in), `--ease-cut` (a move from place to place: the cut, the
viewer's grow), `--ease-pop` (the videos' easeOutBack, `cubic-bezier(0.34, 1.56, 0.64, 1)`: a word
landing, a heading's hop, a drum stopping, a disc landing), `--ease-fall` and `--ease-rise`
(gravity, exactly quadratic), and `--dur-press` 120 ms, `--dur-ui` 220, `--dur-land` 520,
`--dur-enter` 560 with `--stagger` 60 between parts, `--dur-cut` 640. The scripts read the same values
([timing.ts](../src/site/timing.ts): `EASE`, `DUR`), so a move made by CSS or the Web Animations API
lands the same way.

**No animation library**: CSS, and the browser's Web Animations API where a script must say what
moves, do it all, the two moves CSS alone does badly included. The home page's games played through
by the scroll ([game-story.ts](../src/site/game-story.ts)): the story reads the scroll itself, once a
frame while the page scrolls and only with the story within a window of the screen, sets the
channels' bars and the drifting name from it, caught up in a third of a second and eased out (a
cubic), and cuts from game to game with `element.animate`. A recording growing from its card into
the viewer and back ([viewer.ts](../src/site/viewer.ts)): a FLIP, its place read before and after it
moves, and a transform between the two animated away (or, to close, towards the card). Both run on
the tokens' easings and durations, so they land as the CSS moves do. **Nothing runs while nothing
moves**: measured, no frame asked for in 3 s of a page standing still on the story. **No pin**: a
band that holds is CSS `sticky`, since a wrapped or transformed band would cut the heading's ball
(below). Why no library: what the site asks of one the browser does itself, and GSAP's ScrollTrigger
(3.15), enabled, keeps a requestAnimationFrame going every frame and checks the page every 250 ms,
and turned off and on again leaves listeners behind on every enable and lays the whole page out at
the start of every scroll.

The home page's, and where the other public pages share it:

| What | Where | Set off by | How |
| --- | --- | --- | --- |
| the landing | the hero's headline; every page's headline (`.lands`: /games, the game pages, /pricing, /contact, the sign-in pages, 404) | the page loading | its words land one after another as the videos' balls land on their layers: each drops 0.42 em and settles past the line with `--ease-pop`, 55 ms apart, under a second in all; the lede, the way in and the note come up as the last words land. CSS keyframes on a span a word (`.w`, in the HTML), so it waits for no script and ends with every word in place without one; the screen beside it, the LCP, is there from the start |
| the screen lands | the hero's screen and its light | the page loading | the screen drops 36 px and settles with the pop (translate and scale only: the still in it stays the LCP), the light of its game opening behind it; the channels come in from the side one after another, the dice after them |
| the shine | the hero's Start free | the headline landed, and a mouse over it | a band of light crosses the yellow (a pseudo-element's translate); the button stands in its own yellow glow |
| the lean | the hero's screen | a mouse over the hero | the screen leans a few degrees towards it in perspective (its transform, set once a frame, eased by CSS; [home-motion.ts](../src/site/home-motion.ts) `leanScreen`); straight again when the mouse leaves; a mouse's alone |
| the ball | every section's heading on the home page, /games, the game pages, /pricing and /contact | the heading coming into view, the first time | its full stop falls from the top of the window, bounces and settles; the words hop and the band's content drops in after it (below) |
| the cut | the hero's screen | the game on air starting its next video, a channel pressed, or the dice's new matchup | slides up to the next game, or the new matchup, `--dur-cut`, `--ease-cut` (§4) |
| the story | the home page's games, from 1024 px | the scroll, through the band | the stage holds under the header while the scroll walks through the three games: the phone cuts from one to the next as the hero's screen does (down when the scroll goes back), the game's words come in part after part, its numbers turn on the drums from the last game's, the disc of its colour lands under the phone, the field behind takes its deep colour (opacity), its name drifts huge and faint across the foot, and the channels' bars fill with the scroll, catching it up in a third of a second. The script reads the scroll, CSS `sticky` holds (§4) |
| the roll | Roll a new matchup, Roll the dice, the end card's die | a press (the end card's also once, on arrival) | the die on the button hops and turns over twice; the matchup's names spin in on reels, past others the game plays (from the crawl), and come to rest a little over and back ([reel.ts](../src/site/reel.ts)) |
| live | the hero | always | the red dot by "Playing live in your browser" breathes (2 s) |
| the crawl | the hero's foot | always, while it is seen | matchups the three games really play run past as a channel's news crawl does (§4); a CSS animation over two copies of the list, the second made by the script; it rests under a mouse, on its Pause (a checkbox) and while off screen or the tab is hidden (`data-rest`) |
| the stories | the game cards | their phones coming into view | the three play together (in the story, the one on air): nine seconds of a recording each, its bars and the lit rule following the clip (§4) |
| the scoreboard | the game cards' numbers; /games' and the game pages' numbers | a list's numbers coming fully into view, the first time (a game page's head: as its name lands) | they roll up from zero on drums, digit by digit, the last digit a whole round more, 1.1 s; a list already in view when the page opens keeps its numbers ([roll.ts](../src/site/roll.ts) `rollInView`) |
| the scenes | "Made for the first second" | the stage coming into view | a short scene of the line on it, looping, the six lines in turn (§4) |
| the viewer | the recordings (home page, game pages) | a press on one, then Close, Escape or a press outside | the recording grows from its card into a large player over the page with its controls, and shrinks back into its card (a FLIP: transform only, from the top layer, which nothing clips); the night fades in under it (§4) |
| the light | the game cards, the end card | a mouse moving over one | a soft round of white follows the pointer (`.light`, a box cut to the card's corners, its round moved by `translate`, set once a frame); a mouse's alone |
| the lift | the game cards, the plan cards, the recordings, the follow cards, /games' channels, the other games' cards, the contact cards, the primary buttons, on every public page | a mouse over one; a finger on one | under a mouse a card rises 6 px, a deeper shadow fading in under it (its own layer's opacity), a button rises 2 px with a small bounce and still gives under the press; under a finger a card gives (scale 0.98) while pressed |
| reading along | the narrator's opening | its voice playing, or its turn on the stage | the words still to come dim and each lights as it is said (opacity; `OPENING_AT` in home.ts, measured on the file, §5), in silence until its sound is pressed; stopped, the quote is whole |
| the price | the plan cards (here and on /pricing) | Yearly / Monthly pressed | each price that changes rolls on drums to the new one, down to the year's and up to the month's ([pricing.ts](../src/site/pricing.ts) `draw`) |
| the confetti | the end card | its ball breaking the last layer | the winner card's confetti, in the games' colours and the yellow, bursts up out of the hole and falls past the words |
| answers | everywhere | a press | a button presses (scale 0.98); a segment's mark moves (Yearly / Monthly's thumb slides); a question opens to its height (`::details-content`, where the browser can) and its plus turns into a cross (`--ease-pop`); the narrator's wave moves while the opening plays; a link within the page glides there |

**The ball** ([ball.ts](../src/site/ball.ts)) is the site's signature: the mark's ball, met again in
every heading of the home page, /games, the game pages, /pricing and /contact (each page's script
starts it). Each heading's full stop (`.stop` in the HTML, round the last word with `.nb`) is one,
yellow on a deep field and violet elsewhere; a heading that is a name (a game's) has no full stop and
no ball, and its band's content comes in as the band comes into view. The first time a heading comes
into view its ball falls from the top of the window, 28 px across with a short trail, bounces twice
with a squash, and shrinks to the full stop as it lands; one gravity for every height (18 ms × √px),
so a longer fall takes longer. **Where it first hits**, the heading's words hop, the nearest first,
with `--ease-pop`, and the band's content (`CONTENT`: the game cards, the recordings, the lines, the
plans, the questions, /games' channels and bands, a game page's moments, rules and cards, the
contact cards…) drops in, `--stagger` apart, from 26 px over its place with the pop. Once only: what
is in view as the page opens, or passed on the way to a link's target, is simply there; a page's
first heading drops its ball once its words have landed.

- **The hero's is the first**: it falls once the headline has landed and stays its full stop as the
  page scrolls, as every other does: a ball that fell on past the hero would land nowhere.
- **The end card's breaks the three layers** along the card's top (`.close-bars`) on its way down, as
  a ball does in a Ball Race: a bounce on each, shards of its colour, two ragged ends left either
  side of the hole, and the confetti.
- **It cannot be misplaced**: it sits inside its heading, sized and placed in the heading's own ems,
  and only its flight is measured, once, as it starts. No band clips it (the end card and the game
  cards cut nothing: what needs a clip inside them has its own box; `main` clips only sideways, with
  `overflow-x: clip`, which makes no scroll box), and in flight it is over the header. ⚠️ An ancestor
  that clips or makes a stacking context (a `transform`, an `overflow`, `position: sticky`) would cut
  it or put it behind the next band: that is why the games' story holds its stage, not the band with
  its heading.
- **The plain full stop is always in the text**, see-through under the ball: it is what a screen
  reader reads, and what shows without a script and under reduced motion.

**The drums** ([roll.ts](../src/site/roll.ts) `drums`): each digit that changes turns on a column
of digits, clipped to its line by a window of its own (`.roll-win`, out of flow, half an em wider
each side), with the same easeOutBack; the real digits stay in place,
see-through, so the width is the final number's from the first frame, and a screen reader reads the
number whole from a hidden copy. When they stop, the plain text is back. The dice's reels hold their
place the same way. ⚠️ The window clips, not the digit: a `clip-path` on it leaves the column (up to
twenty lines, waiting on zero below its number) in the scrollable area of whatever holds it, and an
`overflow` on the inline-block moves its baseline in Safari.

**A link within the page** glides, and stops with its band's edge under the sticky header
(`scroll-padding-top`). Gliding starts once the page has loaded (`data-glide`), so an address with a
`#` from another page lands at once, and again when the plans have arrived over it, unless the
visitor has moved; one that names an answer (`/#browsers`) opens it.

Under reduced motion none of it moves by itself: the hero's channels and a rolled matchup swap in
place, the headline and the headings are simply there with their full stops, the screen stands
straight, the crawl stands and scrolls by hand (no Pause), the numbers, names and prices are simply
the new ones, the games are the row of cards (no story), which keep their stills (a rule pressed
shows its own), the end card's layers stand whole, the scenes are pictures of where they end, the
engines stay still frames until a press asks for one, the gallery's videos start only on their button
and the viewer opens and closes in place. The light still follows a mouse and the opening's words
still light with the voice: both answer the visitor.

## 4. The home page

In order, eight bands (about eleven phone screens at 390 px):

1. **The hero**: the headline **"Make game videos for Shorts, TikTok and Reels."** (§3; pairs of words
   stay together, so none stands alone on a line), a line ("Ball races, flag battles and football
   derbies, balanced to end on time. Press Record, post the MP4."), the one primary button (Start
   free, in the yellow's own light and larger on a laptop; while sign-ups are closed See how it works
   with a "Coming soon" tag; signed in Open studio), "Free to start. Records in Chrome, Edge or Brave
   on a computer." with its Why, and **one large screen playing the games live**, as tall as the
   window leaves on a laptop, in the light of the game on air (`.screen-glow`: a round of its colour
   and the rings of its arena, a layer a game crossing as the cut does), with **the three games as
   channels** beside it (icon, name, what it plays, the one on air marked in its colour) and a dice
   for the one on air. Along its foot, over the finish line, **the crawl** (below). On a phone the
   block that says videos are recorded on a computer comes under the screen and the channels, so the
   whole game is on the first screen (below).
2. **The games** (`#games`, "Three games, a new matchup every roll."): a card a game (below), its
   numbers rolling up as they come into view; on a laptop, **the scroll story** (below). Under them,
   one dimmed line for the game still being made: its icon, "Mega Merge" and "A fourth game, coming
   soon to Champion" (`.game-soon`, home.css): no card, phone or page until it is released
   ([mega-merge](./mega-merge.md#8-releasing-it)).
3. **How it works** (`#how`, "Roll it. Set it. Record it."): a small working studio (below).
4. **The gallery** (`#gallery`, "Straight from the studio."), on the arena's sky: nine recordings in
   a row, each opening large on a press (**the viewer**, below), and where BounceReel posts its own.
5. **Made for the first second** (`#feed`): six lines of what keeps people watching, beside a stage
   that plays a scene of each (below).
6. **The plans** (`#pricing`, "Free to start."): the cards from `GET /api/plans` (below), their
   prices rolling to the new amount when Yearly / Monthly changes, and a link to compare them on
   /pricing.
7. **The questions** (`#faq`, "Questions, answered."), on the pitch's tint: six, the objections
   first: which browsers (`#browsers`), the watermark, posting and earning with the videos (the
   terms, §8), editing, choosing who wins, cancelling; the heading and the address beside them on a
   laptop.
8. **The end card**, the whole band: "Your first video is one roll away." as large as the hero's
   headline, on the race's deep violet in the light of the three games, the one way in again on each
   side of the switch, larger and in its own light, under the three layers its ball breaks (with the
   winner card's confetti, §3), a finish line along its foot into the footer, and **a die**: a cube
   in CSS 3D (`.die` in [home.css](../src/site/home.css), [die.ts](../src/site/die.ts)) that rolls
   once as the visitor arrives and again on a press, each roll showing a matchup from the crawl's
   list, so what it says is always one the games play.

**The header over the hero** ([home-header.ts](../src/site/home-header.ts), the home page's alone):
clear, with white words, on the hero's field; the hero's colour under it once the page has scrolled,
following the game on air, so what goes by beneath does not show through; the page's, with its line,
once the hero has passed. Two observers set it (`data-scrolled`, `data-past`, `data-air`), and the
browser bar takes the same colours (`theme-color`; the first one is set in index.html's head).
Without a script it stays at the top of the hero and does not stick.

**A phone** (to 760 px): visitors come from a video on one, and recording needs a computer. So under
the hero's button a block says "You record on a computer", with its Why and **Send it to my
computer** ([phone.ts](../src/site/phone.ts)): the phone's own share sheet with the site's address
(the page's canonical one), or, where there is none, the address copied and "Link copied" on the
button. Nothing is sent to us. Once the hero's buttons are out of view **a bar along the bottom** has
the way in (each side of the switch) and the same button; it goes while the plans' cards or the end
card are in view, under an open menu and under the payment dock's card, the dock's pill stands on
it, and it clears the home bar (`env(safe-area-inset-bottom)`) and a plan preview's tab.

**The crawl** (`.crawl` in [index.html](../index.html) and [site.css](../src/site/site.css), looped
by [home-motion.ts](../src/site/home-motion.ts)): along the hero's foot, on a shade of its field,
matchups the three games really play run past as a channel's news crawl does, each after its game's
icon: the hero's classics (Fibonacci vs Slow Factorial, Doubling vs Fibonacci…), the arena's
showcases named as `describeBattle` names them and the big rivalries as `describeMatch` does,
taking turns. Written in the page, so a change to `CLASSICS`, `SHOWCASES` or a derby's name is a
change here too; nothing in it is invented. The script adds a second copy, hidden from screen
readers, and the two loop (110 s round); a Pause (a checkbox, its round at the right) stops it,
and a mouse over it rests it. On a laptop it sits on the first screen: the hero's screen gives up
its 59 px (`--screen-h`). The icons load lazily, so they never race the still for the line.

**A game card** (`.gcard` in [site.css](../src/site/site.css), played by
[src/site/game-cards.ts](../src/site/game-cards.ts)) is the game's deep field (`--game-deep`) with
a texture from its video (the race's layers, the arena's fan of strings, the pitch's mown stripes).
On it a phone (260 px wide at 1440) plays nine seconds of a real recording on a loop, three moments
of three seconds as a story has them (`public/gallery/<id>-loop.mp4`, §5), white bars across its top
filling as each plays. Under it the icon and name, one line, its three rules as those moments (the
one on the phone lit, with a yellow bar and its detail open; a click on a rule seeks the clip to its
moment), three
numbers from the code in the scoreboard's yellow (§4, the facts), rolling up from zero on drums the
first time they come fully into view (§3; out of view they wait on zero), which plans make it (a tick and
`data-game-plans`) and a text link to its page. A mouse over
it carries a soft light (§3). **The three play together**, each while its phone is in view; the clip is
fetched whole when it is first wanted (seeking needs it: ⚠️ below), and until it plays, and under
reduced motion, the phone shows the still it has had all along (`mid`, `start`, `kickoff` in
`public/games/<id>/`; under reduced motion a rule shows its own). The three share their rows (a subgrid), so names, rules, numbers
and feet line up whatever the length of each line, and a card keeps its height from moment to
moment (its rules hold the height they have with the longest detail open). Three abreast from
1024 px; under that a row to swipe, the next card's edge showing, each card **one phone screen**
with the header and the bottom bar (about 515 px at 390): its name and line across the top, then
the phone beside its three rules (the moments it plays, side by side with it), then the numbers and
the foot; the card's body steps aside (`display: contents`) so its parts take the card's five rows,
and the game's texture is the card's top. Over the row **the games by name** (`.games-nav`, built by
`gameNav` in game-cards.ts, as the plans have theirs): a button a game, the one in view in its deep
colour, a press gliding the row to it; without a script the row alone. That clubs and players are drawn
in their colours, with no crests or photos, is said under How it works (`.how-plan`), on /games
and on Goal Rush's page: the real ones are the owner's alone
([goal-rush](./goal-rush.md#3-the-sides-and-their-pictures)), and nothing on the site asks for
them.

**The scroll story** ([game-story.ts](../src/site/game-story.ts), `#games[data-story]` in
[home.css](../src/site/home.css)), from 1024 px with a script and motion: the band is the race's deep
field, its heading scrolls by as any band's, and then **the stage holds under the header** (CSS
`position: sticky` on `.gstory-stage`, inside `.gstory`, three-quarters of a window of scroll a game)
while the scroll walks through Ball Race, Arena Clash and Goal Rush. The three cards stand in one
place, the one on air shown (`data-on`): its words on the left (name as large as a page's headline,
line, rules, numbers, plans, link), its phone on a disc of its colour, and on the right the three
games as channels (`.gstory-rail`, a button each that glides the scroll to its game, `aria-current`
on the one on air), a bar each filling as the scroll passes through it. Passing a third of the way
cuts to the next game as the hero's screen cuts (the clip slides up out of the frame and the next in
from under it; down when the scroll goes back), the words come in part after part, the numbers turn
on the drums from the last game's, the disc lands, the field behind takes the game's deep colour (a
layer a game, by opacity) and its name drifts huge and faint along the stage's foot. Only the clip on
air plays (game-cards.ts reads `data-off`). The script reads the scroll (never a pin, nor ScrollTrigger, §3);
every card stays in the page and the accessibility tree, and the keyboard reaching one that is off
air scrolls the story to it. A page opened past the band (a reload further down) keeps what it shows
in place: the story's height comes in above the window and the scroll moves with it in the same
frame; the story is never a scroll anchor (`overflow-anchor: none`). Under 1024 px, without a script
and under reduced motion, the wrappers are plain boxes round the row of cards; a window that narrows
or widens takes the story down or builds it (a media query, watched).

**/games** ([games.html](../games.html), [src/site/games-page.ts](../src/site/games-page.ts)) opens
on "Three games, one studio." and the three games as channels (`.games-jump`, a link each with its
plans), then a band a game: its screen playing it live (`Hero` from hero.ts for the race,
`ArenaDemo` from arena.ts, `PitchDemo` from pitch.ts), staying in view on a laptop beside its name,
plans, line, **how it plays** (three rules), four numbers (the race: 15 sequences, 79 pairings, 3
looks, 4 powers; the arena: 199 flags, 2–12 a battle, 6 regions for the dice, 4 in 5 on a comeback;
the match: 157 clubs, 453 players, 201 classics, 4 in 5 a comeback or a late winner), **what you
choose** (what only some plans have carries a tag filled from the data) and a link to the game's
page; then **"In every game."** on the yellow, six facts (`.facts`: the length you pick, a narrator,
a follow button, a loop with no cut, the library, ready to post), and the end card. Each band's
screen stands on a disc of its game's colour. A game's icon is
[public/games/](../public/games/)`<id>.svg` written into the page at build time
(`<!-- game:icon <id> -->`, `gameIcon` in [vite.config.ts](../vite.config.ts)), so it needs no
request and scales with its box. Which plans make a game is written in the page ("Every plan",
"Paid plans") and filled in from `GET /api/plans` once it answers (`fillGamePlans`, `gamePlans` in
[shared/features.ts](../shared/features.ts)): "Every plan", or the plans and the least they cost
a month paid by the year ("Pro and Champion, from $7 a month"; "Every paid plan, from $4 a month"
when every plan but the free one makes it), so it follows what the admin area sets. A new game is
a card on the home page, a band on /games, a channel in the hero, its icon, its frames (§5) and its
line in `GAMES`.

**On a phone** (to 760 px) each game's band on /games, and a game page's head, put the screen and
the numbers side by side: the name, which plans make it and the line across the top, then the screen
playing the game on the left with its disc no wider than it, and the numbers down the right as a
scoreboard column (the words' column steps aside, `display: contents`, and its parts take the band's
grid in order), then how it plays, what you choose and the link. "In every game" is a row to swipe,
a card a fact on the yellow. /games went from ten phone screens to eight.

**The gallery** (`gallery` in [gallery.ts](../src/site/gallery.ts)) shows nine recordings, three of
each game, made smaller and silent (section 5), each a screen with its title and
its game (a link to the game's page) and length under it: **one row across the window**, from the
headings' edge out past the window's right, to swipe, to scroll, or to move on with the two arrows
over it (from 760 px). A video is fetched and plays,
muted and looping, only while it is half on screen, and pauses when it leaves; its button pauses
it, and the screen then leaves it paused until the button plays it again. Its first frame is a lazy
image under the video rather than a `poster`, which a browser fetches with the page whether or not
anybody scrolls to it. Under reduced motion
nothing starts by itself: the button plays it. Without JS each keeps the browser's own controls,
which come over its picture with a pointer, a tap or the keyboard. The game pages' galleries share
the rules, three to a page.

**The viewer** ([viewer.ts](../src/site/viewer.ts)): with a script, each recording's screen is also a
button (`.gallery-open`, "Watch … large", its mark in the corner under a mouse or the keyboard, always
there under a finger; the play button stays over it). A press grows the recording from its card into
a large player over the page (9:16, as large as the window allows), its title and game beside it on a
laptop and under it on a phone, Close in the corner: a modal `<dialog>`, so the focus moves to Close,
the page under it is inert, and it goes back to the card on closing; the page does not scroll while it
is open (`html:has(.viewer[open])`, the scrollbar's gutter kept). Close, Escape or a press outside
shrink it back into its card. The video element itself moves into the dialog and back, so it plays on
from where it was, from the file already fetched, with its controls and unmuted. A FLIP makes the
grow and the shrink (transform only, by the Web Animations API; the shrink is fitted onto the card
from the top layer, so neither the row nor the card clips it on its way); under reduced motion it
opens and closes in place. The module (1.0 kB compressed, its sheet 0.7 kB) is fetched as the
recordings come within a screen of the window. ⚠️ The recordings have no sound track (made silent, §5), so the viewer plays them without
sound until they are recorded again with theirs.

**Under it, where the videos are posted** (`.follow`): "Watch more", a
line, and a card for each of BounceReel's accounts, three abreast
(`<!-- site:follow -->`): the network's mark in the ink on a white square, its name and handle,
and Follow.

**Made for the first second** (`#feed`, [feed.ts](../src/site/feed.ts), drawn in
[home.css](../src/site/home.css)): six lines, each with a tag of the plans that have it, written from
the plans (`fillFeaturePlans` in [pricing.ts](../src/site/pricing.ts), `data-feature-plans`), and one
stage that plays a short scene of the line on it:

| Line | Scene |
| --- | --- |
| a question on the first frame | a race's real first frame, the camera going in as the pill pops; the pill drawn on the still is covered, and the scene's own pops over it |
| a narrator who asks for a pick | the real opening on a black card, with its voice on a press; until then its words are read in silence at the voice's pace |
| a follow button in the video | the button as the video draws it ([follow.ts](../src/render/follow.ts)): the platforms' red, the hand, then Following |
| a loop with no cut | a playhead round the video, its frames going by, the last one meeting the first at the top |
| your own words | the studio's field, its question rubbed out and typed again, changing on the video as it is |
| a library of your videos | recordings sliding in, then the platforms each is on |

The lines take turns (5 to 9.5 s each, `TURN`; a bar beside the line fills as it passes) while the
stage is in view; a press on a line picks it. A mouse or the keyboard on the lines, the narrator
talking, or the stage's Pause holds the turn. From 1000 px the stage stands beside the lines and
stays in view. Under that it is **inside the line**: a line is its name, and the one on the stage
opens under it, its words and then the scene; the lines after it step down, all by transform, in a
list that keeps the room for one open line, so a turn taken by itself shifts nothing on the page.
Every scene but the narrator's is a picture of what its line says, hidden from a screen reader.

⚠️ **The page fetches its media whole and plays it from a blob URL** (`wholeFile` in [gallery.ts](../src/site/gallery.ts)):
the gallery's videos and the game cards' clips when one is first wanted, the narrator's opening on the first press.
Workers Assets answer a Range request with the whole file (200), and Safari (Mac, iPhone, iPad)
plays a video or a sound only from range answers (206), so a file linked straight from `public/`
would not play there at all. A blob URL needs no ranges. The opening's first press also calls
`play()` before the file has arrived: Safari lets an element play outside a press only once it
was asked to inside one.

**The site makes "game videos"**, in its headings and descriptions: three games, a race of balls
through layers of numbers, an arena of flags tied by strings and a football match with a spinning
goal, each named in the lede. The
numbers (Fibonacci, factorial…) are what a ball deals, not a word in the name of a game.

⚠️ **Which browsers record** stays where every visitor sees it before signing up: the hero's
line, by its buttons, "Records in Chrome, Edge or Brave on a computer", whose Why opens the first
question (`#browsers`, `data-open` in home.ts): only those two write the MP4 the platforms take as
it is ([recording and export](./recording-and-export.md#3-the-file)). The studio warns again in a
browser that cannot write MP4.

**The hero is the real engine, not a video file.** [src/site/hero.ts](../src/site/hero.ts) runs
the studio's own simulation and renderer, muted, in the race's phone, and plays a race the way a
recorded video goes: the hold, the race, slow motion into the win, the winner card, the fade
into the first frame; then it fades into the next built-in matchup **in the next look**
(`HERO_LOOKS`: night, paper, cards). **Roll a new matchup** calls the studio's dice
(`randomMatchup`, balanced like any roll). Both stay without powers: the hero plays only the
built-in matchups that have none (nor a crowd), and rolls with powers and crowds off, so it shows the format itself,
sequence against sequence, with nothing the opening would have to explain. Under its channel,
the look and the two sequences. A rolled matchup comes up over the old one's last frame with the
screen's own cut (`hold`, `recut` in home.ts; each engine says when it is about to draw a new game,
`beforeLoad`), its name on a reel (§3).

- **One screen, three channels** ([src/site/home.ts](../src/site/home.ts) `cut`, `loadedOn`): the
  race, the Arena Clash and the Goal Rush are three layers of the screen, one on air. When the one
  on air starts its next video (not its first, nor one a roll made: that one cuts within its own
  channel), the screen slides up to the
  next game, as a feed swipes to the next video; a press on a channel cuts to it. Only the game on
  air runs (`share`). Under reduced motion nothing cuts by itself and a press swaps the layer in
  place.

- **The first paint is a still frame** ([public/hero/first-frame-4.webp](../public/hero/first-frame-4.webp),
  540×960, ~34 KB, the night look, the video's opening title over it; 405×720, ~24 KB, where a phone's
  screen needs no more, `srcset`), an `<img>` with `fetchpriority="high"`: the LCP. Every script comes after it (§6); the engine loads after the
  page has (`requestIdleCallback`), waits for Rubik (a canvas never loads a web font itself),
  draws the same first frame over the still and fades it in, so the swap does not show.
- It draws **at half the video's size** (540×960 under a 0.5 scale), or at three quarters where the
  hero's screen is 300 px wide or more on a sharp screen (`heroScale` in home.ts: a laptop's,
  where half would be soft); a phone and /games (270 px) keep half, since a quarter of the pixels
  is a quarter of the fill work. Nothing in
  [src/render](../src/render/) or [src/sim](../src/sim/) changes for it; nothing had to be
  extracted from the studio's [app.ts](../src/app.ts), which drives the same renderer.
- It runs **only while the phone is on screen and the tab is visible** (an
  `IntersectionObserver` and `visibilitychange`), and **under `prefers-reduced-motion` it never
  moves**: the engine is not loaded at all until the dice is rolled, and a roll then draws that
  matchup's first frame and stops.
- **It never loads Kokoro**, nor any audio: nothing from [src/audio](../src/audio/) is imported.
  The hero plays the free plan's longest video, 30 s, with no narrator and no watermark.
- **A roll's cost** (randomMatchup + balance, on the main thread; each is a `hero roll` measure
  in the Performance panel): 2.5–23 ms on an M-series Mac; with the CPU slowed 4× (Lighthouse's
  phone), median 9 ms, worst 43 ms over 30 rolls. Under 50 ms, it is not a long task and no
  pause shows, so the hero rolls the dice rather than cycling the built-in matchups. A frame of
  the race at 4× stayed under 9 ms.

**The hero's Arena Clash is the real engine too** ([src/site/arena.ts](../src/site/arena.ts),
`ArenaDemo`): the studio's battle simulation and renderer, muted, at half size, played the way a
recorded battle goes (its last outs and its win in slow motion, the winner card, the fade into the
next battle's first frame). It plays four battles in turn (`SHOWCASES`): China, India, the United
States and Russia (public/games/arena-clash.webp is a frame of the same battle, its first paint,
which the live battle fades in over), then the Balkans, the Americas and Scandinavia, so the title
names a region; the hero's dice gives it three or four of the countries anyone knows (`KNOWN`: the
world's best known, Europe, the Balkans, the Americas, Asia, Africa; never four from deep in the
list, the owner's call), from one group so the title names it (`dealFlags`). A
battle is balanced as the studio balances it, a seed at a time, 8 ms a frame (`balanceSoon`), and
the next one while the one on screen plays, so it never holds the page. It plays while it is on
air (`share` in home.ts), loads with the race, and never under reduced motion; under its channel,
its flags, the region first when they share one (`describeBattle`).

**The hero's Goal Rush is the real engine too** ([src/site/pitch.ts](../src/site/pitch.ts),
`PitchDemo`), built as the arena's is: the studio's match simulation and renderer, muted, at half
size, the free plan's 30 s, played the way a recorded match goes (the whistle, FULL TIME, the
winner card, the fade into the next match's first frame). It plays the rivalries everyone knows
in turn (`SHOWCASES`): El Clásico first (public/games/goal-rush.webp is a frame of the same match,
its first paint), the Eternal Derby, Messi against Ronaldo, Der Klassiker, the Old Firm, the
Manchester derby, the Superclásico, Mbappé against Haaland and on; the hero's dice deals another
of them on a new seed, never two names from deep in the list (the owner's call). Its balls
are the drawn kits every customer's videos have: the file never asks for the owner's crests or
photos. Balanced a seed at a time, 8 ms a frame (`balanceSoon`), it plays while it is on air;
under its channel, the derby's name and the two sides (`describeMatch`).

**The game pages** ([games/](../games/), [src/site/game-page.ts](../src/site/game-page.ts)), one
a game, everything about it, linked from the home page's game cards, /games, the gallery, the footer's Games
column and the sitemap. Each is built the same way, in its own words, the page's body carrying the
game (`data-game`), so its colour is everywhere the page means the game:

- **The head**, on the game's deep field: an "All games" crumb, the game's icon and name set as large
  as the home page's headline (its words landing), what it is, four numbers (rolling up as the name
  lands), the way in (each side of the sign-ups switch, as on the home page, and See the plans),
  which plans make it (`data-game-plans`), and the game playing on its screen beside it, on a disc of
  its colour.
- **A video, moment by moment**: the frames of its first showcase from the renderer (four for the
  race and the arena, five for the match), each with the second it shows in the game's colour and
  what happens there (public/games/<game>/, section 5); one row on a laptop, a row to swipe on a
  phone.
- **How it plays**, on the yellow: six rules, two abreast, beside a second screen playing another
  showcase (`data-first`), which stays in view on a laptop.
- **Watch it played**, on the night: three recorded clips (section 5), each opening in the viewer.
- **What you choose**: six facts with their drawings, then the race's three looks, or the flags or
  the clubs' kits in two rows fading at the edges.
- **Questions** about the game, on the night; **the other games** on the game's tint, a card each on
  that game's deep field with its frame; and the end card. Every sentence heading carries the ball.

Every screen marked `data-play` (`race`, `battle`, `match`) is the studio's engine, as the hero's: each
runs only while it is on screen, loads after the page has, never under reduced motion (the stills
stay); `data-first` the showcase it opens on, so no two on a page play the same.

**A game page on a phone**: the head as /games' bands are (the screen beside the numbers, the lede's
second sentence left to How it plays: `.phone-cut`), the moments a row to swipe out to the screen's
edges, How it plays its rules with the second screen rising out of the band's foot (its top 230 px),
and What you choose a row to swipe, a card a fact on the tint. Each page went from ten phone
screens to eight.

**The contact page** ([contact.html](../contact.html), [src/site/contact.ts](../src/site/contact.ts)),
linked from the footer's Contact column: the address (`CONTACT_EMAIL`) as large as the page allows
on the race's deep field, Write an email and Copy the address; then what people write about, a card
each (a payment or a refund, trouble recording, anything else), each opening the email with its
subject filled in and linking to the page that may answer first; then BounceReel's accounts
(`<!-- site:follow -->`). The cards stand on the race's tint and the accounts on the arena's sky (`.band-sky`), and the
headings carry the ball. **There is no form**: the links are `mailto:`, so the message leaves from
the visitor's own address, one that can be answered, and the site neither receives nor stores it.
Copy is for whoever has no mail app; where the browser refuses the clipboard it selects the address
instead. On a phone each card's mark stands beside its heading, and its two links are full targets.

**404** ([404.html](../404.html)) is the display line, why and the ways on, on the race's deep field;
on a phone the field under them holds the page's story as a Ball Race draws it (`.lost-art`): three
layers in the games' colours broken through in the middle, and the ball falling through the hole and
out of the bottom every 2.4 s (translate only; resting under the layers under reduced motion).

**How it works is a working studio, not pictures of one** ([src/site/home.ts](../src/site/home.ts),
the engine's side in [src/site/hero.ts](../src/site/hero.ts), arena.ts and pitch.ts). A choice of
game over the steps (the studio's segments, each game's icon and name) shows the steps of one game
at a time: every step has a version a game (`data-how`), and the screen beside them is that game's.
The steps set a matchup and the screen plays it, replaying it until the steps change it. For an
Arena Clash, step 1 rolls three, four or six of the site's known countries (`dealFlags`) and lists
their flags, regions and the last flag standing (`battleFacts`); step 2 sets the length, how many
flags and the winner (each flag, or let it play). For a Goal Rush, step 1 rolls another of the big
rivalries (`SHOWCASES`) and lists the two sides, their league or country and how it ends, the
derby's name first (`matchFacts`); step 2 sets the length and the winner. Their phones play it
through `show()` (balanced as the studio does, then on a loop); step 3 shows their first frame as
a still (public/games/arena-clash/start.webp, goal-rush/kickoff.webp). For a Ball Race:

- **Step 1** rolls the studio's dice with powers off, as the hero does, and shows each ball's
  colour, name and first numbers and how the race ends, worded as the studio's matchup card
  ("Slow Factorial Ball wins by 0.3 s", the margin measured as `measureMargin` does).
- **Step 2**: Length (30 to 90 s here: at 20 and 25 s most matchups cannot fit, and a roll can
  take a slow phone hundreds of milliseconds; the studio goes down to 20 s and says so), Finish
  gap, Look and Sound, native ranges and radio groups. A length or gap balances the same matchup
  again 200 ms after the thumb stops; one that does not fit tries eight new races of it, one a
  frame, then asks for a roll. A sound balances it again too (a narrator's winner line lengthens
  the card); a look only redraws. The phone plays muted. A line under the controls says what the
  free plan makes, written from the default plan's features (`GET /api/plans`), with "the paid
  plans make all of this" only when one of them does.
- **Step 3** is the video as it will be posted: this matchup's first frame (drawn by the engine
  once it has loaded; the hero's still before) under the buttons an app lays over a video, drawn
  generically with no app's logo or colours, switched between Shorts, TikTok and Reels by CSS
  alone (`:has()` on the radios). The zones are the studio's (`.zone` in
  [src/style.css](../src/style.css)), so the drawing is honest about what sits under them. The frame
  is up to 260 px wide, with the three facts of the file under it (beside it where the step runs
  under the others, 820 to 1200 px), and what is drawn over it is sized to it.
- **One game at a time**: of the screens on screen, the most visible plays and the others hold
  their frame (`share` in home.ts). Under reduced motion the engine loads on the first roll or
  change, draws that first frame and stops; every control still works.
- **Laid out as the studio is**, on a panel: the steps' controls, the screen in the middle, step 3
  where the studio has its Record rail. From 820 px the screen stands beside the steps, sticky
  under the header, step 3 under them; from 1200 px step 3 is a third column. **Under 820 px the
  screen comes first**, then the steps one at a time, picked by a tab bar under it (1 Roll, 2 Set,
  3 Record: `.how-pick`, radios, the step shown following the checked one with no script), so what
  a step changes plays just over it; the game picker is a tab bar too (icon over name). Step 3 is
  its own list so it can be its own area. The steps are numbered (a sequence); every choice is the
  system's segmented control, on a phone in equal parts across the panel (a long name on two
  lines) and wrapping when there are more than four (the arena's flags).

**The facts are the code's**: 1080×1920 at 60 fps, MP4 with H.264 and AAC; balanced to the
length to a tenth of a second; a photo finish (0.15–1.1 s between the two) or a 1–10 s gap; the
dice's fifteen sequences and 79 pairings (`SEQUENCES` has seventeen: "Always the same" and "Digits of pi" only by hand); the
narrator, on the paid plans, ending on a call to pick a winner (`QUESTIONS`); three looks; the
loop; music only or silence; the library and its links (the settings, not the file); any video
replayed exactly; an Arena Clash's 199 flags, 2 to 12 a battle, six regions for the dice (and
everywhere), ten strings a bounce, four battles in five a comeback (`COMEBACK` in
battle-balance.ts), the last outs in slow motion and a heartbeat at ten strings or fewer; a Goal
Rush's 157 clubs and 453 players, 201 classics, a goal that spins and turns back at half time, and
kits drawn in colours, never crests or photos. Check a claim against [recording and export](./recording-and-export.md) and
[matchups and balancing](./matchups-and-balancing.md) before changing it.

**The plans** come from `GET /api/plans` ([src/site/pricing.ts](../src/site/pricing.ts)), so the
page always says what the studio and the server enforce. **By the year first**: across from the
heading (`.plans-top`), on /pricing and on the home page, a switch (`#plans-period`: two equal
halves on a white track, a violet thumb that slides to the one chosen) of Yearly, with
what it gives in whole months when every yearly plan gives at least one ("2 months free"; else "Save
up to 22%"), and Monthly, shown once a plan is sold by the year; pressing it rolls each price that
changes to the new one on drums (§3). By the year a card gives the year's
price as a month, the month's struck through beside it, what the year gives in months as a mint
pill (the same mint on every card and in the switch), and what is billed once a year with the
dollars saved ("$7 / month", "~~$9~~", "2 months free", "$84 billed once a year, $24 less";
`priceLines`, `freeMonths`, `yearSaving`). The months
are the saving over the monthly price **rounded down**, so the claim is never more than true
(Rookie saves 2.4 months, Pro 2.7, Champion 2.5: "2 months free" on all three); a plan saving
less than a month says "Save $x" instead; by the month, the month's price and what the
year would make it ("$9 / month", "or $7 a month, billed yearly"); the free plan "$0" and "Free,
no card needed".

**A plan's colours** are named once, by its tone (the owner picks it in the admin area), at the top
of the plans' part of [site.css](../src/site/site.css) (`--ground`, `--tile`, `--accent`, `--cta`,
`--art-*`), for its card and for its column in the comparison, which is what makes the two read as
one thing. They climb with the plans: `plain` is paper with the race's lilac; `soft` paper with the
arena's blue (Rookie, the plan that brings Arena Clash); `bold`, the recommended plan, the race's
violet on its deep violet with the yellow button; `dark` the night edged in the yellow. Yellow says
the way forward on `bold` and what only the top plan has on `dark`.

**A card** (`planCard`) is a ground with a tile set in it (28 px corners, 10 px in, 18 px corners).
**The tile is the offer**: the name and the data's own badge ("Everything", an outline), the plan's
description (written in the admin area, [accounts and billing](./accounts-and-billing.md#6-plans-and-features)),
the price with the plan's drawing across from it (`planArt`, by tone: the ball on its layer,
cracking it, breaking through, the trophy; none on four narrow cards), and the way in. **The ground
is what the plan is**: a spec sheet of four lines, the same on every card (`planSpecs`: videos a
day, longest video, videos kept, the games as their icons, with a yellow plus for the games to
come), then "Everything in <the plan before>, plus" and **what it adds** (`planAdds`: its new games
with their icons, looks, sounds and extras; the first plan lists what it has, under "Included", its
watermark marked as a limit with a dash). The parts share rows with the neighbours' (subgrid in
subgrid, from 700 px), so prices, buttons, lines and lists stand level across the row. **The
recommended card carries a flag** ("★ Recommended"; on the account's own plan "✓ Your plan", and
the card ringed): the four abreast, the flag is the card's own top edge and raises it 40 px over its
neighbours, its padding grown by as much so its parts stay level; narrower, a tag beside the name.

**The comparison** (on /pricing, `#compare`, `compareTable`, on the arena's tint; the plans'
questions under it on the pitch's) is the cards' second half; the home
page links to it under its cards. Each column's head is its card's tile again, small, with the
price by the switch and the same way in (`planAction` makes both; none of it under 1024 px), and
stays under the header while the table is in view; a message a head's button brings is said under
the cards, which are scrolled to. The rows are in four groups (`COMPARE`: Games, a row a game with
its icon; Limits; Look and sound; Make it yours), each with a word on what it means where the name
alone does not say. The recommended plan's column is a violet lane from its head to the foot. A yes
is a tick on a round, the lane's filled violet, and **yellow where one plan alone has it**, with the
key under the table ("Only on Champion", from the data); a no is a faint dash. **Under 800 px it is
stacked, not scrolled**: the heads one bar across the top in the plans' colours, under the header
while the table is in view, and each row its name on a line of its own over a value a plan, under
that plan's head (`--plans`, the count, set by `compareTable`), the recommended plan's on the lane's
tint. **On a phone** (to 760 px) one group shows at a time, picked by tabs over the table (Games,
Limits, Look and sound, Make it yours; `.compare-tabs`, kept while the table is drawn again), the
heads on the band's own tint: the fourteen stacked rows were three screens.

**The way in**: the free plan's button is Start free (or Open studio); another
plan's is "Choose <plan>" once billing is on, each filled in its plan's colours and an outline only
where it looks after the plan the account has (Manage billing, Open studio); while sign-ups are
closed every card says "Coming soon", and while billing is off a paid plan says "Upgrades open
soon", each a quiet status rather than a dead button; a signed-in visitor sees "Your plan" on
theirs, a superadmin on none but the plan it previews
([accounts and billing](./accounts-and-billing.md#7-subscriptions)). An account Paddle charges
sees, on its own card, Manage billing, Switch to yearly (or monthly) when the switch over the cards
shows the other period, or Keep my plan when it is set to end; on the other paid cards, Switch to
<plan>, with Paddle's price for the move in a dialog first ("Not now" or the switch;
[accounts and billing §11](./accounts-and-billing.md#11-payments-paddle)). A checkout left open
leads back from its card (Continue to payment); a payment going through holds every card until
the plan is on, and the payment dock at the corner of every signed-in page says what is happening. A plan without a price says
"Price to come". **On a phone the cards are a row to swipe** out to the screen's edges, a card at a
time, each as tall as it needs (the row takes the height of the card in view, so a short card leaves
no field under it, and hides the rest, so a finger moving up the page moves the page); the plans'
names over it mark the one in view, between a back and a next arrow (`planNav`; no arrows under
480 px), and stay under the header while the cards are in view; two by two from 700 px; the four
abreast from 1180 px. Under 700 px a card is laid out to fit one phone screen (about 500–530 px at
390): the price on one line with the deal across from it, the plan's drawing left to the wider
cards, the spec sheet two by two, and what the plan adds as tags that wrap, two to a line; the names
over the row are 44 px tall. Until the plans
arrive the list keeps 80 % of a screen, so what follows starts below the fold and does not jump
(layout shift). Without JavaScript they never arrive: under `@media (scripting: none)` that space
goes, and a `<noscript>` line under the list says the plans need it (here and on /pricing).

## 5. The images

All drawn by the studio's renderer, so they are what a video looks like, by
[scripts/stills.ts](../scripts/stills.ts):

| File | What | Size |
| --- | --- | --- |
| [public/hero/first-frame-4.webp](../public/hero/first-frame-4.webp) | the hero's first frame, its opening title and all: Fibonacci vs Slow Factorial balanced to 30 s, night; also the first paint of the steps' phone and of step 3, whose defaults are that race. The `-4` is a new name for a frame that changed in a way that shows (the title, its lighter wash, then its panels): a browser keeps `/hero` a week, and the old name would show the old still under the new first frame. `first-frame-4-405.webp` is the same at the size a phone's screen takes (the hero's `srcset`) | 540×960, ~34 KB; 405×720, ~24 KB |
| [public/looks/](../public/looks/) `paper.webp`, `cards.webp`, `night.webp` | the same race 55 % of the way, the top box as the studio's look picker crops it | 480×416, 15–17 KB each |
| [public/games/](../public/games/) `ball-race.webp`, `arena-clash.webp`, and each at `-270.webp` | each game's frame for its card (§4): the race in the night look 55 % of the way, as the looks have it; an Arena Clash of China, India, the United States and Russia (the four biggest countries, the owner's pick) balanced to 30 s, an eighth of the way and then on to a moment with no "+10" or "-34" in the air (`QUIET`: on a still card they read as stuck to the balls), with its title (`SHOWCASE` in stills.ts). Each halved from the full frame step by step (`halved`), and the card's `srcset` picks the size nearest the one it shows: scaled down in one step, by the canvas or by the browser to a 122 px card, an Arena Clash's hundreds of strings beat into waves (moiré), averaged step by step they make the wedge they are. Made again when either game's look changes | 540×960 (30 and 60 KB) and 270×480 (13 and 17 KB) |
| [public/games/](../public/games/) `goal-rush.webp` and `goal-rush-270.webp` | the Goal Rush card's and the hero's frame: El Clásico (Real Madrid against Barcelona, the drawn kits) balanced to 30 s, at a moment with no goal being celebrated and no POST! in the air (`midMatch`, `QUIET_GOAL` in stills.ts), its title and board, the turf and the crowd; halved as the others are | 540×960 (38 KB) and 270×480 (14 KB) |
| [public/games/](../public/games/) `ball-race.svg`, `arena-clash.svg`, `goal-rush.svg` | not from the stills page: each game's icon, drawn by hand on a 48-unit grid as a tile in one of the site's colours, so it reads on the dark thumbnails and at 22 px (the race's ball falling on its layers on violet; the arena's white ring with a white and a dark ball and their fans on sky blue: on the stage's ink it was lost on a dark thumbnail; the match's ring with its goal at the edge and a ball flying in on green). Written into the pages (§4) and shown as an `<img>` on the Videos page | 1–2 KB |
| [public/og.png](../public/og.png) | the Open Graph and Twitter image, as the home page's hero: the race's deep violet with its faint layers, the mark and the name, the headline "Make game videos for Shorts, TikTok and Reels." wide and heavy in BounceReel Sans (added on the stills page with `FontFace`, which has no stylesheet), a line on what it makes, the address (`SITE_HOST`, narrowed if it would reach the screens), and the three games as screens, each with its channel's bar | 1200×630, ~200 KB |
| [public/favicon-32.png](../public/favicon-32.png), [public/favicon.png](../public/favicon.png), [public/apple-touch-icon.png](../public/apple-touch-icon.png) | the icons every head links (the app's too; the touch icon is also every mail's logo, fetched from the live site: worker/mail/templates.ts), one drawing at three sizes: [public/favicon.svg](../public/favicon.svg) drawn from the vector at each size, never scaled down from a bigger PNG (that is what makes a favicon soft in the tab strip). 32 px for the tab, with the tile's rounded corners; 512 px for Google's results and Search Console and 180 px for the iOS home screen, filled to the edge with the ink, since those crop or round the square themselves and iOS turns a transparent corner black. The SVG is no longer linked: the PNGs are what every browser and Google read | 32, 512 and 180 px square |
| [public/icon-192.png](../public/icon-192.png), [public/icon-maskable-512.png](../public/icon-maskable-512.png) | the home-screen apps' icons (§2), with favicon.png as their 512: the same drawing on the ink at 192 px, which Android asks for beside the 512, and a maskable one, which Android cuts to a circle or a squircle keeping only the middle 80 %; the mark reaches its tile's corners, so there it is drawn at 76 % | 192 and 512 px square |
| [brand/profile.png](../brand/profile.png) | not for the site: the profile picture for Instagram, YouTube and TikTok, the mark on the ink in the balls' light, sized to stay inside the circle each shows it in (offered at `./brand/profile.png` on the stills page) | 1080×1080, ~940 KB |
| [public/voice/opening-heart.m4a](../public/voice/opening-heart.m4a) | not an image: the narrator card's opening, the classic's `introLine` said by Kokoro in Heart, the studio's own narrator (the page's "Make the opening" button; a WAV, then `ffmpeg -i opening-heart.wav -ac 1 -c:a aac -b:a 48k -movflags +faststart opening-heart.m4a`) | 16.8 s, AAC 48 kb/s mono, ~95 KB |
| [public/gallery/](../public/gallery/) `primes-vs-squares-3`, `doubling-vs-fibonacci-3`, `tribonacci-vs-tripling-3`, each `.mp4` and `.webp` (`-3` for the same reason as the still: recorded again when the first frame changed) | not from the stills page: the gallery, three takes made with Record on an account with every look (the built-in matchup of that name, 30 s, music only or silent, since the file drops its sound; paper, cards and night; ⚠️ Chrome holds a page's second download until it is allowed, so take each file as it lands), then `ffmpeg -i take.mp4 -an -vf fps=30,scale=540:960:flags=lanczos -c:v libx264 -profile:v high -preset veryslow -tune animation -crf 30 -pix_fmt yuv420p -movflags +faststart <name>.mp4`; the poster is the take's first frame as a WebP at 0.86, made through a canvas in the browser (this ffmpeg has no WebP encoder). Check a take's frame 0 before using it: it must be the race's first, the opening title over it | 540×960, 30 fps, no sound, 0.87–1.03 MB; posters 31–36 KB |
| [public/gallery/](../public/gallery/) `el-clasico`, `messi-vs-ronaldo`, `der-klassiker` (Goal Rush), `four-biggest`, `balkans`, `nordics` (Arena Clash), each `.mp4` and `.webp` | from the clips page ([scripts/clips.html](../scripts/clips.html), [clips.ts](../scripts/clips.ts), built with STILLS=1 as the stills page is): a showcase of the site's phones (pitch.ts 0, 2, 3; arena.ts 0, 1, 3) balanced as they balance it, played in real time at 540×960 through the studio's phases and recorded off the canvas, fading into its own first frame so it loops (`await recordClip('match', 0)` in the console returns the file and its first frame as data URLs); then the same ffmpeg line as the race's. The drawn kits only: the page asks for no picture. Check frame 0 and the last frame match | 540×960, 30 fps, no sound, 1.2–1.6 MB; posters 37–46 KB |
| [public/gallery/](../public/gallery/) `ball-race-loop`, `arena-clash-loop`, `goal-rush-loop`, each `.mp4` | the game cards' clips: three moments of three seconds cut from the gallery's `tribonacci-vs-tripling-3` (1–4 s, 13.2–16.2, then the finish at 22.6–24.5 and the winner card at 27.9–29), `four-biggest` (1–4, 4.8–7.8, 26.4–29.4) and `el-clasico` (1–4, 4–7, 26–29), so each moment shows its card's rule, with `ffmpeg -i in.mp4 -an -filter_complex "[0:v]trim=start=1:end=4,setpts=PTS-STARTPTS,fps=30[v0];[0:v]trim=…[v1];[0:v]trim=…[v2];[v0][v1][v2]concat=n=3:v=1:a=0,scale=360:640:flags=lanczos[out]" -map "[out]" -c:v libx264 -profile:v high -preset veryslow -tune animation -crf 26 -pix_fmt yuv420p -force_key_frames 0,3,6 -movflags +faststart <game>-loop.mp4` (crf 26, 27.5 and 28, to stay under 350 kB; a key frame at each moment, so a rule's seek is at once). ⚠️ Three seconds a moment is in `BEAT` ([game-cards.ts](../src/site/game-cards.ts)) and `--beat` (site.css) too. Cut them again when those recordings are made again | 360×640, 30 fps, 9 s, no sound, 316–326 kB |
| [public/games/](../public/games/) `ball-race/`, `arena-clash/`, `goal-rush/` (`mid`, `last`, `winner`; `start`, `mid`, `out`, `last`, `winner`; `kickoff`, `goal`, `half`, `whistle`, `winner`) | the stills page: each game's first showcase played as its phone plays it (`raceMoments`, `battleMoments`, `matchMoments`), a frame at each moment, halved once; the game pages' "A video, moment by moment" (the race's first is hero/first-frame-4.webp) | 540×960, 23–45 KB each |

⚠️ **Remake them after a change to the renderer, the layout, the first built-in matchup, the
balancer, `HERO_SECONDS` or `HERO_LOOKS`**: the still frame must be the first frame the hero
draws, or the swap shows. Browsers keep `/hero` and `/looks` for a week (public/_headers), so
a returning visitor can see the old still under the fade for that long; a change big enough to
show (a new look) is worth a new file name. **Make the opening again** when its words change
(the classic's names, `autoScript` in [src/audio/narration.ts](../src/audio/narration.ts),
`QUESTIONS` in [opening.ts](../src/audio/opening.ts) or a sequence's `brief` and `fact` in
[sequences.ts](../src/sim/sequences.ts)),
and the quote in index.html with it, and measure its words again for the reading along (§3):
`OPENING_AT` in [home.ts](../src/site/home.ts) is the second each word starts, from the file's
stretches of speech (`ffmpeg -i opening-heart.m4a -af silencedetect=noise=-38dB:d=0.12 -f null -`)
and each word's share of its stretch by syllables; a quote whose word count no longer matches is
simply not followed. **Record the gallery again** when a change shows in a video
(the renderer, the layout, a look, a built-in matchup it uses); `/gallery` is kept a week too.
The page that draws the images is only built on request:

```sh
STILLS=1 npx vite build && npx vite preview --port 4199 --strictPort
# open http://localhost:4199/scripts/stills, download each image into public/ at the path under it
# the clips: open http://localhost:4199/scripts/clips and run recordClip(game, showcase) in the console
# the design system's parts in both themes: open http://localhost:4199/scripts/system
```

## 6. Speed

No framework. **The home page's scripts come after its picture.** Its HTML names one,
[home-start.ts](../src/site/home-start.ts), a few lines that import the rest (home.ts and what it
imports, 30 kB compressed with home-start and the shared chunks) once the browser says it has painted; their files are preloaded
at low priority meanwhile (`homeScriptsLast` in [vite.config.ts](../vite.config.ts), which also
keeps home.css after site.css), so the still, the two sheets and the lettering have a slow phone's
line to themselves. The engine (the simulation and the renderer, ~45 kB,
17.5 kB compressed) loads after that, and everything below the fold that is a picture is lazy: the
recordings' first frames, the cards' stills, the scenes; Rubik is asked for by the engine, and by the
scenes once their stage is near. Measured on the preview (mobile emulation at
390×844, CPU 4× slower, DevTools' "Slow 4G": 562.5 ms round trip, 1.44 Mb/s down; http/1.1 with
no compression), from a PerformanceObserver set before the page's scripts:

| | FCP | LCP (the hero's still) | CLS | long tasks |
| --- | --- | --- | --- | --- |
| a returning visitor (assets cached) | 0.7 s | 0.7 s | 0 | none, through load and the engine starting |
| a first visit (no cache) | 1.8 s | 2.1 s | 0 | none, through load and the engine starting |
| then 12 rolls, both sliders by keyboard, the sound changed 4 times | | | 0 | a roll, now and then (below) |
| a laptop, first visit (1440×900, CPU 4×, network not slowed; the story built) | | 0.26 s | 0 | none from the page's own scripts in 6 loads; the engines' start (the hero's, the arena's flags) crosses 50 ms in about one load in three, as it did before |

The chrome-devtools MCP's `lighthouse_audit` scores everything but performance, or Lighthouse's
own CLI against a Chrome started with a debugging port (`lighthouse <url> --port=<port>
--only-categories=accessibility,best-practices,seo`); the numbers above come from the observer
and the `steps …` measures. The page's pictures come as they are scrolled to, a game card's clip (about 320 kB) with its phone,
and a recording (0.87–1.6 MB) only once it is half on screen.

**Lighthouse's performance score**, mobile, its CLI (13.5, simulated throttling), the LCP the hero's
still and CLS 0 in each:

| Served | Score | LCP |
| --- | --- | --- |
| as Cloudflare serves it (the build behind a local HTTP/2 server with brotli) | 94–99 | 1.8–2.3 s |
| the same over HTTP/1.1 | 93–94 | 2.9–3.2 s |
| the preview as it is (HTTP/1.1, uncompressed) | 81–87 | 3.8–4.5 s |

Like with like on the preview, before and after the makeover of 2026-12-12 (medians; 5 runs of `/`,
3 of each other page): `/` 82 → 81 (LCP 4.52 → 4.67 s), `/pricing` 94 → 93 (2.72 → 2.87 s), `/games`
84 → 86 (3.47 → 3.25 s), Ball Race's page 82 → 81 (4.37 → 4.39 s), `/contact` 96 → 94 (2.56 →
2.72 s); CLS 0 in every run. What the LCP lost is the shared sheet's growth (site.css 101 → 108 kB as
the preview sends it, uncompressed: the ball, the answers and the colour now on every page; 1.2 kB
more compressed), which the preview pays in full at 1.44 Mb/s.

The preview says how the page moves, not how fast it is: compare like with like, and the median of
several runs. What keeps it there: the scripts after the paint (above), the crawl's second copy, the
ball, the reels and the opening's word spans all made by the script, and every picture but the still
lazy.

**The story and the viewer come later still, and only where they are used** (brotli, as Cloudflare
serves it): the home page's story on a laptop (game-story 1.8 kB and its sheet 1.4 kB: imported by
home.ts in a task of its own after the first paint, from 1024 px with motion); the viewer (1.0 kB,
its sheet 0.7 kB) as the recordings come within a screen. A page that never needs one never fetches
it: a phone never fetches the story; /pricing, /games and /contact neither.
What each page loads up front, compressed, and how it changed with the ball and the drums on every
page (December 2026): `/` 30.0 kB (27.5 before), `/pricing` 20.1 (15.4), `/games` 20.7 (16.7), a
game page 21.6 (17.1), `/contact` 12.7 (8.3); the sign-in pages and 404 9.8 and 8.0, as they were.
The sheets the story and the viewer need come with their scripts (`import './game-story.css'`,
`'./viewer.css'`; src/site/css.d.ts), so the first paint carries none of them. ⚠️ A lazy chunk must
not import from home.ts's own chunk: it gives home.ts a module namespace, the bundler put the helper
that builds it in the Kokoro chunk, and the home page preloaded 2 MB of voice model;
`homeScriptsLast` now refuses to build such a page. ⚠️ timing.ts reads each token the first time it is
asked for: read as the module loads, it forced the whole page's style in home.ts's first task, a
long task on a laptop at 4×.

⚠️ **A roll can be a long task on a slow phone.** `randomMatchup` tries candidates until one
balances, so a roll costs one balance or several: in Node on this Mac, 300 rolls at 30 s took 2.1 ms
at the median, 16 ms at the 99th percentile and 23 ms at worst, and 11 of them over 12.5 ms, which
is 50 ms at 4×. In the browser at 4×, 24 rolls took 9–16 ms at the median and 34–54 ms at worst,
one of them a 54 ms long task. Splitting a roll's candidates over tasks would end it (a change to
`randomMatchup` in src/sim/balance.ts); until then, about one roll in 25 on such a phone runs
just past the budget.

- **No grid track is sized by its content** in How it works (`minmax(0, 1fr)`): an `auto` track
  measured every step's content first, which made the page's first frame a long task at 4× and,
  with a long ball name, pushed the cards past a phone's screen.
- ⚠️ **No `content-visibility: auto` on the sections**: it made the first frame cheaper, but a
  section not drawn yet had no headings or text in the accessibility tree, so a screen reader
  could not reach the questions by heading.
- **The steps never do two heavy things in one task**: the engine's start (the hero's phone, the
  steps' first matchup, their phone, step 1's words), a roll or a balance, the phone's restart and
  the words each have their own (`nextTask` in home.ts). At 4×: `steps hero` 29–34 ms, `steps
  first` 7–12, `steps roll` median 9–16 ms (worst 34–54, above), `steps refit` 12 (13.6),
  `steps show` 5.1 (7.2), `steps facts` 4.8 (11.5 for the first), measures in the Performance panel.

| Lighthouse, mobile | Accessibility | Best practices | SEO |
| --- | --- | --- | --- |
| `/`, `/pricing`, `/signup`, `/login`, `/forgot`, `/terms`, `/privacy`, `/refunds` | 100 | 100 | 100 when listed; while the site is kept out (§7) the "page is blocked from indexing" audit fails on purpose |

To keep it there: the still frame stays the LCP (no web font or script in its way), the scripts
start after the paint, the engine stays lazy, nothing above the fold waits for the API, and nothing that loads late changes the
height of what is already on screen.

## 7. Search engines

**The public pages are listed** (`INDEXED` on in [shared/site.ts](../shared/site.ts)); nothing
behind the sign-in is:

- [public/sitemap.xml](../public/sitemap.xml) lists `/`, `/pricing`, `/signup`, `/login`,
  `/forgot`, `/contact`, `/terms`, `/privacy`, `/refunds` and the games' pages on `SITE_URL`. A new public page goes in it. It
  has no `lastmod`: a date kept by hand drifts, and search engines ignore one they cannot trust.
- [robots.txt](../public/robots.txt) disallows `/app`, `/account`, `/admin` and `/api`, and names
  the sitemap.
- [public/_headers](../public/_headers) sends `X-Robots-Tag: noindex, nofollow` on `/app`,
  `/account`, `/admin` and their pages, and `noindex` on `/reset` and `/verify`; the Worker's own
  answers (the API, the pages behind the sign-in) send it always
  ([worker/lib/http.ts](../worker/lib/http.ts), [worker/pages.ts](../worker/pages.ts)).
- `/reset`, `/verify` and the 404 page are `noindex` in their `site:head` line too: a one-time
  link indexed would be a page saying the link is invalid.
- Each public page has a title, a description, a canonical URL on `SITE_URL` and the Open Graph
  image (§2, §5).

⚠️ A crawler that obeys robots.txt never fetches a page it disallows, so it never reads its
noindex either: such a page linked from elsewhere can still show up as a bare address with no
text. That is why `/reset` and `/verify` are not in robots.txt: their noindex has to be read.

**Structured data**, on the home page only: a JSON-LD `Organization` (BounceReel, also "Bounce
Reel" as the accounts write it, the 512 px icon as its logo, the contact address, and `sameAs` with
the three accounts from `SOCIAL`) and a `WebSite` it publishes. It is the name and logo Google can
show for the site, and `sameAs` ties the accounts to it: ⚠️ a wrong address there says the site
belongs to somebody else's account, so it only ever comes from `SOCIAL`.

**To hide the whole site again**: `INDEXED` off (every page gets `noindex, nofollow`),
`X-Robots-Tag: noindex, nofollow` back on the `/*` rule in _headers, robots.txt to `Disallow: /`,
and the sitemap out.

## 8. The words

English, short and concrete, written from what the visitor does. **Never invented**:
no testimonials, user counts, ratings, press logos or results; a number on the site is one the
code produces, or none. The browser claim is honest: the studio runs on a computer, in Chrome,
Edge or Brave (both built on Chrome), which record the MP4 the apps take ([recording and export](./recording-and-export.md#3-the-file));
Firefox records WebM, and Safari is not tested.

## 9. The legal pages

[terms.html](../terms.html), [privacy.html](../privacy.html) and [refunds.html](../refunds.html)
are written to match what the code does, each opening with **the short version**, then a list
of contents and numbered sections. `TODO(owner)` comments in each mark the decisions that are
his: who runs the site (`OPERATOR_NAME`, `OPERATOR_PLACE` in [shared/site.ts](../shared/site.ts),
the controller and the party to the terms), the governing law and court (Serbia, Niš proposed),
and a lawyer's reading before taking payments.

On a phone the title and its date stand on the race's deep violet, edge to edge (a `border-image`
that paints past the box, so nothing moves), and the contents of the terms and the privacy policy
are a fold, "Contents, 18 sections" (`.toc-fold`, a `<details>`), each link a 44 px line once open.
Wider, its summary is hidden and the list stands open as before (`::details-content`; a browser
without it shows the fold everywhere). The privacy policy's tables scroll sideways inside their box,
sideways only.

- **Terms**: who may use it (16 and over), the account, the plans and the UTC day, **payments
  through Paddle.com Market Limited, the reseller and merchant of record** (Paddle's buyer terms
  linked; renewing, cancelling in Manage billing, switching plans at once with the difference
  charged or credited, price changes with 30 days' notice, paddle.net for charges; the terms are
  the "Supplier Agreement" Paddle's buyer terms name, and Paddle's three companies are named),
  **reviewed against Serbian, EU, UK and US consumer law**: a change that takes from a paid plan is
  emailed first, with 30 days to end the plan and get the unused part back; liability for
  foreseeable loss to consumers, the cap only for business users; consumers keep their own law and
  courts, Niš only for business users, and Serbian consumers get out-of-court resolution; a
  transfer of the agreement comes with the right to leave and a refund; the videos and what is typed into them, the licence to use BounceReel's parts
  of a video anywhere and to earn with it, **the free plan's watermark, which must stay on**,
  acceptable use, the platforms' trademarks, suspension and leaving, warranty and liability
  within what consumer law allows, changes with 30 days' notice.
- **Privacy**: written for the GDPR and Serbia's Law on Personal Data Protection (ZZPL). What is
  stored and why, each with its legal basis: the email, the password hash, the videos' configs
  and links, the plan and its history, sign-in times, IP addresses only while throttling counts
  them, the session cookie and the hint cookie; what stays in the browser (the theme, the
  studio's settings); who processes it (Cloudflare, Resend) and who else the browser talks to
  (Hugging Face, for the voice model); **Paddle**, which sells the plans under its own privacy
  policy and receives the email and the account's number at checkout, and whose script on
  /checkout is the one third-party script; the subscription the site keeps (Paddle's ids, the
  plan, its status and end date, the price and period it bills and its next charge, the credit,
  never card details); data outside Serbia and the EU
  (Paddle in the UK, under the EU's adequacy decision); how long each is kept; the rights, and the
  Commissioner (Poverenik) and EU authorities to complain to. No tracking cookies, no analytics,
  no ads, nothing sold.
- **Refunds**: Paddle makes them; in full within 14 days of a plan's first payment, for any reason
  (a switch is not a first payment), asked of us or of Paddle (paddle.net), and in the EU through
  Paddle's "Request withdrawal" button; on top of the consumer's legal right (in the UK, 14 days
  after a yearly renewal); cancelling keeps the period paid for; switching down leaves credit,
  never paid out; what does not work is put right or paid back in part; the videos stay.
- **Under the plan cards** (/pricing and the home page, `.plans-terms`): paid plans renew until
  cancelled, and choosing one accepts the terms and the refund policy; the plans' questions say a
  plan renews by itself and how to get the money back. /signup's line: agreeing to the terms (with
  the refund policy) and having read the privacy policy.

⚠️ **Update them when the code changes what they describe**: something new stored, a new
company the browser or the Worker talks to, a plan feature that changes what a video may be
used for.

## Changelog

- 2026-10-20 - page created: the public site on bouncereel.com, its pages and shared parts, the paper and night look, the home page's live hero, the images and how to remake them, speed and Lighthouse results, indexing, the words, the legal drafts.
- 2026-10-20 - a modern look: cool grey and white with the hero and the close on a dark stage, one violet accent, pill buttons, drawings of the studio in the tiles, the hero cycling the three looks with the night look first, a new share image.
- 2026-10-21 - the hero without powers (only the classics that have none, the dice with powers off); night is the cards after dark, so the first frame, the look images and the share image are remade; the sign-up, pricing and privacy words say Free makes one video a day.
- 2026-10-21 - the format is "ball race videos" (headline "Ball race videos, ready to post."); the browser note under the hero and in the FAQ; a powers tile and the watermark question; plan cards by tone, with badges; the new mark, favicon and share image with the address at the bottom; the terms and privacy pages written out in full, with the operator's details from shared/site.ts.
- 2026-10-21 - plan cards: a drawing per tone (ball, mark, trophy), the button above the list, the violet card standing taller in its glow, the dark one in the balls' light, a quieter "Coming soon"; the pricing page no longer says no plan has a watermark.
- 2026-10-21 - the features in three named groups (the race, look and sound, ready to post), one wide card and two in each, with drawings from the product: the real first frame in a phone with its spec sheet and as the loop, film strips for the seed, all four power tags, library rows with thumbnails.
- 2026-10-21 - what the studio does moves onto the stage: each group's main card across the width and two under it, cards lit along their top edge, the race board with glowing balls beside its two controls, the phone in its own light; the step drawings get an edge and the accent's light.
- 2026-10-21 - motion, in CSS alone: the steps as a deck that stacks while scrolling, a progress line under the header, the hero stepping back, things rising in as they arrive, the race lanes racing in, the drawings at work (wave, playhead, loop, floating phone), answers opening smoothly; all off under reduced motion and where scroll-driven animation is missing.
- 2026-10-21 - less air: sections 48–80 px apart (were 72–128), tighter heads, step cards as tall as their content, the stage and its cards tighter; the questions in two columns under their heading instead of beside an empty column.
- 2026-10-21 - motion on the screen's measure: a rise runs from its top 85 % down the screen to the middle (svh ranges, capped at 640 px for the foot of the page); the race lanes, the recording bar and the seed's playhead are stories that play once on their own clock when their card is half in view (one IntersectionObserver in home.ts), no longer scrubbed by the scroll.
- 2026-10-21 - how it works is a working studio: the dice, Length (30–90 s), Finish gap, Look and Sound are real and drive a phone beside the steps (sticky on a desktop, after step 2 on a phone; one race runs at a time), step 3 shows the video as it will be posted under an app's buttons, drawn generically; the deck of stacking steps is gone; the sections under the hero use `content-visibility: auto`.
- 2026-10-21 - the feature cards respond: the race board's Length and Finish gap (in step with the steps') re-run its lanes to the real result, the looks open larger and playing, the power tags pick a sketch of what each does, the narrator card plays the real opening (Kokoro, Heart; a file made on the stills page), the sound card is the steps' Sound again, link pills became dots; `content-visibility` taken out again (a section not drawn yet had no headings for a screen reader), the first frame kept short by `minmax(0, 1fr)` tracks.
- 2026-10-21 - the home page says why the videos work: a lede on the race, its length and nothing to edit; the features regrouped as watched to the end, a new video every day and ready to post (the ten sequences and the buttons' zones in, the seed and sound cards out, the library said to keep settings, not files); a gallery of three real recordings that play while half on screen; questions on how close a race is and making a video again; the narrator said to be on the paid plans; media played from blob URLs for Safari; a noscript line for the plans.
- 2026-10-23 - the privacy page lists whether the studio's first hint was seen among the studio's settings kept in the browser (last updated 23 October 2026).
- 2026-10-23 - the video's first frame carries its opening title, so the still, the looks, the share image and the gallery were made again: the still as `hero/first-frame-2.webp` (was `first-frame.webp`) and the gallery as `<name>-2` (0.84–1.02 MB now, with the bigger numbers and the meters).
- 2026-10-24 - the speed measured again after the overhaul: cold and warm loads apart (FCP and LCP 0.7 s warm, 2.1 s cold, CLS 0), the engine now 45 kB, the steps' costs; a roll can be a long task on a 4× phone (about one in 25), said; Lighthouse 100/100/100 on the eight public pages.
- 2026-10-24 - on `bouncereel.vukcvetkovic.com` for now and kept out of search: `INDEXED` off (every page `noindex, nofollow`), `X-Robots-Tag` on every file, robots.txt disallowing everything, the sitemap gone; the legal pages and the share image name the site from `SITE_URL` (`%SITE_HOST%`); the watermark answer in the questions without the address; the profile picture for the platforms on the stills page (`brand/profile.png`).
- 2026-10-25 - the opening title made for the cover (a lighter wash, the balls and a ball's power over it, the race's labels held back; the meters 40 px further in), so the still (`hero/first-frame-3.webp`), the looks and the share image were made again. The gallery is still the 2026-10-23 recordings.
- 2026-10-25 - the sequences card lists fourteen sequences and 65 pairings (Lucas, Catalan, Tenfold and Collatz added).
- 2026-10-29 - a superadmin sees "Your plan" on no pricing card, and Open studio on the free one.
- 2026-11-02 - the sequences card lists fifteen sequences and 79 pairings (Golden ratio added); the hero rolls and plays no crowds.
- 2026-11-03 - the opening title on panels, with what each ball does, the question under the VS, and the race starting on a small layer with no hold, so the still (`hero/first-frame-4.webp`), the looks, the share image and the gallery (`<name>-3`, 0.87–1.03 MB) were made again; the cover leaves out a ball half under a panel, and the gallery has the 2 s winner card, LAST LAYER! and races won from behind.
- 2026-11-07 - on `bouncereel.com` and listed: `INDEXED` on, robots.txt disallowing only `/app`, `/account`, `/admin` and `/api` and naming `public/sitemap.xml` (the eight public pages), `X-Robots-Tag` off the `/*` rule; the share image made again with the new address.
- 2026-11-07 - the icons as on vukcvetkovic-web: `favicon-32.png`, `favicon.png` (512 px) and `apple-touch-icon.png` drawn from favicon.svg on the stills page and linked from every head instead of the SVG; the browser bar's colour (`theme-color`) follows the theme; a `rel="sitemap"` link on the public pages.
- 2026-11-07 - `data-signups` pairs: the header, the footer, the hero, the close, /login and /signup in an open and a closed version, the build keeping one; a disabled button on the ink stage in the dark cards' look.
- 2026-11-07 - BounceReel's accounts (TikTok, Instagram, YouTube, `SOCIAL` in shared/site.ts): round marks in the footer, three follow cards under the gallery, and an `Organization` with `sameAs` in the home page's structured data.
- 2026-11-07 - Google's "Continue with Google" button (its brand guidelines' look, light and dark) on /login and /signup and Google on the privacy page, as `data-google` pairs dropped while `GOOGLE_LOGIN` is off; the privacy page lists the profile (names, picture) and Cloudflare's picture storage.
- 2026-11-11 - every plan's card says whether it makes Arena Clash ("Every game: ball races, Arena Clash and each new one", or "Ball races; no Arena Clash" among what it leaves out).
- 2026-11-12 - `drawMark` is in src/render/draw.ts, with what both games' renderers share.
- 2026-11-12 - /games, a card for each game (Ball Race, Arena Clash), and the same cards on the home page under the hero; Games in the header and the footer, and in the sitemap; each game's icon (public/games/, `<!-- game:icon -->`) and frame (stills.ts); which plans make a game filled in from the plans (`fillGamePlans`).
- 2026-11-12 - the games' frames at 540 and 270 px, halved step by step, picked by the cards' `srcset`: the Arena Clash frame's strings made waves when a 540 px image was scaled to a 122 px card.
- 2026-11-12 - the Arena Clash card's frame made again: the arena drawn at 92 %, and a moment with no number in the air (`QUIET` in stills.ts).
- 2026-11-13 - the home page for both games and each thing said once: the hero plays a race and an Arena Clash side by side (arena.ts) under "Game videos, ready to post.", one dice for both; the browser note under the stage gone (the hero's Why opens the first question); the games in words, three rules each, no picture; the stage's groups are Ball Race, Arena Clash (flags, a comeback, slow motion and a heartbeat) and both games (narrator, follow button, library), without the race board, the loop, the buttons' zones and the specs, which step 3 says; eight questions, one on choosing an Arena Clash's winner. /games remade: a stage, then a section a game with it playing, its rules, numbers and choices, the arena's flags running past, and six tiles for both games. Fifteen sequences and 79 pairings, as the dice has them.
- 2026-11-23 - the Arena Clash card's frame made again: the row of flags under the ring, the arena at 87 %.
- 2026-11-23 - Goal Rush on the site: a third phone in the hero (pitch.ts, El Clásico first, fanned with the other two), its card (two to a row, three from 1080 px) and its section on /games with its kits running past, a Goal Rush group on the home page's stage, "In every game", a question on crests and photos; everywhere the clubs and players are drawn in their colours, with no crests or photos. Its frames are public/games/goal-rush.webp and -270.webp; the Terms say what the studio makes and that it is not affiliated with any club, league or player.
- 2026-11-23 - the Goal Rush phone plays and deals only the big rivalries (thirteen `SHOWCASES`); its match livelier, on green turf with a crowd (goal-rush.md); the frames made again; 453 players and 201 classics on the card, /games and the home page.
- 2026-11-24 - a page for each game (games/ball-race.html, arena-clash.html, goal-rush.html, game-page.ts): the stage, a video moment by moment, the rules beside the game playing, three clips, the choices, questions, the other games; linked from the home page, the footer and the sitemap. How it works shows each game (a choice over the steps, `data-how`; `show()`, `matchFacts`, `battleFacts`, `dealFlags`), the gallery a clip of each game, the stage's groups Goal Rush first, each linking to its page. The hero's Arena Clash dice deals only known countries (`KNOWN`). Six new clips recorded by scripts/clips.ts; the game pages' moments by stills.ts.
- 2026-11-24 - the plans in dollars, by the year first: the Yearly | Monthly switch over the cards (`#plans-period`), the year as a month with what it is billed and saves, the month with what the year would make it; the games' plan lines say from what a month; the pricing page's questions on Pro against Champion, the year, and every new game first; the site's words on the narrator, the follow button and picking the winner say Champion.
- 2026-11-24 - the plan cards strike the month's price through by the year and say what the year saves in money; each lists what it adds to the plan under it ("Everything in Free, plus"); Compare the plans, a table of every plan, on /pricing and linked from the home page.
- 2026-12-05 - a superadmin's plan preview on the public site: the head draws its frame from `br_preview`, chrome.ts adds its tab (at the bottom edge, clear of the header's links), the pricing page marks the previewed plan "Your plan"; "Your plan" on the violet card reads again (it was white on the light inset).
- 2026-12-05 - Rookie on the site: four plan cards (two by two, one row from 1100 px), its `soft` card and drawing (the ball cracking its layer), "Every paid plan" for a game on every paid plan, the pricing page's questions and description, the home page's and Ball Race's words on the plans.
- 2026-12-05 - the plan cards remade as landscape cards: a panel in the plan's tone (name, price, button) beside everything the plan has and has not (limits as numbers, games as icons, the video and the extras with ticks and dashes); two by two from 1300 px, a row to swipe with a button a plan under it below that; a packed phone layout; the badge on the card's edge; `planGains` gone.
- 2026-12-06 - the redesign's first part (docs/redesign/): the header and the home page's hero in the new look (ink and paper, BounceReel Sans self-hosted in public/fonts, the games' colours, a red for live): one large screen with the three games as channels and a cut to the next game when a video ends, the primary action always a working button (See how it works while sign-ups are closed, beside a Coming soon tag instead of a disabled button); `theme-color` white and black on the public pages; the header's scroll line and lift and the old hero's phones gone; the demos take a `scale`.
- 2026-12-06 - the redesign's design system: src/ui/tokens.css (every token in both themes, BounceReel Sans and Rubik, at zero specificity) imported by site.css (through src/ui/base.css, the parts: buttons, text links, the status tag, the theme toggle, fields, checks, switches, sliders, segmented controls, panels, tags, notices, and the plain elements of a part marked `.rd`) and by style.css; the footer redrawn in it; site.css's own colliding tokens renamed `--old-*`; the preview tab in BounceReel Sans; `scripts/system.html`, built with STILLS=1, shows every part in both themes.
- 2026-12-06 - the redesign's public pages: every public page in the system (`body.rd`, bands); the home page in eight bands (the games as rows, How it works laid out as the studio, the gallery with the follow links, "Made for the first second.", the new plan cards with what each adds, six questions, the end card), 13 phone screens from 19.5; /pricing, /games, the three game pages, 404 and the legal pages converted; the features stage, its drawings, the looks dialog, the power sketch and every scroll-driven rise-in deleted; `fillFeaturePlans` tags what only some plans have.
- 2026-12-06 - the sign-in pages in the redesign's look (a band each, the form beside a frame of a game on a laptop, both sides of the sign-ups and Google switches); the older look's tokens, pill buttons and forms deleted from site.css; Rubik no longer preloaded on the public pages (only the canvases use it, and load it themselves).
- 2026-12-06 - the share image (og.png) redrawn in the design system: black, BounceReel Sans, the hero's headline, the three games as screens with their channels' bars; the look's reasons and values written into §3, so they no longer depend on docs/redesign/.
- 2026-12-06 - colour in planes, at the owner's asking ("too white, too monotonous"): the hero in the deep field of the game on air (changing with the cut, a texture each), the game rows and quiet bands on the games' tints, the mini studio and recordings on the night, "Made for the first second" on the videos' yellow, the plans on the race's tint with the recommended card deep violet, the end card deep violet with the three channels' colours, the footer on the night; the way forward yellow on deep fields; Goal Rush's text green darkened to #12703a for AA on its tint; the share image on the deep violet.
- 2026-12-06 - `/checkout`, the page Paddle's checkout opens over (noindex, without cross-origin isolation).
- 2026-12-06 - the pricing cards ring the signed-in account's plan, "Your plan" on its corner (before Recommended), with Manage billing when Paddle charges it and Open studio on the free plan.
- 2026-12-06 - an account Paddle charges sees Switch to <plan> on the other paid cards, with Paddle's price for the move in a dialog before it happens.
- 2026-12-06 - the yearly saving said as free months ("2 months free", rounded down) on the cards, as a green pill, and on the period switch; the billed line keeps the dollars saved.
- 2026-12-06 - the legal pages for paid plans: Paddle as reseller and merchant of record in the terms (section 6, switching plans, paddle.net), the refund policy rewritten for it, the privacy policy naming Paddle (what it receives, its script on /checkout, the subscription kept, the UK transfer); the plans' questions say Manage billing, switching and who takes the payment.
- 2026-12-06 - sign-ups open: every "Start free" is back, /signup has the form; the closed sides stay in the HTML for closing them again.
- 2026-12-06 - Google sign-in on: the "Continue with Google" buttons on /login and /signup and the privacy page's Google lines are built in.
- 2026-12-06 - the legal pages reviewed against Serbian (ZET, ZZP 2026), EU, UK and US law: the terms' change, liability, courts, out-of-court and transfer clauses, Paddle's three companies and the Supplier Agreement; refunds' EU withdrawal and UK renewal; the privacy page's processors and transfers; the renewal note under the plan cards, two more plan questions, /signup's line.
- 2026-12-06 - two home-screen apps: the site (public/site.webmanifest, from every public page, opening on the home page) and the admin (public/admin.webmanifest, "BR admin", opening on /admin), with a 192 px and a maskable icon drawn by scripts/stills.ts.
- 2026-12-06 - the plans in colour, at the owner's asking ("everything white, nothing marked"): each card on its tone's ground (paper, the arena's tint, the race's deep violet, the night), the games it adds as chips in the games' colours, every new game first on the yellow; the compare table in equal columns with each head on its card's ground, the recommended column tinted all the way down, the games as icons and a yes as a green tick on a round.
- 2026-12-06 - the account's menu in the public header: signed in, the account's round picture at its right opens who is signed in and on what plan, Studio, Your videos, Account, Admin and Sign out; the account asked once a page for the menu and the plans (`memberAccount`), a stale hint cleared; the plans' Yearly / Monthly switch with the chosen side in the deep violet.
- 2026-12-06 - "Chrome, Edge or Brave" where the site says which browsers record the MP4: the hero's note, the browser question (all three built on Chrome) and the terms' section on the service.
- 2026-12-06 - the browser question adds that the studio asks before recording in any other browser.
- 2026-12-06 - the privacy page names the welcome mail among the mails an account gets and among what Resend sends.
- 2026-12-06 - /signup asks for the first name and offers the last, side by side (one above the other under 380 px), the last marked "optional" (`.form-pair`, `.label-optional`); the privacy page says the first name is asked at sign-up.
- 2026-12-09 - the pricing page for an account Paddle charges: Switch to yearly (or monthly) on its own card, Keep my plan when it is set to end, the switch dialog's "Not now" and its words for a move between the month and the year; the plans' questions say a move between the month and the year starts a new period, that Keep my plan takes back a cancellation, and that Paddle collects the tax (it is in the price); the privacy page lists the price, period and next charge the site keeps.
- 2026-12-09 - the payment dock on every page where an account is signed in (src/ui/dock.ts), a deep field in the state's colour with the yellow way forward, as the deep bands; the checkout page as three steps on a field in the state's colour, with the way on for a checkout replaced, closed or paid; the pricing cards' Continue to payment and their wait while a payment goes through.
- 2026-12-09 - the home page's games as three cards in their deep colours, side by side (a row to swipe on a phone), in place of a row each: a phone plays each game's three moments as a story, its rule lit beside it, one card at a time; the rows shared across the three; the drawn-sides note left to How it works, /games and Goal Rush's page.
- 2026-12-09 - phones: the header's links behind a menu button (a deep violet sheet, Start free yellow at its foot); the compare table stacked with the plans' heads staying under the header instead of scrolling sideways; the plan cards each as tall as it is, their names over them and staying in view; How it works with the screen first and the steps as tabs (1 Roll, 2 Set, 3 Record), its choices in equal parts; the gallery and the plans out to the screen's edges, the follow links as three tiles, the narrator's opening smaller; a plain band before a coloured one keeps its space at the foot.
- 2026-12-09 - motion on the home page, at the owner's asking, taken from the videos (§3): the headline's words landing on load, a crawl of real matchups along the hero's foot (`.crawl`, with a Pause), the game cards' numbers rolling up on drums the first time they come into view, a light following a mouse over the game cards and the end card, the narrator's opening read along with its voice (`OPENING_AT`), the plan prices rolling on Yearly / Monthly (here and on /pricing), the end card's three bars filling with the scroll; src/site/roll.ts and home-motion.ts; nothing under reduced motion; Lighthouse performance unchanged (mobile median 80 before and after, desktop 97–98 then 99), CLS 0.
- 2026-12-09 - the plans redesigned at the owner's asking (here and on the home page): each card a tile in its plan's colour on its own ground (Rookie in the arena's blue), the recommended one raised under its flag, the limits and games as a spec sheet, what it adds as a list, every way in filled, the Yearly / Monthly switch with a sliding thumb across from the heading; the comparison in four groups under heads that are the cards' tiles again, with the same buttons, the recommended plan's lane and a yellow tick for what one plan alone has; a tablet gets a table, a phone the stack.
- 2026-12-10 - the home page livelier, at the owner's word, with the taste rules that held the look back out of these docs for good (§3: a rule stays only if it keeps the site fast, accessible, honest or safe): the bouncing ball in every heading, with the hop and the content coming in after it, the hero's falling through the checkered line and the end card's breaking three layers; the dice's tumble and reels, and the cut for a rolled matchup; cards and buttons lifting under a mouse; links that glide; "Made for the first second" on a stage with a scene a line; the game cards' phones wider, with real clips, all three playing; nine recordings in one row; the end card's 3D die; step 3's phone larger; the header clear over the hero with a yellow way in; on a phone the block that says videos are recorded on a computer, Send it to my computer and the bar along the bottom; the headline "Make game videos for Shorts, TikTok and Reels." and its share image; src/site/home.css, ball.ts, reel.ts, feed.ts, die.ts, home-header.ts, phone.ts, home-start.ts; the scripts after the first paint (LCP 2.0 s from 3.0, as Cloudflare serves it).
- 2026-12-11 - a contact page (`/contact`, in the footer and the sitemap): the address, copied on a press, and three cards that open an email with its subject; no form.
- 2026-12-12 - GSAP (`gsap` 3.15) added for the site's motion, at the owner's asking, and the rules it runs under (§3).
- 2026-12-12 - the landing page made over and GSAP's pieces built, at the owner's asking: the hero's screen in the light of the game on air (a round of its colour and its arena's rings), landing as the page opens and leaning towards a mouse, the way in larger with a shine, a shorter line, and on a phone the computer block under the game so the whole game is on the first screen; colour in every band (the recordings on the arena's sky, the questions on the pitch's tint, the games' row on the race's tint, the end card the whole band on every page, with confetti and a finish line into the footer); the games as a scroll story on a laptop (CSS sticky, ScrollTrigger scrubbed: game-story.ts); the recordings' viewer (a dialog, Flip: viewer.ts); the hero's ball falling through by ScrollTrigger where there is no scroll timeline (ball-scroll.ts); the ball, the landing words, the drops and the drums on /games, the game pages, /pricing and /contact, with colour where they were white (game pages' rules on the yellow and questions on the night, the other games on their deep fields, /games' facts on the yellow, the comparison and the plans' questions on tints, the sign-in pages on the race's tint); one set of easings and durations in tokens.css, read by the scripts (timing.ts); ScrollTrigger enabled only while the page scrolls (motion.ts), no `ScrollTrigger.config()`; the stills unchanged (the first frame is the same).
- 2026-12-13 - phones: the games' row no longer scrolls up and down under a finger (the drums' waiting columns reached past its foot, so the page stuck and the cards slid up over an empty field); every row to swipe scrolls sideways only and the drums clip in a window of their own; each game card fits one phone screen (890 px at 390 to about 515), the phone beside its rules, with the three games named over the row.
- 2026-12-13 - the hero's ball stays its headline's full stop as the page scrolls, at the owner's word (falling on through the finish line, it landed nowhere); ball-scroll.ts gone. GSAP without ScrollTrigger: the games' story reads the scroll itself (game-story.ts), so no listeners pile up and no layout runs at each scroll's start (motion.ts); 15.6 kB less on a laptop, none of GSAP on a phone until the gallery is near.
- 2026-12-13 - GSAP out, at the owner's word, with nothing on the page moving otherwise: the games' story and its cut, and the viewer's grow and shrink (a FLIP), by the browser's Web Animations API on the same easings and durations (game-story.ts, viewer.ts); motion.ts and `curve()` gone; the viewer 1.0 kB from 8.9 (and GSAP's core, 24.1 kB, no longer fetched).
- 2026-12-13 - the mobile pass, every public page on a phone (to 760 px; laptop and tablet unchanged): 44 px targets 8 px apart in the header, the footer, the hero's channels, the crawl's Pause and the text links standing alone; the footer in one screen (columns as rows); the last band running into the footer with no white between; the plan cards fitted to one screen (price and deal on one line, specs two by two, what a plan adds as tags, no drawing) and the comparison one group at a time under tabs; /games' bands and the game pages' heads with the screen beside the numbers, the facts as rows to swipe, How it plays with its second screen rising out of the band's foot, ledes without the sentence the band under them repeats (`.phone-cut`); the contact cards with their mark beside the heading; the sign-in pages with a game's frame under the form; 404 with the ball falling through broken layers; the checkout's steps a dot over each word; the legal pages' title on the race's deep violet and their contents folded; the privacy tables scrolling sideways only.
- 2026-12-13 - the privacy policy says how an account was made is kept (with an email address and a password, or with Google; `users.signup_via`), last updated 13 December 2026.
- 2026-12-13 - the newsletter on the site: its form in the footer, the unticked box on /signup (over both ways in), `/newsletter` for its mails' links (noindex); the privacy policy's newsletter row (consent, withdrawn any time), Resend's part, how long it is kept, and the right to withdraw consent.
- 2026-12-13 - under the home page's three games, one dimmed line: Mega Merge, a fourth game, coming soon to Champion (`.game-soon`); the pricing page and the plans leave a game still being made out.
