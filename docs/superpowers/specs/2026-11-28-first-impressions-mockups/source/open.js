// The open circle, tidied: shared by mockups open-2 to open-5.
import { token, top, chip, OTHERS, avatarImg, ME } from "/mock/picker2.js";
import { AVATARS } from "/app/avatars.js";
import { renderBomb, BOMB_CSS } from "/app/bomb.js";
import { tiles } from "/app/tiles.js";
import { deal, ORDER } from "/mock/ring.js";
export { ME, OTHERS, ORDER, token, avatarImg, tiles, AVATARS };
export const C = 300;
// Ring sizes chosen so the emoji are the same distance apart in every ring (about 64 px).
export const RINGS = [[271, 26], [209, 20], [147, 14]];
export const xy = (f, r) => [C + r * Math.sin(f * 2 * Math.PI), C - r * Math.cos(f * 2 * Math.PI)];
/** Every emoji's place: [emoji, fraction round, radius], each ring running through the colours in the same order. */
export function places(starts = [0.5, 0.5, 0.5]) {
  const sizes = RINGS.map((r) => r[1]);
  return deal(ORDER, sizes).flatMap((list, k) => list.map((i, j) => [i, (j + starts[k]) / sizes[k], RINGS[k][0]]));
}
export const at = (x, y) => `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px`;
export const tokens = (list) => list.map(([i, f, r]) => token(i, at(...xy(f, r)))).join("");
/** The lit bomb with the game's arrow turned to an angle (a fraction of a turn). */
export const bomb = (f, lit = true) => renderBomb({ lit, arrow: { from: f * 360, to: f * 360, elapsedMs: 5000 }, countdownMs: null, fuse: null, explosion: null, tension: null }, "");
export const fracOf = (x, y) => (Math.atan2(x - C, C - y) / (2 * Math.PI) + 1) % 1;
/** The side with you on it. extra: HTML under the name plate; room: show the list of who is in. */
export function youSide({ extra = "", button = "", room = true } = {}) {
  const names = room ? `<div class="inroom"><b>10 in the room</b><ul class="names">${OTHERS.map(chip).join("")}</ul></div>` : `<p class="count">10 in the room</p>`;
  return `<div class="side"><section class="you">${avatarImg(ME)}<div class="plate">Aisha</div>${extra}<p class="cap">This is you on the big screen</p>
    <h1>Pick your emoji</h1><p class="wait">You're in! The game starts soon.</p>${button}</section>${names}</div>`;
}
export function page(wheelHtml, opts) {
  const style = document.createElement("style"); style.textContent = BOMB_CSS; document.head.append(style);
  document.body.innerHTML = `<div class="wrap">${top()}<div class="cols">${youSide(opts)}<div class="wheel">${wheelHtml}</div></div></div>`;
}
