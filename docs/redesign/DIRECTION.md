# Direction

The visual direction of the redesign: what every later phase builds to. Decided in Phase 0
(2026-12-06) from the audit ([AUDIT.md](./AUDIT.md)) and the brief ([BRIEF.md](./BRIEF.md)); the
owner's go is needed before Phase 1. When a phase ends, the lasting parts move into
`docs/website.md` (and the other owning docs).

## 1. Positioning and audience

**BounceReel makes game videos for Shorts, TikTok and Reels: roll a ball race, a flag battle or a
football derby, press Record, and the vertical MP4 is ready when the game ends, made in your
browser.**

**The audience** is short-form creators who post every day and do not want to edit: faceless
football and sports pages, country and flag rivalry pages, satisfying-simulation and number pages,
and the owner's own channels. They arrive on a phone, from a bio link or a video, and make the
videos on a computer. What they want to know, in this order: what it makes (show it), how fast,
what is free, what is paid, how to start.

## 2. The idea: a broadcaster's frame for the vertical feed

The videos are loud: saturated balls, flags and kits, heavy rounded capitals, scoreboards, VS
cards, a question in yellow. The site does not compete with them. It is **the network around the
programmes**: black and white, set in one wide, heavy typeface, with the colour coming from the
games themselves, each of which owns one colour like a channel.

- **The signature, where the boldness is spent:** the home page opens on **one large live screen**
  (the real engine, no phone bezel) with **the three games as channels beside it**. When a video
  ends, the screen cuts to the next game the way a feed swipes to the next video; a press on a
  channel cuts to it. It is the product, playing, and it says "three games" without a word.
- **The type does the shouting:** headlines are set wide and heavy, short, in sentence case; the
  numbers the product produces (1080×1920, 60 fps, 30 s, 5 a day) are set bold, and in tabular
  figures where they line up or count, like a scoreboard.
- **Colour has a job or it is not there.** Ink and paper for the frame. Violet, sky and green are
  the three games' own (from their icons and the mark), used only where a game is meant. One
  signal red, the light on a camera: what is live or recording, and the Record button. No
  gradients as decoration, no glows behind cards, no glass.
- **Everything else is quiet:** left-aligned, few words, no eyebrow labels, no card grids as a
  default, no fade-ups on scroll.

