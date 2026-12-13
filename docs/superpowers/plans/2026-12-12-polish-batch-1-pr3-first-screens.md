# Polish batch 1, pull request 3: the first screens and the logo. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The students' and teachers' first screens become layout "B3-3" (one drawing: bomb, rope, name, one flame), the logo becomes version 2 everywhere, and the small first-screen fixes go in (cursor, caret, mistyped code, Try the demo, lift, rising tiles, no translation, dark scheme).

**Architecture:** `logo.js` gets the v2 drawing and exports its marks so the first-screen drawing can reuse them with a longer rope. `join-form.js` gets `firstScreen(note)`: the bomb (drawn `bare`, with no fuse or flame of its own) and an SVG overlay in the logo's units share one box sized from one CSS length (`--draw`), so the rope always meets the cap. The sentence flows in that box, padded to the "w". Pure helpers decide the focus moves; `player-page.js` and `host-page.js` wire them.

**Tech Stack:** plain ES modules in `public/`, node:test via tsx, Playwright e2e.

**Spec:** `docs/polish/handover-polish-batch-1.md` (pull request 3), with `docs/polish/first-screen.md` (1 to 6), `docs/polish/logo.md` (version 2) and `docs/polish/handover-polish.md` ("Ease of use", 2; "The first-screen drawing"). Where `logo.md` and the older B3-3 notes disagree, `logo.md` is right.

