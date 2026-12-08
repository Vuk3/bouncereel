import { GAME_LABELS, LOOK_LABELS, LOOKS, MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS, SOUND_LABELS, SOUNDS, type Game, type Sound } from '../shared/features.ts';
import { ALSO_CALLED, COUNTRIES, DICE_REGIONS, country, flagName, type DiceRegion } from './battle/countries.ts';
import { flagSrc, lineColors } from './battle/flags.ts';
import { MARGINS, PRESETS, switchGame, type Config, type Margin, type Mode } from './config.ts';
import { CLASSICS } from './football/classics.ts';
import { kitIcon, sideColors } from './football/kits.ts';
import { MATCH_POOLS, groupLabel, side, sideName, sidesOf } from './football/teams.ts';
import { randomBattle } from './sim/battle-balance.ts';
import { MAX_FLAGS, MIN_FLAGS } from './sim/battle.ts';
import { randomMatch } from './sim/match-balance.ts';
import { randomMatchup } from './sim/balance.ts';
import { Panel } from './ui/panel.ts';
import { Picker, search, type PickerItem } from './ui/picker.ts';

// A batch of takes, a superadmin's (the studio's Batch, beside Record): clips of the three games put
// in a line in the order they are picked, each with its own winner, goals and length, then recorded
// one after another while nobody watches. Each take is the studio's own Record (app.ts recordTake):
// saved to the library and sent to the server, so into the Publishing plan; to Downloads too when
// asked. A zip at the end was weighed and left: the browser would hold every file until then (3–4 GB
// for twenty), and a failure late in the line would lose them all; each take is safe as it ends.
//
// The board is a storyboard. What is being made is vertical video, so the line is drawn as one: a
// slate a clip, 9:16, dark as the videos are, its sides (crests, flags, balls) glowing in their own
// colours as on the stage, their names in the videos' lettering, its take number as on a clapper,
// its length, a crown on the winner picked. Under each slate its small tools (winner, goals,
// length); a slate is dragged to move it, and opens its settings (a window over the board with the
// clip's poster beside every option the studio has, its game's card and the studio's own settings
// tabs, src/ui/panel.ts). Along the foot, the whole line as a timeline, a segment a clip in its
// game's colour and as wide as it is long; while the line records a playhead runs along it, the
// board steps aside to a column with the take under way large and what comes next.
//
// The line is kept per account in localStorage, so it outlives a reload: a take the browser wrote
// nothing for twice reloads the page (app.ts reloadForTake), and the line is there to go on with.

/** What the studio does for the line (app.ts batchHost). */
export interface BatchHost {
  accountId: number;
  /** The plan's longest video: a superadmin's is MAX_VIDEO_SECONDS. */
  maxSeconds: number;
  /** The studio's settings now: what a clip takes unless it says otherwise (sound, voice, look, follow). */
  base(): Config;
  /** The studio's dice: its powers switch, Arena Clash's region, Goal Rush's pools. */
  dice(): { powers: boolean; region: DiceRegion; pools: Record<Mode, string> };
  /** Balances a clip, between frames; null when it will not balance. */
  balance(cfg: Config): Promise<Config | null>;
  /** The studio shows these settings, balancing them as any change does: the studio as it was, once the board closes. */
  show(cfg: Config): void;
  /** Records one take to its end: saved to the library, sent to the server; `started` when the recorder starts. */
  record(cfg: Config, download: boolean, started: () => void): Promise<TakeResult>;
  /** Takes still going up to the server. */
  uploading(): number;
  /** The sound unlocked now, in the click that starts the line: a browser lets sound start only in answer to one. */
  unlock(): void;
}

export interface TakeResult {
  ok: boolean;
  why?: string;
}

/** Where a clip comes from, before its own settings: a built-in matchup, a race the dice rolled, flags, two sides. */
type Source =
  | { kind: 'preset'; id: string }
  | { kind: 'race'; config: Config }
  | { kind: 'battle'; flags: string[] }
  | { kind: 'match'; mode: Mode; home: string; away: string };

type State = 'waiting' | 'balancing' | 'recording' | 'done' | 'failed';

interface Item {
  /** What it is, to tell it on the shelf: `preset:<id>`, `match:<mode>:<home>:<away>`, a battle's flags, a roll's own. */
  key: string;
  game: Game;
  label: string;
  source: Source;
  /** Its own settings, from its settings window: every setting of it; null until saved there. */
  config: Config | null;
  /** '' for whichever balancing gives. */
  winner: string;
  margin: Margin;
  /** Its own length; null for the line's. */
  seconds: number | null;
  state: State;
  note: string;
}

type NewItem = Pick<Item, 'key' | 'game' | 'label' | 'source'>;

interface Saved {
  items: Item[];
  seconds: number;
  download: boolean;
}

/** A side on a slate: a crest, a flag or a ball, its name, and its colour on the stage. */
interface Face {
  id: string;
  name: string;
  /** In the videos' lettering, as the stage writes it. */
  short: string;
  pic: string | null;
  color: string;
}

const GAMES: Game[] = ['goal-rush', 'arena-clash', 'ball-race'];
const MARGIN_LABELS: Record<Margin, string> = { random: 'Random', one: '1 goal', 'two-three': '2–3 goals', 'four-plus': '4+ goals' };
const STATE_LABELS: Record<State, string> = { waiting: 'Waiting', balancing: 'Balancing', recording: 'Recording', done: 'Saved', failed: 'Failed' };
/** A take's time beyond its length: the narrator's lines, the sound starting, the file written and saved (measured, about). */
const TAKE_OVERHEAD = 8;

const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  close: ['M6 6l12 12M18 6 6 18'],
  tune: ['M4 7h10M18 7h2M4 17h4M12 17h8', 'M16 5v4M10 15v4'],
  left: ['m14 6-6 6 6 6'],
  right: ['m10 6 6 6-6 6'],
  die: ['M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4Z', 'M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01'],
  plus: ['M12 5v14M5 12h14'],
  record: ['M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z'],
  search: ['m20 20-4.2-4.2M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z'],
  check: ['m5 12.5 4.5 4.5L19 7.5'],
  crown: ['M4 17 3 7l5 4 4-6 4 6 5-4-1 10Z', 'M4 20h16'],
  alert: ['M12 8v5M12 16.5h.01', 'M10.3 3.9 2.6 17.4A2 2 0 0 0 4.3 20.4h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z'],
} as const;

function icon(name: keyof typeof ICONS): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

type Child = Node | string | null | false | undefined;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const c of children) if (c !== null && c !== false && c !== undefined) node.append(c);
  return node;
}

/** replaceChildren, leaving out what is not there. */
function fill(node: Element, ...children: Child[]): void {
  node.replaceChildren(...children.filter((c): c is Node | string => c !== null && c !== false && c !== undefined));
}

function button(className: string, label: Child | Child[], onClick: () => void, aria?: string): HTMLButtonElement {
  const b = el('button', className, ...(Array.isArray(label) ? label : [label]));
  b.type = 'button';
  if (aria) {
    b.setAttribute('aria-label', aria);
    b.title = aria;
  }
  b.addEventListener('click', onClick);
  return b;
}

