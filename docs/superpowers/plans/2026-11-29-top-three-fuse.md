# The Top Three and the Fuse (Batch 8) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** At the end of a game, show places 1 to 3. A lit fuse runs round the circle and reveals them, the top three gather in the middle, and the winner gets their own tune. Then the award cards come in below, and the word wall follows.

**Architecture:**
- **Engine:** it counts knock-out moments per game, and `results.places` is worked out from them (in `src/engine/endgame.ts`). The word-wall timer is longer when there are places.
- **Client:** a pure `finale.js` (timeline, lap geometry, tune notes) and a pure `render-finale.js` (HTML of the ring at a given elapsed time).
  - The projector's awards step and the laptop's results use them.
  - `motion.js` times the finale from the existing server `win` moment.
  - The sound driver schedules the fizz, the chimes and the winner's tune once, through Web Audio delays.

**Tech Stack:** TypeScript engine (tsx, `node:test`), plain ES modules in `public/app/` (JSDoc types, `tsc` check), CSS in `public/app/style.css`, Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-11-29-top-three-fuse-design.md`. The mockup sources in `docs/superpowers/specs/2026-11-29-batch-8-mockups/source/` (`big.js`, `whole.js`, `audio.js`, `tunes.js`, `ending.js`, `gather*.js`, `lit.js`, `fuse.*`, `circle.css`) are the reference for every size, easing and timing. Read them, but don't copy their structure.

## Global Constraints
- Renderers are pure functions that return escaped HTML. Only `*-page.js` files touch the DOM. Every nickname goes through `esc()` (or `tiles()`, which escapes).
- Colours come only from theme variables (`--tile`, `--tile-edge`, `--tile-ink`, `--spark`, `--lives`, `--muted`, `--plate`, `--plate-ink`, `--stage`, `--stage-light`, `--names`, `--panel`). Never write a hex colour.
- **Motion:**
  - Every movement sits under `@media (prefers-reduced-motion: no-preference)`. Without it, only end states show.
  - Moments are drawn from an elapsed time, with inline `animation-delay: <scheduled − elapsed>ms`, so a redraw never restarts them (the pattern in `render-results.js` `podium()`).
- **Projector:** places show only as the tiles 1, 2 and 3. Never a number of points or words.
- **Laptops are silent.**
- **Times are milliseconds from when the results show** (after `RESULTS_HOLD_MS`):
  - wait 400, lap 4400 with the stops `[[0,0],[0.7,0.86],[1,1]]`;
  - flame out at 4800, bomb out at 5000;
  - winner walks at 5400, winner tiles at 6400, burst at 7350;
  - ring fade and cards lift at 9250, cards in at 9950 + k·160 (450 each);
  - the end, `FINALE_MS`, is 10880.
- `WORDS_STEP_MS` stays 11 500. The new `FINALE_WORDS_STEP_MS` is 21 500.
- Tests come first: watch each test fail before writing the code.
- Commit messages end with the attribution lines this session's reminder gives.

## Review Focus
1. **A projector reloaded during the results** shows the end picture and the cards straight away, with no replayed sound (Task 5's test "no finale moment: end picture with cards visible").
2. **Show words pressed in the middle of the lap** gives the wall at once, and the fizz and the tune stop (Task 7's test "stopFinale cuts scheduled sound"; Task 8 e2e).
3. **A winner whose name has no a–z letters** (for example "Øy 99", or only digits) still gets tiles and a chord, and nothing crashes (Task 3's test "tuneNotes with no letters").
4. **More than 20 students** (two rings): the fuse passes every seat in seat order, and every seat's pass time is in `[400, 4800]` (Task 3's test "two rings: pass times rise in lap order").
5. **A shared win** with places pushed down (2 winners, so the next place is 3): the layout and the lap still work (Task 1's test "shared win pushes places down"; Task 3's test "shared win: lap starts at the first winner in seat order").

---

### Task 1: Knock-out moments and `results.places` (engine)

**Files:**
- Modify: `src/engine/room.ts`:
  - `Player` gets `knockedAt: number | null`;
  - `Game` gets `knockMoment: number`;
  - `explode()` increments `g.knockMoment` before `g.mode.onExplode`;
  - `loseLife()` sets `p.knockedAt = g.knockMoment` when lives reach 0;
  - reset `knockedAt = null` wherever `comebackUsed` is reset (`start()` and the lobby reset).
- Modify: `src/engine/endgame.ts` (new `placesOf`).
- Modify: `src/engine/views.ts`: `Results` gets `places: Place[]`, and `results()` fills it.
- Test: `tests/engine/places.test.ts` (new; reuse the `setup` pattern from `tests/engine/endgame.test.ts`).

**Interfaces:**
- Produces `export type Place = { id: PlayerId; place: 1 | 2 | 3 }` and `export function placesOf(room: Room): Place[]` in `endgame.ts`.
- Produces `Results.places: Place[]`, in the projector view and every player view.

**`placesOf` rules:**
1. No winners still in the room means `[]`.
2. Winners are place 1.
3. Every other player still in the room with `role === "player"` and `knockedAt !== null` is grouped by `knockedAt`, latest group first.
4. A group's place is 1 + the number of players ranked above it. Keep groups whose place is ≤ 3.
5. While the total is above 6, drop the lowest non-winner group.
6. Within a place, use join order (`room.players()` order).

- [ ] **Step 1: Write the failing tests** in `tests/engine/places.test.ts`. Each test ends a game through real explosions (with the fake clock, as `classic.test.ts` does) or `room.context().endGame(...)`, then asserts `placesOf(room)`.
  - `classic: last out is 2nd, the one before is 3rd`: 4 players, `startLives: 1`. They are knocked out in the order C, B, A, and D wins. Expect `[{D,1},{A,2},{B,3}]`.
  - `everyone: same round shares a place, 1,2,2 has no 3rd`: 4 players, Everyone at once, `startLives: 1`. Round 1 knocks out A; round 2 knocks out B and C together. Expect `[{D,1},{B,2},{C,2}]`.
  - `shared win pushes places down`: Everyone at once. The last 2 go out in the same round (a shared win). The student knocked out in the round before is place 3, and there is no place 2.
  - `ghost comeback: the later knock-out counts`: `comeback: true`. A comes back and is knocked out last, so A is 2nd.
  - `kicked student is skipped and the next moves up`.
  - `host ends early: no places` (`room.endGame()` path, which calls `finish([])`).
  - `two players: only 1 and 2`.
  - `more than six in the middle drops the lowest group`: Everyone at once, a 2-player shared win plus a group of 5 sharing place 3. Expect only the 2 winners.
  - `places is in the projector view and a player view, with no points`: `Object.keys` of each entry is exactly `["id","place"]`.
- [ ] **Step 2: Run and see them fail.** Run `npx tsx --test tests/engine/places.test.ts`. Expected: FAIL (`placesOf` is not exported).
- [ ] **Step 3: Implement** the room fields, `placesOf` and `Results.places` as above.
- [ ] **Step 4: Run the tests.** Run `npx tsx --test tests/engine/places.test.ts && npm test && npx tsc -p tsconfig.json`. Expected: all pass.
- [ ] **Step 5: Commit** with the message `Batch 8: places 1 to 3 from the knock-out order`.

### Task 2: The longer word-wall timer (engine)

**Files:**
- Modify: `src/engine/room.ts`:
  - `export const FINALE_WORDS_STEP_MS = 21_500;` next to `WORDS_STEP_MS`;
  - `finish()` uses it when `placesOf(this).length > 0`, or `WORDS_STEP_MS` otherwise.
- Test: `tests/engine/places.test.ts`.

**Interfaces:**
- Produces `FINALE_WORDS_STEP_MS`.

- [ ] **Step 1: Write the failing tests.**
  - `words step after 21.5 s with places`: at `FINALE_WORDS_STEP_MS - 1` the step is `"awards"`; after advancing 1 ms it is `"words"`.
  - `words step after 11.5 s without places (host ended)`.
- [ ] **Step 2: Run and see them fail.** Run `npx tsx --test tests/engine/places.test.ts`. Expected: the first test fails.
- [ ] **Step 3: Implement** the timer choice in `finish()`.
- [ ] **Step 4: Run the tests.** Run `npm test`. Expected: all pass. Fix any existing test that assumed 11.5 s with a winner by using the constant.
- [ ] **Step 5: Commit** with the message `Batch 8: the word wall waits for the finale`.

### Task 3: `finale.js`: the timeline, the lap and the tune (client, pure)

**Files:**
- Create: `public/app/finale.js`.
- Test: `tests/client/finale.test.ts`.

**Interfaces:**
- Consumes `seatPosition(i, n)` and `ONE_RING_MAX` from `circle-geometry.js`, and `results.places`.
- Produces (all pure, with JSDoc types):
  - `export const FINALE`: `{ WAIT: 400, LAP: 4400, STOPS: [[0,0],[0.7,0.86],[1,1]], WALK_AFTER: 500, WALK: 900, PLATE_OUT: 880, TILES_AFTER: 1000, TILE_STEP: 75, EMPTY_AFTER: 800, FLAME_OUT: 4800, BOMB_OUT: 5000, WINNER_WALK: 5400, WINNER_TILES: 6400, POP: 7350, BURST: 950, CARDS_AT: 9250, CARD_IN: 9950, CARD_STEP: 160, CARD_MS: 450, END: 10880 }`.
  - `export function lapPlan(n: number, seatPlaces: (0|1|2|3)[]): { start: number, dir: 1 | -1, passMs: number[] }`. `seatPlaces[i]` is seat i's place (0 for none).
    - `start` is the first seat with place 1.
    - `dir`: the direction in which the last place-3 seat comes before the first place-2 seat (counting steps from `start`). If neither direction does that, the direction that reaches a place-3 seat first. If neither place exists, 1 (clockwise).
    - `passMs[i]` is when the flame passes seat i. The start seat passes at the end, `FINALE.WAIT + FINALE.LAP`.
  - `export function fusePath(n: number, start: number, dir: 1 | -1, aspect: number): { d: string, passFraction: number[] }`.
    - It returns a closed SVG path in a `0 0 (100·aspect) 100` viewBox, from the start seat round to it.
    - The radius at each seat's angle is that seat's ring radius (`seatPosition`). Between seats it is cosine-interpolated, so one ring gives the plain ellipse and two rings weave.
    - Sample 720 points. `passFraction[i]` is seat i's arc-length fraction along the path.
  - `export function timeAtFraction(f: number): number`: the STOPS mapped to ms, plus `WAIT`.
  - `export function tuneNotes(names: string[]): number[]`, in Hz, at most 12.
  - `export function tuneChord(notes: number[]): number[]`: `[523, 784, first, last]`, or `[523, 784, 1047]` when there are no notes.

**`tuneNotes` mapping:**
```js
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760]; // C5 D5 E5 G5 A5 C6 D6 E6 G6 A6
const ALPHABET = "abcdefghijklmnopqrstuvwxyzæøå";
// For each character of the names joined: lower-case it. æ, ø and å are looked up as they are;
// otherwise take the base letter with NFD and drop the combining marks. Its index i in ALPHABET
// gives SCALE[i % 10]. Characters not in ALPHABET are skipped. Stop at 12 notes.
```

- [ ] **Step 1: Write the failing tests.**
  - `lapPlan meets 3rd before 2nd, winner last`: n 15, winner at seat 13, 2nd at 8, 3rd at 3. Expect `passMs[3] < passMs[8] < passMs[13]` and `passMs[13] === 4800`.
  - The mirror case, which flips `dir`.
  - `shared win: lap starts at the first winner in seat order`.
  - `two rings: pass times rise in lap order`: n 30. Every `passMs` is in `[400, 4800]` and strictly increasing in lap order.
  - `timeAtFraction`: 0 gives 400, 0.86 gives 400 + 0.7·4400, and 1 gives 4800.
  - `tuneNotes("Ingrid")` equals `[1568, 784, 1175, 1319, 1568, 784]`.
  - `tuneNotes` with "Åse" uses the index of å (28), so it gives 1568 first; "é" maps as "e".
  - `tuneNotes with no letters`: `["99 🙂"]` gives `[]`, and `tuneChord([])` is `[523, 784, 1047]`.
  - `at most 12 notes` for a long name and for joined shared winners.
  - `fusePath` with one ring: `passFraction` is strictly increasing in lap order and the start seat is 1.
- [ ] **Step 2: Run and see them fail.** Run `npx tsx --test tests/client/finale.test.ts`. Expected: FAIL (the module is missing).
- [ ] **Step 3: Implement** `finale.js`.
- [ ] **Step 4: Run the tests.** Run `npx tsx --test tests/client/finale.test.ts && npx tsc -p tsconfig.json`. Expected: pass.
- [ ] **Step 5: Commit** with the message `Batch 8: the finale's timeline, lap and tune`.

