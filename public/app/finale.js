// The finale's timeline, the fuse's lap round the seats and the winner's tune. Pure: no DOM, no sound.
// Times are ms from when the results show.
import { seatPosition, ONE_RING_MAX } from "./circle-geometry.js";

export const FINALE = {
  WAIT: 400,
  LAP: 4400,
  STOPS: [
    [0, 0],
    [0.7, 0.86],
    [1, 1],
  ],
  WALK_AFTER: 500,
  WALK: 900,
  PLATE_OUT: 880,
  TILES_AFTER: 1000,
  TILE_STEP: 75,
  EMPTY_AFTER: 800,
  FLAME_OUT: 4800,
  BOMB_OUT: 5000,
  WINNER_WALK: 5400,
  WINNER_TILES: 6400,
  POP: 7350,
  BURST: 950,
  CARDS_AT: 9250,
  CARD_IN: 9950,
  CARD_STEP: 160,
  CARD_MS: 450,
  END: 10880,
};

/**
 * When the flame has covered this fraction of the lap's length, in ms from the results showing:
 * the lap eases through FINALE.STOPS (time fraction, distance fraction), after the wait.
 * @param {number} f 0 to 1
 * @returns {number}
 */
export function timeAtFraction(f) {
  const x = Math.min(1, Math.max(0, Number.isFinite(f) ? f : 0));
  const s = FINALE.STOPS;
  for (let k = 1; k < s.length; k++) {
    if (x <= s[k][1] || k === s.length - 1) {
      const [t0, f0] = s[k - 1];
      const [t1, f1] = s[k];
      const t = f1 === f0 ? t1 : t0 + ((x - f0) / (f1 - f0)) * (t1 - t0);
      return FINALE.WAIT + t * FINALE.LAP;
    }
  }
  return FINALE.WAIT;
}

/** Steps from `start` to seat `i` going in `dir` (0 for the start itself). */
const steps = (/** @type {number} */ i, /** @type {number} */ start, /** @type {1 | -1} */ dir, /** @type {number} */ n) =>
  (((dir * (i - start)) % n) + n) % n;

/**
 * Where the lap starts, which way it goes and when the flame passes each seat.
 * @param {number} n seats
 * @param {(0 | 1 | 2 | 3)[]} seatPlaces seat i's place, 0 for none
 * @param {number} [aspect] the ring box's width / height
 * @returns {{ start: number, dir: 1 | -1, passMs: number[] }}
 */
export function lapPlan(n, seatPlaces, aspect = 1) {
  const seats = Array.from({ length: n }, (_, i) => i);
  const withPlace = (/** @type {number} */ p) => seats.filter((i) => seatPlaces[i] === p);
  const first = withPlace(1)[0];
  const start = first === undefined ? 0 : first;
  const twos = withPlace(2);
  const threes = withPlace(3);
  /** @type {1 | -1} */
  let dir = 1;
  if (twos.length && threes.length) {
    const ok = (/** @type {1 | -1} */ d) =>
      Math.max(...threes.map((i) => steps(i, start, d, n))) < Math.min(...twos.map((i) => steps(i, start, d, n)));
    if (ok(1)) dir = 1;
    else if (ok(-1)) dir = -1;
    else dir = Math.min(...threes.map((i) => steps(i, start, -1, n))) < Math.min(...threes.map((i) => steps(i, start, 1, n))) ? -1 : 1;
  } else if (threes.length) {
    dir = Math.min(...threes.map((i) => steps(i, start, -1, n))) < Math.min(...threes.map((i) => steps(i, start, 1, n))) ? -1 : 1;
  }
  const { passFraction } = fusePath(n, start, dir, aspect);
  return { start, dir, passMs: passFraction.map(timeAtFraction) };
}

/** [rx, ry] of the outer and inner ring, read from seatPosition so the two never disagree. */
function ringRadii() {
  const a = seatPosition(0, 4);
  const b = seatPosition(1, 4);
  const c = seatPosition(7, 28); // angle 90, inner ring
  const d = seatPosition(11, 22); // angle 180, inner ring
  return [
    [b.left - 50, 50 - a.top],
    [c.left - 50, d.top - 50],
  ];
}

/**
 * The closed path of the fuse, from the start seat round to it, in a viewBox of 0 0 (100 * aspect) 100.
 * @param {number} n seats
 * @param {number} start seat the lap starts and ends at
 * @param {1 | -1} dir 1 = clockwise (rising seat index)
 * @param {number} aspect the ring box's width / height
 * @returns {{ d: string, passFraction: number[] }} passFraction[i]: seat i's share of the path's length
 *   (the start seat is 1)
 */
export function fusePath(n, start, dir, aspect) {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const count = Math.max(1, n);
  const SAMPLES = 720;
  const radii = ringRadii();
  const ringOf = (/** @type {number} */ i) => (count > ONE_RING_MAX && i % 2 === 1 ? 1 : 0);
  const pointAt = (/** @type {number} */ k) => {
    const u = (((start + (dir * k * count) / SAMPLES) % count) + count) % count;
    const j = Math.floor(u);
    const t = u - j;
    const w = (1 - Math.cos(Math.PI * t)) / 2;
    const r0 = radii[ringOf(j)];
    const r1 = radii[ringOf((j + 1) % count)];
    const rx = r0[0] + (r1[0] - r0[0]) * w;
    const ry = r0[1] + (r1[1] - r0[1]) * w;
    const rad = (2 * Math.PI * u) / count;
    return [(50 + rx * Math.sin(rad)) * a, 50 - ry * Math.cos(rad)];
  };
  const pts = Array.from({ length: SAMPLES + 1 }, (_, k) => pointAt(k));
  const cum = [0];
  for (let k = 1; k <= SAMPLES; k++) {
    cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  }
  const total = cum[SAMPLES] || 1;
  const passFraction = Array.from({ length: count }, (_, i) => {
    const s = steps(i, start, dir, count) || count;
    const k = (s * SAMPLES) / count;
    const lo = Math.min(SAMPLES - 1, Math.floor(k));
    return (cum[lo] + (cum[lo + 1] - cum[lo]) * (k - lo)) / total;
  });
  const d =
    pts
      .slice(0, SAMPLES)
      .map(([x, y], k) => `${k === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`)
      .join(" ") + " Z";
  return { d, passFraction };
}

const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760]; // C5 D5 E5 G5 A5 C6 D6 E6 G6 A6
const ALPHABET = "abcdefghijklmnopqrstuvwxyzæøå";

/**
 * The winner's tune: one note per letter of the names, at most 12, in Hz.
 * @param {string[]} names
 * @returns {number[]}
 */
export function tuneNotes(names) {
  /** @type {number[]} */
  const notes = [];
  for (const ch of (Array.isArray(names) ? names : []).join("").normalize("NFC").toLowerCase()) {
    let i = ALPHABET.indexOf(ch);
    if (i < 0) {
      const base = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      i = base.length === 1 ? ALPHABET.indexOf(base) : -1;
    }
    if (i < 0) continue;
    notes.push(SCALE[i % SCALE.length]);
    if (notes.length >= 12) break;
  }
  return notes;
}

/**
 * The chord under the tune's end.
 * @param {number[]} notes
 * @returns {number[]}
 */
export function tuneChord(notes) {
  return notes.length ? [523, 784, notes[0], notes[notes.length - 1]] : [523, 784, 1047];
}
