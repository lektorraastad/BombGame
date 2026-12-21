import type { Band, EngineDeps, Prompt, PromptType, SettingDecl, Settings } from "./types.ts";
import type { WordChecker } from "./words.ts";
import { isBlockedName, normalise } from "./words.ts";
import type { PromptBank } from "./prompts.ts";
import { promptKey } from "./prompts.ts";
import { CORE_SETTINGS, resolveSettings, withChoices } from "./settings.ts";
import { applySettingsInput } from "./presets.ts";
import type { GameMode, ModeContext, SubmitResult } from "./modes/mode.ts";
import type { KnockoutActivity } from "./knockout/activity.ts";
import { noopActivity } from "./knockout/activity.ts";
import { AVATAR_COUNT } from "./avatars.ts";
import type { Rarity } from "./rarity.ts";
import { placesOf } from "./endgame.ts";
import type { CountEvent, PromptOutcome } from "./counting.ts";
import type { SuddenDeath } from "./sudden-death.ts";
import type { TurnBells } from "./bells.ts";
import { NO_BELLS } from "./bells.ts";
import type { Away, Bomb, Hold, Table } from "./table.ts";
import { newTable } from "./table.ts";

export type PlayerId = string;

export type Player = {
  id: PlayerId;
  token: string;
  nickname: string;
  /** Index 0 to 59 into the emoji list; unique within the room. */
  avatar: number;
  connected: boolean;
  role: "player" | "spectator";
  lives: number;
  alive: boolean;
  score: number;
  ghostPoints: number;
  bonusUsed: Set<string>;
  comebackUsed: boolean;
  ghostStreak: number;
  /** The game's knock-out moment (one bomb going off) when this player last lost their final life; null if not knocked out. */
  knockedAt: number | null;
};

export type NameFailure = "name-length" | "name-blocked";
export type JoinResult =
  | { ok: true; playerId: PlayerId }
  | { ok: false; reason: "locked" | "full" | "kicked" | NameFailure };
export type RenameResult = { ok: true; playerId: PlayerId } | { ok: false; reason: NameFailure | "not-found" };

export type AvatarResult =
  | { ok: true }
  | { ok: false; reason: "not-found" | "bad-avatar" | "avatar-taken" | "avatar-locked" };

export type Phase = "lobby" | "playing" | "paused" | "results";
export type StartResult =
  | { ok: true }
  | { ok: false; reason: "need-2-players" | "no-prompts" | "already-running" | "unknown-mode" }
  /** The mode needs more players (`mode.minPlayers`). */
  | { ok: false; reason: "need-players"; need: number };
export type { SubmitResult };

/** What a change touched, when it is less than the whole room: a keystroke at one table. */
export type ChangeScope = { typingAt: number };

/** A player's latest accepted real-turn word and the prompt it answered. */
export type LastWord = { word: string; prompt: { text: string; type: PromptType } };

/** One game's record. A context only acts while its record is the room's current, running game. */
type Game = {
  /** Counts bombs that went off; players knocked out by the same bomb share a number. */
  knockMoment: number;
  mode: GameMode;
  activity: KnockoutActivity;
  /** The game's tables (one per bomb); every one-table mode has table 0 holding everyone. */
  tables: Table[];
  /** The mode's state shared by every table (`ctx.shared`). */
  shared: Record<string, unknown>;
  usedByPlayer: Map<PlayerId, Set<string>>;
  /** Each player's private silent words, so a silent answer can't be repeated for points. */
  silentUsed: Map<PlayerId, Set<string>>;
  /** The prompt each accepted word answered, keyed by player and word (turn, silent and ghost words). */
  wordPrompts: Map<string, Prompt>;
  /** Shown words, one per player. */
  lastWords: Map<PlayerId, LastWord>;
  // Counting (see counting.ts). Times are the room's clock; pauses are left out of every length.
  startedAt: number;
  /** When the current pause began; null while playing. */
  pausedAt: number | null;
  /** Total time paused so far, not counting a pause still going. */
  pausedMs: number;
  /** Sudden death: off, waiting for Resume, or on until the game ends. */
  sudden: SuddenDeath;
};

export const ROOM_CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const MAX_PLAYERS = 32;
/** From the game ending to the word wall: batch 4's 1.5 s results hold plus 10 s of awards on screen. */
export const WORDS_STEP_MS = 11_500;
/** The same wait when the game has places (the finale): time for the 1 to 3 walk and the cards. */
export const FINALE_WORDS_STEP_MS = 21_500;
/** How long the student on turn may be offline before the room skips them (for a heart). */
export const AWAY_MS = 5000;
const NAME_MIN = 2;
const NAME_MAX = 16;
const MIN_PLAYERS = 2;
const AVOID_RECENT = 10;
const EXAMPLE_COUNT = 3;
const MAX_TYPING = 30;
/** Settings the host may change while a game runs. */
const LIVE_SETTINGS = new Set(["theme"]);

function setFor(map: Map<PlayerId, Set<string>>, pid: PlayerId): Set<string> {
  let s = map.get(pid);
  if (!s) map.set(pid, (s = new Set()));
  return s;
}

export function makeRoomCode(random: () => number, taken: Set<string>): string {
  for (;;) {
    let code = "";
    for (let i = 0; i < 4; i++) {
      code += ROOM_CODE_LETTERS[Math.floor(random() * ROOM_CODE_LETTERS.length)];
    }
    if (!taken.has(code)) return code;
  }
}

export class Room {
  readonly code: string;
  readonly deps: EngineDeps;
  readonly checker: WordChecker;
  readonly bank: PromptBank;
  phase: Phase = "lobby";
  locked = false;
  settings: Settings;
  /** Set when a game ends; empty when nobody won. */
  winners: PlayerId[] = [];
  /** Real-turn words accepted this game, in order. */
  acceptedWords: { pid: PlayerId; word: string }[] = [];
  /** Which step of the results the screens show. */
  resultsStep: "awards" | "words" = "awards";

  private readonly blockedNames: string[];
  private readonly onChange?: (scope?: ChangeScope) => void;
  private readonly onCount?: (e: CountEvent) => void;
  private readonly list: Player[] = [];
  private readonly bannedTokens = new Set<string>();
  private readonly modes: GameMode[];
  private readonly activities: KnockoutActivity[];
  private readonly rarity: Rarity;
  private readonly bells: TurnBells;
  private game: Game | null = null;
  private stepTimer: unknown = null;

