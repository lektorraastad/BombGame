// Load test: 32 bots play Everyone-at-once on the local dev server for 5 rounds, answering with valid
// words after a random 1–8 s delay, typing a few letters first. Reports the time from each submit to
// that bot's next view (median, 95th percentile, maximum), the views each bot received, and any errors.
// `npm run load-test`. Exits 1 on any error, on any refused word, unless exactly BOTS × ROUNDS answers
// were accepted, if any bot received more than MAX_VIEWS_PER_BOT views (typing in Everyone at once
// must not broadcast), or after OVERALL_TIMEOUT_MS.
// `npm run load-test -- --groups`: the same 32 bots in Groups, 4 circles of 8, every bot typing its
// first letters on each of its turns, until GROUPS_ANSWERS words are accepted. A keystroke must reach
// only its own circle's laptops, so each bot's views are capped by the answers in the room plus the
// keystrokes in its own circle (groupsViewLimit), well under what a whole-room typing broadcast gives.
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { startDevServer } from "./dev-server.ts";

const BOTS = 32;
const ROUNDS = 5;
const ROUND_TIME_S = 10; // longer than the slowest bot (8 s), so nobody should lose a life
const MIN_DELAY_MS = 1000;
const MAX_DELAY_MS = 8000;
const OVERALL_TIMEOUT_MS = 120_000;
/** Letters each bot types before answering; each one is a `typing` message. */
const TYPED_LETTERS = 3;
/** Time between keystrokes, so each `typing` message arrives on its own (MIN_DELAY_MS must exceed TYPED_LETTERS × this). */
const KEY_GAP_MS = 150;
/** About one view per accepted answer plus a few per round. If typing broadcast, it would be well over. */
const MAX_VIEWS_PER_BOT = 2 * BOTS * ROUNDS;
const PASSCODE = process.env.HOST_PASSCODE || "test";

/** Groups instead of Everyone at once. */
const GROUPS = process.argv.includes("--groups");
/** Groups: about two turns for each bot, then the host ends the game. */
const GROUPS_ANSWERS = BOTS * 2;
/** Groups: each bot answers 1–3 s into its turn, well inside the visible 20 s turn, so nobody loses a heart. */
const G_MIN_DELAY_MS = 1000;
const G_MAX_DELAY_MS = 3000;
const G_TURN_TIME_S = 20;
/** Keystrokes sent in each circle (by group number), and the words used there (once per circle). */
const typedInGroup = new Map<number, number>();
const usedInGroup = new Map<number, Set<string>>();
/** One view per accepted word in the room, one per keystroke in the bot's own circle, with room for the rest. */
const groupsViewLimit = (group: number | null): number => accepted + Math.ceil(1.5 * (typedInGroup.get(group ?? -1) ?? 0)) + 30;

type Prompt = { text: string; type: "contains" | "starts" | "ends" };
type Msg = { t: string; [k: string]: any };

const KNOWN = readFileSync(new URL("../data/generated/known.txt", import.meta.url), "utf8").split("\n").filter(Boolean);

const fits = (p: Prompt, w: string) =>
  p.type === "contains" ? w.includes(p.text) : p.type === "starts" ? w.startsWith(p.text) : w.endsWith(p.text);

/** A random known word for the prompt that this bot hasn't used yet. */
function pickWord(p: Prompt, used: Set<string>): string | null {
  const options = KNOWN.filter((w) => fits(p, w) && !used.has(w));
  return options.length ? options[Math.floor(Math.random() * options.length)] : null;
}

function percentile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
}

const errors: string[] = [];
const latencies: number[] = [];
let accepted = 0;
let rejected = 0;
/** The most views any one bot received. */
let maxViews = 0;
/** Groups: the most views any one bot received after the lobby. */
let maxGameViews = 0;
/** Why a bot didn't answer a view it might have answered, by reason. */
const skips = new Map<string, number>();
const skip = (reason: string): void => {
  skips.set(reason, (skips.get(reason) ?? 0) + 1);
};
const timers = new Set<ReturnType<typeof setTimeout>>();
/** Set once the bots are done, so the closes that follow aren't counted as errors. */
let stopping = false;

