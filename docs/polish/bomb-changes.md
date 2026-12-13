# Wordfire – changes to the bomb (11 and 12 December 2026)

Roy and Claude looked at the bomb in the Project chat on 11 and 12 December 2026, on the code at commit `383ac45`. "Decided" lines are Roy's. "Claude's notes" are Claude's, and Claude Code may change them in its design.

**Not handed over yet.** Claude Code: build nothing here until Roy asks for it. When he does, write a short design for him to approve first, as usual.

Changes 1, 2 and 6 are inside the bomb's own file (`public/app/bomb.js`). Change 3 touches the screens and what the server sends them. Change 5 is three numbers in the stylesheet and one word on the emoji screen. Nothing changes the rules or the word lists.

The first screens (students' join page and the teachers' page) are in `first-screen.md`. The lobby, the playing screens' word box and the results are in `handover-polish.md`.

## Decided by Roy

### 1. The arrow and the fuse, fixed together
**Problem.** When the arrow points up and to the right, its tip sits on the fuse's tip, yellow on yellow, right at the flame. In the drawing's 120 × 120 box the fuse's tip is about 70 units from the centre, at about 48° from straight up. The arrow covers 52.8 to 72 units out. So it happens for the one or two seats in that direction.

**Decided:** fix it, and design it together with the fuse on the bigger body (change 2), since the bigger ball moves both.

