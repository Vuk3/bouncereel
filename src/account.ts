import { paddleInForce, type AccountResponse, type AvatarResponse, type PaddleStanding, type PlansResponse, type PriceInterval, type ProfileBody, type PublicPlan } from '../shared/api.ts';
import { describeFeatures } from '../shared/features.ts';
import { api, ApiError } from './api.ts';
import { forgetAccount, loadAccount, logout } from './session.ts';
import { avatar } from './ui/avatar.ts';
import { ask } from './ui/ask.ts';
import { bindAccountChrome, dayLine, paintAccountLinks } from './ui/plan.ts';
import { superadminView } from './ui/preview.ts';
import { bindThemeToggle } from './ui/theme.ts';

// The account page (/account): the profile (names and a picture), the plan, how much of its day
// and its library is used, what it includes, the way to billing (Paddle's portal, or the plans),
// the password, signing out (here or everywhere), deleting the account. The look is
// src/console.css (and the crop dialog's, src/style.css).

const $ = <T extends HTMLElement>(selector: string) => document.querySelector(selector) as T;
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

let toastTimer = 0;
function flash(message: string, kind: 'ok' | 'error' | 'info' = 'info', title = ''): void {
  const toast = $('#toast');
  toast.dataset.kind = kind;
  const body = el('span');
  if (title) body.append(el('strong', '', title));
  body.append(message);
  toast.replaceChildren(body);
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.hidden = true), 6000);
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** How much of a limit is used, as a bar under its label: the day's videos, the library. */
function meter(label: string, used: number, limit: number, note: string | null): HTMLElement {
  const box = el('div', used >= limit ? 'meter full' : 'meter');
  const head = el('div', 'meter-label');
  head.append(el('span', '', label), el('strong', '', `${used} of ${limit}`));
  const bar = el('div', 'meter-bar');
  bar.append(el('i'));
  bar.style.setProperty('--fill', `${limit > 0 ? Math.min(100, (used / limit) * 100) : 100}%`);
  bar.setAttribute('aria-hidden', 'true');
  box.append(head, bar);
  if (note) box.append(el('small', '', note));
  return box;
}

/** The public plans, for the plan's tone and price and what the next one adds; null if they did not load. */
let plans: PublicPlan[] | null = null;
/** The account as last drawn: the billing button reads it, so a redraw never binds it twice. */
let shown: AccountResponse | null = null;

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100);

/**
 * The account's Paddle subscription while it is in force (charging, retrying a failed payment, or
 * set to end): what Manage billing opens. Paddle's own word (Subscription.paddle), so a plan a
 * superadmin changed by hand still shows the subscription Paddle charges. null otherwise.
 */
function paddleOf(a: AccountResponse): PaddleStanding | null {
  const p = a.subscription?.paddle ?? null;
  return paddleInForce(p) ? p : null;
}

function paying(a: AccountResponse): boolean {
  return paddleOf(a) !== null;
}

const onDay = (iso: string) => dateFormat.format(new Date(iso));

/** "Paid through Paddle: $5 a month, next payment on 9 January 2027." and where the rest is. */
function paidLine(p: PaddleStanding): string {
  const facts = [p.price && p.interval ? `${money(p.price.amount, p.price.currency)} a ${p.interval}` : null, p.nextBilledAt ? `next payment on ${onDay(p.nextBilledAt)}` : null].filter(Boolean);
  return `Paid through Paddle${facts.length ? `: ${facts.join(', ')}` : ''}. The card, the bills and cancelling are in Manage billing.`;
}

/** While the page waits for Paddle's word (followPayment): no second purchase, switch or keep meanwhile. */
let waiting = false;

/** The plan's price in a line: "$5 a month or $48 a year", "$9 a month"; null for a free plan or none. */
function priceLine(plan: PublicPlan | undefined): string | null {
  const p = plan?.price;
  if (!p || p.amount === 0) return null;
  const per = p.interval === 'year' ? 'a year' : p.interval === 'month' ? 'a month' : 'once';
  const yearly = p.yearly !== null && p.interval === 'month' ? ` or ${money(p.yearly, p.currency)} a year` : '';
  return `${money(p.amount, p.currency)} ${per}${yearly}`;
}

