import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { classicMode, randomMode } from "../../src/engine/modes/classic.ts";
import { everyoneMode } from "../../src/engine/modes/everyone.ts";
import { ghostActivity } from "../../src/engine/knockout/ghost.ts";
import { noopActivity } from "../../src/engine/knockout/activity.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import type { CountEvent } from "../../src/engine/counting.ts";
import { makeDeps, makeTestChecker, fixtureBlocked, fixturePrompts } from "./helpers.ts";

const MODES = ["classic", "random"] as const;

function setup(mode: string, n = 3, settings: Record<string, unknown> = {}) {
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
    onCount: (e) => { events.push(e); },
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < n; i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode, timerStyle: "visible", turnTime: 60, startLives: 3, maxLives: 3, ...settings });
  assert.deepEqual(room.start(), { ok: true });
  return { room, clock, ids, events };
}

const cur = (room: Room) => (room.modeView() as { current: PlayerId }).current;
const pl = (room: Room, id: PlayerId) => room.players().find((x) => x.id === id)!;
const alive = (room: Room) => room.players().filter((p) => p.alive);

/** A word that answers the current prompt and has not been used (optionally containing `ch`). */
function answerFor(room: Room, ch = ""): string {
  const p = room.prompt()!;
  const used = new Set(room.acceptedWords.map((w) => w.word));
  const word = room.checker.examples(p, 80, () => 0.5).find((w) => !used.has(w) && w.includes(ch));
  assert.ok(word, `an answer for ${p.text}`);
  return word!;
}

/** Lets fuses run out until the game is over (at most 60 explosions). */
async function playOut(room: Room, clock: { advance(ms: number): Promise<void> }) {
  for (let i = 0; i < 60 && room.phase !== "results"; i++) await clock.advance(61_000);
  assert.equal(room.phase, "results");
}

