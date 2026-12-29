# Improvements to make

Roy's notes after testing the redesign at home (25 November 2026), with leads for the builder. Each one needs a short design that Roy approves before any building, as usual.

## 1. A smaller bomb, with bigger names and typing

**Done in batch 2 (live 2026-11-27).** The bomb is smaller, the names are bigger, and the current player's typing shows large under the bomb (the spotlight). Design: `docs/superpowers/specs/2026-11-26-spotlight-layout-design.md`.

**Roy:** "The bomb should be a bit smaller, to allow for the students' names and what they are typing to be bigger."

**Leads:**
- The sizes are in `public/app/style.css`: the bomb, the seat names and the last-word and typing tiles, on the projector and on student screens. They depend on the seat count (up to 10, 11–16, 17–20, and two rings above 20).
- The current minimums are in the redesign plan's Ruling 12, at 1920×1080:
  - prompt tiles at least 110 px;
  - names at least 32 px with 16 or fewer seats and at least 24 px with 30;
  - last-word tiles at least 0.8 × the name.
  
  A smaller bomb frees room to raise the names and typing.
- The prompt letters sit on the bomb, so they must stay readable from the back of the room when the bomb shrinks.
- **Guards:**
  - the e2e tests "two rings for 24 players" and "the countdown number sits clear of the rim", and the student oval arrow check, in `tests/e2e/game.e2e.ts`;
  - the arrow geometry test in `tests/client/bomb.test.ts`. The arrow must not reach the inner ring.
- This is design work, so it must not change game logic. The bomb lives only in `public/app/bomb.js` (see `docs/design-principles.md`).

## 2. More even difficulty for the letters

**Done in batch 1 (2026-11-26).**

**Roy:** "The letters they are given to spell words with are sometimes very hard. We should think of ways to make the difficulty a bit more uniform."

**How it works now:**
- **Prompts:** they are 2–3 letter chunks, generated in `src/words/build.ts` (`generatePrompts`). Each one is counted against the **known** word list (about 8,500 words in `data/generated/`), not the full dictionary. A prompt is kept if at least 20 known words fit (`MIN_ANSWERS` in `src/engine/prompts.ts`).
- **Bands** (`BAND_RANGES` in `src/engine/prompts.ts`):
  - easy: 200 or more words fit;
  - medium: 60–199;
  - hard: 20–59.
- **Default:** the Difficulty setting is **Mixed**, which includes hard prompts with as few as 20 fitting words.
- **Prompt types:** contains, starts and ends. "Starts" and "ends" are likely harder than "contains" with the same count.

**Ideas to explore (not decided):**
- Make the default easier, or make Mixed lean towards easy and medium.
- Raise the floor, for example to 40 or more fitting words.
- Weight the count by how common the words are, since a word on the known list may still be rare for a 13-year-old ESL student.
- Use different thresholds per prompt type.
- Adjust as the game goes: start easy, then get harder.
- Look at real prompts before choosing: list a sample from each band and ask Roy which ones feel too hard.

## 3. A nicer ticking sound

**Done in batch 1 (2026-11-26).** Roy chose the tick-tock sound.

**Roy:** "The sound of the ticking bomb is a bit annoying and should be refined."

**How it works now:**
- `public/app/sound.js` → `tick(urgent)` plays a 50 ms **square wave** at 1180 Hz (1760 Hz when urgent), at gain 0.14 (0.22 when urgent).
- `countdown.js` calls it once a second, and 4 times a second in the last 3 seconds.
- Sound plays on the projector only (`host-page.js`), and there is a mute button.

**Ideas to explore:**
- Use a softer waveform (sine or triangle) and a lower pitch, for a clock-like "tock".
- Lower the volume.
- Tick less often, for example only in the last few seconds, or make the fast ticking quieter.
- Add a "Sound" setting (off, quiet, normal).
- Keep it generated with Web Audio. Avoid audio files unless they're openly licensed.
- Try a few versions and let Roy choose by ear.

