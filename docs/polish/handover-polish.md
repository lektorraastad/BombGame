# Wordfire – the polish round: where it stands (12 December 2026)

Written by Claude for a fresh chat, at the end of the Project chat of 11 and 12 December 2026, and added to in the afternoon and evening chat of 12 December (the bomb sizes, the lobby's five fixes, the playing screens' word box, the results and finale, the new bomb look, the "For teachers" page, the ease-of-use pass and the first batch). Read this first, then the docs it names. Code references are to commit `383ac45`.

## What Roy is doing
Roy wants the site as polished as possible before he shares it with other teachers, "sometime next week" (the week of 14 December): visual design, animation, ease of use.

**His answers when asked (11 December):**
- The game screens come first, "but both ideally" (the teacher screens too).
- Colleagues and students use the same kind of laptops as his.
- No formal accessibility standard. "I just want the site to be easy to use in general."
- Workshop theme only. The other themes can wait.
- Open to layout changes "if the case is really strong".
- Nothing about the site annoys him today.

**Nothing has been built.** Everything below is decisions and mockups. Claude Code builds only what Roy hands over, after a short design he approves, and never deploys on a lesson day.

## The first batch is decided (12 December, evening)
**The brief for Claude Code is `handover-polish-batch-1.md`.** It holds almost everything decided in the polish round, as eight pull requests on one `polish` branch, with one paid deploy at the end. Roy's reasons:
- On his Netlify plan a production deploy costs 15 credits each time; deploy previews and branch deploys are free. So every pull request gets a free preview, and Roy merges `polish` into `main` once. Roy: "If the preview branch is free we can split it up however you think is best."
- Roy wanted more in the first round than Claude first suggested, so the results, the rare laptop moments and the animation items are in it too.

## Decided, with where the details are
| What | Doc |
|---|---|
| Design rule: "The bomb should be the main focus." (replaces "everything else stays still") | `design-principles.md`, section 6 |
| Workshop's stage becomes ink navy, `#182238` | `design-principles.md`, Themes |
| The arrow and fuse fixed together; a bigger red body; "CONTAINS" hidden in contains-only rooms, with the rule in the student's word box | `bomb-changes.md`, changes 1 to 3 |
| A smaller bomb: 20% on the emoji screen, 28% on the projector with two rings, 32% on the laptops with two rings; the fuse unlit on the emoji screen | `bomb-changes.md`, change 5 |
| The new bomb look (dark outline, tan ring and cap, darker bottom edge, gloss, ground shadow) on every screen and in every theme; Claude Code looks at the shadow during the explosion | `bomb-changes.md`, change 6 |
| Students' first screen: cursor in the room code with a blinking caret; flame at 0.9 s; cursor moves to the name after the fourth letter | `first-screen.md`, 1 to 3 |
| Students' first screen layout "B3-3": bomb beside the name, one fuse and one flame, the tiled word inside the sentence, sentence lined up with the "w", one drawing, no "CONTAINS", "before it explodes" | `first-screen.md`, 4 |
| The teachers' page follows the students' screen, with its own line smaller underneath | `first-screen.md`, 5 |
| "Try the demo" on the first-visit card gets fixed, in the same batch as other improvements | `first-screen.md`, 6 |
| The lobby's five fixes: the bottom row lined up; Copy link with the teacher's buttons (fixed width, hidden while the "Control" panel is open); "NEEDS 2 PLAYERS" and "NEEDS 1 MORE"; no "+ 1 more" on the laptop; a bigger address and a smaller logo | This doc, "The lobby" |
| The playing screens: the same rule in every word box; a clearer hint; "You're back!" no longer covers whose turn it is; the ghost outline no longer crosses "Room" | This doc, "The playing screens" |
| The results and finale: the top three sit lower; the award cards line up; the word wall's heading below the teacher's bar; the laptop shows the same word once; the finale rope's dark edge; no award card when more than 8 tie | This doc, "The results and finale" |
| The "For teachers" page: the opening line on one line; the mode table at the page's text size; a failed network check marked clearly; the four pictures re-made after the batch | This doc, "The For teachers page" |
| Ease of use: "Back to room" after the projector tab closes; a clear message for a mistyped code; letters typed anywhere go into the word box | This doc, "Ease of use" |
| **12 December, evening:** the "o" and "r" tiles on the first screen rise once; a small lift on "Join the game" under the mouse | `handover-polish-batch-1.md`, pull request 3 |
| **12 December, evening:** `translate="no"` on every page; the dark colour scheme and a theme colour on every page | `handover-polish-batch-1.md`, pull request 3 |
| **12 December, evening:** animation items 1, 2, 3, 7, 8, 9 and 10, plus the check in 11 (not 4, 5 or 6) | `handover-polish-batch-1.md`, pull request 7; `animation-improvements.md` |
| **12 December, evening:** the first batch and how it is delivered (one `polish` branch, free previews, one paid deploy) | `handover-polish-batch-1.md` |

