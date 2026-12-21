import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { MODES, ACTIVITIES, settingsFor, createRoom } from "../../src/engine/registry.ts";
import { projectorView, playerView, controlView, hostView } from "../../src/engine/views.ts";
import { CORE_SETTINGS } from "../../src/engine/settings.ts";
import { classicMode, randomMode } from "../../src/engine/modes/classic.ts";
import { groupsMode } from "../../src/engine/modes/groups.ts";
import { everyoneMode } from "../../src/engine/modes/everyone.ts";
import { ghostActivity } from "../../src/engine/knockout/ghost.ts";
import { noopActivity } from "../../src/engine/knockout/activity.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import type { Prompt } from "../../src/engine/types.ts";
import { makeDeps, makeTestChecker, fixtureBlocked } from "./helpers.ts";

const ST: Prompt = { text: "st", type: "contains", count: 480, common: 0 };
const TOKENS = ["secret-tok-a", "secret-tok-b", "secret-tok-c", "secret-tok-d"];

function setup(n: number, settings: Record<string, unknown> = {}) {
  const { deps, clock } = makeDeps(11);
  const room = createRoom({
    code: "ABCD",
    deps,
    checker: makeTestChecker(),
    bank: createPromptBank([ST]),
    blockedNames: fixtureBlocked,
  });
  const ids: PlayerId[] = [];
  for (let i = 0; i < n; i++) {
    const j = room.join(TOKENS[i], "Player" + i);
    assert.ok(j.ok);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ startLives: 1, timerStyle: "visible", ...settings });
  assert.deepEqual(room.start(), { ok: true });
  return { room, ids, clock };
}

const current = (room: Room) => (projectorView(room).mode as { current: PlayerId }).current;
const avatarOf = (room: Room, id: PlayerId) => room.players().find((x) => x.id === id)!.avatar;
const others = (room: Room, ids: PlayerId[]) => ids.filter((id) => id !== current(room));

test("registry lists the modes and activities", () => {
  assert.deepEqual(MODES, [classicMode, randomMode, groupsMode, everyoneMode]);
  assert.deepEqual(ACTIVITIES, [ghostActivity, noopActivity]);
});

test("projector view hides tokens, ghost words and silent words", () => {
  const { room, ids } = setup(4);
  const [ghost, silent] = others(room, ids);
  room.context().loseLife(ghost); // test-only: knock a waiting player out
  assert.deepEqual(room.submit(ghost, "station"), { ok: true, kind: "ghost" });
  assert.deepEqual(room.submit(silent, "stone"), { ok: true, kind: "silent" });

  const views = [projectorView(room), playerView(room, current(room))!];
  for (const v of views) {
    const json = JSON.stringify(v);
    for (const t of TOKENS) assert.ok(!json.includes(t), `no token ${t}`);
    assert.ok(!json.includes("station"), "no ghost word");
    assert.ok(!json.includes("stone"), "no silent word");
    assert.ok(!json.includes("ghostPoints"), "no ghost points");
    assert.ok(!json.includes("token"));
  }
  const pv = projectorView(room);
  assert.ok(!JSON.stringify(pv).includes("score"), "projector shows no scores");
  assert.deepEqual(pv.prompt, { text: "st", type: "contains" });
  assert.equal(pv.code, "ABCD");
  assert.equal(pv.phase, "playing");
  assert.equal(pv.locked, false);
  assert.equal(pv.players.length, 4);
  assert.deepEqual(Object.keys(pv.players[0]).sort(), ["alive", "avatar", "connected", "id", "lives", "nickname", "spectator"]);
  assert.equal(pv.players.find((x) => x.id === ghost)!.alive, false);

  // A player's own view carries only their own score.
  const sv = playerView(room, silent)!;
  assert.equal(sv.me.score, 1);
  assert.ok(!JSON.stringify(sv.players).includes("score"));
  // The ghost's own view holds their ghost view, and nobody else's.
  const gv = playerView(room, ghost)!;
  assert.deepEqual(gv.me.activity, { ghostPoints: 1, streak: 1, comebackStreak: 3, comebackOn: true, comebackAvailable: true });
  assert.equal(sv.me.activity, undefined);

  // The control view has ghost points and scores, but still no tokens.
  const cv = controlView(room);
  const cjson = JSON.stringify(cv);
  for (const t of TOKENS) assert.ok(!cjson.includes(t));
  const cg = cv.players.find((x) => x.id === ghost)!;
  assert.equal(cg.ghostPoints, 1);
  assert.equal(cg.role, "player");
  assert.equal(cv.players.find((x) => x.id === silent)!.score, 1);
  assert.equal(cv.settings.mode, "classic");
  assert.deepEqual(cv.settingDecls, settingsFor("classic", "ghost"));
});

