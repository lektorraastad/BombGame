// DOM wiring for the For teachers page (/teachers): the logo, the credits, and "Copy the text".
// Everything else on the page is plain HTML. Nothing here is sent anywhere.
import { renderLogo } from "./logo.js";
import { esc } from "./escape.js";
import { CREDITS } from "./credits.js";
import { EMOJI_CREDIT } from "./avatars.js";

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
