# Polish batch 1, pull request 2: the word box. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In a room that deals "contains" alone, "CONTAINS" leaves the bomb. The rule is written in every word box ("A word with PAN…"). The hint text is light cream. "You're back!" stops covering whose turn it is. The ghost outline stops crossing "Room". A letter typed anywhere goes into the word box.

**Architecture:** The views carry one new yes-or-no flag, `containsOnly`, worked out from the room's Prompt types setting. `onBomb` leaves the label out when the flag is set. The laptop's renderer writes the rule from `prompt.type` into the box's placeholder. The other three items are CSS, plus one zero-height element moved in the renderer and one small pure module (`type-anywhere.js`) that `player-page.js` uses.

**Tech Stack:** TypeScript engine (`src/engine/views.ts`), plain ES modules in `public/app/`, node:test via tsx, Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-12-polish-batch-1-design.md` (approach 1, and "Letters typed anywhere"). The values come from `docs/polish/handover-polish-batch-1.md` (pull request 2), `docs/polish/bomb-changes.md` (change 3) and `docs/polish/handover-polish.md` ("The playing screens" 1 to 4, "Ease of use" 3).

## Global Constraints
- Work on branch `polish-2-word-box`, made from `polish-1-bomb`, and open the pull request into `polish`. Nothing goes to `main`.
- Design work never changes game logic. `containsOnly` is read-only information in the views. Nothing about dealing or checking changes.
- The projector never shows scores, ghost points, tokens or the passcode. The new flag carries no player data.
- Student input is untrusted: the prompt text in the placeholder is escaped (`esc` from `public/app/escape.js`).
- Wording (exact): `A word with PAN…`, `A word that starts with ES…`, `A word that ends with ING…`. The letters are uppercase, and the "…" is one character (U+2026). With silent answers off, the waiting box still says `Wait for your turn`.
- Hint colour: `color-mix(in srgb, var(--names) 72%, transparent)`. In the ghost box: `var(--ghost)`.
- Leave the label element out entirely; don't leave an empty label. The lobby's "CLICK TO" and "WAITING FOR 2" labels stay.
- The join page's example bomb ("CONTAINS" / "OR") is pull request 3. It is not touched here.
- Letters typed anywhere: plain letters only (`/^\p{L}$/u`, no Ctrl, Alt or Meta, not during composition), only where `#word` exists, and never while another text field, a select or a button has the keyboard.
- Before the pull request: `npm test`, `npx tsc -p tsconfig.json` and `npm run test:e2e` all pass. Screens checked at 1366 × 641 and 1920 × 1080, with and without reduced motion.

## Review Focus
1. **The countdown with no label:** on the laptop and the projector, with a visible timer, the stack (tiles and number) without the label still keeps the number on the dark body and the tiles clear of the arrow.
2. **The comeback after a page redraw:** "You're back!" now sits in a different place among `<main>`'s children, and `replaceAround` keeps only the word box. The moment must keep running (negative delay) and not jump.
3. **Typing anywhere and the "You're out!" Enter rule:** a letter while "You're out!" shows must not skip it or send anything. Enter and Space on a focused button must still work.
4. **A room that deals "starts with" only:** the label shows ("STARTS WITH"), and the box says "A word that starts with …".
5. **A long rule in a narrow box:** "A word that starts with ING…" in the 1366 × 641 window, with hearts in the box and as a ghost (64 px of left padding), must fit without being cut.

---

### Task 1: `containsOnly` in the views; "CONTAINS" leaves the bomb

**Files:**
- Modify: `src/engine/views.ts` (`ProjectorView`, `projectorView`)
- Modify: `public/app/render-projector.js` (`onBomb`)
- Modify: `tests/e2e/game.e2e.ts` (`projectorPrompt`: no label means "contains")
- Test: `tests/engine/views.test.ts`, `tests/client/render-projector.test.ts`, `tests/client/render-player.test.ts`

**Interfaces:**
- Produces: `ProjectorView.containsOnly: boolean`. It is true exactly when `settings.promptTypes` is a non-empty list of "contains" only. It's present in every phase and inherited by `PlayerView` and `ControlView`.
- Produces: `onBomb(view)` leaves out `<div class="p-ask">` when `view.containsOnly === true` and `view.prompt.type === "contains"`.

- [ ] **Step 1: Write the failing tests**
  - views: `"containsOnly is true only when the room deals contains alone (polish batch 1)"`. The default settings → `projectorView(room).containsOnly === true` and `playerView(...).containsOnly === true`. With `promptTypes: ["contains", "starts"]` → false. With `["starts"]` → false.
  - render-projector: `"onBomb leaves out the label in a contains-only room, and keeps it otherwise"`. With `{ prompt: { text: "ing", type: "contains" }, containsOnly: true }` there's no `p-ask`, and the tiles are there. With `containsOnly: false` there's "CONTAINS". With `{ type: "starts", containsOnly: false }` there's "STARTS WITH".
  - Update the existing pins (`render-player.test.ts:70`, `:242`, `render-projector.test.ts:166`) so their views say `containsOnly: false`, so they still pin the label in mixed rooms.