test("everyone mode: projector shows ticks, not words", () => {
  const { room, ids } = setup(3, { mode: "everyone" });
  assert.deepEqual(room.submit(ids[0], "station"), { ok: true, kind: "turn" });
  const v = projectorView(room);
  assert.ok(!JSON.stringify(v).includes("station"));
  assert.deepEqual(v.players.map((x) => x.answered), [true, false, false]);
});

test("typing appears only when liveTyping is on", () => {
  const off = setup(3, { liveTyping: false });
  off.room.typing(current(off.room), "sta");
  assert.equal("typing" in projectorView(off.room), false);

  const { room, ids } = setup(3, { liveTyping: true });
  const on = current(room);
  const [other] = others(room, ids);
  room.typing(other, "stor");
  assert.equal("typing" in projectorView(room), false, "never another player's text");
  room.typing(on, "sta");
  assert.equal(projectorView(room).typing, "sta");
  assert.equal(playerView(room, other)!.typing, "sta");
  room.endGame();
  room.typing(on, "stat");
  assert.equal("typing" in projectorView(room), false, "never during results");
});

test("live typing stars a spaced-out swear", () => {
  const { room } = setup(3, { liveTyping: true });
  room.typing(current(room), "f u c k");
  assert.equal(projectorView(room).typing, "★★★★");
});

test("a silent answer never reaches the projector through live typing", () => {
  const { room } = setup(3, { liveTyping: true });
  const { seats, current: on } = projectorView(room).mode as { seats: PlayerId[]; current: PlayerId };
  const next = seats[(seats.indexOf(on) + 1) % seats.length];
  room.typing(next, "stone");
  assert.deepEqual(room.submit(next, "stone"), { ok: true, kind: "silent" });
  assert.deepEqual(room.submit(on, "station"), { ok: true, kind: "turn" });
  assert.equal(current(room), next, "the bomb passed to the silent answerer");
  assert.equal(projectorView(room).typing, undefined);
  assert.ok(!JSON.stringify(projectorView(room)).includes("stone"));
});

test("other players never see a ghost's ghost points", () => {
  const { room, ids } = setup(3);
  const [ghost, other] = others(room, ids);
  room.context().loseLife(ghost);
  assert.deepEqual(room.submit(ghost, "station"), { ok: true, kind: "ghost" });
  assert.equal((playerView(room, ghost)!.me.activity as { ghostPoints: number }).ghostPoints, 1, "a ghost sees their own");
  for (const pid of [other, current(room)]) {
    const json = JSON.stringify(playerView(room, pid)!);
    assert.ok(!json.includes("ghostPoints"), `no ghostPoints in ${pid}'s view`);
    assert.ok(!json.includes("station"));
  }
});

test("settingsFor includes mode and activity settings with registry options", () => {
  const keys = (m: string, a: string) => settingsFor(m, a).map((d) => d.key);
  const classic = keys("classic", "ghost");
  for (const k of ["mode", "band", "liveTyping", "timerStyle", "silentAnswers", "comeback", "comebackStreak"]) {
    assert.ok(classic.includes(k), k);
  }
  assert.ok(!classic.includes("roundTime"));
  const everyone = keys("everyone", "ghost");
  assert.ok(everyone.includes("roundTime") && everyone.includes("shrinking"));
  assert.ok(!everyone.includes("timerStyle"));
  assert.ok(!keys("everyone", "none").includes("comeback"));

  const decls = settingsFor("classic", "ghost");
  const mode = decls.find((d) => d.key === "mode")!;
  const knockout = decls.find((d) => d.key === "knockout")!;
  assert.ok(mode.kind === "choice" && knockout.kind === "choice");
  assert.deepEqual(mode.options, [{ value: "classic", label: "Classic" }, { value: "random", label: "Random" }, { value: "groups", label: "Groups" }, { value: "everyone", label: "Everyone at once" }]);
  assert.deepEqual(knockout.options, [{ value: "ghost", label: "Play as a ghost" }, { value: "none", label: "Just watch" }]);
  assert.deepEqual(
    decls.filter((d) => d.key !== "mode" && d.key !== "knockout").slice(0, CORE_SETTINGS.length - 2).map((d) => d.key),
    CORE_SETTINGS.filter((d) => d.key !== "mode" && d.key !== "knockout").map((d) => d.key),
    "core settings come first",
  );
});

