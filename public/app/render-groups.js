// Groups' projector while the circles play: 2 circles side by side, 3 in a row, 4 as two rows of
// two, each with its own bomb, and one line at the top: "20 still in. The final starts at 8."
// Each circle is render-circle.js's circle, drawn from the table as if it were the whole game, but
// with no live typing and no example words (the class follows its own laptops). A closed circle has
// no bomb: its student through to the final carries the tag. Pure: returns an HTML string, and every
// nickname goes through esc() in render-circle.js.
import { esc } from "./escape.js";
import { renderCircle, circleMoments, THROUGH_TAG } from "./render-circle.js";
import { renderLogo } from "./logo.js";
import { onBomb } from "./render-projector.js";

export { THROUGH_TAG };

/** @typedef {import("./bomb.js").BombState} BombState */

/**
 * @typedef {import("./render-projector.js").ProjectorUi & {
 *   bombs?: Map<number, BombState>,       // one bomb per table id, from host-page.js's motion trackers
 *   words?: Map<number, any>,             // each table's correct word moment (motion.word() of its tracker)
 * }} GroupsUi
 */

/** A table's bomb without a tracker (as in tests): lit while playing, no arrow. @param {any} view @param {any} table @returns {BombState} */
const plainBomb = (view, table) => ({
  lit: view.phase === "playing" && !view.paused && typeof table.startsInMs !== "number",
  arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null,
});

/** A whole number, or null. @param {unknown} v */
const whole = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : null);

/**
 * The top line: how many are still in, and when the final starts.
 * @param {any} mode the view's overview mode
 */
function topLine(mode) {
  const still = whole(mode?.stillIn);
  const at = whole(mode?.finalAt);
  if (still === null || at === null) return `<p class="g-top"></p>`;
  return `<p class="g-top"><b>${still}</b> still in. The final starts at <b>${at}</b>.</p>`;
}

/**
 * One circle, drawn from its table.
 * @param {any} view @param {any} table @param {GroupsUi} ui
 */
function circle(view, table, ui) {
  const mode = table?.mode && typeof table.mode === "object" ? table.mode : {};
  // A closed circle has nobody on (the view leaves its turn out); its through student may be gone.
  const closed = typeof mode.current !== "string";
  const sub = {
    ...view,
    mode,
    prompt: table.prompt ?? null,
    startsInMs: table.startsInMs,
    bombRemainingMs: table.bombRemainingMs,
    turnElapsedMs: table.turnElapsedMs,
    typing: undefined,
    examples: undefined,
    examplesPrompt: undefined,
  };
  const id = Number(table.id);
  const bomb = ui.bombs instanceof Map && ui.bombs.has(id) ? /** @type {BombState} */ (ui.bombs.get(id)) : plainBomb(view, table);
  // The page's moments, but never example words or Sudden death's announcement; the correct word is this table's own.
  const moments = { ...circleMoments(ui), examples: null, examplesPrompt: null, examplesMs: null, suddenAnnounce: null };
  if (ui.words instanceof Map) moments.word = ui.words.get(id) ?? null;
  const opts = {
    compact: false, bomb, centre: closed ? "" : onBomb(sub), popElapsed: ui.popElapsed, aspect: ui.ringAspect,
    ...moments, pastWords: /** @type {const} */ ("text"),
    noBomb: closed, through: closed && typeof mode.through === "string" ? mode.through : null,
  };
  const group = whole(table.group);
  return `<div class="g-table${closed ? " closed" : ""}" data-table="${esc(String(id))}"${group === null ? "" : ` role="group" aria-label="Group ${group}"`}><div class="p-ring">${renderCircle(sub, opts)}</div></div>`;
}

/**
 * The projector during Groups' circles.
 * @param {any} view a projector view with `tables`
 * @param {GroupsUi} ui
 * @returns {string}
 */
export function renderGroups(view, ui) {
  const tables = Array.isArray(view?.tables) ? view.tables.filter((/** @type {any} */ t) => t && typeof t === "object") : [];
  const n = Math.min(4, Math.max(2, tables.length));
  return `<main class="p-groups groups-${n}">
${renderLogo("small")}${topLine(view.mode)}
<div class="g-tables">${tables.map((/** @type {any} */ t) => circle(view, t, ui)).join("")}</div>
</main>`;
}

/** @param {any} v @returns {any[]} */
const momentList = (v) => (Array.isArray(v?.moments) ? v.moments.filter((/** @type {any} */ m) => m && typeof m === "object") : []);

/**
 * One circle as if it were the whole game, for that circle's own motion tracker in host-page.js
 * (motion.js): its seats, turn, letters and fuse, its own students' correct words, and an explosion
 * only when its own bomb went off. Hearts, refusals and sparks stay with the page's tracker (they
 * are per student, so the circles share it). No typing and no examples.
 * @param {any} view a projector view with `tables` @param {any} table one of its tables
 */
export function tableMotionView(view, table) {
  const id = Number(table?.id);
  const mode = table?.mode && typeof table.mode === "object" ? table.mode : {};
  const seats = Array.isArray(mode.seats) ? mode.seats : [];
  const moments = momentList(view);
  const exploded = moments.some((m) => m.kind === "explosion" && m.table === id);
  /** @type {Record<string, unknown>} */
  const out = {
    phase: view?.phase, paused: view?.paused === true, players: view?.players, mode, prompt: table?.prompt ?? null,
    lastEvent: exploded ? "explosion" : null,
    moments: moments.filter((m) => m.kind === "word" && seats.includes(m.pid)),
  };
  for (const key of ["bombRemainingMs", "startsInMs", "turnElapsedMs"]) if (typeof table?.[key] === "number") out[key] = table[key];
  return out;
}

/**
 * The view for the page's own tracker while the circles play: without the correct words, which the
 * circles' trackers draw (the page's would take them for Everyone at once's ✓ and pop the seat).
 * Any other view is passed on as it is. @param {any} view
 */
export function withoutTableWords(view) {
  if (!Array.isArray(view?.tables)) return view;
  return { ...view, moments: momentList(view).filter((m) => m.kind !== "word") };
}
