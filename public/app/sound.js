// Projector sound, synthesised with WebAudio: no audio files. Pure apart from the AudioContext the
// caller's factory makes, and it makes none until unlock(), because browsers block audio until a
// click. Player laptops never load this module.
import { URGENT_MS } from "./countdown.js";
import { TICK_TOCK } from "./tick-styles.js";

/** @typedef {"normal" | "quiet" | "off"} SoundLevel */

/** The master volume for each level. Quiet is about a third, for ticking and explosion alike. */
export const LEVEL_GAIN = { normal: 1, quiet: 0.33, off: 0 };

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
 * @typedef {{ unlock(): void, tick(urgent: boolean): void, explode(): void, chime(delaySec?: number): void,
 *   fall(): void, rise(): void, patter(): void, fizz(delaySec: number, lapSec: number, slowSec: number): void,
 *   winTune(notes: TuneNote[], chord: number[], chordDelaySec: number): void, stopFinale(): void,
 *   setLevel(l: SoundLevel): void }} Sound
 */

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

/**
 * Every sound goes through one master gain node, set from the level.
 * @param {() => any} audioContextFactory makes an AudioContext (or a fake in tests)
 * @param {{ play(ctx: any, out: any, urgent: boolean): void }} [tickStyle] defaults to tick-tock (Roy's choice)
 * @returns {Sound}
 */
export function createSound(audioContextFactory, tickStyle = TICK_TOCK) {
  /** @type {any} */ let ctx = null;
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
          master.connect(ctx.destination);
        } catch {
          ctx = null;
          master = null;
          return;
        }
      }
      if (ctx.state !== "running") ctx.resume?.();
    },
    tick(urgent) {
      const c = ready();
      if (!c) return;
      tickStyle.play(c, master, urgent);
    },
    /**
     * The boom, three layers into the master: a short snap, a triangle body falling in pitch,
     * and a low-passed crackle blast that dies away with a few embers.
     */
    explode() {
      const c = ready();
      if (!c) return;
      const t = c.currentTime;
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
      snapGain.gain.exponentialRampToValueAtTime(0.16, t + 0.003);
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
      bodyGain.gain.exponentialRampToValueAtTime(0.26, t + 0.006);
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
      blastGain.gain.exponentialRampToValueAtTime(0.22, t + 0.008);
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
      note(c, out, { type: "triangle", from: 784, gain: PEAK, delay: d, dur: 0.16 });
      note(c, out, { type: "triangle", from: 1047, gain: PEAK, delay: d + 0.09, dur: 0.3 });
    },
    /** A bonus heart came (part B): one rising note, the falling note turned round. */
    rise() {
      const c = ready();
      if (!c) return;
      note(c, master, { type: "sine", from: 330, to: 660, gain: PEAK, dur: 0.45 });
    },
    /** A heart was lost: one falling note. */
    fall() {
      const c = ready();
      if (!c) return;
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
      for (const n of list) {
        const gain = PEAK / (together.get(key(n.sec)) ?? 1);
        note(c, out, { type: "triangle", from: n.hz, gain, delay: n.sec, dur: TUNE_NOTE_SEC });
      }
      const at = chordDelaySec;
      if (!(Number.isFinite(at) && at >= 0)) return;
      for (const hz of Array.isArray(chord) ? chord : []) {
        if (Number.isFinite(hz)) note(c, out, { type: "triangle", from: hz, gain: PEAK * 0.5, delay: at, dur: 0.9 });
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
      note(c, master, { type: "sine", from: 1300, gain: PEAK / 2, dur: 0.03 });
    },
    setLevel(l) {
      level = isLevel(l) ? l : "normal";
      if (master) master.gain.value = LEVEL_GAIN[level];
    },
  };
}


/** The least time between two patters, and how long the falling note waits behind a boom. */
const PATTER_GAP_MS = 160;
const FALL_DELAY_MS = 350;
/** The hidden fuse ticks every 1000 ms, down to 700 ms as the turn's tension rises to 1. */
const HIDDEN_GAP_MS = 1000;
const HIDDEN_GAP_FAST_MS = 700;

