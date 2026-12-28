import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stillArmed, suddenDeathButton, suddenHint, stillIn, barFocusAfter, barShown, setupLine, renderHostBar, hintStarts, hintVisible, HIDE_MS, END_CONFIRM_MS, HINT_MS } from "../../public/app/host-bar.js";

const CSS = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");
const setup = (over: Record<string, unknown> = {}): any => ({ mode: "classic", preset: "gentle", band: "easy", startLives: 3, timerStyle: "hidden", fuseMin: 15, fuseMax: 40, turnTime: 0, roundTime: 0, ...over });
const base = { now: 10000, movedAt: 10000, hovered: false, focused: false, paused: false };

test("constants", () => {
  assert.equal(HIDE_MS, 2000);
  assert.equal(END_CONFIRM_MS, 3000);
});

test("barShown: shown for 1999 ms after a move, hidden at 2000 ms, always while hovered, focused or paused", () => {
  assert.equal(barShown({ ...base, now: 11999 }), true);
  assert.equal(barShown({ ...base, now: 12000 }), false);
  assert.equal(barShown({ ...base, now: 99999, hovered: true }), true);
  assert.equal(barShown({ ...base, now: 99999, focused: true }), true);
  assert.equal(barShown({ ...base, now: 99999, paused: true }), true);
});

test("barShown: the bar steps aside while sudden death's announcement shows, even hovered or paused", () => {
  assert.equal(barShown({ ...base, announcing: true }), false);
  assert.equal(barShown({ ...base, hovered: true, focused: true, paused: true, announcing: true }), false);
  assert.equal(barShown({ ...base, announcing: false }), true);
});

test("setupLine", () => {
  assert.equal(setupLine(setup()), "Mostly easy letters · 3 lives · 15–40 s");
  assert.equal(setupLine(setup({ preset: "normal", band: "normal", startLives: 2, timerStyle: "visible", turnTime: 12 })), "Mixed letters · 2 lives · 12 s turns");
  assert.equal(setupLine(setup({ mode: "everyone", preset: "fast", band: "normal", startLives: 2, timerStyle: "visible", roundTime: 10 })), "Mixed letters · 2 lives · 10 s rounds");
  assert.equal(setupLine(setup({ mode: "random" })), setupLine(setup()));
  assert.equal(setupLine(setup({ mode: "random", preset: "normal", band: "normal", startLives: 2, timerStyle: "visible", turnTime: 12 })), "Mixed letters · 2 lives · 12 s turns");
  assert.equal(setupLine(setup({ preset: "custom" })), "Custom settings");
  assert.equal(setupLine(setup({ startLives: 1 })), "Mostly easy letters · 1 life · 15–40 s");
  assert.equal(setupLine(setup({ band: "hard" })).startsWith("Hard letters"), true);
  assert.equal(setupLine(setup({ band: "rising" })).startsWith("Letters that get harder"), true);
  assert.equal(setupLine(undefined), "");
});

const view = (phase: string, extra: Record<string, unknown> = {}): any => ({
  phase, paused: phase === "paused", players: [{ id: "a", nickname: "Mia", score: 987, ghostPoints: 987 }], ...extra,
});
const ui = { endArmed: false, soundText: "Sound: on" };
const order = (html: string, labels: string[]) => labels.map((l) => html.indexOf(l));

test("renderHostBar while playing", () => {
  const html = renderHostBar(view("playing"), ui);
  assert.match(html, /<div class="host-bar" role="toolbar" aria-label="Game controls">/);
  const at = order(html, ["Pause", "Skip letters", "End game", "More settings", "Sound: on"]);
  assert.ok(at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1])), String(at));
  assert.match(html, /data-cmd="pause"/);
  assert.match(html, /data-cmd="skip"/);
  assert.match(html, /data-cmd="end"/);
  assert.match(html, /data-more/);
  assert.match(html, /data-sound/);
  assert.doesNotMatch(html, /987/);
});

test("renderHostBar while paused shows Resume in Pause's place", () => {
  const html = renderHostBar(view("paused"), ui);
  assert.match(html, /data-cmd="resume"/);
  assert.doesNotMatch(html, /data-cmd="pause"/);
  assert.ok(html.indexOf("Resume") < html.indexOf("Skip letters"));
});

