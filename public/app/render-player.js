// The player screen as an HTML string. Pure: no DOM access, and every piece of text that came from
// a player (nicknames, words) goes through esc(), here or in tiles.js and render-circle.js.
// While a game runs, the student sees the same circle, bomb and arrow as the projector, smaller, with
// their own text box along the bottom and their own hearts and score in the corner. A student's
// screen shows only their own score.
import { AVATARS, avatarImg, trophyImg } from "./avatars.js";
import { esc } from "./escape.js";
import { renderCircle, circleMoments, nameClass, suddenLine, finalLine, finalNames } from "./render-circle.js";
import { ONE_RING_MAX, seatedPlayers } from "./circle-geometry.js";
import { onBomb } from "./render-projector.js";
import { podium, winnersOf, renderSummaryCard } from "./render-results.js";
import { tiles } from "./tiles.js";
import { renderLobby, isMe } from "./render-lobby.js";
import { renderLogo } from "./logo.js";
import { renderFinale } from "./render-finale.js";

/**
 * @typedef {{ text: string, type: "contains" | "starts" | "ends" }} PromptInfo
 * @typedef {{ ok: boolean, kind?: string, reason?: string }} ResultInfo
 * @typedef {{
 *   countdownMs: number | null,
 *   lastResult?: ResultInfo,
 *   status: string,
 *   bomb?: import("./bomb.js").BombState,
 *   ringAspect?: number,   // the circle's width / height, measured by the page: the arrow turns to the seat
 *   word?: import("./render-circle.js").CircleOptions["word"],         // the moments from motion.js,
 *   refused?: import("./render-circle.js").CircleOptions["refused"],   // as on the projector
 *   hearts?: Map<string, number>,
 *   sparks?: import("./render-circle.js").CircleOptions["sparks"],  // motion.sparks(): silent and ghost answers
 *   examples?: string[] | null,
 *   examplesPrompt?: import("./tiles.js").PromptInfo | null,  // the prompt those examples answer
 *   examplesMs?: number | null,                   // motion.examplesElapsed(): how long the examples have shown (they fade)
 *   suddenAnnounce?: number | null,  // motion.suddenAnnounce(): sudden death's announcement, while it shows
 *   finalAnnounce?: number | null,   // motion.finalAnnounce(): ms since Groups' final began (its announcement pops in)
 *   win?: import("./render-projector.js").WinMoment,
 *   finale?: { elapsedMs: number } | null,  // motion.finale(): the finale's clock on the results; null for its end picture
 *   pick?: import("./render-lobby.js").Pick | null,  // the emoji page's arrow swinging to a new pick
 *   escHint?: boolean,  // the refused word is back in the box on the student's turn: "Esc to clear" beside the message
 *   maxLives?: number,  // the most hearts this student has had this game (the page keeps it): the box's empty outlines
 *   heartBreak?: number | null,  // ms since this laptop's own heart broke (motion.hearts()), while it breaks
 *   heartUp?: number | null,     // ms since this laptop's own bonus heart came (motion.ownHeartUp()), while it pops in
 *   heartUps?: Map<string, number>, // motion.heartUps(): the circle's bonus hearts
 *   out?: { lead: boolean } | null,
 *   comeback?: number | null,
 *   comebackNeed?: number,  // knockout-moments.js: the prompts the ghost needed, for the comeback's full meter  // knockout-moments.js: ms since this student came back from being a ghost, while it plays  // knockout-moments.js: "You're out!" is up (lead: the last heart still breaking first)
 * }} PlayerUi
 */

/**
 * How each seat's last word shows on the laptops' circle: "tiles" or "text" (plain text, as on the
 * projector). Roy chose tiles on 30 November 2026; plain text is kept as a possible later change
 * (docs/improvements.md, "Possible future improvements"), and switching is this one line.
 * @type {"text" | "tiles"}
 */
export const PAST_WORDS = "tiles";

export { renderPicker } from "./render-lobby.js";

// esc lives in escape.js; it is re-exported here so older imports keep working.
export { esc };

/** How a refused word missed the prompt: what the word needs. @type {Record<string, { no: string }>} */
const PROMPT_WORDING = {
  contains: { no: "Needs" },
  starts: { no: "Must start with" },
  ends: { no: "Must end with" },
};

