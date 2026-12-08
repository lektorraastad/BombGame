// What a host computer remembers between visits: its host key, the last mode, setup and theme, and
// whether Practice room was ticked.
// Pure: the storage is passed in (localStorage in the browser), and every call is wrapped in try
// because storage can be blocked or missing.
import { THEME_IDS } from "./theme.js";

export const HOST_KEY_STORE = "wordfire.hostKey";
export const CHOICES_STORE = "wordfire.hostChoices";
export const PRACTICE_STORE = "wordfire.practice";

const MODES = ["classic", "random", "everyone"];
const PRESETS = ["gentle", "normal", "fast"];

/**
 * @typedef {{ getItem(k: string): string | null, setItem(k: string, v: string): void, removeItem(k: string): void }} Store
 * @typedef {{ mode: "classic" | "random" | "everyone", preset: "gentle" | "normal" | "fast", theme: string }} Choices
 */

/**
 * The browser's storage made safe: even asking for it (a locked-down browser can throw on the
 * `localStorage` name itself) or using it never throws. A read gives null, a write does nothing.
 * @param {() => Store} get fetches the storage, e.g. `() => localStorage`
 * @returns {Store}
 */
export function safeStore(get) {
  return {
    getItem(k) {
      try {
        return get().getItem(k);
      } catch {
        return null;
      }
    },
    setItem(k, v) {
      try {
        get().setItem(k, v);
      } catch {
        /* storage blocked: nothing is kept */
      }
    },
    removeItem(k) {
      try {
        get().removeItem(k);
      } catch {
        /* nothing to remove */
      }
    },
  };
}

/** @param {Store} store @returns {string | null} */
export function readHostKey(store) {
  try {
    return store.getItem(HOST_KEY_STORE);
  } catch {
    return null;
  }
}

/** @param {Store} store @param {string} key */
export function saveHostKey(store, key) {
  try {
    store.setItem(HOST_KEY_STORE, key);
  } catch {
    /* storage blocked: the host just signs in next time */
  }
}

/** @param {Store} store */
export function forgetHostKey(store) {
  try {
    store.removeItem(HOST_KEY_STORE);
  } catch {
    /* nothing to forget */
  }
}

/** The last choices, or null when there are none or they are not valid. @param {Store} store @returns {Choices | null} */
export function readChoices(store) {
  try {
    const raw = store.getItem(CHOICES_STORE);
    if (raw === null) return null;
    const c = JSON.parse(raw);
    if (!c || typeof c !== "object") return null;
    if (!MODES.includes(c.mode) || !PRESETS.includes(c.preset) || !THEME_IDS.includes(c.theme)) return null;
    return { mode: c.mode, preset: c.preset, theme: c.theme };
  } catch {
    return null;
  }
}

/**
 * Remember the mode and theme, and the setup when it is a named one. After a Custom game the
 * last named setup stays, and "normal" is stored if there never was one.
 * @param {Store} store
 * @param {{ mode: string, preset: string }} setup the lobby setup
 * @param {string} theme
 */
export function rememberChoices(store, setup, theme) {
  const preset = PRESETS.includes(setup.preset) ? setup.preset : (readChoices(store)?.preset ?? "normal");
  try {
    store.setItem(CHOICES_STORE, JSON.stringify({ mode: setup.mode, preset, theme }));
  } catch {
    /* storage blocked: nothing is remembered */
  }
}

/** The settings command that puts the remembered choices into a new room. @param {Choices | null} choices */
export function choicesMessage(choices) {
  if (!choices) return null;
  return { t: "cmd", cmd: "settings", settings: { mode: choices.mode, preset: choices.preset, theme: choices.theme } };
}

/** Whether Practice room (not counted) was ticked last time. Nothing or anything else is off. @param {Store} store */
export function readPractice(store) {
  try {
    return store.getItem(PRACTICE_STORE) === "true";
  } catch {
    return false;
  }
}

/** @param {Store} store @param {boolean} on */
export function rememberPractice(store, on) {
  try {
    store.setItem(PRACTICE_STORE, on ? "true" : "false");
  } catch {
    /* storage blocked: the box starts unticked next time */
  }
}
