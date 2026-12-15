# The wordfire.no batch: design

15 December 2026. Written by Claude from Roy's two handovers of 15 December ("handover-domain.md", the address texts, and "the small batch that goes with wordfire.no"), checked against `main` at `ad66399`. Roy's answers in the chat that day are included. Mockups are in `2026-12-15-wordfire-no-batch-mockups/`.

**Decided (Roy):** the game's address is now **wordfire.no**, and everything the site says should say wordfire.no. wordfire.netlify.app keeps answering and does **not** forward (it's the fallback if a school filter blocks the new name). Roy shares the game with the other English teachers right after this deploy, with the host link and a PDF booklet, so this batch is **small and safe**:
- No game rule, timer, heart or word check is touched.
- No button the booklet names is renamed or moved: "More settings", "Copy words in the control panel", "Rename", "Kick", "Back to room", "Sudden death" and "Play again". Adding a second way to do something is fine.

## How it is shipped

- **One draft pull request** from `claude/peaceful-edison-pq5kop` into `main` (Roy, 15 December). It's built in five parts, A to E, in this order, and each push refreshes the same free deploy preview. Roy tries the last preview. If part E needs more thought, the batch is merged without it.
- **One production deploy** (15 credits), never on a lesson day: check `/api/health` first, where `"rooms":0` means nobody is playing.
- **The screenshots are re-made once, at the end** (`npm run screenshots`). The four pictures on the For teachers page (`public/teachers/*.png`) show only student screens, which this batch doesn't change, so the old files are kept.
- As always: test-first, then review.

---

## Part A: the address

Roy's address handover stands as written. These are its changes, plus the few it missed.

**What students and teachers see:**
1. `public/host.html`, "How a lesson works": "Students go to **wordfire.no** and type the code."
2. `public/teachers.html`, the phone line: "go to wordfire.no/control".
3. `public/app/teachers-check.js`, the two IT messages: "…Ask your school's IT to allow wordfire.no." and "…allow WebSockets for wordfire.no." These name **wordfire.no only** (Roy, 15 December).
4. `public/app/join-form.js`, the example in a comment: `"https://wordfire.no"`.

**The repo only:**

5. `tests/client/teachers-check.test.ts` follows the new messages. It is changed first and watched fail.
6. `scripts/screenshots.ts`: `SITE = "https://wordfire.no"`, and the comment above it.
7. **`README.md`:**
   - The live address becomes wordfire.no in the host-link steps (the check of `/api/health`, and the example link `https://wordfire.no/host#maple-river-stone-42`), the stats steps (`https://wordfire.no/stats/`), and two lines the handover missed: "next time the teacher can just open `wordfire.no/host`" and the `/check/` tip, "ask IT to allow `wordfire.no`".
   - The general "your-site" examples for anyone setting the game up, and the deploy-preview line, stay.
   - A short note: the live address is wordfire.no, and wordfire.netlify.app still answers.
   - A second short note: each computer remembers some things for each address (the host key, the last mode and setup, Back to room), so they start fresh once on wordfire.no.
8. **`CLAUDE.md`:**
   - "Every other design listed above is live on https://wordfire.no".
   - The host link example becomes `https://wordfire.no/host#<secret>`.
   - The Netlify bullet keeps the project's name, **wordfire**, and its netlify.app address.
   - The new bullet, worded as Roy gave it: **"Domain: the live address is https://wordfire.no (bought at domene.no on 15 December 2026, Netlify DNS, Let's Encrypt certificate renewed by Netlify). wordfire.netlify.app still answers and does not forward; it is the fallback if a school filter blocks wordfire.no, so don't add a redirect unless Roy asks."**
9. The examples in `tests/client/join-form.test.ts` and `tests/client/render-projector.test.ts` switch to wordfire.no. The long preview-address test and the e2e comment stay.

**Left as history:** the old plans and specs in `docs/superpowers/` and `docs/polish/`.