/** @type {Record<string, string>} */
const REASONS = {
  // The engine's SubmitResult reasons.
  "not-playing": "The game isn't running right now",
  paused: "The game is paused",
  empty: "Type a word first",
  "too-long": "That word is too long",
  "bad-characters": "English letters (A–Z) only",
  "not-a-word": "Not in our dictionary. Check the spelling",
  "doesnt-match": "That word doesn't fit the letters",
  used: "Already used",
  blocked: "Let's keep it friendly. Try another word",
  "not-your-turn": "Not your turn yet",
  // The hub's and the room's reasons.
  "bad-message": "Something went wrong. Try again",
  "no-passcode-set": "The host hasn't set a passcode yet",
  "wrong-passcode": "Wrong passcode",
  "bad-host-key": "This computer isn't remembered any more. Type the passcode",
  "too-many-attempts": "Too many tries. Wait a minute",
  "server-full": "The server is full right now",
  "no-room": "No game with that code. Check the big screen",
  "already-on": "Sudden death is already on",
  "not-running": "The game isn't running right now",
  "not-allowed": "That can't start right now",
  "not-host": "Only the host can do that",
  "already-joined": "You are already in a game",
  "not-player": "You are not in this game",
  locked: "The host has locked the game, so nobody can join",
  full: "This game is full",
  kicked: "You were removed from this game",
  "name-length": "Pick a name with 2 to 16 letters",
  "name-blocked": "Please pick a different name",
  "not-found": "That player isn't in the game",
  "need-2-players": "You need at least 2 players",
  "need-players": "Groups needs at least 12 players",
  "no-prompts": "No letters to play with. Change the settings",
  "already-running": "The game has already started",
  "unknown-mode": "Unknown game mode",
  "not-sent": "Reconnecting… your word wasn't sent",
  "no-answer": "No answer from the game: press Enter to try again",
  "game-running": "You can't change that during a game",
  // The emoji picker's reasons.
  "avatar-taken": "Taken, pick another",
  "avatar-locked": "You can change your emoji in the lobby",
  "bad-avatar": "Something went wrong. Try again",
};

/**
 * Friendly English for any reason the engine or the hub can send.
 * @param {string | undefined} reason
 * @param {PromptInfo | null} [prompt] makes "doesnt-match" say what was missing
 */
export function reasonText(reason, prompt) {
  if (reason === "doesnt-match" && prompt && PROMPT_WORDING[prompt.type]) {
    return `${PROMPT_WORDING[prompt.type].no} "${prompt.text.toUpperCase()}"`;
  }
  return (reason && REASONS[reason]) || "Something went wrong. Try again";
}

/**
 * @param {ResultInfo | undefined} r @param {PromptInfo | null} prompt
 * @param {boolean} [escHint] a refusal gets a small "Esc to clear" beside it (the student's own turn only)
 */
export function resultLine(r, prompt, escHint = false) {
  if (!r) return `<div class="result" aria-live="polite"></div>`;
  if (r.ok) {
    // A new emoji shows in the picker itself, so it needs no message.
    if (r.kind === "avatar") return `<div class="result good" aria-live="polite"></div>`;
    const text = r.kind === "ghost" ? "👻 +1 ghost point" : "✓ +1 point";
    return `<div class="result good" aria-live="polite">${text}</div>`;
  }
  const hint = escHint ? `<span class="esc-hint">Esc to clear</span>` : "";
  return `<div class="result bad" aria-live="polite">✗ ${esc(reasonText(r.reason, prompt))}${hint}</div>`;
}

/**
 * The circle with the bomb in the middle and the prompt on it, as on the projector: an oval as wide
 * as the space allows, whose measured shape (ui.ringAspect) turns the arrow to the seat. The bomb comes
 * from the motion tracker (player-page.js), or without one (as in tests) a plain bomb, lit while
 * playing. Nobody is on in Everyone at once, so there is never an arrow then.
 * @param {any} view
 * @param {PlayerUi} ui
 */
