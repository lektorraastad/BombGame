import { test } from "node:test";
import assert from "node:assert/strict";
import { createKnockoutMoments, OUT_LEAD_MS, OUT_ENTER_GRACE_MS } from "../../public/app/knockout-moments.js";
import { HEART_DELAY_MS } from "../../public/app/motion.js";

const me = (alive: boolean, over: Record<string, unknown> = {}) => ({ id: "p1", alive, lives: alive ? 1 : 0, ...over });
const view = (alive: boolean, phase = "playing", over: Record<string, unknown> = {}): any => ({ phase, paused: false, me: me(alive), ...over });

function tracker() {
  const clock = { t: 1_000 };
  return { clock, k: createKnockoutMoments(() => clock.t) };
}

test("the last heart is the out screen's lead-in: the heart breaks first, then the screen", () => {
  assert.equal(OUT_LEAD_MS, 1500);
  assert.equal(OUT_ENTER_GRACE_MS, 1000);
  const { clock, k } = tracker();
  k.view(view(true));
  assert.equal(k.outShown(), false);
  k.view(view(false));
  assert.equal(k.outShown(), true);
  assert.equal(k.outLead(), true);
  clock.t += OUT_LEAD_MS - 1;
  assert.equal(k.outLead(), true);
  clock.t += 1;
  assert.equal(k.outLead(), false);
  assert.equal(k.outShown(), true);
});

test("Enter is ignored for the first second of the out screen", () => {
  const { clock, k } = tracker();
  k.view(view(true));
  k.view(view(false));
  assert.equal(k.enterAllowed(), false);
  clock.t += OUT_LEAD_MS + 999;
  assert.equal(k.enterAllowed(), false);
  clock.t += 1;
  assert.equal(k.enterAllowed(), true);
});

test("acknowledge hides the out screen, and more views of the same out student don't bring it back", () => {
  const { clock, k } = tracker();
  k.view(view(true));
  k.view(view(false));
  clock.t += 5000;
  k.acknowledge();
  assert.equal(k.outShown(), false);
  k.view(view(false));
  k.view(view(false, "paused"));
  assert.equal(k.outShown(), false);
});

test("the out screen stays through a pause and up while it isn't acknowledged", () => {
  const { clock, k } = tracker();
  k.view(view(true));
  k.view(view(false));
  clock.t += 60_000;
  k.view({ ...view(false), paused: true });
  assert.equal(k.outShown(), true);
  assert.equal(k.enterAllowed(), true);
});

test("a refresh or reconnect while out shows no out screen", () => {
  const { k } = tracker();
  k.view(view(false));
  assert.equal(k.outShown(), false);
  k.view(view(false));
  assert.equal(k.outShown(), false);
});

test("the game ending on the last heart: the results are never covered", () => {
  const { k } = tracker();
  k.view(view(true));
  k.view(view(false));
  assert.equal(k.outShown(), true);
  k.view(view(false, "results"));
  assert.equal(k.outShown(), false);
  assert.equal(k.outLead(), false);
});

test("a new game starts afresh: knocked out again shows the screen again", () => {
  const { clock, k } = tracker();
  k.view(view(true));
  k.view(view(false));
  k.acknowledge();
  k.view(view(true, "lobby"));
  k.view(view(true));
  clock.t += 10;
  k.view(view(false));
  assert.equal(k.outShown(), true);
});

test("out from the lobby or straight into a game (a late view) shows nothing", () => {
  const { k } = tracker();
  k.view(view(true, "lobby"));
  k.view(view(false));
  assert.equal(k.outShown(), false);
});

test("junk views are ignored", () => {
  const { k } = tracker();
  k.view(null);
  k.view({});
  k.view({ phase: "playing", me: null });
  assert.equal(k.outShown(), false);
  assert.equal(k.enterAllowed(), false);
});

test("the comeback: from ghost to alive in a game, for COMEBACK_MS", async () => {
  const { COMEBACK_MS } = await import("../../public/app/knockout-moments.js");
  assert.equal(COMEBACK_MS, 3100);
  const { clock, k } = tracker();
  k.view(view(false));
  assert.equal(k.comebackElapsed(), null);
  clock.t += 100;
  k.view(view(true));
  assert.equal(k.comebackElapsed(), 0);
  assert.equal(k.busy(), true);
  clock.t += COMEBACK_MS - 1;
  assert.equal(k.comebackElapsed(), COMEBACK_MS - 1);
  clock.t += 1;
  assert.equal(k.comebackElapsed(), null);
  assert.equal(k.busy(), false);
});

test("no comeback on a first view, from the lobby, or into the results", () => {
  const a = tracker();
  a.k.view(view(true));
  assert.equal(a.k.comebackElapsed(), null);
  const b = tracker();
  b.k.view(view(false, "results"));
  b.k.view(view(true, "lobby"));
  b.k.view(view(true));
  assert.equal(b.k.comebackElapsed(), null);
  const c = tracker();
  c.k.view(view(false));
  c.k.view(view(true, "results"));
  assert.equal(c.k.comebackElapsed(), null);
  // Back in the game, and then the game ends: the moment stops.
  const d = tracker();
  d.k.view(view(false));
  d.k.view(view(true));
  d.k.view(view(true, "results"));
  assert.equal(d.k.comebackElapsed(), null);
});

test("busy while the last heart breaks before You're out!", () => {
  const { clock, k } = tracker();
  k.view(view(true));
  k.view(view(false));
  assert.equal(k.busy(), true);
  clock.t += OUT_LEAD_MS;
  assert.equal(k.busy(), false);
});

test("the comeback remembers how many prompts the ghost needed, for its full meter", () => {
  const { k } = tracker();
  k.view({ ...view(false), me: { ...me(false), activity: { comebackStreak: 5 } } });
  k.view(view(true));
  assert.equal(k.comebackNeed(), 5);
  const j = tracker().k;
  j.view({ ...view(false), me: { ...me(false), activity: { comebackStreak: "x" } } });
  assert.equal(j.comebackNeed(), 3);
});

test("the sound upgrade: knocked out by a bang, the lead-in waits HEART_DELAY_MS for the heart to break", () => {
  const { clock, k } = tracker();
  k.view(view(true));
  k.view(view(false, "playing", { moments: [{ kind: "hearts", pids: ["p1"] }, { kind: "explosion" }] }));
  assert.equal(k.outShown(), true);
  clock.t += HEART_DELAY_MS + OUT_LEAD_MS - 1;
  assert.equal(k.outLead(), true, "the heart is still breaking in the box");
  assert.equal(k.busy(), true);
  clock.t += 1;
  assert.equal(k.outLead(), false);
  clock.t += OUT_ENTER_GRACE_MS - 1;
  assert.equal(k.enterAllowed(), false);
  clock.t += 1;
  assert.equal(k.enterAllowed(), true);
});
