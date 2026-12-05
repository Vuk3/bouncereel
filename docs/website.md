# Website

The public site on `https://bouncereel.com` (`SITE_URL`), listed by search engines: which page is where, the parts the pages share,
the look, the home page and its live race, the images, speed, search engines, the words, and
the legal pages. Accounts, plans and the admin area are in
[accounts-and-billing](./accounts-and-billing.md); the studio is everywhere else.

| I need to change... | Touch |
| --- | --- |
| a page's words | its HTML file at the root: [index.html](../index.html), [pricing.html](../pricing.html), [games.html](../games.html), [signup.html](../signup.html), [login.html](../login.html), [forgot.html](../forgot.html), [reset.html](../reset.html), [verify.html](../verify.html), [terms.html](../terms.html), [privacy.html](../privacy.html), [refunds.html](../refunds.html), [404.html](../404.html) |
| the header, the footer, the shared head | [src/site/partials/](../src/site/partials/) (`header.html`, `footer.html`, `head.html`) |
| a new page | its HTML file, its line in `PAGES` in [vite.config.ts](../vite.config.ts), and its address in [public/sitemap.xml](../public/sitemap.xml) if search engines should list it (§7) |
| the look: colours, type, components | [src/site/site.css](../src/site/site.css) (tokens at the top) |
| the live race in the hero | [src/site/hero.ts](../src/site/hero.ts); when it loads: [src/site/home.ts](../src/site/home.ts) |
| the live Arena Clash and Goal Rush in the hero, on /games, on the game pages and in How it works | [src/site/arena.ts](../src/site/arena.ts) `ArenaDemo`, [src/site/pitch.ts](../src/site/pitch.ts) `PitchDemo` (§4) |
| a game's own page | [games/ball-race.html](../games/ball-race.html), [games/arena-clash.html](../games/arena-clash.html), [games/goal-rush.html](../games/goal-rush.html); its phones and clips [src/site/game-page.ts](../src/site/game-page.ts) (§4, The game pages) |
| the recorded clips' player (home page, game pages) | [src/site/gallery.ts](../src/site/gallery.ts) `gallery`, `wholeFile` |
| the pricing cards | [src/site/pricing.ts](../src/site/pricing.ts); what a plan includes, in words: `describeFeatures` in [shared/features.ts](../shared/features.ts) |
| the sign-in forms | [src/site/auth.ts](../src/site/auth.ts) |
| the hero's still frame, the looks, the share image | [scripts/stills.ts](../scripts/stills.ts) (section 5) |
| indexing: robots, noindex, the sitemap | `INDEXED` in [shared/site.ts](../shared/site.ts), [public/robots.txt](../public/robots.txt), [public/sitemap.xml](../public/sitemap.xml), [public/_headers](../public/_headers), `noindex` in a page's `site:head` line (§7) |
| BounceReel's own accounts (TikTok, Instagram, YouTube) | `SOCIAL` in [shared/site.ts](../shared/site.ts): the footer's marks, the follow cards under the gallery and `sameAs` in the home page's structured data all come from it (§2, §4, §7) |
| an old address that moved | [public/_redirects](../public/_redirects) |
| the contact address, the canonical origin, who runs the site (the legal pages) | [shared/site.ts](../shared/site.ts) `CONTACT_EMAIL`, `SITE_URL`, `OPERATOR_NAME`, `OPERATOR_PLACE` |
| a game's icon, its card on the home page and on /games | [public/games/](../public/games/) `<id>.svg` (written into a page by `<!-- game:icon <id> -->`), `.game-card` in [site.css](../src/site/site.css), which plans make it `fillGamePlans` in [src/site/pricing.ts](../src/site/pricing.ts) (§4) |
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
| `<!-- site:header -->`, `<!-- site:footer -->` | the header (Pricing, Sign in, Start free / Open studio, the theme toggle) and the footer (the plans, the legal pages, the contact address) |
| `<!-- app:head -->`, `<!-- app:theme -->`, `<!-- admin:nav -->` | the same for the account page and the admin area, which use the studio's stylesheet |
| `data-signups="open\|closed"`, `data-google="on\|off"` on an element | one of the two versions of a place that depends on a switch in shared/site.ts (`SIGNUPS_OPEN`, `GOOGLE_LOGIN`): the build keeps the side the switch names, without the attribute, and drops the other, again until nothing changes, so a pair inside a kept one is picked too (`pairs()`). Sign-ups: the header, the footer, the hero and the close, /login and /signup (its title, description, section and script); Google: the "Continue with Google" button on /login and the open side of /signup, and the privacy page's lines on Google and its cookie. A marked element must not contain an element of its own tag. What each side says: [accounts-and-billing](./accounts-and-billing.md#sign-ups-closed) |
| `<!-- site:social -->`, `<!-- site:follow -->`, `%SAME_AS%` | BounceReel's accounts, from `SOCIAL` in [shared/site.ts](../shared/site.ts): the footer's row of round marks (each named "BounceReel on …" for a screen reader), the home page's three follow cards, and the JSON list of their addresses. Each opens in a new tab with `rel="me"`. The marks are the networks' logos from Simple Icons 16.36 (CC0), inline in the text's colour |
| `%CONTACT_EMAIL%`, `%SITE_URL%`, `%SITE_HOST%`, `%OPERATOR_NAME%`, `%OPERATOR_PLACE%` | the constants in [shared/site.ts](../shared/site.ts) (`%SITE_HOST%` is the address without `https://`, as the legal pages name the site) |

