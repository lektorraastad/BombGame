# Sudden death Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Sudden death button for Classic and Random. It drops everyone still in to one heart, stops comebacks and bonus hearts, deals very easy letters on short hidden fuses, and counts nothing more, until one student is left.

**Architecture:** Sudden death is a state of the running game (`off`, `waiting` while paused, `on`) kept on the room's `Game` record. Each rule changes in the one place that already owns it: the room (hearts, letters, bonus heart, examples, counting), the shared turn mode in `classic.ts` (fuses), and the ghost activity (comebacks). The hub turns the start into a `sudden-death` moment with a heart drop that isn't an explosion. The browser draws the announcement, the tag and the quicker flame from the views.

**Tech Stack:** TypeScript engine and server (`tsx --test`), plain ES module client in `public/app`, Playwright end-to-end tests.

**Spec:** `docs/superpowers/specs/2026-12-10-sudden-death-design.md` (approved by Roy on 10 December 2026, with announcement look A and the four wordings). Mockups: `docs/superpowers/specs/2026-12-10-sudden-death-mockups/`.

## Global Constraints

- The timing numbers live in one file, `src/engine/sudden-death.ts`: fuse 4000 to 8000 ms, top-up 4000 ms, start freeze 3000 ms, explosion freeze 1500 ms. No upper limit on the fuse.
- The announcement shows for 3000 ms (`SUDDEN_ANNOUNCE_MS` in `public/app/motion.js`).
- Exact words (approved): "SUDDEN DEATH"; "One heart each. Short fuses."; the button "Sudden death", armed "Sudden death now?", while paused "Sudden death on Resume"; the ghost line "Sudden death: no comebacks. Keep answering for ghost points".
- Classic and Random only. Everyone at once never offers the button.
- The room's settings are never changed. Play again starts a normal game.
- Nothing typed in sudden death is reported to the counting. The game's end is reported as a game without a winner.
- The projector and the ⚙ overlay never show scores, ghost points, tokens or the passcode. "Waiting for Resume" is never sent to students' laptops.
- Every new message is validated; all rendered text is escaped; a bad message never crashes the server.
- All new animation sits inside `@media (prefers-reduced-motion: no-preference)`.
- The bomb's flame stays inside `public/app/bomb.js`.
- Test-first: watch each test fail before writing the code. `npm test` and `npx tsc -p tsconfig.json` stay green after every task.
- Commits end with the session's two attribution lines. Push only to `claude/sleepy-cannon-4vkvpj`.

## Review Focus

1. **Visible countdown style:** in sudden death no number shows and the bomb has no burning fuse. A correct word must not re-arm a visible `turnTime` fuse. Test: Task 2.
2. **Pressed while paused, then End game or a kick that leaves one player before Resume:** the game ends normally, and nothing breaks on a later Resume. Test: Task 1.
3. **A student offline on turn when it starts:** the offline skip still runs (5 s), and their one heart then knocks them out. Test: Task 2.
4. **A double press (two windows), or `suddenDeath` in the lobby, in results, in Everyone at once:** refused with a reason, and the hub answers without crashing. Tests: Tasks 1 and 3.
5. **A reload during the announcement:** a fresh laptop or projector doesn't replay the announcement or the heart drop (the first view after a load starts no moments), but it does show the tag. Test: Task 4.

---

### Task 1: The room keeps the state, and the room's own rules

**Files:**
- Create: `src/engine/sudden-death.ts`
- Modify: `src/engine/room.ts`, `src/engine/modes/mode.ts`
- Test: `tests/engine/sudden-death.test.ts` (new; copy the `setup()` pattern from `tests/engine/offline-skip.test.ts`)

**Interfaces:**
- Produces, in `src/engine/sudden-death.ts`:
  `SUDDEN_FUSE_MIN_MS = 4000`, `SUDDEN_FUSE_MAX_MS = 8000`, `SUDDEN_TOPUP_MS = 4000`, `SUDDEN_START_FREEZE_MS = 3000`, `SUDDEN_EXPLOSION_FREEZE_MS = 1500`, and `export type SuddenDeath = "off" | "waiting" | "on"`.