## The lobby (decided by Roy, 12 December)
**In the first batch** (`handover-polish-batch-1.md`, pull request 5). The picture is "Wordfire - the lobby - decided so far and suggested.png" (sent in the chat, not in the Project).

**Decided:** all five fixes, with both of the skills' changes to fix 2. "Decided" lines are Roy's; "Claude's notes" are the mockup's values and Claude's reading of the code, and Claude Code may change them in its design.

### 1. The bottom row lines up
- **Decided:** "Mode" and "Setup" sit on one line, and the teacher's buttons on the right line up with them.
- **Claude's notes:** today "Mode" sits lower than "Setup", because Setup has a line of text under it (`.p-corner.left`, `public/app/style.css:824`, `align-items: flex-end`). The mockup used `flex-start` and lifted the right corner (`.p-corner.right`) to `bottom: calc(4.6 * var(--cu))`.

### 2. "Copy link" moves to the teacher's buttons
- **Decided:** "Copy link" leaves its place beside the code and sits at the bottom right, between the count ("12 joined") and "⚙ More settings". The code then stands alone in the centre.
- **Decided, from `emil-design-eng`:** the button keeps one width for "Copy link" and "Copied". Without it, the count jumps 22 px for the 2 seconds "Copied" shows (measured in the mockup at 1920 × 1080).
- **Decided, from `design-critique`:** the lobby's Copy link is hidden while the "Control" panel is open, since the panel has its own. It also keeps the bottom-right buttons from wrapping as much.
- **Claude's notes:**
  - `copyLink(ui)` is in `public/app/render-projector.js:133`; the mockup moved it into `.p-corner-row` before the `data-more` button. `.p-link` is placed by `style.css:1953` (absolute, beside the code) and needs `position: relative; left: auto; top: auto; transform: none` in the new place, or it sits off-screen.
  - In the new place it takes the corner's quiet button style (dark, outlined), not the tan tile style.
  - When the clipboard refuses, the link box (`.p-link-box`) shows above the row, placed absolutely so nothing moves.
  - The "Control" panel open is `.overlay-open` (`style.css:828`).
  - The "For teachers" page doesn't say where Copy link is, so no text changes.

### 3. The Start bomb says how many are needed
- **Decided:** "WAITING FOR 2" becomes "NEEDS 2 PLAYERS" with nobody in the room and "NEEDS 1 MORE" with one. Today it still says "WAITING FOR 2" after one student has joined.
- **Claude's notes:** `render-projector.js:126`. Both fit on the bomb's label at 1920 × 1080 and 1366 × 641. Tests that pin the old text need updating (search `WAITING FOR 2`).

### 4. No "+ 1 more" on the laptop's names list
- **Decided:** with exactly 11 others, the list shows the 11th name instead of "+ 1 more", which takes the same room.
- **Claude's notes:** `MAX_OTHERS` (10) in `public/app/render-lobby.js:14`, used at `:72` and `:73`. The mockup shows all names when there are exactly `MAX_OTHERS + 1`, and "+ N more" as today above that.

### 5. A bigger address and a smaller logo
- **Decided:** the address ("Go to wordfire.netlify.app and enter the code") gets bigger and the logo smaller, since the address is the only thing students copy letter by letter.
- **Claude's notes:**
  - At 1920 × 1080 the address is 45 px tall and the logo 97 px today. The mockup used 60 px and 69 px: `.p-goto` (`style.css:770`) at `calc(5.6 * var(--cu))` with `white-space: nowrap` in the lobby, and `.logo-large` at 6.4vh in the lobby. Sized with `--cu`, not `vh`, so it stays on one line in a laptop window (1366 × 641).
  - The top seat then has more room below the code.
  - **To check:** Roy has not yet tried the address from his back row. The size may be tuned after that, on the preview.
  - Only the lobby changes. The logo elsewhere is not touched (whether it changes is a loose end below).

### Checked in the mockups
A school laptop's browser window (1366 × 641) with 12 and 30 students, on the projector page and the emoji screen; the keyboard focus; Escape closing the panel. **Not checked:** a locked room, a student who joins mid-game, the sound button's other states.

