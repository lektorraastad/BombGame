import { test } from "node:test";
import assert from "node:assert/strict";
import { LAST_ROOM_STORE, LAST_ROOM_MS, rememberRoom, readLastRoom, forgetLastRoom, studentCount, checkRoom, backLineHtml } from "../../public/app/host-return.js";
import { safeStore } from "../../public/app/host-memory.js";

function fakeStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}
const T0 = 1_700_000_000_000;
const ROOM = { code: "GTPD", hostToken: "0f9c2a5e-1111-4222-8333-444455556666" };

test("the memory is three hours", () => {
  assert.equal(LAST_ROOM_STORE, "wordfire.lastRoom");
  assert.equal(LAST_ROOM_MS, 3 * 60 * 60 * 1000);
});

test("a remembered room reads back until three hours have passed, then it is gone", () => {
  const s = fakeStore();
  rememberRoom(s, ROOM, T0);
  assert.deepEqual(JSON.parse(s.getItem(LAST_ROOM_STORE)!), { ...ROOM, at: T0 });
  assert.deepEqual(readLastRoom(s, T0), ROOM);
  assert.deepEqual(readLastRoom(s, T0 + LAST_ROOM_MS), ROOM);
  assert.equal(readLastRoom(s, T0 + LAST_ROOM_MS + 1), null);
  assert.equal(s.getItem(LAST_ROOM_STORE), null);
});

test("garbled memory is ignored and removed", () => {
  const bad = [
    "{nope",
    "42",
    "null",
    JSON.stringify({ ...ROOM, at: "soon" }),
    JSON.stringify({ code: "gtpd", hostToken: ROOM.hostToken, at: T0 }),
    JSON.stringify({ code: "GTPDX", hostToken: ROOM.hostToken, at: T0 }),
    JSON.stringify({ code: "GT<D", hostToken: ROOM.hostToken, at: T0 }),
    JSON.stringify({ code: "GTPD", hostToken: "", at: T0 }),
    JSON.stringify({ code: "GTPD", hostToken: 7, at: T0 }),
    JSON.stringify({ code: "GTPD", hostToken: "x".repeat(201), at: T0 }),
    JSON.stringify({ code: "GTPD", at: T0 }),
    JSON.stringify({ ...ROOM, at: T0 + 2 * 60_000 }), // from the future
  ];
  for (const raw of bad) {
    const s = fakeStore({ [LAST_ROOM_STORE]: raw });
    assert.equal(readLastRoom(s, T0), null, raw);
    assert.equal(s.getItem(LAST_ROOM_STORE), null, raw);
  }
});

test("forgetLastRoom with a code forgets only that room", () => {
  const s = fakeStore();
  rememberRoom(s, ROOM, T0);
  forgetLastRoom(s, "WXYZ");
  assert.deepEqual(readLastRoom(s, T0), ROOM);
  forgetLastRoom(s, "GTPD");
  assert.equal(readLastRoom(s, T0), null);
  rememberRoom(s, ROOM, T0);
  forgetLastRoom(s);
  assert.equal(s.getItem(LAST_ROOM_STORE), null);
});

test("blocked storage never throws", () => {
  const s = safeStore(() => {
    throw new Error("blocked");
  });
  rememberRoom(s, ROOM, T0);
  assert.equal(readLastRoom(s, T0), null);
  forgetLastRoom(s, "GTPD");
  forgetLastRoom(s);
});

test("studentCount counts the view's players", () => {
  assert.equal(studentCount({ players: [{}, {}, {}] }), 3);
  assert.equal(studentCount({ players: "nope" }), 0);
  assert.equal(studentCount(null), 0);
});

function fakeNet() {
  const sent: object[] = [];
  let closes = 0;
  let onMessage: (m: any) => void = () => {};
  const timers: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
  return {
    sent,
    get closes() { return closes; },
    say: (m: any) => onMessage(m),
    timers,
    connect: (hello: object, on: (m: any) => void) => {
      sent.push(hello);
      onMessage = on;
      return { close: () => void closes++ };
    },
    setTimeout: (fn: () => void, ms: number) => {
      const t = { fn, ms, cleared: false };
      timers.push(t);
      return t;
    },
    clearTimeout: (t: any) => void (t.cleared = true),
  };
}

test("checkRoom: a running room answers with its code and students, and the connection closes", async () => {
  const n = fakeNet();
  const p = checkRoom({ room: ROOM, token: "tab-1", connect: n.connect, setTimeout: n.setTimeout, clearTimeout: n.clearTimeout });
  assert.deepEqual(n.sent, [{ t: "host", code: "GTPD", token: "tab-1", hostToken: ROOM.hostToken }]);
  n.say({ t: "welcome", role: "host", code: "GTPD" });
  n.say({ t: "view", view: { players: [{}, {}, {}, {}, {}, {}] } });
  n.say({ t: "view", view: { players: [] } });
  assert.deepEqual(await p, { code: "GTPD", students: 6 });
  assert.equal(n.closes, 1);
  assert.equal(n.timers[0].ms, 3000);
  assert.equal(n.timers[0].cleared, true);
});

test("checkRoom: a closed room, or a code that is now another room's, answers gone", async () => {
  for (const reason of ["no-room", "not-host"]) {
    const n = fakeNet();
    const p = checkRoom({ room: ROOM, token: "t", connect: n.connect, setTimeout: n.setTimeout, clearTimeout: n.clearTimeout });
    n.say({ t: "error", reason });
    assert.equal(await p, "gone");
    assert.equal(n.closes, 1);
  }
});

test("checkRoom: no answer in time answers null and closes", async () => {
  const n = fakeNet();
  const p = checkRoom({ room: ROOM, token: "t", connect: n.connect, setTimeout: n.setTimeout, clearTimeout: n.clearTimeout, timeoutMs: 500 });
  assert.equal(n.timers[0].ms, 500);
  n.timers[0].fn();
  n.say({ t: "view", view: { players: [{}] } }); // too late
  assert.equal(await p, null);
  assert.equal(n.closes, 1);
});

test("backLineHtml: the code in its own span, and the count in words", () => {
  assert.equal(backLineHtml("GTPD", 6), 'Your room <span class="back-code">GTPD</span> is still running, with <span class="back-count">6 students</span>.');
  assert.equal(backLineHtml("GTPD", 1), 'Your room <span class="back-code">GTPD</span> is still running, with <span class="back-count">1 student</span>.');
  assert.equal(backLineHtml("GTPD", 0), 'Your room <span class="back-code">GTPD</span> is still running.');
  assert.equal(backLineHtml("<b>", 2), 'Your room <span class="back-code">&lt;b&gt;</span> is still running, with <span class="back-count">2 students</span>.');
});

test("checkRoom: a connection that can't even be made answers null (no answer), never throws", async () => {
  const n = fakeNet();
  const p = checkRoom({ room: ROOM, token: "t", connect: () => { throw new Error("no sockets"); }, setTimeout: n.setTimeout, clearTimeout: n.clearTimeout });
  assert.equal(await p, null);
  assert.equal(n.timers[0].cleared, true);
});
