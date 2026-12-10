import { introLine, synthesize, VOICES } from '../src/audio/narration.ts';
import { loadFlags } from '../src/battle/flags.ts';
import { mergeConfig, PRESETS, switchGame, type Config, type Skin } from '../src/config.ts';
import { H, W } from '../src/layout.ts';
import { BattleRenderer } from '../src/render/battle.ts';
import { MatchRenderer } from '../src/render/match.ts';
import { drawMark } from '../src/render/draw.ts';
import { Renderer } from '../src/render/renderer.ts';
import { SITE_HOST } from '../shared/site.ts';
import { heroConfig } from '../src/site/hero.ts';
import { BattleWorld, STRIDE, predictBattle } from '../src/sim/battle.ts';
import { balanceBattle } from '../src/sim/battle-balance.ts';
import { MATCH_STEP, MatchWorld, predictMatch } from '../src/sim/match.ts';
import { balanceMatch } from '../src/sim/match-balance.ts';
import { SHOWCASES, matchConfig } from '../src/site/pitch.ts';
import { STEP } from '../src/sim/types.ts';
import { createWorld, finishTimes, predict } from '../src/sim/world.ts';
import { SLOWMO, SLOWMO_TAIL } from '../src/pacing.ts';
import { SHOWCASES as BATTLES } from '../src/site/arena.ts';

// The public site's images, drawn by the studio's own renderers (docs/website.md says when to
// remake them): the hero's first frame, which must match the first frame src/site/hero.ts draws,
// the three looks mid-race, a frame of each game for the Games cards, and the 1200×630 Open Graph
// image; and, on a press, the narrator's opening that the home page plays, said by the studio's
// own Kokoro. Only built with STILLS=1 (vite.config.ts); each is offered as a download, to be
// saved under public/.

/** The part of the frame a look's thumbnail shows, as in the studio's look picker (src/app.ts THUMB). */
const THUMB = { x: 60, y: 168, w: 960, h: 832 };

const out = document.querySelector('#out')!;

/** An image to download, to be saved at `dir`/`path` (public/ unless said). */
function offer(canvas: HTMLCanvasElement, path: string, type: string, quality?: number, dir = 'public'): void {
  const url = canvas.toDataURL(type, quality);
  const img = Object.assign(document.createElement('img'), { src: url, alt: path });
  const a = Object.assign(document.createElement('a'), { href: url, download: path.split('/').pop()!, textContent: `${dir}/${path}` });
  a.dataset.path = path;
  const figure = document.createElement('figure');
  figure.append(img, a);
  out.append(figure);
}

function scaled(source: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, w: number, h: number): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
  return canvas;
}

/**
 * `source` scaled to half its size `times` times over, each half its own drawing: every pixel the
 * average of four. One step from 1080 to 270, or a browser's own scaling of a bigger image down
 * to a card, samples rather than averages, and an Arena Clash's hundreds of fine strings beat
 * against the pixels in waves (moiré); halved step by step they blend into the wedge they make.
 */
function halved(source: HTMLCanvasElement, times: number): HTMLCanvasElement {
  let canvas = source;
  for (let i = 0; i < times; i++) canvas = scaled(canvas, 0, 0, canvas.width, canvas.height, canvas.width / 2, canvas.height / 2);
  return canvas;
}

/** The race `at` (0..1) of the way to the predicted win, drawn as playback would: trails and all. */
function midRace(cfg: Config, at: number): HTMLCanvasElement {
  const renderer = new Renderer(document.createElement('canvas'));
  renderer.reset(cfg);
  const world = createWorld(cfg);
  const until = predict(cfg).time * at;
  while (world.time < until) {
    for (let i = 0; i < 4; i++) world.step(STEP);
    renderer.handle(world.drain(), world, cfg);
    renderer.draw(world, cfg, 1 / 60, { winner: 0, age: 0 });
  }
  return renderer.canvas;
}

/**
 * The Games card's Arena Clash: the four biggest countries by people and land (the owner's pick),
 * balanced to 30 s, with the title it opens on.
 */
const SHOWCASE = { flags: ['cn', 'in', 'us', 'ru'], question: 'Which flag survives?', seed: '7' };

