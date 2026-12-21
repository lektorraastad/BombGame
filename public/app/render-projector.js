// The projector screen as an HTML string. Pure: no DOM access, and every piece of text that came from
// a player (nicknames, words) goes through esc(), here or in tiles.js, render-circle.js and
// render-results.js. The projector view has no scores, ghost points or tokens to show.
import { esc } from "./escape.js";
import { renderCircle, circleMoments, suddenLine, finalLine, finalNames, FINAL_TITLE } from "./render-circle.js";
import { tiles, matchedText, shortestFirst } from "./tiles.js";
import { ONE_RING_MAX, seatedPlayers } from "./circle-geometry.js";
import { renderLogo } from "./logo.js";
import { renderResults } from "./render-results.js";
import { setupLine } from "./host-bar.js";
import { renderGroups } from "./render-groups.js";

/**
 * @typedef {{
 *   countdownMs: number | null,
 *   site?: string,
 *   bomb?: import("./bomb.js").BombState,          // from the motion tracker (host-page.js)
 *   popElapsed?: (pid: string) => number | null,   // ms since a player joined, while their pop runs
 *   ringAspect?: number,                           // the ring box's width / height, measured by the page
 *   word?: import("./render-circle.js").CircleOptions["word"],         // the moments from motion.js,
 *   refused?: import("./render-circle.js").CircleOptions["refused"],   // passed on to the circle
 *   hearts?: Map<string, number>,
 *   heartUps?: Map<string, number>,             // motion.heartUps(): bonus hearts popping in (part B)
 *   sparks?: import("./render-circle.js").CircleOptions["sparks"],  // motion.sparks(): silent and ghost answers
 *   examples?: string[] | null,                    // the example words to show now (motion.examplesShown), else null or left out
 *   examplesPrompt?: import("./tiles.js").PromptInfo | null,  // the prompt those examples answer
 *   examplesMs?: number | null,                   // motion.examplesElapsed(): how long the examples have shown (they fade)
 *   suddenAnnounce?: number | null,                // motion.suddenAnnounce(): sudden death's announcement, while it shows
 *   finalAnnounce?: number | null,                 // motion.finalAnnounce(): ms since Groups' final began (its announcement pops in)
 *   win?: WinMoment,                               // motion.win(): the winner's moment on the results
 *   finale?: { elapsedMs: number } | null,         // motion.finale(): the finale's clock on the results; null for its end picture
 *   maxWords?: number,                             // how many words fit on the results' word wall (host-page.js measures it)
 *   lobbyHover?: boolean,                          // the mouse is over the lobby's bomb (the Start button): its fuse lights
 *   lobbyHoverMs?: number,                         // how long ago lobbyHover began: the Start bomb grows from it
 *   linkCopied?: boolean,                          // Copy link says "Copied" for a moment (host-page.js)
 *   linkFallback?: string | null,                  // the join link, in a box to copy by hand, when the clipboard refused
 *   nameBox?: { pid: string, armed: boolean, error: string } | null,  // the lobby's name box: rename or remove one student (host-page.js)
 *   soundText?: string,                            // the lobby's sound button, e.g. "Sound: Normal"
 * }} ProjectorUi
 */
/** @typedef {ReturnType<ReturnType<import("./motion.js").createMotion>["win"]>} WinMoment */

/** @typedef {import("./bomb.js").BombState} BombState */

/** @type {Record<string, string>} */
const ASK = { contains: "CONTAINS", starts: "STARTS WITH", ends: "ENDS WITH" };
/** The bottom line's prompt, in sentence case: For "GI", could have said: … @type {Record<string, string>} */
const FOR = { contains: "For", starts: "Starts with", ends: "Ends with" };

/** The lobby's bomb: the fuse not lit yet, no arrow, nothing counting. @type {BombState} */
const UNLIT = { lit: false, arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null };

/** @param {any} view @param {string} id */
const playerOf = (view, id) => (Array.isArray(view.players) ? view.players : []).find((/** @type {any} */ p) => p.id === id);

/**
 * @param {any} view a projectorView from the server
 * @param {ProjectorUi} ui
 * @returns {string}
 */
export function renderProjector(view, ui) {
  const paused = view.paused ? `<div class="p-paused">Paused</div>` : "";
  return `${demoStrip(view)}${paused}${screen(view, ui)}`;
}

/**
 * The strip at the top of a demo room: what it is, and the two ways out. Nothing else: no secret,
 * no passcode, no scores. Empty for every other room.
 * @param {any} view
 */
export function demoStrip(view) {
  if (view.demo !== true) return "";
  return `<div class="p-demo"><p>Demo with computer players. Nothing is counted.</p><button type="button" data-demo-join>Join as a student</button><button type="button" data-demo-leave>Leave the demo</button></div>`;
}

