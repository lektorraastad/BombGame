import { test } from "node:test";
import assert from "node:assert/strict";
import { CountKeeper, SAVE_TRIES, type CountStore, type CountKey } from "../../src/server/counting/keeper.ts";
import { memoryStore } from "../../src/server/counting/memory-store.ts";
import { emptyCounts, cleanCounts, gameStartCounts, type Counts } from "../../src/server/counting/counts.ts";

/** A game's counts: `n` lengths at 5 letters, and one refused word. */
const game = (n = 1, word = "zzz"): Counts => {
  const c = emptyCounts();
  c.lengths[5] = n;
  c.refused[word] = [n, 0, 1];
  return c;
};
const make = (store: CountStore | null, target: "live" | "test" | "off" = "live") => {
  const log: string[] = [];
  return { keeper: new CountKeeper({ store, target, log: (e) => log.push(e) }), log };
};
const stored = (s: ReturnType<typeof memoryStore>, key: CountKey = "counts") => cleanCounts(s.raw.get(key))!;

test("memory store: etag rules and copies", async () => {
  const s = memoryStore();
  assert.deepEqual(await s.read("counts"), { data: null, etag: null });
  assert.equal(await s.write("counts", game(), "nope"), false);
  assert.equal(await s.write("counts", game(), null), true);
  assert.equal(await s.write("counts", game(), null), false);
  const { etag } = await s.read("counts");
  assert.equal(typeof etag, "string");
  assert.equal(await s.write("counts", game(2), etag), true);
  assert.equal(await s.write("counts", game(3), etag), false);
  assert.equal(await s.write("counts", game(4)), true);
  const r = await s.read("counts");
  (r.data as Counts).lengths[5] = 99;
  assert.equal(stored(s).lengths[5], 4);
});

test("save writes the game once; a second save with nothing new does nothing", async () => {
  const s = memoryStore();
  let writes = 0, reads = 0;
  const counting: CountStore = {
    read: (k) => { reads++; return s.read(k); },
    write: (k, d, e) => { writes++; return s.write(k, d, e); },
  };
  const { keeper, log } = make(counting);
  keeper.addGame(game(2));
  await keeper.save();
  assert.equal(stored(s).lengths[5], 2);
  assert.deepEqual(log, ["counts-saved"]);
  await keeper.save();
  assert.equal(writes, 1);
  assert.equal(reads, 1);
});

test("two keepers saving at once keep both games, and log a conflict", async () => {
  const s = memoryStore();
  const b = make(s);
  let injected = false;
  const wrapped: CountStore = {
    read: (k) => s.read(k),
    write: async (k, d, e) => {
      if (!injected) { injected = true; await b.keeper.save(); }
      return s.write(k, d, e);
    },
  };
  const a = make(wrapped);
  a.keeper.addGame(game(1));
  b.keeper.addGame(game(10));
  await a.keeper.save();
  assert.equal(stored(s).lengths[5], 11);
  assert.ok(a.log.includes("counts-conflict"));
  assert.equal(a.log.at(-1), "counts-saved");
  assert.equal((await a.keeper.current()).lengths[5], 11);
});

test("gives up after SAVE_TRIES conflicts and keeps the games", async () => {
  const s = memoryStore();
  let writes = 0;
  const store: CountStore = { read: (k) => s.read(k), write: async () => { writes++; return false; } };
  const { keeper, log } = make(store);
  keeper.addGame(game(3));
  await keeper.save();
  assert.equal(writes, SAVE_TRIES);
  assert.equal(log.filter((e) => e === "counts-conflict").length, SAVE_TRIES);
  assert.equal(log.at(-1), "counts-save-failed");
  assert.equal((await keeper.current()).lengths[5], 3);
});

test("a failing write: save resolves, the game stays, and is saved next time", async () => {
  const s = memoryStore();
  let fail = true;
  const store: CountStore = {
    read: (k) => s.read(k),
    write: async (k, d, e) => { if (fail) throw new Error("down"); return s.write(k, d, e); },
  };
  const { keeper, log } = make(store);
  keeper.addGame(game(2));
  await keeper.save();
  assert.deepEqual(log, ["counts-save-failed"]);
  assert.equal((await keeper.current()).lengths[5], 2);
  fail = false;
  await keeper.save();
  assert.equal(stored(s).lengths[5], 2);
  assert.equal((await keeper.current()).lengths[5], 2);
});