test("an armed End button reads Really end? and has class armed", () => {
  const html = renderHostBar(view("playing"), { ...ui, endArmed: true });
  assert.match(html, /class="[^"]*armed[^"]*"[^>]*data-cmd="end"|data-cmd="end"[^>]*class="[^"]*armed/);
  assert.match(html, /Really end\?/);
  assert.doesNotMatch(renderHostBar(view("playing"), ui), /armed/);
});

test("renderHostBar on the results", () => {
  const html = renderHostBar(view("results", { results: { step: "awards" } }), ui);
  assert.match(html, /class="host-bar top"/);
  const at = order(html, ["Play again", "Show words", "More settings", "Sound: on"]);
  assert.ok(at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1])), String(at));
  assert.match(html, /data-cmd="playAgain"/);
  assert.match(html, /data-cmd="showWords"/);
  assert.doesNotMatch(html, /987/);
  const words = renderHostBar(view("results", { results: { step: "words" } }), ui);
  assert.doesNotMatch(words, /Show words/);
  assert.match(words, /Play again/);
});

test("renderHostBar on the results: Copy words after Show words, whenever there are words", () => {
  const words = { winners: [], words: ["apple", "milk"] };
  for (const step of ["finale", "awards", "words"]) {
    const html = renderHostBar(view("results", { results: { ...words, step } }), ui);
    const copy = html.match(/<button type="button" class="copy-words" data-copy-words>([^<]*)<\/button>/);
    assert.ok(copy, step);
    assert.equal(copy![1], "Copy words");
    const at = order(html, ["Play again", step === "words" ? "Play again" : "Show words", "Copy words", "More settings"]);
    assert.ok(at.every((n, i) => n >= 0 && (i === 0 || n >= at[i - 1])), `${step}: ${at}`);
  }
  const copied = renderHostBar(view("results", { results: { ...words, step: "words" } }), { ...ui, copied: true });
  assert.match(copied, /data-copy-words>Copied</);
  for (const v of [view("results", { results: { step: "words", words: [] } }), view("results", { results: { step: "words" } }), view("playing", { results: words })]) {
    assert.doesNotMatch(renderHostBar(v, ui), /data-copy-words/, "no words, or not the results: no Copy words");
  }
});

test("the bar's copy box: hidden until the clipboard refuses, then the words one per line, escaped, outside the toolbar", () => {
  const v = view("results", { results: { step: "words", words: ["apple", "<b>x</b>"] } });
  assert.doesNotMatch(renderHostBar(v, ui), /bar-copybox/);
  const html = renderHostBar(v, { ...ui, copyFallback: true });
  const box = html.match(/<\/div><textarea class="bar-copybox" data-bar-copy-fallback readonly rows="6" aria-label="The words, to copy by hand">([^<]*)<\/textarea>$/);
  assert.ok(box, html);
  assert.equal(box![1], "apple\n&lt;b&gt;x&lt;/b&gt;");
  assert.doesNotMatch(renderHostBar(view("playing"), { ...ui, copyFallback: true }), /bar-copybox/);
});

test("renderHostBar is empty in the lobby and escapes the sound text", () => {
  assert.equal(renderHostBar(view("lobby"), ui), "");
  assert.doesNotMatch(renderHostBar(view("playing"), { ...ui, soundText: "<b>x</b>" }), /<b>/);
});

// ---- sudden death ----

test("the Sudden death button sits between Skip letters and End game when ready", () => {
  const html = renderHostBar(view("playing", { suddenDeathButton: "ready" }), ui);
  assert.match(html, /<button type="button" data-hold="Sudden death now\?" class="sudden" data-cmd="suddenDeath">Sudden death<\/button>/);
  const [skip, sd, end] = order(html, ["Skip letters", "Sudden death", "End game"]);
  assert.ok(skip < sd && sd < end);
});

test("the armed Sudden death button asks Sudden death now? with class armed", () => {
  const html = renderHostBar(view("playing", { suddenDeathButton: "ready" }), { ...ui, sdArmed: true });
  assert.match(html, /<button type="button" data-hold="Sudden death now\?" class="armed" data-cmd="suddenDeath">Sudden death now\?<\/button>/);
});

test("pressed while paused: a disabled Sudden death on Resume that sends nothing", () => {
  const html = renderHostBar(view("paused", { suddenDeathButton: "waiting" }), ui);
  assert.match(html, /<button type="button" class="sudden waiting" disabled>Sudden death on Resume<\/button>/);
  assert.ok(!html.includes('data-cmd="suddenDeath"'));
});