/**
 * An Arena Clash `at` (0..1) of the way to the predicted win, drawn as playback would: trails,
 * ripples, the balls a step ahead. Then on to the first moment with no number in the air (QUIET
 * seconds since the last bounce's "+10" and the last cut's "-34", within MAX_WAIT): on a still card
 * they read as stuck to the balls.
 */
const QUIET = 0.9;
const MAX_WAIT = 4;
async function midBattle(cfg: Config, at: number): Promise<HTMLCanvasElement> {
  await loadFlags(cfg.battle.flags);
  const renderer = new BattleRenderer(document.createElement('canvas'));
  renderer.reset(cfg);
  const world = new BattleWorld(cfg);
  const until = predictBattle(cfg).time * at;
  let acc = 0;
  let quiet = 0;
  while (world.time < until || (quiet < QUIET && world.time < until + MAX_WAIT)) {
    acc += 1 / 60;
    while (acc >= world.nextStep) {
      acc -= world.nextStep;
      world.step();
    }
    const events = world.drain();
    quiet = events.some((e) => e.type === 'tie' || e.type === 'cut') ? 0 : quiet + 1 / 60;
    renderer.handle(events, world, cfg);
    renderer.draw(world, cfg, 1 / 60, { winner: 0, age: 0, lead: (acc / world.nextStep) * STRIDE });
  }
  return renderer.canvas;
}

/**
 * A Goal Rush `at` (0..1) of the way through its match, drawn as playback would: trails, ripples,
 * the board's numbers; then on to a moment at least QUIET_GOAL seconds after the last goal or post,
 * so the card shows the match with goals on its board and none being celebrated (GOAL! across a
 * still card reads as the game, not a moment of it, and POST! as stuck beside the ball). Kits only:
 * the stills page asks for no picture.
 */
const QUIET_GOAL = 1.6;
function midMatch(cfg: Config, at: number): HTMLCanvasElement {
  const renderer = new MatchRenderer(document.createElement('canvas'));
  renderer.reset(cfg);
  const world = new MatchWorld(cfg);
  const until = predictMatch(cfg).time * at;
  let since = Infinity;
  let acc = 0;
  while (world.time < until || since < QUIET_GOAL || world.stopped >= 0) {
    acc += 1 / 60;
    while (acc >= MATCH_STEP) {
      acc -= MATCH_STEP;
      world.step();
    }
    const events = world.drain();
    since = events.some((e) => e.type === 'goal' || e.type === 'post') ? 0 : since + 1 / 60;
    renderer.handle(events, world, cfg);
    renderer.draw(world, cfg, 1 / 60, { winner: 0, age: 0, ahead: acc });
  }
  return renderer.canvas;
}

/** A copy of a canvas as it is now: the frame a moment keeps. */
const snap = (source: HTMLCanvasElement) => scaled(source, 0, 0, source.width, source.height, source.width, source.height);

/**
 * A Ball Race's moments for its page (games/ball-race.html), as the phones play it: half way, the
 * last layers, and the winner card (its margin measured as the studio measures it).
 */
function raceMoments(cfg: Config): Record<string, HTMLCanvasElement> {
  const renderer = new Renderer(document.createElement('canvas'));
  renderer.reset(cfg);
  const world = createWorld(cfg);
  const outcome = predict(cfg);
  const out: Record<string, HTMLCanvasElement> = {};
  while (world.winner === null) {
    for (let i = 0; i < 4; i++) world.step(STEP);
    renderer.handle(world.drain(), world, cfg);
    renderer.draw(world, cfg, 1 / 60, { winner: 0, age: 0 });
    if (!out.mid && world.time >= outcome.time * 0.5) out.mid = snap(renderer.canvas);
    if (!out.last && world.time >= outcome.time * 0.95) out.last = snap(renderer.canvas);
  }
  const finish = finishTimes(cfg, outcome.time + 30);
  renderer.celebrate(world);
  for (let age = 0; age < 1.2; age += 1 / 60) {
    world.step(STEP * SLOWMO);
    renderer.handle(world.drain(), world, cfg);
    renderer.draw(world, cfg, 1 / 60, { winner: Math.min(1, age / 0.35), age, margin: Math.abs(finish[0] - finish[1]) });
  }
  out.winner = snap(renderer.canvas);
  return out;
}

