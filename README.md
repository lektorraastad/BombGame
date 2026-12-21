# Wordfire

A classroom word game for ESL students, inspired by BombParty. You show the game on the projector, and students play on their own laptops. Each turn there is a group of letters, such as **ING**, and players have to type a real English word that contains those letters before the bomb goes off.

The site has five pages:

- **`/`**, the join page, where students type the room code and their name. It shows a small example of how to play next to the form.
- **`/host`**, the projector screen, for you.
- **`/control`**, the control panel, for a second window on your laptop or for your phone.
- **`/check/`**, the connection test for the school network.
- **`/teachers`**, the "For teachers" page for colleagues: which mode to pick, what to say to the class, what to do if something goes wrong, a check of the school network, and a form to tell you about problems.

**The address.** The game lives at **https://wordfire.no** (since 15 December 2026). The old address, wordfire.netlify.app, still works and does not forward to it: it's a spare in case a school's filter blocks wordfire.no.

A computer remembers some things for each address separately: the key from the host link or **Remember me**, the last mode and setup, and **Back to room**. So on wordfire.no every computer starts fresh once: open the host link there (or type the passcode with **Remember me** ticked).

Steps 1–4 are done once. After that, go straight to [Running a lesson](#running-a-lesson).

## Step 1: Put the files on GitHub

1. Sign in at [github.com](https://github.com) and click **New** (the green button) to create a repository.
2. Name it `bomb-game`. Leave everything else as it is and click **Create repository**.
3. On the new page, click the link **uploading an existing file**.
4. Unzip the folder you got from Claude. Open it so you can see the files and folders inside (`public`, `netlify`, `src`, `data`, `scripts`, `tests`, `docs`, `package.json` and so on).
5. GitHub takes at most 100 files per upload, and the game has about 115, so upload in two batches:
   - **First batch:** select only the `docs` and `tests` folders, drag them into the GitHub page, and click **Commit changes**.
   - **Second batch:** click **Add file → Upload files**, select everything else (`public`, `netlify`, `src`, `data`, `scripts`, `package.json`, `netlify.toml`, `tsconfig.json` and `README.md`), drag them in, and click **Commit changes**.
   - Drag the *contents* of the folder, not the folder itself.
   - Check that the folders came along. After the second batch you should see `public/`, `netlify/`, `src/`, `data/`, `docs/` and `tests/` in the list.
   - If you'd rather not split it up, the free [GitHub Desktop](https://desktop.github.com) app has no file limit.

### Updating your existing repository

If you already put an earlier version on GitHub, you don't need a new repository:

1. Open your `bomb-game` repository and upload the new files the same way, in the same two batches. Files with the same name are replaced.
2. The connection test has moved to `public/check/`, so clean up the old copy. Open the `public` folder on GitHub:
   - If `check-page.js` or `check-client.js` are there *directly* in `public/` (not inside `check/`), delete them: open the file, click the **…** menu (or the bin icon), choose **Delete file**, and click **Commit changes**.
   - The old `public/index.html` was the connection test. The new `public/index.html` is the students' start page and replaces it when you upload. After the deploy, open your site address: you should see boxes for the room code and a name. If you still see the connection test, delete `public/index.html` on GitHub the same way, then upload the new `public/index.html` from Claude's folder again.
3. Netlify deploys the new version by itself. Wait for **Published** before the lesson.

## Step 2: Connect Netlify

1. Sign in at [app.netlify.com](https://app.netlify.com).
2. Click **Add new project**, then **Import an existing project**, then **GitHub**, and pick `bomb-game`.
3. Don't change any settings, because the file `netlify.toml` already contains them. Click **Deploy**.
4. Wait until the deploy says **Published** (about 1–2 minutes). The site address looks like `https://something.netlify.app`. You can change the name under **Project configuration → Change project name**.

**If the deploy fails:** open the failed deploy, scroll to the bottom of the log, copy the last 30 or so lines, and paste them into the chat with Claude.

## Step 3: Set the host passcode (`HOST_PASSCODE`)

The host passcode stops students from creating rooms or taking over the control panel. The game won't start a room until you set it.

1. In Netlify, open your project and go to **Project configuration → Environment variables**.
2. Click **Add a variable** (choose **Add a single variable** if it asks).
3. For **Key**, type `HOST_PASSCODE` exactly like that, in capital letters.
4. For **Value**, type your passcode.
5. Under **Scopes**, make sure **Functions** is included. "All scopes" is fine.
6. Save the variable (the button is called something like **Create variable**).
7. Redeploy, because the game only reads the passcode when it starts: go to **Deploys**, click **Trigger deploy**, and pick the plain deploy option (**Deploy project** or **Deploy site**). Wait for **Published**.

**Pick a long passcode, more than a single word.** Four or five ordinary words with spaces between them are easy for you to type and very hard to guess. Don't use a name, a class name or a single word. The game blocks anyone who guesses wrong too many times, but it only slows guessing down. A short passcode can still be guessed by a student with time and patience.

Keep the passcode to yourself. The passcode box shows dots, but avoid typing it while students can see your keyboard. To change it later, edit the variable in the same place and redeploy.

On `/host` the passcode box is behind the link **I have the host passcode**, because colleagues use the host link instead (see [Sharing Wordfire with colleagues](#sharing-wordfire-with-colleagues-the-host-link)).

**Changing the passcode signs out every computer remembered with the passcode** (see "Remember me" under [Running a lesson](#running-a-lesson)). Use this if a computer you ticked "Remember me" on is lost, or a colleague no longer hosts: change `HOST_PASSCODE` as above, click **Trigger deploy**, and every one of those computers has to type the new passcode once. Colleagues' computers (opened with the host link) are not signed out by this.

## Sharing Wordfire with colleagues (the host link)

Other teachers can host a game without the passcode. They get one **host link**, open it once on their own computer, and from then on that computer can create rooms. You decide the secret in the link, and you can change it any time.

**Set it up (once).**
1. In Netlify, open your project and go to **Project configuration → Environment variables**.
2. Click **Add a variable**, then **Add a single variable**.
3. For **Key**, type `HOST_LINK_SECRET` exactly like that, in capital letters.
4. Tick **Contains secret values**. Netlify then chooses the scopes itself (Builds, Functions and Runtime) and asks for a value per deploy context.
5. Make up four words and a number with dashes between them, for example `maple-river-stone-42`. It must be **at least 16 characters**. A shorter one is ignored and the link stays off. Type the same value in **Production** and **Deploy Previews** (and **Branch deploys** if it is there). Leave **Local development** empty: that one is shown in plain text.
6. Save the variable, then start a new deploy: **Deploys → Trigger deploy → Deploy project**. Wait for **Published**. (Do this after school: a deploy ends every game.)
7. Check it: open `https://wordfire.no/api/health`. It should now say `"hostLink":"on"`. The secret itself is never shown there.

**The link** is your site address, then `/host#`, then the secret. For example `https://wordfire.no/host#maple-river-stone-42`. Send it to your colleagues by email or in a private message, not on a screen the class can see.

**What a teacher sees.** The page opens on a welcome ("You're in"). It says "Opening your host link…" for a moment. The secret disappears from the address bar at once, and the computer keeps a key instead, so next time the teacher can just open `wordfire.no/host`. The welcome has **Create a room**, **How a lesson works** (four steps) and **Try the demo** (a game with computer players, to practise alone). Every colleague must open the link once on each computer they teach from. A teacher's computer can create rooms and run the control panel. It cannot open the counts page (`/stats/`) or reset the counts: that stays with your passcode.

**If the link leaks, or a colleague leaves:** change the value of `HOST_LINK_SECRET` in the same place in Netlify and trigger a deploy. Every colleague's computer is signed out and needs the new link. **Your own computers that use the passcode are not signed out**, and changing `HOST_PASSCODE` does not sign out the teachers.

**Tell Roy (the form on `/teachers`).** To get the messages by email, switch on Netlify Forms once:
1. In Netlify, open your project and click **Forms** in the menu on the left.
2. Click **Enable form detection** (if you see it), then start a new deploy.
3. Open **Forms → Form notifications → Add notification → Email notification**, choose the form **tell-roy** and type your email address.
4. Open `/teachers` on your site, send a test message at the bottom, and check that it arrives.

## Step 4: Check the deploy

Open your site address with `/api/health` at the end, for example `https://wordfire.no/api/health`. You should see a short line of text that starts with `{"ok":true` and lists the word counts, something like this:

```
{"ok":true,"words":{"dictionary":143007,"known":8510,"blockedWords":499,"blockedNames":312},"rooms":0,"startedAt":…}
```

The exact numbers can change if you edit the word lists. If it says `"ok":false` instead, the word lists didn't load. See [Troubleshooting](#troubleshooting).

Then try the game once yourself: open `/host` in one tab and `/` in two other tabs, and join as two players. Each tab counts as a separate player.

## Running a lesson

1. **Open `/host`** on the laptop connected to the projector, for example `https://wordfire.no/host`. On the front page (`/`) there is also a quiet **Host a game** button: in the top right corner on a laptop and at the very bottom on a phone. It shows only on a computer that can host.
   - **A colleague's first time:** open the host link once (see [Sharing Wordfire with colleagues](#sharing-wordfire-with-colleagues-the-host-link)). The page says "You're in" and the computer is remembered.
   - **A computer that isn't remembered** says "Open your host link on this computer". Click **I have the host passcode** if you are using the passcode, or **Join as a player** to leave.
2. **Click Create a room.** On a computer that can host, the Create screen has **Mode** (Classic, Random, Groups, Everyone at once) and **Setup** (Gentle, Normal, Fast), each with one line saying what it means. They start on the last choice made on that computer, or on Classic and Normal. Nothing is made until you click **Create a room**. Under the button are four quiet links: **Try the demo**, **How a lesson works**, **Reconnect to a running room** and **Forget this computer**.
   - **Remember me on this computer** (on the passcode box, after **I have the host passcode**): tick it before you click **Create a room**, and next time the page says "Welcome back" and you just click **Create a room**, with no passcode. **Only tick it on your own computer**, never on a shared one or one students use. The passcode itself is never saved; the computer keeps a key instead.
   - **Practice room (not counted):** tick this box before you click **Create a room** when you are only testing, trying a setting or showing the game to someone. A practice room is never counted. The control window says "Practice room: not counted" in the lobby, and the projector shows nothing. **The box is never remembered:** it is empty every time, so a real lesson is never left out of the counts by mistake.
   - **Forget this computer** makes it ask for the host link or the passcode again.
   - To sign out every computer that uses the passcode, change the passcode in Netlify (see [Step 3](#step-3-set-the-host-passcode-host_passcode)). To sign out every colleague's computer, change the host link's secret (see [Sharing Wordfire with colleagues](#sharing-wordfire-with-colleagues-the-host-link)).
   - **Try the demo** makes a practice room and 8 computer players ("Bot …") join from your own browser tab. A strip at the top says "Demo with computer players. Nothing is counted." It has **Join as a student** (opens the student page in a new window, so you can play too) and **Leave the demo**. A demo always uses Classic and Normal and never changes your remembered choices. **Keep the tab open:** the computer players live in it, so if you refresh or close it the demo ends. A demo that nobody touches for 5 minutes closes by itself.
3. **Put the code on the projector.** The screen shows the site address and a four-letter room code in big letters, and each name appears round the bomb, with its emoji, as a student joins. **Copy link** (in the bottom-right corner, between the number of students and **⚙ More settings**; hidden while the Control panel is open, which has its own) copies a link that fills in the room code for a student, so you can paste it into a chat or a lesson page. It says "Copied" for 2 seconds. If your browser won't copy, the link appears in a small box: click in it and press Ctrl+A, then Ctrl+C.
   - **A silly name?** Click the name on the projector. A small box opens with the name in a text box and three buttons: **Save** (or press Enter) renames, **Remove** (click it, then **Really remove?** within 3 seconds) removes the student, and **Close** (or Esc) shuts it. A name the game doesn't allow says "That name isn't allowed." The box shows nothing but the name.
4. **Students go to the site** (the address without `/host`), type the code and their name, and click **Join the game**. Then they see their emoji page: their own emoji, name and the emoji's English word on the left, and all 60 emoji in a circle round the bomb on the right. Each student gets an emoji to start with and can tap another one, or click **Surprise me**, while they wait for the game to start. An emoji someone else has is greyed out.
5. **Choose the game in the bottom-left corner of the projector screen:** under **Mode**, click **Classic**, **Random**, **Groups** or **Everyone at once**; under **Setup**, click **Gentle**, **Normal** or **Fast**. The line under Setup says what it means, for example "Mostly easy letters · 3 lives · 15–40 s". The computer remembers your mode, setup and theme, and the next room you create on it starts with them.
6. **Click the bomb to start.** The bomb in the middle says "CLICK TO START" once two students have joined (before that it says "NEEDS 2 PLAYERS", or "NEEDS 1 MORE" with one student, and does nothing). In **Groups** it needs 12: "NEEDS 12 PLAYERS", or for example "NEEDS 3 MORE". You can also press Tab until the bomb is highlighted and press Enter.
   - **A tip to tell the students:** if a word is refused on their turn (a typo, say), it comes back in the box so they can fix it. **Esc** empties the box in one go (the screen says "Esc to clear"). The box also empties by itself when new letters come.
7. **During the game, move the mouse to show the game bar** at the bottom of the screen: **Pause** (then **Resume**), **Skip letters**, **Sudden death** (Classic and Random; in Groups, **Start the final now** until the final starts, then **Sudden death**), **End game**, **⚙ More settings** and **Sound**. The bar hides 2 seconds after the mouse stops, so the class only sees the game (it stays while the game is paused). On a computer's first game, a quiet line "Move the mouse for controls" shows once where the bar was, until the mouse moves or for 6 seconds, and never again on that computer. **End game** asks "Really end?": click it a second time to end the game. After the game the bar is at the top of the screen, with **Play again**, **Show words** and **Copy words**.
8. **Running out of time? Click Sudden death.** It asks "Sudden death now?" with a rough time, for example "Sudden death now? About 3 min", so you can see whether it fits what is left of the lesson. Click it a second time to start. Everyone still in drops to one heart, the fuses get short (4 to 8 seconds, hidden), the letters get very easy, and nobody can win a heart back (no bonus hearts, no comebacks). "SUDDEN DEATH" shows under the bomb for 3 seconds, then stays as a tag in the corner. The game is still played to the last student standing, with the winner's finale. It can't be undone, and it lasts until the game ends; **Play again** starts a normal game with your usual settings.
   - **The time in the button** comes from how many students are still in: 2 to 6 about 1 min, 7 to 12 about 2 min, 13 to 16 about 3 min, 17 to 21 4–6 min, 22 to 27 6–8 min and 28 to 32 8–10 min. Only the games with 15 and 25 players were measured, so the others are rough.
   - **When to click it:** with about 4 minutes of the lesson left in a split lesson (15 students), and about 7 minutes with the whole class (25 to 30). Measured with computer players, three games each: sudden death lasted 2 min 47 s to 3 min 36 s with 15 players, and 5 min 53 s to 7 min 50 s with 25. Computer players give up on about one turn in five; a real class may be quicker or slower, so adjust after a lesson or two.
   - **Paused?** The button says "Sudden death on Resume", and sudden death starts when you click **Resume**.
   - It isn't in **Everyone at once**.
   - In **Groups** it is only in the final. Before the final the button is **Start the final now** (it asks "Start the final now?"): the final starts at once with everyone still in.

**More settings and the control panel.** Click **⚙ More settings** (in the bottom-right corner before a game, or in the bar) to open the control panel on top of the projector screen. The class can see it, so it doesn't show scores or ghost points. Close it with **Close** or the Esc key.
- **Open in its own window** (at the top of the panel) opens the control panel in a separate window. Drag it to your own laptop screen if the projector shows a second screen and not a copy of yours. It shows only the buttons you can use right now.
- **While a game runs**, the panel shows the buttons, then the status, then **the players**, then the settings folded shut under "Settings (locked during a game)". Players come first because that is what you need in a lesson (Rename and Kick). In the lobby and on the results the order is as before. The Sudden death button has the same time hint as the game bar.
- **On your phone**, go to the site address with `/control` at the end, then type the room code (a computer that can host needs no passcode). A teacher can also open the host link on the phone, or `/control#<secret>`, and the phone is remembered. "Remember me on this device" works as on `/host` when you use the passcode. On the panel, **Copy link** sits next to "Room ABCD".

**Gentle, Normal or Fast.** You choose these in the projector's corner, or in the control panel under **Settings**:

1. Next to **Mode**, choose **Classic**, **Random**, **Groups** or **Everyone at once**.
2. Click **Gentle**, **Normal** or **Fast**. The button you clicked stays highlighted, and the line under the buttons says, for example, "Using: Gentle".
   - **Gentle:** easy letters, 3 lives and more time. Good for a new or weaker class.
   - **Normal:** what every new room starts with.
   - **Fast:** the same letters as Normal, with less time.
3. That's all. Everything else is under **More settings**: click it to open the list. If you change one of those settings by hand, the line says "Using: Custom". Click a setup button again to go back to it.

A setup never changes the mode or the theme. Switching mode keeps the setup (Gentle, Normal or Fast). If you changed settings by hand ("Custom"), switching mode goes back to Normal's timing for the new mode. A new room starts with the mode, setup and theme you used last on that computer. Settings you changed by hand are not remembered: after a Custom game, the next room starts with the last Gentle, Normal or Fast (a computer that has never hosted starts on Classic and Normal).

**Random order.** **Random** plays like Classic (same lives, timer and settings), but the bomb doesn't go round the circle. Each lap everyone gets one turn in a shuffled order, and nobody is on twice in a row. A student who comes back from being a ghost joins the rest of the lap. To switch it on, click **⚙ More settings**, then tick **You're next!** (it's off to start with). When it is on, the next student's own laptop says "You're next!" during the turn before theirs, so they can get ready. The projector and the control panel never show who is next.

**Groups.** For a full class who want the feeling of the bomb going round. It needs at least 12 students. When you click the bomb, the class is split at random into 2 to 4 circles, each with its own bomb, its own letters and its own list of used words. Each circle plays like Classic. The line under Setup says what will happen, for example "3 groups · final at 8", and the top of the projector says, for example, "20 still in. The final starts at 8." A game takes about 9 minutes with 25 students (about 7 with 15, and about 21 in Classic with 25), and a student's turn comes round about every 25 seconds (measured with computer players on Normal, see `docs/groups/measured.md`).
- **The final** starts by itself when 8 students are still in, in total (or a third of the class, if that is fewer: 4 with 12 students). Every bomb stops at once. For about 4 seconds the projector and every laptop show "THE FINAL" and the finalists' names, with a bell. Then the finalists play one circle, in a new order, with new letters and a clean list of used words. In the final there are no comebacks. "THE FINAL" stays as a tag in the corner.
- **Start the final now** (on the game bar and in the control panel, until the final) starts the final at once with everyone still in. In the final the button is **Sudden death**, which works as in Classic.
- **The control panel** lists the players by group while the circles play.
- **During the circles** the projector shows every circle, with no live typing and no example words. Each laptop shows only its own circle, with live typing and example words from that circle.
- **Ghosts** answer their own circle's letters. A ghost can only come back into its own circle, and only while that circle has at least 3 still in. A student whose circle is down to just them is through to the final (their seat says "Through to the final"). They, and the ghosts of their circle, watch another circle and can answer there for points (ghosts for ghost points).
- **Under ⚙ More settings:** **Groups** (Auto, 2, 3 or 4; Auto is 2 circles up to 19 students, 3 up to 27, 4 above, and every circle has at least 5, so a number that would give smaller circles is lowered, and the line under Setup says so), **Final hearts** (One each, or Keep their hearts) and **Order** (Round the circle, or Random, which works like the Random mode in each circle and in the final, **You're next!** included). Gentle, Normal and Fast work as in Classic.

**If a student goes offline.** In Classic, Random and Groups, if the bomb reaches a student who has dropped off (a closed page, a refresh, or lost wifi), or the student on turn drops off, the game waits 5 seconds. If they are back in time they play on. If not, they lose a heart and the bomb moves on with new letters and a fresh fuse; on their last heart they are knocked out. There is no explosion. The wait stops while the game is paused. If every student still in is offline, nobody is skipped. You don't need to **Kick** a student who has just dropped off. In Groups each circle waits on its own. Everyone at once works as before.

In the control panel you can:

- **Change the settings** before a game: the mode (**Classic**, where the bomb is passed around the circle, **Random**, where it is passed in a mixed-up order, **Groups**, where the class plays in 2 to 4 circles and then a final, or **Everyone at once**), the setup, and under **More settings** the difficulty, the timer, the number of lives, and what knocked-out players do. Settings are locked while a game is running, except the **Theme** (the colours for every screen), which you can change at any time.
- **Difficulty** decides how hard the letters are:
  - **Easy:** only letters that lots of everyday words contain.
  - **Normal** (the default): mostly easy letters, with a slightly harder one about every fifth turn.
  - **Rising:** starts with the easiest letters and gets harder each time the bomb has gone round the class, until it reaches Normal.
  - **Hard:** any letters at all, including very hard ones like "sts".
- **When knocked out** decides what a student does after losing their last heart:
  - **Play as a ghost** (the default, and what Gentle, Normal and Fast use): the laptop shows "You're out!", and the student clicks (or presses Enter) to keep playing as a ghost. Ghosts keep answering for ghost points, which only they see, and with **Comebacks** on, a ghost who answers 3 prompts in a row comes back with one heart.
  - **Just watch**: the laptop says "You're out! Watch the rest of the game. You'll be back in the next one." The student can't answer until the next game.
- **On the laptops**, each student's hearts sit inside their text box. A lost heart breaks there, and on the last heart the box gets a red edge with "Last heart!" above it.
- **Minimum turn time** (Classic, hidden fuse) is 8 seconds: after a correct word, the next player always has at least this long.
- **Live typing** is on by default: in Classic and Random, everyone can watch the current player's letters appear on the projector and on the laptops (rude words show as stars). In Groups, each laptop shows its own circle's typing and the projector shows none, until the final, which works as in Classic. To switch it off, untick **Live typing** in the settings.
- **Sparks:** when a waiting student answers silently, their seat gives a small spark on the projector and on every laptop. A ghost's answer gets a fainter spark. The words are never shown, and there's no sound.
- **Start**, **Pause** and **Resume**, **Skip** a prompt nobody can answer, **Sudden death** (click it, then **Sudden death now?**), and **End** the game early (click **End game**, then **Really end?**).
- **Play again** after a game. The same players stay in the room.
- **Lock** the room so nobody new can join.
- **Rename** a player with an unsuitable nickname, or **Kick** a player (click **Kick**, then **Really kick?**). A kicked student can't join that room again from the same browser, even in a new tab. A determined student could still get back in from a private window as a new player, so if you kick someone, **Lock** the room straight after.

**At the end of a game**, the projector shows two screens:

1. **The top three and the awards**, for about 20 seconds:
   - The class's circle stays on the screen. A lit fuse burns once round the seats, starting and ending at the winner's seat, so the winner is always revealed last. It takes about 5 seconds.
   - As the flame passes, third place and then second place light up with a 1, 2 or 3 tile and walk to the middle, where their names pop in as letter tiles. Everyone else fades.
   - At the end of the lap the bomb disappears, the winner walks into the middle and their name pops in, with a burst of letter tiles.
   - Then the award cards come in below: Longest word, Rarest word, Most words, and Comeback or Best ghost when one happened.
   - The places are only 1, 2 and 3: never points or scores, and nobody is ever shown in last place. When two students go out at the same moment they share a place.
   - The sound: a fizzing fuse while it burns, a tubular bell for third and second place, a short glockenspiel tune made from the winner's name, a chord of bells, and a card sound as each award card comes in. The Sound button (Normal, Quiet, Off) works as always, and the laptops stay silent.
   - If the projector page is reloaded during the fuse, it shows the end (the top three and the cards) straight away, without sound.
   - If you end the game early with **End**, there's no winner and no fuse: the screen says "No winner this time", with the cards, for about 10 seconds.
2. **Words we played**: every word the class saw during the game, each once, in alphabetical order, with no names. Words students typed silently or as ghosts are never shown.

In the game bar at the top of the projector, or in the control panel (overlay, control window or phone):

- **Show words** moves the projector to "Words we played" straight away, even in the middle of the fuse.
- **Copy words** (on the bar at the top of the big screen and in the control panel) copies all the words on the wall, one per line. Paste them into a worksheet or Quizlet for a later lesson. The button says "Copied" for a moment. If your browser won't copy, the words appear in a small box: click in it, press Ctrl+A and then Ctrl+C. The words are copied in your browser only, and nothing is saved: once the room closes, they are gone.
- **Click a word to show it big, for a quick class talk** ("What does it mean? Use it in a sentence"). Click anywhere or press Esc to go back. This works on the projector only.
- **Unlock room:** if you locked the room during the game, the control panel's results have **Unlock room**, so late students can join before **Play again**.

Each laptop shows the same fuse and top three in the student's own circle, and beside it the student's private **Your game** card: how many words they played (on their turns, silently and as a ghost), their longest and rarest word, and any award they won. Only that student sees their own card. The laptops no longer show "Your score" at the end of a game.

Click **Play again** when you're ready for the next game.

Sound plays only on the projector. The **Sound** button (in the projector's bottom-right corner before a game, and in the game bar) switches between **Normal**, **Quiet** and **Off**. The projector browser remembers your choice for the next lesson.

The sounds are real recordings (made with ElevenLabs, chosen by Roy in December 2026): the clock, the bang, the chime, the hearts, a bell for each student who joins the lobby, the game start machine and the Sudden death machine. Browsers only play sound after a click on the page, so after reloading the projector, click anywhere once. Two of the sounds are part of the game's timing, on every screen, even with the sound Off:

- **The game starts:** the arrow shows who starts at once, and the first turn (the letters, the fuse and that student's text box) starts 1.3 seconds later, as the start bell rings. The laptops say "Get ready…" until then.
- **Sudden death:** everyone drops to one heart at once, and the next turn starts 1.8 seconds later, as its bell rings.

A lost heart now breaks 0.7 seconds after the bang, and a won-back heart pops in 0.7 seconds after the word that won it, each with its sound.

Things that are fine during a lesson:

- **A student refreshes the page or loses the connection for a moment.** They come back as the same player automatically.
- **A student opens a link with a new room code in an old tab.** The link always wins: they get the join page for the new room, with their name filled in, and click **Join the game**.
- **Your computer has "Remember me".** It always gets in, even if someone has typed lots of wrong passcodes. A typed passcode may have to wait a minute then.
- **You refresh the projector.** The game carries on where it was.
- **The projector tab closes or crashes.** Open `/host` again on the same computer. While the room is still running, the page says "Your room ABCD is still running" and you click **Back to room ABCD**. (It remembers the room for 3 hours at most, never a demo. **Start a new room instead** under the button opens the Create screen.) On another computer, click **Reconnect to a running room** under the button. Type the room code (it's also on the students' screens if you've forgotten it) and the passcode (not needed on a remembered computer), tick **Remember me on this computer** only if it's your own, and click **Reconnect**. The game carries on where it was.
- **A student joins after the game has started.** They see the emoji page, can pick their emoji, and join the next game.

A room closes by itself after 30 minutes with no activity: nobody joining, typing, answering or clicking a button. A page that only reconnects doesn't count, so this happens even if the projector and the control window are both still open. Create a new room if that happens.

**The bonus letters.** Each student sees the bonus letters under their text box. A student who uses every letter in their words on their turns gets an extra heart. A student who already has all their hearts keeps the extra heart saved: the letters stay lit and the laptop says "Extra ❤ saved. You get it after you lose one." After they lose a heart, the laptop says "Extra ❤ coming with your next word on your turn.", and their next accepted word on their turn gives it back. When a bonus heart arrives, it pops in with "+1" next to the student's hearts on the projector and in their text box, with a soft rising note on the projector.

**Don't change or redeploy the site during a lesson.** A deploy restarts the server and ends every game. That includes editing a word list on GitHub, because Netlify then redeploys by itself. Make changes after school.

The game was tested with 32 computer players answering at the same time on one test computer, and the screens updated within 10 milliseconds. That test ran the game and the computer players on the same machine, with no real network in between, so it's a best case and not a measurement of Netlify or the school network. Your first lesson with the class is the real test: watch whether answers show up on the projector straight away.

## What Wordfire counts

Wordfire keeps anonymous counts of answers and refused words to improve the letters. Never who typed what. It doesn't store nicknames or room codes, or the day or time of anything. It also counts how many games are played each week on the whole site. A typed word only shows up on the stats page once it has been typed in at least 3 different rooms.

Messages a teacher sends with the Tell Roy form on `/teachers` are stored by Netlify Forms (with the sender's IP address) and emailed to Roy. The form asks teachers not to write student names, and nothing from it is ever shown on the site.

- **Not counted:** games with fewer than 4 players, anything typed in **Everyone at once** (the game itself still counts in the games per week), practice rooms (see the **Practice room** box under "Running a lesson") and demo rooms (**Try the demo**). Test copies (deploy previews) and your own computer never write to the real counts.
- A game ended early with **End game** still counts its turns, but not its length.
- **Sudden death:** the turns before you clicked it count; nothing typed in sudden death counts, and neither does the game's length.

**The counts page.**
1. Open `https://wordfire.no/stats/`.
2. Type the host passcode and click **Show the counts**. On a computer where you ticked **Remember me** with the passcode, the page says "Welcome back": just click **Show the counts**. A colleague's computer (one opened with the host link) can't open this page: it asks for the passcode, which only you have.
3. You see plain tables: games per week (the last 12 weeks), totals, accepted words by length, game lengths (Classic, Random and Groups apart), the letter groups with the most results, the refused words and the accepted words that aren't on the word list. A word is only listed once it has been typed in at least 3 different rooms, and the page says how many more are waiting.

**Reset counts.** At the bottom of the counts page, click **Reset counts…**, type the host passcode (even on a remembered computer), then click **Reset all counts**. The counts start again from zero. One copy of the old counts is kept; the copy before that is replaced.

If you ever publish an older deploy again, it keeps every count but loses the week numbers.

## Testing with bots (test copies only)

On a **test copy** of the game (a deploy preview, for example `https://deploy-preview-13--wordfire.netlify.app`), the page **`/bots/`** fills a room with pretend players, so you can try the game without a class. It doesn't exist on the live game.

1. On the projector computer, open the test copy's `/host` and create a room as usual.
2. On any computer (or in a second tab), open the test copy's `/bots/`.
3. Type the room code and your host passcode, choose how many bots (1 to 30) and a speed, and click **Start bots**. Their names start with "Bot", for example "Bot Ada".
4. To play along, open the test copy on a school laptop and join with the room code and a nickname, like a student.
5. Start the game from the projector. The bots answer on their turn, sometimes fail on purpose (so hearts are lost), and answer silently or as ghosts now and then.
6. Click **Stop bots** when you're done. The bots leave the room.

Speeds: **Slow** waits 3 to 6 seconds on a turn, **Normal** 1.5 to 4, and **Fast** 0.8 to 2.

## The connection test

The connection test page now lives at **`/check/`**, for example `https://wordfire.no/check/`. It checks whether the school network lets the game through.

1. Use a **school laptop** on the **school network**, not a phone hotspot. A student account is even better, because students may have stricter filters than teachers.
2. Open the site address with `/check/` at the end. The four quick checks run by themselves in a few seconds.
3. If you want to be sure that a whole lesson works, click **Start lesson-length test** and leave the tab open for up to 50 minutes. Stopping after 35 minutes or more is fine.
4. Click **Copy results** and paste them into the chat with Claude if something is red.

## Troubleshooting

**Students can't connect, or their screen keeps saying "Can't reach the game. Retrying…"**
- Check that they typed the address without `/host` at the end, and the right code.
- Open `/check/` on a school laptop (a student account if you can). If a check is red, the school network or filter is blocking the game. Copy the results and paste them into the chat with Claude, or ask IT to allow `wordfire.no`.
- If only one or two laptops have trouble, try refreshing the page on those laptops.

**The host page says "No host passcode is set."**
`HOST_PASSCODE` is missing, or the site hasn't been deployed again since you added it. Do [Step 3](#step-3-set-the-host-passcode-host_passcode) again, check the spelling of `HOST_PASSCODE` and that the scopes include **Functions**, and remember to **Trigger deploy** at the end.

**"This computer isn't remembered any more. Type the passcode"**
The passcode in Netlify was changed (which signs out every remembered computer), or it's more than a year since the computer was remembered. Type the passcode, tick **Remember me on this computer** if it's your own, and click **Create a room**.

**"Wrong passcode" or "Too many tries. Wait a minute."**
Check the passcode for typos and capital letters. After a few wrong tries the game makes you wait a minute before trying again.

**The deploy failed while building the word lists, or `/api/health` says `"ok":false`.**
A file in `data/raw/` was probably damaged, emptied or deleted. The deploy log might say "Word lists look broken" or "no such file". Undo your last change to `data/raw/` on GitHub, or paste the last 30 or so lines of the deploy log into the chat with Claude.

If `/api/health` says `"ok":false`, copy **the whole line** and paste it into the chat with Claude. If the line mentions `ENOENT` on your very first deploy, it usually means the server couldn't find the word files, and Claude can fix that.

**`/api/health` shows Netlify's own "Page not found" page.**
The game server isn't running at all. Open the latest deploy in Netlify and check its log for errors (paste the last 30 or so lines into the chat with Claude). Also check that Netlify Server is available on your Netlify account: it's a new Netlify feature, and the game needs it.

**The projector says "That room has closed."**
The room was closed after 30 minutes without activity, or the server restarted. Create a new room and give the class the new code.

## Word lists

The game's words come from the files in `data/raw/`. Every time Netlify deploys the site, it rebuilds the lists in `data/generated/` from them. Once the game itself is online, a change you make on GitHub takes effect with the next deploy.

**Don't change or redeploy the site during a lesson: a deploy restarts the server and ends every game.** Edit the word lists after school.

**Block a word yourself:**
1. On GitHub, open the `data/raw` folder.
2. If there's no `blocked-extra.txt` yet, click **Add file → Create new file** and name it `blocked-extra.txt`. Otherwise open it and click the pencil icon.
3. Write one word per line. Notes go on their own line, starting with `#`. Don't put a note after a word on the same line, or that line is ignored.
4. Click **Commit changes**. Netlify redeploys by itself after a minute or two.

Words in `blocked-extra.txt` can't be used as answers or in nicknames. Common forms are blocked automatically: the word plus -s, -es, -ed or -ing. Add unusual forms, such as a different spelling, on their own line.

**Block a word as an answer only.** A word that is inside an ordinary name should go in `blocked-answers.txt` instead: it blocks answers, never nicknames. For example "hore" is in it, and a student called Thore can still use his name. Follow the same steps as above, but open `blocked-answers.txt` (it's already there).

The Norwegian list (`blocked-no.txt`) blocks nicknames. A word on it that is also an English word the game knows (like "fitte") is blocked as an answer too, except "fan", which is an ordinary English word students should be able to answer with. With **Live typing** on, the whole Norwegian list shows as stars, and so do swear words typed with spaces, dots or extra letters ("f u c k", "fuuuck").

**Adding words and names**

Students can already answer with countries, nationalities and languages (Norway, Norwegian), well-known cities (Oslo, Bergen), holidays (Christmas, Eid) and brands and apps (TikTok, Lego). If a word or name your class uses is refused, you can add it yourself. There are two files for this, and you only need to create them if you want them:

- **`known-extra.txt`** is for everyday English words your students know. They're accepted as answers. They also make the game easier, because the game picks easier letters when many known words contain them, and they can be shown as example answers after an explosion.
- **`names-extra.txt`** is for names you want accepted as answers, such as a local place, a band or a football club. They're only accepted as answers. They don't change which letters come up and are never shown as example answers.

To add words or names:
1. On GitHub, open the `data/raw` folder.
2. If the file isn't there yet, click **Add file → Create new file** and name it `known-extra.txt` or `names-extra.txt`. Otherwise open it and click the pencil icon.
3. Write one word or name per line, spelled normally ("TikTok" is fine, students can type "tiktok"). Notes go on their own line, starting with `#`.
4. Click **Commit changes**. Netlify redeploys by itself after a minute or two.

A few things to know:
- Only single words with the letters a to z work. Entries with spaces, numbers, other symbols or Norwegian letters (æ, ø, å) are skipped, so write "Tromsø" as `tromso`.
- A word on a block list (`blocked-en.txt` or your `blocked-extra.txt`) is never accepted, even if you add it here.
- The game never adds students' first names by itself, so names like Emma or Jonas aren't accepted. If you add one to `names-extra.txt`, that's your choice. A student could then use a classmate's name as an answer.

**If a deploy fails** while building the word lists, a file in `data/raw/` was probably damaged, emptied or deleted. You might see "Word lists look broken" or a "no such file" error. Undo your last change on GitHub, or paste the end of the deploy log into the chat with Claude.

Word lists: New General Service List (Browne, Culligan & Phillips, CC BY-SA 4.0), SCOWL/ESDB (Kevin Atkinson) and CEFR-J Wordlist Version 1.5 (Yukio Tono, Tokyo University of Foreign Studies). See `data/raw/SCOWL-LICENSE.txt` and `data/raw/CEFRJ-TERMS.txt`.

## For developers

- **Run the tests:** `npm install`, then `npm test`. Rebuild the word lists locally with `npm run build:words`. Run `npm run typecheck` for the type check.
- **End-to-end tests:** `npm run test:e2e` starts the dev server on a free port and drives Chromium with Playwright, loaded from `/opt/npm-tools/node_modules/playwright/index.mjs`. If Playwright isn't there, the tests are skipped with a message.
- **Load test:** `npm run load-test` starts the dev server, and 32 bots play 5 rounds of Everyone at once, each answering with a valid word after 1–8 s. It reports the time from a bot's accepted submit to the first view that shows its answer applied. It exits with 1 on any error or refused word, if fewer or more than 32 × 5 answers were accepted, if nothing was measured, or after 120 s. Two local runs: 160 of 160 answers accepted, 0 refused, median 1.7 / 1.7 ms, 95th percentile 3.2 / 3.0 ms, maximum 4.3 / 8.3 ms, 0 errors. The dev server and the bots share one Node process with no network in between, so these figures are optimistic and say nothing about Netlify.
- **Run it locally:** `npm run dev` starts a local server on port 8888 (host passcode `test` unless `HOST_PASSCODE` is set). The local server doesn't serve `/api/check/*`, so the connection test's server checks only work on Netlify.
- **`@netlify/server` is pinned to 0.1.6.** To update it, change the version on a branch and check the deploy preview first.
- **Server:** `netlify/server/index.ts` is the Netlify Server entry. It's the only file that imports `@netlify/server`, and it only wires sockets to the game hub in `src/server/` and the connection test in `check-server.ts`. `/api/health` shows the word counts and room count.
- **Browser:** the pages are plain ES modules in `public/`, with no build step. The connection test is in `public/check/`: the logic is in `check-client.js`, and the DOM code is in `check-page.js`.
