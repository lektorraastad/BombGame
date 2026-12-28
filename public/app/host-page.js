// DOM wiring for the host screen: sign in and create a room, then show the projector full screen,
// with the host bar during and after a game and the control panel as an overlay on demand.
import { createConnection } from "./net.js";
import { createCountdown, URGENT_MS } from "./countdown.js";
import { createSound, createSoundDriver, nextLevel, readLevel, SOUND_DIR } from "./sound.js";
import { renderProjector } from "./render-projector.js";
import { tableMotionView, withoutTableWords } from "./render-groups.js";
import { reasonText } from "./render-player.js";
import { mountPanel } from "./panel-page.js";
import { themeOf, stageColour } from "./theme.js";
import { BOMB_CSS } from "./bomb.js";
import { createMotion } from "./motion.js";
import { finalNames } from "./render-circle.js";
import { fitNames } from "./fit-names.js";
import { finaleCues } from "./finale.js";
import { awardsShown } from "./render-results.js";
import { cleanCode, codeSlots, firstScreen, joinLink } from "./join-form.js";
import { safeStore, readHostKey, saveHostKey, forgetHostKey, readChoices, rememberChoices, createChoices, forgetPractice, readHintSeen, markHintSeen } from "./host-memory.js";
import { claimLink, linkSecretFrom } from "./host-link.js";
import { chooseCard, modeLine, createSetupLine, linkMessage } from "./host-cards.js";
import { createPlayers, loadBotWords } from "./demo-players.js";
import { rememberRoom, readLastRoom, forgetLastRoom, checkRoom, backLineHtml } from "./host-return.js";
import { renderBigWord, bigWordStays } from "./big-word.js";
import { renderHostBar, barShown, barFocusAfter, ignoreHeldKeys, barWords, hintStarts, hintVisible, END_CONFIRM_MS, stillArmed } from "./host-bar.js";

const HOST_TOKEN = "bomb.hostToken";
const HOST_CODE = "bomb.hostCode";
/** The demo room's computer players, and how long they take to answer. */
const DEMO_PLAYERS = 8;
/** A random id kept once per browser: a new demo closes this computer's earlier one. */
const DEMO_ID_STORE = "wordfire.demoId";
/** Set in this tab while its room is a demo, so a refresh can close it. */
const DEMO_FLAG = "bomb.demo";
/** The browser's storage, safe even when it is blocked. */
const store = safeStore(() => localStorage);

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** A token kept in sessionStorage for this tab. Never shown and never put in a URL. @param {string} key */
function tabToken(key) {
  let t = sessionStorage.getItem(key);
  if (!t) {
    t = crypto.randomUUID();
    sessionStorage.setItem(key, t);
  }
  return t;
}

const deps = () => ({
  WebSocket,
  url: location.origin.replace(/^http/, "ws") + "/api/ws",
  setTimeout: (/** @type {() => void} */ fn, /** @type {number} */ ms) => setTimeout(fn, ms),
  clearTimeout: (/** @type {any} */ h) => clearTimeout(h),
});

// The shared host link (/host#secret): first thing, so the secret leaves the address bar at once.
// The key it gives is kept like a remembered computer's; the secret itself is never kept.
/** How long the card waits, hidden, for the host link's answer. */
const LINK_WAIT_MS = 3000;
/** True once this visit's link made this computer remembered (it held no key before): the welcome shows. */
let justLinked = false;
/** The link is being checked: the host link card says so until the answer is in. */
const pageHash = /** @type {any} */ (window).__wordfireHash ?? location.hash; // host.html moved it out of the address bar
const linkPending = linkSecretFrom(pageHash) !== null;
const hadKey = readHostKey(store) !== null;
const linking = claimLink({
  hash: pageHash,
  replaceUrl: (url) => history.replaceState(null, "", url),
  path: location.pathname,
  store,
  // A connection of its own, closed as soon as it has answered.
  connect: (hello, onMessage) => {
    const c = createConnection(deps(), onMessage, () => {});
    c.setHello(hello);
    return c;
  },
});

/** @param {string} reason */
function createErrorText(reason) {
  if (reason === "no-passcode-set") {
    return "No host passcode is set. In Netlify, add the environment variable HOST_PASSCODE (Project configuration → Environment variables), then deploy again.";
  }
  return reasonText(reason);
}

// The bomb's styles, once, before anything draws a bomb (the sign-in page's example is the first).
// They live in bomb.js so a new bomb design is one file.
{
  const style = document.createElement("style");
  style.textContent = BOMB_CSS;
  document.head.append(style);
}

/** @type {ReturnType<typeof createConnection> | null} */ let conn = null;
/** @type {any} */ let view = null;
let code = "";
let hosting = false;
const countdown = createCountdown(() => Date.now());
const motion = createMotion(() => Date.now());
/**
 * Groups' circles: one motion tracker and one countdown per table id, while the projector shows the
 * circles (each circle's arrow, fuse, explosion and correct word). Emptied when they are gone.
 * @type {Map<number, { motion: ReturnType<typeof createMotion>, countdown: ReturnType<typeof createCountdown> }>}
 */
const tableMotions = new Map();
/** The phase of the last view, so a circle seen straight after the lobby swings its first arrow in. @type {string | null} */
let lastPhase = null;

/**
 * Feeds each shown circle's own tracker (render-groups.js tableMotionView). A circle seen for the
 * first time straight after the lobby (or the results) starts as Classic's does: its first arrow
 * swings in, and nobody pops in. After a reload it starts still. @param {any} v
 */
function feedTables(v) {
  if (!Array.isArray(v.tables)) return void tableMotions.clear();
  const ids = new Set();
  for (const t of v.tables) {
    const id = Number(t?.id);
    if (!Number.isFinite(id)) continue;
    ids.add(id);
    let tm = tableMotions.get(id);
    if (!tm) {
      tm = { motion: createMotion(() => Date.now()), countdown: createCountdown(() => Date.now()) };
      if (lastPhase === "lobby" || lastPhase === "results") tm.motion.view({ phase: lastPhase, players: v.players });
      tableMotions.set(id, tm);
    }
    const sub = tableMotionView(v, t);
    tm.motion.view(sub);
    tm.countdown.update(sub);
  }
  for (const id of [...tableMotions.keys()]) if (!ids.has(id)) tableMotions.delete(id);
}
// The recorded sounds (public/sounds/) are fetched as the page opens, so they are ready long before
// the first student joins or the teacher presses Start; each is decoded on the first click.
const sound = createSound(
  () => new (window.AudioContext ?? /** @type {any} */ (window).webkitAudioContext)(),
  undefined,
  (file) => fetch(SOUND_DIR + file).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))),
);
const sounds = createSoundDriver(sound, () => Date.now());

// ---- the sign-in card: the join page's look, with the passcode or a remembered computer ----

const passBox = /** @type {HTMLInputElement} */ ($("passcode"));
const rememberBox = /** @type {HTMLInputElement} */ ($("remember"));
/** Practice room (not counted): never remembered. */
const practiceBox = /** @type {HTMLInputElement} */ ($("practice"));
// The Practice room tick is never remembered: it starts unticked, and the old stored value goes.
practiceBox.checked = false;
forgetPractice(store);
const rejoinCode = /** @type {HTMLInputElement} */ ($("rejoincode"));
const rejoinPass = /** @type {HTMLInputElement} */ ($("rejoinpass"));
/** The reconnect form's own Remember me: Create a room's box is hidden while this form is open. */
const rejoinRemember = /** @type {HTMLInputElement} */ ($("rejoinremember"));

