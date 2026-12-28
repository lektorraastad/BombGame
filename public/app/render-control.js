// The control panel as an HTML string, plus the small pure rules it needs. Pure: no DOM access, and
// every piece of text that came from a player goes through esc(). In overlay mode (shown on the
// projector, which the class may see) there are no score or ghost-point columns.
import { esc } from "./escape.js";
import { avatarImg } from "./avatars.js";
import { renderLogo } from "./logo.js";
import { cmdButton, endButton, pauseButton, suddenDeathButton } from "./host-bar.js";
import { joinLink } from "./join-form.js";

/** Fewer prompts than this for a band and type, and the panel warns that they will repeat. */
export const FEW_PROMPTS = 15;

/**
 * @typedef {{ overlay: boolean, confirmKick?: string | null, renaming?: string | null, message?: string, moreOpen?: boolean, settingsOpen?: boolean, copied?: boolean, copyFallback?: boolean, linkCopied?: boolean, linkFallback?: boolean, origin?: string, endArmed?: boolean, sdArmed?: boolean }} ControlUi
 * @typedef {Record<string, Record<string, number>>} PromptCounts
 */

/** @type {Record<string, string>} */
const TYPE_LABEL = { contains: "Contains", starts: "Starts with", ends: "Ends with" };
/** @type {Record<string, string>} */
const BAND_LABEL = { easy: "Easy", normal: "Normal", rising: "Rising", hard: "Hard" };
/** Settings that change only how the game looks: never locked, shown under "Look". */
const LOOK_KEYS = ["theme"];
/** Shown at the top of "Settings", above the setup buttons; the rest go under "More settings". */
const TOP_KEYS = ["mode"];
/** The setting drawn as the setup buttons. Its "custom" option is never a button. */
const PRESET_KEY = "preset";
/** @type {Record<string, string>} */
const PHASE_LABEL = { lobby: "Waiting to start", playing: "Playing", paused: "Paused", results: "Game over" };

/**
 * What a click on a player's Kick button does: the first click arms it, a second click on the
 * same player's button kicks. The page disarms it again after 3 seconds.
 * @param {string | null} pending the player whose Kick button is armed
 * @param {string} pid the player whose button was clicked
 * @returns {{ send: boolean, pending: string | null }}
 */
export function kickClick(pending, pid) {
  return pending === pid ? { send: true, pending: null } : { send: false, pending: pid };
}

/**
 * Warnings for each selected prompt type with fewer than FEW_PROMPTS prompts at this band.
 * @param {PromptCounts | undefined} counts @param {string} band @param {string[]} types
 * @returns {string[]}
 */
export function promptWarnings(counts, band, types) {
  const out = [];
  for (const type of types) {
    const n = counts?.[band]?.[type];
    if (typeof n !== "number" || n >= FEW_PROMPTS) continue;
    const what = `"${TYPE_LABEL[type] ?? type}" prompts at ${BAND_LABEL[band] ?? band}`;
    out.push(n === 0 ? `No ${what}` : `Only ${n} ${what}. They will repeat often`);
  }
  return out;
}

/** @param {any} view */
const running = (view) => view.phase === "playing" || view.phase === "paused";

/**
 * The top bar, then two columns: settings on the left, the prompt line and the players on the
 * right. On a narrow window (and in the overlay) the columns stack. style.css decides.
 * @param {any} view a controlView from the server, with the hub's promptCounts
 * @param {ControlUi} ui
 * @returns {string}
 */
export function renderControl(view, ui) {
  const msg = ui.message ? `<p class="ctl-msg" role="alert">${esc(ui.message)}</p>` : "";
  return `<div class="ctl${ui.overlay ? " ctl-overlay" : ""}">
${top(view, ui)}${linkBox(view, ui)}${msg}${practiceLine(view, ui)}${copyBox(view, ui)}
${body(view, ui)}
</div>`;
}

/**
 * In the lobby and on the results, two columns: settings on the left, the prompt line and the
 * players on the right. While a game runs, one column: the status, the players, the settings
 * folded shut, then Look.
 * @param {any} view @param {ControlUi} ui
 */
