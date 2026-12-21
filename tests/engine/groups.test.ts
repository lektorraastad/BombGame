import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { MODES, ACTIVITIES, settingsFor } from "../../src/engine/registry.ts";
import { groupsMode } from "../../src/engine/modes/groups.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import type { PromptBank } from "../../src/engine/prompts.ts";
import { createWordChecker } from "../../src/engine/words.ts";
import type { Prompt } from "../../src/engine/types.ts";
import type { CountEvent } from "../../src/engine/counting.ts";
import type { TurnBells } from "../../src/engine/bells.ts";
import { makeDeps, fixtureBlocked } from "./helpers.ts";

const ST: Prompt = { text: "st", type: "contains", count: 480, common: 0 };
const AN: Prompt = { text: "an", type: "contains", count: 300, common: 0 };

// Plenty of words for each set of letters, and none that fits both.
const LETTERS = "bcdefghijk";
const pairs = [...LETTERS].flatMap((x) => [...LETTERS].map((y) => x + y));
const ST_WORDS = pairs.map((p) => "st" + p);
const AN_WORDS = pairs.map((p) => "an" + p);

function checker() {
  const words = [...ST_WORDS, ...AN_WORDS];
  return createWordChecker({ dictionary: [...words, ...fixtureBlocked], known: words, everyday: words, blocked: fixtureBlocked });
}

/** The real bank, counting the prompts dealt. */
function countingBank(prompts: Prompt[]): PromptBank & { dealt: () => number } {
  const real = createPromptBank(prompts);
  let n = 0;
  return {
    dealt: () => n,
    size: (b, t) => real.size(b, t),
    levelOfKey: (k) => real.levelOfKey(k),
    next(opts) {
      n++;
      return real.next(opts);
    },
  };
}

type Opts = { n?: number; settings?: Record<string, unknown>; seed?: number; prompts?: Prompt[]; bells?: TurnBells; start?: boolean };

function setup(o: Opts = {}) {
  const { deps, clock } = makeDeps(o.seed ?? 11);
  const events: CountEvent[] = [];
  const bank = countingBank(o.prompts ?? [ST]);
  const room = new Room({
    code: "ABCD",
    deps,
    checker: checker(),
    bank,
    blockedNames: fixtureBlocked,
    modes: MODES,
    activities: ACTIVITIES,
    onCount: (e) => { events.push(e); },
    bells: o.bells,
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < (o.n ?? 25); i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode: "groups", timerStyle: "visible", turnTime: 60, startLives: 2, ...o.settings });
  if (o.start !== false) assert.deepEqual(room.start(), { ok: true });
  return { room, clock, ids, events, bank };
}

type Room_ = Room;
const openTables = (room: Room_) => room.tables().filter((t) => !t.closed);
const view = (room: Room_, t: number) => room.modeView(t) as Record<string, unknown> & { current: PlayerId; seats: PlayerId[] };
const cur = (room: Room_, t: number) => view(room, t).current;
const player = (room: Room_, id: PlayerId) => room.players().find((p) => p.id === id)!;
const nick = (room: Room_, id: PlayerId) => player(room, id).nickname;

/** A word for table t's letters that nobody has played in this game yet (each word is used once per test). */
const usedWords = new WeakMap<Room_, Set<string>>();
function freshWord(room: Room_, t: number): string {
  const p = room.prompt(t)!;
  let used = usedWords.get(room);
  if (!used) usedWords.set(room, (used = new Set()));
  const list = p.text === "st" ? ST_WORDS : AN_WORDS;
  const w = list.find((x) => !used!.has(x))!;
  used.add(w);
  return w;
}

/** The student on turn at table t answers. */
function play(room: Room_, t: number) {
  const r = room.submit(cur(room, t), freshWord(room, t));
  assert.deepEqual(r, { ok: true, kind: "turn" });
}

/** Explodes table `t`'s bomb only: every other open table gets a word first, so its fuse is longer. */
async function explodeOnly(room: Room_, clock: { advance(ms: number): Promise<void> }, t: number) {
  const others = () => { for (const o of openTables(room)) if (o.id !== t) play(room, o.id); };
  others();
  if (room.bombRemaining(t) >= 60_000) {
    await clock.advance(1000);
    others();
  }
  await clock.advance(room.bombRemaining(t));
}

test("needs 12 players", () => {
  const { room } = setup({ n: 11, start: false });
  assert.deepEqual(room.start(), { ok: false, reason: "need-players", need: 12 });
});

