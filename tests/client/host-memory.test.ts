import { test } from "node:test";
import assert from "node:assert/strict";
import { safeStore, readHostKey, saveHostKey, forgetHostKey, readChoices, rememberChoices, choicesMessage, readPractice, rememberPractice, HOST_KEY_STORE, CHOICES_STORE, PRACTICE_STORE } from "../../public/app/host-memory.js";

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

test("choicesMessage(null) is null; otherwise a settings command with exactly mode, preset and theme", () => {
  assert.equal(choicesMessage(null), null);
  const c = { mode: "everyone", preset: "gentle", theme: "workshop", extra: 1 } as any;
  assert.deepEqual(choicesMessage(c), { t: "cmd", cmd: "settings", settings: { mode: "everyone", preset: "gentle", theme: "workshop" } });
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

test("the Practice room tick is remembered under wordfire.practice; nothing or junk reads as off", () => {
  assert.equal(PRACTICE_STORE, "wordfire.practice");
  const s = fakeStore();
  assert.equal(readPractice(s), false);
  rememberPractice(s, true);
  assert.equal(readPractice(s), true);
  rememberPractice(s, false);
  assert.equal(readPractice(s), false);
  for (const junk of ["yes", "1", "{", "TRUE", ""]) assert.equal(readPractice(fakeStore({ [PRACTICE_STORE]: junk })), false, junk);
  const throwing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
  assert.equal(readPractice(throwing), false);
  assert.doesNotThrow(() => rememberPractice(throwing, true));
});
