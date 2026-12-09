import { test } from "node:test";
import assert from "node:assert/strict";
import { createSound, createSoundDriver, nextLevel, readLevel, LEVEL_GAIN } from "../../public/app/sound.js";

/** A fake AudioContext that records which sounds were built and started, when, and what connects where. */
function fakeAudio() {
  const log: string[] = [];
  let made = 0;
  const gains: any[] = [];
  const oscTypes: string[] = [];
  /** Every start, in order: the node's kind, its time, and the oscillator's frequency. */
  const starts: { kind: string; t: number; hz: number }[] = [];
  const disconnected: any[] = [];
  const param = () => {
    const p = {
      value: 0, first: undefined as number | undefined, peak: 0,
      setValueAtTime(v: number) { if (p.first === undefined) p.first = v; p.peak = Math.max(p.peak, v); },
      linearRampToValueAtTime(v: number) { p.peak = Math.max(p.peak, v); },
      exponentialRampToValueAtTime(v: number) { p.peak = Math.max(p.peak, v); },
    };
    return p;
  };
  const node = (kind: string) => ({
    kind,
    frequency: param(),
    gain: param(),
    Q: param(),
    type: "",
    buffer: null as unknown,
    to: [] as unknown[],
    connect(t: unknown) { this.to.push(t); return t; },
    disconnect() { disconnected.push(this); },
    start(t = 0) {
      log.push(`start:${kind}`);
      starts.push({ kind, t, hz: this.frequency.first ?? 0 });
      if (kind === "osc") oscTypes.push(this.type);
    },
    stop() {},
  });
  const factory = () => {
    made++;
    return {
      currentTime: 0,
      sampleRate: 8000,
      state: "suspended",
      destination: {},
      resume() { log.push("resume"); return Promise.resolve(); },
      createOscillator: () => node("osc"),
      createGain: () => {
        const g = node("gain");
        gains.push(g);
        return g;
      },
      createBiquadFilter: () => node("filter"),
      createBufferSource: () => node("noise"),
      createBuffer: (_ch: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    };
  };
  return { factory: factory as any, log, made: () => made, gains, oscTypes, starts, disconnected };
}

test("sound does nothing until unlocked and when off", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.tick(false);
  s.tick(true);
  s.explode();
  assert.equal(a.made(), 0, "no AudioContext before unlock");
  assert.deepEqual([...a.log], []);

  s.unlock();
  assert.equal(a.made(), 1);
  assert.deepEqual([...a.log], ["resume"]);
  s.unlock();
  assert.equal(a.made(), 1, "one AudioContext only");

  s.tick(false);
  assert.ok(a.log.includes("start:osc"), "a tick plays");
  s.explode();
  assert.ok(a.log.includes("start:noise"), "an explosion plays a noise burst");

  s.setLevel("off");
  a.log.length = 0;
  s.tick(true);
  s.explode();
  assert.deepEqual([...a.log], [], "silent while off");

  s.setLevel("normal");
  s.tick(true);
  assert.ok(a.log.includes("start:osc"), "on again");
});

test("nextLevel and readLevel fall back to normal", () => {
  assert.equal(nextLevel("normal"), "quiet");
  assert.equal(nextLevel("quiet"), "off");
  assert.equal(nextLevel("off"), "normal");
  assert.equal(nextLevel("x"), "normal");
  assert.equal(readLevel(() => "quiet"), "quiet");
  assert.equal(readLevel(() => "off"), "off");
  assert.equal(readLevel(() => null), "normal");
  assert.equal(readLevel(() => "loud"), "normal");
  assert.equal(readLevel(() => { throw new Error(); }), "normal");
  assert.deepEqual(LEVEL_GAIN, { normal: 1, quiet: 0.33, off: 0 });
});

