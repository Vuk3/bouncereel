# Redesign progress

The only source of truth between sessions. Read [BRIEF.md](./BRIEF.md) first, then this file,
then `git status` and `git diff --stat`, and check that they agree before going on.

## Status

- **Colour pass done (after Phase 6), 2026-12-06.** The owner, on the finished redesign: "Sve je
  nekako mnogo belo, daj mu malo života, pojačaj ga sa nekim bojama, pozadina, odradi malo lepše,
  previše je monotono", then "Nastavi slobodno sa istraživanjem i ulepšavanjem". The workflow meant
  to explore three directions (three designers and a judge) hit the 5-hour usage limit with nothing
  back (~0.5 M tokens), the second time a fan-out did; the pass was then designed and built
  directly (see Decisions).
- Nothing runs: no preview, no static server, no automation browser. The local D1 is restored from
  its backup: only the owner's account (id 1).
- Nothing is committed since 1.3.3: the working tree holds Phases 0 to 6 and the colour pass.

## Next step

**Nothing is left but the owner's answers** (Open questions) and his commits. If he wants more or
less colour somewhere, the grounds are one class each on a band (`band-tint`, `band-night`,
`band-sun`, `band-deep`, `plans-band`; `.deep` for white words on a deep field) and the tokens in
src/ui/tokens.css (`--race-deep` … `--sun-tint`).

Colour pass checks (the last build): contrast audited on every visible text (`tools/contrast.mjs`:
10 public pages and 6 behind the sign-in, both themes): all AA after two fixes (Goal Rush's text
green #15803d → #12703a, 4.42 → 5.4:1 on its tint; the studio's sequence numbers from the faint grey
to the muted one); 60 public loads (15 pages × 360/1440 × both themes) and 32 behind the sign-in:
nothing sideways, no console errors; the hero's colour follows each channel (violet, deep sky,
turf green); `npm run check` passes.

## Checklist

### Phases

- [x] Phase 0: audit and direction. Brief, screenshots, [AUDIT.md](./AUDIT.md),
  [DIRECTION.md](./DIRECTION.md), the typeface, the hero proof and its screenshots.
- [x] Phase 1: design system. [src/ui/tokens.css](../../src/ui/tokens.css) (every token, both
  themes, BounceReel Sans and Rubik, at zero specificity) and [src/ui/base.css](../../src/ui/base.css)
  (the plain elements of a `.rd` part, focus, the skip link, buttons, text link, status tag, theme
  toggle, fields, check and radio, switch, slider, segmented control, panel, tag, notice);
  site.css imports base.css, style.css imports tokens.css (console.css follows style.css); the
  header, the footer and the theme toggle on the public site; the preview tab's lettering;
  `scripts/system.html` (built with STILLS=1) shows every part in both themes. Checked: the
  system page at 1440 and 390 in both themes; the old public pages unchanged but for the header
  and footer (pricing, games, login); the studio, the admin overview and plans and the preview frame
  pixel-compared with Phase 0 (only the preview tab's lettering and the data changed).
- [x] Phase 2: public pages. Every public page in the system (`body.rd`, bands): home, /pricing,
  /games, the three game pages, 404, the legal pages. Checked: each section or page at 390 and 1440
  in both themes as it was built; a sweep of all ten pages at 360, 390, 1024 and 1440 in both
  themes (80 loads: nothing sideways, no console errors); the mini studio, the plans' switch, the
  hero (earlier). docs/website.md §3 and §4 rewritten, changelog line; site.css's top comment.
- [x] Phase 3: sign-in pages. A band each (the form beside a frame of a game on a laptop), the
  system's fields and buttons, both sides of `SIGNUPS_OPEN` and `GOOGLE_LOGIN` (checked from a
  scratchpad build, the switches set back), errors and confirmations (an empty form, a wrong
  password against the local Worker), /reset and /verify without a token answered without the API;
  site.css's older layer deleted (tokens, `.btn`, `.shell`, the old forms); Rubik's preload gone.
  Swept 48 loads (8 pages × 360/390/1440 × both themes): nothing sideways, no console errors (a
  wrong password's 401 is the API's answer).
