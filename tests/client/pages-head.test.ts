// Every page a person opens says: don't translate this English game, and draw the browser's own parts
// (scrollbars, dropdowns, tick boxes) dark (polish batch 1, pull request 3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = (name: string) => readFileSync(new URL(`../../public/${name}`, import.meta.url), "utf8");

for (const name of ["index.html", "host.html", "control.html", "teachers.html"]) {
  test(`${name} is not translated and uses the dark colour scheme`, () => {
    const h = page(name);
    assert.match(h, /<html lang="en" translate="no"/);
    assert.ok(h.includes('<meta name="google" content="notranslate">'));
    assert.ok(h.includes('<meta name="color-scheme" content="dark">'));
    assert.ok(h.includes('<meta name="theme-color" content="#182238">'), "Workshop's stage until the page knows the theme");
  });
}

test("style.css asks for the dark colour scheme", () => {
  const css = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");
  assert.match(css, /:root \{[^}]*color-scheme: dark;/);
});
