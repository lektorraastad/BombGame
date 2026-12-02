import { test } from "node:test";
import assert from "node:assert/strict";
import { SPEEDS, BOT_NAMES, FAIL_RATE, fits, pickWord, createBrain, joinErrorText } from "../../public/bots/bot-brain.js";

const WORDS = ["ant", "and", "band", "hand", "sand", "candle", "cat", "dog"];
/** A random() that always returns r. */
const always = (r: number) => () => r;

type View = Record<string, any>;
function view(me: Record<string, unknown> = {}, extra: View = {}): View {
  return {
    phase: "playing",
    paused: false,
    prompt: { text: "AN", type: "contains" },
    mode: { current: "p1", round: 1 },
    me: { id: "p1", alive: true, isOn: true, canAnswerSilently: false, ...me },
    ...extra,
  };
}
const submits = (acts: any[]) => acts.filter((a) => a.msg.t === "submit");
const typings = (acts: any[]) => acts.filter((a) => a.msg.t === "typing");

test("the speeds, names and fail rate are the ones in the design", () => {
  assert.deepEqual(SPEEDS.slow, { min: 3000, max: 6000, extra: 0.2 });
  assert.deepEqual(SPEEDS.normal, { min: 1500, max: 4000, extra: 1 / 3 });
  assert.deepEqual(SPEEDS.fast, { min: 800, max: 2000, extra: 0.5 });
  assert.equal(FAIL_RATE, 0.2);
  assert.equal(BOT_NAMES.length, 30);
  assert.equal(new Set(BOT_NAMES).size, 30);
  for (const n of BOT_NAMES) assert.match(n, /^Bot [A-Z][a-z]+$/);
});

test("fits handles contains, starts and ends, ignoring case", () => {
  assert.ok(fits({ text: "AN", type: "starts" }, "ant"));
  assert.ok(!fits({ text: "AN", type: "starts" }, "band"));
  assert.ok(fits({ text: "nd", type: "ends" }, "band"));
  assert.ok(fits({ text: "nd", type: "contains" }, "candle"));
  assert.ok(!fits({ text: "xy", type: "contains" }, "candle"));
});

test("pickWord never returns a used word, and null when nothing fits", () => {
  const p = { text: "and", type: "ends" };
  const used = new Set(["band", "hand"]);
  for (const r of [0, 0.3, 0.6, 0.99]) assert.ok(!used.has(pickWord(p, WORDS, used, always(r))!));
  assert.equal(pickWord({ text: "zz", type: "contains" }, WORDS, new Set(), always(0)), null);
});

test("on its turn the bot types the first letters, then answers within the speed's wait", () => {
  for (const speed of ["slow", "normal", "fast"] as const) {
    const brain = createBrain({ words: WORDS, speed, random: always(0.9) });
    const acts = brain.onView(view());
    const [s] = submits(acts);
    assert.ok(s, speed);
    assert.ok(s.at >= SPEEDS[speed].min && s.at <= SPEEDS[speed].max, `${speed}: ${s.at}`);
    assert.ok(fits({ text: "AN", type: "contains" }, s.msg.word));
    const ts = typings(acts);
    assert.ok(ts.length >= 1 && ts.length <= 3);
    for (const t of ts) {
      assert.ok(s.msg.word.startsWith(t.msg.text));
      assert.ok(t.at < s.at && t.at >= 0);
    }
  }
});

test("about one turn in five, the bot gives up after a few letters", () => {
  const brain = createBrain({ words: WORDS, speed: "normal", random: always(0.1) });
  const acts = brain.onView(view());
  assert.equal(submits(acts).length, 0);
  assert.ok(typings(acts).length <= 2);
});

test("the bot acts once per moment, and again when the turn moves on", () => {
  const brain = createBrain({ words: WORDS, speed: "fast", random: always(0.9) });
  assert.equal(submits(brain.onView(view())).length, 1);
  assert.equal(brain.onView(view()).length, 0, "the same view again");
  assert.equal(brain.onView(view({ isOn: false })).length, 0, "not on and no silent answers");
  assert.equal(submits(brain.onView(view({}, { mode: { current: "p1", round: 2 } }))).length, 1, "its turn again later");
});

test("nothing happens outside play", () => {
  const brain = createBrain({ words: WORDS, speed: "fast", random: always(0.9) });
  assert.deepEqual(brain.onView(view({}, { phase: "lobby" })), []);
  assert.deepEqual(brain.onView(view({}, { phase: "results" })), []);
  assert.deepEqual(brain.onView(view({}, { paused: true })), []);
  assert.deepEqual(brain.onView(view({}, { prompt: null })), []);
  assert.deepEqual(brain.onView({ phase: "playing" }), [], "a view without me");
});

test("silent and ghost answers come with the speed's chance", () => {
  const silent = view({ isOn: false, canAnswerSilently: true });
  const ghost = view({ isOn: false, alive: false, activity: { ghostPoints: 0 } });
  for (const v of [silent, ghost]) {
    const yes = createBrain({ words: WORDS, speed: "normal", random: always(0.2) }).onView(v);
    assert.equal(submits(yes).length, 1);
    assert.ok(submits(yes)[0].at >= SPEEDS.normal.min + 1000 && submits(yes)[0].at <= SPEEDS.normal.max + 1000);
    assert.deepEqual(createBrain({ words: WORDS, speed: "normal", random: always(0.5) }).onView(v), []);
  }
});

test("a refused word gets one retry with another word, then nothing", () => {
  const brain = createBrain({ words: WORDS, speed: "fast", random: always(0.9) });
  const first = submits(brain.onView(view()))[0].msg.word;
  const retry = brain.onResult({ t: "result", ok: false, reason: "used" });
  assert.equal(retry.length, 1);
  assert.equal(retry[0].msg.t, "submit");
  assert.notEqual(retry[0].msg.word, first);
  assert.deepEqual(brain.onResult({ t: "result", ok: false, reason: "used" }), []);
  assert.deepEqual(brain.onResult({ t: "result", ok: true }), []);
});

test("no fitting word means no action", () => {
  const brain = createBrain({ words: WORDS, speed: "fast", random: always(0.9) });
  assert.deepEqual(brain.onView(view({}, { prompt: { text: "zz", type: "contains" } })), []);
});

test("join errors read as plain language", () => {
  assert.match(joinErrorText("full"), /full/i);
  assert.match(joinErrorText("locked"), /locked/i);
  assert.match(joinErrorText("no-room"), /room/i);
  assert.match(joinErrorText("wrong-passcode"), /passcode/i);
  assert.match(joinErrorText("too-many-attempts"), /wait/i);
  assert.ok(joinErrorText("anything else").length > 0);
});

test("each action carries the moment it was made for, so the page can drop it once the game moves on", () => {
  const brain = createBrain({ words: WORDS, speed: "fast", random: always(0.9) });
  const acts = brain.onView(view());
  const key = brain.current();
  assert.ok(acts.length > 0);
  for (const a of acts) assert.equal(a.key, key);
  const retry = brain.onResult({ t: "result", ok: false, reason: "used" });
  assert.equal(retry[0].key, key);
  brain.onView(view({}, { prompt: { text: "ND", type: "ends" } }));
  assert.notEqual(brain.current(), key);
});
