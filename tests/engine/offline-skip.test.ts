import { test } from "node:test";
import assert from "node:assert/strict";
import { Room, AWAY_MS } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { classicMode, randomMode } from "../../src/engine/modes/classic.ts";
import { everyoneMode } from "../../src/engine/modes/everyone.ts";
import { ghostActivity } from "../../src/engine/knockout/ghost.ts";
import { noopActivity } from "../../src/engine/knockout/activity.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import { makeDeps, makeTestChecker, fixtureBlocked, fixturePrompts } from "./helpers.ts";

const MODES = ["classic", "random"] as const;

function setup(mode: string, n = 3, settings: Record<string, unknown> = {}) {
  const { deps, clock } = makeDeps(7);
  const room = new Room({
    code: "ABCD",
    deps,
    checker: makeTestChecker(),
    bank: createPromptBank(fixturePrompts),
    blockedNames: fixtureBlocked,
    modes: [classicMode, randomMode, everyoneMode],
    activities: [ghostActivity, noopActivity],
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < n; i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode, band: "beginner", timerStyle: "visible", turnTime: 60, startLives: 3, maxLives: 3, ...settings });
  assert.deepEqual(room.start(), { ok: true });
  return { room, clock, ids };
}

type TurnView = { current: PlayerId; skipped: { pid: PlayerId; n: number } | null };
const view = (room: Room) => room.modeView() as TurnView;
const cur = (room: Room) => view(room).current;
const pl = (room: Room, id: PlayerId) => room.players().find((x) => x.id === id)!;
const tokenOf = (ids: PlayerId[], pid: PlayerId) => "tok" + ids.indexOf(pid);
const nameOf = (ids: PlayerId[], pid: PlayerId) => "Player" + ids.indexOf(pid);
const totalLives = (room: Room) => room.players().reduce((s, p) => s + p.lives, 0);

/** A word that answers the current prompt and has not been used. */
function answerFor(room: Room): string {
  const p = room.prompt()!;
  const used = new Set(room.acceptedWords.map((w) => w.word));
  const word = room.checker.examples(p, 50, () => 0.5).find((w) => !used.has(w));
  assert.ok(word, `an answer for ${p.text}`);
  return word!;
}

test("AWAY_MS is 5 seconds", () => {
  assert.equal(AWAY_MS, 5000);
});

