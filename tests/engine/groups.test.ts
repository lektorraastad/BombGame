import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { MODES, ACTIVITIES, settingsFor } from "../../src/engine/registry.ts";
import { groupsMode, FINAL_HOLD_MS } from "../../src/engine/modes/groups.ts";
import { AWAY_MS } from "../../src/engine/room.ts";
import { placesOf } from "../../src/engine/endgame.ts";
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
function countingBank(prompts: Prompt[]): PromptBank & { dealt: () => number; stages: (number | undefined)[] } {
  const real = createPromptBank(prompts);
  let n = 0;
  const stages: (number | undefined)[] = [];
  return {
    dealt: () => n,
    stages,
    size: (b, t) => real.size(b, t),
    levelOfKey: (k) => real.levelOfKey(k),
    next(opts) {
      n++;
      stages.push(opts.stage);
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

// ---- the final ----

type Clock = { advance(ms: number): Promise<void> };
const alive = (room: Room_) => room.players().filter((p) => p.role === "player" && p.alive).map((p) => p.id);
const onTurn = (room: Room_) => room.players().filter((p) => room.isOn(p.id)).map((p) => p.id);
const finalTable = (room: Room_) => {
  const open = openTables(room);
  assert.equal(open.length, 1);
  return open[0];
};

/** 12 students, one heart each, 2 circles of 6, final at 4: circle a closes (7 still in), then b loses `fromB`. */
async function twelve(clock: Clock, room: Room_, fromB: number) {
  const [a, b] = openTables(room);
  for (let i = 0; i < 5; i++) await explodeOnly(room, clock, a.id);
  for (let i = 0; i < fromB; i++) await explodeOnly(room, clock, b.id);
  return { a, b };
}

test("the final's hold is 4 seconds", () => {
  assert.equal(FINAL_HOLD_MS, 4000);
});

test("the final starts at the final's size", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 1 } });
  const { a, b } = await twelve(clock, room, 2);
  assert.equal(view(room, b.id).stillIn, 5);
  assert.equal(view(room, b.id).phase, "circles");
  await explodeOnly(room, clock, b.id);
  const f = finalTable(room);
  assert.ok(f.id > b.id);
  assert.deepEqual([...f.members].sort(), alive(room).sort());
  assert.equal(f.members.length, 4);
  // The finalists come from both circles.
  assert.ok(f.members.some((id) => a.members.includes(id)));
  const v = view(room, f.id);
  assert.equal(v.phase, "final");
  assert.equal(v.group, undefined);
  assert.deepEqual(v.finalists, v.seats);
  assert.deepEqual([...(v.finalists as PlayerId[])].sort(), [...f.members].sort());
  assert.equal(room.startsInMs(), 4000);
  assert.equal(room.prompt(), null);
  assert.deepEqual(room.overview(), { phase: "final", groups: 2, stillIn: 4, finalAt: 4 });
  await clock.advance(3999);
  assert.equal(room.prompt(), null);
  await clock.advance(1);
  assert.notEqual(room.prompt(), null);
  assert.equal(onTurn(room).length, 1);
  assert.ok(f.members.includes(onTurn(room)[0]));
  // Every old circle's people see the final.
  for (const p of room.players()) assert.equal(room.tableOf(p.id), f.id);
});

test("the final's seats are a new random order", async () => {
  // Over a few seeds the final's seat order is not the room's join order every time.
  let shuffled = false;
  for (const seed of [1, 2, 3, 4, 5]) {
    const { room, ids } = setup({ n: 12, seed });
    assert.deepEqual(room.startFinal(), { ok: true });
    const seats = view(room, finalTable(room).id).seats;
    if (seats.join() !== ids.join()) shuffled = true;
  }
  assert.ok(shuffled);
});

test("9 to 7 starts one final", async () => {
  // 21 students: 3 circles of 7, final at 7.
  const { room, clock } = setup({ n: 21, settings: { startLives: 1 } });
  const [a, b, c] = openTables(room);
  assert.equal(view(room, a.id).finalAt, 7);
  for (const t of [a, b, c]) for (let i = 0; i < 4; i++) await explodeOnly(room, clock, t.id);
  assert.equal(view(room, a.id).stillIn, 9);
  // a's and b's bombs go off in the same instant; c's later.
  play(room, a.id);
  play(room, b.id);
  await clock.advance(1000);
  play(room, c.id);
  const cHolder = cur(room, c.id);
  const before = room.tables().length;
  await clock.advance(room.bombRemaining(a.id));
  assert.equal(room.tables().length, before + 1);
  const f = finalTable(room);
  assert.equal(f.members.length, 7);
  assert.equal(view(room, f.id).phase, "final");
  assert.equal(player(room, cHolder).lives, 1);
});

