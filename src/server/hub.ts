// The hub: rooms, connections and the messages between them, with no network code.
// Adapters (Netlify, the local dev server) call connect() for each socket and pass its text in.
import { randomBytes, randomUUID } from "node:crypto";
import type { Band, EngineDeps, PromptType } from "../engine/types.ts";
import type { WordChecker } from "../engine/words.ts";
import type { Rarity } from "../engine/rarity.ts";
import type { PromptBank } from "../engine/prompts.ts";
import type { PlayerId, Room } from "../engine/room.ts";
import { makeRoomCode } from "../engine/room.ts";
import { createRoom } from "../engine/registry.ts";
import type { TurnBells } from "../engine/bells.ts";
import { TURN_BELLS } from "../engine/bells.ts";
import { circlesOf, controlView, hostView, playerView } from "../engine/views.ts";
import { validate } from "./protocol.ts";
import type { ClientMsg, Role, ServerMsg } from "./protocol.ts";
import { AttemptLimiter, passcodeMatches, makeHostKey, hostKeyValid, linkSecretUsable, makeTeacherKey, teacherKeyValid } from "./passcode.ts";
import type { CountEvent } from "../engine/counting.ts";
import { GameTally, RoomWords, MIN_COUNTED_PLAYERS, gameStartCounts, type Counts } from "./counting/counts.ts";
import type { CountKeeper } from "./counting/keeper.ts";
import { statsView, type StatsView } from "./counting/stats-view.ts";

export type Conn = { send(text: string): void; close(code: number, reason: string): void };
export type ConnHandle = { message(text: string): void; closed(): void };

export const MAX_ROOMS = 20;
export const IDLE_MS = 30 * 60_000;
/** A demo room has computer players only, so it closes sooner. */
export const DEMO_IDLE_MS = 5 * 60_000;
const RATE_WINDOW_MS = 1000;
const MAX_MSGS_PER_WINDOW = 20;
const MAX_TYPING_PER_WINDOW = 10;
export const CLOSE_KICKED = 4003;
export const CLOSE_ROOM_CLOSED = 4004;
const BANDS: Band[] = ["easy", "normal", "rising", "hard"];
const PROMPT_TYPES: PromptType[] = ["contains", "starts", "ends"];

/** How many prompts the shared bank has for each band and single type, for the control panel's warning. */
export type PromptCounts = Record<Band, Record<PromptType, number>>;

function countPrompts(bank: PromptBank): PromptCounts {
  const out = {} as PromptCounts;
  for (const band of BANDS) {
    out[band] = {} as Record<PromptType, number>;
    for (const type of PROMPT_TYPES) out[band][type] = bank.size(band, [type]);
  }
  return out;
}

type Client = {
  id: string;
  conn: Conn;
  room: HubRoom | null;
  role: Role | null;
  pid: PlayerId | null;
  windowStart: number;
  count: number;
  typingCount: number;
};

type Turn = { key: string; startedAt: number; pausedAt: number | null; pausedMs: number };

type HubRoom = {
  room: Room;
  hostToken: string;
  clients: Set<Client>;
  idle: unknown;
  broadcastQueued: boolean;
  /** What the last broadcast showed, to tell an explosion or a word from the one before. */
  seen: Seen | null;
  /** The current Classic player whose word was just refused, for the next broadcast only. Never the word. */
  refused: string | null;
  /** Who gave an accepted silent or ghost answer since the last broadcast, in order. Never the words. */
  sparks: Moment[];
  /** Each shown table's current turn (who has the bomb, and which prompt), timed from when the hub first saw it. */
  turns: Map<number, Turn>;
  /** A keystroke's update is queued for these tables (a scoped broadcast); empty with none. */
  typingAt: Set<number>;
  /** A practice room: set when the room is made, and its games are never counted. */
  practice: boolean;
  /** The demo id when this is a demo room (always a practice room), else null. */
  demo: string | null;
  /** The words this room has reported to the counts, for as long as the room is open. */
  words: RoomWords;
  /** The running game's counts until it ends; null between games. */
  tally: GameTally | null;
};

/** One table's part of what a broadcast showed. */
type TableSeen = {
  lastWord: string | null;
  lastWordPid: string | null;
  answered: Set<string>;
  /** Classic's current player; null in Everyone at once and the lobby. */
  current: string | null;
  /** The prompt being played, as type:text; "" with none. */
  promptKey: string;
  /** Who was skipped for being offline, as "pid:n" (n counts skips this game); null with none. */
  skip: string | null;
  skipPid: string | null;
  /** The turn waits for its bell (game start, Sudden death, the final's changeover): it has no age yet. */
  held: boolean;
};

/** A table the last broadcast didn't know (a new game's or the final's): nothing on it yet. */
const NO_TABLE: TableSeen = { lastWord: null, lastWordPid: null, answered: new Set(), current: null, promptKey: "", skip: null, skipPid: null, held: false };

/** The parts of a room that lastEvent and the moments compare between broadcasts. */
type Seen = {
  phase: string;
  lives: Map<string, number>;
  /** Alive players with role "player". */
  alive: Set<string>;
  winners: string[];
  /** Sudden death is on. */
  sudden: boolean;
  /** Groups' stage from the overview ("circles" or "final"); null in every other mode and in the lobby. */
  stage: string | null;
  /** Every table of the game by id (the main table alone before any game). */
  tables: Map<number, TableSeen>;
  closed: Set<number>;
  /** The tables the screens show, in order: Groups' circles while they play, otherwise the main table. */
  shown: number[];
  /** The shown table each student is seated at. */
  seatOf: Map<string, number>;
};

export type LastEvent = "explosion" | "word" | null;

