import {
  PLATFORM_LABELS,
  PLATFORMS,
  postedEverywhere,
  type AccountResponse,
  type Day,
  type Platform,
  type Post,
  type PostResponse,
  type PostTexts,
  type ReelCheckResponse,
  type ReelResponse,
  type TextsResponse,
  type ThumbnailResponse,
  type VideoDetail,
  type VideoResponse,
  type VideoSummary,
  type VideosResponse,
  type VideoTexts,
  type YoutubeResponse,
} from '../shared/api.ts';
import { GAMES, type Game } from '../shared/features.ts';
import { parsePostLink } from '../shared/links.ts';
import { parseTexts, readPasted, textsTarget } from '../shared/texts.ts';
import { api, ApiError } from './api.ts';
import { COUNTRIES, flagName } from './battle/countries.ts';
import { downloadClip, downloadClips, uploadClip } from './clip.ts';
import { openTikTok, TIKTOK_RETURNS } from './tiktok.ts';
import { flagSrc } from './battle/flags.ts';
import { savedConfig } from './config.ts';
import { kitIcon } from './football/kits.ts';
import { emojiSrc } from './merge/pictures.ts';
import { FORMS, finalName, mergeSet } from './merge/sets.ts';
import { loadSideIndex, sideKind, sideSrc } from './football/pictures.ts';
import { side, sideName } from './football/teams.ts';
import { postPrompt, retryPending } from './library.ts';
import { loadAccount, toLogin } from './session.ts';
import { SEQUENCES, type SequenceId } from './sim/sequences.ts';
import { bindAccountChrome, dayLine, upgradeLink } from './ui/plan.ts';
import { superadminView } from './ui/preview.ts';
import { ask, pickMany } from './ui/ask.ts';
import { bindThemeToggle } from './ui/theme.ts';

// The Videos page (/app/videos): every recording in the account's library and where each went up.
// The look is src/console.css, as on the account page. A row ticks the platforms a video is
// posted on, one or all three (a post needs no link); the video's drawer adds the links, its
// facts, deleting it and the way back into the studio, and for a superadmin the texts for
// posting it (docs/video-library.md §6). One request loads the list; a tick or a link saves on its own and
// redraws only its row, so the list does not jump while working down it.

type SortKey = 'recorded' | 'title' | 'length' | 'margin';
type Show = 'all' | 'unposted' | `no-${Platform}`;

const SPECIALS: Record<string, string> = { faster: 'speeds up', slower: 'slows down', grow: 'grows', split: 'splits' };

/** A glyph per platform that reads as it without being its logo: a play button, a note, a camera. */
const ICONS: Record<Platform, string> = {
  youtube: '<rect x="3" y="5.5" width="18" height="13" rx="4" /><path d="m10.5 9.5 4 2.5-4 2.5Z" />',
  tiktok: '<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5" /><path d="M14 4c.6 2.4 2.4 4 5 4.2" />',
  instagram: '<rect x="4" y="4" width="16" height="16" rx="5" /><circle cx="12" cy="12" r="3.6" /><path d="M16.8 7.2h.01" />',
};

/** What the skill leaves to be set by hand on each platform: the same for every video, so it is written here once. */
const SETTINGS: Record<Platform, string> = {
  youtube: 'Thumbnail: the first frame (0:00), the title with both names. Audience: not made for kids. Altered content: no. Category: Entertainment.',
  tiktok: 'Cover: the first frame (0:00). Sound: the video’s own.',
  instagram: 'Cover: the first frame (0:00).',
};
const SHOWN_AS: Record<Platform, string> = { youtube: 'YouTube Shorts', tiktok: 'TikTok', instagram: 'Instagram Reels' };

const $ = <T extends HTMLElement>(selector: string) => document.querySelector(selector) as T;

/**
 * Hosted: the admin area's Publishing page loads this script for its drawer alone (its body says
 * data-video-drawer="hosted", and src/site/partials/video-dialogs.html gives it the dialogs). There
 * is no list, no statistics and no header of the Videos page then: a recording on that page opens the
 * very same drawer, through an `open-video` event, and the page hears `video-drawer-closed` to load
 * what may have changed (a post, texts, a file deleted).
 */
const HOSTED = document.body.dataset.videoDrawer === 'hosted';

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

let videos: VideoSummary[] = [];
/** The plan's library size; null is no limit. */
let limit: number | null = null;
/** The plan's day as the page loaded (shared/api.ts Day). */
let day: Day | null = null;
/** A superadmin: what each video is about to copy, and its texts for posting. */
let admin = false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function icon(paths: string, className = ''): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  svg.innerHTML = paths;
  return svg;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

let toastTimer = 0;
function flash(message: string, kind: 'ok' | 'error' | 'info' = 'info'): void {
  const toast = $('#toast');
  toast.dataset.kind = kind;
  delete toast.dataset.publish;
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.hidden = true), 6000);
}

/** What went wrong, where it is seen: the open drawer covers the page's toast, so it says it in its foot. */
function report(message: string): void {
  if (drawer.open && !$('#video-foot').hidden) $('#video-error').textContent = message;
  else flash(message, 'error');
}

function sequenceLabel(id: string): string {
  return SEQUENCES[id as SequenceId]?.label ?? id;
}

/** "Fibonacci vs Factorial (speeds up)", "Arena Clash, 3 flags" or "Goal Rush, clubs": the line under a video's title. */
function matchupLine(video: VideoSummary): string {
  if (video.battle) return `Arena Clash, ${video.battle.flags.length} flags`;
  if (video.match) return `Goal Rush, ${video.match.mode}`;
  if (video.merge) return `Mega Merge, ${mergeSet(video.merge.set).label.toLowerCase()}`;
  const race = video.race;
  if (!race) return video.game;
  const side = (s: { sequence: string; special: string }) => sequenceLabel(s.sequence) + (SPECIALS[s.special] ? ` (${SPECIALS[s.special]})` : '');
  return `${side(race.a)} vs ${side(race.b)}`;
}

/** A match's score, the winner's goals first. */
function scoreLine(m: NonNullable<VideoSummary['match']>): string {
  const [h, a] = m.score;
  return m.winner === 'away' ? `${a}–${h}` : `${h}–${a}`;
}

/** "Fibonacci Ball by 0.3 s", "Serbia survives", "Real Madrid wins 3–2", "Blue Whale in 204 drops", or null for a game that is none of them. */
function finishLine(video: VideoSummary): string | null {
  if (video.battle?.winner) return `${flagName(video.battle.winner)} survives`;
  if (video.merge) return video.merge.reached ? `${finalName(video.merge.set)} in ${video.merge.drops} drops` : 'No final form';
  const m = video.match;
  if (m?.winner) return `${sideName(m.winner === 'home' ? m.home : m.away)} wins ${scoreLine(m)}`;
  const race = video.race;
  if (!race) return null;
  const winner = race.winner === 'a' ? race.a.name : race.winner === 'b' ? race.b.name : 'Nobody';
  return `${winner} ${race.margin === null ? 'by a mile' : `by ${race.margin.toFixed(1)} s`}`;
}

function postOn(video: VideoSummary, platform: Platform): Post | undefined {
  return video.posts.find((p) => p.platform === platform);
}

/** A ball's colour from the saved config, put in a style only when it is one. */
function color(value: string | undefined, fallback: string): string {
  return value && /^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback;
}

/**
 * The two balls on the dark stage, top then bottom: the video's two cards in small. An Arena Clash
 * is its one arena with the winner's flag in it, a Goal Rush the same with the winner's kit. A
 * superadmin's Goal Rush with a real picture for either side (his alone: docs/goal-rush.md §3) is
 * both sides instead, home over away, each its crest or photo (or its kit, where it has none), the
 * winner ringed in the scoreboard's gold. Either way the game's icon sits on its corner.
 */
function paintThumb(thumb: HTMLElement, video: VideoSummary): void {
  const flag = video.battle?.winner ?? video.battle?.flags[0];
  const m = video.match;
  const real = Boolean(m && admin && (sideSrc(m.home) || sideSrc(m.away)));
  thumb.classList.toggle('sides', real);
  if (m && real) {
    const [top, bottom] = thumb.querySelectorAll<HTMLElement>('i');
    for (const [box, id, won] of [[top, m.home, m.winner === 'home'], [bottom, m.away, m.winner === 'away']] as const) {
      box.style.setProperty('--pic', `url("${sideSrc(id) ?? kitIcon(side(id), 96)}")`);
      box.dataset.kind = sideKind(id) ?? 'kit';
      box.classList.toggle('won', won);
    }
  }
  const kit = m && !real ? kitIcon(side(m.winner === 'away' ? m.away : m.home), 96) : null;
  // A Mega Merge's final form, in the arena as a flag would be.
  const final = video.merge ? finalIcon(video.merge.set) : null;
  thumb.classList.toggle('clash', !!flag || !!kit || !!final);
  thumb.style.setProperty('--flag', flag ? `url("${flagSrc(flag)}")` : kit ? `url("${kit}")` : final ? `url("${final}")` : 'none');
  thumb.style.setProperty('--a', color(video.colors?.a, 'var(--team-a)'));
  thumb.style.setProperty('--b', color(video.colors?.b, 'var(--team-b)'));
  // The game's icon in a corner, so a list of both games reads at a glance (public/games/).
  let icon = thumb.querySelector<HTMLImageElement>('.thumb-game');
  if (!icon) thumb.append((icon = Object.assign(document.createElement('img'), { className: 'thumb-game', alt: '', width: 24, height: 24 })));
  icon.src = `/games/${GAMES.includes(video.game as Game) ? video.game : 'ball-race'}.svg`;
}

/** A set's final form as a picture's address: its emoji, flag, or club's kit. */
function finalIcon(setId: string): string {
  const picture = mergeSet(setId).forms[FORMS - 1].picture;
  if (picture.kind === 'emoji') return emojiSrc(picture.code);
  if (picture.kind === 'flag') return flagSrc(picture.code);
  return kitIcon(side(picture.id), 96);
}

function thumb(video: VideoSummary): HTMLElement {
  const box = el('span', 'thumb');
  box.setAttribute('aria-hidden', 'true');
  box.append(el('i'), el('i'));
  paintThumb(box, video);
  return box;
}

