// The public pages' easings and durations in a script: read from src/ui/tokens.css, where CSS takes
// them too, so a move made by CSS, the Web Animations API or GSAP lands the same way and there is one
// place to change them (docs/website.md §3, "Motion"). Each is read the first time it is asked for,
// then kept: read as a module loads, it would make the browser work out the whole page's style in
// the middle of that script's task (a long task on a slow phone).

const read = new Map<string, string>();
const token = (name: string): string => {
  let value = read.get(name);
  if (value === undefined) {
    value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    read.set(name, value);
  }
  return value;
};
const ms = (name: string) => {
  const value = token(name);
  return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000);
};

/** As CSS writes them (`cubic-bezier(…)`), for CSS and the Web Animations API. */
export const EASE = {
  get out() {
    return token('--ease-out');
  },
  get cut() {
    return token('--ease-cut');
  },
  get pop() {
    return token('--ease-pop');
  },
  get fall() {
    return token('--ease-fall');
  },
  get rise() {
    return token('--ease-rise');
  },
};

/** In milliseconds. */
export const DUR = {
  get press() {
    return ms('--dur-press');
  },
  get ui() {
    return ms('--dur-ui');
  },
  get land() {
    return ms('--dur-land');
  },
  get enter() {
    return ms('--dur-enter');
  },
  get stagger() {
    return ms('--stagger');
  },
  get cut() {
    return ms('--dur-cut');
  },
};

/**
 * A CSS `cubic-bezier(x1, y1, x2, y2)` as a function of progress, for GSAP, which takes an ease as a
 * function (its own named eases are not the tokens'). Solved for x by Newton's method, with bisection
 * where the slope is too flat to trust: the same curve the browser draws.
 */
export function curve(css: string): (t: number) => number {
  const [x1, y1, x2, y2] = (css.match(/-?[\d.]+/g) ?? ['0', '0', '1', '1']).map(Number);
  const at = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  const slope = (a: number, b: number, t: number) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  return (x) => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const d = slope(x1, x2, t);
      if (Math.abs(d) < 1e-6) break;
      t -= (at(x1, x2, t) - x) / d;
    }
    if (t < 0 || t > 1 || Math.abs(at(x1, x2, t) - x) > 1e-4) {
      let [lo, hi] = [0, 1];
      t = x;
      for (let i = 0; i < 30; i++) {
        if (at(x1, x2, t) < x) lo = t;
        else hi = t;
        t = (lo + hi) / 2;
      }
    }
    return at(y1, y2, t);
  };
}