- Produces, in `ModeContext`: `suddenDeath(): boolean`, true only while it is `on`.
- Produces, in `GameMode`: optional `onSuddenDeath?(ctx: ModeContext): void`. It is called once when sudden death turns on, after the hearts drop. A mode without it can't have sudden death.
- Produces, on `Room`:
  - `suddenDeath(): SuddenDeath`, the current game's state, or `"off"` with no game;
  - `startSuddenDeath(): { ok: true } | { ok: false; reason: "not-running" | "not-allowed" | "already-on" }`.

- [ ] **Step 1: Write the failing tests** in `tests/engine/sudden-death.test.ts`. Classic and Random run each one, as in `offline-skip.test.ts`:
  - `startSuddenDeath turns it on: every alive player with more than one heart drops to one, and a player on one keeps it`, with startLives 3 and maxLives 3. After a word costs one player a heart, all alive players have `lives === 1` and `room.suddenDeath() === "on"`.
  - `refuses outside a running game`: in the lobby and in results it gives `{ ok: false, reason: "not-running" }`.
  - `refuses in Everyone at once`: `{ ok: false, reason: "not-allowed" }`, and the state stays `"off"`.
  - `refuses a second press`: `{ ok: false, reason: "already-on" }`. While `"waiting"` it also gives `"already-on"`.
  - `pressed while paused waits for Resume`: the state is `"waiting"`, lives are unchanged, and the prompt is unchanged. After `resume()` the state is `"on"`, lives are 1, and the prompt is new.
  - `waiting, then End game: the game ends without a winner and nothing throws`.
  - `deals very easy letters only`: with `band: "hard"`, every prompt dealt after the start (skip it 20 times) has `common >= 15`.
  - `a finished bonus alphabet pays no heart`, with `bonusAlphabet: true`. The bonus letters are set so one accepted word finishes them, and the player is on one heart: lives stay 1.
  - `no example answers after an explosion`: with `exampleAnswers: true`, after the bomb goes off in sudden death, `room.examples` is `[]`.
  - `nothing is counted after the start, and the end is a game without a winner`. `onCount` collects events. After the start, a turn word, a refused word and an explosion add no event. The last event is `{ kind: "game-end", winner: false }`, even though a winner exists (`room.winners.length === 1`).
  - `Play again starts a normal game`: after results, `playAgain()` then `start()` gives `suddenDeath() === "off"`, lives back to startLives, and `room.settings` deep-equals the settings before the button.
- [ ] **Step 2: Run them and watch them fail.**
  Run: `npx tsx --test tests/engine/sudden-death.test.ts`
  Expected: FAIL (`startSuddenDeath` is not a function).
- [ ] **Step 3: Implement.**
  - **`Game`:** add `sudden: SuddenDeath`, starting at `"off"` in `start()`.
  - **`startSuddenDeath()`:**
    - not running gives `"not-running"`;
    - `!g.mode.onSuddenDeath` gives `"not-allowed"`;
    - not `"off"` gives `"already-on"`;
    - paused sets `"waiting"` and calls `changed()`;
    - otherwise it calls a private `beginSuddenDeath(g)`.
  - **`beginSuddenDeath(g)`:**
    - sets `"on"`;
    - closes the open prompt with `closePrompt(g, null)`;
    - clears the examples;
    - sets `lives = Math.min(lives, 1)` for alive players;
    - calls `g.mode.onSuddenDeath(g.ctx)`, then `changed()`.
  - **`resume()`:** after `phase = "playing"`, if the state is `"waiting"`, call `beginSuddenDeath(g)` instead of re-arming the old bomb.
  - **`newPrompt()`:** while on, deal with `band: "rising", stage: 1`.
  - **`bonusHeartPays(g)`:** returns `g.sudden !== "on"`.
  - **`explodedPrompt`:** leaves the examples empty while on.
  - **`emit()`:** returns early while on, unless `e.kind === "game-end"`.
  - **`finish()`:** reports `winner: false` while on. Keep `this.winners` as given.
  - **The context:** add `suddenDeath: () => this.game === g && g.sudden === "on"`.

  Until Task 2, give Classic and Random a minimal `onSuddenDeath(ctx) { ctx.newPrompt(); }` so the room tests can run.
