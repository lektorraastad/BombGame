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
/** /host while this computer's room still runs shows Back to room first: take "Start a new room instead". */
async function pastBackCard(page: any): Promise<void> {
  await page.locator("#card-back").waitFor({ state: "visible", timeout: 15_000 });
  await page.click("#back-new");
}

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
    assert.ok(!page.url().includes("#"), "the secret is gone as soon as the document is parsed");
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
    await host.click("#havepass");
    await host.fill("#passcode", PASSCODE);
    await host.check("#remember");
    await host.click("#createbtn");
    await host.locator(".p-code").waitFor({ timeout: WAIT });
    const before = await waitForKey(host, "v1.");
    const tab = await newTab(host, `/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await pastBackCard(tab); // the first room still runs
    await tab.locator("#signin-back").waitFor({ timeout: WAIT });
    await tab.waitForSelector('body[data-link="linked"]', { timeout: WAIT }); // the server has answered
    assert.equal(await storedKey(tab), before, "the passcode key is kept");
    const stats = await newTab(host, "/stats/");
    await stats.locator("#signin-back").waitFor({ timeout: WAIT });
    assert.equal(await stats.locator("#statspass").isHidden(), true, "no passcode box");
    await stats.locator("#statsbtn", { hasText: "Show the counts" }).waitFor({ timeout: WAIT });
  });

  test("a wrong link says so", async () => {
    const page = await newPage("/host#wrong-wrong-wrong-wrong", "domcontentloaded");
    await page.locator("#linkerror", { hasText: "This host link has stopped working. Ask for the new one." }).waitFor({ timeout: WAIT });
    assert.equal(await page.locator("#card-link").isVisible(), true);
    assert.ok(page.url().endsWith("/host"), page.url());
    assert.equal(await storedKey(page), null);
  });

  test("the link on a phone opens the control panel with the room code only", async () => {
    const host = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await host.click("#welcome-create");
    await host.click("#createbtn");
    const code = ((await host.locator(".p-code").first().textContent({ timeout: WAIT })) ?? "").replace(/[^A-Za-z]/g, "").toUpperCase();
    assert.equal(code.length, 4, code);
    const ctx = await browser.newContext({ ...pw.devices["iPhone 13"] });
    contexts.push(ctx);
    const phone = await ctx.newPage();
    phone.on("pageerror", (e: Error) => pageErrors.push(`/control: ${e.message}`));
    await phone.goto(`${server.url}/control#${DEV_LINK_SECRET}`, { waitUntil: "domcontentloaded" });
    assert.ok(phone.url().endsWith("/control"), phone.url());
    await phone.waitForSelector('body[data-link="linked"]', { timeout: WAIT });
    await waitForKey(phone, "t1.");
    await phone.locator("#signin-back").waitFor({ timeout: WAIT });
    assert.equal(await phone.locator("#passcode").isHidden(), true, "no passcode box");
    // The same drawing as the first screens, with the control page's own line under it (polish batch 1).
    assert.equal(await phone.locator(".first-line").textContent(), "Type a word with the bomb's letters in it, before it explodes.");
    assert.equal(await phone.locator("#join-line").textContent(), "Control the game from this phone or window.");
    assert.ok(!(await phone.locator("#start").textContent())!.includes("CONTAINS"));
    const fits = await phone.evaluate(() => document.querySelector(".first")!.getBoundingClientRect().right <= innerWidth);
    assert.equal(fits, true, "the drawing fits the phone");
    assert.ok(!(await phone.content()).includes(DEV_LINK_SECRET), "the secret is never on the page");
    await phone.fill("#code", code);
    await phone.click("#controlbtn");
    await phone.locator("#panel").waitFor({ state: "visible", timeout: WAIT });
  });

  test("a wrong link on /control says so and asks for the passcode", async () => {
    const phone = await newPage("/control#wrong-wrong-wrong-wrong", "domcontentloaded");
    await phone.locator("#controlerror", { hasText: "This host link has stopped working. Ask for the new one." }).waitFor({ timeout: WAIT });
    assert.ok(phone.url().endsWith("/control"), phone.url());
    assert.equal(await phone.locator("#passcode").isVisible(), true);
    assert.equal(await storedKey(phone), null);
  });

  test("a teacher key never opens /stats/", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await waitForKey(page, "t1.");
    const sent: string[] = [];
    const stats = await page.context().newPage();
    stats.on("pageerror", (e: Error) => pageErrors.push(`/stats/: ${e.message}`));
    stats.on("websocket", (ws: any) => ws.on("framesent", (f: any) => sent.push(String(f.payload))));
    await stats.goto(server.url + "/stats/", { waitUntil: "load" });
    await stats.locator("#statspass").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await stats.locator("#signin-back").isHidden(), true);
    await stats.click("#statsbtn");
    await stats.locator("#statserror", { hasText: "Type the host passcode" }).waitFor({ timeout: WAIT });
    assert.deepEqual(sent.filter((f) => f.includes("hostKey")), [], "no key is sent to the stats page");
    assert.ok((await storedKey(stats))!.startsWith("t1."), "the teacher key stays for the host pages");
  });

  test("first visit with the link shows the welcome, steps closed", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await page.locator("#welcome-heading", { hasText: "You're in" }).waitFor({ timeout: WAIT });
    assert.ok((await page.locator("#join-line").textContent()).startsWith("A word game for English lessons."));
    // The students' sentence is drawn once: changing cards changes only the teachers' line under it (B3-3).
    await page.locator(".first-line").evaluate((el: Element) => { (el as any).__drawnOnce = true; });
    await page.locator("summary", { hasText: "Four steps, one minute to read." }).waitFor({ state: "visible" });
    assert.equal(await page.locator("#steps").evaluate((d: HTMLDetailsElement) => d.open), false);
    assert.equal(await page.locator("#steps .host-steps").isVisible(), false);
    await page.locator("summary >> text=Show steps").click();
    assert.equal(await page.locator("#steps .host-steps li").count(), 4);
    await page.locator("summary >> text=Hide steps").waitFor({ state: "visible" });
    assert.equal(await page.locator("#welcome-demo").isVisible(), true);
    // "Try the demo" looks like "How a lesson works": a name at the left, not a full-width bar (polish batch 1).
    const look = await page.evaluate(() => {
      const [demo, name, card] = ["#welcome-demo", "#steps .choice-name", ".host-card"].map((s) => document.querySelector(s)!.getBoundingClientRect());
      return { demo: demo.left, name: name.left, width: demo.width, card: card.width, shadow: getComputedStyle(document.querySelector("#welcome-demo")!).boxShadow };
    });
    assert.ok(Math.abs(look.demo - look.name) < 2, `lined up: ${look.demo} against ${look.name}`);
    assert.ok(look.width < look.card / 2, `not full width: ${look.width} of ${look.card}`);
    assert.equal(look.shadow, "none");
    assert.equal(await page.locator("#more-link").getAttribute("href"), "/teachers");
    await page.click("#welcome-create");
    await page.locator("#signin-back", { hasText: "Welcome back" }).waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await page.locator("#card-welcome").isHidden(), true);
    assert.equal(await page.locator("#join-line").textContent(), "Open this page on the screen the class can see.");
    assert.equal(await page.locator(".first-line").evaluate((el: Element) => (el as any).__drawnOnce === true), true, "the sentence was not redrawn");
    assert.equal(await page.locator(".first-line").textContent(), "Type a word with the bomb's letters in it, before it explodes.");
  });

  test("the Create screen remembers mode, setup and theme but never Practice", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await page.click("#welcome-create");
    await page.click('[data-create-mode="random"]');
    await page.click('[data-create-preset="fast"]');
    assert.equal(await page.locator("#setup-line").textContent(), "Mixed letters · 2 lives · 6–20 s");
    assert.equal(await page.locator("#mode-line").textContent(), "Like Classic, but nobody knows who is next.");
    await page.check("#practice");
    await page.click("#createbtn");
    await page.locator(".p-code").waitFor({ timeout: WAIT });
    await page.locator('[data-mode="random"][aria-pressed="true"]').waitFor({ timeout: WAIT });
    await page.locator('[data-preset="fast"][aria-pressed="true"]').waitFor({ timeout: WAIT });
    // The room still runs, so the next /host visit offers it first; Start a new room instead opens the Create screen.
    const again = await newTab(page, "/host");
    await pastBackCard(again);
    await again.locator('[data-create-mode="random"][aria-pressed="true"]').waitFor({ timeout: WAIT });
    await again.locator('[data-create-preset="fast"][aria-pressed="true"]').waitFor({ timeout: WAIT });
    assert.equal(await again.locator("#practice").isChecked(), false);
    assert.equal(await again.evaluate(() => localStorage.getItem("wordfire.practice")), null);
  });

  test("a new room is made with the chosen choices", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await page.click("#welcome-create");
    await page.click('[data-create-mode="everyone"]');
    await page.click('[data-create-preset="gentle"]');
    assert.equal(await page.locator("#setup-line").textContent(), "Mostly easy letters · 3 lives · 25 s rounds");
    await page.click("#createbtn");
    // Straight away, in the first view: no second view is needed.
    await page.locator('[data-mode="everyone"][aria-pressed="true"]').waitFor({ timeout: WAIT });
    await page.locator('[data-preset="gentle"][aria-pressed="true"]').waitFor({ timeout: WAIT });
  });

  test("How a lesson works on an unremembered computer shows the steps without the You're in claims, and the demo says what is missing", async () => {
    const page = await newPage("/host");
    await page.click("#havepass");
    await page.click("#create-steps");
    await page.locator("#card-welcome").waitFor({ state: "visible" });
    assert.equal(await page.locator("#welcome-heading").textContent(), "How a lesson works");
    assert.ok(!(await page.locator("#card-welcome").innerText()).includes("You're in"));
    assert.ok(!(await page.locator("#card-welcome").innerText()).includes("can now host"));
    await page.click("#welcome-demo");
    await page.locator("#createerror", { hasText: "Type the host passcode" }).waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await page.locator("#card-welcome").isHidden(), true);
  });

  test("How a lesson works, then Try the demo, then Leave the demo returns to the Create card", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await page.locator("#welcome-heading", { hasText: "You're in" }).waitFor({ timeout: WAIT });
    await page.click("#welcome-create");
    await page.click("#create-steps");
    assert.equal(await page.locator("#welcome-heading").textContent(), "How a lesson works");
    await page.click("#welcome-demo");
    await page.locator(".p-code").waitFor({ timeout: WAIT });
    await page.click("[data-demo-leave]");
    await page.locator("#createbtn").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await page.locator("#card-welcome").isHidden(), true);
  });

  test("a computer that isn't remembered sees \"Open your host link\"; the passcode box is behind a link", async () => {
    const page = await newPage("/host");
    await page.locator("#link-heading", { hasText: "Open your host link on this computer" }).waitFor({ state: "visible" });
    assert.equal(await page.locator("#card-link .host-note").textContent(), "Teachers get a host link from Roy. Open it once on this computer.");
    assert.equal(await page.locator("#passcode").isVisible(), false);
    assert.equal(await page.locator("#join-link").getAttribute("href"), "/");
    await page.click("#havepass");
    await page.locator("#passcode").waitFor({ state: "visible" });
    await page.fill("#passcode", PASSCODE);
    await page.click("#createbtn");
    await page.locator(".p-code").waitFor({ timeout: WAIT });
  });

  test("Reconnect to a running room is reachable from the Create card and from the host link card", async () => {
    const link = await newPage("/host");
    await link.click("#reconnect-link-3");
    await link.locator("#rejoincode").waitFor({ state: "visible" });
    await link.click("#rejoin-back");
    await link.locator("#card-link").waitFor({ state: "visible" });
    const create = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await create.click("#welcome-create");
    await create.click("#reconnect-link");
    await create.locator("#rejoincode").waitFor({ state: "visible" });
    assert.equal(await create.locator("#rejoinpass").isHidden(), true, "a remembered computer needs no passcode");
  });

  test("Copy link copies the join link", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: server.url });
    await page.click("#welcome-create");
    await page.click("#createbtn");
    await page.locator(".p-code").waitFor({ timeout: WAIT });
    const shown = (await page.locator(".p-code").textContent())!.trim();
    assert.match(shown, /^[A-Z]{4}$/);
    await page.click("[data-copy-link]");
    await page.locator("[data-copy-link]", { hasText: "Copied" }).waitFor({ timeout: WAIT });
    const link = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(link, `${server.url}/?code=${shown}`);
    assert.ok(!link.includes(DEV_LINK_SECRET));
    await page.locator("[data-copy-link]", { hasText: "Copy link" }).waitFor({ timeout: WAIT });
    const student = await newPage(link.slice(server.url.length));
    assert.equal(await student.locator("#code").inputValue(), shown);
  });

  test("Copy link shows the link in a box when the clipboard refuses", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await page.evaluate('Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) }, configurable: true })');
    await page.click("#welcome-create");
    await page.click("#createbtn");
    await page.locator(".p-code").waitFor({ timeout: WAIT });
    const shown = (await page.locator(".p-code").textContent())!.trim();
    await page.click("[data-copy-link]");
    const box = page.locator("[data-link-fallback]");
    await box.waitFor({ timeout: WAIT });
    assert.equal(await box.inputValue(), `${server.url}/?code=${shown}`);
  });

  test("a student laptop never shows Host a game", async () => {
    const page = await newPage("/");
    assert.equal(await page.locator("#hostgame").isHidden(), true);
  });

  test("a remembered computer shows Host a game, and it leads to /host", async () => {
    const host = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await waitForKey(host, "t1.");
    const front = await newTab(host, "/");
    const link = front.locator("#hostgame");
    await link.waitFor({ state: "visible", timeout: WAIT });
    assert.equal((await link.textContent())!.trim(), "Host a game");
    assert.equal(await link.getAttribute("href"), "/host");
    await link.click();
    await front.waitForURL("**/host", { timeout: WAIT });
    await front.locator('[data-create-mode="classic"]').waitFor({ state: "visible", timeout: WAIT });
  });

  test("Host a game hides once the student is in a room", async () => {
    const host = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await waitForKey(host, "t1.");
    await host.click("#welcome-create");
    await host.click("#createbtn");
    await host.locator(".p-code").waitFor({ timeout: WAIT });
    const code = (await host.locator(".p-code").textContent())!.trim();
    const front = await newTab(host, `/?code=${code}`);
    await front.locator("#hostgame").waitFor({ state: "visible", timeout: WAIT });
    await front.fill("#nick", "Ola");
    await front.click("#joinbtn");
    await front.locator("#game").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await front.locator("#hostgame").isHidden(), true);
  });


  // ---- the demo ----
  const BOT_SEATS = ".seat .name:has-text('Bot')";
  async function startDemoFromWelcome(): Promise<{ page: any; code: string }> {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await page.click("#welcome-demo");
    await page.locator(".p-code").waitFor({ timeout: WAIT });
    const code = ((await page.locator(".p-code").textContent()) ?? "").trim();
    return { page, code };
  }
  /** The control view of a room, read once over a connection of its own. */
  async function controlView(_page: any, code: string): Promise<any> {
    return await new Promise((resolve, reject) => {
      const sock = new WebSocket(server.url.replace(/^http/, "ws") + "/api/ws");
      const timer = setTimeout(() => reject(new Error("no control view")), WAIT);
      sock.onopen = () => sock.send(JSON.stringify({ t: "control", code, token: crypto.randomUUID(), passcode: PASSCODE }));
      sock.onmessage = (ev) => {
        const m = JSON.parse(String(ev.data));
        if (m.t === "view") {
          clearTimeout(timer);
          sock.close();
          resolve(m.view);
        }
      };
    });
  }
  const rooms = async (): Promise<number> => (await (await fetch(server.url + "/api/health")).json()).rooms;

  test("the demo fills a room with 8 computer players and plays a game", async () => {
    const { page, code } = await startDemoFromWelcome();
    await page.locator(".p-demo", { hasText: "Demo with computer players. Nothing is counted." }).waitFor({ timeout: WAIT });
    await page.waitForFunction(() => document.querySelectorAll("#projector .seat").length >= 8 && /Bot/.test(document.querySelector("#projector .circle")?.textContent ?? ""), null, { timeout: 10_000 });
    assert.ok((await page.locator("#projector .circle").textContent())!.includes("Bot"));
    await page.locator("[data-start]:not(:disabled)").click({ timeout: WAIT });
    await page.locator(".p-demo").waitFor({ timeout: WAIT });
    // The computer players answer (a name shows a word) before the teacher ends the game from the bar.
    // At least one computer player's word is accepted before the teacher ends the game.
    let botWord = "";
    for (let i = 0; i < 30 && !botWord; i++) {
      await page.waitForTimeout(1000);
      const v = await controlView(page, code);
      botWord = (v.players ?? []).find((p: any) => String(p.nickname).startsWith("Bot") && p.lastWord?.word)?.lastWord.word ?? "";
    }
    assert.notEqual(botWord, "", "a computer player's word was accepted");
    for (let i = 0; i < 2; i++) {
      await page.mouse.move(300 + i, 300);
      await page.locator('.host-bar [data-cmd="end"]').click({ timeout: WAIT });
    }
    await page.locator(".p-results").waitFor({ timeout: 60_000 });
    await page.locator(".p-demo [data-demo-leave]").waitFor({ timeout: WAIT });
  });

  test("Join as a student opens the join link", async () => {
    const { page, code } = await startDemoFromWelcome();
    const [popup] = await Promise.all([page.waitForEvent("popup", { timeout: WAIT }), page.click("[data-demo-join]")]);
    await popup.waitForLoadState("load");
    assert.match(popup.url(), new RegExp(`\\?code=${code}$`));
    popup.on("pageerror", (e: Error) => pageErrors.push(`popup: ${e.message}`));
    await popup.fill("#nick", "Ola");
    await popup.click("#joinbtn");
    await popup.locator("#game").waitFor({ state: "visible", timeout: WAIT });
    await page.locator("#projector .circle", { hasText: "Ola" }).waitFor({ timeout: WAIT });
  });

  test("the players keep answering while the student window is in front", async () => {
    const { page, code } = await startDemoFromWelcome();
    const [popup] = await Promise.all([page.waitForEvent("popup", { timeout: WAIT }), page.click("[data-demo-join]")]);
    await popup.waitForLoadState("load");
    await popup.fill("#nick", "Ola");
    await popup.click("#joinbtn");
    await popup.locator("#game").waitFor({ state: "visible", timeout: WAIT });
    // A control connection of our own watches the room's views for a computer player's accepted word.
    let botWord = "";
    const sock = new WebSocket(server.url.replace(/^http/, "ws") + "/api/ws");
    sock.onopen = () => sock.send(JSON.stringify({ t: "control", code, token: crypto.randomUUID(), passcode: PASSCODE }));
    sock.onmessage = (ev) => {
      const m = JSON.parse(String(ev.data));
      for (const p of m.t === "view" && Array.isArray(m.view?.players) ? m.view.players : []) {
        if (String(p.nickname).startsWith("Bot") && p.lastWord?.word) botWord = p.lastWord.word;
      }
    };
    try {
      await page.locator("[data-start]:not(:disabled)").click({ timeout: WAIT });
      await popup.bringToFront();
      // The student seat may hold a whole fuse first, so give the bots up to a minute.
      const until = Date.now() + 60_000;
      while (Date.now() < until && !botWord) await new Promise((r) => setTimeout(r, 500));
      await popup.bringToFront();
      await new Promise((r) => setTimeout(r, 10_000));
      assert.notEqual(botWord, "", "a computer player's word was accepted while the student window was in front");
    } finally {
      sock.close();
    }
  });

  test("Leave the demo returns to Create, and the next Create makes a normal room", async () => {
    const { page } = await startDemoFromWelcome();
    assert.equal(await rooms(), 1);
    await page.click("[data-demo-leave]");
    await page.locator("#createbtn").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await page.locator("#createerror").textContent(), "", "no 'room has closed' message");
    await page.waitForFunction(async () => (await (await fetch("/api/health")).json()).rooms === 0, null, { timeout: WAIT });
    await page.click("#createbtn");
    await page.locator(".p-code").waitFor({ timeout: WAIT });
    assert.equal(await page.locator(".p-demo").count(), 0);
    const newCode = ((await page.locator(".p-code").textContent()) ?? "").trim();
    const view = await controlView(page, newCode);
    assert.equal(view.practice, false);
    assert.equal(view.demo, undefined);
    assert.notEqual(newCode, "");
  });

  test("refreshing a demo ends it", async () => {
    const { page } = await startDemoFromWelcome();
    assert.equal(await rooms(), 1);
    await page.reload();
    await page.locator("#createbtn").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await page.locator(".p-demo").count(), 0);
    await page.waitForFunction(async () => (await (await fetch("/api/health")).json()).rooms === 0, null, { timeout: WAIT });
  });

  test("the demo never changes the remembered choices", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await page.click("#welcome-create");
    await page.click('[data-create-mode="random"]');
    await page.click('[data-create-preset="fast"]');
    await page.click("#createbtn");
    await page.locator(".p-code").waitFor({ timeout: WAIT });
    const before = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k !== "wordfire.demoId").sort()));
    const again = await newTab(page, "/host");
    await pastBackCard(again); // the first room still runs
    await again.click("#create-demo");
    await again.locator(".p-demo").waitFor({ timeout: WAIT });
    await again.locator("[data-start]").waitFor({ timeout: WAIT });
    await again.waitForFunction(() => document.querySelectorAll("#projector .seat").length >= 2, null, { timeout: 10_000 });
    await again.click("[data-start]");
    await again.click("[data-demo-leave]");
    await again.locator("#createbtn").waitFor({ state: "visible", timeout: WAIT });
    const after = await again.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k !== "wordfire.demoId").sort()));
    assert.equal(after, before);
    await again.locator('[data-create-mode="random"][aria-pressed="true"]').waitFor({ timeout: WAIT });
  });

  test("a refused demo create leaves Try the demo working", async () => {
    const page = await newPage("/host");
    await page.click("#havepass");
    await page.fill("#passcode", "wrong");
    await page.click("#create-demo");
    await page.locator("#createerror", { hasText: /\S/ }).waitFor({ timeout: WAIT });
    assert.equal(await page.locator(".p-demo").count(), 0);
    await page.fill("#passcode", PASSCODE);
    await page.click("#create-demo");
    await page.locator(".p-demo").waitFor({ timeout: WAIT });
  });

  test("a demo whose room is already gone on load does not abandon the next normal room", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await waitForKey(page, "t1.");
    await page.evaluate(() => {
      sessionStorage.setItem("bomb.hostCode", "ZZZZ");
      sessionStorage.setItem("bomb.hostToken", "gone");
      sessionStorage.setItem("bomb.demo", "1");
    });
    await page.goto(server.url + "/host");
    await page.locator("#createbtn").waitFor({ state: "visible", timeout: WAIT });
    await page.waitForFunction(() => sessionStorage.getItem("bomb.demo") === null, null, { timeout: WAIT });
    await page.click("#createbtn");
    await page.locator(".p-code").waitFor({ timeout: WAIT });
    await page.waitForTimeout(1500);
    assert.equal(await page.locator(".p-code").isVisible(), true, "the new room stays hosted");
    assert.equal(await page.locator(".p-demo").count(), 0);
    assert.equal(await rooms(), 1);
  });

  test("the For teachers page has its five parts, and the quick fixes link jumps", async () => {
    const page = await newPage("/teachers");
    assert.equal(await page.locator("h1").textContent(), "For teachers");
    for (const [id, name] of [["before", "Before your first lesson"], ["wrong", "If something goes wrong"], ["after", "After a game"], ["school", "For your school"], ["tell", "Tell Roy"]]) {
      assert.equal((await page.locator(`#${id} > h2`).textContent())?.trim(), name, id);
    }
    assert.equal(await page.locator("a", { hasText: "Back to the host page" }).getAttribute("href"), "/host");
    assert.equal(await page.locator("#netcheck").count(), 1, "the slot for the network check");
    await page.setViewportSize({ width: 1280, height: 500 });
    assert.equal(await page.locator("#wrong").evaluate((el: HTMLElement) => el.getBoundingClientRect().top > 500), true, "the second part starts below the fold");
    await page.click("text=Go to the quick fixes");
    await page.waitForFunction(() => { const r = document.getElementById("wrong")!.getBoundingClientRect(); return r.top >= -2 && r.top < 400; }, null, { timeout: WAIT });
    assert.ok(page.url().endsWith("/teachers#wrong"), page.url());
  });

  test("every fold opens and closes", async () => {
    const page = await newPage("/teachers");
    const folds = page.locator("details");
    assert.equal(await folds.count(), 8);
    for (let i = 0; i < 8; i++) {
      const d = folds.nth(i);
      assert.equal(await d.evaluate((el: HTMLDetailsElement) => el.open), false, `fold ${i} starts closed`);
      assert.equal((await d.locator("summary .choice-toggle").innerText()).trim(), "Show");
      await d.locator("summary").click();
      assert.equal(await d.evaluate((el: HTMLDetailsElement) => el.open), true);
      assert.equal((await d.locator("summary .choice-toggle").innerText()).trim(), "Hide");
      await d.locator("summary").click();
      assert.equal(await d.evaluate((el: HTMLDetailsElement) => el.open), false);
    }
  });

  test("on a phone nothing scrolls sideways", async () => {
    const page = await newPage("/teachers");
    await page.setViewportSize({ width: 390, height: 844 });
    for (let i = 0; i < 8; i++) await page.locator("details").nth(i).locator("summary").click();
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
    assert.equal(await page.locator(".mode-table thead").isHidden(), true, "the table is three blocks");
    // The parts stack: a part's name is above its content.
    const [h, c] = await page.evaluate(() => [document.querySelector("#before > h2")!.getBoundingClientRect(), document.querySelector("#before > .part-body")!.getBoundingClientRect()].map((r) => ({ top: r.top, left: r.left })));
    assert.ok(c.top > h.top && c.left === h.left, "stacked");
  });

  test("on a wide screen a part's name is left of its content", async () => {
    const page = await newPage("/teachers");
    const [h, c] = await page.evaluate(() => [document.querySelector("#before > h2")!.getBoundingClientRect(), document.querySelector("#before > .part-body")!.getBoundingClientRect()].map((r) => ({ right: r.right, left: r.left })));
    assert.ok(h.right <= c.left, "side by side");
  });

  test("Copy the text copies what to say, and says Copied for a moment", async () => {
    const page = await newPage("/teachers");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: server.url });
    await page.click("[data-copy-say]");
    await page.locator("[data-copy-say]", { hasText: "Copied" }).waitFor({ timeout: WAIT });
    assert.ok((await page.evaluate(() => navigator.clipboard.readText())).startsWith("We're playing Wordfire."));
    await page.waitForFunction(() => document.querySelector("[data-copy-say]")!.textContent!.trim() === "Copy the text", null, { timeout: 4000 });
  });

  test("when the clipboard refuses, the text is selected in place", async () => {
    const page = await newPage("/teachers");
    await page.evaluate(`Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) } })`);
    await page.click("[data-copy-say]");
    await page.waitForFunction(() => (getSelection()?.toString() ?? "").startsWith("We're playing Wordfire."), null, { timeout: WAIT });
  });

  test("the credits are on the page", async () => {
    const page = await newPage("/teachers");
    await page.locator("#credits summary").click();
    const text = (await page.locator("#credits").innerText()).replace(/\s+/g, " ");
    assert.ok(text.includes("Twemoji (CC BY 4.0)"), text);
    assert.ok(text.includes("CEFR-J Wordlist Version 1.5"), text);
    assert.ok(text.includes("made by Roy, an English teacher in Norway"), text);
  });

  test("the privacy paragraph about the form is under What Wordfire stores", async () => {
    const page = await newPage("/teachers");
    const text = await page.locator("#stores").innerText();
    assert.ok(text.includes("Messages sent with the form at the bottom of this page are stored by Netlify"), text);
    assert.ok(text.includes("Please don't write student names in them."), text);
  });

  test("the four pictures of the student screens load", async () => {
    const page = await newPage("/teachers");
    await page.locator("#students-see summary").click();
    const imgs = page.locator("#students-see img");
    assert.equal(await imgs.count(), 4);
    for (let i = 0; i < 4; i++) {
      assert.ok((await imgs.nth(i).getAttribute("alt"))!.length > 5);
      assert.ok(await imgs.nth(i).evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth === 800), `picture ${i}`);
    }
  });

  test("a failed check is marked with a red cross in a box; the opening line fits one line on a laptop", async () => {
    const page = await newPage("/teachers");
    await page.setViewportSize({ width: 1366, height: 641 });
    const lead = await page.evaluate(() => { const e = document.querySelector(".t-lead")!; return { h: e.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(e).lineHeight) }; });
    assert.ok(lead.h < 1.5 * lead.lh, `one line (${lead.h} vs line height ${lead.lh})`);
    await page.routeWebSocket(/\/api\/check\/ws/, () => {}); // the live connection never answers
    await page.reload(); // the route takes effect from the next load
    await page.click("#netcheck-run");
    await page.locator("#netcheck-result .check-cross").waitFor({ timeout: 30_000 });
    const box = await page.evaluate(() => { const e = document.getElementById("netcheck-result")!; const cs = getComputedStyle(e); return { pad: cs.paddingLeft, bg: cs.backgroundColor, cross: getComputedStyle(e.querySelector(".check-cross")!).color }; });
    assert.equal(box.pad, "14px");
    assert.notEqual(box.bg, "rgba(0, 0, 0, 0)", "the result has a box");
    assert.equal(await page.locator("#netcheck-result a").count(), 0);
  });

  test("Run the check on the dev server shows 4 of 4 checks passed", async () => {
    const page = await newPage("/teachers");
    await page.click("#netcheck-run");
    await page.waitForFunction(() => (document.getElementById("netcheck-result")?.textContent ?? "").includes("4 of 4 checks passed."), null, { timeout: WAIT });
    const text = await page.locator("#netcheck-result").innerText();
    assert.ok(text.includes("This network can run Wordfire. 4 of 4 checks passed."), text);
    assert.equal(await page.locator("#netcheck-result a").getAttribute("href"), "/check/");
    assert.ok((await page.locator("#netcheck-result a").innerText()).includes("Test a whole lesson (up to 50 minutes)"));
    assert.equal(await page.locator("#netcheck-run").isDisabled(), false, "can run again");
  });

  test("Tell Roy: the form is in the static HTML, with a hidden trap field and real labels", async () => {
    const html = await (await fetch(server.url + "/teachers.html")).text();
    assert.ok(html.includes('data-netlify="true"') && html.includes('netlify-honeypot="bot-field"'), "Netlify can find the form");
    const page = await newPage("/teachers");
    for (const [id, text] of [["tell-word", "A word that should count"], ["tell-message", "Anything else"], ["tell-from", "Your name or school (if you like)"]]) {
      assert.equal((await page.locator(`label[for="${id}"]`).innerText()).trim(), text);
    }
    assert.equal(await page.locator("#tell-form button[type=submit]").innerText(), "Send to Roy");
    const box = await page.locator('#tell-form [name="bot-field"]').boundingBox();
    assert.ok(!box || box.x + box.width < 0, "the trap is off screen");
    assert.equal(await page.locator("#tell-form .t-trap").getAttribute("aria-hidden"), "true");
    assert.equal(await page.locator('#tell-form [name="bot-field"]').getAttribute("tabindex"), "-1");
  });

  test("Tell Roy: blank asks for a word or a message and sends nothing", async () => {
    const page = await newPage("/teachers");
    let posts = 0;
    await page.route("**/teachers.html", (route: any) => { if (route.request().method() === "POST") posts++; return route.continue(); });
    await page.fill("#tell-from", "Somebody");
    await page.click("#tell-form button[type=submit]");
    await page.locator("#tell-status", { hasText: "Write a word or a message first." }).waitFor({ timeout: WAIT });
    assert.equal(posts, 0);
  });

  test("Tell Roy: sending posts the form in the background, says thanks and clears the fields", async () => {
    const page = await newPage("/teachers");
    let body = "";
    let type = "";
    await page.route("**/teachers.html", async (route: any) => {
      const req = route.request();
      if (req.method() !== "POST") return route.continue();
      body = req.postData() ?? "";
      type = req.headers()["content-type"] ?? "";
      await new Promise((r) => setTimeout(r, 300));
      return route.fulfill({ status: 200, body: "ok" });
    });
    await page.fill("#tell-word", "grandma");
    await page.fill("#tell-message", "Please add it");
    await page.click("#tell-form button[type=submit]");
    assert.equal(await page.locator("#tell-form button[type=submit]").isDisabled(), true, "disabled while sending");
    await page.locator("#tell-status", { hasText: "Sent. Thank you!" }).waitFor({ timeout: WAIT });
    assert.ok(type.startsWith("application/x-www-form-urlencoded"), type);
    const p = new URLSearchParams(body);
    assert.equal(p.get("form-name"), "tell-roy");
    assert.equal(p.get("word"), "grandma");
    assert.equal(p.get("message"), "Please add it");
    assert.equal(p.get("bot-field"), "");
    assert.equal(await page.inputValue("#tell-word"), "");
    assert.equal(await page.inputValue("#tell-message"), "");
    assert.equal(await page.locator("#tell-form button[type=submit]").isDisabled(), false);
    assert.ok(page.url().endsWith("/teachers"), "the page did not navigate");
  });

  test("Tell Roy: a failed send says so and keeps what was typed", async () => {
    const page = await newPage("/teachers");
    await page.route("**/teachers.html", (route: any) => route.request().method() === "POST" ? route.fulfill({ status: 500, body: "no" }) : route.continue());
    await page.fill("#tell-word", "grandma");
    await page.click("#tell-form button[type=submit]");
    await page.locator("#tell-status", { hasText: "That didn't send. Try again in a moment." }).waitFor({ timeout: WAIT });
    assert.equal(await page.inputValue("#tell-word"), "grandma");
    assert.equal(await page.locator("#tell-form button[type=submit]").isDisabled(), false);
  });

  // ---- a click on a name on the waiting screen ----
  const sockets: WebSocket[] = [];
  afterEach(() => {
    for (const ws of sockets.splice(0)) ws.close();
  });

  /** A room made with the host link, its host page and code. */
  async function waitingRoom(): Promise<{ host: any; code: string }> {
    const host = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await host.click("#welcome-create");
    await host.click("#createbtn");
    await host.locator(".p-code").waitFor({ timeout: WAIT });
    return { host, code: ((await host.locator(".p-code").textContent()) ?? "").trim() };
  }
  /** A student who joins over a raw connection (no page), resolved when the server has welcomed them. */
  async function joinSocket(code: string, nickname: string): Promise<void> {
    const ws = new WebSocket(server.url.replace(/^http/, "ws") + "/api/ws");
    sockets.push(ws);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener("message", (ev) => {
        const m = JSON.parse(String(ev.data));
        if (m.t === "welcome") resolve();
        else if (m.t === "error") reject(new Error(`${nickname}: ${m.reason}`));
      });
      ws.addEventListener("error", () => reject(new Error(`${nickname}: could not connect`)));
      ws.addEventListener("open", () => ws.send(JSON.stringify({ t: "join", code, token: crypto.randomUUID(), nickname })));
    });
  }
  /** A student on a real page. */
  async function joinPage(code: string, nickname: string): Promise<any> {
    const page = await newPage(`/?code=${code}`);
    await page.fill("#nick", nickname);
    await page.click("#joinbtn");
    await page.locator("#game").waitFor({ state: "visible", timeout: WAIT });
    return page;
  }
  /** Press a name the way a hand does: down and up at its middle (read and pressed at once, as seats move while students join). */
  async function pressSeat(host: any, name: string): Promise<void> {
    for (let i = 0; i < 8; i++) {
      const at = await host.evaluate((n: string) => {
        const seat = [...document.querySelectorAll("#projector [data-seat]")].find((s) => s.querySelector(".name")?.textContent === n);
        const r = seat?.getBoundingClientRect();
        return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
      }, name);
      if (at) {
        await host.mouse.click(at.x, at.y);
        if (await host.locator("[data-name-box]").waitFor({ timeout: 700 }).then(() => true, () => false)) return;
      }
      await host.waitForTimeout(100);
    }
    assert.fail(`the box did not open for ${name}`);
  }

  test("a click on a name while players join is not lost", async () => {
    const { host, code } = await waitingRoom();
    await joinSocket(code, "Bot0");
    await host.locator("#projector [data-seat]").first().waitFor({ timeout: WAIT });
    // Nine more join 150 ms apart while the host clicks and types.
    const joining = (async () => {
      for (let i = 1; i < 10; i++) {
        await joinSocket(code, `Bot${i}`);
        await new Promise((r) => setTimeout(r, 150));
      }
    })();
    await pressSeat(host, "Bot0");
    const input = host.locator("[data-name-input]");
    await host.waitForFunction(() => document.activeElement?.hasAttribute("data-name-input"), null, { timeout: WAIT });
    await host.keyboard.type("Sam");
    await joining;
    await host.waitForFunction(() => document.querySelectorAll("#projector [data-seat]").length === 10, null, { timeout: WAIT });
    // The box, its text and its focus survived the views that came in while typing.
    assert.equal(await input.inputValue(), "Sam");
    assert.equal(await host.evaluate(() => document.activeElement?.hasAttribute("data-name-input")), true);
    await host.click("[data-name-save]");
    await host.locator('#projector [data-seat] .name', { hasText: /^Sam$/ }).waitFor({ timeout: WAIT });
    await host.locator("[data-name-box]").waitFor({ state: "detached", timeout: WAIT });
  });

  test("Save pressed while players are still joining is not lost", async () => {
    const { host, code } = await waitingRoom();
    await joinSocket(code, "Bot0");
    await host.locator("#projector [data-seat]").first().waitFor({ timeout: WAIT });
    await pressSeat(host, "Bot0");
    await host.keyboard.type("Sue");
    const joining = (async () => {
      for (let i = 1; i < 10; i++) {
        await joinSocket(code, `Bot${i}`);
        await new Promise((r) => setTimeout(r, 100));
      }
    })();
    // Press Save by hand-like down and up at its middle while the views keep coming.
    for (let i = 0; i < 8 && (await host.locator("[data-name-box]").count()) > 0; i++) {
      const at = await host.evaluate(() => {
        const r = document.querySelector("[data-name-save]")?.getBoundingClientRect();
        return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
      });
      if (at) await host.mouse.click(at.x, at.y);
      await host.waitForTimeout(150);
    }
    await joining;
    await host.locator('#projector [data-seat] .name', { hasText: /^Sue$/ }).waitFor({ timeout: WAIT });
  });

  test("pressing another seat with a box open gives that seat its own name, and Save renames only it", async () => {
    const { host, code } = await waitingRoom();
    await joinSocket(code, "Ann");
    await joinSocket(code, "Ben");
    await host.waitForFunction(() => document.querySelectorAll("#projector [data-seat]").length === 2, null, { timeout: WAIT });
    await pressSeat(host, "Ann");
    await host.keyboard.type("Zed");
    await pressSeat(host, "Ben");
    assert.equal(await host.locator("[data-name-input]").inputValue(), "Ben");
    await host.keyboard.type("Bo");
    await host.click("[data-name-save]");
    await host.locator('#projector [data-seat] .name', { hasText: /^Bo$/ }).waitFor({ timeout: WAIT });
    assert.equal(await host.locator('#projector [data-seat] .name', { hasText: /^Ann$/ }).count(), 1, "Ann keeps her name");
  });

  test("Enter saves and Esc shuts the box; a seat opens from the keyboard", async () => {
    const { host, code } = await waitingRoom();
    await joinSocket(code, "Ann");
    await joinSocket(code, "Ben");
    await host.waitForFunction(() => document.querySelectorAll("#projector [data-seat]").length === 2, null, { timeout: WAIT });
    const seat = host.locator('#projector [data-seat]:has(.name:text-is("Ann"))');
    await seat.focus();
    await host.keyboard.press("Enter");
    await host.locator("[data-name-box]").waitFor({ timeout: WAIT });
    assert.equal(await host.locator("[data-name-input]").inputValue(), "Ann");
    await host.keyboard.press("Escape");
    await host.locator("[data-name-box]").waitFor({ state: "detached", timeout: WAIT });
    await host.keyboard.press("Space");
    await host.locator("[data-name-box]").waitFor({ timeout: WAIT });
    await host.keyboard.type("Anna");
    await host.keyboard.press("Enter");
    await host.locator('#projector [data-seat] .name', { hasText: /^Anna$/ }).waitFor({ timeout: WAIT });
  });

  test("Remove takes two clicks", async () => {
    const { host, code } = await waitingRoom();
    await joinSocket(code, "Ann");
    const ben = await joinPage(code, "Ben");
    await host.waitForFunction(() => document.querySelectorAll("#projector [data-seat]").length === 2, null, { timeout: WAIT });
    await pressSeat(host, "Ben");
    await host.click("[data-name-remove]");
    await host.locator("[data-name-remove]", { hasText: "Really remove?" }).waitFor({ timeout: WAIT });
    assert.equal(await host.locator('#projector [data-seat]:has(.name:text-is("Ben"))').count(), 1, "one click removes nobody");
    await host.click("[data-name-remove]");
    await host.locator('#projector [data-seat]:has(.name:text-is("Ben"))').waitFor({ state: "detached", timeout: WAIT });
    await host.locator("[data-name-box]").waitFor({ state: "detached", timeout: WAIT });
    await ben.locator("h1", { hasText: "You were removed from the game" }).waitFor({ timeout: WAIT });
  });

  test("a refused name shows in the box", async () => {
    const { host, code } = await waitingRoom();
    await joinSocket(code, "Ann");
    await joinSocket(code, "Ben");
    await host.waitForFunction(() => document.querySelectorAll("#projector [data-seat]").length === 2, null, { timeout: WAIT });
    await pressSeat(host, "Ann");
    await host.fill("[data-name-input]", "fitte");
    await host.click("[data-name-save]");
    await host.locator(".name-error", { hasText: "That name isn't allowed." }).waitFor({ timeout: WAIT });
    assert.equal(await host.locator("[data-name-input]").inputValue(), "fitte", "what was typed stays");
    assert.equal(await host.locator('#projector [data-seat] .name', { hasText: /^Ann$/ }).count(), 1);
  });

  test("the box shuts when its student is removed another way", async () => {
    const { host, code } = await waitingRoom();
    await joinSocket(code, "Ann");
    await joinSocket(code, "Ben");
    await host.waitForFunction(() => document.querySelectorAll("#projector [data-seat]").length === 2, null, { timeout: WAIT });
    await pressSeat(host, "Ben");
    // The control window kicks Ben, over a connection of its own.
    const pid = await host.locator('#projector [data-seat]:has(.name:text-is("Ben"))').getAttribute("data-seat");
    const ws = new WebSocket(server.url.replace(/^http/, "ws") + "/api/ws");
    sockets.push(ws);
    ws.addEventListener("open", () => ws.send(JSON.stringify({ t: "control", code, token: crypto.randomUUID(), passcode: PASSCODE })));
    ws.addEventListener("message", (ev) => {
      if (JSON.parse(String(ev.data)).t === "view") ws.send(JSON.stringify({ t: "cmd", cmd: "kick", pid }));
    });
    await host.locator("[data-name-box]").waitFor({ state: "detached", timeout: WAIT });
  });


  // ---- Back to room: the projector tab closed ----
  /** Closes the host page and opens /host again in the same browser (a closed tab, not a reload). */
  async function reopenHost(host: any, path = "/host"): Promise<any> {
    const ctx = host.context();
    await host.close();
    const page = await ctx.newPage();
    page.on("pageerror", (e: Error) => pageErrors.push(`${path}: ${e.message}`));
    await page.goto(server.url + path);
    return page;
  }
  const lastRoom = (page: any): Promise<string | null> => page.evaluate(() => localStorage.getItem("wordfire.lastRoom"));

  test("Back to room: a closed projector tab comes back in one click", async () => {
    const { host, code } = await waitingRoom();
    await joinSocket(code, "Ann");
    await host.locator("#projector .seat", { hasText: "Ann" }).waitFor({ timeout: WAIT });
    const token = JSON.parse((await lastRoom(host))!).hostToken;
    const page = await reopenHost(host);
    await page.setViewportSize({ width: 1366, height: 641 });
    await page.locator("#card-back").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await page.locator("#back-line").textContent(), `Your room ${code} is still running, with 1 student.`);
    assert.equal(await page.locator("#back-line .back-code").textContent(), code);
    assert.equal(await page.locator("#back-btn").textContent(), `Back to room ${code}`);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "back-btn");
    for (const id of ["card-welcome", "card-create", "card-link", "card-rejoin"]) assert.equal(await page.locator(`#${id}`).isVisible(), false, id);
    assert.ok(!(await page.content()).includes(token), "the host token is never on the page");
    const fits = await page.evaluate(() => document.scrollingElement!.scrollHeight <= innerHeight && document.scrollingElement!.scrollWidth <= innerWidth);
    assert.ok(fits, "the card fits a laptop window without scrolling");
    await page.click("#back-btn");
    await page.locator(".p-code", { hasText: code }).waitFor({ timeout: WAIT });
    await page.locator("#projector .seat", { hasText: "Ann" }).waitFor({ timeout: WAIT });
    assert.equal(await rooms(), 1);
    await page.reload();
    await page.locator(".p-code", { hasText: code }).waitFor({ timeout: WAIT });
    assert.equal(await page.locator("#card-back").isVisible(), false);
  });

  test("Back to room: a room that has gone shows today's card and says nothing", async () => {
    const page = await newPage(`/host#${DEV_LINK_SECRET}`, "domcontentloaded");
    await waitForKey(page, "t1.");
    await page.evaluate(() => localStorage.setItem("wordfire.lastRoom", JSON.stringify({ code: "ZZZQ", hostToken: "gone", at: Date.now() })));
    await page.goto(server.url + "/host");
    await page.locator("#createbtn").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await page.locator("#card-back").isVisible(), false);
    assert.equal(await page.locator("#createerror").textContent(), "");
    await page.waitForFunction(() => localStorage.getItem("wordfire.lastRoom") === null, null, { timeout: WAIT });
    assert.equal(await rooms(), 0);
  });

  test("Back to room: a demo is never remembered", async () => {
    const { page } = await startDemoFromWelcome();
    await page.waitForFunction(() => document.querySelectorAll("#projector .seat").length >= 2, null, { timeout: WAIT });
    assert.equal(await lastRoom(page), null);
    const again = await newTab(page, "/host");
    await again.locator("#createbtn").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await again.locator("#card-back").isVisible(), false);
  });

  test("Back to room: Start a new room instead opens the Create card, and the old room keeps running", async () => {
    const { host, code } = await waitingRoom();
    const page = await reopenHost(host);
    await page.locator("#card-back").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await page.locator("#back-line").textContent(), `Your room ${code} is still running.`);
    await page.click("#back-new");
    await page.locator("#createbtn").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await page.evaluate(() => document.activeElement?.id), "createbtn");
    assert.equal(await rooms(), 1);
    await page.click("#createbtn");
    await page.locator(".p-code").waitFor({ timeout: WAIT });
    const newCode = ((await page.locator(".p-code").textContent()) ?? "").trim();
    assert.notEqual(newCode, code);
    await page.waitForFunction((c: string) => JSON.parse(localStorage.getItem("wordfire.lastRoom") ?? "{}").code === c, newCode, { timeout: WAIT });
  });

  test("Back to room: a room made with the passcode on a computer that isn't remembered", async () => {
    const host = await newPage("/host");
    await host.click("#havepass");
    await host.fill("#passcode", PASSCODE);
    await host.click("#createbtn");
    await host.locator(".p-code").waitFor({ timeout: WAIT });
    const code = ((await host.locator(".p-code").textContent()) ?? "").trim();
    const page = await reopenHost(host);
    await page.locator("#card-back").waitFor({ state: "visible", timeout: WAIT });
    await page.click("#back-new");
    await page.locator("#passcode").waitFor({ state: "visible", timeout: WAIT });
    const again = await reopenHost(page);
    await again.locator("#card-back").waitFor({ state: "visible", timeout: WAIT });
    await again.click("#back-btn");
    await again.locator(".p-code", { hasText: code }).waitFor({ timeout: WAIT });
  });

  test("Back to room: a room that closes before the click says so, with the passcode box on a computer that isn't remembered", async () => {
    const host = await newPage("/host");
    await host.click("#havepass");
    await host.fill("#passcode", PASSCODE);
    await host.click("#createbtn");
    await host.locator(".p-code").waitFor({ timeout: WAIT });
    const page = await reopenHost(host);
    await page.locator("#card-back").waitFor({ state: "visible", timeout: WAIT });
    // The room goes before the click (as when the game is updated): a new server on the same port has no rooms.
    await server.close();
    server = await startDevServer(Number(new URL(server.url).port));
    await page.click("#back-btn");
    await page.locator("#createerror", { hasText: "That room has closed. Create a new one." }).waitFor({ timeout: WAIT });
    await page.locator("#passcode").waitFor({ state: "visible", timeout: WAIT });
  });

  test("Back to room: a check with no answer keeps the room for next time", async () => {
    const { host, code } = await waitingRoom();
    const ctx = host.context();
    await host.close();
    const page = await ctx.newPage();
    await page.routeWebSocket("**/api/ws", () => {}); // the socket opens and nothing ever answers
    await page.goto(server.url + "/host");
    await page.locator("#createbtn").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await page.locator("#card-back").isVisible(), false);
    assert.equal(JSON.parse((await lastRoom(page)) ?? "{}").code, code, "not forgotten after no answer");
    const again = await ctx.newPage();
    await again.goto(server.url + "/host");
    await again.locator("#card-back").waitFor({ state: "visible", timeout: WAIT });
  });

  test("Forget this computer forgets its last room too", async () => {
    const { host } = await waitingRoom();
    const page = await reopenHost(host);
    await page.locator("#card-back").waitFor({ state: "visible", timeout: WAIT });
    await page.click("#back-new");
    await page.click("#forget-link");
    assert.equal(await lastRoom(page), null);
  });

  test("Back to room with the old tab still open: both show the room", async () => {
    const { host, code } = await waitingRoom();
    const page = await newTab(host, "/host");
    await page.locator("#card-back").waitFor({ state: "visible", timeout: WAIT });
    await page.click("#back-btn");
    await page.locator(".p-code", { hasText: code }).waitFor({ timeout: WAIT });
    await joinSocket(code, "Bo");
    for (const p of [host, page]) await p.locator("#projector .seat", { hasText: "Bo" }).waitFor({ timeout: WAIT });
  });

});
