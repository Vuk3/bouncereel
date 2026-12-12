import { startBalls } from './ball.ts';
import './chrome.ts';

// /contact: the address copied on a press, for whoever has no mail app to open (the links are plain
// mailto:). Where the browser refuses the clipboard, the address on the page is selected instead,
// ready to copy by hand. The headings' balls and the cards coming in after them are the home page's (ball.ts).

startBalls();

const button = document.querySelector<HTMLButtonElement>('#contact-copy')!;
const label = button.querySelector('span')!;
const address = document.querySelector<HTMLElement>('#contact-address')!;
const said = document.querySelector<HTMLElement>('#contact-said')!;
const asked = label.textContent!;
let timer = 0;

button.addEventListener('click', async () => {
  let words = 'Address copied';
  try {
    await navigator.clipboard.writeText(address.textContent!);
  } catch {
    getSelection()?.selectAllChildren(address);
    words = 'Selected, copy it';
  }
  // On the button for a few seconds, and said once to a screen reader.
  label.textContent = words;
  said.textContent = words;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    label.textContent = asked;
    said.textContent = '';
  }, 3000);
});
