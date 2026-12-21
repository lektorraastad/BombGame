import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderProjector, onBomb } from "../../public/app/render-projector.js";
import { renderResults } from "../../public/app/render-results.js";
import { setupLine } from "../../public/app/host-bar.js";
import { WORD_LIST_CREDITS } from "../../src/words/credits.ts";
import { CREDITS } from "../../public/app/credits.js";
import { AVATARS, avatarImg } from "../../public/app/avatars.js";
import { tiles, matchedTiles, matchedText } from "../../public/app/tiles.js";
import { screenAngle } from "../../public/app/circle-geometry.js";
import { createRoom } from "../../src/engine/registry.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import { projectorView } from "../../src/engine/views.ts";
import type { PlayerId, Room } from "../../src/engine/room.ts";
import { makeDeps, makeTestChecker, fixtureBlocked } from "../engine/helpers.ts";
import type { Prompt } from "../../src/engine/types.ts";

const ST: Prompt = { text: "st", type: "contains", count: 480, common: 0 };
const TOKENS = ["tok-secret-mia", "tok-secret-jon", "tok-secret-ola"];
const CSS = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");
const ui = (over: Record<string, unknown> = {}): any => ({ countdownMs: null, site: "bomb.example", ...over });

function game(settings: Record<string, unknown>) {
  const { deps, clock } = makeDeps(5);
  const room = createRoom({ code: "QWER", deps, checker: makeTestChecker(), bank: createPromptBank([ST]), blockedNames: fixtureBlocked });
  const ids: PlayerId[] = [];
  for (const [i, nick] of ["Mia", "Jon", "Ola"].entries()) {
    const j = room.join(TOKENS[i], nick);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ startLives: 1, ...settings });
  return { room, clock, ids };
}
const current = (room: Room) => (room.modeView() as { current: PlayerId }).current;
const draw = (room: Room, over: Record<string, unknown> = {}) => {
  const v = projectorView(room);
  return renderProjector(v, ui({ countdownMs: v.bombRemainingMs ?? null, ...over }));
};

test("the credits shown on the For teachers page are the word lists' credits", () => {
  assert.equal(CREDITS, WORD_LIST_CREDITS);
  const expected = "Word lists: New General Service List (Browne, Culligan & Phillips, CC BY-SA 4.0) · SCOWL/ESDB (Kevin Atkinson) · CEFR-J Wordlist Version 1.5 (Yukio Tono, Tokyo University of Foreign Studies)";
  assert.equal(CREDITS, expected);
  assert.equal(WORD_LIST_CREDITS, expected);
});

test("projector never contains scores, ghost points or tokens", async () => {
  const { room, clock, ids } = game({ mode: "classic", timerStyle: "visible", turnTime: 10, startLives: 2, knockout: "ghost" });
  const screens: string[] = [];
  const lobby = draw(room);
  assert.ok(text(lobby).includes("QWER") && lobby.includes("Mia") && lobby.includes("Jon"));
  assert.ok(lobby.replace(/<[^>]+>/g, "").includes("Go to bomb.example and enter the code"));
  assert.ok(!lobby.includes("New General Service List"), "the credits are on the For teachers page, not in the lobby");
  screens.push(lobby);

  assert.deepEqual(room.start(), { ok: true });
  screens.push(draw(room));
  room.submit(current(room), "station");
  // A silent answer from someone who isn't on earns a score: it must not show.
  const waiting = ids.find((id) => id !== current(room))!;
  room.submit(waiting, "stone");
  screens.push(draw(room));
  // Two explosions knock one player out, so they become a ghost and answer for ghost points.
  const victim = current(room);
  await clock.advance(10_000);
  const words = ["street", "strong", "story", "stand", "start"];
  while (current(room) !== victim) assert.equal(room.submit(current(room), words.shift()!).ok, true);
  await clock.advance(10_000);
  assert.equal(room.players().find((p) => p.id === victim)!.alive, false);
  room.submit(victim, "storm");
  assert.ok(room.players().find((p) => p.id === victim)!.ghostPoints > 0, "the ghost has ghost points");
  // The page passes the examples while they show (here, straight after the explosion).
  const between = draw(room, { examples: projectorView(room).examples });
  assert.ok(projectorView(room).examples!.length > 0);
  assert.ok(between.includes("Could have said"), "example answers after an explosion");
  screens.push(between);
  room.pause();
  const paused = draw(room);
  assert.ok(paused.includes("Paused"));
  screens.push(paused);
  room.resume();
  room.endGame();
  const results = draw(room);
  screens.push(results);

  for (const html of screens) {
    assert.ok(!/score/i.test(html), "no score");
    for (const t of TOKENS) assert.ok(!html.includes(t), "no tokens");
  }
  for (const html of screens.slice(0, -1)) assert.ok(!/ghost/i.test(html), "no ghost points during a game");
  assert.ok(results.includes("Game over"));
});

/** Text with the tags taken out. */
const text = (html: string) => html.replace(/<[^>]+>/g, "");
/** The inner HTML of the first element with this class (elements of that tag must not nest). */
function part(html: string, cls: string): string {
  const m = html.match(new RegExp(`<(\\w+) class="${cls}"[^>]*>`));
  assert.ok(m, `no .${cls}`);
  const tag = m[1];
  let depth = 0;
  const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, "g");
  re.lastIndex = m.index!;
  for (let x; (x = re.exec(html)); ) {
    depth += x[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(m.index! + m[0].length, x.index);
  }
  throw new Error(`unclosed .${cls}`);
}
/** Each seat's classes and inner HTML, in order. Seats hold no nested <div>. */
const seatsOf = (html: string) =>
  [...html.matchAll(/<div class="(seat[^"]*)" style="[^"]*"[^>]*>(.*?)<\/div>/gs)].map((m) => ({ cls: m[1].split(" "), inner: m[2] }));
const nameOf = (inner: string) => inner.match(/class="name">([^<]*)</)?.[1];
const LIT = { lit: true, arrow: { from: 0, to: 120, elapsedMs: 100 }, countdownMs: 12_000, fuse: { totalMs: 12_000, elapsedMs: 0 }, explosion: null };