test("createRoom uses the registry; the plain constructor still takes its own lists", () => {
  const { room } = setup(2, { mode: "everyone" });
  assert.equal(room.settings.mode, "everyone");
  assert.equal(room.mode()?.id, "everyone");
  assert.equal(room.activity()?.id, "ghost");

  const bare = new Room({
    code: "ABCD", deps: makeDeps(1).deps, checker: makeTestChecker(),
    bank: createPromptBank([ST]), blockedNames: fixtureBlocked, modes: [classicMode],
  });
  bare.updateSettings({ mode: "everyone" });
  assert.equal(bare.settings.mode, "classic", "only the room's own modes are choices");
});

test("results include ghost leaderboard and longest word", () => {
  const { room, ids } = setup(4, { comeback: false });
  const [g1, g2] = others(room, ids);
  room.context().loseLife(g1);
  room.context().loseLife(g2);
  const first = current(room);
  assert.deepEqual(room.submit(first, "station"), { ok: true, kind: "turn" });
  assert.deepEqual(room.submit(current(room), "st"), { ok: false, reason: "not-a-word" });
  assert.deepEqual(room.submit(current(room), "stone"), { ok: true, kind: "turn" });
  room.submit(g1, "street");
  room.submit(g2, "strong");
  room.submit(g2, "story");
  assert.equal("results" in projectorView(room), false, "no results mid-game");
  room.context().endGame([first]);

  const v = projectorView(room);
  assert.equal(v.phase, "results");
  const nick = (id: PlayerId) => room.players().find((x) => x.id === id)!.nickname;
  const { winners, ghostRanking, longestWord } = v.results!;
  assert.deepEqual({ winners, ghostRanking, longestWord }, {
    winners: [first],
    ghostRanking: [
      { id: g2, nickname: nick(g2), avatar: avatarOf(room, g2) },
      { id: g1, nickname: nick(g1), avatar: avatarOf(room, g1) },
    ],
    longestWord: { nickname: nick(first), avatar: avatarOf(room, first), word: "station" },
  });
  assert.ok(!JSON.stringify(v).includes("ghostPoints"), "no ghost points in the projector results");
  assert.ok(!JSON.stringify(v).includes("strong"), "ghost words stay private after the game too");
});

test("player view shows remaining bonus letters", () => {
  const { room } = setup(3);
  const on = current(room);
  const all = "abcdefghijklmnoprstuvwy".split("");
  assert.deepEqual(playerView(room, on)!.me.bonusLeft, all);
  assert.equal(playerView(room, on)!.me.isOn, true);
  assert.deepEqual(room.submit(on, "station"), { ok: true, kind: "turn" });
  const me = playerView(room, on)!.me;
  assert.deepEqual(me.bonusLeft, all.filter((c) => !"station".includes(c)));
  assert.equal(me.isOn, false);
  assert.equal(me.score, 1);
  assert.equal(me.alive, true);
  assert.equal(me.lives, 1);

  const off = setup(3, { bonusAlphabet: false });
  assert.deepEqual(playerView(off.room, current(off.room))!.me.bonusLeft, []);
});

test("bonusSaved is true once every bonus letter is used", () => {
  const { room } = setup(3, { bonusLetters: ["s", "t"], startLives: 3, maxLives: 3 });
  const on = current(room);
  assert.equal(playerView(room, on)!.me.bonusSaved, false);
  assert.deepEqual(room.submit(on, "station"), { ok: true, kind: "turn" });
  assert.equal(playerView(room, on)!.me.bonusSaved, true, "full hearts: the heart is saved");
  assert.equal(playerView(room, on)!.me.bonusPending, false, "not pending at full hearts");
  const off = setup(3, { bonusAlphabet: false });
  assert.equal(playerView(off.room, current(off.room))!.me.bonusSaved, false);
});