- [ ] **Step 4: Run the tests until they pass, then the whole suite and the type check.**
  Run: `npx tsx --test tests/engine/sudden-death.test.ts && npm test && npx tsc -p tsconfig.json`
  Expected: all PASS, no type errors.
- [ ] **Step 5: Commit** with the message `feat(engine): sudden death state in the room`.

### Task 2: The fuses, and no comebacks

**Files:**
- Modify: `src/engine/modes/classic.ts`, `src/engine/knockout/ghost.ts`
- Test: `tests/engine/sudden-death.test.ts`

**Interfaces:**
- Consumes: the constants and `ctx.suddenDeath()` from Task 1.
- Produces: `makeTurnMode`'s `onSuddenDeath`, which deals a new prompt and arms a hidden fuse of 4000 to 8000 ms plus `SUDDEN_START_FREEZE_MS`. In `view()`, `bombEndsAt` is absent while sudden death is on.

- [ ] **Step 1: Write the failing tests.** Classic and Random run each one, and the visible-timer ones run with `timerStyle: "visible", turnTime: 12`:
  - `the start: same holder, a new prompt, a hidden fuse of 7 to 11 s`. The holder is unchanged, `room.bombVisible() === false`, and `7000 <= bombRemaining() <= 11000`.
  - `after an explosion: the next student, a hidden fuse of 5.5 to 9.5 s`.
  - `an offline skip and a kick give a fresh 4 to 8 s fuse with no freeze`.
  - `a correct word tops the fuse up to 4 s, and never down`. With less than 4 s left, a word leaves 4000 ms. With 6 s left (advance the clock so more than 4 s remains), it is unchanged.
  - `visible countdown style: no countdown in sudden death`. After the start and after a correct word, `room.bombVisible() === false`, `projectorView(room).bombRemainingMs === undefined` and `room.modeView()!.bombEndsAt === undefined`.
  - `Skip letters gives a fresh 4 to 8 s fuse`.
  - `ghosts get points but never come back`. Ghost activity with `comeback: true, comebackStreak: 2` and 5 players, one knocked out before the start. After the start, the ghost answers two prompts in a row: they are still not alive, their `ghostPoints` went up by 2, and `activityView(ghost).comebackAvailable === false`.
  - `a player offline on turn when it starts is skipped after AWAY_MS and is out`.
- [ ] **Step 2: Run them and watch them fail.**
  Run: `npx tsx --test tests/engine/sudden-death.test.ts`
  Expected: the new tests FAIL.
- [ ] **Step 3: Implement in `classic.ts`.**
  - `armFresh(ctx, extraMs = 0)`: while on, `ctx.armBomb(SUDDEN_FUSE_MIN_MS + ctx.random() * (SUDDEN_FUSE_MAX_MS - SUDDEN_FUSE_MIN_MS) + extraMs, false)`, in either timer style.
  - `passTo(ctx, from, order, extraMs = 0)` passes it on. `onExplode` passes `SUDDEN_EXPLOSION_FREEZE_MS` while on.
  - `onWord` while on: if `bombRemaining() < SUDDEN_TOPUP_MS`, arm `SUDDEN_TOPUP_MS` hidden. Never the visible re-arm.
  - `onSuddenDeath(ctx)`: `ctx.newPrompt(); armFresh(ctx, SUDDEN_START_FREEZE_MS)`.
  - `view`: add `bombEndsAt` only if `visible(ctx) && !ctx.suddenDeath()`.

  In `ghost.ts`, the revive condition and `comebackAvailable` also need `!ctx.suddenDeath()`.
