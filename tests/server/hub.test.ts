import { test } from "node:test";
import assert from "node:assert/strict";
import { Hub, MAX_ROOMS, IDLE_MS, DEMO_IDLE_MS } from "../../src/server/hub.ts";
import type { Conn, ConnHandle } from "../../src/server/hub.ts";
import { passcodeMatches, AttemptLimiter, makeHostKey, hostKeyValid, HOST_KEY_MAX_AGE_MS, makeTeacherKey, teacherKeyValid, linkSecretUsable } from "../../src/server/passcode.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import { NO_BELLS } from "../../src/engine/bells.ts";
import { createWordChecker } from "../../src/engine/words.ts";
import { makeDeps, makeTestChecker, fixturePrompts, fixtureBlocked } from "../engine/helpers.ts";

const PASS = "secret";

const LINK = "teacher-link-secret-1234";

function makeHub(...args: [passcode?: string | undefined, linkSecret?: string | undefined]) {
  const passcode = args.length > 0 ? args[0] : PASS;
  const linkSecret = args[1];
  const { deps, clock } = makeDeps(3);
  const events: string[] = [];
  const hub = new Hub({
    deps,
    words: { checker: makeTestChecker(), bank: createPromptBank(fixturePrompts), blockedNames: fixtureBlocked, rarity: () => 1 },
    passcode,
    linkSecret,
    log: (e) => events.push(e),
    bells: NO_BELLS, // the turns start at once here; tests/server/hub-bells.test.ts has the real waits
  });
  return { hub, clock, events };
}

type FakeConn = ConnHandle & { msgs: any[]; closedWith?: [number, string]; send(m: object): void; views(): any[]; last(t: string): any; clear(): void };

function connect(hub: Hub): FakeConn {
  const fc = { msgs: [] as any[] } as FakeConn;
  const conn: Conn = {
    send: (text) => fc.msgs.push(JSON.parse(text)),
    close: (code, reason) => { fc.closedWith = [code, reason]; },
  };
  const h = hub.connect(conn);
  fc.message = h.message;
  fc.closed = h.closed;
  fc.send = (m) => h.message(JSON.stringify(m));
  fc.views = () => fc.msgs.filter((m) => m.t === "view").map((m) => m.view);
  fc.last = (t) => fc.msgs.filter((m) => m.t === t).at(-1);
  fc.clear = () => { fc.msgs.length = 0; };
  return fc;
}

const tick = () => new Promise<void>((r) => setImmediate(r));

async function hostRoom(hub: Hub) {
  const host = connect(hub);
  host.send({ t: "create", passcode: PASS, token: "host-tab" });
  await tick();
  const w = host.last("welcome");
  return { host, code: w.code as string, hostToken: w.hostToken as string };
}

async function joinPlayer(hub: Hub, code: string, nickname: string, token = `tok-${nickname}`) {
  const c = connect(hub);
  c.send({ t: "join", code, token, nickname });
  await tick();
  return c;
}

// ---- passcode helpers ----

test("passcodeMatches compares exactly, whatever the lengths", () => {
  assert.equal(passcodeMatches("secret", "secret"), true);
  assert.equal(passcodeMatches("secreT", "secret"), false);
  assert.equal(passcodeMatches("secret-and-more", "secret"), false);
  assert.equal(passcodeMatches("", "secret"), false);
});

test("AttemptLimiter counts only failures: 5 per key and 30 in all per minute", () => {
  const lim = new AttemptLimiter();
  for (let i = 0; i < 4; i++) lim.fail("a", 1000);
  assert.equal(lim.blocked("a", 1000), false);
  lim.fail("a", 1000);
  assert.equal(lim.blocked("a", 1000), true);
  assert.equal(lim.blocked("b", 1000), false);
  assert.equal(lim.blocked("a", 61_000), false);
  lim.forget("a");
  assert.equal(lim.blocked("a", 1000), false);
  const all = new AttemptLimiter();
  for (let i = 0; i < 30; i++) all.fail(`k${i}`, 1000);
  assert.equal(all.blocked("fresh", 1000), true);
  assert.equal(all.blocked("fresh", 61_000), false);
});

// ---- creating a room ----

test("create with wrong passcode is refused, 6th attempt is too-many-attempts", async () => {
  const { hub } = makeHub();
  const c = connect(hub);
  for (let i = 0; i < 5; i++) {
    c.send({ t: "create", passcode: "wrong", token: "t" });
    assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "wrong-passcode" });
  }
  c.send({ t: "create", passcode: "wrong", token: "t" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "too-many-attempts" });
  c.send({ t: "create", passcode: PASS, token: "t" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "too-many-attempts" });
  assert.equal(hub.roomCount(), 0);
});

test("a correct passcode after 4 wrong ones on the same connection succeeds", () => {
  const { hub } = makeHub();
  const c = connect(hub);
  for (let i = 0; i < 4; i++) c.send({ t: "create", passcode: "wrong", token: "t" });
  c.send({ t: "create", passcode: PASS, token: "t" });
  assert.equal(c.msgs.at(-1).t, "welcome");
  const ctl = connect(hub);
  for (let i = 0; i < 4; i++) ctl.send({ t: "control", code: c.msgs.at(-1).code, passcode: "wrong", token: "p" });
  ctl.send({ t: "control", code: c.msgs.at(-1).code, passcode: PASS, token: "p" });
  assert.equal(ctl.msgs.at(-1).t, "welcome");
});

test("31 wrong attempts over 7 connections block an 8th connection until 60 s pass", async () => {
  const { hub, clock } = makeHub();
  const conns = Array.from({ length: 7 }, () => connect(hub));
  for (let i = 0; i < 31; i++) conns[i % 7].send({ t: "create", passcode: "wrong", token: "t" });
  const fresh = connect(hub);
  fresh.send({ t: "create", passcode: PASS, token: "t" });
  assert.deepEqual(fresh.msgs.at(-1), { t: "error", reason: "too-many-attempts" });
  fresh.send({ t: "control", code: "ABCD", passcode: PASS, token: "t" });
  assert.deepEqual(fresh.msgs.at(-1), { t: "error", reason: "too-many-attempts" });
  await clock.advance(60_000);
  fresh.send({ t: "create", passcode: PASS, token: "t" });
  assert.equal(fresh.msgs.at(-1).t, "welcome");
});

/** 30 wrong passcodes over 6 connections: the server-wide limit is reached. */
function floodWrongPasscodes(hub: Hub) {
  for (let i = 0; i < 6; i++) {
    const c = connect(hub);
    for (let j = 0; j < 5; j++) c.send({ t: "create", passcode: "wrong", token: "t" });
  }
}

test("a valid host key gets in while wrong passcodes block everyone", async () => {
  const { hub, clock } = makeHub();
  const { code } = await hostRoom(hub);
  floodWrongPasscodes(hub);
  const hostKey = makeHostKey(PASS, clock.now(), Buffer.alloc(16));
  const creator = connect(hub);
  creator.send({ t: "create", hostKey, token: "t" });
  assert.equal(creator.msgs.at(-1).t, "welcome");
  const projector = connect(hub);
  projector.send({ t: "host", code, hostKey, token: "t2" });
  assert.equal(projector.msgs.at(-1).t, "welcome");
  const stats = connect(hub);
  stats.send({ t: "stats", hostKey });
  assert.deepEqual(stats.msgs.at(-1), { t: "error", reason: "no-counting" });
});

test("during a block a typed passcode and a wrong key are still refused", async () => {
  const { hub, clock } = makeHub();
  floodWrongPasscodes(hub);
  const c = connect(hub);
  c.send({ t: "create", passcode: PASS, token: "t" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "too-many-attempts" });
  c.send({ t: "create", hostKey: "v1.x.y.z", token: "t" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "too-many-attempts" });
  await clock.advance(60_000);
  c.send({ t: "create", passcode: PASS, token: "t" });
  assert.equal(c.msgs.at(-1).t, "welcome");
});

test("a wrong host key still counts towards the limit", () => {
  const { hub } = makeHub();
  const c = connect(hub);
  for (let i = 0; i < 5; i++) c.send({ t: "create", hostKey: "v1.x.y.z", token: "t" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "bad-host-key" });
  c.send({ t: "create", passcode: PASS, token: "t" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "too-many-attempts" });
});

test("a closed connection's limiter entry is deleted", () => {
  const { hub } = makeHub();
  const limiter = (hub as any).limiter as AttemptLimiter;
  const forgotten: string[] = [];
  const forget = limiter.forget.bind(limiter);
  limiter.forget = (key: string) => { forgotten.push(key); forget(key); };
  const c = connect(hub);
  c.send({ t: "create", passcode: "wrong", token: "t" });
  c.closed();
  assert.equal(forgotten.length, 1);
});

test("create with no passcode configured is refused with no-passcode-set", () => {
  for (const passcode of [undefined, ""]) {
    const { hub } = makeHub(passcode);
    const c = connect(hub);
    c.send({ t: "create", passcode: "", token: "t" });
    assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "no-passcode-set" });
    assert.equal(hub.roomCount(), 0);
  }
});

test("create with settings makes the room with them", async () => {
  const { hub } = makeHub();
  const host = connect(hub);
  host.send({ t: "create", passcode: PASS, token: "host-tab", settings: { mode: "random", preset: "gentle", theme: "enamel" } });
  assert.equal(host.msgs[0].t, "welcome");
  await tick();
  const v = host.views()[0];
  assert.equal(v.setup.mode, "random");
  assert.equal(v.setup.preset, "gentle");
  assert.equal(v.theme, "enamel");
});

test("create returns welcome with code and hostToken; projector gets a lobby view", async () => {
  const { hub } = makeHub();
  const host = connect(hub);
  host.send({ t: "create", passcode: PASS, token: "host-tab" });
  const w = host.msgs[0];
  assert.equal(w.t, "welcome");
  assert.equal(w.role, "host");
  assert.match(w.code, /^[A-Z]{4}$/);
  assert.match(w.hostToken, /^[0-9a-f-]{36}$/);
  assert.equal(w.pid, undefined);
  await tick();
  const views = host.views();
  assert.equal(views.length, 1);
  assert.equal(views[0].phase, "lobby");
  assert.equal(views[0].code, w.code);
  assert.equal(hub.roomCount(), 1);
});

// ---- joining and reconnecting ----

test("player joins with code and nickname; host sees them in the next view", async () => {
  const { hub } = makeHub();
  const { host, code } = await hostRoom(hub);
  host.clear();
  const p = connect(hub);
  p.send({ t: "join", code, token: "tok-ola", nickname: "Ola" });
  const w = p.msgs[0];
  assert.equal(w.t, "welcome");
  assert.equal(w.role, "player");
  assert.equal(w.code, code);
  assert.equal(typeof w.pid, "string");
  assert.equal(w.hostToken, undefined);
  await tick();
  assert.deepEqual(host.views().at(-1).players.map((x: any) => x.nickname), ["Ola"]);
  assert.equal(p.views().at(-1).me.nickname, "Ola");
});

test("join errors: unknown room and engine refusals", async () => {
  const { hub } = makeHub();
  const { code } = await hostRoom(hub);
  const p = connect(hub);
  p.send({ t: "join", code: code === "ZZZZ" ? "YYYY" : "ZZZZ", token: "t", nickname: "Ola" });
  assert.deepEqual(p.msgs.at(-1), { t: "error", reason: "no-room" });
  p.send({ t: "join", code, token: "t", nickname: "damn" });
  assert.deepEqual(p.msgs.at(-1), { t: "error", reason: "name-blocked" });
});

test("views are batched: one broadcast per room per tick", async () => {
  const { hub } = makeHub();
  const { host, code } = await hostRoom(hub);
  host.clear();
  const conns = ["Ola", "Kari", "Nora"].map((n) => {
    const c = connect(hub);
    c.send({ t: "join", code, token: `tok-${n}`, nickname: n });
    return c;
  });
  await tick();
  assert.equal(host.views().length, 1);
  assert.equal(host.views()[0].players.length, 3);
  for (const c of conns) assert.equal(c.views().length, 1);
});