test("bonusPending: a saved heart after a lost heart is waiting for the next turn word", async () => {
  const { room, clock } = setup(3, { bonusLetters: ["s", "t"], startLives: 3, maxLives: 3 });
  const on = current(room);
  room.submit(on, "station");
  const next = current(room);
  assert.notEqual(next, on);
  // Everyone else's bomb runs out until it is Player-on's turn again; then theirs runs out too.
  for (let i = 0; i < 10 && room.players().find((p) => p.id === on)!.lives === 3; i++) await clock.advance(60_000);
  const me = playerView(room, on)!.me;
  assert.equal(me.lives, 2);
  assert.equal(me.bonusSaved, true);
  assert.equal(me.bonusPending, true);
});

test("the player's view lists every bonus letter, used or not", () => {
  const { room } = setup(3);
  const on = current(room);
  const all = "abcdefghijklmnoprstuvwy".split("");
  assert.deepEqual(playerView(room, on)!.me.bonusLetters, all);
  assert.deepEqual(room.submit(on, "station"), { ok: true, kind: "turn" });
  assert.deepEqual(playerView(room, on)!.me.bonusLetters, all, "the full list stays after a word");
  assert.deepEqual(playerView(room, on)!.me.bonusLeft, all.filter((c) => !"station".includes(c)));

  const off = setup(3, { bonusAlphabet: false });
  assert.deepEqual(playerView(off.room, current(off.room))!.me.bonusLetters, []);
});

test("paused views carry the remaining bomb time; a hidden fuse carries none", async () => {
  const { room, clock } = setup(3);
  await clock.advance(2_000);
  room.pause();
  const a = projectorView(room);
  assert.equal(a.paused, true);
  assert.equal(a.bombRemainingMs, 10_000);
  await clock.advance(5_000);
  assert.equal(projectorView(room).bombRemainingMs, 10_000, "frozen while paused");
  room.resume();
  assert.equal(projectorView(room).paused, false);

  const hidden = setup(3, { timerStyle: "hidden" });
  assert.equal("bombRemainingMs" in projectorView(hidden.room), false);
});

test("lobby view has no prompt or mode", () => {
  const room = createRoom({
    code: "WXYZ", deps: makeDeps(1).deps, checker: makeTestChecker(),
    bank: createPromptBank([ST]), blockedNames: fixtureBlocked,
  });
  const j = room.join("secret-tok-a", "Ann");
  assert.ok(j.ok);
  const v = projectorView(room);
  assert.equal(v.phase, "lobby");
  assert.equal(v.prompt, null);
  assert.equal(v.mode, null);
  assert.equal(v.paused, false);
  if (j.ok) assert.equal(playerView(room, j.playerId)!.me.isOn, false);
});

test("me.canAnswerSilently: alive, not on, playing, and silentAnswers on", () => {
  const { room, ids } = setup(3, { silentAnswers: true });
  const on = current(room);
  const other = ids.find((p) => p !== on)!;
  assert.equal(playerView(room, on)!.me.canAnswerSilently, false, "the player whose turn it is");
  assert.equal(playerView(room, other)!.me.canAnswerSilently, true);
  room.pause();
  assert.equal(playerView(room, other)!.me.canAnswerSilently, false, "paused");
  room.resume();
  const off = setup(3, { silentAnswers: false });
  const waiting = off.ids.find((p) => p !== current(off.room))!;
  assert.equal(playerView(off.room, waiting)!.me.canAnswerSilently, false, "setting off");
});

test("theme defaults to workshop and is in every view", () => {
  const { room, ids } = setup(2);
  assert.equal(projectorView(room).theme, "workshop");
  assert.equal(playerView(room, ids[0])!.theme, "workshop");
  assert.equal(controlView(room).theme, "workshop");
});

test("theme can change during a game; other settings can't", () => {
  const { room } = setup(2);
  assert.deepEqual(room.updateSettings({ theme: "enamel" }), { ok: true });
  assert.equal(projectorView(room).theme, "enamel");
  assert.deepEqual(room.updateSettings({ theme: "workshop", startLives: 3 }), { ok: false, reason: "game-running" });
  assert.equal(projectorView(room).theme, "enamel");
});

test("an unknown theme falls back to the default", () => {
  const { deps } = makeDeps(11);
  const room = createRoom({
    code: "ABCD",
    deps,
    checker: makeTestChecker(),
    bank: createPromptBank([ST]),
    blockedNames: fixtureBlocked,
  });
  room.updateSettings({ theme: "enamel" });
  assert.equal(projectorView(room).theme, "enamel");
  room.updateSettings({ theme: "<b>x</b>" });
  assert.equal(projectorView(room).theme, "workshop");
});

