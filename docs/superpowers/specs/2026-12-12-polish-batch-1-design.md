# The polish round, batch 1: design (12 December 2026)

**Approved by Roy on 12 December 2026**, with Claude Code's picks: shadow B, the lift on Create a room too, and remembering the row for Rename and Kick. The brief is `docs/polish/handover-polish-batch-1.md`. Everything in it is Roy's decision, and the values are in the docs it names (`docs/polish/`). This design doesn't repeat them. It covers how the batch is built, the calls Claude Code makes along the way, and the questions left for Roy.

## Why
Roy shares Wordfire with the other English teachers at his school in the week of 14 December 2026. This batch polishes what a new colleague and their class meet in their first lessons.

## Goals, non-goals, anti-goals
- **Goals:** everything the brief lists, in its eight pull requests and its order. Each one works on its own preview, and the site keeps working after each.
- **Non-goals:** anything under "Not in this batch" in the brief: rule changes, the "Control" panel redesign, animation items 4 to 6 and logo version 6.
- **Anti-goals:** a paid deploy before the final merge, a game rule changed by design work, a projector that shows anything private, and an animation that restarts on every redraw.

## How it is delivered
- **One branch, `polish`**, made from `main` (done 12 December, now holding the docs). Every pull request targets `polish`, and nothing is pushed to `main`.
- **One working branch per pull request** (`polish-1-bomb`, `polish-2-word-box` and so on), each opened as a pull request into `polish`. Each gets a free deploy preview at `https://deploy-preview-<number>--wordfire.netlify.app`.
- **Building ahead:** Claude Code opens each pull request when it is ready and starts the next on top of it, so the work doesn't wait. Roy tries each preview and merges it into `polish` on GitHub; a later pull request then catches up with the merged one. *(Claude Code's call, from its earlier message. Roy: say if you'd rather check each before the next one starts.)*
- **Before each pull request:** `npm test`, `npx tsc -p tsconfig.json` and `npm run test:e2e`, test-first wherever there is behaviour. Every changed screen is checked at 1366 × 641 (a school laptop's window) and 1920 × 1080 (the projector), with and without reduced motion, and screenshots go in the pull request for Roy.
- **At the end:** Roy merges `polish` into `main` himself, on a day without lessons. That is the only paid deploy.

## Approaches considered
The brief decides what is built and in what order. Three building choices were open:

1. **How the screens learn that a room deals "contains" only** (pull request 2).
   - **Chosen: one yes-or-no flag in the views**, `containsOnly`, worked out from the room's Prompt types setting. Each screen already gets the current prompt's own kind (`prompt.type` in `src/engine/views.ts`), which gives the hint its wording ("A word with…", "…that starts with…", "…that ends with…").
   - Not chosen: sending the whole list of prompt types. It's more than any screen needs.
2. **How "Back to room" knows the room is still running** (pull request 4).
   - **Chosen: no server change.** The page keeps this computer's last room code and host token in `localStorage` and quietly reconnects with them, as a reloaded tab already does. If the server answers with the room, the card says "Your room GTPD is still running, with 6 students." and shows **Back to room GTPD**. If the room is gone, the server says so and the normal card shows, with no message about it. The server already treats a host token coming back as a reconnect, not activity, so the check never keeps a room open (`src/server/hub.ts`, `host()`).
   - Not chosen: a new "is this room open?" message. That's more server code for the same answer.
3. **The first screens' "one drawing"** (pull request 3).
   - **Chosen:** one box sized in one unit, holding the real bomb (`renderBomb`, with no fuse and no flame of its own) and one SVG with the rope from the cap, the name and the flame. Everything scales together, so the rope always meets the cap. `bomb.js` stays self-contained, and the logo keeps its own copy of the flame's two paths (`logo.md`).
   - Not chosen: measuring the page and drawing the fuse afterwards, the way the mockup did. That's what "one drawing" replaces.

## Claude Code's calls (Roy may overrule any of them)
- **Three-letter tiles on the laptop (pull request 1):** the renderer adds a class to a prompt of three letters or more, and only that class gets the smaller size: 24cqw for one ring (from 27). The same share applies to the two-ring and visible-timer sizes. Claude Code measures the projector too. If its arrow is hidden there as well, the projector gets the same treatment; if not, it stays as it is.
- **The finale with two rings** (more than 20 students; the docs mark it "not looked at"): it follows the new game sizes (28% on the projector, 32% on the laptops), and its lift is halved like the one-ring lift. Shown in pull request 1 and pull request 6's screenshots.
- **"Back to room":** demo rooms are never remembered. The memory lasts at most 3 hours, though a room closes after 30 idle minutes anyway. "Start a new room instead" opens today's Create card.
- **The cursor (pull request 3):** when a join link has already filled in the code, the cursor starts in the name box (`first-screen.md`, Claude's note).
- **Letters typed anywhere (pull request 2):** plain letters only, only where the word box exists, never while another field or a button has the keyboard.
- **The theme colour:** set from `theme.js`, so it follows the room's theme. Pages with no room yet use Workshop's ink navy.

## Roy's answers (12 December 2026)

### 1. The ground shadow when the bomb explodes
**Roy: B, the shadow follows the ball.**

You asked to see this. The new bomb has a soft shadow under it. When the bomb explodes, the ball jolts (it grows, shrinks and settles in about half a second) and the burst covers it. Three options, side by side in the pictures in `2026-12-12-polish-batch-1-mockups/`:
- **A. The shadow stays still.** When the ball grows, its bottom runs over the shadow for a moment.
- **B. The shadow follows the ball** (Claude Code's pick). It widens and narrows with the jolt, as a real shadow would, then settles.
- **C. The shadow fades during the explosion** and comes back as the burst clears.

The burst covers most of it either way, so the difference is small. B looks the most natural. With reduced motion there's no jolt, so all three look the same. In the finale the shadow leaves with the bomb, because it is part of the same drawing.

### 2. Should "Create a room" lift too?
**Roy: yes.**

You decided the small 3 px lift under the mouse for "Join the game". The teachers' **Create a room** button looks and presses the same way today. **Claude Code's pick: yes**, so the two first screens match.

### 3. Rename and Kick, if they blink (animation item 11)
**Roy: remember the row under the mouse.**

Claude Code will first check whether Rename and Kick blink under a still mouse during a game. If they don't, nothing changes. If they do, which fix?
- **Remember the row under the mouse** (Claude Code's pick). The buttons stay where they are now, shown only on the row you point at, and they stop blinking.
- **Always show them**, as on a touch screen. This is the smallest change, but with 30 students the panel shows 60 small buttons.

### 4. Check that `polish` has a branch deploy
Claude Code can't reach Netlify's addresses from its workspace. In Netlify, under **Deploys**, check that a deploy for the branch `polish` appears (from the settings change you made). Its address will be `https://polish--wordfire.netlify.app`.

## Left to the builder
The details in each doc's "Claude's notes" are guidance. Claude Code may tune them, and shows each change in the pull request's screenshots. Where the brief and another doc disagree, the brief is right.
