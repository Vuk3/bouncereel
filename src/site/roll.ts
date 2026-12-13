import { EASE } from './timing.ts';

// Digits that turn to a new value as on a scoreboard's drums: each digit that changes rolls to its
// new one (up for a bigger number, down for a smaller one), the rest stand. The games' numbers roll
// up from zero as they come into view (the home page's cards, /games, the game pages: rollInView),
// and from one game's to the next in the home page's scroll story (game-story.ts); a plan's price
// rolls when Yearly / Monthly changes (pricing.ts). They settle with the videos' pop (--ease-pop).
//
// The real digits stay in place, see-through while the drums turn: the width is the final text's
// from the first frame, so nothing moves around it (no layout shift). A screen reader reads the
// number whole from a hidden copy, never the drums nor digit after digit (all of the drawing is
// aria-hidden). Only `transform` animates, through the Web Animations API, so the turning runs on
// the compositor. When the drums stop, the plain text is put back. Under prefers-reduced-motion
// nothing rolls: the new number is simply there.


export interface RollOptions {
  /** 1 when the number grows (the drums turn up), -1 when it shrinks (down). */
  trend: 1 | -1;
  /** Milliseconds a drum turns. */
  duration?: number;
  /** Milliseconds before the first drum turns; each next one 70 ms after, left to right, as the eye reads. */
  delay?: number;
  /** The last digit turns a whole round more, so a count from zero reads as counting, not as a swap. */
  spin?: boolean;
}

function span(className: string, text = ''): HTMLSpanElement {
  return Object.assign(document.createElement('span'), { className, textContent: text });
}

/**
 * Sets `el` (its text is the number to land on) on drums showing `from`, aligned on the right, and
 * returns what turns them; null when no digit would change or motion is reduced, and `el` is left
 * as it was. `from` is drawn at once, so a number waiting out of view can show it until it rolls.
 */
export function drums(el: HTMLElement, from: string, { trend, duration = 620, delay = 0, spin = false }: RollOptions): (() => Promise<void>) | null {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const to = el.textContent ?? '';
  const shift = to.length - from.length;
  const parts: (HTMLElement | string)[] = [];
  const turns: { col: HTMLElement; start: string; end: string }[] = [];
  [...to].forEach((ch, i) => {
    const was = from[i - shift] ?? '';
    if (!/\d/.test(ch) || was === ch) return void parts.push(ch);
    // A digit with none before it (a longer number) turns up from 0.
    const a = /\d/.test(was) ? Number(was) : 0;
    const b = Number(ch);
    const steps = (trend > 0 ? (b - a + 10) % 10 : (a - b + 10) % 10) + (spin && i === to.length - 1 ? 10 : 0);
    const digits = Array.from({ length: steps + 1 }, (_, k) => String((a + trend * k + 100) % 10));
    if (trend < 0) digits.reverse();
    const col = span('roll-col');
    col.append(...digits.map((d) => span('', d)));
    // The column is up to twenty lines tall and waits on its first one: its window cuts it to the
    // digit's line, so it never makes the page, or a row to swipe, taller (site.css `.roll-win`).
    const win = span('roll-win');
    win.append(col);
    const wrap = span('roll');
    wrap.append(span('roll-to', ch), win);
    parts.push(wrap);
    // The column is `steps + 1` lines tall: a step is its share of the column's own height.
    const far = `translate(-50%, ${(-steps / (steps + 1)) * 100}%)`;
    const near = 'translate(-50%, 0)';
    const [start, end] = trend > 0 ? [near, far] : [far, near];
    col.style.transform = start;
    turns.push({ col, start, end });
  });
  if (!turns.length) return null;
  const drawn = span('');
  drawn.setAttribute('aria-hidden', 'true');
  drawn.append(...parts);
  el.replaceChildren(span('visually-hidden', to), drawn);
  return async () => {
    const runs = turns.map(({ col, start, end }, k) => col.animate([{ transform: start }, { transform: end }], { duration, delay: delay + k * 70, easing: EASE.pop, fill: 'forwards' }).finished);
    await Promise.all(runs).catch(() => {});
    el.textContent = to;
  };
}

/**
 * Numbers that roll up from zero on their drums, once, as the list they are in (`lists`, a selector)
 * comes fully into view: a scoreboard settling as the game comes on. A list already in view when the
 * page opens (a reload halfway down) keeps its numbers as they are, unless `opening` says it is the
 * page's first screen, whose numbers roll in with its headline. The real number stays in the text all
 * along, for a screen reader.
 */
export function rollInView(lists: string, { opening = '' } = {}): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const rolls = (list: Element, delay: number) =>
    [...list.querySelectorAll<HTMLElement>('b')].flatMap((b, i) => drums(b, (b.textContent ?? '').replace(/\d/g, '0'), { trend: 1, duration: 1100, delay: delay + i * 90, spin: true }) ?? []);
  const waiting = new Map<Element, (() => Promise<void>)[]>();
  const watch = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting, intersectionRatio } of entries) {
        const ready = waiting.get(target);
        if (!ready) {
          // The first report: out of view, the numbers wait on zero; in view, they are left alone.
          if (isIntersecting) {
            watch.unobserve(target);
            continue;
          }
          waiting.set(target, rolls(target, 120));
          continue;
        }
        if (intersectionRatio < 0.9) continue;
        watch.unobserve(target);
        waiting.delete(target);
        for (const roll of ready) void roll();
      }
    },
    { threshold: [0, 0.9] },
  );
  for (const list of document.querySelectorAll(lists)) {
    if (opening && list.matches(opening) && scrollY < 40) {
      for (const roll of rolls(list, 420)) void roll();
      continue;
    }
    watch.observe(list);
  }
}
