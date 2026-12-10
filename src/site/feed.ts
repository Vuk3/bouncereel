// "Made for the first second" on the home page (#feed; drawn in home.css): six lines of what keeps
// people watching and one stage that plays a short scene of the line picked. The lines take turns
// while the stage is in view; a press picks one, and the turns go on from there. The stage's Pause,
// a mouse or the keyboard on the lines, and the narrator talking each hold the turn.
//
// Under 1000 px the stage opens inside the line, under its words, and the lines after it step down
// out of its way, by transform alone (the list keeps room for one open line, whichever it is), so a
// turn taken by itself shifts nothing. Under prefers-reduced-motion no turn is taken and no scene
// moves: a press shows the line's scene as it ends up.

/** How long each line keeps the stage, in ms: its scene once or twice through (home.css times them). */
const TURN: Record<string, number> = { question: 5000, narrator: 9500, follow: 5200, loop: 6400, words: 8800, library: 5600 };

/** The questions typed over the first frame in "Your own words": the video's own, then two somebody might write. */
const TYPED = ['Who are you backing?', 'Loser buys pizza?', 'Violet or blue?'];
const TYPE_MS = 55;

export function startFeed(readAlong: (on: boolean) => void): void {
  const feed = document.querySelector<HTMLElement>('.feed')!;
  const list = feed.querySelector<HTMLElement>('.feed-list')!;
  const stage = feed.querySelector<HTMLElement>('.feed-stage')!;
  const pause = feed.querySelector<HTMLButtonElement>('.feed-pause')!;
  const audio = feed.querySelector<HTMLAudioElement>('#voice-audio')!;
  const lines = [...feed.querySelectorAll<HTMLElement>('.feed-line')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const inside = matchMedia('(max-width: 999px)');
  let at = 0;
  let seen = false;
  let held = false;
  let paused = false;
  let timer = 0;
  let typing = 0;

  feed.dataset.live = '';

  /** The stage in its line on a phone: the lines after it a stage's height lower, the stage under its words. */
  function place(): void {
    if (!inside.matches) {
      for (const line of lines) line.style.transform = '';
      stage.style.transform = '';
      list.style.paddingBottom = '';
      return;
    }
    const words = lines.map((line) => line.querySelector<HTMLElement>('p')!.offsetHeight);
    const tall = stage.offsetHeight;
    list.style.paddingBottom = `${Math.max(...words) + tall + 24}px`;
    lines.forEach((line, i) => (line.style.transform = i > at ? `translateY(${words[at] + tall + 24}px)` : ''));
    const line = lines[at];
    stage.style.transform = `translateY(${line.offsetTop + line.offsetHeight + words[at] + 8}px)`;
  }

  const going = () => seen && !paused && !still && !document.hidden;

  /** Line `i` takes the stage. */
  function pick(i: number): void {
    at = i;
    const name = lines[i].dataset.scene!;
    lines.forEach((line, n) => {
      line.toggleAttribute('data-on', n === i);
      line.querySelector('button')!.setAttribute('aria-pressed', String(n === i));
    });
    feed.style.setProperty('--turn', `${TURN[name]}ms`);
    for (const scene of stage.querySelectorAll<HTMLElement>('.scene')) scene.classList.toggle('on', scene.dataset.scene === name);
    if (name !== 'narrator') audio.pause();
    place();
    run();
  }

  /** The scene plays, or rests, as things stand; and the next turn is set. */
  function run(): void {
    window.clearTimeout(timer);
    window.clearInterval(typing);
    const on = going();
    feed.toggleAttribute('data-run', false);
    for (const el of stage.querySelectorAll<HTMLElement>('[data-typed]')) el.textContent = TYPED[0];
    const name = lines[at].dataset.scene!;
    readAlong(on && name === 'narrator');
    if (!on) return;
    // From its start, whatever was playing.
    void feed.offsetWidth;
    feed.toggleAttribute('data-run', true);
    if (name === 'words') type();
    next();
  }

  function next(): void {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      // Held: the line stays, and its scene goes on looping.
      if (held || !audio.paused) return next();
      pick((at + 1) % lines.length);
    }, TURN[lines[at].dataset.scene!]);
  }

  /** The question retyped over the first frame: rubbed out letter by letter, the next one typed, and held to be read. */
  function type(): void {
    const places = stage.querySelectorAll<HTMLElement>('[data-typed]');
    let n = 0;
    let text = TYPED[0];
    let wait = 18;
    let rubbing = true;
    typing = window.setInterval(() => {
      if (wait-- > 0) return;
      wait = 0;
      if (rubbing) {
        text = text.slice(0, -1);
        if (!text) {
          rubbing = false;
          n = (n + 1) % TYPED.length;
        }
      } else {
        text = TYPED[n].slice(0, text.length + 1);
        if (text === TYPED[n]) {
          rubbing = true;
          wait = 22;
        }
      }
      for (const el of places) el.textContent = text || ' ';
    }, TYPE_MS);
  }

  lines.forEach((line, i) => line.querySelector('button')!.addEventListener('click', () => pick(i)));
  list.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') held = true;
  });
  list.addEventListener('pointerleave', () => (held = false));
  list.addEventListener('focusin', (event) => {
    if ((event.target as Element).matches(':focus-visible')) held = true;
  });
  list.addEventListener('focusout', () => (held = false));

  if (!still) {
    pause.hidden = false;
    pause.addEventListener('click', () => {
      paused = !paused;
      pause.setAttribute('aria-pressed', String(paused));
      pause.setAttribute('aria-label', paused ? 'Play the scenes' : 'Pause the scenes');
      run();
    });
    new IntersectionObserver(
      ([entry]) => {
        const now = entry.intersectionRatio >= 0.35;
        if (now === seen) return;
        seen = now;
        if (!seen) audio.pause();
        run();
      },
      { threshold: [0, 0.35] },
    ).observe(stage);
    document.addEventListener('visibilitychange', run);
  }
  // The sound pressed and then stopped: the scene's silent reading starts over with its turn.
  audio.addEventListener('ended', run);
  // The scenes' lettering (Rubik, home.css) is asked for a window's height before the stage is in view.
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      feed.dataset.near = '';
      near.disconnect();
    },
    { rootMargin: '100% 0px' },
  );
  near.observe(stage);
  new ResizeObserver(place).observe(feed);
  inside.addEventListener('change', place);
  pick(0);
}