/**
 * The plan section: its name large on its card tone's colour (as on the pricing page; the
 * superadmin's on the night), a word on its standing, the day's videos and the library as bars,
 * what it includes, and what the next plan up adds, with the way to it.
 */
function renderPlan(a: AccountResponse): void {
  shown = a;
  const card = $('#plan-card');
  const box = $('#plan');
  const superadmin = superadminView(a);
  const sub = a.subscription;
  const plan = plans?.find((p) => p.id === a.plan.id);
  const tone = superadmin ? 'dark' : (a.preview?.tone ?? plan?.tone ?? 'plain');
  card.className = `plan-hero tone-${tone}`;

  $('#plan-name').textContent = superadmin ? 'Everything' : a.plan.name;
  const state = $('#plan-state');
  const ended = sub && sub.planId !== a.plan.id;
  // Paddle's word first (set to end or pause, a failed payment), then what the plan side says.
  const paddle = superadmin || a.preview ? null : paddleOf(a);
  const word = superadmin
    ? 'Superadmin'
    : a.preview
      ? 'Preview'
      : paddle?.change
        ? `${paddle.change.action === 'pause' ? 'Pauses' : 'Ends'} ${onDay(paddle.change.at)}`
        : paddle?.status === 'past_due'
          ? 'Payment due'
          : sub?.endsAt && !ended
            ? `Ends ${onDay(sub.endsAt)}`
            : paddle
              ? 'Active'
              : plan?.isDefault
                ? 'Free'
                : sub && !ended
                  ? 'Active'
                  : '';
  state.textContent = word;
  state.hidden = !word;

  let line: string;
  if (superadmin) line = 'A superadmin account has every feature, whatever its plan.';
  else if (a.preview) line = `A preview of ${a.plan.name}: what an account on it gets, with your own videos and today’s. Your account keeps every feature.`;
  else if (paddle?.status === 'past_due') line = `Your last payment did not go through. Paddle tries again over the next days: update your card in Manage billing to keep ${a.plan.name}.`;
  else if (paddle?.change?.action === 'pause') line = `It pauses on ${onDay(paddle.change.at)}, and ${a.plan.name} stops until it is resumed. Keep my plan, and it renews as before.`;
  else if (paddle?.change) line = `Canceled: it runs until ${onDay(paddle.change.at)}, then your account moves to the free plan. Keep my plan, and it renews as before.`;
  else if (ended) line = `Your ${sub.planName} plan has ended; you are on ${a.plan.name}.`;
  else if (paddle && !sub?.endsAt) line = paidLine(paddle);
  else if (sub?.endsAt) line = `${sub.status === 'canceled' ? 'Canceled: it runs' : 'It runs'} until ${onDay(sub.endsAt)}, then your account moves to the free plan.`;
  else line = plan?.description ?? '';
  $('#plan-line').textContent = line;

  // Credit at Paddle (left by a smaller plan), as the webhook last wrote it: what comes off the next payment.
  const credit = $('#plan-credit');
  const left = !superadmin && !a.preview && sub?.paddle ? sub.credit : null;
  credit.hidden = !left;
  if (left) {
    const next = el('strong', '', money(left.amount, left.currency));
    // A subscription set to end, or over, has no next payment: the credit waits at Paddle for a new one.
    credit.replaceChildren(next, !paddle || paddle.change ? ' of credit with Paddle: it comes off your first payment if you subscribe again.' : ' of credit with Paddle: it comes off your next payment.');
  }

  // The limits the plan has, as bars; one without a limit is a line under them.
  const parts: HTMLElement[] = [];
  const meters = el('div', 'meters');
  const { day, library } = a;
  if (day.limit !== null) meters.append(meter('Videos today', Math.min(day.used, day.limit), day.limit, day.used >= day.limit ? `${dayLine(day)}.` : null));
  if (library.limit !== null) {
    meters.append(meter('Videos in your library', library.count, library.limit, library.count >= library.limit ? 'Full: delete one on the Videos page to keep the next recording.' : null));
  }
  if (meters.childElementCount) parts.push(meters);

  const features = el('ul', 'ticks');
  features.setAttribute('aria-label', 'What your plan includes');
  const described = describeFeatures(a.features);
  for (const f of described.filter((f) => f.included)) features.append(el('li', '', f.text));
  if (library.limit === null) features.append(el('li', 'count', `${library.count} video${library.count === 1 ? '' : 's'} in your library now`));
  parts.push(features);

  // The next plan up, by the pricing page's order: what it adds, as the same lines.
  const next = !superadmin && !a.preview && plans ? plans[plans.findIndex((p) => p.id === a.plan.id) + 1] : undefined;
  if (next && plans!.some((p) => p.id === a.plan.id)) {
    const theirs = describeFeatures(next.features);
    const gains = theirs.filter((f, i) => f.included && (!described[i]?.included || described[i].text !== f.text));
    if (gains.length) {
      const up = el('div', 'plan-next');
      const head = el('p', 'plan-next-head');
      head.append(el('strong', '', `${next.name} adds`));
      const cost = priceLine(next);
      if (cost) head.append(el('span', '', cost));
      const list = el('ul', 'plan-next-list');
      for (const g of gains.slice(0, 5)) list.append(el('li', '', g.text));
      const go = el('a', 'card-link', `See ${next.name}`);
      go.href = '/pricing';
      up.append(head, list, go);
      parts.push(up);
    }
  }
  box.replaceChildren(...parts);
  card.removeAttribute('aria-busy');

  // Billing: until Paddle is connected (billing false), the button waits. With a Paddle subscription
  // in force it opens Paddle's page for it (cancel, the card, the bills); otherwise the plans. Keep
  // my plan takes back a cancellation set for the period's end; Billing history is Paddle's page for
  // an account whose subscription is over, for its receipts.
  const billing = $<HTMLButtonElement>('#billing');
  const own = !superadmin && !a.preview && a.billing;
  billing.hidden = superadmin;
  billing.disabled = !a.billing || Boolean(a.preview) || waiting;
  billing.textContent = !a.billing ? 'Upgrades open soon' : paddle ? 'Manage billing' : next ? `Upgrade to ${next.name}` : 'See the plans';
  $('#keep').hidden = !own || !paddle?.change || waiting;
  $('#history').hidden = !own || Boolean(paddle) || !sub?.paddle || waiting;
}