  constructor(opts: {
    code: string;
    deps: EngineDeps;
    checker: WordChecker;
    bank: PromptBank;
    blockedNames: Iterable<string>;
    /** Told after every change; a keystroke with more than one table open passes its table as the scope. */
    onChange?: (scope?: ChangeScope) => void;
    modes?: GameMode[];
    activities?: KnockoutActivity[];
    /** How rare a word is, for the Rarest awards; without word data every word is equally rare. */
    rarity?: Rarity;
    /** Told what happens in games of modes that count; see counting.ts. A bug in it never affects a game. */
    onCount?: (e: CountEvent) => void;
    /** How long a game's first turn and the first Sudden death turn wait for their bells; none by default. */
    bells?: TurnBells;
  }) {
    this.code = opts.code;
    this.deps = opts.deps;
    this.checker = opts.checker;
    this.bank = opts.bank;
    this.blockedNames = [...opts.blockedNames];
    this.onChange = opts.onChange;
    this.onCount = opts.onCount;
    this.modes = opts.modes ?? [];
    this.activities = opts.activities ?? [];
    this.rarity = opts.rarity ?? (() => 400000);
    this.bells = opts.bells ?? NO_BELLS;
    this.settings = this.resolve({});
  }

  players(): Player[] {
    return [...this.list];
  }

  join(token: string, nickname: string): JoinResult {
    const existing = this.list.find((p) => p.token === token);
    if (existing) {
      existing.connected = true;
      this.changed();
      return { ok: true, playerId: existing.id };
    }
    if (this.bannedTokens.has(token)) return { ok: false, reason: "kicked" };
    if (this.locked) return { ok: false, reason: "locked" };
    if (this.list.length >= MAX_PLAYERS) return { ok: false, reason: "full" };
    const name = this.resolveName(nickname, undefined);
    if (!name.ok) return name;
    const inGame = this.phase !== "lobby";
    const player: Player = {
      id: this.newId(),
      token,
      nickname: name.nickname,
      avatar: this.freeAvatar(),
      connected: true,
      role: inGame ? "spectator" : "player",
      lives: 0,
      alive: false,
      score: 0,
      ghostPoints: 0,
      bonusUsed: new Set(),
      comebackUsed: false,
      ghostStreak: 0,
      knockedAt: null,
    };
    this.list.push(player);
    this.changed();
    return { ok: true, playerId: player.id };
  }

  disconnect(playerId: PlayerId): void {
    const p = this.find(playerId);
    if (!p) return;
    p.connected = false;
    this.changed();
  }

  kick(playerId: PlayerId): void {
    const i = this.list.findIndex((p) => p.id === playerId);
    if (i < 0) return;
    const [gone] = this.list.splice(i, 1);
    this.bannedTokens.add(gone.token);
    const g = this.game;
    if (g) {
      g.lastWords.delete(gone.id);
      // The order: the student's seat is looked up first; then they leave every table's members and
      // watchers; only then does the mode hear about it (onPlayerGone), at that open table, else at the
      // main one (never at a closed table). The mode's own seats still hold them at that point.
      const member = this.memberTable(g, gone.id);
      const seat = member && !member.closed ? member : this.tableAt(g);
      for (const t of g.tables) {
        t.pendingWords.delete(gone.id);
        t.members = t.members.filter((id) => id !== gone.id);
        t.watchers = t.watchers.filter((id) => id !== gone.id);
      }
      if (this.running() && gone.role === "player") g.mode.onPlayerGone(seat.ctx, gone.id);
    }
    this.changed();
  }

  rename(playerId: PlayerId, nickname: string): RenameResult {
    const p = this.find(playerId);
    if (!p) return { ok: false, reason: "not-found" };
    const name = this.resolveName(nickname, p);
    if (!name.ok) return name;
    p.nickname = name.nickname;
    this.changed();
    return { ok: true, playerId };
  }

  /** Change a player's emoji: only in the lobby (or for a waiting spectator), and never to one in use. */
  setAvatar(playerId: PlayerId, avatar: number): AvatarResult {
    const p = this.find(playerId);
    if (!p) return { ok: false, reason: "not-found" };
    if (typeof avatar !== "number" || !Number.isInteger(avatar) || avatar < 0 || avatar >= AVATAR_COUNT) {
      return { ok: false, reason: "bad-avatar" };
    }
    if (this.phase !== "lobby" && p.role !== "spectator") return { ok: false, reason: "avatar-locked" };
    if (p.avatar === avatar) return { ok: true };
    if (this.list.some((q) => q.avatar === avatar)) return { ok: false, reason: "avatar-taken" };
    p.avatar = avatar;
    this.changed();
    return { ok: true };
  }

  setLocked(locked: boolean): void {
    this.locked = locked;
    this.changed();
  }

  // ---- host: settings and lifecycle ----

  /**
   * The settings declarations for a mode and activity: core first, then the mode's, then the activity's.
   * The "mode" and "knockout" choices list this room's own modes and activities.
   */
  settingDecls(modeId = String(this.settings.mode), activityId = String(this.settings.knockout)): SettingDecl[] {
    return [
      ...this.coreDecls(),
      ...(this.modes.find((m) => m.id === modeId)?.settings ?? []),
      ...(this.activities.find((a) => a.id === activityId)?.settings ?? []),
    ];
  }

  updateSettings(input: Record<string, unknown>): { ok: boolean; reason?: "game-running" } {
    if (this.running() && !Object.keys(input).every((k) => LIVE_SETTINGS.has(k))) return { ok: false, reason: "game-running" };
    this.settings = applySettingsInput(this.settings, input, (i) => this.resolve(i));
    this.changed();
    return { ok: true };
  }