### What the two skills said (12 December)
Roy asked for `design:design-critique` and `emil:emil-design-eng` before deciding. Both agreed with all five. Their changes to fix 2 are decided above. The rest:
- **`design-critique`:** check the address from the back row before settling its size (noted under fix 5).
- **`design-critique`, an idea only, not decided:** a shorter address would help students more than a bigger one. It would mean a domain of Roy's own on Netlify.
- **`design-critique`, checked, all pass:** the count and the setup line (muted) at 5.5:1 on ink navy; the address (spark) at 10.3:1; the greyed Start shows "can't start yet" by its label and grey tiles, not colour alone, with the letters at 5.7:1.
- **`emil-design-eng`, checked, nothing to change:** a joining student's seat pops in (400 ms, occasional, so the bounce suits it); the link box appears without moving anything; buttons already move on press.

### Also noticed, not decided
With 30 students, a 16-letter name on the inner ring touches its neighbour's emoji. Nothing is hidden.

## The playing screens (decided by Roy, 12 December)
**In the first batch** (`handover-polish-batch-1.md`, pull request 2). The picture is "Wordfire - playing screens - the word box today and suggested.png" (sent in the chat, not in the Project). All four are on the student's laptop; the projector's playing screens need no change.

**Decided:** all four below, after Roy had `design:design-critique` and `emil:emil-design-eng` look at them. Both agreed with 1 and 2 as they are and said 3 and 4 were worth fixing.

