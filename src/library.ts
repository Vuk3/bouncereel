import type { AccountResponse, BattleSummary, CreatedResponse, MatchSummary, MergeSummary, NewVideo, RaceSide, RaceSummary, VideoSummary } from '../shared/api.ts';
import { LOOK_LABELS, SOUND_LABELS } from '../shared/features.ts';
import { api, ApiError } from './api.ts';
import { openingQuestion } from './audio/opening.ts';
import { flagName, sharedRegion } from './battle/countries.ts';
import { FOLLOW_LINE, type Config, type Contestant } from './config.ts';
import { derby, groupLabel, nationName, side, sideName } from './football/teams.ts';
import { mergeSet } from './merge/sets.ts';
import { SEQUENCES, formatBig, type SequenceId } from './sim/sequences.ts';

// Every finished recording goes into the account's video library (the Worker's D1). A save that
// cannot reach it (offline, a session that ended, the API down) waits in this browser and is
// sent again the next time a page of the studio loads, so no recording goes unlisted.
//
// A waiting save remembers whose recording it is, and goes only into that account: two people
// signing in on one computer never post into each other's library.

/** package.json's version, written in by vite.config.ts. */
declare const __APP_VERSION__: string;
export const APP_VERSION = __APP_VERSION__;

const PENDING_KEY = 'bouncereel:pending-videos';

const POWERS: Record<string, string> = { faster: 'speeds up', slower: 'slows down', grow: 'grows', split: 'splits' };

/**
 * A video's facts as plain text, for a superadmin to write its posts from with the
 * bouncereel-post skill (`.claude/skills/`): the two balls and what each does, who won and by how
 * much, the lead changes, the length, the look and the sound, the question on its first frame.
 * Built from what the library keeps, so the Videos page gives the same text for a video at any
 * time; `cfg` (the video's config) adds the colours, the look, the sound and the question, and
 * the library id lets the skill's answer find its way back to the video. The winner is in it for
 * the writer, who keeps it out of what viewers see first.
 */
export function postPrompt(
  video: Pick<VideoSummary, 'title' | 'fileName' | 'videoLength' | 'seed'> & {
    race?: RaceSummary | null;
    battle?: BattleSummary | null;
    match?: MatchSummary | null;
    merge?: MergeSummary | null;
    id?: number | null;
  },
  cfg?: Config,
): string {
  if (video.battle) return battlePrompt(video, video.battle, cfg);
  if (video.match) return matchPrompt(video, video.match, cfg);
  if (video.merge) return mergePrompt(video, video.merge, cfg);
  const lines = [`BounceReel ball race: ${video.title}`];
  const race = video.race;
  if (race) {
    const ball = (place: string, side: RaceSide, c: Contestant | undefined) => {
      const seq = SEQUENCES[side.sequence as SequenceId];
      const does =
        side.sequence === 'ones' && c ? `always hits for ${formatBig(BigInt(c.strength), ',')}` : seq ? `${seq.label} numbers, ${seq.brief} (${seq.hint})` : side.sequence;
      const power = POWERS[side.special] && (!c || c.amount) ? `; power: it ${POWERS[side.special]}` : '';
      const crowd = c && c.count > 1 ? `; a crowd of ${c.count} balls, every hit counted together` : '';
      return `${place} ball: ${side.name}${c ? ` (${c.color})` : ''}. ${does}${crowd}${power}`;
    };
    lines.push(ball('Top', race.a, cfg?.a), ball('Bottom', race.b, cfg?.b));
    const winner = race.winner === 'a' ? race.a.name : race.winner === 'b' ? race.b.name : null;
    const by = race.margin === null ? 'far ahead' : `by ${race.margin.toFixed(race.margin < 0.095 ? 2 : 1)} s`;
    const close = cfg && cfg.timing.gap === 0 && race.margin !== null ? ', a photo finish' : '';
    lines.push(winner ? `Winner: ${winner}, ${by}${close}` : 'Winner: nobody reached the line in time, so the leader won');
    lines.push(`Lead changes: ${race.leadChanges}`);
  }
  if (cfg) {
    lines.push(`Video: ${video.videoLength} s, ${LOOK_LABELS[cfg.look.skin].toLowerCase()} look, ${SOUND_LABELS[cfg.sound.track].toLowerCase()}`);
    lines.push(`First frame: the two names with what each does, VS and "${openingQuestion(cfg)}"`);
    if (cfg.look.cta.trim()) lines.push(`Last line on the winner card: "${cfg.look.cta.trim()}"`);
    if (cfg.look.follow) lines.push(`Asks viewers to follow: a follow button in the race and under the winner card, and the narrator's "${FOLLOW_LINE}"`);
  } else lines.push(`Video: ${video.videoLength} s`);
  lines.push(`Seed: ${video.seed}`, `File: ${video.fileName}`);
  if (video.id) lines.push(`Library id: ${video.id}`);
  return lines.join('\n');
}

/**
 * The same for an Arena Clash: its flags, the winner, the order they went out, the length and
 * sound, and what is on screen. The strings' colours are left out: they come from the flags'
 * pictures in the page, and the posts name countries, not colours.
 */