### Task 4: `render-finale.js`: the ring at a given time (client, pure, with CSS)

**Files:**
- Create: `public/app/render-finale.js`.
- Modify: `public/app/style.css`: a new section, "The finale (render-finale.js)", with the static end states, and movement only under `no-preference`.
- Test: `tests/client/render-finale.test.ts`.

**Interfaces:**
- Consumes `FINALE`, `lapPlan`, `fusePath`, `timeAtFraction` (Task 3), `seatedPlayers`, `seatPosition` and `ONE_RING_MAX`, `renderBomb`, `avatarImg`, `tiles`, `esc`.
- Produces `export function renderFinale(view: any, opts: { elapsedMs: number | null, compact: boolean, aspect?: number, meId?: string }): string`.
  - `elapsedMs: null` means the end picture: every delay is far negative, so each animation sits at its end.
  - The root is `<div class="circle finale${compact ? " compact" : ""}">`.

**Markup (class names are what later tasks and the e2e use):**
- **The seats:** each `.seat` is placed with `seatPosition`, with an inline `--p` (pass) and `--d` (dim or light up) as delays. A seat is `.dim` (no place), or `.hi` with `data-place="1|2|3"` and a `.place` tile. Knocked-out students also get `.out`, so they start faded. The student's own seat (`meId`) gets `.me`.
- **The fuse:** `<svg class="fuse" viewBox="0 0 {100·aspect} 100" preserveAspectRatio="none">` holds `path.ash`, `path.edge` and `path.core` (`pathLength="100"`, a dashoffset animated from 0 to −100 by the stops).
- **The flame:** `.flame`, an SVG element inside the same svg so it shares the uniform viewBox. It moves along the path with `<animateMotion>` using `keyPoints`/`keyTimes` from the stops and `begin` = (400 − elapsed) ms, or a CSS `offset-path` in the viewBox units. Pick one, and test that it is drawn on the path.
- **The gathered names:** `.gname[data-place]` holds the name as `tiles()`.
  - Place 1 is at (50%, 50% − 7.7%), with tiles at 6.9cqh and the emoji scaled 2.3.
  - Place 2 is at (50% − 16.7%, 50% + 15.8%), place 3 at (50% + 16.7%, 50% + 15.8%), with tiles at 4.2cqh and the emoji at 1.5.
  - With several students in one place, they stand side by side, centred on that spot, at 0.75 of the size.
