import { DUR, EASE } from './timing.ts';

// The bouncing ball in every heading and how the bands come in, on every public page (docs/website.md
// §3, "The ball"). A section's heading ends with a full stop (`.stop` in its HTML), and the full stop
// is a ball: the first time a heading comes into view it falls from the top of the window, bounces
// twice and settles as the full stop. Where it hits, the heading's words hop, and the band's content
// comes in after it, each part a little after the one before, dropping into place as the ball did. A
// section with no full stop in its heading (a game's name) brings its content in as it comes into
// view. On the home page's end card the ball breaks the three coloured layers on its way down, as a
// ball does in a Ball Race, and the hero's falls on through the page as it scrolls.
//
// The ball sits inside its heading, sized and placed in the heading's own ems (site.css .stop-ball),
// so no resize can misplace it; only its flight is measured, once, as it starts. Everything moves by
// transform and opacity. What waits is hidden by this script alone, and only what is under the
// window when the page opens: without a script, and under prefers-reduced-motion (where this does
// nothing at all), every part is simply there, with the plain full stop.

/** Milliseconds a ball falls a pixel's square root: one gravity for every height, 700 px in half a second. */
const GRAVITY = 18;
/** The ball in flight, in px; it shrinks to the full stop (an em's share, site.css --dot) as it lands. */
const FLIGHT = 28;
/** The two bounces, in px. */
const BOUNCES = [58, 20];

/** What comes in after a band's ball, in order; the rest of a band is there all along. */
const CONTENT = [
  '.band-head p',
  '.games-nav',
  '.gcard',
  '.how-games',
  '.how-studio',
  '.gallery-nav',
  '.gallery > li',
  '.follow > h3',
  '.follow > p',
  '.follow-list > li',
  '.feed-line',
  '.feed-stage',
  '.plans-period',
  '.plans-nav',
  '.plans > li',
  '.plans-terms',
  '.plans-more',
  '.compare-wrap',
  '.faq-list > details',
  '.close-words > p',
  '.close-card > p',
  '.close-actions',
  '.close-die',
  // /games and the game pages.
  '.games-jump > a',
  '.game-band-show',
  '.game-band-text > *',
  '.facts > li',
  '.moments > li',
  '.rules-grid > li',
  '.game-split .game-show',
  '.gp-looks',
  '.flag-wall',
  '.gp-others > li',
  // /contact.
  '.contact-cards > li',
].join(', ');

interface Band {
  el: HTMLElement;
  heading: HTMLElement;
  /** Its heading's full stop; null for a section whose heading has none, which brings its content in without a ball. */
  stop: HTMLElement | null;
  /** Its ball has been sent (or was there from the start): never again. */
  sent: boolean;
  /** Its ball has hit: the content may come in. */
  hit: boolean;
  seen: Set<HTMLElement>;
}

const bands: Band[] = [];
/** Scrolling to an anchor: what it passes on the way is simply there, and the band it stops at waits until it has. */
let jumping = false;

