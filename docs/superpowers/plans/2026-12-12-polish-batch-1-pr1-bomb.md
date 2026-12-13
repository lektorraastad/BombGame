# Polish batch 1, pull request 1: the new bomb. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The new bomb on every screen and in every theme: a bigger red body with the new look, the arrow and fuse fixed together, the shadow that follows the explosion's jolt, the smaller sizes, the unlit fuse on the emoji screen, smaller three-letter tiles on the laptop, the finale rope's dark edge, and ink navy in Workshop.

**Architecture:** Almost all of it is inside the swappable bomb file `public/app/bomb.js` (drawing and `BOMB_CSS`). The sizes and the finale rope are stylesheet values in `public/app/style.css`. The colours are in `public/app/themes.css`. Two renderers change one thing each: `onBomb` (`public/app/render-projector.js`) marks a prompt of three letters or more, and the emoji page's bomb (`public/app/render-lobby.js`) is drawn unlit.

**Tech Stack:** plain ES modules in `public/`, node:test through `tsx` (`npm test`), Playwright for e2e and screenshots.

**Spec:** `docs/superpowers/specs/2026-12-12-polish-batch-1-design.md`, with the brief `docs/polish/handover-polish-batch-1.md` (pull request 1) and its values in `docs/polish/bomb-changes.md` (changes 1, 2, 5 and 6), `docs/polish/design-principles.md` (Themes) and `docs/polish/handover-polish.md` ("The results and finale", 5).

## Global Constraints
- Branch `polish-1-bomb` from `polish`; the pull request targets `polish`, never `main`. Nothing is pushed to `main`.
- `bomb.js` stays self-contained: no bomb rule in `style.css` (the test "every bomb style lives in the bomb file" stays), no colour values in `BOMB_CSS`, only theme names.
- Every movement sits inside `@media (prefers-reduced-motion: no-preference)` or is switched off in the bomb's `reduce` block.
- No game rule, server or word-list change.
- Check at 1366 × 641 (laptop window) and 1920 × 1080 (projector), with one ring (12 students) and two (30), in Workshop, Enamel and Night fuse.
- `npm test`, `npx tsc -p tsconfig.json` and `npm run test:e2e` pass before the pull request.

## Review Focus
1. **Two rings with a visible timer on the smaller bombs:** the label and the number were tuned for 37%. The number must stay on the dark body and the label must not leave the bomb (checked in Task 6, fixed there if needed).
2. **The emoji page with the chosen emoji up and to the right:** the arrow sits on the cap and the bare fuse end (`bomb-changes.md`, change 5). It's Roy's choice; check that it reads as one drawing, not a glitch (Task 6).
3. **Enamel and Night fuse:** the dark outline disappears into a dark ball, so the light ring must still carry the edge (Task 6).
4. **Reduced motion during an explosion:** the shadow stays still (Task 2 test).
5. **A two-letter prompt keeps its size** on every screen; only three letters or more get the smaller tiles (Task 4 test).

---

### Task 1: Ink navy and the design rule

**Files:**
- Modify: `public/app/themes.css` (Workshop block, lines 22 to 45)
- Modify: `docs/design-principles.md` (section 6 and the Themes table)
- Test: `tests/client/themes.test.ts:102`

- [ ] **Step 1:** In `tests/client/themes.test.ts:102`, change Workshop's expected `"--stage"` to `"#182238"`. Add assertions to the same test that Workshop's `--stage-light` is `"#1E2A42"` and `--panel` is `"#101828"`.
- [ ] **Step 2:** Run `npx tsx --test tests/client/themes.test.ts`. Expected: FAIL on `--stage`.
- [ ] **Step 3:** In `themes.css`'s Workshop block, set `--stage: #182238`, `--panel: #101828` and `--stage-light: #1E2A42`.
- [ ] **Step 4:** Run `npx tsx --test tests/client/themes.test.ts`. Expected: PASS, including the readability checks. If a contrast check fails, report it rather than tuning other colours.
- [ ] **Step 5:** In `docs/design-principles.md`, section 6, replace "Nothing else moves, and nothing new moves on the playing, ghost or out screens." with "The bomb should be the main focus." In the Themes table, set the Stage row to `#182238` and add one line under the table: "Ink navy since 12 December 2026 (polish batch 1); the soft light behind the bomb is `#1E2A42` and the panels `#101828`."
- [ ] **Step 6:** Commit: "Workshop's stage becomes ink navy; the design rule's new sentence".