function open(url: string, onMsg: (m: Msg) => void, name: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let done = false;
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", () => reject(new Error(`${name}: could not connect`)));
    ws.addEventListener("message", (ev) => onMsg(JSON.parse(String(ev.data))));
    ws.addEventListener("close", (ev) => {
      if (!done && !stopping) errors.push(`${name}: socket closed (${ev.code})`);
      done = true;
    });
  });
}

/** Resolves with the first message the predicate accepts. */
function waitFor(list: Msg[], pred: (m: Msg) => boolean, ms = 5000): Promise<Msg> {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + ms;
    const poll = () => {
      const m = list.find(pred);
      if (m) return resolve(m);
      if (Date.now() > deadline) return reject(new Error("timed out waiting for a message"));
      setTimeout(poll, 10);
    };
    poll();
  });
}

class Bot {
  ws!: WebSocket;
  readonly msgs: Msg[] = [];
  private readonly used = new Set<string>();
  private answeredKey = "";
  /** When this bot's word was sent; cleared when it's refused or once its view is measured. */
  private sentAt: number | null = null;
  /** The server accepted the word: the next view showing it applied is measured. */
  private awaitingView = false;
  livesLost = 0;
  views = 0;
  /** Views after the lobby (the joins' lobby views left out), for the Groups cap. */
  gameViews = 0;
  private lastLives: number | null = null;
  /** Groups: this bot's circle, and whether its current turn's answer is already on its way. */
  group: number | null = null;
  private scheduled = false;

  constructor(readonly name: string) {}

  async connect(url: string, code: string): Promise<void> {
    this.ws = await open(url, (m) => this.onMessage(m), this.name);
    this.ws.send(JSON.stringify({ t: "join", code, token: crypto.randomUUID(), nickname: this.name }));
    await waitFor(this.msgs, (m) => m.t === "welcome" || m.t === "error");
    const err = this.msgs.find((m) => m.t === "error");
    if (err) throw new Error(`${this.name} could not join: ${err.reason}`);
  }

  private onMessage(m: Msg): void {
    if (m.t !== "view") this.msgs.push(m);
    if (m.t === "error") errors.push(`${this.name}: error ${m.reason}`);
    if (m.t === "result") {
      if (m.ok) {
        accepted++;
        this.awaitingView = this.sentAt !== null;
      } else {
        rejected++;
        errors.push(`${this.name}: word refused (${m.reason})`);
        this.sentAt = null;
      }
    }
    if (m.t !== "view") return;
    this.views++;

    const v = m.view;
    if (v.phase !== "lobby") this.gameViews++;
    // The result comes before the broadcast, so the first view after an accepted result is the one
    // the word caused; it must show the answer applied (this bot is no longer on).
    if (this.awaitingView && this.sentAt !== null && !v.me.isOn) {
      latencies.push(performance.now() - this.sentAt);
      this.sentAt = null;
      this.awaitingView = false;
    }
    if (this.lastLives !== null && v.me.lives < this.lastLives && v.phase === "playing") this.livesLost++;
    this.lastLives = v.me.lives;

    if (GROUPS) return this.onGroupsView(v);
    if (v.phase !== "playing" || stopping) return;
    if (!v.prompt) return skip("no prompt");
    const round = Number(v.mode?.round);
    if (!Number.isFinite(round)) return skip("no round number");
    if (round > ROUNDS) return; // the round after the last one starts just before the host ends the game
    if (round < 1) return skip("round below 1");
    const key = `${round}:${v.prompt.type}:${v.prompt.text}`;
    if (key === this.answeredKey) return;
    if (!v.me.isOn) return skip("not on for a new prompt");
    this.answeredKey = key;

    const prompt: Prompt = v.prompt;
    const word = pickWord(prompt, this.used);
    if (!word) {
      skip("no known word");
      return void errors.push(`${this.name}: no known word for ${prompt.type} ${prompt.text}`);
    }
    this.used.add(word);
    const delay = MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
    // Type the first letters one keystroke at a time just before answering, like a student would.
    const letters = Math.min(TYPED_LETTERS, word.length);
    for (let i = 1; i <= letters; i++) {
      this.later(delay - (letters - i + 1) * KEY_GAP_MS, () => this.ws.send(JSON.stringify({ t: "typing", text: word.slice(0, i) })));
    }
    this.later(delay, () => {
      this.sentAt = performance.now();
      this.ws.send(JSON.stringify({ t: "submit", word }));
    });
  }

