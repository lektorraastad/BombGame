# Wordfire – the polish round, batch 1: brief for Claude Code (12 December 2026)

Written by Claude in the Project chat of 12 December 2026, from Roy's decisions that day; last revised that evening with his final decisions (the arrow beside three-letter tiles, the new logo, and logo version 6 saved for later). Code references are to commit `383ac45` (the live site); check them again before building. **Everything in this brief is decided by Roy.** The details and values live in the docs named in each section; this brief says what goes in, in what order, and how it reaches the live site.

**Where the docs are:** every doc this brief names is in the same folder as this brief (`docs/polish/`), copied from Roy's Claude Project, except `next-round.md`, `teacher-side.md` and `future-ideas.md`, which this batch doesn't need. See `README.md` in this folder.

## Why
Roy shares the site with the other English teachers at his school in the week of 14 December 2026. This batch is everything a new colleague and their class meet in their first lessons: the new bomb, the first screens, the new logo, the lobby, the playing screens, the results, the "For teachers" page, a few ease-of-use fixes and the animation items he chose.

## How to work
- **One short design first** for the whole batch, which Roy approves before anything is built. Then a plan, test-first where there is behaviour to test, as usual.
- **One branch for the whole batch: `polish`**, made from `main`. Every pull request below targets `polish`, not `main`.
- **Why:** on Roy's Netlify plan every production deploy costs 15 credits, while deploy previews and branch deploys cost nothing. Each pull request gets a free preview for Roy to try; at the end Roy merges `polish` into `main` once, which is the only paid deploy.
- **Setup to check first:** Netlify builds deploy previews only for pull requests into the branches its settings name. Check that pull requests into `polish` get a preview (in Netlify: the project's build and deploy settings, branches and deploy contexts, add `polish` as a branch deploy branch if needed). If something there needs Roy's click, tell him exactly what to change.
- **Nothing lands on `main` before the final merge**, not even a docs commit: any push to `main` starts a paid deploy. Design docs, plans and notes go on `polish` too.
- **Never deploy on a lesson day.** Roy picks the day for the final merge.
- Roy may stop after any pull request and merge what is done; the order below keeps the site working at every step.
- Run `npm test`, `npx tsc -p tsconfig.json` and `npm run test:e2e` before each pull request. Tests that pin old text or CSS are named in the docs; change the test first.
- Check every screen in a school laptop's browser window (1366 × 641) and on a projector (1920 × 1080). Respect reduced motion everywhere, as the code already does.

## The pull requests, in order

### 1. The new bomb
Everything in `bomb-changes.md`, changes 1 to 6:
- The arrow and the fuse fixed together; the bigger red body (changes 1 and 2).
- Workshop's stage becomes ink navy `#182238` (`design-principles.md`, Themes; the trial used `#1E2A42` for `--stage-light` and `#101828` for `--panel`).
- The smaller bomb: 20% on the emoji screen, 28% on the projector with two rings, 32% on the laptops with two rings; the fuse unlit on the emoji screen (change 5).
- The new bomb look on every screen and in every theme (change 6). **Look at the ground shadow during the explosion** (Roy asked for this specifically; the shadow sits outside `.bomb-body`, see change 6).
- The finale rope gets the new fuse's dark edge (`handover-polish.md`, "The results and finale", 5).
- The repo's `docs/design-principles.md`, section 6: replace "Nothing else moves, and nothing new moves on the playing, ghost or out screens." with Roy's sentence "The bomb should be the main focus." Don't list the new movements there.
- **The whole arrow shows beside three-letter tiles on a student's laptop** (decided 12 December, "1B").
  - **Problem:** on a laptop, three letter tiles are wider than the red ball, so when the arrow points sideways the tiles hide its back half and only a small tip shows. Students watching someone else's turn rely on the arrow. It was a review point in `bomb-changes.md` ("the arrow behind three-letter tiles") and is true on the live site today.
  - **Decided:** the three-letter tiles on the laptop get a little smaller, so the whole arrow shows. Two-letter prompts keep their size. Roy chose this from the picture "Wordfire - arrow behind three-letter tiles.png" (row B), over drawing the arrow on top of the tiles (row C), which cuts across the last tile's edge.
  - **Claude's notes:** the mockup changed `.circle.compact .p-prompt` from `27cqw` to `24cqw` (`public/app/style.css:487`), about 11% smaller, with the new bomb and one ring, prompt "REA". The mockup's rule hit every prompt; the build needs a way to tell a prompt of three letters or more from a shorter one (a class from the renderer, since the renderers are pure). Check the laptop's other sizes too: two rings (`:489`, `22cqw`) and the visible timer (`:495` and `:497`). **Check the projector as well** (`.p-prompt` `25cqw`, `:747`; two rings `:755`): Claude only looked at the laptop. Moving the arrow further out is not an option: its tip would reach the flame and, with two rings, the inner seats (`bomb-changes.md`, change 1).

### 2. The word box (student's laptop)
- "CONTAINS" hidden on the bomb in contains-only rooms, with the rule in the turn box (`bomb-changes.md`, change 3). This is the only part of the batch that changes what the server sends: the laptops must know which kinds of letters a room deals.
- The same rule in the waiting box and the ghost box; the clearer (light cream) hint (`handover-polish.md`, "The playing screens", 1 and 2).
- "You're back!" no longer covers whose turn it is; the ghost outline no longer crosses "Room" (same section, 3 and 4; not drawn as mockups, so show Roy screenshots).
- Letters typed anywhere go into the word box (`handover-polish.md`, "Ease of use", 3).

### 3. The first screens and the logo
- Students' first screen: cursor in the room code with a blinking caret, flame at 0.9 s, cursor moves to the name after the fourth letter, layout "B3-3" (`first-screen.md`, 1 to 4; drawing values in `handover-polish.md`, "The first-screen drawing").
- The teachers' page follows the students' screen (`first-screen.md`, 5).
- The "Try the demo" fix (`first-screen.md`, 6).
- A mistyped code says what is wrong (`handover-polish.md`, "Ease of use", 2).
- **The new logo, the same on every screen** (decided 12 December). Roy chose version 2, "The game's own flame", perfected, from six mockups ("Wordfire - logo 2 perfected.png"). **All its values are in `logo.md`.** In short: the logo's thin tan line becomes the new bomb's rope (dark edge, tan core), its flame becomes the same shape as the bomb's flame in a game, and the same drawing is used everywhere `renderLogo` is used. On the first screens the same rope starts at the big bomb's cap.
  - **Where `logo.md` and the older B3-3 notes disagree, `logo.md` is right:** the rope is 15.5 and 8.2 wide in the logo's units (the older notes say 10.5 px and 5.6 px at 1366 × 768, which is thicker), the rope's path sits lower, and the flame is the bomb's flame shape at one size on every screen (the older notes use the logo's old flame, 1.28 times bigger on the first screen).
  - **Not version 6.** Roy saved version 6, "The whole bomb", for later (see "Saved to look at in the future" below). Don't build it.
