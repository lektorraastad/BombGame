// The plain counts page (/stats/): the anonymous counts as plain tables, in teacher words.
// Pure: a StatsView (src/server/counting/stats-view.ts) in, escaped HTML out. Only stats-page.js
// touches the DOM. The server already leaves out words typed in fewer than 3 rooms; this only shows
// how many are waiting.
import { esc } from "./escape.js";

const SETUPS = ["gentle", "normal", "fast", "custom"];
const LEVELS = ["veryEasy", "easy", "medium", "hard"];
const TYPES = ["contains", "starts", "ends"];
const MODES = ["classic", "random", "groups"];

/** @type {Record<string, string>} */
const SETUP_LABEL = { gentle: "Gentle", normal: "Normal", fast: "Fast", custom: "Custom" };
/** @type {Record<string, string>} */
const LEVEL_LABEL = { veryEasy: "very easy", easy: "easy", medium: "medium", hard: "hard" };
/** @type {Record<string, string>} */
const TYPE_LABEL = { contains: "contains", starts: "starts with", ends: "ends with" };
/** @type {Record<string, string>} */
const MODE_LABEL = { classic: "Classic", random: "Random", groups: "Groups" };
/** @type {Record<string, string>} */
const COUNTING_LABEL = { live: "live", test: "test (not the real counts)", off: "off" };

/** The group sizes and game lengths of counts.ts (SIZE_BOUNDS, LENGTH_MINUTES_BOUNDS). */
const SIZES = ["4–7 players", "8–12 players", "13–17 players", "18–24 players", "25 or more players"];
const GAME_LENGTHS = ["Under 3 min", "3–6 min", "6–10 min", "10–15 min", "15 min or more"];
/** The answer times of counts.ts (ANSWER_BOUNDS). */
const ANSWER_TIMES = ["Under 3 s", "3–6 s", "6–10 s", "10 s or more"];
/** The longest length counts.ts keeps apart (MAX_WORD_LENGTH): longer words count as it. */
const MAX_LENGTH = 15;

const NOTHING = `<p class="stats-empty">Nothing counted yet.</p>`;

/** A count as shown: a whole number, 0 for anything else. @param {unknown} n */
const num = (n) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n) : 0);
/** A label from a map, only for its own keys ("toString" is not one). @param {Record<string, string>} map @param {unknown} key */
const label = (map, key) => (typeof key === "string" && Object.hasOwn(map, key) ? map[key] : null);
/** @param {unknown} a @returns {any[]} */
const list = (a) => (Array.isArray(a) ? a : []);
/** @param {unknown} o @returns {any} */
const obj = (o) => (o && typeof o === "object" ? o : {});

/**
 * A plain table: the first column names the row. Words read from the left and numbers line up on
 * the right, each column as its first row is.
 * @param {string[]} heads @param {unknown[][]} rows
 */
