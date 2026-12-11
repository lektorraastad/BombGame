// DOM wiring for the plain counts page (/stats/): sign in with the host passcode or this computer's
// host key, then the counts as tables (render-stats.js), and Reset, which always needs the typed
// passcode. Each request is one short connection: nothing is kept to resend, and the passcode is
// never stored, shown or put in a URL.
import { renderStats } from "./render-stats.js";
import { renderLogo } from "./logo.js";
import { reasonText } from "./render-player.js";
import { safeStore, readHostKey, forgetHostKey } from "./host-memory.js";
import { keyKind } from "./host-link.js";

/** The browser's storage, safe even when it is blocked. */
const store = safeStore(() => localStorage);
/** How long to wait for an answer before saying the server can't be reached. */
const ANSWER_MS = 15_000;

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const passBox = /** @type {HTMLInputElement} */ ($("statspass"));
const resetPass = /** @type {HTMLInputElement} */ ($("resetpass"));

$("joinlogo").innerHTML = renderLogo("large");
$("statslogo").innerHTML = renderLogo("small");

/** @type {Record<string, string>} */
const STATS_REASONS = {
  "no-counting": "Counting is off on this server.",
  "stats-unavailable": "The counts can't be read just now. Try again in a minute.",
  "no-passcode-set": "No host passcode is set. In Netlify, add the environment variable HOST_PASSCODE (Project configuration → Environment variables), then deploy again.",
  "no-answer": "The server didn't answer. Check the connection and try again.",
};
/** @param {string} reason */
const errorText = (reason) => (Object.hasOwn(STATS_REASONS, reason) ? STATS_REASONS[reason] : reasonText(reason));

/**
 * Sends one message on a connection of its own and gives the first stats or error answer, then
 * closes it. Never rejects: a lost connection is the error "no-answer".
 * @param {object} msg
 * @returns {Promise<any>}
 */
function ask(msg) {
  return new Promise((resolve) => {
    let done = false;
    /** @type {WebSocket | null} */ let ws = null;
    /** @type {any} */ let timer = null;
    /** @param {any} answer */
    const finish = (answer) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        /* already closed */
      }
      resolve(answer);
    };
    try {
      ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/api/ws");
    } catch {
      return finish({ t: "error", reason: "no-answer" });
    }
    timer = setTimeout(() => finish({ t: "error", reason: "no-answer" }), ANSWER_MS);
    const sock = ws;
    sock.addEventListener("open", () => sock.send(JSON.stringify(msg)));
    sock.addEventListener("message", (ev) => {
      let m;
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (m && (m.t === "stats" || m.t === "error")) finish(m);
    });
    sock.addEventListener("close", () => finish({ t: "error", reason: "no-answer" }));
    sock.addEventListener("error", () => finish({ t: "error", reason: "no-answer" }));
  });
}

/** The key to send: only a passcode key opens the counts. A teacher key is never sent here. @returns {string | null} */
function statsKey() {
  const key = readHostKey(store);
  return keyKind(key) === "passcode" ? key : null;
}

/** The sign-in card for this computer: the passcode box, or "Welcome back" with a remembered key. */
function showSignIn() {
  const remembered = statsKey() !== null;
  $("signin-first").hidden = remembered;
  $("signin-back").hidden = !remembered;
}

/** @param {any} view */
function showCounts(view) {
  $("statsbody").innerHTML = renderStats(view);
  $("start").hidden = true;
  $("counts").hidden = false;
}

$("statsform").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const hostKey = statsKey();
  const passcode = passBox.value;
  if (!hostKey && !passcode) return void ($("statserror").textContent = "Type the host passcode");
  const btn = /** @type {HTMLButtonElement} */ ($("statsbtn"));
  btn.disabled = true;
  $("statserror").textContent = "Connecting…";
  const answer = await ask(hostKey ? { t: "stats", hostKey } : { t: "stats", passcode });
  passBox.value = "";
  btn.disabled = false;
  if (answer.t === "stats") {
    $("statserror").textContent = "";
    return showCounts(answer.view);
  }
  if (answer.reason === "bad-host-key") {
    // A key from another passcode, or older than a year: this computer signs in again.
    forgetHostKey(store);
    showSignIn();
  }
  $("statserror").textContent = errorText(String(answer.reason));
});

$("resetopen").addEventListener("click", () => {
  $("resetform").hidden = false;
  $("resetopen").hidden = true;
  $("resetdone").textContent = "";
  resetPass.focus();
});

$("resetform").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const passcode = resetPass.value;
  if (!passcode) return void ($("reseterror").textContent = "Type the host passcode");
  const btn = /** @type {HTMLButtonElement} */ ($("resetbtn"));
  btn.disabled = true;
  $("reseterror").textContent = "Resetting…";
  const answer = await ask({ t: "statsReset", passcode });
  resetPass.value = "";
  btn.disabled = false;
  if (answer.t !== "stats") return void ($("reseterror").textContent = errorText(String(answer.reason)));
  $("reseterror").textContent = "";
  $("resetform").hidden = true;
  $("resetopen").hidden = false;
  showCounts(answer.view);
  $("resetdone").textContent = "All counts were reset. One copy of the old counts is kept.";
});

showSignIn();
