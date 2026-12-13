// The end of a game: the award cards, the word wall and each player's private summary.
// Pure: reads the room, never changes it. Privacy: awards and the wall use only words the
// class already saw (room.acceptedWords) and never carry a count; silent and ghost words
// appear only in their owner's summary.
import type { Player, PlayerId, Room } from "./room.ts";

export type AwardKind = "longest" | "rarest" | "longestRarest" | "mostWords" | "comeback" | "bestGhost";
export type AwardPlayer = { id: PlayerId; nickname: string; avatar: number };
/** word is set for longest, rarest and longestRarest. */
export type Award = { kind: AwardKind; players: AwardPlayer[]; word?: string };
export type PlayerSummary = {
  turnWords: number;
  silentWords: number;
  ghostWords: number;
  longest: string | null;
  rarest: string | null;
  /** The prompts those two words answered. */
  longestPrompt: { text: string; type: string } | null;
  rarestPrompt: { text: string; type: string } | null;
  awards: AwardKind[];
};

/** Cards shown, and the most students one card names (a bigger tie gets no card). */
const MAX_AWARDS = 4;
const MAX_NAMES = 8;

const who = (p: Player): AwardPlayer => ({ id: p.id, nickname: p.nickname, avatar: p.avatar });

/** The first of the longest words; ties go to the one played first. */
function longestOf(words: string[]): number {
  let best = -1;
  words.forEach((w, i) => { if (best < 0 || w.length > words[best].length) best = i; });
  return best;
}

/** The rarest word that is not a name: rarer, then longer, then played first. -1 when none. */
function rarestOf(words: string[], rarity: (w: string) => number | null): number {
  let best = -1;
  let bestScore = 0;
  words.forEach((w, i) => {
    const r = rarity(w);
    if (r === null) return;
    if (best < 0 || r > bestScore || (r === bestScore && w.length > words[best].length)) {
      best = i;
      bestScore = r;
    }
  });
  return best;
}

/** An award with everyone who earned it. `ids` and `shown` are internal: they never leave this module. */
type Earned = { award: Award; ids: PlayerId[]; shown: boolean };

const single = (kind: AwardKind, p: Player, word?: string): Earned =>
  ({ award: word === undefined ? { kind, players: [who(p)] } : { kind, players: [who(p)], word }, ids: [p.id], shown: true });

/**
 * A card naming every player in `group` (join order). Above 8 it gets no card, since "20 students
 * tied" celebrates nobody; ids keeps them all, so each one's own summary still lists it.
 */
function groupAward(kind: AwardKind, group: Player[]): Earned {
  return { award: { kind, players: group.map(who) }, ids: group.map((p) => p.id), shown: group.length <= MAX_NAMES };
}

/** Every award earned, in the spec's order; kicked players' words count for nobody. */
function allAwards(room: Room): Earned[] {
  const players = room.players();
  const byId = new Map(players.map((p) => [p.id, p]));
  const played = room.acceptedWords.filter((w) => byId.has(w.pid));
  const words = played.map((w) => w.word);
  const out: Earned[] = [];

  const li = longestOf(words);
  const ri = rarestOf(words, (w) => room.rarityOf(w));
  if (li >= 0 && ri >= 0 && words[li] === words[ri]) {
    out.push(single("longestRarest", byId.get(played[li].pid)!, words[li]));
  } else {
    if (li >= 0) out.push(single("longest", byId.get(played[li].pid)!, words[li]));
    if (ri >= 0) out.push(single("rarest", byId.get(played[ri].pid)!, words[ri]));
  }

  // Most words: words on a turn plus silent answers. Ghost words have their own card.
  const count = (p: Player) => played.filter((w) => w.pid === p.id).length + room.silentWordsOf(p.id).length;
  const most = Math.max(0, ...players.map(count));
  if (most > 0) out.push(groupAward("mostWords", players.filter((p) => count(p) === most)));

  const back = players.filter((p) => p.comebackUsed);
  if (back.length > 0) out.push(groupAward("comeback", back));

  // Today's ghost ranking: most ghost points first, ties in join order.
  let ghost: Player | undefined;
  for (const p of players) if (p.ghostPoints > 0 && (!ghost || p.ghostPoints > ghost.ghostPoints)) ghost = p;
  if (ghost) out.push(single("bestGhost", ghost));
  return out;
}

