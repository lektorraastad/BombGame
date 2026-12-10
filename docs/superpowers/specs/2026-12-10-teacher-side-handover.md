# Wordfire – handover: the teacher side (10 December 2026)

Roy pasted this into the Claude Code chat on 10 December 2026. It is kept here unchanged, because the design (`2026-12-10-teacher-side-design.md`) takes every page text from it.

For Claude Code. Roy and Claude shaped this on 10 December 2026 in the Project chat. "Decided" lines are Roy's. "Claude's calls" are Claude's, and Roy can change them.

As usual: write your own short design for Roy to approve, then a plan, then build test-first with review. Each part is a draft pull request with a deploy preview for Roy to try. No deploys on lesson days.

## Why

- Roy has only a few of his own lessons left before Christmas 2026. After that, play data comes from other teachers' lessons.
- So a colleague has to be able to run the game without Roy in the room.
- The first users are the other English teachers at Roy's school. They host from their own laptops, on the same network as Roy.
- Roy shares the link with nobody until all three parts are live. So a part may go live with a link that leads to something the next part builds.

## The three parts (suggested pull requests)

1. Getting in: the host link, the welcome, the Create screen, Copy link, the Host a game button, the Practice fix.
2. Trying it alone and reading up: the demo and the "For teachers" page.
3. Calm in the lesson: three small changes to the control panel, the waiting screen and Sudden death.

The mockups are on a design canvas in Roy's claude.ai account: https://claude.ai/artifact/GrPTF8zaQDJQJHj5XZ79ED. If you can't open it, ask Roy for screenshots of three artboards: "Chosen welcome: steps closed at first", "Later visits · Create a room" and "For teachers page". Every text on them is written out below. They use the Workshop theme, Rubik and Lexend, the logo and the bomb from the repo.

## Part 1: Getting in

### The host link

Decided by Roy:

- One shared host link that Roy gives to the teachers he wants. Whoever has it can create rooms.
- The link also opens the phone control (`/control`) and Reconnect, in place of the passcode.
- The stats page stays Roy's. `/stats/` and its Reset still need the host passcode. The link never opens them.

