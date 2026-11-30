# Batch 9: the host screen (design)

Status: **agreed with Roy in chat on 29–30 November 2026; this written version still needs Roy's approval** before the plan. Updated on 30 November 2026 with what Roy decided in a second chat (marked "30 Nov"): the bar's place and timing, the confirmed key, and the sound. It is built first, on the same branch as batch 10 (`2026-11-30-polish-design.md`), and both go to one deploy preview. Roy chose every item marked "Roy's choice" below from mockups. Items marked "Claude's call" were stated to Roy without objection, or are details left to the builder.

Mockups: `2026-11-30-host-screen-mockups/` (pictures listed in section 9). Roy also saw them on a private page in the chat.

## 1. Why
Roy (and from now on his colleagues) host from the projector page. Today:
- **`/host` looks basic** next to every other page: a plain column with two forms, no logo, bomb or tiles.
- **Starting a game is clunky.** After "Create room" there is no Start button on the screen: the host finds the faint buttons in the bottom-right corner, opens ⚙ or the control window, clicks Start, and closes it again.
- **The control panel** shows the same six buttons in every phase, most of them greyed out, and the settings sit below the player list (a long scroll with 30 students).
- **Every new room resets** to Classic, Normal and Workshop, and the passcode is typed every time.

Roy's words: the control panel should be "more optional, for teachers who want to tweak the game beyond the norm". The join-code screen should have a Start button and the most common choices. Colleagues will host too, so it must explain itself.