/**
 * An Arena Clash's moments for its page (games/arena-clash.html): the fans tied at the start, the
 * strings crossing a third of the way in, the first flag out, the last two, and the winner card.
 */
function battleMoments(cfg: Config): Record<string, HTMLCanvasElement> {
  const renderer = new BattleRenderer(document.createElement('canvas'));
  renderer.reset(cfg);
  const world = new BattleWorld(cfg);
  const outcome = predictBattle(cfg);
  const out: Record<string, HTMLCanvasElement> = {};
  let acc = 0;
  let outAt = -1;
  let t = 0;
  while (world.winner === null) {
    t += 1 / 60;
    acc += 1 / 60;
    while (acc >= world.nextStep) {
      acc -= world.nextStep;
      world.step();
    }
    const events = world.drain();
    if (outAt < 0 && events.some((e) => e.type === 'out')) outAt = t;
    renderer.handle(events, world, cfg);
    renderer.draw(world, cfg, 1 / 60, { winner: 0, age: 0, lead: (acc / world.nextStep) * STRIDE });
    if (!out.start && t >= 1.2) out.start = snap(renderer.canvas);
    if (!out.mid && world.time >= outcome.time * 0.33) out.mid = snap(renderer.canvas);
    if (!out.out && outAt >= 0 && t >= outAt + 0.35) out.out = snap(renderer.canvas);
    if (!out.last && world.time >= outcome.time * 0.9) out.last = snap(renderer.canvas);
  }
  renderer.celebrate(world, cfg);
  for (let age = 0; age < 1.2; age += 1 / 60) {
    acc += SLOWMO / 60;
    while (acc >= world.nextStep) {
      acc -= world.nextStep;
      world.step();
    }
    renderer.handle(world.drain(), world, cfg);
    renderer.draw(world, cfg, 1 / 60, { winner: Math.min(1, age / 0.35), age, lead: (acc / world.nextStep) * STRIDE });
  }
  out.winner = snap(renderer.canvas);
  return out;
}

/**
 * A Goal Rush's moments for its page (games/goal-rush.html): the kick-off, the first goal as GOAL!
 * lands and its half of the crowd jumps, half time, FULL TIME, and the winner card.
 */
function matchMoments(cfg: Config): Record<string, HTMLCanvasElement> {
  const renderer = new MatchRenderer(document.createElement('canvas'));
  renderer.reset(cfg);
  const world = new MatchWorld(cfg);
  const out: Record<string, HTMLCanvasElement> = {};
  let acc = 0;
  let t = 0;
  const at = { goal: -1, half: -1, whistle: -1 };
  const step = (dt: number) => {
    acc += dt;
    while (acc >= MATCH_STEP) {
      acc -= MATCH_STEP;
      world.step();
    }
    const events = world.drain();
    for (const e of events) {
      if (e.type === 'goal' && at.goal < 0 && e.goal.time > 3) at.goal = t;
      if (e.type === 'half') at.half = t;
      if (e.type === 'whistle') at.whistle = t;
    }
    renderer.handle(events, world, cfg);
  };
  while (at.whistle < 0 || t < at.whistle + SLOWMO_TAIL) {
    t += 1 / 60;
    step(world.winner === null ? 1 / 60 : SLOWMO / 60);
    renderer.draw(world, cfg, 1 / 60, { winner: 0, age: 0, ahead: acc });
    if (!out.kickoff && t >= 0.8) out.kickoff = snap(renderer.canvas);
    if (!out.goal && at.goal >= 0 && t >= at.goal + 0.3) out.goal = snap(renderer.canvas);
    if (!out.half && at.half >= 0 && t >= at.half + 0.45) out.half = snap(renderer.canvas);
    if (!out.whistle && at.whistle >= 0 && t >= at.whistle + 0.6) out.whistle = snap(renderer.canvas);
  }
  renderer.celebrate(world, cfg);
  for (let age = 0; age < 1.2; age += 1 / 60) {
    t += 1 / 60;
    step(SLOWMO / 60);
    renderer.draw(world, cfg, 1 / 60, { winner: Math.min(1, age / 0.35), age });
  }
  out.winner = snap(renderer.canvas);
  return out;
}