- [ ] **Step 4: Run the tests until they pass, then the whole suite and the type check.**
  Run: `npx tsx --test tests/engine/sudden-death.test.ts && npm test && npx tsc -p tsconfig.json`
  Expected: all PASS.
- [ ] **Step 5: Commit** with the message `feat(engine): sudden death fuses and no comebacks`.

### Task 3: Views, the command and the moment

**Files:**
- Modify: `src/engine/views.ts`, `src/server/protocol.ts`, `src/server/hub.ts`
- Test: `tests/engine/views.test.ts`, `tests/server/protocol.test.ts`, `tests/server/hub.test.ts`

**Interfaces:**
- Consumes: `room.suddenDeath()` and `room.startSuddenDeath()`.
- Produces:
  - `ProjectorView.suddenDeath: boolean`: true only while it is `"on"`. Players get it through `playerView`.
  - `ControlView.suddenDeathButton: "ready" | "waiting" | null`:
    - `"ready"` while running, the mode has `onSuddenDeath`, and the state is off;
    - `"waiting"` while waiting;
    - otherwise `null`.

    It needs `Room.suddenDeathAllowed(): boolean` (true when the room is running and the mode has the hook).
  - `"suddenDeath"` added to `COMMANDS`.
  - `Moment` gets `{ kind: "sudden-death" }`.

- [ ] **Step 1: Write the failing tests.**
  - **Views:**
    - `projector and player views say suddenDeath only while on`: false while waiting, true once on.
    - `controlView gives suddenDeathButton`: `"ready"` while playing Classic, `"waiting"` while paused after the press, `null` once on, `null` in Everyone at once, the lobby and results.
    - `the player view never carries suddenDeathButton`.
  - **Protocol:** `parses { t: "cmd", cmd: "suddenDeath" }`.
  - **Hub:**
    - `suddenDeath from the host starts it and sends a sudden-death moment and a hearts moment for the dropped players, with no explosion and lastEvent not "explosion"`.
    - `pressed while paused, Resume brings the sudden-death and hearts moments`.
    - `refused in Everyone at once answers with the reason and the room keeps going`. Follow how the hub answers a refused `start` (`res` with `ok: false`).
    - `a student's socket can't send suddenDeath`, like the other host commands.
- [ ] **Step 2: Run them and watch them fail.**
  Run: `npx tsx --test tests/engine/views.test.ts tests/server/protocol.test.ts tests/server/hub.test.ts`
  Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - **The views:** fill the new fields.
  - **The protocol:** add the command.
  - **The hub's command switch:** `case "suddenDeath": res = room.startSuddenDeath(); break;`.
  - **`Seen`:** add `sudden: boolean` (from `room.suddenDeath() === "on"`).
  - **`suddenNow`:** a start between two broadcasts is `prev !== null && !prev.sudden && next.sudden`.
  - **`momentsBetween`:** when `suddenNow`, push `{ kind: "sudden-death" }` and the hearts moment, both when prev was paused and when it was playing.
  - **`livesLost`:** when `suddenNow`, `explosion` is false, so `lastEventBetween` gives no explosion and the projector plays the falling note (sound.js already plays `fall()` for hearts without an explosion).
- [ ] **Step 4: Run the tests until they pass, then the whole suite and the type check.**
  Run: `npm test && npx tsc -p tsconfig.json`
  Expected: all PASS.
- [ ] **Step 5: Commit** with the message `feat(server): sudden death command, views and moment`.

### Task 4: The announcement and the quicker flame (motion and bomb)

**Files:**
- Modify: `public/app/motion.js`, `public/app/bomb.js`
- Test: `tests/client/motion.test.ts`, `tests/client/bomb.test.ts`

