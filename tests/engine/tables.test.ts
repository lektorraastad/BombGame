import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { classicMode } from "../../src/engine/modes/classic.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import type { Prompt } from "../../src/engine/types.ts";
import { makeDeps, makeTestChecker, fixtureBlocked } from "./helpers.ts";

const ST: Prompt = { text: "st", type: "contains", count: 480, common: 0 };

const clockOf = new WeakMap<Room, { advance(ms: number): Promise<void> }>();
async function advance(room: Room) {
  await clockOf.get(room)!.advance(room.bombRemaining());
}

function setup(n = 3, settings: Record<string, unknown> = {}, seed = 11) {
  const { deps, clock } = makeDeps(seed);
  const room = new Room({
    code: "ABCD",
    deps,
    checker: makeTestChecker(),
    bank: createPromptBank([ST]),
    blockedNames: fixtureBlocked,
    modes: [classicMode],
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < n; i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings(settings);
  assert.deepEqual(room.start(), { ok: true });
  clockOf.set(room, clock);
  return { room, clock, ids };
}

test("a classic game has one table holding everyone", () => {
  const { room, ids } = setup(3);
  assert.deepEqual(room.tables(), [{ id: 0, members: ids, watchers: [], closed: false }]);
  assert.equal(room.mainTable(), 0);
  assert.equal(room.tableOf(ids[1]), 0);
  assert.equal(room.tableOf("nope"), null);
});

test("context(0) is the game's context", () => {
  const { room } = setup(3);
  assert.equal(room.context(0), room.context());
  assert.equal(room.context().table, 0);
  assert.deepEqual(room.context().shared, {});
  assert.equal(room.state(0), room.state());
});

test("examplesOf follows an explosion", async () => {
  const { room } = setup(3, { exampleAnswers: true, timerStyle: "visible" });
  const exploded = room.prompt()!;
  assert.deepEqual(room.examplesOf(), { examples: [], prompt: null });
  await advance(room);
  const ex = room.examplesOf();
  assert.deepEqual(ex.prompt, { text: exploded.text, type: exploded.type });
  assert.ok(ex.examples.length > 0);
  assert.deepEqual(room.examplesOf(0), ex);
});

// ---- several tables (Task 2): the test-only mode seats evens and odds at tables 1 and 2 ----

import { AWAY_MS } from "../../src/engine/room.ts";
import { ghostActivity } from "../../src/engine/knockout/ghost.ts";
import type { PromptBank } from "../../src/engine/prompts.ts";
import { twoTablesMode } from "./two-tables.ts";

const AN: Prompt = { text: "an", type: "contains", count: 300, common: 0 };

/** The real bank, recording the stage of every prompt dealt. */
function spyBank(): PromptBank & { stages: number[] } {
  const real = createPromptBank([ST, AN]);
  const stages: number[] = [];
  return {
    stages,
    size: (b, t) => real.size(b, t),
    levelOfKey: (k) => real.levelOfKey(k),
    next(opts) {
      stages.push(opts.stage ?? 1);
      return real.next(opts);
    },
  };
}

function setupTwo(n = 6, settings: Record<string, unknown> = {}) {
  const { deps, clock } = makeDeps(11);
  const bank = spyBank();
  const room = new Room({
    code: "ABCD",
    deps,
    checker: makeTestChecker(),
    bank,
    blockedNames: fixtureBlocked,
    modes: [twoTablesMode],
    activities: [ghostActivity],
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < n; i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode: "two", timerStyle: "visible", turnTime: 60, startLives: 3, ...settings });
  assert.deepEqual(room.start(), { ok: true });
  const evens = ids.filter((_, i) => i % 2 === 0);
  const odds = ids.filter((_, i) => i % 2 === 1);
  return { room, clock, ids, evens, odds, bank };
}

const curAt = (room: Room, t: number) => (room.modeView(t) as { current: PlayerId }).current;
const livesOf = (room: Room, ids: PlayerId[]) => ids.map((id) => room.players().find((p) => p.id === id)!.lives);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Deals new letters at table `t` until its prompt is `text`. */
function dealUntil(room: Room, t: number, text: string) {
  for (let i = 0; i < 20 && room.prompt(t)!.text !== text; i++) room.context(t).newPrompt();
  assert.equal(room.prompt(t)!.text, text);
}

test("seat() makes two open tables and closes the first", () => {
  const { room, evens, odds } = setupTwo();
  assert.deepEqual(room.tables().map((t) => [t.id, t.closed]), [[0, true], [1, false], [2, false]]);
  assert.deepEqual(room.tables()[1].members, evens);
  assert.deepEqual(room.tables()[2].members, odds);
  assert.deepEqual(room.context(1).alive().map((p) => p.id), evens);
  assert.deepEqual(room.context(0).allAlive().map((p) => p.id).sort(), [...evens, ...odds].sort());
  assert.equal(room.tableOf(evens[0]), 1);
  assert.equal(room.tableOf(odds[0]), 2);
});

test("a word is checked against the student's own table", () => {
  const { room } = setupTwo();
  dealUntil(room, 1, "an");
  dealUntil(room, 2, "st");
  assert.deepEqual(room.submit(curAt(room, 1), "station"), { ok: false, reason: "doesnt-match" });
  assert.deepEqual(room.submit(curAt(room, 1), "answer"), { ok: true, kind: "turn" });
});

test("used words are per table", () => {
  const { room } = setupTwo();
  dealUntil(room, 1, "st");
  dealUntil(room, 2, "st");
  assert.deepEqual(room.submit(curAt(room, 1), "station"), { ok: true, kind: "turn" });
  assert.deepEqual(room.submit(curAt(room, 2), "station"), { ok: true, kind: "turn" });
});

test("one table's explosion leaves the other alone", async () => {
  const { room, clock, evens, odds } = setupTwo();
  room.context(2).armBomb(90_000, true);
  const on1 = curAt(room, 1);
  const before2 = room.bombRemaining(2);
  const wait = room.bombRemaining(1);
  await clock.advance(wait);
  assert.equal(sum(livesOf(room, evens)), 3 * 3 - 1);
  assert.equal(room.players().find((p) => p.id === on1)!.lives, 2);
  assert.equal(sum(livesOf(room, odds)), 3 * 3);
  assert.equal(room.bombRemaining(2), before2 - wait);
});

test("seat() stops every old bomb", async () => {
  const { room, clock, ids } = setupTwo();
  await clock.advance(30_000);
  const subs = room.context(1).seat([ids]);
  assert.equal(subs.length, 1);
  assert.equal(subs[0].table, 3);
  assert.deepEqual(room.tables().map((t) => [t.id, t.closed]), [[0, true], [1, true], [2, true], [3, false]]);
  classicMode.start(subs[0]);
  const total = sum(livesOf(room, ids));
  assert.equal(room.bombRemaining(3), 60_000);
  await clock.advance(59_999);
  assert.equal(sum(livesOf(room, ids)), total, "no old bomb went off");
  const on = curAt(room, 3);
  await clock.advance(1);
  assert.equal(sum(livesOf(room, ids)), total - 1);
  assert.equal(room.players().find((p) => p.id === on)!.lives, 2);
});

test("a closed table's context is inert", () => {
  const { room, ids } = setupTwo(6, { knockout: "ghost", startLives: 1 });
  const old = room.context(1);
  room.context(1).seat([ids]);
  const pid = ids[0];
  old.loseLife(pid);
  assert.equal(room.players().find((p) => p.id === pid)!.lives, 1);
  old.acceptWord(pid, "station");
  assert.equal(room.players().find((p) => p.id === pid)!.score, 0);
  old.explodedPrompt(ST);
  assert.deepEqual(room.examplesOf(1), { examples: [], prompt: null });
  room.context(3).loseLife(pid);
  old.revive(pid, 1);
  assert.equal(room.players().find((p) => p.id === pid)!.alive, false);
  old.holdTurn(4000);
  assert.equal(room.startsInMs(1), null);
});

test("pause and skip act on every table", async () => {
  const { room, clock, bank } = setupTwo();
  await clock.advance(5_000);
  room.pause();
  const r1 = room.bombRemaining(1);
  const r2 = room.bombRemaining(2);
  await clock.advance(20_000);
  assert.equal(room.bombRemaining(1), r1);
  assert.equal(room.bombRemaining(2), r2);
  room.resume();
  const dealt = bank.stages.length;
  room.skipPrompt();
  assert.equal(bank.stages.length, dealt + 2);
});

test("offline skip per table", async () => {
  const { room, clock, evens, odds } = setupTwo();
  const on1 = curAt(room, 1);
  const on2 = curAt(room, 2);
  room.disconnect(on1);
  room.disconnect(on2);
  await clock.advance(AWAY_MS);
  assert.equal(room.players().find((p) => p.id === on1)!.lives, 2);
  assert.equal(room.players().find((p) => p.id === on2)!.lives, 2);
  assert.equal(sum(livesOf(room, evens)), 8);
  assert.equal(sum(livesOf(room, odds)), 8);
  assert.notEqual(curAt(room, 1), on1);
  assert.notEqual(curAt(room, 2), on2);
});

test("a watcher answers silently at the table they watch and is never on", () => {
  const { room, evens } = setupTwo();
  const pid = evens.find((id) => id !== curAt(room, 1))!;
  room.context(1).watch([pid], 2);
  assert.equal(room.tableOf(pid), 2);
  assert.deepEqual(room.tables()[2].watchers, [pid]);
  dealUntil(room, 1, "st");
  dealUntil(room, 2, "an");
  assert.deepEqual(room.submit(pid, "answer"), { ok: true, kind: "silent" });
  assert.equal(room.players().find((p) => p.id === pid)!.score, 1);
  assert.ok(!room.context(2).alive().some((p) => p.id === pid));
  assert.equal(room.isOn(pid), false);
});

/** A ghost answers `n` prompts in a row at table `t`: each answer, then new letters there. */
function ghostAnswers(room: Room, pid: PlayerId, t: number, n: number) {
  const words: Record<string, string[]> = {
    st: ["stone", "street", "strong", "story", "start", "stay"],
    an: ["answer", "angry", "animal", "banana", "plant", "dance"],
  };
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    const w = words[room.prompt(t)!.text].find((x) => !used.has(x))!;
    used.add(w);
    assert.deepEqual(room.submit(pid, w), { ok: true, kind: "ghost" });
    if (i < n - 1) room.context(t).newPrompt();
  }
}

/** Knocks out a table-1 student who is not on turn; table 1 has 4 members, so 3 stay in. */
function knockOutAt1(room: Room): PlayerId {
  const pid = room.tables()[1].members.find((id) => id !== curAt(room, 1))!;
  room.context(1).loseLife(pid);
  assert.equal(room.players().find((p) => p.id === pid)!.alive, false);
  return pid;
}

test("comebacks: own table, at least 3 in, never while watching", () => {
  const ghost = { knockout: "ghost", startLives: 1, comeback: true, comebackStreak: 3 };
  {
    const { room } = setupTwo(8, ghost);
    const pid = knockOutAt1(room);
    assert.equal(room.context(1).comebackOk(pid), true);
    assert.equal(room.context(2).comebackOk(pid), false, "not a member there");
    ghostAnswers(room, pid, 1, 3);
    assert.equal(room.players().find((p) => p.id === pid)!.alive, true, "came back at their own table");
  }
  {
    const { room, ids } = setupTwo(8, ghost);
    const evens = ids.filter((_, i) => i % 2 === 0);
    const odds = ids.filter((_, i) => i % 2 === 1);
    for (const sub of room.context(1).seat([evens, odds], { comebacks: false })) classicMode.start(sub);
    const pid = room.tables()[3].members.find((id) => id !== curAt(room, 3))!;
    room.context(3).loseLife(pid);
    assert.equal(room.context(3).comebackOk(pid), false);
    ghostAnswers(room, pid, 3, 3);
    assert.equal(room.players().find((p) => p.id === pid)!.alive, false, "no comebacks at this table");
  }
  {
    const { room } = setupTwo(8, ghost);
    const pid = knockOutAt1(room);
    room.context(1).watch([pid], 2);
    assert.equal(room.context(1).comebackOk(pid), false, "watching elsewhere");
    ghostAnswers(room, pid, 2, 3);
    assert.equal(room.players().find((p) => p.id === pid)!.alive, false, "never while watching");
  }
});

test("Rising continues from the furthest lap", () => {
  const { room, ids, bank } = setupTwo(6, { band: "rising" });
  // Table 1 (3 students) deals 3 more prompts: its 4th prompt starts lap 2.
  for (let i = 0; i < 3; i++) room.context(1).newPrompt();
  assert.equal(bank.stages.at(-1), 2);
  const subs = room.context(2).seat([ids]);
  classicMode.start(subs[0]);
  assert.equal(bank.stages.at(-1), 2, "the new table starts at lap 2");
});

test("holdTurn holds only this table", () => {
  const { room } = setupTwo();
  room.context(1).holdTurn(4000);
  assert.equal(room.startsInMs(1), 4000);
  assert.equal(room.prompt(1), null);
  assert.equal(room.startsInMs(2), null);
  assert.notEqual(room.prompt(2), null);
});

test("a kick after seat() is heard at the student's open table, never a closed one", () => {
  const { room, ids } = setupTwo(6);
  for (const sub of room.context(1).seat([ids])) classicMode.start(sub);
  const on = curAt(room, 3);
  room.kick(on);
  assert.equal(room.phase, "playing");
  assert.notEqual(curAt(room, 3), on, "the bomb moved on at the open table");
  assert.equal(room.context(3).alive().length, 5);
});

test("watch() ignores a closed table", () => {
  const { room, ids, evens } = setupTwo();
  for (const sub of room.context(1).seat([ids])) classicMode.start(sub);
  // Table 2 (the odds) is closed now.
  room.context(3).watch([evens[0]], 2);
  assert.deepEqual(room.tables()[2].watchers, []);
  assert.equal(room.tableOf(evens[0]), 3);
});

test("offline skip per table, staggered: each student is skipped 5 s after their own disconnect", async () => {
  const { room, clock } = setupTwo();
  const on1 = curAt(room, 1);
  const on2 = curAt(room, 2);
  const lives = (id: string) => room.players().find((p) => p.id === id)!.lives;
  const start = lives(on1);
  assert.equal(lives(on2), start);
  room.disconnect(on1);
  await clock.advance(2_000);
  room.disconnect(on2);
  await clock.advance(AWAY_MS - 2_000 - 1);
  assert.equal(lives(on1), start, "table 1: not yet");
  assert.equal(curAt(room, 1), on1);
  await clock.advance(1);
  assert.equal(lives(on1), start - 1, "table 1: skipped 5 s after its own disconnect");
  assert.notEqual(curAt(room, 1), on1);
  assert.equal(lives(on2), start, "table 2 waits for its own 5 s");
  assert.equal(curAt(room, 2), on2);
  await clock.advance(2_000 - 1);
  assert.equal(lives(on2), start, "table 2: not yet");
  assert.equal(curAt(room, 2), on2);
  await clock.advance(1);
  assert.equal(lives(on2), start - 1, "table 2: skipped 5 s after its own disconnect");
  assert.notEqual(curAt(room, 2), on2);
});
