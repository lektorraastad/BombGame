import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(new URL("../../public/" + file, import.meta.url), "utf8");

const TITLES: Record<string, string> = {
  "index.html": "Wordfire", "host.html": "Wordfire: host", "control.html": "Wordfire: control", "check/index.html": "Wordfire – connection test",
};
test("every page's tab title says Wordfire", () => {
  for (const [file, title] of Object.entries(TITLES)) assert.ok(read(file).includes(`<title>${title}</title>`), file);
});
test("no page shows the words Bomb game", () => {
  for (const file of Object.keys(TITLES)) assert.ok(!/Bomb game/i.test(read(file)), file);
});
test("the connection test's report starts with Wordfire", () => assert.ok(read("check/check-client.js").includes('"Wordfire connection test"')));