test("no Sudden death button when it isn't offered", () => {
  for (const v of [view("playing", { suddenDeathButton: null }), view("playing"), view("results", { suddenDeathButton: "ready" })]) {
    assert.ok(!renderHostBar(v, ui).includes("Sudden death"));
  }
});

test("the bar keeps the focus in its place when a button changes its label (Pause to Resume, End game to Really end?)", () => {
  assert.equal(barFocusAfter(["pause", "skip", "end", "more", "sound"], 0, ["resume", "skip", "end", "more", "sound"]), 0);
  assert.equal(barFocusAfter(["pause", "skip", "suddenDeath", "end", "more", "sound"], 2, ["pause", "skip", "suddenDeath", "end", "more", "sound"]), 2);
});

test("when Sudden death leaves the bar, the focus doesn't land on End game (two presses would end the game)", () => {
  assert.equal(barFocusAfter(["pause", "skip", "suddenDeath", "end", "more", "sound"], 2, ["pause", "skip", "end", "more", "sound"]), -1);
});

test("a button that asks holds the room of its longest text from the start, armed or not", () => {
  const v = view("playing", { suddenDeathButton: "ready", players: crowd(15) });
  for (const over of [{}, { endArmed: true, sdArmed: true }]) {
    const html = renderHostBar(v, { ...ui, ...over });
    assert.match(html, /data-hold="Sudden death now\?"[^>]*data-cmd="suddenDeath"/);
    assert.match(html, /data-hold="Really end\?"[^>]*data-cmd="end"/);
    assert.match(html, /data-hold="❚❚ Pause"[^>]*data-cmd="pause"/);
  }
  for (const armed of [false, true]) assert.match(suddenDeathButton({ suddenDeathButton: "final" }, armed), /data-hold="Start the final now\?"/);
  assert.match(CSS, /button\[data-hold\]::after \{[^}]*content: attr\(data-hold\);[^}]*height: 0;[^}]*visibility: hidden;/);
});

test("after the host ends the game on this bar, the focus goes from End game to Play again", () => {
  const playing = ["pause", "skip", "end", "more", "sound"], results = ["playAgain", "showWords", "copy", "more", "sound"];
  assert.equal(barFocusAfter(playing, 2, results, true), 0);
  assert.equal(barFocusAfter(playing, 2, results), -1, "a game that ends by itself never puts Play again under the finger");
  assert.equal(barFocusAfter(playing, 1, results, true), -1);
});

test("when the bar's buttons change, the focus follows the same button or goes", () => {
  assert.equal(barFocusAfter(["pause", "skip", "suddenDeath", "end", "more", "sound"], 4, ["pause", "skip", "end", "more", "sound"]), 3);
  assert.equal(barFocusAfter(["pause", "skip", "end", "more", "sound"], 2, ["playAgain", "showWords", "more", "sound"]), -1);
  assert.equal(barFocusAfter(["pause", "skip", "end"], -1, ["pause", "skip"]), -1);
});

// ---- sudden death time hint ----

const crowd = (n: number, extra: Record<string, unknown>[] = []): any[] =>
  [...Array.from({ length: n }, (_, i) => ({ id: `p${i}`, alive: true, spectator: false })), ...extra];

test("suddenHint: each edge of the table", () => {
  const rows: [number, string][] = [[1, ""], [2, "About 1 min"], [6, "About 1 min"], [7, "About 2 min"], [12, "About 2 min"], [13, "About 3 min"], [16, "About 3 min"], [17, "4–6 min"], [21, "4–6 min"], [22, "6–8 min"], [27, "6–8 min"], [28, "8–10 min"], [32, "8–10 min"], [33, ""], [0, ""]];
  for (const [n, hint] of rows) assert.equal(suddenHint(n), hint, `${n} still in`);
});

test("stillIn counts alive players who are not spectators", () => {
  const players = crowd(3, [{ id: "g", alive: false, spectator: false }, { id: "s", alive: true, spectator: true }]);
  assert.equal(stillIn({ players }), 3);
  assert.equal(stillIn({}), 0);
});

test("the armed Sudden death button in the bar carries the time hint", () => {
  const html = renderHostBar(view("playing", { suddenDeathButton: "ready", players: crowd(15) }), { ...ui, sdArmed: true });
  assert.match(html, /data-cmd="suddenDeath"><span>Sudden death now\?<\/span> <small>About 3 min<\/small><\/button>/);
  const unarmed = renderHostBar(view("playing", { suddenDeathButton: "ready", players: crowd(15) }), ui);
  assert.match(unarmed, /class="sudden" data-cmd="suddenDeath">Sudden death<\/button>/);
});