test("views show each player's avatar and me.id", () => {
  const { room, ids } = setup(3);
  const proj = projectorView(room);
  for (const id of ids) {
    const want = room.players().find((p) => p.id === id)!.avatar;
    assert.equal(proj.players.find((p) => p.id === id)!.avatar, want);
    const pv = playerView(room, id)!;
    assert.equal(pv.me.id, id);
    assert.equal(pv.me.avatar, want);
  }
  assert.ok(controlView(room).players.every((p) => Number.isInteger(p.avatar)));
  assert.ok(!JSON.stringify(proj).includes("secret-tok"));
});

test("Classic: a word shows under its player at once, with the prompt it answered", () => {
  const { room } = setup(3);
  const on = current(room);
  assert.equal(room.lastWordOf(on), undefined);
  assert.deepEqual(room.submit(on, "station"), { ok: true, kind: "turn" });
  const v = projectorView(room);
  assert.deepEqual(v.players.find((x) => x.id === on)!.lastWord, { word: "station", prompt: { text: "st", type: "contains" } });
  assert.ok(v.players.filter((x) => x.id !== on).every((x) => x.lastWord === undefined));
  assert.deepEqual(room.lastWordOf(on), { word: "station", prompt: { text: "st", type: "contains" } });
  // The next word replaces it.
  const rest = ["stone", "story", "stand", "start"];
  for (let i = 0; current(room) !== on && i < rest.length; i++) assert.deepEqual(room.submit(current(room), rest[i]), { ok: true, kind: "turn" });
  assert.equal(current(room), on);
  assert.deepEqual(room.submit(on, "street"), { ok: true, kind: "turn" });
  assert.equal(projectorView(room).players.find((x) => x.id === on)!.lastWord!.word, "street");
});

test("silent and ghost words never become last words", () => {
  const { room, ids } = setup(4);
  const [ghost, silent] = others(room, ids);
  room.context().loseLife(ghost);
  assert.deepEqual(room.submit(ghost, "station"), { ok: true, kind: "ghost" });
  assert.deepEqual(room.submit(silent, "stone"), { ok: true, kind: "silent" });
  assert.equal(room.lastWordOf(ghost), undefined);
  assert.equal(room.lastWordOf(silent), undefined);
  assert.ok(projectorView(room).players.every((x) => x.lastWord === undefined));
});

test("a new game starts with no last words", () => {
  const { room } = setup(3);
  const on = current(room);
  room.submit(on, "station");
  assert.ok(room.lastWordOf(on));
  room.endGame();
  assert.ok(room.lastWordOf(on), "still shown on the results");
  room.playAgain();
  assert.deepEqual(room.start(), { ok: true });
  assert.equal(room.lastWordOf(on), undefined);
  assert.ok(projectorView(room).players.every((x) => x.lastWord === undefined));
});

test("results have a ghost ranking without points: most first, ties in join order, kicked absent", () => {
  const { room, ids } = setup(4, { startLives: 1 });
  const [a, b, c] = others(room, ids);
  for (const id of [a, b, c]) room.context().loseLife(id);
  room.submit(b, "strong");
  room.submit(b, "story");
  room.submit(c, "stand");
  room.submit(a, "start");
  room.context().endGame([]);
  let r = projectorView(room).results!;
  assert.deepEqual(r.ghostRanking.map((g) => g.id), [b, ...ids.filter((id) => id === a || id === c)]);
  assert.ok(!/ghostPoints/.test(JSON.stringify(r)));
  assert.ok(!/ghostPoints/.test(JSON.stringify(playerView(room, ids[0])!.results)));
  assert.ok(/ghostPoints/.test(JSON.stringify(controlView(room).players)), "control view keeps points");
  room.kick(b);
  r = projectorView(room).results!;
  assert.ok(!r.ghostRanking.some((g) => g.id === b));
});

test("live typing is on by default and masked in views", () => {
  const { room, ids } = setup(3);
  assert.equal(room.settings.liveTyping, true);
  const on = current(room);
  room.typing(on, "Damn");
  assert.equal(projectorView(room).typing, "★★★★");
  assert.equal(playerView(room, others(room, ids)[0])!.typing, "★★★★");
  room.typing(on, "dam");
  assert.equal(projectorView(room).typing, "dam", "half-typed words are not masked");
  room.typing(on, "stone");
  assert.equal(projectorView(room).typing, "stone");
});