**The boot script** in the head runs before first paint: a saved dark theme
(`bouncereel:theme`, shared with the studio, [src/ui/theme.ts](../src/ui/theme.ts)), and the
signed-in hint (`br_hint`, [accounts-and-billing](./accounts-and-billing.md#2-sessions-and-cookies)),
which sets `html[data-member]`: CSS then shows the elements marked `data-member` ("Open
studio") instead of those marked `data-guest`. No request is made to know it, so a visitor from
a link in a bio costs the Worker nothing. With the hint, a superadmin's plan preview
(`br_preview`, [accounts-and-billing](./accounts-and-billing.md#previewing-a-plan)) sets
`html[data-preview]`, which draws the preview's frame ([src/ui/preview.css](../src/ui/preview.css),
imported first by site.css as by the studio's sheet).

Every public page loads [src/site/chrome.ts](../src/site/chrome.ts) (the theme toggle, and during
a plan preview its tab, the one time a public page asks for the account), and its own script
where it has one.

## 3. The look

A product site, quiet around one thing: the games playing live on a dark stage. The identity is its own,
modern and plain, so the videos (which have looks of their own) are what stands out:

- **The ground** is cool paper grey (`#eff1f5`) with **white tiles** (22 px corners, a 1 px
  edge, no resting shadow); a block inside a tile (the drawings) is a step back towards the
  ground. **The dark theme** is the same place at night: `#07090e`, tiles a step above it.
- **The stage** (`.stage`) is the ink (`#0b0e16`, 32 px corners): the hero, what the studio
  does, and the close of the page, so the page alternates ink and grey. It re-declares the
  colour tokens, so buttons, chips and text on it read right with no rule of their own.
- **One accent**, the violet of the Fibonacci ball (`#6a46ff`; white on it is 5.1:1), for the
  action that matters on a page (a pill button) and for links. The sky blue of its rival
  (`#0ea5e9`) appears only beside it, in the drawings, as the second team, and in the light
  behind the phone.
- **Rubik**, the video's lettering, sets everything: 700 with tight tracking (−0.035 to −0.04 em)
  for headings, 400 at 17 px for text, muted grey (5.5:1) for what is secondary.
- **Buttons are pills**: violet for the way forward, a hairline outline for the rest. Disabled
  ones (an upgrade before billing exists) go grey.
- **The mark** ([public/mark.svg](../public/mark.svg)): the violet ball with a fading comet
  trail, falling onto three sky-blue layers, the top one broken: the video's own picture in
  one shape. It sits before the name in the header, the studio and the admin area, with no
  tile behind it; the favicon is the same mark on an ink tile, so it reads on any tab.

The phone's browser bar takes the page's colour (`<meta name="theme-color">` in every head:
`#eff1f5`, and `#07090e` in the dark theme, from its `data-dark`): the head's boot script sets
it before first paint, and the theme toggle with the theme
([src/ui/theme.ts](../src/ui/theme.ts)). ⚠️ It repeats `--bg` (site.css) and `--paper`
(style.css) and has to change with them.

The pieces, each used where it carries information:

- **the phones**: a game playing live in a dark bezel. The hero has three, a race, a Goal Rush and
  an Arena Clash, fanned from 640 px (the two outer ones 48 px lower, so the three read as a set
  and not a wall), in a row that scrolls sideways a phone at a time under 640 px, in the balls'
  light (violet, green, sky), each with its game's icon, name and what it plays under it;
  the one beside How it works plays what the steps set; each section of /games has its game's;
- **pieces of the studio** in the step tiles, each a small screen with an edge and the accent's
  light from above, and real (section 4): the dice with the matchup it rolled and how it ends;
  Length, Finish gap, Look and Sound; the video as it will be posted, its first frame under an
  app's buttons beside its length, the loop and the file;
- **the gallery**: three real recordings in phones, one per look, each playing while it is half
  on screen, a button in its corner to pause it;
- **the cards on the stage**, under their words, and the ones that look like a control are one
  (section 4): the four power tags, each picking a small sketch of what it does; the narrator's
  real opening and a player that says it; the dice's fifteen sequences with their first numbers;
  and drawings, HTML and CSS with the site's own images, `aria-hidden` where the card's words say
  the same: flags running past in two rows over the dice's regions; two flags' strings over a
  battle, the winner under its rival until late; a flag with its count red and beating and the
  slow motion tag; the video's red follow button and the hand that taps it; library rows with a
  thumbnail and, as a dot filled or not, which links are pasted;
- **the three looks** side by side, as the renderer draws them, each opening larger, playing.

Every colour is a token on `:root`, redefined under `html[data-theme='dark']` (the toggle,
[src/ui/theme.ts](../src/ui/theme.ts); light by default). Mobile first: one column, the header
keeps the name, Sign in (or Studio) and the theme below 480 px (How it works and Pricing below
720 px are in the footer, Start free is the hero's first button). Nothing scrolls sideways at
360 px. Focus is a visible 2 px outline; under `prefers-reduced-motion`, nothing moves.

**Motion** (the end of [site.css](../src/site/site.css)) is a system in three registers, as on
vukcvetkovic-web, in CSS:

| Register | What moves |
| --- | --- |
| arrive | the hero's words rise in one after another at load, the phones settle into place (moved, never faded: the race's still frame is the LCP) |
| scroll | on `view()` and `scroll()` timelines: a line under the header fills as the page goes down and the header lifts off it; the hero steps back (smaller) as it leaves; headings, feature cards, plans, questions and the close rise in as they arrive, from their top 85 % of the way down the screen to the middle, side by side a step apart; the looks rise, library rows and the matchup's rows in step 1 slide in |
| answer | the violet button lifts under the pointer; an answer in the questions opens to its height instead of jumping (`::details-content`) |

And the drawings at work, small and composited: a voice's wave, the flags running past, a
count beating, the hand tapping the follow button; the voice's wave moves only while the
opening plays. The gallery's videos play while half on screen, but not under reduced motion, where only their
button starts one.

- **Nothing is hidden by default.** Every rule is inside `prefers-reduced-motion:
  no-preference`, the scroll-driven ones inside `@supports (animation-timeline: view())` too, so
  Firefox, a page without JS, or a reader who asked for less motion sees the whole page, still.
- ⚠️ **`overflow: clip`, never `hidden`, around anything animated on the scroll.** `hidden` makes
  a scroll container, the element's `view()` timeline measures against that box instead of the
  page, and the animation never moves: hence `clip` on `.features` and `.piece`.
- Keyframes use `translate`, `scale` and `rotate`, never `transform`. A rise's range is in
  `cover` svh, so it lands at the same place on any screen and for any height: from
  `cover 15svh` (its top 85 % of the way down) to `cover min(50svh, 640px)` (its top at the
  middle). The 640 px is the foot: the least page under the close's top is 757 px (at 1920 wide),
  and a range that ends past the page leaves the element half-way. Measured at 1440×900,
  1280×720 and 1920×1200: every rise starts at 0.84–0.85 of the screen's height and ends at
  0.49–0.50. LCP 2.08 s and CLS 0 on a
  slowed phone with it all running.

## 4. The home page

In order, each thing said once: the hero on its stage (the headline **"Game videos, ready to
post."**, what they are in two sentences: balls racing through ever bigger numbers, flags
cutting each other's strings and football matches with a spinning goal, balanced to end at the
length you pick, recorded as a vertical MP4 with nothing to edit; Start free and See the games, a
line saying it records in Chrome or Edge on a computer, whose Why opens that answer in the
questions, three specs, and **the three games playing**, a phone each, with one dice for all
three); **the games** (`#games`) in words, a card each
(below); **how it works**, a small working studio shown with a race (below): three steps (roll a
matchup → choose length, look, sound and narrator → post it as it is), each a card with its
words beside the piece of the studio it is about, and the phone that plays what they set; **the
gallery**, three recordings from the studio (below); what the studio does, **on the stage, in
four groups**, each under its name (a game's under its icon) and a line, one card across the
width (the group's main drawing) and two side by side under it: **Ball Race** (the three looks;
fifteen sequences, 79 pairings; powers, for a twist), **Arena Clash** (199 flags, any matchup:
flags running past and the dice's regions; it ends on a comeback; slow motion and a heartbeat),
**Goal Rush** (157 clubs and 453 players: the clubs' kits running past, with "Drawn in their
colours: no crests or photos." under them; the derbies and classics as the studio names them;
GOAL! over a scoreboard, with players' shirts and numbers) and **in every game** (a narrator who
asks for a pick; a follow button in the video; the library); the plans (from `GET /api/plans`);
questions, nine, under their heading in two columns
of their own (one list on a phone); the last call to action on the stage; the footer. What only a
paid plan makes is said where it comes up: the narrator's, the follow button's and the powers'
cards say "the paid plans", never a plan's name, and step 2's line says what the free plan makes.
The length, the loop, the file and the apps' buttons are step 3's alone; no card says them again.

**A game card** (`.game-card` in [site.css](../src/site/site.css)), on the home page, is the
game in words, with no picture (the hero's phones are a screen above): its icon and name, which
plans make it, a line on what it is, its three rules numbered (what happens in bold, how under
it), and the way to its part of /games, under a strip in its own colours (the race's two balls,
the arena's strings, the pitch's green). The cards stand two to a row, Goal Rush across both,
and three to a row from 1080 px. Goal Rush's card and section say under the rules that clubs and
players are drawn in their colours, with no crests or photos (`.game-note`): the real ones are the
owner's alone ([goal-rush](./goal-rush.md#3-the-sides-and-their-pictures)), and nothing on the
site asks for them. On [/games](../games.html) each game has a section instead: its phone
playing it ([src/site/games-page.ts](../src/site/games-page.ts): `Hero` from hero.ts for the
race, `ArenaDemo` from arena.ts for the arena, `PitchDemo` from pitch.ts for the match) on a
stage of its own in its colours, beside its icon, name and plans, a line on what it is, **how it
plays** (the three rules, each on a tile), four numbers (the race: 15 sequences, 79 pairings, 3
looks, 4 powers; the arena: 199 flags, 2–12 a battle, 6 regions for the dice, 4 in 5 on a
comeback; the match: 157 clubs, 453 players, 201 classics, 4 in 5 a comeback or a late winner) and
**what you choose**, as chips; the arena's the other way round, with its flags running past under
both, and the match's clubs' kits under its own. The page opens on its stage (what the games are,
a tile linking to each) and ends on **in every game**, six tiles (the length
you pick, a narrator, a follow button, a loop with no cut, the library, ready to post), then the
close. A game's icon is [public/games/](../public/games/)`<id>.svg` written into the page at
build time (`<!-- game:icon <id> -->`, `gameIcon` in [vite.config.ts](../vite.config.ts)), so it
needs no request and scales with its box; the Videos page and anything else that builds its
markup in a script shows the same file in an `<img>`. Which plans make a game is written in the
page ("Every plan", "Paid plans") and filled in from `GET /api/plans` once it answers
(`fillGamePlans` in [pricing.ts](../src/site/pricing.ts), `gamePlans` in
[shared/features.ts](../shared/features.ts)): "Every plan", or the plans and the least they cost
a month paid by the year ("Pro and Champion, from $7 a month"; "Every paid plan, from $4 a month"
when every plan but the free one makes it), so it follows what the admin area sets. Four plans
sit two by two, and in one row from 1100 px (`data-count` on the list). A new game is a card on the home page, a section on /games, a phone in the hero, its icon,
its frame (§5) and its line in `GAMES`.

**A feature card** (`.fcard` in [site.css](../src/site/site.css)) sits on the stage in the balls'
light, lit along its top edge: its title and a line or two first, then its drawing filling the
rest. Nine things in one grid read as a pile, and a group's name in a column of its own left a
hole under it; a tall card beside two short ones left one above its drawing. So every group has
the same shape, and a drawing gets the width it needs (the three looks at a third of the stage
each, the flags the whole card).

**The cards that look like controls are controls** ([src/site/home.ts](../src/site/home.ts)),
working on the steps' matchup where they share something with the steps:

- **The three looks** are buttons: one opens a dialog (`#look-dialog`, under the sections) with a
  phone playing the steps' matchup in that look, and the next or previous look; only that phone
  plays while it is open. Escape, Close or a press outside closes it.
- **The powers** are a radio group of the four tags; the picked one plays in a small box, a ball
  hitting a floor and doing what the tag says (`powerDemo`): a sketch on a canvas, not the
  engine, running only while the card is on screen; a still under reduced motion.
- **The narrator** card quotes the classic's real opening (`autoScript`) and plays it as Kokoro
  says it in Heart, a file made once (section 5) and fetched whole on the first press (see the
  gallery for why); the press pauses it again, and the wave moves only while it plays.

**The gallery** (`gallery` in [gallery.ts](../src/site/gallery.ts)) shows a recording of each
game, made smaller and silent (section 5): El Clásico (Goal Rush), the four biggest countries
(Arena Clash) and Tribonacci against Tripling (Ball Race, night), each in a phone with its game,
its length and a link to the game's page under it. A video plays, muted and looping, only while it is half on screen, and pauses when
it leaves; its button pauses it, and the screen then leaves it paused until the button plays it
again. Under reduced motion nothing starts by itself: the button plays it. Without JS each keeps
the browser's own controls and its poster.

**Under it, where the videos are posted** (`.follow`): "Watch more." and a line, then a card
for each of BounceReel's accounts (`<!-- site:follow -->`): the network's mark on an inset
square, its name and handle, and a Follow pill; three across from 760 px, one under another on a
phone. The marks are in the ink rather than the brand colours, and a card turns to the accent on
hover (the border, the mark, the filled pill), as the page points with one colour. It rises in
with the section heads.

⚠️ **The page fetches its media whole and plays it from a blob URL** (`wholeFile` in home.ts):
the gallery's videos when one is first wanted, the narrator's opening on the first press.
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
line, by its buttons, "Records in Chrome or Edge on a computer", whose Why opens the first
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
sequence against sequence, with nothing the opening would have to explain. Under the phone,
the look and the two sequences.

- **The first paint is a still frame** ([public/hero/first-frame-4.webp](../public/hero/first-frame-4.webp),
  540×960, ~34 KB, the night look, the video's opening title over it), an `<img>` with `fetchpriority="high"`: the LCP. The engine loads after the
  page has (`requestIdleCallback`), waits for Rubik (a canvas never loads a web font itself),
  draws the same first frame over the still and fades it in, so the swap does not show.
- It draws **at half the video's size** (540×960 under a 0.5 scale): the hero's phones show it at
  most 232 px wide, /games' 270 (less on a short screen), and a quarter of the pixels is a quarter of the fill work. Nothing in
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
the next one while the one on screen plays, so it never holds the page. It plays when the hero's
race does (`share` in home.ts), loads with it, and never under reduced motion; under the phone,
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
photos. Balanced a seed at a time, 8 ms a frame (`balanceSoon`), it plays when the hero's race
does; under the phone, the derby's name and the two sides (`describeMatch`).

**The game pages** ([games/](../games/), [src/site/game-page.ts](../src/site/game-page.ts)), one
a game, everything about it, linked from the cards (Everything about it), the stage's groups, the
gallery, the footer's Games column and the sitemap. Each is built the same way, its own words:

- **The stage**: the game's icon and name, what it is, four numbers, the way in (Start free or
  Open studio, See the plans), which plans make it (`data-game-plans`), and the game playing in a
  phone in its own light (`--game-glow-a`, `--game-glow-b` on the page's main).
- **A video, moment by moment**: five frames of its first showcase from the renderer (four for the
  race), each with the second it shows and what happens there (public/games/<game>/, section 5);
  a row to swipe under 1100 px.
- **How it plays**: six rules beside the game playing on its stage, another showcase than the
  stage's (`data-first`); on a phone the stage comes first.
- **Watch it played**: three recorded clips (section 5).
- **What you choose**: six tiles, then the flags or the kits running past, or the race's looks; on
  Goal Rush's, the line that there are no crests or photos.
- **Questions** about the game, **the other games** (a card each with its frame), and the close.

Every phone (`data-play`: `race`, `battle`, `match`) is the studio's engine, as the hero's: each
runs only while it is on screen, loads after the page has, never under reduced motion (the stills
stay); `data-first` the showcase it opens on, so no two on a page play the same.

**How it works is a working studio, not pictures of one** ([src/site/home.ts](../src/site/home.ts),
the engine's side in [src/site/hero.ts](../src/site/hero.ts), arena.ts and pitch.ts). A choice of
game over the steps (the studio's segments, each game's icon and name) shows the steps of one game
at a time: every step has a version a game (`data-how`), and the phone beside them is that game's.
The steps set a matchup and the phone plays it, replaying it until the steps change it. For an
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
  [src/style.css](../src/style.css)), so the drawing is honest about what sits under them.
- **One race at a time**: of the two phones on screen, the more visible plays and the other holds
  its frame (`share` in home.ts). Under reduced motion the engine loads on the first roll or
  change, draws that first frame and stops; every control still works.
- From 64rem wide the phone is sticky beside the steps; narrower it comes after step 2, under
  the controls that change it, which is why the steps are two lists. The cards follow each
  other: a deck that slid each card over the one before hid the covered card's controls.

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
page always says what the studio and the server enforce. **By the year first**: over the cards, on
/pricing and on the home page, a switch (`#plans-period`, the studio's segments) of Yearly, with
what it saves at most ("Save up to 22%"), and Monthly, shown once a plan is sold by the year. By
the year a card gives the year's price as a month, the month's struck through under it with what
the year saves in money, and what is billed once a year ("$7 / month", "~~$9~~ Save $24", "$84
billed once a year"; `priceLines`, `yearSaving`); by the month, the month's price and what the
year would make it ("$9 / month", "or $7 a month, billed yearly"); the free plan "$0" and "Free,
no card needed". **A card shows everything its plan has and has not**, the same parts in the same
places on every card, so the cards compare at a glance. **Compare the plans** (on /pricing, `#compare`, `compareTable`) is every plan
side by side, a row a thing a plan decides, ticks and dashes for what is one or the other, its
first column fixed while a phone scrolls; the home page links to it under its cards. Nothing can
be bought yet: sign-ups and payments stay off, every button says Coming soon. **Each card has its plan's tone**
(set in the admin area, [accounts and billing](./accounts-and-billing.md#6-plans-and-features)),
and the tone colours the card's panel and brings its drawing (`planEmblem` in
[src/site/pricing.ts](../src/site/pricing.ts)), so the plans climb as a race does:

- `plain`, for the free plan: a quiet grey panel, an outline button, a ball on its first layer;
- `soft`: a violet wash, the ball cracking its layer;
- `bold`, the plan the page points at: the violet panel, a white button, the BounceReel mark on a
  white tile, and the card ringed in the accent over a violet glow;
- `dark`, the top plan: the ink stage in the two balls' light, the winner's trophy, and the
  balls' colours as the card's ring.

**A card is landscape** (`planCard`): on the left, an inset panel in the plan's tone with the
drawing and the name, one line on who the plan is for (two lines' room, so prices side by side
start level), the price (the number large with its sign small, "/ month" after it), the deal and
what is billed, and **the button** at the panel's foot, level on cards side by side. On the right,
on the card's white and alike on every card: **Limits**, three tiles with the number large (videos
a day, the longest video, videos kept; "No limit", "All"); **Games**, a tile each with its icon,
grey, faded and dashed where the plan does not make it, and "Every new game, first" ticked or
dashed beside the title; then **Video** (the looks as chips, the plan's in the accent and the
others struck through; music or silent; the narrator; the watermark) and **Extras** (powers, the
follow button, picking who wins, your own words), a tick for what the plan has and a dash and grey
for what it has not. Nothing is behind a tooltip; a screen reader hears "(not included)". The
badge ("Everything") sits on the card's top edge. The cards are the one tile on the site with a
resting shadow: they are what the page sells.

**From 1300 px the four are two by two**, a little wider than the page (up to 1280 px), each
about 630 × 340. **Under 1300 px they are a row to swipe** a card at a time, out to the screen's
edges with the next card's edge in view, and under it a button a plan (the one in view marked)
between a back and a next arrow (`planNav`; the arrows go under 520 px, where the names fill the
width). A card narrower than both its halves (a phone's) puts the panel over the rest
(`flex-wrap`), and a container query (`@container plan`) packs it: the price under the
description with the deal beside it, the looks on one line beside their title, the video's and
the extras' lines two by two. Two by two each card rises in as it arrives; the row to swipe
rises as one, since a card's `view()` would measure against the row.
A plan without a price says "Coming soon" in the price's place, quieter than a price. The
default plan's button is Start free (or Open studio); every other one reads "Upgrades open
soon", disabled, while billing is off. A signed-in visitor sees "Your plan" on theirs; a
superadmin, on no plan, on none ([accounts and billing](./accounts-and-billing.md#7-subscriptions)), but on the
plan it previews. On the violet and the ink cards "Your plan" is white on a light veil of white. The
admin area draws each plan with the same drawing, price, list, tone and badge. Until the plans
arrive the list keeps 80 % of a screen, so what follows starts below the fold and does not jump
(layout shift). Without JavaScript they never arrive: under `@media (scripting: none)` that space
goes, and a `<noscript>` line under the list says the plans need it (here and on /pricing).

## 5. The images

All drawn by the studio's renderer, so they are what a video looks like, by
[scripts/stills.ts](../scripts/stills.ts):

| File | What | Size |
| --- | --- | --- |
| [public/hero/first-frame-4.webp](../public/hero/first-frame-4.webp) | the hero's first frame, its opening title and all: Fibonacci vs Slow Factorial balanced to 30 s, night; also the first paint of the steps' phone and of step 3, whose defaults are that race. The `-4` is a new name for a frame that changed in a way that shows (the title, its lighter wash, then its panels): a browser keeps `/hero` a week, and the old name would show the old still under the new first frame | 540×960, ~34 KB |
| [public/looks/](../public/looks/) `paper.webp`, `cards.webp`, `night.webp` | the same race 55 % of the way, the top box as the studio's look picker crops it | 480×416, 15–17 KB each |
| [public/games/](../public/games/) `ball-race.webp`, `arena-clash.webp`, and each at `-270.webp` | each game's frame for its card (§4): the race in the night look 55 % of the way, as the looks have it; an Arena Clash of China, India, the United States and Russia (the four biggest countries, the owner's pick) balanced to 30 s, an eighth of the way and then on to a moment with no "+10" or "-34" in the air (`QUIET`: on a still card they read as stuck to the balls), with its title (`SHOWCASE` in stills.ts). Each halved from the full frame step by step (`halved`), and the card's `srcset` picks the size nearest the one it shows: scaled down in one step, by the canvas or by the browser to a 122 px card, an Arena Clash's hundreds of strings beat into waves (moiré), averaged step by step they make the wedge they are. Made again when either game's look changes | 540×960 (30 and 60 KB) and 270×480 (13 and 17 KB) |
| [public/games/](../public/games/) `goal-rush.webp` and `goal-rush-270.webp` | the Goal Rush card's and the hero's frame: El Clásico (Real Madrid against Barcelona, the drawn kits) balanced to 30 s, at a moment with no goal being celebrated and no POST! in the air (`midMatch`, `QUIET_GOAL` in stills.ts), its title and board, the turf and the crowd; halved as the others are | 540×960 (38 KB) and 270×480 (14 KB) |
| [public/games/](../public/games/) `ball-race.svg`, `arena-clash.svg`, `goal-rush.svg` | not from the stills page: each game's icon, drawn by hand on a 48-unit grid as a tile in one of the site's colours, so it reads on the dark thumbnails and at 22 px (the race's ball falling on its layers on violet; the arena's white ring with a white and a dark ball and their fans on sky blue: on the stage's ink it was lost on a dark thumbnail; the match's ring with its goal at the edge and a ball flying in on green). Written into the pages (§4) and shown as an `<img>` on the Videos page | 1–2 KB |
| [public/og.png](../public/og.png) | the Open Graph and Twitter image, as the hero: the ink, the mark and the name, the headline, one line on what it makes, and at the bottom the address (`SITE_HOST`, narrowed if it would reach the phones), then a violet rule and "Free to start"; two phones (night, paper) in the balls' light. Made again when the address changes | 1200×630, ~300 KB |
| [public/favicon-32.png](../public/favicon-32.png), [public/favicon.png](../public/favicon.png), [public/apple-touch-icon.png](../public/apple-touch-icon.png) | the icons every head links (the app's too), one drawing at three sizes: [public/favicon.svg](../public/favicon.svg) drawn from the vector at each size, never scaled down from a bigger PNG (that is what makes a favicon soft in the tab strip). 32 px for the tab, with the tile's rounded corners; 512 px for Google's results and Search Console and 180 px for the iOS home screen, filled to the edge with the ink, since those crop or round the square themselves and iOS turns a transparent corner black. The SVG is no longer linked: the PNGs are what every browser and Google read | 32, 512 and 180 px square |
| [brand/profile.png](../brand/profile.png) | not for the site: the profile picture for Instagram, YouTube and TikTok, the mark on the ink in the balls' light, sized to stay inside the circle each shows it in (offered at `./brand/profile.png` on the stills page) | 1080×1080, ~940 KB |
| [public/voice/opening-heart.m4a](../public/voice/opening-heart.m4a) | not an image: the narrator card's opening, the classic's `introLine` said by Kokoro in Heart, the studio's own narrator (the page's "Make the opening" button; a WAV, then `ffmpeg -i opening-heart.wav -ac 1 -c:a aac -b:a 48k -movflags +faststart opening-heart.m4a`) | 16.8 s, AAC 48 kb/s mono, ~95 KB |
| [public/gallery/](../public/gallery/) `primes-vs-squares-3`, `doubling-vs-fibonacci-3`, `tribonacci-vs-tripling-3`, each `.mp4` and `.webp` (`-3` for the same reason as the still: recorded again when the first frame changed) | not from the stills page: the gallery, three takes made with Record on an account with every look (the built-in matchup of that name, 30 s, music only or silent, since the file drops its sound; paper, cards and night; ⚠️ Chrome holds a page's second download until it is allowed, so take each file as it lands), then `ffmpeg -i take.mp4 -an -vf fps=30,scale=540:960:flags=lanczos -c:v libx264 -profile:v high -preset veryslow -tune animation -crf 30 -pix_fmt yuv420p -movflags +faststart <name>.mp4`; the poster is the take's first frame as a WebP at 0.86, made through a canvas in the browser (this ffmpeg has no WebP encoder). Check a take's frame 0 before using it: it must be the race's first, the opening title over it | 540×960, 30 fps, no sound, 0.87–1.03 MB; posters 31–36 KB |
| [public/gallery/](../public/gallery/) `el-clasico`, `messi-vs-ronaldo`, `der-klassiker` (Goal Rush), `four-biggest`, `balkans`, `nordics` (Arena Clash), each `.mp4` and `.webp` | from the clips page ([scripts/clips.html](../scripts/clips.html), [clips.ts](../scripts/clips.ts), built with STILLS=1 as the stills page is): a showcase of the site's phones (pitch.ts 0, 2, 3; arena.ts 0, 1, 3) balanced as they balance it, played in real time at 540×960 through the studio's phases and recorded off the canvas, fading into its own first frame so it loops (`await recordClip('match', 0)` in the console returns the file and its first frame as data URLs); then the same ffmpeg line as the race's. The drawn kits only: the page asks for no picture. Check frame 0 and the last frame match | 540×960, 30 fps, no sound, 1.2–1.6 MB; posters 37–46 KB |
| [public/games/](../public/games/) `ball-race/`, `arena-clash/`, `goal-rush/` (`mid`, `last`, `winner`; `start`, `mid`, `out`, `last`, `winner`; `kickoff`, `goal`, `half`, `whistle`, `winner`) | the stills page: each game's first showcase played as its phone plays it (`raceMoments`, `battleMoments`, `matchMoments`), a frame at each moment, halved once; the game pages' "A video, moment by moment" (the race's first is hero/first-frame-4.webp) | 540×960, 23–45 KB each |

⚠️ **Remake them after a change to the renderer, the layout, the first built-in matchup, the
balancer, `HERO_SECONDS` or `HERO_LOOKS`**: the still frame must be the first frame the hero
draws, or the swap shows. Browsers keep `/hero` and `/looks` for a week (public/_headers), so
a returning visitor can see the old still under the fade for that long; a change big enough to
show (a new look) is worth a new file name. **Make the opening again** when its words change
(the classic's names, `autoScript` in [src/audio/narration.ts](../src/audio/narration.ts),
`QUESTIONS` in [opening.ts](../src/audio/opening.ts) or a sequence's `brief` and `fact` in
[sequences.ts](../src/sim/sequences.ts)),
and the quote in index.html with it. **Record the gallery again** when a change shows in a video
(the renderer, the layout, a look, a built-in matchup it uses); `/gallery` is kept a week too.
The page that draws the images is only built on request:

```sh
STILLS=1 npx vite build && npx vite preview --port 4199 --strictPort
# open http://localhost:4199/scripts/stills, download each image into public/ at the path under it
# the clips: open http://localhost:4199/scripts/clips and run recordClip(game, showcase) in the console
```

## 6. Speed

No framework; the home page's own scripts are about 20 kB (9.4 kB compressed: the steps and the
cards, the plans, the theme toggle), and the engine (the simulation and the renderer, ~45 kB,
17.5 kB compressed) loads only after the page. Measured on the preview (mobile emulation at
390×844, CPU 4× slower, DevTools' "Slow 4G": 562.5 ms round trip, 1.44 Mb/s down; http/1.1 with
no compression), from a PerformanceObserver set before the page's scripts:

| | FCP | LCP (the hero's still) | CLS | long tasks |
| --- | --- | --- | --- | --- |
| a returning visitor (assets cached) | 0.7 s | 0.7 s | 0 | none, through load and the engine starting |
| a first visit (no cache) | 1.8 s | 2.1 s | 0 | none, through load and the engine starting |
| then 12 rolls, both sliders by keyboard, the sound changed 4 times | | | 0 | a roll, now and then (below) |

The chrome-devtools MCP's `lighthouse_audit` scores everything but performance, or Lighthouse's
own CLI against a Chrome started with a debugging port (`lighthouse <url> --port=<port>
--only-categories=accessibility,best-practices,seo`); the numbers above come from the observer
and the `steps …` measures. The gallery's three posters (100 KB) load with the page, behind the
still, and a video (0.87–1.03 MB) only once it is half on screen.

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

To keep it there: the still frame stays the LCP (no web font or script in its way), the engine
stays lazy, nothing above the fold waits for the API, and nothing that loads late changes the
height of what is already on screen.

## 7. Search engines

**The public pages are listed** (`INDEXED` on in [shared/site.ts](../shared/site.ts)); nothing
behind the sign-in is:

- [public/sitemap.xml](../public/sitemap.xml) lists `/`, `/pricing`, `/signup`, `/login`,
  `/forgot`, `/terms`, `/privacy` and `/refunds` on `SITE_URL`. A new public page goes in it. It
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
code produces, or none. The browser claim is honest: the studio runs on a computer, in Chrome or
Edge, which record the MP4 the apps take ([recording and export](./recording-and-export.md#3-the-file));
Firefox records WebM, and Safari is not tested. No emoji in the copy.

## 9. The legal pages

[terms.html](../terms.html), [privacy.html](../privacy.html) and [refunds.html](../refunds.html)
are written to match what the code does, each opening with **the short version**, then a list
of contents and numbered sections. `TODO(owner)` comments in each mark the decisions that are
his: who runs the site (`OPERATOR_NAME`, `OPERATOR_PLACE` in [shared/site.ts](../shared/site.ts),
the controller and the party to the terms), the governing law and court (Serbia, Niš proposed),
the payment terms before paid plans open, and a lawyer's reading before taking payments.

- **Terms**: who may use it (16 and over), the account, the plans and the UTC day, payments as
  they will be, the videos and what is typed into them, the licence to use BounceReel's parts
  of a video anywhere and to earn with it, **the free plan's watermark, which must stay on**,
  acceptable use, the platforms' trademarks, suspension and leaving, warranty and liability
  within what consumer law allows, changes with 30 days' notice.
- **Privacy**: written for the GDPR and Serbia's Law on Personal Data Protection (ZZPL). What is
  stored and why, each with its legal basis: the email, the password hash, the videos' configs
  and links, the plan and its history, sign-in times, IP addresses only while throttling counts
  them, the session cookie and the hint cookie; what stays in the browser (the theme, the
  studio's settings); who processes it (Cloudflare, Resend) and who else the browser talks to
  (Hugging Face, for the voice model); data outside Serbia and the EU; how long each is kept; the
  rights, and the Commissioner (Poverenik) and EU authorities to complain to. No tracking
  cookies, no analytics, no ads, nothing sold.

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