function arena(view, ui) {
  const bomb = ui.bomb ?? { lit: view.phase === "playing" && !view.paused, arrow: null, countdownMs: ui.countdownMs, fuse: null, explosion: null, tension: null };
  const nobodyOn = typeof view.mode?.current !== "string";
  const opts = { compact: true, bomb: nobodyOn ? { ...bomb, arrow: null } : bomb, centre: onBomb(view), aspect: ui.ringAspect, ...circleMoments(ui), pastWords: PAST_WORDS };
  return `<div class="arena">${renderCircle(view, opts)}</div>`;
}

/**
 * The turn line under the circle: for someone else's turn their emoji before their name, as on their
 * seat; in Everyone at once plain words, with no emoji.
 * @param {any} view
 */
function turnLine(view) {
  const mode = view.mode ?? {};
  if (typeof mode.current === "string") {
    const p = view.players.find((/** @type {any} */ x) => x.id === mode.current);
    // A current player who is not in the list (just left): the old empty line.
    return p ? `<div class="yourturn turnline">${avatarImg(p.avatar)}<span>${esc(p.nickname)}'s turn</span></div>` : `<div class="yourturn"></div>`;
  }
  return `<div class="yourturn">Everyone answers</div>`;
}

/**
 * The text box: the real input on top, its text see-through, over a mirror the page fills with the
 * typed letters as tiles (wordTiles) on every keystroke. On the student's turn it glows (my-turn);
 * waiting and as a ghost it is calm, and its placeholder says what to do.
 * With the student's hearts (batch 11) they sit inside it on the left, and the last heart gives it its
 * own look with "Last heart!" just above.
 * A ghost's box (batch 11) glows lilac with a bobbing ghost (drawn in CSS, so it bobs on through redraws).
 * During a comeback, --cb (ms since it began) lets the heart land in the box at the right moment.
 * @param {"my-turn" | "calm" | "ghost"} state @param {string} placeholder @param {ReturnType<typeof boxHearts> | null} [hearts]
 * @param {number | null} [cb]
 */
const wordBox = (state, placeholder, hearts = null, cb = null) =>
  (hearts && hearts.lives === 1 && cb === null ? `<div class="last-heart-label">Last heart!</div>` : "")
  + (hearts
    ? `<div class="wordbox has-hearts${hearts.lives === 1 && cb === null ? " last-heart" : ""}" style="--hearts:${hearts.n}${cb === null ? "" : `;--cb:${cb}`}">`
      // The box's red glow is its own layer, drawn anew each time as the hearts are (the box itself is kept).
      + (hearts.breakMs === null ? "" : `<span class="box-hurt" data-swap style="--t:-${hearts.breakMs}ms"></span>`)
      + hearts.html
    : `<div class="wordbox${state === "ghost" ? " ghost-box" : ""}">`)
  + `<div id="word-tiles" class="word-tiles" aria-hidden="true"></div>`
  + `<input id="word" class="word ${state}" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="40" placeholder="${placeholder}" aria-label="Your word"></div>`;

/** The rule's lead for each kind of prompt, in the word box's hint (polish batch 1). */
const RULE = { contains: "A word with", starts: "A word that starts with", ends: "A word that ends with" };

/**
 * The rule, written in the word box as its hint: "A word with PAN…" (polish batch 1). The bomb leaves
 * "CONTAINS" off in a contains-only room, so every box (on the turn, waiting and as a ghost) says it.
 * Null with no prompt, so the box keeps its old wording.
 * @param {{ text?: unknown, type?: unknown } | null | undefined} prompt
 * @returns {string | null}
 */
export function ruleHint(prompt) {
  if (!prompt || typeof prompt.text !== "string" || prompt.text === "" || typeof prompt.type !== "string" || !Object.hasOwn(RULE, prompt.type)) return null;
  return `${RULE[/** @type {keyof typeof RULE} */ (prompt.type)]} ${esc(prompt.text.toUpperCase())}…`;
}

/**
 * What the text box shows: the typed letters as tiles, with a steady caret where the cursor is.
 * The cursor position is an input's selectionStart (UTF-16 units); a letter made of two units (an
 * emoji) is never split, and a junk position puts the caret at the end.
 * A word just sent with Enter (batch 11) shows as sending tiles, with no caret, until its answer comes.
 * @param {string} value
 * @param {number} caret
 * @param {boolean} [sending]
 * @returns {string}
 */
