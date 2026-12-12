import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

// GSAP on the public pages (docs/website.md §3): what CSS and the Web Animations API do badly, a
// section that holds while the scroll plays a sequence and a move scrubbed by the scroll where the
// browser has no scroll timeline. Imported only by the scripts that run after the first paint, as a
// dynamic import, never by home-start.ts, the studio or src/sim; from the bundle, never a CDN (the
// pages are cross-origin isolated). Only the plugin used here is registered; the clip viewer registers
// Flip in its own file (viewer.ts).
//
// Nothing of it runs while nothing moves. GSAP's ticker is requestAnimationFrame, which a hidden tab
// does not run, and it goes to sleep once nothing has moved for a second (autoSleep, frames at 60
// fps). ScrollTrigger, though, keeps a requestAnimationFrame going every frame and checks the page
// every 250 ms for as long as it is enabled; so it is enabled only while the page scrolls or resizes
// (`wake`), and disabled again once the page has stood still for a moment: a scrubbed move is where
// the scroll is by then. A trigger made while it is disabled would never work, so whatever makes one
// wakes it first.

gsap.registerPlugin(ScrollTrigger);
gsap.config({ autoSleep: 60, nullTargetWarn: false });
// ⚠️ No ScrollTrigger.config(): in 3.15 it overwrites the id of ScrollTrigger's own 250 ms interval,
// which then can never be cleared and runs for good. What it would set here, ignoring the resizes of
// a phone's bar sliding in and out, ScrollTrigger already does on a touch screen.

/** Milliseconds the page stands still before ScrollTrigger sleeps: past a scrub's catching up (0.35 s). */
const REST = 900;
let awake = true;
let timer = 0;

function rest(): void {
  timer = 0;
  if (!awake) return;
  awake = false;
  ScrollTrigger.disable(false);
}

/** ScrollTrigger on, for a moment: called by the scroll, a resize, and before a trigger is made. */
export function wake(): void {
  if (!awake) {
    awake = true;
    ScrollTrigger.enable();
  }
  clearTimeout(timer);
  timer = window.setTimeout(rest, REST);
}

addEventListener('scroll', wake, { passive: true });
addEventListener('resize', wake, { passive: true });
wake();

export { gsap, ScrollTrigger };
