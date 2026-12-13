import './game-story.css';
import { gsap } from './motion.ts';
import { drums } from './roll.ts';
import { curve, DUR, EASE } from './timing.ts';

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
// catch it up in a third of a second (a GSAP tween of the timeline's progress, as a scrub is); no
// ScrollTrigger (motion.ts says why). Built only from 1024 px and with motion (gsap.matchMedia), and taken down
// again when the window narrows or motion is reduced: the cards are then the row to swipe they are
// without a script. Every card stays in the page and in the accessibility tree; the keyboard reaching
// one that is not on air scrolls the story to it.

const band = document.querySelector<HTMLElement>('#games')!;
const story = band.querySelector<HTMLElement>('.gstory')!;
const stage = story.querySelector<HTMLElement>('.gstory-stage')!;
const inner = stage.querySelector<HTMLElement>('.band-inner')!;
const cards = [...band.querySelectorAll<HTMLElement>('.gcard')];

export function startStory(): void {
  gsap.matchMedia().add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', build);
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
/** Seconds the bars and the drifting name take to catch the scroll up. */
const CATCH_UP = 0.35;

function build(): () => void {
  const ease = { cut: curve(EASE.cut), out: curve(EASE.out) };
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
  let cutting: gsap.core.Timeline | null = null;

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
    cutting?.progress(1);
    const dir = b > a ? 1 : -1;
    const out = cards[a];
    const next = cards[b];
    delete out.dataset.on;
    out.dataset.leaving = '';
    next.dataset.on = '';
    const media = (card: HTMLElement) => card.querySelectorAll('.gcard-phone > img, .gcard-phone > video');
    const body = (card: HTMLElement) => card.querySelector<HTMLElement>('.gcard-body')!;
    const bars = (card: HTMLElement) => card.querySelector<HTMLElement>('.gcard-bars')!;
    const seconds = DUR.cut / 1000;
    cutting = gsap
      .timeline({
        defaults: { duration: seconds, ease: ease.cut },
        onComplete: () => {
          delete out.dataset.leaving;
          gsap.set([...media(out), body(out), bars(out)], { clearProps: 'transform,opacity' });
          cutting = null;
        },
      })
      .fromTo(media(out), { yPercent: 0 }, { yPercent: -100 * dir }, 0)
      .fromTo(media(next), { yPercent: 100 * dir }, { yPercent: 0 }, 0)
      .to([body(out), bars(out)], { opacity: 0, y: -24 * dir, duration: seconds * 0.5, ease: ease.out }, 0)
      .fromTo(bars(next), { opacity: 0 }, { opacity: 1, duration: seconds * 0.5, ease: ease.out }, seconds * 0.5)
      .fromTo(
        body(next).children,
        { opacity: 0, y: 28 * dir },
        { opacity: 1, y: 0, duration: DUR.enter / 1000, ease: ease.out, stagger: DUR.stagger / 1000, clearProps: 'transform,opacity' },
        seconds * 0.2,
      );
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
  const scrolled = gsap.timeline({ paused: true });
  fills.forEach((fill, i) => scrolled.fromTo(fill, { scaleX: 0 }, { scaleX: 1, ease: 'none', duration: 1 }, i));
  scrolled.fromTo(ident, { x: () => innerWidth * 0.04 }, { x: () => -innerWidth * 0.32, ease: 'none', duration: cards.length }, 0);

  /** Where the story's scroll starts and ends, in the page's scroll. */
  const range = () => {
    const box = story.getBoundingClientRect();
    return { start: scrollY + box.top - HEADER, end: scrollY + box.bottom - innerHeight };
  };
  let following: gsap.core.Tween | null = null;
  /** The scroll read: the game on air at once, the bars and the name caught up (or set, `now`). */
  function read(now = false): void {
    const { start, end } = range();
    const progress = gsap.utils.clamp(0, 1, (scrollY - start) / Math.max(1, end - start));
    pick(Math.min(cards.length - 1, Math.floor(progress * cards.length)));
    following?.kill();
    following = null;
    if (now) scrolled.progress(progress);
    else following = gsap.to(scrolled, { progress, duration: CATCH_UP, ease: 'power3' });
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
  // A window resized: the drift is as wide as the window, its values read again.
  const resized = () => {
    scrolled.invalidate();
    read(true);
  };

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
    following?.kill();
    cutting?.progress(1);
    fields.remove();
    rail.remove();
    delete band.dataset.story;
    band.classList.remove('deep');
    for (const card of cards) {
      delete card.dataset.on;
      delete card.dataset.leaving;
      card.removeAttribute('data-off');
      gsap.set(card.querySelectorAll('.gcard-phone > img, .gcard-phone > video, .gcard-body, .gcard-body > *, .gcard-bars'), { clearProps: 'transform,opacity' });
    }
    if (past) scrollBy({ top: story.offsetHeight - tall, behavior: 'instant' });
  };
}
