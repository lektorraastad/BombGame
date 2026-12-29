# Refinements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the 19 approved refinements in one branch.

**Architecture:** Repairs in place in the plain ES-module client (`public/`). Pure functions stay pure; only `*-page.js` touch the DOM. The one new page is `public/404.html`; the one new client helper is `public/app/fit-names.js`.

**Tech Stack:** plain JS/CSS, `node:test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-refinements-design.md`

## Global Constraints

- Theme colours only (no colour typed into screen code); reduced motion keeps still versions.
- Escape all student text. No game rule or protocol change. No scores on the projector or the ⚙ overlay.
- Every task: failing test → see it fail → code → `npm test` and `npx tsc -p tsconfig.json` pass → commit. Layout items are tested in a real browser in `tests/e2e/refinements.e2e.ts`.

## Review Focus

- A name of two words that both escape (`<b>A</b> <i>B</i>`): shortened as text, never as HTML (Task 5).
- A swing interrupted twice in a row: the arrow still never jumps (Task 6).
- Reconnecting while paused: both messages readable, neither over the text box (Task 4).
- The bar armed in Groups with the ⚙ panel open at 1280: still inside the window (Task 3).
- `/host` when the server never answers: the card still appears (Task 7).

## Tasks

### Task 1: First screens (items 1, 2, 17)
**Files:** `public/app/style.css`; test `tests/e2e/refinements.e2e.ts` (create).
- [ ] e2e, 800 and 390 wide: `document.elementFromPoint` at Join's middle is `#joinbtn`. 390, 480 and 1366: every Create mode button has `scrollWidth <= clientWidth`, no two overlap, all lie in `.seg`. With the mouse on Join's bottom pixel for 600 ms, at most 2 `mouseenter`.
- [ ] `.join-card` positioned with `z-index: 1`; the `.seg` with four buttons becomes a 2×2 grid by container query; `::after` under a lifted button, 3 px tall, on hover.

### Task 2: The circle (items 3, 4, 6, 7)
**Files:** `public/app/render-circle.js` (`seatRooms`), `style.css`; tests `tests/client/render-circle.test.ts`, e2e.
- [ ] Unit: with one long name beside a short one at the top of 29, the long one gets a number, the short one null; two long ones as before; all short → all null.
- [ ] e2e: at 390 wide `document.documentElement.scrollWidth <= 390` in a game with 15; at 911×512 with 15 no last word overlaps a neighbour's name by more than 2 px; Groups with 27: no name box overlaps another seat's avatar.

### Task 3: The host's buttons (items 5, 8, 9, 12, 16)
**Files:** `host-bar.js`, `render-control.js`, `render-player.js` (`REASONS`), `host-page.js`, `panel-page.js`, `style.css`; tests `host-bar`, `render-control`, `render-player`, e2e.
**Produces:** `askButton({ attrs, label, ask, armed, cls? }): string` in `host-bar.js`: a button whose two labels share one grid cell, the inactive one `aria-hidden` and invisible.
- [ ] Unit: both labels in the markup, only the active one exposed; `reasonText("already-on")` is "Sudden death is already on"; `barFocusAfter` for End game → results gives Play again.
- [ ] e2e: every bar button's left/top/width is equal before and after arming each; at 1280 with ⚙ open the bar's right edge ≤ the overlay's left edge; focus is on Play again after End game twice.

### Task 4: The laptop holds still (item 10)
**Files:** `render-player.js`, `style.css`; tests `render-player`, e2e.
- [ ] e2e: `#word`'s top is equal before a refusal, with it, paused and reconnecting.

### Task 5: Kinder names (item 13)
**Files:** create `public/app/fit-names.js`; `render-circle.js`, `projector`/`player` pages; tests `tests/client/fit-names.test.ts`, e2e.
**Produces:** `shortName(nickname: string): string | null` (last word to its initial and "."; null for one word or when no shorter); `fitNames(root)`: every `.name[data-short]` that overflows gets the short text and `title` = the full name.
- [ ] Unit: "Aleksandra Wiśni" → "Aleksandra W."; "Per Øyvind Åsmo" → "Per Øyvind Å."; "Emma-Margrethe H" → null; "Jo" → null; an emoji last word → its whole first character; `data-short` escaped.

### Task 6: The arrow and the finale (items 14, 18, 19)
**Files:** `bomb.js`, `motion.js`, `player-page.js`, `style.css`; tests `bomb`, `motion`, `render-finale`.
**Produces:** `arrowAngle({ from, to, elapsedMs }): number` in `bomb.js`, the same curve as the CSS keyframes (generated from it).
- [ ] Unit: at 0 → from, ≥600 → to; largest overshoot for turns of 10 to 180 ≤ 4; a swing replaced at 130 ms starts within 1 degree of the arrow's angle then, twice in a row; finale CSS has no `scale: 0` and no `ease-in`.

### Task 7: The host page and wrong addresses (items 11, 15)
**Files:** `host.html`, `index.html`, `404.html` (create), `host-page.js`, `scripts/dev-server.ts`, `style.css`; tests `pages-head`, `dev-server`, e2e.
- [ ] Unit: every module `host.html` and `index.html` reach by static import is in a `modulepreload` link, and nothing else; `/nope` answers 404 with the page; the 404 page has noindex.
- [ ] e2e: with script files delayed, cumulative layout shift on `/host` < 0.02 at 1366 and 390 wide.

### Task 8: Docs and pictures
- [ ] `CLAUDE.md`, `docs/design-principles.md`, `docs/improvements.md`; `npm run screenshots`; full checks; review.
