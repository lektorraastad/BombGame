# The teacher side: design

10 December 2026. Approved by Roy on 10 December 2026.

This design builds the handover `2026-12-10-teacher-side-handover.md`, which Roy and Claude shaped in the Project chat on 10 December 2026. The handover is in this folder unchanged. **Every page text comes from it**, word for word, unless this design gives a different text. The mockups are in `2026-12-10-teacher-side-mockups/`.

## Why

Roy has only a few lessons of his own left before Christmas 2026. After that the play data comes from his colleagues' lessons, so another English teacher at his school has to be able to run Wordfire without Roy in the room: get in, try it alone, read up, and stay calm when something goes wrong in a lesson.

## What Roy has decided

Everything marked "Decided by Roy" in the handover stands. In this conversation he added:

- **All three parts go live together**, in one update. Nothing half-finished is ever live.
- **"Reconnect to a running room" stays** on the Create screen, as a fourth quiet link.
- **The host link looks like** `wordfire.netlify.app/host#maple-river-stone-42`. The part after `#` is a secret Roy types into Netlify himself.
- **"Host a game" on the front page** as in the mockups `host-a-game-laptop.png` and `host-a-game-phone.png`: a quiet button in the top right corner on a laptop, and at the very bottom of the page on a phone.
- **The bomb and logo are the game's own.** The ones in the Project mockups were redrawn, and their letter tiles are too big. The live `/host` page already draws the real ones (`renderLogo`, `joinExample`), and the new screens use those.

## Goals, non-goals and anti-goals

- **Goals:**
  - A colleague with the link is hosting within a minute, with nothing to type.
  - A colleague can play a whole round alone at home before the first lesson.
  - Every answer a teacher needs in a lesson is on one page that reads well on a phone.
  - The three most common fixes in a lesson (a silly name, a student to remove, a lesson running out) take fewer clicks.
- **Not in this build:** everything under "Not in this handover", a link per teacher, a Norwegian version of the page, any change to the stats page beyond keeping the link out of it.
- **Anti-goals:**
  - The link's secret, the passcode or a host key showing on any screen, in any log or in a page address that stays in the address bar.
  - A colleague's lessons silently left out of the counts.
  - A demo that adds to the counts.
  - Any change to game logic from the design work.

## Approaches

**How the three parts are delivered**