test("a throwing read: save resolves and logs; current rejects", async () => {
  const store: CountStore = { read: async () => { throw new Error("down"); }, write: async () => true };
  const { keeper, log } = make(store);
  keeper.addGame(game(1));
  await keeper.save();
  assert.deepEqual(log, ["counts-save-failed"]);
  await assert.rejects(keeper.current());
});

test("invalid stored data is never overwritten", async () => {
  const s = memoryStore();
  s.raw.set("counts", { v: 2 });
  const { keeper, log } = make(s);
  keeper.addGame(game(4));
  await keeper.save();
  assert.deepEqual(s.raw.get("counts"), { v: 2 });
  assert.deepEqual(log, ["counts-invalid"]);
  await assert.rejects(keeper.current());
  s.raw.set("counts", emptyCounts());
  assert.equal((await keeper.current()).lengths[5], 4);
});

test("a game added during a save is not lost", async () => {
  const s = memoryStore();
  let keeper!: CountKeeper;
  const store: CountStore = {
    read: (k) => s.read(k),
    write: async (k, d, e) => { keeper.addGame(game(5)); return s.write(k, d, e); },
  };
  keeper = make(store).keeper;
  keeper.addGame(game(1));
  await keeper.save();
  assert.equal(stored(s).lengths[5], 1);
  assert.equal((await keeper.current()).lengths[5], 6);
  await keeper.save();
  assert.equal(stored(s).lengths[5], 6);
});

test("a save called during a save waits and then runs", async () => {
  const s = memoryStore();
  const { keeper } = make(s);
  keeper.addGame(game(1));
  const first = keeper.save();
  keeper.addGame(game(2));
  const second = keeper.save();
  await Promise.all([first, second]);
  assert.equal(stored(s).lengths[5], 3);
});

test("reset keeps a copy in counts-previous and empties everything", async () => {
  const s = memoryStore();
  const { keeper } = make(s);
  keeper.addGame(game(2));
  await keeper.save();
  keeper.addGame(game(7));
  await keeper.reset();
  assert.equal(stored(s, "counts-previous").lengths[5], 2);
  assert.equal(stored(s).lengths[5], 0);
  assert.equal((await keeper.current()).lengths[5], 0);
  keeper.addGame(game(3));
  await keeper.save();
  await keeper.reset();
  assert.equal(stored(s, "counts-previous").lengths[5], 3);
});

test("a second reset keeps the first backup", async () => {
  const s = memoryStore();
  const { keeper } = make(s);
  keeper.addGame(game(2));
  await keeper.save();
  await keeper.reset();
  await keeper.reset();
  assert.equal(stored(s, "counts-previous").lengths[5], 2);
});

test("reset on empty storage writes no previous copy", async () => {
  const s = memoryStore();
  const { keeper } = make(s);
  await keeper.reset();
  assert.equal(s.raw.has("counts-previous"), false);
  assert.equal(stored(s).lengths[5], 0);
});

test("target off: memory only, save does nothing", async () => {
  const { keeper, log } = make(null, "off");
  assert.equal(keeper.target, "off");
  keeper.addGame(game(2));
  keeper.addGame(game(3));
  await keeper.save();
  assert.deepEqual(log, []);
  assert.equal((await keeper.current()).lengths[5], 5);
  await keeper.reset();
  assert.equal((await keeper.current()).lengths[5], 0);
});

// ---- games per week (the wordfire.no batch) ----

test("a game's week saved on top of counts stored before the weeks existed keeps every old number", async () => {
  const s = memoryStore();
  const old: any = JSON.parse(JSON.stringify(game(4, "zorp")));
  delete old.weeks; // what the live store held before this batch
  await s.write("counts", old);
  const { keeper, log } = make(s);
  keeper.addGame(gameStartCounts(Date.UTC(2026, 11, 16)));
  await keeper.save();
  assert.deepEqual(log, ["counts-saved"], "never counts-invalid");
  const c = stored(s);
  assert.equal(c.lengths[5], 4);
  assert.deepEqual(c.refused.zorp, [4, 0, 1]);
  assert.deepEqual({ ...c.weeks }, { "2026-12-14": 1 });
});

test("reset empties the weeks too, and the backup keeps them", async () => {
  const s = memoryStore();
  const { keeper } = make(s);
  keeper.addGame(gameStartCounts(Date.UTC(2026, 11, 16)));
  await keeper.save();
  await keeper.reset();
  assert.deepEqual({ ...stored(s, "counts-previous").weeks }, { "2026-12-14": 1 });
  assert.deepEqual({ ...stored(s).weeks }, {});
  assert.deepEqual({ ...(await keeper.current()).weeks }, {});
});
