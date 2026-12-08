import type { Post, TikTokAccount, TikTokAccountResponse, TikTokCheckResponse, TikTokChoices, TikTokEvery, TikTokPostBody, TikTokStartResponse, VideoResponse, VideoSummary } from '../shared/api.ts';
import { api, ApiError } from './api.ts';
import { ask } from './ui/ask.ts';

// The window a superadmin posts a video to TikTok from (the Videos page's #tiktok; the Worker's side is
// worker/tiktok.ts). TikTok approves a Direct Post integration only with this window as its content
// sharing guidelines describe it, so each part below is one of theirs:
//
//   - the connected account, asked afresh as the window opens: its name and picture, and what it may
//     post now (a creator who cannot post more today is told so, and Post stays off);
//   - a preview of the video, its first frame, and its length against the longest the account may post;
//   - the caption, editable, the video's own TikTok caption from its texts to start from;
//   - who can see it, from the account's own options, with nothing chosen until the creator chooses;
//   - comments, Duet and Stitch, all off until turned on, and greyed where the account has them off;
//   - the disclosure of commercial content, off by default: Your brand, Branded content, the label each
//     gives, and branded content never private;
//   - the declaration over Post: TikTok's Music Usage Confirmation, and its Branded Content Policy with
//     branded content;
//   - nothing goes to TikTok before Post (or Send to drafts) is pressed, and after it, that the post may
//     take a few minutes to show on the profile.
//
// Send to drafts sends the video to the account's TikTok inbox instead, to finish and post in the app.
//
// Schedule for its turn keeps the same choices, made and consented to here, for the video's turn on
// the admin area's Publishing page, where the publisher posts it with them (worker/publisher.ts):
// nothing goes to TikTok until then. A video already scheduled says so at the top, with the way to
// take it back; choosing again and scheduling replaces it.
//
// Every clip like this keeps the choices (all but the caption, which is each video's own) for every
// recording's turn from now on, so none needs its own Schedule. One clip's own Schedule still wins
// for that clip. The Publishing page opens the same window without a video (openTikTokEvery), from
// its TikTok switch: the account, who can see it, the rest, the declaration, and one button, Post
// every clip like this; no preview and no caption, which are each video's own at its turn.

const PRIVACY_LABELS: Record<string, string> = {
  PUBLIC_TO_EVERYONE: 'Everyone',
  MUTUAL_FOLLOW_FRIENDS: 'Friends',
  FOLLOWER_OF_CREATOR: 'Followers',
  SELF_ONLY: 'Only me',
};
const MUSIC_POLICY = 'https://www.tiktok.com/legal/page/global/music-usage-confirmation/en';
const BRANDED_POLICY = 'https://www.tiktok.com/legal/page/global/bc-policy/en';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector(selector) as T;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function link(text: string, href: string): HTMLAnchorElement {
  const a = el('a', '', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function errorText(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).replace(/\.$/, '');
}

const dialog = $<HTMLDialogElement>('#tiktok');
const body = $('#tiktok-body');
const error = $('#tiktok-error');
const legal = $('#tiktok-legal');
const postButton = $<HTMLButtonElement>('#tiktok-post');
const draftButton = $<HTMLButtonElement>('#tiktok-draft');
const scheduleButton = $<HTMLButtonElement>('#tiktok-schedule');
const everyButton = $<HTMLButtonElement>('#tiktok-every');

/** What the page learns when a post goes up: the post, to tick TikTok with, and the note to show. */
export type TikTokDone = (post: Post | null, note: string) => void;

/**
 * The window's state while it is open, replaced each time it opens: one video, or none when it
 * sets every clip's choices (with those in force, if any).
 */
type Session = { video: VideoSummary | null; every: TikTokEvery | null; done: TikTokDone; busy: boolean };
let session: Session | null = null;

$('#tiktok-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (event) => {
  if (event.target === dialog && !session?.busy) dialog.close();
});
// A post under way goes on whether or not the window shows it; closing only hides it.
dialog.addEventListener('cancel', (event) => {
  if (session?.busy) event.preventDefault();
});

