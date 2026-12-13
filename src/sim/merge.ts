import type { Config } from '../config.ts';
import { JAR, NECK_HALF, NECK_TOP } from '../layout.ts';
import { FORMS, mergeSet } from '../merge/sets.ts';
import { createRng, type Rng } from './rng.ts';

// Mega Merge: a round jar with a neck on top, on the black stage. The smallest form drops in
// through the neck, one every `merge.every` steps; the forms fall, bounce and pile up; two of the
// same form that touch become the next one up, bigger, where they met. The eighth form is the
// final one: once it is made the drops stop, everything else pops away, and the video is won.
//
// The world steps by its own clock, MERGE_STEP of physics a step, and knows nothing of seconds on
// screen: how many seconds a step takes is `nextStep`, MERGE_STEP over `merge.pace`. So a merge is
// the same at any pace, and balancing (merge-balance.ts) finds a seed whose final form comes at a
// step it can then put on the video's length exactly, by the pace, as an Arena Clash's speed does.
// A pace of 1.1 is everything a tenth quicker, which no one sees; gravity, drops and bounces all
// scale together.
//
// Physics is positions and velocities in px and px per physics second, with the overlaps of a
// step pushed apart a few times over (ITERATIONS), each piece moved by the other's share of the
// two's weight (its area): stacks settle without jitter, a big form pushes small ones aside, and
// a form grown out of a merge shoves its neighbours away as it grows. Nothing here uses a function
// an engine may round its own way (src/sim/CLAUDE.md): only + − × ÷ and Math.sqrt.

/** Physics seconds a step lasts: 120 a second. A drop falls about 8 px a step at its fastest, under half its radius, so nothing passes through anything. */
export const MERGE_STEP = 1 / 120;
/**
 * Each form's radius, smallest first: 22 px for the drop (44 across, a face still read on a
 * phone, as the format's first forms are), to 190 for the final form, which fills nearly half the
 * jar across. Each is 1.36 times the one before: two merged into one this size cover about as much
 * of the jar as the two did, so a merge never leaves a hole the pile falls into, nor crushes it.
 */
export const FORM_R: number[] = Array.from({ length: FORMS }, (_, k) => 22 * (190 / 22) ** (k / (FORMS - 1)));
/** px/s² down: a drop crosses the jar in about 0.65 s, quick enough to read as falling, slow enough to follow. */
const GRAVITY = 2000;
/** px/s down a drop leaves the neck's top with, and the most it drifts sideways. */
const DROP_SPEED = 700;
const DROP_DRIFT = 40;
/** How many times a step pushes overlaps apart: three settle a pile of sixty without a shiver. */
const ITERATIONS = 3;
/** How much of its speed into the ring a form keeps as it bounces off, and off another form: a little bounce, never a rubber ball's. */
const WALL_BOUNCE = 0.35;
const PIECE_BOUNCE = 0.12;
/** Of a form's speed, lost each physics second to the air: just enough that a pile comes to rest. */
const DRAG = 0.35;
/**
 * Two of a form near each other draw together: up to this many px/s² each, from one and a half
 * times their touching distance in. It is what the format's jars seem to do (twins find each
 * other) and keeps a pile from locking up with twins a form apart: without it about one merge in
 * four waited behind a third form for good.
 */
const MAGNET = 900;
const MAGNET_REACH = 1.5;
/**
 * A new form can merge after this many steps and once grown to 97 % of its size: two merges in a
 * row then read as two, each with its flash, never one form turning into the next but one in a
 * single frame.
 */
const READY_STEPS = 10;
/** How fast a new form grows from the size of the two it was made of to its own: most of the way in a quarter second. */
const GROW = 12;
/**
 * A drop still in the neck after this many steps (three seconds) means the jar is full to the
 * top: the run is jammed, and balancing never takes one. The page never shows it: no balanced
 * merge jams.
 */
const JAM_STEPS = 360;
/** Steps after the final form is made that everything else pops: time for it to be seen growing first. */
const CLEAR_STEPS = 54;
/**
 * What a merge into `form` scores: five points for each drop the new form is made of (a form is
 * two of the one before, so 2^form drops), 10 for the second form, 640 for the final one. The
 * score on screen is only that sum, so it says how much merging there has been, and climbs
 * faster as the forms grow, as the format's channels' scores do.
 */
