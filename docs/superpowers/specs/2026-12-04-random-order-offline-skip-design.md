# Batch 12, pull request 1: Random order and the offline skip

Status: **approved by Roy on 4 December 2026**. The brief is the Project doc `handover-batch-12.md` (4 December 2026). Pull request 2 (the counting) gets its own design.

## 1. Why
- Roy's students asked for a game where the bomb points at students seemingly at random, not round the circle.
- Today an offline student still gets the bomb in Classic, and the class waits out the whole fuse every lap. The only remedy is Kick, and a kicked student can't come back.

## 2. Approaches considered
- **Random order:** a separate game mode with its own code, or Classic with a different turn order. Chosen: Classic with a different order, so timers, hearts, silent answers, ghosts and setups stay the same, and the turn-passing lives in one place (the planned hints and final round must work in both).
- **The offline skip:** the skipped turn costs nothing, or costs a heart. Roy chose a heart, so nobody can dodge turns by closing the lid.
- **Where the 5-second wait lives:** inside each mode, or in the room. Chosen (Claude's call): the room keeps the timer (it already owns the bomb timer and pausing); the mode only decides what a skip does.

## 3. Random order
- A third choice on the Mode button: **Classic, Random, Everyone at once**. The host's computer remembers it like the others (`host-memory.js`).
- Same settings as Classic (timer style, fuses, turn time, silent answers), so the Gentle, Normal and Fast setups apply unchanged.
- **Order:** each lap is a shuffle of the students still in. Everyone has the bomb once per lap, then a new shuffled lap begins.
- **Never the same student twice in a row**, also across the end of one lap and the start of the next, right to the end (with two left they take turns). *Roy approved this change from the brief, which said "while more than two are left".*
- The seats stay where they are on screen; only the order changes. The arrow already swings the short way round from any seat to any other.
- **Back from ghost:** the student is slotted into the rest of the running lap at a random place.
- The projector, the ⚙ overlay and the view sent to everyone never show the order or who is next.
- Rising difficulty keeps working: the room counts laps by prompts dealt.

## 4. The "You're next!" heads-up
- A Random-only setting, **off by default**, set before the game like the others.
- When on, the next student's own laptop shows **"You're next!"** during the turn before theirs. Only that student's private view carries it; never the projector or the overlay.
- If the student who was next drops out (knocked out, kicked), the heads-up moves to the new next student.

## 5. The offline skip (Classic and Random)
- When the bomb reaches an offline student, or the student on turn goes offline, the room waits **5 seconds** (in case of a page refresh).
- Back in time: they play the turn as normal. Fuse runs out first: it explodes as today.
- After 5 seconds: the student **loses a heart** and the bomb moves on with a new letter group and a fresh fuse. On their last heart they are knocked out like anyone else (ghosts as usual).
- The wait pauses when the game is paused.
- **On the projector:** no boom and no "Could have said". The heart drops, the seat still says "offline", and the arrow moves on.
- **Safety net:** if every student still in the game is offline at once, nobody is skipped and the fuse runs as today, so a Wi-Fi cut doesn't cost many hearts. *Roy approved this addition.*
- Everyone at once: no change (its rounds already run on a timer).

## 6. Goals, non-goals
- Goals: the two features above, with tests, README and CLAUDE.md updated, screenshots refreshed if a screen changes.
- Not now: the counting (pull request 2), hints, the final round.
- Must not: show the order or who is next on the projector or overlay; let one client crash the server; change Everyone at once.

## 7. Left to the plan
- The exact engine hook names (an optional mode hook for "the player on turn has been offline for 5 seconds"; how the room learns who is on turn).
- How the laptop shows "You're next!" (in the Workshop look, `docs/design-principles.md`) and how the client tells a skip from an explosion.
- `docs/EXTENDING.md` updated for the new hook.
