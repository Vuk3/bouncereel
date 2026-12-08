import { GAME_LABELS, LOOK_LABELS, LOOKS, MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS, SOUND_LABELS, SOUNDS, type Game, type Sound } from '../shared/features.ts';
import { COUNTRIES, DICE_REGIONS, ALSO_CALLED, flagName, type DiceRegion } from './battle/countries.ts';
import { flagSrc } from './battle/flags.ts';
import { MARGINS, PRESETS, switchGame, type Config, type Margin, type Mode } from './config.ts';
import { CLASSICS } from './football/classics.ts';
import { kitIcon } from './football/kits.ts';
import { MATCH_POOLS, groupLabel, side, sideName, sidesOf } from './football/teams.ts';
import { randomBattle } from './sim/battle-balance.ts';
import { MAX_FLAGS, MIN_FLAGS } from './sim/battle.ts';
import { randomMatch } from './sim/match-balance.ts';
import { randomMatchup } from './sim/balance.ts';
import { Panel } from './ui/panel.ts';
import { Picker, search, type PickerItem } from './ui/picker.ts';

// A batch of takes, a superadmin's (the studio's Batch, beside Record): clips picked from the three
// games into a line, in the order they are picked, each with its own winner, goals and length or
// all of them the line's length, then recorded one after another while nobody watches. Each take is
// the studio's own Record (app.ts recordTake): saved to the library, sent to the server and so into
// the Publishing plan; to Downloads too when asked. A zip at the end was weighed and left: the
// browser would hold every file (3–4 GB for twenty) until then, and a failure late in the line would
// lose them all; this way each take is safe the moment it ends.
//
// A clip's settings open in a window over the board (its sliders icon): its game's card as the
// studio has it (the sides or the flags, the winner, the goals, New match, New battle, New race, the
// dice), its length, sound and look, and under them the studio's own settings tabs (src/ui/panel.ts,
// the same fields): every option the studio offers, for that clip alone. Save keeps them with it.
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

/** Where a clip comes from, before the studio sets it: a built-in matchup, a race the dice rolled, flags, two sides. */
type Source =
  | { kind: 'preset'; id: string }
  | { kind: 'race'; config: Config }
  | { kind: 'battle'; flags: string[] }
  | { kind: 'match'; mode: Mode; home: string; away: string };

type State = 'waiting' | 'balancing' | 'recording' | 'done' | 'failed';

interface Item {
  /** What it is, to tell it in the shelf: `preset:<id>`, `match:<mode>:<home>:<away>`, a battle's flags, a roll's own. */
  key: string;
  game: Game;
  label: string;
  source: Source;
  /** Set in the studio (Save to the line): every setting of it, its own; null until then. */
  config: Config | null;
  /** '' for whichever balancing gives. */
  winner: string;
  margin: Margin;
  /** Its own length; null for the line's. */
  seconds: number | null;
  state: State;
  note: string;
}

interface Saved {
  items: Item[];
  seconds: number;
  download: boolean;
}

const MARGIN_LABELS: Record<Margin, string> = { random: 'Random', one: '1 goal', 'two-three': '2–3 goals', 'four-plus': '4+ goals' };
const STATE_LABELS: Record<State, string> = { waiting: 'Waiting', balancing: 'Balancing…', recording: 'Recording', done: 'Saved', failed: 'Failed' };
/** A take's time beyond its length: the narrator's lines, the sound starting, the file written and saved (measured, about). */
const TAKE_OVERHEAD = 8;

const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  close: ['M6 6l12 12M18 6 6 18'],
  tune: ['M4 7h10M18 7h2M4 17h4M12 17h8', 'M16 5v4M10 15v4'],
  up: ['m6 14 6-6 6 6'],
  down: ['m6 10 6 6 6-6'],
  die: ['M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4Z', 'M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01'],
  plus: ['M12 5v14M5 12h14'],
  record: ['M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z'],
  search: ['m20 20-4.2-4.2M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z'],
  check: ['m5 12.5 4.5 4.5L19 7.5'],
  grip: ['M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'],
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

function select<T extends string>(options: [T, string][], value: T, onChange: (v: T) => void, label: string): HTMLSelectElement {
  const s = el('select', 'batch-select', ...options.map(([v, text]) => Object.assign(el('option', '', text), { value: v })));
  s.value = value;
  s.setAttribute('aria-label', label);
  s.addEventListener('change', () => onChange(s.value as T));
  return s;
}

