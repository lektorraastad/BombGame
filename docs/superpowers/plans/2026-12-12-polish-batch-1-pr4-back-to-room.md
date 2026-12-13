# Polish batch 1, pull request 4: "Back to room" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When the projector tab closed and `/host` is opened again on the same computer while its last room still runs, the card offers **Back to room GTPD** in one click.

**Architecture:** No server change. The host page keeps this computer's last room (code, host token, time) in `localStorage` as well as in the tab's `sessionStorage`. On load, with no room in the tab, a pure helper opens its own connection with that host token (the server treats it as a reconnect, not activity), reads the first view's player count, and closes it. A running room gives the new "back" card; anything else gives today's card and forgets the room.

**Tech Stack:** plain ES modules in `public/app/`, node:test unit tests via tsx, Playwright e2e against `scripts/dev-server.ts`.

**Spec:** `docs/superpowers/specs/2026-12-12-polish-batch-1-design.md` (item 2 and "Back to room" under the decisions), from `docs/polish/handover-polish.md` "Ease of use" 1 and `docs/polish/handover-polish-batch-1.md` §4.

## Global Constraints

- No server change (`src/server/` untouched).
- Demo rooms are never remembered. The memory lasts at most 3 hours.
- If the room is gone, the normal card shows with no message about it.
- The card: "Your room GTPD is still running, with 6 students." (code in the spark colour), **Back to room GTPD** full-width yellow (`spark-button`), "Start a new room instead" as a link that opens today's Create card.
- The host token is never shown, logged or put in a URL.
- Storage can be blocked: every read and write goes through `safeStore` and never throws.
- The "For teachers" fix "The projector tab closed" names the new button.

## Review Focus

1. The old projector tab is still open: Back to room adds a second projector for the same room; both keep working (the server allows several host connections).
2. The server can't be reached during the check: after 3 s the normal card shows and nothing is remembered wrongly.
3. The room code now belongs to a different room (the old one closed): the server answers `not-host`; the normal card shows and the memory is cleared.
4. Garbled or foreign `wordfire.lastRoom` content (bad JSON, wrong code, missing token): ignored and removed.
5. The room closes between the check and the click: the Create card says "That room has closed. Create a new one."

---

### Task 1: The pure part, `public/app/host-return.js`, and the "back" card choice

**Files:**
- Create: `public/app/host-return.js`
- Modify: `public/app/host-cards.js` (`chooseCard`)
- Test: `tests/client/host-return.test.ts`, `tests/client/host-cards.test.ts`

**Interfaces — Produces:**
- `LAST_ROOM_STORE = "wordfire.lastRoom"`, `LAST_ROOM_MS = 3 * 60 * 60 * 1000`
- `rememberRoom(store, room: { code: string, hostToken: string }, now: number): void` — stores `{ code, hostToken, at: now }` as JSON.
- `readLastRoom(store, now: number): { code: string, hostToken: string } | null` — null (and removed) when missing, not JSON, code not 4 letters A–Z, token not a non-empty string of at most 200 characters, `at` not a number, or `now - at > LAST_ROOM_MS` (or `at > now + 60000`).
- `forgetLastRoom(store, code?: string): void` — removes it; with `code`, only when the stored code is that one.
- `studentCount(view): number` — `view.players.length` when an array, else 0.
- `checkRoom({ room, token, connect, setTimeout, clearTimeout, timeoutMs = 3000 }): Promise<{ code: string, students: number } | null>` — `connect({ t: "host", code: room.code, token, hostToken: room.hostToken }, onMessage)` returns `{ close() }`; resolves on the first `view` (with `studentCount`), on an `error` (null) or at the timeout (null); always closes the connection once, and resolves once.
- `backLineHtml(code: string, students: number): string` — `Your room <span class="back-code">GTPD</span> is still running, with 6 students.`; 1 → "with 1 student."; 0 → "Your room … is still running." Code escaped.
- `chooseCard` takes `back: boolean`; order: `rejoinOpen` → "rejoin", then `back` → "back", then today's order.

- [ ] Step 1: Write the tests: remember then read gives the room; 3 h + 1 ms later gives null and removes it; at exactly 3 h it still reads; each garbled case above gives null and removes the key; `forgetLastRoom(store, "ABCD")` leaves "WXYZ"; storage that throws never throws (via `safeStore`); `checkRoom` with a fake `connect` resolves `{ code, students: 6 }` on a view with 6 players and closes once, null on `{ t: "error", reason: "no-room" }`, null on `not-host`, null at the timeout (fake timers) and closes, ignores a `welcome` and a second message after resolving, sends exactly the hello above; `backLineHtml` for 6, 1, 0 and an escaped code; `chooseCard` with `back: true` gives "back", but "rejoin" when `rejoinOpen` is also true.
- [ ] Step 2: Run `npm test`; expect the new tests to fail (module missing, `chooseCard` ignores `back`).
- [ ] Step 3: Write `host-return.js` and the `chooseCard` change.
- [ ] Step 4: `npm test` and `npx tsc -p tsconfig.json` pass.
- [ ] Step 5: Commit "Back to room: remember the last room and check it is still running".

