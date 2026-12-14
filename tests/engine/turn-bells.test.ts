// The sound upgrade's two waits: the first turn starts on the game start's bell, and the first
// Sudden death turn on the Sudden death bell (docs/sounds/handover.md). The engine holds the turn;
// every screen sees the same wait, whatever the projector's sound does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { classicMode, randomMode } from "../../src/engine/modes/classic.ts";
import { everyoneMode } from "../../src/engine/modes/everyone.ts";
import { ghostActivity } from "../../src/engine/knockout/ghost.ts";
import { noopActivity } from "../../src/engine/knockout/activity.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import { TURN_BELLS, NO_BELLS } from "../../src/engine/bells.ts";
import { SUDDEN_FUSE_MAX_MS, SUDDEN_FUSE_MIN_MS, SUDDEN_START_FREEZE_MS } from "../../src/engine/sudden-death.ts";
import { projectorView, playerView } from "../../src/engine/views.ts";
import type { CountEvent } from "../../src/engine/counting.ts";
import { makeDeps, makeTestChecker, fixtureBlocked, fixturePrompts } from "./helpers.ts";

function setup(mode: string, opts: { n?: number; settings?: Record<string, unknown>; bells?: typeof TURN_BELLS } = {}) {
  const { deps, clock } = makeDeps(7);
  const events: CountEvent[] = [];
  const room = new Room({
    code: "ABCD",
    deps,
    checker: makeTestChecker(),
    bank: createPromptBank(fixturePrompts),
    blockedNames: fixtureBlocked,
    modes: [classicMode, randomMode, everyoneMode],
    activities: [ghostActivity, noopActivity],
    bells: opts.bells ?? TURN_BELLS,
    onCount: (e) => { events.push(e); },
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < (opts.n ?? 3); i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode, timerStyle: "visible", turnTime: 20, startLives: 3, maxLives: 3, ...(opts.settings ?? {}) });
  return { room, clock, ids, events };
}

const cur = (room: Room) => (room.modeView() as { current: PlayerId }).current;

/** A word that answers the dealt prompt (read from the mode's context, so it works while held). */
function answerFor(room: Room): string {
  const p = room.context().prompt()!;
  const used = new Set(room.acceptedWords.map((w) => w.word));
  const word = room.checker.examples(p, 80, () => 0.5).find((w) => !used.has(w));
  assert.ok(word, `an answer for ${p.text}`);
  return word!;
}

test("the bells are the handover's numbers", () => {
  assert.deepEqual(TURN_BELLS, { startMs: 1320, suddenMs: 1830 });
  assert.deepEqual(NO_BELLS, { startMs: 0, suddenMs: 0 });
});

test("without bells (the engine's default) the first turn starts at once, as before", () => {
  const { deps } = makeDeps(7);
  const room = new Room({ code: "ABCD", deps, checker: makeTestChecker(), bank: createPromptBank(fixturePrompts), blockedNames: fixtureBlocked, modes: [classicMode] });
  room.join("a", "Anna");
  room.join("b", "Bjorn");
  room.updateSettings({ mode: "classic", timerStyle: "visible", turnTime: 20 });
  room.start();
  assert.ok(room.prompt(), "letters at once");
  assert.equal(room.startsInMs(), null);
  assert.equal(room.bombRemaining(), 20_000);
});