/** The foot's buttons: a video's four, or for every clip its one, then the button that goes ahead. */
function setFoot(show: boolean): void {
  const one = !session?.video;
  postButton.hidden = !show || one;
  draftButton.hidden = !show || one;
  scheduleButton.hidden = !show || one;
  everyButton.hidden = !show;
  legal.hidden = !show;
}

/** Opens the window on a video whose file is on the server (the page sends it first when it is not). */
export function openTikTok(video: VideoSummary, done: TikTokDone): Promise<void> {
  return open({ video, every: null, done, busy: false });
}

/** Opens the window for every clip's turn (the Publishing page's TikTok switch), with the choices in force if any. */
export function openTikTokEvery(every: TikTokEvery | null, done: TikTokDone): Promise<void> {
  return open({ video: null, every, done, busy: false });
}

async function open(current: Session): Promise<void> {
  session = current;
  const { video } = current;
  $('#tiktok-title').textContent = video ? 'Post to TikTok' : 'TikTok at every turn';
  $('#tiktok-what').textContent = video ? video.title : 'Each clip goes with its own TikTok caption, at its turn of the plan.';
  everyButton.textContent = video ? 'Every clip like this' : 'Post every clip like this';
  everyButton.className = video ? 'button ghost' : 'button';
  error.textContent = '';
  setFoot(false);
  body.replaceChildren(el('p', 'drawer-note', 'Asking TikTok for your account…'));
  if (!dialog.open) dialog.showModal();
  let account: TikTokAccount | null;
  let caption = '';
  let scheduled: TikTokChoices | null = null;
  try {
    const [answer, detail] = await Promise.all([api<TikTokAccountResponse>('GET', '/api/admin/tiktok'), video ? api<VideoResponse>('GET', `/api/videos/${video.id}`) : null]);
    account = answer.account;
    caption = detail?.video.texts?.tiktok.caption ?? '';
    scheduled = detail?.video.tiktokSchedule ?? null;
  } catch (err) {
    if (session !== current) return;
    body.replaceChildren(el('p', 'drawer-note', `TikTok could not be asked: ${errorText(err)}.`));
    if (err instanceof ApiError && err.code === 'tiktok_grant') body.append(connectBlock('Connect it again to post.'));
    return;
  }
  if (session !== current) return;
  if (!account) {
    body.replaceChildren(connectBlock('Connect your TikTok account to post your videos to it from here.'));
    return;
  }
  renderForm(current, account, caption, scheduled);
}

/** The way to connect: TikTok's own consent page, back to the Videos page after. */
function connectBlock(text: string): HTMLElement {
  const box = el('div', 'tiktok-connect');
  const go = el('a', 'button', 'Connect TikTok');
  go.href = '/api/admin/tiktok/connect';
  box.append(el('p', '', text), go);
  return box;
}

