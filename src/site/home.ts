import type { PublicPlan } from '../../shared/api.ts';
import { LOOK_LABELS, LOOKS, MAX_VIDEO_SECONDS, soundAllowed, type Sound } from '../../shared/features.ts';
import type { Config, Skin } from '../config.ts';
import { bandGrew, startBalls } from './ball.ts';
import './chrome.ts';
import { startDie } from './die.ts';
import { startFeed } from './feed.ts';
import { startGameCards } from './game-cards.ts';
import { gallery, wholeFile } from './gallery.ts';
import type { Settings } from './hero.ts';
import { headerOnAir, startHeader } from './home-header.ts';
import { startHomeMotion } from './home-motion.ts';
import { startPhone } from './phone.ts';
import { fillFeaturePlans, fillGamePlans, renderPlans } from './pricing.ts';
import { crawlMatchups, crawlSides, spin, textOf, tumble } from './reel.ts';

// The home page. The still frames in the screens are the first paint; the race engine
// (src/site/hero.ts, the simulation and the renderer) loads only after the page has, so it never
// delays it. Under prefers-reduced-motion it loads only when the dice is rolled or a step is
// changed, to draw that matchup's first frame.
//
// The hero is one screen with the three games as channels: a race (hero.ts), an Arena Clash
// (arena.ts) and a Goal Rush (pitch.ts), a layer each, one on air at a time. When the one on air
// starts its next video, the screen cuts to the next game, as a feed swipes on; a press on a channel
// cuts to it, and the dice rolls the one on air, which cuts to its new game the same way. How it works is a small working studio, a
// game at a time (picked over the steps): step 1 rolls the dice, step 2 sets the video, step 3
// shows the video as it will be posted, and the screen beside them plays what they set. The
// narrator's opening plays on a press; the gallery's videos only while they are on screen.
//
// The rest of the page is in files of its own: the header over the hero (home-header.ts), the ball
// and how the bands come in (ball.ts), the reels (reel.ts), the game cards (game-cards.ts), the
// scenes of "Made for the first second" (feed.ts), the end card's die (die.ts), what a phone gets
// (phone.ts), and the crawl, the numbers, the light and the gallery's arrows (home-motion.ts).

type Channel = 'race' | 'arena' | 'match';
const CHANNELS: Channel[] = ['race', 'arena', 'match'];
const screen = document.querySelector<HTMLElement>('#hero-screen')!;
/** The hero's band: `data-air` names the game on air, so the band can take that game's colour (site.css). */
const heroBand = screen.closest<HTMLElement>('.home-hero')!;
const layers: Record<Channel, HTMLElement> = {
  race: document.querySelector<HTMLElement>('#hero-race')!,
  arena: document.querySelector<HTMLElement>('#hero-arena')!,
  match: document.querySelector<HTMLElement>('#hero-match')!,
};
const canvas = layers.race.querySelector('canvas')!;
const arenaCanvas = layers.arena.querySelector('canvas')!;
const pitchCanvas = layers.match.querySelector('canvas')!;
const roll = document.querySelector<HTMLButtonElement>('#roll')!;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

startHeader();
startGameCards();
startHomeMotion();
startPhone();
startDie();

// On a laptop the games are a scroll story (game-story.ts, with GSAP). Built as soon as this runs,
// after the first paint: the band is under the hero then, so the story's height comes in below the
// window, where it moves nothing a visitor sees. A window grown to a laptop's later builds it then.
const storyFits = matchMedia('(min-width: 1024px) and (prefers-reduced-motion: no-preference)');
let storied = false;
const story = () => {
  if (storied || !storyFits.matches) return;
  storied = true;
  void import('./game-story.ts').then(({ startStory }) => startStory());
};
setTimeout(story);
storyFits.addEventListener('change', story);

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const how = {
  phone: $('#how-phone').querySelector('canvas')!,
  post: $('#how-post').querySelector('canvas')!,
  roll: $<HTMLButtonElement>('#how-roll'),
  balls: $('#how-balls'),
  verdict: $('#how-verdict'),
  caption: $('#how-caption'),
  length: $<HTMLInputElement>('#how-length'),
  lengthOut: $('#how-length-out'),
  lengthFact: $('#how-length-fact'),
  gap: $<HTMLInputElement>('#how-gap'),
  gapOut: $('#how-gap-out'),
  soundHint: $('#how-sound-hint'),
  free: $('#how-free'),
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  return Object.assign(document.createElement(tag), { className, textContent: text });
}

