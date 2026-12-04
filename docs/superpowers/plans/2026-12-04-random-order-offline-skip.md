# Random order and the offline skip: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A third game mode, Random (Classic with a shuffled order per lap, and an optional private "You're next!"), and an offline student on turn being skipped after 5 seconds at the cost of a heart.

**Architecture:** `src/engine/modes/classic.ts` becomes a factory for "turn modes" with one turn-passing path and an order rule (`circle` or `random`); `classicMode` and `randomMode` both come from it. The room owns the 5-second offline timer (it already owns the bomb timer and pausing) and calls one new optional mode hook, `onAway`. The hub tells a skip apart from an explosion so the projector shows no boom.

**Tech Stack:** TypeScript engine and server (node:test via tsx), plain ES-module browser client.

**Spec:** `docs/superpowers/specs/2026-12-04-random-order-offline-skip-design.md`

## Global Constraints
- Test-first: write each test, watch it fail, then write the code. `npm test` and `npx tsc -p tsconfig.json` pass after every task.
- The projector view, the control (⚙) view and the hub's shared host view never carry the Random order, the queue, or who is next. Only `playerView(room, pid).me.next` does, and only for that student.
- Everyone at once is unchanged.
- `AWAY_MS = 5000`.
- Mode ids: `"classic"`, `"random"`, `"everyone"`; registry order `[classicMode, randomMode, everyoneMode]`; button label "Random".
- New setting key `headsUp` (Random only): boolean, default `false`, label `You're next!`, help `Random: the next student's own laptop shows "You're next!" one turn early. Never on the projector.`
- Laptop copy: `You're next!`.
- No game-logic change in design-only files; visual work follows `docs/design-principles.md` (Workshop theme).

## Review Focus
1. A student back from ghost in Random, while a lap is running: they get the bomb later in that lap, never twice in a lap, and never right after themselves. (Task 1 test.)
2. The offline timer across pause/resume, a reconnect at 4.9 s, and the fuse running out before 5 s: none may double-fire or skip a student who is back. (Task 3 tests.)
3. Everyone offline at once (Wi-Fi cut): no hearts lost from skips. A second student coming back online restarts the 5 s count for the one on turn. (Task 3 tests.)
4. A skip that knocks the second-last player out ends the game with the right winner and places. (Task 3 test.)
5. A kicked or knocked-out "next" student: the heads-up moves to the new next student and never points at someone out of the game. (Task 2 test.)

---

### Task 1: Turn modes: Classic and Random share one turn-passing path

**Files:**
- Modify: `src/engine/modes/classic.ts`
- Modify: `src/engine/registry.ts` (`MODES = [classicMode, randomMode, everyoneMode]`)
- Test: `tests/engine/random.test.ts` (new); `tests/engine/classic.test.ts` must stay green unchanged.

**Interfaces:**
- Produces: `export function makeTurnMode(o: { id: string; name: string; description: string; order: "circle" | "random"; extraSettings?: SettingDecl[] }): GameMode` in `classic.ts`; `export const classicMode = makeTurnMode({ id: "classic", order: "circle", ... })` (name/description unchanged); `export const randomMode = makeTurnMode({ id: "random", name: "Random", description: "One bomb, passed in a surprise order. Everyone has it once per lap.", order: "random", extraSettings: [headsUp decl] })`.
- Produces (internal, used by Tasks 2 and 3): `upcoming(ctx): PlayerId | undefined` (the student who gets the bomb next, no side effects) and `passTo(ctx, from)` (the only place the bomb moves to the next student). `onWord`, `onExplode`, `onPlayerGone` all move the bomb through one `advance(ctx, from)` that picks via the order rule.
- State for random: `queue: PlayerId[]` (the rest of this lap, in order) and `done: PlayerId[]` (had the bomb this lap). Never in `view()`.

