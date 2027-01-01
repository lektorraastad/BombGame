import { test } from "node:test";
import assert from "node:assert/strict";
import { createSound, createSoundDriver, nextLevel, readLevel, LEVEL_GAIN } from "../../public/app/sound.js";

/** A fake AudioContext that records which sounds were built and started, when, and what connects where. An old browser has no limiter. */
function fakeAudio(opts: { limiter?: boolean } = {}) {
  const log: string[] = [];
  let made = 0;
  const gains: any[] = [];
  const oscTypes: string[] = [];
  /** Every start, in order: the node's kind, its time, and the oscillator's frequency. */
  const starts: { kind: string; t: number; hz: number }[] = [];
  const disconnected: any[] = [];
  const limiters: any[] = [];
  const param = () => {
    const p = {
      value: 0, first: undefined as number | undefined, peak: 0,
      setValueAtTime(v: number) { if (p.first === undefined) p.first = v; p.peak = Math.max(p.peak, v); },
      linearRampToValueAtTime(v: number) { p.peak = Math.max(p.peak, v); },
      exponentialRampToValueAtTime(v: number) { p.peak = Math.max(p.peak, v); },
    };
    return p;
  };
  /** Every recorded file started, with its time, rate, loop and the gain it goes through. */
  const played = [] as { file: string; t: number; rate: number; loop: boolean; gain: number; via: any; filters: any[] }[];
  const node = (kind: string) => ({
    kind,
    frequency: param(),
    gain: param(),
    Q: param(),
    playbackRate: param(),
    loop: false,
    type: "",
    buffer: null as unknown,
    to: [] as unknown[],
    connect(t: unknown) { this.to.push(t); return t; },
    disconnect() { disconnected.push(this); },
    start(t = 0) {
      log.push(`start:${kind}`);
      starts.push({ kind, t, hz: this.frequency.first ?? 0 });
      if (kind === "osc") oscTypes.push(this.type);
      const file = (this.buffer as { file?: string } | null)?.file;
      if (file) {
        // The gain it goes through, past any filter on the way.
        const filters: any[] = [];
        let via = this.to[0] as any;
        for (; via?.kind === "filter"; via = via.to[0]) filters.push(via);
        played.push({ file, t, rate: this.playbackRate.value || 1, loop: this.loop, gain: via?.gain?.value ?? 0, via, filters });
      }
    },
    stop() {},
  });
  const destination = { kind: "destination" };
  const factory = () => {
    made++;
    return {
      ...(opts.limiter === false ? {} : {
        createDynamicsCompressor: () => {
          const l = { ...node("limiter"), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() };
          limiters.push(l);
          return l;
        },
      }),
      currentTime: 0,
      sampleRate: 8000,
      state: "suspended",
      destination,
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
      // The fake bytes are { file } (see filesFrom); "bad" ones fail to decode.
      decodeAudioData: (bytes: any) => (bytes?.bad ? Promise.reject(new Error("bad")) : Promise.resolve({ file: bytes.file, duration: 1 })),
    };
  };
  return { factory: factory as any, log, made: () => made, gains, oscTypes, starts, disconnected, played, limiters, destination };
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
  assert.deepEqual(LEVEL_GAIN, { normal: 0.85, quiet: 0.28, off: 0 });
});