function body(view, ui) {
  const { main, look } = settings(view, ui);
  if (!running(view)) return `<div class="ctl-cols"><div class="ctl-left">${main}${look}</div><div class="ctl-right">${status(view)}${players(view, ui)}</div></div>`;
  const fold = `<details class="locked-settings"${ui.settingsOpen ? " open" : ""}><summary>Settings (locked during a game)</summary>${main}</details>`;
  return `<div class="ctl-running">${status(view)}${players(view, ui)}${fold}${look}</div>`;
}

/**
 * The logo (not in the overlay), the room, the phase tag and only the buttons that do something right now: nothing
 * is ever greyed out here.
 * @param {any} view @param {ControlUi} ui
 */
function top(view, ui) {
  /** @type {string[]} */
  const btns = [];
  const lock = view.locked ? cmdButton("unlock", "Unlock room") : cmdButton("lock", "Lock room");
  if (view.phase === "lobby") btns.push(cmdButton("start", "▶ Start game", "spark-button"), lock);
  else if (running(view)) {
    btns.push(pauseButton(Boolean(view.paused)));
    btns.push(cmdButton("skip", "Skip letters"));
    const sd = suddenDeathButton(view, ui.sdArmed === true);
    if (sd) btns.push(sd);
    btns.push(endButton(ui.endArmed === true));
    btns.push(lock);
  } else if (view.phase === "results") {
    btns.push(cmdButton("playAgain", "Play again"));
    if (view.results?.step !== "words") btns.push(cmdButton("showWords", "Show words"));
    if (wallWords(view).length) btns.push(`<button type="button" data-copy-words>${ui.copied ? "Copied" : "Copy words"}</button>`);
    // A room locked during a game stays locked until someone unlocks it, so the results offer it too.
    btns.push(lock);
  }
  const tag = `<span class="ctl-phase">${PHASE_LABEL[view.phase] ?? ""}</span>`;
  // The overlay sits on the projector, which shows its own logo, under its own "Control" header.
  const logo = ui.overlay ? "" : renderLogo("small");
  return `<header class="ctl-top">${logo}<span class="ctl-room">Room <strong>${esc(view.code)}</strong> <button type="button" class="small" data-hold="Copy link" data-copy-link>${ui.linkCopied ? "Copied" : "Copy link"}</button></span>${tag}<div class="ctl-buttons">${btns.join("")}</div></header>`;
}

/**
 * In the lobby of a practice room: "Practice room: not counted". Never in the overlay, which sits on
 * the projector, and the projector never shows the practice flag.
 * @param {any} view @param {ControlUi} ui
 */
function practiceLine(view, ui) {
  if (ui.overlay || view.phase !== "lobby" || view.practice !== true) return "";
  return `<p class="ctl-practice">Practice room: not counted</p>`;
}

/**
 * The join link in a box to copy by hand, only after the clipboard refused. @param {any} view @param {ControlUi} ui
 */
function linkBox(view, ui) {
  if (!ui.linkFallback) return "";
  return `<input class="ctl-linkbox" data-link-fallback readonly aria-label="The join link, to copy by hand" value="${esc(joinLink(ui.origin ?? "", String(view.code ?? "")))}">`;
}

/** The wall's words: only strings. @param {any} view @returns {string[]} */
const wallWords = (view) => (Array.isArray(view.words) ? view.words : []).filter((/** @type {unknown} */ w) => typeof w === "string");

/**
 * On the results, the wall's words in a box for copying by hand, hidden until the clipboard
 * refuses. The words are already public on the projector, so the overlay has them too.
 * @param {any} view @param {ControlUi} ui
 */
function copyBox(view, ui) {
  if (view.phase !== "results") return "";
  return `<textarea class="ctl-copybox" data-copy-fallback readonly rows="6" aria-label="The words, to copy by hand"${ui.copyFallback ? "" : " hidden"}>${esc(wallWords(view).join("\n"))}</textarea>`;
}

/** @param {any} view */
function status(view) {
  if (!running(view) || !view.prompt) return "";
  const current = typeof view.mode?.current === "string" ? view.players.find((/** @type {any} */ p) => p.id === view.mode.current) : null;
  const turn = current ? ` · ${esc(current.nickname)}'s turn` : "";
  return `<p class="ctl-status">Prompt: <strong>${esc(view.prompt.text.toUpperCase())}</strong> (${TYPE_LABEL[view.prompt.type] ?? ""})${turn}</p>`;
}

