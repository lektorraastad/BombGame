import { test } from "node:test";
import assert from "node:assert/strict";
import { Room, AWAY_MS } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import type { CountEvent } from "../../src/engine/counting.ts";
import type { GameMode } from "../../src/engine/modes/mode.ts";
import { classicMode, randomMode } from "../../src/engine/modes/classic.ts";
import { everyoneMode } from "../../src/engine/modes/everyone.ts";
import { ghostActivity } from "../../src/engine/knockout/ghost.ts";
import { noopActivity } from "../../src/engine/knockout/activity.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import { makeDeps, makeTestChecker, fixtureBlocked, fixturePrompts } from "./helpers.ts";

/** Classic, but it asks the room not to count the prompts it deals. */
const uncountedMode: GameMode = {
  ...classicMode,
  id: "uncounted",
  start(ctx) { classicMode.start(ctx); ctx.dontCount(); },
};

const TEST_BASE = { band: "beginner", timerStyle: "visible", turnTime: 12, startLives: 3, maxLives: 3, silentAnswers: false };

/** `base` is what the test sets besides the mode; the default makes the setup "custom", so one test passes `{}`. */
function setup(mode: string, settings: Record<string, unknown> = {}, onCount?: (e: CountEvent) => void, base: Record<string, unknown> = TEST_BASE) {
  const { deps, clock } = makeDeps(7);
  const events: CountEvent[] = [];
  const room = new Room({
    code: "ABCD",
    deps,
    checker: makeTestChecker(),
    bank: createPromptBank(fixturePrompts),
    blockedNames: fixtureBlocked,
    modes: [classicMode, randomMode, everyoneMode, uncountedMode],
    activities: [ghostActivity, noopActivity],
    onCount: onCount ?? ((e) => { events.push(e); }),
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < 4; i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode, ...base, ...settings });
  assert.deepEqual(room.start(), { ok: true });
  return { room, clock, ids, events };
}

const cur = (room: Room) => (room.modeView() as { current: PlayerId }).current;
const tokenOf = (ids: PlayerId[], pid: PlayerId) => "tok" + ids.indexOf(pid);
const prompts = (events: CountEvent[]) => events.filter((e) => e.kind === "prompt") as Extract<CountEvent, { kind: "prompt" }>[];

/** Words that answer the current prompt and have not been accepted yet. */
function answers(room: Room, n = 1): string[] {
  const used = new Set(room.acceptedWords.map((w) => w.word));
  const found = room.checker.examples(room.prompt()!, 50, () => 0.5).filter((w) => !used.has(w));
  assert.ok(found.length >= n, "enough answers");
  return found.slice(0, n);
}

test("game-start is emitted once, with mode, setup and player count", () => {
  const { events } = setup("classic", {}, undefined, {});
  assert.deepEqual(events.filter((e) => e.kind === "game-start"), [{ kind: "game-start", mode: "classic", setup: "normal", players: 4 }]);
  assert.equal(events[0].kind, "game-start");
  const r = setup("random");
  assert.equal((r.events[0] as { mode: string }).mode, "random");
});

test("an accepted turn word reports the prompt and the word", async () => {
  const { room, clock, events } = setup("classic");
  const asked = room.prompt()!;
  await clock.advance(3000);
  const [w] = answers(room);
  assert.deepEqual(room.submit(cur(room), w), { ok: true, kind: "turn" });
  const p = prompts(events);
  assert.equal(p.length, 1);
  assert.equal(p[0].outcome, "accepted");
  assert.equal(p[0].upMs, 3000);
  assert.equal(p[0].prompt.text, asked.text);
  assert.deepEqual(events.filter((e) => e.kind === "word"), [{ kind: "word", word: w, turn: true, known: true }]);
});

test("an explosion after 12 s reports exploded, and a pause is left out", async () => {
  const { room, clock, events } = setup("classic");
  await clock.advance(4000);
  room.pause();
  await clock.advance(5000);
  room.resume();
  await clock.advance(8000);
  const p = prompts(events);
  assert.equal(p.length, 1);
  assert.equal(p[0].outcome, "exploded");
  assert.equal(p[0].upMs, 12000);
});

test("the host's skip reports skipped", async () => {
  const { room, clock, events } = setup("classic");
  await clock.advance(2000);
  room.skipPrompt();
  const p = prompts(events);
  assert.equal(p.length, 1);
  assert.equal(p[0].outcome, "skipped");
  assert.equal(p[0].upMs, 2000);
});

