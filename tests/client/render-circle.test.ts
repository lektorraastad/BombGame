import { test } from "node:test";
import assert from "node:assert/strict";
import { shortAttr } from "../../public/app/fit-names.js";
import { readFileSync } from "node:fs";
import { renderCircle, spotlightText, circleMoments, nameClass, seatRooms } from "../../public/app/render-circle.js";
import { seatPosition, screenAngle } from "../../public/app/circle-geometry.js";
import { arrowAt, renderBomb, type BombState } from "../../public/app/bomb.js";
import { avatarImg } from "../../public/app/avatars.js";
import { matchedTiles, matchedText, tiles } from "../../public/app/tiles.js";
import { esc } from "../../public/app/escape.js";
import { POP_MS, EXAMPLES_MS } from "../../public/app/motion.js";

const CSS = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");
const BOMB: BombState = { lit: true, arrow: { from: 0, to: 90, elapsedMs: 600 }, countdownMs: null, fuse: null, explosion: null };

type P = Record<string, unknown>;
const player = (id: string, over: P = {}): P => ({
  id, nickname: id, lives: 3, alive: true, connected: true, spectator: false, avatar: 0, ...over,
});
/** A Classic view: everyone seated in order, `current` on. */
const classic = (players: P[], current: string | null, over: P = {}): any => ({
  phase: "playing", players, mode: { current, seats: players.map((p) => p.id) }, ...over,
});
/** An Everyone at once view: no seats, no current player. */
const everyone = (players: P[]): any => ({ phase: "playing", players, mode: { round: 1 } });
const draw = (view: any, over: Record<string, unknown> = {}) =>
  renderCircle(view, { compact: false, bomb: BOMB, centre: "", ...over } as any);

/** Each seat's opening tag and inner HTML, in order. Seats hold no nested <div>. */
const seats = (html: string) =>
  [...html.matchAll(/<div class="(seat[^"]*)" style="([^"]*)">(.*?)<\/div>/gs)].map((m) => ({ cls: m[1].split(" "), style: m[2], inner: m[3] }));

test("32 seats stay inside the box, in two separate rings", () => {
  for (let i = 0; i < 32; i++) {
    const s = seatPosition(i, 32);
    assert.ok(s.left >= 5 && s.left <= 95 && s.top >= 5 && s.top <= 95);
  }
  assert.equal(seatPosition(0, 32).ring, 0);
  assert.equal(seatPosition(1, 32).ring, 1);
  assert.equal(seatPosition(1, 20).ring, 0);
});

test("seat shows avatar, escaped 16-char name, hearts, matched last word", () => {
  const name = "<script>æøå😀ÆØÅ!";
  assert.equal(Array.from(name).length, 16);
  const lastWord = { word: "station", prompt: { text: "st", type: "contains" } };
  const html = draw(classic([player("a", { nickname: name, avatar: 7, lives: 2, lastWord }), player("b")], "b"));
  assert.ok(!html.includes("<script>"));
  const [a] = seats(html);
  assert.ok(a.inner.includes(avatarImg(7)));
  assert.ok(a.inner.includes(`<span class="name long-3"${shortAttr(name)}>${esc(name)}</span>`), "the whole name, escaped");
  assert.ok(a.inner.includes(`<span class="lives">❤❤</span>`));
  assert.ok(a.inner.includes(`<span class="last-word">${matchedTiles("station", lastWord.prompt)}</span>`));
  assert.equal((a.inner.match(/tile matched/g) ?? []).length, 2);
  assert.ok(!a.inner.includes('class="typing"') && !a.inner.includes('class="answered"') && !a.inner.includes('class="away"'));
});

test("last words and prompts from players are escaped", () => {
  const lastWord = { word: "<img src=x onerror=alert(1)>", prompt: { text: "<b>", type: "contains" } };
  const html = draw(classic([player("a", { lastWord, nickname: `"'&` }), player("b")], "b"));
  assert.ok(!html.includes("<img src=x") && !html.includes("<b>"));
  assert.ok(html.includes("&quot;&#39;&amp;"));
});

test("seats sit where circle-geometry puts them, in seat order", () => {
  const ps = [player("a"), player("b"), player("c")];
  const view = classic(ps, "a");
  view.mode.seats = ["c", "a", "b"];
  const s = seats(draw(view));
  assert.equal(s.length, 3);
  assert.deepEqual(s.map((x) => x.inner.match(/class="name">([^<]*)/)![1]), ["c", "a", "b"]);
  s.forEach((x, i) => {
    const p = seatPosition(i, 3);
    assert.equal(x.style, `left:${p.left.toFixed(1)}%;top:${p.top.toFixed(1)}%`);
  });
});

test("two rings: the current player shows typing with a caret instead of the last word", () => {
  const lastWord = { word: "best", prompt: { text: "st", type: "ends" } };
  const ps = [player("a", { lastWord }), player("b", { lastWord }), ...Array.from({ length: 22 }, (_, i) => player(`x${i}`))];
  const [a, b] = seats(draw(classic(ps, "a", { typing: "sta<" })));
  assert.ok(a.cls.includes("on") && !b.cls.includes("on"));
  assert.ok(a.inner.includes(`<span class="typing">${tiles("sta<")}<span class="caret"></span></span>`));
  assert.ok(!a.inner.includes("last-word"), "typing replaces the last word");
  assert.ok(b.inner.includes('class="last-word"') && !b.inner.includes("typing"), "others keep theirs");

  // Nothing typed yet: just the caret.
  const [empty] = seats(draw(classic(ps, "a", { typing: "" })));
  assert.ok(empty.inner.includes(`<span class="typing">${tiles("")}<span class="caret"></span></span>`));

  // Live typing off: the view has no typing, so the last word stays.
  const [off] = seats(draw(classic(ps, "a")));
  assert.ok(off.inner.includes('class="last-word"') && !off.inner.includes("caret"));
});

test("answered players get a tick; out players are marked out", () => {
  const ps = [
    player("a", { answered: true }),
    player("b", { answered: false }),
    player("c", { alive: false, lives: 0 }),
    player("d", { connected: false }),
    player("e", { spectator: true }),
  ];
  const s = seats(draw(everyone(ps)));
  assert.equal(s.length, 4, "spectators aren't on the circle");
  assert.ok(s[0].inner.includes(`<span class="answered" aria-label="answered">✓</span>`));
  assert.ok(!s[1].inner.includes("answered"));
  assert.ok(s[2].cls.includes("out"));
  assert.ok(s[2].inner.includes(`<span class="lives">out</span>`));
  assert.ok(!s[0].cls.includes("out") && !s.some((x) => x.cls.includes("on")), "nobody is on in Everyone at once");
  assert.ok(s[3].inner.includes(`<span class="away">offline</span>`));
});

test("more than 20 seats are small", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => player(`p${i}`));
  const s21 = seats(draw(classic(many(21), "p0")));
  assert.equal(s21.length, 21);
  assert.ok(s21.every((x) => x.cls.includes("small")));
  s21.forEach((x, i) => assert.equal(x.cls.includes("ring-1"), i % 2 === 1, `seat ${i}`));
  const s20 = seats(draw(classic(many(20), "p0")));
  assert.ok(s20.every((x) => !x.cls.includes("small") && !x.cls.includes("ring-1")));
});

