# The teacher side Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A colleague with Roy's host link can get in, try a demo alone, read up on `/teachers`, send Roy a message, and run a calmer lesson (players first in the panel, rename or remove from the waiting screen, a time hint on Sudden death).

**Architecture:** A second signing secret, `HOST_LINK_SECRET`, gives "teacher keys" (`t1.`) beside today's passcode keys (`v1.`); the hub accepts either for create, reconnect and control, and only a passcode key for the stats page. The host page becomes four cards (welcome, Create, "Open your host link", Reconnect), chosen by a pure function. Demo rooms are practice rooms with a 5-minute idle close, one per computer, played by the bot brain moved into `public/app/`. `/teachers` is a static page with Netlify Forms. Part 3 changes three renderers and their page wiring.

**Tech Stack:** TypeScript hub (`tsx --test`), plain ES modules in `public/app` with pure renderers, Playwright end-to-end tests against `scripts/dev-server.ts`, Netlify Forms.

**Spec:** `docs/superpowers/specs/2026-12-10-teacher-side-design.md` (approved by Roy on 10 December 2026). Page texts not written in the spec are in `docs/superpowers/specs/2026-12-10-teacher-side-handover.md`, word for word. Mockups: `docs/superpowers/specs/2026-12-10-teacher-side-mockups/`.

## Global Constraints

- One branch, `claude/quirky-planck-8txam2`, one draft pull request, one deploy preview. Nothing merges until Roy has tried all three parts.
- Every page text comes from the spec or the handover, word for word. A text in neither is written here, and Roy sees it on the preview.
- The link's secret, the passcode and every key are never logged, never rendered, never put in a URL that stays in the address bar, never sent to students, and never stored in the browser (only keys are stored, under `wordfire.hostKey`).
- `HOST_LINK_SECRET` shorter than 16 characters or missing: the link is off and nothing else changes.
- Teacher keys open create, reconnect (`host`) and `control`. Never `stats` or `statsReset`.
- Changing `HOST_LINK_SECRET` ends teacher keys only; changing `HOST_PASSCODE` ends passcode keys only.
- A right secret or a valid key always passes, even while the wrong-attempt limits block. A wrong secret counts as a wrong attempt.
- Demo rooms are always practice rooms, close after 5 minutes idle (`DEMO_IDLE_MS = 5 * 60_000`), count towards `MAX_ROOMS` (20), always start Classic and Normal, and never change the remembered choices.
- The Practice room tick is never remembered. The old `wordfire.practice` value is removed from storage.
- The bomb and logo are the game's own (`renderLogo`, `joinExample`). Colours come from the theme (`docs/design-principles.md`). Design work changes no game logic.
- No hover effects on the new host cards. Focus shows as on the rest of the site. New animation sits inside `@media (prefers-reduced-motion: no-preference)`.
- Every new message is validated in `src/server/protocol.ts`; all rendered text is escaped with `esc`; a bad message never crashes the server.
- Test-first: watch each test fail before writing the code. `npm test` and `npx tsc -p tsconfig.json` stay green after every task; `npm run test:e2e` after every task that touches a page.
- Commits end with the session's two attribution lines. Push only to `claude/quirky-planck-8txam2`.

## Review Focus

1. **The secret leaves the address bar before anything else can read it**, including when the page is reloaded, when the server is down, and when the link is opened on `/control`. Test: Task 4 (e2e reads `location.href` right after load and after a reload).
2. **A computer with a passcode key opens the link:** it keeps its passcode key and can still open `/stats/`. Test: Task 4.
3. **A click on a name while computer players are joining is not lost**, and the name box keeps its text through redraws. Test: Task 16.
4. **Leaving the demo, or refreshing it, never leaves a host tab stuck in a closed room or the next Create making a demo room.** Test: Task 11.
5. **A colleague's teacher key reaches the stats page** (an old tab, a hand-made request): it is refused with `passcode-needed`, and it never uses up the wrong-attempt limits that Roy's own passcode depends on. Tests: Tasks 2 and 8.

---

## Part 1: Getting in

### Task 1: Teacher keys

**Files:**
- Modify: `src/server/passcode.ts`
- Test: `tests/server/hub.test.ts` (the passcode helpers section)

**Interfaces:**
- Produces:
  - `LINK_SECRET_MIN = 16`
  - `linkSecretUsable(secret: string | undefined): secret is string` (true only for a string of at least 16 characters)
  - `makeTeacherKey(secret: string, now: number, random: Buffer): string` → `t1.<issued base 36>.<random base64url>.<mac>`
  - `teacherKeyValid(key: string, secret: string, now: number): boolean`, valid for `HOST_KEY_MAX_AGE_MS`, with the same skew rule as `hostKeyValid`
  - The secret is derived with scrypt and the salt `"wordfire teacher key"`, cached like `hostKeySecret`.

- [ ] **Step 1: Write the failing tests**
  - `teacher key: valid for a year with its own secret`: `teacherKeyValid(makeTeacherKey(S, t, r), S, t + HOST_KEY_MAX_AGE_MS - 1)` is true; at `+ HOST_KEY_MAX_AGE_MS + 1` false.
  - `teacher key: another secret, a passcode key or a tampered mac is refused`: false for secret `S2`; false for `makeHostKey(S, t, r)`; false after changing the last character.
  - `a passcode key is never a teacher key and back`: `hostKeyValid(makeTeacherKey(S, t, r), S, t)` is false.
  - `linkSecretUsable`: false for `undefined`, `""`, 15 characters; true for 16.