/**
 * The players. Before a game (the lobby) only the names: everyone's lives, score and ghost points
 * are 0 there, and "Lives 0" reads as if everyone is out. The columns come back when the game starts.
 * @param {any} view @param {ControlUi} ui
 */
function players(view, ui) {
  const numbers = view.phase !== "lobby";
  const priv = !ui.overlay;
  const head = `<tr><th>Name</th>${numbers ? `<th>Lives</th>${priv ? "<th>Score</th><th>Ghost points</th>" : ""}` : ""}<th></th></tr>`;
  const row = (/** @type {any} */ p) => {
      const id = esc(p.id);
      const renaming = ui.renaming === p.id;
      const state = !p.connected ? "offline" : p.spectator ? "next game" : !p.alive && view.phase !== "lobby" ? "out" : "";
      const name = renaming
        ? `<input class="rename" data-pid="${id}" type="text" maxlength="16" value="${esc(p.nickname)}" aria-label="New nickname">`
        : `${esc(p.nickname)}${state ? ` <span class="state">${state}</span>` : ""}`;
      // The row's buttons share the last cell. "Really kick?" takes Rename's place too, so nothing moves.
      const armed = ui.confirmKick === p.id;
      const acts = renaming
        ? `<button type="button" class="small" data-action="rename-save" data-pid="${id}">Save</button><button type="button" class="small" data-action="rename-cancel">Cancel</button>`
        : `${armed ? "" : `<button type="button" class="small row-action" data-action="rename" data-pid="${id}">Rename</button>`}<button type="button" class="small row-action kick${armed ? " armed" : ""}" data-action="kick" data-pid="${id}">${armed ? "Really kick?" : "Kick"}</button>`;
      const cols = !numbers ? "" : `<td>${esc(p.lives)}</td>${priv ? `<td>${esc(p.score)}</td><td>${esc(p.ghostPoints)}</td>` : ""}`;
      // While renaming, the box takes the numbers' place too: on a phone there is no room beside them.
      if (renaming) return `<tr><td class="name" colspan="${!numbers ? 1 : priv ? 4 : 2}">${avatarImg(p.avatar)} ${name}</td><td class="acts">${acts}</td></tr>`;
      return `<tr><td class="name">${avatarImg(p.avatar)} ${name}</td>${cols}<td class="acts">${acts}</td></tr>`;
  };
  const table = (/** @type {any[]} */ list) => `<table>${head}${list.map(row).join("")}</table>`;
  // During Groups' circles each circle is its own list (a closed circle still lists its seats).
  const tables = Array.isArray(view.tables) ? view.tables : [];
  const byId = new Map(view.players.map((/** @type {any} */ p) => [p.id, p]));
  const grouped = tables.length > 0 && running(view);
  const seated = new Set(tables.flatMap((/** @type {any} */ t) => (Array.isArray(t.mode?.seats) ? t.mode.seats : [])));
  const others = view.players.filter((/** @type {any} */ p) => !seated.has(p.id));
  const list = !view.players.length
    ? `<p>No players yet.</p>`
    : grouped
      ? tables
        .map((/** @type {any} */ t) => {
          const seats = (Array.isArray(t.mode?.seats) ? t.mode.seats : []).map((/** @type {string} */ id) => byId.get(id)).filter(Boolean);
          return `<h3 class="ctl-group">Group ${esc(t.group)}</h3>${table(seats)}`;
        })
        .join("") + (others.length ? `<h3 class="ctl-group">Not in a circle</h3>${table(others)}` : "")
      : table(view.players);
  return `<section class="ctl-players"><h2>Players (${view.players.length})</h2>${list}</section>`;
}

/**
 * The Settings form and the Look form, apart, so the panel can order them.
 * @param {any} view @param {ControlUi} ui
 */
