import { test } from "node:test";
import assert from "node:assert/strict";
import { AVATAR_COUNT } from "../../public/app/avatars.js";
import { COLOUR_ORDER, RING_SIZES, ringSeats, seatOf } from "../../public/app/emoji-ring.js";

test("the colour order holds every emoji exactly once", () =>
  assert.deepEqual([...COLOUR_ORDER].sort((a, b) => a - b), Array.from({ length: AVATAR_COUNT }, (_, i) => i)));

test("three rings of 26, 20 and 14", () => {
  assert.deepEqual([...RING_SIZES], [26, 20, 14]);
  const seats = ringSeats();
  assert.equal(seats.length, 60);
  assert.deepEqual([0, 1, 2].map((r) => seats.filter((s) => s.ring === r).length), [26, 20, 14]);
  assert.deepEqual(seats.map((s) => s.ring), [...Array(26).fill(0), ...Array(20).fill(1), ...Array(14).fill(2)]);
  assert.deepEqual(seats.map((s) => s.avatar).sort((a, b) => a - b), Array.from({ length: 60 }, (_, i) => i));
});

test("seats stay inside the box and no two are closer than 9% of it", () => {
  const seats = ringSeats();
  for (const s of seats) for (const v of [s.left, s.top]) assert.ok(v >= 4 && v <= 96, `${v} out of the box`);
  let min = Infinity;
  for (let i = 0; i < seats.length; i++)
    for (let j = i + 1; j < seats.length; j++) min = Math.min(min, Math.hypot(seats[i].left - seats[j].left, seats[i].top - seats[j].top));
  assert.ok(min >= 9, `closest pair is ${min}`);
});

test("the middle ring is turned half a step from the others", () => {
  const seats = ringSeats();
  assert.ok(Math.abs(seats[0].angle - 180 / 26) < 1e-9);
  assert.equal(seats[26].angle, 0);
  assert.ok(Math.abs(seats[46].angle - 180 / 14) < 1e-9);
});

test("each ring runs through all the colours", () => {
  const pos = new Map(COLOUR_ORDER.map((a, i) => [a, i]));
  for (const r of [0, 1, 2]) {
    const ps = ringSeats().filter((s) => s.ring === r).map((s) => pos.get(s.avatar)!);
    assert.ok(Math.min(...ps) < 8 && Math.max(...ps) > 51, `ring ${r} spans the order`);
  }
});

test("seatOf is null for junk", () => {
  for (const v of [-1, 60, 1.5, NaN, "3", null, undefined]) assert.equal(seatOf(v as any), null);
});

test("seatOf finds the seat of each emoji", () => {
  for (const s of ringSeats()) {
    const { avatar, ...rest } = s;
    assert.deepEqual(seatOf(avatar), rest);
  }
});

test("seatOf's angle points from the centre at the seat", () => {
  for (const s of ringSeats()) {
    const deg = ((Math.atan2(s.left - 50, 50 - s.top) * 180) / Math.PI + 360) % 360;
    const d = Math.abs(deg - s.angle);
    assert.ok(Math.min(d, 360 - d) < 0.01, `avatar ${s.avatar}`);
    assert.ok(s.angle >= 0 && s.angle < 360);
  }
});
