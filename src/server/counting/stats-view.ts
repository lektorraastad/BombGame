// What the stats page is sent: the counts as plain lists, with the privacy rule applied.
// A refused word or an unknown accepted word is only shown once typed in SHOW_AFTER_ROOMS rooms.
import type { Level } from "../../engine/prompts.ts";
import { SETUPS, weekOf, type Counts, type GroupRow } from "./counts.ts";
import type { CountingTarget } from "./keeper.ts";

export const SHOW_AFTER_ROOMS = 3;
export const MAX_GROUPS = 100;
export const MAX_LISTED = 500;
/** How many weeks the games-per-week list goes back, this week included. */
export const WEEKS_SHOWN = 12;

export type StatsView = {
  counting: CountingTarget;
  totals: Counts["totals"]; lengths: number[]; games: Counts["games"];
  /** The 100 letter groups with the most turns, setups added together. */
  groups: { key: string; level: Level; row: GroupRow }[];
  refused: { word: string; times: number; fits: number; rooms: number }[]; refusedWaiting: number;
  unknown: { word: string; times: number; rooms: number }[]; unknownWaiting: number;
  /** Games started per week (the Monday, YYYY-MM-DD), newest first: the last WEEKS_SHOWN weeks, none before the first counted week. */
  weeks: { week: string; games: number }[];
};

export type StatsWords = {
  isWord(w: string): boolean;
  isKnown(w: string): boolean;
  levelOf(key: string): Level | null;
  /** Words since put on a block list are left out too. Optional: without it nothing is dropped for being blocked. */
  isBlocked?(w: string): boolean;
};

/** Highest rooms first, then highest times, then the word, so the order never depends on the store. */
const byRoomsThenTimes = (a: { word: string; times: number; rooms: number }, b: { word: string; times: number; rooms: number }) =>
  b.rooms - a.rooms || b.times - a.times || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0);

/** Splits a word list into the shown ones (at most MAX_LISTED) and how many wait for more rooms. */
function listed<T extends { word: string; times: number; rooms: number }>(all: T[]): { shown: T[]; waiting: number } {
  const shown = all.filter((w) => w.rooms >= SHOW_AFTER_ROOMS).sort(byRoomsThenTimes).slice(0, MAX_LISTED);
  return { shown, waiting: all.filter((w) => w.rooms < SHOW_AFTER_ROOMS).length };
}

const WEEK_MS = 7 * 86_400_000;

/** The last WEEKS_SHOWN weeks up to now's week, newest first, with 0 for a quiet week, from the first counted week on. */
function weeksOf(c: Counts, now: number): StatsView["weeks"] {
  const first = Object.keys(c.weeks).sort()[0];
  if (first === undefined) return [];
  const thisWeek = Date.parse(weekOf(now));
  const out: StatsView["weeks"] = [];
  for (let i = 0; i < WEEKS_SHOWN; i++) {
    const week = new Date(thisWeek - i * WEEK_MS).toISOString().slice(0, 10);
    if (week < first) break;
    out.push({ week, games: c.weeks[week] ?? 0 });
  }
  return out;
}

export function statsView(c: Counts, target: CountingTarget, words: StatsWords, now: number = Date.now()): StatsView {
  const blocked = (w: string) => words.isBlocked?.(w) === true;

  const summed = new Map<string, GroupRow>();
  for (const s of SETUPS) {
    for (const [key, row] of Object.entries(c.groups[s])) {
      const into = summed.get(key);
      if (into) row.forEach((n, i) => { into[i] += n; });
      else summed.set(key, [...row]);
    }
  }
  const groups: StatsView["groups"] = [];
  for (const [key, row] of summed) {
    const level = words.levelOf(key);
    if (level !== null) groups.push({ key, level, row });
  }
  groups.sort((a, b) => b.row[0] - a.row[0] || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const refused = listed(Object.entries(c.refused)
    .filter(([w]) => !words.isWord(w) && !blocked(w))
    .map(([word, [times, fits, rooms]]) => ({ word, times, fits, rooms })));
  const unknown = listed(Object.entries(c.unknown)
    .filter(([w]) => !words.isKnown(w) && !blocked(w))
    .map(([word, [times, rooms]]) => ({ word, times, rooms })));

  return {
    counting: target,
    totals: c.totals,
    lengths: c.lengths,
    games: c.games,
    groups: groups.slice(0, MAX_GROUPS),
    refused: refused.shown,
    refusedWaiting: refused.waiting,
    unknown: unknown.shown,
    unknownWaiting: unknown.waiting,
    weeks: weeksOf(c, now),
  };
}