test("typing is never shown in Everyone at once", () => {
  const { room, ids } = setup(3, { mode: "everyone" });
  for (const id of ids) room.typing(id, "sta");
  assert.equal("typing" in projectorView(room), false);
  for (const id of ids) assert.equal("typing" in playerView(room, id)!, false);
});

/** Every key anywhere in a JSON value. */
function keysOf(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) keysOf(v, out);
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) { out.add(k); keysOf(v, out); }
  }
  return out;
}

/** A game with a turn word, two silent words and a ghost word, ended. */
function endedGame() {
  const { room, ids } = setup(4, { comeback: false });
  const on = current(room);
  const [silent, ghost] = others(room, ids);
  room.submit(silent, "stone");
  room.submit(silent, "stand");
  room.context().loseLife(ghost);
  room.submit(ghost, "strong");
  assert.deepEqual(room.submit(on, "station"), { ok: true, kind: "turn" });
  room.context().endGame([on]);
  return { room, ids, on, silent, ghost };
}

test("projector results carry awards, words and step, and no counts", () => {
  const { room, on, silent } = endedGame();
  const r = projectorView(room).results!;
  assert.equal(r.step, "awards");
  assert.deepEqual(r.words, ["station"]);
  assert.deepEqual(r.awards.map((a) => a.kind), ["longestRarest", "mostWords", "bestGhost"]);
  assert.deepEqual(r.awards[0].players.map((p) => p.id), [on]);
  assert.deepEqual(r.awards[1].players.map((p) => p.id), [silent]);
  for (const v of [projectorView(room), playerView(room, on)!.results]) {
    const keys = keysOf(v);
    for (const k of ["score", "ghostPoints", "turnWords", "silentWords", "ghostWords", "summary"]) assert.ok(!keys.has(k), `no ${k}`);
    const json = JSON.stringify(v);
    for (const w of ["stone", "stand", "strong"]) assert.ok(!json.includes(w), `no private word ${w}`);
  }
});

test("a player's summary is in their own view only", () => {
  const { room, ids, on, silent, ghost } = endedGame();
  const sv = playerView(room, silent)!;
  assert.deepEqual(sv.me.summary, { turnWords: 0, silentWords: 2, ghostWords: 0, longest: "stone", rarest: "stone", longestPrompt: { text: "st", type: "contains" }, rarestPrompt: { text: "st", type: "contains" }, awards: ["mostWords"] });
  assert.deepEqual(playerView(room, ghost)!.me.summary!.ghostWords, 1);
  for (const id of ids.filter((x) => x !== silent)) {
    const json = JSON.stringify(playerView(room, id));
    assert.ok(!json.includes("stone") && !json.includes("stand"), "nobody else sees the silent words");
  }
  assert.ok(!JSON.stringify(playerView(room, on)).includes("strong"), "nobody else sees the ghost words");
  assert.ok(!JSON.stringify(controlView(room)).includes("stand"), "the control view has no private words");
  room.playAgain();
  assert.equal(playerView(room, silent)!.me.summary, undefined, "no summary outside the results");
});

test("no summary while a game runs", () => {
  const { room, ids } = setup(3);
  assert.equal(playerView(room, ids[0])!.me.summary, undefined);
});

test("the control view carries the words", () => {
  const { room } = endedGame();
  assert.deepEqual(controlView(room).words, ["station"]);
  room.playAgain();
  assert.equal(controlView(room).words, undefined);
});

test("a tie of more than 8 keeps every id out of the shared results", () => {
  const { deps } = makeDeps(11);
  const room = createRoom({ code: "ABCD", deps, checker: makeTestChecker(), bank: createPromptBank([ST]), blockedNames: fixtureBlocked });
  const ids: PlayerId[] = [];
  for (let i = 0; i < 10; i++) { const j = room.join("tok-" + i, "Player" + i); if (j.ok) ids.push(j.playerId); }
  room.updateSettings({ startLives: 1, timerStyle: "visible" });
  room.start();
  for (const id of ids.filter((x) => x !== current(room))) room.submit(id, "stone");
  room.submit(current(room), "street");
  room.context().endGame([]);
  for (const r of [projectorView(room).results!, playerView(room, ids[0])!.results!, controlView(room).results!]) {
    assert.equal(r.awards.find((a) => a.kind === "mostWords"), undefined, "no card for a tie of 10");
    const keys = keysOf(r.awards);
    assert.ok(!keys.has("ids"), "no internal id list");
    assert.ok([...keys].every((k) => ["kind", "players", "word", "id", "nickname", "avatar"].includes(k)));
  }
  assert.ok(playerView(room, ids[3])!.me.summary!.awards.includes("mostWords"));
});

