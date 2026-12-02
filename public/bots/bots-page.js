// The /bots/ test page: checks the host passcode, then fills the room with bots that play like students.
// Deploy previews only (the production build deletes public/bots). Nothing is logged or stored.
// Design: docs/superpowers/specs/2026-12-02-bot-page-design.md
import { createConnection } from "../app/net.js";
import { BOT_NAMES, createBrain, joinErrorText } from "./bot-brain.js";

const JOIN_GAP_MS = 150;
const KICK_GAP_MS = 100;
const ANSWER_TIMEOUT_MS = 8000;
const MAX_BOTS = BOT_NAMES.length;

const $ = (/** @type {string} */ id) => /** @type {any} */ (document.getElementById(id));
const form = $("botform");
const startBtn = $("start");
const stopBtn = $("stop");
const statusEl = $("status");
const wsUrl = location.origin.replace(/^http/, "ws") + "/api/ws";

/** @type {string[] | null} */
let words = null;
/** @type {{ pid: string | null, close(): void }[]} */
let bots = [];
/** The room and passcode while bots are running, so Stop can remove them; kept in this page only. */
let room = { code: "", passcode: "" };
/** Every pending timer, so Stop sends nothing more. */
const timers = new Set();
let joined = 0;
/** @type {Map<string, number>} why bots couldn't join, by reason */
let failed = new Map();
let wanted = 0;
let running = false;

const say = (/** @type {string} */ text) => (statusEl.textContent = text);

function later(/** @type {() => void} */ fn, /** @type {number} */ ms) {
  const h = setTimeout(() => {
    timers.delete(h);
    if (running) fn();
  }, Math.max(0, ms));
  timers.add(h);
}

function report() {
  const parts = [`${joined} bot${joined === 1 ? "" : "s"} playing.`];
  for (const [reason, n] of failed) parts.push(`${n} couldn't join: ${joinErrorText(reason)}`);
  if (joined + [...failed.values()].reduce((a, b) => a + b, 0) < wanted) parts.push("Joining…");
  say(parts.join(" "));
}

async function loadWords() {
  if (words) return words;
  const res = await fetch("/bots/words.txt");
  if (!res.ok) throw new Error("words");
  words = (await res.text()).split("\n").map((w) => w.trim()).filter(Boolean);
  return words;
}

/**
 * Opens a control connection with the passcode, as the control window does. With pids, removes those
 * bots from the room (the control panel's Remove), 10 a second to stay under the server's rate limit.
 * Resolves "ok" or the error reason, then closes the connection.
 */
function asControl(/** @type {string} */ code, /** @type {string} */ passcode, /** @type {string[]} */ pids = []) {
  return new Promise((resolve) => {
    const ws = new WebSocket(wsUrl);
    let settled = false;
    const done = (/** @type {string} */ r) => {
      if (settled) return;
      settled = true;
      ws.close();
      resolve(r);
    };
    ws.onopen = () => ws.send(JSON.stringify({ t: "control", code, token: crypto.randomUUID(), passcode }));
    ws.onmessage = (ev) => {
      let m;
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (m.t === "error") return done(String(m.reason));
      if (m.t !== "welcome") return;
      pids.forEach((pid, i) => setTimeout(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ t: "cmd", cmd: "kick", pid })), i * KICK_GAP_MS));
      setTimeout(() => done("ok"), pids.length * KICK_GAP_MS + 300);
    };
    // A close before the answer (a server restart, a dropped connection) or no answer at all still settles.
    ws.onerror = () => done("no-connection");
    ws.onclose = () => done("no-connection");
    setTimeout(() => done("no-connection"), ANSWER_TIMEOUT_MS + pids.length * KICK_GAP_MS);
  });
}

function startBot(/** @type {string} */ code, /** @type {number} */ i, /** @type {"slow"|"normal"|"fast"} */ speed) {
  const brain = createBrain({ words: /** @type {string[]} */ (words), speed, random: Math.random });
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
    { WebSocket, url: wsUrl, setTimeout, clearTimeout },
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

async function stop() {
  running = false;
  for (const h of timers) clearTimeout(h);
  timers.clear();
  const pids = bots.map((b) => b.pid).filter((p) => p !== null);
  for (const b of bots) b.close();
  bots = [];
  stopBtn.disabled = true;
  say("Removing the bots…");
  const r = pids.length ? await asControl(room.code, room.passcode, /** @type {string[]} */ (pids)) : "ok";
  room = { code: "", passcode: "" };
  startBtn.disabled = false;
  say(r === "ok" ? "Stopped. The bots have left the room." : `Stopped, but couldn't remove the bots: ${joinErrorText(String(r))}`);
}

form.addEventListener("submit", async (/** @type {Event} */ e) => {
  e.preventDefault();
  if (running) return;
  const code = String($("code").value).trim().toUpperCase();
  const passcode = String($("passcode").value);
  const count = Math.round(Number($("count").value));
  const speed = /** @type {"slow"|"normal"|"fast"} */ ($("speed").value);
  if (!/^[A-Z]{4}$/.test(code)) return say("The room code is four letters, from the projector.");
  if (!Number.isFinite(count) || count < 1 || count > MAX_BOTS) return say(`Choose 1 to ${MAX_BOTS} bots.`);
  startBtn.disabled = true;
  say("Checking…");
  try {
    await loadWords();
  } catch {
    startBtn.disabled = false;
    return say("Couldn't load the bots' words. Refresh the page and try again.");
  }
  const check = await asControl(code, passcode);
  if (check !== "ok") {
    startBtn.disabled = false;
    return say(check === "no-connection" ? "Couldn't reach the game server." : joinErrorText(String(check)));
  }
  running = true;
  room = { code, passcode };
  joined = 0;
  failed = new Map();
  wanted = count;
  stopBtn.disabled = false;
  report();
  for (let i = 0; i < count; i++) later(() => startBot(code, i, speed), i * JOIN_GAP_MS);
});

stopBtn.addEventListener("click", () => void stop());
// Closing the page leaves the bots' seats offline (the control panel can remove them); there's no time to remove them here.
window.addEventListener("pagehide", () => {
  running = false;
  for (const b of bots) b.close();
});
