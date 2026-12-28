// DOM wiring for the join page and the player screen. All logic lives in the other modules.
import { createConnection } from "./net.js";
import { createCountdown, URGENT_MS } from "./countdown.js";
import { renderPlayer, reasonText, wordTiles } from "./render-player.js";
import { themeOf, stageColour } from "./theme.js";
import { BOMB_CSS, ARROW_SWING_MS, arrowAt } from "./bomb.js";
import { AVATARS } from "./avatars.js";
import { seatOf } from "./emoji-ring.js";
import { isMe } from "./render-lobby.js";
import { createMotion } from "./motion.js";
import { fitNames } from "./fit-names.js";
import { createKnockoutMoments, OUT_LEAD_MS } from "./knockout-moments.js";
import { initialJoin, saveJoin, clearJoin, terminalError, joinStatusText, submitOutcome, rememberKick, wasKicked, KICKED_TEXT, promptKey, putBack, sendingExpired } from "./session.js";
import { safeStore, readHostKey } from "./host-memory.js";
import { cleanCode, codeSlots, firstScreen, firstFocus, movesToName } from "./join-form.js";
import { takesLetter } from "./type-anywhere.js";

const TYPING_GAP_MS = 100; // at most 10 typing messages a second
/** How long the large emoji on the emoji page pops when it changes (within the arrow's swing). */
const POP_MS = 400;

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const codeBox = /** @type {HTMLInputElement} */ ($("code"));
const nickBox = /** @type {HTMLInputElement} */ ($("nick"));
const joinBtn = /** @type {HTMLButtonElement} */ ($("joinbtn"));

/** A token for this tab, kept in sessionStorage. Never shown and never put in a URL. */
function token() {
  let t = sessionStorage.getItem("bomb.token");
  if (!t) {
    t = crypto.randomUUID();
    sessionStorage.setItem("bomb.token", t);
  }
  return t;
}

// The bomb's styles, once, before anything draws a bomb (the join page's example is the first).
// They live in bomb.js so a new bomb design is one file.
{
  const style = document.createElement("style");
  style.textContent = BOMB_CSS;
  document.head.append(style);
}

// The join page: the bomb beside the name and the sentence, drawn once (the "o" and "r" rise once).
$("first-show").innerHTML = firstScreen();

/** Draws the code's four slots under the see-through code box. */
function paintCode() {
  $("code-slots").innerHTML = codeSlots(codeBox.value, document.activeElement === codeBox);
}

const start = initialJoin(sessionStorage, location.search);
codeBox.value = start.code;
nickBox.value = start.nickname;
// The cursor starts in the room code, or in the name when the code is already there (first-screen.md 1).
(firstFocus(start.code) === "nick" ? nickBox : codeBox).focus();
paintCode();
/** The code before the latest edit: the cursor moves to the name when it has just become four letters. */
let codeBefore = codeBox.value;
/** An error under the button goes as soon as the student fixes the code or the name (not while joining). */
function editedBeforeJoining() {
  if (!joined && conn === null) joinError("");
}
nickBox.addEventListener("input", editedBeforeJoining);
/** After every edit of the code (typed or pasted): the slots, any old error, and on to the name box if the code was just completed. */
function codeEdited() {
  paintCode();
  editedBeforeJoining();
  if (movesToName(codeBefore, codeBox.value)) nickBox.focus();
  codeBefore = codeBox.value;
}
codeBox.addEventListener("input", () => {
  const clean = cleanCode(codeBox.value);
  if (clean !== codeBox.value) codeBox.value = clean;
  codeEdited();
});
for (const type of ["focus", "blur"]) codeBox.addEventListener(type, paintCode);
// A paste (or anything inserted more than one letter at a time) is cleaned before the box's
// maxlength cuts it, so "x1a2 v3u4" gives XAVU, not XA. Single letters are typed as usual.
codeBox.addEventListener("beforeinput", (ev) => {
  if (ev.isComposing || !ev.inputType.startsWith("insert")) return;
  const text = ev.data ?? ev.dataTransfer?.getData("text/plain") ?? "";
  if (/^[A-Za-z]?$/.test(text)) return;
  ev.preventDefault();
  const from = codeBox.selectionStart ?? codeBox.value.length;
  const to = codeBox.selectionEnd ?? from;
  const before = codeBox.value.slice(0, from) + text;
  codeBox.value = cleanCode(before + codeBox.value.slice(to));
  const at = Math.min(cleanCode(before).length, codeBox.value.length);
  codeBox.setSelectionRange(at, at);
  codeEdited();
});