**Done when:** `grep -rn "netlify.app" public` finds nothing (after part C adds the page heads, too), and `grep -rn "wordfire.netlify.app" README.md CLAUDE.md scripts tests` finds only deploy-preview addresses and the fallback notes.

---

## Part B: five small fixes (items 2 to 6)

### Item 2: Copy words on the projector's results bar

- **Where:** the bar at the top during the results gets **Copy words**, after Show words: Play again · Show words · Copy words │ ⚙ More settings · Sound. It shows whenever the results have words, at every step (the finale, the awards and the wall), like the control panel's.
- **What it copies:** exactly what the control panel copies, the wall's words one per line. The projector already has that list (`view.results.words`, the same list the control panel gets as `view.words`), so the server is not touched and nothing new is sent.
- **"Copied":** shows for 2 seconds, at one fixed width so the bar doesn't jump, as Copy link does.
- **If the browser refuses the clipboard:** the words appear in a small box under the bar, over the stage, so nothing on the wall moves. Click in it, then Ctrl+A and Ctrl+C. It closes with the next click outside it or when the results end.
- **The control panel keeps its Copy words,** and so does the ⚙ overlay, which is the control panel.
- **The projector's own line** under a full wall, "+ 12 more: Copy words in the control panel" (`render-results.js`), becomes "+ 12 more: Copy words".
- **Text:**
  - `teachers.html`: "Copy words copies them, one per line. The button is on the bar at the top of the big screen and in the control panel."
  - README: "**Copy words** (control panel only)" becomes "**Copy words** (on the bar at the top of the big screen and in the control panel)".
- **Tests:** `renderHostBar` shows Copy words on results with words and not without them; the "+ N more" line; an e2e test that the bar copies the same words as the control panel.

### Item 3: a one-time hint, "Move the mouse for controls"

Mockups: `3-hint-15.png`, `3-hint-30.png`.
- **When:** on a computer's first game, the first time the game bar hides, a quiet line takes its place: "Move the mouse for controls". It is muted text in a faint pill, the same size as the bar's small text.
- **It goes away** at the first mouse move (the bar then shows as usual), or after 6 seconds, with a short fade (none with reduced motion).
- **It never shows again on that computer.** It's marked as seen the moment it shows, so a reload in the middle doesn't bring it back. The mark is kept with the other things the host computer remembers (`host-memory.js`, `wordfire.controlsHint`). It's per address, so a computer that used wordfire.netlify.app sees it once on wordfire.no: harmless.
- **The demo counts** as a first game.
- **Never** in the control window, and never while the game is paused (the bar stays up then) or while Sudden death's announcement shows.
- **Room:** it sits where the bar sits, on the bottom line under the circle. With 15 and 30 seats it stays clear of every seat (see the mockups).
- **Tests:** a pure rule in `host-bar.js` decides when it shows, tested with the clock passed in, plus remember and read in `host-memory.js`. An e2e test checks it shows once and not in a second game.

### Item 4: Unlock room on the control panel's results

- The control panel's results buttons get the same **Lock room / Unlock room** button as the lobby and the running game, after Copy words. So does the ⚙ overlay, which is the same panel.
- The server already accepts Lock and Unlock at any time, so only the button is new.
- Closes the "Room locked during a game" item in `docs/improvements.md`.
- **Test:** `renderControl` on results shows Unlock room when locked and Lock room when not.

### Item 5: the For teachers page, how long Everyone at once takes

- **The table cell** "A game takes", for Everyone at once: "Usually much quicker than Classic. It depends on the class."
- **The line under the table:** "A full class in Classic takes 20 to 25 minutes. Short on time? Start with Everyone at once, or click Sudden death in Classic or Random to end the game in a few minutes. For a new or weaker class, pick Gentle: easier letters, 3 lives and more time."
- No minutes for Everyone at once, because nobody has measured them.

### Item 6: no zero columns before a game

