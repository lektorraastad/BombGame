import { test } from "node:test";
import assert from "node:assert/strict";
import { FINALE, lapPlan, fusePath, timeAtFraction, tuneNotes, tuneChord, finaleCues, seatPlacesOf } from "../../public/app/finale.js";

const places = (n: number, map: Record<number, 1 | 2 | 3>) => Array.from({ length: n }, (_, i) => map[i] ?? 0) as (0 | 1 | 2 | 3)[];

test("lapPlan meets 3rd before 2nd, winner last", () => {
  const p = lapPlan(15, places(15, { 13: 1, 8: 2, 3: 3 }));
  assert.equal(p.start, 13);
  assert.equal(p.dir, 1);
  assert.ok(p.passMs[3] < p.passMs[8] && p.passMs[8] < p.passMs[13]);
  assert.equal(p.passMs[13], 4800);
});

test("lapPlan mirror case flips dir", () => {
  const p = lapPlan(15, places(15, { 3: 1, 8: 2, 13: 3 }));
  assert.equal(p.start, 3);
  assert.equal(p.dir, -1);
  assert.ok(p.passMs[13] < p.passMs[8] && p.passMs[8] < p.passMs[3]);
  assert.equal(p.passMs[3], 4800);
});

test("shared win: lap starts at the first winner in seat order", () => {
  const p = lapPlan(10, places(10, { 7: 1, 2: 1, 5: 3 }));
  assert.equal(p.start, 2);
  assert.equal(lapPlan(6, places(6, {})).dir, 1);
});

test("two rings: pass times rise in lap order", () => {
  for (const aspect of [1, 16 / 9]) {
    const p = lapPlan(30, places(30, { 4: 1, 20: 2, 10: 3 }), aspect);
    let prev = -Infinity;
    for (let s = 1; s <= 30; s++) {
      const i = (((p.start + p.dir * s) % 30) + 30) % 30;
      assert.ok(p.passMs[i] >= 400 && p.passMs[i] <= 4800);
      assert.ok(p.passMs[i] > prev);
      prev = p.passMs[i];
    }
  }
});

test("timeAtFraction", () => {
  assert.equal(timeAtFraction(0), 400);
  assert.ok(Math.abs(timeAtFraction(0.86) - (400 + 0.7 * 4400)) < 1e-6);
  assert.equal(timeAtFraction(1), 4800);
  assert.equal(FINALE.END, 10880);
});

test("tuneNotes", () => {
  assert.deepEqual(tuneNotes(["Ingrid"]), [1568, 784, 1175, 1319, 1568, 784]);
  assert.equal(tuneNotes(["Åse"])[0], 1568);
  assert.deepEqual(tuneNotes(["é"]), tuneNotes(["e"]));
});

test("tuneNotes with no letters", () => {
  assert.deepEqual(tuneNotes(["99 🙂"]), []);
  assert.deepEqual(tuneChord([]), [523, 784, 1047]);
  assert.deepEqual(tuneChord([880, 587, 659]), [523, 784, 880, 659]);
});

test("at most 12 notes", () => {
  assert.equal(tuneNotes(["Abcdefghijklmnopqrstuvwxyz"]).length, 12);
  assert.equal(tuneNotes(["Anna", "Benedikte", "Christoffer"]).length, 12);
});

test("fusePath with one ring", () => {
  const { d, passFraction } = fusePath(12, 4, 1, 16 / 9);
  assert.match(d, /^M/);
  assert.equal(passFraction[4], 1);
  let prev = 0;
  for (let s = 1; s <= 12; s++) {
    const f = passFraction[(4 + s) % 12];
    assert.ok(f > prev);
    prev = f;
  }
});

test("tuneNotes ignores stray accent marks", () => {
  assert.deepEqual(tuneNotes(["åse"]), tuneNotes(["Åse"]));
  assert.deepEqual(tuneNotes(["̊"]), []);
});

test("fusePath with two rings: one smooth oval between the rings, seats passed in order", () => {
  for (const aspect of [1, 16 / 9]) {
    const { d, passFraction } = fusePath(30, 4, -1, aspect);
    const pts = [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]) / aspect - 50, Number(m[2]) - 50]);
    assert.ok(pts.length > 100);
    for (const [x, y] of pts) {
      assert.ok((x / 30) ** 2 + (y / 29) ** 2 > 1.05, `outside the inner ring: ${x},${y}`);
      assert.ok((x / 42) ** 2 + (y / 43) ** 2 < 0.95, `inside the outer ring: ${x},${y}`);
    }
    assert.equal(passFraction[4], 1);
    let prev = 0;
    for (let s = 1; s <= 30; s++) {
      const f = passFraction[(((4 - s) % 30) + 30) % 30];
      assert.ok(f > prev);
      prev = f;
    }
  }
});

