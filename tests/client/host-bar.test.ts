import { test } from "node:test";
import assert from "node:assert/strict";
import { suddenHint, stillIn, barFocusAfter, barShown, setupLine, renderHostBar, HIDE_MS, END_CONFIRM_MS } from "../../public/app/host-bar.js";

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

test("renderHostBar is empty in the lobby and escapes the sound text", () => {
  assert.equal(renderHostBar(view("lobby"), ui), "");
  assert.doesNotMatch(renderHostBar(view("playing"), { ...ui, soundText: "<b>x</b>" }), /<b>/);
});

// ---- sudden death ----

test("the Sudden death button sits between Skip letters and End game when ready", () => {
  const html = renderHostBar(view("playing", { suddenDeathButton: "ready" }), ui);
  assert.match(html, /<button type="button" class="sudden" data-cmd="suddenDeath">Sudden death<\/button>/);
  const [skip, sd, end] = order(html, ["Skip letters", "Sudden death", "End game"]);
  assert.ok(skip < sd && sd < end);
});

test("the armed Sudden death button asks Sudden death now? with class armed", () => {
  const html = renderHostBar(view("playing", { suddenDeathButton: "ready" }), { ...ui, sdArmed: true });
  assert.match(html, /<button type="button" class="armed" data-cmd="suddenDeath">Sudden death now\?<\/button>/);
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
  assert.match(html, /data-cmd="suddenDeath">Sudden death now\? About 3 min<\/button>/);
  const unarmed = renderHostBar(view("playing", { suddenDeathButton: "ready", players: crowd(15) }), ui);
  assert.match(unarmed, /class="sudden" data-cmd="suddenDeath">Sudden death<\/button>/);
});