## Global Constraints
- Colours only from theme names in `themes.css` (no hex in renderers), except the `theme-color` meta, which must be a literal colour (a copy of each theme's `--stage`, checked by a test).
- `bomb.js` stays self-contained; no `.bomb…` rules or `@keyframes bomb-` in `style.css` (`tests/client/bomb.test.ts`).
- Renderers are pure and escape all text; only `*-page.js` files touch the DOM.
- Reduced motion: caret still, flame still, tiles shown raised with no rise, no lift change needed (hover only).
- Check at 1366 × 641, 1366 × 768, 1366 × 620 and 1920 × 1080: nothing overlaps, nothing scrolls on the join page.
- Texts, verbatim: "Type a [word] with the bomb's letters in it, before it explodes."; "No game with that code. Check the big screen"; "This game has ended. Ask your teacher for a new code" (after joining, unchanged); the teachers' lines unchanged.

## Review Focus
1. A narrow window (900–1100 px wide) or a short one (620 px): the drawing must shrink with the column and not overlap the card. Pinned by the e2e "fits" checks at 1093 × 641 and 1366 × 620.
2. A code that was already 4 letters (reload, link) and is edited back to 4: the cursor must not jump to the name. Pinned by `movesToName` tests.
3. The error under Join after a wrong code must clear on any edit of the code or the name, but a kicked message (KICKED_TEXT) shown before joining is cleared the same way, which is fine. Pinned by e2e.
4. The host page's `#join-line` text changes card by card without redrawing the sentence (the tiles must not rise again). Pinned by e2e (the sentence node stays the same node).
5. Screen readers: the tiled word reads as "word", the bomb's "OR" is not read inside the heading. Pinned by join-form tests.

---

### Task 1: The logo, version 2

**Files:** Modify `public/app/logo.js`, `tests/client/logo.test.ts`, `docs/superpowers/specs/2026-11-27-look-and-moments-design.md` (section 4.3).

**Interfaces — Produces:**
- `export const LOGO_ROPE_LEAD = "M10 14.5"` and `export function logoMarks(lead = LOGO_ROPE_LEAD): string` — the rope (path `${lead} C150 17.8 330 18.3 438 16 C450 15.7 458 10.5 464 2.5`, edge `--tile-ink` 15.5, core `--tile` 8.2, round caps, drawn first), the name (unchanged `<text>`), and the flame: `<g transform="translate(468 9) scale(3.25)"><g class="logo-flame"><path transform="translate(0 -3)" d=FLAME_OUT …/><path transform="translate(0 -3)" d=FLAME_IN …/></g></g>` with the bomb's two flame paths (outer fill `--lives`, stroke `--spark`, width 1.5, round join; inner fill `--spark`). The inner group's origin is the flame's base, so a flicker can turn about it.
- `renderLogo(size)` unchanged in name and classes; viewBox `0 -76 498 94`.

- [ ] Step 1: Rewrite the geometry test: the new rope path, widths 15.5 and 8.2, `stroke-linecap="round"`, viewBox `0 -76 498 94`, `translate(468 9) scale(3.25)`, `translate(0 -3)`, the bomb's flame paths (`M0 3C-7 3-9-4-6-10C-4-14-1-16-1-24C4-19 9-13 8-5C7 0 4 3 0 3Z`, `M0 2C-4 2-5-3-3-7C-2-10 0-11 0-15C3-11 5-7 4-3C4 0 2 2 0 2Z`), colours `--names --tile-ink --tile --lives --spark` and no `--tile-edge`; the old fuse path absent; the rope comes before the `<text>`; `logoMarks("M-1 -1 C0 0 0 0 10 14.5")` starts the rope there. Add: the flame paths are the same strings as in `bomb.js` (read the file, so a new bomb flame shows up as a failing test).
- [ ] Step 2: `npm test` → the logo tests fail.
- [ ] Step 3: Implement in `logo.js`, header comment updated (values from `docs/polish/logo.md`).
- [ ] Step 4: `npm test` → pass. Update section 4.3 of the look-and-moments spec with the new values and a line that it was replaced on 12 December 2026 by `docs/polish/logo.md`.
- [ ] Step 5: Commit "The logo, version 2: the rope and the game's own flame".

### Task 2: The one drawing on the first screens

**Files:** Modify `public/app/bomb.js` (a `bare` state flag), `public/app/join-form.js`, `public/index.html`, `public/host.html`, `public/app/player-page.js`, `public/app/host-page.js`, `public/app/style.css`; tests `tests/client/bomb.test.ts`, `tests/client/join-form.test.ts`, `tests/e2e/game.e2e.ts`, `tests/e2e/teacher.e2e.ts`.

**Interfaces:**
- Consumes: `logoMarks(lead)` from Task 1.
- Produces: `BombState.bare?: boolean` (no fuse and no flame drawn); `export function firstScreen(note?: string): string` in `join-form.js`; the host page's teachers' line keeps the id `join-line`.

Geometry, in the logo's units (name at 0, baseline 0): the bomb's box is 414.6 square, placed so the bomb's cap point (`FUSE_START`, (94.65, 25.35) of its 120 box) is the rope's start (−69.6, −4.3): left −396.6, top −91.9. The drawing's box is x −396.6 … 498 (width 894.6), y −91.9 … 322.7. The sentence's left edge is the "w" (x = 2), its top 0.33 of the bomb's height down. `firstScreen` writes these as unitless ratios of the bomb size in an inline style, so the CSS holds no copy: `--first-w` (894.6/414.6), `--first-x` (398.6/414.6), `--first-y` (0.33).

- [ ] Step 1: Tests. `bomb.test.ts`: `bare: true` draws no `bomb-fuse` and no `bomb-flame`, and the face still holds `inner`. `join-form.test.ts` (replace the CONTAINS test): `firstScreen()` has no `p-ask` and no "CONTAINS"; has the bomb with `tiles("OR")` in `.p-prompt`; the bomb's wrapper is `aria-hidden="true"`; an `<h1>` holding an svg with `role="img" aria-label="Wordfire"` whose rope starts `M-69.6 -4.3 C-56 -18 -20 14.3 10 14.5`; the svg's viewBox is `-396.6 -91.9 894.6 414.6`; the sentence text (tags stripped) is exactly "Type a word with the bomb's letters in it, before it explodes."; the tiles sit in a span with `role="img" aria-label="word"` and the "o" and "r" are `tile matched`; no `id="join-line"` without a note; `firstScreen("<b>")` gives `<p id="join-line" class="first-note">&lt;b&gt;</p>`. `joinExample()` (the control page's) keeps its test.
- [ ] Step 2: `npm test` → those fail.
- [ ] Step 3: `bare` in `renderBomb`; `firstScreen` in `join-form.js`.
- [ ] Step 4: `npm test` → pass.
- [ ] Step 5: Pages. `index.html` and `host.html`: `.join-show` holds `<div id="first"></div>` only (the old `#joinlogo`, `#joinbomb` and line go). `player-page.js`: `$("first").innerHTML = firstScreen()`. `host-page.js`: `firstScreen(LEFT_LINE)`, `render()` keeps setting `#join-line`'s text. CSS: `.first` (position relative, width `calc(var(--draw) * var(--first-w))`, min-height `var(--draw)`, padding-top `calc(var(--draw) * var(--first-y))`, padding-left `calc(var(--draw) * var(--first-x))`, left-aligned text); `--draw: clamp(150px, min(33.4vh, 18.7vw), 256px)` (stacked under 900 px: `min(33.4vh, (100vw - 32px) / 2.16, 256px)`); the bomb box and the h1 absolute at 0,0 (bomb `--bomb-size: var(--draw)`, h1 full width, height `var(--draw)`, svg filling it); `.first .p-prompt { font-size: 22cqw }`; the sentence `font-size: calc(var(--draw) * 24 / 256)`, `line-height: calc(var(--draw) * 36 / 256)`; the tiles inline with negative block margins so the line keeps its height; the note `font-size: 0.8em` of the sentence, line-height 1.45, colour `color-mix(in srgb, var(--names) 82%, var(--stage))`, `margin-top: 0.7em`; `.first .logo-flame { transform-box: view-box; transform-origin: 0 0; }` flickering with `@keyframes logo-flicker` (the bomb's flicker values) at 0.9 s under no-preference only. Remove the dead `.joinlogo`, `.joinbomb`, `.join-word`, `.join-line` rules if nothing else uses them (control.html still does: keep what it uses).
- [ ] Step 6: e2e. Join page test: at 1366 × 768 the sentence's left edge is within 3 px of the "w" (the `<text>`'s left), the rope's start is within 3 px of the bomb's cap, the drawing does not overlap `.join-card`, and nothing scrolls at 1366 × 768, 1366 × 620 and 1093 × 641. Teacher test: `#join-line` texts as before; the sentence node is the same node after switching cards. Update `teacher.e2e.ts:166` (`.join-line` → `#join-line`).
- [ ] Step 7: `npm run test:e2e` → pass; look at screenshots at 1366 × 641 and 1920 × 1080, both pages.
- [ ] Step 8: Commit "The first screens: the bomb beside the name, one rope, one flame".

