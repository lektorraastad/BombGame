# Handover: the sound upgrade (brief for Claude Code)

*Written 14 December 2026 in Roy's claude.ai Project. Roy approved the design on 12 December and reviewed every sound by ear by 14 December. The full design, with every decision, measurement and Roy's own words, is `sound-design.md` (in the Project, and as `docs/sounds/sound-design.md` on the branch). This brief says what to build; the design says why.*

## What Roy wants
Every sound in Wordfire becomes a recorded sound made with ElevenLabs, instead of today's synthesised WebAudio sounds ("a little beepy", "a bit basic"), plus four new sounds at moments that are silent today. Style: a TV quiz show made of real, recorded metal objects; "not too cartoony or zany", "playful in a competitive, somewhat tense way", dry rather than echoey.

## Where the files are
Branch **`sounds`** (from `main` at `6b5ffc9`), one commit with files only, no code:
- **`public/sounds/`**: the 20 files the game plays (1.2 MB in all). Every file is trimmed so it starts on its first sound, evened out, and checked for clipping.
- **`docs/sounds/parts/`**: not served. The separate parts of the two mixed sounds, the runner-ups and the kalimba, in case Roy wants a mix changed later.
- **`docs/sounds/sound-design.md`**: a copy of the design.

Work on the `sounds` branch (or a branch from it) and open a **draft pull request**, so Roy gets a deploy preview to try on the projector. Merge into `main` once, after Roy has tried it (production deploys cost credits). **No deploys on lesson days.**

## The files and how each plays
Gains are through today's master gain, so Normal / Quiet / Off (`LEVEL_GAIN`) work as now. `rate` is `playbackRate`.

| Moment | File(s) | Gain | Rate and timing |
|---|---|---|---|
| Tick, tock | `tick.wav`, `tock.wav` | 0.55, 0.48 | Alternating as today (`TICK_TOCK`). Last 3 s (`URGENT_MS`): rate 1.05. The tock's lower pitch is already in the file. Timing unchanged (the driver's rhythm, the hidden fuse). |
| Accepted word; "everyone answered" | `chime.wav` (G5) | 0.55 | As today. |
| Explosion | `explosion-1.mp3`, `-2`, `-3` | 0.8 | One at random, never the same twice in a row. |
| Heart lost | `heart-lost-a.mp3` | 0.6 | Rate 2 (an octave up). With an explosion: **0.7 s after the bang** (today `FALL_DELAY_MS` = 350). On its own (a skip): at once, as today. |
| Heart gained ("+1 heart") | `heart-gained.mp3` | 0.7 | Rate 0.5 (an octave down). **0.7 s after the chime** for the word that won it (today they play together). |
| Patter (Everyone at once) | `patter-vibes.wav` | 0.45 | As today, `PATTER_GAP_MS` 160. |
| Finale fizz | `fizz-loop.wav` (seamless loop, 3.35 s) | 0.5, then 0.2 | `loop = true`. Same shape as today's code fizz: from 0.4 s, fade in over 0.25 s, down to 0.2 from 70% of the lap, fade out at the lap's end. Through `finaleOut()`. |
| 3rd and 2nd place | `note-bells.mp3` (C5, 527 Hz), `note-bells-g6.mp3` (G6, 1574 Hz) | 0.55 | Tubular bells, one note at G5 each, at today's moments. Its own call, no longer `chime()`. |
| Winner's tune | `note-glock.mp3` (C6, 1054 Hz), `note-glock-g6.mp3` (G6, 1573 Hz) | 0.54 | Glockenspiel. The same notes and timing as today (`finaleCues`, 75 ms apart, at most 12). |
| Final chord | the two bells files | **0.4 per note** | Tubular bells, the same notes as today (`tuneChord`). |
| Award cards (new) | `award.wav` (already tuned to G7) | 0.56 | One per card, as each card comes in (`FINALE.CARD_IN` + k × `CARD_STEP`, 9.95 s then every 0.16 s). Card k at rate 2^(step/12), steps 0, 2, 5, 7, 9, 12, round again from a 7th card. **No finale (no places):** the cards appear at once, so one sound at rate 1. |
| Student joins (new) | `join-handbell.wav` (3985 Hz), `join-quizbell.wav` (8234 Hz, approximate), `join-bellshigh.wav` (1573 Hz), and the two glockenspiel files | 0.6 (glockenspiel 0.33) | See "Student joins" below. |
| Game start (new) | `game-start.mp3` (2.77 s, the finished mix) | 0.7 | When the game starts, with the first arrow's swing. Its bell rings at **1.32 s**: the first turn starts then (see below). |
| Sudden death (new) | `sudden-death.mp3` (3.39 s, the finished mix) | 0.7 | When sudden death begins. Its bell rings at **1.83 s**: the next turn starts then (see below). |