/** Which start-page form sent the last hello, so its error shows under it. @type {"create" | "rejoin"} */
let startForm = "create";

/** What the start page shows: which card, and its parts. */
let passcodeOpen = false;
let rejoinOpen = false;
let stepsOpen = false;
/** This computer's last room, still running (from the check on load): the back card shows. @type {{ code: string, students: number } | null} */
let backRoom = null;
/** The next view after a welcome says whether this room is a demo, and so whether it is remembered. */
let rememberPending = false;
/** The Create card's Mode, Setup and theme: this computer's last ones, or Classic and Normal. */
let choices = createChoices(readChoices(store));

const CARDS = ["welcome", "create", "link-needed", "rejoin", "back"];
/** @type {Record<string, string>} */
const CARD_IDS = { welcome: "card-welcome", create: "card-create", "link-needed": "card-link", rejoin: "card-rejoin", back: "card-back" };
const LEFT_LINE = "Open this page on the screen the class can see.";
const WELCOME_LINE = "A word game for English lessons. Students play on their laptops, and you run it from the big screen.";
// The students' drawing and sentence, drawn once, with the teachers' own line under it (render() changes its text).
$("first-show").innerHTML = firstScreen(LEFT_LINE);

/** Shows the one card for this computer's state, with the Create card's choices painted. */
function render() {
  const remembered = readHostKey(store) !== null;
  const card = chooseCard({ hasKey: remembered, justLinked, passcodeOpen, rejoinOpen, stepsOpen, back: backRoom !== null });
  for (const name of CARDS) $(CARD_IDS[name]).hidden = name !== card;
  $("join-line").textContent = card === "welcome" ? WELCOME_LINE : LEFT_LINE;
  // "You're in" is only true right after the host link; reached from "How a lesson works" it is just the steps.
  $("welcome-title").textContent = justLinked ? "You're in" : "How a lesson works";
  $("welcome-tick").style.display = justLinked ? "" : "none";
  $("welcome-note").hidden = !justLinked;
  $("signin-first").hidden = remembered;
  $("signin-back").hidden = !remembered;
  $("rejoinpass-row").hidden = remembered;
  for (const b of document.querySelectorAll("[data-create-mode]")) b.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (b).dataset.createMode === choices.mode));
  for (const b of document.querySelectorAll("[data-create-preset]")) b.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (b).dataset.createPreset === choices.preset));
  if (backRoom) {
    $("back-line").innerHTML = backLineHtml(backRoom.code, backRoom.students);
    $("back-btn").textContent = `Back to room ${backRoom.code}`;
  }
  $("mode-line").textContent = modeLine(choices.mode);
  $("setup-line").textContent = createSetupLine(choices.mode, choices.preset);
}

/** Shows the text under the start card's button, or under the host link card when that is the card. @param {string} text */
function setStartError(text) {
  $("createerror").textContent = text;
  $("linkerror").textContent = text;
}

/** Opens or closes the reconnect card, in place of the others. @param {boolean} open */
function showRejoin(open) {
  rejoinOpen = open;
  render();
  if (open) rejoinCode.focus();
  paintCode();
}

/** Draws the room code's four slots under the see-through code box. */
function paintCode() {
  $("rejoin-slots").innerHTML = codeSlots(rejoinCode.value, document.activeElement === rejoinCode);
}

/** How long Copy link says "Copied". */
const COPIED_MS = 2000;
// Copy link on the waiting screen: "Copied" for a moment, or the link in a box when the clipboard refuses.
// Both belong to one room: showStart() clears them when the room ends.
let linkCopied = false;
let linkFallbackOpen = false;
/** @type {any} */ let linkTimer = null;

// The waiting screen's name box (a click on a seat): which seat, whether Remove is armed, the error
// line, and the typed text and cursor, which a redraw would otherwise lose. A name box lives only in
// the lobby of the room being hosted: showStart() and every view without its student close it.
/** @type {{ pid: string, armed: boolean, error: string } | null} */ let nameBox = null;
/** @type {string | null} */ let nameText = null;
let nameSel = [0, 0];
let nameFocus = false;
let renamePending = false;
/** @type {any} */ let nameTimer = null;
/** How long Remove says "Really remove?" (as the control window's Kick). */
const KICK_CONFIRM_MS = 3000;

/** Shut the name box. @param {boolean} [refocus] give the focus back to its seat (for the keyboard) */
function closeNameBox(refocus = false) {
  const pid = nameBox?.pid;
  if (nameTimer !== null) clearTimeout(nameTimer);
  nameTimer = null;
  nameBox = null;
  nameText = null;
  nameFocus = false;
  renamePending = false;
  if (!view) return;
  draw();
  if (refocus && pid) /** @type {HTMLElement | null} */ ($("projector").querySelector(`[data-seat="${CSS.escape(pid)}"]`))?.focus();
}

/** @param {string} text */
function showStart(text) {
  nameBox = null;
  nameText = null;
  nameFocus = false;
  renamePending = false;
  if (nameTimer !== null) clearTimeout(nameTimer);
  nameTimer = null;
  if (linkTimer !== null) clearTimeout(linkTimer);
  linkTimer = null;
  linkCopied = false;
  linkFallbackOpen = false;
  clearCopyWords();
  closeBigWord();
  hosting = false;
  demoBusy = false;
  view = null;
  closeOverlay();
  document.documentElement.dataset.theme = "workshop";
  document.body.classList.remove("bar-shown");
  $("hostbar").innerHTML = "";
  barHtml = "";
  $("start").hidden = false;
  $("projector").hidden = true;
  $("netstatus").hidden = true;
  render();
  setStartError(startForm === "create" ? text : "");
  $("rejoinerror").textContent = startForm === "rejoin" ? text : "";
  /** @type {HTMLButtonElement} */ ($("createbtn")).disabled = false;
  /** @type {HTMLButtonElement} */ ($("rejoinbtn")).disabled = false;
  /** @type {HTMLButtonElement} */ ($("back-btn")).disabled = false;
}

/** Forget the room this tab was hosting, here and in this computer's memory. */
function forgetRoom() {
  if (code) forgetLastRoom(store, code);
  backRoom = null;
  rememberPending = false;
  sessionStorage.removeItem(HOST_TOKEN);
  sessionStorage.removeItem(HOST_CODE);
  sessionStorage.removeItem(DEMO_FLAG);
  demoBusy = false;
  demoClosing = false;
  players?.stop();
  players = null;
  conn?.close();
  conn = null;
}

/** @param {object} hello */
function connect(hello) {
  conn?.close();
  conn = createConnection(deps(), onMessage, onStatus);
  conn.setHello(hello);
}

/**
 * How this computer proves it may host: its remembered key, or the passcode typed (and whether to
 * remember the computer, from the tick box beside it). Null when the passcode box is empty.
 * @param {string} passcode
 * @param {boolean} remember
 */
function credentials(passcode, remember) {
  const hostKey = readHostKey(store);
  if (hostKey) return { hostKey };
  if (!passcode) return null;
  return { passcode, remember };
}

$("createform").addEventListener("submit", (ev) => {
  ev.preventDefault();
  startForm = "create";
  const cred = credentials(passBox.value, rememberBox.checked);
  if (!cred) return void setStartError("Type the host passcode");
  setStartError("Connecting…");
  /** @type {HTMLButtonElement} */ ($("createbtn")).disabled = true;
  // A practice room's games are never counted (set once, when the room is made).
  const practice = practiceBox.checked ? { practice: true } : {};
  connect({ t: "create", token: tabToken("bomb.token"), ...cred, ...practice, settings: { ...choices } });
});

