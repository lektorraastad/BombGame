// Netlify Blobs behind the CountStore interface. Type-only import: nothing from @netlify/server here.
import type { Store } from "@netlify/blobs";
import type { CountStore } from "../../src/server/counting/keeper.ts";

export function blobsStore(store: Store): CountStore {
  return {
    async read(key) {
      const r = await store.getWithMetadata(key, { type: "json" });
      return r ? { data: r.data, etag: r.etag ?? null } : { data: null, etag: null };
    },
    async write(key, data, etag) {
      const opts = typeof etag === "string" ? { onlyIfMatch: etag } : etag === null ? { onlyIfNew: true } : undefined;
      const r = await store.setJSON(key, data, opts);
      return r.modified;
    },
  };
}