test("lobby: the code on tiles, everyone on the circle round an unlit bomb, the count", () => {
  const { room } = game({});
  assert.ok(room.join("tok-4", "<b>Æsa</b>").ok);
  // Even if the motion tracker had a lit bomb with an arrow, the lobby bomb is unlit with no arrow.
  const html = draw(room, { bomb: LIT });
  assert.ok(text(html).includes("Go to bomb.example and enter the code"));
  const code = part(html, "p-code");
  assert.equal(code, tiles("QWER"), "the code on letter tiles");
  assert.equal(text(code), "QWER", "the code's text is exactly the code");
  assert.ok(!html.includes("p-names"), "the old name list is gone");
  const seats = seatsOf(html);
  assert.deepEqual(seats.map((s) => nameOf(s.inner)), ["Mia", "Jon", "Ola", "&lt;b&gt;Æsa&lt;/b&gt;"]);
  for (const [i, p] of projectorView(room).players.entries()) assert.ok(seats[i].inner.includes(avatarImg(p.avatar)), p.nickname);
  assert.ok(!html.includes("<b>Æsa"), "nicknames are escaped");
  // Nobody has lives before the game starts: no one in the lobby looks knocked out.
  assert.ok(seats.every((s) => !s.cls.includes("out") && !s.inner.includes(">out<")), "nobody is out in the lobby");
  assert.match(html, /class="bomb"[^>]* data-bomb/, "the bomb, not lit");
  assert.ok(!/bomb-flame|bomb-arrow|data-countdown|bomb-burst/.test(html), "no flame, no arrow, no number in the lobby");
  assert.ok(html.indexOf("p-code") < html.indexOf('class="circle"'), "the circle below the code");
  assert.equal(text(part(html, "p-count")), "4 joined");
  assert.ok(!html.includes("p-locked"));
  room.setLocked(true);
  assert.match(draw(room), /class="p-locked">The game is locked: nobody new can join</);
});

test("lobby: a new arrival pops in, from the motion tracker", () => {
  const { room, ids } = game({});
  const html = draw(room, { popElapsed: (pid: string) => (pid === ids[2] ? 150 : null) });
  const seats = seatsOf(html);
  assert.deepEqual(seats.map((s) => s.cls.includes("pop")), [false, false, true]);
  assert.match(html, /class="seat pop" style="[^"]*;animation-delay:-150ms"/);
});

test("lobby with nobody yet: the circle's bomb, and a waiting line", () => {
  const { deps } = makeDeps(5);
  const room = createRoom({ code: "ZXCV", deps, checker: makeTestChecker(), bank: createPromptBank([ST]), blockedNames: fixtureBlocked });
  const html = draw(room);
  assert.equal(seatsOf(html).length, 0);
  assert.ok(html.includes("data-bomb"));
  assert.equal(text(part(html, "p-count")), "Waiting for players…");
});