/** @param {any} view @param {ProjectorUi} ui */
function screen(view, ui) {
  if (view.phase === "lobby") return lobby(view, ui);
  if (view.phase === "results") return results(view, ui);
  // Groups' circles: one circle per table, side by side (render-groups.js).
  if (Array.isArray(view.tables)) return renderGroups(view, ui);
  const mode = view.mode ?? {};
  if (Array.isArray(mode.seats)) return classic(view, ui);
  return everyone(view, ui);
}

/**
 * The circle in its own box. On the projector the stylesheet makes it an oval as tall as the space
 * and as wide as the screen allows; ui.ringAspect (its measured shape) turns the arrow to the seat.
 * In the lobby, `start` makes the bomb the Start button.
 * @param {any} view @param {ProjectorUi} ui @param {BombState} bomb @param {string} centre
 * @param {{ ready: boolean, hotMs?: number }} [start]
 * @param {boolean} [seatButtons] the host's lobby: every seat is a button (and the name box can open)
 */
function ring(view, ui, bomb, centre, start, seatButtons) {
  // Past words are plain text here: tiles are for what is happening now.
  const opts = { compact: false, bomb, centre, popElapsed: ui.popElapsed, aspect: ui.ringAspect, ...circleMoments(ui), start, pastWords: /** @type {const} */ ("text"), seatButtons, nameBox: ui.nameBox ?? null };
  return `<div class="p-ring">${renderCircle(view, opts)}</div>`;
}

/** The lobby's Mode and Setup choices, in the order they show. */
const MODES = [["classic", "Classic"], ["random", "Random"], ["groups", "Groups"], ["everyone", "Everyone at once"]];
const PRESETS = [["gentle", "Gentle"], ["normal", "Normal"], ["fast", "Fast"]];

/**
 * One group of segmented buttons: the chosen one pressed (none for a value not in the list).
 * @param {string} label @param {string} attr @param {string[][]} choices @param {unknown} chosen
 */
function segmented(label, attr, choices, chosen) {
  const buttons = choices
    .map(([value, text]) => `<button type="button" ${attr}="${value}" aria-pressed="${value === chosen}">${text}</button>`)
    .join("");
  return `<div class="p-group"><span class="p-group-label">${label}</span><div class="p-seg" role="group" aria-label="${label}">${buttons}</div></div>`;
}

/**
 * The lobby: the logo, the address and the code, the circle with the bomb as the Start button, Mode
 * and Setup bottom-left and the count, More settings and Sound bottom-right.
 * @param {any} view @param {ProjectorUi} ui
 */
function lobby(view, ui) {
  const site = ui.site ? esc(ui.site) : "this website";
  // A deploy preview's address is about twice the live one's: it may wrap, at the same size, rather than run off the screen.
  const long = String(ui.site ?? "").length > 24 ? " long" : "";
  const n = Array.isArray(view.players) ? view.players.length : 0;
  const locked = view.locked ? `<p class="p-locked">The game is locked: nobody new can join</p>` : "";
  // Nobody has lives until the game starts (the engine has everyone "not alive" in the lobby), so
  // the lobby circle shows everyone as in, with no hearts.
  const players = (Array.isArray(view.players) ? view.players : []).map((/** @type {any} */ p) => ({ ...p, alive: true, lives: 0 }));
  // A game needs two players (the engine's MIN_PLAYERS), Groups twelve (the setup says): until then Start is greyed and does nothing.
  const min = Number.isFinite(view.setup?.minPlayers) && view.setup.minPlayers > 2 ? view.setup.minPlayers : 2;
  const ready = n >= min;
  const need = n === 0 ? `NEEDS ${min} PLAYERS` : min === 2 ? (n === 1 ? "NEEDS 1 MORE" : `NEEDS ${min} PLAYERS`) : `NEEDS ${min - n} MORE`;
  const centre = ready
    ? `<div class="p-ask">CLICK TO</div><div class="p-prompt">${tiles("START", "start-tiles")}</div>`
    : `<div class="p-ask">${need}</div><div class="p-prompt">${tiles("START", "start-tiles waiting")}</div>`;
  // The fuse lights while the mouse is over an enabled Start; otherwise it is unlit, with no arrow.
  const bomb = { ...UNLIT, lit: ui.lobbyHover === true && ready };
  const setup = view.setup ?? {};
  const count = n ? `<strong>${n}</strong> joined` : "Waiting for players…";
  return `<main class="p-lobby">
${renderLogo("large")}
<p class="p-goto${long}">Go to <strong>${site}</strong> and enter the code</p>
<div class="p-code-row"><div class="p-code">${tiles(String(view.code ?? ""))}</div></div>
${ring({ ...view, players }, ui, bomb, centre, ui.lobbyHover === true ? { ready, hotMs: ui.lobbyHoverMs } : { ready }, true)}
<div class="p-corner left">${segmented("Mode", "data-mode", MODES, setup.mode)}<div class="p-setup">${segmented("Setup", "data-preset", PRESETS, setup.preset)}<p class="p-setup-line">${esc(setupLine(view.setup))}</p></div></div>
<div class="p-corner right">${locked}<div class="p-corner-row"><p class="p-count">${count}</p>${copyLink(ui)}<button type="button" data-more>⚙ More settings</button><button type="button" data-sound>${esc(ui.soundText ?? "Sound: Normal")}</button></div></div>
</main>`;
}