// ── Totals ──────────────────────────────────────────────────────────────

function meter(platform: Platform, used: number, total: number): HTMLElement {
  const box = el('div', 'meter');
  const head = el('div', 'meter-label');
  const name = el('span', 'platform-name');
  name.append(icon(ICONS[platform]), PLATFORM_LABELS[platform]);
  head.append(name, el('strong', '', `${used} of ${total}`));
  const bar = el('div', 'meter-bar');
  bar.append(el('i'));
  bar.style.setProperty('--fill', `${total ? (used / total) * 100 : 0}%`);
  bar.setAttribute('aria-hidden', 'true');
  box.append(head, bar);
  return box;
}

function renderSummary(): void {
  if (HOSTED) return;
  const total = videos.length;
  const waiting = videos.filter((v) => !v.posts.length).length;
  $('#kpi-videos').textContent = total.toLocaleString('en-US');
  $('#kpi-waiting').textContent = waiting.toLocaleString('en-US');
  $('#kpi-waiting-tile').classList.toggle('waiting', waiting > 0);
  $('#kpi-waiting-note').textContent = !total ? 'Record one and it appears here' : waiting ? 'Tick where each one went up' : 'Every video is up somewhere';
  // The plan's limits, when it has them: how full the library is, what is left of the day, the way to more.
  const room = $('#kpi-room');
  const full = limit !== null && total >= limit;
  const dayUsed = day !== null && day.limit !== null && day.used >= day.limit;
  const today = day ? dayLine(day) : null;
  const parts = [limit === null ? null : full ? `Library full: ${limit} kept on your plan` : `${limit - total} more fit on your plan`, today].filter(Boolean);
  room.replaceChildren(parts.join(' · '), ...(parts.length ? [' ', upgradeLink(full || dayUsed ? 'Upgrade' : 'Upgrade for more')] : []));
  room.classList.toggle('full', full || dayUsed);
  $('#coverage').replaceChildren(...PLATFORMS.map((p) => meter(p, videos.filter((v) => postOn(v, p)).length, total)));
  paintCopyUntexted();
  paintDownloadAll();
  renderBalls();
  renderClash();
  renderRush();
}

/**
 * A Ball Race's, as the other games': who won, top ball or bottom; who has won; and every sequence
 * as a leaderboard, a video with the same one on both sides counted once. The ones not raced yet
 * stay at its end, as what the next roll could try. Counted from the list the page has: the
 * winner is kept with each video since the first recording.
 */
function renderBalls(): void {
  const races = videos.flatMap((v) => (v.race ? [v.race] : []));
  $('#race-stats').hidden = !races.length;
  const sides = [winMeter('Top ball', races.filter((r) => r.winner === 'a').length, races.length), winMeter('Bottom ball', races.filter((r) => r.winner === 'b').length, races.length)];
  const nobody = races.filter((r) => r.winner === null).length;
  $('#wins').replaceChildren(...sides, ...(nobody ? [winMeter('Nobody finished', nobody, races.length)] : []));
  const { played, won } = tally(races.map((r) => ({ ids: [r.a.sequence, r.b.sequence].filter(Boolean), winner: (r.winner && r[r.winner].sequence) || null })));
  // Every sequence there is, and any a saved race has that the list no longer does.
  const ids = new Set([...Object.keys(SEQUENCES), ...played.keys()]);
  const entries = [...ids].map((id): Entry => ({ id, name: sequenceLabel(id), mark: SEQUENCES[id as SequenceId]?.mark ?? '?', played: played.get(id) ?? 0, won: won.get(id) ?? 0 }));
  const raced = entries.filter((e) => e.played).length;
  $('#race-note').textContent = `${races.length} ${races.length === 1 ? 'race' : 'races'} · ${raced} of ${Object.keys(SEQUENCES).length} sequences raced`;
  renderChampions($('#race-champs'), entries, 'No ball has won yet: every race ran out of time.');
  renderBoard($('#balls'), 'balls', 'Every sequence', { one: 'sequence', many: 'sequences' }, entries, races.length);
}

/** A sequence, flag, club or player on a game's leaderboard: what it is, its face, and how it has done. */
interface Entry {
  id: string;
  name: string;
  /** A flag's or a kit's picture; a sequence has none and wears its `mark` on a ball instead. */
  picture?: string;
  mark?: string;
  played: number;
  won: number;
}

/** An entry's face: its flag or kit, or a ball in the race's violet wearing its sequence's mark (F, n!, ×2), as in the paper look. */
function face(e: Entry): HTMLElement {
  if (e.picture) return Object.assign(document.createElement('img'), { src: e.picture, alt: '', width: 24, height: 24, loading: 'lazy' });
  const ball = el('span', 'ball-face', e.mark ?? '');
  ball.setAttribute('aria-hidden', 'true');
  return ball;
}

type BoardSort = 'name' | 'played' | 'won' | 'rate';

/** Each leaderboard's order, search and length, kept while the page redraws (a tick, a delete). */
const boards = new Map<string, { sort: BoardSort; desc: boolean; query: string; all: boolean }>();

/** The rows a leaderboard shows before "Show all": a screen's worth beside the cards on its left. */
const BOARD_ROWS = 10;

/** Case and accents aside, so "cote" finds Côte d'Ivoire. */
function folded(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const TROPHY = '<path d="M8 4h8v5a4 4 0 0 1-8 0Z" /><path d="M8 6H5a3 3 0 0 0 3 3.5M16 6h3a3 3 0 0 1-3 3.5M12 13v4M9 20h6M10 17h4" />';

/**
 * Who has won, as chips on the videos' question yellow: the picture, the name and how many, most
 * won first. A dozen at most, then how many more: the leaderboard beside it has every one.
 */
function renderChampions(box: HTMLElement, entries: Entry[], none: string): void {
  const winners = entries.filter((e) => e.won).sort((a, b) => b.won - a.won || a.name.localeCompare(b.name));
  if (!winners.length) {
    box.replaceChildren(el('p', 'champs-none', none));
    return;
  }
  const chips = winners.slice(0, 12).map((e) => {
    const chip = el('span', 'champ');
    chip.title = `${e.name}: ${e.won} won`;
    chip.append(face(e), el('span', 'champ-name', e.name), el('b', '', `×${e.won}`));
    return chip;
  });
  const more = winners.length - chips.length;
  box.replaceChildren(...chips, ...(more ? [el('span', 'champs-more', `and ${more} more`)] : []));
}

/**
 * Every flag, club or player that has played, as a leaderboard: a row each with its picture and
 * name (cut with an ellipsis, never out of its column), how many videos it was in with a bar for
 * its share of them, how many it won and its win rate. Most played first; a column's head sorts by
 * it, again the other way. The first ten, then all; a search finds one by name among every one.
 * Rebuilt with the page, its order, search and length kept (`boards`).
 */
function renderBoard(box: HTMLElement, key: string, title: string, noun: { one: string; many: string }, entries: Entry[], games: number): void {
  const state = boards.get(key) ?? { sort: 'played' as BoardSort, desc: true, query: '', all: false };
  boards.set(key, state);
  const heading = el('h2', '', title);
  heading.id = `${key}-title`;
  heading.append(el('span', 'board-count', entries.length.toLocaleString('en-US')));
  const search = el('label', 'search board-search');
  const input = el('input');
  Object.assign(input, { type: 'search', placeholder: `Find a ${noun.one}`, spellcheck: false, value: state.query });
  input.setAttribute('aria-label', `Find a ${noun.one}`);
  search.append(icon('<circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" />'), input);
  const head = el('div', 'board-head');
  head.append(heading, search);

  const table = el('table', 'board-table');
  const columns: [BoardSort | null, string, string][] = [
    [null, '#', 'board-rank'],
    ['name', noun.one[0].toUpperCase() + noun.one.slice(1), 'board-who'],
    ['played', 'Played', 'board-played'],
    ['won', 'Won', 'board-won'],
    ['rate', 'Win rate', 'board-rate'],
  ];
  const headRow = el('tr');
  const heads = new Map<BoardSort, HTMLTableCellElement>();
  for (const [sort, label, cls] of columns) {
    const th = el('th', cls);
    th.scope = 'col';
    if (sort) {
      const button = el('button', '', label);
      button.type = 'button';
      button.addEventListener('click', () => {
        // The same column again turns it round; another starts from its natural end (names A to Z, numbers most first).
        state.desc = state.sort === sort ? !state.desc : sort !== 'name';
        state.sort = sort;
        paint();
      });
      th.append(button);
      heads.set(sort, th);
    } else {
      th.textContent = label;
    }
    headRow.append(th);
  }
  const thead = el('thead');
  thead.append(headRow);
  const body = el('tbody');
  table.append(thead, body);
  const empty = el('p', 'board-empty');
  const more = el('button', 'button ghost board-more');
  more.type = 'button';
  more.addEventListener('click', () => {
    state.all = !state.all;
    paint();
  });
  input.addEventListener('input', () => {
    state.query = input.value;
    paint();
  });

  // A sequence not raced yet has no rate: it sorts below every one that has.
  const rate = (e: Entry) => (e.played ? e.won / e.played : -1);
  function paint(): void {
    const value = (e: Entry): number | string => (state.sort === 'name' ? e.name : state.sort === 'won' ? e.won : state.sort === 'rate' ? rate(e) : e.played);
    const sorted = [...entries].sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      const order = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number);
      // Ties: most played, most won, then by name, whichever column leads.
      return (state.desc ? -order : order) || b.played - a.played || b.won - a.won || a.name.localeCompare(b.name);
    });
    const query = folded(state.query.trim());
    const found = query ? sorted.filter((e) => folded(e.name).includes(query)) : sorted;
    const rows = query || state.all ? found : found.slice(0, BOARD_ROWS);
    body.replaceChildren(
      ...rows.map((e, i) => {
        const tr = el('tr', e.won ? 'has-won' : e.played ? '' : 'unplayed');
        const who = el('div', 'board-name');
        who.title = e.name;
        who.append(face(e), el('span', '', e.name));
        const bar = el('span', 'board-bar');
        bar.setAttribute('aria-hidden', 'true');
        bar.style.setProperty('--fill', `${games ? (e.played / games) * 100 : 0}%`);
        bar.append(el('i'));
        const played = el('td', 'board-played');
        played.append(bar, el('b', '', String(e.played)));
        const won = el('td', 'board-won');
        if (e.won) won.append(icon(TROPHY, 'trophy'));
        won.append(el('b', '', String(e.won)));
        const whoCell = el('td', 'board-who');
        whoCell.append(who);
        tr.append(el('td', 'board-rank', String(i + 1)), whoCell, played, won, el('td', 'board-rate', e.played ? `${Math.round(rate(e) * 100)}%` : '—'));
        return tr;
      }),
    );
    for (const [sort, th] of heads) {
      if (sort === state.sort) th.setAttribute('aria-sort', state.desc ? 'descending' : 'ascending');
      else th.removeAttribute('aria-sort');
    }
    empty.hidden = found.length > 0;
    empty.textContent = `No ${noun.one} called “${state.query.trim()}” on this list.`;
    more.hidden = Boolean(query) || entries.length <= BOARD_ROWS;
    more.textContent = state.all ? 'Show the first ten' : `Show all ${entries.length.toLocaleString('en-US')} ${noun.many}`;
  }
  paint();
  box.replaceChildren(head, table, empty, more);
}

