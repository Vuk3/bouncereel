# Mega Merge

BounceReel's fourth game, and a game of its own: a round jar with a neck on top, on the black
stage. The smallest of eight forms drops in through the neck, one after another; the forms fall,
bounce and pile up; two of the same form that touch become the next one up, bigger, where they
met. The eighth is the final form: once it is made the drops stop, everything else pops, and the
video ends on it. The question the video asks is what the final form is. It is made in the same
studio as the other three (the switch at the top of the panel), recorded the same way and kept in
the same library.

**It is still being made** (`DRAFT_GAMES` in [shared/features.ts](../shared/features.ts)): a
superadmin makes it in the studio, and no plan does, whatever its `games` or `allGames` say; the
switch is hidden from everyone else, the admin area's plan form and the pricing page leave it out,
and the Worker refuses a save of one from anyone but a superadmin. When the owner says it is ready,
taking it off `DRAFT_GAMES` releases it to the plans with every game (Champion), as each new game
is; others get it when it is added to their `games`.

Its id is `mega-merge` (the config, the library, `GAMES`). **Its icon** is
[public/games/mega-merge.svg](../public/games/mega-merge.svg): the jar with its neck, a drop in the
neck, a small form and the gold final one.

It follows the format of the merge reels the owner pointed to (2026-12-13): a jar with a rainbow
outline, the drops down a neck, a row of the forms with "?" for those not yet made, the final form
in the last seconds. What it adds is a game's dress, as Arena Clash and Goal Rush have theirs: the
score and the biggest form on boards, a banner for each new form, combos, the line and the heart
as the final form nears, and FINAL FORM!.

| I need to change... | Touch |
| --- | --- |
| the rules: the jar and the neck, the forms' sizes, gravity, bounces, drops, what merges, the pull between twins, the end | [src/sim/merge.ts](../src/sim/merge.ts) `MergeWorld`; the jar's geometry `JAR`, `NECK_HALF`, `NECK_TOP` in [src/layout.ts](../src/layout.ts); then `npm run tune` |
| how a merge is fitted to the video (the drops' rate, the seed, the pace), the dice | [src/sim/merge-balance.ts](../src/sim/merge-balance.ts) `searchMerge`, `randomMerge` |
| the sets, their forms, names and pictures, what the voice says for a name | [src/merge/sets.ts](../src/merge/sets.ts) `MERGE_SETS` |
| the emoji's files | [public/emoji/](../public/emoji/) (Noto 3D, Apache 2.0, its LICENSE.txt), loaded by [src/merge/pictures.ts](../src/merge/pictures.ts) |
| how it looks: the title, the boards, the jar, the forms, merges, banners, the ladder, the end, the winner card | [src/render/merge.ts](../src/render/merge.ts) `MergeRenderer` |
| what it sounds like | `sonifyMerge` and `Sonifier.merge` (the heart) in [src/audio/sonify.ts](../src/audio/sonify.ts) |
| what the narrator and the voice say, how high | `mergeScript`, `nameVoice`, `formLines` in [src/audio/narration.ts](../src/audio/narration.ts); `formRate` in [sets.ts](../src/merge/sets.ts); the questions `MERGE_QUESTIONS` in [opening.ts](../src/audio/opening.ts); `MERGE_WINNER_LINES`, `MERGE_LAST_LINES` in [src/config.ts](../src/config.ts) |
| the studio's card | [app.html](../app.html) `.merge-card`; [src/app.ts](../src/app.ts) "Mega Merge" (`buildMergeBlock`, `syncMerge`, `showMergePrediction`) |
| what the library keeps | `merge_result` on `videos` ([0030_mega_merge.sql](../migrations/0030_mega_merge.sql)), `MergeSummary` in [shared/api.ts](../shared/api.ts), [worker/validate.ts](../worker/validate.ts), [worker/videos.ts](../worker/videos.ts) |

## 1. The rules

- **The jar** is a circle (`JAR`: centre 540, 1000, radius 422; drawn as the simulation has it, no
  scale) with a neck on top, 72 px wide inside (`NECK_HALF` 36), from its top up to `NECK_TOP`
  (470). The ring sits where an Arena Clash's is drawn, so everything under it lines up with the
  other games.
- **The forms** are eight, 22 px of radius for the smallest to 190 for the final one, each 1.36
  times the one before (`FORM_R`): two merged into one this size cover about as much of the jar as
  the two did, so a merge never leaves a hole the pile falls into, nor crushes it.
- **Drops**: the smallest form, every `merge.every` steps, from the neck's top a little to one side,
  falling at 700 px/s, drifting at most 40 px/s sideways. A drop falls down the neck between its
  walls, and is in the jar once wholly under the ring's top.
- **Physics**: gravity 2000 px/s²; the air takes a little speed (`DRAG`); a bounce off the ring keeps
  35 % of the speed into it, off another form 12 %. Overlaps are pushed apart three times a step,
  each form by the other's share of their weight (its area): a pile settles without a shiver, and a
  form grown out of a merge shoves its neighbours aside as it grows. A form rolling along the ring
  turns as it rolls (drawing only).
- **Merging**: two of a form, both in the jar, both grown and at least ten steps old, touching:
  one of the next form where their weights balance, at the speed of the two, the size of the bigger
  to grow from (a quarter second to its own). Two of a form near each other also draw together
  (`MAGNET`, up to 900 px/s² from one and a half times their touching distance): without it about
  one merge in four waited behind a third form for good.
- **The end**: the final form made, the drops stop and the run is won; 54 steps later everything
  else pops. A run whose final form never comes ends at `timing.maxSeconds` (a balanced one never
  does), and one whose jar fills to the neck (a drop three seconds in the neck) is jammed, which
  balancing never takes.
- **The world steps by its own clock**, `MERGE_STEP` (1/120 s of physics) a step; a step lasts
  `MERGE_STEP / merge.pace` seconds of video (`nextStep`). A merge is the same at any pace.
- **Determinism**: only + − × ÷ and `Math.sqrt`; the pieces are swept by their left reach, sorted by
  insertion with ties by id; all randomness is `createRng('merge:<seed>')`.

## 2. Balancing

A seed's final form comes at a step of its own: about 205 drops in (140 to 340 over a hundred
seeds). `searchMerge` sets the drops' rate for the length (`dropEvery`: 205 drops in the run at
real speed, every 8 to 80 steps), then tries seeds (up to 90) until one's final form comes within
15 % slower to 20 % quicker than real speed, the nearest to it with its seventh form made at least
45 % in, and sets `merge.pace` so the final form lands on the run's length exactly. The run's length
is the video's less the frame round it (`raceSeconds`), with the final form's name said deep and
the winner line in the card. `npm run tune` balances every set at 30, 40 and 60 s: 0 not balanced,
0 off length, 0 jammed, pace 0.96–1.04, about 60–80 ms a merge.