/** @type {any} */ let view = null;
/** @type {any} */ let lastResult;
/** The letters on the bomb in the last view (promptKey): when they change, the box empties. */
let lastKey = "";
/** The last word sent with Enter, the letters it was sent for and when, until its result comes. @type {{ word: string, key: string, at: number } | null} */
let sent = null;
/** A refused word is back in the box on the student's own turn: "Esc to clear" shows beside the message. */
let escHint = false;
let status = "connecting";
let joined = false;
/** @type {ReturnType<typeof createConnection> | null} */ let conn = null;
const countdown = createCountdown(() => Date.now());
const motion = createMotion(() => Date.now());
const knockout = createKnockoutMoments(() => Date.now());

/** The player's own emoji in the last view (undefined before the first view). @type {unknown} */
let myAvatar;
/** The emoji page's arrow swinging to a new own emoji, and when it started. @type {{ from: number, to: number, at: number } | null} */
let pickSwing = null;
/** The timer that ends the swing. @type {any} */
let swingTimer = 0;

/**
 * Notes a change of the player's own emoji. The first view never swings (nor one from or to an
 * emoji with no seat); otherwise the arrow swings from the old seat to the new the short way
 * round, as the game's arrow does (motion.js); the screen is drawn now and once more when the swing is over.
 * @param {any} v
 */
function noteAvatar(v) {
  const avatar = v.me?.avatar;
  const before = myAvatar;
  myAvatar = avatar;
  if (before === undefined || avatar === before) return;
  const from = seatOf(/** @type {number} */ (before));
  const to = seatOf(avatar);
  if (!from || !to) {
    pickSwing = null;
    return;
  }
  // From where the arrow is: part-way there, if the last swing isn't over.
  const at = pickSwing ? arrowAt({ ...pickSwing, elapsedMs: Date.now() - pickSwing.at }) : from.angle;
  const d = (((to.angle - at) % 360) + 360) % 360; // 0 to 359.9…, clockwise
  const turn = d > 180 ? d - 360 : d; // -179.9… to 180: half a turn goes clockwise
  pickSwing = { from: to.angle - turn, to: to.angle, at: Date.now() };
  // The swing is a CSS animation (a negative delay set by this draw), so one draw starts it and one
  // more, when it is over, settles the arrow still. The timer clears the swing even if draw() returns early.
  if (swingTimer) clearTimeout(swingTimer);
  swingTimer = setTimeout(() => {
    swingTimer = 0;
    pickSwing = null;
    draw();
  }, ARROW_SWING_MS);
}

/** The arrow's swing for this draw, or null (still) once ARROW_SWING_MS has passed. */
function currentPick() {
  if (!pickSwing) return null;
  const elapsedMs = Date.now() - pickSwing.at;
  if (elapsedMs >= ARROW_SWING_MS) {
    pickSwing = null;
    return null;
  }
  return { from: pickSwing.from, to: pickSwing.to, elapsedMs };
}

// A computer that holds a host key (of either kind) is offered "Host a game". Only its presence
// matters: the value is never read out, shown or sent. Without a valid key /host lets nobody in.
$("hostgame").hidden = readHostKey(safeStore(() => localStorage)) === null;

/** @param {string} text */
function joinError(text) {
  $("joinerror").textContent = text;
}

$("joinform").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const code = codeBox.value.trim().toUpperCase();
  const nickname = nickBox.value.trim();
  if (code.length !== 4) return joinError("The room code has 4 letters");
  if (!nickname) return joinError("Type a nickname");
  if (wasKicked(localStorage, code)) return joinError(KICKED_TEXT);
  connect(code, nickname);
});

/** Whether this join is a reload of a game the student was in (the saved code and name): a closed
 * room then means the game has ended, not a mistyped code. */
let rejoining = false;

