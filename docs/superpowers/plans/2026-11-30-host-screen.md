# Batch 9: the host screen. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A polished `/host` page with "Remember me", Start on the lobby bomb with Mode and Setup in the corner, a host bar that hides after 2 s, a tidied control window, and remembered choices per host computer.

**Architecture:** The server gets a stateless host key (an HMAC made from `HOST_PASSCODE`) as a second way to prove "I'm the host". The engine's projector view gets a small `setup` block in the lobby. Everything else is the browser: pure renderers and pure helper modules (tested with `node:test`), wired in `host-page.js`, `control-page.js` and `panel-page.js`.

**Tech stack:** TypeScript engine and server (Node 24, `node:crypto`), plain ES modules in `public/app/` with JSDoc types, `node:test` unit tests run by `tsx`, Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-11-30-host-screen-design.md` (approved by Roy, 30 November 2026). Mockups in `docs/superpowers/specs/2026-11-30-host-screen-mockups/`. Batch 10 (`2026-11-30-polish-design.md`, plan `2026-11-30-polish.md`) comes after this plan on the same branch.

## Global constraints
- No game-rule changes and no new settings.
- The projector and the ⚙ overlay never show scores, ghost points, tokens, the passcode or the host key.
- The passcode is never stored in the browser, logged or sent to clients. The host key is never logged, never sent to a student and never shown; it goes only to the browser that asked, in `welcome`.
- Changing `HOST_PASSCODE` makes every host key invalid. Keys expire after 365 days.
- "Remember me on this computer" is off by default.
- The bar hides after **2 s** without mouse movement: at the bottom centre during a game and at the top centre after it. It stays while the mouse is over it, a button in it has the focus, or the game is paused.
- End game needs a second click ("Really end?"), disarmed after 3 s like Kick.
- Remembered choices: only mode, setup and theme, in `localStorage`. Custom is never remembered (the last named setup, else Normal). Blocked storage means today's defaults and no error.
- The host page and `/control` sign-in are always in the Workshop theme, like the join page.
- Every colour comes from the theme variables in `themes.css`. `bomb.js` is not touched.
- Test-first: watch each new test fail before writing the code.
- Run before each commit: `npm test` and `npx tsc -p tsconfig.json`. A fresh session runs `npm install` first.

## Review focus
1. **An old or forged key:** a host key made with a different passcode, a key older than 365 days or a cut-off key is refused with `bad-host-key`, counts as a wrong attempt, and the page forgets it and shows the passcode box again. Tests in Task 1 and Task 5.
2. **No passcode set on the server (`HOST_PASSCODE` empty) and a stored key:** refused with `no-passcode-set`, never accepted. Test in Task 1.
3. **Start pressed with 1 player, or twice quickly:** with 1 player the bomb is disabled and nothing is sent. A second click sends a second `start`, which the engine already refuses (`already-running`), and the page shows no error for it. Tests in Task 4 and Task 5.
4. **Storage blocked or holding junk** (`localStorage` throws, or the choices are `{"mode": 5}`): the page works with today's defaults, and junk values are never sent as settings. Test in Task 3.
5. **The mouse resting on the bar when it should hide:** the bar stays while hovered or focused, then hides 2 s after the mouse leaves. A paused game keeps it showing, and Resume starts the 2 s again. Test in Task 3.

---

### Task 1: The host key on the server

**Files:**
- Modify: `src/server/passcode.ts`, `src/server/protocol.ts`, `src/server/hub.ts`
- Modify: `public/app/render-player.js` (the `REASONS` table)
- Test: `tests/server/hub.test.ts`, `tests/server/protocol.test.ts`

**Interfaces:**
- Produces in `passcode.ts`:
  - `makeHostKey(passcode: string, now: number, random: Buffer): string`
  - `hostKeyValid(key: string, passcode: string, now: number): boolean`
  - `HOST_KEY_MAX_AGE_MS = 365 * 24 * 3600 * 1000`
- Produces in the protocol:
  - `create` takes `{ passcode, remember?: boolean }` or `{ hostKey }`;
  - `host` and `control` take `hostKey` as a third way, beside `hostToken` and `passcode` (with `remember?: boolean` on the passcode form);
  - `welcome` gains `hostKey?: string`;
  - new error reason `"bad-host-key"`.

- [ ] **Step 1: Write the failing tests**
  - `hub.test.ts`:
    - "makeHostKey and hostKeyValid: a key is valid for its passcode only, and not after 365 days". Make a key with passcode `"test"` at `now = 1_000`. Assert: valid at `now + 1000` with `"test"`; invalid with `"other"`; invalid at `now + HOST_KEY_MAX_AGE_MS + 1`; invalid when the last character is changed; invalid for `""` and for `"v1.x.y"`.
    - "create with remember returns a hostKey in welcome; without remember it doesn't". Assert `welcome.hostKey` matches `/^v1\.[0-9a-z]+\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/`.
    - "create with a valid hostKey makes a room, and its welcome has no new hostKey".
    - "a hostKey made with another passcode is refused with bad-host-key and counts as a wrong attempt": 5 bad keys, then the 6th gives `too-many-attempts`.
    - "host and control with a valid hostKey reattach without the passcode".
    - "a hostKey with no passcode configured is refused with no-passcode-set".
    - "the hostKey never appears in a view or in any message to a player". Scan every message the projector, overlay and player fakes received for the key string.
  - `protocol.test.ts`:
    - "create, host and control accept hostKey (1 to 200 chars) and remember (boolean only)";
    - "a remember that is not a boolean is dropped, and a hostKey over 200 chars makes the message null".

- [ ] **Step 2: Run them and see them fail**
  Run: `npx tsx --test tests/server/hub.test.ts tests/server/protocol.test.ts`. Expected: FAIL (`makeHostKey` is not exported, and the messages don't validate).

- [ ] **Step 3: Implement**
  - **Key format:** `v1.<issued ms, base 36>.<16 random bytes, base64url>.<mac>`.
  - **The mac:** base64url of HMAC-SHA256 over the text `v1.<issued>.<random>`, keyed with `sha256("wordfire host key\n" + passcode)`. Compare with `timingSafeEqual` after a length check.
  - **Age:** the key is invalid when `issued > now + 60_000` or `now - issued > HOST_KEY_MAX_AGE_MS`.
  - **Protocol:** `HOST_KEY_MAX = 200`; `remember` is kept only when it is `true`.
  - **Hub:**
    - add `private keyOk(c, key): boolean` beside `passcodeOk`, using the same limiter. A wrong key calls `limiter.fail` and sends `{ t: "error", reason: "bad-host-key" }`;
    - in `create`, `host` and `control`, a correct passcode with `remember: true` adds `hostKey: makeHostKey(this.passcode, now, randomBytes(16))` to the welcome's extra fields;
    - log `"wrong-host-key"`, never the key.
  - **`REASONS`:** add `"bad-host-key": "This computer isn't remembered any more. Type the passcode"`.

- [ ] **Step 4: Run the tests, then all of them**
  Run: `npx tsx --test tests/server/hub.test.ts tests/server/protocol.test.ts`, then `npm test` and `npx tsc -p tsconfig.json`. Expected: all pass.

- [ ] **Step 5: Commit** ("Host key: remember a host computer without storing the passcode").

### Task 2: The lobby's setup in the projector view

**Files:**
- Modify: `src/engine/views.ts`
- Test: `tests/engine/views.test.ts`

**Interfaces:**
- Produces: `ProjectorView.setup?: LobbySetup`, present only in the lobby:
  ```ts
  type LobbySetup = { mode: string; preset: string; band: string; startLives: number; timerStyle: string;
                      fuseMin: number; fuseMax: number; turnTime: number; roundTime: number };
  ```
  Values come from `room.settings`. A key the current mode doesn't declare is read from the settings anyway; the client uses only the ones that fit the mode.

- [ ] **Step 1: Write the failing tests**
  - "projector view: setup in the lobby with mode, preset and the setup's values; none while playing or on the results". Use a lobby with Gentle and assert `setup.preset === "gentle"`, `setup.band === "easy"` and `setup.startLives === 3`.
  - "setup carries no score, token or player data": its keys are exactly the nine above.
- [ ] **Step 2: Run and see them fail.** Run: `npx tsx --test tests/engine/views.test.ts`.
- [ ] **Step 3: Implement** in `projectorView` with `if (room.phase === "lobby")`.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** ("Projector view: the lobby's setup for the corner controls").

### Task 3: Pure helpers for the host page (memory, setup line, bar)

**Files:**
- Create: `public/app/host-memory.js`, `public/app/host-bar.js`
- Test: `tests/client/host-memory.test.ts`, `tests/client/host-bar.test.ts`

**Interfaces:**
- Produces in `host-memory.js` (`store` is `{ getItem, setItem, removeItem }`, and every call is wrapped in `try`):
  - `HOST_KEY_STORE = "wordfire.hostKey"` and `CHOICES_STORE = "wordfire.hostChoices"`;
  - `readHostKey(store): string | null`, `saveHostKey(store, key: string): void` and `forgetHostKey(store): void`;
  - `readChoices(store): { mode: "classic" | "everyone", preset: "gentle" | "normal" | "fast", theme: string } | null`. It returns null for anything missing or junk; a theme must be one of `THEME_IDS` from `theme.js`;
  - `rememberChoices(store, setup: LobbySetup, theme: string): void`. It writes mode and theme, and the preset only when it is not `"custom"`; the stored preset stays otherwise, else `"normal"`;
  - `choicesMessage(choices): { t: "cmd", cmd: "settings", settings: { mode, preset, theme } } | null`.
- Produces in `host-bar.js`:
  - `HIDE_MS = 2000` and `END_CONFIRM_MS = 3000`;
  - `barShown(s: { now: number, movedAt: number, hovered: boolean, focused: boolean, paused: boolean }): boolean`;
  - `setupLine(setup: LobbySetup | undefined): string`;
  - `renderHostBar(view, ui: { endArmed: boolean, soundText: string }): string`. It returns `""` in the lobby, and is pure and escaped like the other renderers.

- [ ] **Step 1: Write the failing tests**
  - **host-memory:**
    - "a stored key round-trips and is forgotten";
    - "readChoices returns null for nothing, junk JSON, an unknown mode, preset or theme, and when getItem throws";
    - "rememberChoices keeps the last named preset after a Custom game, and stores normal when there never was one";
    - "choicesMessage(null) is null; otherwise a settings command with exactly mode, preset and theme".
  - **host-bar:**
    - "barShown: shown for 1999 ms after a move, hidden at 2000 ms, always while hovered, focused or paused";
    - "setupLine":
      - classic and gentle (hidden fuse) gives `"Mostly easy letters · 3 lives · 15–40 s"`;
      - classic and normal with `timerStyle: "visible"` gives `"Mixed letters · 2 lives · 12 s turns"`;
      - everyone and fast gives `"Mixed letters · 2 lives · 10 s rounds"`;
      - custom gives `"Custom settings"`;
      - `startLives: 1` gives `"1 life"`.
  - **renderHostBar:**
    - playing: Pause, Skip letters, End game, More settings and Sound, in that order, with `data-cmd` on Pause, Skip and End, `data-more` and `data-sound`;
    - paused: Resume in Pause's place;
    - `endArmed`: the End button reads "Really end?" and has class `armed`;
    - results: Play again, then Show words (left out once `results.step === "words"`), More settings and Sound, with the class `host-bar top`;
    - lobby: `""`;
    - the bar never contains a digit from a score: render a view whose players have `score: 987` and assert `"987"` is absent.
- [ ] **Step 2: Run and see them fail.** Run: `npx tsx --test tests/client/host-memory.test.ts tests/client/host-bar.test.ts`.
- [ ] **Step 3: Implement both modules.**
  - Band wording: `easy` → "Mostly easy letters", `normal` → "Mixed letters", `hard` → "Hard letters", `rising` → "Letters that get harder".
  - The bar's outer element is `<div class="host-bar${top ? " top" : ""}" role="toolbar" aria-label="Game controls">`.
- [ ] **Step 4: Run `npm test` and the type check.** Expected: PASS.
- [ ] **Step 5: Commit** ("Host page helpers: remembered choices, the setup line and the bar").

### Task 4: The lobby: Start on the bomb, Mode and Setup in the corner

**Files:**
- Modify: `public/app/render-circle.js` (a new `CircleOptions.start`), `public/app/render-projector.js` (`lobby()`), `public/app/style.css` (the lobby section)
- Test: `tests/client/render-projector.test.ts`, `tests/client/render-circle.test.ts`

**Interfaces:**
- Consumes: `setupLine` (Task 3) and `view.setup` (Task 2).
- Produces:
  - `CircleOptions.start?: { ready: boolean }`. When set, the circle's centre is `<button type="button" class="circle-centre bomb-start" data-start aria-label="Start game">` (with `disabled` when not ready) in place of the `div`;
  - `ProjectorUi.lobbyHover?: boolean` (the page sets it while the mouse is over the bomb);
  - `ProjectorUi.soundText?: string`.

- [ ] **Step 1: Write the failing tests** (`render-projector.test.ts`)
  - "lobby with 2 or more players: the bomb is an enabled Start button with CLICK TO and START tiles";
  - "lobby with 0 or 1 player: the button is disabled and the label reads WAITING FOR 2";
  - "lobby corner: Mode (Classic, Everyone at once) and Setup (Gentle, Normal, Fast) as `aria-pressed` buttons with `data-mode` and `data-preset`, the pressed ones matching `view.setup`, and the setup line under them";
  - "Custom: no setup button pressed and the line says Custom settings";
  - "lobby right corner: N joined, a More settings button (`data-more`) and the sound button (`data-sound`) with `ui.soundText`";
  - "the credits move to the top-left (class `p-credits top`)";
  - "lobbyHover lights the lobby bomb";
  - "no lobby control carries a score, token or passcode" (a view with junk `score`, `hostToken` and `passcode` fields; none of their values appear).
  - `render-circle.test.ts`: "start renders the centre as a button and escapes nothing new". The centre HTML is still the caller's trusted string.
- [ ] **Step 2: Run and see them fail.** Run: `npx tsx --test tests/client/render-projector.test.ts tests/client/render-circle.test.ts`.
- [ ] **Step 3: Implement**
  - The centre is `<div class="p-ask">CLICK TO</div><div class="p-prompt">${tiles("START", "start-tiles")}</div>`, or `WAITING FOR 2` with `start-tiles waiting`.
  - The lobby's bomb is `{ ...UNLIT, lit: ui.lobbyHover === true }`.
  - CSS:
    - `.bomb-start` resets the button look;
    - `:hover`/`:focus-visible` gives `scale(1.05)` and a soft ring in `--spark`;
    - `prefers-reduced-motion` keeps the ring with no scale;
    - `.start-tiles .tile` uses `--spark` with `--tile-ink`, and `.waiting` uses `--muted`;
    - the lobby bomb is `41cqh` with one ring and `34cqh` with two;
    - the corners are `.p-corner.left` and `.p-corner.right`, with the segmented buttons as raised tiles like the control panel's setup buttons.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** ("Lobby: Start on the bomb, Mode and Setup in the corner").

### Task 5: The host page: sign-in, remembered computer, bar and wiring

**Files:**
- Modify: `public/host.html`, `public/app/host-page.js`, `public/app/style.css` (the host page and `.host-bar` sections)
- Test: `tests/e2e/game.e2e.ts` (in Task 8); the pure parts are tested in Tasks 3 and 4.

**Interfaces:**
- Consumes: Tasks 1, 3 and 4.
- Produces these DOM ids, used by the e2e tests:
  - sign-in: `#signin-first`, `#signin-back`, `#passcode`, `#remember`, `#createbtn`, `#createerror`;
  - links: `#reconnect-link`, `#forget-link`;
  - reconnect form: `#rejoinform`, `#rejoincode` with `#rejoin-slots`, `#rejoinpass` (hidden when remembered), `#rejoinbtn`, `#rejoinerror`;
  - game screen: `#projector`, `#hostbar`, `#overlay`, `#overlay-window` (the "Open in its own window" link in the overlay header).
  - `#toolbar`, `#overlaybtn` and `#windowbtn` are removed.