test('setLevel("off") silences and "quiet" lowers', () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.setLevel("quiet"); // before unlock: applied when the master gain is made
  s.unlock();
  const master = a.gains[0];
  assert.ok(master, "a master gain node is made on unlock");
  assert.equal(master.gain.value, LEVEL_GAIN.quiet);
  s.setLevel("off");
  assert.equal(master.gain.value, 0);
  s.setLevel("quiet");
  assert.equal(master.gain.value, LEVEL_GAIN.quiet);
  s.setLevel("normal");
  assert.equal(master.gain.value, LEVEL_GAIN.normal);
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
      place: rec("place"), award: rec("award"), join: rec("join"), resetJoins: rec("resetJoins"),
      gameStart: rec("gameStart"), suddenDeath: rec("suddenDeath"), loaded: () => Promise.resolve(),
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
  now = 699; d.step(null);
  assert.deepEqual(calls.order, ["explode"]);
  now = 700; d.step(null); // the sound upgrade: 0.7 s after the bang (was 0.35 s)
  assert.deepEqual(calls.order, ["explode", "fall"]);
  d.step(null);
  assert.deepEqual(calls.order, ["explode", "fall"], "fall only once");
  d.finaleShown(CUES, false);
  assert.deepEqual(calls.order, ["explode", "fall", "fizz", "place", "place", "winTune"]);
  d.finaleShown(CUES, false);
  assert.equal(calls.order.length, 6, "the finale's sound once per game");
  d.view(classic([])); // a new game
  calls.order.length = 0;
  d.finaleShown(CUES, false);
  assert.deepEqual(calls.order, ["fizz", "place", "place", "winTune"]);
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
  now = 800; d.step(9000);
  assert.ok(!calls.order.includes("fall"));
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
  chord: [523, 784, 1568, 1175], popSec: 7.35, cardsSec: [] as number[],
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
  const trim = a.limiters[0].to[0]; // the limiter's own gain, after the master
  assert.ok(a.gains.filter((g) => g !== master && g !== trim && g !== finale[0]).every((g) => g.to.includes(finale[0])));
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
  assert.deepEqual(two.calls.order.filter((o) => o !== "resetJoins"), ["stopFinale"]);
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
    fizz: (...a: number[]) => { got.fizz = a; }, place: (t: number) => { (got.chimes ??= []).push(t); }, award() {},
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
    fizz: (...a: number[]) => { got.fizz = a; }, place: (t: number) => { got.chimes.push(t); }, award() {},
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
  assert.deepEqual(calls.order, ["fizz", "place", "place", "winTune"]);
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

test("part B: a heart-up moment plays one rising note (the sound upgrade: 0.7 s later)", () => {
  const { calls, sound } = countingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view(classic([], { paused: true }));
  d.view(classic([{ kind: "heart-up", pids: ["a"] }], { paused: true }));
  assert.deepEqual(calls.order, []);
  now = 700; d.step(null);
  assert.deepEqual(calls.order, ["rise"]);
  d.view(classic([], { paused: true }));
  d.step(null);
  assert.deepEqual(calls.order, ["rise"]);
});

test("part B: rise builds one rising sine note", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  s.rise();
  assert.deepEqual(a.oscTypes, ["sine"]);
});

// ---- the sound upgrade: recorded files (docs/sounds/handover.md) ----

import { readdirSync } from "node:fs";
import {
  SOUND_FILES, nearestRecording, joinNotes, awardRate, pickExplosion, JOIN_GLOCK_HZ,
} from "../../public/app/sound.js";

/** A loader that hands out fake bytes for each file; the names in `fail` never arrive, those in `bad` don't decode. */
function filesFrom(opts: { fail?: string[]; bad?: string[] } = {}) {
  const asked: string[] = [];
  const load = (file: string) => {
    asked.push(file);
    if (opts.fail?.includes(file)) return Promise.reject(new Error("404"));
    return Promise.resolve({ file, bad: opts.bad?.includes(file) === true } as any);
  };
  return { load, asked };
}

/** A sound with every file decoded. */
async function recorded(opts: { fail?: string[]; bad?: string[]; random?: () => number } = {}) {
  const a = fakeAudio();
  const f = filesFrom(opts);
  const s = createSound(a.factory, undefined, f.load, opts.random);
  s.unlock();
  await s.loaded();
  a.played.length = 0;
  return { a, s, f };
}

const semis = (a: number, b: number) => 12 * Math.log2(a / b);

test("the 20 files the game plays are all in public/sounds", () => {
  const onDisk = new Set(readdirSync(new URL("../../public/sounds/", import.meta.url)));
  assert.equal(SOUND_FILES.length, 20);
  assert.equal(new Set(SOUND_FILES).size, 20);
  for (const f of SOUND_FILES) assert.ok(onDisk.has(f), `${f} is in public/sounds`);
});

test("the files are asked for at once, and decoded only once the first click unlocks audio", async () => {
  const a = fakeAudio();
  const f = filesFrom();
  const s = createSound(a.factory, undefined, f.load);
  assert.deepEqual([...f.asked].sort(), [...SOUND_FILES].sort(), "fetched while the page loads (the lobby)");
  assert.equal(a.made(), 0, "no AudioContext before the click");
  s.unlock();
  await s.loaded();
  s.explode();
  assert.equal(a.played.length, 1);
  assert.ok(/^explosion-[123]\.mp3$/.test(a.played[0].file));
});

test("nearestRecording takes the nearer recording in semitones, at rate wanted ÷ measured", () => {
  const bells = [{ file: "note-bells.mp3", hz: 527 }, { file: "note-bells-g6.mp3", hz: 1574 }];
  assert.deepEqual(nearestRecording(783.99, bells), { file: "note-bells.mp3", rate: 783.99 / 527 });
  assert.deepEqual(nearestRecording(1568, bells), { file: "note-bells-g6.mp3", rate: 1568 / 1574 });
  const glock = [{ file: "note-glock.mp3", hz: 1054 }, { file: "note-glock-g6.mp3", hz: 1573 }];
  assert.deepEqual(nearestRecording(523.25, glock), { file: "note-glock.mp3", rate: 523.25 / 1054 }, "a low letter: C6 down an octave");
  assert.equal(nearestRecording(1000, []), null);
});

