// What the home page gives a phone (docs/website.md §4): visitors come from a video on one, and the
// videos are recorded on a computer. "Send it to my computer" hands the site's address to the
// phone's own share sheet (a message to oneself, a note, an AirDrop), or copies it where there is
// none; nothing is sent to us. And the bar along the bottom with the way in and that button, once
// the hero's own are out of view (home.css draws it, and hides it under an open menu or payment dock).

/** The site's address, as the page itself names it: not this tab's, which may carry a # or a campaign's query. */
const address = () => document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? location.origin + '/';

async function send(button: HTMLElement): Promise<void> {
  const url = address();
  if (navigator.share) {
    try {
      await navigator.share({ title: 'BounceReel', url });
      return;
    } catch (err) {
      // Closed without choosing: nothing to say. Anything else (a browser that offers sharing and cannot): copied.
      if ((err as DOMException).name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    say(button, 'Link copied');
  } catch {
    say(button, new URL(url).host);
  }
}

const timers = new WeakMap<HTMLElement, number>();

/** Its answer, in the button's own words for a few seconds, and said once to a screen reader. */
function say(button: HTMLElement, words: string): void {
  const label = button.querySelector('span')!;
  label.dataset.was ??= label.textContent!;
  label.textContent = words;
  status.textContent = words;
  window.clearTimeout(timers.get(button));
  timers.set(
    button,
    window.setTimeout(() => {
      label.textContent = label.dataset.was!;
      status.textContent = '';
    }, 3000),
  );
}

const status = Object.assign(document.createElement('p'), { className: 'visually-hidden' });
status.setAttribute('role', 'status');

export function startPhone(): void {
  document.body.append(status);
  for (const button of document.querySelectorAll<HTMLElement>('[data-send]')) button.addEventListener('click', () => void send(button));

  // The bar: past the hero's buttons, and not where the plans or the end card have their own.
  const bar = document.querySelector<HTMLElement>('#phone-bar')!;
  const actions = document.querySelector<HTMLElement>('.hero-actions')!;
  const computer = document.querySelector<HTMLElement>('.hero-computer')!;
  const own = [document.querySelector('#plans')!, document.querySelector('.close-card')!];
  const inView = new Map<Element, boolean>([[actions, true]]);
  const watch = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) inView.set(target, isIntersecting);
    const heros = inView.get(actions) || inView.get(computer);
    bar.toggleAttribute('data-on', !heros && !own.some((el) => inView.get(el)));
  });
  for (const el of [actions, computer, ...own]) watch.observe(el);
}