  /** Groups: on each of its turns the bot types its first letters, then answers with a word not yet used in its circle. */
  private onGroupsView(v: any): void {
    if (typeof v.mode?.group === "number") this.group = v.mode.group;
    if (!v.me.isOn) {
      this.scheduled = false;
      return;
    }
    if (v.phase !== "playing" || stopping || v.paused || !v.prompt || this.scheduled || this.group === null) return;
    if (accepted >= GROUPS_ANSWERS) return;
    this.scheduled = true;
    const group = this.group;
    const used = usedInGroup.get(group) ?? new Set<string>();
    usedInGroup.set(group, used);
    const word = pickWord(v.prompt, used);
    if (!word) {
      skip("no known word");
      return void errors.push(`${this.name}: no known word for ${v.prompt.type} ${v.prompt.text}`);
    }
    used.add(word);
    const delay = G_MIN_DELAY_MS + Math.random() * (G_MAX_DELAY_MS - G_MIN_DELAY_MS);
    const letters = Math.min(TYPED_LETTERS, word.length);
    for (let i = 1; i <= letters; i++) {
      this.later(delay - (letters - i + 1) * KEY_GAP_MS, () => {
        typedInGroup.set(group, (typedInGroup.get(group) ?? 0) + 1);
        this.ws.send(JSON.stringify({ t: "typing", text: word.slice(0, i) }));
      });
    }
    this.later(delay, () => {
      this.sentAt = performance.now();
      this.ws.send(JSON.stringify({ t: "submit", word }));
    });
  }

  private later(ms: number, fn: () => void): void {
    const h = setTimeout(() => {
      timers.delete(h);
      if (!stopping) fn();
    }, ms);
    timers.add(h);
  }
}