/**
 * Decides when to play, on the projector only: explode() for each view whose lastEvent is
 * "explosion"; chime, patter, fall from the view's moments; the finale's sounds when the page says
 * the finale has started (finaleShown), cut when the word wall comes or the results end; and tick() from the countdown loop: once a second, 4 times a second
 * in the last 3 s of a visible timer, and a hidden fuse once a second, quickening to every 700 ms
 * with tension. The first view after a load plays nothing. Ticks are silent outside a running,
 * unpaused game.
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
  /** @type {string | undefined} */ let lastPhase;

  return {
    /** @param {{ phase?: string, paused?: boolean, lastEvent?: string | null, bombRemainingMs?: number, mode?: any, moments?: any[], results?: any }} view a projector view */
    view(view) {
      const was = running;
      running = view.phase === "playing" && view.paused !== true;
      if (running && !was) nextHiddenTick = now() + HIDDEN_GAP_MS;
      if (view.phase === "playing" || view.phase === "lobby") finaled = false;
      onWall = view.phase === "results" && view.results?.step === "words";
      // The finale is silent from the word wall on, and nothing of it outlives the results.
      if (finaleOn && (view.phase !== "results" || view.results?.step === "words" || !(view.results?.places?.length > 0))) {
        finaleOn = false;
        sound.stopFinale();
      }
      // A new game: a falling note still waiting from the last one's final explosion is dropped.
      if (view.phase === "playing" && lastPhase !== undefined && lastPhase !== "playing") fallAt = null;
      lastPhase = view.phase;
      if (!seen) {
        seen = true;
        return;
      }
      const moments = Array.isArray(view.moments) ? view.moments : [];
      const explosion = view.lastEvent === "explosion";
      if (explosion) {
        sound.explode();
        nextHiddenTick = now() + HIDDEN_GAP_MS;
      }
      const everyone = view.mode && view.mode.round !== undefined && !Array.isArray(view.mode.seats);
      let word = false;
      let hearts = false;
      let rise = false;
      let all = false;
      for (const m of moments) {
        if (m?.kind === "word") word = true;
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
      if (rise) sound.rise();
      if (hearts) {
        if (explosion) fallAt = now() + FALL_DELAY_MS;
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
      if (reduced) {
        const first = notes.length ? Math.min(...notes.map((n) => n.sec)) : 0;
        const moved = notes.map((n) => ({ hz: n.hz, sec: n.sec - first }));
        const last = moved.length ? Math.max(...moved.map((n) => n.sec)) : 0;
        sound.winTune(moved, cues.chord, moved.length ? last + TUNE_NOTE_SEC : 0);
        return;
      }
      // A late first draw (a hidden tab, a slow laptop): every cue that much sooner, and whatever
      // has already passed is left out rather than played at once.
      const e = Number.isFinite(elapsedSec) && elapsedSec > 0 ? elapsedSec : 0;
      const late = Math.max(0, e - cues.fizzSec); // the flame already set off: the fizz joins it
      if (cues.lapSec - late > 1e-6) sound.fizz(cues.fizzSec - e + late, cues.lapSec - late, cues.slowSec - late);
      for (const t of Array.isArray(cues.chimesSec) ? cues.chimesSec : []) if (t - e > 0) sound.chime(t - e);
      const ahead = notes.map((n) => ({ hz: n.hz, sec: n.sec - e })).filter((n) => n.sec >= 0);
      const pop = cues.popSec - e;
      sound.winTune(ahead, pop >= 0 ? cues.chord : [], Math.max(0, pop));
    },
    /**
     * @param {number | null} remainingMs the local countdown, or null for a hidden fuse
     * @param {number} [tension] 0..1, how far a hidden fuse's turn has gone
     */
    step(remainingMs, tension = 0) {
      if (fallAt !== null && now() >= fallAt) {
        fallAt = null;
        sound.fall();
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