  start(): StartResult {
    if (this.running()) return { ok: false, reason: "already-running" };
    const mode = this.modes.find((m) => m.id === this.settings.mode);
    if (!mode) return { ok: false, reason: "unknown-mode" };
    if (mode.minPlayers !== undefined) {
      if (this.list.length < mode.minPlayers) return { ok: false, reason: "need-players", need: mode.minPlayers };
    } else if (this.list.length < MIN_PLAYERS) return { ok: false, reason: "need-2-players" };
    if (this.bank.size(this.band(), this.promptTypes()) === 0) return { ok: false, reason: "no-prompts" };
    const activity = this.activities.find((a) => a.id === this.settings.knockout) ?? noopActivity;

    const lives = Math.min(Number(this.settings.startLives), Number(this.settings.maxLives));
    for (const p of this.list) {
      p.role = "player";
      p.lives = lives;
      p.alive = true;
      p.score = 0;
      p.ghostPoints = 0;
      p.bonusUsed = new Set();
      p.comebackUsed = false;
      p.knockedAt = null;
      p.ghostStreak = 0;
    }
    this.clearBombs();
    this.clearStep();
    this.clearAway();
    this.resultsStep = "awards";
    this.winners = [];
    this.acceptedWords = [];
    const g: Game = {
      knockMoment: 0,
      mode,
      activity,
      tables: [],
      shared: {},
      usedByPlayer: new Map(),
      silentUsed: new Map(),
      wordPrompts: new Map(),
      lastWords: new Map(),
      startedAt: this.deps.now(),
      pausedAt: null,
      pausedMs: 0,
      sudden: "off",
    };
    const table = this.openTable(g, this.list.filter((p) => p.role === "player" && p.alive).map((p) => p.id));
    this.game = g;
    this.phase = "playing";
    this.emit(g, { kind: "game-start", mode: mode.id, setup: String(this.settings.preset), players: this.list.filter((p) => p.role === "player" && p.connected).length });
    // The first turn waits for the game start's bell; the mode picks who starts now (the arrow swings in).
    this.holdTurn(g, table, this.bells.startMs);
    mode.start(table.ctx);
    // A mode that seated its own tables: each of them waits for the same bell (table 0 already does).
    for (const t of this.openTables(g)) if (!t.hold) this.holdTurn(g, t, this.bells.startMs);
    this.changed();
    return { ok: true };
  }

  pause(): void {
    const g = this.game;
    if (!g || this.phase !== "playing") return;
    g.pausedAt = this.deps.now();
    for (const t of this.openTables(g)) {
      t.pausedRemaining = this.remainingAt(t);
      if (t.bomb) this.deps.clearTimeout(t.bomb.handle);
      if (t.hold) {
        this.deps.clearTimeout(t.hold.handle);
        t.hold.handle = undefined;
        t.hold.remaining = Math.max(0, t.hold.endsAt - this.deps.now());
      }
    }
    this.phase = "paused";
    this.changed();
  }

  resume(): void {
    const g = this.game;
    if (!g || this.phase !== "paused") return;
    if (g.pausedAt !== null) g.pausedMs += this.deps.now() - g.pausedAt;
    g.pausedAt = null;
    this.phase = "playing";
    for (const t of this.openTables(g)) {
      const remaining = t.pausedRemaining;
      const visible = t.bomb?.visible ?? false;
      const hadBomb = t.bomb !== null;
      t.pausedRemaining = null;
      t.bomb = null;
      if (hadBomb && remaining !== null) this.armBomb(g, t, remaining, visible);
      if (t.hold) this.startHold(g, t, t.hold, t.hold.remaining);
    }
    // Pressed while paused: sudden death starts now (the mode re-deals and re-arms).
    if (g.sudden === "waiting") {
      this.beginSuddenDeath(g);
      return;
    }
    this.changed();
  }

  /** Sudden death: off, waiting for Resume, or on, in the current (or last) game; off with no game. */
  suddenDeath(): SuddenDeath {
    return this.game?.sudden ?? "off";
  }

  /**
   * Whether the host may start sudden death now: a running game whose mode has it, with exactly one
   * table open, and it is still off.
   */
  suddenDeathAllowed(): boolean {
    const g = this.game;
    return !!g && this.running() && !!g.mode.onSuddenDeath && this.openTables(g).length === 1 && !this.finalOffered() && g.sudden === "off";
  }

  /** Whether the host may start the mode's final now (Groups during the circles); false with no running game. */
  finalOffered(): boolean {
    const g = this.game;
    return !!g && this.running() && !!g.mode.finalOffered?.(this.mainTableOf(g).ctx);
  }

  /** The host starts the final now: at once while playing; while paused, its changeover waits for Resume. */
  startFinal(): { ok: true } | { ok: false; reason: "not-running" | "not-allowed" } {
    const g = this.game;
    if (!g || !this.running()) return { ok: false, reason: "not-running" };
    if (!g.mode.onStartFinal || !this.finalOffered()) return { ok: false, reason: "not-allowed" };
    g.mode.onStartFinal(this.mainTableOf(g).ctx);
    this.changed();
    return { ok: true };
  }

  /**
   * The host starts sudden death: at once while playing, or on Resume while paused. It can't be undone;
   * it lasts until the game ends. The room's settings are never touched.
   */
  startSuddenDeath(): { ok: true } | { ok: false; reason: "not-running" | "not-allowed" | "already-on" } {
    const g = this.game;
    if (!g || !this.running()) return { ok: false, reason: "not-running" };
    if (!g.mode.onSuddenDeath || this.openTables(g).length !== 1 || this.finalOffered()) return { ok: false, reason: "not-allowed" };
    if (g.sudden !== "off") return { ok: false, reason: "already-on" };
    if (this.phase === "paused") {
      g.sudden = "waiting";
      this.changed();
    } else {
      this.beginSuddenDeath(g);
    }
    return { ok: true };
  }

  skipPrompt(): void {
    const g = this.game;
    if (!g || this.phase !== "playing") return;
    for (const t of this.openTables(g)) {
      if (!this.live(g)) break;
      this.closePrompt(g, t, "skipped");
      g.mode.onSkip(t.ctx);
    }
    this.changed();
  }

  /** Sudden death turns on (at the one open table): everyone still in drops to one heart, then the mode deals and arms. */
  private beginSuddenDeath(g: Game): void {
    const t = this.tableAt(g);
    g.sudden = "on";
    this.closePrompt(g, t, null);
    t.examples = [];
    t.examplesPrompt = null;
    for (const p of t.ctx.alive()) p.lives = Math.min(p.lives, 1);
    // The next turn waits for the Sudden death bell; the hearts drop at once.
    this.holdTurn(g, t, this.bells.suddenMs);
    g.mode.onSuddenDeath?.(t.ctx);
    this.changed();
  }

  /** Host ends the game: no winners. */
  endGame(): void {
    if (!this.running()) return;
    this.finish([]);
  }

  /** Back to the lobby from the results, keeping players and settings. */
  playAgain(): void {
    if (this.phase !== "results") return;
    this.clearBombs();
    this.clearStep();
    this.clearAway();
    this.resultsStep = "awards";
    // Neutral lobby: nobody shows last game's lives, score or knocked-out state; start() sets the real values.
    for (const p of this.list) {
      p.role = "player";
      p.lives = 0;
      p.alive = true;
      p.score = 0;
      p.ghostPoints = 0;
      p.bonusUsed = new Set();
      p.comebackUsed = false;
      p.knockedAt = null;
      p.ghostStreak = 0;
    }
    this.phase = "lobby";
    this.game = null;
    this.changed();
  }

  // ---- players ----