test("a new arrival pops in, started part-way through", () => {
  const ps = [player("a"), player("b"), player("c")];
  const popElapsed = (pid: string) => ({ a: 120.4, b: null, c: Number.NaN } as Record<string, number | null>)[pid];
  const [a, b, c] = seats(draw(everyone(ps), { popElapsed }));
  assert.ok(a.cls.includes("pop"));
  assert.match(a.style, /;animation-delay:-120ms$/);
  assert.ok(!b.cls.includes("pop") && !b.style.includes("animation"));
  assert.ok(!c.cls.includes("pop") && !/NaN/.test(c.style), "junk never reaches the markup");
});

test("the circle: square box class, compact, and the bomb with its centre in the middle", () => {
  const view = classic([player("a"), player("b")], "a");
  const html = draw(view, { centre: '<span class="x">ST</span>' });
  assert.match(html, /^<div class="circle">/);
  assert.match(draw(view, { compact: true }), /^<div class="circle compact">/);
  assert.ok(html.includes(`<div class="circle-centre">${renderBomb(BOMB, '<span class="x">ST</span>')}</div>`));
});

test("style.css: the circle box is square, so the arrow's angle is the seat's angle", () => {
  const rule = CSS.match(/(?:^|\n)\.circle \{([^}]*)\}/);
  assert.ok(rule, "a .circle rule");
  assert.match(rule[1], /aspect-ratio:\s*1\s*;/);
});

test("style.css: the pop lasts POP_MS and is off under reduced motion", () => {
  assert.match(CSS, new RegExp(`\\.seat\\.pop \\{[^}]*animation: seat-pop ${POP_MS}ms`));
  assert.match(CSS, /@keyframes seat-pop\b/);
  const reduced = [...CSS.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
  assert.match(reduced, /\.seat\.pop[^{]*\{[^}]*animation: none/);
});

test("style.css: the typing caret is steady; outside the bomb only the pops, the first screens and the moments animate", () => {
  // The projector's typing caret (.caret) never blinks. The room code's caret on the first screens does
  // (code-blink, polish batch 1, first-screen.md 1): it is a different caret.
  assert.ok(!/caret-blink/.test(CSS), "no caret keyframes");
  const caret = [...CSS.matchAll(/([^{}]*\.caret[^{}]*)\{([^}]*)\}/g)];
  assert.ok(caret.length > 0, "a .caret rule");
  for (const m of caret) assert.ok(!/animation/.test(m[2]), m[1]);
  const moments = CSS.indexOf("/* ---- The moments");
  // The emoji page's own emoji pops when it changes (spec 4.8), and a new arrival's seat pops in. The
  // first screens' flame flickers, the room code's caret blinks and the o and r rise once (polish batch 1).
  // The lobby's Start bomb grows and rings while the teacher points at it (animation item 2). A clicked
  // word on the results wall pops in big (wordfire.no batch, 200 ms, in a motion block only).
  assert.deepEqual([...CSS.slice(0, moments).matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]).sort(), ["big-pop", "code-blink", "logo-flicker", "seat-pop", "start-grow", "start-ring", "tile-rise", "you-pop"]);
});

test("style.css: the ⚙ panel slides in over 250 ms on the named panel curve, in a motion block only", () => {
  assert.match(CSS, /--ease-panel: cubic-bezier\(0\.32, 0\.72, 0, 1\);/);
  const rule = CSS.indexOf("  .overlay { transition: transform 250ms var(--ease-panel); }");
  assert.ok(rule > 0, "the transition");
  assert.ok(CSS.includes("  @starting-style { .overlay { transform: translateX(100%); } }"), "from off the right");
  const block = CSS.lastIndexOf("@media (prefers-reduced-motion: no-preference) {", rule);
  assert.ok(block >= 0 && !CSS.slice(block, rule).includes("\n}\n"), "inside a no-preference block");
});

test("nameClass steps by length: 10 → name, 11 → long-1, 14 → long-2, 16 → long-3, and emoji count as one character", () => {
  assert.equal(nameClass("Kristian J"), "name");
  assert.equal(nameClass("Kristian Jo"), "name long-1");
  assert.equal(nameClass("Kristian Joh"), "name long-1");
  assert.equal(nameClass("Kristian Johns"), "name long-2");
  assert.equal(nameClass("Kristian Johnse"), "name long-3");
  assert.equal(nameClass("Kristian Johnsen"), "name long-3");
  // An emoji is one character, not two UTF-16 units: 10 characters stay "name".
  assert.equal(nameClass("Kristian 🙂"), "name");
  assert.equal(nameClass("Ann"), "name");
  assert.equal(nameClass(""), "name");
});

test("a seat's name carries its length class", () => {
  const html = draw(classic([player("a", { nickname: "Kristian Johnsen" }), player("b", { nickname: "Ola" })], "b"));
  assert.ok(html.includes('<span class="name long-3" data-short="Kristian J.">Kristian Johnsen</span>'), html);
  assert.ok(html.includes('<span class="name">Ola</span>'));
  // The refused shake keeps it too.
  const shaken = draw(classic([player("a", { nickname: "Kristian Johnsen" }), player("b")], "a"), { refused: { pid: "a", elapsedMs: 10 } });
  assert.ok(shaken.includes('<span class="name long-3 shake" data-short="Kristian J." style="animation-delay:-10ms">Kristian Johnsen</span>'), shaken);
});

