import { test } from "node:test";
import assert from "node:assert/strict";
import { Room, FINALE_WORDS_STEP_MS, WORDS_STEP_MS } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { classicMode } from "../../src/engine/modes/classic.ts";
import { everyoneMode } from "../../src/engine/modes/everyone.ts";
import { ghostActivity } from "../../src/engine/knockout/ghost.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import type { Prompt } from "../../src/engine/types.ts";
import { placesOf } from "../../src/engine/endgame.ts";
import { projectorView, playerView } from "../../src/engine/views.ts";
import { makeDeps, makeTestChecker, fixtureBlocked } from "./helpers.ts";

const ST: Prompt = { text: "st", type: "contains", count: 480, common: 0 };
const POOL = ["station", "stone", "street", "strong", "story", "stand", "start", "stay", "still", "storm", "last", "best", "post", "first", "most", "fast", "just", "rest", "list"];

type Clock = { advance(ms: number): Promise<void> };

function setup(n: number, mode: "classic" | "everyone", settings: Record<string, unknown> = {}) {
  const { deps, clock } = makeDeps(11);
  const room = new Room({
    code: "ABCD",
    deps,
    checker: makeTestChecker(),
    bank: createPromptBank([ST]),
    blockedNames: fixtureBlocked,
    modes: [mode === "everyone" ? everyoneMode : classicMode],
    activities: [ghostActivity],
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < n; i++) {
    const j = room.join("tok" + i, "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode, startLives: 1, timerStyle: "visible", silentAnswers: true, comeback: false, ...settings });
  assert.deepEqual(room.start(), { ok: true });
  return { room, clock: clock as Clock, ids, words: [...POOL] };
}

const cur = (room: Room) => (room.modeView() as { current: PlayerId }).current;
const alive = (room: Room) => room.context().alive().map((p) => p.id);
const explode = (room: Room, clock: Clock) => clock.advance(room.bombRemaining());

/**
 * Classic: plays until the game ends. Players in `keep` are answered for (so they stay in), the
 * rest are left to explode, in turn order. Returns who was knocked out, in order.
 */
async function playClassic(room: Room, clock: Clock, words: string[], keep: PlayerId[]): Promise<PlayerId[]> {
  const out: PlayerId[] = [];
  while (room.phase === "playing") {
    const c = cur(room);
    const others = alive(room).filter((id) => !keep.includes(id));
    // Keep the last entry of `keep` for the very end: it is the winner.
    const protectedNow = others.length > 0 ? keep : keep.slice(0, 1);
    if (protectedNow.includes(c)) {
      assert.equal(room.submit(c, words.shift()!).ok, true);
    } else {
      await explode(room, clock);
      out.push(c);
    }
  }
  return out;
}

/** Everyone at once: one round where only `answerers` answer; the others lose their life. */
let roundNo = 0;
async function round(room: Room, clock: Clock, answerers: PlayerId[]) {
  const word = POOL[roundNo++ % POOL.length]; // a player may not reuse a word, so each round differs
  for (const id of answerers) assert.equal(room.submit(id, word).ok, true);
  await explode(room, clock);
}

const ids2 = (ps: { id: PlayerId; place: number }[]) => ps.map((p) => [p.id, p.place]);

test("classic: last out is 2nd, the one before is 3rd", async () => {
  const { room, clock, ids, words } = setup(4, "classic");
  const [, , , d] = ids;
  const out = await playClassic(room, clock, words, [d]);
  assert.equal(out.length, 3);
  assert.deepEqual(room.winners, [d]);
  assert.deepEqual(placesOf(room), [
    { id: d, place: 1 },
    { id: out[2], place: 2 },
    { id: out[1], place: 3 },
  ]);
});

test("everyone: same round shares a place, 1,2,2 has no 3rd", async () => {
  const { room, clock, ids } = setup(4, "everyone");
  const [a, b, c, d] = ids;
  await round(room, clock, [b, c, d]); // A out
  await round(room, clock, [d]); // B and C out together
  assert.equal(room.phase, "results");
  assert.deepEqual(placesOf(room), [{ id: d, place: 1 }, { id: b, place: 2 }, { id: c, place: 2 }]);
  assert.ok(!placesOf(room).some((p) => p.id === a));
});

test("shared win pushes places down", async () => {
  const { room, clock, ids } = setup(4, "everyone");
  const [a, b, c, d] = ids;
  await round(room, clock, [b, c, d]); // A out
  await round(room, clock, [c, d]); // B out
  await round(room, clock, []); // C and D out together: shared win
  assert.equal(room.phase, "results");
  assert.deepEqual(room.winners, [c, d]);
  assert.deepEqual(placesOf(room), [{ id: c, place: 1 }, { id: d, place: 1 }, { id: b, place: 3 }]);
  assert.ok(!placesOf(room).some((p) => p.id === a));
});

test("ghost comeback: the later knock-out counts", async () => {
  const { room, clock, ids, words } = setup(5, "classic", { comeback: true, comebackStreak: 2 });
  // The first player to explode becomes a ghost and comes back.
  const a = cur(room);
  await explode(room, clock);
  assert.equal(room.players().find((p) => p.id === a)!.alive, false);
  assert.equal(room.submit(a, "station").ok, true); // ghost answer 1
  const t1 = cur(room);
  assert.equal(room.submit(t1, words.shift()!).ok, true);
  assert.equal(room.submit(a, "stone").ok, true); // ghost answer 2: comes back
  assert.equal(room.players().find((p) => p.id === a)!.alive, true);
  const w = alive(room).find((id) => id !== a)!;
  // Everyone else goes out first, then A is knocked out last.
  const out = await playClassic(room, clock, words, [w, a]);
  assert.equal(out.at(-1), a);
  assert.deepEqual(room.winners, [w]);
  const places = placesOf(room);
  assert.deepEqual(places[0], { id: w, place: 1 });
  assert.deepEqual(places[1], { id: a, place: 2 });
  assert.equal(ids.length, 5);
});

test("a revived player is not placed from a stale knock-out", async () => {
  const { room, clock, ids, words } = setup(5, "classic", { comeback: true, comebackStreak: 2 });
  const a = cur(room);
  await explode(room, clock);
  assert.equal(room.submit(a, "station").ok, true);
  assert.equal(room.submit(cur(room), words.shift()!).ok, true);
  assert.equal(room.submit(a, "stone").ok, true); // comes back
  const me = room.players().find((p) => p.id === a)!;
  assert.equal(me.alive, true);
  assert.equal(me.knockedAt, null, "revive clears the knock-out moment");
  // Even with a stale moment left on a living non-winner, no place comes from it.
  const w = alive(room).find((id) => id !== a)!;
  await playClassic(room, clock, words, [w]);
  assert.deepEqual(room.winners, [w]);
  const late = room.players().find((p) => p.id !== w && p.id !== a && p.role === "player")!;
  late.alive = true;
  assert.ok(late.knockedAt !== null);
  assert.ok(!placesOf(room).some((p) => p.id === late.id));
  assert.equal(ids.length, 5);
});

test("kicked student is skipped and the next moves up", async () => {
  const { room, clock, ids, words } = setup(4, "classic");
  const [, , , d] = ids;
  const out = await playClassic(room, clock, words, [d]);
  room.kick(out[2]); // would have been 2nd
  assert.deepEqual(placesOf(room), [{ id: d, place: 1 }, { id: out[1], place: 2 }, { id: out[0], place: 3 }]);
});

test("host ends early: no places", async () => {
  const { room, clock } = setup(4, "classic");
  await explode(room, clock);
  room.endGame();
  assert.equal(room.phase, "results");
  assert.deepEqual(placesOf(room), []);
});

test("two players: only 1 and 2", async () => {
  const { room, clock, ids, words } = setup(2, "classic");
  const out = await playClassic(room, clock, words, [ids[0]]);
  assert.deepEqual(out, [ids[1]]);
  assert.deepEqual(placesOf(room), [{ id: ids[0], place: 1 }, { id: ids[1], place: 2 }]);
});

test("more than six in the middle drops the lowest group", async () => {
  const { room, clock, ids } = setup(7, "everyone");
  await round(room, clock, ids.slice(5)); // five out together
  await round(room, clock, []); // the last two out together: shared win
  assert.equal(room.phase, "results");
  assert.deepEqual(ids2(placesOf(room)), [[ids[5], 1], [ids[6], 1]]);
});

test("places is in the projector view and a player view, with no points", async () => {
  const { room, clock, ids } = setup(4, "everyone");
  await round(room, clock, [ids[1], ids[2], ids[3]]);
  await round(room, clock, [ids[3]]);
  const expected = placesOf(room);
  assert.equal(expected.length, 3);
  const pv = projectorView(room).results!;
  const lv = playerView(room, ids[0])!.results!;
  for (const r of [pv, lv]) {
    assert.deepEqual(r.places, expected);
    for (const p of r.places) assert.deepEqual(Object.keys(p), ["id", "place"]);
  }
});

test("words step after 21.5 s with places", async () => {
  const { room, clock, ids, words } = setup(2, "classic");
  await playClassic(room, clock, words, [ids[0]]);
  assert.equal(room.phase, "results");
  assert.equal(placesOf(room).length, 2);
  assert.equal(FINALE_WORDS_STEP_MS, 21_500);
  await clock.advance(FINALE_WORDS_STEP_MS - 1);
  assert.equal(room.resultsStep, "awards");
  await clock.advance(1);
  assert.equal(room.resultsStep, "words");
});

test("words step after 11.5 s without places (host ended)", async () => {
  const { room, clock } = setup(2, "classic");
  room.endGame();
  assert.equal(room.phase, "results");
  assert.deepEqual(placesOf(room), []);
  await clock.advance(WORDS_STEP_MS - 1);
  assert.equal(room.resultsStep, "awards");
  await clock.advance(1);
  assert.equal(room.resultsStep, "words");
});
