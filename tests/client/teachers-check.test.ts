import { test } from "node:test";
import assert from "node:assert/strict";
import { checkVerdict, verdictHtml } from "../../public/app/teachers-check.js";

const step = (s: "http" | "ws-open" | "round-trip", ok = true) => ({ step: s, ok, detail: "" });
const all = (bad: string[] = []) =>
  (["http", "ws-open", "round-trip"] as const).map((s) => step(s, !bad.includes(s)));

test("all three passing says 4 of 4", () => {
  assert.deepEqual(checkVerdict(all()), { ok: true, text: "This network can run Wordfire. 4 of 4 checks passed." });
});

test("http failing: the server can't be reached", () => {
  const v = checkVerdict(all(["http"]));
  assert.equal(v.ok, false);
  assert.equal(v.text, "The page loads, but the game server can't be reached from this network. Ask your school's IT to allow wordfire.netlify.app.");
});

test("ws-open failing: live connections are blocked", () => {
  const v = checkVerdict(all(["ws-open", "round-trip"]));
  assert.equal(v.ok, false);
  assert.equal(v.text, "Live connections are blocked on this network. Ask your school's IT to allow WebSockets for wordfire.netlify.app.");
});

test("round-trip failing: messages get lost", () => {
  const v = checkVerdict(all(["round-trip"]));
  assert.equal(v.ok, false);
  assert.equal(v.text, "Messages don't get through reliably on this network. Tell Roy with the form at the bottom of this page.");
});

test("the first failing step in order decides", () => {
  assert.match(checkVerdict(all(["http", "ws-open", "round-trip"])).text, /game server can't be reached/);
});

test("a missing step counts as failed", () => {
  assert.equal(checkVerdict([]).ok, false);
});

test("verdictHtml: a pass gets the tick and the whole-lesson link; a failure the red cross, escaped, no link", () => {
  assert.equal(
    verdictHtml({ ok: true, text: "This network can run Wordfire. 4 of 4 checks passed." }),
    '<span class="check-tick" aria-hidden="true">\u2714</span> This network can run Wordfire. 4 of 4 checks passed. <a href="/check/">Test a whole lesson (up to 50 minutes)</a>',
  );
  const bad = verdictHtml({ ok: false, text: "Live connections are <blocked>." });
  assert.equal(bad, '<span class="check-cross" aria-hidden="true">\u2716</span> Live connections are &lt;blocked&gt;.');
});