### 1. The same rule in every word box
- **Decided:** the waiting box (someone else's turn, silent answers on) and the ghost box say the rule too, "A word with PAN…", like the turn box (`bomb-changes.md`, change 3). They replace "Answer silently..." and "Ghost answer…". With silent answers off, the waiting box still says "Wait for your turn".
- **Why:** with "CONTAINS" gone from the bomb, waiting students and ghosts had no rule on their screen. Ghosts are often the weaker students. The role is still clear from the box's frame, the "YOUR TURN!" badge and the line above the box.
- **Claude's notes:**
  - Waiting: `placeholder` in `waitingScreen` (`public/app/render-player.js:365`). Ghost: `wordBox("ghost", "Ghost answer…")` (`:337`).
  - In rooms that also deal "starts with" or "ends with", use the same wording as the turn box (`bomb-changes.md`, change 3).
  - Silent answers are private (`silentUsed` in `src/engine/room.ts:72`), so a student who mistakes the waiting box for their turn uses up no word for anyone else (`design-critique`'s check).
  - Settles two review points saved in `bomb-changes.md`: the rule for ghosts and silent answers, and the "…" character.

### 2. A clearer hint
- **Decided:** the hint text in the word box is light cream instead of grey.
- **Claude's notes:**
  - The mockup used `#word::placeholder { color: color-mix(in srgb, var(--names) 72%, transparent); }`, and the full lilac (`var(--ghost)`) in the ghost box, which is 80% today (`style.css:1759`). Today's grey is `style.css:392`.
  - Contrast with ink navy: on the turn box 3.7:1 → 5.6:1; on the waiting box 5.9:1 → 8.1:1. 5.6:1 passes the usual 4.5:1 for normal-size text (`design-critique`).
  - Typed letters show as tiles, so the lighter hint can't be mistaken for typing.
  - Settles the "clearer hint" review point in `bomb-changes.md`.

### 3. "You're back!" no longer covers whose turn it is
- **Problem:** after a comeback, "You're back! ❤" sits on the line above the box ("Thea's turn …") for about 1.7 s of its 3.1 s, the moment the student needs that line.
- **Decided:** move it so it doesn't cover the line.
- **Claude's notes, from `emil-design-eng`:** it is placed a fixed 160 px from the bottom (`.comeback-moment`, `style.css:1780`), which lands on a different line depending on the window's height; in a school laptop's window (1366 × 641) it is the status line. Anchor it to the word box instead, just above the status line. Not drawn as a mockup.

### 4. The ghost outline no longer crosses "Room"
- **Problem:** on the ghost screen the lilac outline's rounded top runs through the room code in the top right corner ("Room RHUA").
- **Decided:** fix it.
- **Claude's notes, from `emil-design-eng`:** start the outline below the top bar, or move the room code inward. The outline is `.ghost-look > .ghost-outline` (`style.css:1740`), with its corner radius `min(30vw, 44vh)`. Keep the ghost shape and the "GHOST" tab at the top. Not drawn as a mockup.

### Checked in the mockups
The projector with 12 and 30 students, at 1920 × 1080 and in a laptop window, with and without the teacher's bar; the decided bomb sizes with two rings; "Paused" clear of the top seat with 30; Sudden death; the explosion; Random's "You're next!"; losing and getting back a heart; every laptop screen in a school laptop's window (1366 × 641). **Not checked:** Everyone at once on a laptop; rooms that deal "starts with" or "ends with".

### Noticed, left as it is
With 30 students, names on a laptop are 7 to 10 px. Both skills said to leave it: the projector carries the names and the line above the box says whose turn it is. If it is ever changed, `emil-design-eng` would cut a long name with "…" rather than let it shrink below about 9 px.

## The results and finale (decided by Roy, 12 December)
**In the first batch** (`handover-polish-batch-1.md`, pull request 6; the rope, 5, is in pull request 1). The picture is "Wordfire - results and finale - today and suggested.png" (sent in the chat, not in the Project; words and emoji differ between its two sides because they are two runs).

**Decided:** all five below, with the two adjustments from `emil-design-eng` (to 1 and 3), and one more change of Roy's own from `design-critique`'s idea (6). Both skills agreed with 1 to 5.

### 1. The top three sit lower on the winner screen
- **Problem:** after the finale the top three lift 13vh, which leaves an empty band between them and the award cards.
- **Decided:** they lift about half as far.
- **Decided, from `emil-design-eng`:** the lift gets shorter in time too, so its speed stays the same: about 600 ms instead of 900 ms.
- **Claude's notes:**
  - The mockup used 7vh: `.has-finale:has(> .r-awards) .p-finale > .circle { translate: 0 -7vh; }` and the same in `@keyframes fin-ring-up` (`style.css:1422` and `:1604`, today −13vh). The animation is at `style.css:1603` (900 ms, `cubic-bezier(0.4, 0, 0.2, 1)`).
  - **With two rings** (more than 20 students) the finale has its own lift and zoom (`style.css:1426` and `:1606`, −13vh and `scale: 1.25`). Not changed or drawn; it needs its own value.
  - Look at it at 1366 × 641 too.

### 2. The award cards line up
- **Problem:** "LONGEST AND RAREST WORD" wraps to two lines, so that card's name sits higher than the others'.
- **Decided:** the title fits on one line on the projector, and every card's name sits on the same line at the bottom.
- **Claude's notes:**
  - The mockup used `.r-card { justify-content: space-between; }` and `.r-lbl { letter-spacing: 0.06em; }` (today 0.14em, `style.css:883`). At 1920 × 1080 the longest title then fits on one line (measured: 29 px tall, one line); in a 1366 × 641 window it still wraps, but the names stay lined up.
  - From `emil-design-eng`: keep the letter spacing a little looser than 0.06em if it still fits, since capitals need some air.

### 3. "Words we played" moves below the teacher's bar
- **Problem:** on the word wall, the teacher's bar covers the heading and the word count whenever the mouse moves. This happens on the live site today.
- **Decided:** the wall keeps room for the bar above the heading.
- **Decided, from `emil-design-eng`:** the room is kept all the time, not only while the bar shows, so the wall never jumps.
- **Claude's notes:**
  - The mockup used `.projector main.p-results.step-words { padding-top: 10.5vh; }` (today `style.css:902`). The bar is `.host-bar.top` on the results (`public/app/host-bar.js:118`, `style.css:996`).
  - **The cost (`design-critique`):** in a 1366 × 641 window, a 140-word wall showed "+ 18 more" (all 140 fitted before). At 1920 × 1080 all 140 still fit. The wall drops words rather than shrink its tiles below 18 px (`MIN_TILE_PX`, `public/app/host-page.js:903`, measured by `measureWall`). The dropped words are still in Copy words.

### 4. On the laptop, the same word shows once
- **Decided:** when a student's longest and rarest word are the same, "Your game" shows one row, "YOUR LONGEST AND RAREST", instead of the word twice.
- **Claude's notes:** `renderSummaryCard` in `public/app/render-results.js:255` and `:256`. The mockup used the longest word's prompt for the "for …" caption.

### 5. The finale rope gets the new fuse's dark edge
- **Decided:** the rope that burns round the circle in the finale has the same dark edge as the new bomb's fuse (the new look is decided for the game too: `bomb-changes.md`, change 6).
- **Claude's notes:** `.finale .fuse .edge` (`style.css:1340`) from `var(--tile-edge)` to `var(--tile-ink)`. The widths already match the fuse's proportions.

### 6. No award card when more than 8 tie
- **Problem:** when a big class's game is ended early, many can tie, and a card shows only "20 students tied", which celebrates nobody.
- **Decided (Roy, 12 December, from `design-critique`'s idea):** the card is left out when more than 8 students tie.
- **Claude's notes:** the count is drawn in `card()` (`public/app/render-results.js:136`, `r-tied`), from the results' `tied` field. Today's rule is in the code's comment: "Never a count, except 'N students tied' for more than 8". Check the laptop's "Your awards" and the control panel too. If every card is left out, the cards row is empty.

### Checked in the mockups
The finale lap with the new bomb; the winner screen; End game with no winner, on the projector and the laptops; a 30-student game with 140 words; the laptop's results in a school laptop's window. **Not checked:** the finale with 30 students (two rings); the results of Everyone at once.

### Noticed, left as it is
- The finale's flame passes over the names as it burns round; that is how the finale works.
- Claude's first look said the laptop's results leave the bottom third empty. That only happens in the screenshots' larger window, not in a school laptop's window.

## The For teachers page (decided by Roy, 12 December)
**In the first batch** (`handover-polish-batch-1.md`, pull requests 5 and 8). The picture is "Wordfire - For teachers page - today and suggested.png" (sent in the chat, not in the Project). Roy decided these from Claude's own analysis and said no skill review was needed for this page.

### 1. The opening line fits on one line
- **Problem:** "Everything you need to run Wordfire in a lesson. Students never need this page." breaks before "this page.", leaving it alone on a line with half the width empty.
- **Decided:** it fits on one line on a laptop and wider.
- **Claude's notes:** `.t-lead { max-width: 34em; }` (`public/app/teachers.css:8`). The mockup used 46em. On a phone it still wraps, which is fine.

### 2. The mode table at the page's text size
- **Problem:** "Which mode for my class" is the first thing a new colleague reads, and its text is 14 px (headers 13 px) against the page's 16 px.
- **Decided:** the table's text is the page's size.
- **Claude's notes:** `.mode-table { font-size: 14px; }` and `.mode-table thead th { font-size: 13px; }` (`teachers.css:23` and `:25`). The mockup used 16 px and 14 px. The table wraps a little more; the page grew about 40 px at 1366 × 641. The phone layout (blocks) is unchanged.

### 3. A failed network check is marked clearly
- **Problem:** when "Run the check" passes, the result gets a green tick. When it fails, the result is plain text that looks like the instructions above it.
- **Decided:** a failure gets a red cross and sits in a box, so it can't be missed.
- **Claude's notes:** `public/app/teachers-page.js`, the `checkButton` handler: the failure branch is `esc(verdict.text)`. The mockup added `<span class="check-cross" aria-hidden="true">✖</span>` in `var(--refusal)`, and gave `#netcheck-result:not(:empty)` a `var(--panel)` box with 10 px 14 px padding and a 10 px corner (for success too). The check failed in Claude's workspace only because it can't reach the live site, which is how the failure was seen.

### 4. The four pictures are re-made after the batch
- **Problem:** "What the students see" shows four pictures (`public/teachers/students-*.png`) taken by `scripts/screenshots.ts` (`TEACHER_PICTURES`, `teacherPictures()`). Today they show the old bomb, "CONTAINS" and "Answer silently...".
- **Decided:** Claude Code re-makes them once the polish batch is built, so colleagues see the new look.
- **Claude's notes:** running the screenshot script writes them; Claude did it in a copy and it worked. The join picture will show layout "B3-3". **Nothing in the page's text goes out of date with the decided changes** (Claude checked every section on 12 December), except the fix "The projector tab closed", which changes with "Back to room" (below).

### Checked
The page at 1366 × 641, 1920 × 1080 and phone size (390 × 844), with every fold closed and open; the "Go to the quick fixes" link; the folds open with a click anywhere on their row; the phone layout stacks and the table turns into blocks. **Not checked:** sending the "Tell Roy" form, which only works on the live site.

## Ease of use (decided by Roy, 12 December)
**In the first batch** (`handover-polish-batch-1.md`: 1 is pull request 4, 2 is in pull request 3, 3 is in pull request 2). Claude walked through a new teacher's and a student's journey in a real browser at 1366 × 641, testing slips: wrong codes, refused words, focus, reloads, closed tabs. The picture is "Wordfire - ease of use - today and suggested.png" (sent in the chat; the first screen on the left of its mockups is today's, not the decided B3-3).

### 1. "Back to room" after the projector tab closes
- **Problem:** when the teacher closes the projector tab (or the browser) and opens `/host` again, the page shows "Welcome back" with **Create a room** as the big yellow button. The way back is the small link "Reconnect to a running room", where the teacher types the code, which they then have to read off a student's laptop. A teacher in a hurry could create a new room and give the class a new code.
- **Decided:** when this computer's last room is still running, the card shows "Your room GTPD is still running, with 6 students." and **Back to room GTPD** as the main button, with "Start a new room instead" as a link under it. This was a proposal in `teacher-side.md` ("Back to room KSFV in one click"); Roy decided it now.
- **Claude's notes:**
  - **Why it happens:** the host's room and token live in `sessionStorage`, one browser tab (`HOST_TOKEN` and `HOST_CODE`, `public/app/host-page.js:448`, `:449`, `:1049`, `:1050`). A closed tab forgets them. The computer itself is remembered in `localStorage`.
  - Keep this computer's last room code and host token in `localStorage` too, for a limited time (the room closes after 30 idle minutes anyway). Ask the server whether the room is still open before showing the button. If it isn't, show the normal card without a word about it.
  - The student count in the line is nice to have; leave it out if the server can't give it cheaply.
  - "Start a new room instead" opens today's Create card (mode, setup, Practice room, Create a room).
  - Think about two projector tabs of the same room (the old tab still open). The demo already opens a second window with a copy of `sessionStorage` (`host-page.js:1007`).
  - The mockup: the "Welcome back" card with the line (room code in the spark colour), the yellow button full width, and the link; the Create fields hidden until the link is clicked. At 1366 × 641 the card fits easily.
  - The "For teachers" page's fix "The projector tab closed" says "Open the host page again and click Reconnect to a running room". Update it to the new button.

### 2. A mistyped code says what is wrong
- **Problem:** a student who types a code that doesn't exist (tried with "ZZZQ") is told "This game has ended". It sounds as if the teacher stopped the game.
- **Decided:** before joining, a wrong code says **"No game with that code. Check the big screen"**. "This game has ended. Ask your teacher for a new code" stays for a room that closes after the student has joined.
- **Claude's notes:**
  - The server's reason is `no-room` in both cases. `terminalError` (`public/app/session.js:50`) turns it into "This game has ended" even before joining, and `onMessage` in `public/app/player-page.js` shows that through `showEnd` → `joinError`. The mockup skipped `terminalError` for `no-room` while not joined, and changed `REASONS["no-room"]` (`public/app/render-player.js`) to the new text.
  - Also seen: the message stays under the button after the student fixes the code. Clear it when the code or the name changes.
  - Tests that pin "This game has ended" or "No game with that code" need updating.

### 3. Letters typed anywhere go into the word box
- **Problem:** if the word box has lost the cursor (for example after the student presses Tab), letters typed go nowhere. A click anywhere already brings the cursor back (`player-page.js:534`).
- **Decided:** pressing a letter key does the same: the letter goes into the word box.
- **Claude's notes:** only on the game screens where `#word` exists, only plain letter keys (no Ctrl, Alt or Cmd), and not when another text field or a button has the keyboard (Enter and Space must still work on buttons, and Enter on "You're out!" keeps its own rule, `player-page.js:519`). The emoji page has no word box, so it is unaffected. Rare in a lesson; small.

### Not chosen (Roy, 12 December)
- **A student who closes their tab gets their place back.** Today a student who closes the tab by accident and joins again with the same name becomes a new player, "Thea 2", who sits out until the next game, while the old seat stays in the game offline and loses a heart each time the bomb skips it. The cause is the same as the teacher's: the student's token is in `sessionStorage` (`player-page.js:28`). Claude suggested keeping it per browser; the catch is that several tabs in one browser would be the same student. Roy did not pick it. The "For teachers" page's fix "A student dropped off" is still right (it talks about a reload).

### What works well (checked)
Reloading mid-game brings the student back to their turn with the cursor in the box; Esc clears a word and a refused word stays in the box to fix; late joiners see "You'll join the next game. Watch the big screen for now."; two students with the same name become "Thea" and "Thea 2"; the teacher's welcome and Create cards fit a school laptop's window; `/control` on a phone opens with the room-code form.

### Confirmed again, already decided or proposed
- The join page opens with no cursor in the code box, and the cursor doesn't move to the name after four letters: both already decided (`first-screen.md`, 1 and 3).
- The game bar hides after 2 seconds, so a teacher must know to move the mouse: the one-time hint "Move the mouse for controls" is a proposal in `teacher-side.md`, not decided.
- The Start bomb can't be reached with Tab in the first 8 presses (the seats come first). Teachers use the mouse; not raised with Roy.

### Not tested
Everyone at once on a laptop; the phone control during a game; losing the Wi-Fi.

## Decided on the evening of 12 December (in the first batch)
Details and values are in `handover-polish-batch-1.md`, pull requests 3 and 7.
- **The "o" and "r" rise once** on the students' first screen (was a "possible later" idea in `first-screen.md`). Roy saw the mockup "Wordfire - rising tiles and Join lift.mp4" (sent in the chat) and said yes. 0.6 s after the page opens, 0.12 s apart, 420 ms with the "pop" curve; under reduced motion simply shown raised.
- **A small lift on "Join the game"** under the mouse (also a "possible later" idea): 3 px, 150 ms, mouse only.
- **`translate="no"`** on every page, with Google's "notranslate" tag, since colleagues' and students' browsers are probably set to Norwegian. Chrome honours it; a 2023 report says Edge didn't, so test both.
- **The dark colour scheme and a theme colour** on every page, so the browser's own scrollbar, dropdown and tick box are drawn dark. Roy asked whether this was the background colour: it isn't; ink navy is the page's own colour and is decided separately.
- **Animation items 1, 2, 3, 7, 8, 9 and 10, plus the check in 11.** Not 4, 5 or 6 (nothing visible).

## To fix later (Roy, 12 December)
**The lobby's "More settings" opens a panel called "Control" that repeats and differs from the lobby.** Roy asked for it to be noted as something to fix in the future. Not designed, not in the polish batch.
- The panel has its own "More settings" (a fold-out), a second "Copy link" and a "Start game" button, all also on the lobby screen.
- Mode is a dropdown in the panel but three buttons in the lobby's bottom row.
- A new colleague could find that confusing.
- Related, already saved as a proposal in `teacher-side.md`: a new name for "⚙ More settings" in the game bar.
- Seen in the mockups: with the panel open, the lobby's bottom-right buttons wrap onto two lines. The lobby's fix 2 hides its Copy link there, which helps a little.

## Still open, not in the first batch
1. **The arrow behind three-letter tiles** (`bomb-changes.md`, review point from `design-critique`). Not decided.
2. **The passcode card is taller than a laptop window** (`first-screen.md`, found, not decided). Teachers with Roy's link never see it.
3. **Small loose ends:** the lobby bomb's flame speed; whether the logo in the lobby corner and in a game changes.
4. **Rule changes for their own round:** hints, the game-length clock, late joiners as ghosts (`next-round.md`).
5. **The "Control" panel problem** (above, "To fix later").

## The round's screens are all looked at
The first screens, the lobby, the playing screens, the results and finale, the bomb, the "For teachers" page and the ease-of-use pass are done (12 December), and the first batch is decided. Next: Roy hands `handover-polish-batch-1.md` to Claude Code.

## Turned down by Roy: don't suggest again
- A visible countdown as a way to show more of the red bomb.
- A "calm motion" setting, or any way to pause the flame.
- A bigger "CONTAINS" label, and blank tiles in place of the label.
- Putting the rule in the word box's hidden name for screen readers.
- Layout "C1" for the first screen (logo small in the corner).
- The other bomb designs: brass neck, riveted band, black powder, sparking fuse.
- Bigger letters on the smaller two-ring bomb (he chose the plain 28%).
- Keeping a student's place when they close their tab (12 December, see "Ease of use").

## How Roy likes to work in the chat
- **Claude's own analysis first, then the skills he names**, with each point labelled by where it came from and the reason given. For the game screens he asked for `design-critique` and `emil-design-eng` to review the suggestions before he decided; for the "For teachers" page and the ease-of-use pass he decided straight away.
- **Mockups drawn from the real code**, as pictures or short videos and GIFs, before he decides.
- **Plain, short answers**, the conclusion first.
- **Deploys cost him credits** (15 per production deploy on his Netlify plan; previews free), so he wants as few live deploys as possible.
- **Skill names:** the long names with an id in front that Roy types are not recognised. The ones that work are `design:design-critique`, `emil:emil-design-eng`, `emil:animate`, `frontend-design:frontend-design` and `anthropic-skills:web-design-guidelines`. The last one's rules file is missing from the skill; the pinned copy is at commit `434b7f91364665f2f733b310ec54809bf8f37937` of `vercel-labs/web-interface-guidelines` (`command.md`), and its SHA-256 matches the one the skill names.

## The pictures are not in the Project
The mockups were sent as files in the chats of 11 and 12 December. A fresh chat cannot see them. The ones that show decisions or open suggestions:
- "Wordfire - first screen B3-3 lined up.png"
- "Wordfire - teachers page 2 my suggestion.png" and "…on a first visit.png"
- "Wordfire - Try the demo, today and fixed.png"
- "Wordfire - what the changes could look like.gif" (the bigger bomb, arrow fix and word-box rule in a game)
- "Wordfire - design 2 with shadow and gloss.png" (the new bomb look)
- "Wordfire - the new bomb in a game.png" (projector and laptop, 12 students)
- "Wordfire - the new bomb in all three themes.png"
- "Wordfire - lobby, playing and results with the decided changes.png" (nine screens)
- "Wordfire - bomb size on the emoji screen.png", "Wordfire - bomb size with two rings - projector.png" and "Wordfire - bomb size with two rings - laptop.png"
- "Wordfire - the lobby - decided so far and suggested.png"
- "Wordfire - playing screens - the word box today and suggested.png"
- "Wordfire - results and finale - today and suggested.png"
- "Wordfire - For teachers page - today and suggested.png"
- "Wordfire - ease of use - today and suggested.png"
- "Wordfire - rising tiles and Join lift.mp4" (today's layout with the sentence changed, not B3-3)

## How to draw the mockups again
A chat with a cloud workspace can draw every screen from the real code:
- Clone `lektorraastad/BombGame` (public) and work in a copy of it.
- The repo's own `scripts/screenshots.ts` starts the game, fills rooms with computer players and takes a picture of every screen. It runs with `tsx scripts/screenshots.ts` without installing anything; the full run with one theme takes about five minutes. Its laptop pictures are 1366 × 768; a real browser window on a school laptop is 1366 × 641, so set that size for laptop checks.
- For a mockup, change the copy (the bomb's values in `bomb-changes.md`, changes 2 and 6; the colours in `public/app/themes.css`), or add a style to the page before the picture is taken, and add a short function to the script for the moment wanted. Commands such as `end` and `showWords` go through the control connection (`ctl.cmd`); a theme is set with `ctl.settings({ theme })`. Other pages open with the script's `newPage("/teachers", { width, height })`; the host link is `/host#${DEV_LINK_SECRET}`.
- For a video: a Playwright context with `recordVideo`, opening the dev server's address directly; the browser's Animations panel speed (CDP `Animation.setPlaybackRate`) gives a slowed-down take.
- To hold the flame at its biggest: `.bomb-grow { animation: none; transform: scale(1.45); }` and `.bomb-flame { animation: none; }`.
- The headless browser refuses the clipboard, so Copy link always shows its fallback box there. The workspace can't reach the live site, so the network check always fails there.
- A style with `!important` on an element the finale animates overrides the animation too, so the finale looks wrong: change the keyframes instead.

## The first-screen drawing (B3-3), at 1366 × 768
The new bomb look's own values are in `bomb-changes.md`, change 6. The first screens draw it like this:
- Bomb 256 px. The name's SVG (`public/app/logo.js`, viewBox `0 -76 481 94`) is 297 px wide, with its left edge 10 px inside the bomb's box and its top about 9 px below the bomb's top.
- The fuse is one rope: a dark edge (`--tile-ink`, 10.5 px) under a tan core (`--tile`, 5.6 px). It starts at the bomb's cap (95, 25 in the bomb's box), curves to the start of the logo's own fuse path (`M4.9 7.8 C194.36 17.8 454 13.3 456 0`) and follows it.
- The flame is the logo's flame, 1.28 times its usual size, flickering every 0.9 s about its base.
- The bomb's own fuse and flame, and the logo's own fuse and flame, are not drawn.
- The join page's letter tiles on the bomb were 22 cqw (19 cqw today).

## Known stale spots in other docs
- `future-ideas.md`, under "Animation improvements", still says the design rule's sentence "gets rewritten to name them when they are built". That is out of date: the sentence is replaced with "The bomb should be the main focus." and the movements are not listed. `animation-improvements.md` and `design-principles.md` are right.
- `future-ideas.md`'s list of the Project's docs does not name `bomb-changes.md`, `first-screen.md`, this doc or `handover-polish-batch-1.md`.
- `future-ideas.md` does not list the "Control" panel problem; it is under "To fix later" in this doc.
- `teacher-side.md` still lists "Back to room KSFV in one click" under proposals that are not decided. Roy decided it on 12 December; the details are under "Ease of use" in this doc.
- `bomb-changes.md` still lists the dark colour scheme and theme colour, and `translate="no"`, as review points not decided. Roy decided both on 12 December (this doc, "Decided on the evening of 12 December").
- `first-screen.md` still lists the Join hover lift and the rising "o" and "r" as "possible later". Roy decided both on 12 December.
- `animation-improvements.md` says "Not handed over yet" and has Roy's earlier, undecided answer. He chose 1, 2, 3, 7, 8, 9 and 10 plus the check in 11 on 12 December; they are in `handover-polish-batch-1.md`.
