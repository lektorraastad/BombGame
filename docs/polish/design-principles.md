# Bomb game: design principles

Guiding principles for how the game looks, agreed with Roy on 22 November 2026. They apply to the redesign and to all later visual work. Roy changed section 6 on 11 December 2026: "everything else stays still" became "the bomb should be the main focus". On 12 December 2026 he decided that Workshop's stage becomes ink navy (see Themes).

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
- **Boldness goes in one place: the bomb.** The flame flickers and the arrow swings once per turn with a small bounce. The explosion is the single big animation. The bomb should be the main focus. Reduced-motion settings are respected.
- **Two typefaces:**
  - **Lexend for reading:** player words, the text box and messages. It's designed for easier reading, which suits second-language readers.
  - **Rubik, in a heavy weight, for display:** letter tiles, names and headings.

  Both are free (OFL) and stored in the project, never loaded from outside. Roy will download the font files.
- **No decoration for its own sake:** no halftone patterns, hard shadows everywhere, or identical boxes for everything.

## Themes
- **Starting theme, chosen by Roy: "Workshop"**

  The table shows the colours as they are live today.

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

- **Decided by Roy on 12 December 2026, not built yet: Workshop's stage becomes "ink navy", `#182238`.** Roy saved it as a possible change on 11 December and decided it the next day, after seeing it in a GIF and having two review skills look at it. It is slightly bluer and darker than today's stage (`#1F2A36`), so it has more character next to the tan tiles and lifts every contrast a little (names from 12.5:1 to 13.6:1). **For the builder:** the soft light behind the bomb (`--stage-light`) and the panel colour (`--panel`) need matching values; Claude's trial in the chat used `#1E2A42` and `#101828`. `tests/client/themes.test.ts` checks every theme is readable. On a washed-out projector the two stages look almost the same, so the difference is mostly seen on the laptops. It is listed with the other bomb changes in `bomb-changes.md`.
- **Saved for later:** "Slate and violet", with a charcoal slate background, an electric violet highlight for whose turn it is, a lemon-yellow prompt and light tiles. Roy wants to expand on it later.
- **Also sketched (not chosen):** "Enamel" (deep blue-grey with off-white tiles) and "Night fuse" (the darkest stage, with mint-grey tiles and red matches). Both are candidates for extra themes.
- **Rejected:** the screenshot's brown colours, pixel-art styles, and generic "dark background plus one neon accent" palettes.

## Agreed layout (redesign)
- **The circle:** a bomb in the middle with the prompt on it as letter tiles and an animated lit fuse. In Classic, an arrow rotates to the student whose turn it is.
- **Each player:** their chosen emoji avatar (from a fixed set of 60), name, lives and last word, with the prompt letters highlighted as tiles. Live typing is shown with a cursor, and known rude words are masked as they're typed.
- **Student screens:** students see the same circle and bomb, with their own tile-style text box.
- **Everyone at once:** the bomb stays in the middle, and names tick off as students answer. Words are shown after the round.
- **Large classes:** names and avatars shrink, and above 20 players they sit in two rings.