function battlePrompt(video: Pick<VideoSummary, 'title' | 'fileName' | 'videoLength' | 'seed'> & { id?: number | null }, battle: BattleSummary, cfg?: Config): string {
  const lines = [`BounceReel arena clash: ${video.title}`, `Flags: ${battle.flags.map(flagName).join(', ')} (${battle.flags.length})`];
  lines.push(battle.winner ? `Winner: ${flagName(battle.winner)}, the last flag standing` : 'Winner: none');
  if (battle.out.length) lines.push(`Out, first to last: ${battle.out.map(flagName).join(', ')}`);
  if (cfg) {
    lines.push(`Video: ${video.videoLength} s, on a black stage, ${SOUND_LABELS[cfg.sound.track].toLowerCase()}`);
    const region = sharedRegion(battle.flags);
    const who = `${region ? `"${region.label.toUpperCase()}" over ` : ''}${battle.flags.length <= 4 ? "the flags' names with VS between them" : `"${battle.flags.length} FLAGS · ONE SURVIVES"`}`;
    lines.push(`On screen all through: ${who}, the title "${openingQuestion(cfg).toUpperCase().replace(/\.$/, '')}", how many flags are left, and each flag's strings counted under it`);
    if (cfg.look.cta.trim()) lines.push(`Last line on the winner card: "${cfg.look.cta.trim()}"`);
    if (cfg.look.follow) lines.push(`Asks viewers to follow: a follow button once in the battle and under the winner card, and the narrator's "${FOLLOW_LINE}"`);
  } else lines.push(`Video: ${video.videoLength} s`);
  lines.push(`Seed: ${video.seed}`, `File: ${video.fileName}`);
  if (video.id) lines.push(`Library id: ${video.id}`);
  return lines.join('\n');
}

/**
 * The same for a Goal Rush: the two sides, what each is (a club's league or country, a player's
 * country and whether he is a legend), the derby if they make one, the score and every goal by its
 * minute, the length and sound, and what is on screen.
 */
function matchPrompt(video: Pick<VideoSummary, 'title' | 'fileName' | 'videoLength' | 'seed'> & { id?: number | null }, match: MatchSummary, cfg?: Config): string {
  const about = (id: string) => {
    const s = side(id);
    if (!s) return sideName(id);
    return s.mode === 'clubs' ? `${s.name} (${groupLabel(s)})` : `${s.name} (${nationName(s)}${s.groups.includes('legends') ? ', a legend' : ''}${s.mark ? `, number ${s.mark}` : ''})`;
  };
  const lines = [`BounceReel goal rush: ${video.title}`, `${match.mode === 'clubs' ? 'Clubs' : 'Players'}: ${about(match.home)} at home, ${about(match.away)} away`];
  const named = derby(match.home, match.away);
  if (named) lines.push(`The match is ${named}`);
  const winner = match.winner === 'home' ? match.home : match.winner === 'away' ? match.away : null;
  lines.push(`Score: ${sideName(match.home)} ${match.score[0]}–${match.score[1]} ${sideName(match.away)}${winner ? `; ${sideName(winner)} wins` : ''}`);
  if (match.goals.length) lines.push(`Goals, by minute: ${match.goals.map((g) => `${g.minute}' ${sideName(g.side === 'home' ? match.home : match.away)}`).join(', ')}`);
  if (cfg) {
    lines.push(`Video: ${video.videoLength} s, ninety minutes on the clock, a spinning goal in a round pitch on a black stage, ${SOUND_LABELS[cfg.sound.track].toLowerCase()}`);
    lines.push(`On screen all through: ${named ? `"${named.replace(/^the /, '').toUpperCase()}" over ` : ''}the title "${openingQuestion(cfg).toUpperCase().replace(/\.$/, '')}", a scoreboard with both sides and the clock, and a timeline of the goals under the pitch`);
    if (cfg.look.cta.trim()) lines.push(`Last line on the winner card: "${cfg.look.cta.trim()}"`);
    if (cfg.look.follow) lines.push(`Asks viewers to follow: a follow button once in the match and under the winner card, and the narrator's "${FOLLOW_LINE}"`);
  } else lines.push(`Video: ${video.videoLength} s`);
  lines.push(`Seed: ${video.seed}`, `File: ${video.fileName}`);
  if (video.id) lines.push(`Library id: ${video.id}`);
  return lines.join('\n');
}

/**
 * The same for a Mega Merge: the set, its eight forms smallest first (the last is the final form
 * the video waits for), how many drops it took, the length and sound, and what is on screen.
 */
function mergePrompt(video: Pick<VideoSummary, 'title' | 'fileName' | 'videoLength' | 'seed'> & { id?: number | null }, merge: MergeSummary, cfg?: Config): string {
  const set = mergeSet(merge.set);
  const forms = set.forms.map((f) => f.name);
  const lines = [`BounceReel mega merge: ${video.title}`, `Set: ${set.label}, eight forms smallest first: ${forms.join(', ')}`];
  lines.push(merge.reached ? `Final form: ${forms[forms.length - 1]}, made after ${merge.drops} drops` : `Time ran out before the final form, after ${merge.drops} drops`);
  if (typeof merge.score === 'number') lines.push(`Score at the end: ${merge.score.toLocaleString('en-US')}`);
  if (cfg) {
    lines.push(`Video: ${video.videoLength} s, a round jar with a rainbow outline on a black stage; two of a form that touch become the next; ${SOUND_LABELS[cfg.sound.track].toLowerCase()}`);
    if (cfg.sound.track === 'narrator') lines.push('Sound: a voice says each form as it first appears, squeaky for the smallest and deeper with each one, the final form deepest');
    lines.push(
      `On screen all through: "${set.label.toUpperCase()} · 8 FORMS" over the title "${openingQuestion(cfg).toUpperCase().replace(/\.$/, '')}", a SCORE board and the BIGGEST form so far either side of the jar's neck, and under the jar the eight forms on a ladder, those not yet made as "?"`,
    );
    lines.push('In the jar: each new form is a NEW FORM banner with its name; quick runs of merges say COMBO; as the final form nears, TWO MERGES AWAY, then ONE MERGE AWAY, and a heartbeat; the end says FINAL FORM!');
    if (cfg.look.cta.trim()) lines.push(`Last line on the winner card: "${cfg.look.cta.trim()}"`);
    if (cfg.look.follow) lines.push(`Asks viewers to follow: a follow button once in the merge and under the winner card, and the narrator's "${FOLLOW_LINE}"`);
  } else lines.push(`Video: ${video.videoLength} s`);
  lines.push(`Seed: ${video.seed}`, `File: ${video.fileName}`);
  if (video.id) lines.push(`Library id: ${video.id}`);
  return lines.join('\n');
}

interface Pending {
  /** The account that recorded it; null for one saved before accounts existed (the owner's). */
  userId: number | null;
  video: NewVideo;
}

function readPending(): Pending[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? '[]');
    if (!Array.isArray(list)) return [];
    // Before accounts, the queue held the videos themselves.
    return list.map((item) => (item && typeof item === 'object' && 'video' in item ? (item as Pending) : { userId: null, video: item as NewVideo }));
  } catch {
    return [];
  }
}