test("joinNotes: C, D, E, G, A each in the octave nearest f × 2^octave", () => {
  for (const [f, o] of [[3985, -1], [8234, -2], [1573, -1]] as const) {
    const target = f * 2 ** o;
    const notes = joinNotes(f, o);
    assert.equal(notes.length, 5);
    // C, D, E, G, A: 0, 2, 4, 7, 9 semitones above some C.
    [0, 2, 4, 7, 9].forEach((pc, i) => {
      const fromC = (((Math.round(semis(notes[i], 261.6256)) % 12) + 12) % 12);
      assert.equal(fromC, pc, `note ${i} of ${f}`);
      assert.ok(Math.abs(semis(notes[i], target)) <= 6 + 1e-9, `within half an octave of ${target}`);
    });
  }
  assert.deepEqual(JOIN_GLOCK_HZ, [523.25, 587.35, 659.25, 784, 880], "the glockenspiel: the tune's C6–A6, an octave down");
});

test("awardRate climbs G, A, C, D, E, G and round again from a 7th card", () => {
  const steps = [0, 2, 5, 7, 9, 12, 0, 2];
  steps.forEach((st, k) => assert.ok(Math.abs(awardRate(k) - 2 ** (st / 12)) < 1e-12, `card ${k}`));
});

test("pickExplosion never picks the same one twice in a row", () => {
  for (let r = 0; r < 1; r += 0.05) {
    for (const last of [-1, 0, 1, 2]) {
      const i = pickExplosion(3, last, () => r);
      assert.ok(i >= 0 && i < 3);
      assert.notEqual(i, last);
    }
  }
  assert.equal(pickExplosion(1, 0, () => 0.9), 0, "with one, that one");
});

test("explode: one recording at gain 0.8, picked at random, never the same twice in a row, all three used", async () => {
  let x = 0;
  const { a, s } = await recorded({ random: () => ((x = (x * 9301 + 49297) % 233280) / 233280) });
  for (let i = 0; i < 30; i++) s.explode();
  assert.equal(a.played.length, 30);
  assert.ok(a.played.every((p) => p.gain === 0.8));
  for (let i = 1; i < 30; i++) assert.notEqual(a.played[i].file, a.played[i - 1].file);
  assert.deepEqual([...new Set(a.played.map((p) => p.file))].sort(), ["explosion-1.mp3", "explosion-2.mp3", "explosion-3.mp3"]);
  assert.equal(a.starts.filter((p) => p.kind === "osc").length, 0, "no synthesised boom");
});

test("the moment sounds: their files, gains and rates", async () => {
  const { a, s } = await recorded();
  const master = a.gains[0];
  s.chime();
  s.fall();
  s.rise();
  s.patter();
  s.gameStart();
  s.suddenDeath();
  const got = a.played.map((p) => [p.file, p.gain, p.rate]);
  assert.deepEqual(got, [
    ["chime.wav", 0.5, 1],
    ["heart-lost-a.mp3", 0.6, 2],
    ["heart-gained.mp3", 0.7, 0.5],
    ["patter-vibes.wav", 0.55, 1],
    ["game-start.mp3", 0.7, 1],
    ["sudden-death.mp3", 0.7, 1],
  ]);
  assert.ok(a.played.every((p) => p.via.to.includes(master)), "all through the master gain (Normal, Quiet, Off)");
  assert.equal(a.starts.filter((p) => p.kind === "osc").length, 0);
});

test("tick and tock alternate, 0.55 and 0.48; the last 3 s at rate 1.05", async () => {
  const { a, s } = await recorded();
  s.tick(false);
  s.tick(false);
  s.tick(true);
  s.tick(true);
  const ticks = a.played.map((p) => [p.file, p.gain, p.rate]);
  const first = ticks[0][0];
  assert.ok(first === "tick.wav" || first === "tock.wav");
  assert.notEqual(ticks[1][0], first);
  for (const [file, gain] of ticks) assert.equal(gain, file === "tick.wav" ? 0.55 : 0.48);
  assert.deepEqual(ticks.map((t) => t[2]), [1, 1, 1.05, 1.05]);
});

test("only the last 3 s's ticks are softened: a peaking filter, 2700 Hz, Q 0.9, -3 dB", async () => {
  const { a, s } = await recorded();
  s.tick(false);
  s.tick(false);
  s.tick(true);
  s.tick(true);
  assert.deepEqual(a.played.map((p) => p.filters.length), [0, 0, 1, 1]);
  for (const p of a.played.slice(2)) {
    const f = p.filters[0];
    assert.deepEqual([f.type, f.frequency.value, f.Q.value, f.gain.value], ["peaking", 2700, 0.9, -3]);
  }
  assert.ok(a.played.every((p) => p.via.to.includes(a.gains[0])), "all into the master gain");
});