### Task 2: The bigger body, the new look and the shadow (`bomb.js`)

**Files:**
- Modify: `public/app/bomb.js`
- Test: `tests/client/bomb.test.ts`

**Interfaces:**
- Produces: the markup order inside `.bomb-svg` is `bomb-shadow` (ellipse), `bomb-fuse`, `bomb-body`, `bomb-arrow`, then the flame (`bomb-flame`, or `bomb-grow` or `bomb-travel` wrapping it). `renderBomb`'s signature and `BombState` are unchanged.

- [ ] **Step 1: Write the failing tests** in `tests/client/bomb.test.ts`:
  - `"the body is the bigger ball (radius 41) and the face follows it"`: `BOMB_CSS` has `.bomb-face` with `width: 68.3%` and `height: 68.3%`. The markup has a circle with `r="41"` filled by `var(--bomb)` (through its class) and a ring circle with `r="44.2"`.
  - `"the new look: ring, bottom edge, outline, gloss and cap"`: `BOMB_CSS` contains `stroke: var(--bomb-rim)` with `stroke-width: 2.6` for the ring, `fill: var(--bomb-shade)` for the bottom edge, `stroke: var(--tile-ink)` with `stroke-width: 2.8` for the outline, and `fill: var(--tile)` and `stroke: var(--tile-ink)` for the cap. The markup has the bottom edge's path `M100.75 55.5 A41 41 0 1 1 19.25 55.5 A41 41 0 0 0 100.75 55.5 Z` and the gloss path `M27.1 48.0 A35 35 0 0 1 45.2 28.3`.
  - `"the fuse is a rope: a dark edge and a tan core"`: `BOMB_CSS` `.bomb-fuse-edge` has `stroke: var(--tile-ink)` and `stroke-width: 8.5`; `.bomb-fuse-core` has `stroke: var(--tile)` and `stroke-width: 4.6`.
  - `"the flame sits beyond the arrow's tip"`: parse the `bomb-flame-out` path's `translate(x y)`. Its distance from (60, 60) is at least 75 (about 77).
  - `"a shadow under the ball, drawn first, that jolts with it"`: the markup's first child of `.bomb-svg` is `<ellipse class="bomb-shadow" cx="60" cy="109.5" rx="32" ry="4.6"/>`. `BOMB_CSS` has `.bomb.exploding .bomb-shadow` with `animation: bomb-shadow-jolt 1200ms`, `@keyframes bomb-shadow-jolt` with the same steps as `bomb-jolt` (8% 1.16, 18% 0.9, 32% and 100% 1), and the `reduce` block lists `.bomb.exploding .bomb-shadow` with `animation: none`. An exploding bomb's shadow carries the same `animation-delay:-<ms>ms` as the body.
  - Change `"the arrow starts outside the prompt's tiles…"`: keep the two distance checks (≥ 50, ≤ 72). Replace "arrow after the flame" with "flame after the arrow" (`indexOf('class="bomb-flame"') > indexOf('class="bomb-arrow')`), and keep "arrow after the fuse".
