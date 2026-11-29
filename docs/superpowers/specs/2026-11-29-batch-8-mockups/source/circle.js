// The results circle for the mockups: the same seats as during the game, the top three marked.
import { avatarImg, trophyImg, nameplate, place } from "/mock/top3.js";
import { renderBomb, BOMB_CSS } from "/app/bomb.js";
export const ALL = [["Ingrid", 33, 1], ["Ola", 44], ["Kristian", 24], ["Sofie", 6], ["Aisha", 11], ["Jonas", 21, 2], ["Mats", 36], ["Nora", 14], ["Thea", 3], ["Filip", 29], ["Emil", 0, 3], ["Oskar", 51], ["Maja", 13], ["Henrik", 7], ["Leah", 32]];
export const RX = 43, RY = 42;
/** A seat's place in % of the ring's box; `pull` (0 to 1) moves it towards the middle. */
export const spot = (i, pull = 0, n = ALL.length) => { const t = (i / n) * 2 * Math.PI; return [50 + RX * (1 - pull) * Math.sin(t), 50 - RY * (1 - pull) * Math.cos(t)]; };
/**
 * Every seat. opts.pull(n): how far place n steps towards the middle; opts.style(i, n): extra inline style;
 * opts.skip: a place to leave out (drawn somewhere else); opts.me: mark your own seat.
 */
/** The same, but with the seats evenly spaced along a wide oval of w by h px (so the sides don't crowd). */
export function spotEven(i, pull, w, h, n = ALL.length) {
  const rx = (RX / 100) * w, ry = (RY / 100) * h, S = 2000, pts = [], len = [0];
  for (let k = 0; k <= S; k++) pts.push([Math.sin((k / S) * 2 * Math.PI), -Math.cos((k / S) * 2 * Math.PI)]);
  for (let k = 1; k <= S; k++) len.push(len[k - 1] + Math.hypot((pts[k][0] - pts[k - 1][0]) * rx, (pts[k][1] - pts[k - 1][1]) * ry));
  const want = (i / n) * len[S]; let k = 0; while (len[k] < want) k++;
  return [50 + RX * (1 - pull) * pts[k][0], 50 + RY * (1 - pull) * pts[k][1]];
}
export function seats(opts = {}) {
  return ALL.map(([name, a, n], i) => {
    if (n && n === opts.skip) return "";
    const pull = n && opts.pull ? opts.pull(n) : 0;
    const [x, y] = opts.even ? spotEven(i, pull, opts.even[0], opts.even[1]) : spot(i, pull);
    const cls = `seat${n ? " hi" : " dim"}${n === 1 ? " one" : ""}${opts.me && name === "Aisha" ? " me" : ""}`;
    const extra = opts.style ? opts.style(i, n) : "";
    return `<div class="${cls}" data-i="${i}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;${extra}"><div class="in">${n ? `<span class="badge">${place(n)}</span>` : ""}${avatarImg(a)}${nameplate(name)}</div></div>`;
  }).join("");
}
export const middle = () => `<div class="mid">${renderBomb({ lit: false, arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null }, "")}${trophyImg()}<p>Game over</p></div>`;
export function bombCss() { const s = document.createElement("style"); s.textContent = BOMB_CSS; document.head.append(s); }
