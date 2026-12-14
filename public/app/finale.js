// The finale's timeline, the fuse's lap round the seats and the winner's tune. Pure: no DOM, no sound.
// Times are ms from when the results show.
import { seatPosition, seatedPlayers, ONE_RING_MAX } from "./circle-geometry.js";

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
 * The closed path of the fuse, from the start seat round to it, in a viewBox of 0 0 (100 * aspect) 100:
 * through the seats with one ring, and midway between the rings with two.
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
  const SAMPLES = 240;
  // One ring: the fuse runs through the seats. Two rings: one smooth oval midway between them, and
  // each seat is passed when the flame reaches its angle.
  const [outer, inner] = ringRadii();
  const [rx, ry] = count > ONE_RING_MAX ? [(outer[0] + inner[0]) / 2, (outer[1] + inner[1]) / 2] : outer;
  const pointAt = (/** @type {number} */ k) => {
    const u = (((start + (dir * k * count) / SAMPLES) % count) + count) % count;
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
 * One character's note: its place in the Norwegian alphabet (an accented letter as its plain
 * letter) round the scale; null for anything that isn't a letter.
 * @param {string} ch one code point
 * @returns {number | null}
 */
function letterNote(ch) {
  const c = ch.normalize("NFC").toLowerCase();
  let i = ALPHABET.indexOf(c);
  if (i < 0) {
    const base = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    i = base.length === 1 ? ALPHABET.indexOf(base) : -1;
  }
  return i < 0 ? null : SCALE[i % SCALE.length];
}

/** The most notes in the winner's tune. */
const MAX_NOTES = 12;

/**
 * The winner's tune: one note per letter of the names, at most 12, in Hz.
 * @param {string[]} names
 * @returns {number[]}
 */
export function tuneNotes(names) {
  /** @type {number[]} */
  const notes = [];
  for (const ch of (Array.isArray(names) ? names : []).join("").normalize("NFC")) {
    const hz = letterNote(ch);
    if (hz === null) continue;
    notes.push(hz);
    if (notes.length >= MAX_NOTES) break;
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

/**
 * Each seat's place (1, 2 or 3; 0 for none), in seat order, from view.results.places: a seated
 * player's first entry with place 1, 2 or 3 counts, anything else is left out.
 * @param {any} view
 * @returns {(0 | 1 | 2 | 3)[]}
 */
export function seatPlacesOf(view) {
  const seated = seatedPlayers(view);
  const list = Array.isArray(view?.results?.places) ? view.results.places : [];
  const ids = new Set(seated.map((/** @type {any} */ p) => p.id));
  /** @type {Map<string, 1 | 2 | 3>} */
  const placed = new Map();
  for (const e of list) {
    if (!e || typeof e.id !== "string" || !ids.has(e.id) || placed.has(e.id)) continue;
    if (e.place === 1 || e.place === 2 || e.place === 3) placed.set(e.id, e.place);
  }
  return seated.map((/** @type {any} */ p) => placed.get(p.id) ?? 0);
}

/**
 * The tiles of a name pop in one per character, FINALE.TILE_STEP apart: style.css staggers the
 * first 16 (by :nth-child), and any after them pop in with the first.
 */
const STAGGERED_TILES = 16;

/**
 * @typedef {{
 *   fizzSec: number,                      // when the fizz starts (the flame sets off)
 *   lapSec: number,                       // how long the fizz lasts: the lap
 *   slowSec: number,                      // how far into the lap the flame slows (the fizz quietens)
 *   chimesSec: number[],                  // a chime as third place's tiles, then second place's, pop in
 *   notes: { hz: number, sec: number }[], // the winner's tune: each note with its letter's tile
 *   chord: number[],                      // the chord on the burst, in Hz
 *   popSec: number,                       // the burst
 *   cardsSec: number[],                   // each award card coming in (the sound upgrade)
 * }} FinaleCues
 * Every time in s from when the results show; lapSec and slowSec are lengths.
 */

/**
 * The finale's sound cues, timed with the drawing (render-finale.js): the fizz with the flame, a
 * chime as each of places 3 and 2 first pops in (once each), and the winner's tune, a note as each
 * letter's tile pops in (other characters leave a gap) and the chord on the burst. A shared win
 * plays the winners' names joined in seat order, one note every TILE_STEP from WINNER_TILES. At
 * most 12 notes. null without a winner.
 * @param {any} view a results view
 * @param {number} [aspect] the ring box's width / height, as measured for the drawing
 * @param {number} [cardCount] how many award cards the results draw (render-results.js awardsShown)
 * @returns {FinaleCues | null}
 */
export function finaleCues(view, aspect = 1, cardCount = 0) {
  const seated = seatedPlayers(view);
  const seatPlaces = seatPlacesOf(view);
  if (!seatPlaces.includes(1)) return null;
  const { passMs } = lapPlan(seated.length, seatPlaces, aspect);
  /** @type {number[]} */
  const chimesSec = [];
  for (const place of [3, 2]) {
    const at = seatPlaces.flatMap((p, i) => (p === place ? [passMs[i] + FINALE.WALK_AFTER + FINALE.TILES_AFTER] : []));
    if (at.length) chimesSec.push(Math.min(...at) / 1000);
  }
  /** @type {{ hz: number, sec: number }[]} */
  const notes = [];
  const winners = seatPlaces.flatMap((p, i) => (p === 1 ? [String(seated[i].nickname ?? "")] : []));
  if (winners.length === 1) {
    Array.from(winners[0]).forEach((ch, k) => {
      const hz = letterNote(ch);
      if (hz === null || notes.length >= MAX_NOTES) return;
      notes.push({ hz, sec: (FINALE.WINNER_TILES + FINALE.TILE_STEP * (k < STAGGERED_TILES ? k : 0)) / 1000 });
    });
  } else {
    // A shared win: the names joined in seat order, one note after another (spec section 6).
    tuneNotes(winners).forEach((hz, j) => notes.push({ hz, sec: (FINALE.WINNER_TILES + FINALE.TILE_STEP * j) / 1000 }));
  }
  const lapMs = FINALE.LAP;
  return {
    fizzSec: FINALE.WAIT / 1000,
    lapSec: lapMs / 1000,
    slowSec: (FINALE.STOPS[1][0] * lapMs) / 1000,
    chimesSec,
    notes,
    chord: tuneChord(notes.map((n) => n.hz)),
    popSec: FINALE.POP / 1000,
    cardsSec: Array.from({ length: Number.isInteger(cardCount) && cardCount > 0 ? Math.min(cardCount, MAX_NOTES) : 0 }, (_, k) => (FINALE.CARD_IN + k * FINALE.CARD_STEP) / 1000),
  };
}