/** Something that just happened, for the screens to mark briefly. No moment ever carries a typed word. */
export type Moment =
  | { kind: "word"; pid: string } // Classic: lastWord changed; Everyone: a new id in answered
  | { kind: "hearts"; pids: string[] } // players whose lives went down
  | { kind: "heart-up"; pids: string[] } // players alive before and after whose lives went up: a bonus heart, never a comeback
  | { kind: "explosion"; table?: number } // one per table that went off; `table` only while more than one table is shown
  | { kind: "refused"; pid: string } // only the current Classic player
  | { kind: "silent"; pid: string } // a student off the bomb gave an accepted silent answer; who, never what
  | { kind: "ghost"; pid: string } // a knocked-out student gave an accepted ghost answer; who, never what
  | { kind: "all-answered" } // Everyone: every alive player has answered this round
  | { kind: "sudden-death" } // the host's Sudden death has just started (its heart drop comes as a hearts moment, never an explosion)
  | { kind: "final" } // Groups: the circles have just joined into the final (its "One each" hearts come as a hearts moment, never an explosion)
  | { kind: "win"; pids: string[] }; // phase became results with at least one winner

/** The refusal reasons that show a "refused" moment; any other refusal stays private to the sender. */
export const REFUSED_SHOWN: readonly string[] = ["not-a-word", "doesnt-match", "used", "blocked"];

function tableSeenOf(room: Room, id: number): TableSeen {
  const lobby = room.phase === "lobby";
  const mode = lobby ? null : room.modeView(id);
  const lw = mode?.lastWord as { pid: string; word: string } | null | undefined;
  const prompt = lobby ? null : room.prompt(id);
  const sk = mode?.skipped as { pid?: unknown; n?: unknown } | null | undefined;
  const skipped = sk && typeof sk.pid === "string" ? { pid: sk.pid, n: sk.n } : null;
  return {
    lastWord: lw ? `${lw.pid}:${lw.word}` : null,
    lastWordPid: lw ? lw.pid : null,
    answered: new Set(Array.isArray(mode?.answered) ? (mode.answered as string[]) : []),
    current: typeof mode?.current === "string" ? mode.current : null,
    promptKey: prompt ? `${prompt.type}:${prompt.text}` : "",
    skip: skipped ? `${skipped.pid}:${skipped.n}` : null,
    skipPid: skipped ? skipped.pid : null,
    held: room.startsInMs(id) !== null,
  };
}

function seenOf(room: Room): Seen {
  const all = room.tables();
  const ids = all.length > 0 ? all.map((t) => t.id) : [room.mainTable()];
  const shown = circlesOf(room) ?? [room.mainTable()];
  const seatOf = new Map<string, number>();
  for (const t of all) if (shown.includes(t.id)) for (const pid of t.members) seatOf.set(pid, t.id);
  const stage = room.phase === "lobby" ? undefined : room.overview()?.phase;
  return {
    phase: room.phase,
    lives: new Map(room.players().map((p) => [p.id, p.lives])),
    alive: new Set(room.players().filter((p) => p.role === "player" && p.alive).map((p) => p.id)),
    winners: [...room.winners],
    sudden: room.phase !== "lobby" && room.suddenDeath() === "on",
    stage: typeof stage === "string" ? stage : null,
    tables: new Map(ids.map((id) => [id, tableSeenOf(room, id)])),
    closed: new Set(all.filter((t) => t.closed).map((t) => t.id)),
    shown,
    seatOf,
  };
}

/** A table as the last broadcast saw it; a table it didn't know has nothing on it. */
const before = (prev: Seen, id: number): TableSeen => prev.tables.get(id) ?? NO_TABLE;

/** The students skipped for being offline since the last broadcast, at any table. */
function skippedNow(prev: Seen, next: Seen): Set<string> {
  const out = new Set<string>();
  for (const [id, t] of next.tables) if (t.skip !== before(prev, id).skip && t.skipPid) out.add(t.skipPid);
  return out;
}

/**
 * Players whose lives went down since the last broadcast, and the shown tables whose bomb went off. A
 * skipped turn's heart is shown as a lost heart; it counts as an explosion only if someone else's lives
 * went down too. `explosion` is true for a bomb whose table isn't shown (the one that started the final).
 */
function livesLost(prev: Seen, next: Seen): { hearts: string[]; explosion: boolean; tables: Set<number> } {
  const hearts: string[] = [];
  let explosion = false;
  const tables = new Set<number>();
  // Sudden death's heart drop is not a bomb going off: only the falling note, no boom.
  const dropped = suddenNow(prev, next);
  // Nor is the final's "One each": a finalist's hearts set to one.
  const final = finalNow(prev, next);
  const skipped = skippedNow(prev, next);
  for (const [id, lives] of next.lives) {
    const was = prev.lives.get(id);
    if (was === undefined || lives >= was) continue;
    hearts.push(id);
    if (skipped.has(id) || dropped || (final && next.alive.has(id))) continue;
    explosion = true;
    const t = next.seatOf.get(id);
    if (t !== undefined) tables.add(t);
  }
  return { hearts, explosion, tables };
}

/** Sudden death started since the last broadcast (at once, or on Resume). */
const suddenNow = (prev: Seen | null, next: Seen): boolean => prev !== null && !prev.sudden && next.sudden && next.phase === "playing";

/** Groups' circles joined into the final since the last broadcast (playing or paused). */
const finalNow = (prev: Seen | null, next: Seen): boolean =>
  prev !== null && prev.stage === "circles" && next.stage === "final" && (next.phase === "playing" || next.phase === "paused");

/** Sudden death's start: the moment, and the hearts that dropped with it. */
function suddenMoments(prev: Seen, next: Seen): Moment[] {
  const { hearts } = livesLost(prev, next);
  return [{ kind: "sudden-death" }, ...(hearts.length > 0 ? [{ kind: "hearts" as const, pids: hearts }] : [])];
}