test("the offline skip, a kick and End game report no prompt", async () => {
  const a = setup("classic");
  a.room.disconnect(cur(a.room));
  await a.clock.advance(AWAY_MS);
  assert.equal(prompts(a.events).length, 0);

  const b = setup("classic");
  b.room.kick(cur(b.room));
  assert.equal(prompts(b.events).length, 0);

  const c = setup("classic");
  c.room.endGame();
  assert.equal(prompts(c.events).length, 0);
});

test("refusedTries is exact for each refusal reason, and resets for the next prompt", () => {
  const { room, ids, events } = setup("classic");
  const on = cur(room);
  const other = ids.find((i) => i !== on)!;
  const bad = (text: string) => !room.checker.matches(room.prompt()!, text);
  assert.equal(room.submit(on, "zzzzq").ok, false); // not-a-word
  assert.equal(room.submit(on, "damn").ok, false); // blocked
  const miss = ["there", "mouse", "king", "banana"].find(bad)!;
  assert.deepEqual(room.submit(on, miss), { ok: false, reason: "doesnt-match" });
  room.submit(other, "zzzzq"); // not on turn
  room.submit(other, "damn");
  const [w] = answers(room);
  room.submit(on, w);
  assert.equal(prompts(events)[0].refusedTries, 3);
  // next prompt: the next student answers at once
  const [w2] = answers(room);
  room.submit(cur(room), w2);
  assert.equal(prompts(events)[1].refusedTries, 0);
});

test("a used word counts as a refused try", () => {
  const { room, events } = setup("classic");
  const [w] = answers(room);
  room.submit(cur(room), w);
  // find a later prompt that the same word fits
  let tries = 0;
  while (!room.checker.matches(room.prompt()!, w) && tries++ < 30) room.skipPrompt();
  assert.ok(room.checker.matches(room.prompt()!, w), "a prompt the used word fits came up");
  const before = prompts(events).length;
  assert.deepEqual(room.submit(cur(room), w), { ok: false, reason: "used" });
  const [w2] = answers(room);
  room.submit(cur(room), w2);
  assert.equal(prompts(events)[before].refusedTries, 1);
});

test("silent answers: able counts waiting students, did counts distinct students", () => {
  const { room, ids, events } = setup("classic", { silentAnswers: true });
  const on = cur(room);
  const waiting = ids.filter((i) => i !== on);
  room.disconnect(waiting[2]);
  const [w1, w2, w3] = answers(room, 3);
  assert.deepEqual(room.submit(waiting[0], w1), { ok: true, kind: "silent" });
  assert.deepEqual(room.submit(waiting[0], w2), { ok: true, kind: "silent" });
  assert.deepEqual(room.submit(waiting[1], w3), { ok: true, kind: "silent" });
  room.submit(on, answers(room, 4)[3]);
  const p = prompts(events)[0];
  assert.deepEqual(p.silent, { able: 2, did: 2 });
  const words = events.filter((e) => e.kind === "word") as { turn: boolean }[];
  assert.equal(words.filter((x) => x.turn).length, 1);
  assert.equal(words.length, 4);
});

test("silent answers off: able is 0", () => {
  const { room, events } = setup("classic", { silentAnswers: false });
  room.submit(cur(room), answers(room)[0]);
  assert.deepEqual(prompts(events)[0].silent, { able: 0, did: 0 });
});

test("ghosts: able counts connected knocked-out students, did counts distinct ghosts", async () => {
  const { room, clock, ids, events } = setup("classic", { startLives: 1, maxLives: 3, comeback: false });
  await clock.advance(12000); // first student is out
  const out = ids.filter((i) => room.players().find((p) => p.id === i)!.alive === false);
  assert.equal(out.length, 1);
  const [g1, g2] = answers(room, 2);
  assert.deepEqual(room.submit(out[0], g1), { ok: true, kind: "ghost" });
  assert.deepEqual(room.submit(out[0], g2), { ok: true, kind: "ghost" });
  room.submit(cur(room), answers(room)[0]);
  const p = prompts(events);
  assert.equal(p[0].ghost.able, 0);
  assert.deepEqual(p[1].ghost, { able: 1, did: 1 });
  const words = events.filter((e) => e.kind === "word") as { turn: boolean }[];
  assert.equal(words.filter((w) => !w.turn).length, 2);
});