- **The "o" and "r" rise once** (decided 12 December). In B3-3's sentence, the tiled "word" starts flat; 0.6 s after the page opens the "o" rises and turns spark, and the "r" follows 0.12 s later. Once only, then still. Under reduced motion they are simply shown raised. Values from Claude's mockup ("Wordfire - rising tiles and Join lift.mp4"), which Roy approved:
  ```css
  @media (prefers-reduced-motion: no-preference) {
    .join-line .tile.matched { animation: tile-rise 420ms cubic-bezier(0.34, 1.56, 0.64, 1) both; animation-delay: 600ms; }
    .join-line .tile.matched + .tile.matched { animation-delay: 720ms; }
    @keyframes tile-rise {
      from { transform: translateY(0); background: var(--tile); box-shadow: inset 0 -0.12em 0 var(--tile-edge), 0 0 0 var(--tile-ink); }
    }
  }
  ```
  The mockup drew it in today's layout with the sentence changed; in B3-3 the selector follows wherever the sentence's tiles end up. The curve is the code's "pop" (`--ease-pop` if animation item 6 is ever built). Roy's join screen must not replay it on redraws: check that the join page doesn't redraw the sentence.
- **A small lift on "Join the game"** for a mouse only (decided 12 December):
  ```css
  @media (hover: hover) and (pointer: fine) {
    #join #joinbtn { transition: transform 150ms ease-out; }
    #join #joinbtn:hover:not(:active) { transform: translateY(-3px); }
  }
  ```
  The general `button:active` press (`translateY(2px)`, `style.css:79`) still applies when pressed. Decide in the design whether the teachers' "Create a room" (`.spark-button`, same rule today) gets the same lift; Roy decided it for "Join the game".