/** The game ended with a winner since the last broadcast. */
const won = (next: Seen): Moment[] =>
  next.phase === "results" && next.winners.length > 0 ? [{ kind: "win", pids: [...next.winners] }] : [];

/** The explosion moments: one per shown table that went off while several are shown, else one without a table. */
function explosions(next: Seen, tables: Set<number>): Moment[] {
  if (next.shown.length <= 1 || tables.size === 0) return [{ kind: "explosion" }];
  return next.shown.filter((id) => tables.has(id)).map((id) => ({ kind: "explosion" as const, table: id }));
}

/**
 * Every moment since the last broadcast. Like lastEvent, nothing counts unless the game was playing,
 * and nothing on the way back to the lobby. The exceptions are a win from a paused game (a kick
 * during a pause can leave one player) and a start (Sudden death's, the final's) from a paused game.
 * A refusal is passed in, as the room keeps no record of it.
 */
function momentsBetween(prev: Seen | null, next: Seen, refused: string | null, sparks: Moment[] = []): Moment[] {
  // A start on Resume brings its moments with it; otherwise nothing comes from a paused game but a win.
  if (prev && prev.phase === "paused") {
    const final: Moment[] = finalNow(prev, next) ? [{ kind: "final" }] : [];
    return suddenNow(prev, next) ? [...final, ...suddenMoments(prev, next), ...won(next)] : [...final, ...won(next)];
  }
  if (!prev || prev.phase !== "playing" || next.phase === "lobby") return [];
  const out: Moment[] = [];
  const words = new Set<string>();
  let allAnswered = false;
  for (const [id, t] of next.tables) {
    const was = before(prev, id);
    if (t.lastWord !== null && t.lastWord !== was.lastWord && t.lastWordPid) words.add(t.lastWordPid);
    // A new prompt (a new round) starts a fresh answered list, so every id in it is new.
    const answeredBefore = t.promptKey === was.promptKey ? was.answered : new Set<string>();
    const fresh = [...t.answered].filter((pid) => !answeredBefore.has(pid));
    for (const pid of fresh) words.add(pid);
    if (fresh.length > 0 && next.alive.size > 0 && [...next.alive].every((pid) => t.answered.has(pid))) allAnswered = true;
  }
  for (const pid of words) out.push({ kind: "word", pid });

  const { hearts, explosion, tables } = livesLost(prev, next);
  if (suddenNow(prev, next)) out.push({ kind: "sudden-death" });
  if (finalNow(prev, next)) out.push({ kind: "final" });
  if (hearts.length > 0) out.push({ kind: "hearts", pids: hearts });
  const ups = [...next.lives].filter(([id, lives]) => prev.alive.has(id) && next.alive.has(id) && lives > (prev.lives.get(id) ?? lives)).map(([id]) => id);
  if (ups.length > 0) out.push({ kind: "heart-up", pids: ups });
  if (explosion) out.push(...explosions(next, tables));

  if (refused !== null && next.phase === "playing") out.push({ kind: "refused", pid: refused });
  if (next.phase === "playing") out.push(...sparks);

  if (allAnswered) out.push({ kind: "all-answered" });

  out.push(...won(next));
  return out;
}

/**
 * Explosion: a player lost a life while the game was playing. Word: Classic's last word changed, or
 * someone answered in Everyone mode, at any table. An explosion wins if both happened since the last broadcast.
 */
function lastEventBetween(prev: Seen | null, next: Seen): LastEvent {
  if (!prev || prev.phase !== "playing" || next.phase === "lobby") return null;
  if (livesLost(prev, next).explosion) return "explosion";
  for (const [id, t] of next.tables) {
    const was = before(prev, id);
    if (t.lastWord !== null && t.lastWord !== was.lastWord) return "word";
    for (const pid of t.answered) if (!was.answered.has(pid)) return "word";
  }
  return null;
}

/**
 * A laptop's own share of the moments while Groups' circles play: an explosion only from its own
 * table (the circle it plays in, or watches), never another circle's bomb. With one table shown
 * every laptop gets everything, as before.
 */
function forTable(prev: Seen | null, next: Seen, table: number, lastEvent: LastEvent, moments: Moment[]): { lastEvent: LastEvent; moments: Moment[] } {
  if (next.shown.length <= 1 || !moments.some((m) => m.kind === "explosion")) return { lastEvent, moments };
  const mine = moments.some((m) => m.kind === "explosion" && m.table === table);
  const kept: Moment[] = moments.flatMap((m): Moment[] => (m.kind !== "explosion" ? [m] : m.table === table ? [{ kind: "explosion" }] : []));
  if (mine || lastEvent !== "explosion") return { lastEvent, moments: kept };
  // Another circle's bomb: the laptop still hears of a word at its own table.
  let own: LastEvent = null;
  if (prev) {
    const t = next.tables.get(table);
    const was = before(prev, table);
    if (t && ((t.lastWord !== null && t.lastWord !== was.lastWord) || [...t.answered].some((pid) => !was.answered.has(pid)))) own = "word";
  }
  return { lastEvent: own, moments: kept };
}

export class Hub {
  private readonly deps: EngineDeps;
  private readonly words: { checker: WordChecker; bank: PromptBank; blockedNames: string[]; rarity: Rarity };
  private readonly passcode: string | undefined;
  /** The shared host link's secret; undefined (link off) when missing or too short. */
  private readonly linkSecret: string | undefined;
  private readonly log: (event: string, n?: number) => void;
  private readonly rooms = new Map<string, HubRoom>();
  private readonly limiter = new AttemptLimiter();
  private readonly promptCounts: PromptCounts;
  /** Where counted games go; without it nothing is counted. */
  private readonly counting: CountKeeper | undefined;
  private readonly blockedNames: Set<string>;
  private readonly bells: TurnBells;
  private nextClient = 1;

