// Which card /host shows, and the lines the Create card writes under Mode and Setup.
// Pure: no DOM access. host-page.js shows the card this names.
import { setupLine } from "./host-bar.js";

/**
 * The five cards: "welcome" (a first visit with the host link, or "How a lesson works"), "create"
 * (the Create screen, with the passcode box when this computer isn't remembered), "link-needed"
 * (a computer that isn't remembered and has no link), "rejoin" (Reconnect to a running room) and
 * "back" (this computer's last room is still running: Back to room).
 * @param {{ hasKey: boolean, justLinked: boolean, passcodeOpen: boolean, rejoinOpen: boolean, stepsOpen: boolean, back: boolean }} s
 * @returns {"welcome" | "create" | "link-needed" | "rejoin" | "back"}
 */
export function chooseCard(s) {
  if (s.rejoinOpen) return "rejoin";
  if (s.back) return "back";
  if (s.justLinked || s.stepsOpen) return "welcome";
  if (s.hasKey || s.passcodeOpen) return "create";
  return "link-needed";
}

/** The one line under Mode. @type {Record<"classic" | "random" | "groups" | "everyone", string>} */
export const MODE_LINES = {
  classic: "The bomb goes round the circle, one student at a time.",
  random: "Like Classic, but nobody knows who is next.",
  groups: "2 to 4 circles, then a final.",
  everyone: "Everyone answers the same letters each round.",
};

/** @param {string} mode */
export function modeLine(mode) {
  return mode === "random" || mode === "groups" || mode === "everyone" ? MODE_LINES[mode] : MODE_LINES.classic;
}

/**
 * The setup numbers the Create card shows, a copy of the engine's PRESETS (src/engine/presets.ts);
 * a unit test keeps the two equal.
 */
export const CARD_PRESETS = {
  gentle: { band: "easy", startLives: 3, fuseMin: 15, fuseMax: 40, turnTime: 18, roundTime: 25 },
  normal: { band: "normal", startLives: 2, fuseMin: 10, fuseMax: 30, turnTime: 12, roundTime: 15 },
  fast: { band: "normal", startLives: 2, fuseMin: 6, fuseMax: 20, turnTime: 8, roundTime: 10 },
};

/**
 * The line under Setup: the lobby corner's line for this mode and setup (the timer is hidden).
 * @param {string} mode @param {string} preset
 */
export function createSetupLine(mode, preset) {
  const p = /** @type {Record<string, typeof CARD_PRESETS.normal>} */ (CARD_PRESETS)[preset] ?? CARD_PRESETS.normal;
  return setupLine({ ...p, mode, preset, timerStyle: "hidden" });
}

/**
 * What the page says about a host link's result: only a refused secret ("wrong") says anything.
 * "off" (the server has no host link) changes nothing on the page.
 * @param {string} result
 */
export function linkMessage(result) {
  return result === "wrong" ? "This host link has stopped working. Ask for the new one." : "";
}
