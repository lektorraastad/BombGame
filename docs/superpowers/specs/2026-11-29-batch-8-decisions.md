# Batch 8, the end of the game: what Roy has already chosen

Status: notes from before the batch 8 design, 29 November 2026. **Superseded:** the approved design is `2026-11-29-top-three-fuse-design.md`, and batch 8 went live on 29 November 2026 (PR #10). Keep this file as the record of Roy's choices and the mockups.

Roy chose all of this from mockups in the batch 7 chat (28–29 November 2026). Don't ask him again about anything marked "chosen". Items marked **(Claude's proposal)** were put to Roy, and he raised no objection, but he hasn't explicitly confirmed them.

The mockups are in `2026-11-29-batch-8-mockups/`:
- `01-laptop-results-animation.gif`: the chosen animation (a laptop, about 8 s).
- `02-laptop-results-end.png`: how it ends.
- `03-your-game-card-locked-in.png`: the "Your game" card, already live since batch 7.
- `04-big-screen-animation.gif`, `05-big-screen-end.png`: the big-screen mockup put to Roy on 29 November: the ring fades and the award cards come in below. **Chosen by Roy on 29 November** over the alternative. `06-big-screen-alternative-beside.png` is the alternative (the circle moves left, the cards beside it). Source: `source/big.html` (`?side` for the alternative).
- `07-big-screen-whole-end.mp4` (and `.gif`): the whole end on the big screen in real time, with a caption clock (not part of the design): the last turn, the explosion at 1.8 s, the 1.5 s hold, the fuse, the winner, the award cards for 10 s, then "Words we played" at about 23 s. Source: `source/whole.html`. **Roy approved this timing on 29 November** ("This looks good!"): the results start 1.5 s after the last explosion, the award cards come in about 9 s later, and the word wall 10 s after the cards (about 20 s from the explosion). Knocked-out students stay faded at the start, as in the game (the mockup shows them bright).
- `08-big-screen-whole-end-with-sound.mp4`: the same with sound option A, made with the game's own sounds (`sound.js`) plus a mockup fizz: tick-tock, the explosion and the falling note, then a soft fizz while the flame runs (quieter as it slows), a chime as third and second place arrive in the middle, and the win tune on the winner's burst. Source: `source/audio.js`. **Roy liked all of these sounds (29 November) but wants a more special win tune.**
- `09-win-tune-ideas.mp4`: the winner's moment six times, 4 s each: today's win tune, then five ideas (`source/tunes.js`): 1 the chime grown up, 2 the bomb holds its breath, 3 the winner's own tune (a note per letter of the name), 4 fuse to fireworks, 5 "Word-fi-re". **Roy chose 3, the winner's own tune, on 29 November.**
- `source/`: the throwaway pages it was made from. They are a reference for sizes and timing, not product code. To open them, run `node docs/superpowers/specs/2026-11-29-batch-8-mockups/source/server.mjs` and visit `http://localhost:4599/mock/lb-2.html?anim`.