export function wordTiles(value, caret, sending = false) {
  if (sending) return `<span class="sending">${tiles(String(value))}</span>`;
  const chars = Array.from(String(value));
  const units = chars.reduce((n, c) => n + c.length, 0);
  const at = Number.isInteger(caret) && caret >= 0 && caret <= units ? caret : units;
  let split = 0;
  for (let used = 0; split < chars.length && used < at; split++) used += chars[split].length;
  const before = chars.slice(0, split).join("");
  const after = chars.slice(split).join("");
  return `${before ? tiles(before) : ""}<span class="caret"></span>${after ? tiles(after) : ""}`;
}

/**
 * @param {any} view a playerView from the server
 * @param {PlayerUi} ui
 * @returns {string}
 */
export function renderPlayer(view, ui) {
  const banner = ui.status !== "open" && ui.status !== "connecting" ? `<div class="banner">Reconnecting...</div>` : "";
  const body = screen(view, ui);
  const running = view.phase === "playing" || view.phase === "paused";
  const sudden = running && view.suddenDeath === true ? `<span class="sd-tag">SUDDEN DEATH</span>` : "";
  return `${banner}<header class="top">${renderLogo("small")}<span class="who ${nameClass(view.me.nickname)}">${esc(view.me.nickname)}</span>${sudden}<span class="room">Room ${esc(view.code)}</span></header>${body}`;
}

/**
 * Sudden death's (or Groups' final's) announcement as a line in the status area, when the circle has
 * two rings (with one it shows under the bomb). @param {any} view @param {PlayerUi} ui
 */
function suddenStatus(view, ui) {
  if (seatedPlayers(view).length <= ONE_RING_MAX) return "";
  return finalStatus(view) || (typeof ui.suddenAnnounce === "number" ? suddenLine("p", "sd-line") : "");
}

/**
 * Groups' notes for the student's own circle: through to the final (their circle has closed), and which
 * other circle they are watching. The watching note promises silent answers only when the student can
 * give one (never a ghost, the out screen, or with Silent answers off). Empty in every other mode.
 * @param {any} view
 */
function circleNotes(view) {
  const me = view.me;
  const through = me.through === true ? `<p class="hint through-note">You're through to the final!</p>` : "";
  const silent = me.canAnswerSilently === true ? " You can answer silently for points." : "";
  const watching = typeof me.watching === "number" || typeof me.watching === "string"
    ? `<p class="hint watching-note">Watching group ${esc(me.watching)}.${silent}</p>` : "";
  return through + watching;
}

/** Groups' final's announcement as a line, with two rings only (with one it shows under the bomb). @param {any} view */
function finalStatus(view) {
  const finalists = seatedPlayers(view).length > ONE_RING_MAX ? finalNames(view) : null;
  return finalists === null ? "" : finalLine("p", "final-line", finalists);
}

/**
 * The student's score, for the top corner (batch 11: the hearts are in the text box). A ghost's corner
 * shows their ghost points in place of the frozen score.
 * @param {any} me @param {number} [ghostPoints]
 */
function corner(me, ghostPoints) {
  const score = ghostPoints === undefined ? `Score <b>${esc(me.score)}</b>` : `Ghost points <b>${esc(ghostPoints)}</b>`;
  return `<div class="corner"><span class="score">${score}</span></div>`;
}

/** The heart drawn in the text box (viewBox 0 0 24 22), the same on every laptop. */
const HEART_PATH = "M12 20.5 3.4 12.2C1 9.8 1 6 3.4 3.7a5.6 5.6 0 0 1 8 0l.6.6.6-.6a5.6 5.6 0 0 1 8 7.9Z";
/**
 * A heart. With `clock` (its endless animation's period in ms) the page keeps that animation going
 * across redraws (player-page.js sets its delay from the clock).
 * @param {string} cls @param {number} [clock]
 */
const heartSvg = (cls, clock) => `<svg class="${cls}"${clock ? ` data-clock="${clock}"` : ""} viewBox="0 0 24 22" aria-hidden="true"><path d="${HEART_PATH}"/></svg>`;
/** The last heart's beat (style.css: last-beat 1.4s). */
const LAST_BEAT_MS = 1400;
/** A whole number from 0 to 10, from anything a view or the page might hold. @param {unknown} n */
const count = (n) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(Math.floor(n), 10)) : 0);