- **The pages are not to be translated** (decided 12 December). On all four pages (`public/index.html`, `host.html`, `control.html`, `teachers.html`): `<html lang="en" translate="no">` and `<meta name="google" content="notranslate">`. Reason: colleagues' and students' browsers are likely set to Norwegian and may offer to translate the English game. Chrome honours it; a 2023 report says Edge ignored `translate="no"`, so test both.
- **The dark colour scheme and a theme colour** (decided 12 December). On all four pages: `color-scheme: dark` (CSS on `:root`, or `<meta name="color-scheme" content="dark">`) and `<meta name="theme-color">` with the stage colour (ink navy `#182238` for Workshop; with themes, setting it from `theme.js` keeps it right). Reason: the browser's own parts (the scrollbar on the "For teachers" page, the Mode dropdown in the Control panel, the Practice room tick box) can draw light on the dark stage. **Check after:** the tick box, the dropdown and any autofilled field still look right.

### 4. "Back to room" after the projector tab closes
`handover-polish.md`, "Ease of use", 1. On its own because it changes how the page remembers a room. Update the "For teachers" page's fix "The projector tab closed" to the new button.

### 5. The lobby and the "For teachers" page
- The lobby's five fixes (`handover-polish.md`, "The lobby", 1 to 5). The lobby's smaller logo (fix 5) is the new logo from pull request 3.
- The "For teachers" page's first three changes (`handover-polish.md`, "The For teachers page", 1 to 3).
- **For Roy on this preview:** try the bigger address from his back row before approving.

### 6. The results and finale
`handover-polish.md`, "The results and finale", 1 to 4 and 6 (5, the rope, is in pull request 1): the top three lower and faster, the award cards lined up, the word wall below the teacher's bar, the same word once on the laptop, no award card when more than 8 tie.

### 7. The animation items
From `animation-improvements.md`, Roy chose **1, 2, 3, 7, 8, 9 and 10, plus the check in 11**:
- 1: the last heart's heartbeat on the clock.
- 2: the Start bomb stays grown while students join (pull request 5 changes its label; build this on top of it).
- 3: the finale's place tiles pop from small and faded (with pull request 6's finale changes in place).
- 7: the first arrow of a game swings in half a turn.
- 8: an emoji grows under the mouse on the emoji page (with the smaller bomb from pull request 1).
- 9: the example words fade out at the end of their 4 s (one ring only).
- 10: the ⚙ More settings panel slides in. The lobby's Copy link is hidden while the panel is open (pull request 5); check the two together.
- 11: check whether Rename and Kick blink under a still mouse during a game; fix only if they do, and ask Roy which of the two fixes.
Not chosen: 4, 5 and 6.

### 8. Last: the four student pictures
Re-make `public/teachers/students-*.png` with `scripts/screenshots.ts` once everything above is in (`handover-polish.md`, "The For teachers page", 4). They will show the new logo too.

## Not in this batch
- **Rule changes, their own round:** hints, the game-length clock and late joiners as ghosts (`next-round.md`, in Roy's Project).
- **Needs a design first:** the "Control" panel that repeats and differs from the lobby (`handover-polish.md`, "To fix later").
- **Not decided:** the lobby Start bomb's flame speed (0.5 s; Claude suggested keeping it); the passcode card taller than a laptop window (`first-screen.md`; teachers with Roy's link never see it); a shorter address with a domain of Roy's own.
- **Only if a class lags:** animation items 4, 5 and 6.
- **Turned down, don't build:** logo versions 1, 3, 4 and 5, and the other items in `handover-polish.md`, "Turned down by Roy".

## Saved to look at in the future (Roy, 12 December)
- **Logo version 6, "The whole bomb":** the same logo with a small bomb at the start of its rope, so every screen shows a small copy of the first screen. Roy liked it and asked for it to be kept. **Do not build it now.** Its full drawing and the things to look at if it is taken up are in `logo.md`, "Saved for later". It is also listed in `future-ideas.md` in Roy's Project, "From the polish round, for later".

## Newer than the other docs
Where this brief and another doc disagree, this brief is right:
- `handover-polish.md` and `bomb-changes.md` still list the arrow behind three-letter tiles as not decided. Decided: pull request 1.
- `handover-polish.md` still lists the logo in the lobby corner and in a game as a loose end, and `first-screen.md` says the logo elsewhere keeps its own fuse and flame. Decided: one new logo everywhere, pull request 3 and `logo.md`.
- `handover-polish.md`, `bomb-changes.md`, `first-screen.md` and `animation-improvements.md` say "Not handed over yet" at the top. They were written before Roy decided this batch. Everything this brief names is handed over; the rest is not.

## At the end
Tell Roy the `polish` branch deploy's address, what was built, what was checked and anything left out. Roy merges `polish` into `main` himself on a day without lessons.
