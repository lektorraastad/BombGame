import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyCounts, bucket, cleanCounts, addCounts, GameTally, RoomWords, weekOf, gameStartCounts,
  MAX_NEW_WORDS_PER_ROOM, MAX_WORDS, MIN_COUNTED_PLAYERS,
} from "../../src/server/counting/counts.ts";
import type { CountEvent } from "../../src/engine/counting.ts";
import type { Prompt } from "../../src/engine/types.ts";

const P = (text: string, common = 20, type: Prompt["type"] = "starts"): Prompt => ({ text, type, count: 100, common });
const none = { able: 0, did: 0 };
const start = (players = 4, mode = "classic", setup = "normal"): CountEvent => ({ kind: "game-start", mode, setup, players });
const prompt = (p: Prompt, outcome: "accepted" | "exploded" | "skipped", upMs: number, extra: object = {}): CountEvent =>
  ({ kind: "prompt", prompt: p, outcome, upMs, refusedTries: 0, silent: none, ghost: none, ...extra }) as CountEvent;
const end = (winner: boolean, lengthMs: number): CountEvent => ({ kind: "game-end", winner, lengthMs });

test("bucket counts the bounds at or below the value", () => {
  const b = [5000, 10000, 20000];
  assert.equal(bucket(4999, b), 0);
  assert.equal(bucket(5000, b), 1);
  assert.equal(bucket(25000, b), 3);
});

test("a tally turns a game into counts", () => {
  const t = new GameTally(false);
  for (const e of [start(), prompt(P("st"), "accepted", 4000, { refusedTries: 2 }),
    prompt(P("ab", 5), "exploded", 12000), end(true, 7 * 60_000)]) t.take(e);
  const c = t.toCounts(new RoomWords());
  const g = c.groups.normal["starts:st"];
  assert.equal(g.length, 24);
  assert.equal(g[0], 1); assert.equal(g[1], 1); assert.equal(g[3], 2);
  assert.equal(g[4 + 1], 1);
  assert.equal(c.groups.normal["starts:ab"][8 + 2], 1);
  assert.deepEqual(c.totals.normal.veryEasy.starts, [1, 1, 0, 0]);
  assert.deepEqual(c.totals.normal.medium.starts, [1, 0, 1, 0]);
  assert.equal(c.games.classic.normal[0][2], 1);
  assert.ok(cleanCounts(JSON.parse(JSON.stringify(c))));
});

test("skipped adds turns and skipped; silent and ghost go by letters-up time", () => {
  const t = new GameTally(false);
  t.take(start(8, "random", "gentle"));
  t.take(prompt(P("ab"), "skipped", 2000));
  t.take(prompt(P("cd"), "accepted", 20000, { silent: { able: 5, did: 2 }, ghost: { able: 3, did: 1 } }));
  t.take(end(true, 60_000));
  const c = t.toCounts(new RoomWords());
  assert.equal(c.groups.gentle["starts:ab"][2], 1);
  assert.deepEqual(c.totals.gentle.veryEasy.starts, [2, 1, 0, 1]);
  const g = c.groups.gentle["starts:cd"];
  assert.equal(g[12 + 2], 5); assert.equal(g[15 + 2], 2);
  assert.equal(g[18 + 2], 3); assert.equal(g[21 + 2], 1);
  assert.equal(g[4 + 3], 1);
  assert.equal(c.games.random.gentle[1][0], 1);
});

test("unknown setup counts as custom", () => {
  const t = new GameTally(false);
  t.take(start(4, "classic", "weird"));
  t.take(prompt(P("ab"), "accepted", 1000));
  assert.equal(t.toCounts(new RoomWords()).groups.custom["starts:ab"][0], 1);
});

test("eligible", () => {
  const run = (practice: boolean, ev: CountEvent[]) => { const t = new GameTally(practice); ev.forEach((e) => t.take(e)); return t.eligible(); };
  assert.equal(MIN_COUNTED_PLAYERS, 4);
  assert.equal(run(false, [start(3)]), false);
  assert.equal(run(true, [start(4)]), false);
  assert.equal(run(false, []), false);
  assert.equal(run(false, [start(4)]), true);
});

test("eligible only for classic and random", () => {
  const run = (mode: string) => { const t = new GameTally(false); t.take(start(4, mode)); return t.eligible(); };
  assert.equal(run("classic"), true);
  assert.equal(run("random"), true);
  assert.equal(run("everyone"), false);
  assert.equal(run("teams"), false);
});

