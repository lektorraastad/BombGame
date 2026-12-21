import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../../public/teachers.html", import.meta.url), "utf8");

test("the fix for a closed projector tab names Back to room, and Reconnect for another computer", () => {
  const fix = page.match(/<h3>The projector tab closed<\/h3><p>(.*?)<\/p>/)?.[1] ?? "";
  assert.equal(fix, "Open the host page again on the same computer and click Back to room. On another computer, click Reconnect to a running room and type the code from the students' screens. The game carries on.");
});

const css = readFileSync(new URL("../../public/app/teachers.css", import.meta.url), "utf8");
/** The declarations of the rule whose selector is exactly `sel`, at a line start. */
const rule = (sel: string) => css.match(new RegExp(`^${sel.replace(/[.*+?^${}()|[\]\\#:]/g, "\\$&")} \\{([^}]*)\\}`, "m"))?.[1] ?? "";

test("the opening line fits one line, the mode table is the page's size, a check result sits in a box", () => {
  assert.match(rule(".t-lead"), /max-width: 46em/);
  assert.match(rule(".mode-table"), /font-size: 16px/);
  assert.match(rule(".mode-table thead th"), /font-size: 14px/);
  const box = rule("#netcheck-result:not(:empty)");
  assert.match(box, /background: var\(--panel\)/);
  assert.match(box, /padding: 10px 14px/);
  assert.match(box, /border-radius: 10px/);
  assert.match(rule(".check-cross"), /color: var\(--refusal\)/);
});

test("Everyone at once: how long a game takes, and the line under the table (Roy, 15 December 2026)", () => {
  assert.ok(page.includes(`<td data-label="A game takes">Usually much quicker than Classic. It depends on the class.</td>`));
  assert.ok(page.includes("<p>A full class in Classic takes 20 to 25 minutes. Short on time? Start with Everyone at once, or click Sudden death in Classic or Random to end the game in a few minutes. For a new or weaker class, pick Gentle: easier letters, 3 lives and more time.</p>"));
  assert.ok(!page.includes("It varies depending on student skill."));
});

test("Words we played: where Copy words is", () => {
  assert.ok(page.includes("Copy words copies them, one per line. The button is on the bar at the top of the big screen and in the control panel."));
});

test("Words we played: a click on a word shows it big", () => {
  assert.ok(page.includes("The button is on the bar at the top of the big screen and in the control panel. Click a word to show it big, for a quick class talk.</p>"));
});

test("Groups: a row in the modes table, between Random and Everyone at once", () => {
  const rows = [...page.matchAll(/<tr><th scope="row">([^<]+)<\/th>/g)].map((m) => m[1]);
  assert.deepEqual(rows, ["Classic", "Random", "Groups", "Everyone at once"]);
  const row = page.match(/<tr><th scope="row">Groups<\/th>(.*?)<\/tr>/)?.[1] ?? "";
  assert.ok(row.includes(`<td data-label="How it plays">The class plays in 2 to 4 circles, each with its own bomb, then one final circle.</td>`));
  assert.ok(row.includes(`<td data-label="Good for">A full class who want the bomb going round. At least 12 students.</td>`));
});

test("Groups: short on time, and the quick fixes name Groups", () => {
  assert.ok(page.includes("<p>Short on time in Groups? Click Start the final now, and Sudden death once the final is on.</p>"));
  assert.ok(page.includes("In Classic, Random and Groups the bomb waits 5 seconds, then moves on and they lose a heart."));
  assert.ok(page.includes("<p>Click Sudden death (Classic, Random and the final in Groups). In Groups, Start the final now ends the circles first."));
});