- [ ] **Step 2: Run** `npx tsx --test tests/server/hub.test.ts` — Expected: FAIL, `makeTeacherKey` is not exported.
- [ ] **Step 3: Implement the four exports in `src/server/passcode.ts`.**
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** "Teacher keys signed with the host link's secret".

### Task 2: The hub takes the link

**Files:**
- Modify: `src/server/protocol.ts`, `src/server/hub.ts`, `src/server/health.ts`, `netlify/server/index.ts`, `scripts/dev-server.ts`
- Test: `tests/server/hub.test.ts`, `tests/server/dev-server.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - Client message `{ t: "link"; secret: string }` (1 to 200 characters). Server answers `{ t: "linked"; hostKey: string }`, or an error with reason `no-host-link` (link off), `wrong-link` (counts as a wrong attempt) or `too-many-attempts`. It binds to no room and keeps no room open (like `stats`).
  - `Hub` constructor option `linkSecret?: string`.
  - `keyOk` accepts a valid passcode key or a valid teacher key. A host key on `stats` must be a passcode key; a teacher key there gets the error `passcode-needed` and does not count towards the limits.
  - `health(...)` gains a sixth parameter `hostLink: "on" | "off"` and the field `hostLink` in the body.
  - Adapters pass `process.env.HOST_LINK_SECRET`. The dev server uses `HOST_LINK_SECRET` or `"test-link-secret-1234"` (exported as `DEV_LINK_SECRET`), and its start line names it.

- [ ] **Step 1: Write the failing tests** in `tests/server/hub.test.ts` (a `makeHub` variant with `linkSecret: LINK`):
  - `link: the right secret gives a teacher key that creates, reconnects and controls`: `linked.hostKey` starts `t1.`; create with it gets a welcome; `host` and `control` with it on that code get welcomes.
  - `link: a teacher key never opens the stats page`: `stats` with it → error `passcode-needed`; five of those, then a wrong passcode still gets `wrong-passcode` (not blocked).
  - `link: a wrong secret counts towards the limits, and a right one passes while they block`: five wrong → sixth wrong gets `too-many-attempts`; the right secret still gets `linked`.
  - `link: off when the secret is missing or short`: `linkSecret` undefined, then 15 characters → error `no-host-link`.
  - `link: changing the link secret ends teacher keys only`: a hub with a new `linkSecret` refuses the old teacher key (`bad-host-key`) and accepts a passcode key.
  - `link: works with no passcode set`: `makeHub(undefined)` plus a link secret → a teacher key creates a room.
  - `validate`: `{t:"link"}`, `{t:"link",secret:""}`, a 201-character secret are null.
  - In `tests/server/dev-server.test.ts`: `/api/health` has `"hostLink": "on"`.
- [ ] **Step 2: Run** `npx tsx --test tests/server/hub.test.ts tests/server/dev-server.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** In `keyOk`, test the teacher key before the `no-passcode-set` answer, so a hub with only a link works. Log only `wrong-link` and `linked` (never the secret).
- [ ] **Step 4: Run** the same command, then `npm test` and `npx tsc -p tsconfig.json` — Expected: PASS.
- [ ] **Step 5: Commit** "The hub turns the host link into a teacher key".

### Task 3: Choices travel with Create; Practice is never remembered

**Files:**
- Modify: `src/server/protocol.ts`, `src/server/hub.ts`, `public/app/host-memory.js`
- Test: `tests/server/hub.test.ts`, `tests/client/host-memory.test.ts`

**Interfaces:**
- Produces:
  - Both `create` variants take an optional `settings: { mode?: string; preset?: string; theme?: string }`. The protocol keeps only those three keys, each a string of at most 20 characters; any other key or type makes the message null. The hub applies them with `room.updateSettings` before the welcome.
  - `host-memory.js`: `PRACTICE_STORE`, `readPractice`, `rememberPractice` and `choicesMessage` are removed. New `forgetPractice(store)` removes `wordfire.practice`. New `createChoices(choices: Choices | null): Choices` returns the choices or `{ mode: "classic", preset: "normal", theme: "workshop" }`.

- [ ] **Step 1: Write the failing tests**
  - Hub: `create with settings makes the room with them`: create with `settings: { mode: "random", preset: "gentle", theme: "enamel" }` → the first host view has `setup.mode === "random"`, `setup.preset === "gentle"` and the theme `enamel`.
  - Protocol: `create settings refuse other keys`: `settings: { lives: 9 }` and `settings: { mode: 3 }` validate to null.
  - Client: `createChoices` returns Classic, Normal, Workshop with null; `forgetPractice` removes the key from a fake store.
  - Remove the tests of the removed functions.