  submit(pid: PlayerId, raw: string): SubmitResult {
    if (typeof raw !== "string") return { ok: false, reason: "bad-characters" };
    const n = normalise(raw);
    if (!n.ok) return n;
    const word = n.word;
    const g = this.game;
    if (!g || this.phase === "lobby" || this.phase === "results") return { ok: false, reason: "not-playing" };
    if (this.phase === "paused") return { ok: false, reason: "paused" };
    // The table this student sees (their own, or the one they watch).
    const at = this.tableAt(g, this.tableOf(pid) ?? undefined);
    // The turn waits for its bell: nobody answers yet (no letters are shown).
    if (at.hold) return { ok: false, reason: "not-your-turn" };

    const p = this.find(pid);
    if (!p || p.role !== "player") return { ok: false, reason: "not-playing" };
    const seat = this.memberTable(g, pid);
    let kind: "turn" | "silent" | "ghost";
    if (!p.alive) kind = "ghost";
    else if (seat && !seat.closed && !seat.hold && g.mode.isOn(seat.ctx, pid)) kind = "turn";
    else if (this.settings.silentAnswers === true) kind = "silent";
    else return { ok: false, reason: "not-your-turn" };
    // A turn word answers the student's own table; silent and ghost words the table they see.
    const t = kind === "turn" && seat ? seat : at;

    if (this.checker.isBlocked(word)) return this.refuse(g, t, kind, "blocked", word);
    if (!this.checker.isWord(word)) return this.refuse(g, t, kind, "not-a-word", word);
    if (!t.prompt || !this.checker.matches(t.prompt, word)) return this.refuse(g, t, kind, "doesnt-match", word);
    // The prompt this word answers: a turn word deals the next prompt before it is recorded below.
    const answered = t.prompt;

    let result: SubmitResult;
    if (kind === "turn") {
      if (this.usedSet(g, t, pid).has(word)) return this.refuse(g, t, kind, "used", word);
      this.closePrompt(g, t, "accepted");
      g.mode.onWord(t.ctx, pid, word);
      result = { ok: true, kind };
    } else if (kind === "silent") {
      const silent = setFor(g.silentUsed, pid);
      if (silent.has(word)) return { ok: false, reason: "used" };
      silent.add(word);
      p.score += 1;
      result = { ok: true, kind };
    } else {
      result = g.activity.onWord(t.ctx, pid, word);
    }
    if (result.ok) {
      if (kind === "silent") t.promptSilent.add(pid);
      if (kind === "ghost") t.promptGhost.add(pid);
      this.emit(g, { kind: "word", word, turn: kind === "turn", known: this.checker.isKnown(word) });
      const key = `${pid}\n${word}`;
      if (!g.wordPrompts.has(key)) g.wordPrompts.set(key, answered);
    }
    this.changed();
    return result;
  }

  /**
   * Live text from a player's box; stored only when liveTyping is on and only for the
   * player a view can show (the mode's `current` at their table). Everyone at once has no `current`,
   * so its keystrokes store nothing and broadcast nothing.
   */
  typing(pid: PlayerId, text: string): void {
    const g = this.game;
    if (typeof text !== "string" || !g || this.settings.liveTyping !== true) return;
    const seat = this.memberTable(g, pid);
    if (!seat || !this.isOn(pid) || g.mode.view(seat.ctx)?.current !== pid) return;
    seat.typing.set(pid, text.slice(0, MAX_TYPING));
    // With several tables open, a keystroke changes only the screens of its own table.
    this.changed(this.openTables(g).length > 1 ? { typingAt: seat.id } : undefined);
  }

  typingOf(pid: PlayerId): string | undefined {
    const g = this.game;
    if (!g) return undefined;
    return this.memberTable(g, pid)?.typing.get(pid);
  }

  // ---- tables ----

  /** The game's tables, in id order; none before any game. */
  tables(): { id: number; members: PlayerId[]; watchers: PlayerId[]; closed: boolean }[] {
    return (this.game?.tables ?? []).map((t) => ({ id: t.id, members: [...t.members], watchers: [...t.watchers], closed: t.closed }));
  }

  /** The table screens show by default: the lowest-id open table, or the highest id when all are closed. */
  mainTable(): number {
    const g = this.game;
    if (!g || g.tables.length === 0) return 0;
    return this.mainTableOf(g).id;
  }

  /**
   * The table this player sees: the one they watch, else their own while it is open, else the main
   * table. Null for a player not in the room.
   */
  tableOf(pid: PlayerId): number | null {
    if (!this.find(pid)) return null;
    const g = this.game;
    if (!g) return this.mainTable();
    const watched = g.tables.find((t) => t.watchers.includes(pid));
    if (watched) return watched.id;
    const seat = this.memberTable(g, pid);
    if (seat && !seat.closed) return seat.id;
    return this.mainTable();
  }

  // ---- read access for views ----

  /** The prompt the screens show at a table (the main one by default): none while its turn waits for its bell. */
  prompt(t?: number): Prompt | null {
    const table = this.findTable(t);
    if (!table || table.hold) return null;
    return table.prompt;
  }

  /** Milliseconds until a table's held turn starts on its bell (frozen while paused); null when no turn waits. */
  startsInMs(t?: number): number | null {
    const h = this.findTable(t)?.hold;
    if (!h || !this.running()) return null;
    return this.phase === "paused" ? h.remaining : Math.max(0, h.endsAt - this.deps.now());
  }

  bombRemaining(t?: number): number {
    const table = this.findTable(t);
    return table ? this.remainingAt(table) : 0;
  }

  /** Whether a table's armed bomb's countdown may be shown. */
  bombVisible(t?: number): boolean {
    return this.findTable(t)?.bomb?.visible ?? false;
  }

  /** Example answers for the last exploded prompt at a table (the main one by default), and that prompt. */
  examplesOf(t?: number): { examples: string[]; prompt: { text: string; type: string } | null } {
    const table = this.findTable(t);
    if (!table) return { examples: [], prompt: null };
    return { examples: [...table.examples], prompt: table.examplesPrompt ? { ...table.examplesPrompt } : null };
  }

  /** The main table's example answers (empty if switched off); views use examplesOf. */
  get examples(): string[] {
    return this.examplesOf().examples;
  }

  /** The prompt the main table's examples answer; null when there are no examples. */
  get examplesPrompt(): { text: string; type: string } | null {
    return this.examplesOf().prompt;
  }

  /** A table's mode context in the current (or last) game. Throws in the lobby before any game. */
  context(t?: number): ModeContext {
    if (!this.game) throw new Error("no game");
    const table = this.findTable(t);
    if (!table) throw new Error("no table " + t);
    return table.ctx;
  }

