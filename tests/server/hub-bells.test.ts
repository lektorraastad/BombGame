// The hub plays the real waits (src/engine/bells.ts): the first turn waits for the game start's bell
// and the first Sudden death turn for its bell, on every screen, whatever the projector's sound does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Hub } from "../../src/server/hub.ts";
import type { Conn } from "../../src/server/hub.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import { makeDeps, makeTestChecker, fixturePrompts, fixtureBlocked } from "../engine/helpers.ts";

const PASS = "secret";
const tick = () => new Promise<void>((r) => setImmediate(r));

type FakeConn = { msgs: any[]; send(m: object): void; views(): any[]; last(t: string): any };

function setup() {
  const { deps, clock } = makeDeps(3);
  // No `bells`: the hub's default is the real waits.
  const hub = new Hub({
    deps,
    words: { checker: makeTestChecker(), bank: createPromptBank(fixturePrompts), blockedNames: fixtureBlocked, rarity: () => 1 },
    passcode: PASS,
  });
  const connect = (): FakeConn => {
    const fc = { msgs: [] as any[] } as FakeConn;
    const conn: Conn = { send: (text) => fc.msgs.push(JSON.parse(text)), close: () => {} };
    const h = hub.connect(conn);
    fc.send = (m) => h.message(JSON.stringify(m));
    fc.views = () => fc.msgs.filter((m) => m.t === "view").map((m) => m.view);
    fc.last = (t) => fc.msgs.filter((m) => m.t === t).at(-1);
    return fc;
  };
  return { hub, clock, connect };
}

async function game(settings: Record<string, unknown>) {
  const { clock, connect } = setup();
  const host = connect();
  host.send({ t: "create", passcode: PASS, token: "host-tab" });
  await tick();
  const code = host.last("welcome").code;
  const players: FakeConn[] = [];
  for (const nickname of ["Ola", "Kari", "Nora", "Emil"]) {
    const c = connect();
    c.send({ t: "join", code, token: `tok-${nickname}`, nickname });
    await tick();
    players.push(c);
  }
  host.send({ t: "cmd", cmd: "settings", settings });
  host.send({ t: "cmd", cmd: "start" });
  await tick();
  return { clock, host, players };
}

test("the hub holds the first turn for the game start's bell; the views say how long", async () => {
  const { clock, host, players } = await game({ mode: "classic", timerStyle: "hidden" });
  const v = host.views().at(-1);
  assert.equal(v.phase, "playing");
  assert.equal(typeof v.mode.current, "string", "the arrow knows who starts");
  assert.equal(v.startsInMs, 1320);
  assert.equal(v.prompt, null);
  assert.equal(v.turnElapsedMs, undefined, "a held turn has no age: the flame doesn't grow yet");
  const starter = players.find((p) => p.last("welcome").pid === v.mode.current)!;
  assert.equal(starter.views().at(-1).me.isOn, false);
  assert.equal(starter.views().at(-1).startsInMs, 1320);

  await clock.advance(1320);
  const after = host.views().at(-1);
  assert.equal(after.startsInMs, undefined);
  assert.ok(after.prompt, "the letters come with the bell");
  assert.equal(after.turnElapsedMs, 0, "the turn's age starts on the bell");
  assert.equal(starter.views().at(-1).me.isOn, true);
});

test("the hub holds the first Sudden death turn for its bell", async () => {
  const { clock, host } = await game({ mode: "classic", timerStyle: "hidden" });
  await clock.advance(1320);
  host.send({ t: "cmd", cmd: "suddenDeath" });
  await tick();
  const v = host.views().at(-1);
  assert.equal(v.suddenDeath, true);
  assert.equal(v.startsInMs, 1830);
  assert.equal(v.prompt, null);
  assert.ok(v.moments.some((m: any) => m.kind === "sudden-death"));
  assert.ok(v.players.every((p: any) => p.lives === 1));
  await clock.advance(1830);
  assert.ok(host.views().at(-1).prompt);
  assert.equal(host.views().at(-1).startsInMs, undefined);
});
