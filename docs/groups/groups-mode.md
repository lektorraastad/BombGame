# Wordfire – Groups: a new mode (approved design)

Written on 21 December 2026 from the chat of 20–21 December. **Status: approved by Roy on 21 December 2026. Ready to hand over to Claude Code when Roy chooses.** When Roy hands it over, Claude Code writes its own short design for him to approve first, as usual. Built against the code at commit `734205d`.

"Decided" lines are Roy's. "Claude's calls" are Claude's, and Roy can change them.

## 1. Why
- A colleague's idea, brought by Roy on 20 December 2026.
- **Decided:** Groups is an alternative for teachers with a large class who don't want Everyone at once. **The point is the feeling of the bomb going round.**
- With one circle of 25, a student waits about 3 minutes between turns and a game takes 20–30 minutes. Groups split the class into 2–4 circles, each with its own bomb, and join them into one circle for a final.

**Success:** a full class gets a turn about every minute, and the game ends with a winner in about 10–15 minutes.

**Anti-goals:** a student sitting long with nothing to type; a projector so busy that nobody can read it; a final that starts while some students still don't know what happened.

## 2. What the teacher sees and does
- **Decided: a mode of its own, "Groups"**, in the lobby beside the others: Classic, Random, Groups, Everyone at once (Claude's call on the order).
- **The number of circles is automatic (Claude's call, Roy liked it).** It is worked out when the teacher presses Start, from who is in the room: **2 circles up to 19 students, 3 up to 27, 4 above.** Circles are as even as possible (sizes differ by at most 1). Students are put in circles at random (**decided**).
- **The lobby says what will happen**, under Setup, for example "3 groups · final at 8", updated as students join.
- **More settings** has "Groups: Auto, 2, 3, 4" (default Auto), "Final hearts: One each, Keep their hearts" (default One each, **decided**) and "Order: Round the circle, Random" (default Round the circle, **decided 21 December**).
- **At least 12 students.** Below that the Start bomb says "NEEDS 12 PLAYERS" (or "NEEDS 3 MORE"), like today's "NEEDS 2 PLAYERS", and the setup line suggests Classic.
- **During the circles, the game bar's Sudden death button becomes "Start the final now"**: the final starts at once with everyone still in. In the final it is the normal Sudden death button.
- Gentle, Normal and Fast set the fuses and lives as in Classic.

## 3. The circles
- Each circle plays like Classic: its own bomb, its own letters, its own hidden fuse, going round its own seats.
- **Decided (21 December): the teacher can choose Random order instead.** Each circle then works like today's Random mode: the bomb jumps in a surprise order, everyone in the circle has it once per lap, and nobody has it twice in a row. **Claude's calls:** the final follows the same choice; Random's "You're next!" setting works here too, on the student's own laptop only.
- **Used words:** a word can be used once per circle, so nobody is refused for a word they never saw.
- **Silent answers:** waiting students answer for points on their own circle's letters.
- **Ghosts** see their own circle's letters. **A comeback** only goes into the ghost's own circle, and only while it has at least 3 still in (today's rule, per circle). Never into a circle that is down to 1.
- **A circle down to 1 before the final:** that student is through to the final and waits. Their laptop says so, shows another circle (the one with most students left), and they can answer silently for points there. The ghosts of that circle follow the same circle, without comebacks. Claude's simulation: usually under a minute, sometimes 2–3.
- **Pause** pauses every circle. **Skip letters** skips them in every circle. **The offline skip** works per circle, as today.
- **Rising difficulty** counts laps per circle.

## 4. The final
- **Decided: it starts automatically.** It starts the moment **8 or fewer** are still in, in total, whatever caused it (an explosion, an offline skip, a kick). Two going out almost at once (9 to 7) is fine.
- **The final's size (Claude's call):** 8, or a third of the class if that is fewer (rounded; 12 students: 4).
- **Every bomb stops at once.** A student in the middle of a turn in another circle loses nothing.
- **The changeover:** a held turn of about 4 seconds, built like Sudden death's bell wait. The projector and every laptop show "THE FINAL" and the finalists' names, with a bell. Then one circle.
- **The final circle:** the finalists in a new random order (so the bomb goes between students from different circles), a random starter, new letters and a clean list of used words. **Hearts:** one each, or what they had, by the setting (**decided**). **No comebacks** in the final, with either choice. Ghosts from every circle carry on as ghosts.
- **Claude's calls:** normal fuses; the bonus alphabet keeps the letters each student has used and pays as in Classic; Rising continues from the furthest stage any circle reached; the final then plays exactly like Classic, Sudden death included.
- **Results:** as today. The places come from the order students went out, across all circles; the awards and the word wall use every circle's words.

## 5. The screens
Mockups drawn from the real code (sent to Roy on 20 December): "Wordfire groups - 2 bombs/3 bombs/4 bombs/the final/student laptop.png".
- **Projector during the circles:** 2 circles side by side, 3 in a row, 4 as two rows of two. A line at the top: "20 still in. The final starts at 8." Arrows, hearts and last words as today. **No live typing and no example words** on the projector in this phase. At 1920 × 1080, names about 25–30 px; check that the 3-in-a-row layout is readable from the back.
- **Projector in the final:** like Classic, with a "THE FINAL" tag where the "SUDDEN DEATH" tag sits. Live typing as in Classic.
- **Decided: students mostly follow their own screen.** A laptop shows only its own circle, with live typing and example words from that circle.
- **The control panel** lists the players by group.
- **Sound (Claude's call):** one shared tick at the calm rate while the circles play (three ticking bombs would be noise); every explosion and lost heart plays. The final ticks as in Classic. The final's announcement uses the game start's bell until Roy wants a sound of its own.

## 6. Other parts
- **The counting:** Groups counts like Classic and is marked as its own mode, so its game lengths don't mix with Classic's. Nothing typed in the final's announcement or in sudden death is counted (today's rule).
- **Privacy:** a keystroke reaches only the laptops in the typist's circle, and the projector only in the final. Nothing new is stored.
- **Late joiners:** today they watch until the next game. When "late joiners as ghosts" (`next-round.md`) is built: a ghost in the smallest circle.
- **Hints** (`next-round.md`, not built): "the first 3 down to one heart" counts across all circles.
- **Every text that describes how the site works must be updated in the same batch (decided by Roy, 21 December).** Times are measured with computer players before they are written (Claude's estimate is 10–15 minutes with 25). Known places at commit `734205d`:
  - **The "For teachers" page** (`public/teachers.html`): a row for Groups in the modes table, and the "Short on time?" line.
  - **The host page** (`public/host.html`): the Create screen's mode buttons, and the first-visit welcome's "How a lesson works" if it names the modes.
  - **The lobby and the game bar:** the Mode buttons, the setup line (`public/app/host-bar.js`), the More settings help texts, "Start the final now".
  - **The teachers' booklet** (the PDF, its plan in this Project's `teacher-booklet.md`): it is made in the Project chat, not in the repo. Claude Code lists what changed for it; the chat rebuilds the booklet before Roy sends it on.
  - **The repo's own docs:** `README.md` (Roy's guide to running a lesson), `CLAUDE.md`, `docs/EXTENDING.md`, `src/engine/modes/README.md`, `docs/design-principles.md`, `docs/improvements.md`.
  - **This Project's docs:** `where-the-game-stands.md` (the modes and what is live), `design-principles.md` (the layout), `future-ideas.md`.
  - Claude Code searches the repo for "Everyone at once" and "Random" to find any place not listed here.
- **The demo** stays Classic.

## 7. Approaches
- **A mode of its own (chosen by Roy)** or **a setting under Classic and Random** (1–4 bombs). A mode is easier to find and explain for the teachers who need it. Random order is a setting inside Groups (decided 21 December).
- **Ending:** join at 8 left in total (chosen) / each circle to its last student and a final of 2–4 / a fixed number from each circle. Joining at 8 gives almost no waiting and a real final circle; the other two make the first circle done wait about 2 minutes, sometimes 4–5.

## 8. Left to the builder
- **How the engine holds several bombs.** Today a game has exactly one bomb, one set of letters and one student on turn (`Game` in `src/engine/room.ts`, `current` in the views). Either the room learns several "tables", or the Groups mode runs one inside its own state. Whichever keeps Classic, Random and Everyone at once untouched and tested.
- **Live typing's load.** Today every keystroke sends the whole state to every screen (about 6 KB). With 3–4 typists at once, decide whether "Lighter live-typing updates" (`future-ideas.md`) must come first.
- Timings of the announcement, layout details and font sizes, within the mockups.

## 9. Testing
- Engine tests with the fake clock: the split, comebacks per circle, a circle down to 1, the trigger at 8 (and 9 to 7), "Start the final now", pause during the changeover, both heart choices, kicks and offline skips.
- The load test with 32 players in 4 circles, all typing.
- Pictures of every new screen with `scripts/screenshots.ts`, and the game lengths measured with computer players (15, 25 and 30 students).
- Roy plays a test game with computer players before colleagues get it.
