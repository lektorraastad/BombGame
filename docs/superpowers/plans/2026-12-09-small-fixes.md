# Small fixes (part B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build part B's six small fixes: host keys never locked out, join links win, more live typing starred, more rude answers blocked, the saved bonus heart with a "+1 heart" moment, and reconnects that don't keep rooms open.

**Architecture:** Each fix sits in the layer that already owns it: the hub (`src/server/hub.ts`) for items 2, 7 and the new moment; the word build (`src/words/build.ts`, `scripts/build-words.ts`) for items 4 and 5; the engine (`src/engine/words.ts`, `room.ts`, `views.ts`) for items 4 and 6; the browser client (`public/app/`) for items 3 and 6. No protocol change: the new moment rides on the existing `moments` list.

**Tech Stack:** TypeScript on Node 24 (`tsx --test`, `node:test`), plain ES modules in `public/app/` with JSDoc types, Playwright end-to-end tests.

**Spec:** `docs/superpowers/specs/2026-12-09-small-fixes-design.md` (approved by Roy on 9 December 2026: all 23 words blocked, the saved-heart line and the "+1" moment as written).

## Global Constraints

- Test-first: write each test, run it and watch it fail, then write the code.
- `npm test` and `npx tsc -p tsconfig.json` pass after every task. A fresh session runs `npm install` first.
- Privacy: the new moment carries player ids only, never a word. Nothing new is logged except event names.
- The projector and the ⚙ overlay never show scores, ghost points, tokens or the passcode.
- Every rendered text is escaped (`esc()`); renderers stay pure, only `*-page.js` files touch the DOM.
- Visual work follows `docs/design-principles.md`: colours from theme variables only, moments under one second, reduced motion shows the end state.
- `data/generated/` and `public/bots/words.txt` are committed: rerun `npm run build:words` and commit their changes whenever a raw list or the build changes.
- Copy, exactly: laptop line for a saved heart `Extra ❤ saved. You get it after you lose one.` (the ❤ is the existing `<span class="heart">❤</span>`); the moment's label `+1`.
- No deploys. Work stays on branch `claude/sleepy-cannon-4vkvpj`; a draft pull request at the end gives Roy a deploy preview.

## Review Focus

1. A student's laptop that reconnects with a token the room knows must still bind and get views (only the idle timer is skipped). Test in Task 2.
2. A projector reattaching with a host key while wrong passcodes are blocking must get in; a wrong key in a block gets `too-many-attempts`. Test in Task 1.
3. Typing with capitals, æøå and punctuation ("FAEN!!", "Føkk", "F.I.T.T.E") is starred; a half-typed good word ("glas") is not. Test in Task 5.
4. A saved bonus heart never carries into the next game (Play again clears the letters). Test in Task 6.
5. A link whose code is written differently but is the same room ("?code=ab-cd" with "ABCD" stored) still rejoins at once. Test in Task 3.

---

### Task 1: A valid host key always gets in (item 2)

**Files:**
- Modify: `src/server/hub.ts` (`keyOk()`)
- Test: `tests/server/hub.test.ts`

**Interfaces:**
- Consumes: `hostKeyValid(key, passcode, now)` and `makeHostKey(passcode, now, random)` from `src/server/passcode.ts`.
- Produces: nothing new; `keyOk(c, key)` keeps its signature.

- [ ] **Step 1: Write the failing tests** in `tests/server/hub.test.ts`, next to "31 wrong attempts over 7 connections…":
  - `"a valid host key gets in while wrong passcodes block everyone"`: send 30 wrong `create` passcodes over 6 connections (5 each); then on a new connection `create` with `hostKey: makeHostKey(PASS, clock.now(), Buffer.alloc(16))` gets a `welcome`; a `host` reattach with the code and the key gets a `welcome`; a `stats` message with the key does not get `too-many-attempts` (the test hub has no counting, so expect `{ t: "error", reason: "no-counting" }`).
  - `"during a block a typed passcode and a wrong key are still refused"`: after the same 30, `create` with the right passcode gets `too-many-attempts`; `create` with `hostKey: "v1.x.y.z"` gets `too-many-attempts`; after `clock.advance(60_000)` the right passcode works.
  - `"a wrong host key still counts towards the limit"`: 5 wrong keys on one connection, then a 6th message with the right passcode on the same connection gets `too-many-attempts`.