// ---- the one-time hint, "Move the mouse for controls" ----

const hint = { seen: false, phase: "playing", paused: false, announcing: false, barShown: false, overlayOpen: false };

test("the hint starts once the bar is hidden in a running game, on a computer that hasn't seen it", () => {
  assert.equal(HINT_MS, 6000);
  assert.equal(hintStarts(hint), true);
  assert.equal(hintStarts({ ...hint, seen: true }), false, "seen before");
  assert.equal(hintStarts({ ...hint, barShown: true }), false, "the bar is still up");
  assert.equal(hintStarts({ ...hint, paused: true }), false, "paused: the bar stays");
  assert.equal(hintStarts({ ...hint, announcing: true }), false, "Sudden death's announcement");
  assert.equal(hintStarts({ ...hint, overlayOpen: true }), false, "the ⚙ overlay is open");
  for (const phase of ["lobby", "results", "paused"]) assert.equal(hintStarts({ ...hint, phase }), false, phase);
});

test("the hint shows for 6 s, and goes at the first mouse move after it began", () => {
  assert.equal(hintVisible({ at: null, now: 5000, movedAt: 0 }), false);
  assert.equal(hintVisible({ at: 1000, now: 1000, movedAt: 900 }), true);
  assert.equal(hintVisible({ at: 1000, now: 6999, movedAt: 900 }), true);
  assert.equal(hintVisible({ at: 1000, now: 7000, movedAt: 900 }), false, "6 s");
  assert.equal(hintVisible({ at: 1000, now: 2000, movedAt: 1500 }), false, "the mouse moved");
});

test("setupLine for Groups: the circles and the final, lowered, or too few players", () => {
  const g = (groups: unknown) => setup({ mode: "groups", preset: "normal", band: "normal", startLives: 2, timerStyle: "visible", turnTime: 12, minPlayers: 12, groups });
  assert.equal(setupLine(g({ circles: 3, finalAt: 8, lowered: false, wanted: 3 })), "3 groups · final at 8");
  assert.equal(setupLine(g({ circles: 3, finalAt: 5, lowered: true, wanted: 4 })), "3 groups (too few for 4) · final at 5");
  assert.equal(setupLine(g({ circles: 2, finalAt: 4, lowered: false, wanted: 2 })), "2 groups · final at 4");
  assert.equal(setupLine(g(null)), "Needs 12 players · try Classic");
  // The Create card has no players yet: it keeps the plain setup line.
  assert.equal(setupLine(setup({ mode: "groups", preset: "normal", band: "normal", startLives: 2, timerStyle: "hidden", fuseMin: 10, fuseMax: 30 })), "Mixed letters · 2 lives · 10–30 s");
  assert.equal(setupLine({ ...g(null), preset: "custom" }), "Custom settings");
});

test("suddenDeathButton: 'final' is Start the final now, armed asks again, both send startFinal", () => {
  const v: any = { suddenDeathButton: "final", players: [] };
  const plain = suddenDeathButton(v, false);
  assert.ok(plain.includes('data-cmd="startFinal"') && plain.includes(">Start the final now<"));
  const armed = suddenDeathButton(v, true);
  assert.ok(armed.includes('data-cmd="startFinal"') && armed.includes(">Start the final now?<") && armed.includes('class="armed"'));
  const bar = renderHostBar({ phase: "playing", paused: false, ...v }, { endArmed: false, soundText: "Sound" });
  assert.ok(bar.includes("Start the final now") && !bar.includes('data-cmd="suddenDeath"'));
});

test("setupLine says the picked number: 12 players with 4 picked", () => {
  assert.equal(setupLine(setup({ mode: "groups", preset: "normal", groups: { circles: 2, finalAt: 4, lowered: true, wanted: 4 } })), "2 groups (too few for 4) · final at 4");
});

test("stillArmed: an armed Start the final now does not carry over to Sudden death", () => {
  assert.equal(stillArmed("final", "final"), true);
  assert.equal(stillArmed("ready", "ready"), true);
  assert.equal(stillArmed("final", "ready"), false);
  assert.equal(stillArmed("ready", "final"), false);
  assert.equal(stillArmed("final", "waiting"), false);
  assert.equal(stillArmed(null, "ready"), false);
});