/** What the file gets, in the page's words (the studio's own speak of its Voice tab). */
const SOUND_HINTS: Record<Sound, string> = {
  narrator: 'A narrator opens the race and calls the winner, over the notes and cracks.',
  music: 'Notes, cracks and the fanfare; no narrator.',
  silent: 'No sound at all, for a sound you add in the app you post from.',
};

type HeroModule = typeof import('./hero.ts');
type Phone = InstanceType<HeroModule['Hero']>;
type Arena = InstanceType<(typeof import('./arena.ts'))['ArenaDemo']>;
type Pitch = InstanceType<(typeof import('./pitch.ts'))['PitchDemo']>;
let engine: Promise<{ module: HeroModule; hero: Phone; arena: Arena; pitch: Pitch; demo: Phone }> | null = null;
/** The matchup the steps have set; null until the engine has made the first one. */
let steps: Config | null = null;

/**
 * The hero's channels: which game is on air, and how many videos each has loaded, so the screen
 * cuts on when the one on air starts its next video and not on its first, nor on a roll (`aired`
 * is the count at which it went on air, or was rolled).
 */
let onAir: Channel = 'race';
const loaded: Record<Channel, number> = { race: 0, arena: 0, match: 0 };
const aired: Record<Channel, number> = { race: 1, arena: 1, match: 1 };
const channelItems = [...document.querySelectorAll<HTMLElement>('.channel-item')];
/** The game the dice is rolling, until its new matchup is on the screen. */
let rolling: Channel | null = null;
const GAME_IDS: Record<Channel, string> = { race: 'ball-race', arena: 'arena-clash', match: 'goal-rush' };

/** A game on the hero's screen started a video: under its channel, what it is; on air and past its first, the cut to the next game. */
function loadedOn(channel: Channel, note: string, text: string): void {
  const said = $(note);
  const before = textOf(said);
  said.textContent = text;
  loaded[channel]++;
  // Rolled: the name spins in on a reel, and the new matchup slides up over the old one's last frame.
  if (channel === rolling) {
    rolling = null;
    spin(said, before, crawlMatchups(GAME_IDS[channel]));
    return recut(channel);
  }
  if (channel === onAir && loaded[channel] > aired[channel] && !reducedMotion) cut(CHANNELS[(CHANNELS.indexOf(channel) + 1) % CHANNELS.length]);
}

/** The screen slides up to `to`, as a feed does to the next video; under reduced motion it swaps in place (site.css). */
function cut(to: Channel): void {
  if (to === onAir) return;
  const from = onAir;
  onAir = to;
  aired[to] = Math.max(loaded[to], 1);
  const next = layers[to];
  // In from just under the frame, wherever it was left.
  next.style.transition = 'none';
  next.dataset.state = 'below';
  void next.offsetHeight;
  next.style.transition = '';
  next.dataset.state = 'on';
  layers[from].dataset.state = 'above';
  heroBand.dataset.air = to;
  headerOnAir(to);
  for (const item of channelItems) {
    const on = item.dataset.channel === to;
    item.classList.toggle('is-on', on);
    item.querySelector('button')!.setAttribute('aria-pressed', String(on));
  }
  share();
}

for (const item of channelItems) item.querySelector('button')!.addEventListener('click', () => cut(item.dataset.channel as Channel));

/** The last frame of the game being rolled, as a layer over the screen, until its new matchup has slid up in its place. */
let lastFrame: HTMLElement | null = null;

/** The channel's picture as it stands (its live canvas, or its still before it has one) held over the screen: its engine is about to draw another game. */
function hold(channel: Channel): void {
  if (reducedMotion || channel !== onAir) return;
  const live = layers[channel].querySelector('canvas')!;
  const picture = live.classList.contains('live') ? live : layers[channel].querySelector('img')!;
  const copy = Object.assign(document.createElement('canvas'), { width: live.width, height: live.height, className: 'live' });
  copy.getContext('2d')!.drawImage(picture, 0, 0, copy.width, copy.height);
  lastFrame?.remove();
  lastFrame = el('div', 'screen-layer');
  lastFrame.dataset.state = 'on';
  lastFrame.append(copy);
  screen.append(lastFrame);
}

