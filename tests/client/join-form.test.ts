import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanCode, codeSlots, joinExample, joinLink, firstScreen, firstFocus, movesToName } from "../../public/app/join-form.js";
import { tiles } from "../../public/app/tiles.js";

/** How many times needle occurs in s. */
const count = (s: string, needle: string) => s.split(needle).length - 1;

test("cleanCode keeps four upper-case letters", () => {
  assert.equal(cleanCode("xa vu"), "XAVU");
  assert.equal(cleanCode("x1a2v3u4z"), "XAVU");
  assert.equal(cleanCode("åé<b>"), "B");
  assert.equal(cleanCode(""), "");
});

test("codeSlots: typed letters are tiles, the next slot is marked only when focused", () => {
  assert.equal(count(codeSlots("XA", true), 'class="slot full"'), 2);
  assert.equal(count(codeSlots("XA", true), 'class="slot next"'), 1);
  assert.equal(count(codeSlots("XA", false), 'class="slot next"'), 0);
  assert.equal(count(codeSlots("XAVU", true), 'class="slot next"'), 0);
  assert.equal(count(codeSlots("", false), 'class="slot"'), 4);
});

test("codeSlots never shows more than four slots and escapes", () => {
  assert.equal(count(codeSlots("ABCDEFG", true), "<span"), 4);
  assert.ok(!codeSlots("<b>", true).includes("<b>"));
});

test("the control page's example is the game's own bomb and tiles", () => {
  const h = joinExample();
  assert.ok(h.includes("CONTAINS") && h.includes(tiles("OR")) && h.includes('class="tile matched"'));
});

/** The text a screen reader or a reader gets, tags gone and spaces evened. */
const text = (h: string) => h.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

test("the first screens' drawing: the bomb beside the name, no CONTAINS, the OR tiles on the bomb (B3-3)", () => {
  const h = firstScreen();
  assert.ok(!h.includes("p-ask") && !h.includes("CONTAINS"));
  assert.ok(h.includes(`<div class="p-prompt">${tiles("OR")}</div>`));
  assert.ok(!h.includes("bomb-fuse") && !h.includes("bomb-flame"), "the bomb has no fuse or flame of its own");
  assert.match(h, /<div class="first-bomb" aria-hidden="true">/);
});

test("the first screens' drawing: one rope from the bomb's cap, in the logo's units", () => {
  const h = firstScreen();
  assert.match(h, /<h1 class="first-name"><svg[^>]*viewBox="-396\.6 -91\.9 894\.6 414\.6"[^>]*role="img" aria-label="Wordfire"/);
  assert.ok(h.includes('d="M-69.6 -4.3 C-56 -18 -20 14.3 10 14.5 C150 17.8'), "the rope starts at the cap");
  assert.equal(count(h, "logo-flame"), 1, "one flame");
  // The ratios the CSS lays the drawing out with: its width, the "w"'s left edge, the sentence's top.
  assert.match(h, /--first-w:2\.1577;--first-x:0\.9614;--first-y:0\.33/);
});

test("the first screens' sentence has the tiled word in it, read as 'word'", () => {
  const h = firstScreen();
  const line = h.slice(h.indexOf('<p class="first-line">'));
  assert.equal(text(line.slice(0, line.indexOf("</p>"))), "Type a word with the bomb's letters in it, before it explodes.");
  assert.match(line, /<span class="first-word" role="img" aria-label="word">/);
  assert.equal(count(line.slice(0, line.indexOf("</p>")), 'class="tile matched"'), 2);
});

test("the teachers' line goes under the sentence, escaped; the students' screen has none", () => {
  assert.ok(!firstScreen().includes("join-line"));
  assert.ok(firstScreen("<b>").includes('<p id="join-line" class="first-note">&lt;b&gt;</p>'));
  const h = firstScreen("Open this page");
  assert.ok(h.indexOf("first-line") < h.indexOf("join-line"));
});

test("the cursor starts in the room code, or in the name when the code is already there (first-screen.md 1)", () => {
  assert.equal(firstFocus(""), "code");
  assert.equal(firstFocus("XAV"), "code");
  assert.equal(firstFocus("xavu"), "nick");
  assert.equal(firstFocus("XAVU"), "nick");
});

test("the cursor moves to the name only when the code has just become four letters (first-screen.md 3)", () => {
  assert.equal(movesToName("XAV", "XAVU"), true);
  assert.equal(movesToName("", "XAVU"), true, "a paste");
  assert.equal(movesToName("XAVU", "XAVU"), false, "fixing a letter in a full code");
  assert.equal(movesToName("XAVU", "XAV"), false);
  assert.equal(movesToName("XA", "XAV"), false);
});

test("joinLink is the site and the room code", () => {
  assert.equal(joinLink("https://wordfire.netlify.app", "ABCD"), "https://wordfire.netlify.app/?code=ABCD");
  assert.equal(joinLink("http://localhost:8080", "A B"), "http://localhost:8080/?code=A%20B");
});