- **In the lobby**, the control panel's player list shows only the names, with Rename and Kick, and "offline" or "next game" where it applies. **Lives, Score and Ghost points come back when the game starts.** The ⚙ overlay, which shows only Lives, hides it the same way.
- **Nothing is lost:** Play again already sets everyone's lives, score and ghost points to 0 for the waiting screen, and the last game's numbers are on the results.
- **Test:** `renderControl` in the lobby has no Lives, Score or Ghost points column; during a game it does.

---

## Part C: a tab icon and a link preview (item 1)

Mockups: `1-icons.png` (every size, on light and dark tabs, beside Roy's portal icon), `2-link-picture.png` (the picture) and `2-link-card.png` (how a chat app shows it, as a plain card).

**The icon** is drawn from the game's own bomb (`bomb.js`, Workshop colours): the red ball, dark outline, tan ring and cap, the rope fuse and the flame. As in Roy's approved portal icon, it has no grey shadow under the ball and is cropped so the bomb fills the square. The tan ring gives it a light edge, so it shows on dark tabs too. At 16 pixels the ball and flame still read (checked in the mockup). The files, made once by a script (`npm run icons`, Playwright, like the screenshots) and committed:
- `public/favicon.svg`: the tab icon for modern browsers, clear background.
- `public/favicon.ico`: 16, 32 and 48 pixels in one file. Browsers ask for `/favicon.ico` by themselves, and today they get "not found".
- `public/apple-touch-icon.png`: 180 × 180, the same bomb on **ink navy** (`#182238`). A phone fills a clear background with black, and the bomb's dark outline would vanish.

**The link preview** (Claude's wording, Roy saw it):
- **Title:** "Wordfire: a word game for English lessons"
- **Text:** "Type a word with the bomb's letters in it, before it explodes."
- **Picture:** `public/wordfire-card.png`, 1200 × 630, the students' first-screen drawing (the bomb with "OR", the name and the sentence) on ink navy, with no room code. It's made by the same script, from the join page's own drawing (`firstScreen()`), so it always matches the game.

**Every page's head** gets the same lines (`index.html`, `host.html`, `teachers.html`, `control.html`, `stats/index.html`, `check/index.html`):
- the three icons;
- `description`;
- the preview tags (`og:title`, `og:description`, `og:image` with its size and a short alt text, `og:url`, `og:type`, `og:site_name`, `twitter:card` = large picture). The picture and `og:url` are absolute addresses on `https://wordfire.no`.

**The search engine lines:**
- **A canonical link on every page** naming its wordfire.no address (`https://wordfire.no/`, `/teachers`, `/host`, `/control`, `/stats/`, `/check/`), so a search engine lists wordfire.no and not the netlify.app address.
- **`noindex` on `/host`, `/control`, `/stats/` and `/check/`** (Roy, 15 December), so only the front page and the For teachers page show up in search results.

**What stays as it is:**
- The page titles in the tab.
- **The host link stays safe when pasted:** a chat app that reads it fetches `/host` without the part after `#`, because browsers and chat apps never send that part to a server. The secret never leaves the teacher's computer, and the card is the same as for the front page.
- **Privacy:** no new requests to other sites and no tracking. The icons and picture are plain files on the site, so nothing here changes the privacy wording.

**Tests:** a unit test reads every page in `public/` and checks the lines: the icon links, the preview tags with absolute `https://wordfire.no` addresses, the page's own canonical address, `noindex` on exactly the four pages, and that every file they name exists. It also checks that no page mentions netlify.app.

**What Roy can see on the preview:** the bomb in the tab, and the picture at `/wordfire-card.png`. The card itself points at wordfire.no, so it only appears in chat apps after the live deploy, and chat apps keep an old card for a while.

---

## Part D: click a word on the wall to show it big (item 7)

Mockups: `4-big-word-candidate.png`, `4-big-word-criticize.png`, `4-big-word-internationally.png`.

- **On "Words we played"**, the teacher clicks a word, and it fills the screen as the game's letter tiles on the stage colour, as big as fits. That's at most about a third of the screen's height, and a 15-letter word still fits on one line. It's for a short class talk ("What does it mean? Use it in a sentence").
- **Nothing else on it,** except one quiet muted line at the bottom: "Click or press Esc to go back". This is Claude's small addition, so a colleague knows how to get back. Roy can say no to it. No definition and no speaker button (saved in `future-ideas.md` for later).
- **A click anywhere or Esc closes it.** Esc closes the big word **before** anything else Esc does on that page (the ⚙ overlay, the name box). That's one listener that runs first and stops the key there.
- **The mouse shows a hand over a word.** The rarest and longest words can be clicked too. Words hidden behind "+ N more" can't.
- **The game bar stays hidden** while a word is big, even when the mouse moves, so it never sits on the word. Closing the word brings the bar back with the next mouse move.
- **On the projector page only, and only in this browser.** There's no new message to the server, so it can't affect a room. Showing a word from the control window or a phone would need a new command, and that waits.
- **It survives the projector's redraws.** The big word lives in its own layer outside the part that is redrawn on every view. It closes by itself when the wall goes away: on Play again (also when clicked in the control window) or when the room ends.
- **Motion:** a short pop-in (about 200 ms), none with reduced motion. No sound.
- **Text:** the For teachers page and the README get "Click a word to show it big, for a quick class talk." after the Copy words sentence.
- **Tests:**
  - A pure renderer for the big word (escaped, tiles).
  - A pure rule for when it's open (closed when the phase or step changes, or the word is no longer on the wall).
  - e2e on the dev server: click a word and it shows big; a redraw keeps it; Esc closes it without closing anything else; Play again closes it; the bar doesn't show over it.

---

## Part E: games per week on the stats page (item 8)

**Decided (Roy, 15 December):**
- **One number per week for the whole site.** No day, time, room, school or teacher.
- **Which games:** every game that starts with 4 or more players, outside practice and demo rooms, in all three modes. Everyone at once counts as a game played, but still nothing typed in it is counted.
- **A game counts when it starts** (Roy, 15 December). A false start or a restart with new settings adds one to that week. That small noise is accepted.

**How it's kept:**
- **The stored counts stay "version 1"** and get one optional new part, `weeks`: for each week, the date of its Monday and a count, e.g. `{ "2026-12-14": 7 }`.
  - Keeping version 1 matters if Roy ever publishes an older deploy again. The old code then reads the counts, drops `weeks` and keeps saving everything else. With "version 2" it would refuse the counts and stop saving altogether.
- **A week is Monday to Sunday by the server's clock (UTC).** Lessons are in the daytime, so it matches Oslo's weeks. The date comes from the hub's own clock, so the tests use the fake one.
- **Reading old counts:** stored counts **without** `weeks` (everything saved since 9 December) are read as "no weeks yet", **never** as invalid. A `weeks` part that is broken (a key that isn't a date, or a count that isn't a whole number from 0 up) makes the counts invalid, like any other broken part today. Then nothing is overwritten and the saving stops with "counts-invalid", as now.
- **Adding and Reset:** adding counts adds the weeks too. Reset empties them along with everything else, and the backup copy ("counts-previous") keeps them as it keeps everything.

**How a game reaches the number:**
- **Today a mode without counting reports nothing at all.** The room's `emit` returns early for Everyone at once. That changes for one thing only: **the game's start is reported for every mode.** Everything else from Everyone at once (prompts, words, refused words, the end) still never leaves the room.
- **On a game's start, the hub adds 1 to this week** when the room isn't a practice or demo room and 4 or more players are in, then saves at once, as it saves at a game's end today.
- **The existing counts don't change.** A start from Everyone at once makes a tally that is never eligible (`modeOk` is false, as today), and it reports no end, so its tally is simply dropped at the next start or when the room closes.
- **A counting bug still never reaches a game.** The `try`/`catch` in `emit` and in the hub stay as they are.
- **Counted once, at the start.** A game is counted however it ends: a winner, End game or Sudden death. **A game whose room closes before it ends is still in the weekly number,** because it was counted when it started. It's still dropped from the other counts, as today.

**The stats page:**
- A new section, **"Games per week"**: the last 12 weeks, newest first, e.g. "Week of 14 December 2026: 7 games".
- Weeks before the first counted week aren't shown. A week inside that span with no games shows 0.
- One line under the heading: "Every game started with 4 or more players, in all three modes. Practice and demo rooms aren't counted. A game counts when it starts, so this won't match the Games table, which only has finished Classic and Random games with a winner."

**The privacy texts** (Roy approved the changes on 15 December):
- `teachers.html`, "What Wordfire stores", after "…Never who typed what, in which room or when.": "It also counts how many games are played each week on the whole site, never in which room or school."
- **README:**
  - "It doesn't store nicknames or room codes, or the day or time of anything. It also counts how many games are played each week on the whole site."
  - "Not counted:" "Everyone at once" becomes "anything typed in Everyone at once".
  - In the part about the counts: "If you ever publish an older deploy again, it keeps every count but loses the week numbers."
- **CLAUDE.md:**
  - The privacy rule adds the weekly number of games to what is kept.
  - "Everyone at once is never counted" becomes "Nothing typed in Everyone at once is counted; the game itself counts as one game in the weekly number."

**Tests (each of the handover's six points):**
1. Today's stored shape (a real version-1 object without `weeks`, written out in the test) loads with the new code: same totals, no weeks, and a save on top of it keeps every old number and adds the week.
2. Everyone at once: a whole game reports exactly one event, the start, and the hub's counts gain one week and nothing else.
3. A counting function that throws never stops a game (the existing tests, plus one for the start in Everyone at once).
4. A game counts once at the start, whether it ends with a winner, End game or Sudden death. A game whose room closes mid-game is in the weekly number and not in the other counts. A practice room, a demo room and a game with 3 players add nothing.
5. The week: a Sunday 23:59 UTC and the next Monday 00:00 UTC land in different weeks, using the fake clock. The stats view shows 12 weeks at most, newest first, with zeros inside the span.
6. A broken `weeks` part makes the counts invalid. A missing one doesn't.

Deploy previews still never write the real counts, so the real stored counts can't be tried on a preview: test 1 is what protects them.

**Roy's own check:**
- **Before the live deploy,** he notes the totals at the top of `/stats/`.
- **After it,** the same totals are still there, and "Games per week" has appeared (empty until the first game).

---

## README lesson guide

Each new thing gets one line:
- Copy words on the bar, and clicking a word to show it big (beside Copy words).
- The one-time hint, beside "move the mouse to show the game bar".
- Unlock room on the results.
- The icon needs none.

## Closed in `docs/improvements.md`

- "Room locked during a game" (item 4).

## What Roy tries on the last deploy preview

- A tab shows the bomb icon, and `/wordfire-card.png` opens.
- A game with the bot page: "Move the mouse for controls" shows once, and not in the next game.
- **The results:**
  - Copy words on the bar.
  - Click a word: it shows big, and Esc closes it.
- **The control window:**
  - No zero columns before the game.
  - Lock the room during a game: the results offer Unlock room.
- **The For teachers page:** the new Everyone at once texts, the Copy words and click-a-word sentences, and the new privacy sentence.
- **`/stats/` on the preview:** "Games per week" shows the test games.
- **The host page's "How a lesson works"** says wordfire.no, and the For teachers phone line says wordfire.no/control. The preview's own projector shows the preview's address, as always.

## Left out on purpose

- Renaming "⚙ More settings": the booklet names it.
- Hints, late joiners as ghosts and the game-length clock: these are rule changes.
- The heartbeat.
- The "Control" panel clean-up.
- A time estimate on the waiting screen.
- A clock on the teacher's bar.
- A redirect from wordfire.netlify.app.