## 2. Goals, non-goals, anti-goals
- **Goals:** start a game from the projector screen in one click; choose mode and setup there; a host page as polished as the join page; a tidier control window; a computer that remembers the host (with Roy's agreement) and the last choices.
- **Non-goals:** no game-rule changes; no new settings; the explosion sound (settled in batch 10, section 8).
- **Anti-goals:** nothing on the projector may show scores, ghost points, tokens, the passcode or the host key (CLAUDE.md rule). The class must not be distracted by host buttons during a game. A colleague must never be locked out by a remembered setting they can't see.

## 3. The host page (`/host`), before a room exists. Roy's choice
Mockups: `h-signin-first.jpg`, `h-signin-back.jpg`.
- The join page's layout and look (always the Workshop theme, as the join page): left half the logo, the lit bomb with "CONTAINS OR", "word" with "or" raised, and the line "Open this page on the screen the class can see." Right half a card.
- **First visit on a computer:** a "For teachers" tag, "Host passcode" on a name-plate box, a tick box **"Remember me on this computer"** (off by default, confirmed by Roy on 30 Nov: colleagues host on shared computers; the mockup shows it ticked), the **"Create a room"** button in the spark colour, and two links under it: "Reconnect to a running room" and "Join as a player".
- **A remembered computer:** "Welcome back", "This computer is remembered, so you don't need the passcode.", "Create a room", and the links "Reconnect to a running room" and "Forget this computer".
- **Reconnect** opens the room-code slots (as the join page's) in the same card; it needs the passcode unless the computer is remembered. Claude's call on the exact layout.
- **`/control`** (the phone sign-in) gets the same card look: room code slots, passcode unless remembered, "Open control panel".
- Errors as today, under the button.

## 4. The join-code screen: "Start is the bomb" (B1, refined). Roy's choice
Mockups: `b1-15.jpg`, `b1-30.jpg`, `b1-hover.jpg`, `b1-waiting.jpg` (and the original B, `b-bomb-15/30.jpg`, for comparison).
- **The bomb is the Start button.** On the lobby bomb, where the prompt sits in a game: a dark label "CLICK TO" and the word **START** in yellow (spark) letter tiles. The bomb is a real button (keyboard focus, Enter/Space when focused, an accessible name "Start game").
- **Mouse over the bomb:** it grows a little (about 5%), its fuse lights with the flickering flame, and a soft yellow ring shows round it. Reduced motion: the ring and the lit flame show, with no growth.
- **Fewer than 2 players:** the label reads "WAITING FOR 2" (Claude's call on the exact words; it must fit the label), the START tiles are greyed, and clicking does nothing.
- **Bottom-left corner:** "Mode" (Classic | Everyone at once) and "Setup" (Gentle | Normal | Fast) as segmented buttons, the chosen one a raised tile. Under Setup a one-line summary of what it means for the chosen mode, from `src/engine/presets.ts`, for example "Mostly easy letters · 2 lives · 10–30 s". When the settings are Custom (changed in More settings), Setup shows no button pressed and the line says "Custom settings".
- **Bottom-right corner:** "15 joined", "⚙ More settings" (opens today's control panel as the overlay; Claude's call whether it also offers the control window), and "Sound: Normal".
- **The small print** (credits) moves to the top-left corner, small. The bomb is a little bigger in the lobby (the mockups use 41cqh with one ring, 34cqh with two).
- These controls belong to the projector page only. The students' laptops are unchanged.
- **The class sees all of this** (it is the projector): nothing private may appear here.

## 5. During and after a game. Claude's proposal; place and timing are Roy's choice (30 Nov)
Mockup: `g-playing-15.jpg`, and a working mockup Roy tried: https://claude.ai/artifact/Y5vQEpynC7Xqux4eBqgPAV (private page). Shown, the bar covers about 5% of the screen (9% of its height).
- **During a game:** one bar at the bottom centre with **Pause** (Resume while paused), **Skip letters**, **End game**, then "⚙ More settings" and "Sound". It appears when the mouse moves and hides again after **2 seconds** without movement (Roy's choice, 30 Nov), so the class sees only the game. It stays while the mouse is over it or a button in it has focus. While paused it stays visible.
- **After a game:** the same bar with **Play again** and **Show words** (and More settings and Sound), at the **top centre** (Roy's choice, 30 Nov): at the bottom it would lie across the award cards, which are not to be moved. It appears and hides exactly as the bar during a game does (Claude's call), so it never sits over the finale's top seats or the word wall for longer than the mouse is in use.
- **The example words in big games:** with more than 20 players the projector shows "Could have said" on its bottom line, where the bar sits. While the bar shows, that line is lifted above it (Claude's call; the builder may place it differently as long as neither covers the other or a seat).
- End game asks for a second click (as Kick does today: "Really end?") so one stray click can't end a game. Required, not optional: a bumped mouse shows the bar, and End game sits beside Skip letters.
- The faint toolbar of today (⚙ Control, Open control window, Sound) goes; its jobs move into these bars and More settings.

## 6. The control window, tidied. Roy saw and accepted it
Mockups: `ctl-lobby.jpg`, `ctl-playing.jpg`.
- **A top bar:** the small logo, "Room XQUY", a phase tag ("Waiting to start", "Playing", "Paused", "Game over"), and on the right only the buttons for right now: before the game **Start game** (spark colour) and **Lock room**; during it **Pause**, **Skip letters**, **End game**, **Lock room**; after it **Play again**, **Show words**, **Copy words**. No greyed-out buttons.
- **Two columns on a laptop:** settings on the left (Settings with Mode, Setup and More settings, then Look), and on the right the prompt line during a game ("Prompt: RI (Contains) · Ola's turn") and the players table. On a phone the columns stack: bar, settings, players.
- **Rename and Kick** show only on the row under the mouse or with keyboard focus (on a touch screen they always show).
- Scores and ghost points stay in the control window and stay out of the overlay (unchanged rule).
- This changes only `render-control.js`, `panel-page.js` and the styles; the commands are today's.

## 7. Remembering. Roy's choice: a key from the server (option A, confirmed again on 30 Nov)
- **Remember me:** when the box is ticked, the server answers a correct passcode with a **host key**, and the browser keeps the key in `localStorage`. The passcode itself is never stored. Later, `/host` and `/control` send the key in place of the passcode.
- **The key is stateless** (Claude's call, so it survives server restarts and needs no storage): for example a random id plus an HMAC of that id made with a secret derived from `HOST_PASSCODE`. The server checks it by recomputing. **Changing `HOST_PASSCODE` in Netlify makes every key invalid**, which signs out every remembered computer. The builder may add an expiry (for example a year).
- The key is never logged, never sent to student laptops and never shown, like the passcode. It goes only from the server to the browser that asked, and back.
- **"Forget this computer"** deletes the key from the browser.
- **CLAUDE.md's rule** "never stored in the browser" stays true for the passcode; add a line that the host key is stored on remembered computers, and that changing the passcode signs them all out. README: tell Roy and colleagues to tick "Remember me" only on their own computer, and how to sign everyone out.
- **The last choices:** each host computer remembers the last mode, setup (or Custom) and theme in `localStorage` (Claude's call: only these three), and a new room starts with them. Custom settings are not remembered (Claude's call): after a Custom game the next room starts with the last named setup, or Normal, so a colleague is never caught by settings they can't see. A computer that has never hosted starts on Classic, Normal and Workshop, as today. Storage blocked: today's defaults, no error.

## 8. The explosion sound: settled in batch 10
The boom was parked here with six candidates in `2026-11-30-boom-lab/`. On 30 November 2026 Roy chose a different one by ear (a recipe from Gemini); it is specified in section 4.1 of `2026-11-30-polish-design.md` and built in batch 10. The six candidates are dropped; the boom lab stays as a record.

## 9. The mockups
In `2026-11-30-host-screen-mockups/`, drawn over the real screens (1920×1080 projector, 1366×768 laptop):
- `b-bomb-15.jpg`, `b-bomb-30.jpg`: B, the original "Start is the bomb" Roy picked first.
- `b1-15.jpg`, `b1-30.jpg`, `b1-hover.jpg`, `b1-waiting.jpg`: **B1, chosen.**
- `b2-15.jpg` (everything on the bomb) and `b3-count.jpg` (a 3-2-1 countdown start): not chosen; kept for reference.
- `g-playing-15.jpg`: the bar during a game.
- `ctl-lobby.jpg`, `ctl-playing.jpg`: the control window.
- `h-signin-first.jpg`, `h-signin-back.jpg`: the host page.
- `source/`: the throwaway scripts that drew them (not product code).

## 10. Approaches considered
- **Where Start goes** (five layouts were mocked: a bottom dock, Start on the bomb, a side card, one quiet line, controls beside the code). Roy chose Start on the bomb, then the refined version B1 over "everything on the bomb" (B2, small labels on the bomb, less discoverable) and "countdown start" (B3, 3 s more per game and more to build).
- **Remember me:** a server key (chosen: can be revoked by changing the passcode, never exposes it) over storing the passcode in the browser (simpler, but readable on that computer and not revocable one by one).

## 11. Left to the builder
Exact sizes and wording within the mockups' look; the key format; which tests guard what (test-first as always: the key check, the remembered settings, the bomb button's states, the projector never showing private data).