test("host reconnects with host token", async () => {
  const { hub } = makeHub();
  const { host, code, hostToken } = await hostRoom(hub);
  await joinPlayer(hub, code, "Ola");
  host.closed();

  const again = connect(hub);
  again.send({ t: "host", code, token: "host-tab", hostToken });
  assert.deepEqual(again.msgs[0], { t: "welcome", role: "host", code });
  await tick();
  assert.deepEqual(again.views().at(-1).players.map((x: any) => x.nickname), ["Ola"]);

  const wrong = connect(hub);
  wrong.send({ t: "host", code, token: "x", hostToken: "not-the-token" });
  assert.deepEqual(wrong.msgs.at(-1), { t: "error", reason: "not-host" });
  await tick();
  assert.equal(wrong.views().length, 0);
});

test("projector reattaches with code and passcode: welcome with hostToken, then the projector view", async () => {
  const { hub } = makeHub();
  const { host, code, hostToken } = await hostRoom(hub);
  await joinPlayer(hub, code, "Ola");
  host.closed(); // the projector tab crashed, and its host token is gone with it

  const again = connect(hub);
  again.send({ t: "host", code, token: "new-tab", passcode: PASS });
  assert.deepEqual(again.msgs[0], { t: "welcome", role: "host", code, hostToken });
  await tick();
  const v = again.views().at(-1);
  assert.equal(v.code, code);
  assert.deepEqual(v.players.map((x: any) => x.nickname), ["Ola"]);
  assert.equal("settingDecls" in v, false); // the projector view, not the control view
  assert.equal(hub.roomCount(), 1);
});

test("projector reattach: wrong passcodes count toward the limits; unknown room after a right one", async () => {
  const { hub } = makeHub();
  const { code } = await hostRoom(hub);
  const c = connect(hub);
  for (let i = 0; i < 5; i++) {
    c.send({ t: "host", code, token: "t", passcode: "wrong" });
    assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "wrong-passcode" });
  }
  c.send({ t: "host", code, token: "t", passcode: PASS });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "too-many-attempts" });
  // The same limiter as create: the blocked connection can't create a room either.
  c.send({ t: "create", passcode: PASS, token: "t" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "too-many-attempts" });
  await tick();
  assert.equal(c.views().length, 0);

  const other = connect(hub);
  other.send({ t: "host", code: code === "ZZZZ" ? "YYYY" : "ZZZZ", token: "t", passcode: PASS });
  assert.deepEqual(other.msgs.at(-1), { t: "error", reason: "no-room" });
});

test("projector reattach with neither a host token nor a passcode is not-host", async () => {
  const { hub } = makeHub();
  const { code } = await hostRoom(hub);
  const c = connect(hub);
  c.send({ t: "host", code, token: "t" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "not-host" });
  await tick();
  assert.equal(c.views().length, 0);
});

test("projector reattach with a passcode when none is set is no-passcode-set", async () => {
  const { hub } = makeHub(undefined);
  const c = connect(hub);
  c.send({ t: "host", code: "ABCD", token: "t", passcode: "anything" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "no-passcode-set" });
});

test("control joins with passcode and receives hostToken", async () => {
  const { hub } = makeHub();
  const { code, hostToken } = await hostRoom(hub);
  const ctl = connect(hub);
  ctl.send({ t: "control", code, passcode: PASS, token: "phone" });
  assert.deepEqual(ctl.msgs[0], { t: "welcome", role: "control", code, hostToken });
  await tick();
  assert.ok(Array.isArray(ctl.views().at(-1).settingDecls));

  // A control window with the host token gets the control role, but is not sent the token again.
  const win = connect(hub);
  win.send({ t: "control", code, hostToken, token: "second-window" });
  assert.deepEqual(win.msgs[0], { t: "welcome", role: "control", code });

  const badPass = connect(hub);
  badPass.send({ t: "control", code, passcode: "nope", token: "x" });
  assert.deepEqual(badPass.msgs.at(-1), { t: "error", reason: "wrong-passcode" });
  const badToken = connect(hub);
  badToken.send({ t: "control", code, hostToken: "nope", token: "x" });
  assert.deepEqual(badToken.msgs.at(-1), { t: "error", reason: "not-host" });
});

test("two connections, one token, one player", async () => {
  const { hub } = makeHub();
  const { host, code } = await hostRoom(hub);
  const a = await joinPlayer(hub, code, "Ola", "same");
  const b = await joinPlayer(hub, code, "Ola", "same");
  assert.equal(a.last("welcome").pid, b.last("welcome").pid);
  assert.equal(host.views().at(-1).players.length, 1);

  a.clear(); b.clear();
  host.send({ t: "cmd", cmd: "lock" });
  await tick();
  assert.equal(a.views().length, 1);
  assert.equal(b.views().length, 1);

  a.closed();
  await tick();
  assert.equal(host.views().at(-1).players[0].connected, true);
  b.closed();
  await tick();
  assert.equal(host.views().at(-1).players[0].connected, false);
});

// ---- privacy ----

test("each role receives its own view", async () => {
  const { hub } = makeHub();
  const { host, code } = await hostRoom(hub);
  const ctl = connect(hub);
  ctl.send({ t: "control", code, passcode: PASS, token: "phone" });
  const p = await joinPlayer(hub, code, "Ola");
  await joinPlayer(hub, code, "Kari");

  const pv = p.views().at(-1);
  assert.equal(pv.me.nickname, "Ola");
  assert.equal(pv.settingDecls, undefined);

  const hv = host.views().at(-1);
  assert.equal(hv.me, undefined);
  assert.equal(hv.settingDecls, undefined);
  for (const pl of hv.players) { assert.equal(pl.score, undefined); assert.equal(pl.ghostPoints, undefined); }

  const cv = ctl.views().at(-1);
  assert.ok(Array.isArray(cv.settingDecls));
  assert.equal(typeof cv.players[0].score, "number");

  for (const c of [host, ctl, p]) {
    const text = JSON.stringify(c.msgs.filter((m) => m.t === "view"));
    assert.ok(!text.includes("tok-Ola") && !text.includes("tok-Kari"), "views never carry tokens");
  }
});

test("control views carry promptCounts for every band and type; other views do not", async () => {
  const { hub } = makeHub();
  const { host, code, hostToken } = await hostRoom(hub);
  const ctl = connect(hub);
  ctl.send({ t: "control", code, hostToken, token: "overlay-tab" });
  const p = await joinPlayer(hub, code, "Ola");

  const bank = createPromptBank(fixturePrompts);
  const expected: Record<string, Record<string, number>> = {};
  for (const band of ["easy", "normal", "rising", "hard"] as const) {
    expected[band] = {};
    for (const type of ["contains", "starts", "ends"] as const) expected[band][type] = bank.size(band, [type]);
  }
  const cv = ctl.views().at(-1);
  assert.deepEqual(cv.promptCounts, expected);
  assert.equal(cv.promptCounts.easy.starts, 2, "'st' (very easy) and 're' (easy) start the Easy group");
  assert.equal(host.views().at(-1).promptCounts, undefined);
  assert.equal(p.views().at(-1).promptCounts, undefined);
});

test("projector views carry lastEvent: word after an accepted word, explosion after the bomb, else null", async () => {
  const { hub, clock } = makeHub();
  const { host, code, hostToken } = await hostRoom(hub);
  const ctl = connect(hub);
  ctl.send({ t: "control", code, hostToken, token: "overlay-tab" });
  const players = [await joinPlayer(hub, code, "Ola"), await joinPlayer(hub, code, "Kari")];
  assert.equal(host.views().at(-1).lastEvent, null, "lobby");
  host.send({ t: "cmd", cmd: "settings", settings: { mode: "classic", timerStyle: "visible", turnTime: 5 } });
  host.send({ t: "cmd", cmd: "start" });
  await tick();
  const started = host.views().at(-1);
  assert.equal(started.phase, "playing");
  assert.equal(started.lastEvent, null, "starting a game is neither");

  const on = players.find((p) => p.last("welcome").pid === started.mode.current)!;
  const fits = ["station", "stone", "ring", "king", "house", "round", "return", "remember", "last", "fast", "found", "repeat", "sing", "out"]
    .find((w) => (started.prompt.type === "starts" ? w.startsWith(started.prompt.text) : started.prompt.type === "ends" ? w.endsWith(started.prompt.text) : w.includes(started.prompt.text)));
  assert.ok(fits);
  on.send({ t: "submit", word: fits });
  assert.equal(on.last("result").ok, true);
  await tick();
  assert.equal(host.views().at(-1).lastEvent, "word");

  host.clear();
  await clock.advance(5_000);
  await tick();
  assert.equal(host.views().length, 1, "one broadcast for the explosion");
  assert.equal(host.views()[0].lastEvent, "explosion");

  host.send({ t: "cmd", cmd: "lock" });
  await tick();
  assert.equal(host.views().at(-1).lastEvent, null, "the next broadcast is not another explosion");

  assert.equal(ctl.views().at(-1).lastEvent, undefined, "projector and players only");
});

test("player views carry the same lastEvent as the projector: explosion, then null", async () => {
  const { hub, clock } = makeHub();
  const { host, code } = await hostRoom(hub);
  const players = [await joinPlayer(hub, code, "Ola"), await joinPlayer(hub, code, "Kari")];
  assert.equal(players[0].views().at(-1).lastEvent, null, "lobby");
  host.send({ t: "cmd", cmd: "settings", settings: { mode: "classic", timerStyle: "visible", turnTime: 5 } });
  host.send({ t: "cmd", cmd: "start" });
  await tick();
  for (const p of players) p.clear();
  host.clear();
  await clock.advance(5_000);
  await tick();
  assert.equal(host.views().at(-1).lastEvent, "explosion");
  for (const p of players) assert.equal(p.views().at(-1).lastEvent, "explosion");
  host.send({ t: "cmd", cmd: "lock" });
  await tick();
  for (const p of players) assert.equal(p.views().at(-1).lastEvent, null, "the next broadcast is not another explosion");
});

// ---- moments and the turn's age ----

const FIXTURE_FITS = ["station", "stone", "street", "ring", "king", "thing", "house", "round", "sound", "return", "remember",
  "repeat", "last", "fast", "best", "found", "ground", "sing", "out", "plant", "about", "count"];

function fitting(prompt: { text: string; type: string }, not: string[] = []): string {
  const w = FIXTURE_FITS.find((x) => !not.includes(x) &&
    (prompt.type === "starts" ? x.startsWith(prompt.text) : prompt.type === "ends" ? x.endsWith(prompt.text) : x.includes(prompt.text)));
  assert.ok(w, `a fixture word fits ${prompt.type}:${prompt.text}`);
  return w;
}

/** A started two-player game; `on` holds the bomb in Classic. */
async function gameWith(hub: Hub, settings: Record<string, unknown>) {
  const { host, code, hostToken } = await hostRoom(hub);
  const players = [await joinPlayer(hub, code, "Ola"), await joinPlayer(hub, code, "Kari")];
  host.send({ t: "cmd", cmd: "settings", settings });
  host.send({ t: "cmd", cmd: "start" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: true });
  await tick();
  const started = host.views().at(-1);
  const pidOf = (c: FakeConn) => c.last("welcome").pid as string;
  const on = players.find((p) => pidOf(p) === started.mode.current) ?? players[0];
  const off = players.find((p) => p !== on)!;
  return { host, code, hostToken, players, started, on, off, pidOf };
}

/** Forces a broadcast without changing the game. */
async function poke(host: FakeConn) {
  host.send({ t: "cmd", cmd: "lock" });
  await tick();
  host.send({ t: "cmd", cmd: "unlock" });
  await tick();
  return host.views().at(-1);
}

const sameSet = (actual: unknown[], expected: unknown[]) =>
  assert.deepEqual(new Set(actual.map((m) => JSON.stringify(m))), new Set(expected.map((m) => JSON.stringify(m))));

test("moments: word, then explosion with hearts", async () => {
  const { hub, clock } = makeHub();
  const { host, started, on, off, pidOf, players } = await gameWith(hub, { mode: "classic", timerStyle: "visible", turnTime: 5 });
  assert.deepEqual(started.moments, [], "starting a game has no moments");
  assert.deepEqual(players[0].views().at(-1).moments, [], "laptops get moments too");
  on.send({ t: "submit", word: fitting(started.prompt) });
  assert.equal(on.last("result").ok, true);
  await tick();
  assert.deepEqual(host.views().at(-1).moments, [{ kind: "word", pid: pidOf(on) }]);
  assert.deepEqual(off.views().at(-1).moments, [{ kind: "word", pid: pidOf(on) }]);
  host.clear();
  await clock.advance(5_000);
  await tick();
  sameSet(host.views().at(-1).moments, [{ kind: "hearts", pids: [pidOf(off)] }, { kind: "explosion" }]);
  const after = await poke(host);
  assert.deepEqual(after.moments, [], "moments are not repeated");
});