- [ ] **Step 2:** Run `npx tsx --test tests/client/bomb.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement it in `bomb.js`:**
  - `R_BODY = 41`. The cap's centre is `43 * Math.SQRT1_2` (x and y, and in its `rotate`). `FUSE_START` is `49 * Math.SQRT1_2`. `FUSE_R` stays 18.
  - Replace `BODY` with: the ring (`bomb-ring`, r 44.2), the fill (`bomb-shell`, r 41), the bottom edge (`bomb-shade`, the path above), the outline (`bomb-outline`, r 41), the gloss (`bomb-gloss`, the path above, round ends) with its dot (`bomb-gloss-dot`, at 25.6, 54.6, r 2.1), and the cap (`bomb-cap`). Styles go in `BOMB_CSS` with the values in `bomb-changes.md`, change 6. The gloss and its dot are the keyword `white` (the "no colour values" test forbids only hex, `rgb()` and `hsl()`), at opacity 0.42 and 0.5.
  - The shadow (`bomb-shadow`) is `fill: black; opacity: 0.34`, drawn first, outside `.bomb-body`, with `transform-origin: 60px 109.5px`. It takes the body's `delay` attribute while exploding. `black` is a keyword too.
  - Order: shadow, fuse, body, arrow, flame. Update the comments on `ARROW` and the file header.
- [ ] **Step 4:** Run `npx tsx --test tests/client/bomb.test.ts`. Expected: PASS.
- [ ] **Step 5:** Run `npm test`. Expected: PASS. A test elsewhere that pins the old body is changed here, first and in the same commit.
- [ ] **Step 6:** Commit: "The new bomb: bigger body, rope fuse, gloss and shadow; the flame drawn above the arrow".

### Task 3: The smaller sizes and the unlit emoji-screen fuse

**Files:**
- Modify: `public/app/style.css:296`, `:462`, `:733` to `:737`, `:1443`
- Modify: `public/app/render-lobby.js:53`
- Test: `tests/client/render-lobby.test.ts`, new `tests/client/bomb-sizes.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - In `render-lobby.test.ts`: `"the emoji page's bomb is unlit"`. The emoji page's markup has `data-bomb` and no `flame`.
  - In `bomb-sizes.test.ts`, read `style.css` and assert:
    - `.ring`'s `--bomb-size` is `20cqw`;
    - `:is(.p-ring, .p-finale) .circle` is `31cqh` and `:is(.p-ring, .p-finale) .circle:has(.seat.small)` is `28cqh`;
    - `.arena .circle` and `.arena .circle:has(.seat.small)` are both `32cqh`;
    - `.r-finale .circle` and `.r-finale .circle:has(.seat.small)` are both `32cqh`.
- [ ] **Step 2:** Run both test files. Expected: FAIL.
- [ ] **Step 3:** Set the values above. In `render-lobby.js:53`, pass `lit: false`. Rewrite the comment above the projector's rule (`:733`): 31% with one ring, 28% with two, so the flame and arrow clear the inner ring.
- [ ] **Step 4:** Run both test files. Expected: PASS.
- [ ] **Step 5:** Commit: "Smaller bomb with two rings and on the emoji page; the emoji page's fuse unlit".

### Task 4: Smaller three-letter tiles on the laptop

**Files:**
- Modify: `public/app/render-projector.js:167` (`onBomb`)
- Modify: `public/app/style.css:486` to `:497`
- Test: `tests/client/render-projector.test.ts`, `tests/client/bomb-sizes.test.ts`

**Interfaces:**
- Produces: `onBomb(view)` writes `<div class="p-prompt long">` when the prompt has 3 letters or more, and `<div class="p-prompt">` otherwise. The laptop uses the same function (`render-player.js:149`).

- [ ] **Step 1: Write the failing tests.**
  - `render-projector.test.ts`: `"three letters or more mark the prompt as long"`. `onBomb` with `{ text: "rea", type: "contains" }` contains `class="p-prompt long"`, with `"es"` contains `class="p-prompt"` and no `long`, and with `"ing"` contains `long`.
  - `bomb-sizes.test.ts`: the laptop's long sizes, all smaller than the normal ones for the same case. `.circle.compact .p-prompt.long` is `24cqw` (normal 27). With two rings it is `19.6cqw` (normal 22). With the countdown it is `19.1cqw` (normal 21.5). With two rings and the countdown it is `17.8cqw` (normal 20). These are the same 24/27 share in every case.