/** Paddle's portal for the account's customer (POST /api/billing/portal), from either button that opens it. */
async function openPortal(button: HTMLButtonElement): Promise<void> {
  button.disabled = true;
  try {
    const { url } = await api<{ url: string }>('POST', '/api/billing/portal', {});
    location.assign(url);
  } catch (err) {
    button.disabled = false;
    flash(errorText(err), 'error');
  }
}

/** The plan's buttons, bound once: what they do follows the account last drawn. */
function bindBilling(): void {
  const billing = $<HTMLButtonElement>('#billing');
  billing.addEventListener('click', () => {
    if (!shown) return;
    if (!paying(shown)) return location.assign('/pricing');
    void openPortal(billing);
  });
  const history = $<HTMLButtonElement>('#history');
  history.addEventListener('click', () => void openPortal(history));
  const keep = $<HTMLButtonElement>('#keep');
  keep.addEventListener('click', async () => {
    if (!shown) return;
    keep.disabled = true;
    try {
      await api('POST', '/api/billing/keep', {});
      keep.disabled = false;
      void followPayment(shown, { kind: 'kept' });
    } catch (err) {
      keep.disabled = false;
      flash(errorText(err), 'error');
    }
  });
}

/** What the page waits for Paddle to say: a payment's plan, a switch to a plan (and period), a cancellation taken back. */
type Awaiting = { kind: 'paid' } | { kind: 'switched'; planId: number; period: PriceInterval | null } | { kind: 'kept' };

