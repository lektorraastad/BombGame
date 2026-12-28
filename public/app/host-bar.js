// The game bar on the host's projector page, as an HTML string, plus the small pure rules for when
// it shows and the setup line in the lobby corner. Pure: no DOM access, escaped like the other
// renderers, and never any score, ghost point or token.
import { esc } from "./escape.js";

/** The bar hides this long after the mouse stops. */
export const HIDE_MS = 2000;
/** "Really end?" (and "Sudden death now?") disarms again after this long. */
export const END_CONFIRM_MS = 3000;

/** @typedef {{ mode: string, preset: string, band: string, startLives: number, timerStyle: string, fuseMin: number, fuseMax: number, turnTime: number, roundTime: number, minPlayers?: number, groups?: { circles: number, finalAt: number, lowered: boolean, wanted: number } | null }} LobbySetup */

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

/** How long the one-time hint "Move the mouse for controls" shows, at most. */
export const HINT_MS = 6000;

/**
 * Whether the one-time hint starts now: in a running game (not paused, no Sudden death announcement,
 * the ⚙ overlay shut) on a computer that hasn't seen it, once the bar is hidden. It then sits where the
 * bar was. The page marks it seen as it starts, so it shows on a computer's first game only.
 * @param {{ seen: boolean, phase: string, paused: boolean, announcing: boolean, barShown: boolean, overlayOpen: boolean }} s
 */
export function hintStarts(s) {
  return !s.seen && s.phase === "playing" && !s.paused && !s.announcing && !s.overlayOpen && !s.barShown;
}

/**
 * Whether the hint is on screen: from when it began (`at`), for HINT_MS, until the mouse moves.
 * @param {{ at: number | null, now: number, movedAt: number }} s
 */
export function hintVisible(s) {
  return s.at !== null && s.now - s.at < HINT_MS && s.movedAt <= s.at;
}

/**
 * The one-line summary of the setup for the lobby corner.
 * @param {LobbySetup | undefined} setup
 * @returns {string}
 */
export function setupLine(setup) {
  if (!setup) return "";
  if (setup.preset === "custom") return "Custom settings";
  if (setup.mode === "groups" && setup.groups === null) return `Needs ${setup.minPlayers ?? 12} players · try Classic`;
  if (setup.mode === "groups" && setup.groups) {
    const { circles, finalAt, lowered, wanted } = setup.groups;
    return `${circles} groups${lowered ? ` (too few for ${wanted})` : ""} · final at ${finalAt}`;
  }
  const band = BAND_WORDS[setup.band] ?? "Mixed letters";
  const lives = `${setup.startLives} ${setup.startLives === 1 ? "life" : "lives"}`;
  let time;
  if (setup.mode === "everyone") time = `${setup.roundTime} s rounds`;
  else if (setup.timerStyle === "visible") time = `${setup.turnTime} s turns`;
  else time = `${setup.fuseMin}–${setup.fuseMax} s`;
  return `${band} · ${lives} · ${time}`;
}

/**
 * A command's button. `hold` is the longest text it will ever show: the button keeps that width from the
 * start (style.css, data-hold), so neither it nor the buttons beside it move when it asks "Really end?".
 * @param {string} cmd @param {string} label @param {string} [cls] @param {string} [hold]
 */
export const cmdButton = (cmd, label, cls = "", hold = "") =>
  `<button type="button"${hold ? ` data-hold="${esc(hold)}"` : ""}${cls ? ` class="${cls}"` : ""} data-cmd="${esc(cmd)}">${esc(label)}</button>`;

/** Pause, or Resume in its place. @param {boolean} paused */
export const pauseButton = (paused) => (paused ? cmdButton("resume", "▶ Resume", "", "▶ Resume") : cmdButton("pause", "❚❚ Pause", "", "▶ Resume"));

/** End game, which asks "Really end?" first. @param {boolean} armed */
export const endButton = (armed) => cmdButton("end", armed ? "Really end?" : "End game", armed ? "armed" : "", "Really end?");

/**
 * Where the focus goes when the bar is redrawn: the same place when only labels changed (Pause
 * becomes Resume, End game asks "Really end?"), else the same button if it is still there, else
 * nowhere (-1). So when Sudden death leaves the bar the focus never slides onto End game.
 * @param {string[]} before the buttons' keys before @param {number} at the focused index, or -1
 * @param {string[]} after the buttons' keys now
 * @param {boolean} [ended] the host just ended the game with End game: the focus goes on to Play again.
 *   Never when a game ends by itself, or a press meant for the game would start the next one
 * @returns {number}
 */
export function barFocusAfter(before, at, after, ended = false) {
  if (at < 0 || at >= before.length) return -1;
  if (ended && before[at] === "end" && after.includes("playAgain")) return after.indexOf("playAgain");
  if (before.length === after.length && before.every((k, i) => i === at || k === after[i])) return at;
  return after.indexOf(before[at]);
}

