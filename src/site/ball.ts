// The home page's bouncing ball and how its bands come in (docs/website.md §3, "The ball"). Every
// section's heading ends with a full stop (`.stop` in index.html), and the full stop is a ball: the
// first time a heading comes into view it falls from the top of the window, bounces twice and
// settles as the full stop. Where it hits, the heading's words hop, and the band's content comes in
// after it, each part a little after the one before. On the end card it breaks the three coloured
// layers on its way down, as a ball does in a Ball Race.
//
// The ball sits inside its heading, sized and placed in the heading's own ems (home.css .stop-ball),
// so no resize can misplace it; only its flight is measured, once, as it starts. Everything moves by
// transform and opacity. What waits is hidden by this script alone, and only what is under the
// window when the page opens: without a script, and under prefers-reduced-motion (where this does
// nothing at all), every part is simply there, with the plain full stop.

/** The videos' overshoot (easeOutBack, src/render/draw.ts): the headline's words land with it and the headings' hop with it. */
const BACK = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
/** Gravity as easing: a fall from rest and the rise it mirrors, exactly quadratic. */
const FALL = 'cubic-bezier(0.333, 0, 0.667, 0.333)';
const RISE = 'cubic-bezier(0.333, 0.667, 0.667, 1)';
/** Milliseconds a ball falls a pixel's square root: one gravity for every height, 700 px in half a second. */
const GRAVITY = 18;
/** The ball in flight, in px; it shrinks to the full stop (an em's share, home.css --dot) as it lands. */
const FLIGHT = 28;
/** The two bounces, in px. */
const BOUNCES = [58, 20];
/** Between a band's parts as they come in, and how long each takes. */
const STAGGER = 60;
const ENTER = 560;

/** What comes in after a band's ball, in order; the rest of a band is there all along. */
const CONTENT = [
  '.band-head p',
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
  '.faq-list > details',
  '.close-words > p',
  '.close-actions',
  '.close-die',
].join(', ');

interface Band {
  el: HTMLElement;
  heading: HTMLElement;
  stop: HTMLElement;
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
  const hero = bands.find((band) => band.heading.tagName === 'H1');
  if (hero) throughTheLine(hero);
  for (const { el, stop } of bands) aim(el, stop);
  for (const band of bands) {
    const box = band.heading.getBoundingClientRect();
    // The first ball falls as the page opens, after the headline's words have landed; any other
    // heading the page opens on, or past, has its full stop already.
    if (band === hero && box.bottom > 0) {
      band.sent = true;
      band.stop.dataset.ball = 'wait';
      setTimeout(() => void drop(band), 520);
    } else if (box.top < innerHeight) settle(band);
    else band.stop.dataset.ball = 'wait';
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
  if (band.stop.dataset.ball !== 'fly') band.stop.dataset.ball = 'rest';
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
    if (box.bottom < 0) continue;
    part.animate(
      [
        { opacity: 0, translate: '0 24px' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: ENTER, delay: STAGGER * n++, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' },
    );
  }
}

/** A band's ball, if it is time: in view, never sent, and the page not on its way to an anchor. */
function meet(band: Band): void {
  if (jumping || band.hit) return;
  const box = band.heading.getBoundingClientRect();
  if (box.bottom < 0) return settle(band);
  if (!band.sent && box.top < innerHeight * 0.88 && box.bottom <= innerHeight) void drop(band);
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
  const frames: Frame[] = [{ at: 0, y: -from, ease: FALL }];
  const hits: number[] = [];
  let at = GRAVITY * Math.sqrt(from - stops[0]);
  stops.forEach((over, i) => {
    frames.push({ at, y: -over, ease: RISE });
    hits.push(at);
    const rise = bounces[i] ?? 0;
    if (!rise) return;
    frames.push({ at: at + GRAVITY * Math.sqrt(rise), y: -over - rise, ease: FALL });
    at += GRAVITY * (Math.sqrt(rise) + Math.sqrt(rise + over - (stops[i + 1] ?? 0)));
  });
  return { frames, hits, end: at };
}

/** The ball of a band falls, bounces and settles; the words hop and the content comes in where it hits. */
async function drop(band: Band): Promise<void> {
  band.sent = true;
  const { stop, heading } = band;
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
    word.animate([{ translate: '0 0' }, { translate: '0 -0.2em', easing: BACK, offset: 0.3 }, { translate: '0 0' }], { duration: 520, delay: i * 34, easing: 'ease-out' }),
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
  const ball = hero.stop.querySelector<HTMLElement>('.stop-ball')!;
  const measure = () => {
    const foot = hero.el.getBoundingClientRect().bottom;
    // From the heading, not the ball: the ball may be on its way already.
    const from = hero.heading.getBoundingClientRect().bottom;
    ball.style.setProperty('--through', `${Math.round(foot - from + 120)}px`);
    ball.style.setProperty('--grow', String(FLIGHT / ball.querySelector<HTMLElement>('.stop-skin')!.offsetWidth));
  };
  new ResizeObserver(measure).observe(hero.el);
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
        { transform: 'none', opacity: 1, easing: RISE },
        { transform: `translate(${dx * 0.45}px, ${-up}px) rotate(${side * 160}deg)`, opacity: 1, offset: 0.35, easing: FALL },
        { transform: `translate(${dx}px, ${150 + Math.random() * 120}px) rotate(${side * (420 + Math.random() * 240)}deg)`, opacity: 0 },
      ],
      { duration: 900 + Math.random() * 300, fill: 'forwards' },
    );
  }
  layers.parentElement!.append(shower);
  setTimeout(() => shower.remove(), 1300);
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
