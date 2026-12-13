import './game-story.css';
import { drums } from './roll.ts';
import { DUR, EASE } from './timing.ts';

// The home page's games as a scroll story, on a laptop (docs/website.md §4, The games): the stage
// holds under the header while the scroll walks through Ball Race, Arena Clash and Goal Rush. One
// phone cuts from game to game with the videos' cut (the clip slides up out of the frame and the next
// in from under it, down when the scroll goes back), the game's name, rules and numbers change beside
// it (the numbers rolling on the drums, roll.ts), the field behind takes the game's deep colour, and
// the channels on the right fill a bar each as the scroll passes through their game.
//
// The stage holds by CSS `position: sticky` (game-story.css), never a pin, which would wrap and transform
// the band, and a transformed or clipping ancestor would cut the heading's ball (ball.ts). The scroll is
// read here, only while the story is within a window of the screen, and the bars and the drifting name
// catch it up in a third of a second, eased out, as a scrub does; the cut is the Web Animations API's,
// on the tokens' easings and durations (timing.ts). Built only from 1024 px and with motion (a media
// query, watched), and taken down again when the window narrows or motion is reduced: the cards are
// then the row to swipe they are
// without a script. Every card stays in the page and in the accessibility tree; the keyboard reaching
// one that is not on air scrolls the story to it.

const band = document.querySelector<HTMLElement>('#games')!;
const story = band.querySelector<HTMLElement>('.gstory')!;
const stage = story.querySelector<HTMLElement>('.gstory-stage')!;
const inner = stage.querySelector<HTMLElement>('.band-inner')!;
const cards = [...band.querySelectorAll<HTMLElement>('.gcard')];

export function startStory(): void {
  const fits = matchMedia('(min-width: 1024px) and (prefers-reduced-motion: no-preference)');
  let takeDown: (() => void) | null = null;
  const fit = () => {
    if (fits.matches && !takeDown) takeDown = build();
    else if (!fits.matches && takeDown) {
      takeDown();
      takeDown = null;
    }
  };
  fits.addEventListener('change', fit);
  fit();
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  return Object.assign(document.createElement(tag), { className, textContent: text });
}

const nameOf = (card: HTMLElement) => card.querySelector('.gcard-title')!.textContent!.trim();
/** A card's numbers on its scoreboard. */
const figures = (card: HTMLElement) => [...card.querySelectorAll<HTMLElement>('.gcard-figures b')];
/**
 * A number as it reads, whether or not its drums are turning (roll.ts keeps it whole in a hidden copy).
 * Written here rather than imported from reel.ts: a lazy chunk importing from home.ts's own chunk made
 * the bundler preload the Kokoro chunk on the home page (vite.config.ts homeScriptsLast).
 */
const said = (b: HTMLElement) => b.querySelector('.visually-hidden')?.textContent ?? b.textContent ?? '';

/** The header's height: the stage holds under it. */
const HEADER = 64;
/** Milliseconds the bars and the drifting name take to catch the scroll up. */
const CATCH_UP = 350;