async function main(): Promise<void> {
  await Promise.all([400, 600, 700, 800, 900].map((w) => document.fonts.load(`${w} 40px Rubik`)));
  const hero = heroConfig(PRESETS[0].config)!;

  // 1. The hero's first frame (night, HERO_LOOKS[0]), its opening title and all: the LCP of the home
  // page, under the live canvas.
  const first = new Renderer(document.createElement('canvas'));
  first.reset(hero);
  first.draw(createWorld(hero), hero, 0, { winner: 0, age: 0, opening: 1 });
  offer(scaled(first.canvas, 0, 0, W, H, 540, 960), 'hero/first-frame-4.webp', 'image/webp', 0.86);
  // And the size a phone's smaller screen takes (index.html's srcset).
  offer(scaled(first.canvas, 0, 0, W, H, 405, 720), 'hero/first-frame-4-405.webp', 'image/webp', 0.84);

  // 2. The three looks, the same race mid-way.
  const frames: Partial<Record<Skin, HTMLCanvasElement>> = {};
  for (const skin of ['paper', 'night', 'cards'] as Skin[]) {
    const cfg = mergeConfig(hero, { look: { skin } });
    frames[skin] = midRace(cfg, 0.55);
    offer(scaled(frames[skin], THUMB.x, THUMB.y, THUMB.w, THUMB.h, 480, 416), `looks/${skin}.webp`, 'image/webp', 0.85);
  }

  // 2b. A frame of each game, whole, for the Games cards (the home page and /games): the race in the
  // night look as the looks have it, and the showcase Arena Clash an eighth of the way, its fans
  // still wide and the first bundles tied round the ring.
  // Each at 540×960 and 270×480, halved step by step (halved): the card picks the one nearest the
  // size it shows it at (its srcset), so the browser scales it little or not at all.
  offer(halved(frames.night!, 1), 'games/ball-race.webp', 'image/webp', 0.86);
  offer(halved(frames.night!, 2), 'games/ball-race-270.webp', 'image/webp', 0.86);
  const clash = balanceBattle(
    mergeConfig(switchGame(mergeConfig(PRESETS[0].config, { timing: { video: 30 } }), 'arena-clash'), {
      seed: SHOWCASE.seed,
      battle: { flags: SHOWCASE.flags },
      look: { question: SHOWCASE.question },
    }),
  );
  let clashFrame: HTMLCanvasElement | null = null;
  if (clash) {
    const frame = await midBattle(clash, 0.12);
    clashFrame = frame;
    offer(halved(frame, 1), 'games/arena-clash.webp', 'image/webp', 0.86);
    offer(halved(frame, 2), 'games/arena-clash-270.webp', 'image/webp', 0.86);
  }

  // 2c. The Goal Rush's card: El Clásico, the site's first showcase (src/site/pitch.ts), balanced to
  // 30 s, 45 % of the way through, the board showing goals.
  const show = SHOWCASES[0];
  const rush = balanceMatch(matchConfig(show.mode, show.home, show.away, show.seed));
  let rushFrame: HTMLCanvasElement | null = null;
  if (rush) {
    const frame = midMatch(rush, 0.45);
    rushFrame = frame;
    offer(halved(frame, 1), 'games/goal-rush.webp', 'image/webp', 0.86);
    offer(halved(frame, 2), 'games/goal-rush-270.webp', 'image/webp', 0.86);
  }

  // 2d. The game pages' moments (games/<game>.html, "A video, moment by moment"): each game's
  // first showcase played as its phone plays it, each moment halved once to 540×960.
  for (const [name, frame] of Object.entries(raceMoments(mergeConfig(hero, { look: { skin: 'night' } })))) offer(halved(frame, 1), `games/ball-race/${name}.webp`, 'image/webp', 0.84);
  const battle = BATTLES[0];
  await loadFlags(battle.flags);
  const pageClash = balanceBattle(mergeConfig(switchGame(mergeConfig(PRESETS[0].config, { timing: { video: 30 } }), 'arena-clash'), { seed: battle.seed ?? '1', battle: { flags: battle.flags }, look: { question: battle.question ?? '' } }));
  if (pageClash) for (const [name, frame] of Object.entries(battleMoments(pageClash))) offer(halved(frame, 1), `games/arena-clash/${name}.webp`, 'image/webp', 0.84);
  if (rush) for (const [name, frame] of Object.entries(matchMoments(rush))) offer(halved(frame, 1), `games/goal-rush/${name}.webp`, 'image/webp', 0.84);

  // 3. Open Graph, 1200×630, as the home page's hero (docs/website.md §3): the race's deep violet
  // with its faint layers, the mark and the name, the headline set wide and heavy in BounceReel Sans,
  // one line on what it makes and the address on the left; on the right the three games as screens,
  // each with a bar in its own colour under it, as the hero's channels.
  // This page has no @font-face for the site's lettering: the face is added here, as the site's tokens declare it.
  const sansFace = new FontFace('BounceReel Sans', 'url(/fonts/bouncereel-sans-latin.woff2)', { weight: '400 900', stretch: '100% 125%' });
  document.fonts.add(await sansFace.load());
  const og = Object.assign(document.createElement('canvas'), { width: 1200, height: 630 });
  const ctx = og.getContext('2d')!;
  ctx.fillStyle = '#2b1680';
  ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  for (let y = 56; y < 630; y += 58) ctx.fillRect(0, y, 1200, 2);
  const sans = (weight: number, size: number) => {
    ctx.font = `${weight} ${size}px "BounceReel Sans"`;
    ctx.fontStretch = 'semi-expanded';
  };
  // The wordmark: the mark and the name.
  drawMark(ctx, 64, 62, 48);
  ctx.fillStyle = '#ffffff';
  sans(820, 34);
  ctx.textBaseline = 'middle';
  ctx.fillText('BounceReel', 124, 87);
  ctx.textBaseline = 'alphabetic';
  // The headline, as the hero's.
  sans(860, 59);
  ctx.letterSpacing = '-1.4px';
  ['Make game videos', 'for Shorts, TikTok', 'and Reels.'].forEach((line, i) => ctx.fillText(line, 62, 240 + i * 62));
  ctx.letterSpacing = '0px';
  ctx.fontStretch = 'normal';
  ctx.font = '450 25px "BounceReel Sans"';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ['Ball races, flag battles and football derbies,', 'made in your browser. Free to start.'].forEach((line, i) => ctx.fillText(line, 64, 444 + i * 36));
  // The address along the bottom, narrowed if it would reach the screens (x 630).
  let size = 28;
  ctx.font = `760 ${size}px "BounceReel Sans"`;
  while (64 + ctx.measureText(SITE_HOST).width > 610 && size > 18) ctx.font = `760 ${--size}px "BounceReel Sans"`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(SITE_HOST, 64, 572);
  // The three games as screens side by side, each with its channel's bar under it.
  const screen = (frame: HTMLCanvasElement | null | undefined, x: number, y: number, w: number, color: string) => {
    if (!frame) return;
    const h = (w * 16) / 9;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 18);
    ctx.clip();
    // Halved step by step, as the cards' frames are: in one step an Arena Clash's strings beat into waves.
    ctx.drawImage(halved(frame, 2), x, y, w, h);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 18);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y + h + 14, 40, 5, 2.5);
    ctx.fill();
  };
  screen(frames.night, 650, 150, 164, '#9b7bff');
  screen(clashFrame, 832, 150, 164, '#38bdf8');
  screen(rushFrame, 1014, 150, 164, '#22c55e');
  offer(og, 'og.png', 'image/png');

  // 4. The profile picture for Instagram, YouTube and TikTok, 1080×1080 (each shows it as a circle):
  // the mark on the ink stage in the balls' light, as the share image has it, violet behind the ball
  // and sky behind the layers. Its drawing spans x 3–29, y 2.6–31.4 of its 32-unit grid, so it is
  // centred on (16, 17), and at 680 px across its farthest corner stays 412 px from the centre,
  // well inside the circle's 540. Not for public/: kept in brand/.
  const avatar = Object.assign(document.createElement('canvas'), { width: 1080, height: 1080 });
  const av = avatar.getContext('2d')!;
  av.fillStyle = '#0b0e16';
  av.fillRect(0, 0, 1080, 1080);
  const light = (x: number, y: number, r: number, color: string) => {
    const g = av.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    av.fillStyle = g;
    av.fillRect(0, 0, 1080, 1080);
  };
  light(590, 440, 560, 'rgba(124, 77, 255, 0.42)');
  light(540, 760, 560, 'rgba(14, 165, 233, 0.3)');
  const k = 680 / 32;
  drawMark(av, 540 - 16 * k, 540 - 17 * k, 680);
  offer(avatar, 'brand/profile.png', 'image/png', undefined, '.');

  // 5. The site's icons, one drawing at three sizes: public/favicon.svg (the mark on its ink tile),
  // drawn from the vector at each size, never scaled down from a larger PNG, which is what makes a
  // favicon look soft in the tab strip. 32 px is the tab's, with the tile's rounded corners; 512 px
  // (Google's results and Search Console) and the 180 px touch icon (iOS home screen) are filled to
  // the edge with the ink, since those crop or round the square themselves and iOS turns a
  // transparent corner black.
  const tab = new Image();
  tab.src = '/favicon.svg';
  await tab.decode();
  const icon = (size: number, square: boolean) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const ctx = canvas.getContext('2d')!;
    if (square) {
      ctx.fillStyle = '#0b0e16';
      ctx.fillRect(0, 0, size, size);
    }
    ctx.drawImage(tab, 0, 0, size, size);
    return canvas;
  };
  offer(icon(32, false), 'favicon-32.png', 'image/png');
  offer(icon(512, true), 'favicon.png', 'image/png');
  offer(icon(180, true), 'apple-touch-icon.png', 'image/png');
  // The home-screen apps' icons (public/site.webmanifest, public/admin.webmanifest): Android wants a
  // 192 px one beside the 512, and a maskable one, which it cuts to a circle or a squircle keeping
  // only the middle 80 %; the mark reaches the corners of its tile, so there it is drawn at 76 %.
  offer(icon(192, true), 'icon-192.png', 'image/png');
  const maskable = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
  const masked = maskable.getContext('2d')!;
  const inset = (512 * (1 - 0.76)) / 2;
  masked.fillStyle = '#0b0e16';
  masked.fillRect(0, 0, 512, 512);
  masked.drawImage(tab, inset, inset, 512 - 2 * inset, 512 - 2 * inset);
  offer(maskable, 'icon-maskable-512.png', 'image/png');

  // 6. The classic's opening in the default voice, for the home page's narrator card: a WAV here,
  // an AAC file under public/voice/ after ffmpeg (docs/website.md). On a press, since Kokoro
  // downloads its model the first time.
  const make = Object.assign(document.createElement('button'), { type: 'button', textContent: `Make the opening (Kokoro, ${VOICES[0].name})` });
  out.append(make);
  make.addEventListener('click', async () => {
    make.disabled = true;
    const text = introLine(hero);
    // Only for its buffers: nothing is played here.
    const buffer = await synthesize(new OfflineAudioContext(1, 1, 24000), VOICES[0].id, text, (s) => (make.textContent = s || 'Generating…'));
    make.textContent = `${text} (${buffer.duration.toFixed(1)} s)`;
    const url = URL.createObjectURL(wav(buffer));
    const audio = Object.assign(document.createElement('audio'), { src: url, controls: true });
    const a = Object.assign(document.createElement('a'), { href: url, download: 'opening-heart.wav', textContent: 'public/voice/opening-heart.wav' });
    const figure = document.createElement('figure');
    figure.append(audio, a);
    out.append(figure);
  });
}

/** A buffer as 16-bit PCM WAV, mono: what ffmpeg makes the AAC file from. */
function wav(buffer: AudioBuffer): Blob {
  const samples = buffer.getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const ascii = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([view], { type: 'audio/wav' });
}

void main();