// ---- the demo: a practice room with computer players that live in this tab ----

/** @type {ReturnType<typeof createPlayers> | null} */
let players = null;
/** A demo is being made (words loading, or waiting for the room): a second click does nothing. */
let demoBusy = false;
/** The page reloaded into a demo: it closes the room as soon as it is back in it. */
let demoClosing = false;

/** This browser's demo id, made once. */
function demoId() {
  let id = store.getItem(DEMO_ID_STORE);
  if (!id) {
    id = crypto.randomUUID();
    store.setItem(DEMO_ID_STORE, id);
  }
  return id;
}

/** "Try the demo", from the welcome or the Create card: the Mode and Setup chosen there are not used. */
async function startDemo() {
  if (demoBusy) return;
  startForm = "create";
  const cred = credentials(passBox.value, rememberBox.checked);
  justLinked = false;
  stepsOpen = false; // a card with a message line shows: the Create card, or the passcode box
  /** @type {HTMLDetailsElement} */ ($("steps")).open = false;
  render();
  if (!cred) return void setStartError("Type the host passcode");
  demoBusy = true;
  setStartError("Starting the demo…");
  /** @type {string[]} */
  let words;
  try {
    words = await loadBotWords(fetch);
  } catch {
    demoBusy = false;
    return void setStartError("Couldn't start the demo. Refresh the page and try again.");
  }
  demoWords = words;
  connect({ t: "create", token: tabToken("bomb.token"), ...cred, demo: true, demoId: demoId() });
}
/** @type {string[]} */
let demoWords = [];

let playersStarting = false;

/** The eight players join once the room exists; a reconnect finds them already there. */
async function startPlayers() {
  if (players || playersStarting) return;
  if (demoWords.length === 0) {
    // A demo reattached by Reconnect: this page has not loaded the words yet.
    playersStarting = true;
    try {
      demoWords = await loadBotWords(fetch);
    } catch {
      return;
    } finally {
      playersStarting = false;
    }
    if (players || !hosting) return;
  }
  players = createPlayers({
    WebSocket,
    url: location.origin.replace(/^http/, "ws") + "/api/ws",
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h),
    random: Math.random,
    words: demoWords,
  });
  players.start(code, DEMO_PLAYERS, "normal", () => {});
}

/** Leave the demo: the server closes the room, the players go, and the Create card shows. */
function leaveDemo() {
  send({ t: "cmd", cmd: "closeDemo" });
  forgetRoom();
  showStart("");
}

$("welcome-demo").addEventListener("click", () => void startDemo());
onLink("create-demo", () => void startDemo());

// "Back to room": this computer's last room, found still running when the page loaded. The host
// token goes back into this tab, as if the tab had never closed.
/** The back card's host token (never shown). */
let backToken = "";
$("back-btn").addEventListener("click", () => {
  if (!backRoom || !backToken) return;
  startForm = "create";
  code = backRoom.code;
  sessionStorage.setItem(HOST_CODE, code);
  sessionStorage.setItem(HOST_TOKEN, backToken);
  /** @type {HTMLButtonElement} */ ($("back-btn")).disabled = true;
  // If the room has closed after all, the Create card says so, with the passcode box on a computer
  // that isn't remembered (as for a reloaded passcode room).
  if (readHostKey(store) === null) passcodeOpen = true;
  connect({ t: "host", code, token: tabToken("bomb.token"), hostToken: backToken });
});
onLink("back-new", () => {
  // The old room runs on until it idles out; this visit just stops offering it.
  backRoom = null;
  if (readHostKey(store) === null) passcodeOpen = true; // a room made with the passcode: its box shows
  render();
  /** @type {HTMLElement} */ ($("createbtn")).focus();
});

// A projector tab that was closed or crashed: reattach to the running room with its code and the
// passcode (or the remembered key).
rejoinCode.addEventListener("input", () => {
  const clean = cleanCode(rejoinCode.value);
  if (clean !== rejoinCode.value) rejoinCode.value = clean;
  paintCode();
});
for (const type of ["focus", "blur"]) rejoinCode.addEventListener(type, paintCode);
$("rejoinform").addEventListener("submit", (ev) => {
  ev.preventDefault();
  startForm = "rejoin";
  const roomCode = cleanCode(rejoinCode.value);
  if (roomCode.length !== 4) return void ($("rejoinerror").textContent = "The room code has 4 letters");
  const cred = credentials(rejoinPass.value, rejoinRemember.checked);
  if (!cred) return void ($("rejoinerror").textContent = "Type the host passcode");
  $("rejoinerror").textContent = "Connecting…";
  /** @type {HTMLButtonElement} */ ($("rejoinbtn")).disabled = true;
  connect({ t: "host", code: roomCode, token: tabToken("bomb.token"), ...cred });
});

/** Link clicks on the cards: they change what shows, never reload the page. @param {string} id @param {() => void} fn */
function onLink(id, fn) {
  $(id).addEventListener("click", (ev) => {
    ev.preventDefault();
    fn();
  });
}
onLink("reconnect-link", () => showRejoin(true));
onLink("reconnect-link-3", () => showRejoin(true));
onLink("rejoin-back", () => showRejoin(false));
onLink("havepass", () => {
  passcodeOpen = true;
  setStartError("");
  render();
  passBox.focus();
});
onLink("create-steps", () => {
  stepsOpen = true;
  /** @type {HTMLDetailsElement} */ ($("steps")).open = true;
  render();
});
/** Forget this computer: its key goes, and the host link card shows. */
function forgetComputer() {
  forgetHostKey(store);
  forgetLastRoom(store); // and its last room: Back to room would need nothing typed either
  justLinked = false;
  stepsOpen = false;
  /** @type {HTMLDetailsElement} */ ($("steps")).open = false;
  passcodeOpen = false;
  render();
  setStartError("");
  $("rejoinerror").textContent = "";
}
onLink("forget-link", forgetComputer);
onLink("welcome-forget", forgetComputer);
// "Create a room" on the welcome only swaps the card for the Create screen: it creates nothing yet.
$("welcome-create").addEventListener("click", () => {
  justLinked = false;
  stepsOpen = false;
  /** @type {HTMLDetailsElement} */ ($("steps")).open = false;
  render();
  /** @type {HTMLElement} */ ($("createbtn")).focus();
});
// Mode and Setup on the Create card.
$("card-create").addEventListener("click", (ev) => {
  const el = /** @type {HTMLElement} */ (ev.target).closest("button");
  if (!el) return;
  const mode = el.dataset.createMode;
  const preset = el.dataset.createPreset;
  if (mode === "classic" || mode === "random" || mode === "groups" || mode === "everyone") choices = { ...choices, mode };
  else if (preset === "gentle" || preset === "normal" || preset === "fast") choices = { ...choices, preset };
  else return;
  render();
});