- [x] Phase 4: the studio. style.css's own token names keep the studio's parts, their values are
  now the system's (ink and paper, BounceReel Sans; Rubik only for the names the video writes);
  ink for the way forward and the camera's red for Record (`.button.record:not(.ghost)`); the
  preview on a black field without the balls' light; square icon buttons; sentence-case section
  titles; theme-color #ffffff / #000000 behind the sign-in. No markup and no script logic changed
  (two comments). Checked as the test account at 1440 and 1280 in both themes, the whole panel for
  each game and as the free plan (the preview frame; Goal Rush locked as it should be), no console
  errors. Not re-checked: a full recording and the sheet after it (CSS only touched them).
- [x] Phase 5: the console. It takes the system's colours and lettering from style.css's tokens
  (Phase 4); console.css then: the admin's side nav on the page's paper (no ink stage), the plan
  tiles as the pricing cards (bold in ink, the others alike, no violet), ticks drawn in black on
  the white night accent, numbers on their own in the wide face (no tabular zero), the tiles' 18 px
  corner, the video thumbnails on black, its top comment. Swept 32 loads (8 pages × 390/1440 ×
  both themes) as the test account, and /app and /app/videos previewing the free plan: nothing
  sideways, no console errors.
- [x] Phase 6: polish and QA.
  - **Speed** (a throttled phone as Lighthouse's mobile run sets it: 412×823 at 1.75×, Slow 4G,
    CPU 4×, three cold runs each, `tools/lcp.mjs`; the chrome-devtools Lighthouse tool here leaves
    performance out and keeps its Chrome open, so it was not used): home LCP 1.97 s (the hero
    still), CLS 0; /pricing LCP 1.17 s, CLS 0 to 0.053. Targets: LCP ≤ 2.5 s, CLS ≤ 0.1.
  - **Keyboard** (`tools/focuswalk.mjs`): Tab through home (89 stops), /pricing (49) and the studio
    (45): every stop shows its focus ring.
  - **Reduced motion**: home and /pricing: nothing animating, no live canvas. The studio had a
    select's border easing on focus: style.css now turns every transition and animation off under
    `prefers-reduced-motion` (nothing waits on a transition's end).
  - **Dead CSS**: site.css has no rule left that no page or script uses (one, `.kit-num`, deleted);
    the comments of base.css, tokens.css, style.css and console.css describe the present.
  - **Images**: og.png redrawn in the new look (scripts/stills.ts, BounceReel Sans added with
    `FontFace` on the stills page); the hero still, the looks and the games' frames are the
    renderer's and did not change, so they stay.
  - **Docs**: the look's reasons and values written into docs/website.md §3 (no longer depending on
    docs/redesign/), §5's share image, AI_CONTEXT.md's map rows.

### Pages

- [x] `/`: every section converted and checked (both themes at 390 and 1440, the hero also at 1280
  and in every state; no console errors; nothing sideways at 360 px): the hero, the games (a row
  each), How it works (the mini studio: dice, sliders and game switch pressed in all three games),
  the gallery and the follow links, "Made for the first second.", the plans, the questions, the
  end card. The body carries `.rd`. 13 phone screens at 390 (from 19.5).
- [x] `/pricing`: head "Pick your plan.", the switch, the cards (h2), the note, "Compare every
  plan." (the new table), six questions, the end card; `body.rd`. Checked at 360, 390 and 1440 in
  both themes; Monthly redraws the cards and the table; no console errors.
- [x] `/games`: the head with the three games as channels (plans filled), a band a game (its screen
  playing live, sticky on a laptop; rules, four numbers, what you choose with plan tags from the
  data, a link to its page), "In every game." as `.facts`, the end card. Checked 360/390/1440, both
  themes, no console errors.
- [x] `/games/ball-race`, `/games/arena-clash`, `/games/goal-rush`: rewritten by a script from their
  own words and images (the hero beside its live screen, moments, rules beside a second screen,
  recordings, what you choose with the looks or the flags or kits standing still, questions, the
  other games, the end card). Checked at 360 and 1440 in both themes, no console errors.
