# Handover: the sound refinement (brief for Claude Code)

*Written 31 December 2026 in Roy's claude.ai Project, from `main` at `53f8a5b`. Roy compared old and new on a listening page and picked New for all ten sounds. The sounds and numbers are decided; the code is a working starting point.*

## What Roy wants
The sounds refined before anything becomes a problem: similar levels, nothing annoying or distracting. The game is heard through wall or ceiling speakers, which play little deep bass, and Roy wanted a slightly smaller jump from the ticking to the bang.

## 1. Seven new files, same names
In `public/sounds/`: `explosion-1.mp3`, `explosion-2.mp3`, `explosion-3.mp3`, `heart-lost-a.mp3`, `award.wav`, `tick.wav`, `tock.wav`. They replace the current ones.
- **Bangs:** less deep bass, more weight where wall speakers can play it, all three equally loud.
- **Tick and tock:** less of the sharp part, fuller, about 2 dB louder.
- **Lost heart:** fuller and louder.
- **Award card:** an octave lower (the ping is now G6, was G7). The climbing rates stay as they are.

## 2. Four gains (`GAIN` in `public/app/sound.js`)
| | Now | New |
|---|---|---|
| `chime` | 0.55 | 0.5 |
| `patter` | 0.45 | 0.55 |
| `joinGlock` | 0.33 | 0.54 |
| `award` | 0.56 | 0.45 |

Every other gain and rate stays, also `TICK_GAIN` and `TOCK_GAIN`.

## 3. The last 3 seconds (`public/app/tick-styles.js`)
Recorded urgent ticks go through a peaking filter: 2700 Hz, Q 0.9, −3 dB. Calm ticks don't.

## 4. Groups: several bombs in one broadcast
Today they play on top of each other, and three clip. New:
- `explode(k, of)`: bang `k` of `of` starts `k` × 0.09 s later, at gain 0.8 ÷ √`of`. One bang is unchanged.
- **A limiter** between the master gain and the speakers: a `DynamicsCompressor` at −3 dB, ratio 20, knee 0, attack 2 ms, release 120 ms, then a gain that takes out the browser's own make-up gain. A context without one connects straight through.

Measured in Chrome (offline): three bombs peaked at +3.0 dBFS before and −5.1 now. A single bang peaks at −5.1 with the limiter in place, so it isn't squeezed.

## Not changed
All timing (the 1.32 s and 1.83 s bells, the 0.7 s hearts), the game start, Sudden death, heart gained, the finale's bells, tune, chord and fizz, the other three join bells, and Normal / Quiet / Off. **Groups' final keeps the game start's sound: Roy decided this on 31 December,** so the line about it in `docs/improvements.md` ("until Roy wants a sound of its own") can say so.

## Tests
With this change on `53f8a5b`, the typecheck passes and 1,524 of 1,528 unit tests pass. The browser tests (`npm run test:e2e`) have not been run. The four failures are all in `tests/client/sound.test.ts`:
- "the moment sounds: their files, gains and rates": the old chime and patter gains.
- "award cards: award.wav at 0.56, climbing": the old gain.
- "joins: four instruments at random…": the old glockenspiel gain. The next test ("joins: soft is 0.7 × the gain") also holds 0.33, but happens to pass.
- "tick and tock alternate…": it reads the filter's gain (−3) as the tick's.

New tests needed: the limiter sits between the master and the destination, and a context without one still plays; bangs together are spaced and share the level, and one alone is unchanged; the filter is on urgent ticks only.

## Left to you
- Whether the synthesised bang (the fallback when no file loads) should also be spaced and shared. In the starting code it isn't; only the limiter catches it.
- The code's structure and comments.
- The numbers in `CLAUDE.md`, and a line at the top of `docs/sounds/sound-design.md` pointing here, since its gains and levels are the December ones.

## How Roy checks it
On the free deploy preview, if possible on a classroom's wall speakers: a Classic game to the end (ticking, last 3 seconds, bangs, hearts, award cards), a few students joining, and a Groups game. Then merge into `main` once, together with the next batch if there is one. **No deploys on lesson days.**
