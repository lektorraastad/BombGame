// The end of the game as HTML strings: the projector's two steps (the winner and the award cards,
// then "Words we played") and each laptop's private "Your game" card. Pure: no DOM access, and every
// piece of text that came from a player (nicknames, words) goes through esc(), here or in tiles.js.
// No numbers per student anywhere on the projector: the cards carry names and words only, and the
// wall's count is the number of different words on it.
import { esc } from "./escape.js";
import { tiles, matchedTiles, promptLabel } from "./tiles.js";
import { renderLogo } from "./logo.js";
import { avatarImg, trophyImg } from "./avatars.js";
import { renderFinale } from "./render-finale.js";
import { FINALE } from "./finale.js";

/**
 * @typedef {{
 *   win?: import("./render-projector.js").WinMoment, // motion.win(): the winner's moment, on the awards step
 *   maxWords?: number,                                // how many words fit on the wall, measured by host-page.js
 *   finale?: { elapsedMs: number } | null,            // motion.finale(): the finale's clock; null draws its end picture
 *   aspect?: number,                                  // the ring box's width / height, measured by host-page.js
 * }} ResultsUi
 */

/**
 * A label map with no prototype, so a kind such as "constructor" or "__proto__" is never a label.
 * @param {Record<string, string>} labels @returns {Record<string, string>}
 */
const labelMap = (labels) => Object.freeze(Object.assign(Object.create(null), labels));
/** The cards' labels, by award kind. */
export const AWARD_LABEL = labelMap({
  longest: "Longest word",
  rarest: "Rarest word",
  longestRarest: "Longest and rarest word",
  mostWords: "Most words",
  comeback: "Comeback",
  bestGhost: "Best ghost",
});
/** The small label under an award word on the wall. */
const WALL_LABEL = labelMap({ longest: "Longest", rarest: "Rarest", longestRarest: "Longest and rarest" });
/** More names than this on one card, and they are drawn smaller. */
const MANY = 3;

/** @param {any} view */
const resultsOf = (view) => view?.results ?? {};
/** @param {any} r */
const awardsOf = (r) => (Array.isArray(r.awards) ? r.awards : []).filter((/** @type {any} */ a) => a && typeof a.kind === "string" && AWARD_LABEL[a.kind]);
/** How many award cards the results draw (the sound upgrade gives each its sound). @param {any} r a view's results */
export const awardsShown = (r) => (r && typeof r === "object" ? awardsOf(r).length : 0);
/** @param {any} r @returns {string[]} */
const wordsOf = (r) => (Array.isArray(r.words) ? r.words : []).filter((/** @type {unknown} */ w) => typeof w === "string");
/** @param {number} n @param {string} one */
const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** @param {any} view @param {string} id */
const playerOf = (view, id) => (Array.isArray(view.players) ? view.players : []).find((/** @type {any} */ p) => p.id === id);

/** The burst's letters: "WORDFIRE" twice, one tile each. */
const BURST = Array.from("WORDFIREWORDFIRE");
/** When the winner's name starts dropping in, and how far apart its tiles land (at most). */
const NAME_AT_MS = 320;
const NAME_STEP_MS = 80;

/**
 * The winner's name as tiles that drop in one after another: each tile's own delay (positive while
 * it is still to come). Every character goes through esc(), as in tiles.js.
 * @param {string} name @param {number} ms the win moment's elapsed time
 */
function droppingName(name, ms) {
  const chars = Array.from(String(name));
  const step = Math.min(NAME_STEP_MS, 880 / Math.max(1, chars.length - 1)); // the last lands within the moment
  const inner = chars
    .map((c, i) => (/^\s$/u.test(c)
      ? `<span class="gap"></span>`
      : `<span class="tile" style="animation-delay:${Math.round(NAME_AT_MS + i * step - ms)}ms">${esc(c)}</span>`))
    .join("");
  return `<span class="tiles">${inner}</span>`;
}

/**
 * The burst of letter tiles flying out from the winner and falling, all from the same moment.
 * Each tile's direction is fixed by its place, so the burst looks the same on every redraw.
 * @param {number} ms
 */