**Claude's notes: what the trial in the chat did.** Roy saw it in a 10-second GIF and has not judged it separately.
- **The fuse keeps its length on the bigger ball** (`FUSE_R` stays 18). Its tip then sits about 77 units out, at about 48°, so the flame's base is beyond the arrow's tip (72).
- **Draw order:** the fuse, the body, the arrow, then the flame. The arrow can cover a piece of the fuse, and never the flame.
- **Tried and dropped:** a shorter fuse (the flame lands inside the arrow's range), and the arrow behind the fuse and the flame (the arrow nearly disappears in that direction).
- **Why the arrow can't simply move out:** with two rings its tip has to stop short of the inner ring's seats.
- **Checked on 12 December:** the flame at its biggest, with two rings, next to the inner ring's upper right seat. It overlaps at today's two-ring size; change 5 is the answer.
- **Seen while drawing, already true today:** on a student's laptop with three letters, the tiles are wide enough to hide part of the arrow's base when it points sideways.

### 2. A bigger body, so more of the red shows
**Problem.** In a normal game (hidden fuse) the letter tiles cover almost all of the red ball. With three letters the tiles are wider than the ball. Three-letter groups are 893 of the 1,194 "contains" groups. The ball's shading and shine are drawn but hidden.

**Decided:** the red ball grows inside the same space. The letters keep their size, and nothing else on the screen moves. Roy picked this from five mockups ("1 Bigger body").

**Claude's notes: the values the trial used.**
- `R_BODY` 34 → 41.
- The cap's centre from `36 * Math.SQRT1_2` to `43 * Math.SQRT1_2` (both x and y, and in its `rotate`).
- `FUSE_START` from `42 * Math.SQRT1_2` to `49 * Math.SQRT1_2`.
- The shade and the shine scaled by 41/34 about (60, 60). In the real build, redraw their paths for the new radius. (With change 6 they are replaced by the darker bottom edge and the gloss.)
- `.bomb-face` takes its size from `R_BODY`, so it follows by itself.

**To check when building:**
- The gap between the ball's edge and the arrow's base shrinks from about 17 to about 10 units. Look at it with the arrow pointing sideways.
- The same bomb is the Start button in the lobby, the bomb on the student laptops and the bomb in the finale. Look at all of them, with one ring and with two.
- Enamel and Night fuse have dark bombs. Look at both. (Claude looked on 12 December with change 6: see there.)
- `tests/client/bomb.test.ts` may pin sizes.

### 3. The "CONTAINS" label goes from the bomb to the student's word box
**Decided:**
- **The label above the letters is hidden only in a room that deals "contains" alone** (the default). In any room that also deals "starts with" or "ends with", or deals only one of those, the label shows as today.
- **The rule is written in the box the student types into, on their own turn,** as the hint text in the empty box. Roy approved the mockup with "A word with ING…".
- **The example bomb on the students' join page and the teachers' page has no label either** (decided 12 December, see `first-screen.md`). The sentence beside it teaches the rule.
- **Added 12 December afternoon:** the same rule in the waiting box and the ghost box, and the hint in light cream. See "Decided later from the review points" below, and `handover-polish.md`, "The playing screens".

**Claude's notes:**
- **The wording for the other two rules** (not shown to Roy as a mockup): "A word that starts with ES…" and "A word that ends with ING…". The longest is about 410 px wide at the box's 28 px text, and fits.
- **Where:** the box's text on a turn is "type a word..." today (`public/app/render-player.js:350`).
- **The screens don't know a room's prompt types today.** The projector and laptop views would have to carry them, or a flag (`src/engine/views.ts`).
- **Leave the element out; don't leave an empty label** (`onBomb` in `public/app/render-projector.js:167`).
- **Don't hide the lobby's "CLICK TO" line** on the Start bomb, which uses the same class.
- **Tests that pin the label:** `tests/client/join-form.test.ts:31`, `render-player.test.ts:70`, `:76` and `:242`, `render-projector.test.ts:166`.
- **Worth trying once with a class that has never played:** the projector then shows the letters and no rule. The rule is still on the join page (in its sentence), in the teacher's script on the "For teachers" page and in the refusal message (`Needs "ES"`).

### 4. Ink navy as Workshop's stage
**Decided (12 December):** Workshop's stage becomes ink navy, `#182238`. The details are in `design-principles.md`, under Themes. The bomb needs no change for it.

### 5. A smaller bomb with two rings and on the emoji screen, and an unlit fuse there
**Problem.**
- **With two rings (21 students or more) the bomb is bigger than with one ring.** On the projector it is 37% of the circle's height against 31% (338 px against 288 px at 1920 × 1080). On the laptops it is 37% against 32%. The note above the projector's rule says it should be "smaller still with two, so the arrow and flame clear the inner ring".
- **On the live site today the flame reaches a student's word.** With 30 students, a hidden fuse and the flame at its biggest, it touches the last letters of the word under the inner ring's seat just right of the top (the second student to join). Claude drew it with the untouched code. With the new bomb (changes 1 and 2) it covers more.
- **On the emoji screen the flame points almost straight at one inner emoji** (the place at 38.6° from straight up). At today's size it touches the chosen emoji's yellow ring there.

**Decided (12 December), from mockups of each size:**
| Where | Today | Decided | In the code |
|---|---|---|---|
| The emoji screen | 24% of the emoji circle's width | **20%** | `public/app/style.css:296`, `--bomb-size: 24cqw` |
| Projector, two rings | 37% of the circle's height | **28%** | `public/app/style.css:737`, `37cqh` |
| Student laptop, two rings | 37% of the circle's height | **32%** | `public/app/style.css:462`, `37cqh` |

- **The fuse is unlit on the emoji screen:** no flame there. Roy's own choice.
- One ring keeps its sizes (31% on the projector, 32% on the laptops).

**Claude's notes:**
- **The letters keep their share of the bomb**, so they shrink with it: to 76% of today's two-ring size on the projector (`.p-prompt` is `23cqw` of the bomb) and 86% on the laptops (`22cqw`). Roy saw a projector mockup at 28% with the letters given a bigger share (`29cqw`, 95% of today's size) and chose the plain 28%. In that mockup the tiles were wider than the ball and covered the cap and the arrow's base.
- **The gaps measured in the mockups** (projector, 1920 × 1080, new bomb, flame at 1.45 times, a 10-letter word on the worst seat, the flicker frozen): at 37% the flame overlaps the word; at 31% about 18 px clear; at 28% about 40 px clear. The flicker stretches the flame 14% taller for a moment (`scale(0.9, 1.14)`, `public/app/bomb.js:251`), which takes about 12 px off: about 5 px left at 31%, about 27 px at 28%.
- **Long words don't make it worse.** A long word gets smaller text and stays inside a fixed width (`public/app/style.css:633`). Names are one line.
- **The unlit fuse:** the emoji screen's bomb is drawn with `lit: true` (`public/app/render-lobby.js:53`). The mockup hid the flame with a style; the build passes `lit: false`, as the projector's lobby bomb does.
- **The arrow still sits on the cap and the fuse** when the chosen emoji is up and to the right, at every size: they are one drawing and shrink together. In the mockup of the unlit fuse the bare fuse end shows beside the arrow there. Claude suggested dropping the unlit fuse for that reason; Roy chose it. Look at that spot in the design.
- **The flame never blocks a click** (`.bomb-svg` has `pointer-events: none`, `public/app/bomb.js:197`).

