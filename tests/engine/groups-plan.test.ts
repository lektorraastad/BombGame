import { test } from "node:test";
import assert from "node:assert/strict";
import { groupsPlan, GROUPS_MIN_PLAYERS, MIN_PER_CIRCLE } from "../../src/engine/modes/groups-plan.ts";

test("constants", () => {
  assert.equal(GROUPS_MIN_PLAYERS, 12);
  assert.equal(MIN_PER_CIRCLE, 5);
});

test("fewer than 12 students has no plan", () => {
  assert.equal(groupsPlan(11, "auto"), null);
  assert.equal(groupsPlan(0, "2"), null);
});

test("auto picks 2, 3 or 4 circles", () => {
  const got = [12, 19, 20, 27, 28, 32].map((n) => groupsPlan(n, "auto")!.circles);
  assert.deepEqual(got, [2, 2, 3, 3, 4, 4]);
});

test("the final's size is a third of the class, at most 8", () => {
  const got = [12, 15, 18, 21, 24, 32].map((n) => groupsPlan(n, "auto")!.finalAt);
  assert.deepEqual(got, [4, 5, 6, 7, 8, 8]);
});

test("sizes are even, largest first", () => {
  assert.deepEqual(groupsPlan(25, "auto")!.sizes, [9, 8, 8]);
  for (let n = 12; n <= 40; n++) {
    for (const c of ["auto", "2", "3", "4"] as const) {
      const p = groupsPlan(n, c)!;
      assert.equal(p.sizes.length, p.circles);
      assert.equal(p.sizes.reduce((a, b) => a + b, 0), n);
      assert.ok(Math.max(...p.sizes) - Math.min(...p.sizes) <= 1);
      assert.ok(Math.min(...p.sizes) >= MIN_PER_CIRCLE);
      assert.deepEqual(p.sizes, [...p.sizes].sort((a, b) => b - a));
    }
  }
});

test("a hand-picked number that would give circles under 5 is lowered", () => {
  const a = groupsPlan(13, "4")!;
  assert.equal(a.circles, 2);
  assert.equal(a.lowered, true);
  assert.equal(a.wanted, 4);
  const b = groupsPlan(15, "3")!;
  assert.equal(b.circles, 3);
  assert.equal(b.lowered, false);
  const c = groupsPlan(14, "3")!;
  assert.equal(c.circles, 2);
  assert.equal(c.lowered, true);
});

test("auto is never lowered", () => {
  for (let n = 12; n <= 40; n++) assert.equal(groupsPlan(n, "auto")!.lowered, false);
});
