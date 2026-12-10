# Sudden death (part C): design

10 December 2026. Draft for Roy's approval.

Part C of the handover of 8 December, "The Final round button", renamed **Sudden death** by Roy on 10 December 2026: the bomb can still go round the class many times, so "round" was the wrong word. The mockups are in `2026-12-10-sudden-death-mockups/`. They were drawn from the real screens of a made-up game, with the new parts added on top.

## Why

Roy's groups of 23 to 27 never reached a winner. He wants a way to close out a game fast when he sees time is short. The game is still played out to one last student standing, so it ends with a winner and the finale. End game stays his instant stop, with no winner.

## What Roy has decided

From `handover-8-dec.md` (part C), `next-round.md` (section 2, 4 December) and this conversation:

- **A button, always there.** In every Classic and Random game the game bar and the control panel have a Sudden death button. There is nothing to set up before the game. It takes two clicks, like End game, because it can't be undone.
- **Sudden death in the circle.**
  - Everyone still in drops to one heart.
  - Comebacks and bonus hearts stop. A saved bonus heart doesn't pay either.
  - The fuses get short, so the bomb goes off at a steady pace whatever the students do. Roy knows luck counts for more in this part.
- **The fuse.**
  - After each explosion, a new hidden fuse of 4 to 8 seconds.
  - A correct word tops the fuse up to 4 seconds (not 2).
  - **No upper limit** (Roy, 10 December). A limit is parked in case students keep the bomb alive too long.
- **A short freeze:**
  - about 3 seconds while the announcement is on screen;
  - about 1.5 seconds after each explosion, because the explosion animation takes 1.2 seconds.
- **Very easy letters only.**
- **"Could have said" is hidden.** It shows for 4 seconds after an explosion, so with short fuses it would never leave the screen.
- **Ghosts** keep answering for ghost points. Nobody comes back.
- **Nothing in sudden death is counted.** The normal part of the game before the button still counts, like any game.
- **No clock on the projector.** The announcement shows for a few seconds, the hearts drop, and play goes on.
- **Classic and Random only.** No sudden death in Everyone at once for now: with one heart and 6-second rounds, most of the class could go out in the same round and share the win, and Roy hasn't tried that mode with a big group yet.
- **The game-length choice waits.** That is the clock that would start sudden death by itself.
- **A state of the game, not a change of settings** (agreed 10 December). Sudden death lasts until the game ends. Play again starts a normal game, the room's settings are never touched, and the setup never turns into "Custom".

## Goals, non-goals and anti-goals

- **Goals:**
  - A quick finish from the button to the winner. A rough sum, before anyone answers: each explosion takes about 7.5 seconds (a 6-second fuse on average plus the 1.5-second freeze), so 14 explosions with 15 students left take about 1¾ minutes, and 24 with 25 left about 3 minutes. Every correct word adds to that, so with 25 left expect more like 4 to 5 minutes.
  - The builder measures it on the deploy preview and doesn't change the numbers. Roy decides on them after the measuring.
  - Every screen shows clearly that sudden death is on, and why the hearts dropped.
  - The next game is normal again.
- **Not in this pull request:**
  - the game-length clock;
  - Everyone at once;
  - hints;
  - a limit on how long a fuse can last;
  - any change to End game.
- **It would be a failure if:**
  - the room's settings or setup changed;
  - the projector showed a clock, a score or anything private;
  - one room could crash the server;
  - anything typed in sudden death ended up in the counts, or a sudden-death game's length did.

## Approaches

1. **A state of the running game (chosen).** The game remembers "sudden death is on", and each rule changes in the one place that already owns it:
   - the fuse where turns pass (shared by Classic and Random);
   - comebacks in the ghost code;
   - bonus hearts in the one switch part B built for this (`bonusHeartPays()`);
   - the letters where they are dealt;
   - the counting where it is reported.

   Play again throws the state away with the game.
2. **Change the room's settings when the button is pressed.** This is quicker, but Play again would keep the short fuses, and the setup would show "Custom". There are also no settings for the freeze, for "very easy letters only" or for "don't count".
3. **A separate sudden-death mode that takes over the game.** It would need its own copy of the turn-passing for Classic and Random. Batch 12 put that in one place on purpose, so that later features work in both.

## How it works

### The button (mockup 4)