/** @param {string} code @param {string} nickname @param {boolean} [again] joining again after a reload */
function connect(code, nickname, again = false) {
  joinError("");
  conn?.close();
  joined = false;
  rejoining = again;
  pending = { code, nickname };
  conn = createConnection(
    {
      WebSocket,
      url: location.origin.replace(/^http/, "ws") + "/api/ws",
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (h) => clearTimeout(h),
    },
    onMessage,
    onStatus,
  );
  conn.setHello({ t: "join", code, token: token(), nickname });
}

/** @type {{ code: string, nickname: string } | null} */ let pending = null;
if (start.auto && wasKicked(localStorage, start.code)) {
  clearJoin(sessionStorage);
  joinError(KICKED_TEXT);
} else if (start.auto) connect(start.code, start.nickname, true);

/** @param {any} msg */
function onMessage(msg) {
  if (msg.t === "welcome") {
    joined = true;
    if (pending) saveJoin(sessionStorage, pending.code, pending.nickname);
    $("join").hidden = true;
    $("game").hidden = false;
  } else if (msg.t === "view") {
    view = msg.view;
    document.documentElement.dataset.theme = themeOf(view);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", stageColour(themeOf(view)));
    countdown.update(view);
    motion.view(view);
    const wasOut = knockout.outShown();
    knockout.view(view);
    // Just knocked out: the last heart breaks first, then "You're out!" is drawn.
    if (!wasOut && knockout.outLead()) setTimeout(() => draw(), OUT_LEAD_MS + 20);
    noteAvatar(view);
    // New letters on the bomb: last word's message goes, and so does anything half typed for the old letters.
    const key = promptKey(view);
    if (key !== lastKey) {
      lastResult = undefined;
      escHint = false;
      sent = null;
      const box = document.getElementById("word");
      if (box instanceof HTMLInputElement) {
        box.value = "";
        paintWord();
      }
    }
    lastKey = key;
    draw();
  } else if (msg.t === "result") {
    lastResult = msg;
    escHint = false;
    // A refused word comes back to be fixed, with the cursor at its end, if nothing new has been typed.
    const box = document.getElementById("word");
    const word = box instanceof HTMLInputElement ? putBack(sent, msg, box.value, promptKey(view)) : null;
    if (box instanceof HTMLInputElement && word !== null) {
      box.value = word;
      box.setSelectionRange(word.length, word.length);
      paintWord();
      escHint = view?.me?.isOn === true;
    }
    sent = null;
    paintWord(); // the sending tiles go
    draw();
  } else if (msg.t === "error") {
    const end = terminalError(msg.reason, joined || rejoining);
    if (end) {
      if (msg.reason === "kicked" && pending) rememberKick(localStorage, pending.code);
      conn?.close();
      conn = null;
      clearJoin(sessionStorage);
      showEnd(end);
    } else if (!joined) {
      conn?.close();
      conn = null;
      clearJoin(sessionStorage);
      joinError(reasonText(msg.reason));
    } else {
      lastResult = { ok: false, reason: msg.reason };
      draw();
    }
  }
}

/** @param {string} s */
function onStatus(s) {
  status = s;
  // A kick is remembered for the whole browser, so a new tab can't rejoin that room.
  if (s === "kicked" && pending) rememberKick(localStorage, pending.code);
  if (s === "kicked" || s === "ended") clearJoin(sessionStorage);
  if (s === "kicked") return showEnd("You were removed from the game");
  if (s === "ended") return showEnd("This game has ended. Ask your teacher for a new code");
  if (joined) draw();
  else joinError(joinStatusText(s));
}

/** @param {string} text */
function showEnd(text) {
  if (joined) {
    $("game").innerHTML = `<main class="watching"><h1>${text}</h1><p><a href="/">Back to the start</a></p></main>`;
  } else {
    joinError(text);
  }
}

/**
 * Draws the typed letters as tiles under the see-through text box, with the caret where the cursor
 * is, and keeps the caret in view when the word is longer than the box.
 */
