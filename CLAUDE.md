# Bomb game: briefing for Claude

A classroom word game for Roy's 8th grade English (ESL) students at a Norwegian lower secondary school, inspired by BombParty on jklm.fun, which is blocked on the school network. Roy hosts the game on the classroom projector, and students (ages 13–14) join on school laptops with a room code and a nickname. Classes are usually 15 (split lessons) and sometimes 30.

Roy is a teacher, not a developer. Explain things in plain language, keep messages short, and give him exact clicks for anything he has to do himself, such as GitHub, Netlify, or downloading files.

## Where things are
- **Design and plans:**
  - `docs/superpowers/specs/2026-11-21-bomb-game-design.md` is the original design, approved by Roy.
  - `docs/superpowers/specs/2026-11-23-redesign-design.md` is the redesign, approved by Roy, and `docs/superpowers/plans/2026-11-23-redesign.md` is its plan.
  - `docs/superpowers/specs/2026-11-26-difficulty-words-sound-design.md` is batch 1 of Roy's improvements (difficulty, words and names, sound), approved by Roy, and `docs/superpowers/plans/2026-11-26-difficulty-words-sound.md` is its plan.
  - `docs/superpowers/specs/2026-11-26-spotlight-layout-design.md` is batch 2 of Roy's improvements (smaller bomb, bigger names, the current player's typing large under the bomb), approved by Roy, and `docs/superpowers/plans/2026-11-26-spotlight-layout.md` is its plan.
  - `docs/superpowers/specs/2026-11-27-setups-housekeeping-design.md` is batch 3 of Roy's improvements (the Gentle, Normal and Fast setups, More settings, and housekeeping), approved by Roy, and `docs/superpowers/plans/2026-11-27-setups-housekeeping.md` is its plan.
  - `docs/superpowers/specs/2026-11-27-look-and-moments-design.md` is batch 4 (look and moments: name plates, the soft light, the Wordfire logo, and short moments for a correct word, a refused word, a lost heart, the example words, the win and a hidden fuse's tension, with three new sounds), approved by Roy, and `docs/superpowers/plans/2026-11-27-look-and-moments.md` is its plan.
  - `docs/superpowers/specs/2026-11-28-end-of-game-design.md` is batch 5 (the end of the game: the winner and up to four awards, then the "Words we played" wall, Show words and Copy words in the control panel, and each laptop's private "Your game" card), approved by Roy, and `docs/superpowers/plans/2026-11-28-end-of-game.md` is its plan.
  - `docs/superpowers/specs/2026-11-28-everyone-involved-design.md` is batch 6 (everyone involved: a spark on a seat when that student answers silently and a fainter one for ghosts, never showing the words; and example words that are always everyday words), approved by Roy, and `docs/superpowers/plans/2026-11-28-everyone-involved.md` is its plan.
  - `docs/superpowers/specs/2026-11-28-first-impressions-design.md` is batch 7 (first impressions: the join page, the emoji page with the 60 emoji in a circle round the bomb, tidier playing, ghost and out screens, and the laptop's results as two cards), approved by Roy, and `docs/superpowers/plans/2026-11-28-first-impressions.md` is its plan.
  - `docs/superpowers/specs/2026-11-29-top-three-fuse-design.md` is batch 8 (the top three and the fuse: places 1 to 3 from the knock-out order, a lit fuse round the ring revealing them, the top three gathering in the middle, the winner's own tune, then the award cards below and the word wall), approved by Roy, and `docs/superpowers/plans/2026-11-29-top-three-fuse.md` is its plan. Roy's choices and the mockups are in `2026-11-29-batch-8-decisions.md` and `2026-11-29-batch-8-mockups/`.
  - `docs/design-principles.md` holds the **visual design principles and the chosen "Workshop" theme**. Read it before any visual work.
  - `docs/superpowers/plans/` has the implementation plans: connection test, engine, word lists, playable game, the redesign, and batches 1 to 8.
  - `docs/EXTENDING.md` explains how to add game modes, knocked-out activities, settings, prompt types and themes, and how to swap the bomb.
  - `README.md` is Roy's setup guide and how to run a lesson.
  - `docs/improvements.md` lists Roy's requested improvements, with leads into the code.
- **Code:**
  - `src/engine/` is the pure game engine (rooms, Classic, Everyone at once, ghost mode, views). It has no network code.
  - `src/words/` and `scripts/build-words.ts` build `data/generated/` from `data/raw/`. That runs on every Netlify build.
  - `data/raw/` also holds the CEFR-J list (`cefrj-vocabulary-profile-1.5.csv`) and Claude's name lists: `names-places.txt` (sections `# countries`, `# nationalities and languages`, `# cities`), `names-holidays.txt` and `names-brands.txt`. Roy may add two optional files: `known-extra.txt` (accepted, counts as known, makes letters easier and can be an example answer) and `names-extra.txt` (accepted as answers only).
  - `data/generated/beginner.txt` holds the beginner words (CEFR-J A1–A2, known names, `known-extra.txt`). Prompt levels come from them (`LEVEL_MIN` in `src/engine/prompts.ts`), and example answers are picked from them first.
  - `src/server/` holds the transport-independent hub, protocol and passcode handling.
  - `netlify/server/index.ts` is the thin Netlify Server adapter. It can't run locally.
  - `scripts/dev-server.ts` is the local server with a minimal WebSocket implementation (`npm run dev`, passcode `test`).
  - `public/` is the browser client: plain ES modules with no build step. The renderers are pure functions returning escaped HTML, and only the `*-page.js` files touch the DOM.
- **Tests:**
  - `npm test` runs the unit tests.
  - `npx tsc -p tsconfig.json` runs the type check.
  - `npm run test:e2e` runs the Playwright end-to-end tests.
  - `npm run load-test` runs 32 bots.
  - `npm run screenshots` refreshes `docs/screenshots/` (every screen in every theme).
  - A fresh cloud session has no `node_modules`: run `npm install` first (it makes a `package-lock.json`, which is git-ignored and never committed).
  - Playwright isn't a project dependency: `scripts/playwright-path.ts` finds it in `/opt/npm-tools` or `/opt/node-tools` (or `PLAYWRIGHT_PATH`), and the e2e tests fail if it's missing.

## Hosting
- **Netlify:** GitHub deploys to Netlify. The game server is **Netlify Server** (Early Access) on the free plan, with 1 instance. The Netlify project is called **wordfire** (https://wordfire.netlify.app), with no visitor login, so students can open it.
- **Deploy previews:** a draft pull request gets a preview at `https://deploy-preview-<number>--wordfire.netlify.app`. Previews run their own game server and the host passcode works there, and building a preview doesn't restart the live game (both checked 23 November 2026).
- **Connection limit:** WebSocket connections close after 30 minutes, and clients reconnect automatically.
- **Passcode:** `HOST_PASSCODE` is a Netlify environment variable. It's never logged, never sent to clients and never stored in the browser.
- **Health check:** `/api/health` shows word counts. The connection test is at `/check/`.
- **Fallback:** if Netlify Server stops working, the fallback host is Cloudflare. Only the adapter would change.
- **`@netlify/server`** is pinned to 0.1.6, the version every live build since 6 November 2026 used (it was `"latest"` until batch 3). Update it on a branch and test it on a deploy preview first.

## Rules that must not be broken
- **No deploys on lesson days.** A deploy restarts the server and ends every game, so use a branch and a Netlify deploy preview for anything Roy wants to try first.
- **Privacy:** no accounts, no analytics, no cookies, and no logging of nicknames or words. Rooms live in memory only.
- **The projector and the ⚙ overlay never show** scores, ghost points, tokens or the passcode. Ghosts on the results screen are ranked without points. The overlay may be on a mirrored screen the class can see.
- **Student input is untrusted.** Validate every message, escape all rendered text, and never let one room or one client crash the server.
- **Design work never changes game logic.** Use themes (named colour lists chosen in settings) and the single swappable bomb file, as described in `docs/design-principles.md`.
- **Word lists:**
  - The Norwegian rude-word list blocks nicknames only, because it contains "fan", an English word students may answer with.
  - Roy's own `data/raw/blocked-extra.txt` blocks answers and nicknames.
  - Name lists and `known-extra.txt`: blocked words always win, so a name or known word on an answer block list is never accepted. Claude never adds first names (and leaves out cities and brands that are mainly first names, like Victoria or Alexa); if Roy adds one to `names-extra.txt`, that's his choice.
- **How we've built things so far:** test-first (watch each test fail before writing the code), a written design approved by Roy before any building, then a plan, then implementation with review. Keep that up.

## What's next
1. **The redesign is live** (merged on 25 November 2026 at Roy's request; design: `docs/superpowers/specs/2026-11-23-redesign-design.md`). Screenshots of every screen are in `docs/screenshots/`. Things for Roy to watch in the first lesson: the Night fuse theme's red letters on the projector, and typing with a Norwegian keyboard (letters like é) while live typing is on.
2. **Roy's improvements after testing** (details and code leads in `docs/improvements.md`):
   - a smaller bomb, so names and typing can be bigger;
   - more even difficulty for the letters (some are very hard);
   - a nicer, less annoying ticking sound.

   Each one needs a short design that Roy approves before any building.
   - **Batch 1 is live** (difficulty, words and names, the tick-tock sound and the Sound button; merged on 26 November 2026 at Roy's request, PR lektorraastad/BombGame#2). Things for Roy to watch in the first lesson: whether Normal feels right for the class, and whether the tick-tock is loud enough on the classroom speakers.
   - **Batch 2 is live** (layout: the spotlight, smaller bomb, bigger names; merged on 27 November 2026 at Roy's request, PR lektorraastad/BombGame#3).
   - **Batch 3 is live** (the Gentle, Normal and Fast setups, More settings, and housekeeping; merged on 27 November 2026 at Roy's request, PR lektorraastad/BombGame#4). All three of Roy's improvements are now done. Things to watch in the first lesson: whether Normal suits the class, the tick-tock volume, and whether names and the spotlight read well from the back.
   - **Batch 4 is live** (look and moments: name plates, the soft light, the Wordfire logo, six short moments and three new sounds; merged on 28 November 2026 at Roy's request without a deploy preview; design: `docs/superpowers/specs/2026-11-27-look-and-moments-design.md`). It changes no game rules. Things for Roy to watch in the first lesson: the name plates and the logo from the back of the room, whether the moments feel right and never slow the game, the new sounds' volume, and typing é on a Norwegian keyboard.
   - **Batch 5, the end of the game, is live** (merged on 28 November 2026 at Roy's request without a deploy preview; design: `docs/superpowers/specs/2026-11-28-end-of-game-design.md`). It changes no game rules. The results show the winner and up to four awards (Longest, Rarest or a combined "Longest and rarest", Most words, then Comeback or Best ghost), with no numbers per student; after 10 s, or on **Show words**, the projector shows "Words we played"; **Copy words** copies the wall in Roy's browser only; each laptop shows a private "Your game" card in place of the score. New generated files: `data/generated/ranks.txt` and `names.txt` (for the rarest word). Screenshots: `docs/screenshots/*-13-projector-results.png`, `*-21-projector-results-words.png`, `*-14-student-results.png` and `workshop-22-control-results.png`. Things for Roy to watch in the first lesson: whether 10 s on the awards feels right, the award cards and the wall from the back of the room, whether "Rarest word" picks words that feel rare, and Copy words pasted into a worksheet or Quizlet.
   - **Batch 6, everyone involved, is live** (merged on 28 November 2026 at Roy's request without a deploy preview; design: `docs/superpowers/specs/2026-11-28-everyone-involved-design.md`). It changes no game rules. A seat sparks (a ring and six star points from the emoji, about 0.7 s, no sound) when that student answers silently, and a ghost's answer gets a fainter spark; the words are never shown. Example words are now always everyday words (or fewer of them). Screenshot: `docs/screenshots/workshop-23-projector-spark.png`. Things for Roy to watch in the first lesson: whether the sparks are visible from the back of the room but not distracting, whether older laptops keep up in a busy 30-student game, and whether the example words feel right.
   - **Batch 7, first impressions, is live** (merged on 29 November 2026 at Roy's request after he tried the deploy preview, PR lektorraastad/BombGame#8; design: `docs/superpowers/specs/2026-11-28-first-impressions-design.md`). It changes no game rules; the only server change is that a laptop's view lists the bonus letters (`me.bonusLetters`). The site is called Wordfire everywhere. The join page shows a small example of the game next to the form, with the room code in four tile slots, and is always in the Workshop theme. The emoji page shows the student's emoji, name and the emoji's word on the left, and the 60 emoji in three rings round the bomb on the right, with "Surprise me". The playing, ghost and out screens get a score panel, a "Thea's turn" line, small answer labels and the bonus letters as tiles (the out screen is a fallback: no game reaches it today). The laptop's results are two cards, the winner and "Your game". Screenshots: `docs/screenshots/workshop-01-student-join.png`, `*-02-student-lobby.png`, `*-25-student-lobby-2.png`, `*-26-student-lobby-15.png`, `*-05-student-lobby-30.png`, `*-06-student-classic-turn.png`, `*-07-student-classic-waiting.png`, `*-12-student-ghost.png`, `*-24-student-out.png` and `*-14-student-results.png`. Things for Roy to watch: the join page on a real school laptop, whether the emoji circle is quick to pick from, and the red lit tiles in Night fuse (the bonus letters, the award labels and the winner's banner are red there).
   - **Batch 8, the top three and the fuse, is live** (merged on 29 November 2026 at Roy's request without a deploy preview, PR lektorraastad/BombGame#10; Roy checked `/api/health` afterwards; design: `docs/superpowers/specs/2026-11-29-top-three-fuse-design.md`, whose section 11 lists the changes Claude made while building, approved by Roy on 29 November 2026; plan: `docs/superpowers/plans/2026-11-29-top-three-fuse.md`). It changes no game rules: the engine adds `results.places` (places 1 to 3 from the knock-out order, ids only, never points) and waits 21.5 s instead of 11.5 s before the word wall when there are places. After a won game a lit fuse runs once round the class's circle from the winner's seat; third and second place walk to the middle, then the winner, with a burst of tiles; the award cards come in below, and the wall about 20 s after the results show. The laptops play the same in the student's own circle beside "Your game", silently. New projector sounds: a fizz while the fuse burns, the chime for places 3 and 2, and the winner's own tune (it replaces the fanfare). Screenshots: `docs/screenshots/*-13-projector-results.png` (the end picture with the cards), `*-14-student-results.png` (the laptop's finale beside "Your game") and `workshop-27-projector-finale-lap.png` (the fuse part-way round). Things for Roy to watch in the first lesson: the fuse and the top three from the back of the room, the fizz and the winner's tune on the classroom speakers, 30-student games on older laptops, and whether about 20 s from the results to the word wall feels right, and an award tie with six to eight names (whether the card reaches the names above it). Small issues left for later are at the end of `docs/improvements.md`.
3. **Batches 9 and 10 are agreed but not built** (30 November 2026). Both written designs need Roy's approval, then one plan each. They are built on one branch, batch 9 first, and go to **one deploy preview**; Roy is in no hurry.
   - **Batch 9, the host screen:** a new `/host` page, Start on the lobby bomb with Mode and Setup in the corner, a bar that hides after 2 s (bottom during a game, top after it), a tidied control window, and "Remember me" with a server key. Design: `docs/superpowers/specs/2026-11-30-host-screen-design.md`.
   - **Batch 10, the polish** (from Gemini's second opinion, reviewed with Roy): the new boom, names on one line, past words as plain text on the projector, the labelled "Could have said", a tidier ghost screen, a clear "YOUR TURN!", a refused word put back in the box, and the prompt on the "Your game" card. Design: `docs/superpowers/specs/2026-11-30-polish-design.md`. Roy still has to pick plain text or tiles for the laptops' past words from two screenshots.
   - The boom is chosen (batch 10, section 4.1); the six parked versions in `docs/superpowers/specs/2026-11-30-boom-lab/` are dropped.
4. **After that:** nothing is in progress. Wait for Roy's report from the first classroom trial, then design any adjustments with him (short design, Roy's approval, plan, build with review), on a branch with a deploy preview if he wants to try it first.
5. **Later:**
   - the "Slate and violet" theme;
   - the Teams and Class vs the bomb modes;
   - adjustments after the first classroom trial.

   The game was deployed and tested by Roy at home on 22 November 2026, but hasn't been tried in a real lesson yet.