function build(): () => void {
  // Each number as the page wrote it, before any drum turns it.
  for (const card of cards) for (const b of figures(card)) b.dataset.n ??= said(b);

  // A page opened past the band (a reload further down) keeps what it shows where it is: the story's
  // height comes in above the window, and the scroll moves with it in the same frame.
  const tall = story.offsetHeight;
  const past = story.getBoundingClientRect().bottom <= 0;
  band.dataset.story = '';
  band.classList.add('deep');
  if (past) scrollBy({ top: story.offsetHeight - tall, behavior: 'instant' });

  // The fields behind the stage, one a game, and the name of the one on air across them.
  const fields = el('div', 'gstory-fields');
  fields.setAttribute('aria-hidden', 'true');
  const grounds = cards.map((card) => {
    const field = el('div', 'gstory-field');
    field.dataset.game = card.dataset.game;
    return field;
  });
  const ident = el('b', 'gstory-ident');
  fields.append(...grounds, ident);
  stage.prepend(fields);

  // The channels: a button a game, its bar filling as the scroll passes through it.
  const rail = el('ol', 'gstory-rail');
  rail.setAttribute('aria-label', 'The three games');
  const fills: HTMLElement[] = [];
  const buttons = cards.map((card, i) => {
    const item = el('li');
    const button = el('button');
    button.type = 'button';
    const bar = el('i');
    const fill = el('b');
    bar.append(fill);
    fills.push(fill);
    button.append(card.querySelector('.gcard-title .game-icon')!.cloneNode(true), el('span', '', nameOf(card)), bar);
    button.addEventListener('click', () => jump(i, 'smooth'));
    item.append(button);
    rail.append(item);
    return button;
  });
  inner.append(rail);

  let on = -1;
  /** The cut under way: `finish` ends it at once, as the next one starts or the story is taken down. */
  let cutting: { finish: () => void } | null = null;

  /** Game `i` on air: its field, its channel, its clip (game-cards.ts plays only the card not marked off). */
  function pick(i: number): void {
    if (i === on) return;
    const from = on;
    on = i;
    grounds.forEach((field, n) => field.toggleAttribute('data-on', n === i));
    buttons.forEach((button, n) => button.setAttribute('aria-current', String(n === i)));
    cards.forEach((card, n) => card.toggleAttribute('data-off', n !== i));
    ident.textContent = nameOf(cards[i]);
    if (from < 0) {
      cards[i].dataset.on = '';
      return;
    }
    cut(from, i);
  }

  /** The cut from card `a` to card `b`, as the hero's screen cuts: the next one in from under (or over, going back). */
  function cut(a: number, b: number): void {
    cutting?.finish();
    const dir = b > a ? 1 : -1;
    const out = cards[a];
    const next = cards[b];
    delete out.dataset.on;
    out.dataset.leaving = '';
    next.dataset.on = '';
    const media = (card: HTMLElement) => [...card.querySelectorAll<HTMLElement>('.gcard-phone > img, .gcard-phone > video')];
    const body = (card: HTMLElement) => card.querySelector<HTMLElement>('.gcard-body')!;
    const bars = (card: HTMLElement) => card.querySelector<HTMLElement>('.gcard-bars')!;
    const slide = (y: number) => ({ transform: `translateY(${y}%)` });
    const lift = (y: number, opacity: number) => ({ transform: `translateY(${y}px)`, opacity });
    // What leaves holds where it ends until the whole cut is over (its card is hidden then); what
    // comes in waits unseen for its turn, and ends as it is in the page.
    const leaving = [
      ...media(out).map((m) => m.animate([slide(0), slide(-100 * dir)], { duration: DUR.cut, easing: EASE.cut, fill: 'forwards' })),
      ...[body(out), bars(out)].map((part) =>
        part.animate([lift(0, 1), lift(-24 * dir, 0)], { duration: DUR.cut * 0.5, easing: EASE.out, fill: 'forwards' }),
      ),
    ];
    const coming = [
      ...media(next).map((m) => m.animate([slide(100 * dir), slide(0)], { duration: DUR.cut, easing: EASE.cut })),
      bars(next).animate([{ opacity: 0 }, { opacity: 1 }], { duration: DUR.cut * 0.5, delay: DUR.cut * 0.5, easing: EASE.out, fill: 'backwards' }),
      ...[...body(next).children].map((part, k) =>
        part.animate([lift(28 * dir, 0), lift(0, 1)], {
          duration: DUR.enter,
          delay: DUR.cut * 0.2 + k * DUR.stagger,
          easing: EASE.out,
          fill: 'backwards',
        }),
      ),
    ];
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      delete out.dataset.leaving;
      for (const animation of leaving) animation.cancel();
      if (cutting === run) cutting = null;
    };
    const run = {
      finish: () => {
        for (const animation of [...leaving, ...coming]) animation.finish();
        done();
      },
    };
    cutting = run;
    Promise.all([...leaving, ...coming].map((animation) => animation.finished)).then(done, () => {});
    // The scoreboard turns from the last game's numbers to this one's.
    const was = figures(out).map((f) => f.dataset.n!);
    figures(next).forEach((f, k) => {
      f.textContent = f.dataset.n!;
      const up = parseInt(f.dataset.n!, 10) >= parseInt(was[k] ?? '0', 10);
      void drums(f, was[k] ?? '', { trend: up ? 1 : -1, duration: 900, delay: 160 + k * 90 })?.();
    });
  }

  // The scroll: the bars and the drifting name follow it; the game on air is the third of the way the
  // scroll is in. From the stage reaching the header to the band's foot reaching the window's.
  /** The bars and the name at a point of the story, 0 to 1: a bar a third, the name across a third of the window. */
  function show(progress: number): void {
    fills.forEach((fill, i) => (fill.style.transform = `scaleX(${Math.min(1, Math.max(0, progress * cards.length - i))})`));
    ident.style.transform = `translateX(${innerWidth * (0.04 - 0.36 * progress)}px)`;
  }
  let shown = 0;
  let follow = 0;
  /** The bars and the name caught up to `progress`, from where they are, eased out (a cubic) as a scrub catches up. */
  function catchUp(progress: number): void {
    cancelAnimationFrame(follow);
    const from = shown;
    const begun = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - begun) / CATCH_UP));
      shown = from + (progress - from) * (1 - (1 - t) ** 3);
      show(shown);
      follow = t < 1 ? requestAnimationFrame(step) : 0;
    };
    follow = requestAnimationFrame(step);
  }

  /** Where the story's scroll starts and ends, in the page's scroll. */
  const range = () => {
    const box = story.getBoundingClientRect();
    return { start: scrollY + box.top - HEADER, end: scrollY + box.bottom - innerHeight };
  };
  /** The scroll read: the game on air at once, the bars and the name caught up (or set, `now`). */
  function read(now = false): void {
    const { start, end } = range();
    const progress = Math.min(1, Math.max(0, (scrollY - start) / Math.max(1, end - start)));
    pick(Math.min(cards.length - 1, Math.floor(progress * cards.length)));
    if (!now) return catchUp(progress);
    cancelAnimationFrame(follow);
    shown = progress;
    show(progress);
  }
  // Read once a frame while the page scrolls, and only with the story within a window of the screen;
  // as it leaves, once more, so a fast scroll past it leaves it at its end or its start.
  let near = false;
  let frame = 0;
  const scrolling = () => {
    if (near && !frame) frame = requestAnimationFrame(() => ((frame = 0), read()));
  };
  const nearby = new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    read(!near);
  }, { rootMargin: '100% 0px' });
  // A window resized: the drift is as wide as the window.
  const resized = () => read(true);

  /** The scroll to game `i`'s stretch: a channel pressed glides there, the keyboard jumps. */
  function jump(i: number, behavior: ScrollBehavior): void {
    const { start, end } = range();
    scrollTo({ top: start + ((i + 0.4) / cards.length) * (end - start), behavior });
    if (behavior === 'instant') pick(i);
  }
  const focused = (event: FocusEvent) => {
    const i = cards.findIndex((card) => card.contains(event.target as Node));
    if (i >= 0 && i !== on) jump(i, 'instant');
  };
  band.addEventListener('focusin', focused);
  addEventListener('scroll', scrolling, { passive: true });
  addEventListener('resize', resized, { passive: true });
  nearby.observe(story);
  read(true);

  return () => {
    const tall = story.offsetHeight;
    const past = story.getBoundingClientRect().bottom <= 0;
    band.removeEventListener('focusin', focused);
    removeEventListener('scroll', scrolling);
    removeEventListener('resize', resized);
    nearby.disconnect();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(follow);
    cutting?.finish();
    fields.remove();
    rail.remove();
    delete band.dataset.story;
    band.classList.remove('deep');
    for (const card of cards) {
      delete card.dataset.on;
      delete card.dataset.leaving;
      card.removeAttribute('data-off');
    }
    if (past) scrollBy({ top: story.offsetHeight - tall, behavior: 'instant' });
  };
}