**Instrument notes (bells and glockenspiel):** each instrument has two recordings with a measured pitch. A note uses the nearer recording in semitones, at rate = wanted Hz ÷ measured Hz. So the glockenspiel's low letters come from C6 pitched down up to an octave, and the bells' G5 and the chord notes up to G5 come from C5 pitched up. A recorded note rings longer than today's 0.16 s triangle note, so tune notes overlap like a real mallet run; that is intended.

## Student joins (new)
- Plays when **a student new to the room** joins the lobby. Students coming back to the lobby after a game (Play again, Back to room) make no sound, so 25 returning students don't set off a wall of bells. Lobby only.
- Four instruments, picked at random for each join, never the same one twice in a row: handbell an octave below its recording, quiz bell two octaves below, glockenspiel an octave below the tune's notes, high tubular bell an octave below.
- Notes: C, D, E, G, A, **climbing** (C, D, E, G, A, then C again), counted across all four instruments together. The count starts at C in each new lobby.
- Which octave: for a recording measured at *f* and an octave shift *o*, each of C, D, E, G, A is taken in the octave nearest *f* × 2^*o*, and rate = note ÷ *f*. The glockenspiel uses C6–A6 (1046.5, 1174.7, 1318.5, 1568, 1760 Hz) halved, from the nearer of its two recordings.
- Joins less than 0.16 s apart share one sound (like the patter).
- **Softer in a rush:** a bell less than 0.5 s after the previous join bell plays at 0.7 × its gain (not compounding). A single join is unchanged.
- The files load before the first student can join: the lobby is the first thing the projector shows.

## Two game changes Roy decided (14 December)
Both are part of the game, not only the projector's sound, so every screen waits the same time, and the wait stays when the projector's sound is Off or a file failed to load.
1. **The first turn starts 1.32 s after the game starts**, as the game start's bell rings. The arrow still swings in at once (0.6 s), so the class sees who starts while the machine gears up; the fuse, the first tick and the student's word box start with the bell. **Play again** starts a new game, so it gets the same sound and the same wait (Claude's call).
2. **The first sudden death turn starts 1.83 s after sudden death begins** (`beginSuddenDeath` in `room.ts`: on the press while playing, or on Resume when it was pressed while paused), as the Sudden death bell rings. Everyone still drops to one heart at once, so the class sees it during the grinding. The Sudden death button's time hint may need the extra seconds.

And the two heart moments move with their sounds, on the projector and the laptops:
3. **The "−1 heart" animation comes 0.7 s after the bang** (today the sound waits 350 ms; the animation timing is in `motion.js` and the renderers).
4. **The "+1 heart" moment comes 0.7 s after the chime** for the word that won it.

## Fallback
If a file fails to load or decode, that sound plays today's synthesised version: keep the current code for it. The join, game start, Sudden death and award sounds have no synthesised version, so a missing file means that sound is silent (a missing join instrument is left out of the mix), and the game's timing stays the same.

## Left to you
- How and when the files load (after the first click unlocks audio, or during the lobby), as long as the first explosion never waits on a download and the game start sound is ready before the teacher can press Start.
- Matching each new sound to its exact moment in the views and phases.
- How the two waits are carried out on the server (a short starting phase, or the first fuse starting later), and how they read on the laptops.
- Tests: `tests/client/sound.test.ts` and `tick-styles.test.ts` for the files, the rates, the random explosion, the join rules and the fallback; engine tests for the two waits.

## Not in this batch
- No background music. No sound on the students' laptops.
- Saved for later in the design: more sounds in the direction of the kalimba (`docs/sounds/parts/join-kalimba.wav`), and a heart-lost sound on the losing student's own laptop.
- The private listening pages in Roy's claude.ai account were tools for choosing; nothing from them goes into the game except the numbers above.

## How Roy checks it
On the draft pull request's deploy preview, on the classroom projector: a game with the bot page (`/bots/`) filling the room, so he hears the joins, the start, ticking turns, bangs with hearts lost, a heart won back, Sudden death, the finale and the award cards, at Normal and at Quiet.
