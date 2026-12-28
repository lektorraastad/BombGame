import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderPlayer, ruleHint, reasonText, renderPicker, wordTiles, bonusTiles, boxHearts as boxHeartsOf, PAST_WORDS } from "../../public/app/render-player.js";
import { AVATARS, avatarImg, trophyImg } from "../../public/app/avatars.js";
import { tiles, matchedTiles } from "../../public/app/tiles.js";
import { screenAngle } from "../../public/app/circle-geometry.js";
import { renderFinale } from "../../public/app/render-finale.js";

const CSS = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");

const players = [
  { id: "p1", nickname: "Mia", lives: 3, alive: true, connected: true, spectator: false },
  { id: "p2", nickname: "Jon", lives: 2, alive: true, connected: true, spectator: false },
];
function view(over: Record<string, unknown> = {}, me: Record<string, unknown> = {}): any {
  return {
    code: "ABCD", phase: "playing", paused: false, locked: false, players,
    prompt: { text: "an", type: "contains" },
    mode: { seats: ["p1", "p2"], current: "p1", lastWord: null },
    me: { nickname: "Mia", lives: 3, alive: true, score: 0, isOn: true, bonusLeft: [], canAnswerSilently: false, ...me },
    ...over,
  };
}
const ui = (over: Record<string, unknown> = {}): any => ({ countdownMs: 5000, status: "open", ...over });

test("render escapes nicknames and words", () => {
  const evil = "<img src=x onerror=alert(1)>";
  const lobby = renderPlayer(view({ phase: "lobby", prompt: null, mode: null, players: [{ ...players[0], nickname: evil }] }), ui());
  assert.ok(!lobby.includes("<img src=x"), "no raw tag");
  assert.ok(lobby.includes("&lt;img src=x onerror=alert(1)&gt;"));
  const playing = renderPlayer(
    view(
      {
        players: [{ ...players[0], lastWord: { word: evil, prompt: { text: "an", type: "contains" } } }, { ...players[1], nickname: evil }],
        mode: { seats: ["p1", "p2"], current: "p2", lastWord: null },
        typing: evil,
      },
      { isOn: false },
    ),
    ui(),
  );
  assert.ok(!playing.includes("<img src=x"));
  assert.ok(playing.includes("&lt;"));
  // The last word sits under the player's name on the circle, as tiles; the current player's typing
  // in the spotlight under the bomb.
  assert.ok(playing.includes(`<span class="last-word">${matchedTiles(evil, { text: "an", type: "contains" })}</span>`));
  assert.ok(playing.includes(`<div class="spotlight">${tiles(evil)}<span class="caret"></span></div>`));
  assert.ok(playing.includes("&lt;img src=x onerror=alert(1)&gt;'s turn"));
});

test("lobby lists names and credits-free waiting text", () => {
  const html = renderPlayer(view({ phase: "lobby", prompt: null, mode: null }), ui({ countdownMs: null }));
  assert.ok(html.includes("You're in! The game starts soon."));
  assert.ok(html.includes("Mia") && html.includes("Jon"));
});

test("You're next! shows only for the student who is next, not on their turn", () => {
  const seats = { mode: { seats: ["p1", "p2"], current: "p2", lastWord: null } };
  const next = renderPlayer(view(seats, { isOn: false, next: true }), ui());
  assert.ok(next.includes('<p class="next-up">You\'re next!</p>') || next.includes('<p class="next-up">You&#39;re next!</p>'));
  assert.ok(!renderPlayer(view(seats, { isOn: false }), ui()).includes("next-up"));
  assert.ok(!renderPlayer(view(seats, { isOn: false, next: false }), ui()).includes("next-up"));
  assert.ok(!renderPlayer(view(), ui()).includes("next-up"));
  assert.ok(!renderPlayer(view(seats, { isOn: true, next: true }), ui()).includes("next-up"));
});

test("my turn vs waiting vs ghost vs spectator states", () => {
  const mine = renderPlayer(view(), ui());
  assert.ok(mine.includes('<div class="p-ask">CONTAINS</div>'));
  assert.ok(mine.includes(`<div class="p-prompt">${tiles("AN")}</div>`));
  assert.ok(mine.includes("my-turn"));
  assert.ok(mine.includes("❤❤❤") || mine.includes("♥♥♥"));

  const starts = renderPlayer(view({ prompt: { text: "st", type: "starts" } }), ui());
  assert.ok(starts.includes("STARTS WITH"));
  const ends = renderPlayer(view({ prompt: { text: "ing", type: "ends" } }), ui());
  assert.ok(ends.includes("ENDS WITH"));

  const waiting = renderPlayer(view({ mode: { seats: ["p1", "p2"], current: "p2", lastWord: null } }, { isOn: false }), ui());
  assert.ok(!waiting.includes("my-turn"));
  assert.ok(waiting.includes("Wait for your turn"));
  assert.ok(!waiting.includes("answer silently"));
  const silent = renderPlayer(view({ mode: { seats: ["p1", "p2"], current: "p2", lastWord: null } }, { isOn: false, canAnswerSilently: true }), ui());
  assert.ok(silent.includes("You can answer silently for points"));
  assert.ok(!silent.includes("Wait for your turn"));
  assert.ok(waiting.includes("Jon's turn"));

  const ghost = renderPlayer(
    view({}, { alive: false, lives: 0, isOn: false, activity: { ghostPoints: 7, streak: 2, comebackAvailable: true, comebackOn: true, comebackStreak: 3 } }),
    ui(),
  );
  assert.ok(ghost.includes("You're a ghost: keep answering for ghost points"));
  assert.ok(ghost.includes("Ghost points <b>7</b>"));
  assert.ok(ghost.includes("Back in the game"));
  assert.ok(!waiting.includes("YOU'RE OUT"));

  const spectator = renderPlayer(
    view({ players: [{ ...players[0], spectator: true }, players[1]] }, { alive: false, isOn: false }),
    ui(),
  );
  assert.ok(spectator.includes("You'll join the next game. Watch the big screen for now."));
  assert.ok(!spectator.includes("YOU'RE OUT"));
});

test("everyone mode, paused, results and connection banner", () => {
  const every = renderPlayer(view({ mode: { round: 1, answered: [] } }, { isOn: false }), ui());
  assert.ok(every.includes("Everyone"));
  const paused = renderPlayer(view({ paused: true, phase: "paused" }), ui());
  assert.ok(paused.includes("Paused"));
  const results = renderPlayer(
    view({
      phase: "results", prompt: null,
      results: { winners: ["p2"], ghostRanking: [], longestWord: null, awards: [], words: [], step: "awards" },
    }),
    ui({ countdownMs: null }),
  );
  assert.ok(results.includes("Game over"));
  assert.ok(results.includes(tiles("Jon")), "the winner's name");
  const lost = renderPlayer(view(), ui({ status: "reconnecting" }));
  assert.ok(lost.includes("Reconnecting"));
  assert.ok(!renderPlayer(view(), ui()).includes("Reconnecting"));
});

test("last result shows plain English", () => {
  assert.ok(renderPlayer(view(), ui({ lastResult: { ok: true, kind: "turn" } })).includes("✓ +1 point"));
  const bad = renderPlayer(view(), ui({ lastResult: { ok: false, reason: "not-a-word" } }));
  assert.ok(bad.includes("✗ Not in our dictionary. Check the spelling"));
  const miss = renderPlayer(view(), ui({ lastResult: { ok: false, reason: "doesnt-match" } }));
  assert.ok(miss.includes("✗ Needs &quot;AN&quot;"), miss);
});

test("reasons are in plain English", () => {
  const engine = [
    "not-playing", "paused", "empty", "too-long", "bad-characters", "not-a-word",
    "doesnt-match", "used", "blocked", "not-your-turn",
  ];
  const hub = [
    "bad-message", "no-passcode-set", "wrong-passcode", "too-many-attempts", "server-full", "no-room",
    "not-host", "already-joined", "not-player", "locked", "full", "kicked", "name-length", "name-blocked",
    "not-found", "need-2-players", "no-prompts", "already-running", "unknown-mode", "game-running",
    "avatar-taken", "avatar-locked", "bad-avatar",
  ];
  for (const r of [...engine, ...hub, "something-new"]) {
    const t = reasonText(r);
    assert.ok(t.length > 3, r);
    assert.notEqual(t, r);
    assert.ok(!t.includes("-"), `${r} -> ${t} looks like a code`);
  }
  assert.equal(reasonText("not-your-turn"), "Not your turn yet");
  assert.equal(reasonText("no-room"), "No game with that code. Check the big screen");
});

const bomb = (over: Record<string, unknown> = {}): any =>
  ({ lit: true, arrow: null, countdownMs: 5000, fuse: null, explosion: null, ...over });

test("the bomb on the player screen is the circle's bomb, drawn from ui.bomb with the arrow", async () => {
  const html = renderPlayer(view(), ui({ bomb: bomb({ explosion: { elapsedMs: 100 }, arrow: { from: 0, to: 90, elapsedMs: 50 } }) }));
  assert.match(html, /data-bomb/);
  assert.match(html, /data-countdown>5</);
  assert.ok(html.includes("bomb-burst"), "the explosion from the motion tracker");
  assert.ok(html.includes("--from:0deg;--to:90deg;"), "the arrow swings to the current player");
  assert.equal(html.match(/data-bomb/g)?.length, 1, "one bomb, in the middle of the circle");
  const waiting = renderPlayer(view({ mode: { seats: ["p1", "p2"], current: "p2", lastWord: null } }, { isOn: false }), ui({ bomb: bomb() }));
  assert.match(waiting, /class="[^"]*\bflame\b/, "a lit bomb");
  // A hidden fuse: the bomb, but no number. The lobby has the emoji circle's bomb, with no number.
  const hidden = renderPlayer(view(), ui({ countdownMs: null, bomb: bomb({ countdownMs: null }) }));
  assert.match(hidden, /data-bomb/);
  assert.ok(!hidden.includes("data-countdown"));
  assert.ok(!renderPlayer(view({ phase: "lobby", prompt: null, mode: null }), ui({ countdownMs: null })).includes("data-countdown"));
  // Without ui.bomb, a still lit bomb with the number.
  const plain = renderPlayer(view(), ui());
  assert.match(plain, /data-bomb/);
  assert.match(plain, /data-countdown>5</);
  // Everyone at once: never an arrow, even if the tracker sends one.
  const every = renderPlayer(view({ mode: { round: 1, answered: [] } }, { isOn: false }), ui({ bomb: bomb({ arrow: { from: 0, to: 90, elapsedMs: 700 } }) }));
  assert.ok(!every.includes("bomb-arrow"));
  const mod: Record<string, unknown> = await import("../../public/app/render-player.js");
  assert.equal("BOMB_SVG" in mod, false, "the old bomb drawing is gone");
});