/** Whether the page moves at all: asked once, as the rest of the page's scripts do. */
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Starts the balls: once the page has loaded and stands where it opened (a reload halfway down, an address with a #). */
export function startBalls(): void {
  if (still) return;
  if (document.readyState === 'complete') begin();
  else addEventListener('load', begin, { once: true });
}

function begin(): void {
  for (const stop of document.querySelectorAll<HTMLElement>('main .stop')) {
    const heading = stop.closest<HTMLElement>('h1, h2');
    const el = stop.closest<HTMLElement>('section');
    if (!heading || !el) continue;
    if (heading.tagName === 'H2') splitWords(heading);
    const ball = Object.assign(document.createElement('span'), { className: 'stop-ball' });
    ball.setAttribute('aria-hidden', 'true');
    ball.innerHTML = '<i class="stop-fly"><i class="stop-trail"></i><i class="stop-skin"></i></i>';
    stop.append(ball);
    bands.push({ el, heading, stop, sent: false, hit: false, seen: new Set() });
  }
  // A section whose heading has no full stop (a game's name on /games) brings its content in all the same.
  for (const el of document.querySelectorAll<HTMLElement>('main section')) {
    const heading = el.querySelector<HTMLElement>('h1, h2');
    if (heading && !bands.some((band) => band.el === el) && el.querySelector(CONTENT)) bands.push({ el, heading, stop: null, sent: false, hit: false, seen: new Set() });
  }
  const hero = bands.find((band) => band.heading.tagName === 'H1' && band.stop);
  if (hero?.el.matches('.home-hero')) throughTheLine(hero);
  for (const { el, stop } of bands) if (stop) aim(el, stop);
  for (const band of bands) {
    const box = band.heading.getBoundingClientRect();
    // The first ball falls as the page opens, after the headline's words have landed; any other
    // heading the page opens on, or past, has its full stop already.
    if (band === hero && box.bottom > 0) {
      band.sent = true;
      band.stop!.dataset.ball = 'wait';
      setTimeout(() => void drop(band), 520);
    } else if (box.top < innerHeight) settle(band);
    else if (band.stop) band.stop.dataset.ball = 'wait';
    gather(band);
    headings.observe(band.heading);
  }
  // Hidden by this script, shown by the keyboard too: a part that takes the focus is there at once.
  document.addEventListener('focusin', (event) => {
    const band = bands.find((b) => b.el.contains(event.target as Node));
    if (band && !band.hit) settle(band);
  });
  followAnchors();
}

/** The ball as the full stop, with no fall: the heading was in view already, or has been passed. */
function settle(band: Band): void {
  band.sent = true;
  band.hit = true;
  if (band.stop && band.stop.dataset.ball !== 'fly') band.stop.dataset.ball = 'rest';
  for (const part of waiting(band)) show(part);
}

// ── The content ──────────────────────────────────────────────────────

const waiting = (band: Band) => [...band.el.querySelectorAll<HTMLElement>('[data-wait]')];

/**
 * The band's parts, as they stand now (the plans arrive later: `bandGrew`). One under the window
 * waits for the ball; one in view is there.
 */
function gather(band: Band): void {
  for (const part of band.el.querySelectorAll<HTMLElement>(CONTENT)) {
    if (band.seen.has(part)) continue;
    band.seen.add(part);
    const box = part.getBoundingClientRect();
    if (!box.width || box.top < innerHeight) continue;
    part.dataset.wait = '';
    parts.observe(part);
  }
}

/** Parts have arrived in a band (the plans, from the API): those out of view wait as the others do. */
export function bandGrew(selector: string): void {
  const el = document.querySelector(selector);
  const band = bands.find((b) => b.el === el);
  if (band) gather(band);
}

function show(part: HTMLElement): void {
  parts.unobserve(part);
  delete part.dataset.wait;
  part.dispatchEvent(new CustomEvent('entered'));
}

/**
 * Brings in what waits in a band and stands in the window, top to bottom as it is written, each a
 * little after the one before. Where a part stands is read by its top alone: in a row to swipe, the
 * ones past the screen's side come in with the rest. One already above the window is simply there.
 */
function bring(band: Band): void {
  if (!band.hit || jumping) return;
  let n = 0;
  for (const part of waiting(band)) {
    const box = part.getBoundingClientRect();
    if (box.top > innerHeight - 24) continue;
    show(part);
    // Above the window, or off air under the one on air in the home page's scroll story: simply there.
    if (box.bottom < 0 || part.hasAttribute('data-off')) continue;
    // Dropped into place as the ball was: from a little over it, landing with the videos' pop.
    part.animate(
      [
        { opacity: 0, translate: '0 -26px', scale: '0.97' },
        { opacity: 1, translate: '0 0', scale: '1' },
      ],
      { duration: DUR.enter, delay: DUR.stagger * n++, easing: EASE.pop, fill: 'backwards' },
    );
  }
}

/** A band's ball, if it is time: in view, never sent, and the page not on its way to an anchor. A band with no ball brings its content in then. */
function meet(band: Band): void {
  if (jumping || band.hit) return;
  const box = band.heading.getBoundingClientRect();
  if (box.bottom < 0) return settle(band);
  if (band.sent || box.top >= innerHeight * 0.88 || box.bottom > innerHeight) return;
  if (band.stop) return void drop(band);
  band.sent = true;
  band.hit = true;
  bring(band);
}

const headings = new IntersectionObserver(
  (entries) => {
    for (const { target } of entries) {
      const band = bands.find((b) => b.heading === target);
      if (band) meet(band);
    }
  },
  { rootMargin: '0px 0px -12% 0px', threshold: [0, 1] },
);

const parts = new IntersectionObserver(
  (entries) => {
    for (const el of new Set(entries.filter((e) => e.isIntersecting).map((e) => e.target.closest('section')))) {
      const band = bands.find((b) => b.el === el);
      if (!band) continue;
      meet(band);
      bring(band);
    }
  },
  { rootMargin: '0px 0px -6% 0px' },
);

// ── The flight ───────────────────────────────────────────────────────

interface Frame {
  at: number;
  y: number;
  ease: string;
}

/**
 * A ball falling from `from` px over its full stop and bouncing at each of `stops` (px over it, the
 * last 0), under one gravity: at each it rises `bounces[i]` px and falls to the next. `hits` are the
 * times it touches.
 */
function flight(from: number, stops: number[], bounces: number[]): { frames: Frame[]; hits: number[]; end: number } {
  const frames: Frame[] = [{ at: 0, y: -from, ease: EASE.fall }];
  const hits: number[] = [];
  let at = GRAVITY * Math.sqrt(from - stops[0]);
  stops.forEach((over, i) => {
    frames.push({ at, y: -over, ease: EASE.rise });
    hits.push(at);
    const rise = bounces[i] ?? 0;
    if (!rise) return;
    frames.push({ at: at + GRAVITY * Math.sqrt(rise), y: -over - rise, ease: EASE.fall });
    at += GRAVITY * (Math.sqrt(rise) + Math.sqrt(rise + over - (stops[i + 1] ?? 0)));
  });
  return { frames, hits, end: at };
}

/** The ball of a band falls, bounces and settles; the words hop and the content comes in where it hits. */
async function drop(band: Band): Promise<void> {
  band.sent = true;
  const { heading } = band;
  const stop = band.stop!;
  const fly = stop.querySelector<HTMLElement>('.stop-fly')!;
  const skin = stop.querySelector<HTMLElement>('.stop-skin')!;
  const trail = stop.querySelector<HTMLElement>('.stop-trail')!;
  const base = stop.querySelector('.stop-ball')!.getBoundingClientRect().top;
  const dot = skin.offsetWidth;
  if (!dot || base < 0 || base > innerHeight) return settle(band);

  // On the end card the three layers are in the way: a bounce on each, and through it.
  const layers = band.el.querySelector<HTMLElement>('.close-bars');
  const over = layers ? [...layers.children].map((bar) => base - bar.getBoundingClientRect().top).filter((y) => y > 0 && y < base) : [];
  const stops = [...over, 0, 0, 0];
  const { frames, hits, end } = flight(base + FLIGHT, stops, [...over.map(() => 34), ...BOUNCES, 0]);
  const landed = hits[over.length];

  stop.dataset.ball = 'fly';
  fly.animate(
    frames.map(({ at, y, ease }) => ({ offset: at / end, transform: `translateY(${y}px)`, easing: ease })),
    { duration: end, fill: 'backwards' },
  );
  // 28 px until it lands, then down to the full stop over the two bounces; at each touch it flattens
  // and spreads (the point it touches with holds still, home.css), and stretches a little just before.
  const big = FLIGHT / dot;
  const size = (at: number) => (at <= landed ? big : 1 + (big - 1) * Math.max(0, 1 - (at - landed) / Math.max(1, end - 120 - landed)));
  const squash: Keyframe[] = [];
  const pose = (at: number, sx: number, sy: number) => {
    if (at >= 0 && at <= end + 140) squash.push({ offset: at / (end + 140), transform: `scale(${size(at) * sx}, ${size(at) * sy})` });
  };
  pose(0, 1, 1);
  hits.forEach((at, i) => {
    const hard = i <= over.length ? 1 : 0.6;
    pose(at - 60, 1 - 0.1 * hard, 1 + 0.14 * hard);
    pose(at, 1 + 0.34 * hard, 1 - 0.36 * hard);
    pose(at + 60, 1 - 0.04 * hard, 1 + 0.06 * hard);
  });
  pose(end + 140, 1, 1);
  squash.sort((a, b) => (a.offset as number) - (b.offset as number));
  const settling = skin.animate(squash, { duration: end + 140, fill: 'backwards' });
  // The trail: there while it falls, gone as it hits.
  trail.animate(
    [
      { opacity: 0, transform: 'scaleY(0.2)' },
      { opacity: 0.75, transform: 'scaleY(1)', offset: 0.55 },
      { opacity: 0.75, transform: 'scaleY(1)', offset: 0.92 },
      { opacity: 0, transform: 'scaleY(0.3)' },
    ],
    { duration: hits[0], fill: 'both' },
  );

  over.forEach((_, i) => setTimeout(() => smash(layers!, i, stop), hits[i]));
  if (over.length) setTimeout(() => confetti(layers!, stop), hits[over.length - 1]);
  setTimeout(() => {
    band.hit = true;
    hop(heading);
    bring(band);
  }, landed);
  await settling.finished.catch(() => {});
  stop.dataset.ball = 'rest';
}

/** The heading's words jump where the ball hit, the nearest first, and land as the headline's do. */
function hop(heading: HTMLElement): void {
  const words = [...heading.querySelectorAll<HTMLElement>('.w')].reverse();
  words.forEach((word, i) =>
    word.animate([{ translate: '0 0' }, { translate: '0 -0.2em', easing: EASE.pop, offset: 0.3 }, { translate: '0 0' }], { duration: DUR.land, delay: i * 34, easing: EASE.out }),
  );
}

/** A heading's words in a span each, to hop one by one; its full stop and its spaces stay as they are. */
function splitWords(heading: HTMLElement): void {
  const walk = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walk.nextNode()) if (!walk.currentNode.parentElement!.closest('.stop')) texts.push(walk.currentNode as Text);
  for (const text of texts) {
    const pieces = text.data.split(/(\s+)/).filter(Boolean);
    text.replaceWith(...pieces.map((piece) => (/\S/.test(piece) ? Object.assign(document.createElement('span'), { className: 'w', textContent: piece }) : piece)));
  }
}