/** How many times each id played and won, from the games' lists: played once per game however often it appears. */
function tally(games: { ids: string[]; winner: string | null }[]): { played: Map<string, number>; won: Map<string, number> } {
  const played = new Map<string, number>();
  const won = new Map<string, number>();
  for (const g of games) {
    for (const id of new Set(g.ids)) played.set(id, (played.get(id) ?? 0) + 1);
    if (g.winner) won.set(g.winner, (won.get(g.winner) ?? 0) + 1);
  }
  return { played, won };
}

/**
 * An Arena Clash's: how many battles had how many flags, fewest first; who has won; and every flag
 * that has played, as a leaderboard. Only the flags that have played: the 199 there are would bury
 * them, and unlike a race's sequences no roll is short of one to try.
 */
function renderClash(): void {
  const battles = videos.flatMap((v) => (v.battle ? [v.battle] : []));
  $('#clash-stats').hidden = !battles.length;
  const sizes = new Map<number, number>();
  for (const b of battles) sizes.set(b.flags.length, (sizes.get(b.flags.length) ?? 0) + 1);
  $('#sizes').replaceChildren(...[...sizes].sort((a, b) => a[0] - b[0]).map(([n, count]) => winMeter(`${n} flags`, count, battles.length)));
  const { played, won } = tally(battles.map((b) => ({ ids: b.flags, winner: b.winner })));
  const entries = [...played].map(([code, count]): Entry => ({ id: code, name: flagName(code), picture: flagSrc(code), played: count, won: won.get(code) ?? 0 }));
  $('#clash-note').textContent = `${battles.length} ${battles.length === 1 ? 'battle' : 'battles'} · ${entries.length} of ${COUNTRIES.length} flags played`;
  renderChampions($('#clash-champs'), entries, 'No flag has survived yet: every battle ran out of time.');
  renderBoard($('#flags'), 'flags', 'Every flag played', { one: 'flag', many: 'flags' }, entries, battles.length);
}

/**
 * A Goal Rush's the same way: home or away wins, and how many were won by one goal; who has won;
 * and every club and player that has played, as a leaderboard, each with its kit.
 */
function renderRush(): void {
  const matches = videos.flatMap((v) => (v.match ? [v.match] : []));
  $('#rush-stats').hidden = !matches.length;
  const close = matches.filter((m) => Math.abs(m.score[0] - m.score[1]) === 1).length;
  $('#ends').replaceChildren(
    winMeter('Home', matches.filter((m) => m.winner === 'home').length, matches.length),
    winMeter('Away', matches.filter((m) => m.winner === 'away').length, matches.length),
    winMeter('By one goal', close, matches.length),
  );
  const { played, won } = tally(matches.map((m) => ({ ids: [m.home, m.away], winner: m.winner === 'home' ? m.home : m.winner === 'away' ? m.away : null })));
  const entries = [...played].map(([id, count]): Entry => ({ id, name: sideName(id), picture: kitIcon(side(id), 48), played: count, won: won.get(id) ?? 0 }));
  $('#rush-note').textContent = `${matches.length} ${matches.length === 1 ? 'match' : 'matches'} · ${entries.length} ${entries.length === 1 ? 'club or player' : 'clubs and players'} played`;
  renderChampions($('#rush-champs'), entries, 'Nobody has won yet: every match was a draw.');
  renderBoard($('#sides'), 'sides', 'Every club and player played', { one: 'club or player', many: 'clubs and players' }, entries, matches.length);
}

function winMeter(label: string, wins: number, races: number): HTMLElement {
  const box = el('div', 'meter');
  const head = el('div', 'meter-label');
  head.append(el('span', '', label), el('strong', '', `${wins} of ${races}`));
  const bar = el('div', 'meter-bar');
  bar.append(el('i'));
  bar.style.setProperty('--fill', `${races ? (wins / races) * 100 : 0}%`);
  bar.setAttribute('aria-hidden', 'true');
  box.append(head, bar);
  return box;
}

// ── The list ────────────────────────────────────────────────────────────