/**
 * Back from Paddle's checkout (`?paid=1`, successUrl in src/site/checkout.ts), from switching
 * plans (`?switched=<plan id>&period=<month|year>`, src/site/pricing.ts openSwitch), or from Keep my
 * plan (`?kept=1`, or its button here): the plan moves when Paddle's event reaches the Worker, often
 * before this page loads, sometimes seconds after. The banner says so and asks the server every two
 * seconds, for up to ninety, then welcomes the plan; if Paddle is slower than that, it says so.
 * Meanwhile the plan's buttons wait, so a second purchase cannot start before the first has landed.
 */
async function followPayment(first: AccountResponse, target: Awaiting): Promise<void> {
  const banner = $('#plan-banner');
  const say = (state: 'waiting' | 'done' | 'slow', text: string) => {
    banner.dataset.state = state;
    banner.textContent = text;
    banner.hidden = false;
  };
  const arrived = (a: AccountResponse) => {
    const p = paddleOf(a);
    if (!p) return false;
    if (target.kind === 'switched') return a.plan.id === target.planId && (target.period === null || p.interval === target.period);
    if (target.kind === 'kept') return p.change === null;
    return true;
  };
  const welcome = (a: AccountResponse) => {
    waiting = false;
    renderPlan(a);
    const p = paddleOf(a);
    if (target.kind === 'kept') {
      say('done', `${a.plan.name} carries on${p?.nextBilledAt ? `: next payment on ${onDay(p.nextBilledAt)}` : ''}. Thank you for staying.`);
      flash('Nothing else changes: it renews as before.', 'ok', `${a.plan.name} carries on`);
      return;
    }
    const by = target.kind === 'switched' && target.period ? `, ${target.period === 'year' ? 'by the year' : 'by the month'}` : '';
    say('done', `You’re on ${a.plan.name}${by}. Thank you for backing BounceReel.`);
    $('#plan-card').classList.add('arrived');
    flash('Everything it includes is open in the studio now.', 'ok', `${a.plan.name} is on`);
  };
  if (arrived(first)) return welcome(first);
  waiting = true;
  renderPlan(first);
  say('waiting', target.kind === 'paid' ? 'Payment received. Switching your new plan on…' : target.kind === 'kept' ? 'Keeping your plan…' : 'Switching your plan…');
  for (let tries = 0; tries < 45; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    try {
      const a = await api<AccountResponse>('GET', '/api/account');
      if (arrived(a)) return welcome(a);
    } catch {
      // A dropped request: the next try asks again.
    }
  }
  waiting = false;
  renderPlan(shown ?? first);
  say('slow', 'Paddle has the change but has not told us yet. It can take a few minutes: reload this page in a while.');
}

// ── The profile ───────────────────────────────────────────────────────────

/** The size the picture is kept at: the largest circle a page draws is 104 px, so 2× and more. */
const PHOTO_SIZE = 256;
/** The crop's canvas in its own pixels: shown at about half that, sharp on a 2× screen. */
const STAGE = 640;
/** Refused before decoding: a phone's photo is 3 to 12 MB, and decoding a huge one stalls the tab. */
const MAX_FILE_BYTES = 25_000_000;

/** The newsletter's switch: the account's address on the list or off it, saved as it is flipped. */
function renderNews(a: AccountResponse): void {
  const box = $<HTMLInputElement>('#news-switch');
  const note = $('#news-note');
  box.checked = a.news;
  const waiting = () => (box.checked && !a.account.verified ? 'You get it once you confirm your address: the link is in your welcome mail.' : 'Every mail has a link to unsubscribe, too.');
  note.textContent = waiting();
  box.onchange = async () => {
    box.disabled = true;
    try {
      await api('PUT', '/api/account/news', { on: box.checked });
      note.textContent = waiting();
      flash(box.checked ? 'You are on the list.' : 'You are off the list: no more news by email.', 'ok');
    } catch (err) {
      box.checked = !box.checked;
      flash(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      box.disabled = false;
    }
  };
}

function renderProfile(a: AccountResponse): void {
  const picture = avatar(a.account, 'xl');
  picture.id = 'profile-avatar';
  $('#profile-avatar').replaceWith(picture);
  $('#photo-remove').hidden = !a.account.avatarUrl;
  // How the account was made, and Google as a way in once it is tied to it.
  const google = $('#profile-google');
  google.hidden = !a.account.google && a.account.signupVia !== 'google';
  google.textContent =
    a.account.signupVia === 'google'
      ? a.account.hasPassword
        ? 'You signed up with Google. You can sign in with Google or with your password.'
        : 'You signed up with Google, and sign in with it.'
      : 'You signed up with your email address. You can also sign in with Google.';
}

/** WebP where the browser can write it (the smallest), else JPEG: Safari answers PNG for a type it cannot write. */
async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  const webp = await blob('image/webp', 0.86);
  if (webp?.type === 'image/webp') return webp;
  const jpeg = await blob('image/jpeg', 0.9);
  if (!jpeg) throw new Error('The picture could not be made');
  return jpeg;
}