test("9 to 8 with two bombs at once: the final starts with 8, and the second bomb never goes off", async () => {
  // 24 students: 3 circles of 8, final at 8.
  const { room, clock } = setup({ n: 24, settings: { startLives: 1 } });
  const [a, b, c] = openTables(room);
  for (const t of [a, b, c]) for (let i = 0; i < 5; i++) await explodeOnly(room, clock, t.id);
  assert.equal(view(room, a.id).stillIn, 9);
  play(room, a.id);
  play(room, b.id);
  const bHolder = cur(room, b.id);
  await clock.advance(1000);
  play(room, c.id);
  await clock.advance(room.bombRemaining(a.id));
  const f = finalTable(room);
  assert.equal(f.members.length, 8);
  assert.ok(f.members.includes(bHolder));
  assert.equal(player(room, bHolder).lives, 1);
  assert.equal(player(room, bHolder).alive, true);
});

test("a kick can start the final", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 1 } });
  const { b } = await twelve(clock, room, 2);
  assert.equal(view(room, b.id).phase, "circles");
  const waiting = b.members.find((id) => player(room, id).alive && id !== cur(room, b.id))!;
  room.kick(waiting);
  const f = finalTable(room);
  assert.equal(f.members.length, 4);
  assert.equal(view(room, f.id).phase, "final");
});

test("an offline skip can start the final", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 1 } });
  const { b } = await twelve(clock, room, 2);
  const holder = cur(room, b.id);
  room.disconnect(holder);
  await clock.advance(AWAY_MS);
  assert.equal(player(room, holder).alive, false);
  const f = finalTable(room);
  assert.equal(f.members.length, 4);
  assert.equal(view(room, f.id).phase, "final");
});

test("an offline skip can bring a circle down to 1", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 1 } });
  const [a, b] = openTables(room);
  for (let i = 0; i < 4; i++) await explodeOnly(room, clock, a.id);
  const holder = cur(room, a.id);
  room.disconnect(holder);
  play(room, b.id); // b's fuse: 60 s again
  await clock.advance(AWAY_MS);
  assert.equal(player(room, holder).alive, false);
  const survivor = a.members.find((id) => player(room, id).alive)!;
  assert.equal(view(room, a.id).through, survivor);
  assert.equal(room.tables().find((t) => t.id === a.id)!.closed, true);
  assert.equal(view(room, b.id).phase, "circles");
  assert.equal(view(room, b.id).stillIn, 7);
});

test("no student loses anything at the changeover", async () => {
  const { room, clock } = setup({ n: 12, settings: { finalHearts: "keep" } });
  await clock.advance(30_000);
  const lives = room.players().map((p) => p.lives);
  assert.deepEqual(room.startFinal(), { ok: true });
  assert.deepEqual(room.players().map((p) => p.lives), lives);
  // The old fuses would have gone off at 60 s; the final's first fuse goes off at 4 + 60 s.
  await clock.advance(63_000);
  assert.deepEqual(room.players().map((p) => p.lives), lives);
});

test("final hearts: one each, or keep their hearts", async () => {
  for (const finalHearts of ["one", "keep"]) {
    const { room, clock } = setup({ n: 12, settings: { startLives: 3, finalHearts } });
    await clock.advance(60_000);
    const lives = new Map(room.players().map((p) => [p.id, p.lives]));
    assert.ok([...lives.values()].includes(2));
    assert.deepEqual(room.startFinal(), { ok: true });
    for (const p of room.players()) assert.equal(p.lives, finalHearts === "one" ? 1 : lives.get(p.id), `${finalHearts} ${p.nickname}`);
  }
});

test("no comebacks in the final, for the circles' ghosts and the final's own", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 1 } });
  const [a] = openTables(room);
  const circleGhost = cur(room, a.id);
  await explodeOnly(room, clock, a.id);
  assert.equal(player(room, circleGhost).alive, false);
  assert.deepEqual(room.startFinal(), { ok: true });
  const f = finalTable(room);
  await clock.advance(FINAL_HOLD_MS);
  const finalGhost = cur(room, f.id);
  await clock.advance(room.bombRemaining(f.id));
  assert.equal(player(room, finalGhost).alive, false);
  for (let i = 0; i < 6; i++) {
    assert.deepEqual(room.submit(circleGhost, freshWord(room, f.id)), { ok: true, kind: "ghost" });
    assert.deepEqual(room.submit(finalGhost, freshWord(room, f.id)), { ok: true, kind: "ghost" });
    play(room, f.id);
  }
  assert.equal(player(room, circleGhost).alive, false);
  assert.equal(player(room, finalGhost).alive, false);
});