function winBurst(ms) {
  const parts = BURST.map((c, i) => {
    const a = ((i + 0.5) / BURST.length) * 2 * Math.PI;
    const r = i % 2 ? 4.2 : 5.6; // em, out from the middle
    const x = (Math.cos(a) * r).toFixed(2);
    const y = (Math.sin(a) * r * 0.6).toFixed(2);
    const spin = ((i * 47) % 120) - 60;
    return `<span class="burst-tile" style="animation-delay:-${ms}ms;--bx:${x}em;--by:${y}em;--spin:${spin}deg"><span class="tile">${c}</span></span>`;
  });
  return `<div class="win-burst" aria-hidden="true">${parts.join("")}</div>`;
}

/** The winners still in the view, in the results' order. @param {any} view @returns {any[]} */
export function winnersOf(view) {
  const r = resultsOf(view);
  return (Array.isArray(r.winners) ? r.winners : [])
    .map((/** @type {string} */ id) => playerOf(view, id))
    .filter((/** @type {any} */ p) => p && typeof p.nickname === "string");
}

/**
 * The winners' podium: the trophy, each winner's emoji and name on tiles, or "No winner this time".
 * While the win moment runs (motion.win()), the winners' emoji pop, their names drop in and the burst
 * plays once. Shared by the projector and the laptops.
 * @param {any} view a projector or player view in the results phase
 * @param {import("./render-projector.js").WinMoment} [win]
 * @returns {string}
 */
export function podium(view, win = null) {
  const winners = winnersOf(view);
  const winMs = win && typeof win.elapsedMs === "number" && Number.isFinite(win.elapsedMs) ? Math.max(0, Math.round(win.elapsedMs)) : null;
  const pids = winMs !== null && Array.isArray(win?.pids) ? win.pids : [];
  /** @param {any} p */
  const winner = (p) => (winMs !== null && pids.includes(p.id)
    ? `<div class="p-winner winning" style="animation-delay:-${winMs}ms">${avatarImg(p.avatar, "big")}${droppingName(p.nickname, winMs)}</div>`
    : `<div class="p-winner">${avatarImg(p.avatar, "big")}${tiles(p.nickname)}</div>`);
  const bursting = winMs !== null && winners.some((/** @type {any} */ p) => pids.includes(p.id));
  return winners.length
    ? `${trophyImg()}<div class="p-winners">${winners.map(winner).join("")}</div>${bursting ? winBurst(winMs ?? 0) : ""}`
    : `<p class="p-nowinner">No winner this time</p>`;
}

/** A student on a card: the emoji beside the name on its plate. @param {any} p */
const who = (p) => `<span class="r-who">${avatarImg(p.avatar)}<span class="r-plate">${esc(p.nickname)}</span></span>`;

/**
 * One award card, a quiet panel. Never a count (a tie of more than 8 gets no card: endgame.ts). With
 * a delay (the finale), it slides in then.
 * @param {any} a @param {number | null} [delayMs]
 */
function card(a, delayMs = null) {
  const players = Array.isArray(a.players) ? a.players.filter((/** @type {any} */ p) => p && typeof p.nickname === "string") : [];
  const label = `<span class="r-lbl">${AWARD_LABEL[a.kind]}</span>`;
  // --n (the word's letters) lets a long word's tiles shrink to the card's width.
  const word = typeof a.word === "string" ? `<div class="r-cword" style="--n:${Array.from(a.word).length}">${tiles(a.word)}</div>` : "";
  let body;
  if (word) body = `${word}<div class="r-names">${players.map(who).join("")}</div>`;
  else if (players.length === 1) body = `${avatarImg(players[0].avatar, "r-big")}<div class="r-names"><span class="r-plate">${esc(players[0].nickname)}</span></div>`;
  else body = `<div class="r-names${players.length > MANY ? " r-many" : ""}">${players.map(who).join("")}</div>`;
  const delay = delayMs === null ? "" : ` style="animation-delay:${Math.round(delayMs)}ms"`;
  return `<div class="r-card" data-kind="${esc(a.kind)}"${delay}>${label}${body}</div>`;
}