1. *Three pull requests, each live on its own* (the handover's suggestion). Smaller updates, but part 1 would be live with a "Try the demo" link that leads nowhere.
2. *One branch, one draft pull request, one deploy preview, one merge.* Roy tries each part on the same preview as it is finished. Each part is reviewed before the next starts. **Chosen by Roy**: he wants everything live together.

**How a teacher gets in**

1. *One shared link with a secret after `#`.* Nothing to type. **Chosen by Roy** (handover, confirmed here).
2. *A teacher passcode.* Easy to overhear in a classroom.
3. *A link per teacher.* Roy would have to keep a list. Worth it when other schools join.
4. *Roy's own passcode for everyone.* It also opens the stats page and Reset.

**How "Tell Roy" reaches Roy**

1. *Netlify Forms.* Stores each message and emails it. Free and unlimited on Roy's plan (Netlify changed this in April 2026). It is switched off on the wordfire project today, so Roy turns it on once. The game server only answers `/api/*`, so a form posted to the page's own address reaches Netlify Forms. **Chosen (Claude's call)**, and checked on the deploy preview before anything else in part 2 is built.
2. *The game server stores messages in Netlify Blobs.* No email without a second service. Only if Netlify Forms fails on the preview, and then Roy is asked first.

## Part 1: Getting in

### The host link and its key

- **A new Netlify setting, `HOST_LINK_SECRET`.** The link is `https://wordfire.netlify.app/host#<secret>`.
  - The secret must be at least 16 characters. Shorter or missing means the link is off and nothing else changes.
  - `/api/health` gains `"hostLink": "on"` or `"off"`, so Roy can check his setting. The secret itself is never in it.
- **Opening the link.** The page's first act is to take the secret out of the address bar (`history.replaceState`). It keeps the secret in memory only, sends it to the server once over the game socket, and gets a **teacher key** back. The secret is never stored in the browser.
  - A new message pair, tied to no room (like the stats messages): `{ t: "link", secret }` answered by `{ t: "linked", hostKey }` or an error.
  - A wrong secret counts towards the wrong-attempt limits, like a wrong passcode. A right one always passes, even while the limits block.
  - If the server can't be reached, the page keeps the secret in memory and tries again when the connection is back.
  - A wrong secret shows: "This host link has stopped working. Ask for the new one."
- **Two kinds of key**, both kept in the same place in the browser (`wordfire.hostKey`) and sent as `hostKey`:
  - the **passcode key** (today's, starts `v1.`), signed with a secret derived from `HOST_PASSCODE`. It opens create, reconnect, control and the stats page's view, as today;
  - the **teacher key** (new, starts `t1.`), signed with a secret derived from `HOST_LINK_SECRET`, valid for a year. It opens create, reconnect and control. The stats page and Reset refuse it.
  - Changing `HOST_LINK_SECRET` ends every teacher key and no passcode key. Changing `HOST_PASSCODE` ends every passcode key and no teacher key.
- **A computer that already has a key** and opens the link: the secret is still checked. A computer holding a passcode key keeps it (Roy's own computers stay able to open the stats page). Any other computer stores the new teacher key.
- **The stats page** never sends a teacher key. On a computer with only a teacher key it shows the passcode box.
- **`/control`** already asks only for the room code on a remembered device. The link is also read on `/control#<secret>`, by the same small module, so a phone can open it either way.
- **To check on the deploy preview:** a browser may keep the full link in its history and suggest it when a teacher types "wordfire" on the projector. Claude tests this in Chrome and Edge and tells Roy what shows. Nothing is built for it unless the test shows the secret.

### Which card `/host` shows

The left side is today's (logo, example bomb, word tiles). The right card is one of four:

1. **The welcome**, when this visit's link has just made the computer remembered (it held no key before). As the mockups `welcome-steps-closed.jpg` and `welcome-steps-open.jpg`, with the handover's texts. The left line is "A word game for English lessons. Students play on their laptops, and you run it from the big screen."
   - "Create a room" swaps the card for the Create screen. It creates nothing yet.
   - "How a lesson works" folds open in place (a native `<details>`, so it works with the keyboard and a screen reader).
   - "Try the demo" starts the demo (part 2).
   - Step 4 keeps the mockup's words, "Short on time? Click **Sudden death**." The page is a one-minute overview and a new teacher starts on Classic. The "For teachers" page says "(Classic and Random)".
2. **The Create screen**, on every later visit and for Roy's passcode-remembered computers. As the mockup `create-screen.jpg`.
   - Mode and Setup start on the computer's last choices, or Classic and Normal. The theme is remembered too and isn't shown.
   - The line under Setup is today's `setupLine` for the chosen mode and setup.
   - The Practice room box always starts empty. The old remembered tick (`wordfire.practice`) is deleted from the browser.
   - The choices travel in the create message (`settings: { mode, preset, theme }`, checked like the settings command), so the room is made with them. The separate settings message after creating (`choicesMessage`) goes.
   - Four quiet links under the button: "Try the demo", "How a lesson works", "Reconnect to a running room", "Forget this computer". "How a lesson works" shows the welcome card again with the steps open.
   - The counts note that is on today's card ("Wordfire keeps anonymous counts…") is not on the mockup. It leaves the card: the same text, in full, is on the "For teachers" page, and the welcome links to it.
3. **"Open your host link on this computer"**, on a computer that isn't remembered and has no link. One line under it: "Teachers get a host link from Roy. Open it once on this computer." Then two quiet links: "I have the host passcode" and "Join as a player".
   - "I have the host passcode" opens today's passcode box and "Remember me on this computer", followed by the Create screen's choices and button. Reconnect with the passcode stays reachable from here.
4. **Reconnect to a running room**, as today.

A key the server refuses (the secret was changed, or the key is over a year old) is forgotten, and the computer sees card 3 with "This computer's host link has stopped working. Ask for the new one."

Mode and Setup stay in the corner of the waiting screen. "Custom" settings are still not remembered.

### Copy link

- A "Copy link" button beside the room code on the waiting screen, and beside "Room ABCD" in the control panel. It copies `https://<this site>/?code=ABCD` and says "Copied" for 2 seconds.
- If the browser refuses, the link shows in a small box, selected, as Copy words does.

### "Host a game" on the front page

- `/` shows the button when the browser holds a host key of either kind. It links to `/host`. No server check is needed: without a valid key `/host` lets nobody in.
- It is hidden once the student page is in a room.

## Part 2: The demo and the "For teachers" page

### The demo

- **Starting it.** "Try the demo" creates a room with `demo` in the create message and opens the normal projector screen. Then 8 computer players join from the teacher's own browser tab.
- **On the server**, a demo room:
  - is always a practice room, so it is never counted;
  - closes after 5 minutes with nothing happening, in place of 30;
  - is the only demo room for its computer. The browser keeps a random demo id (`wordfire.demoId`), sends it with the create message, and the server closes an earlier demo room with the same id;
  - counts towards the 20 rooms.
- **On the projector**, a demo room shows one strip at the top: "Demo with computer players. Nothing is counted." and a button "Join as a student", which opens the room's join link in a new window. The strip is on the waiting screen, the game and the results.
- **Leaving it.** The strip also has "Leave the demo". One click closes the demo room on the server straight away and returns to the Create screen. The server accepts this only for demo rooms, so it is not the general "Close room" that the handover parks.
  - Refreshing the page ends the demo the same way: the computer players lived in the page, so the room would be empty.
- **Settings.** A demo always starts on Classic and Normal, and never changes the computer's remembered choices. The teacher clicks the bomb to start, as in a lesson, and can use the whole game bar.
- **The computer players** are the bot page's (`bot-brain.js`, normal speed, the names "Bot …").
  - The pure brain and the joining code move out of `public/bots/` into `public/app/`, because the live build deletes `public/bots/`. The word list they pick from is written by `npm run build:words` to a place the live site keeps.
  - The bot page stays a preview-only test tool and uses the moved code.
  - Closing the tab ends the players. Their room closes 5 minutes later.
  - **To check on the preview:** browsers slow down timers in a window that is behind another one. The players must keep answering while the teacher plays in the student window. If they stall, their timers move to a Web Worker.

### The "For teachers" page

- **Address:** `/teachers` (a new `public/teachers.html`, with the redirect added to `netlify.toml` and the dev server's page table). Open to anyone.
- **Layout and texts:** the mockups `for-teachers-closed.jpg` and `for-teachers-open.jpg`, and the handover's texts. Workshop theme, the game's logo, no cards.
  - Wide screens: each part's name on the left, its content on the right. Under 900 px they stack.
  - Every fold is a native `<details>` with "Show" and "Hide" and a one-line summary while closed.
  - The mode table becomes three stacked blocks on a phone, so nothing scrolls sideways.
- **"Copy the text"** copies "What to say to the class" and says "Copied". If the browser refuses, the text is selected in place.
- **"What the students see":** four Workshop pictures (join page, picking an emoji, your turn, playing as a ghost). `npm run screenshots` writes smaller copies of its existing pictures 01, 02, 06 and 12 into `public/teachers/`.
- **"Check your school network"** runs the three quick checks of `/check/` (`runQuickChecks`), plus "the page loaded", which makes four.
  - All pass: a green tick, "This network can run Wordfire. 4 of 4 checks passed." and the link "Test a whole lesson (up to 50 minutes)" to `/check/`.
  - The server can't be reached: "The page loads, but the game server can't be reached from this network. Ask your school's IT to allow wordfire.netlify.app."
  - Live connections don't open: "Live connections are blocked on this network. Ask your school's IT to allow WebSockets for wordfire.netlify.app."
  - Messages get lost: "Messages don't get through reliably on this network. Tell Roy with the form at the bottom of this page."
  - The `/check/` page itself is not changed.
  - The dev server has no `/api/check/` routes today. It gets them, so the check can be tested locally.
- **Credits.** The word-list and emoji credit line leaves the waiting screen and lives here.
- **"Tell Roy"** is a Netlify form named `tell-roy`, with the fields `word`, `message` and `from`, and a hidden trap field that stops simple spam robots.
  - It is sent in the background to the page's own address. At least one of the first two fields must be filled.
  - After sending: "Sent. Thank you!" If it fails: "That didn't send. Try again in a moment."
  - Nothing a teacher writes is ever shown on the site.
  - Netlify checks every message for spam with a service called Akismet. That is part of Netlify Forms and can't be turned off.
  - Netlify very likely keeps the sender's network address (IP) and browser type with each message. Claude could not confirm it from Netlify's documents, so the first step of part 2 is to send a test message on the preview and look at what Netlify shows. The privacy wording below says so. **Roy's answer (10 December):** Netlify Forms is fine.

### The privacy wording (for Roy to approve)

- **On the page**, a third paragraph under "What Wordfire stores": "Messages sent with the form at the bottom of this page are stored by Netlify, which hosts the site, and emailed to Roy. Netlify checks each message for spam and keeps the sender's network address (IP) with it. Please don't write student names in them." **Changed on 11 December** (Roy's choice): a test message showed Netlify keeps the IP, and no browser type, so "may keep … and browser type" became "keeps".
- **In `CLAUDE.md`**, added to the Privacy rule: "Messages a teacher sends with the Tell Roy form on `/teachers` are stored by Netlify Forms (with what Netlify keeps about the sender, such as the IP address) and emailed to Roy. The form asks teachers not to write student names, and nothing from it is ever shown on the site. Roy approved this wording on (date)."
- **In the README**, the same sentences at the end of "What Wordfire counts".

## Part 3: Calm in the lesson

### Players first in the control panel

- While a game runs (playing or paused), the panel's order is: the buttons, the status, **the players**, then the settings folded shut under "Settings (locked during a game)", then Look.
- In the lobby and on the results the order is today's.
- The fold remembers whether it is open across redraws, as "More settings" does.

### Click a name on the waiting screen

- On the host's waiting screen every seat is a button. A click opens a small box at that seat with the name in a text box, "Save", "Remove" and "Close".
  - "Save" renames (Enter works too). A name the game refuses shows "That name isn't allowed." in the box.
  - "Remove" is a kick with today's two clicks: it turns into "Really remove?" for 3 seconds.
  - Esc and "Close" shut the box. It also shuts if the student leaves.
- The box, its text and its focus survive the projector's redraws, the way the control panel keeps a rename box.
- **A click must not be lost.** The seat reacts to the press itself (`pointerdown`), and to Enter and Space from the keyboard. An end-to-end test clicks a name while computer players are joining.
- Only the host's page has this. The box shows a name and nothing else.

### A time hint on Sudden death

- The armed button reads "Sudden death now? About 3 min", in the game bar and in the control panel.
- The hint comes from how many students are still in:

  | Still in | Hint |
  |---|---|
  | 2 to 6 | About 1 min |
  | 7 to 12 | About 2 min |
  | 13 to 16 | About 3 min |
  | 17 to 21 | 4–6 min |
  | 22 to 27 | 6–8 min |
  | 28 to 32 | 8–10 min |

- Only 15 and 25 were measured (handover). The other rows are drawn between and beyond those two, and are rough.

## Rules that stay

As in the handover and `CLAUDE.md`. In particular: the projector and the ⚙ overlay never show the link's secret or any key; demo rooms, practice rooms, Everyone at once and games with fewer than 4 players are never counted; student input stays untrusted (the new create fields and the link message are validated like every other message); colours come from the theme.

## What Roy does himself

Claude gives exact clicks for each when it is time.

1. **Before trying part 1 on the preview:** add `HOST_LINK_SECRET` in Netlify.
2. **Before trying "Tell Roy" on the preview:** turn on form detection in Netlify, and add his email address as the form's notification.
3. **The evening it goes live:** check `/api/health` for `"rooms":0`, then merge.

## Tests and documents

- Built test-first, as always: unit tests for the keys, the link message, the limits, the create message, demo rooms, the hint table and every new renderer; end-to-end tests for the link (the address bar is clean afterwards), the welcome and Create screens, Copy link, Host a game, the demo playing a game, the "For teachers" page, the name box and the panel's order.
- `npm run screenshots` gains the new screens.
- `README.md`: a new part on sharing Wordfire with colleagues (the setting, the link, changing it), and updates to "Running a lesson", "What Wordfire counts" and the phone control.
- `CLAUDE.md`: the link and the teacher key under Hosting, the privacy line, the new files, and "Where the game stands".
- `docs/improvements.md`: this work marked done.

## Left to the builder

- The exact look of card 3 and of the demo strip, the name box and the Copy link button, within `docs/design-principles.md`. Roy sees them on the preview.
- How the four quiet links wrap on the Create card.
- File and function names.

## Claude's calls in this design, for Roy to check

1. Step 4 on the welcome keeps "Short on time? Click Sudden death."
2. The counts note leaves the host card and lives on the "For teachers" page.
3. A computer with a passcode key keeps it when it opens the link.
4. The secret must be at least 16 characters.
5. The demo strip's words, and the demo always on Classic and Normal with a 5-minute close.
6. The three texts for a failed network check.
7. "Remove" on the waiting screen, where the control panel says "Kick".
8. The hint table's rows outside 15 and 25.
9. The privacy wording.
10. "Leave the demo" on the demo strip, and a refresh ending the demo.