for (const mode of MODES) {
  test(`${mode}: startSuddenDeath turns it on; everyone alive drops to one heart, one heart stays one`, async () => {
    const { room, clock, ids } = setup(mode, 4);
    // One player loses a heart to an explosion first: 2 hearts, the others 3.
    const first = cur(room);
    await clock.advance(61_000);
    assert.equal(pl(room, first).lives, 2);
    pl(room, ids.find((id) => id !== first)!).lives = 1;
    assert.equal(room.suddenDeath(), "off");
    assert.deepEqual(room.startSuddenDeath(), { ok: true });
    assert.equal(room.suddenDeath(), "on");
    for (const p of alive(room)) assert.equal(p.lives, 1, p.nickname);
  });

  test(`${mode}: refuses outside a running game`, async () => {
    const { room, clock } = setup(mode, 2);
    room.endGame();
    assert.deepEqual(room.startSuddenDeath(), { ok: false, reason: "not-running" });
    room.playAgain();
    assert.deepEqual(room.startSuddenDeath(), { ok: false, reason: "not-running" });
    assert.equal(room.suddenDeath(), "off");
    void clock;
  });

  test(`${mode}: refuses a second press, also while waiting`, () => {
    const { room } = setup(mode);
    assert.deepEqual(room.startSuddenDeath(), { ok: true });
    assert.deepEqual(room.startSuddenDeath(), { ok: false, reason: "already-on" });
    const again = setup(mode);
    again.room.pause();
    assert.deepEqual(again.room.startSuddenDeath(), { ok: true });
    assert.equal(again.room.suddenDeath(), "waiting");
    assert.deepEqual(again.room.startSuddenDeath(), { ok: false, reason: "already-on" });
  });

  test(`${mode}: pressed while paused, it waits for Resume`, () => {
    const { room } = setup(mode);
    const prompt = room.prompt();
    room.pause();
    assert.deepEqual(room.startSuddenDeath(), { ok: true });
    assert.equal(room.suddenDeath(), "waiting");
    for (const p of alive(room)) assert.equal(p.lives, 3);
    assert.equal(room.prompt(), prompt);
    room.resume();
    assert.equal(room.suddenDeath(), "on");
    for (const p of alive(room)) assert.equal(p.lives, 1);
    assert.ok(room.prompt()!.common >= 15, "new, very easy letters");
    assert.ok(room.bombRemaining() > 0, "a fuse is armed");
  });

  test(`${mode}: waiting, then End game: no winner and nothing throws`, () => {
    const { room } = setup(mode);
    room.pause();
    room.startSuddenDeath();
    room.endGame();
    assert.equal(room.phase, "results");
    assert.deepEqual(room.winners, []);
    room.resume(); // does nothing in results
    assert.equal(room.phase, "results");
  });

  test(`${mode}: deals very easy letters only`, () => {
    const { room } = setup(mode, 3, { band: "hard" });
    room.startSuddenDeath();
    for (let i = 0; i < 20; i++) {
      assert.ok(room.prompt()!.common >= 15, `${room.prompt()!.text} is very easy`);
      room.skipPrompt();
    }
  });

  test(`${mode}: a finished bonus alphabet pays no heart`, () => {
    const { room } = setup(mode, 3, { bonusAlphabet: true, bonusLetters: ["a"] });
    room.startSuddenDeath();
    const on = cur(room);
    assert.equal(room.submit(on, answerFor(room, "a")).ok, true);
    assert.equal(pl(room, on).lives, 1);
  });

  test(`${mode}: no example answers after an explosion`, async () => {
    const { room, clock } = setup(mode, 4, { exampleAnswers: true });
    room.startSuddenDeath();
    await clock.advance(61_000);
    assert.deepEqual(room.examples, []);
    assert.equal(room.examplesPrompt, null);
  });

  test(`${mode}: nothing is counted after the start, and the end is a game without a winner`, async () => {
    const { room, clock, events } = setup(mode, 4);
    const on = cur(room);
    assert.equal(room.submit(on, answerFor(room)).ok, true);
    const before = events.length;
    assert.ok(before > 0, "the normal part reports");
    room.startSuddenDeath();
    assert.equal(room.submit(cur(room), "zzzqx").ok, false);
    assert.equal(room.submit(cur(room), answerFor(room)).ok, true);
    await playOut(room, clock);
    assert.equal(room.winners.length, 1);
    const after = events.slice(before);
    assert.equal(after.length, 1, JSON.stringify(after));
    assert.equal(after[0].kind, "game-end");
    assert.equal((after[0] as { winner: boolean }).winner, false);
  });

  test(`${mode}: Play again starts a normal game with the same settings`, async () => {
    const { room, clock } = setup(mode, 3);
    const settings = structuredClone(room.settings);
    room.startSuddenDeath();
    await playOut(room, clock);
    room.playAgain();
    assert.deepEqual(room.start(), { ok: true });
    assert.equal(room.suddenDeath(), "off");
    for (const p of alive(room)) assert.equal(p.lives, 3);
    assert.deepEqual(room.settings, settings);
  });
}

test("everyone at once: refused, and it stays off", () => {
  const { room } = setup("everyone", 3);
  assert.deepEqual(room.startSuddenDeath(), { ok: false, reason: "not-allowed" });
  assert.equal(room.suddenDeath(), "off");
});

test("no game yet: off and refused", () => {
  const { deps } = makeDeps(1);
  const room = new Room({ code: "ABCD", deps, checker: makeTestChecker(), bank: createPromptBank(fixturePrompts), blockedNames: [], modes: [classicMode] });
  assert.equal(room.suddenDeath(), "off");
  assert.deepEqual(room.startSuddenDeath(), { ok: false, reason: "not-running" });
});

// ---- Task 2: the fuses, and no comebacks ----

import { projectorView } from "../../src/engine/views.ts";

const STYLES = [
  { name: "visible countdown", settings: { timerStyle: "visible", turnTime: 12 } },
  { name: "hidden fuse", settings: { timerStyle: "hidden", fuseMin: 10, fuseMax: 30, minTurn: 8 } },
] as const;

const between = (ms: number, lo: number, hi: number, what: string) =>
  assert.ok(ms >= lo && ms <= hi, `${what}: ${ms} should be ${lo} to ${hi}`);