  constructor(opts: {
    deps: EngineDeps;
    words: { checker: WordChecker; bank: PromptBank; blockedNames: string[]; rarity: Rarity };
    passcode: string | undefined;
    linkSecret?: string;
    log?: (event: string, n?: number) => void;
    counting?: CountKeeper;
    /** The waits for the game start's and Sudden death's bells; the real ones unless a test turns them off. */
    bells?: TurnBells;
  }) {
    this.deps = opts.deps;
    this.words = opts.words;
    this.passcode = opts.passcode === "" ? undefined : opts.passcode;
    this.linkSecret = linkSecretUsable(opts.linkSecret) ? opts.linkSecret : undefined;
    this.log = opts.log ?? (() => {});
    this.promptCounts = countPrompts(opts.words.bank);
    this.counting = opts.counting;
    this.bells = opts.bells ?? TURN_BELLS;
    this.blockedNames = new Set(opts.words.blockedNames.map((w) => w.toLowerCase()));
  }

  /** Whether the shared host link is switched on. */
  hostLinkOn(): boolean {
    return this.linkSecret !== undefined;
  }

  roomCount(): number {
    return this.rooms.size;
  }

  connect(conn: Conn): ConnHandle {
    const c: Client = {
      id: String(this.nextClient++),
      conn,
      room: null,
      role: null,
      pid: null,
      windowStart: this.deps.now(),
      count: 0,
      typingCount: 0,
    };
    return {
      message: (text) => {
        try {
          this.onMessage(c, text);
        } catch {
          // A bug in one message must never take the server down.
          this.log("message-error");
        }
      },
      closed: () => {
        try {
          this.limiter.forget(c.id);
          this.unbind(c);
        } catch {
          this.log("close-error");
        }
      },
    };
  }

  // ---- messages ----

  private onMessage(c: Client, text: string): void {
    const now = this.deps.now();
    if (now - c.windowStart >= RATE_WINDOW_MS) {
      c.windowStart = now;
      c.count = 0;
      c.typingCount = 0;
    }
    if (++c.count > MAX_MSGS_PER_WINDOW) return;
    const msg = validate(text);
    if (!msg) {
      this.log("bad-message");
      this.send(c, { t: "error", reason: "bad-message" });
      return;
    }
    if (msg.t === "typing" && ++c.typingCount > MAX_TYPING_PER_WINDOW) return;
    // The stats page and the host link are not part of any room, so asking for them keeps no room open.
    if (c.room && msg.t !== "stats" && msg.t !== "statsReset" && msg.t !== "link") this.touch(c.room);

    switch (msg.t) {
      case "create": return this.create(c, msg);
      case "host": return this.host(c, msg);
      case "control": return this.control(c, msg);
      case "join": return this.join(c, msg);
      case "submit": return this.submit(c, msg.word);
      case "typing": return this.typing(c, msg.text);
      case "avatar": return this.avatar(c, msg.avatar);
      case "cmd": return this.command(c, msg);
      case "leave": return this.unbind(c);
      case "stats": return this.stats(c, msg);
      case "statsReset": return this.statsReset(c, msg);
      case "link": return this.link(c, msg.secret);
    }
  }

  private create(c: Client, msg: Extract<ClientMsg, { t: "create" }>): void {
    if (c.room) return this.send(c, { t: "error", reason: "already-joined" });
    const extra = this.credentials(c, msg);
    if (!extra) return;

    // One demo room per demo id: an earlier one is closed first.
    const demoId = msg.demo === true && msg.demoId ? msg.demoId : null;
    if (demoId !== null) {
      for (const old of [...this.rooms.values()]) if (old.demo === demoId) this.closeRoom(old);
    }
    if (this.rooms.size >= MAX_ROOMS) return this.send(c, { t: "error", reason: "server-full" });

    const code = makeRoomCode(this.deps.random, new Set(this.rooms.keys()));
    const hr: HubRoom = {
      room: undefined as unknown as Room, hostToken: randomUUID(), clients: new Set(), idle: null, broadcastQueued: false,
      seen: null, refused: null, sparks: [], turns: new Map(), typingAt: new Set(), practice: msg.practice === true || demoId !== null, demo: demoId, words: new RoomWords(), tally: null,
    };
    hr.room = createRoom({
      code,
      deps: this.deps,
      checker: this.words.checker,
      bank: this.words.bank,
      blockedNames: this.words.blockedNames,
      rarity: this.words.rarity,
      onChange: (scope) => (scope ? this.queueTyping(hr, scope.typingAt) : this.queueBroadcast(hr)),
      onCount: (e) => this.count(hr, e),
      bells: this.bells,
    });
    // The choices travel with Create: the host's first view already has them.
    if (msg.settings && demoId === null) hr.room.updateSettings({ ...msg.settings });
    this.rooms.set(code, hr);
    this.log("room-created", this.rooms.size);
    this.touch(hr);
    this.bind(c, hr, "host", null, { hostToken: hr.hostToken, ...extra });
  }