What changed after checking it against the clusters of generated design: the first plan had a
yellow action colour on black (the videos' question colour), which lands in "near-black with one
bright accent"; the action is now plain ink, and colour belongs to the games. A checkered
finish-line strip under the hero read as decoration and was cut. The phone bezel went: a bezel is a
mockup; the screen is the thing.

## 3. Palette

Ink and paper are true black and white. Contrast is WCAG 2 ratio against the background named.

### Light (paper)

| Token | Hex | Role | Contrast |
| --- | --- | --- | --- |
| `--bg` | `#FFFFFF` | the page, the header (also `theme-color`) | |
| `--surface` | `#F4F4F6` | fields, insets, panels | |
| `--surface-2` | `#EBEBEF` | hover, pressed, table heads | |
| `--ink` | `#000000` | headings, the primary button, icons | 21:1 |
| `--text` | `#26272C` | body text | 14.9:1 |
| `--muted` | `#5E626B` | secondary text | 6.1:1 (5.6 on `--surface`) |
| `--faint` | `#8B8F98` | placeholders, disabled; never alone for meaning | 3.2:1 |
| `--line` | `#E3E4E8` | hairlines between parts | decorative |
| `--field-line` | `#8E929B` | a field's or control's edge | 3.1:1 |
| `--on-ink` | `#FFFFFF` | text on the primary button | 21:1 |
| `--focus` | `#6A3DF0` | the focus ring (2 px, 2 px offset) | 5.9:1 |
| `--rec` | `#D91F1A` | live dot, Record, recording bar; white on it | 5.1:1 |
| `--race` / `--race-text` | `#7C4DFF` / `#5B32E6` | Ball Race: marks / text | 4.8 / 6.9:1 |
| `--arena` / `--arena-text` | `#0EA5E9` / `#0369A1` | Arena Clash: marks / text | 2.8 (marks only) / 5.9:1 |
| `--rush` / `--rush-text` | `#16A34A` / `#15803D` | Goal Rush: marks / text | 3.3 / 5.0:1 |

### Dark (night)

| Token | Hex | Role | Contrast |
| --- | --- | --- | --- |
| `--bg` | `#000000` | the page: the arena's and the pitch's own stage, so a screen melts into it (also `theme-color`) | |
| `--surface` | `#121316` | fields, insets, panels | |
| `--surface-2` | `#1C1D21` | hover, pressed, table heads | |
| `--ink` | `#FFFFFF` | headings, the primary button | 21:1 |
| `--text` | `#E6E7EA` | body text | 17:1 |
| `--muted` | `#A2A6AE` | secondary text | 8.6:1 (7.6 on `--surface`) |
| `--faint` | `#6E727A` | placeholders, disabled | 4.4:1 |
| `--line` | `#26272C` | hairlines | decorative |
| `--field-line` | `#5A5D64` | a field's or control's edge | 3.2:1 |
| `--on-ink` | `#000000` | text on the primary button | 21:1 |
| `--focus` | `#A98BFF` | the focus ring | 7.8:1 |
| `--rec` | `#FF453A` (dot, text) / `#D91F1A` (filled button, white text) | live and recording | 6.2:1 / 5.1:1 |
| `--race` | `#9B7BFF` | Ball Race | 6.7:1 |
| `--arena` | `#38BDF8` | Arena Clash | 9.8:1 |
| `--rush` | `#22C55E` | Goal Rush | 9.2:1 |

States: `--ok` green and `--danger` red reuse the rush and rec families (light `#15803D` /
`#C2181F`, dark `#4ADE80` / `#FF6B60`), always with a word or an icon beside the colour.

## 4. Type

**One family, BounceReel Sans**: a Modified Version of **Mona Sans** (GitHub, SIL Open Font
License 1.1), instanced to width 100–125 % and weight 400–900 and cut to Latin (68.7 KB) and Latin
Extended (23.6 KB, fetched only when a page uses one of its letters). The licence reserves the name
"Mona", so the modified files carry another name; the licence sits beside them in `public/fonts`.
**Rubik stays** for the videos' canvases only (it is their lettering), loaded when an engine
starts.

The width axis is the hierarchy: wide and heavy for what shouts, normal width for what is read.

| Style | Size at 390 → 1440 | Width | Weight | Line height | Tracking |
| --- | --- | --- | --- | --- | --- |
| Display (the hero) | 40 → 88 px (`clamp(2.5rem, 1.25rem + 5.2vw, 5.5rem)`) | 112 % | 860 | 0.94 | −0.025 em |
| H1 (a page's title) | 36 → 64 px | 112 % | 840 | 0.98 | −0.022 em |
| H2 (a section) | 30 → 52 px | 110 % | 820 | 1.0 | −0.02 em |
| H3 | 20 → 24 px | 100 % | 720 | 1.2 | −0.01 em |
| Lede | 18 → 22 px | 100 % | 450 | 1.45 | 0 |
| Body | 17 px | 100 % | 420 | 1.6 | 0 |
| UI (buttons, fields, tabs) | 15–16 px | 100 % | 600 | 1.25 | 0 |
| Small | 14 px | 100 % | 480 | 1.45 | 0 |
| Figures (specs, limits, prices) | as the text around them | 100–112 % | 700 | 1.1 | 0; `tabular-nums` only where figures line up in a column or change in place (tables, the studio's clock): Mona's tabular figures have a footed 1 that reads like code in running text |

Sentence case everywhere, including headings and buttons. No tracked capitals, no monospace. Line
length under 70 characters for text.

## 5. Space, shape, depth, motion

- **Space**: a 4 px base: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128. Sections 64 px apart on a
  phone, 112–128 px on a laptop. The page's measure is 1312 px (gutters 16–64 px).
- **Radii, by what a thing is** (not one radius everywhere): a screen (a video, live or recorded)
  28 px, 20 px under 640 px; a panel 18 px; a control (button, field, tab) 12 px; a chip or tag
  999 px; a table 12 px outside, square inside.
- **Depth**: flat by default. A screen in the light theme carries one long shadow
  (`0 32px 64px -24px rgb(0 0 0 / 0.38)` plus a 1 px edge); in the dark theme only a 1 px edge
  (`rgb(255 255 255 / 0.12)`). Menus and dialogs: `0 16px 40px -12px rgb(0 0 0 / 0.3)`. Nothing
  else has a shadow.
- **Motion** that does a job, in CSS where it can be:
  - *the cut*: the hero's screen slides up to the next game, 640 ms, `cubic-bezier(0.6, 0, 0.2, 1)`;
  - *live*: the red dot by "Playing live" breathes (2 s);
  - *answers*: a button presses (scale 0.98, 120 ms); a tab's marker moves (220 ms); a question
    opens to its height;
  - nothing rises in on scroll, nothing parallaxes.
  - Under `prefers-reduced-motion`: no cut (a channel swaps in place), no breathing, the engines
    stay still frames until a press asks for one (as today). Nothing is hidden without JS: every
    hidden channel is only off to the side of the screen, and its still is in the HTML.

## 6. Components

Foundations: the tokens above, the focus ring, text selection in the race colour, the skip link.

- **Chrome**: the header (mark and wordmark, Games, How it works, Pricing, Sign in, the one
  primary button, the theme toggle; on a phone the name, Sign in and the toggle), the footer, the
  theme toggle, the plan preview frame and its tab (kept, restyled), the console's app bar and the
  admin side nav.
- **Actions**: the primary button (ink), the secondary button (outlined), the quiet button and text
  link (underlined), the icon button, the Record button (rec red, a white dot), the status tag
  ("Coming soon"), the dice button.
- **Fields**: text, email and password fields, select, checkbox, radio, switch, range (the
  studio's sliders), segmented control (the studio's and the pricing switch), field hint and error,
  the form panel of the sign-in pages.
- **Media**: the screen (a live engine over its still, at any size), the channel list, the game
  icon, the recorded clip with its play button, flags and kits running past.
- **Content**: the game row (a screen beside the game's name, one line, its rules and numbers),
  the step (How it works), the feature line with its plan tag, the plan card (recommended plan
  marked), the compare table, the question list (`details`), the notice (the browser note), the
  dialog and sheet, the toast, the drawer (Videos), the data table, the stat, the empty state, the
  pagination, the avatar.
- **Studio**: the app bar, the panel's groups, the control row, the transport (Play, Restart, the
  timeline), the Record rail, the recording bar, the finished sheet, the hints over the preview.

## 7. The home page

The page says each thing once and is a third of its old length (a target of 8 phone screens, from
19.5). Headings as they will read:

| # | Section | Heading | What it does |
| --- | --- | --- | --- |
| 1 | Hero | **Game videos for Shorts, TikTok and Reels.** | Lede: "Ball races, flag battles and football derbies, balanced to end on time. Press Record, and the MP4 is ready when the game ends." One primary button, a quiet second action, "Free to start. Records in Chrome or Edge on a computer. Why". The live screen, the three channels, the dice. |
| 2 | The games | **Three games, a new matchup every roll.** | A row a game, alternating sides: its screen (a still that plays on a press, or a clip), its name large, one line, three rules, its numbers from the code, which plans make it, the way to its page. |
| 3 | How it works | **Roll it. Set it. Record it.** | The working mini studio, kept: 1 roll a matchup, 2 length, look, sound, 3 the video as it is posted ("1080×1920, 60 fps, an MP4 that loops"). Numbered: it is a sequence. |
| 4 | Gallery | **Straight from the studio.** | The three real recordings, as screens in a row. |
| 5 | For the feed | **Made for the first second.** | The opening that names the sides and asks viewers a question, the narrator, the follow button, the loop, the library: a line each with the plan that has it. |
| 6 | Plans | **Free to start.** | "Upgrade when you post every day." The plans from the API, the recommended one (the `bold` tone) marked, a link to compare them. |
| 7 | Questions | **Questions, answered.** | Six: which browser, the watermark, who owns the videos, cancelling, editing, choosing who wins. |
| 8 | Close | **Your first video is one roll away.** | The primary button again. |

The hero, as built in Phase 0:

```
390 × 844                                1440 × 900
┌──────────────────────────────┐         ┌───────────────────────────────────────────────────────────────────────┐
│ ● BounceReel       Sign in ◐ │         │ ● BounceReel   Games  How it works  Pricing      Sign in  [Start free] ◐ │
├──────────────────────────────┤         ├───────────────────────────────────────────────────────────────────────┤
│ Game videos for              │         │                                          ┌───────────────┐            │
│ Shorts, TikTok               │         │ Game videos for                          │               │ ▌Ball Race │
│ and Reels.                   │         │ Shorts, TikTok                           │               │  Night,    │
│                              │         │ and Reels.                               │   the live    │  Fibonacci │
│ Ball races, flag battles and │         │                                          │   screen      │  vs …      │
│ football derbies, balanced…  │         │ Ball races, flag battles and football    │   (9:16)      │            │
│                              │         │ derbies, balanced to end on time. Press  │               │  Arena     │
│ [ Start free ]  How it works │         │ Record, and the MP4 is ready when the    │               │  Clash     │
│ Free to start. Chrome or Edge│         │ game ends.                               │               │            │
│ ┌──────────────┐ ▌Ball Race  │         │                                          │               │  Goal Rush │
│ │              │  Night, Fib…│         │ [ Start free ]  See how it works         │               │            │
│ │  live screen │  Arena Clash│         │ Free to start. Records in Chrome or Edge │               │ ⚄ Roll a   │
│ │   (9:16)     │  Goal Rush  │         │ on a computer. Why                       │               │   new one  │
│ │              │  ⚄ Roll     │         │                                          └───────────────┘            │
│ └──────────────┘             │         │                                          ● Playing live               │
└──────────────────────────────┘         └───────────────────────────────────────────────────────────────────────┘
```

**Both sides of the sign-ups switch**: open, the primary button is **Start free** (to /signup) and
the second action **See how it works**; closed, the primary button is **See how it works** (the
working mini studio further down) and beside it the status **Coming soon**, a tag, not a dead
button; signed in, **Open studio**. The header's closed side is the same tag.

## 8. The pricing page

| # | Section | Heading | What it does |
| --- | --- | --- | --- |
| 1 | Head | **Pick your plan.** | "Free to start. Upgrade when you post every day." The Yearly / Monthly switch, yearly first with what it saves (from the prices). |
| 2 | Plans | (the cards) | Four cards from `GET /api/plans`, in order. Each: the name, its line (the plan's description, which the owner writes in the admin area: who it is for), the price, its button, three figures (videos a day, longest video, games), then what it adds over the plan before. The recommended plan (`bold`) is marked "Recommended" and drawn in ink; the badge from the data ("Everything") stays. |
| 3 | Compare | **Compare every plan.** | The full table, kept, restyled: a row a thing, ticks and dashes, the first column fixed on a phone. |
| 4 | Questions | **Questions about plans.** | The watermark, cancelling, yearly or monthly, what happens to videos on a smaller plan, new games, who owns the videos. |
| 5 | Close | **Start with a free video.** | The primary button. |

## 9. The studio and the console

- **The studio** is an editor: an app bar (the mark, the three games as channels, the status
  "Paused, 0.0 of 30.0 s", Videos, the account, the theme); on the left a panel of labelled groups
  (Matchup, Video, Look, Sound and narrator, Extras); in the middle the preview at the window's
  full height on a dark field, the transport under it (Play, Restart, the timeline); on the right
  the Record rail: the red Record button with the length it will make, the videos left today, the
  file it writes, what the plan allows. At 1280×720: panel 320 px, rail 260 px, the preview about
  324 × 576 px. The hints over the preview become one line under it.
- **The console** (Videos, Account, Admin) shares the app bar; a dense layout on `--surface`
  panels with hairline rows (44 px), tabular figures, filters as one toolbar, statuses as a dot
  and a word, the admin's side nav in the same ink and paper.

## 10. What stays from the old site

The live engines and the working mini studio (the strongest things on it); the honest facts and
the real recordings; the plan data and the compare table; the switches, the preview frame, the boot
script; no sideways scroll; reduced motion respected; the questions on the browser and the
watermark.
