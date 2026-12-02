# Batch 11: hearts, knock-outs, ghosts, a snappier Enter and more words — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Students always notice a lost heart and being out; ghosts get their own screen and a comeback moment; "Just watch" is a choice; Enter feels instant; far fewer good words are refused.

**Architecture:**
- **Laptop changes** go in the pure renderers (`public/app/render-player.js`) and a new pure module, `public/app/knockout-moments.js`, which decides when the out screen and the comeback play. Only `player-page.js` touches the DOM.
- **The engine** changes in one place: `noopActivity` is registered.
- **Words:** three new answer-only raw files, read by `scripts/build-words.ts` and `src/words/build.ts`.
- **The projector** is unchanged.

**Tech Stack:** plain ES modules (no build step), TypeScript engine, `node:test` via tsx, Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-02-hearts-ghosts-words-design.md`. The mockups linked there are the visual reference: copy sizes, colours and timings from them.

## Global Constraints
- The projector and the ⚙ overlay never show scores, ghost points, tokens or the passcode.
- Every rendered string is escaped (`esc` from `escape.js`). Numbers from views are coerced, as `render-player.js` does today.
- Colours are theme tokens defined for **every** theme in `public/app/themes.css`. Never hard-code colours in `style.css`.
- **Timings:**

  | What | How long |
  |---|---|
  | Heart loss | about 1500 ms in all (`HEART_BOX_MS = 1500`) |
  | Enter ignored on "You're out!" | 1000 ms (`OUT_ENTER_GRACE_MS`) |
  | Ghost look fading on a comeback | 1100 ms |
  | "You're back!" | about 2000 ms (`COMEBACK_MS = 3100` in all) |

- Animations never block typing and never start from the first view after a load or refresh (the same rule as `motion.js`).
- The new word lists are **answers only**: never known, never beginner, never examples. Blocked words always win.
- Test-first: watch each test fail before writing the code.

## Review Focus
1. **Offensive words in the bigger lists.** The size-80 list and ENABLE bring words that `blocked-en.txt` (tuned to size 70) doesn't cover; a first scan found ethnic and sexual terms among them. Task 1 has a review step and a test.
2. **A word stuck "sending".** The hub drops messages over 20 a second without answering (`src/server/hub.ts:238`). A held-down key can use up the allowance, so a word may get no result. Task 7 times the sending state out after 3 s and puts the word back.
3. **The game ends on the student's last heart.** The results come straight after, so the "You're out!" screen must not cover the results. Test in Task 5.
4. **A refresh or a 30-minute reconnect while out or a ghost.** Show the ghost screen (or the out screen with Just watch) straight away, with no out screen and no comeback animation. Test in Task 5.
5. **A comeback while the "You're out!" screen is still up.** This can't happen (a ghost must click through before answering), but a renderer given such a view must still show the normal screen. Test in Task 6.

---

### Task 1: More words, checked for offensive ones

**Files:**
- Create: `data/raw/scowl-80-extra.txt`, `data/raw/enable-extra.txt`, `data/raw/modern-words.txt`, `data/raw/ENABLE-LICENSE.txt`
- Modify: `data/raw/SCOWL-LICENSE.txt` (append the 2020 release's copyright notice), `data/raw/blocked-en.txt` (additions from the review), `src/words/build.ts` (`RawWords.extraAnswers: string[]`), `scripts/build-words.ts` (read the three files, all required), `data/generated/*` and `public/bots/words.txt` (regenerated)
- Test: `tests/words/build.test.ts`, `tests/words/generated.test.ts`

**Interfaces:**
- Produces: `RawWords.extraAnswers: string[]` (file texts, one word per line, `#` comments allowed, lower-case `[a-z]+` kept). These words are added to `answerOnly` and pass through `blockedVariants`.

**Sources** (already downloaded in Claude's scratchpad, `wl/`):
- `scowl-2020.12.07.tar.gz`, files `final/{english,american,british}-{words,upper}.{10..80}` plus the `variant_1` and `variant_2` files up to 80, lower-case `[a-z]+` only, minus words already in `scowl-words.txt`;
- ENABLE (`enable1.txt`), minus both of the above;
- the modern list in the spec, section 10, including the text shortcuts and slang Roy approved.

- [ ] **Step 1: Write the failing tests.**
  - `buildWordData` with `extraAnswers: ["zorbing\n", "#c\nfakebad\n"]` and `fakebad` blocked:
    - accepts `zorbing`;
    - never accepts `fakebad`;
    - `zorbing` is not in `known` or `beginner`.
  - The generated files accept `animalistic`, `youtuber`, `soya`, `wifi` and `rizz`.
  - The beginner list is the same, and the prompt counts in `summary.json` are unchanged (snapshot the current counts first).
- [ ] **Step 2:** Run `npx tsx --test tests/words/*.test.ts`. It should FAIL.
- [ ] **Step 3:** Write the three raw files and the licence notes. Implement `extraAnswers` and the reading in `build-words.ts`.
- [ ] **Step 4: Offensive-word review.**
  - List the new words that contain a `blocked-en.txt` entry (≥4 letters) or a common slur stem.
  - Read the list and add every word unsuitable for 13-year-olds to `blocked-en.txt`.
  - Add a test that a fixed sample of them (for example "negroidal" and "erotical") is refused.
  - In the final report, give the count of words added and the categories (not the words themselves).
- [ ] **Step 5:** Run `npm run build:words`, `npm test` and `npx tsc -p tsconfig.json`. They should PASS. Check `/api/health` counts on the dev server, and that the dev server starts in under 3 s with the bigger dictionary.
- [ ] **Step 6:** Commit.

### Task 2: "Just watch"

**Files:**
- Modify: `src/engine/registry.ts` (`ACTIVITIES = [ghostActivity, noopActivity]`), `src/engine/knockout/activity.ts` (`name: "Just watch"`), `src/engine/knockout/ghost.ts` (`name: "Play as a ghost"`), `docs/EXTENDING.md`, `src/engine/knockout/README.md`
- Test: `tests/engine/` (the registry and settings tests)

- [ ] **Step 1: Write the failing tests:**
  - `settingsFor("classic","ghost")` has the knockout options `[{value:"ghost",label:"Play as a ghost"},{value:"none",label:"Just watch"}]`;
  - with `knockout:"none"`, a knocked-out player's `submit` is refused with `not-playing`, there's no `me.activity` in their view, and they never revive;
  - the presets still set `ghost`.
- [ ] **Step 2:** Run the tests. They should FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test` and `tsc`. They should PASS.
- [ ] **Step 5:** Commit.

### Task 3: Hearts inside the text box

**Files:**
- Modify: `public/app/render-player.js` (`wordBox(state, placeholder, hearts?)`, `corner()` without hearts), `public/app/style.css`, `public/app/themes.css` (`--heart-empty` per theme)
- Test: `tests/client/render-player.test.ts`

**Interfaces:**
- Produces:
  - `heartIcons(lives: number, max: number, breaking: number | null): string`, exported from `render-player.js`. It returns the SVG hearts: `lives` filled, `max - lives` as `.empty` outlines, and the heart at index `lives` gets `.breaking` with `style="--t:-${ms}ms"` while breaking.
  - `max` is the room's lives setting (`view.setup?.lives` is lobby-only, so use `Math.max(me.lives, seen max)` kept in `PlayerUi.maxLives`, set by `player-page.js` on the first playing view).
  - `PlayerUi.heartBreak?: number | null` is the ms since this laptop's own heart broke (from `motion.hearts().get(me.id)`).
- Uses the heart path from the mockup: `M12 20.5 3.4 12.2C1 9.8 1 6 3.4 3.7a5.6 5.6 0 0 1 8 0l.6.6.6-.6a5.6 5.6 0 0 1 8 7.9Z`, viewBox `0 0 24 22`, with fill and stroke set on the `<svg>`.

- [ ] **Step 1: Write the failing tests:**
  - On a turn and while waiting, the box holds `.box-hearts` with 2 filled and 1 `.empty` for lives 2 of 3.
  - The corner has `.score` and no `.lives`.
  - Lives 1 gives `.wordbox.last-heart` and the text "Last heart!".
  - The ghost and out screens have no `.box-hearts`.
  - A junk `lives` ("x", -5, 1e9) draws 0 to 10 hearts.
- [ ] **Step 2:** Run the tests. They should FAIL.
- [ ] **Step 3:** Implement, with CSS from the mockup (round 3): the divider, the soft red edge and the beating last heart.
- [ ] **Step 4:** Run the tests. They should PASS.
- [ ] **Step 5:** Commit.

### Task 4: Losing a heart in the box

**Files:**
- Modify: `public/app/motion.js` (export `HEART_BOX_MS = 1500`; `busy()` stays true while the laptop's own heart breaks), `public/app/render-player.js`, `public/app/player-page.js` (pass `heartBreak`), `public/app/style.css`
- Test: `tests/client/motion.test.ts`, `tests/client/render-player.test.ts`

- [ ] **Step 1: Write the failing tests:**
  - motion: a `hearts` moment for the laptop's own pid keeps `busy()` true for `HEART_BOX_MS` and gives `hearts().get(pid)` the elapsed ms. A first view carrying the moment gives nothing.
  - render: with `heartBreak: 200` the breaking heart has `.breaking` and its two halves `.l` and `.r`, `.wordbox.hurt` is present, and so is a `.minus-one` "−1". With `heartBreak` past 1500 there's none of these.
- [ ] **Step 2:** Run the tests. They should FAIL.
- [ ] **Step 3:** Implement the swell, wobble, crack, halves falling, red glow, jolt and "−1" in CSS keyframes driven by `--t`. No JS timers beyond motion's.
- [ ] **Step 4:** Run the tests. They should PASS.
- [ ] **Step 5:** Commit.

### Task 5: "You're out!"

**Files:**
- Create: `public/app/knockout-moments.js`
- Modify: `public/app/render-player.js` (`outScreen(view, ui)`), `public/app/player-page.js` (keys, click, grace), `public/app/style.css`
- Test: `tests/client/knockout-moments.test.ts`, `tests/client/render-player.test.ts`

**Interfaces:**
- Produces: `createKnockoutMoments(now: () => number)`, which returns:
  - `view(v): void` — feeds every player view;
  - `outShown(): boolean` — true from the moment `me.alive` goes true→false during `phase:"playing"`, until `acknowledge()`;
  - `enterAllowed(): boolean` — false for `OUT_ENTER_GRACE_MS = 1000` after `outShown` starts;
  - `acknowledge(): void`;
  - `comebackElapsed(): number | null` — used by Task 6.
- Rules:
  - The first view after a load never starts anything.
  - A new game (a lobby or results view) resets everything.
  - `outShown()` is false whenever the view's phase isn't `playing` or `paused`.
- `PlayerUi.out?: { watch: boolean }` makes `renderPlayer` draw the out screen in place of the ghost or out screen.

- [ ] **Step 1: Write the failing tests:**
  - **knockout-moments:**
    - alive→dead while playing shows the screen;
    - Enter is not allowed at 999 ms and is allowed at 1000 ms;
    - after `acknowledge()` it's hidden;
    - a first view that is already dead shows nothing (a refresh);
    - dead and then results shows nothing (Review Focus 3);
    - a reconnect (`view()` again with the same dead state) shows nothing new.
  - **render:** the out screen with `watch:false` and comebacks available has "You're out!", three `.pip` circles, a heart, "Answer 3 prompts in a row to come back" (the 3 from `comebackStreak`), and a `.out-button` with "Keep playing as a ghost" and "Click here or press Enter".
    - With comebacks off, the text is "Keep answering for ghost points" and there are no pips.
    - With `watch:true`, it's "Watch the rest of the game. You'll be back in the next one." and an OK button.
- [ ] **Step 2:** Run the tests. They should FAIL.
- [ ] **Step 3:** Implement. In `player-page.js`, while the out screen shows:
  - Enter (when allowed) or a click on `.out-button` calls `acknowledge()` and redraws;
  - the hidden word input is cleared, so a half-typed word isn't sent as a ghost answer.
- [ ] **Step 4:** Run the tests. They should PASS.
- [ ] **Step 5:** Commit.

### Task 6: The ghost screen and the comeback

**Files:**
- Modify: `public/app/render-player.js` (the ghost branch of `screen()`), `public/app/knockout-moments.js` (`comebackElapsed()`: dead→alive while playing, for `COMEBACK_MS = 3100`), `public/app/player-page.js`, `public/app/style.css`, `public/app/themes.css` (`--ghost`, `--ghost-glow`, `--ghost-sky` and `--ghost-ink` in every theme, contrast ≥ 4.5:1 for text)
- Test: `tests/client/render-player.test.ts`, `tests/client/knockout-moments.test.ts`, `tests/client/themes.test.ts`

- [ ] **Step 1: Write the failing tests:**
  - **The ghost screen:**
    - it has `main.ghost` with `.ghost-sky` (stars), `.ghost-outline` (with the wavy hem as SVG) and a `.ghost-tab` "👻 GHOST";
    - the corner reads "Ghost points" with the number;
    - the box placeholder is "Ghost answer…";
    - a `.back-meter` shows `streak` of `comebackStreak` ticked, then a heart. It's left out when comebacks are off or closed.
    - An accepted ghost result line is "👻 +1 ghost point".
  - **The comeback:**
    - `comebackElapsed()` counts from dead→alive while playing; it's null on a first view and after 3100 ms.
    - The render with `ui.comeback: 500` has `.comeback-moment` with "You're back!", and `.box-hearts` has 1 heart.
    - A view that is alive with `ui.out` set still draws the playing screen (Review Focus 5).
  - **themes:** every theme defines the four ghost tokens.
- [ ] **Step 2:** Run the tests. They should FAIL.
- [ ] **Step 3:** Implement from the mockups (round 4 B, round 5).
- [ ] **Step 4:** Run the tests. They should PASS.
- [ ] **Step 5:** Commit.

### Task 7: A snappier Enter

**Files:**
- Modify: `public/app/player-page.js` (the Enter handler and the result handler), `public/app/render-player.js` (`wordTiles` gets a `sending` flag), `public/app/session.js` (`SENDING_TIMEOUT_MS = 3000`, `sendingExpired(sentAt, now)`), `public/app/style.css`
- Test: `tests/client/session.test.ts`, `tests/client/render-player.test.ts`

**Interfaces:**
- `sent` gains `at: number`.
- On Enter:
  - the box keeps the word, drawn as `.word-tiles.sending`, read-only for the moment;
  - typing a new letter starts a fresh word (the sending tiles go).
- On the result:
  - ok empties the box, as today;
  - refused puts the word back, as today (`putBack`).
- With no result after `SENDING_TIMEOUT_MS`:
  - the word goes back into the box;
  - `lastResult = { ok:false, reason:"not-sent" }`, which shows the existing "not sent" text (Review Focus 2).

- [ ] **Step 1: Write the failing tests:**
  - `sendingExpired` is false at 2999 ms and true at 3000 ms;
  - `wordTiles("cat", 3, true)` has `.sending`, and with `false` it doesn't.
- [ ] **Step 2:** Run the tests. They should FAIL.
- [ ] **Step 3:** Implement. The check runs in the page's existing 100 ms tick.
- [ ] **Step 4:** Run the tests. They should PASS.
- [ ] **Step 5:** Commit.

### Task 8: End to end, screenshots and docs

**Files:**
- Modify: `tests/e2e/game.e2e.ts`, `scripts/screenshots.ts`, `docs/screenshots/`, `CLAUDE.md`, `README.md` (the "When knocked out" setting), `docs/improvements.md`

- [ ] **Step 1: Write the failing e2e tests:**
  - A student loses a heart and `.box-hearts .breaking` appears.
  - A student is knocked out:
    - "You're out!" shows;
    - Enter at once does nothing;
    - after 1 s a click shows `main.ghost`;
    - a ghost answer shows "+1 ghost point".
  - With Just watch: OK, then the out screen.
  - Enter shows `.word-tiles.sending` before the result: delay the server's answer with a test hook in the dev server, or check the class inside the same frame.
  - Update the older tests that looked for hearts in `.corner`.
- [ ] **Step 2:** Run `npm run test:e2e`. The new tests should FAIL.
- [ ] **Step 3:** Fix until everything passes.
- [ ] **Step 4:** Add screenshots for the new laptop screens in every theme: hearts with the last heart, heart loss mid-way, the out screen in both versions, the ghost screen, and the comeback. Look at each one.
- [ ] **Step 5:** Update the docs, run the whole suite, run a final review on the whole branch, and commit.
