// DOM wiring for the control page: a second window on Roy's laptop (it finds the host token in the
// sessionStorage copied from the projector tab) or his phone (it asks for the code and passcode).
import { createConnection } from "./net.js";
import { reasonText } from "./render-player.js";
import { mountPanel } from "./panel-page.js";
import { BOMB_CSS } from "./bomb.js";
import { cleanCode, codeSlots, firstScreen } from "./join-form.js";
import { safeStore, readHostKey, saveHostKey, forgetHostKey } from "./host-memory.js";
import { claimLink } from "./host-link.js";
import { linkMessage } from "./host-cards.js";

const HOST_TOKEN = "bomb.hostToken";
const HOST_CODE = "bomb.hostCode";
/** The browser's storage, safe even when it is blocked. */
const store = safeStore(() => localStorage);

// The shared host link (/control#secret): first thing, so the secret leaves the address bar at once.
// Same small module as /host; the secret is never kept, only the key the server gives back.
const linking = claimLink({
  hash: /** @type {any} */ (window).__wordfireHash ?? location.hash, // control.html moved it out of the address bar
  replaceUrl: (url) => history.replaceState(null, "", url),
  path: location.pathname + location.search,
  store,
  // A connection of its own, closed as soon as it has answered.
  connect: (hello, onMessage) => {
    const c = createConnection(
      {
        WebSocket,
        url: location.origin.replace(/^http/, "ws") + "/api/ws",
        setTimeout: (fn, ms) => setTimeout(fn, ms),
        clearTimeout: (h) => clearTimeout(h),
      },
      onMessage,
      () => {},
    );
    c.setHello(hello);
    return c;
  },
});

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const codeBox = /** @type {HTMLInputElement} */ ($("code"));
const passBox = /** @type {HTMLInputElement} */ ($("passcode"));
const rememberBox = /** @type {HTMLInputElement} */ ($("remember"));

// The bomb's styles, once, before the sign-in card's example bomb is drawn.
{
  const style = document.createElement("style");
  style.textContent = BOMB_CSS;
  document.head.append(style);
}

// The sign-in card is the host page's: the join page's look, with the passcode or a remembered device.
// The first screens' drawing and sentence (polish batch 1), with this page's own line under it.
$("first-show").innerHTML = firstScreen("Control the game from this phone or window.");

/** Shows the card's state for this device: the passcode box, or "Welcome back" when it is remembered. */
function showSignIn() {
  const remembered = readHostKey(store) !== null;
  $("signin-first").hidden = remembered;
  $("signin-back").hidden = !remembered;
  $("join-link").hidden = remembered;
  $("forget-link").hidden = !remembered;
}

/** Draws the room code's four slots under the see-through code box. */
function paintCode() {
  $("code-slots").innerHTML = codeSlots(codeBox.value, document.activeElement === codeBox);
}

/** A token kept in sessionStorage for this tab. Never shown and never put in a URL. */
function tabToken() {
  let t = sessionStorage.getItem("bomb.controlToken");
  if (!t) {
    t = crypto.randomUUID();
    sessionStorage.setItem("bomb.controlToken", t);
  }
  return t;
}

/** @type {ReturnType<typeof createConnection> | null} */ let conn = null;
let inRoom = false;
const panel = mountPanel($("panel"), { overlay: false, send: (m) => conn?.send(m) ?? false });

/** @param {string} text */
function showStart(text) {
  inRoom = false;
  conn?.close();
  conn = null;
  $("start").hidden = false;
  $("panel").hidden = true;
  $("netstatus").hidden = true;
  showSignIn();
  $("controlerror").textContent = text;
  /** @type {HTMLButtonElement} */ ($("controlbtn")).disabled = false;
}