function shown(): VideoSummary[] {
  const show = $<HTMLSelectElement>('#show').value as Show;
  const [key, dir] = $<HTMLSelectElement>('#sort').value.split(':') as [SortKey, string];
  const words = $<HTMLInputElement>('#search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const list = videos.filter((v) => {
    if (show === 'unposted' && v.posts.length) return false;
    if (show.startsWith('no-') && postOn(v, show.slice(3) as Platform)) return false;
    if (!words.length) return true;
    const haystack = [v.title, matchupLine(v), v.seed, v.fileName, `${v.videoLength} s`].join(' ').toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
  const value = (v: VideoSummary): number | string => {
    switch (key) {
      case 'recorded':
        return v.recordedAt;
      case 'title':
        return v.title.toLowerCase();
      case 'length':
        return v.videoLength;
      case 'margin':
        return v.race?.margin ?? Infinity;
    }
  };
  // Ties keep the newest first, whatever the order.
  return list.sort((x, y) => {
    const a = value(x);
    const b = value(y);
    return (a < b ? -1 : a > b ? 1 : 0) * Number(dir) || y.recordedAt.localeCompare(x.recordedAt);
  });
}

function renderList(): void {
  if (HOSTED) return;
  const list = shown();
  $('#rows').replaceChildren(...list.map(row));
  $('#count').textContent = list.length === videos.length ? '' : `${list.length} of ${videos.length}`;
  const empty = $('#empty');
  empty.hidden = list.length > 0;
  empty.textContent = videos.length ? 'No video matches.' : 'No videos yet. Record one in the studio and it appears here.';
}

function row(video: VideoSummary): HTMLLIElement {
  const li = el('li', 'video-row');
  li.dataset.id = String(video.id);
  const recorded = new Date(video.recordedAt);

  const main = el('div', 'video-main');
  const title = el('button', 'video-title', video.title);
  title.type = 'button';
  title.addEventListener('click', () => void openVideo(video));
  const sub = el('p', 'video-sub');
  for (const part of [matchupLine(video), finishLine(video)]) if (part) sub.append(el('span', '', part));
  const meta = el('p', 'video-meta');
  for (const part of [`${dateFormat.format(recorded)}, ${timeFormat.format(recorded)}`, `${video.videoLength} s`]) meta.append(el('span', '', part));
  main.append(title, sub, meta);
  const status = statusLine(video);
  if (status) main.append(status);

  const posted = el('div', 'posted');
  posted.setAttribute('role', 'group');
  posted.setAttribute('aria-label', `Where ${video.title} is posted`);
  posted.append(...PLATFORMS.map((p) => platformCell(video, p)), allCell(video));

  const actions = el('div', 'video-actions');
  // Open in studio as its mark, so the platforms keep their room: a pencil on a screen, to change and record again.
  const open = el('a', 'icon-button small studio-link');
  open.href = `/app?video=${video.id}`;
  open.title = 'Open in studio: this video’s config, the same race, ready to record again or change';
  open.setAttribute('aria-label', `Open “${video.title}” in the studio`);
  open.append(icon('<rect x="3" y="4" width="18" height="13" rx="2.5" /><path d="M8 21h8M12 17v4" /><path d="m13.5 7.5 2 2L11 14H9v-2Z" />'));
  const more = el('button', 'icon-button small');
  more.type = 'button';
  more.title = 'Links, details and more';
  more.setAttribute('aria-label', `More about ${video.title}`);
  more.append(icon('<path d="m9 6 6 6-6 6" />'));
  more.addEventListener('click', () => void openVideo(video));
  actions.append(open, more);

  li.append(thumb(video), main, posted, actions);
  return li;
}

/**
 * Under the facts, what stands between a video and its posts, each as a word with a mark: stopped
 * early; and a superadmin's, whether its texts are in (Publish needs them) and where its file is,
 * the days it has left on the server with a bar that empties as they go (in the warning's colour,
 * and the hour, on its last day), or that it is not there and Publish will ask for it. Posted
 * everywhere, its file has left by design, and nothing is said of it. Null when there is nothing.
 */
function statusLine(video: VideoSummary): HTMLElement | null {
  const line = el('p', 'video-status');
  const say = (kind: string, text: string, title = '') => {
    const part = el('span', `state ${kind}`, text);
    if (title) part.title = title;
    line.append(part);
    return part;
  };
  if (video.stoppedEarly) say('warn', 'Stopped early', 'Stop & save ended it before the winner card had its time');
  if (admin) {
    if (video.hasTexts) say('ok', 'Texts ready');
    else say('off', 'No texts yet', 'Publish needs them: Copy what it is about, in its drawer');
    const clip = video.clip;
    if (clip) {
      const ends = new Date(clip.expiresAt);
      const left = ends.getTime() - Date.now();
      const days = Math.ceil(left / 86_400_000);
      const lastDay = left < 86_400_000;
      const today = ends.toDateString() === new Date().toDateString();
      const text = lastDay ? `File leaves ${today ? 'today' : 'tomorrow'}, ${timeFormat.format(ends)}` : `File · ${days} ${days === 1 ? 'day' : 'days'} left`;
      const part = say(lastDay ? 'warn file' : 'file', text, `On the server until ${dateFormat.format(ends)}, ${timeFormat.format(ends)}, to publish it; after that Publish asks for the file.`);
      const whole = ends.getTime() - new Date(clip.uploadedAt).getTime();
      part.style.setProperty('--left', String(whole > 0 ? Math.max(0.04, Math.min(1, left / whole)) : 1));
    } else if (!postedEverywhere(video.posts)) say('off', 'File not on the server', 'Publish asks for it: the one in your Downloads');
  }
  return line.childElementCount ? line : null;
}

/**
 * A platform's cell in a row: a tile, the platform's mark always in it, that says whether the video
 * is posted there, green with a tick (and the way to the post, once it has a link) or a dashed
 * outline, and ticks or unticks it when pressed. A superadmin's, where the video can go up there now
 * (its texts are in), holds the tick's box and mark and Publish in one outline, so his rows are no
 * taller than anyone's. Wide, the tile says Posted or Not posted under its column's name in the head
 * (`#video-head`, which stays in view); narrower, it names the platform itself.
 */
function platformCell(video: VideoSummary, platform: Platform): HTMLElement {
  const post = postOn(video, platform);
  const can = admin && !post && notPublishable(video, platform) === null;
  const cell = el('div', post ? 'post-cell is-posted' : can ? 'post-cell can-publish' : 'post-cell');
  cell.dataset.platform = platform;
  const label = el('label', 'post-tile');
  const input = el('input');
  input.type = 'checkbox';
  input.name = platform;
  input.checked = Boolean(post);
  input.setAttribute('aria-label', `Posted on ${PLATFORM_LABELS[platform]}`);
  label.append(input, el('span', 'post-box'), icon(ICONS[platform], 'post-icon'), el('span', 'post-platform', PLATFORM_LABELS[platform]), el('span', 'post-state', post ? 'Posted' : 'Not posted'));
  label.title = post ? (post.url ? `Posted on ${PLATFORM_LABELS[platform]}` : `Posted on ${PLATFORM_LABELS[platform]}; no link yet (add it in the drawer)`) : `Not on ${PLATFORM_LABELS[platform]} yet: press to mark it posted`;
  input.addEventListener('change', () => void setPosted(video, platform, input));
  cell.append(label);
  if (post?.url) {
    const go = el('a', 'post-go');
    go.href = post.url;
    go.target = '_blank';
    go.rel = 'noopener noreferrer';
    go.title = `Open it on ${PLATFORM_LABELS[platform]}`;
    go.setAttribute('aria-label', `Open “${video.title}” on ${PLATFORM_LABELS[platform]}`);
    go.append(icon('<path d="M8 16 16 8M10 8h6v6" />'));
    label.append(go);
  }
  if (can) cell.append(publishButton(video, platform, 'Publish'));
  return cell;
}

/**
 * The row's last cell: All, ticking the three at once, with how many are posted; for a superadmin,
 * where the video can go up somewhere now, with Publish all beside it in one outline.
 */
function allCell(video: VideoSummary): HTMLElement {
  const can = admin && PUBLISHES.some((p) => !postOn(video, p) && notPublishable(video, p) === null);
  const cell = el('div', can ? 'post-cell all-cell can-publish' : 'post-cell all-cell');
  cell.append(allCheck(video), ...(can ? [publishButton(video, 'all', 'Publish all', 'publish-button publish-all')] : []));
  return cell;
}

/**
 * Redraws a video's row where it is (the filter applies again on the next search, filter or sort),
 * the totals, and the drawer's line for the platform that changed when it shows that video. Only
 * that line: a link half typed in another stays as it is.
 */
function refresh(video: VideoSummary, changed?: Platform): { row: HTMLElement | null; line: HTMLElement | null } {
  const old = document.querySelector(`.video-row[data-id="${video.id}"]`);
  const fresh = old ? row(video) : null;
  if (old && fresh) old.replaceWith(fresh);
  renderSummary();
  const oldLine = current === video && changed ? document.querySelector(`#video-platforms [data-platform="${changed}"]`) : null;
  const line = oldLine && changed ? platformLine(video, changed) : null;
  if (oldLine && line) oldLine.replaceWith(line);
  return { row: fresh, line };
}

/** A platform's tick: posted there or not. The link, when there is one, is in the video's drawer. */
function postCheck(video: VideoSummary, platform: Platform): HTMLElement {
  const post = postOn(video, platform);
  const label = el('label', 'post-check');
  const input = el('input');
  input.type = 'checkbox';
  input.name = platform;
  input.checked = Boolean(post);
  input.setAttribute('aria-label', `Posted on ${PLATFORM_LABELS[platform]}`);
  label.append(input, el('span', '', PLATFORM_LABELS[platform]));
  label.title = post ? (post.url ? `Posted on ${PLATFORM_LABELS[platform]}` : `Posted on ${PLATFORM_LABELS[platform]}; no link yet`) : `Not on ${PLATFORM_LABELS[platform]} yet`;
  input.addEventListener('change', () => void setPosted(video, platform, input));
  return label;
}

/** Ticked: posted there, without a link. Unticked: the post goes, and its link with it (asked first). */
async function setPosted(video: VideoSummary, platform: Platform, input: HTMLInputElement): Promise<void> {
  const on = input.checked;
  const had = postOn(video, platform);
  if (!on && had?.url && !(await ask({ title: `Untick ${PLATFORM_LABELS[platform]}?`, text: 'Its link is removed too.', yes: 'Untick' }))) {
    input.checked = true;
    return;
  }
  input.disabled = true;
  try {
    if (on) {
      const { post } = await api<PostResponse>('PUT', `/api/videos/${video.id}/posts/${platform}`, {});
      setPost(video, post);
    } else {
      await api('DELETE', `/api/videos/${video.id}/posts/${platform}`);
      video.posts = video.posts.filter((p) => p.platform !== platform);
    }
    // The box was disabled while it saved, which took the focus from it: it goes back to the new one.
    const redrawn = refresh(video, platform);
    (drawer.open ? redrawn.line : redrawn.row)?.querySelector<HTMLInputElement>(`input[name="${platform}"]`)?.focus();
  } catch (err) {
    input.checked = !on;
    input.disabled = false;
    report(`${PLATFORM_LABELS[platform]} not saved: ${errorText(err)}`);
  }
}

/**
 * The row's tick for all three at once, as a select-all box: half-ticked while some are, and a
 * click then ticks the rest. Only on the row: in the drawer it would redraw every line, and a
 * link half typed in one with it.
 */
function allCheck(video: VideoSummary): HTMLElement {
  const count = PLATFORMS.filter((p) => postOn(video, p)).length;
  const label = el('label', count === PLATFORMS.length ? 'post-tile all-tile is-posted' : 'post-tile all-tile');
  const input = el('input');
  input.type = 'checkbox';
  input.name = 'all';
  input.checked = count === PLATFORMS.length;
  input.indeterminate = count > 0 && !input.checked;
  input.setAttribute('aria-label', 'Posted on all three');
  label.append(input, el('span', 'post-box'), el('span', 'post-platform', 'All'), el('span', 'post-count', `${count}/${PLATFORMS.length}`));
  label.title = input.checked ? 'Untick all three' : 'Tick all three';
  input.addEventListener('change', () => void setAllPosted(video, input));
  return label;
}

/**
 * Ticked: the platforms not ticked yet are, without a link. Unticked: every post goes, and the
 * links with them (asked first). One request per platform, side by side; one that fails leaves
 * its platform as it was and says so, the others stay saved.
 */
async function setAllPosted(video: VideoSummary, input: HTMLInputElement): Promise<void> {
  const on = input.checked;
  const links = video.posts.filter((p) => p.url).length;
  if (!on && links && !(await ask({ title: 'Untick all three?', text: `${links === 1 ? 'Its link is' : 'Their links are'} removed too.`, yes: 'Untick all' }))) {
    input.checked = true;
    return;
  }
  const changing = PLATFORMS.filter((p) => Boolean(postOn(video, p)) !== on);
  // The row's other ticks wait too, so none is clicked while its platform is saving.
  for (const box of input.closest('.posted')?.querySelectorAll('input') ?? []) box.disabled = true;
  const results = await Promise.allSettled(
    changing.map(async (platform) => {
      if (on) {
        const { post } = await api<PostResponse>('PUT', `/api/videos/${video.id}/posts/${platform}`, {});
        setPost(video, post);
      } else {
        await api('DELETE', `/api/videos/${video.id}/posts/${platform}`);
        video.posts = video.posts.filter((p) => p.platform !== platform);
      }
    }),
  );
  refresh(video).row?.querySelector<HTMLInputElement>('input[name="all"]')?.focus();
  const failed = results.flatMap((r, i) => (r.status === 'rejected' ? [[changing[i], r.reason] as const] : []));
  if (failed.length) report(`${failed.map(([p]) => PLATFORM_LABELS[p]).join(', ')} not saved: ${errorText(failed[0][1])}`);
}

// ── A video's drawer ────────────────────────────────────────────────────

const drawer = $<HTMLDialogElement>('#video');
/** The video the drawer shows; null on a paste that is still to say which. */
let current: VideoSummary | null = null;

/** Opens the drawer on a video, or (null) on a paste of texts that names its video itself. */
async function openVideo(video: VideoSummary | null): Promise<void> {
  current = video;
  $('#video-error').textContent = '';
  $('#video-foot').hidden = !video;
  $('#video-thumb').hidden = !video;
  const body = $('#video-body');
  if (!drawer.open) drawer.showModal();
  body.scrollTop = 0;
  if (!video) {
    $('#video-title').textContent = 'Paste texts';
    $('#video-what').textContent = 'The answer says which video it is for: its library id, else its file name.';
    body.replaceChildren(textsSection(null, null, null));
    return;
  }
  $('#video-title').textContent = video.title;
  $('#video-what').textContent = matchupLine(video);
  paintThumb($('#video-thumb'), video);
  $<HTMLAnchorElement>('#video-open').href = `/app?video=${video.id}`;

  const platforms = el('section', 'drawer-section');
  platforms.id = 'video-platforms';
  body.replaceChildren(platforms, factsSection(video));
  renderPlatforms(video);
  if (!admin) return;
  const texts = el('section', 'drawer-section');
  texts.append(el('h3', '', 'Texts for posting'), el('p', 'drawer-note', 'Loading…'));
  body.append(texts);
  try {
    const { video: detail } = await api<VideoResponse>('GET', `/api/videos/${video.id}`);
    if (current === video) texts.replaceWith(textsSection(video, detail.texts, detail));
  } catch (err) {
    if (current === video) texts.replaceWith(el('p', 'drawer-note', `The texts could not be loaded: ${errorText(err)}.`));
  }
}

/** Where it went up: each platform's tick, and its link, which saves on leaving the box or on Enter. */
function renderPlatforms(video: VideoSummary): void {
  const box = document.querySelector<HTMLElement>('#video-platforms');
  if (!box) return;
  const head = el('div', 'section-head');
  head.append(el('h3', '', 'Where it went up'), el('small', '', 'A link is optional'));
  box.replaceChildren(head, ...PLATFORMS.map((platform) => platformLine(video, platform)));
}

function platformLine(video: VideoSummary, platform: Platform): HTMLElement {
  const line = el('div', 'platform-line');
  line.dataset.platform = platform;
  const input = el('input');
  input.type = 'url';
  input.name = `${platform}-link`;
  input.placeholder = `${PLATFORM_LABELS[platform]} link`;
  input.spellcheck = false;
  input.value = postOn(video, platform)?.url ?? '';
  input.setAttribute('aria-label', `${PLATFORM_LABELS[platform]} link`);
  input.addEventListener('change', () => void saveLink(video, platform, input));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });
  line.append(postCheck(video, platform), input);
  const url = postOn(video, platform)?.url;
  if (url) {
    const link = el('a', 'post-link');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = `Open it on ${PLATFORM_LABELS[platform]}`;
    link.setAttribute('aria-label', link.title);
    link.append(icon('<path d="M7 17 17 7M8.5 7H17v8.5" />'));
    line.append(link);
  }
  return line;
}

