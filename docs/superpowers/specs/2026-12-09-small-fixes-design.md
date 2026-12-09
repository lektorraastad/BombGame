# Small fixes (part B): design

9 December 2026. Approved by Roy on 9 December 2026, with every word in the item 5 table blocked and the wording and moment as written.

This is part B of the handover of 8 December, with the items from the handover of 6 December ("small fixes from the 6 December review"). It is one small pull request. A draft pull request gives Roy a deploy preview to try before anything goes live.

Six fixes, numbered as in the handovers. Item 1, the heartbeat, is left out.

## What is not in this pull request

- **Item 1, the heartbeat.** A closed lid was seen to work in a lesson on 8 December 2026: the bomb skipped the student right after. Lost Wi-Fi without closing the lid is still not checked. The heartbeat gets built later if that test takes more than about 10 seconds, or if a class is seen waiting out the fuse for a student who has gone.
- **The Final round button (part C)** and the stats page proper. They come after this.

## Item 2. A remembered computer is never locked out

**Today:** 30 wrong passcode guesses in a minute, from anyone, block every teacher for a minute. Computers with "Remember me" are blocked too, because the server checks the limit before it checks the key.

**The fix:** the server checks the host key first. A correct key always gets in, also during a block. Only a wrong key counts towards the limit, and only a wrong key is refused during a block. A typed passcode keeps today's limits.

A host key can't be guessed (it is signed with a secret made from the passcode), so the limit adds nothing for it.

**Tests:** after 30 wrong passcodes, a correct host key still creates a room, reattaches the projector and opens the stats page; a typed correct passcode is still refused for that minute; a wrong key still counts.

## Item 3. A join link wins over an old room

**Today:** a student who opens a new lesson's link in a tab that was in last lesson's room is sent back to the old room.

**The fix** (`initialJoin()` in `public/app/session.js`):

- The link has a different code from the stored one: use the link's code, forget the stored room, and show the join page with the old nickname filled in. The student presses Join.
- The link has the same code as the stored one: rejoin at once, as today. This is a refresh.
- No link, or a link whose code isn't 4 letters: as today.

## Item 4. Live typing: more swearing starred out

**Today:** live typing shows as ★★★★ only when the whole text is exactly one blocked English word. "fuck!", "f u c k", "fuck you" and every Norwegian swear word show in big tiles.

**The new rule.** The text is read in lower case with only its letters kept (æ, ø and å count as letters). It shows as ★★★★ when any of these is true:

1. One of its words is on the star list. Words are split at spaces and symbols.
2. All its letters joined together are on the star list ("f u c k", "f.i.t.t.e").
3. All its letters joined together contain one of the eight worst swears ("fuckyou"). This is the list `STRONG_ANYWHERE` that the word build already uses: fuck, cunt, shit, cocksuck, motherf, whore, dickhead, bitch.

For all three, a letter typed three or more times in a row counts as one, so "fuuuck" is read as "fuck".