test("ghosts: able is 0 with Just watch", async () => {
  const { room, clock, events } = setup("classic", { startLives: 1, maxLives: 3, knockout: "none" });
  await clock.advance(12000);
  room.submit(cur(room), answers(room)[0]);
  assert.equal(prompts(events)[1].ghost.able, 0);
});

test("a refused word of 3+ plain letters is reported with whether it fits", () => {
  const { room, events } = setup("classic");
  const on = cur(room);
  const p = room.prompt()!;
  const fits = p.type === "starts" ? p.text + "qzx" : p.type === "ends" ? "qzx" + p.text : "qz" + p.text;
  const misses = p.text === "zq" ? "qqq" : "qqq";
  assert.equal(room.submit(on, fits).ok, false);
  assert.equal(room.submit(on, misses).ok, false);
  assert.equal(room.submit(on, "ab").ok, false);
  assert.equal(room.submit(on, "don't").ok, false);
  assert.equal(room.submit(on, "damn").ok, false);
  assert.deepEqual(events.filter((e) => e.kind === "refused"), [
    { kind: "refused", word: fits, fits: true },
    { kind: "refused", word: misses, fits: false },
  ]);
});

test("a prompt the mode asked not to count reports no prompt", async () => {
  const { room, events } = setup("uncounted");
  room.submit(cur(room), answers(room)[0]);
  assert.equal(prompts(events).length, 0);
  // the next prompt is counted again
  room.submit(cur(room), answers(room)[0]);
  assert.equal(prompts(events).length, 1);
});

test("Everyone at once reports only its start (for the games per week), never what is typed or how it ends", async () => {
  const { room, clock, events } = setup("everyone");
  room.submit(room.players()[0].id, answers(room)[0]);
  room.submit(room.players()[1].id, "zzzzq");
  await clock.advance(120_000);
  room.endGame();
  assert.deepEqual(events, [{ kind: "game-start", mode: "everyone", setup: "custom", players: 4 }]);
});

test("a counting bug at the start of Everyone at once never breaks the game", async () => {
  const { room, clock } = setup("everyone", {}, () => { throw new Error("boom"); });
  assert.equal(room.phase, "playing");
  assert.equal(room.submit(room.players()[0].id, answers(room)[0]).ok, true, "answers still go in");
  await clock.advance(30_000);
  room.endGame();
  assert.equal(room.phase, "results");
});

test("game-end comes after the last prompt, without the pauses", async () => {
  const { room, clock, ids, events } = setup("classic", { startLives: 1, maxLives: 3, knockout: "none" });
  await clock.advance(2000);
  room.pause();
  await clock.advance(5000);
  room.resume();
  await clock.advance(10000); // bomb 1 goes off (12 s of play)
  await clock.advance(12000);
  await clock.advance(12000); // three out, the fourth wins
  assert.equal(room.phase, "results");
  const last = events[events.length - 1] as { kind: string; winner: boolean; lengthMs: number };
  assert.equal(last.kind, "game-end");
  assert.equal(last.winner, true);
  assert.equal(last.lengthMs, 36000);
  assert.equal(events.filter((e) => e.kind === "game-end").length, 1);
  assert.equal(prompts(events).length, 3);
  void ids;
});

test("End game reports winner false", async () => {
  const { room, clock, events } = setup("classic");
  await clock.advance(1500);
  room.endGame();
  const last = events[events.length - 1];
  assert.deepEqual(last, { kind: "game-end", winner: false, lengthMs: 1500 });
});

test("a counting bug never breaks the game", () => {
  const { room } = setup("classic", {}, () => { throw new Error("boom"); });
  assert.deepEqual(room.submit(cur(room), answers(room)[0]), { ok: true, kind: "turn" });
  room.endGame();
  assert.equal(room.phase, "results");
});

test("game-start counts only players connected at the start", () => {
  const { deps } = makeDeps(7);
  const events: CountEvent[] = [];
  const room = new Room({
    code: "ABCD", deps, checker: makeTestChecker(), bank: createPromptBank(fixturePrompts), blockedNames: fixtureBlocked,
    modes: [classicMode], activities: [ghostActivity, noopActivity], onCount: (e) => { events.push(e); },
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < 5; i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.disconnect(ids[4]);
  room.updateSettings({ mode: "classic", ...TEST_BASE });
  assert.deepEqual(room.start(), { ok: true });
  const start = events.find((e) => e.kind === "game-start") as Extract<CountEvent, { kind: "game-start" }>;
  assert.equal(start.players, 4);
});
