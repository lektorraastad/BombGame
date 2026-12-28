// Names that are too wide for their plate: "Aleksandra Wiśni" becomes "Aleksandra W." instead of
// "Aleksandra Wi…". The renderers put the short name beside the whole one (data-short); only the
// browser knows which plates are too narrow, so fitNames looks after each redraw.
import { esc } from "./escape.js";

/** The first character as a reader sees it (an emoji of several parts is one). @param {string} s */
function firstCharacter(s) {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    for (const part of new Intl.Segmenter("en", { granularity: "grapheme" }).segment(s)) return part.segment;
  }
  return Array.from(s)[0] ?? "";
}

/**
 * The name with its last word as an initial, or null when there is only one word or it gets no shorter.
 * @param {string} nickname @returns {string | null}
 */
export function shortName(nickname) {
  const words = (typeof nickname === "string" ? nickname : "").split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  const last = words[words.length - 1];
  const initial = `${firstCharacter(last)}.`;
  if (initial.length >= last.length) return null;
  return [...words.slice(0, -1), initial].join(" ");
}

/** The attribute for a name's element, or "". @param {string} nickname */
export function shortAttr(nickname) {
  const short = shortName(nickname);
  return short === null ? "" : ` data-short="${esc(short)}"`;
}

/**
 * After a redraw: every name on a plate that cuts it shows its short form ("Aleksandra W."), or where even
 * that is too wide the same without the initial ("Aleksandra"), and its whole text as a title. Each round
 * reads every plate before it writes, so the page is laid out at most three times.
 * @param {ParentNode} root
 */
export function fitNames(root) {
  const names = /** @type {HTMLElement[]} */ ([...root.querySelectorAll(".seat .name, .name[data-short]")]);
  const cut = (/** @type {HTMLElement[]} */ list) => list.filter((n) => n.scrollWidth > n.clientWidth + 1);
  const tooWide = cut(names);
  for (const el of tooWide) {
    el.title = el.textContent ?? "";
    if (el.dataset.short) el.textContent = el.dataset.short;
  }
  const still = cut(tooWide.filter((el) => el.dataset.short));
  for (const el of still) el.textContent = (el.dataset.short ?? "").replace(/ \S+$/, "");
}