test("classic: the circle, a lit bomb with the arrow, and the prompt on the bomb in tiles", () => {
  const c = game({ mode: "classic", timerStyle: "hidden" });
  assert.deepEqual(c.room.start(), { ok: true });
  const on = current(c.room);
  const html = draw(c.room, { bomb: { ...LIT, countdownMs: null, fuse: null } });
  const face = part(html, "bomb-face");
  assert.ok(!face.includes("p-ask"), "a room that deals contains alone has no label on the bomb (polish batch 1)");
  assert.equal(part(face, "p-prompt"), tiles("ST"), "the prompt in upper case on tiles, on the bomb");
  assert.match(html, /class="bomb lit"/);
  assert.ok(html.includes("bomb-flame"), "a lit flame");
  assert.match(html, /class="bomb-arrow swing" style="--from:0deg;--to:120deg;/, "the arrow from the motion tracker");
  const seats = seatsOf(html);
  assert.equal(seats.length, 3);
  const onSeats = seats.filter((s) => s.cls.includes("on"));
  assert.equal(onSeats.length, 1);
  assert.equal(nameOf(onSeats[0].inner), c.room.players().find((p) => p.id === on)!.nickname);
  assert.ok(!html.includes("data-countdown"), "no countdown for a hidden fuse");
  assert.ok(!html.includes("Last word"), "last words sit on the seats now");

  c.room.submit(on, "station");
  const after = draw(c.room);
  const mine = seatsOf(after).find((s) => s.inner.includes("last-word") && nameOf(s.inner) === c.room.players().find((p) => p.id === on)!.nickname);
  assert.ok(mine, "the word under the player who played it");
  // History is plain text on the projector, with the prompt letters bold.
  assert.ok(mine.inner.includes(`<span class="last-word" style="--n:7">${matchedText("station", { text: "st", type: "contains" })}</span>`));
  assert.ok(!after.includes("p-last") && !after.includes("p-typing"));

  const v = game({ mode: "classic", timerStyle: "visible", turnTime: 12 });
  assert.deepEqual(v.room.start(), { ok: true });
  assert.ok(draw(v.room).includes("data-countdown"), "visible countdown on the bomb");
});

test("classic: example answers after an explosion, under the bomb in the spotlight's place", async () => {
  const c = game({ mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 2, exampleAnswers: true });
  assert.deepEqual(c.room.start(), { ok: true });
  await c.clock.advance(5_000);
  const examples = projectorView(c.room).examples!;
  assert.ok(examples.length > 0);
  // The page passes the examples while motion.js shows them (motion.examplesShown).
  const html = draw(c.room, { examples });
  assert.ok(html.includes('<div class="spot-examples" '));
  assert.ok(examples.every((w) => html.includes(tiles(w))));
  assert.ok(!html.includes("p-examples"), "the faint line is gone with one ring");
  // While they are not shown (null), or not passed at all, nothing extra is drawn: the view's own
  // examples last until the next explosion, so they are never shown on their own.
  for (const hidden of [draw(c.room, { examples: null }), draw(c.room)]) {
    assert.ok(!hidden.includes("spot-examples") && !hidden.includes("p-examples"));
  }
});

test("with more than 20 seats the examples stay on the bottom line, bigger, and not under the bomb", () => {
  const players = Array.from({ length: 24 }, (_, i) => ({ id: `x${i}`, nickname: `N${i}`, avatar: 0, lives: 2, alive: true, connected: true, spectator: false }));
  const view = { code: "ABCD", phase: "playing", paused: false, locked: false, players, prompt: { text: "st", type: "contains" }, mode: { seats: players.map((p) => p.id), current: "x0" }, examples: ["stone", "<b>"] };
  const html = renderProjector(view, ui({ examples: ["stone", "<b>"] }));
  assert.ok(html.includes('<div class="p-examples big">Could have said: stone, &lt;b&gt;</div>'));
  assert.ok(!html.includes("spot-examples") && !html.includes("<b>"));
  // Typing under the seat does not take this place, so the words stay (the page nulls ui.examples
  // once typing appears; the view's own examples last until the next explosion).
  const typing = renderProjector({ ...view, typing: "st" }, ui({ examples: null }));
  assert.ok(typing.includes('<div class="p-examples big">Could have said: stone, &lt;b&gt;</div>'), typing);
  const none = renderProjector({ ...view, examples: [] }, ui({ examples: ["x"] }));
  assert.ok(none.includes('<div class="p-examples big"></div>'));
  assert.match(CSS, /\.p-examples\.big \{[^}]*font-size: 4vh/);
});

test("the projector's two-ring bottom line: For \"GI\", could have said: then the words, shortest first, each as matchedText", () => {
  const players = Array.from({ length: 24 }, (_, i) => ({ id: `x${i}`, nickname: `N${i}`, avatar: 0, lives: 2, alive: true, connected: true, spectator: false }));
  const gi = { text: "gi", type: "contains" };
  const view = { code: "ABCD", phase: "playing", paused: false, locked: false, players, prompt: { text: "st", type: "contains" }, mode: { seats: players.map((p) => p.id), current: "x0" }, examples: ["original", "begin", "giant", "<gi>"], examplesPrompt: gi };
  const html = renderProjector(view, ui());
  const words = ["<gi>", "begin", "giant", "original"].map((w) => matchedText(w, gi)).join(", ");
  assert.ok(html.includes(`<div class="p-examples big">For "GI", could have said: ${words}</div>`), html);
  assert.ok(!html.includes("<gi>"));
  assert.ok(text(html).includes('For "GI", could have said: &lt;gi&gt;, begin, giant, original'));
  // The other prompt types, in sentence case.
  assert.ok(renderProjector({ ...view, examples: ["stone"], examplesPrompt: { text: "st", type: "starts" } }, ui()).includes(`Starts with "ST", could have said: ${matchedText("stone", { text: "st", type: "starts" })}</div>`));
  assert.ok(renderProjector({ ...view, examples: ["best"], examplesPrompt: { text: "st", type: "ends" } }, ui()).includes(`Ends with "ST", could have said: ${matchedText("best", { text: "st", type: "ends" })}</div>`));
  // A prompt that isn't real (an older or tampered server): the old line, as before.
  for (const bad of [{ text: "gi", type: "constructor" }, { text: "", type: "contains" }, null]) {
    assert.ok(renderProjector({ ...view, examples: ["stone"], examplesPrompt: bad }, ui()).includes('<div class="p-examples big">Could have said: stone</div>'), JSON.stringify(bad));
  }
  // Past words on the projector are plain text.
  const withWord = players.map((p, i) => (i === 3 ? { ...p, lastWord: { word: "station", prompt: { text: "st", type: "contains" } } } : p));
  assert.ok(renderProjector({ ...view, players: withWord }, ui()).includes(`<span class="last-word" style="--n:7">${matchedText("station", { text: "st", type: "contains" })}</span>`));
});

test("the projector passes the examples' prompt to the circle: the label under the bomb names it", async () => {
  const c = game({ mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 2, exampleAnswers: true });
  assert.deepEqual(c.room.start(), { ok: true });
  await c.clock.advance(5_000);
  const v = projectorView(c.room);
  assert.deepEqual(v.examplesPrompt, { text: "st", type: "contains" });
  const html = draw(c.room, { examples: v.examples, examplesPrompt: v.examplesPrompt });
  assert.ok(html.includes(`FOR "ST" · COULD HAVE SAID`), html);
});

test("everyone at once: no arrow, the fuse burns, ticks on seats, the round, and no words during it", () => {
  const e = game({ mode: "everyone", roundTime: 15, exampleAnswers: false });
  assert.deepEqual(e.room.start(), { ok: true });
  e.room.submit(e.ids[0], "station");
  const html = draw(e.room, { bomb: LIT });
  assert.ok(!html.includes("bomb-arrow"), "no arrow, whatever the tracker says");
  assert.ok(html.includes("bomb-fuse burning"), "the fuse burns down");
  assert.ok(html.includes("bomb-flame"));
  assert.ok(html.includes("data-countdown"));
  assert.equal(part(part(html, "bomb-face"), "p-prompt"), tiles("ST"));
  assert.equal(text(part(html, "p-round")), "Round 1");
  const seats = seatsOf(html);
  assert.deepEqual(seats.map((s) => nameOf(s.inner)), ["Mia", "Jon", "Ola"]);
  assert.deepEqual(seats.map((s) => s.inner.includes(">✓<")), [true, false, false], "Mia has a tick");
  assert.ok(!html.includes("station"), "nobody's word shows during the round");
  assert.ok(!seats.some((s) => s.cls.includes("on")));
});

test("the bomb without ui.bomb: lit while playing, unlit while paused", () => {
  const c = game({ mode: "classic", timerStyle: "visible", turnTime: 12 });
  assert.deepEqual(c.room.start(), { ok: true });
  assert.ok(draw(c.room).includes("bomb-flame"));
  c.room.pause();
  const paused = draw(c.room);
  assert.ok(!paused.includes("bomb-flame"));
  assert.match(paused, /^<div class="p-paused">Paused<\/div>/);
});

const RESULT_PLAYERS = [
  { id: "p1", nickname: "Mia", avatar: 3, lives: 1, alive: true, connected: true, spectator: false },
  { id: "p2", nickname: "<b>Jon</b>", avatar: 5, lives: 0, alive: false, connected: true, spectator: false },
  { id: "p3", nickname: "Åse 😀", avatar: 7, lives: 1, alive: true, connected: true, spectator: false },
];
const resultsView = (results: Record<string, unknown>) => ({
  code: "ABCD", phase: "results", paused: false, locked: false, players: RESULT_PLAYERS, prompt: null, mode: null,
  results: { winners: [], ghostRanking: [], longestWord: null, ...results },
});

test("results: a trophy, the winner's emoji and name on tiles, no bomb", () => {
  const html = renderProjector(resultsView({ winners: ["p1"] }), ui({ bomb: LIT }));
  assert.ok(html.includes("Game over"));
  assert.ok(!html.includes("data-bomb") && !html.includes('class="circle"'), "no bomb on the results");
  const podium = part(html, "p-podium");
  assert.match(podium, /class="trophy"/);
  const winners = [...podium.matchAll(/<div class="p-winner">(.*?)<\/div>/gs)].map((m) => m[1]);
  assert.equal(winners.length, 1);
  assert.equal(winners[0], `${avatarImg(3, "big")}${tiles("Mia")}`);
  assert.ok(!html.includes("p1"), "ids are not shown");
});

test("results: shared winners side by side, escaped; no winner says so", () => {
  const html = renderProjector(resultsView({ winners: ["p2", "p3", "gone"] }), ui());
  const winners = [...part(html, "p-podium").matchAll(/<div class="p-winner">(.*?)<\/div>/gs)].map((m) => m[1]);
  assert.deepEqual(winners, [`${avatarImg(5, "big")}${tiles("<b>Jon</b>")}`, `${avatarImg(7, "big")}${tiles("Åse 😀")}`]);
  assert.ok(!html.includes("<b>Jon") && html.includes("&lt;"));
  assert.ok(html.includes('<span class="tile">😀</span>'), "an emoji is one whole tile");

  const none = renderProjector(resultsView({}), ui());
  assert.ok(!none.includes("p-winner\""));
  assert.equal(text(part(none, "p-podium")), "No winner this time");
});

test("results are drawn by renderResults: the awards step, then the wall", () => {
  const v = resultsView({
    winners: ["p1"],
    awards: [{ kind: "longest", players: [{ id: "p2", nickname: "<b>Jon</b>", avatar: 5 }], word: "remember" }],
    words: ["remember", "stone"], step: "awards",
  });
  const html = renderProjector(v, ui({ win: { pids: ["p1"], elapsedMs: 100 } }));
  assert.equal(html, renderResults(v, { win: { pids: ["p1"], elapsedMs: 100 } }));
  assert.ok(html.includes('data-kind="longest"') && html.includes("win-burst"));
  assert.ok(!html.includes("p-longest") && !html.includes("Best ghosts"), "the old longest line and ghost list are gone");
  const wall = { ...v, results: { ...v.results, step: "words" } };
  assert.equal(renderProjector(wall, ui({ maxWords: 1 })), renderResults(wall, { maxWords: 1 }));
  assert.ok(renderProjector(wall, ui()).includes("r-wall"));
});

test("the lobby has no credits line: the credits live on the For teachers page", () => {
  const { room } = game({});
  const html = draw(room);
  assert.ok(!html.includes("p-credits") && !html.includes("Twemoji"));
  assert.doesNotMatch(CSS, /\.p-credits/);
});

test("classic: the arrow follows the ring's real shape from ui.ringAspect", () => {
  const c = game({ mode: "classic", timerStyle: "hidden" });
  assert.deepEqual(c.room.start(), { ok: true });
  const bomb = { ...LIT, countdownMs: null, fuse: null, arrow: { from: 120, to: 240, elapsedMs: 700 } };
  const html = draw(c.room, { bomb, ringAspect: 1.75 });
  assert.ok(html.includes(`--to:${Math.round(screenAngle(240, 1.75) * 10) / 10}deg"`), html.match(/--to:[^"]*/)?.[0]);
  assert.ok(draw(c.room, { bomb }).includes('--to:240deg"'), "no aspect: as given");
  assert.ok(draw(c.room, { bomb, ringAspect: Number.NaN }).includes('--to:240deg"'), "junk aspect: as given");
});

test("the lobby shows the large logo above the address line", () => {
  const html = renderProjector(projectorView(game({}).room), ui());
  assert.ok(html.includes("logo-large"));
  assert.ok(html.indexOf("logo-large") < html.indexOf("p-goto"));
});

test("the playing screens show the small logo", () => {
  for (const mode of ["classic", "everyone"]) {
    const g = game({ mode });
    g.room.start();
    const html = renderProjector(projectorView(g.room), ui());
    assert.ok(html.includes("logo-small"), mode);
    assert.ok(!html.includes("logo-large"), mode);
  }
});

test("results show the small logo at the top left", () => {
  const html = renderProjector({ code: "QWER", phase: "results", players: [], results: { winners: [], ghostRanking: [] } }, ui());
  assert.ok(html.includes("logo-small") && !html.includes("logo-large"));
});

test("the win burst has 16 tiles spelling WORDFIRE twice, only while win() runs", () => {
  const html = renderProjector(resultsView({ winners: ["p1"] }), ui({ win: { pids: ["p1"], elapsedMs: 400 } }));
  const burst = part(html, "win-burst");
  const letters = [...burst.matchAll(/<span class="burst-tile" style="([^"]*)"><span class="tile">(.)<\/span><\/span>/g)];
  assert.equal(letters.length, 16);
  assert.equal(letters.map((m) => m[2]).join(""), "WORDFIREWORDFIRE");
  assert.ok(letters.every((m) => m[1].startsWith("animation-delay:-400ms;")));
  // The winner pops, and the name's tiles drop in 80 ms apart (still to come: a positive delay).
  const winner = html.match(/<div class="p-winner winning" style="animation-delay:-400ms">(.*?)<\/div>/s);
  assert.ok(winner, html);
  assert.ok(winner[1].startsWith(avatarImg(3, "big")));
  assert.equal(text(winner[1]), "Mia");
  assert.deepEqual([...winner[1].matchAll(/<span class="tile" style="animation-delay:(-?\d+)ms">/g)].map((m) => Number(m[1])), [-80, 0, 80]);
  // Shared winners pop together; the burst plays once.
  const shared = renderProjector(resultsView({ winners: ["p1", "p3"] }), ui({ win: { pids: ["p1", "p3"], elapsedMs: 0 } }));
  assert.equal((shared.match(/class="p-winner winning"/g) ?? []).length, 2);
  assert.equal((shared.match(/class="win-burst"/g) ?? []).length, 1);
  // When win() is over (null), the plain podium.
  const after = renderProjector(resultsView({ winners: ["p1"] }), ui({ win: null }));
  assert.ok(!after.includes("win-burst") && !after.includes("winning"));
  assert.ok(after.includes(`<div class="p-winner">${avatarImg(3, "big")}${tiles("Mia")}</div>`));
});

test("no win burst without a winner", () => {
  const html = renderProjector(resultsView({}), ui({ win: { pids: [], elapsedMs: 100 } }));
  assert.ok(!html.includes("win-burst") && !html.includes("winning"));
});

test("the projector passes the moments to the circle", () => {
  const players = ["a", "b"].map((id) => ({ id, nickname: id, avatar: 0, lives: 1, alive: true, connected: true, spectator: false, lastWord: { word: "stone", prompt: { text: "st", type: "contains" } } }));
  const view = { code: "ABCD", phase: "playing", paused: false, locked: false, players, prompt: { text: "st", type: "contains" }, mode: { seats: ["a", "b"], current: "b" } };
  const html = renderProjector(view, ui({
    word: { pid: "a", word: "stone", prompt: { text: "st", type: "contains" }, fromSpotlight: true, elapsedMs: 5 },
    refused: { pid: "b", elapsedMs: 5 },
    hearts: new Map([["a", 5]]),
  }));
  assert.ok(html.includes('class="fly-word"') && html.includes("name shake") && html.includes('class="crack"'));
});

// ---- The lobby's controls: Start on the bomb, Mode and Setup bottom-left, the rest bottom-right ----

/** A lobby view with this many players and this setup (a projectorView's shape). */
const lobbyView = (n: number, setup: Record<string, unknown> = {}, over: Record<string, unknown> = {}): any => ({
  code: "QWER", phase: "lobby", paused: false, locked: false, theme: "workshop", prompt: null, mode: null,
  players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nickname: `P${i}`, avatar: i, lives: 0, alive: false, connected: true, spectator: false })),
  setup: { mode: "classic", preset: "normal", band: "easy", startLives: 2, timerStyle: "hidden", fuseMin: 10, fuseMax: 30, turnTime: 15, roundTime: 20, ...setup },
  ...over,
});
/** The opening tag of the first element matching the pattern. */
const tagOf = (html: string, re: RegExp) => html.match(re)?.[0] ?? "";

test("lobby with 2 or more players: the bomb is an enabled Start button with CLICK TO and START tiles", () => {
  for (const n of [2, 15, 30]) {
    const html = renderProjector(lobbyView(n), ui());
    const button = tagOf(html, /<button [^>]*data-start[^>]*>/);
    assert.equal(button, `<button type="button" class="circle-centre bomb-start" data-start aria-label="Start game">`, `${n}`);
    assert.ok(!html.includes('<div class="circle-centre">'), "the centre is the button, not a div");
    const face = part(html, "bomb-face");
    assert.equal(text(part(face, "p-ask")), "CLICK TO");
    assert.equal(part(face, "p-prompt"), tiles("START", "start-tiles"));
  }
});

test("lobby with 0 or 1 player: the button is disabled and the label says how many are needed", () => {
  for (const [n, label] of [[0, "NEEDS 2 PLAYERS"], [1, "NEEDS 1 MORE"]] as const) {
    const html = renderProjector(lobbyView(n), ui());
    assert.equal(tagOf(html, /<button [^>]*data-start[^>]*>/), `<button type="button" class="circle-centre bomb-start" data-start aria-label="Start game" disabled>`);
    const face = part(html, "bomb-face");
    assert.equal(text(part(face, "p-ask")), label);
    assert.equal(part(face, "p-prompt"), tiles("START", "start-tiles waiting"));
  }
});

/** Each button in the html with a data attribute: its value, whether pressed, its text. */
const pressable = (html: string, attr: string) =>
  [...html.matchAll(new RegExp(`<button type="button" ${attr}="([^"]*)" aria-pressed="(true|false)">([^<]*)</button>`, "g"))]
    .map((m) => ({ value: m[1], pressed: m[2] === "true", label: m[3] }));

test("lobby corner: Mode and Setup as aria-pressed buttons matching view.setup, and the setup line under them", () => {
  const html = renderProjector(lobbyView(3, { mode: "everyone", preset: "fast" }), ui());
  const corner = part(html, "p-corner left");
  assert.deepEqual(pressable(corner, "data-mode"), [
    { value: "classic", pressed: false, label: "Classic" },
    { value: "random", pressed: false, label: "Random" },
    { value: "groups", pressed: false, label: "Groups" },
    { value: "everyone", pressed: true, label: "Everyone at once" },
  ]);
  const rnd = part(renderProjector(lobbyView(3, { mode: "random" }), ui()), "p-corner left");
  assert.deepEqual(pressable(rnd, "data-mode").map((b) => [b.value, b.pressed]), [["classic", false], ["random", true], ["groups", false], ["everyone", false]]);
  assert.deepEqual(pressable(corner, "data-preset"), [
    { value: "gentle", pressed: false, label: "Gentle" },
    { value: "normal", pressed: false, label: "Normal" },
    { value: "fast", pressed: true, label: "Fast" },
  ]);
  const t = text(corner);
  assert.ok(t.indexOf("Mode") < t.indexOf("Classic") && t.indexOf("Setup") < t.indexOf("Gentle"), "group labels first");
  const setup = lobbyView(3, { mode: "everyone", preset: "fast" }).setup;
  assert.equal(text(part(corner, "p-setup-line")), setupLine(setup));
  assert.ok(corner.indexOf("p-setup-line") > corner.indexOf('data-preset="fast"'), "the line under the setups");
  // Classic and Normal pressed by default.
  const plain = part(renderProjector(lobbyView(3), ui()), "p-corner left");
  assert.deepEqual(pressable(plain, "data-mode").map((b) => b.pressed), [true, false, false, false]);
  assert.deepEqual(pressable(plain, "data-preset").map((b) => b.pressed), [false, true, false]);
});

test("Custom: no setup button pressed and the line says Custom settings", () => {
  const corner = part(renderProjector(lobbyView(3, { preset: "custom" }), ui()), "p-corner left");
  assert.deepEqual(pressable(corner, "data-preset").map((b) => b.pressed), [false, false, false]);
  assert.equal(text(part(corner, "p-setup-line")), "Custom settings");
});

test("lobby right corner: N joined, More settings and the sound button with ui.soundText", () => {
  const html = renderProjector(lobbyView(15), ui({ soundText: "Sound: <Normal>" }));
  const corner = part(html, "p-corner right");
  assert.equal(text(part(corner, "p-count")), "15 joined");
  assert.match(corner, /<button type="button" data-more>⚙ More settings<\/button>/);
  assert.match(corner, /<button type="button" data-sound>Sound: &lt;Normal&gt;<\/button>/, "escaped");
  // The locked line sits there too.
  const locked = part(renderProjector(lobbyView(15, {}, { locked: true }), ui()), "p-corner right");
  assert.match(locked, /class="p-locked">The game is locked: nobody new can join</);
});

test("lobbyHover lights the lobby bomb", () => {
  const off = renderProjector(lobbyView(3), ui());
  assert.ok(!off.includes("bomb-flame") && !/class="bomb lit"/.test(off));
  const on = renderProjector(lobbyView(3), ui({ lobbyHover: true, bomb: LIT }));
  assert.match(on, /class="bomb lit"/);
  assert.ok(on.includes("bomb-flame"), "the flame flickers");
  assert.ok(!/bomb-arrow|data-countdown/.test(on), "still no arrow and no number");
  // Over a disabled Start (fewer than 2) the fuse stays unlit.
  for (const n of [0, 1]) {
    const waiting = renderProjector(lobbyView(n), ui({ lobbyHover: true }));
    assert.ok(!waiting.includes("bomb-flame") && !/class="bomb lit"/.test(waiting), `${n}`);
  }
});

test("lobbyHoverMs makes a ready lobby bomb hot; never without lobbyHover or before 2 students", () => {
  assert.ok(renderProjector(lobbyView(3), ui({ lobbyHover: true, lobbyHoverMs: 90 })).includes('bomb-start hot" style="animation-delay:-90ms"'));
  assert.ok(!renderProjector(lobbyView(3), ui({ lobbyHover: false, lobbyHoverMs: 90 })).includes("bomb-start hot"));
  assert.ok(!renderProjector(lobbyView(3), ui({ lobbyHover: true })).includes("bomb-start hot"), "no time: as today");
  assert.ok(!renderProjector(lobbyView(1), ui({ lobbyHover: true, lobbyHoverMs: 90 })).includes("bomb-start hot"));
});

test("the lobby's sound button falls back to Sound: Normal without ui.soundText", () => {
  const corner = part(renderProjector(lobbyView(3), ui()), "p-corner right");
  assert.match(corner, /<button type="button" data-sound>Sound: Normal<\/button>/);
});

test("no lobby control carries a score, token or passcode", () => {
  const junk = lobbyView(3, {}, { score: 987654, hostToken: "tok-host-secret", passcode: "pass-secret-42" });
  junk.players[0].score = 123456;
  junk.players[0].token = "tok-player-secret";
  const html = renderProjector(junk, ui({ soundText: "Sound: Normal" }));
  for (const s of ["987654", "123456", "tok-host-secret", "tok-player-secret", "pass-secret-42"]) assert.ok(!html.includes(s), s);
  // No field name either: "score", "passcode" or "hostToken" as whole words.
  assert.ok(!/\bscores?\b|\bpasscode\b|\bhostToken\b/i.test(html));
});

test("style.css: while the host bar shows, the two-ring examples line fades out (never lifted over a seat)", () => {
  assert.doesNotMatch(CSS, /bar-shown \.p-examples \{[^}]*transform/);
  assert.match(CSS, /\nbody\.bar-shown \.p-examples \{ opacity: 0; \}/);
  // The fade is 150 ms, only with motion allowed.
  assert.match(CSS, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.p-examples \{ transition: opacity 150ms ease; \}\s*\}/);
});

