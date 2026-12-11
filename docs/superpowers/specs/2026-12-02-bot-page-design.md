# The bot page (a test tool)

Approved by Roy in chat on 2 December 2026.

## Why
Roy wants to feel the lag himself before we fix it: a game full of players he can watch on the projector, while he plays as one student on a real school laptop. Today's bots (`npm run load-test`) only run on the local dev server.

## What
A page at `/bots/` on a **deploy preview only**:

- Roy opens a room on the projector as usual (`/host`).
- On any computer he opens `/bots/` and enters:
  - the room code;
  - the host passcode;
  - the number of bots (1 to 30);
  - the speed (Slow, Normal or Fast).

  Then he clicks **Start bots**. **Stop bots** removes them all from the room. It does this the way the control panel's Remove does, with the same passcode, because a student who simply leaves keeps an offline seat. (Changed while building: leaving alone left offline seats.)
- He joins from a school laptop on the normal join page, like a student.

The page checks the passcode by opening a control connection to the room (the same check as the ⚙ control window), and then closes that connection. A wrong passcode or an unknown room gives a plain message. Nothing on the server changes.

## How the bots play
Each bot is an ordinary student connection with the same messages a laptop sends (`join`, `typing`, `submit`). It uses `public/app/net.js`, so it reconnects after Netlify's 30-minute limit.

- **Names:** "Bot Ada", "Bot Ben" and so on, so they're never mixed up with students. Each bot gets an emoji the usual way.
- **Words:** from a copy of the known words (`public/app/bot-words.txt`, written by `npm run build:words`). A bot never repeats its own word. When a word is refused, the bot tries another one once.
- **Its turn:** after a short wait it types its first letters, then answers. About one turn in five it gives up after a few letters and lets the bomb go off, so hearts are lost and some bots go out.
- **Answering silently:** when it isn't its turn and silent answers are on, a bot sometimes answers silently, as students do. A ghost bot sometimes answers as a ghost.
- **Speeds** (wait before answering on its turn, and the chance of a silent or ghost answer per prompt):

  | Speed | Wait on its turn | Silent or ghost answer |
  |---|---|---|
  | Slow | 3 to 6 s | 1 in 5 |
  | Normal | 1.5 to 4 s | 1 in 3 |
  | Fast | 0.8 to 2 s | 1 in 2 |

- **Play again:** after the results the bots simply wait in the lobby for the next game.

## Keeping it off the live game
- The production build removes `public/bots/` (`[context.production]` in `netlify.toml`), so `wordfire.netlify.app/bots/` doesn't exist. Only deploy previews and the local dev server have it.
- Even on a preview it needs the host passcode. A student could still write their own bot script, as they could today; the page adds no new risk.
- No logging, no storage. The passcode lives only in the page while it's open.

## Not changed
No game rules, no server code, no projector or laptop screens.

## Tests
- **Unit tests (the bots' brain, a pure module):**
  - picking words that fit each prompt type, never one the bot has already used;
  - acting once per turn;
  - the fail rate;
  - silent and ghost answers;
  - doing nothing outside play.
- **A check that the production build removes `public/bots/`.**
- **An end-to-end test:**
  - a wrong passcode shows the plain message;
  - three bots join a room and appear on the projector;
  - they answer in a Classic game;
  - Stop makes them leave.
