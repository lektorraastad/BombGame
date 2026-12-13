# Wordfire – animation improvements (from the animation audit, 11 December 2026)

Claude Code audited the game's animations on 11 December 2026. Roy pasted the result into the Project chat the same day, where Claude checked it against the code and added to it. Lines marked **Chat review** are from that check. Everything else is the audit as Claude Code wrote it.

**Not handed over yet.** Claude Code: build nothing here until Roy asks for it.

Eleven small pieces of animation work: six fixes to animations that already exist, four new small movements Roy asked for, and one thing to check. Each one stands alone and can be built by itself. Nothing here changes the game's rules, the server or the word lists.

- **Audited at:** commit `383ac45` (the live site on 11 December 2026). File and line numbers are from that commit; check them again before building.
- **How it was checked:** all the motion code was read, and fixes 1 and 2 were measured in a real browser against the local game with the demo's computer players.
- **Chat review:** every file and line reference below was looked up at `383ac45` and is right. One statement about how the game behaves was wrong and is corrected in item 9. Nothing was measured in the chat; item 11 comes from reading the code only.
- **How to build:** the usual way. A short design Roy approves, a plan, test-first, a deploy preview for Roy to try, and no deploys on lesson days.

## For Roy: the list in plain words

| # | What | What the class or teacher notices | Size |
|---|---|---|---|
| 1 | The last heart's heartbeat | On a laptop the last heart twitches instead of beating calmly | Small |
| 2 | The Start bomb | The bomb stops flickering while students join and you point at it | Small |
| 3 | The finale's place tiles | The 1, 2, 3 tiles pop in from small and faded, not from nothing | Small |
| 4 | The "your turn" glow | Nothing visible; lighter work for slow laptops | Small |
| 5 | The "You're out" glow and the flying word | Almost nothing visible; lighter work for slow laptops | Medium |
| 6 | Named timing curves | Nothing visible; easier to tune later | Small |
| 7 | The first arrow of a game | The arrow swings in to show who starts | Small |
| 8 | The emoji picker | An emoji grows a little when a student points at it | Small |
| 9 | The example words (up to 20 students) | They fade out after 4 seconds instead of vanishing | Small |
| 10 | The ⚙ More settings panel | It slides in from the right | Small |
| 11 | Rename and Kick in the control panel (to check) | The two buttons may blink under a still mouse during a game | Small |

**Suggested order:** 1 and 2 first (real glitches, measured), with the check in 11. Then 7, 8, 9 and 10 (the ones Roy will see). Then 3. Leave 4, 5 and 6 until there is another reason to touch that code, or until a classroom shows lag.

**One rule has changed.** `docs/design-principles.md`, section 6, says "Nothing else moves, and nothing new moves on the playing, ghost or out screens." Roy removed that rule on 11 December 2026. Replace the sentence with his wording: "The bomb should be the main focus." Don't list the new movements there. Make the change with the first item from this doc that gets built, whichever it is.

**Chat review:** the Project doc `design-principles.md` was changed on 11 December 2026 and now has Roy's wording.

## Roy's answers (11 December 2026)
- **Item 11:** Roy has not seen Rename and Kick blink or disappear during a game. So it stays a check, done when items 1 and 2 are built, and it is fixed only if the check shows a blink.
- **Item 9 with two rings:** Claude asked Roy whether the fade should also cover two rings, and Roy said yes. The question rested on a wrong statement, so there is nothing to add: with more than 20 students the words don't vanish after 4 seconds at all (see item 9). Item 9 stays as the audit wrote it, for one ring.

## For the builder: how motion works in this code
Read this before any item.