- [ ] **Step 1: Markup.**
  - `host.html` uses the join page's two-column `joinpage` layout:
    - left: `#joinlogo`, `#joinbomb` from `joinExample()` (`join-form.js`) and the line "Open this page on the screen the class can see.";
    - right: a card with the two sign-in states.
  - The first state has the "For teachers" tag, the "Host passcode" box, the "Remember me on this computer" tick box (unticked), the Create a room button, and links to Reconnect and "Join as a player" (`/`).
  - The second state has "Welcome back", "This computer is remembered, so you don't need the passcode.", Create a room, and links to Reconnect and "Forget this computer".
  - Reconnect opens the code slots (`codeSlots`, `cleanCode`) in the same card.
  - `<html data-theme="workshop">` until a room exists.
- [ ] **Step 2: Sign-in wiring**
  - On load, `readHostKey(localStorage)` picks the state.
  - Create sends `{ t: "create", token, ...(key ? { hostKey: key } : { passcode, remember: tick.checked }) }`. Reconnect does the same with `t: "host"` and the code.
  - On `welcome` with `hostKey`, call `saveHostKey`. On error `bad-host-key`, call `forgetHostKey`, switch to the first state and show the reason.
  - "Forget this computer" calls `forgetHostKey` and switches to the first state.
- [ ] **Step 3: Remembered choices.**
  - On the first lobby `view` after a `welcome` from **create** (not after a reconnect or refresh), send `choicesMessage(readChoices(localStorage))` once, when not null.
  - On each lobby view, and when `start` is sent, call `rememberChoices(localStorage, view.setup, view.theme)`.
