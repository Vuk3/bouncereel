import { bandGrew, startBalls } from './ball.ts';
import './chrome.ts';
import { renderPlans } from './pricing.ts';

// /pricing: the plans, as on the home page, and the heading's balls and the bands coming in after
// them (ball.ts). The cards and the comparison arrive from the API after the balls have looked at
// the page: those under the window then wait for their band's ball as the rest do.
startBalls();
void renderPlans().then(() => {
  bandGrew('.plans-band');
  bandGrew('#compare');
});
