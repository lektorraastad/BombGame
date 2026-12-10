import type { Prompt } from "./types.ts";

export type NormaliseResult =
  | { ok: true; word: string }
  | { ok: false; reason: "empty" | "too-long" | "bad-characters" };

const MAX_LENGTH = 30;
const ALLOWED = /^[a-z]+(['-][a-z]+)*$/;

export function normalise(raw: string): NormaliseResult {
  let w = raw.trim().toLowerCase();
  if (w === "") return { ok: false, reason: "empty" };
  w = w.replace(/[.!?]$/, "");
  if (w === "") return { ok: false, reason: "bad-characters" };
  if (w.length > MAX_LENGTH) return { ok: false, reason: "too-long" };
  if (!ALLOWED.test(w)) return { ok: false, reason: "bad-characters" };
  return { ok: true, word: w };
}

export interface WordChecker {
  isWord(w: string): boolean;
  isBlocked(w: string): boolean;
  /** On the star list for live typing. `w` is letters only, in lower case. */
  isMasked(w: string): boolean;
  /** On the known list (the words students are expected to know). */
  isKnown(w: string): boolean;
  matches(p: Prompt, w: string): boolean;
  examples(p: Prompt, n: number, random: () => number): string[];
}

export function createWordChecker(opts: {
  dictionary: Iterable<string>;
  known: Iterable<string>;
  blocked: Iterable<string>;
  /** Beginner words (CEFR-J A1–A2, plus names and Roy's words that count as known). Example answers come from these first. */
  beginner?: Iterable<string>;
  /** Other everyday words, used after the beginner words. Absent means none. Nothing else is ever used as an example. */
  everyday?: Iterable<string>;
  /** The star list for live typing (masked-words.txt). Absent means the blocked words, letters only. */
  masked?: Iterable<string>;
}): WordChecker {
  const lower = (items: Iterable<string>) => [...items].map((w) => w.toLowerCase());
  const dictionary = new Set(lower(opts.dictionary));
  const knownSet = new Set(lower(opts.known));
  const blocked = new Set(lower(opts.blocked));
  const beginner = [...new Set(lower(opts.beginner ?? []))];
  const beginnerSet = new Set(beginner);
  const everyday = [...new Set(lower(opts.everyday ?? []))].filter((w) => knownSet.has(w) && !beginnerSet.has(w));
  const masked = new Set([...(opts.masked ?? blocked)].map(lettersOnly).filter((w) => w !== ""));

  const matches = (p: Prompt, w: string): boolean =>
    p.type === "contains" ? w.includes(p.text) : p.type === "starts" ? w.startsWith(p.text) : w.endsWith(p.text);

  return {
    isWord: (w) => dictionary.has(w) && !blocked.has(w),
    isBlocked: (w) => blocked.has(w),
    isMasked: (w) => masked.has(w),
    isKnown: (w) => knownSet.has(w),
    matches,
    examples(p, n, random) {
      const fits = (w: string) => !blocked.has(w) && matches(p, w);
      const shuffled = (pool: string[]) => {
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        return pool;
      };
      const first = shuffled(beginner.filter(fits));
      const rest = shuffled(everyday.filter(fits));
      return [...first, ...rest].slice(0, Math.max(0, n));
    },
  };
}

export function isBlockedName(name: string, blocked: Iterable<string>): boolean {
  const flat = name.normalize("NFC").toLowerCase().replace(/[^\p{L}]/gu, "");
  if (flat === "") return false;
  for (const entry of blocked) {
    const b = entry.toLowerCase();
    if (flat === b || (b.length >= 4 && flat.includes(b))) return true;
  }
  return false;
}

/** The worst swears: a word containing one is blocked (motherfucking), and live typing containing one is starred (fuckyou). */
export const STRONG_ANYWHERE: readonly string[] = ["fuck", "cunt", "shit", "cocksuck", "motherf", "whore", "dickhead", "bitch"];

const STARS = "★★★★";

/** Lower case, NFC, letters only (æ, ø and å are letters). */
function lettersOnly(text: string): string {
  return text.normalize("NFC").toLowerCase().replace(/[^\p{L}]/gu, "");
}

/** A letter typed three or more times in a row counts as one: "fuuuck" is read as "fuck". */
const squash = (w: string): string => w.replace(/(\p{L})\1{2,}/gu, "$1");

const hasStrong = (letters: string): boolean => STRONG_ANYWHERE.some((s) => letters.includes(s));

/**
 * Live typing: the text shows as stars when a word in it, or all its letters joined, is on the star
 * list, or when all its letters joined contain one of the worst swears ("f u c k", "fuck you", "fuckyou").
 * A letter typed three or more times in a row counts as one. A word the game accepts is never starred
 * ("who're", "mishit"), and neither is such a word typed next to others ("mishit you"). Half-typed
 * words and words with a blocked word inside them (glasses) are left alone.
 */
export function maskTyping(text: string, checker: Pick<WordChecker, "isWord" | "isMasked">): string {
  const whole = normalise(text);
  if (whole.ok && checker.isWord(whole.word)) return text;
  const tokens = text.normalize("NFC").toLowerCase().split(/\s+/).filter((t) => {
    if (t === "") return false;
    const n = normalise(t);
    return !(n.ok && checker.isWord(n.word) && hasStrong(lettersOnly(t)));
  });
  const words = tokens.flatMap((t) => t.split(/[^\p{L}]+/u)).filter((w) => w !== "");
  const joined = words.join("");
  if (joined === "") return text;
  const masked = (w: string) => checker.isMasked(w) || checker.isMasked(squash(w));
  if (words.some(masked) || masked(joined) || hasStrong(joined) || hasStrong(squash(joined))) return STARS;
  return text;
}
