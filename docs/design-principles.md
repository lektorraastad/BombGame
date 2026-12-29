# Bomb game: design principles

Guiding principles for how the game looks, agreed with Roy on 22 November 2026. They apply to the redesign and to all later visual work. The same document is in the claude.ai project "Bomb game".

## 1. Design is separate from the game
The look of the game (colours, bomb, layout, sounds) never touches the game rules, server or word lists. Changing how it looks should never risk breaking how it plays.

## 2. Themes, chosen in the settings
- Every colour scheme is a **theme**. The host picks the theme in the game settings, and all screens follow it: projector, student laptops and control panel.
- This makes it possible to compare themes on the real projector, in a lit classroom, before deciding.
- **Making a new theme should be easy:** one small, named list of about 12 colours, such as stage, tiles, ink, prompt, whose turn, matched letters, lives and answered. No colour is typed directly into the screen code. Everything refers to the theme's named colours.

## 3. The bomb is one swappable piece
The bomb, its animated flame and the turn arrow are one self-contained drawing in its own file. A new bomb design means replacing that file. The rest of the game doesn't change.

## 4. Cost of later changes
| Change | Cost |
|---|---|
| New colours / new theme | Small: one list of colours |
| New bomb design | Small: one file |
| Layout changes (circle, word placement, Everyone-at-once look) | Medium: screen code only, covered by tests |
| Game rules, server, word lists | Untouched by design work |

## 5. Readability in a lit classroom
- Names, words and the prompt sit on light tiles with a dark outline. The darker background is only the frame around them, so it still works when a projector washes it out.
- Matched prompt letters are shown with colour **and** another cue, never colour alone. In the Workshop theme, matched letters are raised, highlighted tiles inside the word.
- Projector text is sized for the back of the room.

## 6. Identity: "letter tiles and a lit fuse"
- **The game's identity comes from its subject:** words made of letters, and a bomb with a fuse. The prompt, the matched letters and the text box all use the same chunky letter-tile style, like modern game pieces. There's no wood grain or letter points, so it doesn't copy a specific board game.
- Boldness goes in one place: the bomb. The flame flickers and the arrow swings once per turn, with the same small bounce (at most 4 degrees) however far it turns. The explosion is the single big animation. A few short moments, each under a second, mark a correct word, a refused word and a lost heart, and the end of a game gets its own finale: a lit fuse round the circle that reveals the top three (batch 8, agreed with Roy). Before a game, a little more may move (batch 7, agreed with Roy): the join page's bomb flickers, and on the emoji page (where the fuse is unlit since polish batch 1) the bomb's arrow swings when a student picks, and their large emoji pops once when it changes. The bomb should be the main focus. Reduced-motion settings are respected: everything shows its end state without movement.
- **Two typefaces:**
  - **Lexend for reading:** player words, the text box and messages. It's designed for easier reading, which suits second-language readers.
  - **Rubik, in a heavy weight, for display:** letter tiles, names, headings and the Wordfire logo.

  Both are free (OFL) and stored in the project, never loaded from outside. Roy will download the font files.
- **No decoration for its own sake:** no halftone patterns, hard shadows everywhere, or identical boxes for everything.

## Themes
- **Starting theme, chosen by Roy: "Workshop"**

  | Colour | Use | Hex |
  |---|---|---|
  | Stage | Background | `#182238` |
  | Letter tiles | Tiles | `#E8C48C` |
  | Tile edge | Tile shading | `#B48A4E` |
  | Tile ink | Text on tiles | `#2B1D10` |
  | Bomb / whose turn | Dynamite red | `#C8243A` |
  | Bomb shading | Darker bomb red | `#8E1626` |
  | Spark | Matched letters, arrow | `#FFC93C` |
  | Names on stage | Player names | `#F3EDE2` |
  | Muted | Secondary text | `#8D9AA8` |
  | Lives | Hearts | `#FF6B6B` |

  Ink navy since 12 December 2026 (polish batch 1); the soft light behind the bomb is `#1E2A42` and the panels `#101828`.

- **Saved for later: "Slate and violet".** Roy wants to expand on it later. Sketch colours: background `#2C3442`, ring `#384152`, tiles `#EEF1F6`, ink `#151A23`, prompt `#FFE14D`, whose turn `#7C5CFF`, matched letters `#0F9F6E`, lives `#FF5C7A`.
- **Shipped with the redesign as extra themes** (the host picks one under **Look → Theme** in the settings):
  - **"Enamel":** stage `#243244`, tiles `#F3F0E8`, tile ink `#1A2430`, tile edge `#C9C3B4`, bomb `#1A2430`, whose turn `#FF5A4E`, spark `#FFD23F`, names `#EEF2F7`, muted `#93A1B3`.
  - **"Night fuse":** stage `#16202A`, tiles `#DCE6E1`, tile ink `#13201B`, tile edge `#A9BAB2`, bomb `#0E141A`, whose turn `#FFC23D`, spark `#E8364F`, names `#E8EEF0`, muted `#7F8E99`.
  - The full lists, with the few extra colours each theme needs (panel, answered, refusal, bomb rim), are in `public/app/themes.css`.