/** @param {string} code @param {{ passcode: string, remember: boolean } | { hostKey: string } | { hostToken: string }} secret */
function connect(code, secret) {
  conn?.close();
  $("controlerror").textContent = "Connecting…";
  conn = createConnection(
    {
      WebSocket,
      url: location.origin.replace(/^http/, "ws") + "/api/ws",
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (h) => clearTimeout(h),
    },
    (msg) => onMessage(msg, code),
    onStatus,
  );
  conn.setHello({ t: "control", code, token: tabToken(), ...secret });
}

/** @param {any} msg @param {string} code */
function onMessage(msg, code) {
  if (msg.t === "welcome") {
    if (typeof msg.hostKey === "string" && msg.hostKey) saveHostKey(store, msg.hostKey);
    if (msg.hostToken) {
      sessionStorage.setItem(HOST_TOKEN, msg.hostToken);
      sessionStorage.setItem(HOST_CODE, code);
    }
    // Reconnects use the host token, so the passcode is sent only once.
    const hostToken = sessionStorage.getItem(HOST_TOKEN);
    if (hostToken) conn?.setHello({ t: "control", code, token: tabToken(), hostToken });
    passBox.value = "";
    inRoom = true;
    $("start").hidden = true;
    $("panel").hidden = false;
  } else if (msg.t === "view") {
    panel.setView(msg.view);
  } else if (msg.t === "result") {
    panel.setResult(msg);
  } else if (msg.t === "error") {
    if (inRoom && msg.reason !== "no-room" && msg.reason !== "not-host") return panel.setResult(msg);
    if (msg.reason === "no-room" || msg.reason === "not-host") {
      sessionStorage.removeItem(HOST_TOKEN);
      sessionStorage.removeItem(HOST_CODE);
    }
    // A key from another passcode, or older than a year: this device signs in again.
    if (msg.reason === "bad-host-key") forgetHostKey(store);
    showStart(msg.reason === "not-host" ? "Type the host passcode" : reasonText(msg.reason));
  }
}

/** @param {string} s */
function onStatus(s) {
  if (s === "ended") {
    sessionStorage.removeItem(HOST_TOKEN);
    sessionStorage.removeItem(HOST_CODE);
    return showStart("This room has closed");
  }
  if (!inRoom) return;
  $("netstatus").hidden = s === "open";
  $("netstatus").textContent = s === "open" ? "" : "Reconnecting…";
}

codeBox.addEventListener("input", () => {
  const clean = cleanCode(codeBox.value);
  if (clean !== codeBox.value) codeBox.value = clean;
  paintCode();
});
for (const type of ["focus", "blur"]) codeBox.addEventListener(type, paintCode);

$("controlform").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const code = cleanCode(codeBox.value);
  if (code.length !== 4) return void ($("controlerror").textContent = "The room code has 4 letters");
  const hostKey = readHostKey(store);
  if (!hostKey && !passBox.value) return void ($("controlerror").textContent = "Type the host passcode");
  /** @type {HTMLButtonElement} */ ($("controlbtn")).disabled = true;
  connect(code, hostKey ? { hostKey } : { passcode: passBox.value, remember: rememberBox.checked });
});

$("forget-link").addEventListener("click", (ev) => {
  ev.preventDefault();
  forgetHostKey(store);
  showSignIn();
  $("controlerror").textContent = "";
});

// Opened from the projector (or refreshed): use the host token when it belongs to this room.
{
  const fromLink = cleanCode(new URLSearchParams(location.search).get("code") ?? "");
  const storedCode = sessionStorage.getItem(HOST_CODE) ?? "";
  const hostToken = sessionStorage.getItem(HOST_TOKEN);
  const code = fromLink || storedCode;
  codeBox.value = code;
  if (code && hostToken && storedCode === code) connect(code, { hostToken });
}

showSignIn();
paintCode();

linking.then((result) => {
  document.body.dataset.link = result; // for the tests: the answer is in
  if (result === "linked") {
    showSignIn();
    $("controlerror").textContent = "";
  } else if (!inRoom) {
    $("controlerror").textContent = linkMessage(result); // "off" and "none" say nothing
  }
});
