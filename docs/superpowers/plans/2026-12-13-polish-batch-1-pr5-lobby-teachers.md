# Polish batch 1, pull request 5: the lobby and the For teachers page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The lobby's five fixes and the For teachers page's first three changes, as Roy decided them on 12 December.

**Architecture:** Renderer changes in `render-projector.js` and `render-lobby.js` (pure, unit tested), layout in `style.css` and `teachers.css` (checked by measuring in Playwright), and one pure helper for the network check's result in `teachers-check.js`.

**Tech Stack:** plain ES modules, node:test via tsx, Playwright e2e against the dev server.

**Spec:** `docs/polish/handover-polish.md`, "The lobby" 1 to 5 and "The For teachers page" 1 to 3 (decided by Roy, 12 December), via `docs/polish/handover-polish-batch-1.md` §5 and the approved `docs/superpowers/specs/2026-12-12-polish-batch-1-design.md`.

## Global Constraints

- Colours are theme names only (`themes.css`); no new hex values.
- The projector never shows scores, ghost points, tokens or the passcode.
- Lobby sizes are in `--cu`, not `vh`, so they hold in a laptop window (1366 × 641).
- Only the lobby's logo changes size; the logo elsewhere is untouched.
- Checked at 1920 × 1080 and 1366 × 641, with 12 and 30 students; reduced motion respected.

## Review Focus

1. The ⚙ Control panel open: the lobby's Copy link is hidden, and the bottom-right buttons still fit.
2. The clipboard refuses: the link box shows above the bottom-right row without moving anything.
3. "Copy link" and "Copied" have the same width, so the count beside them never jumps.
4. A locked room: the "The game is locked" line still sits above the bottom-right row.
5. The address stays on one line in a 1366 × 641 window and with the panel open.

---

### Task 1: The words: the Start bomb and the laptop's names list

**Files:** Modify `public/app/render-projector.js` (lobby `centre`), `public/app/render-lobby.js`; Test `tests/client/render-projector.test.ts`, `tests/client/render-lobby.test.ts`, `tests/e2e/game.e2e.ts:2504`.

- Start bomb label: 0 players → "NEEDS 2 PLAYERS", 1 → "NEEDS 1 MORE", 2 or more → "CLICK TO" (unchanged).
- Names list: with exactly `MAX_OTHERS + 1` others, all of them show and no "+ N more"; above that, `MAX_OTHERS` names and "+ N more" as today.

- [ ] Step 1: Change the "WAITING FOR 2" unit test into one per count (0 → "NEEDS 2 PLAYERS", 1 → "NEEDS 1 MORE") and the e2e line; add a names test: 11 others → 11 `<li>`, no `class="more"`; 12 others → 10 and "+ 2 more". Watch them fail.
- [ ] Step 2: Change the two renderers; both labels fit the bomb (checked in Task 2's screenshots).
- [ ] Step 3: `npm test`, tsc pass; commit "Lobby: the Start bomb says how many are needed; no + 1 more".

### Task 2: The lobby layout: one bottom line, Copy link in the corner, a bigger address and a smaller logo

**Files:** Modify `public/app/render-projector.js` (`lobby`, `copyLink`), `public/app/style.css`; Test `tests/client/render-projector.test.ts`, `tests/e2e/game.e2e.ts` (a new lobby layout test).

- Copy link moves out of `.p-code-row` into `.p-corner-row`, between `.p-count` and the `data-more` button. The code row keeps only the code, centred.
- `.p-corner.left { align-items: flex-start }`; `.p-corner.right { bottom: calc(4.6 * var(--cu)) }`; the link in the corner: `position: relative; left: auto; top: auto; transform: none`, the corner's quiet button style, a `min-width` (in em) that fits "Copy link", so "Copied" keeps the same width; `.overlay-open .p-lobby .p-link { display: none }`; the link box `position: absolute; bottom: 100%; right: 0` above the row.
- `.p-lobby .p-goto { font-size: calc(5.6 * var(--cu)); white-space: nowrap }`; `.p-lobby .logo-large { height: 6.4vh }`.

- [ ] Step 1: Unit test: in the lobby html, `data-copy-link` is inside `.p-corner-row`, after `.p-count` and before `data-more`, and `.p-code-row` holds no `data-copy-link`. E2E test "the lobby's bottom line, Copy link and address" at 1920 × 1080 and 1366 × 641 with 12 students: the Mode and Setup labels' tops differ by < 1 px; the right row's buttons' vertical centre is within 2 px of the `.p-seg` rows' centre; Copy link's width is the same before and after a click ("Copied"); with the panel open (`[data-more]`), Copy link is not visible and no corner button overflows the screen; `.p-goto` is one line (height < 1.5 × its font size) and at 1920 × 1080 its font size is 60 px ± 1 and the lobby logo is 69 px ± 1 tall; with a refused clipboard, the link box shows and the count's position doesn't move (± 1 px). Watch them fail.
- [ ] Step 2: Make the renderer and CSS changes.
- [ ] Step 3: The tests pass; existing Copy link tests in `teacher.e2e.ts` still pass; screenshots at 1920 × 1080 and 1366 × 641 with 12 and 30 students, locked and unlocked, and with 0 and 1 student for the Start bomb's label.
- [ ] Step 4: `npm test`, tsc; commit "Lobby: one bottom line, Copy link in the corner, a bigger address".

### Task 3: For teachers 1 to 3

**Files:** Modify `public/app/teachers.css`, `public/app/teachers-check.js` (new `verdictHtml(verdict)`), `public/app/teachers-page.js`; Test `tests/client/teachers-check.test.ts` (or the existing check test file), `tests/client/teachers-text.test.ts`.

- `.t-lead { max-width: 46em }`; `.mode-table { font-size: 16px }`, `.mode-table thead th { font-size: 14px }`.
- `verdictHtml({ ok, text })`: ok → today's tick, text and the "/check/" link; not ok → `<span class="check-cross" aria-hidden="true">✖</span> ` + escaped text. `.check-cross { color: var(--refusal); font-weight: 800 }`; `#netcheck-result:not(:empty) { background: var(--panel); padding: 10px 14px; border-radius: 10px }`.

- [ ] Step 1: Unit tests: `verdictHtml` for a pass and a failure (the cross, escaped text, no link); a CSS check that `.t-lead` is 46em, the table 16 px and its header 14 px, and the result box rule exists. Watch them fail.
- [ ] Step 2: Make the changes; `teachers-page.js` uses `verdictHtml`.
- [ ] Step 3: `npm test`, tsc; the opening line is one line at 1366 × 641 (e2e or a screenshot measured); commit "For teachers: one-line lead, the table at the page's size, a failed check marked".

## Closing checks

- `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`.
- Screenshots for Roy: the lobby at 1920 × 1080 and 1366 × 641 (12 and 30 students), the For teachers page with a failed check.