// ---- sudden death ----

const sdPlayer = (id: string) => ({ id, nickname: id.toUpperCase(), avatar: 1, lives: 1, alive: true, connected: true, spectator: false });
const sdView = (n: number, over: Record<string, unknown> = {}): any => {
  const ps = Array.from({ length: n }, (_, i) => sdPlayer("p" + i));
  return { code: "ABCD", phase: "playing", paused: false, locked: false, theme: "workshop", players: ps, prompt: { text: "st", type: "contains" },
    mode: { seats: ps.map((p) => p.id), current: "p0", lastWord: null }, suddenDeath: true, ...over };
};

test("sudden death: the projector shows the tag top left, and never a score", () => {
  const html = renderProjector(sdView(4), { countdownMs: null } as any);
  assert.ok(html.includes('<div class="sd-tag">SUDDEN DEATH</div>'));
  assert.ok(!/score|ghost points/i.test(html));
  assert.ok(!renderProjector(sdView(4, { suddenDeath: false }), { countdownMs: null } as any).includes("sd-tag"));
});

test("sudden death with more than 20 students: the announcement goes on the bottom line", () => {
  const html = renderProjector(sdView(22), { countdownMs: null, suddenAnnounce: 200 } as any);
  assert.ok(html.includes('<div class="p-examples big sd-line" role="status"><span class="sd-word">SUDDEN DEATH</span> One heart each. Short fuses.</div>'));
  assert.ok(!renderProjector(sdView(22), { countdownMs: null, suddenAnnounce: null } as any).includes("sd-line"));
  assert.ok(!renderProjector(sdView(4), { countdownMs: null, suddenAnnounce: 200 } as any).includes("sd-line"), "one ring: under the bomb");
});

