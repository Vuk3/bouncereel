import type { AccountResponse } from '../../shared/api.ts';
import { api, ApiError } from '../api.ts';
import { paintPreview } from '../ui/preview.ts';
import { bindThemeToggle } from '../ui/theme.ts';

// What every public page runs: the theme toggle in the header (the same one as the studio's), and
// the tab of a superadmin's plan preview under way (the way into one is on the pages behind the
// sign-in). The signed-in hint, the saved theme and the preview's frame
// are applied before first paint, in the head (src/site/partials/head.html).

const toggle = document.querySelector<HTMLElement>('#theme');
if (toggle) bindThemeToggle(toggle);

// Only a browser previewing a plan asks: the tab needs the plan's name, and the frame the server's word.
if (document.documentElement.dataset.preview !== undefined) {
  api<AccountResponse>('GET', '/api/account').then(
    (account) => paintPreview(account, false),
    (err) => {
      if (err instanceof ApiError && err.status === 401) paintPreview(null);
    },
  );
}