test("a skip sends a hearts moment and no explosion", async () => {
  const { hub, clock } = makeHub();
  const { host, players, pidOf } = await gameWith(hub, { mode: "classic", timerStyle: "visible", turnTime: 6, exampleAnswers: true });
  await clock.advance(6_000); // a real explosion first, so the room holds example words
  await tick();
  assert.ok(host.views().at(-1).examples?.length > 0, "the explosion brought examples");
  const now = host.views().at(-1).mode.current;
  const onConn = players.find((p) => pidOf(p) === now)!;
  const onPid = pidOf(onConn);
  onConn.closed();
  await tick();
  host.clear();
  for (const p of players) p.clear();
  await clock.advance(5_000);
  await tick();
  const view = host.views().at(-1);
  assert.deepEqual(view.moments, [{ kind: "hearts", pids: [onPid] }]);
  assert.equal(view.lastEvent, null);
  assert.equal(view.examples, undefined, "the old examples do not come back after a skip");
  for (const p of players) if (p !== onConn) assert.equal(p.views().at(-1).lastEvent, null);
});

test("an explosion still sends both, and its examples", async () => {
  const { hub, clock } = makeHub();
  const { host, off, on, pidOf } = await gameWith(hub, { mode: "classic", timerStyle: "visible", turnTime: 5, exampleAnswers: true });
  void off;
  host.clear();
  await clock.advance(5_000);
  await tick();
  const view = host.views().at(-1);
  sameSet(view.moments, [{ kind: "hearts", pids: [pidOf(on)] }, { kind: "explosion" }]);
  assert.equal(view.lastEvent, "explosion");
});

test("two moments between broadcasts are both listed", async () => {
  const { hub, clock } = makeHub();
  const { host, on, pidOf } = await gameWith(hub, { mode: "classic", timerStyle: "visible", turnTime: 5 });
  host.clear();
  await clock.advance(5_000);
  await tick();
  assert.equal(host.views().length, 1, "one broadcast for the explosion");
  const ms = host.views()[0].moments;
  assert.equal(ms.length, 2);
  sameSet(ms, [{ kind: "hearts", pids: [pidOf(on)] }, { kind: "explosion" }]);
});

test("refused is broadcast only for the current Classic player and the four reasons", async () => {
  const { hub } = makeHub();
  const { host, on, off, pidOf, started } = await gameWith(hub, { mode: "classic", timerStyle: "visible", turnTime: 30 });
  host.clear();
  on.send({ t: "submit", word: "zzzz" });
  assert.deepEqual(on.last("result"), { t: "result", ok: false, reason: "not-a-word" });
  await tick();
  assert.equal(host.views().length, 1, "a refusal queues a broadcast");
  assert.deepEqual(host.views()[0].moments, [{ kind: "refused", pid: pidOf(on) }]);
  assert.deepEqual(off.views().at(-1).moments, [{ kind: "refused", pid: pidOf(on) }]);
  for (const c of [host, on, off]) assert.ok(!JSON.stringify(c.msgs.filter((m) => m.t === "view")).includes("zzzz"), "the word is never sent");

  const fitsPrompt = (w: string) => { try { return fitting(started.prompt, FIXTURE_FITS.filter((x) => x !== w)) === w; } catch { return false; } };
  const misfit = FIXTURE_FITS.find((w) => !fitsPrompt(w))!;
  for (const [word, reason] of [["damn", "blocked"], [misfit, "doesnt-match"]] as const) {
    host.clear();
    on.send({ t: "submit", word });
    assert.equal(on.last("result").reason, reason);
    await tick();
    assert.deepEqual(host.views().at(-1).moments, [{ kind: "refused", pid: pidOf(on) }], reason);
  }

  host.clear();
  off.send({ t: "submit", word: "zzzz" });
  assert.equal(off.last("result").reason, "not-a-word", "a refused silent answer");
  off.send({ t: "submit", word: misfit });
  assert.equal(off.last("result").reason, "doesnt-match", "another refused silent answer");
  on.send({ t: "submit", word: "   " });
  assert.equal(on.last("result").reason, "empty");
  await tick();
  assert.equal(host.views().length, 0, "neither queues a broadcast");
  assert.deepEqual((await poke(host)).moments, [], "and neither leaves a refused moment");

  // "used": the bomb passes, then the host skips until the new player's prompt fits the word already played.
  const word = fitting(started.prompt);
  on.send({ t: "submit", word });
  assert.equal(on.last("result").ok, true);
  await tick();
  assert.equal(host.views().at(-1).mode.current, pidOf(off));
  for (let i = 0; i < 60 && !fitsNext(host.views().at(-1).prompt, word); i++) {
    host.send({ t: "cmd", cmd: "skip" });
    await tick();
  }
  assert.ok(fitsNext(host.views().at(-1).prompt, word), "a prompt the used word fits came round");
  host.clear();
  off.send({ t: "submit", word });
  assert.equal(off.last("result").reason, "used");
  await tick();
  assert.deepEqual(host.views().at(-1).moments, [{ kind: "refused", pid: pidOf(off) }], "used");
});

const fitsNext = (prompt: { text: string; type: string }, w: string) =>
  prompt.type === "starts" ? w.startsWith(prompt.text) : prompt.type === "ends" ? w.endsWith(prompt.text) : w.includes(prompt.text);

test("a refusal in Everyone at once causes no refused moment", async () => {
  const { hub } = makeHub();
  const { host, on } = await gameWith(hub, { mode: "everyone" });
  host.clear();
  on.send({ t: "submit", word: "zzzz" });
  assert.equal(on.last("result").reason, "not-a-word");
  await tick();
  assert.equal(host.views().length, 0);
  assert.deepEqual((await poke(host)).moments, []);
});

test("all-answered once in Everyone at once", async () => {
  const { hub } = makeHub();
  const { host, players, started, pidOf } = await gameWith(hub, { mode: "everyone" });
  const word = fitting(started.prompt);
  players[0].send({ t: "submit", word });
  assert.equal(players[0].last("result").ok, true);
  await tick();
  assert.deepEqual(host.views().at(-1).moments, [{ kind: "word", pid: pidOf(players[0]) }]);
  players[1].send({ t: "submit", word });
  assert.equal(players[1].last("result").ok, true);
  await tick();
  sameSet(host.views().at(-1).moments, [{ kind: "word", pid: pidOf(players[1]) }, { kind: "all-answered" }]);
  assert.deepEqual((await poke(host)).moments, [], "not again in the same round");
});

test("win when the game ends", async () => {
  const { hub, clock } = makeHub();
  const { host, on, off, pidOf } = await gameWith(hub, { mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 1 });
  host.clear();
  await clock.advance(5_000);
  await tick();
  const v = host.views().at(-1);
  assert.equal(v.phase, "results");
  assert.deepEqual(v.results.winners, [pidOf(off)]);
  sameSet(v.moments, [{ kind: "win", pids: v.results.winners }, { kind: "hearts", pids: [pidOf(on)] }, { kind: "explosion" }]);
  assert.deepEqual((await poke(host)).moments, [], "the win is listed once");
  assert.equal((await poke(host)).turnElapsedMs, undefined, "no turn age on results");
});

test("turn age: present only for a hidden fuse, from the turn's start", async () => {
  const { hub, clock } = makeHub();
  const { started, host } = await gameWith(hub, { mode: "classic", timerStyle: "hidden" });
  assert.equal(started.turnElapsedMs, 0);
  await clock.advance(2000);
  host.send({ t: "cmd", cmd: "lock" });
  await tick();
  assert.equal(host.views().at(-1).turnElapsedMs, 2000);

  const visible = makeHub();
  const g = await gameWith(visible.hub, { mode: "classic", timerStyle: "visible" });
  assert.equal(typeof g.started.bombRemainingMs, "number");
  assert.equal(g.started.turnElapsedMs, undefined);
  assert.equal(g.players[0].views().at(-1).turnElapsedMs, undefined);

  const everyone = makeHub();
  const e = await gameWith(everyone.hub, { mode: "everyone" });
  assert.equal(e.started.turnElapsedMs, undefined, "Everyone at once has no current player");

  const lobby = makeHub();
  const l = await hostRoom(lobby.hub);
  assert.equal(l.host.views().at(-1).turnElapsedMs, undefined, "none in the lobby");
});

test("turn age is measured per turn, never from the fuse: it resets when the bomb passes, and a top-up does not reset it", async () => {
  const { hub, clock } = makeHub();
  const { host, on, off, started, pidOf } = await gameWith(hub, { mode: "classic", timerStyle: "hidden", fuseMin: 3, fuseMax: 3, minTurn: 8 });
  await clock.advance(2000);
  on.send({ t: "submit", word: fitting(started.prompt) });
  assert.equal(on.last("result").ok, true);
  await tick();
  const passed = host.views().at(-1);
  assert.equal(passed.mode.current, pidOf(off), "the bomb passed");
  assert.equal(passed.turnElapsedMs, 0, "a new turn starts at 0");
  // The fuse had at most 3 s left, under minTurn, so the engine re-armed it to 8 s just now.
  await clock.advance(1000);
  host.send({ t: "cmd", cmd: "lock" });
  await tick();
  assert.equal(host.views().at(-1).mode.current, pidOf(off));
  assert.equal(host.views().at(-1).turnElapsedMs, 1000, "it grows with the clock, not reset by the re-arm");
  await clock.advance(1500);
  host.send({ t: "cmd", cmd: "unlock" });
  await tick();
  assert.equal(host.views().at(-1).turnElapsedMs, 2500);
});

test("turn age resets when the bomb passes with no top-up, while the same fuse keeps running", async () => {
  const { hub, clock } = makeHub();
  const { host, on, off, started, pidOf } = await gameWith(hub, { mode: "classic", timerStyle: "hidden", fuseMin: 30, fuseMax: 30, minTurn: 8 });
  await clock.advance(2000);
  on.send({ t: "submit", word: fitting(started.prompt) });
  assert.equal(on.last("result").ok, true);
  await tick();
  // About 28 s are left, more than minTurn, so the engine did not re-arm: the fuse runs on across the pass.
  const passed = host.views().at(-1);
  assert.equal(passed.mode.current, pidOf(off), "the bomb passed");
  assert.equal(passed.turnElapsedMs, 0, "the new turn starts at 0, not at the fuse's 2000");
  assert.equal(off.views().at(-1).turnElapsedMs, 0);
  await clock.advance(3000);
  host.send({ t: "cmd", cmd: "lock" });
  await tick();
  assert.equal(host.views().at(-1).mode.current, pidOf(off));
  assert.equal(host.views().at(-1).turnElapsedMs, 3000, "it grows with the clock from the pass");
});

test("win from a paused game: a kick leaves one player", async () => {
  const { hub } = makeHub();
  const { host, on, off, pidOf } = await gameWith(hub, { mode: "classic", timerStyle: "hidden" });
  host.send({ t: "cmd", cmd: "pause" });
  await tick();
  assert.equal(host.views().at(-1).phase, "paused");
  host.clear();
  host.send({ t: "cmd", cmd: "kick", pid: pidOf(on) });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: true });
  await tick();
  const v = host.views().at(-1);
  assert.equal(v.phase, "results");
  assert.deepEqual(v.results.winners, [pidOf(off)]);
  assert.deepEqual(v.moments, [{ kind: "win", pids: [pidOf(off)] }]);
  assert.deepEqual(off.views().at(-1).moments, [{ kind: "win", pids: [pidOf(off)] }]);
  assert.deepEqual((await poke(host)).moments, [], "listed once");
});

