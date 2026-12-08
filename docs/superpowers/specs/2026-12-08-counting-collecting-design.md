# Batch 12, part 2, pull request 1: the collecting

Status: **draft, waiting for Roy's final OK** (8 December 2026). Roy chose the widened privacy wording (section 9).
The brief: the Project docs `handover-batch-12.md` (4 Dec) and `handover-8-dec.md` part A (8 Dec, wins where they differ). Pull request 2, the stats page proper, gets its own design once there are real counts to look at.

## 1. Why
Roy wants to learn which letter groups are really easy or hard for his students, which words they try that the game refuses (misspellings and missing words), and how long games last. The game can only learn this while games are played, and Roy has a couple of school weeks before Christmas. So this pull request only **collects**; the page that makes sense of the counts comes later.

## 2. Approaches considered
- **Where the counting happens.** (a) The game engine tells a counter what happens (a turn starts, a word is accepted, the bomb goes off, a word is refused), or (b) the hub works it out by comparing the screens before and after, the way it finds the "moments" today. **Chosen (Claude's call): (a).** The engine already knows each event exactly; (b) would guess, and the screens never carry silent or ghost words.
- **How the server knows it is the live site.** (a) An environment value at run time, or (b) a marker file written only by the live build. **Chosen (Claude's call): (b)**, see section 6. The live build already has its own build line in `netlify.toml`, and a file is easy to test. Checked on a deploy preview before merge.
- **Two servers saving at once (during a deploy).** (a) Read, add, write back only if nobody wrote in between (a "conditional write"), retry if someone did; or (b) each server writes its own small file and the page adds them up. **Chosen (Claude's call): (a)**, with (b) as the fallback if Netlify Blobs on Netlify Server turns out not to support conditional writes.

## 3. What counts, and what never counts
- **Counted:** Classic and Random games with **4 or more players** at the start, in a room that is **not** a practice room.
- **Never counted:** Everyone at once (decided by Roy, 8 Dec); practice rooms; games that start with fewer than 4 players; deploy previews and the dev server (they count into a test store, never the real one, see section 6).
- **A turn can be marked "don't count".** Nothing uses it yet; the final round (part C) and hints will.
- **A game ended with End game:** the turns played so far count; its length does not (it had no winner). *Claude's call.*
- **The offline skip** is not an explosion and is not counted as a turn. *Unchanged from the brief.* **The host's Skip** is counted on its own (a strong "too hard" signal), never as an explosion.

## 4. The counts
All rooms count together. No room code, nickname, player id or time of day is stored. Everything is a running total.

**Per letter group** (for example "starts with AB"; 1,686 of them), **kept per setup** (Gentle, Normal, Fast, Custom), as the 4 Dec brief says; the page adds the setups together, and level suggestions use the combined numbers so they don't take four times as long:
- turns given, words accepted in time, and turns the host skipped (shown as a small extra column; not used for level suggestions, since the host may skip for other reasons);
- **answer time** of accepted words: under 3 s, 3–6 s, 6–10 s, over 10 s from when that student got the bomb *(buckets: Claude's call)*;
- **refused tries before the answer**: how many refused words the student on turn typed during those turns;
- explosions, split by **the time the student had** with the bomb: under 5 s, 5–10 s, 10–20 s, over 20 s. (The hidden fuse carries over from student to student, so a short one says less.) *The buckets are Claude's call.*
- waiting students: how many **could** have answered (connected, silent answers on) and how many **did**;
- ghosts: how many could (connected) and how many did;
- both of those split by **how long the letters were up**: under 5 s, 5–15 s, over 15 s, so a fast turn isn't read as "nobody knew".

**Totals per setup** (Gentle, Normal, Fast, Custom) **× level** (very easy, easy, medium, hard) **× type** (contains, starts, ends): turns, accepted, explosions. These say something after a few lessons.

**Accepted words by number of letters:** how many accepted turn words had 2, 3, … 14, 15+ letters.

**Game length by group size:** for games that reached a winner, per mode (Classic, Random) and setup, by players at the start (4–7, 8–12, 13–17, 18–24, 25+): how many games, and how many lasted under 3, 3–6, 6–10, 10–15, over 15 minutes (paused time left out).

**Refused words:** words refused as "not a word" (on the bomb, silent or ghost), letters only and at least 3 long, each with how many times it was typed, how many of those **fitted the letters**, and **in how many different rooms**.
- A room reports each word once to the "rooms" count; the room remembers which words it reported only while it is open.
- **Limits:** one room can add at most **200 new** words; the store holds at most **20,000**. When it is full, words typed only once are dropped first.
- Words already blocked (Roy's list, rude words) are refused as "blocked", never as "not a word", so they are never stored.

**Accepted words that are not on the "known" list** (from the 4 Dec brief: "accepted words that students use a lot"): each with how many times and in how many rooms, kept the same way, with the same limits (200 new per room, 20,000 in all). The page treats them like refused words (shown after 3 rooms). Roy widened the privacy wording to cover them (section 9).

Size: Claude's estimate is still under about 2 MB, 4 MB with the reset copy.

## 5. When counts are saved
- Each room keeps the current game's counts in memory. They join the server's unsaved total **when the game ends** (a practice room, a small game or Everyone at once throws them away).
- The server saves its unsaved total **after each game** and **when it shuts down** (`onShutdown`, which Netlify gives up to 115 seconds). A crash loses at most the games since the last save.
- Saving: read the stored counts, add, write back only if nobody wrote in between; otherwise read again and retry (a few times, then keep the total for the next save).

## 6. Live site only (fails safe)
- The live build (`[context.production]` in `netlify.toml`) writes a small marker file next to the word lists. Deploy previews and the dev server have none.
- With the marker, the server uses the **real** store. Without it, a deploy preview uses a store that belongs to that one deploy only (so the whole thing can be tried on a preview), and the dev server keeps counts in memory. If the server can't tell, it never touches the real store.
- `/api/health` gets one more line, `"counting": "live"`, `"test"` or `"off"`, so Roy can check it after the merge. No counts in it.
- Tests: without the marker nothing reaches the real store. On a deploy preview, confirm that its counts don't appear in the live store.

## 7. The practice-room tick box
- On the host's **Create a room** card, under Remember me: **☐ Practice room (not counted)**. Unticked by default. The computer remembers the choice like the other choices.
- The control window shows "Practice room: not counted" in the lobby. The projector shows nothing.
- It is set when the room is made. *Claude's call; a test game at home with under 4 players isn't counted anyway.*

## 8. The plain counts page (`/stats/`)
- Live site, deploy previews and the dev server. Signing in uses the host passcode or this computer's host key, through the same wrong-attempt limits as the host screen.
- Lists the raw counts as plain tables: totals per setup, level and type; accepted words by length; game lengths; the letter groups with the most results; the refused words; the accepted words not on the known list.
- **Refused words and unknown accepted words are shown only once typed in at least 3 different rooms**, as the new privacy rule says, even here; the page says how many more are waiting. Words since added to the word lists are left out.
- **Reset counts**: asks for the **typed passcode** even on a remembered computer. It keeps one copy of the old counts (the copy before that is replaced).
- Plain, in the Workshop look; the proper page with Copy buttons and suggestions is pull request 2.

## 9. Privacy wording
- CLAUDE.md's privacy rule changes to this wording, **widened by Roy on 8 December** so it also covers accepted words not on the known list: "The game keeps anonymous counts of words students type and of results per letter group. It never stores who typed what, in which room, or when. A typed word is only shown once it has been typed in at least 3 different rooms." No accounts, no cookies and no storing of nicknames stay unchanged.
- **"What Wordfire counts"**: one line where teachers can see it, on the host's Create a room card (next to the tick box) and in the README: "Wordfire keeps anonymous counts of answers and refused words to improve the letters. Never who typed what."
- Nothing is logged beyond the existing counts-only log lines.

## 10. Goals, non-goals
- Goals: sections 3 to 9, with tests; README and CLAUDE.md updated (also "Everyone at once is never counted").
- Not now (pull request 2): the misspelling and missing-word lists, level suggestions (they need about 30 results per letter group, and give Roy text to copy into a file on GitHub; nothing changes by itself), Copy buttons. Not in this batch: the final round.
- Must not: store anything that ties a word to a room, a student or a time; let a storage failure touch a game (saving runs on its own and only logs "counts-save-failed"); write to the real counts from a preview or the dev server.

## 11. Left to the plan
- Hook names in the engine and the counter's shape (a pure module under `src/server/` with no Netlify code; the adapter does the storage).
- Adding `@netlify/blobs` (a new package, pinned like `@netlify/server`), and checking on a deploy preview that it works inside Netlify Server and supports conditional writes.
- `docs/EXTENDING.md`: how a new mode or a hint marks a turn "don't count".
