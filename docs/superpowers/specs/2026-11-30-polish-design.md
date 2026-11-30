# Batch 10: the polish before the first lesson (design)

Status: **agreed with Roy in chat on 30 November 2026; this written version still needs Roy's approval** before the plan.

Roy asked Gemini for a second opinion on the game and brought back eight suggestions with mockup pictures. Claude reviewed them against the code, and Roy and Claude agreed the changes below. Items marked **(Claude's call)** were stated to Roy without objection, or are details Claude filled in. Everything else Roy said or chose.

It is built on the same branch as batch 9 (`2026-11-30-host-screen-design.md`), after it, and both go to **one deploy preview**. Roy: "No rush, we build until it is good enough."

Things Roy can open:
- the boom, to listen to: https://claude.ai/artifact/JDgndCPVYtQfY2eqjNo4MZ (private page; row 2 is the build for the game);
- Gemini's mockup pictures are in the chat only, not in the repository. They show the Workshop theme; small AI mistakes in them (four-letter names in the 24-seat picture) are not part of the design.

## 1. Why
The game has not been in a real lesson yet. Before it is, Roy wants the rough edges that would cost a weaker 13-year-old ESL learner time or confidence smoothed: a boom that overloads the speakers, past words too small to read from the back, example words that look like they belong to the new letters, a refused word that vanishes so a typo must be typed again, and a waiting screen that looks like a turn.

**Success:** a student always knows whose turn it is, can fix a typo in a keystroke or two, and can read every word on the projector from the back of the room; the boom is warm and never startles.

## 2. Goals, non-goals, anti-goals
**Goals:** the eight changes in section 4.

**Non-goals**
- No change to how a game is played, scored or won, or to which words count.
- The finale and the award cards are not touched (`finale.js`, `render-finale.js`, the finale section of `style.css`, including `bottom: 7vh`).
- `bomb.js` is not touched.

**Anti-goals**
- Anything private on the projector or the ⚙ overlay (scores, ghost points, silent or ghost words).
- A style that works in Workshop only: every colour comes from the theme variables, and each change is checked in Workshop, Enamel and Night fuse.
- Slowing a fast typist down.

## 3. Approaches
- **Past words on the projector:** plain text (chosen) or keep the small tiles and only tune sizes. Tiles for every past word are what make long words collide in two-ring games and are hard to read from the back; plain text fixes both and makes tiles mean "happening now".
- **A refused word:** (A) keep the text in the box until the server answers; (B, chosen, Claude's call agreed by Roy) empty the box on Enter as today, and put the word back only if it is refused and the student has not started typing again. A keeps a fast typist's next word tangled with the last one; B changes nothing for a correct word.
- **Long names:** (A) cut with "…" at a fixed width (Gemini's idea); (B, Roy's choice) one line always, shrink the text first, cut only as a last resort. Students find their seat by name, so cutting comes last.
- **The boom:** Gemini's recipe (Roy's choice, by ear) replaces the six candidates parked in `2026-11-30-boom-lab/`.

## 4. The design

### 4.1 The boom (`public/app/sound.js`)
`explode()` becomes three layers, all into the master gain, built only from the nodes `sound.js` already uses. `t` is the start time; ramps are exponential and start from `SILENT`.

| Layer | Source | Filter | Gain |
|---|---|---|---|
| Snap, 0–40 ms | 0.04 s of white noise | band-pass 950 Hz, Q 1.1 | to 0.16 at t + 3 ms, to silent at t + 0.04 |
| Body, 0–320 ms | triangle wave, 150 Hz falling to 46 Hz at t + 0.22 | none | to 0.26 at t + 6 ms, to silent at t + 0.32 |
| Blast and embers, 0–800 ms | 0.80 s of crackle noise, made once and kept | low-pass, Q 1.6, 1200 Hz falling to 120 Hz at t + 0.42 | to 0.22 at t + 8 ms, to silent at t + 0.80 |

The crackle noise, per sample: `acc = 0.92 * acc + 0.28 * (Math.random() * 2 - 1)`; `crackle` jumps to 1 with probability 0.0010 and is multiplied by 0.9985 each sample; the sample is `acc * (0.75 + 0.70 * crackle)`.

The combined peak is about 0.43 (measured on Gemini's file), with no clipping, and Quiet scales it through the master as today. `FALL_DELAY_MS` stays 350. Roy compared this build with Gemini's file and today's boom on the listening page and confirmed it.

### 4.2 Names on one line
- A name never wraps: seats on the projector and the laptops, the lobby, and the name at the top left of a laptop.
- A long name gets smaller text, in steps by its length (names are 2 to 16 characters), down to the Ruling 12 minimums at 1920×1080 (32 px with 16 or fewer seats, 24 px with 30). Only a name that still does not fit at the minimum is cut with "…".
- **Big games (21 to 30 seats): open, Roy to choose.** Names there are already at the 24 px minimum, so there is no room to shrink; see "Open question" at the end of this section.
- The same steps apply on the laptops, in proportion (Claude's call: a long name may shrink to about 0.7 × its normal size with one ring before it is cut).
- The finale's ring shows the same seats, so its names follow the same rule (Claude's call: otherwise a name would re-wrap the moment the results appear). The finale's layout and the award cards are still not touched; its e2e checks are run again.
- The e2e check "names are never smaller than before" (6 seats at least 39.8 px, 15 seats at least 32.2 px, with "Kristian Johnsen") is loosened to the Ruling 12 minimums for long names; short names keep today's sizes.
- A cut is a last resort and should be rare: the builder checks 16-character names such as "Kristian Johnsen" at 15, 20, 24 and 30 seats and reports to Roy which, if any, are cut.
- The old rule in `style.css` ("never cut short … a long name wraps") is replaced by this one.
- **Open question for Roy:** in games with 21 to 30 students, what happens to a long name: (a) it may go a little under 24 px (to about 20 px) before it is cut, (b) it is cut with "…" at 24 px, or (c) big games keep today's two lines.

### 4.3 Past words as plain text on the projector
- **Tiles mean live:** the prompt on the bomb, the spotlight typing under it, typing under a seat in two-ring games, the flying word, and the example words under the bomb keep their tiles.
- **Plain text means history:** on the projector, each seat's last word is plain text on the background in the names' colour (`--names`), with the letters that answered the prompt bold in the highlight colour (`--spark`). No box, no border.
- Size: 0.8 × the seat's normal name size (not a name shrunk under 4.2) or more, the Ruling 12 figure for last words. A long word shrinks so it stays clear of the neighbouring seats, and staying clear wins when the two rules disagree (Claude's call); words up to 16 letters must not touch a neighbour at 15, 20, 24 and 30 seats. That closes the "13 letters in two rings" issue in `docs/improvements.md`.
- The correct word still flies from the spotlight as tiles and lands as text (Claude's call; the builder makes the hand-over look clean, a short cross-fade is fine).
- In Night fuse `--spark` is red, so the highlighted letters are red there. The builder checks the contrast of both colours on the stage in all three themes (at least 4.5:1) and tells Roy if a theme needs its own colour.
- **The laptops' circle:** not decided. After the projector is built, Claude makes two screenshots of the laptop screen at 15 students, (A) plain-text past words and (B) today's small tiles, and Roy picks. The circle renderer takes an option for it, so either answer is one line.

### 4.4 "Could have said"
- The label names the letters that were missed: `FOR "APP" · COULD HAVE SAID` for a contains prompt, `STARTS WITH "APP" · COULD HAVE SAID` and `ENDS WITH "APP" · COULD HAVE SAID` for the others.
- The words are shown shortest first; equal lengths keep the picked order. Which words are picked does not change (beginner words first, as in batch 6).
- The letters that answer the prompt are highlighted in each example word (the matched tile, as for a played word).
- With two rings the projector keeps the examples on its bottom line as text: it gets the same label and highlighting, for example `For "GI", could have said: begin, giant, original`.
- When they disappear is not changed (Claude's call): under the bomb (Classic, one ring, live typing on) they go when the next player starts typing; the two-ring bottom line stays until the next explosion and Everyone at once keeps its timer, as today. Neither of those can sit on top of the spotlight, and the new label removes the confusion with the new letters.
- The engine sends the exploded prompt with the examples (a new `examplesPrompt` beside `examples` in the views). Nothing else changes in the engine for this.

### 4.5 The ghost screen
- The top-right corner shows "Ghost points 3" in place of the frozen score. This is the student's own laptop, so nothing private reaches the projector.
- The row of pills under the box goes. In its place, at most one small pill:
  - comebacks off in the settings: nothing;
  - a comeback possible: today's pill with the pips and "2 more words" (Claude's call: the pips stay, they show progress by shape);
  - comebacks on but no longer possible for this student (used, or too few players left): "Comebacks closed".
- The laptop's view gets one more field to tell "off" from "closed" (`comebackOn` in the ghost activity's view). No rule changes.

### 4.6 Waiting or your turn
- **Waiting and ghost:** a calm box with a muted border and a lower-contrast surface, and the placeholder "Answer silently..." (when silent answers are off, "Wait for your turn", as the hint says today).
- **Your turn:** a glowing border in the highlight colour, a brighter surface, a bold "YOUR TURN!", and one short pulse as the turn begins. With reduced motion there is no pulse; the glow and the words stay.
- **A clean box:** when the letters on the bomb change, the laptop's box is emptied and keeps the focus (Claude's call: on every new prompt, not only at the start of a turn; the server already forgets the typing then, and old text can never fit new letters). So a turn always starts with an empty box.