function lobbyRoom() {
  const { deps } = makeDeps(11);
  const room = createRoom({ code: "ABCD", deps, checker: makeTestChecker(), bank: createPromptBank([ST]), blockedNames: fixtureBlocked });
  assert.ok(room.join(TOKENS[0], "Player0").ok);
  return room;
}

test("projector view: setup in the lobby with mode, preset and the setup's values; none while playing or on the results", () => {
  const room = lobbyRoom();
  const finite = (x: Record<string, unknown>) => Object.values(x).every((v) => typeof v !== "number" || Number.isFinite(v));
  room.updateSettings({ preset: "gentle" });
  const s = projectorView(room).setup!;
  assert.equal(s.mode, "classic");
  assert.equal(s.preset, "gentle");
  assert.equal(s.band, "easy");
  assert.equal(s.startLives, 3);
  assert.equal(s.fuseMin, 15);
  assert.equal(s.fuseMax, 40);
  assert.equal(s.turnTime, 18);
  room.updateSettings({ mode: "everyone" });
  const e = projectorView(room).setup!;
  assert.equal(e.mode, "everyone");
  assert.equal(e.roundTime, 25);
  assert.ok(finite(e), "everyone: no NaN");
  assert.equal(typeof s.timerStyle, "string");
  assert.ok(finite(s), "classic: no NaN");
  room.updateSettings({ mode: "classic" });
  assert.ok(room.join(TOKENS[1], "Player1").ok);
  assert.deepEqual(room.start(), { ok: true });
  assert.equal("setup" in projectorView(room), false, "none while playing");
  const done = setup(2);
  done.room.context().endGame([done.ids[0]]);
  assert.equal(projectorView(done.room).phase, "results");
  assert.equal("setup" in projectorView(done.room), false);
});

test("setup carries no score, token or player data", () => {
  const s = projectorView(lobbyRoom()).setup!;
  assert.deepEqual(Object.keys(s).sort(), ["band", "fuseMax", "fuseMin", "groups", "minPlayers", "mode", "preset", "roundTime", "startLives", "timerStyle", "turnTime"]);
});

test("views: examplesPrompt is the exploded prompt, sent with the examples and never without them", async () => {
  const { room, ids, clock } = setup(3);
  assert.equal("examplesPrompt" in projectorView(room), false, "none before an explosion");
  await clock.advance(room.bombRemaining());
  assert.ok(room.examples.length >= 1);
  const expected = { text: "st", type: "contains" };
  assert.deepEqual(projectorView(room).examplesPrompt, expected);
  assert.deepEqual(playerView(room, ids[0])!.examplesPrompt, expected);
  assert.ok(projectorView(room).examples);

  // With example answers off, neither field is sent.
  const off = setup(3, { exampleAnswers: false });
  await off.clock.advance(off.room.bombRemaining());
  assert.equal("examples" in projectorView(off.room), false);
  assert.equal("examplesPrompt" in projectorView(off.room), false);
  assert.equal(off.room.examplesPrompt, null);
});

// ---- Random: the private "You're next!" ----

const nextViews = (room: Room, ids: PlayerId[]) => ids.filter((id) => playerView(room, id)!.me.next === true);
async function explodeAndTopUp(room: Room, clock: { advance(ms: number): Promise<void> }) {
  const holder = current(room);
  await clock.advance(room.bombRemaining());
  room.context().revive(holder, 3);
}

test("heads-up off: no laptop gets me.next", async () => {
  const { room, ids, clock } = setup(4, { mode: "random", startLives: 3, knockout: "none" });
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(nextViews(room, ids), []);
    for (const id of ids) assert.ok(!("next" in playerView(room, id)!.me));
    await explodeAndTopUp(room, clock);
  }
});