function table(heads, rows) {
  if (!rows.length) return NOTHING;
  const isText = (/** @type {unknown} */ c) => typeof c === "string" && !/^\d/.test(c);
  const txt = heads.map((_, i) => i === 0 || isText(rows[0][i]));
  const cls = (/** @type {number} */ i) => (txt[i] ? ` class="txt"` : "");
  const th = heads.map((h, i) => `<th scope="col"${cls(i)}>${esc(h)}</th>`).join("");
  const cell = (/** @type {unknown} */ c, /** @type {number} */ i) =>
    i === 0 ? `<th scope="row" class="txt">${esc(c)}</th>` : `<td${cls(i)}>${esc(c)}</td>`;
  const body = rows.map((r) => `<tr>${r.map(cell).join("")}</tr>`).join("");
  return `<div class="stats-scroll"><table class="stats-table"><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/** @param {string} title @param {string} note @param {string} inner */
const section = (title, note, inner) =>
  `<section class="stats-section"><h2>${esc(title)}</h2>${note ? `<p class="stats-note">${esc(note)}</p>` : ""}${inner}</section>`;

/** "N more are waiting for a third room", or nothing. @param {unknown} n */
function waiting(n) {
  const k = num(n);
  if (k <= 0) return "";
  return `<p class="stats-waiting">${k} more ${k === 1 ? "is" : "are"} waiting for a third room.</p>`;
}

/** @param {any} v */
function totals(v) {
  const t = obj(v.totals);
  /** @type {unknown[][]} */
  const rows = [];
  for (const s of SETUPS) for (const l of LEVELS) for (const ty of TYPES) {
    const r = list(obj(obj(t[s])[l])[ty]);
    if (num(r[0]) > 0) rows.push([SETUP_LABEL[s], LEVEL_LABEL[l], TYPE_LABEL[ty], num(r[0]), num(r[1]), num(r[2]), num(r[3])]);
  }
  return section("Turns", "Every turn in a counted game, by setup, level and type of letters.",
    table(["Setup", "Level", "Letters", "Turns", "Answered", "Bomb went off", "Skipped"], rows));
}

/** @param {any} v */
function lengths(v) {
  const l = list(v.lengths);
  /** @type {unknown[][]} */
  const rows = [];
  for (let n = 2; n <= MAX_LENGTH; n++) {
    if (num(l[n]) > 0) rows.push([n === MAX_LENGTH ? `${n} or more letters` : `${n} letters`, num(l[n])]);
  }
  return section("Word lengths", "Accepted words on a student's own turn.", table(["Length", "Words"], rows));
}

/** @param {any} v */
function games(v) {
  const g = obj(v.games);
  /** @type {unknown[][]} */
  const rows = [];
  for (const m of MODES) for (const s of SETUPS) {
    const grid = list(obj(g[m])[s]);
    SIZES.forEach((size, i) => {
      const r = list(grid[i]);
      const cells = GAME_LENGTHS.map((_, j) => num(r[j]));
      if (cells.some((c) => c > 0)) rows.push([`${MODE_LABEL[m]} ${SETUP_LABEL[s]} ${size}`, ...cells]);
    });
  }
  return section("Game lengths", "Games that ended with a winner, by mode, setup and number of players.",
    table(["Game", ...GAME_LENGTHS], rows));
}

/** "contains ING" from "contains:ing". @param {unknown} key */
function groupName(key) {
  const [type, letters] = String(key).split(":");
  return `${label(TYPE_LABEL, type) ?? type} ${String(letters ?? "").toUpperCase()}`;
}

/** @param {number[]} r @param {number} from */
const sum3 = (r, from) => num(r[from]) + num(r[from + 1]) + num(r[from + 2]);

/** @param {any} v */
function groups(v) {
  const rows = list(v.groups).map((g) => {
    const r = list(obj(g).row);
    const exploded = num(r[8]) + num(r[9]) + num(r[10]) + num(r[11]);
    return [
      groupName(obj(g).key), label(LEVEL_LABEL, obj(g).level) ?? "",
      num(r[0]), num(r[1]), exploded, num(r[2]), num(r[3]),
      num(r[4]), num(r[5]), num(r[6]), num(r[7]),
      `${sum3(r, 15)} of ${sum3(r, 12)}`, `${sum3(r, 21)} of ${sum3(r, 18)}`,
    ];
  });
  return section("Letter groups", "The letter groups with the most turns (at most 100), all setups together. Answered in: how long the answer took.",
    table(["Letters", "Level", "Turns", "Answered", "Bomb went off", "Skipped", "Refused tries",
      ...ANSWER_TIMES.map((t) => `Answered in ${t.toLowerCase()}`), "Silent answers", "Ghost answers"], rows));
}

/** @param {any} v */
function refused(v) {
  const rows = list(v.refused).map((w) => [obj(w).word, num(obj(w).times), num(obj(w).fits), num(obj(w).rooms)]);
  return section("Refused words", "Words the game refused, once typed in at least 3 different rooms. Fits: how often it had the letters.",
    table(["Word", "Times", "Fits", "Rooms"], rows) + waiting(v.refusedWaiting));
}

/** @param {any} v */
function unknown(v) {
  const rows = list(v.unknown).map((w) => [obj(w).word, num(obj(w).times), num(obj(w).rooms)]);
  return section("Accepted words not on the known list", "Shown once typed in at least 3 different rooms.",
    table(["Word", "Times", "Rooms"], rows) + waiting(v.unknownWaiting));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "14 December 2026" from "2026-12-14", or null for anything else. @param {unknown} week */
function weekName(week) {
  const m = typeof week === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(week) : null;
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** @param {any} v */
function weeks(v) {
  /** @type {unknown[][]} */
  const rows = [];
  for (const w of list(v.weeks)) {
    const name = weekName(obj(w).week);
    if (name) rows.push([`Week of ${name}`, num(obj(w).games)]);
  }
  return section("Games per week",
    "Every game started with 4 or more players, in all four modes. Practice and demo rooms aren't counted. A game counts when it starts, so this won't match the Game lengths table, which only has finished Classic, Random and Groups games with a winner.",
    table(["Week", "Games"], rows));
}

/**
 * The whole counts page below the sign-in: where the counts go, then the tables.
 * @param {any} view a StatsView from the server
 * @returns {string}
 */
export function renderStats(view) {
  const v = obj(view);
  const counting = label(COUNTING_LABEL, v.counting) ?? "off";
  return `<div class="stats">
<p class="stats-counting">Counting: <strong>${esc(counting)}</strong></p>
${weeks(v)}${totals(v)}${lengths(v)}${games(v)}${groups(v)}${refused(v)}${unknown(v)}
</div>`;
}
