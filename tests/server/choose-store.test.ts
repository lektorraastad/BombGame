import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseStore, LIVE_MARKER } from "../../src/server/counting/choose-store.ts";
import { memoryStore } from "../../src/server/counting/memory-store.ts";

test("without the marker the real store is never made", () => {
  const real = memoryStore(), test_ = memoryStore();
  let realCalls = 0;
  const r = chooseStore({ live: false, real: () => (realCalls++, real), test: () => test_ });
  assert.equal(realCalls, 0);
  assert.equal(r.target, "test");
  assert.equal(r.store, test_);
});

test("with the marker only the real store is made", () => {
  const real = memoryStore();
  let testCalls = 0;
  const r = chooseStore({ live: true, real: () => real, test: () => (testCalls++, memoryStore()) });
  assert.equal(testCalls, 0);
  assert.equal(r.target, "live");
  assert.equal(r.store, real);
});

test("a factory that throws gives off", () => {
  const boom = () => { throw new Error("no blobs"); };
  assert.deepEqual(chooseStore({ live: true, real: boom, test: boom }), { store: null, target: "off" });
  assert.deepEqual(chooseStore({ live: false, real: boom, test: boom }), { store: null, target: "off" });
});

test("the marker file name", () => assert.equal(LIVE_MARKER, "counting-live.txt"));
