// Six booms to choose between, synthesised with WebAudio (no audio files), plus today's for comparison.
// Each one: play(ctx, out, t) builds the sound at time t into `out` and stops every node it starts.
// Throwaway mockup code for Roy to listen to; the chosen one moves into public/app/sound.js.
const SILENT = 0.0001;

const buffers = new WeakMap();
/** White, pink or brown noise, 3.2 s, made once per context. */
function noiseBuffer(ctx, kind) {
  let b = buffers.get(ctx);
  if (!b) buffers.set(ctx, (b = {}));
  if (b[kind]) return b[kind];
  const length = Math.floor(ctx.sampleRate * 3.2);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    if (kind === "brown") {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    } else if (kind === "pink") {
      // Paul Kellet's economy pink filter: equal energy per octave, so there is body between the
      // deep rumble and the hiss.
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22;
    } else data[i] = white;
  }
  return (b[kind] = buf);
}

/** A gain that rises in `attack` s to `peak`, dies away to a fiftieth of it by `end` (seconds after t), then closes. */
function envelope(ctx, t, attack, peak, end) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(peak / 50, t + end);
  g.gain.linearRampToValueAtTime(0, t + end + 0.08);
  return g;
}

/** A soft-clipping curve: it adds overtones to the thump, so small speakers that cannot play the deep note still carry it. */
let curve = null;
function warm(ctx) {
  if (!curve) {
    curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) {
      const x = (i / 512) - 1;
      curve[i] = Math.tanh(2.6 * x) / Math.tanh(2.6);
    }
  }
  const w = ctx.createWaveShaper();
  w.curve = curve;
  return w;
}

/** The low thump: an oscillator whose pitch falls. */
function thump(ctx, out, t, o) {
  const osc = ctx.createOscillator();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.from, t);
  osc.frequency.exponentialRampToValueAtTime(o.to, t + o.glide);
  const g = envelope(ctx, t, o.attack, o.gain, o.dur);
  if (o.warm) {
    const w = warm(ctx);
    osc.connect(w);
    w.connect(g);
  } else osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + o.dur + 0.1);
}

/** The body and the tail: noise through a low-pass filter that closes. */
function rumble(ctx, out, t, o) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, o.noise ?? "brown");
  const f = ctx.createBiquadFilter();
  f.type = o.filter ?? "lowpass";
  f.Q.value = o.q ?? 0.7;
  f.frequency.setValueAtTime(o.from, t);
  f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  const g = envelope(ctx, t, o.attack, o.gain, o.dur);
  src.connect(f);
  f.connect(g);
  g.connect(out);
  src.start(t, Math.random() * 0.2);
  src.stop(t + o.dur + 0.1);
  return g;
}