function select<T extends string>(options: [T, string][], value: T, onChange: (v: T) => void, label: string, className = 'batch-select'): HTMLSelectElement {
  const s = el('select', className, ...options.map(([v, text]) => Object.assign(el('option', '', text), { value: v })));
  s.value = value;
  s.setAttribute('aria-label', label);
  s.addEventListener('change', () => onChange(s.value as T));
  return s;
}

function img(src: string, className = ''): HTMLImageElement {
  return Object.assign(el('img', className), { src, alt: '', decoding: 'async' });
}

const newSeed = () => String(1 + Math.floor(Math.random() * 999_999));
const two = (n: number) => String(n).padStart(2, '0');
/** "9 min 40 s", "45 s". */
function duration(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
}

/** A clip's name in the line: the two balls, the flags, the two sides. */
function labelOf(cfg: Config): string {
  if (cfg.game === 'arena-clash') return cfg.battle.flags.map(flagName).join(' vs ');
  if (cfg.game === 'goal-rush') return `${sideName(cfg.match.home)} vs ${sideName(cfg.match.away)}`;
  return `${cfg.a.name || 'Ball A'} vs ${cfg.b.name || 'Ball B'}`;
}

/** The race's two balls before its own settings: its matchup's, or the roll's. */
function raceOf(item: Item): Config | null {
  if (item.config) return item.config;
  if (item.source.kind === 'race') return item.source.config;
  if (item.source.kind === 'preset') {
    const id = item.source.id;
    return PRESETS.find((p) => p.id === id)?.config ?? null;
  }
  return null;
}

/** Who plays a clip, as its slate shows them: in their stage colours, crests or flags or balls. */
function facesOf(item: Item): Face[] {
  if (item.game === 'goal-rush') {
    const m = item.config?.match ?? (item.source.kind === 'match' ? item.source : null);
    if (!m) return [];
    const [home, away] = [side(m.home), side(m.away)];
    const colors = sideColors(home, away);
    return [home, away].map((s, i) => ({ id: s?.id ?? '', name: s?.name ?? '', short: (s?.short ?? '').toUpperCase(), pic: s ? kitIcon(s, 128) : null, color: colors[i] }));
  }
  if (item.game === 'arena-clash') {
    const flags = item.config?.battle.flags ?? (item.source.kind === 'battle' ? item.source.flags : []);
    const colors = lineColors(flags);
    return flags.map((code, i) => ({ id: code, name: flagName(code), short: (country(code)?.short ?? flagName(code)).toUpperCase(), pic: flagSrc(code), color: colors[i] }));
  }
  const cfg = raceOf(item);
  if (!cfg) return [];
  return [cfg.a, cfg.b].map((ball, i) => ({ id: i ? 'b' : 'a', name: ball.name, short: ball.name.toUpperCase(), pic: null, color: ball.color }));
}

/** Who can win a clip, for its Winner: Random, then each flag or side; a race's winner is balancing's. */
function winners(item: Item): [string, string][] | null {
  if (item.game === 'ball-race') return null;
  return [['', 'Random'], ...facesOf(item).map((f): [string, string] => [f.id, f.name])];
}

export class Batch {
  private readonly host: BatchHost;
  private readonly storageKey: string;
  private items: Item[] = [];
  private seconds = 40;
  private download = false;
  private tab: Game = 'goal-rush';
  private query = '';
  private running = false;
  private stopAfter = false;
  private recordingSince = 0;
  private tick = 0;
  private wakeLock: WakeLockSentinel | null = null;
  /** The studio's own settings when the board opened: put back when it closes, if the line changed it. */
  private stash: Config | null = null;
  private touched = false;
  /** The slate being dragged to a new place. */
  private dragging: Item | null = null;
  /** The shelf's battle and match being built, and its dice. */
  private draftFlags: string[] = [];
  private draftMatch: { mode: Mode; home: string; away: string } = { mode: 'clubs', home: '', away: '' };
  private diceFlags = 3;
  private diceRegion: DiceRegion | null = null;
  private diceMode: Mode | null = null;
  private dicePool: string | null = null;

  private readonly board: HTMLElement;
  private readonly head: HTMLElement;
  private readonly shelf: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly foot: HTMLElement;
  private readonly modal: HTMLDialogElement;

