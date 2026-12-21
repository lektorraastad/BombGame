// Groups' views: the projector's tables during the circles, and each laptop's own circle.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { MODES, ACTIVITIES } from "../../src/engine/registry.ts";
import { projectorView, playerView, hostView, controlView } from "../../src/engine/views.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import { createWordChecker } from "../../src/engine/words.ts";
import type { Prompt } from "../../src/engine/types.ts";
import { makeDeps, fixtureBlocked } from "./helpers.ts";

const ST: Prompt = { text: "st", type: "contains", count: 480, common: 0 };
const LETTERS = "bcdefghijk";
const ST_WORDS = [...LETTERS].flatMap((x) => [...LETTERS].map((y) => "st" + x + y));

function checker() {
  return createWordChecker({ dictionary: [...ST_WORDS, ...fixtureBlocked], known: ST_WORDS, everyday: ST_WORDS, blocked: fixtureBlocked });
}

type Opts = { n?: number; settings?: Record<string, unknown>; seed?: number; start?: boolean };

function setup(o: Opts = {}) {
  const { deps, clock } = makeDeps(o.seed ?? 11);
  const room = new Room({ code: "ABCD", deps, checker: checker(), bank: createPromptBank([ST]), blockedNames: fixtureBlocked, modes: MODES, activities: ACTIVITIES });
  const ids: PlayerId[] = [];
  for (let i = 0; i < (o.n ?? 25); i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode: "groups", timerStyle: "visible", turnTime: 60, startLives: 2, liveTyping: true, ...o.settings });
  if (o.start !== false) assert.deepEqual(room.start(), { ok: true });
  return { room, clock, ids };
}

const openTables = (room: Room) => room.tables().filter((t) => !t.closed);
const cur = (room: Room, t: number) => (room.modeView(t) as { current: PlayerId }).current;
const alive = (room: Room, id: PlayerId) => room.players().find((p) => p.id === id)!.alive;

let n = 0;
function play(room: Room, t: number) {
  const w = ST_WORDS[n++ % ST_WORDS.length];
  assert.deepEqual(room.submit(cur(room, t), w), { ok: true, kind: "turn" });
}

/** Explodes table t's bomb only: every other open table gets a word first, so its fuse is longer. */
async function explodeOnly(room: Room, clock: { advance(ms: number): Promise<void> }, t: number) {
  const others = () => { for (const o of openTables(room)) if (o.id !== t) play(room, o.id); };
  others();
  if (room.bombRemaining(t) >= 60_000) {
    await clock.advance(1000);
    others();
  }
  await clock.advance(room.bombRemaining(t));
}

test("projector during the circles: one table per circle, no prompt, no typing, no examples", async () => {
  const { room, clock } = setup();
  const circles = openTables(room);
  const v = projectorView(room);
  assert.equal(v.tables?.length, 3);
  assert.equal(v.prompt, null);
  assert.deepEqual(v.mode, room.overview());
  assert.equal("typing" in v, false);
  assert.equal("examples" in v, false);
  assert.equal("bombRemainingMs" in v, false);
  v.tables!.forEach((tv, i) => {
    assert.equal(tv.id, circles[i].id);
    assert.equal(tv.group, i + 1);
    assert.deepEqual(tv.prompt, { text: "st", type: "contains" });
    assert.deepEqual(tv.mode, room.modeView(circles[i].id));
    assert.equal(typeof tv.bombRemainingMs, "number");
  });
  // Typing at a circle never reaches the projector; an explosion's examples neither.
  const t2 = circles[1].id;
  room.typing(cur(room, t2), "sta");
  await explodeOnly(room, clock, circles[0].id);
  const after = projectorView(room);
  assert.equal("typing" in after, false);
  assert.equal("examples" in after, false);
  assert.equal("examplesPrompt" in after, false);
});

test("each laptop sees its own circle: seats, prompt and typing", () => {
  const { room } = setup();
  const [c1, c2] = openTables(room);
  openTables(room).forEach((t, i) => {
    for (const id of t.members) {
      const pv = playerView(room, id)!;
      assert.equal("tables" in pv, false);
      assert.deepEqual([...(pv.mode!.seats as PlayerId[])].sort(), [...t.members].sort());
      assert.equal(pv.mode!.group, i + 1);
      assert.deepEqual(pv.prompt, { text: "st", type: "contains" });
      assert.equal(typeof pv.bombRemainingMs, "number");
    }
  });
  room.typing(cur(room, c2.id), "stam");
  const other = c2.members.find((id) => id !== cur(room, c2.id))!;
  assert.equal(playerView(room, other)!.typing, "stam");
  for (const id of c1.members) assert.equal("typing" in playerView(room, id)!, false);
  assert.equal("typing" in projectorView(room), false);
  // Their own circle's on-turn flag.
  assert.equal(playerView(room, cur(room, c1.id))!.me.isOn, true);
});

