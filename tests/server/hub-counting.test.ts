import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Hub } from "../../src/server/hub.ts";
import type { Conn } from "../../src/server/hub.ts";
import { makeHostKey } from "../../src/server/passcode.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import { createWordChecker, type WordChecker } from "../../src/engine/words.ts";
import { CountKeeper, type CountStore } from "../../src/server/counting/keeper.ts";
import { memoryStore } from "../../src/server/counting/memory-store.ts";
import { cleanCounts, emptyCounts, weekOf, type Counts } from "../../src/server/counting/counts.ts";
import { health } from "../../src/server/health.ts";
import { NO_BELLS } from "../../src/engine/bells.ts";
import { makeDeps, makeTestChecker, fixturePrompts, fixtureBlocked, fixtureWords } from "../engine/helpers.ts";

const PASS = "secret";
/** Four lives' worth of explosions end any game here: one life each, a visible 5 s fuse. */
const QUICK = { mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 1, maxLives: 1, silentAnswers: true };

type Opts = { keeper?: CountKeeper | null; store?: CountStore; checker?: WordChecker; passcode?: string };
type MemStore = ReturnType<typeof memoryStore>;

function makeHub(opts: Opts = {}) {
  const { deps, clock } = makeDeps(3);
  const events: string[] = [];
  // Tests that pass their own store never look at `raw`.
  const store = (opts.store ?? memoryStore()) as MemStore;
  const keeper = opts.keeper === null ? undefined : opts.keeper ?? new CountKeeper({ store, target: "test", log: (e) => events.push(e) });
  const hub = new Hub({
    deps,
    words: { checker: opts.checker ?? makeTestChecker(), bank: createPromptBank(fixturePrompts), blockedNames: fixtureBlocked, rarity: () => 1 },
    passcode: opts.passcode ?? PASS,
    log: (e) => events.push(e),
    counting: keeper,
    bells: NO_BELLS,
  });
  return { hub, clock, events, store, keeper };
}

type FakeConn = { msgs: any[]; send(m: object): void; views(): any[]; last(t: string): any };

function connect(hub: Hub): FakeConn {
  const fc = { msgs: [] as any[] } as FakeConn;
  const conn: Conn = { send: (text) => fc.msgs.push(JSON.parse(text)), close: () => {} };
  const h = hub.connect(conn);
  fc.send = (m) => h.message(JSON.stringify(m));
  fc.views = () => fc.msgs.filter((m) => m.t === "view").map((m) => m.view);
  fc.last = (t) => fc.msgs.filter((m) => m.t === t).at(-1);
  return fc;
}

const tick = async (n = 3) => { for (let i = 0; i < n; i++) await new Promise<void>((r) => setImmediate(r)); };

/** A room with `n` players and the given settings, not started. */
async function room(hub: Hub, n: number, settings: Record<string, unknown> = QUICK, practice = false, demo = false) {
  const host = connect(hub);
  host.send({ t: "create", passcode: PASS, token: "host-tab", ...(practice ? { practice: true } : {}), ...(demo ? { demo: true, demoId: "d" } : {}) });
  const code = host.last("welcome").code as string;
  const players: FakeConn[] = [];
  for (let i = 0; i < n; i++) {
    const p = connect(hub);
    p.send({ t: "join", code, token: `tok-${code}-${i}`, nickname: `P${i}` });
    players.push(p);
  }
  host.send({ t: "cmd", cmd: "settings", settings });
  await tick();
  return { host, code, players };
}

const pidOf = (c: FakeConn) => c.last("welcome").pid as string;
const view = (host: FakeConn) => host.views().at(-1);
/** The player connection holding the bomb. */
const onTurn = (host: FakeConn, players: FakeConn[]) => players.find((p) => pidOf(p) === view(host).mode.current)!;

/** Starts the game; `during` runs with the game playing; then every bomb goes off until there is a winner. */
async function play(r: Awaited<ReturnType<typeof room>>, clock: ReturnType<typeof makeDeps>["clock"], during: () => Promise<void> | void = () => {}) {
  r.host.send({ t: "cmd", cmd: "start" });
  assert.deepEqual(r.host.last("result"), { t: "result", ok: true });
  await tick();
  await during();
  for (let i = 0; i < 400 && view(r.host).phase !== "results"; i++) await clock.advance(1000);
  await tick();
  assert.equal(view(r.host).phase, "results");
}