test("bombs that go off together: 0.09 s apart, sharing the level; one alone is unchanged", async () => {
  const { a, s } = await recorded();
  s.explode();
  s.explode(0, 1);
  assert.deepEqual(a.played.map((p) => [p.t, p.gain]), [[0, 0.8], [0, 0.8]]);
  a.played.length = 0;
  for (let k = 0; k < 3; k++) s.explode(k, 3);
  a.played.forEach((p, k) => {
    assert.ok(near(p.t, 0.09 * k), `bang ${k} at ${p.t}`);
    assert.ok(near(p.gain, 0.8 / Math.sqrt(3)));
  });
  assert.equal(a.played.length, 3);
});

test("the synthesised boom is spaced and shares the level too", () => {
  const a = fakeAudio();
  const s = createSound(a.factory);
  s.unlock();
  const gainsBefore = a.gains.length;
  s.explode(2, 4);
  assert.equal(a.starts.length, 3);
  assert.ok(a.starts.every((x) => near(x.t, 0.18)), "every layer 2 × 0.09 s later");
  const peaks = a.gains.slice(gainsBefore).map((g) => g.gain.peak).sort((x, y) => x - y);
  [0.08, 0.11, 0.13].forEach((want, i) => assert.ok(near(peaks[i], want), `half the level: ${peaks[i]}`));
});

test("a limiter sits between the master gain and the speakers, and adds no level of its own", () => {
  const a = fakeAudio();
  createSound(a.factory).unlock();
  const [master, trim] = a.gains;
  assert.equal(a.limiters.length, 1);
  const l = a.limiters[0];
  assert.deepEqual(master.to, [l], "the master goes only into the limiter");
  assert.deepEqual(l.to, [trim]);
  assert.deepEqual(trim.to, [a.destination]);
  assert.deepEqual([l.threshold, l.ratio, l.knee, l.attack, l.release].map((p) => p.value), [-3, 20, 0, 0.002, 0.12]);
  // The browser turns a compressor's output up by (1 / its gain at full level) ^ 0.6; the trim undoes exactly that.
  const fullLevelDb = -3 + 3 / 20;
  assert.ok(near(trim.gain.value * (1 / 10 ** (fullLevelDb / 20)) ** 0.6, 1));
});

test("a browser without a limiter plays straight to the speakers", () => {
  const a = fakeAudio({ limiter: false });
  const s = createSound(a.factory);
  s.unlock();
  assert.deepEqual(a.gains[0].to, [a.destination]);
  s.explode();
  assert.ok(a.log.includes("start:noise"));
});

test("the fizz: the loop from 0.4 s, up to 0.5, down to 0.2 from 70% of the lap, through the finale's gain", async () => {
  const { a, s } = await recorded();
  const master = a.gains[0];
  s.fizz(0.4, 4.4, 3.08);
  assert.equal(a.played.length, 1);
  const f = a.played[0];
  assert.equal(f.file, "fizz-loop.wav");
  assert.equal(f.loop, true);
  assert.ok(near(f.t, 0.4));
  assert.equal(f.via.gain.peak, 0.5);
  assert.ok(f.via.to[0] !== master && f.via.to[0].to.includes(master), "into the finale's gain");
});

test("places on tubular bells (G5 from C5 pitched up), the tune on glockenspiel, the chord on bells", async () => {
  const { a, s } = await recorded();
  s.place(3.2);
  s.winTune([{ hz: 523.25, sec: 6.4 }, { hz: 1568, sec: 6.475 }, { hz: 1568, sec: 6.475 }], [523.25, 784, 1568], 7.35);
  const [place, ...rest] = a.played;
  assert.deepEqual([place.file, place.gain], ["note-bells.mp3", 0.55]);
  assert.ok(near(place.rate, 783.99 / 527));
  assert.ok(near(place.t, 3.2));
  const tune = rest.filter((p) => p.file.startsWith("note-glock"));
  assert.deepEqual(tune.map((p) => p.file), ["note-glock.mp3", "note-glock-g6.mp3", "note-glock-g6.mp3"]);
  assert.deepEqual(tune.map((p) => p.gain), [0.54, 0.27, 0.27], "notes that start together share the level");
  const chord = rest.filter((p) => p.file.startsWith("note-bells"));
  assert.equal(chord.length, 3);
  assert.ok(chord.every((p) => p.gain === 0.4 && near(p.t, 7.35)));
  assert.equal(a.starts.filter((p) => p.kind === "osc").length, 0, "no triangle notes");
});

test("award cards: award.wav at 0.45, climbing", async () => {
  const { a, s } = await recorded();
  for (let k = 0; k < 4; k++) s.award(9.95 + 0.16 * k, k);
  assert.deepEqual(a.played.map((p) => p.file), Array(4).fill("award.wav"));
  assert.ok(a.played.every((p) => p.gain === 0.45));
  a.played.forEach((p, k) => {
    assert.ok(near(p.rate, awardRate(k)));
    assert.ok(near(p.t, 9.95 + 0.16 * k));
  });
});