/** The cut within a channel: the frame held slides out at the top, the new matchup in from under it, as cut() does between channels. */
function recut(channel: Channel): void {
  const out = lastFrame;
  lastFrame = null;
  if (!out) return;
  const layer = layers[channel];
  if (channel === onAir) {
    layer.style.transition = 'none';
    layer.dataset.state = 'below';
    void layer.offsetHeight;
    layer.style.transition = '';
    layer.dataset.state = 'on';
  }
  out.dataset.state = 'above';
  window.setTimeout(() => out.remove(), 700);
}

/**
 * Only one place plays at a time: of the screens on screen, the most visible plays and the others
 * hold their frame. The hero's screen is one place, and of its three games only the one on air
 * plays. Ratios are kept from the start, so each screen has its turn as soon as the engine is there.
 */
const shown = new Map<Element, number>();
let phones: [Element, Phone][] = [];
let racePhone: Phone | null = null;
let arenaPhone: Arena | null = null;
let pitchPhone: Pitch | null = null;
function share(): void {
  let best: Element | null = null;
  for (const [target, ratio] of shown) if (ratio > 0 && (!best || ratio > shown.get(best)!)) best = target;
  for (const [target, p] of phones) p.setActive(target === best);
  racePhone?.setActive(best === screen && onAir === 'race');
  arenaPhone?.setActive(best === screen && onAir === 'arena');
  pitchPhone?.setActive(best === screen && onAir === 'match');
  howArena?.setActive(best === howArenaCanvas);
  howPitch?.setActive(best === howPitchCanvas);
}
const sharing = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) shown.set(entry.target, entry.intersectionRatio);
    share();
  },
  { threshold: [0, 0.25, 0.5, 0.75, 1] },
);
sharing.observe(screen);
sharing.observe(how.phone);

/**
 * The hero's screen drawn at half the video's size, or at three quarters where it stands large on a
 * sharp screen (a laptop's): half of 1080 shown 400 px wide at 2× would be soft. A phone keeps half,
 * for its CPU.
 */
const heroScale = () => (screen.clientWidth >= 300 && screen.clientWidth * devicePixelRatio > 760 ? 0.75 : 0.5);

/** A task of its own for what follows: two phones and a first frame in one would be a long task on a slow phone. */
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

function start(): NonNullable<typeof engine> {
  engine ??= (async () => {
    // A canvas never loads a web font by itself: without this the race would draw in the
    // fallback font over a still frame drawn in Rubik.
    await Promise.all([600, 700, 800, 900].map((w) => document.fonts.load(`${w} 40px Rubik`)));
    const [module, arenaModule, pitchModule] = await Promise.all([import('./hero.ts'), import('./arena.ts'), import('./pitch.ts')]);
    const scale = heroScale();
    const hero = timed('hero', () => new module.Hero(canvas, (cfg) => loadedOn('race', '#matchup-note', module.describeRace(cfg)), null, scale));
    racePhone = hero;
    share();
    await nextTask();
    // The arena balances its battle a seed at a time between frames (arena.ts), so it never holds the page.
    const arena = timed('arena', () => new arenaModule.ArenaDemo(arenaCanvas, (cfg) => loadedOn('arena', '#battle-note', arenaModule.describeBattle(cfg)), 0, scale));
    arenaPhone = arena;
    share();
    await nextTask();
    // The match balances the same way (pitch.ts), a seed at a time between frames.
    const pitch = timed('pitch', () => new pitchModule.PitchDemo(pitchCanvas, (cfg) => loadedOn('match', '#match-note', pitchModule.describeMatch(cfg)), 0, scale));
    pitchPhone = pitch;
    share();
    await nextTask();
    // Whatever the steps were set to before the engine came, it starts from there.
    const first = timed('first', () => module.firstMatchup(settings()));
    steps = first;
    await nextTask();
    const demo = timed('show', () => new module.Hero(how.phone, () => {}, first));
    phones.push([how.phone, demo]);
    share();
    await nextTask();
    timed('facts', () => describeSteps(module, first));
    return { module, hero, arena, pitch, demo };
  })();
  return engine;
}

// The dice rolls the game on air; the video that roll loads is not a cut (`aired`).
roll.addEventListener('click', async () => {
  tumble(roll);
  roll.disabled = true;
  try {
    const { hero, arena, pitch } = await start();
    const channel = onAir;
    const game = { race: hero, arena, match: pitch }[channel];
    aired[channel] = loaded[channel] + 1;
    rolling = channel;
    // Only the load that follows this roll: the arena and the match balance theirs first, and play on meanwhile.
    game.beforeLoad = () => {
      game.beforeLoad = null;
      hold(channel);
    };
    game.roll();
  } finally {
    roll.disabled = false;
  }
});