  /** The mode's private state for a table in this game. */
  state(t?: number): Record<string, unknown> {
    return this.context(t).state;
  }

  mode(): GameMode | undefined {
    return this.game?.mode;
  }

  activity(): KnockoutActivity | undefined {
    return this.game?.activity;
  }

  /** The mode's public view data at a table (the main one by default) in the current (or last) game; null before any game. */
  modeView(t?: number): Record<string, unknown> | null {
    const g = this.game;
    const table = this.findTable(t);
    return g && table ? g.mode.view(table.ctx) : null;
  }

  /** The knockout activity's view for one player, at the table they see; null before any game. */
  activityView(pid: PlayerId): Record<string, unknown> | null {
    const g = this.game;
    if (!g) return null;
    return g.activity.view(this.tableAt(g, this.tableOf(pid) ?? undefined).ctx, pid);
  }

  /** The mode's public data over every table (the projector's top line); null before any game or when the mode has none. */
  overview(): Record<string, unknown> | null {
    const g = this.game;
    if (!g || !g.mode.overview || g.tables.length === 0) return null;
    return g.mode.overview(this.mainTableOf(g).ctx);
  }

  /** Whether this player is on (their words count as real turns) in the running game, paused or not. */
  isOn(pid: PlayerId): boolean {
    const g = this.game;
    if (!g || !this.running()) return false;
    const seat = this.memberTable(g, pid);
    return !!seat && !seat.closed && !seat.hold && g.mode.isOn(seat.ctx, pid);
  }

  /** Who gets the bomb next at a table, only when "You're next!" is on and the mode knows. Private to that student's laptop. */
  nextUp(t?: number): PlayerId | undefined {
    const g = this.game;
    const table = this.findTable(t);
    if (!g || !table || !this.running() || this.settings.headsUp !== true || !g.mode.nextUp) return undefined;
    return g.mode.nextUp(table.ctx);
  }

  /** The prompt this player's accepted word answered in the current (or last) game; the first time wins. */
  promptOfWord(pid: PlayerId, word: string): { text: string; type: string } | undefined {
    const p = this.game?.wordPrompts.get(`${pid}\n${word}`);
    return p ? { text: p.text, type: p.type } : undefined;
  }

  /** This player's private silent words in the current (or last) game, in the order played. */
  silentWordsOf(pid: PlayerId): string[] {
    return [...(this.game?.silentUsed.get(pid) ?? [])];
  }

  /** This player's private ghost words in the current (or last) game; the activity owns them. */
  ghostWordsOf(pid: PlayerId): string[] {
    const g = this.game;
    if (!g?.activity.privateWords) return [];
    const words = new Set<string>();
    for (const t of g.tables) for (const w of g.activity.privateWords(t.ctx, pid)) words.add(w);
    return [...words];
  }

  /** How rare a word is: higher is rarer, null for a name. */
  rarityOf(word: string): number | null {
    return this.rarity(word);
  }

  // ---- internals ----

  private running(): boolean {
    return this.phase === "playing" || this.phase === "paused";
  }

  private resolve(input: Record<string, unknown>): Settings {
    const core = resolveSettings(this.coreDecls(), input);
    return resolveSettings(this.settingDecls(String(core.mode), String(core.knockout)), input);
  }

  private coreDecls(): SettingDecl[] {
    return withChoices(CORE_SETTINGS, this.modes, this.activities);
  }

  private band(): Band {
    return this.settings.band as Band;
  }

  private promptTypes(): PromptType[] {
    return this.settings.promptTypes as PromptType[];
  }

  /** True while `g` is the current game and it is playing or paused. */
  private live(g: Game): boolean {
    return this.game === g && this.running();
  }

  /** Opens a new table with these members and its own context; ids count up from 0. */
  private openTable(g: Game, members: PlayerId[]): Table {
    const t = newTable(g.tables.length, members, this.deps.now());
    t.ctx = this.makeContext(g, t);
    g.tables.push(t);
    return t;
  }

  /** The game's open tables, in id order. */
  private openTables(g: Game): Table[] {
    return g.tables.filter((t) => !t.closed);
  }

  /** The lowest-id open table, or the highest id when all are closed. */
  private mainTableOf(g: Game): Table {
    return g.tables.find((t) => !t.closed) ?? g.tables[g.tables.length - 1];
  }

  /** The table with this id (the main table when left out or unknown). */
  private tableAt(g: Game, id?: number): Table {
    return (id === undefined ? undefined : g.tables.find((t) => t.id === id)) ?? this.mainTableOf(g);
  }

  /** A table of the current (or last) game by id, the main table when left out; undefined with no game or an unknown id. */
  private findTable(id?: number): Table | undefined {
    const g = this.game;
    if (!g || g.tables.length === 0) return undefined;
    return id === undefined ? this.mainTableOf(g) : g.tables.find((t) => t.id === id);
  }

  /**
   * The table this student is seated at: their open one, else the last closed one (a student stays
   * seated at every table they were seated at); undefined if none.
   */
  private memberTable(g: Game, pid: PlayerId): Table | undefined {
    const seated = g.tables.filter((t) => t.members.includes(pid));
    return seated.find((t) => !t.closed) ?? seated[seated.length - 1];
  }

  /** A table's fuse left: the waiting fuse while its turn waits for the bell, frozen while paused. */
  private remainingAt(t: Table): number {
    if (t.hold) return t.hold.fuse?.ms ?? 0;
    if (t.pausedRemaining !== null) return t.pausedRemaining;
    return t.bomb ? Math.max(0, t.bomb.endsAt - this.deps.now()) : 0;
  }

