# The counting, pull request 1 (the collecting): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anonymous counts from real Classic and Random games (letter groups, totals, word lengths, game lengths, refused words, unknown accepted words), saved in Netlify Blobs on the live site only, a practice-room tick box, and a plain `/stats/` page behind the host passcode with a Reset button.

**Architecture:** The engine reports what happens through one optional callback (`onCount`) and knows nothing about storage. A pure counting module under `src/server/counting/` turns one game's reports into a delta of counts, adds deltas together with the word limits, and keeps the unsaved total (`CountKeeper`) behind a small storage interface (`CountStore`). The hub decides which games count and answers the stats page over the existing WebSocket. Only the Netlify adapter touches `@netlify/blobs`, and it picks the real store only when the live build's marker file exists.

**Tech Stack:** TypeScript engine and server (node:test via tsx), plain ES-module browser client, `@netlify/blobs` 11.1.12 (pinned), Netlify Server 0.1.6.

**Spec:** `docs/superpowers/specs/2026-12-08-counting-collecting-design.md`

## Global Constraints
- Test-first: write each test, watch it fail, then write the code. `npm test` and `npx tsc -p tsconfig.json` pass after every task.
- Counted games: mode `classic` or `random`, at least `MIN_COUNTED_PLAYERS = 4` players (role `"player"`) at the start, room not a practice room. Everyone at once never emits or counts anything.
- Nothing stored ties a word or a result to a room code, a nickname, a player id or a time. No timestamps in the counts file.
- Refused words: reason `not-a-word` only, letters only (`/^[a-z]+$/`), length ≥ 3, never a word on either block list (answers or nicknames).
- Limits: `MAX_NEW_WORDS_PER_ROOM = 200` (per list), `MAX_WORDS = 20_000` (per list). When a list is full, entries typed once are dropped first; if none can be dropped, the new word is skipped.
- Shown on the stats page only with `rooms >= SHOW_AFTER_ROOMS = 3`; words now accepted (refused list) or now known (unknown list) are left out.
- Buckets (ms unless noted): explosion time had `[5000, 10000, 20000]` (4 buckets); answer time `[3000, 6000, 10000]` (4); letters up for waiting students and ghosts `[5000, 15000]` (3); group size lower bounds `[4, 8, 13, 18, 25]` (5); game length in minutes `[3, 6, 10, 15]` (5); word length 2…15, 15 meaning 15+.
- Setups: `"gentle" | "normal" | "fast" | "custom"` from `settings.preset`.
- Storage keys: `"counts"` and `"counts-previous"` (the reset copy). Store names: live `"wordfire-counts"` (`getStore`, strong consistency); preview `"wordfire-counts-test"` (`getDeployStore`).
- Marker file: `data/generated/counting-live.txt`, written only by `[context.production]` in `netlify.toml`, git-ignored.
- `/api/health` gains `counting: "live" | "test" | "off"`. Nothing else about counts.
- Log lines are counts-only, as today: `counts-saved`, `counts-save-failed`, `counts-conflict`, `counts-invalid`. Never a word.
- Reset needs the typed passcode; a host key is refused for it.
- Copy (exact):
  - tick box: `Practice room (not counted)`
  - line under it: `Wordfire keeps anonymous counts of answers and refused words to improve the letters. Never who typed what.`
  - control window, lobby, practice room: `Practice room: not counted`
- Privacy rule wording in CLAUDE.md (exact): "The game keeps anonymous counts of words students type and of results per letter group. It never stores who typed what, in which room, or when. A typed word is only shown once it has been typed in at least 3 different rooms."
- Visual work follows `docs/design-principles.md` (Workshop theme).

## Review Focus
1. Two servers saving at once (old and new during a deploy): neither loses the other's games. (Task 3 test: two keepers, one store, interleaved saves.)
2. A stored counts file that is damaged or from a future version: never overwritten, nothing crashes, the game goes on. (Task 3 test.)
3. A student typing hundreds of new nonsense words a minute: the room adds at most 200, the file never passes 20,000 per list, and the game is not slowed (counting is in-memory until the game ends). (Task 2 and Task 4 tests.)
4. A storage outage or a thrown error while saving or reading: logged as `counts-save-failed`, the game and the hub carry on, the unsaved games stay for the next save. (Task 3 and Task 4 tests.)
5. A build without the marker (any deploy preview, the dev server, a misbuilt live site): the real store is never created or written. (Task 5 test.)

---

### Task 1: The engine reports what happens

