import type { Prompt } from "./types.ts";
import type { LastWord, PlayerId } from "./room.ts";
import type { ModeContext } from "./modes/mode.ts";

/** An armed bomb: the timer, when it goes off and whether its countdown may be shown. */
export type Bomb = { handle: unknown; endsAt: number; visible: boolean };

/**
 * A turn waiting for its bell (game start, Sudden death): it starts at `endsAt` (or, while paused,
 * `remaining` after Resume) with the fuse the mode armed meanwhile. No letters, no box, no fuse till then.
 */
export type Hold = { handle: unknown; endsAt: number; remaining: number; fuse: { ms: number; visible: boolean } | null };

/** The wait before an offline student on turn is skipped. */
export type Away = { pid: PlayerId; handle: unknown; endsAt: number };

/**
 * One bomb and the circle playing it. Classic, Random and Everyone at once have one table (id 0)
 * holding everyone; Groups has one per circle and later one for the final.
 */
export type Table = {
  id: number;
  /** The students seated here, in the order they were seated. */
  members: PlayerId[];
  /** Knocked-out students from another table who watch this one. */
  watchers: PlayerId[];
  /** Whether a ghost here may come back into this table. */
  comebacks: boolean;
  /** A closed table deals, arms and counts nothing more. */
  closed: boolean;
  /** The table's own mode context: its `state` and `activityState` are this table's. */
  ctx: ModeContext;
  prompt: Prompt | null;
  recent: string[];
  usedRoom: Set<string>;
  typing: Map<PlayerId, string>;
  /** Accepted words not yet shown; they move to the game's lastWords when the next prompt is dealt or the game ends. */
  pendingWords: Map<PlayerId, LastWord>;
  bomb: Bomb | null;
  pausedRemaining: number | null;
  /** The turn waiting for its bell; null when none is. */
  hold: Hold | null;
  /** Prompts dealt at this table, skips included. */
  dealt: number;
  /** The lap Rising difficulty follows (private: no view shows it). */
  lap: number;
  /** `dealt` when this lap began, and how many prompts it lasts. */
  lapStart: number;
  lapSize: number;
  /** When the current prompt was dealt, and the game's `pausedMs` at that moment. */
  promptAt: number;
  promptPausedMs: number;
  /** The prompt is dealt and not yet closed. */
  promptOpen: boolean;
  /** The prompt will be reported (the mode counts and did not call dontCount). */
  promptCounted: boolean;
  /** Refused words from the student on turn during this prompt. */
  promptRefused: number;
  /** Students who answered this prompt silently, and ghosts who answered it. */
  promptSilent: Set<PlayerId>;
  promptGhost: Set<PlayerId>;
  /** Example answers for the last exploded prompt here (empty if switched off), and that prompt. */
  examples: string[];
  examplesPrompt: { text: string; type: string } | null;
  /** The running offline wait, if any. */
  away: Away | null;
  /** While paused: the student whose wait was running and how much of it was left. */
  awayPaused: { pid: PlayerId; remaining: number } | null;
};

/** A new open table; the room fills in `ctx` straight after. */
export function newTable(id: number, members: PlayerId[], now: number): Table {
  return {
    id,
    members: [...members],
    watchers: [],
    comebacks: true,
    closed: false,
    ctx: undefined as unknown as ModeContext,
    prompt: null,
    recent: [],
    usedRoom: new Set(),
    typing: new Map(),
    pendingWords: new Map(),
    bomb: null,
    pausedRemaining: null,
    hold: null,
    dealt: 0,
    lap: 1,
    lapStart: 0,
    lapSize: members.length,
    promptAt: now,
    promptPausedMs: 0,
    promptOpen: false,
    promptCounted: false,
    promptRefused: 0,
    promptSilent: new Set(),
    promptGhost: new Set(),
    examples: [],
    examplesPrompt: null,
    away: null,
    awayPaused: null,
  };
}