test("turn age freezes while paused", async () => {
  const { hub, clock } = makeHub();
  const { host } = await gameWith(hub, { mode: "classic", timerStyle: "hidden", fuseMin: 30, fuseMax: 30 });
  await clock.advance(2000);
  host.send({ t: "cmd", cmd: "pause" });
  await tick();
  assert.equal(host.views().at(-1).phase, "paused");
  assert.equal(host.views().at(-1).turnElapsedMs, 2000);
  await clock.advance(10_000);
  host.send({ t: "cmd", cmd: "lock" });
  await tick();
  assert.equal(host.views().at(-1).turnElapsedMs, 2000, "frozen while paused");
  host.send({ t: "cmd", cmd: "resume" });
  await tick();
  assert.equal(host.views().at(-1).turnElapsedMs, 2000);
  await clock.advance(1000);
  host.send({ t: "cmd", cmd: "unlock" });
  await tick();
  assert.equal(host.views().at(-1).turnElapsedMs, 3000);
});

test("skip resets the turn age", async () => {
  const { hub, clock } = makeHub();
  const { host, started } = await gameWith(hub, { mode: "classic", timerStyle: "hidden", fuseMin: 30, fuseMax: 30 });
  await clock.advance(2000);
  host.send({ t: "cmd", cmd: "skip" });
  await tick();
  const v = host.views().at(-1);
  assert.notEqual(v.prompt.text, started.prompt.text, "a new prompt");
  assert.equal(v.mode.current, started.mode.current, "same player");
  assert.equal(v.turnElapsedMs, 0);
});

test("control views carry no moments and no turn age", async () => {
  const { hub, clock } = makeHub();
  const { host, code, hostToken, on, started } = await gameWith(hub, { mode: "classic", timerStyle: "hidden" });
  const ctl = connect(hub);
  ctl.send({ t: "control", code, hostToken, token: "overlay-tab" });
  await tick();
  await clock.advance(1000);
  on.send({ t: "submit", word: fitting(started.prompt) });
  await tick();
  assert.ok(host.views().at(-1).moments.length > 0);
  assert.ok(ctl.views().length > 0);
  for (const v of ctl.views()) {
    assert.equal(v.moments, undefined);
    assert.equal(v.turnElapsedMs, undefined);
  }
});

test("the projector view still has no score, ghostPoints, token or passcode", async () => {
  const { hub, clock } = makeHub();
  const { host, hostToken, on, off, started } = await gameWith(hub, { mode: "classic", timerStyle: "hidden", fuseMin: 5, fuseMax: 5, startLives: 1 });
  off.send({ t: "submit", word: fitting(started.prompt) }); // a silent answer scores privately
  on.send({ t: "submit", word: "zzzz" });
  await tick();
  await clock.advance(1000);
  on.send({ t: "submit", word: fitting(started.prompt) });
  await tick();
  await clock.advance(30_000);
  await tick();
  assert.equal(host.views().at(-1).phase, "results");
  const keys = new Set<string>();
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) { keys.add(k); walk(v); }
  };
  host.views().forEach(walk);
  for (const k of ["score", "ghostPoints", "token", "hostToken", "passcode"]) assert.ok(!keys.has(k), k);
  const text = JSON.stringify(host.views());
  assert.ok(!text.includes(hostToken) && !text.includes(PASS) && !text.includes("tok-Ola") && !text.includes("zzzz"));
});

// ---- playing and commands ----

async function playingRoom(hub: Hub) {
  const r = await hostRoom(hub);
  const ola = await joinPlayer(hub, r.code, "Ola");
  const kari = await joinPlayer(hub, r.code, "Kari");
  r.host.send({ t: "cmd", cmd: "settings", settings: { mode: "everyone" } });
  r.host.send({ t: "cmd", cmd: "start" });
  assert.deepEqual(r.host.msgs.at(-1), { t: "result", ok: true });
  await tick();
  return { ...r, ola, kari };
}

test("submit routes to the room and replies with result", async () => {
  const { hub } = makeHub();
  const { host, ola } = await playingRoom(hub);
  const prompt = host.views().at(-1).prompt;
  assert.ok(prompt);
  ola.send({ t: "submit", word: "qqqq" });
  assert.deepEqual(ola.msgs.at(-1), { t: "result", ok: false, reason: "not-a-word" });

  host.send({ t: "submit", word: "station" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: false, reason: "not-player" });
});

test("submit of a fitting word is accepted with its kind", async () => {
  const { hub } = makeHub();
  const { host, ola } = await playingRoom(hub);
  const prompt = host.views().at(-1).prompt;
  const words = ["station", "stone", "ring", "king", "house", "round", "return", "remember", "last", "fast",
    "found", "ground", "repeat", "sing", "out"];
  const fits = words.find((w) =>
    prompt.type === "starts" ? w.startsWith(prompt.text) : prompt.type === "ends" ? w.endsWith(prompt.text) : w.includes(prompt.text));
  assert.ok(fits, `a fixture word fits ${prompt.type}:${prompt.text}`);
  ola.send({ t: "submit", word: fits });
  const r = ola.last("result");
  assert.equal(r.ok, true);
  assert.equal(typeof r.kind, "string");
});

test("commands from a player connection are refused with not-host", async () => {
  const { hub } = makeHub();
  const { host, code } = await hostRoom(hub);
  const p = await joinPlayer(hub, code, "Ola");
  await joinPlayer(hub, code, "Kari");
  host.clear();
  p.send({ t: "cmd", cmd: "start" });
  assert.deepEqual(p.msgs.at(-1), { t: "result", ok: false, reason: "not-host" });
  p.send({ t: "cmd", cmd: "lock" });
  assert.deepEqual(p.msgs.at(-1), { t: "result", ok: false, reason: "not-host" });
  const stranger = connect(hub);
  stranger.send({ t: "cmd", cmd: "start" });
  assert.deepEqual(stranger.msgs.at(-1), { t: "result", ok: false, reason: "not-host" });
  await tick();
  assert.equal(host.views().length, 0, "room unchanged");
});

test("host commands reach the engine and reply with a result", async () => {
  const { hub } = makeHub();
  const { host, code } = await hostRoom(hub);
  host.send({ t: "cmd", cmd: "start" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: false, reason: "need-2-players" });
  host.send({ t: "cmd", cmd: "lock" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: true });
  await tick();
  assert.equal(host.views().at(-1).locked, true);
  const late = connect(hub);
  late.send({ t: "join", code, token: "late", nickname: "Late" });
  assert.deepEqual(late.msgs.at(-1), { t: "error", reason: "locked" });
  host.send({ t: "cmd", cmd: "unlock" });
  const p = await joinPlayer(hub, code, "Ola");
  const pid = p.last("welcome").pid;
  host.send({ t: "cmd", cmd: "rename", pid, nickname: "Olav" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: true });
  host.send({ t: "cmd", cmd: "rename", pid: "nobody", nickname: "Olav" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: false, reason: "not-found" });
  host.send({ t: "cmd", cmd: "kick", pid: "nobody" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: false, reason: "not-found" });
  await tick();
  assert.equal(host.views().at(-1).players[0].nickname, "Olav");
});

test("pause, resume, skip, end and play again from a control connection", async () => {
  const { hub } = makeHub();
  const { host, code } = await playingRoom(hub);
  const ctl = connect(hub);
  ctl.send({ t: "control", code, passcode: PASS, token: "phone" });
  for (const [cmd, phase] of [["pause", "paused"], ["resume", "playing"], ["skip", "playing"], ["end", "results"], ["playAgain", "lobby"]]) {
    ctl.send({ t: "cmd", cmd });
    assert.deepEqual(ctl.msgs.at(-1), { t: "result", ok: true }, cmd);
    await tick();
    assert.equal(host.views().at(-1).phase, phase, cmd);
  }
});

test("kick sends kicked and closes with 4003, and the token cannot rejoin", async () => {
  const { hub } = makeHub();
  const { host, code } = await hostRoom(hub);
  const a = await joinPlayer(hub, code, "Ola", "ola");
  const b = await joinPlayer(hub, code, "Ola", "ola");
  const pid = a.last("welcome").pid;
  host.send({ t: "cmd", cmd: "kick", pid });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: true });
  for (const c of [a, b]) {
    assert.deepEqual(c.msgs.at(-1), { t: "kicked" });
    assert.equal(c.closedWith?.[0], 4003);
  }
  a.closed(); b.closed();
  await tick();
  assert.equal(host.views().at(-1).players.length, 0);
  const back = connect(hub);
  back.send({ t: "join", code, token: "ola", nickname: "Ola" });
  assert.deepEqual(back.msgs.at(-1), { t: "error", reason: "kicked" });
});

// ---- robustness ----

test("malformed and oversized messages are ignored", async () => {
  const { hub } = makeHub();
  const { host, code } = await hostRoom(hub);
  const p = await joinPlayer(hub, code, "Ola");
  host.clear();
  for (const raw of ["nope", "{}", JSON.stringify({ t: "cmd", cmd: "boom" }), JSON.stringify({ t: "submit", word: "x".repeat(3000) })]) {
    p.message(raw);
    assert.deepEqual(p.msgs.at(-1), { t: "error", reason: "bad-message" });
    host.message(raw);
    assert.deepEqual(host.msgs.at(-1), { t: "error", reason: "bad-message" });
  }
  await tick();
  assert.equal(host.views().length, 0, "room unchanged");
});

test("rate limit drops floods", async () => {
  const { hub, clock } = makeHub();
  const { code } = await playingRoom(hub);
  const p = await joinPlayer(hub, code, "Nora");
  p.clear();
  for (let i = 0; i < 100; i++) p.send({ t: "submit", word: "qqqq" });
  const handled = p.msgs.filter((m) => m.t === "result").length;
  assert.ok(handled <= 20 && handled > 0, `handled ${handled}`);

  await clock.advance(1000);
  p.clear();
  for (let i = 0; i < 15; i++) p.send({ t: "typing", text: "st" });
  p.send({ t: "submit", word: "qqqq" });
  assert.equal(p.msgs.filter((m) => m.t === "result").length, 1, "typing beyond 10 is dropped, other messages still pass");
});

test("typing in Everyone at once sends nothing to anyone", async () => {
  const { hub } = makeHub();
  const { host, code, ola, kari } = await playingRoom(hub);
  const nora = await joinPlayer(hub, code, "Nora"); // joins mid-game as a watcher; still a connection
  await tick();
  const all = [host, ola, kari, nora];
  for (const c of all) c.clear();
  for (let i = 1; i <= 5; i++) {
    ola.send({ t: "typing", text: "st".repeat(i) });
    kari.send({ t: "typing", text: "a".repeat(i) });
  }
  await tick();
  for (const c of all) assert.equal(c.msgs.length, 0, "no view is broadcast for Everyone-at-once typing");
});

test("idle room is cleaned up and connections closed with 4004", async () => {
  const { hub, clock } = makeHub();
  const { host, code } = await hostRoom(hub);
  const p = await joinPlayer(hub, code, "Ola");
  await clock.advance(IDLE_MS - 60_000);
  p.send({ t: "typing", text: "a" }); // any valid message resets the idle timer
  await clock.advance(IDLE_MS - 1000);
  assert.equal(hub.roomCount(), 1);
  assert.equal(host.closedWith, undefined);
  await clock.advance(1000);
  assert.equal(hub.roomCount(), 0);
  assert.deepEqual(host.closedWith, [4004, "Room closed"]);
  assert.deepEqual(p.closedWith, [4004, "Room closed"]);
  const late = connect(hub);
  late.send({ t: "join", code, token: "x", nickname: "Kari" });
  assert.deepEqual(late.msgs.at(-1), { t: "error", reason: "no-room" });
});

test("two host tabs that only reconnect let the room close after 30 minutes", async () => {
  // Netlify closes each connection after 30 minutes and the page reconnects 1 s later.
  const CYCLE = IDLE_MS + 1000;
  const END = 8 * 3600_000;
  for (const delay of [2000, 60_000, 600_000]) {
    const { hub, clock } = makeHub();
    const { host, code, hostToken } = await hostRoom(hub);
    await clock.advance(delay);
    let control = connect(hub);
    control.send({ t: "control", code, token: "ctl", hostToken });
    assert.equal(control.last("welcome")?.t, "welcome");
    let projector = host;
    const events: { at: number; tab: "host" | "control" }[] = [];
    for (let k = 1; k * CYCLE < END; k++) {
      events.push({ at: k * CYCLE, tab: "host" }, { at: delay + k * CYCLE, tab: "control" });
    }
    events.sort((a, b) => a.at - b.at);
    let now = delay;
    let closedAt: number | null = null;
    for (const e of events) {
      await clock.advance(e.at - now);
      now = e.at;
      if (closedAt === null && hub.roomCount() === 0) closedAt = now;
      if (e.tab === "host") {
        projector.closed();
        projector = connect(hub);
        projector.send({ t: "host", code, token: "host-tab", hostToken });
      } else {
        control.closed();
        control = connect(hub);
        control.send({ t: "control", code, token: "ctl", hostToken });
      }
    }
    assert.ok(closedAt !== null && closedAt <= IDLE_MS + delay + 1000, `delay ${delay}: closed at ${closedAt}`);
    assert.equal(hub.roomCount(), 0, `delay ${delay}: still closed after 8 hours`);
  }
});

