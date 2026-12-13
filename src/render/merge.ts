import { SITE_HOST } from '../../shared/site.ts';
import { openingQuestion } from '../audio/opening.ts';
import type { Config } from '../config.ts';
import { H, JAR, NECK_HALF, NECK_TOP, W } from '../layout.ts';
import { formPicture, type FormPicture } from '../merge/pictures.ts';
import { FORMS, mergeSet } from '../merge/sets.ts';
import { FORM_R, mergesAway, type MergeEvent, type MergeOutcome, type MergeWorld, type Piece } from '../sim/merge.ts';
import { createRng, type Rng } from '../sim/rng.ts';
import { formatBig } from '../sim/sequences.ts';
import { Effects } from './effects.ts';
import { FONT, PREVIEW_MARK_FONT, WHITE, drawMark, easeOutBack, fitFont, outlined, paintPreviewMarks, rgba, roundRect, type Overlay } from './draw.ts';
import { END_HAND, FOLLOW_IN, FOLLOW_PAD, FOLLOW_RACE_TAP, FOLLOW_RED, FOLLOW_SHOW, FOLLOW_TAP, FollowButton, RACE_HAND, type FollowStyle } from './follow.ts';

// Mega Merge, drawn on a 1080×1920 canvas in one look of its own, on the black stage the other
// games stand on, as the format's channels draw it: a round jar with a neck, its outline in every
// colour of the rainbow turning slowly round it, the forms glowing in it. Top to bottom:
//
//   the title    the set's name and how many forms ("ANIMALS · 8 FORMS"), the question in big type
//   the boards   either side of the neck, over the jar's shoulders: the SCORE, counting up as forms
//                merge, and the BIGGEST form made so far, its picture and "6/8"
//   the jar      the dropper on the neck's top, the drops coming down it, the ring and its glass;
//                each form its picture (an emoji, a flag or a club in a disc of its colour) with a
//                glow; a merge flashes a ring of the new form's colour, sparks and its points
//                ("+40"); four merges in quick succession are a COMBO; a form made for the first
//                time is a banner over the jar (NEW FORM · 5/8, its picture and name), as a goal is
//                in Goal Rush; with the final form two merges or one away a gold line pulses between
//                the two whose merge is next, the heart beats and the line under the jar says TWO
//                MERGES AWAY, then ONE MERGE AWAY
//   the ladder   under the jar, the eight forms smallest first on a line that fills up to the
//                biggest made, each made so far with how many of it are in the jar ("×3"), the
//                rest "?", the final form's ringed in gold and beating once it is one merge away
//
// The final form fills nearly half the jar: FINAL FORM! over it, everything else pops round it,
// and the winner card says it again over its picture. Slow motion says so under the jar, where the
// follow button also pops up once (mergeFollowAt). The winner card, the loop and the watermark do
// what the other games' do; what they share is in draw.ts and follow.ts. Effects run on frame
// time with their own seeded randomness: nothing here touches the merge.

/** The stage: near black, a little blue, as the Arena Clash's, so the emoji's colours stay clean. */
const STAGE = '#05060b';
/** What the stage lightens to behind the jar, a little violet: the jar's glow on the black. */
const STAGE_LIT = '#150f2b';
/** The boards, the banners, the winner card and the ladder's empty places: a dark panel, lighter than the stage. */
const PANEL = '#12162a';
/** A board's or an empty place's edge. */
const EDGE = '#2a3148';
/** The words that are not the headline, and the ladder's "?". */
const MUTED = '#9aa3b5';
/** The final form's colour: its place in the ladder, its banner, the winner card. */
const GOLD = '#ffd23f';
/**
 * Each form's colour, smallest first, round the wheel from sky to rose and the final form gold: a
 * form's glow, its merge's flash and points, its place in the ladder and a flag's or a club's
 * disc. Colours a step apart tell apart at a glance, so a viewer sees which form became which.
 */
const FORM_COLORS = ['#38bdf8', '#22d3ee', '#34d399', '#a3e635', '#facc15', '#fb923c', '#f43f5e', GOLD];
/** The rainbow the jar's outline is painted in, turning round it once every ten seconds. */
const RAINBOW = ['#ff3b6b', '#ff9f1c', '#ffe14d', '#2bd96b', '#22c3ff', '#8b5cf6', '#ff3b6b'];
const RAINBOW_TURN = 0.63;
/**
 * The title, by the middle of each line: as an Arena Clash's, under TikTok's search bar (to y
 * 247) and inside Instagram's profile grid (y 240–1680).
 */
const SET_Y = 322;
const HEADLINE_Y = 394;
/** The widest a line of the title may be: 80 px a side, inside Instagram's crop on an iPhone. */
const TITLE_W = 920;
/**
 * The two boards over the jar's shoulders, either side of the neck: 250 by 88 px, their middles
 * 240 px from the frame's, so each clears the neck by 79 px and the ring's glow under it at its
 * nearest corner; their outer edges are 175 px from the frame's sides, inside every app's crop.
 */
const BOARD_Y = 522;
const BOARD_W = 250;
const BOARD_H = 88;
const BOARD_X = 240;
/** The jar's outline: drawn outside its inner edge, where the forms bounce, so what is drawn is what is felt. */
const RING_W = 7;
/**
 * Under the jar, in the middle of the frame, where an Arena Clash puts the same: the ladder
 * (1472), the line for the follow button, the slow motion tag or how near the end is (1541), the free
 * plan's mark (1590). Below is the platforms' caption.
 */
