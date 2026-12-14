// The two waits of the sound upgrade (docs/sounds/sound-design.md, Roy, 14 December 2026): the first
// turn of a game starts as the game start sound's bell rings, and the first Sudden death turn as the
// Sudden death sound's bell rings. They are part of the game, not of the projector's sound: every
// screen waits the same time, also with the sound Off.

export type TurnBells = { startMs: number; suddenMs: number };

/** Where the bell rings in `game-start.mp3` and `sudden-death.mp3`. */
export const TURN_BELLS: TurnBells = { startMs: 1320, suddenMs: 1830 };

/** No waits: the engine's default, so a turn starts at once (the engine's own tests). */
export const NO_BELLS: TurnBells = { startMs: 0, suddenMs: 0 };
