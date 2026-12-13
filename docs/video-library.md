# Video library

The database of recorded videos, each account its own: what Record writes when a file is
saved, why a config is enough to make a video again, the schema, the `/api` routes, links to
YouTube, TikTok and Instagram, the Videos page (`/app/videos`), publishing a superadmin's video to
Instagram, YouTube and TikTok from it, and how statistics or another game would be added.

| I need to change... | Touch |
| --- | --- |
| what is stored for a recording | [src/app.ts](../src/app.ts) `libraryEntry`, [shared/api.ts](../shared/api.ts) `NewVideo`, [worker/validate.ts](../worker/validate.ts), [worker/videos.ts](../worker/videos.ts), a migration |
| a table or column | a new file in [migrations/](../migrations/) ([rules](../migrations/CLAUDE.md)), then [worker/videos.ts](../worker/videos.ts) and [shared/api.ts](../shared/api.ts) |
| a route | `ROUTES` in [worker/router.ts](../worker/router.ts), a handler in [worker/routes/videos.ts](../worker/routes/videos.ts) |
| what a plan allows on save (length, sound, look, powers, the follow button, library size) | `checkPlan` in [worker/routes/videos.ts](../worker/routes/videos.ts), the limit inside `insertVideo` in [worker/videos.ts](../worker/videos.ts); the day is taken earlier, as Record starts; the plans themselves: [accounts-and-billing](./accounts-and-billing.md#6-plans-and-features) |
| which links are accepted | [shared/links.ts](../shared/links.ts) |
| a platform | `PLATFORMS` in [shared/api.ts](../shared/api.ts), [shared/links.ts](../shared/links.ts), the `CHECK` on `posts.platform` (a migration), the page's filter in [app/videos.html](../app/videos.html) |
| saving after Record, the retry queue | [src/library.ts](../src/library.ts) |
| loading a video back into BounceReel | [src/app.ts](../src/app.ts) `openFromLibrary` |
| the Videos page | [app/videos.html](../app/videos.html), [src/dashboard.ts](../src/dashboard.ts), the "Videos page" part of [src/style.css](../src/style.css) |
| publishing to Instagram, YouTube and TikTok: the file going up, the buttons, the Reel, the Short and the TikTok post, the tokens | [src/clip.ts](../src/clip.ts) (the upload), `keepClip` in [src/app.ts](../src/app.ts), the "Publishing" part of [src/dashboard.ts](../src/dashboard.ts), [src/tiktok.ts](../src/tiktok.ts) (TikTok's posting window), [worker/files.ts](../worker/files.ts) (the clip in R2), [worker/instagram.ts](../worker/instagram.ts) (Meta's API), [worker/youtube.ts](../worker/youtube.ts) (Google's), [worker/tiktok.ts](../worker/tiktok.ts) and [worker/routes/tiktok.ts](../worker/routes/tiktok.ts) (TikTok's, connecting the account), their routes in [worker/routes/videos.ts](../worker/routes/videos.ts) (section 7) |
| how the page talks to the API | [src/api.ts](../src/api.ts) |
| who is signed in, sessions | [accounts-and-billing.md](./accounts-and-billing.md) |
| deploy, limits | [build-and-deploy.md](./build-and-deploy.md) |

## 1. A video is its config

The MP4 is not kept: only a superadmin's goes to the server, until it is posted on all three (or, never posted everywhere, for the days the admin area's Publishing page sets, 30 until set), to be published to
Instagram, YouTube and TikTok (section 7). A video's row holds its whole `Config`
([config.ts](../src/config.ts)), and the simulation is deterministic
([simulation](./simulation.md)): the same config replays the same race, the same
narration lines and the same notes. Loading it back makes the same video, ready to record
again or to change.

