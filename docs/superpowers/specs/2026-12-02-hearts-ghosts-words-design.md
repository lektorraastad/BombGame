# Batch 11: hearts, knock-outs, ghosts, a snappier Enter and more words

Status: **draft for Roy's approval** (2 December 2026). The decisions below were made with Roy in chat between 1 and 2 December 2026, with the mockups linked in each section.

## 1. Why
Students told Roy:
- they don't notice losing hearts;
- they don't notice they're out, because they type all the time, both on their turn and off it, for points.

Roy also wants:
- "Just watch" as a choice;
- a laptop that feels quicker when Enter is pressed;
- fewer good words refused ("animalistic" was refused; "million" is accepted, and was most likely refused because someone had already used it).

## 2. Approaches considered
- **Hearts:** we could make the corner hearts bigger, flash the whole screen, or move the hearts to where the student is looking (the text box). Roy chose the text box: students look at it all the time, on their turn and off it.
- **Knock-out:** we could show a banner that goes away by itself, or a screen the student must click through. Roy chose a click-through, so nobody misses it, and simplified it to "no card at all".
- **Lag:**
  - Instant feedback on Enter is small and helps on every network.
  - The redraw rework helps slow laptops, but is bigger, and Roy didn't notice lag with the bots.

  We do the first and park the second in `docs/improvements.md`.
- **Words:**
  - A bigger edition of the list we use: few gaps, mostly rare words, harmless.
  - The ENABLE word-game list: about 2,000 more.
  - A short hand-picked modern list for what no list has.

  We do all three.

## 3. Hearts inside the text box (laptop)
Mockup, final round: https://claude.ai/artifact/FmDEp76z5NaY4LhAJ2h8Eq

- **Where:** the student's hearts sit **inside the text box, on the left**, with a thin divider between them and the typing. This is the case on their turn and while waiting.
  - The hearts are drawn (SVG), not text.
  - A heart still left is filled in `--lives`; a lost heart is a grey outline.
- **The corner** shows only the score.
- **On the last heart:**
  - the box gets a soft red edge;
  - the heart beats gently;
  - "Last heart!" sits just above the box.
- **Not changed:** the projector's hearts under each name stay as they are.

## 4. Losing a heart (laptop)
Same mockup.
- About 1.5 s in all, and typing is never blocked. In order:
  - the heart swells and wobbles;
  - a crack draws down its middle;
  - it splits into two halves that fall and fade, leaving the empty outline.
- At the same time:
  - the box glows red briefly (softer and shorter than a refused word);
  - the other hearts give a tiny jolt;
  - "−1" floats up from the heart.
- This plays when `me.lives` goes down while the student is still alive.
- Losing the last heart plays the same animation, then the "You're out" screen (section 5).

## 5. "You're out" (laptop)
Mockup, version 3 "No card at all": https://claude.ai/artifact/AvKW2uXb2WT3JYkNjR7gWy

- The screen dims, and big "You're out!" shows on the dark screen.
- With **Play as a ghost**:
  - Under it are the comeback circles ○○○ › ❤ and "Answer 3 prompts in a row to come back". The number comes from the `comebackStreak` setting.
  - If comebacks are off or no longer possible, that line is "Keep answering for ghost points" and there are no circles.
- The **text box becomes the button**. It glows and pulses, reading "👻 Keep playing as a ghost", with "Click here or press Enter" under it.
  - Enter is ignored for the first second, so a student who was mid-word doesn't skip it by accident.
  - Clicking or pressing Enter goes to the ghost screen (section 6).
  - Only the laptop changes: the student is already a ghost on the server, as today.
- With **Just watch** (section 8): "You're out! Watch the rest of the game. You'll be back in the next one." with an **OK** button. OK shows today's out screen.

## 6. The ghost screen (laptop)
Mockup, B with the animated version: https://claude.ai/artifact/AvKW2uXb2WT3JYkNjR7gWy

- A dark violet night sky with faint twinkling stars.
- A glowing lilac outline turns the whole screen into a ghost: a rounded top and a wavy hem at the bottom. A "👻 GHOST" tab sits at the top.
- The corner shows "Ghost points".
- The box:
  - glowing lilac, with a bobbing ghost and "Ghost answer…";
  - the student's hearts aren't shown in it (they have none).
- "Back in the game" sits under the box, with the circles ticked off before a heart. It's left out when comebacks are off or closed.
- An accepted answer says "👻 +1 ghost point".
- The bomb and the players in the student's circle are paler.
- Colours are new tokens in every theme (for example `--ghost`, `--ghost-sky`), so themes still work.