test("the mode is listed between Random and Everyone at once, with its settings", () => {
  assert.deepEqual(MODES.map((m) => m.id), ["classic", "random", "groups", "everyone"]);
  assert.equal(groupsMode.name, "Groups");
  assert.equal(groupsMode.description, "The class in 2 to 4 circles, each with its own bomb, then one final circle.");
  assert.equal(groupsMode.minPlayers, 12);
  assert.equal(groupsMode.counts, true);
  assert.equal(groupsMode.usedScope, "room");
  const keys = groupsMode.settings.map((s) => s.key);
  assert.deepEqual(keys, ["timerStyle", "fuseMin", "fuseMax", "minTurn", "turnTime", "silentAnswers", "groups", "finalHearts", "order", "headsUp"]);
  const groups = groupsMode.settings.find((s) => s.key === "groups")!;
  assert.deepEqual(groups, {
    key: "groups", label: "Groups", kind: "choice", default: "auto",
    options: [{ value: "auto", label: "Auto" }, { value: "2", label: "2" }, { value: "3", label: "3" }, { value: "4", label: "4" }],
    help: "How many circles, each with its own bomb. Auto: 2 up to 19 students, 3 up to 27, 4 above. Every circle has at least 5.",
  });
  assert.deepEqual(groupsMode.settings.find((s) => s.key === "finalHearts"), {
    key: "finalHearts", label: "Final hearts", kind: "choice", default: "one",
    options: [{ value: "one", label: "One each" }, { value: "keep", label: "Keep their hearts" }],
    help: "In the final: one heart each, or the hearts they had.",
  });
  assert.deepEqual(groupsMode.settings.find((s) => s.key === "order"), {
    key: "order", label: "Order", kind: "choice", default: "circle",
    options: [{ value: "circle", label: "Round the circle" }, { value: "random", label: "Random" }],
    help: "Round the circle, or a surprise order where everyone has the bomb once per lap.",
  });
  assert.ok(settingsFor("groups", "ghost").some((s) => s.key === "order"));
});

test("the split: 25 students in 3 circles of 9, 8 and 8, at random", () => {
  const { room, ids } = setup();
  const open = openTables(room);
  assert.deepEqual(open.map((t) => t.members.length).sort((a, b) => b - a), [9, 8, 8]);
  const all = open.flatMap((t) => t.members);
  assert.equal(new Set(all).size, 25);
  assert.deepEqual([...all].sort(), [...ids].sort());
  assert.equal(room.tables()[0].closed, true);
  const circlesOf = (r: Room_) => openTables(r).map((t) => t.members.map((id) => nick(r, id)).sort().join(","));
  const other = setup({ seed: 12 }).room;
  assert.notDeepEqual(circlesOf(other), circlesOf(room));
  // Each laptop sees its own circle.
  for (const t of open) for (const id of t.members) assert.equal(room.tableOf(id), t.id);
});

test("the view and the overview carry the circles' numbers", () => {
  const { room } = setup();
  const open = openTables(room);
  open.forEach((t, i) => {
    const v = view(room, t.id);
    assert.equal(v.phase, "circles");
    assert.equal(v.group, i + 1);
    assert.equal(v.groups, 3);
    assert.equal(v.stillIn, 25);
    assert.equal(v.finalAt, 8);
    assert.equal(v.through, undefined);
    assert.deepEqual([...v.seats].sort(), [...t.members].sort());
  });
  assert.deepEqual(room.overview(), { phase: "circles", groups: 3, stillIn: 25, finalAt: 8 });
});

test("overview is null before a game and for modes without one", () => {
  const { room } = setup({ start: false });
  assert.equal(room.overview(), null);
  room.updateSettings({ mode: "classic" });
  room.start();
  assert.equal(room.overview(), null);
});

test("the settings' Groups choice picks the number of circles", () => {
  const { room } = setup({ n: 16, settings: { groups: "3" } });
  assert.deepEqual(openTables(room).map((t) => t.members.length), [6, 5, 5]);
  const four = setup({ n: 16, settings: { groups: "4" } }).room;
  // 4 would give circles of 4: lowered to 3.
  assert.equal(openTables(four).length, 3);
});

test("every circle waits for the game start's bell", () => {
  const { room } = setup({ bells: { startMs: 1320, suddenMs: 1830 } });
  for (const t of openTables(room)) {
    assert.equal(room.startsInMs(t.id), 1320);
    assert.equal(room.prompt(t.id), null);
  }
});

test("each circle plays like Classic", async () => {
  const { room, clock } = setup();
  for (const t of openTables(room)) {
    const v = view(room, t.id);
    const at = v.seats.indexOf(v.current);
    play(room, t.id);
    assert.equal(cur(room, t.id), v.seats[(at + 1) % v.seats.length]);
  }
  // Every bomb goes off at once (60 s visible): each costs that circle's holder one heart.
  const holders = openTables(room).map((t) => cur(room, t.id));
  await clock.advance(60_000);
  for (const p of room.players()) assert.equal(p.lives, holders.includes(p.id) ? 1 : 2, p.nickname);
  for (const t of openTables(room)) assert.notEqual(cur(room, t.id), undefined);
});

test("random order works per circle: once per lap, never twice in a row", () => {
  const { room } = setup({ settings: { order: "random" } });
  for (const t of openTables(room)) {
    const size = t.members.length;
    const seen: PlayerId[] = [cur(room, t.id)];
    for (let i = 0; i < size * 3 - 1; i++) {
      play(room, t.id);
      seen.push(cur(room, t.id));
    }
    for (let lap = 0; lap < 3; lap++) {
      assert.deepEqual([...seen.slice(lap * size, lap * size + size)].sort(), [...t.members].sort());
    }
    for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1]);
  }
});

