import { scheduleProblem, type Schedule } from '../shared/schedule.ts';
import { CLIP_DAYS_MAX, CLIP_DAYS_MIN, EXTRA_MAX, FLAG_CODE, MAIL_KINDS, PLATFORMS, SIDE_ID, type Extras, type MailKind, type BattleSummary, type MatchSummary, type MergeSummary, type NewVideo, type Platform, type RaceSide, type RaceSummary } from '../shared/api.ts';
import { HttpError } from './lib/http.ts';

// Request bodies and path parameters, checked before anything touches D1. Each failure is a
// 400 with `invalid_<field>`; the page never sends one, so a 400 means a bug or a hand-made
// request, and the message says which field.

/** A config is a few kilobytes; this leaves room for a long opening script. */
const MAX_CONFIG_BYTES = 64 * 1024;

function invalid(field: string, message: string): HttpError {
  return new HttpError(400, `invalid_${field.replace(/\W+/g, '_')}`, `${field} ${message}.`);
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw invalid(field, `must be text of 1 to ${max} characters`);
  return value.trim();
}

function number(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw invalid(field, `must be a number from ${min} to ${max}`);
  return value;
}

function integer(value: unknown, field: string, min: number, max: number): number {
  const n = number(value, field, min, max);
  if (!Number.isInteger(n)) throw invalid(field, 'must be a whole number');
  return n;
}

function object(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid(field, 'must be an object');
  return value as Record<string, unknown>;
}

function side(value: unknown, field: string): RaceSide {
  const o = object(value, field);
  return {
    name: text(o.name, `${field}.name`, 100),
    sequence: text(o.sequence, `${field}.sequence`, 40),
    special: text(o.special, `${field}.special`, 40),
  };
}

function race(value: unknown): RaceSummary {
  const o = object(value, 'race');
  if (o.winner !== 'a' && o.winner !== 'b' && o.winner !== null) throw invalid('race.winner', "must be 'a', 'b' or null");
  return {
    a: side(o.a, 'race.a'),
    b: side(o.b, 'race.b'),
    winner: o.winner,
    margin: o.margin === null ? null : number(o.margin, 'race.margin', 0, 100_000),
    leadChanges: integer(o.leadChanges, 'race.leadChanges', 0, 100_000),
  };
}

/** A list of flag codes, each once; `within` limits them to those flags. */
function flags(value: unknown, field: string, min: number, max: number, within?: string[]): string[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw invalid(field, `must list ${min} to ${max} flags`);
  for (const code of value) {
    if (typeof code !== 'string' || !FLAG_CODE.test(code) || (within && !within.includes(code))) throw invalid(field, 'must hold flag codes of this battle');
  }
  if (new Set(value).size !== value.length) throw invalid(field, 'must name each flag once');
  return value as string[];
}

/** 2 to 12 flags (src/sim/battle.ts MIN_FLAGS, MAX_FLAGS); the winner and those out among them. */
function battle(value: unknown): BattleSummary {
  const o = object(value, 'battle');
  const list = flags(o.flags, 'battle.flags', 2, 12);
  if (o.winner !== null && !(typeof o.winner === 'string' && list.includes(o.winner))) throw invalid('battle.winner', 'must be one of the flags, or null');
  return { flags: list, winner: o.winner, out: flags(o.out, 'battle.out', 0, list.length - 1, list) };
}

