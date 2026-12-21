// Groups: the class in 2 to 4 circles, each with its own bomb, then one final circle.
// Each circle runs Classic's (or Random's) own turn logic on its own table. When a circle's turn logic
// says "one player left", that student is through to the final and watches another circle.
import type { GameMode, ModeContext } from "./mode.ts";
import type { PlayerId } from "../room.ts";
import type { SettingDecl } from "../types.ts";
import { HEADS_UP, TURN_SETTINGS, makeTurnMode } from "./classic.ts";
import { groupsPlan, type GroupsChoice } from "./groups-plan.ts";

/** The game-wide state (`ctx.shared`). Only `phase`, `finalAt`, `circles`, `through` and `finalists` are public. */
export type GroupsShared = {
  phase: "circles" | "final";
  finalAt: number;
  /** The circles' table ids, in order (group 1, 2, ...). */
  circles: number[];
  /** Closed circles: the student through to the final, or null if none is left. */
  through: Record<number, PlayerId | null>;
  /** Who was seated at each circle at the start (private). */
  seated: Record<number, PlayerId[]>;
  /** The open circle each closed circle's students watch (private). */
  watching: Record<number, number>;
  /** The final's students, in its seat order (set when the final starts). */
  finalists?: PlayerId[];
};

/** The changeover: "THE FINAL" and the finalists' names before the final's first turn. */
export const FINAL_HOLD_MS = 4000;

const DESCRIPTION = "The class in 2 to 4 circles, each with its own bomb, then one final circle.";

const GROUPS_SETTINGS: SettingDecl[] = [
  {
    key: "groups", label: "Groups", kind: "choice", default: "auto",
    options: [{ value: "auto", label: "Auto" }, { value: "2", label: "2" }, { value: "3", label: "3" }, { value: "4", label: "4" }],
    help: "How many circles, each with its own bomb. Auto: 2 up to 19 students, 3 up to 27, 4 above. Every circle has at least 5.",
  },
  {
    key: "finalHearts", label: "Final hearts", kind: "choice", default: "one",
    options: [{ value: "one", label: "One each" }, { value: "keep", label: "Keep their hearts" }],
    help: "In the final: one heart each, or the hearts they had.",
  },
  {
    key: "order", label: "Order", kind: "choice", default: "circle",
    options: [{ value: "circle", label: "Round the circle" }, { value: "random", label: "Random" }],
    help: "Round the circle, or a surprise order where everyone has the bomb once per lap.",
  },
];

// The turn logic of each order, run once per table.
const INNER = {
  circle: makeTurnMode({ id: "groups", name: "Groups", description: DESCRIPTION, order: "circle" }),
  random: makeTurnMode({ id: "groups", name: "Groups", description: DESCRIPTION, order: "random" }),
};

const sh = (ctx: ModeContext): GroupsShared => ctx.shared as unknown as GroupsShared;
const inner = (ctx: ModeContext): GameMode => (ctx.settings.order === "random" ? INNER.random : INNER.circle);
const isClosed = (s: GroupsShared, id: number): boolean => id in s.through;

function isAlive(ctx: ModeContext, pid: PlayerId): boolean {
  const p = ctx.player(pid);
  return !!p && p.role === "player" && p.alive;
}

/** This table's own seats (empty at the lobby's table 0, which Groups never plays). */
function seatsOf(ctx: ModeContext): PlayerId[] {
  return (ctx.state.seats as PlayerId[] | undefined) ?? [];
}