const saved = (store: ReturnType<typeof memoryStore>): Counts | null => {
  const raw = store.raw.get("counts");
  return raw === undefined ? null : cleanCounts(raw);
};
const sumGroups = (c: Counts) => {
  const out: Record<string, number[]> = {};
  for (const s of Object.values(c.groups)) for (const [k, row] of Object.entries(s)) {
    out[k] ??= new Array(24).fill(0);
    row.forEach((n, i) => { out[k][i] += n; });
  }
  return out;
};

// ---- counted games ----

test("a 4-player Classic game played to a winner is saved once, with the right group rows", async () => {
  const { hub, clock, events, store } = makeHub();
  const r = await room(hub, 4);
  const asked: string[] = [];
  r.host.send({ t: "cmd", cmd: "start" });
  await tick();
  for (let i = 0; i < 40 && view(r.host).phase !== "results"; i++) {
    const v = view(r.host);
    if (v.phase === "playing" && v.prompt && asked.length === 0) asked.push(`${v.prompt.type}:${v.prompt.text}`);
    await clock.advance(5000);
    const after = view(r.host);
    if (after.phase === "playing" && after.prompt) asked.push(`${after.prompt.type}:${after.prompt.text}`);
  }
  await tick();
  assert.equal(view(r.host).phase, "results");
  // Two saves: the week at its start, the game at its end.
  assert.equal(events.filter((e) => e === "counts-saved").length, 2);
  const c = saved(store)!;
  assert.ok(c, "saved");
  const groups = sumGroups(c);
  // Three explosions (four players, one life each), each a full 5 s fuse: turns 1, exploded at 5-10 s (index 9).
  const turns = Object.values(groups).reduce((n, row) => n + row[0], 0);
  assert.equal(turns, 3);
  const first = groups[asked[0]];
  assert.ok(first, `a row for ${asked[0]}`);
  assert.ok(first[0] >= 1 && first[9] === first[0] && first[1] === 0, JSON.stringify(first));
  const games = Object.values(c.games.classic).flat().flat().reduce((a, b) => a + b, 0);
  assert.equal(games, 1);
  await tick();
  assert.equal(events.filter((e) => e === "counts-saved").length, 2, "the game saved once");
});

test("a Random game counts too", async () => {
  const { hub, clock, store } = makeHub();
  const r = await room(hub, 4, { ...QUICK, mode: "random" });
  await play(r, clock);
  const c = saved(store)!;
  assert.equal(Object.values(c.games.random).flat().flat().reduce((a, b) => a + b, 0), 1);
});

test("a 3-player game and a practice room's game save nothing, not even a week", async () => {
  const { hub, clock, store, events } = makeHub();
  await play(await room(hub, 3), clock);
  await play(await room(hub, 4, QUICK, true), clock);
  assert.equal(store.raw.has("counts"), false);
  assert.ok(!events.includes("counts-saved"));
});

// ---- games per week (the wordfire.no batch) ----

/** The saved counts without their weeks: what every other part of the stats holds. */
const withoutWeeks = (c: Counts) => ({ ...c, weeks: emptyCounts().weeks });

test("an Everyone at once game adds one game to this week, and nothing else", async () => {
  const { hub, clock, store, events } = makeHub();
  const every = await room(hub, 4, { mode: "everyone", startLives: 1, maxLives: 1 });
  every.host.send({ t: "cmd", cmd: "start" });
  await tick();
  const week = weekOf(clock.now());
  every.host.send({ t: "cmd", cmd: "end" });
  for (let i = 0; i < 60 && view(every.host).phase !== "results"; i++) await clock.advance(1000);
  await tick();
  const c = saved(store)!;
  assert.deepEqual({ ...c.weeks }, { [week]: 1 });
  assert.deepEqual(withoutWeeks(c), emptyCounts(), "nothing typed in it is counted");
  assert.equal(events.filter((e) => e === "counts-saved").length, 1);
});

test("a Classic game counts in this week when it starts, before it ends, and once", async () => {
  const { hub, clock, store } = makeHub();
  const r = await room(hub, 4);
  r.host.send({ t: "cmd", cmd: "start" });
  await tick();
  const week = weekOf(clock.now());
  assert.equal(view(r.host).phase, "playing");
  assert.deepEqual({ ...saved(store)!.weeks }, { [week]: 1 }, "counted at the start");
  for (let i = 0; i < 400 && view(r.host).phase !== "results"; i++) await clock.advance(1000);
  await tick();
  const c = saved(store)!;
  assert.deepEqual({ ...c.weeks }, { [week]: 1 }, "still once at the end");
  assert.equal(Object.values(c.games.classic).flat().flat().reduce((a, b) => a + b, 0), 1, "the other counts as before");
});