**The star list** is made when the word lists are built: every word blocked as an answer (the English list, the new list in item 5, Roy's `blocked-extra.txt` if he makes one) and the Norwegian list. "fan" is left out, because it is an English word.

**What is never starred:**

- A word the game accepts as an answer. Claude tried the rule on all the accepted words: without this line it would star "who're" (its letters spell a swear). "mishit" and "shitake" are safe the same way.
- "fan".
- A word that only has a blocked word inside it (glasses, butter, analysis). Rule 3 is the only "inside" rule, and it uses the eight worst swears only.

**Known and accepted:**

- A word can flash as stars for one keystroke on the way to a good word, as today ("ass" on the way to "assume"). The Norwegian list adds a few: "skitt" on the way to "skittle".
- Tricks like "fuuck" (two letters) or "fvck" still get through. Roy accepted some rude typing when he chose live typing.

**Tests:** no accepted word is starred; "fan" is not; no known word contains one of the eight or has a letter three times in a row; every example above is starred.

## Item 5. Rude words that are accepted as answers

**Today:** the Norwegian list blocks nicknames only, so "fitte" (which is also in the English dictionary) is accepted as an answer and can end up on the "Words we played" wall. The handover of 8 December found more of the same kind, and Claude found a few more the same way.

**Two changes:**

1. **A rule for the Norwegian list.** A word on the Norwegian list that is also in the English dictionary is blocked as an answer. The one exception is "fan". Today this catches "fitte". If the Norwegian list grows, the same mistake can't happen again.
2. **A new list, `data/raw/blocked-answers.txt`.** It blocks answers only, never nicknames. Roy's `blocked-extra.txt` can't be used for these, because it also blocks nicknames, and "hore" is inside the name Thore and "hora" inside Thora.

**The words for the new list. Roy strikes any he is fine with:**

| Group | Words |
|---|---|
| Norwegian rude words that are in the English dictionary | pule, puler, hore, hora, pung |
| From the handover | homo, homos, mongo, retard, retarded, nazi, skank, hoe, hoes |
| Found by Claude the same way | mongoloid, spaz, chink, gook, wop, dyke, dykes, gyp |

Their other forms are blocked along with them by the rule the build already has for endings: pules, horas, pungs, homo's, mongos, mongoes, retards, retarding, nazis, skanks, skanked, skanking, hoeing, mongoloids, chinks, chinked, chinking, gooks, wops, dykes, gyps. "skanky" goes on the list too.

Notes for Roy's choice:

- "retard" and "gook" are on the known list today, so the game can show them as example answers. Blocking takes them off it.
- Some have a harmless meaning: a hoe is a garden tool, a dyke holds back the sea, "a chink of light", "pule" means to whimper. Claude's advice is to block them all the same. A student who types one in class rarely means the harmless one, and the word would go up on the projector.
- Claude left these milder words accepted, as they are today: crap, piss, pissed, arse, turd, fart, bum, damn, hell, bloody, bugger, prick, knob, slag, minge, nonce, feck, frigging. Roy can name any he wants blocked.

**Nicknames don't change.** A student can still be called Thore or Thora. A rude nickname that isn't on a nickname list is handled as today, with Rename or Remove in the control panel.

**Tests:** every word Roy keeps on the list is refused as blocked; "fan" is accepted; "fitte" is refused; Thore and Thora are accepted as nicknames; no example answer is ever a blocked word (already tested).

The word-list rule in `CLAUDE.md` is updated to say this.

## Item 6. The bonus heart at full hearts, and the "+1 heart" moment

**Today:** a student who uses every bonus letter while already on full hearts gets nothing, and the letters are wiped. This is common in Gentle, where everyone starts on 3 of 3.

**The fix:**

- At full hearts, a finished alphabet stays lit. Nothing is wiped.
- After the student loses a heart, their next accepted word on their turn gives the heart back and clears the letters. Only turn words count, as today.
- It is not a shield. A student on their last heart who loses it is out, saved bonus or not.

**On the laptop,** the letter tiles stay all lit and the line above them changes:

```
Extra ❤ saved. You get it after you lose one.
[A][B][C][D][E] ...   (every tile lit)
```

Today the row disappears when no letters are left, so this state needs its own line. Roy may change the wording.

Added after the review: once a student with a saved heart has lost a heart, the line says what happens next. Roy approved it on 9 December 2026:

```
Extra ❤ coming with your next word on your turn.
```

**The projector's "+1":** the seat shows a "+1" that rises and fades, and the heart itself doesn't pop in. Roy saw the frames on 9 December 2026 and chose to keep it that way.

**The "+1 heart" moment.** Every bonus heart gets it, saved or not:

- On the projector, the new heart pops in at the student's seat and a small "+1" rises from it. It is the lost heart's moment turned round, and as short (under a second). One soft rising note plays, the opposite of the falling note for a lost heart.
- On the student's laptop, the new heart pops into their text box with "+1". Laptops stay silent.
- With reduced motion, the heart just appears.
- A ghost's comeback keeps its own "You're back!" and does not get this moment.

Claude couldn't read `future-ideas.md` from here, so this is Claude's version of idea 1 in "From the 6 December review". Roy should say if his differed. He can judge the look on the deploy preview.

`docs/design-principles.md` gets the new moment added to its list of moments.

**For part C:** the Final round will stop bonus hearts, and a saved one must not pay out there either. The engine gets one place that decides whether a bonus heart is paid, so part C only has to switch it off there.

**Tests:** at full hearts the letters stay; the heart comes back with the next accepted turn word after a lost heart, and the letters clear then; a silent answer never pays it; below full hearts everything is as today; the moment is sent for a bonus heart and not for a comeback.

## Item 7. A reconnect is not activity

**Today:** a room never closes when two of the teacher's tabs stay open (the projector and the control window). Netlify closes each connection after 30 minutes, the page reconnects, and the reconnect restarts the room's 30-minute idle timer. The two tabs keep restarting it for each other. An open room keeps the server awake all night, and a server that has run all night can be replaced by Netlify in the middle of a lesson.

**The fix:** a message that only puts someone back who was already in the room does not restart the idle timer:

- a projector or control window that comes back with its host token;
- a student whose laptop the room already knows.

These still restart it, as today: a new student joining, a teacher who attaches with the passcode or a remembered computer (a person did that), and every command, word and keystroke.

One addition from Claude: a join that is refused (the room is locked or full, the student was removed, the name is not allowed) does not restart the timer either. Today a removed student's laptop could keep a room open by trying again.

**What Roy will notice:** a room where nobody does anything for 30 minutes closes, also with two tabs open. With one tab that is already how it works. If Roy wants to create a room well before he uses it, the 30 minutes could be made longer (60, say). Claude's call is to keep 30 unless Roy asks.

**Tests:** the two-tab case closes after 30 minutes, with the second tab opened 2 seconds, 1 minute and 10 minutes after the first; a student's laptop that only reconnects does not keep a room open; a new student joining does.

## Docs to update

- `CLAUDE.md`:
  - "Where the game stands": the collecting was merged on 9 December 2026 (lektorraastad/BombGame#16) and is live.
  - This design in the list under "Where things are".
  - The "Not checked yet" line: a closed lid was seen to work in a lesson on 8 December 2026; lost Wi-Fi is not checked.
  - The word-list rule (item 5) and the new file.
  - "What's next": part B done, then the Final round button.
- `README.md`: a join link always opens the room in the link; the saved bonus heart; the new `blocked-answers.txt`; a room closes after 30 minutes with nothing happening.
- `docs/design-principles.md`: the "+1 heart" moment.
- `docs/improvements.md`: any small issues found in review, as usual.

## Approaches

The handovers settle the approach for each item. Where there was a choice, this is what Claude picked and why:

- **Item 4, where the star list comes from.** Picked: one file made at build time (`data/generated/`), next to the other lists. The other way was to load the Norwegian list on the server on its own; that would mean two places that know about "fan".
- **Item 4, protecting good words.** Picked: "a word the game accepts is never starred". The other way was a fixed list of exceptions (mishit, shitake, who're), which would need looking after every time the word lists change.
- **Item 5, answers only.** Picked: a new answers-only list. The other way was Roy's `blocked-extra.txt` with a check against first names; that needs a list of first names, which the project deliberately doesn't keep.
- **Item 6, when the saved heart pays out.** Picked: with the next accepted turn word after a lost heart (the handover's call). A shield that stops the next explosion would be a new rule with new graphics for a rare case.
- **Item 7.** Picked: the reattach itself doesn't count. The other way was to count how many people are really in the room, which is more code for the same result.

## Left to the plan

File and function names, the exact CSS for the "+1" moment (within `docs/design-principles.md`, in every theme), the note for the rising sound, and the order of the work. Each fix is built test-first and reviewed, as usual.