  /** The context a table's mode and activity get: it acts only at that table of that game. */
  private makeContext(g: Game, t: Table): ModeContext {
    return {
      settings: this.settings,
      random: () => this.deps.random(),
      now: () => this.deps.now(),
      // In seat order: the order the table's members were seated in (the room's join order at table 0).
      alive: () => t.members.flatMap((id) => {
        const p = this.find(id);
        return p && p.role === "player" && p.alive ? [p] : [];
      }),
      prompt: () => t.prompt,
      newPrompt: () => this.newPrompt(g, t),
      armBomb: (ms, visible) => { if (this.live(g) && !t.closed) this.armBomb(g, t, ms, visible); },
      bombRemaining: () => (this.game === g ? this.remainingAt(t) : 0),
      player: (pid) => this.find(pid),
      // A closed table's context is inert for anything tied to its bomb, letters or seats: no hearts,
      // words, examples or comebacks there.
      revive: (pid, lives) => {
        const p = this.find(pid);
        if (!this.live(g) || t.closed || !p) return;
        p.alive = true;
        p.knockedAt = null;
        p.lives = lives;
        this.changed();
      },
      loseLife: (pid) => { if (this.live(g) && !t.closed) this.loseLife(g, t, pid); },
      acceptWord: (pid, word) => { if (this.live(g) && !t.closed) this.acceptWord(g, t, pid, word); },
      explodedPrompt: (p) => {
        if (!this.live(g) || t.closed) return;
        // Sudden death: "Could have said" would never leave the screen with such short fuses.
        t.examples = this.settings.exampleAnswers === true && g.sudden !== "on"
          ? this.checker.examples(p, EXAMPLE_COUNT, () => this.deps.random())
          : [];
        t.examplesPrompt = t.examples.length > 0 ? { text: p.text, type: p.type } : null;
      },
      endGame: (winners) => { if (this.live(g)) this.finish(winners); },
      dontCount: () => { if (this.live(g)) t.promptCounted = false; },
      suddenDeath: () => this.game === g && g.sudden === "on",
      suddenBellMs: () => this.bells.suddenMs,
      allAlive: () => this.list.filter((p) => p.role === "player" && p.alive && this.openTables(g).some((o) => o.members.includes(p.id))),
      seat: (groups, opts) => (this.live(g) ? this.seat(g, groups, opts?.comebacks ?? true) : []),
      closeTable: () => { if (this.live(g)) this.closeTable(g, t); },
      watch: (pids, to) => { if (this.live(g)) this.watch(g, pids, to); },
      holdTurn: (ms) => { if (this.live(g) && !t.closed) this.holdTurn(g, t, ms); },
      // A read, like suddenDeath(): it holds on the results screen too (revive itself only acts in a live game).
      comebackOk: (pid) =>
        this.game === g && g.sudden !== "on" && t.comebacks && !t.closed && t.members.includes(pid) &&
        !g.tables.some((o) => o.id !== t.id && o.watchers.includes(pid)),
      table: t.id,
      state: {},
      activityState: {},
      shared: g.shared,
    };
  }

  /**
   * Closes every open table, clears every watch and seats each group at a new table (see ModeContext.seat).
   * Unknown players are left out.
   */
  private seat(g: Game, groups: PlayerId[][], comebacks: boolean): ModeContext[] {
    const lap = Math.max(1, ...g.tables.map((t) => t.lap));
    for (const t of this.openTables(g)) this.closeTable(g, t);
    for (const t of g.tables) t.watchers = [];
    return groups.map((group) => {
      const t = this.openTable(g, group.filter((pid) => this.find(pid)));
      t.lap = lap;
      t.comebacks = comebacks;
      return t.ctx;
    });
  }

  /**
   * Closes a table: its open letters end without a report, its bomb, held turn and offline wait stop,
   * and its accepted words are shown. Members stay seated (and in views); watchers stay too.
   */
  private closeTable(g: Game, t: Table): void {
    if (t.closed) return;
    this.closePrompt(g, t, null);
    this.clearBomb(t);
    this.clearAwayAt(t);
    t.pausedRemaining = null;
    t.typing.clear();
    this.revealWords(g, t);
    t.closed = true;
  }

  /** These players watch table `to` (and no other); a member of `to` just stops watching. Unknown or closed tables do nothing. */
  private watch(g: Game, pids: PlayerId[], to: number): void {
    const target = g.tables.find((t) => t.id === to);
    if (!target || target.closed) return;
    for (const pid of pids) {
      if (!this.find(pid)) continue;
      for (const t of g.tables) t.watchers = t.watchers.filter((id) => id !== pid);
      if (!target.members.includes(pid)) target.watchers.push(pid);
    }
  }

  /** Outside a running game (or at a closed table) this deals nothing and returns the last prompt. */
  private newPrompt(g: Game, t: Table): Prompt {
    if (!this.live(g) || t.closed) {
      if (!t.prompt) throw new Error("newPrompt outside a running game");
      return t.prompt;
    }
    // A prompt still open here ended some other way (a kick, say): it is not counted.
    this.closePrompt(g, t, null);
    this.revealWords(g, t);
    this.countLap(g, t);
    // Sudden death deals very easy letters only: Rising's first stage, whatever the room's difficulty.
    const sudden = g.sudden === "on";
    const p = this.bank.next({
      band: sudden ? "rising" : this.band(),
      types: this.promptTypes(),
      random: () => this.deps.random(),
      avoid: t.recent,
      stage: sudden ? 1 : Math.min(3, t.lap),
    });
    t.dealt++;
    t.prompt = p;
    // Old half-typed text (maybe a silent or ghost word) must not show for the new prompt.
    t.typing.clear();
    t.recent.push(promptKey(p));
    if (t.recent.length > AVOID_RECENT) t.recent.shift();
    t.promptAt = this.deps.now();
    t.promptPausedMs = g.pausedMs;
    t.promptOpen = true;
    t.promptCounted = g.mode.counts === true;
    t.promptRefused = 0;
    t.promptSilent.clear();
    t.promptGhost.clear();
    g.activity.onPrompt(t.ctx);
    return p;
  }

  /**
   * Before each prompt: the mode's own lap if it has one (Everyone at once: the round), else a new
   * lap once this one has dealt as many prompts as the table's players were alive when it began. Never goes down.
   */
  private countLap(g: Game, t: Table): void {
    if (g.mode.lap) {
      t.lap = g.mode.lap(t.ctx);
    } else if (t.dealt - t.lapStart >= t.lapSize) {
      t.lap++;
      t.lapStart = t.dealt;
      t.lapSize = Math.max(1, t.ctx.alive().length);
    }
  }

  private armBomb(g: Game, t: Table, ms: number, visible: boolean): void {
    if (t.hold) {
      // The turn waits for its bell: the fuse starts then.
      t.hold.fuse = { ms, visible };
      return;
    }
    this.clearBomb(t);
    const bomb: Bomb = { handle: undefined, endsAt: this.deps.now() + ms, visible };
    t.bomb = bomb;
    if (this.phase === "paused") {
      t.pausedRemaining = ms;
      return;
    }
    bomb.handle = this.deps.setTimeout(() => this.explode(g, t, bomb), ms);
  }

  /** Stops a table's bomb, and a turn still waiting for its bell. */
  private clearBomb(t: Table): void {
    if (t.hold) {
      this.deps.clearTimeout(t.hold.handle);
      t.hold = null;
    }
    if (!t.bomb) return;
    this.deps.clearTimeout(t.bomb.handle);
    t.bomb = null;
    t.pausedRemaining = null;
  }

  /** Stops every bomb (and waiting turn) of the current game. */
  private clearBombs(): void {
    for (const t of this.game?.tables ?? []) this.clearBomb(t);
  }

