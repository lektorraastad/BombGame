# Groups mode: Claude Code's design

Written on 21 December 2026. **Approved by Roy on 21 December 2026**, with at least 5 students per circle. It builds Roy's approved design, `docs/groups/groups-mode.md` (the "chat design"), with its five mockups in `docs/groups/`. Built against commit `734205d`. Everything the chat design decides stays as it is; this document only adds how it is built, and my answers to its section 8.

## 1. What gets built

The new mode "Groups" in the lobby (Classic, Random, Groups, Everyone at once), exactly as the chat design describes: 2 to 4 circles, each with its own bomb, joined into one final circle when 8 or fewer are still in (a third of the class if that's fewer), with the settings, screens, sound, counting and texts it lists. The demo stays Classic. Classic, Random and Everyone at once must play exactly as today.

## 2. How the engine holds several bombs (chat design §8)

**Approaches I considered:**

1. **Tables in the room (my pick).** Today one game has exactly one bomb, one set of letters, one list of used words, one held turn, one live-typing text and one offline-skip wait, all inside the room's `Game` record (`src/engine/room.ts`). I move those into a **table**: one bomb with its own letters, used words, laps, timer and typing, and the students seated at it. Classic, Random and Everyone at once always have exactly one table holding everyone, so they see no change: their `ModeContext` is the same as today, bound to that one table, and their tests must pass untouched. Groups asks the room for 2 to 4 tables at the start, and for one new table when the final starts.
2. **Groups keeps its circles inside its own state.** The room stays single-bomb and Groups fakes the extra bombs. It doesn't work cleanly: the timers, the letters a word is checked against, the held turn and the offline skip all live in the room, so the room would need special cases for Groups everywhere.
3. **One room per circle.** The hub would run 2 to 4 rooms side by side and glue them together. Kicks, places, awards, the word wall, the counts and privacy would all need gluing; too many places to go wrong.

**How tables work:**

- Each table gets its own `ModeContext`. Its `alive()` lists only the students at that table; `newPrompt()`, `armBomb()`, `prompt()` and `bombRemaining()` act on that table's bomb; its `state` is that circle's own. A word is checked against the letters of the student's own table, and the "used once" rule is per table.
- The room sends each event to the right table: a word or a keystroke goes to the typist's table, a bomb going off to its table, an offline skip to the table where the absent student has the bomb, a kick to the kicked student's table. Pause and Skip letters act on every table; Sudden death only exists while there is one table.
- **Groups reuses Classic's and Random's turn logic** (`makeTurnMode` in `src/engine/modes/classic.ts`), run once per circle with that circle's context. So the passing, the fuses, the minimum turn time, the Random order and the offline skip in each circle are the same proven code. When a circle's turn logic says "one player left" (where Classic would end the game), Groups takes over: that student is through to the final.
- **Ghosts** get their circle's context too, so the comeback rule ("at least 3 still in") counts only their own circle, and their streak is reset only by their own circle's new letters. A ghost from a circle that is down to 1 follows the circle the through student watches, without comebacks.
- **The final:** the moment the total still in falls to the final's size (after an explosion, an offline skip or a kick), every bomb stops, the circles close and the room opens one new table with the finalists in a new random order. It holds the first turn about 4 seconds (the same mechanism as the bell waits of the game start and Sudden death), then plays as Classic (or Random), Sudden death included. "Start the final now" does the same with everyone still in.
- **Places** come from the order students went out across all circles (the room's knock-out counter is shared), so the results, awards and word wall work as today.

## 3. Does "Lighter live-typing updates" have to come first? No.

Today every keystroke sends a fresh view to every screen in the room: about 33 screens with a full class, at most 10 keystrokes a second from the one student on turn. With 4 circles there can be 4 typists at once, which would be 4 times that.

But in Groups a keystroke during the circles only changes the laptops of the typist's own circle (the projector shows no live typing then, the chat design says so). So the hub sends a keystroke's update **only to that circle's laptops** (about 8). Four typists then cost about the same as one typist in Classic today. In the final there is one typist again, as in Classic. The load test with 32 computer players in 4 circles, all typing, checks this before anything goes to you.

## 4. The screens

- **Projector during the circles:** the circles drawn with the same code as today's circle (`render-circle.js`), smaller: 2 side by side, 3 in a row, 4 as two rows of two, with the line "20 still in. The final starts at 8." at the top, as in the mockups. No live typing and no example words there. A circle down to 1 keeps its student with a "Through to the final" tag and no bomb.
- **The changeover:** "THE FINAL" and the finalists' names on the projector and every laptop, with the game start's bell.
- **Projector in the final:** today's Classic screen with a "THE FINAL" tag where the "SUDDEN DEATH" tag sits (Sudden death's tag replaces it if the teacher presses it).
- **The student's laptop:** the server gives each laptop its own circle as if it were the whole game, so today's laptop screen works almost as it is (mockup 5). New: the "through to the final" note with the circle it watches, and the final's announcement.
- **Lobby, game bar, control panel:** the Groups button, the setup line ("3 groups · final at 8"), the three settings, "NEEDS 12 PLAYERS" / "NEEDS 3 MORE", the "Start the final now" button (game bar and control window), and the players listed by group in the control panel.
- **Readability:** at 1920 × 1080 the names stay at about 25 to 30 px; I check the 3-in-a-row layout with a screenshot at full size before you see it.
- **Sound:** one shared calm tick during the circles; every explosion and lost heart plays; the final ticks as Classic.

## 5. My calls (you can change them)

- **Who counts for "at least 12" and the split:** every student in the lobby, as for Classic's "needs 2" today.
- **A visible countdown** (the Timer setting) works in Groups too: each circle's bomb shows its own.
- **"Start the final now"** asks "Start the final now?" on the first press, like Sudden death and End game.
- **The counting:** the counts get a "groups" row. Counts saved before this change still load (the new row starts at zero), and `/stats/` shows the new row.
- **Work order, all on this branch with one draft pull request** (its deploy preview is free): A, the engine (tables, Groups, tests); B, the hub and views (who sees what, per-circle moments, the scoped typing updates); C, the screens; D, every text; E, the measured game lengths, the load test and the pictures. Nothing goes to `main` until you say so.

## 6. Testing

As the chat design's §9: engine tests with the fake clock (the split, comebacks per circle, a circle down to 1, the trigger at 8 and 9 to 7, "Start the final now", pause during the changeover, both heart choices, kicks and offline skips), and Classic's, Random's and Everyone at once's tests unchanged and passing. The load test with 32 players in 4 circles, all typing. Pictures of every new screen in every theme with `scripts/screenshots.ts`. Game lengths measured with computer players for 15, 25 and 30 students, written into the texts only after measuring.

## 7. Roy's answers

1. **Small circles when the teacher picks the number by hand (decided: at least 5 per circle).** The Groups setting stays Auto by default; a teacher only gets a fixed number by choosing 2, 3 or 4 under More settings. "Groups: 4" with 13 students gives circles of 3. A comeback needs 3 still in, so such a circle has no comebacks after its first heart, and its students wait for the final sooner. My proposal: each circle has at least 5 students; a number that would give smaller circles is lowered at Start, and the setup line says so ("3 groups (too few for 4) · final at 5"). Auto never goes below 6 anyway.
