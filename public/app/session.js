// Small pure helpers for the join page: what to remember across a refresh, and what to tell the player.

const CODE_KEY = "bomb.code";
const NICK_KEY = "bomb.nickname";
const KICKED_KEY = "bomb.kicked";
const MAX_KICKED = 20;

export const KICKED_TEXT = "You were removed from this game";

/** @typedef {{ getItem(k: string): string | null, setItem(k: string, v: string): void, removeItem(k: string): void }} Store */

/**
 * What the join page starts with. `auto` means rejoin now: a code and a nickname are stored, and any
 * link is to that same room (a refresh). A link to a different room wins: the stored room is forgotten
 * (removed from storage) and the page asks to join the link's room, with the stored nickname filled in.
 * A link whose code isn't 4 letters never replaces a stored room.
 * @param {Store} storage @param {string} search location.search
 */
export function initialJoin(storage, search) {
  const storedCode = storage.getItem(CODE_KEY) ?? "";
  const storedNick = storage.getItem(NICK_KEY) ?? "";
  const link = new URLSearchParams(search).get("code");
  const cleaned = link ? link.replace(/[^A-Za-z]/g, "").toUpperCase() : "";
  if (cleaned.length === 4 && cleaned !== storedCode) {
    if (storedCode) storage.removeItem(CODE_KEY);
    return { code: cleaned, nickname: storedNick, auto: false };
  }
  if (storedCode && storedNick) return { code: storedCode, nickname: storedNick, auto: true };
  // Otherwise, as before: a link's first four letters are filled in.
  return { code: cleaned.slice(0, 4) || storedCode, nickname: "", auto: false };
}

/** @param {Store} storage @param {string} code @param {string} nickname */
export function saveJoin(storage, code, nickname) {
  storage.setItem(CODE_KEY, code);
  storage.setItem(NICK_KEY, nickname);
}

/** @param {Store} storage */
export function clearJoin(storage) {
  storage.removeItem(CODE_KEY);
  storage.removeItem(NICK_KEY);
}

/**
 * An error that means this game is over for the player: stop reconnecting. Before joining, no room
 * means a mistyped code, not an ended game: the join form says so (REASONS in render-player.js).
 * @param {string} reason @param {boolean} [joined] whether the player was in the room @returns {string | null}
 */
export function terminalError(reason, joined = true) {
  if (reason === "no-room") return joined ? "This game has ended" : null;
  if (reason === "kicked") return "You were removed from the game";
  return null;
}

/** @param {string} status */
export function joinStatusText(status) {
  if (status === "connecting") return "Connecting…";
  if (status === "reconnecting") return "Can't reach the game. Retrying…";
  return "";
}

/** @param {boolean} sent whether the socket accepted the word */
export function submitOutcome(sent) {
  return sent ? { clear: true, message: "" } : { clear: false, message: "Reconnecting… your word wasn't sent" };
}

/** A word sent with Enter waits this long for its answer before it comes back into the box (batch 11). */
export const SENDING_TIMEOUT_MS = 3000;

/**
 * The word sent at `sentAt` has had no answer for too long: the game may have dropped it (the hub
 * ignores messages over its rate limit without answering), so it comes back to be sent again.
 * @param {number} sentAt @param {number} now
 */
export function sendingExpired(sentAt, now) {
  return !(now - sentAt < SENDING_TIMEOUT_MS);
}

/** The refusals whose word comes back into the box to be fixed. A blocked word never does. */
export const PUT_BACK_REASONS = ["doesnt-match", "used", "not-a-word", "bad-characters", "too-long"];

/**
 * The letters on the bomb as one string ("contains:IND"), or "" with no prompt: the box empties when it changes.
 * @param {any} view
 */
export function promptKey(view) {
  const p = view?.prompt;
  return p ? `${p.type}:${p.text}` : "";
}

/**
 * The word to put back into the box after a refusal, or null: only for a reason in PUT_BACK_REASONS,
 * while the box is still empty and the letters on the bomb are the ones the word was sent for.
 * @param {{ word: string, key: string } | null} sent the last word sent, with the promptKey it was sent for
 * @param {{ ok: boolean, reason?: string }} result @param {string} boxValue @param {string} key the promptKey now
 * @returns {string | null}
 */
export function putBack(sent, result, boxValue, key) {
  if (!sent || result.ok || !PUT_BACK_REASONS.includes(result.reason ?? "")) return null;
  if (boxValue !== "" || key !== sent.key) return null;
  return sent.word;
}

/** The room codes this browser was kicked from, oldest first. A damaged entry counts as none. @param {Store} storage */
function kickedCodes(storage) {
  try {
    const list = JSON.parse(storage.getItem(KICKED_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((c) => typeof c === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Remember a kick in localStorage, so other tabs of this browser refuse the code too. Keeps the 20 most recent.
 * @param {Store} storage @param {string} code
 */
export function rememberKick(storage, code) {
  const c = code.toUpperCase();
  const list = kickedCodes(storage).filter((k) => k !== c);
  list.push(c);
  storage.setItem(KICKED_KEY, JSON.stringify(list.slice(-MAX_KICKED)));
}

/** @param {Store} storage @param {string} code */
export function wasKicked(storage, code) {
  return kickedCodes(storage).includes(code.toUpperCase());
}