/** The finale's end picture: every moment long over (the cards' delays at or below −FINALE.END). */
const FINALE_ENDED = 2 * FINALE.END + 1000;

/**
 * Step 1 with places: the game's circle plays the finale (render-finale.js), then the award cards
 * come in below, one after another. No "Game over" and no trophy. ui.finale null (a reload, or the
 * finale is over) draws the end picture with the cards already in.
 * @param {any} view @param {ResultsUi} ui @param {any[]} awards
 */
function finaleStep(view, ui, awards) {
  const elapsedMs = ui.finale && typeof ui.finale.elapsedMs === "number" && Number.isFinite(ui.finale.elapsedMs)
    ? Math.max(0, ui.finale.elapsedMs) : null;
  const e = elapsedMs ?? FINALE_ENDED;
  // The ring's fade and the lift at CARDS_AT (style.css reads --c).
  const ring = `<div class="p-finale" style="--c:${Math.round(FINALE.CARDS_AT - e)}ms">${renderFinale(view, { elapsedMs, compact: false, aspect: ui.aspect })}</div>`;
  const cards = awards.length
    ? `<div class="r-awards">${awards.map((/** @type {any} */ a, /** @type {number} */ k) => card(a, FINALE.CARD_IN + k * FINALE.CARD_STEP - e)).join("")}</div>`
    : "";
  return `<main class="p-results step-awards has-finale">${renderLogo("small")}${ring}${cards}</main>`;
}

/** Step 1: "Game over", the winner in the middle, then the award cards; the finale when there are places. @param {any} view @param {ResultsUi} ui */
function awardsStep(view, ui) {
  const r = resultsOf(view);
  const awards = awardsOf(r);
  if (Array.isArray(r.places) && r.places.length > 0) return finaleStep(view, ui, awards);
  const cards = awards.length ? `<div class="r-awards">${awards.map((/** @type {any} */ a) => card(a)).join("")}</div>` : "";
  return `<main class="p-results step-awards">${renderLogo("small")}<h1>Game over</h1><div class="p-podium">${podium(view, ui.win ?? null)}</div>${cards}</main>`;
}

/**
 * The words the wall shows: all of them, or with a usable maxWords the award words plus as many
 * others as fit, in alphabetical order.
 * @param {string[]} words @param {Set<string>} keep the award words @param {unknown} maxWords
 */
export function wallShown(words, keep, maxWords) {
  if (typeof maxWords !== "number" || !Number.isInteger(maxWords) || maxWords < 0 || words.length <= maxWords) return words;
  let room = Math.max(0, maxWords - words.filter((w) => keep.has(w)).length);
  return words.filter((w) => {
    if (keep.has(w)) return true;
    if (room <= 0) return false;
    room--;
    return true;
  });
}

/** Step 2: "Words we played", every word once, alphabetical, no names; the award words glow. Each word carries its own text (data-word): a click shows it big (big-word.js). @param {any} view @param {ResultsUi} ui */
function wordsStep(view, ui) {
  const r = resultsOf(view);
  const words = wordsOf(r);
  /** @type {Map<string, string>} the award word and its label */
  const glow = new Map();
  for (const a of awardsOf(r)) if (typeof a.word === "string" && WALL_LABEL[a.kind] && !glow.has(a.word)) glow.set(a.word, WALL_LABEL[a.kind]);
  const shown = wallShown(words, new Set(glow.keys()), ui.maxWords);
  const tilesOf = shown.map((w) => {
    const label = glow.get(w);
    return label
      ? `<span class="r-word hl" data-award="${esc(label)}" data-word="${esc(w)}">${tiles(w)}<span class="r-wlbl">${esc(label)}</span></span>`
      : `<span class="r-word" data-word="${esc(w)}">${tiles(w)}</span>`;
  });
  const more = words.length > shown.length
    ? `<p class="r-more">+ ${words.length - shown.length} more: Copy words</p>`
    : "";
  return `<main class="p-results step-words">${renderLogo("small")}`
    + `<div class="r-wallhead"><h1>Words we played</h1><span class="r-count">${count(words.length, "word")}</span></div>`
    + `<div class="r-wall">${tilesOf.join("")}</div>${more}</main>`;
}