/** @param {any} msg */
function onMessage(msg) {
  if (msg.t === "welcome") {
    code = msg.code;
    if (demoClosing) {
      // A refresh of a demo: the computer players were in the old page, so the room is closed.
      demoClosing = false;
      conn?.send({ t: "cmd", cmd: "closeDemo" });
      forgetRoom();
      return showStart("");
    }
    if (typeof msg.hostKey === "string" && msg.hostKey) saveHostKey(store, msg.hostKey);
    if (msg.hostToken) {
      sessionStorage.setItem(HOST_TOKEN, msg.hostToken);
      sessionStorage.setItem(HOST_CODE, msg.code);
    }
    rememberPending = true; // the next view says whether it is a demo
    // From now on a reconnect rejoins this room; it never creates another one.
    conn?.setHello({ t: "host", code, token: tabToken("bomb.token"), hostToken: sessionStorage.getItem(HOST_TOKEN) ?? "" });
    passBox.value = "";
    rejoinPass.value = "";
    hosting = true;
    demoBusy = false;
    $("start").hidden = true;
    $("projector").hidden = false;
  } else if (msg.t === "view") {
    view = msg.view;
    if (rememberPending) {
      // This computer's last room, for Back to room after the tab closes. A demo is never remembered,
      // and never forgets a real room another tab remembered.
      rememberPending = false;
      const hostToken = sessionStorage.getItem(HOST_TOKEN);
      if (view.demo !== true && hostToken) rememberRoom(store, { code, hostToken }, Date.now());
    }
    if (view.demo === true) {
      if (sessionStorage.getItem(DEMO_FLAG) === null) sessionStorage.setItem(DEMO_FLAG, "1");
      void startPlayers();
    }
    if (view.phase === "lobby") lobbyChoices(view);
    // The box shuts when its student has left, or the game has started.
    if (nameBox && (view.phase !== "lobby" || !(Array.isArray(view.players) ? view.players : []).some((/** @type {any} */ p) => p.id === nameBox?.pid))) closeNameBox();
    document.documentElement.dataset.theme = themeOf(view);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", stageColour(themeOf(view)));
    countdown.update(view);
    motion.view(withoutTableWords(view));
    feedTables(view);
    lastPhase = view.phase;
    sounds.view(view);
    if (view.phase !== "playing" && view.phase !== "paused") disarmEnd();
    draw();
  } else if (msg.t === "result") {
    // Only the answer to a rename from the name box matters here (the game bar and the lobby corners need none).
    if (!renamePending || !nameBox) return;
    renamePending = false;
    if (msg.ok) return closeNameBox(true);
    nameBox = { ...nameBox, error: NAME_REFUSED };
    draw();
  } else if (msg.t === "error") {
    // While hosting, only a closed room ends the page; anything else (such as "already-running")
    // changes nothing.
    if (hosting && msg.reason !== "no-room" && msg.reason !== "not-host") return;
    forgetRoom();
    if (msg.reason === "bad-host-key") {
      // A key from another passcode, or older than a year: this computer signs in again.
      forgetHostKey(store);
      rejoinOpen = false;
      passcodeOpen = false;
      showStart("");
      // The host link card's own line (showStart only fills the Create card's error).
      return void ($("linkerror").textContent = "This computer's host link has stopped working. Ask for the new one.");
    }
    if (!hosting && startForm === "rejoin" && msg.reason === "no-room") return showStart("No running room has that code. Check the code, or create a new room.");
    showStart(hosting || msg.reason === "no-room" ? "That room has closed. Create a new one." : createErrorText(msg.reason));
  }
}

/**
 * Every lobby view keeps the remembered mode, setup and theme up to date. (A new room already
 * has them: they travel with Create.)
 * @param {any} v
 */
function lobbyChoices(v) {
  // A demo always starts Classic and Normal and never changes what this computer remembers.
  if (v.setup && v.demo !== true) rememberChoices(store, v.setup, themeOf(v));
}

/** @param {string} s */
function onStatus(s) {
  if (s === "ended") {
    forgetRoom();
    return showStart("The room closed after 30 minutes without activity. Create a new one.");
  }
  if (!hosting) return;
  $("netstatus").hidden = s === "open";
  $("netstatus").textContent = s === "open" ? "" : "Reconnecting…";
}

/** The circle's shape on screen (width / height), measured after each draw, so the arrow points at the seat. */
let ringAspect = 1;

/** Whether the results were already on screen at the last draw: the finale's sound starts once as they appear. */
let resultsDrawn = false;

/** The mouse is over the lobby's bomb (the Start button), or it has the focus: its fuse lights. */
let lobbyHover = false;
/** When lobbyHover last turned on (the Start bomb grows from it), or null. @type {number | null} */
let lobbyHoverAt = null;
let pointerOnBomb = false;
let focusOnBomb = false;

/** A draw is replacing the projector: the focus events that causes are not the host's. */
let painting = false;

/**
 * Where the focus is among the projector's buttons (Start and the lobby corners), as a selector, so a
 * draw can give it back to the new button: otherwise each redraw drops the keyboard focus to the page.
 */
function focusedButton() {
  const act = document.activeElement;
  if (!(act instanceof HTMLElement) || !$("projector").contains(act)) return null;
  for (const attr of ["data-mode", "data-preset"]) {
    const v = act.getAttribute(attr);
    if (v !== null) return `[${attr}="${CSS.escape(v)}"]`;
  }
  if (act.hasAttribute("data-link-fallback")) return "[data-link-fallback]";
  const seat = act.getAttribute("data-seat");
  if (seat !== null) return `[data-seat="${CSS.escape(seat)}"]`;
  for (const attr of ["data-start", "data-more", "data-sound", "data-copy-link", "data-demo-join", "data-demo-leave", "data-name-save", "data-name-remove", "data-name-close"]) if (act.hasAttribute(attr)) return `[${attr}]`;
  return null;
}

/**
 * Each shown circle's bomb and correct word, from its own tracker; nothing without circles.
 * @param {any} shown
 */
function tableBombs(shown) {
  if (!Array.isArray(shown.tables)) return {};
  const bombs = new Map();
  const words = new Map();
  for (const t of shown.tables) {
    const id = Number(t?.id);
    const tm = tableMotions.get(id);
    if (!tm) continue;
    const lit = shown.phase === "playing" && !shown.paused && typeof t.startsInMs !== "number"; // unlit till the bell
    bombs.set(id, tm.motion.bombState(tm.countdown.remainingMs(), lit));
    words.set(id, tm.motion.word());
  }
  return { bombs, words };
}

