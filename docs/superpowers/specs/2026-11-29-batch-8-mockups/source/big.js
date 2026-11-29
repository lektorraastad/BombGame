// The big screen: the chosen fuse animation at projector size, then the award cards.
// ?side: the circle moves left and the cards sit beside it. Default: the ring fades and the cards come in below.
import { renderLogo } from "/app/logo.js";
import { tiles } from "/app/tiles.js";
import { avatarImg } from "/mock/top3.js";
import { MIXED, makeRing, pathOf, seatsHtml, fuseHtml, flameHtml, burn, whenAt, bombHtml, bombCss } from "/mock/fuse.js";
import { nameTiles, toTiles, empty } from "/mock/gather.js";
import { litLift, lightHtml, burstHtml } from "/mock/lit.js";

const SIDE = new URLSearchParams(location.search).has("side");
document.body.classList.add("big"); if (SIDE) document.body.classList.add("side");
bombCss();
const L = MIXED, n = L.length, seatOf = (place) => L.findIndex((p) => p[2] === place), w = seatOf(1), SF = w / n;
const steps = (i, dir) => (((dir * (i - w)) % n) + n) % n, DIR = steps(seatOf(3), 1) < steps(seatOf(2), 1) ? 1 : -1;
const ring = makeRing({ W: 900, H: 520, n, even: true }), D = pathOf(ring.lap(SF, DIR)), { cx, cy } = ring;
const T = { t0: 400, dur: 4400, stops: [[0, 0], [0.7, 0.86], [1, 1]] }, pass = (i) => whenAt(ring.along(SF, i, DIR), T);
const END = T.t0 + T.dur, T3 = pass(seatOf(3)), T2 = pass(seatOf(2)), POP = END + 2550, CARDS = POP + 1900;
const xy = { 1: ring.seat(w), 2: ring.seat(seatOf(2)), 3: ring.seat(seatOf(3)) };
const NAMES = { 1: "Ingrid", 2: "Jonas", 3: "Emil" }, FONT = { 1: 36, 2: 22, 3: 22 }, FROM = { 1: 2.35, 2: 1.8, 3: 1.8 };
const P = { 1: [cx, cy - 40, 2.3], 2: [cx - 150, cy + 82, 1.5], 3: [cx + 150, cy + 82, 1.5] };
const LETTERS = Array.from("WORDFIREWORDFIRE");
const names = [1, 2, 3].map((k) => nameTiles(k, NAMES[k], P[k][0], P[k][1] + 20 * P[k][2] + 2, FONT[k])).join("");
const extra = empty(xy[3], T3 + 800) + empty(xy[2], T2 + 800) + empty(xy[1], END + 900) + names + lightHtml(P, POP) + burstHtml(P[1][0], P[1][1] + 10, LETTERS, "lit");

const who = (a, name) => `<span class="r-who">${avatarImg(a)}<span class="r-plate">${name}</span></span>`;
const wordCard = (label, word, a, name) => `<div class="r-card"><span class="r-lbl">${label}</span><div class="r-cword" style="--n:${word.length}">${tiles(word)}</div><div class="r-names">${who(a, name)}</div></div>`;
const bigCard = (label, a, name) => `<div class="r-card"><span class="r-lbl">${label}</span>${avatarImg(a, "r-big")}<div class="r-names"><span class="r-plate">${name}</span></div></div>`;
const cards = wordCard("Longest word", "australian", 21, "Jonas") + wordCard("Rarest word", "aircraft", 14, "Nora") + bigCard("Most words", 33, "Ingrid") + bigCard("Best ghost", 3, "Thea");

document.body.innerHTML = `<div class="logo-at">${renderLogo("small")}</div>
  <div class="lift"><div class="ring anim fz" style="--end:${END + 200}ms"><div class="glow"></div>${fuseHtml(ring, D)}${extra}${seatsHtml(L, ring, (i) => `--p:${pass(i)}ms;--d:${pass(i)}ms`)}
  <div class="mid">${bombHtml()}</div>${flameHtml(D)}</div></div><div class="r-awards">${cards}</div>`;
const root = document.querySelector(".ring");
burn(root, T);
const info = { seat: (place) => [...document.querySelectorAll(".seat.hi")].find((s) => s.querySelector(".badge").textContent.trim() === String(place)) };
const walk = (place, x, y, from, to, delay) => { const s = info.seat(place), o = { duration: 900, delay, fill: "forwards", easing: "cubic-bezier(.4,0,.2,1)" };
  s.style.zIndex = 5; s.animate([{ left: `${xy[place][0]}px`, top: `${xy[place][1]}px` }, { left: `${x}px`, top: `${y}px` }], o);
  s.querySelector(".in").animate([{ transform: `scale(${from})` }, { transform: `scale(${to})` }], o); };
const go = { 3: T3 + 500, 2: T2 + 500, 1: END + 600 };
for (const k of [3, 2, 1]) { walk(k, P[k][0], P[k][1], FROM[k], P[k][2], go[k]); toTiles(info, k, go[k] + 880); }
litLift({ tiles: [...document.querySelectorAll('.gname[data-place="1"] .tile')], nameAt: go[1] + 880 + 120 }, POP, 0, 0.55);
document.querySelectorAll(".burst .b").forEach((el, i) => {
  const a = ((i + 0.5) / LETTERS.length) * 2 * Math.PI, r = i % 2 ? 175 : 235, x = Math.cos(a) * r, y = Math.sin(a) * r * 0.66, spin = ((i * 53) % 90) - 45;
  el.animate([{ transform: "translate(-50%, -50%) scale(0.3) rotate(0deg)", opacity: 1, offset: 0, easing: "cubic-bezier(.15,.8,.3,1)" },
    { transform: `translate(calc(-50% + ${x * 0.86}px), calc(-50% + ${y * 0.86}px)) scale(1) rotate(${spin}deg)`, opacity: 1, offset: 0.55, easing: "linear" },
    { transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(0.55) rotate(${spin * 1.3}deg)`, opacity: 0, offset: 1 }], { duration: 950, delay: POP + 40, fill: "forwards" });
});
// Then the award cards.
const ease = "cubic-bezier(.4,0,.2,1)", lift = document.querySelector(".lift");
if (SIDE) lift.animate([{ transform: "none" }, { transform: "translateX(-19.5vw) scale(0.66)" }], { duration: 900, delay: CARDS, fill: "forwards", easing: ease });
else {
  lift.animate([{ transform: "none" }, { transform: "translateY(-13vh)" }], { duration: 900, delay: CARDS, fill: "forwards", easing: ease });
  for (const el of document.querySelectorAll(".seat.dim, svg.art, .empty, .warm")) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, delay: CARDS, fill: "forwards" });
}
document.querySelectorAll(".r-card").forEach((el, k) => el.animate([{ opacity: 0, transform: "translateY(4vh)" }, { opacity: 1, transform: "none" }], { duration: 450, delay: CARDS + 700 + k * 160, fill: "forwards", easing: "ease-out" }));
window.CARDS = CARDS; window.END = END; window.GO = go; window.POP = POP; window.T = T;
window.TOTAL = CARDS + 700 + 3 * 160 + 450;
if (!window.WHOLE) document.body.classList.add("ready");