/**
 * The projector's results: the awards step, or the word wall once results.step is "words".
 * @param {any} view a projectorView in the results phase
 * @param {ResultsUi} ui
 * @returns {string}
 */
export function renderResults(view, ui) {
  return resultsOf(view).step === "words" ? wordsStep(view, ui ?? {}) : awardsStep(view, ui ?? {});
}

/** @param {string} label @param {string} value */
const row = (label, value) => `<div class="yg-row"><span class="yg-k">${label}</span><span class="yg-v">${value}</span></div>`;
/** A word on the card as one row of tiles (the prompt's letters raised, when it has one); --n (its letters) lets a long word shrink to fit. @param {string} w @param {any} [prompt] */
const cardWord = (w, prompt) => `<span class="yg-word" style="--n:${Array.from(w).length}">${prompt ? matchedTiles(w, prompt) : tiles(w)}</span>`;
/** The heading with the prompt the word answered: Your longest · for "TIO". The caption stays out of the upper-casing, so only the quoted letters are capitals. @param {string} label @param {any} prompt */
const headed = (label, prompt) => {
  const full = promptLabel(prompt);
  return full ? `${label}<span class="yg-for"> · ${full.replace(/^[^"]*/, (m) => m.toLowerCase())}</span>` : label;
};
/** @param {unknown} n */
const num = (n) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : 0);

/**
 * The laptop's private "Your game" card, from the view's own me.summary only. Empty without one.
 * @param {any} view a playerView in the results phase
 * @returns {string}
 */
export function renderSummaryCard(view) {
  const s = view?.me?.summary;
  if (!s || typeof s !== "object") return "";
  const turn = num(s.turnWords);
  const silent = num(s.silentWords);
  const ghost = num(s.ghostWords);
  const total = turn + silent + ghost;
  const me = view.me;
  const nick = typeof me.nickname === "string" ? me.nickname : "";
  // --n (the name's letters) lets a long name's plate shrink to the band instead of being cut.
  const head = `<h2 class="r-band">Your game<span class="r-me" style="--n:${Math.max(1, Array.from(nick).length)}">${avatarImg(me.avatar)}<span class="r-plate">${esc(nick)}</span></span></h2>`;
  if (total === 0) return `<section class="r-two your-game">${head}<p class="yg-none">No words this time. Next game!</p></section>`;
  const stat = (/** @type {number} */ n, /** @type {string} */ label) => `<div class="yg-stat"><b>${n}</b><span>${label}</span></div>`;
  const stats = `<div class="yg-stats">${stat(total, "words played")}${stat(turn, "on your turns")}${stat(silent, "silently")}${ghost > 0 ? stat(ghost, "as a ghost") : ""}</div>`;
  const awards = (Array.isArray(s.awards) ? s.awards : []).filter((/** @type {any} */ k) => typeof k === "string" && AWARD_LABEL[k]);
  // The same word as longest and rarest: one row, with the longest word's prompt.
  const same = typeof s.longest === "string" && s.longest === s.rarest;
  return `<section class="r-two your-game">${head}${stats}`
    + `${typeof s.longest === "string" ? row(headed(same ? "Your longest and rarest" : "Your longest", s.longestPrompt), cardWord(s.longest, s.longestPrompt)) : ""}`
    + `${typeof s.rarest === "string" && !same ? row(headed("Your rarest", s.rarestPrompt), cardWord(s.rarest, s.rarestPrompt)) : ""}`
    + `${awards.length ? row("Your awards", awards.map((/** @type {string} */ k) => `<span class="yg-award"><span class="star">★</span>${AWARD_LABEL[k]}</span>`).join("")) : ""}`
    + `</section>`;
}