// "Why" by the hero's browser line opens its answer in the questions as it goes there.
for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-open]')) {
  link.addEventListener('click', () => {
    const answer = document.getElementById(link.dataset.open!);
    if (answer instanceof HTMLDetailsElement) answer.open = true;
  });
}

if (!reducedMotion) {
  const later = () => ('requestIdleCallback' in window ? requestIdleCallback(() => void start(), { timeout: 2000 }) : setTimeout(() => void start(), 200));
  if (document.readyState === 'complete') later();
  else addEventListener('load', later, { once: true });
}

// ── How it works ──────────────────────────────────────────────────────────

const checked = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)!.value;

function settings(): Settings {
  return { video: Number(how.length.value), gap: Number(how.gap.value), skin: checked('how-look') as Skin, track: checked('how-sound') as Sound };
}

/** `timing.gap` as the studio's panel shows it (app.ts gapLabel). */
const gapLabel = (gap: number) => (gap > 0 ? `${gap} s` : 'photo finish');

function caption(cfg: Config | null): void {
  const s = settings();
  const names = cfg ? `${cfg.a.name} vs ${cfg.b.name}, ` : '';
  how.caption.textContent = `${names}${s.video} s, ${LOOK_LABELS[s.skin].toLowerCase()} look, muted`;
}

/** The margin as the studio's matchup card says it. */
const marginLabel = (margin: number) => (Number.isFinite(margin) ? `${margin.toFixed(1)} s` : 'a mile');

/** The names of a rolled matchup spin in, a row after another; `past` is what they spin past. */
function spinRows(list: HTMLElement, before: string[], past: string[]): void {
  list.querySelectorAll<HTMLElement>('.piece-row b').forEach((name, i) => spin(name, before[i] ?? past[0] ?? '', past, { delay: i * 110 }));
}
const rowNames = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('.piece-row b')].map(textOf);

/** The steps' matchup in words: the two balls in step 1, how it ends, and the video as it will be posted. */
function describeSteps(module: HeroModule, cfg: Config, outcome?: ReturnType<Phone['show']>): void {
  const facts = module.factsOf(cfg, outcome);
  how.balls.replaceChildren(
    ...facts.balls.map((ball) => {
      const li = el('li', 'piece-row');
      const dot = el('i', 'ball');
      dot.style.setProperty('--c', ball.color);
      li.append(dot, el('b', '', ball.name), el('em', '', ball.terms));
      return li;
    }),
  );
  if (facts.winner) how.verdict.replaceChildren(el('strong', '', facts.winner), ` wins by ${marginLabel(facts.margin)}`);
  else how.verdict.textContent = 'Nobody reaches the line in time: roll another.';
  caption(cfg);
  module.drawFirstFrame(how.post, cfg);
}

/** `work`, timed as a `steps …` measure in the Performance panel (docs/website.md §6 says what each costs). */
function timed<T>(name: string, work: () => T): T {
  const t0 = performance.now();
  const out = work();
  performance.measure(`steps ${name}`, { start: t0, duration: performance.now() - t0 });
  return out;
}

/**
 * The phone first, the words a task later, each in a task of its own after the balancing that
 * made the matchup: at 90 s on a slow phone, any two of them together were a long task.
 */
async function play(module: HeroModule, demo: Phone, cfg: Config): Promise<void> {
  steps = cfg;
  await nextTask();
  if (steps !== cfg) return;
  const outcome = timed('show', () => demo.show(cfg));
  await nextTask();
  if (steps === cfg) timed('facts', () => describeSteps(module, cfg, outcome));
}

let stepsRolling = false;
how.roll.addEventListener('click', async () => {
  // Not disabled while the engine loads: a disabled button drops the keyboard's focus.
  if (stepsRolling) return;
  stepsRolling = true;
  tumble(how.roll);
  const before = rowNames(how.balls);
  try {
    const { module, demo } = await start();
    await play(
      module,
      demo,
      timed('roll', () => module.rollMatchup(settings())),
    );
    spinRows(how.balls, before, crawlSides('ball-race').map((name) => `${name} Ball`));
  } finally {
    stepsRolling = false;
  }
});

/**
 * The same matchup balanced to the new settings: its own race first, then up to eight new races
 * of it, one a frame, so a matchup that does not fit never holds the page up (a balance that
 * fails costs a few milliseconds). A newer change takes over from an older one still trying.
 */
