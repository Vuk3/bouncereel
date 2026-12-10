import { drums } from './roll.ts';

// The home page's smaller moves (docs/website.md §3, "Motion"): the matchups' crawl looping and
// resting while nobody can see it, the game cards' numbers rolling up the first time they come into
// view, a light following a mouse over the deep cards, and the arrows over the row of recordings.
// The ball and how the bands come in are ball.ts's, the reels reel.ts's, the scenes feed.ts's; the
// narrator's words are home.ts's (followWords), beside the voice they follow.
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
  galleryArrows();
}

/**
 * The recordings' row moves on by the cards in view when an arrow over it is pressed; a finger
 * swipes it, so a phone has none (home.css). An arrow with nothing further its way is off.
 */
function galleryArrows(): void {
  const row = document.querySelector<HTMLElement>('#gallery-row');
  const nav = document.querySelector<HTMLElement>('.gallery-nav');
  if (!row || !nav) return;
  nav.hidden = false;
  const [back, on] = [...nav.querySelectorAll<HTMLButtonElement>('button')];
  const mark = () => {
    back.disabled = row.scrollLeft <= 2;
    on.disabled = row.scrollLeft >= row.scrollWidth - row.clientWidth - 2;
  };
  for (const button of [back, on]) {
    button.addEventListener('click', () => {
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
      row.scrollBy({ left: Number(button.dataset.step) * row.clientWidth * 0.8, behavior });
    });
  }
  row.addEventListener('scroll', mark, { passive: true });
  new ResizeObserver(mark).observe(row);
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
 * spotlight follows a player: a round in a box cut to the card's corners (the card itself cuts
 * nothing: its shadow and the ball reach past it), moved by `translate` alone (site.css), its place
 * set once a frame however fast the mouse moves. A finger or a pen gets none.
 */
function followLight(): void {
  for (const card of document.querySelectorAll<HTMLElement>('.gcard, .close-card')) {
    const light = Object.assign(document.createElement('span'), { className: 'light' });
    light.setAttribute('aria-hidden', 'true');
    card.append(light);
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
