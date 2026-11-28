# Wordfire: first impressions (batch 7)

Status: approved by Roy, 2026-11-28.

Batch 7 is the first of two batches from Roy's request for design polish before the first classroom trial. It covers every student screen from joining to playing. Batch 8 will cover the end of the game: the top three and the fuse animation on both screens. Batch 8 gets its own design.

It builds on batch 4 (`2026-11-27-look-and-moments-design.md`: name plates, the soft light, the logo, the moments) and on `docs/design-principles.md`. Read those first.

Items marked **(Claude's call)** are proposals Roy hasn't confirmed. Everything else Roy said or chose from mockups.

**The mockups Roy chose** are in `2026-11-28-first-impressions-mockups/`:

| Picture | Screen |
|---|---|
| `01-join.png` | The join page |
| `02-join-form-filled-in.png` | The join form with a code and a name typed in (the form only; the page layout is `01`) |
| `03-emoji-page.png` | The emoji page (the lobby) |
| `04-playing-before.png` | The playing screen as it is today, for comparison |
| `05-playing.png` | The playing screen |
| `06-ghost.png` | Playing on as a ghost |
| `07-out.png` | Out, with no ghost mode |
| `08-results.png` | The laptop's results |

`source/` in that folder holds the throwaway pages the pictures were made from. They are a reference for sizes, spacing and colours, and they are not product code: they skip escaping, tests and small screens. To open them, run `node docs/superpowers/specs/2026-11-28-first-impressions-mockups/source/server.mjs` and visit `http://localhost:4599/mock/join-b.html` (also `final.html`, `play-after.html`, `ghost-after.html`, `out-after.html`, `cards-final.html`).

## 1. Why
Roy looked at the game as a student meets it. The first screen still says "Bomb game" and is a bare form. The second is 60 identical squares. His words: it "does not seem to have a thought-out color scheme, design, consistent use of lettering", and it looks "incomplete and something made in a minute". He named the Kahoot and Blooket join pages as examples of pages that look finished, and said Wordfire must not copy them.

The circle and the bomb have had four batches of care. The screens around them have not, so the game looks like two different products.

**Success:**
- A student who opens the link sees a page that looks finished and already looks like the game they are about to play.
- From joining to the end of a game, the screens use the same pieces: letter tiles, name plates, the bomb, the soft light and the two typefaces.
- Nothing about how the game is played changes.

## 2. Goals, non-goals, anti-goals
**Goals**
- A join page that shows what the game is, with the room code on letter tiles and the name on a name plate.
- An emoji page where the student sees themselves large, and picks from a circle of emoji round the bomb.
- Small texts on the playing, ghost and out screens that use the game's own pieces.
- A laptop results screen that fills its space.
- The name "Wordfire" everywhere a student or Roy can see "Bomb game" today.

**Non-goals**
- No change to how a game is played, scored or won.
- No change to the big screen, the host login or the control panel, apart from their browser tab titles. Batch 8 covers them.
- No new themes and no change to the bomb drawing.
- No top three and no fuse animation. That is batch 8.

**Anti-goals**
- Looking like a copy of another product's join page.
- Decoration that doesn't come from the game's own pieces: gradients for their own sake, new shapes, new typefaces.
- A playing screen that is busier than today's. The circle, the bomb and the text box must stay the calm centre.
- Any colour typed outside `public/app/themes.css`.

## 3. Approaches
Roy saw every screen as mockups and chose between them. For how to build it, three ways were laid out:

1. **Two batches (chosen):** batch 7 is the look of joining and playing, and batch 8 is the end of the game. Batch 7 changes no rules, so it can go live and be tried with students while batch 8 is built. Batch 8 adds the knock-out order to the engine and rebuilds part of the big screen's results, so it carries more risk.
2. **One big batch:** everything live together. Rejected because nothing would be live until the riskiest part was done.
3. **Three batches:** joining and playing split too. Rejected because those screens share most of their pieces.

Roy chose 1.

Inside batch 7 the building approach is the one the project already uses: pure renderers that return escaped HTML, the page files as the only DOM code, colours only from the theme's names, tests written first.

## 4. The design

### 4.1 The name
"Wordfire" replaces "Bomb game" where people see it:
- the browser tab titles: `Wordfire`, `Wordfire: host`, `Wordfire: control`, `Wordfire – connection test`;
- the connection test's heading and the first line of its copied report;
- the join page, which gets the logo in place of the "Bomb game" heading.

The repository, the folder names, `sessionStorage` keys such as `bomb.token`, code comments and the older design documents keep their names. **(Claude's call)**

### 4.2 The join page (`01-join.png`, `02-join-form-filled-in.png`)
Two halves side by side, centred as a pair.

**The left half shows the game:**
- the large Wordfire logo;
- the bomb, lit, with "CONTAINS" and the tiles "OR" on it, drawn by `bomb.js` and `tiles.js` exactly as in a game;
- under it the word "word" in letter tiles with "or" raised and yellow, as a matched answer looks in the game;
- one line: "Type a word with the bomb's letters in it, before it goes off."

The example is fixed. It is the same for every student and every theme. The bomb's flame flickers as it does in a game, and nothing else on the page moves.

**The right half is the form, on one panel:**
- **Room code:** the label "Room code" with the hint "It's on the big screen". Four slots in a row. An empty slot has a dashed edge. The slot the next letter will go in has a yellow edge and a caret. A filled slot is a letter tile. Typing, deleting and pasting behave as in today's single box: letters only, upper case, four at most.
- **Your name:** the label "Your name". The box is a name plate: cream, fully rounded, the name in Rubik. Its placeholder is "Type your name".
- **The button:** "Join the game", a tile in the theme's spark colour.
- **Errors** show under the button, in today's words.

**Building notes**
- The room code stays one real `<input id="code">`, laid over the four slots with its own text see-through. This is the technique the word box already uses (`wordTiles` in `render-player.js`). The ids `code`, `nick`, `joinbtn`, `joinform` and `joinerror` stay, because `player-page.js`, `session.js` and the end-to-end tests use them.
- The page's markup may stay in `index.html` or move into a renderer. Left to the builder.
- The reconnect case (a saved code and name) fills the slots and the plate as if typed.
- **The theme:** the join page always shows the Workshop theme, as it does today. A browser only learns the room's theme after it has joined, and finding it out earlier would need new server work, which this batch avoids. Every screen after joining follows the room's theme. **(Claude's call)**
- Under about 900 px wide the halves stack, the form first. **(Claude's call)**

### 4.3 The emoji page (`03-emoji-page.png`)
This is the lobby screen, and also the "you'll join the next game" screen.

**The left half is you:**
- your emoji, large;
- your name on a name plate;
- your emoji's English word in letter tiles, lower case ("dolphin", "ice cream"), from the label each emoji already has in `avatars.js`;
- the line "This is you on the big screen";
- the heading "Pick your emoji" and the line "You're in! The game starts soon.";
- a tile button "Surprise me" with the dice emoji;
- the answer to a pick that failed ("Taken, pick another"), where today's result line is;
- "N in the room" and the other players as small name plates with their emoji.

**The right half is the circle:**
- the bomb in the middle, lit, with nothing written on it;
- the 60 emoji round it in three rings of 26, 20 and 14, with no plate or box behind them;
- your own emoji on a cream disc with a yellow ring and a soft shadow, a little larger than the rest;
- the bomb's own arrow pointing at your emoji;
- an emoji another player has is greyed, faint and struck through, and can't be picked;
- a soft light behind the whole circle.

**The order of the emoji** runs round the rings by colour: reds, oranges, yellows, greens, blues and purples, browns, greys and whites. The three rings each run through the colours in the same direction, and the middle ring is turned half a step so the rings don't line up into a gap. The order is one fixed list of the 60 emoji numbers, sorted by hand. It only says where each emoji is drawn. The numbers the server stores, and the order of `AVATARS`, never change.

**Behaviour**
- Clicking a free emoji picks it, with today's message to the server.
- "Surprise me" picks one of the free emoji at random in the browser and sends the same message. If someone else took it in the same moment, the usual "Taken, pick another" shows.
- When your emoji changes, the arrow swings to the new one with the bomb's existing swing, and the large emoji, the word and the ring follow.
- Each emoji is a real button with the emoji's name as its label, as today. A taken one is disabled. Keyboard focus moves round the rings in the order they are drawn.
- The picker shows in the lobby and on the spectator screen, as today, and nowhere else.

**The "you'll join the next game" screen** is the same page with two texts changed: the heading stays "Pick your emoji", and the line reads "You'll join the next game. Watch the big screen for now." **(Claude's call)**

**A full class**
- With 30 students, 29 emoji are greyed. The circle is drawn the same way.
- The list of other players shows at most two rows, then "+ N more". **(Claude's call)**

**Fitting the screen**
- The page fits a school laptop without scrolling. A 1366×768 screen leaves about 620 to 660 px of page once the browser's own bars are counted, so the target is a 1366×620 window as well as 1366×768. **(Claude's call)**
- Everything on the page scales with the window's height, the left half as well as the circle. The mockup was drawn at 1366×700 and fills it, so the sizes in it are the largest, not fixed.
- Under about 900 px wide the halves stack, you first, and the circle shrinks to the width. **(Claude's call)**

### 4.4 The playing screen (`05-playing.png`, with `04-playing-before.png` for comparison)
The circle, the bomb, the spotlight and the text box don't change. Four small things do.

- **Your hearts and score:** one quiet panel in the top right corner, with the hearts and then "Score" and the number. Knocked-out students see the panel with the score only.
- **Whose turn:** the current player's emoji, then "Thea's turn". When it is your own turn the yellow-ringed "Your turn!" tile stays as it is today.
- **The hint:** "You can answer silently for points" (today "Answer silently for points"). "Wait for your turn" stays.
- **The answer to your last word:** a small rounded label under the text box: "✓ +1 point" (today "✓ +1") or "✗" and today's reason. It keeps the tick or the cross, so it never relies on colour alone.
- **The bonus letters:** the line "Use every letter for an extra ❤", then every bonus letter as a small tile. A letter you have used is a lit yellow tile. A letter you still need is an empty outlined tile. Today this is the plain text "Letters left: B D F …". It shows only when the bonus setting is on, as today.

**What the server adds:** the laptop's own view gains the full list of bonus letters (`me.bonusLetters`), next to the letters still left. The game already has this list in its settings and it holds nothing private. No rule changes. Without it the screen couldn't show which letters are used.

### 4.5 The ghost screen (`06-ghost.png`)
- **The message:** a dashed, muted "Ghost" label, like a knocked-out seat, then "You're out, but keep answering for ghost points". Today it is "YOU'RE OUT — keep playing as a ghost" in capitals.
- **Whose turn:** the line "Thea's turn" that sits beside today's message goes, as in the mockup. The circle already shows whose turn it is, with the arrow and the coloured name plate. **(Claude's call: Roy approved the picture, but nobody pointed this out to him.)**
- **The answer to your last word:** the same small label, "✓ +1 ghost point".
- **Your ghost numbers:** two small rounded labels under the text box.
  - "Ghost points" and the number.
  - "Comeback", one dot for each word needed, filled for each one you have, then "1 more word" or "N more words". When no comeback is possible it reads "Comeback not available".

### 4.6 The out screen (`07-out.png`)
This is what a knocked-out student sees when the game has no ghost mode. Today it is two lines of text.

Ghost mode is the only choice for knocked-out students in the game today, so no student reaches this screen yet. It is the fallback, and it will be what students see if a setting without ghost mode is added later.

- The student keeps the circle, live, exactly as the waiting screen shows it.
- Under it: "You're out" and "Watch the rest of the game. You'll be back in the next one."
- There is no text box.
- The score panel shows in the corner, without hearts.

Roy chose this knowing it is a change from "watch the screen at the front".

### 4.7 The laptop's results (`08-results.png`)
Two cards of the same size, side by side. Build this as the last, separate piece of the batch, so it can be dropped without touching the rest. **(Claude's call to include this in batch 7: Roy chose this picture, then chose the top three for batch 8. Batch 8 replaces the left card and keeps the right one. Including it now means the laptops have a finished ending in the meantime.)**

- **The winner's card:** a yellow banner with the trophy and "Winner", and a yellow edge. Inside, the winner's emoji and their name in letter tiles, with today's win moment. A shared win shows every winner, and the banner reads "Winners". With no winner the card's banner reads "Game over" and the card says "No winner this time". **(Claude's call for the last two.)**
- **Your game card:** a banner in the tile colour with "Your game" and your emoji and name plate. Inside:
  - three boxes with a big number each: words played, on your turns, silently. A fourth, "as a ghost", shows only when the number is above zero;
  - "Your longest" and "Your rarest", each as a row of letter tiles;
  - "Your awards", each as a yellow label with a star;
  - with no words at all, the card says "No words this time. Next game!", as today.
- Under the cards: "Game over. Waiting for the next game…". A student who won also sees "You won!" in the winner's card, as today.

All of this is drawn from what the laptop already receives. Nothing private moves to a shared screen.

### 4.8 What moves
The design principles say boldness goes in one place, the bomb, and that nothing else moves. Roy agreed to loosen that for the screens before and after a game. In batch 7 that means:
- the join page's bomb flickers;
- the emoji page's bomb flickers, its arrow swings when you pick, and your large emoji pops once when it changes.

Nothing new moves on the playing, ghost or out screens. With reduced motion, everything shows its end state without movement, as the rest of the game does.

### 4.9 Colours and type
- Every colour is one of the theme's named colours, or a mix of two of them. The new pairings need a line each in the themes' readability test: the tile ink on the spark colour (the join button, the lit bonus tiles, the award labels, the winner's banner), and the muted colour on the panel (the empty bonus tiles, the ghost labels).
- In the Night fuse theme the spark colour is red, so the lit bonus tiles, the award labels and the winner's banner are red there. That follows the theme and needs no special case. It is one more thing for Roy to look at. The join button is not affected, because the join page is always Workshop (4.2).
- Rubik for the logo, tiles, plates, headings, labels and numbers. Lexend for sentences and hints. No third typeface.

### 4.10 Documents
- `docs/design-principles.md`: the "Joining", "Lobby" and "Student screens" paragraphs are rewritten to match, and principle 6 says where movement is now allowed.
- `README.md`: wherever it describes what students see when they join.
- `docs/screenshots/`: refreshed with `npm run screenshots`. The join page keeps its one Workshop picture, because that is the only theme it shows.
- `CLAUDE.md`: batch 7 added to "Where things are" and "What's next".

## 5. Checks
**Tests, written first**
- The renderers: each screen's new markup and words, every piece of player text escaped, the picker's 60 buttons with mine pressed and others' disabled, the fixed emoji order holding each number 0 to 59 exactly once.
- The bonus letters: used and unused letters drawn differently, nothing drawn when the setting is off.
- The view: `me.bonusLetters` is there for a player and matches the setting.
- The themes: every new colour pairing passes in every theme.
- The tests that pin today's words ("Waiting for the host", "YOU'RE OUT", "Letters left", "Score:", "Answer silently for points") change with the words.

**End to end**
- Joining with the new form: typing, deleting and pasting a code; the reconnect case.
- Picking an emoji, a taken emoji, and "Surprise me", across two students.
- At 1366×768 and at 1366×620: the join page and the emoji page show without scrolling, and the playing, ghost and out screens show the circle, and the text box where there is one, without scrolling.
- Today's end-to-end tests still pass, with their selectors updated where the markup changed.

**By eye**
- Every changed screen in all three themes, in the refreshed screenshots.
- The emoji page with 2, 15 and 30 students.
- Long names (16 letters) on the plate, in the turn line and in the winner's card.
- A phone-width window, to confirm nothing breaks.

**Before it goes live**
- A deploy preview for Roy to try, and no deploy on a lesson day.

## 6. Left to the builder
- Whether the join page's markup lives in `index.html` or in a renderer.
- The exact sizes, within the mockups' proportions and the rule that everything fits 1366×768.
- How the three rings are placed (plain CSS from fixed positions, or positions worked out by a small pure function like `circle-geometry.js`).
- The hand-sorted colour order of the 60 emoji. Start from the list in `source/picker2.js` (`FAMILIES`) and tidy it by eye.
- The class names, and how much of today's CSS is reused or replaced.
- How the "+ N more" count is worked out for the list of players.