test("End game and Sudden death: each game counts once in its week", async () => {
  const { hub, clock, store } = makeHub();
  const r = await room(hub, 4, { ...QUICK, startLives: 3, maxLives: 3 });
  r.host.send({ t: "cmd", cmd: "start" });
  await tick();
  r.host.send({ t: "cmd", cmd: "end" });
  await tick();
  assert.equal(view(r.host).phase, "results");
  r.host.send({ t: "cmd", cmd: "playAgain" });
  await tick();
  r.host.send({ t: "cmd", cmd: "start" });
  await tick();
  r.host.send({ t: "cmd", cmd: "suddenDeath" });
  await tick();
  for (let i = 0; i < 400 && view(r.host).phase !== "results"; i++) await clock.advance(1000);
  await tick();
  assert.deepEqual(Object.values(saved(store)!.weeks), [2]);
});

test("a week ends on Sunday by the server's clock: a game on Monday counts in the next week", async () => {
  const { hub, clock, store } = makeHub();
  // The fake clock starts on Thursday 1 January 1970: move it to Sunday 23:58 UTC.
  await clock.advance(Date.UTC(1970, 0, 4, 23, 58) - clock.now());
  const r = await room(hub, 4, { ...QUICK, startLives: 3, maxLives: 3 });
  r.host.send({ t: "cmd", cmd: "start" });
  await tick();
  r.host.send({ t: "cmd", cmd: "end" });
  await clock.advance(3 * 60_000);
  await tick();
  r.host.send({ t: "cmd", cmd: "playAgain" });
  await tick();
  r.host.send({ t: "cmd", cmd: "start" });
  await tick();
  assert.deepEqual({ ...saved(store)!.weeks }, { "1969-12-29": 1, "1970-01-05": 1 });
});

test("a demo room's games are never counted", async () => {
  const { hub, clock, store, events } = makeHub();
  await play(await room(hub, 4, QUICK, false, true), clock);
  assert.equal(events.filter((e) => e === "counts-saved").length, 0);
  assert.equal(saved(store), null);
});

test("the control view says practice: true only for the practice room", async () => {
  const { hub } = makeHub();
  const plain = await room(hub, 0);
  const practice = await room(hub, 0, QUICK, true);
  for (const [r, want] of [[plain, false], [practice, true]] as const) {
    const ctl = connect(hub);
    ctl.send({ t: "control", code: r.code, passcode: PASS, token: "ctl" });
    await tick();
    assert.equal(view(ctl).practice, want);
    assert.equal(view(r.host).practice, undefined, "never on the projector");
  }
});

// ---- refused words ----

/** The player on turn types `word` (refused as not a word). */
const refuse = (r: Awaited<ReturnType<typeof room>>, ...ws: string[]) => () => {
  const p = onTurn(r.host, r.players);
  for (const w of ws) {
    p.send({ t: "submit", word: w });
    assert.equal(p.last("result").reason, "not-a-word", w);
  }
};

test("one room typing the same word in two games counts 1 room; three rooms count 3", async () => {
  const { hub, clock, store } = makeHub();
  const a = await room(hub, 4);
  await play(a, clock, refuse(a, "zorp"));
  a.host.send({ t: "cmd", cmd: "playAgain" });
  a.host.send({ t: "cmd", cmd: "settings", settings: QUICK });
  await tick();
  await play(a, clock, refuse(a, "zorp"));
  await tick();
  assert.deepEqual(saved(store)!.refused.zorp?.slice(0, 1), [2]);
  assert.equal(saved(store)!.refused.zorp[2], 1);
  for (let i = 0; i < 2; i++) {
    const b = await room(hub, 4);
    await play(b, clock, refuse(b, "zorp"));
  }
  await tick();
  assert.deepEqual(saved(store)!.refused.zorp, [4, 0, 3]);
});