test("a student through to the final watches another circle: me.through and me.watching", async () => {
  const { room, clock } = setup({ n: 12, settings: { startLives: 1, groups: "2" } });
  const [a, b] = openTables(room);
  for (let i = 0; i < 5; i++) await explodeOnly(room, clock, a.id);
  const survivor = a.members.find((id) => alive(room, id))!;
  const ghost = a.members.find((id) => id !== survivor)!;
  const sv = playerView(room, survivor)!;
  assert.equal(sv.me.through, true);
  assert.equal(sv.me.watching, 2);
  assert.deepEqual([...(sv.mode!.seats as PlayerId[])].sort(), [...b.members].sort());
  assert.deepEqual(sv.prompt, { text: "st", type: "contains" });
  const gv = playerView(room, ghost)!;
  assert.equal("through" in gv.me, false);
  assert.equal(gv.me.watching, 2);
  // Circle b's own students are neither.
  const bv = playerView(room, b.members[0])!;
  assert.equal("through" in bv.me, false);
  assert.equal("watching" in bv.me, false);
  // Live typing at b reaches the watchers.
  room.typing(cur(room, b.id), "sti");
  assert.equal(playerView(room, survivor)!.typing, "sti");

  // The projector still shows the closed circle with its through student, and no stale turn or fuse.
  const pv = projectorView(room);
  assert.equal(pv.tables!.length, 2);
  const closed = pv.tables![0];
  assert.equal(closed.id, a.id);
  assert.equal(closed.group, 1);
  assert.equal(closed.mode.through, survivor);
  assert.equal("current" in closed.mode, false);
  assert.equal("bombEndsAt" in closed.mode, false);
  assert.equal(closed.prompt, null);
  assert.equal("bombRemainingMs" in closed, false);
  assert.equal("startsInMs" in closed, false);
});

test("a late joiner (spectator) gets the main table's view and nothing throws", () => {
  const { room } = setup();
  const j = room.join("late", "Latecomer");
  assert.ok(j.ok);
  if (!j.ok) return;
  const pv = playerView(room, j.playerId)!;
  assert.equal(room.tableOf(j.playerId), room.mainTable());
  assert.deepEqual(pv.mode!.seats, room.modeView(room.mainTable())!.seats);
  assert.equal("tables" in pv, false);
  assert.equal("through" in pv.me, false);
  assert.equal("watching" in pv.me, false);
});

test("in the final: no tables, the projector shows the final's prompt and live typing as Classic", () => {
  const { room, clock } = setup({ n: 19 });
  assert.deepEqual(room.startFinal(), { ok: true });
  return clock.advance(5000).then(() => {
    const v = projectorView(room);
    assert.equal("tables" in v, false);
    assert.deepEqual(v.prompt, { text: "st", type: "contains" });
    assert.equal((v.mode as { phase: string }).phase, "final");
    room.typing(cur(room, room.mainTable()), "stop");
    assert.equal(projectorView(room).typing, "stop");
    assert.equal(hostView(room).suddenDeathButton, "ready");
  });
});

test("the lobby's setup: minPlayers and the Groups plan", () => {
  const { room } = setup({ start: false });
  const s = projectorView(room).setup!;
  assert.equal(s.minPlayers, 12);
  assert.deepEqual(s.groups, { circles: 3, finalAt: 8, lowered: false, wanted: 3 });
  const few = setup({ n: 11, start: false }).room;
  assert.equal(projectorView(few).setup!.groups, null);
  assert.equal(projectorView(few).setup!.minPlayers, 12);
  const lowered = setup({ n: 16, start: false, settings: { groups: "4" } }).room;
  assert.deepEqual(projectorView(lowered).setup!.groups, { circles: 3, finalAt: 5, lowered: true, wanted: 4 });
  room.updateSettings({ mode: "classic" });
  assert.equal(projectorView(room).setup!.minPlayers, 2);
  assert.equal(projectorView(room).setup!.groups, null);
});

test("suddenDeathButton is \"final\" during the circles, on the host and control views", () => {
  const { room } = setup();
  assert.equal(hostView(room).suddenDeathButton, "final");
  assert.equal(controlView(room).suddenDeathButton, "final");
});

test("a student who reloads mid-circles comes back to the same circle", () => {
  const { room, ids } = setup({ n: 20 });
  const pid = ids[7];
  const before = (playerView(room, pid)!.mode as { seats: PlayerId[] }).seats;
  assert.ok(before.includes(pid));
  const table = room.tableOf(pid);
  room.disconnect(pid);
  const j = room.join("tok7", "Someone else");
  assert.ok(j.ok && j.playerId === pid, "the same token is the same student");
  assert.equal(room.tableOf(pid), table);
  assert.deepEqual((playerView(room, pid)!.mode as { seats: PlayerId[] }).seats, before);
  assert.equal(room.players().find((p) => p.id === pid)!.connected, true);
});