test('setLevel("off") silences and "quiet" lowers', () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.setLevel("quiet"); // before unlock: applied when the master gain is made
  s.unlock();
  const master = a.gains[0];
  assert.ok(master, "a master gain node is made on unlock");
  assert.equal(master.gain.value, 0.33);
  s.setLevel("off");
  assert.equal(master.gain.value, 0);
  s.setLevel("quiet");
  assert.equal(master.gain.value, 0.33);
  s.setLevel("normal");
  assert.equal(master.gain.value, 1);
});

test("tick uses the given style, and every sound goes through the master gain", () => {
  const a = fakeAudio();
  const calls: { out: unknown; urgent: boolean }[] = [];
  const style = { label: "Fake", play: (_ctx: unknown, out: unknown, urgent: boolean) => { calls.push({ out, urgent }); } };
  const s = createSound(a.factory, style);
  s.unlock();
  const master = a.gains[0];
  s.tick(false);
  s.tick(true);
  assert.deepEqual(calls, [{ out: master, urgent: false }, { out: master, urgent: true }]);
  s.setLevel("off");
  s.tick(true);
  assert.equal(calls.length, 2, "no tick while off");
});

test("the default tick is the tick-tock style: two short sine blips, not a square beep", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  s.tick(false);
  s.tick(false);
  assert.deepEqual(a.oscTypes, ["sine", "sine"]);
});

test("the explosion connects to the master gain, not the destination", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  const master = a.gains[0];
  const targets: unknown[] = [];
  const realPush = a.gains.push.bind(a.gains);
  a.gains.push = (...gs: any[]) => {
    for (const g of gs) g.connect = (t: unknown) => { targets.push(t); };
    return realPush(...gs);
  };
  s.explode();
  assert.equal(targets.length, 3, "the snap, the body and the blast each have a gain");
  assert.ok(targets.every((t) => t === master), "all go to the master gain");
});

/** A fake sound that counts calls. */
function countingSound() {
  const calls = { tick: [] as boolean[], explode: 0, order: [] as string[] };
  const rec = (n: string) => () => { calls.order.push(n); };
  return {
    calls,
    sound: {
      unlock() {}, setLevel() {},
      tick: (u: boolean) => calls.tick.push(u),
      explode: () => { calls.explode++; calls.order.push("explode"); },
      chime: rec("chime"), fall: rec("fall"), rise: rec("rise"), patter: rec("patter"),
      fizz: rec("fizz"), winTune: rec("winTune"), stopFinale: rec("stopFinale"),
    },
  };
}

test("explode fires once per explosion event", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  const v = (lastEvent: string | null) => ({ phase: "playing", paused: false, lastEvent, bombRemainingMs: 9000 });
  d.view(v(null)); // the first view after a load plays nothing
  d.view(v("word"));
  assert.equal(calls.explode, 0);
  d.view(v("explosion"));
  assert.equal(calls.explode, 1);
  d.view(v(null)); // a later broadcast, e.g. typing, is not another explosion
  assert.equal(calls.explode, 1);
  d.view(v("explosion"));
  assert.equal(calls.explode, 2);
});

test("ticks once a second, 4 times a second in the last 3 s, and steadily for a hidden fuse", () => {
  const { calls, sound } = countingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view({ phase: "playing", paused: false, lastEvent: null, bombRemainingMs: 6000 });
  // Visible timer: the loop runs every 50 ms.
  for (let ms = 6000; ms > 0; ms -= 50) d.step(ms);
  d.step(0);
  const slow = calls.tick.filter((u) => !u).length;
  const fast = calls.tick.filter((u) => u).length;
  assert.equal(slow, 3, "6, 5 and 4 seconds left");
  assert.equal(fast, 12, "4 a second for the last 3 s");

  // Paused: no ticks.
  calls.tick.length = 0;
  d.view({ phase: "paused", paused: true, lastEvent: null, bombRemainingMs: 5000 });
  for (let i = 0; i < 20; i++) d.step(5000);
  assert.equal(calls.tick.length, 0);

  // Hidden fuse: no remaining time, ticks once a second by the clock.
  d.view({ phase: "playing", paused: false, lastEvent: null });
  for (now = 0; now <= 5000; now += 50) d.step(null);
  assert.deepEqual(calls.tick, [false, false, false, false, false]);

  // Lobby and results: silent.
  calls.tick.length = 0;
  d.view({ phase: "results", paused: false, lastEvent: null });
  for (; now < 9000; now += 50) d.step(null);
  assert.equal(calls.tick.length, 0);
});

