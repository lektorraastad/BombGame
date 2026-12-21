import type { Prompt, SettingDecl, Settings } from "../types.ts";
import type { Player, PlayerId } from "../room.ts";

export type SubmitResult =
  | { ok: true; kind: "turn" | "silent" | "ghost" }
  | {
      ok: false;
      reason:
        | "not-playing" | "paused" | "empty" | "too-long" | "bad-characters"
        | "not-a-word" | "doesnt-match" | "used" | "blocked" | "not-your-turn";
    };

/** What the engine hands to modes and activities. */
export interface ModeContext {
  settings: Settings;
  random(): number;
  now(): number;
  /** Alive players with role "player" seated at this table, in seat order. */
  alive(): Player[];
  prompt(): Prompt | null;
  /** From the bank using band/types, avoiding the last 10 prompts. Calls activity.onPrompt. */
  newPrompt(): Prompt;
  /** Replaces any armed bomb; pausable. */
  armBomb(ms: number, visible: boolean): void;
  bombRemaining(): number;
  player(pid: PlayerId): Player | undefined;
  /** Brings a player back: sets alive and lives. Seat order is the mode's business. */
  revive(pid: PlayerId, lives: number): void;
  /** Handles the knockout and calls the activity. */
  loseLife(pid: PlayerId): void;
  /** Marks the word used, adds score +1, applies the bonus alphabet. */
  acceptWord(pid: PlayerId, word: string): void;
  /** Records example answers for views. */
  explodedPrompt(p: Prompt): void;
  endGame(winners: PlayerId[]): void;
  /** Marks the current prompt as not counted: the room reports no `prompt` event for it. */
  dontCount(): void;
  /** True while sudden death is on in this game (not while it waits for Resume). */
  suddenDeath(): boolean;
  /** How long the first Sudden death turn waits for its bell (0 without bells); the room holds the turn that long. */
  suddenBellMs(): number;
  /** Alive players with role "player" seated at every open table (alive() stays this table's only). */
  allAlive(): Player[];
  /**
   * Closes every open table (bombs, holds and offline waits stop; open letters are not counted), clears
   * every watch, and seats each group at a new table, in order. New ids follow the highest so far. Each
   * new table's lap is the highest lap any table reached; `comebacks` (default true) is whether ghosts
   * may come back there. Returns the new tables' contexts. Does nothing (returns []) unless the game is live.
   */
  seat(groups: PlayerId[][], opts?: { comebacks?: boolean }): ModeContext[];
  /** Closes this table: bomb, hold and offline wait stop; members stay seated and in views. */
  closeTable(): void;
  /** These players see and answer (silently, or as ghosts) at table `to`; they are never in its alive(). */
  watch(pids: PlayerId[], to: number): void;
  /** This table's next turn waits `ms`, like the game start's bell. */
  holdTurn(ms: number): void;
  /** Not in sudden death, this table allows comebacks, it is open, and pid is a member here, not watching elsewhere. */
  comebackOk(pid: PlayerId): boolean;
  /** The table (circle) this context belongs to; 0 in every one-table mode. */
  readonly table: number;
  /** The mode's private state for this table, reset each game. */
  state: Record<string, unknown>;
  /** The knockout activity's private state for this table, reset each game, separate from `state`. */
  activityState: Record<string, unknown>;
  /** The mode's private state shared by every table of the game, reset each game. */
  shared: Record<string, unknown>;
}

/** A game mode. The engine calls these hooks; the mode never touches timers directly. */
export interface GameMode {
  id: string;
  name: string;
  description: string;
  settings: SettingDecl[];
  /** Deal the first prompt, arm the bomb. */
  start(ctx: ModeContext): void;
  /** The word is already normalised, valid, unused, and from a player who isOn. */
  onWord(ctx: ModeContext, pid: PlayerId, word: string): void;
  /** The bomb timer fired. */
  onExplode(ctx: ModeContext): void;
  /** The player was kicked (already removed from the room). */
  onPlayerGone(ctx: ModeContext, pid: PlayerId): void;
  /** Host pressed "skip prompt": new prompt, same player(s), re-arm by the mode's rule. */
  onSkip(ctx: ModeContext): void;
  /** May this player's words count as real turns now? */
  isOn(ctx: ModeContext, pid: PlayerId): boolean;
  /** No-reuse rule. */
  usedScope: "room" | "player";
  /** True when the room reports this mode's turns, words and games for the anonymous counting. Left out by Everyone at once. */
  counts?: boolean;
  /**
   * Optional: the lap (1, 2, 3, ...) that Rising difficulty follows. Without it the room counts
   * laps itself: one lap is as many prompts as players were alive when the lap began.
   */
  lap?(ctx: ModeContext): number;
  /** Optional: who gets the bomb after the current holder, if the mode knows. Private: never put it in a shared view. */
  nextUp?(ctx: ModeContext): PlayerId | undefined;
  /**
   * Optional: the student on turn has been offline for AWAY_MS. They lose a life and the turn moves on.
   * Without it the room never skips anyone (Everyone at once).
   */
  onAway?(ctx: ModeContext, pid: PlayerId): void;
  /**
   * Optional: sudden death has just turned on (the hearts have dropped): deal and arm by the mode's
   * sudden-death rule. Without it the mode never offers sudden death (Everyone at once).
   */
  onSuddenDeath?(ctx: ModeContext): void;
  /** Mode-specific public data for views. */
  view(ctx: ModeContext): Record<string, unknown>;
  /** Optional: the fewest players a game needs (2 without it). */
  minPlayers?: number;
  /** Optional: whether the host may start the mode's final now (Groups during the circles). Sudden death waits while it is offered. */
  finalOffered?(ctx: ModeContext): boolean;
  /** Optional: the host starts the final now (called with the main table's context, playing or paused). */
  onStartFinal?(ctx: ModeContext): void;
  /** Optional: public data over every table (the projector's top line in Groups); called with the main table's context. */
  overview?(ctx: ModeContext): Record<string, unknown>;
}