### Task 2: The card on `/host`

**Files:**
- Modify: `public/host.html` (new `<section id="card-back">`), `public/app/host-page.js`, `public/app/style.css`
- Test: `tests/e2e/teacher.e2e.ts`

**Interfaces — Consumes:** everything from Task 1.

The card:
```html
<section id="card-back" aria-labelledby="back-heading" hidden>
  <p class="host-tag">For teachers</p>
  <h2 id="back-heading" class="host-welcome">Welcome back</h2>
  <p id="back-line" class="host-note"></p>
  <button id="back-btn" class="spark-button" type="button"></button>
  <p class="host-links"><a id="back-new" href="#">Start a new room instead</a></p>
</section>
```
`.back-code { color: var(--spark); }` (theme name only).

host-page.js:
- `CARDS`/`CARD_IDS` gain "back" → "card-back"; `render()` passes `back: backRoom !== null` and fills `#back-line` (`backLineHtml`) and `#back-btn` ("Back to room GTPD").
- Remembering: on each `welcome`, set `rememberPending = true`; on the next `view`, if `view.demo === true` call `forgetLastRoom(store)`, else `rememberRoom(store, { code, hostToken: sessionStorage HOST_TOKEN }, Date.now())`; then clear the flag.
- `forgetRoom()` also calls `forgetLastRoom(store, code)` and sets `backRoom = null`.
- On load, when the tab has no room (`HOST_CODE`/`HOST_TOKEN` missing) and `readLastRoom` gives one: the host card is `visibility: hidden` while `checkRoom` runs (at most 3 s); a room → `backRoom = { code, students }`, focus `#back-btn`; null → `forgetLastRoom(store)`; then the card shows.
- `#back-btn`: puts the code and token in `sessionStorage` (HOST_CODE, HOST_TOKEN), sets `code` and `startForm = "create"`, disables the button, then `connect({ t: "host", code, token: tabToken("bomb.token"), hostToken })`. If the room has closed meanwhile, today's error path runs (`forgetRoom()` clears `backRoom`, and the Create card says "That room has closed. Create a new one.").
- `#back-new`: `backRoom = null`; when the computer has no key, `passcodeOpen = true` (as a reload of a passcode-made room does); `render()`; focus `#createbtn`. The remembered room stays (the old room keeps running until it idles out) but the card does not come back until the page loads again.

- [ ] Step 1: Write the e2e tests (dev server, remembered computer via the host link): (a) create a room, a student joins, close the projector page, open `/host` in a new page of the same context: `#card-back` shows "Your room XXXX is still running, with 1 student.", the button says "Back to room XXXX", click → the projector shows the code XXXX and the student's name; (b) a stored `wordfire.lastRoom` whose code no room has → the Create card shows with an empty `#createerror` and `wordfire.lastRoom` is gone; (c) a demo is never remembered (start the demo, close the page, reopen → the Create card, no `wordfire.lastRoom`); (d) "Start a new room instead" → the Create card, focused Create button; (e) a reloaded projector tab still reconnects as today (not the back card); (f) at 1366×641 the back card fits without scrolling.
- [ ] Step 2: Run them with `--test-name-pattern`; expect them to fail (no `#card-back`).
- [ ] Step 3: Write the HTML, CSS and host-page.js changes.
- [ ] Step 4: The tests pass; `npm test`, tsc pass.
- [ ] Step 5: Commit "Back to room: the card on /host".

### Task 3: The words for teachers

**Files:**
- Modify: `public/teachers.html` (fix "The projector tab closed"), `README.md` (the line under "The projector tab closes or crashes" and the Create card's links paragraph if needed)
- Test: `tests/client/` a check on `public/teachers.html` (in the existing teachers page test file if there is one, otherwise `tests/client/teachers-text.test.ts`)

New fix text: "Open the host page again on the same computer and click Back to room. On another computer, click Reconnect to a running room and type the code from the students' screens. The game carries on."

- [ ] Step 1: Test that the fix's paragraph contains "Back to room" and "Reconnect to a running room"; watch it fail.
- [ ] Step 2: Change the page and the README.
- [ ] Step 3: `npm test` passes; commit "For teachers: the projector tab fix names Back to room".

## Closing checks

- `npm test`, `npx tsc -p tsconfig.json`, `npm run test:e2e` all pass.
- Screenshots of the back card at 1366×641 and 1920×1080, and with reduced motion (nothing on this card moves).