- [ ] **Step 4: Lobby clicks.** One delegated `click` listener on `#projector`:
  - `[data-start]:not([disabled])` sends `{ t: "cmd", cmd: "start" }`;
  - `[data-mode]` sends the settings command `{ mode }`, and `[data-preset]` sends `{ preset }`;
  - `[data-more]` opens the overlay;
  - `[data-sound]` cycles the sound.
  - The `ui.lobbyHover` flag follows `pointerover`/`pointerout`/`focusin`/`focusout` on `.bomb-start` and redraws.
  - An `already-running` error while hosting is ignored silently, as other non-fatal errors already are.
- [ ] **Step 5: The bar**
  - `#hostbar` is filled with `renderHostBar(view, { endArmed, soundText })` on every draw.
  - It is shown or hidden by toggling the class `hidden` from `barShown`. A 250 ms check, plus `pointermove`/`pointerdown`/`keydown` on the document, update `movedAt`.
  - Clicks: `[data-cmd]` sends the command. `end` goes through `kickClick`-style arming (first click arms, `END_CONFIRM_MS` disarms, second click sends). `[data-more]` opens the overlay and `[data-sound]` cycles the sound.
  - CSS: `.host-bar` is fixed at the bottom centre (`.top` at the top centre), with buttons as in `g-playing-15.jpg`. `.hidden` sets `opacity: 0`, moves it 12 px off and sets `pointer-events: none`, with a 250 ms transition that is off under reduced motion.
  - With more than 20 seats, `.p-examples` gets `transform: translateY(-<bar height>)` while `body.bar-shown` is set.