## Possible future improvements
- **Plain-text past words on the laptops (option A).** On 30 November 2026 Roy compared two laptop screenshots at 15 students and chose small tiles (B) for each seat's last word, as today. He may want to try plain text (A) later: the same look as the projector since batch 10, with the prompt letters bold in the highlight colour, so tiles always mean "happening now" and the rows are shorter; the catch is that the highlighted letters are small on a laptop. **How to try it:** set `PAST_WORDS` to `"text"` in `public/app/render-player.js` (one line), on a branch with a deploy preview. Check the laptop at 15 and 30 students, in all three themes (Night fuse's red highlight is the weakest, see below), and update the e2e tests that look for tiles in the laptops' last words.
- **Points that make early knock-outs feel they did well.** Explored with Roy on 2 December 2026 and parked for later. The goal: students who go out early should still feel they did well, and strong students can have something extra to chase. Today a student's score (`p.score`: turn words plus silent answers) stops when they're knocked out, and ghost answers go into a separate pile (`ghostPoints`), so a student out first sees a small number even if they answered all game. The top three comes from the knock-out order, not points (`placesOf` in `src/engine/endgame.ts`). Claude's ideas, with 1, 2 and 3 recommended together:
  1. **Every word counts toward one total.** Turn words, silent answers and ghost answers go into one count, shown on the laptop all game ("Words: 14"), out or not. The others build on this.
  2. **A second top three, "Most words",** on the results beside the survival top three, ranked by that total, names only (no numbers). A student who went out first can still make it. It would likely replace or absorb today's "Most words" award.
  3. **A class total.** At the end the projector shows "Together we played 214 words!", and the next game in the same lesson shows "Last game: 214. Can we beat it?" One number for the whole class, never a student's own. The room would have to remember the last total in memory only.
  4. **Personal best on the laptop's private end card** ("14 words, your best today!"), within the same lesson.
  5. **Small private milestones** on the laptop at 5, 10 and 20 words ("10 words! 🔥").

  **Check with Roy first:** the rule says the projector never shows scores. The class total (one number for the class) and a names-only "Most words" top three were both meant to fit that rule, but Roy hasn't confirmed either.

