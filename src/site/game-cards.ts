import { wholeFile } from './gallery.ts';

// The home page's games (#games in index.html, `.gcard` in site.css): each card's phone plays nine
// seconds of a real recording on a loop, three moments of three seconds, as a story does: bars
// across its top fill as each plays, and the rule the moment shows lights up under it, its detail
// open. A rule pressed goes to its moment.
//
// The three play together, each while its phone is in view (in the home page's scroll story, only
// the one on air: game-story.ts marks the others `data-off`); a clip is fetched whole when it is first
// wanted (wholeFile: seeking needs it, and Safari needs it to play at all), and until it plays the
// phone shows its still. Nothing plays off screen or in a hidden tab. Under prefers-reduced-motion
// no clip is fetched: a press on a rule shows that moment's still.

/** Seconds a moment lasts in every clip (public/gallery/<game>-loop.mp4, cut as docs/website.md §5 says); `--beat` in site.css says the same. */
const BEAT = 3;
const BEATS = 3;

export function startGameCards(): void {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const card of document.querySelectorAll<HTMLElement>('.gcard')) startCard(card, still);

  // Each card's rules hold the height they have with the longest detail open, so the card keeps its
  // height from moment to moment (site.css, `.gcard-beats`). A rule's own part (its padding and name)
  // is its height less its detail's, right even while one closes and the next opens.
  const measuring = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const list = target as HTMLElement;
      let rules = 0;
      let longest = 0;
      for (const rule of list.querySelectorAll<HTMLElement>('button')) {
        const detail = rule.querySelector<HTMLElement>('span')!;
        rules += rule.offsetHeight - detail.offsetHeight;
        longest = Math.max(longest, detail.scrollHeight);
      }
      list.style.minHeight = `${rules + longest}px`;
    }
  });
  for (const list of document.querySelectorAll<HTMLElement>('.gcard-beats')) measuring.observe(list);
  gameNav();
}

/**
 * Over the row to swipe (under 1024 px; site.css hides it wider, and in the scroll story): a button a
 * game, the one in view marked, as the plans have theirs (pricing.ts planNav). A press glides the row
 * to its card. Built here, so a page without a script has the row alone, which still swipes.
 */
function gameNav(): void {
  const row = document.querySelector<HTMLElement>('#games .gcards');
  if (!row) return;
  const cards = [...row.querySelectorAll<HTMLElement>(':scope > .gcard')];
  const nav = document.createElement('div');
  nav.className = 'games-nav';
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', 'The three games');
  // Where a card starts, as the row's scroll position: the row's padding is its scroll padding.
  const start = (card: HTMLElement) => card.offsetLeft - (parseFloat(getComputedStyle(row).scrollPaddingInlineStart) || 0);
  const buttons = cards.map((card) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'games-name' });
    button.dataset.game = card.dataset.game;
    button.textContent = card.querySelector('.gcard-title')!.textContent!.trim();
    button.addEventListener('click', () =>
      row.scrollTo({ left: start(card), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }),
    );
    return button;
  });
  nav.append(...buttons);
  row.before(nav);

  // The card in view is the one whose start is nearest the row's; at the end of the row, the last.
  const mark = () => {
    const x = row.scrollLeft;
    let at = cards.reduce((best, card, i) => (Math.abs(start(card) - x) < Math.abs(start(cards[best]) - x) ? i : best), 0);
    if (x > 0 && x >= row.scrollWidth - row.clientWidth - 2) at = cards.length - 1;
    buttons.forEach((button, i) => button.setAttribute('aria-current', String(i === at)));
  };
  let frame = 0;
  row.addEventListener('scroll', () => {
    if (!frame) frame = requestAnimationFrame(() => ((frame = 0), mark()));
  }, { passive: true });
  addEventListener('resize', mark, { passive: true });
  mark();
}

function startCard(card: HTMLElement, still: boolean): void {
  const phone = card.querySelector<HTMLElement>('.gcard-phone')!;
  const picture = phone.querySelector('img')!;
  const clip = phone.querySelector('video')!;
  const bars = [...card.querySelectorAll<HTMLElement>('.gcard-bars i')];
  const rules = [...card.querySelectorAll<HTMLButtonElement>('.gcard-beats button')];
  const stills = clip.dataset.stills!.split(' ');
  const load = wholeFile(clip, clip.dataset.src!);
  let shown = -1;

  /** The card at one moment: its rule lit, the bars before it full, its own filling from `into` seconds in. */
  function show(at: number, into: number, running: boolean): void {
    shown = at;
    rules.forEach((rule, i) => rule.setAttribute('aria-pressed', String(i === at)));
    bars.forEach((bar, i) => {
      bar.removeAttribute('data-state');
      if (i < at || (i === at && !running)) bar.dataset.state = 'done';
      else if (i === at) {
        // From empty again, even when this bar was filling a moment ago (a rule pressed twice).
        void bar.offsetWidth;
        bar.style.setProperty('--into', `${-into}s`);
        bar.dataset.state = 'run';
      }
    });
  }

  if (still) {
    rules.forEach((rule, i) =>
      rule.addEventListener('click', () => {
        picture.src = stills[i];
        show(i, 0, false);
      }),
    );
    return;
  }

  let seen = false;
  let timer = 0;

  /** The rule and the bars where the clip is, and again when its moment ends: the clip leads, whatever set it there. */
  function follow(): void {
    window.clearTimeout(timer);
    if (clip.paused) return;
    const now = clip.currentTime;
    const at = Math.min(BEATS - 1, Math.floor((now + 0.04) / BEAT));
    const into = Math.max(0, now - at * BEAT);
    if (at !== shown || bars[at].dataset.state !== 'run') show(at, into, true);
    timer = window.setTimeout(follow, Math.max(60, (BEAT - into) * 1000));
  }

  /** Off air in the home page's scroll story (game-story.ts marks it): its phone is under the one on air. */
  const off = () => card.hasAttribute('data-off');
  function play(): Promise<void> {
    return load()
      .then(() => (seen && !off() && !document.hidden ? clip.play() : undefined))
      .catch(() => {});
  }
  function settle(): void {
    if (seen && !off() && !document.hidden) void play();
    else clip.pause();
  }

  clip.addEventListener('playing', () => {
    phone.dataset.live = '';
    card.classList.add('is-playing');
    follow();
  });
  clip.addEventListener('pause', () => {
    window.clearTimeout(timer);
    card.classList.remove('is-playing');
  });
  // A seek, and the loop's own way back to the start.
  clip.addEventListener('seeked', () => {
    shown = -1;
    follow();
  });
  rules.forEach((rule, i) =>
    rule.addEventListener('click', () => {
      show(i, 0, !clip.paused);
      // Asked for at once and placed when it is there: the file may still be on its way.
      void load().then(() => {
        clip.currentTime = i * BEAT + 0.02;
        return play();
      });
    }),
  );

  // Under the window's edge a little still counts: the phone is tall, and its card taller.
  new IntersectionObserver(
    ([entry]) => {
      seen = entry.intersectionRatio >= 0.3;
      settle();
    },
    { threshold: [0, 0.3] },
  ).observe(phone);
  document.addEventListener('visibilitychange', settle);
  new MutationObserver(settle).observe(card, { attributeFilter: ['data-off'] });
  show(0, 0, false);
  bars.forEach((bar) => bar.removeAttribute('data-state'));
}