test("joins: four instruments at random, never the same twice in a row; the notes climb C, D, E, G, A across them", async () => {
  let x = 7;
  const { a, s } = await recorded({ random: () => ((x = (x * 9301 + 49297) % 233280) / 233280) });
  for (let i = 0; i < 12; i++) s.join(false);
  assert.equal(a.played.length, 12);
  const inst = (f: string) => (f.startsWith("note-glock") ? "glock" : f);
  for (let i = 1; i < 12; i++) assert.notEqual(inst(a.played[i].file), inst(a.played[i - 1].file));
  assert.deepEqual([...new Set(a.played.map((p) => inst(p.file)))].sort(), ["glock", "join-bellshigh.wav", "join-handbell.wav", "join-quizbell.wav"]);
  const measured: Record<string, [number, number]> = {
    "join-handbell.wav": [3985, -1], "join-quizbell.wav": [8234, -2], "join-bellshigh.wav": [1573, -1],
  };
  a.played.forEach((p, i) => {
    const step = i % 5;
    const want = p.file.startsWith("note-glock")
      ? JOIN_GLOCK_HZ[step] / (p.file === "note-glock.mp3" ? 1054 : 1573)
      : joinNotes(...measured[p.file])[step] / measured[p.file][0];
    assert.ok(near(p.rate, want), `join ${i} (${p.file}) at its note`);
    assert.equal(p.gain, p.file.startsWith("note-glock") ? 0.54 : 0.6);
  });
});

test("joins: the glockenspiel's soft bell is 0.7 × its own gain", async () => {
  const { a, s } = await recorded({ random: () => 0.99 }); // the last instrument: the glockenspiel
  s.join(true);
  assert.ok(a.played[0].file.startsWith("note-glock"));
  assert.ok(near(a.played[0].gain, 0.54 * 0.7));
});

test("joins: soft is 0.7 × the gain; resetJoins starts at C again", async () => {
  const { a, s } = await recorded({ random: () => 0 });
  s.join(true);
  assert.ok(near(a.played[0].gain, (a.played[0].file.startsWith("note-glock") ? 0.54 : 0.6) * 0.7));
  s.join(false);
  s.resetJoins();
  s.join(false);
  const third = a.played[2];
  const c = third.file.startsWith("note-glock") ? JOIN_GLOCK_HZ[0] / (third.file === "note-glock.mp3" ? 1054 : 1573) : null;
  if (c !== null) assert.ok(near(third.rate, c));
  else {
    const m: Record<string, [number, number]> = { "join-handbell.wav": [3985, -1], "join-quizbell.wav": [8234, -2], "join-bellshigh.wav": [1573, -1] };
    assert.ok(near(third.rate, joinNotes(...m[third.file])[0] / m[third.file][0]), "back to C");
  }
});

test("fallback: a file that fails to load or decode plays today's synthesised sound", async () => {
  const { a, s } = await recorded({ fail: ["chime.wav", "tick.wav", "heart-lost-a.mp3"], bad: ["explosion-1.mp3", "explosion-2.mp3", "explosion-3.mp3", "fizz-loop.wav"] });
  s.chime();
  s.tick(false);
  s.fall();
  s.explode();
  s.fizz(0.4, 4.4, 3.08);
  assert.equal(a.played.length, 0, "none of them from a file");
  assert.ok(a.starts.filter((p) => p.kind === "osc").length >= 4, "the synthesised chime, tick, fall and boom");
  s.patter();
  assert.deepEqual(a.played.map((p) => p.file), ["patter-vibes.wav"], "the others still play their files");
});

test("fallback: the new sounds have none, so a missing file is silent; a missing join instrument is left out", async () => {
  const { a, s } = await recorded({ fail: ["game-start.mp3", "sudden-death.mp3", "award.wav", "join-handbell.wav", "join-quizbell.wav", "join-bellshigh.wav"] });
  s.gameStart();
  s.suddenDeath();
  s.award(0, 0);
  assert.equal(a.starts.length, 0, "silence");
  for (let i = 0; i < 4; i++) s.join(false);
  assert.ok(a.played.every((p) => p.file.startsWith("note-glock")), "only the glockenspiel is left");
  assert.equal(a.played.length, 4, "the same instrument may then come twice");
});

test("fallback: places and the tune fall back to triangle notes without their instruments", async () => {
  const { a, s } = await recorded({ fail: ["note-bells.mp3", "note-bells-g6.mp3", "note-glock.mp3", "note-glock-g6.mp3"] });
  s.place(1);
  s.winTune([{ hz: 523, sec: 2 }], [523, 784], 3);
  assert.deepEqual(a.played, []);
  assert.equal(a.oscTypes.filter((t) => t === "triangle").length, 2 + 1 + 2, "today's place chime, note and chord");
});

