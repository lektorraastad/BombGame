// The join page's pieces: the room code's four slots and the example of the game beside the form.
// Pure: returns HTML strings, and every typed letter goes through esc(). player-page.js puts them on
// the page.
import { esc } from "./escape.js";
import { renderBomb } from "./bomb.js";
import { tiles, matchedTiles } from "./tiles.js";

/** How many letters a room code has. */
const CODE_LENGTH = 4;

/**
 * What the code box keeps of what was typed or pasted: letters A to Z only, upper case, four at most.
 * @param {string} raw
 * @returns {string}
 */
export function cleanCode(raw) {
  return String(raw).replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, CODE_LENGTH);
}

/**
 * The four slots drawn under the see-through code box: a letter tile for each typed letter, the slot
 * the next letter goes in marked (only while the box has the focus), and empty slots for the rest.
 * @param {string} value the box's text
 * @param {boolean} focused whether the box has the focus
 * @returns {string}
 */
export function codeSlots(value, focused) {
  const letters = Array.from(String(value)).slice(0, CODE_LENGTH);
  return Array.from({ length: CODE_LENGTH }, (_, i) => {
    if (i < letters.length) return `<span class="slot full">${esc(letters[i])}</span>`;
    if (focused && i === letters.length) return `<span class="slot next"></span>`;
    return `<span class="slot"></span>`;
  }).join("");
}

/**
 * The example on the join page: the game's own bomb, lit, with "CONTAINS" and the tiles "OR" on it,
 * then the word "word" with "or" raised, as a matched answer looks in a game. The same for everyone.
 * @returns {string}
 */
export function joinExample() {
  const bomb = renderBomb(
    { lit: true, arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null },
    `<div class="p-ask">CONTAINS</div><div class="p-prompt">${tiles("OR")}</div>`,
  );
  return `${bomb}<div class="join-word">${matchedTiles("word", { text: "or", type: "contains" })}</div>`;
}

/**
 * The address a student opens to join this room: the site and the room code, nothing else.
 * @param {string} origin e.g. "https://wordfire.netlify.app"
 * @param {string} code
 * @returns {string}
 */
export function joinLink(origin, code) {
  return `${origin}/?code=${encodeURIComponent(code)}`;
}