- **Where:** between Skip letters and End game, in the projector's game bar and in the control panel (the phone, the control window and the ⚙ overlay). It only shows in Classic and Random, while a game is playing or paused and before sudden death has started.
- **Two clicks:** the first click turns it into "Sudden death now?", in End game's armed look. The second click, before the same timeout End game uses, starts it.
- **Pressed while paused:** the button becomes a dashed, greyed-out "Sudden death on Resume", and sudden death starts the moment the game resumes. The students see nothing until then.
- **Once it has started:** the button is gone. End game, Pause and Skip letters work as before.

### The moment it starts

1. **The hearts:** every student still in with more than one heart drops to one. The existing lost-heart moment plays for all of them at the same time, on the projector's seats and in each laptop's text box. The projector plays the lost heart's falling note once. A student already on one heart keeps it.
2. **The bomb:** the student holding it keeps it, gets new, very easy letters, and a fresh sudden-death fuse (4 to 8 s) plus 3 s for the announcement.
3. **The announcement** shows for 3 seconds on the projector and in every laptop's circle (mockups 1, 2 and 6):

   ```
   SUDDEN DEATH          (letter tiles in the bomb's red)
   One heart each. Short fuses.
   ```

   The students can still type during it, and the student on turn sees their letters. **Roy chooses the look:**
   - **A**, under the bomb (mockups 1 and 6). The bomb and the letters stay visible, and the announcement takes the place where the typing shows large.
   - **B**, the screen dims and the words are large in the middle (mockup 2). It's more dramatic, but it hides the bomb and the letters for those 3 seconds.
4. **The tag** "SUDDEN DEATH" stays for the rest of the game, in the bomb's red with a light rim:
   - on the projector, top left under the logo, where Everyone at once shows "Round 3" (mockup 3);
   - on the laptops, in the top bar next to the room code (mockups 5 to 7).

### The rules while it is on

| | In sudden death |
|---|---|
| **New fuse** (after an explosion, an offline skip or a kick) | Hidden, random 4 to 8 s, in both timer styles: a visible countdown style shows no number in sudden death. After an explosion it gets 1.5 s extra for the freeze. |
| **A correct word** | If less than 4 s is left, the fuse goes up to 4 s. No upper limit. |
| **Skip letters** | New very easy letters and a fresh 4 to 8 s fuse, as today. |
| **Hearts** | Nobody gains a heart: bonus hearts and saved bonus hearts don't pay, and comebacks are closed. |
| **Letters** | Very easy only, whatever the room's difficulty. If the chosen prompt types have no very easy letters, the letter bank widens as it already does. |
| **"Could have said"** | Not shown. |
| **Silent answers** | As today: points, and the spark on the seat. |
| **Ghosts** | Ghost points as today, never a comeback. |
| **The offline skip** | As today: after 5 s offline, the student loses a heart, which now means they're out. |
| **Kick, Pause, End game** | As today. |
| **The end** | As today: the last student standing wins, places 1 to 3 come from the knock-out order, and the finale plays unchanged. |

### The look while it is on

- **Projector** (mockup 3):
  - the tag;
  - one heart under each name;
  - "Could have said" doesn't show.
- **The bomb:** with a hidden fuse, the flame today grows and flickers faster over 25 s. With 4 to 8 s fuses it would look calm until it went off. In sudden death the flame starts at about 60% of its growth and reaches its biggest within 8 s, so it is large and flickering fast from the start, and the ticking speeds up with it. This stays inside the bomb's own file (`public/app/bomb.js`), as `docs/design-principles.md` asks.
- **The student laptop** (mockup 5):
  - the tag;
  - one heart in the text box, with the existing "Last heart!" look;
  - the bonus letters row is hidden, because its "Extra ❤" lines would no longer be true;
  - "YOUR TURN!" and the answer line work as today.
- **The ghost laptop** (mockup 7): the hint line under "Nora's turn" says "Sudden death: no comebacks. Keep answering for ghost points", and the comeback meter is hidden.
- **Reduced motion:** the announcement appears and goes without movement, and the flame is drawn at its size.
- **Sound:** projector only. The falling note plays once for the dropped hearts. No new sound.

### The counting

From the moment sudden death starts, the room reports no letters, no words and no refused words. The letters open when the button is pressed are closed without a report.

The words and letters from the normal part of the game before the button still count, as for every game. The counts are only saved when the game ends, so the end of a sudden-death game is still reported, but as a game without a winner (as End game reports it today). A game without a winner isn't in "game length by group size", which is right: its length would only show when Roy pressed the button. No change is needed in the hub or the counts.