test("Start the final now", () => {
  const before = setup({ n: 20, start: false }).room;
  assert.equal(before.finalOffered(), false);
  assert.deepEqual(before.startFinal(), { ok: false, reason: "not-running" });

  const { room } = setup({ n: 19 });
  assert.equal(openTables(room).length, 2);
  assert.equal(room.finalOffered(), true);
  assert.equal(room.suddenDeathAllowed(), false);
  assert.deepEqual(room.startSuddenDeath(), { ok: false, reason: "not-allowed" });
  assert.deepEqual(room.startFinal(), { ok: true });
  const f = finalTable(room);
  assert.equal(f.members.length, 19);
  assert.equal(view(room, f.id).phase, "final");
  assert.equal(room.finalOffered(), false);
  assert.equal(room.suddenDeathAllowed(), true);
  assert.deepEqual(room.startFinal(), { ok: false, reason: "not-allowed" });

  const classic = setup({ n: 4, settings: { mode: "classic" } }).room;
  assert.equal(classic.finalOffered(), false);
  assert.deepEqual(classic.startFinal(), { ok: false, reason: "not-allowed" });
  assert.equal(classic.suddenDeathAllowed(), true);
});

test("no Sudden death while one circle is left before the final", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 1 } });
  await twelve(clock, room, 0);
  assert.equal(openTables(room).length, 1);
  assert.equal(room.overview()!.stillIn, 7);
  assert.equal(room.finalOffered(), true);
  assert.equal(room.suddenDeathAllowed(), false);
  assert.deepEqual(room.startSuddenDeath(), { ok: false, reason: "not-allowed" });
});

test("Sudden death in the final plays as in Classic", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 3 } });
  room.startFinal();
  await clock.advance(FINAL_HOLD_MS);
  assert.deepEqual(room.startSuddenDeath(), { ok: true });
  assert.equal(room.suddenDeath(), "on");
  for (const id of alive(room)) assert.equal(player(room, id).lives, 1);
  assert.equal(room.bombVisible(), false);
});

test("pause during the changeover", async () => {
  const { room, clock } = setup({ n: 12, settings: { finalHearts: "keep" } });
  room.startFinal();
  await clock.advance(1000);
  room.pause();
  await clock.advance(60_000);
  assert.equal(room.startsInMs(), 3000);
  room.resume();
  assert.equal(room.startsInMs(), 3000);
  await clock.advance(2999);
  assert.equal(room.prompt(), null);
  assert.equal(room.bombRemaining(), 60_000);
  await clock.advance(1);
  assert.notEqual(room.prompt(), null);
  assert.equal(room.bombRemaining(), 60_000);
  const lives = room.players().map((p) => p.lives);
  await clock.advance(59_999);
  assert.deepEqual(room.players().map((p) => p.lives), lives);
  await clock.advance(1);
  assert.equal(room.players().filter((p) => p.lives === 1).length, 1);
});

test("Start the final now while paused: the changeover waits for Resume", async () => {
  const { room, clock } = setup({ n: 12, settings: { finalHearts: "keep" } });
  await clock.advance(5000);
  room.pause();
  assert.deepEqual(room.startFinal(), { ok: true });
  assert.equal(room.phase, "paused");
  assert.equal(room.startsInMs(), 4000);
  await clock.advance(120_000);
  assert.equal(room.startsInMs(), 4000);
  assert.equal(room.prompt(), null);
  for (const p of room.players()) assert.equal(p.lives, 2);
  room.resume();
  await clock.advance(3999);
  assert.equal(room.prompt(), null);
  await clock.advance(1);
  assert.notEqual(room.prompt(), null);
  assert.equal(room.bombRemaining(), 60_000);
});

test("a turn held for its bell when the final starts never costs a heart", async () => {
  const { room, clock } = setup({ n: 12, settings: { finalHearts: "keep" }, bells: { startMs: 1320, suddenMs: 1830 } });
  for (const t of openTables(room)) assert.equal(room.startsInMs(t.id), 1320);
  assert.deepEqual(room.startFinal(), { ok: true });
  // The circles' bells would have rung at 1.32 s and their fuses gone off at 61.32 s; the final's goes off at 64 s.
  await clock.advance(63_000);
  for (const p of room.players()) assert.equal(p.lives, 2, p.nickname);
});

test("an offline wait running when the final starts never costs a heart", async () => {
  const { room, clock } = setup({ n: 12, settings: { finalHearts: "keep" } });
  const [a] = openTables(room);
  const holder = cur(room, a.id);
  room.disconnect(holder);
  await clock.advance(3000);
  assert.deepEqual(room.startFinal(), { ok: true });
  // The circle's wait would have run out at 5 s.
  await clock.advance(2500);
  assert.equal(player(room, holder).lives, 2);
  assert.equal(player(room, holder).alive, true);
});