/**
 * The photo in the crop dialog: it covers the square at zoom 1 and never less, is dragged with a
 * pointer (a mouse or a finger) and zoomed with the slider or the wheel about the circle's
 * centre. Saving draws the same view at PHOTO_SIZE. Answers the picture, or null when cancelled.
 */
function cropPhoto(image: ImageBitmap): Promise<Blob | null> {
  const dialog = $<HTMLDialogElement>('#crop');
  const stage = $('#crop-stage');
  const canvas = $<HTMLCanvasElement>('#crop-canvas');
  const zoomInput = $<HTMLInputElement>('#crop-zoom');
  const ctx = canvas.getContext('2d')!;
  const cover = Math.max(STAGE / image.width, STAGE / image.height);
  let zoom = 1;
  let cx = STAGE / 2;
  let cy = STAGE / 2;
  const size = () => ({ w: image.width * cover * zoom, h: image.height * cover * zoom });
  // The photo's edges never come inside the square, whatever the drag or the zoom.
  const clamp = () => {
    const { w, h } = size();
    cx = Math.min(w / 2, Math.max(STAGE - w / 2, cx));
    cy = Math.min(h / 2, Math.max(STAGE - h / 2, cy));
  };
  const paint = (target: CanvasRenderingContext2D, scale: number) => {
    const { w, h } = size();
    target.drawImage(image, (cx - w / 2) * scale, (cy - h / 2) * scale, w * scale, h * scale);
  };
  const draw = () => {
    ctx.clearRect(0, 0, STAGE, STAGE);
    paint(ctx, 1);
    // Outside the circle dimmed: what the pages show reads at once (the corners are kept, never shown).
    const r = STAGE / 2 - 4;
    ctx.save();
    ctx.fillStyle = 'rgb(10 12 20 / 0.55)';
    ctx.beginPath();
    ctx.rect(0, 0, STAGE, STAGE);
    ctx.arc(STAGE / 2, STAGE / 2, r, 0, Math.PI * 2);
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgb(255 255 255 / 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(STAGE / 2, STAGE / 2, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };
  const zoomTo = (next: number) => {
    const z = Math.min(4, Math.max(1, next));
    cx = STAGE / 2 + ((cx - STAGE / 2) * z) / zoom;
    cy = STAGE / 2 + ((cy - STAGE / 2) * z) / zoom;
    zoom = z;
    zoomInput.value = String(z);
    clamp();
    draw();
  };

  const listening = new AbortController();
  const signal = listening.signal;
  let drag: { x: number; y: number; id: number } | null = null;
  const toStage = (px: number) => (px * STAGE) / stage.getBoundingClientRect().width;
  stage.addEventListener(
    'pointerdown',
    (e) => {
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      stage.setPointerCapture(e.pointerId);
      stage.classList.add('dragging');
    },
    { signal },
  );
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      cx += toStage(e.clientX - drag.x);
      cy += toStage(e.clientY - drag.y);
      drag.x = e.clientX;
      drag.y = e.clientY;
      clamp();
      draw();
    },
    { signal },
  );
  const release = () => {
    drag = null;
    stage.classList.remove('dragging');
  };
  stage.addEventListener('pointerup', release, { signal });
  stage.addEventListener('pointercancel', release, { signal });
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoomTo(zoom * Math.exp(-e.deltaY / 500));
    },
    { signal, passive: false },
  );
  zoomInput.addEventListener('input', () => zoomTo(Number(zoomInput.value)), { signal });

  zoomInput.value = '1';
  draw();
  dialog.showModal();
  return new Promise((resolve) => {
    const finish = (picture: Blob | null) => {
      listening.abort();
      dialog.close();
      image.close();
      resolve(picture);
    };
    $('#crop-cancel').addEventListener('click', () => finish(null), { signal });
    // Escape closes the dialog: the same as Cancel.
    dialog.addEventListener('cancel', (e) => (e.preventDefault(), finish(null)), { signal });
    $('#crop-save').addEventListener(
      'click',
      async () => {
        const out = Object.assign(document.createElement('canvas'), { width: PHOTO_SIZE, height: PHOTO_SIZE });
        const o = out.getContext('2d')!;
        o.imageSmoothingQuality = 'high';
        // White under a transparent PNG: a JPEG has no transparency and would turn it black.
        o.fillStyle = '#ffffff';
        o.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
        paint(o, PHOTO_SIZE / STAGE);
        try {
          finish(await encode(out));
        } catch (err) {
          flash(errorText(err), 'error');
        }
      },
      { signal },
    );
  });
}