test("style.css: seat names stay on one line, shrink by length and are cut with … last", () => {
  const rule = (sel: string) => CSS.match(new RegExp(`\\n${sel.replace(/[.()*:>-]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
  const name = rule(".circle .seat .name");
  for (const v of [/white-space:\s*nowrap/, /overflow:\s*hidden/, /text-overflow:\s*ellipsis/, /max-width:\s*min\(9em, /]) assert.match(name, v);
  assert.doesNotMatch(name, /overflow-wrap/);
  // The size is the step (--nm), so the finale can start its shrink from it and hide it.
  assert.match(name, /font-size:\s*var\(--nm, 1em\)/);
  assert.match(rule(".circle .seat .name.long-1"), /--nm:\s*0\.9em/);
  assert.match(rule(".circle .seat .name.long-2"), /--nm:\s*0\.8em/);
  assert.match(rule(".circle .seat .name.long-3"), /--nm:\s*0\.7em/);
  assert.ok(!/A long name wraps/.test(CSS), "the old wrap rule's comment is gone");
  // The finale's top three shrink their plate from the name's own step.
  assert.match(rule(".finale .seat > .name"), /--fs:\s*var\(--nm, 1em\)/);
});

/** The floor rules for long names whose selector starts with `start`: selector and body. */
const floors = (start: string) =>
  [...CSS.matchAll(/\n(main[^{\n]*\.name\.long-[123]) \{([^}]*)\}/g)].map((m) => ({ sel: m[1], body: m[2] })).filter((r) => r.sel.startsWith(start));

test("style.css: on the projector's game and finale a long name keeps 32px up to 16 seats and 20px beyond", () => {
  const game = floors("main:not(.p-lobby) :is(.p-ring, .p-finale) .circle:not(.compact)");
  const upTo16 = game.filter((r) => r.sel.includes(":not(:has(> .seat:nth-child(17)))"));
  const beyond = game.filter((r) => !r.sel.includes("nth-child(17)"));
  assert.ok(upTo16.length > 0 && upTo16.every((r) => /^\s*--nm: max\(0\.[78]em, min\(32px, [\d.]+em\)\); $/.test(r.body)), JSON.stringify(upTo16));
  assert.ok(beyond.length > 0 && beyond.every((r) => /^\s*--nm: max\(0\.[789]em, min\(20px, [\d.]+em\)\); $/.test(r.body)), JSON.stringify(beyond));
});

test("style.css: in the projector's lobby a long name keeps the game's floors, 32px up to 16 seats and 20px beyond", () => {
  const lobby = floors("main.p-lobby ");
  const upTo16 = lobby.filter((r) => r.sel.includes(":not(:has(> .seat:nth-child(17)))"));
  const beyond = lobby.filter((r) => !r.sel.includes("nth-child(17)"));
  assert.ok(upTo16.length > 0 && upTo16.every((r) => /^\s*--nm: max\(0\.[78]em, min\(32px, [\d.]+em\)\); $/.test(r.body)), JSON.stringify(upTo16));
  assert.ok(beyond.length > 0 && beyond.every((r) => /^\s*--nm: max\(0\.[789]em, min\(20px, [\d.]+em\)\); $/.test(r.body)), JSON.stringify(beyond));
});

test("style.css: tiles use the tile colours and Rubik 800; matched tiles are raised and spark", () => {
  const tile = CSS.match(/\n\.tile \{([^}]*)\}/)?.[1] ?? "";
  for (const v of ["var(--tile)", "var(--tile-ink)", "var(--tile-edge)", "var(--font-display)", "font-weight: 800"]) assert.ok(tile.includes(v), v);
  const matched = CSS.match(/\n\.tile\.matched \{([^}]*)\}/)?.[1] ?? "";
  assert.ok(matched.includes("var(--spark)") && /transform: translateY\(-/.test(matched), "spark and raised");
});

test("on an oval (aspect given), the arrow is turned to where the current seat really is", () => {
  const ps = Array.from({ length: 8 }, (_, i) => player(`p${i}`));
  const deg = (v: number) => `${Math.round(v * 10) / 10}deg`;
  const bomb: BombState = { ...BOMB, arrow: { from: 0, to: 45, elapsedMs: 100 } };
  const html = draw(classic(ps, "p1"), { bomb, aspect: 16 / 9 });
  assert.ok(html.includes(`--from:${deg(screenAngle(0, 16 / 9))};--to:${deg(screenAngle(45, 16 / 9))};`), html.match(/--from[^"]*/)?.[0]);
  // Two rings: the current seat's own ring.
  const many = Array.from({ length: 30 }, (_, i) => player(`p${i}`));
  const inner = seatPosition(1, 30);
  const two = draw(classic(many, "p1"), { bomb: { ...BOMB, arrow: { from: inner.angle, to: inner.angle, elapsedMs: 600 } }, aspect: 16 / 9 });
  assert.ok(two.includes(`--to:${deg(screenAngle(inner.angle, 16 / 9, 1))}`) && !two.includes("bomb-arrow swing"));
  // No aspect (not measured yet, or a test): the arrow as the tracker gave it.
  assert.ok(draw(classic(ps, "p1"), { bomb }).includes("--from:0deg;--to:45deg;"));
  for (const bad of [Number.NaN, -1, 0, "2"]) assert.ok(draw(classic(ps, "p1"), { bomb, aspect: bad }).includes("--from:0deg;--to:45deg;"), String(bad));
});

test("style.css: on the projector a last word is one row of tiles, never split", () => {
  const rule = (sel: string) => CSS.match(new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(rule(".p-ring .seat .last-word .tiles"), /flex-wrap:\s*nowrap/);
  assert.match(rule(".p-ring .seat .last-word .tiles"), /max-width:\s*none/);
  assert.match(rule(".p-ring .seat .last-word"), /max-width:\s*none/);
  assert.match(rule(".p-ring .circle .seat"), /max-width:\s*none/);
});

const fifteen = (over: P = {}) => Array.from({ length: 15 }, (_, i) => player(`p${i}`, { lastWord: { word: `word${i}`, prompt: { text: "or", type: "contains" } }, ...over }));
/** The spotlight elements: each one's inner HTML. The spotlight holds no nested <div>. */
const spotlights = (html: string) => [...html.matchAll(/<div class="spotlight">(.*?)<\/div>/gs)].map((m) => m[1]);

test("the spotlight shows the current player's typing with a caret, and the seat shows nothing under the name", () => {
  const view = classic(fifteen(), "p3", { typing: "himse" });
  const html = draw(view);
  const spots = spotlights(html);
  assert.equal(spots.length, 1);
  assert.equal(spots[0], `${tiles("himse")}<span class="caret"></span>`);
  assert.deepEqual([...spots[0].matchAll(/class="tile">([^<]*)</g)].map((m) => m[1]), ["h", "i", "m", "s", "e"]);
  assert.match(html, /<div class="spotlight">.*<\/div><\/div>$/s, "the circle's last child");
  assert.equal(spotlightText(view, 15), "himse");
  const s = seats(html);
  assert.ok(s[3].cls.includes("on"));
  assert.ok(!s[3].inner.includes('class="typing"') && !s[3].inner.includes('class="last-word"'), s[3].inner);
  assert.ok(s[4].inner.includes('class="last-word"'), "the others keep their last words");
});

test("no spotlight when typing is absent or not a string", () => {
  for (const over of [{}, { typing: 42 }]) {
    const view = classic(fifteen(), "p3", over);
    const html = draw(view);
    assert.equal(spotlights(html).length, 0, JSON.stringify(over));
    assert.ok(!html.includes("spotlight"));
    assert.equal(spotlightText(view, 15), null);
    const s = seats(html);
    assert.ok(s[3].inner.includes(`<span class="last-word">${matchedTiles("word3", { text: "or", type: "contains" })}</span>`));
    assert.ok(!s[3].inner.includes("caret"));
  }
});

test("no spotlight in Everyone at once", () => {
  const view = { ...everyone(fifteen()), typing: "abc" };
  const html = draw(view);
  assert.ok(!html.includes("spotlight") && !html.includes("caret"));
  assert.equal(spotlightText(view, 15), null);
});

test("no spotlight with more than 20 seats; the typing stays under the seat", () => {
  const ps = Array.from({ length: 24 }, (_, i) => player(`p${i}`));
  const view = classic(ps, "p3", { typing: "abc" });
  const html = draw(view);
  assert.ok(!html.includes("spotlight"));
  assert.equal(spotlightText(view, 24), null);
  assert.equal(spotlightText(view, 20), "abc", "20 seats is still one ring");
  assert.ok(seats(html)[3].inner.includes(`<span class="typing">${tiles("abc")}<span class="caret"></span></span>`));
  // 20 seats: one ring, so the spotlight.
  assert.equal(spotlights(draw(classic(ps.slice(0, 20), "p3", { typing: "abc" }))).length, 1);
});

test("spotlight text is escaped", () => {
  const html = draw(classic(fifteen(), "p3", { typing: "<b>&" }));
  assert.ok(!html.includes("<b>"));
  assert.equal(spotlights(html)[0], `${tiles("<b>&")}<span class="caret"></span>`);
  assert.ok(spotlights(html)[0].includes("&lt;") && spotlights(html)[0].includes("&amp;"));
  const masked = spotlights(draw(classic(fifteen(), "p3", { typing: "★★★★" })))[0];
  assert.equal((masked.match(/<span class="tile">★<\/span>/g) ?? []).length, 4);
});

test("style.css: the spotlight never animates (but for the refused shake) and never wraps", () => {
  const rules = [...CSS.matchAll(/([^{}]*\.spotlight[^{}]*)\{([^}]*)\}/g)];
  assert.ok(rules.length > 0, "a .spotlight rule");
  for (const m of rules) if (!m[1].includes(".spotlight.refused")) assert.ok(!/animation/.test(m[2]), m[1]);
  assert.ok(rules.some((m) => /white-space:\s*nowrap|flex-wrap:\s*nowrap/.test(m[2])), "nowrap");
  const base = rules.find((m) => /(^|\n|\*\/)\s*\.spotlight\s*$/.test(m[1]))?.[2] ?? "";
  assert.match(base, /position:\s*absolute/);
  assert.match(base, /left:\s*50%/);
  assert.match(base, /top:\s*calc\(50% \+ var\(--bomb-size\) \* 0\.62\)/);
  assert.match(base, /transform:\s*translateX\(-50%\)/);
  // In cqh of the circle, and no wider than a share of it (a long word gets smaller tiles).
  assert.match(base, /font-size:\s*min\([\d.]+cqh,\s*calc\([\d.]+cqw/);
  assert.match(base, /z-index:\s*3/);
});

// ---- the moments (motion.js's word, refused, hearts and examples, passed in by the pages) ----

const ST_PROMPT = { text: "st", type: "contains" };
/** Ann just played "station" and the turn moved to Ben. */
const afterWord = (over: P = {}) =>
  classic([player("a", { lastWord: { word: "station", prompt: ST_PROMPT } }), player("b"), player("c")], "b", over);
const flying = (over: Record<string, unknown> = {}) =>
  ({ pid: "a", word: "station", prompt: ST_PROMPT, fromSpotlight: true, elapsedMs: 120, ...over });

test("a word moment draws one .fly-word with the word's tiles and a negative delay of its elapsed time", () => {
  const html = draw(afterWord(), { word: flying() });
  const fly = [...html.matchAll(/<div class="fly-word" style="([^"]*)" aria-hidden="true">(.*?)<\/div>/gs)];
  assert.equal(fly.length, 1);
  const [, style, inner] = fly[0];
  assert.equal(inner, matchedTiles("station", ST_PROMPT));
  assert.match(style, /^animation-delay:-120ms;/);
  // It flies to Ann's seat, in percentages of the ring box.
  const pos = seatPosition(0, 3);
  assert.ok(style.includes(`--x:${pos.left.toFixed(1)}%`) && style.includes(`--y:${pos.top.toFixed(1)}%`), style);
  // Ann's seat pops when it lands, and her last word appears there; the next turn draws as normal.
  const [a, b] = seats(html);
  assert.ok(a.cls.includes("landing") && a.style.endsWith(";animation-delay:-120ms"));
  assert.ok(a.inner.includes(`<span class="last-word landing" style="animation-delay:-120ms">${matchedTiles("station", ST_PROMPT)}</span>`));
  assert.ok(b.cls.includes("on"));
  // Ben's typing still takes the spotlight while the word flies.
  const typing = draw(afterWord({ typing: "ro" }), { word: flying() });
  assert.ok(typing.includes(`<div class="spotlight">${tiles("ro")}<span class="caret"></span></div>`));
  assert.equal((typing.match(/class="fly-word"/g) ?? []).length, 1);
  // Nothing extra without a moment.
  assert.ok(!draw(afterWord()).includes("fly-word") && !draw(afterWord()).includes("landing"));
});

test("without a spotlight the correct word only pops in at the seat", () => {
  // Live typing off: the word didn't come from the spotlight.
  const off = draw(afterWord(), { word: flying({ fromSpotlight: false, elapsedMs: 50 }) });
  assert.ok(!off.includes("fly-word"));
  const [a] = seats(off);
  assert.ok(!a.cls.includes("landing"));
  assert.ok(a.inner.includes(`<span class="last-word pop-in" style="animation-delay:-50ms">`));
  // More than 20 on the circle: no spotlight, so no flight either.
  const many = [player("a", { lastWord: { word: "station", prompt: ST_PROMPT } }), ...Array.from({ length: 22 }, (_, i) => player(`x${i}`))];
  const two = draw(classic(many, "x0"), { word: flying() });
  assert.ok(!two.includes("fly-word"));
  assert.ok(seats(two)[0].inner.includes(`class="last-word pop-in"`));
});

test("refused shakes the spotlight, else the seat's typing, else the name", () => {
  const refused = { pid: "b", elapsedMs: 200 };
  // A spotlight: it shakes, and no seat does.
  const spot = draw(afterWord({ typing: "xq" }), { refused });
  assert.ok(spot.includes(`<div class="spotlight refused" style="animation-delay:-200ms">${tiles("xq")}<span class="caret"></span></div>`));
  assert.ok(!spot.includes("shake") && seats(spot).every((s) => !s.cls.includes("refused")));
  // Two rings: the typing under Ben's seat shakes.
  const many = [player("a"), player("b"), ...Array.from({ length: 22 }, (_, i) => player(`x${i}`))];
  const two = draw(classic(many, "b", { typing: "xq" }), { refused });
  const b2 = seats(two)[1];
  assert.ok(b2.cls.includes("refused"));
  assert.ok(b2.inner.includes(`<span class="typing shake" style="animation-delay:-200ms">${tiles("xq")}<span class="caret"></span></span>`));
  assert.ok(!two.includes("spotlight"));
  // Live typing off: Ben's name plate shakes.
  const off = draw(afterWord(), { refused });
  const b3 = seats(off)[1];
  assert.ok(b3.cls.includes("refused"));
  assert.ok(b3.inner.includes(`<span class="name shake" style="animation-delay:-200ms">b</span>`));
  // Without a moment, nothing shakes.
  assert.ok(!draw(afterWord({ typing: "xq" })).includes("refused"));
});

test("a lost heart draws one .crack heart after the remaining hearts", () => {
  const view = classic([player("a", { lives: 1 }), player("b", { lives: 0, alive: false }), player("c")], "c");
  const html = draw(view, { hearts: new Map([["a", 300], ["b", 300]]) });
  const [a, b, c] = seats(html);
  const crack = `<span class="crack" style="animation-delay:-300ms" aria-hidden="true"><span class="crack-l">❤</span><span class="crack-r">❤</span></span>`;
  assert.ok(a.inner.includes(`<span class="lives">❤${crack}</span>`), a.inner);
  assert.equal((a.inner.match(/class="crack"/g) ?? []).length, 1);
  // Knocked out by it: "out", then the last heart cracking.
  assert.ok(b.inner.includes(`<span class="lives">out${crack}</span>`));
  assert.ok(c.inner.includes(`<span class="lives">❤❤❤</span>`));
  assert.ok(!draw(view).includes("crack"));
});

test("the examples fade at the end of their 4 s: the time already gone is a negative delay; without it, today's markup", () => {
  const html = draw(afterWord(), { examples: ["stone"], examplesMs: 1200 });
  assert.ok(html.includes('<div class="spot-examples" style="--n:5;animation-delay:-1200ms">'), html);
  assert.ok(draw(afterWord(), { examples: ["stone"] }).includes('<div class="spot-examples" style="--n:5">'));
  for (const junk of [NaN, Infinity, "9", null]) assert.ok(draw(afterWord(), { examples: ["stone"], examplesMs: junk as any }).includes('<div class="spot-examples" style="--n:5">'), String(junk));
  assert.equal(circleMoments({ examples: ["stone"], examplesMs: 300 }).examplesMs, 300);
  // The fade lasts EXAMPLES_MS, in the motion block only.
  assert.match(CSS, new RegExp(`\\.spot-examples \\{ animation: examples-out ${EXAMPLES_MS}ms linear both; \\}`));
  const rule = CSS.indexOf(".spot-examples { animation: examples-out");
  const block = CSS.lastIndexOf("@media (prefers-reduced-motion: no-preference) {", rule);
  assert.ok(block >= 0 && !CSS.slice(block, rule).includes("\n}\n"), "inside a no-preference block");
  assert.match(CSS, /@keyframes examples-out \{ 0%, 95% \{ opacity: 1; animation-timing-function: ease-out; \} 100% \{ opacity: 0; \} \}/);
});

test("examples show under the bomb in place of the spotlight and never cover the prompt", () => {
  const centre = `<div class="p-prompt">${tiles("ST")}</div>`;
  const html = draw(afterWord(), { examples: ["stone", "<b>"], centre });
  assert.ok(html.includes(`<div class="spot-examples" style="--n:10"><span class="spot-examples-label">Could have said</span><div class="spot-examples-row">${tiles("stone")}${tiles("<b>")}</div></div>`), html);
  assert.ok(!html.includes('class="spotlight'));
  // The bomb still holds the prompt, and the examples sit outside the bomb, after it.
  const bomb = html.slice(html.indexOf('<div class="circle-centre">'), html.indexOf('<div class="spot-examples" '));
  assert.ok(bomb.includes(centre));
  // Live typing takes the place back (the page stops passing examples then), and without examples
  // nothing extra is drawn.
  assert.ok(!draw(afterWord({ typing: "s" })).includes("spot-examples"));
  assert.ok(!draw(afterWord(), { examples: null }).includes("spot-examples"));
  assert.ok(!draw(afterWord(), { examples: [] }).includes("spot-examples"));
  // Everyone at once has no spotlight, but the examples still show there.
  assert.ok(draw(everyone([player("a"), player("b")]), { examples: ["stone"] }).includes('<div class="spot-examples" '));
});

test("live typing always wins the spotlight, even when examples are passed", () => {
  const html = draw(afterWord({ typing: "ro" }), { examples: ["stone"] });
  assert.ok(html.includes(`<div class="spotlight">${tiles("ro")}<span class="caret"></span></div>`));
  assert.ok(!html.includes("spot-examples"));
});

test("circleMoments passes the moments on, and examples left out mean none", () => {
  const view = afterWord({ examples: ["stone"] });
  assert.equal(circleMoments({}).examples, null);
  assert.deepEqual(circleMoments({ examples: ["card"] }).examples, ["card"]);
  assert.ok(!draw(view, circleMoments({})).includes("spot-examples"), "the view's own examples are never used");
});

// ---- sparks (batch 6) ----

const sparkOf = (inner: string) => inner.match(/<span class="spark[^"]*"[^>]*>.*?<\/span>(?:<i [^>]*><\/i>)*<\/span>/s)?.[0] ?? null;

test("a spark draws a ring and 6 points with a negative delay", () => {
  const view = classic([player("a"), player("b"), player("c")], "a");
  const [a, b] = seats(draw(view, { sparks: new Map([["b", { elapsedMs: 240.4, ghost: false }]]) }));
  assert.equal(sparkOf(a.inner), null);
  const s = sparkOf(b.inner)!;
  assert.ok(s, b.inner);
  assert.match(s, /^<span class="spark" style="animation-delay:-240ms" aria-hidden="true">/);
  assert.equal((s.match(/<span class="ring"><\/span>/g) ?? []).length, 1);
  const points = [...s.matchAll(/<i style="--a:(\d+)deg"><\/i>/g)].map((m) => Number(m[1]));
  assert.deepEqual(points, [0, 60, 120, 180, 240, 300]);
  assert.ok(b.inner.startsWith(avatarImg(0) + s), "right after the emoji, in its place");
  assert.ok(!draw(view).includes("spark"), "no spark without one");
});

test("ghost spark has the ghost class", () => {
  const view = everyone([player("a", { alive: false }), player("b")]);
  const [a, b] = seats(draw(view, { sparks: new Map([["a", { elapsedMs: 100, ghost: true }], ["b", { elapsedMs: 5, ghost: false }]]) }));
  assert.match(a.inner, /<span class="spark ghost" style="animation-delay:-100ms"/);
  assert.match(b.inner, /<span class="spark" style="animation-delay:-5ms"/);
});

test("spark markup has no player text", () => {
  const evil = "<b>secretword</b>";
  const view = classic([player("a", { nickname: evil }), player("b")], "b");
  const html = draw(view, { sparks: new Map([["a", { elapsedMs: 10, ghost: false, word: evil } as any]]) });
  const s = sparkOf(seats(html)[0].inner)!;
  assert.ok(s);
  assert.ok(!/secretword|&lt;|\bb\b/.test(s), s);
  // Junk times draw nothing.
  for (const junk of [NaN, Infinity, "10", null, { elapsedMs: "x" }]) {
    assert.ok(!draw(view, { sparks: new Map([["a", junk as any]]) }).includes("spark"), String(junk));
  }
  assert.ok(!draw(view, { sparks: "a" as any }).includes("spark"));
});

test("a spark then a word moment on the same seat both draw", () => {
  const view = classic([player("a", { lastWord: { word: "stone", prompt: { text: "st", type: "contains" } } }), player("b")], "b");
  const html = draw(view, {
    sparks: new Map([["a", { elapsedMs: 200, ghost: false }]]),
    word: { pid: "a", word: "stone", prompt: { text: "st", type: "contains" }, fromSpotlight: false, elapsedMs: 50 },
    hearts: new Map([["a", 30]]),
  });
  const a = seats(html)[0];
  assert.ok(sparkOf(a.inner), "spark");
  assert.ok(a.inner.includes(`last-word pop-in" style="animation-delay:-50ms"`), "word");
  assert.ok(a.inner.includes(`class="crack"`), "heart");
});

test("circleMoments passes the sparks on", () => {
  const sparks = new Map([["a", { elapsedMs: 1, ghost: false }]]);
  assert.equal(circleMoments({ sparks }).sparks, sparks);
  assert.equal(circleMoments({}).sparks, undefined);
});

// ---- past words as plain text (the projector) and the labelled examples ----

test("pastWords text: a seat's last word is .last-word .ptext with the prompt letters in b.hit, and no .tile inside it", () => {
  const view = classic([player("a", { lastWord: { word: "station", prompt: ST_PROMPT } }), player("b")], "b");
  const [a] = seats(draw(view, { pastWords: "text" }));
  assert.ok(a.inner.includes(`<span class="last-word" style="--n:7">${matchedText("station", ST_PROMPT)}</span>`), a.inner);
  assert.ok(a.inner.includes(`<b class="hit">st</b>`));
  const word = a.inner.slice(a.inner.indexOf('class="last-word"'));
  assert.ok(!word.includes("tile"), word);
  // --n counts the letters (code points), so a long word gets smaller text; escaped like the rest.
  const long = classic([player("a", { lastWord: { word: "<æøå>stationsxyz", prompt: ST_PROMPT } }), player("b")], "b");
  const html = draw(long, { pastWords: "text" });
  assert.ok(html.includes(`<span class="last-word" style="--n:16">${matchedText("<æøå>stationsxyz", ST_PROMPT)}</span>`));
  assert.ok(!html.includes("<æøå>"));
  // The moments keep their classes: landing from the spotlight, or popping in.
  const landing = seats(draw(afterWord(), { pastWords: "text", word: flying() }))[0];
  assert.ok(landing.inner.includes(`<span class="last-word landing" style="animation-delay:-120ms;--n:7">${matchedText("station", ST_PROMPT)}</span>`), landing.inner);
  const pop = seats(draw(afterWord(), { pastWords: "text", word: flying({ fromSpotlight: false, elapsedMs: 50 }) }))[0];
  assert.ok(pop.inner.includes(`<span class="last-word pop-in" style="animation-delay:-50ms;--n:7">${matchedText("station", ST_PROMPT)}</span>`), pop.inner);
});

test("pastWords tiles: unchanged, and tiles is the default", () => {
  for (const over of [{ pastWords: "tiles" }, {}, { pastWords: "junk" }]) {
    const [a] = seats(draw(afterWord(), over));
    assert.ok(a.inner.includes(`<span class="last-word">${matchedTiles("station", ST_PROMPT)}</span>`), JSON.stringify(over));
    assert.ok(!a.inner.includes("ptext"));
  }
});

test("the flying word stays tiles with pastWords text", () => {
  const html = draw(afterWord(), { pastWords: "text", word: flying() });
  const fly = html.match(/<div class="fly-word" style="[^"]*" aria-hidden="true">(.*?)<\/div>/s);
  assert.ok(fly);
  assert.equal(fly[1], matchedTiles("station", ST_PROMPT));
  // Typing is live, so it stays tiles too.
  const typing = draw(classic(fifteen(), "p3", { typing: "ro" }), { pastWords: "text" });
  assert.ok(typing.includes(`<div class="spotlight">${tiles("ro")}<span class="caret"></span></div>`));
  const many = Array.from({ length: 24 }, (_, i) => player(`x${i}`));
  const under = seats(draw(classic(many, "x0", { typing: "ro" }), { pastWords: "text" }))[0];
  assert.ok(under.inner.includes(`<span class="typing">${tiles("ro")}<span class="caret"></span></span>`));
});

test('examples under the bomb: the label is FOR "APP" · COULD HAVE SAID, the words are shortest first, and the matched tiles are raised', () => {
  const prompt = { text: "app", type: "contains" };
  const words = ["happiness", "apple", "<app>", "happy"];
  const html = draw(afterWord(), { examples: words, examplesPrompt: prompt });
  const sorted = ["apple", "<app>", "happy", "happiness"];
  const row = sorted.map((w) => matchedTiles(w, prompt)).join("");
  assert.ok(html.includes(`<span class="spot-examples-label">FOR "APP" · COULD HAVE SAID</span><div class="spot-examples-row">${row}</div>`), html);
  // Each word has its three prompt letters raised.
  const r = html.slice(html.indexOf('class="spot-examples-row"'));
  assert.equal((r.match(/tile matched/g) ?? []).length, 12);
  // The other prompt types name theirs.
  assert.ok(draw(afterWord(), { examples: ["stone"], examplesPrompt: { text: "st", type: "starts" } }).includes(`STARTS WITH "ST" · COULD HAVE SAID`));
  assert.ok(draw(afterWord(), { examples: ["best"], examplesPrompt: { text: "st", type: "ends" } }).includes(`ENDS WITH "ST" · COULD HAVE SAID`));
  // circleMoments passes the prompt on with the examples.
  assert.deepEqual(circleMoments({ examples: ["apple"], examplesPrompt: prompt }).examplesPrompt, prompt);
  assert.equal(circleMoments({}).examplesPrompt, null);
});

test("no examplesPrompt (an older server): the old label 'Could have said', unsorted words still shown", () => {
  for (const examplesPrompt of [undefined, null, { text: "", type: "contains" }, { text: "st", type: "junk" }]) {
    const html = draw(afterWord(), { examples: ["happiness", "apple"], examplesPrompt });
    assert.ok(html.includes(`<span class="spot-examples-label">Could have said</span><div class="spot-examples-row">${tiles("happiness")}${tiles("apple")}</div>`), JSON.stringify(examplesPrompt));
  }
});

test("with more than 20 seats the examples are not drawn under the bomb", () => {
  const many = Array.from({ length: 24 }, (_, i) => player(`x${i}`));
  assert.ok(!draw(classic(many, "x0"), { examples: ["stone"] }).includes("spot-examples"));
});

test("all moment text is escaped", () => {
  const evil = "<b>x</b>";
  const view = classic([player("a", { nickname: evil, lastWord: { word: evil, prompt: { text: "<b>", type: "contains" } } }), player("b")], "a");
  const html = draw(view, {
    word: { pid: "a", word: evil, prompt: { text: "<b>", type: "contains" }, fromSpotlight: true, elapsedMs: 10 },
    refused: { pid: "a", elapsedMs: 10 },
    hearts: new Map([["a", 10]]),
    examples: [evil],
  });
  assert.ok(html.includes("&lt;b&gt;"));
  assert.ok(!html.includes("<b>"));
});

test("every moment's keyframes and animations are inside the no-preference media query", () => {
  const start = CSS.indexOf("/* ---- The moments");
  assert.ok(start >= 0, "a moments section");
  const section = CSS.slice(start).replace(/\/\*[^]*?\*\//g, "");
  // Walk the braces: note which blocks are "@media (prefers-reduced-motion: no-preference)".
  const stack: boolean[] = [];
  let found = 0;
  // The one exception: the reduced-motion spark ring's opacity-only "spark-hold" (no movement), which
  // ends it invisible without a redraw. Tested below in the spark test.
  const hold = (i: number) => /^(@keyframes spark-hold(-faint)?\b|animation\s*:\s*spark-hold\b)/.test(section.slice(i));
  const re = /@keyframes [\w-]+|animation\s*:|\{|\}/g;
  let lastHead = 0;
  for (let m; (m = re.exec(section)); ) {
    if (m[0] === "{") {
      stack.push(section.slice(lastHead, m.index).includes("@media (prefers-reduced-motion: no-preference)"));
      lastHead = m.index + 1;
    } else if (m[0] === "}") {
      stack.pop();
      lastHead = m.index + 1;
    } else {
      if (hold(m.index)) continue;
      found++;
      assert.ok(stack.some(Boolean), `${m[0]} at ${m.index} is outside the no-preference media query`);
    }
  }
  assert.ok(found >= 20, "the moments' keyframes and animations were found");
  // Without it, the end states: no flying word, no cracking heart, no burst.
  assert.match(section, /\.fly-word \{[^}]*display: none/);
  assert.match(section, /\.crack \{[^}]*display: none/);
  assert.match(section, /\.win-burst \{[^}]*display: none/);
});

test("reduced-motion CSS: spark keyframes only under no-preference", () => {
  const start = CSS.indexOf("/* ---- The moments");
  const section = CSS.slice(start).replace(/\/\*[^]*?\*\//g, "");
  const open = section.indexOf("@media (prefers-reduced-motion: no-preference)");
  assert.ok(open >= 0);
  const before = section.slice(0, open);
  const inside = section.slice(open);
  for (const k of ["spark-ring", "spark-fly", "spark-ring-faint", "spark-fly-faint"]) {
    assert.ok(new RegExp(`@keyframes ${k} `).test(inside), `${k} under no-preference`);
    assert.ok(!before.includes(`@keyframes ${k}`), `${k} not outside`);
  }
  // Without motion: a still ring for the spark's time, and no star points. Only its opacity animates,
  // ending invisible by itself (no redraw is needed after SPARK_MS).
  assert.match(before, /\.spark \.ring \{[^}]*opacity: 0\.\d/);
  assert.match(before, /\.spark \.ring \{[^}]*animation: spark-hold 700ms[^;]*forwards/);
  assert.match(before, /@keyframes spark-hold \{[^}]*(?:\{[^}]*\}[^}]*)*\}/);
  assert.ok(!/@keyframes spark-hold[^]*?(transform|translate|scale|rotate)/.test(before.slice(before.indexOf("@keyframes spark-hold"), before.indexOf("@keyframes spark-hold") + 200)), "motionless");
  assert.match(before, /\.spark i \{[^}]*display: none/);
  // The colours come from the theme: the spark colour, and muted for a ghost.
  assert.match(CSS, /\.spark \.ring \{[^}]*var\(--spark\)/);
  assert.match(CSS, /\.spark\.ghost \.ring \{[^}]*var\(--muted\)/);
});

test("start renders the centre as a button and escapes nothing new", () => {
  const centre = `<div class="p-ask">CLICK TO</div>`;
  const view = classic([player("a"), player("b")], null);
  const ready = draw(view, { centre, start: { ready: true } });
  assert.ok(ready.includes(`<button type="button" class="circle-centre bomb-start" data-start aria-label="Start game">${renderBomb(BOMB, centre)}</button>`), "the caller's centre as it is");
  assert.ok(!ready.includes('<div class="circle-centre">'));
  const waiting = draw(view, { centre, start: { ready: false } });
  assert.ok(waiting.includes(`<button type="button" class="circle-centre bomb-start" data-start aria-label="Start game" disabled>${renderBomb(BOMB, centre)}</button>`));
  // Without start: the plain div, as before.
  const plain = draw(view, { centre });
  assert.ok(plain.includes(`<div class="circle-centre">${renderBomb(BOMB, centre)}</div>`));
  assert.ok(!plain.includes("data-start"));
});

test("a hovered ready Start bomb is hot: it grows from the time already gone, which survives a redraw", () => {
  const centre = `<div class="p-ask">CLICK TO</div>`;
  const view = classic([player("a"), player("b")], null);
  const hot = draw(view, { centre, start: { ready: true, hotMs: 40 } });
  assert.ok(hot.includes(`<button type="button" class="circle-centre bomb-start hot" style="animation-delay:-40ms" data-start aria-label="Start game">`), hot);
  // Junk times are clamped to the grow's 0 to 180 ms.
  assert.ok(draw(view, { centre, start: { ready: true, hotMs: 5000 } }).includes('class="circle-centre bomb-start hot" style="animation-delay:-180ms"'));
  assert.ok(draw(view, { centre, start: { ready: true, hotMs: -3 } }).includes('class="circle-centre bomb-start hot" style="animation-delay:-0ms"'));
  for (const junk of [NaN, Infinity, "40", null, undefined]) {
    assert.ok(!draw(view, { centre, start: { ready: true, hotMs: junk as any } }).includes(" hot"), String(junk));
  }
  // A disabled bomb (too few players) is never hot.
  const waiting = draw(view, { centre, start: { ready: false, hotMs: 40 } });
  assert.ok(waiting.includes(`<button type="button" class="circle-centre bomb-start" data-start aria-label="Start game" disabled>`) && !waiting.includes("hot"));
  // The grow and the ring are on .hot in the motion block, and the end state outside it; no :hover rule.
  assert.match(CSS, /\.bomb-start\.hot:not\(:disabled\)::after \{ opacity: 0\.75; \}/);
  assert.match(CSS, /\.bomb-start\.hot:not\(:disabled\) \{ transform: translate\(-50%, -50%\) scale\(1\.05\); \}/);
  assert.match(CSS, /\.bomb-start\.hot:not\(:disabled\) \{ animation: start-grow 180ms ease-out both; \}/);
  assert.ok(!/\.bomb-start[^{]*:hover/.test(CSS), "no :hover rule left");
});

test("style.css: a plain-text past word is the names' colour with no box, its hit bold in the spark colour, 0.8 x the name at most", () => {
  const rule = (sel: string) => CSS.match(new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(rule(".ptext"), /color:\s*var\(--names\)/);
  assert.match(rule(".ptext"), /background:\s*none/);
  assert.match(rule(".ptext .hit"), /color:\s*var\(--spark\)/);
  assert.match(rule(".ptext .hit"), /font-weight:\s*800/);
  assert.match(rule(".circle .seat .last-word:has(> .ptext)"), /font-size:\s*min\(0\.8em, calc\(var\(--text-cap\) \/ \(0\.6 \* var\(--n\)\)\)\)/);
  // The landing fades the text in over the last 150 ms of the 650 ms moment, only with motion allowed.
  assert.match(CSS, /@media \(prefers-reduced-motion: no-preference\) \{[^]*\.last-word\.landing:has\(> \.ptext\) \{ animation-name: word-land-text; \}[^]*@keyframes word-land-text \{ 0%, 77% \{ opacity: 0; \} 100% \{ opacity: 1; \} \}/);
});

test("seatRooms: a long name beside another long name at a similar height gets the room between them; other seats get none", () => {
  const names = ["Aleksandra Berg", "Kristian Johnsen", "Ingrid", "Ola", "Jonas", "Emil", "Aisha", "Christoffersenno", "Maximilian Olsen", "Filip", "Ella", "Oskar", "Maja", "Henrik", "Leah"];
  const rooms = seatRooms(names);
  const n = names.length;
  const gap = (i: number, j: number) => Math.abs(seatPosition(i, n).left - seatPosition(j, n).left);
  // Seats 0 and 1 at the top, 7 and 8 at the bottom: the horizontal distance between them, less a small gap.
  for (const [i, j] of [[0, 1], [1, 0], [7, 8], [8, 7]]) assert.ok(rooms[i]!.includes(`calc(${(gap(i, j) - 0.5).toFixed(2)}cqw + var(--seat-gaps) * var(--seat-em))`), `seat ${i}: ${rooms[i]}`);
  // A short name is never limited; nor is a long name with nobody near its height beside it.
  for (const i of [2, 3, 4, 5, 6, 9, 14]) assert.equal(rooms[i], null, `seat ${i}`);
  // Long names far apart in height (one at the top, one down the side): no limit.
  assert.deepEqual(seatRooms(["Aleksandra Berg", "Ola", "Kristian Johnsen", "Ingrid", "Jonas", "Emil"]), [null, null, null, null, null, null]);
  // Non-strings count as short.
  assert.deepEqual(seatRooms([null, 5, "Kristian Johnsen"] as any)[0], null);
});

test("seatRooms: a long name beside a short one gets what the short one leaves; the short one is never limited", () => {
  const names = Array.from({ length: 20 }, () => "Ola");
  names[0] = "Mohammed Mahmoud";
  const rooms = seatRooms(names);
  const dist = Math.abs(seatPosition(0, 20).left - seatPosition(1, 20).left);
  // Twice the distance (both seats are centred) less the short seat: its emoji and gaps, its padding, its letters
  // ("O" a capital, "l" a narrow letter, "a" an ordinary one). The empty gaps at both seats' ends don't count.
  assert.ok(rooms[0]!.includes(`calc(${(2 * dist - 1).toFixed(2)}cqw - (var(--seat-rest) - 2 * var(--seat-gaps) + ${(0.9 + 0.76 + 0.35 + 0.67).toFixed(2)}) * var(--seat-em))`), String(rooms[0]));
  assert.deepEqual(rooms.slice(1), Array(19).fill(null));
  // Beside a long name and a short one: the tighter of the two.
  names[1] = "Kristian Johnsen";
  assert.match(seatRooms(names)[0]!, /^min\(calc\(.*\), calc\(.*\)\)$/);
});

test("seatRooms: a short name that stands clear above or below is no limit (15 seats)", () => {
  const names = ["Eva", "Ali", "Ingrid", "Ola", "Jonas", "Emil", "Aisha", "Christoffersenno", "Nora", "Filip", "Ella", "Oskar", "Maja", "Henrik", "Leah"];
  // Seat 8 (Nora) is level with it; seat 6 (Aisha) is about 7% of the circle higher.
  assert.doesNotMatch(seatRooms(names)[7]!, /^min\(/);
});

test("a seat with a tight long name carries its room as --room in % of the circle's width", () => {
  const ps = ["Aleksandra Berg", "Kristian Johnsen", "Ingrid", "Ola", "Jonas", "Emil", "Aisha", "Mats", "Nora", "Filip", "Ella", "Oskar", "Maja", "Henrik", "Leah"]
    .map((nick, i) => player(`p${i}`, { nickname: nick }));
  const s = seats(draw(classic(ps, "p3")));
  const room = seatRooms(ps.map((p) => p.nickname as string))[0]!;
  assert.ok(s[0].style.includes(`--room:${room}`), s[0].style);
  assert.match(s[1].style, /--room:/);
  assert.doesNotMatch(s[2].style, /--room/);
  // The name's width follows it: the room less the emoji and gaps beside the name, and its padding.
  assert.match(CSS, /\.circle \.seat \.name \{[^}]*max-width: min\(9em, calc\(var\(--room, 100cqw\) - var\(--seat-rest\) \* var\(--seat-em\) - 0\.9em\)\)/);
  assert.match(CSS, /@property --seat-em \{ syntax: "<length>"; inherits: true; initial-value: 0px; \}/);
});

test("part B: a bonus heart pops in with +1 after the hearts", () => {
  const view = classic([player("a", { lives: 3 }), player("b")], "b");
  const [a, b] = seats(draw(view, { heartUps: new Map([["a", 100]]) }));
  const gain = `<span class="gain" style="animation-delay:-100ms" aria-hidden="true">+1</span>`;
  assert.ok(a.inner.includes(`<span class="lives">❤❤❤${gain}</span>`), a.inner);
  assert.ok(!b.inner.includes("gain"));
  assert.ok(!draw(view).includes('class="gain"'));
});

// ---- sudden death ----

test("the sudden-death announcement takes the spotlight's place under the bomb", () => {
  const v = classic([player("a"), player("b")], "a", { typing: "sta" });
  const html = draw(v, { suddenAnnounce: 500 });
  assert.ok(html.includes(`<div class="sd-announce" style="animation-delay:-500ms" role="status">${tiles("SUDDEN DEATH")}<p>One heart each. Short fuses.</p></div>`));
  assert.ok(!html.includes('class="spotlight'), "the spotlight gives way");
  // Examples give way too.
  assert.ok(!draw(v, { suddenAnnounce: 0, examples: ["stone"] }).includes("could have said"));
  for (const none of [null, undefined]) assert.ok(!draw(v, { suddenAnnounce: none }).includes("sd-announce"));
});

test("with two rings the circle draws no announcement (the inner ring sits there)", () => {
  const many = Array.from({ length: 22 }, (_, i) => player("p" + i));
  assert.ok(!draw(classic(many, "p0"), { suddenAnnounce: 100 }).includes("sd-announce"));
});

test("the announcement's fade lasts SUDDEN_ANNOUNCE_MS, only with motion allowed", () => {
  const at = CSS.indexOf("animation: sd-announce 3000ms");
  assert.ok(at > 0, "the fade");
  assert.equal(CSS.indexOf("animation: sd-announce", at + 1), -1, "only once");
  assert.ok(CSS.slice(CSS.lastIndexOf("@media", at), at).startsWith("@media (prefers-reduced-motion: no-preference)"));
});

// ---- seat buttons (the host's waiting screen) ----

test("seatButtons: each seat is a button carrying its player id and an escaped label; without it, none", () => {
  const nasty = `A"<b>`;
  const view = { phase: "lobby", players: [player("p1", { nickname: "Mia" }), player("p2", { nickname: nasty })], mode: null };
  const on = draw(view, { seatButtons: true });
  const tags = [...on.matchAll(/<div class="seat[^"]*"[^>]*>/g)].map((m) => m[0]);
  assert.equal(tags.length, 2);
  assert.ok(tags.every((t) => t.includes('role="button"') && t.includes('tabindex="0"')));
  assert.ok(tags[0].includes('data-seat="p1"') && tags[0].includes('aria-label="Change Mia"'));
  assert.ok(tags[1].includes(`data-seat="p2"`) && tags[1].includes(`aria-label="Change ${esc(nasty)}"`));
  assert.ok(!on.includes(nasty), "the raw name never appears");
  const off = draw(view);
  assert.ok(!off.includes("data-seat") && !off.includes('role="button"'));
});

test("seatButtons: a player id with a quote is escaped", () => {
  const view = { phase: "lobby", players: [player(`x"y`)], mode: null };
  const html = draw(view, { seatButtons: true });
  assert.ok(html.includes(`data-seat="${esc(`x"y`)}"`) && !html.includes(`data-seat="x"y"`));
});

test("a swing that interrupts one to the inner ring starts where that one was drawn (two rings, an oval)", () => {
  // 24 seats: seat 1 is on the inner ring. The first swing went there from the seat straight across.
  const ps = Array.from({ length: 24 }, (_, i) => player(`p${i}`));
  const angle = (i: number) => seatPosition(i, 24).angle;
  const html = (arrow: any, on: string) => draw(classic(ps, on), { aspect: 16 / 9, bomb: { ...BOMB, arrow } });
  const num = (s: string, name: string) => Number(new RegExp(`--${name}:(-?[\\d.]+)deg`).exec(s)![1]);
  for (let to = 1; to < 24; to += 2) {
    const first = { from: angle((to + 12) % 24), to: angle(to), elapsedMs: 200 };
    const drawn = html(first, `p${to}`);
    const at = arrowAt({ from: num(drawn, "from"), to: num(drawn, "to"), elapsedMs: 200 });
    const next = html({ from: arrowAt(first), to: angle((to + 4) % 24), elapsedMs: 0, was: first }, `p${(to + 4) % 24}`);
    const jump = Math.abs((((num(next, "from") - at) % 360) + 540) % 360 - 180);
    assert.ok(jump < 1, `seat ${to}: the arrow jumps ${jump.toFixed(1)} degrees`);
  }
});