## For the builder: where things go

From the code (and the handover's notes):

- **The timing numbers in one place**, so they can be adjusted after measuring:
  - a new `src/engine/sudden-death.ts` holds the fuse range 4 000 to 8 000 ms, the 4 000 ms top-up, the 3 000 ms start freeze and the 1 500 ms explosion freeze;
  - `public/app/motion.js` gets a matching 3 000 ms for how long the announcement shows.
- **The room** (`src/engine/room.ts`):
  - the game keeps whether sudden death is off, waiting for Resume, or on;
  - a new `suddenDeath()` starts it, or makes it wait while paused, and refuses outside a running Classic or Random game;
  - `resume()` starts a waiting one;
  - the mode context gets a way to ask whether it is on;
  - `newPrompt()` deals very easy letters while it is on: the bank's level groups already have a very-easy-only group, Rising's first stage;
  - `bonusHeartPays()` says no while it is on;
  - the example answers stay empty while it is on;
  - `emit()` reports nothing while it is on, except the end of the game, which `finish()` reports as a game without a winner.
- **The modes** (`src/engine/modes/`):
  - an optional hook on `GameMode` starts sudden death for a mode. Classic and Random have it, and Everyone at once doesn't, which is how the room knows whether the button is allowed;
  - in `classic.ts`, a fresh fuse (`armFresh`), the top-up (`onWord`) and the explosion (`onExplode`, then `passTo`) use the sudden-death numbers while it is on;
  - the mode's view leaves out the countdown while it is on.
- **Comebacks** (`src/engine/knockout/ghost.ts`): no revive, and `comebackAvailable` is false while it is on.
- **The views** (`src/engine/views.ts`) carry whether sudden death is off, waiting or on, to the projector, the players and the control panel.
- **The server:**
  - a new `suddenDeath` command in `COMMANDS` (`src/server/protocol.ts`);
  - its case in the hub's `command()`, which answers with the room's reason when refused;
  - a new moment, sudden death started, from `momentsBetween()` in `src/server/hub.ts`;
  - **the heart drop is not an explosion.** The hub decides that a bomb went off when someone's hearts went down without an offline skip (`livesLost`). When sudden death starts, the dropped hearts must not play the boom, the explosion animation or the explosion's `lastEvent`; only the falling note;
  - **a start on Resume still gets its moment.** Today `momentsBetween()` gives no moments when the game was paused before, so the start on Resume needs its own handling and a test, or there'd be no announcement and no falling note.
- **The browser:**
  - the button in `host-bar.js` and `render-control.js`, with the same two-click handling as End game in `host-page.js` and `panel-page.js`;
  - the announcement and the tag in the circle (`render-circle.js`, `render-projector.js`, `render-player.js`);
  - the moment in `motion.js`;
  - the flame in `bomb.js`;
  - the styles in `style.css`.
- **Tests:** test-first as always, for every rule in the table, the button's states, the pending start on Resume, the refusals (Everyone at once, not running, already on), the moment and the renderers.
  - An end-to-end test presses the button in a real game.
  - The load test runs unchanged.
- **Measuring:** on the deploy preview, with the bot page (15 and 25 bots), press Sudden death and time how long it takes to reach a winner. Put the result in the pull request, so Roy can judge the numbers.
- **Docs:**
  - `README.md`: the button, and press it with about 4 minutes left;
  - `CLAUDE.md`: the design list, and "Where the game stands";
  - `docs/design-principles.md`: the announcement, the tag and the flame;
  - `docs/EXTENDING.md`: the new mode hook;
  - `docs/improvements.md`: the parked fuse limit, and the game-length clock;
  - `docs/screenshots/`: refreshed, with the new screens.

## Left to the builder

The exact names of fields, functions and tests, the CSS, and how the laptop's text box shows two hearts breaking at once (both together if it is simple, otherwise the nearest one breaks and the other simply empties).

## For Roy to decide

1. **The announcement: A** (under the bomb, mockups 1 and 6) **or B** (the screen dims, mockup 2).
2. **The words:**
   - "SUDDEN DEATH" with "One heart each. Short fuses." under it;
   - the button's second click, "Sudden death now?";
   - while paused, "Sudden death on Resume";
   - the ghost line, "Sudden death: no comebacks. Keep answering for ghost points".
