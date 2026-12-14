# Plan: the sound upgrade (14 December 2026)

Design: `docs/sounds/sound-design.md` (approved by Roy on 12 December, every sound reviewed by 14 December).
Brief: `docs/sounds/handover.md`. Branch `sounds`, one draft pull request, merged into `main` once after Roy tries it.

## Roy's answers to Claude's questions (14 December, "go with your picks")
1. During the two waits, the new letters appear **on the bell**, with the word box. Before that the bomb has no letters.
2. **Sudden death keeps today's total**: today the first Sudden death fuse gets 3 s extra for the announcement. Now the turn waits 1.83 s for the bell and the fuse gets the remaining 1.17 s extra. The time hint stays as it is.
3. **Everyone at once** gets the game start sound and the same 1.32 s wait before the first round.
4. **The demo's** computer players set off join bells like students.

## 1. The engine: the turn waits for its bell
- `src/engine/bells.ts`: `TURN_BELLS = { startMs: 1320, suddenMs: 1830 }` and `NO_BELLS` (both 0).
- `Room` takes `bells` (default `NO_BELLS`, so the engine's own tests keep starting at once). The `Hub` defaults to `TURN_BELLS`. The hub's own tests pass `NO_BELLS` unless they test the wait.
- `Game.hold`: when the turn starts (`endsAt`, `remaining` while paused, the timer) and the fuse it will start with. `start()` holds for `startMs` before `mode.start`. `beginSuddenDeath()` holds for `suddenMs` before `mode.onSuddenDeath`.
- While held: `armBomb` only stores the fuse. `prompt()` (the views' prompt) is null. `isOn()` is false. `submit` refuses with "not-your-turn". Typing is ignored. There's no offline wait and `canAnswerSilently` is false. Pause freezes the hold and Resume restarts it. End game, Play again, a new start and `close()` drop it.
- On the bell: the stored fuse is armed, the prompt's clock (`promptAt`) starts then, and the room changes.
- `ModeContext.suddenBellMs()`: Classic's `onSuddenDeath` arms `SUDDEN_START_FREEZE_MS − suddenBellMs` extra, so the total stays 3 s.
- Views: `startsInMs` (ms until the bell, frozen while paused) only while held. The hub's `Seen` gets `held`, so a held turn has no turn age (no growing flame).
- Tests first: `tests/engine/turn-bells.test.ts`.

## 2. The screens: the waits and the heart moments
- `motion.js`:
  - A "hearts" moment that comes with an explosion starts `HEART_DELAY_MS` (700) later. A "heart-up" moment always starts 700 ms later. A skip's or Sudden death's lost heart stays at once.
  - Until a moment starts, `heldView()` draws the seat's and the laptop's hearts as they were (lives + 1 for a lost heart, − 1 for a gained one), so no heart vanishes early.
  - `hearts()`, `heartUps()` and the own versions start at 0.
- The bomb is unlit while held (no flame, no countdown).
- The laptop while held: the calm box with "Get ready…", or "Get ready: you start!" for the student who has the bomb.
- Tests: `tests/client/motion.test.ts`, `render-player.test.ts`.

## 3. The sound: `sound.js` and `tick-styles.js`
- `SOUND_FILES`: the 20 files. `createSound(factory, { load })`: the page fetches every file as soon as it loads. Each file is decoded once the AudioContext exists (on the first click). Until a file is decoded, or if it fails, that sound uses today's synthesised version. The new sounds have no synthesised version and stay silent.
- Pure helpers, exported and tested: `nearestRecording(hz, recs)` (the nearer recording in semitones and its rate), `joinNotes(f, octave)` (C, D, E, G, A in the octave nearest f × 2^octave), `awardRate(k)` and `pickExplosion(n, last, random)`.
- The table in the handover, sound by sound: gains, rates, the fizz loop with today's shape, bells for the places and the chord, the glockenspiel for the tune.
- New calls: `place(delaySec)`, `award(delaySec, k)`, `join(soft)` (a random instrument, never the same twice; the climbing notes), `resetJoins()`, `gameStart()`, `suddenDeath()`.
- Tick and tock: `TICK_TOCK.play(ctx, out, urgent, files)` alternates the two files (urgent at rate 1.05), and falls back to the synthesised blips.

## 4. The driver (`createSoundDriver`)
- Game start: on the view that goes from the lobby or the results to playing (Play again included), never after a refresh.
- Sudden death: on its moment. Its lost hearts still fall at once.
- The falling note waits 700 ms after a bang, and the rising note waits 700 ms after its chime (both from `step()`). A new game drops anything still waiting.
- No ticking while the turn is held.
- Joins: an id the page has never seen in this room, while the room is in the lobby. Joins less than 160 ms apart share one bell. A bell less than 500 ms after the last join bell is soft (× 0.7). The notes start at C again each time the lobby opens.
- Award cards: in the finale at `CARD_IN + k × CARD_STEP` (`finaleCues().cardsSec`). Without places, or with reduced motion, one sound at rate 1 as the cards appear.
- Tests: `tests/client/sound.test.ts`, `tick-styles.test.ts`, `finale.test.ts`.

## 5. The pages
- `host-page.js` fetches the files when the page loads. It tells the driver when the results first draw without a finale (one card sound), and draws the bomb unlit while held. `player-page.js` draws the bomb unlit while held.

## 6. Checks
`npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e`, the dev server with the bot page, then a review. `CLAUDE.md` gets a line on the sound upgrade. Draft pull request to `main`.
