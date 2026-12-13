import { DUR, EASE } from './timing.ts';
import './viewer.css';

// The recordings' viewer (docs/website.md §4, The gallery): a recording pressed in a gallery (the
// home page's, the game pages') grows from its card into a large player over the page, with its
// controls and its sound where the file has one, and shrinks back into its card when it closes (its
// button, Escape, a press outside it). The video element itself moves, so it goes on from where it
// was, from the same file. A real dialog (`<dialog>`, modal): the focus moves in and back to the card,
// the page under it is inert, and it does not scroll while the viewer is open (site.css).
//
// The grow is a FLIP, by the Web Animations API: the video's place in its card is read, it moves into
// the dialog (the top layer, which nothing clips), and it is transformed from the old place to the
// new; closing fits it back onto its card the same way before it goes home. Transform and opacity
// only. Under prefers-reduced-motion it opens and closes in place. Loaded on idle by gallery.ts, so a
// press finds it there.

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

/**
 * The transform that lays a box at `from` over the place `to`, about the box's centre (the transform's
 * own origin): moved centre to centre, and scaled to its size.
 */
function between(from: DOMRect, to: DOMRect): string {
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${to.width / from.width}, ${to.height / from.height})`;
}

/** What the close leaves held (the faded side and shade, the fitted video), let go once it is home. */
let held: Animation[] = [];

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
  const first = o.video.getBoundingClientRect();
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
  shade.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DUR.cut, easing: EASE.out });
  // The title and Close come up as the player arrives, one after the other; hidden until then.
  [side, close].forEach((part, i) =>
    part.animate([{ opacity: 0, translate: '0 16px' }, { opacity: 1, translate: '0 0' }], {
      duration: DUR.enter,
      delay: DUR.cut * 0.55 + i * DUR.stagger,
      easing: EASE.out,
      fill: 'backwards',
    }),
  );
  // From the card's place to its own: the video starts where it was and grows into the player.
  const grow = o.video.animate([{ transform: between(o.video.getBoundingClientRect(), first) }, { transform: 'none' }], {
    duration: DUR.cut,
    easing: EASE.cut,
  });
  grow.finished.then(() => void (busy = false), () => void (busy = false));
}

function shut(): void {
  if (!open || !parts || busy) return;
  const o = open;
  const { dialog, shade, side, close } = parts;
  const home = () => {
    o.home.insertBefore(o.video, o.next);
    o.video.controls = false;
    o.video.muted = true;
    delete o.phone.dataset.away;
    o.phone.style.backgroundImage = '';
    for (const animation of held) animation.cancel();
    held = [];
    dialog.close();
    open = null;
    busy = false;
    o.opener.focus();
  };
  if (still()) return home();
  busy = true;
  const fade = (part: HTMLElement, duration: number) =>
    part.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: EASE.out, fill: 'forwards' });
  // Fitted onto the card from the top layer, so no row or card clips it on its way, then home.
  const fit = o.video.animate([{ transform: 'none' }, { transform: between(o.video.getBoundingClientRect(), o.phone.getBoundingClientRect()) }], {
    duration: DUR.cut,
    easing: EASE.cut,
    fill: 'forwards',
  });
  held = [fade(side, DUR.cut * 0.35), fade(close, DUR.cut * 0.35), fade(shade, DUR.cut), fit];
  fit.finished.then(home, home);
}