- [ ] **Step 6: The overlay** opens from More settings as today. Its header gets `#overlay-window` ("Open in its own window"), which runs today's `windowbtn` code.
- [ ] **Step 7: Run `npm test` and the type check, then try it by hand.** Run `npm run dev` (passcode `test`) and work through this list:
  - sign in with and without Remember me;
  - Forget this computer;
  - Start disabled at 1 player;
  - change Mode and Setup;
  - start a game, then hide and show the bar;
  - End game with a double click;
  - Play again and Show words at the top.
- [ ] **Step 8: Commit** ("Host page: sign-in card, Remember me, Start on the bomb, the host bar").

### Task 6: The `/control` sign-in card

**Files:**
- Modify: `public/control.html`, `public/app/control-page.js`, `public/app/style.css`

**Interfaces:**
- Consumes: `readHostKey`, `saveHostKey` and `forgetHostKey` (Task 3), and the `control` message with `hostKey` (Task 1).
- Produces these DOM ids: `#code` with `#code-slots`, `#passcode` (hidden when remembered), `#remember`, `#controlbtn`, `#controlerror`.

- [ ] **Step 1:** The markup uses the host page's card: room-code slots, the passcode box only without a stored key, the Remember me tick box, and "Open control panel". A window opened from the overlay (`?code=` plus the host token in `sessionStorage`) still connects at once, as today.
- [ ] **Step 2:** The connect logic is the same as Task 5 Step 2 for the `control` message.
- [ ] **Step 3: Run `npm test` and the type check.** By hand at phone size: sign in, remembered, forget.
- [ ] **Step 4: Commit** ("Control sign-in: the card look and Remember me").