test("before the files are decoded a moment uses the synthesised sound; Off plays nothing", async () => {
  const a = fakeAudio();
  const f = filesFrom();
  const s = createSound(a.factory, undefined, f.load);
  s.unlock();
  s.explode(); // the decode hasn't finished yet
  assert.equal(a.played.length, 0);
  assert.ok(a.starts.some((p) => p.kind === "osc"));
  await s.loaded();
  s.setLevel("off");
  a.log.length = 0;
  s.explode(); s.chime(); s.gameStart(); s.join(false); s.award(0, 0); s.place(1);
  assert.deepEqual([...a.log], []);
});

// ---- the driver: the new moments ----

/** A fake sound that records every call with its arguments. */
function recordingSound() {
  const order = [] as string[];
  const args = {} as Record<string, unknown[][]>;
  const rec = (n: string) => (...xs: unknown[]) => { order.push(n); (args[n] ??= []).push(xs); };
  const sound: any = {
    unlock() {}, setLevel() {},
    tick: rec("tick"), explode: rec("explode"), chime: rec("chime"), fall: rec("fall"), rise: rec("rise"), patter: rec("patter"),
    fizz: rec("fizz"), winTune: rec("winTune"), stopFinale: rec("stopFinale"), place: rec("place"), award: rec("award"),
    join: rec("join"), resetJoins: rec("resetJoins"), gameStart: rec("gameStart"), suddenDeath: rec("suddenDeath"),
  };
  return { order, args, sound };
}

const lobby = (ids: string[], code = "ABCD") => ({ code, phase: "lobby", paused: false, lastEvent: null, moments: [], players: ids.map((id) => ({ id })) });

test("game start: from the lobby or the results into a game, never after a refresh", () => {
  const { order, sound } = recordingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(classic([], { startsInMs: 1320 })); // a refresh during the wait
  assert.deepEqual(order, []);
  d.view({ phase: "results", paused: false, lastEvent: null, moments: [], results: { step: "awards" } });
  d.view(classic([], { startsInMs: 1320 }));
  assert.deepEqual(order, ["gameStart"], "Play again");
  d.view(classic([], { startsInMs: 900 }));
  assert.deepEqual(order, ["gameStart"], "once");
  d.view(lobby(["a"]));
  d.view(classic([], { startsInMs: 1320 }));
  assert.deepEqual(order.filter((o) => o === "gameStart").length, 2);
});

test("no ticking while the turn waits for its bell; ticking from the bell", () => {
  const { order, sound } = recordingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view(lobby([]));
  d.view(classic([], { startsInMs: 1320 }));
  for (; now < 1320; now += 50) d.step(null);
  assert.ok(!order.includes("tick"));
  d.view(classic([], { bombRemainingMs: 20_000 }));
  d.step(20_000);
  assert.ok(order.includes("tick"), "the first tick with the bell");
});

test("Sudden death: its sound on the moment; its lost hearts fall at once", () => {
  const { order, sound } = recordingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(classic([]));
  d.view(classic([{ kind: "sudden-death" }, { kind: "hearts", pids: ["a"] }], { suddenDeath: true, startsInMs: 1830 }));
  assert.deepEqual(order, ["suddenDeath", "fall"]);
});

test("the heart lost to a bang falls 0.7 s after it; the bonus heart rises 0.7 s after its chime", () => {
  const { order, sound } = recordingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  const still = { paused: true }; // no ticking in the way
  d.view(classic([], still));
  d.view(classic([{ kind: "hearts", pids: ["a"] }, { kind: "explosion" }], { lastEvent: "explosion", ...still }));
  now = 699; d.step(null);
  assert.deepEqual(order, ["explode"]);
  now = 700; d.step(null);
  assert.deepEqual(order, ["explode", "fall"]);
  now = 1000;
  d.view(classic([{ kind: "word", pid: "a" }, { kind: "heart-up", pids: ["a"] }], still));
  assert.deepEqual(order, ["explode", "fall", "chime"]);
  now = 1699; d.step(null);
  assert.equal(order.length, 3);
  now = 1700; d.step(null);
  assert.deepEqual(order, ["explode", "fall", "chime", "rise"]);
  d.step(null);
  assert.equal(order.length, 4, "once");
});

test("a rising note still waiting when a new game starts is dropped", () => {
  const { order, sound } = recordingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view(classic([]));
  d.view(classic([{ kind: "word", pid: "a" }, { kind: "heart-up", pids: ["a"] }]));
  d.view({ phase: "results", paused: false, lastEvent: null, moments: [], results: { step: "awards" } });
  d.view(lobby([]));
  d.view(classic([], { startsInMs: 1320 }));
  now = 800; d.step(null);
  assert.ok(!order.includes("rise"));
});

