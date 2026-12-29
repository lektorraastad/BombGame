// The circle: every player's seat around the bomb, shared by the projector and the student screens.
// Pure: returns an HTML string, and every piece of player text goes through esc() (here or in
// tiles.js). Sizes come from style.css (--seat-size on .circle), so the same markup works on the
// projector and, with "compact", on a laptop.
import { esc } from "./escape.js";
import { shortAttr } from "./fit-names.js";
import { arrowAt, renderBomb } from "./bomb.js";
import { avatarImg } from "./avatars.js";
import { seatPosition, seatedPlayers, screenAngle, ONE_RING_MAX } from "./circle-geometry.js";
import { tiles, matchedTiles, matchedText, promptLabel, shortestFirst } from "./tiles.js";

/** Groups: the tag on the seat of a closed circle's student through to the final (approved words). */
export const THROUGH_TAG = "Through to the final";

/** Groups' final: the tag in the final and the changeover's announcement (approved words). */
export const FINAL_TITLE = "THE FINAL";
/** How long the final's announcement takes to pop in (style.css final-announce). */
const FINAL_ENTER_MS = 600;
/** Names longer than this all together (with their separators) are drawn smaller under the bomb, to fit about two lines. */
const FINAL_NAMES_LONG = 72;
/** Longer than this (Start the final now with up to 20), the names step down once more. */
const FINAL_NAMES_LONGER = 200;

/**
 * The finalists' names for the changeover's announcement, in the final's order: only while Groups'
 * final holds its first turn (startsInMs) and Sudden death isn't on (its own bell wait). Null otherwise.
 * The names are not escaped here. @param {any} view a projector or player view
 * @returns {string[] | null}
 */
export function finalNames(view) {
  const mode = view?.mode;
  if (mode?.phase !== "final" || view.suddenDeath === true) return null;
  if (typeof view.startsInMs !== "number" || !(view.startsInMs > 0)) return null;
  const players = Array.isArray(view.players) ? view.players : [];
  const ids = Array.isArray(mode.finalists) ? mode.finalists : [];
  return ids.map((/** @type {unknown} */ id) => players.find((/** @type {any} */ p) => p?.id === id)?.nickname).filter((/** @type {unknown} */ n) => typeof n === "string");
}

/**
 * The final's announcement as one line, for a final of more than 20 (Start the final now) whose inner
 * ring sits under the bomb: on the projector's bottom line, on a laptop in the status area.
 * @param {string} tag @param {string} cls @param {string[]} names
 */
export const finalLine = (tag, cls, names) => `<${tag} class="${cls}" role="status"><span class="final-word">${FINAL_TITLE}</span> ${names.map(esc).join(" · ")}</${tag}>`;

/** Sudden death's announcement (approved words). */
export const SUDDEN_TITLE = "SUDDEN DEATH";
export const SUDDEN_SUB = "One heart each. Short fuses.";

/**
 * Sudden death's announcement as one line, for where the circle has no room under the bomb (two
 * rings): on the projector's bottom line, on a laptop in the status area.
 * @param {string} tag @param {string} cls
 */
export const suddenLine = (tag, cls) => `<${tag} class="${cls}" role="status"><span class="sd-word">${SUDDEN_TITLE}</span> ${SUDDEN_SUB}</${tag}>`;