const classic = (moments: any[], extra: any = {}) => ({ phase: "playing", paused: false, lastEvent: null, mode: { seats: [] }, moments, ...extra });
const everyone = (moments: any[], extra: any = {}) => ({ phase: "playing", paused: false, lastEvent: null, mode: { round: {} }, moments, ...extra });

test("chime, fall and patter build oscillators of the right types", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  s.chime();
  assert.deepEqual(a.oscTypes, ["triangle", "triangle"]);
  a.oscTypes.length = 0;
  s.fall();
  assert.deepEqual(a.oscTypes, ["sine"]);
  a.oscTypes.length = 0;
  s.patter();
  assert.deepEqual(a.oscTypes, ["sine"]);
});

test("the Off level plays nothing, for the moment and finale sounds", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  s.setLevel("off");
  a.log.length = 0;
  s.chime(); s.fall(); s.patter();
  s.fizz(0.4, 4.4, 3.08); s.chime(2); s.winTune([{ hz: 523, sec: 1 }], [523, 784, 1047], 2);
  assert.deepEqual([...a.log], []);
});

test("a Classic word moment chimes once", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(classic([]));
  d.view(classic([{ kind: "word", pid: "a" }]));
  assert.deepEqual(calls.order, ["chime"]);
  d.view(classic([{ kind: "all-answered" }]));
  assert.deepEqual(calls.order, ["chime", "chime"]);
});

test("patter is capped at one per 160 ms", () => {
  const { calls, sound } = countingSound();
  let now = 1000;
  const d = createSoundDriver(sound, () => now);
  d.view(everyone([]));
  const w = [{ kind: "word", pid: "a" }, { kind: "word", pid: "b" }];
  d.view(everyone(w));
  assert.deepEqual(calls.order, ["patter"], "two in one view: one patter");
  now += 100;
  d.view(everyone(w));
  assert.deepEqual(calls.order, ["patter"], "too soon");
  now += 60;
  d.view(everyone(w));
  assert.deepEqual(calls.order, ["patter", "patter"]);
});

test("one fall per view however many hearts", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(classic([]));
  d.view(classic([{ kind: "hearts", pids: ["a", "b"] }, { kind: "hearts", pids: ["c"] }]));
  assert.deepEqual(calls.order, ["fall"]);
});

test("final explosion orders boom, note, tune", () => {
  const { calls, sound } = countingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view(classic([]));
  d.view({ phase: "results", paused: false, lastEvent: "explosion", mode: { seats: [] }, moments: [{ kind: "explosion" }, { kind: "hearts", pids: ["a"] }, { kind: "win", pids: ["b"] }] });
  assert.deepEqual(calls.order, ["explode"]);
  now = 349; d.step(null);
  assert.deepEqual(calls.order, ["explode"]);
  now = 350; d.step(null);
  assert.deepEqual(calls.order, ["explode", "fall"]);
  d.step(null);
  assert.deepEqual(calls.order, ["explode", "fall"], "fall only once");
  d.finaleShown(CUES, false);
  assert.deepEqual(calls.order, ["explode", "fall", "fizz", "chime", "chime", "winTune"]);
  d.finaleShown(CUES, false);
  assert.equal(calls.order.length, 6, "the finale's sound once per game");
  d.view(classic([])); // a new game
  calls.order.length = 0;
  d.finaleShown(CUES, false);
  assert.deepEqual(calls.order, ["fizz", "chime", "chime", "winTune"]);
});