test("in-game word maps are bounded", () => {
  const t = new GameTally(false);
  t.take(start());
  for (let i = 0; i < 1001; i++) {
    const w = "w" + String.fromCharCode(97 + Math.floor(i / 676), 97 + Math.floor(i / 26) % 26, 97 + (i % 26)) + "xyz";
    t.take({ kind: "refused", word: w, fits: false } as CountEvent);
    t.take({ kind: "word", word: w, known: false, turn: false } as CountEvent);
  }
  const allowAll = { report: () => ({ allowed: true, firstTime: true }) } as unknown as RoomWords;
  const c = t.toCounts(allowAll);
  assert.equal(Object.keys(c.refused).length, 1000);
  assert.equal(Object.keys(c.unknown).length, 1000);
});

test("a game without a winner adds nothing to games", () => {
  const t = new GameTally(false);
  t.take(start()); t.take(prompt(P("st"), "accepted", 1000)); t.take(end(false, 600_000));
  const c = t.toCounts(new RoomWords());
  assert.equal(c.games.classic.normal.flat().reduce((a, b) => a + b, 0), 0);
  assert.equal(c.groups.normal["starts:st"][0], 1);
});

test("word lengths, refused and unknown words", () => {
  const t = new GameTally(false);
  t.take(start());
  t.take({ kind: "word", word: "ab", turn: true, known: true });
  t.take({ kind: "word", word: "abcdefghijklmnopq", turn: true, known: false });
  t.take({ kind: "word", word: "constructor", turn: false, known: false });
  t.take({ kind: "refused", word: "constructor", fits: true });
  t.take({ kind: "refused", word: "constructor", fits: false });
  t.take({ kind: "refused", word: "__proto__", fits: true });
  t.take({ kind: "refused", word: "ab", fits: true });
  const c = t.toCounts(new RoomWords());
  assert.equal(c.lengths[2], 1); assert.equal(c.lengths[15], 1);
  assert.deepEqual(c.refused["constructor"], [2, 1, 1]);
  assert.equal(Object.keys(c.refused).length, 1);
  assert.deepEqual(c.unknown["constructor"], [1, 1]);
  assert.deepEqual(c.unknown["abcdefghijklmnopq"], [1, 1]);
});

test("RoomWords: first time once, and a limit of new words", () => {
  const r = new RoomWords();
  assert.deepEqual(r.report("refused", "apple"), { allowed: true, firstTime: true });
  assert.deepEqual(r.report("refused", "apple"), { allowed: true, firstTime: false });
  assert.equal(r.report("unknown", "apple").firstTime, true);
  const r2 = new RoomWords();
  const letters = "abcdefghij";
  const w = (i: number) => letters[Math.floor(i / 100) % 10] + letters[Math.floor(i / 10) % 10] + letters[i % 10];
  for (let i = 0; i < MAX_NEW_WORDS_PER_ROOM; i++) assert.equal(r2.report("refused", w(i)).allowed, true);
  assert.equal(r2.report("refused", w(MAX_NEW_WORDS_PER_ROOM)).allowed, false);
  assert.equal(r2.report("refused", w(0)).allowed, true);
  assert.equal(r2.report("unknown", "zzz").allowed, true);
});

test("addCounts adds everything", () => {
  const a = emptyCounts(), b = emptyCounts();
  a.groups.normal["starts:st"] = Array(24).fill(1);
  b.groups.normal["starts:st"] = Array(24).fill(2);
  b.groups.fast["ends:ed"] = Array(24).fill(1);
  a.totals.normal.easy.ends = [1, 1, 1, 1]; b.totals.normal.easy.ends = [1, 2, 3, 4];
  a.lengths[3] = 1; b.lengths[3] = 4;
  a.games.classic.normal[1][1] = 1; b.games.classic.normal[1][1] = 1;
  a.refused["constructor"] = [1, 1, 1]; b.refused["constructor"] = [2, 1, 1]; b.refused["other"] = [1, 0, 1];
  b.unknown["constructor"] = [3, 2];
  addCounts(a, b);
  assert.deepEqual(a.groups.normal["starts:st"], Array(24).fill(3));
  assert.deepEqual(a.groups.fast["ends:ed"], Array(24).fill(1));
  assert.deepEqual(a.totals.normal.easy.ends, [2, 3, 4, 5]);
  assert.equal(a.lengths[3], 5);
  assert.equal(a.games.classic.normal[1][1], 2);
  assert.deepEqual(a.refused["constructor"], [3, 2, 2]);
  assert.deepEqual(a.refused["other"], [1, 0, 1]);
  assert.deepEqual(a.unknown["constructor"], [3, 2]);
});

