import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../../public/teachers.html", import.meta.url), "utf8");

test("the fix for a closed projector tab names Back to room, and Reconnect for another computer", () => {
  const fix = page.match(/<h3>The projector tab closed<\/h3><p>(.*?)<\/p>/)?.[1] ?? "";
  assert.equal(fix, "Open the host page again on the same computer and click Back to room. On another computer, click Reconnect to a running room and type the code from the students' screens. The game carries on.");
});
