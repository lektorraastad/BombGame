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
  | { ok: false; reason: "need-2-players" | "no-prompts" | "already-running" | "unknown-mode" };
export type { SubmitResult };

type Bomb = { handle: unknown; endsAt: number; visible: boolean };
/**
 * A turn waiting for its bell (game start, Sudden death): it starts at `endsAt` (or, while paused,
 * `remaining` after Resume) with the fuse the mode armed meanwhile. No letters, no box, no fuse till then.
 */
type Hold = { handle: unknown; endsAt: number; remaining: number; fuse: { ms: number; visible: boolean } | null };
/** The wait before an offline student on turn is skipped. */
type Away = { g: Game; pid: PlayerId; handle: unknown; endsAt: number };
/** A player's latest accepted real-turn word and the prompt it answered. */
export type LastWord = { word: string; prompt: { text: string; type: PromptType } };

/** One game's record. A context only acts while its record is the room's current, running game. */
type Game = {
  /** Counts bombs that went off; players knocked out by the same bomb share a number. */
  knockMoment: number;
  mode: GameMode;
  activity: KnockoutActivity;
  ctx: ModeContext;
  prompt: Prompt | null;
  recent: string[];
  usedRoom: Set<string>;
  usedByPlayer: Map<PlayerId, Set<string>>;
  /** Each player's private silent words, so a silent answer can't be repeated for points. */
  silentUsed: Map<PlayerId, Set<string>>;
  /** The prompt each accepted word answered, keyed by player and word (turn, silent and ghost words). */
  wordPrompts: Map<string, Prompt>;
  typing: Map<PlayerId, string>;
  /** Shown words, one per player. */
  lastWords: Map<PlayerId, LastWord>;
  /** Accepted words not yet shown; they move to lastWords when the next prompt is dealt or the game ends. */
  pendingWords: Map<PlayerId, LastWord>;
  bomb: Bomb | null;
  pausedRemaining: number | null;
  /** Prompts dealt this game, skips included. */
  dealt: number;
  /** The lap Rising difficulty follows (private: no view shows it). */
  lap: number;
  /** `dealt` when this lap began, and how many prompts it lasts. */
  lapStart: number;
  lapSize: number;
  // Counting (see counting.ts). Times are the room's clock; pauses are left out of every length.
  startedAt: number;
  /** When the current pause began; null while playing. */
  pausedAt: number | null;
  /** Total time paused so far, not counting a pause still going. */
  pausedMs: number;
  /** When the current prompt was dealt, and `pausedMs` at that moment. */
  promptAt: number;
  promptPausedMs: number;
  /** The prompt is dealt and not yet closed. */
  promptOpen: boolean;
  /** The prompt will be reported (the mode counts and did not call dontCount). */
  promptCounted: boolean;
  /** Refused words from the student on turn during this prompt. */
  promptRefused: number;
  /** Students who answered this prompt silently, and ghosts who answered it. */
  promptSilent: Set<PlayerId>;
  promptGhost: Set<PlayerId>;
  /** Sudden death: off, waiting for Resume, or on until the game ends. */
  sudden: SuddenDeath;
  /** The turn waiting for its bell; null when none is. */
  hold: Hold | null;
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
  /** Example answers for the last exploded prompt (empty if switched off). */
  examples: string[] = [];
  /** The prompt those examples answer (the one that just exploded); null when there are no examples. */
  examplesPrompt: { text: string; type: string } | null = null;
  /** Which step of the results the screens show. */
  resultsStep: "awards" | "words" = "awards";

  private readonly blockedNames: string[];
  private readonly onChange?: () => void;
  private readonly onCount?: (e: CountEvent) => void;
  private readonly list: Player[] = [];
  private readonly bannedTokens = new Set<string>();
  private readonly modes: GameMode[];
  private readonly activities: KnockoutActivity[];
  private readonly rarity: Rarity;
  private readonly bells: TurnBells;
  private game: Game | null = null;
  private stepTimer: unknown = null;
  /** The running offline wait, if any. */
  private away: Away | null = null;
  /** While paused: the student whose wait was running and how much of it was left. */
  private awayPaused: { pid: PlayerId; remaining: number } | null = null;

  constructor(opts: {
    code: string;
    deps: EngineDeps;
    checker: WordChecker;
    bank: PromptBank;
    blockedNames: Iterable<string>;
    onChange?: () => void;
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
    this.game?.lastWords.delete(gone.id);
    this.game?.pendingWords.delete(gone.id);
    if (this.game && this.running() && gone.role === "player") {
      this.game.mode.onPlayerGone(this.game.ctx, gone.id);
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
    if (this.list.length < MIN_PLAYERS) return { ok: false, reason: "need-2-players" };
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
    this.clearBomb();
    this.clearStep();
    this.clearAway();
    this.resultsStep = "awards";
    this.winners = [];
    this.acceptedWords = [];
    this.examples = [];
    this.examplesPrompt = null;
    const g: Game = {
      knockMoment: 0,
      mode,
      activity,
      ctx: undefined as unknown as ModeContext,
      prompt: null,
      recent: [],
      usedRoom: new Set(),
      usedByPlayer: new Map(),
      silentUsed: new Map(),
      wordPrompts: new Map(),
      typing: new Map(),
      lastWords: new Map(),
      pendingWords: new Map(),
      bomb: null,
      pausedRemaining: null,
      dealt: 0,
      lap: 1,
      lapStart: 0,
      lapSize: this.list.filter((p) => p.role === "player" && p.alive).length,
      startedAt: this.deps.now(),
      pausedAt: null,
      pausedMs: 0,
      promptAt: this.deps.now(),
      promptPausedMs: 0,
      promptOpen: false,
      promptCounted: false,
      promptRefused: 0,
      promptSilent: new Set(),
      promptGhost: new Set(),
      sudden: "off",
      hold: null,
    };
    g.ctx = this.makeContext(g);
    this.game = g;
    this.phase = "playing";
    this.emit(g, { kind: "game-start", mode: mode.id, setup: String(this.settings.preset), players: this.list.filter((p) => p.role === "player" && p.connected).length });
    // The first turn waits for the game start's bell; the mode picks who starts now (the arrow swings in).
    this.holdTurn(g, this.bells.startMs);
    mode.start(g.ctx);
    this.changed();
    return { ok: true };
  }

  pause(): void {
    const g = this.game;
    if (!g || this.phase !== "playing") return;
    g.pausedRemaining = this.bombRemaining();
    g.pausedAt = this.deps.now();
    if (g.bomb) this.deps.clearTimeout(g.bomb.handle);
    if (g.hold) {
      this.deps.clearTimeout(g.hold.handle);
      g.hold.handle = undefined;
      g.hold.remaining = Math.max(0, g.hold.endsAt - this.deps.now());
    }
    this.phase = "paused";
    this.changed();
  }

  resume(): void {
    const g = this.game;
    if (!g || this.phase !== "paused") return;
    const remaining = g.pausedRemaining;
    const visible = g.bomb?.visible ?? false;
    const hadBomb = g.bomb !== null;
    g.pausedRemaining = null;
    if (g.pausedAt !== null) g.pausedMs += this.deps.now() - g.pausedAt;
    g.pausedAt = null;
    g.bomb = null;
    this.phase = "playing";
    if (hadBomb && remaining !== null) this.armBomb(g, remaining, visible);
    if (g.hold) this.startHold(g, g.hold, g.hold.remaining);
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

  /** Whether the host may start sudden death now: a running game whose mode has it, and it is still off. */
  suddenDeathAllowed(): boolean {
    const g = this.game;
    return !!g && this.running() && !!g.mode.onSuddenDeath && g.sudden === "off";
  }

  /**
   * The host starts sudden death: at once while playing, or on Resume while paused. It can't be undone;
   * it lasts until the game ends. The room's settings are never touched.
   */
  startSuddenDeath(): { ok: true } | { ok: false; reason: "not-running" | "not-allowed" | "already-on" } {
    const g = this.game;
    if (!g || !this.running()) return { ok: false, reason: "not-running" };
    if (!g.mode.onSuddenDeath) return { ok: false, reason: "not-allowed" };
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
    if (!this.game || this.phase !== "playing") return;
    this.closePrompt(this.game, "skipped");
    this.game.mode.onSkip(this.game.ctx);
    this.changed();
  }

  /** Sudden death turns on: everyone still in drops to one heart, then the mode deals and arms. */
  private beginSuddenDeath(g: Game): void {
    g.sudden = "on";
    this.closePrompt(g, null);
    this.examples = [];
    this.examplesPrompt = null;
    for (const p of g.ctx.alive()) p.lives = Math.min(p.lives, 1);
    // The next turn waits for the Sudden death bell; the hearts drop at once.
    this.holdTurn(g, this.bells.suddenMs);
    g.mode.onSuddenDeath?.(g.ctx);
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
    this.clearBomb();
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
    // The turn waits for its bell: nobody answers yet (no letters are shown).
    if (g.hold) return { ok: false, reason: "not-your-turn" };

    const p = this.find(pid);
    if (!p || p.role !== "player") return { ok: false, reason: "not-playing" };
    let kind: "turn" | "silent" | "ghost";
    if (!p.alive) kind = "ghost";
    else if (g.mode.isOn(g.ctx, pid)) kind = "turn";
    else if (this.settings.silentAnswers === true) kind = "silent";
    else return { ok: false, reason: "not-your-turn" };

    if (this.checker.isBlocked(word)) return this.refuse(g, kind, "blocked", word);
    if (!this.checker.isWord(word)) return this.refuse(g, kind, "not-a-word", word);
    if (!g.prompt || !this.checker.matches(g.prompt, word)) return this.refuse(g, kind, "doesnt-match", word);
    // The prompt this word answers: a turn word deals the next prompt before it is recorded below.
    const answered = g.prompt;

    let result: SubmitResult;
    if (kind === "turn") {
      if (this.usedSet(g, pid).has(word)) return this.refuse(g, kind, "used", word);
      this.closePrompt(g, "accepted");
      g.mode.onWord(g.ctx, pid, word);
      result = { ok: true, kind };
    } else if (kind === "silent") {
      const silent = setFor(g.silentUsed, pid);
      if (silent.has(word)) return { ok: false, reason: "used" };
      silent.add(word);
      p.score += 1;
      result = { ok: true, kind };
    } else {
      result = g.activity.onWord(g.ctx, pid, word);
    }
    if (result.ok) {
      if (kind === "silent") g.promptSilent.add(pid);
      if (kind === "ghost") g.promptGhost.add(pid);
      this.emit(g, { kind: "word", word, turn: kind === "turn", known: this.checker.isKnown(word) });
      const key = `${pid}\n${word}`;
      if (!g.wordPrompts.has(key)) g.wordPrompts.set(key, answered);
    }
    this.changed();
    return result;
  }

  /**
   * Live text from a player's box; stored only when liveTyping is on and only for the
   * player a view can show (the mode's `current`). Everyone at once has no `current`,
   * so its keystrokes store nothing and broadcast nothing.
   */
  typing(pid: PlayerId, text: string): void {
    if (typeof text !== "string" || !this.game || this.settings.liveTyping !== true) return;
    if (!this.isOn(pid) || this.modeView()?.current !== pid) return;
    this.game.typing.set(pid, text.slice(0, MAX_TYPING));
    this.changed();
  }

  typingOf(pid: PlayerId): string | undefined {
    return this.game?.typing.get(pid);
  }

  // ---- read access for views ----

  /** The prompt the screens show: none while the turn waits for its bell. */
  prompt(): Prompt | null {
    if (this.game?.hold) return null;
    return this.game?.prompt ?? null;
  }

  /** Milliseconds until the held turn starts on its bell (frozen while paused); null when no turn waits. */
  startsInMs(): number | null {
    const h = this.game?.hold;
    if (!h || !this.running()) return null;
    return this.phase === "paused" ? h.remaining : Math.max(0, h.endsAt - this.deps.now());
  }

  bombRemaining(): number {
    const g = this.game;
    if (!g) return 0;
    if (g.hold) return g.hold.fuse?.ms ?? 0;
    if (g.pausedRemaining !== null) return g.pausedRemaining;
    return g.bomb ? Math.max(0, g.bomb.endsAt - this.deps.now()) : 0;
  }

  /** Whether the armed bomb's countdown may be shown. */
  bombVisible(): boolean {
    return this.game?.bomb?.visible ?? false;
  }

  /** The mode context of the current (or last) game. Throws in the lobby before any game. */
  context(): ModeContext {
    if (!this.game) throw new Error("no game");
    return this.game.ctx;
  }

  /** The mode's private state for this game. */
  state(): Record<string, unknown> {
    return this.context().state;
  }

  mode(): GameMode | undefined {
    return this.game?.mode;
  }

  activity(): KnockoutActivity | undefined {
    return this.game?.activity;
  }

  /** The mode's public view data for the current (or last) game; null before any game. */
  modeView(): Record<string, unknown> | null {
    const g = this.game;
    return g ? g.mode.view(g.ctx) : null;
  }

  /** The knockout activity's view for one player; null before any game. */
  activityView(pid: PlayerId): Record<string, unknown> | null {
    const g = this.game;
    return g ? g.activity.view(g.ctx, pid) : null;
  }

  /** Whether this player is on (their words count as real turns) in the running game, paused or not. */
  isOn(pid: PlayerId): boolean {
    const g = this.game;
    return !!g && this.running() && !g.hold && g.mode.isOn(g.ctx, pid);
  }

  /** Who gets the bomb next, only when "You're next!" is on and the mode knows. Private to that student's laptop. */
  nextUp(): PlayerId | undefined {
    const g = this.game;
    if (!g || !this.running() || this.settings.headsUp !== true || !g.mode.nextUp) return undefined;
    return g.mode.nextUp(g.ctx);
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
    return g?.activity.privateWords ? [...g.activity.privateWords(g.ctx, pid)] : [];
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

  private makeContext(g: Game): ModeContext {
    return {
      settings: this.settings,
      random: () => this.deps.random(),
      now: () => this.deps.now(),
      alive: () => this.list.filter((p) => p.role === "player" && p.alive),
      prompt: () => g.prompt,
      newPrompt: () => this.newPrompt(g),
      armBomb: (ms, visible) => { if (this.live(g)) this.armBomb(g, ms, visible); },
      bombRemaining: () => (this.game === g ? this.bombRemaining() : 0),
      player: (pid) => this.find(pid),
      revive: (pid, lives) => {
        const p = this.find(pid);
        if (!this.live(g) || !p) return;
        p.alive = true;
        p.knockedAt = null;
        p.lives = lives;
        this.changed();
      },
      loseLife: (pid) => { if (this.live(g)) this.loseLife(g, pid); },
      acceptWord: (pid, word) => { if (this.live(g)) this.acceptWord(g, pid, word); },
      explodedPrompt: (p) => {
        if (!this.live(g)) return;
        // Sudden death: "Could have said" would never leave the screen with such short fuses.
        this.examples = this.settings.exampleAnswers === true && g.sudden !== "on"
          ? this.checker.examples(p, EXAMPLE_COUNT, () => this.deps.random())
          : [];
        this.examplesPrompt = this.examples.length > 0 ? { text: p.text, type: p.type } : null;
      },
      endGame: (winners) => { if (this.live(g)) this.finish(winners); },
      dontCount: () => { if (this.live(g)) g.promptCounted = false; },
      suddenDeath: () => this.game === g && g.sudden === "on",
      suddenBellMs: () => this.bells.suddenMs,
      state: {},
      activityState: {},
    };
  }

  /** Outside a running game this deals nothing and returns the last prompt. */
  private newPrompt(g: Game): Prompt {
    if (!this.live(g)) {
      if (!g.prompt) throw new Error("newPrompt outside a running game");
      return g.prompt;
    }
    // A prompt still open here ended some other way (a kick, say): it is not counted.
    this.closePrompt(g, null);
    this.revealWords(g);
    this.countLap(g);
    // Sudden death deals very easy letters only: Rising's first stage, whatever the room's difficulty.
    const sudden = g.sudden === "on";
    const p = this.bank.next({
      band: sudden ? "rising" : this.band(),
      types: this.promptTypes(),
      random: () => this.deps.random(),
      avoid: g.recent,
      stage: sudden ? 1 : Math.min(3, g.lap),
    });
    g.dealt++;
    g.prompt = p;
    // Old half-typed text (maybe a silent or ghost word) must not show for the new prompt.
    g.typing.clear();
    g.recent.push(promptKey(p));
    if (g.recent.length > AVOID_RECENT) g.recent.shift();
    g.promptAt = this.deps.now();
    g.promptPausedMs = g.pausedMs;
    g.promptOpen = true;
    g.promptCounted = g.mode.counts === true;
    g.promptRefused = 0;
    g.promptSilent.clear();
    g.promptGhost.clear();
    g.activity.onPrompt(g.ctx);
    return p;
  }

  /**
   * Before each prompt: the mode's own lap if it has one (Everyone at once: the round), else a new
   * lap once this one has dealt as many prompts as players were alive when it began. Never goes down.
   */
  private countLap(g: Game): void {
    if (g.mode.lap) {
      g.lap = g.mode.lap(g.ctx);
    } else if (g.dealt - g.lapStart >= g.lapSize) {
      g.lap++;
      g.lapStart = g.dealt;
      g.lapSize = Math.max(1, g.ctx.alive().length);
    }
  }

  private armBomb(g: Game, ms: number, visible: boolean): void {
    if (g.hold) {
      // The turn waits for its bell: the fuse starts then.
      g.hold.fuse = { ms, visible };
      return;
    }
    this.clearBomb();
    const bomb: Bomb = { handle: undefined, endsAt: this.deps.now() + ms, visible };
    g.bomb = bomb;
    if (this.phase === "paused") {
      g.pausedRemaining = ms;
      return;
    }
    bomb.handle = this.deps.setTimeout(() => this.explode(g, bomb), ms);
  }

  /** Stops the bomb, and a turn still waiting for its bell. */
  private clearBomb(): void {
    const g = this.game;
    if (g?.hold) {
      this.deps.clearTimeout(g.hold.handle);
      g.hold = null;
    }
    if (!g?.bomb) return;
    this.deps.clearTimeout(g.bomb.handle);
    g.bomb = null;
    g.pausedRemaining = null;
  }

  /**
   * The turn waits `ms` for its bell (nothing with 0). A fuse already burning stops and starts again
   * on the bell with what it had left; a wait already running is replaced (it keeps its fuse).
   */
  private holdTurn(g: Game, ms: number): void {
    if (!(ms > 0)) return;
    let fuse = g.hold?.fuse ?? null;
    if (g.hold) this.deps.clearTimeout(g.hold.handle);
    else if (g.bomb || g.pausedRemaining !== null) {
      fuse = { ms: this.bombRemaining(), visible: g.bomb?.visible ?? false };
      this.clearBomb();
    }
    const hold: Hold = { handle: undefined, endsAt: this.deps.now() + ms, remaining: ms, fuse };
    g.hold = hold;
    if (this.phase === "playing") this.startHold(g, hold, ms);
  }

  /** Runs a wait's timer: `ms` from now. */
  private startHold(g: Game, hold: Hold, ms: number): void {
    this.deps.clearTimeout(hold.handle);
    hold.endsAt = this.deps.now() + ms;
    hold.handle = this.deps.setTimeout(() => this.releaseHold(g, hold), ms);
  }

  /** The bell: the letters show, the box opens and the fuse starts. The prompt's counted time starts now. */
  private releaseHold(g: Game, hold: Hold): void {
    if (this.game !== g || g.hold !== hold || this.phase !== "playing") return;
    g.hold = null;
    g.promptAt = this.deps.now();
    g.promptPausedMs = g.pausedMs;
    if (hold.fuse) this.armBomb(g, hold.fuse.ms, hold.fuse.visible);
    this.changed();
  }

  private explode(g: Game, bomb: Bomb): void {
    // Only the current game's current bomb may go off.
    if (this.game !== g || g.bomb !== bomb || this.phase !== "playing") return;
    g.bomb = null;
    g.knockMoment++;
    this.closePrompt(g, "exploded");
    g.mode.onExplode(g.ctx);
    this.changed();
  }

  private loseLife(g: Game, pid: PlayerId): void {
    const p = this.find(pid);
    if (!p || !p.alive) return;
    p.lives = Math.max(0, p.lives - 1);
    if (p.lives === 0) {
      p.alive = false;
      p.knockedAt = g.knockMoment;
      g.activity.onKnockedOut(g.ctx, pid);
    }
  }

  private acceptWord(g: Game, pid: PlayerId, word: string): void {
    const p = this.find(pid);
    if (!p) return;
    this.usedSet(g, pid).add(word);
    this.acceptedWords.push({ pid, word });
    if (g.prompt) g.pendingWords.set(pid, { word, prompt: { text: g.prompt.text, type: g.prompt.type } });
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

  /** The no-reuse set that applies to this player's real-turn words. */
  private usedSet(g: Game, pid: PlayerId): Set<string> {
    return g.mode.usedScope === "room" ? g.usedRoom : setFor(g.usedByPlayer, pid);
  }

  private revealWords(g: Game): void {
    for (const [pid, w] of g.pendingWords) g.lastWords.set(pid, w);
    g.pendingWords.clear();
  }

  /** A player's last shown word this game, if any. Silent and ghost words are never recorded. */
  lastWordOf(pid: PlayerId): LastWord | undefined {
    return this.game?.lastWords.get(pid);
  }

  /** Ends the running game; does nothing if it has already ended. */
  private finish(winners: PlayerId[]): void {
    if (!this.running()) return;
    this.clearBomb();
    this.clearAway();
    if (this.game) {
      this.closePrompt(this.game, null);
      // A sudden-death game is reported without a winner: its length would only show when the host pressed the button.
      this.emit(this.game, { kind: "game-end", winner: winners.length > 0 && this.game.sudden !== "on", lengthMs: this.playedMs(this.game, this.game.startedAt, 0) });
      this.game.typing.clear();
      this.revealWords(this.game);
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
    this.clearBomb();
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
   * The student the offline wait is for: alive, on turn and offline, while at least one alive
   * student is still connected (a Wi-Fi cut for everyone skips nobody). Undefined if none.
   */
  private awayTarget(g: Game): PlayerId | undefined {
    if (g.hold) return undefined; // the turn hasn't started: its wait starts with the bell
    const alive = g.ctx.alive();
    if (!alive.some((p) => p.connected)) return undefined;
    return alive.find((p) => !p.connected && g.mode.isOn(g.ctx, p.id))?.id;
  }

  /** Starts, keeps, pauses or stops the offline wait to match the room now. Safe to call at any time. */
  private checkAway(): void {
    const g = this.game;
    if (!g || !this.running() || !g.mode.onAway) {
      this.clearAway();
      return;
    }
    const target = this.awayTarget(g);
    if (target === undefined) {
      this.clearAway();
      return;
    }
    if (this.phase === "paused") {
      const a = this.away;
      if (a) {
        this.deps.clearTimeout(a.handle);
        this.away = null;
        if (a.pid === target) this.awayPaused = { pid: target, remaining: Math.max(0, a.endsAt - this.deps.now()) };
      }
      if (this.awayPaused && this.awayPaused.pid !== target) this.awayPaused = null;
      return;
    }
    if (this.away && this.away.g === g && this.away.pid === target) return;
    const ms = this.awayPaused?.pid === target ? this.awayPaused.remaining : AWAY_MS;
    this.clearAway();
    const away: Away = { g, pid: target, handle: undefined, endsAt: this.deps.now() + ms };
    this.away = away;
    away.handle = this.deps.setTimeout(() => this.awayFired(away), ms);
  }

  /** The wait ran out: if it is still this game's wait for the same student, skip them for a heart. */
  private awayFired(away: Away): void {
    if (this.away !== away) return;
    this.away = null;
    const g = away.g;
    if (this.game !== g || this.phase !== "playing" || !g.mode.onAway || this.awayTarget(g) !== away.pid) {
      this.checkAway();
      return;
    }
    g.knockMoment++;
    // A skip is not an explosion: the last explosion's example words must not come back with it.
    this.examples = [];
    this.examplesPrompt = null;
    this.closePrompt(g, null);
    g.mode.onAway(g.ctx, away.pid);
    this.changed();
  }

  private clearAway(): void {
    if (this.away) this.deps.clearTimeout(this.away.handle);
    this.away = null;
    this.awayPaused = null;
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
  private refuse(g: Game, kind: "turn" | "silent" | "ghost", reason: "blocked" | "not-a-word" | "doesnt-match" | "used", word: string): SubmitResult {
    if (kind === "turn") g.promptRefused++;
    if (reason === "not-a-word" && /^[a-z]+$/.test(word) && word.length >= 3) {
      this.emit(g, { kind: "refused", word, fits: !!g.prompt && this.checker.matches(g.prompt, word) });
    }
    return { ok: false, reason };
  }

  /**
   * Ends the current prompt. With an outcome it reports it, if the prompt is open and counted; with null it
   * closes it without a report. Closing an already closed prompt does nothing.
   */
  private closePrompt(g: Game, outcome: PromptOutcome | null): void {
    if (!g.promptOpen) return;
    g.promptOpen = false;
    if (outcome === null || !g.promptCounted || !g.prompt) return;
    const alive = g.ctx.alive();
    const silentOn = this.settings.silentAnswers === true;
    const ghostsOn = g.activity.id !== "none";
    this.emit(g, {
      kind: "prompt",
      prompt: g.prompt,
      outcome,
      upMs: this.playedMs(g, g.promptAt, g.promptPausedMs),
      refusedTries: g.promptRefused,
      silent: { able: silentOn ? alive.filter((p) => p.connected && !g.mode.isOn(g.ctx, p.id)).length : 0, did: g.promptSilent.size },
      ghost: {
        able: ghostsOn ? this.list.filter((p) => p.role === "player" && !p.alive && p.connected).length : 0,
        did: g.promptGhost.size,
      },
    });
  }

  private changed(): void {
    this.checkAway();
    this.onChange?.();
  }
}