**Files:**
- Create: `src/engine/counting.ts` (the event type only)
- Modify: `src/engine/words.ts` (`isKnown`), `src/engine/modes/mode.ts` (`counts?`, `dontCount()`), `src/engine/modes/classic.ts` (`counts: true`), `src/engine/room.ts` (timing, events), `src/engine/registry.ts` (pass `onCount` through)
- Test: `tests/engine/counting.test.ts`, `tests/engine/words.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/engine/counting.ts
  export type PromptOutcome = "accepted" | "exploded" | "skipped";
  export type CountEvent =
    | { kind: "game-start"; mode: string; setup: string; players: number }
    | { kind: "prompt"; prompt: Prompt; outcome: PromptOutcome; upMs: number; refusedTries: number;
        silent: { able: number; did: number }; ghost: { able: number; did: number } }
    | { kind: "word"; word: string; turn: boolean; known: boolean }
    | { kind: "refused"; word: string; fits: boolean }
    | { kind: "game-end"; winner: boolean; lengthMs: number };
  ```
  - `WordChecker.isKnown(w: string): boolean` (on the known list).
  - `GameMode.counts?: boolean` (true for the turn modes; absent for Everyone at once).
  - `ModeContext.dontCount(): void` marks the current prompt as not counted.
  - `Room` option `onCount?: (e: CountEvent) => void`; `createRoom` passes it through.

- [ ] **Step 1: Write the failing tests** in `tests/engine/counting.test.ts`, using `makeDeps`, `makeTestChecker`, `fixturePrompts` and a room with 4 players, collecting events into an array:
  - `game-start` is emitted once with `{ mode: "classic", setup: "normal", players: 4 }`; Random gives `mode: "random"`.
  - an accepted turn word emits `prompt` with `outcome: "accepted"`, `upMs` equal to the fake clock's time since the prompt was dealt, and a `word` event `{ turn: true, known: true }`.
  - an explosion after 12 s emits `prompt` with `outcome: "exploded"`, `upMs: 12000`; a pause of 5 s in the middle is left out of `upMs`.
  - the host's Skip emits `outcome: "skipped"`.
  - the offline skip (`AWAY_MS`), a kick of the current student, and End game emit **no** `prompt` event for that prompt.
  - `refusedTries` counts refusals from the student on turn during the prompt (`not-a-word`, `doesnt-match`, `used`, `blocked`), not from others.
  - `silent.able` counts connected, alive students not on turn when silent answers are on (0 when off); `silent.did` counts distinct students with an accepted silent answer to that prompt (two answers from one student count once).
  - `ghost.able` counts connected knocked-out students when the activity is not `"none"`; `ghost.did` distinct ghosts who answered.
  - a refused `not-a-word` of 3+ plain letters emits `refused` with `fits` true when it matches the prompt; `"ab"`, `"don't"` and a blocked word emit nothing.
  - a mode whose prompt called `ctx.dontCount()` emits no `prompt` event for that prompt (use a tiny test mode wrapping `classicMode`).
  - Everyone at once emits nothing at all.
  - `game-end` comes after the last `prompt` event, with `winner: true` and `lengthMs` excluding pauses; End game gives `winner: false`.
  - In `tests/engine/words.test.ts`: `isKnown` is true for a known word, false for a dictionary-only word.

- [ ] **Step 2: Run them to see them fail**

Run: `npx tsx --test tests/engine/counting.test.ts tests/engine/words.test.ts`
Expected: FAIL (no `onCount`, no `isKnown`).