/** A link saved for a platform marks it posted; an emptied box keeps the tick and drops the link. */
async function saveLink(video: VideoSummary, platform: Platform, input: HTMLInputElement): Promise<void> {
  const value = input.value.trim();
  const had = postOn(video, platform);
  if (value === (had?.url ?? '')) return;
  if (value && !parsePostLink(platform, value)) {
    input.classList.add('invalid');
    report(`That is not a link to a post on ${PLATFORM_LABELS[platform]}.`);
    return;
  }
  input.disabled = true;
  try {
    const { post } = await api<PostResponse>('PUT', `/api/videos/${video.id}/posts/${platform}`, { url: value || null });
    setPost(video, post);
    $('#video-error').textContent = '';
    refresh(video, platform);
  } catch (err) {
    input.disabled = false;
    input.classList.add('invalid');
    report(`${PLATFORM_LABELS[platform]} link not saved: ${errorText(err)}`);
  }
}

function factsSection(video: VideoSummary): HTMLElement {
  const section = el('section', 'drawer-section');
  const facts = el('dl', 'facts');
  const recorded = new Date(video.recordedAt);
  const race = video.race;
  const pairs: [string, string][] = [
    ['Recorded', `${dateFormat.format(recorded)}, ${timeFormat.format(recorded)}`],
    ['Length', `${video.videoLength} s${video.stoppedEarly ? `, stopped early at ${video.seconds.toFixed(1)} s` : ` (the file is ${video.seconds.toFixed(1)} s)`}`],
  ];
  if (race) pairs.push(['Finish', `${finishLine(video)}, ${race.leadChanges === 1 ? '1 lead change' : `${race.leadChanges} lead changes`}`]);
  const battle = video.battle;
  if (battle) {
    pairs.push(['Flags', battle.flags.map(flagName).join(', ')]);
    if (battle.winner) pairs.push(['Winner', `${finishLine(video)}${battle.out.length ? `; out first to last: ${battle.out.map(flagName).join(', ')}` : ''}`]);
  }
  const m = video.match;
  if (m) {
    pairs.push(['Match', `${sideName(m.home)} ${m.score[0]}–${m.score[1]} ${sideName(m.away)}`]);
    const minutes = (s: 'home' | 'away') => m.goals.filter((g) => g.side === s).map((g) => `${g.minute}'`).join(', ') || 'none';
    if (m.goals.length) pairs.push(['Goals', `${sideName(m.home)} ${minutes('home')}; ${sideName(m.away)} ${minutes('away')}`]);
  }
  pairs.push(['Seed', video.seed], ['File', video.fileName], ['Format', `${video.format}, BounceReel ${video.appVersion}`]);
  for (const [term, value] of pairs) {
    const dd = el('dd', '', value);
    // A superadmin's take on the server comes back down from there, should it be no longer in Downloads.
    if (term === 'File' && admin && video.clip) dd.append(' ', downloadButton(video));
    facts.append(el('dt', '', term), dd);
  }
  section.append(el('h3', '', 'Details'), facts);
  return section;
}

/** The drawer's Download: the video's file saved from the server, under its name. */
function downloadButton(video: VideoSummary): HTMLButtonElement {
  const button = el('button', 'text-copy', 'Download');
  button.type = 'button';
  button.title = 'Save its file from the server, under the name Record gave it';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await downloadClip(video.id);
      flash(`Downloading ${video.fileName}.`, 'ok');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'no_clip') {
        video.clip = null;
        refresh(video);
      }
      report(`Not downloaded: ${errorText(err)}`);
    } finally {
      button.disabled = false;
    }
  });
  return button;
}

// ── Texts for posting (a superadmin's) ──────────────────────────────────

/**
 * The drawer's texts: the video's, platform by platform, or the steps to them; then the box their
 * answer is pasted in. `detail` gives what the video is about, to copy for the skill.
 */
function textsSection(video: VideoSummary | null, texts: VideoTexts | null, detail: VideoDetail | null): HTMLElement {
  const section = el('section', 'drawer-section');
  const head = el('div', 'section-head');
  head.append(el('h3', '', 'Texts for posting'));
  if (detail) {
    const about = postPrompt(detail, savedConfig(detail.config));
    const copy = el('button', 'text-copy', 'Copy what it is about');
    copy.type = 'button';
    copy.title = 'The balls, who won and by how much, the look: for /bouncereel-post';
    copy.addEventListener('click', () => void copyText(copy, about));
    head.append(copy);
  }
  section.append(head);
  if (video && texts) {
    section.append(
      textsGroup(video, 'youtube', [
        ['Title', texts.youtube.title],
        ['Description', texts.youtube.description],
        ['Tags', texts.youtube.tags.join(', ')],
        ['Pinned comment', texts.youtube.pinnedComment],
      ]),
      textsGroup(video, 'tiktok', [
        ['Caption', texts.tiktok.caption],
        ['Pinned comment', texts.tiktok.pinnedComment],
      ]),
      textsGroup(video, 'instagram', [
        ['Caption', texts.instagram.caption],
        ['Pinned comment', texts.instagram.pinnedComment],
      ]),
    );
    const saved = new Date(texts.savedAt);
    section.append(el('p', 'drawer-note', `Saved ${dateFormat.format(saved)}, ${timeFormat.format(saved)}`));
  } else {
    const steps = el('ol', 'steps');
    steps.append(
      el('li', '', video ? 'Copy what the video is about (above).' : 'Copy what the video is about: in its drawer, or on the sheet after a take; or several at once with Copy without texts, at the top of the page.'),
      el('li', '', 'Paste it to /bouncereel-post in Claude Code.'),
      el('li', '', 'Paste its answer below, and save.'),
    );
    section.append(steps);
  }
  section.append(pasteForm(video, Boolean(texts)));
  return section;
}

function textsGroup(video: VideoSummary, platform: Platform, fields: [string, string][]): HTMLElement {
  // The platform's class gives the group its colours (console.css), so the three read apart at a glance.
  const group = el('div', `text-group ${platform}`);
  const head = el('div', 'text-group-head');
  const name = el('span', 'platform-name');
  name.append(icon(ICONS[platform]), SHOWN_AS[platform]);
  head.append(name);
  if (postOn(video, platform)) head.append(el('span', 'tag accent', 'Posted'));
  group.append(head);
  for (const [label, value] of fields) {
    if (!value) continue;
    const field = el('div', 'text-field');
    const top = el('div', 'text-field-head');
    const copy = el('button', 'text-copy', 'Copy');
    copy.type = 'button';
    copy.setAttribute('aria-label', `Copy the ${SHOWN_AS[platform]} ${label.toLowerCase()}`);
    copy.addEventListener('click', () => void copyText(copy, value));
    top.append(el('span', '', label), copy);
    field.append(top, el('p', '', value));
    group.append(field);
  }
  group.append(el('p', 'text-settings', SETTINGS[platform]));
  const box = publishBox(video, platform);
  if (box) group.append(box);
  return group;
}

// ── Publishing (a superadmin's) ─────────────────────────────────────────
//
// Publish puts a video up on YouTube or Instagram with its pasted texts (docs/video-library.md §7):
// a button under each tick of a row and under All (Publish all), and one under each platform's texts
// in the drawer. Its file is the one the studio sent up after the take while its days last; after
// that, or when it never went up, Publish asks for it first and sends it. Where a publish stands is
// kept here by video and platform, so the row's button and the drawer's line say the same, and a
// redraw of either keeps it.

/**
 * What Publish puts a video up on. YouTube and Instagram go at once; TikTok opens its posting window
 * (src/tiktok.ts), where the creator makes the choices TikTok's guidelines leave to them.
 */
const PUBLISHES: Platform[] = ['youtube', 'instagram', 'tiktok'];