let refits = 0;
async function refit(): Promise<void> {
  const run = ++refits;
  const { module, demo } = await start();
  const s = settings();
  for (let attempt = 0; attempt < 9 && steps; attempt++) {
    if (run !== refits) return;
    const from = steps;
    const next = timed('refit', () => module.refit(from, s, attempt));
    if (next) return play(module, demo, next);
    await new Promise(requestAnimationFrame);
  }
  if (run === refits) how.verdict.textContent = `This matchup does not fit a ${s.video} s video: roll another.`;
}

let refitTimer = 0;
/** Dragging a slider fires dozens of changes: balance once the thumb stops, as the studio does. */
function refitSoon(): void {
  window.clearTimeout(refitTimer);
  refitTimer = window.setTimeout(() => void refit(), 200);
}

how.length.addEventListener('input', () => {
  const video = Number(how.length.value);
  how.length.setAttribute('aria-valuetext', `${video} seconds`);
  how.lengthOut.textContent = `${video} s`;
  how.lengthFact.textContent = `${video.toFixed(1)} s`;
  caption(steps);
  refitSoon();
});
how.gap.addEventListener('input', () => {
  const gap = Number(how.gap.value);
  how.gap.setAttribute('aria-valuetext', gap > 0 ? `${gap} seconds` : 'photo finish');
  how.gapOut.textContent = gapLabel(gap);
  refitSoon();
});

for (const input of document.querySelectorAll<HTMLInputElement>('input[name="how-look"]')) {
  input.addEventListener('change', async () => {
    caption(steps);
    const { module, demo } = await start();
    if (!steps) return;
    // A look changes only the drawing: the race in the phone goes on.
    steps = module.withLook(steps, input.value as Skin);
    demo.setLook(input.value as Skin);
    module.drawFirstFrame(how.post, steps);
  });
}

for (const input of document.querySelectorAll<HTMLInputElement>('input[name="how-sound"]')) {
  input.addEventListener('change', () => {
    how.soundHint.textContent = SOUND_HINTS[input.value as Sound];
    // A narrator's winner line lengthens the card (pacing.ts cardSeconds), so the race is balanced again.
    void refit();
  });
}

// ── How it works, for each game ─────────────────────────────────────────

/*
 * The steps show one game at a time, picked above them: each step has a version a game (marked
 * data-how), and the phone beside them is that game's. Ball Race is the steps above; an Arena
 * Clash and a Goal Rush each have their own roll (the site's dice: the big rivalries, the known
 * countries), length and winner, and their phone plays the battle or match they set on a loop
 * (arena.ts, pitch.ts show()). Step 3 shows their first frame as a still.
 */
type HowGame = 'ball-race' | 'arena-clash' | 'goal-rush';
const howPost = $('#how-post');
const howPostImg = howPost.querySelector('img')!;
const howPhones: Record<HowGame, HTMLElement> = { 'ball-race': $('#how-phone'), 'arena-clash': $('#how-phone-arena'), 'goal-rush': $('#how-phone-pitch') };
const howArenaCanvas = howPhones['arena-clash'].querySelector('canvas')!;
const howPitchCanvas = howPhones['goal-rush'].querySelector('canvas')!;
const FIRST_FRAMES: Record<HowGame, string> = { 'ball-race': '/hero/first-frame-4.webp', 'arena-clash': '/games/arena-clash/start.webp', 'goal-rush': '/games/goal-rush/kickoff.webp' };
const howLengths: Record<HowGame, HTMLInputElement> = { 'ball-race': how.length, 'arena-clash': $<HTMLInputElement>('#how-battle-length'), 'goal-rush': $<HTMLInputElement>('#how-match-length') };
let howGame: HowGame = 'ball-race';
let howArena: Arena | null = null;
let howPitch: Pitch | null = null;
const captions: Record<HowGame, string> = { 'ball-race': '', 'arena-clash': 'China vs India vs United States vs Russia, 30 s, muted', 'goal-rush': 'El Clásico: Real Madrid vs Barcelona, 30 s, muted' };
/** What the arena's and the match's steps have set; the seed stays until the dice is rolled. */
let battle = { flags: ['cn', 'in', 'us', 'ru'], seed: '7' };
let match: { mode: 'clubs' | 'players'; home: string; away: string; seed: string } = { mode: 'clubs', home: 'real-madrid', away: 'barcelona', seed: '11' };
const newSeed = () => String(1 + Math.floor(Math.random() * 999_999));

sharing.observe(howArenaCanvas);
sharing.observe(howPitchCanvas);