test("addCounts: a full list drops once-typed words, else skips the new one", () => {
  const a = emptyCounts(), b = emptyCounts();
  a.refused["aaa"] = [1, 0, 1]; a.refused["bbb"] = [5, 1, 2];
  b.refused["ccc"] = [1, 1, 1];
  addCounts(a, b, 2);
  assert.deepEqual(Object.keys(a.refused).sort(), ["bbb", "ccc"]);
  const c = emptyCounts(), d = emptyCounts();
  c.unknown["aaa"] = [2, 2]; c.unknown["bbb"] = [3, 2];
  d.unknown["ccc"] = [1, 1]; d.unknown["aaa"] = [1, 1];
  addCounts(c, d, 2);
  assert.deepEqual(Object.keys(c.unknown).sort(), ["aaa", "bbb"]);
  assert.deepEqual(c.unknown["aaa"], [3, 3]);
  assert.equal(MAX_WORDS, 20_000);
});

test("cleanCounts", () => {
  assert.ok(cleanCounts(emptyCounts()));
  const c = emptyCounts();
  c.refused["constructor"] = [1, 1, 1];
  c.groups.normal["starts:st"] = Array(24).fill(1);
  const round = JSON.parse(JSON.stringify(c));
  const clean = cleanCounts(round)!;
  assert.deepEqual(clean, c);
  assert.notEqual(clean, round);
  assert.notEqual(clean.refused, round.refused);
  for (const x of [null, "x", 5, [], { v: 2 }, {}]) assert.equal(cleanCounts(x), null);
  const bad = (f: (c: any) => void) => { const r = JSON.parse(JSON.stringify(c)); f(r); assert.equal(cleanCounts(r), null); };
  bad((r) => { r.groups.normal["starts:st"][3] = -1; });
  bad((r) => { r.groups.normal["starts:st"][3] = null; });
  bad((r) => { r.groups.normal["starts:st"][3] = 1.5; });
  bad((r) => { r.groups.normal["starts:st"].pop(); });
  bad((r) => { r.groups.normal["nope:st"] = Array(24).fill(0); });
  bad((r) => { r.groups.other = {}; });
  bad((r) => { r.refused["Bad1"] = [1, 1, 1]; });
  bad((r) => { r.refused["ok"] = [1, 1]; });
  bad((r) => { r.unknown["ok"] = [1, 1, 1]; });
  bad((r) => { r.lengths.pop(); });
  bad((r) => { r.totals.normal.easy.starts = [1, 1, 1]; });
  bad((r) => { r.games.classic.normal[0] = [1]; });
  bad((r) => { delete r.games.random; });
});

test("bad data is skipped at the door, the rest of the game still counts", () => {
  const t = new GameTally(false);
  t.take(start());
  t.take(prompt(P("a-b"), "accepted", 1000));
  t.take(prompt(P("st"), "accepted", NaN, { refusedTries: NaN, silent: { able: -3, did: 1.7 }, ghost: { able: Infinity, did: 2 } }));
  t.take(end(true, 60_000));
  const c = t.toCounts(new RoomWords());
  assert.deepEqual(Object.keys(c.groups.normal), ["starts:st"]);
  const g = c.groups.normal["starts:st"];
  assert.equal(g[0], 1); assert.equal(g[3], 0);
  assert.equal(g[15], 1); assert.equal(g[12], 0); assert.equal(g[18], 0); assert.equal(g[21], 2);
  assert.equal(c.games.classic.normal[0][0], 1);
  assert.ok(cleanCounts(c));
});

// ---- games per week (the wordfire.no batch) ----

/** What the live store held on 15 December 2026 (version 1, saved since 9 December): no weeks. */
const STORED_BEFORE_WEEKS = (() => {
  const zeros = (n: number) => Array(n).fill(0);
  const totals = () => Object.fromEntries(["veryEasy", "easy", "medium", "hard"].map((l) => [l, { contains: zeros(4), starts: zeros(4), ends: zeros(4) }]));
  const grid = () => Array.from({ length: 5 }, () => zeros(5));
  const bySetup = (f: () => unknown) => ({ gentle: f(), normal: f(), fast: f(), custom: f() });
  const raw: any = {
    v: 1,
    groups: { gentle: {}, normal: { "contains:st": [5, 3, 1, 2, 1, 1, 1, 0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0] }, fast: {}, custom: {} },
    totals: bySetup(totals),
    lengths: zeros(16),
    games: { classic: bySetup(grid), random: bySetup(grid) },
    refused: { zorp: [4, 1, 3] },
    unknown: { flimp: [2, 2] },
  };
  raw.totals.normal.easy.contains = [5, 3, 1, 1];
  raw.lengths[5] = 3;
  raw.games.classic.normal[1][2] = 2;
  return raw;
})();