test("first view plays nothing", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(classic([{ kind: "word", pid: "a" }, { kind: "hearts", pids: ["a"] }, { kind: "explosion" }], { lastEvent: "explosion" }));
  assert.deepEqual(calls.order, []);
});

test("hidden ticks speed up with tension", () => {
  for (const [tension, gap] of [[0, 1000], [1, 700]] as const) {
    const { calls, sound } = countingSound();
    let now = 0;
    const d = createSoundDriver(sound, () => now);
    d.view({ phase: "playing", paused: false, lastEvent: null });
    const at: number[] = [];
    for (now = 0; now <= 4000; now += 10) {
      const before = calls.tick.length;
      d.step(null, tension);
      if (calls.tick.length > before) at.push(now);
    }
    assert.ok(at.length >= 3);
    assert.equal(at[2] - at[1], gap);
  }
});

test("a null or junk entry in moments is skipped, never thrown on", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(classic([]));
  assert.doesNotThrow(() => d.view(classic([null, 7, "word", undefined, { kind: "word", pid: "a" }])));
  assert.deepEqual(calls.order, ["chime"]);
});

test("a falling note still pending when a new game starts is dropped", () => {
  const { calls, sound } = countingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view(classic([]));
  d.view({ phase: "results", paused: false, lastEvent: "explosion", mode: { seats: [] }, moments: [{ kind: "explosion" }, { kind: "hearts", pids: ["a"] }] });
  now = 100;
  d.view({ phase: "lobby", paused: false, lastEvent: null, moments: [] });
  d.view(classic([])); // the new game starts before the note was due
  now = 400; d.step(9000);
  assert.deepEqual(calls.order, ["explode"]);
});

test("silent and ghost moments play nothing", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(classic([]));
  d.view(classic([{ kind: "silent", pid: "a" }, { kind: "ghost", pid: "b" }]));
  d.view(everyone([{ kind: "silent", pid: "a" }, { kind: "ghost", pid: "b" }]));
  assert.deepEqual(calls.order, []);
});

/** The finale's cues as finaleCues gives them: times in s from when the results show. */
const CUES = {
  fizzSec: 0.4, lapSec: 4.4, slowSec: 3.08, chimesSec: [3.2, 4.4],
  notes: [{ hz: 1568, sec: 6.4 }, { hz: 784, sec: 6.475 }, { hz: 1175, sec: 6.55 }],
  chord: [523, 784, 1568, 1175], popSec: 7.35,
};
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test("finaleShown schedules fizz, two chimes and the tune once", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  const d = createSoundDriver(s, () => 0);
  d.view({ phase: "results", results: { step: "awards" } });
  d.finaleShown(CUES, false);
  const noise = a.starts.filter((x) => x.kind === "noise");
  assert.equal(noise.length, 1, "one fizz");
  assert.ok(near(noise[0].t, 0.4), "the fizz starts with the flame");
  const osc = a.starts.filter((x) => x.kind === "osc");
  // Each chime is two notes, the second 0.09 s after the first.
  for (const t of [3.2, 4.4]) {
    assert.ok(osc.some((x) => near(x.t, t) && x.hz === 784), `a chime at ${t}`);
    assert.ok(osc.some((x) => near(x.t, t + 0.09) && x.hz === 1047), `its second note at ${t + 0.09}`);
  }
  for (const n of CUES.notes) assert.ok(osc.some((x) => near(x.t, n.sec) && x.hz === n.hz), `the tune's note at ${n.sec}`);
  const tune = osc.filter((x) => x.t >= 6.4 - 1e-9 && x.t < 7);
  assert.ok(near(Math.min(...tune.map((x) => x.t)), 6.4), "the first tune note at 6.40 s");
  const chord = osc.filter((x) => near(x.t, 7.35));
  assert.deepEqual(chord.map((x) => x.hz).sort(), [...CUES.chord].sort(), "the chord at 7.35 s");
  assert.equal(osc.length, 4 + CUES.notes.length + CUES.chord.length);
  // Once per game.
  const before = a.starts.length;
  d.finaleShown(CUES, false);
  assert.equal(a.starts.length, before, "finaleShown twice in one game plays once");
});