### 4.7 A refused word
- When the server refuses a word for one of the reasons in the table, the word goes back into the box with the cursor at its end, not selected, if the box is still empty and the letters on the bomb have not changed since it was sent. If the student has already typed something new, nothing is put back.
- The projector needs no change for this: the laptop does not tell the server that the box emptied on Enter, so the spotlight keeps showing the refused word, and the two screens agree once it is back in the box.
- A blocked word is never put back (Claude's call).
- **Esc** empties the box and tells the server, so the spotlight empties too. On the student's own turn a small "Esc to clear" stands beside the refusal message; while waiting or as a ghost Esc works but there is no hint.
- Spaces round a word are ignored (already so; the builder confirms the server does it too and adds a test).
- The messages under the box:

| Why | Message |
|---|---|
| The prompt is missing (contains) | `Needs "IND"` |
| The prompt is missing (starts, ends) | `Must start with "IND"`, `Must end with "IND"` |
| Already played | Already used |
| Not in the dictionary | Not in our dictionary. Check the spelling |
| Letters outside A to Z (æ, ø, å, é) | English letters (A–Z) only |
| Blocked | Let's keep it friendly. Try another word (unchanged) |
| A correct word | ✓ +1 point, ✓ +1 ghost point (unchanged) |

### 4.8 "Your game"
- The card's two word headings name the prompt: `YOUR LONGEST · for "TIO"` and `YOUR RAREST · for "CEP"` (with "starts with" and "ends with" as in 4.4, Claude's call), and the letters that answered it are highlighted in the word.
- The engine keeps the prompt with every word a player's summary can show (turn, silent and ghost words) and the summary carries it for the two words. The summary goes to its owner only, as today.

## 5. Rules and guards
- Privacy: the projector's and the overlay's views get nothing new except `examplesPrompt`, which the class already saw on the bomb.
- Student input: every new piece of text (the label's prompt, the example words, the put-back word) goes through `esc()`; junk views must not break a renderer.
- Tests that will need care: `tests/client/sound.test.ts` (the new layers and envelopes); the e2e checks in `tests/e2e/game.e2e.ts` that measure seats ("two rings for 24 players", name sizes, the student oval arrow, "the countdown number sits clear of the rim"), since past words are no longer tiles on the projector and names no longer wrap; `tests/client/bomb.test.ts` must pass untouched.
- `npm test`, `npx tsc -p tsconfig.json` and `npm run test:e2e` pass; `npm run screenshots` is refreshed; `README.md`, `docs/improvements.md` and `CLAUDE.md` are updated.

## 6. Left to the builder
Exact sizes, steps and timings within the rules above; how the client matches a refusal to the word it sent; class and function names; where the shortest-first sort lives; the pulse's look.
