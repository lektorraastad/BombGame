// The first screens' look in style.css (polish batch 1, pull request 3): the values Roy approved.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const CSS = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");

/** The bodies of every @media block with this query, joined. */
function media(query: string): string {
  const out: string[] = [];
  let at = 0;
  for (;;) {
    const i = CSS.indexOf(`@media ${query} {`, at);
    if (i < 0) return out.join("\n");
    let depth = 0;
    let j = CSS.indexOf("{", i);
    const from = j + 1;
    for (; j < CSS.length; j++) {
      if (CSS[j] === "{") depth++;
      else if (CSS[j] === "}" && --depth === 0) break;
    }
    out.push(CSS.slice(from, j));
    at = j;
  }
}

/** The declarations of the first rule whose selector is exactly sel, in css. */
function rule(css: string, sel: string): string {
  const m = new RegExp(`(^|\\n)[ \\t]*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{`).exec(css);
  assert.ok(m, `a rule for ${sel}`);
  const i = m.index;
  return css.slice(css.indexOf("{", i) + 1, css.indexOf("}", i));
}

test("the room code's caret blinks, 0.6 s on and 0.6 s off, opacity only, and only with motion allowed", () => {
  const motion = media("(prefers-reduced-motion: no-preference)");
  assert.match(rule(motion, ".slot.next::after"), /animation: code-blink 1\.2s step-end infinite/);
  assert.match(motion, /@keyframes code-blink \{\s*50% \{ opacity: 0; \}\s*\}/);
  const count = (css: string) => css.split("code-blink").length - 1;
  assert.equal(count(CSS), count(motion), "no blink outside the no-preference blocks");
});

test("Try the demo is drawn as a link, like How a lesson works (first-screen.md 6)", () => {
  const link = rule(CSS, ".choice-link");
  for (const d of ["width: auto", "margin: 0", "border-radius: 4px", "box-shadow: none"]) assert.ok(link.includes(d), d);
  assert.match(rule(CSS, ".choice-link:active:not(:disabled)"), /box-shadow: none/);
});

test("Join the game and Create a room lift 3 px under a mouse, and only a mouse", () => {
  const mouse = media("(hover: hover) and (pointer: fine)");
  assert.match(rule(mouse, ":is(#join #joinbtn, .hostpage .spark-button)"), /transition: transform 150ms ease-out/);
  assert.match(rule(mouse, ":is(#join #joinbtn, .hostpage .spark-button):hover:not(:active)"), /transform: translateY\(-3px\)/);
});

test("the o and r in the sentence rise once, 0.12 s apart, only with motion allowed", () => {
  const motion = media("(prefers-reduced-motion: no-preference)");
  const first = rule(motion, ".first-line .tile.matched");
  assert.match(first, /animation: tile-rise 420ms cubic-bezier\(0\.34, 1\.56, 0\.64, 1\) both/);
  assert.match(first, /animation-delay: 600ms/);
  assert.match(rule(motion, ".first-line .tile.matched + .tile.matched"), /animation-delay: 720ms/);
  assert.match(motion, /@keyframes tile-rise \{\s*from \{ transform: translateY\(0\); background: var\(--tile\); box-shadow: inset 0 -0\.12em 0 var\(--tile-edge\), 0 0 0 var\(--tile-ink\); \}\s*\}/);
  assert.ok(!/infinite/.test(first), "once");
});
