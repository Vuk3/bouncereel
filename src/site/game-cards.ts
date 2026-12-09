// The home page's games (#games in index.html, `.gcard` in site.css): each card's phone plays its
// game in three moments, as a story does, and the rule each moment shows lights up under it, its
// detail open.
//
// One card plays at a time, in turn (the race, the arena, the pitch, and round again), so the page
// has one thing moving, not three: only cards at least half in view take part, so on a phone,
// where they are a row to swipe, the one in view plays, and nothing plays while the section is
// out of sight or the tab is hidden. A pointer on a card, or the keyboard in it, makes it the one
// that plays; a click on a rule shows its moment and plays on from there. Under
// prefers-reduced-motion nothing moves by itself: a click on a rule shows its moment, at once.

/** How long a moment stays: the story bar fills in it (`--beat` in site.css says the same). */
const BEAT = 2800;
const BEATS = 3;

export function startGameCards(): void {
  const cards = [...document.querySelectorAll<HTMLElement>('.gcard')];
  if (!cards.length) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const seen = new Map<HTMLElement, number>();
  let playing: HTMLElement | null = null;
  let beat = 0;
  let held: HTMLElement | null = null;
  let timer = 0;

  /** A card at one moment: its picture, its bars (the ones before it full, its own filling while it plays), its rule lit. */
  function show(card: HTMLElement, at: number, running: boolean): void {
    card.dataset.beat = String(at);
    card.classList.toggle('is-playing', running);
    for (const img of card.querySelectorAll<HTMLImageElement>('.gcard-phone img')) img.toggleAttribute('data-on', Number(img.dataset.beat) === at);
    card.querySelectorAll<HTMLElement>('.gcard-bars i').forEach((bar, i) => {
      bar.removeAttribute('data-state');
      if (i < at || (i === at && !running)) bar.dataset.state = 'done';
      else if (i === at) {
        // From empty again, even when this bar was filling a moment ago (a rule clicked twice).
        void bar.offsetWidth;
        bar.dataset.state = 'run';
      }
    });
    for (const button of card.querySelectorAll<HTMLButtonElement>('.gcard-beats button')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.beat) === at));
    }
  }

  /** A card that is not playing: its first moment, its bars empty. */
  function rest(card: HTMLElement): void {
    show(card, 0, false);
    card.querySelectorAll<HTMLElement>('.gcard-bars i').forEach((bar) => bar.removeAttribute('data-state'));
  }

  const visible = () => cards.filter((card) => (seen.get(card) ?? 0) >= 0.5);

  /** Plays `card` from moment `at`, and schedules what follows: its next moment, or the next card's turn. */
  function play(card: HTMLElement, at: number): void {
    window.clearTimeout(timer);
    if (playing && playing !== card) rest(playing);
    playing = card;
    beat = at;
    show(card, at, true);
    timer = window.setTimeout(next, BEAT);
  }

  function next(): void {
    if (!playing) return;
    if (beat + 1 < BEATS) return play(playing, beat + 1);
    // Its last moment shown: the same card again while it is held, else the next one in view, in order.
    if (held === playing) return play(playing, 0);
    const inView = visible();
    if (!inView.length) return stop();
    const after = inView.find((card) => cards.indexOf(card) > cards.indexOf(playing!)) ?? inView[0];
    play(after, 0);
  }

  function stop(): void {
    window.clearTimeout(timer);
    if (playing) rest(playing);
    playing = null;
  }

  /** In view and on screen: a card plays (the one playing, if it still can be seen); else nothing does. */
  function settle(): void {
    if (still) return;
    const inView = visible();
    if (document.hidden || !inView.length) return stop();
    if (playing && inView.includes(playing)) return;
    play(held && inView.includes(held) ? held : inView[0], 0);
  }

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

  const watching = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) seen.set(entry.target as HTMLElement, entry.intersectionRatio);
      settle();
    },
    { threshold: [0, 0.25, 0.5, 0.75, 1] },
  );
  for (const card of cards) {
    rest(card);
    watching.observe(card);
    if (!still) {
      // A pointer (a mouse, not a passing finger) or the keyboard in a card makes it the one playing.
      card.addEventListener('pointerenter', (event) => {
        if (event.pointerType !== 'mouse') return;
        held = card;
        if (playing !== card) play(card, 0);
      });
      card.addEventListener('pointerleave', () => {
        if (held === card) held = null;
      });
      card.addEventListener('focusin', () => {
        held = card;
        if (playing !== card) play(card, 0);
      });
      card.addEventListener('focusout', (event) => {
        if (held === card && !card.contains(event.relatedTarget as Node | null)) held = null;
      });
    }
    // A rule clicked: its moment, and on from there (still: that moment alone, at once).
    card.querySelectorAll<HTMLButtonElement>('.gcard-beats button').forEach((button) => {
      button.addEventListener('click', () => {
        const at = Number(button.dataset.beat);
        if (still) {
          if (playing && playing !== card) rest(playing);
          playing = card;
          return show(card, at, false);
        }
        held = card;
        play(card, at);
      });
    });
  }
  document.addEventListener('visibilitychange', settle);
}