for (const mode of MODES) {
  for (const style of STYLES) {
    const label = `${mode}, ${style.name}`;

    test(`${label}: the start keeps the holder and arms a hidden fuse of 7 to 11 s`, () => {
      const { room } = setup(mode, 4, style.settings);
      const holder = cur(room);
      room.startSuddenDeath();
      assert.equal(cur(room), holder);
      assert.equal(room.bombVisible(), false);
      between(room.bombRemaining(), 7000, 11_000, "start fuse");
      assert.equal(projectorView(room).bombRemainingMs, undefined);
      assert.equal(room.modeView()!.bombEndsAt, undefined);
    });

    test(`${label}: after an explosion, the next student gets a hidden fuse of 5.5 to 9.5 s`, async () => {
      const { room, clock } = setup(mode, 4, style.settings);
      room.startSuddenDeath();
      const holder = cur(room);
      await clock.advance(room.bombRemaining());
      assert.equal(pl(room, holder).alive, false);
      assert.notEqual(cur(room), holder);
      assert.equal(room.bombVisible(), false);
      between(room.bombRemaining(), 5500, 9500, "fuse after an explosion");
    });

    test(`${label}: a correct word tops the fuse up to 4 s, and never down`, async () => {
      const { room, clock } = setup(mode, 4, style.settings);
      room.startSuddenDeath();
      await clock.advance(room.bombRemaining() - 2000);
      assert.equal(room.submit(cur(room), answerFor(room)).ok, true);
      assert.equal(room.bombRemaining(), 4000);
      assert.equal(room.bombVisible(), false, "never a visible countdown");
      assert.equal(projectorView(room).bombRemainingMs, undefined);
      assert.equal(room.modeView()!.bombEndsAt, undefined);
      // With more than 4 s left, a word leaves the fuse alone.
      const fresh = setup(mode, 4, style.settings);
      fresh.room.startSuddenDeath();
      await fresh.clock.advance(fresh.room.bombRemaining() - 6000);
      assert.equal(fresh.room.submit(cur(fresh.room), answerFor(fresh.room)).ok, true);
      assert.equal(fresh.room.bombRemaining(), 6000);
    });

    test(`${label}: Skip letters gives a fresh 4 to 8 s fuse`, () => {
      const { room } = setup(mode, 4, style.settings);
      room.startSuddenDeath();
      room.skipPrompt();
      assert.equal(room.bombVisible(), false);
      between(room.bombRemaining(), 4000, 8000, "fuse after a skip");
    });
  }

  test(`${mode}: a kick of the holder gives the next student a fresh 4 to 8 s fuse`, () => {
    const { room } = setup(mode, 4);
    room.startSuddenDeath();
    room.kick(cur(room));
    between(room.bombRemaining(), 4000, 8000, "fuse after a kick");
  });

  test(`${mode}: offline on turn: skipped after AWAY_MS, out, and the next student gets a 4 to 8 s fuse`, async () => {
    const { room, clock } = setup(mode, 4);
    room.startSuddenDeath();
    const holder = cur(room);
    room.disconnect(holder);
    await clock.advance(5000);
    assert.equal(pl(room, holder).alive, false, "one heart: out");
    assert.notEqual(cur(room), holder);
    between(room.bombRemaining(), 4000, 8000, "fuse after an offline skip");
  });

  test(`${mode}: ghosts get points but never come back`, async () => {
    const { room, clock } = setup(mode, 5, { comeback: true, comebackStreak: 2, knockout: "ghost" });
    const ghost = cur(room);
    pl(room, ghost).lives = 1;
    await clock.advance(61_000);
    assert.equal(pl(room, ghost).alive, false);
    room.startSuddenDeath();
    assert.equal((room.activityView(ghost) as { comebackAvailable: boolean }).comebackAvailable, false);
    const ghostWord = () => {
      const own = new Set(room.ghostWordsOf(ghost));
      const w = room.checker.examples(room.prompt()!, 80, () => 0.5).find((x) => !own.has(x));
      assert.ok(w);
      return w!;
    };
    const points = pl(room, ghost).ghostPoints;
    assert.equal(room.submit(ghost, ghostWord()).ok, true);
    assert.equal(room.submit(cur(room), answerFor(room)).ok, true);
    assert.equal(room.submit(ghost, ghostWord()).ok, true);
    assert.equal(pl(room, ghost).alive, false, "no comeback");
    assert.equal(pl(room, ghost).ghostPoints, points + 2);
  });
}