const ROSTER_Y = JAR.y + JAR.r + 50;
const FOOTER_Y = ROSTER_Y + 69;
const WATERMARK_Y = FOOTER_Y + 49;
/** A place on the ladder: 60 px across with its ring, 104 px apart: 788 px for eight, inside the title's width. */
const ROSTER_R = 30;
const ROSTER_STEP = 104;
/** Seconds a place on the ladder takes to pop in when its form is first made. */
const ROSTER_POP = 0.35;
/**
 * How much bigger than its circle an emoji is drawn: the Noto 3D art fills about 88 % of its
 * square, so at 1 a form looks to float off what it rests on; at 1.14 the bigger ones covered
 * their neighbours' faces in a full jar.
 */
const EMOJI_FILL = 1.06;
/**
 * A new form's banner: over the jar's upper half, where the drops fall through and nothing rests,
 * for BANNER_SHOW seconds, a newer one taking its place. Long enough to read a name of three words.
 */
const BANNER_Y = 760;
const BANNER_SHOW = 1.4;
/** FINAL FORM! over the jar from the final form's merge to the winner card. */
const FINAL_Y = 720;
/** Seconds a merge's flash grows and fades. */
const FLASH = 0.4;
/**
 * Merges within this many seconds of each other are one run; four or more in it are a COMBO. At
 * three, the first seconds' cascades of small forms said COMBO all the time, and it meant nothing.
 */
const COMBO_GAP = 0.7;
const COMBO_MIN = 4;
const COMBO_SHOW = 1.1;
/** Specks of light drifting up the stage behind everything: the stage alive, as Goal Rush's crowd keeps its own. */
const DUST = 44;
/** The follow button on the stage: framed in white, and white with dark type once followed. */
const FOLLOW_STYLE: FollowStyle = { ink: WHITE, card: WHITE, text: STAGE, shadow: false };
/** The winner card's middle, and its button under it, as the other games' are. */
const CARD_Y = 1120;
const FOLLOW_Y = 1450;

/** What the page tells this renderer about a frame of a merge. */
export interface MergeOverlay extends Overlay {
  /** The merge is playing in slow motion: the last moment before the final form. */
  slow?: boolean;
}

interface Flash {
  x: number;
  y: number;
  r: number;
  age: number;
  color: string;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  color: string;
}

interface Speck {
  x: number;
  y: number;
  vy: number;
  size: number;
  color: string;
  phase: number;
}