**Interfaces:**
- Consumes: the `sudden-death` moment, and `view.suddenDeath`.
- Produces:
  - in `motion.js`: `export const SUDDEN_ANNOUNCE_MS = 3000`, and `createMotion(...).suddenAnnounce(): number | null`, the ms since the moment, while it is under 3000;
  - in `bomb.js`: `SUDDEN_TENSION_START = 0.6`, `SUDDEN_TENSION_FULL_MS = 8000`, and `export function tensionProgress(ageMs: number, sudden: boolean): number`, from 0 to 1. Normal is `age / TENSION_FULL_MS`. Sudden is `0.6 + 0.4 * min(1, age / 8000)`.
  - The `Tension` type gets an optional `sudden?: boolean`.
  - `motion.tension()` uses `tensionProgress` with the latest view's `suddenDeath`, so the ticks speed up too.

- [ ] **Step 1: Write the failing tests.**
  - **Motion:**
    - `a sudden-death moment starts the announcement for 3000 ms`: `suddenAnnounce()` is 0 at the start, 2999 later, then null. While it runs, `busy()` is true.
    - `the first view after a load never starts it`: a first view carrying the moment gives null.
    - `tension() in sudden death starts at 0.6 and reaches 1 at 8 s`.
  - **Bomb:**
    - `tensionProgress` gives the values above.
    - `renderBomb with tension.sudden draws the flame already grown`: the inline scale at age 0 is `1 + 0.45 * 0.6²` (1.162), and the class is `bomb-grow sudden`.
    - `the sudden flame's CSS animation lasts SUDDEN_TENSION_FULL_MS and sits inside the no-preference block`: check `BOMB_CSS`.
- [ ] **Step 2: Run them and watch them fail.**
  Run: `npx tsx --test tests/client/motion.test.ts tests/client/bomb.test.ts`
  Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - `bombState()` passes `sudden: v.suddenDeath === true` inside `tension`.
  - `renderBomb` uses `tensionProgress` for the flicker speed and the inline scale (`1 + (TENSION_SCALE - 1) * p * p`).
  - With `sudden`, the class is `bomb-grow sudden`, with keyframes `bomb-grow-sudden` from that start scale to `TENSION_SCALE` over 8000 ms ease-in, in the no-preference block.
- [ ] **Step 4: Run the tests until they pass, then the whole suite and the type check.**
  Run: `npm test && npx tsc -p tsconfig.json`
  Expected: all PASS.
- [ ] **Step 5: Commit** with the message `feat(client): sudden death announcement timing and flame`.

### Task 5: The screens: the button, the announcement, the tag, the laptop

**Files:**
- Modify:
  - `public/app/host-bar.js`, `public/app/render-control.js`, `public/app/host-page.js`, `public/app/panel-page.js`;
  - `public/app/render-circle.js`, `public/app/render-projector.js`, `public/app/render-player.js`, `public/app/player-page.js`;
  - `public/app/style.css`.
- Test: `tests/client/host-bar.test.ts`, `tests/client/render-control.test.ts`, `tests/client/render-circle.test.ts`, `tests/client/render-projector.test.ts`, `tests/client/render-player.test.ts`

**Interfaces:**
- Consumes: `view.suddenDeathButton`, `view.suddenDeath` and `motion.suddenAnnounce()`.
- Produces:
  - `renderHostBar(view, { endArmed, sdArmed, soundText })` and `ControlUi.sdArmed`;
  - `CircleOptions.suddenAnnounce?: number | null`;
  - the button's `data-cmd="suddenDeath"`.

- [ ] **Step 1: Write the failing tests.**
  - **The button (host bar and control panel):**
    - `"ready"` gives "Sudden death" between "Skip letters" and "End game";
    - with `sdArmed` it gives "Sudden death now?" with class `armed`;
    - `"waiting"` gives a disabled "Sudden death on Resume" with class `waiting`;
    - `null` gives no button.
  - **The circle:**
    - with `suddenAnnounce: 500` it draws `.sd-announce`: "SUDDEN DEATH" on letter tiles and "One heart each. Short fuses.", in the spotlight's place, with `animation-delay:-500ms`;
    - with null, nothing.
  - **The projector:** `view.suddenDeath` gives `.sd-tag` "SUDDEN DEATH" top left, and never with a score.
  - **The laptop:**
    - the tag in the top bar;
    - the bonus letters row hidden while on;
    - the ghost screen's hint says the approved ghost line exactly, and `.back-meter` is absent;
    - every text is escaped.