function setHowGame(game: HowGame): void {
  howGame = game;
  for (const part of document.querySelectorAll<HTMLElement>('[data-how]')) part.hidden = part.dataset.how !== game;
  for (const [id, el] of Object.entries(howPhones)) el.hidden = id !== game;
  howPost.dataset.game = game;
  howPostImg.src = FIRST_FRAMES[game];
  how.lengthFact.textContent = `${Number(howLengths[game].value).toFixed(1)} s`;
  if (game === 'ball-race') caption(steps);
  else how.caption.textContent = captions[game];
  if (game === 'arena-clash' && !howArena) void showHowBattle();
  if (game === 'goal-rush' && !howPitch) void showHowMatch();
  share();
}
for (const input of document.querySelectorAll<HTMLInputElement>('input[name="how-game"]')) input.addEventListener('change', () => setHowGame(input.value as HowGame));

/** A step's slider: its number as it moves, the setting once the thumb stops. */
function lengthSlider(input: HTMLInputElement, out: HTMLElement, then: () => void): void {
  let timer = 0;
  input.addEventListener('input', () => {
    const video = Number(input.value);
    input.setAttribute('aria-valuetext', `${video} seconds`);
    out.textContent = `${video} s`;
    how.lengthFact.textContent = `${video.toFixed(1)} s`;
    window.clearTimeout(timer);
    timer = window.setTimeout(then, 200);
  });
}

function row(mark: HTMLElement, name: string, from: string): HTMLLIElement {
  const li = el('li', 'piece-row');
  li.append(mark, el('b', '', name), el('em', '', from));
  return li;
}

/** The battle the arena's steps set, in its phone, and in words. */
async function showHowBattle(): Promise<void> {
  await start();
  const arena = await import('./arena.ts');
  howArena ??= new arena.ArenaDemo(howArenaCanvas, () => {});
  share();
  const video = Number(howLengths['arena-clash'].value);
  const winner = document.querySelector<HTMLInputElement>('input[name="how-battle-winner"]:checked')?.value ?? '';
  const cfg = await howArena.show(arena.battleConfig(battle.flags, battle.seed, '', winner, video));
  if (!cfg) {
    $('#how-battle-verdict').textContent = `These flags do not fit a ${video} s video: roll again.`;
    return;
  }
  const facts = arena.battleFacts(cfg);
  $('#how-flags').replaceChildren(
    ...facts.flags.map((f) => {
      const img = Object.assign(el('img', 'flag'), { src: `/flags/${f.code}.svg`, width: 22, height: 22, alt: '' });
      return row(img, f.name, f.from);
    }),
  );
  const [name, rest] = facts.verdict.split(/, (.*)/);
  $('#how-battle-verdict').replaceChildren(el('strong', '', name), `, ${rest}`);
  // The winner's choices: either flag of these, or none.
  const winners = $('#how-battle-winner');
  if (winners.dataset.flags !== battle.flags.join()) {
    winners.dataset.flags = battle.flags.join();
    const option = (value: string, text: string) => {
      const label = el('label');
      const input = Object.assign(el('input'), { type: 'radio', name: 'how-battle-winner', value, checked: value === winner });
      input.addEventListener('change', () => void showHowBattle());
      label.append(input, el('span', '', text));
      return label;
    };
    winners.replaceChildren(option('', 'Let it play'), ...facts.flags.map((f) => option(f.code, f.name)));
  }
  captions['arena-clash'] = `${arena.describeBattle(cfg)}, ${video} s, muted`;
  if (howGame === 'arena-clash') how.caption.textContent = captions['arena-clash'];
}

$('#how-roll-battle').addEventListener('click', () => {
  const count = Number(checked('how-battle-count'));
  tumble($('#how-roll-battle'));
  const flags = $('#how-flags');
  const before = rowNames(flags);
  void import('./arena.ts').then(async (arena) => {
    battle = { flags: arena.dealFlags(count), seed: newSeed() };
    await showHowBattle();
    spinRows(flags, before, crawlSides('arena-clash'));
  });
});
for (const input of document.querySelectorAll<HTMLInputElement>('input[name="how-battle-count"]')) {
  input.addEventListener('change', () => $('#how-roll-battle').click());
}
lengthSlider(howLengths['arena-clash'], $('#how-battle-length-out'), () => void showHowBattle());

