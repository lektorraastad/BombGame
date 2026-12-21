// Test-only mode: seats the players at two tables (evens and odds) and plays Classic at each.
import type { GameMode } from "../../src/engine/modes/mode.ts";
import { classicMode } from "../../src/engine/modes/classic.ts";

export const twoTablesMode: GameMode = {
  id: "two",
  name: "Two tables",
  description: "Test fixture: two Classic circles at once.",
  settings: classicMode.settings,
  usedScope: classicMode.usedScope,
  counts: classicMode.counts,
  start(ctx) {
    const ids = ctx.alive().map((p) => p.id);
    const evens = ids.filter((_, i) => i % 2 === 0);
    const odds = ids.filter((_, i) => i % 2 === 1);
    for (const sub of ctx.seat([evens, odds])) classicMode.start(sub);
  },
  onWord: (ctx, pid, word) => classicMode.onWord(ctx, pid, word),
  onExplode: (ctx) => classicMode.onExplode(ctx),
  onPlayerGone: (ctx, pid) => classicMode.onPlayerGone(ctx, pid),
  onSkip: (ctx) => classicMode.onSkip(ctx),
  isOn: (ctx, pid) => classicMode.isOn(ctx, pid),
  nextUp: (ctx) => classicMode.nextUp?.(ctx),
  onAway: (ctx, pid) => classicMode.onAway?.(ctx, pid),
  view: (ctx) => classicMode.view(ctx),
};