function paintWord() {
  const box = document.getElementById("word");
  const mirror = document.getElementById("word-tiles");
  if (!(box instanceof HTMLInputElement) || !mirror) return;
  // Just sent with Enter (batch 11): the word stays as sending tiles until its answer, unless typing has begun.
  mirror.innerHTML = box.value === "" && sent ? wordTiles(sent.word, 0, true) : wordTiles(box.value, box.selectionStart ?? box.value.length);
  const caret = /** @type {HTMLElement | null} */ (mirror.querySelector(".caret"));
  mirror.scrollLeft = caret ? Math.max(0, caret.offsetLeft - mirror.clientWidth + 40) : 0;
}

/**
 * Redraws the screen around the text box, keeping the box (and its tile mirror) as the very same
 * element: replacing it would lose a dead-key accent half typed (é on a Norwegian keyboard), and the
 * moments redraw the screen many times a second. Works when the old and the new screen both have
 * the box directly in their <main>; returns false otherwise, and the caller redraws everything.
 * @param {HTMLElement} root @param {string} html @param {HTMLInputElement} oldBox
 */
function replaceAround(root, html, oldBox) {
  const oldWrap = oldBox.parentElement;
  const oldMain = oldWrap?.parentElement;
  if (!oldWrap?.classList.contains("wordbox") || !oldMain || oldMain.tagName !== "MAIN" || oldMain.parentElement !== root) return false;
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const newBox = tpl.content.querySelector("#word");
  const newWrap = newBox?.parentElement;
  const newMain = newWrap?.parentElement;
  if (!newBox || !newWrap?.classList.contains("wordbox") || !newMain || newMain.tagName !== "MAIN" || newMain.parentNode !== tpl.content) return false;
  // Inside <main>: everything before and after the box's wrapper is replaced; the wrapper stays.
  for (const n of [...oldMain.childNodes]) if (n !== oldWrap) n.remove();
  const kids = [...newMain.childNodes];
  const at = kids.indexOf(newWrap);
  oldWrap.before(...kids.slice(0, at));
  oldWrap.after(...kids.slice(at + 1));
  // The new screen's class (main.turn-on starts the turn's pulse as it appears), its turn marker, and
  // the box's class and placeholder (calm while waiting, glowing on the turn; the rule, "A word with PAN…").
  oldMain.className = newMain.className;
  oldMain.toggleAttribute("data-turn-start", newMain.hasAttribute("data-turn-start"));
  oldBox.className = /** @type {HTMLInputElement} */ (newBox).className;
  oldBox.placeholder = /** @type {HTMLInputElement} */ (newBox).placeholder;
  // The box's own look and its hearts (batch 11): the wrapper's class and style, and the hearts swapped.
  oldWrap.className = newWrap.className;
  const style = newWrap.getAttribute("style");
  if (style === null) oldWrap.removeAttribute("style");
  else oldWrap.setAttribute("style", style);
  // Its hearts and the red glow (marked data-swap) are drawn anew each time, so their moments run on.
  for (const n of oldWrap.querySelectorAll(":scope > [data-swap]")) n.remove();
  oldWrap.prepend(...newWrap.querySelectorAll(":scope > [data-swap]"));
  // Outside <main> (the banner, the top bar): replaced.
  for (const n of [...root.childNodes]) if (n !== oldMain) n.remove();
  const outside = [...tpl.content.childNodes];
  const m = outside.indexOf(newMain);
  oldMain.before(...outside.slice(0, m));
  oldMain.after(...outside.slice(m + 1));
  return true;
}

/** The most hearts this student has had in this game: the text box's empty outlines (batch 11). */
let maxLivesSeen = 0;
/** @param {any} v */
function maxLivesOf(v) {
  if (v?.phase === "lobby") maxLivesSeen = 0;
  const lives = v?.me?.lives;
  if (typeof lives === "number" && Number.isFinite(lives) && lives > maxLivesSeen) maxLivesSeen = Math.min(lives, 10);
  return maxLivesSeen;
}

/** The circle's shape on screen (width / height), measured after each draw, so the arrow points at the seat. */
let ringAspect = 1;