test("lobby: Copy link beside the code; Copied after; the fallback box holds the escaped link", () => {
  const { room } = game({});
  const btn = (html: string) => html.match(/<button[^>]*data-copy-link[^>]*>([^<]*)</);
  assert.equal(btn(draw(room))![1], "Copy link");
  assert.equal(btn(draw(room, { linkCopied: true }))![1], "Copied");
  assert.ok(!draw(room).includes("data-link-fallback"));
  const html = draw(room, { linkFallback: `https://x.example/?code=<b>"` });
  const box = html.match(/<input[^>]*data-link-fallback[^>]*>/);
  assert.ok(box && box[0].includes("readonly") && box[0].includes("&lt;b&gt;") && !box[0].includes("<b>"));
  assert.ok(!draw(room).includes("tok-secret"), "no tokens");
});

test("lobby: Copy link sits in the bottom-right row, between the count and More settings, not beside the code", () => {
  const { room } = game({});
  const html = draw(room);
  const row = html.match(/<div class="p-corner-row">(.*?)<\/div><\/div>\n<\/main>/s)?.[1] ?? "";
  const at = (s: string) => row.indexOf(s);
  assert.ok(at("p-count") >= 0 && at("data-copy-link") > at("p-count") && at("data-more") > at("data-copy-link"), row);
  const codeRow = html.match(/<div class="p-code-row">.*?<\/div>\n/s)?.[0] ?? "";
  assert.ok(codeRow.includes("p-code") && !codeRow.includes("data-copy-link"), codeRow);
});