test("weekOf: the Monday of the week, by UTC (a Sunday at 23:59 and the next Monday at 00:00 are different weeks)", () => {
  assert.equal(weekOf(Date.UTC(2026, 11, 14, 0, 0)), "2026-12-14", "a Monday is its own week");
  assert.equal(weekOf(Date.UTC(2026, 11, 15, 9, 30)), "2026-12-14");
  assert.equal(weekOf(Date.UTC(2026, 11, 20, 23, 59, 59)), "2026-12-14", "Sunday 23:59");
  assert.equal(weekOf(Date.UTC(2026, 11, 21, 0, 0)), "2026-12-21", "Monday 00:00");
  assert.equal(weekOf(Date.UTC(2027, 0, 1, 12)), "2026-12-28", "across a new year");
  assert.equal(weekOf(0), "1969-12-29");
});

test("gameStartCounts: one game in this week, and nothing else", () => {
  const c = gameStartCounts(Date.UTC(2026, 11, 16, 10));
  assert.deepEqual({ ...c.weeks }, { "2026-12-14": 1 });
  const rest = { ...c, weeks: emptyCounts().weeks };
  assert.deepEqual(rest, emptyCounts());
});

test("the counts stored before the weeks existed still load: no weeks yet, everything else as it was", () => {
  const raw = JSON.parse(JSON.stringify(STORED_BEFORE_WEEKS));
  const c = cleanCounts(raw);
  assert.ok(c, "valid, never counts-invalid");
  assert.deepEqual({ ...c!.weeks }, {});
  assert.deepEqual(c!.groups.normal["contains:st"], raw.groups.normal["contains:st"]);
  assert.deepEqual(c!.totals.normal.easy.contains, [5, 3, 1, 1]);
  assert.equal(c!.lengths[5], 3);
  assert.equal(c!.games.classic.normal[1][2], 2);
  assert.deepEqual(c!.refused.zorp, [4, 1, 3]);
  assert.deepEqual(c!.unknown.flimp, [2, 2]);
  // A week added on top keeps every old number.
  addCounts(c!, gameStartCounts(Date.UTC(2026, 11, 16)));
  assert.equal(c!.weeks["2026-12-14"], 1);
  assert.deepEqual(c!.refused.zorp, [4, 1, 3]);
  assert.equal(c!.games.classic.normal[1][2], 2);
  // And it reads back the same after a save (JSON).
  assert.deepEqual(cleanCounts(JSON.parse(JSON.stringify(c))), c);
});

test("cleanCounts: weeks must be week dates with whole counts from 0 up; a broken weeks part is invalid like any other", () => {
  const c = emptyCounts();
  c.weeks["2026-12-14"] = 7;
  const round = JSON.parse(JSON.stringify(c));
  assert.deepEqual(cleanCounts(round), c);
  for (const weeks of [[], "x", null, 5, { "2026-12-1": 1 }, { "2026-12-14x": 1 }, { "Monday": 1 }, { "2026-12-14": -1 }, { "2026-12-14": 1.5 }, { "2026-12-14": "1" }]) {
    assert.equal(cleanCounts({ ...round, weeks }), null, JSON.stringify(weeks));
  }
});

test("addCounts adds the weeks, and an empty week list stays empty", () => {
  const a = emptyCounts();
  addCounts(a, gameStartCounts(Date.UTC(2026, 11, 15)));
  addCounts(a, gameStartCounts(Date.UTC(2026, 11, 16)));
  addCounts(a, gameStartCounts(Date.UTC(2026, 11, 22)));
  assert.deepEqual({ ...a.weeks }, { "2026-12-14": 2, "2026-12-21": 1 });
  const b = emptyCounts();
  addCounts(b, emptyCounts());
  assert.deepEqual({ ...b.weeks }, {});
});

// ---- Groups as its own mode ----

test("a finished counted Groups game adds to games.groups, not classic", () => {
  const t = new GameTally(false);
  t.take(start(25, "groups", "normal"));
  t.take(prompt(P("st"), "accepted", 4000));
  t.take(end(true, 12 * 60_000));
  assert.equal(t.eligible(), true);
  const c = t.toCounts(new RoomWords());
  assert.equal(c.games.groups.normal[4][3], 1);
  assert.equal(c.games.classic.normal.flat().reduce((a, b) => a + b, 0), 0);
  assert.equal(c.games.random.normal.flat().reduce((a, b) => a + b, 0), 0);
});

test("counts saved before Groups (no groups key in games) still load, with groups all zeros", () => {
  const raw = JSON.parse(JSON.stringify(STORED_BEFORE_WEEKS));
  assert.equal(raw.games.groups, undefined);
  const c = cleanCounts(raw);
  assert.ok(c);
  assert.equal(c!.games.classic.normal[1][2], 2);
  assert.equal(c!.games.groups.normal.flat().reduce((a, b) => a + b, 0), 0);
  assert.equal(c!.games.groups.fast.length, 5);
  c!.games.groups.normal[1][1] = 3;
  assert.equal(cleanCounts(JSON.parse(JSON.stringify(c)))!.games.groups.normal[1][1], 3);
});