test("the student's arrow follows the circle's real shape from ui.ringAspect", () => {
  const three = [...players, { id: "p3", nickname: "Ola", lives: 3, alive: true, connected: true, spectator: false }];
  const v = view({ players: three, mode: { seats: ["p1", "p2", "p3"], current: "p2", lastWord: null } }, { isOn: false });
  const b = bomb({ arrow: { from: 0, to: 120, elapsedMs: 700 } });
  const html = renderPlayer(v, ui({ bomb: b, ringAspect: 1.96 }));
  assert.ok(html.includes(`--to:${Math.round(screenAngle(120, 1.96) * 10) / 10}deg"`), html.match(/--to:[^"]*/)?.[0]);
  assert.ok(renderPlayer(v, ui({ bomb: b })).includes('--to:120deg"'), "no aspect: as given");
  assert.ok(renderPlayer(v, ui({ bomb: b, ringAspect: Number.NaN })).includes('--to:120deg"'), "junk aspect: as given");
});

// ---- the emoji page's messages (the page itself is in render-lobby.test.ts) ----

test("the lobby list shows each player's emoji, and the picker's answer shows in the result line", () => {
  const withAvatars = [{ ...players[0], avatar: 5 }, { ...players[1], avatar: 7 }];
  const lobbyView = () => view({ phase: "lobby", prompt: null, mode: null, players: withAvatars }, { id: "p1", avatar: 5 });
  const lobby = renderPlayer(lobbyView(), ui({ countdownMs: null }));
  const names = lobby.match(/<ul class="names">.*?<\/ul>/s)?.[0] ?? "";
  assert.ok(names.includes(`alt="${AVATARS[7].label}"`), "the other player's emoji");
  const taken = renderPlayer(lobbyView(), ui({ countdownMs: null, lastResult: { ok: false, reason: "avatar-taken" } }));
  assert.ok(taken.includes("✗ Taken, pick another"));
  const done = renderPlayer(lobbyView(), ui({ countdownMs: null, lastResult: { ok: true, kind: "avatar" } }));
  assert.ok(!done.includes("+1"), "picking an emoji scores nothing");
  assert.equal(reasonText("avatar-taken"), "Taken, pick another");
  assert.equal(reasonText("avatar-locked"), "You can change your emoji in the lobby");
  assert.equal(reasonText("bad-avatar"), "Something went wrong. Try again");
});

test("renderPicker is still exported from render-player", () => {
  assert.equal(typeof renderPicker, "function");
});

// ---- the student screens: the circle, the tile text box, the corner, the results ----

const withIds = [
  { ...players[0], avatar: 5 },
  { ...players[1], avatar: 7 },
];
const onTurn = () => view({ players: withIds }, { id: "p1", avatar: 5, score: 4 });
const waitingView = (over: Record<string, unknown> = {}, me: Record<string, unknown> = {}) =>
  view({ players: withIds, mode: { seats: ["p1", "p2"], current: "p2", lastWord: null }, ...over }, { id: "p1", avatar: 5, isOn: false, ...me });
const ghostView = () =>
  view(
    { players: [{ ...withIds[0], alive: false, lives: 0 }, withIds[1]], mode: { seats: ["p1", "p2"], current: "p2", lastWord: null } },
    { id: "p1", avatar: 5, alive: false, lives: 0, isOn: false, activity: { ghostPoints: 2, streak: 0, comebackAvailable: false, comebackOn: true, comebackStreak: 3 } },
  );
const everyoneView = () => view({ players: withIds, mode: { round: 2, answered: [] } }, { id: "p1", avatar: 5, isOn: false });

/** The <main> element's opening tag. */
const mainTag = (html: string) => html.match(/<main class="[^"]*"[^>]*>/)?.[0] ?? "";

test("every playing screen has the compact circle, with the prompt on its bomb", () => {
  const screens: [string, string][] = [
    ["turn-on", renderPlayer(onTurn(), ui())],
    ["waiting", renderPlayer(waitingView(), ui())],
    ["waiting", renderPlayer(everyoneView(), ui())],
    ["ghost", renderPlayer(ghostView(), ui())],
  ];
  for (const [cls, html] of screens) {
    assert.match(mainTag(html), new RegExp(`class="${cls}\\b`), cls);
    assert.equal(html.match(/<div class="circle compact">/g)?.length, 1, cls);
    const face = html.slice(html.indexOf('<div class="bomb-face">'));
    assert.ok(face.indexOf('<div class="p-ask">CONTAINS</div>') >= 0 && face.indexOf(tiles("AN")) >= 0, `${cls}: the prompt on the bomb`);
    // Everyone is seated, with their emoji.
    assert.ok(html.includes(avatarImg(5)) && html.includes(avatarImg(7)), cls);
  }
  // The lobby, the results and the watching screens have no circle.
  assert.ok(!renderPlayer(view({ phase: "lobby", prompt: null, mode: null }), ui({ countdownMs: null })).includes('class="circle'));
  const out = renderPlayer(view({}, { alive: false, lives: 0, isOn: false }), ui());
  assert.match(mainTag(out), /class="out"/);
  assert.equal(out.match(/<div class="circle compact">/g)?.length, 1);
});

test("the circle comes first, then the status line, the text box, the result line and the letters", () => {
  const html = renderPlayer(view({ players: withIds }, { id: "p1", bonusLeft: ["x", "z"] }), ui({ lastResult: { ok: false, reason: "used" } }));
  const at = (s: string) => {
    const i = html.indexOf(s);
    assert.ok(i >= 0, s);
    return i;
  };
  const order = [at('<div class="circle compact">'), at("YOUR TURN!"), at('id="word-tiles"'), at('id="word"'), at("✗ Already used"), at('<div class="letters">')];
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(!html.includes("Type a word that"), "the prompt type is on the bomb now");
});

test("Classic with a current player who is not in the list shows an empty turn line, not 'Everyone answers'", () => {
  const html = renderPlayer(waitingView({ mode: { seats: ["p1", "p9"], current: "p9", lastWord: null } }), ui());
  assert.ok(!html.includes("Everyone answers"));
  assert.ok(html.includes('<div class="yourturn"></div>'));
});

test("the status lines keep their wording", () => {
  assert.match(renderPlayer(onTurn(), ui()), /<div class="yourturn">YOUR TURN!<\/div>/);
  const waiting = renderPlayer(waitingView(), ui());
  assert.match(waiting, /<div class="yourturn turnline"><img[^>]*><span>Jon(&#39;|')s turn<\/span><\/div>/);
  assert.ok(waiting.includes("Wait for your turn"));
  assert.ok(renderPlayer(waitingView({}, { canAnswerSilently: true }), ui()).includes("You can answer silently for points"));
  assert.match(renderPlayer(everyoneView(), ui()), /<div class="yourturn">Everyone answers<\/div>/);
  assert.ok(!/<img/.test(renderPlayer(everyoneView(), ui()).match(/<div class="yourturn">.*?<\/div>/s)?.[0] ?? "<img"));
  const ghost = renderPlayer(ghostView(), ui());
  // Batch 11: whose turn it is, as while waiting, and what a ghost does; the GHOST tab says the rest.
  assert.match(ghost, /<div class="status"><div class="yourturn turnline"><img[^>]*><span>Jon(&#39;|')s turn<\/span><\/div><p class="hint ghost-say">You(&#39;|')re a ghost: keep answering for ghost points<\/p><\/div>/);
  assert.ok(ghost.includes('<span class="score">Ghost points <b>2</b></span>'));
  assert.ok(!ghost.includes("Comebacks closed") && !ghost.includes("back-meter"));
});

const ghostWith = (activity: Record<string, unknown>) =>
  renderPlayer(view({ players: withIds }, { id: "p1", alive: false, lives: 0, isOn: false, activity: { ghostPoints: 0, comebackAvailable: true, comebackOn: true, ...activity } }), ui());

test("batch 11: the ghost's back meter: Back in the game, the streak ticked off, then a heart", () => {
  const meter = (html: string) => html.match(/<div class="back-meter">.*?<\/div>/s)?.[0] ?? "";
  const g0 = meter(ghostWith({ streak: 0, comebackStreak: 3 }));
  assert.ok(g0.startsWith('<div class="back-meter">Back in the game<span class="icons">'), g0);
  assert.equal((g0.match(/<span class="c"><\/span>/g) ?? []).length, 3);
  assert.ok(g0.includes('<svg class="hrt"'));
  const g2 = meter(ghostWith({ streak: 2, comebackStreak: 3 }));
  assert.equal((g2.match(/<span class="c on"><\/span>/g) ?? []).length, 2);
  assert.equal((g2.match(/<span class="c"><\/span>/g) ?? []).length, 1);
  // At or past the goal (the moment of a comeback): all ticked.
  assert.equal((meter(ghostWith({ streak: 5, comebackStreak: 3 })).match(/class="c on"/g) ?? []).length, 3);
  // Junk numbers are safe: not numbers count as 0, and the circles stop at 10.
  const junk = ghostWith({ streak: "x", comebackStreak: 5000, ghostPoints: "<b>" });
  assert.equal(meter(junk).match(/class="c[ "]/g)?.length, 10);
  assert.ok(junk.includes("Ghost points <b>0</b>"));
  assert.ok(!ghostWith({ streak: null, comebackStreak: undefined }).includes("back-meter"));
});

test("the out screen: the live circle and two lines, with no text box and no result", () => {
  const html = renderPlayer(view({ players: withIds }, { id: "p1", alive: false, lives: 0, isOn: false, score: 4 }), ui({ lastResult: { ok: true } }));
  assert.match(mainTag(html), /class="out"/);
  assert.ok(html.includes('class="circle compact"'));
  assert.ok(html.includes("<h1>You're out</h1>") && html.includes("<p>Watch the rest of the game. You'll be back in the next one.</p>"));
  assert.ok(html.includes('<div class="corner"><span class="score">Score <b>4</b></span></div>'));
  assert.ok(!html.includes('id="word"') && !html.includes('class="result'));
});

test("the waiting screen shows the current player's typing in the spotlight, not on their seat", () => {
  const html = renderPlayer(waitingView({ typing: "ban" }), ui());
  const seat = html.match(/<div class="seat on[^"]*"[^>]*>.*?<\/div>(?=<div class="(?:seat|circle-centre))/s)?.[0] ?? "";
  assert.ok(seat.includes(">Jon<"), "Jon's seat is the current one");
  assert.ok(!seat.includes('class="typing"'), seat);
  assert.ok(html.includes(`<div class="spotlight">${tiles("ban")}<span class="caret"></span></div>`));
});

test("the corner shows only the score (batch 11: the hearts are in the text box); nobody else's score is shown", () => {
  const html = renderPlayer(onTurn(), ui());
  const corner = html.match(/<div class="corner">.*?<\/div>/s)?.[0] ?? "";
  assert.equal(corner, '<div class="corner"><span class="score">Score <b>4</b></span></div>');
  assert.equal(html.match(/Score </g)?.length, 1);
  // The corner comes before the circle, so it sits at the top.
  assert.ok(html.indexOf('<div class="corner">') < html.indexOf('<div class="circle compact">'));
  const waiting = renderPlayer(waitingView({}, { lives: 2, score: 9 }), ui());
  assert.ok(waiting.includes('<div class="corner"><span class="score">Score <b>9</b></span></div>'));
  // A ghost has no hearts left: the corner shows the ghost points in place of the frozen score.
  const ghost = renderPlayer(ghostView(), ui());
  assert.ok(ghost.includes('<div class="corner"><span class="score">Ghost points <b>2</b></span></div>'));
});

/** The hearts in the text box, as [filled, empty] counts, or null when there are none. */
function boxHearts(html: string): [number, number] | null {
  const h = html.match(/<span class="box-hearts"[^>]*>(.*?)<\/span>(?=<div id="word-tiles")/s)?.[1];
  if (h === undefined) return null;
  return [(h.match(/<svg class="hrt"/g) ?? []).length, (h.match(/<svg class="hrt empty"/g) ?? []).length];
}

test("batch 11: the student's hearts sit inside the text box, on the left, on the turn and while waiting", () => {
  const turn = renderPlayer(onTurn(), ui());
  assert.deepEqual(boxHearts(turn), [3, 0]);
  assert.ok(/<div class="wordbox has-hearts" style="--hearts:3"><span class="box-hearts" data-swap aria-label="3 of 3 lives">/.test(turn), turn);
  const waiting = renderPlayer(waitingView({}, { lives: 2 }), ui({ maxLives: 3 }));
  assert.deepEqual(boxHearts(waiting), [2, 1]);
  assert.ok(waiting.includes('aria-label="2 of 3 lives"'));
  // The drawn heart, not a typed one.
  assert.ok(turn.includes('<svg class="hrt" viewBox="0 0 24 22" aria-hidden="true"><path d="M12 20.5 3.4 12.2C1 9.8 1 6 3.4 3.7a5.6 5.6 0 0 1 8 0l.6.6.6-.6a5.6 5.6 0 0 1 8 7.9Z"/></svg>'));
  // A ghost has none.
  assert.equal(boxHearts(renderPlayer(ghostView(), ui())), null);
});

test("batch 11: on the last heart the box gets the last-heart look and Last heart! sits just above it", () => {
  const html = renderPlayer(waitingView({}, { lives: 1 }), ui({ maxLives: 3 }));
  assert.deepEqual(boxHearts(html), [1, 2]);
  assert.ok(html.includes('<div class="last-heart-label">Last heart!</div><div class="wordbox has-hearts last-heart"'), html);
  const two = renderPlayer(waitingView({}, { lives: 2 }), ui({ maxLives: 3 }));
  assert.ok(!two.includes("Last heart!") && !two.includes("last-heart"));
});

test("the last heart beats on the clock (data-clock 1400), never during a comeback or a bonus heart", () => {
  const CLOCK = 'class="hrt" data-clock="1400"';
  const one = renderPlayer(waitingView({}, { lives: 1 }), ui({ maxLives: 3 }));
  assert.equal(one.split(CLOCK).length - 1, 1, "the one filled heart");
  assert.ok(renderPlayer(view({ players: withIds }, { id: "p1", avatar: 5, score: 4, lives: 1 }), ui({ maxLives: 3 })).includes(CLOCK), "on the student's turn too");
  assert.ok(!renderPlayer(waitingView({}, { lives: 2 }), ui({ maxLives: 3 })).includes("data-clock"), "two lives: no clock");
  assert.ok(!renderPlayer(waitingView({}, { lives: 1, alive: true }), ui({ comeback: 500, maxLives: 3 })).includes(CLOCK), "the comeback's heart keeps its own delay");
  assert.ok(!boxHeartsOf(1, 3, null, 100, true).html.includes("data-clock"), "a heart popping in keeps its own animation");
  assert.ok(!boxHeartsOf(1, 3, null, null).html.includes("data-clock"), "beat is off by default");
  assert.ok(boxHeartsOf(1, 3, null, null, true).html.includes(CLOCK));
  const css = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");
  assert.match(css, /\.wordbox\.last-heart \.box-hearts \.hrt:not\(\.empty\) \{ animation: last-beat 1\.4s /, "1400 ms is the beat's 1.4s");
});

test("batch 11: junk lives draw 0 to 10 hearts", () => {
  for (const [lives, max] of [["x", 3], [-5, 3], [1e9, 3], [2, "y"], [2, 1e9]] as const) {
    const html = renderPlayer(waitingView({}, { lives }), ui({ maxLives: max }));
    const h = boxHearts(html);
    assert.ok(h === null || (h[0] + h[1] >= 0 && h[0] + h[1] <= 10), `${lives}/${max}: ${h}`);
  }
});

test("the text box is still the same input, with a tile mirror behind it", () => {
  for (const [html, mine, placeholder] of [[renderPlayer(onTurn(), ui()), true, "A word with AN…"], [renderPlayer(waitingView(), ui()), false, "Wait for your turn"], [renderPlayer(ghostView(), ui()), false, "A word with AN…"]] as const) {
    const box = html.match(/<div class="wordbox[^"]*"[^>]*>.*?<\/div><input[^>]*><\/div>/s)?.[0] ?? "";
    assert.ok(/^<div class="wordbox[^"]*"[^>]*>(<span class="box-hearts".*?<\/span>)?<div id="word-tiles" class="word-tiles" aria-hidden="true"><\/div><input id="word"/s.test(box), box);
    const input = html.match(/<input id="word"[^>]*>/)?.[0] ?? "";
    for (const attr of ['type="text"', 'autocomplete="off"', 'autocapitalize="off"', 'autocorrect="off"', 'spellcheck="false"', 'maxlength="40"', `placeholder="${placeholder}"`, 'aria-label="Your word"']) {
      assert.ok(input.includes(attr), attr);
    }
    assert.equal(/class="word my-turn"/.test(input), mine);
    assert.equal(/class="word (calm|ghost)"/.test(input), !mine);
  }
});

test("wordTiles: the typed letters as tiles with the caret where the cursor is, escaped and whole", () => {
  assert.equal(wordTiles("", 0), '<span class="caret"></span>');
  assert.equal(wordTiles("sing", 4), `${tiles("sing")}<span class="caret"></span>`);
  assert.equal(wordTiles("sing", 2), `${tiles("si")}<span class="caret"></span>${tiles("ng")}`);
  // Junk caret positions: at the end.
  for (const bad of [-1, 99, Number.NaN, 1.5]) assert.equal(wordTiles("ab", bad), `${tiles("ab")}<span class="caret"></span>`, String(bad));
  const evil = wordTiles("<b>&", 3);
  assert.ok(!evil.includes("<b>") && evil.includes("&lt;") && evil.includes("&amp;"));
  // The caret index is in UTF-16 units (as an input's selectionStart); a letter is never split.
  const emoji = wordTiles("a😀b", 3);
  assert.equal(emoji, `${tiles("a😀")}<span class="caret"></span>${tiles("b")}`);
  assert.equal(wordTiles("a😀b", 2), `${tiles("a😀")}<span class="caret"></span>${tiles("b")}`, "inside a pair: after it");
  assert.equal(wordTiles("æøå", 1), `${tiles("æ")}<span class="caret"></span>${tiles("øå")}`);
});

test("results on a student screen: the projector's podium and the Your game card, no score or class ranking", () => {
  const r = { winners: ["p2"], ghostRanking: [{ id: "p3", nickname: "<b>Zed</b>", avatar: 3 }], longestWord: { nickname: "Jon", avatar: 7, word: "banana" }, awards: [], words: ["banana"], step: "awards" };
  const summary = { turnWords: 1, silentWords: 0, ghostWords: 0, longest: "apple", rarest: null, awards: [] };
  const html = renderPlayer(view({ phase: "results", prompt: null, players: withIds, results: r }, { id: "p1", score: 6, summary }), ui({ countdownMs: null }));
  assert.match(mainTag(html), /class="results"/);
  assert.ok(html.includes(trophyImg()));
  assert.ok(html.includes(`<div class="p-winner">${avatarImg(7, "big")}${tiles("Jon")}</div>`));
  assert.ok(!html.includes("Longest word:") && !html.includes("Best ghosts"), "the class's longest word and ghosts are on the projector's cards");
  assert.ok(!/score|point/i.test(html), "the card replaces the score");
  assert.ok(html.includes('class="r-two your-game"'));
  assert.ok(!html.includes("You won"));
  assert.ok(html.includes("Game over. Waiting for the next game…"));
  assert.ok(!html.includes("data-bomb") && !html.includes('class="circle'));
  const won = renderPlayer(view({ phase: "results", prompt: null, players: withIds, results: r }, { id: "p2", nickname: "Jon" }), ui({ countdownMs: null }));
  assert.ok(won.includes("You won!"));
  const none = renderPlayer(view({ phase: "results", prompt: null, players: withIds, results: { winners: [], ghostRanking: [], longestWord: null } }, { id: "p1" }), ui({ countdownMs: null }));
  assert.ok(none.includes("No winner this time"));
});

test("style.css: the student circle is an oval filling the space, sized by its height; the text box text is see-through over its tiles", () => {
  const rule = (sel: string) => CSS.match(new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(rule(".arena"), /container-type:\s*size/);
  // As wide as the space allows (up to about 2:1) and as tall, but never taller than wide: the page
  // measures its shape (ui.ringAspect) so the arrow still points at the seat, as on the projector.
  const circle = rule(".arena .circle");
  assert.match(circle, /aspect-ratio:\s*auto/);
  assert.match(circle, /width:\s*min\(100cqw, 210cqh\)/);
  assert.match(circle, /height:\s*min\(100cqh, 100cqw\)/);
  assert.match(circle, /container-type:\s*size/);
  assert.doesNotMatch(circle, /--circle-size/);
  // Inside it, sizes are shares of its height (cqh), so wider never means bigger than it can hold.
  const sizes = [...CSS.matchAll(/\n(\.arena [^{]*|\.circle\.compact[^{]*)\{([^}]*)\}/g)].filter((m) => /--(seat|bomb)-size/.test(m[2]));
  assert.ok(sizes.length >= 3, "student seat and bomb sizes");
  for (const [, sel, body] of sizes) assert.doesNotMatch(body, /--(seat|bomb)-size:[^;]*cqw/, sel);
  assert.match(rule("#word"), /color:\s*transparent/);
  assert.match(rule("#word"), /caret-color:\s*transparent/);
  assert.match(rule(".word-tiles"), /pointer-events:\s*none/);
});

test("style.css: on the student circle a last word or live typing is one row of tiles, never split mid-word", () => {
  const rule = (sel: string) => {
    const css = CSS.replace(/\/\*[\s\S]*?\*\//g, "");
    const m = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter((x) => x[1].split(",").map((s) => s.trim()).includes(sel));
    return m.map((x) => x[2]).join(";");
  };
  assert.match(rule(".circle.compact .seat"), /max-width:\s*none/);
  assert.match(rule(".circle.compact .seat .last-word"), /max-width:\s*none/);
  assert.match(rule(".circle.compact .seat .last-word .tiles"), /flex-wrap:\s*nowrap/);
  assert.match(rule(".circle.compact .seat .last-word .tiles"), /max-width:\s*none/);
  // More than 20 seats (two rings) on a laptop: last words are left to the projector, so the seats
  // don't run into each other. Live typing still shows.
  assert.match(rule(".circle.compact .seat.small .last-word"), /display:\s*none/);
  assert.doesNotMatch(CSS, /\.circle\.compact \.seat\.small \.typing[^{]*\{[^}]*display:\s*none/);
  // Live typing, on every circle: the current player's word never splits either.
  assert.match(rule(".circle .seat .typing"), /flex-wrap:\s*nowrap/);
  assert.doesNotMatch(rule(".circle .seat .typing"), /flex-wrap:\s*wrap/);
  assert.match(rule(".circle .seat .typing .tiles"), /flex-wrap:\s*nowrap/);
  assert.match(rule(".circle .seat .typing .tiles"), /max-width:\s*none/);
});

test("the top bar shows the small logo next to the name", () => {
  const html = renderPlayer(view(), ui());
  const top = html.slice(html.indexOf('<header class="top">'), html.indexOf("</header>"));
  assert.ok(top.includes("logo-small"));
  assert.ok(top.indexOf("logo-small") < top.indexOf("Mia"));
});

test("the top bar's name carries the name's length class, so a long name shrinks onto one line", () => {
  const short = renderPlayer(view(), ui());
  assert.ok(short.includes('<span class="who name">Mia</span>'), short);
  const long = renderPlayer(view({}, { nickname: "Kristian Johnsen" }), ui());
  assert.ok(long.includes('<span class="who name long-3">Kristian Johnsen</span>'), long);
});

test("style.css: the top bar's name and the lobby's plate stay on one line, shrink by length and are cut last", () => {
  const rule = (sel: string) => CSS.match(new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
  for (const sel of [".top .who", ".you-plate"]) {
    for (const v of [/white-space:\s*nowrap/, /overflow:\s*hidden/, /text-overflow:\s*ellipsis/]) assert.match(rule(sel), v, sel);
    assert.doesNotMatch(rule(sel), /overflow-wrap/, sel);
    assert.match(rule(`${sel}.long-1`), /font-size:[^;]*0\.9(?!\d)/, sel);
    assert.match(rule(`${sel}.long-2`), /font-size:[^;]*0\.8(?!\d)/, sel);
    assert.match(rule(`${sel}.long-3`), /font-size:[^;]*0\.7(?!\d)/, sel);
  }
});

// ---- the moments on a student screen ----

test("the laptop's circle draws the same moments", () => {
  const ps = [
    { ...players[0], lastWord: { word: "banana", prompt: { text: "an", type: "contains" } } },
    players[1],
  ];
  const html = renderPlayer(view({ players: ps, mode: { seats: ["p1", "p2"], current: "p2" } }, { isOn: false }), ui({
    word: { pid: "p1", word: "banana", prompt: { text: "an", type: "contains" }, fromSpotlight: true, elapsedMs: 30 },
    refused: { pid: "p2", elapsedMs: 30 },
    hearts: new Map([["p2", 30]]),
    examples: ["band"],
  }));
  assert.ok(html.includes('class="fly-word"') && html.includes("name shake") && html.includes('class="crack"'));
  assert.ok(html.includes('<div class="spot-examples" '));
  // Nothing extra without them (the page passes null while the examples aren't shown).
  const plain = renderPlayer(view({ players: ps, examples: ["band"] }), ui({ examples: null }));
  assert.ok(!/fly-word|shake|crack|spot-examples/.test(plain));
});

test("the win burst on the laptop's results, only while win() runs", () => {
  const r = { winners: ["p2"], ghostRanking: [], longestWord: null };
  const v = view({ phase: "results", prompt: null, players: withIds, results: r }, { id: "p1" });
  const html = renderPlayer(v, ui({ countdownMs: null, win: { pids: ["p2"], elapsedMs: 200 } }));
  assert.equal((html.match(/class="burst-tile"/g) ?? []).length, 16);
  assert.ok(html.includes('<div class="p-winner winning" style="animation-delay:-200ms">'));
  const after = renderPlayer(v, ui({ countdownMs: null, win: null }));
  assert.ok(!after.includes("win-burst") && !after.includes("winning"));
  const none = renderPlayer(view({ phase: "results", prompt: null, players: withIds, results: { winners: [], ghostRanking: [], longestWord: null } }, { id: "p1" }), ui({ countdownMs: null, win: { pids: [], elapsedMs: 0 } }));
  assert.ok(!none.includes("win-burst"));
});

const SUMMARY = { turnWords: 9, silentWords: 5, ghostWords: 0, longest: "organized", rarest: "earthquake", awards: ["mostWords"] };
const resultsOf = (winners: string[], me: Record<string, unknown> = {}, step = "awards") => view(
  {
    phase: "results", prompt: null,
    players: [{ ...players[0], avatar: 2 }, { ...players[1], avatar: 6 }],
    results: { winners, ghostRanking: [], longestWord: null, awards: [{ kind: "longest", players: [{ id: "p2", nickname: "Jon", avatar: 6 }], word: "comfortable" }], words: ["comfortable"], step },
  },
  { id: "p1", summary: SUMMARY, score: 77, ...me },
);

test("the laptop results show the winner and the student's own Your game card, on both steps", () => {
  for (const step of ["awards", "words"]) {
    const html = renderPlayer(resultsOf(["p2"], {}, step), ui({ countdownMs: null }));
    assert.ok(html.includes(`<div class="p-winner">${avatarImg(6, "big")}${tiles("Jon")}</div>`), "the winner's emoji and name");
    assert.ok(html.includes('class="r-two your-game"'));
    assert.ok(html.includes("<b>14</b><span>words played</span>"));
    assert.ok(!/class="r-card[ "]/.test(html) && !html.includes("r-wall"), "the cards and the wall are the projector's");
    assert.ok(!html.includes("comfortable"), "not the class's awards");
  }
  const won = renderPlayer(resultsOf(["p1"]), ui({ countdownMs: null }));
  assert.ok(won.includes("You won!"));
});

const band = (html: string) => html.match(/<section class="r-two win"><h2 class="r-band">(.*?)<\/h2>/s)?.[1] ?? "";

test("the winner's card: Winner and the trophy, Winners for two, Game over for none; You won! only for a winner", () => {
  const one = renderPlayer(resultsOf(["p2"]), ui({ countdownMs: null }));
  assert.equal(band(one), `${trophyImg()}Winner`);
  assert.ok(one.includes('<main class="results"><div class="r-cards"><section class="r-two win">'));
  assert.ok(one.includes('<div class="p-podium" style="--n:3">'), "--n is the winner's letters, for the one-row name");
  assert.ok(!one.includes("You won!"));
  assert.ok(renderPlayer(resultsOf(["p1"]), ui({ countdownMs: null })).includes('<p class="youwon">You won!</p>'));
  const two = renderPlayer(resultsOf(["p1", "p2"]), ui({ countdownMs: null }));
  assert.equal(band(two), `${trophyImg()}Winners`);
  assert.ok(two.includes(tiles("Mia")) && two.includes(tiles("Jon")));
  const none = renderPlayer(resultsOf([]), ui({ countdownMs: null }));
  assert.equal(band(none), "Game over");
  assert.ok(none.includes("No winner this time") && !none.includes("You won!"));
});

test("the laptop's band escapes the nickname, and a 16-letter winner's name is whole", () => {
  const evil = renderPlayer(resultsOf(["p2"], { nickname: "<b>x</b>" }), ui({ countdownMs: null }));
  assert.ok(!evil.includes("<b>x</b>") && evil.includes('<span class="r-plate">&lt;b&gt;x&lt;/b&gt;</span>'));
  const v = resultsOf(["p2"]);
  v.players = v.players.map((p: any) => (p.id === "p2" ? { ...p, nickname: "Abcdefghijklmnop" } : p));
  const long = renderPlayer(v, ui({ countdownMs: null }));
  assert.ok(long.includes(tiles("Abcdefghijklmnop")));
});

test("the laptop says Winners or No winner this time", () => {
  const shared = renderPlayer(resultsOf(["p1", "p2"]), ui({ countdownMs: null }));
  assert.ok(!shared.includes("Shared win"));
  assert.ok(shared.includes(tiles("Mia")) && shared.includes(tiles("Jon")));
  const none = renderPlayer(resultsOf([]), ui({ countdownMs: null }));
  assert.ok(none.includes("No winner this time"));
  assert.ok(!none.includes("Shared win"));
});

test("the laptop results keep the win moment", () => {
  const html = renderPlayer(resultsOf(["p2"]), ui({ countdownMs: null, win: { pids: ["p2"], elapsedMs: 200 } }));
  assert.ok(html.includes("p-winner winning") && html.includes("win-burst"));
});

test("the turn line shows the current player's emoji before the name, escaped and not cut", () => {
  const html = renderPlayer(waitingView(), ui());
  const line = html.match(/<div class="yourturn turnline">.*?<\/div>/s)?.[0] ?? "";
  assert.ok(line.startsWith('<div class="yourturn turnline"><img'), line);
  assert.ok(line.indexOf("<img") < line.indexOf("Jon"));
  const evil = renderPlayer(view({ players: withIds.map((p: any) => (p.id === "p2" ? { ...p, nickname: "<b>x</b>" } : p)), mode: { seats: ["p1", "p2"], current: "p2", lastWord: null } }, { isOn: false }), ui());
  assert.ok(!evil.includes("<b>x</b>") && evil.includes("&lt;b&gt;x&lt;/b&gt;"));
  const long = renderPlayer(view({ players: withIds.map((p: any) => (p.id === "p2" ? { ...p, nickname: "Abcdefghijklmnop" } : p)), mode: { seats: ["p1", "p2"], current: "p2", lastWord: null } }, { isOn: false }), ui());
  assert.ok(long.includes("<span>Abcdefghijklmnop&#39;s turn</span>") || long.includes("<span>Abcdefghijklmnop's turn</span>"));
});

test("bonusTiles: used letters are 'lt got', letters still needed 'lt', in the setting's order, upper case", () => {
  assert.equal(bonusTiles(["a", "b", "c"], []), "");
  const h = bonusTiles(["a", "b", "c"], ["b"]);
  assert.ok(h.startsWith('<div class="letters"><span class="letters-k">Use every letter for an extra <span class="heart">❤</span></span><span class="letters-v">'), h);
  assert.ok(h.includes('<span class="letters-v"><span class="lt got">A</span><span class="lt">B</span><span class="lt got">C</span></span></div>'), h);
  assert.equal(bonusTiles(undefined as any, ["x"]).match(/<span class="lt">X<\/span>/g)?.length, 1);
  assert.ok(!bonusTiles(["<"], ["<"]).includes("<span class=\"lt\"><<"));
});

test("the playing screens: letters only while some are left; no bonusLetters does not throw", () => {
  assert.ok(!renderPlayer(onTurn(), ui()).includes('class="letters"'));
  const h = renderPlayer(view({ players: withIds }, { id: "p1", bonusLeft: ["b"] }), ui());
  assert.equal(h.match(/<span class="lt">B<\/span>/g)?.length, 1);
  const g = renderPlayer(view({ players: withIds }, { id: "p1", bonusLeft: ["b"], bonusLetters: ["a", "b"] }), ui());
  assert.ok(g.includes('<span class="lt got">A</span><span class="lt">B</span>'));
});

// ---- the finale on the laptop (batch 8) ----

const placed = (winners: string[], places: { id: string, place: number }[], me: Record<string, unknown> = {}) => {
  const v = resultsOf(winners, me);
  v.results.places = places;
  return v;
};

test("laptop results with places: finale beside Your game", () => {
  const v = placed(["p2"], [{ id: "p2", place: 1 }, { id: "p1", place: 2 }]);
  const html = renderPlayer(v, ui({ countdownMs: null, finale: { elapsedMs: 1200 }, ringAspect: 1.4 }));
  const ring = renderFinale(v, { elapsedMs: 1200, compact: true, aspect: 1.4, meId: "p1" });
  assert.ok(html.includes(`<main class="results"><div class="r-cards"><section class="r-two r-finale">${ring}</section>`), "the finale, then the card");
  assert.ok(ring.startsWith('<div class="circle finale compact">'));
  assert.ok(html.includes('class="r-two your-game"'));
  assert.ok(!html.includes('class="r-two win"') && !html.includes(trophyImg()) && !html.includes("p-podium"), "no winner's card");
  assert.ok(html.includes("Game over. Waiting for the next game…"));
  assert.ok(!html.includes("You won!"));
  // Without the finale's clock (after it ends, or after a reload): the end picture.
  const end = renderPlayer(v, ui({ countdownMs: null, finale: null, ringAspect: 1.4 }));
  assert.ok(end.includes(renderFinale(v, { elapsedMs: null, compact: true, aspect: 1.4, meId: "p1" })));
  // The winner's own laptop says so under the circle.
  const won = renderPlayer(placed(["p1"], [{ id: "p1", place: 1 }, { id: "p2", place: 2 }]), ui({ countdownMs: null }));
  assert.ok(won.includes('</div><p class="youwon">You won!</p></section>'));
});

test("laptop finale: own seat marked", () => {
  const html = renderPlayer(placed(["p2"], [{ id: "p2", place: 1 }]), ui({ countdownMs: null }));
  const seats = html.match(/<div class="seat[^"]*"/g) ?? [];
  assert.equal(seats.length, 2);
  assert.equal(seats.filter((s) => / me"$| me /.test(s)).length, 1, "only the student's own seat");
  assert.ok(seats[0].includes(" me"), "Mia's seat (p1) is first");
});

test("laptop finale: no winner keeps today's card", () => {
  const html = renderPlayer(placed([], []), ui({ countdownMs: null, finale: { elapsedMs: 100 } }));
  assert.ok(html.includes('<section class="r-two win">') && html.includes("No winner this time"));
  assert.ok(!html.includes("finale"));
});

test("style.css: the laptop's finale is a bare circle beside the card, stacked under 1100px", () => {
  assert.match(CSS, /\n\.r-two\.r-finale \{[^}]*background:\s*none/);
  assert.match(CSS, /@media \(max-width: 1099px\) \{[^\n]*\.r-two\.r-finale/);
});

test("PAST_WORDS: the laptops keep tiles for past words until Roy picks", () => {
  assert.equal(PAST_WORDS, "tiles");
});

test("ghost: the corner shows Ghost points N, not Score; there is no .ghostscore row", () => {
  const html = renderPlayer(ghostView(), ui());
  const corner = html.match(/<div class="corner">.*?<\/div>/s)?.[0] ?? "";
  assert.equal(corner, '<div class="corner"><span class="score">Ghost points <b>2</b></span></div>');
  assert.ok(!html.includes("Score <b>"));
  assert.ok(!html.includes("ghostscore"));
  assert.equal(html.match(/Ghost points/g)?.length, 1);
});

test("batch 11: ghost, comebacks off or closed: no back meter", () => {
  for (const a of [{ comebackOn: false, comebackAvailable: false }, { comebackAvailable: false }]) {
    const html = ghostWith({ streak: 0, comebackStreak: 3, ...a });
    assert.ok(!html.includes("back-meter") && !html.includes("Back in the game") && !html.includes('class="pill"'), JSON.stringify(a));
  }
});

const wordInput = (html: string) => html.match(/<input id="word"[^>]*>/)?.[0] ?? "";

test("waiting: the box is calm, with the rule, or Wait for your turn when silent answers are off", () => {
  const silent = wordInput(renderPlayer(waitingView({}, { canAnswerSilently: true }), ui()));
  assert.ok(silent.includes('class="word calm"') && silent.includes('placeholder="A word with AN…"'), silent);
  const off = wordInput(renderPlayer(waitingView(), ui()));
  assert.ok(off.includes('class="word calm"') && off.includes('placeholder="Wait for your turn"'), off);
});

test("your turn: the box has my-turn, the status reads YOUR TURN!, and main.turn-on carries data-turn-start", () => {
  const html = renderPlayer(onTurn(), ui());
  assert.ok(wordInput(html).includes('class="word my-turn"'));
  assert.ok(!wordInput(html).includes("calm"));
  assert.ok(html.includes('<div class="status"><div class="yourturn">YOUR TURN!</div></div>'));
  assert.match(mainTag(html), /^<main class="turn-on" data-turn-start>$/);
  assert.ok(!mainTag(renderPlayer(waitingView(), ui())).includes("data-turn-start"));
  // The pulse runs once on main.turn-on, and only without reduced motion (like the other moments).
  assert.match(CSS, /@media \(prefers-reduced-motion: no-preference\) \{\s*main\.turn-on \{ animation: turn-pulse 400ms ease-out 1; \}\s*@keyframes turn-pulse/);
  assert.equal(CSS.match(/turn-pulse \d/g)?.length, 1, "no turn-pulse outside it");
});

test("messages: short plain English for each refusal", () => {
  assert.equal(reasonText("doesnt-match", { text: "ind", type: "contains" }), 'Needs "IND"');
  assert.equal(reasonText("doesnt-match", { text: "ind", type: "starts" }), 'Must start with "IND"');
  assert.equal(reasonText("doesnt-match", { text: "ind", type: "ends" }), 'Must end with "IND"');
  assert.equal(reasonText("used"), "Already used");
  assert.equal(reasonText("not-a-word"), "Not in our dictionary. Check the spelling");
  assert.equal(reasonText("bad-characters"), "English letters (A–Z) only");
  assert.equal(reasonText("blocked"), "Let's keep it friendly. Try another word");
  // The prompt's letters are escaped like any text.
  const html = renderPlayer(view({ prompt: { text: "<b>", type: "starts" } }), ui({ lastResult: { ok: false, reason: "doesnt-match" } }));
  assert.ok(html.includes("✗ Must start with &quot;&lt;B&gt;&quot;"), html);
});

test("escHint on your turn after a refusal: Esc to clear beside the message; none while waiting", () => {
  const refused = { lastResult: { ok: false, reason: "used" }, escHint: true };
  const mine = renderPlayer(onTurn(), ui(refused));
  assert.ok(mine.includes('<div class="result bad" aria-live="polite">✗ Already used<span class="esc-hint">Esc to clear</span></div>'), mine);
  assert.ok(!renderPlayer(onTurn(), ui({ ...refused, escHint: false })).includes("Esc to clear"));
  assert.ok(!renderPlayer(onTurn(), ui({ lastResult: { ok: true, kind: "turn" }, escHint: true })).includes("Esc to clear"));
  assert.ok(!renderPlayer(waitingView({}, { canAnswerSilently: true }), ui(refused)).includes("Esc to clear"));
  assert.ok(!renderPlayer(ghostView(), ui(refused)).includes("Esc to clear"));
});

test("batch 11: a heart breaking in the box: halves, a crack, the empty outline, a red glow and −1", () => {
  const html = renderPlayer(waitingView({}, { lives: 2 }), ui({ maxLives: 3, heartBreak: 200 }));
  // Two filled, then the breaking one in the place of the lost heart.
  const h = html.match(/<span class="box-hearts"[^>]*>(.*?)<\/span><div id="word-tiles"/s)?.[1] ?? "";
  assert.equal((h.match(/<svg class="hrt"/g) ?? []).length, 2);
  assert.ok(/<span class="breaking" style="--t:-200ms">/.test(h), h);
  for (const part of ['class="ghosted"', 'class="whole"', 'class="crackline"', 'class="l"', 'class="r"']) assert.ok(h.includes(part), part);
  assert.ok(html.includes('<div class="wordbox has-hearts" style="--hearts:3"><span class="box-hurt" data-swap style="--t:-200ms"></span><span class="box-hearts" data-swap'), html);
  assert.ok(html.includes('<span class="minus-one" style="--t:-200ms;--at:2">−1</span>'));
  // Over: the plain empty outline.
  for (const done of [1500, null, undefined, -5, Number.NaN]) {
    const after = renderPlayer(waitingView({}, { lives: 2 }), ui({ maxLives: 3, heartBreak: done }));
    assert.ok(!after.includes("breaking") && !after.includes("minus-one") && !after.includes("box-hurt"), String(done));
  }
});

test("batch 11: the last heart breaking leaves no filled heart", () => {
  const html = renderPlayer(waitingView({}, { lives: 0, alive: true }), ui({ maxLives: 2, heartBreak: 100 }));
  const h = html.match(/<span class="box-hearts"[^>]*>(.*?)<\/span><div id="word-tiles"/s)?.[1] ?? "";
  assert.equal((h.match(/<svg class="hrt"/g) ?? []).length, 0);
  assert.ok(h.includes('class="breaking"'));
});

// ---- batch 11: "You're out!" (task 5) ----

const outView = (activity: Record<string, unknown> | null, me: Record<string, unknown> = {}) =>
  view({ players: withIds }, { id: "p1", alive: false, lives: 0, isOn: false, score: 4, ...(activity ? { activity: { ghostPoints: 0, streak: 0, comebackAvailable: true, comebackOn: true, comebackStreak: 3, ...activity } } : {}), ...me });

test("batch 11: You're out! as a ghost: big words, the comeback circles and a heart, and the box as a glowing button", () => {
  const html = renderPlayer(outView({}), ui({ out: { lead: false } }));
  assert.match(mainTag(html), /class="knocked"/);
  assert.ok(html.includes('class="circle compact"'), "the circle stays, dimmed");
  assert.ok(html.includes('<div class="out-dim"></div>'));
  assert.ok(html.includes('<h1 class="out-big">You\'re out!</h1>'));
  const circles = html.match(/<div class="out-circles"[^>]*>(.*?)<\/div>/s)?.[1] ?? "";
  assert.equal((circles.match(/<span class="pip"><\/span>/g) ?? []).length, 3);
  assert.ok(circles.includes('<span class="to">›</span>') && circles.includes('<svg class="hrt"'));
  assert.ok(html.includes('<p class="out-small">Answer 3 prompts in a row to come back</p>'));
  assert.ok(html.includes('<button type="button" class="out-button" data-clock="1600">👻 Keep playing as a ghost <span class="sub">Click here or press <span class="keycap">Enter ⏎</span></span></button>'), html);
  // No text box, no score corner, no result line: only the way on.
  assert.ok(!html.includes('id="word"') && !html.includes('class="corner"') && !html.includes('class="result'));
});

test("batch 11: You're out! with one prompt to come back says so in the singular", () => {
  const html = renderPlayer(outView({ comebackStreak: 1 }), ui({ out: { lead: false } }));
  assert.ok(html.includes("Answer 1 prompt to come back"));
  assert.equal((html.match(/class="pip"/g) ?? []).length, 1);
});

test("batch 11: You're out! with comebacks off or closed: keep answering for ghost points, and no circles", () => {
  for (const a of [{ comebackOn: false }, { comebackAvailable: false }, { comebackStreak: 0 }]) {
    const html = renderPlayer(outView(a), ui({ out: { lead: false } }));
    assert.ok(html.includes('<p class="out-small">Keep answering for ghost points</p>'), JSON.stringify(a));
    assert.ok(!html.includes("out-circles") && !html.includes("come back"), JSON.stringify(a));
    assert.ok(html.includes("Keep playing as a ghost"));
  }
});

test("batch 11: You're out! with Just watch: watch the rest, and an OK button", () => {
  const html = renderPlayer(outView(null), ui({ out: { lead: false } }));
  assert.ok(html.includes('<h1 class="out-big">You\'re out!</h1>'));
  assert.ok(html.includes("<p class=\"out-small\">Watch the rest of the game. You'll be back in the next one.</p>"));
  assert.ok(html.includes('<button type="button" class="out-button watch" data-clock="1600">OK <span class="sub">Click here or press <span class="keycap">Enter ⏎</span></span></button>'), html);
  assert.ok(!html.includes("ghost") && !html.includes("out-circles"));
  // Without the out screen: today's out screen.
  assert.ok(renderPlayer(outView(null), ui()).includes("<h1>You're out</h1>"));
});

test("batch 11: before You're out! the last heart breaks in the box, as any heart does", () => {
  const html = renderPlayer(outView({}), ui({ out: { lead: true }, maxLives: 3, heartBreak: 300 }));
  assert.ok(!html.includes("You're out!"));
  assert.match(mainTag(html), /class="waiting"/);
  const h = html.match(/<span class="box-hearts"[^>]*>(.*?)<\/span><div id="word-tiles"/s)?.[1] ?? "";
  assert.equal((h.match(/<svg class="hrt"/g) ?? []).length, 0);
  assert.ok(h.includes('class="breaking"'), h);
  assert.equal((h.match(/class="hrt empty"/g) ?? []).length, 2);
});

test("batch 11: the out screen never covers an alive student, the lobby or the results", () => {
  assert.doesNotMatch(mainTag(renderPlayer(onTurn(), ui({ out: { lead: false } }))), /knocked/);
  const res = renderPlayer(view({ phase: "results", players: withIds, results: { winner: null, places: [] } }, { id: "p1", alive: false, lives: 0 }), ui({ out: { lead: false } }));
  assert.ok(!res.includes("You're out!"));
});

test("batch 11: You're out! is the same for junk numbers", () => {
  const html = renderPlayer(outView({ comebackStreak: "<b>" }), ui({ out: { lead: false } }));
  assert.ok(html.includes("Keep answering for ghost points"));
  assert.equal((renderPlayer(outView({ comebackStreak: 5000 }), ui({ out: { lead: false } })).match(/class="pip"/g) ?? []).length, 10);
});

// ---- batch 11: the ghost screen and the comeback (task 6) ----

test("batch 11: the ghost screen: the night sky with stars, the glowing outline with a wavy hem, and the GHOST tab", () => {
  const html = renderPlayer(ghostView(), ui());
  assert.match(mainTag(html), /class="ghost"/);
  const look = html.match(/<div class="ghost-look"[^>]*>.*?<\/div><\/div>/s)?.[0] ?? "";
  assert.ok(look.includes('<div class="ghost-sky"><i class="stars" data-clock="8000"></i><i class="stars s2" data-clock="11000"></i></div>'), look);
  assert.ok(/<div class="ghost-outline"><svg class="ghost-hem" viewBox="0 0 100 4" preserveAspectRatio="none"><path d="M0 0\.4 Q2\.5 4 5 0\.4 T10 0\.4[^"]*"\/><\/svg><\/div>/.test(look), look);
  assert.ok(look.includes('<div class="ghost-tab">👻 GHOST</div>'));
  // The look comes first, behind everything.
  assert.ok(html.indexOf("ghost-look") < html.indexOf('class="circle compact"'));
});

test("batch 11: the ghost's box glows, with a bobbing ghost, the rule and no hearts", () => {
  const html = renderPlayer(ghostView(), ui());
  assert.ok(html.includes('<div class="wordbox ghost-box">'), html);
  assert.match(wordInput(html), /class="word ghost"/);
  assert.match(wordInput(html), /placeholder="A word with AN…"/);
  assert.ok(!html.includes("box-hearts"));
});

test("batch 11: an accepted ghost answer says 👻 +1 ghost point", () => {
  const html = renderPlayer(ghostView(), ui({ lastResult: { ok: true, kind: "ghost" } }));
  assert.ok(html.includes('<div class="result good" aria-live="polite">👻 +1 ghost point</div>'), html);
});

test("batch 11: the comeback: the ghost look fades, You're back! with a burst, and one heart in the box", () => {
  const html = renderPlayer(waitingView({}, { lives: 1, alive: true }), ui({ comeback: 500, maxLives: 3 }));
  assert.match(mainTag(html), /class="waiting comeback"/);
  assert.ok(html.includes('<div class="ghost-look fading" aria-hidden="true" style="--t:-500ms">'), html);
  const moment = html.match(/<div class="comeback-moment"[^>]*>.*?<\/div>/s)?.[0] ?? "";
  assert.ok(moment.startsWith('<div class="comeback-moment" style="--t:-500ms">'), moment);
  assert.ok(moment.includes('<span class="back-msg">You\'re back! <b>❤</b></span>'));
  assert.equal((moment.match(/<i style="--a:\d+deg"><\/i>/g) ?? []).length, 8);
  // The meter fills in the fading look, and the heart flies from it into the box.
  assert.ok(/<div class="ghost-look fading"[^>]*>.*<div class="back-meter full">.*<svg class="hrt flyer"/s.test(html), html);
  assert.ok(html.includes('<div class="wordbox has-hearts" style="--hearts:3;--cb:500">'), html);
  // Over (null): the plain screen.
  const after = renderPlayer(waitingView({}, { lives: 1, alive: true }), ui({ comeback: null, maxLives: 3 }));
  assert.ok(!after.includes("ghost-look") && !after.includes("comeback"));
});

test("batch 11: the comeback on the turn too, and never on a dead student", () => {
  assert.match(mainTag(renderPlayer(onTurn(), ui({ comeback: 100 }))), /class="turn-on comeback"/);
  assert.ok(!renderPlayer(ghostView(), ui({ comeback: 100 })).includes("comeback-moment"));
  for (const junk of [-1, 3100, Number.NaN, "x"]) assert.ok(!renderPlayer(onTurn(), ui({ comeback: junk })).includes("comeback-moment"), String(junk));
});

test("batch 11: a word just sent shows as sending tiles, with no caret, until the answer comes", () => {
  assert.equal(wordTiles("cat", 3, true), `<span class="sending">${tiles("cat")}</span>`);
  assert.ok(!wordTiles("cat", 3, false).includes("sending"));
  assert.ok(wordTiles("<b>", 3, true).includes("&lt;"));
  assert.ok(reasonText("no-answer").includes("try again"));
});

test("batch 11: the comeback's full meter has the ghost's own number of circles", () => {
  const html = renderPlayer(waitingView({}, { lives: 1, alive: true }), ui({ comeback: 100, comebackNeed: 5 }));
  assert.equal((html.match(/<div class="back-meter full">.*?<\/div>/s)?.[0].match(/class="c on"/g) ?? []).length, 5);
});

test("batch 11: endless animations keep their place through redraws (the page sets their delay from the clock)", () => {
  const ghost = renderPlayer(ghostView(), ui());
  assert.ok(ghost.includes('<i class="stars" data-clock="8000"></i><i class="stars s2" data-clock="11000"></i>'), ghost);
  const out = renderPlayer(view({ players: withIds }, { id: "p1", alive: false, lives: 0, isOn: false }), ui({ out: { lead: false } }));
  assert.ok(out.includes('<button type="button" class="out-button watch" data-clock="1600">'));
});

test("bonusTiles: a saved heart lights every tile and says so", () => {
  const html = bonusTiles(["a", "b"], [], true);
  assert.ok(html.includes('Extra <span class="heart">❤</span> saved. You get it after you lose one.'), html);
  assert.equal(html.split('class="lt got"').length - 1, 2);
  assert.equal(bonusTiles(["a", "b"], [], false), "");
  assert.equal(bonusTiles(["a", "b"], ["b"], false), bonusTiles(["a", "b"], ["b"]));
  assert.ok(bonusTiles(["a", "b"], ["b"]).includes("Use every letter for an extra"));
});

test("part B: a bonus heart pops into the text box with +1", () => {
  const up = boxHeartsOf(3, 3, null, 100).html;
  assert.equal((up.match(/<svg class="hrt"/g) ?? []).length, 3, "still three hearts");
  assert.ok(up.includes('<span class="gaining" style="--t:-100ms"><svg class="hrt"'), up);
  assert.ok(up.includes('<span class="plus-one" style="--t:-100ms;--at:2">+1</span>'), up);
  const still = boxHeartsOf(3, 3, null, null).html;
  assert.ok(!still.includes("gaining") && !still.includes("plus-one"));
  assert.equal(boxHeartsOf(3, 3, null).html, still);
  // The student's own page passes it in.
  const html = renderPlayer(onTurn(), ui({ maxLives: 3, heartUp: 100 }));
  assert.ok(html.includes('class="plus-one"'), html);
});

test("bonusTiles: a saved heart waiting for the next turn word says so", () => {
  const html = bonusTiles(["a", "b"], [], true, true);
  assert.ok(html.includes('Extra <span class="heart">❤</span> coming with your next word on your turn.'), html);
  assert.ok(!html.includes("after you lose one"));
  assert.equal(html.split('class="lt got"').length - 1, 2);
});

// ---- sudden death ----

test("sudden death: the tag sits in the laptop's top bar while a game runs", () => {
  const html = renderPlayer(waitingView({ suddenDeath: true }), ui());
  assert.match(html, /<header class="top">.*<span class="sd-tag">SUDDEN DEATH<\/span>.*<\/header>/s);
  assert.ok(!renderPlayer(waitingView(), ui()).includes("sd-tag"));
  assert.ok(!renderPlayer(view({ phase: "lobby", suddenDeath: true, mode: null, prompt: null }), ui()).includes("sd-tag"));
});

test("sudden death: the bonus letters row is hidden", () => {
  const me = { bonusLetters: ["a", "b"], bonusLeft: ["b"] };
  assert.ok(renderPlayer(waitingView({}, me), ui()).includes('class="letters"'), "shown normally");
  for (const v of [waitingView({ suddenDeath: true }, me), view({ players: withIds, suddenDeath: true }, { id: "p1", avatar: 5, ...me })]) {
    assert.ok(!renderPlayer(v, ui()).includes('class="letters"'), "hidden in sudden death");
  }
});

test("sudden death: the ghost's line says no comebacks, and there is no meter", () => {
  const g = { ...ghostView(), suddenDeath: true };
  g.me.activity = { ...g.me.activity, comebackAvailable: false };
  const html = renderPlayer(g, ui());
  assert.ok(html.includes('<p class="hint ghost-say">Sudden death: no comebacks. Keep answering for ghost points</p>'));
  assert.ok(!html.includes("back-meter"));
});

test("sudden death with more than 20 students: the laptop's announcement is a line in the status area", () => {
  const ps = Array.from({ length: 22 }, (_, i) => ({ id: "p" + i, nickname: "N" + i, avatar: i, lives: 1, alive: true, connected: true, spectator: false }));
  const v = view({ players: ps, mode: { seats: ps.map((p) => p.id), current: "p2", lastWord: null }, suddenDeath: true }, { id: "p1", avatar: 1, isOn: false, lives: 1 });
  const html = renderPlayer(v, ui({ suddenAnnounce: 100 }));
  assert.ok(html.includes('<p class="sd-line" role="status"><span class="sd-word">SUDDEN DEATH</span> One heart each. Short fuses.</p>'));
  assert.ok(!renderPlayer(v, ui({ suddenAnnounce: null })).includes("sd-line"));
});

test("ruleHint writes the rule for each kind of prompt, escaped (polish batch 1)", () => {
  assert.equal(ruleHint({ text: "pan", type: "contains" }), "A word with PAN…");
  assert.equal(ruleHint({ text: "es", type: "starts" }), "A word that starts with ES…");
  assert.equal(ruleHint({ text: "ing", type: "ends" }), "A word that ends with ING…");
  assert.equal(ruleHint(null), null);
  assert.equal(ruleHint(undefined), null);
  assert.equal(ruleHint({ text: "", type: "contains" }), null);
  assert.equal(ruleHint({ text: "an", type: "middle" }), null);
  assert.equal(ruleHint({ text: 5, type: "contains" }), null);
  const evil = ruleHint({ text: '"><b>', type: "contains" }) ?? "";
  assert.ok(!evil.includes("<b>") && !evil.includes('"'), evil);
});

test("every word box says the rule: on the turn, waiting with silent answers on, and as a ghost (polish batch 1)", () => {
  const starts = { prompt: { text: "es", type: "starts" } };
  assert.match(wordInput(renderPlayer(view(starts), ui())), /placeholder="A word that starts with ES…"/);
  assert.match(wordInput(renderPlayer(waitingView(starts, { canAnswerSilently: true }), ui())), /placeholder="A word that starts with ES…"/);
  assert.match(wordInput(renderPlayer(waitingView(starts), ui())), /placeholder="Wait for your turn"/, "silent answers off");
  const ghost = ghostView();
  ghost.prompt = { text: "ing", type: "ends" };
  assert.match(wordInput(renderPlayer(ghost, ui())), /placeholder="A word that ends with ING…"/);
  // With no prompt the old wording stays.
  assert.match(wordInput(renderPlayer(view({ prompt: null }), ui())), /placeholder="type a word..."/);
  assert.match(wordInput(renderPlayer(waitingView({ prompt: null }, { canAnswerSilently: true }), ui())), /placeholder="Answer silently..."/);
  const bare = ghostView();
  bare.prompt = null;
  assert.match(wordInput(renderPlayer(bare, ui())), /placeholder="Ghost answer…"/);
});

test("You're back! comes just before the status line, on the turn and waiting screens (polish batch 1)", () => {
  for (const html of [renderPlayer(waitingView({}, { lives: 1, alive: true }), ui({ comeback: 1500, maxLives: 3 })), renderPlayer(onTurn(), ui({ comeback: 1500, maxLives: 3 }))]) {
    const moment = html.indexOf('<div class="comeback-moment"');
    const status = html.indexOf('<div class="status">');
    assert.ok(moment > 0 && status > moment, "the moment comes before the status line");
    const between = html.slice(moment, status);
    assert.ok(between.endsWith("</span></div>"), `only the moment between them: ${between}`);
    assert.ok(!html.slice(status).includes("comeback-moment"), "and not again after it");
  }
});

test("the sound upgrade: while the turn waits for its bell, every laptop says Get ready, the starter that they start", () => {
  const held = { prompt: null, startsInMs: 1200 };
  const starter = renderPlayer(view({ ...held, mode: { seats: ["p1", "p2"], current: "p1", lastWord: null } }, { id: "p1", isOn: false }), ui({ countdownMs: null }));
  assert.ok(starter.includes("Get ready: you start!"));
  assert.ok(!starter.includes("YOUR TURN"), "the box opens with the bell");
  assert.ok(!starter.includes("Wait for your turn"));
  const other = renderPlayer(view({ ...held, mode: { seats: ["p1", "p2"], current: "p1", lastWord: null } }, { id: "p2", nickname: "Jon", isOn: false }), ui({ countdownMs: null }));
  assert.ok(other.includes("Get ready…"));
  assert.ok(!other.includes("you start"));
  assert.ok(!other.includes("Wait for your turn"));
  const everyone = renderPlayer(view({ ...held, mode: { round: 1, answered: [] } }, { id: "p1", isOn: false }), ui({ countdownMs: null }));
  assert.ok(everyone.includes("Get ready…"));
});

test("need-players reads as plain text", async () => {
  const { reasonText } = await import("../../public/app/render-player.js");
  assert.equal(reasonText("need-players"), "Groups needs at least 12 players");
});

// ---- Groups: the final ----

test("the final's changeover: every laptop shows THE FINAL and the finalists' names, escaped", () => {
  const ps = [
    { id: "p1", nickname: "Mia", avatar: 5, lives: 1, alive: true, connected: true, spectator: false },
    { id: "p2", nickname: `<i>Jon</i>`, avatar: 7, lives: 1, alive: true, connected: true, spectator: false },
    { id: "p3", nickname: "Ola", avatar: 2, lives: 1, alive: true, connected: true, spectator: false },
    { id: "g1", nickname: "Gus", avatar: 3, lives: 0, alive: false, connected: true, spectator: false },
  ];
  const mode = { seats: ["p2", "p1", "p3"], current: "p2", lastWord: null, phase: "final", groups: 2, stillIn: 3, finalAt: 4, finalists: ["p2", "p1", "p3"] };
  const base = { players: ps, mode, startsInMs: 3000 };
  const names = "<p>&lt;i&gt;Jon&lt;/i&gt; · Mia · Ola</p>";
  const screens = {
    starter: view(base, { id: "p2", nickname: "<i>Jon</i>", isOn: true, lives: 1 }),
    waiting: view(base, { id: "p1", isOn: false, lives: 1 }),
    ghost: view(base, { id: "g1", nickname: "Gus", alive: false, lives: 0, isOn: false, activity: { ghostPoints: 0, streak: 0, comebackAvailable: false, comebackOn: false, comebackStreak: 3 } }),
    watcher: view(base, { id: "g1", nickname: "Gus", alive: false, lives: 0, isOn: false }),
  };
  for (const [who, v] of Object.entries(screens)) {
    const html = renderPlayer(v, ui());
    assert.ok(html.includes(tiles("THE FINAL")), who);
    assert.ok(html.includes(names), `${who}: ${html}`);
    assert.ok(!html.includes("<i>Jon</i>"), `${who}: escaped`);
  }
  const started = renderPlayer(view({ ...base, startsInMs: undefined }, { id: "p1", isOn: false, lives: 1 }), ui());
  assert.ok(!started.includes("final-announce"), "gone once the first turn starts");
  assert.match(renderPlayer(screens.waiting, ui({ finalAnnounce: 50 })), /<div class="final-announce enter" style="animation-delay:-50ms" role="status">/);
});

test("the final with more than 20: the laptop's announcement is a line in the status area", () => {
  const ps = Array.from({ length: 22 }, (_, i) => ({ id: "p" + i, nickname: i === 2 ? "<i>N2</i>" : "N" + i, avatar: i, lives: 1, alive: true, connected: true, spectator: false }));
  const mode = { seats: ps.map((p) => p.id), current: "p2", lastWord: null, phase: "final", finalists: ps.map((p) => p.id) };
  const v = view({ players: ps, mode, startsInMs: 3000 }, { id: "p1", avatar: 1, isOn: false, lives: 1 });
  const html = renderPlayer(v, ui());
  assert.ok(html.includes('<p class="final-line" role="status"><span class="final-word">THE FINAL</span> N0 · N1 · &lt;i&gt;N2&lt;/i&gt; · N3'), html);
  assert.ok(!html.includes("final-announce"));
  assert.ok(!renderPlayer(view({ players: ps, mode }, { id: "p1", avatar: 1, isOn: false, lives: 1 }), ui()).includes("final-line"));
  // A student who chose "Just watch" sees it too.
  const watcher = renderPlayer(view({ players: ps, mode, startsInMs: 3000 }, { id: "p1", avatar: 1, isOn: false, alive: false, lives: 0 }), ui());
  assert.ok(watcher.includes('<main class="out">') && watcher.includes('<span class="final-word">THE FINAL</span>'), watcher);
});

// ---- Groups: the student's own circle ----

function groupsView(me: Record<string, unknown> = {}, over: Record<string, unknown> = {}): any {
  const all = ["Mia", "Jon", "Eva", "Ola", "Kari", "Per"].map((n, i) => ({ id: "p" + (i + 1), nickname: n, lives: 2, alive: true, connected: true, spectator: false }));
  return view(
    {
      players: all,
      prompt: { text: "st", type: "contains" },
      mode: { seats: ["p1", "p2", "p3"], current: "p2", lastWord: null, phase: "circles", group: 1, groups: 2, stillIn: 6, finalAt: 4 },
      typing: "stra",
      ...over,
    },
    { isOn: false, ...me },
  );
}

test("Groups laptop: draws only its own circle's seats, letters and live typing", () => {
  const html = renderPlayer(groupsView(), ui());
  for (const n of ["Mia", "Jon", "Eva"]) assert.ok(html.includes(n), n + " is in the circle");
  for (const n of ["Ola", "Kari", "Per"]) assert.ok(!html.includes(">" + n + "<") && !html.includes(n + "</"), n + " is in another circle");
  assert.ok(html.includes("st"), "the circle's letters");
  assert.ok(html.includes(`<div class="spotlight">${tiles("stra")}<span class="caret"></span></div>`), "the circle's live typing");
});

test("Groups laptop: through to the final, and watching another circle", () => {
  const through = renderPlayer(groupsView({ through: true }), ui());
  assert.ok(through.includes("You're through to the final!"));
  assert.ok(!through.includes("Watching group"));
  const both = renderPlayer(groupsView({ through: true, watching: 2, canAnswerSilently: true }), ui());
  assert.ok(both.indexOf("You're through to the final!") !== -1 && both.indexOf("You're through to the final!") < both.indexOf("Watching group 2. You can answer silently for points."));
  const plain = renderPlayer(groupsView(), ui());
  assert.ok(!plain.includes("through to the final") && !plain.includes("Watching group"));
});

test("Groups laptop: watching another circle, 'You can answer silently for points' shows once", () => {
  const count = (html: string) => html.split("You can answer silently for points").length - 1;
  const through = renderPlayer(groupsView({ through: true, watching: 2, canAnswerSilently: true }), ui());
  assert.equal(count(through), 1, through);
  assert.ok(through.includes("You're through to the final!") && through.includes("Watching group 2. You can answer silently for points."));
  assert.ok(!through.includes("Wait for your turn"), "a student through to the final has no turn to wait for in that circle");
  const ghost = renderPlayer(groupsView({ alive: false, isOn: false, watching: 2, activity: { ghostPoints: 3, comebackOn: false, comebackAvailable: false } }), ui());
  // A ghost answers for ghost points, not silently: the note only says which circle it watches.
  assert.equal(count(ghost), 0, ghost);
  assert.ok(ghost.includes("Watching group 2."));
  // Silent answers off: the note doesn't promise them, and nothing else does either.
  const silentOff = renderPlayer(groupsView({ through: true, watching: 2, canAnswerSilently: false }), ui());
  assert.equal(count(silentOff), 0, silentOff);
  assert.ok(silentOff.includes(`<p class="hint watching-note">Watching group 2.</p>`), silentOff);
  // Without a watching note the usual hint stays; the bell's "Get ready…" always shows.
  assert.equal(count(renderPlayer(groupsView({ canAnswerSilently: true }), ui())), 1);
  assert.ok(renderPlayer(groupsView({ through: true, watching: 2, canAnswerSilently: true }, { startsInMs: 900 }), ui()).includes("Get ready…"));
});

test("Groups laptop: a ghost watching another circle sees its letters and the watching note", () => {
  const html = renderPlayer(
    groupsView({ alive: false, isOn: false, watching: 2, activity: { ghostPoints: 3, comebackOn: false, comebackAvailable: false } }, { prompt: { text: "ing", type: "contains" } }),
    ui(),
  );
  assert.ok(html.includes(`<p class="hint watching-note">Watching group 2.</p>`), html);
  assert.ok(!html.includes("You can answer silently for points"), "a ghost's answers give ghost points");
  assert.ok(html.includes("ing"));
});

test("Groups laptop: the notes also show on the out screen and when it's your turn, and a number is escaped", () => {
  const out = renderPlayer(groupsView({ alive: false, watching: 2 }), ui());
  assert.ok(out.includes(`<p class="hint watching-note">Watching group 2.</p>`), out);
  assert.ok(!out.includes("You can answer silently for points"), "the out screen has no word box");
  const mine = renderPlayer(groupsView({ isOn: true, through: true }), ui());
  assert.ok(mine.includes("You're through to the final!"));
  const evil = renderPlayer(groupsView({ watching: "<b>x</b>" }), ui());
  assert.ok(!evil.includes("<b>x</b>"));
});

test("other modes' laptops never show the Groups notes", () => {
  const html = renderPlayer(view(), ui());
  assert.ok(!html.includes("through to the final") && !html.includes("Watching group"));
});

test("Sudden death's and the final's refusals have words of their own", () => {
  assert.equal(reasonText("already-on"), "Sudden death is already on");
  assert.equal(reasonText("not-running"), "The game isn't running right now");
  assert.equal(reasonText("not-allowed"), "That can't start right now");
});