/** How long the own heart breaks in the box (motion.js HEART_BOX_MS). */
const HEART_BOX_MS = 1500;
/** How long a bonus heart pops into the box (motion.js HEART_UP_MS, part B). */
const HEART_UP_MS = 800;
/** How long the comeback plays (knockout-moments.js COMEBACK_MS). */
const COMEBACK_MS = 3100;

/**
 * The heart breaking (batch 11): the empty outline left behind, the whole heart swelling with a crack
 * drawn down it, and two halves that fall. CSS runs it from --t, the elapsed time as a negative delay.
 * @param {number} ms
 */
const breakingHeart = (ms) => `<span class="breaking" style="--t:-${ms}ms">`
  + `<svg class="ghosted" viewBox="0 0 24 22" aria-hidden="true"><path d="${HEART_PATH}"/></svg>`
  + `<svg class="whole" viewBox="0 0 24 22" aria-hidden="true"><path d="${HEART_PATH}"/></svg>`
  + `<svg class="whole" viewBox="0 0 24 22" aria-hidden="true"><path class="crackline" d="M12 4.2 10.6 8.6 13.2 12.2 11.4 17.6"/></svg>`
  + `<svg class="l" viewBox="0 0 24 22" aria-hidden="true"><path d="${HEART_PATH}"/></svg>`
  + `<svg class="r" viewBox="0 0 24 22" aria-hidden="true"><path d="${HEART_PATH}"/></svg></span>`;

/**
 * The student's hearts for the text box: `lives` filled, then empty outlines up to `max`. While the
 * own heart breaks (`breakMs`, from motion.ownHeart()), the heart just after the filled ones breaks.
 * While a bonus heart comes (`upMs`, from motion.ownHeartUp(), part B), the newest filled heart pops in with "+1".
 * With `beat` (not during a comeback, whose heart has its own animation), a last heart beats on the clock.
 * @param {unknown} lives @param {unknown} max @param {unknown} [breakMs] @param {unknown} [upMs] @param {boolean} [beat]
 * @returns {{ html: string, n: number, lives: number, breakMs: number | null }}
 */
export function boxHearts(lives, max, breakMs, upMs, beat = false) {
  const have = count(lives);
  const b = typeof breakMs === "number" && Number.isFinite(breakMs) && breakMs >= 0 && breakMs < HEART_BOX_MS && have < 10 ? Math.floor(breakMs) : null;
  const u = b === null && have > 0 && typeof upMs === "number" && Number.isFinite(upMs) && upMs >= 0 && upMs < HEART_UP_MS ? Math.floor(upMs) : null;
  const n = Math.max(have + (b === null ? 0 : 1), count(max));
  const clock = beat === true && have === 1 && u === null ? LAST_BEAT_MS : undefined;
  const filled = (/** @type {number} */ i) => (u !== null && i === have - 1 ? `<span class="gaining" style="--t:-${u}ms">${heartSvg("hrt")}</span>` : heartSvg("hrt", clock));
  const icons = Array.from({ length: n }, (_, i) => (i < have ? filled(i) : i === have && b !== null ? breakingHeart(b) : heartSvg("hrt empty"))).join("");
  const minus = b === null ? "" : `<span class="minus-one" style="--t:-${b}ms;--at:${have}">−1</span>`;
  const plus = u === null ? "" : `<span class="plus-one" style="--t:-${u}ms;--at:${have - 1}">+1</span>`;
  return { html: `<span class="box-hearts" data-swap aria-label="${have} of ${n} lives">${icons}${minus}${plus}</span>`, n, lives: have, breakMs: b };
}

/**
 * The bonus letters as small tiles: a used letter lit, a letter still needed outlined, in the setting's
 * order. Nothing when none are left, unless the extra heart is saved (full hearts, part B): then every
 * tile is lit and the line says so. Without the full list it draws the letters left, all outlined.
 * After a lost heart (`pending`) it says the next word on their turn brings it.
 * @param {string[]} all @param {string[]} left @param {boolean} [saved] @param {boolean} [pending]
 */