  /**
   * The table's turn waits `ms` for its bell (nothing with 0). A fuse already burning stops and starts again
   * on the bell with what it had left; a wait already running is replaced (it keeps its fuse).
   */
  private holdTurn(g: Game, t: Table, ms: number): void {
    if (!(ms > 0)) return;
    let fuse = t.hold?.fuse ?? null;
    if (t.hold) this.deps.clearTimeout(t.hold.handle);
    else if (t.bomb || t.pausedRemaining !== null) {
      fuse = { ms: this.remainingAt(t), visible: t.bomb?.visible ?? false };
      this.clearBomb(t);
    }
    const hold: Hold = { handle: undefined, endsAt: this.deps.now() + ms, remaining: ms, fuse };
    t.hold = hold;
    if (this.phase === "playing") this.startHold(g, t, hold, ms);
  }

  /** Runs a wait's timer: `ms` from now. */
  private startHold(g: Game, t: Table, hold: Hold, ms: number): void {
    this.deps.clearTimeout(hold.handle);
    hold.endsAt = this.deps.now() + ms;
    hold.handle = this.deps.setTimeout(() => this.releaseHold(g, t, hold), ms);
  }

  /** The bell: the letters show, the box opens and the fuse starts. The prompt's counted time starts now. */
  private releaseHold(g: Game, t: Table, hold: Hold): void {
    if (this.game !== g || t.closed || t.hold !== hold || this.phase !== "playing") return;
    t.hold = null;
    t.promptAt = this.deps.now();
    t.promptPausedMs = g.pausedMs;
    if (hold.fuse) this.armBomb(g, t, hold.fuse.ms, hold.fuse.visible);
    this.changed();
  }

  private explode(g: Game, t: Table, bomb: Bomb): void {
    // Only the current game's current bomb at an open table may go off.
    if (this.game !== g || t.closed || t.bomb !== bomb || this.phase !== "playing") return;
    t.bomb = null;
    g.knockMoment++;
    this.closePrompt(g, t, "exploded");
    g.mode.onExplode(t.ctx);
    this.changed();
  }

  private loseLife(g: Game, t: Table, pid: PlayerId): void {
    const p = this.find(pid);
    if (!p || !p.alive) return;
    p.lives = Math.max(0, p.lives - 1);
    if (p.lives === 0) {
      p.alive = false;
      p.knockedAt = g.knockMoment;
      g.activity.onKnockedOut(t.ctx, pid);
    }
  }

  private acceptWord(g: Game, t: Table, pid: PlayerId, word: string): void {
    const p = this.find(pid);
    if (!p) return;
    this.usedSet(g, t, pid).add(word);
    this.acceptedWords.push({ pid, word });
    if (t.prompt) t.pendingWords.set(pid, { word, prompt: { text: t.prompt.text, type: t.prompt.type } });
    p.score += 1;
    if (this.settings.bonusAlphabet !== true) return;
    const letters = this.settings.bonusLetters as string[];
    for (const ch of word) if (letters.includes(ch)) p.bonusUsed.add(ch);
    // A finished alphabet pays one heart. At full hearts it is saved (the letters stay lit) and pays
    // with the first turn word after a heart is lost.
    if (letters.every((l) => p.bonusUsed.has(l)) && p.lives < Number(this.settings.maxLives) && this.bonusHeartPays(g)) {
      p.lives += 1;
      p.bonusUsed.clear();
    }
  }

  /** Whether a finished bonus alphabet may pay its heart now: not in sudden death. */
  private bonusHeartPays(g: Game): boolean {
    return g.sudden !== "on";
  }

  /** The no-reuse set that applies to this player's real-turn words at this table. */
  private usedSet(g: Game, t: Table, pid: PlayerId): Set<string> {
    return g.mode.usedScope === "room" ? t.usedRoom : setFor(g.usedByPlayer, pid);
  }

  /** A table's accepted words move to the shown words. */
  private revealWords(g: Game, t: Table): void {
    for (const [pid, w] of t.pendingWords) g.lastWords.set(pid, w);
    t.pendingWords.clear();
  }

  /** A player's last shown word this game, if any. Silent and ghost words are never recorded. */
  lastWordOf(pid: PlayerId): LastWord | undefined {
    return this.game?.lastWords.get(pid);
  }

  /** Ends the running game; does nothing if it has already ended. */
  private finish(winners: PlayerId[]): void {
    if (!this.running()) return;
    this.clearBombs();
    this.clearAway();
    const g = this.game;
    if (g) {
      for (const t of g.tables) this.closePrompt(g, t, null);
      // A sudden-death game is reported without a winner: its length would only show when the host pressed the button.
      this.emit(g, { kind: "game-end", winner: winners.length > 0 && g.sudden !== "on", lengthMs: this.playedMs(g, g.startedAt, 0) });
      for (const t of g.tables) {
        t.typing.clear();
        this.revealWords(g, t);
      }
    }
    this.winners = winners;
    this.phase = "results";
    this.resultsStep = "awards";
    this.clearStep();
    const wait = placesOf(this).length > 0 ? FINALE_WORDS_STEP_MS : WORDS_STEP_MS;
    this.stepTimer = this.deps.setTimeout(() => {
      this.stepTimer = null;
      this.showWords();
    }, wait);
    this.changed();
  }

  /** Host (or the timer): the results move from the awards to the word wall. */
  showWords(): void {
    if (this.phase !== "results" || this.resultsStep === "words") return;
    this.clearStep();
    this.resultsStep = "words";
    this.changed();
  }

  /** Stops the room's timers for good; the hub calls it when a room closes. */
  close(): void {
    this.clearStep();
    this.clearBombs();
    this.clearAway();
  }

  private clearStep(): void {
    if (this.stepTimer === null) return;
    this.deps.clearTimeout(this.stepTimer);
    this.stepTimer = null;
  }

  private find(id: PlayerId): Player | undefined {
    return this.list.find((p) => p.id === id);
  }

  /** A random avatar nobody in the room has. MAX_PLAYERS is below AVATAR_COUNT, so one is always free. */
  private freeAvatar(): number {
    const used = new Set(this.list.map((p) => p.avatar));
    const free: number[] = [];
    for (let i = 0; i < AVATAR_COUNT; i++) if (!used.has(i)) free.push(i);
    return free[Math.min(free.length - 1, Math.floor(this.deps.random() * free.length))];
  }

  private newId(): PlayerId {
    for (;;) {
      const id = "p" + Math.floor(this.deps.random() * 2 ** 32).toString(36);
      if (!this.list.some((p) => p.id === id || p.token === id)) return id;
    }
  }

