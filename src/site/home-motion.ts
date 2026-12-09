import { drums } from './roll.ts';

// The home page's motion beyond its live games (docs/website.md §3, "Motion does a job"): one moment
// a band, each taken from the videos themselves. What CSS can do alone stays in site.css (the
// headline landing, the end card's bars); this is what needs the page: the matchups' crawl looping
// and resting while nobody can see it, the game cards' numbers rolling up the first time they come
// into view, and a light following a mouse over the deep cards. The narrator's words are home.ts's
// (followWords), beside the voice they follow.
//
// None of it runs off screen or in a hidden tab, and under prefers-reduced-motion nothing here moves
// by itself (the light only follows a mouse).

export function startHomeMotion(): void {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still) {
    loopCrawl();
    rollFigures();
  }
  followLight();
}

/**
 * The crawl of matchups at the hero's foot: a second copy of its list, hidden from screen readers,
 * makes the loop (in the page it would be bytes before the first paint), and `data-loop` starts the
 * CSS animation, on the compositor. It rests (paused, where it was) while it is off screen or the
 * tab is hidden, so it costs nothing while nobody can read it. Its Pause is a checkbox (site.css).
 */
function loopCrawl(): void {
  const crawl = document.querySelector<HTMLElement>('.crawl');
  const list = crawl?.querySelector('.crawl-list');
  if (!crawl || !list) return;
  const copy = list.cloneNode(true) as HTMLElement;
  copy.removeAttribute('aria-label');
  copy.setAttribute('aria-hidden', 'true');
  list.after(copy);
  crawl.dataset.loop = '';
  let seen = true;
  const settle = () => crawl.toggleAttribute('data-rest', !seen || document.hidden);
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    settle();
  }).observe(crawl);
  document.addEventListener('visibilitychange', settle);
}

/**
 * The game cards' numbers (15 sequences, 199 flags, 453 players…) roll up from zero on their drums,
 * once, as each card's row comes fully into view: a scoreboard settling as the game comes on. A row
 * already in view when the page opens (a reload halfway down) keeps its numbers as they are. The
 * real number stays in the text all along, for a screen reader (roll.ts).
 */
function rollFigures(): void {
  const waiting = new Map<Element, (() => Promise<void>)[]>();
  const watch = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting, intersectionRatio } of entries) {
        const rolls = waiting.get(target);
        if (!rolls) {
          // The first report: out of view, the numbers wait on zero; in view, they are left alone.
          if (isIntersecting) {
            watch.unobserve(target);
            continue;
          }
          const figures = [...target.querySelectorAll<HTMLElement>('b')];
          waiting.set(
            target,
            figures.flatMap((b, i) => drums(b, (b.textContent ?? '').replace(/\d/g, '0'), { trend: 1, duration: 1100, delay: 120 + i * 90, spin: true }) ?? []),
          );
          continue;
        }
        if (intersectionRatio < 0.9) continue;
        watch.unobserve(target);
        waiting.delete(target);
        for (const roll of rolls) void roll();
      }
    },
    { threshold: [0, 0.9] },
  );
  for (const list of document.querySelectorAll('.gcard-figures')) watch.observe(list);
}

/**
 * A soft light that follows a mouse over the deep cards (the games' cards, the end card), as a
 * spotlight follows a player: the card's ::after, moved by `translate` alone (site.css), its place
 * set once a frame however fast the mouse moves. A finger or a pen gets none.
 */
function followLight(): void {
  for (const card of document.querySelectorAll<HTMLElement>('.gcard, .close-card')) {
    let frame = 0;
    let x = 0;
    let y = 0;
    const place = () => {
      frame = 0;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--light-x', `${x - box.left}px`);
      card.style.setProperty('--light-y', `${y - box.top}px`);
      card.classList.add('lit');
    };
    card.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      x = event.clientX;
      y = event.clientY;
      frame ||= requestAnimationFrame(place);
    });
    card.addEventListener('pointerleave', () => {
      cancelAnimationFrame(frame);
      frame = 0;
      card.classList.remove('lit');
    });
  }
}