- [ ] **Step 2: Run them and watch the first fail**

Run: `npx tsx --test tests/server/hub.test.ts`
Expected: the first test FAILS (`too-many-attempts` instead of `welcome`); the other two may already pass.

- [ ] **Step 3: Change `keyOk()`**: after the `no-passcode-set` check, a key that passes `hostKeyValid` returns `true` at once. Only then check `limiter.blocked` (send `too-many-attempts`), and otherwise `limiter.fail` + `bad-host-key` as today. Update its doc comment.

- [ ] **Step 4: Run the hub tests**

Run: `npx tsx --test tests/server/hub.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**: `git commit -m "Hub: a valid host key gets in even while wrong passcodes are blocked"`

---

### Task 2: A reconnect doesn't keep a room open (item 7)

**Files:**
- Modify: `src/server/hub.ts` (`host()`, `control()`, `join()`)
- Test: `tests/server/hub.test.ts`

**Interfaces:**
- Consumes: `IDLE_MS`, `Room.players()` (each `Player` has `token`).
- Produces: nothing new.

- [ ] **Step 1: Write the failing tests**, after "idle room is cleaned up…":
  - `"two host tabs that only reconnect let the room close after 30 minutes"`, run for second-tab delays of 2 s, 60 s and 600 s (a loop inside one test, a fresh hub each time): create the room (projector), after the delay attach a `control` with the `hostToken`. Then every 30 minutes minus 1 s, for 8 hours, each tab "reconnects": call `closed()` on its connection and send the same hello (`host` with `hostToken`, `control` with `hostToken`) on a new connection, the two tabs staggered by the delay. Assert `hub.roomCount() === 0` within `IDLE_MS + delay + 1000` of the delay point, and that it stays 0.
  - `"a student's laptop that only reconnects doesn't keep a room open"`: create, join Ola; at `IDLE_MS - 1000` Ola closes and sends the same `join` (same token) on a new connection; that connection gets a `welcome` with the same `pid` and a view (Review Focus 1); at `IDLE_MS` the room is gone.
  - `"a new student joining keeps a room open"`: create; at `IDLE_MS - 1000` Kari joins with a new token; at `IDLE_MS` the room is still there; at `IDLE_MS - 1000 + IDLE_MS` it is gone.
  - `"a refused join doesn't keep a room open"`: create, lock the room (`cmd lock`); at `IDLE_MS - 1000` a new token tries to join and gets `locked`; at `IDLE_MS` the room is gone.
  - `"a passcode reattach keeps a room open"`: at `IDLE_MS - 1000` a `host` reattach with the passcode; at `IDLE_MS` the room is still there.

- [ ] **Step 2: Run them and watch them fail**

Run: `npx tsx --test tests/server/hub.test.ts`
Expected: the two-tab, laptop and refused-join tests FAIL (the room is still open).

- [ ] **Step 3: Change the hub**: remove `this.touch(hr)` from the host-token branches of `host()` and `control()`. In `join()`, note whether `msg.token` is already a player's token before calling `room.join`, and call `this.touch(hr)` only when the join succeeded and the token was new. Leave the passcode/host-key branches touching. Add a one-line comment at each: a reattach is not activity.

- [ ] **Step 4: Run all tests**

Run: `npm test`
Expected: PASS (check the existing idle and reconnect tests still pass).

- [ ] **Step 5: Commit**: `git commit -m "Hub: reattaching to a room doesn't restart its idle timer"`

---

### Task 3: A join link wins over an old room (item 3)

**Files:**
- Modify: `public/app/session.js` (`initialJoin()`)
- Test: `tests/client/session.test.ts`

**Interfaces:**
- Produces: `initialJoin(storage, search) => { code: string, nickname: string, auto: boolean }` (unchanged shape). It may now call `storage.removeItem("bomb.code")`.

- [ ] **Step 1: Write the failing tests** in `tests/client/session.test.ts`:
  - `"initialJoin: a link to a different room wins and keeps the nickname"`: storage `{ "bomb.code": "ABCD", "bomb.nickname": "Mia" }`, search `"?code=wxyz"` → `{ code: "WXYZ", nickname: "Mia", auto: false }`, and afterwards `storage.getItem("bomb.code") === null` while `"bomb.nickname"` is still `"Mia"`.
  - `"initialJoin: a link to the stored room rejoins at once"`: same storage, search `"?code=abcd"` → `{ code: "ABCD", nickname: "Mia", auto: true }`; and `"?code=ab-cd"` gives the same (Review Focus 5).
  - `"initialJoin: a link that isn't 4 letters is ignored when a room is stored"`: same storage, `"?code=ab"` → `{ code: "ABCD", nickname: "Mia", auto: true }`.
  - `"initialJoin: after the link replaced the room, a refresh keeps the nickname"`: storage `{ "bomb.nickname": "Mia" }`, `"?code=wxyz"` → `{ code: "WXYZ", nickname: "Mia", auto: false }`.
  - Keep the existing three tests as they are.

- [ ] **Step 2: Run and watch them fail**

Run: `npx tsx --test tests/client/session.test.ts`
Expected: FAIL on the first and fourth.

- [ ] **Step 3: Rewrite `initialJoin()`**: read the link's code (cleaned as today) and count it only when it is exactly 4 letters. A 4-letter link code different from the stored code: remove the stored code, return the link's code with the stored nickname, `auto: false`. Otherwise behave as today, except that a link code with no stored room also returns the stored nickname. Update the doc comment.

- [ ] **Step 4: Run the tests**

Run: `npx tsx --test tests/client/session.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**: `git commit -m "Join page: a link to a different room wins over the stored room"`