test("joins: a student new to the room in the lobby rings; returning students and refreshes don't", () => {
  const { order, args, sound } = recordingSound();
  let now = 10_000;
  const d = createSoundDriver(sound, () => now);
  d.view(lobby(["a", "b"])); // the first view: already there
  assert.equal(order.length, 0);
  d.view(lobby(["a", "b", "c"]));
  assert.deepEqual(order, ["join"]);
  assert.deepEqual(args.join[0], [false]);
  now += 100;
  d.view(lobby(["a", "b", "c", "d"]));
  assert.equal(order.length, 1, "less than 0.16 s after: shares the last bell");
  now += 200;
  d.view(lobby(["a", "b", "c", "d", "e", "f"]));
  assert.deepEqual(args.join[1], [true], "less than 0.5 s after the last bell: soft; two in one view: one bell");
  now += 500;
  d.view(lobby(["a", "b", "c", "d", "e", "f", "g"]));
  assert.deepEqual(args.join[2], [false]);
  // A game, a student joining during it (a spectator), then back to the lobby.
  d.view(classic([], { players: [{ id: "a" }, { id: "b" }], startsInMs: 1320 }));
  now += 1000;
  d.view(classic([], { players: [{ id: "a" }, { id: "b" }, { id: "h" }] }));
  d.view({ phase: "results", paused: false, lastEvent: null, moments: [], players: [{ id: "a" }], results: { step: "awards" } });
  const before = order.filter((o) => o === "join").length;
  d.view(lobby(["a", "b", "c", "d", "e", "f", "g", "h"]));
  assert.equal(order.filter((o) => o === "join").length, before, "the class coming back makes no sound");
  assert.ok(order.includes("resetJoins"), "the notes start at C again in the new lobby");
  now += 1000;
  d.view(lobby(["a", "b", "c", "d", "e", "f", "g", "h", "i"]));
  assert.equal(order.filter((o) => o === "join").length, before + 1, "a new student does");
  // Another room on the same page: its students are new.
  now += 1000;
  d.view(lobby(["x"], "WXYZ"));
  assert.equal(order.filter((o) => o === "join").length, before + 2);
});

test("the finale's places ring on bells, and the award cards each get their sound", () => {
  const { order, args, sound } = recordingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view({ phase: "results", results: { step: "awards" } });
  d.finaleShown({ ...CUES, cardsSec: [9.95, 10.11, 10.27] }, false);
  assert.deepEqual(order, ["fizz", "place", "place", "winTune", "award", "award", "award"]);
  assert.deepEqual(args.place, [[3.2], [4.4]]);
  assert.deepEqual(args.award, [[9.95, 0], [10.11, 1], [10.27, 2]]);
});

test("the award cards late: only those still to come; with reduced motion one sound at once", () => {
  const late = recordingSound();
  const d = createSoundDriver(late.sound, () => 0);
  d.view({ phase: "results", results: { step: "awards" } });
  d.finaleShown({ ...CUES, cardsSec: [9.95, 10.11, 10.27] }, false, 10.2);
  assert.equal(late.args.award.length, 1);
  assert.ok(near(late.args.award[0][0] as number, 10.27 - 10.2));
  assert.equal(late.args.award[0][1], 2);
  const reduced = recordingSound();
  const r = createSoundDriver(reduced.sound, () => 0);
  r.view({ phase: "results", results: { step: "awards" } });
  r.finaleShown({ ...CUES, cardsSec: [9.95, 10.11] }, true);
  assert.deepEqual(reduced.args.award, [[0, 0]]);
});

test("cardsShown: results without a finale play one card sound at rate 1, once, never after a refresh or on the wall", () => {
  const { args, sound } = recordingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(classic([]));
  d.view({ phase: "results", paused: false, lastEvent: null, moments: [], results: { step: "awards" } });
  d.cardsShown();
  d.cardsShown();
  assert.deepEqual(args.award, [[0, 0]]);
  const fresh = recordingSound();
  const r = createSoundDriver(fresh.sound, () => 0);
  r.view({ phase: "results", paused: false, lastEvent: null, moments: [], results: { step: "awards" } }); // a refresh
  r.cardsShown();
  assert.equal(fresh.args.award, undefined);
  const wall = recordingSound();
  const w = createSoundDriver(wall.sound, () => 0);
  w.view(classic([]));
  w.view({ phase: "results", paused: false, lastEvent: null, moments: [], results: { step: "words" } });
  w.cardsShown();
  assert.equal(wall.args.award, undefined);
});

test("a pause right after a bang keeps the falling note; only a new game drops it", () => {
  const { order, sound } = recordingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view(classic([]));
  d.view(classic([{ kind: "hearts", pids: ["a"] }, { kind: "explosion" }], { lastEvent: "explosion" }));
  d.view(classic([], { phase: "paused", paused: true }));
  d.view(classic([]));
  now = 700; d.step(null);
  assert.ok(order.includes("fall"));
});

// ---- Groups ----

/** Groups' projector during the circles: one table per circle, nothing on the top level. */
const circles = (tables: any[], extra: any = {}) => ({ phase: "playing", paused: false, lastEvent: null, mode: { phase: "circles", groups: tables.length, stillIn: 20, finalAt: 8 }, moments: [], tables, ...extra });
const table = (id: number, extra: any = {}) => ({ id, group: id, mode: { seats: ["a", "b"], current: "a" }, prompt: { text: "st", type: "contains" }, ...extra });

