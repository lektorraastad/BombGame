# Bomb game: briefing for Claude

A classroom word game for Roy's 8th grade English (ESL) students at a Norwegian lower secondary school, inspired by BombParty on jklm.fun, which is blocked on the school network. Roy hosts the game on the classroom projector, and students (ages 13–14) join on school laptops with a room code and a nickname. Classes are usually 15 (split lessons) and sometimes 30.

Roy is a teacher, not a developer. Explain things in plain language, keep messages short, and give him exact clicks for anything he has to do himself, such as GitHub, Netlify, or downloading files.

## Where things are
- **Design and plans:** every design in `docs/superpowers/specs/` was approved by Roy before building, and each has a plan with the same date and name in `docs/superpowers/plans/`.
  - `2026-11-21-bomb-game-design.md`: the original design.
  - `2026-11-23-redesign-design.md`: the redesign (the circle, the bomb, avatars, themes).
  - Batch 1, `2026-11-26-difficulty-words-sound-design.md`: difficulty, words and names, the tick-tock sound.
  - Batch 2, `2026-11-26-spotlight-layout-design.md`: smaller bomb, bigger names, the current player's typing large under the bomb.
  - Batch 3, `2026-11-27-setups-housekeeping-design.md`: the Gentle, Normal and Fast setups, More settings.
  - Batch 4, `2026-11-27-look-and-moments-design.md`: name plates, the soft light, the Wordfire logo, short moments and new sounds.
  - Batch 5, `2026-11-28-end-of-game-design.md`: the winner and awards, the "Words we played" wall, Show words and Copy words, each laptop's private "Your game" card.
  - Batch 6, `2026-11-28-everyone-involved-design.md`: sparks on a seat for silent and ghost answers (never the words), everyday example words.
  - Batch 7, `2026-11-28-first-impressions-design.md`: the join page, the emoji page, the playing, ghost and out screens, the laptop's results.
  - Batch 8, `2026-11-29-top-three-fuse-design.md`: places 1 to 3 from the knock-out order, the fuse lap and the winner's tune. Roy's choices and mockups: `2026-11-29-batch-8-decisions.md` and `2026-11-29-batch-8-mockups/`.
  - Batch 9, `2026-11-30-host-screen-design.md`: the host screen, "Remember me" (host key), the Start bomb, the hiding bar, the control window.
  - Batch 10, `2026-11-30-polish-design.md`: the warm boom, names on one line, plain-text past words on the projector, "Could have said", a refused word coming back with "Esc to clear". The parked boom versions in `2026-11-30-boom-lab/` are dropped.
  - Batch 11, `2026-12-02-hearts-ghosts-words-design.md`: hearts in the laptop's text box, "You're out!", the ghost screen and "You're back!", the "Just watch" choice, a snappier Enter, more accepted words (answers only).
  - Batch 12, part 1, `2026-12-04-random-order-offline-skip-design.md`: the Random mode (a shuffled order each lap), the "You're next!" setting (the next student's own laptop only) and the offline skip (5 s, then a heart).
  - The bot page, `2026-12-02-bot-page-design.md`.
  - `docs/design-principles.md` holds the **visual design principles and the chosen "Workshop" theme**. Read it before any visual work.
  - `docs/superpowers/plans/` also has the early plans: connection test, engine, word lists and playable game.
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
  - `public/bots/` is the **bot page** (`/bots/`, a test tool on deploy previews and the dev server only: the production build deletes it, see `netlify.toml`). With the room code and the host passcode it fills a room with bots that play like students; `bot-brain.js` is the pure part, and `words.txt` is a copy of `known.txt` written by `npm run build:words`. Design: `docs/superpowers/specs/2026-12-02-bot-page-design.md`.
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
- **Netlify:** GitHub deploys to Netlify. The game server is **Netlify Server** (Early Access), with 1 instance. Roy is on Netlify's Personal plan. The Netlify project is called **wordfire** (https://wordfire.netlify.app), with no visitor login, so students can open it.
- **Deploy previews:** a draft pull request gets a preview at `https://deploy-preview-<number>--wordfire.netlify.app`. Previews run their own game server and the host passcode works there, and building a preview doesn't restart the live game (both checked 23 November 2026).
- **Connection limit:** WebSocket connections close after 30 minutes, and clients reconnect automatically.
- **Passcode:** `HOST_PASSCODE` is a Netlify environment variable. It's never logged, never sent to clients and never stored in the browser.
- **Host key (batch 9):** when "Remember me" is ticked, the server answers a correct passcode with a host key (signed with a secret derived from `HOST_PASSCODE`, valid for a year), and that computer keeps it in `localStorage` (`wordfire.hostKey`) in place of the passcode. Like the passcode it's never logged, never shown and never sent to students. Changing `HOST_PASSCODE` signs every remembered computer out.
- **Health check:** `/api/health` shows word counts. The connection test is at `/check/`.
- **Fallback:** if Netlify Server stops working, the fallback host is Cloudflare. Only the adapter would change.
- **`@netlify/server`** is pinned to 0.1.6, the version every live build since 6 November 2026 used (it was `"latest"` until batch 3). Update it on a branch and test it on a deploy preview first.

## Rules that must not be broken
- **No deploys on lesson days.** A deploy restarts the server and ends every game, so use a branch and a Netlify deploy preview for anything Roy wants to try first.
- **Privacy:** no accounts, no analytics, no cookies, and no logging of nicknames or words. Rooms live in memory only.
  - Roy has approved changing this rule **when the counting is built** (see "What's next"), and not before. The new wording will be: "The game keeps anonymous counts of refused words and of results per letter group. It never stores who typed what, in which room, or when. A refused word is only shown once it has been typed in at least 3 different rooms." No accounts, no cookies and no storing of nicknames stay unchanged.
- **The projector and the ⚙ overlay never show** scores, ghost points, tokens or the passcode. Ghosts on the results screen are ranked without points. The overlay may be on a mirrored screen the class can see.
- **Student input is untrusted.** Validate every message, escape all rendered text, and never let one room or one client crash the server.
- **Design work never changes game logic.** Use themes (named colour lists chosen in settings) and the single swappable bomb file, as described in `docs/design-principles.md`.
- **Word lists:**
  - The Norwegian rude-word list blocks nicknames only, because it contains "fan", an English word students may answer with.
  - Roy's own `data/raw/blocked-extra.txt` blocks answers and nicknames.
  - Name lists and `known-extra.txt`: blocked words always win, so a name or known word on an answer block list is never accepted. Claude never adds first names (and leaves out cities and brands that are mainly first names, like Victoria or Alexa); if Roy adds one to `names-extra.txt`, that's his choice.
- **How we've built things so far:** test-first (watch each test fail before writing the code), a written design approved by Roy before any building, then a plan, then implementation with review. Keep that up.

## Where the game stands
- **Every design listed above is live** on https://wordfire.netlify.app: the redesign and batches 1 to 11 (batch 11 and the bot page merged on 2 December 2026, PR lektorraastad/BombGame#13), and batch 12 part 1, Random order and the offline skip (merged on 4 December 2026, PR lektorraastad/BombGame#15). Screenshots of every screen in every theme are in `docs/screenshots/`.
- **Not checked yet:** whether a closed laptop lid shows the student as offline quickly (the server has no ping), so the offline skip may not happen then.
- **The game has been used in real lessons** with Roy's class (by 2 December 2026).
- **The bot page** (`/bots/`) works on deploy previews and the dev server only.
- **Small known issues and parked ideas** are in `docs/improvements.md`: the lag fix ("Fewer full redraws", waiting until a classroom shows a freeze), the points ideas, plain-text past words on the laptops, and other possible future improvements.

## What's next
Batch 12 part 2, the counting, is being designed (4 December 2026). Roy plans new work with Claude in his claude.ai Project ("Bomb game"), whose doc `future-ideas.md` holds the ideas, and hands each one over when he wants it built. Build only what Roy asks for, with the usual short design, his approval, a plan and review.

Approved by Roy and waiting for him to say go, in this order:
1. **The counting:** anonymous counts of refused words and of results per letter group, a stats page behind `HOST_PASSCODE`, and a "practice room" tick box so test games aren't counted. Needs lasting storage (for example Netlify Blobs); deploy previews and the dev server must not write to the real counts. This is when the privacy rule above changes.
2. **Teachers create and share rooms:** one shared host link for other teachers, a Copy link button next to the room code, mode and setup on the Create screen, a "For teachers" page and a demo with computer players.

Later: the "Slate and violet" theme, the Teams and Class vs the bomb modes, and open games with a public lobby (on a second site).
