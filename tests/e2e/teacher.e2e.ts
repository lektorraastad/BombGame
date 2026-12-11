// End-to-end tests for the teacher side: the shared host link. Real dev server, Chromium via Playwright.
import { test, before, after, beforeEach, afterEach, describe } from "node:test";
import assert from "node:assert/strict";
import { startDevServer, DEV_LINK_SECRET } from "../../scripts/dev-server.ts";
import { findPlaywright, notFound } from "../../scripts/playwright-path.ts";

const PLAYWRIGHT = findPlaywright();
const HAVE_PLAYWRIGHT = PLAYWRIGHT !== null;
if (!HAVE_PLAYWRIGHT) test("Playwright is installed", () => assert.fail(notFound()));

delete process.env.HOST_PASSCODE; // the dev server then uses "test"
const PASSCODE = "test";
const WAIT = 15_000;

let pw: any;
let browser: any;
let server: { url: string; close(): Promise<void> };
const contexts: any[] = [];
const pageErrors: string[] = [];

async function newPage(path: string, wait: "load" | "domcontentloaded" = "load"): Promise<any> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on("pageerror", (e: Error) => pageErrors.push(`${path}: ${e.message}`));
  await page.goto(server.url + path, { waitUntil: wait });
  return page;
}

/** Another tab in the same browser as `page` (the same localStorage). */
async function newTab(page: any, path: string, wait: "load" | "domcontentloaded" = "load"): Promise<any> {
  const tab = await page.context().newPage();
  tab.on("pageerror", (e: Error) => pageErrors.push(`${path}: ${e.message}`));
  await tab.goto(server.url + path, { waitUntil: wait });
  return tab;
}

const storedKey = (page: any): Promise<string | null> => page.evaluate(() => localStorage.getItem("wordfire.hostKey"));
async function waitForKey(page: any, prefix: string): Promise<string> {
  await page.waitForFunction((p: string) => (localStorage.getItem("wordfire.hostKey") ?? "").startsWith(p), prefix, { timeout: WAIT });
  return (await storedKey(page))!;
}

describe("teacher side end to end", { skip: HAVE_PLAYWRIGHT ? false : "Playwright is not installed" }, () => {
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

  test("the host link leaves the address bar and remembers the computer", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    assert.ok(page.url().endsWith("/host"), page.url());
    const key = await waitForKey(page, "t1.");
    assert.ok(!(await page.content()).includes(DEV_LINK_SECRET), "the secret is never on the page");
    assert.ok(!(await page.content()).includes(key), "the key is never on the page");
    const stored: Record<string, string> = await page.evaluate(() => ({ ...localStorage, ...Object.fromEntries(Object.entries(sessionStorage).map(([k, v]) => ["s." + k, v])) }));
    assert.ok(!Object.values(stored).some((v) => v.includes(DEV_LINK_SECRET)), "the secret is never stored");
    await page.reload();
    assert.ok(page.url().endsWith("/host"), page.url());
    assert.ok(!page.url().includes("#"));
    assert.ok((await storedKey(page))!.startsWith("t1."));
  });

  test("a passcode-remembered computer keeps its key when it opens the link", async () => {
    const host = await newPage("/host");
    await host.fill("#passcode", PASSCODE);
    await host.check("#remember");
    await host.click("#createbtn");
    await host.locator(".p-code").waitFor({ timeout: WAIT });
    const before = await waitForKey(host, "v1.");
    const tab = await newTab(host, `/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await tab.locator("#signin-back").waitFor({ timeout: WAIT });
    await tab.waitForTimeout(1000); // the answer has had time to come
    assert.equal(await storedKey(tab), before, "the passcode key is kept");
    const stats = await newTab(host, "/stats/");
    await stats.locator("#signin-back").waitFor({ timeout: WAIT });
    assert.equal(await stats.locator("#statspass").isHidden(), true, "no passcode box");
    await stats.locator("#statsbtn", { hasText: "Show the counts" }).waitFor({ timeout: WAIT });
  });

  test("a wrong link says so", async () => {
    const page = await newPage("/host#wrong-wrong-wrong-wrong", "domcontentloaded");
    await page.locator("#createerror", { hasText: "This host link has stopped working. Ask for the new one." }).waitFor({ timeout: WAIT });
    assert.ok(page.url().endsWith("/host"), page.url());
    assert.equal(await storedKey(page), null);
  });
});