function draw(again = true) {
  if (!view || status === "kicked" || status === "ended") return;
  const root = $("game");
  const old = /** @type {HTMLInputElement | null} */ (root.querySelector("#word"));
  const text = old ? old.value : "";
  const selStart = old?.selectionStart ?? text.length;
  const selEnd = old?.selectionEnd ?? text.length;
  // A keyboard user moving around the emoji picker keeps their place when the screen is redrawn.
  const active = document.activeElement;
  const inRoot = active instanceof HTMLElement && root.contains(active);
  const pickFocus = inRoot ? active.dataset.avatar : undefined;
  const surpriseFocus = inRoot && active.id === "surprise";
  // For a moment after the last explosion the circle stays up (motion.heldView), then the results show.
  const shown = motion.heldView(view);
  const countdownMs = countdown.remainingMs();
  const pick = currentPick();
  const bomb = motion.bombState(countdownMs, shown.phase === "playing" && !shown.paused && typeof shown.startsInMs !== "number"); // unlit till the bell
  const html = renderPlayer(shown, {
    countdownMs, lastResult, escHint, status, bomb, ringAspect, maxLives: maxLivesOf(shown), heartBreak: motion.ownHeart(), heartUp: motion.ownHeartUp(),
    out: knockout.outShown() ? { lead: knockout.outLead() } : null, comeback: knockout.comebackElapsed(), comebackNeed: knockout.comebackNeed(),
    word: motion.word(), refused: motion.refused(), hearts: motion.hearts(), heartUps: motion.heartUps(), sparks: motion.sparks(), win: motion.win(), finale: motion.finale(),
    suddenAnnounce: motion.suddenAnnounce(), finalAnnounce: motion.finalAnnounce(),
    examples: motion.examplesShown(shown) ? shown.examples : null,
    examplesPrompt: motion.examplesShown(shown) ? shown.examplesPrompt ?? null : null,
    examplesMs: motion.examplesElapsed(),
    pick,
  });
  // Kept as it is when it can be, the text box keeps its text, cursor, focus and any half-typed accent.
  if (!old || !replaceAround(root, html, old)) {
    root.innerHTML = html;
    const box = /** @type {HTMLInputElement | null} */ (root.querySelector("#word"));
    if (box) {
      box.value = text;
      box.focus();
      // Where the cursor was (a redraw keeps it), and the typed letters on their tiles straight away.
      box.setSelectionRange(Math.min(selStart, text.length), Math.min(selEnd, text.length));
      paintWord();
    } else if (surpriseFocus) {
      /** @type {HTMLElement | null} */ (root.querySelector("#surprise"))?.focus();
    } else if (pickFocus !== undefined) {
      /** @type {HTMLElement | null} */ (root.querySelector(`button[data-avatar="${Number(pickFocus)}"]`))?.focus();
    }
  }
  fitNames(root);
  // Endless animations (the ghost's stars, the out button's pulse) are drawn anew on each view: their
  // delay from the clock keeps them going smoothly instead of starting over.
  for (const el of root.querySelectorAll("[data-clock]")) {
    const period = Number(/** @type {HTMLElement} */ (el).dataset.clock);
    if (period > 0) /** @type {HTMLElement} */ (el).style.animationDelay = `-${Date.now() % period}ms`;
  }
  // The emoji under the mouse stays grown: the new button has the class from its first frame.
  // Off the emoji page (the game started) it is forgotten, so the next one starts with none.
  if (hoverAvatar !== null && !root.querySelector(".ring .pick")) hoverAvatar = null;
  if (hoverAvatar !== null) root.querySelector(`.ring .pick[data-avatar="${hoverAvatar}"]`)?.classList.add("hot");
  // The large emoji pops when it changes: picked up where it is on each draw of the swing.
  const big = /** @type {HTMLElement | null} */ (root.querySelector("main.lobby .you .avatar.big"));
  if (big && pick && pick.elapsedMs < POP_MS) {
    big.classList.add("pop");
    big.style.animationDelay = `-${Math.round(pick.elapsedMs)}ms`;
  }
  // A new screen or window size can change the oval's shape: then draw once more with the real one.
  const ring = root.querySelector(".arena .circle, .r-finale .circle")?.getBoundingClientRect();
  if (ring && ring.width > 0 && ring.height > 0 && Math.abs(ring.width / ring.height - ringAspect) > 0.005) {
    ringAspect = ring.width / ring.height;
    if (again) draw(false);
  }
}