Random order rule (the one algorithm the tests don't fully pin):
```
start: current = random alive; done = [current]; queue = shuffle(other alive); 
advance(from):
  queue = queue.filter(alive)
  revived = alive players not in queue, not in done, not `from`  → each inserted at a random index of queue (0..len)
  if queue empty: newLap(from)
  current = queue.shift(); done.push(current)
  if queue empty after the shift: newLap(current)   // so upcoming() is always known
newLap(last): done = []; queue = shuffle(alive except none); if queue.length > 1 and queue[0] === last, swap queue[0] with queue[1 + floor(random * (len-1))]
  (when newLap runs after the shift, `done` must start as [current])
upcoming(): first alive in queue; else undefined
```
Use `ctx.random()` for every shuffle (Fisher–Yates).

- [ ] **Step 1: Write failing tests** in `tests/engine/random.test.ts`, with a `setup(n, settings, seed)` like `classic.test.ts` but `modes: [classicMode, randomMode]` and `mode: "random"`. Play by submitting valid fixture words for `cur(room)` (and by `advance` to explode):
  - `random declares Classic's settings plus headsUp, default false` (`room.settings.headsUp === false`, `fuseMin === 10`, `usedScope === "room"`).
  - `every alive student has the bomb exactly once per lap` (n = 6, record 18 turns: each consecutive block of 6 is a permutation of the ids).
  - `nobody has the bomb twice in a row, across laps` (n = 3 and n = 2, 60 turns over several seeds: `turns[i] !== turns[i+1]`).
  - `the order is not always the seat order` (n = 6, some seed among 1..5 gives a first lap that is not a rotation of the seats).
  - `a knocked-out student is left out of the rest of the lap` (`startLives: 1`, explode on one student, they never come up again).
  - `a student back from ghost joins the running lap` (n = 4, `knockout: "ghost"`; knock one out, revive with `room.context().revive(id, 1)`, then within the next lap's remainder + 1 full lap they appear exactly once per lap and never twice in a row).
  - `the view never carries the queue` (`Object.keys(view)` is exactly `seats, current, timerStyle, lastWord, skipped` plus `bombEndsAt` when visible; note `skipped` arrives in Task 3, so assert it then; here assert no `queue`/`done`/`next` keys).
  - `presets apply to random` (`updateSettings({ preset: "fast" })` sets `fuseMin` 6 in mode random).
- [ ] **Step 2: Run** `npx tsx --test tests/engine/random.test.ts`. Expected: FAIL (no `randomMode` export).
- [ ] **Step 3: Implement** `makeTurnMode` and `randomMode` in `classic.ts`, add to `MODES`.
- [ ] **Step 4: Run** `npm test`. Expected: all pass, `classic.test.ts` unchanged.
- [ ] **Step 5: Commit** `Random order: a shuffled lap, sharing Classic's turn passing`.

### Task 2: "You're next!" reaches only the next student's laptop

**Files:**
- Modify: `src/engine/modes/mode.ts` (optional hook), `src/engine/modes/classic.ts`, `src/engine/room.ts`, `src/engine/views.ts`
- Test: `tests/engine/random.test.ts`, `tests/engine/views.test.ts` if it exists, else add to `random.test.ts`

**Interfaces:**
- Produces: `GameMode.nextUp?(ctx: ModeContext): PlayerId | undefined` (both turn modes implement it with `upcoming`); `Room.nextUp(): PlayerId | undefined` — undefined unless a game is running (playing or paused), `settings.headsUp === true` and the mode has `nextUp`; `PlayerView["me"].next?: true`, set only when `room.nextUp() === pid` and that student is alive.

- [ ] **Step 1: Write failing tests:**
  - `heads-up off: no laptop gets me.next` (default settings, every `playerView` lacks `next`).
  - `heads-up on: exactly the upcoming student gets me.next` (play 10 turns; after each, exactly one player view has `me.next === true`, and it is the student who then gets the bomb).
  - `the heads-up moves when the next student is kicked` (kick the `next` one; the new `next` is alive and is who gets the bomb).
  - `never on the projector or the control view` (`JSON.stringify(projectorView(room))` and `controlView(room)` contain no `"next"` key; the next student's id appears in neither except in `players`/`seats`).
  - `Classic never sends me.next` even with `headsUp: true` passed in (Classic doesn't declare it, so it resolves away).
- [ ] **Step 2: Run** `npx tsx --test tests/engine/random.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the hook, `Room.nextUp()` and the `me.next` field.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `Random: an optional private "You're next!"`.

### Task 3: The room skips an offline student on turn after 5 seconds

**Files:**
- Modify: `src/engine/modes/mode.ts`, `src/engine/modes/classic.ts`, `src/engine/room.ts`
- Test: `tests/engine/offline-skip.test.ts` (new; run each case in both `classic` and `random`)

**Interfaces:**
- Produces: `export const AWAY_MS = 5000` in `room.ts`; `GameMode.onAway?(ctx: ModeContext, pid: PlayerId): void` — "the student on turn has been offline for AWAY_MS: they lose a life and the turn moves on". Turn modes: `ctx.loseLife(pid)`, set `skipped = { pid, n: n + 1 }`, end the game if one is left, else `passTo(ctx, pid)` (new prompt, fresh fuse). No `explodedPrompt` call (no examples).
- Produces: turn-mode `view()` gains `skipped: { pid: PlayerId; n: number } | null` (null at start; `n` counts skips this game). Used by Task 4.
- Room: a private away timer `{ pid, handle, endsAt }` plus a paused remainder. `private checkAway(): void`, called from `changed()` (so after every join/reconnect, disconnect, kick, start, submit, explode, skip, pause, resume and revive). Rules:
  - No running game, or the mode has no `onAway`: clear it.
  - Paused: stop the timer and keep its remaining time for the same student.
  - The target is the alive player for whom `mode.isOn` is true and `connected === false`, but only if at least one alive player is connected (safety net). No target: clear it.
  - Same target as the running timer: leave it. A new target: start a fresh `AWAY_MS` timer (or, on resume, the kept remainder).
  - On firing: re-check the target is still the same and still valid, then `g.knockMoment++`, `mode.onAway(ctx, pid)`, `changed()`.
  - `finish`, `start`, `playAgain` and `close` clear it. The fuse running out first explodes as today (the mode passes the bomb; `checkAway` then clears or retargets).

- [ ] **Step 1: Write failing tests** (fake clock from `makeDeps`, long fuse e.g. `timerStyle: "visible", turnTime: 60`):
  - `an offline student on turn loses a heart after 5 s and the bomb moves on` (disconnect current; advance 4999 ms: same current, same lives; advance 1 ms: lives −1, current changed, new prompt dealt).
  - `back within 5 s, they keep the turn` (disconnect, advance 4000, `room.join(sameToken, name)`, advance 2000: same current, same lives).
  - `the bomb reaching an offline student starts the 5 s` (disconnect the upcoming student first, then a word passes the bomb to them; 5 s later they lose a heart).
  - `the fuse runs out first: an ordinary explosion` (`turnTime: 5`, advance 2000, disconnect the current student: at 3000 more the bomb explodes; exactly one heart lost, `room.examples` set as usual, and no extra heart lost 5 s after the disconnect).
  - `the wait pauses with the game` (disconnect, advance 3000, pause, advance 60000: nothing; resume, advance 1999: nothing; advance 1: heart lost).
  - `everyone offline: nobody is skipped` (disconnect all alive; advance 30000 with a 60 s fuse: no lives lost; reconnect one other student: 5 s later the current one is skipped).
  - `out is out: a skip on the last heart knocks out and can end the game` (n = 2, `startLives: 1`: skip ends the game, `room.winners` is the other student, `knockedAt` set).
  - `the view counts skips` (`view.skipped` is `{ pid, n: 1 }` after one skip; null at start).
  - `Everyone at once ignores offline students` (mode everyone, disconnect one, advance 6000: no lives lost before the round ends).
- [ ] **Step 2: Run** `npx tsx --test tests/engine/offline-skip.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `AWAY_MS`, `onAway` in the interface and both turn modes, `checkAway` in the room.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `An offline student on turn is skipped after 5 seconds, for a heart`.

### Task 4: The hub shows a skip as a lost heart, not an explosion

**Files:**
- Modify: `src/server/hub.ts` (`Seen`, `seenOf`, `momentsBetween`, `lastEventBetween`)
- Test: `tests/server/hub.test.ts`

**Interfaces:**
- Consumes: the mode view's `skipped: { pid, n } | null` from Task 3.
- `Seen` gains `skip: string | null` (`"pid:n"`) and `skipPid: string | null`. When `next.skip !== prev.skip`, the skipped student's heart drop still gives `{ kind: "hearts" }`, but counts toward `{ kind: "explosion" }` and `lastEvent: "explosion"` only if some *other* student's lives also went down.

- [ ] **Step 1: Write failing tests** in `hub.test.ts` (following its existing broadcast tests): `a skip sends a hearts moment and no explosion` (moments include `hearts` with the skipped pid, no `explosion`, `lastEvent` null); `an explosion still sends both` (unchanged behaviour, guard).
- [ ] **Step 2: Run** `npx tsx --test tests/server/hub.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `Hub: a skipped turn drops a heart without a boom`.

### Task 5: The screens: a third Mode button and "You're next!" on the laptop

**Files:**
- Modify: `public/app/render-projector.js` (`MODES` → add `["random", "Random"]` between Classic and Everyone at once), `public/app/host-memory.js` (`MODES` and the `Choices` typedef gain `"random"`), `public/app/render-player.js` (waiting state), the laptop's CSS file for the new line (find it via the existing `.hint` rule)
- Test: `tests/client/render-projector.test.ts`, `tests/client/host-memory.test.ts`, `tests/client/render-player.test.ts`

**Interfaces:**
- Consumes: `view.me.next === true` from Task 2.
- The laptop's waiting screen (the `status` block around `turnLine`, `render-player.js:338`) shows `<p class="next-up">You're next!</p>` when `view.me.next === true` and the student is alive and not on. Style it in the Workshop look (`docs/design-principles.md`): noticeable but calmer than the my-turn glow. Not on the ghost screen.
- `setupLine` in `host-bar.js` needs no change (Random falls to Classic's timing text); add a test that pins it.

- [ ] **Step 1: Write failing tests:** the lobby shows three Mode buttons in the order Classic, Random, Everyone at once, with Random pressed when `setup.mode === "random"`; `host-memory` remembers and restores `"random"`; the laptop shows "You're next!" only with `me.next === true` (absent without it, absent when `me.isOn`); `setupLine({ mode: "random", ... })` gives the Classic text.
- [ ] **Step 2: Run** `npx tsx --test tests/client/*.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` and `npx tsc -p tsconfig.json`. Expected: PASS. Then `npm run dev` and look at it with the bot page (`/bots/`): a Random game, heads-up on, and a bot tab closed mid-turn (the seat says offline, 5 s later a heart drops without a boom).
- [ ] **Step 5: Commit** `Screens: Random on the Mode buttons, "You're next!" on the laptop`.

### Task 6: Docs, screenshots and the end-to-end run

**Files:**
- Modify: `README.md` (Mode choices at lines ~85, ~96, ~107: add Random; a short "Random order" paragraph with the "You're next!" switch under More settings; "An offline student" paragraph: 5 s wait, a heart, nothing skipped if everyone drops), `CLAUDE.md` ("Where the game stands": batch 12 part 1; add the spec to the list), `docs/EXTENDING.md` (section 1: the optional `onAway` and `nextUp` hooks, and `makeTurnMode` for a new turn order), `docs/screenshots/` via `npm run screenshots` (add the laptop with "You're next!" to `scripts/screenshots.ts`).
- [ ] **Step 1:** Update the docs in plain language for Roy.
- [ ] **Step 2:** Add a screenshot case and run `npm run screenshots`. Expected: new and refreshed PNGs, no errors.
- [ ] **Step 3:** Run `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`. Expected: all pass.
- [ ] **Step 4: Commit** `Docs and screenshots for Random order and the offline skip`.