test("Groups' circles: one shared tick at the calm rate, whatever each circle's fuse", () => {
  const { order, sound } = recordingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view(circles([table(1), table(2)]));
  d.view(circles([table(1, { bombRemainingMs: 2000 }), table(2, { turnElapsedMs: 30_000 })]));
  // The page passes its own countdown and tension: during the circles they are ignored.
  for (now = 0; now <= 5000; now += 50) d.step(1500, 1);
  assert.deepEqual(order.filter((o) => o === "tick").length, 5, order.join());
  // While every circle waits for the game start's bell: silent.
  order.length = 0;
  d.view(circles([table(1, { startsInMs: 1320 }), table(2, { startsInMs: 1320 })]));
  for (; now <= 8000; now += 50) d.step(null);
  assert.deepEqual(order, []);
});

test("Groups' circles: an explosion for each explosion moment", () => {
  const { order, args, sound } = recordingSound();
  const d = createSoundDriver(sound, () => 0);
  d.view(circles([table(1), table(2), table(3)]));
  d.view(circles([table(1), table(2), table(3)], { lastEvent: "explosion", moments: [{ kind: "hearts", pids: ["a", "c"] }, { kind: "explosion", table: 1 }, { kind: "explosion", table: 3 }] }));
  assert.deepEqual(order.filter((o) => o === "explode"), ["explode", "explode"]);
  assert.deepEqual(args.explode, [[0, 2], [1, 2]], "each knows its place among them");
  // One bomb: one explosion, as in Classic.
  order.length = 0;
  d.view(circles([table(1), table(2), table(3)], { lastEvent: "explosion", moments: [{ kind: "explosion", table: 2 }] }));
  assert.deepEqual(order, ["explode"]);
  assert.deepEqual(args.explode.at(-1), [0, 1]);
});

/** The final's view: one circle, the changeover holding its first turn. */
const finalView = (moments: any[], extra: any = {}) => ({ phase: "playing", paused: false, lastEvent: null, mode: { seats: ["a", "b"], current: "a", phase: "final", finalists: ["a", "b"] }, moments, startsInMs: 4000, ...extra });

test("the final: the game start's sound, timed so its bell rings as the changeover ends", () => {
  const { order, sound } = recordingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view(circles([table(1), table(2)]));
  d.view(finalView([{ kind: "final" }, { kind: "explosion" }, { kind: "hearts", pids: ["c"] }], { lastEvent: "explosion" }));
  assert.deepEqual(order, ["explode"]);
  now = 2679; d.step(null);
  assert.ok(!order.includes("gameStart"), "not yet");
  now = 2680; d.step(null);
  assert.equal(order.filter((o) => o === "gameStart").length, 1, "4000 − 1320 ms later");
  for (now = 2700; now < 6000; now += 50) d.step(null);
  assert.equal(order.filter((o) => o === "gameStart").length, 1, "once");
});

test("the final: at once when less than the bell's time is left; a pause holds it", () => {
  const { order, sound } = recordingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view(circles([table(1), table(2)]));
  d.view(finalView([{ kind: "final" }], { startsInMs: 1000 }));
  assert.deepEqual(order, ["gameStart"]);

  const p = recordingSound();
  now = 0;
  const e = createSoundDriver(p.sound, () => now);
  e.view(circles([table(1), table(2)]));
  e.view(finalView([{ kind: "final" }]));
  now = 1000;
  e.view(finalView([], { phase: "paused", paused: true, startsInMs: 3000 }));
  for (; now < 9000; now += 50) e.step(null);
  assert.ok(!p.order.includes("gameStart"), "silent while paused");
  e.view(finalView([], { startsInMs: 3000 }));
  now = 9000 + 1679; e.step(null);
  assert.ok(!p.order.includes("gameStart"));
  now = 9000 + 1680; e.step(null);
  assert.deepEqual(p.order.filter((o) => o === "gameStart"), ["gameStart"]);
});

test("the final: Sudden death during the changeover cancels the game start's sound", () => {
  const { order, sound } = recordingSound();
  let now = 0;
  const d = createSoundDriver(sound, () => now);
  d.view(circles([table(1), table(2)]));
  d.view(finalView([{ kind: "final" }]));
  now = 1000;
  d.view(finalView([{ kind: "sudden-death" }], { suddenDeath: true, startsInMs: 1830 }));
  assert.equal(order.filter((o) => o === "suddenDeath").length, 1);
  for (; now < 9000; now += 50) d.step(null);
  d.view(finalView([], { suddenDeath: true, startsInMs: null }));
  assert.ok(!order.includes("gameStart"), "Sudden death's sound plays alone");
});