---

### Task 4: Rude answers blocked: the answers-only list and the Norwegian rule (item 5)

**Files:**
- Create: `data/raw/blocked-answers.txt`
- Modify: `src/words/build.ts` (`RawWords`, `buildWordData()`), `scripts/build-words.ts` (`readRaw()`)
- Regenerate: `data/generated/*`, `public/bots/words.txt`
- Test: `tests/words/build.test.ts`, `tests/words/generated.test.ts`

**Interfaces:**
- Produces: `RawWords.answersOnly: string[]` (block files that block answers only); the constant `NORWEGIAN_ALLOWED = new Set(["fan"])` in `build.ts`.

- [ ] **Step 1: Write the failing tests**
  - In `build.test.ts` (add `answersOnly: []` to the `raw()` helper):
    - `"answersOnly blocks answers, never nicknames"`: `scowl: "thora\nhore\nstation\n"`, `answersOnly: ["hore\n"]` → `blockedWords` has `hore`, `dictionary` lacks it, `blockedNames` lacks it.
    - `"a Norwegian word in the dictionary is blocked as an answer, except fan"`: `scowl: "fitte\nfittes\nfan\n"`, `namesOnly: ["fitte\nfan\n"]` → `fitte` and `fittes` in `blockedWords` and not in `dictionary`; `fan` in `dictionary`.
    - `"a Norwegian word not in the dictionary isn't added to the answer block list"`: `namesOnly: ["dritt\n"]`, no scowl entry → `blockedWords` lacks `dritt`, `blockedNames` has it.
  - In `generated.test.ts`, using the real lists through `loadWordData(gen)`:
    - `"the rude answers Roy approved on 9 December are refused"`: every one of `pule puler hore hora pung homo homos mongo retard retarded nazi skank hoe hoes mongoloid spaz chink gook wop dyke dykes gyp skanky fitte pules horas pungs mongos mongoes retards retarding nazis skanks skanked skanking hoeing mongoloids chinks chinked chinking gooks wops gyps fittes` gives `checker.isWord(w) === false` and `checker.isBlocked(w) === true`; `retard` and `gook` are not known (`isKnown` false).
    - `"fan is still accepted and known"`.
    - `"Thore and Thora are allowed nicknames"`: `isBlockedName("Thore", blockedNames)` and `"Thora"` are false.