- **The pages redraw their HTML.** The projector (`public/app/host-page.js`) and the laptop (`public/app/player-page.js`) replace the page's HTML on every view from the server, and about every 100 ms while `motion.busy()` is true. A new element starts any CSS animation from the beginning and loses `:hover` until the mouse moves.
- **The convention for a timed animation:** `public/app/motion.js` remembers when it started, the renderer writes the time already gone as an inline negative `animation-delay` (helper `late(ms)` in `public/app/render-circle.js:114`), and CSS keyframes with `both` do the rest. Follow this for any animation that must survive a redraw.
- **The convention for an endless animation:** the element carries `data-clock="<its period in ms>"`, and after each draw `player-page.js:389-394` sets `animation-delay` from the clock so it carries on instead of starting over. The ghost's stars and the "You're out" button use it.
- **Reduced motion:** every movement sits inside `@media (prefers-reduced-motion: no-preference)`. Outside it only end states show. Keep that.
- **Renderers are pure** (they return escaped HTML). Only the `*-page.js` files touch the DOM.
- **The bomb is one swappable file** (`public/app/bomb.js`) with its own CSS. Don't make it depend on `style.css`.
- **The parked lag fix stays parked.** "Fewer full redraws" in `docs/improvements.md` waits until a classroom shows a freeze. Nothing below depends on it.
- **Tests pin some CSS text.** Where a test is named below, change the test first and watch it fail.
- **Run the checks:** `npm install` once, then `npm test`, `npx tsc -p tsconfig.json` and `npm run test:e2e`.

---

## 1. The last heart's heartbeat keeps starting over
**Problem.** On the laptop, the last heart in the text box should beat every 1.4 s. The hearts are drawn anew on every redraw, so the beat starts from zero each time. Measured over 12 s in sudden death: 57 restarts and one finished beat.

**Where.**
- `public/app/style.css:1689`: `.wordbox.last-heart .box-hearts .hrt:not(.empty) { animation: last-beat 1.4s ease-in-out infinite; ... }`
- `public/app/render-player.js:246`: `heartSvg`, and `:276`: `boxHearts(lives, max, breakMs, upMs)`, which returns `<span class="box-hearts" data-swap ...>`.
- `public/app/render-player.js:180-182`: `wordBox` adds `last-heart` when `hearts.lives === 1 && cb === null`.
- `public/app/player-page.js:389-394`: the `[data-clock]` loop.

**Fix.** Put the heart on the clock, like the stars.
- Give `heartSvg` an optional clock: `heartSvg("hrt", 1400)` writes `<svg class="hrt" data-clock="1400" ...>`.
- Give `boxHearts` a fifth argument `beat` (a boolean). When `beat` is true, `have === 1` and no bonus heart is popping in (`u === null`), the one filled heart is drawn with `data-clock="1400"`.
- The two callers (`render-player.js:350` and `:368`) pass `cb === null`. During a comeback the heart must not get `data-clock`: the comeback's `heart-landed` animation sets its own `animation-delay` in CSS, and an inline delay would break it.
- Nothing changes in `player-page.js`: its loop already handles any `[data-clock]`.

**Tests first** (`tests/client/render-player.test.ts`): one life and no comeback gives `data-clock="1400"` on the filled heart; two lives gives none; one life during a comeback gives none; `1400` matches the `1.4s` in `style.css`.

**Check.** In a game, reach one heart (Sudden death is the quick way). The heart beats evenly, also while other students type. In a browser probe, `getAnimations()` on the heart shows `currentTime % 1400` rising steadily across redraws.

## 2. The Start bomb flickers while students join
**Problem.** In the lobby the bomb grows 5% and gets a ring when the teacher points at it. Every student who joins redraws the lobby, the new button is not hovered until the mouse moves, and the bomb drops back to normal size. Measured: 13 to 14 drops in 4 s while 8 players joined.

**Where.**
- `public/app/style.css:808-813`: the ring and the grow are on `.bomb-start:not(:disabled):is(:hover, :focus-visible)`, with `transition: transform 0.18s ease-out`.
- `public/app/host-page.js:528-530` and `:759-788`: `lobbyHover`, `pointerOnBomb`, `focusOnBomb`, `updateLobbyHover()`. The page already knows the mouse or focus is on the bomb, and redraws to light the fuse.
- `public/app/render-circle.js:278`: the button, `class="circle-centre bomb-start" data-start`.
- `public/app/render-projector.js:128`: `lit: ui.lobbyHover === true && ready`.