export function formPoints(form: number): number {
  return 5 * 2 ** form;
}

/** The jar's top: where the neck's walls meet the ring. */
export const MOUTH_Y = JAR.y - Math.sqrt(JAR.r * JAR.r - NECK_HALF * NECK_HALF);

export interface Piece {
  id: number;
  /** Which form, 0 the smallest. */
  form: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Its radius now: a new form grows to FORM_R[form]. */
  r: number;
  /** Its turn in radians, and how fast it turns: a form rolling along the ring turns as it rolls. Drawing only. */
  a: number;
  w: number;
  /** Steps since it was made. */
  age: number;
  /** Through the neck and in the jar; until then it falls down the neck alone. */
  inJar: boolean;
  /** Steps it has been in the neck. */
  inNeck: number;
}

export type MergeEvent =
  /** A drop came out of the neck's top. */
  | { type: 'drop'; x: number; y: number }
  /** Two of `form - 1` became one of `form` at x, y; `first` when it is the first of its form. */
  | { type: 'merge'; form: number; x: number; y: number; first: boolean; id: number; points: number }
  /** Everything but the final form popped, where each was. */
  | { type: 'clear'; pieces: { x: number; y: number; r: number; form: number }[] }
  | { type: 'win' };

export class MergeWorld {
  /** Whole steps run. */
  steps = 0;
  pieces: Piece[] = [];
  /** The step each form was first made at, -1 until it is: the row under the jar shows what is known. */
  made: number[] = new Array<number>(FORMS).fill(-1);
  /** The biggest form made so far. */
  top = 0;
  drops = 0;
  /** Every merge's points (formPoints) added up. */
  score = 0;
  /** The final form is made (0), or time ran out (`timedOut`); null while it goes on. */
  winner: 0 | null = null;
  winTime = 0;
  winStep = 0;
  timedOut = false;
  /** The jar filled to the neck (JAM_STEPS): balancing never takes such a seed. */
  jammed = false;
  /** Real seconds one step takes: MERGE_STEP over the pace. */
  readonly nextStep: number;
  private readonly every: number;
  private readonly limit: number;
  private nextId = 1;
  private cleared = false;
  private events: MergeEvent[] = [];
  private readonly rng: Rng;
  /** The pieces by their left reach (x less MAGNET_REACH of r), for the sweep: kept nearly sorted from step to step. */
  private order: Piece[] = [];

  constructor(cfg: Config) {
    const pace = Math.max(0.2, cfg.merge.pace);
    this.nextStep = MERGE_STEP / pace;
    this.every = Math.max(4, Math.round(cfg.merge.every));
    this.limit = Math.max(120, Math.ceil(cfg.timing.maxSeconds / this.nextStep));
    this.rng = createRng(`merge:${cfg.seed}`);
  }

  /** Seconds of video so far. */
  get time(): number {
    return this.steps * this.nextStep;
  }

  drain(): MergeEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  step(): void {
    this.steps++;
    if (this.winner === null && this.steps >= this.limit) {
      this.timedOut = true;
      this.win();
    }
    if (this.winner === null && (this.steps - 1) % this.every === 0) this.drop();
    if (this.winner !== null && !this.cleared && this.steps >= this.winStep + CLEAR_STEPS) this.clear();
    this.move();
    this.sort();
    for (let i = 0; i < ITERATIONS; i++) {
      this.collide(i === 0);
      for (const p of this.pieces) this.wall(p, i === 0);
    }
    if (this.winner === null) this.mergeTouching();
    for (const p of this.pieces) {
      if (p.inJar) continue;
      if (++p.inNeck > JAM_STEPS) this.jammed = true;
    }
  }

