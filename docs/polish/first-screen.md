# Wordfire – the first screens: students and teachers (12 December 2026)

Roy and Claude went through the students' first screen (the join page, `public/index.html`) and the teachers' page (`public/host.html`) in the Project chat on 12 December 2026, on the code at commit `383ac45`. "Decided" lines are Roy's. "Claude's notes" are Claude's, and Claude Code may change them in its design.

**Not handed over yet.** Claude Code: build nothing here until Roy asks for it. When he does, write a short design for him to approve first, as usual.

The bomb's own changes are in `bomb-changes.md`. Where the whole polish round stands is in `handover-polish.md`.

## The students' first screen: decided by Roy (12 December)

### 1. The cursor starts in the room code, with a blinking caret
**Today.** Nothing has the focus when the page opens. The design already has a lit "next slot" with a yellow edge and a caret (`.slot.next`, `public/app/style.css:131-132`), but it only shows after a click. So the room code, which is step one, is the dimmest thing in the card.

**Decided:** the cursor is in the room code when the page opens, and the caret blinks.

**Claude's notes:**
- `paintCode()` already draws the focused state on focus and blur (`public/app/player-page.js:49-51` and `:62`). Focusing `#code` on load is enough to light the first slot.
- When the link has already filled in the code (`start.code`, `player-page.js:55`), put the cursor in the name box. Claude's call, not Roy's.
- The caret is a still bar today, which can look like a typed capital I. The blink in the mockup was on for 0.6 s and off for 0.6 s, opacity only.
- Under reduced motion the caret stays still.

### 2. The flame is calmer on this screen: 0.9 seconds
**Today.** The flame flickers every 0.5 s here (`public/app/bomb.js:214`). In a game a turn starts at 0.9 s and only reaches 0.45 s when time is nearly out (`bomb.js:148`).

**Decided:** 0.9 seconds on this screen.

**Claude's notes:**
- The join page's bomb has no tension (`public/app/join-form.js:43`), so it uses the default speed. Set the speed for the join page only.
- The default is also used by the lobby's bomb (`public/app/render-lobby.js:53`). Roy has not decided anything for the lobby.

### 3. After the fourth code letter, the cursor moves to the name box
**Today.** The cursor stays in the code box after the fourth letter, so every student clicks or presses Tab.

**Decided:** it moves to the name box.

**Claude's notes:**
- The code box's input handler is at `public/app/player-page.js:58`. A paste is handled just below it.
- Move on only when the code has just become four letters, so a student who goes back to fix the code is not thrown out of the box.

### 4. The layout: "B3-3", the bomb beside the name
Roy chose this from two animated mockups ("Wordfire - first screen B3-3.gif" and "…C1-3.gif"), then asked for two fixes, shown in "Wordfire - first screen B3-3 lined up.png".

**Decided:**
- The bomb sits to the left of the name "wordfire". The bomb's fuse leaves its cap, runs under the name as the name's underline, and ends in **one** flame after the "e". The bomb has no flame of its own on this screen, and the logo has no separate fuse.
- The sentence sits under the name, beside the bomb, with the example word as tiles inside it: "Type a [w o r d] with the bomb's letters in it, before it explodes." The "o" and "r" tiles are raised in the yellow colour, as in today's row of tiles. The separate row of tiles under the bomb goes.
- **The sentence lines up with the "w" of "wordfire"** (same left edge), and **all its lines have the same spacing**, including the line with the tiles.
- **The bomb, fuse, name and flame are built as one drawing**, so the fuse always meets the cap whatever the window size.
- **No "CONTAINS" label on this screen's bomb.** The sentence and the tiled word teach the rule.
- **"before it explodes"** replaces today's "before it goes off".

**In the mockup Roy chose, but not said by him in words** (ask if unsure):
- The new bomb look ("game piece" outline, ground shadow, curved gloss) and the rope-style fuse (dark edge, tan core). The trial's values are in `handover-polish.md`. Ink navy stage, which is decided in `design-principles.md`.

**Claude's notes (sizes from the mockup at 1366 × 768, for guidance only):**
- Bomb 256 px, at the left of the left half. Name 297 × 58 px, its left edge 10 px inside the bomb's box, so the text clears the round body by about 20 px.
- Sentence 24 px Lexend, line spacing 36 px, three lines, at most about 13 em wide. Tiles inside the sentence about 35 × 43 px; they must not make their line taller than the others (in the mockup: an inline block with negative top and bottom margins).
- The left edges measured within 2 px of each other: "w" 344, "T" 343, "t" 342, "b" 344.
- The mockup drew the fuse by measuring the page. That is exactly what "one drawing" replaces: one SVG holding the bomb, the fuse path, the name and the flame.
- The logo elsewhere (lobby corner, in a game) keeps its own fuse and flame. Roy has not decided anything for those.
- Checked at 1366 × 620 as well: nothing overlaps.
- From the skills' review, for the builder: tiles inside a sentence may be read aloud letter by letter, so give them the spoken word "word".
- `tests/client/join-form.test.ts:31` pins the "CONTAINS" label on the example.