/**
 * The hero's ball, as the page scrolls on: it leaves the headline, falls past everything under it and
 * through the checkered line at the hero's foot (home.css, a scroll timeline: the compositor's, and
 * back again as the page scrolls up). Here only how far, whenever the hero's size changes.
 */
function throughTheLine(hero: Band): void {
  const stop = hero.stop!;
  const ball = stop.querySelector<HTMLElement>('.stop-ball')!;
  const measure = () => {
    const foot = hero.el.getBoundingClientRect().bottom;
    // From the heading, not the ball: the ball may be on its way already.
    const from = hero.heading.getBoundingClientRect().bottom;
    ball.style.setProperty('--through', `${Math.round(foot - from + 120)}px`);
    ball.style.setProperty('--grow', String(FLIGHT / ball.querySelector<HTMLElement>('.stop-skin')!.offsetWidth));
  };
  new ResizeObserver(measure).observe(hero.el);
  // A browser with no scroll timeline: the same fall, scrubbed by GSAP's ScrollTrigger (ball-scroll.ts),
  // once the ball rests on the headline, as the CSS one waits for it.
  if (CSS.supports('animation-timeline: scroll()')) return;
  const fallback = () => void import('./ball-scroll.ts').then(({ fallThrough }) => fallThrough(ball, hero.el));
  if (stop.dataset.ball === 'rest') return fallback();
  const resting = new MutationObserver(() => {
    if (stop.dataset.ball !== 'rest') return;
    resting.disconnect();
    fallback();
  });
  resting.observe(stop, { attributeFilter: ['data-ball'] });
}

