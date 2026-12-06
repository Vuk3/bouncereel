# Audit of the current screens (Phase 0)

What the site looked like before the redesign, page by page: what works (worth carrying over as a
feature, an idea or content, not as a look) and what does not, against the bar in
[BRIEF.md](./BRIEF.md) §3. Captured 2026-12-05 from the preview build (`npx vite preview --port
4199`) at 390×844 (2×) and 1440×900, light and dark, signed out, as a free user, as a superadmin
and as a superadmin previewing Champion. The screenshots were kept outside the repo.

## Measured

| Page | Height on a phone | On a laptop |
| --- | --- | --- |
| `/` | 16,422 px (19.5 screens) | 10,824 px (12.0 screens) |
| `/pricing` | 3,568 px (4.2) | 2,832 px (3.1) |
| `/games` | 9,132 px (10.8) | 5,315 px (5.9) |
| `/games/ball-race`, `/arena-clash`, `/goal-rush` | 8,224–8,596 px (9.7–10.2) | 5,463–5,794 px (6.1–6.4) |
| `/terms`, `/privacy` | 10,340–10,766 px (12.3–12.8) | 6,881–7,073 px (7.6–7.9) |
| sign-in pages, 404 | about one screen | one screen |
| `/app` | 3,674 px (4.4, the panel stacked under the preview) | one screen |
| `/account` | 2,296 px (2.7) | 1,999 px (2.2) |
| `/admin/plans` | 3,656 px (4.3) | 1,777 px (2.0) |

- **Nothing scrolls sideways**, at 390 px or at 360 px, on any page, signed in or out.
- **Console errors** on `/reset` and `/verify` opened without a token: the page asks the API anyway
  (`GET /api/auth/reset`, `POST /api/auth/verify`, both 404), and the browser logs each failed
  request. The 404 page logs its own 404, which is the document's status and expected.

## Across the site

- **Works**: the games are the real engines, not video files; the facts are honest and come from
  the code; every switch, role and theme has a finished side; focus is visible; reduced motion is
  respected; nothing scrolls sideways.
- **Does not work**:
  - **Quiet and alike everywhere**: one grey ground, white tiles of one radius, one violet for
    every link and button, Rubik at one weight for headings. Nothing tells the eye where to go
    first; the games, which are loud and colourful, sit small inside a calm product site.
  - **Wordy**: ledes of six to nine lines, every card with three to six lines of explanation,
    "Everything about it" repeated under every block.
  - **The closed sign-ups read as broken**: the primary button of the header, the hero, the close
    and every plan card is a grey disabled "Coming soon". The page's main action is a dead
    control.
  - **The dark "stage" is a second site**: the ink panels with their own tiles and glows look
    unlike the grey pages around them.
  - **Motion everywhere, meaning little**: everything rises in on scroll.

## Page by page

| Page | Works | Does not work |
| --- | --- | --- |
| `/` | The three live games; the How it works mini studio (dice, Length, Finish gap, Look, Sound driving a phone); the real recordings; the follow cards; the questions on browser and watermark. | Phone: the first screen is the headline and a nine-line lede; the games start at its very bottom; the primary button is a disabled grey pill. Laptop: three phones 172 px wide, captions in grey; three chips of specs; two pills, both secondary-looking. 19.5 phone screens long; four groups of feature cards on the stage repeat what the game cards said. No clear "what is free" near the top. |
| `/pricing` | Plan data from the API; yearly first with the saving; every card shows everything the plan has and has not; the compare table; the recommended (violet) and top (ink) plans stand apart. | Every card's button is a disabled "Coming soon"; a card is a wall of chips, ticks and dashes on a phone (a card is longer than a screen); "who is it for" is weak (the descriptions say what, not who); no closing call to action. |
| `/games` | A section per game with its phone playing, rules, numbers, choices; flags and kits running past. | 10.8 phone screens; three similar dark panels in a row; a long intro paragraph; the same facts as the home page and the game pages. |
| `/games/*` (three) | Everything about a game in one place: moments of a video, rules beside the game playing, clips, choices, questions. | Each 10 phone screens; the dark stage again; small phones; the grey "Coming soon" as the main action. |
| `/signup` (closed) | Says plainly that sign-ups open soon, with a link to sign in. | A small white box on an empty grey page; nothing about what BounceReel is or what is coming. |
| `/login`, `/forgot` | Short, labelled fields, a clear button, the way back. | A generic white card centred on grey; the violet pill is the only accent. |
| `/reset`, `/verify` (no token) | The invalid-link state says what happened and where to go. | A pink alert in a white box; the API is asked for an empty token (two console errors). |
| `/terms`, `/privacy`, `/refunds` | The short version first; a numbered contents list; readable line length. | 12–13 phone screens of one grey column; contents in two columns of small violet links. |
| 404 | Says what happened; two ways on. | Plain; no picture of the product, though the site has plenty. |
| header and footer | Short; the theme toggle; the footer's marks for the three accounts. | The disabled "Coming soon" button in the header; a footer of four plain columns. |
| plan preview frame | Unmissable (a coloured frame and a tab), on every page. | Fine as it is; only its colours follow the new tokens. |
| `/app` (studio) | Everything works; the preview is large on a laptop; Play, Restart and Record are together; the plan's limits are said where they bite. | The panel opens on a wall of "No narrator, No powers, With watermark…" chips; the preview carries a "Preview only" banner, a "Play with sound" card and a hint over the video at once; the Record button is one of three similar pills; on a phone the panel stacks under the video for 4.4 screens and the header sits at the bottom. |
| `/app/videos` | Stats (videos, not posted yet, posted per platform), search, filters, Record a video. | Big rounded tiles for single numbers; the empty state is one grey line. |
| `/account` | Profile, plan and usage meters, everything on one page. | Loose: big cards with a lot of air and small meters. |
| `/admin` and its pages | Complete: overview stats, plans with counts, the change log, users with search and filters, a user's subscription, history and deletion, plan tiles with edit and preview. | Generic: white cards on grey, the dark side nav its only character; tables are fine but tiles waste space. |