  private host(c: Client, msg: Extract<ClientMsg, { t: "host" }>): void {
    if (c.room) return this.send(c, { t: "error", reason: "already-joined" });
    if ("passcode" in msg || "hostKey" in msg) {
      // A projector tab that crashed or was closed: reattach with the passcode or host key, through the same limiter as create.
      const extra = this.credentials(c, msg);
      if (!extra) return;
      const hr = this.rooms.get(msg.code);
      if (!hr) return this.send(c, { t: "error", reason: "no-room" });
      this.touch(hr);
      this.bind(c, hr, "host", null, { hostToken: hr.hostToken, ...extra });
      return;
    }
    const hr = this.rooms.get(msg.code);
    if (!hr) return this.send(c, { t: "error", reason: "no-room" });
    if (!("hostToken" in msg) || !passcodeMatches(msg.hostToken, hr.hostToken)) return this.send(c, { t: "error", reason: "not-host" });
    // A tab coming back with its host token is a reconnect, not activity: it doesn't keep the room open.
    this.bind(c, hr, "host", null, {});
  }

  private control(c: Client, msg: Extract<ClientMsg, { t: "control" }>): void {
    if (c.room) return this.send(c, { t: "error", reason: "already-joined" });
    if ("passcode" in msg || "hostKey" in msg) {
      const extra = this.credentials(c, msg);
      if (!extra) return;
      const hr = this.rooms.get(msg.code);
      if (!hr) return this.send(c, { t: "error", reason: "no-room" });
      this.touch(hr);
      this.bind(c, hr, "control", null, { hostToken: hr.hostToken, ...extra });
      return;
    }
    const hr = this.rooms.get(msg.code);
    if (!hr) return this.send(c, { t: "error", reason: "no-room" });
    if (!passcodeMatches(msg.hostToken, hr.hostToken)) return this.send(c, { t: "error", reason: "not-host" });
    // A reconnect, not activity (see host()).
    this.bind(c, hr, "control", null, {});
  }

  private join(c: Client, msg: Extract<ClientMsg, { t: "join" }>): void {
    if (c.room) return this.send(c, { t: "error", reason: "already-joined" });
    const hr = this.rooms.get(msg.code);
    if (!hr) return this.send(c, { t: "error", reason: "no-room" });
    // Only a new student joining is activity. A laptop the room knows is reconnecting, and a refused
    // join (locked, full, removed, a name not allowed) is nothing: neither keeps the room open.
    const known = hr.room.players().some((p) => p.token === msg.token);
    const r = hr.room.join(msg.token, msg.nickname);
    if (!r.ok) return this.send(c, { t: "error", reason: r.reason });
    if (!known) this.touch(hr);
    this.bind(c, hr, "player", r.playerId, { pid: r.playerId });
  }

  private submit(c: Client, word: string): void {
    if (!c.room || c.role !== "player" || !c.pid) return this.send(c, { t: "result", ok: false, reason: "not-player" });
    const hr = c.room;
    const r = hr.room.submit(c.pid, word);
    this.send(c, r.ok ? { t: "result", ok: true, kind: r.kind } : { t: "result", ok: false, reason: r.reason });
    // A silent or ghost answer shows as a spark on that student's seat: who, never the word.
    if (r.ok && (r.kind === "silent" || r.kind === "ghost") && hr.room.phase === "playing") {
      hr.sparks.push({ kind: r.kind, pid: c.pid });
      this.queueBroadcast(hr);
    }
    // The class sees that the player on turn was refused, never what they typed. Silent and ghost words stay private.
    if (!r.ok && REFUSED_SHOWN.includes(r.reason) && hr.room.phase === "playing") {
      // The current player of the submitter's own table (Groups: their circle).
      const mode = hr.room.modeView(hr.room.tableOf(c.pid) ?? undefined);
      if (mode?.current === c.pid && Array.isArray(mode.seats)) {
        hr.refused = c.pid;
        this.queueBroadcast(hr);
      }
    }
  }

  private typing(c: Client, text: string): void {
    if (!c.room || c.role !== "player" || !c.pid) return;
    c.room.room.typing(c.pid, text);
  }

  private avatar(c: Client, avatar: number): void {
    if (!c.room || c.role !== "player" || !c.pid) return this.send(c, { t: "result", ok: false, reason: "not-player" });
    const r = c.room.room.setAvatar(c.pid, avatar);
    this.send(c, r.ok ? { t: "result", ok: true, kind: "avatar" } : { t: "result", ok: false, reason: r.reason });
  }

  private command(c: Client, msg: Extract<ClientMsg, { t: "cmd" }>): void {
    const hr = c.room;
    if (!hr || (c.role !== "host" && c.role !== "control")) {
      return this.send(c, { t: "result", ok: false, reason: "not-host" });
    }
    const room = hr.room;
    let res: { ok: boolean; reason?: string; need?: number } = { ok: true };
    switch (msg.cmd) {
      case "start": res = room.start(); break;
      case "pause": room.pause(); break;
      case "resume": room.resume(); break;
      case "skip": room.skipPrompt(); break;
      case "end": room.endGame(); break;
      case "playAgain": room.playAgain(); break;
      case "showWords": room.showWords(); break;
      case "lock": room.setLocked(true); break;
      case "unlock": room.setLocked(false); break;
      case "closeDemo":
        if (hr.demo === null) res = { ok: false, reason: "not-demo" };
        else { this.send(c, { t: "result", ok: true }); this.closeRoom(hr); return; }
        break;
      case "suddenDeath": res = room.startSuddenDeath(); break;
      case "startFinal": res = room.startFinal(); break;
      case "settings": res = room.updateSettings(msg.settings); break;
      case "rename": res = room.rename(msg.pid, msg.nickname); break;
      case "kick": res = this.kick(hr, msg.pid); break;
    }
    // A start refused for too few players says how many the mode needs.
    this.send(c, res.ok ? { t: "result", ok: true } : { t: "result", ok: false, reason: res.reason, ...(res.need !== undefined ? { need: res.need } : {}) });
  }