// ── The end card's layers ────────────────────────────────────────────

/** Shards a layer breaks into, beyond the two ends that stay. */
const SHARDS = 14;

/** Where on a layer the ball will hit, in px from its left end. */
function hitAt(layer: HTMLElement, stop: HTMLElement): number {
  const box = stop.getBoundingClientRect();
  return box.left + box.width / 2 - layer.getBoundingClientRect().left;
}

/** The layers' two ends meet over the heading's full stop from the start, so a layer that breaks moves nothing. */
function aim(el: HTMLElement, stop: HTMLElement): void {
  const layers = el.querySelector<HTMLElement>('.close-bars');
  if (!layers) return;
  new ResizeObserver(() => layers.style.setProperty('--hit', `${Math.round(hitAt(layers, stop))}px`)).observe(el);
}

/** Layer `i` breaks under the ball: shards of its colour fly, and its two ends are left hanging. */
function smash(layers: HTMLElement, i: number, stop: HTMLElement): void {
  const bar = layers.children[i] as HTMLElement;
  const x = hitAt(bar, stop);
  bar.dataset.broken = '';
  const color = getComputedStyle(bar).color;
  const shower = Object.assign(document.createElement('span'), { className: 'close-shards' });
  shower.style.top = `${bar.offsetTop}px`;
  shower.style.left = `${x}px`;
  for (let k = 0; k < SHARDS; k++) {
    const shard = document.createElement('i');
    const side = k % 2 ? 1 : -1;
    const start = side * (4 + k * 6);
    const w = 8 + Math.random() * 16;
    shard.style.cssText = `left:${start}px;width:${w}px;height:${6 + Math.random() * 6}px;background:${color}`;
    shower.append(shard);
    const dx = side * (30 + Math.random() * 130);
    const up = 20 + Math.random() * 60;
    shard.animate(
      [
        { transform: 'none', opacity: 1, easing: EASE.rise },
        { transform: `translate(${dx * 0.45}px, ${-up}px) rotate(${side * 160}deg)`, opacity: 1, offset: 0.35, easing: EASE.fall },
        { transform: `translate(${dx}px, ${150 + Math.random() * 120}px) rotate(${side * (420 + Math.random() * 240)}deg)`, opacity: 0 },
      ],
      { duration: 900 + Math.random() * 300, fill: 'forwards' },
    );
  }
  layers.parentElement!.append(shower);
  setTimeout(() => shower.remove(), 1300);
}