async function main(): Promise<void> {
  const server = await startDevServer(0);
  const url = server.url.replace(/^http/, "ws") + "/api/ws";
  const started = performance.now();
  try {
    // The host: creates the room, changes settings, starts and ends the game.
    const hostMsgs: Msg[] = [];
    let round = 0;
    let finished!: () => void;
    const fiveRounds = new Promise<void>((r) => (finished = r));
    const host = await open(
      url,
      (m) => {
        if (m.t !== "view") hostMsgs.push(m);
        else {
          const r = Number(m.view.mode?.round ?? 0);
          if (m.view.phase === "playing" && r > round) {
            round = r;
            console.log(`round ${r}`);
          }
          if (m.view.phase === "results" || r > ROUNDS) finished();
        }
      },
      "host",
    );
    host.send(JSON.stringify({ t: "create", passcode: PASSCODE, token: crypto.randomUUID() }));
    const welcome = await waitFor(hostMsgs, (m) => m.t === "welcome" || m.t === "error");
    if (welcome.t !== "welcome") throw new Error(`could not create a room: ${welcome.reason}`);
    const code: string = welcome.code;

    const bots = Array.from({ length: BOTS }, (_, i) => new Bot(`Bot ${String(i + 1).padStart(2, "0")}`));
    await Promise.all(bots.map((b) => b.connect(url, code)));
    console.log(`${BOTS} bots joined room ${code}`);

    const cmd = (msg: object) => {
      hostMsgs.length = 0;
      host.send(JSON.stringify({ t: "cmd", ...msg }));
      return waitFor(hostMsgs, (m) => m.t === "result");
    };
    const settings = GROUPS
      ? { mode: "groups", groups: "4", timerStyle: "visible", turnTime: G_TURN_TIME_S, liveTyping: true, startLives: 3 }
      : { mode: "everyone", roundTime: ROUND_TIME_S, shrinking: false, startLives: 3 };
    const set = await cmd({ cmd: "settings", settings });
    if (!set.ok) throw new Error(`settings refused: ${set.reason}`);
    const start = await cmd({ cmd: "start" });
    if (!start.ok) throw new Error(`start refused: ${start.reason}`);

    let overall: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_, reject) => {
      overall = setTimeout(() => reject(new Error(`timed out after ${OVERALL_TIMEOUT_MS / 1000} s`)), OVERALL_TIMEOUT_MS);
    });
    try {
      const enough = new Promise<void>((r) => {
        const poll = () => (accepted >= GROUPS_ANSWERS ? r() : void setTimeout(poll, 20));
        poll();
      });
      await Promise.race([GROUPS ? enough : fiveRounds, timedOut]);
    } finally {
      clearTimeout(overall);
    }
    stopping = true;
    for (const h of timers) clearTimeout(h);
    await cmd({ cmd: "end" });

    const livesLost = bots.reduce((n, b) => n + b.livesLost, 0);
    maxViews = Math.max(...bots.map((b) => b.views));
    maxGameViews = Math.max(...bots.map((b) => b.gameViews));
    if (GROUPS) {
      for (const b of bots) {
        if (b.gameViews > groupsViewLimit(b.group)) errors.push(`${b.name}: ${b.gameViews} game views, over ${groupsViewLimit(b.group)} for circle ${b.group}: typing reaches other circles`);
      }
      const circles = new Set(bots.map((b) => b.group));
      if (circles.size !== 4 || circles.has(null)) errors.push(`expected 4 circles, saw ${[...circles].join(", ")}`);
    }
    if (livesLost > 0) errors.push(`${livesLost} lives lost (a bot's answer did not count in time)`);
    for (const b of bots) b.ws.close(1000);
    host.close(1000);
  } finally {
    stopping = true;
    await server.close();
  }

  const sorted = [...latencies].sort((a, b) => a - b);
  const ms = (n: number) => `${n.toFixed(1)} ms`;
  console.log("");
  const expected = GROUPS ? GROUPS_ANSWERS : BOTS * ROUNDS;
  const what = GROUPS ? "Groups (4 circles of 8), all typing" : `Everyone at once, ${ROUNDS} rounds`;
  console.log(`Load test: ${BOTS} bots, ${what}, ${((performance.now() - started) / 1000).toFixed(0)} s`);
  console.log(`Answers accepted: ${accepted} of ${GROUPS ? "at least " : ""}${expected} expected, refused: ${rejected}, latencies measured: ${sorted.length}`);
  if (GROUPS) console.log(`Keystrokes sent: ${[...typedInGroup].sort((a, b) => a[0] - b[0]).map(([g, n]) => `circle ${g} ${n}`).join(", ")}`);
  if (skips.size) console.log(`Skipped answers: ${[...skips].map(([r, n]) => `${r} ${n}`).join(", ")}`);
  console.log(`Submit to next view: median ${ms(percentile(sorted, 0.5))}, 95th percentile ${ms(percentile(sorted, 0.95))}, max ${ms(sorted[sorted.length - 1] ?? NaN)}`);
  console.log(GROUPS ? `Views per bot: at most ${maxViews}, at most ${maxGameViews} after the lobby (limit per bot: the room's answers + 1.5 × its circle's keystrokes + 30)` : `Views per bot: at most ${maxViews} (limit ${MAX_VIEWS_PER_BOT})`);
  console.log(`Errors: ${errors.length}`);
  for (const e of errors.slice(0, 20)) console.log(`  ${e}`);
  if (errors.length > 20) console.log(`  … and ${errors.length - 20} more`);
  const failures = [...errors];
  if (GROUPS ? accepted < expected : accepted !== expected) failures.push(`accepted ${accepted} answers, expected ${expected}`);
  if (rejected > 0) failures.push(`${rejected} words refused`);
  if (sorted.length === 0) failures.push("no latencies measured");
  if (!GROUPS && maxViews > MAX_VIEWS_PER_BOT) failures.push(`a bot received ${maxViews} views, over ${MAX_VIEWS_PER_BOT}: something broadcasts too often`);
  if (failures.length > errors.length) for (const f of failures.slice(errors.length)) console.log(`FAIL: ${f}`);
  process.exitCode = failures.length > 0 ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