- **The rest:** `.empty` (a dashed circle at the seat), `.burst` (16 tiles, "WORDFIRE" twice, the directions from `lit.js`/`big.js`), `.warm` and `.halo`.

**CSS animations** use the mockup's keyframes and easings:
- the hop (8px, 320ms);
- the dim (0.6s to opacity 0.36, grayscale 0.6);
- the grow (×1.8, 480ms);
- the place pop (380ms at +220);
- the pulse ring (650ms);
- the walk (900ms, `cubic-bezier(.4,0,.2,1)`);
- the plate out (200ms);
- the tile pop (400ms, with a 900ms yellow flash; place 1 stays `--spark`);
- the lift (380ms, to −0.2em, peak −0.55em);
- the burst (950ms);
- the flame out (260ms) and the bomb out (320ms).

- [ ] **Step 1: Write the failing tests.**
  - `end picture: top three in the middle, others dim`: 15 players with places 1, 2 and 3, `elapsedMs: null`. There are three `.gname`, with the place-1 name's tiles; there are 12 `.seat.dim`; the `.place` tiles read 1, 2 and 3.
  - `delays come from elapsed`: at `elapsedMs: 1000`, the winner's walk delay is `5400 − 1000 = 4400ms`, and a seat's `--p` equals `passMs[i] − 1000`.
  - `names are escaped`: a nickname `<b>&` appears only escaped.
  - `two winners: both gnames place 1, side by side`.
  - `compact adds the class and keeps the same structure`.
  - `meId marks the seat .me`.
