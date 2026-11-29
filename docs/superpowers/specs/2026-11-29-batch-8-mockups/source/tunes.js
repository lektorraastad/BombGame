// Five ideas for the winner's tune (mockups). Each is played into `out` on an offline context.
// times: { name: when the winner's tiles start popping in (s), step: s between tiles, pop: the burst (s) }.
const PEAK = 0.18, SILENT = 0.0001;
/** One note, as sound.js's note(), at an absolute time; vib: a flame-like wobble in Hz. */
function n(ctx, out, { type = "triangle", from, to, gain = PEAK, at, dur, vib = 0 }) {
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(from, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
  if (vib) { const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = vib; lg.gain.value = from * 0.012; lfo.connect(lg).connect(osc.frequency); lfo.start(at); lfo.stop(at + dur + 0.02); }
  g.gain.setValueAtTime(SILENT, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.01); g.gain.exponentialRampToValueAtTime(SILENT, at + dur);
  osc.connect(g).connect(out); osc.start(at); osc.stop(at + dur + 0.02);
}
/** A short burst of noise (a pop or a hiss). */
function noise(ctx, out, { at, dur, gain, type = "highpass", freq = 2000 }) {
  const len = Math.ceil(ctx.sampleRate * dur), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(SILENT, at + dur);
  s.connect(f).connect(g).connect(out); s.start(at); s.stop(at + dur);
}
const C5 = 523, D5 = 587, E5 = 659, G5 = 784, A5 = 880, C6 = 1047, D6 = 1175, E6 = 1319, G6 = 1568, A6 = 1760;

export const TUNES = {
  /** 1. The chime, grown up: the correct-word chime three times, a step higher each time, then a held chord. */
  chime(ctx, out, { pop }) {
    [[G5, C6], [C6, E6], [E6, G6]].forEach(([a, b], k) => { const t = pop + k * 0.2;
      n(ctx, out, { from: a, at: t, dur: 0.14 }); n(ctx, out, { from: b, at: t + 0.08, dur: k === 2 ? 0.9 : 0.2 }); });
    for (const f of [C5, E5, G5]) n(ctx, out, { from: f, gain: PEAK * 0.5, at: pop + 0.48, dur: 0.9 });
  },
  /** 2. The bomb holds its breath: three slowing ticks while the winner walks in, a silence, then a bright strummed chord. */
  breath(ctx, out, { pop }) {
    [-1.5, -1.0, -0.4].forEach((d, k) => n(ctx, out, { type: "sine", from: k % 2 ? 1000 : 1300, gain: PEAK * 0.9, at: pop + d, dur: 0.05 }));
    [C5, E5, G5, C6, E6].forEach((f, k) => n(ctx, out, { from: f, at: pop + k * 0.03, dur: 1.0, gain: PEAK * 0.7 }));
  },
  /** 3. The winner's own tune: each letter of the name is a note (a five-note scale, so it always sounds nice). */
  name(ctx, out, { name, step, pop }, word = "Ingrid") {
    const SCALE = [C5, D5, E5, G5, A5, C6, D6, E6, G6, A6];
    const letters = [...word.toLowerCase()].filter((c) => /[a-z]/.test(c)), notes = letters.map((c) => SCALE[(c.charCodeAt(0) - 97) % 10]);
    notes.forEach((f, k) => n(ctx, out, { from: f, at: name + k * step, dur: 0.16 }));
    // On the burst: the name's first and last notes together, over a C chord.
    for (const f of [C5, G5, notes[0], notes[notes.length - 1]]) n(ctx, out, { from: f, at: pop, dur: 0.9, gain: PEAK * 0.55 });
  },
  /** 4. Fuse to fireworks: a rising whistle like a rocket, a soft pop, then sparkles as the letter tiles fly. */
  fireworks(ctx, out, { pop }) {
    n(ctx, out, { type: "sine", from: 700, to: 2600, gain: PEAK * 0.6, at: pop - 0.55, dur: 0.55 });
    noise(ctx, out, { at: pop - 0.55, dur: 0.55, gain: 0.04, type: "bandpass", freq: 3000 });
    noise(ctx, out, { at: pop, dur: 0.12, gain: 0.35, type: "lowpass", freq: 1400 });
    const SP = [G6, A6, C6 * 2, D6 * 2, E6 * 2];
    for (let i = 0; i < 16; i++) n(ctx, out, { type: "sine", from: SP[(i * 7) % 5], gain: PEAK * 0.45, at: pop + 0.05 + i * 0.055, dur: 0.12 });
  },
  /** 5. "Word-fi-re": three notes in the rhythm of the game's name, the last one held and flickering like a flame. */
  wordfire(ctx, out, { pop }) {
    n(ctx, out, { from: G5, at: pop, dur: 0.14 });
    n(ctx, out, { from: C6, at: pop + 0.16, dur: 0.14 });
    n(ctx, out, { from: E6, at: pop + 0.32, dur: 0.9, vib: 7 });
    n(ctx, out, { from: C5, at: pop + 0.32, dur: 0.9, gain: PEAK * 0.45 });
    n(ctx, out, { from: G5, at: pop + 0.32, dur: 0.9, gain: PEAK * 0.45 });
  },
};
