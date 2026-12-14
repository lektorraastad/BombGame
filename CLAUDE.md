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
  - Batch 12, part 2, pull request 1, the counting (collecting only), `2026-12-08-counting-collecting-design.md`: anonymous counts per letter group, refused and unknown accepted words, game lengths, the Practice room tick box and a plain `/stats/` page.
  - Part B, the small fixes, `2026-12-09-small-fixes-design.md`: a remembered computer is never locked out, a join link wins over an old room, more live typing starred, more rude answers blocked, the saved bonus heart with the "+1 heart" moment, and a reconnect that doesn't keep a room open.
  - Part C, Sudden death, `2026-12-10-sudden-death-design.md`: a button on the game bar and in the control window that ends a long game: one heart each, short hidden fuses (4 to 8 s), very easy letters, no bonus hearts, no comebacks, the "SUDDEN DEATH" announcement and tag. Mockups in `2026-12-10-sudden-death-mockups/`.
  - Teacher side, `2026-12-10-teacher-side-design.md` (with the Project handover `2026-12-10-teacher-side-handover.md` and mockups in `2026-12-10-teacher-side-mockups/`; plan `2026-12-10-teacher-side.md`): one shared host link for other teachers, the welcome and Create screens, Copy link, "Host a game" on the front page, the demo with computer players, the "For teachers" page (`/teachers`) with the Tell Roy form, players first in the control panel, a click on a name to rename or remove it, and a time hint on Sudden death.
  - The bot page, `2026-12-02-bot-page-design.md`.
  - Polish batch 1, `2026-12-12-polish-batch-1-design.md` (mockups in `2026-12-12-polish-batch-1-mockups/`, one plan per pull request, `2026-12-1x-polish-batch-1-pr<N>-*.md`): the new bomb with its arrow and fuse, "CONTAINS" moved into the word box, the new logo and first screens, Back to room, the lobby, the results and finale, seven animation items, and new pictures on the For teachers page. Roy's brief and the polish round's docs, copied from his claude.ai Project, are in `docs/polish/` (start with its `README.md`).
  - The sound upgrade, `docs/sounds/sound-design.md` (approved by Roy on 12 December 2026, every sound picked by 14 December) with the brief `docs/sounds/handover.md` and the plan `docs/superpowers/plans/2026-12-14-sound-upgrade.md`: every projector sound is a recording from `public/sounds/` (ElevenLabs), with today's synthesised sound as the fallback; the join bells, the game start, Sudden death and the award cards; the first turn waits for the game start's bell (1.32 s) and the first Sudden death turn for its bell (1.83 s); the heart moments 0.7 s after the bang and the chime. The separate parts of the mixed sounds are in `docs/sounds/parts/` (not served).
  - `docs/design-principles.md` holds the **visual design principles and the chosen "Workshop" theme**. Read it before any visual work.
  - `docs/superpowers/plans/` also has the early plans: connection test, engine, word lists and playable game.
  - `docs/EXTENDING.md` explains how to add game modes, knocked-out activities, settings, prompt types and themes, and how to swap the bomb.
  - `README.md` is Roy's setup guide and how to run a lesson.
  - `docs/improvements.md` lists Roy's requested improvements, with leads into the code.
