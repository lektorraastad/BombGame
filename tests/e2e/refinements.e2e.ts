// End-to-end tests for the refinements of 28 December 2026: what only a real browser can show
// (what a tap hits, what moves, what fits). Real dev server, Chromium via Playwright.
import { test, before, after, beforeEach, afterEach, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { startDevServer } from "../../scripts/dev-server.ts";
import { findPlaywright, notFound } from "../../scripts/playwright-path.ts";

const PLAYWRIGHT = findPlaywright();
if (PLAYWRIGHT === null) test("Playwright is installed", () => assert.fail(notFound()));

delete process.env.HOST_PASSCODE; // the dev server then uses "test"
const WAIT = 15_000;
const LAPTOP = { width: 1366, height: 768 };
const KNOWN = readFileSync(new URL("../../data/generated/known.txt", import.meta.url), "utf8").split("\n").filter(Boolean);

let browser: any;
let server: { url: string; close(): Promise<void> };
const contexts: any[] = [];
const sockets: WebSocket[] = [];
const pageErrors: string[] = [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(what: string, fn: () => T | null | undefined | false, ms = WAIT): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await sleep(25);
  }
}

async function newPage(path: string, viewport = LAPTOP, prepare?: (ctx: any) => Promise<void>): Promise<any> {
  const ctx = await browser.newContext({ viewport });
  contexts.push(ctx);
  await ctx.addInitScript(() => { try { localStorage.setItem("wordfire.controlsHint", "seen"); } catch {} });
  await prepare?.(ctx);
  const page = await ctx.newPage();
  page.on("pageerror", (e: Error) => pageErrors.push(`${path}: ${e.message}`));
  await page.goto(server.url + path);
  return page;
}

/** A plain WebSocket player or control window: its latest view, and its messages' replies. */
async function socket(first: object) {
  const ws = new WebSocket(server.url.replace(/^http/, "ws") + "/api/ws");
  sockets.push(ws);
  let view: any = null;
  const replies: any[] = [];
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(String(e.data));
    if (m.t === "view") view = m.view;
    else if (m.t === "result" || m.t === "error") replies.push(m);
  });
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  ws.send(JSON.stringify(first));
  await until("a first view", () => view ?? (replies.length ? assert.fail(JSON.stringify(replies)) : null));
  return { send: (m: object) => ws.send(JSON.stringify(m)), view: () => view, replies };
}

async function room(viewport = LAPTOP) {
  const host = await newPage("/host", viewport);
  await host.click("#havepass");
  await host.fill("#passcode", "test");
  await host.click("#createbtn");
  const code = (await host.locator(".p-code").textContent({ timeout: WAIT })).replace(/\s/g, "");
  const ctl = await socket({ t: "control", code, token: crypto.randomUUID(), passcode: "test" });
  const cmd = async (m: object) => {
    const n = ctl.replies.length;
    ctl.send({ t: "cmd", ...m });
    const r = await until("a reply", () => ctl.replies[n]);
    assert.ok(r.ok, `${JSON.stringify(m)}: ${r.reason}`);
  };
  return { host, code, view: ctl.view, cmd };
}
const bots = (code: string, names: string[]) =>
  Promise.all(names.map(async (nickname) => ({ nickname, ...(await socket({ t: "join", code, token: crypto.randomUUID(), nickname })) })));

async function joinPage(code: string, nick: string, viewport = LAPTOP, prepare?: (ctx: any) => Promise<void>) {
  const page = await newPage("/", viewport, prepare);
  await page.fill("#code", code);
  await page.fill("#nick", nick);
  await page.press("#nick", "Enter");
  await page.locator("main.lobby").waitFor({ timeout: WAIT });
  return page;
}

