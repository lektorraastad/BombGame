# Wordfire – the logo: the decided design and one saved for later (12 December 2026)

Roy and Claude went through the logo in the Project chat on the evening of 12 December 2026, on the code at commit `383ac45`. Roy saw six mockups, shortlisted versions 2 and 6, saw both again "with small perfecting touches", and decided. "Decided" lines are Roy's. The values are from Claude's mockups, which were drawn with the real font, colours and screens; Claude Code may adjust them in its design, but the look Roy approved is the one in the pictures.

- **Decided: version 2, "The game's own flame", perfected.** It goes in the polish batch (`handover-polish-batch-1.md`, pull request 3).
- **Saved for later, at Roy's request: version 6, "The whole bomb", perfected.** Not decided, not in the batch. Roy wants it kept so it can be looked at again.

The pictures were sent in the chat, not stored in the Project: "Wordfire - logo - all six side by side.png", "Wordfire - logo 1 - rope perfected.png" to "…logo 6 - the whole bomb.png", "Wordfire - logo 2 perfected.png" and "Wordfire - logo 6 perfected.png". Roy also has version 6 as a file of its own: "Wordfire logo 6 - the whole bomb (saved for later).svg" (self-contained, with the font inside).

## Decided (Roy, 12 December)
- **The logo is upgraded and is the same drawing on every screen.** Today's logo (`public/app/logo.js`) has a thin tan line as its fuse and its own flame shape. It is used large on the sign-in cards and in the lobby, and small in every game and results screen, the control panel, the stats page and the "For teachers" page.
- **The fuse is the new bomb's rope:** a dark edge with a tan core.
- **The flame is the game's own flame:** the same shape as the flame on the bomb in a game, with its yellow outline. The site then has one flame drawing instead of two.
- **On the first screens** (students' and teachers', layout B3-3 in `first-screen.md`) the same rope starts at the big bomb's cap instead of under the "w". Everything else is identical, including the rope's thickness and the flame's size.

## The decided drawing: version 2, perfected
Units are the logo's own: the font size is 100, the baseline is y = 0, the text starts at x = 0. Colours are theme names only, as today.

- **viewBox:** `0 -76 498 94` (today `0 -76 481 94`). It is 17 wider so the box includes the flame and nothing beside the logo can touch it. The height is unchanged, so every CSS height gives the same letter size as today; the logo is about 3.5% wider at the same height. `.logo` keeps `overflow: visible`: the flame's tip goes about 6 above the box and the rope's edge about 8 below.
- **The name:** unchanged. `<text x="0" y="0" font-family="Rubik, sans-serif" font-size="100" font-weight="800" letter-spacing="-2">wordfire</text>`, fill `--names`.
- **The rope**, drawn before the name, two strokes on one path, both `stroke-linecap="round"`:
  - path `M10 14.5 C150 17.8 330 18.3 438 16 C450 15.7 458 10.5 464 2.5`
  - edge: `--tile-ink`, width 15.5
  - core: `--tile`, width 8.2