/** The match the Goal Rush's steps set, in its phone, and in words. */
async function showHowMatch(): Promise<void> {
  await start();
  const pitch = await import('./pitch.ts');
  howPitch ??= new pitch.PitchDemo(howPitchCanvas, () => {});
  share();
  const video = Number(howLengths['goal-rush'].value);
  const pick = checked('how-match-winner');
  const winner = pick === 'home' ? match.home : pick === 'away' ? match.away : '';
  const cfg = await howPitch.show(pitch.matchConfig(match.mode, match.home, match.away, match.seed, winner, video));
  if (!cfg) {
    $('#how-match-verdict').textContent = `This match does not fit a ${video} s video: roll again.`;
    return;
  }
  const facts = pitch.matchFacts(cfg);
  $('#how-sides').replaceChildren(
    ...facts.sides.map((s) => {
      const dot = el('i', 'ball');
      dot.style.setProperty('--c', s.color);
      return row(dot, s.name, s.from);
    }),
  );
  $('#how-match-home').textContent = facts.sides[0].name;
  $('#how-match-away').textContent = facts.sides[1].name;
  $('#how-match-verdict').replaceChildren(...(facts.derby ? [el('strong', '', facts.derby), `: ${facts.verdict}`] : [facts.verdict]));
  captions['goal-rush'] = `${pitch.describeMatch(cfg)}, ${video} s, muted`;
  if (howGame === 'goal-rush') how.caption.textContent = captions['goal-rush'];
}

$('#how-roll-match').addEventListener('click', () => {
  tumble($('#how-roll-match'));
  const sides = $('#how-sides');
  const before = rowNames(sides);
  void import('./pitch.ts').then(async (pitch) => {
    const others = pitch.SHOWCASES.filter((s) => s.home !== match.home || s.away !== match.away);
    const next = others[Math.floor(Math.random() * others.length)];
    match = { mode: next.mode, home: next.home, away: next.away, seed: newSeed() };
    document.querySelector<HTMLInputElement>('input[name="how-match-winner"][value=""]')!.checked = true;
    await showHowMatch();
    spinRows(sides, before, crawlSides('goal-rush'));
  });
});
for (const input of document.querySelectorAll<HTMLInputElement>('input[name="how-match-winner"]')) input.addEventListener('change', () => void showHowMatch());
lengthSlider(howLengths['goal-rush'], $('#how-match-length-out'), () => void showHowMatch());

// ── The narrator's opening, the plans ─────────────────────────────────

/**
 * The opening as Kokoro says it, a file made once (public/voice/), fetched on the first press.
 * Returns what reads it without the sound: the narrator's scene (feed.ts), while it is on.
 */
function voicePlayer(): (on: boolean) => void {
  const voice = $('#voice');
  const press = $<HTMLButtonElement>('#voice-play');
  const audio = $<HTMLAudioElement>('#voice-audio');
  const load = wholeFile(audio, audio.dataset.src!);
  let wanted = false;
  const show = (on: boolean) => {
    wanted = on;
    press.setAttribute('aria-pressed', String(on));
    voice.classList.toggle('playing', on);
  };
  press.addEventListener('click', () => {
    show(!wanted);
    if (!wanted) return audio.pause();
    // Safari lets an element play outside a press only once it was asked to inside one. Asked
    // here, before the file has arrived, it plays nothing yet, and the play() after the fetch
    // is allowed.
    if (!audio.src) audio.play().catch(() => {});
    load()
      .then(() => (wanted ? audio.play() : undefined))
      .catch(() => show(false));
  });
  // Setting `src` stops the early play() without a pause event, so a pause is always a real one.
  for (const type of ['pause', 'ended']) audio.addEventListener(type, () => show(false));
  return followWords(voice, audio);
}

/**
 * The second each word of the opening starts in public/voice/opening-heart.m4a, in the quote's
 * order. Measured: its stretches of speech from ffmpeg's silencedetect (-38 dB, 0.12 s), each word
 * at its share of its stretch by syllables (a syllable, and half of one for its consonants). Measure
 * again when the file is made again; a quote of another length is simply not followed.
 */
const OPENING_AT = [
  0.33, 1, 1.47, 1.86, 2.1, 2.8, 4.01, 4.71, 4.94, 5.17, 5.41, 5.64, 5.87, 6.95, 7.2, 8.09, 8.63, 8.86, 9.09, 9.32, 10.66, 10.85, 11.04, 11.48, 12.04, 12.65, 12.85, 13.19,
  13.39, 14.94, 15.12, 15.31, 15.49, 15.67, 15.98,
];

