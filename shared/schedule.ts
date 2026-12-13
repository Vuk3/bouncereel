import type { Platform } from './api.ts';

// The publishing schedule (the admin area's Publishing page, docs/accounts-and-billing.md §9): how
// many clips go out a day and, for each, a window of the owner's own time (Belgrade) in which its
// minute is drawn, the same windows every day. Pure and shared, so the page draws the plan and the
// Worker checks a schedule from one definition, and a publisher on a timer can follow the very
// same plan.

/** The owner's time: the windows are read on Belgrade's clock, summer time included. */
export const SCHEDULE_TIME_ZONE = 'Europe/Belgrade';

/** Clips a day: one at least; six at most, past which a channel posting more reads as spam. */
export const SLOTS_MIN = 1;
export const SLOTS_MAX = 6;

/** The platforms a clip can go to without anyone at the screen. TikTok's posting window wants the creator each time (docs/video-library.md §7). */
export const AUTO_PLATFORMS: readonly Platform[] = ['instagram', 'youtube'];

/**
 * Whether TikTok takes part in automatic publishing: not until TikTok approves the app (its audit;
 * until then a post can only be private). Off, no turn goes there, whatever a clip's posting window
 * scheduled or set for every clip, and the Publishing page says TikTok is posted by hand. The owner
 * wants it, once on, under the one switch with the others, not a TikTok switch of its own.
 */
export const TIKTOK_AUTO = false;

/** A window of the day, "HH:MM" to "HH:MM" on Belgrade's clock, the end not included. */
export interface ScheduleWindow {
  from: string;
  to: string;
}

/** As many windows as clips a day, earliest first. */
export interface Schedule {
  windows: ScheduleWindow[];
}

/**
 * The windows a count starts from when it is picked, on Belgrade's clock, for an audience in Europe
 * and America at once (the owner's aim). They follow 2026's large studies: Shorts do best from 16:00 to 19:00 in the viewer's own time and worst from 3 to 7 in the
 * morning (Buffer, 1.8M videos; SocialPilot), Instagram around 9:00, noon and 18:00 (Buffer, 9.6M
 * posts). So each window catches the peak of two markets, or the strongest of one: 00:00–01:00 is
 * America's evening (18–19 in New York, 15–16 in Los Angeles), 12:30–13:30 Europe's midday,
 * 18:30–19:30 Europe's evening with New York's lunch. Three a day stand about six hours apart, so
 * each clip has spread before the next (the owner asked for them apart). More a day add America's
 * morning with Europe's afternoon, Europe's late evening (America after school) and the West
 * Coast's evening.
 */
export const SCHEDULE_PRESETS: Record<number, ScheduleWindow[]> = {
  1: [{ from: '18:30', to: '19:30' }],
  2: [{ from: '00:00', to: '01:00' }, { from: '18:30', to: '19:30' }],
  3: [{ from: '00:00', to: '01:00' }, { from: '12:30', to: '13:30' }, { from: '18:30', to: '19:30' }],
  4: [{ from: '00:00', to: '01:00' }, { from: '12:30', to: '13:30' }, { from: '15:30', to: '16:30' }, { from: '18:30', to: '19:30' }],
  5: [{ from: '00:00', to: '01:00' }, { from: '12:30', to: '13:30' }, { from: '15:30', to: '16:30' }, { from: '18:30', to: '19:30' }, { from: '21:30', to: '22:30' }],
  6: [{ from: '00:00', to: '01:00' }, { from: '03:00', to: '04:00' }, { from: '12:30', to: '13:30' }, { from: '15:30', to: '16:30' }, { from: '18:30', to: '19:30' }, { from: '21:30', to: '22:30' }],
};

