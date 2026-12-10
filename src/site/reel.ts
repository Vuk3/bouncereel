// What the home page's dice do (docs/website.md §3): the die on the button tumbles, and the new
// matchup's name spins in as on a slot machine's reel, past others the game really plays. Both move
// by transform and opacity alone, and neither does anything under prefers-reduced-motion: the new
// name is simply there.

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A die's icon hops and turns over twice, as the button's matchup is rolled. */
export function tumble(button: HTMLElement): void {
  if (still()) return;
  button.querySelector('svg')?.animate(
    [
      { transform: 'none', easing: 'cubic-bezier(0.333, 0.667, 0.667, 1)' },
      { transform: 'translateY(-9px) rotate(300deg) scale(1.15)', offset: 0.42, easing: 'cubic-bezier(0.333, 0, 0.667, 0.333)' },
      { transform: 'translateY(0) rotate(630deg)', offset: 0.78, easing: 'cubic-bezier(0.333, 0.667, 0.667, 1)' },
      { transform: 'translateY(-2px) rotate(690deg)', offset: 0.89 },
      { transform: 'rotate(720deg)' },
    ],
    { duration: 760 },
  );
}

/** The matchups in the crawl at the hero's foot that `game` plays: real ones, for a reel to spin past. */
export function crawlMatchups(game?: string): string[] {
  return [...document.querySelectorAll<HTMLElement>('.crawl-list:not([aria-hidden]) li')]
    .filter((li) => !game || li.querySelector('img')?.getAttribute('src')?.includes(game))
    .map((li) => li.textContent!.trim());
}

/** The sides in those matchups, one by one ("Fibonacci", "Red Star Belgrade", "Serbia"). */
export function crawlSides(game: string): string[] {
  return [...new Set(crawlMatchups(game).flatMap((name) => name.replace(/^[^:]+: /, '').split(' vs ')))];
}

const shuffled = <T>(list: T[]): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
};

/** What an element says, whether or not its reel is still turning. */
export const textOf = (el: HTMLElement): string => el.querySelector('.visually-hidden')?.textContent ?? el.textContent ?? '';

/**
 * `el`'s text spins in on a reel: from `from` (what it said before) past a few of `past` to what it
 * says now, coming to rest a little over and back, as a reel does. The text itself holds the place,
 * unseen, so nothing moves round it, and a screen reader hears the new name alone.
 */
export function spin(el: HTMLElement, from: string, past: string[], { duration = 900, delay = 0 } = {}): void {
  const to = el.textContent ?? '';
  if (still() || !to || el.querySelector('.reel')) return;
  const names = [from, ...shuffled(past.filter((name) => name !== to && name !== from)).slice(0, 5), to];
  const span = (className: string, text = '') => Object.assign(document.createElement('span'), { className, textContent: text });
  const reel = span('reel');
  reel.setAttribute('aria-hidden', 'true');
  const column = span('reel-column');
  column.append(...names.map((name) => span('', name)));
  reel.append(span('reel-place', to), column);
  el.replaceChildren(span('visually-hidden', to), reel);
  const up = `translateY(${((1 - names.length) / names.length) * 100}%)`;
  const over = `translateY(${((1.14 - names.length) / names.length) * 100 - 28 / names.length}%)`;
  const run = column.animate(
    [
      { transform: 'none', easing: 'cubic-bezier(0.3, 0.1, 0.25, 1)' },
      { transform: over, offset: 0.82, easing: 'ease-in-out' },
      { transform: up },
    ],
    { duration, delay, fill: 'both' },
  );
  // Back to plain text, unless something newer has been written meanwhile.
  run.finished
    .then(() => {
      if (reel.isConnected) el.textContent = to;
    })
    .catch(() => {});
}
