// The fuse round the ring, for the mockups: geometry, seats, and the burning fuse with its flame.
import { avatarImg, trophyImg, nameplate, place } from "/mock/top3.js";
import { renderBomb, BOMB_CSS } from "/app/bomb.js";
export { trophyImg };
// The class as in the earlier mockups (the top three happen to be passed in the order 3, 2, 1) ...
export const LUCKY = [["Ingrid", 33, 1], ["Ola", 44], ["Kristian", 24], ["Sofie", 6], ["Aisha", 11], ["Jonas", 21, 2], ["Mats", 36], ["Nora", 14], ["Thea", 3], ["Filip", 29], ["Emil", 0, 3], ["Oskar", 51], ["Maja", 13], ["Henrik", 7], ["Leah", 32]];
// ... and with the top three in seats where the flame meets them in the "wrong" order (1, 2, then 3).
export const MIXED = [["Ola", 44], ["Kristian", 24], ["Sofie", 6], ["Emil", 0, 3], ["Mats", 36], ["Nora", 14], ["Aisha", 11], ["Thea", 3], ["Jonas", 21, 2], ["Filip", 29], ["Oskar", 51], ["Maja", 13], ["Henrik", 7], ["Ingrid", 33, 1], ["Leah", 32]];

/** An oval ring of n seats in a W by h box. even: seats evenly spaced along the line (for a wide oval). */
export function makeRing({ W, H, n, even = false }) {
  const cx = W / 2, cy = H / 2, rx = 0.43 * W, ry = 0.42 * H, S = 720, pts = [], len = [0];
  for (let k = 0; k <= S; k++) { const t = (k / S) * 2 * Math.PI; pts.push([cx + rx * Math.sin(t), cy - ry * Math.cos(t)]); }
  for (let k = 1; k <= S; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const total = len[S];
  const idx = (f) => { f = ((f % 1) + 1) % 1; if (!even) return Math.round(f * S); let k = 0; while (len[k] < f * total) k++; return k; };
  return {
    W, H, cx, cy, total,
    at: (f) => pts[idx(f)],
    seat: (i) => pts[idx(i / n)],
    /** The points of one lap anticlockwise, starting (and ending) at ring fraction sf. */
    lap: (sf, dir = -1) => { const k0 = idx(sf); return Array.from({ length: S + 1 }, (_, j) => pts[(((k0 + dir * j) % S) + S) % S]); },
    /** How far along that lap (0 to 1, by length) seat i is. The seat at the start counts as the end. */
    along: (sf, i, dir = -1) => { const d = (((-dir * (len[idx(sf) % S] - len[idx(i / n) % S])) % total) + total) % total; return d < 0.5 ? 1 : d / total; },
  };
}
export const pathOf = (points) => "M" + points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");
export const lengthOf = (points) => points.slice(1).reduce((s, p, k) => s + Math.hypot(p[0] - points[k][0], p[1] - points[k][1]), 0);

/** Every seat. vars(i, n): the CSS variables (--p: when the flame passes, --d: when it dims or lights up). */
export function seatsHtml(list, ring, vars, me = null) {
  return list.map(([name, a, n], i) => { const [x, y] = ring.seat(i);
    return `<div class="seat${n ? " hi" : " dim"}${n === 1 ? " one" : ""}${name === me ? " me" : ""}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;${vars(i, n)}"><div class="in">${n ? `<span class="badge">${place(n)}</span>` : ""}${avatarImg(a)}${nameplate(name)}</div></div>`;
  }).join("");
}
const FLAME = `<svg viewBox="0 0 40 56"><path d="M20 0 C27 13 40 22 37 38 C35 50 27 56 20 56 C12 56 3 50 3 38 C3 25 14 19 20 0Z" style="fill: var(--lives)"/><path d="M20 22 C24 30 30 34 28 43 C27 50 23 52 20 52 C16 52 12 49 12 43 C12 35 18 31 20 22Z" style="fill: var(--spark)"/></svg>`;
/** The fuse (ash underneath, the fuse on top) and the flame, for a path D. */
export const fuseHtml = (ring, D) => `<svg class="art" viewBox="0 0 ${ring.W} ${ring.H}"><path class="ash" d="${D}"/><path class="edge" pathLength="100" d="${D}"/><path class="core" pathLength="100" d="${D}"/></svg>`;
export const flameHtml = (D) => `<div class="flame" style="offset-path: path('${D}')">${FLAME}</div>`;
/**
 * Burn the fuse: the flame travels the path and the fuse disappears behind it, leaving ash.
 * stops: [[share of the time, share of the distance], ...] so the flame can slow down. Returns when(distance) in ms.
 */
export function burn(root, { t0, dur, stops = [[0, 0], [1, 1]] }) {
  const timing = { duration: dur, delay: t0, fill: "both" };
  root.querySelector(".flame").animate(stops.map(([t, d]) => ({ offset: t, offsetDistance: `${d * 100}%` })), timing);
  for (const el of root.querySelectorAll(".edge, .core")) el.animate(stops.map(([t, d]) => ({ offset: t, strokeDashoffset: -100 * d })), timing);
  root.querySelector(".flame").animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.2)" }], { duration: 260, delay: t0 + dur, fill: "forwards" });
}
/** When (ms) the flame has gone a share d of the distance, for the same stops. */
export function whenAt(d, { t0, dur, stops = [[0, 0], [1, 1]] }) {
  for (let k = 1; k < stops.length; k++) { const [ta, da] = stops[k - 1], [tb, db] = stops[k];
    if (d <= db) return Math.round(t0 + dur * (ta + ((d - da) / (db - da || 1)) * (tb - ta))); }
  return t0 + dur;
}
const QUIET = { lit: false, arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null };
export const bombHtml = () => renderBomb(QUIET, "");
/** The game's own explosion, set to go off `at` ms into the animation. */
export const boomHtml = (at) => renderBomb({ ...QUIET, explosion: { elapsedMs: 0 } }, "").replaceAll("animation-delay:-0ms", `animation-delay:${at}ms`);
export const middle = () => `<div class="mid">${bombHtml()}${trophyImg()}<p>Game over</p></div>`;
export function bombCss() { const s = document.createElement("style"); s.textContent = BOMB_CSS; document.head.append(s); }
