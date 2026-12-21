// How long a game takes: Classic and Groups at 15, 25 and 30 students, 20 games each, Normal setup.
// The real word lists (data/generated/) in an engine Room with a fake clock, so a game takes well under
// a second. Every student is a computer player: the bots' own brain (public/app/bot-brain.js, speed
// "normal") answering from that student's own player view, like the demo room's players.
// Prints the median, shortest and longest game length and the median wait between a student's turns
// (from the start of one turn to the start of the next), and in Groups when the final started. `npm run measure:groups`.
// Nothing here is a game rule: it only plays games and times them.
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { loadWordsFromDir } from "../src/server/words-from-disk.ts";
import { createRoom } from "../src/engine/registry.ts";
import { playerView } from "../src/engine/views.ts";
import { TURN_BELLS } from "../src/engine/bells.ts";
import type { EngineDeps } from "../src/engine/types.ts";
// @ts-ignore: a plain browser module without its own types
import { createBrain } from "../public/app/bot-brain.js";

const DIR = join(import.meta.dirname, "..", "data", "generated");
const WORDS = loadWordsFromDir(DIR);
const BOT_WORDS = readFileSync(join(DIR, "known.txt"), "utf8").split("\n").map((w) => w.trim()).filter(Boolean);

const GAMES = 20;
const SIZES = [15, 25, 30];
const MODES = ["classic", "groups"] as const;
/** A game that hasn't ended after this long (game time) is stopped and reported. */
const GIVE_UP_MS = 2 * 60 * 60 * 1000;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fake clock that runs timers in time order, without waiting. */
function makeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; seq: number; fn: () => void }>();
  return {
    now: () => now,
    setTimeout: (fn: () => void, ms: number): number => {
      const id = nextId++;
      timers.set(id, { at: now + Math.max(0, ms), seq: id, fn });
      return id;
    },
    clearTimeout: (id: unknown) => void timers.delete(id as number),
    /** Runs the next timer; false when there is none. */
    step(): boolean {
      let best: [number, { at: number; seq: number; fn: () => void }] | undefined;
      for (const e of timers) if (!best || e[1].at < best[1].at || (e[1].at === best[1].at && e[1].seq < best[1].seq)) best = e;
      if (!best) return false;
      timers.delete(best[0]);
      now = Math.max(now, best[1].at);
      best[1].fn();
      return true;
    },
  };
}

/** finalMs: Groups only, when the final started (game time); null in Classic. */
type Game = { lengthMs: number; waits: number[]; gaveUp: boolean; finalMs: number | null };

function playOne(mode: string, students: number, seed: number): Game {
  const clock = makeClock();
  const random = mulberry32(seed);
  const deps: EngineDeps = { now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, random };
  let queued = false;
  const room = createRoom({
    code: "TEST", deps, checker: WORDS.checker, bank: WORDS.bank, blockedNames: WORDS.blockedNames, rarity: WORDS.rarity,
    bells: TURN_BELLS,
    // Like the hub: one round of views after the room has finished changing.
    onChange: () => {
      if (queued) return;
      queued = true;
      clock.setTimeout(sendViews, 0);
    },
  });
  const pids: string[] = [];
  for (let i = 0; i < students; i++) {
    const r = room.join(`token-${i}`, `Student ${String(i + 1).padStart(2, "0")}`);
    if (!r.ok) throw new Error(`join failed: ${r.reason}`);
    pids.push(r.playerId);
  }
  const brains = new Map(pids.map((pid) => [pid, createBrain({ words: BOT_WORDS, speed: "normal", random })]));
  const onSince = new Map<string, number>();
  const wasOn = new Map<string, boolean>();
  const waits: number[] = [];
  let finalAt: number | null = null;

  function act(pid: string, acts: { at: number; key: string; msg: { t: string; text?: string; word?: string } }[]): void {
    const brain = brains.get(pid)!;
    for (const a of acts) {
      clock.setTimeout(() => {
        if (brain.current() !== a.key) return;
        if (a.msg.t === "typing") room.typing(pid, a.msg.text ?? "");
        else {
          const r = room.submit(pid, a.msg.word ?? "");
          act(pid, brain.onResult(r.ok ? { t: "result", ok: true, kind: r.kind } : { t: "result", ok: false, reason: r.reason }));
        }
      }, a.at);
    }
  }

  function sendViews(): void {
    queued = false;
    if (finalAt === null && room.overview()?.phase === "final") finalAt = clock.now();
    for (const pid of pids) {
      const on = room.isOn(pid);
      if (on && !wasOn.get(pid)) {
        const t = clock.now();
        const before = onSince.get(pid);
        if (before !== undefined) waits.push(t - before);
        onSince.set(pid, t);
      }
      wasOn.set(pid, on);
      const v = playerView(room, pid);
      if (v) act(pid, brains.get(pid)!.onView(v));
    }
  }

  room.updateSettings({ mode, preset: "normal" });
  const start = room.start();
  if (!start.ok) throw new Error(`start refused: ${start.reason}`);
  const startedAt = clock.now();
  while (room.phase === "playing" && clock.now() - startedAt < GIVE_UP_MS) {
    if (!clock.step()) break;
  }
  const gaveUp = room.phase === "playing";
  return { lengthMs: clock.now() - startedAt, waits, gaveUp, finalMs: finalAt === null ? null : finalAt - startedAt };
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const minSec = (ms: number): string => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
};

console.log(`${GAMES} games each, Normal setup, computer players (bot brain, speed normal)\n`);
console.log("| Mode | Students | Median game | Shortest | Longest | Median wait between turns | Final starts after (median) |");
console.log("|---|---|---|---|---|---|---|");
let stuck = 0;
for (const n of SIZES) {
  for (const mode of MODES) {
    const games = Array.from({ length: GAMES }, (_, i) => playOne(mode, n, 1000 * n + i + 1));
    stuck += games.filter((g) => g.gaveUp).length;
    const lengths = games.map((g) => g.lengthMs);
    const waits = games.flatMap((g) => g.waits);
    const name = mode === "classic" ? "Classic" : "Groups";
    const finals = games.map((g) => g.finalMs).filter((x): x is number => x !== null);
    const final = mode === "classic" ? "–" : `${minSec(median(finals))} (${finals.length} of ${GAMES} games)`;
    console.log(`| ${name} | ${n} | ${minSec(median(lengths))} | ${minSec(Math.min(...lengths))} | ${minSec(Math.max(...lengths))} | ${Math.round(median(waits) / 1000)} s | ${final} |`);
  }
}
if (stuck > 0) {
  console.log(`\n${stuck} games did not end within ${GIVE_UP_MS / 60000} minutes`);
  process.exitCode = 1;
}