test("a room whose students type 250 new nonsense words adds 200", async () => {
  const { hub, clock, store } = makeHub();
  const r = await room(hub, 4, { ...QUICK, turnTime: 30 });
  const nonsense = Array.from({ length: 250 }, (_, i) => "zq" + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26)));
  await play(r, clock, () => {
    const p = onTurn(r.host, r.players);
    for (let i = 0; i < nonsense.length; i += 10) {
      for (const w of nonsense.slice(i, i + 10)) p.send({ t: "submit", word: w });
      clock.jump(1000); // past the rate limit, without firing the fuse
    }
  });
  await tick();
  assert.equal(Object.keys(saved(store)!.refused).length, 200);
});

test("a word on the nickname block list is never counted, even when the answer list doesn't block it", async () => {
  // A checker that blocks nothing: "damn" is refused as not a word, and only the hub's nickname list stops it.
  const checker = createWordChecker({ dictionary: fixtureWords, known: fixtureWords, everyday: fixtureWords, blocked: [] });
  const { hub, clock, store } = makeHub({ checker });
  const r = await room(hub, 4);
  await play(r, clock, refuse(r, "damn", "dritt", "zorp"));
  await tick();
  const c = saved(store)!;
  assert.deepEqual(Object.keys(c.refused), ["zorp"]);
});

test("a keeper whose save throws doesn't stop the game or the next game", async () => {
  class Broken extends CountKeeper {
    override save(): Promise<void> { throw new Error("broken"); }
  }
  const store = memoryStore();
  const keeper = new Broken({ store, target: "test", log: () => {} });
  const { hub, clock, events } = makeHub({ keeper });
  const r = await room(hub, 4);
  await play(r, clock);
  assert.ok(events.includes("counts-error"));
  r.host.send({ t: "cmd", cmd: "playAgain" });
  r.host.send({ t: "cmd", cmd: "settings", settings: QUICK });
  await tick();
  await play(r, clock);
  // Each game's start (its week) and its end fail to save.
  assert.equal(events.filter((e) => e === "counts-error").length, 4);
  const c = await keeper.current();
  assert.equal(Object.values(c.games.classic).flat().flat().reduce((a, b) => a + b, 0), 2, "both games were added");
});

test("a room closed mid-game is in its week (counted at the start) and in nothing else", async () => {
  const { hub, clock, store } = makeHub();
  const r = await room(hub, 4);
  r.host.send({ t: "cmd", cmd: "start" });
  await clock.advance(5000); // one explosion: a turn in the tally
  r.host.send({ t: "cmd", cmd: "pause" });
  await tick();
  assert.equal(view(r.host).phase, "paused");
  await clock.advance(31 * 60_000); // the paused room goes idle and closes, ending the game
  await tick();
  assert.equal(hub.roomCount(), 0);
  const c = saved(store)!;
  assert.deepEqual(Object.values(c.weeks), [1]);
  assert.deepEqual(withoutWeeks(c), emptyCounts(), "its turns are dropped, as before");
});

// ---- the stats page ----

async function statsReply(c: FakeConn, msg: object) {
  const before = c.msgs.length;
  c.send(msg);
  await tick(5);
  return c.msgs.slice(before);
}

test("stats with the right passcode answers with the view", async () => {
  const { hub, clock } = makeHub();
  const r = await room(hub, 4);
  await play(r, clock);
  await tick();
  const c = connect(hub);
  const [m] = await statsReply(c, { t: "stats", passcode: PASS });
  assert.equal(m.t, "stats");
  assert.equal(m.view.counting, "test");
  assert.ok(m.view.groups.length > 0);
  assert.ok(m.view.groups.every((g: { level: string }) => typeof g.level === "string"));
  assert.equal(c.last("welcome"), undefined, "not bound to anything");
});

test("stats with a wrong passcode: wrong-passcode, through the host screen's limiter", async () => {
  const { hub } = makeHub();
  const c = connect(hub);
  for (let i = 0; i < 5; i++) assert.deepEqual(await statsReply(c, { t: "stats", passcode: "nope" }), [{ t: "error", reason: "wrong-passcode" }]);
  assert.deepEqual(await statsReply(c, { t: "stats", passcode: PASS }), [{ t: "error", reason: "too-many-attempts" }]);
  assert.deepEqual(await statsReply(c, { t: "create", passcode: PASS, token: "t" }), [{ t: "error", reason: "too-many-attempts" }]);
});

