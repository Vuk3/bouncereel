import { gsap } from 'gsap';

// GSAP on the public pages (docs/website.md §3): what CSS and the Web Animations API do badly. The
// home page's games story (game-story.ts) takes it from here; the clip viewer imports it with Flip
// in its own file (viewer.ts). Imported only by scripts that run after the first paint, as a dynamic
// import, never by home-start.ts, the studio or src/sim; from the bundle, never a CDN (the pages are
// cross-origin isolated).
//
// No ScrollTrigger: the story reads the scroll itself. ScrollTrigger, while enabled, keeps a
// requestAnimationFrame going every frame and checks the page every 250 ms, and the way out of that
// (disabled while the page stands still, enabled again as it scrolls) left, in 3.15, a media query
// listener and three event listeners behind on every enable, and laid the whole page out at the start
// of every scroll. Nothing of GSAP runs while nothing moves: its ticker is requestAnimationFrame and
// goes to sleep once nothing has moved for a second (autoSleep, frames at 60 fps).

gsap.config({ autoSleep: 60, nullTargetWarn: false });

export { gsap };
