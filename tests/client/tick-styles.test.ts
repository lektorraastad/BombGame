import { test } from "node:test";
import assert from "node:assert/strict";
import { TICK_TOCK } from "../../public/app/tick-styles.js";

/** A fake AudioContext that records nodes, starts, stops, connections, gains and pitches. */
function fakeAudio() {
  const started: string[] = [];
  const stopped: string[] = [];
  const gains: number[] = [];
  const pitches: number[] = [];
  const connections: unknown[] = [];
  const destination = { kind: "destination" };
  const out = { kind: "out" };
  const param = (record?: number[]) => ({
    value: 0,
    setValueAtTime(v: number) { record?.push(v); },
    linearRampToValueAtTime(v: number) { record?.push(v); },
    exponentialRampToValueAtTime(v: number) { record?.push(v); },
    setTargetAtTime(v: number) { record?.push(v); },
  });
  const built: any[] = [];
  const node = (kind: string) => {
    const n: any = {
      kind,
      type: "",
      buffer: null as unknown,
      Q: param(),
      playbackRate: param(),
      loop: false,
      connect(to: unknown) { connections.push(to); n.connectedTo.push(to); return to; },
      connectedTo: [] as unknown[],
      start() { started.push(kind); },
      stop() { stopped.push(kind); },
    };
    n.gain = param(kind === "gain" ? gains : undefined);
    n.frequency = param(kind === "osc" ? pitches : undefined);
    built.push(n);
    return n;
  };
  const ctx = {
    currentTime: 2,
    sampleRate: 8000,
    destination,
    createOscillator: () => node("osc"),
    createGain: () => node("gain"),
    createBiquadFilter: () => node("filter"),
    createBufferSource: () => node("noise"),
    createBuffer: (_ch: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  };
  return { ctx, out, destination, started, stopped, gains, pitches, connections, built };
}

test("the tick-tock style builds nodes, starts them and connects only to out", () => {
  const style = TICK_TOCK;
  const id = "tick-tock";
  {
    assert.ok(style.label.length > 0, `${id} has a label`);
    const peak: Record<string, number> = {};
    const pitch: Record<string, number> = {};
    for (const urgent of [false, true]) {
      const a = fakeAudio();
      // Two calls, so both pitches show.
      style.play(a.ctx, a.out, urgent);
      style.play(a.ctx, a.out, urgent);
      assert.ok(a.started.length > 0, `${id} ${urgent ? "urgent" : "calm"} starts a node`);
      assert.equal(a.stopped.length, a.started.length, `${id} stops every node it starts`);
      assert.ok(!a.connections.includes(a.destination), `${id} never connects to the speakers directly`);
      assert.ok(a.connections.includes(a.out), `${id} connects to out`);
      for (const to of a.connections) assert.ok(to === a.out || a.built.includes(to), `${id} connects only inside its graph`);
      assert.ok(a.gains.length > 0, `${id} sets a gain`);
      peak[String(urgent)] = Math.max(...a.gains);
      pitch[String(urgent)] = a.pitches.length ? Math.max(...a.pitches) : 0;
    }
    assert.ok(peak.true <= peak.false * 1.25 + 1e-9, `${id}: urgent gain ${peak.true} is at most 1.25x calm ${peak.false}`);
    assert.ok(pitch.true <= pitch.false * 1.2 + 1e-9, `${id}: urgent pitch ${pitch.true} is at most 1.2x calm ${pitch.false}`);
  }
});

test("tick-tock alternates two close pitches", () => {
  const a = fakeAudio();
  TICK_TOCK.play(a.ctx, a.out, false);
  const first = a.pitches[0];
  a.pitches.length = 0;
  TICK_TOCK.play(a.ctx, a.out, false);
  const second = a.pitches[0];
  assert.notEqual(first, second);
  assert.ok(Math.max(first, second) / Math.min(first, second) < 1.3, "close pitches");
});

test("the sound upgrade: with both recordings, tick-tock alternates tick.wav (0.55) and tock.wav (0.48); urgent at rate 1.05", () => {
  const a = fakeAudio();
  const files = { tick: { file: "tick.wav" }, tock: { file: "tock.wav" } };
  const got: [string, number, number][] = [];
  for (const urgent of [false, false, true, true]) {
    const before = a.built.length;
    TICK_TOCK.play(a.ctx, a.out, urgent, files);
    const made = a.built.slice(before);
    const src = made.find((n) => n.kind === "noise");
    const gain = made.find((n) => n.kind === "gain");
    assert.ok(src && gain, "a buffer source through a gain");
    assert.ok(gain.connectedTo.includes(a.out), "into out");
    got.push([src.buffer.file, gain.gain.value, src.playbackRate.value]);
  }
  assert.notEqual(got[0][0], got[1][0], "alternating");
  for (const [file, gain] of got) assert.equal(gain, file === "tick.wav" ? 0.55 : 0.48);
  assert.deepEqual(got.map((g) => g[2]), [1, 1, 1.05, 1.05]);
  assert.equal(a.pitches.length, 0, "no synthesised blip");
});

test("the sound upgrade: without both recordings, tick-tock is today's blips", () => {
  for (const files of [undefined, null, { tick: { file: "tick.wav" } }, { tock: { file: "tock.wav" } }]) {
    const a = fakeAudio();
    TICK_TOCK.play(a.ctx, a.out, false, files as any);
    assert.equal(a.pitches.length, 1, "one sine blip");
  }
});
