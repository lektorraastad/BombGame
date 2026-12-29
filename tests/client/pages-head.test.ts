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

// ---- the tab icon, the link preview and the search engine lines (the wordfire.no batch) ----

import { existsSync, readdirSync, statSync } from "node:fs";

const SITE = "https://wordfire.no";
/** Every page a person opens, and the address it lives at. */
const PAGES: Record<string, string> = {
  "index.html": "/", "host.html": "/host", "control.html": "/control", "teachers.html": "/teachers", "stats/index.html": "/stats/", "check/index.html": "/check/",
};
/** Kept out of search results (Roy, 15 December 2026): only the front page and For teachers are listed. */
const NOINDEX = ["host.html", "control.html", "stats/index.html", "check/index.html"];
const TEXT = "Type a word with the bomb&#39;s letters in it, before it explodes.";

/** The tag that opens with `start` (e.g. `<meta property="og:url"`), or null. */
const tag = (h: string, start: string) => h.match(new RegExp(`${start.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^>]*>`))?.[0] ?? null;
const attr = (t: string | null, name: string) => t?.match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? null;

for (const [name, path] of Object.entries(PAGES)) {
  test(`${name}: the icons, the link preview on ${SITE}, its own canonical address${NOINDEX.includes(name) ? " and noindex" : ""}`, () => {
    const h = page(name);
    const head = h.slice(0, h.indexOf("</head>"));
    assert.equal(attr(tag(head, '<link rel="icon" href="/favicon.ico"'), "sizes"), "16x16 32x32 48x48");
    assert.equal(attr(tag(head, '<link rel="icon" href="/favicon.svg"'), "type"), "image/svg+xml");
    assert.ok(tag(head, '<link rel="apple-touch-icon" href="/apple-touch-icon.png"'));
    assert.equal(attr(tag(head, '<meta name="description"'), "content"), TEXT);
    assert.equal(attr(tag(head, '<link rel="canonical"'), "href"), SITE + path);
    const og = (p: string) => attr(tag(head, `<meta property="og:${p}"`), "content");
    assert.equal(og("type"), "website");
    assert.equal(og("site_name"), "Wordfire");
    assert.equal(og("title"), "Wordfire: a word game for English lessons");
    assert.equal(og("description"), TEXT);
    assert.equal(og("url"), SITE + path);
    assert.equal(og("image"), `${SITE}/wordfire-card.png`);
    assert.equal(og("image:width"), "1200");
    assert.equal(og("image:height"), "630");
    assert.ok((og("image:alt") ?? "").length > 20);
    assert.equal(attr(tag(head, '<meta name="twitter:card"'), "content"), "summary_large_image");
    assert.equal(attr(tag(head, '<meta name="robots"'), "content"), NOINDEX.includes(name) ? "noindex" : null);
  });
}

test("the icon and picture files the pages name are there, at their sizes", () => {
  const file = (f: string) => new URL(`../../public/${f}`, import.meta.url);
  const png = (f: string) => {
    const b = readFileSync(file(f));
    assert.equal(b.subarray(1, 4).toString(), "PNG", f);
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  assert.deepEqual(png("apple-touch-icon.png"), [180, 180]);
  assert.deepEqual(png("wordfire-card.png"), [1200, 630]);
  const svg = readFileSync(file("favicon.svg"), "utf8");
  assert.match(svg, /^<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*viewBox="/);
  assert.ok(!/<script|href=|url\(/i.test(svg), "a plain drawing: no script and nothing loaded from elsewhere");
  // An ICO with three PNG pictures: 16, 32 and 48.
  const ico = readFileSync(file("favicon.ico"));
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)], [0, 1, 3]);
  assert.deepEqual([0, 1, 2].map((i) => ico[6 + 16 * i]), [16, 32, 48]);
  for (let i = 0; i < 3; i++) {
    const at = ico.readUInt32LE(6 + 16 * i + 12);
    assert.equal(ico.subarray(at + 1, at + 4).toString(), "PNG");
    assert.equal(ico.readUInt32BE(at + 16), [16, 32, 48][i]);
  }
});

test("no page, script or style in public/ names the old netlify.app address", () => {
  const walk = (dir: URL): string[] => readdirSync(dir).flatMap((n) => {
    const u = new URL(n, dir);
    return statSync(u).isDirectory() ? walk(new URL(`${n}/`, dir)) : /\.(html|js|css|txt|svg)$/.test(n) ? [u.pathname] : [];
  });
  const hits = walk(new URL("../../public/", import.meta.url)).filter((f) => readFileSync(f, "utf8").includes("netlify.app"));
  assert.deepEqual(hits, []);
});

test("every page a person opens is in the list above (a new page gets the same lines)", () => {
  const pages = ["index.html", "host.html", "control.html", "teachers.html", "stats/index.html", "check/index.html"];
  for (const p of pages) assert.ok(existsSync(new URL(`../../public/${p}`, import.meta.url)), p);
  const top = readdirSync(new URL("../../public/", import.meta.url)).filter((n) => n.endsWith(".html"));
  // 404.html has a test of its own (first-load.test.ts): it answers every wrong address, so it has none of its own.
  assert.deepEqual(top.sort(), ["404.html", "control.html", "host.html", "index.html", "teachers.html"]);
});
