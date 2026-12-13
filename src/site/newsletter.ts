import './chrome.ts';
import { api } from '../api.ts';

// The newsletter page (newsletter.html): the link from one of its mails. ?unsubscribe=<token> asks
// first, then posts it (a scanner that opens links runs no press); ?confirm=<token> posts at once.
// The address in the URL is replaced by the bare page as soon as it is read, so it does not stay in
// the history.

const params = new URLSearchParams(location.search);
const unsubscribeToken = params.get('unsubscribe');
const confirmToken = params.get('confirm');
const title = document.querySelector<HTMLElement>('#news-title')!;
const text = document.querySelector<HTMLElement>('#news-text')!;
const errorBox = document.querySelector<HTMLElement>('#error')!;
const okBox = document.querySelector<HTMLElement>('#ok')!;
const button = document.querySelector<HTMLButtonElement>('#news-unsubscribe')!;
if (unsubscribeToken || confirmToken) history.replaceState(null, '', location.pathname);

const fail = (err: unknown) => {
  errorBox.textContent = err instanceof Error ? `${err.message.replace(/[.!?]?$/, '.')}` : 'That did not work. Try again in a moment.';
  errorBox.hidden = false;
};

if (unsubscribeToken) {
  title.textContent = 'Unsubscribe from the news?';
  text.textContent = 'You will get no more of BounceReel’s news by email. Mails about your account, if you have one, still come.';
  button.hidden = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await api('POST', '/api/newsletter/unsubscribe', { token: unsubscribeToken });
      title.textContent = 'You are unsubscribed';
      text.textContent = 'No more news by email. Changed your mind? The form at the foot of every page puts you back on the list.';
      button.hidden = true;
    } catch (err) {
      fail(err);
      button.disabled = false;
    }
  });
} else if (confirmToken) {
  title.textContent = 'Confirming…';
  text.textContent = '';
  void api('POST', '/api/newsletter/confirm', { token: confirmToken }).then(
    () => {
      title.textContent = 'You are on the list';
      text.textContent = 'We will email you about new games and features, about once a month. Every mail has a link to unsubscribe.';
      okBox.hidden = true;
    },
    (err: unknown) => {
      title.textContent = 'This link did not work';
      text.textContent = '';
      fail(err);
    },
  );
}