/** A Goal Rush's sides by id, two different ones of one kind; its score, the winner and every goal. */
function match(value: unknown): MatchSummary {
  const o = object(value, 'match');
  if (o.mode !== 'clubs' && o.mode !== 'players') throw invalid('match.mode', "must be 'clubs' or 'players'");
  const id = (v: unknown, field: string) => {
    if (typeof v !== 'string' || v.length > 60 || !SIDE_ID.test(v)) throw invalid(field, 'must be a club or a player id');
    return v;
  };
  const home = id(o.home, 'match.home');
  const away = id(o.away, 'match.away');
  if (home === away) throw invalid('match.away', 'must not be the home side');
  if (!Array.isArray(o.score) || o.score.length !== 2) throw invalid('match.score', 'must be two numbers');
  const score: [number, number] = [integer(o.score[0], 'match.score', 0, 500), integer(o.score[1], 'match.score', 0, 500)];
  if (o.winner !== 'home' && o.winner !== 'away' && o.winner !== null) throw invalid('match.winner', "must be 'home', 'away' or null");
  if (!Array.isArray(o.goals) || o.goals.length !== score[0] + score[1]) throw invalid('match.goals', 'must list every goal of the score');
  const goals = o.goals.map((g, i): MatchSummary['goals'][number] => {
    const goal = object(g, `match.goals[${i}]`);
    if (goal.side !== 'home' && goal.side !== 'away') throw invalid(`match.goals[${i}].side`, "must be 'home' or 'away'");
    return { side: goal.side, minute: integer(goal.minute, `match.goals[${i}].minute`, 1, 1000) };
  });
  return { mode: o.mode, home, away, score, winner: o.winner, goals };
}

/** A Mega Merge's set by id (src/merge/sets.ts), how many drops, and whether the final form came. */
function merge(value: unknown): MergeSummary {
  const o = object(value, 'merge');
  if (typeof o.set !== 'string' || o.set.length > 40 || !SIDE_ID.test(o.set)) throw invalid('merge.set', 'must be a set id');
  if (typeof o.reached !== 'boolean') throw invalid('merge.reached', 'must be true or false');
  return { set: o.set, drops: integer(o.drops, 'merge.drops', 0, 100_000), score: integer(o.score, 'merge.score', 0, 1_000_000_000), reached: o.reached };
}

/** POST /api/videos */
export function parseNewVideo(body: Record<string, unknown>): NewVideo {
  if (body.game !== 'ball-race' && body.game !== 'arena-clash' && body.game !== 'goal-rush' && body.game !== 'mega-merge') {
    throw invalid('game', "must be 'ball-race', 'arena-clash', 'goal-rush' or 'mega-merge'");
  }
  const recordedAt = text(body.recordedAt, 'recordedAt', 40);
  if (Number.isNaN(Date.parse(recordedAt))) throw invalid('recordedAt', 'must be an ISO 8601 time');
  if (typeof body.stoppedEarly !== 'boolean') throw invalid('stoppedEarly', 'must be true or false');
  const config = object(body.config, 'config');
  if (JSON.stringify(config).length > MAX_CONFIG_BYTES) throw invalid('config', `must be under ${MAX_CONFIG_BYTES / 1024} KB`);
  const common = {
    recordedAt: new Date(recordedAt).toISOString(),
    title: text(body.title, 'title', 200),
    fileName: text(body.fileName, 'fileName', 300),
    format: text(body.format, 'format', 100),
    seconds: number(body.seconds, 'seconds', 0, 3600),
    stoppedEarly: body.stoppedEarly,
    videoLength: integer(body.videoLength, 'videoLength', 1, 3600),
    seed: text(body.seed, 'seed', 200),
    appVersion: text(body.appVersion, 'appVersion', 40),
    config,
  };
  if (body.game === 'goal-rush') return { ...common, game: 'goal-rush', match: match(body.match) };
  if (body.game === 'mega-merge') return { ...common, game: 'mega-merge', merge: merge(body.merge) };
  return body.game === 'arena-clash' ? { ...common, game: 'arena-clash', battle: battle(body.battle) } : { ...common, game: 'ball-race', race: race(body.race) };
}

/** The `:id` of a route; the pattern already allows only digits. */
export function videoId(params: Record<string, string | undefined>): number {
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw invalid('id', 'must be a video id');
  return id;
}

/** The `:platform` of a route. */
export function platformParam(params: Record<string, string | undefined>): Platform {
  const platform = PLATFORMS.find((p) => p === params.platform);
  if (!platform) throw new HttpError(404, 'not_found', `No platform called ${params.platform}: use ${PLATFORMS.join(', ')}.`);
  return platform;
}

// ── A video's file, and Instagram ───────────────────────────────────────────