export const BOOMS = [
  {
    id: "today",
    name: "Today's",
    note: "For comparison: the sound the game makes now.",
    seconds: 1.2,
    play(ctx, out, t) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx, "white");
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(3200, t);
      filter.frequency.exponentialRampToValueAtTime(120, t + 1.2);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.9, t);
      gain.gain.exponentialRampToValueAtTime(SILENT, t + 1.2);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start(t);
      src.stop(t + 1.2);
      const boom = ctx.createOscillator();
      const bg = ctx.createGain();
      boom.type = "sine";
      boom.frequency.setValueAtTime(110, t);
      boom.frequency.exponentialRampToValueAtTime(35, t + 0.5);
      bg.gain.setValueAtTime(0.8, t);
      bg.gain.exponentialRampToValueAtTime(SILENT, t + 0.6);
      boom.connect(bg);
      bg.connect(out);
      boom.start(t);
      boom.stop(t + 0.6);
    },
  },
  {
    id: "1",
    name: "1. Deep boom",
    note: "A plain, round boom. The simplest fix: no hiss, a softer start, a longer tail.",
    seconds: 1.5,
    play(ctx, out, t) {
      thump(ctx, out, t, { warm: true, from: 98, to: 40, glide: 0.6, attack: 0.014, gain: 0.36, dur: 1.1 });
      thump(ctx, out, t, { type: "triangle", from: 196, to: 84, glide: 0.5, attack: 0.014, gain: 0.2, dur: 0.8 });
      rumble(ctx, out, t, { noise: "pink", from: 800, to: 130, attack: 0.02, gain: 0.5, dur: 1.4 });
    },
  },
  {
    id: "2",
    name: "2. Far away",
    note: "The softest: a boom from a distance, with no edge at all.",
    seconds: 2.0,
    play(ctx, out, t) {
      thump(ctx, out, t, { warm: true, from: 78, to: 38, glide: 0.9, attack: 0.06, gain: 0.34, dur: 1.6 });
      thump(ctx, out, t, { type: "triangle", from: 156, to: 78, glide: 0.9, attack: 0.06, gain: 0.2, dur: 1.2 });
      rumble(ctx, out, t, { noise: "pink", from: 380, to: 110, attack: 0.07, gain: 0.55, dur: 1.9 });
    },
  },
  {
    id: "3",
    name: "3. Rolling thunder",
    note: "A boom that rolls on and grumbles for a couple of seconds.",
    seconds: 2.7,
    play(ctx, out, t) {
      thump(ctx, out, t, { warm: true, from: 92, to: 38, glide: 0.8, attack: 0.02, gain: 0.34, dur: 1.3 });
      thump(ctx, out, t, { type: "triangle", from: 184, to: 80, glide: 0.7, attack: 0.02, gain: 0.18, dur: 0.9 });
      rumble(ctx, out, t, { noise: "pink", from: 650, to: 140, attack: 0.03, gain: 0.42, dur: 0.9 });
      // The roll: a second layer whose loudness wobbles, slower as it dies.
      const roll = ctx.createGain();
      roll.gain.value = 0.6;
      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(9, t);
      lfo.frequency.exponentialRampToValueAtTime(3, t + 2.6);
      const depth = ctx.createGain();
      depth.gain.value = 0.4;
      lfo.connect(depth);
      depth.connect(roll.gain);
      roll.connect(out);
      rumble(ctx, roll, t + 0.12, { noise: "pink", from: 420, to: 120, attack: 0.25, gain: 0.5, dur: 2.5 });
      lfo.start(t);
      lfo.stop(t + 2.8);
    },
  },
  {
    id: "4",
    name: "4. Whoomp",
    note: "A short breath in, then the boom. A little more cartoon, a little less bomb.",
    seconds: 1.6,
    play(ctx, out, t) {
      // The breath in: quiet noise rising for 0.16 s, cut as the boom lands.
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx, "white");
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = 1.2;
      f.frequency.setValueAtTime(180, t);
      f.frequency.exponentialRampToValueAtTime(900, t + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(SILENT, t);
      g.gain.exponentialRampToValueAtTime(0.14, t + 0.15);
      g.gain.exponentialRampToValueAtTime(SILENT, t + 0.2);
      src.connect(f);
      f.connect(g);
      g.connect(out);
      src.start(t);
      src.stop(t + 0.22);
      const b = t + 0.16;
      thump(ctx, out, b, { warm: true, from: 128, to: 42, glide: 0.45, attack: 0.012, gain: 0.36, dur: 1.0 });
      thump(ctx, out, b, { type: "triangle", from: 256, to: 88, glide: 0.4, attack: 0.012, gain: 0.2, dur: 0.7 });
      rumble(ctx, out, b, { noise: "pink", from: 900, to: 140, attack: 0.018, gain: 0.45, dur: 1.3 });
    },
  },
  {
    id: "5",
    name: "5. Boom with an echo",
    note: "A boom outdoors: it comes back twice, quieter and darker each time.",
    seconds: 2.2,
    play(ctx, out, t) {
      const dry = ctx.createGain();
      dry.connect(out);
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.36;
      const dark = ctx.createBiquadFilter();
      dark.type = "lowpass";
      dark.frequency.value = 480;
      const back = ctx.createGain();
      back.gain.value = 0.45;
      dry.connect(delay);
      delay.connect(dark);
      dark.connect(back);
      back.connect(delay); // each echo feeds the next, darker and quieter
      back.connect(out);
      // The echoes die on their own; the feedback is cut once nothing is left to hear.
      back.gain.setValueAtTime(0.45, t + 1.5);
      back.gain.linearRampToValueAtTime(0, t + 2.2);
      thump(ctx, dry, t, { warm: true, from: 102, to: 42, glide: 0.45, attack: 0.014, gain: 0.34, dur: 0.6 });
      thump(ctx, dry, t, { type: "triangle", from: 204, to: 88, glide: 0.4, attack: 0.014, gain: 0.19, dur: 0.5 });
      rumble(ctx, dry, t, { noise: "pink", from: 800, to: 150, attack: 0.02, gain: 0.46, dur: 0.65 });
    },
  },
  {
    id: "6",
    name: "6. Boom and rubble",
    note: "A boom, then bits falling: soft knocks that thin out.",
    seconds: 2.2,
    play(ctx, out, t) {
      thump(ctx, out, t, { warm: true, from: 98, to: 40, glide: 0.55, attack: 0.014, gain: 0.35, dur: 0.9 });
      thump(ctx, out, t, { type: "triangle", from: 196, to: 84, glide: 0.5, attack: 0.014, gain: 0.2, dur: 0.7 });
      rumble(ctx, out, t, { noise: "pink", from: 800, to: 140, attack: 0.02, gain: 0.46, dur: 1.0 });
      // The rubble: about a dozen low knocks, further apart and quieter as they go.
      let at = 0.3;
      for (let i = 0; i < 12 && at < 2.0; i++) {
        const k = 1 - at / 2.1;
        const hz = 170 + Math.random() * 240;
        thump(ctx, out, t + at, { type: "triangle", from: hz, to: hz * 0.6, glide: 0.07, attack: 0.004, gain: 0.1 * k + 0.02, dur: 0.07 + Math.random() * 0.05 });
        at += 0.07 + Math.random() * 0.12 + at * 0.09;
      }
    },
  },
];

// ---- the game's own sounds round the boom, copied from public/app (tick-styles.js, sound.js) ----

let tickCount = 0;
export function tick(ctx, out, t) {
  const base = tickCount++ % 2 === 0 ? 840 : 740;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(base * 1.05, t);
  g.gain.setValueAtTime(SILENT, t);
  g.gain.exponentialRampToValueAtTime(0.2, t + 0.003);
  g.gain.exponentialRampToValueAtTime(SILENT, t + 0.038);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.05);
}

export function fall(ctx, out, t) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(560, t);
  osc.frequency.exponentialRampToValueAtTime(230, t + 0.45);
  g.gain.setValueAtTime(SILENT, t);
  g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
  g.gain.exponentialRampToValueAtTime(SILENT, t + 0.45);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.46);
}