  private kick(hr: HubRoom, pid: PlayerId): { ok: boolean; reason?: string } {
    if (!hr.room.players().some((p) => p.id === pid)) return { ok: false, reason: "not-found" };
    hr.room.kick(pid);
    for (const k of [...hr.clients]) {
      if (k.role !== "player" || k.pid !== pid) continue;
      this.detach(k);
      try {
        this.send(k, { t: "kicked" });
      } catch {
        this.log("close-error");
      }
      this.safeClose(k, CLOSE_KICKED, "Removed");
    }
    return { ok: true };
  }

  // ---- counting ----

  /**
   * One counting event from a room. A game is tallied from its start; when it ends, an eligible game's
   * counts go to the keeper and are saved. A word on either block list is never counted. Nothing here
   * may break a game, and the log never names a word.
   * A game's start also counts one game in this week (the games per week), in every mode, outside
   * practice and demo rooms and with 4 or more players, saved at once: a game whose room closes before
   * it ends is still in its week, though its turns are dropped.
   */
  /** One game in this week, saved at once. On its own, so a failing save never stops the game's tally. */
  private countWeek(keeper: CountKeeper): void {
    try {
      keeper.addGame(gameStartCounts(this.deps.now()));
      keeper.save().catch(() => this.log("counts-error"));
    } catch {
      this.log("counts-error");
    }
  }

  private count(hr: HubRoom, e: CountEvent): void {
    const keeper = this.counting;
    if (!keeper) return;
    try {
      // A room that has closed (or is closing) counts nothing more: its unfinished game is dropped.
      if (this.rooms.get(hr.room.code) !== hr) {
        hr.tally = null;
        return;
      }
      if (e.kind === "game-start") {
        hr.tally = new GameTally(hr.practice);
        if (!hr.practice && e.players >= MIN_COUNTED_PLAYERS) this.countWeek(keeper);
      }
      const tally = hr.tally;
      if (!tally) return;
      if (e.kind === "refused") {
        const w = e.word.toLowerCase();
        if (this.blockedNames.has(w) || this.words.checker.isBlocked(w)) return;
      }
      tally.take(e);
      if (e.kind !== "game-end") return;
      hr.tally = null;
      if (!tally.eligible()) return;
      keeper.addGame(tally.toCounts(hr.words));
      keeper.save().catch(() => this.log("counts-error"));
    } catch {
      this.log("counts-error");
    }
  }

  // ---- the stats page ----

  /** The stats page: the passcode or a host key, through the host screen's wrong-attempt limits. Binds to no room. */
  private stats(c: Client, msg: Extract<ClientMsg, { t: "stats" }>): void {
    // A teacher key never opens the stats page, and asking with one is no wrong attempt.
    if ("hostKey" in msg && this.linkSecret !== undefined && teacherKeyValid(msg.hostKey, this.linkSecret, this.deps.now())) {
      return this.send(c, { t: "error", reason: "passcode-needed" });
    }
    const ok = "hostKey" in msg ? this.keyOk(c, msg.hostKey) : this.passcodeOk(c, msg.passcode);
    if (!ok) return;
    const keeper = this.counting;
    if (!keeper) return this.send(c, { t: "error", reason: "no-counting" });
    this.answerStats(c, keeper, keeper.current());
  }

  /** Resetting needs the typed passcode (the protocol refuses a host key). Answers with the fresh view. */
  private statsReset(c: Client, msg: Extract<ClientMsg, { t: "statsReset" }>): void {
    if (!this.passcodeOk(c, msg.passcode)) return;
    const keeper = this.counting;
    if (!keeper) return this.send(c, { t: "error", reason: "no-counting" });
    this.answerStats(c, keeper, keeper.reset().then(() => {
      this.log("counts-reset");
      return keeper.current();
    }));
  }

  /** Sends the view once the counts are read; any failure is logged and answered, never thrown. */
  private answerStats(c: Client, keeper: CountKeeper, counts: Promise<Counts>): void {
    counts
      .then((cs) => this.sendLater(c, { t: "stats", view: this.statsViewOf(cs, keeper) }))
      .catch(() => {
        this.log("stats-error");
        this.sendLater(c, { t: "error", reason: "stats-unavailable" });
      });
  }

  private statsViewOf(cs: Counts, keeper: CountKeeper): StatsView {
    const { checker, bank } = this.words;
    return statsView(cs, keeper.target, {
      isWord: (w) => checker.isWord(w),
      isKnown: (w) => checker.isKnown(w),
      isBlocked: (w) => checker.isBlocked(w) || this.blockedNames.has(w),
      levelOf: (key) => bank.levelOfKey(key),
    }, this.deps.now());
  }

  /** A send from a promise: the connection may have closed meanwhile, so a failure is only logged. */
  private sendLater(c: Client, msg: ServerMsg): void {
    try {
      this.send(c, msg);
    } catch {
      this.log("send-error");
    }
  }

  // ---- helpers ----

  /** Checks the passcode, sending the error itself. Only wrong attempts count towards the limits. */
  private passcodeOk(c: Client, given: string): boolean {
    if (this.passcode === undefined) {
      this.send(c, { t: "error", reason: "no-passcode-set" });
      return false;
    }
    if (this.limiter.blocked(c.id, this.deps.now())) {
      this.send(c, { t: "error", reason: "too-many-attempts" });
      return false;
    }
    if (!passcodeMatches(given, this.passcode)) {
      this.limiter.fail(c.id, this.deps.now());
      this.log("wrong-passcode");
      this.send(c, { t: "error", reason: "wrong-passcode" });
      return false;
    }
    return true;
  }

