import type { CountEvent } from "../../engine/counting.ts";
import { levelOf, promptKey, type Level } from "../../engine/prompts.ts";
import type { PromptType } from "../../engine/types.ts";

/**
 * The anonymous counts. Nothing here ties a word or a result to a room code, a nickname,
 * a player id or a time. Objects keyed by words or letter groups have no prototype, so a word
 * like "constructor" or "__proto__" is just a key.
 */
export const COUNTS_VERSION = 1;
export const MIN_COUNTED_PLAYERS = 4;
export const MAX_NEW_WORDS_PER_ROOM = 200;
export const MAX_WORDS = 20_000;
/** Most distinct refused words (and, separately, unknown words) one game keeps. */
export const MAX_WORDS_PER_GAME = 1000;

export type Setup = "gentle" | "normal" | "fast" | "custom";
export type CountMode = "classic" | "random" | "groups";
/**
 * Per letter group: [turns, accepted, skipped, refusedTries, answer x4 (4..7), exploded x4 (8..11),
 * silentAble x3 (12..14), silentDid x3 (15..17), ghostAble x3 (18..20), ghostDid x3 (21..23)].
 */
export type GroupRow = number[];
export type Totals = [turns: number, accepted: number, exploded: number, skipped: number];
export type Counts = {
  v: 1;
  groups: Record<Setup, Record<string, GroupRow>>;
  totals: Record<Setup, Record<Level, Record<PromptType, Totals>>>;
  /** Index = letters (2..15), 15 means 15 or more. Indexes 0 and 1 stay 0. */
  lengths: number[];
  /** [group size bucket 0..4][game length bucket 0..4] */
  games: Record<CountMode, Record<Setup, number[][]>>;
  refused: Record<string, [times: number, fits: number, rooms: number]>;
  unknown: Record<string, [times: number, rooms: number]>;
  /**
   * Games started per week on the whole site (the wordfire.no batch): the week's Monday (UTC, "2026-12-14")
   * and a count. Never a day, a time, a room or a school. Stored counts from before it have no weeks: they
   * read as none yet. It stays version 1, so an older deploy reads the counts, drops the weeks and keeps saving.
   */
  weeks: Record<string, number>;
};

export const SETUPS: Setup[] = ["gentle", "normal", "fast", "custom"];
export const LEVELS: Level[] = ["veryEasy", "easy", "medium", "hard"];
export const TYPES: PromptType[] = ["contains", "starts", "ends"];
export const MODES: CountMode[] = ["classic", "random", "groups"];

export const ANSWER_BOUNDS = [3000, 6000, 10000];
export const EXPLODED_BOUNDS = [5000, 10000, 20000];
export const UP_BOUNDS = [5000, 15000];
/** Group sizes 4-7, 8-12, 13-17, 18-24, 25+: the lower bounds [4, 8, 13, 18, 25] without the first. */
export const SIZE_BOUNDS = [8, 13, 18, 25];
export const LENGTH_MINUTES_BOUNDS = [3, 6, 10, 15];
export const MAX_WORD_LENGTH = 15;

const ROW = 24;
const WORD = /^[a-z]+$/;
const WEEK = /^\d{4}-\d{2}-\d{2}$/;
const GROUP = /^(contains|starts|ends):[a-z]+$/;

/** How many bounds are at or below the value. Below the first bound is 0. */
export function bucket(value: number, bounds: number[]): number {
  let n = 0;
  for (const b of bounds) if (value >= b) n++;
  return n;
}

const dict = <T>(): Record<string, T> => Object.create(null);
const zeros = (n: number) => new Array<number>(n).fill(0);
const grid = () => Array.from({ length: 5 }, () => zeros(5));
const bySetup = <T>(make: () => T) => ({ gentle: make(), normal: make(), fast: make(), custom: make() }) as Record<Setup, T>;

export function emptyCounts(): Counts {
  const totals = bySetup(() => Object.fromEntries(LEVELS.map((l) =>
    [l, Object.fromEntries(TYPES.map((t) => [t, [0, 0, 0, 0]]))])));
  return {
    v: 1,
    groups: bySetup(() => dict<GroupRow>()),
    totals: totals as Counts["totals"],
    lengths: zeros(MAX_WORD_LENGTH + 1),
    games: { classic: bySetup(grid), random: bySetup(grid), groups: bySetup(grid) },
    refused: dict(),
    unknown: dict(),
    weeks: dict(),
  };
}

const DAY_MS = 86_400_000;

/** The week a moment is in, as its Monday's date by the server's clock (UTC): "2026-12-14". */
export function weekOf(ms: number): string {
  const day = Math.floor(ms / DAY_MS);
  // 1 January 1970 (day 0) was a Thursday: Monday is 3 days before it.
  const monday = day - ((day + 3) % 7 + 7) % 7;
  return new Date(monday * DAY_MS).toISOString().slice(0, 10);
}