- [ ] **Step 2: Run and watch them fail**

Run: `npx tsx --test tests/words/build.test.ts tests/words/generated.test.ts`
Expected: FAIL (type error for `answersOnly`, then the assertions).

- [ ] **Step 3: Implement**
  - `data/raw/blocked-answers.txt`: a `#` header saying it blocks answers only, never nicknames (so names like Thore and Thora are safe), approved by Roy on 9 December 2026; then the 23 words from the design's table, one per line, plus any form from the test list that the build's ending rule misses because it is a known word (find them by running the test).
  - `buildWordData()`: add `parseBlocked(text).words` from each `raw.answersOnly` text to `blockedWords` (not to `blockedNames`), before known words are pruned. Add each word of the Norwegian files (`parseBlocked(...).words` of `raw.namesOnly`) that is in `scowl`, the known sources or the answer-only lists and is not in `NORWEGIAN_ALLOWED`. The block must be in place before `blockedVariants()` runs, so `fittes` follows `fitte`. Update the doc comment above `buildWordData()`.
  - `readRaw()`: `answersOnly: [req("blocked-answers.txt")]`, with a comment.

- [ ] **Step 4: Rebuild the lists and run the tests**

Run: `npm run build:words && npm test`
Expected: PASS. `git diff --stat data/generated` shows `dictionary.txt`, `known.txt`, `blocked-words.txt` and `summary.json` changed; `blocked-names.txt` unchanged.

- [ ] **Step 5: Commit** the raw file, code, tests, `data/generated/` and `public/bots/words.txt`: `git commit -m "Words: rude answers blocked; a Norwegian word in the dictionary is blocked as an answer, except fan"`

---

### Task 5: Live typing: the star list and the new rule (item 4)

**Files:**
- Modify: `src/engine/words.ts` (export `STRONG_ANYWHERE`, `WordChecker.isMasked`, `createWordChecker` option `masked`, replace `maskBlocked` with `maskTyping`), `src/words/build.ts` (import `STRONG_ANYWHERE` from the engine; `WordData.maskWords`), `scripts/build-words.ts` (write `masked-words.txt`), `src/words/load.ts` (read it), `src/engine/views.ts` (use `maskTyping`), `tests/engine/helpers.ts` (if `makeTestChecker` needs `masked`)
- Regenerate: `data/generated/masked-words.txt`
- Test: `tests/engine/words.test.ts`, `tests/words/build.test.ts`, `tests/words/generated.test.ts`, `tests/engine/views.test.ts`

**Interfaces:**
- Produces:
  - `export const STRONG_ANYWHERE: readonly string[]` in `src/engine/words.ts` (moved from `build.ts`, same eight entries).
  - `WordChecker.isMasked(w: string): boolean`: `w` is letters only, lower case. `createWordChecker({ ..., masked?: Iterable<string> })`; without `masked`, the blocked words with non-letters removed are used.
  - `export function maskTyping(text: string, checker: Pick<WordChecker, "isWord" | "isMasked">): string` returns `"★★★★"` or `text` unchanged.
  - `WordData.maskWords: string[]`, written to `data/generated/masked-words.txt`.