- [ ] **Step 2: Run** `npx tsx --test tests/server/hub.test.ts tests/client/host-memory.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same, `npm test`, `npx tsc -p tsconfig.json` — Expected: PASS (`host-page.js` is fixed in Task 5; the type check covers it, so stub its imports there now if the type check needs it).
- [ ] **Step 5: Commit** "Create carries the mode, setup and theme; Practice is never remembered".

### Task 4: Reading the link in the browser

**Files:**
- Create: `public/app/host-link.js`
- Modify: `public/app/host-memory.js`
- Test: `tests/client/host-link.test.ts`, `tests/e2e/teacher.e2e.ts` (new file, same setup as `game.e2e.ts`; the dev server's link secret is `DEV_LINK_SECRET`)

**Interfaces:**
- Consumes: Task 2's `link`/`linked` messages.
- Produces:
  - `linkSecretFrom(hash: string): string | null`: the text after `#`, URL-decoded, trimmed; null for empty, under 16 characters, or over 200.
  - `keyKind(key: string | null): "passcode" | "teacher" | null` (by the `v1.` / `t1.` prefix).
  - `keyToKeep(existing: string | null, linked: string): string`: keeps an existing passcode key, otherwise the new teacher key.
  - `claimLink(opts: { hash: string, replaceUrl: (url: string) => void, path: string, store: Store, connect: (hello: object, onMessage: (m: any) => void) => { close(): void } }): Promise<"linked" | "none" | "wrong" | "off">` — calls `replaceUrl(path)` first, before anything else, when there is a `#`; then sends `{ t: "link", secret }`, stores `keyToKeep(...)`, and resolves. The secret lives only in this function's closure. A connection that isn't open yet waits (the shared `createConnection` already resends the hello).

- [ ] **Step 1: Write the failing tests**
  - Unit: `linkSecretFrom("#maple-river-stone-42")` is `"maple-river-stone-42"`; `"#short"`, `""`, `"#"` are null.
  - Unit: `keyToKeep("v1.a.b.c", "t1.x.y.z")` is the `v1` key; `keyToKeep(null, t)` and `keyToKeep("t1.old", t)` are `t`.
  - Unit: `claimLink` calls `replaceUrl("/host")` before `connect`, with a fake `connect`.
  - E2e `the host link leaves the address bar and remembers the computer`: open `/host#<DEV_LINK_SECRET>`; `page.url()` ends with `/host` straight after `domcontentloaded`; `localStorage["wordfire.hostKey"]` starts `t1.`; the page text never contains the secret; after `page.reload()` the url still has no `#`.
  - E2e `a passcode-remembered computer keeps its key when it opens the link`: sign in with the passcode and Remember me, then open the link; the stored key still starts `v1.`; `/stats/` shows "Show the counts" without the passcode box.
  - E2e `a wrong link says so`: `/host#wrong-wrong-wrong-wrong` → "This host link has stopped working. Ask for the new one."
- [ ] **Step 2: Run** `npx tsx --test tests/client/host-link.test.ts` and `npx tsx --test tests/e2e/teacher.e2e.ts` — Expected: FAIL.
- [ ] **Step 3: Implement `host-link.js`** and call `claimLink` at the very top of `host-page.js` (before any other code reads `location`). The card shown after it is Task 5's; until then show the Create card.
- [ ] **Step 4: Run** both commands — Expected: PASS.
- [ ] **Step 5: Commit** "The host link signs a computer in and leaves the address bar".

### Task 5: The four host cards

**Files:**
- Create: `public/app/host-cards.js`
- Modify: `public/host.html`, `public/app/host-page.js`, `public/app/style.css`
- Test: `tests/client/host-cards.test.ts`, `tests/e2e/teacher.e2e.ts`, `tests/e2e/game.e2e.ts` (its sign-in helper)

**Interfaces:**
- Consumes: Tasks 3 and 4, `setupLine` from `host-bar.js`.
- Produces:
  - `chooseCard(s: { hasKey: boolean, justLinked: boolean, passcodeOpen: boolean, rejoinOpen: boolean, stepsOpen: boolean }): "welcome" | "create" | "link-needed" | "rejoin"`. Order: `rejoinOpen` → rejoin; `justLinked` or `stepsOpen` → welcome; `hasKey` or `passcodeOpen` → create; else link-needed.
  - `MODE_LINES: Record<"classic"|"random"|"everyone", string>` with the spec's three Mode lines.
  - `modeLine(mode)` and the Create card's setup line `setupLine({ ...PRESETS[preset], mode, preset })` (import the preset numbers into the client: Gentle `easy, 3 lives, 15–40`; Normal `normal, 2, 10–30`; Fast `normal, 2, 6–20`, timer hidden; `turnTime` 18/12/8 and `roundTime` 25/15/10 for Everyone at once).
- Texts (from the spec and handover; these two are new here): card 3 heading "Open your host link on this computer", line "Teachers get a host link from Roy. Open it once on this computer.", links "I have the host passcode" and "Join as a player". A refused key: "This computer's host link has stopped working. Ask for the new one."