/**
 * Enter or the space bar held down on a button: only its first press counts. Held on End game it would
 * otherwise ask, end the game and then press Play again, past the results.
 * @param {HTMLElement} box
 */
export function ignoreHeldKeys(box) {
  box.addEventListener("keydown", (ev) => {
    if (ev.repeat && (ev.key === "Enter" || ev.key === " ") && /** @type {HTMLElement} */ (ev.target).closest("button")) ev.preventDefault();
  });
}

/**
 * Roughly how long Sudden death takes with this many students still in ("" outside 2 to 32).
 * Only 15 and 25 were measured; the other rows are rough.
 * @param {number} n
 */
export function suddenHint(n) {
  if (n >= 2 && n <= 6) return "About 1 min";
  if (n >= 7 && n <= 12) return "About 2 min";
  if (n >= 13 && n <= 16) return "About 3 min";
  if (n >= 17 && n <= 21) return "4–6 min";
  if (n >= 22 && n <= 27) return "6–8 min";
  if (n >= 28 && n <= 32) return "8–10 min";
  return "";
}

/** Students still in: alive and not watching. @param {any} view */
export function stillIn(view) {
  return (view?.players ?? []).filter((/** @type {any} */ p) => p.alive === true && !p.spectator).length;
}

/**
 * The Sudden death button for the game bar and the control panel, from the host view's
 * suddenDeathButton: "Sudden death" (armed: "Sudden death now?" and a time hint), a disabled "Sudden death on Resume"
 * while it waits, or "" when it isn't offered (Everyone at once, or it has started).
 * @param {any} view @param {boolean} armed
 */
export function suddenDeathButton(view, armed) {
  if (view?.suddenDeathButton === "waiting") return `<button type="button" class="sudden waiting" disabled>Sudden death on Resume</button>`;
  if (view?.suddenDeathButton === "final") {
    const ask = "Start the final now?";
    return armed ? cmdButton("startFinal", ask, "armed", ask) : cmdButton("startFinal", "Start the final now", "sudden", ask);
  }
  if (view?.suddenDeathButton !== "ready") return "";
  const hint = suddenHint(stillIn(view));
  const ask = "Sudden death now?";
  if (!armed) return cmdButton("suddenDeath", "Sudden death", "sudden", ask);
  if (!hint) return cmdButton("suddenDeath", ask, "armed", ask);
  // The time hint sits small under the question, so the button needs no more room for it.
  return `<button type="button" data-hold="${ask}" class="armed hinted" data-cmd="suddenDeath"><span>${ask}</span> <small>${hint}</small></button>`;
}

/**
 * Whether an armed confirm still stands: only while the button is the same kind it was armed as
 * ("ready" = Sudden death, "final" = Start the final now). If the final starts by itself while armed,
 * the button turns into Sudden death and shows unarmed, so one click can't start Sudden death.
 * @param {string | null} armedKind @param {unknown} current the view's suddenDeathButton
 */
export const stillArmed = (armedKind, current) => armedKind !== null && armedKind === current && (current === "ready" || current === "final");

/** The wall's words on the results: only strings. The same list the control panel copies. @param {any} view @returns {string[]} */
export const barWords = (view) =>
  (Array.isArray(view?.results?.words) ? view.results.words : []).filter((/** @type {unknown} */ w) => typeof w === "string");

/**
 * The bar, or "" in the lobby. On the results, a box with the words follows the toolbar once the
 * clipboard has refused (`copyFallback`), outside it, so it stays when the bar hides.
 * @param {any} view the projector or control view
 * @param {{ endArmed: boolean, sdArmed?: boolean, soundText: string, copied?: boolean, copyFallback?: boolean }} ui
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
    if (barWords(view).length) buttons.push(`<button type="button" class="copy-words" data-copy-words>${ui.copied === true ? "Copied" : "Copy words"}</button>`);
  } else {
    buttons.push(pauseButton(Boolean(view.paused)));
    buttons.push(cmdButton("skip", "Skip letters"));
    const sd = suddenDeathButton(view, ui.sdArmed === true);
    if (sd) buttons.push(sd);
    buttons.push(endButton(ui.endArmed));
  }
  buttons.push(`<button type="button" data-more>⚙ More settings</button>`);
  buttons.push(`<button type="button" data-sound>${esc(ui.soundText)}</button>`);
  const box = results && ui.copyFallback === true && barWords(view).length
    ? `<textarea class="bar-copybox" data-bar-copy-fallback readonly rows="6" aria-label="The words, to copy by hand">${esc(barWords(view).join("\n"))}</textarea>`
    : "";
  return `<div class="host-bar${results ? " top" : ""}" role="toolbar" aria-label="Game controls">${buttons.join("")}</div>${box}`;
}
