// The chosen ending: the winner's name arrives yellow, stays yellow and lifts; plus pieces for the burst.
import { colours } from "/mock/gather3.js";
export const lightHtml = (P, at) => `<div class="warm" style="--at:${at}ms"></div><div class="halo" style="left:${P[1][0]}px;top:${P[1][1] + 20}px;--at:${at}ms"></div>`;
/** wave: ms between one tile lifting and the next (0: all together). jump: how high they hop first, in em. */
export function litLift(g, at, wave = 60, jump = 0.32) {
  const c = colours(), down = `inset 0 -0.12em 0 ${c["tile-edge"]}, 0 0 0 ${c["tile-ink"]}`, up = `inset 0 -0.12em 0 ${c["tile-edge"]}, 0 0.2em 0 ${c["tile-ink"]}`;
  g.tiles.forEach((el, k) => {
    el.animate([{ backgroundColor: c.spark }, { backgroundColor: c.spark }], { duration: 10, delay: g.nameAt, fill: "both" });
    el.animate([{ transform: "none", boxShadow: down }, { transform: `translateY(-${jump}em)`, boxShadow: up, offset: 0.55 }, { transform: "translateY(-0.2em)", boxShadow: up }], { duration: 380, delay: at + k * wave, fill: "forwards", easing: "ease-out" });
  });
}
export const burstHtml = (x, y, letters, cls = "") => `<div class="burst ${cls}" style="left:${x}px;top:${y}px">${letters.map((ch) => `<span class="b"><span class="tile">${ch}</span></span>`).join("")}</div>`;
