# Recording and export

How a recording is made and where it ends, the file it produces, what
YouTube Shorts, TikTok and Reels want, and the ffmpeg line for anything else.

| I need to change... | Touch |
| --- | --- |
| the file type order, bitrates | [src/record/recorder.ts](../src/record/recorder.ts) `TYPES`, `Recorder` |
| what Record puts in the sound (narrator and music, music only, silent) | the Sound field in [app.html](../app.html), `buildSoundBlock` and `narrating` in [src/app.ts](../src/app.ts), `sound.track` in [src/config.ts](../src/config.ts) |
| when a recording starts and stops, the file name, the bar and the sheet | [src/app.ts](../src/app.ts) `record`, `soundFlowing`, `startTake`, `finishRecording`, `showFinished`, the `winner` and `done` phases; [src/audio/engine.ts](../src/audio/engine.ts) `flowing` |
| the time around the race | [src/pacing.ts](../src/pacing.ts) |
| what goes into the audio | [docs/sound-and-narration.md](./sound-and-narration.md) |
| what is saved to the library after a recording | [docs/video-library.md](./video-library.md#4-what-record-saves) |
| a superadmin's take sent to the server for Instagram | [docs/video-library.md](./video-library.md#7-publishing-to-instagram-youtube-and-tiktok) |
| a superadmin's Batch: many takes in a line, recorded one after another | [src/batch.ts](../src/batch.ts), [src/batch.css](../src/batch.css); in [src/app.ts](../src/app.ts) `batchHost`, `balanceFor`, `recordTake` and `batchTake` in `finishRecording` ([§1a](#1a-a-batch-many-takes-in-a-line)) |

## 1. Making a recording

**Play is the preview**, free and as often as anyone likes; the race it shows is the race
Record makes, since the same seed plays the same race. **Record** does, in order: check that the
plan allows this video (its length, look, sound and powers) and that its day has a video left,
Record being off otherwise, and ask first when it is the day's last
([accounts-and-billing](./accounts-and-billing.md#6-plans-and-features)); check that the browser
can record at all; unlock audio; restart the run and hold its first frame; generate the
narrator's two lines if they are not ready (status "Generating voice 1/2…"); for a file with
sound, wait until the audio clock moves (`AudioEngine.flowing`, at most 4 s, else it says the
sound did not start and stops there); have the server take one of today's videos
(`POST /api/account/day`; a no ends it here, with nothing recorded); then start a
`MediaRecorder` on `canvas.captureStream(60)` plus the audio engine's stream (none for a silent
video), and play. The panel is locked while it records; **Stop & save** ends it early and still
saves.

⚠️ **Why Record waits for the sound.** An `AudioContext` says "running" before its device does:
on a Mac whose sound output had been idle, `currentTime` stayed at 0 for 2.3 s (measured). A
recorder started then has no sound to pair the first frames with, and Chrome's MP4 writer drops
them, so the file began 1.7 s into the race and came out short, while the toast, timing the wall
clock, said 30.0 s. A warm device moves the clock within 12–66 ms, so the wait costs nothing then.

- **While it records**, a bar over the preview (`#rec-bar`, not in the file: the recorder takes
  the canvas alone) says "Recording, 17.6 s left" and, from the first frame, "Keep this tab in
  front, and do not connect or switch headphones: either spoils the take"; the timeline turns
  red. If the tab is hidden anyway, the bar says on return how long and that the file has a
  pause there; if the sound stalls (below), it says so as it happens, the seconds growing while
  it lasts: "The sound stopped for 1.9 s, 18 s in: from there on it plays ahead of the
  picture". Either way it offers Stop & save, and Record again (dropping this take) when the day
  still has a video for it; doing nothing keeps recording.
- **When it ends**, a sheet (`#finished`) opens once the file has downloaded and the library has
  answered: the file's name, length and size, a stalled sound if there was one (the bar's words,
  and to record it again), what the library did with it (added; refused, with
  the reason and a link to the plans when the plan stood in the way; or waiting to be sent), and
  Open Videos, Close and Roll the next one (the dice). It replaces the toasts. **A superadmin also
  sees what the video is as text, with Copy** (the balls and what each does, who won and by how
  much, the lead changes, the length, look and sound, the question on the first frame, whether it
  asks viewers to follow, the library id: `postPrompt` in [src/library.ts](../src/library.ts)), for the `/bouncereel-post` skill in
  `.claude/skills/`, whose answer is pasted on the Videos page
  ([video-library §6](./video-library.md#6-the-videos-page)).
- **While it records, the frame loop's clock may jump up to 0.5 s a frame** (0.1 otherwise): the
  encoder's first stalls (150–200 ms, measured) were time the race did not run, and the file came
  out 0.15 s long.

- The canvas is always 1080×1920; the page only shows it scaled down, so the recording is
  full size whatever the window.
- ⚠️ **Keep the tab visible.** A hidden tab stops `requestAnimationFrame`, and the video
  with it: the bar says so while it records, and what happened when the tab comes back.
- ⚠️ **Keep the sound output as it is.** The picture runs on the wall clock and the sound on
  the audio device's. AirPods connected mid-take stopped the audio clock for 1.9 s while the
  picture went on; the recorder closed the gap, so the file's sound came out 48.1 s against
  50.0 s of picture, the notes of those 1.9 s played all at once when it came back, and every
  sound after it 1.8 s early: the fanfare and the winner line before the ball reached the line.
  `watchSound` in [app.ts](../src/app.ts) compares the two clocks every frame of a take from
  `startTake` and calls 0.15 s behind a stall (the audio clock moves in steps of its device's
  buffer, tens of ms). An `AudioContext` suspended for 1.5 s mid-take makes the same file
  (sound 1.52 s short) and the same warning, which is how it was checked. A silent take is not
  watched: it has no sound to lose.
- **A take the browser writes nothing for** is caught while it runs, not after it. Now and then
  the browser records and writes nothing: a 40 s take came out 0 B, twice in a row after many
  good ones (Brave, December 2026). Chrome writes an MP4 in pieces, one per keyframe: the first
  after about 1.8 s, then one every 1.7 s at 60 fps; while the sound or the picture has stopped
  reaching its recorder it writes nothing at all, and one whose picture stopped mid-take never
  finishes stopping (all measured in a test page). So the recorder counts what it is given
  (`Recorder` in [recorder.ts](../src/record/recorder.ts)), and `watchRecorder` in
  [app.ts](../src/app.ts) calls a take in a tab in front dead after `STALL_MS` (6 s, three pieces)
  with nothing written, or when the recorder reports an error. Then, without asking:
  1. **On the spot**: the take is dropped (no file, no row in Videos), the sound gets a new tap
     to the recorder (`AudioEngine.renewStream`), and Record runs again, a new capture of the
     canvas and a new recorder: a new recorder in the same page writes again (tested). The bar
     says the take started again from the beginning. A sound clock that still does not move
     then is an `AudioContext` that lost its output (headphones connected or switched, which is
     what emptied two takes in a row: the takes after came out at the AirPods' 24 kHz): the page
     reloads at once, as below, since only a new one has it back.
  2. **A second dead take in a row**: the page reloads, which starts the browser's recording
     afresh, once the last take's upload is done (a reload would cut it), and says why on
     opening: Record makes the take again.
  3. **Dead again after that reload**: the browser itself is stuck, and the page says to quit it
     completely and open it again; it does not reload again.

  None of it costs a video of the day: the one the dead take took is owed to the next Record,
  which takes none (`owedTake`), kept through the reload and a quit browser for two hours
  (`bouncereel:owed-take:v1:<account>` in localStorage; the reload itself is remembered in
  sessionStorage, which a quit browser forgets). Whatever still comes out under 64 KB
  (`EMPTY_TAKE_BYTES`) is no take: it is not downloaded or saved, and is dealt with the same way;
  a Stop & save within the first 3 s, before the first piece is due, is only said so, the video
  still owed. Stopping waits 4 s at most (`STOP_WAIT_MS`), then keeps what was written. The whole
  path was tried in the preview with a recorder made to hand the page nothing: taken again on
  the spot, reloaded, told to quit, then a good take, two videos of the day taken for six starts.
- **On a plan with the watermark**, the frame Record captures carries it, as the preview
  does, and none of the preview's marks across the frame
  ([look and layout](./look-and-layout.md#10-the-power-tag-and-the-watermark)). The recorder
  takes the canvas from whatever it holds, so the marks go as Record is pressed: `record` sets
  `takePending` and draws a frame without them (`drawFrame`) before anything else, and from then
  until the take ends no frame has them.

## 1a. A batch: many takes in a line

**Batch**, beside Record, for a superadmin alone (`superadminView`), opens a board over the studio
([src/batch.ts](../src/batch.ts)); the studio itself is as it was, and is put back as it was when the
board closes.

- **The shelf** (left), a switch of the three games, each with its count in the line: Goal Rush's
  classic matches (the 201 of `CLASSICS`, searched as the pickers search), the dice (clubs or
  players, a pool) and a match of your own (folded); Arena Clash's dice (how many flags, a region)
  and a battle built from a flag picker (2 to 12 flags); the race's dice (rolled at the line's
  length, from the studio's settings as a race) and built-in matchups (`PRESETS`). **Picked, a clip
  joins the end of the line**, its row showing its place there; picked again, it leaves.
- **The line** (right) **is a storyboard**: each clip a slate, 9:16 and dark as its video is (the
  game's colour deepened), its sides glowing in their stage colours (crests one over the other, flags
  round a ring, balls), their names in the videos' lettering (Rubik), its take number as on a
  clapper, its length, the game, a crown on the winner picked. Under each, its name and picks and its
  tools: **Winner** (a battle's flags or a match's sides, or Random; a race's winner is balancing's),
  a match's **goal difference**, its **Length** (the line's, or its own). The slates of a row line up
  (one grid, its rows shared): a name on two lines lowers the tools beside it too. A slate is dragged to move
  it (or moved with its arrows on hover), taken out with its ×, and **opens its settings** (a click on
  it, or its sliders): a window over the board with the clip's poster on the left, following each
  change, and on the right its game's card as the studio has it (sides or flags, winner, goals, New
  match, Random sides, New battle, Random flags, New race, New matchup, a built-in matchup), its
  length, sound, look and follow button, and the studio's own settings tabs on the same config
  (`Panel`, [src/ui/panel.ts](../src/ui/panel.ts)). Save keeps them with the clip.
- **The foot**: the whole line as a timeline (a segment a clip, as wide as it is long, in its game's
  colour), the length of every clip without its own, **Also save each to Downloads** (off: each take
  is on the server and in Videos; Chrome asks once to allow many downloads when it is on), and
  **Record N clips** with how long the line takes (each clip's length and about 8 s).

**Recording the line**: the board moves to a column on the left, over the studio's panel, so the
take shows on the canvas: the take under way as a large slate (REC, its progress along its foot),
its seconds left large under it, the clips to come as small slates, the timeline with a playhead,
Stop after this clip. The screen is kept on (Wake Lock, asked again when the tab comes back).
The sound is unlocked in the click itself (a browser starts sound only in answer to one, and the
takes come after balancing). For each clip in order: its config (`configFor`: its own settings, or
from where it comes on the studio's sound, voice and look, with its winner, goals and length, a new
seed), balanced as the studio balances (`balanceFor`: a race at once, a battle or a match between
frames), then **the studio's own Record** (`recordTake`): the same narration, sound check, recorder
and recovery from a dead take. Its end (`finishRecording`, with `batchTake` set) skips the sheet,
downloads only when asked, saves to the library and sends the file to the server as Record's own
take does, and answers the board. A race the dice rolled that will not balance at its clip's length is rolled again there (up to
four times), said on its slate. A clip that will not balance or whose take fails is marked, with
why, and the line goes on; Record again records what is waiting or failed. **Stop after this clip**
ends the line there. Each ticket's place fills like a reel while it records; the foot says which
clip, how long is left and how many are saved, then how many are still going up to the server.

**The line is kept** per account in `localStorage` (`bouncereel:batch:v1:<id>`), so a reload (the
second dead take reloads the page) finds it, the take that was under way waiting again.

**A zip at the end was weighed and left**: the browser would hold every file until then (3 to 4 GB
for twenty), and a failure late in the line would lose them all; each take is on the server the
moment it ends. The takes go into the Publishing plan once their texts are pasted (Videos, Copy N
without texts, `/bouncereel-post`).

## 2. Where it ends

The race was balanced to `timing.video` minus the frame around it
([pacing](./matchups-and-balancing.md#2-the-video-length)), the winner card planned for its
hold or for the winner line. The card stays up its hold (`timing.hold`; 2.5 s with the follow
button; at least 1.5 s) and 0.3 s past the narrator's last word (`AFTER_OUTRO`), whichever is
later (an Arena Clash's line starts at the win, 1.2 s before its card: `lineLead`), and then `END_PAD` (0.5 s) more, and the file downloads. It never waits for the video's
length: once the race is called, a card held silent is where viewers scroll away. With
`look.loop` (the default) those last 0.5 s fade into the run's first frame and end on it,
so the file's last frame is its first and a platform's replay has no seam
([look and layout](./look-and-layout.md#6-the-end-a-loop)). A recording without a narrator
comes out within a few hundredths of a second of the requested length; one with a narrator
as far from it as the winner line from the time planned for it, within about half a second
with Heart, the default voice ([sound and narration](./sound-and-narration.md)).

## 3. The file

The first type the browser can encode wins (`TYPES` in [recorder.ts](../src/record/recorder.ts)):

1. MP4, H.264 High@4.2 (`avc1.64002A`) + AAC: what Chrome records. 4.2 is the level that
   covers 1080×1920 at 60 fps.
2. Other MP4 H.264 variants, then MP4 with Opus.
3. WebM VP9 / VP8 + Opus (Firefox).

16 Mbps of video and 192 kbps of audio are requested; Chrome's encoder spends less on flat
graphics (measured 5–14 Mbps). The frame rate is variable, averaging just under 60. The
toolbar shows which format this browser writes.

**Which browsers record well**, as the home page, its FAQ and the terms say:

| Browser | Writes | |
| --- | --- | --- |
| Chrome, Edge, Brave (a computer) | MP4, H.264 + AAC | what the platforms take as it is; Chrome and Edge tested, Brave (built on Chrome, its recorder the same) the owner's everyday browser |
| Firefox | WebM, VP9 + Opus | its `MediaRecorder` has no MP4 ([Mozilla bug 1631143](https://bugzilla.mozilla.org/show_bug.cgi?id=1631143)); TikTok and Instagram want it converted (§4) |
| Safari | not tested | |

⚠️ **The studio says so before a recording, not after**: when the first type it can encode
is not MP4, `#format-warning` appears under the toolbar ("This browser records WebM, not
MP4: TikTok and Instagram want it converted first…"), and when it can encode nothing, that
it cannot record at all, and Record does nothing. **In any browser but Chrome or one built on it
on a computer, Record asks first** (`#browser-confirm`, `confirmBrowser` in src/app.ts, decided
by `testedBrowser` in src/record/recorder.ts: MP4, and Chromium among
`navigator.userAgentData`'s brands, which Edge and Brave name and Firefox and Safari do not
have, and not a phone): "Recording works for sure in Chrome, Edge or Brave on a computer", then
why not here (WebM, or not tested), and that it uses one of today's videos where the plan counts
them; **Cancel** or **Record anyway**, asked once a visit and before the day's video is taken.

The file downloads as `<top>-vs-<bottom>-seed-<seed>.mp4`, for example
`fibonacci-ball-vs-slow-factorial-ball-seed-1.mp4`. Then the video goes into the library
(its config, the file name, the length, the prediction's winner and margin) and the toast
ends with "· added to Videos", or says why not; a recording ended with **Stop & save** is
saved too, marked as stopped early ([video library](./video-library.md#4-what-record-saves)).

### The sound

The Video section's **Sound** (`sound.track`) decides what goes into the file, and Play
follows it so the preview sounds like the file:

| Sound | In the file | The narrator |
| --- | --- | --- |
| **Narrator and music** | the narration over the notes, cracks and fanfare (one AAC track) | as picked under Voice; none if Voice is "No narration" |
| **Music only** | the notes, cracks and fanfare (one AAC track) | none, whatever Voice says |
| **Silent** | **no sound track at all**: an MP4 with the H.264 video alone | none |

**The sound is made and recorded at 48 kHz** (`SAMPLE_RATE` in
[engine.ts](../src/audio/engine.ts)), whatever the computer's output runs at; the browser
converts for the speakers. Left to the device it followed the output: AirPods with their
microphone in use (a call, Teams) run at 24 kHz, and every take recorded then came out at
24 kHz, everything over 12 kHz gone, the crowd, the whistle and the cracks dull.

Music only and silent are for a creator who adds a trending sound in TikTok, Instagram or
YouTube when posting. Without a narrator the winner card is not planned around a winner line
(`narrated` in [pacing.ts](../src/pacing.ts)), so the race gets that time.

**Why silent means no audio track rather than a silent one**, as ffprobe showed (Chrome 155):
both play and both are accepted as MP4, but the file without a track is one H.264 stream whose
format duration is the video's own (a 30 s silent recording: one stream, 29.89 s), while a
silent AAC track is a second stream that ends on its own clock (in a 6 s test, 0.024 s before
the video), the very mismatch section 5 warns about, for no sound at all. The silent track
costs nothing (about 2 kbps), so file size did not decide it. The recorder picks the same
types without their audio codec (`video/mp4;codecs=avc1.64002A`), and the library's format says
"MP4 · H.264".

## 4. For the platforms

YouTube Shorts, TikTok and Instagram Reels all take **MP4, H.264, AAC, 1080×1920**
directly; Chrome's file needs nothing done to it. Instagram may convert to 30 fps on
upload; that is expected.

If a browser wrote WebM, or a platform rejects the variable frame rate:

```sh
ffmpeg -i in.webm -vf "fps=60,format=yuv420p" -c:v libx264 -preset slow -crf 17 \
  -c:a aac -b:a 192k -ar 48000 -movflags +faststart out.mp4
```

`fps=60` makes the frame rate constant, `yuv420p` is what every phone plays,
`+faststart` lets a player start before the whole file has loaded.

⚠️ **Chrome lets a page download one file on its own.** The second recording in the same
visit asks first ("Download multiple files?" in the address bar); until it is allowed the
file does not land, although the video is already in the library. Allow it once and it
stays allowed for the site.

## 5. Checking a file

```sh
ffprobe -v error -show_entries format=duration -show_entries stream=codec_type,codec_name,duration,width,height,avg_frame_rate -of default=nw=1 video.mp4
ffmpeg -i video.mp4 -lavfi "showspectrumpic=s=1400x300:scale=log:stop=6000" spectrum.png
```

⚠️ The format's duration is its longest stream: read the video stream's own `duration`
too. In testing (Chrome 155, the automation browser), three of seven recordings came out
with the video stream shorter than the audio: once missing its first 1.75 s, twice
almost all of it. Repeated, the same recording was whole, and it could not be made to
happen on demand; a short recording of the canvas and a test tone, made without the app's
recorder, showed it once too.

The other way round, sound shorter than the picture, is a stall of the sound during the take
(§1, "Keep the sound output as it is"): everything after it plays early by the difference.

The spectrum shows narration as dense vertical bands and floor-hit notes as short
horizontal marks: a quick way to see that the voice is in the file and where each line
falls.

## Changelog

- 2026-10-18 - MediaRecorder to MP4 in Chrome, recordings ending on the exact video
  length.
- 2026-10-19 - a saved recording goes into the video library.
- 2026-10-19 - the end fades into the first frame (`END_PAD` 0.5 s); the second download asks first; check the video stream's own duration.
- 2026-10-20 - the Sound choice on Record: narrator and music, music only, or silent (no audio track, decided with ffprobe); Record checks the plan first.
- 2026-10-21 - on a plan with a daily limit, Record shows what is left of the day and is off once it is used.
- 2026-10-21 - the studio warns above the preview when the browser cannot record MP4; the browsers that record well, in a table; the watermark is in the file on a plan that has it.
- 2026-10-21 - Record takes the day's video from the server once the narration is ready, before the first frame, and asks before the day's last one; Play is the free preview of the same race.
- 2026-10-23 - Record waits for the audio clock before the first frame (a cold device had cut a fresh page's first take by 1.7 s), and the clock may jump up to 0.5 s a frame while recording (the file had run 0.15 s long); a bar over the preview while recording, a hidden tab's pause said with Stop & save or Record again; a sheet after each take in place of the toasts.
- 2026-10-24 - the sheet after a take gives what the video is as text to copy (`postPrompt`), for writing its posts.
- 2026-10-24 - that text only for a superadmin, with the library id.
- 2026-10-27 - a stalled sound (the output device changing mid-take) is said on the bar as it happens and on the sheet after, with Record again; the bar asks not to connect or switch headphones.
- 2026-10-30 - the text to copy after a take says when the video asks viewers to follow.
- 2026-11-03 - the winner card ends 0.3 s after the narrator's last word, or at its hold, and no longer waits for the video's length; a narrated recording lands within about half a second of it.
- 2026-11-07 - the preview marks go as Record is pressed, a frame drawn without them before the recorder starts, so no take opens on one.
- 2026-11-12 - an Arena Clash's winner line starts at the win, over the slow motion, so its card ends 1.2 s sooner after it (`lineLead`).
- 2026-12-06 - Brave among the browsers that record the MP4 (built on Chrome, the owner's everyday one): the studio's format warnings and the site's words say "Chrome, Edge or Brave".
- 2026-12-06 - Record asks first in a browser recording is not known to work in (Firefox, Safari, a phone): it works for sure in Chrome, Edge or Brave on a computer; Cancel or Record anyway, once a visit, before the day's video is taken.
- 2026-12-06 - a superadmin's MP4 also goes to the server after the take, for a week, to publish to Instagram from the Videos page ([video-library §7](./video-library.md#7-publishing-to-instagram-youtube-and-tiktok)).
- 2026-12-07 - a take the browser writes nothing for is caught 6 s in and taken again on the spot, then by reloading the page, then by saying to quit the browser, with no video of the day spent; an empty file is never downloaded or saved; stopping waits 4 s at most.
- 2026-12-07 - the sound is made and recorded at 48 kHz whatever the output device runs at (AirPods in a call gave takes at 24 kHz); a dead take whose sound clock will not move reloads the page at once.
- 2026-12-08 - Batch (§1a): a superadmin picks clips of the three games into a line, each with its winner, goals, length or every setting in its own window, and records them one after another, each the studio's own take, saved and sent to the server.
- 2026-12-08 - the Batch board as a storyboard: each clip a 9:16 slate drawn as its video, dragged to move, the slates of a row lined up, its settings beside its poster; the line as a timeline with a playhead; the take under way large while it records; a rolled race re-rolled at its length when it will not balance.
