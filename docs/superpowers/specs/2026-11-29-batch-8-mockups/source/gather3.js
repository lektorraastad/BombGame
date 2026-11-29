// "Gather as the flame passes", as chosen, with no trophy. Each mockup may add its own ending.
import { setup } from "/mock/ending.js";
import { nameTiles, toTiles, empty } from "/mock/gather.js";
export const NAMES = { 1: "Ingrid", 2: "Jonas", 3: "Emil" };
/** @param {{ lower?: number, extra?: (info: any, P: any) => string }} o lower: move second and third down a little */
export function gather3({ lower = 0, extra = () => "" } = {}) {
  const FONT = { 1: 36, 2: 22, 3: 22 }, FROM = { 1: 2.35, 2: 1.8, 3: 1.8 }, T3 = 1592, T2 = 2788;
  let P;
  const s = setup((info) => { const { END, xy, ring } = info, { cx, cy } = ring;
    P = { 1: [cx, cy - 40, 2.3], 2: [cx - 150, cy + 82 + lower, 1.5], 3: [cx + 150, cy + 82 + lower, 1.5] };
    const names = [1, 2, 3].map((n) => nameTiles(n, NAMES[n], P[n][0], P[n][1] + 20 * P[n][2] + 2, FONT[n])).join("");
    return { bombOut: END + 200, extra: empty(xy[3], T3 + 800) + empty(xy[2], T2 + 800) + empty(xy[1], END + 900) + names + extra(info, P) }; });
  const go = { 3: T3 + 500, 2: T2 + 500, 1: s.END + 600 }, done = {};
  for (const n of [3, 2, 1]) { s.walk(n, P[n][0], P[n][1], FROM[n], P[n][2], go[n]); done[n] = toTiles(s, n, go[n] + 880); }
  // Where the winner's name sits: its centre, and the first tile's start time.
  return { s, P, done: done[1], nameAt: go[1] + 880 + 120, name: { x: P[1][0], y: P[1][1] + 20 * P[1][2] + 2 }, tiles: [...document.querySelectorAll('.gname[data-place="1"] .tile')] };
}
export const colours = () => { const c = getComputedStyle(document.documentElement); return Object.fromEntries(["spark", "tile", "tile-ink", "tile-edge", "lives"].map((k) => [k, c.getPropertyValue(`--${k}`).trim()])); };
