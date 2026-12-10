import { crawlMatchups, spin, textOf } from './reel.ts';

// The end card's die (index.html .close-die, drawn in CSS: home.css): it rolls once as the visitor
// arrives and again on a press, and each roll shows a matchup the games really play, one of the
// crawl's. Under prefers-reduced-motion it turns to its new face at once, and only on a press.

/** How the cube turns to show each face, in degrees round x, then y (home.css sets the faces on it). */
const FACES: [number, number][] = [
  [0, 0],
  [0, -90],
  [-90, 0],
  [90, 0],
  [0, 90],
  [0, 180],
];
const ROLL = 1400;

export function startDie(): void {
  const button = document.querySelector<HTMLButtonElement>('#die-roll');
  if (!button) return;
  const die = button.querySelector<HTMLElement>('.die')!;
  const hop = button.querySelector<HTMLElement>('.die-hop')!;
  const shadow = button.querySelector<HTMLElement>('.die-shadow')!;
  const name = document.querySelector<HTMLElement>('#die-matchup')!;
  const icon = name.parentElement!.querySelector('img')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Each matchup in turn, from somewhere in the list, so no roll shows the one before.
  const games = [...document.querySelectorAll<HTMLElement>('.crawl-list:not([aria-hidden]) li')].map((li) => ({
    text: li.textContent!.trim(),
    icon: li.querySelector('img')!.getAttribute('src')!,
  }));
  let game = Math.floor(Math.random() * games.length);
  let face = 4;
  let [x, y] = FACES[face];
  die.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`;

  function roll(): void {
    const before = textOf(name);
    do game = (game + 1 + Math.floor(Math.random() * (games.length - 1))) % games.length;
    while (games[game].text === before);
    const others = [0, 1, 2, 3, 4, 5].filter((n) => n !== face);
    face = others[Math.floor(Math.random() * others.length)];
    const from = `rotateX(${x}deg) rotateY(${y}deg)`;
    // On from where it stands, two turns and more each way, and to the face.
    const turn = (now: number, to: number, turns: number) => now + turns * 360 + ((((to - now) % 360) + 360) % 360);
    const [toX, toY] = FACES[face];
    x = turn(x, toX, 2);
    y = turn(y, toY, 1);
    const to = `rotateX(${x}deg) rotateY(${y}deg)`;
    die.style.transform = to;
    icon.src = games[game].icon;
    name.textContent = games[game].text;
    if (still) return;
    die.animate([{ transform: from }, { transform: to }], { duration: ROLL, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    const [RISE, FALL] = ['cubic-bezier(0.333, 0.667, 0.667, 1)', 'cubic-bezier(0.333, 0, 0.667, 0.333)'];
    hop.animate(
      [
        { transform: 'none', easing: RISE },
        { transform: 'translateY(calc(var(--die) * -0.42))', offset: 0.28, easing: FALL },
        { transform: 'none', offset: 0.56, easing: RISE },
        { transform: 'translateY(calc(var(--die) * -0.13))', offset: 0.7, easing: FALL },
        { transform: 'none', offset: 0.84, easing: RISE },
        { transform: 'translateY(calc(var(--die) * -0.03))', offset: 0.91, easing: FALL },
        { transform: 'none' },
      ],
      { duration: ROLL },
    );
    shadow.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: 'scale(0.6)', opacity: 0.4, offset: 0.28 },
        { transform: 'none', opacity: 1, offset: 0.56 },
        { transform: 'scale(0.86)', opacity: 0.75, offset: 0.7 },
        { transform: 'none', opacity: 1, offset: 0.84 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: ROLL },
    );
    spin(name, before, crawlMatchups(), { duration: ROLL - 100 });
  }

  button.addEventListener('click', roll);
  if (still) return;
  // Once, as the visitor arrives: in view, and in (ball.ts holds it back until the ball has landed).
  const box = button.closest<HTMLElement>('.close-die')!;
  let seen = false;
  const first = () => {
    if (!seen || box.hasAttribute('data-wait')) return;
    arriving.disconnect();
    window.setTimeout(roll, 250);
  };
  const arriving = new IntersectionObserver(
    ([entry]) => {
      seen = entry.intersectionRatio >= 0.6;
      first();
    },
    { threshold: 0.6 },
  );
  box.addEventListener('entered', first, { once: true });
  arriving.observe(button);
}