**To check when building:**
- **The finale shares the two-ring sizes.** `style.css:737` also sets the projector's finale, and the laptop's finale has its own `37cqh` (`style.css:1443`). Not looked at, not decided.
- **Two rings with a visible timer.** The rules that move the label and the number on the smaller bomb were tuned for 37% (`style.css:756` to `:758` on the projector, `:496` and `:497` on the laptops). Not drawn at the new sizes.
- **The lobby already has its own two-ring size** (34%, `style.css:790`). Not changed here.
- **Fix the note above the projector's rule** (`style.css:733`) so it matches the numbers.
- Only one test names `--bomb-size` (`tests/client/render-circle.test.ts:320`, the spotlight's place). The screenshots in `docs/screenshots` change.

**From the `web-design-guidelines` skill (12 December),** asked which sizes to choose: 20%, 28% and 32%, the same as Claude's own picks. Its reasons: a pressed or focused control must stand out and not be covered (the emoji screen), and content of any length must fit (the flame at its biggest and tallest, on the projector and the laptops). It has no rule on letter size, so it had no view on the bigger letters.

**The pictures** (sent in the chat, not in the Project): "Wordfire - bomb size on the emoji screen.png", "Wordfire - bomb size with two rings - projector.png" (its bottom row is the live site today) and "Wordfire - bomb size with two rings - laptop.png".

### 6. The new bomb look, on every screen and in every theme
**Decided (Roy, 12 December evening):** the new look ("design 2 with the shadow and gloss") is used everywhere the bomb is drawn: the students' first screen and the teachers' page, the emoji screen, the lobby's Start bomb, the game on the projector and the laptops, the explosion and the finale. In all three themes.

**The look**, on top of the bigger body (change 2, `R_BODY` 41), in the bomb's 120 × 120 box. These are the trial's values; Claude Code may tune them.
- **A ground shadow under the ball:** `<ellipse cx="60" cy="109.5" rx="32" ry="4.6"/>`, black at 0.34.
- **A thin tan outer ring:** circle r 44.2, no fill, stroke `--bomb-rim`, width 2.6.
- **The red fill:** circle r 41, `--bomb`.
- **A darker bottom edge,** in place of today's shade: `M100.75 55.5 A41 41 0 1 1 19.25 55.5 A41 41 0 0 0 100.75 55.5 Z`, `--bomb-shade`.
- **A dark outline on the ball:** circle r 41, no fill, stroke `--tile-ink`, width 2.8.
- **A gloss,** in place of today's shine: `M27.1 48.0 A35 35 0 0 1 45.2 28.3`, white, width 4.6, round ends, opacity 0.42; and a dot at (25.6, 54.6), r 2.1, white at 0.5.
- **The cap:** fill `--tile`, stroke `--tile-ink`, width 2.6 (today `--bomb-shade` with a `--bomb-rim` edge).
- **The fuse:** edge `--tile-ink` at 8.5, core `--tile` at 4.6 (today the edge is `--tile-edge` at 8).
- The first screens draw the bomb in their own way (one fuse into the name, layout "B3-3"); see `first-screen.md`.

**Why (Claude's reasons, which Roy accepted):**
- The bomb and the letter tiles look like one set: the outline is the tiles' ink and the ring and cap are the tile colour, which fits the design rule "letter tiles and a lit fuse".
- The gloss and the shadow give depth only to the bomb, so it stays the main focus.
- Students meet the bomb on the first screen and should recognise it in the game; two looks would look like a mistake, and the bomb is one drawing by design (`design-principles.md`, section 3).
- The bomb sizes in change 5 were measured with this look's flame, and the finale rope's dark edge (`handover-polish.md`, results fix 5) follows it.

**Checked by Claude in the mockups (12 December):** the first screens, the emoji screen at 20%, the projector and laptops with 12 and 30 students, the Start bomb, the explosion, the finale lap, and all three themes. In Enamel and Night fuse the bombs are dark (`--bomb` is about the same as `--tile-ink`), so the dark outline disappears into the ball; the light ring carries the edge and the gloss still shows, and nothing needs changing. Picture: "Wordfire - the new bomb in all three themes.png" (sent in the chat).

**Claude Code: look at the ground shadow during the explosion (Roy asked for this note, 12 December).** In the trial the shadow is drawn outside `.bomb-body`, so when the ball jolts in the explosion (`.bomb.exploding .bomb-body`, `bomb-jolt`, `public/app/bomb.js:246`) the shadow stays still, and it stays after the ball has gone. Decide whether it shakes with the ball, stays, or fades with the explosion, and show it to Roy in the design. Check it with reduced motion too (`bomb.js:312`).

**Also to check when building:**
- With three letters the tiles are wider than the ball and touch the tan cap. Look at it on the laptop.
- `tests/client/bomb.test.ts` and the screenshots in `docs/screenshots` change.

## Decided later from the review points (12 December afternoon)
Three of the review points below were decided by Roy on 12 December, after mockups of the playing screens and a second look by `design-critique` and `emil-design-eng`. The details are in `handover-polish.md`, "The playing screens".
- **The same rule for ghosts and for silent answers:** the waiting box and the ghost box say "A word with PAN…" too.
- **The "…" character:** settled by the same change, since "Answer silently..." goes.
- **A clearer hint in the word box:** light cream instead of grey.

## Not decided: points from two reviews of the trial (12 December)
Roy had the `design-critique` and `web-design-guidelines` skills look at a 10-second GIF of changes 1 to 4 together, and at the trial code. Both said to keep all four. These are their other points still open. Roy asked for them to be saved here as not decided. One he has since turned down (under "Looked at and not chosen"); three are now decided (above).

**From `design-critique`:**
- **The arrow behind three-letter tiles.** On a laptop the tiles cover part of the arrow's base when it points sideways (also noted under change 1). Students watching someone else's turn rely on the arrow.

**From `web-design-guidelines`:**
- **Declare the dark colour scheme and a theme colour.** No page has `color-scheme: dark` or a `theme-color` meta tag, so scrollbars and built-in controls can draw light on the dark stage. It fits with the ink navy change.
- **Mark the pages as not to be translated** (`translate="no"`). No page has it. A browser set to Norwegian may offer to translate the English pages. Not tested what that does to the game.
- **Flagged again, already declined by Roy:** a way to pause the flame's endless flicker.
- **Unchanged from the animation audit's kind of finding:** the burning fuse and the explosion's ring animate properties the browser must repaint (`public/app/bomb.js:246` and `:281`). Low priority.

## Looked at and not chosen (Roy, 11 and 12 December)
- A visible countdown as the way to show the red.
- A "calm motion" tick under More settings.
- A bigger label in normal case, and blank tiles in place of the label.
- Other ways to show the bomb: a bigger bomb overall, tiles sitting lower, smaller tiles, a stronger light behind the bomb, the letters below the bomb, a bolder fuse and flame, and a wide body.
- The other bomb designs of 12 December: brass neck, riveted band, black powder, sparking fuse.
- Putting the rule in the word box's hidden name for screen readers (12 December). The box's name stays "Your word".
- Other bomb sizes (12 December): 18% on the emoji screen, 31% on the projector with two rings, 28% on the laptops with two rings, and bigger letters on the projector's 28% bomb.
