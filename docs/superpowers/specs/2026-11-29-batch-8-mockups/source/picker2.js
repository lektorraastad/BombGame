import { AVATARS, avatarImg } from "/app/avatars.js";
import { renderLogo } from "/app/logo.js";
export { avatarImg };
export const ME = 11; // Dolphin
export const OTHERS = [[21, "Jonas"], [33, "Ingrid"], [0, "Emil"], [43, "Nora"], [50, "Oskar"], [6, "Sofie"], [39, "Mats"], [14, "Leah"], [54, "Henrik"]];
// The emoji by main colour (sorted by eye, for the mockup).
export const FAMILIES = {
  red: [16, 33, 35, 37, 39, 42, 51, 55, 56],
  orange: [0, 5, 4, 43, 44, 58],
  yellow: [21, 34, 15, 36, 40, 48, 53, 54, 57, 47],
  green: [2, 10, 18, 23, 30, 41, 52, 59],
  blue: [11, 12, 14],
  purple: [1, 17, 38],
  pink: [24, 27],
  brown: [8, 9, 25, 31, 32, 45, 46],
  grey: [7, 13, 22, 26, 50],
  white: [3, 6, 19, 20, 28, 29, 49],
};
export const RAINBOW = Object.values(FAMILIES).flat();
const taken = new Set(OTHERS.map(([i]) => i));
export function token(i, style = "") {
  const cls = i === ME ? "tok mine" : taken.has(i) ? "tok taken" : "tok";
  return `<span class="${cls}" title="${AVATARS[i].label}"${style ? ` style="${style}"` : ""}>${avatarImg(i)}</span>`;
}
export const range = (from, to) => Array.from({ length: to - from }, (_, k) => from + k);
export const chip = ([i, name]) => `<li>${avatarImg(i)}<span>${name}</span></li>`;
export const top = () => `<header class="top">${renderLogo("small")}<span class="who">Aisha</span><span class="room">Room XAVU</span></header>`;
export const you = () => `${avatarImg(ME)}<div class="plate">Aisha</div><p class="cap">This is you on the big screen</p><h1>You're in!</h1><p class="wait">The game starts soon.</p>`;
export const inroom = () => `<b>10 in the room</b><ul class="names">${OTHERS.map(chip).join("")}</ul>`;
/** The standard page: you on the left, a panel on the right. */
export function standard(panelHtml) {
  document.body.innerHTML = `<div class="wrap">${top()}<div class="cols"><section class="you">${you()}</section><section class="m-card">${panelHtml}</section></div><div class="inroom">${inroom()}</div></div>`;
}