/** A results view: everyone seated in order, with these places (seat index to place). */
function resultsView(n: number, placed: Record<number, 1 | 2 | 3>, names: Record<number, string> = {}): any {
  const players = Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, nickname: names[i] ?? `p${i}`, lives: 0, alive: placed[i] === 1, connected: true, spectator: false, avatar: 0,
  }));
  const list = Object.entries(placed).map(([i, place]) => ({ id: `p${i}`, place }));
  return {
    phase: "results", players, mode: { seats: players.map((p) => p.id) },
    results: { winners: list.filter((p) => p.place === 1).map((p) => p.id), places: list },
  };
}
const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} vs ${b}`);

test("seatPlacesOf: each seat's place, junk and strangers ignored", () => {
  const v = resultsView(5, { 1: 1, 3: 2 });
  v.results.places.push(null, { id: "nobody", place: 3 }, { id: "p0", place: 7 }, { id: "p1", place: 2 });
  assert.deepEqual(seatPlacesOf(v), [0, 1, 0, 2, 0]);
  assert.deepEqual(seatPlacesOf({}), []);
});

test("finaleCues for the Ingrid fixture", () => {
  const placed = { 13: 1, 8: 2, 3: 3 } as const;
  const v = resultsView(15, placed, { 13: "Ingrid", 8: "Jonas", 3: "Emil" });
  for (const aspect of [1, 1.8]) {
    const c = finaleCues(v, aspect);
    assert.ok(c);
    assert.deepEqual(c.notes.map((x) => x.hz), tuneNotes(["Ingrid"]));
    c.notes.forEach((x, k) => close(x.sec, (FINALE.WINNER_TILES + k * FINALE.TILE_STEP) / 1000, `note ${k}`));
    assert.deepEqual(c.chord, tuneChord(tuneNotes(["Ingrid"])));
    close(c.popSec, 7.35, "pop");
    close(c.fizzSec, 0.4, "fizz");
    close(c.lapSec, 4.4, "lap");
    close(c.slowSec, 0.7 * 4.4, "slow");
    const { passMs } = lapPlan(15, seatPlacesOf(v), aspect);
    assert.equal(c.chimesSec.length, 2);
    close(c.chimesSec[0], (passMs[3] + FINALE.WALK_AFTER + FINALE.TILES_AFTER) / 1000, "third's chime");
    close(c.chimesSec[1], (passMs[8] + FINALE.WALK_AFTER + FINALE.TILES_AFTER) / 1000, "second's chime");
    assert.ok(c.chimesSec[0] < c.chimesSec[1]);
  }
});

test("finaleCues: a note plays with its letter's tile, so other characters leave a gap", () => {
  const c = finaleCues(resultsView(4, { 0: 1 }, { 0: "A1 b" }));
  assert.ok(c);
  assert.deepEqual(c.notes.map((x) => x.hz), tuneNotes(["A1 b"]));
  close(c.notes[0].sec, 6.4, "A");
  close(c.notes[1].sec, 6.4 + 3 * 0.075, "b, the fourth tile");
  assert.deepEqual(c.chimesSec, [], "no third or second place: no chimes");
});

test("finaleCues: a shared win plays the names joined in seat order, one note after another, at most 12", () => {
  const c = finaleCues(resultsView(6, { 4: 1, 1: 1, 2: 3 }, { 1: "Ab1cdefgh", 4: "Ijklmnop" }));
  assert.ok(c);
  const hz = tuneNotes(["Ab1cdefgh", "Ijklmnop"]);
  assert.equal(hz.length, 12);
  assert.deepEqual(c.notes.map((x) => x.hz), hz);
  c.notes.forEach((x, j) => close(x.sec, 6.4 + j * 0.075, `joined note ${j}`));
  assert.deepEqual(c.chord, tuneChord(hz));
  assert.equal(c.chimesSec.length, 1);
});

test("finaleCues: shared places chime once, at the first of them to pop in", () => {
  const v = resultsView(10, { 0: 1, 3: 3, 4: 3, 7: 2, 8: 2 });
  const c = finaleCues(v);
  assert.ok(c);
  const { passMs } = lapPlan(10, seatPlacesOf(v));
  const tileAt = (i: number) => (passMs[i] + FINALE.WALK_AFTER + FINALE.TILES_AFTER) / 1000;
  assert.equal(c.chimesSec.length, 2);
  close(c.chimesSec[0], Math.min(tileAt(3), tileAt(4)), "third");
  close(c.chimesSec[1], Math.min(tileAt(7), tileAt(8)), "second");
});

test("finaleCues: a name with no letters has only the chord; no winner, no cues", () => {
  const c = finaleCues(resultsView(4, { 2: 1 }, { 2: "99" }));
  assert.ok(c);
  assert.deepEqual(c.notes, []);
  assert.deepEqual(c.chord, [523, 784, 1047]);
  assert.equal(finaleCues(resultsView(4, {})), null);
  assert.equal(finaleCues({ phase: "results" }), null);
});

test("the sound upgrade: finaleCues has a time for each award card drawn, as each comes in (CARD_IN + k × CARD_STEP)", () => {
  const v = resultsView(4, { 0: 1, 1: 2 });
  const c = finaleCues(v, 1, 3);
  assert.ok(c);
  assert.equal(c.cardsSec.length, 3);
  c.cardsSec.forEach((t, k) => close(t, (FINALE.CARD_IN + k * FINALE.CARD_STEP) / 1000, `card ${k}`));
  close(c.cardsSec[0], 9.95, "the first at 9.95 s");
  assert.deepEqual(finaleCues(v)!.cardsSec, [], "no cards: none");
  assert.deepEqual(finaleCues(v, 1, Number.NaN)!.cardsSec, []);
  assert.equal(finaleCues(v, 1, 99)!.cardsSec.length, 12, "never more than a few");
});