function draw(again = true) {
  if (!view || !hosting) return;
  // For a moment after the last explosion the circle stays up (motion.heldView), then the results show.
  const shown = motion.heldView(view);
  const countdownMs = countdown.remainingMs();
  const bomb = motion.bombState(countdownMs, shown.phase === "playing" && !shown.paused && typeof shown.startsInMs !== "number"); // unlit till the bell
  if (!lobbyHover) lobbyHoverAt = null;
  else if (lobbyHoverAt === null) lobbyHoverAt = Date.now();
  const ui = {
    countdownMs, site: location.host, bomb, popElapsed: motion.popElapsed, ringAspect,
    word: motion.word(), refused: motion.refused(), hearts: motion.hearts(), heartUps: motion.heartUps(), sparks: motion.sparks(), win: motion.win(),
    suddenAnnounce: motion.suddenAnnounce(), finalAnnounce: motion.finalAnnounce(),
    finale: motion.finale(),
    examples: motion.examplesShown(shown) ? shown.examples : null,
    examplesPrompt: motion.examplesShown(shown) ? shown.examplesPrompt ?? null : null,
    examplesMs: motion.examplesElapsed(),
    lobbyHover, lobbyHoverMs: lobbyHoverAt === null ? undefined : Date.now() - lobbyHoverAt, soundText: SOUND_TEXT[soundLevel],
    nameBox,
    ...tableBombs(shown),
    linkCopied, linkFallback: linkFallbackOpen && view.code ? joinLink(location.origin, String(view.code)) : null,
  };
  /** @param {number | undefined} maxWords */
  const paint = (maxWords) => void ($("projector").innerHTML = renderProjector(shown, { ...ui, maxWords }));
  // The name box's text box: keep its text, cursor and focus (a view or an animation can redraw while the host types).
  const nameIn = /** @type {HTMLInputElement | null} */ ($("projector").querySelector("[data-name-input]"));
  // Only the text of this seat's own box: after a press on another seat the old box's input is not read.
  if (nameIn && nameBox && nameIn.dataset.namePid === nameBox.pid) {
    nameText = nameIn.value;
    nameSel = [nameIn.selectionStart ?? nameIn.value.length, nameIn.selectionEnd ?? nameIn.value.length];
    nameFocus = document.activeElement === nameIn;
  }
  const keep = nameFocus ? null : focusedButton();
  // A keyboard focus is shown on the new button too (its ring); a clicked button's is not.
  const keepRing = keep !== null && document.activeElement?.matches(":focus-visible") === true;
  const wasPainting = painting;
  painting = true;
  try {
    paint(wallFit.maxWords);
    if (shown.phase === "results" && shown.results?.step === "words") fitWall(paint, Array.isArray(shown.results.words) ? shown.results.words : []);
    fitNames($("projector"));
    const input = /** @type {HTMLInputElement | null} */ ($("projector").querySelector("[data-name-input]"));
    if (input && nameBox) {
      if (nameText !== null) input.value = nameText;
      if (nameFocus) {
        input.focus();
        if (nameText === null) input.select();
        else input.setSelectionRange(nameSel[0], nameSel[1]);
      }
    }
    if (keep) /** @type {HTMLElement | null} */ ($("projector").querySelector(keep))?.focus(/** @type {any} */ ({ focusVisible: keepRing }));
    if (keep === "[data-link-fallback]") /** @type {HTMLInputElement | null} */ ($("projector").querySelector(keep))?.select();
  } finally {
    painting = wasPainting;
  }
  // The Start button may be gone or greyed now (a student left): then the focus is not on it any more.
  focusOnBomb = keep === "[data-start]" && onBomb(document.activeElement);
  lobbyHover = pointerOnBomb || focusOnBomb;
  if (bigWord !== null && !bigWordStays(shown, bigWord)) closeBigWord();
  drawBar(shown);
  // A new screen or window size can change the oval's shape: then draw once more with the real one.
  const box = document.querySelector("#projector .circle")?.getBoundingClientRect();
  if (box && box.width > 0 && box.height > 0 && Math.abs(box.width / box.height - ringAspect) > 0.005) {
    ringAspect = box.width / box.height;
    if (again) draw(false);
  }
  // The finale's sound, as the results appear after a win (never after a refresh: then there is no
  // finale clock), timed with the ring's real shape, so the chimes meet the drawn places.
  const onResults = shown.phase === "results";
  const finale = motion.finale();
  if (onResults && !resultsDrawn && finale) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    sounds.finaleShown(finaleCues(shown, ringAspect, awardsShown(shown.results)), reduced, finale.elapsedMs / 1000);
  } else if (onResults && !resultsDrawn && !(shown.results?.places?.length > 0) && awardsShown(shown.results) > 0) {
    // No finale (no places): the award cards come in at once, with one card sound.
    sounds.cardsShown();
  }
  resultsDrawn = onResults;
}

// ---- the lobby: Start is the bomb; Mode, Setup, More settings and Sound in the corners ----

/** @param {object} msg */
const send = (msg) => conn?.send(msg) ?? false;

$("projector").addEventListener("click", (ev) => {
  // A word on "Words we played" shows big (big-word.js), in this browser only.
  const word = /** @type {HTMLElement} */ (ev.target).closest("[data-word]");
  if (word instanceof HTMLElement && view && word.dataset.word) return openBigWord(word.dataset.word);
  const el = /** @type {HTMLElement} */ (ev.target).closest("button");
  if (!el || !view) return;
  if (ev.detail > 0 && el.matches("[data-name-save], [data-name-remove], [data-name-close]")) return; // done on the press
  if (el.hasAttribute("data-demo-join")) return void window.open(joinLink(location.origin, code), "_blank");
  if (el.hasAttribute("data-demo-leave")) return leaveDemo();
  if (el.matches("[data-start]")) {
    if (el.matches(":disabled")) return;
    if (view.setup && view.demo !== true) rememberChoices(store, view.setup, themeOf(view));
    return void send({ t: "cmd", cmd: "start" });
  }
  const mode = el.dataset.mode;
  if (mode) return void send({ t: "cmd", cmd: "settings", settings: { mode } });
  const preset = el.dataset.preset;
  if (preset) return void send({ t: "cmd", cmd: "settings", settings: { preset } });
  if (el.hasAttribute("data-more")) return openOverlay();
  if (el.hasAttribute("data-sound")) return cycleSound();
  if (el.hasAttribute("data-copy-link")) return copyLink();
  if (el.hasAttribute("data-name-save")) return saveName();
  if (el.hasAttribute("data-name-remove")) return removeName();
  if (el.hasAttribute("data-name-close")) return closeNameBox(true);
});

// ---- the waiting screen's name box: click a name to rename or remove it ----

const NAME_REFUSED = "That name isn't allowed.";

/** Open the box at a seat: the press itself opens it, so a redraw between press and release can't lose the click. @param {string} pid */
function openNameBox(pid) {
  if (!view || view.phase !== "lobby") return;
  if (nameTimer !== null) clearTimeout(nameTimer);
  nameTimer = null;
  renamePending = false;
  nameBox = { pid, armed: false, error: "" };
  nameText = null;
  nameFocus = true;
  draw();
}

function saveName() {
  if (!nameBox) return;
  const input = /** @type {HTMLInputElement | null} */ ($("projector").querySelector("[data-name-input]"));
  const nickname = (input?.value ?? nameText ?? "").trim();
  if (!nickname) {
    nameBox = { ...nameBox, error: NAME_REFUSED };
    return draw();
  }
  renamePending = send({ t: "cmd", cmd: "rename", pid: nameBox.pid, nickname });
}

/** Remove: the first click asks again, a second within 3 seconds removes the student. */
function removeName() {
  if (!nameBox) return;
  if (nameTimer !== null) clearTimeout(nameTimer);
  nameTimer = null;
  if (nameBox.armed) {
    send({ t: "cmd", cmd: "kick", pid: nameBox.pid });
    return closeNameBox();
  }
  nameBox = { ...nameBox, armed: true };
  nameTimer = setTimeout(() => {
    nameTimer = null;
    if (nameBox) nameBox = { ...nameBox, armed: false };
    draw();
  }, KICK_CONFIRM_MS);
  draw();
}