/** Where each publish under way stands, by `<video id>:<platform>`: a few words for a button. */
const publishing = new Map<string, string>();
/** How the last publish of a video to a platform ended, for the drawer's line. */
const outcomes = new Map<string, { text: string; failed: boolean }>();

function keyOf(video: VideoSummary, platform: Platform): string {
  return `${video.id}:${platform}`;
}

/** Why a video cannot be published there now, or null when it can. */
function notPublishable(video: VideoSummary, platform: Platform): string | null {
  if (!PUBLISHES.includes(platform)) return `Publishing to ${SHOWN_AS[platform]} is not set up`;
  if (!video.hasTexts) return 'Paste its texts first: what is posted with it comes from them';
  return null;
}

/** The drawer's line when nothing is under way: where the video's file is. */
function fileLine(video: VideoSummary): string {
  return video.clip
    ? `Its file is on the server until ${dateFormat.format(new Date(video.clip.expiresAt))}.`
    : 'Its file is not on the server: Publish asks for it, the one in your Downloads.';
}

/** Draws a Publish button or a drawer's line as things stand. */
function paintPublish(node: HTMLElement, video: VideoSummary): void {
  const platform = node.dataset.platform as Platform | 'all';
  if (platform === 'all') {
    const todo = PUBLISHES.filter((p) => !postOn(video, p));
    const busy = todo.some((p) => publishing.has(keyOf(video, p)));
    const button = node as HTMLButtonElement;
    button.disabled = busy || !video.hasTexts || todo.length === 0;
    button.textContent = busy ? 'Publishing…' : 'Publish all';
    button.title = !video.hasTexts
      ? 'Paste its texts first'
      : `Publish it to ${todo.map((p) => SHOWN_AS[p]).join(' and ')} now${video.clip ? '' : ': it asks for the file first'}`;
    return;
  }
  const key = keyOf(video, platform);
  const state = publishing.get(key);
  if (node.dataset.kind === 'line') {
    const outcome = outcomes.get(key);
    node.textContent = state ?? outcome?.text ?? fileLine(video);
    node.classList.toggle('failed', !state && Boolean(outcome?.failed));
    return;
  }
  const button = node as HTMLButtonElement;
  const why = notPublishable(video, platform);
  button.disabled = state !== undefined || why !== null;
  button.textContent = state ?? button.dataset.label ?? 'Publish';
  button.title = why ?? `Publish it to ${SHOWN_AS[platform]} now${video.clip ? '' : ': it asks for the file first'}`;
}

/**
 * Says where a publish stands wherever it shows; null when it is over. Every button and line of the
 * video is drawn again, not only that platform's: a file sent for one is there for the others too.
 */
function say(video: VideoSummary, platform: Platform, text: string | null): void {
  const key = keyOf(video, platform);
  if (text === null) publishing.delete(key);
  else publishing.set(key, text);
  for (const node of document.querySelectorAll<HTMLElement>(`[data-publish^="${video.id}:"]`)) paintPublish(node, video);
}

/** A Publish button: under a row's tick (`label` "Publish") or All ("Publish all"), or in the drawer. */
function publishButton(video: VideoSummary, platform: Platform | 'all', label: string, className = 'publish-button'): HTMLButtonElement {
  const button = el('button', className);
  button.type = 'button';
  button.dataset.label = label;
  button.dataset.platform = platform;
  button.dataset.publish = `${video.id}:${platform}`;
  button.setAttribute('aria-label', platform === 'all' ? `Publish “${video.title}” everywhere it is not yet` : `Publish “${video.title}” to ${SHOWN_AS[platform]}`);
  paintPublish(button, video);
  button.addEventListener('click', () => void publish(video, platform === 'all' ? PUBLISHES : [platform]));
  return button;
}

/**
 * Under a platform's texts in the drawer: where its file is and Publish, or once it is up there,
 * how its publish ended and the way to the post. Null when there is nothing to say.
 */
function publishBox(video: VideoSummary, platform: Platform): HTMLElement | null {
  const posted = postOn(video, platform);
  const outcome = outcomes.get(keyOf(video, platform));
  if (!PUBLISHES.includes(platform) || (posted && !outcome)) return null;
  const box = el('div', 'publish');
  box.dataset.box = keyOf(video, platform);
  const foot = el('div', 'publish-foot');
  const line = el('p', 'publish-line');
  line.dataset.kind = 'line';
  line.dataset.platform = platform;
  line.dataset.publish = keyOf(video, platform);
  line.setAttribute('aria-live', 'polite');
  paintPublish(line, video);
  foot.append(line);
  if (!posted) foot.append(publishButton(video, platform, `Publish to ${SHOWN_AS[platform]}`, 'button small'));
  else if (posted.url) {
    const open = el('a', 'button small ghost', `Open on ${PLATFORM_LABELS[platform]}`);
    open.href = posted.url;
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    foot.append(open);
  }
  box.append(foot);
  return box;
}

/** The drawer's box for a platform, drawn again once its publish has ended, when the drawer shows that video. */
function redrawBox(video: VideoSummary, platform: Platform): void {
  if (!drawer.open || current !== video) return;
  const old = document.querySelector(`[data-box="${keyOf(video, platform)}"]`);
  const fresh = publishBox(video, platform);
  if (old && fresh) old.replaceWith(fresh);
  const head = fresh?.closest('.text-group')?.querySelector('.text-group-head');
  if (head && postOn(video, platform) && !head.querySelector('.tag')) head.append(el('span', 'tag accent', 'Posted'));
}

/** The video's file from the disk; asked for inside the click, where a file picker may open. */
function chooseFile(video: VideoSummary): Promise<File | null> {
  return new Promise((resolve) => {
    const input = el('input');
    input.type = 'file';
    input.accept = 'video/mp4';
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.addEventListener(
      'change',
      () => {
        const file = input.files?.[0] ?? null;
        if (!file || file.name === video.fileName) return resolve(file);
        void ask({ title: 'Use this file?', text: `It is “${file.name}”, not “${video.fileName}”.`, yes: 'Use it', no: 'Not this one' }).then((yes) => resolve(yes ? file : null));
      },
      { once: true },
    );
    input.click();
  });
}

/**
 * Publishes a video to each of `platforms` it is not on yet, asked once: its file first when it is
 * not on the server, then each platform side by side. One that fails says so and leaves the others.
 */
async function publish(video: VideoSummary, platforms: Platform[]): Promise<void> {
  const todo = platforms.filter((p) => notPublishable(video, p) === null && !postOn(video, p) && !publishing.has(keyOf(video, p)));
  if (!todo.length) return;
  // TikTok asks in its own window, after the file is up; the others are asked here, once.
  const tiktok = todo.includes('tiktok');
  const auto = todo.filter((p) => p !== 'tiktok');
  const file = video.clip ? null : await chooseFile(video);
  if (!video.clip && !file) return;
  const after = tiktok ? ' TikTok opens its own window after.' : '';
  if (auto.length && !(await ask({ title: `Publish “${video.title}”?`, text: `It goes up on ${auto.map((p) => SHOWN_AS[p]).join(' and ')} at once, with its texts.${after}`, yes: 'Publish' }))) return;
  for (const p of todo) {
    outcomes.delete(keyOf(video, p));
    say(video, p, file ? 'Sending…' : 'Starting…');
  }
  if (file) {
    try {
      video.clip = await uploadClip(video.id, file, (f) => {
        for (const p of todo) say(video, p, `Sending ${Math.round(f * 100)}%`);
      });
      refresh(video);
    } catch (err) {
      for (const p of todo) ended(video, p, `Not published: the file did not go up (${errorText(err)}).`, true);
      return;
    }
  }
  if (tiktok) {
    say(video, 'tiktok', null);
    void openTikTok(video, (post, note) => tiktokDone(video, post, note));
  }
  await Promise.all(auto.map((p) => publishOne(video, p)));
}

/**
 * Records a video's post on the page. Posted on every platform, its file has left the server
 * (shared/api.ts postedEverywhere, deleted by the Worker the same moment), so the page forgets it
 * too and the row stops saying it is on the server.
 */
function setPost(video: VideoSummary, post: Post): void {
  video.posts = [...video.posts.filter((p) => p.platform !== post.platform), post];
  if (postedEverywhere(video.posts)) video.clip = null;
}

/** What the TikTok window reports: a post (its tick, then its link when TikTok gives it), a draft in the inbox, or why not. */
function tiktokDone(video: VideoSummary, post: Post | null, note: string): void {
  if (post) {
    setPost(video, post);
    refresh(video, 'tiktok');
  }
  ended(video, 'tiktok', note, note.startsWith('Not posted'));
}

/** How a publish ended: said in the drawer's line (and its box drawn again), or in the toast when the drawer is elsewhere. */
function ended(video: VideoSummary, platform: Platform, text: string, failed: boolean): void {
  outcomes.set(keyOf(video, platform), { text, failed });
  say(video, platform, null);
  redrawBox(video, platform);
  if (drawer.open && current === video) return;
  // Publish all ends twice, a few seconds apart: the second joins the first while it shows.
  const toast = $('#toast');
  const showing = !toast.hidden && toast.dataset.publish === String(video.id);
  const kind = failed || (showing && toast.dataset.kind === 'error') ? 'error' : 'ok';
  flash(`${showing ? `${toast.textContent} ` : ''}${SHOWN_AS[platform]}: ${text}`, kind);
  toast.dataset.publish = String(video.id);
}

async function publishOne(video: VideoSummary, platform: Platform): Promise<void> {
  try {
    const { post, note } = platform === 'youtube' ? await toYoutube(video) : await toInstagram(video);
    setPost(video, post);
    refresh(video, platform);
    ended(video, platform, note, false);
  } catch (err) {
    // A file whose days ran out since the page loaded: the next Publish asks for it.
    if (err instanceof ApiError && err.code === 'no_clip') video.clip = null;
    ended(video, platform, `Not published: ${errorText(err)}.`, true);
  }
}

/** What happened to the pinned comment, after "Published.": apps cannot pin one. */
function commentNote(commented: boolean | null, where: string): string {
  if (commented === null) return '';
  return commented ? ` Its comment is under it: pin it in ${where}.` : ' Its comment did not go up: post it by hand.';
}