for (const mode of ["classic", "random"]) {
  test(`${mode}: the first turn waits for the game start's bell; the arrow (current) is there at once`, async () => {
    const { room, clock, ids } = setup(mode);
    assert.deepEqual(room.start(), { ok: true });
    assert.equal(room.phase, "playing");
    const starter = cur(room);
    assert.ok(ids.includes(starter), "who starts is known at once");
    assert.equal(room.startsInMs(), 1320);
    assert.equal(room.prompt(), null, "no letters before the bell");
    assert.equal(room.bombVisible(), false, "no countdown before the bell");
    assert.equal(room.isOn(starter), false, "the box opens with the bell");
    assert.deepEqual(room.submit(starter, answerFor(room)), { ok: false, reason: "not-your-turn" });

    const v = projectorView(room);
    assert.equal(v.startsInMs, 1320);
    assert.equal(v.prompt, null);
    assert.equal(v.bombRemainingMs, undefined);
    const pv = playerView(room, starter)!;
    assert.equal(pv.me.isOn, false);
    assert.equal(pv.me.canAnswerSilently, false);

    await clock.advance(1000);
    assert.equal(room.startsInMs(), 320);
    await clock.advance(320);
    assert.equal(room.startsInMs(), null);
    assert.ok(room.prompt(), "letters on the bell");
    assert.equal(cur(room), starter, "the same student starts");
    assert.equal(room.isOn(starter), true);
    assert.equal(room.bombVisible(), true);
    assert.equal(room.bombRemaining(), 20_000, "the whole turn, from the bell");
    assert.equal(projectorView(room).startsInMs, undefined);
    assert.deepEqual(room.submit(starter, answerFor(room)), { ok: true, kind: "turn" });
  });
}

test("a hidden fuse: the whole fuse starts on the bell, and no explosion comes early", async () => {
  const { room, clock } = setup("classic", { settings: { timerStyle: "hidden", fuseMin: 10, fuseMax: 10 } });
  room.start();
  await clock.advance(1320);
  assert.equal(room.bombRemaining(), 10_000);
  await clock.advance(9_999);
  assert.ok(room.players().every((p) => p.lives === 3), "nobody has lost a heart yet");
  await clock.advance(1);
  assert.equal(room.players().filter((p) => p.lives === 2).length, 1);
});

test("everyone at once: the first round waits for the bell too", async () => {
  const { room, clock, ids } = setup("everyone", { settings: { roundTime: 20 } });
  room.start();
  assert.equal(room.prompt(), null);
  assert.equal(room.startsInMs(), 1320);
  assert.deepEqual(room.submit(ids[0], answerFor(room)), { ok: false, reason: "not-your-turn" });
  await clock.advance(1320);
  assert.ok(room.prompt());
  assert.equal(room.bombRemaining(), 20_000);
  assert.deepEqual(room.submit(ids[0], answerFor(room)), { ok: true, kind: "turn" });
});

test("silent answers, ghost answers and typing wait for the bell too", async () => {
  const { room, clock, ids } = setup("classic", { settings: { silentAnswers: true, liveTyping: true } });
  room.start();
  const other = ids.find((id) => id !== cur(room))!;
  assert.deepEqual(room.submit(other, answerFor(room)), { ok: false, reason: "not-your-turn" });
  room.typing(cur(room), "abc");
  assert.equal(room.typingOf(cur(room)), undefined);
  await clock.advance(1320);
  assert.deepEqual(room.submit(other, answerFor(room)), { ok: true, kind: "silent" });
});

test("Pause during the wait freezes it; Resume carries on", async () => {
  const { room, clock } = setup("classic");
  room.start();
  await clock.advance(500);
  room.pause();
  await clock.advance(10_000);
  assert.equal(room.startsInMs(), 820, "frozen");
  assert.equal(room.prompt(), null);
  room.resume();
  await clock.advance(819);
  assert.equal(room.prompt(), null);
  await clock.advance(1);
  assert.ok(room.prompt());
  assert.equal(room.bombRemaining(), 20_000);
});

test("End game during the wait: no turn ever starts", async () => {
  const { room, clock } = setup("classic");
  room.start();
  room.endGame();
  assert.equal(room.phase, "results");
  assert.equal(room.startsInMs(), null);
  await clock.advance(5_000);
  assert.equal(room.phase, "results");
  assert.equal(room.bombRemaining(), 0);
});

test("Play again starts a new game with the same wait", async () => {
  const { room, clock } = setup("classic");
  room.start();
  room.endGame();
  room.playAgain();
  room.start();
  assert.equal(room.startsInMs(), 1320);
  assert.equal(room.prompt(), null);
  await clock.advance(1320);
  assert.ok(room.prompt());
});

