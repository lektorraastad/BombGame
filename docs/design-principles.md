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
- Boldness goes in one place: the bomb. The flame flickers and the arrow swings once per turn. The explosion is the single big animation. A few short moments, each under a second, mark a correct word, a refused word and a lost heart, and the win gets a short celebration. Before a game, a little more may move (batch 7, agreed with Roy): the join page's bomb flickers, and on the emoji page the bomb flickers, its arrow swings when a student picks, and their large emoji pops once when it changes. Nothing else moves, and nothing new moves on the playing, ghost or out screens. Reduced-motion settings are respected: everything shows its end state without movement.
- **Two typefaces:**
  - **Lexend for reading:** player words, the text box and messages. It's designed for easier reading, which suits second-language readers.
  - **Rubik, in a heavy weight, for display:** letter tiles, names, headings and the Wordfire logo.

  Both are free (OFL) and stored in the project, never loaded from outside. Roy will download the font files.
- **No decoration for its own sake:** no halftone patterns, hard shadows everywhere, or identical boxes for everything.

## Themes
- **Starting theme, chosen by Roy: "Workshop"**

  | Colour | Use | Hex |
  |---|---|---|
  | Stage | Background | `#1F2A36` |
  | Letter tiles | Tiles | `#E8C48C` |
  | Tile edge | Tile shading | `#B48A4E` |
  | Tile ink | Text on tiles | `#2B1D10` |
  | Bomb / whose turn | Dynamite red | `#C8243A` |
  | Bomb shading | Darker bomb red | `#8E1626` |
  | Spark | Matched letters, arrow | `#FFC93C` |
  | Names on stage | Player names | `#F3EDE2` |
  | Muted | Secondary text | `#8D9AA8` |
  | Lives | Hearts | `#FF6B6B` |

- **Saved for later: "Slate and violet".** Roy wants to expand on it later. Sketch colours: background `#2C3442`, ring `#384152`, tiles `#EEF1F6`, ink `#151A23`, prompt `#FFE14D`, whose turn `#7C5CFF`, matched letters `#0F9F6E`, lives `#FF5C7A`.
- **Shipped with the redesign as extra themes** (the host picks one under **Look → Theme** in the settings):
  - **"Enamel":** stage `#243244`, tiles `#F3F0E8`, tile ink `#1A2430`, tile edge `#C9C3B4`, bomb `#1A2430`, whose turn `#FF5A4E`, spark `#FFD23F`, names `#EEF2F7`, muted `#93A1B3`.
  - **"Night fuse":** stage `#16202A`, tiles `#DCE6E1`, tile ink `#13201B`, tile edge `#A9BAB2`, bomb `#0E141A`, whose turn `#FFC23D`, spark `#E8364F`, names `#E8EEF0`, muted `#7F8E99`.
  - The full lists, with the few extra colours each theme needs (panel, answered, refusal, bomb rim), are in `public/app/themes.css`.
- **The bomb's rim (decided in the redesign):** in Enamel and Night fuse the bomb stays dark, as sketched, and gets a light rim (`--bomb-rim`) so it can't disappear on a washed-out projector. Workshop has a rim too, because its red bomb is only 2.6:1 against the stage. Every theme's rim must be at least 3:1 against the stage, and a test checks this along with every text colour.
- **Rejected:** the BombParty screenshot's brown colours, pixel-art styles, and generic "dark background plus one neon accent" palettes.