- [ ] **Step 1: Write the failing tests**
  - Unit: `chooseCard` for each row above, including `hasKey: false, passcodeOpen: false` → `"link-needed"`.
  - Unit: `MODE_LINES.random === "Like Classic, but nobody knows who is next."`; the Create card's line for Fast in Classic is `"Mixed letters · 2 lives · 6–20 s"`, and for Normal in Everyone at once `"Mixed letters · 2 lives · 15 s rounds"`.
  - E2e `first visit with the link shows the welcome, steps closed`: "You're in", the summary "Four steps, one minute to read.", "Show steps"; clicking it shows the four steps and "Hide steps"; "Create a room" shows "Welcome back".
  - E2e `the Create screen remembers mode, setup and theme but never Practice`: create a Random, Fast room with Practice ticked, end it; reopen `/host`: Random and Fast are pressed, Practice is not ticked; `localStorage["wordfire.practice"]` is null.
  - E2e `a new room is made with the chosen choices`: choose Everyone at once, Gentle, Create → the waiting screen's corner has them pressed straight away (no second view needed).
  - E2e `a computer that isn't remembered sees "Open your host link"`, and "I have the host passcode" opens the passcode box; creating a room with it still works.
  - E2e `Reconnect to a running room` is reachable from the Create card and from card 3.
  - Update `game.e2e.ts`'s sign-in helper to click "I have the host passcode" first.
- [ ] **Step 2: Run** `npx tsx --test tests/client/host-cards.test.ts` and `npm run test:e2e` — Expected: FAIL.
- [ ] **Step 3: Implement.** `host.html` holds the four cards' markup; `host-page.js` shows one by `chooseCard`. The welcome's steps and "How a lesson works" use `<details>` whose summary reads "Show steps"/"Hide steps" (CSS swaps the words on `[open]`). The Create card's Mode and Setup are segmented buttons with `aria-pressed`, like the waiting screen's corner, and the create message sends `settings` from them plus the remembered theme. "Try the demo" is a button wired in Task 11; until then it is hidden. Remove the counts note from the card. Left-side line: the welcome uses "A word game for English lessons. Students play on their laptops, and you run it from the big screen."; the other cards keep "Open this page on the screen the class can see.". "More for teachers: settings and what is stored" links to `/teachers`.
- [ ] **Step 4: Run** both commands — Expected: PASS. Take a screenshot of the welcome (closed and open) and the Create card at 1366×768 and compare with the mockups.
- [ ] **Step 5: Commit** "The welcome, the Create screen and the host link card".

### Task 6: Copy link

**Files:**
- Modify: `public/app/render-projector.js` (`lobby()`), `public/app/host-page.js`, `public/app/render-control.js` (`top()`), `public/app/panel-page.js`, `public/app/style.css`
- Test: `tests/client/render-projector.test.ts`, `tests/client/render-control.test.ts`, `tests/e2e/teacher.e2e.ts`

**Interfaces:**
- Produces:
  - `joinLink(origin: string, code: string): string` in `public/app/join-form.js` → `${origin}/?code=${encodeURIComponent(code)}`.
  - `ProjectorUi` gains `linkCopied?: boolean`, `linkFallback?: string | null`; `ControlUi` gains `linkCopied?: boolean`, `linkFallback?: boolean`.
  - A button `data-copy-link` beside the code on the waiting screen and beside "Room ABCD" in the panel, reading "Copy link", then "Copied" for `COPIED_MS` (2000).
  - When the clipboard refuses: a read-only `<input data-link-fallback>` holding the link, selected, as Copy words does.

- [ ] **Step 1: Write the failing tests**
  - `joinLink("https://wordfire.netlify.app", "ABCD") === "https://wordfire.netlify.app/?code=ABCD"`.
  - Renderer: the lobby has `data-copy-link` and "Copy link"; with `linkCopied: true` it reads "Copied"; with `linkFallback` set, the input holds the escaped link. The panel's top has the button in every phase.
  - E2e `Copy link copies the join link`: grant clipboard permissions; click it on the waiting screen; the clipboard holds `<origin>/?code=<code>`; opening that address fills the code box.
- [ ] **Step 2: Run** `npx tsx --test tests/client/render-projector.test.ts tests/client/render-control.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** The projector's state lives in `host-page.js` variables and is passed through `ui`, like `sdArmed`; add the button to `focusedButton()`'s list.
- [ ] **Step 4: Run** the unit and e2e tests — Expected: PASS.
- [ ] **Step 5: Commit** "Copy link beside the room code".

### Task 7: "Host a game" on the front page

**Files:**
- Modify: `public/index.html`, `public/app/player-page.js`, `public/app/style.css`
- Test: `tests/e2e/teacher.e2e.ts`

**Interfaces:**
- Consumes: `readHostKey`, `safeStore` from `host-memory.js`.
- Produces: `<a id="hostgame" class="host-game" href="/host" hidden>Host a game</a>`, shown when `readHostKey(store) !== null`, hidden again once the page is in a room. Laptop: fixed top right. Under 900 px: after the join page, centred, at the bottom (as `host-a-game-phone.png`).

- [ ] **Step 1: Write the failing tests**
  - E2e `a student laptop never shows Host a game`: fresh context, `/` → `#hostgame` is hidden.
  - E2e `a remembered computer shows it, and it leads to /host`: set `wordfire.hostKey`, load `/` → visible; click → the Create card.
  - E2e `it hides once the student is in a room`.