test("a student offline at the start is only waited for from the bell", async () => {
  const { room, clock } = setup("classic");
  room.start();
  const starter = cur(room);
  room.disconnect(starter);
  await clock.advance(1320 + 4_999);
  assert.equal(room.players().find((p) => p.id === starter)!.lives, 3, "the 5 s wait starts with the bell");
  await clock.advance(1);
  assert.equal(room.players().find((p) => p.id === starter)!.lives, 2);
});

test("a kicked starter during the wait: the next student starts on the same bell", async () => {
  const { room, clock, ids } = setup("classic", { n: 3 });
  room.start();
  const starter = cur(room);
  room.kick(starter);
  assert.notEqual(cur(room), starter);
  assert.ok(ids.includes(cur(room)));
  assert.equal(room.prompt(), null);
  assert.equal(room.startsInMs(), 1320);
  await clock.advance(1320);
  assert.ok(room.prompt());
  assert.equal(room.bombRemaining(), 20_000);
});

test("a prompt's counted time starts on the bell", async () => {
  const { room, clock, events } = setup("classic", { n: 4 });
  room.start();
  await clock.advance(1320 + 2_000);
  room.submit(cur(room), answerFor(room));
  const p = events.find((e) => e.kind === "prompt");
  assert.ok(p && p.kind === "prompt");
  assert.equal(p.upMs, 2_000);
});

for (const mode of ["classic", "random"]) {
  test(`${mode}: Sudden death waits for its bell; everyone drops to one heart at once; the total stays as today`, async () => {
    const { room, clock } = setup(mode, { n: 4 });
    room.start();
    await clock.advance(1320);
    const holder = cur(room);
    assert.deepEqual(room.startSuddenDeath(), { ok: true });
    assert.ok(room.players().every((p) => p.lives === 1), "one heart each at once");
    assert.equal(room.startsInMs(), 1830);
    assert.equal(room.prompt(), null, "the new letters come with the bell");
    assert.equal(room.isOn(holder), false);
    assert.deepEqual(room.submit(holder, answerFor(room)), { ok: false, reason: "not-your-turn" });
    await clock.advance(1830);
    assert.equal(room.startsInMs(), null);
    assert.ok(room.prompt());
    assert.equal(cur(room), holder, "the holder keeps the bomb");
    // Today: the fuse plus 3 s for the announcement, from the press. Now 1.83 s of it is the wait.
    const left = room.bombRemaining();
    const extra = SUDDEN_START_FREEZE_MS - 1830;
    assert.ok(left >= SUDDEN_FUSE_MIN_MS + extra && left <= SUDDEN_FUSE_MAX_MS + extra, `fuse ${left}`);
    assert.equal(room.bombVisible(), false);
  });
}

test("Sudden death pressed while paused: the wait starts on Resume", async () => {
  const { room, clock } = setup("classic", { n: 4 });
  room.start();
  await clock.advance(1320);
  room.pause();
  room.startSuddenDeath();
  await clock.advance(5_000);
  assert.equal(room.suddenDeath(), "waiting");
  room.resume();
  assert.equal(room.suddenDeath(), "on");
  assert.equal(room.startsInMs(), 1830);
  assert.equal(room.prompt(), null);
  await clock.advance(1830);
  assert.ok(room.prompt());
});

test("Sudden death during the game start's wait: the turn waits for the Sudden death bell", async () => {
  const { room, clock } = setup("classic", { n: 4 });
  room.start();
  await clock.advance(1000);
  room.startSuddenDeath();
  assert.equal(room.startsInMs(), 1830);
  await clock.advance(1829);
  assert.equal(room.prompt(), null);
  await clock.advance(1);
  assert.ok(room.prompt());
});

test("without bells Sudden death keeps today's 3 s extra", () => {
  const { room } = setup("classic", { n: 4, bells: NO_BELLS });
  room.start();
  room.startSuddenDeath();
  const left = room.bombRemaining();
  assert.ok(left >= SUDDEN_FUSE_MIN_MS + SUDDEN_START_FREEZE_MS && left <= SUDDEN_FUSE_MAX_MS + SUDDEN_START_FREEZE_MS);
});