  /** The smallest form at the neck's top, a little to one side or the other. */
  private drop(): void {
    const r = FORM_R[0];
    const x = JAR.x + (this.rng.next() - 0.5) * 2 * (NECK_HALF - r);
    const y = NECK_TOP + r;
    this.pieces.push(this.piece(0, x, y, (this.rng.next() - 0.5) * 2 * DROP_DRIFT, DROP_SPEED, r));
    this.drops++;
    this.events.push({ type: 'drop', x, y });
  }

  private piece(form: number, x: number, y: number, vx: number, vy: number, r: number): Piece {
    return { id: this.nextId++, form, x, y, vx, vy, r, a: (this.rng.next() - 0.5) * 0.6, w: 0, age: 0, inJar: false, inNeck: 0 };
  }

  /** Gravity, the air, twins drawing together, growth; then every piece where its speed takes it. */
  private move(): void {
    const dt = MERGE_STEP;
    this.magnet();
    const keep = 1 - DRAG * dt;
    for (const p of this.pieces) {
      p.vy += GRAVITY * dt;
      p.vx *= keep;
      p.vy *= keep;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const size = FORM_R[p.form];
      p.r += (size - p.r) * Math.min(1, GROW * dt);
      p.w *= 0.995;
      p.a += p.w * dt;
      if (p.a > 7) p.a -= 2 * Math.PI;
      else if (p.a < -7) p.a += 2 * Math.PI;
      p.age++;
    }
  }

