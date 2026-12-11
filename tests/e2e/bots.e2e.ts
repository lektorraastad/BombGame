// The /bots/ test page (docs/superpowers/specs/2026-12-02-bot-page-design.md): bots join a room and play.
// Run with `npm run test:e2e`.
import { test, before, after, beforeEach, afterEach, describe } from "node:test";
import assert from "node:assert/strict";
import { startDevServer } from "../../scripts/dev-server.ts";
import { findPlaywright, notFound } from "../../scripts/playwright-path.ts";

const PLAYWRIGHT = findPlaywright();
if (PLAYWRIGHT === null) test("Playwright is installed", () => assert.fail(notFound()));

delete process.env.HOST_PASSCODE; // the dev server then uses "test"
const WAIT = 15_000;

let pw: any;
let browser: any;
let server: { url: string; close(): Promise<void> };
const contexts: any[] = [];
const pageErrors: string[] = [];

async function newPage(path: string): Promise<any> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on("pageerror", (e: Error) => pageErrors.push(`${path}: ${e.message}`));
  page.on("console", (m: any) => {
    if (m.type() === "error") pageErrors.push(`${path}: ${m.text()}`);
  });
  await page.goto(server.url + path);
  return page;
}

async function hostRoom(): Promise<{ host: any; code: string }> {
  const host = await newPage("/host");
  await host.click("#havepass");
  await host.fill("#passcode", "test");
  await host.click("#createbtn");
  const code = (await host.locator(".p-code").textContent({ timeout: WAIT })).trim();
  return { host, code };
}

async function startBots(code: string, passcode: string, count: number, speed = "fast"): Promise<any> {
  const bots = await newPage("/bots/");
  await bots.fill("#code", code);
  await bots.fill("#passcode", passcode);
  await bots.fill("#count", String(count));
  await bots.selectOption("#speed", speed);
  await bots.click("#start");
  return bots;
}

describe("the bot page", { skip: PLAYWRIGHT ? false : "Playwright is not installed" }, () => {
  before(async () => {
    pw = await import(PLAYWRIGHT!);
    browser = await pw.chromium.launch();
  });
  beforeEach(async () => {
    server = await startDevServer(0);
  });
  afterEach(async () => {
    try {
      await Promise.all(contexts.splice(0).map((c) => c.close()));
      assert.deepEqual(pageErrors.splice(0), []);
    } finally {
      await server?.close();
    }
  });
  after(async () => {
    await browser?.close();
  });

  test("a wrong passcode starts no bots and says why", async () => {
    const { host, code } = await hostRoom();
    const bots = await startBots(code, "wrong", 3);
    await bots.locator("#status", { hasText: "Wrong passcode" }).waitFor({ timeout: WAIT });
    await host.waitForTimeout(500);
    assert.doesNotMatch(await host.locator("#projector").textContent(), /Bot Ada/);
  });

  test("an unknown room code says so", async () => {
    await hostRoom();
    const bots = await startBots("ZZZZ", "test", 2);
    await bots.locator("#status", { hasText: "no room with that code" }).waitFor({ timeout: WAIT });
  });

  test("three bots join, play a Classic game, and Stop makes them leave", async () => {
    const { host, code } = await hostRoom();
    const bots = await startBots(code, "test", 3);
    for (const name of ["Bot Ada", "Bot Ben", "Bot Cleo"]) {
      await host.locator("#projector", { hasText: name }).waitFor({ timeout: WAIT });
    }
    await bots.locator("#status", { hasText: "3 bots playing" }).waitFor({ timeout: WAIT });
    await host.locator("#projector [data-start]:not([disabled])").click();
    // A bot answered: its word sits under its name on the projector. A bot gives up one turn in five,
    // and then the whole fuse burns first, so allow a few turns.
    await host.locator("#projector .last-word").first().waitFor({ timeout: 90_000 });

    // Stop in a second room's lobby, where leaving players drop out of the circle straight away.
    const second = await hostRoom();
    const more = await startBots(second.code, "test", 2);
    await second.host.locator("#projector", { hasText: "Bot Ben" }).waitFor({ timeout: WAIT });
    await more.click("#stop");
    await more.locator("#status", { hasText: "Stopped" }).waitFor({ timeout: WAIT });
    await second.host.waitForFunction(() => !/Bot (Ada|Ben)/.test(document.querySelector("#projector")!.textContent!), null, { timeout: WAIT });
  });
});
