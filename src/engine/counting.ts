import type { Prompt } from "./types.ts";

/** How a prompt ended: answered, bomb went off, or the host skipped it. */
export type PromptOutcome = "accepted" | "exploded" | "skipped";

/**
 * What the room reports for the anonymous counting. Never who did it, which room, or when:
 * only what happened. The room only reports for modes that count (Classic, Random and Groups), except a
 * game's start, which every mode reports, so Everyone at once counts as one game in the games per week.
 */
export type CountEvent =
  | { kind: "game-start"; mode: string; setup: string; players: number }
  | { kind: "prompt"; prompt: Prompt; outcome: PromptOutcome; upMs: number; refusedTries: number;
      silent: { able: number; did: number }; ghost: { able: number; did: number } }
  | { kind: "word"; word: string; turn: boolean; known: boolean }
  | { kind: "refused"; word: string; fits: boolean }
  | { kind: "game-end"; winner: boolean; lengthMs: number };