$("projector").addEventListener("pointerdown", (ev) => {
  if (ev.button !== 0) return;
  // The box's buttons act on the press too (a redraw between press and release would lose the click);
  // the click that follows a mouse press (detail > 0) is then skipped. A keyboard click (detail 0) still works.
  const act = /** @type {HTMLElement} */ (ev.target).closest("[data-name-save], [data-name-remove], [data-name-close]");
  if (act) {
    ev.preventDefault();
    return act.hasAttribute("data-name-save") ? saveName() : act.hasAttribute("data-name-remove") ? removeName() : closeNameBox(true);
  }
  const seat = /** @type {HTMLElement} */ (ev.target).closest("[data-seat]");
  if (!(seat instanceof HTMLElement) || !seat.dataset.seat) return;
  // The press opens the box; the rest of this press (focus, click) must not undo it.
  ev.preventDefault();
  openNameBox(seat.dataset.seat);
});
$("projector").addEventListener("keydown", (ev) => {
  const t = /** @type {HTMLElement} */ (ev.target);
  if (t.hasAttribute("data-seat") && (ev.key === "Enter" || ev.key === " ")) {
    ev.preventDefault();
    return openNameBox(t.dataset.seat ?? "");
  }
  if (!nameBox) return;
  if (ev.key === "Escape") {
    ev.preventDefault();
    ev.stopPropagation();
    return closeNameBox(true);
  }
  if (ev.key === "Enter" && t.hasAttribute("data-name-input")) {
    ev.preventDefault();
    saveName();
  }
});
$("projector").addEventListener("input", (ev) => {
  const t = /** @type {HTMLInputElement} */ (ev.target);
  if (t.hasAttribute?.("data-name-input")) nameText = t.value;
});

/** Copy link: "Copied" for a moment, or the link in a box when the clipboard refuses (as Copy words). */
function copyLink() {
  if (!view) return;
  const link = joinLink(location.origin, String(view.code ?? ""));
  const refused = () => {
    linkFallbackOpen = true;
    draw();
    const box = /** @type {HTMLInputElement | null} */ ($("projector").querySelector("[data-link-fallback]"));
    box?.focus();
    box?.select();
  };
  const clip = navigator.clipboard;
  if (!clip || typeof clip.writeText !== "function") return refused();
  clip.writeText(link).then(() => {
    linkCopied = true;
    linkFallbackOpen = false;
    if (linkTimer !== null) clearTimeout(linkTimer);
    linkTimer = setTimeout(() => {
      linkTimer = null;
      linkCopied = false;
      draw();
    }, COPIED_MS);
    draw();
  }, refused);
}

/** Redraws when the mouse or the focus moves on or off the bomb. */
function updateLobbyHover() {
  const on = pointerOnBomb || focusOnBomb;
  if (on === lobbyHover) return;
  lobbyHover = on;
  draw();
}
/** @param {EventTarget | null} t */
function onBomb(t) {
  return t instanceof Element && t.closest(".bomb-start") !== null;
}
$("projector").addEventListener("pointerover", (ev) => {
  pointerOnBomb = onBomb(ev.target);
  updateLobbyHover();
});
$("projector").addEventListener("pointerout", (ev) => {
  if (onBomb(ev.relatedTarget)) return;
  pointerOnBomb = false;
  updateLobbyHover();
});
// A draw replaces the focused button and gives the focus to the new one: those events are skipped.
$("projector").addEventListener("focusin", (ev) => {
  if (painting) return;
  focusOnBomb = onBomb(ev.target);
  updateLobbyHover();
});
$("projector").addEventListener("focusout", (ev) => {
  if (painting) return;
  focusOnBomb = onBomb(ev.relatedTarget);
  updateLobbyHover();
});

// ---- the host bar: at the bottom during a game, at the top after it; it hides when the mouse rests ----

/** When the mouse last moved (or a key or button was pressed) on this page. */
let movedAt = Date.now();
/** End game was clicked once: the next click ends it. */
let endArmed = false;
/** @type {any} */ let endTimer = null;
/** End game was sent from this bar, until the results show: the focus then goes on to Play again. */
let endedHere = false;

function disarmEnd() {
  if (endTimer !== null) clearTimeout(endTimer);
  endTimer = null;
  endArmed = false;
}

/** Sudden death was clicked once: the next click starts it (it can't be undone). */
let sdArmed = false;
/** Which button was armed: "ready" (Sudden death) or "final" (Start the final now). @type {string | null} */
let sdKind = null;
/** @type {any} */ let sdTimer = null;

function disarmSudden() {
  if (sdTimer !== null) clearTimeout(sdTimer);
  sdTimer = null;
  sdArmed = false;
}

/** The bar's HTML as last rendered (not read back from the page, which spells it differently). */
let barHtml = "";

// Copy words on the results bar: "Copied" for a moment, or the words in a box under the bar when the
// clipboard refuses. Both belong to one results screen: drawBar clears them when the results end.
let wordsCopied = false;
let barCopyFallback = false;
/** @type {any} */ let wordsTimer = null;

function clearCopyWords() {
  if (wordsTimer !== null) clearTimeout(wordsTimer);
  wordsTimer = null;
  wordsCopied = false;
  barCopyFallback = false;
}

/** Copy the wall's words, one per line, exactly what the control panel copies. Nothing is stored. */
function copyWords() {
  const words = barWords(view);
  if (!words.length) return;
  const refused = () => {
    barCopyFallback = true;
    draw();
    const box = /** @type {HTMLTextAreaElement | null} */ ($("hostbar").querySelector("[data-bar-copy-fallback]"));
    box?.focus();
    box?.select();
  };
  const clip = navigator.clipboard;
  if (!clip || typeof clip.writeText !== "function") return refused();
  clip.writeText(words.join("\n")).then(() => {
    wordsCopied = true;
    barCopyFallback = false;
    if (wordsTimer !== null) clearTimeout(wordsTimer);
    wordsTimer = setTimeout(() => {
      wordsTimer = null;
      wordsCopied = false;
      draw();
    }, COPIED_MS);
    draw();
  }, refused);
}

// The box closes with the next click outside it (and outside Copy words, which opened it).
document.addEventListener("pointerdown", (ev) => {
  if (!barCopyFallback) return;
  const t = ev.target instanceof Element ? ev.target : null;
  if (t?.closest("[data-bar-copy-fallback], [data-copy-words]")) return;
  barCopyFallback = false;
  draw();
});

/**
 * Fills the bar for this screen. Only a change replaces it, so a button is never swapped under the
 * mouse or loses the focus; showing and hiding is only its class. @param {any} shown
 */
function drawBar(shown) {
  // An armed Sudden death disarms once the button isn't offered any more (paused into "waiting", started, ended).
  if (sdArmed && !stillArmed(sdKind, shown?.suddenDeathButton)) disarmSudden();
  if (shown?.phase !== "results" && (wordsCopied || barCopyFallback || wordsTimer !== null)) clearCopyWords();
  const html = renderHostBar(shown, { endArmed, sdArmed, soundText: SOUND_TEXT[soundLevel], copied: wordsCopied, copyFallback: barCopyFallback });
  if (html !== barHtml) {
    // A changed bar (Pause becomes Resume, End game asks "Really end?") keeps the focus in its place.
    const buttons = () => Array.from($("hostbar").querySelectorAll("button"));
    const keys = () => buttons().map((b) => b.dataset.cmd ?? (b.hasAttribute("data-more") ? "more" : b.hasAttribute("data-sound") ? "sound" : b.className));
    const before = keys();
    const at = buttons().indexOf(/** @type {any} */ (document.activeElement));
    barHtml = html;
    $("hostbar").innerHTML = html;
    const to = barFocusAfter(before, at, keys(), endedHere);
    if (to >= 0) buttons()[to]?.focus();
  }
  if (shown?.phase !== "playing" && shown?.phase !== "paused") endedHere = false;
  showBar();
}

// The one-time hint "Move the mouse for controls": on a computer's first game, where the bar was once
// it hides. Marked seen as it starts, so a reload never brings it back.
let hintSeen = readHintSeen(store);
/** @type {number | null} */ let hintAt = null;