- [ ] **Step 3: Implement.** In `Room`, emit only when `g.mode.counts === true` and `onCount` is set; wrap every `onCount` call in `try/catch` so a counting bug never breaks a game. Add to `Game`: `startedAt`, `pausedAt`, `pausedMs` (pause/resume keep them), and per prompt `promptAt`, `promptPausedMs` (the game's `pausedMs` at deal time), `promptOpen`, `promptCounted`, `promptRefused`, `promptSilent: Set`, `promptGhost: Set`. One private `closePrompt(g, outcome | null)` emits the `prompt` event when the prompt is open and counted and `outcome` is not null, then marks it closed. Call it with `"accepted"` before `g.mode.onWord`, `"exploded"` before `g.mode.onExplode`, `"skipped"` in `skipPrompt` before `onSkip`, `null` in `awayFired` and `finish`, and at the top of `newPrompt` (so a kick or any other path closes uncounted). `able` counts are read at close time.

- [ ] **Step 4: Run the tests to see them pass**, then the whole suite.

Run: `npm test && npx tsc -p tsconfig.json`
Expected: PASS.

- [ ] **Step 5: Commit** ("Counting: the engine reports turns, words and games").

### Task 2: Counts, one game's tally, and adding them up

**Files:**
- Create: `src/server/counting/counts.ts`
- Test: `tests/server/counts.test.ts`

**Interfaces:**
- Consumes: `CountEvent` (Task 1), `levelOf` (`src/engine/prompts.ts`).
- Produces:
  ```ts
  export const COUNTS_VERSION = 1;
  /** Per letter group: [turns, accepted, skipped, refusedTries, answer×4, exploded×4, silentAble×3, silentDid×3, ghostAble×3, ghostDid×3] (24 numbers). */
  export type GroupRow = number[];
  export type Counts = {
    v: 1;
    groups: Record<Setup, Record<string /* "starts:ab" */, GroupRow>>;
    totals: Record<Setup, Record<Level, Record<PromptType, [turns: number, accepted: number, exploded: number, skipped: number]>>>;
    lengths: number[];           // index = letters (2…15), 15 = 15+
    games: Record<"classic" | "random", Record<Setup, number[][]>>; // [sizeBucket 0..4][lengthBucket 0..4]
    refused: Record<string, [times: number, fits: number, rooms: number]>;
    unknown: Record<string, [times: number, rooms: number]>;
  };
  export type Setup = "gentle" | "normal" | "fast" | "custom";
  export function emptyCounts(): Counts;
  export function bucket(value: number, bounds: number[]): number;
  /** Throws nothing; null for anything that isn't a valid version-1 counts object. */
  export function cleanCounts(raw: unknown): Counts | null;
  /** Adds `add` into `into` (mutates `into`), applying MAX_WORDS. */
  export function addCounts(into: Counts, add: Counts): void;
  /** One game's reports. `eligible()` is false for Everyone at once, practice rooms and games under 4 players. */
  export class GameTally {
    constructor(practice: boolean);
    take(e: CountEvent): void;
    eligible(): boolean;
    /** The game as counts. `room` decides each word's rooms count (1 the first time this room reports it, else 0) and applies the 200-new-words limit. */
    toCounts(room: RoomWords): Counts;
  }
  /** What one room has already reported. Lives as long as the room. */
  export class RoomWords {
    report(list: "refused" | "unknown", word: string): { allowed: boolean; firstTime: boolean };
  }
  export const MIN_COUNTED_PLAYERS = 4, MAX_NEW_WORDS_PER_ROOM = 200, MAX_WORDS = 20_000;
  ```
  Game length: only `game-end` with `winner: true` adds to `games`; turn word lengths only from `word` events with `turn: true`; `unknown` only from `word` events with `known: false` (all kinds).

- [ ] **Step 1: Write the failing tests:**
  - `bucket(4999, [5000,10000,20000]) === 0`, `bucket(5000, …) === 1`, `bucket(25000, …) === 3`.
  - a tally fed a game-start (4 players, normal, classic), one accepted prompt at 4 s on `starts:st`, one exploded prompt at 12 s, and a winning game-end at 7 min gives: `groups.normal["starts:st"]` turns 1, accepted 1, answer bucket 1; the other group exploded bucket 2; `totals.normal.veryEasy.starts` turns/accepted right; `games.classic.normal[0][2] === 1`.
  - `eligible()` false with 3 players, with `practice: true`, and with no game-start (Everyone); true with 4.
  - End game (`winner: false`) adds nothing to `games` but keeps the group counts.
  - word length 17 lands in index 15; length 2 in index 2.
  - `RoomWords`: the same word twice gives `firstTime` once; the 201st new word gives `allowed: false`.
  - `addCounts`: adds every number; with `MAX_WORDS` reached, once-typed entries are dropped to make room; when all entries have `times > 1`, the new word is skipped and the list stays at `MAX_WORDS` (test with a small limit passed through an optional third parameter `limit = MAX_WORDS`).
  - `cleanCounts`: accepts `emptyCounts()` and a round-trip through `JSON.stringify`; returns null for `null`, a string, `{ v: 2 }`, a row with a negative or non-finite number, and a word key that isn't `/^[a-z]+$/`.

- [ ] **Step 2: Run them to see them fail.** `npx tsx --test tests/server/counts.test.ts` → FAIL (module missing).

- [ ] **Step 3: Implement** `src/server/counting/counts.ts`. Objects are created with `Object.create(null)` or keys checked with `Object.hasOwn`, so a word like `"constructor"` or `"__proto__"` can't break them (add `"constructor"` to the tests).

- [ ] **Step 4: Run the tests to see them pass**, then `npm test && npx tsc -p tsconfig.json`.

- [ ] **Step 5: Commit** ("Counting: counts, one game's tally, limits").

### Task 3: Keeping and saving the counts

**Files:**
- Create: `src/server/counting/keeper.ts`, `src/server/counting/memory-store.ts`
- Test: `tests/server/keeper.test.ts`

**Interfaces:**
- Consumes: `Counts`, `emptyCounts`, `addCounts`, `cleanCounts` (Task 2).
- Produces:
  ```ts
  export type CountKey = "counts" | "counts-previous";
  export interface CountStore {
    read(key: CountKey): Promise<{ data: unknown; etag: string | null }>;   // data null when missing
    /** etag: string = only if unchanged; null = only if missing; undefined = always. Returns false when the condition failed. */
    write(key: CountKey, data: Counts, etag?: string | null): Promise<boolean>;
  }
  export type CountingTarget = "live" | "test" | "off";
  export class CountKeeper {
    constructor(opts: { store: CountStore | null; target: CountingTarget; log: (event: string) => void });
    readonly target: CountingTarget;
    addGame(delta: Counts): void;
    /** One save at a time; a call during a save waits for it. Never rejects. */
    save(): Promise<void>;
    /** Stored counts plus the unsaved ones. Rejects if the store can't be read. */
    current(): Promise<Counts>;
    /** Copies the stored counts to "counts-previous", then empties "counts" and the unsaved total. */
    reset(): Promise<void>;
  }
  export function memoryStore(): CountStore & { raw: Map<CountKey, unknown> };
  ```
  `SAVE_TRIES = 3`. A store of `null` (target `"off"`) keeps counts in memory only and `save()` does nothing.

- [ ] **Step 1: Write the failing tests:**
  - after `addGame` and `save`, the store holds the game; a second save with nothing new writes nothing.
  - two keepers on one memory store, each with a game, saving interleaved (start A's save, let B save in between A's read and write by wrapping the store): the store ends with both games, and `counts-conflict` was logged.
  - a store whose write always fails: `save()` resolves, logs `counts-save-failed`, and the game is still in `current()` and saved on the next good save.
  - a store whose read throws: `save()` resolves and logs `counts-save-failed`.
  - stored data that `cleanCounts` rejects (e.g. `{ v: 2 }`): never overwritten, `counts-invalid` logged, unsaved games kept.
  - `reset()`: `counts-previous` holds the old counts, `counts` is empty, unsaved games are gone; a second reset replaces the copy.
  - a game added during a save is not lost.

- [ ] **Step 2: Run them to see them fail.** `npx tsx --test tests/server/keeper.test.ts` → FAIL.

- [ ] **Step 3: Implement.** On save: take the unsaved total and start a fresh one, read, `cleanCounts` (missing → empty), add, write with the read etag (`null` when missing); on `false` retry from the read up to `SAVE_TRIES`; on any failure add the taken total back.

- [ ] **Step 4: Run the tests to see them pass**, then `npm test && npx tsc -p tsconfig.json`.

- [ ] **Step 5: Commit** ("Counting: keeping and saving counts safely").

### Task 4: The hub counts games, knows practice rooms, and answers the stats page

**Files:**
- Create: `src/server/counting/stats-view.ts`
- Modify: `src/server/protocol.ts`, `src/server/hub.ts`, `src/server/health.ts`
- Test: `tests/server/hub-counting.test.ts`, `tests/server/protocol.test.ts`, `tests/server/stats-view.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - Protocol: `create` messages take optional `practice: true`; new client messages `{ t: "stats"; passcode: string } | { t: "stats"; hostKey: string }` and `{ t: "statsReset"; passcode: string }` (a `hostKey` on `statsReset` is invalid). New server message `{ t: "stats"; view: StatsView }`.
  - `new Hub({ …, counting?: CountKeeper })`. Without it nothing is counted.
  - The control view carries `practice: boolean` (added by the hub, like `promptCounts`).
  - `health(words, rooms, startedAt, kind, counting: CountingTarget)` puts `counting` in the 200 body.
  - ```ts
    export type StatsView = {
      counting: CountingTarget;
      totals: Counts["totals"]; lengths: number[]; games: Counts["games"];
      /** The 100 letter groups with the most turns, setups added together. */
      groups: { key: string; level: Level; row: GroupRow }[];
      refused: { word: string; times: number; fits: number; rooms: number }[]; refusedWaiting: number;
      unknown: { word: string; times: number; rooms: number }[]; unknownWaiting: number;
    };
    export function statsView(c: Counts, target: CountingTarget, words: { isWord(w: string): boolean; isKnown(w: string): boolean; levelOf(key: string): Level | null }): StatsView;
    ```
    Word lists: `rooms >= 3`, sorted by rooms then times (highest first), at most 500 each; `refusedWaiting`/`unknownWaiting` count the rest that are held back by the 3-room rule; words now accepted (refused) or now known (unknown) are dropped from both.

- [ ] **Step 1: Write the failing tests:**
  - protocol: `create` with `practice: true` keeps it, `practice: "yes"` is dropped; `stats` with passcode or hostKey; `statsReset` with hostKey only → null.
  - hub with a memory keeper: a 4-player Classic game played to a winner (fake clock) is saved once, with the right group row; a 3-player game, a practice room's game and an Everyone at once game save nothing.
  - refused words: one room reporting the same word in two games counts `rooms: 1`; three rooms → `rooms: 3`.
  - a room whose students type 250 new nonsense words adds 200.
  - a word on the nickname block list (`fixtureBlocked`) is never counted.
  - a keeper whose save throws doesn't stop the game or the next game (the hub logs and goes on).
  - `stats` with the right passcode → a `stats` message; with a wrong one → `wrong-passcode` and the same limiter as the host screen; with a valid host key → view; without a keeper → `{ t: "error", reason: "no-counting" }`.
  - `statsReset` with the right passcode empties the counts and answers with the fresh view.
  - control view: `practice: true` only for the practice room.
  - stats view: a refused word in 2 rooms is held back (`refusedWaiting: 1`), in 3 rooms shown; a refused word that is now a word is dropped; `groups` is at most 100, highest turns first.
  - health body has `counting`.

- [ ] **Step 2: Run them to see them fail.**

- [ ] **Step 3: Implement.** `HubRoom` gets `practice`, `words: RoomWords`, `tally: GameTally | null`. `createRoom` gets `onCount`: `game-start` makes a new `GameTally`; every event goes to it; refused words on `blockedNames` are dropped before the tally; `game-end` calls `keeper.addGame(tally.toCounts(hr.words))` when eligible, then `void keeper.save()`. Stats messages reuse `credentials()`-style checks (passcode through `passcodeOk`, host key through `keyOk`) and answer asynchronously with `.catch` logging `stats-error` and sending `{ t: "error", reason: "stats-unavailable" }`. Stats messages don't bind the client to a room and don't call `touch()`.

- [ ] **Step 4: Run the tests to see them pass**, then `npm test && npx tsc -p tsconfig.json`.

- [ ] **Step 5: Commit** ("Counting: the hub counts real games and answers the stats page").

### Task 5: Live site only: the marker, Netlify Blobs, saving on shutdown

**Files:**
- Create: `src/server/counting/choose-store.ts`, `netlify/server/blobs-store.ts`
- Modify: `netlify/server/index.ts`, `scripts/dev-server.ts`, `netlify.toml`, `.gitignore`, `package.json` (`"@netlify/blobs": "11.1.12"`)
- Test: `tests/server/choose-store.test.ts`, `tests/server/netlify-config.test.ts`, `tests/server/dev-server.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const LIVE_MARKER = "counting-live.txt";
  /** The real store only with the marker. Any throw while making a store gives "off". */
  export function chooseStore(o: { live: boolean; real: () => CountStore; test: () => CountStore }): { store: CountStore | null; target: CountingTarget };
  // netlify/server/blobs-store.ts
  export function blobsStore(store: import("@netlify/blobs").Store): CountStore;
  ```

- [ ] **Step 1: Write the failing tests:**
  - `chooseStore({ live: false, real, test })` never calls `real` and gives target `"test"`; `live: true` calls `real` only and gives `"live"`; a throwing factory gives `{ store: null, target: "off" }`.
  - `netlify.toml`: the `[context.production]` command ends by writing `data/generated/counting-live.txt` after `npm run build:words`; the `[build]` command does not mention `counting-live`.
  - `.gitignore` lists `data/generated/counting-live.txt`, and `git ls-files data/generated` doesn't include it.
  - dev server: `/api/health` says `"counting": "test"`.

- [ ] **Step 2: Run them to see them fail.**

- [ ] **Step 3: Implement.** Adapter: `live = existsSync(join(wordsDir, LIVE_MARKER))`; `real = () => blobsStore(getStore({ name: "wordfire-counts", consistency: "strong" }))`; `test = () => blobsStore(getDeployStore({ name: "wordfire-counts-test", consistency: "strong" }))`; pass the keeper to the `Hub`; `onShutdown` saves the counts (`await keeper.save()`) alongside closing the sockets; log `counting-<target>` once at start. `blobsStore` maps `read` to `getWithMetadata(key, { type: "json" })` and `write` to `setJSON` with `onlyIfMatch` / `onlyIfNew`, returning `modified`. Dev server: a `memoryStore()` keeper with target `"test"`. Production command: `npm run build:words && rm -rf public/bots && echo live > data/generated/counting-live.txt`.

- [ ] **Step 4: Run the tests to see them pass**, then `npm test && npx tsc -p tsconfig.json`.

- [ ] **Step 5: Commit** ("Counting: live site only, Netlify Blobs, save on shutdown").

### Task 6: The screens: tick box, control label, `/stats/` page

**Files:**
- Create: `public/stats/index.html`, `public/app/stats-page.js`, `public/app/render-stats.js`
- Modify: `public/host.html`, `public/app/host-page.js`, `public/app/host-memory.js`, `public/app/render-control.js`, `public/app/style.css`, `scripts/screenshots.ts`
- Test: `tests/client/render-stats.test.ts`, `tests/client/host-memory.test.ts`, `tests/client/render-control.test.ts`, `tests/e2e/game.e2e.ts`

**Interfaces:**
- Consumes: the `stats`/`statsReset` messages and `StatsView` (Task 4); `practice` in the control view.
- Produces: `renderStats(view: StatsView): string` (escaped HTML, pure); `readPractice(store): boolean`, `rememberPractice(store, on: boolean)` with the key `"wordfire.practice"`.

- [ ] **Step 1: Write the failing tests:**
  - `renderStats`: shows the totals table, word lengths, game lengths, the top groups, the refused and unknown words; a word like `<b>` can't appear (escaped; and the server never sends one, but the renderer must still escape); says "N more are waiting for a third room" when `refusedWaiting > 0`; shows `Counting: live / test (not the real counts) / off`.
  - `host-memory`: `rememberPractice(store, true)` then `readPractice(store) === true`; junk stored → false.
  - `renderControl` in the lobby with `practice: true` shows `Practice room: not counted`; with `false` it doesn't.
  - e2e: on the dev server, the host ticks Practice room and creates a room; the control window shows the label. `/stats/` with passcode `test` shows the page; Reset asks for the passcode and shows the empty counts.

- [ ] **Step 2: Run them to see them fail.**

- [ ] **Step 3: Implement.** Host card: the tick box and the counts line under Remember me (Create a room only, not the reconnect form); `create` sends `practice: true` when ticked. `/stats/`: a sign-in card in the join page's look (passcode box, or "Welcome back" with the remembered host key), then the tables; Reset opens a small form asking for the passcode with the button "Reset all counts", and says that one copy of the old counts is kept. Add the stats page and the Create card to `scripts/screenshots.ts`.

- [ ] **Step 4: Run the tests to see them pass**: `npm test && npx tsc -p tsconfig.json && npm run test:e2e`.

- [ ] **Step 5: Commit** ("Counting: practice tick box, control label, the stats page").

### Task 7: Docs, screenshots, load test, deploy preview

**Files:**
- Modify: `CLAUDE.md`, `README.md`, `docs/EXTENDING.md`, `docs/screenshots/`

- [ ] **Step 1:** CLAUDE.md: the new privacy wording (exact, Global Constraints); Everyone at once is never counted; where the counting code lives; the marker file and the two stores; `/stats/`. README: the tick box, what Wordfire counts, the `/stats/` page with exact clicks, Reset. EXTENDING: `counts: true` on a mode and `ctx.dontCount()`.
- [ ] **Step 2:** `npm run screenshots` and commit the new and changed screenshots.
- [ ] **Step 3:** `npm run load-test` (32 bots) passes with counting on.
- [ ] **Step 4:** Open a draft pull request. On its deploy preview: `/api/health` says `"counting": "test"`; a bot game with 4+ bots shows up on `/stats/`; Reset works; the live site's `/api/health` is unchanged. Note the results in the pull request.
- [ ] **Step 5: Commit** ("Counting: docs and screenshots").