## Chosen
1. **Show the top three**, not only the winner, at the end of a game.
2. **The circle stays.** The results happen in the game's own circle: every student stays in their seat, everyone else dims, and the top three light up and get a place tile (1, 2, 3).
3. **A fuse runs round the ring.** A lit fuse is drawn round the ring of seats. The flame runs one lap and burns it, leaving a dotted ash trail. Each seat hops slightly as the flame passes, and dims unless it is in the top three. The flame slows down near the end.
4. **The flame never reveals places by luck.** It starts at the winner's own seat and runs a full lap back to it, so the winner is always last. It runs in whichever direction meets third place before second place. One of the two directions always does.
5. **The top three gather in the middle as the flame passes them.** When the flame reveals third place, that student walks from their seat to the lower right of the middle. Second place walks to the lower left. At the end of the lap the bomb disappears, and the winner walks into the centre, larger, where the bomb was. Each student's seat is left as an empty dashed circle.
6. **Names turn into letter tiles.** As each of the three arrives in the middle, their name plate shrinks away and their name pops in as letter tiles, one letter at a time, each with a flash of yellow.
7. **No trophy.** Roy didn't want the trophy dropping onto the winner.
8. **The winner's name stays lit and lifted, with a burst.** The winner's tiles stay yellow (the theme's spark colour), and the whole name jumps up and stays raised, like the matched letters in a word. At the same moment, a ring of small yellow letter tiles pops outwards and fades, with a soft warm light. This is mockup "2, all at once", chosen over "lift, then burst" and "letters rain down".
9. **Both screens.** The animation plays on the big screen for the whole class, with sound. After it come the award cards, then the "Words we played" wall, as batch 5 does today. Each laptop shows the same animation beside the student's own "Your game" card. Roy chose option A, "both screens", over "laptops only".
10. **Built as its own batch** after batch 7, which went live on 29 November 2026.

## Claude's proposals (Roy didn't object)
- **How second and third place are worked out:** by the order students were knocked out.
  - Second place is the last student knocked out, and third is the one before.
  - In Everyone at once, students knocked out in the same round share a place.
  - If a ghost comes back and is knocked out again, the later knock-out counts.
  - If the host ends the game early, there is no winner and no places, as today.
  - Places are never shown with points, so the projector rule (no scores) holds.
  - This adds a small piece to the engine: a knock-out order kept per game, and places in the results view. Batches 4 to 7 changed no game logic; this one does, so it needs engine tests.
- **Fewer than three students** show only the places that exist. **A shared win** puts all winners in the centre, and the flame still meets third place first.
- **More than 20 students** are seated on two rings (`circle-geometry.js`). The fuse should weave between the two rings in seat order.
- **The lap takes about three seconds** with 15 students, and stays the same length with 30.
- **On the laptops** the animation plays once, then stays still, beside the "Your game" card.

## Settled while designing (were open)
- **How the animation and the award cards fit on the big screen: chosen by Roy** (the cards below, `04`/`05`, timing approved in `07`). Before that it was open: Today the projector shows "Game over", the winner's podium and up to four award cards. After 10 s (`WORDS_STEP_MS` in `src/engine/room.ts`), or on Show words, it shows the words wall. The fuse animation is about 8 s, so the 10 s timer and the order (animation, then awards, then words) need deciding.
- **Sound on the big screen: chosen by Roy on 29 November** (sound option A, `08-…mp4`): tick-tock, explosion and falling note as today; a soft fizz while the flame runs, quieter as it slows; the correct-word chime as third and second place arrive in the middle; and, in place of batch 4's fanfare, **the winner's own tune** (idea 3, `09-…mp4`, `source/tunes.js`): a note per letter of the name as its tiles pop in, from a five-note scale (C D E G A over two octaves, letter a = 0, mod 10), then on the burst the name's first and last notes over a C chord. Its volume is matched to the other sounds when built. Laptops stay silent.
- **Reduced motion:** the end state only, with no lap.
- **The laptop's winner card** (live since batch 7) is replaced by the animated circle. The "Your game" card stays.

## Where the code is (as of 29 November 2026)
- **Big screen:**
  - results: `renderResults`, with `awardsStep` and `wordsStep`, in `public/app/render-results.js`;
  - the 1.5 s hold after the last explosion: `RESULTS_HOLD_MS` in `public/app/motion.js`;
  - the win moment: `podium` and `winBurst` in `render-results.js`.
- **Laptops:** `results()` in `public/app/render-player.js` (the two cards from batch 7).
- **The circle:**
  - `renderCircle` in `public/app/render-circle.js`;
  - seat positions in `public/app/circle-geometry.js`;
  - the bomb's flame drawing in `public/app/bomb.js`.
- **Winners:** `finish(winners)` in `src/engine/room.ts`, with Classic's `endIfDone` and Everyone at once's `finishRound` in `src/engine/modes/`. Views are built in `src/engine/views.ts`.
