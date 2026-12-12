// The laptop's word box and its moments, as style.css sets them
// (polish batch 1: docs/polish/handover-polish.md, "The playing screens" 2 to 4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const CSS = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");

/** The value of `prop` in the rule whose selector is exactly `sel` (the last such rule wins, as in CSS). */
function value(sel: string, prop: string): string {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rules = [...CSS.matchAll(new RegExp(`(?:^|\\n|\\}|\\*/)\\s*${esc}\\s*\\{([^}]*)\\}`, "g"))];
  const found = rules.map((m) => m[1].match(new RegExp(`(?:^|;)\\s*${prop.replace(/-/g, "\\-")}:\\s*([^;]+)`))?.[1].trim()).filter(Boolean);
  assert.ok(found.length > 0, `${sel} sets ${prop}`);
  return found[found.length - 1] as string;
}

test("the hint is light cream, and full lilac in the ghost box", () => {
  assert.equal(value("#word::placeholder", "color"), "color-mix(in srgb, var(--names) 72%, transparent)");
  assert.equal(value(".wordbox.ghost-box #word::placeholder", "color"), "var(--ghost)");
});
