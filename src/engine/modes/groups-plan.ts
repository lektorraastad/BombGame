// The split for the Groups mode: how many circles, how big, and when the final starts.
// Pure and small, so it can be tested without a room.

export const GROUPS_MIN_PLAYERS = 12;
export const MIN_PER_CIRCLE = 5;

export type GroupsChoice = "auto" | "2" | "3" | "4";

export interface GroupsPlan {
  circles: number;
  finalAt: number;
  /** A hand-picked number gave circles under MIN_PER_CIRCLE, so it was lowered. */
  lowered: boolean;
  /** The number of circles asked for (Auto: the automatic number). */
  wanted: number;
  /** Circle sizes, largest first, differing by at most 1. */
  sizes: number[];
}

function autoCircles(n: number): number {
  if (n <= 19) return 2;
  if (n <= 27) return 3;
  return 4;
}

/** null when n < GROUPS_MIN_PLAYERS. */
export function groupsPlan(n: number, choice: GroupsChoice): GroupsPlan | null {
  if (!Number.isFinite(n) || n < GROUPS_MIN_PLAYERS) return null;
  const wanted = choice === "auto" ? autoCircles(n) : Number(choice);
  let circles = wanted;
  while (circles > 2 && Math.floor(n / circles) < MIN_PER_CIRCLE) circles--;
  const base = Math.floor(n / circles);
  const extra = n % circles;
  const sizes = Array.from({ length: circles }, (_, i) => base + (i < extra ? 1 : 0));
  return {
    circles,
    finalAt: Math.min(8, Math.round(n / 3)),
    lowered: circles < wanted,
    wanted,
    sizes,
  };
}