The dice (`randomMerge`) deals another set and new words; New merge keeps the set with a new seed.

## 3. The sets

Seventeen, each eight forms smallest first (`MERGE_SETS`), in four groups:

- **Brainrot**: Evolution (amoeba to Gigachad, the moai), Italian Brainrot (Lirili Larila to Tung
  Tung Tung Sahur, each the two things its name says), Poop (Tiny Poop to King Poop, each wearing
  something more), Life (baby to wizard).
- **Football**: Football Snacks (Mohamed Salad, Luka Mod-rice, Kylian Mbaguette, Erling
  Haalandwich, Jude Bellinghamburger, Neymarshmallow, Cristiano Ronaldonut, Lionel Messi Spaghetti),
  Champions League (the eight clubs with the most European Cups, fewest first).
- **World**: Countries (by area, Vatican City to Russia), Space, Balkan Food, Buildings.
- **Classic**: Animals (ant to blue whale, the default), Drinks, Sports Balls (by size), Instruments,
  Vehicles, Money, Reptiles (to the Dragon King).

**The pictures** are Google's Noto 3D emoji (Apache 2.0): free in any video, the customers' too,
384 px WebP in [public/emoji/](../public/emoji/), 1.8 MB for all 119. A form no one emoji says is
two, the second smaller over the first (`extra`). The countries are the flags Arena Clash draws; the
clubs the kits Goal Rush draws, or for a superadmin the real crests (as everywhere: never shipped to
customers). Each form's picture is drawn once into a canvas (`formPicture`), and a run waits for its
set's before its first frame.

A form's `say` is how the voice should read a name it would read wrong ("Kylian Em Baguette",
"Chevapi").

## 4. The look

On the black stage, top to bottom:

- **The title**: the set and how many forms ("ANIMALS · 8 FORMS"), the question in big type, from
  `MERGE_QUESTIONS` ("GUESS THE FINAL FORM?").
- **The boards**, either side of the neck over the jar's shoulders: the SCORE (every merge's points,
  5 for each drop the new form is made of: `formPoints`), counting up and bumping as forms merge;
  the BIGGEST form made so far, its picture, "6/8" and its name.
