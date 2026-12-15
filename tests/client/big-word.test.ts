// A word from the wall, big (the wordfire.no batch, item 7): the projector only, in this browser only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderBigWord, bigWordStays } from "../../public/app/big-word.js";

test("the big word: the word as the game's tiles, and one quiet line on how to go back", () => {
  const html = renderBigWord("candidate");
  assert.match(html, /^<div class="big-word" data-big-word role="dialog" aria-modal="true" aria-label="candidate">/);
  const letters = [...html.matchAll(/<span class="tile">([^<]*)<\/span>/g)].map((m) => m[1]).join("");
  assert.equal(letters, "candidate");
  assert.match(html, /<p class="big-back">Click or press Esc to go back<\/p><\/div>$/);
  assert.ok(!/definition|speak|sound/i.test(html), "nothing else on it");
});

test("the big word escapes what it shows", () => {
  const html = renderBigWord('<img src=x onerror="1">');
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes('"1"'));
});

test("the big word stays only while the wall shows it", () => {
  const wall = (over: Record<string, unknown> = {}) => ({ phase: "results", results: { step: "words", words: ["apple", "milk"] }, ...over });
  assert.equal(bigWordStays(wall(), "apple"), true);
  assert.equal(bigWordStays(wall(), "pear"), false, "not on the wall");
  assert.equal(bigWordStays(wall({ results: { step: "awards", words: ["apple"] } }), "apple"), false, "not the wall's step");
  for (const phase of ["lobby", "playing", "paused"]) assert.equal(bigWordStays(wall({ phase }), "apple"), false, phase);
  assert.equal(bigWordStays(null, "apple"), false);
  assert.equal(bigWordStays(wall(), null), false);
  assert.equal(bigWordStays({ phase: "results", results: { step: "words", words: "apple" } }, "apple"), false, "words must be a list");
});