// Redraw when the game area changes size (the window is resized, or a screen with more or fewer
// lines comes): the oval's shape may change with no new view, and the arrow must turn with it.
new ResizeObserver(() => draw()).observe($("game"));

// The emoji picker is replaced on every view too. If a redraw lands between the press and the
// release of a click, the button under the pointer is the new one.
/**
 * The emoji under the mouse on the emoji page (its data-avatar), or null. It grows (class hot), set
 * here rather than by :hover, because a redraw (someone joins or picks) makes new buttons that are
 * not hovered until the mouse moves. A mouse only: a touch screen gets no false hover after a tap.
 * @type {number | null}
 */
let hoverAvatar = null;
$("game").addEventListener("pointerover", (ev) => {
  if (ev.pointerType !== "mouse" || !(ev.target instanceof Element)) return;
  const pick = /** @type {HTMLElement | null} */ (ev.target.closest(".ring .pick"));
  if (!pick) return;
  for (const el of $("game").querySelectorAll(".ring .pick.hot")) if (el !== pick) el.classList.remove("hot");
  pick.classList.add("hot");
  hoverAvatar = Number(pick.dataset.avatar);
});
$("game").addEventListener("pointerout", (ev) => {
  if (ev.relatedTarget instanceof Element && ev.relatedTarget.closest(".ring .pick")) return;
  for (const el of $("game").querySelectorAll(".ring .pick.hot")) el.classList.remove("hot");
  hoverAvatar = null;
});

$("game").addEventListener("click", (ev) => {
  const at = ev.detail > 0 ? document.elementFromPoint(ev.clientX, ev.clientY) : null;
  /** @param {string} sel */
  const find = (sel) => (ev.target instanceof Element ? ev.target.closest(sel) : null) ?? at?.closest(sel) ?? null;
  if (find("#surprise")) return surprise();
  // "You're out!": a click goes on at once; Enter on the button (a click with no pointer) waits a second.
  if (find(".out-button")) {
    if (ev.detail === 0 && !knockout.enterAllowed()) return;
    return goOn();
  }
  const btn = /** @type {HTMLButtonElement | null} */ (find("button[data-avatar]"));
  if (!btn || btn.disabled || !$("game").contains(btn)) return;
  conn?.send({ t: "avatar", avatar: Number(btn.dataset.avatar) });
});

/** Surprise me: one emoji at random among those neither mine nor another player's. None free: nothing. */
function surprise() {
  if (!view) return;
  const players = Array.isArray(view.players) ? view.players : [];
  const used = new Set([view.me?.avatar, ...players.filter((/** @type {any} */ p) => !isMe(view, p)).map((/** @type {any} */ p) => p.avatar)]);
  const free = AVATARS.map((_, i) => i).filter((i) => !used.has(i));
  if (free.length === 0) return;
  conn?.send({ t: "avatar", avatar: free[Math.floor(Math.random() * free.length)] });
}

// The text box is replaced on every view, so listen on the container.
let lastTypingAt = 0;
/** @type {any} */ let typingTimer = null;
$("game").addEventListener("input", (ev) => {
  const box = /** @type {HTMLInputElement} */ (ev.target);
  if (box.id !== "word") return;
  paintWord();
  const wait = lastTypingAt + TYPING_GAP_MS - Date.now();
  const send = () => {
    typingTimer = null;
    lastTypingAt = Date.now();
    const cur = /** @type {HTMLInputElement | null} */ (document.getElementById("word"));
    conn?.send({ t: "typing", text: (cur ? cur.value : "").slice(0, 60) });
  };
  if (wait <= 0) send();
  else if (typingTimer === null) typingTimer = setTimeout(send, wait);
});
/**
 * Esc: the box empties, and the server is told, so the projector's spotlight empties too.
 * @param {HTMLInputElement} box
 */