  /** Two of a form in the jar, near each other, pull together (MAGNET). */
  private magnet(): void {
    const n = this.order.length;
    for (let i = 0; i < n; i++) {
      const p = this.order[i];
      if (!p.inJar) continue;
      const right = p.x + MAGNET_REACH * p.r;
      for (let j = i + 1; j < n; j++) {
        const q = this.order[j];
        if (reach(q) > right) break;
        if (q.form !== p.form || !q.inJar) continue;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const range = MAGNET_REACH * (p.r + q.r);
        const d2 = dx * dx + dy * dy;
        if (d2 >= range * range || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const pull = MAGNET * (1 - d / range) * MERGE_STEP;
        p.vx += (dx / d) * pull;
        p.vy += (dy / d) * pull;
        q.vx -= (dx / d) * pull;
        q.vy -= (dy / d) * pull;
      }
    }
  }

  /**
   * The pieces by their left reach (`reach`), by insertion: a step moves them little, so it is
   * nearly one pass. A piece dropped this step joins at the end first.
   */
  private sort(): void {
    if (this.order.length !== this.pieces.length) {
      const known = new Set(this.order.map((p) => p.id));
      for (const p of this.pieces) if (!known.has(p.id)) this.order.push(p);
    }
    const list = this.order;
    const key = reach;
    for (let i = 1; i < list.length; i++) {
      const p = list[i];
      const k = key(p);
      let j = i - 1;
      while (j >= 0 && (key(list[j]) > k || (key(list[j]) === k && list[j].id > p.id))) {
        list[j + 1] = list[j];
        j--;
      }
      list[j + 1] = p;
    }
  }

  /**
   * Every two pieces that overlap pushed apart along the line between them, each by the other's
   * share of their weight; on the first pass their speeds along that line too, with a little
   * bounce, and a little of their sliding past each other turned into spin.
   */
  private collide(first: boolean): void {
    const list = this.order;
    const n = list.length;
    for (let i = 0; i < n; i++) {
      const p = list[i];
      const right = p.x + p.r;
      for (let j = i + 1; j < n; j++) {
        const q = list[j];
        // Sorted by reach, which is left of every piece's own edge: past `right`, none touches p.
        if (reach(q) > right) break;
        let dx = q.x - p.x;
        let dy = q.y - p.y;
        const min = p.r + q.r;
        let d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        if (d2 === 0) {
          // Exactly on top of each other (never seen, but a merge could make it): apart sideways.
          dx = p.id < q.id ? 0.01 : -0.01;
          dy = 0;
          d2 = dx * dx;
        }
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const mp = p.r * p.r;
        const mq = q.r * q.r;
        const share = (min - d) / (mp + mq);
        p.x -= nx * share * mq;
        p.y -= ny * share * mq;
        q.x += nx * share * mp;
        q.y += ny * share * mp;
        if (!first) continue;
        const closing = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
        if (closing >= 0) continue;
        const impulse = (-(1 + PIECE_BOUNCE) * closing) / (1 / mp + 1 / mq);
        p.vx -= (impulse / mp) * nx;
        p.vy -= (impulse / mp) * ny;
        q.vx += (impulse / mq) * nx;
        q.vy += (impulse / mq) * ny;
        const slide = (q.vx - p.vx) * -ny + (q.vy - p.vy) * nx;
        p.w += (slide / p.r) * 0.05;
        q.w -= (slide / q.r) * 0.05;
      }
    }
  }

  /**
   * A piece in the neck between its walls, and once wholly under the ring's top, in the jar; one in
   * the jar inside the ring, bouncing off it (WALL_BOUNCE) on the first pass, and rolling along it.
   */
  private wall(p: Piece, first: boolean): void {
    if (!p.inJar) {
      const lo = JAR.x - NECK_HALF + p.r;
      const hi = JAR.x + NECK_HALF - p.r;
      if (p.x < lo) {
        p.x = lo;
        if (p.vx < 0) p.vx = -p.vx * WALL_BOUNCE;
      } else if (p.x > hi) {
        p.x = hi;
        if (p.vx > 0) p.vx = -p.vx * WALL_BOUNCE;
      }
      const dx = p.x - JAR.x;
      const dy = p.y - JAR.y;
      const room = JAR.r - p.r;
      if (p.y > MOUTH_Y && dx * dx + dy * dy <= room * room) p.inJar = true;
      return;
    }
    const dx = p.x - JAR.x;
    const dy = p.y - JAR.y;
    const room = JAR.r - p.r;
    const d2 = dx * dx + dy * dy;
    if (d2 <= room * room) return;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    p.x = JAR.x + nx * room;
    p.y = JAR.y + ny * room;
    if (!first) return;
    const out = p.vx * nx + p.vy * ny;
    if (out > 0) {
      p.vx -= (1 + WALL_BOUNCE) * out * nx;
      p.vy -= (1 + WALL_BOUNCE) * out * ny;
    }
    // Rolling: its spin follows its speed along the ring.
    const along = -p.vx * ny + p.vy * nx;
    p.w += (-along / p.r - p.w) * 0.2;
  }

  /** Two of a form, both in the jar and grown, touching: one of the next form where they met. */
  private mergeTouching(): void {
    const list = this.order;
    const n = list.length;
    const gone = new Set<number>();
    const born: Piece[] = [];
    for (let i = 0; i < n; i++) {
      const p = list[i];
      if (gone.has(p.id) || !this.ready(p)) continue;
      const right = p.x + p.r + 0.5;
      for (let j = i + 1; j < n; j++) {
        const q = list[j];
        if (reach(q) > right) break;
        if (q.form !== p.form || gone.has(q.id) || !this.ready(q)) continue;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const touch = p.r + q.r + 0.5;
        if (dx * dx + dy * dy > touch * touch) continue;
        gone.add(p.id);
        gone.add(q.id);
        born.push(this.merged(p, q));
        break;
      }
    }
    if (!born.length) return;
    this.pieces = this.pieces.filter((p) => !gone.has(p.id)).concat(born);
    this.order = this.order.filter((p) => !gone.has(p.id)).concat(born);
    this.sort();
  }

  private ready(p: Piece): boolean {
    return p.inJar && p.form < FORMS - 1 && p.age >= READY_STEPS && p.r >= 0.97 * FORM_R[p.form];
  }

  /** The next form from two: where their weights balance, at their speeds' average, the size of the bigger to grow from. */
  private merged(p: Piece, q: Piece): Piece {
    const mp = p.r * p.r;
    const mq = q.r * q.r;
    const m = mp + mq;
    const form = p.form + 1;
    const next = this.piece(form, (p.x * mp + q.x * mq) / m, (p.y * mp + q.y * mq) / m, (p.vx * mp + q.vx * mq) / m, (p.vy * mp + q.vy * mq) / m, Math.max(p.r, q.r));
    next.inJar = true;
    next.a = p.a;
    next.w = (p.w + q.w) / 2;
    const first = this.made[form] < 0;
    if (first) this.made[form] = this.steps;
    this.top = Math.max(this.top, form);
    this.score += formPoints(form);
    this.events.push({ type: 'merge', form, x: next.x, y: next.y, first, id: next.id, points: formPoints(form) });
    if (form === FORMS - 1) this.win();
    return next;
  }

  /** Every piece but the final form pops: the end is the final form alone in the jar. */
  private clear(): void {
    this.cleared = true;
    const rest = this.pieces.filter((p) => p.form !== FORMS - 1);
    if (rest.length) this.events.push({ type: 'clear', pieces: rest.map((p) => ({ x: p.x, y: p.y, r: p.r, form: p.form })) });
    this.pieces = this.pieces.filter((p) => p.form === FORMS - 1);
    this.order = this.order.filter((p) => p.form === FORMS - 1);
  }

  private win(): void {
    this.winner = 0;
    this.winTime = this.time;
    this.winStep = this.steps;
    // A run out of time has no final form to leave alone: everything stays.
    if (this.timedOut) this.cleared = true;
    this.events.push({ type: 'win' });
  }

}

/** How far left a piece's pull reaches (MAGNET_REACH of its radius): the sweep's key, left of its own edge too. */
function reach(p: Piece): number {
  return p.x - MAGNET_REACH * p.r;
}

/** How a merge plays out, known before anything is drawn (as the race's `Outcome`). */
export interface MergeOutcome {
  seed: string;
  winner: 0 | null;
  /** The final form's name, or the biggest made when time ran out. */
  winnerName: string;
  /** Seconds of video until the final form is made. */
  time: number;
  timedOut: boolean;
  jammed: boolean;
  /** Steps until the final form: what balancing turns into a pace. */
  steps: number;
  /** The second each form was first made, smallest first; the first form's is its first drop. */
  reveals: number[];
  drops: number;
  score: number;
}

export function predictMerge(cfg: Config): MergeOutcome {
  const world = new MergeWorld(cfg);
  while (world.winner === null) world.step();
  const forms = mergeSet(cfg.merge.set).forms;
  return {
    seed: cfg.seed,
    winner: world.winner,
    winnerName: forms[world.timedOut ? world.top : FORMS - 1].name,
    time: world.winTime,
    timedOut: world.timedOut,
    jammed: world.jammed,
    steps: world.winStep,
    reveals: world.made.map((step, form) => (form === 0 ? world.nextStep : step < 0 ? -1 : step * world.nextStep)),
    drops: world.drops,
    score: world.score,
  };
}

/**
 * Seconds between two beats of the heart once the final form is near (mergesAway): 100 a minute,
 * quicker than an Arena Clash's 80, as the end here is a moment, not a long duel.
 */
export const MERGE_HEARTBEAT = 0.6;

/**
 * How near the final form is, and the two pieces whose merge is the next step to it: 1 with two of
 * the seventh form in the jar (their merge is the end), 2 with one of the seventh and two of the
 * sixth (theirs makes the second seventh); 0 otherwise, or once it is made. The renderer draws the
 * line between the two and says ONE MERGE AWAY or TWO MERGES AWAY, and the sonifier beats a heart,
 * as an Arena Clash's flag in danger does. Two steps, not one: the last merge mostly follows the one
 * before within a second, the two big forms pulling together, and the wait is before it.
 */
export function mergesAway(world: MergeWorld): { steps: 0 | 1 | 2; pair: [Piece, Piece] | null } {
  if (world.winner !== null) return { steps: 0, pair: null };
  const seventh: Piece[] = [];
  const sixth: Piece[] = [];
  for (const p of world.pieces) {
    if (!p.inJar) continue;
    if (p.form === FORMS - 2) seventh.push(p);
    else if (p.form === FORMS - 3) sixth.push(p);
  }
  if (seventh.length >= 2) return { steps: 1, pair: [seventh[0], seventh[1]] };
  if (seventh.length === 1 && sixth.length >= 2) return { steps: 2, pair: [sixth[0], sixth[1]] };
  return { steps: 0, pair: null };
}