The row also stores `app_version`, `package.json`'s version when it was recorded
([vite.config.ts](../vite.config.ts) defines `__APP_VERSION__`). ⚠️ A later change to the
simulation, the balancer's output, the narration rules or the look can make the same
config play differently; the version says which code made the file. The narrator is
generated again on each take, by Kokoro on that computer (the full model on a GPU, the
8-bit one without), so it can differ slightly between takes. A video saved with a voice
the studio no longer has opens with the default voice, and one saved without a narrator,
or with the browser's voice, opens as Music only (`savedConfig`,
[sound and narration](./sound-and-narration.md#4-the-voice)).

## 2. The schema

[migrations/0001_initial.sql](../migrations/0001_initial.sql),
[0002_accounts.sql](../migrations/0002_accounts.sql),
[0007_video_texts.sql](../migrations/0007_video_texts.sql),
[0008_posts_without_link.sql](../migrations/0008_posts_without_link.sql),
[0018_video_clips.sql](../migrations/0018_video_clips.sql):

**`videos`**, one row per finished recording.

| Column | Holds |
| --- | --- |
| `user_id` | the account it belongs to; deleting the account deletes its videos. NULL only for the videos recorded before accounts, until the first superadmin is made and receives them ([accounts-and-billing](./accounts-and-billing.md#1-accounts-and-roles)) |
| `game` | `ball-race` or `arena-clash` |
| `recorded_at` | when the recording finished, ISO UTC, as the browser saw it (a save retried later keeps its own time) |
| `title` | "Fibonacci Ball vs Doubling Ball" |
| `file_name`, `format` | the downloaded file's name, and "MP4 · H.264 · AAC" |
| `seconds` | the measured length of the recording; `video_length` is the length it was balanced for |
| `stopped_early` | 1 when **Stop & save** ended it before the winner card had its time |
| `seed`, `config` | the seed, and the whole config as JSON |
| `app_version` | section 1 |
| `battle` | an Arena Clash's `BattleSummary` as JSON: the flags' codes in the order the battle was given them, the winner, the order they went out ([0011_flag_battle.sql](../migrations/0011_flag_battle.sql)); NULL for the other games. Small enough that the list parses it per row ([arena-clash](./arena-clash.md#7-in-the-library)) |
| `match_result` | a Goal Rush's `MatchSummary` as JSON: clubs or players, the two ids, the score, the winner, every goal's side and minute ([0012_goal_rush.sql](../migrations/0012_goal_rush.sql)); NULL for the other games. Not `match`, an operator in SQLite ([goal-rush](./goal-rush.md#7-in-the-library)) |
| `merge_result` | a Mega Merge's `MergeSummary` as JSON: the set, how many drops, the score, whether the final form came ([0030_mega_merge.sql](../migrations/0030_mega_merge.sql)); NULL for the other games ([mega-merge](./mega-merge.md#7-in-the-library)) |
| `a_*`, `b_*` | name, sequence and special of the top (`a`) and bottom (`b`) ball, copied out of the config so sorting and grouping never parse JSON |
| `winner`, `margin`, `lead_changes` | `'a'`/`'b'` (NULL only if nobody finished), seconds between the two at the line, how often the lead changed: from the prediction, which is the race |
| `texts` | a superadmin's texts for posting it (`VideoTexts` as JSON: YouTube's title, description, tags and pinned comment, the TikTok and Instagram captions and pinned comments, when they were saved); NULL until pasted (section 6). Read and replaced whole, never queried by field |
| `auto_off`, `auto_failed_at`, `tiktok_choices` | automatic publishing (section 7, Automatic publishing): 1 keeps it out (the Publishing page's Skip, until Put back); when its last automatic publish failed, which sets it aside until Try again; its TikTok post confirmed ahead in the posting window (Schedule), the creator's choices as JSON. 0, NULL, NULL until set |
| `queue_rank` | its place in the order automatic publishing takes the owner's recordings in, set by dragging it on the Publishing page (0, 1, 2…, first to go first); NULL goes after them, oldest take first, which is every recording until he moves one, and each new take (migrations/0027) |
| `clip_at`, `clip_bytes` | when its file went up to the server (`clips/<account id>/<video id>.mp4` in the R2 bucket) and how big it is; NULL without one (section 7). Back to NULL the moment the video is posted on all three platforms (its file deleted then), or with the Publishing page's Delete. Past the days the Publishing page sets (`site_settings`, 30 until set) the file counts as gone whatever these say; a sweep (the next upload, or the Publishing page's Clean up now) deletes it from the bucket and sets these back to NULL |

**`publish_jobs`**, what automatic publishing did ([0021](../migrations/0021_auto_publishing.sql)): a row
per recording and platform at a turn (`state` running, done or failed), or per turn with nothing to
post (`empty`) or woken too late for (`missed`); `step`, `external` and `next_at` are where a publish
under way stands between two wakes (Instagram's container, YouTube's video id, TikTok's publish id);
`title` is copied so the history reads after the video is deleted, and `video_id` has no REFERENCES.

**`posts`**, where a video went up: at most one per platform (`UNIQUE (video_id, platform)`).
`platform` is `youtube`, `tiktok` or `instagram`; `url` is the link as given, made absolute,
or NULL when the platform was only ticked on the Videos page; `external_id` is the post's id
read from the link (section 5), NULL without a link or when the link does not carry one; `user_id` copies the video's owner. A partial unique index on
`(user_id, platform, external_id)` keeps one published video from being linked to two of an
account's recordings; two accounts may link the same public post. Deleting a video deletes
its posts (`ON DELETE CASCADE`; D1 always enforces foreign keys).

## 3. The API

Every route needs a session, and anything but GET must come from the site's own origin
([accounts-and-billing](./accounts-and-billing.md#5-the-session-check)). **Every query names
the signed-in account**: another account's video, link or id answers exactly like one that
does not exist (404 `video_not_found`), never 403, so nothing tells them apart. Shapes are in
[shared/api.ts](../shared/api.ts); errors are `{ "error": { "code", "message" } }`.

| Method | Route | Does |
| --- | --- | --- |
| GET | `/api/videos` | the account's videos, newest first, each with its posts, the balls' colours (`colors`, read from the config by D1's `json_extract`) and whether it has texts (`hasTexts`), and its file on the server (`clip`, a superadmin's, section 7); no configs, no texts. Two queries, whatever the count |
| POST | `/api/videos` | a recording (`NewVideo`) → `201 { id }`, if the plan allows it (below) |
| GET | `/api/videos/:id` | one video with its config, posts and texts (null without) |
| DELETE | `/api/videos/:id` | the video and its posts → 204 |
| PUT | `/api/videos/:id/posts/:platform` | mark it posted there, replacing what it had: `{ url }` with a link, `{}` (or `url` null or empty) without → `{ post }` |
| DELETE | `/api/videos/:id/posts/:platform` | not posted there: the post and its link go → 204 |
| PUT | `/api/admin/videos/:id/texts` | superadmin only (the router checks the role for `/api/admin/*`), and only the superadmin's own video: set or replace its texts, `PostTexts` → `{ texts }` with `savedAt` |
| POST | `/api/admin/videos/:id/clip` | starts the upload of the video's file in parts, replacing any before → `{ uploadId, partBytes }` (section 7) |
| PUT | `/api/admin/videos/:id/clip/parts/:part?upload=…` | one part, its bytes as the body (with their length, `partBytes` at most) → `{ etag }` |
| POST | `/api/admin/videos/:id/clip/complete` | `{ uploadId, parts: [{ part, etag }] }`: the file put together, checked (an MP4, Instagram's 300 MB) and kept its days (the Publishing page's setting) → `{ clip }` |
| PUT | `/api/admin/videos/:id/clip/cover` | the file's first frame, a JPEG of 2 MB at most, drawn by the page → 204 |
| DELETE | `/api/admin/videos/:id/clip` | the file and its first frame off the server now (the Publishing page's Delete); the video stays → 204 |
| PUT | `/api/admin/videos/:id/auto` | `{ on }`: the Publishing page's Skip (off: out of automatic publishing, left to post by hand) and Put back; either way it clears a failure that set it aside (Try again) → 204 |
| PUT, DELETE | `/api/admin/tiktok/every` | TikTok's posting window's Every clip like this: its choices but the caption, kept for every recording's turn; DELETE stops it → 204 |
| PUT, DELETE | `/api/admin/videos/:id/tiktok/schedule` | TikTok's posting window's Schedule for its turn: the creator's choices (as Post takes them, checked the same) kept for the turn; DELETE takes them back → 204 |
| POST | `/api/admin/videos/:id/instagram` | hands the file to Instagram as a Reel with its Instagram caption, through a link it fetches the file from → `{ container }` |
| GET, HEAD | `/api/clip-links/<sealed>.mp4` | **public**: the file for Instagram's fetcher, whole or the range asked for, while its sealed link lasts (an hour); anything else 404 |
| POST | `/api/admin/videos/:id/instagram/check` | `{ container }` → `{ state: 'processing' }`, `{ state: 'published', post, commented }` once ready (published, the post stored with its link, the pinned comment posted; `commented` null when there is none), or `{ state: 'failed', message }` |
| POST | `/api/admin/videos/:id/youtube` | publishes the file as a Short with its YouTube title, description and tags → `{ post, privacy, commented, thumbnail }` (`privacy` `public`, as asked, unless YouTube held it back; `thumbnail`: its first frame is there to set) |
| GET | `/api/admin/videos/:id/clip/cover` | the file's first frame, the preview in TikTok's posting window |
| GET, HEAD | `/api/admin/videos/:id/clip/file` | the file itself as a download, under the name Record gave it (`Content-Disposition: attachment`), while its days last; `no_clip` (409) once it is gone; HEAD answers without the bytes, as the page looks first (section 7, Back down) |
| POST | `/api/admin/videos/:id/tiktok` | `{ mode: 'post', title, privacy, comment, duet, stitch, yourBrand, brandedContent }` (the posting window's choices) or `{ mode: 'draft' }` → `{ publishId }`, the file sent to TikTok |
| POST | `/api/admin/videos/:id/tiktok/check` | `{ publishId }` → `{ state: 'processing' }`, `{ state: 'inbox' }` (a draft delivered), `{ state: 'published', post, linked }`, or `{ state: 'failed', message }` |
| GET | `/api/admin/tiktok` | the connected account (name, picture, what it may post now) → `{ account }`, null without one |
| DELETE | `/api/admin/tiktok` | forgets the account and revokes its grant → 204 |
| GET | `/api/admin/tiktok/connect`, `/api/admin/tiktok/callback` | page navigations: to TikTok's consent page, and back from it to `/app/videos?tiktok=<connected, cancelled, expired, scopes or failed>` |
| POST | `/api/admin/videos/:id/youtube/thumbnail` | → `{ state: 'processing' }` while YouTube processes the Short, `{ state: 'set' }` once its first frame is the thumbnail, or `{ state: 'failed', message }` |

| Code | When |
| --- | --- |
| `invalid_<field>` (400) | a body field is missing or out of range; the message names it. The page never sends one |
| `invalid_url` (400) | not a link to a post on that platform, or `url` neither text nor null |
| `invalid_texts` (400) | texts missing a field or past a platform's limit ([shared/texts.ts](../shared/texts.ts)); the message says which |
| `video_not_found`, `post_not_found`, `not_found` (404) | no such video, link, platform or route |
| `post_taken` (409) | that post is already linked to another of the account's videos |
| `not_in_plan` (403) | the video is a game the plan does not make (Arena Clash or Goal Rush on a plan that does not make it, `gameAllowed`), with a winner picked or the narrator's opening written without `chooseWinner` or `customText`, longer than the plan's longest, or made with a sound, a look, a power or the follow button the plan does not include |
| `library_full` (403) | the account's library holds as many videos as its plan keeps |
| `no_texts`, `no_clip`, `already_posted` (409) | publishing a video with no texts pasted, with no file on the server (never sent, or its days over), or already marked posted on Instagram (by hand or by Publish): untick it first |
| `upload_gone` (409) | a part or the end of an upload R2 no longer has open (finished, or started again) |
| `not_on_youtube` (409) | a thumbnail for a video with no YouTube post |
| `invalid_cover` (400, 415), `cover_too_large` (413) | the first frame is empty, not a JPEG, or over 2 MB |
| `invalid_clip` (415), `clip_too_large` (413), `part_too_large` (413), `length_required` (411) | the file is not an MP4, is over 300 MB, a part is over `partBytes`, or came without its length |
| `instagram_off` (503), `instagram_error`, `instagram_unreachable` (502) | the Worker has no `INSTAGRAM_TOKEN`; Instagram refused a call (its words in the message), or could not be reached |
| `tiktok_off` (503), `tiktok_not_connected`, `tiktok_grant` (409), `tiktok_refused` (403, 429), `tiktok_error`, `tiktok_unreachable` (502) | the Worker lacks the TikTok secrets; no account is connected, or its grant no longer works (connect again); TikTok refused for a reason the message says in words (a public account before TikTok approves the app, today's post limit), or another way |
| `youtube_off` (503), `youtube_error`, `youtube_unreachable`, `youtube_grant` (502), `youtube_quota` (429) | the Worker lacks the YouTube secrets; YouTube refused (its words), could not be reached, no longer takes the refresh token (get a new one, section 7), or today's quota is used |
| `unauthenticated` (401) | no session ([accounts-and-billing](./accounts-and-billing.md#5-the-session-check)) |
| `method_not_allowed` (405), `cross_origin` (403), `unsupported_media_type` (415) | as named |

**What the server checks on save**, in this order. `checkPlan`: the length the video was
balanced for (`videoLength` and the config's `timing.video`) against the plan's `maxSeconds`;
the sound it was recorded with (`config.sound.track`, `narrator` when a config predates the
choice) against the plan's sounds; its look (`config.look.skin`) against the plan's looks; a
ball with a power against `powers`; the follow button (`config.look.follow`) against
`follow`. Then the library limit, counted inside the `INSERT`, so two
saves at once cannot both take the last place. The day is not counted here: Record took the
day's video from the server as it started (`POST /api/account/day`), so a save never uses one,
and deleting a video never gives one back. The studio disables what the plan lacks, so it only
meets these from a second tab or a stale page
([accounts-and-billing](./accounts-and-billing.md#6-plans-and-features)).

A config may be up to 64 KB of JSON (a few KB is usual).

## 4. What Record saves

When a recording ends, `finishRecording` in [app.ts](../src/app.ts) downloads the file,
then sends `libraryEntry(…)` to `POST /api/videos`. The sheet that opens after a take
(`showFinished`) gives the file ("…-seed-1.mp4", "30.0 s, 9.1 MB, in your browser's downloads")
and the library's answer from `addToLibrary` in [library.ts](../src/library.ts): "Added to
Videos, where you paste its links once it is posted."; "Not added to Videos." and the server's
reason, with a See plans link when the plan stood in the way; or "Not in Videos yet (…): it goes
in the next time the studio or the Videos page opens." Both endings are saved: the recording
that stops by itself, and
**Stop & save** (`stopped_early`). Record warns first when the library is already full: the
file still downloads. On a plan with a daily limit Record says beside it what is left of the
day, asks before the day's last video, takes it from the server as the recording starts, and
turns off once the day's videos are made, saying when the next one can be.

A save that fails for a reason that could pass later (offline, a session that ended,
throttling, a 5xx) **waits in the browser** under `bouncereel:pending-videos` and is sent again
when the studio or the Videos page next loads ("1 earlier recording added to Videos"). Any
other refusal (invalid, not in the plan, the day used, the library full) is dropped with a console warning
instead of failing on every load. **A waiting save carries the account that recorded it** and
goes only into that account, so two people signing in on one computer never post into each
other's library; one saved before accounts existed goes only to a superadmin (they were
the owner's). ⚠️ The queue lives in that browser's `localStorage`: a private window, or clearing
site data, loses it.

The entry is built from a copy of the config taken as the file is saved: the panel edits
the live config in place, and a save that has to wait is sent later.

**A superadmin's take also goes to the server** once the library has it (`keepClip` in
[app.ts](../src/app.ts)), so it can be published to Instagram from the Videos page (section 7):
an MP4 only, not in a plan preview. It goes in the background, said under the library's line on
the sheet ("Sending it to the server for Instagram… 42%", then "On the server until 13 Dec: publish
it to Instagram from Videos once its texts are pasted."), and leaving the page meanwhile is asked
first, since it stops the upload. One that does not go up is said in red; Publish on the Videos page
then asks for the file.

## 5. Links

A post needs no link: ticking a platform on the Videos page stores it with `url` NULL, and a link
can follow. When there is one, [shared/links.ts](../shared/links.ts) `parsePostLink(platform, text)` runs in the page
before a link is sent and in the Worker before it is stored. It takes a link with or
without `https://`, accepts only `http(s)`, compares host names exactly (so
`youtube.com.example.net` is not YouTube; `www.` and `m.` are dropped) and reads the id:

| Platform | Accepted | `external_id` |
| --- | --- | --- |
| YouTube | `youtube.com/shorts/ID`, `youtu.be/ID`, `youtube.com/watch?v=ID`, `/embed/ID`, `/live/ID`, `music.youtube.com` | the 11-character video id |
| TikTok | `tiktok.com/@user/video/ID` (or `/photo/ID`) | the numeric id |
| TikTok | `vm.tiktok.com/…`, `vt.tiktok.com/…`, `tiktok.com/t/…` | NULL: a short link only redirects, and following it would need a request |
| Instagram | `instagram.com/reel/CODE`, `/reels/`, `/p/`, `/tv/`, with or without the account's name in front | the shortcode |

## 6. The Videos page

The page's drawer (one video: where it went up, its facts, its texts, Publish, Delete) is also
**hosted on the admin area's Publishing page**: the same script runs there for the drawer alone
(src/dashboard.ts `HOSTED`, `data-video-drawer="hosted"` on that page's body, the dialogs shared from
src/site/partials/video-dialogs.html), opened by an `open-video` event with the video's id; it tells
the page `video-drawer-closed` so the page loads what changed. Nothing of the list, the statistics or
the header runs there.

`/app/videos` ([app/videos.html](../app/videos.html), [src/dashboard.ts](../src/dashboard.ts)),
linked from the ▶-in-a-box button in the studio's panel header. It is one of the console pages,
with the account page's top bar (Studio, Videos, Account, Admin for a superadmin) and its look,
[src/console.css](../src/console.css) (its "Videos" section), in both themes. `/dashboard`, its old
address, redirects here. It shows the signed-in account's videos only.

- **The head**: the title, a line on what the page is for, **Record a video** (to the studio),
  and for a superadmin **Copy N without texts**, **Download** (the recordings on the server, those
  checked saved again: section 7, Back down) and **Paste texts** (below).
- **Totals**, three tiles: how many videos, with the plan's limits under the number when it has
  them ("4 more fit on your plan · 1 video left today", Upgrade for more; in the warning colour
  once the library is full or the day is used); how many are not posted anywhere; and a bar per
  platform, how many of them are posted there.
- **Each game's statistics** under the totals, the same way for every game (`renderBalls`,
  `renderClash`, `renderRush`), a game with no videos yet showing nothing. Beside the game's name
  and icon its numbers ("12 races · 8 of 17 sequences raced", "26 battles · 103 of 199 flags
  played", "14 matches · 23 clubs and players played"). On the left what decided its games:
  **Who won** for a race (the top ball, the bottom one, "Nobody finished" when a race timed out)
  and a match (home, away, by one goal), **Flags in a battle** for an Arena Clash (how many
  battles had how many flags, fewest first), each "3 of 5" with a bar; under it **Who has won**:
  the winners as chips on the videos' question yellow, face, name and "×3", most won first, a
  dozen and then "and 8 more". On the right **the leaderboard** (`renderBoard`): every sequence,
  or every flag, club or player that has played, a row each with its face (a flag, a kit, or a
  ball in the race's violet wearing the sequence's mark, F, n!, ×2) and its name (cut with an
  ellipsis inside its fixed column, however long: "Bosnia and Herzegovina"), Played with a bar
  for its share of the game's videos, Won with a trophy, and Win rate. Most played first; each
  column's head sorts by it, again the other way; the first ten, then **Show all**; **a search**
  finds one by name among every one, case and accents aside. Its order, search and length stay
  while the page redraws. A race's every sequence is on it, the ones not raced yet quiet at its
  end with no rate, to show what the next roll could try, and a video with the same sequence on
  both sides counts once; an Arena Clash's and a Goal Rush's only those that have played (the 199
  flags would bury them). Counted in the page from the list it already has (`winner` has been
  kept with every video since the first schema), so it needs no request or column of its own.
  Narrower than 1,100 px the two sides stack; a phone keeps the name and the three numbers.
  **The game's name folds its statistics away** and back (a chevron before its icon, `bindFolds`),
  remembered in that browser (`bouncereel:stats-folded:v1`) as the theme is; only the board is
  hidden, so a redraw keeps it folded.
- **Search** across title, sequences, seed, file name and length; **Show**: all, not posted
  anywhere, not on YouTube / TikTok / Instagram; **sort**: newest or oldest first, title, length
  either way, closest finish. Ties stay newest first.
- **A row per video**, one line of columns on a wide list (from 1,200 px; the page is up to 1,440 px
  wide, `.console-main.wide`), under a head that names the platforms with their marks and stays
  under the top bar while the list scrolls (`#video-head`, `renderHead`, sticky at `--head-top`, the
  bar's height; the list's card clips rather than hides, or nothing in it could stick):
  - **the thumbnail**: its two cards on the dark stage, each ball in the colour its config gave
    it, from `colors` in the list; an Arena Clash's arena with its winner's flag; a Goal Rush the
    same with the winner's kit, or for a superadmin with a real picture for either side
    ([goal-rush](./goal-rush.md#3-the-sides-and-their-pictures)) both sides, home over away, each
    its crest or photo (its kit where it has none), the winner ringed in gold (`loadSideIndex`,
    the list drawn again once the pictures are known); the game's icon from public/games/ on its
    corner, so a list of the games reads at a glance;
  - **what it is**: the title (opens the drawer); the matchup and how it ended ("Goal Rush,
    clubs · Flamengo wins 6–1"); when it was recorded and its length;
  - **what stands between it and its posts** (`statusLine`), a word each with its mark: **Stopped
    early** in the warning's colour; for a superadmin **Texts ready** (green) or **No texts yet**,
    and where its file is (section 7): **File · 13 days left** with a bar that empties as its days
    go (its date and hour in the tooltip), **File leaves today, 18:40** in the
    warning's colour on its last day, or **File not on the server** (Publish asks for it); nothing
    once it is posted everywhere, when its file has left by design;
  - **a cell per platform and All** (`platformCell`, `allCell`): a tile that is the platform's
    tick, with the platform's mark in it always, green with a tick when it is posted there (and an
    arrow to the post once it has a link), a dashed outline with an empty box when not, so the gaps
    show down a column; wide, the tile says Posted or Not posted beside the mark, narrower it names
    the platform itself;
  - **Open in studio**, as its mark (a pencil on a screen, the words in its tooltip), and the arrow
    to the drawer.

  Narrower than 1,200 px the head goes and the tiles go under the title, four abreast; on a phone
  the three platforms share a line, named (a mark beside the name would not fit at 360 px), All the
  next, and Open in studio is in the drawer (the arrow stays). Nothing overflows a tile at 360 px.
- **On a phone** (to 760 px, the "Phones" block at the end of console.css): every control is a
  finger's 44 px, 8 px apart: the bar's links and icons, the buttons, the fields and selects, the
  platforms' tiles, the leaderboard's sorting heads, a game's fold, and the title, which opens the
  drawer (its padding out and its margin back in, so its lines keep their place). The top bar
  scrolls away with the page, its pages a row of four under the name. Record a video is the head's
  widest button, over Paste texts. The search takes the line, Show and the sort share the next.
  **The list comes before the statistics**: each game's board follows it, and starts folded on a
  phone until the account opens or folds one in that browser (`bindFolds`, the same
  `bouncereel:stats-folded:v1`). A superadmin's Publish shares its outline with the tick, both
  full targets; on the narrowest phones (to 400 px) a platform's Publish goes under its tick in
  that outline.
- **Publish**, a superadmin's, in the same outline as the tick (section 7): where the video can go
  up there now (its texts are in, not posted there yet) the cell is one dashed outline holding the
  tick's box and the platform's mark on the left and Publish, in the race's violet, filling the rest
  (on a phone the mark alone, the outline its box), so his rows are no taller than anyone's; All's
  cell is then All's box and name with **Publish all** beside them, so he keeps the select-all.
  Each puts the video up there with its texts, saying in the button where it
  stands ("Sending 42%", "Publishing…", "Preparing…") and in the toast how it ended, then its tile
  turns green. Without texts there is no Publish, only the tick, and the status says No texts
  yet. TikTok's opens its posting window (section 7), and Publish all opens it too, after YouTube
  and Instagram are on their way.
- **A tick** marks the video posted on that platform: `PUT …/posts/:platform` with no link.
  Unticking removes the post, asking first when it has a link, which goes with it. A save
  redraws only its row and the totals and gives the focus back to the tick, so the list does
  not jump; the filter applies again on the next search, filter or sort.
- **All** ticks the three at once, a select-all box with how many are posted ("1/3"): half-ticked
  (a dash) while some are, and a click then ticks the rest; with all three ticked it unticks them,
  asking first when one has a link. One request per platform, side by side, the row's ticks
  disabled meanwhile; one that fails leaves that platform as it was and says which, the others
  stay saved. It is on the row only: the drawer keeps one line per platform.
- **The drawer** (from the right, the account page's drawer at 560 px):
  - **Where it went up**: each platform's tick and its link box, with an arrow to the post once
    it has a link. A link saves when its box loses focus or on Enter and ticks the platform; an
    emptied box keeps the tick and drops the link. A bad link is refused in the page without a
    request. Errors are said in the drawer's foot, since the drawer covers the page's toast.
  - **Details**: recorded, length (the file's own, or where Stop & save ended it), the finish and
    lead changes, seed, file, format and version.
  - **Delete** (asks first; the video, its ticks and links go, the file in Downloads stays) and
    **Open in studio**.
- **Open in studio** goes to `/app?video=<id>`: the studio loads that config through
  `savedConfig` without balancing it again (so the speeds are the recorded ones), clears the
  address, and says "Loaded “…” from Videos". A config recorded before the looks existed has no
  `look.skin` and opens as it was made: the cards look, no last line on the winner card,
  no loop ([look and layout](./look-and-layout.md#6-the-end-a-loop)). One whose last line is
  still the earlier default, "Follow for more!", opens with today's ("Did you call it? Comment
  below!"); a line the creator wrote stays. One saved before configs kept a question keeps
  the one its seed picked then, on the first frame and in **Copy what it is about**
  ([sound and narration](./sound-and-narration.md) §3). One recorded on a plan the account no longer has
  opens all the same; Record says what the plan lacks.
- **A superadmin's texts for posting**, in the drawer's last section and behind **Paste texts**
  (other accounts see none of it, nor a superadmin previewing a plan
  ([accounts-and-billing](./accounts-and-billing.md#previewing-a-plan)), and the route is under `/api/admin`):
  - **Copy what it is about** puts what the video is on the clipboard, the same text the sheet
    after a take shows a superadmin (`postPrompt` in [library.ts](../src/library.ts)): the balls,
    the winner and margin, the look, the question on the first frame, the file and the library
    id. It is built from the video and its config (`GET /api/videos/:id`), not stored.
  - That text goes to the `/bouncereel-post` skill (`.claude/skills/`), which answers with one
    JSON block: `video` (the library id), `file`, and `youtube` (`title`, `description`, `tags`,
    `pinnedComment`), `tiktok` and `instagram` (`caption`, `pinnedComment`); and under it the
    path of the video's thumbnail, which it saves beside the clip it finds by the file name (in
    Downloads, Desktop, Movies or Documents): the first frame as `<name>-thumbnail.jpg`, under
    YouTube's 2 MB, to upload where a platform asks for a cover file.
  - The section shows the video's texts platform by platform, each field with Copy, each
    platform in its own colours so the three read apart at a glance (YouTube a red tint, TikTok
    black with its cyan and pink, Instagram its gradient; `.text-group.youtube` and the rest in
    [console.css](../src/console.css)), and under each platform what is the same for every video (the first frame as cover and thumbnail, not
    made for kids, no altered content, Entertainment, the video's own sound), so the skill leaves
    it out. Without texts it gives the three steps. Pasting the answer in its box saves it for
    that video, replacing any before; an answer naming another video is refused.
  - **Paste texts** opens the drawer on a paste alone: the video is the one the answer names, by
    library id, else by file name (the newest with it), and must be in the library.
  - **Copy N without texts** does it for several at once: what the twenty newest videos with no texts
    and not yet posted everywhere are about (one posted by hand on all three needs none), each as
    its drawer's Copy gives it, a line `---` between them; hidden when there are none. The skill
    answers with a list of texts and a thumbnail for each; pasted anywhere (Paste texts, or any
    drawer's box), the list saves each with the video it names, says which it could not and why,
    and the ones saved drop out of the next copy. Twenty at a time: the skill writes each with care,
    a different angle from the one before, and looks at each thumbnail, and more would make its
    answer too long to paste in one go.
  - **Publish to YouTube Shorts** and **Publish to Instagram Reels**, under that platform's texts of
    a video not posted there yet (section 7): where its file stands ("Its file is on the server until
    13 Dec 2026.", or that it is not and Publish asks for it), the button, each step in its place
    while it goes up (the same as the row's button, which it is kept in step with), then how it
    ended with the way to the post; its tick and link in **Where it went up** follow at once. A
    refusal is said there in red, in the platform's words, and the button stays for another try.
  - The paste is read in the page (the first fenced block, or without a fence the first brace, or
    bracket for a list, to the last, so the thumbnails' paths after it are left out; the fields and each platform's limits
    checked by [shared/texts.ts](../shared/texts.ts), which the Worker runs again before storing),
    then sent with `PUT /api/admin/videos/:id/texts`; what is wrong is said under the box.

## 7. Publishing to Instagram, YouTube and TikTok

A superadmin's video goes up as a Reel on BounceReel's Instagram account (bounce.reel), as a Short
on its YouTube channel (@bounce_reel) and on its TikTok from the Videos page, with its pasted texts,
without opening any of them: **Publish** under each tick of its row, **Publish all** under All, or the
button under that platform's texts in its drawer. YouTube and Instagram go after one question
("Publish … to YouTube Shorts and Instagram Reels now?"); TikTok opens its posting window, where the
creator makes the choices TikTok's guidelines leave to them (below). The file goes first when it is
not on the server.

**The file.** The studio sends each take of a superadmin's to the server as soon as the library has
it (section 4); [src/clip.ts](../src/clip.ts) sends it in parts the server sizes (`CLIP_PART_BYTES`,
32 MiB: a request body may carry 100 MB on the Workers free plan and a 90 s take is over 200 MB),
one after another, each tried again on a dropped connection or a server error. Each part streams
into an R2 multipart upload ([worker/files.ts](../worker/files.ts)); the end of it checks the bytes
(an MP4's `ftyp`) and Instagram's 300 MB, and keeps the file under `clips/<account id>/<video id>.mp4`
until the video is posted everywhere, `clip_at` and `clip_bytes` on its row. **Posted on Instagram,
YouTube and TikTok** (by Publish or ticked by hand, `postedEverywhere`), it has nowhere left to go
and leaves at once ([routes/videos.ts](../worker/routes/videos.ts) `releaseIfPublished`, after the
third post is stored: each platform's post is stored only once it no longer needs the file); its
first frame stays fifteen minutes more when YouTube was the last, for the thumbnail, which deletes
it once set. A take never posted everywhere goes after the days the admin area's Publishing page
sets, a safety (`clip_days` in `site_settings`, `CLIP_DAYS_DEFAULT` = 30 until set, read per request
by `selectClipDays`); that page also deletes one at once (Delete). Then the page draws the file's
first frame (a video element never shown, at 1080×1920, a JPEG of about 0.2 MB: the title frame the
bouncereel-post skill saves too) and sends it beside it, `clips/<account id>/<video id>.jpg`, for
YouTube's thumbnail: the Worker cannot cut a frame from a file. One that does not go up leaves the
clip as it is, and YouTube's thumbnail to be set by hand. Nothing runs on a schedule, so a
file's days end when it is read: the drawer and Publish treat an older one as gone, and each
finished upload deletes the account's files older than the days from the bucket ([worker/files.ts](../worker/files.ts)
`sweepClips`), as Clean up now on the admin area's Publishing page does for every account at once. A
sweep then forgets, on the rows, every file it no longer finds (`forgetMissingClips`), so days
raised later never show a deleted file as on the server; days raised before a sweep find the file
still there. The same page plans which of these goes out when, from a schedule of clips a day
([accounts-and-billing §9](./accounts-and-billing.md#the-publishing-page)), and, switched on,
posts each at its turn by itself (Automatic publishing, below); Publish here goes on working beside
it, for a clip now. Deleting a video
deletes its file; deleting the account, all of them. The bucket is private: a file leaves to be
published, sent by the Worker to YouTube and TikTok, fetched by Instagram through a sealed link
that lasts an hour (below), and back down to its own superadmin.

**Back down** (`GET …/clip/file`, [worker/files.ts](../worker/files.ts) `downloadClip`;
[src/clip.ts](../src/clip.ts) `downloadClip`, `downloadClips`): a take no longer in Downloads is
saved again from the server, under the name Record gave it, while its days last. One at a time from
the drawer's Details (Download beside the file's name) and from each row of the Publishing page's
list (its download mark beside Delete); several from **Download** at the top of the Videos page and
over the Publishing page's list, which asks which (`pickMany` in [src/ui/ask.ts](../src/ui/ask.ts):
every recording on the server with its first frame, day, size and where it is posted, none checked
at first, Select all) and saves them one after another, 0.9 s apart (Chrome asks once whether the
site may save several files). The page looks first (HEAD), so a file gone past its days is said in
words and the row brought in line, not left as an empty entry in the browser's downloads. The
browser saves the file as it comes: it never passes through the page's memory.

**Out of the Worker, no request may carry more than 100 MB either**: Cloudflare turns it down with
413 (a whole 150 MB take sent to YouTube or Instagram did), and a take is 70 to 200 MB. So each
platform gets the file its own way: YouTube in pieces of 64 MiB, TikTok in chunks of 40 MB, and
Instagram, whose upload host keeps no part of a file sent in pieces, by fetching it itself.

**Where a publish stands** lives in the page (`publishing` and `outcomes` in
[dashboard.ts](../src/dashboard.ts)), by video and platform: the row's button and the drawer's line
are drawn from it, so they say the same and a redraw of either keeps it. Publish all's two endings,
a few seconds apart, share one toast.

**The Reel** ([worker/instagram.ts](../worker/instagram.ts), Meta's Graph API `v27.0`):

1. `POST …/instagram`: a container (`media_type` REELS, the caption, shared to the profile's grid
   too, the first frame as the cover) with `video_url`, a link Instagram fetches the file from:
   `/api/clip-links/<sealed>.mp4`, on the router's public list because Meta's servers come with no
   session. Its name is the account and the video sealed with the Instagram token (AES-GCM, as
   TikTok's grant is) and an expiry an hour on, so it can be neither guessed nor altered nor used
   later; the Worker streams the file (or the range asked for) from the bucket. Meta's fetcher
   (`facebookexternalhit`) takes it whole within a minute or two. On localhost there is no link
   Meta can reach, so a Reel cannot be tried there. A container never published expires within a
   day, unseen.
2. The page asks `…/instagram/check` every 4 s while Instagram prepares it (usually under a
   minute; ten at most, then it says so and Publish starts again).
3. Once it is ready, the same check publishes it (`media_publish`), stores the post with the link
   Instagram gives it (`permalink`, read by [shared/links.ts](../shared/links.ts) like a pasted
   one), and comments the video's pinned comment under it from the account. Instagram lets no app
   pin a comment: it waits for a tap in the app, and the drawer says so.

**The Short** ([worker/youtube.ts](../worker/youtube.ts), the YouTube Data API): one request. A
token for the hour from the channel's refresh token, a resumable upload started with the title,
description and tags, Entertainment, not made for kids, no altered content (a vertical video under
three minutes is a Short by itself), then the file in pieces of 64 MiB, each read from the bucket
as a range and streamed on: YouTube answers each but the last with 308 and how far it has the file,
and the next piece starts there. The last answers with the video, which YouTube prepares on its
own. The post is stored as `youtube.com/shorts/<id>`
and the pinned comment commented under it (YouTube lets no app pin one either). Then the
thumbnail: YouTube applies one only once it has processed the video, so the page asks
`…/youtube/thumbnail` every 5 s ("Thumbnail…" in the button), which reads the video's
`processingDetails` and, once they say `succeeded`, sets the first frame (`thumbnails.set`); ten
minutes at most. The Short is up either way, and the note says whether the thumbnail is set or to set
it in YouTube Studio. The channel needs custom thumbnails allowed (a verified account), as it does by
hand. A token for the hour is kept between those questions. A Short goes up **public**: Google's
quota and compliance guide (read December 2026) says uploads from a project that was never audited
are not held private, so nothing waits on the audit form; should YouTube put one up otherwise, the
note says so and to make it public in YouTube Studio. The quota, per project and day: **100
uploads**, a bucket of their own, and 10,000 units for the rest (a comment or a thumbnail 50, a
look at its processing 1); `youtube_quota` past it. The audit ("YouTube API Services Audit and Quota
Extension" form) is only for more.

**Never twice.** Publish refuses a video already marked posted there, by hand or by an earlier
Publish (`already_posted`: untick it first), and an Instagram check that finds the post stored
answers it again instead of publishing. Instagram allows an account 100 published posts a day.

**The TikTok post** ([worker/tiktok.ts](../worker/tiktok.ts), the Content Posting API; the window
[src/tiktok.ts](../src/tiktok.ts)). TikTok approves a Direct Post integration only with a posting
window as its content sharing guidelines describe, so the window is theirs, part by part: the
connected account asked afresh as it opens (its picture and name, `user.info.basic`; what it may post
now, `creator_info`, which also says when it may post no more today); a preview (the first frame) and
the length against the longest it may post; the caption, editable, the video's TikTok caption to start
from; who can see it, from the account's own options, nothing chosen until the creator chooses;
Comment, Duet and Stitch, all off, greyed where the account has them off; the disclosure of commercial
content, off, and when on Your brand ("labeled as ‘Promotional content’"), Branded content ("‘Paid
partnership’", and never private: Only me goes off with it); over the buttons "By posting, you agree to
TikTok's Music Usage Confirmation" (and Branded Content Policy with branded content), both linked.
Nothing goes to TikTok before **Post** or **Send to drafts**. Post sends the file in TikTok's chunks (a
file of 64 MB or less whole, a larger one in 40 MB chunks, the last taking the rest, each read from
the bucket as a range and streamed on) with the choices, cover the first frame; the page asks `…/tiktok/check` every 5 s, and once
TikTok has published it the post is stored and the window says it may take a few minutes to show. A
public post's id, and so its link, comes only once TikTok's moderation passes it (usually within a
minute): the window says so, keeps asking a few minutes more and fills the link in; a post for any
other audience never gets one, and is promised none. **Send to drafts** sends the file to the account's TikTok inbox instead (`video.upload`), to finish
and post in the app; it is not a post until then, so nothing is ticked. The account is connected once
from the window (**Connect TikTok**: TikTok's consent page, back to `/app/videos?tiktok=…`, which the
page says in words) and can be disconnected there.

**TikTok's grant** changes as it is used: an access token lasts two hours, and refreshing it returns
a new refresh token (180 days) in place of the old, which stops working at once. So it is kept in D1,
`channel_tokens` ([0019](../migrations/0019_channel_tokens.sql), one row per platform), sealed with
AES-GCM under a key drawn from `TIKTOK_CLIENT_SECRET` ([worker/auth/crypto.ts](../worker/auth/crypto.ts)
`seal`), and written back on every refresh; the database alone does not give it away, and a client
secret replaced reads as not connected. A connection unused for 180 days, or revoked at TikTok, asks to
be connected again (`tiktok_grant`).

**The TikTok side**, set up December 2026 at developers.tiktok.com: an organization *BounceReel* and
its app *BounceReel* (type Other), Web, its terms, privacy and site at bouncereel.com, the domain
verified by a DNS TXT record; Login Kit with the redirect `https://bouncereel.com/api/admin/tiktok/callback`
(TikTok takes only https, so connecting works on the live site alone, not locally); the Content
Posting API with Direct Post on; the scopes `user.info.basic`, `video.publish` and `video.upload` (the
last comes with the product and cannot be removed, so the window offers drafts too). Until TikTok
approves the app, its **sandbox**'s credentials are the secrets and its target users the only accounts
that can connect, and every post is private and only to a private account
(`unaudited_client_can_only_post_to_private_accounts`, said in words). The review wants the window above
shown end to end in a demo video on bouncereel.com; once approved, the live app's credentials replace
the sandbox's (secrets, no deploy) and TikTok is connected again.

**The Meta side**, set up once (December 2026): a Meta app *BounceReel*, its use case "Manage
messaging & content on Instagram" with **API setup with Unified login** (Meta no longer offers the
older Instagram login to new apps), owned by a business portfolio *BounceReel* (free; verification
is not needed to publish to one's own account) that holds bounce.reel. The app stays unpublished,
in development: bounce.reel has the Instagram Tester role, which is enough for its own posts. Its
configuration's default token is a system user's that never expires, so the Worker keeps one
secret, `INSTAGRAM_TOKEN`, and nothing to refresh; `INSTAGRAM_ACCOUNT_ID` in
[wrangler.jsonc](../wrangler.jsonc) is bounce.reel's id there. Locally both come from `.env` and
wrangler.jsonc; without the token Publish answers `instagram_off`
([build-and-deploy](./build-and-deploy.md#3-settings-headers-and-indexing)). The token travels in
a header, never in an address or a log.

**The Google side**, set up once (December 2026): a Google Cloud project of its own, *BounceReel
Publishing*, apart from Google sign-in's (adding YouTube's scopes to that one would have Google
review the sign-in the customers use), with the YouTube Data API v3 on; its Google Auth Platform
External and **In production**, unverified (only the owner ever grants it, past Google's "not
verified" screen once; in Testing a refresh token would die in a week), with the scopes
`youtube.upload` and `youtube.force-ssl` (the comment); a Web client whose only redirect is
`https://developers.google.com/oauthplayground`. The channel granted it once in Google's OAuth
Playground (its own credentials ticked, both scopes, the channel's Google account), and the refresh
token from there is the secret `YOUTUBE_REFRESH_TOKEN`, with `YOUTUBE_CLIENT_SECRET`;
`YOUTUBE_CLIENT_ID` is in wrangler.jsonc. Google keeps a refresh token until it is revoked, the
client's secret changes, or it goes six months unused; `youtube_grant` says to get a new one the
same way.

### Automatic publishing

**Switched on on the admin area's Publishing page, each turn of its schedule posts the next
recording by itself**: to Instagram and YouTube where it is not posted yet, and to TikTok where its
post was confirmed ahead ([worker/publisher.ts](../worker/publisher.ts)). It publishes the recordings
of the superadmin who switched it on. Nothing else changes: the files, the texts, the posts and their
links are the ones Publish uses, and a post it makes is stored like Publish's.

**The site has no cron** (the account's five cron triggers are all Hoops'), so a **Durable Object**
wakes it: one object for the whole site (`PUBLISHER`, class `Publisher`, SQLite-backed, the only kind
the free plan offers), whose alarm is always set to the next thing it owes, a turn or the next step of
a publish under way, and cleared when it owes nothing. An alarm takes no cron trigger. On the free
plan an object has 100,000 requests a day (an alarm is one; the publisher uses a few dozen), an alarm
up to fifteen minutes, and the 50 requests out a Worker may make per wake.

**At a turn** (shared/schedule.ts, the minutes the page shows): the first recording waiting
(`waitingClips`: on the server within its days, with its texts, not skipped (`auto_off`), not set aside by a
failure, with somewhere left to go, in the order the owner set on the Publishing page (`queue_rank`;
oldest take first until he moves one, and a new take at the end), and not already under way) starts on every
platform it goes to (`goesTo`), a `publish_jobs` row each. A turn with none is noted `empty`. Each
turn is dealt with once (`publisher_last_turn` in `site_settings`); one the publisher wakes more than
half an hour late for is noted `missed`, not posted, so a long sleep never posts a burst. Switched
on, it owes the turns from then on, never the ones already past that day.

**A publish in steps**, one step a wake (the next due a second later), each kept on its row:

| Platform | Steps |
| --- | --- |
| Instagram | `start`: the container, with the clip's sealed link (Publish's own way); `check` every 20 s until Instagram has prepared it, then publish, store the post, comment the pinned comment. Fifteen minutes at most |
| YouTube | `start`: the upload (Publish's own `publishShort`), the post stored, the pinned comment; `thumbnail` every minute until YouTube has processed it, then the first frame. A thumbnail not set is a note, never a failure: the Short is up |
| TikTok | `start`: what the account may post asked afresh (TikTok's guidelines: the audience chosen still offered, the length allowed), then the post with the creator's choices; `check` every 15 s until TikTok has published it, and the post stored (its link once TikTok's moderation gives it, else pasted later) |

**A failure** in words (a platform's refusal, a file no longer there, texts missing, TikTok not
connected) ends that publish: the row says why, the recording is **set aside** (`auto_failed_at`), so
the next turn takes the next one, and **Not published** goes to the superadmins if they turned it on
(the Emails page). **Try again** on the Publishing page puts it back. A post stored frees the file once
the video is on all three (`releaseIfPublished`, as for Publish). A step that throws is caught, so the
alarm chain never breaks; a whole wake that fails tries again in five minutes.

**TikTok, confirmed ahead: off until TikTok approves the app.** `TIKTOK_AUTO` in
[shared/schedule.ts](../shared/schedule.ts) is false: no turn goes to TikTok (`goesTo` leaves it
out), whatever a clip scheduled or every clip set, and the posting window hides Schedule for its
turn and Every clip like this; TikTok is posted by hand from the window, and a recording on
Instagram and YouTube waits on the server for it. The owner wants TikTok, once approved, under
automatic publishing's one switch with the others rather than a TikTok setting apart; what follows
is the plumbing that stays for it. TikTok's content sharing guidelines want the creator to choose the
audience (no default), the interactions and the disclosure, and to consent before the file is sent,
which rules out a post nobody confirmed. So its posting window has **Schedule for its turn** beside
Post: the same choices, the same declaration, kept on the video (`tiktok_choices`) instead of sent,
and posted at its turn; nothing goes to TikTok until then. Opened again, the window says it is
scheduled and for whom, with **Remove it**; choosing again and scheduling replaces it.
**Every clip like this**, beside it, keeps the choices for every recording from then on (`tiktok_every`
in `site_settings`, all but the caption, which is each video's own TikTok caption), after a question
that says what they are and carries TikTok's declaration; the owner chose it so no clip needs its own
confirmation, knowing TikTok's guidelines ask for each post's own and its review may not accept it.
A clip's own Schedule still wins for that clip. A
recording on Instagram and YouTube whose TikTok is neither scheduled nor covered waits on the server
for TikTok by hand. Until TikTok approves the app, its posts can only be private.

**Publish the next one now** starts the next recording waiting at once, out of turn, by the same
steps, whether automatic publishing is on or not: the way to see it work without waiting for a turn.

**Production alone sends** (`isProduction` in [worker/site.ts](../worker/site.ts), from
`APP_ENVIRONMENT`: `production` in wrangler.jsonc, `development` in `.env` locally, or `test`).
Anywhere but production, locally above all (beside Instagram, YouTube and Resend keys that are
real), a step sends nothing: with the file on the server, it marks the platform posted without a
link, so the plan moves on as it would, and ends done with "Not production: nothing was sent"; a
failure sends no mail. The Publishing page says Development (or Test) environment over its glance
while it is one (`environment` in the page's answer). Posting by hand from the Videos page is not a
turn and is unaffected.

## 8. Adding statistics later

Nothing fetches numbers yet: links only. The schema leaves room without a change to what
exists. Statistics hang off `posts.id` in a table of their own, a row each time numbers are
taken, so history is kept and not just the latest value:

```sql
CREATE TABLE post_stats (
  post_id  INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  taken_at TEXT    NOT NULL,
  source   TEXT    NOT NULL CHECK (source IN ('api', 'manual', 'browser')),
  views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, saves INTEGER,
  PRIMARY KEY (post_id, taken_at)
);
```

`source` says where the numbers came from: typed in on the Videos page, a button that reads
them in the browser, or an API. For the list, copy the latest numbers onto `posts` as well,
so the page does not read the whole history on every load (D1's 5 M rows read a day). For
an API on a schedule, note that the account's five cron triggers are all Hoops'
([limits](./build-and-deploy.md#limits)).

## 9. Another game

`videos.game` names the game. Arena Clash shows the way: its config is in `config`, the race's
`a_*`/`b_*`/`winner`/`margin`/`lead_changes` stay NULL, and what it came to is one JSON column of
its own (`battle`, 0011); `NewVideo` has a variant per game (`race` or `battle`), `toSummary` in
[worker/videos.ts](../worker/videos.ts) returns `race` for `ball-race` and `battle` for
`arena-clash`, null otherwise, and `checkPlan` asks `gameAllowed`. Goal Rush, the third, did the
same: its variant (`match`), its column (`match_result`, 0012), its line in `parseNewVideo`, and on
the Videos page its line ("Goal Rush, clubs", "Real Madrid wins 3–2"), the winner's kit as the
thumbnail and its totals under its name (`renderRush`: home and away wins, matches won by one goal,
who has won, and every club and player as a leaderboard). A fourth game adds its own the same way.

## Changelog

- 2026-10-19 - page created: the library in D1, saving after Record with a retry queue,
  links for YouTube, TikTok and Instagram, the Videos page, loading a video back.
- 2026-10-19 - an older video opens in the cards look it was recorded with (`savedConfig`).
- 2026-10-20 - each account its own library: `user_id` on videos and posts, every query scoped (another account's video is a 404), one post per account, the plan checked on save (`not_in_plan`, `library_full`), the retry queue per account, the Videos page at `/app/videos`.
- 2026-10-21 - the daily allowance on save (`day_used`; deleting a video does not give the day back) and on the Videos page; the look and powers checked on save too.
- 2026-10-21 - a video saved with a voice the studio no longer has (ElevenLabs, OpenAI, the browser's) opens with Kokoro's default voice, or as Music only.
- 2026-10-21 - a save no longer counts the day (`day_used` is gone from `POST /api/videos`): Record takes the day's video as it starts.
- 2026-10-23 - the library's answer after a recording is said in the sheet after the take (in sentences), not in a toast.
- 2026-10-23 - a video whose last line is still the earlier default opens with today's comment line.
- 2026-10-24 - Copy about on each row: what the video is, as text, for writing its posts.
- 2026-10-24 - a superadmin's texts for posting: Copy about only for a superadmin, `texts` on `videos` (0007), `PUT /api/admin/videos/:id/texts`, the texts drawer and Paste texts on the Videos page.
- 2026-10-24 - the Videos page redone as a console page (the account page's top bar and look): totals with a bar per platform, a row per video with a thumbnail in its balls' colours and a tick per platform, links, details and delete in a drawer; a post without a link (`url` NULL, 0008_posts_without_link.sql), `colors` in the list.
- 2026-10-25 - Balls raced under the totals: how many videos each sequence was in.
- 2026-10-25 - the skill also saves the video's thumbnail (its first frame, `<name>-thumbnail.jpg`) beside the clip and prints its path under the JSON; a paste reads the JSON from the first brace to the last when the fence was not copied.
- 2026-10-26 - a video saved before configs kept a question opens with, and is described with, the question its seed picked then.
- 2026-10-26 - Who won beside Balls raced: how many races the top and the bottom ball won, and how many each sequence won, from the `winner` the list already carries.
- 2026-10-30 - the follow button (`look.follow`) checked on save; the text a superadmin copies for posts says when a video asks viewers to follow.
- 2026-11-02 - All on each row of the Videos page: ticks YouTube, TikTok and Instagram at once.
- 2026-11-07 - a meter's row stays on one line (the name cut with an ellipsis when it must), and the golden ratio is named "Golden ratio" without its ×1.618.
- 2026-11-11 - Arena Clash in the library: `game` `arena-clash`, its `battle` column (0011), `BattleSummary` in the list, the game checked against the plan on save, the Videos page's line, winner and flag thumbnail, its text for posts.
- 2026-11-12 - the game's icon on each thumbnail (public/games/); Flag Battle is called Arena Clash (`arena-clash`).
- 2026-11-12 - each game's statistics under its name and icon; Arena Clash's: how many battles had how many flags, and every flag played, in how many battles and how many it won.
- 2026-11-12 - an Arena Clash thumbnail shows its game's icon whole, over its corner like a race's: the thumbnail is `.thumb.clash`, since the studio card's `.battle` (overflow: hidden) clipped it.
- 2026-11-14 - each platform's texts in the drawer in its own colours: YouTube a red tint, TikTok black with cyan and pink, Instagram its gradient.
- 2026-11-23 - Goal Rush in the library: `game` `goal-rush`, its `match_result` column (0012), `MatchSummary` in the list, checked on save; the Videos page's line, winner, kit thumbnail and totals; its text for posts (`BounceReel goal rush:`).
- 2026-12-05 - a superadmin previewing a plan sees the Videos page as an account on it: its limits, no texts for posting.
- 2026-12-06 - the Videos page in the redesign's design system with the rest of the console (docs/accounts-and-billing.md §9): ink and paper, BounceReel Sans, the thumbnails on black; its parts and what they do are unchanged.
- 2026-12-06 - Arena Clash's and Goal Rush's statistics redone for a hundred flags or sides: the game's numbers beside its name, who has won as yellow chips, every one that has played as a sortable leaderboard (Played, Won, Win rate) with a search and the first ten before Show all; a long name ends in an ellipsis inside its column instead of running out of it.
- 2026-12-06 - Ball Race's statistics in the same layout as the other two: its numbers beside its name, who has won, and every sequence as a leaderboard, each on a ball wearing its mark, the ones not raced yet at its end.
- 2026-12-06 - publishing to Instagram (section 7): a superadmin's take goes to the server after the take (`clip_at`, `clip_bytes`, 0018) for a week; Publish to Instagram in the drawer puts it up as a Reel with its caption and comments its pinned comment.
- 2026-12-06 - publishing to YouTube (`POST /api/admin/videos/:id/youtube`, its own Google Cloud project and refresh token); Publish under each tick of a superadmin's row and Publish all under All, on phones too; the file's state in the list (`clip` on every video); section 7 is Publishing to Instagram and YouTube.
- 2026-12-06 - each game's statistics fold away and back from its name, remembered in the browser.
- 2026-12-06 - YouTube's thumbnail: the page draws the file's first frame and sends it beside the clip (`PUT …/clip/cover`); once YouTube has processed the Short, `…/youtube/thumbnail` sets it.
- 2026-12-06 - a superadmin's row says until when its file is on the server, the hour on its last day.
- 2026-12-06 - YouTube: a Short goes up public with no audit (Google's quota guide), 100 uploads a day in their own bucket; the notes that said private until the audit, and five a day, corrected.
- 2026-12-07 - publishing to TikTok: the posting window TikTok's guidelines require (Post, Send to drafts), connecting the account with Login Kit, its rotating grant sealed in `channel_tokens` (0019), `…/tiktok`, `…/tiktok/check`, `…/clip/cover`; Publish under TikTok and in Publish all opens it; section 7 is Publishing to Instagram, YouTube and TikTok.
- 2026-12-07 - a take over 100 MB went to neither YouTube nor Instagram (Cloudflare's 413 on a request out of the Worker): YouTube gets it in pieces of 64 MiB, Instagram fetches it through a sealed link that lasts an hour (`/api/clip-links/…`, public), TikTok's chunks are 40 MB.
- 2026-12-07 - several videos' texts at once: Copy N without texts (the twenty newest with none, not posted everywhere) for /bouncereel-post, which answers with a list; Paste texts saves each with its video.
- 2026-12-07 - every question on the Videos page (delete, untick, publish, a file of another name, disconnect TikTok) is the site's own dialog (src/ui/ask.ts), not the browser's.
- 2026-12-08 - how long a recording stays on the server is a setting (`clip_days` in `site_settings`, migration 0020; 14 until set, 1 to 30) on the admin area's Publishing page, in place of the constant 7: the Videos page, Publish and the sweep read it per request.
- 2026-12-08 - a sweep forgets the files it deleted on their rows, and the admin area's Publishing page sweeps every account's now with Refresh.
- 2026-12-08 - the admin area's Publishing page plans which recording on the server goes out when (Instagram and YouTube; TikTok stays here, by hand).
- 2026-12-08 - a recording leaves the server once it is posted on all three platforms (the page forgets it too); the days, 30 by default, only keep a take never posted everywhere; Delete on the Publishing page.
- 2026-12-08 - automatic publishing (section 7): a Durable Object's alarm posts the next recording at each turn of the Publishing page's schedule, to Instagram and YouTube, and to TikTok when confirmed ahead in its posting window (Schedule for its turn); its steps and history in `publish_jobs`, a failure sets the recording aside (migration 0021).
- 2026-12-08 - TikTok for every clip: Every clip like this in the posting window keeps its choices for every recording's turn, each with its own caption; the Publishing page stops it.
- 2026-12-08 - the video drawer is also hosted on the admin area's Publishing page (section 6), the same script and dialogs.
- 2026-12-08 - the TikTok posting window also opens with no video, from the Publishing page's TikTok switch, to set every clip's choices there.
- 2026-12-08 - TikTok is out of automatic publishing until TikTok approves the app (`TIKTOK_AUTO` false): no turn goes there, and the posting window hides Schedule for its turn and Every clip like this.
- 2026-12-08 - automatic publishing sends for real in production alone (`APP_ENVIRONMENT`); elsewhere a turn marks its clip posted, without a link, and sends nothing.
- 2026-12-12 - a recording's file back down from the server (`GET …/clip/file`): Download in the drawer's Details and on each row of the Publishing page, and Download over each page's list, which asks which recordings to save (`pickMany`).
- 2026-12-13 - the Videos page's rows made over, at the owner's asking: one line of columns under a head naming the platforms, each platform a tile (green and ticked when posted, with the way to the post; dashed when not), what stands between a video and its posts as words with marks (texts, the file's days left with a bar, the warning's colour on its last day, no file), a superadmin's Publish in one outline with its tick and Publish all beside All, the head with the platforms' marks staying under the top bar and each tile carrying its mark, a page up to 1,440 px wide, a larger thumbnail with a superadmin's real crests and photos for Goal Rush, and Open in studio as its mark.
- 2026-12-13 - the Videos page on a phone: 44 px controls throughout (the title, the tiles, the tick and Publish, the sorting heads, the folds), the top bar scrolling away with its pages in a row of four, Record a video the widest of the head's buttons, the list before the statistics, which start folded on a phone, and a platform's Publish under its tick to 400 px.
- 2026-12-13 - the order automatic publishing takes the recordings in, set by hand: `queue_rank` on `videos` (migrations/0027), the places the owner drags on the Publishing page first, then oldest take first; `PUT /api/admin/publishing/order`.
- 2026-12-13 - Mega Merge in the library: `game` `mega-merge`, its `merge_result` column (0030), `MergeSummary` in the list, checked on save (a superadmin's alone while the game is a draft); the Videos page's line ("Mega Merge, animals"), its end ("Blue Whale in 204 drops"), the final form on its thumbnail; its text for posts (`BounceReel mega merge:`).