test("the tune's notes are triangles at the chime's level, the chord's at half", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  const from = a.gains.length;
  s.winTune(CUES.notes, CUES.chord, 0.95);
  assert.deepEqual(a.oscTypes, Array(7).fill("triangle"));
  // The first new gain is the finale's own (1); then one envelope per note.
  const [finale, ...env] = a.gains.slice(from);
  assert.equal(finale.gain.value, 1);
  assert.deepEqual(env.map((g) => g.gain.peak), [0.18, 0.18, 0.18, 0.09, 0.09, 0.09, 0.09]);
});

test("a shared win's notes that start together share the level", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  const from = a.gains.length;
  s.winTune([{ hz: 523, sec: 1 }, { hz: 587, sec: 1 }, { hz: 659, sec: 1.075 }], [], 2);
  const env = a.gains.slice(from + 1);
  assert.deepEqual(env.map((g) => g.gain.peak), [0.09, 0.09, 0.18]);
});

test("reduced: only the tune, from now, with the chord straight after", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  const d = createSoundDriver(s, () => 0);
  d.view({ phase: "results", results: { step: "awards" } });
  d.finaleShown(CUES, true);
  assert.equal(a.starts.filter((x) => x.kind === "noise").length, 0, "no fizz");
  const osc = a.starts.filter((x) => x.kind === "osc");
  assert.equal(osc.length, CUES.notes.length + CUES.chord.length, "no chimes");
  assert.ok(near(osc[0].t, 0), "the first note plays at once");
  CUES.notes.forEach((n, k) => assert.ok(near(osc[k].t, n.sec - 6.4), `note ${k} keeps its spacing`));
  const chordAt = osc[CUES.notes.length].t;
  assert.ok(chordAt > osc[CUES.notes.length - 1].t, "the chord after the notes");
  assert.ok(chordAt < 0.6, "straight after");
  assert.ok(osc.slice(CUES.notes.length).every((x) => near(x.t, chordAt)));
});

test("stopFinale cuts scheduled sound: the finale's gain is disconnected", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  const master = a.gains[0];
  s.fizz(0.4, 4.4, 3.08);
  s.chime(3.2);
  s.winTune(CUES.notes, CUES.chord, 0.95);
  const finale = a.gains.filter((g) => g !== master && g.to.includes(master));
  assert.equal(finale.length, 1, "one finale gain, into the master");
  // Every other node of those sounds leads to the finale gain, never straight to the master.
  assert.ok(a.gains.filter((g) => g !== master && g !== finale[0]).every((g) => g.to.includes(finale[0])));
  s.stopFinale();
  assert.deepEqual(a.disconnected, [finale[0]]);
  // A later finale gets a fresh gain; a word's chime still goes straight to the master.
  s.chime();
  const word = a.gains.slice(-2);
  assert.ok(word.every((g) => g.to.includes(master)));
  s.fizz(0.4, 4.4, 3.08);
  const fresh = a.gains.filter((g) => g !== master && g !== finale[0] && g.to.includes(master) && !word.includes(g));
  assert.equal(fresh.length, 1);
  s.stopFinale();
  s.stopFinale();
  assert.equal(a.disconnected.length, 2, "stopping twice is harmless");
});

