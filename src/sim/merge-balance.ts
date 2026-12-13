import { MERGE_QUESTIONS } from '../audio/opening.ts';
import { MERGE_LAST_LINES, MERGE_WINNER_LINES, mergeConfig, type Config } from '../config.ts';
import { FORMS, MERGE_SETS, finalName } from '../merge/sets.ts';
import { raceSeconds } from '../pacing.ts';
import { MERGE_STEP, predictMerge, type MergeOutcome } from './merge.ts';
import { createRng, type Rng } from './rng.ts';

// Makes a Mega Merge fit its video: the final form made on the second the video wants it.
//
// The world counts steps, and a seed's final form comes at a step of its own: about 205 drops in,
// over a hundred seeds, but anywhere from 140 to 340 (merges are luck: a twin may land the far side
// of the pile). So the drops come at a rate set by the length (`every`, dropEvery), and seeds are
// tried until one's final form comes near enough to the length at real speed; the pace then puts
// it on the length exactly (`pace` = its steps in seconds over the length), as an Arena Clash's
// speed does. A seed that needs everything more than a fifth quicker or 15 % slower is passed
// over: that much faster reads as frantic, that much slower as floating.

/** Drops it takes to make the final form, in the middle of a hundred seeds (measured with every drop rate the lengths give). */
const DROPS = 205;
/**
 * Steps between drops: at least 8 (a drop every 0.067 s at real speed), as close as two drops can
 * come down the neck without touching (DROP_SPEED in merge.ts), and at most 80, a drop every
 * 0.67 s, slow enough already for a 90 s video.
 */
const EVERY_MIN = 8;
const EVERY_MAX = 80;
/** The pace a seed may be balanced to: see above. */
const PACE_MIN = 0.85;
const PACE_MAX = 1.2;
/** Seeds tried before the best is taken, and how near real speed one must be to be taken at once. */
const TRIES = 90;
const GOOD = 0.04;
/**
 * The seventh form should be made at least this far into the run: a run whose last new form comes
 * a third of the way in, the rest only the second of it being built, has a long stretch with
 * nothing new under the "?" in the row. Weighed against the pace, never ruling a seed out.
 */
const LATE_SEVENTH = 0.45;

/** Steps between drops for a run of `seconds`: DROPS of them in its length at real speed, within EVERY_MIN..EVERY_MAX. */
export function dropEvery(seconds: number): number {
  return Math.max(EVERY_MIN, Math.min(EVERY_MAX, Math.round(seconds / MERGE_STEP / DROPS)));
}

/** How far a run is from the one wanted: 0 at real speed with its seventh form made late enough. */
function fault(o: MergeOutcome, pace: number): number {
  const seventh = o.reveals[FORMS - 2] / Math.max(1e-9, o.time);
  return Math.abs(pace - 1) + Math.max(0, LATE_SEVENTH - seventh) * 0.5;
}

/**
 * Balances `cfg` a seed at a time, yielding after each, so the studio can run it between frames;
 * returns the merge (seed, drop rate, pace and time limit set) or null when no seed landed.
 */
export function* searchMerge(cfg: Config): Generator<number, Config | null, void> {
  const seconds = raceSeconds(cfg, finalName(cfg.merge.set));
  const every = dropEvery(seconds);
  let best = null as { cfg: Config; score: number } | null;
  for (let i = 0; i < TRIES; i++) {
    const seed = i ? `${cfg.seed}.${i}` : cfg.seed;
    // At real speed, given time enough for the slowest pace taken.
    const trial = mergeConfig(cfg, { seed, merge: { every, pace: 1 }, timing: { maxSeconds: Math.ceil(seconds * PACE_MAX) + 2 } });
    const run = predictMerge(trial);
    yield i;
    if (run.jammed || run.timedOut) continue;
    const pace = (run.steps * MERGE_STEP) / seconds;
    if (pace < PACE_MIN || pace > PACE_MAX) continue;
    const score = fault(run, pace);
    if (!best || score < best.score) best = { cfg: mergeConfig(trial, { merge: { pace }, timing: { maxSeconds: Math.ceil(seconds) + 30 } }), score };
    if (best.score <= GOOD) return best.cfg;
  }
  return best?.cfg ?? null;
}

/** searchMerge run to the end at once: for `npm run tune`, and a config fitted to a plan. */
export function balanceMerge(cfg: Config): Config | null {
  const search = searchMerge(cfg);
  for (;;) {
    const next = search.next();
    if (next.done) return next.value;
  }
}

/**
 * A new merge from a seed, not yet balanced: another set than `base`'s, and the dice's words.
 * Everything else comes from `base`.
 */
export function randomMerge(seed: string, base: Config): Config {
  const rng = createRng(`sets:${seed}`);
  const others = MERGE_SETS.filter((s) => s.id !== base.merge.set);
  const set = pick(rng, others.length ? others : MERGE_SETS).id;
  const words = createRng(`words:${seed}`);
  const deal = (line: string, lines: readonly string[]) => (lines.includes(line) ? pick(words, lines.filter((l) => l !== line)) : line);
  return mergeConfig(base, {
    seed,
    merge: { set },
    look: { question: MERGE_QUESTIONS.includes(base.look.question) ? '' : base.look.question, cta: deal(base.look.cta, MERGE_LAST_LINES) },
    voice: { outro: deal(base.voice.outro, MERGE_WINNER_LINES), script: '' },
  });
}

function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[Math.floor(rng.next() * list.length)];
}