**Fix.** Drive the grow from the page's own `lobbyHover`, with the code's usual negative-delay keyframes.
- In `host-page.js`, remember when `lobbyHover` turned true (`lobbyHoverAt = Date.now()`), and pass `lobbyHoverMs` (the time since, at most 180) to `renderProjector`.
- In `render-circle.js`, when the start button is ready and a hover time is given, add the class `hot` and `style="animation-delay:-<ms>ms"` to the button.
- In `style.css`, replace the `:is(:hover, :focus-visible)` rules:

```css
.bomb-start.hot:not(:disabled)::after { opacity: 0.75; }
@media (prefers-reduced-motion: no-preference) {
  .bomb-start.hot:not(:disabled) { animation: start-grow 180ms ease-out both; }
  .bomb-start.hot:not(:disabled)::after { animation: start-ring 180ms ease-out both; animation-delay: inherit; }
  @keyframes start-grow { from { transform: translate(-50%, -50%) scale(1); } to { transform: translate(-50%, -50%) scale(1.05); } }
  @keyframes start-ring { from { opacity: 0; } to { opacity: 0.75; } }
}
```

- Remove the two `transition` lines for `.bomb-start`. Keep the centring `translate(-50%, -50%)` in every state.
- Leaving the bomb snaps back at once. That is fine: the answer to the mouse should be quick.
- A disabled bomb (too few players) never gets `hot`.

**Tests first** (`tests/client/render-circle.test.ts`, near lines 640-643): a ready bomb with a hover time has `hot` and the delay; without one the markup is exactly as today; a disabled bomb never has `hot`.

**Check.** Start the demo, hold the mouse still on the bomb while the computer players join. The bomb stays grown and the ring stays lit. In a probe, the bomb's scale never drops while hovered.

