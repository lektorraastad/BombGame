import { renderLogo } from "/app/logo.js";
import { avatarImg, trophyImg } from "/app/avatars.js";
import { tiles } from "/app/tiles.js";
export { avatarImg, trophyImg, tiles };
export const top = () => `<header class="top">${renderLogo("small")}<span class="who">Aisha</span><span class="room">Room XAVU</span></header>`;
export const stat = (n, label) => `<div class="stat"><b>${n}</b><span>${label}</span></div>`;
export const award = (label) => `<span class="award"><span class="star">★</span>${label}</span>`;
export const me = () => `<span class="who2">${avatarImg(11)}<span class="plate">Aisha</span></span>`;
export const STATS = `${stat(21, "words played")}${stat(18, "on your turns")}${stat(3, "silently")}`;
export const AWARDS = `${award("Rarest word")}${award("Most words")}`;
export const card = () => `<section class="mine"><header><h2>Your game</h2>${me()}</header><div class="stats">${STATS}</div>
  <div class="row"><span class="k">Your longest</span>${tiles("additional")}</div><div class="row"><span class="k">Your rarest</span>${tiles("deceptive")}</div>
  <div class="row"><span class="k">Your awards</span><div class="awards">${AWARDS}</div></div></section>`;
