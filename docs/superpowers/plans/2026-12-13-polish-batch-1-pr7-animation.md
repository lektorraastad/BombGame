# Polish batch 1, pull request 7: the animation items — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Animation items 1, 2, 3, 7, 8, 9 and 10 from `docs/polish/animation-improvements.md`, plus the check in 11.

**Architecture:** Each item follows the code's two conventions for motion that survives a redraw: a negative inline `animation-delay` from a remembered start (motion.js / the page), or `data-clock` for endless loops. Renderers stay pure; only `*-page.js` touch the DOM. Every movement sits in a `prefers-reduced-motion: no-preference` block.

**Tech Stack:** plain ES modules, CSS, node:test via tsx, Playwright e2e.

**Spec:** `docs/polish/animation-improvements.md` (items 1, 2, 3, 7, 8, 9, 10, 11); `docs/polish/handover-polish-batch-1.md`, pull request 7. The design-principles sentence ("The bomb should be the main focus") is already in `docs/design-principles.md`.

## Global Constraints
- Movement only inside `@media (prefers-reduced-motion: no-preference)`; outside it, end states only.
- `public/app/bomb.js` stays self-contained (no change needed here).
- No game logic, server or word-list change.
- Checked at 1366×641 and 1920×1080.

## Review Focus
1. Reduced motion: the start bomb still shows grown and ringed when hot (end state); the emoji still grows; the examples simply go after 4 s.
2. The heart's clock never lands on a comeback heart or a heart popping in (`heart-landed`, `gaining`), whose own delays must win.
3. The first-arrow swing never fires on a reload mid-game, on an arrow returning mid-game, or for Classic after Everyone at once.
4. The emoji `hot` class never sticks after the mouse leaves the ring, and never shows on a taken or own emoji; touch gets nothing.
5. The overlay slide with the lobby's Copy link (hidden while the panel is open, PR 5) and the control window (`/control`, no `.overlay`), untouched.

---

### Task 1: The last heart beats on the clock (item 1)
**Files:** `public/app/render-player.js` (`heartSvg`, `boxHearts`, its two callers), test `tests/client/render-player.test.ts`.
- [ ] Tests: one life, no comeback → the filled heart has `data-clock="1400"`; two lives → none; one life during a comeback (`cb` not null) → none; one life with a heart popping in (`upMs` given) → none; `1400` matches `last-beat 1.4s` in `style.css`.
- [ ] Run, expect FAIL. Implement `heartSvg(cls, clock?)` and `boxHearts(lives, max, breakMs, upMs, beat = false)`; callers pass `cb === null`. Run, expect PASS. Commit.

### Task 2: The Start bomb stays grown (item 2)
**Files:** `public/app/host-page.js` (`lobbyHoverAt`, pass `lobbyHoverMs`), `public/app/render-projector.js` (passes it into `start`), `public/app/render-circle.js` (`start: { ready, hotMs? }` → class `hot` and `style="animation-delay:-<ms>ms"` when ready), `public/app/style.css` (replace the `:is(:hover, :focus-visible)` grow/ring and the two transitions with the item's `hot` rules). Tests: `tests/client/render-circle.test.ts`, `tests/client/render-projector.test.ts`, e2e in `tests/e2e/game.e2e.ts`.
- [ ] Tests: a ready bomb with `hotMs: 40` has `hot` and `animation-delay:-40ms`; without it the markup is exactly today's; a disabled bomb never has `hot`; `renderProjector` with `lobbyHover: true, lobbyHoverMs: 90` on a ready lobby passes it through. E2e: mouse held on the bomb while 6 students join; the bomb's computed scale stays ≥ 1.04 at every sample (every 50 ms for 3 s).
- [ ] Run, expect FAIL. Implement (`lobbyHoverMs` = min(180, now − lobbyHoverAt)). Run, expect PASS. Commit.

### Task 3: The finale's place tiles pop from small and faded (item 3)
**Files:** `public/app/style.css` (`fin-pop`, `win-pop` keyframes as the item gives them). Test: a unit test in `tests/client/render-results.test.ts` pinning both keyframes' first step (`scale: 0.3; opacity: 0`, `transform: scale(0.3); opacity: 0`).
- [ ] Test, FAIL, implement, PASS, commit.

### Task 4: The first arrow of a game swings in (item 7)
**Files:** `public/app/motion.js` (`view()`). Test: `tests/client/motion.test.ts`.
- [ ] Tests: lobby view, then a playing view with an arrow → `bombState(...).arrow.from === to - 180`, elapsed < ARROW_SWING_MS and `busy()` true; results → playing (Play again) the same; a first view already playing → no swing; Classic after Everyone at once (playing → playing, arrow appears) → no swing; an arrow returning mid-game after a pause → no swing.
- [ ] Run, FAIL. Implement: in the `to === null` branch, when not first, `v.phase === "playing"` and `prev?.phase` is `lobby` or `results`, set `from = angle - 180; swingAt = now()`. PASS. Commit.

### Task 5: An emoji grows under the mouse (item 8)
**Files:** `public/app/player-page.js` (`hoverAvatar`; `pointerover`/`pointerout` on `#game` for mouse only; re-apply `hot` after each draw), `public/app/style.css` (the item's rules). Test: e2e in `tests/e2e/game.e2e.ts`.
- [ ] E2e: on the emoji page, hover a free emoji → it has `hot` and its avatar's scale is 1.18 (after 200 ms); another student joins → the (new) hovered button still has `hot`; move the mouse off the ring → no `hot` anywhere; a taken emoji under the mouse doesn't grow (scale 1).
- [ ] Run, FAIL. Implement. PASS. Commit.

### Task 6: The example words fade out (item 9)
**Files:** `public/app/motion.js` (`examplesElapsed()`), `public/app/host-page.js` and `public/app/player-page.js` (pass `examplesMs`), `public/app/render-circle.js` (`momentsUi`/`CircleOptions` gain `examplesMs`; `spotExamples` adds `;animation-delay:-<ms>ms`), `public/app/render-projector.js` / `render-player.js` if they forward moments, `public/app/style.css` (the item's `examples-out`). Tests: `tests/client/motion.test.ts`, `tests/client/render-circle.test.ts`.
- [ ] Tests: `examplesElapsed()` counts up after an explosion with examples, is null after 4 s and null once the next player types (Classic); `renderCircle` writes `animation-delay:-1200ms` on `.spot-examples` with `examplesMs: 1200`, and today's markup without it; the CSS `examples-out` duration equals `EXAMPLES_MS`.
- [ ] Run, FAIL. Implement. PASS. Commit.

### Task 7: The ⚙ panel slides in (item 10)
**Files:** `public/app/style.css` (`.overlay` transition and `@starting-style`, in the motion block; name the curve `--ease-panel`). Tests: a unit CSS pin; e2e: opening the panel in the lobby, the overlay's transform is not `none`/identity at 60 ms and is identity after 400 ms; with reduced motion it is identity at once; the lobby's Copy link is hidden while it is open (existing check passes).
- [ ] Test, FAIL, implement, PASS, commit.

### Task 8: The check in item 11
- [ ] Measure: the demo or bots typing during a game, the control panel open with the mouse held still on a player's row; sample the row's Rename and Kick opacity every 50 ms for 4 s. If they stay at 1, ledger "item 11: no blink, closed". If they blink, stop and ask Roy which fix.

## Closing checks
- `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`: all pass.
- Screenshots/recorded frames at 1920×1080 and 1366×641 where the item shows on screen.