  /**
   * Checks a host key, sending the error itself. A valid key always passes, even while wrong passcodes
   * are blocking: it can't be guessed, so the limits add nothing for it. A wrong key counts towards the
   * same limits as a wrong passcode, and is refused while they block.
   */
  private keyOk(c: Client, key: string): boolean {
    const now = this.deps.now();
    if (this.linkSecret !== undefined && teacherKeyValid(key, this.linkSecret, now)) return true;
    if (this.passcode === undefined && this.linkSecret === undefined) {
      this.send(c, { t: "error", reason: "no-passcode-set" });
      return false;
    }
    if (this.passcode !== undefined && hostKeyValid(key, this.passcode, now)) return true;
    if (this.limiter.blocked(c.id, this.deps.now())) {
      this.send(c, { t: "error", reason: "too-many-attempts" });
      return false;
    }
    this.limiter.fail(c.id, this.deps.now());
    this.log("wrong-host-key");
    this.send(c, { t: "error", reason: "bad-host-key" });
    return false;
  }

  /** The shared host link: the right secret is swapped for a teacher key. A wrong one counts towards the limits; a right one passes while they block. */
  private link(c: Client, given: string): void {
    const secret = this.linkSecret;
    if (secret === undefined) return this.send(c, { t: "error", reason: "no-host-link" });
    if (!passcodeMatches(given, secret)) {
      if (this.limiter.blocked(c.id, this.deps.now())) return this.send(c, { t: "error", reason: "too-many-attempts" });
      this.limiter.fail(c.id, this.deps.now());
      this.log("wrong-link");
      return this.send(c, { t: "error", reason: "wrong-link" });
    }
    this.log("linked");
    this.send(c, { t: "linked", hostKey: makeTeacherKey(secret, this.deps.now(), randomBytes(16)) });
  }

  /** Checks the passcode or host key in a message. Returns the extra welcome fields (a new host key when asked to remember), or null after sending the error. */
  private credentials(c: Client, msg: { passcode: string; remember?: true } | { hostKey: string }): { hostKey?: string } | null {
    if ("hostKey" in msg) return this.keyOk(c, msg.hostKey) ? {} : null;
    if (!this.passcodeOk(c, msg.passcode) || this.passcode === undefined) return null;
    return msg.remember === true ? { hostKey: makeHostKey(this.passcode, this.deps.now(), randomBytes(16)) } : {};
  }

  private bind(c: Client, hr: HubRoom, role: Role, pid: PlayerId | null, extra: { pid?: string; hostToken?: string; hostKey?: string }): void {
    c.room = hr;
    c.role = role;
    c.pid = pid;
    hr.clients.add(c);
    this.send(c, { t: "welcome", role, code: hr.room.code, ...extra });
    // The new connection's first view comes with the next broadcast, so a tick never sends it twice.
    this.queueBroadcast(hr);
  }

  /** Removes a connection from its room without telling the engine. */
  private detach(c: Client): void {
    c.room?.clients.delete(c);
    c.room = null;
    c.role = null;
    c.pid = null;
  }

  /** A connection closed or left: the player is disconnected once their last connection goes. */
  private unbind(c: Client): void {
    const hr = c.room;
    const pid = c.role === "player" ? c.pid : null;
    this.detach(c);
    if (!hr || !pid) return;
    const stillHere = [...hr.clients].some((k) => k.role === "player" && k.pid === pid);
    if (!stillHere) hr.room.disconnect(pid);
  }

  private queueBroadcast(hr: HubRoom): void {
    if (hr.broadcastQueued) return;
    hr.broadcastQueued = true;
    queueMicrotask(() => {
      hr.broadcastQueued = false;
      if (this.rooms.get(hr.room.code) !== hr) return;
      this.broadcast(hr);
    });
  }

  /**
   * A keystroke's update: only the laptops showing that table get a fresh view, without moments. A full
   * broadcast queued before it runs wins (it sends every screen anyway). Never touches seen, refused or sparks.
   */
  private queueTyping(hr: HubRoom, table: number): void {
    if (hr.broadcastQueued) return;
    const first = hr.typingAt.size === 0;
    hr.typingAt.add(table);
    if (!first) return;
    queueMicrotask(() => {
      const scope = new Set(hr.typingAt);
      hr.typingAt.clear();
      if (hr.broadcastQueued || this.rooms.get(hr.room.code) !== hr) return;
      this.typingBroadcast(hr, scope);
    });
  }

  /** Runs from a microtask, so nothing may throw out of it. */
  private typingBroadcast(hr: HubRoom, scope: Set<number>): void {
    const room = hr.room;
    for (const c of hr.clients) {
      if (c.role !== "player" || !c.pid) continue;
      const pid = c.pid;
      let text: string | null = null;
      try {
        const t = room.tableOf(pid);
        if (t === null || !scope.has(t)) continue;
        const v = playerView(room, pid);
        if (!v) continue;
        const age = this.ageOf(hr, t);
        const view = age !== undefined && !("bombRemainingMs" in v) ? { ...v, lastEvent: null, moments: [], turnElapsedMs: age } : { ...v, lastEvent: null, moments: [] };
        text = JSON.stringify({ t: "view", view } satisfies ServerMsg);
      } catch {
        this.log("broadcast-error");
        continue;
      }
      try {
        c.conn.send(text);
      } catch {
        this.log("broadcast-error");
      }
    }
  }

