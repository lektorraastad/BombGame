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