export function bonusTiles(all, left, saved = false, pending = false) {
  const tile = (/** @type {string} */ l, /** @type {boolean} */ got) => `<span class="lt${got ? " got" : ""}">${esc(String(l).toUpperCase())}</span>`;
  if (saved === true && Array.isArray(all) && all.length) {
    const line = pending === true ? "coming with your next word on your turn." : "saved. You get it after you lose one.";
    return `<div class="letters"><span class="letters-k">Extra <span class="heart">❤</span> ${line}</span><span class="letters-v">${all.map((l) => tile(l, true)).join("")}</span></div>`;
  }
  if (!Array.isArray(left) || !left.length) return "";
  const row = Array.isArray(all) ? all.map((l) => tile(l, !left.includes(l))) : left.map((l) => tile(l, false));
  return `<div class="letters"><span class="letters-k">Use every letter for an extra <span class="heart">❤</span></span><span class="letters-v">${row.join("")}</span></div>`;
}

/** @param {any} view @param {PlayerUi} ui */
function screen(view, ui) {
  const me = view.me;
  const prompt = view.prompt;
  const mine = view.players.find((/** @type {any} */ p) => isMe(view, p));

  if (view.phase === "lobby") return renderLobby(view, ui, "lobby");

  if (view.phase === "results") return results(view, ui);

  const paused = view.paused ? `<div class="banner">Paused by the host</div>` : "";

  if (mine?.spectator) return renderLobby(view, ui, "spectator");

  // Sudden death: no bonus hearts, so the bonus letters' "Extra ❤" lines would no longer be true.
  const letters = view.suddenDeath === true ? "" : bonusTiles(me.bonusLetters, me.bonusLeft, me.bonusSaved === true, me.bonusPending === true);

  // Batch 11: just knocked out. The last heart breaks in the box first, then "You're out!" (an alive
  // student never gets it, whatever the page holds).
  if (ui.out && me.alive === false) {
    if (ui.out.lead) return waitingScreen(view, ui, paused, "");
    return outScreen(me, view, ui, paused);
  }

  if (me.activity) {
    const a = me.activity;
    const ghostPoints = typeof a.ghostPoints === "number" && Number.isFinite(a.ghostPoints) ? a.ghostPoints : 0;
    // The meter while a comeback is possible: none with comebacks off in the settings or once closed.
    const meter = a.comebackOn === true && a.comebackAvailable === true ? backMeter(a.streak, a.comebackStreak, false) : "";
    return `<main class="ghost">${ghostLook("", null)}${paused}${corner(me, ghostPoints)}${arena(view, ui)}`
      + `<div class="status">${turnLine(view)}<p class="hint ghost-say">${view.suddenDeath === true ? "Sudden death: no comebacks. Keep answering for ghost points" : "You're a ghost: keep answering for ghost points"}</p>${suddenStatus(view, ui)}${circleNotes(view)}</div>`
      + `${wordBox("ghost", ruleHint(prompt) ?? "Ghost answer…")}${resultLine(ui.lastResult, prompt)}${meter}</main>`;
  }

  if (!me.alive) {
    return `<main class="out">${paused}${corner(me)}${arena(view, ui)}`
      + `<div class="outmsg"><h1>You're out</h1><p>Watch the rest of the game. You'll be back in the next one.</p>${finalStatus(view)}${circleNotes(view)}</div></main>`;
  }

  const cb = comebackMs(ui.comeback);
  if (me.isOn) {
    // data-turn-start marks the start of a turn; the pulse itself runs in CSS as main.turn-on appears.
    return `<main class="turn-on${cb === null ? "" : " comeback"}" data-turn-start>${comebackLook(cb, ui.comebackNeed)}${paused}${corner(me)}${arena(view, ui)}${comebackMoment(cb)}`
      + `<div class="status"><div class="yourturn">YOUR TURN!</div>${suddenStatus(view, ui)}${circleNotes(view)}</div>`
      + `${wordBox("my-turn", ruleHint(prompt) ?? "type a word...", boxHearts(me.lives, ui.maxLives, ui.heartBreak, ui.heartUp, cb === null), cb)}${resultLine(ui.lastResult, prompt, ui.escHint === true)}${letters}</main>`;
  }
  return waitingScreen(view, ui, paused, letters);
}

/**
 * Someone else's turn (or Everyone at once): the calm box with the student's hearts.
 * @param {any} view @param {PlayerUi} ui @param {string} paused @param {string} letters
 */
