# First impressions (batch 7) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every student screen from joining to playing look finished and like one product: a new join page, an emoji page with a circle of emoji round the bomb, tidier small texts while playing, and the name "Wordfire".

**Architecture:** Browser-only work in `public/`, plus one new field in the player's own view. Renderers stay pure functions returning escaped HTML; `player-page.js` stays the only DOM code. Two new pure modules hold the new logic (`emoji-ring.js`, `join-form.js`) and one new renderer holds the lobby (`render-lobby.js`).

**Tech Stack:** Plain ES modules with no build step, CSS with the theme's named colours, `tsx --test` unit tests, Playwright end-to-end tests.

**Spec:** `docs/superpowers/specs/2026-11-28-first-impressions-design.md`. Read it and look at the eight pictures in `docs/superpowers/specs/2026-11-28-first-impressions-mockups/` before any task. The pages in `mockups/source/` give sizes, spacing and colour mixes; they are throwaway and must not be copied as product code (no escaping, no tests).

## Global Constraints

- No change to how a game is played, scored or won. The only server change is `me.bonusLetters` (Task 2).
- No colour values outside `public/app/themes.css`. Use the named colours and `color-mix()` of them.
- Two typefaces only: Rubik 800 (`--font-display`) for the logo, tiles, plates, headings, labels and numbers; Lexend (`--font-read`) for sentences and hints.
- Every piece of text that came from a player goes through `esc()`.
- The ids `code`, `nick`, `joinbtn`, `joinform`, `joinerror`, `word`, `word-tiles` and the attribute `data-avatar` on picker buttons keep their names.
- The order of `AVATARS` in `public/app/avatars.js` never changes.
- The join page always shows the Workshop theme. Do not add a pre-join theme lookup.
- Every changed screen fits 1366×768 and 1366×620 without scrolling.
- With `prefers-reduced-motion: reduce`, everything shows its end state without movement.
- Test first: write each test, watch it fail, then write the code.
- Run `npm test` and `npx tsc -p tsconfig.json` before every commit. Run `npm run test:e2e` at the end of each task that touches a page.
- Copy is fixed by the spec. The exact strings are in each task.
- No deploy. Work stays on the branch `claude/loving-ritchie-ukcadr`.

## Review Focus

- **A pasted room code** with lower case, digits, spaces or more than four letters: the slots show at most four upper-case letters and never anything else. (Task 6)
- **A 16-letter name, and letters like å, ø, é:** the name plate, the turn line, the winner's card and the "Your game" banner neither overflow nor split a letter. (Tasks 4, 7, 9)
- **A view with no usable own emoji** (`me.avatar` missing or out of range) or with 29 of 60 taken: the emoji page still draws, with no arrow and an empty placeholder, never an exception. (Task 4)
- **A view without `me.bonusLetters`** (an old tab still open across a deploy): the playing screen falls back to drawing only the letters left, as empty tiles, and does not throw. (Task 7)
- **A redraw between press and release of a click on the circle, and a keyboard user mid-way round it:** the click still picks the emoji under the pointer and focus stays on the same emoji. (Task 5)

---

### Task 1: The name

