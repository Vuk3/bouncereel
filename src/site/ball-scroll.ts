import { gsap, wake } from './motion.ts';
import { curve, EASE } from './timing.ts';

// The home page's first ball falling on through the page as it scrolls (docs/website.md §3, The
// ball), where the browser has no scroll timeline: home.css drives it with `animation-timeline:
// scroll()` where it can, and ball.ts loads this only where `CSS.supports` says it cannot. The same
// move on the same range, scrubbed by ScrollTrigger: it hops off the headline, falls through
// everything under it and through the checkered line at the hero's foot (which lights as it passes),
// and comes back as the page scrolls up. Transform and opacity; nothing under reduced motion.

export function fallThrough(ball: HTMLElement, hero: HTMLElement): void {
  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    // ScrollTrigger sleeps while the page stands still (motion.ts): awake, so the trigger below works.
    wake();
    // The finish line as an element of its own, so its light is an opacity GSAP can turn (home.css).
    const line = Object.assign(document.createElement('i'), { className: 'hero-finish' });
    line.setAttribute('aria-hidden', 'true');
    hero.append(line);
    hero.dataset.finish = '';
    // How far (ball.ts keeps --through and --grow measured, as for the CSS keyframes).
    const through = () => parseFloat(ball.style.getPropertyValue('--through')) || 0;
    const grow = () => parseFloat(ball.style.getPropertyValue('--grow')) || 1;
    // home.css's fall-through and line-lights, keyframe for keyframe, over 8 px to 78 % of the window.
    gsap
      .timeline({ scrollTrigger: { start: 8, end: () => innerHeight * 0.78, scrub: true, invalidateOnRefresh: true } })
      .fromTo(ball, { y: 0, scale: 1 }, { y: -16, scale: 1.5, duration: 0.07, ease: curve(EASE.rise) }, 0)
      .to(ball, { y: () => through(), scale: () => grow(), duration: 0.87, ease: curve(EASE.fall) }, 0.07)
      .to(ball, { y: () => through() + 40, opacity: 0, duration: 0.06, ease: 'none' }, 0.94)
      .fromTo(line, { opacity: 0.16 }, { opacity: 0.7, duration: 0.16, ease: 'none' }, 0.7)
      .to(line, { opacity: 0.16, duration: 0.14, ease: 'none' }, 0.86);
    return () => {
      line.remove();
      delete hero.dataset.finish;
    };
  });
}
