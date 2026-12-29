// The first screens load in one go (refinements 11 and 15): every script a page needs is asked for at
// once, and a wrong address gets a page of its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, posix } from "node:path";
import { renderLogo } from "../../public/app/logo.js";

const PUBLIC = new URL("../../public", import.meta.url);
const read = (path: string) => readFileSync(new URL(PUBLIC.href + path), "utf8");

/** Every module a page's script reaches by static import, the script itself too. */
function reached(path: string, seen = new Set<string>()): Set<string> {
  if (seen.has(path)) return seen;
  seen.add(path);
  for (const [, from] of read(path).matchAll(/^(?:import|export)\s[^;]*?from\s+"(\.[^"]+)";/gm)) reached(posix.join(dirname(path), from), seen);
  return seen;
}

for (const [page, script] of [["/index.html", "/app/player-page.js"], ["/host.html", "/app/host-page.js"]]) {
  test(`${page} asks for all its scripts at once, and no others`, () => {
    const html = read(page);
    const asked = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
    assert.deepEqual([...asked].sort(), [...reached(script)].sort());
    assert.ok(html.includes(`<script type="module" src="${script}"></script>`));
  });
}

test("the host page's card is hidden until the page knows which one it is", () => {
  assert.match(read("/host.html"), /<div class="join-card host-card checking">/);
});

test("a wrong address: the logo, a way back to the game, no search engines and no scripts", () => {
  const html = read("/404.html");
  assert.match(html, /<html lang="en" translate="no" data-theme="workshop">/);
  assert.ok(html.includes('<meta name="robots" content="noindex">') && !html.includes('rel="canonical"'));
  assert.ok(html.includes('<meta name="color-scheme" content="dark">') && html.includes('<link rel="icon" href="/favicon.svg" type="image/svg+xml">'));
  assert.ok(html.includes(renderLogo("large")), "the logo as logo.js draws it");
  assert.match(html, /<a class="lost-join" href="\/">Join a game<\/a>/);
  assert.ok(!html.includes("<script"));
  for (const [, url] of html.matchAll(/(?:href|src)="([^"#]+)"/g)) assert.ok(url.startsWith("/"), `${url} works from any address`);
});