  constructor(host: BatchHost) {
    this.host = host;
    this.storageKey = `bouncereel:batch:v1:${host.accountId}`;
    this.load();
    this.head = el('header', 'batch-head');
    this.shelf = el('section', 'batch-shelf');
    this.shelf.setAttribute('aria-label', 'Clips to pick');
    this.stage = el('section', 'batch-stage');
    this.stage.setAttribute('aria-label', 'The line');
    this.foot = el('footer', 'batch-foot');
    this.board = el('div', 'batch', this.head, el('div', 'batch-body', this.shelf, this.stage), this.foot);
    this.board.setAttribute('role', 'dialog');
    this.board.setAttribute('aria-modal', 'true');
    this.board.setAttribute('aria-label', 'Batch');
    this.board.hidden = true;
    this.modal = el('dialog', 'batch-modal');
    this.modal.addEventListener('click', (event) => {
      if (event.target === this.modal) this.modal.close();
    });
    document.body.append(this.board, this.modal);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !this.board.hidden && !this.running && !this.modal.open && !(event.target as Element).closest('.picker')) this.close();
    });
    document.addEventListener('visibilitychange', () => {
      if (this.running && document.visibilityState === 'visible') void this.keepAwake();
    });
  }

  open(): void {
    if (!this.stash) this.stash = this.host.base();
    this.board.hidden = false;
    document.body.classList.add('batch-open');
    this.paint();
  }

  close(): void {
    if (this.running) return;
    this.board.hidden = true;
    document.body.classList.remove('batch-open');
    // The studio as it was before the line: a clip recorded leaves it as it found it.
    if (this.stash && this.touched) this.host.show(this.stash);
    this.stash = null;
    this.touched = false;
  }

  // ── Keeping the line ──

  private load(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(this.storageKey) ?? 'null') as Saved | null;
      if (!saved) return;
      // A take under way when the page went: waiting again, for Record to go on with.
      this.items = saved.items.map((i) => (i.state === 'balancing' || i.state === 'recording' ? { ...i, state: 'waiting', note: 'The page reloaded during this take: it records again.' } : i));
      this.seconds = saved.seconds;
      this.download = saved.download;
    } catch {
      // Unreadable or no storage: a new line.
    }
  }

  private save(): void {
    try {
      const saved: Saved = { items: this.items, seconds: this.seconds, download: this.download };
      localStorage.setItem(this.storageKey, JSON.stringify(saved));
    } catch {
      // Too big (a line of many set clips) or no storage: it lasts this page.
    }
  }

  private changed(): void {
    this.save();
    this.paint();
  }

  // ── The clips ──

  private fresh(item: NewItem): Item {
    return { ...item, config: null, winner: '', margin: 'random', seconds: null, state: 'waiting', note: '' };
  }

  private add(item: NewItem): void {
    this.items.push(this.fresh(item));
    this.changed();
  }

  /** The shelf's rows toggle: picked once, it joins the end of the line; picked again, it leaves. */
  private toggle(key: string, make: () => NewItem): void {
    const at = this.items.findIndex((i) => i.key === key && i.state !== 'done');
    if (at >= 0) {
      this.items.splice(at, 1);
      this.changed();
    } else this.add(make());
  }

  private remove(item: Item): void {
    this.items = this.items.filter((i) => i !== item);
    this.changed();
  }

  private moveTo(item: Item, to: number): void {
    const from = this.items.indexOf(item);
    const target = Math.max(0, Math.min(this.items.length - 1, to));
    if (from < 0 || from === target) return;
    this.items.splice(from, 1);
    this.items.splice(target, 0, item);
    this.changed();
  }

  private secondsOf(item: Item): number {
    return Math.min(this.host.maxSeconds, item.seconds ?? this.seconds);
  }

  private todo(): Item[] {
    return this.items.filter((i) => i.state === 'waiting' || i.state === 'failed');
  }

  /** The settings a clip records with: its own, else from where it comes, with its winner, goals and length. */
  private configFor(item: Item): Config {
    const base = this.host.base();
    let cfg: Config;
    if (item.config) cfg = structuredClone(item.config);
    else {
      const source = item.source;
      if (source.kind === 'preset') {
        // As the studio's matchup list loads one: its balls, layers and sound; the narrator, finish gap and look stay yours.
        const preset = PRESETS.find((p) => p.id === source.id) ?? PRESETS[0];
        cfg = structuredClone(preset.config);
        cfg.voice = { ...cfg.voice, voice: base.voice.voice };
        cfg.timing = { ...cfg.timing, gap: base.timing.gap };
        cfg.look = structuredClone(base.look);
        cfg.sound = { ...cfg.sound, track: base.sound.track };
      } else if (source.kind === 'race') cfg = structuredClone(source.config);
      else if (source.kind === 'battle') {
        cfg = switchGame(base, 'arena-clash');
        cfg.battle = { ...cfg.battle, flags: [...source.flags], winner: '' };
      } else {
        cfg = switchGame(base, 'goal-rush');
        cfg.match = { ...cfg.match, mode: source.mode, home: source.home, away: source.away, winner: '', margin: 'random' };
      }
      cfg.seed = newSeed();
      cfg.voice.script = '';
    }
    cfg.timing.video = this.secondsOf(item);
    if (cfg.game === 'arena-clash') cfg.battle.winner = cfg.battle.flags.includes(item.winner) ? item.winner : '';
    if (cfg.game === 'goal-rush') {
      cfg.match.winner = item.winner === cfg.match.home || item.winner === cfg.match.away ? item.winner : '';
      cfg.match.margin = item.margin;
    }
    return cfg;
  }

  // ── Recording the line ──

  private async run(): Promise<void> {
    const todo = this.todo();
    if (!todo.length || this.running) return;
    this.running = true;
    this.stopAfter = false;
    this.touched = true;
    this.board.classList.add('running');
    await this.keepAwake();
    this.tick = window.setInterval(() => this.paintProgress(), 200);
    for (const item of todo) {
      if (this.stopAfter) break;
      if (!this.items.includes(item)) continue;
      item.state = 'balancing';
      item.note = '';
      this.changed();
      let balanced = await this.host.balance(this.configFor(item));
      // A race the dice rolled for another length may not race at this one: rolled again at it, as the studio's dice would.
      for (let k = 0; !balanced && item.source.kind === 'race' && !item.config && k < 4; k++) {
        const base = switchGame(this.host.base(), 'ball-race');
        base.timing.video = this.secondsOf(item);
        const next = randomMatchup(newSeed(), base, { powers: this.host.dice().powers });
        if (!next) continue;
        next.voice.script = '';
        balanced = await this.host.balance(next);
        if (balanced) {
          item.source = { kind: 'race', config: next };
          item.label = labelOf(next);
          item.note = 'Rolled again: the first roll would not race at this length.';
          this.changed();
        }
      }
      if (!balanced) {
        item.state = 'failed';
        item.note = item.game === 'ball-race' ? 'It would not balance at this length: try another length, or another matchup in its settings.' : 'It would not balance with this winner and length: try Random, or another length.';
        this.changed();
        continue;
      }
      item.state = 'recording';
      this.recordingSince = 0;
      this.changed();
      const result = await this.host.record(balanced, this.download, () => {
        this.recordingSince = performance.now();
      });
      item.state = result.ok ? 'done' : 'failed';
      item.note = result.ok ? '' : (result.why ?? 'The take did not end well');
      this.changed();
    }
    window.clearInterval(this.tick);
    this.running = false;
    this.board.classList.remove('running');
    await this.wakeLock?.release().catch(() => undefined);
    this.wakeLock = null;
    this.paint();
    // The last takes still going up: said in the foot until they are on the server.
    while (this.host.uploading() > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
      this.paintFoot();
    }
    this.paintFoot();
  }

  /** The screen kept on while the line records, so the computer does not sleep through it (Wake Lock; gone when the tab is hidden, asked again on its return). */
  private async keepAwake(): Promise<void> {
    try {
      this.wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      // Not offered (a battery saver, an older browser): the line still records, the computer must stay awake on its own.
    }
  }

  // ── Painting ──

  private paint(): void {
    if (this.board.hidden) return;
    this.paintHead();
    this.paintShelf();
    this.paintStage();
    this.paintFoot();
  }

  private paintHead(): void {
    const counts = GAMES.map((g) => [g, this.items.filter((i) => i.game === g).length] as const).filter(([, n]) => n);
    const done = this.items.filter((i) => i.state === 'done').length;
    fill(
      this.head,
      el(
        'div',
        'batch-titles',
        el('h2', '', this.running ? 'Recording the line' : 'Batch'),
        el(
          'p',
          '',
          this.running
            ? `${done} of ${this.items.length} saved. Keep this tab in front: the screen stays on by itself.`
            : 'Pick clips on the left in the order they should record. Each is saved to Videos and sent to the server, into the Publishing plan.',
        ),
      ),
      this.running
        ? null
        : el(
            'div',
            'batch-counts',
            ...counts.map(([g, n]) => {
              const c = el('span', 'batch-count', el('i', ''), el('b', '', String(n)), ` ${GAME_LABELS[g]}`);
              c.dataset.game = g;
              return c;
            }),
          ),
      this.running ? null : button('icon-button batch-x', icon('close'), () => this.close(), 'Close the batch'),
    );
  }

  // ── The shelf ──

  private paintShelf(): void {
    if (this.running) {
      fill(this.shelf);
      return;
    }
    const tabs = el(
      'div',
      'batch-games',
      ...GAMES.map((g) => {
        const n = this.items.filter((i) => i.game === g && i.state !== 'done').length;
        const t = button(`batch-game${g === this.tab ? ' on' : ''}`, [img(`/games/${g}.svg`), el('span', '', GAME_LABELS[g]), n ? el('b', '', String(n)) : null], () => {
          this.tab = g;
          this.query = '';
          this.paintShelf();
        });
        t.dataset.game = g;
        t.setAttribute('aria-pressed', String(g === this.tab));
        return t;
      }),
    );
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Game');
    const body = this.tab === 'goal-rush' ? this.shelfMatches() : this.tab === 'arena-clash' ? this.shelfBattles() : this.shelfRaces();
    fill(this.shelf, tabs, el('div', 'batch-shelf-scroll', ...body));
    this.shelf.dataset.game = this.tab;
  }

  /** The number a shelf row carries while its clip is in the line: its place there. */
  private placeOf(key: string): number {
    return this.items.findIndex((i) => i.key === key && i.state !== 'done') + 1;
  }

  private shelfRow(key: string, label: string, hint: string, pictures: string[], make: () => NewItem): HTMLElement {
    const place = this.placeOf(key);
    const row = button(
      `batch-pick${place ? ' on' : ''}`,
      [
        el('span', 'batch-pick-box', place ? String(place) : icon('plus')),
        pictures.length ? el('span', 'batch-pick-pics', ...pictures.slice(0, 4).map((src) => img(src))) : null,
        el('span', 'batch-pick-text', el('strong', '', label), hint ? el('small', '', hint) : null),
      ],
      () => this.toggle(key, make),
    );
    row.setAttribute('aria-pressed', String(place > 0));
    return el('li', '', row);
  }

  private searchBox(placeholder: string): HTMLElement {
    const input = Object.assign(el('input', 'batch-search-input'), { type: 'search', placeholder, value: this.query });
    input.setAttribute('aria-label', placeholder);
    input.addEventListener('input', () => {
      this.query = input.value;
      const at = input.selectionStart;
      this.paintShelf();
      const again = this.shelf.querySelector<HTMLInputElement>('.batch-search-input');
      again?.focus();
      if (again && at !== null) again.setSelectionRange(at, at);
    });
    return el('label', 'batch-search', icon('search'), input);
  }

  /** A shelf part of its own: a title, a line on it, and what it holds. */
  private block(title: string, text: string, ...body: Child[]): HTMLElement {
    return el('section', 'batch-block', el('header', '', el('h3', '', title), text ? el('p', '', text) : null), ...body);
  }

  private rollButtons(roll: (n: number) => void): HTMLElement {
    return el('div', 'batch-roll', button('batch-roll-btn', [icon('die'), 'Roll 1'], () => roll(1)), button('batch-roll-btn', [icon('die'), 'Roll 5'], () => roll(5)));
  }

  private shelfRaces(): Child[] {
    const q = this.query.trim().toLowerCase();
    const presets = PRESETS.filter((p) => !q || p.label.toLowerCase().includes(q));
    const roll = (n: number) => {
      const { powers } = this.host.dice();
      // A race from the studio's settings as a race (they may be a match's), rolled at the line's
      // length, as the studio's dice rolls at its own: a race is balanced to one length.
      const base = switchGame(this.host.base(), 'ball-race');
      base.timing.video = Math.min(this.host.maxSeconds, this.seconds);
      for (let k = 0; k < n; k++) {
        const cfg = randomMatchup(newSeed(), base, { powers });
        if (!cfg) continue;
        cfg.voice.script = '';
        this.items.push(this.fresh({ key: `race:${cfg.seed}:${k}`, game: 'ball-race', label: labelOf(cfg), source: { kind: 'race', config: cfg } }));
      }
      this.changed();
    };
    const balls = (p: (typeof PRESETS)[number]) => [p.config.a.color, p.config.b.color].map((c) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${c}"/></svg>`)}`);
    return [
      this.block('The dice', 'Brand-new matchups, as the studio’s dice rolls them.', this.rollButtons(roll)),
      this.searchBox('Search the matchups'),
      el('h3', 'batch-group-title', 'Built-in matchups'),
      el('ul', 'batch-picks', ...presets.map((p) => this.shelfRow(`preset:${p.id}`, p.label, '', balls(p), () => ({ key: `preset:${p.id}`, game: 'ball-race', label: p.label, source: { kind: 'preset', id: p.id } })))),
    ];
  }

  private shelfBattles(): Child[] {
    const flagItems: PickerItem[] = COUNTRIES.filter((c) => !this.draftFlags.includes(c.code)).map((c) => ({ id: c.code, label: c.name, icon: flagSrc(c.code), keys: [c.short, c.code, ALSO_CALLED[c.code] ?? ''] }));
    const picker = new Picker('Add a flag', (code) => {
      if (this.draftFlags.length < MAX_FLAGS && !this.draftFlags.includes(code)) this.draftFlags.push(code);
      this.paintShelf();
      this.shelf.querySelector<HTMLInputElement>('.batch-build .picker input')?.focus();
    });
    picker.setItems(flagItems);
    picker.value = '';
    picker.el.querySelector('input')?.setAttribute('placeholder', 'Type a country: srb, croatia, japan');
    const chips = this.draftFlags.map((code) =>
      el(
        'span',
        'batch-chip',
        img(flagSrc(code)),
        flagName(code),
        button('batch-chip-x', icon('close'), () => {
          this.draftFlags = this.draftFlags.filter((f) => f !== code);
          this.paintShelf();
        }, `Take ${flagName(code)} out`),
      ),
    );
    const addBattle = button('button small batch-add', [icon('plus'), 'Add to the line'], () => {
      const flags = [...this.draftFlags];
      this.add({ key: `battle:${flags.join('-')}:${newSeed()}`, game: 'arena-clash', label: flags.map(flagName).join(' vs '), source: { kind: 'battle', flags } });
      this.draftFlags = [];
      this.paint();
    });
    addBattle.disabled = this.draftFlags.length < MIN_FLAGS;
    this.diceRegion ??= this.host.dice().region;
    const counts = Array.from({ length: MAX_FLAGS - MIN_FLAGS + 1 }, (_, i): [string, string] => [String(MIN_FLAGS + i), `${MIN_FLAGS + i} flags`]);
    const roll = (n: number) => {
      for (let k = 0; k < n; k++) {
        const flags = randomBattle(newSeed(), this.host.base(), this.diceFlags, this.diceRegion!).battle.flags;
        this.items.push(this.fresh({ key: `battle:${flags.join('-')}:${newSeed()}`, game: 'arena-clash', label: flags.map(flagName).join(' vs '), source: { kind: 'battle', flags } }));
      }
      this.changed();
    };
    return [
      this.block(
        'The dice',
        'Random battles from a region, as the studio’s dice deals them.',
        el(
          'div',
          'batch-row',
          select(counts, String(this.diceFlags), (v) => (this.diceFlags = Number(v)), 'How many flags'),
          select(DICE_REGIONS.map((r): [DiceRegion, string] => [r.id, r.label]), this.diceRegion, (v) => (this.diceRegion = v), 'Where from'),
        ),
        this.rollButtons(roll),
      ),
      el(
        'section',
        'batch-block batch-build',
        el('header', '', el('h3', '', 'Build a battle'), el('p', '', `${MIN_FLAGS} to ${MAX_FLAGS} flags, typed to find them.`)),
        picker.el,
        chips.length ? el('div', 'batch-chips', ...chips) : null,
        el('div', 'batch-build-actions', addBattle),
      ),
    ];
  }

  private shelfMatches(): Child[] {
    const q = this.query.trim();
    const groups = CLASSICS.map((g) => ({ label: g.label, rows: g.matches.filter((m) => !q || search([{ id: 'x', label: `${sideName(m.home)} ${sideName(m.away)}`, keys: [m.home, m.away] }], q).length) })).filter((g) => g.rows.length);
    const sideIcon = (id: string) => kitIcon(side(id), 48);
    const lists = groups.map((g) =>
      el(
        'div',
        'batch-group',
        el('h3', 'batch-group-title', g.label),
        el(
          'ul',
          'batch-picks',
          ...g.rows.map((m) => {
            const key = `match:${m.mode}:${m.home}:${m.away}`;
            const label = `${sideName(m.home)} vs ${sideName(m.away)}`;
            return this.shelfRow(key, label, '', [sideIcon(m.home), sideIcon(m.away)], () => ({ key, game: 'goal-rush', label, source: { kind: 'match', mode: m.mode, home: m.home, away: m.away } }));
          }),
        ),
      ),
    );
    const d = this.draftMatch;
    const items = (mode: Mode): PickerItem[] => sidesOf(mode).map((s) => ({ id: s.id, label: s.name, icon: kitIcon(s, 48), hint: groupLabel(s), keys: [s.short, s.mark, ...s.keys] }));
    const pickers = (['home', 'away'] as const).map((which) => {
      const p = new Picker(which === 'home' ? 'Home' : 'Away', (id) => {
        d[which] = id;
        this.paintShelf();
      });
      p.setItems(items(d.mode));
      p.value = d[which];
      p.el.querySelector('input')?.setAttribute('placeholder', which === 'home' ? 'Home' : 'Away');
      return p;
    });
    const addMatch = button('button small batch-add', [icon('plus'), 'Add to the line'], () => {
      this.add({ key: `match:${d.mode}:${d.home}:${d.away}:${newSeed()}`, game: 'goal-rush', label: `${sideName(d.home)} vs ${sideName(d.away)}`, source: { kind: 'match', mode: d.mode, home: d.home, away: d.away } });
      this.draftMatch = { mode: d.mode, home: '', away: '' };
      this.paint();
    });
    addMatch.disabled = !d.home || !d.away || d.home === d.away;
    const { pools } = this.host.dice();
    this.diceMode ??= d.mode;
    this.dicePool ??= pools[this.diceMode];
    const roll = (n: number) => {
      for (let k = 0; k < n; k++) {
        const m = randomMatch(newSeed(), this.host.base(), this.diceMode!, this.dicePool!).match;
        this.items.push(this.fresh({ key: `match:${m.mode}:${m.home}:${m.away}:${newSeed()}`, game: 'goal-rush', label: `${sideName(m.home)} vs ${sideName(m.away)}`, source: { kind: 'match', mode: m.mode, home: m.home, away: m.away } }));
      }
      this.changed();
    };
    return [
      this.block(
        'The dice',
        'Random matches from a pool, as the studio’s dice deals them.',
        el(
          'div',
          'batch-row',
          select<Mode>([['clubs', 'Clubs'], ['players', 'Players']], this.diceMode, (v) => {
            this.diceMode = v;
            this.dicePool = pools[v];
            this.paintShelf();
          }, 'Clubs or players'),
          select(MATCH_POOLS[this.diceMode].map((p): [string, string] => [p.id, p.label]), this.dicePool, (v) => (this.dicePool = v), 'Which pool'),
        ),
        this.rollButtons(roll),
      ),
      // A match of your own, folded: the classic matches are what is picked most.
      (() => {
        const build = el(
          'details',
          'batch-block batch-build batch-fold',
          el('summary', '', el('span', '', el('h3', '', 'Build a match'), el('p', '', 'Two clubs, or two players, of your own.')), icon('right')),
          select<Mode>([['clubs', 'Clubs'], ['players', 'Players']], d.mode, (v) => {
            this.draftMatch = { mode: v, home: '', away: '' };
            this.paintShelf();
          }, 'Clubs or players'),
          el('div', 'batch-versus', pickers[0].el, el('span', 'batch-vs', 'vs'), pickers[1].el),
          el('div', 'batch-build-actions', addMatch),
        );
        build.open = Boolean(d.home || d.away);
        return build;
      })(),
      this.searchBox('Search the classic matches: real, zvezda, cr7'),
      ...lists,
      groups.length ? null : el('p', 'batch-none', 'No classic match has that name.'),
    ];
  }

  // ── The stage: the storyboard, or the take under way ──

  private paintStage(): void {
    if (this.running) {
      this.paintDock();
      return;
    }
    const slates = this.items.map((item, i) => this.slate(item, i));
    const next = this.items.length + 1;
    const placeholder = el('li', 'slate slate-next', el('div', 'poster poster-empty', el('span', 'poster-take', two(next)), el('p', '', this.items.length ? 'Pick more on the left: each joins the end.' : 'Pick clips on the left: they line up here, in the order they record.')));
    fill(
      this.stage,
      el(
        'header',
        'batch-stage-head',
        el('h3', '', 'The line'),
        this.items.length ? el('span', '', `${this.items.length} clip${this.items.length === 1 ? '' : 's'}. Drag a slate to move it; open one for every setting it has.`) : null,
      ),
      el('ol', 'storyboard', ...slates, placeholder),
    );
  }

  /** A clip in the line: its poster, its name and what is picked for it, its tools. */
  private slate(item: Item, i: number): HTMLElement {
    const locked = item.state === 'done';
    const card = el('li', `slate state-${item.state}`);
    card.dataset.game = item.game;
    const faces = facesOf(item);
    const winner = faces.find((f) => f.id === item.winner);
    const picked = [winner ? `${winner.name} wins` : item.game === 'ball-race' ? 'Winner as it balances' : 'Random winner', item.game === 'goal-rush' && item.margin !== 'random' ? MARGIN_LABELS[item.margin] : null].filter(Boolean).join(', ');
    const open = button('poster-open', this.poster(item, i, faces), () => this.openSettings(item), `Clip ${i + 1}, ${item.label}: its settings`);
    open.disabled = locked;
    const actions = locked
      ? null
      : el(
          'div',
          'slate-actions',
          button('slate-act', icon('tune'), () => this.openSettings(item), `Settings for clip ${i + 1}: every option, New game`),
          button('slate-act', icon('left'), () => this.moveTo(item, i - 1), `Move clip ${i + 1} earlier`),
          button('slate-act', icon('right'), () => this.moveTo(item, i + 1), `Move clip ${i + 1} later`),
          button('slate-act', icon('close'), () => this.remove(item), `Take clip ${i + 1} out of the line`),
        );
    const lengths = this.lengths(true);
    const options = winners(item);
    const tools = locked
      ? el('p', 'slate-state', icon('check'), 'Saved and on the server')
      : el(
          'div',
          'slate-tools',
          options ? select(options, item.winner, (v) => ((item.winner = v), this.changed()), `Clip ${i + 1}: who wins`, 'slate-select') : null,
          item.game === 'goal-rush' ? select(MARGINS.map((m): [Margin, string] => [m, m === 'random' ? 'Any score' : MARGIN_LABELS[m]]), item.margin, (v) => ((item.margin = v), this.changed()), `Clip ${i + 1}: goal difference`, 'slate-select') : null,
          select(lengths, item.seconds === null ? '' : String(item.seconds), (v) => ((item.seconds = v ? Number(v) : null), this.changed()), `Clip ${i + 1}: length`, 'slate-select'),
        );
    fill(
      card,
      el('div', 'slate-frame', open, actions),
      // The note goes in the caption: a slate is always three rows (poster, caption, tools), which the
      // storyboard lines up across the slates of one row.
      el(
        'div',
        'slate-caption',
        el('strong', '', item.label),
        el('span', '', picked),
        item.state === 'waiting' || item.state === 'done' ? null : el('span', `slate-chip ${item.state}`, STATE_LABELS[item.state]),
        item.note ? el('p', 'slate-note', icon('alert'), item.note) : null,
      ),
      tools,
    );
    if (!locked) this.draggable(card, item);
    return card;
  }

  /** Drag to move: the slate dropped on another takes its place, before or after it by the side it lands on. */
  private draggable(card: HTMLElement, item: Item): void {
    card.draggable = true;
    card.addEventListener('dragstart', (event) => {
      this.dragging = item;
      card.classList.add('dragging');
      event.dataTransfer?.setData('text/plain', item.label);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => {
      this.dragging = null;
      card.classList.remove('dragging');
      for (const c of this.stage.querySelectorAll('.drop-before, .drop-after')) c.classList.remove('drop-before', 'drop-after');
    });
    card.addEventListener('dragover', (event) => {
      if (!this.dragging || this.dragging === item) return;
      event.preventDefault();
      const box = card.getBoundingClientRect();
      const after = event.clientX > box.left + box.width / 2;
      card.classList.toggle('drop-after', after);
      card.classList.toggle('drop-before', !after);
    });
    card.addEventListener('dragleave', () => card.classList.remove('drop-before', 'drop-after'));
    card.addEventListener('drop', (event) => {
      event.preventDefault();
      const moving = this.dragging;
      if (!moving || moving === item) return;
      const after = card.classList.contains('drop-after');
      const from = this.items.indexOf(moving);
      let to = this.items.indexOf(item) + (after ? 1 : 0);
      if (from < to) to--;
      this.moveTo(moving, to);
    });
  }

  /**
   * A clip's poster, 9:16 and dark as its video: its take number as on a clapper, its length, its
   * sides glowing in their colours (two crests or balls one over the other, flags round a ring), their
   * names in the videos' lettering, the game, and a crown on the winner picked.
   */
  private poster(item: Item, i: number, faces = facesOf(item), big = false): HTMLElement {
    const winner = item.winner;
    const disc = (f: Face) => {
      const d = el('span', `poster-disc${f.pic ? '' : ' ball'}${winner === f.id ? ' won' : ''}`, f.pic ? img(f.pic) : el('b', '', f.short.slice(0, 1)), winner === f.id ? el('i', 'poster-crown', icon('crown')) : null);
      d.style.setProperty('--glow', f.color);
      return d;
    };
    let art: HTMLElement;
    if (item.game === 'arena-clash') {
      const ring = el('div', 'poster-ring');
      faces.forEach((f, k) => {
        const a = (k / faces.length) * Math.PI * 2 - Math.PI / 2;
        const d = disc(f);
        d.style.setProperty('--x', `${50 + Math.cos(a) * 38}%`);
        d.style.setProperty('--y', `${50 + Math.sin(a) * 38}%`);
        ring.append(d);
      });
      ring.style.setProperty('--n', String(faces.length));
      art = el('div', 'poster-art arena', ring);
    } else {
      const [a, b] = faces;
      art = el('div', 'poster-art duel', a ? disc(a) : null, el('span', 'poster-vs', 'VS'), b ? disc(b) : null);
    }
    const names = item.game === 'arena-clash' ? faces.map((f) => f.short).join('\n') : faces.map((f) => f.short).join('\nVS\n');
    const poster = el(
      'div',
      `poster${big ? ' big' : ''}`,
      el('span', 'poster-take', two(i + 1)),
      el('span', 'poster-len', `${this.secondsOf(item)} s`),
      art,
      el('p', `poster-names${item.game === 'arena-clash' ? ' many' : ''}`, names),
      el('span', 'poster-game', img(`/games/${item.game}.svg`), GAME_LABELS[item.game]),
      item.state === 'recording' ? el('span', 'poster-rec', el('i', ''), 'REC') : null,
      item.state === 'recording' || item.state === 'balancing' ? el('span', 'poster-bar', el('i', '')) : null,
      item.state === 'done' ? el('span', 'poster-done', icon('check')) : null,
    );
    poster.dataset.game = item.game;
    return poster;
  }

  /** While the line records: the take under way large, its seconds counting down, and the clips to come. */
  private paintDock(): void {
    const current = this.items.find((i) => i.state === 'recording' || i.state === 'balancing') ?? this.todo()[0];
    const at = current ? this.items.indexOf(current) : -1;
    const next = this.items.filter((i, k) => k > at && (i.state === 'waiting' || i.state === 'failed'));
    fill(
      this.stage,
      current
        ? el(
            'div',
            'dock-now',
            el('div', 'dock-poster', this.poster(current, at, facesOf(current), true)),
            el('div', 'dock-what', el('span', 'dock-count', ''), el('strong', '', current.label), el('span', 'dock-state', '')),
          )
        : null,
      next.length ? el('h3', 'dock-title', 'Next') : null,
      next.length ? el('ol', 'dock-next', ...next.map((item) => el('li', '', this.poster(item, this.items.indexOf(item), facesOf(item))))) : null,
    );
  }

  // ── The foot: the timeline, the line's settings, Record ──

  private lengths(withLine: boolean): [string, string][] {
    const out: [string, string][] = withLine ? [['', `${this.seconds} s, the line’s`]] : [];
    for (let s = MIN_VIDEO_SECONDS; s <= Math.min(this.host.maxSeconds, MAX_VIDEO_SECONDS); s += 5) out.push([String(s), `${s} s`]);
    return out;
  }

  /** The line as a timeline: a segment a clip, as wide as it is long, in its game's colour; a playhead while it records. */
  private timeline(): HTMLElement {
    const total = this.items.reduce((sum, i) => sum + this.secondsOf(i), 0) || 1;
    const bar = el(
      'div',
      'timeline',
      ...this.items.map((item, i) => {
        const seg = el('span', `timeline-seg state-${item.state}`, el('i', ''), el('b', '', two(i + 1)));
        seg.dataset.game = item.game;
        seg.style.flexGrow = String(this.secondsOf(item));
        seg.title = `${two(i + 1)} ${item.label}, ${this.secondsOf(item)} s`;
        return seg;
      }),
      el('span', 'timeline-head'),
    );
    bar.style.setProperty('--total', String(total));
    return bar;
  }

  private paintFoot(): void {
    const todo = this.todo();
    const done = this.items.filter((i) => i.state === 'done');
    const total = todo.reduce((sum, i) => sum + this.secondsOf(i) + TAKE_OVERHEAD, 0);
    if (this.running) {
      fill(
        this.foot,
        this.timeline(),
        el(
          'div',
          'batch-foot-row',
          el('p', 'batch-live', ''),
          button('button ghost', this.stopAfter ? 'It stops after this clip' : 'Stop after this clip', () => {
            this.stopAfter = true;
            this.paintFoot();
          }),
        ),
      );
      this.paintProgress();
      return;
    }
    const downloads = Object.assign(el('input'), { type: 'checkbox', checked: this.download });
    downloads.setAttribute('role', 'switch');
    downloads.addEventListener('change', () => {
      this.download = downloads.checked;
      this.save();
    });
    const go = button('batch-go', [el('span', 'batch-go-dot'), el('span', 'batch-go-text', el('b', '', todo.length ? `Record ${todo.length} clip${todo.length === 1 ? '' : 's'}` : 'Record'), todo.length ? el('small', '', `about ${duration(total)}`) : null)], () => {
      // In the click itself: the takes come after balancing, too late for the browser to let sound start.
      this.host.unlock();
      void this.run();
    });
    go.disabled = todo.length === 0;
    const uploading = this.host.uploading();
    fill(
      this.foot,
      this.items.length ? this.timeline() : null,
      el(
        'div',
        'batch-foot-row',
        el('label', 'batch-field', el('span', '', 'Every clip'), select(this.lengths(false), String(this.seconds), (v) => ((this.seconds = Number(v)), this.changed()), 'Length of every clip without its own')),
        el('label', 'switch batch-switch', downloads, el('span', '', 'Also save each to Downloads')),
        el(
          'p',
          'batch-sum',
          uploading ? `${uploading} still going up to the server…` : done.length && !todo.length ? `${done.length} saved. Next: Videos, Copy ${done.length} without texts, then /bouncereel-post.` : todo.length ? 'Keep this tab in front while it records; the screen stays on by itself.' : '',
        ),
        done.length ? button('button ghost small', 'Clear the saved', () => ((this.items = this.items.filter((i) => i.state !== 'done')), this.changed())) : null,
        go,
      ),
    );
  }

  /** Every 200 ms while the line records: the countdown, the reel on the slate, the playhead, the words. */
  private paintProgress(): void {
    const current = this.items.find((i) => i.state === 'recording' || i.state === 'balancing');
    const done = this.items.filter((i) => i.state === 'done').length;
    let fraction = 0;
    let left = 0;
    let words = `${done} of ${this.items.length} saved`;
    if (current) {
      const at = this.items.indexOf(current) + 1;
      const length = this.secondsOf(current);
      if (current.state === 'recording' && this.recordingSince) {
        const gone = (performance.now() - this.recordingSince) / 1000;
        fraction = Math.min(1, gone / length);
        left = Math.max(0, Math.ceil(length - gone));
      }
      const doing = current.state === 'balancing' ? 'Balancing' : this.recordingSince ? 'Recording' : 'Getting ready';
      words = `${doing} clip ${at} of ${this.items.length}, ${current.label}. ${done} saved.`;
      const count = this.stage.querySelector('.dock-count');
      if (count) count.textContent = current.state === 'recording' && this.recordingSince ? String(left) : '';
      const state = this.stage.querySelector('.dock-state');
      if (state) state.textContent = current.state === 'recording' && this.recordingSince ? `Recording, ${left} s left` : current.state === 'balancing' ? 'Balancing…' : 'Getting the sound and voice ready…';
      const bar = this.stage.querySelector<HTMLElement>('.dock-poster .poster-bar i');
      if (bar) bar.style.width = `${fraction * 100}%`;
      // The timeline's playhead: through the clips before, then this one's share.
      const before = this.items.slice(0, at - 1).reduce((sum, i) => sum + this.secondsOf(i), 0);
      const total = this.items.reduce((sum, i) => sum + this.secondsOf(i), 0) || 1;
      const head = this.foot.querySelector<HTMLElement>('.timeline-head');
      if (head) head.style.left = `${((before + fraction * length) / total) * 100}%`;
      const seg = this.foot.querySelectorAll<HTMLElement>('.timeline-seg')[at - 1];
      seg?.style.setProperty('--fill', String(fraction));
    }
    const live = this.foot.querySelector('.batch-live');
    if (live) live.textContent = words;
  }

  // ── A clip's settings, in a window over the board ──

  /**
   * Opens a clip's settings, to change for it alone: its poster beside them, following each change;
   * its game's card (as the studio's: the sides or flags, the winner, the goals, a new match or
   * battle or race, the dice), its length, sound and look, then the studio's settings tabs on the
   * same config. Nothing is kept until Save; a change of sides, flags or matchup is a new seed.
   */
  private openSettings(item: Item): void {
    if (this.running) return;
    const draft = this.configFor(item);
    const at = this.items.indexOf(item);
    const card = el('section', 'sheet-card');
    const video = el('section', 'sheet-card');
    const tabs = el('div', 'settings sheet-tabs');
    const panel = new Panel(tabs, () => draft, () => undefined);
    // The studio's panel names its tabs by id: these are the window's own, so the page keeps one of each.
    for (const node of tabs.querySelectorAll<HTMLElement>('[id]')) node.id = `batch-${node.id}`;
    for (const attr of ['aria-controls', 'aria-labelledby']) for (const node of tabs.querySelectorAll<HTMLElement>(`[${attr}]`)) node.setAttribute(attr, `batch-${node.getAttribute(attr)}`);
    const preview = el('div', 'sheet-poster');
    const title = el('h2', '');
    // The poster as the clip will be: the draft read as a clip of the line.
    const asItem = (): Item => ({
      ...item,
      config: draft,
      game: draft.game,
      label: labelOf(draft),
      seconds: draft.timing.video,
      winner: draft.game === 'arena-clash' ? draft.battle.winner : draft.game === 'goal-rush' ? draft.match.winner : '',
      margin: draft.game === 'goal-rush' ? draft.match.margin : 'random',
      state: 'waiting',
    });
    const paintPoster = () => {
      const now = asItem();
      title.textContent = now.label;
      fill(preview, this.poster(now, at, facesOf(now), true));
    };
    const paint = () => {
      paintPoster();
      this.paintGameCard(card, draft, paint);
      this.paintVideoCard(video, draft, paintPoster);
      panel.refresh();
    };
    // A select or switch in the cards changes the poster at once (the winner's crown, the length).
    for (const part of [card, video]) part.addEventListener('change', paintPoster);
    const save = button('button sheet-save', [icon('check'), 'Save'], () => {
      const now = asItem();
      Object.assign(item, { config: structuredClone(draft), game: now.game, label: now.label, seconds: now.seconds, winner: now.winner, margin: now.margin, note: '' });
      if (item.state === 'failed') item.state = 'waiting';
      this.modal.close();
      this.changed();
    });
    this.modal.dataset.game = draft.game;
    fill(
      this.modal,
      el(
        'div',
        'sheet',
        el('aside', 'sheet-side', preview, el('p', '', 'It balances when it records, to this winner and length.')),
        el(
          'div',
          'sheet-main',
          el('header', 'sheet-head', el('div', 'sheet-titles', el('p', '', `Clip ${at + 1} of the line, ${GAME_LABELS[draft.game]}`), title), button('icon-button', icon('close'), () => this.modal.close(), 'Close without saving')),
          el('div', 'sheet-body', card, video, el('section', 'sheet-card sheet-more', el('h3', '', 'Everything else the studio has'), tabs)),
          el('footer', 'sheet-foot', button('button ghost', 'Cancel', () => this.modal.close()), save),
        ),
      ),
    );
    paint();
    this.modal.showModal();
    save.focus();
  }

  /** The clip's game card: as the studio's matchup, battle or match card, its preview the poster beside it. */
  private paintGameCard(card: HTMLElement, draft: Config, repaint: () => void): void {
    const fresh = () => {
      draft.seed = newSeed();
      draft.voice.script = '';
    };
    const action = (label: string, run: () => void, hint: string) => {
      const b = button('batch-roll-btn', [icon('die'), label], () => {
        run();
        repaint();
      });
      b.title = hint;
      return b;
    };
    if (draft.game === 'goal-rush') {
      const m = draft.match;
      const items = sidesOf(m.mode).map((s): PickerItem => ({ id: s.id, label: s.name, icon: kitIcon(s, 48), hint: groupLabel(s), keys: [s.short, s.mark, ...s.keys] }));
      const pickers = (['home', 'away'] as const).map((which) => {
        const picker = new Picker(which === 'home' ? 'Home' : 'Away', (id) => {
          const other = which === 'home' ? 'away' : 'home';
          // The other side picked swaps the two, as in the studio.
          if (id === m[other]) m[other] = m[which];
          m[which] = id;
          if (m.winner !== m.home && m.winner !== m.away) m.winner = '';
          fresh();
          repaint();
        });
        picker.setItems(items);
        picker.value = m[which];
        return picker;
      });
      const { pools } = this.host.dice();
      fill(
        card,
        el('h3', '', 'The match'),
        el(
          'div',
          'sheet-grid',
          el('label', 'batch-field', el('span', '', 'Clubs or players'), select<Mode>([['clubs', 'Clubs'], ['players', 'Players']], m.mode, (v) => {
            const next = randomMatch(newSeed(), draft, v, pools[v]);
            draft.match = { ...next.match, winner: '', margin: m.margin };
            draft.seed = next.seed;
            draft.voice.script = '';
            repaint();
          }, 'Clubs or players')),
        ),
        el('div', 'batch-versus', pickers[0].el, el('span', 'batch-vs', 'vs'), pickers[1].el),
        // The sides' columns, an empty "vs" between: winner and goals stand under the two sides.
        el(
          'div',
          'batch-versus',
          el('label', 'batch-field', el('span', '', 'Winner'), select([['', 'Random'], [m.home, sideName(m.home)], [m.away, sideName(m.away)]], m.winner, (v) => (m.winner = v), 'Who wins')),
          el('span', 'batch-vs'),
          el('label', 'batch-field', el('span', '', 'Goal difference'), select(MARGINS.map((x): [Margin, string] => [x, MARGIN_LABELS[x]]), m.margin, (v) => (m.margin = v), 'Goal difference')),
        ),
        el('div', 'batch-roll', action('New match', () => fresh(), 'The same two sides, a new match'), action('Random sides', () => {
          const next = randomMatch(newSeed(), draft, m.mode, pools[m.mode]);
          draft.match = { ...next.match, winner: '', margin: m.margin };
          draft.seed = next.seed;
          draft.voice.script = '';
        }, 'Two new sides from where the dice picks')),
      );
      return;
    }
    if (draft.game === 'arena-clash') {
      const b = draft.battle;
      const picker = new Picker('Add a flag', (code) => {
        if (b.flags.length < MAX_FLAGS && !b.flags.includes(code)) b.flags.push(code);
        fresh();
        repaint();
      });
      picker.setItems(COUNTRIES.filter((c) => !b.flags.includes(c.code)).map((c) => ({ id: c.code, label: c.name, icon: flagSrc(c.code), keys: [c.short, c.code, ALSO_CALLED[c.code] ?? ''] })));
      picker.value = '';
      picker.el.querySelector('input')?.setAttribute('placeholder', 'Add a flag: type a country');
      const region = this.diceRegion ?? this.host.dice().region;
      fill(
        card,
        el('h3', '', 'The battle'),
        el(
          'div',
          'batch-chips',
          ...b.flags.map((code) => {
            const out = button('batch-chip-x', icon('close'), () => {
              if (b.flags.length <= MIN_FLAGS) return;
              b.flags = b.flags.filter((f) => f !== code);
              if (b.winner === code) b.winner = '';
              fresh();
              repaint();
            }, `Take ${flagName(code)} out`);
            out.disabled = b.flags.length <= MIN_FLAGS;
            return el('span', 'batch-chip', img(flagSrc(code)), flagName(code), out);
          }),
        ),
        b.flags.length < MAX_FLAGS ? picker.el : null,
        el('div', 'sheet-grid', el('label', 'batch-field', el('span', '', 'Winner'), select([['', 'Random'], ...b.flags.map((f): [string, string] => [f, flagName(f)])], b.winner, (v) => (b.winner = v), 'Who wins'))),
        el('div', 'batch-roll', action('New battle', () => fresh(), 'The same flags, a new battle'), action('Random flags', () => {
          const next = randomBattle(newSeed(), draft, b.flags.length, region);
          draft.battle = { ...next.battle, winner: '' };
          draft.seed = next.seed;
          draft.voice.script = '';
        }, 'As many new flags, from where the dice picks')),
      );
      return;
    }
    const { powers } = this.host.dice();
    const matchup = select<string>([['', 'A built-in matchup…'], ...PRESETS.map((p): [string, string] => [p.id, p.label])], '', (id) => {
      const preset = PRESETS.find((p) => p.id === id);
      if (!preset) return;
      const next = structuredClone(preset.config);
      next.voice = { ...next.voice, voice: draft.voice.voice };
      next.timing = { ...next.timing, video: draft.timing.video, gap: draft.timing.gap };
      next.look = structuredClone(draft.look);
      next.sound = { ...next.sound, track: draft.sound.track };
      Object.assign(draft, next);
      fresh();
      repaint();
    }, 'A built-in matchup');
    fill(
      card,
      el('h3', '', 'The race'),
      el('div', 'sheet-grid', el('label', 'batch-field', el('span', '', 'Matchup'), matchup)),
      el('div', 'batch-roll', action('New race', () => fresh(), 'The same two balls, a new race'), action('New matchup', () => {
        const next = randomMatchup(newSeed(), draft, { powers });
        if (!next) return;
        next.voice.script = '';
        Object.assign(draft, next);
      }, 'Two new balls, as the dice rolls them')),
      el('p', 'sheet-note', 'Its balls, layers and powers are under Balls below.'),
    );
  }

  /** The clip's length, sound, look and follow button, as the studio's block above its tabs. */
  private paintVideoCard(card: HTMLElement, draft: Config, changed: () => void): void {
    const lengths = this.lengths(false);
    if (!lengths.some(([v]) => Number(v) === draft.timing.video)) lengths.push([String(draft.timing.video), `${draft.timing.video} s`]);
    const name = `batch-track-${Math.random().toString(36).slice(2, 8)}`;
    const track = el(
      'div',
      'track',
      ...SOUNDS.map((sound) => {
        const input = Object.assign(el('input'), { type: 'radio', name, value: sound, checked: draft.sound.track === sound });
        input.addEventListener('change', () => input.checked && (draft.sound.track = sound as Sound));
        return el('label', '', input, el('span', '', SOUND_LABELS[sound]));
      }),
    );
    track.setAttribute('role', 'radiogroup');
    track.setAttribute('aria-label', 'Sound');
    const follow = Object.assign(el('input'), { type: 'checkbox', checked: draft.look.follow });
    follow.setAttribute('role', 'switch');
    follow.addEventListener('change', () => (draft.look.follow = follow.checked));
    fill(
      card,
      el('h3', '', 'The video'),
      el(
        'div',
        'sheet-grid',
        el('label', 'batch-field', el('span', '', 'Length'), select(lengths, String(draft.timing.video), (v) => {
          draft.timing.video = Number(v);
          changed();
        }, 'Length')),
        draft.game === 'ball-race' ? el('label', 'batch-field', el('span', '', 'Look'), select(LOOKS.map((l): [string, string] => [l, LOOK_LABELS[l]]), draft.look.skin, (v) => (draft.look.skin = v as Config['look']['skin']), 'Look')) : null,
      ),
      el('div', 'batch-field', el('span', '', 'Sound'), track),
      el('label', 'switch batch-switch', follow, el('span', '', 'Ask viewers to follow')),
    );
  }
}
