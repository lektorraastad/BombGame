# Handover to the Project: the wordfire.no batch is live (15 December 2026)

Roy, upload this file to the "Bomb game" Project and ask Claude there to bring every Project document up to date from it.

Claude in the Project: this note is from the Claude Code session that built and shipped the batch. Read it all, then go through each Project document and update it. The checklist at the end lists what to look for.

## What happened

- **The game's address is now https://wordfire.no.** Roy bought the domain at domene.no on 15 December 2026. It runs on Netlify DNS, and Netlify renews the certificate.
- **wordfire.netlify.app still works and does not forward.** It's the fallback if a school filter blocks wordfire.no. Don't add a redirect unless Roy asks.
- **Both handovers were built as one batch:** `handover-domain.md` and "the small batch that goes with wordfire.no" (items 1 to 8).
- **It shipped as one pull request:** GitHub PR #30, merged into `main` on Tuesday 15 December 2026 in the evening.
- **One production deploy (15 credits).** Before merging, `/api/health` showed `"rooms":0`. After the deploy it showed the new server running, `"counting":"live"` and `"hostLink":"on"`.
- **The design** is `docs/superpowers/specs/2026-12-15-wordfire-no-batch-design.md` in the repository, with mockups in `docs/superpowers/specs/2026-12-15-wordfire-no-batch-mockups/`. The plan is `docs/superpowers/plans/2026-12-15-wordfire-no-batch.md`.

## Roy's decisions during the batch

- The IT messages on the For teachers page name **wordfire.no only**.
- "Let's try to get everything to say wordfire.no." Every page, help text, the README and the screenshot script now use it.
- **No button the booklet names was renamed or moved:** More settings, Copy words in the control panel, Rename, Kick, Back to room, Sudden death and Play again. Some got a second place, which was allowed.
- **A game counts in "games per week" when it starts,** not when the first word is accepted.
- **noindex on /host, /control, /stats/ and /check/,** so search engines list only the front page and the For teachers page.
- **Claude could adjust the icon as it saw best.** It's the game's own bomb, drawn from `bomb.js`.
- **Roy approved the design**, including Claude's small addition: the line "Click or press Esc to go back" under the big word.

## What's new on the live site

### For the teacher on the projector
1. **Copy words on the top bar** during the results, after Show words: Play again · Show words · Copy words │ ⚙ More settings · Sound.
   - It copies the wall's words, one per line, exactly like the control panel's Copy words.
   - It says "Copied" for 2 seconds.
   - If the browser blocks the clipboard, the words appear in a small box under the bar to copy by hand (click in it, Ctrl+A, Ctrl+C).
   - The projector's line under a full wall now reads "+ 12 more: Copy words" (it used to say "… in the control panel").
2. **"Move the mouse for controls."** On a computer's first game, the first time the game bar hides, this quiet line shows at the bottom.
   - It goes at the first mouse move or after 6 seconds.
   - It never shows again on that computer. It's remembered per address, so a computer that used wordfire.netlify.app sees it once more on wordfire.no.
   - It never shows in the control window, while paused or during Sudden death's announcement.
3. **Click a word on "Words we played" to show it big,** for a quick class talk.
   - The word fills the screen as letter tiles, with "Click or press Esc to go back" at the bottom.
   - A click or Esc closes it. Play again also closes it.
   - It's on the projector only, with nothing sent to the server.
   - Words hidden behind "+ N more" can't be clicked.

### In the control panel
4. **Unlock room on the results screen.** Lock and Unlock now work after a game too. This fixes the "Room locked during a game" item in `docs/improvements.md`.
5. **No zero columns before a game.** In the lobby the player list shows only names, with Rename and Kick. Lives, Score and Ghost points come back when the game starts.

### The site itself
6. **The tab icon and the link card.**
   - The bomb shows in the browser tab and as the iPhone home-screen icon.
   - A link pasted into Teams or another chat shows a card: "Wordfire: a word game for English lessons", "Type a word with the bomb's letters in it, before it explodes." and a picture of the students' first screen.
   - A pasted host link stays safe: the secret after `#` is never sent to a chat app.

