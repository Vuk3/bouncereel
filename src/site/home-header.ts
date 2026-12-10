// The home page's header (docs/website.md §4): clear over the hero, with white words; the hero's own
// colour under it once the page has scrolled, so what passes beneath does not show through; and the
// page's once the hero has gone by (home.css). The phone's browser bar follows it, colour for colour.
//
// Two observers and no scroll listener: a mark at the page's top says whether it has scrolled, the
// hero whether it has passed.

type Channel = 'race' | 'arena' | 'match';
/** Each game's deep field, as the hero has it (src/ui/tokens.css). */
const FIELDS: Record<Channel, string> = { race: '--race-deep', arena: '--arena-deep', match: '--rush-deep' };

const header = document.querySelector<HTMLElement>('.site-header')!;
const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
/** The page's own colours, as --bg has them in tokens.css: what the bar takes past the hero. */
const PAGE = { light: '#ffffff', dark: '#000000' };
let onAir: Channel = 'race';

/**
 * The browser bar's colour. Both themes' go on the tag (data-light, data-dark), where the theme's
 * button reads them (src/ui/theme.ts): over the hero they are the same one.
 */
function paintBar(): void {
  if (!bar) return;
  const field = getComputedStyle(document.documentElement).getPropertyValue(FIELDS[onAir]).trim();
  const past = header.hasAttribute('data-past');
  bar.dataset.light = past ? PAGE.light : field;
  bar.dataset.dark = past ? PAGE.dark : field;
  bar.content = document.documentElement.dataset.theme === 'dark' ? bar.dataset.dark : bar.dataset.light;
}

/** The hero has cut to another game: the header and the browser bar take its colour. */
export function headerOnAir(channel: Channel): void {
  onAir = channel;
  header.dataset.air = channel;
  paintBar();
}

export function startHeader(): void {
  const hero = document.querySelector<HTMLElement>('.home-hero')!;
  const top = Object.assign(document.createElement('span'), { className: 'hero-top' });
  top.setAttribute('aria-hidden', 'true');
  hero.prepend(top);
  new IntersectionObserver(([entry]) => header.toggleAttribute('data-scrolled', !entry.isIntersecting)).observe(top);
  // Past: the hero's foot is at the header's (64 px, where a link to the band under it stops) or under it.
  new IntersectionObserver(
    ([entry]) => {
      header.toggleAttribute('data-past', !entry.isIntersecting);
      paintBar();
    },
    { rootMargin: '-65px 0px 0px 0px' },
  ).observe(hero);
  paintBar();
}
