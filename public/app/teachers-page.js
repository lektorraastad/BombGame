// DOM wiring for the For teachers page (/teachers): the logo, the credits, and "Copy the text".
// Everything else on the page is plain HTML. Nothing here is sent anywhere.
import { renderLogo } from "./logo.js";
import { esc } from "./escape.js";
import { CREDITS } from "./credits.js";
import { EMOJI_CREDIT } from "./avatars.js";
import { runQuickChecks } from "../check/check-client.js";
import { checkVerdict } from "./teachers-check.js";
import { tellRoyBody, sendTellRoy, TELL_TEXTS } from "./tell-roy.js";

/** How long "Copied" shows on the button. */
export const COPIED_MS = 2000;

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

$("teachers-logo").innerHTML = renderLogo("small");
$("credits-lists").innerHTML = `${esc(CREDITS)}<br>${esc(EMOJI_CREDIT)}`;

const copyButton = /** @type {HTMLButtonElement} */ (document.querySelector("[data-copy-say]"));
const sayText = $("say-text");
const copyLabel = copyButton.textContent ?? "Copy the text";
/** @type {ReturnType<typeof setTimeout> | undefined} */
let copiedTimer;

/** Selects the text in place, so the teacher can copy it by hand. */
function selectSayText() {
  const range = document.createRange();
  range.selectNodeContents(sayText);
  const selection = getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText((sayText.textContent ?? "").trim());
  } catch {
    selectSayText();
    return;
  }
  copyButton.textContent = "Copied";
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => (copyButton.textContent = copyLabel), COPIED_MS);
});

// "Run the check": the three quick checks of /check/, shown in place.
const checkButton = /** @type {HTMLButtonElement} */ ($("netcheck-run"));
const checkResult = $("netcheck-result");
const checkDeps = {
  fetch: (/** @type {string} */ url, /** @type {any} */ init) => fetch(url, init),
  WebSocket: WebSocket,
  baseUrl: location.origin,
  now: () => Date.now(),
  setTimeout: (/** @type {() => void} */ fn, /** @type {number} */ ms) => setTimeout(fn, ms),
  clearTimeout: (/** @type {any} */ h) => clearTimeout(h),
};

checkButton.addEventListener("click", async () => {
  checkButton.disabled = true;
  checkResult.textContent = "Checking\u2026";
  try {
    const verdict = checkVerdict(await runQuickChecks(checkDeps));
    checkResult.innerHTML = verdict.ok
      ? `<span class="check-tick" aria-hidden="true">\u2714</span> ${esc(verdict.text)} <a href="/check/">Test a whole lesson (up to 50 minutes)</a>`
      : esc(verdict.text);
  } catch {
    checkResult.textContent = checkVerdict([]).text;
  } finally {
    checkButton.disabled = false;
  }
});

// "Tell Roy": the form is plain HTML; here it is sent in the background to the page's own address.
// Nothing typed is shown back or logged.
const tellForm = /** @type {HTMLFormElement} */ ($("tell-form"));
const tellStatus = $("tell-status");
const tellButton = /** @type {HTMLButtonElement} */ (tellForm.querySelector("button[type=submit]"));

tellForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const body = tellRoyBody(new FormData(tellForm));
  if (body === null) {
    tellStatus.textContent = TELL_TEXTS.blank;
    return;
  }
  tellButton.disabled = true;
  tellStatus.textContent = "";
  const result = await sendTellRoy((url, init) => fetch(url, init), body);
  if (result === "sent") tellForm.reset();
  tellStatus.textContent = TELL_TEXTS[result];
  tellButton.disabled = false;
});
