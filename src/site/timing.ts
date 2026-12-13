// The public pages' easings and durations in a script: read from src/ui/tokens.css, where CSS takes
// them too, so a move made by CSS or the Web Animations API lands the same way and there is one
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