- **The bomb's rim (decided in the redesign):** in Enamel and Night fuse the bomb stays dark, as sketched, and gets a light rim (`--bomb-rim`) so it can't disappear on a washed-out projector. Workshop has a rim too, because its red bomb is only 2.6:1 against the stage. Every theme's rim must be at least 3:1 against the stage, and a test checks this along with every text colour.
- **Rejected:** the BombParty screenshot's brown colours, pixel-art styles, and generic "dark background plus one neon accent" palettes.

## Agreed layout (redesign, then batches 4 to 8)
- **The circle:** a bomb in the middle with the prompt on it as letter tiles and an animated lit fuse. In Classic, an arrow rotates to the student whose turn it is.
- **Two kinds of tile (batch 4):** names sit on smooth, fully rounded **name plates** (light fill, soft shadow, no chunky edge). Only letters and words keep the chunky tile look: the prompt, last words, typing, the text box and the room code. The current player's plate takes the theme's turn colour with a light ring round it, and doesn't grow. Knocked-out players keep their faded, dashed look, as a plate.
- **The soft light (batch 4):** a faint, still, warm light behind the bomb that fades out before the seats, and a slight darkening towards the screen's corners. Each theme sets its own (`--stage-light`). It never makes any text harder to read.
- **The Wordfire logo (batch 4):** "wordfire" with a lit fuse under it, curling up into a flame after the "e" (`public/app/logo.js`, its measured shape in the batch 4 design, section 4.3). Large at the top of the projector's lobby and results, small in the projector's top-left corner during a game (in Everyone at once, "Round n" sits under it), and small in the laptops' top bar next to the student's name.
- **The moments (batch 4):** a correct word lights up, hops and flies to its seat; a refused word shakes and dulls (never showing its text); a lost heart swells, cracks and falls away; after an explosion the example words show big under the bomb for about 4 s; the winner gets a pop, a name dropped in tile by tile and a burst of letter tiles (since batch 8, part of the finale below); and with a hidden fuse the flame grows and flickers faster as the turn goes on. The projector keeps the circle up for about 1.5 s after the last explosion before the results. The projector plays a chime, a falling note and a short tune for them (since batch 8 the winner's own tune, below); laptops stay silent.
- **The "+1 heart" moment (part B):** a bonus heart is the lost heart's moment turned round, as short (800 ms): on the projector and every laptop's circle a "+1" in the hearts colour (`--lives`) pops up next to the seat's hearts, rises and fades; in the student's own text box the new heart pops in and a "+1" rises from it. The projector plays one soft rising note (the lost heart's falling note turned round); laptops stay silent. With reduced motion the new heart simply shows. A ghost's comeback keeps its own "You're back!" instead.
- **Sudden death (part C):** when the host clicks Sudden death, "SUDDEN DEATH" (letter tiles in the bomb colours, `--bomb` and `--bomb-rim`, so it follows the theme) with "One heart each. Short fuses." under it shows for 3 s under the bomb, in place of the spotlight and the example words. With two rings (more than 20 seated) there is no room under the bomb, so it shows on the projector's bottom line (the game bar steps aside while it shows) and in the laptop's status area. For the rest of the game a small "SUDDEN DEATH" tag sits under the logo on the projector and in the laptop's header. The fuses are hidden, so the bomb's growing flame does the work: in sudden death it starts at 60% and is full after 8 s, so the class feels the danger without a number. Reduced motion: the announcement without its pop.
- **The laptop's knock-outs (batch 11):** the student's hearts sit inside their text box, where they always look, and a lost heart breaks there. After the last heart, "You're out!" dims the screen and the box becomes a glowing button. A ghost's screen is a night sky inside a glowing lilac ghost outline with a wavy hem and a "👻 GHOST" tab, in the `--ghost`, `--ghost-glow`, `--ghost-sky` and `--ghost-ink` colours each theme sets. A comeback fades that look away with "You're back!". The projector is unchanged.
- **Each player:** their chosen emoji avatar (from a fixed set of 60, picked from a circle round the bomb), name, lives and last word, with the prompt letters highlighted. Live typing is shown with a cursor (Roy accepts an occasional rude word as a tradeoff), and known rude words from the block list are masked (★★★★) as they're typed.
- **Tiles are live, text is history (batch 10):** on the projector, letter tiles are for what is happening now (the prompt, the typing in the spotlight, the example words after an explosion). A seat's last word is plain text in the names' colour, with the prompt letters in the spark colour and bolder, and a long word shrinks to stay clear of the next seat. The laptops show last words as small tiles (Roy may choose plain text there too).
- **Names stay on one line (batch 10):** a name never wraps. A long name (11 to 16 characters) gets smaller text in steps, down to 32 px at 1920×1080 with up to 16 seats and 20 px with 21 to 30 (about 0.7 times the normal size on a laptop), and only then is it shortened: the last word becomes an initial ("Aleksandra W."), then goes, and only a single word that is still too wide is cut with "…" (refinements, 28 December 2026; the whole name shows under the mouse). When two long names sit side by side at the top or bottom of the circle, each gets half the room between them.
- **The spotlight:** in Classic with live typing on and up to 20 players, what the current player is typing shows large under the bomb, so the whole class can read it. The seat whose turn it is shows nothing under the name. Above 20 players the typing stays under the seat, as before.
- **Bomb and names:** the bomb is smaller than before (about 31% of the circle's height on the projector) so the names can be bigger (about 41 px at 1920×1080 with up to 16 players, never smaller than before). Last words are 0.72 times the size of the name.
- **Nothing moves under a click or while a student types (refinements, 28 December 2026):** a button that will ask a longer question ("Really end?") is as wide as its longest text from the start (`data-hold`). On the laptops "Paused by the host" and "Reconnecting..." float over the top line, and the line under the text box keeps its height with or without a message. The host page's card shows only once the page knows which card it is.
- **Phones and very low windows:** with 10 or more students on a phone, or 11 or more in a very low window (a laptop at 150% zoom), past words are left to the projector: there is no room to read them. A phone's seats are small columns, the name under the emoji.
- **Student screens (batch 7):** students see the same circle and bomb, with their own tile-style text box along the bottom. Their hearts and score sit in one quiet panel in the top right corner. Under the circle is whose turn it is (their emoji, then "Thea's turn", or the yellow-ringed "Your turn!", since batch 10 "YOUR TURN!" with the text box glowing in the turn colour; while waiting the box is calm and says "Answer silently...") and a hint. The answer to their last word is a small label under the text box, with a tick or a cross ("✓ +1 point"). The bonus letters are small tiles: a used letter is lit in the spark colour, a letter still needed is an empty outline. At full hearts a finished alphabet stays lit, with "Extra ❤ saved. You get it after you lose one.", and after a lost heart "Extra ❤ coming with your next word on your turn." (part B).
  - **Ghost:** a dashed "Ghost" label and "You're out, but keep answering for ghost points". The ghost points sit in the corner panel, in place of the score (batch 10). Under the text box is at most one small label: how many words a comeback still needs, or "Comebacks closed" once it can't happen, and nothing when comebacks are off.
  - **Out** (when there is no ghost mode, so no game reaches it today): the live circle, "You're out" and "Watch the rest of the game. You'll be back in the next one.", and no text box.
  - **Results:** two cards side by side. The "Your game" card has three numbers (words played, on your turns, silently), the longest and rarest word in tiles, and the awards as labels. Beside it, after a won game, is the finale in the student's own circle (batch 8): it plays once, without sound, and stays on its end picture, with the top three in the middle and the ring still shown. When the host ended the game early, it is batch 7's winner card instead, saying "No winner this time". On narrow screens (under 1100 px) the circle sits above the card.
- **Everyone at once:** there's no arrow. The bomb stays in the middle with its fuse burning down for the round, names tick off with ✓ as students answer, and words are shown after the round.
- **Groups (the circles):** the projector draws each circle with the same code as Classic's circle (`public/app/render-groups.js` uses `render-circle.js`), smaller: 2 side by side, 3 in a row, 4 as two rows of two, each with its own bomb and arrow. One line at the top: "20 still in. The final starts at 8." No live typing and no example words on the projector then; the class follows its own laptops. Names stay at about 25 px at 1920×1080, and three circles of 10 or more seats spread out to keep them readable. A circle down to 1 has no bomb, and its student carries a "Through to the final" tag. A laptop shows only its own circle, as if it were the whole game, with live typing and example words.
- **Groups (the final):** about 4 s of "THE FINAL" and the finalists' names, on the projector and every laptop, with the game start's bell. Then Classic's screen, with a "THE FINAL" tag where the "SUDDEN DEATH" tag sits (Sudden death's tag replaces it).
- **Large classes:** names and avatars shrink, and above 20 players they sit in two rings. On student laptops, above 20 players the circle shows names and hearts but not last words (the projector still shows them all).
- **Joining (batch 7):** two halves. The left shows the game: the large logo, the lit bomb with "CONTAINS" and "OR", the word "word" with "or" raised, and one line on how to play. The right is the form: the room code in four slots that fill with letter tiles, the name on a name plate, and a "Join the game" button in the spark colour. The join page is always in the Workshop theme, because a laptop only learns the room's theme after it joins.
- **Lobby, the emoji page (batch 7):** the left half is "this is you": the student's emoji large, their name on a plate, the emoji's English word in tiles ("crocodile"), "Pick your emoji", a "Surprise me" button, and "N in the room" with up to ten other names, then "+ N more". The right half is the 60 emoji in three rings round the bomb, sorted by colour, with the bomb's arrow on the student's own emoji (on a cream disc with a yellow ring). Emoji other students have are greyed and struck through. Students who join during a game see the same page, with "You'll join the next game".
- **Lobby, on the projector:** the logo at the top, then the room code shown large on letter tiles, with avatars popping into the circle as students join.
- **Results, the finale (batch 8):** after a won game, the projector keeps the class's own circle, with the bomb unlit, the logo small in the top left, and no "Game over" and no trophy.
  - **The fuse:** a lit fuse in the tile colours runs round the seats with a flickering flame in the lives and spark colours that leaves a dotted ash trail. It starts and ends at the winner's seat, so the winner is always revealed last, and it goes the way that meets third place before second. It waits 0.4 s, then takes 4.4 s for the lap, the same with 15 or 30 seats, slowing down for the last part.
  - **Two rings (more than 20 players):** the fuse is one smooth oval midway between the two rings, not a zigzag, and each seat is passed when the flame reaches its angle.
  - **As the flame passes a seat:** the seat hops slightly. The others dim (knocked-out students keep their faded look). A top-three seat grows, gets its place tile (1, 2 or 3) beside the emoji, to its left, and a yellow ring pulses out once.
  - **The top three gather in the middle:** third place walks to the lower right and second place to the lower left, leaving an empty dashed circle; their name plate shrinks away and their name pops in as letter tiles, one every 75 ms. At the end of the lap the flame goes out, the bomb shrinks a little and fades, and the winner walks into the middle, larger, where the bomb was. Their name pops in as tiles that stay in the spark colour, then jumps up and stays raised, with a ring of 16 small "WORDFIRE" tiles bursting outwards, a soft warm light and a yellow ring (about 7.4 s after the results show). Students who share a place stand side by side, smaller; at most six fit in the middle, and the engine leaves the lower places out first.
  - **Two rings in the middle:** the dimmed seats fade further (to about 0.2) as the winner walks in, so the middle reads cleanly. On the big screen the top three grow back to the one-ring size as the cards come in; on a laptop, where the ring stays, they keep their own spots inside the inner ring.
  - **The cards below:** from about 9.3 s the dimmed seats, the ash and the dashed circles fade, the top three move up together, and batch 5's award cards come in below, one after another. Without awards the top three stay where they are.
  - **Places are only tiles with 1, 2 and 3:** never points or scores, and nobody is shown in last place.
  - **The word wall** comes about 20 s after the results show (21.5 s after the last explosion); Show words skips straight to it at any time.
  - **A screen that loads or reloads during the results** shows the end picture at once (on the projector, with the cards in), and plays nothing.
  - **Reduced motion:** the end picture only, with the cards shown at once.
  - **Sound (projector only):** a soft fizz while the flame runs, quieter as it slows and out with the flame; the correct-word chime as third and then second place's names pop in; and the winner's own tune, which replaces batch 4's fanfare: one note per letter as the tiles pop in, from a five-note scale over two octaves (the letter's place in the Norwegian alphabet decides the note), at most 12 notes, then a soft chord on the burst. With reduced motion only the tune plays. The cards and the wall are silent.
  - **The tune's timing:** with one winner, each note plays as its letter's tile pops in, and a digit or symbol leaves a gap. With a shared win, the winners' names are joined in seat order and the notes play one after another every 75 ms from 6.4 s, still at most 12.
- **Results without a winner** (the host ended the game early): batch 5's screen, unchanged: the logo, "Game over", "No winner this time", then the cards.

Screenshots of every screen in every theme are in `docs/screenshots/` (`npm run screenshots` makes them again).