test("the final ends like Classic", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 1 } });
  const out: PlayerId[] = [];
  const [a, b] = openTables(room);
  for (const t of [a, b, a]) {
    out.push(cur(room, t.id));
    await explodeOnly(room, clock, t.id);
  }
  assert.deepEqual(room.startFinal(), { ok: true });
  const f = finalTable(room);
  await clock.advance(FINAL_HOLD_MS);
  while (room.phase === "playing") {
    out.push(cur(room, f.id));
    await clock.advance(room.bombRemaining(f.id));
  }
  assert.equal(room.phase, "results");
  assert.equal(out.length, 11);
  const winner = room.players().find((p) => !out.includes(p.id))!;
  assert.deepEqual(room.winners, [winner.id]);
  assert.deepEqual(placesOf(room).map((p) => [p.id, p.place]), [[winner.id, 1], [out[10], 2], [out[9], 3]]);
  // Everyone's going-out moment follows the order across the circles and the final.
  const byMoment = room.players().filter((p) => p.knockedAt !== null).sort((x, y) => x.knockedAt! - y.knockedAt!).map((p) => p.id);
  assert.deepEqual(byMoment, out);
});

test("Rising in the final continues from the furthest circle", async () => {
  const { room, bank } = setup({ n: 12, settings: { band: "rising" } });
  const [a] = openTables(room);
  // Circle a (6 students) deals its 7th prompt: lap 2. Circle b stays on lap 1.
  for (let i = 0; i < 6; i++) play(room, a.id);
  assert.equal(bank.stages.at(-1), 2);
  room.startFinal();
  assert.equal(bank.stages.at(-1), 2);
});

test("a kicked ghost of a closed circle leaves another circle's Random order alone", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 1, order: "random" } });
  const [a, b] = openTables(room);
  for (let i = 0; i < 5; i++) await explodeOnly(room, clock, a.id);
  assert.equal(room.tables().find((t) => t.id === a.id)!.closed, true);
  const ghost = a.members.find((id) => !player(room, id).alive)!;
  for (let i = 0; i < 3; i++) play(room, b.id);
  const queue = [...(room.state(b.id).queue as PlayerId[])];
  const current = cur(room, b.id);
  room.kick(ghost);
  assert.deepEqual(room.state(b.id).queue, queue);
  assert.equal(cur(room, b.id), current);
  assert.equal(view(room, b.id).phase, "circles");
});

// ---- the counts: who could answer, by the table each student sees ----

const promptEvents = (events: CountEvent[], from: number) =>
  events.slice(from).filter((e): e is Extract<CountEvent, { kind: "prompt" }> => e.kind === "prompt");

test("counts: a through student watching another circle counts as able to answer silently", async () => {
  const { room, clock, events } = setup({ n: 12, settings: { startLives: 1, knockout: "ghost", silentAnswers: true }, prompts: [ST, AN] });
  const [a, b] = openTables(room);
  for (let i = 0; i < 5; i++) await explodeOnly(room, clock, a.id);
  const through = a.members.find((id) => player(room, id).alive)!;
  assert.equal(room.tableOf(through), b.id);
  const from = events.length;
  assert.deepEqual(room.submit(through, freshWord(room, b.id)), { ok: true, kind: "silent" });
  play(room, b.id);
  const [e] = promptEvents(events, from);
  // Circle b's 5 not on turn, and the through student watching it.
  assert.deepEqual(e.silent, { able: 6, did: 1 });
  assert.deepEqual(e.ghost, { able: 5, did: 0 });
});

test("counts: the circles' ghosts count as able to answer in the final", async () => {
  const { room, clock, events } = setup({ n: 12, settings: { startLives: 1, knockout: "ghost", silentAnswers: true }, prompts: [ST, AN] });
  const [a] = openTables(room);
  for (let i = 0; i < 5; i++) await explodeOnly(room, clock, a.id);
  assert.deepEqual(room.startFinal(), { ok: true });
  await clock.advance(FINAL_HOLD_MS);
  const f = finalTable(room);
  const ghost = a.members.find((id) => !player(room, id).alive)!;
  assert.equal(room.tableOf(ghost), f.id);
  const from = events.length;
  assert.deepEqual(room.submit(ghost, freshWord(room, f.id)), { ok: true, kind: "ghost" });
  play(room, f.id);
  const [e] = promptEvents(events, from);
  assert.deepEqual(e.silent, { able: 6, did: 0 });
  assert.deepEqual(e.ghost, { able: 5, did: 1 });
});