- [x] `/signup` (both sides of the switch)
- [x] `/login`
- [x] `/forgot`
- [x] `/reset`
- [x] `/verify`
- [x] `/terms`, `/privacy`, `/refunds`: their words as they are, at a reading measure; the short
  version on a panel, the contents in two columns, tables scrolling inside their box.
- [x] 404: `body.rd`, the display line and the ways on (the only console line is the page's own 404
  status, which every 404 page logs).
- [x] `/app`
- [x] `/app/videos`
- [x] `/account`
- [x] `/admin`
- [x] `/admin/users`
- [x] `/admin/user`
- [x] `/admin/plans`
- [x] `/admin/log`
- [x] the header (public): new on every public page; checked with each page Phase 2 converts.
- [x] the footer (public): new on every public page (brand line, the accounts, four columns).
- [x] the theme toggle: `.theme-toggle` on the public site, the studio's and the console's
  `.icon-button#theme` in the same square shape.
- [x] the plan preview frame: its tab in BounceReel Sans, its tone colours kept; checked on the
  studio and Videos previewing the free plan.

## Decisions

- **Direction**: "a broadcaster's frame for the vertical feed": ink and paper (true black and
  white), one wide heavy typeface, colour only from the games (race violet, arena sky, rush green)
  and one signal red for live and recording. Details in DIRECTION.md.
- **Typeface**: BounceReel Sans = Mona Sans (OFL) instanced to width 100–125 % and weight
  400–900, Latin 68.5 KB + Latin Extended 23.5 KB (only fetched when used). Renamed because the
  OFL reserves "Mona" for the original. Rubik stays for the canvases. Archivo and Hubot Sans were
  compared side by side: Archivo wider and more editorial, Hubot's tabular figures read like code.
- **Tabular figures** only where figures line up in a column or change in place (tables, timers):
  Mona's tabular 1 has a foot and reads like code in running text.
- **The hero is one screen, no bezel, with the three games as channels**; it cuts to the next game
  when the one on air starts its next video (not its first, nor one a roll made); a channel press
  cuts to it; the dice rolls the game on air only.
- **The race is the first channel**: its still (`hero/first-frame-4.webp`) is the documented LCP
  and the race draws at once, where the arena and the match balance first.
- **Closed sign-ups**: the primary button is "See how it works" (to the working mini studio, `#how`)
  and "Coming soon" is a status tag beside it (and in the header), not a disabled button. The
  owner's words stay; only the dead control goes. He said go without objecting.
- **How the system reaches each sheet**: tokens.css is at zero specificity (`:where(:root)`), so a
  sheet that still has older values under the same names keeps them; site.css renamed its own
  colliding tokens (`--bg`, `--surface`, `--ink`, `--muted`, `--focus`, `--danger`, `--ok`) to
  `--old-*`, so the system's names mean the system everywhere on the public site. The studio and
  the console import only tokens.css now: their `.button`, `.switch`, `.field`, `.icon-button`
  collide with base.css's parts, so they take base.css when Phases 4–5 convert them.
- **`.rd` marks a converted part** (base.css): its lettering, colours and plain elements (headings,
  text, links, images at zero specificity inside). The header, the footer and the home hero carry
  it; a page converted whole will carry it on its body.
- **New names for the system's parts** (no clash with the old site): `.button` and `-primary`,
  `-quiet`, `-rec`, `-small`, `-large`, `-wide`; `.text-link`, `.status-tag`, `.theme-toggle`,
  `.form-field`, `.input`, `.select`, `.field-hint`, `.field-error`, `.check`, `.switch`, `.slider`,
  `.segmented`, `.panel`, `.panel-outline`, `.tag` (with `data-game`), `.notice`, `.skip-link`,
  `.visually-hidden`.
- **The hero's demos draw at three quarters** (810×1440) when the screen is 300 px wide or more on a
  sharp screen (`heroScale` in home.ts); half otherwise. hero.ts, arena.ts and pitch.ts take a
  `scale` argument (default 0.5); nothing in src/render or src/sim changed.
