# Polish batch 1, pull request 6: the results and finale — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The top three sit lower and lift faster after the finale, the award cards line up, the word wall keeps room for the teacher's bar, the laptop shows a shared longest-and-rarest word once, and no award card shows when more than 8 tie.

**Architecture:** One engine change (`src/engine/endgame.ts`: a group above 8 gives no card, before the 4-card limit), one renderer change (`renderSummaryCard` in `public/app/render-results.js`), and CSS in `public/app/style.css`. No game logic changes beyond which award cards are sent.

**Tech Stack:** TypeScript engine (node:test via tsx), plain ES module client, Playwright e2e.

**Spec:** `docs/polish/handover-polish.md`, "The results and finale", items 1–4 and 6; `docs/polish/handover-polish-batch-1.md`, pull request 6.

## Global Constraints
- The projector never shows scores, ghost points, tokens or the passcode; never a count per student.
- Escape all rendered text; colours only from theme names in `themes.css`.
- Reduced motion: the end positions are the static rules; the animations live in the motion block only.
- Checked at 1366×641 and 1920×1080.

## Review Focus
1. A game where every award is a big tie (e.g. 30 students, one word each, no comeback, no ghost): the cards row is empty, and the finale's top three do not lift (the lift is keyed on `:has(> .r-awards)`).
2. Best ghost moves into the 4 shown cards when a tied card is left out.
3. A student in a tie above 8 still sees the award in their own "Your awards" (private to their laptop).
4. Longest and rarest the same word but with no prompt for the longest (an older game): one row, no "for" caption.
5. The two-ring finale (more than 20 students) lands its top three where the one-ring finale does, at both window sizes.

---

### Task 1: No award card when more than 8 tie

**Files:**
- Modify: `src/engine/endgame.ts` (`groupAward`, `Earned`, `awardsOf`, the `Award` type's `tied`)
- Modify: `public/app/render-results.js` (`card()`: the `r-tied` branch and its doc comment), `public/app/style.css` (`.r-tied`)
- Test: `tests/engine/endgame.test.ts` (122, 130, 271), `tests/engine/views.test.ts` (~525), `tests/client/render-results.test.ts` (~117), `tests/e2e/game.e2e.ts` ("30-player awards fit")

**Interfaces:** Produces: `awardsOf(room)` never returns a card naming nobody; `Award` loses `tied`. `summaryOf(room, pid).awards` unchanged (still lists a tied award).

- [ ] **Step 1: Tests.** Engine: "more than 8 tied: no Most words card" (`awardsOf(room).some(k => k.kind === "mostWords") === false`), the same for Comeback (9 tied), "a tied card left out lets Best ghost show" (4 cards before it, one tied above 8 → bestGhost in `awardsOf`), and the summary test keeps `includes("mostWords")` for every tied student. Views: the results carry no mostWords card. Client: an award without players renders no "students tied". E2e: with 30, no mostWords card, bestGhost shows, at least 2 cards.
- [ ] **Step 2:** Run `npm test` — Expected: the new engine and views tests FAIL (the card is there with `tied`).
- [ ] **Step 3:** `groupAward` returns `{ award, ids, shown: group.length <= MAX_NAMES }` (single: `shown: true`); `awardsOf` filters `shown` before `slice(0, MAX_AWARDS)`. Drop `tied` from `Award`, the `r-tied` branch and `.r-tied`.
- [ ] **Step 4:** `npm test` — Expected: PASS. `npx tsc -p tsconfig.json` clean.
- [ ] **Step 5:** Commit.

### Task 2: The same word once on the laptop

**Files:** Modify `public/app/render-results.js` (`renderSummaryCard`). Test: `tests/client/render-results.test.ts`.

- [ ] **Step 1: Test** "Your game shows one row when the longest and rarest are the same word": `longest: "nation", rarest: "nation", longestPrompt: {text:"tio",type:"contains"}, rarestPrompt: {text:"nat",type:"starts"}` → contains `Your longest and rarest<span class="yg-for"> · for "TIO"</span>`, `nation` tiles once, no `Your rarest<`, no `"NAT"`. Without prompts: `Your longest and rarest</`... no `yg-for`.
- [ ] **Step 2:** Run — Expected: FAIL.
- [ ] **Step 3:** In `renderSummaryCard`, when `s.longest === s.rarest` (both strings), one `row(headed("Your longest and rarest", s.longestPrompt), cardWord(s.longest, s.longestPrompt))`.
- [ ] **Step 4:** Run — Expected: PASS. Commit.

### Task 3: The top three lower and faster

**Files:** Modify `public/app/style.css` (static rules ~1496/1500, motion ~1677–1680, the comment ~1488). Test: `tests/client/render-results.test.ts` ("style.css: with two rings…"), `tests/e2e/game.e2e.ts`.

- [ ] **Step 1: Tests.** Unit: one ring `translate: 0 -7vh`, `fin-ring-up 600ms`, keyframes to −7vh; two rings `fin-ring-up-2 600ms`, keyframes equal to the static two-ring rule. E2e "the finale's top three land at the same height with one ring and two" at 1920×1080 and 1366×641: the winner's name centre (`.gname[data-place="1"]`) with 15 and 30 students within 2% of the screen height of each other, and the gap from the lowest top-three seat to the cards under 9% of the screen height.
- [ ] **Step 2:** Run — Expected: FAIL.
- [ ] **Step 3:** One ring −7vh, 600 ms. Two rings: measure the 30-student landing and choose the translate (keeping `scale: 1.25`) that lands it with the one-ring group; ledger the value.
- [ ] **Step 4:** Run — Expected: PASS; the existing "30 students: two rings…" and "30-player awards fit" still pass.
- [ ] **Step 5:** Commit.

### Task 4: The award cards line up

**Files:** Modify `public/app/style.css` (`.r-card`, `.r-lbl`). Test: `tests/e2e/game.e2e.ts` ("30-player awards fit").

- [ ] **Step 1: Test.** At 1920×1080 with 15 and 30: every `.r-lbl` is one line (its height under 1.5 × its line height), and every card's last `.r-names` bottom is within 1 px of the others'. At 1366×641 the names still line up.
- [ ] **Step 2:** Run — Expected: FAIL (the longest-and-rarest label wraps at 0.14em; names at different heights).
- [ ] **Step 3:** `.r-card { justify-content: space-between }`; `.r-lbl` letter-spacing: the loosest of 0.10em, 0.08em, 0.06em that keeps "LONGEST AND RAREST WORD" on one line at 1920×1080 (ledger the value).
- [ ] **Step 4:** Run — Expected: PASS. Commit.

### Task 5: The word wall below the teacher's bar

**Files:** Modify `public/app/style.css` (`.projector main.p-results.step-words`). Test: `tests/e2e/game.e2e.ts` ("the wall fits with 15 and 30 players").

- [ ] **Step 1: Test.** Add `["head", "button"]` and `["logo", "button"]` to the wall test's overlap pairs, and check the heading's top is the same with the bar shown and hidden.
- [ ] **Step 2:** Run — Expected: FAIL (the bar covers the heading).
- [ ] **Step 3:** `padding-top: 10.5vh` on that rule.
- [ ] **Step 4:** Run — Expected: PASS (all words still fit at 1920×1080). Commit.

## Closing checks
- `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e` — Expected: all pass.
- Screenshots at 1920×1080 and 1366×641: the finale end with 15 and 30 students, the cards, the wall with the bar shown, a laptop's Your game with one shared word, and a reduced-motion finale end.
- README/CLAUDE.md: any line about "N students tied" updated.