function waitingScreen(view, ui, paused, letters) {
  const me = view.me;
  const cb = ui.out ? null : comebackMs(ui.comeback);
  // The sound upgrade: the turn waits for the game start's (or Sudden death's) bell. The box opens with it.
  const ready = typeof view.startsInMs === "number" ? (view.mode?.current === me.id && typeof me.id === "string" ? "Get ready: you start!" : "Get ready…") : null;
  const hint = ready ?? (me.canAnswerSilently ? "You can answer silently for points" : "Wait for your turn");
  // Groups: watching another circle, the watching note says it (once, and only if they can answer
  // silently; there is no turn to wait for in that circle); the bell's "Get ready…" still shows.
  const watchingNote = typeof me.watching === "number" || typeof me.watching === "string";
  const hintLine = watchingNote && ready === null ? "" : `<p class="hint">${hint}</p>`;
  // Random with "You're next!" on: only this student's own view says so (never the projector).
  const nextUp = me.next === true && me.alive !== false && !me.isOn ? `<p class="next-up">You're next!</p>` : "";
  const placeholder = ready ?? (me.canAnswerSilently ? ruleHint(view.prompt) ?? "Answer silently..." : "Wait for your turn");
  return `<main class="waiting${cb === null ? "" : " comeback"}">${comebackLook(cb, ui.comebackNeed)}${paused}${corner(me)}${arena(view, ui)}${comebackMoment(cb)}`
    + `<div class="status">${turnLine(view)}${nextUp}${hintLine}${suddenStatus(view, ui)}${circleNotes(view)}</div>`
    + `${wordBox("calm", placeholder, boxHearts(me.lives, ui.maxLives, ui.heartBreak, ui.heartUp, cb === null), cb)}${resultLine(ui.lastResult, view.prompt)}${letters}</main>`;
}

/** The ghost's wavy hem, along the bottom of the screen (viewBox 0 0 100 4). */
const HEM = `M0 0.4 Q2.5 4 5 0.4${Array.from({ length: 19 }, (_, i) => ` T${(i + 2) * 5} 0.4`).join("")}`;

/**
 * The ghost look (batch 11): a night sky with faint stars, a glowing outline that turns the whole
 * screen into a ghost (a rounded top, a wavy hem) and the GHOST tab at the top. While a comeback
 * plays it fades (`fadeMs`, ms since the comeback began), with `extra` (the full meter and the flying heart) in it.
 * @param {string} extra @param {number | null} fadeMs
 */
const ghostLook = (extra, fadeMs) =>
  `<div class="ghost-look${fadeMs === null ? "" : " fading"}" aria-hidden="true"${fadeMs === null ? "" : ` style="--t:-${fadeMs}ms"`}>`
  + `<div class="ghost-sky"><i class="stars" data-clock="8000"></i><i class="stars s2" data-clock="11000"></i></div>`
  + `<div class="ghost-outline"><svg class="ghost-hem" viewBox="0 0 100 4" preserveAspectRatio="none"><path d="${HEM}"/></svg></div>`
  + `<div class="ghost-tab">👻 GHOST</div>${extra}</div>`;

/**
 * "Back in the game": a circle for each prompt the comeback needs, those answered in a row ticked
 * off, then a heart. `full` is the comeback's first moment, every circle ticked.
 * @param {unknown} streak @param {unknown} need @param {boolean} full
 */
function backMeter(streak, need, full) {
  const n = count(need);
  if (n === 0) return "";
  const have = full ? n : count(streak);
  const circles = Array.from({ length: n }, (_, i) => (i < have ? `<span class="c on"></span>` : `<span class="c"></span>`)).join("");
  return `<div class="back-meter${full ? " full" : ""}">Back in the game<span class="icons">${circles}${heartSvg("hrt")}</span></div>`;
}

/** The comeback's clock from the page (knockout-moments.js), or null outside it. @param {unknown} ms */
const comebackMs = (ms) => (typeof ms === "number" && Number.isFinite(ms) && ms >= 0 && ms < COMEBACK_MS ? Math.floor(ms) : null);

/**
 * The ghost look fading away on a comeback, with the meter full and the heart flying from it into the box.
 * @param {number | null} cb @param {unknown} [need] the prompts the ghost needed (ui.comebackNeed)
 */