/** One game started now, as counts: this week's number goes up by one, and nothing else. */
export function gameStartCounts(nowMs: number): Counts {
  const c = emptyCounts();
  c.weeks[weekOf(nowMs)] = 1;
  return c;
}

const has = (o: object, k: string) => Object.hasOwn(o, k);
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const isRow = (a: unknown, len: number): a is number[] => Array.isArray(a) && a.length === len && a.every(isCount);
const isObj = (o: unknown): o is Record<string, unknown> => typeof o === "object" && o !== null && !Array.isArray(o);

/** Null for anything that isn't a valid version-1 counts object; otherwise a fresh clean copy. */
export function cleanCounts(raw: unknown): Counts | null {
  try {
    if (!isObj(raw) || raw.v !== COUNTS_VERSION) return null;
    const out = emptyCounts();
    const { groups, totals, lengths, games, refused, unknown, weeks } = raw;
    if (!isObj(groups) || !isObj(totals) || !isObj(games) || !isObj(refused) || !isObj(unknown)) return null;
    if (!isRow(lengths, MAX_WORD_LENGTH + 1)) return null;
    out.lengths = [...lengths];
    const only = (o: Record<string, unknown>, known: string[]) => Object.keys(o).every((k) => known.includes(k));
    if (!only(groups, SETUPS) || !only(totals, SETUPS) || !only(games, MODES)) return null;
    for (const s of SETUPS) {
      const g = has(groups, s) ? groups[s] : null;
      if (!isObj(g)) return null;
      for (const k of Object.keys(g)) {
        if (!GROUP.test(k) || !isRow(g[k], ROW)) return null;
        out.groups[s][k] = [...(g[k] as number[])];
      }
      const t = has(totals, s) ? totals[s] : null;
      if (!isObj(t) || !only(t, LEVELS)) return null;
      for (const l of LEVELS) {
        const tl = has(t, l) ? t[l] : null;
        if (!isObj(tl) || !only(tl, TYPES)) return null;
        for (const ty of TYPES) {
          const row = has(tl, ty) ? tl[ty] : null;
          if (!isRow(row, 4)) return null;
          out.totals[s][l][ty] = [row[0], row[1], row[2], row[3]];
        }
      }
    }
    for (const m of MODES) {
      // Counts saved before Groups have no groups key: it stays all zeros. Classic and Random must be there.
      if (m === "groups" && !has(games, m)) continue;
      const gm = has(games, m) ? games[m] : null;
      if (!isObj(gm) || !only(gm, SETUPS)) return null;
      for (const s of SETUPS) {
        const rows = has(gm, s) ? gm[s] : null;
        if (!Array.isArray(rows) || rows.length !== 5 || !rows.every((r) => isRow(r, 5))) return null;
        out.games[m][s] = rows.map((r: number[]) => [...r]);
      }
    }
    for (const w of Object.keys(refused)) {
      const r = refused[w];
      if (!WORD.test(w) || !isRow(r, 3)) return null;
      out.refused[w] = [r[0], r[1], r[2]];
    }
    for (const w of Object.keys(unknown)) {
      const r = unknown[w];
      if (!WORD.test(w) || !isRow(r, 2)) return null;
      out.unknown[w] = [r[0], r[1]];
    }
    // Counts saved before the weeks existed have none: that is "no weeks yet", never invalid.
    if (weeks !== undefined) {
      if (!isObj(weeks)) return null;
      for (const k of Object.keys(weeks)) {
        if (!WEEK.test(k) || !isCount(weeks[k])) return null;
        out.weeks[k] = weeks[k] as number;
      }
    }
    return out;
  } catch {
    return null;
  }
}

/** A safe count: non-finite or negative becomes 0, fractions are floored. */
const num = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

const sumInto = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) a[i] += b[i]; };

/** Adds a word list into another: sums known words; when full, drops a once-typed word, else skips the new one. */
function addWords<R extends number[]>(into: Record<string, R>, add: Record<string, R>, limit: number) {
  let size = Object.keys(into).length;
  for (const w of Object.keys(add)) {
    if (has(into, w)) { sumInto(into[w], add[w]); continue; }
    if (size >= limit) {
      const once = Object.keys(into).find((k) => into[k][0] <= 1);
      if (once === undefined) continue;
      delete into[once];
      size--;
    }
    into[w] = [...add[w]] as R;
    size++;
  }
}

/** Adds `add` into `into` (mutates `into`). Word lists never grow past `limit`. */
export function addCounts(into: Counts, add: Counts, limit = MAX_WORDS): void {
  for (const s of SETUPS) {
    for (const k of Object.keys(add.groups[s])) {
      if (has(into.groups[s], k)) sumInto(into.groups[s][k], add.groups[s][k]);
      else into.groups[s][k] = [...add.groups[s][k]];
    }
    for (const l of LEVELS) for (const t of TYPES) sumInto(into.totals[s][l][t], add.totals[s][l][t]);
    for (const m of MODES) for (let i = 0; i < 5; i++) sumInto(into.games[m][s][i], add.games[m][s][i]);
  }
  sumInto(into.lengths, add.lengths);
  for (const k of Object.keys(add.weeks)) into.weeks[k] = (has(into.weeks, k) ? into.weeks[k] : 0) + add.weeks[k];
  addWords(into.refused, add.refused, limit);
  addWords(into.unknown, add.unknown, limit);
}

