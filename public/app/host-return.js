// "Back to room": this computer's last hosted room, kept for a while after its tab closes, and the
// quiet check that it is still running. Pure: the storage, the connection and the timers are passed in.
// The host token is never shown, logged or put in a URL. Demo rooms are never remembered (host-page.js).
import { esc } from "./escape.js";

export const LAST_ROOM_STORE = "wordfire.lastRoom";
/** How long the last room is remembered: a room closes after 30 idle minutes anyway. */
export const LAST_ROOM_MS = 3 * 60 * 60 * 1000;
/** A clock a little behind another tab's still reads a room remembered just now. */
const CLOCK_SLACK_MS = 60_000;
const MAX_TOKEN = 200;

/**
 * @typedef {import("./host-memory.js").Store} Store
 * @typedef {{ code: string, hostToken: string }} LastRoom
 */

/** @param {Store} store @param {LastRoom} room @param {number} now */
export function rememberRoom(store, room, now) {
  try {
    store.setItem(LAST_ROOM_STORE, JSON.stringify({ code: room.code, hostToken: room.hostToken, at: now }));
  } catch {
    /* storage blocked: the Reconnect link still works */
  }
}

/**
 * The last room, or null when there is none, it is older than three hours or it isn't one
 * (anything else stored there is removed).
 * @param {Store} store @param {number} now @returns {LastRoom | null}
 */
export function readLastRoom(store, now) {
  let raw = null;
  try {
    raw = store.getItem(LAST_ROOM_STORE);
  } catch {
    return null;
  }
  if (raw === null) return null;
  let v = null;
  try {
    v = JSON.parse(raw);
  } catch {
    /* not JSON: removed below */
  }
  const ok =
    v !== null && typeof v === "object" &&
    typeof v.code === "string" && /^[A-Z]{4}$/.test(v.code) &&
    typeof v.hostToken === "string" && v.hostToken.length > 0 && v.hostToken.length <= MAX_TOKEN &&
    typeof v.at === "number" && now - v.at <= LAST_ROOM_MS && v.at <= now + CLOCK_SLACK_MS;
  if (!ok) {
    forgetLastRoom(store);
    return null;
  }
  return { code: v.code, hostToken: v.hostToken };
}

/** Forgets the last room; with a code, only when it is that room. @param {Store} store @param {string} [code] */
export function forgetLastRoom(store, code) {
  try {
    if (code !== undefined) {
      const raw = store.getItem(LAST_ROOM_STORE);
      let stored = null;
      try {
        stored = raw === null ? null : JSON.parse(raw)?.code;
      } catch {
        /* garbled: forget it */
      }
      if (raw === null || (stored !== null && stored !== code)) return;
    }
    store.removeItem(LAST_ROOM_STORE);
  } catch {
    /* nothing to forget */
  }
}

/** How many students a view's room has. @param {any} view */
export function studentCount(view) {
  return view && Array.isArray(view.players) ? view.players.length : 0;
}

/**
 * Asks the server whether the room is still running, with the room's host token: the server takes
 * that as a reconnect, not activity, so the check never keeps a room open. Resolves with the room's
 * code and students at the first view; "gone" when the server says the room isn't there (or is now
 * another room); null when there is no answer (timeoutMs passed, or no connection could be made), so
 * a slow network never forgets a room that still runs. The connection is closed once there is an answer.
 * @param {{ room: LastRoom, token: string,
 *   connect: (hello: object, onMessage: (m: any) => void) => { close(): void },
 *   setTimeout: (fn: () => void, ms: number) => any, clearTimeout: (h: any) => void, timeoutMs?: number }} opts
 * @returns {Promise<{ code: string, students: number } | "gone" | null>}
 */
export function checkRoom({ room, token, connect, setTimeout, clearTimeout, timeoutMs = 3000 }) {
  return new Promise((resolve) => {
    /** @type {{ close(): void } | null} */ let c = null;
    let done = false;
    /** @param {{ code: string, students: number } | "gone" | null} answer */
    const finish = (answer) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      c?.close();
      resolve(answer);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    try {
      c = connect({ t: "host", code: room.code, token, hostToken: room.hostToken }, (m) => {
        if (!m) return;
        if (m.t === "view") finish({ code: room.code, students: studentCount(m.view) });
        else if (m.t === "error") finish("gone");
      });
    } catch {
      return finish(null);
    }
    if (done) c.close();
  });
}

/** The back card's line, with the code in the spark colour. @param {string} code @param {number} students */
export function backLineHtml(code, students) {
  // The number and "students" stay on one line.
  const count = students === 1 ? ', with <span class="back-count">1 student</span>' : students > 1 ? `, with <span class="back-count">${students} students</span>` : "";
  return `Your room <span class="back-code">${esc(code)}</span> is still running${count}.`;
}
