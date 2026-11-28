// Geometry for the ring mockups. Fractions run clockwise from the top of the ring.
import { FAMILIES as F } from "/mock/picker2.js";

/** An ellipse sampled finely, with a lookup by fraction of the way round (even spacing along the line). */
export function ellipse(rx, ry) {
  const S = 3000, pts = [], len = [0];
  for (let k = 0; k <= S; k++) pts.push([rx * Math.sin((k / S) * 2 * Math.PI), -ry * Math.cos((k / S) * 2 * Math.PI)]);
  for (let k = 1; k <= S; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const index = (frac) => { const want = (((frac % 1) + 1) % 1) * len[S]; let lo = 0, hi = S; while (lo < hi) { const m = (lo + hi) >> 1; if (len[m] < want) lo = m + 1; else hi = m; } return lo; };
  return {
    at: (frac) => pts[index(frac)],
    /** A point d px outside (or, negative, inside) the line, straight out from it. */
    off: (frac, d) => { const k = index(frac), a = pts[Math.max(0, k - 1)], b = pts[Math.min(S, k + 1)], t = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [pts[k][0] + ((b[1] - a[1]) / t) * -d * -1, pts[k][1] - ((b[0] - a[0]) / t) * d]; },
    /** An SVG path along the ellipse from one fraction to another. */
    path: (from, to) => { const a = index(from), b = index(to); return "M" + pts.slice(a, b + 1).map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L"); },
  };
}
/** Deal an ordered list onto rings of the given sizes, so each ring gets the whole order, evenly. */
export function deal(order, counts) {
  const out = counts.map(() => []), total = order.length;
  order.forEach((item, n) => {
    let best = 0, bestGap = -Infinity;
    counts.forEach((c, k) => { const gap = (c * (n + 1)) / total - out[k].length; if (gap > bestGap && out[k].length < c) { bestGap = gap; best = k; } });
    out[best].push(item);
  });
  return out;
}
export const pos = ([x, y], cy) => `left:calc(50% + ${x.toFixed(1)}px);top:${(cy + y).toFixed(1)}px`;
/** The emoji in seven colour groups, with a colour for each group's soft band. */
export const GROUPS = [["#E0303F", [...F.red, ...F.pink]], ["#F28C28", [...F.orange, 21, 34]], ["#FFC93C", F.yellow.slice(2)], ["#58B04A", F.green],
  ["#4A90E2", [...F.blue, ...F.purple]], ["#A9713F", F.brown], ["#C9D1D9", [...F.grey, ...F.white]]];
export const ORDER = GROUPS.flatMap(([, list]) => list);

/**
 * Place each colour group inside its own slice of the ring, shared between the rings by their sizes.
 * Returns, per ring, a list of [emoji, fraction round the ring].
 */
export function slices(groups, sizes) {
  const total = sizes.reduce((a, b) => a + b, 0), out = sizes.map(() => []);
  let done = 0;
  for (const [, list] of groups) {
    const s0 = done / total, s1 = (done + list.length) / total;
    done += list.length;
    // Share this group's emoji between the rings: whole numbers first, then the biggest leftovers.
    const exact = sizes.map((n) => (list.length * n) / total), counts = exact.map(Math.floor);
    let left = list.length - counts.reduce((a, b) => a + b, 0);
    exact.map((e, k) => [e - counts[k], k]).sort((a, b) => b[0] - a[0]).forEach(([, k]) => { if (left > 0) { counts[k]++; left--; } });
    let used = 0;
    counts.forEach((c, k) => { for (let j = 0; j < c; j++) out[k].push([list[used++], s0 + ((j + 0.5) / c) * (s1 - s0)]); });
  }
  return out;
}