/**
 * YouTube answers with the video once its bytes are in; then, once it has processed it, the server
 * sets the first frame as its thumbnail, which the page asks for every few seconds. The video is up
 * either way: a thumbnail that is not set only says so.
 */
async function toYoutube(video: VideoSummary): Promise<{ post: Post; note: string }> {
  say(video, 'youtube', 'Publishing…');
  const answer = await api<YoutubeResponse>('POST', `/api/admin/videos/${video.id}/youtube`);
  const first =
    answer.privacy === 'public' ? 'Published.' : `YouTube put it up as ${answer.privacy}: make it public in YouTube Studio.`;
  let thumbnail = ' Its first frame was not on the server: set the thumbnail in YouTube Studio.';
  if (answer.thumbnail) {
    say(video, 'youtube', 'Thumbnail…');
    thumbnail = await youtubeThumbnail(video);
  }
  return { post: answer.post, note: first + thumbnail + commentNote(answer.commented, 'YouTube Studio') };
}

/** Asks until YouTube has processed the Short and the first frame is its thumbnail: ten minutes at most. */
async function youtubeThumbnail(video: VideoSummary): Promise<string> {
  const until = Date.now() + 10 * 60_000;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    try {
      const answer = await api<ThumbnailResponse>('POST', `/api/admin/videos/${video.id}/youtube/thumbnail`);
      if (answer.state === 'set') return ' The first frame is its thumbnail.';
      if (answer.state === 'failed') return ` Thumbnail not set (${answer.message.replace(/\.$/, '')}): set it in YouTube Studio.`;
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) continue;
      return ` Thumbnail not set (${errorText(err)}): set it in YouTube Studio.`;
    }
  }
  return ' YouTube took more than ten minutes to process it, so the thumbnail was not set: set it in YouTube Studio.';
}

/**
 * Handed over, then asked every few seconds whether Instagram has prepared it; the server publishes
 * it the moment it has. Ten minutes at most: a Reel not ready by then was never published, and
 * Publish starts over.
 */
async function toInstagram(video: VideoSummary): Promise<{ post: Post; note: string }> {
  say(video, 'instagram', 'Handing over…');
  const { container } = await api<ReelResponse>('POST', `/api/admin/videos/${video.id}/instagram`);
  say(video, 'instagram', 'Preparing…');
  const until = Date.now() + 10 * 60_000;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    let answer: ReelCheckResponse;
    try {
      answer = await api<ReelCheckResponse>('POST', `/api/admin/videos/${video.id}/instagram/check`, { container });
    } catch (err) {
      // A dropped connection is asked again; anything the server says is the answer.
      if (err instanceof ApiError && err.status === 0) continue;
      throw err;
    }
    if (answer.state === 'published') return { post: answer.post, note: 'Published.' + commentNote(answer.commented, 'the Instagram app') };
    if (answer.state === 'failed') throw new Error(answer.message.replace(/\.$/, ''));
  }
  throw new Error('Instagram took more than ten minutes to prepare it, so it was not published. Try again');
}

/** Onto the clipboard, the button saying so: the drawer covers the page's toast. */
async function copyText(button: HTMLButtonElement, text: string): Promise<void> {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Not copied';
  }
  window.setTimeout(() => (button.textContent = label), 2000);
}

// ── Several videos' texts at once ───────────────────────────────────────
//
// Copy N without texts (beside Paste texts) gives what the newest videos with no texts are about,
// one after another, for /bouncereel-post, which answers with a list of texts; Paste texts takes the
// list whole and saves each with its video (docs/video-library.md §6).

/**
 * How many go in one copy. The skill writes each video's posts with care, a different angle from
 * the one before, and looks at each thumbnail: twenty keep its answer one paste long and its angles
 * apart. The rest come in the next copy, once these have their texts.
 */
const BATCH = 20;

/** The videos still waiting for texts: none yet and not posted everywhere (one posted by hand on all three needs none), newest first. */
function untexted(): VideoSummary[] {
  return videos
    .filter((v) => !v.hasTexts && PLATFORMS.some((p) => !postOn(v, p)))
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
}

function paintCopyUntexted(): void {
  if (HOSTED) return;
  const button = $<HTMLButtonElement>('#copy-untexted');
  const waiting = admin ? untexted().length : 0;
  button.hidden = waiting === 0;
  if (button.disabled) return;
  const batch = Math.min(waiting, BATCH);
  $('#copy-untexted-label').textContent = `Copy ${batch} without texts`;
  button.title =
    waiting > BATCH
      ? `What the ${BATCH} newest of the ${waiting} videos without texts are about, for /bouncereel-post; the rest in the next copy`
      : `What ${batch === 1 ? 'the video' : `the ${batch} videos`} without texts ${batch === 1 ? 'is' : 'are'} about, for /bouncereel-post`;
}

/**
 * Copies what the batch is about, each video as its drawer's Copy gives it, a line of dashes
 * between them. The clipboard is asked at once, with the text to follow, since a browser lets a
 * page write to it only straight after a click, and the videos' details are read first.
 */
async function copyUntexted(): Promise<void> {
  const button = $<HTMLButtonElement>('#copy-untexted');
  const label = $('#copy-untexted-label');
  const batch = untexted().slice(0, BATCH);
  if (!batch.length) return;
  const text = Promise.all(batch.map(async (v) => {
    const { video: detail } = await api<VideoResponse>('GET', `/api/videos/${v.id}`);
    return postPrompt(detail, savedConfig(detail.config));
  })).then((blocks) => blocks.join('\n\n---\n\n'));
  button.disabled = true;
  label.textContent = 'Copying…';
  try {
    // A browser that takes no text still to come is given it once it is there.
    const later = () => text.then((t) => navigator.clipboard.writeText(t));
    if (typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]).catch(async (err: unknown) => {
        await text; // a detail that did not load is the error to show, not the clipboard's
        await later().catch(() => Promise.reject(err));
      });
    } else {
      await later();
    }
    flash(`Copied what ${batch.length === 1 ? '1 video is' : `${batch.length} videos are`} about: paste it to /bouncereel-post, then its answer in Paste texts.`, 'ok');
  } catch (err) {
    report(`Not copied: ${errorText(err)}`);
  } finally {
    button.disabled = false;
    paintCopyUntexted();
  }
}

// Download (beside Copy without texts): the recordings whose file is on the server, to check the
// ones wanted and save them from there one after another (src/ui/ask.ts pickMany, src/clip.ts
// downloadClips): the takes no longer in Downloads.

/** The videos whose file is on the server, newest first, as the list shows them. */
function onServer(): VideoSummary[] {
  return videos.filter((v) => v.clip).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
}

function paintDownloadAll(): void {
  if (HOSTED) return;
  const button = $<HTMLButtonElement>('#download-all');
  const held = admin ? onServer().length : 0;
  button.hidden = held === 0;
  if (button.disabled) return;
  $('#download-all-label').textContent = 'Download';
  button.title = `Choose which of the ${held === 1 ? 'file' : `${held} files`} on the server to save`;
}

/** "5 Dec, 9 MB, on YouTube and Instagram": what tells one recording from another in the list. */
function pickDetail(video: VideoSummary): string {
  const on = PLATFORMS.filter((p) => postOn(video, p)).map((p) => PLATFORM_LABELS[p]);
  const where = on.length ? `on ${on.length > 1 ? `${on.slice(0, -1).join(', ')} and ${on.at(-1)}` : on[0]}` : 'not posted yet';
  return `${dayFormat.format(new Date(video.recordedAt))}, ${Math.max(1, Math.round((video.clip?.bytes ?? 0) / 1e6))} MB, ${where}`;
}

async function downloadAll(): Promise<void> {
  const button = $<HTMLButtonElement>('#download-all');
  const label = $('#download-all-label');
  const list = onServer();
  if (!list.length) return;
  const ids = await pickMany({
    title: 'Download from the server',
    text: 'Check the recordings to save. Each goes to your Downloads under the name Record gave it.',
    items: list.map((v) => ({ id: v.id, label: v.title, detail: pickDetail(v), image: `/api/admin/videos/${v.id}/clip/cover` })),
    yes: (n) => (n ? `Download ${n}` : 'Download'),
  });
  if (!ids.length) return;
  button.disabled = true;
  const missed: string[] = [];
  try {
    const saved = await downloadClips(ids, (done, all, failed) => {
      label.textContent = `Downloading ${done} of ${all}…`;
      if (failed !== null) {
        const video = list.find((v) => v.id === failed);
        if (video) {
          missed.push(video.title);
          video.clip = null;
          refresh(video);
        }
      }
    });
    if (missed.length) report(`${saved} downloaded; not on the server any more: ${missed.join(', ')}.`);
    else flash(`${saved === 1 ? '1 file' : `${saved} files`} on the way to your Downloads${saved > 1 ? '. If Chrome asks about several downloads, allow it' : ''}.`, 'ok');
  } finally {
    button.disabled = false;
    paintDownloadAll();
  }
}

function pasteForm(video: VideoSummary | null, replacing: boolean): HTMLFormElement {
  const form = el('form', 'paste-form');
  form.noValidate = true;
  const label = el('label', '', replacing ? 'Paste new texts to replace these' : 'Paste the bouncereel-post answer');
  const area = el('textarea');
  area.id = 'texts-paste';
  area.name = 'texts';
  area.rows = replacing ? 3 : 6;
  area.spellcheck = false;
  area.placeholder = '{ "video": 12, "youtube": { … }, "tiktok": { … }, "instagram": { … } }, or a list of them';
  label.htmlFor = area.id;
  const error = el('p', 'paste-error');
  error.setAttribute('role', 'alert');
  const save = el('button', 'button small', 'Save texts');
  save.type = 'submit';
  const foot = el('div', 'paste-foot');
  foot.append(error, save);
  form.append(label, area, foot);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void saveTexts(video, area, error, save);
  });
  return form;
}

/**
 * A pasted answer, checked here as the Worker will check it (shared/texts.ts), then stored with
 * its video: the drawer's, else the one the answer names, which must then be in the library.
 */