function renderForm(current: Session, account: TikTokAccount, caption: string, scheduled: TikTokChoices | null): void {
  const { creator } = account;
  const { video } = current;

  // Who it goes to: the account's picture and name (user.info.basic), its nickname and @name (creator_info).
  const who = el('div', 'tiktok-account');
  const avatar = el('img');
  avatar.src = account.avatarUrl || creator.avatarUrl;
  avatar.alt = '';
  avatar.width = 44;
  avatar.height = 44;
  const names = el('div', 'tiktok-names');
  names.append(el('strong', '', creator.nickname || account.displayName), el('span', '', `@${creator.username}`));
  const off = el('button', 'text-copy', 'Disconnect');
  off.type = 'button';
  off.addEventListener('click', () => void disconnect());
  who.append(avatar, names, off);

  // The video itself, its first frame, and whether its length is one this account may post. For
  // every clip there is none to show: each is checked at its turn, and one too long fails there.
  const seconds = video ? Math.round(video.seconds) : 0;
  const tooLong = creator.maxSeconds > 0 && seconds > creator.maxSeconds;
  let preview: HTMLElement | null = null;
  if (video) {
    preview = el('div', 'tiktok-preview');
    const frame = el('img');
    frame.src = `/api/admin/videos/${video.id}/clip/cover?v=${encodeURIComponent(video.clip?.uploadedAt ?? '')}`;
    frame.alt = `The first frame of “${video.title}”`;
    frame.width = 108;
    frame.height = 192;
    // A file sent before first frames went up with it has none: the frame stays black, said so.
    frame.addEventListener('error', () => frame.replaceWith(el('span', 'tiktok-noframe', 'No preview')), { once: true });
    const facts = el('div', 'tiktok-preview-facts');
    facts.append(el('strong', '', video.title), el('span', '', `${seconds} s, 1080 × 1920, its first frame as the cover`));
    if (tooLong) facts.append(el('span', 'tiktok-warn', `This account may post videos of up to ${creator.maxSeconds} s.`));
    preview.append(frame, facts);
  }

  // The caption, the video's own to start from, the creator's to change; for every clip, each one's own.
  const captionField = el('label', 'field');
  const captionBox = el('textarea');
  captionBox.rows = 4;
  captionBox.maxLength = 2200;
  captionBox.value = caption;
  const count = el('small', '', `${caption.length} / 2,200`);
  captionBox.addEventListener('input', () => (count.textContent = `${captionBox.value.length} / 2,200`));
  captionField.append(el('span', '', 'Caption'), captionBox, count);

  // Who can see it: the account's options, none chosen.
  const privacyField = el('label', 'field');
  const privacy = el('select');
  const none = el('option', '', 'Choose who can see it');
  none.value = '';
  none.disabled = true;
  none.selected = true;
  privacy.append(none);
  for (const option of creator.privacyOptions) {
    const item = el('option', '', PRIVACY_LABELS[option] ?? option);
    item.value = option;
    privacy.append(item);
  }
  const privacyNote = el('small');
  privacyField.append(el('span', '', video ? 'Who can see this video' : 'Who can see each video'), privacy, privacyNote);

  // Comments, Duet and Stitch: off until turned on, greyed where the account has them off.
  const interactions = el('fieldset', 'tiktok-checks');
  interactions.append(el('legend', '', 'Let viewers'));
  const check = (label: string, disabled: boolean) => {
    const row = el('label', 'tiktok-check');
    const input = el('input');
    input.type = 'checkbox';
    input.disabled = disabled;
    row.append(input, el('span', '', label));
    if (disabled) row.title = 'Turned off in your TikTok settings';
    interactions.append(row);
    return input;
  };
  const comment = check('Comment', creator.commentDisabled);
  const duet = check('Duet', creator.duetDisabled);
  const stitch = check('Stitch', creator.stitchDisabled);

  // The disclosure of commercial content: off, and when on, at least one of the two.
  const disclosure = el('div', 'tiktok-disclosure');
  const toggleRow = el('label', 'switch');
  const toggle = el('input');
  toggle.type = 'checkbox';
  toggle.setAttribute('role', 'switch');
  toggleRow.append(toggle, el('span', '', 'Disclose video content'));
  const explain = el('small', '', 'Turn on to disclose that this video promotes goods or services in exchange for something of value: yourself, a third party, or both.');
  const options = el('div', 'tiktok-checks');
  options.hidden = true;
  const brandRow = (label: string, note: string) => {
    const row = el('label', 'tiktok-check');
    const input = el('input');
    input.type = 'checkbox';
    const words = el('span');
    words.append(el('strong', '', label), el('small', '', note));
    row.append(input, words);
    options.append(row);
    return input;
  };
  const yourBrand = brandRow('Your brand', 'You are promoting yourself or your own business.');
  const branded = brandRow('Branded content', 'You are promoting another brand or a third party.');
  const label = el('p', 'tiktok-label');
  disclosure.append(toggleRow, explain, options, label);

  // Already scheduled, or every clip already set: what was chosen (the choices below start afresh, as
  // TikTok wants), and for one video the way to take it back; every clip's stops at its switch.
  let already: HTMLElement | null = null;
  if (video && scheduled) {
    const undo = el('button', 'text-copy', 'Remove it');
    undo.type = 'button';
    undo.addEventListener('click', () => void unschedule(video));
    already = el('div', 'tiktok-scheduled');
    already.append(
      el('p', '', `Scheduled for its turn: it goes to TikTok by itself, for ‘${PRIVACY_LABELS[scheduled.privacy] ?? scheduled.privacy}’, at its turn on the Publishing page. Choose again and schedule to change it.`),
      undo,
    );
  } else if (!video && current.every) {
    already = el('div', 'tiktok-scheduled');
    already.append(el('p', '', `Now every clip goes for ‘${PRIVACY_LABELS[current.every.privacy] ?? current.every.privacy}’. Choose again to change it.`));
  }
  body.replaceChildren(...[already, who, preview, video ? captionField : null, privacyField, interactions, disclosure].filter((node) => node !== null));

  // Post only once there is an audience, a disclosure that says what it is, and a length it may post.
  const sync = () => {
    options.hidden = !toggle.checked;
    if (!toggle.checked) {
      yourBrand.checked = false;
      branded.checked = false;
    }
    const isBranded = branded.checked;
    // Branded content cannot be private: the option is off, and a private choice is undone.
    for (const item of privacy.options) {
      if (item.value === 'SELF_ONLY') {
        item.disabled = isBranded;
        item.title = isBranded ? 'Branded content visibility cannot be set to private.' : '';
      }
    }
    if (isBranded && privacy.value === 'SELF_ONLY') privacy.value = '';
    privacyNote.textContent = isBranded && creator.privacyOptions.includes('SELF_ONLY') ? 'Branded content visibility cannot be set to private.' : '';
    label.textContent = isBranded ? 'Your video will be labeled as ‘Paid partnership’.' : yourBrand.checked ? 'Your video will be labeled as ‘Promotional content’.' : '';
    label.hidden = !label.textContent;
    const disclosureDone = !toggle.checked || yourBrand.checked || isBranded;
    postButton.disabled = !privacy.value || !disclosureDone || tooLong;
    scheduleButton.disabled = postButton.disabled;
    everyButton.disabled = postButton.disabled;
    postButton.title = !privacy.value
      ? 'Choose who can see it first'
      : !disclosureDone
        ? 'Choose Your brand, Branded content, or both, or turn the disclosure off'
        : tooLong
          ? 'This video is longer than the account may post'
          : '';
    scheduleButton.title = postButton.title || 'Post it with these choices at its turn on the Publishing page, by itself';
    everyButton.title = postButton.title || 'Post every clip at its turn with these choices, each with its own caption';
    legal.replaceChildren(
      'By posting, you agree to TikTok’s ',
      ...(isBranded ? [link('Branded Content Policy', BRANDED_POLICY), ' and '] : []),
      link('Music Usage Confirmation', MUSIC_POLICY),
      '.',
    );
  };
  for (const input of [privacy, toggle, yourBrand, branded]) input.addEventListener('change', sync);
  sync();
  draftButton.disabled = tooLong;
  setFoot(true);

  everyButton.onclick = () =>
    void everyClip({
      privacy: privacy.value,
      comment: comment.checked,
      duet: duet.checked,
      stitch: stitch.checked,
      yourBrand: yourBrand.checked,
      brandedContent: branded.checked,
    });
  if (!video) return;
  postButton.onclick = () =>
    void send(video, {
      mode: 'post',
      title: captionBox.value,
      privacy: privacy.value,
      comment: comment.checked,
      duet: duet.checked,
      stitch: stitch.checked,
      yourBrand: yourBrand.checked,
      brandedContent: branded.checked,
    });
  draftButton.onclick = () => void send(video, { mode: 'draft' });
  scheduleButton.onclick = () =>
    void schedule(video, {
      title: captionBox.value,
      privacy: privacy.value,
      comment: comment.checked,
      duet: duet.checked,
      stitch: stitch.checked,
      yourBrand: yourBrand.checked,
      brandedContent: branded.checked,
    });
}

