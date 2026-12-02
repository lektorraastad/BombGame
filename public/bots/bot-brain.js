// The bots' brain for the /bots/ test page (deploy previews only, never on the live game).
// Pure: from each player view it decides what one bot sends and how many milliseconds from now.
// Design: docs/superpowers/specs/2026-12-02-bot-page-design.md

/** @typedef {{ text: string, type: string }} Prompt */
/** @typedef {{ at: number, key: string, msg: { t: "typing", text: string } | { t: "submit", word: string } }} Action */
/** @typedef {"slow" | "normal" | "fast"} Speed */

/** Wait before answering on its turn (ms), and the chance of a silent or ghost answer per prompt. */
export const SPEEDS = {
  slow: { min: 3000, max: 6000, extra: 0.2 },
  normal: { min: 1500, max: 4000, extra: 1 / 3 },
  fast: { min: 800, max: 2000, extra: 0.5 },
};

/** How often a bot gives up on its turn after a few letters, so hearts are lost. */
export const FAIL_RATE = 0.2;

export const BOT_NAMES = [
  "Ada", "Ben", "Cleo", "Dino", "Echo", "Fizz", "Gizmo", "Hex", "Iggy", "Jinx",
  "Kiwi", "Lumo", "Mochi", "Nemo", "Orbit", "Pixel", "Quark", "Rusty", "Sprocket", "Turbo",
  "Uno", "Volt", "Widget", "Xeno", "Yoyo", "Zappy", "Bolt", "Comet", "Dusty", "Ember",
].map((n) => "Bot " + n);

const KEY_GAP_MS = 150;
const TYPED_LETTERS = 3;
const EXTRA_DELAY_MS = 1000;
const RETRY_MS = 400;

/** @param {Prompt} prompt @param {string} word */
export function fits(prompt, word) {
  const t = prompt.text.toLowerCase();
  const w = word.toLowerCase();
  return prompt.type === "starts" ? w.startsWith(t) : prompt.type === "ends" ? w.endsWith(t) : w.includes(t);
}

/** A random word that fits the prompt and isn't in `used`, or null. @param {Prompt} prompt @param {string[]} words @param {Set<string>} used @param {() => number} random */
export function pickWord(prompt, words, used, random) {
  const options = words.filter((w) => !used.has(w) && fits(prompt, w));
  return options.length ? options[Math.min(options.length - 1, Math.floor(random() * options.length))] : null;
}

/** @param {{ words: string[], speed: Speed, random: () => number }} opts */
export function createBrain({ words, speed, random }) {
  const sp = SPEEDS[speed] ?? SPEEDS.normal;
  const used = new Set();
  let lastKey = "";
  /** @type {Prompt | null} */
  let prompt = null;
  let canRetry = false;

  const wait = (/** @type {number} */ extra) => Math.round(sp.min + random() * (sp.max - sp.min)) + extra;

  /** Typing the first letters just before `at`, then (unless giving up) the answer. @returns {Action[]} */
  function answer(/** @type {string} */ word, /** @type {number} */ at, /** @type {number} */ letters, /** @type {boolean} */ submit) {
    /** @type {Action[]} */
    const acts = [];
    const n = Math.min(letters, word.length);
    for (let i = 1; i <= n; i++) acts.push({ at: at - (n - i + 1) * KEY_GAP_MS, key: lastKey, msg: { t: "typing", text: word.slice(0, i) } });
    if (submit) {
      used.add(word);
      acts.push({ at, key: lastKey, msg: { t: "submit", word } });
    }
    return acts;
  }

  return {
    /** The moment the bot last acted on; an action whose key differs is out of date. */
    current: () => lastKey,
    /** @param {any} v a player view @returns {Action[]} */
    onView(v) {
      const me = v?.me;
      if (!me || v.phase !== "playing" || v.paused || !v.prompt) return [];
      const key = [v.prompt.type, v.prompt.text, v.mode?.current, v.mode?.round, me.isOn, me.alive].join("|");
      if (key === lastKey) return [];
      lastKey = key;
      prompt = v.prompt;
      canRetry = false;
      if (me.isOn) {
        const giveUp = random() < FAIL_RATE;
        const word = pickWord(v.prompt, words, used, random);
        if (!word) return [];
        if (giveUp) return answer(word, wait(0), 2, false);
        canRetry = true;
        return answer(word, wait(0), TYPED_LETTERS, true);
      }
      const ghost = me.alive === false && !!me.activity;
      if (!me.canAnswerSilently && !ghost) return [];
      if (random() >= sp.extra) return [];
      const word = pickWord(v.prompt, words, used, random);
      if (!word) return [];
      canRetry = true;
      return [{ at: wait(EXTRA_DELAY_MS), key: lastKey, msg: { t: "submit", word: (used.add(word), word) } }];
    },
    /** One retry with another word after a refusal. @param {any} msg @returns {Action[]} */
    onResult(msg) {
      if (msg?.t !== "result" || msg.ok || !canRetry || !prompt) return [];
      canRetry = false;
      const word = pickWord(prompt, words, used, random);
      if (!word) return [];
      used.add(word);
      return [{ at: RETRY_MS, key: lastKey, msg: { t: "submit", word } }];
    },
  };
}

/** Plain words for why the page or a bot couldn't get in. @param {string} reason */
export function joinErrorText(reason) {
  switch (reason) {
    case "full": return "The room is full (32 players at most).";
    case "locked": return "The room is locked. Unlock it in the control panel first.";
    case "no-room": return "There's no room with that code. Check the code on the projector.";
    case "wrong-passcode": return "Wrong passcode.";
    case "too-many-attempts": return "Too many wrong passcodes. Wait a minute and try again.";
    case "no-passcode-set": return "This server has no host passcode set.";
    default: return `Couldn't join (${reason}).`;
  }
}