for (const mode of MODES) {
  test(`${mode}: an offline student on turn loses a heart after 5 s and the bomb moves on`, async () => {
    const { room, clock } = setup(mode);
    const on = cur(room);
    const dealtBefore = room.prompt();
    room.disconnect(on);
    await clock.advance(4999);
    assert.equal(cur(room), on);
    assert.equal(pl(room, on).lives, 3);
    assert.equal(room.prompt(), dealtBefore);
    await clock.advance(1);
    assert.equal(pl(room, on).lives, 2);
    assert.notEqual(cur(room), on);
    assert.notEqual(room.prompt(), dealtBefore, "a new prompt is dealt");
    assert.ok(room.bombRemaining() > 59_000, "a fresh fuse");
    assert.deepEqual(room.examples, [], "no examples for a skip");
  });

  test(`${mode}: back within 5 s, they keep the turn`, async () => {
    const { room, clock, ids } = setup(mode);
    const on = cur(room);
    room.disconnect(on);
    await clock.advance(4000);
    assert.ok(room.join(tokenOf(ids, on), nameOf(ids, on)).ok);
    await clock.advance(2000);
    assert.equal(cur(room), on);
    assert.equal(pl(room, on).lives, 3);
    assert.equal(totalLives(room), 9);
  });

  test(`${mode}: the bomb reaching an offline student starts the 5 s`, async () => {
    const { room, clock } = setup(mode);
    const on = cur(room);
    const next = room.mode()!.nextUp!(room.context())!;
    room.disconnect(next);
    await clock.advance(10_000);
    assert.equal(pl(room, next).lives, 3, "not on turn: no skip");
    assert.equal(cur(room), on);
    assert.equal(room.submit(on, answerFor(room)).ok, true);
    assert.equal(cur(room), next);
    await clock.advance(4999);
    assert.equal(pl(room, next).lives, 3);
    await clock.advance(1);
    assert.equal(pl(room, next).lives, 2);
    assert.notEqual(cur(room), next);
  });

  test(`${mode}: the fuse runs out first: an ordinary explosion`, async () => {
    const { room, clock } = setup(mode, 3, { turnTime: 5 });
    const on = cur(room);
    await clock.advance(2000);
    room.disconnect(on);
    await clock.advance(2999);
    assert.equal(pl(room, on).lives, 3);
    await clock.advance(1);
    assert.equal(pl(room, on).lives, 2);
    assert.ok(room.examples.length > 0, "examples as usual");
    const after = cur(room);
    assert.notEqual(after, on);
    await clock.advance(2001);
    assert.equal(pl(room, on).lives, 2, "no extra heart 5 s after the disconnect");
    assert.equal(totalLives(room), 8);
  });

  test(`${mode}: the wait pauses with the game`, async () => {
    const { room, clock } = setup(mode);
    const on = cur(room);
    room.disconnect(on);
    await clock.advance(3000);
    room.pause();
    await clock.advance(60_000);
    assert.equal(pl(room, on).lives, 3);
    room.resume();
    await clock.advance(1999);
    assert.equal(pl(room, on).lives, 3);
    assert.equal(cur(room), on);
    await clock.advance(1);
    assert.equal(pl(room, on).lives, 2);
    assert.notEqual(cur(room), on);
  });

  test(`${mode}: everyone offline: nobody is skipped`, async () => {
    const { room, clock, ids } = setup(mode);
    const on = cur(room);
    for (const id of ids) room.disconnect(id);
    await clock.advance(30_000);
    assert.equal(totalLives(room), 9);
    assert.equal(cur(room), on);
    const other = ids.find((id) => id !== on)!;
    assert.ok(room.join(tokenOf(ids, other), nameOf(ids, other)).ok);
    await clock.advance(4999);
    assert.equal(pl(room, on).lives, 3);
    await clock.advance(1);
    assert.equal(pl(room, on).lives, 2);
  });

  test(`${mode}: out is out: a skip on the last heart knocks out and can end the game`, async () => {
    const { room, clock, ids } = setup(mode, 2, { startLives: 1 });
    const on = cur(room);
    const other = ids.find((id) => id !== on)!;
    room.disconnect(on);
    await clock.advance(5000);
    assert.equal(room.phase, "results");
    assert.deepEqual(room.winners, [other]);
    assert.equal(pl(room, on).alive, false);
    assert.equal(pl(room, on).lives, 0);
    assert.equal(pl(room, on).knockedAt, 1);
  });

  test(`${mode}: a skip knock-out gets its own moment`, async () => {
    const { room, clock } = setup(mode, 3, { startLives: 1 });
    const first = cur(room);
    room.disconnect(first);
    await clock.advance(5000);
    assert.equal(pl(room, first).knockedAt, 1);
    assert.equal(room.phase, "playing");
    const second = cur(room);
    room.disconnect(second);
    await clock.advance(5000);
    assert.equal(pl(room, second).knockedAt, 2);
    assert.equal(room.phase, "results");
  });

  test(`${mode}: the view counts skips`, async () => {
    const { room, clock } = setup(mode);
    assert.equal(view(room).skipped, null);
    const on = cur(room);
    room.disconnect(on);
    await clock.advance(5000);
    assert.deepEqual(view(room).skipped, { pid: on, n: 1 });
    const second = cur(room);
    room.disconnect(second);
    await clock.advance(5000);
    assert.deepEqual(view(room).skipped, { pid: second, n: 2 });
  });

  test(`${mode}: the view keys include skipped and nothing private`, () => {
    const { room } = setup(mode);
    assert.deepEqual(Object.keys(view(room)).sort(), ["bombEndsAt", "current", "lastWord", "seats", "skipped", "timerStyle"]);
  });

  test(`${mode}: a new game clears the skip count and the wait`, async () => {
    const { room, clock, ids } = setup(mode);
    const on = cur(room);
    room.disconnect(on);
    await clock.advance(5000);
    room.endGame();
    room.playAgain();
    assert.ok(room.join(tokenOf(ids, on), nameOf(ids, on)).ok);
    assert.deepEqual(room.start(), { ok: true });
    assert.equal(view(room).skipped, null);
    await clock.advance(10_000);
    assert.equal(totalLives(room), 9);
  });

  test(`${mode}: the host ending the game stops the wait`, async () => {
    const { room, clock } = setup(mode);
    const on = cur(room);
    room.disconnect(on);
    await clock.advance(1000);
    room.endGame();
    await clock.advance(10_000);
    assert.equal(pl(room, on).lives, 3);
  });

  test(`${mode}: kicking the offline student on turn stops their wait`, async () => {
    const { room, clock, ids } = setup(mode);
    const on = cur(room);
    room.disconnect(on);
    await clock.advance(1000);
    room.kick(on);
    const next = cur(room);
    await clock.advance(10_000);
    assert.equal(totalLives(room), 6);
    assert.equal(cur(room), next);
    assert.ok(ids.includes(next));
  });
}

test("Everyone at once ignores offline students", async () => {
  const { room, clock, ids } = setup("everyone", 3, { roundTime: 15 });
  room.disconnect(ids[0]);
  await clock.advance(6000);
  assert.equal(totalLives(room), 9);
  assert.equal(room.phase, "playing");
});
