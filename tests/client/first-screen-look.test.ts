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
  const i = css.indexOf(`${sel} {`);
  assert.ok(i >= 0, `a rule for ${sel}`);
  return css.slice(css.indexOf("{", i) + 1, css.indexOf("}", i));
}

test("the room code's caret blinks, 0.6 s on and 0.6 s off, opacity only, and only with motion allowed", () => {
  const motion = media("(prefers-reduced-motion: no-preference)");
  assert.match(rule(motion, ".slot.next::after"), /animation: code-blink 1\.2s step-end infinite/);
  assert.match(motion, /@keyframes code-blink \{\s*50% \{ opacity: 0; \}\s*\}/);
  const count = (css: string) => css.split("code-blink").length - 1;
  assert.equal(count(CSS), count(motion), "no blink outside the no-preference blocks");
});