- [ ] **Step 1: Write the failing tests**
  - `words.test.ts`, replacing the `maskBlocked` test, with a checker built from `dictionary: ["fan", "glasses", "butter", "analysis", "mishit", "mishitting", "shitake", "who're", "class", "good", "assume"]`, `blocked: ["ass", "fuck"]`, `masked: ["ass", "fuck", "faen", "føkk", "fitte"]`:
    - starred: `"fuck"`, `"fuck!"`, `"FUCK "`, `"f u c k"`, `"fuck you"`, `"fuckyou"`, `"fuuuck"`, `"fuuuuck yooou"`, `"FAEN!!"`, `"Føkk"`, `"F.I.T.T.E"`, `"ass"`, `"motherfuckers"`, `"bullshitting"`.
    - not starred: `"fan"`, `"glasses"`, `"butter"`, `"analysis"`, `"mishit"`, `"mishitting"`, `"shitake"`, `"who're"`, `"mishit you"`, `"glas"`, `"as"`, `"class"`, `"good"`, `"brrr"`, `"   "`, `""`.
  - `build.test.ts`: `"maskWords: blocked answers and the Norwegian list, letters only, without fan"`: `blocked: ["ass\nchink's\n"]`, `namesOnly: ["fan\nføkk\nfaen i helvete\n"]` → `maskWords` includes `ass`, `chinks`, `føkk`; excludes `fan` and anything with a space.
  - `generated.test.ts`:
    - `"no accepted word is starred"`: for every line of `dictionary.txt`, `maskTyping(w, checker) === w`.
    - `"no known word contains one of the worst swears or a letter three times in a row"`.
    - `"no known word is on the star list"`.
    - `"fan is not starred"`.
  - `views.test.ts`: `"live typing stars a spaced-out swear"`: a Classic game with live typing on, the current player types `"f u c k"`, `projectorView(room).typing === "★★★★"`.

- [ ] **Step 2: Run and watch them fail**

Run: `npm test`
Expected: FAIL (no `maskTyping`, no `maskWords`).

- [ ] **Step 3: Implement**
  - `maskTyping`: if the text, run through `normalise()`, is a word the checker accepts, return the text. Otherwise lower-case and NFC it; split it at whitespace into tokens and leave out any token that `isWord` accepts and whose letters contain a `STRONG_ANYWHERE` entry (so "mishit you" passes). From the remaining tokens take the words (runs of `\p{L}`) and all their letters joined. "Squash" means: any letter repeated three or more times in a row becomes one. Star when any word or its squash is masked, when the joined letters or their squash are masked, or when the joined letters or their squash contain a `STRONG_ANYWHERE` entry. Empty text is never starred.
  - `build.ts`: `maskWords` = `blockedWords` and the Norwegian `names` entries, each with non-letters removed, without `fan`, without empties, sorted and unique.
  - `build-words.ts`: write `masked-words.txt`.
  - `load.ts`: pass `masked: list(optional("masked-words.txt"))` only when the file has entries (an older folder falls back to the blocked words).
  - `views.ts`: `view.typing = maskTyping(text, room.checker)`.
  - Remove `maskBlocked` and update `docs/EXTENDING.md` if it names it (`grep -rn maskBlocked`).

- [ ] **Step 4: Rebuild and run everything**

Run: `npm run build:words && npm test && npx tsc -p tsconfig.json`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**: `git commit -m "Live typing: spaced, joined, stretched and Norwegian swearing is starred; accepted words never are"`

---

### Task 6: The saved bonus heart (item 6, engine and laptop)

**Files:**
- Modify: `src/engine/room.ts` (`acceptWord()`, a new private `bonusHeartPays(g: Game): boolean`), `src/engine/views.ts` (`PlayerView.me.bonusSaved`), `public/app/render-player.js` (`bonusTiles()`)
- Test: `tests/engine/lifecycle.test.ts`, `tests/engine/views.test.ts`, `tests/client/render-player.test.ts`

**Interfaces:**
- Produces:
  - `private bonusHeartPays(g: Game): boolean` in `room.ts`, returning `true` today. Part C's Final round makes it return `false` there; give it a doc comment saying so.
  - `PlayerView["me"].bonusSaved: boolean`: the bonus alphabet is on and every letter is used.
  - `bonusTiles(all: string[], left: string[], saved?: boolean): string`.

