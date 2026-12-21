import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseCard, MODE_LINES, modeLine, createSetupLine, CARD_PRESETS, linkMessage } from "../../public/app/host-cards.js";
import { PRESETS } from "../../src/engine/presets.ts";

const state = (over: Record<string, unknown> = {}): any => ({ hasKey: false, justLinked: false, passcodeOpen: false, rejoinOpen: false, stepsOpen: false, back: false, ...over });

test("chooseCard: a running room of this computer's comes before every card but Reconnect", () => {
  assert.equal(chooseCard(state({ back: true })), "back");
  assert.equal(chooseCard(state({ back: true, hasKey: true, justLinked: true, stepsOpen: true, passcodeOpen: true })), "back");
  assert.equal(chooseCard(state({ back: true, rejoinOpen: true })), "rejoin");
});

test("chooseCard: reconnect first, then the welcome, then Create, else the host link card", () => {
  assert.equal(chooseCard(state({ rejoinOpen: true, hasKey: true, justLinked: true })), "rejoin");
  assert.equal(chooseCard(state({ rejoinOpen: true })), "rejoin");
  assert.equal(chooseCard(state({ justLinked: true, hasKey: true })), "welcome");
  assert.equal(chooseCard(state({ stepsOpen: true, hasKey: true })), "welcome");
  assert.equal(chooseCard(state({ hasKey: true })), "create");
  assert.equal(chooseCard(state({ passcodeOpen: true })), "create");
  assert.equal(chooseCard(state({ hasKey: false, passcodeOpen: false })), "link-needed");
});

test("the three Mode lines", () => {
  assert.equal(MODE_LINES.classic, "The bomb goes round the circle, one student at a time.");
  assert.equal(MODE_LINES.random, "Like Classic, but nobody knows who is next.");
  assert.equal(MODE_LINES.everyone, "Everyone answers the same letters each round.");
  assert.equal(modeLine("random"), MODE_LINES.random);
  assert.equal(modeLine("nonsense"), MODE_LINES.classic);
});

test("the Create card's setup line", () => {
  assert.equal(createSetupLine("classic", "fast"), "Mixed letters · 2 lives · 6–20 s");
  assert.equal(createSetupLine("everyone", "normal"), "Mixed letters · 2 lives · 15 s rounds");
  assert.equal(createSetupLine("random", "gentle"), "Mostly easy letters · 3 lives · 15–40 s");
});

test("the client's setup numbers equal the engine's PRESETS", () => {
  for (const id of ["gentle", "normal", "fast"] as const) {
    for (const key of ["band", "startLives", "fuseMin", "fuseMax", "turnTime", "roundTime"]) {
      assert.equal((CARD_PRESETS as any)[id][key], PRESETS[id][key], `${id}.${key}`);
    }
  }
});

test("linkMessage: only a refused secret says anything", () => {
  assert.equal(linkMessage("wrong"), "This host link has stopped working. Ask for the new one.");
  for (const r of ["off", "none", "linked"]) assert.equal(linkMessage(r), "");
});

test("Groups has a Mode line and a Create setup line", () => {
  assert.equal(MODE_LINES.groups, "2 to 4 circles, then a final.");
  assert.equal(modeLine("groups"), MODE_LINES.groups);
  assert.equal(createSetupLine("groups", "normal"), "Mixed letters · 2 lives · 10–30 s");
});