/**
 * The opening's words light up as the voice says them, as captions do on a video: while it plays,
 * the words still to come are dimmed (site.css, `.voice.reading`) and each lights at the second it
 * starts. The quote becomes a span a word on the first play, not before: a page that never plays it
 * carries none. Read once a frame, and only while it is read: nothing runs otherwise. Paused or
 * ended, the quote is whole again. The function returned reads it in silence, at the voice's pace
 * (the narrator's scene); the sound, once pressed, takes over.
 */
function followWords(voice: HTMLElement, audio: HTMLAudioElement): (on: boolean) => void {
  const quote = voice.querySelector<HTMLElement>('.voice-quote p')!;
  let words: HTMLElement[] = [];
  const split = () => {
    const text = quote.textContent!.trim().split(/\s+/);
    if (text.length !== OPENING_AT.length) return;
    words = text.map((word) => el('span', '', word));
    quote.replaceChildren(...words.flatMap((word, i) => (i ? [' ', word] : [word])));
  };
  // A word lit a hair early reads as on time: the eye is slower to notice a change than the ear.
  const LEAD = 0.06;
  let frame = 0;
  let said = 0;
  /** When the silent reading started, or null. */
  let silent: number | null = null;
  const follow = () => {
    const now = (audio.paused && silent !== null ? (performance.now() - silent) / 1000 : audio.currentTime) + LEAD;
    let upTo = 0;
    while (upTo < words.length && OPENING_AT[upTo] <= now) upTo++;
    // Forward as it plays; back to the start when it plays again from there.
    for (let i = Math.min(said, upTo); i < Math.max(said, upTo); i++) words[i].toggleAttribute('data-said', i < upTo);
    said = upTo;
    frame = audio.paused && silent === null ? 0 : requestAnimationFrame(follow);
  };
  const read = () => {
    if (!words.length) split();
    if (!words.length) return;
    voice.classList.add('reading');
    cancelAnimationFrame(frame);
    follow();
  };
  const rest = () => {
    silent = null;
    cancelAnimationFrame(frame);
    frame = 0;
    voice.classList.remove('reading');
  };
  audio.addEventListener('playing', () => {
    silent = null;
    read();
  });
  for (const type of ['pause', 'ended']) audio.addEventListener(type, rest);
  return (on) => {
    if (!audio.paused) return;
    if (!on) return rest();
    silent = performance.now();
    read();
  };
}

/**
 * What the free plan makes, written from its features, so the steps never promise it more than
 * the studio gives; then the plans that make everything here, by name ("Champion makes all of
 * this"), when one does.
 */
function freeLine(plans: PublicPlan[]): string | null {
  const free = plans.find((p) => p.isDefault)?.features;
  if (!free) return null;
  const looks = free.looks.map((look) => LOOK_LABELS[look].toLowerCase());
  const sound = soundAllowed(free, 'narrator') ? 'a narrator, music or silence' : soundAllowed(free, 'music') ? 'music or silence' : 'no sound';
  const everything = plans
    .filter((p) => !p.isDefault && p.features.maxSeconds >= MAX_VIDEO_SECONDS && p.features.looks.length === LOOKS.length && soundAllowed(p.features, 'narrator'))
    .map((p) => p.name);
  const paid = plans.filter((p) => !p.isDefault).length;
  return (
    `The free plan makes up to ${free.maxSeconds} s in the ${looks.join(' and ')} look${looks.length === 1 ? '' : 's'}, with ${sound}` +
    (!everything.length ? '.' : everything.length === paid ? '; the paid plans make all of this.' : `; ${everything.join(' and ')} ${everything.length === 1 ? 'makes' : 'make'} all of this.`)
  );
}

startFeed(voicePlayer());
gallery();
startBalls();
// An address of another page's that opens an answer here (/#browsers).
const asked = location.hash ? document.getElementById(location.hash.slice(1)) : null;
if (asked instanceof HTMLDetailsElement) asked.open = true;
/** Where the page opened, kept until the visitor moves: the plans arrive under it, and over what an address asked for. */
let moved = false;
for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, () => (moved = true), { once: true, passive: true });
void renderPlans().then((data) => {
  bandGrew('#pricing');
  if (asked && !moved) asked.scrollIntoView({ behavior: 'instant' });
  const line = data && freeLine(data.plans);
  if (line) how.free.textContent = line;
  if (data) {
    fillGamePlans(data);
    fillFeaturePlans(data);
  }
});