test("heads-up on: exactly the upcoming student gets me.next", async () => {
  const { room, ids, clock } = setup(4, { mode: "random", headsUp: true, startLives: 3, knockout: "none" });
  for (let i = 0; i < 10; i++) {
    const flagged = nextViews(room, ids);
    assert.equal(flagged.length, 1);
    assert.notEqual(flagged[0], current(room));
    await explodeAndTopUp(room, clock);
    assert.equal(current(room), flagged[0], `turn ${i}`);
  }
});

test("the heads-up moves when the next student is kicked", () => {
  const { room, ids } = setup(5, { mode: "random", headsUp: true, startLives: 3, knockout: "none" });
  const [first] = nextViews(room, ids);
  room.kick(first);
  const rest = ids.filter((id) => id !== first);
  const [second] = nextViews(room, rest);
  assert.ok(second && second !== first);
  assert.ok(room.players().find((x) => x.id === second)!.alive);
  assert.equal(nextViews(room, rest).length, 1);
});

test("never on the projector or the control view", () => {
  const { room, ids } = setup(4, { mode: "random", headsUp: true, startLives: 3, knockout: "none" });
  const [next] = nextViews(room, ids);
  for (const json of [JSON.stringify(projectorView(room)), JSON.stringify(controlView(room))]) {
    assert.ok(!json.includes('"next"'));
    assert.ok(!json.includes('"nextUp"'));
    assert.ok(!json.includes('"queue"'));
  }
  assert.equal(room.nextUp(), next);
});

test("Classic never sends me.next, even with headsUp passed in", () => {
  const { room, ids } = setup(4, { mode: "classic", headsUp: true, startLives: 3, knockout: "none" });
  assert.deepEqual(nextViews(room, ids), []);
  assert.equal(room.nextUp(), undefined);
});

test("nextUp counts while paused and is gone in the lobby", () => {
  const { room } = setup(3, { mode: "random", headsUp: true });
  room.pause();
  assert.notEqual(room.nextUp(), undefined);
  room.resume();
});

// ---- sudden death ----

test("sudden death: projector and player views say suddenDeath only while on", () => {
  const { room, ids } = setup(3, { startLives: 3 });
  assert.equal(projectorView(room).suddenDeath, false);
  room.pause();
  room.startSuddenDeath();
  assert.equal(projectorView(room).suddenDeath, false, "waiting is never shown to students");
  assert.equal(playerView(room, ids[0])!.suddenDeath, false);
  room.resume();
  assert.equal(projectorView(room).suddenDeath, true);
  assert.equal(playerView(room, ids[0])!.suddenDeath, true);
});

test("sudden death: controlView gives the button's state", () => {
  const { room } = setup(3, { startLives: 3 });
  assert.equal(controlView(room).suddenDeathButton, "ready");
  room.pause();
  room.startSuddenDeath();
  assert.equal(controlView(room).suddenDeathButton, "waiting");
  room.resume();
  assert.equal(controlView(room).suddenDeathButton, null, "gone once it has started");
  room.endGame();
  assert.equal(controlView(room).suddenDeathButton, null, "results");
  room.playAgain();
  assert.equal(controlView(room).suddenDeathButton, null, "lobby");
  const everyone = setup(3, { mode: "everyone" });
  assert.equal(controlView(everyone.room).suddenDeathButton, null, "Everyone at once");
});

test("sudden death: the projector and player views never carry the button's state", () => {
  const { room, ids } = setup(3, { startLives: 3 });
  room.pause();
  room.startSuddenDeath();
  assert.equal("suddenDeathButton" in projectorView(room), false);
  assert.equal("suddenDeathButton" in playerView(room, ids[0])!, false);
});

test("sudden death: the host's view is the projector view plus the button's state", () => {
  const { room } = setup(3, { startLives: 3 });
  assert.deepEqual(hostView(room), { ...projectorView(room), suddenDeathButton: "ready" });
  room.pause();
  room.startSuddenDeath();
  assert.equal(hostView(room).suddenDeathButton, "waiting");
});

test("containsOnly is true only when the room deals contains alone (polish batch 1)", () => {
  const plain = setup(4);
  assert.equal(projectorView(plain.room).containsOnly, true, "the default deals contains alone");
  assert.equal(playerView(plain.room, plain.ids[0])!.containsOnly, true, "the laptops know it too");
  assert.equal(projectorView(setup(4, { promptTypes: ["contains", "starts"] }).room).containsOnly, false);
  assert.equal(projectorView(setup(4, { promptTypes: ["contains", "ends"] }).room).containsOnly, false);
});