- [ ] **Step 2: Run them and watch the new ones fail.** `npm test -- tests/engine/views.test.ts tests/client/render-projector.test.ts`. Expected: FAIL on `containsOnly` (undefined) and on the label still present.
- [ ] **Step 3: Implement.** Add `containsOnly` to `ProjectorView` with a doc comment, and compute it in `projectorView`. In `onBomb`, build the label only when it's needed. Change `projectorPrompt` in the e2e test to wait for `.p-prompt` and read `.p-ask` only if it exists (none → "contains").
- [ ] **Step 4: Run them and watch them pass**, then run `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** `"CONTAINS" leaves the bomb in a room that deals contains alone`.

### Task 2: The rule in every word box; the light cream hint

**Files:**
- Modify: `public/app/render-player.js` (new `ruleHint(prompt)`, and the turn, waiting and ghost placeholders)
- Modify: `public/app/style.css` (`#word::placeholder` at line 392, `.wordbox.ghost-box #word::placeholder` at line 1772)
- Modify: `tests/e2e/game.e2e.ts:813` (the ghost placeholder now says the rule)
- Test: `tests/client/render-player.test.ts`, new `tests/client/word-box-look.test.ts`

**Interfaces:**
- Produces: `export function ruleHint(prompt)`, which returns `string | null`. "contains" → `A word with ${T}…`, "starts" → `A word that starts with ${T}…`, "ends" → `A word that ends with ${T}…`, where `T` is the escaped, uppercased text. Anything else, or no prompt, → null.

- [ ] **Step 1: Write the failing tests**
  - `"ruleHint writes the rule for each kind of prompt, escaped"`: the three wordings exactly, `null` for no prompt, an empty text or an unknown type, and `<b>` in the text comes back escaped.
  - `"every word box says the rule: on the turn, waiting with silent answers on, and as a ghost"`: the placeholder is `A word with AN…` in all three. Waiting with silent answers off: `Wait for your turn`.
  - Update `render-player.test.ts:375`, `:677` and `:822` to the new placeholders. Keep a case with `prompt: null` that still falls back to `type a word...`, `Answer silently...` and `Ghost answer…`.
  - word-box-look: `"the hint is light cream, and full lilac in the ghost box"`. `#word::placeholder` color is `color-mix(in srgb, var(--names) 72%, transparent)`; the ghost box's is `var(--ghost)`. Use the `value(sel, prop)` helper pattern from `tests/client/bomb-sizes.test.ts`.
- [ ] **Step 2: Run them and watch them fail.** `npm test -- tests/client/render-player.test.ts tests/client/word-box-look.test.ts`. Expected: FAIL (`ruleHint` not exported, old placeholders, old colour).
- [ ] **Step 3: Implement** `ruleHint` and use it: turn `ruleHint(prompt) ?? "type a word..."`; waiting `me.canAnswerSilently ? ruleHint(view.prompt) ?? "Answer silently..." : "Wait for your turn"`; ghost `ruleHint(prompt) ?? "Ghost answer…"`. Change the two CSS colours. In the e2e test at `:813`, expect `/^A word (with|that starts with|that ends with) [A-Z]+…$/`.
- [ ] **Step 4: Run them and watch them pass**, then run `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** `The rule in every word box, and a clearer hint`.

### Task 3: "You're back!" above the status line; the ghost outline clear of the top bar

**Files:**
- Modify: `public/app/render-player.js` (move `comebackMoment(cb)` to just before `<div class="status">` on the turn and waiting screens)
- Modify: `public/app/style.css` (`.comeback-moment`, `.ghost-look > .ghost-outline`)
- Test: `tests/client/render-player.test.ts`, `tests/client/word-box-look.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `.comeback-moment` is a zero-height item in `<main>`'s column, directly before `.status`. `.back-msg` sits on its bottom edge, so the message's foot is just above the status line in every window.

- [ ] **Step 1: Write the failing tests**
  - `"You're back! comes just before the status line, on the turn and waiting screens"`: in the HTML, `comeback-moment` comes before `class="status"` and directly after the arena.
  - word-box-look: `"the comeback moment is placed in the flow, not a fixed distance from the bottom"`. `.comeback-moment` has `position: relative` and no `bottom: 160px`.
  - word-box-look: `"the ghost outline's corners stay clear of the top bar in narrow windows"`. The outline's `border-radius` is `min(30vw, 44vh, calc(1.2 * max(8px, (100vw - 1100px) / 2 + 8px) + 30px)) min(30vw, 44vh, calc(1.2 * max(8px, (100vw - 1100px) / 2 + 8px) + 30px)) 0 0`. The third term keeps the curve, at the room code's depth (about 20 px below the line), outside the 1100 px column's corner. Worked out from the room code's gap to the outline: 141 px at 1366 wide, 98 px at 1280, 418 px at 1920, where the cap doesn't bite. Store it in one custom property `--ghost-corner` so both corners use it.