- [ ] **Step 2: Run** `npx tsx --test tests/e2e/teacher.e2e.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS. Screenshot at 1366×768 and 390×844 against the two mockups.
- [ ] **Step 5: Commit** "Host a game on a remembered computer's front page".

### Task 8: The phone control and the stats page

**Files:**
- Modify: `public/app/control-page.js`, `public/control.html`, `public/app/stats-page.js`
- Test: `tests/e2e/teacher.e2e.ts`

**Interfaces:**
- Consumes: `claimLink`, `keyKind` (Task 4).
- Produces:
  - `/control#<secret>` claims the link like `/host` does (`replaceUrl("/control")`), then shows the room-code-only card.
  - On a device with no key, `/control` keeps today's passcode box (Roy's).
  - `stats-page.js` sends a stored key only when `keyKind(key) === "passcode"`; otherwise it shows the passcode box.

- [ ] **Step 1: Write the failing tests**
  - E2e `the link on a phone opens the control panel with the room code only`: create a room in one context; in a phone context (`devices["iPhone 13"]`) open `/control#<secret>`; the url has no `#`; no passcode box; typing the code opens the panel.
  - E2e `a teacher key never opens /stats/`: a context with only a teacher key sees the passcode box on `/stats/`, and no `stats` message with a `hostKey` is sent (listen with `page.on("websocket")`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:e2e` — Expected: PASS.
- [ ] **Step 5: Commit** "The host link on the phone control; the stats page stays Roy's".

**Checkpoint: Part 1 review.** Open the draft pull request (title "The teacher side", body from the PR template if there is one), let the preview build, and give Roy the exact clicks to add `HOST_LINK_SECRET` in Netlify (Project configuration → Environment variables → Add a variable, scopes "Functions" and "Builds", value: four words and a number, then Deploys → Trigger deploy). Test in Chrome and Edge whether typing "wordfire" suggests the full link with its secret; tell Roy what shows. Roy tries part 1 on the preview.

## Part 2: The demo and the "For teachers" page

### Task 9: Demo rooms on the server

**Files:**
- Modify: `src/server/protocol.ts`, `src/server/hub.ts`, `src/engine/views.ts` (only to pass a flag through, if the host view is built there)
- Test: `tests/server/hub.test.ts`

**Interfaces:**
- Produces:
  - `create` takes optional `demo: true` and `demoId: string` (1 to 100 characters, required with `demo`).
  - `HubRoom` gains `demo: string | null` (the demo id). A demo room is always `practice: true`, uses `DEMO_IDLE_MS = 5 * 60_000` in `touch`, ignores `settings` in the create message, and replaces any open demo room with the same id (closed with `closeRoom` before the new one is made).
  - New simple command `closeDemo`: closes the room when it is a demo room, else `{ ok: false, reason: "not-demo" }`.
  - The host and control views carry `demo: true` for a demo room (added by the hub, like `practice`).

- [ ] **Step 1: Write the failing tests**
  - `a demo room is a practice room that closes after 5 minutes idle`: create with `demo`; advance the clock `DEMO_IDLE_MS` → the host gets closed with `CLOSE_ROOM_CLOSED`; a normal room is still open at that time.
  - `one demo room per demo id`: two creates with the same `demoId` → the first host is closed; `roomCount()` is 1. A different id → 2.
  - `a demo room's games are never counted` (with the counting keeper from `hub-counting.test.ts`'s helpers: 4 players, a full game → nothing added).
  - `closeDemo closes a demo room only`.
  - `a demo room counts towards MAX_ROOMS`.
  - `demo without demoId is refused` (validate → null).
- [ ] **Step 2: Run** `npx tsx --test tests/server/hub.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same and `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** "Demo rooms: practice, 5 minutes idle, one per computer".

### Task 10: Computer players move into the app

**Files:**
- Move: `public/bots/bot-brain.js` → `public/app/bot-brain.js`; `tests/client/bot-brain.test.ts` imports from there
- Create: `public/app/demo-players.js`
- Modify: `public/bots/bots-page.js`, `scripts/build-words.ts`, `.gitignore` if `public/bots/words.txt` is ignored there
- Test: `tests/client/demo-players.test.ts`, `tests/e2e/bots.e2e.ts` (still passes)

**Interfaces:**
- Produces:
  - `npm run build:words` writes `public/app/bot-words.txt` (a copy of `known.txt`) and no longer writes `public/bots/words.txt`.
  - `createPlayers(deps: { WebSocket, url: string, setTimeout, clearTimeout, random: () => number, words: string[] }): { start(code: string, n: number, speed: "slow"|"normal"|"fast", onReport: (r: { joined: number, failed: Map<string, number> }) => void): void, stop(): void, pids(): string[] }` — the joining, pacing and `later` timers from `bots-page.js`, with no DOM.
  - `loadBotWords(fetch): Promise<string[]>` fetching `/app/bot-words.txt`.