- **The jar**: the dropper capping the neck, the drops coming out from under it; the outline in a
  rainbow turning round the jar every ten seconds, a wide faint stroke for its glow; the glass's two
  shines; specks of light drifting up the stage behind.
- **The forms**: each its picture with a glow of its form's colour (sky to rose, the final form
  gold), an emoji a little bigger than its circle, a flag or a club in a disc ringed in its colour.
- **A merge**: a ring of the new form's colour, sparks, and its points rising ("+40"); four merges
  within 0.7 s say COMBO ×N. A form made for the first time is a banner over the jar's upper half for
  1.4 s: its picture, NEW FORM · 5/8, its name.
- **Near the end**: with one of the seventh form and two of the sixth in the jar (TWO MERGES AWAY),
  then two of the seventh (ONE MERGE AWAY!), a gold dashed line runs between the two whose merge is
  next and rings pulse round both, the words beat under the jar with a heart (`mergesAway`), and at
  one merge away the final form's "?" on the ladder beats too. Two steps, as the last merge mostly
  follows the one before within a second: the wait is before it.
- **The ladder**, under the jar: the eight forms on a line lit up to the biggest made, each made so
  far its picture with how many are in the jar ("×3"), the rest "?", the final one ringed in gold.
- **The end**: FINAL FORM! slams in over the jar, everything else bursts; slow motion before it says
  so under the jar. The winner card: the final form over its top edge, FINAL FORM, its name, the
  eight forms it came up through, the score, drops and seconds, and the last line.
- **The follow button** pops up once under the jar (`mergeFollowAt`: near 45 %, clear of the
  banners), and under the winner card; the watermark under the jar, as the Arena Clash's.

## 5. Sound and narrator

- **The narrator** says a short opening (how it starts and the question: "Eight animals, one jar!
  Guess the final form?", about three seconds) and, after the final form, a winner line that does
  not say the name again ("Final form reached!"), then "Follow for more!" when the video asks.
- **The voice** says each form's name as it is first made, in a man's voice (the narrator's own when
  it is a man's, else Michael: `nameVoice`), played faster for the small forms and slower for the
  big ones (`formRate`: 1.85 times for the smallest, squeaky, down to 0.6 for the final form, deep),
  as the owner asked. The names wait for the narrator and for each other (`sayNameWhenFree`), and
  the winner line waits for them. They are generated with the narrator's lines before a run starts,
  and only when the run has a narrator.
- **Sounds**: a merge is a note, a fourth lower for each form up, in the creator's instrument; a new
  form adds the sting, the final form the fanfare, the others popping a crack; a heart beats every
  0.6 s while the final form is two merges away or one. Drops make none.

## 6. In the studio

The card: the set (grouped), its eight forms on the stage's black with the final form in gold, how
often the account has made the set and its best score ("Made 3× · best score 4.250"), and when the
final form comes and how long the video runs. Random set deals another set; New merge, a new seed.

## 7. In the library

A merge's `MergeSummary` (set, drops, score, whether the final form came) is `videos.merge_result`
([0030_mega_merge.sql](../migrations/0030_mega_merge.sql)). The Videos page says "Mega Merge,
animals" and "Blue Whale in 204 drops", with the final form on its thumbnail; a superadmin's Copy
gives "BounceReel mega merge: …" for the posts.

## 8. Releasing it

When the owner says it is ready, in one change:

- take `mega-merge` off `DRAFT_GAMES` ([shared/features.ts](../shared/features.ts)): Champion has
  every game and gets it at once; another plan when the admin area adds it to its `games`;
- the Terms' list of games and the line on the names it uses (the clubs' and the players' in
  Football Snacks and Champions League, the countries'): [terms.html](../terms.html), with its date;
- the home page: its card in `#games` in place of the dimmed line (a recording cut into three
  moments, its stills), the heading's count, the scroll story's fourth leg
  ([website](./website.md#4-the-home-page)); its page under games/, /games, the sitemap;
- the Batch board's tabs ([src/batch.ts](../src/batch.ts) `GAMES`), if the owner wants it there;
- the posts skill already reads "BounceReel mega merge:" (`.claude/skills/bouncereel-post`).

## Changelog

- 2026-12-13 - Mega Merge, the fourth game, a draft for the superadmin alone: the jar, seventeen sets of Noto 3D emoji, flags and clubs, balanced by seed and pace; the boards, banners, combos, two and one merges away, the ladder and FINAL FORM!; the names said squeaky to deep; its card, `videos.merge_result` (0030).