test("a circle down to 1 is through and watches the biggest circle", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 1 } });
  const [a, b] = openTables(room);
  assert.equal(a.members.length, 6);
  for (let i = 0; i < 5; i++) await explodeOnly(room, clock, a.id);
  const closedA = room.tables().find((t) => t.id === a.id)!;
  assert.equal(closedA.closed, true);
  const survivor = a.members.find((id) => player(room, id).alive)!;
  assert.ok(survivor);
  assert.equal(view(room, a.id).through, survivor);
  assert.equal(view(room, b.id).stillIn, 7);
  assert.deepEqual(room.overview(), { phase: "circles", groups: 2, stillIn: 7, finalAt: 4 });
  // The survivor and the circle's ghosts all see circle b.
  for (const id of a.members) assert.equal(room.tableOf(id), b.id);
  // The survivor answers silently on b's letters.
  assert.deepEqual(room.submit(survivor, freshWord(room, b.id)), { ok: true, kind: "silent" });
  assert.equal(room.isOn(survivor), false);
  // A ghost of a answers on b's letters many times in a row: no comeback.
  const ghost = a.members.find((id) => id !== survivor)!;
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(room.submit(ghost, freshWord(room, b.id)), { ok: true, kind: "ghost" });
    play(room, b.id);
  }
  assert.equal(player(room, ghost).alive, false);
});

test("watchers follow when the circle they watch closes", async () => {
  const { room, clock } = setup({ n: 15, settings: { startLives: 1, groups: "3" } });
  const [a, b, c] = openTables(room);
  assert.deepEqual([a, b, c].map((t) => t.members.length), [5, 5, 5]);
  for (let i = 0; i < 4; i++) await explodeOnly(room, clock, a.id);
  // b and c tie on 5: the first of them is watched.
  for (const id of a.members) assert.equal(room.tableOf(id), b.id);
  for (let i = 0; i < 4; i++) await explodeOnly(room, clock, b.id);
  assert.equal(view(room, b.id).stillIn, 7);
  for (const id of [...a.members, ...b.members]) assert.equal(room.tableOf(id), c.id);
});

test("used words: once per circle", () => {
  const { room } = setup();
  const [a, b] = openTables(room);
  assert.deepEqual(room.submit(cur(room, a.id), "stbb"), { ok: true, kind: "turn" });
  assert.deepEqual(room.submit(cur(room, a.id), "stbb"), { ok: false, reason: "used" });
  assert.deepEqual(room.submit(cur(room, b.id), "stbb"), { ok: true, kind: "turn" });
});

test("silent answers on own circle's letters", () => {
  const { room } = setup({ prompts: [ST, AN] });
  const [a, b] = openTables(room);
  for (let i = 0; i < 40 && room.prompt(a.id)!.text === room.prompt(b.id)!.text; i++) play(room, a.id);
  const own = room.prompt(a.id)!.text;
  assert.notEqual(own, room.prompt(b.id)!.text);
  const waiting = a.members.find((id) => id !== cur(room, a.id))!;
  const other = own === "st" ? "anbb" : "stbb";
  assert.deepEqual(room.submit(waiting, other), { ok: false, reason: "doesnt-match" });
  assert.deepEqual(room.submit(waiting, freshWord(room, a.id)), { ok: true, kind: "silent" });
});

test("skip and pause hit every circle", async () => {
  const { room, clock, bank } = setup();
  const before = bank.dealt();
  room.skipPrompt();
  assert.equal(bank.dealt() - before, 3);
  await clock.advance(10_000);
  room.pause();
  const left = openTables(room).map((t) => room.bombRemaining(t.id));
  await clock.advance(120_000);
  assert.deepEqual(openTables(room).map((t) => room.bombRemaining(t.id)), left);
  for (const p of room.players()) assert.equal(p.lives, 2);
  room.resume();
  await clock.advance(50_000);
  assert.equal(room.players().filter((p) => p.lives === 1).length, 3);
});

test("a kick: a through student leaves, and a circle's student leaves", async () => {
  const { room, clock } = setup({ n: 13, settings: { startLives: 1 } });
  const [a, b] = openTables(room);
  const small = a.members.length <= b.members.length ? a : b;
  const big = small === a ? b : a;
  for (let i = 0; i < small.members.length - 1; i++) await explodeOnly(room, clock, small.id);
  const survivor = small.members.find((id) => player(room, id).alive)!;
  assert.equal(view(room, small.id).through, survivor);
  room.kick(survivor);
  assert.equal(view(room, small.id).through, undefined);
  // The ghosts still watch the big circle, which plays on.
  const ghost = small.members.find((id) => id !== survivor)!;
  assert.equal(room.tableOf(ghost), big.id);
  const holder = cur(room, big.id);
  room.kick(holder);
  assert.notEqual(cur(room, big.id), holder);
  play(room, big.id);
  assert.equal(room.phase, "playing");
});

test("counts as its own mode", () => {
  const { events } = setup();
  const starts = events.filter((e) => e.kind === "game-start");
  assert.equal(starts.length, 1);
  assert.equal(starts[0].kind === "game-start" && starts[0].mode, "groups");
});