function writePending(list: Pending[]): void {
  try {
    if (list.length) localStorage.setItem(PENDING_KEY, JSON.stringify(list));
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // Storage unavailable: the save is lost, and the caller has already said it failed.
  }
}

/**
 * Whether trying again could work: no connection, a session that ended (it goes in once the
 * same account signs in again), throttling or a server error. Anything else is the API refusing
 * the video itself (invalid, not in the plan, the library full), which would fail again.
 */
function transient(err: unknown): boolean {
  return !(err instanceof ApiError) || err.status === 0 || err.status === 401 || err.status === 408 || err.status === 429 || err.status >= 500;
}

export interface Saved {
  added: boolean;
  /** The video's id in the library, once added. */
  id: number | null;
  /** What the library did with it, in a sentence or two, for the sheet after a recording. */
  message: string;
  /** The plan stood in the way: the sheet offers the pricing page. */
  upgrade: boolean;
}

/** Adds a recording to the account's library. */
export async function addToLibrary(video: NewVideo, userId: number): Promise<Saved> {
  try {
    const { id } = await api<CreatedResponse>('POST', '/api/videos', video);
    return { added: true, id, message: 'Added to Videos, where you paste its links once it is posted.', upgrade: false };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    if (!transient(err)) {
      const code = err instanceof ApiError ? err.code : '';
      // The server's reason is a sentence ("Your library is full: …"), its full stop taken off by api.ts.
      return { added: false, id: null, message: `Not added to Videos. ${reason}.`, upgrade: code === 'library_full' || code === 'not_in_plan' };
    }
    writePending([...readPending(), { userId, video }]);
    return { added: false, id: null, message: `Not in Videos yet (${reason}): it goes in the next time the studio or the Videos page opens.`, upgrade: false };
  }
}

/**
 * Sends this account's saves that failed before, oldest first; returns how many went in. One
 * saved before accounts existed goes only to a superadmin: they were the owner's, as are the videos
 * from then that the first superadmin receives.
 */
export async function retryPending(account: AccountResponse): Promise<number> {
  const mine = (p: Pending) => p.userId === account.account.id || (p.userId === null && account.account.role === 'superadmin');
  const pending = readPending();
  if (!pending.some(mine)) return 0;
  const left: Pending[] = [];
  let added = 0;
  for (const item of pending) {
    if (!mine(item)) {
      left.push(item);
      continue;
    }
    try {
      await api<CreatedResponse>('POST', '/api/videos', item.video);
      added++;
    } catch (err) {
      if (transient(err)) left.push(item);
      else console.warn('BounceReel: the library refused a saved recording, dropping it', err instanceof Error ? err.message : err, item.video);
    }
  }
  writePending(left);
  return added;
}
