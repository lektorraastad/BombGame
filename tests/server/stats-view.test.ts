import { test } from "node:test";
import assert from "node:assert/strict";
import { statsView, SHOW_AFTER_ROOMS, MAX_GROUPS, MAX_LISTED } from "../../src/server/counting/stats-view.ts";
import { emptyCounts } from "../../src/server/counting/counts.ts";
import type { Level } from "../../src/engine/prompts.ts";

const row = (turns: number) => { const r = new Array(24).fill(0); r[0] = turns; return r; };
const words = (opts: { isWord?: string[]; isKnown?: string[]; isBlocked?: string[]; levels?: Record<string, Level> } = {}) => ({
  isWord: (w: string) => (opts.isWord ?? []).includes(w),
  isKnown: (w: string) => (opts.isKnown ?? []).includes(w),
  isBlocked: (w: string) => (opts.isBlocked ?? []).includes(w),
  levelOf: (k: string) => opts.levels?.[k] ?? "easy",
});

test("constants match the spec", () => {
  assert.equal(SHOW_AFTER_ROOMS, 3);
  assert.equal(MAX_GROUPS, 100);
  assert.equal(MAX_LISTED, 500);
});

test("a refused word in 2 rooms is held back; in 3 rooms it is shown", () => {
  const c = emptyCounts();
  c.refused.zorp = [5, 1, 2];
  c.refused.blip = [4, 2, 3];
  const v = statsView(c, "live", words());
  assert.deepEqual(v.refused, [{ word: "blip", times: 4, fits: 2, rooms: 3 }]);
  assert.equal(v.refusedWaiting, 1);
  assert.equal(v.counting, "live");
});

test("a refused word that is now a word, or now blocked, is dropped from the list and the waiting count", () => {
  const c = emptyCounts();
  c.refused.selfie = [9, 9, 4];
  c.refused.selfy = [1, 0, 1];
  c.refused.rudeword = [9, 0, 4];
  c.refused.blip = [4, 2, 3];
  const v = statsView(c, "test", words({ isWord: ["selfie", "selfy"], isBlocked: ["rudeword"] }));
  assert.deepEqual(v.refused.map((r) => r.word), ["blip"]);
  assert.equal(v.refusedWaiting, 0);
});

test("unknown accepted words: shown after 3 rooms, dropped once known, sorted by rooms then times", () => {
  const c = emptyCounts();
  c.unknown.alpha = [10, 3];
  c.unknown.beta = [20, 3];
  c.unknown.gamma = [1, 4];
  c.unknown.delta = [50, 2];
  c.unknown.known = [50, 9];
  const v = statsView(c, "live", words({ isKnown: ["known"] }));
  assert.deepEqual(v.unknown, [
    { word: "gamma", times: 1, rooms: 4 },
    { word: "beta", times: 20, rooms: 3 },
    { word: "alpha", times: 10, rooms: 3 },
  ]);
  assert.equal(v.unknownWaiting, 1);
});

test("refused words are sorted by rooms then times, at most 500", () => {
  const c = emptyCounts();
  for (let i = 0; i < 600; i++) c.refused["zq" + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26))] = [i, 0, 3 + (i % 5)];
  const v = statsView(c, "live", words());
  assert.equal(v.refused.length, 500);
  for (let i = 1; i < v.refused.length; i++) {
    const a = v.refused[i - 1], b = v.refused[i];
    assert.ok(a.rooms > b.rooms || (a.rooms === b.rooms && a.times >= b.times), "rooms then times, highest first");
  }
  assert.equal(v.refusedWaiting, 0, "only the 3-room rule holds words back");
});

test("groups: setups added together, at most 100, highest turns first, unknown levels left out", () => {
  const c = emptyCounts();
  c.groups.normal["starts:st"] = row(5);
  c.groups.fast["starts:st"] = row(7);
  c.groups.gentle["ends:ing"] = row(10);
  c.groups.custom["contains:qq"] = row(99);
  for (let i = 0; i < 150; i++) c.groups.normal["contains:x" + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26))] = row(1);
  const levels = { "starts:st": "veryEasy" as Level };
  const v = statsView(c, "live", { ...words({ levels }), levelOf: (k: string) => (k === "contains:qq" ? null : levels[k as "starts:st"] ?? "hard") });
  assert.equal(v.groups.length, 100);
  assert.deepEqual(v.groups[0], { key: "starts:st", level: "veryEasy", row: row(12) });
  assert.deepEqual(v.groups[1], { key: "ends:ing", level: "hard", row: row(10) });
  assert.ok(!v.groups.some((g) => g.key === "contains:qq"));
  for (let i = 1; i < v.groups.length; i++) assert.ok(v.groups[i - 1].row[0] >= v.groups[i].row[0]);
  assert.equal(c.groups.normal["starts:st"][0], 5, "the counts are not changed");
});

test("totals, lengths and games are passed through", () => {
  const c = emptyCounts();
  c.totals.normal.easy.starts = [3, 2, 1, 0];
  c.lengths[5] = 7;
  c.games.classic.normal[1][2] = 4;
  const v = statsView(c, "off", words());
  assert.deepEqual(v.totals.normal.easy.starts, [3, 2, 1, 0]);
  assert.equal(v.lengths[5], 7);
  assert.equal(v.games.classic.normal[1][2], 4);
  assert.equal(v.counting, "off");
});

// Games per week (wordfire.no batch): the last 12 weeks, newest first, from the first counted week.
const DAY = 86_400_000;
const MON_14_DEC_2026 = Date.UTC(2026, 11, 14);

test("games per week: newest first, zeros inside the span, nothing before the first counted week", () => {
  const c = emptyCounts();
  c.weeks["2026-11-30"] = 3;
  c.weeks["2026-12-14"] = 7;
  const v = statsView(c, "live", words(), MON_14_DEC_2026 + 3 * DAY);
  assert.deepEqual(v.weeks, [
    { week: "2026-12-14", games: 7 },
    { week: "2026-12-07", games: 0 },
    { week: "2026-11-30", games: 3 },
  ]);
});

test("games per week: at most the last 12 weeks, and a quiet week now still shows", () => {
  const c = emptyCounts();
  c.weeks["2026-01-05"] = 1;
  c.weeks["2026-11-30"] = 2;
  const v = statsView(c, "live", words(), MON_14_DEC_2026 + 14 * DAY);
  assert.equal(v.weeks.length, 12);
  assert.deepEqual(v.weeks[0], { week: "2026-12-28", games: 0 });
  assert.deepEqual(v.weeks.find((w) => w.week === "2026-11-30"), { week: "2026-11-30", games: 2 });
  assert.equal(v.weeks.some((w) => w.week === "2026-01-05"), false);
});

test("games per week: no weeks counted gives an empty list", () => {
  assert.deepEqual(statsView(emptyCounts(), "live", words(), MON_14_DEC_2026).weeks, []);
});