/** Shows or hides the bar from the mouse, the focus and the pause, and the one-time hint. */
function showBar() {
  const bar = $("hostbar").querySelector(".host-bar");
  const now = Date.now();
  const paused = view?.phase === "paused" || view?.paused === true;
  // Sudden death's announcement, or Groups' final's while the changeover holds the first turn.
  const announcing = motion.suddenAnnounce() !== null || (view !== null && finalNames(view) !== null);
  const shown = bar !== null && barShown({
    now,
    movedAt,
    hovered: bar.matches(":hover"),
    // Only a keyboard focus keeps it: a clicked button keeps the focus too, and the bar would never hide.
    focused: bar.querySelector(":focus-visible") !== null,
    paused,
    // The bar steps aside for Sudden death's (or the final's) announcement, and never sits on a big word.
    announcing: announcing || bigWord !== null,
  });
  bar?.classList.toggle("hidden", !shown);
  document.body.classList.toggle("bar-shown", shown);
  const held = hosting && view ? motion.heldView(view) : null;
  const phase = held ? String(held.phase) : "";
  if (hintStarts({ seen: hintSeen, phase, paused, announcing, barShown: bar === null || shown, overlayOpen: overlayConn !== null })) {
    hintSeen = true;
    hintAt = now;
    markHintSeen(store);
  }
  // It steps aside for the example words after an explosion, which with two rings sit on the same line.
  const hintOn = phase === "playing" && !paused && !announcing && !motion.examplesShown(held) && hintVisible({ at: hintAt, now, movedAt });
  $("controls-hint").classList.toggle("on", hintOn);
}

for (const type of ["pointermove", "pointerdown", "keydown"]) {
  document.addEventListener(type, () => {
    movedAt = Date.now();
    showBar();
  });
}
setInterval(showBar, 250);

ignoreHeldKeys($("hostbar"));
$("hostbar").addEventListener("click", (ev) => {
  const el = /** @type {HTMLElement} */ (ev.target).closest("button");
  if (!el) return;
  const cmd = el.dataset.cmd;
  if (cmd === "end") {
    // One stray click never ends a game: the first arms it ("Really end?"), the second sends.
    if (endArmed) {
      disarmEnd();
      endedHere = send({ t: "cmd", cmd: "end" });
    } else {
      endArmed = true;
      endTimer = setTimeout(() => {
        disarmEnd();
        draw();
      }, END_CONFIRM_MS);
    }
    return draw();
  }
  if (cmd === "suddenDeath" || cmd === "startFinal") {
    // Like End game: the first click arms it ("Sudden death now?", "Start the final now?"), the second starts it.
    if (sdArmed) {
      disarmSudden();
      send({ t: "cmd", cmd });
    } else {
      sdArmed = true;
      sdKind = cmd === "startFinal" ? "final" : "ready";
      sdTimer = setTimeout(() => {
        disarmSudden();
        draw();
      }, END_CONFIRM_MS);
    }
    return draw();
  }
  if (cmd) return void send({ t: "cmd", cmd });
  if (el.hasAttribute("data-copy-words")) return copyWords();
  if (el.hasAttribute("data-more")) return openOverlay();
  if (el.hasAttribute("data-sound")) return cycleSound();
});

// ---- a word from the wall, big (the wordfire.no batch): the projector only, nothing is sent ----

/** The word shown big, or null. It lives in its own layer (#bigword), outside the redrawn screen. */
/** @type {string | null} */ let bigWord = null;
/** At most this share of the screen's width and height for the big word's tiles. */
const BIG_W = 0.86;
const BIG_H = 0.34;

/** @param {string} word */
function openBigWord(word) {
  if (!bigWordStays(view ? motion.heldView(view) : null, word)) return;
  bigWord = word;
  const layer = $("bigword");
  layer.innerHTML = renderBigWord(word);
  layer.hidden = false;
  fitBigWord();
  showBar();
}

function closeBigWord() {
  if (bigWord === null) return;
  bigWord = null;
  const layer = $("bigword");
  layer.hidden = true;
  layer.innerHTML = "";
}

/** The tiles as big as fit: at most BIG_W of the width and BIG_H of the height, on one line. */
function fitBigWord() {
  const row = /** @type {HTMLElement | null} */ ($("bigword").querySelector(".big-tiles"));
  if (!row) return;
  const fits = (/** @type {number} */ px) => {
    row.style.fontSize = `${px}px`;
    const r = row.getBoundingClientRect();
    return r.width <= innerWidth * BIG_W && r.height <= innerHeight * BIG_H;
  };
  let lo = 8;
  let hi = Math.max(lo, Math.floor(innerHeight * BIG_H));
  if (fits(hi)) return;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (fits(m)) lo = m; else hi = m;
  }
  fits(lo);
}

// Any click on the big word closes it.
$("bigword").addEventListener("click", () => closeBigWord());
// Esc closes the big word before anything else Esc does on this page (the ⚙ overlay, the name box):
// this listener runs first (on the window, in the capture phase) and stops the key there.
window.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape" || bigWord === null) return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  closeBigWord();
}, true);
window.addEventListener("resize", () => { if (bigWord !== null) fitBigWord(); });

// ---- the word wall: its tiles shrink to fit the screen, and never below MIN_TILE_PX tall ----

/** The smallest a tile on the wall may be, in px: below it, the wall shows fewer words and "+ N more". */
const MIN_TILE_PX = 18;
/** Worked out once per word list and projector size: the wall's font size, and how many words fit. */
let wallFit = { key: "", px: 0, maxWords: /** @type {number | undefined} */ (undefined) };

const wallEl = () => /** @type {HTMLElement | null} */ (document.querySelector("#projector .r-wall"));

/** Whether the wall's words all fit in its box at this font size (it sets the size). @param {number} px */
function wallFits(px) {
  const wall = wallEl();
  if (!wall) return true;
  wall.style.fontSize = `${px}px`;
  return wall.scrollHeight <= wall.clientHeight + 1 && wall.scrollWidth <= wall.clientWidth + 1;
}

/**
 * The biggest font size at which every word fits, down to tiles MIN_TILE_PX tall; below that, the
 * most words that fit at that size (the award words always stay: render-results.js keeps them).
 * @param {(maxWords: number | undefined) => void} paint draws the projector with a word limit
 * @param {number} n how many words the wall has
 */
function measureWall(paint, n) {
  paint(undefined);
  const hi = Math.max(16, $("projector").clientHeight * 0.06);
  const fitsAll = wallFits(hi);
  // A tile's height for each px of font size, measured on a plain word (award words are bigger).
  const tile = document.querySelector("#projector .r-word:not(.hl) .tile") ?? document.querySelector("#projector .r-wall .tile");
  const ratio = tile ? tile.getBoundingClientRect().height / hi : 1.42;
  if (fitsAll) return { px: hi, maxWords: undefined };
  const lo = Math.min(hi, MIN_TILE_PX / (ratio > 0 ? ratio : 1.42));
  if (wallFits(lo)) {
    let a = lo, b = hi; // a fits, b doesn't
    for (let i = 0; i < 10 && b - a > 0.25; i++) {
      const m = (a + b) / 2;
      if (wallFits(m)) a = m; else b = m;
    }
    return { px: a, maxWords: undefined };
  }
  let a = 0, b = n; // a words fit, b don't
  while (b - a > 1) {
    const m = Math.floor((a + b) / 2);
    paint(m);
    if (wallFits(lo)) a = m; else b = m;
  }
  return { px: lo, maxWords: a };
}

