import { test } from "node:test";
import assert from "node:assert/strict";
import { FINALE, lapPlan, fusePath, timeAtFraction, tuneNotes, tuneChord } from "../../public/app/finale.js";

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