/** Keeps the choices for the video's turn: the publisher posts it with them then (worker/publisher.ts). */
async function schedule(video: VideoSummary, choices: TikTokChoices): Promise<void> {
  if (!session || session.video !== video) return;
  const current = session;
  error.textContent = '';
  setFoot(false);
  try {
    await api('PUT', `/api/admin/videos/${video.id}/tiktok/schedule`, choices);
    finish(current, null, `Scheduled: it goes to TikTok for ‘${PRIVACY_LABELS[choices.privacy] ?? choices.privacy}’ by itself, at its turn on the Publishing page.`);
  } catch (err) {
    error.textContent = `Not scheduled: ${errorText(err)}.`;
    setFoot(true);
  }
}

/**
 * Keeps the choices for every recording's turn from now on. From a video's window, after one
 * question that says what they are (the button sits beside that video's Post); from the Publishing
 * page's, whose one button says it, at once.
 */
async function everyClip(every: TikTokEvery): Promise<void> {
  if (!session) return;
  const current = session;
  const audience = PRIVACY_LABELS[every.privacy] ?? every.privacy;
  const allowed = [every.comment && 'comments', every.duet && 'Duet', every.stitch && 'Stitch'].filter(Boolean).join(', ');
  if (current.video) {
    const sure = await ask({
      title: 'Post every clip to TikTok like this?',
      text: `From now on, each recording goes to TikTok at its turn by itself, for ‘${audience}’${allowed ? `, with ${allowed} on` : ''}, each with its own TikTok caption. By posting, you agree to TikTok’s Music Usage Confirmation. You can stop it with the TikTok switch on the Publishing page.`,
      yes: 'Every clip like this',
    });
    if (!sure || session !== current) return;
  }
  error.textContent = '';
  setFoot(false);
  try {
    await api('PUT', '/api/admin/tiktok/every', every);
    finish(
      current,
      null,
      current.video ? `Every clip goes to TikTok for ‘${audience}’ at its turn, by itself. Stop it with the TikTok switch on the Publishing page.` : `TikTok is on at every turn, for ‘${audience}’.`,
    );
  } catch (err) {
    error.textContent = `Not set: ${errorText(err)}.`;
    setFoot(true);
  }
}