/**
 * Fit the wall to the projector, measuring again only when the words or the screen size change.
 * @param {(maxWords: number | undefined) => void} paint @param {string[]} words
 */
function fitWall(paint, words) {
  const proj = $("projector");
  const key = `${proj.clientWidth}x${proj.clientHeight}|${words.join("\n")}`;
  if (key !== wallFit.key) {
    wallFit = { key, ...measureWall(paint, words.length) };
    paint(wallFit.maxWords);
  }
  const wall = wallEl();
  if (wall) wall.style.fontSize = `${wallFit.px}px`;
}

// Redraw whenever the projector's size changes: the window is resized, or the ⚙ overlay opens or
// closes and the game moves into the space beside it. No new view comes then, but the oval's shape
// changes, and the arrow must turn with it.
new ResizeObserver(() => draw()).observe($("projector"));


// ---- the overlay: a control connection of its own, open only while the overlay shows ----

/** @type {ReturnType<typeof createConnection> | null} */ let overlayConn = null;
const panel = mountPanel($("overlaybody"), { overlay: true, send: (m) => overlayConn?.send(m) ?? false });

function openOverlay() {
  const hostToken = sessionStorage.getItem(HOST_TOKEN);
  if (!code || !hostToken || overlayConn) return;
  $("overlay").hidden = false;
  document.body.classList.add("overlay-open");
  overlayConn = createConnection(
    deps(),
    (msg) => {
      if (msg.t === "view") panel.setView(msg.view);
      else if (msg.t === "result" || msg.t === "error") panel.setResult(msg);
    },
    () => {},
  );
  overlayConn.setHello({ t: "control", code, token: tabToken("bomb.controlToken"), hostToken });
}

function closeOverlay() {
  overlayConn?.close();
  overlayConn = null;
  $("overlay").hidden = true;
  document.body.classList.remove("overlay-open");
  $("overlaybody").innerHTML = "<p>Connecting…</p>";
}

$("overlayclose").addEventListener("click", closeOverlay);
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && overlayConn) closeOverlay();
});

$("overlay-window").addEventListener("click", (ev) => {
  ev.preventDefault();
  // The new window gets a copy of this tab's sessionStorage, so it finds the host token there.
  if (code) window.open(`/control?code=${encodeURIComponent(code)}`);
});

// Browsers allow audio only after a click on this page. Start on the bomb counts, and so does any
// other click here (Create a room, the bar), for when Roy starts from another window.
document.addEventListener("pointerdown", () => sound.unlock());
document.addEventListener("keydown", () => sound.unlock());

// Sound: Normal → Quiet → Off, from the lobby's corner or the bar. Remembered in this browser; it
// stores only the level.
const SOUND_KEY = "bombgame.sound";
/** @type {Record<string, string>} */
const SOUND_TEXT = { normal: "Sound: Normal", quiet: "Sound: Quiet", off: "Sound: Off" };
/** @type {import("./sound.js").SoundLevel} */
let soundLevel = readLevel(() => store.getItem(SOUND_KEY));
sound.setLevel(soundLevel);

function cycleSound() {
  soundLevel = nextLevel(soundLevel);
  sound.setLevel(soundLevel);
  // Storage blocked: the level still applies until the page is closed.
  store.setItem(SOUND_KEY, soundLevel);
  draw();
}

// The card for this computer, and a refresh rejoins the room this tab is hosting.
if (sessionStorage.getItem(HOST_CODE) && !hadKey) passcodeOpen = true; // it was made with the passcode
render();
paintCode();
/**
 * What the page still waits for before it knows its card: the host link's answer, or whether the last room
 * still runs. Until then host.html's card is hidden, so it never changes size or buttons under a click.
 */
const waitingFor = new Set();
/** The button that gets the focus when the card shows (a hidden one can't take it), or "". */
let focusWhenShown = "";
/** @param {string} what */
function known(what) {
  waitingFor.delete(what);
  if (waitingFor.size > 0) return;
  document.querySelector(".host-card")?.classList.remove("checking");
  if (focusWhenShown) $(focusWhenShown).focus();
  focusWhenShown = "";
}
if (linkPending) {
  $("linkerror").textContent = "Opening your host link…";
  waitingFor.add("link");
  setTimeout(() => known("link"), LINK_WAIT_MS); // no answer yet: the card says that it is trying
}
linking.then((result) => {
  document.body.dataset.link = result; // for the tests: the answer is in
  if (linkPending) $("linkerror").textContent = "";
  if (result === "linked") {
    justLinked = !hadKey;
    render();
  } else if (linkMessage(result) !== "") {
    setStartError(linkMessage(result)); // "off" and "none" say nothing, and never clear another message
  }
  known("link");
});
{
  const storedCode = sessionStorage.getItem(HOST_CODE);
  const storedToken = sessionStorage.getItem(HOST_TOKEN);
  const last = storedCode && storedToken ? null : readLastRoom(store, Date.now());
  if (storedCode && storedToken) {
    code = storedCode;
    demoClosing = sessionStorage.getItem(DEMO_FLAG) !== null;
    setStartError("Reconnecting to your room…");
    connect({ t: "host", code: storedCode, token: tabToken("bomb.token"), hostToken: storedToken });
  } else if (last) {
    // The tab closed while this computer's room was running: ask whether it still is, quietly.
    waitingFor.add("room");
    void checkRoom({
      room: last,
      token: tabToken("bomb.token"),
      connect: (hello, onMessage) => {
        const c = createConnection(deps(), onMessage, () => {});
        c.setHello(hello);
        return c;
      },
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (h) => clearTimeout(h),
    }).then((found) => {
      // The card shows with what the answer makes of it, all in this one go.
      queueMicrotask(() => known("room"));
      // Something else started meanwhile (a click on a link, a room): the answer no longer matters.
      if (hosting || conn) return;
      if (found === "gone") return void forgetLastRoom(store, last.code);
      if (found === null) return; // no answer in time: kept for the next visit (3 hours at most)
      backRoom = found;
      backToken = last.hostToken;
      render();
      focusWhenShown = "back-btn";
      known("room");
    });
  }
}
known(""); // nothing to wait for: the card shows now

// Count the bomb down locally between views, and tick. 50 ms, so the last 3 s can tick 4 times a second.
setInterval(() => {
  const ms = countdown.remainingMs();
  // Every loop while hosting, results included: a falling note after the final explosion is due from here.
  if (hosting) sounds.step(ms, motion.tension());
  // Groups' circles: each circle's own number.
  for (const [id, tm] of tableMotions) {
    const left = tm.countdown.remainingMs();
    if (left === null) continue;
    for (const el of document.querySelectorAll(`#projector [data-table="${id}"] [data-countdown]`)) el.textContent = String(Math.ceil(left / 1000));
    for (const el of document.querySelectorAll(`#projector [data-table="${id}"] [data-bomb]`)) el.classList.toggle("urgent", left <= URGENT_MS);
  }
  if (ms === null) return;
  for (const el of document.querySelectorAll("#projector [data-countdown]")) el.textContent = String(Math.ceil(ms / 1000));
  for (const el of document.querySelectorAll("#projector [data-bomb]")) el.classList.toggle("urgent", ms <= URGENT_MS);
}, 50);

// While the arrow swings, the bomb explodes or a player pops in, redraw about every 100 ms (each
// draw picks the animation up where it is), and once more when it has finished.
let animating = false;
setInterval(() => {
  const busy = motion.busy() || [...tableMotions.values()].some((tm) => tm.motion.busy());
  if (busy || animating) draw();
  animating = busy;
}, 100);
