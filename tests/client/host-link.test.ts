import { test } from "node:test";
import assert from "node:assert/strict";
import { linkSecretFrom, keyKind, keyToKeep, claimLink } from "../../public/app/host-link.js";

function fakeStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

test("linkSecretFrom reads the text after #", () => {
  assert.equal(linkSecretFrom("#maple-river-stone-42"), "maple-river-stone-42");
  assert.equal(linkSecretFrom("#maple%20river%20stone%2042"), "maple river stone 42");
  assert.equal(linkSecretFrom("#  maple-river-stone-42  "), "maple-river-stone-42");
  for (const bad of ["#short", "", "#", "maple-river-stone-42", "#" + "x".repeat(201)]) assert.equal(linkSecretFrom(bad), null, bad);
  assert.equal(linkSecretFrom("#" + "x".repeat(200)), "x".repeat(200));
});

test("keyKind and keyToKeep", () => {
  assert.equal(keyKind("v1.a.b.c"), "passcode");
  assert.equal(keyKind("t1.a.b.c"), "teacher");
  assert.equal(keyKind("x"), null);
  assert.equal(keyKind(null), null);
  assert.equal(keyToKeep("v1.a.b.c", "t1.x.y.z"), "v1.a.b.c");
  assert.equal(keyToKeep(null, "t1.x.y.z"), "t1.x.y.z");
  assert.equal(keyToKeep("t1.old", "t1.x.y.z"), "t1.x.y.z");
});

test("claimLink cleans the address before it connects", async () => {
  const calls: string[] = [];
  const result = await claimLink({
    hash: "#maple-river-stone-42",
    path: "/host",
    replaceUrl: (u) => calls.push("replace " + u),
    store: fakeStore(),
    connect: (hello, onMessage) => {
      calls.push("connect " + (hello as any).t);
      queueMicrotask(() => onMessage({ t: "linked", hostKey: "t1.k" }));
      return { close: () => calls.push("close") };
    },
  });
  assert.equal(result, "linked");
  assert.deepEqual(calls, ["replace /host", "connect link", "close"]);
});

test("claimLink stores the key, keeps a passcode key, and maps the errors", async () => {
  const run = (store: any, reply: any, hash = "#maple-river-stone-42") =>
    claimLink({ hash, path: "/host", replaceUrl: () => {}, store, connect: (_h, on) => (queueMicrotask(() => on(reply)), { close() {} }) });
  const s1 = fakeStore();
  assert.equal(await run(s1, { t: "linked", hostKey: "t1.k" }), "linked");
  assert.equal(s1.getItem("wordfire.hostKey"), "t1.k");
  const s2 = fakeStore({ "wordfire.hostKey": "v1.a.b.c" });
  assert.equal(await run(s2, { t: "linked", hostKey: "t1.k" }), "linked");
  assert.equal(s2.getItem("wordfire.hostKey"), "v1.a.b.c");
  assert.equal(await run(fakeStore(), { t: "error", reason: "wrong-link" }), "wrong");
  assert.equal(await run(fakeStore(), { t: "error", reason: "too-many-attempts" }), "wrong");
  assert.equal(await run(fakeStore(), { t: "error", reason: "no-host-link" }), "off");
});

test("claimLink without a usable hash does nothing; a short one still cleans the address", async () => {
  const calls: string[] = [];
  const opts = (hash: string) => ({ hash, path: "/host", replaceUrl: (u: string) => void calls.push(u), store: fakeStore(), connect: () => { throw new Error("no connect"); } });
  assert.equal(await claimLink(opts("")), "none");
  assert.deepEqual(calls, []);
  assert.equal(await claimLink(opts("#short")), "none");
  assert.deepEqual(calls, ["/host"]);
});