test("stats with a valid host key answers; a bad one is bad-host-key", async () => {
  const { hub, clock } = makeHub();
  const c = connect(hub);
  const key = makeHostKey(PASS, clock.now(), randomBytes(16));
  const [m] = await statsReply(c, { t: "stats", hostKey: key });
  assert.equal(m.t, "stats");
  assert.deepEqual(await statsReply(c, { t: "stats", hostKey: makeHostKey("other", clock.now(), randomBytes(16)) }), [{ t: "error", reason: "bad-host-key" }]);
});

test("stats without a keeper is no-counting", async () => {
  const { hub } = makeHub({ keeper: null });
  const c = connect(hub);
  assert.deepEqual(await statsReply(c, { t: "stats", passcode: PASS }), [{ t: "error", reason: "no-counting" }]);
  assert.deepEqual(await statsReply(c, { t: "statsReset", passcode: PASS }), [{ t: "error", reason: "no-counting" }]);
});

test("stats when the store can't be read: stats-unavailable, logged as stats-error", async () => {
  const store: CountStore = { read: async () => { throw new Error("down"); }, write: async () => true };
  const { hub, events } = makeHub({ store });
  const c = connect(hub);
  assert.deepEqual(await statsReply(c, { t: "stats", passcode: PASS }), [{ t: "error", reason: "stats-unavailable" }]);
  assert.ok(events.includes("stats-error"));
});

test("a stats answer to a closed connection doesn't throw out of the hub", async () => {
  const { deps } = makeDeps(3);
  const events: string[] = [];
  const hub = new Hub({
    deps,
    words: { checker: makeTestChecker(), bank: createPromptBank(fixturePrompts), blockedNames: fixtureBlocked, rarity: () => 1 },
    passcode: PASS,
    log: (e) => events.push(e),
    counting: new CountKeeper({ store: memoryStore(), target: "test", log: () => {} }),
  });
  let closed = false;
  const h = hub.connect({ send: () => { if (closed) throw new Error("closed"); }, close: () => {} });
  h.message(JSON.stringify({ t: "stats", passcode: PASS }));
  closed = true;
  h.closed();
  await tick(5);
  assert.ok(events.includes("send-error"));
});

test("statsReset with the typed passcode empties the counts and answers with the fresh view", async () => {
  const { hub, clock, store } = makeHub();
  const r = await room(hub, 4);
  await play(r, clock);
  await tick();
  const before = saved(store)!;
  const c = connect(hub);
  const [m] = await statsReply(c, { t: "statsReset", passcode: PASS });
  assert.equal(m.t, "stats");
  assert.deepEqual(m.view.groups, []);
  assert.deepEqual(saved(store), emptyCounts());
  assert.deepEqual(cleanCounts(store.raw.get("counts-previous")), before);
  assert.deepEqual(await statsReply(c, { t: "statsReset", passcode: "nope" }), [{ t: "error", reason: "wrong-passcode" }]);
  assert.deepEqual(await statsReply(c, { t: "statsReset", hostKey: makeHostKey(PASS, clock.now(), randomBytes(16)) }), [{ t: "error", reason: "bad-message" }]);
});

test("a stats request from a player in a room keeps them in it", async () => {
  const { hub } = makeHub();
  const r = await room(hub, 1);
  const p = r.players[0];
  const [m] = await statsReply(p, { t: "stats", passcode: PASS });
  assert.equal(m.t, "stats");
  p.send({ t: "avatar", avatar: 3 });
  assert.deepEqual(p.last("result"), { t: "result", ok: true, kind: "avatar" });
});

// ---- health ----

test("health has counting in its 200 body, off by default", () => {
  const words = { dictionary: 1, known: 2, beginner: 5, blockedWords: 3, blockedNames: 4 };
  assert.deepEqual(health(words, 3, 1000, "unknown", "live").body, { ok: true, words, rooms: 3, startedAt: 1000, counting: "live", hostLink: "off" });
  assert.equal((health(words, 3, 1000).body as { counting: string }).counting, "off");
  assert.deepEqual(health(null, 3, 1000, "ENOENT", "live").body, { ok: false, error: "words-not-loaded", kind: "ENOENT" });
});

test("asking for stats from a room's connection doesn't keep the room open", async () => {
  const { hub, clock } = makeHub();
  const r = await room(hub, 0);
  await clock.advance(29 * 60_000);
  await statsReply(r.host, { t: "stats", passcode: PASS });
  await clock.advance(2 * 60_000);
  assert.equal(hub.roomCount(), 0);
});