/** The award cards shown: at most 4, in order Longest, Rarest (or both in one), Most words, Comeback, Best ghost. */
export function awardsOf(room: Room): Award[] {
  // Simply the first 4 shown, in order: Best ghost shows beside Comeback whenever fewer than 4 cards come before it.
  return allAwards(room).filter((e) => e.shown).slice(0, MAX_AWARDS).map((e) => e.award);
}

/** The wall: every word the class saw (kicked players' too), each once, alphabetical. */
export function wallWords(room: Room): string[] {
  return [...new Set(room.acceptedWords.map((w) => w.word))].sort((a, b) => a.localeCompare(b, "en"));
}

/** One player's own game, for their laptop only. null for a player who is not in the room. */
export function summaryOf(room: Room, pid: PlayerId): PlayerSummary | null {
  if (!room.players().some((p) => p.id === pid)) return null;
  const turn = room.acceptedWords.filter((w) => w.pid === pid).map((w) => w.word);
  const silent = room.silentWordsOf(pid);
  const ghost = room.ghostWordsOf(pid);
  const all = [...turn, ...silent, ...ghost];
  const li = longestOf(all);
  const ri = rarestOf(all, (w) => room.rarityOf(w));
  return {
    turnWords: turn.length,
    silentWords: silent.length,
    ghostWords: ghost.length,
    longest: li >= 0 ? all[li] : null,
    rarest: ri >= 0 ? all[ri] : null,
    longestPrompt: li >= 0 ? room.promptOfWord(pid, all[li]) ?? null : null,
    rarestPrompt: ri >= 0 ? room.promptOfWord(pid, all[ri]) ?? null : null,
    // Every award this player earned: also one in a tie above 8, or one the 4-card limit leaves off the screen.
    awards: allAwards(room).filter((e) => e.ids.includes(pid)).map((e) => e.award.kind),
  };
}

export type Place = { id: PlayerId; place: 1 | 2 | 3 };

/** The most places the projector shows (winners and knocked-out groups together). */
const MAX_PLACED = 6;

/**
 * The top three from the knock-out order. Winners are place 1; everyone else still in the room
 * who was knocked out ranks by when (latest first), sharing a place when knocked out by the same
 * bomb. A group's place is 1 + the players ranked above it; only places 1 to 3 are kept, and the
 * lowest group goes while more than six would show. No winners (host ended the game) means none.
 * Carries ids only: no points or counts.
 */
export function placesOf(room: Room): Place[] {
  const players = room.players();
  const winners = players.filter((p) => room.winners.includes(p.id));
  if (winners.length === 0) return [];
  const won = new Set(winners.map((p) => p.id));
  const byMoment = new Map<number, Player[]>();
  for (const p of players) {
    if (won.has(p.id) || p.role !== "player" || p.alive || p.knockedAt === null) continue;
    const g = byMoment.get(p.knockedAt);
    if (g) g.push(p);
    else byMoment.set(p.knockedAt, [p]);
  }
  const groups = [...byMoment.entries()].sort((a, b) => b[0] - a[0]).map(([, g]) => g);

  const placed: { group: Player[]; place: number }[] = [{ group: winners, place: 1 }];
  let above = winners.length;
  for (const group of groups) {
    const place = 1 + above;
    above += group.length;
    if (place <= 3) placed.push({ group, place });
  }
  const total = () => placed.reduce((n, g) => n + g.group.length, 0);
  while (total() > MAX_PLACED && placed.length > 1) placed.pop();

  const order = new Map(players.map((p, i) => [p.id, i]));
  return placed.flatMap(({ group, place }) =>
    [...group].sort((a, b) => order.get(a.id)! - order.get(b.id)!).map((p) => ({ id: p.id, place: place as 1 | 2 | 3 })));
}