- [ ] **Step 1: Write the failing test** `createPlayers joins n players with the Bot names and answers from views`, with a fake WebSocket that records hellos: `start("ABCD", 8, "normal", …)` sends 8 joins named `BOT_NAMES[0..7]`, `JOIN_GAP_MS` apart; `stop()` cancels pending timers (no send after it).
- [ ] **Step 2: Run** `npx tsx --test tests/client/demo-players.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement**, then make `bots-page.js` use `createPlayers` and `loadBotWords`. Its passcode and Stop logic stay.
- [ ] **Step 4: Run** `npm run build:words`, `npm test`, `npx tsx --test tests/e2e/bots.e2e.ts` — Expected: PASS.
- [ ] **Step 5: Commit** "Computer players move into the app for the demo".

### Task 11: The demo on the host page

**Files:**
- Modify: `public/app/host-page.js`, `public/host.html`, `public/app/render-projector.js`, `public/app/style.css`
- Test: `tests/client/render-projector.test.ts`, `tests/e2e/teacher.e2e.ts`

**Interfaces:**
- Consumes: Tasks 9 and 10.
- Produces:
  - `DEMO_PLAYERS = 8`, `DEMO_ID_STORE = "wordfire.demoId"` (a random UUID made once per browser).
  - "Try the demo" (welcome and Create card) sends `{ t: "create", token, hostKey, demo: true, demoId }`; from either card the page then starts 8 players at `"normal"` speed.
  - `demoStrip(view): string` in `render-projector.js`: "" unless `view.demo === true`; else the line "Demo with computer players. Nothing is counted.", a button `data-demo-join` "Join as a student" and a button `data-demo-leave` "Leave the demo". Shown in the lobby, the game and the results.
  - "Join as a student" opens `joinLink(location.origin, code)` in a new window.
  - "Leave the demo" sends `{ t: "cmd", cmd: "closeDemo" }`, stops the players, forgets the room (`forgetRoom()`), and shows the Create card. A room closed this way shows no "That room has closed" message.
  - Before the page reconnects a stored room on load, a stored demo flag (`sessionStorage["bomb.demo"]`) makes it send `closeDemo` over that reconnection and show the Create card.
  - A demo never calls `rememberChoices`.

- [ ] **Step 1: Write the failing tests**
  - Renderer: `demoStrip` is "" without `demo`; with it, holds both buttons and the escaped line.
  - E2e `the demo fills a room with 8 computer players and plays a game`: from the welcome, "Try the demo" → 8 "Bot" seats within 10 s; click the bomb; within 60 s the results show.
  - E2e `Join as a student opens the join link`: the popup's url has `?code=<code>`; the student joins and is seated.
  - E2e `the players keep answering while the student window is in front`: with the popup focused for 30 s, at least one Bot word is accepted (watch the host's views).
  - E2e `Leave the demo returns to Create, and the next Create makes a normal room`: the next room's control view has `practice: false` and no `demo`.
  - E2e `refreshing a demo ends it`: reload → the Create card; `/api/health` `rooms` drops by one.
  - E2e `the demo never changes the remembered choices`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** If the "players keep answering" test fails because timers are slowed in a background window, move `createPlayers`' timers into a small Web Worker (`public/app/demo-timer-worker.js`) that posts ticks.
- [ ] **Step 4: Run** `npm run test:e2e` — Expected: PASS.
- [ ] **Step 5: Commit** "Try the demo: 8 computer players, Join as a student, Leave the demo".

### Task 12: The "For teachers" page

**Files:**
- Create: `public/teachers.html`, `public/app/teachers-page.js`, `public/app/teachers.css`
- Modify: `netlify.toml` (`/teachers` → `/teachers.html`, status 200), `scripts/dev-server.ts` (`PAGES`), `public/app/render-projector.js` (remove the credits line), `scripts/screenshots.ts`
- Test: `tests/e2e/teacher.e2e.ts`, `tests/client/render-projector.test.ts`, `tests/server/dev-server.test.ts`

**Interfaces:**
- Produces:
  - The page's markup: every text from the handover's "For teachers" section, in its order, plus the privacy paragraph from the spec. The five parts have ids `before`, `wrong`, `after`, `school`, `tell`; "Go to the quick fixes" links to `#wrong`. Folds are `<details>` with the one-line summary and "Show"/"Hide".
  - "Back to the host page" links to `/host`.
  - "Copy the text" (`data-copy-say`) copies the panel's text and reads "Copied" for 2000 ms; when the clipboard refuses, the text is selected.
  - `npm run screenshots` writes `public/teachers/students-join.png`, `students-emoji.png`, `students-turn.png`, `students-ghost.png` (Workshop shots 01, 02, 06 and 12, scaled to 800 px wide). They are committed.
  - The credits line (`p-credits`) leaves the lobby; `CREDITS` and `EMOJI_CREDIT` appear on `/teachers` in "Who made it, and credits".
  - Under 900 px the parts stack and the mode table becomes three blocks (CSS only).

- [ ] **Step 1: Write the failing tests**
  - Renderer: the lobby no longer contains "New General Service List" (replace the test that asserted it).
  - Dev server: `GET /teachers` is 200 HTML.
  - E2e `the For teachers page has its five parts, and the quick fixes link jumps`: headings present; clicking the link scrolls `#wrong` into view.
  - E2e `every fold opens and closes`: each `details` toggles and its summary reads "Hide" when open.
  - E2e `on a phone nothing scrolls sideways`: at 390×844, `document.documentElement.scrollWidth <= 390`.
  - E2e `Copy the text copies what to say`: the clipboard starts "We're playing Wordfire.".
  - E2e `the credits are on the page`: "Twemoji (CC BY 4.0)" and "CEFR-J Wordlist Version 1.5".
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** Workshop theme (`data-theme="workshop"`, `themes.css`), Rubik and Lexend, the game's logo via `renderLogo("small")`.
- [ ] **Step 4: Run** `npm test` and `npm run test:e2e` — Expected: PASS. Screenshot the page at 1366 wide and 390 wide against `for-teachers-closed.jpg` and `for-teachers-open.jpg`.
- [ ] **Step 5: Commit** "The For teachers page".