- **No scroll-driven motion in the new parts**: the header's scroll line and lift and the old
  hero's recede are deleted; the old sections keep their rise-ins until Phase 2.
- **The home page's games section is a row a game**, all with the frame on the left (not
  alternating sides as DIRECTION.md §7 had it): one place for the eye to go down, like a channel
  guide; each row a frame from the middle of a video (`games/<id>/last|out|goal.webp`, not the
  hero's first frames), the name with its icon, one line, three rules (a bar in the game's colour),
  three numbers from the code in the game's text colour, which plans make it (a tick, filled by
  fillGamePlans) and a text link to its page. A phone: the frame small beside the name and the line,
  the rules run in. No engine plays in these rows: the hero plays all three and the gallery has the
  recordings.
- **How it works is laid out as the studio is**, on a `--surface` panel: the steps' controls, the
  screen in the middle, step 3 (what Record makes, with the post preview) where the studio has its
  Record rail; two columns from 820 px (step 3 under the steps), three from 1200 px. Steps are
  numbered (a sequence) in ink discs; choices are `.segmented` (wrapping); the dice is an outline
  `.button`; ids, names and values are as home.ts reads them. A phone: the game picker becomes a tab
  bar (icon over name) so the three fit at 360 px.
- **The gallery**: the three recordings as bezel-less screens (the game pages' galleries share the
  rules, so they took the new look early), the game's name in each caption a link to its page (no
  "· More"); the follow links sit beside them as a fourth column from 1100 px, under them otherwise.
- **"Made for the first second."** replaces the "Built for short video" stage and its bento: the
  narrator's real opening on a black card (the night page's `--surface`) with its voice on a press,
  beside six lines (question on the first frame, narrator, follow button, loop, your own words,
  library), each with a tag of the plans that have it, written from the plans by
  `fillFeaturePlans` (pricing.ts, `data-feature-plans`). The looks dialog, the power sketch, the
  kits, flags, comeback and danger drawings left the home page (their code left home.ts); the game
  pages keep the detail.
