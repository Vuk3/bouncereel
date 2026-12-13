# src/audio

Everything the video sounds like: synthesised notes and cracks, melodies, the narrator's
words and the voices that say them. Deep-dive:
[sound and narration](../../docs/sound-and-narration.md).

## Where code goes

| Kind | Place |
| --- | --- |
| an instrument, a sound effect, mixing, ducking under the narrator | [engine.ts](./engine.ts) |
| a recorded sound (a Goal Rush's whistle and stadium): the file, loading it, playing it | [public/sounds/](../../public/sounds/); `MATCH_SOUNDS`, `loadSounds`, `sample` in [engine.ts](./engine.ts); where each came from in [sound and narration](../../docs/sound-and-narration.md#1-the-engine) |
| which note a floor hit plays, a new melody | [music.ts](./music.ts) |
| which event makes which sound | [sonify.ts](./sonify.ts) |
| the opening, the winner line, the voices, loading Kokoro, the clip cache; an Arena Clash's opening, a Goal Rush's (`matchScript`) and its winner line with the score (`winnerLine`) | [narration.ts](./narration.ts) (`battleScript`, `matchScript`) |
| the opening's question, also on screen over the first frame | [opening.ts](./opening.ts): kept apart, since the renderer (on the home page too) must not load narration.ts |
| a Mega Merge's opening (`mergeScript`), the voice its forms' names are said in (`nameVoice`, `formLines`); how high each is said is `formRate` in [src/merge/sets.ts](../merge/sets.ts), its merges' notes and heart `sonifyMerge`, `Sonifier.merge` | [narration.ts](./narration.ts), [sonify.ts](./sonify.ts) ([mega-merge](../../docs/mega-merge.md#5-sound-and-narrator)) |

## Rules

- **Everything audible goes through `AudioEngine`.** Its master feeds the speakers and
  the recorder's stream; a sound made anywhere else is not in the video.
- **The opening names the balls, says what each does, adds one fact and asks a
  question.** It never explains floors, layers or the finish line. About 10–12 seconds. A
  Arena Clash's names the flags, says the rule in one sentence, adds one fact from the
  countries' figures (ranked or rounded only) and asks the question.
- **Every line must be knowable before the race.** A recording generates all lines from
  the prediction first ([plannedLines](./narration.ts)); a line built from something the
  prediction does not know would be silent in the video.
- **Two lines, and nothing in between.** The narrator says the opening and the winner line
  (none when that field is empty; "Follow for more!" is part of it, `spokenOutro`); a line
  per layer break piled up and talked over itself. The winner line waits for the opening to
  end ([app.ts](../app.ts)). An Arena Clash's narrator says the same two and nothing as flags go
  out: its sound is the strings, plucked as they are cut ([sonify.ts](./sonify.ts)). A Mega Merge
  has a voice besides: each form's name as it is first made, played faster or slower for its form
  (squeaky to deep), the owner's ask; the names wait for the narrator and each other, and the
  winner line waits for them ([app.ts](../app.ts) `sayNameWhenFree`).
- **Kokoro is the only voice.** It is free, runs in the browser and is recorded with the
  rest; do not add a paid voice or the browser's `speechSynthesis` (which never reaches
  the file) without asking. Its ONNX Runtime is served from this site (`ORT`), not from
  jsDelivr.
- **Melodies are public domain only**, so a video is never claimed.
- **Recorded sounds are CC0 only**, for the same reason, each with its source in
  [sound and narration](../../docs/sound-and-narration.md#1-the-engine). Every sound still goes
  through `AudioEngine`, and a recording that fails to load falls back to a synthesised one.
