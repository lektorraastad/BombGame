// Projector sound. Since the sound upgrade (Roy, 14 December 2026; docs/sounds/sound-design.md) every
// sound is a recording from public/sounds/, played with WebAudio; a file that fails to load or decode
// plays today's synthesised version instead (kept below), and the new sounds, which have none, stay
// silent. Pure apart from the AudioContext the caller's factory makes, and it makes none until
// unlock(), because browsers block audio until a click. Player laptops never load this module.
import { URGENT_MS } from "./countdown.js";
import { TICK_TOCK } from "./tick-styles.js";
import { HEART_DELAY_MS } from "./motion.js";

/** @typedef {"normal" | "quiet" | "off"} SoundLevel */

/** The master volume for each level: Normal is 85% (lowered 15% on 14 December 2026), Quiet about a third of it, for ticking and explosion alike. */
export const LEVEL_GAIN = { normal: 0.85, quiet: 0.28, off: 0 };

/** @type {SoundLevel[]} */
const LEVELS = ["normal", "quiet", "off"];

/** @param {unknown} l @returns {l is SoundLevel} */
const isLevel = (l) => typeof l === "string" && /** @type {string[]} */ (LEVELS).includes(l);

/**
 * The level after this one: normal → quiet → off → normal. Anything else gives "normal".
 * @param {string} l @returns {SoundLevel}
 */
export function nextLevel(l) {
  if (!isLevel(l)) return "normal";
  return LEVELS[(LEVELS.indexOf(l) + 1) % LEVELS.length];
}

/**
 * The saved level, or "normal" when there is none, it is junk, or reading throws (blocked storage).
 * @param {() => string | null} get @returns {SoundLevel}
 */
export function readLevel(get) {
  try {
    const l = get();
    return isLevel(l) ? l : "normal";
  } catch {
    return "normal";
  }
}

/**
 * @typedef {{ hz: number, sec: number }} TuneNote a note of the winner's tune, `sec` s from now
 * @typedef {{ unlock(): void, tick(urgent: boolean): void, explode(k?: number, of?: number): void, chime(delaySec?: number): void,
 *   fall(): void, rise(): void, patter(): void, fizz(delaySec: number, lapSec: number, slowSec: number): void,
 *   winTune(notes: TuneNote[], chord: number[], chordDelaySec: number): void, stopFinale(): void,
 *   place(delaySec: number): void, award(delaySec: number, k: number): void, join(soft: boolean): void,
 *   resetJoins(): void, gameStart(): void, suddenDeath(): void, loaded(): Promise<void>,
 *   setLevel(l: SoundLevel): void }} Sound
 */

// ---- the recordings (docs/sounds/handover.md has every number) ----

/** Where the files are served. */
export const SOUND_DIR = "/sounds/";
const EXPLOSIONS = ["explosion-1.mp3", "explosion-2.mp3", "explosion-3.mp3"];
/** Tubular bells and glockenspiel: two recordings each, with their measured pitch. */
const BELLS = [{ file: "note-bells.mp3", hz: 527 }, { file: "note-bells-g6.mp3", hz: 1574 }];
const GLOCK = [{ file: "note-glock.mp3", hz: 1054 }, { file: "note-glock-g6.mp3", hz: 1573 }];
/**
 * The join bells: each recording's measured pitch and how many octaves it is played below that (the
 * quiz bell's pitch is its strongest tone, so its tuning is approximate). The glockenspiel is the fourth.
 */
const JOIN_BELLS = [
  { file: "join-handbell.wav", hz: 3985, octave: -1 },
  { file: "join-quizbell.wav", hz: 8234, octave: -2 },
  { file: "join-bellshigh.wav", hz: 1573, octave: -1 },
];
/** The glockenspiel's join notes: the winner's tune's C6, D6, E6, G6, A6, an octave lower. */
export const JOIN_GLOCK_HZ = [1046.5, 1174.7, 1318.5, 1568, 1760].map((hz) => hz / 2);
/** Every file the game plays. */
export const SOUND_FILES = [
  "tick.wav", "tock.wav", "chime.wav", ...EXPLOSIONS, "heart-lost-a.mp3", "heart-gained.mp3", "patter-vibes.wav",
  "fizz-loop.wav", ...BELLS.map((b) => b.file), ...GLOCK.map((g) => g.file), "award.wav",
  ...JOIN_BELLS.map((j) => j.file), "game-start.mp3", "sudden-death.mp3",
];
/** The levels into the master gain (so Normal, Quiet and Off apply), and the rates. */
const GAIN = {
  chime: 0.5, explosion: 0.8, fall: 0.6, rise: 0.7, patter: 0.55, fizz: 0.5, fizzSlow: 0.2, place: 0.55, tune: 0.54,
  chord: 0.4, award: 0.45, join: 0.6, joinGlock: 0.54, joinSoft: 0.7, gameStart: 0.7, suddenDeath: 0.7,
};
/** The limiter: only sounds that add up past this level (Groups' bombs) are held down. */
const LIMIT_DB = -3;
const LIMIT_RATIO = 20;
/** Bombs that go off together (Groups) start this far apart. */
const BANG_GAP_SEC = 0.09;
const FALL_RATE = 2; // an octave up
const RISE_RATE = 0.5; // an octave down
/** 3rd and 2nd place ring at G5, as today's place chime. */
const PLACE_HZ = 783.99;
/** C4: the join notes and the award steps count from C. */
const C4 = 261.6256;
/** C, D, E, G, A: the five notes of the join bells (and the award cards, from G). */
const PENTA = [0, 2, 4, 7, 9];
const AWARD_STEPS = [0, 2, 5, 7, 9, 12];