- **Plan cards** (pricing.ts `planCard`, home and /pricing): name and badges ("Recommended" on the
  `bold` tone, the data's badge too), the description, the price, the way in, three figures (videos
  a day, longest video, games), then "Everything in <plan before>, plus" and what it adds
  (`planAdds`; the first plan lists what it has, its watermark marked as a limit with a dash).
  Parts line up across a row (subgrid). The recommended plan is drawn in ink. What cannot be had
  (sign-ups closed, no payments yet, your plan) is a dashed status ("Coming soon", "Upgrades open
  soon", "Your plan"), never a disabled button. A plan without a price says "Price to come". The
  emblems left the public cards (`planEmblem` stays for the admin's tiles). A phone swipes the cards
  with the names under them (planNav; no arrows under 480 px).
- **The questions** are six: browsers (`#browsers`, the hero's "Why" opens it), the watermark,
  posting and earning with the videos (terms §8), editing, choosing who wins, cancelling (terms
  §4); a plus turning to a minus, the answer sliding open where `::details-content` works.
- **The end card** is ink (white on the night page), as a video ends on its winner card: the one way
  in again on each side of the switch (Start free; See how it works with the Coming soon tag; Open
  studio) and a text link to the plans.
- **The game pages keep their words**: `tools/gamepage.py` in the session scratchpad (not in the
  repo) rewrote each from its own sections; headings got a full stop like the rest, the eyebrow
  ("Games · Numbers") became a "All games" crumb, the old disabled "Coming soon" buttons became the
  switch's two sides, the flags and kits stand still (no marquee: motion with no job), and the
  "moments" are a row of frames with their time in the game's colour.
- **Plan names written in the copy** stay where the owner wrote them in the game pages' choices
  ("(Champion)"); where a new line names a plan, it is a `data-feature-plans` tag filled from the
  data (home's first-second list, /games' choices and facts).
- **The studio keeps its own part names** (`.button`, `.switch`, `.field`, `.icon-button` collide
  with base.css's): style.css imports only the tokens and sets its own names from the system's
  values, so the studio and the console look like the site without a markup change. The layout
  already was DIRECTION.md §9's (panel, preview, transport and Record beside it), so Phase 4 is a
  re-skin, not a rebuild.
- **Colour in planes** (the owner's colour pass): white alone read as empty, so the grounds carry
  colour. The hero is the deep field of the game on air and changes with the cut (`data-air`,
  home.ts; the colour eases with the slide, a texture each from its video, a finish line along its
  foot); the home page's game rows and the quiet bands their game's tint; the mini studio and the
  recordings the night; "Made for the first second" the videos' question yellow (dark amber at
  night, its card then yellow); the plans the race's tint with the recommended card deep violet;
  the end card deep violet with the three channels' colours along its top; the footer the night.
  `.deep` (base.css) gives a part on a deep field white words and the yellow way forward. The
  studio: the stage in the game's own night, the panel on its tint; the console: the side nav on
  the night, the page on a whisper of violet, the figures under the games' colours. White stays
  where reading matters (questions, legal). This replaces DIRECTION.md's "colour only where a game
  is meant" (docs/website.md §3 has the present).
- **Bands**: the redesigned public pages are built of `.band` sections (`.band-inner` the measure,
  `.band-head` the heading and its line, `.band-first` the first under the header, `.band-close`
  the end card's), renamed from the home page's `.home-*` once /pricing used them too.
- **/pricing's questions** avoid prices and plan names written by hand (the cards and the table say
  them from the data): the watermark, yearly, cancelling, videos on a smaller plan, every new game
  first, posting and earning. "When can I buy a paid plan?" went: the note under the cards says it
  from the data.
- **Old rules whose class names the new parts reuse** are scoped `:not(.rd *)` (`.game-rules`,
  `.game-note`, `.game-plans`) until their page is converted, then deleted.
- **`scripts/system.html`**: the design system's parts in both themes, built only with STILLS=1
  (beside the stills and clips pages), never deployed. Check a new or changed part there first.
- **No large multi-agent workflows** (confirmed again 2026-12-06: the colour pass's three designers
  and judge hit the 5-hour limit with nothing back): the first session's two fan-outs (a code map and an audit
  with a panel of directions) used about 2.7 M tokens and hit the 5-hour usage limit with almost
  nothing back. Work directly, with targeted reads and contact sheets of screenshots.
- Screenshots for the audit stayed in the session scratchpad (about 430 PNGs); the findings are in
  AUDIT.md. The hero's screenshots are JPEGs in `shots/`. A Playwright script logs in through
  `/api/auth/login` to capture pages behind the sign-in (playwright-core ships with the global
  `@playwright/cli`: `/Users/vuk/.nvm/versions/node/v24.22.1/lib/node_modules/@playwright/cli/node_modules/playwright-core/index.mjs`).
- **The preview server must be restarted after every `npx vite build`**: it keeps the old asset
  list, and the new CSS file then 404s.
- To see the open side of the sign-ups switch: flip `SIGNUPS_OPEN` in shared/site.ts, build into the
  scratchpad (`npx vite build --outDir <scratch>`), flip it back at once (check `git diff
  shared/site.ts` is empty), and serve `<scratch>/client` with a static server for a look.
- To check a page behind the sign-in: back up `.wrangler/state/v3/d1` with no server running,
  `npm run admin -- <test>@example.com`, set its password with `POST /api/auth/reset` on port 4199,
  check, then stop the server and copy the backup back (only the owner's account, id 1, remains).

## Files touched

- Phase 0:
  - new: `docs/redesign/BRIEF.md`, `PROGRESS.md`, `AUDIT.md`, `DIRECTION.md`, `shots/*.jpg`;
    `public/fonts/bouncereel-sans-latin.woff2`, `bouncereel-sans-latin-ext.woff2`,
    `bouncereel-sans-OFL.txt`
  - changed: `index.html` (the hero), `src/site/partials/header.html` (the header),
    `src/site/partials/head.html` (`theme-color` #ffffff / #000000, the new font's preload),
    `src/site/site.css` (the header, the home hero; the old hero's rules and the scroll line
    deleted), `src/site/home.ts` (one screen, three channels, `cut`, `loadedOn`, `heroScale`, the
    dice on the game on air), `src/site/hero.ts`, `src/site/arena.ts`, `src/site/pitch.ts` (a
    `scale` argument), `public/fonts/README.md`, `docs/website.md` (§3, §4, changelog)
- Phase 1:
  - new: `src/ui/tokens.css`, `src/ui/base.css`, `scripts/system.html`
  - changed: `src/site/site.css` (imports base.css; tokens and the components moved out; its own
    colliding tokens renamed `--old-*`; the footer; the old `.skip` gone), `src/style.css`
    (imports tokens.css; its Rubik face moved there), `src/ui/preview.css` (the tab's lettering),
    `src/site/partials/header.html` (`.skip-link`), `src/site/partials/footer.html` (`.rd`, its
    line), `vite.config.ts` (the system page with STILLS=1), `AI_CONTEXT.md` (the map),
    `docs/website.md` (§3, the table, §5, changelog), `docs/redesign/DIRECTION.md` (tabular figures)
- Colour pass:
  - changed: `src/ui/tokens.css` (the deep fields, tints, night and sun; Goal Rush's text green),
    `src/ui/base.css` (`.deep`, `.sunny`, a game's tint and deep field on `[data-game]`),
    `src/site/site.css` (the colour block), `src/site/home.ts` (`data-air` at the cut),
    `index.html`, `pricing.html`, `games.html`, `games/*.html`, `404.html`, the five sign-in pages
    and `src/site/partials/footer.html` (the grounds' classes), `src/style.css` (the panel's tint,
    the stage's night, the sequence numbers' grey), `src/console.css` (the side nav's night, the
    page's tint, the figures' bars), `scripts/stills.ts` and `public/og.png` (the deep violet),
    `docs/website.md`, `docs/development.md`, `docs/accounts-and-billing.md` (descriptions,
    changelogs)
- Phase 6:
  - changed: `src/style.css` (reduced motion, comments, the Classics select), `src/console.css`
    (comments), `src/site/site.css` (`.kit-num` gone), `src/ui/base.css` and `src/ui/tokens.css`
    (comments), `scripts/stills.ts` (the share image), `public/og.png`, `AI_CONTEXT.md`,
    `docs/website.md` (§3, §5, changelog)
- Phase 5:
  - changed: `src/console.css` (the side nav, the plan tiles, night ticks, numbers, corners,
    thumbnails, its comment), `docs/accounts-and-billing.md` (plan tones, §9, changelog),
    `docs/video-library.md` (changelog)
- Phase 4:
  - changed: `src/style.css` (tokens, lettering, the stage, buttons, Record, switches, icon buttons,
    section titles), `src/site/partials/app-head.html` (theme-color), `app.html` and `src/app.ts`
    (a comment each), `docs/development.md` (§3, changelog), `docs/website.md` (theme-color)
- Phase 3:
  - changed: `signup.html`, `login.html`, `forgot.html`, `reset.html`, `verify.html` (a band each,
    `body.rd`), `src/site/auth.ts` (`NO_LINK`), `src/site/site.css` (the sign-in block; the older
    layer deleted), `src/site/partials/head.html` (Rubik's preload gone), `docs/website.md` (§3,
    changelog), `docs/accounts-and-billing.md` (one-time links, changelog)
- Phase 2:
  - changed: `games.html`, `games/ball-race.html`, `games/arena-clash.html`, `games/goal-rush.html`,
    `404.html`, `terms.html`, `privacy.html`, `refunds.html` (bands, `body.rd`),
    `src/site/games-page.ts` (`fillFeaturePlans`), `docs/website.md` (§3, §4, the map, changelog),
    `index.html` (every section under the hero; the look dialog gone; `body.rd`),
    `src/site/home.ts` (the looks dialog and the power sketch gone; `fillFeaturePlans`),
    `src/site/pricing.ts` (the new plan card, `planAdds`, `fillFeaturePlans`, statuses for what
    cannot be had), `pricing.html` (the switch's and the note's markup), `src/site/site.css` (the
    home sections block: games, How it works, gallery, follow, first second, plans, compare table,
    questions, end card; deleted: the old home games cards, How it works, gallery, follow, the
    "Why" stage and its drawings, the old pricing blocks, their rise-ins; the kits kept for the
    game pages), `src/ui/base.css` (`.rd [hidden]`, the slider's track)

## Open questions

1. **While sign-ups are closed**, the main button is "See how it works" with "Coming soon" as a small
   tag beside it (the hero, the end cards, the game pages; /signup says "Coming soon" with the same
   button), instead of a grey button nobody can press. Working decision: keep it; confirm.
2. **"Who it's for" on the plan cards** is each plan's description, which the owner writes in the
   admin area. Today: Free "Try the format with ball races.", Rookie "Ball Race and Arena Clash,
   without the watermark.", Pro "All three games, five videos a day.", Champion "Everything, and
   every new game first." The cards now list what each plan adds, so the descriptions could say who
   it is for instead, e.g. Rookie "For posting every day, without the watermark", Pro "For channels
   that post all three games", Champion "For channels that want the narrator and every new game
   first". Only he can change them (admin → Plans → Edit).
3. **Delete docs/redesign/?** (BRIEF.md §6). Everything lasting is in docs/website.md §3 now;
   PROGRESS.md, AUDIT.md, DIRECTION.md and the screenshots are the redesign's own record.
   Recommended: delete it after the commits, or keep it until he has looked at every page.
4. **The home page is 13 phone screens** at 390 px (from 19.5; DIRECTION.md aimed at 8). The two
   longest parts carry the product (the mini studio, the games' rows). Cut further only if he wants.

## Known issues

- The home page is 13 phone screens at 390 px (from 19.5), not DIRECTION.md's target of 8: How it
  works (the working mini studio, about 2.8 screens) and the games rows (2.3) are most of it. Cut
  further only if the owner wants it shorter: both carry the product.
- The game pages still use the old look but already show the new gallery screens (shared rules);
  their kit balls' letters had lost their colour in Phase 1 (`--ink` renamed `--old-ink` by the
  rename); fixed in the kits block (`color: var(--ink)`, the ball's own inline value).

- Rubik's preload is gone from the public head (only the canvases use Rubik, and wait for it);
  LCP with the new font's preload is not measured yet (Phase 6, Lighthouse on home and pricing). LCP with the new preload is not measured yet
  (Phase 6, Lighthouse mobile on home and pricing).
- The hero's stills are 540×960; on a large sharp screen the first paint is a little soft until the
  engine draws over it (about a second). An 810 px still from scripts/stills.ts would fix it at
  some cost to LCP on a phone; left as it is (LCP 1.97 s now).
- With the signed-in hint but no session (a test only), the home page logs a 401 from the plans'
  account check: not a redesign issue, noted in case it shows up in a check.

## Checkpoints

- **Phase 0: ready to commit**: `feat: redesign direction and new home page hero`
- **Phase 1: ready to commit** (after Phase 0's, or together with it):
  `feat: shared design system tokens and parts`
  If both go in one commit: `feat: redesign direction, design system and new hero`
- **Phase 2: ready to commit** (after Phases 0 and 1, or together with them):
  `feat: redesigned public pages`
  If 0–2 go in one commit: `feat: redesign the public site in the new design system`
- **Phase 3: ready to commit** (after Phase 2, or together with it):
  `feat: redesigned sign-in pages`
  If 0–3 go in one commit: `feat: redesign the public site and sign-in pages`
- **Phase 4: ready to commit**: `feat: studio in the new design system`
- **Phase 5: ready to commit**: `feat: console in the new design system`
  If 4 and 5 go in one commit: `feat: studio and console in the new design system`
- **Phase 6: ready to commit**: `feat: redesign polish, share image and docs`
- **Colour pass: ready to commit**: `feat: colour in planes across the site, studio and console`
- **Everything in one commit** (Phases 0 to 6 and the colour pass):
  `feat: redesign every screen in a new design system`