/** The confetti of a video's winner card, in the games' colours and the yellow, bursting up out of the hole and falling past the words. */
const CONFETTI = ['#8b63ff', '#22b3f5', '#24c45f', '#ffd23f', '#ffffff'];
function confetti(layers: HTMLElement, stop: HTMLElement): void {
  const bar = layers.lastElementChild as HTMLElement;
  const burst = Object.assign(document.createElement('span'), { className: 'close-shards' });
  burst.style.top = `${bar.offsetTop}px`;
  burst.style.left = `${hitAt(bar, stop)}px`;
  for (let k = 0; k < 36; k++) {
    const bit = document.createElement('b');
    bit.style.background = CONFETTI[k % CONFETTI.length];
    burst.append(bit);
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const speed = 120 + Math.random() * 220;
    const dx = Math.cos(angle) * speed;
    const up = Math.sin(angle) * speed;
    const spin = (Math.random() - 0.5) * 1080;
    bit.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg) scale(0.4)', opacity: 1, easing: EASE.rise },
        { transform: `translate(${dx * 0.6}px, ${up}px) rotate(${spin * 0.4}deg) scale(1)`, opacity: 1, offset: 0.32, easing: EASE.fall },
        { transform: `translate(${dx}px, ${260 + Math.random() * 200}px) rotate(${spin}deg) scale(0.9)`, opacity: 0 },
      ],
      { duration: 1500 + Math.random() * 700, delay: Math.random() * 120, fill: 'both' },
    );
  }
  layers.parentElement!.append(burst);
  setTimeout(() => burst.remove(), 2500);
}

// ── Links within the page ────────────────────────────────────────────

/**
 * A link within the page glides there (home.css, `html[data-glide]`, set here: once the page has
 * loaded, so an address with a # lands at once, where the browser puts it). What it passes is simply
 * there as it goes by, and the band it stops at sends its ball once it has stopped.
 */
function followAnchors(): void {
  document.documentElement.dataset.glide = '';
  let timer = 0;
  const arrived = () => {
    clearTimeout(timer);
    if (!jumping) return;
    jumping = false;
    for (const band of bands) {
      meet(band);
      bring(band);
    }
  };
  addEventListener('scrollend', arrived);
  document.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href*="#"]');
    if (!link || link.pathname !== location.pathname || !link.hash || event.defaultPrevented) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target) return;
    jumping = true;
    const to = target.getBoundingClientRect().top;
    for (const band of bands) if (!band.hit && band.heading.getBoundingClientRect().top < to - 8) settle(band);
    // Already there, or a browser with no scrollend: it does not wait for ever.
    clearTimeout(timer);
    timer = window.setTimeout(arrived, 1400);
  });
}
