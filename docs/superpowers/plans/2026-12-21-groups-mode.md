# Groups mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new mode, Groups: 2 to 4 circles with a bomb each, joined into one final circle when 8 or fewer (a third of the class if fewer) are still in.

**Architecture:** The room's per-bomb state moves into **tables** (`src/engine/table.ts`). Classic, Random and Everyone at once always have one table holding everyone, so they behave exactly as today. Groups (`src/engine/modes/groups.ts`) asks the room for one table per circle and later one for the final, and runs Classic's/Random's own turn logic (`makeTurnMode`) once per table. Views give each laptop its own table as if it were the whole game, and the projector a list of tables. The hub sends a keystroke during the circles only to that circle's laptops.

**Tech Stack:** TypeScript engine and server (node:test via `npm test`, `npx tsc -p tsconfig.json`), plain ES-module browser client in `public/app/` (no build step), Playwright for screenshots and e2e.

**Spec:** `docs/groups/groups-mode.md` (Roy's approved design, "the chat design", with mockups in `docs/groups/`) and `docs/superpowers/specs/2026-12-21-groups-mode-design.md` (how it is built, approved 21 December 2026). Read both before any task.

## Global Constraints

- Classic, Random and Everyone at once play exactly as today: every existing test passes **unchanged** after every task.
- Mode order in the lobby: Classic, Random, Groups, Everyone at once. Mode id `groups`, name "Groups".
- Circles: Auto = 2 up to 19 students, 3 up to 27, 4 above. Sizes differ by at most 1. Students put in circles at random. Every circle has at least 5 students: a hand-picked number (2, 3, 4) that would give smaller circles is lowered at Start.
- At least 12 students. Final size = min(8, round(n / 3)) (12 students: 4). The final starts the moment the total still in is ≤ final size, from an explosion, an offline skip or a kick.
- Settings (More settings): "Groups" Auto/2/3/4 (default Auto), "Final hearts" One each / Keep their hearts (default One each), "Order" Round the circle / Random (default Round the circle). Random order uses Random's "You're next!" (own laptop only).
- Used words: once per circle; the final starts with a clean list. Comebacks only into the ghost's own circle while it has at least 3 still in; never in the final; never for a ghost watching another circle.
- Changeover: about 4 s (`FINAL_HOLD_MS = 4000`), "THE FINAL" and the finalists' names with the game start's bell; finalists in a new random order, random starter, new letters. Rising continues from the furthest lap any circle reached.
- During the circles the projector shows no live typing and no example words. A keystroke reaches only the laptops of the typist's circle.
- Privacy rules in `CLAUDE.md` hold: no scores, ghost points or tokens on the projector; nothing new stored.
- Copy: setup line `3 groups · final at 8`; lowered: `3 groups (too few for 4) · final at 5`; top line `20 still in. The final starts at 8.`; Start bomb `NEEDS 12 PLAYERS` with nobody, else `NEEDS {12 − n} MORE`; game bar `Start the final now`, armed `Start the final now?`; tag `THE FINAL`; seat tag `Through to the final`.
- Never deploy to `main`; everything on branch `claude/quirky-allen-rbtoyx` with one draft pull request.

## Review Focus

1. **A stale bomb.** A circle's bomb that was armed before the final (or before its circle closed) must never go off afterwards or cost a heart. → Task 2 test "seat() stops every old bomb".
2. **Two going out at once.** Two circles exploding in the same instant (9 → 7) starts the final once, with 7 finalists. → Task 5 test "9 to 7 starts one final".
3. **Pause during the changeover.** Resume continues the 4 s wait from where it stopped, and the fuse only starts after it. → Task 5 test "pause during the changeover".
4. **Reconnecting or late students.** A student who reloads mid-circles gets their own circle again; a late joiner (spectator) gets the first open table's view and nothing crashes. → Task 7 tests.
5. **Offline in two circles at once.** Two absent students on turn in different circles are each skipped after 5 s, independently. → Task 2 test "offline skip per table".

---

## Part A: the engine

### Task 1: Tables in the room (no change in behaviour)

**Files:**
- Create: `src/engine/table.ts`
- Modify: `src/engine/room.ts`, `src/engine/views.ts` (only the `room.examples` reads), `src/engine/modes/mode.ts`
- Test: `tests/engine/tables.test.ts`

**Interfaces:**
- Produces, in `src/engine/table.ts`:
  ```ts
  export type Table = {
    id: number; members: PlayerId[]; watchers: PlayerId[]; comebacks: boolean; closed: boolean;
    ctx: ModeContext;
    // moved from Game, unchanged in meaning:
    prompt: Prompt | null; recent: string[]; usedRoom: Set<string>; typing: Map<PlayerId, string>;
    pendingWords: Map<PlayerId, LastWord>; bomb: Bomb | null; pausedRemaining: number | null; hold: Hold | null;
    dealt: number; lap: number; lapStart: number; lapSize: number;
    promptAt: number; promptPausedMs: number; promptOpen: boolean; promptCounted: boolean; promptRefused: number;
    promptSilent: Set<PlayerId>; promptGhost: Set<PlayerId>;
    examples: string[]; examplesPrompt: { text: string; type: string } | null;
    away: Away | null; awayPaused: { pid: PlayerId; remaining: number } | null;
  };
  ```
  `Game` keeps `knockMoment, mode, activity, usedByPlayer, silentUsed, wordPrompts, lastWords, startedAt, pausedAt, pausedMs, sudden` and gains `tables: Table[]` and `shared: Record<string, unknown>`.
- Produces, on `Room` (t = a table id; left out it means `mainTable()`, the lowest-id open table, or the highest id when all are closed):
  `tables(): { id: number; members: PlayerId[]; watchers: PlayerId[]; closed: boolean }[]`, `mainTable(): number`, `tableOf(pid): number | null` (watched table if watching; else member table if open; else `mainTable()`; null for an unknown pid), `prompt(t?)`, `startsInMs(t?)`, `bombRemaining(t?)`, `bombVisible(t?)`, `modeView(t?)`, `context(t?)`, `state(t?)`, `nextUp(t?)`, `examplesOf(t?): { examples: string[]; prompt: { text: string; type: string } | null }`. The public fields `room.examples` and `room.examplesPrompt` are removed (views use `examplesOf`).
- Produces, on `ModeContext`: `readonly table: number` and `shared: Record<string, unknown>` (game-wide, reset each game; `state` and `activityState` become per table).

- [ ] **Step 1: Write the failing tests** in `tests/engine/tables.test.ts` (copy `setup()` from `tests/engine/classic.test.ts`):
  - "a classic game has one table holding everyone": `room.tables()` deep-equals `[{ id: 0, members: ids, watchers: [], closed: false }]`; `room.mainTable() === 0`; `room.tableOf(ids[1]) === 0`; `room.tableOf("nope") === null`.
  - "context(0) is the game's context": `room.context(0) === room.context()` and `room.context().table === 0`.
  - "examplesOf follows an explosion": with `exampleAnswers: true`, after `advance(room)` `room.examplesOf().prompt` equals the exploded prompt's `{ text, type }` and `examples.length > 0`.
- [ ] **Step 2: Run** `npx tsx --test tests/engine/tables.test.ts` — expect FAIL (`tables is not a function`).
- [ ] **Step 3: Move the per-bomb state into `Table`.** Every private method that touched `g.bomb`, `g.prompt`, `g.hold`, the lap, the prompt counting, the examples or the offline wait takes a `Table`. Routing: `submit` uses the member table of the student for `isOn`/`onWord`, and `tableOf(pid)` for the prompt, silent and ghost answers; `typing` stores on the student's member table; `explode(t, bomb)` checks `t` is open and `t.bomb === bomb`; `skipPrompt` and `pause`/`resume` loop over open tables; `checkAway` runs per open table; `kick` calls `onPlayerGone` with the gone player's member-table context and removes the pid from `members`/`watchers`; `activity.onPrompt` and `activity.view` get the table's context; `ghostWordsOf` merges `privateWords` over all tables. `closePrompt` counts `silent.able` among the table's alive players and `ghost.able` among knocked-out connected players at that table (members and watchers). Sudden death stays as today but is only allowed while exactly one table is open.
- [ ] **Step 4: Run** `npm test` and `npx tsc -p tsconfig.json` — expect PASS, with every old test file unchanged.
- [ ] **Step 5: Commit** `git commit -m "Engine: tables in the room (one table for every existing mode)"` with the files above.

### Task 2: The table API for modes

**Files:**
- Modify: `src/engine/room.ts`, `src/engine/modes/mode.ts`, `src/engine/knockout/ghost.ts`
- Create: `tests/engine/two-tables.ts` (a test-only mode fixture)
- Test: `tests/engine/tables.test.ts`

**Interfaces:**
- Consumes: Task 1's `Table`, `tables()`, `tableOf()`, `prompt(t)`.
- Produces, on `ModeContext`:
  ```ts
  /** Alive players with role "player" at every open table (alive() stays this table's only). */
  allAlive(): Player[];
  /** Closes every open table (bombs, holds and offline waits stop; open letters are not counted), clears every
   *  watch, and seats each group at a new table, in order. New ids follow the highest so far. Each new table's
   *  lap is the highest lap any table reached. Returns the new contexts. Does nothing (returns []) unless the game is live. */
  seat(groups: PlayerId[][], opts?: { comebacks?: boolean }): ModeContext[];
  /** Closes this table: bomb, hold and offline wait stop; members stay seated and in views. */
  closeTable(): void;
  /** These players see and answer (silently, or as ghosts) at table `to`; they are never in its alive(). */
  watch(pids: PlayerId[], to: number): void;
  /** This table's next turn waits `ms`, like the game start's bell. */
  holdTurn(ms: number): void;
  /** Not in sudden death, this table allows comebacks, it is open, and pid is a member here, not watching elsewhere. */
  comebackOk(pid: PlayerId): boolean;
  ```
- Produces, in `tests/engine/two-tables.ts`: `twoTablesMode: GameMode` (id `"two"`): `start` calls `ctx.seat([evens, odds])` of `ctx.alive()` and `classicMode.start(sub)` for each; every other hook delegates to `classicMode` with the context it is given.
- `ghost.ts`: both `!ctx.suddenDeath()` checks become `ctx.comebackOk(pid)`.

- [ ] **Step 1: Write the failing tests** (prompt bank `[ST, AN]` with `AN = { text: "an", type: "contains", count: 300, common: 0 }`, 6 players, `twoTablesMode`):
  - "seat() makes two open tables and closes the first": `room.tables().map(t => [t.id, t.closed])` equals `[[0, true], [1, false], [2, false]]`; members of 1 and 2 are the evens and odds.
  - "a word is checked against the student's own table": submit a word fitting table 2's prompt but not table 1's from a table-1 student on turn → `doesnt-match`.
  - "used words are per table": the same word is accepted at table 1 and then at table 2.
  - "one table's explosion leaves the other alone": `clock.advance(room.bombRemaining(1))` costs a heart at table 1 only; table 2's `bombRemaining(2)` went down only by the elapsed time.
  - "seat() stops every old bomb": seat again into one table, advance 120 s → no heart lost before the new table's own fuse; a heart is lost only at the new table.
  - "pause and skip act on every table": `pause()` freezes `bombRemaining(1)` and `(2)`; `skipPrompt()` deals new letters at both.
  - "offline skip per table": disconnect the student on turn at both tables, advance `AWAY_MS` → each loses one heart and the bomb moves on at each table.
  - "a watcher answers silently at the table they watch and is never on": `ctx.watch([pid], 2)` for a table-1 student; `room.tableOf(pid) === 2`; a word fitting table 2's prompt scores a silent point; table 2's `alive()` does not include them.
  - "comebacks: own table, at least 3 in, never while watching": a ghost reaching the streak at its own table with 3 alive comes back; with `seat(..., { comebacks: false })` or while watching it does not.
  - "Rising continues from the furthest lap": with `band: "rising"`, after table 1 has dealt more laps than table 2, `seat([...])` gives a table whose next prompt uses that lap's stage (check `room.state(newId)` lap via a spy bank, or the dealt `stage` passed to `bank.next`).
  - "holdTurn holds only this table": `holdTurn(4000)` on table 1 → `room.startsInMs(1) === 4000`, `room.prompt(1) === null`, `room.startsInMs(2) === null`.
- [ ] **Step 2: Run** `npx tsx --test tests/engine/tables.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** the six context methods in `makeContext` (all guarded by `this.live(g)` like the others) and the ghost change.
- [ ] **Step 4: Run** `npm test` and the type check — expect PASS.
- [ ] **Step 5: Commit** `"Engine: modes can seat players at several tables"`.

### Task 3: The split and the final's size

**Files:**
- Create: `src/engine/modes/groups-plan.ts`
- Test: `tests/engine/groups-plan.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const GROUPS_MIN_PLAYERS = 12;
  export const MIN_PER_CIRCLE = 5;
  export type GroupsChoice = "auto" | "2" | "3" | "4";
  /** null when n < GROUPS_MIN_PLAYERS. `lowered` when a hand-picked number gave circles under 5. */
  export function groupsPlan(n: number, choice: GroupsChoice): { circles: number; finalAt: number; lowered: boolean; sizes: number[] } | null;
  ```

- [ ] **Step 1: Write the failing tests:** `groupsPlan(11, "auto") === null`; auto circles for n = 12, 19, 20, 27, 28, 32 are 2, 2, 3, 3, 4, 4; `finalAt` for n = 12, 15, 18, 21, 24, 32 is 4, 5, 6, 7, 8, 8; `sizes` for (25, "auto") is `[9, 8, 8]` and always sums to n with max − min ≤ 1; `groupsPlan(13, "4")` is `{ circles: 2, lowered: true, ... }`; `groupsPlan(15, "3")` is 3 circles, not lowered; `groupsPlan(14, "3")` is 2 circles, lowered.
- [ ] **Step 2: Run** — FAIL. **Step 3:** implement (a chosen k drops to the largest k' ≤ k with `Math.floor(n / k') >= 5`). **Step 4:** PASS. **Step 5: Commit** `"Groups: the split and the final's size"`.

### Task 4: Groups mode, the circles

**Files:**
- Create: `src/engine/modes/groups.ts`
- Modify: `src/engine/modes/classic.ts` (export `TURN_SETTINGS`, `HEADS_UP`), `src/engine/modes/mode.ts`, `src/engine/room.ts`, `src/engine/registry.ts`
- Test: `tests/engine/groups.test.ts`

**Interfaces:**
- Consumes: Task 2's context methods, Task 3's `groupsPlan`, `makeTurnMode`.
- Produces, on `GameMode`: `minPlayers?: number`; `overview?(ctx): Record<string, unknown>` (the projector's top line over several tables). On `Room`: `overview(): Record<string, unknown> | null`; `start()` may return `{ ok: false; reason: "need-players"; need: number }` when there are fewer players than `mode.minPlayers` (the old `"need-2-players"` stays for modes without `minPlayers`).
- Produces `groupsMode: GameMode` (`id: "groups"`, `name: "Groups"`, description `"The class in 2 to 4 circles, each with its own bomb, then one final circle."`, `usedScope: "room"`, `counts: true`, `minPlayers: 12`). Settings: `TURN_SETTINGS`, then `{ key: "groups", label: "Groups", kind: "choice", default: "auto", options: Auto/2/3/4, help: "How many circles, each with its own bomb. Auto: 2 up to 19 students, 3 up to 27, 4 above. Every circle has at least 5." }`, `{ key: "finalHearts", label: "Final hearts", kind: "choice", default: "one", options: [{ value: "one", label: "One each" }, { value: "keep", label: "Keep their hearts" }], help: "In the final: one heart each, or the hearts they had." }`, `{ key: "order", label: "Order", kind: "choice", default: "circle", options: [{ value: "circle", label: "Round the circle" }, { value: "random", label: "Random" }], help: "Round the circle, or a surprise order where everyone has the bomb once per lap." }`, and `HEADS_UP`.
- `ctx.shared` holds `{ phase: "circles" | "final"; finalAt: number; circles: number[] /* table ids in order */; through: Record<number, PlayerId | null> /* closed circles */ }`.
- `view(ctx)` returns the inner turn mode's view plus `{ phase, group /* 1-based, circles only */, groups, stillIn: ctx.allAlive().length, finalAt, through?: PlayerId }`. `overview(ctx)` returns `{ phase, groups, stillIn, finalAt }`.
- Registry: `MODES = [classicMode, randomMode, groupsMode, everyoneMode]`.

- [ ] **Step 1: Write the failing tests** (25 players unless said, `startLives: 2`, prompt bank with several prompts):
  - "needs 12 players": with 11, `start()` deep-equals `{ ok: false, reason: "need-players", need: 12 }`.
  - "the split": 25 players → 3 open tables of sizes 9/8/8, members disjoint and covering everyone; with seed changes the members differ (random).
  - "each circle plays like Classic": in each table the bomb moves to the next seat on an accepted word, and an explosion costs that table's holder a heart.
  - "random order works per circle": `order: "random"`: everyone at a table has the bomb once per lap, never twice in a row.
  - "a circle down to 1 is through and watches the biggest circle": shrink one 6-student circle (12 players, `startLives: 1`) to 1 by explosions while the total stays above 4 → its table is closed, `view.through` is the survivor, `room.tableOf(survivor)` and the circle's ghosts point at the other open circle, the survivor can answer silently there, and no comeback happens for those ghosts.
  - "used words per circle" and "silent answers on own circle's letters" (one each).
  - "skip and pause hit every circle" (one test).
  - "counts as its own mode": a `game-start` count event carries `mode: "groups"`.
- [ ] **Step 2: Run** `npx tsx --test tests/engine/groups.test.ts` — FAIL.
- [ ] **Step 3: Implement.** Groups keeps one inner turn mode per order (`makeTurnMode({ order })`) and calls it with a **wrapped** context `{ ...ctx, endGame: (left) => circleDown(ctx, left) }` during the circles. `circleDown` closes the table, records `through`, and calls `watch(members of that table, the open circle with most alive)`; after every change re-point watchers whose circle closed. After `onExplode`, `onAway` and `onPlayerGone`, check the final trigger (Task 5 fills it in; here a stub that does nothing).
- [ ] **Step 4: Run** `npm test`, type check — PASS.
- [ ] **Step 5: Commit** `"Groups: the circles"`.

### Task 5: Groups mode, the final

**Files:**
- Modify: `src/engine/modes/groups.ts`, `src/engine/modes/mode.ts`, `src/engine/room.ts`
- Test: `tests/engine/groups.test.ts`

**Interfaces:**
- Produces, on `GameMode`: `finalOffered?(ctx): boolean`, `onStartFinal?(ctx): void`. On `Room`: `finalOffered(): boolean`; `startFinal(): { ok: true } | { ok: false; reason: "not-running" | "not-allowed" }` (works while paused too: the changeover then waits for Resume). `suddenDeathAllowed()` is false while `finalOffered()` is true.
- `export const FINAL_HOLD_MS = 4000;` in `groups.ts`. The final view adds `finalists: PlayerId[]` (the seats).

- [ ] **Step 1: Write the failing tests:**
  - "the final starts at the final's size": 12 players, 2 circles, `finalAt` 4: when the 4th-from-last goes out, `room.tables()` has one open table with the 4 alive players, `view.phase === "final"`, `room.startsInMs() === 4000`, `room.prompt() === null`; after 4000 ms a prompt shows and exactly one student is on.
  - "9 to 7 starts one final": arrange two circles' bombs to go off at the same `clock.advance` with 9 in total and one heart each on the holders → exactly one new table, 7 finalists.
  - "a kick or an offline skip can start the final" (one test each).
  - "no student loses anything at the changeover": the holders' lives in other circles are unchanged by the switch.
  - "final hearts": `finalHearts: "one"` → every finalist has 1 life; `"keep"` → lives unchanged.
  - "no comebacks in the final": a ghost answering the streak in the final stays a ghost.
  - "Start the final now": with 20 in, `room.finalOffered() === true`, `room.suddenDeathAllowed() === false`; `startFinal()` → one table with all 20; then `finalOffered() === false` and `suddenDeathAllowed() === true`.
  - "pause during the changeover": pause at 1000 ms into the hold, advance 60 s, resume → `startsInMs()` is 3000, and the first fuse starts only after it.
  - "the final ends like Classic": play the final down to one → `room.phase === "results"`, `room.winners` is the last one, and `placesOf(room)` ranks across circles by going-out order.
  - "Rising in the final continues from the furthest circle".
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the trigger (`allAlive().length <= finalAt` during the circles, or `startFinal`): shuffle the alive players, `seat([them], { comebacks: false })`, apply `finalHearts` with `revive(pid, 1)`, `holdTurn(FINAL_HOLD_MS)`, then the inner mode's `start` on the new context (unwrapped, so its `endGame` ends the game). One or zero alive at the trigger ends the game at once.
- [ ] **Step 4: Run** `npm test`, type check — PASS.
- [ ] **Step 5: Commit** `"Groups: the final"`.

### Task 6: Counting Groups as its own mode

**Files:**
- Modify: `src/server/counting/counts.ts`, `src/server/counting/stats-view.ts`, `public/app/render-stats.js`
- Test: `tests/server/counts.test.ts` (or the existing counting test file), `tests/client/render-stats.test.ts`

- [ ] **Step 1: Failing tests:** a finished counted Groups game adds to `games.groups`, not `classic`; counts saved before this change (no `groups` key) load with `groups` filled with zeros; `/stats/` shows a "Groups" row; the games-per-week text says "in all four modes".
- [ ] **Step 2: Run** — FAIL. **Step 3:** add `"groups"` to `CountMode` and `MODES`, the mode check at `game-start`, the load fallback, and `MODE_LABEL.groups = "Groups"`. **Step 4:** PASS. **Step 5: Commit** `"Counting: Groups as its own mode"`.

## Part B: who sees what

### Task 7: Views

**Files:**
- Modify: `src/engine/views.ts`
- Test: `tests/engine/views.test.ts` (or a new `tests/engine/groups-views.test.ts`)

**Interfaces:**
- Produces:
  ```ts
  export type TableView = { id: number; group: number; mode: Record<string, unknown>; prompt: { text: string; type: PromptType } | null;
    startsInMs?: number; bombRemainingMs?: number };
  // ProjectorView gains:
  tables?: TableView[];          // only while more than one circle is open or closed-but-shown (Groups circles phase)
  // When tables is present: prompt is null, mode is room.overview(), no typing, no examples.
  // LobbySetup gains: minPlayers: number; groups: { circles: number; finalAt: number; lowered: boolean } | null;
  // PlayerView.me gains: through?: true; watching?: number /* group number they watch */;
  // HostView and ControlView: suddenDeathButton: "ready" | "waiting" | "final" | null  ("final" = Start the final now)
  ```
  A player view is built from `t = room.tableOf(pid)`: `prompt(t)`, `modeView(t)`, `startsInMs(t)`, `bombRemainingMs` of t, `examplesOf(t)`, live typing of t's `current`; it never carries `tables`. `me.next` uses `room.nextUp(t)`.

- [ ] **Step 1: Failing tests:** projector during circles has `tables.length === 3`, `prompt === null`, no `typing`, no `examples`; each laptop's `mode.seats` are its own circle and its `prompt` its own circle's; typing at circle 2 shows on circle 2's laptops only, never on the projector or circle 1's laptops; a watcher's view has `me.watching` and the watched circle's prompt; a late joiner's view uses `mainTable()` and does not throw; in the final, `tables` is absent and the projector shows live typing as Classic; lobby `setup.groups` is `{ circles: 3, finalAt: 8, lowered: false }` for 25 players and null under 12; `suddenDeathButton` is `"final"` during the circles and `"ready"` in the final.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** `npm test` PASS. **Step 5: Commit** `"Views: Groups' tables, each laptop its own circle"`.

### Task 8: The hub: moments per table, scoped typing, the new command

**Files:**
- Modify: `src/server/hub.ts`, `src/server/protocol.ts`, `src/engine/room.ts` (the `onChange` scope)
- Test: `tests/server/hub.test.ts`, `tests/server/protocol.test.ts`
- Modify: `scripts/load-test.ts`

**Interfaces:**
- `Room` option `onChange?: (scope?: { typingAt: number }) => void`; `typing()` passes `{ typingAt: tableId }` when more than one table is open.
- `COMMANDS` gains `"startFinal"`; the hub calls `room.startFinal()`.
- `Moment` gains `{ kind: "final" }` (Groups' overview phase changed from circles to final) and the explosion moment becomes `{ kind: "explosion"; table?: number }` (the table of a player who lost a heart; left out with one table).
- Per-table turn ages: a player's `turnElapsedMs` is their table's; the host view keeps top-level `turnElapsedMs` with one open table, else puts `turnElapsedMs` on each `tables[i]`.
- A scoped broadcast sends only to player clients whose `tableOf(pid)` is in the scope, with `lastEvent: null` and `moments: []`, and does not touch `seen`, `refused` or `sparks`. A full broadcast queued in the same microtask wins.
- `npm run load-test -- --groups`: 32 bots in mode `groups` (`groups: "4"`), all typing.

- [ ] **Step 1: Failing tests:** a keystroke in circle 1 sends to circle 1's players only (count `conn.send` calls per fake connection); a word accepted in circle 2 gives a `word` moment to everyone; an explosion in circle 3 carries `table` = circle 3's id; the final's start gives one `final` moment; `startFinal` parses in the protocol and a student can't send it; Classic's moments and turn ages are unchanged (existing tests).
- [ ] **Step 2:** FAIL. **Step 3:** implement; in `load-test.ts` add the `--groups` flag (mode `groups`, 32 bots, each bot's typing counted; the views-per-bot cap scales with the bot's circle, not the room).
- [ ] **Step 4:** `npm test` PASS; run `npm run load-test` and `npm run load-test -- --groups` and record both "Submit to next view" lines in the commit message. Expect the Groups median within about 2× of Classic's.
- [ ] **Step 5: Commit** `"Hub: Groups' moments per circle, typing to own circle only, Start the final now"`.

## Part C: the screens

Read `docs/design-principles.md` first. Keep renderers pure (escaped HTML strings); only `*-page.js` touch the DOM.

### Task 9: Lobby, game bar, control panel

**Files:**
- Modify: `public/app/host-bar.js`, `public/app/render-projector.js` (Start bomb), `public/app/host-page.js` / `public/host.html` (Create screen and lobby Mode buttons), `public/app/host-cards.js`, `public/app/render-control.js`, `public/app/control-page.js`, `public/app/render-player.js` (`need-players` reason text)
- Test: `tests/client/host-bar.test.ts`, `render-projector.test.ts`, `host-cards.test.ts`, `render-control.test.ts`

- [ ] **Step 1: Failing tests:** `setupLine` for Groups gives `"3 groups · final at 8"` and `"3 groups (too few for 4) · final at 5"`, and under 12 `"Needs 12 players · try Classic"`; the Start bomb says `NEEDS 12 PLAYERS` with 0 players and `NEEDS 3 MORE` with 9; Mode buttons run Classic, Random, Groups, Everyone at once; `suddenDeathButton` with `"final"` renders `Start the final now`, armed `Start the final now?` with `data-cmd="startFinal"`; the control panel lists players under "Group 1", "Group 2"… during the circles (from `view.tables[].mode.seats`) and as one list otherwise.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** `npm test` PASS. **Step 5: Commit** `"Lobby and controls for Groups"`.

### Task 10: The projector during the circles

**Files:**
- Create: `public/app/render-groups.js`
- Modify: `public/app/render-projector.js`, `public/app/host-page.js` (one bomb motion tracker per table id), `public/app/style.css`
- Test: `tests/client/render-groups.test.ts`

**Interfaces:**
- `renderGroups(view, ui)` with `ui.bombs?: Map<number, BombState>`: for each `view.tables[i]`, calls `renderCircle` with a sub-view `{ ...view, mode: table.mode, prompt: table.prompt, startsInMs: table.startsInMs, bombRemainingMs: table.bombRemainingMs, typing: undefined, turnElapsedMs: table.turnElapsedMs }` and no examples. Layout classes `groups-2` (side by side), `groups-3` (a row), `groups-4` (two rows of two). Top line `<b>20</b> still in. The final starts at <b>8</b>.` A closed circle shows its `through` student with the tag `Through to the final` and no bomb.

- [ ] **Step 1: Failing tests:** 2/3/4 tables give the right class and that many bombs; the top line has the numbers from `view.mode`; no live typing or example words appear even if present in a table's data; a closed circle has the tag and no bomb; every nickname is escaped.
- [ ] **Step 2:** FAIL. **Step 3:** implement; match the mockups `docs/groups/2-bombs.webp`, `3-bombs.webp`, `4-bombs.webp`. **Step 4:** `npm test` PASS, then a 1920 × 1080 screenshot of each layout with 25 and 32 players: names at least 25 px tall in the 3-in-a-row layout (measure the name plate's font size in the page). **Step 5: Commit** `"Projector: the circles side by side"`.

### Task 11: The changeover, the final and the sound

**Files:**
- Modify: `public/app/render-projector.js`, `public/app/render-circle.js` (the tag), `public/app/render-player.js`, `public/app/player-page.js`, `public/app/sound.js` (driver), `public/app/motion.js`
- Test: `tests/client/render-projector.test.ts`, `render-player.test.ts`, `sound.test.ts`

- [ ] **Step 1: Failing tests:** while `mode.phase === "final"` and `startsInMs` is present, the projector and every laptop show `THE FINAL` with the finalists' names (escaped); in the final the projector shows the `THE FINAL` tag where `SUDDEN DEATH` sits, and Sudden death's tag replaces it once on; the sound driver ticks at the calm rate while `view.tables` is present (whatever each table's age), plays an explosion per `explosion` moment, and on the `final` moment plays the game start's sound timed so its bell rings when `startsInMs` reaches 0 (`startsInMs − 1320` ms later, at once if less).
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** `npm test` PASS. **Step 5: Commit** `"The final: announcement, tag and sound"`.

### Task 12: The student's laptop

**Files:**
- Modify: `public/app/render-player.js`, `public/app/player-page.js`
- Test: `tests/client/render-player.test.ts`

- [ ] **Step 1: Failing tests:** a Groups laptop draws only its own circle's seats (from `mode.seats`) with its own letters, live typing and example words, as `docs/groups/student-laptop.webp`; `me.through` shows `You're through to the final!` and, with `me.watching`, `Watching group 2. You can answer silently for points.`; a ghost watching another circle sees that circle's letters.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** `npm test` PASS. **Step 5: Commit** `"Laptop: your own circle"`.

## Part D: the texts

### Task 13: Every text that describes how the site works

**Files (at least):** `public/teachers.html` (modes table row, "Short on time?"), `public/host.html` (Create screen, "How a lesson works"), `public/app/host-bar.js` / More settings help texts (done in Tasks 4 and 9; check them), `README.md`, `CLAUDE.md`, `docs/EXTENDING.md`, `src/engine/modes/README.md` (the modes table and the table API), `docs/design-principles.md` (the Groups layout), `docs/improvements.md`. Then `grep -rn "Everyone at once\|Random" public src docs README.md CLAUDE.md` and fix every place that lists the modes.

- [ ] **Step 1:** Write `tests/client/teachers-text.test.ts` additions: the For teachers page's modes table has a Groups row and the "Short on time?" line mentions Groups. Run — FAIL.
- [ ] **Step 2:** Write the texts. Game lengths go in only after Task 14 measures them (leave the time out until then, then fill it in).
- [ ] **Step 3:** `npm test` PASS. **Step 4:** Write `docs/groups/booklet-changes.md`: a short list of what changed for the teachers' booklet PDF. **Step 5: Commit** `"Texts: Groups everywhere the modes are described"`.

## Part E: measuring and pictures

### Task 14: Game lengths, screenshots, e2e, final review

**Files:**
- Create: `scripts/measure-groups.ts` (and `npm run measure:groups` in `package.json`)
- Modify: `scripts/screenshots.ts`, `tests/e2e/bots.e2e.ts`

- [ ] **Step 1:** `scripts/measure-groups.ts` runs real word lists (`data/generated/`) in an engine `Room` with the fake clock, drives every student with `createBrain` (`public/app/bot-brain.js`, speed "normal") from their own `playerView`, Normal setup, and prints the median, shortest and longest game length and the median wait between a student's turns, for Classic and Groups at 15, 25 and 30 students, 20 games each. Run it; put the numbers into the texts (Task 13) and `docs/groups/measured.md`.
- [ ] **Step 2:** In `scripts/screenshots.ts` add: lobby with the Groups setup line and with "NEEDS 3 MORE"; the projector with 2, 3 and 4 circles; the changeover; the final with its tag; a laptop in a circle; a laptop through to the final; the control panel by group; More settings for Groups. Every theme. Run `npm run screenshots`.
- [ ] **Step 3:** Add one e2e test: 12 bots, mode Groups, Fast setup: the projector shows 2 bombs, a laptop shows only its circle's names, and the game reaches `THE FINAL`. Run `npm run test:e2e`.
- [ ] **Step 4:** `npm test`, type check, `npm run load-test -- --groups` all pass.
- [ ] **Step 5: Commit** `"Groups: measured lengths, screenshots and e2e"`, push, and open the draft pull request (PR template if any) so Roy gets a free deploy preview.