## The teachers' page: decided by Roy (12 December)
Today it shares the left side with the students' page (`joinExample()`, same styles), with its own sentence (`LEFT_LINE` and `WELCOME_LINE`, `public/app/host-page.js:128-129`).

### 5. The teachers' page follows the students' screen
Roy chose this from two mockups ("Wordfire - teachers page 1 as today.png" and "…2 my suggestion.png", with "…2 on a first visit.png").

**Decided:**
- The same one drawing as the students' screen: bomb beside the name, one fuse, one flame.
- The same sentence under the name, with the tiled word: "Type a [w o r d] with the bomb's letters in it, before it explodes."
- **The teachers' own line sits under that sentence, smaller and a little dimmer.** It is today's text, unchanged: "Open this page on the screen the class can see." on the Create card, and "A word game for English lessons. Students play on their laptops, and you run it from the big screen." on a first visit.
- The group stays in the left half, beside the card, as today.

**Why (Claude's reasons, which Roy accepted):** one drawing serves both pages; without the sentence the letters "OR" on the bomb read as the word "or" beside the teachers' line; a new colleague sees the rule at a glance.

**Claude's notes (from the mockup at 1366 × 768):**
- The small line was 0.8 of the sentence's size (about 19 px), line height 1.45, the names colour mixed 82% with the stage, 0.7 em under the sentence.
- The left group is 270 px tall on the Create card and 326 px on a first visit, beside a card of about 650 px.
- Checked at 1366 × 620 on both cards: nothing overlaps.
- Not drawn: the "link needed" and "reconnect" cards. They use the Create card's line.

### 6. "Try the demo" on the first-visit card gets fixed
**Decided (12 December):** Roy definitely wants this fix. It is **not** built on its own: it goes in the same batch as other improvements from these docs. Which ones, Roy has not decided.

Roy tried the button on the live site: it works, and it looks broken.

**Where.** `public/host.html:38`, `<button id="welcome-demo" class="choice-link">`, on the card a teacher sees right after opening the host link ("You're in"), and when they click "How a lesson works".

**What is wrong.** It is drawn full width with its text centred, a curved tan bar under it and extra space above. It should look like "How a lesson works" just above it: an underlined name at the left.

**Why.** `.choice-name, .choice-link` (`public/app/style.css:1913`) resets the padding, border and background of the general `button` rule (`style.css:74`), but not its `width: 100%`, `margin-top: 22px`, `border-radius: 12px` or `box-shadow`. The pressed rule (`button:active:not(:disabled)`, `style.css:79`) puts a shadow back as well.

**The fix Claude tested in a mockup** ("Wordfire - Try the demo, today and fixed.png"):
```css
.choice-link { width: auto; margin: 0; border-radius: 4px; box-shadow: none; }
.choice-link:active:not(:disabled) { box-shadow: none; }
```
- Checked at 1366 × 768 and 1366 × 620: the name starts on the same left edge as "How a lesson works", the card gets 22 px shorter (646 → 624 px at 768), nothing else moves.
- The 2 px press nudge of the general rule stays. The keyboard focus ring (`:focus-visible`, `style.css:57`) draws round the name.
- `choice-link` is used only here.
- Not checked: tests. Claude ran none.

### Found while drawing the teachers' page, not decided
Code at `383ac45`, not checked on the live site.
- With the passcode box showing, the Create card is 781 px tall in a 768 px window and 682 px in a 620 px window, so the page scrolls and the links under the button are below the edge. Teachers with a host link never see the passcode box.

## Possible later: visual improvements Claude suggested
Roy asked for these to be saved so they are not lost. Not decided.

- **A small lift when the mouse is over "Join the game".** For a mouse only (`@media (hover: hover) and (pointer: fine)`), so a tap on a touch screen doesn't leave it lifted. The button has a pressed state today and no hover state.
- **The "o" and "r" tiles in "word" rise one after the other, once, when the page opens.** They show how the letters on the bomb match the word. Under reduced motion they are simply shown raised.