## 3. The finale's place tiles grow from nothing
**Problem.** The 1, 2, 3 tiles (and the older winner card's emoji) start at size zero. Things look more natural starting small and faded, as a joining player's pop already does (`seat-pop`, `style.css:682-685`, from `scale(0.3)` and `opacity: 0`).

**Where.**
- `public/app/style.css:1506-1507`: `.finale .seat > .place { animation: fin-pop 380ms ease-out calc(var(--d) + 220ms) both; }` and `@keyframes fin-pop { 0% { scale: 0; } 65% { scale: 1.3; } 100% { scale: 1; } }`
- `public/app/style.css:1292`: `@keyframes win-pop { 0% { transform: scale(0); } 70% { transform: scale(1.15); } 100% { transform: scale(1); } }`

**Fix.**

```css
@keyframes fin-pop { 0% { scale: 0.3; opacity: 0; } 25% { opacity: 1; } 65% { scale: 1.3; } 100% { scale: 1; opacity: 1; } }
@keyframes win-pop { 0% { transform: scale(0.3); opacity: 0; } 30% { opacity: 1; } 70% { transform: scale(1.15); } 100% { transform: scale(1); } }
```

The `opacity: 0` at 0% matters: the tile waits out its delay in the first keyframe, so it must be invisible there.

`win-pop` belongs to the winner card from before batch 8 (`podium()` in `public/app/render-results.js:108`). The audit wasn't sure it still shows.

**Chat review:** it can still show, so change it too. `podium()` is still called by the projector's results (`render-results.js:171`) and by the laptop's results (`render-player.js:466`), and it draws `.p-winner.winning` whenever a win time is given (`render-results.js:114`).

**Check.** Play a demo game to the end and watch the finale at normal speed, then slowed down in the browser's Animations panel. The tiles should pop the same, without the "out of a point" start. This one can only be judged by eye.

## 4. The "your turn" glow re-styles the whole page
**Problem.** When a student's turn begins, the text box's glow pulses for 0.4 s. The pulse animates a number (`--turn-pulse`) on `<main>` that every element inside inherits, so the browser re-styles every seat on each frame. Nothing looks wrong; it is extra work on slow laptops.

**Where.**
- `public/app/style.css:1311-1318`: `@property --turn-pulse { syntax: "<number>"; inherits: true; initial-value: 0; }` and `main.turn-on { animation: turn-pulse 400ms ease-out 1; }`
- `public/app/style.css:399-403`: `.word.my-turn` uses `var(--turn-pulse)` in its `box-shadow`. It is the only user.
- `tests/client/render-player.test.ts:692` pins the CSS text.

**Fix.**

```css
@property --turn-pulse { syntax: "<number>"; inherits: false; initial-value: 0; }
@media (prefers-reduced-motion: no-preference) {
  main.turn-on .word.my-turn { animation: turn-pulse 400ms ease-out 1; }
  /* @keyframes turn-pulse unchanged */
}
```

The text box (`#word`) is kept between redraws, as `<main>` is (`replaceAround` in `player-page.js:296`), so the pulse still runs once as the turn begins. Update the comment above the rule.

**Chat review:** confirmed. `replaceAround` leaves the box's wrapper where it is and only replaces what is before and after it, so the box is never taken out of the page and its animation isn't restarted.

**Tests first:** change the pinned text at `render-player.test.ts:692`.

**Check.** The glow pulses once at the start of the student's own turn, and not again while they type or while moments play.

## 5. Two animations that use the slow kind of property
Both are small savings. Do them only together with other work on these screens, or if a classroom shows lag.

### 5a. The "You're out" button's glow
**Problem.** `out-pulse` animates `box-shadow` for as long as the button shows, so the browser repaints it on every frame.

**Where.** `public/app/style.css:1717-1722`; the button is drawn with `data-clock="1600"` in `public/app/render-player.js:437` and `:440`.

**Fix.** Move the glow to a layer that only fades.

```css
main.knocked .out-button::after {
  content: ""; position: absolute; inset: -4px; border-radius: 14px; pointer-events: none; opacity: 0;
  box-shadow: 0 0 0 10px color-mix(in srgb, var(--ghost) 45%, transparent);
}
@media (prefers-reduced-motion: no-preference) {
  main.knocked .out-button::after { animation: out-pulse 1.6s ease-in-out infinite; animation-delay: inherit; }
  @keyframes out-pulse { 0%, 100% { opacity: 0; } 50% { opacity: 1; } }
}
```

Remove the animation from the button itself. `animation-delay: inherit` picks up the clock's inline delay from the button.

This changes the look slightly: today the ring spreads out as it fades; with this it breathes in place. Compare both by eye. If the old look is nicer, drop 5a.

**Chat review:** the button is already `position: relative` (`style.css:1706`), so the new layer sits on it without another change.

### 5b. The correct word's flight
**Problem.** `fly-word` animates `left` and `top`, which makes the browser lay the page out again on each frame of the flight.

**Where.**
- `public/app/style.css:1207-1221`.
- `public/app/render-circle.js:273`: `--x` and `--y` are written as percentages of the circle.

**Fix.**
- In `render-circle.js:273`, also write the two numbers without a unit: `--fx:${to.left.toFixed(1)};--fy:${to.top.toFixed(1)}`.
- Keep the base `left` and `top` on `.fly-word` (the seat's place), and move with `transform` only:

```css
@keyframes fly-word {
  0%, 31% { transform: translate(calc(-50% + (50 - var(--fx)) * 1cqw), calc((50 - var(--fy)) * 1cqh + var(--bomb-size) * 0.62 - var(--seat-size) * 0.9)) scale(1); opacity: 1; }
  85% { transform: translate(-50%, 0) scale(0.42); opacity: 0.9; }
  100% { transform: translate(-50%, 0) scale(0.42); opacity: 0; }
}
```

- `cqw` and `cqh` here must mean the circle. They do on the projector (`style.css:717`) and on the laptop's arena (`style.css:349`), where the circle is `container-type: size`. Check that the flight is never drawn in a circle without it.

**Tests first** (`tests/client/render-circle.test.ts`): the flying word carries `--fx` and `--fy`.

**Check.** A correct Classic word starts under the bomb and lands on its seat exactly as before, on the projector and a laptop, with one ring and with two. Compare with a screen recording of the live site.

## 6. Name the two timing curves
**Problem.** The same two curves are typed by hand: the "pop" `cubic-bezier(0.34, 1.56, 0.64, 1)` (`style.css:286`, `:681`, `:1240`) and the "walk" `cubic-bezier(0.4, 0, 0.2, 1)` (`style.css:1515`, `:1516`, `:1529`, `:1533`, `:1536`, `:1540`, `:1603`, `:1605`).

**Fix.** Add to `:root` in `public/app/style.css:29`:

```css
--ease-pop: cubic-bezier(0.34, 1.56, 0.64, 1);
--ease-move: cubic-bezier(0.4, 0, 0.2, 1);
```

and use `var(--ease-pop)` and `var(--ease-move)` on those lines. Leave `public/app/bomb.js:222` as it is: the bomb file stays self-contained. Use the names in items 7 to 10 where they fit.

**Chat review:** item 10 types a third curve by hand, `cubic-bezier(0.32, 0.72, 0, 1)`. If 6 and 10 are both built, give that one a name too (for example `--ease-panel`).

**Check.** No visible change. `npm test` passes (`tests/client/render-circle.test.ts:148` only checks the pop's name and duration).

## 7. New: the first arrow of a game swings in
**Today.** A game starts with a random student, and the arrow simply appears pointing at them.

**Wanted.** One swing in, so the class sees who starts.

**Where.**
- `public/app/motion.js:126-141`. The branch `else if (to === null || first) { to = angle; from = angle; swingAt = -Infinity; }` means "no old angle, so no swing".
- `public/app/bomb.js:12` and `:222`: `ARROW_SWING_MS = 600` and the swing's curve. Unchanged.
- `tests/client/motion.test.ts:116` ("first view never swings") stays true. `:153` ("none after a gap") stays true for Classic after Everyone at once.

**Fix.** In `motion.view(v)`, when an arrow appears where there was none (`to === null`), this is not the first view, the view is `playing`, and the previous view's phase was `lobby` or `results`:

```js
to = angle;
from = angle - 180; // half a turn, clockwise
swingAt = now();
```

Every other case keeps today's behaviour: the first view after a load or reload, and an arrow coming back in the middle of a game.

Half a turn is used so the swing always shows, wherever the first student sits. Starting from straight up would show nothing when the first student sits at the top.

**Chat review:** the condition can be met. The game's phases are `lobby`, `playing`, `paused` and `results` (`src/engine/room.ts:48`), with no countdown phase between the lobby and the first turn. The first student's fuse is already burning during the 0.6 s swing; with fuses of 6 s and more that costs them almost nothing.

**Tests first** (`tests/client/motion.test.ts`): lobby then playing gives `from === to - 180`, a running swing and `busy()` true; a first view that is already playing gives no swing; Classic after Everyone at once gives no swing, as today.

**Check.** Start several demo games. The arrow swings half a turn and lands on the first student with its usual small bounce, on the projector and the laptops. With reduced motion it just shows. Feel check: if half a turn at 600 ms looks rushed, try a quarter turn (`angle - 90`).

## 8. New: an emoji grows when a student points at it
**Today.** The 60 emoji on the emoji page are buttons with no reaction to the mouse.

**Wanted.** A small grow on the emoji under the mouse.

**Careful.** The emoji page is redrawn whenever anyone joins or picks, so a plain CSS `:hover` would flicker exactly like the Start bomb in item 2.

**Where.**
- `public/app/render-lobby.js:50`: `<button type="button" class="pick[ taken]" data-avatar="N" aria-pressed="...">`.
- `public/app/style.css:303-318`: `.ring .pick` and its states.
- `public/app/player-page.js:355-385`: `draw()`, which already puts the keyboard focus back on the same emoji after a redraw (`pickFocus`).

**Fix.**
- In `player-page.js`, keep `hoverAvatar` (the `data-avatar` under the mouse, or null).
- On `pointerover` inside `#game`, for a mouse only (`ev.pointerType === "mouse"`): find `ev.target.closest(".ring .pick")`, move the class `hot` to it and remember its number. No redraw.
- On `pointerout` to anything that is not an emoji button: remove `hot` and forget it.
- After each draw, put `hot` back on `button[data-avatar="<hoverAvatar>"]`. A new element that has the class from its first frame shows grown at once, without a transition, so nothing flickers.
- In `style.css`:

```css
.ring .pick.hot:not(:disabled):not(.taken):not([aria-pressed="true"]) .avatar { transform: scale(1.18); }
@media (prefers-reduced-motion: no-preference) {
  .ring .pick .avatar { transition: transform 120ms ease; }
}
```

- Taken emoji and the student's own emoji don't grow. Touch screens get nothing (no false hover after a tap).

**Tests.** This is DOM code in a page file, so check it in `tests/e2e/`: hover an emoji, make another student join, and the hovered emoji still has `hot`.

**Check.** Move the mouse round the ring: each free emoji grows quickly and settles back. Hold the mouse still while others join: no flicker. Pointing must not feel slow; if it does, shorten to 100 ms.

## 9. New: the example words fade out (one ring)
**Today.** With one ring (up to 20 seated), the "Could have said" words under the bomb vanish after 4 s.

**Chat review, a correction.** The audit also said that with two rings the words on the bottom line vanish at the end of their 4 s. They don't. With more than 20 seated, the bottom line shows the view's own example words, and they stay until the next explosion, on purpose (`examples()` in `public/app/render-projector.js:178-192`; pinned by the test "with more than 20 seats the examples stay on the bottom line" in `tests/client/render-projector.test.ts:209-222`). So there is nothing to fade with two rings, and this item is for one ring only.

**Wanted.** A short fade at the end of the 4 s, with one ring. When the next student starts typing, the words still go at once, on purpose.

**Where.**
- `public/app/motion.js:26` (`EXAMPLES_MS = 4000`), `:91` (`examplesAt`) and `:349` (`examplesShown`).
- `public/app/render-circle.js:188`: `<div class="spot-examples" style="--n:${n}">`.
- `public/app/style.css:1137-1142`: `.spot-examples`.
- `public/app/host-page.js:564` and `public/app/player-page.js:369`: where `examples` is passed to the renderers.

**Fix.**
- In `motion.js`, add `examplesElapsed()`: the ms since `examplesAt` while the examples show, otherwise null.
- Both pages pass it on (`examplesMs`), and `render-circle.js` adds `;animation-delay:-<ms>ms` to the `spot-examples` style when it is given. Without it the markup stays exactly as today, so the existing tests keep passing.
- In `style.css`, inside the moments' `no-preference` block:

```css
.spot-examples { animation: examples-out 4000ms linear both; }
@keyframes examples-out { 0%, 95% { opacity: 1; animation-timing-function: ease-out; } 100% { opacity: 0; } }
```

`4000ms` is `EXAMPLES_MS`; 95% leaves the last 200 ms for the fade.

**Tests first.** `tests/client/motion.test.ts`: `examplesElapsed()` counts up after an explosion and is null after 4 s or once the next student types. `tests/client/render-circle.test.ts`: the delay is written when given, and line 411's markup is unchanged without it. Add a test that the CSS duration equals `EXAMPLES_MS`, like the one for the pop at line 147.

**Check.** Let a bomb explode and nobody type: the words fade over the last moment. Let the next student type early: the words go at once.

## 10. New: the ⚙ More settings panel slides in
**Today.** The panel appears at once and the game jumps into the space left of it.

**Wanted.** The panel slides in from the right over about a quarter of a second.

**Where.**
- `public/host.html:123`: `<div id="overlay" class="overlay" hidden>`.
- `public/app/host-page.js:977-997`: `openOverlay()` sets `hidden = false` and adds `overlay-open` to the body; `closeOverlay()` reverses it.
- `public/app/style.css:1024-1027` (`.overlay`) and `:699` (`.overlay-open .projector { right: var(--overlay-w); ... }`).

**Fix.** CSS only:

```css
@media (prefers-reduced-motion: no-preference) {
  .overlay { transition: transform 250ms cubic-bezier(0.32, 0.72, 0, 1); }
  @starting-style { .overlay { transform: translateX(100%); } }
}
```

- `@starting-style` plays the slide as the panel stops being `hidden`. A browser without it (before Chrome 117, Firefox 129 or Safari 17.5) shows the panel at once, as today.
- Closing stays instant.
- The game still moves aside at once. Don't animate that: it would lay out the whole circle again on every frame. For a quarter of a second the panel slides over an empty strip of the stage.
- The control window (`/control`) uses the same panel without `.overlay`, so it is untouched.

**Check.** Click ⚙ More settings in the lobby and during a game: the panel slides in smoothly and nothing in the game stutters. If the empty strip looks odd while it slides, shorten to 200 ms.

## 11. To check: Rename and Kick in the control panel (Chat review, not in the audit)
**Why it is here.** It is the same kind of glitch as items 2 and 8, in a place the audit didn't list. It was found by reading the code and has not been measured. Roy has not seen it happen in a lesson (11 December 2026), so it is only a check.

**What might happen.** In the control panel, Rename and Kick only show on the row under the mouse. The panel replaces all its HTML on every view from the server, and a new row is not hovered until the mouse moves. So while students type, the two buttons could blink or disappear under a still mouse, just as the teacher is about to click one. Since the teacher side went live, the players come first in the panel during a game, so these buttons matter more than before.

**Where.**
- `public/app/style.css:1078-1079`: `.ctl .row-action { opacity: 0; }` and `.ctl tr:is(:hover, :focus-within) .row-action, .ctl .row-action.armed { opacity: 1; }`. On a touch screen they always show (`@media (hover: none)`).
- `public/app/render-control.js:168` and `:171`: the two buttons.
- `public/app/panel-page.js:61`: `root.innerHTML = renderControl(...)` on each view.

**Check first.** Start the demo, open the control panel, and hold the mouse still on a player's row while the computer players type. Watch whether Rename and Kick stay lit. Measure it the way item 2 was measured. If they stay lit, close this item.

**If they blink, two ways to fix it (Roy picks in the design):**
- **Always show them**, as a touch screen does today. It is the smallest change, and nothing in the panel is hidden any more.
- **Remember the row under the mouse**, as item 8 does for an emoji: keep the player's id on `pointerover`, and put a class back on that row after each draw.

## Looked at and left alone
- Reduced motion is handled everywhere.
- Typing, the room-code slots and button presses don't animate, which is right for things done many times a minute.
- The explosion, the arrow's swing and the short moments have sensible timing, and the design principles document them.
- The few slow-start (`ease-in`) curves are in the scripted finale, for things leaving the stage (the flame going out, the bomb shrinking away). They are not answers to a click, so they stay.
- The full redraw every 100 ms is the parked lag item in `docs/improvements.md`. Fixes 1 and 2 are symptoms of it, and are fixed here without it.
- **Chat review:** with two rings the example words stay on the bottom line until the next explosion. That is by design and stays.