/** Until a superadmin saves one: three a day, at the times above. */
export const DEFAULT_SCHEDULE: Schedule = { windows: SCHEDULE_PRESETS[3] };

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "17:30" → 1050, minutes into the day; NaN for anything else. */
export function toMinutes(hhmm: string): number {
  const m = HHMM.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

/** What is wrong with a schedule, in a sentence the page can show; null when it is fine. The Worker runs it again before storing. */
export function scheduleProblem(value: unknown): string | null {
  const windows = (value as { windows?: unknown } | null)?.windows;
  if (!Array.isArray(windows) || windows.length < SLOTS_MIN || windows.length > SLOTS_MAX) return `A schedule has ${SLOTS_MIN} to ${SLOTS_MAX} clips a day.`;
  let end = -1;
  for (const [i, w] of windows.entries()) {
    const from = toMinutes((w as ScheduleWindow | null)?.from ?? '');
    const to = toMinutes((w as ScheduleWindow | null)?.to ?? '');
    if (Number.isNaN(from) || Number.isNaN(to)) return `Clip ${i + 1}: give both times as hours and minutes.`;
    if (to <= from) return `Clip ${i + 1}: the window must end after it starts, on the same day.`;
    if (from < end) return `Clip ${i + 1}: its window must start after clip ${i}'s ends.`;
    end = to;
  }
  return null;
}

/** Only the windows, whatever else came with them. */
export function cleanSchedule(s: Schedule): Schedule {
  return { windows: s.windows.map((w) => ({ from: w.from, to: w.to })) };
}

/** FNV-1a: a spread of 32 bits from a string, the same everywhere. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * The minute a window's clip goes on a day: drawn from the day, the clip's place and its window,
 * so it is different from day to day yet the same every time it is asked, and the plan does not
 * move between two loads. Moving the window draws again.
 */
export function slotMinute(date: string, index: number, w: ScheduleWindow): number {
  const from = toMinutes(w.from);
  return from + (hash(`${date}|${index}|${w.from}-${w.to}`) % (toMinutes(w.to) - from));
}

const PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: SCHEDULE_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

/** Belgrade's wall clock at an instant, as numbers. */
function wall(at: Date): { y: number; m: number; d: number; h: number; mi: number } {
  const p = Object.fromEntries(PARTS.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, m: p.month, d: p.day, h: p.hour, mi: p.minute };
}

/** Belgrade's day at an instant, "2026-12-08". */
export function zonedDate(at: Date): string {
  const { y, m, d } = wall(at);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** A day so many days on, "2026-12-08" + 1 → "2026-12-09". */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * The instant of a minute of a Belgrade day. Belgrade is an hour or two ahead of UTC: the first
 * guess uses the offset at the wall time read as UTC, the second the offset at that guess, which is
 * right on either side of a change of clocks.
 */
export function zonedInstant(date: string, minute: number): Date {
  const [y, m, d] = date.split('-').map(Number);
  const asUtc = Date.UTC(y, m - 1, d, Math.floor(minute / 60), minute % 60);
  const offset = (at: number) => {
    const w = wall(new Date(at));
    return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi) - Math.floor(at / 60_000) * 60_000;
  };
  const guess = asUtc - offset(asUtc);
  return new Date(asUtc - offset(guess));
}

/** One clip's turn: the day, its place in the day (0 first), its window and the instant drawn in it. */
export interface Slot {
  date: string;
  index: number;
  window: ScheduleWindow;
  at: string;
}

/** Every turn after `after` and at or before `upTo`, earliest first: the turns a publisher woken late still owes. */
export function slotsBetween(schedule: Schedule, after: Date, upTo: Date): Slot[] {
  const slots: Slot[] = [];
  for (let date = zonedDate(after); date <= zonedDate(upTo); date = addDays(date, 1)) {
    for (const [index, window] of schedule.windows.entries()) {
      const at = zonedInstant(date, slotMinute(date, index, window));
      if (at.getTime() > after.getTime() && at.getTime() <= upTo.getTime()) slots.push({ date, index, window, at: at.toISOString() });
    }
  }
  return slots;
}

/** Every turn from `now` on for `days` days counting today, earliest first; today's past ones left out. */
export function slotsFrom(schedule: Schedule, now: Date, days: number): Slot[] {
  const today = zonedDate(now);
  const slots: Slot[] = [];
  for (let n = 0; n < days; n++) {
    const date = addDays(today, n);
    for (const [index, window] of schedule.windows.entries()) {
      const at = zonedInstant(date, slotMinute(date, index, window));
      if (at.getTime() > now.getTime()) slots.push({ date, index, window, at: at.toISOString() });
    }
  }
  return slots;
}

/** What deciding whether a recording goes at a turn needs to know of it (a ServerClip has it all). */
export interface Candidate {
  id: number;
  expiresAt: string;
  hasTexts: boolean;
  posted: Platform[];
  auto: boolean;
  autoFailedAt: string | null;
  tiktokReady: boolean;
}

/**
 * Where a recording goes by itself at its turn: Instagram and YouTube where it is not posted yet,
 * and TikTok, once it takes part (TIKTOK_AUTO), where its post was confirmed ahead and is not done.
 */
export function goesTo(c: Pick<Candidate, 'posted' | 'tiktokReady'>): Platform[] {
  const platforms = AUTO_PLATFORMS.filter((p) => !c.posted.includes(p));
  if (TIKTOK_AUTO && c.tiktokReady && !c.posted.includes('tiktok')) platforms.push('tiktok');
  return platforms;
}

/**
 * The recordings waiting for a turn, in the order the list comes in (the owner's order from the
 * Publishing page, else oldest take first: worker/videos.ts selectClipRows): on the server
 * within their days, with their texts, left on for automatic publishing, not set aside by a failure,
 * and with somewhere left to go. The page's plan and the publisher take them from here alike.
 */
export function waitingClips<C extends Candidate>(clips: C[], now: Date): C[] {
  return clips.filter((c) => Date.parse(c.expiresAt) > now.getTime() && c.hasTexts && c.auto && !c.autoFailedAt && goesTo(c).length > 0);
}

/** A clip waiting to go, in the order it goes: when its file's days end. */
export interface QueuedClip {
  id: number;
  expiresAt: string;
}

/**
 * The plan: the waiting clips into the turns, in the order they wait (the owner's, else the oldest
 * take first, which is also the first to run out). A clip whose days end before the next free turn cannot make it,
 * and is set aside as `late`, so the turn goes to the one after it, as it will when it comes.
 */
export function assignClips(slots: Slot[], queue: QueuedClip[]): { plan: (Slot & { clipId: number | null })[]; late: number[] } {
  const waiting = [...queue];
  const late: number[] = [];
  const plan = slots.map((slot) => {
    while (waiting.length && Date.parse(waiting[0].expiresAt) <= Date.parse(slot.at)) late.push(waiting.shift()!.id);
    return { ...slot, clipId: waiting.shift()?.id ?? null };
  });
  return { plan, late: [...late, ...waiting.map((c) => c.id)] };
}