### Task 13: Check your school network

**Files:**
- Create: `public/app/teachers-check.js`
- Modify: `public/app/teachers-page.js`, `scripts/dev-server.ts` (serve `/api/check/ping` with `handlePing` and `/api/check/ws` with `attachSocket`, through a small adapter from `WsConnection` to `ServerSocket`)
- Test: `tests/client/teachers-check.test.ts`, `tests/server/dev-server.test.ts`, `tests/e2e/teacher.e2e.ts`

**Interfaces:**
- Consumes: `runQuickChecks` and `StepResult` from `public/check/check-client.js`.
- Produces: `checkVerdict(results: StepResult[]): { ok: boolean, text: string }`:
  - all three ok → `{ ok: true, text: "This network can run Wordfire. 4 of 4 checks passed." }`
  - `http` failed → "The page loads, but the game server can't be reached from this network. Ask your school's IT to allow wordfire.netlify.app."
  - `ws-open` failed → "Live connections are blocked on this network. Ask your school's IT to allow WebSockets for wordfire.netlify.app."
  - `round-trip` failed → "Messages don't get through reliably on this network. Tell Roy with the form at the bottom of this page."
  - The first failing step in that order decides.
- On success the page adds the tick and the link "Test a whole lesson (up to 50 minutes)" to `/check/`.

- [ ] **Step 1: Write the failing tests** — one per verdict line above; dev server: `/api/check/ping` answers `{ ok: true }`; e2e: "Run the check" on the dev server shows "4 of 4 checks passed."
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` and the e2e file — Expected: PASS.
- [ ] **Step 5: Commit** "Check your school network on the For teachers page".

### Task 14: Tell Roy

**Files:**
- Modify: `public/teachers.html`, `public/app/teachers-page.js`
- Create: `public/app/tell-roy.js`
- Test: `tests/client/tell-roy.test.ts`, `tests/e2e/teacher.e2e.ts`

**Interfaces:**
- Produces:
  - `<form name="tell-roy" method="POST" data-netlify="true" netlify-honeypot="bot-field">` with `<input type="hidden" name="form-name" value="tell-roy">`, fields `word` (input), `message` (textarea), `from` (input), and a hidden `bot-field` trap field (not "company": browsers autofill that name).
  - `tellRoyBody(form: FormData): string | null` → URL-encoded body; null when `word` and `message` are both blank.
  - `sendTellRoy(fetch, body): Promise<"sent" | "failed">` posting to `/teachers.html` with `Content-Type: application/x-www-form-urlencoded`; ok status → `"sent"`.
  - Texts: blank → "Write a word or a message first."; sent → "Sent. Thank you!" (and the fields are cleared); failed → "That didn't send. Try again in a moment."
- On the dev server the POST gets 405 (static files only): the e2e test routes the POST with `page.route` and checks the body.

- [ ] **Step 1: Write the failing tests** — `tellRoyBody` null when both blank, includes `form-name=tell-roy` otherwise; `sendTellRoy` with a fake fetch; e2e with `page.route("**/teachers.html", …)` returning 200 shows "Sent. Thank you!", and with 500 shows the failure line.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** "Tell Roy, through Netlify Forms".

**Checkpoint: Part 2 review.** Give Roy the exact clicks to turn on form detection (Project configuration → Forms → Enable form detection, then Deploys → Trigger deploy) and the form notification (Forms → Form notifications → Add notification → Email notification → his address, form `tell-roy`). Send one test message on the preview; tell Roy what Netlify shows with it (IP, browser) so the privacy wording matches. Roy tries part 2.

## Part 3: Calm in the lesson

### Task 15: Players first in the control panel

**Files:**
- Modify: `public/app/render-control.js`, `public/app/panel-page.js`, `public/app/style.css`
- Test: `tests/client/render-control.test.ts`

**Interfaces:**
- Produces: `ControlUi` gains `settingsOpen?: boolean`. While running, `renderControl` puts the status, then the players, then `<details class="locked-settings"${open}><summary>Settings (locked during a game)</summary>…the Settings fieldset…</details>`, then Look, in one column. Otherwise today's layout. `panel-page.js` reads the fold's `open` before each redraw, like `moreOpen`.

- [ ] **Step 1: Write the failing tests**
  - `while a game runs the players come before the settings`: `indexOf("ctl-players") < indexOf("locked-settings")`, and the details has no `open`.
  - `with settingsOpen the locked settings fold is open`.
  - `in the lobby the order is today's`: settings before players, no `locked-settings`.