- [ ] **Step 2: Run them and watch them fail.** Expected: FAIL (order, CSS values).
- [ ] **Step 3: Implement.** Move the call. Change the CSS to `.comeback-moment { position: relative; flex: none; width: 100%; height: 0; z-index: 5; pointer-events: none; }`, with `.back-msg` keeping `bottom: 0` (plus a 4 px lift) and the burst relative to it. On `.ghost-outline`, set `--ghost-corner: min(…)` and `border-radius: var(--ghost-corner) var(--ghost-corner) 0 0`.
- [ ] **Step 4: Run them and watch them pass**, then run `npm test`. Expected: all pass.
- [ ] **Step 5: Screenshot check** (scratch script) at 1366 × 641, 1280 × 720 and 1920 × 1080: the ghost screen and a comeback at about 1.9 s. Expected: the outline doesn't touch "Room …", the logo or the Ghost points box, and "You're back!" sits above "…'s turn" without covering it.
- [ ] **Step 6: Commit** `You're back! no longer covers whose turn it is; the ghost outline clears Room`.

### Task 4: Letters typed anywhere go into the word box

**Files:**
- Create: `public/app/type-anywhere.js`
- Modify: `public/app/player-page.js` (one `keydown` listener on `document`)
- Test: new `tests/client/type-anywhere.test.ts`, and `tests/e2e/game.e2e.ts` (one test)

**Interfaces:**
- Produces: `export function takesLetter(key, mods, active)`, which returns a boolean. `key` is `KeyboardEvent.key`; `mods` is `{ ctrlKey, altKey, metaKey, isComposing }`; `active` is `{ tag, id, type } | null`, describing `document.activeElement`. It's true only for a single letter (`/^\p{L}$/u`), with no modifier, not composing, and when the active element is not `#word` and is not an INPUT, TEXTAREA, SELECT or BUTTON and not contenteditable (`active.editable`).
- Wiring: when `takesLetter` is true and `#word` exists, move the cursor to the end of the box and focus it **without** `preventDefault`, so the browser types the letter into the box itself. Accents and the box's own input handling then work as normal.

- [ ] **Step 1: Write the failing unit tests**
  - `"a plain letter typed on the page goes to the word box"`: `takesLetter("a", none, { tag: "BODY" })`, `"Ø"` and `"é"` are all true.
  - `"keys that aren't plain letters are left alone"`: `"1"`, `" "`, `"Enter"`, `"Tab"`, `"Dead"` and `"ab"` are false; `"a"` with Ctrl, Alt or Meta held is false; `"a"` while composing is false.
  - `"never while another field or a button has the keyboard"`: active `#word`, `INPUT#nick`, `TEXTAREA`, `SELECT`, `BUTTON` and `{ editable: true }` are all false.
- [ ] **Step 2: Run it and watch it fail.** `npm test -- tests/client/type-anywhere.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `type-anywhere.js`, then wire it into `player-page.js` next to the "You're out!" Enter listener. Skip it while `knockout.outShown()` (the "You're out!" screen has no box to type in; keep its own rule).
- [ ] **Step 4: Write the e2e test** `"a letter typed after the word box lost the cursor still goes into the box"`: a student on their turn, `#word` blurred (`document.activeElement.blur()`), types "ab" with `page.keyboard.type`. The box's value is "ab" and it has focus. Run `npm run test:e2e -- --test-name-pattern "lost the cursor"` and watch it pass. Before wiring, check it fails by stashing the `player-page.js` change, and record that run.
- [ ] **Step 5: Run `npm test`.** Expected: all pass.
- [ ] **Step 6: Commit** `A letter typed anywhere goes into the word box`.

### Task 5: Check every screen, then the pull request

- [ ] **Step 1:** `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`. Expected: all pass.
- [ ] **Step 2:** Screenshots (scratch script, not committed) at 1366 × 641 and 1920 × 1080: the turn, waiting and ghost boxes in a contains-only room and a mixed room; the projector in both; the countdown with no label, on the laptop and the projector, with one ring and two; the comeback; and the ghost screen also at 1280 × 720; with reduced motion for the comeback. Check each Review Focus line.
- [ ] **Step 3:** Push `polish-2-word-box` and open a pull request into `polish`: "Polish 2: the word box". Its description lists what changed, what was checked, the screenshots for Roy to look at ("You're back!" and the ghost outline weren't drawn as mockups) and the preview address.