- **Code:**
  - `src/engine/` is the pure game engine (rooms, Classic, Everyone at once, ghost mode, views). It has no network code.
  - `src/words/` and `scripts/build-words.ts` build `data/generated/` from `data/raw/`. That runs on every Netlify build.
  - `data/raw/` also holds the CEFR-J list (`cefrj-vocabulary-profile-1.5.csv`) and Claude's name lists: `names-places.txt` (sections `# countries`, `# nationalities and languages`, `# cities`), `names-holidays.txt` and `names-brands.txt`. Roy may add two optional files: `known-extra.txt` (accepted, counts as known, makes letters easier and can be an example answer) and `names-extra.txt` (accepted as answers only). `blocked-answers.txt` (part B) blocks answers only, never nicknames.
  - `data/generated/masked-words.txt` (part B) is the star list for live typing: every blocked answer and the Norwegian list, letters only, without "fan" (`maskTyping()` in `src/engine/words.ts`).
  - `data/generated/beginner.txt` holds the beginner words (CEFR-J A1–A2, known names, `known-extra.txt`). Prompt levels come from them (`LEVEL_MIN` in `src/engine/prompts.ts`), and example answers are picked from them first.
  - `src/server/` holds the transport-independent hub, protocol and passcode handling.
  - **The counting:** `src/engine/counting.ts` (the `CountEvent` the room reports), `counts: true` on Classic and Random and `ctx.dontCount()` (`src/engine/modes/`), `src/server/counting/` (`counts.ts` the totals, `keeper.ts` the saving, `memory-store.ts`, `stats-view.ts`, `choose-store.ts` which picks the store), `netlify/server/blobs-store.ts` (the Netlify Blobs store), the marker file `data/generated/counting-live.txt`, the stores `wordfire-counts` (live) and `wordfire-counts-test` (previews), and the `/stats/` page (passcode or remembered computer; Reset needs the typed passcode and keeps one copy).
  - `netlify/server/index.ts` is the thin Netlify Server adapter. It can't run locally.
  - `public/bots/` is the **bot page** (`/bots/`, a test tool on deploy previews and the dev server only: the production build deletes it, see `netlify.toml`). With the room code and the host passcode it fills a room with bots that play like students; `public/app/bot-brain.js` is the pure part and `public/app/demo-players.js` the joining (both also used by the demo room, so they stay on the live site), and `public/app/bot-words.txt` is a copy of `known.txt` written by `npm run build:words`. Design: `docs/superpowers/specs/2026-12-02-bot-page-design.md`.
  - **The teacher side:**
    - `public/app/host-link.js` takes the secret out of the address bar (`history.replaceState`), keeps it in memory only, sends it once as `{ t: "link", secret }` and stores the teacher key it gets back. `/host` and `/control` both use it.
    - `public/app/host-cards.js` is the pure code that picks which of the five cards `/host` shows (welcome, Create, "Open your host link", Reconnect, Back to room) and writes the lines under Mode and Setup. `host-page.js` draws them.
    - `public/app/host-return.js` is **Back to room** (polish batch 1): the computer's last room code and host token in `localStorage` (`wordfire.lastRoom`, 3 hours at most, never a demo), and the quiet check on load that the room still runs (the host token is a reconnect, not activity, so the check never keeps a room open).
    - `public/app/demo-players.js` joins and plays the demo's 8 computer players from the teacher's own tab (with `bot-brain.js` and `bot-words.txt`, moved to `public/app/` because the live build deletes `public/bots/`). The server side is `demo` in the create message (`src/server/hub.ts`, `DEMO_IDLE_MS`).
    - `public/teachers.html`, `public/app/teachers-page.js`, `teachers.css`, `teachers-check.js` (the four network checks, built on `runQuickChecks`) and `tell-roy.js` (the Tell Roy form, a Netlify form named `tell-roy`) are the **For teachers** page at `/teachers`. Its four student-screen pictures are `public/teachers/*.png`, written by `npm run screenshots`.
    - Keys: `src/server/passcode.ts` (passcode keys `v1.`, teacher keys `t1.`); the `link` message: `src/server/protocol.ts` and `src/server/hub.ts`.
  - `scripts/dev-server.ts` is the local server with a minimal WebSocket implementation (`npm run dev`, passcode `test`).
  - **The sound:** `public/app/sound.js` (the files, `SOUND_FILES`, gains and rates, the fallbacks, and the driver that decides when), `tick-styles.js` (tick and tock), `src/engine/bells.ts` (`TURN_BELLS`; the room holds a turn with `Game.hold` and the views carry `startsInMs`; the engine's default is no wait, the hub's is the real one), and `HEART_DELAY_MS` in `motion.js`.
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
- **Netlify:** GitHub deploys to Netlify. On Roy's plan every production deploy costs 15 credits; deploy previews and branch deploys are free. So a batch goes to `main` once, and a docs-only commit to `main` carries `[skip netlify]` in its message. The game server is **Netlify Server** (Early Access), with 1 instance. Roy is on Netlify's Personal plan. The Netlify project is called **wordfire** (https://wordfire.netlify.app), with no visitor login, so students can open it.
- **Deploy previews:** a draft pull request gets a preview at `https://deploy-preview-<number>--wordfire.netlify.app`. Previews run their own game server and the host passcode works there, and building a preview doesn't restart the live game (both checked 23 November 2026).
- **Connection limit:** WebSocket connections close after 30 minutes, and clients reconnect automatically.
- **Passcode:** `HOST_PASSCODE` is a Netlify environment variable. It's never logged, never sent to clients and never stored in the browser.
- **Host key (batch 9):** when "Remember me" is ticked, the server answers a correct passcode with a host key (signed with a secret derived from `HOST_PASSCODE`, valid for a year), and that computer keeps it in `localStorage` (`wordfire.hostKey`) in place of the passcode. Like the passcode it's never logged, never shown and never sent to students. Changing `HOST_PASSCODE` signs every remembered computer out.
- **Health check:** `/api/health` shows word counts. The connection test is at `/check/`.
- **Counts (batch 12 part 2):** the anonymous counts are kept in Netlify Blobs (`@netlify/blobs`, pinned to 11.1.12). Only the live build writes the marker file `data/generated/counting-live.txt` (see `netlify.toml`; the file is git-ignored). With the marker the server uses the store `wordfire-counts`. Without it, a deploy preview uses the store `wordfire-counts-test` (one per deploy, so it can be tried safely) and the dev server keeps counts in memory. Check `/api/health`: `"counting"` says `"live"`, `"test"` or `"off"`. No counts are in it.
- **Host link (teacher side):** `HOST_LINK_SECRET` is a Netlify environment variable (marked "Contains secret values", so Netlify sets the scopes to Builds, Functions and Runtime and takes one value per deploy context: the same in Production and Deploy Previews, Local development left empty), at least 16 characters; shorter or missing means the link is off and nothing else changes. The link is `https://wordfire.netlify.app/host#<secret>`. The page takes the secret out of the address bar at once, keeps it in memory only and sends it once; the server answers a right secret with a **teacher key** (starts `t1.`, signed with a secret derived from `HOST_LINK_SECRET`, valid for a year), kept in `localStorage` (`wordfire.hostKey`) like the passcode key (`v1.`). A teacher key opens create, reconnect (`host`) and `control`, never `stats` or `statsReset`. A right secret or a valid key always passes, even while the wrong-attempt limits block; a wrong secret counts as a wrong attempt. Changing `HOST_LINK_SECRET` ends teacher keys only; changing `HOST_PASSCODE` ends passcode keys only. The secret is never logged, shown or stored. `/api/health` shows `"hostLink": "on"` or `"off"`. The dev server's link secret is `test-link-secret-1234` (`/host#test-link-secret-1234`).
- **Tell Roy form:** a Netlify Form named `tell-roy` on `/teachers` (fields `word`, `message`, `from`, and the trap field `bot-field`). Roy turns on form detection (Forms → Enable form detection) and adds an email notification once.
- **Fallback:** if Netlify Server stops working, the fallback host is Cloudflare. Only the adapter would change.
- **`@netlify/server`** is pinned to 0.1.6, the version every live build since 6 November 2026 used (it was `"latest"` until batch 3). Update it on a branch and test it on a deploy preview first.

## Rules that must not be broken
- **No deploys on lesson days.** A deploy restarts the server and ends every game, so use a branch and a Netlify deploy preview for anything Roy wants to try first.
- **Privacy:** no accounts, no analytics, no cookies, and no logging of nicknames or words. Rooms live in memory only. The game keeps anonymous counts of words students type and of results per letter group. It never stores who typed what, in which room, or when. A typed word is only shown once it has been typed in at least 3 different rooms. Only the live site writes the real counts (deploy previews and the dev server never do). Roy approved this wording on 8 December 2026.
  - Messages a teacher sends with the Tell Roy form on `/teachers` are stored by Netlify Forms (with the sender's IP address) and emailed to Roy. The form asks teachers not to write student names, and nothing from it is ever shown on the site. Roy approved this wording on 10 December 2026 ("the sender's IP address" on 11 December).
  - Demo rooms ("Try the demo") are practice rooms, so they are never counted either.
  - Everyone at once is never counted. Games that start with fewer than 4 players and practice rooms are never counted.
- **The projector and the ⚙ overlay never show** scores, ghost points, tokens or the passcode. Ghosts on the results screen are ranked without points. The overlay may be on a mirrored screen the class can see.
- **Student input is untrusted.** Validate every message, escape all rendered text, and never let one room or one client crash the server.
- **Design work never changes game logic.** Use themes (named colour lists chosen in settings) and the single swappable bomb file, as described in `docs/design-principles.md`.
- **Word lists:**
  - The Norwegian rude-word list blocks nicknames. A word on it that is also in the English word lists ("fitte") is blocked as an answer too, except "fan", an English word students may answer with (`NORWEGIAN_ALLOWED` in `src/words/build.ts`). Live typing stars the whole Norwegian list, except "fan".
  - Roy's own `data/raw/blocked-extra.txt` blocks answers and nicknames.
  - `data/raw/blocked-answers.txt` blocks answers only, never nicknames ("hore" is inside the name Thore, "hora" inside Thora). Roy approved its words on 9 December 2026.
  - Name lists and `known-extra.txt`: blocked words always win, so a name or known word on an answer block list is never accepted. Claude never adds first names (and leaves out cities and brands that are mainly first names, like Victoria or Alexa); if Roy adds one to `names-extra.txt`, that's his choice.
- **How we've built things so far:** test-first (watch each test fail before writing the code), a written design approved by Roy before any building, then a plan, then implementation with review. Keep that up.

## Where the game stands
- **Polish batch 1: live** (merged into `main` on 13 December 2026, PR lektorraastad/BombGame#28, built as eight pull requests into the `polish` branch, lektorraastad/BombGame#20 to #27, each tried on its deploy preview). Each of those pull requests lists the small things it left out. The `polish` branch itself got no Netlify build, so try a whole batch on the last pull request's deploy preview.
- **Teacher side: live** (merged on 11 December 2026, PR lektorraastad/BombGame#19, after Roy tested it on its deploy preview): the host link, the welcome and Create screens, Copy link and "Host a game"; the demo, the "For teachers" page and Tell Roy; players first in the panel, the name box and the Sudden death hint. `HOST_LINK_SECRET` is set in Netlify and form detection is on. Not checked yet: the control window on a phone, and whether a realistic Tell Roy message gets past Netlify's spam filter (test messages landed in Spam; if real ones do too, add "check the Spam list" to the README).
- **Every other design listed above is live** on https://wordfire.netlify.app: the redesign and batches 1 to 11 (batch 11 and the bot page merged on 2 December 2026, PR lektorraastad/BombGame#13), batch 12 part 1, Random order and the offline skip (merged on 4 December 2026, PR lektorraastad/BombGame#15), batch 12 part 2's collecting (merged on 9 December 2026, PR lektorraastad/BombGame#16), part B, the small fixes (Roy tested it on its deploy preview on 10 December 2026, PR lektorraastad/BombGame#17), and part C, Sudden death (Roy tested it on its deploy preview and it was merged on 10 December 2026, PR lektorraastad/BombGame#18). Screenshots of every screen in every theme are in `docs/screenshots/`.
- **A closed laptop lid works:** in a lesson on 8 December 2026 a student closed their lid and the bomb skipped them right after.
- **Not checked yet:** a laptop that loses its Wi-Fi without closing the lid. That can leave a connection that looks open (the server has no ping), so the offline skip may wait. Build the heartbeat (item 1 of `handover-hardening.md` in Roy's claude.ai Project: the server pings every page about every 5 seconds and marks a page that hasn't answered for about 15 seconds offline) if Roy's Wi-Fi test takes more than about 10 seconds, or if a class is seen waiting out the fuse for a student who has gone.
- **The game has been used in real lessons** with Roy's class (by 2 December 2026).
- **The bot page** (`/bots/`) works on deploy previews and the dev server only.
- **Small known issues and parked ideas** are in `docs/improvements.md`: the lag fix ("Fewer full redraws", waiting until a classroom shows a freeze), the points ideas, plain-text past words on the laptops, and other possible future improvements.

## What's next
Batch 12 part 2, the counting, is built in pieces; the collecting (pull request 1) is live. Part B, the small fixes, and part C, Sudden death, are live too. Roy plans new work with Claude in his claude.ai Project ("Bomb game"), whose doc `future-ideas.md` holds the ideas, and hands each one over when he wants it built. Build only what Roy asks for, with the usual short design, his approval, a plan and review.

In this order:
1. **The stats page proper (pull request 2):** misspelling and missing-word lists, level suggestions, Copy buttons. It gets its own design once there are real counts.
2. **Teachers create and share rooms:** live since 11 December 2026 (PR #19). Not built: a link per teacher, a Norwegian "For teachers" page.

Later: the "Slate and violet" theme, the Teams and Class vs the bomb modes, and open games with a public lobby (on a second site).