async function unschedule(video: VideoSummary): Promise<void> {
  if (!session || session.video !== video) return;
  const { done } = session;
  try {
    await api('DELETE', `/api/admin/videos/${video.id}/tiktok/schedule`);
    done(null, 'Its TikTok post is no longer scheduled: its turn posts it to Instagram and YouTube alone.');
    await openTikTok(video, done);
  } catch (err) {
    error.textContent = `Not removed: ${errorText(err)}.`;
  }
}

async function disconnect(): Promise<void> {
  if (!session || !(await ask({ title: 'Disconnect TikTok?', text: 'Posting to it from here stops until it is connected again.', yes: 'Disconnect' }))) return;
  const { video, every, done } = session;
  try {
    await api('DELETE', '/api/admin/tiktok');
    await open({ video, every, done, busy: false });
  } catch (err) {
    error.textContent = `Not disconnected: ${errorText(err)}.`;
  }
}

/** Where a post stands, in the window's body, over the form it replaces. */
function sayStatus(text: string): void {
  body.replaceChildren(el('p', 'tiktok-status', text));
}

/** The post or draft sent, then followed until TikTok has it: ten minutes at most. */
async function send(video: VideoSummary, choices: TikTokPostBody): Promise<void> {
  if (!session || session.video !== video) return;
  const current = session;
  current.busy = true;
  error.textContent = '';
  setFoot(false);
  const draft = choices.mode === 'draft';
  sayStatus(draft ? 'Sending it to your TikTok inbox…' : 'Sending it to TikTok…');
  try {
    const { publishId } = await api<TikTokStartResponse>('POST', `/api/admin/videos/${video.id}/tiktok`, choices);
    sayStatus(draft ? 'TikTok is taking it into your inbox…' : 'TikTok is processing it…');
    const answer = await follow(video, publishId);
    if (answer.state === 'inbox') {
      finish(current, null, 'Sent to your TikTok inbox: open TikTok to finish and post it, then tick TikTok here.');
      return;
    }
    if (answer.state !== 'published') return;
    const note = 'Posted. It may take a few minutes to be visible on your profile.';
    // A public post's id comes once TikTok's moderation has passed it: asked a while longer for its
    // link. Any other audience never gets a public id, so no link is promised for it.
    const awaiting = !answer.linked && choices.privacy === 'PUBLIC_TO_EVERYONE';
    finish(current, answer.post, awaiting ? `${note} Its link follows once TikTok has checked it.` : note);
    if (awaiting) void awaitLink(video, publishId, current.done);
  } catch (err) {
    current.busy = false;
    if (session !== current) return;
    sayStatus(draft ? 'Not sent to the inbox.' : 'Not posted.');
    error.textContent = errorText(err);
    current.done(null, `Not posted: ${errorText(err)}.`);
  }
}

