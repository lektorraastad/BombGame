# Refinements: 19 small fixes and polish items

**Approved by Roy on 28 December 2026** ("Build all 19"), from a numbered list with pictures and a proposed fix for each. This file writes that list down.

## Why

A round of small repairs to a game that is live and used in lessons. Every screen was tested with made-up classes of 4 to 30, long names, long words, and windows from a phone to a projector. The design stays recognisably the same: only faults, spacing, sizes, wording and animation timing change.

**Not in this round:** new features, game rules, sounds, colours, anything that is sent, stored or counted.

## Approaches

- **One batch, one branch, repairs in place (chosen).** Each item changes the rule or function that causes it. Roy tries it all on one deploy preview, and `main` is deployed once.
- **A pull request per item.** Easier to undo one item, but 19 previews to try and many edits to the same style file.
- **A redesign of the circle and the control panel's layout.** Would remove some causes for good, but changes how the game looks, which Roy didn't want.

## Faults

1. **The Join button can be tapped in a narrow window.** Under 900 px the glow behind the logo lay on top of the form. The form lies above the glow, as on the host page.
2. **The Mode row on Create a room fits its words.** Four buttons on one row where they fit; two rows of two on a narrower card. No word leaves its button.
3. **Groups, a circle of nine:** the two bottom seats stand further apart, and each is limited in width, so neither covers the other.
4. **Classic with about 30:** a long name beside a short one at the top or bottom takes only the width the short one leaves. (Before, only two long names side by side were limited.) With an odd number above 20, the first and last seat also stood half as far apart as the others; now all the outer seats are equally spaced.
5. **The game bar stays in the window with the ⚙ panel open.** It is never wider than the space beside the panel; its buttons go on two rows where they must.
6. **Phone:** the page never slides sideways. The letters at the bottom go on two rows, and nobody's seat hangs off the side: with more than 9 students each seat is a small column, and past words are left to the projector.
7. **A laptop at 150% zoom with 15 students:** past words no longer cover names. In a window that low they would be too small to read, so with more than 10 students they are left to the projector; with fewer they get smaller sooner.
8. **Pressing Sudden death when it is already on** (the bar and the control window can both be open) says "Sudden death is already on". The final's refusals get their own words too, instead of "Something went wrong".

## Jumps

9. **No button moves when one asks "Are you sure?".** A button that asks keeps the room its longer text needs from the start: Sudden death, Start the final now, End game and Kick. So that Sudden death isn't very wide, its time hint ("About 3 min") now sits small under the question.
10. **Nothing pushes the laptop's screen about during a game.** The place for "✗ not a word" keeps one height, empty or full. "Paused by the host" and "Reconnecting..." float at the top, over the top line, and push nothing.
11. **The host page doesn't assemble itself in steps.** The drawing's place is held from the start, the card is shown once it is known which one it is (after 3 seconds in any case), and the pages ask for their script files at once.

## Polish

12. **The control window:** Copy link is small, beside the room code; each student is one even row, with Rename in line; the columns have clear headings.
13. **A long name that doesn't fit is shortened to the last word's initial** ("Aleksandra W.") before it is cut with "…", and where even that is too wide, to the name without it ("Aleksandra"). A single long word is still cut. The full name shows wherever there is room, and when the mouse rests on it.
14. **The bomb's arrow is slightly further out when it points up and to the right**, so it doesn't cover the bomb's cap. It still crosses the fuse there: the two point the same way, and further out it would cover the flame.
15. **A page for wrong addresses,** in the game's look, with a "Join a game" button.
16. **After End game the keyboard focus goes to Play again,** on the bar and in the control window.
17. **The Join button doesn't shiver** when the mouse rests on its bottom edge: the lift stays, the area that counts as "on the button" doesn't move.

## Animation

18. **The arrow's bounce is the same small size however far it turns** (at most 4 degrees), and a new turn starts from where the arrow is, not from where it was going. Same length as before (600 ms).
19. **At the finale the bomb shrinks a little (to 94%) and fades,** instead of shrinking to nothing.

## Rules kept

Theme colours only. Reduced motion keeps its still versions. All student text escaped. Nothing new on the projector or the ⚙ panel: no scores, ghost points, tokens or passcode. No change to messages or game rules.

## Checks

Unit tests for every changed function and rule; end-to-end tests for what only a real browser can show (1, 5, 6, 9, 10, 16, 17); the made-up classes measured again, before and after, at every size. Then a review, and Roy tries it on a deploy preview.