- [ ] **Step 2:** Run both. Expected: FAIL.
- [ ] **Step 3:** Add the class in `onBomb`, and add the four `.long` rules after each normal rule they shrink. The selectors must be at least as specific as the normal ones.
- [ ] **Step 4:** Run both. Expected: PASS. Then run `npm test`: every test that pins `class="p-prompt"` for a three-letter prompt is updated first.
- [ ] **Step 5: Measure the projector.** Take a 1920 × 1080 projector shot with a three-letter prompt and the arrow pointing sideways (left and right seats), with one ring and with two (Task 6's script). If the tiles hide the back of the arrow, add the same 24/27 share for `.p-prompt.long` on the projector (`25cqw` becomes `22.2cqw`, `23cqw` becomes `20.4cqw`) with tests as above. If the whole arrow shows, the projector stays as it is. Say which in the commit.
- [ ] **Step 6:** Commit: "Three-letter prompts a little smaller on the laptop, so the whole arrow shows".

### Task 5: The finale rope's dark edge

**Files:**
- Modify: `public/app/style.css:1340`
- Test: `tests/client/bomb-sizes.test.ts` (or the finale's existing CSS test if there is one)

- [ ] **Step 1:** Test `"the finale rope has the fuse's dark edge"`: the rule `.finale .fuse .edge` has `stroke: var(--tile-ink)`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Change `var(--tile-edge)` to `var(--tile-ink)` there.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Commit: "The finale rope gets the new fuse's dark edge".

### Task 6: Look at every screen, and fix what the look shows

**Files:**
- Create: `/tmp/claude-0/s/654428964814/scratchpad/pr1-shots.ts` (throwaway, not committed), built from `scripts/screenshots.ts`'s helpers (dev server, computer players, `newPage`, `ctl.settings({ theme })`)

- [ ] **Step 1:** Take these shots, at deviceScaleFactor 1 for checking and 2 for the ones that go to Roy:
  - the join page (1366 × 641);
  - the emoji page (1366 × 641), with the chosen emoji up and to the right;
  - the lobby's Start bomb (1920 × 1080 and 1366 × 641);
  - a game with 12 and 30 students on the projector and a laptop: hidden fuse with the flame frozen at its biggest (`.bomb-grow { animation: none; transform: scale(1.45); } .bomb-flame { animation: none; }`), a three-letter prompt with the arrow left and right, and a visible timer with two rings;
  - the explosion at 100 ms and 600 ms, with and without reduced motion;
  - the finale lap and the winner screen with 12 and 30 students;
  - the 12-student game in Enamel and Night fuse.
- [ ] **Step 2:** Look at each shot for: the gap between the ball and the arrow's base; the tiles touching the cap; the flame clear of the inner ring's words (two rings); the countdown number on the dark body (two rings); the shadow clear of the spotlight word under the bomb; and the arrow over the bare fuse end on the emoji page.
- [ ] **Step 3:** Fix anything wrong with a value change and a test where one pins it (for example the two-ring countdown rules at `style.css:496`, `:497`, `:756` to `:758`). Commit each fix with its reason.
- [ ] **Step 4:** Run `npm test`, `npx tsc -p tsconfig.json` and `npm run test:e2e`. Expected: all pass.

### Task 7: The pull request

- [ ] **Step 1:** Push `polish-1-bomb` and open a pull request into `polish`: "Polish 1: the new bomb". The description lists what changed and what to try on the preview: a game with the demo, the emoji page, an explosion, the finale and the lobby. End it with the attribution lines.
- [ ] **Step 2:** Send Roy the key screenshots (the game on the projector and a laptop, the emoji page, the explosion, the finale, the three themes) and the preview address.