test("a student's laptop that only reconnects doesn't keep a room open", async () => {
  const { hub, clock } = makeHub();
  const { code } = await hostRoom(hub);
  const ola = await joinPlayer(hub, code, "Ola");
  const pid = ola.last("welcome").pid;
  await clock.advance(IDLE_MS - 1000);
  ola.closed();
  const again = await joinPlayer(hub, code, "Ola");
  assert.equal(again.last("welcome").pid, pid, "the same student is back");
  assert.ok(again.views().length > 0, "and gets views");
  await clock.advance(1000);
  assert.equal(hub.roomCount(), 0);
});

test("a new student joining keeps a room open", async () => {
  const { hub, clock } = makeHub();
  const { code } = await hostRoom(hub);
  await clock.advance(IDLE_MS - 1000);
  await joinPlayer(hub, code, "Kari");
  await clock.advance(1000);
  assert.equal(hub.roomCount(), 1);
  await clock.advance(IDLE_MS - 1000);
  assert.equal(hub.roomCount(), 0);
});

test("a refused join doesn't keep a room open", async () => {
  const { hub, clock } = makeHub();
  const { host, code } = await hostRoom(hub);
  host.send({ t: "cmd", cmd: "lock" });
  await clock.advance(IDLE_MS - 1000);
  const late = await joinPlayer(hub, code, "Kari");
  assert.deepEqual(late.last("error"), { t: "error", reason: "locked" });
  await clock.advance(1000);
  assert.equal(hub.roomCount(), 0);
});

test("a passcode reattach keeps a room open", async () => {
  const { hub, clock } = makeHub();
  const { code } = await hostRoom(hub);
  await clock.advance(IDLE_MS - 1000);
  const projector = connect(hub);
  projector.send({ t: "host", code, token: "t", passcode: PASS });
  assert.equal(projector.last("welcome")?.t, "welcome");
  await clock.advance(1000);
  assert.equal(hub.roomCount(), 1);
});

// ---- exceptions never escape the hub ----

function catchUncaught() {
  const errors: unknown[] = [];
  const onErr = (e: unknown) => errors.push(e);
  process.on("uncaughtException", onErr);
  return { errors, stop: () => process.off("uncaughtException", onErr) };
}

test("a connection whose send throws does not stop the broadcast", async () => {
  const { hub, events } = makeHub();
  const { host, code } = await hostRoom(hub);
  const thrower = connect(hub);
  thrower.send({ t: "join", code, token: "bad", nickname: "Bad" });
  const brokenConn = (hub as any).rooms.get(code).clients;
  for (const k of brokenConn) if (k.pid === thrower.last("welcome").pid) k.conn = { send() { throw new Error("socket gone"); }, close() {} };
  const p = await joinPlayer(hub, code, "Ola");
  host.clear(); p.clear();
  const caught = catchUncaught();
  try {
    host.send({ t: "cmd", cmd: "lock" });
    await tick();
  } finally { caught.stop(); }
  assert.deepEqual(caught.errors, []);
  assert.equal(host.views().length, 1);
  assert.equal(p.views().length, 1);
  assert.ok(events.includes("broadcast-error"));
});

test("idle cleanup still deletes the room when a close throws", async () => {
  const { hub, clock, events } = makeHub();
  const { host, code } = await hostRoom(hub);
  const bad = connect(hub);
  bad.send({ t: "join", code, token: "bad", nickname: "Bad" });
  for (const k of (hub as any).rooms.get(code).clients) if (k.role === "player") k.conn = { send() {}, close() { throw new Error("already closed"); } };
  await clock.advance(IDLE_MS);
  assert.equal(hub.roomCount(), 0);
  assert.deepEqual(host.closedWith, [4004, "Room closed"]);
  assert.ok(events.includes("close-error"));
});

test("room limit: 21st room is refused with server-full", () => {
  const { hub } = makeHub();
  for (let i = 0; i < MAX_ROOMS; i++) {
    const c = connect(hub);
    c.send({ t: "create", passcode: PASS, token: `h${i}` });
    assert.equal(c.msgs.at(-1).t, "welcome");
  }
  const c = connect(hub);
  c.send({ t: "create", passcode: PASS, token: "h21" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "server-full" });
  assert.equal(hub.roomCount(), MAX_ROOMS);
});

// ---- avatars ----

test("avatar: a free one is taken, another player's is refused as avatar-taken", async () => {
  const { hub } = makeHub();
  const { host, code } = await hostRoom(hub);
  const a = await joinPlayer(hub, code, "Ola");
  const b = await joinPlayer(hub, code, "Kari");
  await tick();
  const players = host.views().at(-1).players;
  const avA = players[0].avatar;
  const avB = players[1].avatar;
  b.send({ t: "avatar", avatar: avA });
  assert.deepEqual(b.msgs.at(-1), { t: "result", ok: false, reason: "avatar-taken" });
  const free = [...Array(60).keys()].find((i) => i !== avA && i !== avB)!;
  b.send({ t: "avatar", avatar: free });
  assert.deepEqual(b.msgs.at(-1), { t: "result", ok: true, kind: "avatar" });
  await tick();
  assert.equal(host.views().at(-1).players[1].avatar, free);
  assert.equal(a.views().at(-1).players[1].avatar, free, "the other player sees it too");
  assert.equal(b.views().at(-1).me.avatar, free);
});

test("avatar: changing during a game is avatar-locked; junk is a bad message; a host is not-player", async () => {
  const { hub } = makeHub();
  const { host, code, ola } = await playingRoom(hub);
  const before = host.views().at(-1).players.map((p: any) => p.avatar);
  const free = [...Array(60).keys()].find((i) => !before.includes(i))!;
  ola.send({ t: "avatar", avatar: free });
  assert.deepEqual(ola.msgs.at(-1), { t: "result", ok: false, reason: "avatar-locked" });
  for (const avatar of ["3", -1, 60, 2.5, null]) {
    ola.send({ t: "avatar", avatar });
    assert.deepEqual(ola.msgs.at(-1), { t: "error", reason: "bad-message" }, String(avatar));
  }
  host.send({ t: "avatar", avatar: free });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: false, reason: "not-player" });
  const ctl = connect(hub);
  ctl.send({ t: "control", code, passcode: PASS, token: "phone" });
  ctl.send({ t: "avatar", avatar: free });
  assert.deepEqual(ctl.msgs.at(-1), { t: "result", ok: false, reason: "not-player" });
  const stranger = connect(hub);
  stranger.send({ t: "avatar", avatar: free });
  assert.deepEqual(stranger.msgs.at(-1), { t: "result", ok: false, reason: "not-player" });
  await tick();
  assert.deepEqual(host.views().at(-1).players.map((p: any) => p.avatar), before, "nobody's avatar changed");
});

test("showWords from a control connection moves every view to words; from a player it is not-host", async () => {
  const { hub } = makeHub();
  const { host, code, ola } = await playingRoom(hub);
  host.send({ t: "cmd", cmd: "end" });
  await tick();
  assert.equal(host.views().at(-1).results.step, "awards");
  assert.equal(ola.views().at(-1).results.step, "awards");
  ola.send({ t: "cmd", cmd: "showWords" });
  assert.deepEqual(ola.msgs.at(-1), { t: "result", ok: false, reason: "not-host" });
  await tick();
  assert.equal(host.views().at(-1).results.step, "awards");
  const ctl = connect(hub);
  ctl.send({ t: "control", code, passcode: PASS, token: "phone" });
  ctl.send({ t: "cmd", cmd: "showWords" });
  assert.deepEqual(ctl.msgs.at(-1), { t: "result", ok: true });
  await tick();
  assert.equal(host.views().at(-1).results.step, "words");
  assert.equal(ola.views().at(-1).results.step, "words");
});

test("a pending step timer is cleared when the room closes", async () => {
  const { hub, clock, events } = makeHub();
  const { host } = await playingRoom(hub);
  host.send({ t: "cmd", cmd: "end" });
  await tick();
  await clock.advance(IDLE_MS + 1);
  assert.equal(hub.roomCount(), 0);
  assert.ok(!events.includes("close-error"));
  assert.equal(clock.timers.size, 0);
});

// ---- the +1 heart moment (part B) ----

const heartUps = (v: any) => (v.moments as any[]).filter((m) => m.kind === "heart-up");

test("a bonus heart sends a heart-up moment to the projector and the student", async () => {
  const { hub } = makeHub();
  const settings = { mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 2, maxLives: 3, bonusLetters: ["t"] };
  const { host, started, on, pidOf } = await gameWith(hub, settings);
  on.send({ t: "submit", word: fitting(started.prompt, FIXTURE_FITS.filter((w) => !w.includes("t"))) });
  assert.equal(on.last("result").ok, true);
  await tick();
  assert.deepEqual(heartUps(host.views().at(-1)), [{ kind: "heart-up", pids: [pidOf(on)] }]);
  assert.deepEqual(heartUps(on.views().at(-1)), [{ kind: "heart-up", pids: [pidOf(on)] }]);
  assert.deepEqual(heartUps(await poke(host)), [], "not repeated");
});

test("a saved bonus heart at full hearts sends no heart-up until it pays", async () => {
  const { hub } = makeHub();
  const settings = { mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 3, maxLives: 3, bonusLetters: ["t"] };
  const { host, started, on } = await gameWith(hub, settings);
  on.send({ t: "submit", word: fitting(started.prompt, FIXTURE_FITS.filter((w) => !w.includes("t"))) });
  await tick();
  assert.deepEqual(heartUps(host.views().at(-1)), []);
});

test("a ghost's comeback sends no heart-up moment", async () => {
  const { hub, clock } = makeHub();
  const { host, code } = await hostRoom(hub);
  const players = [];
  for (const name of ["Ola", "Kari", "Per", "Liv"]) players.push(await joinPlayer(hub, code, name));
  host.send({ t: "cmd", cmd: "settings", settings: { mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 1, maxLives: 3, comebackStreak: 2 } });
  host.send({ t: "cmd", cmd: "start" });
  await tick();
  const pidOf = (c: FakeConn) => c.last("welcome").pid as string;
  await clock.advance(5_000);
  await tick();
  const dead = host.views().at(-1).players.find((p: any) => !p.alive);
  const ghost = players.find((p) => pidOf(p) === dead.id)!;
  const used: string[] = [];
  host.clear();
  for (let round = 0; round < 2; round++) {
    const v = await poke(host);
    const w = fitting(v.prompt, used);
    used.push(w);
    ghost.send({ t: "submit", word: w });
    assert.equal(ghost.last("result").kind, "ghost");
    await tick();
    if (round === 0) {
      const onNow: FakeConn = players.find((p) => pidOf(p) === v.mode.current)!;
      const turnWord = fitting(v.prompt, used);
      used.push(turnWord);
      onNow.send({ t: "submit", word: turnWord });
      assert.equal(onNow.last("result").ok, true);
      await tick();
    }
  }
  const back = host.views().at(-1).players.find((p: any) => p.id === dead.id);
  assert.equal(back.alive, true, "the ghost came back");
  for (const v of host.views()) assert.deepEqual(heartUps(v), []);
});

test("starting a game again sends no heart-up moment", async () => {
  const { hub } = makeHub();
  const { host } = await gameWith(hub, { mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 2 });
  host.send({ t: "cmd", cmd: "end" });
  host.send({ t: "cmd", cmd: "playAgain" });
  await tick();
  host.clear();
  host.send({ t: "cmd", cmd: "start" });
  await tick();
  assert.deepEqual(host.views().at(-1).moments, []);
});

// ---- silent and ghost sparks: who, never what ----

