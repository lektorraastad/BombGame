// Where each of the 60 emoji sits on the emoji page's three rings round the bomb. Pure maths: no DOM.
// The emoji are put in colour order, then dealt onto the rings so every ring runs through all the
// colours. Seats start straight up and go clockwise, outer ring first.

/** How many seats on each ring: outer, middle, inner. */
export const RING_SIZES = /** @type {const} */ ([26, 20, 14]);

/** Ring radius, in % of the square box, for each ring. */
const RADIUS = [45.2, 34.8, 24.5];
/** Where seat 0 sits, in seats clockwise from straight up. The middle ring is turned half a step. */
const START = [0.5, 0, 0.5];

/**
 * The 60 avatar numbers by colour: reds and pinks, oranges, yellows, greens, blues and purples,
 * browns, then greys and whites.
 * @type {readonly number[]}
 */
export const COLOUR_ORDER = Object.freeze([
  16, 33, 35, 37, 39, 42, 51, 55, 56, 24, 27,
  0, 5, 4, 43, 44, 58, 21, 34,
  15, 36, 40, 48, 53, 54, 57, 47,
  2, 10, 18, 23, 30, 41, 52, 59,
  11, 12, 14, 1, 17, 38,
  8, 9, 25, 31, 32, 45, 46,
  7, 13, 22, 26, 50, 3, 6, 19, 20, 28, 29, 49,
]);

/**
 * A seat on the circle. `left` and `top` are % of the square box; `angle` is degrees clockwise from
 * straight up, in [0, 360).
 * @typedef {{ ring: 0 | 1 | 2, left: number, top: number, angle: number }} Seat
 */

/**
 * Deal the items onto rings of the given sizes, one at a time, to the ring furthest behind its
 * share, so each ring gets an even spread of the whole order.
 * @param {readonly number[]} order
 * @param {readonly number[]} sizes
 * @returns {number[][]}
 */
function deal(order, sizes) {
  const rings = sizes.map(() => /** @type {number[]} */ ([]));
  order.forEach((item, n) => {
    let best = -1;
    let bestGap = -Infinity;
    sizes.forEach((size, k) => {
      const gap = (size * (n + 1)) / order.length - rings[k].length;
      if (rings[k].length < size && gap > bestGap) {
        bestGap = gap;
        best = k;
      }
    });
    rings[best].push(item);
  });
  return rings;
}

/** @type {({ avatar: number } & Seat)[]} */
const SEATS = [];
deal(COLOUR_ORDER, RING_SIZES).forEach((avatars, k) => {
  const ring = /** @type {0 | 1 | 2} */ (k);
  avatars.forEach((avatar, j) => {
    const turns = (j + START[k]) / avatars.length;
    const rad = turns * 2 * Math.PI;
    SEATS.push({
      avatar,
      ring,
      left: 50 + RADIUS[k] * Math.sin(rad),
      top: 50 - RADIUS[k] * Math.cos(rad),
      angle: turns * 360,
    });
  });
});

/**
 * All 60 seats in drawing and keyboard order: outer ring first, each ring clockwise from the top.
 * @returns {({ avatar: number } & Seat)[]}
 */
export function ringSeats() {
  return SEATS.map((s) => ({ ...s }));
}

/**
 * The seat of one emoji (the seat without its `avatar` field), or null if it is not an integer 0 to 59.
 * @param {number} avatar
 * @returns {Seat | null}
 */
export function seatOf(avatar) {
  if (!Number.isInteger(avatar)) return null;
  const s = SEATS.find((x) => x.avatar === avatar);
  if (!s) return null;
  const { ring, left, top, angle } = s;
  return { ring, left, top, angle };
}
