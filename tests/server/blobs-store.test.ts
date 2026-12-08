import { test } from "node:test";
import assert from "node:assert/strict";
import { blobsStore } from "../../netlify/server/blobs-store.ts";
import { emptyCounts } from "../../src/server/counting/counts.ts";

function fake(getResult: unknown, setResult: { modified: boolean; etag?: string } = { modified: true, etag: "e2" }) {
  const calls: { get: unknown[][]; set: unknown[][] } = { get: [], set: [] };
  const store = {
    async getWithMetadata(...a: unknown[]) { calls.get.push(a); return getResult; },
    async setJSON(...a: unknown[]) { calls.set.push(a); return setResult; },
  };
  return { store: store as never, calls };
}

test("read: a missing key is data null and etag null", async () => {
  const f = fake(null);
  assert.deepEqual(await blobsStore(f.store).read("counts"), { data: null, etag: null });
  assert.deepEqual(f.calls.get[0], ["counts", { type: "json" }]);
});

test("read: gives data and etag", async () => {
  const f = fake({ data: { a: 1 }, etag: "e1", metadata: {} });
  assert.deepEqual(await blobsStore(f.store).read("counts"), { data: { a: 1 }, etag: "e1" });
});

test("write maps the etag to the condition and returns modified", async () => {
  const c = emptyCounts();
  const f = fake(null);
  const s = blobsStore(f.store);
  assert.equal(await s.write("counts", c, "e1"), true);
  assert.equal(await s.write("counts", c, null), true);
  assert.equal(await s.write("counts", c), true);
  assert.deepEqual(f.calls.set.map((a) => a[2]), [{ onlyIfMatch: "e1" }, { onlyIfNew: true }, undefined]);
  const g = fake(null, { modified: false });
  assert.equal(await blobsStore(g.store).write("counts", c, "x"), false);
});
