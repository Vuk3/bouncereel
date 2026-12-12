import type { PlansResponse } from '../../shared/api.ts';
import { api } from '../api.ts';
import { startBalls } from './ball.ts';
import './chrome.ts';
import { fillFeaturePlans, fillGamePlans } from './pricing.ts';
import { rollInView } from './roll.ts';

// /games: each game's band says which plans make it, and "In every game" which plans have the
// narrator and the follow button, from the plans the site lists (GET /api/plans), so it follows
// what the admin area sets; until they load, or if they do not, it keeps the words written in
// games.html. Each band's screen plays its game, the studio's own engine as
// on the home page: the race (hero.ts, the built-in matchups through the three looks), the Arena
// Clash (arena.ts) and the Goal Rush (pitch.ts, with the kits everyone's videos have). Each runs
// only while it is on screen, loads only after the page has, and
// never under prefers-reduced-motion, where the still frames stay. The headings' balls and the bands
// coming in after them are the home page's (ball.ts), the numbers roll up on their drums (roll.ts).
startBalls();
rollInView('.game-figures');
void api<PlansResponse>('GET', '/api/plans')
  .then((data) => {
    fillGamePlans(data);
    fillFeaturePlans(data);
  })
  .catch(() => undefined);

async function play(): Promise<void> {
  // A canvas never loads a web font by itself: without this the games would draw in the fallback font.
  await Promise.all([600, 700, 800, 900].map((w) => document.fonts.load(`${w} 40px Rubik`)));
  const [race, arena, pitch] = await Promise.all([import('./hero.ts'), import('./arena.ts'), import('./pitch.ts')]);
  const raceCanvas = document.querySelector('#race-phone canvas') as HTMLCanvasElement;
  const arenaCanvas = document.querySelector('#arena-phone canvas') as HTMLCanvasElement;
  const pitchCanvas = document.querySelector('#pitch-phone canvas') as HTMLCanvasElement;
  new race.Hero(raceCanvas, (cfg) => (document.querySelector('#race-note')!.textContent = race.describeRace(cfg)));
  new arena.ArenaDemo(arenaCanvas, (cfg) => (document.querySelector('#arena-note')!.textContent = arena.describeBattle(cfg)));
  new pitch.PitchDemo(pitchCanvas, (cfg) => (document.querySelector('#pitch-note')!.textContent = pitch.describeMatch(cfg)));
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const later = () => ('requestIdleCallback' in window ? requestIdleCallback(() => void play(), { timeout: 2000 }) : setTimeout(() => void play(), 200));
  if (document.readyState === 'complete') later();
  else addEventListener('load', later, { once: true });
}