export class MergeRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  effects = new Effects('');
  private readonly follow: FollowButton;
  private rng: Rng = createRng('merge-sparks');
  private flashes: Flash[] = [];
  private sparks: Spark[] = [];
  private dust: Speck[] = [];
  /** The newest form made for the first time, and the seconds since: its banner. */
  private banner: { form: number; age: number } | null = null;
  /** Seconds since the final form was made, for FINAL FORM!; null before. */
  private final: number | null = null;
  /** When each of the merges of the run so far came, on this renderer's clock: a COMBO is three in COMBO_GAP. */
  private recent: number[] = [];
  private combo: { n: number; x: number; y: number; age: number } | null = null;
  /** Seconds since each form was first made, for its place's pop on the ladder; a run opened past one shows it whole. */
  private since = new Map<number, number>();
  /** The score as the board shows it, counting up to the world's; and its bump on a merge. */
  private shown = 0;
  private bump = 0;
  /** Seconds of the run drawn: the jar's rainbow turns with it, the dust drifts, the line between the last two pulses. */
  private clock = 0;
  /** Seconds of slow motion so far, for the tag's pop; 0 out of it. */
  private slow = 0;
  /** The stage and each colour's glow, painted once. */
  private stage: HTMLCanvasElement | null = null;
  private glows = new Map<string, HTMLCanvasElement>();
  private previewMarks: HTMLCanvasElement | null = null;

  constructor(canvas: HTMLCanvasElement) {
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.canvas = canvas;
    this.ctx = ctx;
    this.follow = new FollowButton(ctx);
  }

  reset(cfg: Config): void {
    this.effects = new Effects(cfg.seed);
    this.rng = createRng(`${cfg.seed}:merge-sparks`);
    this.flashes = [];
    this.sparks = [];
    this.banner = null;
    this.final = null;
    this.recent = [];
    this.combo = null;
    this.since = new Map();
    this.shown = 0;
    this.bump = 0;
    this.clock = 0;
    this.slow = 0;
    // The same specks in every run of a seed, so the loop's last frame is its first.
    const dust = createRng(`${cfg.seed}:dust`);
    this.dust = Array.from({ length: DUST }, () => ({
      x: dust.range(60, W - 60),
      y: dust.range(180, H - 220),
      vy: dust.range(10, 34),
      size: dust.range(1.4, 3.6),
      color: RAINBOW[Math.floor(dust.next() * (RAINBOW.length - 1))],
      phase: dust.range(0, Math.PI * 2),
    }));
    if (cfg.look.follow) this.follow.load();
  }

  handle(events: MergeEvent[]): void {
    for (const e of events) {
      if (e.type === 'merge') {
        const color = FORM_COLORS[e.form];
        const r = FORM_R[e.form];
        this.flashes.push({ x: e.x, y: e.y, r, age: 0, color });
        for (let i = 0; i < 8 + e.form * 2 && this.sparks.length < 140; i++) {
          const a = this.rng.range(0, Math.PI * 2);
          const speed = this.rng.range(260, 620) * (0.7 + e.form * 0.1);
          this.sparks.push({ x: e.x + Math.cos(a) * r * 0.8, y: e.y + Math.sin(a) * r * 0.8, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, age: 0, color: i % 3 ? color : WHITE });
        }
        // Its points over it, bigger for the bigger forms.
        const size = 30 + e.form * 5;
        const text = `+${e.points}`;
        this.ctx.font = `800 ${size}px ${FONT}`;
        this.effects.float(e.x, e.y - r * 0.5, text, color, size, this.ctx.measureText(text).width);
        this.bump = 1;
        if (e.form >= 4) this.effects.kick(e.form - 2);
        this.recent = this.recent.filter((t) => this.clock - t < COMBO_GAP);
        this.recent.push(this.clock);
        if (this.recent.length >= COMBO_MIN) this.combo = { n: this.recent.length, x: e.x, y: e.y - r, age: 0 };
        if (e.first) {
          this.since.set(e.form, 0);
          if (e.form < FORMS - 1) this.banner = { form: e.form, age: 0 };
        }
        if (e.form === FORMS - 1) {
          this.final = 0;
          this.banner = null;
          this.effects.kick(14);
          this.flashes.push({ x: e.x, y: e.y, r: r * 1.05, age: 0, color: WHITE });
        }
      } else if (e.type === 'clear') {
        for (const p of e.pieces) {
          this.effects.debris(p.x - p.r, p.y - p.r, 2 * p.r, 2 * p.r, FORM_COLORS[p.form]);
          this.flashes.push({ x: p.x, y: p.y, r: p.r, age: 0, color: FORM_COLORS[p.form] });
        }
        this.effects.kick(10);
      } else if (e.type === 'drop' && !this.since.has(0)) this.since.set(0, 0);
    }
  }

  /** The winner card's confetti, gold and the last forms' colours. */
  celebrate(): void {
    this.effects.confetti([GOLD, WHITE, FORM_COLORS[6], GOLD, FORM_COLORS[4], WHITE], 240, W);
  }

  draw(world: MergeWorld, cfg: Config, dt: number, overlay: MergeOverlay): void {
    const ctx = this.ctx;
    this.effects.update(dt);
    this.age(dt, overlay.slow === true, world.score);
    const near = mergesAway(world);

    ctx.globalAlpha = 1;
    ctx.drawImage((this.stage ??= paintStage()), 0, 0);
    this.drawDust();
    const [sx, sy] = this.effects.offset();
    ctx.save();
    ctx.translate(sx, sy);
    this.drawTitle(cfg);
    // The boards and the ladder go as the winner card comes up: it says what they said.
    const hud = 1 - overlay.winner;
    this.drawBoards(world, cfg, hud);
    this.drawLadder(world, cfg, hud, near.steps === 1);
    this.drawGlass();
    if (near.pair) this.drawTension(near.pair);
    for (const f of this.flashes) this.drawFlash(f);
    for (const p of world.pieces) this.drawPiece(cfg, p);
    this.drawSparks();
    // The outline over the forms: one pressed against the ring is cut clean by it, never over it.
    this.drawJar();
    this.drawDropper();
    this.effects.drawTexts(ctx, FONT, STAGE);
    this.drawCombo();
    if (this.banner) this.drawBanner(cfg, this.banner.form, this.banner.age);
    if (this.final !== null && overlay.winner < 1) this.drawFinal(1 - overlay.winner);
    this.effects.drawPieces(ctx, false);
    if (world.winner === null) {
      const following = overlay.follow && overlay.follow.at !== null && world.time >= overlay.follow.at && world.time <= overlay.follow.at + FOLLOW_SHOW;
      if (this.slow > 0) this.drawSlowTag();
      else if (near.steps && !following) this.drawNear(near.steps);
    }
    ctx.restore();

    if (overlay.follow && overlay.follow.at !== null && world.winner === null && this.slow === 0) this.drawFollow(world.time - overlay.follow.at, sx, sy);
    if (overlay.winner > 0) {
      this.drawWinner(world, cfg, overlay);
      if (overlay.follow) this.drawEndFollow(world, overlay);
    }
    this.effects.drawPieces(ctx, true);
    if (overlay.loop && overlay.start) {
      ctx.globalAlpha = Math.min(1, overlay.loop);
      ctx.drawImage(overlay.start, 0, 0);
      ctx.globalAlpha = 1;
    }
    if (overlay.watermark) this.drawWatermark();
    if (overlay.preview) this.drawPreviewMarks();
  }

  private age(dt: number, slow: boolean, score: number): void {
    this.clock += dt;
    for (const f of this.flashes) f.age += dt;
    this.flashes = this.flashes.filter((f) => f.age < FLASH);
    for (const s of this.sparks) {
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.exp(-dt * 5);
      s.vy *= Math.exp(-dt * 5);
    }
    this.sparks = this.sparks.filter((s) => s.age < 0.4);
    if (this.banner && (this.banner.age += dt) > BANNER_SHOW) this.banner = null;
    if (this.combo && (this.combo.age += dt) > COMBO_SHOW) this.combo = null;
    if (this.final !== null) this.final += dt;
    for (const [form, since] of this.since) this.since.set(form, since + dt);
    for (const s of this.dust) {
      s.y -= s.vy * dt;
      if (s.y < 160) s.y += H - 380;
    }
    // The board counts up to the score in about a quarter second, never past it, and lands on it.
    this.shown += (score - this.shown) * Math.min(1, dt * 12);
    if (score - this.shown < 1) this.shown = score;
    this.bump = Math.max(0, this.bump - dt * 4);
    this.slow = slow ? this.slow + dt : 0;
  }

  // ── The stage and the title ──────────────────────────────────────────────

  /** The specks of light drifting up the stage, each twinkling on its own beat. */
  private drawDust(): void {
    const ctx = this.ctx;
    ctx.save();
    for (const s of this.dust) {
      ctx.globalAlpha = 0.18 + 0.22 * (0.5 + 0.5 * Math.sin(this.clock * 2.2 + s.phase));
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawTitle(cfg: Config): void {
    const ctx = this.ctx;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.letterSpacing = '8px';
    ctx.font = `800 30px ${FONT}`;
    ctx.fillStyle = MUTED;
    // Centred on the letters, not on the trailing letter spacing.
    ctx.fillText(`${mergeSet(cfg.merge.set).label.toUpperCase()} · ${FORMS} FORMS`, W / 2 + 4, SET_Y);
    const headline = openingQuestion(cfg).toUpperCase().replace(/\.$/, '');
    ctx.letterSpacing = '1px';
    fitFont(ctx, headline, TITLE_W, 80, 900);
    ctx.fillStyle = WHITE;
    ctx.fillText(headline, W / 2, HEADLINE_Y);
    ctx.letterSpacing = '0px';
  }

  // ── The boards ───────────────────────────────────────────────────────────

  /**
   * Either side of the neck: the SCORE, whole and with its separator, bumping as a merge adds to
   * it; and the BIGGEST form so far, its picture in its colour, "6/8" and its name.
   */
  private drawBoards(world: MergeWorld, cfg: Config, alpha: number): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    // The score's board.
    const left = W / 2 - BOARD_X;
    this.board(left, GOLD);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = '5px';
    ctx.font = `800 20px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText('SCORE', left + 2.5, BOARD_Y - 24);
    ctx.letterSpacing = '1px';
    const score = formatBig(BigInt(Math.round(this.shown)), cfg.look.separator);
    ctx.save();
    ctx.translate(left, BOARD_Y + 14);
    const k = 1 + 0.1 * this.bump;
    ctx.scale(k, k);
    fitFont(ctx, score, BOARD_W - 36, 46, 900);
    ctx.fillStyle = WHITE;
    ctx.fillText(score, 0, 0);
    ctx.restore();
    // The biggest form's board.
    const right = W / 2 + BOARD_X;
    const top = world.top;
    const color = FORM_COLORS[top];
    this.board(right, color);
    const px = right - BOARD_W / 2 + 50;
    ctx.drawImage(this.glow(color), px - 46, BOARD_Y - 46, 92, 92);
    this.picture(formPicture(cfg.merge.set, top), px, BOARD_Y, 30, 0, color, 4);
    ctx.textAlign = 'left';
    ctx.letterSpacing = '4px';
    ctx.font = `800 20px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(`BIGGEST · ${top + 1}/${FORMS}`, px + 44, BOARD_Y - 22);
    ctx.letterSpacing = '0.5px';
    const name = mergeSet(cfg.merge.set).forms[top].name.toUpperCase();
    fitFont(ctx, name, BOARD_W - 112, 30, 900);
    ctx.fillStyle = WHITE;
    ctx.fillText(name, px + 44, BOARD_Y + 16);
    ctx.letterSpacing = '0px';
    ctx.restore();
  }

  /** A board's panel centred at x, its top edge lit in `accent`. */
  private board(x: number, accent: string): void {
    const ctx = this.ctx;
    const left = x - BOARD_W / 2;
    const top = BOARD_Y - BOARD_H / 2;
    roundRect(ctx, left, top, BOARD_W, BOARD_H, 22);
    ctx.fillStyle = rgba(PANEL, 0.92);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = EDGE;
    ctx.stroke();
    ctx.save();
    roundRect(ctx, left, top, BOARD_W, BOARD_H, 22);
    ctx.clip();
    ctx.fillStyle = accent;
    ctx.fillRect(left, top, BOARD_W, 4);
    ctx.restore();
  }

  // ── The ladder ───────────────────────────────────────────────────────────

  /**
   * The eight forms on a line under the jar, smallest first. The line is lit up to the biggest
   * made, in the forms' colours; each made so far is its picture in a ring of its colour, popping
   * in as it is first made, with how many of it are in the jar now; the rest a dark place with
   * "?", the final form's ringed in gold, beating once it is one merge away. `alpha` fades it for
   * the winner card.
   */
  private drawLadder(world: MergeWorld, cfg: Config, alpha: number, near: boolean): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    const y = ROSTER_Y;
    const x0 = W / 2 - ((FORMS - 1) / 2) * ROSTER_STEP;
    const at = (k: number) => x0 + k * ROSTER_STEP;
    const made = (k: number) => (k === 0 ? world.drops > 0 : world.made[k] >= 0);
    const counts = new Array<number>(FORMS).fill(0);
    for (const p of world.pieces) counts[p.form]++;
    ctx.save();
    ctx.globalAlpha = alpha;
    // The line, dark all along, lit to the biggest made.
    ctx.lineCap = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = EDGE;
    ctx.beginPath();
    ctx.moveTo(at(0), y);
    ctx.lineTo(at(FORMS - 1), y);
    ctx.stroke();
    if (world.top > 0) {
      const lit = ctx.createLinearGradient(at(0), 0, at(world.top), 0);
      for (let k = 0; k <= world.top; k++) lit.addColorStop(k / world.top, FORM_COLORS[k]);
      ctx.strokeStyle = lit;
      ctx.beginPath();
      ctx.moveTo(at(0), y);
      ctx.lineTo(at(world.top), y);
      ctx.stroke();
    }
    for (let k = 0; k < FORMS; k++) {
      const x = at(k);
      const color = FORM_COLORS[k];
      const last = k === FORMS - 1;
      if (!made(k)) {
        const beat = last && near ? 1 + 0.14 * Math.max(0, 1 - ((this.clock % 0.6) / 0.25)) : 1;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(beat, beat);
        if (last && near) ctx.drawImage(this.glow(GOLD), -ROSTER_R * 2, -ROSTER_R * 2, ROSTER_R * 4, ROSTER_R * 4);
        ctx.beginPath();
        ctx.arc(0, 0, ROSTER_R, 0, Math.PI * 2);
        ctx.fillStyle = PANEL;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = last ? rgba(GOLD, 0.85) : EDGE;
        ctx.stroke();
        ctx.font = `900 30px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = last ? GOLD : MUTED;
        ctx.fillText('?', 0, 2);
        ctx.restore();
        continue;
      }
      const since = this.since.get(k) ?? Infinity;
      const pop = easeOutBack(Math.min(1, since / ROSTER_POP));
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(pop, pop);
      if (k === world.top) ctx.drawImage(this.glow(color), -ROSTER_R * 1.9, -ROSTER_R * 1.9, ROSTER_R * 3.8, ROSTER_R * 3.8);
      ctx.beginPath();
      ctx.arc(0, 0, ROSTER_R, 0, Math.PI * 2);
      ctx.fillStyle = PANEL;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = color;
      ctx.stroke();
      this.picture(formPicture(cfg.merge.set, k), 0, 0, ROSTER_R - 4, 0, color, 0);
      // How many of it are in the jar, on its corner.
      const n = counts[k];
      if (n > 0 && world.winner === null) {
        const text = `×${n}`;
        ctx.font = `900 19px ${FONT}`;
        const w = Math.max(30, ctx.measureText(text).width + 14);
        roundRect(ctx, ROSTER_R * 0.55 - w / 2, ROSTER_R * 0.55, w, 24, 12);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = STAGE;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = STAGE;
        ctx.fillText(text, ROSTER_R * 0.55, ROSTER_R * 0.55 + 13);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // ── The jar ──────────────────────────────────────────────────────────────

  /** The jar's inside, a breath lighter toward its edge, and the glass's two shines. */
  private drawGlass(): void {
    const ctx = this.ctx;
    const glass = ctx.createRadialGradient(JAR.x, JAR.y, JAR.r * 0.5, JAR.x, JAR.y, JAR.r);
    glass.addColorStop(0, 'rgba(255, 255, 255, 0.012)');
    glass.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.arc(JAR.x, JAR.y, JAR.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = WHITE;
    ctx.globalAlpha = 0.1;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(JAR.x, JAR.y, JAR.r - 22, Math.PI * 1.08, Math.PI * 1.38);
    ctx.stroke();
    ctx.globalAlpha = 0.06;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(JAR.x, JAR.y, JAR.r - 22, Math.PI * 1.43, Math.PI * 1.5);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * The outline: the neck's two walls down from its top, and the ring round from one to the other,
   * one path in the rainbow turning round the jar's middle; a wide faint stroke of it under a fine
   * one, for its glow (a shadow cannot take a gradient's colours).
   */
  private drawJar(): void {
    const ctx = this.ctx;
    const r = JAR.r + RING_W / 2;
    const side = NECK_HALF + RING_W / 2;
    const meet = Math.sqrt(r * r - side * side);
    const left = Math.atan2(-meet, -side);
    const right = Math.atan2(-meet, side);
    ctx.save();
    ctx.strokeStyle = this.rainbow();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(JAR.x - side, NECK_TOP);
    ctx.lineTo(JAR.x - side, JAR.y - meet);
    ctx.arc(JAR.x, JAR.y, r, left, right, true);
    ctx.lineTo(JAR.x + side, NECK_TOP);
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 26;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = RING_W;
    ctx.stroke();
    ctx.restore();
  }

  /** The rainbow, turned to this frame. */
  private rainbow(): CanvasGradient {
    const paint = this.ctx.createConicGradient(this.clock * RAINBOW_TURN, JAR.x, JAR.y);
    RAINBOW.forEach((c, i) => paint.addColorStop(i / (RAINBOW.length - 1), c));
    return paint;
  }

  /** The dropper capping the neck, the drops coming out from under it: a dark capsule in the rainbow's frame, a light in its slot. */
  private drawDropper(): void {
    const ctx = this.ctx;
    const w = 2 * NECK_HALF + 76;
    const h = 30;
    const top = NECK_TOP - 24;
    roundRect(ctx, JAR.x - w / 2, top, w, h, h / 2);
    ctx.fillStyle = PANEL;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = this.rainbow();
    ctx.stroke();
    const glow = 0.55 + 0.45 * Math.sin(this.clock * 6);
    roundRect(ctx, JAR.x - NECK_HALF + 6, top + h / 2 - 3, 2 * NECK_HALF - 12, 6, 3);
    ctx.fillStyle = rgba(WHITE, 0.35 + 0.4 * glow);
    ctx.fill();
  }

  /** A form: its colour's glow, and its picture turned as it rolls. */
  private drawPiece(cfg: Config, p: Piece): void {
    const ctx = this.ctx;
    const color = FORM_COLORS[p.form];
    const g = p.r * (p.form === FORMS - 1 ? 1.9 : 1.55);
    ctx.drawImage(this.glow(color), p.x - g, p.y - g, 2 * g, 2 * g);
    this.picture(formPicture(cfg.merge.set, p.form), p.x, p.y, p.r, p.a, color, Math.max(3, p.r * 0.08));
  }

  /**
   * The two whose merge is the next step to the final form (mergesAway): a gold dashed line between
   * them, running, and a gold ring round each, both pulsing on the heartbeat.
   */
  private drawTension(two: [Piece, Piece]): void {
    const ctx = this.ctx;
    const beat = Math.max(0, 1 - (this.clock % 0.6) / 0.3);
    const [a, b] = two;
    ctx.save();
    ctx.globalAlpha = 0.5 + 0.5 * beat;
    ctx.strokeStyle = GOLD;
    ctx.lineCap = 'round';
    ctx.lineWidth = 6;
    ctx.setLineDash([22, 16]);
    ctx.lineDashOffset = -this.clock * 80;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 5;
    for (const p of two) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 10 + 8 * beat, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * A form's picture in a circle of radius `r` at x, y, turned by `angle`: an emoji whole, a
   * little bigger than the circle (EMOJI_FILL); a flag or a club clipped to it, in a ring of
   * `color` `ring` wide, with a soft shine. Its colour alone until the picture has loaded.
   */
  private picture(picture: FormPicture | undefined, x: number, y: number, r: number, angle: number, color: string, ring: number): void {
    const ctx = this.ctx;
    if (!picture || picture.disc) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      if (!picture) return;
      const inner = r - ring;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, inner, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.drawImage(picture.canvas, -inner, -inner, 2 * inner, 2 * inner);
      ctx.rotate(-angle);
      const shine = ctx.createRadialGradient(-inner * 0.4, -inner * 0.5, inner * 0.05, -inner * 0.2, -inner * 0.2, inner * 1.1);
      shine.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
      shine.addColorStop(0.45, 'rgba(255, 255, 255, 0.04)');
      shine.addColorStop(1, 'rgba(0, 0, 0, 0.2)');
      ctx.fillStyle = shine;
      ctx.fillRect(-inner, -inner, 2 * inner, 2 * inner);
      ctx.restore();
      return;
    }
    const size = 2 * r * EMOJI_FILL * picture.scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.drawImage(picture.canvas, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  /** A soft round glow of `color`, painted once and drawn at any size. */
  private glow(color: string): HTMLCanvasElement {
    let canvas = this.glows.get(color);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      const g = ctx.createRadialGradient(64, 64, 36, 64, 64, 64);
      g.addColorStop(0, rgba(color, 0.42));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      this.glows.set(color, canvas);
    }
    return canvas;
  }

  /** A merge's flash: a ring of the new form's colour growing out from it and fading. */
  private drawFlash(f: Flash): void {
    const ctx = this.ctx;
    const t = f.age / FLASH;
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.9;
    ctx.strokeStyle = f.color;
    ctx.lineWidth = Math.max(3, f.r * 0.12) * (1 - t * 0.6);
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * (1 + t * 0.6), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawSparks(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    for (const s of this.sparks) {
      ctx.globalAlpha = 1 - s.age / 0.4;
      ctx.strokeStyle = s.color;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.035, s.y - s.vy * 0.035);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** COMBO ×5 over the latest of a quick run of merges, gold, popping and rising; kept inside the jar's width. */
  private drawCombo(): void {
    const c = this.combo;
    if (!c) return;
    const ctx = this.ctx;
    const text = `COMBO ×${c.n}`;
    ctx.save();
    ctx.font = `900 44px ${FONT}`;
    ctx.letterSpacing = '2px';
    const w = ctx.measureText(text).width;
    const x = Math.max(JAR.x - JAR.r + w / 2 + 20, Math.min(JAR.x + JAR.r - w / 2 - 20, c.x));
    const y = Math.max(NECK_TOP + 190, c.y - 60 - c.age * 40);
    const pop = easeOutBack(Math.min(1, c.age / 0.2));
    ctx.globalAlpha = Math.min(1, (COMBO_SHOW - c.age) / 0.3);
    ctx.translate(x, y);
    ctx.rotate(-0.06);
    ctx.scale(pop, pop);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    outlined(ctx, text, 0, 0, GOLD, STAGE, 11);
    ctx.restore();
  }

  /**
   * A form made for the first time: a banner over the jar, its picture big in its colour, NEW FORM
   * and its place ("4/8") and its name, popping in and fading as the next comes.
   */
  private drawBanner(cfg: Config, form: number, age: number): void {
    const ctx = this.ctx;
    const color = FORM_COLORS[form];
    const name = mergeSet(cfg.merge.set).forms[form].name.toUpperCase();
    const w = 640;
    const h = 156;
    const pop = easeOutBack(Math.min(1, age / 0.25));
    ctx.save();
    ctx.globalAlpha = Math.min(1, (BANNER_SHOW - age) / 0.3);
    ctx.translate(W / 2, BANNER_Y - Math.max(0, age - 1) * 30);
    ctx.scale(pop, pop);
    ctx.save();
    ctx.shadowColor = rgba(color, 0.6);
    ctx.shadowBlur = 50;
    roundRect(ctx, -w / 2, -h / 2, w, h, 34);
    ctx.fillStyle = rgba(PANEL, 0.94);
    ctx.fill();
    ctx.restore();
    roundRect(ctx, -w / 2, -h / 2, w, h, 34);
    ctx.lineWidth = 5;
    ctx.strokeStyle = color;
    ctx.stroke();
    const px = -w / 2 + 92;
    ctx.drawImage(this.glow(color), px - 90, -90, 180, 180);
    this.picture(formPicture(cfg.merge.set, form), px, 0, 58, 0, color, 6);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = '6px';
    ctx.font = `800 26px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(`NEW FORM · ${form + 1}/${FORMS}`, px + 88, -32);
    ctx.letterSpacing = '1px';
    fitFont(ctx, name, w - 200, 62, 900);
    ctx.fillStyle = WHITE;
    ctx.fillText(name, px + 86, 22);
    ctx.letterSpacing = '0px';
    ctx.restore();
  }

  /** FINAL FORM! over the jar, gold, slammed in and beating, from the final merge to the winner card; `alpha` fades it under the card. */
  private drawFinal(alpha: number): void {
    const age = this.final ?? 0;
    const ctx = this.ctx;
    const pop = age < 0.3 ? 1.6 - 0.6 * easeOutBack(age / 0.3) : 1 + 0.04 * Math.sin(age * 9);
    ctx.save();
    ctx.globalAlpha = alpha * Math.min(1, age / 0.12);
    ctx.translate(W / 2, FINAL_Y);
    ctx.rotate(-0.05);
    ctx.scale(pop, pop);
    ctx.font = `900 112px ${FONT}`;
    ctx.letterSpacing = '3px';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = rgba(GOLD, 0.8);
    ctx.shadowBlur = 40;
    outlined(ctx, 'FINAL FORM!', 0, 0, GOLD, STAGE, 18);
    ctx.restore();
  }

  /** ONE MERGE AWAY or TWO MERGES AWAY under the jar, gold and beating with the heart. */
  private drawNear(steps: 1 | 2): void {
    const ctx = this.ctx;
    const beat = 1 + 0.08 * Math.max(0, 1 - (this.clock % 0.6) / 0.25);
    ctx.save();
    ctx.translate(W / 2, FOOTER_Y);
    ctx.scale(beat, beat);
    ctx.font = `900 36px ${FONT}`;
    ctx.letterSpacing = '3px';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    outlined(ctx, steps === 1 ? 'ONE MERGE AWAY!' : 'TWO MERGES AWAY', 1.5, 2, GOLD, STAGE, 8);
    ctx.restore();
  }

  /** A red dot and SLOW MOTION under the jar, in the middle, while the last moment before the final form plays slowed. */
  private drawSlowTag(): void {
    const ctx = this.ctx;
    const pop = easeOutBack(Math.min(1, this.slow / 0.2));
    ctx.save();
    ctx.translate(W / 2, FOOTER_Y);
    ctx.scale(pop, pop);
    ctx.font = `900 34px ${FONT}`;
    ctx.letterSpacing = '2px';
    const left = -(40 + ctx.measureText('SLOW MOTION').width) / 2;
    ctx.fillStyle = FOLLOW_RED;
    ctx.beginPath();
    ctx.arc(left + 13, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = WHITE;
    ctx.fillText('SLOW MOTION', left + 40, 2);
    ctx.letterSpacing = '0px';
    ctx.restore();
  }

  // ── The follow button, the winner, the watermark ────────────────────────

  /** The follow button under the jar, `age` seconds after it pops in, tapped as the other games' are. */
  private drawFollow(age: number, sx: number, sy: number): void {
    if (age < 0 || age > FOLLOW_SHOW) return;
    const ctx = this.ctx;
    const size = 34;
    const pop = easeOutBack(Math.min(1, age / 0.25));
    ctx.save();
    ctx.globalAlpha = Math.min(1, (FOLLOW_SHOW - age) / 0.35);
    ctx.save();
    ctx.translate(W / 2 + sx, FOOTER_Y + sy);
    ctx.scale(pop, pop);
    this.follow.draw(size, FOLLOW_RED, age - FOLLOW_RACE_TAP, FOLLOW_STYLE);
    ctx.restore();
    this.follow.drawHand(W / 2 + this.follow.plusX(size), FOOTER_Y + size * FOLLOW_PAD, age - FOLLOW_RACE_TAP, RACE_HAND);
    ctx.restore();
  }

  /** The follow button under the winner card, tapped and left as FOLLOWING. */
  private drawEndFollow(world: MergeWorld, overlay: MergeOverlay): void {
    const age = overlay.age - FOLLOW_IN;
    if (world.winner === null || age < 0) return;
    const ctx = this.ctx;
    const size = 46;
    ctx.save();
    ctx.globalAlpha = overlay.winner;
    ctx.save();
    ctx.translate(W / 2, FOLLOW_Y);
    const pop = easeOutBack(Math.min(1, age / 0.3));
    ctx.scale(pop, pop);
    this.follow.draw(size, FOLLOW_RED, overlay.age - FOLLOW_TAP, FOLLOW_STYLE);
    ctx.restore();
    this.follow.drawHand(W / 2 + this.follow.plusX(size), FOLLOW_Y + size * FOLLOW_PAD, overlay.age - FOLLOW_TAP, END_HAND);
    ctx.restore();
  }

  /**
   * The final form big over a dark card framed in gold: FINAL FORM, its name, the score, and how
   * many drops and seconds it took, the last line; under the name, the eight forms it came up
   * through, in a row.
   */
  private drawWinner(world: MergeWorld, cfg: Config, overlay: MergeOverlay): void {
    const ctx = this.ctx;
    if (world.winner === null) return;
    const form = world.timedOut ? world.top : FORMS - 1;
    const color = FORM_COLORS[form];
    const name = mergeSet(cfg.merge.set).forms[form].name.toUpperCase();
    const cta = cfg.look.cta.trim().toUpperCase();
    ctx.save();
    ctx.globalAlpha = overlay.winner;
    ctx.fillStyle = rgba(STAGE, 0.8);
    ctx.fillRect(0, 0, W, H);
    const pop = easeOutBack(Math.min(1, overlay.age / 0.45));
    ctx.translate(W / 2, CARD_Y);
    ctx.scale(pop, pop);
    const cw = 860;
    const ch = cta ? 560 : 480;
    const top = -ch / 2;
    ctx.save();
    ctx.shadowColor = rgba(color, 0.55);
    ctx.shadowBlur = 60;
    roundRect(ctx, -cw / 2, top, cw, ch, 36);
    ctx.fillStyle = PANEL;
    ctx.fill();
    ctx.restore();
    roundRect(ctx, -cw / 2, top, cw, ch, 36);
    ctx.lineWidth = 6;
    ctx.strokeStyle = color;
    ctx.stroke();
    // The final form over the card's top edge, on a disc of the panel ringed in its colour.
    ctx.drawImage(this.glow(color), -230, top - 30 - 230, 460, 460);
    ctx.beginPath();
    ctx.arc(0, top - 30, 132, 0, Math.PI * 2);
    ctx.fillStyle = PANEL;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = color;
    ctx.stroke();
    this.picture(formPicture(cfg.merge.set, form), 0, top - 30, 118, 0, color, 10);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = '8px';
    ctx.font = `800 32px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(world.timedOut ? "TIME'S UP · THE BIGGEST MADE" : 'FINAL FORM', 4, top + 152);
    ctx.letterSpacing = '2px';
    fitFont(ctx, name, cw - 100, 96, 900);
    ctx.fillStyle = WHITE;
    ctx.fillText(name, 0, top + 236);
    ctx.letterSpacing = '0px';
    // The ladder it came up, small: every form made, smallest first.
    const step = 74;
    for (let k = 0; k < FORMS; k++) {
      const x = (k - (FORMS - 1) / 2) * step;
      const made = k === 0 || world.made[k] >= 0;
      ctx.beginPath();
      ctx.arc(x, top + 322, 26, 0, Math.PI * 2);
      ctx.fillStyle = STAGE;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = made ? FORM_COLORS[k] : EDGE;
      ctx.stroke();
      if (made) this.picture(formPicture(cfg.merge.set, k), x, top + 322, 22, 0, FORM_COLORS[k], 0);
    }
    ctx.fillStyle = MUTED;
    const score = formatBig(BigInt(world.score), cfg.look.separator);
    const result = `Score ${score} · ${world.drops.toLocaleString('en-US')} drops · ${world.winTime.toFixed(1)} s`;
    fitFont(ctx, result, cw - 100, 36, 700);
    ctx.fillText(result, 0, top + 396);
    if (cta) {
      ctx.letterSpacing = '3px';
      fitFont(ctx, cta, cw - 100, 42, 900);
      ctx.fillStyle = color;
      ctx.fillText(cta, 0, top + 478);
      ctx.letterSpacing = '0px';
    }
    ctx.restore();
  }

  /** The preview marks (draw.ts paintPreviewMarks): the site's host across the frame at 14 % while the studio plays a preview, never in a take. */
  private drawPreviewMarks(): void {
    let layer = this.previewMarks;
    if (!layer) {
      layer = paintPreviewMarks(WHITE);
      // Kept only once Rubik is there, or it would keep the fallback face for good.
      if (document.fonts.check(PREVIEW_MARK_FONT)) this.previewMarks = layer;
    }
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  /** The free plan's mark and the site's host, centred under the jar, above the platforms' caption zone. */
  private drawWatermark(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.letterSpacing = '0.5px';
    ctx.font = `800 32px ${FONT}`;
    const width = ctx.measureText(SITE_HOST).width;
    const left = W / 2 - (width + 52) / 2;
    drawMark(ctx, left, WATERMARK_Y - 21, 42);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = WHITE;
    ctx.fillText(SITE_HOST, left + 52, WATERMARK_Y + 2);
    ctx.restore();
  }
}

/**
 * When the follow button pops up in a merge, in its seconds: as near 45 % of it as the new forms'
 * banners allow, clear of each (BANNER_SHOW) and done before the slow motion into the final form;
 * null when 20–80 % of the run has no such room. Its line is the slow motion tag's and ONE MERGE
 * AWAY's, which give way to it.
 */
export function mergeFollowAt(outcome: MergeOutcome): number | null {
  const busy: [number, number][] = outcome.reveals.slice(1, FORMS - 1).filter((t) => t >= 0).map((t) => [t - 0.3, t + BANNER_SHOW + 0.2]);
  const clear = (t: number) => busy.every(([from, to]) => t + FOLLOW_SHOW <= from || t >= to);
  const mid = outcome.time * 0.45;
  for (let k = 0; k < 160; k++) {
    const t = mid + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.25;
    if (t >= outcome.time * 0.2 && t + FOLLOW_SHOW <= outcome.time * 0.8 && clear(t)) return t;
  }
  return null;
}

/** The stage: black, lit a little behind the jar, so the frame is not a flat hole on a phone's OLED. */
function paintStage(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = STAGE;
  ctx.fillRect(0, 0, W, H);
  const light = ctx.createRadialGradient(JAR.x, JAR.y, 0, JAR.x, JAR.y, JAR.r * 1.6);
  light.addColorStop(0, STAGE_LIT);
  light.addColorStop(1, rgba(STAGE_LIT, 0));
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);
  return canvas;
}