/**
 * "Copy link" in the bottom-right row, between the count and More settings, and the link in a box
 * above the row when the clipboard refused. The link is only the
 * room code, which is on the screen already.
 * @param {ProjectorUi} ui
 */
function copyLink(ui) {
  const box = typeof ui.linkFallback === "string"
    ? `<input class="p-link-box" data-link-fallback readonly aria-label="The join link, to copy by hand" value="${esc(ui.linkFallback)}">`
    : "";
  return `<div class="p-link"><button type="button" data-copy-link>${ui.linkCopied ? "Copied" : "Copy link"}</button>${box}</div>`;
}

/**
 * The bomb from the motion tracker, or (without one, as in tests) a plain bomb: lit while playing.
 * @param {any} view @param {ProjectorUi} ui
 * @returns {BombState}
 */
function bombOf(view, ui) {
  return ui.bomb ?? { lit: view.phase === "playing" && !view.paused, arrow: null, countdownMs: ui.countdownMs, fuse: null, explosion: null, tension: null };
}

/**
 * What sits on the bomb: the prompt type (not in a contains-only room), then the prompt on tiles.
 * Shared with the student screens.
 * @param {any} view a projector or player view
 * @returns {string}
 */
export function onBomb(view) {
  const p = view.prompt;
  if (!p || typeof p.text !== "string") return "";
  // Three letters or more are marked "long": the screens draw them a little smaller (style.css), so the arrow shows.
  const long = p.text.length >= 3 ? " long" : "";
  // A room that deals "contains" alone leaves the label out (the word box says the rule, polish batch 1).
  const ask = view.containsOnly === true && p.type === "contains" ? "" : `<div class="p-ask">${ASK[p.type] ?? ""}</div>`;
  return `${ask}<div class="p-prompt${long}">${tiles(p.text.toUpperCase())}</div>`;
}

/**
 * The example words' bottom line, only with more than 20 on the circle (with fewer they show under
 * the bomb, render-circle.js), bigger than it was. Kept (empty) when there are none, so the circle
 * doesn't jump. @param {any} view @param {ProjectorUi} ui
 */
function examples(view, ui) {
  if (seatedPlayers(view).length <= ONE_RING_MAX) return "";
  // Groups' final: its announcement takes the line while the changeover holds the first turn.
  const finalists = finalNames(view);
  if (finalists !== null) return finalLine("div", "p-examples big final-line", finalists);
  // Sudden death's announcement takes the line for its 3 s (with one ring it shows under the bomb).
  if (typeof ui.suddenAnnounce === "number") return suddenLine("div", "p-examples big sd-line");
  // The view's own words, not the page's: typing under a seat doesn't take this place, so they stay
  // until the next explosion (the page's list is nulled once typing appears).
  const words = view.examples;
  if (!Array.isArray(words) || words.length === 0) return `<div class="p-examples big"></div>`;
  // With the prompt they answer: named, shortest first, its letters bold. Without (an older server), as before.
  const p = view.examplesPrompt;
  const lead = p && typeof p.text === "string" && p.text !== "" && Object.hasOwn(FOR, p.type) ? FOR[p.type] : undefined;
  if (!lead) return `<div class="p-examples big">Could have said: ${words.map(esc).join(", ")}</div>`;
  const list = shortestFirst(words).map((w) => matchedText(w, p)).join(", ");
  return `<div class="p-examples big">${lead} "${esc(p.text.toUpperCase())}", could have said: ${list}</div>`;
}

/** @param {any} view @param {ProjectorUi} ui */
function classic(view, ui) {
  // Groups' final has its tag in the same place, until Sudden death's replaces it.
  const sudden = view.suddenDeath === true
    ? `<div class="sd-tag">SUDDEN DEATH</div>`
    : view.mode?.phase === "final" ? `<div class="sd-tag final-tag">${FINAL_TITLE}</div>` : "";
  return `<main class="p-classic">
${renderLogo("small")}${sudden}
${ring(view, ui, bombOf(view, ui), onBomb(view))}
${examples(view, ui)}
</main>`;
}

/** @param {any} view @param {ProjectorUi} ui */
function everyone(view, ui) {
  const mode = view.mode ?? {};
  const round = typeof mode.round === "number" ? `<div class="p-round">Round ${esc(mode.round)}</div>` : "";
  // Nobody is on, so there is never an arrow.
  return `<main class="p-everyone">
${renderLogo("small")}${round}${ring(view, ui, { ...bombOf(view, ui), arrow: null }, onBomb(view))}
${examples(view, ui)}
</main>`;
}

/** The results: the winner and the award cards, then the word wall (render-results.js). @param {any} view @param {ProjectorUi} ui */
function results(view, ui) {
  return renderResults(view, { win: ui.win ?? null, maxWords: ui.maxWords, finale: ui.finale ?? null, aspect: ui.ringAspect });
}
