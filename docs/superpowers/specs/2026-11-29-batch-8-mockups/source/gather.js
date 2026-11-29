// Pieces for "the top three gather": a name in letter tiles at a point, the tiles popping in, the plate going.
import { trophyImg } from "/mock/top3.js";
import { empty } from "/mock/ending.js";
export { empty };
/** A name in tiles at (x, y) in the ring: centred there, or starting there (align "left"). Hidden until popped. */
export const nameTiles = (place, name, x, y, size, align = "center") =>
  `<span class="tiles gname" data-place="${place}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;font-size:${size}px;--tx:${align === "left" ? "0" : "-50%"}">${Array.from(name, (c) => `<span class="tile">${c}</span>`).join("")}</span>`;
export const cup = (x, y, size, at) => `<div class="cup" style="left:${x - size / 2}px;top:${y}px;--at:${at}ms"><span style="display:block;width:${size}px;height:${size}px">${trophyImg()}</span></div>`;
/** The plate shrinks away and the name pops in letter by letter, each with a flash of yellow. Returns when it is done. */
export function toTiles(info, place, at) {
  const css = getComputedStyle(document.documentElement), spark = css.getPropertyValue("--spark").trim(), tile = css.getPropertyValue("--tile").trim();
  info.seat(place).querySelector(".nameplate").animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.5)" }], { duration: 200, delay: at, fill: "forwards" });
  const tiles = [...document.querySelectorAll(`.gname[data-place="${place}"] .tile`)];
  tiles.forEach((el, k) => { const delay = at + 120 + k * 75;
    el.animate([{ transform: "translateY(-16px) scale(0.3) rotate(-14deg)", opacity: 0, offset: 0, easing: "cubic-bezier(.2,.7,.3,1)" }, { transform: "translateY(-6px) scale(1.18) rotate(4deg)", opacity: 1, offset: 0.6, easing: "ease-in" },
      { transform: "translateY(2px) scale(1.05, 0.9)", opacity: 1, offset: 0.82, easing: "ease-out" }, { transform: "none", opacity: 1, offset: 1 }], { duration: 400, delay, fill: "both" });
    el.animate([{ backgroundColor: spark, offset: 0 }, { backgroundColor: spark, offset: 0.5 }, { backgroundColor: tile, offset: 1 }], { duration: 900, delay, fill: "both" }); });
  return at + 120 + (tiles.length - 1) * 75 + 400;
}
