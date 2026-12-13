// A letter typed while the word box has lost the cursor (after Tab, say) goes into the box, as a click
// anywhere already brings the cursor back (polish batch 1). Pure: player-page.js does the focusing.

/** Elements that keep their own keys: other fields and buttons (Enter and Space must still work on them). */
const OWN_KEYS = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON"]);

/**
 * Whether a key press should go into the word box: a single plain letter (any alphabet, ø and é
 * included), with no Ctrl, Alt or Cmd and not in the middle of a dead key, while nothing that takes
 * typing (the box itself, another field, a button, an editable area) has the keyboard.
 * @param {string} key KeyboardEvent.key
 * @param {{ ctrlKey: boolean, altKey: boolean, metaKey: boolean, isComposing: boolean }} mods
 * @param {{ tag: string, id: string, type: string, editable?: boolean } | null} active what has the keyboard
 * @returns {boolean}
 */
export function takesLetter(key, mods, active) {
  if (typeof key !== "string" || !/^\p{L}$/u.test(key)) return false;
  if (mods.ctrlKey || mods.altKey || mods.metaKey || mods.isComposing) return false;
  if (!active) return true;
  return !OWN_KEYS.has(active.tag) && active.editable !== true;
}