/** Three players with silent answers on. The host's window and a control window watch. */
async function sparkGame(mode: "classic" | "everyone") {
  const { hub, clock } = makeHub();
  const { host, code, hostToken } = await hostRoom(hub);
  const control = connect(hub);
  control.send({ t: "control", code, hostToken, token: "ctl-window" });
  const players = [await joinPlayer(hub, code, "Ola"), await joinPlayer(hub, code, "Kari"), await joinPlayer(hub, code, "Per")];
  host.send({ t: "cmd", cmd: "settings", settings: { mode, timerStyle: "visible", turnTime: 5, startLives: 1, maxLives: 1, silentAnswers: true } });
  host.send({ t: "cmd", cmd: "start" });
  await tick();
  const pids = new Map(players.map((p) => [p, p.last("welcome").pid as string]));
  const pidOf = (c: FakeConn) => pids.get(c)!;
  return { hub, clock, host, control, players, pidOf, mode };
}

/** Lets the clock run until one student is knocked out, and returns that student. */
async function makeGhost(g: Awaited<ReturnType<typeof sparkGame>>): Promise<FakeConn> {
  const used: string[] = [];
  for (let i = 0; i < 12; i++) {
    if (g.mode === "everyone") {
      // The first two answer every round, so only the third loses their life.
      const prompt = g.host.views().at(-1).prompt;
      const word = fitting(prompt, used);
      used.push(word);
      for (const p of g.players.slice(0, 2)) p.send({ t: "submit", word });
      await tick();
    }
    await g.clock.advance(5_000);
    await tick();
    const dead = g.host.views().at(-1).players?.find((p: any) => !p.alive);
    if (dead) return g.players.find((p) => g.pidOf(p) === dead.id)!;
  }
  throw new Error("nobody became a ghost");
}

test("an accepted silent answer adds a silent moment for that student", async () => {
  const { host, players, pidOf } = await sparkGame("classic");
  const v = host.views().at(-1);
  const off = players.find((p) => pidOf(p) !== v.mode.current)!;
  host.clear();
  off.send({ t: "submit", word: fitting(v.prompt) });
  assert.deepEqual(off.last("result"), { t: "result", ok: true, kind: "silent" });
  await tick();
  assert.equal(host.views().length, 1, "an accepted silent answer queues a broadcast");
  assert.deepEqual(host.views()[0].moments, [{ kind: "silent", pid: pidOf(off) }]);
  assert.deepEqual(players[0].views().at(-1).moments, [{ kind: "silent", pid: pidOf(off) }], "laptops too");
  assert.deepEqual((await poke(host)).moments, [], "not repeated");
});

test("an accepted ghost answer adds a ghost moment", async () => {
  const g = await sparkGame("classic");
  const ghost = await makeGhost(g);
  const v = await poke(g.host);
  g.host.clear();
  ghost.send({ t: "submit", word: fitting(v.prompt) });
  assert.deepEqual(ghost.last("result"), { t: "result", ok: true, kind: "ghost" });
  await tick();
  assert.deepEqual(g.host.views().at(-1).moments, [{ kind: "ghost", pid: g.pidOf(ghost) }]);
});

test("ghost moment in Everyone at once", async () => {
  const g = await sparkGame("everyone");
  const ghost = await makeGhost(g);
  const v = await poke(g.host);
  g.host.clear();
  ghost.send({ t: "submit", word: fitting(v.prompt) });
  assert.equal(ghost.last("result").kind, "ghost");
  await tick();
  assert.deepEqual(g.host.views().at(-1).moments, [{ kind: "ghost", pid: g.pidOf(ghost) }]);
});

test("refused silent or ghost answers add nothing", async () => {
  const g = await sparkGame("classic");
  const v = g.host.views().at(-1);
  const off = g.players.find((p) => g.pidOf(p) !== v.mode.current)!;
  g.host.clear();
  off.send({ t: "submit", word: "zzzz" });
  assert.equal(off.last("result").ok, false);
  await tick();
  assert.equal(g.host.views().length, 0, "no broadcast");
  const ghost = await makeGhost(g);
  g.host.clear();
  ghost.send({ t: "submit", word: "zzzz" });
  assert.equal(ghost.last("result").ok, false);
  await tick();
  assert.equal(g.host.views().length, 0, "no broadcast for a refused ghost word");
  assert.deepEqual((await poke(g.host)).moments, []);
});

test("two silent answers in one broadcast are both listed", async () => {
  const { host, players, pidOf } = await sparkGame("classic");
  const v = host.views().at(-1);
  const offs = players.filter((p) => pidOf(p) !== v.mode.current);
  assert.equal(offs.length, 2);
  host.clear();
  const [a, b] = offs;
  a.send({ t: "submit", word: fitting(v.prompt) });
  b.send({ t: "submit", word: fitting(v.prompt) });
  await tick();
  assert.equal(host.views().length, 1, "one broadcast");
  assert.deepEqual(host.views()[0].moments, [{ kind: "silent", pid: pidOf(a) }, { kind: "silent", pid: pidOf(b) }]);
});

test("no view contains the silent or ghost word", async () => {
  // It looks for the word in quotes, as a whole JSON string: a bare substring could match inside another word.
  const g = await sparkGame("classic");
  const v = g.host.views().at(-1);
  const off = g.players.find((p) => g.pidOf(p) !== v.mode.current)!;
  const silentWord = fitting(v.prompt);
  const everyoneElse = (sender: FakeConn) => [g.host, g.control, ...g.players.filter((p) => p !== sender)];
  for (const c of [g.host, g.control, ...g.players]) c.clear();
  off.send({ t: "submit", word: silentWord });
  await tick();
  assert.equal(off.last("result").kind, "silent");
  for (const c of everyoneElse(off)) {
    const json = JSON.stringify(c.msgs.filter((m) => m.t === "view"));
    if (c !== g.control) assert.ok(json.includes('"silent"'), "the spark arrived (the control view carries no moments)");
    assert.ok(!json.includes(`"${silentWord}"`), "the silent word is in no other view");
  }
  // A ghost's word, seen by the host, the control window and the other laptops.
  const ghost = await makeGhost(g);
  const v2 = await poke(g.host);
  const ghostWord = fitting(v2.prompt);
  for (const c of [g.host, g.control, ...g.players]) c.clear();
  ghost.send({ t: "submit", word: ghostWord });
  await tick();
  assert.equal(ghost.last("result").kind, "ghost");
  for (const c of everyoneElse(ghost)) {
    const json = JSON.stringify(c.msgs.filter((m) => m.t === "view"));
    assert.ok(!json.includes(`"${ghostWord}"`), "the ghost word is in no other view");
  }
});

// ---- the host key ----

const KEY_SHAPE = /^v1\.[0-9a-z]+\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/;

test("makeHostKey and hostKeyValid: a key is valid for its passcode only, and not after 365 days", () => {
  const now = 1_000;
  const key = makeHostKey("test", now, Buffer.alloc(16, 7));
  assert.match(key, KEY_SHAPE);
  assert.equal(hostKeyValid(key, "test", now + 1000), true);
  assert.equal(hostKeyValid(key, "other", now + 1000), false);
  assert.equal(hostKeyValid(key, "test", now + HOST_KEY_MAX_AGE_MS + 1), false);
  const last = key.at(-1) === "A" ? "B" : "A";
  assert.equal(hostKeyValid(key.slice(0, -1) + last, "test", now + 1000), false);
  assert.equal(hostKeyValid("", "test", now), false);
  assert.equal(hostKeyValid("v1.x.y", "test", now), false);
});

// ---- the teacher key ----

const LINK_S = "a-link-secret-long-enough";

test("teacher key: valid for a year with its own secret", () => {
  const t = 1_000;
  const key = makeTeacherKey(LINK_S, t, Buffer.alloc(16, 3));
  assert.match(key, /^t1\.[0-9a-z]+\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);
  assert.equal(teacherKeyValid(key, LINK_S, t + HOST_KEY_MAX_AGE_MS - 1), true);
  assert.equal(teacherKeyValid(key, LINK_S, t + HOST_KEY_MAX_AGE_MS + 1), false);
});

test("teacher key: another secret, a passcode key or a tampered mac is refused", () => {
  const t = 1_000;
  const key = makeTeacherKey(LINK_S, t, Buffer.alloc(16, 3));
  assert.equal(teacherKeyValid(key, "another-link-secret-long", t), false);
  assert.equal(teacherKeyValid(makeHostKey(LINK_S, t, Buffer.alloc(16, 3)), LINK_S, t), false);
  const last = key.at(-1) === "A" ? "B" : "A";
  assert.equal(teacherKeyValid(key.slice(0, -1) + last, LINK_S, t), false);
  assert.equal(teacherKeyValid("", LINK_S, t), false);
});

test("a passcode key is never a teacher key and back", () => {
  const t = 1_000;
  assert.equal(hostKeyValid(makeTeacherKey(LINK_S, t, Buffer.alloc(16, 3)), LINK_S, t), false);
});

test("linkSecretUsable: only a string of at least 16 characters", () => {
  assert.equal(linkSecretUsable(undefined), false);
  assert.equal(linkSecretUsable(""), false);
  assert.equal(linkSecretUsable("a".repeat(15)), false);
  assert.equal(linkSecretUsable("a".repeat(16)), true);
});

test("create with remember returns a hostKey in welcome; without remember it doesn't", () => {
  const { hub } = makeHub();
  const a = connect(hub);
  a.send({ t: "create", passcode: PASS, token: "t1", remember: true });
  assert.match(a.last("welcome").hostKey, KEY_SHAPE);
  const b = connect(hub);
  b.send({ t: "create", passcode: PASS, token: "t2" });
  assert.equal("hostKey" in b.last("welcome"), false);
});

test("create with a valid hostKey makes a room, and its welcome has no new hostKey", () => {
  const { hub } = makeHub();
  const a = connect(hub);
  a.send({ t: "create", passcode: PASS, token: "t1", remember: true });
  const hostKey = a.last("welcome").hostKey;
  const b = connect(hub);
  b.send({ t: "create", hostKey, token: "t2" });
  const w = b.last("welcome");
  assert.equal(w.role, "host");
  assert.equal("hostKey" in w, false);
});

test("a hostKey made with another passcode is refused with bad-host-key and counts as a wrong attempt", () => {
  const { hub, events } = makeHub();
  const bad = makeHostKey("other", 0, Buffer.alloc(16, 1));
  const c = connect(hub);
  for (let i = 0; i < 5; i++) {
    c.send({ t: "create", hostKey: bad, token: "t" });
    assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "bad-host-key" });
  }
  c.send({ t: "create", hostKey: bad, token: "t" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "too-many-attempts" });
  assert.ok(events.includes("wrong-host-key"));
  assert.ok(!events.some((e) => e.includes(bad)));
});

test("host and control with a valid hostKey reattach without the passcode", async () => {
  const { hub } = makeHub();
  const a = connect(hub);
  a.send({ t: "create", passcode: PASS, token: "t1", remember: true });
  await tick();
  const { code, hostKey } = a.last("welcome");
  const h = connect(hub);
  h.send({ t: "host", code, token: "t2", hostKey });
  assert.equal(h.last("welcome").role, "host");
  assert.equal(h.last("welcome").hostToken, a.last("welcome").hostToken);
  const k = connect(hub);
  k.send({ t: "control", code, token: "t3", hostKey });
  assert.equal(k.last("welcome").role, "control");
  const w = connect(hub);
  w.send({ t: "host", code, token: "t4", hostKey: makeHostKey("other", 0, Buffer.alloc(16, 1)) });
  assert.deepEqual(w.msgs.at(-1), { t: "error", reason: "bad-host-key" });
});

test("host and control with the passcode and remember get a hostKey", async () => {
  const { hub } = makeHub();
  const { code } = await hostRoom(hub);
  const h = connect(hub);
  h.send({ t: "host", code, token: "t2", passcode: PASS, remember: true });
  assert.match(h.last("welcome").hostKey, KEY_SHAPE);
  const k = connect(hub);
  k.send({ t: "control", code, token: "t3", passcode: PASS, remember: true });
  assert.match(k.last("welcome").hostKey, KEY_SHAPE);
});

test("a hostKey with no passcode configured is refused with no-passcode-set", () => {
  const { hub } = makeHub(undefined);
  const c = connect(hub);
  c.send({ t: "create", hostKey: makeHostKey("x", 0, Buffer.alloc(16)), token: "t" });
  assert.deepEqual(c.msgs.at(-1), { t: "error", reason: "no-passcode-set" });
});