/**
 * @typedef {{
 *   compact: boolean,                              // the smaller student-screen circle
 *   bomb: import("./bomb.js").BombState,
 *   centre: string,                                // trusted HTML on the bomb (the caller escapes its text)
 *   popElapsed?: (pid: string) => number | null,   // ms since this player joined, while their pop runs
 *   aspect?: number,                               // the box's width / height, measured by the page (the oval on both screens)
 *   word?: WordMoment,                             // motion.word(): the correct Classic word flying to its seat
 *   refused?: RefusedMoment,                       // motion.refused(): the current player's word was refused
 *   hearts?: Map<string, number>,                  // motion.hearts(): player id to ms since they lost a heart
 *   heartUps?: Map<string, number>,                // motion.heartUps(): player id to ms since a bonus heart came (part B)
 *   sparks?: Map<string, Spark>,                   // motion.sparks(): player id to a silent or ghost answer's spark
 *   examples?: string[] | null,                    // the example words to show under the bomb, or null
 *   examplesMs?: number | null,                    // motion.examplesElapsed(): how long they have shown (they fade at the end of their 4 s)
 *   examplesPrompt?: PromptInfo | null,            // the prompt the examples answer (the label names it), or null
 *   pastWords?: "text" | "tiles",                  // each seat's last word as plain text or as tiles (the default)
 *   start?: { ready: boolean, hotMs?: number },    // the projector's lobby: the bomb is the Start button (disabled until ready); hotMs: pointed at that long ago (it grows)
 *   suddenAnnounce?: number | null,                // motion.suddenAnnounce(): ms since sudden death started, while its announcement shows
 *   finalAnnounce?: number | null,                 // motion.finalAnnounce(): ms since Groups' final began (its announcement pops in), else null
 *   seatButtons?: boolean,                         // the host's lobby: every seat is a button (data-seat = the public player id)
 *   nameBox?: { pid: string, armed: boolean, error: string } | null,  // the host's lobby: the box open at that seat
 *   noBomb?: boolean,                              // Groups: a closed circle has no bomb (the centre stays empty)
 *   through?: string | null,                       // Groups: this player's seat has the "Through to the final" tag
 * }} CircleOptions
 */
/** @typedef {ReturnType<import("./motion.js").createMotion>} Motion */
/** @typedef {ReturnType<Motion["word"]>} WordMoment */
/** @typedef {ReturnType<Motion["refused"]>} RefusedMoment */
/** @typedef {{ elapsedMs: number, ghost: boolean }} Spark */
/** @typedef {import("./tiles.js").PromptInfo} PromptInfo */

/**
 * The moments for the circle, from a page's UI options (the projector's or the laptop's). The
 * examples are only the ones the page says to show now (motion.examplesShown): left out, none.
 * @param {{ word?: WordMoment, refused?: RefusedMoment, hearts?: Map<string, number>, heartUps?: Map<string, number>, sparks?: Map<string, Spark>, examples?: string[] | null, examplesPrompt?: PromptInfo | null, examplesMs?: number | null, suddenAnnounce?: number | null, finalAnnounce?: number | null }} ui
 * @returns {Pick<CircleOptions, "word" | "refused" | "hearts" | "heartUps" | "sparks" | "examples" | "examplesPrompt" | "examplesMs" | "suddenAnnounce" | "finalAnnounce">}
 */
export function circleMoments(ui) {
  return {
    word: ui.word ?? null, refused: ui.refused ?? null, hearts: ui.hearts, heartUps: ui.heartUps, sparks: ui.sparks,
    examples: ui.examples ?? null, examplesPrompt: ui.examplesPrompt ?? null, examplesMs: ui.examplesMs ?? null, suddenAnnounce: ui.suddenAnnounce ?? null,
    finalAnnounce: ui.finalAnnounce ?? null,
  };
}

/**
 * A name's class, by its length: names are 2 to 16 characters, and a long one gets smaller text in
 * steps (style.css), so it stays on one line. Emoji count as one character. Used for the seats, the
 * laptop's top-left name and the lobby's name plate.
 * @param {string} nickname
 * @returns {string}
 */
export function nameClass(nickname) {
  const n = Array.from(typeof nickname === "string" ? nickname : "").length;
  return n > 14 ? "name long-3" : n > 12 ? "name long-2" : n > 10 ? "name long-1" : "name";
}

/** Names longer than this are long (nameClass steps them down). */
const SHORT_NAME_MAX = 10;
/** Seats whose middles are closer than this in height (% of the circle's height) can meet side by side: about two seat sizes. */
const SAME_HEIGHT = { oneRing: 9, twoRings: 6 };
/** The same beside a short name on one ring: only its emoji and name can be met, not a past word as wide as the seat. */
const SAME_HEIGHT_SHORT = 7;
/** Room kept clear between two seats, in % of the circle's width. */
const SEAT_GAP = 0.5;