async function saveTexts(target: VideoSummary | null, area: HTMLTextAreaElement, error: HTMLElement, save: HTMLButtonElement): Promise<void> {
  let pasted: unknown;
  let texts: PostTexts;
  try {
    pasted = readPasted(area.value);
    // Several videos' texts, the skill's answer to Copy N without texts: each to the video it names.
    if (Array.isArray(pasted)) return void (await saveMany(pasted, error, save));
    texts = parseTexts(pasted);
  } catch (err) {
    error.textContent = errorText(err);
    return;
  }
  const named = textsTarget(pasted);
  const name = named.id !== null ? `video ${named.id}` : named.file;
  const video = target ?? (named.id !== null ? videos.find((v) => v.id === named.id) : videos.find((v) => v.fileName === named.file));
  if (!video) {
    error.textContent = name ? `There is no ${name} in your library.` : 'The answer does not say which video it is for: open the video and paste it there.';
    return;
  }
  const fits = named.id !== null ? named.id === video.id : !named.file || named.file === video.fileName;
  if (!fits) {
    error.textContent = `These texts are for ${name}, not “${video.title}”.`;
    return;
  }
  save.disabled = true;
  try {
    await api<TextsResponse>('PUT', `/api/admin/videos/${video.id}/texts`, texts);
    video.hasTexts = true;
    refresh(video);
    await openVideo(video);
  } catch (err) {
    error.textContent = `Not saved: ${errorText(err)}`;
    save.disabled = false;
  }
}

/**
 * A list of texts, each checked as one is and saved with the video it names, wherever it was
 * pasted. The ones that pass are saved even when others do not, and the note says which did not
 * and why: pasting the list again only saves the same texts again.
 */
async function saveMany(items: unknown[], error: HTMLElement, save: HTMLButtonElement): Promise<void> {
  const ready: { video: VideoSummary; texts: PostTexts }[] = [];
  const problems: string[] = [];
  items.forEach((item, i) => {
    const named = textsTarget(item);
    const name = named.id !== null ? `Video ${named.id}` : (named.file ?? `Answer ${i + 1}`);
    try {
      const texts = parseTexts(item);
      const video = named.id !== null ? videos.find((v) => v.id === named.id) : named.file ? videos.find((v) => v.fileName === named.file) : undefined;
      if (!video) throw new Error(named.id === null && !named.file ? 'it does not say which video it is for' : 'it is not in your library');
      ready.push({ video, texts });
    } catch (err) {
      problems.push(`${name}: ${errorText(err).replace(/\.$/, '')}.`);
    }
  });
  if (!items.length) problems.push('The list is empty.');
  save.disabled = true;
  let saved = 0;
  for (const { video, texts } of ready) {
    try {
      await api<TextsResponse>('PUT', `/api/admin/videos/${video.id}/texts`, texts);
      video.hasTexts = true;
      refresh(video);
      saved++;
    } catch (err) {
      problems.push(`“${video.title}”: not saved, ${errorText(err).replace(/\.$/, '')}.`);
    }
  }
  save.disabled = false;
  const done = `Texts saved for ${saved === 1 ? '1 video' : `${saved} videos`}`;
  if (problems.length) {
    error.textContent = `${saved ? `${done}; not` : 'Not'} for these: ${problems.join(' ')}`;
    return;
  }
  drawer.close();
  flash(`${done}.`, 'ok');
}

async function deleteVideo(video: VideoSummary): Promise<void> {
  if (!(await ask({ title: `Delete “${video.title}”?`, text: `Its ticks and links go with it${video.clip ? ', and its copy on the server' : ''}. The file in your Downloads stays.`, yes: 'Delete', danger: true }))) return;
  try {
    await api('DELETE', `/api/videos/${video.id}`);
    videos = videos.filter((v) => v !== video);
    drawer.close();
    renderSummary();
    renderList();
    flash(`Deleted “${video.title}”.`, 'ok');
  } catch (err) {
    report(`Not deleted: ${errorText(err)}`);
  }
}

// ── Start ───────────────────────────────────────────────────────────────

async function load(account: AccountResponse): Promise<void> {
  limit = account.library.limit;
  day = account.day;
  // A plan preview shows the page an account on the plan sees: no texts for posting.
  admin = superadminView(account);
  $('#paste-texts').hidden = !admin;
  // Recordings whose save failed earlier go in first, so the list has them.
  const added = await retryPending(account);
  if (added) flash(`${added} earlier recording${added === 1 ? '' : 's'} added to Videos`, 'ok');
  try {
    videos = (await api<VideosResponse>('GET', '/api/videos')).videos;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) toLogin();
    const empty = $('#empty');
    empty.hidden = false;
    empty.textContent = `Videos could not be loaded: ${errorText(err)}.`;
    return;
  }
  renderSummary();
  renderHead();
  renderList();
  // A superadmin's real pictures for Goal Rush, for the thumbnails: the list again once they are known.
  if (admin) void loadSideIndex().then(() => renderList());
}

/**
 * Over a wide list, the platforms named once over their columns (console.css hides it narrower, where
 * each tile names its own). It sticks under the top bar while the list scrolls: the bar's height is
 * kept on the page as --head-top. A superadmin's list has a wider All, for Publish all.
 */
function renderHead(): void {
  const head = $('#video-head');
  head.closest('.video-card')?.classList.toggle('admin', admin);
  const bar = document.querySelector<HTMLElement>('.console-top');
  if (bar) new ResizeObserver(() => document.documentElement.style.setProperty('--head-top', `${bar.offsetHeight}px`)).observe(bar);
  const name = (text: string, paths?: string) => {
    const cell = el('span', 'video-head-cell');
    if (paths) cell.append(icon(paths));
    cell.append(text);
    return cell;
  };
  const platforms = el('span', 'video-head-posts');
  platforms.append(...PLATFORMS.map((p) => name(PLATFORM_LABELS[p], ICONS[p])), name('All'));
  head.replaceChildren(el('span', 'video-head-cell video-head-video', 'Video'), platforms);
  head.hidden = false;
}

/** The games whose statistics are folded away, by their section's id: kept in this browser, as the theme is. */
const FOLDED_KEY = 'bouncereel:stats-folded:v1';

/**
 * Each game's name folds its statistics away and back. Only its board is hidden, never the
 * section, which the renderers show or hide by whether the game has videos, so a redraw keeps it.
 */
function bindFolds(): void {
  // Until the account folds or opens one in this browser, a phone starts with every game folded: its
  // list comes first, and three boards of rows under it would be screens of scrolling to get past.
  let folded: string[] = matchMedia('(max-width: 760px)').matches ? ['race-stats', 'clash-stats', 'rush-stats'] : [];
  try {
    const stored = localStorage.getItem(FOLDED_KEY);
    const saved: unknown = stored === null ? folded : JSON.parse(stored);
    if (Array.isArray(saved)) folded = saved.filter((id): id is string => typeof id === 'string');
  } catch {
    // Storage unavailable: every game starts as the screen's width has it.
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('.game-stats-toggle')) {
    const section = button.closest<HTMLElement>('.game-stats');
    const board = document.getElementById(button.getAttribute('aria-controls') ?? '');
    if (!section || !board) continue;
    const show = (open: boolean) => {
      button.setAttribute('aria-expanded', String(open));
      board.hidden = !open;
      section.classList.toggle('folded', !open);
    };
    show(!folded.includes(section.id));
    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') !== 'true';
      show(open);
      folded = open ? folded.filter((id) => id !== section.id) : [...folded, section.id];
      try {
        localStorage.setItem(FOLDED_KEY, JSON.stringify(folded));
      } catch {
        // Storage unavailable: it stays as clicked until the page loads again.
      }
    });
  }
}

/** Back from TikTok's consent page (worker/routes/tiktok.ts): what happened, said once, the address cleaned. */
function tiktokReturn(): void {
  const params = new URLSearchParams(location.search);
  const what = params.get('tiktok');
  if (!what) return;
  const [message, kind] = TIKTOK_RETURNS[what] ?? TIKTOK_RETURNS.failed;
  flash(message, kind);
  params.delete('tiktok');
  history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`);
}

// The drawer's own bindings, on the Videos page and hosted alike.
$('#video-close').addEventListener('click', () => drawer.close());
$('#video-delete').addEventListener('click', () => current && void deleteVideo(current));
// Its parts fill it edge to edge, so a click on the drawer itself is one on the backdrop.
drawer.addEventListener('click', (event) => {
  if (event.target === drawer) drawer.close();
});
drawer.addEventListener('close', () => {
  current = null;
  if (HOSTED) document.dispatchEvent(new CustomEvent('video-drawer-closed'));
});

if (HOSTED) {
  // The account says whether its texts and Publish show (a superadmin, not previewing a plan); the
  // list is the account's videos, which a paste of texts and Publish read. A video the list does not
  // have yet (recorded since it loaded) is looked for once more.
  const ready = loadAccount().then(async (account) => {
    admin = superadminView(account);
    videos = (await api<VideosResponse>('GET', '/api/videos')).videos;
    if (admin) await loadSideIndex();
  });
  document.addEventListener('open-video', (event) => {
    const id = (event as CustomEvent<number>).detail;
    void ready.then(async () => {
      let video = videos.find((v) => v.id === id);
      if (!video) {
        videos = (await api<VideosResponse>('GET', '/api/videos')).videos;
        video = videos.find((v) => v.id === id);
      }
      if (video) await openVideo(video);
      else flash('That video is no longer in the library.', 'error');
    });
  });
} else {
  bindThemeToggle($('#theme'));
  bindFolds();
  tiktokReturn();
  $('#paste-texts').addEventListener('click', () => void openVideo(null));
  $('#copy-untexted').addEventListener('click', () => void copyUntexted());
  $('#download-all').addEventListener('click', () => void downloadAll());
  $('#search').addEventListener('input', renderList);
  $('#show').addEventListener('change', renderList);
  $('#sort').addEventListener('change', renderList);
  void loadAccount().then((account) => {
    bindAccountChrome(account);
    return load(account);
  });
  // Support gave more or changed the plan (src/inbox.ts): the totals and what fits follow at once.
  document.addEventListener('account-changed', () => void loadAccount().then(load));
}