test("the step to words stops the finale, and so does leaving the results", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view({ phase: "results", results: { step: "awards", places: [{ id: "a", place: 1 }] } });
  d.finaleShown(CUES, false);
  calls.order.length = 0;
  d.view({ phase: "results", results: { step: "awards", places: [{ id: "a", place: 1 }] } });
  assert.deepEqual(calls.order, [], "still the awards: the finale plays on");
  d.view({ phase: "results", results: { step: "words" } });
  assert.deepEqual(calls.order, ["stopFinale"]);
  d.view({ phase: "results", results: { step: "words" } });
  assert.deepEqual(calls.order, ["stopFinale"], "once");

  const two = countingSound();
  const d2 = createSoundDriver(two.sound, () => 0);
  d2.view({ phase: "results", results: { step: "awards", places: [{ id: "a", place: 1 }] } });
  d2.finaleShown(CUES, false);
  two.calls.order.length = 0;
  d2.view({ phase: "lobby" });
  assert.deepEqual(two.calls.order, ["stopFinale"]);
});

test("results that lose their places stop the finale", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view({ phase: "results", results: { step: "awards", places: [{ id: "a", place: 1 }] } });
  d.finaleShown(CUES, false);
  calls.order.length = 0;
  d.view({ phase: "results", results: { step: "awards", places: [{ id: "a", place: 1 }] } });
  assert.deepEqual(calls.order, []);
  d.view({ phase: "results", results: { step: "awards", places: [] } });
  assert.deepEqual(calls.order, ["stopFinale"]);
});

test("Sound level Off: the finale plays nothing", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  s.setLevel("off");
  a.log.length = 0;
  const d = createSoundDriver(s, () => 0);
  d.view({ phase: "results", results: { step: "awards" } });
  d.finaleShown(CUES, false);
  assert.deepEqual([...a.log], []);
  assert.doesNotThrow(() => s.stopFinale());
});

test("finaleShown with no cues plays nothing", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view({ phase: "results", results: { step: "awards" } });
  d.finaleShown(null, false);
  assert.deepEqual(calls.order, []);
});

test("finaleShown a little after the results showed: every cue that much sooner", () => {
  const got: any = {};
  const sound: any = {
    fizz: (...a: number[]) => { got.fizz = a; }, chime: (t: number) => { (got.chimes ??= []).push(t); },
    winTune: (notes: any[], chord: number[], at: number) => { got.tune = { notes, chord, at }; },
    stopFinale() {},
  };
  const d = createSoundDriver(sound, () => 0);
  d.view({ phase: "results", results: { step: "awards" } });
  d.finaleShown(CUES, false, 0.05);
  assert.ok(near(got.fizz[0], 0.35) && near(got.fizz[1], 4.4) && near(got.fizz[2], 3.08));
  assert.ok(near(got.chimes[0], 3.15) && near(got.chimes[1], 4.35));
  assert.ok(near(got.tune.notes[0].sec, 6.35) && near(got.tune.at, 7.3));
  assert.deepEqual(got.tune.chord, CUES.chord);

  const late: any = {};
  const d2 = createSoundDriver({ ...sound, fizz: (...a: number[]) => { late.fizz = a; } }, () => 0);
  d2.view({ phase: "results", results: { step: "awards" } });
  d2.finaleShown(CUES, false, 1);
  assert.ok(near(late.fizz[0], 0) && near(late.fizz[1], 3.8) && near(late.fizz[2], 2.48), "joins the flame, ending with it");
});

/** The driver's calls to a recording sound, for finaleShown at `elapsedSec`. */
function lateFinale(elapsedSec: number) {
  const got: any = { fizz: null, chimes: [], tune: null };
  const sound: any = {
    fizz: (...a: number[]) => { got.fizz = a; }, chime: (t: number) => { got.chimes.push(t); },
    winTune: (notes: any[], chord: number[], at: number) => { got.tune = { notes, chord, at }; },
    stopFinale() {},
  };
  const d = createSoundDriver(sound, () => 0);
  d.view({ phase: "results", results: { step: "awards" } });
  d.finaleShown(CUES, false, elapsedSec);
  return got;
}

