import { test } from "node:test";
import assert from "node:assert/strict";
import { safeStore, readHostKey, saveHostKey, forgetHostKey, readChoices, rememberChoices, createChoices, forgetPractice, HOST_KEY_STORE, CHOICES_STORE } from "../../public/app/host-memory.js";

function fakeStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}
const setup = (over: Record<string, unknown> = {}): any => ({ mode: "classic", preset: "gentle", band: "easy", startLives: 3, timerStyle: "hidden", fuseMin: 15, fuseMax: 40, turnTime: 0, roundTime: 0, ...over });

test("a stored key round-trips and is forgotten", () => {
  const s = fakeStore();
  assert.equal(readHostKey(s), null);
  saveHostKey(s, "abc");
  assert.equal(s.getItem(HOST_KEY_STORE), "abc");
  assert.equal(readHostKey(s), "abc");
  forgetHostKey(s);
  assert.equal(readHostKey(s), null);
});

test("readChoices returns null for nothing, junk JSON, an unknown mode, preset or theme, and when getItem throws", () => {
  assert.equal(readChoices(fakeStore()), null);
  assert.equal(readChoices(fakeStore({ [CHOICES_STORE]: "{nope" })), null);
  assert.equal(readChoices(fakeStore({ [CHOICES_STORE]: "42" })), null);
  const good = { mode: "everyone", preset: "fast", theme: "enamel" };
  assert.deepEqual(readChoices(fakeStore({ [CHOICES_STORE]: JSON.stringify(good) })), good);
  for (const bad of [{ ...good, mode: "teams" }, { ...good, preset: "custom" }, { ...good, theme: "neon" }]) {
    assert.equal(readChoices(fakeStore({ [CHOICES_STORE]: JSON.stringify(bad) })), null);
  }
  const throwing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
  assert.equal(readChoices(throwing), null);
  assert.equal(readHostKey(throwing), null);
  assert.doesNotThrow(() => saveHostKey(throwing, "x"));
  assert.doesNotThrow(() => forgetHostKey(throwing));
  assert.doesNotThrow(() => rememberChoices(throwing, setup(), "workshop"));
});

test("Random is remembered and restored", () => {
  const s = fakeStore();
  rememberChoices(s, setup({ mode: "random", preset: "normal" }), "workshop");
  assert.deepEqual(readChoices(s), { mode: "random", preset: "normal", theme: "workshop" });
});

test("rememberChoices keeps the last named preset after a Custom game, and stores normal when there never was one", () => {
  const s = fakeStore();
  rememberChoices(s, setup({ preset: "custom" }), "night-fuse");
  assert.deepEqual(readChoices(s), { mode: "classic", preset: "normal", theme: "night-fuse" });
  rememberChoices(s, setup({ preset: "fast", mode: "everyone" }), "enamel");
  assert.deepEqual(readChoices(s), { mode: "everyone", preset: "fast", theme: "enamel" });
  rememberChoices(s, setup({ preset: "custom" }), "enamel");
  assert.deepEqual(readChoices(s), { mode: "classic", preset: "fast", theme: "enamel" });
});

test("safeStore never throws: a getter that throws, or methods that throw", () => {
  const noGetter = safeStore(() => { throw new Error("blocked"); });
  assert.equal(noGetter.getItem("a"), null);
  assert.doesNotThrow(() => noGetter.setItem("a", "b"));
  assert.doesNotThrow(() => noGetter.removeItem("a"));
  const boom = () => { throw new Error("blocked"); };
  const noMethods = safeStore(() => ({ getItem: boom, setItem: boom, removeItem: boom }));
  assert.equal(noMethods.getItem("a"), null);
  assert.doesNotThrow(() => noMethods.setItem("a", "b"));
  assert.doesNotThrow(() => noMethods.removeItem("a"));
});

test("safeStore passes calls through to a working store", () => {
  const inner = fakeStore();
  const s = safeStore(() => inner);
  s.setItem("k", "v");
  assert.equal(s.getItem("k"), "v");
  s.removeItem("k");
  assert.equal(s.getItem("k"), null);
});

test("createChoices returns the choices, or Classic, Normal and Workshop for null", () => {
  assert.deepEqual(createChoices(null), { mode: "classic", preset: "normal", theme: "workshop" });
  const c = { mode: "random", preset: "fast", theme: "enamel" } as const;
  assert.deepEqual(createChoices(c), c);
});

test("forgetPractice removes the old wordfire.practice value, and never throws", () => {
  const s = fakeStore({ "wordfire.practice": "true" });
  forgetPractice(s);
  assert.equal(s.getItem("wordfire.practice"), null);
  const throwing = { getItem: () => null, setItem: () => {}, removeItem: () => { throw new Error("blocked"); } };
  assert.doesNotThrow(() => forgetPractice(throwing));
});

test("the controls hint: not seen on a new computer, seen once marked, and a broken store never throws", async () => {
  const { readHintSeen, markHintSeen, HINT_STORE } = await import("../../public/app/host-memory.js");
  assert.equal(HINT_STORE, "wordfire.controlsHint");
  const s = fakeStore();
  assert.equal(readHintSeen(s), false);
  markHintSeen(s);
  assert.equal(s.getItem(HINT_STORE), "seen");
  assert.equal(readHintSeen(s), true);
  assert.equal(readHintSeen(fakeStore({ [HINT_STORE]: "junk" })), false);
  const broken = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); }, removeItem: () => {} };
  assert.equal(readHintSeen(broken), false);
  assert.doesNotThrow(() => markHintSeen(broken));
});

test("a remembered Groups mode is kept", () => {
  const s = fakeStore({ [CHOICES_STORE]: JSON.stringify({ mode: "groups", preset: "normal", theme: "workshop" }) });
  assert.equal(readChoices(s)?.mode, "groups");
});