function settings(view, ui) {
  const locked = running(view);
  const s = view.settings ?? {};
  const types = Array.isArray(s.promptTypes) ? s.promptTypes : [];
  const warnings = promptWarnings(view.promptCounts, String(s.band), types)
    .map((w) => `<p class="warning">⚠ ${esc(w)}</p>`)
    .join("");
  const note = locked ? `<p class="note">Settings are locked while a game is running. End the game to change them.</p>` : "";
  const decls = view.settingDecls ?? [];
  // The look can change at any time, so it sits outside the fieldset that a running game disables.
  const isLook = (/** @type {any} */ d) => LOOK_KEYS.includes(d.key);
  const draw = (/** @type {any[]} */ list) => list.map((d) => field(d, s[d.key])).join("");
  const look = draw(decls.filter(isLook));
  const topFields = draw(decls.filter((/** @type {any} */ d) => TOP_KEYS.includes(d.key)));
  const presetDecl = decls.find((/** @type {any} */ d) => d.key === PRESET_KEY);
  const setup = presetDecl ? presetButtons(presetDecl, s[PRESET_KEY], locked) : "";
  const rest = draw(decls.filter((/** @type {any} */ d) => !isLook(d) && !TOP_KEYS.includes(d.key) && d.key !== PRESET_KEY));
  const more = `<details class="more"${ui.moreOpen ? " open" : ""}><summary>More settings</summary>${rest}</details>`;
  // Look comes after Settings, in a form of its own.
  const lookForm = look ? `<form class="ctl-form" autocomplete="off"><fieldset class="look"><legend>Look</legend>${look}</fieldset></form>` : "";
  const main = `<form class="ctl-form" autocomplete="off"><fieldset class="settings"${locked ? " disabled" : ""}><legend>Settings</legend>${note}${topFields}${setup}${warnings}${more}</fieldset></form>`;
  return { main, look: lookForm };
}

/**
 * The setup buttons (every option but Custom), the pressed one matching `value`, and a "Using:" line.
 * @param {any} d the preset SettingDecl @param {any} value @param {boolean} locked
 */
function presetButtons(d, value, locked) {
  const opts = d.options ?? [];
  const btns = opts
    .filter((/** @type {any} */ o) => o.value !== "custom")
    .map((/** @type {any} */ o) => `<button type="button" data-preset="${esc(o.value)}" aria-pressed="${o.value === value}"${locked ? " disabled" : ""}>${esc(o.label)}</button>`)
    .join("");
  const using = opts.find((/** @type {any} */ o) => o.value === value)?.label ?? "Custom";
  const help = d.help ? `<small class="help">${esc(d.help)}</small>` : "";
  return `<div class="field presets" role="group" aria-label="${esc(d.label)}"><span>${esc(d.label)}</span><div class="preset-buttons">${btns}</div><small class="using">Using: ${esc(using)}</small>${help}</div>`;
}

/** @param {any} d a SettingDecl @param {any} value */
function field(d, value) {
  const key = esc(d.key);
  const help = d.help ? `<small class="help">${esc(d.help)}</small>` : "";
  const unit = d.unit === "s" ? " (seconds)" : "";
  switch (d.kind) {
    case "number":
      return `<label class="field"><span>${esc(d.label)}${unit}</span><input type="number" name="${key}" min="${esc(d.min)}" max="${esc(d.max)}" step="${esc(d.step)}" value="${esc(value)}">${help}</label>`;
    case "boolean":
      return `<label class="field check"><input type="checkbox" name="${key}"${value === true ? " checked" : ""}> <span>${esc(d.label)}</span>${help}</label>`;
    case "choice": {
      const opts = d.options
        .map((/** @type {any} */ o) => `<option value="${esc(o.value)}"${o.value === value ? " selected" : ""}>${esc(o.label)}</option>`)
        .join("");
      return `<label class="field"><span>${esc(d.label)}</span><select name="${key}">${opts}</select>${help}</label>`;
    }
    case "multi": {
      const on = Array.isArray(value) ? value : [];
      const boxes = d.options
        .map((/** @type {any} */ o) => `<label><input type="checkbox" name="${key}" value="${esc(o.value)}"${on.includes(o.value) ? " checked" : ""}> ${esc(o.label)}</label>`)
        .join("");
      const cls = d.key === "bonusLetters" ? "lettergrid" : "choices";
      return `<fieldset class="field multi"><legend>${esc(d.label)}</legend><div class="${cls}">${boxes}</div>${help}</fieldset>`;
    }
    default:
      return "";
  }
}
