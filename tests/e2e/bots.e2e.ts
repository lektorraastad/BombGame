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

  test("Groups: 12 bots and a laptop on Fast, two bombs, the laptop sees only its circle, and the final comes", async () => {
    const { host, code } = await hostRoom();
    const bots = await startBots(code, "test", 12);
    await bots.locator("#status", { hasText: "12 bots playing" }).waitFor({ timeout: WAIT });
    const thea = await newPage("/");
    await thea.fill("#code", code);
    await thea.fill("#nick", "Thea");
    await thea.click("#joinbtn");
    await thea.locator("main.lobby").waitFor({ timeout: WAIT });
    await host.locator("#projector .seat").nth(12).waitFor({ timeout: WAIT });
    await host.click('#projector [data-mode="groups"]');
    await host.click('#projector [data-preset="fast"]');
    await host.locator("#projector .p-setup-line", { hasText: "2 groups · final at 4" }).waitFor({ timeout: WAIT });
    await host.locator("#projector [data-start]:not([disabled])").click();

    // Two circles side by side, each with its own bomb.
    await host.locator("#projector .p-groups .g-table").nth(1).waitFor({ timeout: WAIT });
    assert.equal(await host.locator("#projector .p-groups .g-table").count(), 2);
    assert.equal(await host.locator("#projector .p-groups .g-table:not(.closed) .bomb-shell").count(), 2);

    // Thea's laptop shows her own circle: the same names as her circle on the projector, and no one else.
    const names = (page: any, sel: string) => page.locator(`${sel} .seat .name`).allTextContents();
    const circle = (await names(host, '#projector .g-table:has(.seat .name:text-is("Thea"))')).sort();
    assert.ok(circle.length >= 6 && circle.length <= 7, `Thea's circle has ${circle.length} students`);
    await thea.locator(".arena .seat").nth(circle.length - 1).waitFor({ timeout: WAIT });
    assert.deepEqual((await names(thea, ".arena")).sort(), circle);

    // The circles play down to 4 still in, then the final starts by itself.
    await host.locator("#projector .final-tag", { hasText: "THE FINAL" }).waitFor({ timeout: 300_000 });
    assert.equal(await host.locator("#projector .p-groups").count(), 0);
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