- [ ] **Step 2: Run and see them fail.** Run `npx tsx --test tests/client/render-finale.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `render-finale.js` and its CSS.
- [ ] **Step 4: Run the tests.** Run `npx tsx --test tests/client/render-finale.test.ts && npm test && npx tsc -p tsconfig.json`. Expected: pass. Also run `node docs/superpowers/specs/2026-11-29-batch-8-mockups/source/server.mjs` and compare the end state by eye with `05-big-screen-end.png` (a temporary page is fine; don't commit it).
- [ ] **Step 5: Commit** with the message `Batch 8: the finale ring`.

### Task 5: The projector: finale, then cards below (client)

**Files:**
- Modify: `public/app/motion.js`:
  - `finale()` returns `{ elapsedMs }` from `winAt` while `now() − winAt < FINALE.END` (and ≥ 0), and `null` otherwise;
  - `busy()` stops counting `showingWin()` (the CSS runs the finale, and one draw is enough).
- Modify: `public/app/render-results.js`: `awardsStep` uses the finale when `results.places` isn't empty.
  - The markup is `<main class="p-results step-awards has-finale">`, with the small logo, `<div class="p-finale">${renderFinale(view, {elapsedMs, compact:false, aspect})}</div>`, then `.r-awards` with each `.r-card`'s delay set to `CARD_IN + k·CARD_STEP − elapsed`.
  - There is no `<h1>Game over</h1>` and no trophy in that case.
  - With no places, keep today's markup unchanged.
- Modify: `public/app/render-projector.js` (`ResultsUi` gains `finale` and `aspect`) and `public/app/host-page.js` (pass `finale: motion.finale()` and `ringAspect`).
- Modify: `public/app/style.css`:
  - `.has-finale` layout: the finale fills the screen;
  - at `CARDS_AT`, the dim seats, `.fuse`, `.empty` and `.warm` fade (500ms), and `.p-finale .gname`/`.hi` lift by 13vh (900ms);
  - the cards slide in 4vh (450ms ease-out);
  - with reduced motion, the faded and lifted end state and the cards show at once.
- Test: `tests/client/render-results.test.ts`, `tests/client/motion.test.ts`.

**Interfaces:**
- Consumes `renderFinale` (Task 4) and `FINALE` (Task 3).
- Produces `motion.finale(): { elapsedMs: number } | null`.

- [ ] **Step 1: Write the failing tests.**
  - `render-results`: `places present: finale and cards, no Game over heading`.
  - `render-results`: `no places: today's step 1 unchanged` (the existing tests keep passing).
  - `render-results`: `no finale moment: end picture with cards visible` (`ui.finale` null gives the cards' delays at or below −`FINALE.END`).
  - `motion`: `finale() starts at the held results and ends after FINALE.END`.
  - `motion`: `finale() is null after a reload` (no win moment).
- [ ] **Step 2: Run and see them fail.** Run `npx tsx --test tests/client/render-results.test.ts tests/client/motion.test.ts`. Expected: the new tests fail.
- [ ] **Step 3: Implement** the changes above.
- [ ] **Step 4: Run the tests.** Run `npm test && npx tsc -p tsconfig.json`. Expected: pass.
- [ ] **Step 5: Commit** with the message `Batch 8: the projector's finale and the cards below`.

### Task 6: The laptop: finale beside "Your game" (client)

**Files:**
- Modify: `public/app/render-player.js`, `results()`. When `results.places` isn't empty, the left card becomes `<section class="r-two r-finale">${renderFinale(view, { elapsedMs: ui.finale?.elapsedMs ?? null, compact: true, aspect: ui.aspect, meId: view.me?.id })}</section>`.
  - "You won!" stays under it when the student won.
  - Otherwise (no winner), today's winner card stays.
- Modify: `public/app/player-page.js` (pass `finale: motion.finale()`) and `public/app/style.css` (`.r-finale`, with the same stacking under 1100px).
- Test: `tests/client/render-player.test.ts`.

**Interfaces:**
- Consumes `renderFinale`, `motion.finale()`.

- [ ] **Step 1: Write the failing tests.**
  - `laptop results with places: finale beside Your game`.
  - `own seat marked`.
  - `no winner: today's card` (the existing test still passes).
- [ ] **Step 2: Run and see them fail.** Run `npx tsx --test tests/client/render-player.test.ts`.
- [ ] **Step 3: Implement** the changes above.
- [ ] **Step 4: Run the tests.** Run `npm test && npx tsc -p tsconfig.json`. Expected: pass.
- [ ] **Step 5: Commit** with the message `Batch 8: the laptop's finale`.

### Task 7: Sound: the fizz, the chimes and the winner's tune (projector)

**Files:**
- Modify: `public/app/sound.js`:
  - `Sound` gains `fizz(delaySec, lapSec, slowSec)`, `chime(delaySec = 0)`, `winTune(notes, stepSec, chord, delaySec, chordDelaySec)` and `stopFinale()`;
  - all finale sounds go through one `finaleGain` node, made per call into `master`, and `stopFinale()` disconnects it;
  - the driver's `resultsShown()` is replaced by `finaleShown(cues, reduced)`.
- Modify: `public/app/host-page.js`:
  - when the results first draw with `motion.finale()`, call `sounds.finaleShown(cuesFor(view), matchMedia("(prefers-reduced-motion: reduce)").matches)`;
  - call `sounds.stopFinale()` when the step becomes `"words"` or the phase leaves `"results"` (the driver can do this itself in `view()`).
- Modify: `public/app/finale.js`: `export function finaleCues(view): { lapSec: number, slowSec: number, chimesSec: number[], tuneSec: number, notes: number[], chord: number[], popSec: number }`, from `lapPlan`, `FINALE` and `tuneNotes`/`tuneChord` (winner names joined in seat order).
  - `chimesSec`: the tile start time (pass + 500 + 1000) for each place-3 and place-2 student. Places 3 and 2 chime once each, at their first student.
- Test: `tests/client/sound.test.ts`, `tests/client/finale.test.ts`.

**Sound values (spec section 6):**
- **Fizz:**
  - noise band-passed at 4200 Hz (Q 0.8) with an occasional crackle;
  - gain ramps to 0.05 in 0.25 s, holds until `slowSec`, ramps to 0.02 at the lap's end, then to silent over 0.25 s;
  - it starts at `WAIT`.
- **Tune:**
  - a triangle note of 0.16 s per note, `TILE_STEP` apart, from `WINNER_TILES` at `PEAK` (0.18);
  - the chord at `POP`, each note at `PEAK × 0.5`, for 0.9 s.
- **Reduced motion:** only `winTune` plays, at delay 0, with the chord straight after the notes. No fizz and no chimes.
- **Remove** `fanfare()` and its uses.

- [ ] **Step 1: Write the failing tests** (with the existing fake AudioContext in `sound.test.ts`).
  - `finaleShown schedules fizz, two chimes and the tune once`: the fake records `start` times. Expect the fizz at 0.4 s, chimes at the cue times, the first tune note at 6.40 s and the chord at 7.35 s.
  - `reduced: only the tune`.
  - `stopFinale cuts scheduled sound`: the gain is disconnected.
  - `the step to words stops the finale`.
  - `finaleShown twice in one game plays once`.
  - `Sound level Off plays nothing`.
  - `finaleCues for the Ingrid fixture`: `notes` equals `tuneNotes(["Ingrid"])`.
- [ ] **Step 2: Run and see them fail.** Run `npx tsx --test tests/client/sound.test.ts tests/client/finale.test.ts`.
- [ ] **Step 3: Implement** the changes above.
- [ ] **Step 4: Run the tests.** Run `npm test && npx tsc -p tsconfig.json`. Expected: pass.
- [ ] **Step 5: Commit** with the message `Batch 8: the fizz, the chimes and the winner's own tune`.

### Task 8: End-to-end, screenshots and docs

**Files:**
- Modify: `tests/e2e/game.e2e.ts`:
  - update the results assertions around lines 1360 and 1536, which use `.p-winner`/`.win-burst`, so that with places they check `.p-finale .gname[data-place="1"] .tiles`;
  - add new cases.
- Modify: `scripts/screenshots.ts`:
  - projector and laptop results at the end picture (`reducedMotion: "reduce"` or after `FINALE.END`) in every theme, replacing `*-13-projector-results.png` and `*-14-student-results.png`;
  - add `workshop-27-projector-finale-lap.png`, taken mid-lap with animations paused at 3000 ms.
- Modify: `README.md` (what the class sees at the end), `docs/design-principles.md` (the agreed layout and the moments: the finale, the cards below and the winner's tune), and `CLAUDE.md` (batch 8 built, the things for Roy to watch, and the screenshot names).

- [ ] **Step 1: Write the failing e2e cases.**
  - `finale: the top three on the projector`: 4 bots, Classic, 1 life. After the game, `.p-finale .gname` has 3 entries and place 1 is the winner's tiles; after 11 s the cards are visible.
  - `Show words in the middle of the lap gives the wall at once`.
  - `a projector reload during the results shows the end picture and cards`.
  - `30 students: two rings, finale renders, no console errors`.
- [ ] **Step 2: Run and see them fail, then pass.** Run `npm run test:e2e`. The new cases pass with Tasks 1 to 7 in place. If one fails, fix the cause in the owning task's code.
- [ ] **Step 3: Refresh the screenshots and docs.** Run `npm run screenshots`, then look at the new projector and laptop images in Workshop and Night fuse.
- [ ] **Step 4: Run everything.** Run `npm test && npx tsc -p tsconfig.json && npm run test:e2e && npm run load-test`. Expected: all pass.
- [ ] **Step 5: Commit** with the message `Batch 8: end-to-end tests, screenshots and docs`, then push to the session branch.