const comebackLook = (cb, need = 3) => (cb === null ? "" : ghostLook(`${backMeter(need, need, true)}${heartSvg("hrt flyer")}`, cb));

/**
 * "You're back! ❤" with a small burst, over the screen, as the ghost look fades.
 * @param {number | null} cb
 */
// Placed between the circle and the status line (a zero-height row), so "You're back!" sits just above
// whose turn it is in every window and never covers it (polish batch 1).
const comebackMoment = (cb) => (cb === null ? ""
  : `<div class="comeback-moment" style="--t:-${cb}ms"><span class="back-msg">You're back! <b>❤</b></span>`
    + `<span class="burst">${Array.from({ length: 8 }, (_, i) => `<i style="--a:${i * 45}deg"></i>`).join("")}</span></div>`);

/**
 * "You're out!" (batch 11): the circle dimmed, big words, and the text box turned into a glowing button
 * the student clicks (or presses Enter on, after a second: player-page.js) to go on. As a ghost it
 * shows the comeback circles while a comeback is possible; with Just watch (no activity) it says to
 * watch the rest, with OK.
 * @param {any} me @param {any} view @param {PlayerUi} ui @param {string} paused
 */
function outScreen(me, view, ui, paused) {
  const keys = `<span class="sub">Click here or press <span class="keycap">Enter ⏎</span></span>`;
  let line;
  let circles = "";
  let button;
  if (me.activity) {
    const a = me.activity;
    const need = count(a.comebackStreak);
    if (a.comebackOn === true && a.comebackAvailable === true && need > 0) {
      circles = `<div class="out-circles" aria-hidden="true">${`<span class="pip"></span>`.repeat(need)}<span class="to">›</span>${heartSvg("hrt")}</div>`;
      line = need === 1 ? "Answer 1 prompt to come back" : `Answer ${need} prompts in a row to come back`;
    } else {
      line = "Keep answering for ghost points";
    }
    button = `<button type="button" class="out-button" data-clock="1600">👻 Keep playing as a ghost ${keys}</button>`;
  } else {
    line = "Watch the rest of the game. You'll be back in the next one.";
    button = `<button type="button" class="out-button watch" data-clock="1600">OK ${keys}</button>`;
  }
  return `<main class="knocked">${paused}${arena(view, ui)}<div class="out-dim"></div>`
    + `<div class="out-plain"><h1 class="out-big">You're out!</h1>${circles}<p class="out-small">${line}</p></div>${button}</main>`;
}

/**
 * The results on a laptop, through both of the projector's steps: the student's own private "Your
 * game" card, beside the finale (render-finale.js) in the student's own circle (their seat has .me).
 * It plays once and stays on its end picture: laptops have no cards step and no wall. With no places
 * (the host ended the game), the winner's card as before, which says "No winner this time".
 * @param {any} view @param {PlayerUi} ui
 */
function results(view, ui) {
  const winners = winnersOf(view);
  const won = winners.some((/** @type {any} */ p) => isMe(view, p));
  const youWon = won ? `<p class="youwon">You won!</p>` : "";
  const places = Array.isArray(view.results?.places) ? view.results.places : [];
  let left;
  if (places.length) {
    const ring = renderFinale(view, { elapsedMs: ui.finale?.elapsedMs ?? null, compact: true, aspect: ui.ringAspect, meId: view.me?.id });
    left = `<section class="r-two r-finale">${ring}${youWon}</section>`;
  } else {
    const title = winners.length ? `${trophyImg()}${winners.length > 1 ? "Winners" : "Winner"}` : "Game over";
    // --n (the longest winner's letters) lets one row of name tiles shrink to the card's width.
    const n = Math.max(1, ...winners.map((/** @type {any} */ p) => Array.from(p.nickname).length));
    left = `<section class="r-two win"><h2 class="r-band">${title}</h2><div class="p-podium" style="--n:${n}">${podium(view, ui.win ?? null)}</div>${youWon}</section>`;
  }
  return `<main class="results"><div class="r-cards">${left}`
    + `${renderSummaryCard(view)}</div><p class="hint">Game over. Waiting for the next game…</p></main>`;
}