test("lobby: a long address (a deploy preview's) may wrap; the live one stays on one line", () => {
  const { room } = game({});
  assert.match(draw(room, { site: "wordfire.no" }), /<p class="p-goto">Go to <strong>wordfire\.no<\/strong>/);
  assert.match(draw(room, { site: "deploy-preview-24--wordfire.netlify.app" }), /<p class="p-goto long">Go to <strong>deploy-preview-24--wordfire\.netlify\.app<\/strong>/);
});

test("demoStrip: nothing without demo; with it the line and both buttons", async () => {
  const { demoStrip } = await import("../../public/app/render-projector.js");
  assert.equal(demoStrip({}), "");
  assert.equal(demoStrip({ demo: false }), "");
  assert.equal(demoStrip({ demo: "yes" }), "");
  const html = demoStrip({ demo: true });
  assert.ok(html.includes("Demo with computer players. Nothing is counted."));
  assert.match(html, /<button[^>]*data-demo-join[^>]*>Join as a student<\/button>/);
  assert.match(html, /<button[^>]*data-demo-leave[^>]*>Leave the demo<\/button>/);
});

test("the demo strip shows on the lobby, the game and the results, only for a demo", () => {
  const { deps, clock } = makeDeps(5);
  const room = createRoom({ code: "QWER", deps, checker: makeTestChecker(), bank: createPromptBank([ST]), blockedNames: fixtureBlocked });
  const view = projectorView(room);
  assert.ok(!renderProjector(view, ui()).includes("data-demo-leave"));
  assert.ok(renderProjector({ ...view, demo: true }, ui()).includes("data-demo-leave"));
  for (const phase of ["playing", "results"]) {
    const html = renderProjector({ ...view, phase, demo: true, results: { step: "words", words: [], ranking: [] } }, ui());
    assert.ok(html.includes("Nothing is counted."), phase);
  }
  void clock;
});

