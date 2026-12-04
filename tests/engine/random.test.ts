import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { classicMode, randomMode } from "../../src/engine/modes/classic.ts";
import { ghostActivity } from "../../src/engine/knockout/ghost.ts";
import { noopActivity } from "../../src/engine/knockout/activity.ts";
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
    modes: [classicMode, randomMode],
    activities: [ghostActivity, noopActivity],
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < n; i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode: "random", ...settings });
  assert.deepEqual(room.start(), { ok: true });
  clockOf.set(room, clock);
  return { room, clock, ids };
}

const view = (room: Room) => room.mode()!.view(room.context()) as { seats: PlayerId[]; current: PlayerId };
const cur = (room: Room) => view(room).current;
const p = (room: Room, id: PlayerId) => room.players().find((x) => x.id === id)!;

// Distinct valid words for the "st" prompt, enough for many turns.
const WORDS = ["station", "stone", "street", "strong", "story", "stand", "start", "stay", "still", "storm", "last", "best", "post", "first"];

/** Records the holder, then passes the bomb by exploding it. Everyone is topped up so the game never ends. */
async function turnsByExploding(room: Room, count: number): Promise<PlayerId[]> {
  const turns: PlayerId[] = [];
  for (let i = 0; i < count; i++) {
    const holder = cur(room);
    turns.push(holder);
    await advance(room);
    room.context().revive(holder, 3);
  }
  return turns;
}

test("random declares Classic's settings plus headsUp, default false", () => {
  assert.equal(randomMode.id, "random");
  assert.equal(randomMode.name, "Random");
  assert.equal(randomMode.usedScope, "room");
  const { room } = setup(2);
  assert.equal(room.settings.headsUp, false);
  assert.equal(room.settings.fuseMin, 10);
  assert.equal(classicMode.settings.some((s) => s.key === "headsUp"), false);
});

test("every alive student has the bomb exactly once per lap", async () => {
  for (const seed of [1, 2, 3]) {
    const { room, ids } = setup(6, { knockout: "none" }, seed);
    const turns = await turnsByExploding(room, 18);
    for (let lap = 0; lap < 3; lap++) {
      assert.deepEqual([...turns.slice(lap * 6, lap * 6 + 6)].sort(), [...ids].sort(), `seed ${seed} lap ${lap}`);
    }
  }
});

test("nobody has the bomb twice in a row, across laps", async () => {
  for (const n of [2, 3]) {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { room } = setup(n, { knockout: "none" }, seed);
      const turns = await turnsByExploding(room, 60);
      for (let i = 0; i < turns.length - 1; i++) assert.notEqual(turns[i], turns[i + 1], `n=${n} seed=${seed} turn ${i}`);
    }
  }
});

test("the order is not always the seat order", async () => {
  let differs = false;
  for (const seed of [1, 2, 3, 4, 5]) {
    const { room } = setup(6, { knockout: "none" }, seed);
    const seats = view(room).seats;
    const lap = await turnsByExploding(room, 6);
    const start = seats.indexOf(lap[0]);
    const rotation = seats.map((_, i) => seats[(start + i) % 6]);
    if (lap.some((id, i) => id !== rotation[i])) differs = true;
  }
  assert.ok(differs);
});

test("words pass the bomb the same way as explosions", async () => {
  const { room, ids } = setup(4, { timerStyle: "visible" });
  const turns: PlayerId[] = [];
  for (let i = 0; i < 4; i++) {
    turns.push(cur(room));
    assert.deepEqual(room.submit(cur(room), WORDS[i]), { ok: true, kind: "turn" });
  }
  assert.deepEqual([...turns].sort(), [...ids].sort());
});

test("a knocked-out student is left out of the rest of the lap", async () => {
  const { room, ids } = setup(5, { startLives: 1, knockout: "none", timerStyle: "visible" }, 3);
  const out = cur(room);
  await advance(room);
  assert.equal(p(room, out).alive, false);
  const seen: PlayerId[] = [];
  for (let i = 0; i < 3 && room.phase === "playing"; i++) {
    seen.push(cur(room));
    assert.deepEqual(room.submit(cur(room), WORDS[i]), { ok: true, kind: "turn" });
  }
  assert.equal(seen.length, 3);
  assert.ok(!seen.includes(out));
  assert.equal(new Set(seen).size, 3);
  assert.ok(seen.every((id) => ids.includes(id)));
});

test("a student back from ghost joins the running lap", async () => {
  const { room, ids } = setup(4, { startLives: 1, knockout: "ghost" }, 7);
  const out = cur(room);
  await advance(room);
  assert.equal(p(room, out).alive, false);
  room.context().revive(out, 1);
  // The rest of the running lap (at most 4 turns, with the revived student in it), then one full lap of 4.
  const turns: PlayerId[] = [];
  for (let i = 0; i < 8; i++) {
    turns.push(cur(room));
    assert.deepEqual(room.submit(cur(room), WORDS[i]), { ok: true, kind: "turn" });
  }
  for (let i = 0; i < turns.length - 1; i++) assert.notEqual(turns[i], turns[i + 1]);
  assert.ok(turns.slice(0, 4).includes(out), "the revived student comes up before the running lap ends");
  const fullLap = [0, 1, 2, 3, 4].some((start) => new Set(turns.slice(start, start + 4)).size === 4 && turns.slice(start, start + 4).every((id) => ids.includes(id)));
  assert.ok(fullLap, "a full lap with everyone follows");
  assert.equal(turns.filter((id) => id === out).length >= 2, true);
});

test("the view never carries the queue", () => {
  const hidden = setup(4, { timerStyle: "hidden" });
  assert.deepEqual(Object.keys(room_view(hidden.room)).sort(), ["current", "lastWord", "seats", "timerStyle"]);
  const visibleRoom = setup(4, { timerStyle: "visible" });
  assert.deepEqual(Object.keys(room_view(visibleRoom.room)).sort(), ["bombEndsAt", "current", "lastWord", "seats", "timerStyle"]);
  for (const k of ["queue", "done", "next"]) assert.equal(k in room_view(hidden.room), false);
});

function room_view(room: Room): Record<string, unknown> {
  return room.mode()!.view(room.context());
}

test("presets apply to random", () => {
  const { room } = setup(3, { preset: "fast" });
  assert.equal(room.settings.fuseMin, 6);
  assert.equal(room.settings.mode, "random");
});
