import { gsap } from 'gsap';
import { Flip } from 'gsap/Flip';
import { curve, DUR, EASE } from './timing.ts';
import './viewer.css';

// The recordings' viewer (docs/website.md §4, The gallery): a recording pressed in a gallery (the
// home page's, the game pages') grows from its card into a large player over the page, with its
// controls and its sound where the file has one, and shrinks back into its card when it closes (its
// button, Escape, a press outside it). The video element itself moves, so it goes on from where it
// was, from the same file. A real dialog (`<dialog>`, modal): the focus moves in and back to the card,
// the page under it is inert, and it does not scroll while the viewer is open (site.css).
//
// GSAP's Flip makes the grow: the video's place in its card is read, it moves into the dialog (the
// top layer, which nothing clips), and it is transformed from the old place to the new; closing fits
// it back onto its card the same way before it goes home. Transform and opacity only. Under
// prefers-reduced-motion it opens and closes in place. Loaded on idle by gallery.ts, so a press finds
// it there.

gsap.registerPlugin(Flip);

export interface Opening {
  /** The card's screen, where the video lives and goes back to. */
  phone: HTMLElement;
  video: HTMLVideoElement;
  /** What opened it, which the focus goes back to. */
  opener: HTMLElement;
  /** The card's caption (its title, its game and length), shown beside the player. */
  caption: HTMLElement | null;
  title: string;
  /** The gallery's own play: the button and the screen say it plays. */
  play: () => void;
}

let parts: { dialog: HTMLDialogElement; shade: HTMLElement; frame: HTMLElement; side: HTMLElement; close: HTMLButtonElement } | null = null;
let open: (Opening & { home: Node; next: Node | null }) | null = null;
let busy = false;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function make(): NonNullable<typeof parts> {
  const dialog = Object.assign(document.createElement('dialog'), { className: 'viewer' });
  const shade = Object.assign(document.createElement('div'), { className: 'viewer-shade' });
  const frame = Object.assign(document.createElement('div'), { className: 'viewer-frame' });
  const side = Object.assign(document.createElement('div'), { className: 'viewer-side' });
  const close = Object.assign(document.createElement('button'), { className: 'viewer-close', type: 'button' });
  close.setAttribute('aria-label', 'Close');
  close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>';
  dialog.append(shade, frame, side, close);
  close.addEventListener('click', shut);
  // A press outside the player: on the shade, or on the dialog's own ground round it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target === shade) shut();
  });
  // Escape: closed the same way, shrinking home, not at once by the browser.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    shut();
  });
  document.body.append(dialog);
  return { dialog, shade, frame, side, close };
}

export function openViewer(o: Opening): void {
  if (open || busy) return;
  parts ??= make();
  const { dialog, shade, frame, side, close } = parts;
  const from = Flip.getState(o.video);
  open = { ...o, home: o.video.parentNode!, next: o.video.nextSibling };
  side.replaceChildren(...(o.caption ? [o.caption.cloneNode(true)] : []));
  dialog.setAttribute('aria-label', o.title);
  // The card keeps a picture while its video is away: its still (home page), or the video's poster.
  if (!o.phone.querySelector('img') && o.video.poster) o.phone.style.backgroundImage = `url("${o.video.poster}")`;
  o.phone.dataset.away = '';
  dialog.showModal();
  frame.append(o.video);
  o.video.controls = true;
  o.video.muted = false;
  o.play();
  close.focus();
  if (still()) return;
  busy = true;
  const seconds = DUR.cut / 1000;
  gsap.fromTo(shade, { opacity: 0 }, { opacity: 1, duration: seconds, ease: curve(EASE.out) });
  gsap.fromTo(
    [side, close],
    { opacity: 0, y: 16 },
    { opacity: 1, y: 0, duration: DUR.enter / 1000, delay: seconds * 0.55, stagger: DUR.stagger / 1000, ease: curve(EASE.out), clearProps: 'transform,opacity' },
  );
  Flip.from(from, { duration: seconds, ease: curve(EASE.cut), scale: true, onComplete: () => void (busy = false) });
}

function shut(): void {
  if (!open || !parts || busy) return;
  const o = open;
  const { dialog, shade, side, close } = parts;
  const home = () => {
    o.home.insertBefore(o.video, o.next);
    gsap.set(o.video, { clearProps: 'transform' });
    o.video.controls = false;
    o.video.muted = true;
    delete o.phone.dataset.away;
    o.phone.style.backgroundImage = '';
    gsap.set([shade, side, close], { clearProps: 'opacity,transform' });
    dialog.close();
    open = null;
    busy = false;
    o.opener.focus();
  };
  if (still()) return home();
  busy = true;
  const seconds = DUR.cut / 1000;
  gsap.to([side, close], { opacity: 0, duration: seconds * 0.35, ease: curve(EASE.out) });
  gsap.to(shade, { opacity: 0, duration: seconds, ease: curve(EASE.out) });
  // Fitted onto the card from the top layer, so no row or card clips it on its way, then home.
  Flip.fit(o.video, o.phone, { scale: true, duration: seconds, ease: curve(EASE.cut), onComplete: home });
}
