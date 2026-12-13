import { flagPicture, loadFlags } from '../battle/flags.ts';
import { drawKit } from '../football/kits.ts';
import { loadSidePictures, sidePicture } from '../football/pictures.ts';
import { side } from '../football/teams.ts';
import { FORMS, mergeSet, type Form } from './sets.ts';

// Mega Merge's pictures for the canvas: each form of a set drawn once into a square canvas, as the
// flags are (src/battle/flags.ts): a canvas drawn onto another is copied, an image decoded again,
// and a jar holds sixty forms a frame. A run waits for its set's before its first frame (the
// studio's loadForms), so a recording never opens on a blank form.
//
// An emoji is drawn whole in the middle of its canvas, with room round it (PAD) for what a two-emoji
// form wears past its edge: a crown over a poop, a cactus beside an elephant. A flag or a club is a
// disc, filling its canvas: the renderer clips it to the form's circle and rings it.

/** The emoji's square in its canvas, px: the WebPs are 384, and the final form is drawn 425 across. */
const SIZE = 384;
/** The canvas is this much wider than the emoji, for a second emoji past its edge. */
const PAD = 1.6;

export interface FormPicture {
  canvas: HTMLCanvasElement;
  /** How much bigger than the form's own square the canvas is: draw it this many times the form's size. */
  scale: number;
  /** A flag or a club: clip it to the form's circle and ring it. An emoji stands on its own. */
  disc: boolean;
}

const images = new Map<string, Promise<HTMLImageElement | null>>();
const loaded = new Map<string, HTMLImageElement>();
const built = new Map<string, { picture: FormPicture; real: boolean }>();

/** An emoji's file: Google's Noto 3D, 384 px WebP (public/emoji/LICENSE.txt). */
export function emojiSrc(code: string): string {
  return `/emoji/${code}.webp`;
}

/** Loads every picture `set` needs: its emoji, its flags, a superadmin's real crests. Resolves when all have, or failed. */
export function loadForms(id: string): Promise<void> {
  const forms = mergeSet(id).forms;
  const codes = new Set<string>();
  const flags: string[] = [];
  const clubs: string[] = [];
  for (const f of forms) {
    const p = f.picture;
    if (p.kind === 'emoji') {
      codes.add(p.code);
      if (p.extra) codes.add(p.extra.code);
    } else if (p.kind === 'flag') flags.push(p.code);
    else clubs.push(p.id);
  }
  return Promise.all([...[...codes].map(image), loadFlags(flags), loadSidePictures(clubs)]).then(() => undefined);
}

function image(code: string): Promise<HTMLImageElement | null> {
  let promise = images.get(code);
  if (!promise) {
    promise = new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        loaded.set(code, img);
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = emojiSrc(code);
    });
    images.set(code, promise);
  }
  return promise;
}

/**
 * The form's picture, drawn once its parts have loaded; undefined before that. A club's is drawn
 * again once its real crest arrives (a superadmin's list loads after the studio opens).
 */
export function formPicture(setId: string, form: number): FormPicture | undefined {
  const f = mergeSet(setId).forms[Math.max(0, Math.min(FORMS - 1, form))];
  const key = `${setId}:${form}`;
  const real = f.picture.kind === 'club' && sidePicture(f.picture.id) !== undefined;
  const have = built.get(key);
  if (have && have.real === real) return have.picture;
  const picture = draw(f);
  if (picture) built.set(key, { picture, real });
  return picture;
}

function draw(f: Form): FormPicture | undefined {
  const p = f.picture;
  if (p.kind === 'flag') {
    const flag = flagPicture(p.code);
    return flag ? { canvas: flag, scale: 1, disc: true } : undefined;
  }
  if (p.kind === 'club') {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    // The kit with its club's letters, or a superadmin's crest in its place (drawKit does both): a kit's colours alone do not say which club.
    drawKit(canvas.getContext('2d')!, side(p.id), SIZE / 2, SIZE / 2, SIZE / 2, true);
    return { canvas, scale: 1, disc: true };
  }
  const main = loaded.get(p.code);
  const extra = p.extra ? loaded.get(p.extra.code) : undefined;
  if (!main || (p.extra && !extra)) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.round(SIZE * PAD);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const mid = canvas.width / 2;
  ctx.drawImage(main, mid - SIZE / 2, mid - SIZE / 2, SIZE, SIZE);
  if (p.extra && extra) {
    const size = SIZE * p.extra.size;
    ctx.drawImage(extra, mid + (p.extra.x * SIZE) / 2 - size / 2, mid + (p.extra.y * SIZE) / 2 - size / 2, size, size);
  }
  return { canvas, scale: PAD, disc: false };
}