- [ ] **Step 2: Run** `npx tsx --test tests/client/render-control.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — Expected: PASS. Screenshot the panel on a phone (390×844) during a game.
- [ ] **Step 5: Commit** "Players first in the control panel during a game".

### Task 16: Rename or remove from the waiting screen

**Files:**
- Modify: `public/app/render-circle.js`, `public/app/render-projector.js`, `public/app/host-page.js`, `public/app/style.css`
- Test: `tests/client/render-circle.test.ts`, `tests/client/render-projector.test.ts`, `tests/e2e/teacher.e2e.ts`

**Interfaces:**
- Produces:
  - `CircleOptions` gains `seatButtons?: boolean`: each seat then also carries `data-seat="<escaped pid>" role="button" tabindex="0" aria-label="Change <escaped name>"`. Only the host's lobby passes it.
  - `ProjectorUi` gains `nameBox?: { pid: string, armed: boolean, error: string } | null`. The lobby then renders, at that seat, `<div class="name-box" data-name-box>` with an `<input data-name-input maxlength="16" aria-label="New name">`, buttons `data-name-save` "Save", `data-name-remove` "Remove" (armed: "Really remove?"), `data-name-close` "Close", and the error line.
  - `host-page.js` keeps `nameBox` and the input's text and focus across draws (as `panel-page.js` does for `input.rename`). Opening uses `pointerdown` on `[data-seat]` and `keydown` Enter/Space. Save sends `rename`; a `result` with `ok: false` sets `error` to "That name isn't allowed."; Remove sends `kick` on the second click within `KICK_CONFIRM_MS` (3000). Esc and Close shut it; it shuts when the pid leaves the view.
  - The host page now handles `result` messages (only while a name box is open).

- [ ] **Step 1: Write the failing tests**
  - Circle: with `seatButtons` a seat has `data-seat` and `role="button"`; without it, neither. A name with `"` or `<` is escaped in both places.
  - Projector: with `nameBox`, the box holds the player's name in the input and the three buttons; `armed` reads "Really remove?".
  - E2e `a click on a name while players join is not lost`: start 10 bot joins 150 ms apart; click the first name during them; the box is open, and typing "Sam" survives the next 5 views; Save → the seat reads "Sam".
  - E2e `Remove takes two clicks`: one click → "Really remove?"; second → the seat is gone and that student's page says "You were removed from this game".
  - E2e `a refused name shows in the box`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` and `npm run test:e2e` — Expected: PASS.
- [ ] **Step 5: Commit** "Click a name on the waiting screen to rename or remove it".

### Task 17: A time hint on Sudden death

**Files:**
- Modify: `public/app/host-bar.js` (`suddenDeathButton`)
- Test: `tests/client/host-bar.test.ts`, `tests/client/render-control.test.ts`

**Interfaces:**
- Produces:
  - `suddenHint(stillIn: number): string` with the spec's table: 2–6 "About 1 min", 7–12 "About 2 min", 13–16 "About 3 min", 17–21 "4–6 min", 22–27 "6–8 min", 28–32 "8–10 min"; anything else "".
  - `stillIn(view): number` = players with `alive === true` and not `spectator`.
  - The armed label is `"Sudden death now? " + hint` (just "Sudden death now?" when the hint is ""). The unarmed and waiting labels are unchanged.

- [ ] **Step 1: Write the failing tests** — each table edge (2, 6, 7, 12, 13, 16, 17, 21, 22, 27, 28, 32, 1, 33); the armed button with 15 still in reads "Sudden death now? About 3 min" in both the bar and the panel.
- [ ] **Step 2: Run** `npx tsx --test tests/client/host-bar.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** "Sudden death says roughly how long it will take".

### Task 18: Documents and screenshots

**Files:**
- Modify: `README.md`, `CLAUDE.md`, `docs/improvements.md`, `scripts/screenshots.ts`, `docs/screenshots/`

- [ ] **Step 1: README.** A new part "Sharing Wordfire with colleagues" after Step 3: add `HOST_LINK_SECRET` (exact clicks, at least 16 characters, four words and a number), the link `https://wordfire.netlify.app/host#<secret>`, what a teacher sees, and changing it if it leaks (it signs out teachers only). Update "Running a lesson" (Create screen, Practice never remembered, Copy link, the name box, Sudden death's hint, the demo), the phone control, "What Wordfire counts" (demo rooms never counted, and the spec's privacy sentences), and the passcode's place behind "I have the host passcode".
- [ ] **Step 2: CLAUDE.md.** Under Hosting: the host link and the teacher key. In Privacy: the spec's line with "Roy approved this wording on 10 December 2026." The new files under Code. The design under "Design and plans". "Where the game stands" once merged.
- [ ] **Step 3: improvements.md.** Mark the Mode/Setup lost-click note as rarer now, and this work done.
- [ ] **Step 4: Screenshots.** `scripts/screenshots.ts` gains the welcome (closed and open), the Create card, card 3, the demo strip, the name box, the panel during a game on a phone, and `/teachers`. Run `npm run screenshots`.
- [ ] **Step 5: Run** `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e` — Expected: all PASS. Commit "Documents and screenshots for the teacher side", push.

**Checkpoint: Part 3 review, then the whole branch.** Roy tries part 3 on the preview. After a whole-branch review, Roy merges on an evening with no lessons the next morning, after `/api/health` shows `"rooms":0`.