function clearBox(box) {
  box.value = "";
  paintWord();
  lastTypingAt = Date.now();
  conn?.send({ t: "typing", text: "" });
  if (escHint) {
    escHint = false;
    draw();
  }
}
// Esc in the middle of a dead key (é on a Norwegian keyboard): leaving the box and coming straight
// back ends the composition, and whatever it leaves is emptied just after, so the box is ready for normal typing.
let clearAfterComposition = false;
$("game").addEventListener("compositionend", (ev) => {
  const box = ev.target;
  if (!clearAfterComposition || !(box instanceof HTMLInputElement) || box.id !== "word") return;
  setTimeout(() => {
    box.value = "";
    paintWord();
  }, 0);
});
$("game").addEventListener("keydown", (ev) => {
  const box = /** @type {HTMLInputElement} */ (ev.target);
  if (box.id !== "word") return;
  if (ev.key === "Escape") {
    ev.preventDefault();
    if (ev.isComposing) {
      clearAfterComposition = true;
      box.blur();
      box.focus();
      clearAfterComposition = false;
    }
    if (!ev.repeat) clearBox(box);
    return;
  }
  if (ev.key !== "Enter") return;
  ev.preventDefault();
  // The last heart is breaking before "You're out!": nothing is sent as a ghost answer yet.
  if (knockout.outShown()) return;
  const word = box.value.trim();
  if (!word) return;
  const out = submitOutcome(conn ? conn.send({ t: "submit", word }) : false);
  if (out.clear) {
    sent = { word, key: promptKey(view), at: Date.now() };
    box.value = "";
    paintWord();
  } else {
    lastResult = { ok: false, reason: "not-sent" };
    draw();
  }
});

/** "You're out!" clicked through: the ghost screen (or the out screen with Just watch), with an empty box. */
function goOn() {
  knockout.acknowledge();
  draw();
}
// "You're out!": Enter goes on, once the screen has shown for a second (a student mid-word doesn't skip it).
document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Enter" || !knockout.outShown() || knockout.outLead()) return;
  ev.preventDefault();
  if (!ev.repeat && knockout.enterAllowed()) goOn();
});

// A letter typed while the box has lost the cursor (after Tab, say) goes into it (polish batch 1): the box
// takes the cursor, at the end, before the browser types the letter, so the letter lands there itself
// (no preventDefault, so an accent or the box's own handling works as usual). Not on "You're out!".
document.addEventListener("keydown", (ev) => {
  const box = document.getElementById("word");
  if (!(box instanceof HTMLInputElement) || knockout.outShown()) return;
  const a = document.activeElement;
  const active = a instanceof HTMLElement && a !== document.body
    ? { tag: a.tagName, id: a.id, type: a.getAttribute("type") ?? "", editable: a.isContentEditable }
    : null;
  if (!takesLetter(ev.key, ev, active)) return;
  const end = box.value.length;
  box.focus();
  box.setSelectionRange(end, end);
});

// The cursor moved without typing (arrow keys, Home, End, a click in the box): move the tile caret.
for (const type of ["keyup", "select", "pointerup", "focusin"]) {
  $("game").addEventListener(type, (ev) => {
    if (ev.target instanceof HTMLInputElement && ev.target.id === "word") paintWord();
  });
}

// Keep the box focused, even after a click elsewhere.
document.addEventListener("click", () => {
  const box = document.getElementById("word");
  if (box && window.getSelection()?.isCollapsed !== false) box.focus();
});

// Count the bomb down locally between views.
setInterval(() => {
  const ms = countdown.remainingMs();
  if (ms === null) return;
  for (const el of document.querySelectorAll("[data-countdown]")) el.textContent = String(Math.ceil(ms / 1000));
  for (const el of document.querySelectorAll("[data-bomb]")) el.classList.toggle("urgent", ms <= URGENT_MS);
}, 200);

// While the arrow swings, the bomb explodes or a player pops in, redraw about every 100 ms (each
// draw picks the animation up where it is), and once more when it has finished.
let animating = false;
setInterval(() => {
  // A word with no answer after a while (the game may have dropped it): back in the box to send again.
  if (sent && sendingExpired(sent.at, Date.now())) {
    const box = document.getElementById("word");
    if (box instanceof HTMLInputElement && box.value === "" && sent.key === promptKey(view)) {
      box.value = sent.word;
      box.setSelectionRange(sent.word.length, sent.word.length);
    }
    sent = null;
    lastResult = { ok: false, reason: "no-answer" };
    paintWord();
    draw();
  }
  const busy = motion.busy() || knockout.busy();
  if (busy || animating) draw();
  animating = busy;
}, 100);
