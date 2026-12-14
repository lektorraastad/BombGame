// When the laptop's knock-out moments play (batch 11): the "You're out!" screen after the last heart,
// and the comeback. Pure: it is fed every player view and a clock, and only answers questions;
// player-page.js draws. As in motion.js, the first view after a load or refresh never starts anything,
// so a student who reconnects while out goes straight to the ghost screen (or the out screen).
import { HEART_BOX_MS, HEART_DELAY_MS } from "./motion.js";

/** The last heart breaks in the text box first (as any heart does), then "You're out!" shows. */
export const OUT_LEAD_MS = HEART_BOX_MS;
/** Enter is ignored this long once "You're out!" shows, so a student mid-word doesn't skip it. */
export const OUT_ENTER_GRACE_MS = 1000;
/** The comeback: the meter fills, the heart flies into the box, the ghost look fades and "You're back!" shows. */
export const COMEBACK_MS = 3100;

/** @param {any} v */
const inGame = (v) => v?.phase === "playing" || v?.phase === "paused";

/**
 * @param {() => number} now
 */
export function createKnockoutMoments(now) {
  /** Whether the last view's student was alive in a game; null before a usable view. @type {boolean | null} */
  let wasAlive = null;
  /** When the student was knocked out, while the out screen is up (not yet acknowledged). */
  let outAt = /** @type {number | null} */ (null);
  /** When a ghost came back to life, for COMEBACK_MS. */
  let comebackAt = /** @type {number | null} */ (null);
  /** How many prompts in a row the ghost needed to come back (the comeback's full meter). */
  let need = 3;
  /** The last view's phase. */
  let phase = "";

  return {
    /** Feeds every player view. @param {any} v */
    view(v) {
      const alive = v?.me?.alive;
      if (typeof alive !== "boolean" || typeof v?.phase !== "string") return;
      phase = v.phase;
      const n = v.me.activity?.comebackStreak;
      if (typeof n === "number" && Number.isFinite(n) && n >= 1) need = Math.min(Math.floor(n), 10);
      if (!inGame(v)) {
        // The lobby or the results: a new game starts afresh, and the out screen never covers them.
        outAt = null;
        comebackAt = null;
        wasAlive = v.phase === "lobby" ? null : alive;
        return;
      }
      // Knocked out by a bang, the last heart breaks HEART_DELAY_MS after it (with its sound): the lead-in waits too.
      const bang = Array.isArray(v.moments) && v.moments.some((/** @type {any} */ m) => m?.kind === "explosion");
      if (wasAlive === true && !alive) outAt = now() + (bang ? HEART_DELAY_MS : 0);
      if (wasAlive === false && alive) {
        comebackAt = now();
        outAt = null;
      }
      wasAlive = alive;
    },
    /** "You're out!" (with its lead-in) is up: from the knock-out until acknowledged, in a game only. */
    outShown() {
      return outAt !== null && (phase === "playing" || phase === "paused");
    },
    /** The lead-in: the last heart still breaking in the box, before the screen dims. */
    outLead() {
      return this.outShown() && now() - /** @type {number} */ (outAt) < OUT_LEAD_MS;
    },
    /** Enter may go on (the screen has shown for a second). */
    enterAllowed() {
      return this.outShown() && now() - /** @type {number} */ (outAt) >= OUT_LEAD_MS + OUT_ENTER_GRACE_MS;
    },
    /** ms since the comeback began, while it plays; null otherwise. */
    comebackElapsed() {
      if (comebackAt === null || !(phase === "playing" || phase === "paused")) return null;
      const e = now() - comebackAt;
      return e >= 0 && e < COMEBACK_MS ? e : null;
    },
    /** How many prompts the ghost needed: the comeback's meter shows that many circles, full. */
    comebackNeed() {
      return need;
    },
    /** Something here is moving: the page redraws about every 100 ms while it is. */
    busy() {
      return this.outLead() || this.comebackElapsed() !== null;
    },
    /** The student clicked through: the ghost screen (or the out screen with Just watch). */
    acknowledge() {
      outAt = null;
    },
  };
}