**Files:**
- Modify: `public/index.html`, `public/host.html`, `public/control.html`, `public/check/index.html`, `public/check/check-client.js:415`
- Test: `tests/client/naming.test.ts` (create), `tests/check-client.test.ts` (update if it pins the report's first line)

- [ ] **Step 1: Write the failing test** in `tests/client/naming.test.ts`

```ts
const TITLES: Record<string, string> = {
  "index.html": "Wordfire", "host.html": "Wordfire: host", "control.html": "Wordfire: control", "check/index.html": "Wordfire – connection test",
};
test("every page's tab title says Wordfire", () => {
  for (const [file, title] of Object.entries(TITLES)) assert.ok(read(file).includes(`<title>${title}</title>`), file);
});
test("no page shows the words Bomb game", () => {
  for (const file of Object.keys(TITLES)) assert.ok(!/Bomb game/i.test(read(file)), file);
});
test("the connection test's report starts with Wordfire", () => assert.ok(read("check/check-client.js").includes('"Wordfire connection test"')));
```

- [ ] **Step 2:** Run `npx tsx --test tests/client/naming.test.ts`. Expected: FAIL on every title.
- [ ] **Step 3:** Change the four titles, the check page's `<h1>` to `Wordfire <span>–</span> connection test`, and the report line. Leave the `<h1>Bomb game</h1>` in `index.html` for Task 6 by replacing it now with an empty `<div id="joinlogo"></div>`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `Batch 7: the name Wordfire on every page`.

---

### Task 2: The view carries the bonus letters

**Files:**
- Modify: `src/engine/views.ts` (the `PlayerView["me"]` type and `playerView`)
- Test: `tests/engine/views.test.ts` (next to the `bonusLeft` tests near line 219)

**Interfaces:**
- Produces: `me.bonusLetters: string[]` in every player view: the setting's bonus letters in the setting's order when `bonusAlphabet` is on, `[]` when it is off.

- [ ] **Step 1: Write the failing test**

```ts
test("the player's view lists every bonus letter, used or not", () => {
  // same room set-up as the bonusLeft test above
  const me = playerView(room, on)!.me;
  assert.deepEqual(me.bonusLetters, all);
  // after a word is accepted the full list is unchanged and bonusLeft is shorter
  assert.deepEqual(playerView(room, on)!.me.bonusLetters, all);
  assert.deepEqual(playerView(off.room, current(off.room))!.me.bonusLetters, []);
});
```

- [ ] **Step 2:** Run `npx tsx --test tests/engine/views.test.ts`. Expected: FAIL, `bonusLetters` undefined.
- [ ] **Step 3:** Add `bonusLetters: string[]` to the type with a one-line comment, and `bonusLetters: [...letters]` in `playerView`.
- [ ] **Step 4:** Run `npm test` and `npx tsc -p tsconfig.json`. Expected: PASS.
- [ ] **Step 5:** Commit: `Batch 7: the player's view lists the bonus letters`.

---

### Task 3: Where each emoji sits on the circle

**Files:**
- Create: `public/app/emoji-ring.js`
- Test: `tests/client/emoji-ring.test.ts` (create)

**Interfaces:**
- Produces:
  - `RING_SIZES: readonly [26, 20, 14]` (outer, middle, inner).
  - `COLOUR_ORDER: readonly number[]`: the 60 avatar numbers sorted by colour (reds, oranges, yellows, greens, blues and purples, browns, greys and whites). Start from `FAMILIES` in `mockups/source/picker2.js` and `GROUPS` in `mockups/source/ring.js`, then tidy by eye.
  - `ringSeats(): { avatar: number, ring: 0 | 1 | 2, left: number, top: number, angle: number }[]`: 60 entries in drawing and keyboard order (outer ring first, each ring clockwise from the top). `left` and `top` are per cent of a square box; `angle` is degrees clockwise from straight up.
  - `seatOf(avatar: number): { ring, left, top, angle } | null`: `null` for anything that is not an integer 0 to 59.

**Geometry (from `mockups/source/open.js` and `final.html`):** ring radii 45.2 %, 34.8 % and 24.5 % of the box, centred at 50 %, 50 %. The colour order is dealt onto the three rings so each ring runs through all the colours (`deal()` in `mockups/source/ring.js`). Seat `j` of a ring of `n` sits at fraction `(j + start) / n` of a turn, with `start` 0.5 for the outer and inner rings and 0 for the middle ring.

- [ ] **Step 1: Write the failing tests**

```ts
test("the colour order holds every emoji exactly once", () => assert.deepEqual([...COLOUR_ORDER].sort((a, b) => a - b), Array.from({ length: AVATAR_COUNT }, (_, i) => i)));
test("three rings of 26, 20 and 14", () => {
  const seats = ringSeats();
  assert.equal(seats.length, 60);
  assert.deepEqual([0, 1, 2].map((r) => seats.filter((s) => s.ring === r).length), [26, 20, 14]);
  assert.deepEqual(seats.map((s) => s.ring), [...Array(26).fill(0), ...Array(20).fill(1), ...Array(14).fill(2)]);
});
test("seats stay inside the box and no two are closer than 9% of it", () => { /* 4 <= left, top <= 96; min pairwise distance >= 9 */ });
test("the middle ring is turned half a step from the others", () => { /* first outer seat angle = 180/26, first middle seat angle = 0 */ });
test("seatOf is null for junk", () => { for (const v of [-1, 60, 1.5, NaN, "3", null, undefined]) assert.equal(seatOf(v as any), null); });
test("seatOf's angle points from the centre at the seat", () => { /* for each seat: atan2(left-50, 50-top) in degrees, mod 360, equals angle within 0.01 */ });
```

- [ ] **Step 2:** Run `npx tsx --test tests/client/emoji-ring.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Write `emoji-ring.js`. Pure maths, no DOM, a header comment in the style of `circle-geometry.js`.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit: `Batch 7: the emoji circle's order and places`.

---

### Task 4: The emoji page's renderer

**Files:**
- Create: `public/app/render-lobby.js`
- Modify: `public/app/render-player.js` (remove `renderPicker`, `nameChip` and the lobby and spectator branches' markup; call the new renderer; re-export `renderPicker`)
- Test: `tests/client/render-lobby.test.ts` (create); `tests/client/render-player.test.ts` (move the "emoji picker" tests, update the lobby and spectator tests)

**Interfaces:**
- Consumes: `ringSeats`, `seatOf` (Task 3); `renderBomb` (`bomb.js`); `tiles` (`tiles.js`); `AVATARS`, `avatarImg` (`avatars.js`).
- Produces:
  - `renderPicker(view, pick?: { from: number, to: number, elapsedMs: number } | null): string`: the circle only.
  - `renderLobby(view, ui: { lastResult?: ResultInfo, pick?: {...} | null }, kind: "lobby" | "spectator"): string`: the whole `<main>`.
  - `MAX_OTHERS = 10`: how many other players the list shows before "+ N more".

**Markup the tests pin:**
- `<main class="lobby">` or `<main class="lobby spectator">`, holding `<section class="you">` then `<section class="picker" aria-labelledby="pickhead">`.
- In `.you`, in this order: the own emoji (`avatarImg(me.avatar, "big")`), `<div class="you-plate">` with the escaped nickname, `<div class="you-word">` with `tiles(label.toLowerCase())`, `<p class="you-cap">This is you on the big screen</p>`, `<h1 id="pickhead">Pick your emoji</h1>`, the line, `<button type="button" id="surprise" class="surprise">` with the dice emoji (`AVATARS[55]`) and `Surprise me`, the result line, the room list.
- The line: `You're in! The game starts soon.` for the lobby, `You'll join the next game. Watch the big screen for now.` for a spectator.
- The room list: `<p class="room-count">N in the room</p>` and `<ul class="names">` of the other players (not me), at most `MAX_OTHERS`, then `<li class="more">+ N more</li>` when there are more.
- In `.picker`: `<div class="ring">` holding one `<button type="button" class="pick" data-avatar="i" aria-label="…" aria-pressed="…" style="left:…%;top:…%">` per seat in `ringSeats()` order, with `class="pick taken"` and `disabled` for another player's emoji; then the bomb from `renderBomb({ lit: true, arrow, countdownMs: null, fuse: null, explosion: null, tension: null }, "")`.
- The arrow: `null` when `seatOf(me.avatar)` is `null`; otherwise `pick` when given, else `{ from: angle, to: angle, elapsedMs: ARROW_SWING_MS }` (a still arrow).

- [ ] **Step 1: Write the failing tests** in `render-lobby.test.ts`: the order of the `.you` pieces; both lines; the word tiles for a two-word label (`tiles("ice cream")`); 60 buttons in `ringSeats()` order with mine pressed and others' disabled and marked taken; the escaped label test moved from `render-player.test.ts`; an evil nickname escaped on the plate and in the room list; 14 other players give 10 chips and `+ 4 more`; exactly `MAX_OTHERS` others give no `more`; `me.avatar` of `-1`, `60` and `undefined` each render without throwing, with no `bomb-arrow` and no `aria-pressed="true"`; 29 others taken gives 29 disabled buttons; the picker is absent from the turn, waiting, ghost and results screens.
- [ ] **Step 2:** Run the two test files. Expected: FAIL.
- [ ] **Step 3:** Write `render-lobby.js` and switch `render-player.js` to it. Update the tests in `render-player.test.ts` that pin `You're in!` as an `h1`, `Waiting for the host to start the game...` and `You'll join the next game` as an `h1`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `Batch 7: the emoji page's renderer`.

---

### Task 5: The emoji page on screen

**Files:**
- Modify: `public/app/player-page.js`, `public/app/style.css` (replace the `.picker`, `.picker-grid` and `.names` rules; add the lobby rules)
- Test: `tests/e2e/game.e2e.ts` (the "emoji picker" test near line 548 and the "student laptop" test near line 638), `tests/client/render-player.test.ts` (any CSS-reading test that names `.picker-grid`)

**Interfaces:**
- Consumes: `renderLobby`'s `ui.pick` (Task 4); `seatOf` (Task 3); `ARROW_SWING_MS` (`bomb.js`).

**Behaviour:**
- `player-page.js` remembers the last own emoji and when it changed. When `view.me.avatar` changes to a valid emoji it passes `pick = { from: old angle, to: new angle, elapsedMs }` until `ARROW_SWING_MS` has passed, redrawing on animation frames for that time, then a still arrow. Take the short way round, as `motion.js` does for the game's arrow.
- A click on `#surprise` sends `{ t: "avatar", avatar }` for one emoji chosen with `Math.random()` among those that are neither mine nor another player's. With none free it does nothing.
- The existing click handler for `button[data-avatar]` and the focus-keeping code stay.

**CSS (sizes from `mockups/source/final.html`, `open.css`, `pick.css`, `dial.css`):**
- `.lobby`: two columns centred as a pair (about 500 px and the ring), gap about 84 px, vertically centred; one column under 900 px wide, `.you` first.
- `.ring`: a square, `min(600px, 100vh - 110px, 100%)`, `container-type: size`, with the soft light behind it. Emoji buttons are 9.3 % of the ring wide with no plate, border or shadow; mine is 11.3 % on a `--plate` disc with a `--spark` ring; taken ones are faint, grey and struck through.
- Every size in `.you` scales with the window's height (use `clamp()` with `vh`), so the page fits 1366×620.
- The large emoji pops once when it changes (a short scale animation keyed on the emoji, inside `prefers-reduced-motion: no-preference`).
- The gamepage's `max-width` widens to 1240 px for the lobby.

- [ ] **Step 1: Update the failing end-to-end tests.** In the emoji test replace `.picker-grid` selectors with `.picker .ring`; add: after Ben clicks `#surprise` his pressed emoji is one that was free and Ann's picker shows it disabled. In the laptop test check `main.lobby h1`, `.picker .ring` and `#surprise` are all in view at 1366×768 and at 1366×620, and that `document.documentElement.scrollHeight <= innerHeight`. Add: with `page.emulateMedia({ reducedMotion: "reduce" })` the picked emoji shows pressed with no running animations on `.ring`.
- [ ] **Step 2:** Run `npm run test:e2e`. Expected: the changed tests FAIL.
- [ ] **Step 3:** Write the wiring and the CSS.
- [ ] **Step 4:** Run `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`. Expected: PASS. Open the page with `npm run dev` at 1366×620 and at 390×844 and look at it.
- [ ] **Step 5:** Commit: `Batch 7: the emoji page`.

---

### Task 6: The join page

**Files:**
- Create: `public/app/join-form.js`
- Modify: `public/index.html`, `public/app/player-page.js`, `public/app/style.css` (the join rules; the shared `input` and `button` rules stay for `host.html` and `control.html`)
- Test: `tests/client/join-form.test.ts` (create), `tests/e2e/game.e2e.ts`

**Interfaces:**
- Produces:
  - `cleanCode(raw: string): string`: letters A to Z only, upper case, at most 4.
  - `codeSlots(value: string, focused: boolean): string`: four `<span class="slot …">`: `slot full` holding the escaped letter for each typed letter, `slot next` for the first empty one when `focused`, `slot` for the rest.
  - `joinExample(): string`: the left half's bomb and word: `renderBomb` lit with `<div class="p-ask">CONTAINS</div><div class="p-prompt">${tiles("OR")}</div>`, then `matchedTiles("word", { text: "or", type: "contains" })`.

**Markup in `index.html`:** `#join.joinpage` holds `.join-show` (the `#joinlogo` from Task 1 filled with `renderLogo("large")`, `#joinbomb`, the line `Type a word with the bomb's letters in it, before it goes off.`) and `.join-card` (the form). The form keeps its ids. The code field is `<div class="codebox"><div id="code-slots" aria-hidden="true"></div><input id="code" …></div>` with the input's text transparent, as `.wordbox` does. Labels: `Room code` with the hint `It's on the big screen`; `Your name` (was `Your nickname`), placeholder `Type your name`. Button: `Join the game`.

- [ ] **Step 1: Write the failing unit tests**

```ts
test("cleanCode keeps four upper-case letters", () => {
  assert.equal(cleanCode("xa vu"), "XAVU"); assert.equal(cleanCode("x1a2v3u4z"), "XAVU"); assert.equal(cleanCode("åé<b>"), "B"); assert.equal(cleanCode(""), "");
});
test("codeSlots: typed letters are tiles, the next slot is marked only when focused", () => {
  assert.equal(count(codeSlots("XA", true), 'class="slot full"'), 2); assert.equal(count(codeSlots("XA", true), 'class="slot next"'), 1);
  assert.equal(count(codeSlots("XA", false), 'class="slot next"'), 0); assert.equal(count(codeSlots("XAVU", true), 'class="slot next"'), 0);
  assert.equal(count(codeSlots("", false), 'class="slot"'), 4);
});
test("codeSlots never shows more than four slots and escapes", () => { assert.equal(count(codeSlots("ABCDEFG", true), "<span"), 4); assert.ok(!codeSlots("<b>", true).includes("<b>")); });
test("the example is the game's own bomb and tiles", () => { const h = joinExample(); assert.ok(h.includes("CONTAINS") && h.includes(tiles("OR")) && h.includes('class="tile matched"')); });
```

- [ ] **Step 2:** Run `npx tsx --test tests/client/join-form.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write `join-form.js`.
- [ ] **Step 4: Update the failing end-to-end tests.** Add a test "the join page": the tab title is `Wordfire`; typing `xavu` shows four `.slot.full`; pasting `x1a2 v3u4zz` shows `XAVU`; Backspace leaves three full slots and one `.slot.next`; a reload after joining fills the slots and the name (the reconnect case); the page does not scroll at 1366×768 or 1366×620; at 600 px wide the form sits above the example. Keep every existing join step working (they fill `#code` and `#nick`).
- [ ] **Step 5:** Wire `player-page.js`: fill `#joinlogo` and `#joinbomb` once (and put `BOMB_CSS` in a `<style>` before the first view arrives, where it is added today only on the first draw); use `cleanCode` in the input handler; repaint `#code-slots` on `input`, `focus` and `blur`. Write the CSS from `mockups/source/join-b.html`, `mock.css` and `form.js`: the slots (96 px tall at full size, dashed when empty, `--spark` edge and caret when next), the name box as a plate, the button in `--spark` with a darker bottom edge mixed from `--spark` and `--tile-ink`, two columns that stack under 900 px with the form first, everything scaling with height.
- [ ] **Step 6:** Run `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`. Expected: PASS. Look at it with `npm run dev`.
- [ ] **Step 7:** Commit: `Batch 7: the join page`.

---

### Task 7: The playing screen's small texts

**Files:**
- Modify: `public/app/render-player.js`, `public/app/style.css`
- Test: `tests/client/render-player.test.ts`

**Interfaces:**
- Consumes: `me.bonusLetters` (Task 2).
- Produces (all inside `render-player.js`):
  - `corner(me, withHearts)` → `<div class="corner">` + (hearts) `<span class="lives" aria-label="N lives">❤…</span>` + `<span class="score">Score <b>N</b></span>` + `</div>`.
  - The turn line for someone else's turn: `<div class="yourturn turnline">${avatarImg(p.avatar)}<span>${esc(nickname)}'s turn</span></div>`. In Everyone at once it stays `Everyone answers`, with no emoji.
  - `bonusTiles(all: string[], left: string[]): string` → `""` when `left` is empty; otherwise `<div class="letters"><span class="letters-k">Use every letter for an extra <span class="heart">❤</span></span><span class="letters-v">…</span></div>` with one `<span class="lt got">A</span>` per used letter and `<span class="lt">B</span>` per letter still needed, in `all`'s order. When `all` is not an array, it draws `left` only, every tile `lt`.

**Copy:** `You can answer silently for points` (was `Answer silently for points`); `✓ +1 point` (was `✓ +1`); `✓ +1 ghost point` unchanged; `Wait for your turn`, `Your turn!` and every refusal reason unchanged.

- [ ] **Step 1: Write the failing tests:** the corner's exact markup with and without hearts (replacing the tests near lines 348 to 356); the turn line holds the current player's `avatarImg` before the name and escapes an evil name; `Everyone answers` has no `<img`; the silent hint's new words; `✓ +1 point`; `bonusTiles(["a","b","c"], ["b"])` has two `lt got` and one plain `lt` in the order A, B, C, upper case; a view with `bonusLeft: []` has no `.letters`; a view with `bonusLeft: ["b"]` and no `bonusLetters` renders one plain `lt` and does not throw; a 16-letter name in the turn line is not cut.
- [ ] **Step 2:** Run `npx tsx --test tests/client/render-player.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Change the renderer and the CSS from `mockups/source/game.css` (`.m-me`, `.m-turn`, `.m-result`, `.m-letters`, `.lt`): the corner is one `--panel` box with a thin muted edge; the result is a rounded label edged in `--answered` or `--refusal`; a used letter is a small `--spark` tile, an unused one an outlined muted tile.
- [ ] **Step 4:** Run `npm test` and `npm run test:e2e` (the laptop test checks the circle and the text box still fit; extend it to 1366×620). Expected: PASS.
- [ ] **Step 5:** Commit: `Batch 7: the playing screen's small texts`.

---

### Task 8: The ghost and out screens

**Files:**
- Modify: `public/app/render-player.js`, `public/app/style.css`
- Test: `tests/client/render-player.test.ts`, `tests/e2e/game.e2e.ts:627`

**Markup and copy:**
- **Ghost** (`me.activity` present): the status row is `<span class="ghost-tag">Ghost</span><span class="ghost-say">You're out, but keep answering for ghost points</span>`, with no turn line. `.ghostscore` holds `<span class="pill">Ghost points <b>N</b></span>` and `<span class="pill">Comeback <span class="pips">` + one `<i>` per `comebackStreak`, the first `streak` of them `class="on"`, + `</span> K more word(s)</span>` where `K = comebackStreak - streak` (`1 more word`, `2 more words`). When `comebackAvailable` is false: `<span class="pill">Comeback not available</span>`. The corner shows the score only.
- **Out** (`!me.alive` and no `me.activity`): `<main class="out">` + paused banner + `corner(me, false)` + the arena (as the waiting screen) + `<div class="outmsg"><h1>You're out</h1><p>Watch the rest of the game. You'll be back in the next one.</p></div>`. No `#word`, no result line.
- `main.out` joins `main.turn-on, main.waiting, main.ghost` in every CSS selector list that makes the screen one window tall (around `style.css:137-145`).

- [ ] **Step 1: Write the failing tests:** the ghost status row's exact markup and that it holds no `'s turn`; the pips for streak 0, 2 and 3 of 3 with `3 more words`, `1 more word`; `Comeback not available`; the out screen has `class="circle compact"`, the two lines, no `id="word"` and no `class="result`; the tests that pin `YOU'RE OUT — keep playing as a ghost` and `Watch the rest of the game on the screen.` change to the new words. In the e2e test at line 627 match `/keep answering for ghost points/` in `.ghost-say`. The out screen has no end-to-end test: ghost mode is the only knockout activity in `src/engine/registry.ts` today, so no real game reaches it. Its unit tests are its only check, plus a look at it by forcing the view in the screenshot script (Task 10).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Change the renderer and the CSS from `mockups/source/game.css` (`.m-ghost`, `.m-say`, `.m-stats`, `.m-stat`, `.pips`) and `out-after.html`.
- [ ] **Step 4:** Run `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`. Expected: PASS.
- [ ] **Step 5:** Commit: `Batch 7: the ghost and out screens`.

---

### Task 9: The laptop's results (separable: skip this task and nothing else changes)

**Files:**
- Modify: `public/app/render-player.js` (`results`), `public/app/render-results.js` (`renderSummaryCard` only; `podium` and the projector's markup stay), `public/app/style.css`
- Test: `tests/client/render-player.test.ts`, `tests/client/render-results.test.ts`

**Markup and copy:**
- `<main class="results"><div class="r-cards">` + the winner's card + `renderSummaryCard(view)` + `</div><p class="hint">Game over. Waiting for the next game…</p></main>`.
- **The winner's card:** `<section class="r-two win"><h2 class="r-band">` + (`trophyImg()` + `Winner` for one winner, `Winners` for more; `Game over` with no trophy for none) + `</h2><div class="p-podium">${podium(view, ui.win ?? null)}</div>` + (`<p class="youwon">You won!</p>` for a winner) + `</section>`. Hide the podium's own trophy inside this card with CSS; the banner carries it.
- **Your game:** `<section class="r-two your-game"><h2 class="r-band">Your game<span class="r-me">${avatarImg(me.avatar)}<span class="r-plate">${esc(me.nickname)}</span></span></h2>` then, with words played: `<div class="yg-stats">` with one `<div class="yg-stat"><b>N</b><span>label</span></div>` each for `words played`, `on your turns`, `silently`, and `as a ghost` only when above zero; the `Your longest` and `Your rarest` rows as today; `Your awards` with `<span class="yg-award"><span class="star">★</span>${label}</span>` each (the 🎉 goes; the row's key becomes `Your awards`). With no words: `<p class="yg-none">No words this time. Next game!</p>`, as today.

- [ ] **Step 1: Write the failing tests:** one winner gives `Winner` and the trophy in the band; two give `Winners` and both names; none gives `Game over`, no trophy and `No winner this time`; `You won!` only for a winner; the stats for `{ turnWords: 18, silentWords: 3, ghostWords: 0 }` are three boxes `21`, `18`, `3` and for `ghostWords: 2` four boxes with `23`; an evil nickname is escaped in the band; a 16-letter winner's name; the awards as starred labels with no `🎉`; the projector's results markup (`render-results.test.ts`) is unchanged.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Change the renderers and the CSS from `mockups/source/cards-final.html` and `results.css`: two cards 530 px wide and equal height, 40 px apart, an 80 px band (`--spark` for the winner, `--tile` for yours, each with a darker bottom edge), a 3 px edge (`--spark` and `--tile-edge`), stacking under 1100 px wide.
- [ ] **Step 4:** Run `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`. Expected: PASS.
- [ ] **Step 5:** Commit: `Batch 7: the laptop's results as two cards`.

---

### Task 10: The themes, the screenshots and the documents

**Files:**
- Modify: `tests/client/themes.test.ts`, `scripts/screenshots.ts` (the lobby shot near line 460 measures `.picker-grid`; add an out-screen shot), `docs/design-principles.md`, `README.md`, `CLAUDE.md`, `docs/screenshots/*`
- Test: `tests/client/themes.test.ts`

- [ ] **Step 1: Write the failing test** in `themes.test.ts`: a test "no colour is typed outside themes.css" that fails on any `#rrggbb`, `rgb(` or `hsl(` in `style.css`, `render-lobby.js`, `join-form.js`, `emoji-ring.js` and `index.html` (if `style.css` already has such a test, extend its file list). Confirm `["--tile-ink", "--spark", 3]` and `["--muted", "--panel", 4.5]` are in `PAIRS` (they are today) and add `["--plate-ink", "--plate", 4.5]` if it is missing.
- [ ] **Step 2:** Run it. Fix anything it finds.
- [ ] **Step 3:** Update `scripts/screenshots.ts` for the new lobby markup and add `<theme>-24-student-out.png`. Run `npm run screenshots` and look at every changed picture in all three themes, and at the lobby with 2, 15 and 30 students.
- [ ] **Step 4:** Rewrite the "Joining", "Lobby" and "Student screens" paragraphs of `docs/design-principles.md` and amend principle 6 to say where movement is now allowed (spec 4.8). Update `README.md` where it describes joining. Add batch 7 to `CLAUDE.md` under "Where things are" and "What's next", with things for Roy to watch: the join page on a real school laptop, whether the emoji circle is quick to pick from, and the red lit tiles in Night fuse.
- [ ] **Step 5:** Run `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`, `npm run load-test`. Expected: PASS.
- [ ] **Step 6:** Commit: `Batch 7: screenshots and documents`.
