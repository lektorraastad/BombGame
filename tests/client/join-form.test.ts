import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanCode, codeSlots, joinExample, joinLink } from "../../public/app/join-form.js";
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

test("the example is the game's own bomb and tiles", () => {
  const h = joinExample();
  assert.ok(h.includes("CONTAINS") && h.includes(tiles("OR")) && h.includes('class="tile matched"'));
});

test("joinLink is the site and the room code", () => {
  assert.equal(joinLink("https://wordfire.netlify.app", "ABCD"), "https://wordfire.netlify.app/?code=ABCD");
  assert.equal(joinLink("http://localhost:8080", "A B"), "http://localhost:8080/?code=A%20B");
});