  private resolveName(
    raw: string,
    self: Player | undefined,
  ): { ok: true; nickname: string } | { ok: false; reason: NameFailure } {
    const base = raw.trim();
    if (base.length < NAME_MIN || base.length > NAME_MAX) return { ok: false, reason: "name-length" };
    if (isBlockedName(base, this.blockedNames)) return { ok: false, reason: "name-blocked" };
    const used = new Set(
      this.list.filter((p) => p !== self).map((p) => p.nickname.toLowerCase()),
    );
    let candidate = base;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) {
      const suffix = ` ${n}`;
      candidate = base.slice(0, NAME_MAX - suffix.length).trimEnd() + suffix;
    }
    return { ok: true, nickname: candidate };
  }

  /**
   * The student a table's offline wait is for: alive, on turn and offline, while at least one alive
   * student at the table is still connected (a Wi-Fi cut for everyone skips nobody). Undefined if none.
   */
  private awayTarget(g: Game, t: Table): PlayerId | undefined {
    if (t.closed || t.hold) return undefined; // the turn hasn't started: its wait starts with the bell
    const alive = t.ctx.alive();
    if (!alive.some((p) => p.connected)) return undefined;
    return alive.find((p) => !p.connected && g.mode.isOn(t.ctx, p.id))?.id;
  }

  /** Starts, keeps, pauses or stops every table's offline wait to match the room now. Safe to call at any time. */
  private checkAway(): void {
    const g = this.game;
    if (!g || !this.running() || !g.mode.onAway) {
      this.clearAway();
      return;
    }
    for (const t of g.tables) this.checkAwayAt(g, t);
  }

  /** One table's offline wait. */
  private checkAwayAt(g: Game, t: Table): void {
    const target = this.awayTarget(g, t);
    if (target === undefined) {
      this.clearAwayAt(t);
      return;
    }
    if (this.phase === "paused") {
      const a = t.away;
      if (a) {
        this.deps.clearTimeout(a.handle);
        t.away = null;
        if (a.pid === target) t.awayPaused = { pid: target, remaining: Math.max(0, a.endsAt - this.deps.now()) };
      }
      if (t.awayPaused && t.awayPaused.pid !== target) t.awayPaused = null;
      return;
    }
    if (t.away && t.away.pid === target) return;
    const ms = t.awayPaused?.pid === target ? t.awayPaused.remaining : AWAY_MS;
    this.clearAwayAt(t);
    const away: Away = { pid: target, handle: undefined, endsAt: this.deps.now() + ms };
    t.away = away;
    away.handle = this.deps.setTimeout(() => this.awayFired(g, t, away), ms);
  }

  /** The wait ran out: if it is still this game's wait at this table for the same student, skip them for a heart. */
  private awayFired(g: Game, t: Table, away: Away): void {
    if (t.away !== away) return;
    t.away = null;
    if (this.game !== g || this.phase !== "playing" || !g.mode.onAway || this.awayTarget(g, t) !== away.pid) {
      this.checkAway();
      return;
    }
    g.knockMoment++;
    // A skip is not an explosion: the last explosion's example words must not come back with it.
    t.examples = [];
    t.examplesPrompt = null;
    this.closePrompt(g, t, null);
    g.mode.onAway(t.ctx, away.pid);
    this.changed();
  }

  /** Stops every offline wait of the current game. */
  private clearAway(): void {
    for (const t of this.game?.tables ?? []) this.clearAwayAt(t);
  }

  private clearAwayAt(t: Table): void {
    if (t.away) this.deps.clearTimeout(t.away.handle);
    t.away = null;
    t.awayPaused = null;
  }

  /**
   * Reports one counting event, only for modes that count, except a game's start, which every mode
   * reports (the games per week). So nothing typed in Everyone at once, or how it ends, is ever reported.
   * Nothing typed in sudden death is reported; only the game's end, so the normal part before it is
   * saved. A bug in the counting never reaches the game.
   */
  private emit(g: Game, e: CountEvent): void {
    if (!this.onCount || (g.mode.counts !== true && e.kind !== "game-start")) return;
    if (g.sudden === "on" && e.kind !== "game-end") return;
    try {
      this.onCount(e);
    } catch {
      // Counting must never break a game.
    }
  }

  /** Milliseconds since `since`, with the time spent paused (`pausedBefore` of it was already paused then) left out. */
  private playedMs(g: Game, since: number, pausedBefore: number): number {
    const now = this.deps.now();
    const paused = g.pausedMs - pausedBefore + (g.pausedAt !== null ? now - g.pausedAt : 0);
    return Math.max(0, now - since - paused);
  }

  /** Counts a refused word (for the student on turn and for the refused-words counts), then returns the refusal. */
  private refuse(g: Game, t: Table, kind: "turn" | "silent" | "ghost", reason: "blocked" | "not-a-word" | "doesnt-match" | "used", word: string): SubmitResult {
    if (kind === "turn") t.promptRefused++;
    if (reason === "not-a-word" && /^[a-z]+$/.test(word) && word.length >= 3) {
      this.emit(g, { kind: "refused", word, fits: !!t.prompt && this.checker.matches(t.prompt, word) });
    }
    return { ok: false, reason };
  }

  /**
   * Ends the current prompt. With an outcome it reports it, if the prompt is open and counted; with null it
   * closes it without a report. Closing an already closed prompt does nothing.
   */
  private closePrompt(g: Game, t: Table, outcome: PromptOutcome | null): void {
    if (!t.promptOpen) return;
    t.promptOpen = false;
    if (outcome === null || !t.promptCounted || !t.prompt) return;
    const silentOn = this.settings.silentAnswers === true;
    const ghostsOn = g.activity.id !== "none";
    // Who could answer here: connected players who see this table (tableOf, as submit() decides), the
    // alive ones not on turn silently and the knocked-out ones as ghosts.
    const sees = this.list.filter((p) => p.role === "player" && p.connected && this.tableOf(p.id) === t.id);
    this.emit(g, {
      kind: "prompt",
      prompt: t.prompt,
      outcome,
      upMs: this.playedMs(g, t.promptAt, t.promptPausedMs),
      refusedTries: t.promptRefused,
      silent: { able: silentOn ? sees.filter((p) => p.alive && !g.mode.isOn(t.ctx, p.id)).length : 0, did: t.promptSilent.size },
      ghost: {
        able: ghostsOn ? sees.filter((p) => !p.alive).length : 0,
        did: t.promptGhost.size,
      },
    });
  }

  private changed(scope?: ChangeScope): void {
    this.checkAway();
    this.onChange?.(scope);
  }
}