- [ ] **Step 2: Run them and watch them fail.**
  Run: `npx tsx --test tests/client/host-bar.test.ts tests/client/render-control.test.ts tests/client/render-circle.test.ts tests/client/render-projector.test.ts tests/client/render-player.test.ts`
  Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - **The renderers.**
  - **The two-click handling** in `host-page.js` and `panel-page.js`. It mirrors End game:
    - the first click arms it;
    - the second click within `END_CONFIRM_MS` sends `{ t: "cmd", cmd: "suddenDeath" }`;
    - it disarms after the timeout, and when the view's `suddenDeathButton` isn't `"ready"`.
  - **The pages** pass `suddenAnnounce` from motion to the circle.
  - **The styles:** `.sd-tag` and `.sd-announce` in `style.css`, as in the mockups: letter tiles in the bomb's red with a light rim, using the theme variables. The announcement's fade in and out goes inside the no-preference block.
- [ ] **Step 4: Run the tests until they pass, then the whole suite and the type check.**
  Run: `npm test && npx tsc -p tsconfig.json`
  Expected: all PASS.
- [ ] **Step 5: Look at it.**
  Run the dev server (`npm run dev`, passcode `test`) with the bot page and 12 bots. Press Sudden death, and screenshot the projector, a laptop and a ghost laptop. Compare them with mockups 1, 3, 5, 6 and 7.
  Expected: they match the mockups' layout. Nothing overlaps the seats, at 15 and at 30 players.
- [ ] **Step 6: Commit** with the message `feat(client): sudden death button, announcement and tag`.

### Task 6: End-to-end test, docs and screenshots

**Files:**
- Modify:
  - `tests/e2e/game.e2e.ts`;
  - `README.md`, `CLAUDE.md`;
  - `docs/design-principles.md`, `docs/EXTENDING.md`, `docs/improvements.md`;
  - `docs/screenshots/` (via `npm run screenshots`, plus the screenshot script if it needs the new screens).

- [ ] **Step 1: Write the end-to-end test.** `sudden death: the host presses it twice, every laptop shows the tag and one heart, the last student standing wins`. Three players on 3 hearts: press, see "Sudden death now?", press again, and check:
  - `.sd-tag` on the projector and on each laptop;
  - one heart each;
  - then let the fuses run out until the results show a winner.
- [ ] **Step 2: Run it.**
  Run: `npm run test:e2e -- --trace off`
  Expected: PASS, along with the rest.
- [ ] **Step 3: Write the docs.**
  - **`README.md`:** the button, and a tip on when to press it. That's "about 4 minutes left" for now; the measuring after the pull request decides the final words.
  - **`CLAUDE.md`:** the design list entry, and rename "The Final round button (part C)" in "What's next" to Sudden death.
  - **`design-principles.md`:** the announcement, the tag and the sudden flame.
  - **`EXTENDING.md`:** the `onSuddenDeath` mode hook.
  - **`improvements.md`:** the parked fuse limit, and the game-length clock.
- [ ] **Step 4: Refresh the screenshots.**
  Run: `npm run screenshots`
  Expected: the new sudden-death screens appear in every theme. Shrink new or changed PNGs with `-strip -colors 256 PNG8:`.
- [ ] **Step 5: Run the load test, the whole suite and the type check.**
  Run: `npm run load-test && npm test && npx tsc -p tsconfig.json`
  Expected: all PASS.
- [ ] **Step 6: Commit** with the message `docs: sudden death in the README, guides and screenshots`.

### After the build (not a task: the finishing steps)

- The final whole-branch review, then a **draft** pull request with a deploy preview.
- **Measuring, on the deploy preview with the bot page:** 15 bots and 25 bots. Press Sudden death and time it to the winner, three games each. Put the times in the pull request. Don't change the numbers: Roy decides.
- Roy tries it on the preview. No merge on a lesson day.