### Task 3: The cursor and the caret

**Files:** `public/app/join-form.js`, `public/app/player-page.js`, `public/app/style.css`; tests `tests/client/join-form.test.ts`, `tests/e2e/game.e2e.ts`.

**Interfaces — Produces:** `export function firstFocus(code: string): "code" | "nick"` ("nick" when `cleanCode(code)` has 4 letters); `export function movesToName(before: string, after: string): boolean` (true only when `before` had fewer than 4 letters and `after` has 4).

- [ ] Step 1: Tests: `firstFocus("")` code, `firstFocus("XAV")` code, `firstFocus("xavu")` nick; `movesToName("XAV","XAVU")` true, `("XAVU","XAVU")` false, `("","XAVU")` true (a paste), `("XAVU","XAV")` false.
- [ ] Step 2: `npm test` → fail. Step 3: implement. Step 4: pass.
- [ ] Step 5: Wire: on load focus `#code` or `#nick` per `firstFocus(start.code)` (and repaint the slots); in the code box's input handler, remember the value before and move to `#nick` when `movesToName`; the paste handler does the same. CSS: `.slot.next::after` blinks (`@keyframes caret-blink`, 1.2 s, `step-end`, opacity 1 for the first half, 0 for the second) under no-preference only.
- [ ] Step 6: e2e: a fresh join page has the focus in `#code` and one `.slot.next`; four typed letters move the focus to `#nick`; `/?code=ABCD` opens with the focus in `#nick`. The existing paste test still passes (it re-selects the code box).
- [ ] Step 7: Commit "The cursor starts in the room code and moves on after the fourth letter".