How it should work (Claude's proposal, accepted by Roy):

- A normal link with a secret in the `#` part, so the secret isn't sent in the page request.
- The secret leaves the address bar as soon as the page opens, so it never shows on a projector.
- The browser remembers the computer after the first visit, as "Remember me" does today. There is no tick box: the colleagues use their own laptops. "Forget this computer" stays.
- It is a different secret from `HOST_PASSCODE`. A leaked link never gives away the passcode.
- If the link leaks, Roy changes the secret in the Netlify settings and redeploys in the evening. Every teacher then needs the new link. Roy's own passcode-remembered computers should not be signed out by that.
- A valid link secret is never blocked by the wrong-passcode limiter, like a host key today.
- `CLAUDE.md` and `README.md` need wording for the link.

### The welcome (first visit with the link)

Decided by Roy:

- The link opens a welcome on the first visit, not the Create screen. A colleague opens it at home first, and today's page says "Open this page on the screen the class can see".
- Three choices, in this order from top to bottom: Create a room, How a lesson works, Try the demo.
- Only Create a room is a button, the yellow one the site already has. The other two are underlined links, each with one line of explanation.
- A green tick to the left of "You're in".
- "How a lesson works" opens in place and shows four steps. It starts closed. The control says "Show steps" and "Hide steps".
- A "More for teachers" link to the "For teachers" page.
- No icons to the left of the choices and no "Start here" label. Roy: they "look very typical AI". The page should look clean, accessible and not generic.
- "Try the demo" is on the welcome from part 1, as in the finished product, although the demo comes in part 2.

The page:

- Left side, as on today's `/host`: the logo, the example bomb (CONTAINS OR) and the word tiles, with the line "A word game for English lessons. Students play on their laptops, and you run it from the big screen."
- The card on the right:
  - the "For teachers" tag, as on the live host page;
  - a green tick and the heading "You're in";
  - "This computer can now host Wordfire. Next time there is nothing to type.";
  - the button Create a room, with "When your class can see the screen." under it. It leads to the Create screen;
  - How a lesson works, with "Four steps, one minute to read." while closed, and "Show steps" / "Hide steps" at the right;
  - Try the demo, with "Play a round with computer players.";
  - a footer under a thin line: "Open your host link once on every computer you teach from.", then the links "More for teachers: settings and what is stored" and "Forget this computer".
- The four steps:
  1. Create a room on the screen the class can see.
  2. Students go to wordfire.netlify.app and type the code.
  3. Click the bomb to start.
  4. Short on time? Click Sudden death.

Claude's calls:

- The step numbers are in the spark colour, and the site address and "Sudden death" are in a stronger weight.
- No hover effects. The button presses down on a click, and keyboard focus shows as on the rest of the site.
- All the wording, apart from the names of the three choices.
- Step 4 names Sudden death, which Everyone at once doesn't have. Check the wording against that.

### The Create screen (later visits)

Decided by Roy:

- Mode and setup are chosen on the Create screen (29 November): Classic, Random or Everyone at once; Gentle, Normal or Fast; plus the Practice room tick box.
- A new room remembers the computer's last mode, setup and theme (10 December). This replaces "a new room starts fresh" from 29 November. They now show on the Create screen before the room exists, so nothing carries over unnoticed. A computer that has never hosted starts on Classic and Normal.
- The Practice room tick is never remembered (10 December). Today the computer remembers it, so a colleague who ticks it once would have every later lesson left out of the counts, and the projector never says so. Games with fewer than 4 players are never counted anyway.
- One line under Setup says where the rest is: "Lives, timer and more are under More settings on the next screen."

The page as drawn: the same left side as today, with "Open this page on the screen the class can see." The card has the "For teachers" tag, "Welcome back", Mode (three choices) with one line under it, Setup (three choices) with its line, the line about More settings, the Practice room tick box, Create a room, and quiet links to "Try the demo", "How a lesson works" and "Forget this computer".

Claude's calls:

- The line under Mode: "The bomb goes round the circle, one student at a time." (Classic), "Like Classic, but nobody knows who is next." (Random), "Everyone answers the same letters each round." (Everyone at once).
- The line under Setup is today's setup line, such as "Mixed letters · 2 lives · 10–30 s".
- Mode and Setup stay in the corner of the waiting screen too, since Play again returns there.
- Settings changed by hand ("Custom") are still not remembered.
- Roy's own computers, remembered with the passcode, get the same Create screen. Only a first visit with the link shows the welcome.
- A computer that isn't remembered and opens `/host` without the link sees "Open your host link on this computer", with the passcode box behind a quiet link for Roy.

### Copy link

Decided by Roy (29 November): a Copy link button next to the room code, on the waiting screen and in the control panel. It copies the join link for that room (`/?code=ABCD`, which already works). No permanent link per teacher or class.

Claude's call: if the browser won't copy, show the link in a small box, as Copy words does.

### "Host a game" on the front page

Decided by Roy (10 December): on a computer that is remembered, the students' front page (`/`) shows a Host a game button. Students never see it. A teacher who types wordfire.netlify.app next time then has a way in.

### Notes from the code

- `public/app/host-memory.js` keeps the host key, the last mode, setup and theme, and the Practice tick (`PRACTICE_STORE`, read in `host-page.js`). The Practice part goes.
- Today the room is created first and the remembered choices are sent as a settings command (`choicesMessage`). With the choices on the Create screen, they can go with the create message.
- `src/server/passcode.ts` has the passcode, the host key (signed with a secret derived from `HOST_PASSCODE`, valid a year) and the limiter. The link needs its own secret and a key that opens create, reconnect and control, but not the stats page.
- `public/control.html` and `control-page.js` ask for the room code and the passcode. A phone that has opened the link asks only for the room code.
- `public/index.html` has no teacher entrance today.
- A known small issue: a Mode or Setup click on the waiting screen can be lost while students join (`docs/improvements.md`). Choosing on the Create screen makes it rarer.

## Part 2: The demo and the "For teachers" page

### The demo

Decided by Roy:

- Try a demo: a room with computer players, so a teacher can see the game alone first (29 November).
- What it shows (10 December): a room with about 8 computer players, plus a Join as a student button, so the teacher plays a round the way a student would.
- A demo room is always a practice room. It is never counted.

Claude's calls:

- The demo opens the normal projector screen, so the teacher can also try the game bar: Pause, Skip letters, Sudden death, End game.
- "Join as a student" opens the room's join link in a new window.
- A demo room closes by itself after a few idle minutes, and one computer has one demo room at a time. Demo rooms count towards the 20 rooms.
- The computer players run in the teacher's browser, as on the bot page.

Notes from the code: `public/bots/` has computer players that play like students (`bot-brain.js`). It asks for the host passcode today and is deleted from the live build on purpose (`netlify.toml`). The demo needs a host key from the link in place of the passcode, and has to work on the live site.

### The "For teachers" page

Decided by Roy:

- A "For teachers" page (29 November): how a lesson works, what the game stores, and the connection test.
- The content and layout of the mockup (approved 10 December), with the texts below.
- A "Tell Roy" form that stores what teachers write and emails it to Roy, with the line "Please don't write student names" (10 December).
- The credit line: "Wordfire is made by Roy, an English teacher in Norway, with help from Claude, an AI assistant. It runs on Netlify, and the code is public on GitHub."
- How long Everyone at once takes: "It varies depending on student skill."

Claude's calls:

- The address is `/teachers`, and the page is open to anyone with no host link. It gives nobody the power to create rooms, and a head teacher or IT can read what is stored.
- English only for now. A Norwegian paragraph on what is stored can come when another school gets the link.
- The page must read well on a phone, because a teacher with a problem reads it there while the projector shows the game.
- The word-list and emoji credits move from the waiting screen to this page.
- The simplest way to get the form to Roy is probably Netlify Forms. Check that it works on this project. Nothing a teacher writes is ever shown publicly.

The layout: one long page on the stage, with no cards. The logo at the top left and "Back to the host page" at the top right. Then the heading, and five parts under each other. On a wide screen each part has its name on the left and its content on the right; on a phone they stack. Some content is always visible. The rest folds open with "Show" and "Hide", like the steps on the welcome, with a one-line summary while closed.

The texts:

**Top**

- Heading: "For teachers"
- "Everything you need to run Wordfire in a lesson. Students never need this page."
- "Something wrong in a lesson right now? Go to the quick fixes" (a link in the spark colour that jumps to the second part)

**Part: Before your first lesson**

- Which mode for my class (always visible, a table with four columns: Mode, How it plays, Good for, A game takes):
  - Classic · The bomb goes round the circle, one student at a time. · Half a class, up to about 15. · About 15 minutes with 12 to 15 students.
  - Random · Like Classic, but nobody knows who is next. · Half a class. Everyone stays alert. · About the same as Classic.
  - Everyone at once · Everyone answers the same letters each round. · A full class, up to 32. · It varies depending on student skill.
  - Under the table: "A full class in Classic takes 20 to 25 minutes. If the lesson is nearly over, Sudden death ends the game in a few minutes. For a new or weaker class, pick Gentle: easier letters, 3 lives and more time."
- What to say to the class (always visible, in a panel, with a button "Copy the text" that turns to "Copied"): "We're playing Wordfire. The bomb shows some letters, like ING. Type an English word with those letters in it, like sing or morning, and press Enter before the bomb goes off. If it goes off on your turn, you lose a heart. Lose them all and you become a ghost. Keep typing: three right answers in a row bring you back. A word can only be used once. Made a typo? Press Esc and try again."
- A two-minute checklist (folds; "Three things to do before the class comes in."): 1. Open your host link on the computer you teach from. 2. Try the demo, and play one round as a student. 3. Pick a mode from the table above.
- What the students see (folds; "Four pictures of the laptop screens."): the join page, picking an emoji, your turn, playing as a ghost. `npm run screenshots` already makes these.
- The settings (folds; "Gentle, Normal and Fast, and what is under More settings."): "Gentle: mostly easy letters, 3 lives, 15 to 40 seconds a turn. Normal: mixed letters, 2 lives, 10 to 30 seconds. Fast: mixed letters, 2 lives, 6 to 20 seconds. More settings has the rest: difficulty, the timer, lives, bonus letters, what knocked-out students do, live typing and the colours."

**Part: If something goes wrong** (six quick fixes, always visible)

- Students can't get in. Check the address (no /host at the end) and the code. If several are stuck, run the network check further down on a student laptop.
- The projector tab closed. Open the host page again and click Reconnect to a running room. The code is still on the students' screens, and the game carries on.
- It says the room has closed. A room closes after 30 minutes with nothing happening, or when the game is updated. Create a new room and give the class the new code.
- A rude name. Open More settings, then click Rename or Kick beside the name. After a kick, click Lock room so they can't come straight back.
- A student dropped off. They come back as the same player when their page reloads. In Classic and Random the bomb waits 5 seconds, then moves on and they lose a heart.
- The lesson is nearly over. Click Sudden death (Classic and Random). It takes about 3 minutes with 15 students still in, and 6 to 8 with 25.
- Control the game from your phone (folds; "Pause, skip and kick without walking to the computer."): "Open your host link once on your phone. After that, go to wordfire.netlify.app/control and type the room code."

**Part: After a game**

- Use the words you played (folds; "Copy the word wall into a worksheet or Quizlet."): "After a game the big screen shows Words we played: every word the class saw, in alphabetical order, with no names. Copy words in the control panel copies them, one per line." Then three tasks: "Pick five words and write a sentence with each." "Sort the words into nouns, verbs and adjectives." "Find the longest word and explain it to a partner."
- Keeping weaker students in (folds; "Gentle, ghosts and comebacks."): "Gentle gives easier letters, 3 lives and more time. Students who are knocked out play on as ghosts, and three right answers in a row bring them back." Roy may add his own tips from his lessons later. Until then the part has only these facts.

**Part: For your school**

- What Wordfire stores (always visible): "No accounts and no logins. Students type a name, and it is gone when the room closes." "Wordfire keeps anonymous counts of answers and refused words to improve the letters. Never who typed what, in which room or when. A word only shows in the counts after it has been typed in at least 3 different rooms. Practice rooms and games with fewer than 4 players are never counted." Add a sentence about the Tell Roy form (see the privacy wording below).
- Check your school network (always visible): "Use a school laptop on the school network, with a student account if you can." A button "Run the check". The result shows in place, with a green tick: "This network can run Wordfire. 4 of 4 checks passed." and a link "Test a whole lesson (up to 50 minutes)". A failed check needs its own plain text. The checks are the ones `/check/` has today.
- Which words count (folds; "What is accepted, and what is blocked."): "British and American spellings both count. So do countries, nationalities and languages, well-known cities, holidays, and brands and apps. First names don't count. Rude words in English and Norwegian are blocked, as answers and as names."
- Who made it, and credits (folds; "A teacher's project. The code is public."): the credit line above, then "Word lists: New General Service List (Browne, Culligan and Phillips, CC BY-SA 4.0), SCOWL/ESDB (Kevin Atkinson), CEFR-J Wordlist Version 1.5 (Yukio Tono, Tokyo University of Foreign Studies). Emoji: Twemoji (CC BY 4.0)."

**Part: Tell Roy**

- "Roy reads everything. A word that was refused but should count goes straight onto his list. Please don't write student names."
- Three fields: "A word that should count", "Anything else" (a bigger box), "Your name or school (if you like)". A button "Send to Roy". After sending, the page says it was sent.

### The privacy wording

The rule in `CLAUDE.md` and "What Wordfire counts" in the README say the game stores only anonymous counts. The form adds a new kind of stored data. Roy agreed on 10 December to add a line about it. Propose the exact wording in your design for him to approve, along these lines: "Messages a teacher sends with the Tell Roy form are stored and emailed to Roy. The form asks teachers not to write student names."

## Part 3: Calm in the lesson

Decided by Roy (10 December): all three go in the build.

1. Players first in the control panel while a game runs. Today a phone shows the buttons, then a full screen of locked settings and the theme, and only then the players, where Rename and Kick are. During a game the players come straight after the buttons, and the settings fold away. Before a game the settings can stay first.
2. Click a name on the waiting screen to rename or remove it. Silly names are the most common fix, and today it goes through ⚙ More settings. Only the host's page has this. It shows nothing private.
3. A time hint on Sudden death's second click. Next to "Sudden death now?" the button says roughly how long it will take, from how many students are still in. Measured with computer players, three games each: 2 min 47 s to 3 min 36 s with 15 players, and 5 min 53 s to 7 min 50 s with 25.

Claude's calls:

- The hint is a rough range, such as "about 3 min" or "6–8 min", worked out from the measured numbers.
- Removing a student from the waiting screen is a kick, with the same two clicks as today.
- Each waiting-screen view redraws the projector, which is why a click can be lost there today. A click on a name must not be lost the same way.

Notes from the code: `public/app/render-control.js` and `panel-page.js` (the control panel), `render-projector.js` (the waiting screen, `lobby()`), `host-bar.js` (`suddenDeathButton`).

## Rules that stay

- Privacy as in `CLAUDE.md`, with the one new line for the form.
- The projector and the ⚙ overlay never show scores, ghost points, tokens, the passcode or the link's secret.
- Demo rooms, practice rooms, Everyone at once and games with fewer than 4 players are never counted.
- Design work never changes game logic. Colours come from the theme.
- No deploys on lesson days. With colleagues playing, check `/api/health` first: `"rooms":0` means nobody is playing.

## Not in this handover

Saved as undecided proposals in `teacher-side.md`: a time estimate next to "25 joined", "Back to room" in one click, a new name for "⚙ More settings" in the game bar, Copy words on the results bar, hiding the zero columns before a game, the practice lap, the wrong-code limiter and Close room.