/** R2's id for an upload in parts: an opaque token, a few hundred characters at most. */
function uploadIdValue(value: unknown): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 1024 || /[\u0000-\u001f\s]/.test(value)) throw invalid('uploadId', 'must be the id the upload started with');
  return value;
}

/** The `:part` of a clip's upload, and the `upload` in its address. */
export function clipPart(params: Record<string, string | undefined>, url: URL, maxParts: number): { part: number; uploadId: string } {
  const part = Number(params.part);
  if (!Number.isInteger(part) || part < 1 || part > maxParts) throw invalid('part', `must be 1 to ${maxParts}`);
  return { part, uploadId: uploadIdValue(url.searchParams.get('upload')) };
}

/** The end of a clip's upload: `{ uploadId, parts: [{ part, etag }] }`, the parts in order. */
export function clipParts(body: Record<string, unknown>, maxParts: number): { uploadId: string; parts: R2UploadedPart[] } {
  const list = body.parts;
  if (!Array.isArray(list) || list.length < 1 || list.length > maxParts) throw invalid('parts', `must list 1 to ${maxParts} parts`);
  const parts = list.map((item: unknown, i) => {
    const p = item as { part?: unknown; etag?: unknown } | null;
    if (!p || p.part !== i + 1 || typeof p.etag !== 'string' || !p.etag || p.etag.length > 200) throw invalid('parts', 'must be { part, etag }, numbered from 1');
    return { partNumber: p.part, etag: p.etag };
  });
  return { uploadId: uploadIdValue(body.uploadId), parts };
}

/** TikTok's audiences, as its creator_info names them. */
const TIKTOK_PRIVACY = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'];

/**
 * A TikTok post's choices from the posting window, or a draft's nothing. A caption is up to 2,200
 * characters; branded content may not be private (TikTok's content sharing guidelines).
 */
export function tiktokChoices(body: Record<string, unknown>): { mode: 'post' | 'draft'; choices: PostChoicesBody | null } {
  if (body.mode === 'draft') return { mode: 'draft', choices: null };
  if (body.mode !== 'post') throw invalid('mode', "must be 'post' or 'draft'");
  const flag = (value: unknown, field: string) => {
    if (typeof value !== 'boolean') throw invalid(field, 'must be true or false');
    return value;
  };
  if (typeof body.title !== 'string' || body.title.length > 2200) throw invalid('title', 'must be text of 2,200 characters at most');
  if (typeof body.privacy !== 'string' || !TIKTOK_PRIVACY.includes(body.privacy)) throw invalid('privacy', `must be one of ${TIKTOK_PRIVACY.join(', ')}`);
  const choices = {
    title: body.title,
    privacy: body.privacy,
    comment: flag(body.comment, 'comment'),
    duet: flag(body.duet, 'duet'),
    stitch: flag(body.stitch, 'stitch'),
    yourBrand: flag(body.yourBrand, 'yourBrand'),
    brandedContent: flag(body.brandedContent, 'brandedContent'),
  };
  if (choices.brandedContent && choices.privacy === 'SELF_ONLY') throw invalid('privacy', 'may not be private for branded content');
  return { mode: 'post', choices };
}

interface PostChoicesBody {
  title: string;
  privacy: string;
  comment: boolean;
  duet: boolean;
  stitch: boolean;
  yourBrand: boolean;
  brandedContent: boolean;
}

/** TikTok's id for a post under way, as POST …/tiktok gave it. */
export function publishIdValue(value: unknown): string {
  if (typeof value !== 'string' || !/^[\w.~-]{1,64}$/.test(value)) throw invalid('publishId', 'must be the id TikTok gave');
  return value;
}

/** An Instagram container's id, as POST …/instagram gave it: digits. */
export function containerValue(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,30}$/.test(value)) throw invalid('container', 'must be the id Instagram gave');
  return value;
}

// ── Accounts ────────────────────────────────────────────────────────────────

