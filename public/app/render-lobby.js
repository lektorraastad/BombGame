// The student's emoji page, as HTML strings. Pure: no DOM access. The lobby and the spectator
// screen share it: "this is you" at the top, the room list, and the 60 emoji on three rings round a
// bomb whose arrow points at the player's own seat. Every piece of text that came from a player
// goes through esc().
import { AVATARS, avatarImg } from "./avatars.js";
import { renderBomb, ARROW_SWING_MS } from "./bomb.js";
import { ringSeats, seatOf } from "./emoji-ring.js";
import { esc } from "./escape.js";
import { nameClass } from "./render-circle.js";
import { resultLine } from "./render-player.js";
import { tiles } from "./tiles.js";

/** How many other players the room list shows before "+ N more". */
export const MAX_OTHERS = 10;

/** The dice emoji on the Surprise me button. */
const DICE = 55;

/**
 * @typedef {{ from: number, to: number, elapsedMs: number }} Pick
 */

/** @param {any} view @param {any} p */
export const isMe = (view, p) => (typeof view.me?.id === "string" ? p.id === view.me.id : p.nickname === view.me?.nickname);

/** @param {any} view @returns {any[]} */
const playersOf = (view) => (Array.isArray(view.players) ? view.players : []);

/**
 * The circle of 60 emoji with the bomb in the middle. The player's own is pressed; ones other players
 * have are disabled and marked taken. The bomb's arrow points at the player's own seat (swinging
 * there when `pick` says so); with no valid emoji there is no arrow.
 * @param {any} view a playerView from the server
 * @param {Pick | null} [pick]
 * @returns {string}
 */
export function renderPicker(view, pick = null) {
  const me = view.me ?? {};
  const taken = new Set(playersOf(view).filter((p) => !isMe(view, p)).map((p) => p.avatar));
  const mySeat = seatOf(me.avatar);
  const arrow = !mySeat
    ? null
    : pick
      ? { from: pick.from, to: pick.to, elapsedMs: pick.elapsedMs }
      : { from: mySeat.angle, to: mySeat.angle, elapsedMs: ARROW_SWING_MS };
  const buttons = ringSeats()
    .map((s) => {
      const mine = me.avatar === s.avatar;
      const off = !mine && taken.has(s.avatar);
      return `<button type="button" class="pick${off ? " taken" : ""}" data-avatar="${s.avatar}" aria-label="${esc(AVATARS[s.avatar].label)}" aria-pressed="${mine}" style="left:${s.left}%;top:${s.top}%"${off ? " disabled" : ""}>${avatarImg(s.avatar)}</button>`;
    })
    .join("");
  const bomb = renderBomb({ lit: false, arrow, countdownMs: null, fuse: null, explosion: null, tension: null }, "");
  return `<section class="picker" aria-labelledby="pickhead"><div class="ring">${buttons}${bomb}</div></section>`;
}

/** @param {any} p */
const nameChip = (p) => `<li>${avatarImg(p.avatar)}<span>${esc(p.nickname)}</span></li>`;

/**
 * The whole lobby or spectator screen body.
 * @param {any} view a playerView from the server
 * @param {{ lastResult?: import("./render-player.js").ResultInfo, pick?: Pick | null }} ui
 * @param {"lobby" | "spectator"} kind
 * @returns {string}
 */
export function renderLobby(view, ui, kind) {
  const me = view.me ?? {};
  const label = AVATARS[me.avatar]?.label ?? "";
  const players = playersOf(view);
  const others = players.filter((p) => !isMe(view, p));
  // One name more than MAX_OTHERS takes the same room as "+ 1 more", so it shows instead.
  const fits = others.length <= MAX_OTHERS + 1;
  const shown = (fits ? others : others.slice(0, MAX_OTHERS)).map(nameChip).join("");
  const more = fits ? "" : `<li class="more">+ ${others.length - MAX_OTHERS} more</li>`;
  const line = kind === "spectator" ? "You'll join the next game. Watch the big screen for now." : "You're in! The game starts soon.";
  const paused = kind === "spectator" && view.paused ? `<div class="banner">Paused by the host</div>` : "";
  const you =
    `<section class="you">${avatarImg(me.avatar, "big")}<div class="you-plate ${nameClass(me.nickname ?? "")}">${esc(me.nickname ?? "")}</div>`
    + `<div class="you-word">${tiles(label.toLowerCase())}</div><p class="you-cap">This is you on the big screen</p>`
    + `<h1 id="pickhead">Pick your emoji</h1><p class="you-line">${line}</p>`
    + `<button type="button" id="surprise" class="surprise">${avatarImg(DICE)}Surprise me</button>`
    + `${resultLine(ui.lastResult, null)}`
    + `<p class="room-count">${players.length} in the room</p><ul class="names">${shown}${more}</ul></section>`;
  return `<main class="lobby${kind === "spectator" ? " spectator" : ""}">${paused}${you}${renderPicker(view, ui.pick ?? null)}</main>`;
}
