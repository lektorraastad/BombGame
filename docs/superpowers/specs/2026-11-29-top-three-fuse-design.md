# Bomb game: the top three and the fuse (batch 8)

Status: approved by Roy, 2026-11-29.

Batch 8 builds on batch 5, the end of the game (`2026-11-28-end-of-game-design.md`), and batch 7's laptop results (`2026-11-28-first-impressions-design.md`). Read `docs/design-principles.md` before any visual work.

Roy chose everything here from mockups in the batch 7 chat and in this one. The record of those choices is `2026-11-29-batch-8-decisions.md`, and the mockups are in `2026-11-29-batch-8-mockups/`. Items marked **(Claude's call)** are proposals Roy hasn't confirmed. Everything else Roy chose.

The mockups to build from:
- `04-big-screen-animation.gif` and `05-big-screen-end.png`: the big screen, with the cards below.
- `07-big-screen-whole-end.mp4`: the whole end in real time.
- `08-big-screen-whole-end-with-sound.mp4`: the same with the chosen sounds.
- `09-win-tune-ideas.mp4`: the win tunes; Roy chose idea 3.
- `01-laptop-results-animation.gif` and `02-laptop-results-end.png`: the laptop.
- `source/`: the throwaway pages, the reference for every size and timing below. `big.js`, `whole.js`, `audio.js` and `tunes.js` are the big screen. `ending.js`, `gather3.js`, `lit.js` and `lb-2.html` are the laptop.

## 1. Why
Today a game ends with one winner on a plain screen. Roy wants the end to celebrate more of the class: the top three, revealed by a lit fuse running round the circle the class has been sitting in all game. It should feel like the game's own ending, in the game's own look (letter tiles and a lit fuse), not a generic winner screen.

**Success:**
- The class watches the fuse go round and cheers as each of the top three steps into the middle.
- The winner's moment is the biggest, and the winner gets a tune of their own.
- The award cards and the word wall still follow, so batch 5 isn't lost.

## 2. Goals, non-goals, anti-goals
**Goals**
- Places 1, 2 and 3 at the end of a game, worked out by the engine.
- The fuse animation on the big screen, then the award cards below, then the word wall.
- The same animation on each laptop, next to the student's "Your game" card.
- New sounds on the big screen: a fizz, chimes for the places, and the winner's own tune.

**Non-goals**
- No change to how a game is played, scored or won. The places only describe a game that has already ended.
- No change to the award cards, the word wall, Show words, Copy words or the "Your game" card, apart from when the cards and the wall appear.
- No sound on the laptops.

**Anti-goals**
- **Places revealed by luck.** The winner is always revealed last.
- **Any number on the big screen that works as a score.** Places are shown as 1, 2 and 3, never with points.
- **Anyone shown in last place.** Only the top three get a place.
- **An animation that holds up the lesson.** Show words skips it, and Play again works as today.
- **A trophy.** Roy didn't want one.

## 3. Approaches
| | What it is | Trade-off |
|---|---|---|
| **A. The engine works out the places, and each screen plays the animation itself (chosen)** | The results view gets the places. Each screen times the animation from when the results arrive, the same way batch 4's win moment works. The server's timer for the word wall gets longer. | It's a small engine change, and every screen agrees on the places. A screen that loads in the middle of the results shows the end picture. |
| B. The ceremony is its own step on the server | The server steps through "ceremony", "awards" and "words", and the control panel gets a Skip button. | It's a bigger engine change, and Show words already skips the ceremony. |
| C. Each screen works out the places itself | No engine change. | The views don't carry the knock-out order, so the screens could disagree. |

Roy chose A on 29 November 2026.

## 4. The places (engine)
- **Knock-out order:** the engine remembers, for each game, when each student was knocked out (their lives reached 0). It counts knock-out moments, not seconds:
  - In Classic each explosion is one moment.
  - In Everyone at once one round's explosion is one moment, so students knocked out in the same round share it.
- **A ghost who comes back** and is knocked out again counts from the later knock-out.
- **First place:** the winners, as today (`finish(winners)`). Everyone at once's shared win, when the last students all go out in the same round, stays a shared first place.
- **Second and third place:** the students knocked out at the latest moment are second, and those from the moment before are third. Students who share a moment share the place.
- **Shared places and numbering (Claude's call):**
  - Two students sharing second place means there is no third place. Places follow the usual way of counting (1, 2, 2), so no student is ever called third when two were ahead of them.
  - A shared first place pushes the places down the same way: two winners means the next student is third.
- **After a shared win** in Everyone at once, the winners are never also counted for second place.
- **Who can get a place:**
  - Only students still in the room at the end. A kicked student is skipped, and the next student moves up.
  - Students who were never knocked out and didn't win get no place. That can only happen when the game ends early, and then there are no places at all.
- **The host ends the game early:** no winner and no places, as today.
- **Fewer than three students in the game:** only the places that exist.
- **In the results view:** `results.places` lists `{ id, place }` with place 1, 2 or 3, in seat order within each place. It's in the projector view and every player view, because it's public, like the winner. It carries no points.
- **Tests (test-first):**
  - Classic.
  - Everyone at once with a shared place and a shared win.
  - A ghost's comeback and a later knock-out.
  - A kicked student.
  - The host ending the game.
  - Two-student and three-student games.
  - The 1, 2, 2 rule.

## 5. The big screen
The times below are from the moment the results appear, which is 1.5 s after the last explosion (`RESULTS_HOLD_MS`, unchanged). They are the mockup's times, which Roy approved by watching `07-big-screen-whole-end.mp4`.

### 5.1 The fuse (0 to 4.8 s)
- **The circle stays.** It's the game's own circle (`renderCircle`'s seats and layout), with the bomb in the middle, unlit.
  - Students already knocked out keep their faded look. The mockup shows them bright, but Roy agreed the game keeps them faded.
  - The top three were knocked out too (except the winner), so they start faded and light up when the flame reaches them.
- **The fuse:** a lit fuse is drawn round the ring of seats, in the theme's tile colours. A flame (the theme's lives and spark colours, flickering) burns along it and leaves a dotted ash trail.
  - It starts at the winner's seat and runs one full lap back to it, so the winner is always revealed last.
  - It runs in whichever direction meets third place before second place. One of the two directions always does when each place has one student.
  - **With shared places (Claude's call):** pick the direction in which the last third-place seat comes before the first second-place seat. If neither direction does that, pick the direction that meets a third-place seat first.
  - **A shared win (Claude's call):** the lap starts and ends at the first winner in seat order. The other winners light up as the flame passes them, but they walk to the middle at the end, with the first.
- **Speed:** the flame waits 0.4 s, then takes 4.4 s for the lap. It covers 86% of the way in the first 70% of the time, then slows down for the last part.
  - The lap takes the same time with 30 students as with 15.
  - With two rings (more than 20 students), the fuse weaves between the rings in seat order.
- **As the flame passes a seat:**
  - The seat hops slightly (0.32 s, about 8 px).
  - A seat that isn't in the top three dims (0.6 s).
  - A top-three seat grows (about 1.8 times), its place tile pops in above the emoji (a tile with 1, 2 or 3), and a yellow ring pulses out from it once.

### 5.2 The top three gather in the middle
- **Third place:** 0.5 s after the flame passes, the student walks from their seat to the lower right of the middle (0.9 s).
  - Their name plate shrinks away, and their name pops in as letter tiles, one letter every 75 ms, each with a flash of yellow.
  - Their seat is left as an empty dashed circle.
- **Second place:** the same, walking to the lower left.
- **At the end of the lap:**
  - The flame goes out (4.8 s).
  - The bomb shrinks away (5.0 s).
  - The winner walks into the middle, larger, where the bomb was (from 5.4 s).
  - Their name pops in as tiles, and the tiles stay yellow (the theme's spark colour).
- **The burst (7.35 s):**
  - The winner's whole name jumps up and stays raised, like matched letters.
  - A ring of 16 small yellow letter tiles ("WORDFIRE" twice) pops outwards and fades (0.95 s).
  - A soft warm light comes up behind the winner, and a yellow ring spreads out once.
- **More than one student in a place (Claude's call):**
  - They stand side by side in that place's spot, smaller.
  - At most six students fit in the middle. If more would be there, the lower places are left out, lowest first.
  - **The engine does this cut,** so `results.places` only lists the places that are shown. Every screen then agrees: a student whose place was cut is treated like everyone else in the ring (dimmed, with no tile and no chime), and their laptop shows no place either. This can only happen in Everyone at once with big shared places, which is rare.
  - If the winners alone are more than six, the middle shows the winners only, in rows, as `p-winners` does today.

### 5.3 The award cards (from 9.25 s)
- **The ring fades:** the dimmed seats, the ash trail and the empty dashed circles fade away (0.5 s). The top three move up together by about 13% of the screen height (0.9 s).
- **The cards:** the award cards come in below, one after another (0.45 s each, 0.16 s apart, starting at 9.95 s). They are exactly batch 5's cards: same content, order and look.
- **No awards** (no words were played): the top three stay where they are, and no cards come in.
- **"Game over" isn't shown** on this screen, and the trophy is gone. The logo stays at the top left. "Game over" was left out in the mockup Roy approved **(Claude's call)**.

### 5.4 The word wall
- It appears 10 s after the cards start coming in, so about 20 s after the results appear and about 21.5 s after the last explosion. Roy approved this timing.
- **Server timer:** `WORDS_STEP_MS` becomes 21.5 s when the game has places.
  - When there are no places (the host ended the game, or nobody won), it stays 11.5 s **(Claude's call)**.
- **Show words** still moves to the wall at any time, cutting the animation short. The wall itself doesn't change.

### 5.5 No winner
When the host ends the game early there's no animation. The screen is batch 5's step 1 as today: "Game over", "No winner this time", then the cards.

## 6. Sound (big screen only)
Roy chose these from `08-big-screen-whole-end-with-sound.mp4` and `09-win-tune-ideas.mp4`. Everything follows the Sound button (Normal, Quiet, Off), as today.

- **Unchanged:** the tick-tock, the explosion and the falling note for the lost heart.
- **The fizz:** soft, crackling noise while the flame runs, quieter as the flame slows down, and out with the flame. The mockup's settings are a reference:
  - band-passed noise around 4.2 kHz;
  - a crackle now and then;
  - a level of 0.05, falling to 0.02 at the end, against the chime's 0.18.
  - It stays in the background, well under the chimes.
- **The chime** (the correct-word chime, unchanged) plays as third place's name, then second place's name, pops in.
- **The winner's own tune:** it replaces batch 4's fanfare on the big screen.
  - **One note per letter** as the winner's tiles pop in (every 75 ms, a triangle note of 0.16 s), from a five-note scale over two octaves: C5 D5 E5 G5 A5 C6 D6 E6 G6 A6.
  - **Which note:** the letter's place in the Norwegian alphabet (a = 0 … z = 25, æ = 26, ø = 27, å = 28), counted round the ten notes (place mod 10). Letters with accents count as their plain letter (é as e). Digits, symbols and other characters are skipped. **(Claude's call, from what Roy saw.)**
  - **At most 12 notes.**
  - **On the burst:** C5 and G5 with the name's first and last notes, held for 0.9 s.
  - **A name with no letters** gets only the chord, with C6 as its top note.
  - **A shared win:** the winners' names joined in seat order, still at most 12 notes **(Claude's call)**.
  - **Volume:** the loudest moment is no louder than today's fanfare. The chord's notes are quieter than the single notes (about half) so the chord doesn't stack up.
- **Silence:** for the award cards and the word wall.

## 7. The laptops
- The batch 7 winner's card is replaced by the same animation in the student's own circle, beside the "Your game" card, as in `01-laptop-results-animation.gif` and `02-laptop-results-end.png`.
  - The student's own seat keeps its usual marking.
  - "Game over. Waiting for the next game…" stays under them.
  - It plays once and then stays still on its end picture, with the top three in the middle and the ring still shown. Laptops have no cards step and no wall.
- The "Your game" card doesn't change.
- **No winner** (the host ended the game): the left card stays batch 7's winner card, which already shows "No winner this time" with no trophy. Only the "Your game" card is beside it **(Claude's call)**.
- **Narrow screens** (under 1100 px): the circle sits above the card, as the two cards stack today.
- **No sound** on the laptops, as today.

## 8. Every screen
- **When the animation plays:** from when the results arrive, after the projector's 1.5 s hold, as batch 4's win moment is timed today (`motion.js`).
  - A screen that loads, reloads or reconnects during the results shows the end picture without playing anything. On the projector that means the end picture with the cards, straight away.
  - The view carries no results clock, so a screen can't tell how far into the results it is. That's fine for a classroom, so there is no engine change for it **(Claude's call)**.
- **Reduced motion:** the end picture only, with no lap, no walking and no burst. On the big screen, the cards are shown straight away. The winner's tune still plays once, without the fizz or the chimes **(Claude's call)**.
- **Themes:** every colour comes from the theme's named colours (`--tile`, `--tile-edge`, `--spark`, `--lives`, `--muted`, `--plate`, `--stage-light` and so on), never typed in.
- **Projector rule:** the places are shown only as tiles with 1, 2 and 3, with no points or scores. The ⚙ overlay shows nothing new.
- **Escaping:** every name goes through `esc()` as today, including names drawn as tiles.

## 9. Constraints
- **Pure renderers:** they return escaped HTML, and only the `*-page.js` files touch the page (`CLAUDE.md`). The animation should be drawn from the elapsed time, as `podium()` and `winBurst()` do today with negative animation delays, so a redraw in the middle of the animation never restarts it.
- **The mockup source is a reference, not product code.**
- **Older school laptops** must keep up with 30 seats. Prefer transforms and opacity, and test a 30-student game.
- **No deploy on a lesson day.** Roy tries it on a deploy preview first.
- **Engine tests are test-first** (section 4). The client gets unit tests for the pure parts:
  - the lap's direction and timing;
  - the notes for a name;
  - the HTML at a given time.
- **End-to-end:**
  - the top three on the projector;
  - Show words in the middle of the animation;
  - a reload during the results.
- **Screenshots:** `npm run screenshots` gets the new end pictures (projector and laptop, every theme).

## 10. Left to the builder
- How the client code is split into files (for example a new finale module next to `render-results.js`), and how `motion.js` tracks the longer moment.
- The exact sound code for the fizz and the tune, within section 6.
- The exact sizes at 1920×1080, scaled from the mockup, which is drawn on a 900 × 520 px ring at 1.85×.
- How the server timer chooses between 21.5 s and 11.5 s.
- Updating `README.md`, `docs/design-principles.md` (the agreed layout and the moments) and `CLAUDE.md` when the batch is done.

## 11. Changes while building (Claude's calls)
- **Two rings:** the fuse is one smooth oval midway between the two rings, and each seat is passed when the flame reaches its angle (no zigzag between the rings).
- **Two rings, dim seats:** the dimmed seats fade further, to about 0.2, as the winner walks in.
- **Two rings, big screen:** the top three grow back to the one-ring size as the cards come in.
- **Two rings, laptop:** the top three have their own spots inside the inner ring, because the laptop's ring never fades.
- **The winner's tune:** one winner's notes play as each letter's tile pops in, and digits and symbols leave a gap. A shared win joins the winners' names in seat order and plays the notes one after another every 75 ms from 6.4 s, at most 12.
- **The flame** is drawn in a second picture layer above the seats, so it is never hidden behind a seat.
- **Laptop dim seats:** the emoji sits over the name, with no "out" line.
- **The place tile** has a small gap from the emoji.
- **A screen that draws late** (a hidden tab, a slow laptop) skips the chimes, notes and chord whose moment has already passed, rather than playing them late, and shortens the fizz to the part of the lap that is left (it is skipped only when the lap is over).
- **No finale sound over the word wall:** if Show words is pressed during the 1.5 s hold, the results first show as the wall, in silence.
- **The flame's flicker stops once the flame has gone out** (about 5.1 s), so the end picture is completely still.