  /** Runs from a microtask, so nothing may throw out of it: each role's view and each send is guarded. */
  private broadcast(hr: HubRoom): void {
    const room = hr.room;
    const shared = new Map<Role, string | null>();
    let lastEvent: LastEvent = null;
    let moments: Moment[] = [];
    let ages = new Map<number, number>();
    let prevSeen: Seen | null = hr.seen;
    let nextSeen: Seen | null = null;
    try {
      const seen = seenOf(room);
      prevSeen = hr.seen;
      nextSeen = seen;
      lastEvent = lastEventBetween(hr.seen, seen);
      moments = momentsBetween(hr.seen, seen, hr.refused, hr.sparks);
      hr.seen = seen;
      ages = this.turnAges(hr, seen);
    } catch {
      this.log("broadcast-error");
    }
    hr.refused = null;
    hr.sparks = [];
    // Only a hidden fuse gets the turn's age: a visible countdown already shows the time.
    const aged = <V extends object>(v: V, age: number | undefined): V & { turnElapsedMs?: number } =>
      age !== undefined && !("bombRemainingMs" in v) ? { ...v, turnElapsedMs: age } : v;
    const withMoments = <V extends object>(v: V, age: number | undefined): V & { lastEvent: LastEvent; moments: Moment[]; turnElapsedMs?: number } =>
      age !== undefined && !("bombRemainingMs" in v) ? { ...v, lastEvent, moments, turnElapsedMs: age } : { ...v, lastEvent, moments };
    // The projector: with Groups' circles each circle carries its own age, else the main table's on the view.
    const projector = () => {
      const v = hr.demo !== null ? { ...hostView(room), demo: true } : hostView(room);
      if (!Array.isArray(v.tables)) return withMoments(v, ages.get(room.mainTable()));
      return withMoments({ ...v, tables: v.tables.map((t) => aged(t, ages.get(t.id))) }, undefined);
    };
    const viewText = (make: () => unknown): string | null => {
      try {
        const view = make();
        return view ? JSON.stringify({ t: "view", view } satisfies ServerMsg) : null;
      } catch {
        this.log("broadcast-error");
        return null;
      }
    };
    for (const c of hr.clients) {
      let text: string | null = null;
      if (c.role === "host" || c.role === "control") {
        const role = c.role;
        if (!shared.has(role)) shared.set(role, viewText(() => (role === "host" ? projector() : { ...controlView(room), promptCounts: this.promptCounts, practice: hr.practice, ...(hr.demo !== null ? { demo: true } : {}) })));
        text = shared.get(role)!;
      } else if (c.role === "player" && c.pid) {
        const pid = c.pid;
        text = viewText(() => {
          const v = playerView(room, pid);
          if (!v) return null;
          const table = room.tableOf(pid) ?? room.mainTable();
          const own = nextSeen ? forTable(prevSeen, nextSeen, table, lastEvent, moments) : { lastEvent, moments };
          const age = ages.get(table);
          return age !== undefined && !("bombRemainingMs" in v) ? { ...v, ...own, turnElapsedMs: age } : { ...v, ...own };
        });
      }
      if (text === null) continue;
      try {
        c.conn.send(text);
      } catch {
        this.log("broadcast-error");
      }
    }
  }

  /**
   * How long each shown table's current Classic turn has lasted, paused time left out. A turn is one
   * player with one prompt at one table; it starts when a broadcast first sees it. It is measured from
   * the turn, never from the fuse, so a fuse topped up to the minimum turn time changes nothing here and
   * tells the class nothing.
   */
  private turnAges(hr: HubRoom, seen: Seen): Map<number, number> {
    const ages = new Map<number, number>();
    const running = seen.phase === "playing" || seen.phase === "paused";
    const now = this.deps.now();
    for (const id of running ? seen.shown : []) {
      const ts = seen.tables.get(id);
      if (!ts || ts.current === null || ts.held || seen.closed.has(id)) continue;
      const key = `${ts.current}|${ts.promptKey}`;
      let t = hr.turns.get(id);
      if (!t || t.key !== key) {
        t = { key, startedAt: now, pausedAt: null, pausedMs: 0 };
        hr.turns.set(id, t);
      }
      if (seen.phase === "paused" && t.pausedAt === null) t.pausedAt = now;
      if (seen.phase === "playing" && t.pausedAt !== null) {
        t.pausedMs += now - t.pausedAt;
        t.pausedAt = null;
      }
      ages.set(id, Math.max(0, (t.pausedAt ?? now) - t.startedAt - t.pausedMs));
    }
    for (const id of [...hr.turns.keys()]) if (!ages.has(id)) hr.turns.delete(id);
    return ages;
  }

  /** A table's turn age as the last broadcast left it, without starting or changing anything (a keystroke's update). */
  private ageOf(hr: HubRoom, table: number): number | undefined {
    const t = hr.turns.get(table);
    if (!t) return undefined;
    return Math.max(0, (t.pausedAt ?? this.deps.now()) - t.startedAt - t.pausedMs);
  }

  /** Restarts the room's idle timer. */
  private touch(hr: HubRoom): void {
    if (hr.idle !== null) this.deps.clearTimeout(hr.idle);
    hr.idle = this.deps.setTimeout(() => {
      try {
        this.closeRoom(hr);
      } catch {
        this.log("close-error");
      }
    }, hr.demo !== null ? DEMO_IDLE_MS : IDLE_MS);
  }

  private closeRoom(hr: HubRoom): void {
    if (this.rooms.get(hr.room.code) !== hr) return;
    this.rooms.delete(hr.room.code);
    hr.idle = null;
    hr.tally = null; // a game still running when the room closes is not counted
    for (const c of [...hr.clients]) {
      this.detach(c);
      this.safeClose(c, CLOSE_ROOM_CLOSED, "Room closed");
    }
    hr.room.endGame(); // stops the bomb timer of a running game
    hr.room.close(); // and the results step timer
    this.log("room-closed", this.rooms.size);
  }

  private safeClose(c: Client, code: number, reason: string): void {
    try {
      c.conn.close(code, reason);
    } catch {
      this.log("close-error");
    }
  }

  private send(c: Client, msg: ServerMsg): void {
    c.conn.send(JSON.stringify(msg));
  }
}
