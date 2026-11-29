import { renderLogo } from "/app/logo.js";
import { avatarImg, trophyImg } from "/app/avatars.js";
import { tiles } from "/app/tiles.js";
export { avatarImg, trophyImg, tiles };
export const FIRST = { n: 1, name: "Ingrid", a: 33 }, SECOND = { n: 2, name: "Jonas", a: 21 }, THIRD = { n: 3, name: "Emil", a: 0 };
export const top = () => `<header class="top">${renderLogo("small")}<span class="who">Aisha</span><span class="room">Room XAVU</span></header>`;
const stat = (n, label) => `<div class="stat"><b>${n}</b><span>${label}</span></div>`;
const award = (label) => `<span class="award"><span class="star">★</span>${label}</span>`;
const me = () => `<span class="who2">${avatarImg(11)}<span class="plate">Aisha</span></span>`;
const parts = () => `<div class="stats">${stat(21, "words played")}${stat(18, "on your turns")}${stat(3, "silently")}</div>
  <div class="row"><span class="k">Your longest</span>${tiles("additional")}</div><div class="row"><span class="k">Your rarest</span>${tiles("deceptive")}</div>
  <div class="row"><span class="k">Your awards</span><div class="awards">${award("Rarest word")}${award("Most words")}</div></div>`;
/** The "Your game" card as locked in, and the same content as one wide strip. */
export const yourCard = () => `<section class="c"><div class="band">Your game${me()}</div><div class="body">${parts()}</div></section>`;
export const yourStrip = () => `<section class="c strip"><div class="band">Your game${me()}</div><div class="body">${parts()}</div></section>`;
/** A place number on a letter tile. */
export const place = (n) => `<span class="tiles place"><span class="${n === 1 ? "tile matched" : "tile"}">${n}</span></span>`;
export const nameplate = (name) => `<span class="nameplate">${name}</span>`;
export const next = `<p class="next">Game over. Waiting for the next game…</p>`;
export const page = (html) => { document.body.innerHTML = `<div class="wrap">${top()}${html}</div>`; };