/**
 * The recording a note is played from: the nearer one in semitones, at rate wanted ÷ measured.
 * @param {number} hz @param {{ file: string, hz: number }[]} recs
 * @returns {{ file: string, rate: number } | null}
 */
export function nearestRecording(hz, recs) {
  let best = null;
  for (const r of recs) {
    if (!best || Math.abs(Math.log2(hz / r.hz)) < Math.abs(Math.log2(hz / best.hz))) best = r;
  }
  return best ? { file: best.file, rate: hz / best.hz } : null;
}

/**
 * A join bell's five notes, C, D, E, G, A, each in the octave nearest f × 2^octave (so the shift
 * from the recording stays within about half an octave of the wanted octave), in Hz.
 * @param {number} f the recording's measured pitch @param {number} octave
 * @returns {number[]}
 */
export function joinNotes(f, octave) {
  const target = f * 2 ** octave;
  return PENTA.map((pc) => {
    const base = C4 * 2 ** (pc / 12);
    return base * 2 ** Math.round(Math.log2(target / base));
  });
}

/** The k-th award card's rate (from 0): G, A, C, D, E, G, round again from a 7th card. @param {number} k */
export function awardRate(k) {
  const i = Number.isInteger(k) && k >= 0 ? k % AWARD_STEPS.length : 0;
  return 2 ** (AWARD_STEPS[i] / 12);
}

/**
 * One of `n` at random, never `last` when there is a choice.
 * @param {number} n @param {number} last the previous pick, or -1 @param {() => number} random
 */
export function pickExplosion(n, last, random) {
  if (n <= 1) return 0;
  const r = Math.min(0.999999, Math.max(0, random()));
  if (last < 0 || last >= n) return Math.floor(r * n);
  const i = Math.floor(r * (n - 1));
  return i >= last ? i + 1 : i;
}

/** The loudest peak of any moment sound: today's tick-tock on Normal (its urgent tick, 0.2). */
const PEAK = 0.18;
const SILENT = 0.0001; // exponential ramps cannot reach 0
/** A note of the winner's tune lasts this long; with reduced motion the chord follows the last one. */
const TUNE_NOTE_SEC = 0.16;

/**
 * One enveloped oscillator note into `out`, starting `delay` seconds from now; glides to `to` Hz
 * when given. Stops itself, so nothing is left running.
 * @param {any} ctx @param {any} out
 * @param {{ type: string, from: number, to?: number, gain: number, delay?: number, dur: number }} o
 */
function note(ctx, out, o) {
  const t = ctx.currentTime + (o.delay ?? 0);
  const end = t + o.dur;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.from, t);
  if (o.to !== undefined) osc.frequency.exponentialRampToValueAtTime(o.to, end);
  gain.gain.setValueAtTime(SILENT, t);
  gain.gain.exponentialRampToValueAtTime(o.gain, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(SILENT, end);
  osc.connect(gain);
  gain.connect(out);
  osc.start(t);
  osc.stop(end + 0.01);
}

/** Today's synthesised chime: two rising triangle notes, `d` s from now. @param {any} c @param {any} out @param {number} d */
function synthChime(c, out, d) {
  note(c, out, { type: "triangle", from: 784, gain: PEAK, delay: d, dur: 0.16 });
  note(c, out, { type: "triangle", from: 1047, gain: PEAK, delay: d + 0.09, dur: 0.3 });
}

/**
 * Connects the master gain to the speakers through a limiter, so sounds on top of each other never
 * clip. A browser without a compressor connects straight through.
 * @param {any} c @param {any} master
 */
function connectLimited(c, master) {
  if (typeof c.createDynamicsCompressor !== "function") {
    master.connect(c.destination);
    return;
  }
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = LIMIT_DB;
  limiter.knee.value = 0;
  limiter.ratio.value = LIMIT_RATIO;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  // The browser turns a compressor's output up by (1 / its gain at 0 dBFS) ^ 0.6; the trim takes that back out.
  const trim = c.createGain();
  trim.gain.value = 10 ** ((LIMIT_DB * (1 - 1 / LIMIT_RATIO) * 0.6) / 20);
  master.connect(limiter);
  limiter.connect(trim);
  trim.connect(c.destination);
}