/** What one room has already reported. Lives as long as the room. */
export class RoomWords {
  private seen = { refused: new Set<string>(), unknown: new Set<string>() };
  report(list: "refused" | "unknown", word: string): { allowed: boolean; firstTime: boolean } {
    const set = this.seen[list];
    if (set.has(word)) return { allowed: true, firstTime: false };
    if (set.size >= MAX_NEW_WORDS_PER_ROOM) return { allowed: false, firstTime: false };
    set.add(word);
    return { allowed: true, firstTime: true };
  }
}

/** One game's reports, kept as plain tallies until the game ends. */
export class GameTally {
  private started = false;
  private modeOk = false;
  private players = 0;
  private mode: CountMode = "classic";
  private setup: Setup = "custom";
  private c = emptyCounts();
  private refused = new Map<string, [number, number]>();
  private unknown = new Map<string, number>();

  constructor(private practice: boolean) {}

  eligible(): boolean {
    return !this.practice && this.started && this.modeOk && this.players >= MIN_COUNTED_PLAYERS;
  }

  take(e: CountEvent): void {
    switch (e.kind) {
      case "game-start":
        this.started = true;
        this.players = e.players;
        this.modeOk = (MODES as string[]).includes(e.mode);
        this.mode = this.modeOk ? (e.mode as CountMode) : "classic";
        this.setup = (SETUPS as string[]).includes(e.setup) ? (e.setup as Setup) : "custom";
        break;
      case "prompt": {
        const key = promptKey(e.prompt);
        if (!GROUP.test(key) || !(TYPES as string[]).includes(e.prompt.type)) break;
        const g = this.c.groups[this.setup];
        const row = has(g, key) ? g[key] : (g[key] = zeros(ROW));
        const tot = this.c.totals[this.setup][levelOf(e.prompt)][e.prompt.type];
        row[0]++; tot[0]++;
        if (e.outcome === "accepted") { row[1]++; tot[1]++; row[4 + bucket(num(e.upMs), ANSWER_BOUNDS)]++; }
        else if (e.outcome === "exploded") { tot[2]++; row[8 + bucket(num(e.upMs), EXPLODED_BOUNDS)]++; }
        else { row[2]++; tot[3]++; }
        row[3] += num(e.refusedTries);
        const up = bucket(num(e.upMs), UP_BOUNDS);
        row[12 + up] += num(e.silent?.able); row[15 + up] += num(e.silent?.did);
        row[18 + up] += num(e.ghost?.able); row[21 + up] += num(e.ghost?.did);
        break;
      }
      case "word": {
        if (e.turn) this.c.lengths[Math.min(Math.max(e.word.length, 2), MAX_WORD_LENGTH)]++;
        const w = e.word.toLowerCase();
        if (!e.known && WORD.test(w) && (this.unknown.has(w) || this.unknown.size < MAX_WORDS_PER_GAME)) this.unknown.set(w, (this.unknown.get(w) ?? 0) + 1);
        break;
      }
      case "refused": {
        const w = e.word.toLowerCase();
        if (w.length < 3 || !WORD.test(w)) break;
        if (!this.refused.has(w) && this.refused.size >= MAX_WORDS_PER_GAME) break;
        const r = this.refused.get(w) ?? [0, 0];
        r[0]++; if (e.fits) r[1]++;
        this.refused.set(w, r);
        break;
      }
      case "game-end":
        if (e.winner) {
          const size = bucket(this.players, SIZE_BOUNDS);
          const len = bucket(num(e.lengthMs) / 60_000, LENGTH_MINUTES_BOUNDS);
          this.c.games[this.mode][this.setup][size][len]++;
        }
        break;
    }
  }

  /** The game as counts. The room decides each word's rooms count and applies its new-words limit. */
  toCounts(room: RoomWords): Counts {
    const out = emptyCounts();
    sumInto(out.lengths, this.c.lengths);
    for (const s of SETUPS) {
      for (const k of Object.keys(this.c.groups[s])) out.groups[s][k] = [...this.c.groups[s][k]];
      for (const l of LEVELS) for (const t of TYPES) sumInto(out.totals[s][l][t], this.c.totals[s][l][t]);
      for (const m of MODES) for (let i = 0; i < 5; i++) sumInto(out.games[m][s][i], this.c.games[m][s][i]);
    }
    for (const [w, [times, fits]] of this.refused) {
      const r = room.report("refused", w);
      if (r.allowed) out.refused[w] = [times, fits, r.firstTime ? 1 : 0];
    }
    for (const [w, times] of this.unknown) {
      const r = room.report("unknown", w);
      if (r.allowed) out.unknown[w] = [times, r.firstTime ? 1 : 0];
    }
    return out;
  }
}
