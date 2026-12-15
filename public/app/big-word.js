// A word from "Words we played", big (the wordfire.no batch, item 7): the teacher clicks a word on the
// projector's wall and it fills the screen as the game's tiles, for a short class talk ("What does it
// mean? Use it in a sentence"). A click or Esc closes it. Pure: the page measures and places it.
// It lives in the projector's browser only: nothing is sent to the server, so it can't affect a room.
import { esc } from "./escape.js";
import { tiles } from "./tiles.js";

/**
 * The big word: its tiles, and one quiet line on how to go back. Nothing else (no definition, no sound).
 * @param {string} word
 * @returns {string}
 */
export function renderBigWord(word) {
  return `<div class="big-word" data-big-word role="dialog" aria-modal="true" aria-label="${esc(word)}">`
    + `<div class="big-tiles">${tiles(word)}</div>`
    + `<p class="big-back">Click or press Esc to go back</p></div>`;
}

/**
 * Whether an open big word may stay: only while the wall shows it. Play again (from any window), the
 * room ending or another step closes it.
 * @param {any} view the projector's view @param {string | null} word
 * @returns {boolean}
 */
export function bigWordStays(view, word) {
  if (typeof word !== "string" || view?.phase !== "results" || view.results?.step !== "words") return false;
  const words = view.results.words;
  return Array.isArray(words) && words.includes(word);
}
