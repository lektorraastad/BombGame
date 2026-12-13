// The join page's pieces: the room code's four slots and the drawing beside the form.
// Pure: returns HTML strings, and every typed letter goes through esc(). player-page.js and
// host-page.js put them on the page.
import { esc } from "./escape.js";
import { renderBomb } from "./bomb.js";
import { tiles, matchedTiles } from "./tiles.js";
import { logoMarks } from "./logo.js";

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
 * Where the cursor starts on the join page: in the room code, or in the name box when a join link
 * (or a reload) has already filled in the whole code (first-screen.md 1).
 * @param {string} code the code box's text when the page opens
 * @returns {"code" | "nick"}
 */
export function firstFocus(code) {
  return cleanCode(code).length === CODE_LENGTH ? "nick" : "code";
}

/**
 * Whether the cursor moves on to the name box: only when the code has just become four letters, so a
 * student going back to fix a letter is not thrown out of the box (first-screen.md 3).
 * @param {string} before the code before this edit
 * @param {string} after the code after it
 * @returns {boolean}
 */
export function movesToName(before, after) {
  return before.length < CODE_LENGTH && after.length === CODE_LENGTH;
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

// ---- The first screens' drawing (layout B3-3, polish batch 1: docs/polish/first-screen.md, 4 and 5) ----
// The bomb sits left of the name; one rope leaves its cap, runs under the name and ends in one flame.
// Everything is placed in the logo's units (logo.js: font size 100, baseline 0, the name at x = 0), and
// the bomb (HTML, with its tiles) and the SVG (rope, name, flame) fill the same box, so the rope always
// meets the cap whatever the size. The CSS sizes the box from one length, --draw (the bomb's size).

/** The bomb's size in the logo's units (256 px beside a name 297 px wide, at 1366 x 768). */
const BOMB_UNITS = 414.6;
/** The bomb's box, placed so its cap (bomb.js FUSE_START, (94.65, 25.35) of its 120 box) is the rope's start. */
const BOMB_LEFT = -396.6;
const BOMB_TOP = -91.9;
/** The rope's lead from the cap to the point under the "w" where the logo's own rope starts (logo.md). */
const ROPE_FROM_CAP = "M-69.6 -4.3 C-56 -18 -20 14.3 10 14.5";
/** The drawing's right edge: the logo's (its viewBox ends at 498, past the flame). */
const RIGHT = 498;
/** The "w"'s left edge, where the sentence lines up. */
const W_LEFT = 2;
/** How far down the bomb the sentence starts, as a share of the bomb's height (the mockup's). */
const SENTENCE_TOP = 0.33;

/** A ratio for the CSS, to 4 places. @param {number} v */
const ratio = (v) => String(Math.round(v * 10000) / 10000);

/**
 * The first screens' drawing: the bomb with "OR" on it (no "CONTAINS": the sentence teaches the
 * rule), the name with one rope from the bomb's cap and one flame, then the sentence with the word
 * "word" in tiles, "o" and "r" raised. The teachers' page passes its own smaller line to go under it.
 * @param {string} [note] the teachers' line (id "join-line", host-page.js changes it per card)
 * @returns {string}
 */
export function firstScreen(note) {
  const bomb = renderBomb(
    { lit: false, bare: true, arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null },
    `<div class="p-prompt">${tiles("OR")}</div>`,
  );
  const width = RIGHT - BOMB_LEFT;
  const style = `--first-w:${ratio(width / BOMB_UNITS)};--first-x:${ratio((W_LEFT - BOMB_LEFT) / BOMB_UNITS)};--first-y:${SENTENCE_TOP}`;
  const word = `<span class="first-word" role="img" aria-label="word">${matchedTiles("word", { text: "or", type: "contains" })}</span>`;
  const extra = note === undefined ? "" : `<p id="join-line" class="first-note">${esc(note)}</p>`;
  return `<div class="first" style="${style}">
<div class="first-bomb" aria-hidden="true">${bomb}</div>
<h1 class="first-name"><svg class="first-svg" viewBox="${BOMB_LEFT} ${BOMB_TOP} ${ratio(width)} ${BOMB_UNITS}" role="img" aria-label="Wordfire">${logoMarks(ROPE_FROM_CAP)}</svg></h1>
<p class="first-line">Type a ${word} with the bomb's letters in it, before it explodes.</p>${extra}
</div>`;
}

/**
 * The example on the control page's sign-in card: the game's own bomb, lit, with "CONTAINS" and the tiles "OR" on it,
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