- [ ] **Step 1: Write the failing tests**
  - `lifecycle.test.ts`: change the end of "bonus alphabet gives a life and resets" (at max lives) to expect `p.bonusUsed.size === 3` and `p.lives === 3`. Add:
    - `"a saved bonus heart pays out with the next turn word after a lost heart"`: start at 3 of 3 hearts with letters a, b, c; complete them (saved, still 3); make Ann lose a heart (let her bomb run out with the fake clock, as other tests in the file do); her next accepted turn word (with none of the letters) gives `lives === 3` and `bonusUsed.size === 0`.
    - `"a silent answer never pays a saved heart"`: silent answers on; with a saved alphabet and 2 of 3 hearts, an accepted silent answer leaves `lives === 2` and the letters lit.
    - `"Play again clears a saved alphabet"` (Review Focus 4): after saving, `endGame()`, `playAgain()`, `start()` → `bonusUsed.size === 0`.
  - `views.test.ts`: `me.bonusSaved` is `false` with letters left, `true` once all are used, `false` with the bonus alphabet off.
  - `render-player.test.ts`: `bonusTiles(["a","b"], [], true)` contains `Extra <span class="heart">❤</span> saved. You get it after you lose one.` and two `lt got` tiles; `bonusTiles(["a","b"], [], false)` is `""` (as today); `bonusTiles(["a","b"], ["b"])` is unchanged from today.

- [ ] **Step 2: Run and watch them fail**