/**
 * Every sound goes through one master gain node, set from the level, and then the limiter.
 * @param {() => any} audioContextFactory makes an AudioContext (or a fake in tests)
 * @param {{ play(ctx: any, out: any, urgent: boolean, files?: any): void }} [tickStyle] defaults to tick-tock (Roy's choice)
 * @param {((file: string) => Promise<ArrayBuffer>) | null} [load] fetches one file of SOUND_FILES; without it every sound is synthesised
 * @param {() => number} [random] picks the explosion and the join instrument
 * @returns {Sound}
 */
export function createSound(audioContextFactory, tickStyle = TICK_TOCK, load = null, random = Math.random) {
  /** @type {any} */ let ctx = null;
  // The files: fetched at once (the projector's first screen is the lobby), decoded once the first click
  // has made the AudioContext. Until a file is decoded, or if it fails, its sound is the synthesised one.
  /** @type {Map<string, Promise<any>>} */ const bytes = new Map();
  /** @type {Map<string, any>} the decoded files */ const buffers = new Map();
  /** @type {Promise<void>} */ let decoding = Promise.resolve();
  if (typeof load === "function") {
    for (const file of SOUND_FILES) {
      let got;
      try {
        got = Promise.resolve(load(file));
      } catch (e) {
        got = Promise.reject(e);
      }
      got.catch(() => {}); // a failed file is only a fallback, never an unhandled error
      bytes.set(file, got);
    }
  }
  /** Decodes every fetched file into the context; each failure is left out. */
  const decodeAll = () => {
    const c = ctx;
    decoding = Promise.all([...bytes].map(([file, got]) => got
      .then((b) => new Promise((resolve, reject) => {
        const r = c.decodeAudioData(b, resolve, reject);
        if (r && typeof r.then === "function") r.then(resolve, reject);
      }))
      .then((buf) => { if (buf) buffers.set(file, buf); })
      .catch(() => {}))).then(() => {});
  };
  /** @param {string} file */
  const has = (file) => buffers.has(file);
  /**
   * Plays a decoded file into `out` through its own gain; false (nothing played) when it isn't decoded.
   * @param {any} c @param {any} out @param {string} file
   * @param {{ gain: number, rate?: number, delay?: number }} o
   */
  const play = (c, out, file, o) => {
    const buf = buffers.get(file);
    if (!buf) return false;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    const gain = c.createGain();
    gain.gain.value = o.gain;
    src.connect(gain);
    gain.connect(out);
    src.start(c.currentTime + Math.max(0, o.delay ?? 0));
    return true;
  };
  /** @param {number} delaySec */
  const delayOf = (delaySec) => (Number.isFinite(delaySec) && delaySec > 0 ? delaySec : 0);
  /** The last explosion's file, so the next is another. */
  let lastExplosion = "";
  /** The join bells: the last instrument, and how many notes have climbed. */
  let lastJoin = "";
  let joinCount = 0;
  /** @type {any} */ let master = null;
  /** @type {SoundLevel} */ let level = "normal";
  /** @type {any} the boom's 40 ms snap, made once */ let snap = null;
  /** @type {any} the boom's 0.8 s crackle, made once */ let crackle = null;
  /** @type {any} the finale's sounds, scheduled ahead, go through this one gain: stopFinale() cuts it */
  let finaleGain = null;

  /** @returns {any} the context, or null when sound must stay silent */
  const ready = () => (ctx && master && level !== "off" ? ctx : null);
  /** The finale's gain into the master, made when the first finale sound after a stop needs it. */
  const finaleOut = () => {
    if (!finaleGain) {
      finaleGain = ctx.createGain();
      finaleGain.gain.value = 1;
      finaleGain.connect(master);
    }
    return finaleGain;
  };

  return {
    unlock() {
      if (!ctx) {
        try {
          ctx = audioContextFactory();
          master = ctx.createGain();
          master.gain.value = LEVEL_GAIN[level];
          connectLimited(ctx, master);
        } catch {
          ctx = null;
          master = null;
          return;
        }
        if (bytes.size > 0 && typeof ctx.decodeAudioData === "function") decodeAll();
      }
      if (ctx.state !== "running") ctx.resume?.();
    },
    /** Resolves once every file has been decoded or has failed (after unlock). */
    loaded() {
      return decoding;
    },
    tick(urgent) {
      const c = ready();
      if (!c) return;
      tickStyle.play(c, master, urgent, has("tick.wav") && has("tock.wav") ? { tick: buffers.get("tick.wav"), tock: buffers.get("tock.wav") } : null);
    },
    /**
     * The boom, three layers into the master: a short snap, a triangle body falling in pitch,
     * and a low-passed crackle blast that dies away with a few embers.
     * Bang k of `of` that go off together (Groups): each a little later, sharing the level.
     */
    explode(k = 0, of = 1) {
      const c = ready();
      if (!c) return;
      const delay = k * BANG_GAP_SEC;
      const share = 1 / Math.sqrt(of);
      // One of the three recordings at random, never the same twice in a row.
      const files = EXPLOSIONS.filter(has);
      if (files.length > 0) {
        const file = files[pickExplosion(files.length, files.indexOf(lastExplosion), random)];
        lastExplosion = file;
        play(c, master, file, { gain: GAIN.explosion * share, delay });
        return;
      }
      const t = c.currentTime + delay;
      // The snap: 40 ms of white noise through a band-pass.
      if (!snap) {
        const length = Math.floor(c.sampleRate * 0.04);
        snap = c.createBuffer(1, length, c.sampleRate);
        const data = snap.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      }
      const snapSrc = c.createBufferSource();
      snapSrc.buffer = snap;
      const band = c.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 950;
      band.Q.value = 1.1;
      const snapGain = c.createGain();
      snapGain.gain.setValueAtTime(SILENT, t);
      snapGain.gain.exponentialRampToValueAtTime(0.16 * share, t + 0.003);
      snapGain.gain.exponentialRampToValueAtTime(SILENT, t + 0.04);
      snapSrc.connect(band);
      band.connect(snapGain);
      snapGain.connect(master);
      snapSrc.start(t);
      snapSrc.stop(t + 0.04);
      // The body: a triangle wave falling from 150 Hz to 46 Hz.
      const body = c.createOscillator();
      body.type = "triangle";
      body.frequency.setValueAtTime(150, t);
      body.frequency.exponentialRampToValueAtTime(46, t + 0.22);
      const bodyGain = c.createGain();
      bodyGain.gain.setValueAtTime(SILENT, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.26 * share, t + 0.006);
      bodyGain.gain.exponentialRampToValueAtTime(SILENT, t + 0.32);
      body.connect(bodyGain);
      bodyGain.connect(master);
      body.start(t);
      body.stop(t + 0.33);
      // The blast and embers: smoothed noise with now and then a louder crackle.
      if (!crackle) {
        const length = Math.floor(c.sampleRate * 0.8);
        crackle = c.createBuffer(1, length, c.sampleRate);
        const data = crackle.getChannelData(0);
        let acc = 0;
        let spark = 0;
        for (let i = 0; i < length; i++) {
          if (Math.random() < 0.001) spark = 1;
          acc = 0.92 * acc + 0.28 * (Math.random() * 2 - 1);
          data[i] = acc * (0.75 + 0.7 * spark);
          spark *= 0.9985;
        }
      }
      const blast = c.createBufferSource();
      blast.buffer = crackle;
      const low = c.createBiquadFilter();
      low.type = "lowpass";
      low.Q.value = 1.6;
      low.frequency.setValueAtTime(1200, t);
      low.frequency.exponentialRampToValueAtTime(120, t + 0.42);
      const blastGain = c.createGain();
      blastGain.gain.setValueAtTime(SILENT, t);
      blastGain.gain.exponentialRampToValueAtTime(0.22 * share, t + 0.008);
      blastGain.gain.exponentialRampToValueAtTime(SILENT, t + 0.8);
      blast.connect(low);
      low.connect(blastGain);
      blastGain.connect(master);
      blast.start(t);
      blast.stop(t + 0.8);
    },
    /**
     * A word was accepted: two rising notes. With a delay (the finale's places arriving) it is
     * scheduled ahead, through the finale's gain, so stopFinale() can cut it.
     */
    chime(delaySec = 0) {
      const c = ready();
      if (!c) return;
      const d = Number.isFinite(delaySec) && delaySec > 0 ? delaySec : 0;
      const out = d > 0 ? finaleOut() : master;
      if (play(c, out, "chime.wav", { gain: GAIN.chime, delay: d })) return;
      synthChime(c, out, d);
    },
    /** A bonus heart came (part B): one rising note, the falling note turned round. */
    rise() {
      const c = ready();
      if (!c) return;
      if (play(c, master, "heart-gained.mp3", { gain: GAIN.rise, rate: RISE_RATE })) return;
      note(c, master, { type: "sine", from: 330, to: 660, gain: PEAK, dur: 0.45 });
    },
    /** A heart was lost: one falling note. */
    fall() {
      const c = ready();
      if (!c) return;
      if (play(c, master, "heart-lost-a.mp3", { gain: GAIN.fall, rate: FALL_RATE })) return;
      note(c, master, { type: "sine", from: 560, to: 230, gain: PEAK, dur: 0.45 });
    },
    /**
     * The fizz while the flame runs: band-passed noise with a crackle now and then, from delaySec
     * for lapSec; it quietens from slowSec into the lap, as the flame slows, and goes out with it.
     */
    fizz(delaySec, lapSec, slowSec) {
      const c = ready();
      if (!c) return;
      // Too little lap left to be heard (or none): nothing.
      if (!(Number.isFinite(delaySec) && Number.isFinite(lapSec) && lapSec >= 0.1)) return;
      const t0 = c.currentTime + Math.max(0, delaySec);
      const t1 = t0 + lapSec;
      const up = t0 + Math.min(0.25, lapSec / 2);
      const slow = Math.min(t1 - 0.05, Math.max(up, t0 + (Number.isFinite(slowSec) ? slowSec : 0)));
      const loop = buffers.get("fizz-loop.wav");
      if (loop) {
        // The recorded fuse, looped, in today's shape: in over 0.25 s, down from where the flame slows, out at the lap's end.
        const src = c.createBufferSource();
        src.buffer = loop;
        src.loop = true;
        const gain = c.createGain();
        gain.gain.setValueAtTime(SILENT, t0);
        gain.gain.exponentialRampToValueAtTime(GAIN.fizz, up);
        gain.gain.setValueAtTime(GAIN.fizz, slow);
        gain.gain.exponentialRampToValueAtTime(GAIN.fizzSlow, t1 - 0.05);
        gain.gain.exponentialRampToValueAtTime(SILENT, t1 + 0.25);
        src.connect(gain);
        gain.connect(finaleOut());
        src.start(t0);
        src.stop(t1 + 0.3);
        return;
      }
      const length = Math.ceil(c.sampleRate * (t1 - t0 + 0.3));
      const buf = c.createBuffer(1, length, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0, crackle = 0; i < length; i++) {
        if (Math.random() < 0.0009) crackle = 1; // now and then a small crackle
        crackle *= 0.9993;
        data[i] = (Math.random() * 2 - 1) * (0.55 + 0.9 * crackle);
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      const band = c.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 4200;
      band.Q.value = 0.8;
      const gain = c.createGain();
      gain.gain.setValueAtTime(SILENT, t0);
      gain.gain.exponentialRampToValueAtTime(0.05, up); // well under the chime's 0.18
      gain.gain.setValueAtTime(0.05, slow);
      gain.gain.exponentialRampToValueAtTime(0.02, t1 - 0.05);
      gain.gain.exponentialRampToValueAtTime(SILENT, t1 + 0.25);
      src.connect(band);
      band.connect(gain);
      gain.connect(finaleOut());
      src.start(t0);
      src.stop(t1 + 0.3);
    },
    /**
     * The winner's own tune: a triangle note of 0.16 s at each note's own time (notes that start
     * together share the level, so a shared win is no louder), then the chord at half the level for
     * 0.9 s, chordDelaySec from now.
     */
    winTune(notes, chord, chordDelaySec) {
      const c = ready();
      if (!c) return;
      // A note or chord whose time has passed is dropped, never played late on top of the rest.
      const list = (Array.isArray(notes) ? notes : []).filter((n) => Number.isFinite(n?.hz) && Number.isFinite(n?.sec) && n.sec >= 0);
      /** @type {Map<number, number>} how many notes start at each time (to the ms) */
      const together = new Map();
      const key = (/** @type {number} */ sec) => Math.round(sec * 1000);
      for (const n of list) together.set(key(n.sec), (together.get(key(n.sec)) ?? 0) + 1);
      const chordOn = Number.isFinite(chordDelaySec) && chordDelaySec >= 0 && Array.isArray(chord) && chord.length > 0;
      if (!list.length && !chordOn) return;
      const out = finaleOut();
      // The tune on the glockenspiel, the chord on tubular bells; either without its recordings, today's triangles.
      const glock = GLOCK.filter((g) => has(g.file));
      const bells = BELLS.filter((b) => has(b.file));
      for (const n of list) {
        const shared = together.get(key(n.sec)) ?? 1;
        const r = nearestRecording(n.hz, glock);
        if (r) play(c, out, r.file, { gain: GAIN.tune / shared, rate: r.rate, delay: n.sec });
        else note(c, out, { type: "triangle", from: n.hz, gain: PEAK / shared, delay: n.sec, dur: TUNE_NOTE_SEC });
      }
      const at = chordDelaySec;
      if (!(Number.isFinite(at) && at >= 0)) return;
      for (const hz of Array.isArray(chord) ? chord : []) {
        if (!Number.isFinite(hz)) continue;
        const r = nearestRecording(hz, bells);
        if (r) play(c, out, r.file, { gain: GAIN.chord, rate: r.rate, delay: at });
        else note(c, out, { type: "triangle", from: hz, gain: PEAK * 0.5, delay: at, dur: 0.9 });
      }
    },
    /** Cuts every finale sound still playing or scheduled. */
    stopFinale() {
      if (!finaleGain) return;
      finaleGain.disconnect();
      finaleGain = null;
    },
    /** A tiny pat for each answer when everyone answers at once. */
    patter() {
      const c = ready();
      if (!c) return;
      if (play(c, master, "patter-vibes.wav", { gain: GAIN.patter })) return;
      note(c, master, { type: "sine", from: 1300, gain: PEAK / 2, dur: 0.03 });
    },
    /** 3rd or 2nd place pops in, delaySec from now: one tubular bell at G5 (without the bells, today's chime). */
    place(delaySec) {
      const c = ready();
      if (!c) return;
      const r = nearestRecording(PLACE_HZ, BELLS.filter((b) => has(b.file)));
      if (r) play(c, finaleOut(), r.file, { gain: GAIN.place, rate: r.rate, delay: delayOf(delaySec) });
      else synthChime(c, finaleOut(), delayOf(delaySec)); // today's place sound
    },
    /** The k-th award card comes in, delaySec from now (through the finale's gain when ahead). No synthesised version. */
    award(delaySec, k) {
      const c = ready();
      if (!c) return;
      const d = delayOf(delaySec);
      play(c, d > 0 ? finaleOut() : master, "award.wav", { gain: GAIN.award, rate: awardRate(k), delay: d });
    },
    /**
     * A student joined: one bell from an instrument picked at random (never the same as the last one,
     * while there is a choice), on the next of C, D, E, G, A. Soft: in a rush. A missing recording
     * leaves its instrument out; with none, nothing.
     */
    join(soft) {
      const c = ready();
      if (!c) return;
      const glock = GLOCK.filter((g) => has(g.file));
      const names = [...JOIN_BELLS.filter((j) => has(j.file)).map((j) => j.file), ...(glock.length ? ["glock"] : [])];
      if (!names.length) return;
      const pool = names.length > 1 ? names.filter((n) => n !== lastJoin) : names;
      const name = pool[Math.min(pool.length - 1, Math.floor(Math.max(0, random()) * pool.length))];
      lastJoin = name;
      const step = joinCount++ % PENTA.length;
      const scale = soft ? GAIN.joinSoft : 1;
      if (name === "glock") {
        const r = /** @type {{ file: string, rate: number }} */ (nearestRecording(JOIN_GLOCK_HZ[step], glock));
        play(c, master, r.file, { gain: GAIN.joinGlock * scale, rate: r.rate });
        return;
      }
      const bell = /** @type {{ file: string, hz: number, octave: number }} */ (JOIN_BELLS.find((j) => j.file === name));
      play(c, master, bell.file, { gain: GAIN.join * scale, rate: joinNotes(bell.hz, bell.octave)[step] / bell.hz });
    },
    /** A new lobby: the join notes start at C again. */
    resetJoins() {
      joinCount = 0;
    },
    /** The game starts: the lever, the gears and the bell (at 1.32 s, as the first turn starts). No synthesised version. */
    gameStart() {
      const c = ready();
      if (c) play(c, master, "game-start.mp3", { gain: GAIN.gameStart });
    },
    /** Sudden death begins: the grinding, the thud and the bell (at 1.83 s, as the next turn starts). No synthesised version. */
    suddenDeath() {
      const c = ready();
      if (c) play(c, master, "sudden-death.mp3", { gain: GAIN.suddenDeath });
    },
    setLevel(l) {
      level = isLevel(l) ? l : "normal";
      if (master) master.gain.value = LEVEL_GAIN[level];
    },
  };
}


/** The least time between two patters, and how long the falling note waits behind a boom. */
const PATTER_GAP_MS = 160;
/** Joins closer than this share one bell (like the patter); a bell less than JOIN_SOFT_MS after the last is soft. */
const JOIN_GAP_MS = 160;
const JOIN_SOFT_MS = 500;
/** The hidden fuse ticks every 1000 ms, down to 700 ms as the turn's tension rises to 1. */
const HIDDEN_GAP_MS = 1000;
const HIDDEN_GAP_FAST_MS = 700;
/** Where the bell rings in game-start.mp3 (TURN_BELLS.startMs in src/engine/bells.ts): Groups' final rings it as its first turn starts. */
const START_BELL_MS = 1320;

/**
 * Decides when to play, on the projector only: explode() for each view whose lastEvent is
 * "explosion"; chime, patter, fall from the view's moments; the finale's sounds when the page says
 * the finale has started (finaleShown), cut when the word wall comes or the results end; and tick() from the countdown loop: once a second, 4 times a second
 * in the last 3 s of a visible timer, and a hidden fuse once a second, quickening to every 700 ms
 * with tension. The first view after a load plays nothing. Ticks are silent outside a running,
 * unpaused game, and while a turn waits for its bell (startsInMs).
 * The sound upgrade adds: the game start (a view going from the lobby or the results into a game), the
 * Sudden death sound (its moment), the falling and rising notes HEART_DELAY_MS after the bang and the
 * chime, a join bell for a student new to the room in the lobby, and the award cards (finaleShown's
 * cards, or cardsShown without a finale).
 * Groups adds: one shared tick at the calm rate while the circles play (view.tables), whatever each
 * circle's fuse, silent while every circle waits for its bell; an explosion per explosion moment (two
 * circles can go off in one broadcast); and on the final's moment the game start's sound, started so
 * its bell rings as the changeover ends (startsInMs − START_BELL_MS later, at once if less), held by a pause.
 * @param {Sound} sound
 * @param {() => number} now
 */
export function createSoundDriver(sound, now) {
  let running = false;
  let seen = false;
  let finaled = false;
  let finaleOn = false;
  /** Whether the latest view is the word wall: the finale's sound never starts over it. */
  let onWall = false;
  /** @type {string | null} */ let lastBucket = null;
  let nextHiddenTick = 0;
  let lastPatter = -Infinity;
  /** @type {number | null} when the pending falling note is due */ let fallAt = null;
  /** @type {number | null} when the pending rising note is due */ let riseAt = null;
  /** @type {string | undefined} */ let lastPhase;
  /** The room whose students this page has seen, those students, and when the last join bell rang. */
  /** @type {string | null} */ let roomCode = null;
  /** @type {Set<string>} */ const known = new Set();
  let lastJoinBell = -Infinity;
  /** A game has been seen since the lobby (so results are a game's end, not a refresh), and its cards have rung. */
  let sawGame = false;
  let cardsPlayed = false;
  /** Groups' circles are playing: the ticks are the calm shared one. */
  let circles = false;
  /** Groups' final has begun and its start sound hasn't played; when it is due (null while paused). */
  let finalPending = false;
  /** @type {number | null} */ let finalStartAt = null;
  const playFinalStart = () => {
    finalPending = false;
    finalStartAt = null;
    sound.gameStart();
  };

  return {
    /** @param {{ code?: string, phase?: string, paused?: boolean, lastEvent?: string | null, bombRemainingMs?: number, startsInMs?: number, mode?: any, moments?: any[], players?: any[], results?: any, tables?: any[] }} view a projector view */
    view(view) {
      const was = running;
      circles = Array.isArray(view.tables);
      // During Groups' circles the top level has no fuse: the game runs while any circle's bomb burns.
      const burning = circles
        ? /** @type {any[]} */ (view.tables).some((t) => typeof t?.mode?.current === "string" && typeof t.startsInMs !== "number")
        : typeof view.startsInMs !== "number";
      running = view.phase === "playing" && view.paused !== true && burning;
      const newGame = view.phase === "playing" && (lastPhase === "lobby" || lastPhase === "results");
      const toLobby = view.phase === "lobby" && lastPhase !== undefined && lastPhase !== "lobby";
      if (view.phase === "lobby") {
        sawGame = false;
        cardsPlayed = false;
      }
      if (view.phase === "playing") sawGame = true;
      // Who is in the room: a student not seen before in this room is new.
      const v = /** @type {any} */ (view);
      const code = typeof v.code === "string" ? v.code : roomCode;
      const newRoom = code !== roomCode;
      if (newRoom) {
        roomCode = code;
        known.clear();
      }
      let joined = false;
      for (const p of Array.isArray(v.players) ? v.players : []) {
        if (typeof p?.id !== "string" || known.has(p.id)) continue;
        known.add(p.id);
        joined = true;
      }
      if (running && !was) nextHiddenTick = now() + HIDDEN_GAP_MS;
      if (view.phase === "playing" || view.phase === "lobby") finaled = false;
      onWall = view.phase === "results" && view.results?.step === "words";
      // The finale is silent from the word wall on, and nothing of it outlives the results.
      if (finaleOn && (view.phase !== "results" || view.results?.step === "words" || !(view.results?.places?.length > 0))) {
        finaleOn = false;
        sound.stopFinale();
      }
      // A new game: a falling or rising note still waiting from the last one is dropped (a pause keeps it).
      if (newGame) {
        fallAt = null;
        riseAt = null;
      }
      // The final's start sound waits through a pause, and is dropped once the game is over.
      if (view.phase !== "playing" && view.phase !== "paused") finalPending = false;
      if (!finalPending || view.paused === true) finalStartAt = null;
      lastPhase = view.phase;
      if (!seen) {
        seen = true;
        return;
      }
      if (newGame) sound.gameStart();
      // A new lobby (or room): the join notes start at C again.
      if (toLobby || newRoom) sound.resetJoins();
      // A student new to the room joins the lobby: one bell for joins close together, softer in a rush.
      if (joined && view.phase === "lobby") {
        const t = now();
        if (t - lastJoinBell >= JOIN_GAP_MS) {
          sound.join(t - lastJoinBell < JOIN_SOFT_MS);
          lastJoinBell = t;
        }
      }
      const moments = Array.isArray(view.moments) ? view.moments : [];
      const explosion = view.lastEvent === "explosion";
      if (explosion) {
        // One per bomb that went off (Groups' circles can have several), at least one.
        const bangs = Math.max(1, moments.filter((m) => m?.kind === "explosion").length);
        for (let i = 0; i < bangs; i++) sound.explode(i, bangs);
        nextHiddenTick = now() + HIDDEN_GAP_MS;
      }
      const everyone = view.mode && view.mode.round !== undefined && !Array.isArray(view.mode.seats);
      let word = false;
      let hearts = false;
      let rise = false;
      let all = false;
      let sudden = false;
      let final = false;
      for (const m of moments) {
        if (m?.kind === "word") word = true;
        else if (m?.kind === "sudden-death") sudden = true;
        else if (m?.kind === "final") final = true;
        else if (m?.kind === "hearts") hearts = true;
        else if (m?.kind === "heart-up") rise = true;
        else if (m?.kind === "all-answered") all = true;
        // "silent" and "ghost" moments are deliberately silent: their sparks have no sound.
      }
      if (word) {
        if (!everyone) sound.chime();
        else if (now() - lastPatter >= PATTER_GAP_MS) {
          lastPatter = now();
          sound.patter();
        }
      }
      if (all) sound.chime();
      if (sudden) sound.suddenDeath();
      if (final) finalPending = true;
      // Sudden death during the final's changeover: its own sound and bell, never the game start's over it.
      if (sudden) { finalPending = false; finalStartAt = null; }
      // The final's start sound, timed from this view's wait; after a pause, from the resumed view's.
      if (finalPending && view.paused !== true && (final || finalStartAt === null)) {
        const wait = typeof view.startsInMs === "number" ? view.startsInMs - START_BELL_MS : 0;
        if (wait <= 0) playFinalStart();
        else finalStartAt = now() + wait;
      }
      // The bonus heart rises after its word's chime, the heart lost to a bang falls after the bang
      // (HEART_DELAY_MS, with their animations); a skip's or Sudden death's falls at once.
      if (rise) riseAt = now() + HEART_DELAY_MS;
      if (hearts) {
        if (explosion) fallAt = now() + HEART_DELAY_MS;
        else sound.fall();
      }
    },
    /**
     * The page calls this when the finale first draws: once per game. The fizz from the flame's
     * start, a chime as third and then second place pop in, and the winner's tune. With reduced
     * motion only the tune, at once, with the chord straight after its notes.
     * @param {import("./finale.js").FinaleCues | null} cues
     * @param {boolean} reduced
     * @param {number} [elapsedSec] how long ago the results showed: the cues are that much nearer
     */
    finaleShown(cues, reduced, elapsedSec = 0) {
      // Show words during the last explosion's hold: the results first draw as the wall, in silence.
      if (finaled || !cues || onWall) return;
      finaled = true;
      finaleOn = true;
      const notes = Array.isArray(cues.notes) ? cues.notes : [];
      const cards = Array.isArray(cues.cardsSec) ? cues.cardsSec.filter((t) => Number.isFinite(t)) : [];
      if (cards.length) cardsPlayed = true;
      if (reduced) {
        const first = notes.length ? Math.min(...notes.map((n) => n.sec)) : 0;
        const moved = notes.map((n) => ({ hz: n.hz, sec: n.sec - first }));
        const last = moved.length ? Math.max(...moved.map((n) => n.sec)) : 0;
        sound.winTune(moved, cues.chord, moved.length ? last + TUNE_NOTE_SEC : 0);
        // The cards come in without their animation: one sound, at its base pitch.
        if (cards.length) sound.award(0, 0);
        return;
      }
      // A late first draw (a hidden tab, a slow laptop): every cue that much sooner, and whatever
      // has already passed is left out rather than played at once.
      const e = Number.isFinite(elapsedSec) && elapsedSec > 0 ? elapsedSec : 0;
      const late = Math.max(0, e - cues.fizzSec); // the flame already set off: the fizz joins it
      if (cues.lapSec - late > 1e-6) sound.fizz(cues.fizzSec - e + late, cues.lapSec - late, cues.slowSec - late);
      for (const t of Array.isArray(cues.chimesSec) ? cues.chimesSec : []) if (t - e > 0) sound.place(t - e);
      const ahead = notes.map((n) => ({ hz: n.hz, sec: n.sec - e })).filter((n) => n.sec >= 0);
      const pop = cues.popSec - e;
      sound.winTune(ahead, pop >= 0 ? cues.chord : [], Math.max(0, pop));
      cards.forEach((t, k) => { if (t - e > 0) sound.award(t - e, k); });
    },
    /**
     * The page calls this when results without a finale (no places) first draw their award cards: they
     * come in at once, so one card sound at its base pitch. Once per game, never after a refresh (no
     * game seen) or over the word wall.
     */
    cardsShown() {
      if (!sawGame || cardsPlayed || onWall) return;
      cardsPlayed = true;
      sound.award(0, 0);
    },
    /**
     * @param {number | null} remainingMs the local countdown, or null for a hidden fuse
     * @param {number} [tension] 0..1, how far a hidden fuse's turn has gone
     */
    step(remainingMs, tension = 0) {
      if (finalStartAt !== null && now() >= finalStartAt) playFinalStart();
      // Groups' circles: one shared calm tick, whatever the page's countdown and tension say.
      if (circles) {
        remainingMs = null;
        tension = 0;
      }
      if (fallAt !== null && now() >= fallAt) {
        fallAt = null;
        sound.fall();
      }
      if (riseAt !== null && now() >= riseAt) {
        riseAt = null;
        sound.rise();
      }
      if (!running) {
        lastBucket = null;
        return;
      }
      if (remainingMs === null) {
        lastBucket = null;
        const t = now();
        if (t >= nextHiddenTick) {
          sound.tick(false);
          const k = Math.min(1, Math.max(0, tension || 0));
          const gap = HIDDEN_GAP_MS - (HIDDEN_GAP_MS - HIDDEN_GAP_FAST_MS) * k;
          nextHiddenTick = Math.max(nextHiddenTick + gap, t + 1);
        }
        return;
      }
      if (remainingMs <= 0) return;
      const urgent = remainingMs <= URGENT_MS;
      const bucket = urgent ? `u${Math.ceil(remainingMs / 250)}` : `s${Math.ceil(remainingMs / 1000)}`;
      if (bucket === lastBucket) return;
      lastBucket = bucket;
      sound.tick(urgent);
    },
  };
}