### Task 7: The control window, tidied

**Files:**
- Modify: `public/app/render-control.js`, `public/app/panel-page.js`, `public/app/style.css` (the `.ctl` section)
- Test: `tests/client/render-control.test.ts`

**Interfaces:**
- Produces:
  - `renderControl(view, ui)` keeps its signature and `ControlUi`, adding `endArmed?: boolean`;
  - the markup is `.ctl-top` (logo, `Room XQUY`, the phase tag, and the phase's buttons) and then `.ctl-cols`, which holds `.ctl-left` (settings) and `.ctl-right` (status and players);
  - buttons keep `data-cmd`, `data-preset`, `data-copy-words` and `data-action`.

- [ ] **Step 1: Write the failing tests**
  - "phase tags": lobby gives "Waiting to start", playing gives "Playing", paused gives "Paused", results gives "Game over".
  - "only the buttons for now, never disabled":
    - lobby: Start game and Lock room;
    - playing: Pause, Skip letters, End game and Lock room;
    - paused: Resume, Skip letters, End game and Lock room;
    - results: Play again, Show words (left out on the words step) and Copy words;
    - `[disabled]` count is 0 outside the settings fieldset.
  - "Lock room becomes Unlock room when locked".
  - "End game arms: `endArmed` shows Really end?".
  - "two columns: settings before players in the markup".
  - "the overlay still has no Score or Ghost points column" (keep the existing test).
  - "Rename and Kick buttons carry class `row-action`".
- [ ] **Step 2: Run and see them fail.** Run: `npx tsx --test tests/client/render-control.test.ts`.
- [ ] **Step 3: Implement**
  - `renderControl` builds the top bar and the two columns.
  - `panel-page.js` arms End like Kick, sharing `END_CONFIRM_MS` from `host-bar.js`.
  - CSS:
    - `.ctl-cols` is a two-column grid above 900 px and stacks below it;
    - `.row-action` is hidden until `tr:hover`, `tr:focus-within` or `(hover: none)`.
- [ ] **Step 4: Run `npm test`.** Fix any existing control tests that pinned the old disabled buttons, to the new rule.
- [ ] **Step 5: Commit** ("Control window: top bar, the buttons for now, two columns").

### Task 8: End to end, screenshots and docs

**Files:**
- Modify: `tests/e2e/game.e2e.ts`, `scripts/screenshots.ts`, `README.md`, `CLAUDE.md`, `docs/improvements.md`

- [ ] **Step 1: Update the e2e helpers**
  - Creating a room fills `#passcode` and clicks `#createbtn`.
  - Starting clicks `#projector [data-start]`, not the overlay's Start.
  - Tests that opened the overlay click `#projector [data-more]` in the lobby, or move the mouse and click `#hostbar [data-more]` in a game.
  - The tests that used `#toolbar button` as an obstacle use `#hostbar` and the lobby corners instead.
  - The Show-words test waits for `showWords` to disappear, not to be disabled.
- [ ] **Step 2: New e2e tests**
  - "Remember me: a second visit needs no passcode; Forget this computer asks again; a key from another passcode is refused".
  - "Start is the bomb: disabled at 1 player, Enter on the focused bomb starts a game with 2".
  - "the corner's Setup and Mode change the settings, and a new room on the same browser starts with them".
  - "the host bar hides 2 s after the mouse stops, sits at the bottom in a game and at the top on the results, and End game needs two clicks".
  - "with the bar showing at 1920×1080, nothing private is on the projector and the bar covers no seat with 15 and 30 players".
- [ ] **Step 3: Run `npm run test:e2e`.** Expected: all pass. Then run `npm run screenshots`, add the new pages to it (host sign-in first and back, lobby with corners, a game with the bar, the results with the bar, and the control window lobby and playing), and look at each in the three themes.
- [ ] **Step 4: Docs**
  - README: hosting from the new page, Remember me (tick it only on your own computer; changing `HOST_PASSCODE` in Netlify signs every computer out), and the bar.
  - CLAUDE.md: the passcode rule plus the host key line; batch 9 built, not live.
  - `docs/improvements.md`: anything left over.
- [ ] **Step 5: Commit and push** ("Batch 9: e2e, screenshots and docs").