// ---- the name box on the waiting screen ----

test("lobby seats are buttons, and with a name box open that seat shows a box with the name and three buttons", () => {
  const view = lobbyView(3);
  const shut = renderProjector(view, ui());
  assert.equal([...shut.matchAll(/data-seat="/g)].length, 3);
  assert.ok(!shut.includes("data-name-box"));
  const pid = view.players[1].id;
  const name = view.players[1].nickname;
  const open = renderProjector(view, ui({ nameBox: { pid, armed: false, error: "" } }));
  assert.equal([...open.matchAll(/data-name-box/g)].length, 1);
  assert.ok(new RegExp(`<input[^>]*data-name-input[^>]*maxlength="16"[^>]*aria-label="New name"[^>]*value="${name}"|<input[^>]*value="${name}"[^>]*data-name-input`).test(open));
  assert.ok(open.includes(">Save<") && open.includes(">Remove<") && open.includes(">Close<"));
  assert.ok(!open.includes("Really remove?"));
  const armed = renderProjector(view, ui({ nameBox: { pid, armed: true, error: "" } }));
  assert.ok(armed.includes(">Really remove?<") && !armed.includes(">Remove<"));
  const err = renderProjector(view, ui({ nameBox: { pid, armed: false, error: "That name isn't allowed." } }));
  assert.ok(err.includes("That name isn&#39;t allowed.") || err.includes("That name isn't allowed."));
});

test("the name box escapes the name and shows nothing but it; a box for a player who left is not drawn", () => {
  const view = lobbyView(2);
  view.players[0].nickname = `A"><img src=x>`;
  const html = renderProjector(view, ui({ nameBox: { pid: view.players[0].id, armed: false, error: "" } }));
  assert.ok(!html.includes("<img src=x>"));
  const gone = renderProjector(view, ui({ nameBox: { pid: "nobody", armed: false, error: "" } }));
  assert.ok(!gone.includes("data-name-box"));
  const other = renderProjector(lobbyView(2), ui());
  assert.ok(!/data-seat/.test(renderProjector({ ...lobbyView(2), phase: "playing", mode: { current: null, seats: [] } }, ui())));
  assert.ok(other.includes("data-seat"));
});

test("a prompt of three letters or more is marked long, so the laptop can draw it smaller (polish batch 1)", () => {
  const on = (text: string) => onBomb({ prompt: { text, type: "contains" } });
  assert.match(on("rea"), /<div class="p-prompt long">/);
  assert.match(on("ing"), /<div class="p-prompt long">/);
  assert.match(on("es"), /<div class="p-prompt">/);
  assert.ok(!on("es").includes("long"));
});

test("onBomb leaves out the label in a contains-only room, and keeps it otherwise (polish batch 1)", () => {
  const only = onBomb({ prompt: { text: "ing", type: "contains" }, containsOnly: true });
  assert.ok(!only.includes("p-ask"), "no label, not an empty one");
  assert.ok(only.includes(tiles("ING")), "the tiles stay");
  assert.equal(text(part(onBomb({ prompt: { text: "ing", type: "contains" }, containsOnly: false }), "p-ask")), "CONTAINS");
  assert.equal(text(part(onBomb({ prompt: { text: "es", type: "starts" }, containsOnly: false }), "p-ask")), "STARTS WITH");
  assert.equal(text(part(onBomb({ prompt: { text: "ing", type: "ends" }, containsOnly: false }), "p-ask")), "ENDS WITH");
});

test("Groups in the lobby: Mode buttons in order, and the Start bomb counts to 12", () => {
  const modes = (html: string) => pressable(part(html, "p-corner left"), "data-mode").map((b) => b.value);
  assert.deepEqual(modes(renderProjector(lobbyView(3), ui())), ["classic", "random", "groups", "everyone"]);
  const groupsSetup = { mode: "groups", minPlayers: 12, groups: null };
  const face = (n: number) => part(renderProjector(lobbyView(n, groupsSetup), ui()), "p-ask");
  assert.equal(text(face(0)), "NEEDS 12 PLAYERS");
  assert.equal(text(face(9)), "NEEDS 3 MORE");
  assert.equal(text(face(11)), "NEEDS 1 MORE");
  assert.equal(text(face(12)), "CLICK TO");
  assert.ok(part(renderProjector(lobbyView(9, groupsSetup), ui()), "p-prompt").includes("start-tiles waiting"), "greyed under 12");
  assert.equal(text(part(renderProjector(lobbyView(9, groupsSetup), ui()), "p-setup-line")), "Needs 12 players · try Classic");
  const ok = { mode: "groups", minPlayers: 12, groups: { circles: 3, finalAt: 8, lowered: false } };
  assert.equal(text(part(renderProjector(lobbyView(25, ok), ui()), "p-setup-line")), "3 groups · final at 8");
});

// ---- Groups: the final ----

const finPlayer = (id: string, nickname: string) => ({ id, nickname, avatar: 1, lives: 1, alive: true, connected: true, spectator: false });
const FINALISTS = [finPlayer("f1", "Emma"), finPlayer("f2", `<b>Sander</b>`), finPlayer("f3", "Nora"), finPlayer("f4", "Leah")];
/** The projector in Groups' final: the finalists seated, the changeover's hold while startsInMs is on. */
const finalView = (over: Record<string, unknown> = {}): any => ({
  code: "ABCD", phase: "playing", paused: false, locked: false, theme: "workshop", players: FINALISTS, prompt: { text: "ar", type: "contains" },
  mode: { seats: FINALISTS.map((p) => p.id), current: "f3", lastWord: null, phase: "final", groups: 3, stillIn: 4, finalAt: 4, finalists: ["f3", "f1", "f2", "f4"] },
  suddenDeath: false, startsInMs: 3600, ...over,
});

test("the final's changeover: THE FINAL and the finalists' names under the bomb, escaped, in the final's order", () => {
  const html = renderProjector(finalView(), ui());
  const box = html.match(/<div class="final-announce[\s\S]*?<\/p><\/div>/)?.[0] ?? "";
  assert.ok(box.includes(tiles("THE FINAL")), box);
  assert.ok(box.includes('role="status"'));
  assert.ok(box.includes("<p>Nora · Emma · &lt;b&gt;Sander&lt;/b&gt; · Leah</p>"), box);
  assert.ok(!html.includes("<b>Sander</b>"), "escaped everywhere");
  assert.ok(!/score|ghost points/i.test(html));
});

test("the final's announcement: a long list of names is drawn smaller, so it stays clear of the seats", () => {
  assert.ok(renderProjector(finalView(), ui()).includes("<p>Nora"), "short names: the usual size");
  const long = FINALISTS.map((p, i) => ({ ...p, nickname: "Abcdefghijklmno" + i }));
  assert.ok(renderProjector(finalView({ players: long }), ui()).includes('<p class="long">Abcdefghijklmno2 · '));
  assert.match(CSS, /\.final-announce p\.long \{/);
  // Start the final now with up to 20: a very long list steps down once more.
  const twenty = Array.from({ length: 20 }, (_, i) => finPlayer(`g${i}`, "Abcdefghijklmn" + String(i).padStart(2, "0")));
  const many = finalView({ players: twenty, mode: { ...finalView().mode, seats: twenty.map((p) => p.id), current: "g0", finalists: twenty.map((p) => p.id) } });
  assert.ok(renderProjector(many, ui()).includes('<p class="long longer">Abcdefghijklmn00 · '));
  assert.match(CSS, /\.final-announce p\.longer \{/);
});

test("style.css: in the changeover THE FINAL sits on the bomb and the names wrap in the spotlight's row", () => {
  assert.match(CSS, /\.final-announce \{[^}]*width: 44cqw;/);
  assert.match(CSS, /\.final-announce \.tiles \{[^}]*position: absolute;[^}]*bottom: 100%;/);
});

test("the final's announcement shows only while the changeover holds the first turn", () => {
  assert.ok(!renderProjector(finalView({ startsInMs: undefined }), ui()).includes("final-announce"), "the turn has started");
  assert.ok(!renderProjector(finalView({ startsInMs: 0 }), ui()).includes("final-announce"));
  assert.ok(renderProjector(finalView({ paused: true }), ui()).includes("final-announce"), "a pause keeps it");
  // Sudden death's bell wait in the final is Sudden death's, not the final's.
  assert.ok(!renderProjector(finalView({ suddenDeath: true, startsInMs: 1830 }), ui()).includes("final-announce"));
  // Classic's game-start wait has no announcement.
  const plain = finalView({ startsInMs: 1320 });
  plain.mode = { seats: plain.mode.seats, current: "f1", lastWord: null };
  assert.ok(!renderProjector(plain, ui()).includes("final-announce"));
});

test("the final's announcement pops in from the moment's clock, and stands still without one", () => {
  const live = renderProjector(finalView(), ui({ finalAnnounce: 120 }));
  assert.match(live, /<div class="final-announce enter" style="animation-delay:-120ms" role="status">/);
  const late = renderProjector(finalView(), ui({ finalAnnounce: 2000 }));
  assert.match(late, /<div class="final-announce" role="status">/, "the pop-in is over");
  assert.match(renderProjector(finalView(), ui()), /<div class="final-announce" role="status">/, "after a refresh: no pop-in");
});

test("the final: THE FINAL tag where SUDDEN DEATH sits; Sudden death's tag replaces it", () => {
  const html = renderProjector(finalView({ startsInMs: undefined }), ui());
  assert.ok(html.includes('<div class="sd-tag final-tag">THE FINAL</div>'), "tag");
  assert.ok(!html.includes("SUDDEN DEATH"));
  const sd = renderProjector(finalView({ startsInMs: undefined, suddenDeath: true }), ui());
  assert.ok(sd.includes('<div class="sd-tag">SUDDEN DEATH</div>'));
  assert.ok(!sd.includes("final-tag"));
  // Classic and Random: no tag.
  const plain = finalView({ startsInMs: undefined });
  plain.mode = { seats: plain.mode.seats, current: "f1", lastWord: null };
  assert.ok(!renderProjector(plain, ui()).includes("final-tag"));
  assert.match(CSS, /\.final-tag \{/);
  assert.match(CSS, /\.final-announce \{/);
});

test("the final with more than 20 (Start the final now): the announcement goes on the bottom line", () => {
  const ps = Array.from({ length: 22 }, (_, i) => finPlayer("q" + i, i === 3 ? "<b>Q3</b>" : "Q" + i));
  const v = finalView({ players: ps });
  v.mode = { ...v.mode, seats: ps.map((p) => p.id), current: "q0", finalists: ps.map((p) => p.id) };
  const html = renderProjector(v, ui());
  const line = html.match(/<div class="p-examples big final-line" role="status">.*?<\/div>/)?.[0] ?? "";
  assert.ok(line.startsWith('<div class="p-examples big final-line" role="status"><span class="final-word">THE FINAL</span> Q0 · Q1 · Q2 · &lt;b&gt;Q3&lt;/b&gt; · Q4'), line);
  assert.ok(!html.includes("final-announce"), "not under the bomb: the inner ring is there");
  assert.ok(!renderProjector(finalView({ players: ps, mode: v.mode, startsInMs: undefined }), ui()).includes("final-line"));
});