test("the hostKey never appears in a view or in any message to a player", async () => {
  const { hub } = makeHub();
  const a = connect(hub);
  a.send({ t: "create", passcode: PASS, token: "t1", remember: true });
  await tick();
  const { code, hostKey } = a.last("welcome");
  const control = connect(hub);
  control.send({ t: "control", code, token: "t3", hostKey });
  const p = await joinPlayer(hub, code, "Ola");
  await joinPlayer(hub, code, "Kari");
  await tick();
  for (const fc of [control, p]) assert.ok(!JSON.stringify(fc.msgs).includes(hostKey));
  // Only the welcome that created the key carries it.
  assert.equal(a.msgs.filter((m) => JSON.stringify(m).includes(hostKey)).length, 1);
});

test("host key age limits: 59 s ahead is accepted, 61 s refused; exactly 365 days accepted, one ms more refused", () => {
  const rnd = Buffer.alloc(16, 3);
  const key = makeHostKey("test", 100_000, rnd);
  assert.equal(hostKeyValid(key, "test", 100_000 - 59_000), true);
  assert.equal(hostKeyValid(key, "test", 100_000 - 61_000), false);
  assert.equal(hostKeyValid(key, "test", 100_000 + HOST_KEY_MAX_AGE_MS), true);
  assert.equal(hostKeyValid(key, "test", 100_000 + HOST_KEY_MAX_AGE_MS + 1), false);
});

// ---- sudden death ----

test("sudden death: the host starts it; a sudden-death moment and a hearts moment, no explosion", async () => {
  const { hub } = makeHub();
  const { host, players, pidOf } = await gameWith(hub, { mode: "classic", startLives: 3, maxLives: 3, timerStyle: "visible", turnTime: 30 });
  const pids = players.map(pidOf);
  assert.equal(host.views().at(-1).suddenDeathButton, "ready", "the projector's game bar offers it");
  host.clear();
  for (const p of players) p.clear();
  host.send({ t: "cmd", cmd: "suddenDeath" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: true });
  await tick();
  const v = host.views().at(-1);
  sameSet(v.moments, [{ kind: "sudden-death" }, { kind: "hearts", pids }]);
  assert.notEqual(v.lastEvent, "explosion");
  assert.equal(v.suddenDeath, true);
  assert.equal(v.suddenDeathButton, null);
  for (const p of players) {
    const pv = p.views().at(-1);
    sameSet(pv.moments, [{ kind: "sudden-death" }, { kind: "hearts", pids }]);
    assert.equal(pv.suddenDeath, true);
    assert.equal(pv.me.lives, 1);
    assert.equal("suddenDeathButton" in pv, false);
  }
  const after = await poke(host);
  assert.deepEqual(after.moments, [], "not repeated");
});

test("sudden death: pressed while paused, Resume brings the moments", async () => {
  const { hub } = makeHub();
  const { host, players, pidOf } = await gameWith(hub, { mode: "random", startLives: 3, maxLives: 3, timerStyle: "visible", turnTime: 30 });
  host.send({ t: "cmd", cmd: "pause" });
  await tick();
  host.send({ t: "cmd", cmd: "suddenDeath" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: true });
  await tick();
  assert.equal(host.views().at(-1).suddenDeathButton, "waiting");
  assert.deepEqual(host.views().at(-1).moments, []);
  assert.equal(players[0].views().at(-1).suddenDeath, false);
  host.clear();
  host.send({ t: "cmd", cmd: "resume" });
  await tick();
  const v = host.views().at(-1);
  sameSet(v.moments, [{ kind: "sudden-death" }, { kind: "hearts", pids: players.map(pidOf) }]);
  assert.notEqual(v.lastEvent, "explosion");
});

test("sudden death: refused in Everyone at once, with the reason, and the room keeps going", async () => {
  const { hub } = makeHub();
  const { host } = await gameWith(hub, { mode: "everyone" });
  host.send({ t: "cmd", cmd: "suddenDeath" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: false, reason: "not-allowed" });
  host.send({ t: "cmd", cmd: "suddenDeath" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: false, reason: "not-allowed" });
  const v = await poke(host);
  assert.equal(v.phase, "playing");
});

test("sudden death: a student can't send it", async () => {
  const { hub } = makeHub();
  const { host, players } = await gameWith(hub, { mode: "classic", startLives: 3 });
  players[0].send({ t: "cmd", cmd: "suddenDeath" });
  assert.deepEqual(players[0].msgs.at(-1), { t: "result", ok: false, reason: "not-host" });
  const v = await poke(host);
  assert.equal(v.suddenDeath, false);
});

// ---- the host link ----

async function linkKey(hub: Hub, secret = LINK): Promise<string> {
  const c = connect(hub);
  c.send({ t: "link", secret });
  await tick();
  return c.last("linked").hostKey as string;
}

test("link: the right secret gives a teacher key that creates, reconnects and controls", async () => {
  const { hub } = makeHub(PASS, LINK);
  const key = await linkKey(hub);
  assert.ok(key.startsWith("t1."));
  const host = connect(hub);
  host.send({ t: "create", token: "h1", hostKey: key });
  await tick();
  const w = host.last("welcome");
  assert.ok(w);
  const again = connect(hub);
  again.send({ t: "host", code: w.code, token: "h2", hostKey: key });
  await tick();
  assert.equal(again.last("welcome").role, "host");
  const ctl = connect(hub);
  ctl.send({ t: "control", code: w.code, token: "c1", hostKey: key });
  await tick();
  assert.equal(ctl.last("welcome").role, "control");
});

test("link: a teacher key never opens the stats page", async () => {
  const { hub } = makeHub(PASS, LINK);
  const key = await linkKey(hub);
  const c = connect(hub);
  for (let i = 0; i < 5; i++) {
    c.send({ t: "stats", hostKey: key });
    await tick();
    assert.equal(c.last("error").reason, "passcode-needed");
  }
  c.send({ t: "stats", passcode: "nope" });
  await tick();
  assert.equal(c.last("error").reason, "wrong-passcode");
});

test("link: a wrong secret counts towards the limits, and a right one passes while they block", async () => {
  const { hub } = makeHub(PASS, LINK);
  const c = connect(hub);
  for (let i = 0; i < 5; i++) {
    c.send({ t: "link", secret: "wrong" });
    await tick();
    assert.equal(c.last("error").reason, "wrong-link");
  }
  c.send({ t: "link", secret: "wrong" });
  await tick();
  assert.equal(c.last("error").reason, "too-many-attempts");
  c.send({ t: "link", secret: LINK });
  await tick();
  assert.ok(c.last("linked"));
});

test("link: off when the secret is missing or short", async () => {
  for (const secret of [undefined, "x".repeat(15)]) {
    const { hub } = makeHub(PASS, secret);
    const c = connect(hub);
    c.send({ t: "link", secret: "x".repeat(15) });
    await tick();
    assert.equal(c.last("error").reason, "no-host-link");
  }
});

test("link: changing the link secret ends teacher keys only", async () => {
  const { hub } = makeHub(PASS, LINK);
  const key = await linkKey(hub);
  const { hub: other } = makeHub(PASS, "another-link-secret-9999");
  const c = connect(other);
  c.send({ t: "create", token: "t", hostKey: key });
  await tick();
  assert.equal(c.last("error").reason, "bad-host-key");
  const pk = makeHostKey(PASS, 3, Buffer.alloc(16, 1));
  c.send({ t: "create", token: "t", hostKey: pk });
  await tick();
  assert.ok(c.last("welcome"));
});

test("link: works with no passcode set", async () => {
  const { hub } = makeHub(undefined, LINK);
  const key = await linkKey(hub);
  const c = connect(hub);
  c.send({ t: "create", token: "t", hostKey: key });
  await tick();
  assert.ok(c.last("welcome"));
});

test("link: the link message keeps no room open", async () => {
  const { hub, clock } = makeHub(PASS, LINK);
  const { host } = await hostRoom(hub);
  await clock.advance(IDLE_MS - 1000);
  host.send({ t: "link", secret: LINK });
  await tick();
  assert.ok(host.last("linked"));
  await clock.advance(1000);
  assert.equal(hub.roomCount(), 0);
});

test("validate: link needs a secret of 1 to 200 characters", async () => {
  const { validate } = await import("../../src/server/protocol.ts");
  assert.equal(validate(JSON.stringify({ t: "link" })), null);
  assert.equal(validate(JSON.stringify({ t: "link", secret: "" })), null);
  assert.equal(validate(JSON.stringify({ t: "link", secret: "x".repeat(201) })), null);
  assert.deepEqual(validate(JSON.stringify({ t: "link", secret: "abc" })), { t: "link", secret: "abc" });
});

// ---- demo rooms ----

async function demoRoom(hub: Hub, demoId = "demo-a", extra: object = {}) {
  const host = connect(hub);
  host.send({ t: "create", passcode: PASS, token: `host-${demoId}`, demo: true, demoId, ...extra });
  await tick();
  return { host, code: host.last("welcome")?.code as string };
}

test("a demo room is a practice room that closes after 5 minutes idle", async () => {
  const { hub, clock } = makeHub();
  const normal = await hostRoom(hub);
  const demo = await demoRoom(hub);
  assert.equal(demo.host.views().at(-1).demo, true);
  assert.equal(normal.host.views().at(-1).demo, undefined);
  const ctl = connect(hub);
  ctl.send({ t: "control", code: demo.code, token: "ctl", passcode: PASS });
  await tick();
  assert.equal(ctl.views().at(-1).practice, true);
  assert.equal(ctl.views().at(-1).demo, true);
  await clock.advance(DEMO_IDLE_MS - 1000);
  assert.equal(demo.host.closedWith, undefined);
  await clock.advance(1000);
  assert.deepEqual(demo.host.closedWith, [4004, "Room closed"]);
  assert.equal(normal.host.closedWith, undefined);
  assert.equal(hub.roomCount(), 1);
});

test("a demo room ignores the create settings", async () => {
  const { hub } = makeHub();
  const { host, code } = await demoRoom(hub, "demo-s", { settings: { mode: "random", preset: "fast", theme: "chalk" } });
  const plain = await demoRoom(hub, "demo-p");
  assert.equal(host.views().at(-1).theme, plain.host.views().at(-1).theme);
  const ctl = connect(hub);
  ctl.send({ t: "control", code, token: "ctl", passcode: PASS });
  await tick();
  assert.equal(ctl.views().at(-1).settings.mode, "classic");
  assert.equal(ctl.views().at(-1).settings.preset, "normal");
});

test("one demo room per demo id", async () => {
  const { hub } = makeHub();
  const first = await demoRoom(hub, "same");
  const second = await demoRoom(hub, "same");
  assert.deepEqual(first.host.closedWith, [4004, "Room closed"]);
  assert.equal(second.host.closedWith, undefined);
  assert.equal(hub.roomCount(), 1);
  await demoRoom(hub, "other");
  assert.equal(hub.roomCount(), 2);
});

test("closeDemo closes a demo room only", async () => {
  const { hub } = makeHub();
  const normal = await hostRoom(hub);
  normal.host.send({ t: "cmd", cmd: "closeDemo" });
  assert.deepEqual(normal.host.last("result"), { t: "result", ok: false, reason: "not-demo" });
  assert.equal(hub.roomCount(), 1);
  const demo = await demoRoom(hub);
  demo.host.send({ t: "cmd", cmd: "closeDemo" });
  assert.deepEqual(demo.host.closedWith, [4004, "Room closed"]);
  assert.equal(hub.roomCount(), 1);
});

test("a demo room counts towards MAX_ROOMS", async () => {
  const { hub } = makeHub();
  for (let i = 0; i < MAX_ROOMS - 1; i++) await hostRoom(hub);
  await demoRoom(hub, "d1");
  assert.equal(hub.roomCount(), MAX_ROOMS);
  const late = await demoRoom(hub, "d2");
  assert.deepEqual(late.host.last("error"), { t: "error", reason: "server-full" });
  assert.equal(hub.roomCount(), MAX_ROOMS);
});

test("a demo needs a valid demoId", async () => {
  const { hub } = makeHub();
  for (const bad of [{ demo: true }, { demo: true, demoId: "" }, { demo: true, demoId: "x".repeat(101) }, { demo: true, demoId: 5 }, { demoId: "x" }, { demo: false, demoId: "x" }]) {
    const host = connect(hub);
    host.send({ t: "create", passcode: PASS, token: "t", ...bad });
    assert.deepEqual(host.last("error"), { t: "error", reason: "bad-message" }, JSON.stringify(bad));
  }
  assert.equal(hub.roomCount(), 0);
});

