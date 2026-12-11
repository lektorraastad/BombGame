import { test } from "node:test";
import assert from "node:assert/strict";
import { createPlayers, loadBotWords, JOIN_GAP_MS } from "../../public/app/demo-players.js";
import { BOT_NAMES } from "../../public/app/bot-brain.js";

/** Fake timers: run() advances the clock, firing what is due in order. */
function clock() {
  let now = 0;
  let next = 1;
  const pending = new Map<number, { at: number; fn: () => void }>();
  return {
    setTimeout: (fn: () => void, ms: number) => {
      const id = next++;
      pending.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout: (id: number) => void pending.delete(id),
    run(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...pending.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        pending.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = end;
    },
    count: () => pending.size,
  };
}

function fakeSockets() {
  const made: FakeSocket[] = [];
  class FakeSocket {
    sent: any[] = [];
    readyState = 1;
    handlers: Record<string, ((ev: any) => void)[]> = {};
    constructor(public url: string) {
      made.push(this);
    }
    addEventListener(type: string, fn: (ev: any) => void) {
      (this.handlers[type] ??= []).push(fn);
    }
    send(s: string) {
      this.sent.push(JSON.parse(s));
    }
    close() {}
    open() {
      this.handlers.open?.forEach((f) => f({}));
    }
    receive(m: object) {
      this.handlers.message?.forEach((f) => f({ data: JSON.stringify(m) }));
    }
  }
  return { FakeSocket, made };
}

test("createPlayers joins n players with the Bot names and answers from views", () => {
  const c = clock();
  const { FakeSocket, made } = fakeSockets();
  const reports: any[] = [];
  const players = createPlayers({
    WebSocket: FakeSocket as any,
    url: "ws://x/api/ws",
    setTimeout: c.setTimeout,
    clearTimeout: c.clearTimeout,
    random: () => 0,
    words: ["cat", "cattle"],
  });
  players.start("ABCD", 8, "normal", (r) => reports.push(r));
  c.run(0);
  assert.equal(made.length, 1);
  c.run(JOIN_GAP_MS * 7);
  assert.equal(made.length, 8);
  made.forEach((s) => s.open());
  assert.deepEqual(
    made.map((s) => s.sent[0].nickname),
    BOT_NAMES.slice(0, 8),
  );
  assert.ok(made.every((s) => s.sent[0].t === "join" && s.sent[0].code === "ABCD"));
  // Seat 0 welcomes, then gets its turn: it sends something later.
  made[0].receive({ t: "welcome", pid: "p0" });
  assert.deepEqual(players.pids(), ["p0"]);
  assert.equal(reports.at(-1).joined, 1);
  made[1].receive({ t: "error", reason: "full" });
  assert.equal(reports.at(-1).failed.get("full"), 1);
  made[0].receive({
    t: "view",
    view: { phase: "playing", paused: false, prompt: { text: "CAT", type: "contains" }, mode: { current: "p0", round: 1 }, me: { id: "p0", alive: true, isOn: true, canAnswerSilently: false } },
  });
  const before = made[0].sent.length;
  c.run(10_000);
  assert.ok(made[0].sent.length > before);
});

test("stop cancels pending timers so nothing is sent after it", () => {
  const c = clock();
  const { FakeSocket, made } = fakeSockets();
  const players = createPlayers({ WebSocket: FakeSocket as any, url: "ws://x", setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, random: () => 0, words: ["cat"] });
  players.start("ABCD", 8, "normal", () => {});
  c.run(JOIN_GAP_MS * 2);
  assert.equal(made.length, 3);
  players.stop();
  c.run(60_000);
  assert.equal(made.length, 3);
  assert.equal(c.count(), 0);
});

test("loadBotWords reads /app/bot-words.txt", async () => {
  const urls: string[] = [];
  const f = async (u: string) => (urls.push(u), { ok: true, text: async () => "cat\n dog \n\n" });
  assert.deepEqual(await loadBotWords(f as any), ["cat", "dog"]);
  assert.deepEqual(urls, ["/app/bot-words.txt"]);
  await assert.rejects(loadBotWords((async () => ({ ok: false })) as any));
});

test("createPlayers calls the timers without the deps object as this (a browser throws Illegal invocation)", () => {
  const { FakeSocket, made } = fakeSockets();
  const handles = new Set<number>();
  let next = 1;
  const browserLike = {
    setTimeout(this: unknown, fn: () => void, _ms: number) {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
      handles.add(next);
      return next++;
    },
    clearTimeout(this: unknown, h: number) {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
      handles.delete(h);
    },
  };
  const players = createPlayers({ WebSocket: FakeSocket as any, url: "ws://x", ...browserLike, random: () => 0, words: ["cat"] });
  players.start("ABCD", 2, "normal", () => {});
  assert.ok(handles.size > 0);
  players.stop();
  assert.equal(handles.size, 0);
  assert.equal(made.length, 0);
});