## Agreed layout (redesign, then batch 4)
- **The circle:** a bomb in the middle with the prompt on it as letter tiles and an animated lit fuse. In Classic, an arrow rotates to the student whose turn it is.
- **Two kinds of tile (batch 4):** names sit on smooth, fully rounded **name plates** (light fill, soft shadow, no chunky edge). Only letters and words keep the chunky tile look: the prompt, last words, typing, the text box and the room code. The current player's plate takes the theme's turn colour with a light ring round it, and doesn't grow. Knocked-out players keep their faded, dashed look, as a plate.
- **The soft light (batch 4):** a faint, still, warm light behind the bomb that fades out before the seats, and a slight darkening towards the screen's corners. Each theme sets its own (`--stage-light`). It never makes any text harder to read.
- **The Wordfire logo (batch 4):** "wordfire" with a lit fuse under it, curling up into a flame after the "e" (`public/app/logo.js`, its measured shape in the batch 4 design, section 4.3). Large at the top of the projector's lobby and results, small in the projector's top-left corner during a game (in Everyone at once, "Round n" sits under it), and small in the laptops' top bar next to the student's name.
- **The moments (batch 4):** a correct word lights up, hops and flies to its seat; a refused word shakes and dulls (never showing its text); a lost heart swells, cracks and falls away; after an explosion the example words show big under the bomb for about 4 s; the winner gets a pop, a name dropped in tile by tile and a burst of letter tiles; and with a hidden fuse the flame grows and flickers faster as the turn goes on. The projector keeps the circle up for about 1.5 s after the last explosion before the results. The projector plays a chime, a falling note and a short tune for them; laptops stay silent.
- **Each player:** their chosen emoji avatar (from a fixed set of 60, picked from a circle round the bomb), name, lives and last word, with the prompt letters highlighted as tiles. Live typing is shown with a cursor (Roy accepts an occasional rude word as a tradeoff), and known rude words from the block list are masked (★★★★) as they're typed.
- **The spotlight:** in Classic with live typing on and up to 20 players, what the current player is typing shows large under the bomb, so the whole class can read it. The seat whose turn it is shows nothing under the name. Above 20 players the typing stays under the seat, as before.
- **Bomb and names:** the bomb is smaller than before (about 31% of the circle's height on the projector) so the names can be bigger (about 41 px at 1920×1080 with up to 16 players, never smaller than before). Last words are 0.72 times the size of the name.
- **Student screens (batch 7):** students see the same circle and bomb, with their own tile-style text box along the bottom. Their hearts and score sit in one quiet panel in the top right corner. Under the circle is whose turn it is (their emoji, then "Thea's turn", or the yellow-ringed "Your turn!") and a hint. The answer to their last word is a small label under the text box, with a tick or a cross ("✓ +1 point"). The bonus letters are small tiles: a used letter is lit in the spark colour, a letter still needed is an empty outline.
  - **Ghost:** a dashed "Ghost" label and "You're out, but keep answering for ghost points", and under the text box two small labels: the ghost points, and how many words a comeback still needs.
  - **Out** (when there is no ghost mode, so no game reaches it today): the live circle, "You're out" and "Watch the rest of the game. You'll be back in the next one.", and no text box.
  - **Results:** two cards side by side. The winner's card has a banner in the spark colour, the winner's emoji and their name in tiles. The "Your game" card has three numbers (words played, on your turns, silently), the longest and rarest word in tiles, and the awards as labels.
- **Everyone at once:** there's no arrow. The bomb stays in the middle with its fuse burning down for the round, names tick off with ✓ as students answer, and words are shown after the round.
- **Large classes:** names and avatars shrink, and above 20 players they sit in two rings. On student laptops, above 20 players the circle shows names and hearts but not last words (the projector still shows them all).
- **Joining (batch 7):** two halves. The left shows the game: the large logo, the lit bomb with "CONTAINS" and "OR", the word "word" with "or" raised, and one line on how to play. The right is the form: the room code in four slots that fill with letter tiles, the name on a name plate, and a "Join the game" button in the spark colour. The join page is always in the Workshop theme, because a laptop only learns the room's theme after it joins.
- **Lobby, the emoji page (batch 7):** the left half is "this is you": the student's emoji large, their name on a plate, the emoji's English word in tiles ("crocodile"), "Pick your emoji", a "Surprise me" button, and "N in the room" with up to ten other names, then "+ N more". The right half is the 60 emoji in three rings round the bomb, sorted by colour, with the bomb's arrow on the student's own emoji (on a cream disc with a yellow ring). Emoji other students have are greyed and struck through. Students who join during a game see the same page, with "You'll join the next game".
- **Lobby, on the projector:** the logo at the top, then the room code shown large on letter tiles, with avatars popping into the circle as students join.
- **Results:** the logo at the top, the winner's avatar in the middle where the bomb was, with the longest word and the best ghosts (ranked, without points). Batch 5 redesigns this screen.

Screenshots of every screen in every theme are in `docs/screenshots/` (`npm run screenshots` makes them again).