test("a demo needs the passcode or a key like any room", async () => {
  const { hub } = makeHub();
  const host = connect(hub);
  host.send({ t: "create", passcode: "wrong", token: "t", demo: true, demoId: "x" });
  await tick();
  assert.equal(hub.roomCount(), 0);
});

// ---- Groups: moments per circle, typing to its own circle only, Start the final now ----

const G_ST = { text: "st", type: "contains" as const, count: 480, common: 0 };
const G_LETTERS = "bcdefghijk";
const G_WORDS = [...G_LETTERS].flatMap((x) => [...G_LETTERS].map((y) => "st" + x + y));

function makeGroupsHub() {
  const { deps, clock } = makeDeps(11);
  const checker = createWordChecker({ dictionary: [...G_WORDS, ...fixtureBlocked], known: G_WORDS, everyday: G_WORDS, blocked: fixtureBlocked });
  const hub = new Hub({ deps, words: { checker, bank: createPromptBank([G_ST]), blockedNames: fixtureBlocked, rarity: () => 1 }, passcode: PASS, bells: NO_BELLS });
  return { hub, clock };
}

/** A started Groups game with n students in `groups` circles; the projector's circles in order. */
async function groupsGame(hub: Hub, n = 15, settings: Record<string, unknown> = {}) {
  const { host, code } = await hostRoom(hub);
  const players: FakeConn[] = [];
  for (let i = 0; i < n; i++) players.push(await joinPlayer(hub, code, "Pl" + i));
  host.send({ t: "cmd", cmd: "settings", settings: { mode: "groups", groups: "3", timerStyle: "visible", turnTime: 60, startLives: 2, liveTyping: true, ...settings } });
  host.send({ t: "cmd", cmd: "start" });
  assert.deepEqual(host.msgs.at(-1), { t: "result", ok: true });
  await tick();
  const pids = new Map(players.map((p) => [p, p.last("welcome").pid as string]));
  const pidOf = (c: FakeConn) => pids.get(c)!;
  const byPid = new Map(players.map((p) => [pidOf(p), p]));
  const circles = () => host.views().at(-1).tables as { id: number; mode: { seats: string[]; current: string }; turnElapsedMs?: number; bombRemainingMs?: number }[];
  const membersOf = (i: number) => circles()[i].mode.seats.map((pid) => byPid.get(pid)!);
  const currentOf = (i: number) => byPid.get(circles()[i].mode.current)!;
  const clearAll = () => { host.clear(); for (const p of players) p.clear(); };
  return { host, code, players, pidOf, circles, membersOf, currentOf, clearAll };
}

let gWord = 0;
const nextGWord = () => G_WORDS[gWord++ % G_WORDS.length];

test("Groups: a keystroke reaches only its own circle's laptops, without moments", async () => {
  const { hub } = makeGroupsHub();
  const g = await groupsGame(hub);
  assert.equal(g.circles().length, 3);
  const inOne = new Set(g.membersOf(0));
  const typist = g.currentOf(0);
  g.clearAll();
  typist.send({ t: "typing", text: "sta" });
  await tick();
  assert.equal(g.host.msgs.length, 0, "not the projector");
  for (const p of g.players) {
    if (inOne.has(p)) {
      assert.equal(p.msgs.length, 1, "one view for circle 1's laptops");
      const v = p.views()[0];
      assert.equal(v.typing, "sta");
      assert.equal(v.lastEvent, null);
      assert.deepEqual(v.moments, []);
      assert.equal(typeof v.bombRemainingMs, "number");
    } else {
      assert.equal(p.msgs.length, 0, "no view for another circle's laptop");
    }
  }
});

test("Groups: a full broadcast in the same microtask wins over a keystroke's", async () => {
  const { hub } = makeGroupsHub();
  const g = await groupsGame(hub);
  const typist = g.currentOf(0);
  const other = g.currentOf(1);
  g.clearAll();
  typist.send({ t: "typing", text: "st" });
  other.send({ t: "submit", word: nextGWord() });
  await tick();
  assert.equal(g.host.views().length, 1);
  for (const p of g.players) assert.equal(p.views().length, 1, "exactly one view each");
  assert.deepEqual(g.host.views()[0].moments, [{ kind: "word", pid: g.pidOf(other) }]);
});

test("Groups: a word in circle 2 is a word moment for everyone; a refusal there is shown too", async () => {
  const { hub } = makeGroupsHub();
  const g = await groupsGame(hub);
  const two = g.currentOf(1);
  const someoneInOne = g.membersOf(0)[0];
  g.clearAll();
  two.send({ t: "submit", word: nextGWord() });
  assert.equal(two.last("result").ok, true);
  await tick();
  assert.deepEqual(g.host.views().at(-1).moments, [{ kind: "word", pid: g.pidOf(two) }]);
  assert.deepEqual(someoneInOne.views().at(-1).moments, [{ kind: "word", pid: g.pidOf(two) }]);

  const three = g.currentOf(2);
  g.clearAll();
  three.send({ t: "submit", word: "zzzz" });
  assert.equal(three.last("result").reason, "not-a-word");
  await tick();
  assert.deepEqual(g.host.views().at(-1).moments, [{ kind: "refused", pid: g.pidOf(three) }]);
});

test("Groups: an explosion in circle 3 carries circle 3's table", async () => {
  const { hub, clock } = makeGroupsHub();
  const g = await groupsGame(hub);
  await clock.advance(1000);
  // Circles 1 and 2 pass the bomb, so their fuses are longer than circle 3's.
  for (const i of [0, 1]) g.currentOf(i).send({ t: "submit", word: nextGWord() });
  await tick();
  const three = g.circles()[2];
  const loser = three.mode.current;
  g.clearAll();
  await clock.advance(three.bombRemainingMs!);
  await tick();
  const ms = g.host.views().at(-1).moments;
  sameSet(ms, [{ kind: "hearts", pids: [loser] }, { kind: "explosion", table: three.id }]);
  assert.equal(g.host.views().at(-1).lastEvent, "explosion");
});

test("Groups: Start the final now gives one final moment, and no explosion for the hearts it sets", async () => {
  const { hub } = makeGroupsHub();
  const g = await groupsGame(hub);
  g.clearAll();
  g.host.send({ t: "cmd", cmd: "startFinal" });
  assert.deepEqual(g.host.last("result"), { t: "result", ok: true });
  await tick();
  const v = g.host.views().at(-1);
  assert.equal(v.mode.phase, "final");
  assert.equal(v.tables, undefined);
  assert.equal(v.moments.filter((m: { kind: string }) => m.kind === "final").length, 1);
  assert.equal(v.moments.some((m: { kind: string }) => m.kind === "explosion"), false, "One each is not a bomb going off");
  assert.equal(v.lastEvent, null);
  assert.equal(g.players[0].views().at(-1).moments.filter((m: { kind: string }) => m.kind === "final").length, 1, "laptops get it too");
  assert.deepEqual((await poke(g.host)).moments, [], "once");
  g.host.send({ t: "cmd", cmd: "startFinal" });
  assert.deepEqual(g.host.last("result"), { t: "result", ok: false, reason: "not-allowed" });
});

test("Groups: the final started while paused gives its moment then, once", async () => {
  const { hub } = makeGroupsHub();
  const g = await groupsGame(hub);
  g.host.send({ t: "cmd", cmd: "pause" });
  await tick();
  g.clearAll();
  g.host.send({ t: "cmd", cmd: "startFinal" });
  await tick();
  assert.deepEqual(g.host.views().at(-1).moments, [{ kind: "final" }]);
  g.host.send({ t: "cmd", cmd: "resume" });
  await tick();
  assert.deepEqual(g.host.views().at(-1).moments, [], "not again on Resume");
});

test("Groups: a student can't start the final; a start with too few students says how many are needed", async () => {
  const { hub } = makeGroupsHub();
  const g = await groupsGame(hub);
  g.players[0].send({ t: "cmd", cmd: "startFinal" });
  assert.deepEqual(g.players[0].last("result"), { t: "result", ok: false, reason: "not-host" });
  assert.equal(g.host.views().at(-1).mode.phase, "circles");

  const { host, code } = await hostRoom(hub);
  for (const name of ["A", "B", "C"]) await joinPlayer(hub, code, name);
  host.send({ t: "cmd", cmd: "settings", settings: { mode: "groups" } });
  host.send({ t: "cmd", cmd: "start" });
  assert.deepEqual(host.last("result"), { t: "result", ok: false, reason: "need-players", need: 12 });
});

test("Groups: each circle has its own turn age, on its table and on its own laptops", async () => {
  const { hub, clock } = makeGroupsHub();
  const g = await groupsGame(hub, 15, { timerStyle: "hidden" });
  const v0 = g.host.views().at(-1);
  assert.equal(v0.turnElapsedMs, undefined, "no top-level age while the circles play");
  assert.deepEqual(v0.tables.map((t: { turnElapsedMs?: number }) => t.turnElapsedMs), [0, 0, 0]);
  await clock.advance(2000);
  const one = g.currentOf(0);
  one.send({ t: "submit", word: nextGWord() });
  await tick();
  const v = g.host.views().at(-1);
  assert.deepEqual(v.tables.map((t: { turnElapsedMs?: number }) => t.turnElapsedMs), [0, 2000, 2000]);
  assert.equal(g.membersOf(0)[0].views().at(-1).turnElapsedMs, 0);
  assert.equal(g.membersOf(1)[0].views().at(-1).turnElapsedMs, 2000);
  // A keystroke's view keeps its circle's age.
  await clock.advance(500);
  const typist = g.currentOf(1);
  typist.clear();
  typist.send({ t: "typing", text: "s" });
  await tick();
  assert.equal(typist.views().at(-1).turnElapsedMs, 2500);
});

test("Groups: the explosion that starts the final is an explosion, with the final moment, once", async () => {
  const { hub, clock } = makeGroupsHub();
  const g = await groupsGame(hub, 12, { groups: "auto", startLives: 1 });
  assert.equal(g.circles().length, 2);
  const seen: any[] = [];
  for (let i = 0; i < 40 && g.host.views().at(-1).mode.phase === "circles"; i++) {
    const open = g.circles().filter((t) => typeof t.bombRemainingMs === "number");
    g.host.clear();
    await clock.advance(Math.min(...open.map((t) => t.bombRemainingMs!)));
    await tick();
    seen.push(...g.host.views());
  }
  const finals = seen.filter((v) => v.moments.some((m: { kind: string }) => m.kind === "final"));
  assert.equal(finals.length, 1, "one final moment");
  const at = finals[0];
  assert.equal(at.mode.phase, "final");
  assert.equal(at.lastEvent, "explosion");
  sameSet(at.moments.filter((m: { kind: string }) => m.kind !== "hearts"), [{ kind: "explosion" }, { kind: "final" }]);
  // Before it, every explosion during the circles named its circle.
  for (const v of seen.slice(0, seen.indexOf(at))) {
    for (const m of v.moments) if (m.kind === "explosion") assert.equal(typeof m.table, "number");
  }
});

test("Groups: an explosion in circle 3 reaches circle 3's laptops only", async () => {
  const { hub, clock } = makeGroupsHub();
  const g = await groupsGame(hub);
  await clock.advance(1000);
  // Circles 1 and 2 pass the bomb, so their fuses are longer than circle 3's.
  for (const i of [0, 1]) g.currentOf(i).send({ t: "submit", word: nextGWord() });
  await tick();
  const three = g.circles()[2];
  const inThree = new Set(g.membersOf(2));
  g.clearAll();
  await clock.advance(three.bombRemainingMs!);
  await tick();
  for (const p of g.players) {
    const v = p.views().at(-1);
    const booms = v.moments.filter((m: { kind: string }) => m.kind === "explosion");
    if (inThree.has(p)) {
      assert.equal(v.lastEvent, "explosion", "circle 3's laptop sees its bomb go off");
      assert.deepEqual(booms, [{ kind: "explosion" }]);
    } else {
      assert.notEqual(v.lastEvent, "explosion", "another circle's laptop doesn't");
      assert.deepEqual(booms, []);
    }
  }
});