/** A short name's plate: its padding, in seat ems. */
const SHORT_PAD = 0.9;

/** About how wide a name's letters are in Rubik 800, in ems, never less than they are. @param {string} name */
function lettersWide(name) {
  let em = 0;
  for (const c of name) {
    if (/[iljI.' ]/.test(c)) em += 0.35;
    else if (/[frt-]/.test(c)) em += 0.5;
    else if (/[mwMWæÆ]/.test(c)) em += 1;
    else if (/[a-zß-ÿ]/.test(c)) em += 0.67;
    else if (/[A-Z0-9_À-Þ]/.test(c)) em += 0.76;
    else em += 1.3; // an emoji, or an alphabet the font doesn't have
  }
  return em;
}

/**
 * How wide each seat may be, as a CSS length, so a long name never meets a seat beside it at a similar
 * height (the top and bottom of the oval). Both seats are centred on their places. Beside another long
 * name each gets the horizontal distance between their middles; beside a short one the long name gets
 * all the short one leaves (twice the distance, less the short seat: --seat-rest is what a seat needs
 * beside its name, and --seat-gaps the part of that which is empty at its two ends). Less a small gap each time, and the tightest neighbour counts. Every other seat gets
 * null (no limit), a short name always: a long name shrinks first, and only one in a tight spot is then
 * shortened (fit-names.js) or cut with "…".
 * @param {unknown[]} nicknames the seated players' nicknames, in seat order
 * @returns {(string | null)[]}
 */
export function seatRooms(nicknames) {
  const n = nicknames.length;
  const letters = nicknames.map((nick) => (typeof nick === "string" ? Array.from(nick).length : 0));
  const pos = nicknames.map((_, i) => seatPosition(i, n));
  const near = n > ONE_RING_MAX ? SAME_HEIGHT.twoRings : SAME_HEIGHT.oneRing;
  return pos.map((a, i) => {
    if (letters[i] <= SHORT_NAME_MAX) return null;
    let besideLong = Infinity;
    /** @type {string[]} */
    const limits = [];
    pos.forEach((b, j) => {
      if (j === i || Math.abs(a.top - b.top) >= near) return;
      const dist = Math.abs(a.left - b.left);
      const short = letters[j] <= SHORT_NAME_MAX;
      if (!short) besideLong = Math.min(besideLong, dist - SEAT_GAP);
      // Further off than two seats are ever wide: no limit to write.
      else if (dist < 30 && Math.abs(a.top - b.top) < Math.min(near, SAME_HEIGHT_SHORT)) {
        const name = typeof nicknames[j] === "string" ? /** @type {string} */ (nicknames[j]) : "";
        limits.push(`calc(${(2 * (dist - SEAT_GAP)).toFixed(2)}cqw - (var(--seat-rest) - 2 * var(--seat-gaps) + ${(SHORT_PAD + lettersWide(name)).toFixed(2)}) * var(--seat-em))`);
      }
    });
    if (Number.isFinite(besideLong)) limits.unshift(`calc(${Math.max(0, besideLong).toFixed(2)}cqw + var(--seat-gaps) * var(--seat-em))`);
    return limits.length === 0 ? null : limits.length === 1 ? limits[0] : `min(${limits.join(", ")})`;
  });
}

/** A seat's room as an inline style declaration, or nothing. @param {string | null} room */
export const roomStyle = (room) => (room === null ? "" : `;--room:${room}`);

/** @param {unknown} n */
const hearts = (n) => "❤".repeat(Math.max(0, Math.min(Math.floor(Number(n)) || 0, 10)));

/** A moment's elapsed time as a whole number of ms, or null when it isn't a usable number. @param {unknown} v */
const msOf = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : null);
/** The style that starts an animation part-way through. @param {number} ms */
const late = (ms) => `animation-delay:-${ms}ms`;

/** The heart cracking in two: two halves of one heart, drawn only while motion is allowed. @param {number} ms */
const crack = (ms) =>
  `<span class="crack" style="${late(ms)}" aria-hidden="true"><span class="crack-l">❤</span><span class="crack-r">❤</span></span>`;

/** A bonus heart's "+1", drawn only while motion is allowed (part B). @param {number} ms */
const gain = (ms) => `<span class="gain" style="${late(ms)}" aria-hidden="true">+1</span>`;

/** The spark's six star points, at these angles round the emoji. */
const SPARK_POINTS = [0, 60, 120, 180, 240, 300].map((a) => `<i style="--a:${a}deg"></i>`).join("");

/**
 * A silent or ghost answer's spark: a ring and six star points from the emoji, the same every time.
 * It carries no text at all, so it can never show the word. Nothing for junk. @param {unknown} s
 */
function spark(s) {
  const ms = s && typeof s === "object" ? msOf(/** @type {any} */ (s).elapsedMs) : null;
  if (ms === null) return "";
  const ghost = /** @type {any} */ (s).ghost === true;
  return `<span class="spark${ghost ? " ghost" : ""}" style="${late(ms)}" aria-hidden="true"><span class="ring"></span>${SPARK_POINTS}</span>`;
}

/**
 * The spotlight: the current player's live typing, large under the bomb. It shows in Classic (someone
 * is on) while there is typing, with one ring of seats; with two rings the inner ring sits there, so
 * the typing stays under the seat.
 * @param {any} view @param {number} seatCount
 * @returns {string | null} the typed text, or null when there is no spotlight
 */
export function spotlightText(view, seatCount) {
  if (typeof view?.mode?.current !== "string" || typeof view.typing !== "string") return null;
  return seatCount <= ONE_RING_MAX ? view.typing : null;
}

/**
 * The word under a player's name: their live typing during their own turn (unless the spotlight
 * shows it, then nothing), otherwise the last word they played, with the prompt's letters raised
 * (tiles) or bold (`text`: plain text is history, tiles are live). In text --n counts the letters,
 * so style.css can shrink a long word. `shake` is the refused moment's ms when this seat's typing
 * shakes; `land` the correct word's moment for this seat: it lands from the spotlight ("landing")
 * or just pops in ("pop-in").
 * @param {any} view @param {any} p @param {string | null} spot
 * @param {number | null} shake @param {null | { ms: number, flight: boolean }} land @param {boolean} text
 */
function word(view, p, spot, shake, land, text) {
  if (p.id === view.mode?.current && spot !== null) return "";
  if (p.id === view.mode?.current && typeof view.typing === "string") {
    const sh = shake === null ? `<span class="typing">` : `<span class="typing shake" style="${late(shake)}">`;
    return `${sh}${tiles(view.typing)}<span class="caret"></span></span>`;
  }
  const last = p.lastWord;
  if (last && typeof last.word === "string") {
    const styles = [land === null ? "" : late(land.ms), text ? `--n:${Array.from(last.word).length}` : ""].filter(Boolean).join(";");
    const cls = land === null ? "last-word" : `last-word ${land.flight ? "landing" : "pop-in"}`;
    const open = styles ? `<span class="${cls}" style="${styles}">` : `<span class="${cls}">`;
    return `${open}${text ? matchedText(last.word, last.prompt) : matchedTiles(last.word, last.prompt)}</span>`;
  }
  return "";
}

/**
 * The example words under the bomb, in the spotlight's place, on letter tiles. With the prompt they
 * answer, the label names it (FOR "APP" · COULD HAVE SAID), the words go shortest first and their
 * prompt letters are raised; without one (an older server) it is the plain label, in the given order.
 * --n counts their letters and the gaps between them, so a long set gets smaller tiles and stays
 * clear of the seats. With `ms` (the time they have shown) they fade at the end of their 4 s.
 * @param {string[]} words @param {PromptInfo | null | undefined} prompt @param {number | null} ms
 */
function spotExamples(words, prompt, ms) {
  const label = promptLabel(prompt);
  const list = label ? shortestFirst(words) : words;
  const n = list.reduce((sum, w) => sum + Array.from(w).length, 0) + 2 * (list.length - 1);
  // --n sits on the outer box, whose font size reads it (the row and the label inherit the size).
  return `<div class="spot-examples" style="--n:${n}${ms === null ? "" : `;animation-delay:-${ms}ms`}"><span class="spot-examples-label">${label ? `${label} · COULD HAVE SAID` : "Could have said"}</span>`
    + `<div class="spot-examples-row">${list.map((w) => (label ? matchedTiles(w, prompt) : tiles(w))).join("")}</div></div>`;
}

/**
 * @param {any} view a projector or player view
 * @param {CircleOptions} opts
 * @returns {string}
 */
export function renderCircle(view, opts) {
  const seated = seatedPlayers(view);
  const n = seated.length;
  const current = view?.mode?.current;
  const oneRing = n <= ONE_RING_MAX;
  // The example words take the spotlight's place under the bomb (one ring only: with two, the inner
  // ring sits there and the projector keeps them on its bottom line). Live typing always wins the
  // spotlight back: the examples show only until the next player starts typing.
  const typing = typeof view?.typing === "string" && view.typing.length > 0;
  // Groups' final: its announcement takes the place while the changeover holds the first turn (one
  // ring only: a bigger final, from Start the final now, has it on a line like Sudden death's).
  const finalists = oneRing ? finalNames(view) : null;
  // Sudden death's announcement takes the place first, for its 3 s (one ring only, like the examples).
  const announce = oneRing && finalists === null ? msOf(opts.suddenAnnounce) : null;
  const examples = finalists === null && announce === null && oneRing && !typing && Array.isArray(opts.examples) ? opts.examples.filter((w) => typeof w === "string" && w !== "") : [];
  const spot = examples.length || announce !== null || finalists !== null ? null : spotlightText(view, n);

  // The refused shake: the spotlight, else the typing under the seat, else the name plate.
  const refusedMs = opts.refused && typeof opts.refused.pid === "string" ? msOf(opts.refused.elapsedMs) : null;
  const refusedPid = refusedMs === null ? null : opts.refused?.pid;
  const spotShakes = refusedPid !== null && refusedPid === current && spot !== null;

  // The correct word: it flies from the spotlight to its seat, or without a spotlight pops in there.
  const w = opts.word;
  const wordMs = w && typeof w.pid === "string" && typeof w.word === "string" ? msOf(w.elapsedMs) : null;
  const wordAt = wordMs === null ? -1 : seated.findIndex((p) => p.id === w?.pid);
  const flight = wordAt >= 0 && oneRing && w?.fromSpotlight === true;

  const rooms = seatRooms(seated.map((p) => p.nickname));
  const seats = seated
    .map((p, i) => {
      const pos = seatPosition(i, n);
      const popped = opts.popElapsed ? opts.popElapsed(p.id) : null;
      const pop = typeof popped === "number" && Number.isFinite(popped) ? Math.max(0, Math.round(popped)) : null;
      const land = i === wordAt && wordMs !== null ? { ms: wordMs, flight } : null;
      const landing = land !== null && land.flight && pop === null;
      const refused = p.id === refusedPid && !spotShakes && refusedMs !== null;
      const typingShown = p.id === current && spot === null && typeof view.typing === "string";
      const isThrough = typeof opts.through === "string" && p.id === opts.through;
      const cls = [
        "seat",
        isThrough ? "through" : "",
        p.id === current ? "on" : "",
        p.alive ? "" : "out",
        pos.ring === 1 ? "ring-1" : "",
        pop !== null ? "pop" : "",
        landing ? "landing" : "",
        refused ? "refused" : "",
        n > ONE_RING_MAX ? "small" : "",
      ].filter(Boolean).join(" ");
      const delay = pop !== null ? `;${late(pop)}` : landing && land ? `;${late(land.ms)}` : "";
      const style = `left:${pos.left.toFixed(1)}%;top:${pos.top.toFixed(1)}%${roomStyle(rooms[i])}${delay}`;
      const cracking = opts.hearts instanceof Map ? msOf(opts.hearts.get(p.id)) : null;
      const gaining = p.alive && opts.heartUps instanceof Map ? msOf(opts.heartUps.get(p.id)) : null;
      const lives = `<span class="lives">${p.alive ? hearts(p.lives) : "out"}${cracking === null ? "" : crack(cracking)}${gaining === null ? "" : gain(gaining)}</span>`;
      const away = p.connected ? "" : `<span class="away">offline</span>`;
      const answered = p.answered ? `<span class="answered" aria-label="answered">✓</span>` : "";
      const nameShakes = refused && !typingShown;
      const name = nameShakes && refusedMs !== null
        ? `<span class="${nameClass(p.nickname)} shake"${shortAttr(p.nickname)} style="${late(refusedMs)}">${esc(p.nickname)}</span>`
        : `<span class="${nameClass(p.nickname)}"${shortAttr(p.nickname)}>${esc(p.nickname)}</span>`;
      const under = isThrough
        ? `<span class="through-tag">${THROUGH_TAG}</span>`
        : word(view, p, spot, refused && typingShown ? refusedMs : null, land, opts.pastWords === "text");
      const sparked = opts.sparks instanceof Map ? spark(opts.sparks.get(p.id)) : "";
      const button = opts.seatButtons === true ? ` data-seat="${esc(p.id)}" role="button" tabindex="0" aria-label="Change ${esc(p.nickname)}"` : "";
      return `<div class="${cls}" style="${style}"${button}>${avatarImg(p.avatar)}${sparked}${name}${lives}${away}${answered}${under}</div>`;
    })
    .join("");

  const spotlight = spot === null
    ? ""
    : `<div class="spotlight${spotShakes ? ` refused" style="${late(refusedMs ?? 0)}` : ""}">${tiles(spot)}<span class="caret"></span></div>`;
  const below = finalists !== null
    ? finalAnnounce(finalists, msOf(opts.finalAnnounce))
    : announce !== null
    ? `<div class="sd-announce" style="${late(announce)}" role="status">${tiles(SUDDEN_TITLE)}<p>${SUDDEN_SUB}</p></div>`
    : examples.length ? spotExamples(examples, opts.examplesPrompt, msOf(opts.examplesMs)) : spotlight;

  // The flying word, on top of everything (the next turn draws as normal underneath), in
  // percentages of the ring box: from the spotlight's place to the seat's word.
  let fly = "";
  if (flight && wordMs !== null && w) {
    const to = seatPosition(wordAt, n);
    const len = Array.from(w.word).length;
    fly = `<div class="fly-word" style="${late(wordMs)};--x:${to.left.toFixed(1)}%;--y:${to.top.toFixed(1)}%;--n:${Math.max(12, len)}" aria-hidden="true">${matchedTiles(w.word, w.prompt)}</div>`;
  }
  const bomb = opts.noBomb === true ? "" : renderBomb(onScreen(opts, seated, current), opts.centre);
  // In the projector's lobby the bomb is the Start button, so it takes keyboard focus and Enter.
  // A ready Start the teacher points at is hot: it grows from the time already gone (0 to 180 ms), so
  // a redraw (a student joining) carries on instead of dropping it back.
  const hotMs = opts.start?.ready && typeof opts.start.hotMs === "number" && Number.isFinite(opts.start.hotMs)
    ? Math.min(180, Math.max(0, Math.round(opts.start.hotMs))) : null;
  const centre = opts.start
    ? `<button type="button" class="circle-centre bomb-start${hotMs === null ? "" : ` hot" style="animation-delay:-${hotMs}ms`}" data-start aria-label="Start game"${opts.start.ready ? "" : " disabled"}>${bomb}</button>`
    : `<div class="circle-centre">${bomb}</div>`;
  return `<div class="circle${opts.compact ? " compact" : ""}">${seats}${centre}${below}${fly}${opts.seatButtons === true ? nameBox(seated, opts.nameBox) : ""}</div>`;
}

/**
 * The final's announcement under the bomb: THE FINAL on tiles and the finalists' names. It pops in
 * from the final moment's clock (`ms`); without one (a refresh) it stands still.
 * @param {string[]} names @param {number | null} ms
 */
function finalAnnounce(names, ms) {
  const enter = ms !== null && ms < FINAL_ENTER_MS ? ` enter" style="${late(ms)}` : "";
  const line = names.join(" · ");
  const chars = Array.from(line).length;
  const long = chars > FINAL_NAMES_LONGER ? ` class="long longer"` : chars > FINAL_NAMES_LONG ? ` class="long"` : "";
  return `<div class="final-announce${enter}" role="status">${tiles(FINAL_TITLE)}<p${long}>${names.map(esc).join(" · ")}</p></div>`;
}

/**
 * The small box at a seat on the host's waiting screen: the name in a text box, Save, Remove (then
 * "Really remove?" for 3 seconds) and Close, and the error line. It shows a name and nothing else.
 * Nothing when the player has gone. It sits where the seat is, kept inside the circle's edges.
 * @param {any[]} seated @param {CircleOptions["nameBox"]} box
 */
function nameBox(seated, box) {
  const i = box && typeof box.pid === "string" ? seated.findIndex((p) => p.id === box.pid) : -1;
  if (!box || i < 0) return "";
  const pos = seatPosition(i, seated.length);
  const error = box.error ? `<p class="name-error" role="alert">${esc(box.error)}</p>` : `<p class="name-error" role="alert"></p>`;
  return `<div class="name-box" data-name-box style="--x:${pos.left.toFixed(1)}%;--y:${pos.top.toFixed(1)}%">`
    + `<input type="text" data-name-input data-name-pid="${esc(box.pid)}" maxlength="16" aria-label="New name" value="${esc(seated[i].nickname)}">`
    + `<div class="name-buttons"><button type="button" data-name-save>Save</button>`
    + `<button type="button" class="name-remove${box.armed ? " armed" : ""}" data-name-remove>${box.armed ? "Really remove?" : "Remove"}</button>`
    + `<button type="button" data-name-close>Close</button></div>${error}</div>`;
}

/**
 * The motion tracker's arrow angles are angles round the ring. On an oval box they are turned to
 * where the seats really are on screen: the target by the current seat's ring, the start by the
 * outer ring. Without an aspect (as in tests) the bomb is passed on as it is.
 * @param {CircleOptions} opts @param {any[]} seated @param {unknown} current
 * @returns {import("./bomb.js").BombState}
 */
function onScreen(opts, seated, current) {
  const { bomb, aspect } = opts;
  if (!bomb?.arrow || typeof aspect !== "number" || !Number.isFinite(aspect) || aspect <= 0) return bomb;
  const i = seated.findIndex((p) => p.id === current);
  const ring = i < 0 ? 0 : seatPosition(i, seated.length).ring;
  const to = screenAngle(bomb.arrow.to, aspect, ring);
  // The start stays within half a turn of the target, so the swing still goes the short way round. A swing
  // that interrupted another starts where that one was on this screen.
  const ringAt = (/** @type {number} */ angle) => {
    const seat = seated.findIndex((_, k) => Math.abs(((seatPosition(k, seated.length).angle - angle) % 360 + 540) % 360 - 180) < 0.5);
    return seat < 0 ? 0 : seatPosition(seat, seated.length).ring;
  };
  const start = (/** @type {import("./bomb.js").ArrowSwing} */ a, /** @type {number} */ target) => {
    /** @type {number} */
    let at;
    if (a.was) {
      const wasTo = screenAngle(a.was.to, aspect, ringAt(a.was.to));
      at = arrowAt({ from: start(a.was, wasTo), to: wasTo, elapsedMs: a.was.elapsedMs });
    } else at = screenAngle(a.from, aspect, 0);
    return target + (((at - target) % 360) + 540) % 360 - 180;
  };
  const from = start(bomb.arrow, to);
  return { ...bomb, arrow: { ...bomb.arrow, from, to } };
}