- **The flame**, drawn last: the bomb's two flame paths (`FLAME` in `public/app/bomb.js:98-99`) inside `transform="translate(468 9) scale(3.25) translate(0 -3)"`.
  - outer path: fill `--lives`, stroke `--spark`, stroke-width 1.5 (in the flame's own units), `stroke-linejoin="round"`
  - inner path: fill `--spark`
  - `bomb.js` stays self-contained (`animation-improvements.md`, "the bomb is one swappable file"), so the logo keeps its own copy of the two paths, as it keeps its own flame today.
- **On the first screens** the rope's path starts at the bomb's cap: `M-69.6 -4.3 C-56 -18 -20 14.3 10 14.5`, then the same two curves. That start point is for the B3-3 drawing's sizes (bomb 256 px, the name 297 px wide, its left edge 246 px from the bomb box's left and its top 9 px below the bomb's top, at 1366 × 768); since B3-3 is built as one drawing, the builder places it from the cap. The flame flickers there (0.9 s, about its base, `first-screen.md`, 2 and 4); elsewhere it is still, as today.

**What the small touches were, so they are not lost in the build:**
- A clear gap between the "e" and the flame, about one letter space. Before, the flame touched the "e".
- The rope ends inside the flame's base. Before, its dark end stuck out to the right.
- An even gap between the letters and the rope (about 7 at the ends, about 10 in the middle). Before, it was tight at the "w" and nearly touched the "e".
- The rope's dark left end lines up with the left edge of the "w".
- The rope is a little thinner than in the first six mockups (15.5 and 8.2, was 17 and 9), so the letters stay the heaviest thing.

**Checked in the mockups:** the first screen, the lobby at 1920 × 1080 with the decided smaller logo (6.4vh), the projector's game corner (3.4vh) and the student's laptop header (24 px, beside the name). **Not checked:** the control panel, the stats page, the "For teachers" page's top bar (30 px), the results screens, the Enamel and Night fuse themes, a phone.

**For the builder:** the numbers in `logo.js` are tied to the font file and are documented in section 4.3 of `docs/superpowers/specs/2026-11-27-look-and-moments-design.md`; update that with the new rope and flame. Search the tests for the old fuse path and flame.

## Saved for later: version 6, "The whole bomb", perfected
**Not decided.** Roy asked for it to be saved permanently as something to look at in the future.

**The idea:** the logo carries a small bomb at the start of its rope, so every screen shows a small copy of the first screen: bomb, rope under the name, flame. It is the more memorable logo. Why Roy went with version 2 for now, from Claude's view which he followed: version 2 is cleaner at every size, each screen already has a big bomb on it, and on a laptop (24 px tall) the small bomb is a red dot about 14 px wide.

**The drawing.** Everything in version 2 above, plus:
- **viewBox:** `-75 -76 573 94` (75 more on the left for the bomb).
- **The rope's path** starts at the small bomb's cap: `M-21.7 -5.2 C-14 4 -4 14.3 10 14.5 C150 17.8 330 18.3 438 16 C450 15.7 458 10.5 464 2.5`. Same two strokes.
- **The small bomb**, drawn after the rope and before the name. Centre (−40, −27), so it sits on the letters' line and is about as tall as the "o":
  - tan ring: circle r 30.2, no fill, stroke `--bomb-rim`, width 2.6
  - inside `transform="translate(-40 -27) scale(0.6585) translate(-60 -60)"` (the bomb's own 120 × 120 box, scaled so the ball's radius is 27):
    - ball: circle (60, 60) r 41, fill `--bomb`
    - darker bottom edge: path `M100.75 55.5 A41 41 0 1 1 19.25 55.5 A41 41 0 0 0 100.75 55.5 Z`, fill `--bomb-shade`
    - gloss: path `M27.1 48.0 A35 35 0 0 1 45.2 28.3`, stroke white, opacity 0.42, width 5.4, round ends; and a dot at (25.6, 54.6) r 2.5, white, opacity 0.5
  - dark outline: circle r 27, no fill, stroke `--tile-ink`, width 3.6 (about the rope's dark edge, so the bomb and the rope look like one drawing)
  - cap: `<rect x="-29.7" y="-10.7" width="16" height="11" rx="2.6" transform="rotate(140 -21.7 -5.2)">`, fill `--tile`, stroke `--tile-ink`, width 3.2. It sits at the lower right of the ball (50° below level), not the upper right as on the big bomb, so the rope can pass under the "w" in one smooth curve.
- **On the first screens** it is the same as version 2: the big bomb is the bomb.

**If it is ever taken up, look at:** the small bomb at laptop size (it could be dropped below a certain height); the cap sitting lower than on the big bomb; whether the lobby and game screens, which already show a big bomb, need a second small one; the wider logo (19% wider than today at the same height) in the laptop's header beside a long name.

## The other four, not chosen
For the record, so they are not suggested again without a reason: 1 "Rope, perfected" (the rope with today's flame shape), 3 "Twisted cord" (slanted marks on the rope, which blur at laptop size), 4 "Chunky letters" (a tan bottom edge under the letters, muddy when small), 5 "Yellow fire" ("fire" in the spark colour, which competes with the yellow address in the lobby).