- **Topic rounds with the class's own words.** Suggested by Claude on 2 December 2026; Roy saved it for later. Roy pastes in the words from the unit he is teaching (for example 30 words about the environment) when he creates a room. Those words could give bonus points, be picked first as example answers, or be the only answers for some prompts. This ties the game directly to what the class is learning. To settle in a design: where the words are typed (the Create screen or More settings), what using one does (bonus points, a spark, a mention in "Your game"), whether the list lasts only for that room (nothing is remembered between lessons today), and that blocked words still always win. Builds on the word checking in `src/engine/words.ts` and the example answers in `src/engine/room.ts`.
- **Learning from refused words.** Suggested by Claude on 2 December 2026; Roy saved it for later. After a game, each laptop's private "Your game" card lists that student's refused words next to the word they were close to ("becuase → because"), so a misspelling turns into a small spelling lesson. Private to the student, never on the projector. It would share the "close to a known word" check with the planned stats page (the counting in Roy's Project doc `future-ideas.md`), and the room would need to remember each student's refused words in memory until the results show.
- **A meaning round after the game.** Suggested by Claude on 2 December 2026; Roy saved it for later. After the "Words we played" wall, a short round where students match a few words from the wall to their meanings on their laptops. Needs a source of short, openly licensed, learner-friendly definitions for the words that can come up (the beginner and known words are the likely candidates), and a choice of how many words and how the answers are shown on the projector without showing any student's score.
- **A limit on how long one bomb can last (parked on 10 December 2026).** In Sudden death a correct word tops the fuse up to 4 s, with no upper limit, so a strong class could keep one bomb alive for a long time. Roy chose to try it without a limit first: "let's try that later if I have a problem with students keeping the bomb alive for too long". If that happens, the lever is in `src/engine/modes/classic.ts` (`onWord`, the top-up) with the numbers in `src/engine/sudden-death.ts`, for example a fuse that can't be topped up past a set time from when that bomb was lit.
- **Groups: left for later (21 December 2026).** From Roy's design (`docs/groups/groups-mode.md`): the final's announcement uses the game start's bell until Roy wants a sound of its own (`public/app/sound.js`); when "late joiners as ghosts" is built, a late joiner in Groups becomes a ghost in the smallest circle; and when hints are built, "the first 3 down to one heart" counts across all circles. The demo stays Classic.
- **A game-length clock for the host.** To know when to click Sudden death ("with about 4 minutes of the lesson left"), Roy might like a small clock on the game bar that shows how long the game has been going. Host only, never a score. Not designed yet.
- **Fewer full redraws (the lag, parked on 2 December 2026).** The projector (`public/app/host-page.js`) and the laptop (`public/app/player-page.js`) redraw the whole page every 100 ms while an animation runs (`motion.busy()`), and once more for each new view. Measured with a Playwright probe: 4–8 ms per redraw at normal speed. On a computer slowed 6× with 30 players it took 35–70 ms, with stalls up to about 100 ms just after a word. Turning off the 100 ms redraw cut the slow frames from 48 to 13 and roughly halved the stall. Roy tried the bot page (deploy preview, PR lektorraastad/BombGame#13) and didn't notice lag, so this waits until a classroom shows a freeze. The fix would redraw only what changed (the seats, the spotlight, the bomb) instead of the whole page.

## Done: the teacher side (built on the branch for PR #19, not live yet)
The shared host link, the welcome and Create screens, Copy link, "Host a game", the demo with computer players, the "For teachers" page with Tell Roy, players first in the control panel, the name box and the Sudden death time hint. Design: `docs/superpowers/specs/2026-12-10-teacher-side-design.md`. It goes live when Roy has tried all three parts on the deploy preview and merged.

## Known small issues (for later)
- **The game bar overflows with the ⚙ overlay open.** Measured on 10 December 2026: the bar is about 940 px wide (about 1116 px with Sudden death's armed hint at 28 to 32 students still in), but with the overlay open only about 846 px (1366 px wide screen) or about 760 px (1280 px wide) are left, so the bar runs off the left edge and under the overlay. It was already like this before the hint, which makes it about 170 px worse. Lead: `.host-bar` in `public/app/style.css` (about lines 990 to 997) has `white-space: nowrap` and no `max-width`.
- **Night fuse: the red highlight on past words is below 4.5:1.** On the projector a past word is plain text now, with the prompt letters bold in the highlight colour (`--spark`). In Night fuse that is red `#E8364F`, which is 3.98:1 on the stage (3.71:1 on the soft light behind the bomb); the other themes are 8.5:1 or more, and the word's own colour (`--names`) is 11:1 or more in every theme. The red letters are bold and at least about 24 px at 1920×1080, so they pass the 3:1 rule for large text, but not 4.5:1. If Roy finds them hard to read from the back, Night fuse could get its own colour for these letters (a lighter red or pink). Found on 30 November 2026 (batch 10).
- **Batch 8 (the top three and the fuse), found in the final review on 29 November 2026.** None of these can crash anything; each was judged fine to leave until a classroom trial shows otherwise.
  - **Speed on older laptops with 30 students** is untested on real hardware. If the finale stutters, the cheap levers are fewer fuse path samples (`SAMPLES` in `public/app/finale.js`, now 240) and dropping the grayscale filter on the dimmed seats (`style.css`, the finale section).
  - **A tall award card** (a six-to-eight-way tie) may reach the lifted second and third place names, because the cards are anchored to the bottom (`bottom: 7vh`, finale section of `style.css`).
  - **The host kicks someone during the lap:** the lap is planned again, so the picture jumps.
  - **Sound set to Off when the finale starts, then switched on:** the finale stays silent, because its sounds are scheduled once.
  - **Code tidiness:** `hearts()` is copied from `render-circle.js` into `render-finale.js`; the finale's seat sizes repeat the game's seat sizes as literals; `ringRadii()` in `finale.js` reads the ring sizes from `seatPosition` at fixed seat numbers, so it must change if `RINGS` in `circle-geometry.js` changes.
- **Batch 9 (the host screen), small issues found in the reviews on 30 November 2026.** None of these can crash anything or show anything private; each was judged fine to leave.
  - **A Mode or Setup click while students are joining** can now and then be lost, because each lobby view redraws the projector. Clicking again works. **Rarer since the teacher side** (built on the branch for PR #19, not live yet): the first Mode and Setup choice is now made on the Create screen before the room exists, so nothing redraws under the click. The corner buttons on the waiting screen can still lose a click while students join. A click on a name on the waiting screen is never lost (it acts on the press, and an end-to-end test clicks while players join).
  - ~~**Room locked during a game**~~: fixed in the wordfire.no batch (15 December 2026): the control panel's results have Lock room and Unlock room.
  - ~~**Keyboard focus after End game**~~: fixed in the refinements (28 December 2026).
  - ~~**Narrow control window with a mouse**~~: fixed in the refinements (28 December 2026).
  - **1280×720 with the ⚙ overlay open in the lobby:** the corners can overlap (the seats there overlapped before batch 9 too).
  - **The Start bomb is a `<button>` holding the bomb's drawing** (block and SVG content, which HTML allows only loosely in a button). Browsers draw it fine and its name comes from `aria-label`.
  - **Code tidiness:** `renderHostBar` relies on the view's `paused` flag for the paused phase; `rememberChoices` (`host-memory.js`) stores the mode without checking it (a bad one makes `readChoices` return nothing, which is safe); two stacked doc comments before `PARTNER` in `panel-page.js`; End's arm-and-confirm in `panel-page.js` has no unit test (the end-to-end tests cover it); a loose regex in `tests/client/host-bar.test.ts` and assertion order in `tests/engine/views.test.ts`; a stray blank line in `host-page.js`.
- **Batch 10 (polish), small issues found in the reviews on 30 November 2026.** None of these can crash anything or show anything private; each was judged fine to leave.
  - **The boom's test** checks the sound's layers but not the lengths of its noise buffers, nor that they are made only once (`tests/client/sound.test.ts`).
  - **The prompt with the example words:** no test that an explosion with no example words clears the prompt the label names (`examplesPrompt`, `src/engine/room.ts`).
  - **Your game's rarest word:** the test for a "starts with" prompt checks the heading only, and its fixture word "accept" doesn't start with the prompt (`tests/client/render-results.test.ts`).
  - **A refused word comes back** even if the student typed something and then deleted it all before the answer came (the design allows this).
- **Batch 11 (hearts, knock-outs, ghosts, a snappier Enter, more words), small issues found in the final review on 2 December 2026.** None of these can crash anything or show anything private.
  - **A very late answer:** if the game answers a word more than 3 s after Enter and accepts it, the word has already come back into the box (`SENDING_TIMEOUT_MS` in `public/app/session.js`), so the student sees "+1 point" with the word still there, and sending it again gives "Already used".
  - **Copied timings:** `render-player.js` repeats `HEART_BOX_MS` (1500) and `COMEBACK_MS` (3100) instead of importing them, and the CSS has the same numbers. If one changes, change them all.
  - **"You're back!"** sits over the turn line for about 1.5 s (it has its own panel, so it reads well).
- **Part B (the small fixes), small issues found in the final review on 9 December 2026.** None of these can crash anything or show anything private.
  - **The projector's bonus heart:** the seat shows a "+1" next to its hearts that rises and fades, but the new heart itself doesn't pop in (the design said it would). Roy saw the frames on 9 December 2026 and chose to keep it as it is. If that changes, making the newest seat heart pop too is a small change in `render-circle.js` (the `lives` span) and `style.css` (`.gain`).
  - **A curly apostrophe is starred in live typing:** "who’re" typed with ’ (not ') shows as ★★★★, because `normalise()` only accepts the straight apostrophe, so the "accepted words are never starred" rule doesn't see it. Rare on school keyboards.
  - **Code tidiness:** in `public/app/motion.js` `busy()`, the heart-up loop sits under the comment about sparks.
- **Closed in the final fixes on 30 November 2026:** the reconnect form now has its own "Remember me on this computer" tick box (off until ticked), so it no longer sends the hidden one from Create a room; a new room's lobby draws in the remembered theme at once, with no moment of Workshop first; and the end-to-end tests that needed a prompt with particular words (a long one, or enough for 15 students) skip to another prompt when the first hasn't them, so they no longer fail now and then.
- **Closed in batch 10:** very long last words with two rings (a word of 13 or more letters touched a neighbour's emoji by 1–2 px). Past words on the projector are plain text now and a long one shrinks to stay clear; the 24-player test checks words up to 16 letters.
- **Sudden death (part C), small issues found in the final review on 10 December 2026.** None of these can crash anything or show anything private; each was judged fine to leave.
  - ~~**Two windows, both armed**~~: fixed in the refinements (28 December 2026).
  - **The bar steps aside for the 3-second announcement with one ring too**, where it doesn't cover anything, and a Pause in those 3 seconds shows Resume only once the announcement ends (`barShown` in `public/app/host-bar.js`).
  - **Skip letters, a kick or an offline skip during the announcement** arms a plain 4 to 8 s fuse without the rest of the 3-second start freeze (`src/engine/modes/classic.ts`).
  - **Two cases without their own unit test** (both checked by the reviewer): pressed while paused, then a kick that leaves one player, then Resume; and the student on turn already offline when the button is pressed.
- **The refinements, small issues left on 28 December 2026.** None of these can crash anything or show anything private.
  - **The arrow's step outwards:** when a new turn interrupts a swing just as the arrow passes the fuse, its distance from the bomb can jump by up to 5 of the bomb's 120 units; its direction never jumps (`--out-from` in `public/app/bomb.js`).
  - **A crowded laptop circle (20 students at 1366×768):** when nearly everyone's last word is very long, neighbouring word tiles can touch by up to about 12 px.
  - **"Sound: on" and "Sound: off"** still change the width of their button in the game bar.
