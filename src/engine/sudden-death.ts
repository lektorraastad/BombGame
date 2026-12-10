// Sudden death (part C): the host closes out a Classic or Random game fast. Everyone still in drops
// to one heart, the fuses get short and hidden, and the letters are very easy. The timing numbers
// live here, in one place, so they can be adjusted after measuring.

/** Off, waiting for Resume (pressed while paused), or on until the game ends. */
export type SuddenDeath = "off" | "waiting" | "on";

/** A fresh fuse in sudden death: hidden, random between these. */
export const SUDDEN_FUSE_MIN_MS = 4000;
export const SUDDEN_FUSE_MAX_MS = 8000;
/** A correct word tops the fuse up to at least this. No upper limit. */
export const SUDDEN_TOPUP_MS = 4000;
/** Extra fuse time while the announcement shows. */
export const SUDDEN_START_FREEZE_MS = 3000;
/** Extra fuse time after an explosion, for its animation (1.2 s). */
export const SUDDEN_EXPLOSION_FREEZE_MS = 1500;