### For teachers page
7. **New texts.**
   - Everyone at once's time is now "Usually much quicker than Classic. It depends on the class."
   - The line under the table: "A full class in Classic takes 20 to 25 minutes. Short on time? Start with Everyone at once, or click Sudden death in Classic or Random to end the game in a few minutes. For a new or weaker class, pick Gentle: easier letters, 3 lives and more time."
   - The Copy words sentence now says the button is on the big screen's top bar and in the control panel, and adds "Click a word to show it big, for a quick class talk."

### The counts page (/stats/)
8. **Games per week.**
   - One number per week for the whole site. The week runs Monday to Sunday by the server's clock (UTC).
   - It counts every game started with 4 or more players, in all three modes. Practice and demo rooms never count.
   - The page lists the last 12 weeks, newest first. The first week counted is the week of 14 December 2026.
   - The line on the page: "Every game started with 4 or more players, in all three modes. Practice and demo rooms aren't counted. A game counts when it starts, so this won't match the Game lengths table, which only has finished Classic and Random games with a winner."
   - **One wording change from the approved design:** it says "the Game lengths table" (that section's real name) instead of "the Games table".
   - Counts are still "version 1". If an older deploy is ever published again, it keeps every count and loses only the week numbers.

## The privacy wording changed (approved as part of the design)

- **For teachers page:** after "Never who typed what, in which room or when." it now adds: "It also counts how many games are played each week on the whole site, never in which room or school."
- **README:** "It doesn't store nicknames or room codes, or the day or time of anything. It also counts how many games are played each week on the whole site."
- **"Not counted"** now says "anything typed in Everyone at once (the game itself still counts in the games per week)".
- **The rule in CLAUDE.md now reads:** "The game keeps anonymous counts of words students type and of results per letter group, and the number of games started each week on the whole site." And: "Nothing typed in Everyone at once is counted; the game itself counts as one game in the weekly number."

Any Project document that quotes the old privacy wording ("Everyone at once is never counted", "doesn't store … times") is now out of date.

## Still open (unchanged by this batch)

- **The Wi-Fi test:** a laptop that loses Wi-Fi without closing the lid. If the skip takes more than about 10 seconds, build the heartbeat (item 1 of `handover-hardening.md`).
- **Not checked yet:**
  - the control window on a phone;
  - whether a realistic Tell Roy message gets past Netlify's spam filter;
  - the link card in a real Teams chat.
- **Parked for later (already in `future-ideas.md`):** a definition or speaker button on the big word, and showing a big word from the control window or a phone.
- **What's next, in order:**
  1. The stats page proper (pull request 2): misspelling and missing-word lists, level suggestions, Copy buttons. It gets its own design once there are real counts.
  2. Teachers' own links and a Norwegian For teachers page.
  - Later: the Slate and violet theme, the Teams and Class vs the bomb modes, and open games with a public lobby.

## Checklist for updating the Project documents

- [ ] **Every address:** change `wordfire.netlify.app` to `wordfire.no`. That includes the host link (`https://wordfire.no/host#<secret>`), `/control`, `/stats/`, `/check/`, `/teachers` and `/api/health`. Keep wordfire.netlify.app only where it's described as the fallback.
- [ ] **`handover-domain.md`** and **the small-batch handover:** mark them done and live on 15 December 2026 (PR #30).
- [ ] **`future-ideas.md`:**
  - remove or tick the eight items built here: icon and link card, Copy words on the bar, the controls hint, Unlock room on the results, the Everyone at once texts, no zero columns, the big word, and games per week;
  - keep the big word's definition and speaker button and showing a word from the control window as ideas.
- [ ] **Any lesson booklet or teacher guide:**
  - Copy words is now also on the big screen's top bar;
  - you can click a word on the wall to show it big;
  - Unlock room works on the results;
  - new teachers see "Move the mouse for controls" once.
- [ ] **Privacy wording:** replace it with the new sentences above.
- [ ] **Any "where the game stands" or status doc:** add "the wordfire.no batch: live, 15 December 2026, PR #30". The sound upgrade (PR #29), polish batch 1 (PR #28) and the teacher side (PR #19) stay as they are.
- [ ] **Anything about the stats page:** add the "Games per week" section, counted from the week of 14 December 2026.
- [ ] **Tell me which documents you changed,** and list anything in them you weren't sure about.
