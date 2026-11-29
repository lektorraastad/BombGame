// The locked-in fuse animation (starts at the winner's seat, runs the way that meets 3rd before 2nd),
// with the ending left open: each mockup says what goes in the middle once the bomb has gone.
import { page, yourCard, next } from "/mock/top3.js";
import { MIXED, makeRing, pathOf, seatsHtml, fuseHtml, flameHtml, burn, whenAt, bombHtml, bombCss } from "/mock/fuse.js";
export function setup(build) {
  bombCss();
  const L = MIXED, n = L.length, seatOf = (place) => L.findIndex((p) => p[2] === place), w = seatOf(1), SF = w / n;
  const steps = (i, dir) => (((dir * (i - w)) % n) + n) % n, DIR = steps(seatOf(3), 1) < steps(seatOf(2), 1) ? 1 : -1;
  const ring = makeRing({ W: 660, H: 520, n }), D = pathOf(ring.lap(SF, DIR));
  const T = { t0: 400, dur: 4400, stops: [[0, 0], [0.7, 0.86], [1, 1]] }, pass = (i) => whenAt(ring.along(SF, i, DIR), T);
  const info = { ring, END: T.t0 + T.dur, xy: { 1: ring.seat(w), 2: ring.seat(seatOf(2)), 3: ring.seat(seatOf(3)) } };
  const { mid = "", extra = "", bombOut = info.END + 100 } = build(info);
  page(`<div class="pair"><div class="ring anim fz" style="--end:${bombOut}ms"><div class="glow"></div>${fuseHtml(ring, D)}${extra}${seatsHtml(L, ring, (i) => `--p:${pass(i)}ms;--d:${pass(i)}ms`)}
    <div class="mid">${bombHtml()}${mid}</div>${flameHtml(D)}</div>${yourCard()}</div>${next}`);
  burn(document.querySelector(".ring"), T);
  info.seat = (place) => [...document.querySelectorAll(".seat.hi")].find((s) => s.querySelector(".badge").textContent.trim() === String(place));
  /** Walk a place's seat to a point and a size. */
  info.walk = (place, x, y, from, to, delay) => { const s = info.seat(place), o = { duration: 900, delay, fill: "forwards", easing: "cubic-bezier(.4,0,.2,1)" };
    s.style.zIndex = 5; s.animate([{ left: `${info.xy[place][0]}px`, top: `${info.xy[place][1]}px` }, { left: `${x}px`, top: `${y}px` }], o);
    s.querySelector(".in").animate([{ transform: `scale(${from})` }, { transform: `scale(${to})` }], o); };
  return info;
}
export const empty = ([x, y], at) => `<div class="empty" style="left:${x}px;top:${y}px;animation-delay:${at}ms"></div>`;
