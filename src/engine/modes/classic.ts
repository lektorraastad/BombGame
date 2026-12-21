import type { GameMode, ModeContext } from "./mode.ts";
import type { PlayerId } from "../room.ts";
import type { SettingDecl } from "../types.ts";
import { SUDDEN_EXPLOSION_FREEZE_MS, SUDDEN_FUSE_MAX_MS, SUDDEN_FUSE_MIN_MS, SUDDEN_START_FREEZE_MS, SUDDEN_TOPUP_MS } from "../sudden-death.ts";

/** `queue` (the rest of this lap) and `done` (had the bomb this lap) are used by the random order only, and never shown in `view()`. */
type Order = "circle" | "random";

type TurnState = {
  seats: PlayerId[];
  current: PlayerId;
  lastWord: { pid: PlayerId; word: string } | null;
  queue: PlayerId[];
  done: PlayerId[];
  /** The last student skipped for being offline, and how many skips this game. */
  skipped: { pid: PlayerId; n: number } | null;
};

const num = (ctx: ModeContext, key: string): number => Number(ctx.settings[key]);
const visible = (ctx: ModeContext): boolean => ctx.settings.timerStyle === "visible";
const st = (ctx: ModeContext): TurnState => ctx.state as unknown as TurnState;

/**
 * A fresh fuse for a new turn: random and hidden, or the fixed visible turn time. In sudden death it
 * is always hidden and short, plus `extraMs` (a freeze for the announcement or the explosion).
 */
function armFresh(ctx: ModeContext, extraMs = 0): void {
  if (ctx.suddenDeath()) {
    ctx.armBomb(SUDDEN_FUSE_MIN_MS + ctx.random() * (SUDDEN_FUSE_MAX_MS - SUDDEN_FUSE_MIN_MS) + extraMs, false);
    return;
  }
  if (visible(ctx)) {
    ctx.armBomb(num(ctx, "turnTime") * 1000, true);
    return;
  }
  const lo = Math.min(num(ctx, "fuseMin"), num(ctx, "fuseMax"));
  const hi = Math.max(num(ctx, "fuseMin"), num(ctx, "fuseMax"));
  ctx.armBomb((lo + ctx.random() * (hi - lo)) * 1000, false);
}

/** The next seat after `from` whose player is still alive in the room (the circle order). */
function nextAlive(ctx: ModeContext, from: PlayerId): PlayerId | undefined {
  const { seats } = st(ctx);
  const start = seats.indexOf(from);
  for (let step = 1; step <= seats.length; step++) {
    const pid = seats[(start + step + seats.length) % seats.length];
    if (isAlive(ctx, pid)) return pid;
  }
  return undefined;
}

function isAlive(ctx: ModeContext, pid: PlayerId): boolean {
  const pl = ctx.player(pid);
  return !!pl && pl.role === "player" && pl.alive;
}