## 7. The comeback moment (laptop)
Mockup (animated): https://claude.ai/artifact/6qKaejff2RKcKUfGHjuSbJ
- The third circle fills and pops, and the heart flies from the circles into the text box.
- The ghost look fades over about 1.1 s.
- "You're back! ❤" shows with a small burst for about 2 s.
- Then the normal screen returns with 1 heart in the box and "Score" in the corner.
- This plays when the student goes from ghost to alive during a game.
- The projector is unchanged: the seat comes back to life as today.

## 8. "Just watch"
- More settings → **When knocked out** gets two choices: **Play as a ghost** (the default, as today) and **Just watch**.
- This means registering the existing `noopActivity` in `ACTIVITIES` (`src/engine/registry.ts`) with the label "Just watch", and labelling the ghost "Play as a ghost".
- With Just watch:
  - a knocked-out student can't answer;
  - they see section 5's watch text, then the out screen;
  - there are no comebacks.
- The setups (Gentle, Normal, Fast) keep Play as a ghost.

## 9. A snappier Enter (laptop)
- Today, after Enter, the box empties at once, but the word only appears and the bomb only moves when the server's answer comes back. That's about 0.2 s on the school network, more when it's busy.
- **New:** on Enter, the student's word stays visible as lit tiles in a "sending" state straight away, in the same frame.
  - When accepted: the word does what it does today (it lands under the student's name, and the box empties).
  - When refused: it comes back to be fixed, as today.
- Nothing pretends: the bomb still moves only when the server says so. This is a laptop-only change, with no server change.
- **Parked:** the redraw rework (projector and laptop pages redraw everything 10 times a second during animations). It goes in `docs/improvements.md` with the measurements:
  - 4–8 ms per redraw at normal speed;
  - 35–70 ms on a computer slowed 6× with 30 players, with stalls up to 100 ms just after a word;
  - halved stalls without the 100 ms redraw.

## 10. More words
All the new lists are **answers only**. They're accepted, but they don't change how hard the letters are, and they're never example answers. Blocked words always win.

1. **The bigger edition of our list:** the SCOWL 2020 release, size 80, US and British (-ise) spellings, variants up to level 2, lower-case words only. It's saved as `data/raw/scowl-80-extra.txt`, holding just the words our list lacks (about 122,000), with its copyright notice added to `SCOWL-LICENSE.txt`. The newest edition's website is blocked from Claude's computer, and the 2020 release is the same author's list.
2. **ENABLE** (public domain): `data/raw/enable-extra.txt`, the words still missing after step 1 (about 2,000, such as "soya" and "verandah").
3. **Modern words:** `data/raw/modern-words.txt`, the list below once Roy has approved it. None of these are in any free list:
   - **Online and tech:** youtuber, youtubers, wifi, hotspot, hotspots, chatbot, chatbots, screenshotted, ereader, audiobook, audiobooks, gifs, unfollow, unfollowed, unfollowing, photobomb, photobombed, photobombs
   - **Games:** esport, esports, noob, noobs, laggy, respawn, respawns, respawned, respawning, speedrun, speedruns, speedrunner, speedrunners, speedrunning, walkthrough, walkthroughs
   - **Everyday:** bestie, besties, hangry, cringey, cringy, vibing, adulting, fomo, bingeable
   - **Things to do and wear:** glamping, jeggings, zipline, ziplines, ziplining, paddleboarding, upcycle, upcycled, upcycling
   - **For Roy to decide:**
     - text shortcuts: lol, omg, brb, btw, bff;
     - slang: rizz, yeet.

     They're left out unless Roy says yes.

"Rarest word" may now pick very rare words (for example "brachistochrone") when a student finds one. That's fine: it is rare.

## 11. Not changed
- The game rules (apart from the "Just watch" choice), scoring, the top three and the awards.
- The projector: no scores, no ghost points.
- The privacy rules. Nothing new is stored or logged.

## 12. Tests
- **Unit tests (renderers):**
  - hearts in the box: full, lost and last heart;
  - the corner without hearts;
  - the "You're out" screen in both choices, with comebacks on, off and closed;
  - the ghost screen's parts;
  - the comeback screen;
  - everything escaped.
- **Unit tests (motion):** when the heart loss, the out screen and the comeback start, including that they don't play on a refresh or in the lobby.
- **Engine:** "Just watch" is offered, and knocked-out players can't answer and never come back.
- **Words:**
  - the new raw files are read;
  - "animalistic", "youtuber" and "soya" are accepted, and a blocked word in a new list is still refused;
  - the prompt levels and the example answers are unchanged.
- **End-to-end:**
  - a student who loses a heart sees it break;
  - a student who's knocked out sees "You're out!", Enter in the first second does nothing, and clicking goes to the ghost screen;
  - with Just watch, OK shows the out screen;
  - Enter shows the sending tiles before the server answers.
- `npm run screenshots` gets the new screens in every theme.