/** Everyone still in: alive at an open table, plus each closed circle's student through to the final. */
export function stillIn(ctx: ModeContext): number {
  const s = sh(ctx);
  const ids = new Set(ctx.allAlive().map((p) => p.id));
  for (const pid of Object.values(s.through ?? {})) if (pid && isAlive(ctx, pid)) ids.add(pid);
  return ids.size;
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

/** During the circles, a circle's "one player left" closes that circle instead of ending the game. */
function wrap(ctx: ModeContext): ModeContext {
  if (sh(ctx).phase !== "circles") return ctx;
  return { ...ctx, endGame: (left) => circleDown(ctx, left) };
}

/** A circle is down to one (or none): its student is through to the final, and the circle's people watch another. */
function circleDown(ctx: ModeContext, left: PlayerId[]): void {
  const s = sh(ctx);
  if (isClosed(s, ctx.table)) return;
  ctx.closeTable();
  s.through[ctx.table] = left[0] ?? null;
  repoint(ctx);
}

/**
 * Every closed circle's students (the through student and its ghosts) watch an open circle: the one
 * with most still in when their circle closed, again when that one closes. Ties go to the lowest group.
 */
function repoint(ctx: ModeContext): void {
  const s = sh(ctx);
  const open = s.circles.filter((id) => !isClosed(s, id));
  if (open.length === 0) return;
  const aliveIn = (id: number) => s.seated[id].filter((pid) => isAlive(ctx, pid)).length;
  const best = open.reduce((a, b) => (aliveIn(b) > aliveIn(a) ? b : a));
  for (const id of s.circles) {
    if (!isClosed(s, id)) continue;
    const w = s.watching[id];
    if (w !== undefined && !isClosed(s, w)) continue;
    ctx.watch(s.seated[id].filter((pid) => ctx.player(pid)), best);
    s.watching[id] = best;
  }
}

/** After every explosion, offline skip or kick during the circles: watchers move on, and the final may start. */
function afterChange(ctx: ModeContext): void {
  if (sh(ctx).phase !== "circles") return;
  repoint(ctx);
  if (stillIn(ctx) <= sh(ctx).finalAt) startFinal(ctx);
}

/**
 * The final: every circle closes (its bomb, held turn and offline wait stop, so nobody loses anything),
 * and everyone still in, the through students included, sits at one new table in a new random order,
 * without comebacks. Hearts follow "Final hearts". The first turn waits FINAL_HOLD_MS for the changeover,
 * then the final plays with the plain turn logic, so its "one player left" ends the game.
 */
function startFinal(ctx: ModeContext): void {
  const s = sh(ctx);
  if (s.phase !== "circles") return;
  s.phase = "final";
  const ids = new Set(ctx.allAlive().map((p) => p.id));
  for (const pid of Object.values(s.through)) if (pid && isAlive(ctx, pid)) ids.add(pid);
  const finalists = shuffle(ctx, [...ids]);
  s.finalists = finalists;
  if (finalists.length <= 1) {
    ctx.endGame(finalists);
    return;
  }
  const [fin] = ctx.seat([finalists], { comebacks: false });
  if (!fin) return;
  if (ctx.settings.finalHearts !== "keep") for (const pid of finalists) fin.revive(pid, 1);
  fin.holdTurn(FINAL_HOLD_MS);
  inner(fin).start(fin);
}

export const groupsMode: GameMode = {
  id: "groups",
  name: "Groups",
  description: DESCRIPTION,
  usedScope: "room",
  counts: true,
  minPlayers: 12,
  settings: [...TURN_SETTINGS, ...GROUPS_SETTINGS, HEADS_UP],
  start(ctx) {
    const ids = shuffle(ctx, ctx.alive().map((p) => p.id));
    // The room refuses a start under minPlayers, so there is always a plan.
    const plan = groupsPlan(ids.length, String(ctx.settings.groups) as GroupsChoice)!;
    const groups: PlayerId[][] = [];
    let at = 0;
    for (const size of plan.sizes) {
      groups.push(ids.slice(at, at + size));
      at += size;
    }
    const s = sh(ctx);
    s.phase = "circles";
    s.finalAt = plan.finalAt;
    s.through = {};
    s.watching = {};
    s.seated = {};
    const subs = ctx.seat(groups);
    s.circles = subs.map((sub) => sub.table);
    subs.forEach((sub, i) => { s.seated[sub.table] = groups[i]; });
    for (const sub of subs) inner(sub).start(wrap(sub));
  },
  onWord: (ctx, pid, word) => inner(ctx).onWord(wrap(ctx), pid, word),
  onExplode(ctx) {
    inner(ctx).onExplode(wrap(ctx));
    afterChange(ctx);
  },
  onAway(ctx, pid) {
    inner(ctx).onAway?.(wrap(ctx), pid);
    afterChange(ctx);
  },
  onPlayerGone(ctx, pid) {
    const s = sh(ctx);
    for (const [id, through] of Object.entries(s.through)) if (through === pid) s.through[Number(id)] = null;
    // The room calls this at the main table for a student who sits at no open table (a through student,
    // or a ghost of a closed circle): the turn logic there has nothing to do.
    if (seatsOf(ctx).includes(pid)) inner(ctx).onPlayerGone(wrap(ctx), pid);
    afterChange(ctx);
  },
  onSkip: (ctx) => inner(ctx).onSkip(wrap(ctx)),
  onSuddenDeath: (ctx) => inner(ctx).onSuddenDeath?.(wrap(ctx)),
  finalOffered: (ctx) => sh(ctx).phase === "circles",
  onStartFinal: (ctx) => startFinal(ctx),
  isOn: (ctx, pid) => inner(ctx).isOn(ctx, pid),
  nextUp: (ctx) => inner(ctx).nextUp?.(ctx),
  view(ctx) {
    const s = sh(ctx);
    const v: Record<string, unknown> = seatsOf(ctx).length > 0 ? inner(ctx).view(ctx) : {};
    v.phase = s.phase;
    const group = s.phase === "circles" ? s.circles.indexOf(ctx.table) : -1;
    if (group >= 0) v.group = group + 1;
    v.groups = s.circles.length;
    v.stillIn = stillIn(ctx);
    v.finalAt = s.finalAt;
    const through = s.through[ctx.table];
    if (through) v.through = through;
    if (s.phase === "final" && s.finalists) v.finalists = s.finalists.filter((pid) => ctx.player(pid)); // a kicked finalist leaves the list
    return v;
  },
  overview(ctx) {
    const s = sh(ctx);
    return { phase: s.phase, groups: s.circles.length, stillIn: stillIn(ctx), finalAt: s.finalAt };
  },
};
