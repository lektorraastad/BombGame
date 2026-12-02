// "Just watch" (batch 11): the knockout setting's second choice, the registered noopActivity.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { ACTIVITIES, MODES, settingsFor } from "../../src/engine/registry.ts";
import { PRESETS } from "../../src/engine/presets.ts";
import { playerView } from "../../src/engine/views.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import type { Prompt } from "../../src/engine/types.ts";
import { makeDeps, makeTestChecker, fixtureBlocked } from "./helpers.ts";

const ST: Prompt = { text: "st", type: "contains", count: 480, common: 0 };
const WORDS = ["station", "stone", "street", "strong", "story", "stand"];

function setup(knockout: string) {
  const { deps } = makeDeps(11);
  const room = new Room({ code: "ABCD", deps, checker: makeTestChecker(), bank: createPromptBank([ST]), blockedNames: fixtureBlocked, modes: MODES, activities: ACTIVITIES });
  const ids: PlayerId[] = [];
  for (let i = 0; i < 5; i++) {
    const j = room.join("tok" + i, "Player" + i);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode: "classic", startLives: 1, timerStyle: "visible", knockout });
  assert.deepEqual(room.start(), { ok: true });
  return { room, ids };
}
const cur = (room: Room) => (room.mode()!.view(room.context()) as { current: PlayerId }).current;

test("When knocked out offers Play as a ghost and Just watch", () => {
  const knockout = settingsFor("classic", "ghost").find((s) => s.key === "knockout")!;
  assert.ok(knockout.kind === "choice");
  assert.deepEqual(knockout.options, [{ value: "ghost", label: "Play as a ghost" }, { value: "none", label: "Just watch" }]);
  assert.equal(knockout.default, "ghost");
});

test("the setups keep Play as a ghost", () => {
  for (const preset of Object.values(PRESETS)) assert.notEqual((preset as Record<string, unknown>).knockout, "none");
});

test("with Just watch a knocked-out player can't answer, has no activity and never comes back", () => {
  const { room, ids } = setup("none");
  const out = ids.find((id) => id !== cur(room))!;
  room.context().loseLife(out);
  assert.equal(room.players().find((p) => p.id === out)!.alive, false);
  for (const w of WORDS) {
    assert.deepEqual(room.submit(out, w), { ok: false, reason: "not-playing" });
    room.submit(cur(room), w);
  }
  const v = playerView(room, out)!;
  assert.equal(v.me.activity, undefined);
  assert.equal(v.me.alive, false);
  assert.equal(room.players().find((p) => p.id === out)!.ghostPoints, 0);
});