/** Fisher-Yates, using the room's random. */
function shuffle(ctx: ModeContext, list: PlayerId[]): PlayerId[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(ctx.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Starts a lap: everyone alive in a fresh order, and nobody gets the bomb twice in a row across laps. */
function newLap(ctx: ModeContext, last: PlayerId): void {
  const s = st(ctx);
  s.done = [];
  s.queue = shuffle(ctx, ctx.alive().map((p) => p.id));
  if (s.queue.length > 1 && s.queue[0] === last) {
    const j = 1 + Math.floor(ctx.random() * (s.queue.length - 1));
    [s.queue[0], s.queue[j]] = [s.queue[j], s.queue[0]];
  }
}

/** Never lets the current student be first in the queue (a kick can move them there). */
function keepOffFront(ctx: ModeContext, current: PlayerId): void {
  const q = st(ctx).queue;
  if (q.length > 1 && q[0] === current) {
    const j = 1 + Math.floor(ctx.random() * (q.length - 1));
    [q[0], q[j]] = [q[j], q[0]];
  }
}

/** Random order: the student who gets the bomb after this one. No side effects. */
function upcoming(ctx: ModeContext): PlayerId | undefined {
  return st(ctx).queue.find((pid) => isAlive(ctx, pid));
}

/** Moves the bomb to the next student by the mode's order rule. Does not deal a prompt or arm the fuse. */
function advance(ctx: ModeContext, from: PlayerId, order: Order): PlayerId | undefined {
  const s = st(ctx);
  if (order === "circle") {
    const next = nextAlive(ctx, from);
    if (next) s.current = next;
    return next;
  }
  s.queue = s.queue.filter((pid) => isAlive(ctx, pid));
  // Someone back from ghost joins the running lap at a random place.
  for (const p of ctx.alive()) {
    if (p.id === from || s.queue.includes(p.id) || s.done.includes(p.id)) continue;
    // Never ahead of the announced next student.
    const at = s.queue.length === 0 ? 0 : 1 + Math.floor(ctx.random() * s.queue.length);
    s.queue.splice(at, 0, p.id);
  }
  if (s.queue.length === 0) newLap(ctx, from);
  keepOffFront(ctx, from);
  const next = s.queue.shift();
  if (next === undefined) return undefined;
  s.current = next;
  s.done.push(next);
  if (s.queue.length === 0) newLap(ctx, next);
  return next;
}

/** Ends the game if at most one player is left. Returns true when it did. */
function endIfDone(ctx: ModeContext): boolean {
  const left = ctx.alive();
  if (left.length > 1) return false;
  ctx.endGame(left.map((x) => x.id));
  return true;
}

/** The only place the bomb moves after a lost life or a leaver: next student, new prompt, fresh fuse. */
function passTo(ctx: ModeContext, from: PlayerId, order: Order, extraMs = 0): void {
  if (advance(ctx, from, order) === undefined) return;
  ctx.newPrompt();
  armFresh(ctx, extraMs);
}

export const TURN_SETTINGS: SettingDecl[] = [
  { key: "timerStyle", label: "Timer", help: "Hidden random fuse, or a visible countdown for each turn.", kind: "choice",
    default: "hidden", options: [{ value: "hidden", label: "Hidden fuse" }, { value: "visible", label: "Visible countdown" }] },
  { key: "fuseMin", label: "Shortest fuse", help: "Hidden fuse: the shortest it can be.", kind: "number", default: 10, min: 3, max: 60, step: 1, unit: "s" },
  { key: "fuseMax", label: "Longest fuse", help: "Hidden fuse: the longest it can be.", kind: "number", default: 30, min: 5, max: 90, step: 1, unit: "s" },
  { key: "minTurn", label: "Minimum turn time", help: "Hidden fuse: a valid word tops the fuse up to at least this.", kind: "number", default: 8, min: 2, max: 15, step: 1, unit: "s" },
  { key: "turnTime", label: "Turn time", help: "Visible countdown: seconds for each turn.", kind: "number", default: 12, min: 5, max: 60, step: 1, unit: "s" },
  { key: "silentAnswers", label: "Silent answers", help: "Waiting players can answer privately for points.", kind: "boolean", default: true },
];

export const HEADS_UP: SettingDecl = {
  key: "headsUp", label: "You're next!", kind: "boolean", default: false,
  help: "Random: the next student's own laptop shows \"You're next!\" one turn early. Never on the projector.",
};

/** One bomb passed from student to student. The order is the circle (Classic) or a shuffled lap (Random). */
export function makeTurnMode(o: { id: string; name: string; description: string; order: Order; extraSettings?: SettingDecl[] }): GameMode {
  const { order } = o;
  return {
    id: o.id,
    name: o.name,
    description: o.description,
    usedScope: "room",
    counts: true,
    settings: [...TURN_SETTINGS, ...(o.extraSettings ?? [])],
    start(ctx) {
      const seats = ctx.alive().map((p) => p.id);
      const s = st(ctx);
      s.seats = seats;
      s.lastWord = null;
      s.skipped = null;
      s.current = seats[Math.floor(ctx.random() * seats.length)];
      s.queue = [];
      s.done = [];
      if (order === "random") {
        s.done = [s.current];
        s.queue = shuffle(ctx, seats.filter((id) => id !== s.current));
      }
      ctx.newPrompt();
      armFresh(ctx);
    },
    onWord(ctx, pid, word) {
      ctx.acceptWord(pid, word);
      st(ctx).lastWord = { pid, word };
      if (advance(ctx, pid, order) === undefined) return;
      ctx.newPrompt();
      if (ctx.suddenDeath()) {
        // Sudden death: the fuse goes up to SUDDEN_TOPUP_MS if less is left, never down, and is never visible.
        if (ctx.bombRemaining() < SUDDEN_TOPUP_MS) ctx.armBomb(SUDDEN_TOPUP_MS, false);
      } else if (visible(ctx)) ctx.armBomb(num(ctx, "turnTime") * 1000, true);
      else {
        const minTurn = num(ctx, "minTurn") * 1000;
        if (ctx.bombRemaining() < minTurn) ctx.armBomb(minTurn, false);
      }
    },
    onExplode(ctx) {
      const from = st(ctx).current;
      const prompt = ctx.prompt();
      if (prompt) ctx.explodedPrompt(prompt);
      ctx.loseLife(from);
      if (endIfDone(ctx)) return;
      passTo(ctx, from, order, ctx.suddenDeath() ? SUDDEN_EXPLOSION_FREEZE_MS : 0);
    },
    onPlayerGone(ctx, pid) {
      if (endIfDone(ctx)) return;
      if (order === "random" && pid !== st(ctx).current && upcoming(ctx) === undefined) newLap(ctx, st(ctx).current);
      if (order === "random" && pid !== st(ctx).current) {
        st(ctx).queue = st(ctx).queue.filter((q) => isAlive(ctx, q));
        keepOffFront(ctx, st(ctx).current);
      }
      if (pid === st(ctx).current) passTo(ctx, pid, order);
    },
    onAway(ctx, pid) {
      const s = st(ctx);
      if (s.current !== pid) return;
      ctx.loseLife(pid);
      s.skipped = { pid, n: (s.skipped?.n ?? 0) + 1 };
      if (endIfDone(ctx)) return;
      passTo(ctx, pid, order);
    },
    onSuddenDeath(ctx) {
      // The holder keeps the bomb: new, very easy letters and a short fuse, plus time for the announcement.
      // The room holds the turn for the Sudden death bell first; that wait is part of the announcement's time.
      ctx.newPrompt();
      armFresh(ctx, Math.max(0, SUDDEN_START_FREEZE_MS - ctx.suddenBellMs()));
    },
    onSkip(ctx) {
      ctx.newPrompt();
      armFresh(ctx);
    },
    isOn: (ctx, pid) => st(ctx).current === pid,
    nextUp: (ctx) => (order === "random" ? upcoming(ctx) : nextAlive(ctx, st(ctx).current)),
    view(ctx) {
      const s = st(ctx);
      const v: Record<string, unknown> = { seats: [...s.seats], current: s.current, timerStyle: ctx.settings.timerStyle, lastWord: s.lastWord ? { ...s.lastWord } : null,
        skipped: s.skipped ? { ...s.skipped } : null };
      if (visible(ctx) && !ctx.suddenDeath()) v.bombEndsAt = ctx.now() + ctx.bombRemaining();
      return v;
    },
  };
}

export const classicMode = makeTurnMode({
  id: "classic",
  name: "Classic",
  description: "One bomb, passed around. Answer the prompt before it blows.",
  order: "circle",
});

export const randomMode = makeTurnMode({
  id: "random",
  name: "Random",
  description: "One bomb, passed in a surprise order. Everyone has it once per lap.",
  order: "random",
  extraSettings: [HEADS_UP],
});
