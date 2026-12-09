import type { CountingTarget, CountStore } from "./keeper.ts";

/** Written next to the word lists by the live build only (netlify.toml, [context.production]). */
export const LIVE_MARKER = "counting-live.txt";

/**
 * The real store only with the marker; otherwise a test store. Any throw while making
 * a store gives "off", so a storage problem never reaches a game.
 */
export function chooseStore(o: { live: boolean; real: () => CountStore; test: () => CountStore }): { store: CountStore | null; target: CountingTarget } {
  const target: CountingTarget = o.live ? "live" : "test";
  try {
    return { store: o.live ? o.real() : o.test(), target };
  } catch {
    return { store: null, target: "off" };
  }
}
