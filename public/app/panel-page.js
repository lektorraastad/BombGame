// DOM wiring for the control panel, shared by the control page and the projector's overlay.
// Rendering is renderControl's job; this file only handles clicks, changes and focus.
import { renderControl, kickClick } from "./render-control.js";
import { reasonText } from "./render-player.js";
import { themeOf, stageColour } from "./theme.js";
import { END_CONFIRM_MS, ignoreHeldKeys, stillArmed } from "./host-bar.js";
import { joinLink } from "./join-form.js";

const KICK_CONFIRM_MS = 3000;
/** A bar button whose press swaps it for its partner: the focus follows to the partner. */
/** @type {Record<string, string>} */
const PARTNER = { pause: "resume", resume: "pause", lock: "unlock", unlock: "lock" };
/** How long Copy words says "Copied". */
const COPIED_MS = 2000;

/**
 * @param {HTMLElement} root
 * @param {{ overlay: boolean, send: (msg: object) => boolean }} opts
 */
export function mountPanel(root, opts) {
  /** @type {any} */ let view = null;
  /** @type {string | null} */ let confirmKick = null;
  /** @type {any} */ let kickTimer = null;
  // End game: the first click arms it ("Really end?"), a second click within END_CONFIRM_MS ends.
  let endArmed = false;
  // End game was sent from this panel, until the results show: the focus then goes on to Play again.
  let endedHere = false;
  // Sudden death: the same two clicks ("Sudden death now?"), because it can't be undone.
  let sdArmed = false;
  /** @type {string | null} */
  let sdKind = null;
  /** @type {any} */ let sdTimer = null;
  /** @type {any} */ let endTimer = null;
  /** @type {string | null} */ let renaming = null;
  let message = "";
  // Whether "More settings" is open. The panel redraws on every view, so the fold's state lives here.
  let moreOpen = false;
  // Whether the "Settings (locked during a game)" fold is open, kept the same way.
  let settingsOpen = false;
  // Copy words: "Copied" for a moment, or the words in a box when the clipboard refuses.
  let copied = false;
  /** @type {any} */ let copiedTimer = null;
  let copyFallback = false;
  // Copy link, the same way.
  let linkCopied = false;
  /** @type {any} */ let linkTimer = null;
  let linkFallback = false;

  function draw() {
    if (!view) return;
    // A view can arrive while Roy is typing in a field: keep its text, cursor and focus.
    const active = /** @type {HTMLInputElement | null} */ (document.activeElement);
    const keep = active && root.contains(active) && (active.type === "text" || active.type === "number")
      ? { sel: active.classList.contains("rename") ? "input.rename" : `input[name="${active.name}"]`, value: active.value }
      : null;
    // After a click on a button or "More settings", the redraw would drop keyboard focus to the page.
    const act = /** @type {HTMLElement | null} */ (document.activeElement);
    const keepBtn = act && root.contains(act) ? focusAgain(act) : null;
    // Roy opens and closes the fold with the browser's own <details>: read it before it is replaced.
    const fold = /** @type {HTMLDetailsElement | null} */ (root.querySelector("details.more"));
    if (fold) moreOpen = fold.open;
    const lockedFold = /** @type {HTMLDetailsElement | null} */ (root.querySelector("details.locked-settings"));
    if (lockedFold) settingsOpen = lockedFold.open;
    const keepBox = act && root.contains(act) && act.matches("[data-copy-fallback]");
    root.innerHTML = renderControl(view, { overlay: opts.overlay, confirmKick, renaming, message, moreOpen, settingsOpen, copied, copyFallback, linkCopied, linkFallback, origin: location.origin, endArmed, sdArmed });
    if (keepBox) selectFallback();
    if (act && root.contains(act) && act.matches("[data-link-fallback]")) selectLinkBox();
    if (keepBtn) {
      const again = /** @type {HTMLElement | null} */ (keepBtn.map((sel) => root.querySelector(sel)).find(Boolean) ?? null);
      again?.focus();
    }
    if (keep) {
      const box = /** @type {HTMLInputElement | null} */ (root.querySelector(keep.sel));
      if (box && !box.disabled) {
        box.value = keep.value;
        box.focus();
      }
    }
  }

  /**
   * Where the focus goes after a redraw, as selectors to try in turn, or null.
   * @param {HTMLElement} el the focused element before the redraw
   * @returns {string[] | null}
   */
  function focusAgain(el) {
    const d = el.dataset;
    if (d.cmd === "end") return ['button[data-cmd="end"]', ...(endedHere ? ['button[data-cmd="playAgain"]'] : [])];
    if (d.preset) return [`button[data-preset="${d.preset}"]`];
    if (d.cmd) return [`button[data-cmd="${d.cmd}"]`, ...(PARTNER[d.cmd] ? [`button[data-cmd="${PARTNER[d.cmd]}"]`] : [])];
    if (el.hasAttribute("data-copy-words")) return ["button[data-copy-words]"];
    if (el.hasAttribute("data-copy-link")) return ["button[data-copy-link]"];
    if (d.action === "kick" && d.pid) return [`button[data-action="kick"][data-pid="${CSS.escape(d.pid)}"]`];
    if (el.matches("details.more > summary")) return ["details.more > summary"];
    if (el.matches("details.locked-settings > summary")) return ["details.locked-settings > summary"];
    return null;
  }

  /** Focus the fallback box with all its words selected, ready to copy by hand. */
  function selectFallback() {
    const box = /** @type {HTMLTextAreaElement | null} */ (root.querySelector("[data-copy-fallback]"));
    if (!box || box.hidden) return;
    box.focus();
    box.select();
  }

  /** Copy the wall's words, one per line, in this browser only. Nothing is stored. */
  function copyWords() {
    const words = Array.isArray(view?.words) ? view.words.filter((/** @type {unknown} */ w) => typeof w === "string") : [];
    const refused = () => {
      copyFallback = true;
      draw();
      selectFallback();
    };
    const clip = navigator.clipboard;
    if (!clip || typeof clip.writeText !== "function") return refused();
    clip.writeText(words.join("\n")).then(() => {
      copied = true;
      copyFallback = false;
      if (copiedTimer !== null) clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => {
        copiedTimer = null;
        copied = false;
        draw();
      }, COPIED_MS);
      draw();
    }, refused);
  }

  /** Focus the link box with the link selected. */
  function selectLinkBox() {
    const box = /** @type {HTMLInputElement | null} */ (root.querySelector("[data-link-fallback]"));
    box?.focus();
    box?.select();
  }

  /** Copy the join link (the site and the room code), in this browser only. Nothing is stored. */
  function copyLink() {
    const refused = () => {
      linkFallback = true;
      draw();
      selectLinkBox();
    };
    const clip = navigator.clipboard;
    if (!view || !clip || typeof clip.writeText !== "function") return refused();
    clip.writeText(joinLink(location.origin, String(view.code ?? ""))).then(() => {
      linkCopied = true;
      linkFallback = false;
      if (linkTimer !== null) clearTimeout(linkTimer);
      linkTimer = setTimeout(() => {
        linkTimer = null;
        linkCopied = false;
        draw();
      }, COPIED_MS);
      draw();
    }, refused);
  }

  /** @param {object} msg @returns {boolean} whether it was sent */
  function send(msg) {
    if (opts.send(msg)) return true;
    message = "Not connected. Try again in a moment";
    draw();
    return false;
  }

  /** End game: arm on the first click, end on the second. Disarms after END_CONFIRM_MS. */
  function endClick() {
    if (endTimer !== null) clearTimeout(endTimer);
    endTimer = null;
    if (endArmed) {
      endArmed = false;
      endedHere = send({ t: "cmd", cmd: "end" });
    } else {
      endArmed = true;
      endTimer = setTimeout(() => {
        endTimer = null;
        endArmed = false;
        draw();
      }, END_CONFIRM_MS);
    }
    draw();
  }

  /** Sudden death: arm on the first click, start on the second. Disarms after END_CONFIRM_MS. */
  /** @param {string} cmd "suddenDeath", or "startFinal" during Groups' circles */
  function suddenClick(cmd) {
    if (sdTimer !== null) clearTimeout(sdTimer);
    sdTimer = null;
    if (sdArmed) {
      sdArmed = false;
      send({ t: "cmd", cmd });
    } else {
      sdArmed = true;
      sdKind = cmd === "startFinal" ? "final" : "ready";
      sdTimer = setTimeout(() => {
        sdTimer = null;
        sdArmed = false;
        draw();
      }, END_CONFIRM_MS);
    }
    draw();
  }

  function saveRename() {
    const box = /** @type {HTMLInputElement | null} */ (root.querySelector("input.rename"));
    if (box && renaming) {
      const nickname = box.value.trim();
      if (nickname) send({ t: "cmd", cmd: "rename", pid: renaming, nickname });
    }
    renaming = null;
    draw();
  }

  root.addEventListener("click", (ev) => {
    const el = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (ev.target).closest("button"));
    if (!el || !root.contains(el)) return;
    const cmd = el.dataset.cmd;
    if (cmd === "end") return endClick();
    if (cmd === "suddenDeath" || cmd === "startFinal") return suddenClick(cmd);
    if (cmd) return send({ t: "cmd", cmd });
    if (el.hasAttribute("data-copy-words")) return copyWords();
    if (el.hasAttribute("data-copy-link")) return copyLink();
    const preset = el.dataset.preset;
    if (preset) return send({ t: "cmd", cmd: "settings", settings: { preset } });
    const pid = el.dataset.pid ?? "";
    switch (el.dataset.action) {
      case "kick": {
        const r = kickClick(confirmKick, pid);
        if (kickTimer !== null) clearTimeout(kickTimer);
        kickTimer = null;
        confirmKick = r.pending;
        if (r.send) send({ t: "cmd", cmd: "kick", pid });
        if (confirmKick !== null) {
          kickTimer = setTimeout(() => {
            kickTimer = null;
            confirmKick = null;
            draw();
          }, KICK_CONFIRM_MS);
        }
        return draw();
      }
      case "rename": {
        renaming = pid;
        draw();
        const box = /** @type {HTMLInputElement | null} */ (root.querySelector("input.rename"));
        box?.focus();
        box?.select();
        return;
      }
      case "rename-save":
        return saveRename();
      case "rename-cancel":
        renaming = null;
        return draw();
    }
  });

  ignoreHeldKeys(root);
  root.addEventListener("keydown", (ev) => {
    const box = /** @type {HTMLElement} */ (ev.target);
    if (box.classList.contains("rename")) {
      if (ev.key === "Enter") { ev.preventDefault(); saveRename(); }
      if (ev.key === "Escape") { ev.preventDefault(); renaming = null; draw(); }
    } else if (box.tagName === "INPUT" && ev.key === "Enter") {
      ev.preventDefault(); // Enter in a number box sends its change, it doesn't submit the form
      box.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });

  root.addEventListener("submit", (ev) => ev.preventDefault());

  root.addEventListener("change", (ev) => {
    const el = /** @type {HTMLInputElement | HTMLSelectElement} */ (ev.target);
    if (!view || !el.name || el.classList.contains("rename")) return;
    const decl = (view.settingDecls ?? []).find((/** @type {any} */ d) => d.key === el.name);
    if (!decl) return;
    /** @type {unknown} */ let value;
    if (decl.kind === "number") {
      value = Number(el.value);
      if (el.value === "" || !Number.isFinite(value)) return;
    } else if (decl.kind === "boolean") value = /** @type {HTMLInputElement} */ (el).checked;
    else if (decl.kind === "choice") value = el.value;
    else {
      value = [...root.querySelectorAll(`input[name="${decl.key}"]:checked`)].map((b) => /** @type {HTMLInputElement} */ (b).value);
    }
    send({ t: "cmd", cmd: "settings", settings: { [decl.key]: value } });
  });

  return {
    /** @param {any} v a controlView */
    setView(v) {
      view = v;
      // A new game: the copy box from the last one goes.
      if (v.phase !== "results") {
        copyFallback = false;
        copied = false;
      }
      // Once the game is over there is nothing left to end.
      if (!(v.phase === "playing" || v.phase === "paused") && endArmed) {
        endArmed = false;
        if (endTimer !== null) clearTimeout(endTimer);
        endTimer = null;
      }
      // Sudden death is only armed while the button is offered (not once paused into "waiting", started or ended).
      if (sdArmed && !stillArmed(sdKind, v.suddenDeathButton)) {
        sdArmed = false;
        if (sdTimer !== null) clearTimeout(sdTimer);
        sdTimer = null;
      }
      // The control page follows the theme too. On the projector the overlay's view is the same room.
      document.documentElement.dataset.theme = themeOf(v);
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", stageColour(themeOf(v)));
      if (renaming && !v.players.some((/** @type {any} */ p) => p.id === renaming)) renaming = null;
      draw();
      if (!(v.phase === "playing" || v.phase === "paused")) endedHere = false;
    },
    /** A result or error from the server. @param {{ ok?: boolean, reason?: string }} msg */
    setResult(msg) {
      message = msg.ok ? "" : reasonText(msg.reason);
      draw();
    },
  };
}
