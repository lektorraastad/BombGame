import type { CountKey, CountStore } from "./keeper.ts";
import type { Counts } from "./counts.ts";

/** A CountStore in memory, behaving like the Netlify Blobs one: a fresh etag on every write. */
export function memoryStore(): CountStore & { raw: Map<CountKey, unknown> } {
  const raw = new Map<CountKey, unknown>();
  const etags = new Map<CountKey, string>();
  let n = 0;
  return {
    raw,
    async read(key) {
      return { data: raw.has(key) ? structuredClone(raw.get(key)) : null, etag: etags.get(key) ?? null };
    },
    async write(key, data: Counts, etag) {
      if (etag === null && raw.has(key)) return false;
      if (typeof etag === "string" && etags.get(key) !== etag) return false;
      raw.set(key, structuredClone(data));
      etags.set(key, `etag-${++n}`);
      return true;
    },
  };
}