Run: `npx tsx --test tests/engine/lifecycle.test.ts tests/engine/views.test.ts tests/client/render-player.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**
  - `acceptWord()`: after adding letters, when every letter is used: if `p.lives < maxLives` and `bonusHeartPays(g)`, add one heart and clear the letters; otherwise leave the letters as they are.
  - `views.ts`: set `bonusSaved`.
  - `render-player.js`: `bonusTiles` draws every tile lit with the saved line when `saved` is true; `screen()` passes `me.bonusSaved === true`. Style the line with the existing `.letters-k` class; no new colours.

- [ ] **Step 4: Run the tests**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: Commit**: `git commit -m "Bonus alphabet: at full hearts the extra heart is saved until one is lost"`

---

### Task 7: The "+1 heart" moment (item 6, moment)

**Files:**
- Modify: `src/server/hub.ts` (`Moment`, `momentsBetween()`), `public/app/motion.js` (track gains; `heartUps()`, `ownHeartUp()`), `public/app/render-circle.js` (seat lives), `public/app/render-player.js` (`boxHearts()`), `public/app/host-page.js` and `public/app/player-page.js` (pass the new maps in), `public/app/sound.js` (`rise()`, driver), `public/app/style.css`
- Test: `tests/server/hub.test.ts`, `tests/client/motion.test.ts`, `tests/client/render-circle.test.ts`, `tests/client/render-player.test.ts`, `tests/client/sound.test.ts`

**Interfaces:**
- Produces:
  - `Moment` gains `{ kind: "heart-up"; pids: string[] }`: players alive in both broadcasts whose lives went up while playing. Never on a comeback (not alive before), never at the start of a game.
  - `export const HEART_UP_MS = 800` in `motion.js`; `motion.heartUps(): Map<string, number>` (player id to elapsed ms, each for `HEART_UP_MS`); `motion.ownHeartUp(): number | null`.
  - `CircleOptions.heartUps?: Map<string, number>`; `PlayerUi.heartUp?: number | null`; `boxHearts(lives, max, breakMs, upMs?)`.
  - `sound.rise()`: one soft rising sine note, 330 Hz to 660 Hz, the same `PEAK` gain and 0.45 s length as `fall()`.

- [ ] **Step 1: Write the failing tests**
  - `hub.test.ts`:
    - `"a bonus heart sends a heart-up moment"`: a Classic game with bonus letters set so Ann's first word completes them at 2 of 3 hearts (use `cmd settings`); the projector's next view's `moments` include `{ kind: "heart-up", pids: [ann] }`; so does Ann's own view.
    - `"a comeback sends no heart-up moment"`: knock a player out with the ghost activity's comeback (follow the existing comeback test in `tests/engine/ghost.test.ts` for the steps); no `heart-up` moment when they come back.
    - `"the start of a game sends no heart-up moment"`.
  - `motion.test.ts`: after a view with a `heart-up` moment for `p1`, `heartUps().get("p1")` is 0 and is gone after `HEART_UP_MS`; `ownHeartUp()` is set only when `me.id` is in the moment.
  - `render-circle.test.ts`: with `heartUps: new Map([["p1", 100]])`, p1's lives hold a `<span class="gain"` with `style="--t:-100ms"` and the text `+1`; without it, no `gain`.
  - `render-player.test.ts`: `boxHearts(3, 3, null, 100).html` holds the last filled heart with class `gaining` and a `<span class="plus-one"` with `+1`; `boxHearts(3, 3, null, null)` has neither.
  - `sound.test.ts`: a projector view with a `heart-up` moment calls `rise()` once; a view without one doesn't.

- [ ] **Step 2: Run and watch them fail**

Run: `npm test`
Expected: FAIL.

- [ ] **Step 3: Implement**
  - Hub: in `momentsBetween()`, after the hearts, push `heart-up` for ids in both `prev.alive` and `next.alive` whose lives went up.
  - Motion: mirror the `hearts` handling for `heart-up`.
  - Circle: after the hearts, a `gain` span (`aria-hidden`) holding `+1`, with the elapsed time as a negative delay, like `crack()`.
  - Laptop box: while `upMs` runs, the newest filled heart gets class `gaining` and a `plus-one` span with `+1`, like the `minus-one` span.
  - Pages: pass `motion.heartUps()` and `motion.ownHeartUp()` in alongside `hearts` and `heartBreak`.
  - Sound: add `rise()`; the driver calls it for a `heart-up` moment (projector only, as all sounds).
  - CSS: inside the existing `prefers-reduced-motion: no-preference` blocks, the new heart pops (scale from 0.4 with a small overshoot to 1) and `+1` rises and fades, both 800 ms, in `--lives`, the colour hearts already use. Outside motion, `.gain` shows nothing extra and `.plus-one` is hidden, so reduced motion shows only the heart.

- [ ] **Step 4: Run all tests and look at it**

Run: `npm test && npx tsc -p tsconfig.json && npm run test:e2e`
Expected: PASS. Then `npm run dev`, start a Gentle game with the bot page, and check the "+1" by eye in two themes (a Playwright screenshot is enough).

- [ ] **Step 5: Commit**: `git commit -m "The +1 heart moment: a bonus heart pops in on the projector and the laptop, with a rising note"`

---

### Task 8: Docs, screenshots and the draft pull request

**Files:**
- Modify: `CLAUDE.md`, `README.md`, `docs/design-principles.md`, `docs/improvements.md`, `docs/screenshots/` (refresh)

- [ ] **Step 1: Update `CLAUDE.md`**
  - "Where things are": add `2026-12-09-small-fixes-design.md` (part B) after batch 12 part 2; add `data/raw/blocked-answers.txt` and `data/generated/masked-words.txt` to the code list.
  - "Where the game stands": the collecting was merged on 9 December 2026 (lektorraastad/BombGame#16) and is live; part B is built on this branch and waits for Roy's deploy-preview test and merge.
  - "Not checked yet": a closed lid was seen to work in a lesson on 8 December 2026; lost Wi-Fi without closing the lid is not checked (the heartbeat is built if it takes more than about 10 seconds).
  - Word-list rules: `blocked-answers.txt` blocks answers only; a word on the Norwegian list that is in the English dictionary is blocked as an answer, except "fan"; live typing stars the Norwegian list too.
  - "What's next": part B waits for merge, then the Final round button (part C), whose bonus-heart switch is `bonusHeartPays()`.
- [ ] **Step 2: Update `README.md`**: a join link always opens the room in the link; the saved bonus heart; `blocked-answers.txt` (what it is for, exact GitHub clicks to add a word, as the README does for `blocked-extra.txt`); a room closes after 30 minutes with nothing happening, also with two tabs open.
- [ ] **Step 3: Update `docs/design-principles.md`**: add the "+1 heart" moment to the moments list.
- [ ] **Step 4: Refresh screenshots**: `npm run screenshots`; check that the changed ones look right; commit.
- [ ] **Step 5: Final check**: `npm test && npx tsc -p tsconfig.json && npm run test:e2e && npm run load-test`, all passing.
- [ ] **Step 6: Whole-branch review**, then add any small issues to `docs/improvements.md`.
- [ ] **Step 7: Commit, push and open a draft pull request** to `main` titled "Part B: the small fixes", with Roy's test steps in plain language.