/** Something@something.something: the mail itself is the real check. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

export function emailValue(value: unknown): string {
  const email = typeof value === 'string' ? value.trim() : '';
  if (email.length > 254 || !EMAIL_RE.test(email)) throw new HttpError(400, 'invalid_email', 'Enter a valid email address.');
  return email;
}

export function passwordValue(value: unknown): string {
  if (typeof value !== 'string' || value.length < MIN_PASSWORD || value.length > MAX_PASSWORD) {
    throw new HttpError(400, 'invalid_password', `A password must be ${MIN_PASSWORD} to ${MAX_PASSWORD} characters long.`);
  }
  return value;
}

/** A one-time link's token, as randomToken() writes it; anything else is a link that does not work. */
export function tokenValue(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(value)) throw linkInvalid();
  return value;
}

export function linkInvalid(): HttpError {
  return new HttpError(404, 'link_invalid', 'This link is invalid, has expired or was already used.');
}

/** The `:id` of a route that names an account or a plan; the pattern allows only digits. */
export function idParam(params: Record<string, string | undefined>): number {
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw invalid('id', 'must be an id');
  return id;
}

/** The `:kind` of a notice's route (the Emails page): one of MAIL_KINDS, else the 404 of a route that is not there. */
export function mailKindParam(params: Record<string, string | undefined>): MailKind {
  const kind = MAIL_KINDS.find((k) => k === params.kind);
  if (!kind) throw new HttpError(404, 'not_found', `No notice called ${params.kind}: use ${MAIL_KINDS.join(', ')}.`);
  return kind;
}

/** The days a recording stays on the server (the Publishing page): a whole number from CLIP_DAYS_MIN to CLIP_DAYS_MAX. */
export function clipDaysValue(value: unknown): number {
  return integer(value, 'clipDays', CLIP_DAYS_MIN, CLIP_DAYS_MAX);
}

/** The most places one order may set: far more recordings than a superadmin's server holds at once. */
const QUEUE_MAX = 500;

/** The Publishing page's order of the recordings waiting to go: distinct video ids, first to go first; null is back to the order of the takes. */
export function queueOrderValue(value: unknown): number[] | null {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length > QUEUE_MAX || !value.every((id) => Number.isSafeInteger(id) && id > 0) || new Set(value).size !== value.length)
    throw invalid('ids', `must be up to ${QUEUE_MAX} different video ids, or null`);
  return value as number[];
}

/** The Publishing page's clips a day and their windows, by the page's own check (shared/schedule.ts). */
export function scheduleValue(value: unknown): Schedule {
  const problem = scheduleProblem(value);
  if (problem) throw new HttpError(400, 'invalid_schedule', problem);
  return value as Schedule;
}

/** A name for a profile (sign-up, the account page): trimmed, its spaces single, 60 characters at most; empty is none. */
export function nameValue(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new HttpError(400, `invalid_${field}`, `${field} must be text.`);
  // No control characters: a name is shown in pages and the admin area, never anything else.
  const name = value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (name.length > 60) throw new HttpError(400, `invalid_${field}`, 'A name can be 60 characters long at most.');
  return name || null;
}

/** What Support gives an account beyond its plan (the admin's user page): whole numbers from 0 to EXTRA_MAX. */
export function extrasValue(body: Record<string, unknown>): Extras {
  return { library: integer(body.library, 'library', 0, EXTRA_MAX.library), perDay: integer(body.perDay, 'perDay', 0, EXTRA_MAX.perDay) };
}

/** A conversation's subject: one line, 120 characters at most. */
export function subjectValue(value: unknown): string {
  return text(value, 'subject', 120).replace(/\s+/g, ' ');
}

/** A message in a conversation, as written, its line breaks kept; no other control characters, no more than one blank line in a row. */
export function messageValue(value: unknown): string {
  return text(value, 'body', 4000)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .replace(/\n{3,}/g, '\n\n');
}

/** Notices named to be marked read: their ids, 200 at most. */
export function noticeIdsValue(value: unknown): number[] {
  if (!Array.isArray(value) || value.length > 200 || !value.every((id) => Number.isSafeInteger(id) && id > 0)) throw invalid('ids', 'must be a list of notice ids');
  return value as number[];
}
