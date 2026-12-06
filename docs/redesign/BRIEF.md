# Redesign BounceReel, every screen, for launch

Redesign every screen of BounceReel (https://bouncereel.com): the public site, the sign-in pages, the studio, the Videos page, the account page and the admin area. The goal is a product ready for launch. It should look premium and professional, make the important things impossible to miss, and catch a creator's attention in the first second. I don't like the current look. This is a full redesign, not a polish.

This is a long job that will take several sessions, and you will probably hit usage limits before it is done. Everything needed to continue must be in files, not in your memory (§5).

## 0. Start of every session
1. If `docs/redesign/PROGRESS.md` exists, read it, and read `docs/redesign/BRIEF.md`. Then run `git status` and `git diff --stat` and check that the progress file matches the working tree. Continue from its "Next step". Don't redo finished steps and don't start over.
2. If it doesn't exist, this is the first session. Before anything else, save this whole prompt word for word as `docs/redesign/BRIEF.md`, then start Phase 0.
3. Stop any preview server left on port 4199 and quit any automation Chrome left from an earlier session.
4. Load the frontend-design skill before you design anything.

## 1. What you may ignore
The docs and the stylesheet comments describe the current look in detail. Treat them as a record of what exists now, not as rules. Where they disagree with this brief about the look, this brief wins. You may replace all of it: the colours, the typeface, the single violet accent, the grey ground with white tiles, the dark "stage", the pill buttons, the corner radii, the motion system, the order and content of the home page's sections, the hero's three fanned phones, the header, the footer, the studio panel's layout and the console's look. In particular:
- `docs/website.md` §3 (The look) and §4 (The home page), and the "quiet product site" identity
- the identity comments at the top of `src/site/site.css`, `src/style.css` and `src/console.css`
- how the Videos page (`docs/video-library.md` §6), the admin area (`docs/accounts-and-billing.md` §9) and the control panel (`docs/development.md` §3) look
- the tone of the copy (quiet, plain, no emoji). Rewrite the marketing copy so it sells.

## 2. What stays binding
None of these is about the look. They protect production, my data, honesty and features that work. Where they apply, the docs win over this brief.
- **The Working rules in AGENTS.md:** `npm run check` is the gate. Don't start the dev server: run `npx vite build`, then `npx vite preview --port 4199 --strictPort`, and stop it afterwards. Use one browser tab and quit the automation Chrome when you're done. Nothing `--remote` and no deploy. Back up `.wrangler/state/v3/d1` before you create a local superadmin and restore it afterwards. Delete test accounts and test recordings. For the pages behind sign-in, use a local test account as `docs/development.md` §4 describes.
- **Commits:** don't run `git commit`. I commit (see Checkpoints in §5).
- **The videos don't change.** `src/render`, `src/sim`, `src/audio`, `src/record` and `docs/look-and-layout.md` are out of scope. The canvas in the studio shows the video exactly as it records. You may restage, resize and reframe the live demos on the site (`hero.ts`, `arena.ts`, `pitch.ts`, `gallery.ts`), but they must keep rendering the real games.
- **The mark stays.** `public/mark.svg` is drawn into the videos and used on the channels. You may change what surrounds it (wordmark, lockup, spacing). If you believe the mark itself must change, add it to Open questions.
- **No frameworks and no npm dependencies:** no React, Tailwind, UI kits or animation libraries. Use HTML, CSS and TypeScript, as now. A new typeface is fine if it is self-hosted in `public/fonts` under an open licence, with the licence file beside it. Never load anything from a CDN: every page sends cross-origin isolation headers, so third-party fonts, scripts and iframes break.
- **Honesty** (`docs/website.md` §8): no invented testimonials, user counts, ratings, press logos, "trusted by" lines or results. Any number on a page must be one the code produces. Show what is real: the games playing live, the real recordings, the actual export (1080×1920, 60 fps MP4), and the plans as `shared/features.ts` defines them. Name Shorts, TikTok and Reels as where the videos go, never as endorsements.
- **Prices, plans and limits come from the code.** Don't invent plans or prices. Legal pages keep their text; only their look changes.
- **Switches stay switches.** Sign-ups are closed ("Coming soon") and Google sign-in is off. Design both sides of every `data-signups` and `data-google` pair so the site looks finished whichever way a switch is set, but leave the switches as they are. Keep `data-member`/`data-guest`, the boot script, the plan preview frame (`data-preview`) and the `site:`/`app:` partial placeholders.
- **Every feature keeps working:** every control in the studio and every action on Videos, Account and Admin. If you change markup that a script reads (ids, classes, data attributes), change the TypeScript with it. Nothing a superadmin sees may show for any other role.
- **SEO and the head:** keep the canonical URL, Open Graph, structured data, the sitemap, and `noindex` where it is now. `theme-color` must equal the new background in both themes. When the look they show changes, regenerate `og.png` and the hero still (`scripts/stills.ts`, `docs/website.md` §5).

## 3. The bar
- **The home page's first screen, on a phone and on a laptop.** In one glance, a visitor knows what this makes (game videos for Shorts, TikTok and Reels, made in the browser), sees one playing, and sees one button to start. The live games are the strongest thing we have, so make them the hero.
- **Distinctive, not a template.** Use bold type, a clear hierarchy, a palette chosen on purpose and motion that does a job. Avoid the generic AI landing page: violet-blue gradients everywhere, floating blobs, glass cards, emoji bullets, everything centred.
- **The important things stand out on every page:** what it makes, the three games, how fast it is, what's free and what's paid, and the next action.
- **Conversion:**
  - one primary action per screen
  - pricing that shows clearly which plan is for whom, with the recommended plan highlighted
  - a short FAQ that answers the objections (which browser, the watermark, who owns the videos, cancelling)
  - a closing call to action
- **The studio is a professional creative tool,** like a modern video editor. The preview is the centre, the controls are grouped and labelled, the record button is unmistakable, and it is comfortable at 1280×720 and up.
- **The console pages** (Videos, Account, Admin) are clean and dense, with data that is easy to scan.
- **Both themes:** light and dark are both finished.
- **Quality floor on every page:**
  - nothing scrolls sideways at 360 px
  - WCAG AA contrast
  - visible keyboard focus, and everything reachable by keyboard
  - nothing moves under `prefers-reduced-motion`, and nothing is hidden without JS
  - no console errors
  - a Lighthouse mobile run of the home page and of pricing shows LCP ≤ 2.5 s and CLS ≤ 0.1
- **English** everywhere on the site, as now.

## 4. Phases
**Phase 0: audit and direction**
- Build, preview and screenshot every page on the checklist at 390×844 and at 1440×900, in light and dark. Note what works and what doesn't.
- Write `docs/redesign/DIRECTION.md`. It holds:
  - the positioning in one sentence, and the audience
  - the visual direction: palette with hex values, type scale, spacing, radii, shadows and motion
  - the list of components
  - the new structure of the home page and the pricing page, section by section, with the copy for the headings
- Build only the new home page hero, as proof of the direction, and screenshot it.
- **STOP and show me** a summary of DIRECTION.md and the hero screenshots. Wait for my go before Phase 1, and write in PROGRESS.md that you are waiting for me.

**Phase 1: design system.** Define the tokens (colours for both themes, type, spacing, radii, shadows, motion), the base elements, buttons, fields, cards, the header, the footer and the theme toggle. Share them across `site.css`, `style.css` and `console.css` so the site, the studio and the console are one product.

**Phase 2: public pages.** Home, pricing, /games, the three game pages, 404 and the legal pages.

**Phase 3: sign-in pages.** Signup (both sides of the switch), login, forgot, reset and verify.

**Phase 4: the studio** (`/app`).

**Phase 5: the console.** `/app/videos`, `/account`, `/admin` and its four pages.

**Phase 6: polish and QA.**
- Check every page against §3's quality floor in both themes and both sizes, and run Lighthouse on home and pricing.
- Delete dead CSS and comments that no longer apply.
- Regenerate the stills and `og.png`.
- Update the docs (§6).

**Page checklist** (copy it into PROGRESS.md and tick it): `/` · `/pricing` · `/games` · `/games/ball-race` · `/games/arena-clash` · `/games/goal-rush` · `/signup` · `/login` · `/forgot` · `/reset` · `/verify` · `/terms` · `/privacy` · `/refunds` · 404 · `/app` · `/app/videos` · `/account` · `/admin` · `/admin/users` · `/admin/user` · `/admin/plans` · `/admin/log`, plus the header, the footer, the theme toggle and the plan preview frame.

## 5. The progress log: `docs/redesign/PROGRESS.md`
Create it in Phase 0. It is the only source of truth between sessions. Write it so that a new session that remembers nothing of this one can continue within five minutes.

**Work in small steps:** one page, or one group of components. A step is done when `npm run check` passes and you have looked at the result in the browser. **Update PROGRESS.md right after each step, before you start the next one.**

It contains:
- **Status:** the current phase and step, when it was last updated (date and time), and whether anything is waiting on me.
- **Next step:** the exact next action, precise enough to start without thinking (which file, what to do in it).
- **Checklist:** the phases and the page checklist. `[x]` means done and checked, `[~]` means in progress (say what's done and what's left), `[ ]` means not started.
- **Decisions:** every design decision and why, one line each, so a later session doesn't decide it again.
- **Files touched,** by phase.
- **Open questions** for me.
- **Known issues:** anything found along the way that still needs doing.
- **Checkpoints:** at the end of each phase, write "ready to commit" and a one-line commit message in the AGENTS.md format (`type: description`), so I can commit that phase.

If you are about to run out of room in the middle of a step, stop and write PROGRESS.md first: what is done, what is half done, what is broken right now, and the next step. Never end a session with a page half converted unless PROGRESS.md says so.

## 6. Docs
When a phase ends, update the doc that owns what changed (AI_CONTEXT.md, "Maintaining this document", says which doc owns what):
- `docs/website.md` for the public site's look, the home page, the images and the words
- `docs/development.md` §3 for the panel
- `docs/video-library.md` §6 and `docs/accounts-and-billing.md` §9 for the console pages
- the comments at the top of the stylesheets

Describe the new look as the present, and add a dated changelog line. At the end, move the lasting parts of DIRECTION.md into `docs/website.md` and ask me whether to delete `docs/redesign/`.

## 7. Talking to me
In chat, write to me in Serbian (Latin). Code, docs and the site's copy stay in English. When you need a decision, describe it as what I will see, with an example and your recommendation. If something is blocked on my answer, add it to Open questions and keep working on everything that isn't.