const newSeed = () => String(1 + Math.floor(Math.random() * 999_999));
const minutes = (s: number) => (s < 90 ? `${Math.max(1, Math.round(s / 60))} min` : `${Math.round(s / 60)} min`);

/** A clip's name in the line: the two balls, the flags, the two sides. */
function labelOf(cfg: Config): string {
  if (cfg.game === 'arena-clash') return cfg.battle.flags.map(flagName).join(' vs ');
  if (cfg.game === 'goal-rush') return `${sideName(cfg.match.home)} vs ${sideName(cfg.match.away)}`;
  return `${cfg.a.name || 'Ball A'} vs ${cfg.b.name || 'Ball B'}`;
}

/** Who can win a clip, for its Winner: Random, then each flag or side; a race's winner is balancing's. */
function winners(item: Item): [string, string][] | null {
  const cfg = item.config;
  if (item.game === 'arena-clash') {
    const flags = cfg?.battle.flags ?? (item.source.kind === 'battle' ? item.source.flags : []);
    return [['', 'Random'], ...flags.map((f): [string, string] => [f, flagName(f)])];
  }
  if (item.game === 'goal-rush') {
    const m = cfg?.match ?? (item.source.kind === 'match' ? item.source : null);
    return m ? [['', 'Random'], [m.home, sideName(m.home)], [m.away, sideName(m.away)]] : null;
  }
  return null;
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
  /** The studio's own settings when the board opened: put back when it closes. */
  private stash: Config | null = null;
  private touched = false;

  private readonly board: HTMLElement;
  private readonly shelf: HTMLElement;
  private readonly line: HTMLElement;
  private readonly foot: HTMLElement;
  private readonly head: HTMLElement;
  private readonly modal: HTMLDialogElement;
  /** Arena Clash's battle being built, and Goal Rush's match. */
  private draftFlags: string[] = [];
  private draftMatch: { mode: Mode; home: string; away: string } = { mode: 'clubs', home: '', away: '' };
  private diceFlags = 3;
  /** The shelf's dice: where battles and matches are rolled from, the studio's own until changed here. */
  private diceRegion: DiceRegion | null = null;
  private diceMode: Mode | null = null;
  private dicePool: string | null = null;

  constructor(host: BatchHost) {
    this.host = host;
    this.storageKey = `bouncereel:batch:v1:${host.accountId}`;
    this.load();
    this.head = el('header', 'batch-head');
    this.shelf = el('section', 'batch-shelf');
    this.line = el('section', 'batch-line');
    this.foot = el('footer', 'batch-foot');
    this.board = el('div', 'batch', this.head, el('div', 'batch-body', this.shelf, this.line), this.foot);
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
    // The studio as it was before the line: a clip opened or recorded leaves it as it found it.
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

  private add(item: Omit<Item, 'config' | 'winner' | 'margin' | 'seconds' | 'state' | 'note'>): void {
    this.items.push({ ...item, config: null, winner: '', margin: 'random', seconds: null, state: 'waiting', note: '' });
    this.changed();
  }

  /** The shelf's rows toggle: picked once, it joins the end of the line; picked again, it leaves. */
  private toggle(key: string, make: () => Omit<Item, 'config' | 'winner' | 'margin' | 'seconds' | 'state' | 'note'>): void {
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

  private move(item: Item, by: number): void {
    const from = this.items.indexOf(item);
    const to = Math.max(0, Math.min(this.items.length - 1, from + by));
    if (from === to) return;
    this.items.splice(from, 1);
    this.items.splice(to, 0, item);
    this.changed();
  }

  private secondsOf(item: Item): number {
    return item.seconds ?? this.seconds;
  }

  /** The settings a clip records with: set in the studio, else from where it comes, with its winner, goals and length. */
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
    cfg.timing.video = Math.min(this.host.maxSeconds, this.secondsOf(item));
    if (cfg.game === 'arena-clash') cfg.battle.winner = cfg.battle.flags.includes(item.winner) ? item.winner : '';
    if (cfg.game === 'goal-rush') {
      cfg.match.winner = item.winner === cfg.match.home || item.winner === cfg.match.away ? item.winner : '';
      cfg.match.margin = item.margin;
    }
    return cfg;
  }

  // (A clip's settings window is at the end of the class.)

  // ── Recording the line ──

  private async run(): Promise<void> {
    const todo = this.items.filter((i) => i.state === 'waiting' || i.state === 'failed');
    if (!todo.length || this.running) return;
    this.running = true;
    this.stopAfter = false;
    this.touched = true;
    this.board.classList.add('running');
    await this.keepAwake();
    this.tick = window.setInterval(() => this.paintProgress(), 250);
    for (const item of todo) {
      if (this.stopAfter) break;
      if (!this.items.includes(item)) continue;
      item.state = 'balancing';
      item.note = '';
      this.changed();
      const balanced = await this.host.balance(this.configFor(item));
      if (!balanced) {
        item.state = 'failed';
        item.note = item.game === 'ball-race' ? 'It would not balance at this length: try another length, or open it to change it.' : 'It would not balance with this winner and length: try Random, or another length.';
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
    if (this.board.hidden && !this.running) return;
    this.paintHead();
    this.paintShelf();
    this.paintLine();
    this.paintFoot();
  }

  private paintHead(): void {
    const done = this.items.filter((i) => i.state === 'done').length;
    fill(this.head, 
      el(
        'div',
        'batch-titles',
        el('h2', '', 'Batch'),
        el(
          'p',
          '',
          this.running
            ? `Recording the line: ${done} of ${this.items.length} saved. Keep this tab in front; the screen stays on by itself.`
            : 'Pick clips in the order they should record. Each is saved to Videos and sent to the server, into the Publishing plan.',
        ),
      ),
      this.running ? null : button('icon-button batch-x', icon('close'), () => this.close(), 'Close the batch'),
    );
  }

  private paintShelf(): void {
    if (this.running) {
      fill(this.shelf, );
      return;
    }
    const tabs = el(
      'div',
      'batch-tabs',
      ...(['ball-race', 'arena-clash', 'goal-rush'] as Game[]).map((g) => {
        const t = button(`batch-tab${g === this.tab ? ' on' : ''}`, [el('img', '', ''), GAME_LABELS[g]], () => {
          this.tab = g;
          this.query = '';
          this.paintShelf();
        });
        const img = t.querySelector('img')!;
        img.src = `/games/${g}.svg`;
        img.alt = '';
        t.dataset.game = g;
        t.setAttribute('aria-pressed', String(g === this.tab));
        return t;
      }),
    );
    const body: Child[] = this.tab === 'goal-rush' ? this.shelfMatches() : this.tab === 'arena-clash' ? this.shelfBattles() : this.shelfRaces();
    fill(this.shelf, tabs, ...body);
    this.shelf.dataset.game = this.tab;
  }

  /** The number a shelf row carries while its clip is in the line: its place there. */
  private placeOf(key: string): number {
    return this.items.findIndex((i) => i.key === key && i.state !== 'done') + 1;
  }

  private shelfRow(key: string, label: string, hint: string, pictures: string[], make: () => Omit<Item, 'config' | 'winner' | 'margin' | 'seconds' | 'state' | 'note'>): HTMLElement {
    const place = this.placeOf(key);
    const row = button(
      `batch-pick${place ? ' on' : ''}`,
      [
        el('span', 'batch-pick-box', place ? String(place) : ''),
        el('span', 'batch-pick-pics', ...pictures.slice(0, 4).map((src) => Object.assign(el('img'), { src, alt: '', loading: 'lazy' }))),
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

  private shelfRaces(): Child[] {
    const q = this.query.trim().toLowerCase();
    const presets = PRESETS.filter((p) => !q || p.label.toLowerCase().includes(q));
    const rolled = this.items.filter((i) => i.source.kind === 'race' && i.state !== 'done');
    const roll = (n: number) => {
      const { powers } = this.host.dice();
      for (let k = 0; k < n; k++) {
        const cfg = randomMatchup(newSeed(), this.host.base(), { powers });
        if (!cfg) continue;
        cfg.voice.script = '';
        this.items.push({ key: `race:${cfg.seed}:${k}`, game: 'ball-race', label: labelOf(cfg), source: { kind: 'race', config: cfg }, config: null, winner: '', margin: 'random', seconds: null, state: 'waiting', note: '' });
      }
      this.changed();
    };
    return [
      this.searchBox('Search the matchups'),
      el('h3', 'batch-shelf-title', 'Built-in matchups'),
      el('ul', 'batch-picks', ...presets.map((p) => this.shelfRow(`preset:${p.id}`, p.label, 'Balanced to its length when it records', [], () => ({ key: `preset:${p.id}`, game: 'ball-race', label: p.label, source: { kind: 'preset', id: p.id } })))),
      el(
        'div',
        'batch-dice',
        el('div', '', el('h3', 'batch-shelf-title', 'The dice'), el('p', '', 'Brand-new matchups, as the studio’s dice rolls them.', rolled.length ? ` ${rolled.length} rolled in the line.` : '')),
        el('div', 'batch-dice-actions', button('button ghost small', [icon('die'), 'Roll 1'], () => roll(1)), button('button ghost small', [icon('die'), 'Roll 5'], () => roll(5))),
      ),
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
        Object.assign(el('img'), { src: flagSrc(code), alt: '' }),
        flagName(code),
        button('batch-chip-x', icon('close'), () => {
          this.draftFlags = this.draftFlags.filter((f) => f !== code);
          this.paintShelf();
        }, `Take ${flagName(code)} out`),
      ),
    );
    const addBattle = button('button small', [icon('plus'), 'Add to the line'], () => {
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
        const cfg = randomBattle(newSeed(), this.host.base(), this.diceFlags, this.diceRegion!);
        const flags = cfg.battle.flags;
        this.items.push({ key: `battle:${flags.join('-')}:${newSeed()}`, game: 'arena-clash', label: flags.map(flagName).join(' vs '), source: { kind: 'battle', flags }, config: null, winner: '', margin: 'random', seconds: null, state: 'waiting', note: '' });
      }
      this.changed();
    };
    const battles = this.items.filter((i) => i.game === 'arena-clash' && i.state !== 'done');
    return [
      el(
        'div',
        'batch-build',
        el('h3', 'batch-shelf-title', 'Build a battle'),
        el('p', '', `${MIN_FLAGS} to ${MAX_FLAGS} flags: type a country to find it (srb, erb, srbija).`),
        picker.el,
        chips.length ? el('div', 'batch-chips', ...chips) : null,
        el('div', 'batch-build-actions', addBattle),
      ),
      el(
        'div',
        'batch-dice',
        el('div', '', el('h3', 'batch-shelf-title', 'The dice'), el('p', '', 'Random battles from a region, as the studio’s dice deals them.')),
        el(
          'div',
          'batch-dice-actions',
          select(counts, String(this.diceFlags), (v) => (this.diceFlags = Number(v)), 'How many flags'),
          select(DICE_REGIONS.map((r): [DiceRegion, string] => [r.id, r.label]), this.diceRegion, (v) => (this.diceRegion = v), 'Where from'),
          button('button ghost small', [icon('die'), 'Roll 1'], () => roll(1)),
          button('button ghost small', [icon('die'), 'Roll 5'], () => roll(5)),
        ),
      ),
      battles.length
        ? el('p', 'batch-shelf-note', `${battles.length} battle${battles.length === 1 ? '' : 's'} in the line: set each one’s winner there, or open its settings.`)
        : el('p', 'batch-shelf-note', 'A battle you add joins the end of the line.'),
    ];
  }

  private shelfMatches(): Child[] {
    const q = this.query.trim();
    const groups = CLASSICS.map((g) => {
      const rows = g.matches.filter((m) => !q || search([{ id: 'x', label: `${sideName(m.home)} ${sideName(m.away)}`, keys: [m.home, m.away] }], q).length);
      return { label: g.label, rows };
    }).filter((g) => g.rows.length);
    const sideIcon = (id: string) => kitIcon(side(id), 48);
    const lists = groups.map((g) =>
      el(
        'div',
        'batch-group',
        el('h3', 'batch-shelf-title', g.label),
        el(
          'ul',
          'batch-picks',
          ...g.rows.map((m) => {
            const key = `match:${m.mode}:${m.home}:${m.away}`;
            return this.shelfRow(key, `${sideName(m.home)} vs ${sideName(m.away)}`, m.mode === 'players' ? 'Players' : '', [sideIcon(m.home), sideIcon(m.away)], () => ({
              key,
              game: 'goal-rush',
              label: `${sideName(m.home)} vs ${sideName(m.away)}`,
              source: { kind: 'match', mode: m.mode, home: m.home, away: m.away },
            }));
          }),
        ),
      ),
    );
    // A match of your own: two sides of one kind.
    const d = this.draftMatch;
    const items = (mode: Mode): PickerItem[] => sidesOf(mode).map((s) => ({ id: s.id, label: s.name, icon: kitIcon(s, 48), hint: groupLabel(s), keys: [s.short, s.mark, ...s.keys] }));
    const pickers = (['home', 'away'] as const).map((which) => {
      const p = new Picker(which === 'home' ? 'Home' : 'Away', (id) => {
        d[which] = id;
        this.paintShelf();
      });
      p.setItems(items(d.mode));
      p.value = d[which];
      return p;
    });
    const mode = select<Mode>([['clubs', 'Clubs'], ['players', 'Players']], d.mode, (v) => {
      this.draftMatch = { mode: v, home: '', away: '' };
      this.paintShelf();
    }, 'Clubs or players');
    const addMatch = button('button small', [icon('plus'), 'Add to the line'], () => {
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
        const cfg = randomMatch(newSeed(), this.host.base(), this.diceMode!, this.dicePool!);
        const m = cfg.match;
        this.items.push({ key: `match:${m.mode}:${m.home}:${m.away}:${newSeed()}`, game: 'goal-rush', label: `${sideName(m.home)} vs ${sideName(m.away)}`, source: { kind: 'match', mode: m.mode, home: m.home, away: m.away }, config: null, winner: '', margin: 'random', seconds: null, state: 'waiting', note: '' });
      }
      this.changed();
    };
    return [
      this.searchBox('Search the classic matches: real, zvezda, cr7'),
      ...lists,
      groups.length ? null : el('p', 'batch-shelf-note', 'No classic match has that name.'),
      el(
        'div',
        'batch-build',
        el('h3', 'batch-shelf-title', 'Build a match'),
        el('div', 'batch-build-row', mode, pickers[0].el, el('span', 'batch-vs', 'vs'), pickers[1].el),
        el('div', 'batch-build-actions', addMatch),
      ),
      el(
        'div',
        'batch-dice',
        el('div', '', el('h3', 'batch-shelf-title', 'The dice'), el('p', '', 'Random matches from a pool, as the studio’s dice deals them.')),
        el(
          'div',
          'batch-dice-actions',
          select<Mode>([['clubs', 'Clubs'], ['players', 'Players']], this.diceMode, (v) => {
            this.diceMode = v;
            this.dicePool = pools[v];
            this.paintShelf();
          }, 'Clubs or players'),
          select(MATCH_POOLS[this.diceMode].map((p): [string, string] => [p.id, p.label]), this.dicePool, (v) => (this.dicePool = v), 'Which pool'),
          button('button ghost small', [icon('die'), 'Roll 1'], () => roll(1)),
          button('button ghost small', [icon('die'), 'Roll 5'], () => roll(5)),
        ),
      ),
    ];
  }

  private paintLine(): void {
    const lengths = (withAll: boolean): [string, string][] => {
      const out: [string, string][] = withAll ? [['', `Line (${this.seconds} s)`]] : [];
      for (let s = MIN_VIDEO_SECONDS; s <= Math.min(this.host.maxSeconds, MAX_VIDEO_SECONDS); s += 5) out.push([String(s), `${s} s`]);
      return out;
    };
    const tickets = this.items.map((item, i) => {
      const winnerOptions = winners(item);
      const tools: Child[] = [];
      if (winnerOptions) tools.push(el('label', 'batch-tool', el('span', '', 'Winner'), select(winnerOptions, item.winner, (v) => ((item.winner = v), this.changed()), `Clip ${i + 1}: who wins`)));
      else tools.push(el('span', 'batch-tool quiet', 'Winner as it balances'));
      if (item.game === 'goal-rush') tools.push(el('label', 'batch-tool', el('span', '', 'Goals'), select(MARGINS.map((m): [Margin, string] => [m, MARGIN_LABELS[m]]), item.margin, (v) => ((item.margin = v), this.changed()), `Clip ${i + 1}: goal difference`)));
      tools.push(el('label', 'batch-tool', el('span', '', 'Length'), select(lengths(true), item.seconds === null ? '' : String(item.seconds), (v) => ((item.seconds = v ? Number(v) : null), this.changed()), `Clip ${i + 1}: length`)));
      const locked = this.running || item.state === 'done';
      const ticket = el(
        'li',
        `batch-ticket state-${item.state}`,
        el('span', 'batch-num', item.state === 'done' ? icon('check') : el('b', '', String(i + 1).padStart(2, '0')), el('i', 'batch-fill')),
        el(
          'div',
          'batch-ticket-main',
          el(
            'div',
            'batch-ticket-top',
            el('strong', 'batch-ticket-name', item.label),
            el('span', 'batch-ticket-meta', `${GAME_LABELS[item.game]}${item.config ? ', its own settings' : ''}`),
            el('span', `batch-state ${item.state}`, item.state === 'recording' && this.recordingSince ? '' : STATE_LABELS[item.state]),
          ),
          locked ? null : el('div', 'batch-tools', ...tools),
          item.note ? el('p', 'batch-ticket-note', item.note) : null,
        ),
        locked
          ? null
          : el(
              'div',
              'batch-ticket-actions',
              button('icon-button small batch-open-studio', icon('tune'), () => this.openSettings(item), `Settings for clip ${i + 1}: every option, New game`),
              button('icon-button small', icon('up'), () => this.move(item, -1), `Move clip ${i + 1} up`),
              button('icon-button small', icon('down'), () => this.move(item, 1), `Move clip ${i + 1} down`),
              button('icon-button small', icon('close'), () => this.remove(item), `Take clip ${i + 1} out of the line`),
            ),
      );
      ticket.dataset.game = item.game;
      return ticket;
    });
    fill(this.line, 
      el('header', 'batch-line-head', el('h3', '', 'The line'), this.items.length ? el('span', '', `${this.items.length} clip${this.items.length === 1 ? '' : 's'}`) : null),
      tickets.length
        ? el('ol', 'batch-tickets', ...tickets)
        : el('div', 'batch-empty', el('strong', '', 'Nothing in the line yet.'), el('p', '', 'Pick matches, battles and races on the left: each joins the end, and they record in that order.')),
    );
  }

  private paintFoot(): void {
    const todo = this.items.filter((i) => i.state === 'waiting' || i.state === 'failed');
    const done = this.items.filter((i) => i.state === 'done');
    if (this.running) {
      fill(this.foot, 
        el('div', 'batch-progress', el('i', '', ''), el('span', 'batch-progress-text', '')),
        button('button ghost', this.stopAfter ? 'Stops after this clip' : 'Stop after this clip', () => {
          this.stopAfter = true;
          this.paintFoot();
        }),
      );
      this.paintProgress();
      return;
    }
    const total = todo.reduce((sum, i) => sum + Math.min(this.host.maxSeconds, this.secondsOf(i)) + TAKE_OVERHEAD, 0);
    const lengths: [string, string][] = [];
    for (let s = MIN_VIDEO_SECONDS; s <= Math.min(this.host.maxSeconds, MAX_VIDEO_SECONDS); s += 5) lengths.push([String(s), `${s} s`]);
    const downloads = Object.assign(el('input'), { type: 'checkbox', checked: this.download });
    downloads.setAttribute('role', 'switch');
    downloads.addEventListener('change', () => {
      this.download = downloads.checked;
      this.save();
    });
    const go = button('button batch-go', [icon('record'), todo.length ? `Record ${todo.length} clip${todo.length === 1 ? '' : 's'}` : 'Record'], () => {
      // In the click itself: the takes come after balancing, too late for the browser to let sound start.
      this.host.unlock();
      void this.run();
    });
    go.disabled = todo.length === 0;
    const uploading = this.host.uploading();
    fill(this.foot, 
      el('label', 'batch-tool', el('span', '', 'Length for the line'), select(lengths, String(this.seconds), (v) => ((this.seconds = Number(v)), this.changed()), 'Length for every clip without its own')),
      el('label', 'switch batch-switch', downloads, el('span', '', 'Also save each to Downloads')),
      el('span', 'batch-sum', uploading ? `${uploading} still going up to the server…` : todo.length ? `About ${minutes(total)} of recording.` : done.length ? `${done.length} saved. Next: Videos, Copy ${done.length} without texts, then /bouncereel-post.` : ''),
      done.length ? button('button ghost small', 'Clear the saved', () => ((this.items = this.items.filter((i) => i.state !== 'done')), this.changed())) : null,
      go,
    );
  }

  /** The take under way: its ticket's number fills like a reel, and the foot says how far the line is. */
  private paintProgress(): void {
    const current = this.items.find((i) => i.state === 'recording' || i.state === 'balancing');
    const done = this.items.filter((i) => i.state === 'done').length;
    const all = this.items.length;
    const text = this.foot.querySelector('.batch-progress-text');
    const bar = this.foot.querySelector<HTMLElement>('.batch-progress i');
    let fraction = 0;
    let words = 'Starting…';
    if (current) {
      const at = this.items.indexOf(current) + 1;
      if (current.state === 'balancing') words = `Clip ${at} of ${all}: balancing ${current.label}…`;
      else if (!this.recordingSince) words = `Clip ${at} of ${all}: getting ${current.label} ready…`;
      else {
        const length = Math.min(this.host.maxSeconds, this.secondsOf(current));
        const gone = (performance.now() - this.recordingSince) / 1000;
        fraction = Math.min(1, gone / length);
        words = `Clip ${at} of ${all}: recording ${current.label}, ${Math.max(0, length - gone).toFixed(0)} s left`;
      }
      const ticket = this.line.querySelectorAll<HTMLElement>('.batch-ticket')[at - 1];
      ticket?.style.setProperty('--fill', String(fraction));
      const state = ticket?.querySelector('.batch-state');
      if (state && current.state === 'recording' && this.recordingSince) state.textContent = `${Math.max(0, Math.min(this.host.maxSeconds, this.secondsOf(current)) - (performance.now() - this.recordingSince) / 1000).toFixed(0)} s left`;
    }
    if (text) text.textContent = `${words}  ·  ${done} of ${all} saved`;
    if (bar) bar.style.width = `${((done + fraction) / Math.max(1, all)) * 100}%`;
  }

  // ── A clip's settings, in a window over the board ──

  /**
   * Opens a clip's settings: what it would record with now, to change for it alone. Its game's card
   * (as the studio's: the sides or flags, the winner, the goals, a new match or battle or race, the
   * dice), its length, sound and look, then the studio's settings tabs on the same config. Nothing
   * is kept until Save; a change of sides, flags or matchup is a new seed, as in the studio.
   */
  private openSettings(item: Item): void {
    if (this.running) return;
    const draft = this.configFor(item);
    const at = this.items.indexOf(item) + 1;
    const card = el('section', 'batch-modal-card');
    const video = el('section', 'batch-modal-card');
    const tabs = el('div', 'settings batch-modal-tabs');
    const panel = new Panel(tabs, () => draft, () => undefined);
    // The studio's panel names its tabs by id: these are the window's own, so the page keeps one of each.
    for (const node of tabs.querySelectorAll<HTMLElement>('[id]')) node.id = `batch-${node.id}`;
    for (const attr of ['aria-controls', 'aria-labelledby']) for (const node of tabs.querySelectorAll<HTMLElement>(`[${attr}]`)) node.setAttribute(attr, `batch-${node.getAttribute(attr)}`);
    const title = el('h2', '', labelOf(draft));
    const paint = () => {
      title.textContent = labelOf(draft);
      this.paintGameCard(card, draft, paint);
      this.paintVideoCard(video, draft);
      panel.refresh();
    };
    const save = button('button', [icon('check'), 'Save'], () => {
      item.config = structuredClone(draft);
      item.game = draft.game;
      item.label = labelOf(draft);
      item.seconds = draft.timing.video;
      item.winner = draft.game === 'arena-clash' ? draft.battle.winner : draft.game === 'goal-rush' ? draft.match.winner : '';
      item.margin = draft.game === 'goal-rush' ? draft.match.margin : 'random';
      if (item.state === 'failed') item.state = 'waiting';
      item.note = '';
      this.modal.close();
      this.changed();
    });
    this.modal.dataset.game = draft.game;
    fill(this.modal, 
      el(
        'header',
        'batch-modal-head',
        el('span', 'batch-num', String(at).padStart(2, '0')),
        el('div', 'batch-modal-titles', title, el('p', '', `${GAME_LABELS[draft.game]}, clip ${at} of the line: these settings are its own.`)),
        button('icon-button', icon('close'), () => this.modal.close(), 'Close without saving'),
      ),
      el('div', 'batch-modal-body', card, video, el('section', 'batch-modal-card batch-modal-more', el('h3', 'batch-shelf-title', 'Everything else the studio has'), tabs)),
      el('footer', 'batch-modal-foot', el('p', '', 'It balances when it records, to this winner and length.'), button('button ghost', 'Cancel', () => this.modal.close()), save),
    );
    paint();
    this.modal.showModal();
    save.focus();
  }

  /** The clip's game card: as the studio's matchup, battle or match card, without the preview. */
  private paintGameCard(card: HTMLElement, draft: Config, repaint: () => void): void {
    const fresh = () => {
      draft.seed = newSeed();
      draft.voice.script = '';
    };
    const action = (label: string, name: keyof typeof ICONS, run: () => void, hint: string) => {
      const b = button('button ghost small', [icon(name), label], () => {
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
      fill(card, 
        el('h3', 'batch-shelf-title', 'The match'),
        el(
          'div',
          'batch-build-row',
          select<Mode>([['clubs', 'Clubs'], ['players', 'Players']], m.mode, (v) => {
            const next = randomMatch(newSeed(), draft, v, pools[v]);
            draft.match = next.match;
            draft.seed = next.seed;
            draft.voice.script = '';
            repaint();
          }, 'Clubs or players'),
          pickers[0].el,
          el('span', 'batch-vs', 'vs'),
          pickers[1].el,
        ),
        el(
          'div',
          'batch-modal-row',
          el('label', 'batch-tool', el('span', '', 'Winner'), select([['', 'Random'], [m.home, sideName(m.home)], [m.away, sideName(m.away)]], m.winner, (v) => (m.winner = v), 'Who wins')),
          el('label', 'batch-tool', el('span', '', 'Goal difference'), select(MARGINS.map((x): [Margin, string] => [x, MARGIN_LABELS[x]]), m.margin, (v) => (m.margin = v), 'Goal difference')),
        ),
        el(
          'div',
          'batch-dice-actions',
          action('New match', 'die', () => fresh(), 'The same two sides, a new match'),
          action('Random sides', 'die', () => {
            const next = randomMatch(newSeed(), draft, m.mode, pools[m.mode]);
            draft.match = { ...next.match, winner: '', margin: m.margin };
            draft.seed = next.seed;
            draft.voice.script = '';
          }, 'Two new sides from where the dice picks'),
        ),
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
      const { region } = this.host.dice();
      fill(card, 
        el('h3', 'batch-shelf-title', 'The battle'),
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
            return el('span', 'batch-chip', Object.assign(el('img'), { src: flagSrc(code), alt: '' }), flagName(code), out);
          }),
        ),
        b.flags.length < MAX_FLAGS ? picker.el : null,
        el('div', 'batch-modal-row', el('label', 'batch-tool', el('span', '', 'Winner'), select([['', 'Random'], ...b.flags.map((f): [string, string] => [f, flagName(f)])], b.winner, (v) => (b.winner = v), 'Who wins'))),
        el(
          'div',
          'batch-dice-actions',
          action('New battle', 'die', () => fresh(), 'The same flags, a new battle'),
          action('Random flags', 'die', () => {
            const next = randomBattle(newSeed(), draft, b.flags.length, region);
            draft.battle = { ...next.battle, winner: '' };
            draft.seed = next.seed;
            draft.voice.script = '';
          }, 'As many new flags, from where the dice picks'),
        ),
      );
      return;
    }
    const { powers } = this.host.dice();
    const matchup = select<string>([['', 'Pick a built-in matchup'], ...PRESETS.map((p): [string, string] => [p.id, p.label])], '', (id) => {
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
    fill(card, 
      el('h3', 'batch-shelf-title', 'The race'),
      el('p', 'batch-modal-balls', el('strong', '', draft.a.name || 'Ball A'), el('span', 'batch-vs', 'vs'), el('strong', '', draft.b.name || 'Ball B')),
      el('div', 'batch-modal-row', matchup),
      el(
        'div',
        'batch-dice-actions',
        action('New race', 'die', () => fresh(), 'The same two balls, a new race'),
        action('New matchup', 'die', () => {
          const next = randomMatchup(newSeed(), draft, { powers });
          if (!next) return;
          next.voice.script = '';
          Object.assign(draft, next);
        }, 'Two new balls, as the dice rolls them'),
      ),
    );
  }

  /** The clip's length, sound and look, as the studio's block above its tabs. */
  private paintVideoCard(card: HTMLElement, draft: Config): void {
    const lengths: [string, string][] = [];
    for (let s = MIN_VIDEO_SECONDS; s <= Math.min(this.host.maxSeconds, MAX_VIDEO_SECONDS); s += 5) lengths.push([String(s), `${s} s`]);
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
    fill(card, 
      el('h3', 'batch-shelf-title', 'The video'),
      el(
        'div',
        'batch-modal-row',
        el('label', 'batch-tool', el('span', '', 'Length'), select(lengths, String(draft.timing.video), (v) => (draft.timing.video = Number(v)), 'Length')),
        draft.game === 'ball-race'
          ? el('label', 'batch-tool', el('span', '', 'Look'), select(LOOKS.map((l): [string, string] => [l, LOOK_LABELS[l]]), draft.look.skin, (v) => (draft.look.skin = v as Config['look']['skin']), 'Look'))
          : null,
        el('label', 'switch batch-switch', follow, el('span', '', 'Ask viewers to follow')),
      ),
      el('div', 'batch-tool batch-tool-wide', el('span', '', 'Sound'), track),
    );
  }
}
