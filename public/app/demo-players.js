// The computer players: they join a room like students and answer from the views they get.
// No DOM access: the WebSocket constructor, the timers and the random source are passed in, so
// tests can drive it with fakes. Used by the demo room and by the /bots/ test page.
// Design: docs/superpowers/specs/2026-12-02-bot-page-design.md
import { createConnection } from "./net.js";
import { BOT_NAMES, createBrain } from "./bot-brain.js";

export const JOIN_GAP_MS = 150;

/**
 * @typedef {{ joined: number, failed: Map<string, number> }} PlayersReport
 * @typedef {{ WebSocket: new (url: string) => any, url: string, setTimeout: (fn: () => void, ms: number) => any,
 *   clearTimeout: (h: any) => void, random: () => number, words: string[] }} PlayersDeps
 */

/** Loads the words the players pick from (written by `npm run build:words`). @param {typeof fetch} fetchFn */
export async function loadBotWords(fetchFn) {
  const res = await fetchFn("/app/bot-words.txt");
  if (!res.ok) throw new Error("words");
  return (await res.text()).split("\n").map((w) => w.trim()).filter(Boolean);
}

/**
 * Bare window functions are fine for the timers: they are called without the deps object as `this`
 * (a browser throws "Illegal invocation" otherwise), and so are the ones handed on to the connection.
 * @param {PlayersDeps} deps
 */
export function createPlayers(deps) {
  const setT = (/** @type {() => void} */ fn, /** @type {number} */ ms) => deps.setTimeout.call(undefined, fn, ms);
  const clearT = (/** @type {any} */ h) => deps.clearTimeout.call(undefined, h);
  /** @type {{ pid: string | null, close(): void }[]} */
  let bots = [];
  /** Every pending timer, so stop() sends nothing more. */
  const timers = new Set();
  let running = false;
  let joined = 0;
  /** @type {Map<string, number>} why players couldn't join, by reason */
  let failed = new Map();
  /** @type {(r: PlayersReport) => void} */
  let onReport = () => {};

  const report = () => onReport({ joined, failed: new Map(failed) });

  function later(/** @type {() => void} */ fn, /** @type {number} */ ms) {
    const h = setT(() => {
      timers.delete(h);
      if (running) fn();
    }, Math.max(0, ms));
    timers.add(h);
  }

  function startBot(/** @type {string} */ code, /** @type {number} */ i, /** @type {"slow"|"normal"|"fast"} */ speed) {
    const brain = createBrain({ words: deps.words, speed, random: deps.random });
    let isIn = false;
    /** @type {{ pid: string | null, close(): void }} */
    const bot = {
      pid: null,
      close() {
        conn.close();
      },
    };
    bots.push(bot);
    const conn = createConnection(
      { WebSocket: deps.WebSocket, url: deps.url, setTimeout: setT, clearTimeout: clearT },
      (/** @type {any} */ m) => {
        if (!running) return;
        if (m.t === "welcome") {
          if (!isIn) {
            isIn = true;
            bot.pid = typeof m.pid === "string" ? m.pid : null;
            joined++;
            report();
          }
        } else if (m.t === "error" && !isIn) {
          failed.set(m.reason, (failed.get(m.reason) ?? 0) + 1);
          conn.close();
          report();
        } else if (m.t === "view") {
          for (const a of brain.onView(m.view)) later(() => brain.current() === a.key && conn.send(a.msg), a.at);
        } else if (m.t === "result") {
          for (const a of brain.onResult(m)) later(() => brain.current() === a.key && conn.send(a.msg), a.at);
        }
      },
      () => {},
    );
    conn.setHello({ t: "join", code, token: crypto.randomUUID(), nickname: BOT_NAMES[i] });
  }

  return {
    /** @param {string} code @param {number} n @param {"slow"|"normal"|"fast"} speed @param {(r: PlayersReport) => void} callback */
    start(code, n, speed, callback) {
      onReport = callback;
      running = true;
      joined = 0;
      failed = new Map();
      for (let i = 0; i < n; i++) later(() => startBot(code, i, speed), i * JOIN_GAP_MS);
    },
    /** Cancels every pending timer and closes every connection. */
    stop() {
      running = false;
      for (const h of timers) clearT(h);
      timers.clear();
      for (const b of bots) b.close();
      bots = [];
    },
    /** The ids of the players that have joined. */
    pids() {
      return bots.map((b) => b.pid).filter((p) => p !== null);
    },
  };
}