function bindProfile(a: AccountResponse): void {
  renderProfile(a);
  renderNews(a);
  const form = $<HTMLFormElement>('#profile-form');
  ($<HTMLInputElement>('#profile-form [name="firstName"]')).value = a.account.firstName ?? '';
  ($<HTMLInputElement>('#profile-form [name="lastName"]')).value = a.account.lastName ?? '';
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const body: ProfileBody = { firstName: String(data.get('firstName') ?? ''), lastName: String(data.get('lastName') ?? '') };
    try {
      const saved = await api<Required<ProfileBody>>('PUT', '/api/account/profile', body);
      a.account.firstName = saved.firstName;
      a.account.lastName = saved.lastName;
      renderProfile(a);
      paintAccountLinks(a);
      flash('Profile saved.', 'ok');
    } catch (err) {
      flash(errorText(err), 'error');
    }
  });

  const file = $<HTMLInputElement>('#photo-file');
  $('#photo-choose').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    if (chosen.size > MAX_FILE_BYTES) return flash('That photo is too large to open here: 25 MB at most.', 'error');
    const image = await createImageBitmap(chosen).catch(() => null);
    if (!image) return flash('That file could not be opened as a picture. Try a JPEG, PNG or WebP.', 'error');
    const picture = await cropPhoto(image);
    if (!picture) return;
    try {
      const { avatarUrl } = await api<AvatarResponse>('PUT', '/api/account/avatar', picture);
      a.account.avatarUrl = avatarUrl;
      renderProfile(a);
      paintAccountLinks(a);
      flash('Photo saved.', 'ok');
    } catch (err) {
      flash(errorText(err), 'error');
    }
  });
  $('#photo-remove').addEventListener('click', async () => {
    if (!(await ask({ title: 'Remove your photo?', text: 'Your initials show in its place.', yes: 'Remove' }))) return;
    try {
      const { avatarUrl } = await api<AvatarResponse>('DELETE', '/api/account/avatar');
      a.account.avatarUrl = avatarUrl;
      renderProfile(a);
      paintAccountLinks(a);
      flash('Photo removed.', 'ok');
    } catch (err) {
      flash(errorText(err), 'error');
    }
  });
}