const SETTINGS = { mode: "classic", timerStyle: "visible", turnTime: 60, startLives: 3, maxLives: 5, liveTyping: true, promptTypes: ["contains"] };
/** A long known word for the prompt, not used before. */
function longWord(prompt: { text: string }, used: Set<string>): string {
  const w = KNOWN.filter((k) => k.includes(prompt.text.toLowerCase()) && !used.has(k) && k.length <= 14).sort((a, b) => b.length - a.length)[0];
  assert.ok(w, `no word for ${prompt.text}`);
  used.add(w);
  return w;
}

describe("refinements end to end", { skip: PLAYWRIGHT === null ? "Playwright is not installed" : false }, () => {
  before(async () => {
    browser = await (await import(PLAYWRIGHT!)).chromium.launch();
  });
  beforeEach(async () => {
    server = await startDevServer(0);
  });
  afterEach(async () => {
    try {
      for (const ws of sockets.splice(0)) ws.close();
      await Promise.all(contexts.splice(0).map((c) => c.close()));
      assert.deepEqual(pageErrors.splice(0), []);
    } finally {
      await server?.close();
    }
  });
  after(async () => {
    await browser?.close();
  });

  // ---- First screens ----

  test("1: a tap on Join hits Join, in a narrow window too", async () => {
    for (const width of [390, 800, 1366]) {
      const page = await newPage("/", { width, height: 844 });
      const hit = await page.locator("#joinbtn").evaluate((b: HTMLElement) => {
        const r = b.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id;
      });
      assert.equal(hit, "joinbtn", `${width} wide`);
    }
  });

  test("2: every mode's name fits its button on Create a room", async () => {
    for (const width of [340, 390, 480, 1366]) {
      const page = await newPage("/host", { width, height: 844 });
      await page.click("#havepass");
      const facts = await page.evaluate(() => {
        const btns = [...document.querySelectorAll("[data-create-mode]")] as HTMLElement[];
        const box = btns[0].parentElement!.getBoundingClientRect();
        return btns.map((b) => {
          const r = b.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(b);
          const t = range.getBoundingClientRect();
          return { name: b.textContent, l: r.left, r: r.right, t: r.top, b: r.bottom, fits: t.left >= r.left + 3 && t.right <= r.right - 3, inside: r.left >= box.left && r.right <= box.right + 0.5 };
        });
      });
      for (const f of facts) assert.ok(f.fits && f.inside, `${width} wide: ${JSON.stringify(f)}`);
      facts.forEach((a: any, i: number) => facts.slice(i + 1).forEach((b: any) =>
        assert.ok(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, `${width} wide: ${a.name} over ${b.name}`)));
    }
  });

  test("17: the mouse resting on the bottom edge of Join does not make it shiver", async () => {
    const page = await newPage("/");
    const at = await page.locator("#joinbtn").evaluate((b: HTMLElement) => {
      (window as any).enters = 0;
      b.addEventListener("mouseenter", () => (window as any).enters++);
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.bottom - 1 };
    });
    await page.mouse.move(at.x, at.y + 40);
    for (let i = 0; i < 40; i++) { await page.mouse.move(at.x + (i % 2), at.y); await sleep(20); }
    assert.ok((await page.evaluate(() => (window as any).enters)) <= 1);
  });

  // ---- The circle ----

  /** A Classic game where every bot has played a long word. Returns the student's page and the room. */
  async function longWordGame(names: string[], me: string) {
    const r = await room({ width: 1920, height: 1080 });
    const page = await joinPage(r.code, me);
    const players = await bots(r.code, names);
    await r.cmd({ cmd: "settings", settings: SETTINGS });
    await r.cmd({ cmd: "start" });
    await until("the first turn", () => r.view().mode?.current && !(r.view().startsInMs > 0));
    const used = new Set<string>();
    for (let i = 0; i <= names.length; i++) {
      const v = r.view();
      const cur = v.mode.current;
      const who = players.find((b) => b.view().me?.id === cur || b.nickname === v.players.find((p: any) => p.id === cur)?.nickname);
      const w = longWord(v.prompt, used);
      if (who) who.send({ t: "submit", word: w });
      else { await page.fill("#word", w); await page.press("#word", "Enter"); }
      await until("the next turn", () => r.view().mode?.current !== cur);
    }
    await sleep(900);
    return { page, r };
  }
  /** Words, hearts and names of one seat lying over another seat's name or emoji, by more than `slack` px both ways. */
  const collisions = (page: any, circle: string, slack: number): Promise<string[]> => page.evaluate(([sel, slackPx]: [string, number]) => {
    const out: string[] = [];
    for (const c of document.querySelectorAll(sel)) {
      const seats = [...c.querySelectorAll(":scope > .seat")];
      seats.forEach((a, i) => seats.forEach((b, j) => {
        if (i === j) return;
        for (const ea of a.querySelectorAll(".name, .last-word")) for (const eb of b.querySelectorAll(".name, .avatar")) {
          if (!(ea as any).checkVisibility() || !(eb as any).checkVisibility()) continue;
          const x = { r: ea.getBoundingClientRect(), t: `${ea.className} ${ea.textContent}` }, y = { r: eb.getBoundingClientRect(), t: `${eb.className} ${eb.textContent || "emoji"}` };
          const w = Math.min(x.r.right, y.r.right) - Math.max(x.r.left, y.r.left), h = Math.min(x.r.bottom, y.r.bottom) - Math.max(x.r.top, y.r.top);
          if (w > slackPx && h > slackPx) out.push(`${x.t} over ${y.t} by ${Math.round(w)}x${Math.round(h)}`);
        }
      }));
    }
    return out;
  }, [circle, slack]);

  const CLASS_15 = ["Ingrid", "Kristian Johnsen", "Emil", "Aisha", "Mats", "Nora", "Filip", "Ella", "Oskar", "Maja", "Henrik", "Aleksandra Berg", "Sander", "Emma"];

  test("6 and 7: a phone never slides sideways, and a 150% zoom keeps words off the names", async () => {
    const { page } = await longWordGame(CLASS_15, "Thea");
    await page.setViewportSize({ width: 911, height: 512 });
    await sleep(300);
    assert.deepEqual(await collisions(page, ".arena .circle", 3), []);
    for (const width of [390, 340]) {
      await page.setViewportSize({ width, height: 844 });
      await sleep(300);
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= width, `${width} wide: slides sideways`);
      const off = await page.evaluate(() => [...document.querySelectorAll(".seat .name, .seat .last-word, .lt, .spotlight")].filter((e) => (e as any).checkVisibility()).filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }).map((e) => e.textContent));
      assert.deepEqual(off, [], `${width} wide`);
      assert.deepEqual(await collisions(page, ".arena .circle", 3), [], `${width} wide`);
    }
  });

  test("3: Groups with 27 keeps every seat clear of its neighbours", async () => {
    const r = await room({ width: 1920, height: 1080 });
    const players = await bots(r.code, [...CLASS_15, "Lukas", "Kari", "Per", "Ida", "Jakob", "Maximilian Olsen", "Noah", "Amalie", "Elias", "Hedda", "Tobias", "Selma", "Christoffer H"]);
    await r.cmd({ cmd: "settings", settings: { ...SETTINGS, mode: "groups" } });
    await r.cmd({ cmd: "start" });
    await until("the first turns", () => players.some((p) => p.view().me?.isOn) && !(r.view().startsInMs > 0));
    const used = new Set<string>();
    for (let i = 0; i < 12; i++) {
      for (const p of players) if (p.view().me?.isOn && p.view().prompt) p.send({ t: "submit", word: longWord(p.view().prompt, used) });
      await sleep(150);
    }
    await sleep(900);
    for (const v of [{ width: 1920, height: 1080 }, LAPTOP, { width: 1280, height: 720 }]) {
      await r.host.setViewportSize(v);
      await sleep(250);
      assert.equal(await r.host.locator(".g-table").count(), 3);
      assert.deepEqual(await collisions(r.host, ".g-table .circle", 3), [], `${v.width} wide`);
    }
  });
});