async function follow(video: VideoSummary, publishId: string): Promise<Exclude<TikTokCheckResponse, { state: 'processing' }>> {
  const until = Date.now() + 10 * 60_000;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    let answer: TikTokCheckResponse;
    try {
      answer = await api<TikTokCheckResponse>('POST', `/api/admin/videos/${video.id}/tiktok/check`, { publishId });
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) continue;
      throw err;
    }
    if (answer.state === 'failed') throw new Error(`TikTok did not take it: ${answer.message}`);
    if (answer.state !== 'processing') return answer;
  }
  throw new Error('TikTok took more than ten minutes, so it was not followed to the end: look on your profile before posting it again');
}

function finish(current: Session, post: Post | null, note: string): void {
  current.busy = false;
  current.done(post, note);
  if (session !== current) return;
  // From the Publishing page the window just closes: the page itself shows what changed.
  if (!current.video) {
    dialog.close();
    return;
  }
  sayStatus(note);
  const close = el('button', 'button', 'Done');
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  body.append(close);
}

/** Asks for a public post's link a few minutes more, then gives the post to the page again with it. */
async function awaitLink(video: VideoSummary, publishId: string, done: TikTokDone): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    const answer = await api<TikTokCheckResponse>('POST', `/api/admin/videos/${video.id}/tiktok/check`, { publishId }).catch(() => null);
    if (answer?.state === 'published' && answer.linked) {
      done(answer.post, 'Its TikTok link is in.');
      return;
    }
  }
}

/** What the Videos page says when TikTok's consent page sends the browser back (?tiktok=…). */
export const TIKTOK_RETURNS: Record<string, [string, 'ok' | 'error']> = {
  connected: ['TikTok is connected: Publish under TikTok opens its posting window.', 'ok'],
  cancelled: ['TikTok was not connected: the consent was cancelled.', 'error'],
  expired: ['TikTok was not connected: the attempt expired. Try again.', 'error'],
  scopes: ['TikTok was not connected: allow everything it asks for, then try again.', 'error'],
  failed: ['TikTok was not connected: TikTok refused. Try again.', 'error'],
};
