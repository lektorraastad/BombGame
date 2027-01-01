// The ticking sound for the projector: a wall clock, "tick-tock" (Roy's choice). Since the sound
// upgrade (14 December 2026) it plays Roy's recordings, tick.wav and tock.wav, when the caller has
// both; without them, the synthesised blips below (today's sound) stand in. play(ctx, out, urgent) builds a short sound at ctx.currentTime, connects only to `out`
// (a gain node the caller owns) and stops every node it starts, so nothing is left running. Urgent
// ticks come faster (the caller decides the rhythm) and may be a little shorter, but never more than
// 1.25x the calm gain or 1.2x the calm pitch: the ticking should get tense, not shrill.

const SILENT = 0.0001; // exponential ramps cannot reach 0

/**
 * A short enveloped oscillator: fast attack, exponential decay.
 * @param {any} ctx @param {any} out
 * @param {{ type: string, from: number, gain: number, attack?: number, decay: number }} o
 */
function blip(ctx, out, o) {
  const t = ctx.currentTime;
  const end = t + (o.attack ?? 0.003) + o.decay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.from, t);
  gain.gain.setValueAtTime(SILENT, t);
  gain.gain.exponentialRampToValueAtTime(o.gain, t + (o.attack ?? 0.003));
  gain.gain.exponentialRampToValueAtTime(SILENT, end);
  osc.connect(gain);
  gain.connect(out);
  osc.start(t);
  osc.stop(end + 0.01);
}

let tickTockCount = 0;

/** The recordings' gains (the tock's lower pitch is in its file), and the last 3 s's rate. */
const TICK_GAIN = 0.55;
const TOCK_GAIN = 0.48;
const URGENT_RATE = 1.05;

/**
 * The last 3 s come four times a second: a little less of the sharp part, so they press without stinging.
 * @param {any} ctx @returns {any} the filter, or null in a browser without one
 */
function softened(ctx) {
  if (typeof ctx.createBiquadFilter !== "function") return null;
  const soft = ctx.createBiquadFilter();
  soft.type = "peaking";
  soft.frequency.value = 2700;
  soft.Q.value = 0.9;
  soft.gain.value = -3;
  return soft;
}

/**
 * @typedef {{ tick?: any, tock?: any } | null | undefined} TickFiles the decoded tick.wav and tock.wav
 * @type {{ label: string, play(ctx: any, out: any, urgent: boolean, files?: TickFiles): void }}
 */
export const TICK_TOCK = {
  label: "Tick-tock",
  // A wall clock: two close pitches, one after the other.
  play(ctx, out, urgent, files) {
    const high = tickTockCount++ % 2 === 0;
    if (files?.tick && files?.tock) {
      const src = ctx.createBufferSource();
      src.buffer = high ? files.tick : files.tock;
      src.playbackRate.value = urgent ? URGENT_RATE : 1;
      const gain = ctx.createGain();
      gain.gain.value = high ? TICK_GAIN : TOCK_GAIN;
      const soft = urgent ? softened(ctx) : null;
      if (soft) {
        src.connect(soft);
        soft.connect(gain);
      } else src.connect(gain);
      gain.connect(out);
      src.start(ctx.currentTime);
      return;
    }
    const base = high ? 840 : 740;
    blip(ctx, out, { type: "sine", from: base * (urgent ? 1.05 : 1), gain: urgent ? 0.2 : 0.18, decay: urgent ? 0.035 : 0.045 });
  },
};
