# The wordfire.no batch: plan

Design: `docs/superpowers/specs/2026-12-15-wordfire-no-batch-design.md` (approved by Roy on 15 December 2026, with the "Click or press Esc to go back" line). One draft pull request from `claude/peaceful-edison-pq5kop` into `main`, built in parts A to E. Each part's tests are written first and watched fail. `npm test` and `npx tsc -p tsconfig.json` pass after every part; `npm run test:e2e` after parts B, D and at the end.

## Part A: the address
1. `tests/client/teachers-check.test.ts`: expect "wordfire.no" in both messages (fails). Then `public/app/teachers-check.js`.
2. `tests/client/join-form.test.ts`, `tests/client/render-projector.test.ts`: the short examples become wordfire.no (they still pass: the code uses the address it's given).
3. `public/host.html`, `public/teachers.html` (phone line), `public/app/join-form.js` (comment).
4. `scripts/screenshots.ts`: `SITE` and its comment.
5. `README.md`: the live-address lines, the two notes (fallback; remembered per address). `CLAUDE.md`: line 72's link, "live on https://wordfire.no", the Domain bullet.
6. Check: `grep -rn "netlify.app" public` is empty.
7. Commit, push, open the draft pull request.

## Part B: five small fixes
1. **Item 4, Unlock room:** test in `tests/client/render-control.test.ts` (results, locked → Unlock room; not locked → Lock room). Then `top()` in `render-control.js`.
2. **Item 6, no zero columns in the lobby:** tests (lobby: no Lives/Score/Ghost points headers or cells, also in the overlay; running: they're there). Then `players()`.
3. **Item 2, Copy words on the bar:**
   - Tests in `tests/client/host-bar.test.ts`: results with words → a `data-copy-words` button after Show words; "Copied" when `ui.copied`; none without words; none while playing.
   - `tests/client/render-results.test.ts`: "+ N more: Copy words".
   - Code: `renderHostBar` (ui gets `copied`, words from `view.results.words`); `render-results.js`; `host-page.js` (the click, 2 s "Copied", the fallback box `#bar-copybox` placed under the bar; it closes on the next click outside it and when the results end); `style.css` (fixed width, the box).
4. **Item 3, the hint:**
   - Tests: `hintState` in `host-bar.js`, a pure rule. Input: seen, phase, bar shown now, `shownAt`, now, moved since shown, paused, announcing. Output: show / start / stop. It starts the first time the bar goes from shown to hidden in a running game when not seen; stops at a move or 6 s.
   - `host-memory.js`: `readHintSeen` / `markHintSeen` (`wordfire.controlsHint`).
   - Code: `host-page.js` wiring (inside `showBar`), `host.html` element `#controls-hint`, `style.css` (the pill, the fade, reduced motion).
5. **Item 5:** `public/teachers.html` table cell and the line under it.
6. Text: `teachers.html` Copy words sentence; README lines (Copy words, the hint, Unlock room).
7. `docs/improvements.md`: close "Room locked during a game".
8. e2e (`tests/e2e/game.e2e.ts`): the bar's Copy words copies the control panel's words; the hint shows once and not in a second game; Unlock room on the results.

## Part C: the icon and the link preview
1. Test `tests/client/page-heads.test.ts` (fails first):
   - every `public/**/*.html` except `bots/` has the icon links, `description`, the og/twitter tags with `https://wordfire.no` absolute addresses, its own canonical, `noindex` exactly on host/control/stats/check;
   - the named files exist;
   - no "netlify.app".
2. `scripts/make-icons.ts` (`npm run icons`): Playwright draws from `bomb.js` and `firstScreen()` and writes `public/favicon.svg`, `public/favicon.ico` (16/32/48 PNGs in an ICO), `public/apple-touch-icon.png` (180, ink navy), `public/wordfire-card.png` (1200×630). Run it, look at every file.
3. The heads in the six pages.
4. `netlify.toml`: nothing needed (static files).

## Part D: the big word
1. Tests in `tests/client/big-word.test.ts`:
   - `renderBigWord(word)` (escaped tiles, the "Click or press Esc to go back" line);
   - `bigWordOpen(view, word)`: still open only while the phase is results, the step is "words" and the word is on the wall.
   - `render-results.js`: shown wall words carry `data-word` and the clickable class; the "+ N more" words don't exist as elements.
2. Code:
   - `public/app/big-word.js` (pure);
   - `host-page.js`: a click on `[data-word]` opens it; its own layer `#bigword` in `host.html`; fits by measuring, like `wallFits`; a capture-phase Escape listener that closes it and stops the key; any click closes it; checked after every view; `barShown` gets `bigWord: true` → hidden;
   - `style.css`: the layer, the hand cursor, the pop, reduced motion.
3. Text: `teachers.html` and README "Click a word to show it big, for a quick class talk."
4. e2e: open, survives a redraw, Esc closes only it (the overlay stays shut, nothing else happens), Play again from the control window closes it, the bar stays hidden over it.

## Part E: games per week
1. Tests in `tests/server/counts.test.ts`:
   - today's stored shape (written out) loads, with `weeks` empty;
   - a broken `weeks` → null;
   - `addCounts` sums weeks;
   - `weekOf(ms)` gives Monday's date in UTC (Sunday 23:59 vs Monday 00:00).
2. Tests in `tests/server/keeper.test.ts`: saving on top of old stored counts keeps every old number and adds the week; reset empties weeks and the backup keeps them.
3. Tests in `tests/engine/`: Everyone at once reports exactly one event (game-start) for a whole game; Classic unchanged; a throwing `onCount` at the start of Everyone at once doesn't stop the game.
4. Tests in `tests/server/hub*.test.ts` (with the fake clock and memory store):
   - a 4-player Classic game adds 1 at its start (before it ends);
   - Everyone at once adds 1 week and nothing else;
   - practice, demo and 3 players add nothing;
   - a game whose room closes is in the week but not in the other counts.
5. Tests in `tests/server/stats-view.test.ts` and `tests/client/render-stats.test.ts`: the last 12 weeks newest first, zeros inside the span, nothing before the first week, the heading and its line.
6. Code:
   - `counts.ts`: `weeks` in `Counts`, `emptyCounts`, `cleanCounts` (missing → {}), `addCounts`, `weekOf`;
   - `room.ts` `emit`: let `game-start` through for every mode;
   - `counting.ts` comment;
   - `hub.ts` `count()`: on game-start, if not practice and players ≥ 4, `keeper.addGame(weekDelta)` and save;
   - `stats-view.ts` (`weeks` list from `now`);
   - `render-stats.js` (the section).
7. Text: `teachers.html` privacy sentence, README (the three changes), CLAUDE.md (the two privacy lines).

## The end
- `npm run screenshots` (then `git checkout public/teachers/` if those didn't really change), `npm test`, typecheck, `npm run test:e2e`.
- Review the whole diff (a code review agent), fix what it finds.
- Update the pull request's description with what Roy tries on the preview.
