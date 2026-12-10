// The game bar on the host's projector page, as an HTML string, plus the small pure rules for when
// it shows and the setup line in the lobby corner. Pure: no DOM access, escaped like the other
// renderers, and never any score, ghost point or token.
import { esc } from "./escape.js";

/** The bar hides this long after the mouse stops. */
export const HIDE_MS = 2000;
/** "Really end?" (and "Sudden death now?") disarms again after this long. */
export const END_CONFIRM_MS = 3000;

/** @typedef {{ mode: string, preset: string, band: string, startLives: number, timerStyle: string, fuseMin: number, fuseMax: number, turnTime: number, roundTime: number }} LobbySetup */

/** @type {Record<string, string>} */
const BAND_WORDS = { easy: "Mostly easy letters", normal: "Mixed letters", hard: "Hard letters", rising: "Letters that get harder" };

/**
 * Whether the bar is on screen: for a moment after the mouse moves, and always while the mouse is
 * over it, a button has focus or the game is paused. It steps aside while sudden death's announcement
 * shows (3 s), which with two rings sits on the bottom line under the bar.
 * @param {{ now: number, movedAt: number, hovered: boolean, focused: boolean, paused: boolean, announcing?: boolean }} s
 */
export function barShown(s) {
  if (s.announcing === true) return false;
  return s.hovered || s.focused || s.paused || s.now - s.movedAt < HIDE_MS;
}

/**
 * The one-line summary of the setup for the lobby corner.
 * @param {LobbySetup | undefined} setup
 * @returns {string}
 */
export function setupLine(setup) {
  if (!setup) return "";
  if (setup.preset === "custom") return "Custom settings";
  const band = BAND_WORDS[setup.band] ?? "Mixed letters";
  const lives = `${setup.startLives} ${setup.startLives === 1 ? "life" : "lives"}`;
  let time;
  if (setup.mode === "everyone") time = `${setup.roundTime} s rounds`;
  else if (setup.timerStyle === "visible") time = `${setup.turnTime} s turns`;
  else time = `${setup.fuseMin}–${setup.fuseMax} s`;
  return `${band} · ${lives} · ${time}`;
}

/** @param {string} cmd @param {string} label @param {string} [cls] */
const cmdButton = (cmd, label, cls = "") =>
  `<button type="button"${cls ? ` class="${cls}"` : ""} data-cmd="${esc(cmd)}">${esc(label)}</button>`;

/**
 * Where the focus goes when the bar is redrawn: the same place when only labels changed (Pause
 * becomes Resume, End game asks "Really end?"), else the same button if it is still there, else
 * nowhere (-1). So when Sudden death leaves the bar the focus never slides onto End game.
 * @param {string[]} before the buttons' keys before @param {number} at the focused index, or -1
 * @param {string[]} after the buttons' keys now @returns {number}
 */
export function barFocusAfter(before, at, after) {
  if (at < 0 || at >= before.length) return -1;
  if (before.length === after.length) return at;
  return after.indexOf(before[at]);
}

/**
 * The Sudden death button for the game bar and the control panel, from the host view's
 * suddenDeathButton: "Sudden death" (armed: "Sudden death now?"), a disabled "Sudden death on Resume"
 * while it waits, or "" when it isn't offered (Everyone at once, or it has started).
 * @param {any} view @param {boolean} armed
 */
export function suddenDeathButton(view, armed) {
  if (view?.suddenDeathButton === "waiting") return `<button type="button" class="sudden waiting" disabled>Sudden death on Resume</button>`;
  if (view?.suddenDeathButton !== "ready") return "";
  return armed ? cmdButton("suddenDeath", "Sudden death now?", "armed") : cmdButton("suddenDeath", "Sudden death", "sudden");
}

/**
 * The bar, or "" in the lobby.
 * @param {any} view the projector or control view
 * @param {{ endArmed: boolean, sdArmed?: boolean, soundText: string }} ui
 * @returns {string}
 */
export function renderHostBar(view, ui) {
  const results = view.phase === "results";
  const running = view.phase === "playing" || view.phase === "paused";
  if (!results && !running) return "";
  /** @type {string[]} */
  const buttons = [];
  if (results) {
    buttons.push(cmdButton("playAgain", "Play again"));
    if (view.results?.step !== "words") buttons.push(cmdButton("showWords", "Show words"));
  } else {
    buttons.push(view.paused ? cmdButton("resume", "▶ Resume") : cmdButton("pause", "❚❚ Pause"));
    buttons.push(cmdButton("skip", "Skip letters"));
    const sd = suddenDeathButton(view, ui.sdArmed === true);
    if (sd) buttons.push(sd);
    buttons.push(ui.endArmed ? cmdButton("end", "Really end?", "armed") : cmdButton("end", "End game"));
  }
  buttons.push(`<button type="button" data-more>⚙ More settings</button>`);
  buttons.push(`<button type="button" data-sound>${esc(ui.soundText)}</button>`);
  return `<div class="host-bar${results ? " top" : ""}" role="toolbar" aria-label="Game controls">${buttons.join("")}</div>`;
}