### Task 4: A mistyped code says what is wrong

**Files:** `public/app/session.js`, `public/app/render-player.js`, `public/app/player-page.js`; tests `tests/client/session.test.ts`, `tests/client/render-player.test.ts` (if it pins the text), `tests/e2e/game.e2e.ts`.

**Interfaces — Produces:** `terminalError(reason: string, joined = true): string | null` — `no-room` before joining is not terminal (null); `REASONS["no-room"]` = "No game with that code. Check the big screen".

- [ ] Step 1: Tests: `terminalError("no-room")` and `terminalError("no-room", true)` → "This game has ended"; `terminalError("no-room", false)` → null; `terminalError("kicked", false)` unchanged; `reasonText("no-room")` → the new text.
- [ ] Step 2: fail. Step 3: implement; `player-page.js` passes `joined`; the code and name boxes' `input` clears `#joinerror`. Step 4: pass.
- [ ] Step 5: e2e: code "ZZZQ" + a name → Join → "No game with that code. Check the big screen"; typing in the code box empties it.
- [ ] Step 6: Commit "A mistyped code says: No game with that code".

### Task 5: Try the demo, the lift, the rising tiles

**Files:** `public/app/style.css`; test `tests/client/first-screen-look.test.ts` (new, reads style.css like `word-box-look.test.ts`).

- [ ] Step 1: Tests: `.choice-link` has `width: auto`, `margin: 0`, `border-radius: 4px`, `box-shadow: none`, and a `.choice-link:active:not(:disabled)` rule with `box-shadow: none`; inside `@media (hover: hover) and (pointer: fine)` the Join and Create buttons get `transition: transform 150ms ease-out` and `translateY(-3px)` on `:hover:not(:active)`; inside `@media (prefers-reduced-motion: no-preference)` `.first-line .tile.matched` animates `tile-rise 420ms cubic-bezier(0.34, 1.56, 0.64, 1) both` with delay 600ms, the second 720ms, and `@keyframes tile-rise` starts flat in `--tile`; the caret blink is inside no-preference.
- [ ] Step 2: fail. Step 3: CSS (values from the brief; selector `.first-line` in place of `.join-line`; the lift on `:is(#join #joinbtn, .hostpage .spark-button)`). Step 4: pass.
- [ ] Step 5: e2e (teacher): on the welcome card `#welcome-demo`'s left edge equals the "How a lesson works" summary's left edge within 2 px, and its width is less than half the card's.
- [ ] Step 6: Commit "Try the demo looks like a link; Join and Create lift; the o and r rise once".

### Task 6: No translation, a dark scheme, the theme colour

**Files:** `public/index.html`, `host.html`, `control.html`, `teachers.html`, `public/app/style.css` (`:root { color-scheme: dark; }`), `public/app/theme.js`, `host-page.js`, `player-page.js`, `panel-page.js`; tests `tests/client/pages-head.test.ts` (new), `tests/client/theme.test.ts`.

**Interfaces — Produces:** `export const THEME_STAGE: Record<string, string>` in `theme.js` (each theme's `--stage`), `export function stageColour(theme: string): string`.

- [ ] Step 1: Tests: each of the four pages has `<html lang="en" translate="no"`, `<meta name="google" content="notranslate">`, `<meta name="color-scheme" content="dark">` and `<meta name="theme-color" content="#182238">`; `style.css` has `color-scheme: dark` on `:root`; `THEME_STAGE` matches each theme block's `--stage` in `themes.css`; `stageColour("nope")` is Workshop's.
- [ ] Step 2: fail. Step 3: implement; the three pages that set `data-theme` also set the theme-color meta's content. Step 4: pass.
- [ ] Step 5: Commit "The pages are not translated and draw the browser's parts dark".

## Closing checks
- `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`: all pass.
- Screenshots at 1366 × 641 and 1920 × 1080 of the join page, the host welcome and Create cards, the lobby (logo), a laptop game header (logo small), the control page; and the join page under reduced motion. Check the tick box and the dropdown under the dark scheme.
- `scripts/screenshots.ts`: still runs its first-screen shots (selectors updated if it used the old ids).