function bind(a: AccountResponse): void {
  const id = a.account.id;
  $('#who').textContent = a.account.email;
  $<HTMLInputElement>('#username').value = a.account.email;
  bindAccountChrome(a);
  bindProfile(a);
  renderPlan(a);
  bindBilling();
  // Back from a payment, a switch or Keep my plan; or here while a payment made elsewhere goes through.
  if (awaiting) void followPayment(a, awaiting);
  else if (a.subscription?.checkout?.paidAt && !paddleOf(a)) void followPayment(a, { kind: 'paid' });

  // An account made with Google has no password: the mail that sets one, instead of the form.
  if (!a.account.hasPassword) {
    $('#password-form').hidden = true;
    $('#password-none').hidden = false;
    $('#password-mail').addEventListener('click', async () => {
      try {
        await api('POST', '/api/auth/forgot', { email: a.account.email });
        flash(`A link to set a password is on its way to ${a.account.email}. It works for one hour.`, 'ok');
      } catch (err) {
        flash(errorText(err), 'error');
      }
    });
  }

  const passwordForm = $<HTMLFormElement>('#password-form');
  passwordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(passwordForm);
    const password = String(data.get('password') ?? '');
    if (password.length < 8) return flash('The new password needs at least 8 characters.', 'error');
    try {
      await api('POST', '/api/account/password', { current: data.get('current'), password });
      passwordForm.reset();
      flash('Password changed. Every other browser is signed out.', 'ok');
    } catch (err) {
      flash(errorText(err), 'error');
    }
  });

  $('#logout').addEventListener('click', () => void logout(id));
  $('#logout-everywhere').addEventListener('click', async () => {
    if (!(await ask({ title: 'Sign out everywhere?', text: 'Every browser and device you are signed in on is signed out, this one too.', yes: 'Sign out everywhere' }))) return;
    try {
      await api('POST', '/api/account/logout-everywhere');
      forgetAccount(id);
      location.assign('/login');
    } catch (err) {
      flash(errorText(err), 'error');
    }
  });

  const deleteForm = $<HTMLFormElement>('#delete-form');
  // Without a password, the address typed out confirms instead.
  if (!a.account.hasPassword) {
    const input = deleteForm.querySelector('input')!;
    Object.assign(input, { type: 'email', name: 'confirm', autocomplete: 'off', placeholder: a.account.email });
    deleteForm.querySelector('.field > span')!.textContent = 'Your email address, to confirm';
  }
  deleteForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(deleteForm);
    const body = a.account.hasPassword ? { password: String(data.get('password') ?? '') } : { confirm: String(data.get('confirm') ?? '') };
    if (!(body.password ?? body.confirm)) return flash(a.account.hasPassword ? 'Enter your password to confirm.' : 'Type your email address to confirm.', 'error');
    if (!(await ask({ title: 'Delete your account?', text: `${a.account.email} goes, and every video in its library with it. This cannot be undone.`, yes: 'Delete my account', danger: true }))) return;
    try {
      await api('DELETE', '/api/account', body);
      forgetAccount(id);
      location.assign('/');
    } catch (err) {
      flash(err instanceof ApiError && err.code === 'last_superadmin' ? 'The last superadmin cannot delete the account: make another superadmin first (npm run admin).' : errorText(err), 'error');
    }
  });
}

bindThemeToggle($('#theme'));

// Back from Paddle's checkout, from switching plans or from Keep my plan: read once, and taken out of the address so a reload does not ask again.
const returning = new URLSearchParams(location.search);
const switchedTo = Number(returning.get('switched')) || null;
const switchedPeriod = returning.get('period');
const awaiting: Awaiting | null = switchedTo
  ? { kind: 'switched', planId: switchedTo, period: switchedPeriod === 'month' || switchedPeriod === 'year' ? switchedPeriod : null }
  : returning.has('kept')
    ? { kind: 'kept' }
    : returning.has('paid')
      ? { kind: 'paid' }
      : null;
if (awaiting) history.replaceState(null, '', location.pathname);

// The plans load beside the account (public, small): without them the section still draws, plainer.
const plansLoaded = api<PlansResponse>('GET', '/api/plans').then(
  (r) => (plans = r.plans),
  () => null,
);
void Promise.all([loadAccount(), plansLoaded]).then(([a]) => bind(a));
// Support gave more or changed the plan (src/inbox.ts): the plan card follows at once.
document.addEventListener('account-changed', () => void loadAccount().then(renderPlan));