test("finaleShown 5 s late: no fizz or chimes left, the whole tune still to come", () => {
  const got = lateFinale(5);
  assert.equal(got.fizz, null, "the lap is over: no fizz");
  assert.deepEqual(got.chimes, []);
  assert.deepEqual(got.tune.notes.map((n: any) => n.hz), CUES.notes.map((n) => n.hz));
  assert.ok(near(got.tune.notes[0].sec, 1.4));
  assert.ok(near(got.tune.at, 2.35));
});

test("finaleShown 7 s late: only the notes still to come and the chord, never stacked at once", () => {
  const got = lateFinale(6.45);
  assert.deepEqual(got.tune.notes.map((n: any) => n.hz), [784, 1175], "the first note has passed");
  assert.ok(got.tune.notes.every((n: any) => n.sec >= 0));
  const g7 = lateFinale(7);
  assert.deepEqual(g7.tune.notes, [], "every note has passed");
  assert.ok(near(g7.tune.at, 0.35));
  assert.deepEqual(g7.tune.chord, CUES.chord);
  const g8 = lateFinale(8);
  assert.deepEqual(g8.tune.notes, []);
  assert.deepEqual(g8.tune.chord, [], "the burst has passed: no chord");
});

test("finaleShown part-way through the lap: the fizz joins the flame and ends with it; past the lap, none", () => {
  const got = lateFinale(4);
  assert.ok(near(got.fizz[0], 0) && near(got.fizz[1], 0.8), "0.8 s of lap left");
  assert.deepEqual(got.chimes.length, 1, "only second place's chime is still to come");
  assert.equal(lateFinale(4.8).fizz, null);
});

test("fizz and winTune play nothing already past", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  a.log.length = 0;
  s.fizz(0, 0, 0);
  s.winTune([{ hz: 523, sec: -0.1 }], [523, 784], -0.2);
  assert.deepEqual([...a.log], []);
});

test("results that arrive on the words step (Show words during the hold) never start the finale's sound", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(classic([]));
  d.view({ phase: "results", results: { step: "words" } });
  calls.order.length = 0;
  d.finaleShown(CUES, false);
  d.finaleShown(CUES, true);
  assert.deepEqual(calls.order, [], "no fizz, chime or tune over the wall");
  d.view(classic([])); // the next game plays its finale as usual
  d.view({ phase: "results", results: { step: "awards" } });
  calls.order.length = 0;
  d.finaleShown(CUES, false);
  assert.deepEqual(calls.order, ["fizz", "chime", "chime", "winTune"]);
});

test("explode: three layers, a snap, a triangle body and a crackle blast, peaking at 0.16, 0.26 and 0.22", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  const gainsBefore = a.gains.length;
  const startsBefore = a.starts.length;
  s.explode();
  const starts = a.starts.slice(startsBefore);
  assert.equal(starts.filter((x) => x.kind === "noise").length, 2, "the snap and the crackle");
  const osc = starts.filter((x) => x.kind === "osc");
  assert.equal(osc.length, 1, "one body");
  assert.ok(a.oscTypes.includes("triangle"));
  assert.equal(osc[0].hz, 150);
  const peaks = a.gains.slice(gainsBefore).map((g) => g.gain.peak).sort((x, y) => x - y);
  assert.deepEqual(peaks, [0.16, 0.22, 0.26]);
  assert.ok(peaks.every((p) => p <= 0.26), "nothing above 0.26");
});

test("part B: a heart-up moment plays one rising note", () => {
  const { calls, sound } = countingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(classic([]));
  d.view(classic([{ kind: "heart-up", pids: ["a"] }]));
  assert.deepEqual(calls.order, ["rise"]);
  d.view(classic([]));
  assert.deepEqual(calls.order, ["rise"]);
});

test("part B: rise builds one rising sine note", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  s.rise();
  assert.deepEqual(a.oscTypes, ["sine"]);
});
