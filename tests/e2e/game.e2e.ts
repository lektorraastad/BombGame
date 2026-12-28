// End-to-end tests: the real dev server, driven through Chromium with Playwright.
// Run with `npm run test:e2e`. Fails with a message when Playwright isn't found (scripts/playwright-path.ts).
import { test, before, after, beforeEach, afterEach, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { startDevServer, DEV_LINK_SECRET } from "../../scripts/dev-server.ts";
import { findPlaywright, notFound } from "../../scripts/playwright-path.ts";
import { FINALE } from "../../public/app/finale.js";

const PLAYWRIGHT = findPlaywright();
const HAVE_PLAYWRIGHT = PLAYWRIGHT !== null;
// Without Playwright nothing below can run: one failing test says why, so the run never passes empty.
if (!HAVE_PLAYWRIGHT) test("Playwright is installed", () => assert.fail(notFound()));

delete process.env.HOST_PASSCODE; // the dev server then uses "test"
const PASSCODE = "test";
const WAIT = 15_000;
/** /host while this computer's room still runs shows Back to room first: take "Start a new room instead". */
async function pastBackCard(page: any): Promise<void> {
  await page.locator("#card-back").waitFor({ state: "visible", timeout: 15_000 });
  await page.click("#back-new");
}
/** The finale's length, from when the results show to its end picture. */
const FINALE_END_MS = FINALE.END;

const generated = (f: string) => readFileSync(new URL(`../../data/generated/${f}`, import.meta.url), "utf8").split("\n").filter(Boolean);
const KNOWN = HAVE_PLAYWRIGHT ? generated("known.txt") : [];

type Prompt = { text: string; type: "contains" | "starts" | "ends" };
const TYPE_OF: Record<string, Prompt["type"]> = { CONTAINS: "contains", "STARTS WITH": "starts", "ENDS WITH": "ends" };

/** A known word that fits the prompt, preferring ordinary lengths. */
function wordFor(p: Prompt): string {
  const t = p.text.toLowerCase();
  const fits = (w: string) =>
    p.type === "contains" ? w.includes(t) : p.type === "starts" ? w.startsWith(t) : w.endsWith(t);
  // Every prompt the game deals has one (data/generated/prompts.json, checked on 30 November 2026).
  const found = KNOWN.find((w) => w.length >= 4 && w.length <= 9 && fits(w));
  assert.ok(found, `no known word of 4 to 9 letters for ${p.type} ${p.text}`);
  return found;
}

/** The longest known word that fits the prompt (for checks on long words). */
function longWordFor(p: Prompt): string {
  const t = p.text.toLowerCase();
  const fits = (w: string) =>
    p.type === "contains" ? w.includes(t) : p.type === "starts" ? w.startsWith(t) : w.endsWith(t);
  const found = KNOWN.filter(fits).reduce((a, w) => (w.length > a.length ? w : a), "");
  assert.ok(found, `no known word for ${p.type} ${p.text}`);
  return found;
}

/** How many rows of tiles each matching element's tiles sit on, measured in one step (screens redraw often). */
async function tileRows(page: any, sel: string): Promise<number[]> {
  return page.evaluate((s: string) =>
    [...document.querySelectorAll(s)].map((el) => new Set([...el.querySelectorAll(".tile")].map((t) => Math.round((t as HTMLElement).offsetTop / 4))).size),
  sel);
}

/**
 * How many lines each matching element's word sits on, measured in one step: rows of tiles for a
 * word drawn as tiles, the lines of its text for a word drawn as plain text (.ptext). Either way a
 * past word must be one line, whichever way the screen draws it.
 */
async function wordLines(page: any, sel: string): Promise<number[]> {
  return page.evaluate((s: string) =>
    [...document.querySelectorAll(s)].map((el) => {
      const tiles = [...el.querySelectorAll(".tile")];
      if (tiles.length) return new Set(tiles.map((t) => Math.round((t as HTMLElement).offsetTop / 4))).size;
      const text = el.querySelector(".ptext") ?? el;
      const range = document.createRange();
      range.selectNodeContents(text);
      return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top / 4))).size;
    }),
  sel);
}

/** Names with more than 10 characters: they step down in size to stay on one line (render-circle.js nameClass). */
const isLongName = (name: string) => Array.from(name).length > 10;

/**
 * Every seat's name on a circle with its font size, whether it is on one line, and whether it was
 * cut with "…" (wider than its pill), measured in one step.
 */
async function nameFacts(page: any, circleSel: string): Promise<{ name: string; size: number; lines: number; cut: boolean }[]> {
  return page.evaluate((sel: string) =>
    [...document.querySelectorAll(`${sel} > .seat .name`)].map((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top / 4))).size;
      // A name shortened to fit ("Aleksandra") has its whole text as a title.
      return { name: el.getAttribute("title") || (el.textContent ?? ""), size: parseFloat(getComputedStyle(el).fontSize), lines, cut: el.scrollWidth > el.clientWidth + 0.5 };
    }),
  circleSel);
}

/**
 * Names cut with "…" where they shouldn't be: only a long name with another long name as a near
 * neighbour round the circle (the next seat or the one after, which is the next seat on the same
 * ring with two rings) may be cut, to stay clear of it. `facts` are in seat order. This is a
 * looser test than the page's own rule (seatRooms in public/app/render-circle.js pairs long names
 * at a similar height, on either ring): if that rule changes, check this one still agrees.
 */
function badCuts(facts: { name: string; cut: boolean }[]): string[] {
  const n = facts.length;
  const longAt = (i: number) => isLongName(facts[((i % n) + n) % n].name);
  return facts.filter((f, i) => f.cut && !(isLongName(f.name) && [-2, -1, 1, 2].some((d) => longAt(i + d)))).map((f) => f.name);
}

/** The smallest font size among the short names (10 characters or fewer) and among the long ones. */
function minNameSizes(facts: { name: string; size: number }[]): { short: number; long: number } {
  const of = (long: boolean) => Math.min(...facts.filter((f) => isLongName(f.name) === long).map((f) => f.size));
  return { short: of(false), long: of(true) };
}

let pw: any;
let browser: any;
let server: { url: string; close(): Promise<void> };
const contexts: any[] = [];
/** WebSocket players of the current test, closed after it. */
const sockets: WebSocket[] = [];
/** Script errors and console errors from any page; each test checks there were none. */
const pageErrors: string[] = [];

/** Each page gets its own browser context, as if on its own laptop. */
async function newPage(path: string, viewport = { width: 1280, height: 800 }): Promise<any> {
  const ctx = await browser.newContext({ viewport });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.on("pageerror", (e: Error) => pageErrors.push(`${path}: ${e.message}`));
  page.on("console", (m: any) => {
    if (m.type() === "error") pageErrors.push(`${path}: ${m.text()}`);
  });
  await page.goto(server.url + path);
  return page;
}

/** Another tab in the same browser as `page` (the same localStorage, a fresh sessionStorage). */
async function newTab(page: any, path: string): Promise<any> {
  const tab = await page.context().newPage();
  tab.on("pageerror", (e: Error) => pageErrors.push(`${path}: ${e.message}`));
  tab.on("console", (m: any) => {
    if (m.type() === "error") pageErrors.push(`${path}: ${m.text()}`);
  });
  await tab.goto(server.url + path);
  return tab;
}

/** Closes every page of the test, then checks no page had a script or console error. */
async function closeContexts(): Promise<void> {
  for (const ws of sockets.splice(0)) ws.close();
  await Promise.all(contexts.splice(0).map((c) => c.close()));
  assert.deepEqual(pageErrors.splice(0), []);
}

/** Opens /host, creates a room and returns the projector page and the room code. */
async function hostRoom(): Promise<{ host: any; code: string }> {
  const host = await newPage("/host");
  await host.click("#havepass");
  await host.fill("#passcode", PASSCODE);
  await host.click("#createbtn");
  const code = (await host.locator(".p-code").textContent({ timeout: WAIT })).trim();
  assert.match(code, /^[A-Z]{4}$/);
  return { host, code };
}

async function joinPlayer(code: string, nickname: string, viewport?: { width: number; height: number }): Promise<any> {
  const page = await newPage("/", viewport);
  await page.fill("#code", code);
  await page.fill("#nick", nickname);
  await page.click("#joinbtn");
  await page.locator("main.lobby").waitFor({ timeout: WAIT });
  return page;
}

/**
 * Changes settings the way the control panel does: a control connection with the projector tab's
 * host token sends {t:"cmd", cmd:"settings"}. Resolves once the server accepts them.
 */
async function settings(host: any, code: string, values: Record<string, unknown>): Promise<void> {
  const res = await host.evaluate(
    ({ code, values }: { code: string; values: Record<string, unknown> }) =>
      new Promise((resolve) => {
        const ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/api/ws");
        const hostToken = sessionStorage.getItem("bomb.hostToken");
        ws.onopen = () => ws.send(JSON.stringify({ t: "control", code, token: crypto.randomUUID(), hostToken }));
        ws.onmessage = (ev) => {
          const m = JSON.parse(String(ev.data));
          if (m.t === "welcome") ws.send(JSON.stringify({ t: "cmd", cmd: "settings", settings: values }));
          else if (m.t === "result" || m.t === "error") {
            ws.close();
            resolve(m);
          }
        };
      }),
    { code, values },
  );
  assert.deepEqual(res, { t: "result", ok: true });
}

/** Sends a host command over a control connection, as settings() does. */
async function command(host: any, code: string, cmd: string): Promise<void> {
  const res = await host.evaluate(
    ({ code, cmd }: { code: string; cmd: string }) =>
      new Promise((resolve) => {
        const ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/api/ws");
        const hostToken = sessionStorage.getItem("bomb.hostToken");
        ws.onopen = () => ws.send(JSON.stringify({ t: "control", code, token: crypto.randomUUID(), hostToken }));
        ws.onmessage = (ev) => {
          const m = JSON.parse(String(ev.data));
          if (m.t === "welcome") ws.send(JSON.stringify({ t: "cmd", cmd }));
          else if (m.t === "result" || m.t === "error") {
            ws.close();
            resolve(m);
          }
        };
      }),
    { code, cmd },
  );
  assert.deepEqual(res, { t: "result", ok: true }, cmd);
}

/**
 * Skips prompts, as the control panel's Skip does, until `choose` finds what the test needs for one,
 * so no test depends on the random prompt having it. `current` reads the prompt being answered (the
 * projector's, or a player's view). Recent prompts are never dealt again, so each skip brings new
 * letters. Returns that prompt and what `choose` found for it; fails naming every prompt tried.
 */
async function promptWith<T>(
  host: any, code: string, current: () => Promise<Prompt> | Prompt, choose: (p: Prompt) => T | undefined, what: string,
): Promise<{ prompt: Prompt; found: T }> {
  const tried: string[] = [];
  for (let k = 0; k < 20; k++) {
    const prompt = await current();
    const found = choose(prompt);
    if (found !== undefined) return { prompt, found };
    tried.push(`${prompt.type} "${prompt.text}"`);
    await command(host, code, "skip");
    const deadline = Date.now() + WAIT;
    for (;;) {
      const now = await current();
      if (now.text !== prompt.text || now.type !== prompt.type) break;
      assert.ok(Date.now() < deadline, `no new prompt after skipping ${prompt.type} "${prompt.text}"`);
      await host.waitForTimeout(25);
    }
  }
  assert.fail(`${what}: none of 20 prompts had one (${tried.join(", ")})`);
}

/**
 * Shows the host bar, as a teacher's mouse does: it hides 2 s after the mouse stops and ignores
 * clicks while hidden. Moves the mouse a little in the top-left corner (over no button).
 */
async function showBar(host: any): Promise<any> {
  await host.mouse.move(8 + Math.random() * 4, 8 + Math.random() * 4);
  const bar = host.locator("#hostbar .host-bar:not(.hidden)");
  await bar.waitFor({ timeout: WAIT });
  return bar;
}

/**
 * Opens the ⚙ overlay on the projector and returns its locator: from the lobby's corner, or from the
 * host bar during and after a game.
 */
async function openOverlay(host: any): Promise<any> {
  if ((await host.locator("#projector [data-more]").count()) > 0) await host.click("#projector [data-more]");
  else {
    const bar = await showBar(host);
    await bar.locator("button[data-more]").click();
  }
  const overlay = host.locator("#overlay");
  await overlay.locator(".ctl").waitFor({ timeout: WAIT });
  return overlay;
}

/** Starts the game from the lobby's bomb, the Start button (a click: the sound is unlocked too). */
async function startGame(host: any): Promise<void> {
  await host.locator("#projector [data-start]:not([disabled])").click();
  await host.locator(".p-classic, .p-everyone").waitFor({ timeout: WAIT });
}

/** The prompt the projector shows. A room that deals "contains" alone has no label on the bomb. */
async function projectorPrompt(host: any): Promise<Prompt> {
  const text = (await host.locator("#projector .p-prompt").textContent({ timeout: WAIT })).trim();
  const label = host.locator("#projector .p-ask");
  const ask = (await label.count()) > 0 ? (await label.textContent()).trim() : "CONTAINS";
  return { text, type: TYPE_OF[ask] };
}

/** The player whose screen says it's their turn. */
async function playerOnTurn(players: any[]): Promise<any> {
  const deadline = Date.now() + WAIT;
  while (Date.now() < deadline) {
    for (const p of players) if ((await p.locator("main.turn-on").count()) > 0) return p;
    await players[0].waitForTimeout(50);
  }
  throw new Error("nobody's turn");
}

/** A player joined over the WebSocket API, as scripts/load-test.ts does. It keeps its latest view. */
async function wsPlayer(code: string, nickname: string): Promise<{ send(m: object): void; view(): any; close(): void }> {
  const ws = new WebSocket(server.url.replace(/^http/, "ws") + "/api/ws");
  let view: any = null;
  let welcomed: (ok: boolean) => void;
  const joined = new Promise<boolean>((r) => (welcomed = r));
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(String(ev.data));
    if (m.t === "view") view = m.view;
    else if (m.t === "welcome") welcomed(true);
    else if (m.t === "error") welcomed(false);
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error(`${nickname}: could not connect`)));
  });
  ws.send(JSON.stringify({ t: "join", code, token: crypto.randomUUID(), nickname }));
  assert.equal(await joined, true, `${nickname} could not join`);
  sockets.push(ws);
  return { send: (m) => ws.send(JSON.stringify(m)), view: () => view, close: () => ws.close() };
}

type Box = { left: number; top: number; right: number; bottom: number };
type Layout = { seats: number; ring1: number; seatBoxes: (Box & { name: string })[]; circle: Box; bomb: Box };

/**
 * Every seat on a circle, measured in one step (screens redraw often). A seat's box covers everything
 * drawn in it (emoji, name, hearts, word, badges), so a part that sticks out counts as the seat.
 */
async function circleLayout(page: any, circleSel: string): Promise<Layout> {
  // No named helper functions in here: tsx's name-keeping wrapper doesn't exist in the page.
  return page.evaluate((sel: string) => {
    const circle = document.querySelector(sel) as HTMLElement;
    const seatEls = [...circle.querySelectorAll(":scope > .seat")];
    const [c, bomb] = [circle, circle.querySelector("[data-bomb]")!].map((el) => el.getBoundingClientRect());
    const seatBoxes = seatEls.map((el) => {
      const r0 = el.getBoundingClientRect();
      const b = { left: r0.left, top: r0.top, right: r0.right, bottom: r0.bottom };
      for (const d of el.querySelectorAll("*")) {
        const r = d.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        b.left = Math.min(b.left, r.left);
        b.top = Math.min(b.top, r.top);
        b.right = Math.max(b.right, r.right);
        b.bottom = Math.max(b.bottom, r.bottom);
      }
      return { ...b, name: el.querySelector(".name")?.textContent ?? "" };
    });
    return {
      seats: seatEls.length,
      ring1: seatEls.filter((el) => el.classList.contains("ring-1")).length,
      seatBoxes,
      circle: { left: c.left, top: c.top, right: c.right, bottom: c.bottom },
      bomb: { left: bomb.left, top: bomb.top, right: bomb.right, bottom: bomb.bottom },
    };
  }, circleSel);
}

/**
 * How the countdown number sits on the bomb: the distance from the bomb's middle to the lower corners
 * of the digits' ink, against the inner edge of the bomb's light rim (bomb.js draws the body with
 * radius 34 and a 4-wide rim in a 120 box, so the rim starts 32 units out). Positive "clear" means
 * the digits end inside the dark body.
 */
async function countdownClearance(page: any, root: string): Promise<{ clear: number; text: string }> {
  return page.evaluate((sel: string) => {
    const count = document.querySelector(`${sel} [data-countdown]`) as HTMLElement;
    const bomb = document.querySelector(`${sel} [data-bomb]`)!.getBoundingClientRect();
    const r = count.getBoundingClientRect();
    const cs = getComputedStyle(count);
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = ctx.measureText(count.textContent ?? "");
    const k = r.width / m.width; // tabular figures may be wider than the canvas's
    const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize);
    const baseline = r.top + (lineHeight - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
    const bottom = baseline + m.actualBoundingBoxDescent;
    const [left, right] = [r.left - m.actualBoundingBoxLeft * k, r.left + m.actualBoundingBoxRight * k];
    const cx = bomb.left + bomb.width / 2, cy = bomb.top + bomb.height / 2;
    const corner = Math.max(Math.hypot(left - cx, bottom - cy), Math.hypot(right - cx, bottom - cy));
    // The dark body reaches 39.6 of the drawing's 120 units: the shell (R_BODY 41 in bomb.js) less half
    // its dark outline (2.8 wide); the light ring is outside it (polish batch 1; it was 32 before).
    return { clear: (39.6 / 120) * bomb.width - corner, text: count.textContent ?? "" };
  }, root);
}

/**
 * How far the arrow is off the current seat, in degrees: the direction from the bomb's middle to the
 * arrow's middle against the direction to the middle of the current seat. On the projector, or on a
 * student screen with root "main".
 */
async function arrowError(page: any, root = "#projector"): Promise<number> {
  return page.evaluate((sel: string) => {
    const bomb = document.querySelector(`${sel} [data-bomb]`)!.getBoundingClientRect();
    const arrow = document.querySelector(`${sel} .bomb-arrow polygon`)!.getBoundingClientRect();
    const seat = document.querySelector(`${sel} .seat.on`)!.getBoundingClientRect();
    const [cx, cy] = [bomb.left + bomb.width / 2, bomb.top + bomb.height / 2];
    const a = Math.atan2(arrow.left + arrow.width / 2 - cx, cy - (arrow.top + arrow.height / 2));
    const b = Math.atan2(seat.left + seat.width / 2 - cx, cy - (seat.top + seat.height / 2));
    return Math.abs(((((a - b) * 180) / Math.PI + 540) % 360) - 180);
  }, root);
}

/** Words of seat names (names with a space) that are split across two lines, measured in one step. */
async function splitNameWords(page: any, circleSel: string): Promise<string[]> {
  return page.evaluate((sel: string) => {
    const split: string[] = [];
    for (const el of document.querySelectorAll(`${sel} .seat .name`)) {
      const text = el.firstChild;
      if (!text || text.nodeType !== Node.TEXT_NODE || !/\s/.test(text.textContent ?? "")) continue;
      for (const m of (text.textContent ?? "").matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(text, m.index!);
        range.setEnd(text, m.index! + m[0].length);
        const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (tops.size > 1) split.push(m[0]);
      }
    }
    return split;
  }, circleSel);
}

/** Overlaps of more than half a pixel each way (sub-pixel rounding is not an overlap). */
const overlaps = (a: Box, b: Box) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

/** How much two boxes overlap, for the failure message. */
const by = (a: Box, b: Box) =>
  `by ${(Math.min(a.right, b.right) - Math.max(a.left, b.left)).toFixed(1)}×${(Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)).toFixed(1)} px`;

type SpotLayout = Layout & {
  spot: Box | null; spotText: string; arrow: Box | null; bombCx: number; bombCy: number; bombSize: number;
  minName: number; prompt: number; parts: { name: string; boxes: Box[] }[];
  /** The whole screen's box (#projector or the student's main), and the example answers' line. */
  screen: Box; examples: Box | null;
};

/**
 * A circle with its spotlight, measured in one step: the seats, the bomb, the spotlight's box and
 * text, the arrow's box, the smallest name's font size (the seat on its turn is a little bigger, so
 * every seat counts) and the prompt letters' font size.
 */
async function spotlightLayout(page: any, root: string): Promise<SpotLayout> {
  const l = await circleLayout(page, `${root} .circle`);
  const rest = await page.evaluate((sel: string) => {
    const spot = document.querySelector(`${sel} .circle > .spotlight`);
    const arrow = document.querySelector(`${sel} .bomb-arrow polygon`);
    const bomb = document.querySelector(`${sel} [data-bomb]`)!.getBoundingClientRect();
    const [s, a, screen, examples] = [spot, arrow, document.querySelector(sel), document.querySelector(`${sel} .p-examples`)].map((el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });
    // Each drawn part of each seat (emoji, name, hearts, word, badges), with anything inside it.
    const parts = [...document.querySelectorAll(`${sel} .circle > .seat`)].map((seat) => ({
      name: seat.querySelector(".name")?.textContent ?? "",
      boxes: [...seat.children].map((part) => {
        const r0 = part.getBoundingClientRect();
        const b = { left: r0.left, top: r0.top, right: r0.right, bottom: r0.bottom };
        for (const d of part.querySelectorAll("*")) {
          const r = d.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          b.left = Math.min(b.left, r.left);
          b.top = Math.min(b.top, r.top);
          b.right = Math.max(b.right, r.right);
          b.bottom = Math.max(b.bottom, r.bottom);
        }
        return b;
      }).filter((b) => b.right > b.left && b.bottom > b.top),
    }));
    const names = [...document.querySelectorAll(`${sel} .circle > .seat .name`)].map((el) => parseFloat(getComputedStyle(el).fontSize));
    const prompt = document.querySelector(`${sel} .p-prompt`);
    return {
      parts, spot: s, arrow: a, screen: screen!, examples, spotText: spot?.textContent ?? "",
      bombCx: bomb.left + bomb.width / 2, bombCy: bomb.top + bomb.height / 2, bombSize: bomb.width,
      minName: Math.min(...names), prompt: prompt ? parseFloat(getComputedStyle(prompt).fontSize) : 0,
    };
  }, root);
  return { ...l, ...rest };
}

/**
 * What is wrong with the seats, part by part: a drawn part of one seat (emoji, name, hearts, word)
 * on a part of another seat, on the bomb or on the example answers' line, or outside `within` (the
 * circle, or for a narrow oval the whole screen: then a long name may reach a little past the
 * circle at the side, but never off the screen or under the ⚙ overlay). Unlike whole seat boxes, two
 * seats' boxes may meet at their empty corners (a long word under one seat, beside the next seat's
 * hearts), as long as nothing drawn is covered.
 */
function seatPartProblems(l: SpotLayout, within: "circle" | "screen" = "circle"): string[] {
  const out: string[] = [];
  const p = l.parts;
  const c = within === "circle" ? l.circle : l.screen;
  for (let i = 0; i < p.length; i++) {
    for (let j = i + 1; j < p.length; j++) {
      for (const a of p[i].boxes) for (const b of p[j].boxes) if (overlaps(a, b)) out.push(`${p[i].name} overlaps ${p[j].name} ${by(a, b)}`);
    }
    for (const a of p[i].boxes) {
      if (overlaps(a, l.bomb)) out.push(`${p[i].name} overlaps the bomb ${by(a, l.bomb)}`);
      const past = Math.max(c.left - a.left, c.top - a.top, a.right - c.right, a.bottom - c.bottom);
      if (past > 0.5) out.push(`${p[i].name} is ${past.toFixed(1)} px outside the ${within}`);
      if (l.examples && overlaps(a, l.examples)) out.push(`${p[i].name} overlaps the example answers ${by(a, l.examples)}`);
    }
  }
  return [...new Set(out)];
}

/**
 * What is wrong with the spotlight: missing, on a seat, the bomb or the arrow, within the arrow's
 * reach at any angle (its tip is 0.6 x the bomb's size from the middle), or outside the circle.
 */
function spotlightProblems(l: SpotLayout): string[] {
  const s = l.spot;
  if (!s) return ["no spotlight"];
  const out: string[] = [];
  for (const seat of l.parts) for (const b of seat.boxes) if (overlaps(s, b)) out.push(`the spotlight overlaps ${seat.name} ${by(s, b)}`);
  if (overlaps(s, l.bomb)) out.push(`the spotlight overlaps the bomb ${by(s, l.bomb)}`);
  if (l.arrow && overlaps(s, l.arrow)) out.push(`the spotlight overlaps the arrow ${by(s, l.arrow)}`);
  const reach = l.bombCy + 0.6 * l.bombSize;
  if (s.top < reach) out.push(`the spotlight's top is ${(reach - s.top).toFixed(1)} px within the arrow's reach`);
  const c = l.circle;
  if (s.left < c.left - 0.5 || s.top < c.top - 0.5 || s.right > c.right + 0.5 || s.bottom > c.bottom + 0.5) out.push("the spotlight is outside the circle");
  return out;
}

/** A class of 15 for the spotlight checks: 14 players over the WebSocket API and one on a laptop (the last). */
const SPOT_NAMES = ["Ingrid", "Ola", "Jonas", "Kristian Johnsen", "Emil", "Aisha", "Mats", "Nora", "Filip", "Ella", "Oskar", "Maja", "Henrik", "Leah", "Sander"];
const LAPTOP_VIEWPORT = { width: 1366, height: 768 };

/**
 * Classic with `names` (the class of 15 unless given) and live typing. One lap, so every seat holds
 * a last word: every third seat, from the second (a top corner), a long one of 10 to 12 letters, the
 * others 7 to 9 letters. Then a player over the API (so the laptop student is waiting) is on and has
 * typed `typed`. `extra` changes more settings (a shorter turn, say).
 */
async function spotlightRoom(typed: string, names = SPOT_NAMES, extra: Record<string, unknown> = {}): Promise<{ host: any; student: any; words: string }> {
  const { host, code } = await hostRoom();
  const bots: Awaited<ReturnType<typeof wsPlayer>>[] = [];
  for (const name of names.slice(0, -1)) bots.push(await wsPlayer(code, name));
  const studentName = names[names.length - 1];
  const student = await joinPlayer(code, studentName, LAPTOP_VIEWPORT);
  await host.locator(".seat").nth(names.length - 1).waitFor({ timeout: WAIT });
  await host.setViewportSize({ width: 1920, height: 1080 });
  await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"], liveTyping: true, ...extra });
  await startGame(host);
  const order = await host.locator("#projector .seat .name").allTextContents();
  const long = new Set(order.filter((_: string, i: number) => i % 3 === 1));

  const used = new Set<string>();
  /** Each seat's word and its letters, for failure messages. */
  const words: string[] = [];
  /** A new word for the prompt, or undefined (then Skip deals another). */
  const choose = (p: Prompt, wantLong: boolean) => {
    const t = p.text.toLowerCase();
    const fits = (w: string) => w.includes(t) && !used.has(w);
    const longWord = wantLong ? KNOWN.filter((x) => x.length >= 10 && x.length <= 12 && fits(x)).sort((a, b) => b.length - a.length)[0] : undefined;
    // Never longer than 12 letters: the longest these layouts promise (a longer word once came in
    // through an uncapped last resort and reached past the circle).
    return longWord ?? KNOWN.find((x) => x.length >= 7 && x.length <= 9 && fits(x)) ?? KNOWN.find((x) => x.length >= 4 && x.length <= 10 && fits(x))
      ?? KNOWN.find((x) => x.length <= 12 && fits(x));
  };
  const play = async (bot: Awaited<ReturnType<typeof wsPlayer>> | null, name: string) => {
    const { prompt, found: word } = await promptWith(host, code, () => projectorPrompt(host), (p) => choose(p, long.has(name)), `a new word of 12 letters or fewer for ${name}`);
    used.add(word);
    words.push(`${name}: ${word} (${prompt.text})`);
    if (bot) bot.send({ t: "submit", word });
    else {
      await student.fill("#word", word);
      await student.press("#word", "Enter");
    }
    // The whole word: an earlier word may start with this one ("actually", then "actual").
    await host.locator(".seat .last-word", { hasText: new RegExp(`^${word}$`) }).waitFor({ timeout: WAIT });
  };
  /** Who is on: a bot that hasn't played yet (bots' views can lag a moment behind), or the student. */
  const played = new Set<string>();
  const whoIsOn = async (fresh: boolean) => {
    const deadline = Date.now() + WAIT;
    while (Date.now() < deadline) {
      const bot = bots.find((b) => b.view()?.me?.isOn && (!fresh || !played.has(b.view().me.nickname)));
      if (bot) return { bot, name: bot.view().me.nickname as string };
      if ((!fresh || !played.has(studentName)) && (await student.locator("main.turn-on").count()) > 0) return { bot: null, name: studentName };
      await host.waitForTimeout(50);
    }
    throw new Error("nobody's turn");
  };
  for (let k = 0; k < names.length; k++) {
    const { bot, name } = await whoIsOn(true);
    played.add(name);
    await play(bot, name);
  }
  let on = await whoIsOn(false);
  if (!on.bot) {
    await play(null, studentName);
    on = await whoIsOn(false);
  }
  on.bot!.send({ t: "typing", text: typed });
  // With more than 20 seats (two rings) the typing shows under the seat, not in the spotlight.
  const typing = names.length > 20 ? ".circle > .seat.on .typing" : ".circle > .spotlight";
  for (const page of [host, student]) await page.locator(typing, { hasText: typed }).waitFor({ timeout: WAIT });
  await host.waitForTimeout(800); // the arrow's swing and any redraws settle
  return { host, student, words: words.join(", ") };
}

/**
 * The checks every spotlight layout must pass. With `within` "circle", a seat with a long name (more
 * than 10 characters, now on one line) may reach a little past the oval at a side seat, but never off
 * the screen; every other seat stays inside the circle.
 */
async function checkSpotlight(
  page: any, root: string, typed: string, where: string, { seats = 15, within = "circle" as "circle" | "screen" } = {},
): Promise<SpotLayout> {
  const l = await spotlightLayout(page, root);
  assert.equal(l.seats, seats, where);
  const longOutside = (p: string) => / is [\d.]+ px outside the circle$/.test(p) && isLongName(p.replace(/ is [\d.]+ px outside the circle$/, ""));
  const problems = within === "screen" ? seatPartProblems(l, "screen")
    : [...new Set([...seatPartProblems(l, "circle").filter((p) => !longOutside(p)), ...seatPartProblems(l, "screen")])];
  assert.deepEqual(problems, [], where);
  assert.deepEqual(spotlightProblems(l), [], where);
  assert.equal(l.spotText, typed, `${where}: the spotlight shows the typing`);
  assert.equal(await page.locator(`${root} .seat.on .last-word, ${root} .seat.on .typing`).count(), 0, `${where}: nothing under the name on its turn`);
  const c = await countdownClearance(page, root);
  assert.ok(c.clear >= 1, `${where}: "${c.text}" is ${(-c.clear).toFixed(1)} px over the rim`);
  return l;
}

/** A class of 30 with ordinary names, two with a space. */
const CLASS_30 = ["Aleksandra Berg", "Kristian Johnsen", "Ingrid", "Ola", "Jonas", "Emil", "Aisha", "Mats", "Nora", "Filip", "Ella", "Oskar", "Maja", "Henrik", "Leah",
  "Sander", "Emma", "Sofie", "Lukas", "Kari", "Tuva", "Mohammed", "Christoffer", "Ada", "Iben", "Jakob", "Selma", "Vetle", "Hanna", "Theo"];

/**
 * Each element matching each selector, as one box covering everything drawn in it (its parts too),
 * measured in one step. A selector starting with "=" measures the element's own box only (the logo:
 * its drawing is exactly its viewBox, while its letters' line box reaches past it). Elements with
 * nothing drawn are left out.
 */
async function drawnBoxes(page: any, sels: Record<string, string>): Promise<Record<string, Box[]>> {
  return page.evaluate((all: Record<string, string>) => {
    const out: Record<string, { left: number; top: number; right: number; bottom: number }[]> = {};
    for (const [key, sel] of Object.entries(all)) {
      const own = sel.startsWith("=");
      out[key] = [...document.querySelectorAll(own ? sel.slice(1) : sel)].map((el) => {
        const r0 = el.getBoundingClientRect();
        const b = { left: r0.left, top: r0.top, right: r0.right, bottom: r0.bottom };
        if (!own) for (const d of el.querySelectorAll("*")) {
          const r = d.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          b.left = Math.min(b.left, r.left);
          b.top = Math.min(b.top, r.top);
          b.right = Math.max(b.right, r.right);
          b.bottom = Math.max(b.bottom, r.bottom);
        }
        return b;
      }).filter((b) => b.right > b.left && b.bottom > b.top);
    }
    return out;
  }, sels);
}

/** Every overlap between the named groups of boxes, each pair of groups once (and within "seat" none). */
function boxProblems(groups: Record<string, Box[]>, pairs: [string, string][]): string[] {
  const out: string[] = [];
  for (const [a, b] of pairs) {
    for (const [i, x] of groups[a].entries()) for (const [j, y] of groups[b].entries()) {
      if (overlaps(x, y)) out.push(`${a} ${i} overlaps ${b} ${j} ${by(x, y)}`);
    }
  }
  return out;
}

/** Animations running now on the page (paused ones, like a reduced-motion fuse, don't count). */
async function runningAnimations(page: any): Promise<string[]> {
  return page.evaluate(() =>
    document.getAnimations()
      .filter((a) => a.playState === "running")
      .map((a) => `${(a as CSSAnimation).animationName ?? "?"} on ${((a.effect as KeyframeEffect)?.target as Element)?.getAttribute("class") ?? "?"}`));
}

describe("bomb game end to end", { skip: HAVE_PLAYWRIGHT ? false : "Playwright is not installed" }, () => {
  before(async () => {
    pw = await import(PLAYWRIGHT!);
    browser = await pw.chromium.launch();
  });
  // A fresh server for each test: rooms stay in memory for 30 minutes, and one server holds at most
  // MAX_ROOMS (20), which this suite has more tests than.
  beforeEach(async () => {
    server = await startDevServer(0);
  });
  // Runs even when a test throws, so one failure doesn't leave pages open for the next test.
  afterEach(async () => {
    try {
      await closeContexts();
    } finally {
      await server?.close();
    }
  });
  after(async () => {
    await browser?.close();
  });

  test("host creates a room and three players join", async () => {
    const { host, code } = await hostRoom();
    for (const name of ["Ann", "Ben", "Cat"]) await joinPlayer(code, name);
    const names = host.locator(".seat .name");
    await assert.doesNotReject(names.nth(2).waitFor({ timeout: WAIT }));
    assert.deepEqual(await names.allTextContents(), ["Ann", "Ben", "Cat"]);
    assert.match(await host.locator(".p-count").textContent(), /3 joined/);
  });

  test("emoji picker: another student's emoji is taken, a free one shows on the projector", async () => {
    const { host, code } = await hostRoom();
    const ann = await joinPlayer(code, "Ann");
    const ben = await joinPlayer(code, "Ben");
    const annsPick = ann.locator('.picker button[aria-pressed="true"]');
    await annsPick.waitFor({ timeout: WAIT });
    const annAvatar = await annsPick.getAttribute("data-avatar");
    assert.ok(annAvatar !== null);

    // Ben's picker shows Ann's emoji as taken.
    const taken = ben.locator(`.picker button[data-avatar="${annAvatar}"]`);
    await taken.waitFor({ timeout: WAIT });
    assert.equal(await taken.isDisabled(), true);
    assert.match((await taken.getAttribute("class")) ?? "", /\btaken\b/);
    assert.equal(await ben.locator(".picker button[disabled]").count(), 1);

    // Ben picks a free one: his picker and the projector's lobby show it.
    const free = ben.locator('.picker button:not([disabled])[aria-pressed="false"]').first();
    const freeAvatar = await free.getAttribute("data-avatar");
    const label = await free.getAttribute("aria-label");
    await free.click();
    await ben.locator(`.picker button[data-avatar="${freeAvatar}"][aria-pressed="true"]`).waitFor({ timeout: WAIT });
    await host.locator(".seat", { hasText: "Ben" }).locator(`img[alt="${label}"]`).waitFor({ timeout: WAIT });
    // And Ann's picker now shows Ben's new emoji as taken.
    await ann.locator(`.picker button[data-avatar="${freeAvatar}"][disabled]`).waitFor({ timeout: WAIT });
    assert.deepEqual(await host.locator(".seat .name").allTextContents(), ["Ann", "Ben"]);

    // Surprise me: Ben gets one of the emoji that were free, and Ann's picker shows it taken.
    const wasFree = await ben.evaluate(() =>
      [...document.querySelectorAll('.picker .ring button[data-avatar]:not([disabled])[aria-pressed="false"]')].map((b) => (b as HTMLElement).dataset.avatar));
    assert.equal(wasFree.length, 58);
    await ben.locator("#surprise").click();
    const surprised = ben.locator(`.picker .ring button[aria-pressed="true"]:not([data-avatar="${freeAvatar}"])`);
    await surprised.waitFor({ timeout: WAIT });
    const got = await surprised.getAttribute("data-avatar");
    assert.ok(wasFree.includes(got), `${got} was free`);
    await ann.locator(`.picker .ring button[data-avatar="${got}"][disabled]`).waitFor({ timeout: WAIT });

    // With reduced motion a pick shows at once: pressed, and nothing on the circle moves.
    await ann.emulateMedia({ reducedMotion: "reduce" });
    const next = ann.locator('.picker .ring button:not([disabled])[aria-pressed="false"]').nth(7);
    const nextAvatar = await next.getAttribute("data-avatar");
    await next.click();
    await ann.locator(`.picker .ring button[data-avatar="${nextAvatar}"][aria-pressed="true"]`).waitFor({ timeout: WAIT });
    assert.equal(await ann.evaluate(() => document.querySelector(".picker .ring")!.getAnimations({ subtree: true }).length), 0);
    assert.equal(await ann.evaluate(() => document.querySelector("main.lobby")!.getAnimations({ subtree: true }).length), 0);
  });

  test("a letter typed after the word box lost the cursor still goes into the box (polish batch 1)", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben")];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"] });
    await startGame(host);
    const on = await playerOnTurn(players);
    // The box loses the cursor (as after Tab), then the student types.
    await on.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    assert.equal(await on.evaluate(() => document.activeElement?.id ?? ""), "", "the box has lost the cursor");
    await on.keyboard.type("ab");
    assert.equal(await on.locator("#word").inputValue(), "ab");
    assert.equal(await on.evaluate(() => document.activeElement?.id), "word");
    // A digit or a key with Ctrl doesn't go in.
    await on.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await on.keyboard.press("1");
    await on.keyboard.press("Control+c");
    assert.equal(await on.locator("#word").inputValue(), "ab");
  });

  test("classic: valid word passes the turn and shows Last word", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben")];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"] });
    await startGame(host);

    const on = await playerOnTurn(players);
    const other = players.find((p) => p !== on);
    const word = wordFor(await projectorPrompt(host));
    await on.fill("#word", word);
    await on.press("#word", "Enter");

    await host.locator(".seat .last-word", { hasText: word }).waitFor({ timeout: WAIT });
    await other.locator("main.turn-on").waitFor({ timeout: WAIT });
    await on.locator("main.waiting").waitFor({ timeout: WAIT });
    // The last word sits under the player's name on their own circle too.
    await on.locator(".seat .last-word", { hasText: word }).waitFor({ timeout: WAIT });
  });

  test("explosion costs a life and shows example answers", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben")];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 2, exampleAnswers: true });
    await startGame(host);

    const on = await playerOnTurn(players);
    // Their own hearts, inside the text box (batch 11; the seats on the circle have hearts too).
    assert.equal(await on.locator(".box-hearts").getAttribute("aria-label"), "2 of 2 lives");
    // Nobody answers: the 5 s bomb goes off, and the lost heart breaks in the box.
    await on.locator(".box-hearts .breaking").waitFor({ timeout: WAIT });
    await on.locator('.box-hearts[aria-label="1 of 2 lives"]').waitFor({ timeout: WAIT });
    await on.locator(".last-heart-label", { hasText: "Last heart!" }).waitFor({ timeout: WAIT });
    // The example answers show big under the bomb, on the projector and the laptops.
    await host.locator(".spot-examples", { hasText: "Could have said" }).waitFor({ timeout: WAIT });
    await on.locator(".spot-examples", { hasText: "Could have said" }).waitFor({ timeout: WAIT });
  });

  test("ghost: knocked-out player sees the ghost panel", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben"), await joinPlayer(code, "Cat"), await joinPlayer(code, "Dan")]; // 3 left after one is out: a comeback is possible
    await settings(host, code, {
      mode: "classic",
      timerStyle: "visible",
      turnTime: 5,
      startLives: 1,
      knockout: "ghost",
      promptTypes: ["contains"],
    });
    await startGame(host);

    const out = await playerOnTurn(players);
    // Batch 11: the last heart breaks, then "You're out!" with the box as a glowing button.
    const knocked = out.locator("main.knocked");
    await knocked.waitFor({ timeout: WAIT });
    assert.match(await knocked.locator(".out-big").textContent(), /You're out!/);
    assert.match(await knocked.locator(".out-small").textContent(), /Answer 3 prompts in a row to come back/);
    assert.equal(await knocked.locator(".out-circles .pip").count(), 3);
    // Enter straight away does nothing (a student mid-word doesn't skip it)...
    await out.keyboard.press("Enter");
    await out.waitForTimeout(300);
    assert.equal(await out.locator("main.knocked").count(), 1, "Enter in the first second does nothing");
    // ...and a click goes on to the ghost screen.
    await out.locator(".out-button", { hasText: "Keep playing as a ghost" }).click();
    const ghost = out.locator("main.ghost");
    await ghost.waitFor({ timeout: WAIT });
    assert.equal(await ghost.locator(".ghost-tab").textContent(), "👻 GHOST");
    assert.match(await out.locator("#word").getAttribute("placeholder"), /^A word (with|that starts with|that ends with) [A-Z]+…$/);
    assert.equal(await out.locator("#word").inputValue(), "", "the box starts empty");
    assert.match(await ghost.locator(".ghost-say").textContent(), /keep answering for ghost points/);
    assert.match(await ghost.locator(".corner").textContent(), /Ghost points 0/);

    // A ghost's word scores a private ghost point.
    const word = wordFor(await projectorPrompt(host));
    await out.fill("#word", word);
    await out.press("#word", "Enter");
    await out.locator(".result.good", { hasText: "👻 +1 ghost point" }).waitFor({ timeout: WAIT });
    await out.locator(".corner", { hasText: "Ghost points 1" }).waitFor({ timeout: WAIT });
  });

  test("batch 11: You're out! goes on with Enter after a second", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben"), await joinPlayer(code, "Cat")];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 1, knockout: "ghost", comeback: false, promptTypes: ["contains"] });
    await startGame(host);
    const out = await playerOnTurn(players);
    await out.locator("main.knocked").waitFor({ timeout: WAIT });
    assert.match(await out.locator(".out-small").textContent(), /Keep answering for ghost points/);
    assert.equal(await out.locator(".out-circles").count(), 0);
    await out.waitForTimeout(1100);
    await out.keyboard.press("Enter");
    await out.locator("main.ghost").waitFor({ timeout: WAIT });
  });

  test("batch 11: Just watch: You're out! with OK, then the out screen", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben"), await joinPlayer(code, "Cat")];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 1, knockout: "none", promptTypes: ["contains"] });
    await startGame(host);
    const out = await playerOnTurn(players);
    const knocked = out.locator("main.knocked");
    await knocked.waitFor({ timeout: WAIT });
    assert.match(await knocked.locator(".out-small").textContent(), /Watch the rest of the game/);
    await knocked.locator(".out-button.watch", { hasText: "OK" }).click();
    await out.locator("main.out").waitFor({ timeout: WAIT });
    assert.equal(await out.locator("#word").count(), 0, "a watcher can't answer");
  });

  test("batch 11: Enter shows the word as sending tiles at once, before the game answers", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben")];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 20, startLives: 2, promptTypes: ["contains"] });
    await startGame(host);
    const on = await playerOnTurn(players);
    const word = wordFor(await projectorPrompt(host));
    await on.fill("#word", word);
    // Enter and the check in the same task: no answer from the server can have come yet.
    const sending = await on.evaluate(() => {
      const box = document.getElementById("word")!;
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      return document.querySelector("#word-tiles .sending")?.textContent ?? null;
    });
    assert.equal(sending?.toLowerCase(), word.toLowerCase());
    // The answer comes: accepted, the sending tiles go and the box is empty.
    await on.locator("main.waiting").waitFor({ timeout: WAIT });
    await on.waitForFunction(() => !document.querySelector("#word-tiles .sending"), null, { timeout: WAIT });
  });

  test("student laptop (1366×768 and 1366×620): the emoji page in view in the lobby; the circle and the text box without scrolling", async () => {
    const LAPTOP = { width: 1366, height: 768 };
    /**
     * The element is wholly inside the window, and the page isn't scrolled. Found and measured in one
     * step: the screen is redrawn often (each view, and while a player's pop runs), so an element
     * found earlier may already have been replaced.
     */
    const inView = (page: any, sel: string) =>
      page.evaluate((s: string) => {
        const el = document.querySelector(s);
        const r = el?.getBoundingClientRect();
        return !!r && r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && scrollY === 0;
      }, sel);
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann", LAPTOP), await joinPlayer(code, "Ben", LAPTOP), await joinPlayer(code, "Cat", LAPTOP)];
    // The emoji page fits a laptop's window, and the smaller page a laptop leaves once its browser's
    // bars are counted, with nothing to scroll.
    for (const size of [LAPTOP, { width: 1366, height: 620 }]) {
      for (const p of players) {
        await p.setViewportSize(size);
        for (const sel of ["main.lobby h1", ".picker .ring", "#surprise"]) assert.equal(await inView(p, sel), true, `${sel} at ${size.height}`);
        assert.equal(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), true, `nothing to scroll at ${size.height}`);
      }
    }
    for (const p of players) await p.setViewportSize(LAPTOP);
    // Easy "contains" prompts only: most have a known word of 11 letters or more, for the long-word
    // check below, and Skip deals another when one hasn't.
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, liveTyping: true, band: "easy", promptTypes: ["contains"] });
    await startGame(host);

    const on = await playerOnTurn(players);
    for (const p of players) {
      await p.locator("main .circle.compact .seat").nth(2).waitFor({ timeout: WAIT });
      assert.equal(await inView(p, "#word"), true, "the text box");
      assert.equal(await inView(p, ".circle.compact"), true, "the circle");
      assert.equal(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), true, "nothing to scroll");
    }
    // The playing screen's small texts (corner, turn line, hint, bonus letters) fit the smaller window too.
    for (const p of players) {
      await p.setViewportSize({ width: 1366, height: 620 });
      await p.waitForTimeout(300);
      for (const sel of ["#word", ".circle.compact", ".corner", ".letters"]) assert.equal(await inView(p, sel), true, `${sel} at 1366×620`);
      assert.equal(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), true, "nothing to scroll at 620");
      await p.setViewportSize(LAPTOP);
    }

    // Typed letters show as tiles in the box, which keeps the focus, and on the others' circles.
    await on.locator("#word").pressSequentially("qz");
    await on.locator("#word-tiles .tile").nth(1).waitFor({ timeout: WAIT });
    assert.equal(await on.locator("#word-tiles").textContent(), "qz");
    assert.equal(await on.evaluate(() => document.activeElement?.id), "word");
    const other = players.find((p) => p !== on);
    await other.locator(".circle .spotlight", { hasText: "qz" }).waitFor({ timeout: WAIT });
    // After the views that typing brings (each one redraws the screen), the box still shows the letters.
    await on.waitForTimeout(300);
    assert.equal(await on.locator("#word").inputValue(), "qz");
    assert.equal(await on.locator("#word-tiles").textContent(), "qz");

    // A long word being typed stays one row of tiles on the others' circles.
    await on.locator("#word").pressSequentially("qzqzqzqzqzqz");
    const long = "qz".repeat(7);
    await other.locator(".circle .spotlight", { hasText: long }).waitFor({ timeout: WAIT });
    assert.deepEqual(await tileRows(other, ".circle .spotlight"), [1]);

    // A long last word stays one row of tiles on every student's circle.
    await on.fill("#word", "");
    const { prompt: longPrompt, found: word } = await promptWith(host, code, () => projectorPrompt(host), (p) => {
      const w = longWordFor(p);
      return w.length >= 11 ? w : undefined;
    }, "a known word of 11 letters or more");
    assert.ok(word.length >= 11, `${word} for ${longPrompt.text}`);
    await on.fill("#word", word);
    await on.press("#word", "Enter");
    for (const p of players) {
      await p.locator(".seat .last-word", { hasText: word }).waitFor({ timeout: WAIT });
      const rows = await wordLines(p, ".circle.compact .seat .last-word");
      assert.ok(rows.length > 0 && rows.every((r) => r === 1), `${word}: ${rows}`);
    }
    // And on one line on the projector, where it is plain text.
    await host.locator(".seat .last-word .ptext", { hasText: word }).waitFor({ timeout: WAIT });
    const lines = await wordLines(host, "#projector .circle .seat .last-word");
    assert.ok(lines.length > 0 && lines.every((r) => r === 1), `projector ${word}: ${lines}`);
  });

  test("kick: kicked player sees the removed message and cannot rejoin", async () => {
    const { host, code } = await hostRoom();
    await joinPlayer(code, "Ann");
    const ben = await joinPlayer(code, "Ben");
    const overlay = await openOverlay(host);
    const row = overlay.locator("tr", { hasText: "Ben" });
    await row.locator("button.kick").click();
    await row.locator("button.kick", { hasText: "Really kick?" }).click();

    await ben.locator("h1", { hasText: "You were removed from the game" }).waitFor({ timeout: WAIT });
    await overlay.locator("#overlayclose").click();
    await host.locator(".p-count", { hasText: "1 joined" }).waitFor({ timeout: WAIT });

    // Same tab (same token) tries again.
    await ben.goto(server.url + "/");
    await ben.fill("#code", code);
    await ben.fill("#nick", "Ben");
    await ben.click("#joinbtn");
    await ben.locator("#joinerror", { hasText: /removed/ }).waitFor({ timeout: WAIT });
    assert.equal(await ben.locator("#game").isHidden(), true);
    assert.deepEqual(await host.locator(".seat .name").allTextContents(), ["Ann"]);

    // A new tab in the same browser has a new token, but the kick is remembered in localStorage.
    const tab = await ben.context().newPage();
    await tab.goto(server.url + "/");
    await tab.fill("#code", code);
    await tab.fill("#nick", "Ben2");
    await tab.click("#joinbtn");
    await tab.locator("#joinerror", { hasText: "You were removed from this game" }).waitFor({ timeout: WAIT });
    assert.equal(await tab.locator("#game").isHidden(), true);
    await host.waitForTimeout(300);
    assert.deepEqual(await host.locator(".seat .name").allTextContents(), ["Ann"]);
  });

  test("the student join page shows no link to /host", async () => {
    const page = await newPage("/");
    assert.equal(await page.locator('a[href="/host"]:visible').count(), 0);
  });

  test("the join page: the code's four slots, typing, pasting and deleting, the reconnect case, and it fits", async () => {
    const page = await newPage("/", { width: 1366, height: 768 });
    assert.equal(await page.title(), "Wordfire");
    const slots = "#code-slots .slot";
    const focused = (p: typeof page) => p.evaluate(() => document.activeElement?.id ?? "");
    // The cursor starts in the room code, its first slot lit (polish batch 1, first-screen.md 1)...
    assert.equal(await focused(page), "code");
    assert.equal(await page.locator(`${slots}.next`).count(), 1);
    await page.keyboard.type("xav");
    assert.equal(await focused(page), "code");
    // ...and moves on to the name after the fourth letter (first-screen.md 3).
    await page.keyboard.type("u");
    assert.equal(await focused(page), "nick");
    assert.equal(await page.locator(`${slots}.full`).count(), 4);
    assert.equal(await page.locator("#code-slots").textContent(), "XAVU");
    // Pasted over what was there: letters only, upper case, four at most.
    await page.locator("#code").selectText();
    await page.keyboard.insertText("x1a2 v3u4zz");
    assert.equal(await page.locator("#code").inputValue(), "XAVU");
    assert.equal(await page.locator("#code-slots").textContent(), "XAVU");
    await page.locator("#code").press("Backspace");
    assert.equal(await page.locator(`${slots}.full`).count(), 3);
    assert.equal(await page.locator(`${slots}.next`).count(), 1);
    // Nothing to scroll on a laptop, nor in the smaller window its browser's bars leave, nor in a
    // narrower one. The drawing (B3-3, polish batch 1) is one piece at every size: the rope leaves the
    // bomb's cap, the sentence lines up with the "w", and nothing touches the form.
    for (const size of [{ width: 1366, height: 768 }, { width: 1366, height: 620 }, { width: 1366, height: 641 }, { width: 1093, height: 641 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(size);
      const at = `${size.width}x${size.height}`;
      const fits = await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth);
      assert.equal(fits, true, `nothing to scroll at ${at}`);
      const d = await page.evaluate(() => {
        const bombSvg = document.querySelector(".first-bomb .bomb-svg") as SVGSVGElement;
        const cap = bombSvg.createSVGPoint();
        cap.x = 60 + 49 * Math.SQRT1_2; cap.y = 60 - 49 * Math.SQRT1_2; // the top of the cap (bomb.js FUSE_START)
        const c = cap.matrixTransform(bombSvg.getScreenCTM()!);
        const rope = document.querySelector(".first-svg path") as SVGPathElement;
        const r = rope.getPointAtLength(0).matrixTransform(rope.getScreenCTM()!);
        const [w, line, first, card] = [".first-svg text", ".first-line", ".first", ".join-card"].map((s) => document.querySelector(s)!.getBoundingClientRect());
        return { gap: Math.hypot(c.x - r.x, c.y - r.y), w: w.left, line: line.left, first: first.right, card: card.left };
      });
      assert.ok(d.gap < 2, `the rope starts at the cap at ${at} (${d.gap.toFixed(1)} px off)`);
      assert.ok(Math.abs(d.w - d.line) < 3, `the sentence lines up with the "w" at ${at} (${d.line} against ${d.w})`);
      assert.ok(d.first <= d.card, `the drawing is clear of the form at ${at}`);
    }
    // In a narrow window the halves stack, the form first.
    await page.setViewportSize({ width: 600, height: 900 });
    const [card, show] = await page.evaluate(() =>
      [".join-card", ".join-show"].map((s) => document.querySelector(s)!.getBoundingClientRect().top));
    assert.ok(card < show, `form at ${card}, example at ${show}`);

    // A join link that fills the code puts the cursor in the name box.
    const linked = await newPage("/?code=ABCD", { width: 1366, height: 768 });
    assert.equal(await linked.locator("#code").inputValue(), "ABCD");
    assert.equal(await focused(linked), "nick");

    // The reconnect case: after a reload the saved code and name fill the slots and the name box.
    const { code } = await hostRoom();
    const ann = await joinPlayer(code, "Ann");
    await ann.reload();
    await ann.locator("main.lobby").waitFor({ timeout: WAIT });
    assert.equal(await ann.locator("#code-slots .slot.full").count(), 4);
    assert.equal(await ann.locator("#code-slots").textContent(), code);
    assert.equal(await ann.locator("#nick").inputValue(), "Ann");
  });

  test("a mistyped code says there is no game with that code, and the message goes when the code is fixed (polish batch 1)", async () => {
    const page = await newPage("/", { width: 1366, height: 768 });
    await page.locator("#code").fill("ZZZQ");
    await page.locator("#nick").fill("Ann");
    await page.click("#joinbtn");
    await page.locator("#joinerror", { hasText: "No game with that code. Check the big screen" }).waitFor({ timeout: WAIT });
    assert.ok(!(await page.locator("#joinerror").textContent()).includes("ended"));
    // Typed or pasted, a change to the code takes the message away; so does a change to the name.
    await page.locator("#code").focus();
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");
    assert.equal(await page.locator("#joinerror").textContent(), "");
    await page.locator("#code").fill("ZZZ");
    await page.locator("#nick").fill("Ann");
    await page.click("#joinbtn");
    await page.locator("#joinerror", { hasText: "The room code has 4 letters" }).waitFor({ timeout: WAIT });
    await page.locator("#code").selectText();
    await page.keyboard.insertText("zz qq");
    assert.equal(await page.locator("#code").inputValue(), "ZZQQ");
    assert.equal(await page.locator("#joinerror").textContent(), "", "a paste clears it");
    await page.click("#joinbtn");
    await page.locator("#joinerror", { hasText: "No game with that code" }).waitFor({ timeout: WAIT });
    await page.locator("#nick").press("End");
    await page.keyboard.type("a");
    assert.equal(await page.locator("#joinerror").textContent(), "", "a change to the name clears it");
  });

  test("the first screens' drawing stays one piece in a column narrowed by a scrollbar, on the join page and the host page (polish batch 1)", async () => {
    // Playwright's scrollbars take no room; a Windows laptop's take about 17 px. Narrow the page by that much.
    const measure = (p: any) => p.evaluate(() => {
      const bombSvg = document.querySelector(".first-bomb .bomb-svg") as SVGSVGElement;
      const cap = bombSvg.createSVGPoint();
      cap.x = 60 + 49 * Math.SQRT1_2; cap.y = 60 - 49 * Math.SQRT1_2;
      const c = cap.matrixTransform(bombSvg.getScreenCTM()!);
      const rope = document.querySelector(".first-svg path") as SVGPathElement;
      const r = rope.getPointAtLength(0).matrixTransform(rope.getScreenCTM()!);
      const [w, line] = [".first-svg text", ".first-line"].map((s) => document.querySelector(s)!.getBoundingClientRect());
      return { gap: Math.hypot(c.x - r.x, c.y - r.y), off: Math.abs(w.left - line.left) };
    });
    for (const path of ["/", `/host#${DEV_LINK_SECRET}`]) {
      for (const size of [{ width: 1366, height: 768 }, { width: 1366, height: 620 }]) {
        const page = await newPage(path, size);
        await page.locator(".first-line").waitFor({ timeout: WAIT });
        await page.evaluate(() => { document.body.style.marginRight = "17px"; });
        const d = await measure(page);
        const at = `${path} at ${size.width}x${size.height}`;
        assert.ok(d.gap < 2, `the rope starts at the cap on ${at} (${d.gap.toFixed(1)} px off)`);
        assert.ok(d.off < 3, `the sentence lines up with the "w" on ${at} (${d.off.toFixed(1)} px off)`);
        await page.close();
      }
    }
  });

  test("a student who reloads into a room that has closed is told the game has ended, not that the code is wrong", async () => {
    const page = await newPage("/", { width: 1366, height: 768 });
    // As after a welcome: the code and name are saved for this tab, so a reload joins again by itself.
    await page.evaluate(() => { sessionStorage.setItem("bomb.code", "ZZZQ"); sessionStorage.setItem("bomb.nickname", "Ann"); });
    await page.reload();
    await page.locator("#joinerror", { hasText: "This game has ended" }).waitFor({ timeout: WAIT });
  });

  test("projector refresh keeps the game", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben")];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60 });
    await startGame(host);
    const before = await projectorPrompt(host);

    await host.reload();
    await host.locator(".p-classic").waitFor({ timeout: WAIT });
    assert.deepEqual(await projectorPrompt(host), before);
    assert.equal((await host.locator(".seat .name").allTextContents()).sort().join(), "Ann,Ben");
    assert.equal(await host.locator("#start").isHidden(), true);

    // The game still plays after the refresh.
    const on = await playerOnTurn(players);
    const word = wordFor(before);
    await on.fill("#word", word);
    await on.press("#word", "Enter");
    await host.locator(".seat .last-word", { hasText: word }).waitFor({ timeout: WAIT });
  });

  test("a closed projector tab is reattached in a new browser with code and passcode", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben")];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60 });
    await startGame(host);
    const before = await projectorPrompt(host);
    await host.context().close(); // the projector tab crashed: its host token is gone

    const again = await newPage("/host");
    // A tick in Create a room's box, which hides once the reconnect form opens, is not the reconnect's
    // choice: the reconnect form has its own Remember me, off until ticked.
    await again.click("#havepass");
    await again.check("#remember");
    await again.click("#reconnect-link");
    assert.equal(await again.locator("#rejoinremember").isVisible(), true, "the reconnect form has its own Remember me");
    assert.equal(await again.locator("#rejoinremember").isChecked(), false, "Remember me is off by default");
    // A wrong passcode is refused and leaves the form usable.
    await again.fill("#rejoincode", code.toLowerCase());
    await again.fill("#rejoinpass", "wrong");
    await again.click("#rejoinbtn");
    await again.locator("#rejoinerror", { hasText: /passcode/i }).waitFor({ timeout: WAIT });
    await again.fill("#rejoinpass", PASSCODE);
    await again.click("#rejoinbtn");
    await again.locator(".p-classic").waitFor({ timeout: WAIT });
    assert.deepEqual(await projectorPrompt(again), before);
    assert.equal((await again.locator(".seat .name").allTextContents()).sort().join(), "Ann,Ben");
    assert.equal(await again.locator("#start").isHidden(), true);
    assert.equal(await again.locator("#rejoinpass").inputValue(), "");
    assert.equal(await again.evaluate(() => localStorage.getItem("wordfire.hostKey")), null, "an unticked reconnect remembers nothing");

    // The game still plays, and the new tab can open the overlay with the host token it was given.
    const on = await playerOnTurn(players);
    const word = wordFor(before);
    await on.fill("#word", word);
    await on.press("#word", "Enter");
    await again.locator(".seat .last-word", { hasText: word }).waitFor({ timeout: WAIT });
    await openOverlay(again);
  });

  test("no passcode set: the host page says where to set it in Netlify", async () => {
    process.env.HOST_PASSCODE = "";
    let bare: Awaited<ReturnType<typeof startDevServer>>;
    try {
      bare = await startDevServer(0);
    } finally {
      delete process.env.HOST_PASSCODE; // the rest of the suite uses "test"
    }
    try {
      const ctx = await browser.newContext();
      contexts.push(ctx);
      const host = await ctx.newPage();
      await host.goto(bare.url + "/host");
      await host.click("#havepass");
      await host.fill("#passcode", "anything");
      await host.click("#createbtn");
      const msg = host.locator("#createerror", { hasText: "HOST_PASSCODE" });
      await msg.waitFor({ timeout: WAIT });
      assert.match(await msg.textContent(), /Project configuration → Environment variables/);
    } finally {
      await Promise.all(contexts.splice(0).map((c) => c.close()));
      await bare.close();
    }
  });

  test("the one-time hint: on a computer's first game it shows where the bar was for about 6 s, and never again (wordfire.no batch)", async () => {
    const { host, code } = await hostRoom();
    for (const name of ["Ann", "Ben", "Cat"]) await wsPlayer(code, name);
    await host.locator(".seat").nth(2).waitFor({ timeout: WAIT });
    assert.equal(await host.locator("#controls-hint.on").count(), 0, "not in the lobby");
    await command(host, code, "start");
    await host.locator(".p-classic").waitFor({ timeout: WAIT });
    const hint = host.locator("#controls-hint.on");
    await hint.waitFor({ timeout: WAIT });
    const shownAt = Date.now();
    assert.equal(await hint.textContent(), "Move the mouse for controls");
    assert.equal(await host.evaluate(() => localStorage.getItem("wordfire.controlsHint")), "seen");
    assert.equal(await host.locator("#hostbar .host-bar:not(.hidden)").count(), 0, "it shows where the bar was, while the bar is hidden");
    await host.locator("#controls-hint:not(.on)").waitFor({ state: "attached", timeout: 9000 });
    const after = Date.now() - shownAt;
    assert.ok(after >= 5000 && after <= 7500, `gone after ${after} ms`);
    // The next game, and a reload: never again on this computer.
    await command(host, code, "end");
    await command(host, code, "playAgain");
    await command(host, code, "start");
    await host.locator(".p-classic").waitFor({ timeout: WAIT });
    await host.waitForTimeout(3500);
    assert.equal(await host.locator("#controls-hint.on").count(), 0, "not in the second game");
    await host.reload();
    await host.locator(".p-classic").waitFor({ timeout: WAIT });
    await host.waitForTimeout(3500);
    assert.equal(await host.locator("#controls-hint.on").count(), 0, "not after a reload");
    await closeContexts();
  });

  test("the hint goes at the first mouse move (wordfire.no batch)", async () => {
    const { host, code } = await hostRoom();
    for (const name of ["Ann", "Ben", "Cat"]) await wsPlayer(code, name);
    await host.locator(".seat").nth(2).waitFor({ timeout: WAIT });
    await command(host, code, "start");
    await host.locator("#controls-hint.on").waitFor({ timeout: WAIT });
    await host.mouse.move(300, 300);
    await host.locator("#controls-hint:not(.on)").waitFor({ state: "attached", timeout: 2000 });
    await host.locator("#hostbar .host-bar:not(.hidden)").waitFor({ timeout: 2000 });
    await closeContexts();
  });

  test("control on a second page (phone size) can pause and resume", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben")];
    const phone = await newPage("/control", { width: 390, height: 844 });
    await phone.fill("#code", code);
    await phone.fill("#passcode", PASSCODE);
    await phone.click("#controlbtn");
    await phone.locator("#panel .ctl").waitFor({ timeout: WAIT });
    assert.equal(await phone.locator("#passcode").inputValue(), "");

    await phone.click('button[data-cmd="start"]');
    await host.locator(".p-classic").waitFor({ timeout: WAIT });

    await phone.click('button[data-cmd="pause"]');
    await host.locator(".p-paused").waitFor({ timeout: WAIT });
    await players[0].locator(".banner", { hasText: "Paused by the host" }).waitFor({ timeout: WAIT });

    await phone.click('button[data-cmd="resume"]');
    await host.locator(".p-paused").waitFor({ state: "detached", timeout: WAIT });
    await phone.locator('button[data-cmd="pause"]').waitFor({ timeout: WAIT });
  });
  test("control panel: Gentle gives 3 hearts; a change under More settings makes it Custom and the fold stays open", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben")];
    const ctl = await newPage("/control", { width: 1366, height: 768 });
    await ctl.fill("#code", code);
    await ctl.fill("#passcode", PASSCODE);
    await ctl.click("#controlbtn");
    await ctl.locator("#panel .ctl").waitFor({ timeout: WAIT });
    await ctl.locator(".ctl", { hasText: "Using: Normal" }).waitFor({ timeout: WAIT });
    assert.equal(await ctl.locator('select[name="mode"]').inputValue(), "classic");

    await ctl.click('button[data-preset="gentle"]');
    await ctl.locator('button[data-preset="gentle"][aria-pressed="true"]').waitFor({ timeout: WAIT });
    assert.equal(await ctl.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.preset), "gentle", "focus stays on the clicked setup button");
    await ctl.locator(".ctl", { hasText: "Using: Gentle" }).waitFor({ timeout: WAIT });
    assert.equal(await ctl.locator('select[name="band"]').inputValue(), "easy", "Gentle means easy letters");
    await ctl.click('button[data-cmd="start"]');
    await host.locator(".p-classic").waitFor({ timeout: WAIT });
    for (const p of players) await p.locator('.box-hearts[aria-label="3 of 3 lives"]').waitFor({ timeout: WAIT });
    assert.ok(await ctl.locator('button[data-preset="fast"]').isDisabled(), "locked while the game runs");

    // End game needs a second click ("Really end?"), so one stray click can't end a game.
    await ctl.click('button[data-cmd="end"]');
    await ctl.locator('button[data-cmd="end"]', { hasText: "Really end?" }).waitFor({ timeout: WAIT });
    assert.equal(await host.locator(".p-classic").count(), 1, "still playing after one click");
    await ctl.click('button[data-cmd="end"]');
    await ctl.locator('button[data-cmd="playAgain"]').waitFor({ timeout: WAIT });
    const more = ctl.locator("details.more");
    assert.equal(await more.getAttribute("open"), null, "folded at first");
    await ctl.click("details.more > summary");
    await ctl.locator("details.more[open]").waitFor({ timeout: WAIT });
    assert.equal(await ctl.evaluate(() => document.activeElement?.tagName), "SUMMARY", "focus stays on More settings");
    const fuse = ctl.getByLabel("Shortest fuse");
    await fuse.fill("12");
    await fuse.press("Enter");
    await ctl.locator(".ctl", { hasText: "Using: Custom" }).waitFor({ timeout: WAIT });
    assert.equal(await ctl.locator('input[name="fuseMin"]').inputValue(), "12");
    assert.notEqual(await ctl.locator("details.more").getAttribute("open"), null, "still open after the panel redraws");
  });

  test("two rings for 24 players: seats clear of each other and the bomb, inside the circle, on the projector and a laptop", async () => {
    const LAPTOP = { width: 1366, height: 768 };
    // A realistic class: ordinary names, two of the longest allowed (16 characters), one with a space.
    const NAMES = [
      "Ingrid", "Ola", "Jonas", "Kristian Johnsen", "Emil", "Aisha", "Mats", "Nora", "Filip", "Ella", "Oskar", "Maja",
      "Henrik", "Leah", "Sander", "Emma", "Christoffersenno", "Sofie", "Lukas", "Kari", "Per", "Ida", "Jakob", "Selma",
    ];
    const { host, code } = await hostRoom();
    const bots: Awaited<ReturnType<typeof wsPlayer>>[] = [];
    for (const name of NAMES.slice(0, 23)) bots.push(await wsPlayer(code, name));
    const student = await joinPlayer(code, NAMES[23], LAPTOP);
    await host.locator(".seat").nth(23).waitFor({ timeout: WAIT });
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"], liveTyping: true });
    await startGame(host);

    // One lap: everyone plays a word, so every seat carries one. Most are 4 to 10 letters; the first
    // four players whose prompt allows it, and the first whose prompt allows 15 or 16 letters, play
    // the longest word they can of 13 to 16 letters (16 is
    // the longest a past word may be and still stay clear: long words shrink to fit). These come one
    // after another, so long words sit side by side. A long word makes its seat's box wider than the
    // emoji and name above it, so two seats' boxes can meet at their empty corners: the checks below
    // compare the drawn parts (seatPartProblems), as the spotlight tests do.
    const used = new Set<string>();
    const longPlayed: string[] = [];
    const fitsFor = (p: Prompt) => {
      const t = p.text.toLowerCase();
      return (w: string) => /^[a-z]+$/.test(w) && w.includes(t) && !used.has(w);
    };
    const longestFor = (p: Prompt) => KNOWN.filter((x) => x.length >= 13 && x.length <= 16 && fitsFor(p)(x)).sort((a, b) => b.length - a.length)[0];
    const has15 = () => longPlayed.some((w) => w.indexOf(" ") >= 15);
    const pick = (p: Prompt) => {
      const fits = fitsFor(p);
      const longest = longestFor(p);
      // Four long words, and one of 15 or 16 letters as soon as a prompt allows it (even after the four).
      const want = longPlayed.length < 4 || (longest?.length >= 15 && !has15());
      const long = want ? longest : undefined;
      if (long) longPlayed.push(`${long} (${p.text})`);
      const w = long ?? KNOWN.find((x) => x.length >= 4 && x.length <= 10 && fits(x));
      assert.ok(w, `no word of 4 to 10 letters for ${p.text}`);
      used.add(w);
      return w;
    };
    /**
     * The prompt for turn k, one with a new word of 4 to 10 letters; and when the long words still
     * missing need this turn (four of them, and one of 15 or 16 letters by the last turn), one with
     * such a word. Skip deals prompts until one has.
     */
    const promptFor = async (k: number) => {
      const left = NAMES.length - k;
      const need = longPlayed.length + left <= 4 ? 13 : left === 1 && !has15() ? 15 : 0;
      const suits = (p: Prompt) => need ? longestFor(p)?.length >= need : KNOWN.some((x) => x.length >= 4 && x.length <= 10 && fitsFor(p)(x));
      const what = need ? `a word of ${need} to 16 letters` : "a new word of 4 to 10 letters";
      return (await promptWith(host, code, () => projectorPrompt(host), (p) => (suits(p) ? p : undefined), what)).prompt;
    };
    const played = new Set<string>();
    /** Who is on: a bot that hasn't played yet (bots' views can lag a moment behind), or the student. */
    const whoIsOn = async () => {
      const deadline = Date.now() + WAIT;
      while (Date.now() < deadline) {
        const bot = bots.find((b) => b.view()?.me?.isOn && !played.has(b.view().me.nickname));
        if (bot) return { bot, name: bot.view().me.nickname as string };
        if (!played.has(NAMES[23]) && (await student.locator("main.turn-on").count()) > 0) return { bot: null, name: NAMES[23] };
        await host.waitForTimeout(50);
      }
      throw new Error("nobody's turn");
    };
    for (let k = 0; k < NAMES.length; k++) {
      const { bot, name } = await whoIsOn();
      const word = pick(await promptFor(k));
      played.add(name);
      if (bot) bot.send({ t: "submit", word });
      else {
        await student.fill("#word", word);
        await student.press("#word", "Enter");
      }
      // The whole word: an earlier word may start with this one ("actually", then "actual").
      await host.locator(".seat .last-word", { hasText: new RegExp(`^${word}$`) }).waitFor({ timeout: WAIT });
    }
    assert.ok(longPlayed.length >= 4, `four long words were played: ${longPlayed}`);
    assert.ok(longPlayed.some((w) => w.indexOf(" ") >= 15), `one has 15 or 16 letters: ${longPlayed}`);
    // The next player, the first again, is typing an ordinary word.
    const first = [...played][0];
    const typer = bots.find((b) => b.view()?.me?.nickname === first);
    if (typer) typer.send({ t: "typing", text: "strength" });
    else await student.locator("#word").pressSequentially("strength");
    await host.locator(".seat.on .typing", { hasText: "strength" }).waitFor({ timeout: WAIT });
    await host.waitForTimeout(800); // the arrow's swing and any redraws settle

    for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
      await host.setViewportSize(viewport);
      await host.waitForTimeout(300);
      const l = await spotlightLayout(host, "#projector");
      assert.equal(l.seats, 24);
      assert.equal(l.ring1, 12);
      assert.equal(await host.locator("#projector .seat .last-word").count(), 23, "every seat but the typing one shows a word");
      assert.deepEqual(seatPartProblems(l), [], `projector ${viewport.width}×${viewport.height} (long words: ${longPlayed})`);
      assert.deepEqual(await splitNameWords(host, "#projector"), [], "no word of a name is split across lines");
      const c = await countdownClearance(host, "#projector");
      assert.ok(c.clear >= 1, `projector ${viewport.width}: "${c.text}" is ${(-c.clear).toFixed(1)} px over the rim`);
    }

    await student.locator(".seat.on .typing", { hasText: "strength" }).waitFor({ timeout: WAIT });
    const l = await spotlightLayout(student, "main");
    assert.equal(l.seats, 24);
    assert.equal(l.ring1, 12);
    assert.deepEqual(seatPartProblems(l), [], `student 1366×768 (long words: ${longPlayed})`);
    assert.deepEqual(await splitNameWords(student, "main .circle"), [], "no word of a name is split across lines");
    const c = await countdownClearance(student, "main .circle");
    assert.ok(c.clear >= 1, `student: "${c.text}" is ${(-c.clear).toFixed(1)} px over the rim`);
  });
  // Names stay on one line: a long name (more than 10 characters) steps down in size, to a floor of
  // 32 px on the projector with up to 16 seats, and about 0.7 times the short names on a laptop.
  test("spotlight layout, projector 1920×1080: names ≥ 40px (long names ≥ 32px), prompt letters ≥ 60px, no seat overlaps a seat, the spotlight overlaps no seat and sits below the arrow's reach, and the countdown is on the bomb", async () => {
    const typed = "championship";
    const { host, words } = await spotlightRoom(typed);
    assert.equal(await host.locator("#projector .seat .last-word").count(), 14, "every seat but the typing one shows a word");
    const l = await checkSpotlight(host, "#projector", typed, `projector 1920×1080 (${words})`);
    const sizes = minNameSizes(await nameFacts(host, "#projector .circle"));
    assert.ok(sizes.short >= 40, `short names are ${sizes.short.toFixed(1)} px`);
    assert.ok(sizes.long >= 32, `long names are ${sizes.long.toFixed(1)} px`);
    assert.ok(l.prompt >= 60, `prompt letters are ${l.prompt.toFixed(1)} px`);
  });

  test("spotlight layout, laptop 1366×768: names ≥ 17px (long names ≥ 0.7 × 17px), no seat overlaps a seat, the spotlight overlaps no seat and sits below the arrow's reach, and the countdown is on the bomb", async () => {
    const typed = "championship";
    const { student, words } = await spotlightRoom(typed);
    assert.equal(await student.locator("main .seat .last-word").count(), 14, "every seat but the typing one shows a word");
    await checkSpotlight(student, "main", typed, `laptop 1366×768 (${words})`);
    const sizes = minNameSizes(await nameFacts(student, "main .circle"));
    assert.ok(sizes.short >= 17, `short names are ${sizes.short.toFixed(1)} px`);
    assert.ok(sizes.long >= 0.7 * 17, `long names are ${sizes.long.toFixed(1)} px`);
  });

  // With the overlay open the oval is about 1320 px wide instead of 1800, so the names follow its
  // width (32 px, as big as before the spotlight layout; a 16-letter name about 25.6 px, so it fits
  // on one line) and a long name at a side seat may reach a little past the oval, but stays on the
  // screen, clear of the overlay.
  test("spotlight layout, projector 1920×1080 with the ⚙ overlay open: names ≥ 32px (long names ≥ 25.6px), prompt letters ≥ 60px, nothing overlaps, the spotlight is centred, and the countdown is on the bomb", async () => {
    const typed = "championship";
    const { host, words } = await spotlightRoom(typed);
    await openOverlay(host);
    await host.waitForTimeout(300);
    const l = await checkSpotlight(host, "#projector", typed, `projector with the overlay (${words})`, { within: "screen" });
    const sizes = minNameSizes(await nameFacts(host, "#projector .circle"));
    assert.ok(sizes.short >= 32, `short names are ${sizes.short.toFixed(1)} px`);
    assert.ok(sizes.long >= 25.6 - 0.05, `long names are ${sizes.long.toFixed(1)} px`);
    assert.ok(l.prompt >= 60, `prompt letters are ${l.prompt.toFixed(1)} px`);
    assert.ok(Math.abs((l.spot!.left + l.spot!.right) / 2 - (l.circle.left + l.circle.right) / 2) < 1, "the spotlight is centred");
  });

  // Before the spotlight layout the projector's names were 4.2% of the circle's height up to 10 seats
  // and 3.4% at 11 to 16: 39.8 px and 32.2 px at 1920×1080, whether or not the ⚙ overlay was open
  // (it narrows the oval, not its height). Short names (10 characters or fewer) may never be smaller
  // there. A long name now stays on one line by stepping down: to 32 px at the least with the overlay
  // closed, and about 25.6 px for a 16-letter name with it open (the oval is narrower then).
  test("projector 1920×1080: names are never smaller than before (6 seats ≥ 39.8px, 15 seats ≥ 32.2px; long names ≥ 32px, 25.6px with the ⚙ overlay), with and without the ⚙ overlay, and nothing overlaps", async () => {
    const typed = "championship";
    for (const [names, before] of [[SPOT_NAMES.slice(0, 6), 39.8], [SPOT_NAMES, 32.2]] as const) {
      const { host, words } = await spotlightRoom(typed, [...names]);
      for (const overlay of [false, true]) {
        if (overlay) await openOverlay(host);
        await host.waitForTimeout(300);
        const where = `${names.length} seats${overlay ? ", overlay open" : ""} (${words})`;
        await checkSpotlight(host, "#projector", typed, where, { seats: names.length, within: overlay ? "screen" : "circle" });
        const sizes = minNameSizes(await nameFacts(host, "#projector .circle"));
        assert.ok(sizes.short >= before, `${where}: short names are ${sizes.short.toFixed(1)} px, before ${before} px`);
        const floor = overlay ? 25.6 - 0.05 : 32;
        assert.ok(sizes.long >= floor, `${where}: long names are ${sizes.long.toFixed(1)} px, floor ${floor} px`);
      }
      await closeContexts();
    }
  });

  test("names never wrap; a 16-letter name is on one line and clear of its neighbours at 15, 20, 24 and 30 seats", async (t) => {
    // CLASS_30 has "Aleksandra Berg" (15) and "Kristian Johnsen" (16) at the top; a 16-letter name with
    // no space sits further round, where the seats are closest.
    const LONG = "Christoffersenno";
    assert.equal(Array.from(LONG).length, 16);
    /** Every seat count is checked before the test fails, so one run reports them all. */
    const problems: string[] = [];
    for (const n of [15, 20, 24, 30]) {
      const names = CLASS_30.slice(0, n).map((x, i) => (i === Math.floor(n / 2) ? LONG : x));
      const { host, code } = await hostRoom();
      for (const name of names) await wsPlayer(code, name);
      await host.locator(".seat").nth(n - 1).waitFor({ timeout: WAIT });
      await host.setViewportSize({ width: 1920, height: 1080 });
      await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"] });
      await startGame(host);
      await host.waitForTimeout(800); // the arrow's swing and any redraws settle
      const where = `${n} seats`;
      const facts = await nameFacts(host, "#projector .circle");
      assert.equal(facts.length, n, where);
      for (const f of facts) if (f.lines !== 1) problems.push(`${where}: ${f.name} is on ${f.lines} lines`);
      const l = await spotlightLayout(host, "#projector");
      for (const p of seatPartProblems(l, "screen")) problems.push(`${where}: ${p}`);
      const sizes = minNameSizes(facts);
      const floor = n <= 16 ? 32 : 20;
      if (sizes.long < floor) problems.push(`${where}: long names are ${sizes.long.toFixed(1)} px, floor ${floor} px`);
      // For Roy: which names were cut with "…" (only a long name beside another may be).
      const cut = facts.filter((f) => f.cut).map((f) => f.name);
      for (const name of badCuts(facts)) problems.push(`${where}: ${name} is cut, with no long name beside it`);
      t.diagnostic(`${where}: ${cut.length ? `cut: ${cut.join(", ")}` : "no name cut"}; long names ${sizes.long.toFixed(1)} px, short ${sizes.short.toFixed(1)} px`);
      await closeContexts();
    }
    assert.deepEqual(problems, []);
  });
  test("spotlight: a 30-character typed word stays on one row, inside the circle, clear of every seat", async () => {
    const typed = "abcdefghijklmnopqrstuvwxyzabcd";
    assert.equal(typed.length, 30);
    const { host, student } = await spotlightRoom(typed);
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
      await host.setViewportSize(viewport);
      await host.waitForTimeout(300);
      await checkSpotlight(host, "#projector", typed, `projector ${viewport.width}×${viewport.height}`);
      assert.deepEqual(await tileRows(host, "#projector .spotlight"), [1], "one row");
    }
    await checkSpotlight(student, "main", typed, "laptop 1366×768");
    assert.deepEqual(await tileRows(student, "main .spotlight"), [1], "one row");
  });
  test("the countdown number sits on the bomb's dark body, clear of its light rim", async () => {
    const LAPTOP = { width: 1366, height: 768 };
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann", LAPTOP), await joinPlayer(code, "Ben", LAPTOP), await joinPlayer(code, "Cat", LAPTOP)];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"] });
    await startGame(host);
    await host.locator("#projector [data-countdown]", { hasText: /^\d\d$/ }).waitFor({ timeout: WAIT });
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
      await host.setViewportSize(viewport);
      await host.waitForTimeout(200);
      const c = await countdownClearance(host, "#projector");
      assert.ok(c.clear >= 1, `projector ${viewport.width}: "${c.text}" is ${(-c.clear).toFixed(1)} px over the rim`);
    }
    await players[0].locator("main .circle [data-countdown]").waitFor({ timeout: WAIT });
    const c = await countdownClearance(players[0], "main .circle");
    assert.ok(c.clear >= 1, `student: "${c.text}" is ${(-c.clear).toFixed(1)} px over the rim`);
  });
  test("projector: the arrow still points at the current seat when the ⚙ overlay opens and closes", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben"), await joinPlayer(code, "Cat")];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"] });
    await startGame(host);
    // The seats at the top and the bottom don't move when the oval changes shape: make it a side seat's turn.
    let on = await playerOnTurn(players);
    if (await host.locator("#projector .seat").first().evaluate((el: Element) => el.classList.contains("on"))) {
      const word = wordFor(await projectorPrompt(host));
      await on.fill("#word", word);
      await on.press("#word", "Enter");
      await host.locator(".seat .last-word", { hasText: word }).waitFor({ timeout: WAIT });
      on = await playerOnTurn(players);
    }
    await host.waitForTimeout(800); // the arrow's swing is over
    assert.ok((await arrowError(host)) < 3, `before: ${await arrowError(host)}`);
    // Opening the overlay makes the projector narrower, so the oval changes shape. No new view comes.
    await openOverlay(host);
    await host.waitForTimeout(300);
    assert.ok((await arrowError(host)) < 3, `with the overlay open: ${await arrowError(host)}`);
    await host.click("#overlayclose");
    await host.waitForTimeout(300);
    assert.ok((await arrowError(host)) < 3, `after closing it: ${await arrowError(host)}`);
  });

  test("student laptop (1366×768): the circle is a wide oval, and the arrow points at the current seat, also after a resize", async () => {
    const LAPTOP = { width: 1366, height: 768 };
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann", LAPTOP), await joinPlayer(code, "Ben", LAPTOP), await joinPlayer(code, "Cat", LAPTOP)];
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"] });
    await startGame(host);
    // The seats at the top and the bottom don't move when the circle is an oval: make it a side seat's turn.
    let on = await playerOnTurn(players);
    if (await host.locator("#projector .seat").first().evaluate((el: Element) => el.classList.contains("on"))) {
      const word = wordFor(await projectorPrompt(host));
      await on.fill("#word", word);
      await on.press("#word", "Enter");
      await host.locator(".seat .last-word", { hasText: word }).waitFor({ timeout: WAIT });
      on = await playerOnTurn(players);
    }
    for (const p of players) await p.locator("main .seat.on").waitFor({ timeout: WAIT });
    await host.waitForTimeout(800); // the arrow's swing is over
    for (const [i, p] of players.entries()) {
      const box = await p.locator("main .circle.compact").boundingBox();
      assert.ok(box.width / box.height > 1.5, `student ${i}: the circle is ${box.width}×${box.height}`);
      const err = await arrowError(p, "main");
      assert.ok(err < 3, `student ${i}: the arrow is ${err.toFixed(1)}° off the seat`);
    }
    // The window snapped to half the screen: the oval is much rounder, with no new view. The arrow
    // turns with it (a side seat moves about 9° round the bomb).
    await players[0].setViewportSize({ width: 683, height: 768 });
    await players[0].waitForTimeout(300);
    const err = await arrowError(players[0], "main");
    assert.ok(err < 3, `after the resize: the arrow is ${err.toFixed(1)}° off the seat`);
  });

  // ---- Batch 4: the logo and the moments ----

  test("logo and round label clear of seats with 30 players (and 15), and of the host bar", async () => {
    for (const n of [15, 30]) {
      const { host, code } = await hostRoom();
      const bots: Awaited<ReturnType<typeof wsPlayer>>[] = [];
      for (const name of CLASS_30.slice(0, n)) bots.push(await wsPlayer(code, name));
      await host.locator(".seat").nth(n - 1).waitFor({ timeout: WAIT });
      await settings(host, code, { mode: "everyone", roundTime: 60, promptTypes: ["contains"] });
      await startGame(host);
      await host.locator("#projector .p-round").waitFor({ timeout: WAIT });
      // Half the class answers, so seats carry their ✓ and word: a different word of 4 to 9 letters
      // each, for a prompt that has enough of them.
      const half = Math.floor(n / 2);
      const { found: words } = await promptWith(host, code, () => projectorPrompt(host), (p) => {
        const t = p.text.toLowerCase();
        const fit = KNOWN.filter((x) => x.length >= 4 && x.length <= 9 && x.includes(t)).slice(0, half);
        return fit.length === half ? fit : undefined;
      }, `${half} words of 4 to 9 letters`);
      for (const [i, b] of bots.slice(0, half).entries()) b.send({ t: "submit", word: words[i] });
      await host.locator("#projector .seat .answered").nth(Math.floor(n / 2) - 1).waitFor({ timeout: WAIT });
      for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
        await host.setViewportSize(viewport);
        await host.waitForTimeout(600); // the pops and redraws settle
        await showBar(host);
        await host.waitForTimeout(300); // the bar has slid in
        const g = await drawnBoxes(host, { logo: "=#projector .logo-small", round: "#projector .p-round", seat: "#projector .circle > .seat", button: "#hostbar .host-bar" });
        assert.equal(g.logo.length, 1, "the small logo shows");
        assert.equal(g.round.length, 1, "the round label shows");
        assert.equal(g.seat.length, n);
        const where = `${n} players at ${viewport.width}×${viewport.height}`;
        assert.deepEqual(boxProblems(g, [["logo", "round"], ["logo", "seat"], ["round", "seat"], ["logo", "button"], ["round", "button"], ["seat", "button"]]), [], where);
        const height = await host.evaluate(() => document.querySelector("#projector .logo-small")!.getBoundingClientRect().height);
        if (viewport.height === 1080) assert.ok(height >= 24, `${where}: the logo is ${height.toFixed(1)} px tall`);
      }
      await closeContexts();
    }
  });

  test("the lobby logo and corners overlap nothing, with 15 and 30 players", async () => {
    for (const n of [15, 30]) {
      const { host, code } = await hostRoom();
      for (const name of CLASS_30.slice(0, n)) await wsPlayer(code, name);
      await host.locator(".seat").nth(n - 1).waitFor({ timeout: WAIT });
      for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
        await host.setViewportSize(viewport);
        await host.waitForTimeout(600);
        const g = await drawnBoxes(host, {
          logo: "=#projector .logo-large", goto: "#projector .p-goto", code: "#projector .p-code", seat: "#projector .circle > .seat",
          bomb: "#projector [data-bomb]", count: "#projector .p-count", corner: "#projector .p-corner",
        });
        assert.equal(g.logo.length, 1, "the large logo shows");
        const where = `lobby with ${n} at ${viewport.width}×${viewport.height}`;
        // The logo's own box (its letters' line box reaches a little past the drawing).
        const height = await host.evaluate(() => document.querySelector("#projector .logo-large")!.getBoundingClientRect().height);
        // Smaller since polish batch 1 (the lobby fix 5): about 69 px at 1080, so the address can be bigger.
        if (viewport.height === 1080) assert.ok(height >= 66 && height <= 72, `${where}: the logo is ${height.toFixed(1)} px tall`);
        assert.deepEqual(boxProblems(g, [
          ["logo", "goto"], ["logo", "code"], ["logo", "seat"], ["logo", "bomb"], ["logo", "count"], ["logo", "corner"],
          ["goto", "code"], ["goto", "seat"], ["code", "seat"], ["code", "bomb"],
          ["corner", "seat"], ["corner", "bomb"], ["corner", "code"],
        ]), [], where);
      }
      await closeContexts();
    }
  });

  /** Three in Classic with live typing: two over the API and a laptop student. Returns them with whoever over the API is on. */
  async function classicTrio(extra: Record<string, unknown> = {}, laptopOptions: { reducedMotion?: boolean } = {}) {
    const { host, code } = await hostRoom();
    const bots = [await wsPlayer(code, "Ann"), await wsPlayer(code, "Ben")];
    const student = await joinPlayer(code, "Cat", LAPTOP_VIEWPORT);
    if (laptopOptions.reducedMotion) for (const p of [host, student]) await p.emulateMedia({ reducedMotion: "reduce" });
    await host.locator(".seat").nth(2).waitFor({ timeout: WAIT });
    await host.setViewportSize({ width: 1920, height: 1080 });
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"], liveTyping: true, ...extra });
    await startGame(host);
    /** The player over the API who is on now, after the laptop student plays if it's theirs. */
    const botOn = async () => {
      const deadline = Date.now() + WAIT;
      while (Date.now() < deadline) {
        const b = bots.find((x) => x.view()?.phase === "playing" && x.view()?.me?.isOn);
        if (b) return b;
        if ((await student.locator("main.turn-on").count()) > 0) {
          const word = wordFor(await projectorPrompt(host));
          await student.fill("#word", word);
          await student.press("#word", "Enter");
          await host.locator(".seat .last-word", { hasText: new RegExp(`^${word}$`) }).waitFor({ timeout: WAIT });
        }
        await host.waitForTimeout(50);
      }
      throw new Error("nobody over the API is on");
    };
    return { host, code, bots, student, botOn };
  }

  test("a correct word flies to the seat, on the projector and the laptops", async () => {
    const { host, student, botOn } = await classicTrio();
    const bot = await botOn();
    await host.waitForTimeout(800); // the arrow's swing is over
    const word = wordFor(await projectorPrompt(host));
    bot.send({ t: "typing", text: word });
    await host.locator(".circle > .spotlight", { hasText: word }).waitFor({ timeout: WAIT });
    await student.locator(".circle > .spotlight", { hasText: word }).waitFor({ timeout: WAIT });
    const name = bot.view().me.nickname;
    bot.send({ t: "submit", word });
    const flying = new RegExp(`^${word}$`, "i");
    await Promise.all([host, student].map((p) => p.locator(".circle > .fly-word", { hasText: flying }).waitFor({ timeout: WAIT })));
    // It lands: the flight is gone and the word sits under the player's name.
    for (const p of [host, student]) {
      await p.locator(".circle > .fly-word").waitFor({ state: "detached", timeout: WAIT });
      await p.locator(".seat", { hasText: name }).locator(".last-word", { hasText: flying }).waitFor({ timeout: WAIT });
    }
  });

  test("a refused word shakes the spotlight, and its text never reaches the projector", async () => {
    const { host, student, botOn } = await classicTrio();
    const bot = await botOn();
    await host.waitForTimeout(800);
    bot.send({ t: "typing", text: "zq" });
    await host.locator(".circle > .spotlight", { hasText: "zq" }).waitFor({ timeout: WAIT });
    const refused = "zqxwvyk";
    // Watch every change to the projector from now on for the refused text.
    await host.evaluate((w: string) => {
      (window as any).__sawRefused = false;
      new MutationObserver(() => {
        if (document.body.innerHTML.toLowerCase().includes(w)) (window as any).__sawRefused = true;
      }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    }, refused);
    bot.send({ t: "submit", word: refused });
    await host.locator(".circle > .spotlight.refused").waitFor({ timeout: WAIT });
    await student.locator(".circle > .spotlight.refused").waitFor({ timeout: WAIT });
    await host.waitForTimeout(600); // the shake is over
    assert.equal(await host.locator(".circle > .spotlight.refused").count(), 0, "the shake ends");
    assert.equal(await host.evaluate(() => (window as any).__sawRefused), false, "the projector never showed the refused word");
    assert.ok(!(await host.content()).toLowerCase().includes(refused));
  });

  test("reduced motion: a word, a lost heart and the end of the game reach their end states with nothing running", async () => {
    const { host, student, botOn } = await classicTrio({ turnTime: 5, startLives: 2, maxLives: 2, exampleAnswers: true }, { reducedMotion: true });
    const pages = [host, student];
    /** No animation is running 50 ms after a moment starts (the explosion's own still flash aside: it is today's reduced-motion explosion, not a moment). */
    const still = async (what: string) => {
      await host.waitForTimeout(50);
      for (const [i, p] of pages.entries()) {
        const running = (await runningAnimations(p)).filter((a) => !a.startsWith("bomb-flash"));
        assert.deepEqual(running, [], `${what}, ${i === 0 ? "projector" : "laptop"}`);
      }
    };
    // A word: it sits in its seat at once, with no flight.
    const bot = await botOn();
    const word = wordFor(await projectorPrompt(host));
    bot.send({ t: "typing", text: word });
    await host.locator(".circle > .spotlight", { hasText: word }).waitFor({ timeout: WAIT });
    bot.send({ t: "submit", word });
    await host.locator(".seat .last-word", { hasText: new RegExp(`^${word}$`) }).waitFor({ timeout: WAIT });
    await still("after a word");
    for (const p of pages) assert.equal(await p.locator(".fly-word:visible").count(), 0, "no flying word");
    // Nobody answers: the 5 s bomb goes off and a heart is gone at once, with no crack.
    const hearts = () => host.evaluate(() => [...document.querySelectorAll("#projector .seat .lives")].map((el) => (el.textContent ?? "").replace(/[^❤]/g, "").length).reduce((a, b) => a + b, 0));
    assert.equal(await hearts(), 6);
    await host.waitForFunction(() => [...document.querySelectorAll("#projector .seat .lives")].map((el) => (el.textContent ?? "").replace(/[^❤]/g, "").length).reduce((a, b) => a + b, 0) === 5, null, { timeout: WAIT });
    await still("after a lost heart");
    for (const p of pages) assert.equal(await p.locator(".crack:visible").count(), 0, "no cracking heart");
    // Two left on their hearts: nobody answers until only one is in. The results come after the hold.
    await host.locator(".p-results").waitFor({ timeout: 60_000 });
    await student.locator("main.results").waitFor({ timeout: WAIT });
    await still("on the results");
    // A won game has places: the finale's end picture, with the winner's name in the middle and no burst.
    for (const [p, root] of [[host, "#projector .p-finale"], [student, "main.results .r-finale"]] as const) {
      assert.equal(await p.locator(".win-burst:visible, .finale .burst:visible").count(), 0, "no burst");
      assert.equal(await p.locator(`${root} .gname[data-place="1"] .tiles`).count(), 1, `${root}: the winner shows`);
    }
    assert.equal(await host.locator("#projector .p-winner, #projector .p-podium").count(), 0, "the finale, not batch 5's podium");
  });

  test("the text box keeps its text, cursor and focus while a moment redraws the laptop", async () => {
    const { host, student, botOn } = await classicTrio();
    const bot = await botOn();
    await host.waitForTimeout(800);
    const box = student.locator("#word");
    await box.click();
    await student.evaluate(() => ((document.getElementById("word") as any).__mark = 1));
    // Another player's word is accepted: the flight and the arrow's swing redraw the screen many times.
    const word = wordFor(await projectorPrompt(host));
    bot.send({ t: "typing", text: word });
    await student.locator(".circle > .spotlight", { hasText: word }).waitFor({ timeout: WAIT });
    bot.send({ t: "submit", word });
    await student.locator(".circle > .fly-word").waitFor({ timeout: WAIT });
    // The laptop student types during the moment (a silent answer to the new letters, say: the box
    // empties when new letters come, so the typing starts after they came), and a dead-key accent
    // (an IME composition, as a Norwegian keyboard's é).
    await box.pressSequentially("hel");
    await box.pressSequentially("lo", { delay: 60 });
    const cdp = await student.context().newCDPSession(student);
    await cdp.send("Input.imeSetComposition", { text: "´", selectionStart: 1, selectionEnd: 1 });
    await student.waitForTimeout(250); // redraws land while the accent is pending
    await cdp.send("Input.insertText", { text: "é" });
    await student.waitForTimeout(700); // the moment ends
    const state = await student.evaluate(() => {
      const el = document.getElementById("word") as HTMLInputElement & { __mark?: number };
      return { value: el.value, same: el.__mark === 1, focused: document.activeElement === el, at: el.selectionStart };
    });
    assert.deepEqual(state, { value: "helloé", same: true, focused: true, at: 6 });
  });

  // ---- Batch 5: the end of the game ----

  /** A game of Everyone at once with `names` over the API, and the words the class saw. */
  async function everyoneGame(
    names: string[],
    { ghostGame = false, fewTied = false, topThree = false, laptop = null as string | null, duringGame = null as ((host: any, code: string) => Promise<void>) | null } = {},
  ) {
    const { host, code } = await hostRoom();
    const bots: Awaited<ReturnType<typeof wsPlayer>>[] = [];
    for (const name of names) bots.push(await wsPlayer(code, name));
    const student = laptop ? await joinPlayer(code, laptop, LAPTOP_VIEWPORT) : null;
    const n = names.length + (laptop ? 1 : 0);
    await host.locator(".seat").nth(n - 1).waitFor({ timeout: WAIT });
    await host.setViewportSize({ width: 1920, height: 1080 });
    await settings(host, code, {
      mode: "everyone", roundTime: 7, startLives: 1, maxLives: 1, knockout: "ghost", comeback: false, promptTypes: ["contains"], band: "easy",
    });
    await command(host, code, "start");
    await host.locator(".p-everyone").waitFor({ timeout: WAIT });
    // Slow set-up (more windows) goes here, before the results' 10 s step timer starts.
    if (duringGame) await duringGame(host, code);
    /** Words the class saw (answers), and every word sent (ghost words too), each room-unique. */
    const seen: string[] = [];
    const used = new Set<string>();
    const usedBy = new Map<number, Set<string>>();
    const view = () => bots[0].view();
    /**
     * A word for each player at `who`, in order, for this prompt, or undefined when one has none
     * (then Skip deals another prompt). Changes nothing. A spread of lengths, as a class plays:
     * mostly 4 to 8 letters, now and then a long one, never more than 13; a word another student
     * already played when the prompt has no new one left.
     */
    const wordsFor = (p: Prompt, who: number[]) => {
      const t = p.text.toLowerCase();
      const taken = new Set(used);
      const out: string[] = [];
      for (const i of who) {
        const mine = usedBy.get(i);
        const fits = (w: string) => /^[a-z]+$/.test(w) && w.length >= 4 && w.length <= 13 && w.includes(t) && !mine?.has(w);
        const ok = (w: string) => fits(w) && !taken.has(w);
        const want = i % 9 === 4 ? [10, 13] : [4, 8];
        const w = KNOWN.find((x) => ok(x) && x.length >= want[0] && x.length <= want[1]) ?? KNOWN.find(ok) ?? KNOWN.find(fits);
        if (!w) return undefined;
        taken.add(w);
        out.push(w);
      }
      return out;
    };
    /** One round: the players at `who` answer (and the ghost at `ghost`); the round ends with a skip or the bomb. */
    const round = async (who: number[], end: "skip" | "explode" | "none", ghost?: number) => {
      const answering = ghost === undefined ? who : [...who, ghost];
      // The letters come once the game start's bell has rung (the first round waits for it).
      const dealt = async () => {
        const deadline = Date.now() + WAIT;
        while (!view()?.prompt && Date.now() < deadline) await host.waitForTimeout(25);
        return view().prompt as Prompt;
      };
      const { found: words } = await promptWith(host, code, dealt, (p) => wordsFor(p, answering), `words for ${answering.length} players`);
      for (const [k, i] of answering.entries()) {
        used.add(words[k]);
        (usedBy.get(i) ?? usedBy.set(i, new Set()).get(i)!).add(words[k]);
      }
      for (const [k, i] of who.entries()) {
        seen.push(words[k]);
        bots[i].send({ t: "submit", word: words[k] });
      }
      await host.waitForFunction((k: number) => document.querySelectorAll("#projector .seat .answered").length >= k, who.length, { timeout: WAIT });
      if (ghost !== undefined) {
        bots[ghost].send({ t: "submit", word: words[who.length] });
        const deadline = Date.now() + WAIT;
        while (!(Number(bots[ghost].view()?.me?.activity?.ghostPoints) > 0) && Date.now() < deadline) await host.waitForTimeout(25);
      }
      if (end === "skip") await command(host, code, "skip");
      if (end !== "none") {
        // The next prompt: nobody has answered it yet, on the projector and in the players' views.
        await host.waitForFunction(() => document.querySelectorAll("#projector .seat .answered").length === 0, null, { timeout: WAIT });
        const deadline = Date.now() + WAIT;
        while (view()?.players.some((p: any) => p.answered) && Date.now() < deadline) await host.waitForTimeout(25);
      }
    };
    const all = names.map((_, i) => i);
    if (topThree) {
      // Round 1: only the first three answer, so the bomb puts everyone else out at once. Round 2:
      // the first two answer (the third is third). Round 3: only the first answers and wins (the
      // second is second). A laptop student never answers: out in round 1.
      await round([0, 1, 2], "explode");
      await round([0, 1], "explode");
      await round([0], "none");
      await host.locator(".p-results").waitFor({ timeout: WAIT });
    } else if (ghostGame) {
      // Round 1 (skipped): everyone but the first answers (with fewTied, nor do the 9th to the
      // second last). Round 2: everyone but the last answers; the bomb puts the last out, as a
      // ghost. Round 3 (skipped): the rest answer, the ghost too. Round 4: only the first answers
      // and wins. So the first and all who answered round 1 to 3 tie for Most words.
      const last = names.length - 1;
      await round(all.filter((i) => i !== 0 && !(fewTied && i >= 8 && i < last)), "skip");
      await round(all.filter((i) => i !== last), "explode");
      await round(all.filter((i) => i !== last), "skip", last);
      await round([0], "none");
      await host.locator(".p-results").waitFor({ timeout: WAIT });
    } else {
      for (let k = 0; k < 3; k++) await round(all, "skip");
      await command(host, code, "end");
      await host.locator(".p-results").waitFor({ timeout: WAIT });
    }
    return { host, code, bots, student, seen };
  }

  /** Each word once, in the wall's alphabetical order. */
  const alphabetical = (words: string[]) => [...new Set(words)].sort((a, b) => a.localeCompare(b, "en"));

  /** A control window (/control) on its own laptop, signed in with the passcode. */
  async function controlWindow(code: string, viewport = { width: 1366, height: 768 }, perms: string[] = []): Promise<any> {
    const ctl = await newPage("/control", viewport);
    if (perms.length) await ctl.context().grantPermissions(perms, { origin: server.url });
    await ctl.fill("#code", code);
    await ctl.fill("#passcode", PASSCODE);
    await ctl.click("#controlbtn");
    await ctl.locator("#panel .ctl").waitFor({ timeout: WAIT });
    return ctl;
  }

  /** Overlaps between boxes of one group, each pair once. */
  function withinProblems(name: string, boxes: Box[]): string[] {
    const out: string[] = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      if (overlaps(boxes[i], boxes[j])) out.push(`${name} ${i} overlaps ${name} ${j} ${by(boxes[i], boxes[j])}`);
    }
    return out;
  }

  /** Boxes that reach past the screen (#projector), by more than half a pixel. */
  function outside(name: string, boxes: Box[], screen: Box): string[] {
    return boxes.flatMap((b, i) => {
      const past = Math.max(screen.left - b.left, screen.top - b.top, b.right - screen.right, b.bottom - screen.bottom);
      return past > 0.5 ? [`${name} ${i} is ${past.toFixed(1)} px off the screen`] : [];
    });
  }

  test("30-player awards fit: the cards, the winner and the logo overlap nothing at 1920×1080 (and with 15)", async () => {
    for (const n of [15, 30]) {
      const { host } = await everyoneGame(CLASS_30.slice(0, n), { ghostGame: true, fewTied: n === 15 });
      await host.locator("#projector .step-awards .r-card").first().waitFor({ timeout: WAIT });
      await host.waitForTimeout(FINALE_END_MS + 500); // the finale is over: the top three are up and the cards are in
      const where = `${n} players`;
      // The winner is the first, in the finale's middle (the rest went out together: too many to
      // show as second); Most words names the 8 tied (15), or with 29 tied (30) has no card; the ghost has Best ghost.
      assert.deepEqual(await host.locator('#projector .p-finale .gname[data-place="1"] .tiles').allTextContents(), [CLASS_30[0].replace(/ /g, "")], where);
      const kinds = await host.locator("#projector .r-card").evaluateAll((els: Element[]) => els.map((e) => (e as HTMLElement).dataset.kind));
      assert.ok(kinds.includes("bestGhost") && (kinds.includes("longestRarest") || kinds.includes("rarest")), `${where}: ${kinds}`);
      const most = host.locator('#projector .r-card[data-kind="mostWords"]');
      if (n === 15) assert.deepEqual(await most.locator(".r-plate").allTextContents(), CLASS_30.slice(0, 8), where);
      else assert.equal(await most.count(), 0, `${where}: no card for 29 tied`);
      assert.ok(!(await host.locator("#projector").textContent())!.includes("tied"), `${where}: never "N students tied"`);
      await showBar(host);
      await host.waitForTimeout(300); // the bar has slid in
      const g = await drawnBoxes(host, {
        logo: "=#projector .logo-small", name: "#projector .p-finale .gname", top: "#projector .p-finale .seat.hi", card: "#projector .r-card",
        button: "#hostbar .host-bar", screen: "=#projector",
      });
      assert.equal(g.logo.length, 1, `${where}: the logo shows`);
      assert.equal(await host.locator("#projector .p-results > h1, #projector .p-podium").count(), 0, `${where}: no "Game over" and no podium`);
      assert.ok(g.name.length >= 1 && g.top.length === g.name.length, `${where}: ${g.name.length} names, ${g.top.length} seats in the middle`);
      assert.ok(g.card.length >= (n === 15 ? 3 : 2) && g.card.length <= 4, `${where}: ${g.card.length} cards`);
      assert.deepEqual([
        ...withinProblems("card", g.card),
        ...boxProblems(g, [["logo", "name"], ["logo", "top"], ["logo", "card"], ["name", "card"], ["top", "card"], ["card", "button"], ["name", "button"], ["top", "button"]]),
        ...outside("card", g.card, g.screen[0]), ...outside("name", g.name, g.screen[0]), ...outside("top", g.top, g.screen[0]),
      ], [], where);
      // Each card's names and word stay inside the card.
      const spill = await host.evaluate(() => [...document.querySelectorAll("#projector .r-card")].flatMap((c) => {
        const r = c.getBoundingClientRect();
        return [...c.querySelectorAll(".tile, .r-plate, .avatar")].filter((el) => {
          const b = el.getBoundingClientRect();
          return b.left < r.left - 0.5 || b.right > r.right + 0.5 || b.top < r.top - 0.5 || b.bottom > r.bottom + 0.5;
        }).map((el) => `${(c as HTMLElement).dataset.kind}: ${el.textContent}`);
      }));
      assert.deepEqual(spill, [], `${where}: inside their cards`);
      // Every label on one line, and every card's names on the same line at the bottom (1366×641 too).
      type Lined = { kind: string; lines: number; bottom: number };
      const lineUp = (): Promise<Lined[]> => host.evaluate(() => [...document.querySelectorAll("#projector .r-card")].map((c) => {
        const lbl = c.querySelector(".r-lbl")!;
        const names = [...c.querySelectorAll(".r-names")].pop()!.getBoundingClientRect();
        return { kind: (c as HTMLElement).dataset.kind, lines: Math.round(lbl.getBoundingClientRect().height / parseFloat(getComputedStyle(lbl).lineHeight || "0")), bottom: names.bottom };
      }));
      const at1920 = await lineUp();
      const at1366 = await host.setViewportSize({ width: 1366, height: 641 }).then(() => host.waitForTimeout(300)).then(lineUp);
      assert.deepEqual(at1920.filter((c) => c.lines !== 1).map((c) => c.kind), [], `${where}: labels on one line`);
      for (const [size, cs] of [["1920", at1920], ["1366", at1366]] as [string, Lined[]][]) {
        const bottoms = cs.map((c) => c.bottom);
        assert.ok(Math.max(...bottoms) - Math.min(...bottoms) <= 1, `${where} at ${size}: the names' bottoms ${bottoms.map((b) => b.toFixed(1))}`);
      }
      await closeContexts();
    }
  });

  test("End game with no winner: the longest award label fits on one line and the names line up at 1920×1080", async () => {
    const { host } = await everyoneGame(CLASS_30.slice(0, 15));
    await host.locator("#projector .step-awards .r-card").first().waitFor({ timeout: WAIT });
    assert.equal(await host.locator("#projector .has-finale").count(), 0, "no finale: the cards sit under No winner");
    await host.waitForTimeout(1500);
    // Whatever cards this game earned, each label is given the longest one ("Longest and rarest word").
    const got: { lines: number; bottom: number }[] = await host.evaluate(() => [...document.querySelectorAll("#projector .r-card")].map((c) => {
      const lbl = c.querySelector(".r-lbl") as HTMLElement;
      lbl.textContent = "Longest and rarest word";
      const lines = Math.round(lbl.getBoundingClientRect().height / parseFloat(getComputedStyle(lbl).lineHeight));
      return { lines, bottom: [...c.querySelectorAll(".r-names")].pop()!.getBoundingClientRect().bottom };
    }));
    assert.ok(got.length >= 1, "cards");
    assert.deepEqual(got.map((g) => g.lines), got.map(() => 1), "every label on one line");
    const bottoms = got.map((g) => g.bottom);
    assert.ok(Math.max(...bottoms) - Math.min(...bottoms) <= 1, `the names' bottoms ${bottoms}`);
    await closeContexts();
  });

  test("the wall fits with 15 and 30 players: every word on the screen, none on another", async () => {
    for (const n of [15, 30]) {
      const { host, code, seen } = await everyoneGame(CLASS_30.slice(0, n));
      await command(host, code, "showWords");
      await host.locator("#projector .step-words .r-word").first().waitFor({ timeout: WAIT });
      await host.waitForTimeout(400);
      const headTop = () => host.evaluate(() => document.querySelector("#projector .r-wallhead")!.getBoundingClientRect().top);
      const before = await headTop();
      await showBar(host);
      await host.waitForTimeout(300); // the bar has slid in
      assert.equal(await headTop(), before, "the heading stays put when the bar shows");
      const unique = new Set(seen).size; // with 30, a word can come up twice (a prompt with few words)
      const where = `${n} players, ${unique} words`;
      const g = await drawnBoxes(host, { word: "#projector .r-word", head: "#projector .r-wallhead", logo: "=#projector .logo-small", screen: "=#projector", button: "#hostbar .host-bar" });
      assert.equal(g.word.length, unique, `${where}: every word shows (no "+ more" needed)`);
      assert.equal(await host.locator("#projector .r-more").count(), 0, where);
      assert.deepEqual(await host.locator("#projector .r-word > .tiles").allTextContents(), alphabetical(seen), `${where}: alphabetical, once each`);
      assert.equal((await host.locator("#projector .r-count").textContent()).trim(), `${unique} words`, where);
      assert.deepEqual([
        ...outside("word", g.word, g.screen[0]), ...withinProblems("word", g.word),
        ...boxProblems(g, [["word", "head"], ["word", "logo"], ["logo", "head"], ["word", "button"], ["head", "button"]]),
      ], [], where);
      const tile = await host.evaluate(() => document.querySelector("#projector .r-word:not(.hl) .tile")!.getBoundingClientRect().height);
      assert.ok(tile >= 18, `${where}: tiles are ${tile.toFixed(1)} px tall`);
      await closeContexts();
    }
  });

  test("Show words moves the projector, the overlay, the host bar and a second control window together", async () => {
    // The second window and the overlay open during the game, so Show words is clicked
    // well inside the 10 s before the wall comes by itself.
    let ctl: any, overlay: any;
    const { host } = await everyoneGame(["Ann", "Ben", "Cat"], {
      duringGame: async (host, code) => { ctl = await controlWindow(code); overlay = await openOverlay(host); },
    });
    await host.locator("#projector .step-awards").waitFor({ timeout: 3000 });
    const bar = host.locator("#hostbar");
    for (const panel of [ctl, overlay, bar]) await panel.locator('button[data-cmd="showWords"]').waitFor({ state: "attached", timeout: WAIT });
    await ctl.click('button[data-cmd="showWords"]');
    await host.locator("#projector .step-words").waitFor({ timeout: 3000 });
    // Nothing is ever greyed out: Show words is left out once the wall shows.
    for (const panel of [ctl, overlay, bar]) await panel.locator('button[data-cmd="showWords"]').waitFor({ state: "detached", timeout: 3000 });
    assert.equal(await ctl.locator("#panel button[disabled]").count(), 0, "no greyed-out button in the control window");
    assert.equal(await host.locator("#projector .step-awards").count(), 0);
  });

  test("Copy words puts the wall's words on the clipboard", async () => {
    const { host, code, seen } = await everyoneGame(["Ann", "Ben", "Cat"]);
    const ctl = await controlWindow(code, undefined, ["clipboard-read", "clipboard-write"]);
    await command(host, code, "showWords");
    await host.locator("#projector .step-words .r-word").first().waitFor({ timeout: WAIT });
    const wall = await host.locator("#projector .r-word > .tiles").allTextContents();
    await ctl.click("[data-copy-words]");
    await ctl.locator("[data-copy-words]", { hasText: "Copied" }).waitFor({ timeout: WAIT });
    const text = await ctl.evaluate(() => navigator.clipboard.readText());
    assert.equal(text, alphabetical(seen).join("\n"));
    assert.equal(text, wall.join("\n"), "the same words as the wall");
    assert.equal(await ctl.locator("[data-copy-fallback]").isHidden(), true, "no fallback box when the copy works");
  });

  test("the projector's bar copies the same words as the control panel, keeps its width, and shows a box when the clipboard refuses (wordfire.no batch)", async () => {
    const { host, code } = await everyoneGame(["Ann", "Ben", "Cat"]);
    await host.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: server.url });
    const ctl = await controlWindow(code, undefined, ["clipboard-read", "clipboard-write"]);
    await command(host, code, "showWords");
    await host.locator("#projector .step-words .r-word").first().waitFor({ timeout: WAIT });
    const bar = await showBar(host);
    const before = (await bar.locator("[data-copy-words]").boundingBox()).width;
    await bar.locator("[data-copy-words]").click();
    const copied = host.locator("#hostbar [data-copy-words]", { hasText: "Copied" });
    await copied.waitFor({ timeout: WAIT });
    assert.ok(Math.abs((await copied.boundingBox()).width - before) < 0.5, "Copied has Copy words' width");
    const fromBar = await host.evaluate(() => navigator.clipboard.readText());
    await ctl.click("[data-copy-words]");
    await ctl.locator("[data-copy-words]", { hasText: "Copied" }).waitFor({ timeout: WAIT });
    assert.equal(fromBar, await ctl.evaluate(() => navigator.clipboard.readText()), "the bar copies what the control panel copies");
    await host.locator("#hostbar [data-copy-words]", { hasText: "Copy words" }).waitFor({ state: "attached", timeout: 4000 });
    // The clipboard refuses: the words in a box under the bar, and nothing on the wall moves.
    await host.evaluate('Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) }, configurable: true })');
    const wall = await host.locator("#projector .r-wall").boundingBox();
    await (await showBar(host)).locator("[data-copy-words]").click();
    const box = host.locator("#hostbar [data-bar-copy-fallback]");
    await box.waitFor({ timeout: WAIT });
    assert.equal(await box.inputValue(), fromBar);
    assert.deepEqual(await host.locator("#projector .r-wall").boundingBox(), wall, "the wall stays put");
    await host.mouse.click(4, 1076);
    await box.waitFor({ state: "detached", timeout: 3000 });
  });

  test("a click on a wall word shows it big: it fits, survives a redraw, keeps the bar away, and Esc closes it before the overlay (wordfire.no batch)", async () => {
    const { host, code } = await everyoneGame(["Ann", "Ben", "Cat"]);
    await command(host, code, "showWords");
    const first = host.locator("#projector .step-words .r-word").first();
    await first.waitFor({ timeout: WAIT });
    const word = await first.getAttribute("data-word");
    assert.equal(await first.evaluate((e: Element) => getComputedStyle(e).cursor), "pointer", "a hand over a word");
    await first.click();
    const big = host.locator("#bigword [data-big-word]");
    await big.waitFor({ timeout: 3000 });
    assert.equal((await big.locator(".big-tiles .tiles").textContent()).trim(), word);
    assert.equal((await big.locator(".big-back").textContent()).trim(), "Click or press Esc to go back");
    const row = await big.locator(".big-tiles").boundingBox();
    assert.ok(row.width <= 1920 * 0.86 + 1 && row.height <= 1080 * 0.34 + 1, `fits: ${row.width} × ${row.height}`);
    assert.ok(row.height >= 100, `big: ${row.height} px tall`);
    // A new view redraws the projector: the big word stays.
    await command(host, code, "lock");
    await host.waitForTimeout(400);
    assert.equal(await big.count(), 1, "a redraw keeps it");
    // The mouse moves: the bar stays hidden, so it never sits on the word.
    await host.mouse.move(600, 500);
    await host.mouse.move(640, 520);
    await host.waitForTimeout(400);
    assert.equal(await host.locator("#hostbar .host-bar:not(.hidden)").count(), 0, "no bar over the big word");
    // A click anywhere closes it, and the bar comes back with the mouse.
    await host.mouse.click(100, 100);
    await big.waitFor({ state: "detached", timeout: 3000 });
    await showBar(host);
    // With the ⚙ overlay open, Esc closes the big word first, then the overlay.
    const overlay = await openOverlay(host);
    await host.locator("#projector .step-words .r-word").first().click();
    await big.waitFor({ timeout: 3000 });
    await host.keyboard.press("Escape");
    await big.waitFor({ state: "detached", timeout: 3000 });
    assert.equal(await overlay.isHidden(), false, "the overlay stays open");
    await host.keyboard.press("Escape");
    await overlay.waitFor({ state: "hidden", timeout: 3000 });
    // Play again (from any window) closes it.
    await host.locator("#projector .step-words .r-word").first().click();
    await big.waitFor({ timeout: 3000 });
    await command(host, code, "playAgain");
    await big.waitFor({ state: "detached", timeout: WAIT });
    assert.equal(await host.locator("#bigword").isHidden(), true);
  });

  test("a room locked during a game can be unlocked from the control panel's results (wordfire.no batch)", async () => {
    const { code } = await everyoneGame(["Ann", "Ben", "Cat"], { duringGame: (host, code) => command(host, code, "lock") });
    const ctl = await controlWindow(code);
    await ctl.locator('#panel button[data-cmd="unlock"]', { hasText: "Unlock room" }).click();
    await ctl.locator('#panel button[data-cmd="lock"]', { hasText: "Lock room" }).waitFor({ timeout: WAIT });
  });

  test("a refreshed projector keeps the words step", async () => {
    const { host, code } = await everyoneGame(["Ann", "Ben", "Cat"]);
    await command(host, code, "showWords");
    await host.locator("#projector .step-words").waitFor({ timeout: WAIT });
    await host.reload();
    await host.locator("#projector .step-words .r-word").first().waitFor({ timeout: WAIT });
    await host.waitForTimeout(500);
    assert.equal(await host.locator("#projector .step-awards").count(), 0, "never the awards again");
  });

  test("the wall comes by itself about 10 s after the results appear", async () => {
    const { host } = await everyoneGame(["Ann", "Ben", "Cat"]);
    const shown = Date.now();
    await host.locator("#projector .step-awards").waitFor({ timeout: WAIT });
    await host.locator("#projector .step-words").waitFor({ timeout: 14_000 });
    const after = Date.now() - shown;
    assert.ok(after >= 9_000 && after <= 13_000, `after ${after} ms`);
  });

  // ---- the finale: the top three and the fuse (batch 8) ----

  /**
   * In the page: counts every sound node made (each note is an oscillator, the fizz and the bang a
   * noise source) with its time in window.__sounds, and the AudioContexts made in window.__ctxs; and
   * records when the projector's results first appear (window.__resultsAt) and their class then
   * (window.__firstResults). A string, so it runs as written (no helper names) and as an init script.
   */
  const WATCH_PAGE = `(() => {
    const w = window;
    if (w.__sounds) return;
    w.__sounds = [];
    w.__ctxs = 0;
    const proto = (w.BaseAudioContext || w.AudioContext).prototype;
    for (const m of ["createOscillator", "createBufferSource"]) {
      const orig = proto[m];
      proto[m] = function (...a) { w.__sounds.push(performance.now()); return orig.apply(this, a); };
    }
    const Orig = w.AudioContext;
    w.AudioContext = class extends Orig { constructor(...a) { super(...a); w.__ctxs++; } };
    const look = () => {
      const el = document.querySelector("#projector main.p-results");
      if (el && w.__resultsAt === undefined) { w.__resultsAt = performance.now(); w.__firstResults = el.className; }
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true });
  })()`;
  /** The same, from the page's start, and with the sound unlocked (as a click would) before the first view. */
  const WATCH_FROM_LOAD = `${WATCH_PAGE}; document.addEventListener("DOMContentLoaded", () => document.dispatchEvent(new Event("pointerdown")));`;

  /** Sound nodes made since the results first appeared (less a margin: the same draw makes them just before). */
  const soundsSinceResults = (page: any) =>
    page.evaluate(() => { const w = window as any; return w.__sounds.filter((t: number) => t >= w.__resultsAt - 200).length; });
  /** Ms since the projector's results first appeared. */
  const sinceResults = (page: any): Promise<number> => page.evaluate(() => performance.now() - (window as any).__resultsAt);
  /** Waits until `ms` after the projector's results first appeared. */
  const atResults = async (page: any, ms: number) => {
    const left = ms - (await sinceResults(page));
    if (left > 0) await page.waitForTimeout(left);
  };

  /**
   * Classic with 4 over the API and 1 heart: Ann answers on each of her turns, the others only on
   * their first, so the bomb then puts them out one by one and Ann wins. The projector's page is watched (WATCH_PAGE).
   * `beforeEnd` runs as soon as the server's results come (during the projector's hold).
   * Returns once the projector shows the results, with the places by name from Ann's view.
   */
  async function finaleGame(beforeEnd: ((host: any, code: string) => Promise<void>) | null = null) {
    const { host, code } = await hostRoom();
    const names = ["Ann", "Ben", "Cat", "Dan"];
    const bots: Awaited<ReturnType<typeof wsPlayer>>[] = [];
    for (const name of names) bots.push(await wsPlayer(code, name));
    await host.locator(".seat").nth(3).waitFor({ timeout: WAIT });
    await host.setViewportSize({ width: 1920, height: 1080 });
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 1, maxLives: 1, promptTypes: ["contains"], band: "easy" });
    await host.evaluate(WATCH_PAGE);
    await startGame(host); // a click: the sound is unlocked
    // Everyone answers their first turn (so there are words, and award cards); after that only Ann.
    const ann = bots[0];
    const used = new Set<string>();
    const wasOn = bots.map(() => false);
    const turns = bots.map(() => 0);
    const deadline = Date.now() + 90_000;
    while (ann.view()?.phase !== "results") {
      assert.ok(Date.now() < deadline, "the game didn't end");
      for (const [i, b] of bots.entries()) {
        const v = b.view();
        const on = Boolean(v?.phase === "playing" && v.me?.isOn === true && v.prompt);
        if (on && !wasOn[i] && (i === 0 || turns[i] === 0)) {
          const { found: w } = await promptWith(host, code, () => b.view().prompt as Prompt, (p) => {
            const t = p.text.toLowerCase();
            return KNOWN.find((x) => /^[a-z]+$/.test(x) && x.length >= 4 && x.length <= 9 && x.includes(t) && !used.has(x));
          }, "a new word of 4 to 9 letters");
          used.add(w);
          b.send({ t: "submit", word: w });
        }
        if (on && !wasOn[i]) turns[i]++;
        wasOn[i] = on;
      }
      await host.waitForTimeout(25);
    }
    if (beforeEnd) await beforeEnd(host, code);
    await host.locator("#projector main.p-results").waitFor({ timeout: WAIT });
    const r = ann.view().results;
    const nick = (id: string) => ann.view().players.find((p: any) => p.id === id)?.nickname;
    const places = (r.places as { id: string; place: number }[]).map((p) => ({ place: p.place, name: nick(p.id) }));
    return { host, code, bots, places };
  }

  test("finale: the top three on the projector, the cards after the lap, and the wall about 20 s after the results", async () => {
    const { host, places } = await finaleGame();
    // Ann first; the last one out second, the one before third (the seat order decides who that is).
    assert.deepEqual(places.map((p) => p.place), [1, 2, 3]);
    assert.equal(places[0].name, "Ann");
    assert.equal(new Set(places.map((p) => p.name)).size, 3);
    assert.match(await host.evaluate(() => (window as any).__firstResults), /\bstep-awards\b.*\bhas-finale\b/, "the results first arrive on the awards step, with the finale");
    const f = host.locator("#projector .p-results.has-finale .p-finale .circle.finale");
    assert.equal(await f.locator(":scope > .seat").count(), 4);
    assert.equal(await f.locator(":scope > .seat.hi").count(), 3, "the top three light up");
    assert.equal(await f.locator(":scope > .seat.dim").count(), 1, "the others dim");
    assert.equal(await f.locator("svg.fuse").count(), 1, "the fuse");
    assert.equal(await f.locator("svg.fuse-top .flame").count(), 1, "its flame");
    for (const p of places) {
      assert.deepEqual(await f.locator(`.gname[data-place="${p.place}"] .tiles`).allTextContents(), [p.name], `place ${p.place}`);
      assert.equal((await f.locator(`.seat.hi[data-place="${p.place}"] .tiles.place`).textContent()).trim(), String(p.place));
    }
    assert.equal(await f.locator(".gname").count(), 3);
    assert.equal(await host.locator("#projector .p-results > h1, #projector .p-podium, #projector .p-winner").count(), 0, "no Game over, podium or trophy");
    // The fizz, the chimes and the winner's tune are made as the results appear.
    assert.ok((await soundsSinceResults(host)) >= 5, "the finale's sounds");
    // After the lap and the walk the cards are in, fully shown.
    await atResults(host, FINALE_END_MS + 300);
    const opacities = await host.locator("#projector .has-finale > .r-awards .r-card").evaluateAll((els: Element[]) => els.map((e) => getComputedStyle(e).opacity));
    assert.ok(opacities.length >= 1 && opacities.every((o: string) => o === "1"), `cards: ${opacities}`);
    assert.ok(await f.locator('.gname[data-place="1"]').isVisible(), "the winner stays");
    // The wall comes by itself, about 20 s after the results appear (21.5 s after the last explosion).
    await host.locator("#projector .step-words").waitFor({ timeout: 15_000 });
    const after = await sinceResults(host);
    assert.ok(after >= 19_000 && after <= 22_500, `the wall after ${Math.round(after)} ms`);
  });

  test("Show words in the middle of the lap gives the wall at once", async () => {
    const { host, code } = await finaleGame();
    await atResults(host, 2000);
    await command(host, code, "showWords");
    await host.locator("#projector .step-words .r-word").first().waitFor({ timeout: 1500 });
    assert.ok((await sinceResults(host)) < 3500, "at once");
    assert.equal(await host.locator("#projector .p-finale, #projector .step-awards").count(), 0, "the finale is gone");
  });

  test("Show words during the last explosion's hold: the wall, with none of the finale's sound", async () => {
    const { host } = await finaleGame((host, code) => command(host, code, "showWords"));
    assert.match(await host.evaluate(() => (window as any).__firstResults), /\bstep-words\b/, "straight to the wall");
    await host.locator("#projector .step-words .r-wallhead").waitFor({ timeout: WAIT });
    await host.waitForTimeout(1000);
    assert.equal(await soundsSinceResults(host), 0, "no fizz, chimes or tune over the wall");
  });

  test("a projector reload during the results shows the end picture and cards, and plays nothing again", async () => {
    const { host } = await finaleGame();
    await atResults(host, 2500);
    await host.context().addInitScript({ content: WATCH_FROM_LOAD });
    await host.reload();
    await host.locator("#projector .p-results.has-finale").waitFor({ timeout: WAIT });
    await host.waitForTimeout(300);
    assert.ok(await host.evaluate(() => (window as any).__ctxs) >= 1, "the sound was unlocked before the first view");
    // The end picture: every moment long over, the cards in at once.
    const delays = await host.locator("#projector .has-finale > .r-awards .r-card").evaluateAll((els: Element[]) => els.map((e) => parseFloat((e as HTMLElement).style.animationDelay)));
    assert.ok(delays.length >= 1 && delays.every((d: number) => d <= -FINALE_END_MS), `card delays ${delays}`);
    const opacities = await host.locator("#projector .has-finale > .r-awards .r-card").evaluateAll((els: Element[]) => els.map((e) => getComputedStyle(e).opacity));
    assert.ok(opacities.every((o: string) => o === "1"), `cards: ${opacities}`);
    assert.ok(await host.locator('#projector .p-finale .gname[data-place="1"]').isVisible(), "the winner in the middle");
    assert.equal(await host.locator('#projector .p-finale .gname').count(), 3);
    assert.deepEqual(await runningAnimations(host), [], "nothing plays");
    await host.waitForTimeout(1500);
    assert.deepEqual(await host.evaluate(() => (window as any).__sounds.length), 0, "no sound again");
    assert.equal(await host.locator("#projector .step-awards").count(), 1, "still the awards");
  });

  test("30 students: two rings, the finale on the projector and a laptop, nothing on top of anything, no console errors", async () => {
    const { host } = await everyoneGame(CLASS_30.slice(0, 29), { topThree: true, laptop: CLASS_30[29] });
    const student = contexts[contexts.length - 1].pages()[0];
    await student.locator("main.results .r-finale").waitFor({ timeout: WAIT });
    for (const [p, root] of [[host, "#projector .p-finale"], [student, "main.results .r-finale"]] as const) {
      const c = p.locator(`${root} .circle.finale`);
      assert.equal(await c.locator(":scope > .seat").count(), 30, root);
      const inner = await c.locator(":scope > .seat.ring-1").count();
      assert.ok(inner > 0 && inner < 30, `${root}: two rings (${inner} on one)`);
      assert.equal(await c.locator(":scope > .seat.hi").count(), 3, root);
      for (const [place, name] of [[1, CLASS_30[0]], [2, CLASS_30[1]], [3, CLASS_30[2]]] as const) {
        assert.deepEqual(await c.locator(`.gname[data-place="${place}"] .tiles`).allTextContents(), [name.replace(/ /g, "")], `${root}: place ${place}`);
      }
    }
    assert.equal(await student.locator("main.results .r-finale .seat.me").count(), 1, "the student's own seat");
    await host.waitForTimeout(FINALE_END_MS + 500);
    // At the end: the top three and the cards on the projector, each clear of the others and the logo.
    const g = await drawnBoxes(host, {
      logo: "=#projector .logo-small", name: "#projector .p-finale .gname", top: "#projector .p-finale .seat.hi", card: "#projector .r-card", screen: "=#projector",
    });
    assert.equal(g.name.length, 3);
    assert.deepEqual([
      ...withinProblems("name", g.name), ...withinProblems("top", g.top), ...withinProblems("card", g.card),
      ...boxProblems(g, [["name", "top"], ["name", "card"], ["top", "card"], ["logo", "name"], ["logo", "top"], ["logo", "card"]]),
      ...outside("name", g.name, g.screen[0]), ...outside("card", g.card, g.screen[0]),
    ], []);
  });

  test("the finale's top three land at the same height with one ring and two, near the cards, at 1920×1080 and 1366×641", async () => {
    /** Where the top three end up, as fractions of the screen's height. */
    const landing = async (host: any) => host.evaluate(() => {
      const scr = document.querySelector("#projector")!.getBoundingClientRect();
      const win = document.querySelector('#projector .p-finale .gname[data-place="1"]')!.getBoundingClientRect();
      const group = [...document.querySelectorAll("#projector .p-finale .seat.hi, #projector .p-finale .gname")].map((e) => e.getBoundingClientRect());
      const cards = document.querySelector("#projector .r-awards")!.getBoundingClientRect();
      const h = scr.height;
      return { winner: (win.top + win.height / 2 - scr.top) / h, top: (Math.min(...group.map((b) => b.top)) - scr.top) / h, gap: (cards.top - Math.max(...group.map((b) => b.bottom))) / h };
    });
    const got: Record<string, { winner: number; top: number; gap: number }> = {};
    for (const n of [15, 30]) {
      const { host } = await everyoneGame(CLASS_30.slice(0, n), { topThree: true });
      await host.locator("#projector .has-finale > .r-awards").waitFor({ timeout: WAIT });
      await host.waitForTimeout(FINALE_END_MS + 500);
      for (const [w, h] of [[1920, 1080], [1366, 641]]) {
        await host.setViewportSize({ width: w, height: h });
        await host.waitForTimeout(300);
        got[`${n}@${w}`] = await landing(host);
      }
      await closeContexts();
    }
    for (const w of [1920, 1366]) {
      const one = got[`15@${w}`];
      const two = got[`30@${w}`];
      assert.ok(Math.abs(one.winner - two.winner) <= 0.02, `${w}: the winner at ${one.winner.toFixed(3)} (one ring) and ${two.winner.toFixed(3)} (two)`);
      for (const [k, g] of [["one ring", one], ["two rings", two]] as const) {
        assert.ok(g.gap >= 0 && g.gap <= 0.14, `${w}, ${k}: ${(g.gap * 100).toFixed(1)}% of the screen between the top three and the cards`);
        assert.ok(g.top >= 0.08, `${w}, ${k}: the top three start ${(g.top * 100).toFixed(1)}% down, clear of the logo`);
      }
    }
  });

  test("each laptop shows its own Your game numbers", async () => {
    const { host, code } = await hostRoom();
    const bot = await wsPlayer(code, "Ann");
    const cat = await joinPlayer(code, "Cat", LAPTOP_VIEWPORT);
    const dan = await joinPlayer(code, "Dan", LAPTOP_VIEWPORT);
    const laptops = new Map([["Cat", cat], ["Dan", dan]]);
    await host.locator(".seat").nth(2).waitFor({ timeout: WAIT });
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"], band: "easy", silentAnswers: true });
    await startGame(host);
    const used = new Set<string>();
    const mine = new Map<string, { turn: string[]; silent: string[] }>([["Cat", { turn: [], silent: [] }], ["Dan", { turn: [], silent: [] }]]);
    /**
     * New words for the prompt: one of 11 to 16 letters for each silent answer (the silent words are
     * the longest), then one of 4 to 7 for the turn; undefined when it hasn't them all (then Skip
     * deals another prompt). Changes nothing.
     */
    const wordsFor = (p: Prompt, silentCount: number) => {
      const t = p.text.toLowerCase();
      const fresh = (min: number, max: number) => KNOWN.filter((x) => x.includes(t) && !used.has(x) && x.length >= min && x.length <= max);
      const silent = fresh(11, 16).slice(0, silentCount);
      const turn = fresh(4, 7)[0];
      return silent.length === silentCount && turn ? { silent, turn } : undefined;
    };
    // Six turns. Before each, a waiting laptop student answers silently: Cat on every turn, Dan once.
    for (let k = 0; k < 6; k++) {
      // Who is on, from the projector (it drew the last word and the new turn in one view).
      const onName = ((await host.locator("#projector .seat.on .name").allTextContents())[0] ?? "").trim();
      const ready = onName === "Ann" || (onName && (await laptops.get(onName)!.locator("main.turn-on").count()) > 0);
      if (!ready) {
        await host.waitForTimeout(50);
        k--;
        continue;
      }
      const silentNames = [...laptops.keys()].filter((name) => name !== onName && !(name === "Dan" && mine.get("Dan")!.silent.length > 0));
      const { found: words } = await promptWith(host, code, () => projectorPrompt(host), (p) => wordsFor(p, silentNames.length), `${silentNames.length} words of 11 to 16 letters and one of 4 to 7`);
      for (const w of [...words.silent, words.turn]) used.add(w);
      for (const [j, name] of silentNames.entries()) {
        const page = laptops.get(name)!;
        const w = words.silent[j];
        const score = (await page.locator(".corner .score").textContent()).trim();
        await page.fill("#word", w);
        await page.press("#word", "Enter");
        // Accepted: the private score goes up (the word shows nowhere else).
        await page.locator(".corner .score", { hasNotText: new RegExp(`^${score}$`) }).waitFor({ timeout: WAIT });
        mine.get(name)!.silent.push(w);
      }
      const word = words.turn;
      if (onName === "Ann") bot.send({ t: "submit", word });
      else {
        const page = laptops.get(onName)!;
        await page.fill("#word", word);
        await page.press("#word", "Enter");
        mine.get(onName)!.turn.push(word);
      }
      await host.locator(".seat .last-word", { hasText: new RegExp(`^${word}$`) }).waitFor({ timeout: WAIT });
    }
    await command(host, code, "end");
    for (const [name, page] of laptops) {
      const m = mine.get(name)!;
      const card = page.locator("main.results .your-game");
      await card.waitFor({ timeout: WAIT });
      const total = m.turn.length + m.silent.length;
      const stats = await card.locator(".yg-stat").evaluateAll((els: Element[]) => els.map((e: Element) => [e.querySelector("b")!.textContent, e.querySelector("span")!.textContent]));
      assert.deepEqual(stats, [[String(total), "words played"], [String(m.turn.length), "on your turns"], [String(m.silent.length), "silently"]], name);
      const longest = [...m.turn, ...m.silent].reduce((a, w) => (w.length > a.length ? w : a), "");
      assert.equal(await card.locator(".yg-row", { hasText: "Your longest" }).locator(".tiles").textContent(), longest, name);
      // A long word (up to 16 letters) stays one row of tiles, inside the card.
      const rows = await tileRows(page, "main.results .your-game .yg-v .tiles");
      assert.ok(rows.length >= 1 && rows.every((r) => r === 1), `${name}: ${longest} on ${rows} rows`);
      const spill = await page.evaluate(() => {
        const c = document.querySelector("main.results .your-game")!.getBoundingClientRect();
        return [...document.querySelectorAll("main.results .your-game .tile")].some((t) => t.getBoundingClientRect().right > c.right + 0.5);
      });
      assert.equal(spill, false, `${name}: the tiles stay inside the card`);
      // Never the other student's silent words, and no score.
      const other = mine.get(name === "Cat" ? "Dan" : "Cat")!;
      const shownWords = await page.locator("main.results .tiles").allTextContents();
      for (const w of other.silent) assert.ok(!shownWords.includes(w), `${name}'s laptop shows ${w}`);
      assert.ok(shownWords.every((w: string) => [...m.turn, ...m.silent].includes(w) || w === "Ann"), `${name}'s laptop shows only their own words: ${shownWords}`);
      assert.doesNotMatch((await page.locator("main.results").textContent()) ?? "", /score/i, name);
    }
    // And the projector never shows a silent word.
    const onProjector = await host.locator("#projector .tiles").allTextContents();
    for (const m of mine.values()) for (const w of m.silent) assert.ok(!onProjector.includes(w), `the projector shows ${w}`);
  });

  test("the projector never shows a count per student, on either step", async () => {
    const { host, code } = await everyoneGame(["Ann", "Ben", "Cat", "Dan"], { ghostGame: true });
    await host.locator('#projector .r-card[data-kind="bestGhost"]').waitFor({ timeout: WAIT });
    await host.waitForTimeout(2500);
    /** The projector's text with its one allowed number taken out: the wall's "N words". */
    const digits = async () => {
      const text = await host.evaluate(() => {
        const main = document.querySelector("#projector main.p-results")!;
        const parts = [...main.querySelectorAll("*")].filter((el) => !el.closest(".r-count, .tiles.place")).flatMap((el) =>
          [...el.childNodes].filter((c) => c.nodeType === Node.TEXT_NODE).map((c) => c.textContent ?? ""));
        return parts.join(" ");
      });
      return text.match(/\d+/g) ?? [];
    };
    assert.deepEqual(await digits(), [], "the awards");
    // The places' own tiles are the only other numbers: 1, 2 and 3, one tile each, never a score.
    const placeTiles = await host.locator("#projector .p-finale .seat .tiles.place").allTextContents();
    assert.ok(placeTiles.length > 0 && placeTiles.every((t: string) => /^[123]$/.test(t.trim())), `place tiles: ${placeTiles}`);
    assert.doesNotMatch(await host.locator("#projector").innerHTML(), /score|points/i);
    await command(host, code, "showWords");
    await host.locator("#projector .step-words .r-word").first().waitFor({ timeout: WAIT });
    assert.deepEqual(await digits(), [], "the wall");
    assert.match((await host.locator("#projector .r-count").textContent()).trim(), /^\d+ words?$/);
  });

  test("the example words under the bomb overlap no seat and never cover the prompt, with 15 players", async () => {
    const { host, student } = await spotlightRoom("champ", SPOT_NAMES, { turnTime: 5 });
    // The player on doesn't answer: the bomb goes off and the example words show under the bomb.
    for (const p of [host, student]) await p.locator(".circle > .spot-examples").waitFor({ timeout: WAIT });
    await host.waitForTimeout(1000); // a lost heart's crack and the arrow's swing are over
    for (const [p, root] of [[host, "#projector"], [student, "main"]] as const) {
      const l = await spotlightLayout(p, root);
      const ex = await drawnBoxes(p, { ex: `${root} .circle > .spot-examples`, prompt: `${root} .p-prompt`, ask: `${root} .p-ask` });
      assert.equal(ex.ex.length, 1, `${root}: the example words show`);
      const e = ex.ex[0];
      const out: string[] = [];
      for (const seat of l.parts) for (const b of seat.boxes) if (overlaps(e, b)) out.push(`the examples overlap ${seat.name} ${by(e, b)}`);
      for (const b of [...ex.prompt, ...ex.ask, l.bomb]) if (overlaps(e, b)) out.push(`the examples overlap the bomb or its prompt ${by(e, b)}`);
      if (l.arrow && overlaps(e, l.arrow)) out.push(`the examples overlap the arrow ${by(e, l.arrow)}`);
      assert.deepEqual(out, [], root);
    }
  });

  test("with 15 students, a silent answer sparks that seat on the projector and on another laptop, and the word appears nowhere", async () => {
    const { host, code } = await hostRoom();
    const bots: Awaited<ReturnType<typeof wsPlayer>>[] = [];
    for (const name of SPOT_NAMES.slice(0, -1)) bots.push(await wsPlayer(code, name));
    const student = await joinPlayer(code, SPOT_NAMES.at(-1)!, LAPTOP_VIEWPORT);
    await host.locator(".seat").nth(SPOT_NAMES.length - 1).waitFor({ timeout: WAIT });
    await host.setViewportSize({ width: 1920, height: 1080 });
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"], silentAnswers: true });
    await startGame(host);
    await host.waitForTimeout(800); // every laptop has had its first view: a spark never starts from that
    const prompt = await projectorPrompt(host);
    const t = prompt.text.toLowerCase();
    const word = KNOWN.filter((x) => x.includes(t) && x.length >= 9).sort((a, b) => b.length - a.length)[0];
    assert.ok(word, `no long word for ${t}`);
    const waiting = bots.find((b) => b.view()?.phase === "playing" && b.view()?.me?.isOn === false)!;
    assert.ok(waiting, "a waiting student");
    const name = waiting.view().me.nickname as string;
    // Both screens watch for the spark on that seat while the answer goes in.
    const sparked = [host, student].map((page) =>
      page.locator(".circle .seat:has(> .spark)", { has: page.locator(".name", { hasText: new RegExp(`^${name}$`) }) }).waitFor({ state: "attached", timeout: WAIT }));
    waiting.send({ t: "submit", word });
    await Promise.all(sparked);
    for (const page of [host, student]) {
      const html = await page.locator(".circle").innerHTML();
      assert.equal((html.match(/class="spark"/g) ?? []).length, 1, "one spark, on that seat");
      assert.ok(!/class="spark ghost"/.test(html), "a silent answer is not a ghost's");
      const text = (await page.locator("body").textContent()) ?? "";
      const tiles = await page.locator(".tiles").allTextContents();
      assert.ok(!text.includes(word) && !tiles.includes(word), `the word shows on ${page === host ? "the projector" : "the laptop"}`);
    }
    for (const b of bots) if (b !== waiting) assert.ok(!JSON.stringify(b.view()).includes(`"${word}"`), "the word is in another student's view");
    // It runs its 0.7 s in CSS and ends invisible by itself: the page does not redraw for it, so it can stay in the page.
    for (const page of [host, student]) {
      await page.waitForFunction(() => { const r = document.querySelector(".circle .seat > .spark .ring"); return !r || getComputedStyle(r).opacity === "0"; }, null, { timeout: WAIT });
    }
  });

  // ---- Batch 9: the host screen ----

  test("Remember me: a second visit needs no passcode; Forget this computer asks again; a key from another passcode is refused", async () => {
    // The first visit: the passcode, and Remember me (off until ticked).
    const first = await newPage("/host");
    assert.equal(await first.locator("#card-link").isVisible(), true, "a computer that isn't remembered sees the host link card");
    assert.equal(await first.locator("#signin-first").isHidden(), true);
    await first.click("#havepass");
    assert.equal(await first.locator("#signin-first").isVisible(), true);
    assert.equal(await first.locator("#signin-back").isHidden(), true);
    assert.equal(await first.locator("#remember").isChecked(), false, "Remember me is off by default");
    await first.fill("#passcode", PASSCODE);
    await first.check("#remember");
    await first.click("#createbtn");
    await first.locator(".p-code").waitFor({ timeout: WAIT });
    const stored: Record<string, string> = await first.evaluate(() => ({ ...localStorage }));
    const key = stored["wordfire.hostKey"];
    assert.ok(typeof key === "string" && key.length > 0, "the host key is kept");
    assert.ok(!Object.values(stored).some((v) => v.includes(PASSCODE)), "the passcode is never stored");
    assert.ok(!(await first.content()).includes(key), "the key is never on the page");

    // A second visit in the same browser: Welcome back, and Create a room needs no passcode.
    const back = await newTab(first, "/host");
    await pastBackCard(back); // the first room still runs
    await back.locator("#signin-back").waitFor({ timeout: WAIT });
    assert.equal(await back.locator("#signin-first").isHidden(), true);
    assert.equal(await back.locator("#forget-link").isVisible(), true);
    assert.equal(await back.locator("#join-link").isHidden(), true);
    // A remembered computer's reconnect form asks for neither the passcode nor Remember me.
    await back.click("#reconnect-link");
    await back.locator("#rejoincode").waitFor({ timeout: WAIT });
    assert.equal(await back.locator("#rejoinpass").isHidden(), true);
    assert.equal(await back.locator("#rejoinremember").isHidden(), true);
    await back.click("#rejoin-back");
    await back.click("#createbtn");
    const code = (await back.locator(".p-code").textContent({ timeout: WAIT })).trim();
    // The control window on the same computer needs only the room code.
    const ctl = await newTab(first, "/control");
    await ctl.locator("#signin-back").waitFor({ timeout: WAIT });
    assert.equal(await ctl.locator("#passcode").isHidden(), true);
    await ctl.fill("#code", code);
    await ctl.click("#controlbtn");
    await ctl.locator("#panel .ctl").waitFor({ timeout: WAIT });

    // Forget this computer: the key is gone and the passcode is asked for again.
    const forget = await newTab(first, "/host");
    await pastBackCard(forget); // the second room still runs
    await forget.click("#forget-link");
    await forget.locator("#card-link").waitFor({ state: "visible", timeout: WAIT });
    assert.equal(await forget.locator("#signin-back").isHidden(), true);
    assert.equal(await forget.evaluate(() => localStorage.getItem("wordfire.hostKey")), null);
    await forget.click("#havepass");
    await forget.locator("#signin-first").waitFor({ timeout: WAIT });
    await forget.click("#createbtn");
    await forget.locator("#createerror", { hasText: "Type the host passcode" }).waitFor({ timeout: WAIT });
    // Reconnect's own Remember me, ticked: the computer is remembered again.
    await forget.click("#reconnect-link");
    await forget.fill("#rejoincode", code);
    await forget.fill("#rejoinpass", PASSCODE);
    await forget.check("#rejoinremember");
    await forget.click("#rejoinbtn");
    await forget.locator(".p-code").waitFor({ timeout: WAIT });
    const again = await forget.evaluate(() => localStorage.getItem("wordfire.hostKey"));
    assert.ok(typeof again === "string" && again.length > 0, "a ticked reconnect remembers the computer");

    // HOST_PASSCODE changed in Netlify: a key made with the old one is refused, and the computer
    // signs in again with the new passcode.
    process.env.HOST_PASSCODE = "another";
    let other: Awaited<ReturnType<typeof startDevServer>>;
    try {
      other = await startDevServer(0);
    } finally {
      delete process.env.HOST_PASSCODE; // the rest of the suite uses "test"
    }
    const ctx = await browser.newContext();
    try {
      const page = await ctx.newPage();
      page.on("pageerror", (e: Error) => pageErrors.push(`other /host: ${e.message}`));
      page.on("console", (m: any) => {
        if (m.type() === "error") pageErrors.push(`other /host: ${m.text()}`);
      });
      await page.goto(other.url + "/host");
      await page.evaluate((k: string) => localStorage.setItem("wordfire.hostKey", k), key);
      await page.reload();
      await page.locator("#signin-back").waitFor({ timeout: WAIT });
      await page.click("#createbtn");
      await page.locator("#linkerror", { hasText: "This computer's host link has stopped working. Ask for the new one." }).waitFor({ timeout: WAIT });
      assert.equal(await page.locator("#card-link").isVisible(), true, "the host link card is back");
      assert.equal(await page.evaluate(() => localStorage.getItem("wordfire.hostKey")), null, "the old key is forgotten");
      await page.click("#havepass");
      assert.equal(await page.locator("#signin-first").isVisible(), true, "the passcode box opens");
      await page.fill("#passcode", "another");
      await page.click("#createbtn");
      await page.locator(".p-code").waitFor({ timeout: WAIT });
    } finally {
      await ctx.close();
      await other.close();
    }
  });

  test("the lobby's bottom line, Copy link in the corner, and the address", async () => {
    const host = await newPage("/host", { width: 1920, height: 1080 });
    await host.evaluate('Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) }, configurable: true })');
    await host.click("#havepass");
    await host.fill("#passcode", PASSCODE);
    await host.click("#createbtn");
    const code = (await host.locator(".p-code").textContent({ timeout: WAIT })).trim();
    for (let i = 0; i < 12; i++) await wsPlayer(code, `Player${i + 1}`);
    await host.locator("#projector .p-count strong", { hasText: "12" }).waitFor({ timeout: WAIT });
    const measure = () => host.evaluate(`(() => {
      const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width, height: b.height, mid: b.top + b.height / 2, visible: b.width > 0 && getComputedStyle(e).visibility !== "hidden" }; };
      const labels = [...document.querySelectorAll("#projector .p-corner.left .p-group-label")].map((e) => e.getBoundingClientRect().top);
      const segs = [...document.querySelectorAll("#projector .p-corner.left .p-seg")].map((e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; });
      const goto = document.querySelector("#projector .p-goto");
      const buttons = [...document.querySelectorAll("#projector .p-corner.right button")].map((e) => e.getBoundingClientRect());
      const range = document.createRange(); range.selectNodeContents(goto); const text = range.getBoundingClientRect();
      const box = document.getElementById("projector").getBoundingClientRect();
      const gotoFits = text.left >= box.left - 0.5 && text.right <= box.right + 0.5;
      return { gotoFits, labels, segs, link: r("#projector [data-copy-link]"), more: r("#projector [data-more]"), count: r("#projector .p-count"),
        gotoSize: parseFloat(getComputedStyle(goto).fontSize), gotoHeight: goto.getBoundingClientRect().height,
        logo: r("#projector .p-lobby .logo-large"), overflow: buttons.some((b) => b.right > innerWidth + 0.5 || b.left < -0.5) };
    })()`) as Promise<any>;
    for (const size of [{ width: 1920, height: 1080 }, { width: 1366, height: 641 }]) {
      await host.setViewportSize(size);
      await host.waitForTimeout(300);
      const m = await measure();
      const tag = `${size.width}x${size.height}`;
      assert.equal(m.labels.length, 2, tag);
      assert.ok(Math.abs(m.labels[0] - m.labels[1]) < 1, `${tag}: Mode and Setup on one line ${m.labels}`);
      assert.ok(Math.abs(m.more.mid - m.segs[0]) < 2, `${tag}: the right buttons line up with Mode and Setup (${m.more.mid} vs ${m.segs[0]})`);
      assert.ok(Math.abs(m.link.mid - m.more.mid) < 1 && m.link.left > m.count.right && m.link.right < m.more.left, `${tag}: Copy link between the count and More settings`);
      assert.ok(m.gotoHeight < 1.5 * m.gotoSize && m.gotoFits, `${tag}: the address is one line, inside the screen`);
      assert.ok(!m.overflow, `${tag}: no corner button off the screen`);
      if (size.width === 1920) {
        assert.ok(Math.abs(m.gotoSize - 60) <= 1, `the address is about 60px (${m.gotoSize})`);
        assert.ok(Math.abs(m.logo.height - 69) <= 1, `the lobby logo is about 69px (${m.logo.height})`);
      }
      // "Copied" keeps Copy link's width; a refused clipboard shows the box without moving the count.
      await host.click("[data-copy-link]");
      await host.locator("[data-link-fallback]").waitFor({ timeout: WAIT });
      const after = await measure();
      assert.ok(Math.abs(after.count.left - m.count.left) <= 1 && Math.abs(after.count.top - m.count.top) <= 1, `${tag}: the count stays put`);
      assert.ok(Math.abs(after.link.width - m.link.width) <= 0.5, `${tag}: same width after the click`);
      await host.reload();
      await host.locator("#projector .p-count strong", { hasText: "12" }).waitFor({ timeout: WAIT });
      await host.evaluate('Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.resolve() }, configurable: true })');
      await host.click("[data-copy-link]");
      await host.locator("[data-copy-link]", { hasText: "Copied" }).waitFor({ timeout: WAIT });
      const copied = await measure();
      assert.ok(Math.abs(copied.link.width - m.link.width) <= 0.5, `${tag}: Copied is as wide as Copy link (${copied.link.width} vs ${m.link.width})`);
      assert.ok(Math.abs(copied.count.left - m.count.left) <= 0.5, `${tag}: the count doesn't jump`);
      // With the Control panel open, the lobby's Copy link hides (the panel has its own).
      await host.click("#projector [data-more]");
      await host.locator("#overlay .ctl").waitFor({ timeout: WAIT });
      const open = await measure();
      assert.equal(open.link.visible, false, `${tag}: no Copy link with the panel open`);
      assert.ok(!open.overflow, `${tag}: no corner button off the screen with the panel open`);
      assert.ok(open.gotoHeight < 1.5 * open.gotoSize && open.gotoFits, `${tag}: the address is one line, inside the screen, with the panel open`);
      await host.click("#overlayclose");
      await host.evaluate('Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) }, configurable: true })');
    }
  });

  test("a deploy preview's long address wraps onto two lines inside the screen, at the same size", async () => {
    // As long as a preview's address (deploy-preview-24--wordfire.netlify.app, plus the dev server's port);
    // .netlify.app itself is always sent over https by the browser, so a .test name stands in for it.
    const long = "deploy-preview-24--wordfire.netlify.test";
    const origin = server.url.replace("127.0.0.1", long);
    const b = await pw.chromium.launch({ args: [`--host-resolver-rules=MAP ${long} 127.0.0.1`, "--proxy-server=direct://"] });
    try {
      const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
      // A plain-http made-up name isn't a secure page, so crypto.randomUUID is missing there (the real
      // preview is https): a stand-in, for this layout test only.
      await page.addInitScript('if (!crypto.randomUUID) crypto.randomUUID = () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (Math.random() * 16) >> (c / 4)).toString(16));');
      await page.goto(origin + "/host");
      await page.click("#havepass");
      await page.fill("#passcode", PASSCODE);
      await page.click("#createbtn");
      await page.locator(".p-code").waitFor({ timeout: WAIT });
      for (const size of [{ width: 1920, height: 1080 }, { width: 1366, height: 641 }]) {
        await page.setViewportSize(size);
        await page.waitForTimeout(300);
        const m = await page.evaluate(`(() => {
          const goto = document.querySelector("#projector .p-goto");
          const range = document.createRange(); range.selectNodeContents(goto);
          const rects = [...range.getClientRects()];
          const box = document.getElementById("projector").getBoundingClientRect();
          return { text: goto.textContent, size: parseFloat(getComputedStyle(goto).fontSize), cu: parseFloat(getComputedStyle(document.querySelector("#projector .p-lobby")).getPropertyValue("--cu")),
            fits: rects.every((r) => r.left >= box.left - 0.5 && r.right <= box.right + 0.5) };
        })()`) as any;
        assert.ok(m.text.includes(long), m.text);
        assert.ok(m.fits, `${size.width}x${size.height}: the long address stays inside the screen`);
      }
    } finally {
      await b.close();
    }
  });

  test("an emoji grows under a still mouse on the emoji page and stays grown while others join; taken ones and touch don't", async () => {
    const { host, code } = await hostRoom();
    const ann = await joinPlayer(code, "Ann");
    const free = ann.locator('.picker .ring button[data-avatar]:not([disabled])[aria-pressed="false"]').first();
    const num = await free.getAttribute("data-avatar");
    await free.hover();
    await ann.waitForTimeout(250);
    /** The scale of an emoji's picture, by its number. */
    const scaleOf = (n: string | null) => ann.evaluate((n: string) => {
      const a = document.querySelector(`.picker .ring button[data-avatar="${n}"] .avatar`)!;
      const m = new DOMMatrix(getComputedStyle(a).transform);
      return Math.hypot(m.a, m.b);
    }, n);
    assert.ok(Math.abs((await scaleOf(num)) - 1.18) < 0.01, `grown: ${await scaleOf(num)}`);
    // Others join (each join redraws the page): the emoji under the still mouse stays grown.
    await ann.evaluate((n: string) => {
      const w = window as any;
      w.emojiScales = [];
      w.emojiTimer = setInterval(() => {
        const a = document.querySelector(`.picker .ring button[data-avatar="${n}"] .avatar`);
        if (a) w.emojiScales.push(Math.hypot(new DOMMatrix(getComputedStyle(a).transform).a, new DOMMatrix(getComputedStyle(a).transform).b));
      }, 30);
    }, num);
    const others = [];
    for (const name of ["Ben", "Cat", "Dan"]) {
      others.push(await wsPlayer(code, name));
      await ann.waitForTimeout(350);
    }
    const scales: number[] = await ann.evaluate(() => { clearInterval((window as any).emojiTimer); return (window as any).emojiScales; });
    await host.locator("#projector .seat").nth(3).waitFor({ timeout: WAIT });
    assert.ok(scales.length > 20 && scales.every((x) => x > 1.17), `dropped: ${scales.filter((x) => x <= 1.17).length} of ${scales.length}`);
    assert.equal(await ann.locator(`.picker .ring button[data-avatar="${num}"].hot`).count(), 1);
    // A taken emoji doesn't grow; off the ring nothing is hot.
    const taken = await ann.locator(".picker .ring button.taken").first().getAttribute("data-avatar");
    await ann.locator(`.picker .ring button[data-avatar="${taken}"]`).hover({ force: true });
    await ann.waitForTimeout(250);
    assert.ok(Math.abs((await scaleOf(taken)) - 1) < 0.01, "taken: not grown");
    await ann.mouse.move(2, 2);
    await ann.waitForTimeout(250);
    assert.equal(await ann.locator(".picker .ring button.hot").count(), 0, "off the ring: none hot");
    for (const o of others) o.close();
  });

  test("the ⚙ panel slides in from the right (at once with reduced motion), closes at once, and Copy link hides while it is open", async () => {
    const { host, code } = await hostRoom();
    await wsPlayer(code, "Ann");
    await host.locator("#projector .seat").first().waitFor({ timeout: WAIT });
    /** The panel's sideways shift, in px, sampled every frame for 400 ms from the click. */
    const slide = async (): Promise<number[]> => {
      // A string: a named function inside page.evaluate would need tsx's __name helper.
      await host.evaluate(`(() => {
        window.shifts = [];
        const t0 = performance.now();
        function tick() {
          const o = document.getElementById("overlay");
          if (!o.hidden) window.shifts.push(new DOMMatrix(getComputedStyle(o).transform).m41);
          if (performance.now() - t0 < 400) requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
        document.querySelector("#projector [data-more]").click();
      })()`);
      await host.waitForTimeout(500);
      return host.evaluate(() => (window as any).shifts as number[]);
    };
    const shifts = await slide();
    assert.ok(shifts.length > 3 && shifts[0] > 50, `it starts off to the right: ${shifts.slice(0, 4).map((x) => x.toFixed(0))}`);
    assert.equal(shifts[shifts.length - 1], 0, "and ends in place");
    assert.equal(await host.locator("#projector .p-corner-row .p-link").isVisible(), false, "Copy link hidden while the panel is open");
    await host.click("#overlayclose");
    assert.equal(await host.locator("#overlay").isHidden(), true, "closing is at once");
    assert.equal(await host.locator("#projector .p-corner-row .p-link").isVisible(), true, "Copy link back");
    // Reduced motion: no slide.
    await host.emulateMedia({ reducedMotion: "reduce" });
    const still = await slide();
    assert.ok(still.length > 0 && still.every((x) => x === 0), `no slide: ${still.slice(0, 4)}`);
  });

  test("Start is the bomb: disabled at 1 player, Enter on the focused bomb starts a game with 2", async () => {
    const { host, code } = await hostRoom();
    const start = host.locator("#projector [data-start]");
    await wsPlayer(code, "Ann");
    await host.locator("#projector .seat").first().waitFor({ timeout: WAIT });
    assert.equal(await start.getAttribute("aria-label"), "Start game");
    assert.equal(await start.isDisabled(), true, "one player: Start is greyed");
    assert.equal((await host.locator("#projector .p-ask").textContent()).trim(), "NEEDS 1 MORE");
    await start.click({ force: true });
    await host.waitForTimeout(500);
    assert.equal(await host.locator("#projector .p-lobby").count(), 1, "a click does nothing");

    await wsPlayer(code, "Ben");
    await host.locator("#projector [data-start]:not([disabled])").waitFor({ timeout: WAIT });
    assert.equal((await host.locator("#projector .p-ask").textContent()).trim(), "CLICK TO");
    await start.focus();
    await host.keyboard.press("Enter");
    await host.locator("#projector .p-classic").waitFor({ timeout: WAIT });
  });

  test("the Start bomb stays grown and ringed under a still mouse while students join (and keyboard focus grows it too)", async () => {
    const { host, code } = await hostRoom();
    await wsPlayer(code, "Ann");
    await wsPlayer(code, "Ben");
    const start = host.locator("#projector [data-start]:not([disabled])");
    await start.waitFor({ timeout: WAIT });
    // Measured in one step: a redraw between finding the button and measuring it would leave nothing to measure.
    const box = await host.evaluate(() => { const b = document.querySelector("#projector [data-start]")!.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; });
    await host.mouse.move(box.x + box.width / 2, box.y + box.height * 0.3);
    await host.waitForTimeout(400);
    // Every 40 ms for about 3 s while 6 more students join (each join redraws the lobby).
    await host.evaluate(() => {
      const w = window as any;
      w.startScales = [];
      w.startTimer = setInterval(() => {
        const b = document.querySelector("#projector .bomb-start");
        if (!b) return;
        const m = new DOMMatrix(getComputedStyle(b).transform);
        w.startScales.push({ scale: Math.hypot(m.a, m.b), ring: Number(getComputedStyle(b, "::after").opacity) });
      }, 40);
    });
    for (const name of ["Cat", "Dan", "Eli", "Fia", "Gro", "Hal"]) {
      await wsPlayer(code, name);
      await host.waitForTimeout(450);
    }
    const samples: { scale: number; ring: number }[] = await host.evaluate(() => { clearInterval((window as any).startTimer); return (window as any).startScales; });
    assert.equal(await host.locator("#projector .seat").count(), 8, "everyone joined");
    assert.ok(samples.length > 40, `${samples.length} samples`);
    const low = samples.filter((p) => p.scale < 1.045 || p.ring < 0.7);
    assert.deepEqual(low, [], `the bomb dropped back ${low.length} times`);
    // Off the bomb it snaps back; keyboard focus grows it too.
    await host.mouse.move(5, 5);
    await host.waitForTimeout(300);
    assert.equal(await host.locator("#projector .bomb-start.hot").count(), 0, "off the bomb: not hot");
    await host.locator("#projector [data-start]").focus();
    await host.locator("#projector .bomb-start.hot").waitFor({ timeout: WAIT });
  });

  test("the corner's Setup and Mode change the settings, and a new room on the same browser starts with them", async () => {
    const { host, code } = await hostRoom();
    const pressed = (page: any, sel: string) => page.locator(`#projector ${sel}[aria-pressed="true"]`).waitFor({ timeout: WAIT });
    const line = () => host.locator("#projector .p-setup-line").textContent();
    // A computer that has never hosted starts on Classic, Normal and Workshop.
    await pressed(host, '[data-mode="classic"]');
    await pressed(host, '[data-preset="normal"]');
    assert.match(await line(), /^Mixed letters · 2 lives · /);
    assert.equal(await host.evaluate(() => document.documentElement.dataset.theme), "workshop");

    await host.click('#projector [data-preset="gentle"]');
    await pressed(host, '[data-preset="gentle"]');
    assert.match(await line(), /^Mostly easy letters · 3 lives · /);
    await host.click('#projector [data-mode="everyone"]');
    await pressed(host, '[data-mode="everyone"]');
    await pressed(host, '[data-preset="gentle"]');
    assert.equal(await line(), "Mostly easy letters · 3 lives · 25 s rounds");
    await settings(host, code, { theme: "enamel" });
    await host.waitForFunction(() => document.documentElement.dataset.theme === "enamel", null, { timeout: WAIT });

    // A new room in the same browser starts with the same choices.
    const next = await newTab(host, "/host");
    // The theme the page has at each draw of the projector: the remembered one from the first draw,
    // never a moment of Workshop first.
    await next.evaluate(() => {
      const w = window as any;
      w.drawnThemes = [];
      new MutationObserver(() => w.drawnThemes.push(document.documentElement.dataset.theme))
        .observe(document.getElementById("projector")!, { childList: true });
    });
    await pastBackCard(next); // the first room still runs; this opens the Create card with the passcode box
    await next.fill("#passcode", PASSCODE);
    await next.click("#createbtn");
    await next.locator(".p-code").waitFor({ timeout: WAIT });
    await pressed(next, '[data-mode="everyone"]');
    await pressed(next, '[data-preset="gentle"]');
    await next.waitForFunction(() => document.documentElement.dataset.theme === "enamel", null, { timeout: WAIT });
    const drawn: string[] = await next.evaluate(() => (window as any).drawnThemes);
    assert.ok(drawn.length > 0 && drawn.every((t) => t === "enamel"), `the lobby drew in ${drawn}`);
    // And another browser starts on the defaults.
    const { host: fresh } = await hostRoom();
    await pressed(fresh, '[data-mode="classic"]');
    await pressed(fresh, '[data-preset="normal"]');
  });

  test("the host bar hides 2 s after the mouse stops, sits at the bottom in a game and at the top on the results, and End game needs two clicks", async () => {
    const { host, code } = await hostRoom();
    for (const name of ["Ann", "Ben"]) await wsPlayer(code, name);
    await host.locator("#projector .seat").nth(1).waitFor({ timeout: WAIT });
    await host.setViewportSize({ width: 1920, height: 1080 });
    await settings(host, code, { mode: "classic", timerStyle: "visible", turnTime: 60, promptTypes: ["contains"] });
    assert.equal(await host.locator("#hostbar .host-bar").count(), 0, "no bar in the lobby");
    await startGame(host);
    const barBox = () => host.evaluate(() => {
      const r = document.querySelector("#hostbar .host-bar")!.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, height: innerHeight };
    });
    const labels = () => host.locator("#hostbar .host-bar button").allTextContents();
    /** The mouse moves once and rests: the bar shows, and hides about 2 s later. */
    const hidesAfterRest = async (where: string) => {
      const moved = Date.now();
      await showBar(host);
      await host.waitForTimeout(1200);
      assert.equal(await host.locator("#hostbar .host-bar.hidden").count(), 0, `${where}: still shown after 1.2 s`);
      await host.locator("#hostbar .host-bar.hidden").waitFor({ state: "attached", timeout: 3000 });
      const after = Date.now() - moved;
      assert.ok(after >= 1900 && after <= 3200, `${where}: hidden after ${after} ms`);
      await host.waitForTimeout(400); // it has faded out
      const style = await host.locator("#hostbar .host-bar").evaluate((el: Element) => ({ opacity: getComputedStyle(el).opacity, events: getComputedStyle(el).pointerEvents }));
      assert.deepEqual(style, { opacity: "0", events: "none" }, `${where}: hidden bars ignore the mouse`);
    };

    // During a game: at the bottom, with the game's buttons.
    await hidesAfterRest("playing");
    await showBar(host);
    let b = await barBox();
    assert.ok(b.height - b.bottom < 0.05 * b.height, `at the bottom: ends ${b.bottom} of ${b.height}`);
    assert.deepEqual(await labels(), ["❚❚ Pause", "Skip letters", "Sudden death", "End game", "⚙ More settings", "Sound: Normal"]);

    // Paused, it stays without the mouse.
    await host.locator('#hostbar button[data-cmd="pause"]').click();
    await host.locator("#projector .p-paused").waitFor({ timeout: WAIT });
    await host.mouse.move(10, 10);
    await host.waitForTimeout(2600);
    assert.equal(await host.locator("#hostbar .host-bar:not(.hidden)").count(), 1, "shown while paused");
    await host.locator('#hostbar button[data-cmd="resume"]').click();
    await host.locator("#projector .p-paused").waitFor({ state: "detached", timeout: WAIT });

    // End game: the first click only asks "Really end?", and that disarms again after 3 s.
    await (await showBar(host)).locator('button[data-cmd="end"]').click();
    await host.locator('#hostbar button[data-cmd="end"].armed', { hasText: "Really end?" }).waitFor({ timeout: WAIT });
    await host.waitForTimeout(500);
    assert.equal(await host.locator("#projector .p-classic").count(), 1, "one click doesn't end the game");
    await host.locator('#hostbar button[data-cmd="end"]:not(.armed)', { hasText: "End game" }).waitFor({ timeout: 4000 });
    assert.equal(await host.locator("#projector .p-classic").count(), 1, "still playing after it disarms");
    await (await showBar(host)).locator('button[data-cmd="end"]').click();
    await (await showBar(host)).locator('button[data-cmd="end"]', { hasText: "Really end?" }).click();
    await host.locator("#projector .p-results").waitFor({ timeout: WAIT });

    // On the results: at the top, with Play again and Show words, and it hides the same way.
    await showBar(host);
    b = await barBox();
    assert.ok(b.top < 0.05 * b.height, `at the top: starts at ${b.top}`);
    assert.deepEqual(await labels(), ["Play again", "Show words", "⚙ More settings", "Sound: Normal"]);
    await hidesAfterRest("results");
  });

  test("with the bar showing at 1920×1080, nothing private is on the projector and the bar covers no seat with 15 and 30 players", async () => {
    for (const n of [15, 30]) {
      const typed = "champion";
      const { host } = await spotlightRoom(typed, CLASS_30.slice(0, n));
      await showBar(host);
      await host.waitForTimeout(300); // the bar has slid in
      const where = `${n} players`;
      const l = await spotlightLayout(host, "#projector");
      assert.equal(l.seats, n, where);
      const bar = (await drawnBoxes(host, { bar: "#hostbar .host-bar" })).bar[0];
      const out: string[] = [];
      for (const seat of l.parts) for (const p of seat.boxes) if (overlaps(bar, p)) out.push(`the bar covers ${seat.name} ${by(bar, p)}`);
      for (const [what, box] of [["the bomb", l.bomb], ["the spotlight", l.spot], ["the example words", l.examples]] as const) {
        if (box && overlaps(bar, box)) out.push(`the bar covers ${what} ${by(bar, box)}`);
      }
      assert.deepEqual(out, [], where);
      // Nothing private: no score, ghost point, passcode or token, on the projector or in the bar.
      const shown = await host.evaluate(() => `${document.getElementById("projector")!.textContent} ${document.getElementById("hostbar")!.textContent}`);
      assert.doesNotMatch(shown, /score|points|passcode|token/i, where);
      const secrets: string[] = await host.evaluate(() => [sessionStorage.getItem("bomb.hostToken"), sessionStorage.getItem("bomb.token")].filter((x): x is string => !!x));
      assert.equal(secrets.length, 2, "the tab has its tokens");
      const page = await host.content();
      for (const s of secrets) assert.ok(!page.includes(s), `${where}: a token is on the page`);
      await closeContexts();
    }
  });

  // Before batch 9 the lobby's names were 35.76 px with 6 players, 27.96 px with 15 and 21.84 px with
  // 30 at 1920×1080. The corners took the bottom of the screen, but short names (10 characters or
  // fewer) may never be smaller. A long name steps down to stay on one line, to a floor of 32 px up to
  // 10 seats, 25.2 px at 11 to 16 (the short names there are only 28.3 px) and 20 px beyond.
  test("lobby at 1920×1080: names never smaller than before (6 ≥ 35.76px, 15 ≥ 27.96px, 30 ≥ 21.84px; long names ≥ 32, 25.2 and 20px), clear of each other, the bomb and the corners", async (t) => {
    /** Every class size is checked before the test fails, so one run reports them all. */
    const problems: string[] = [];
    for (const [n, before, longFloor] of [[6, 35.76, 32], [15, 27.96, 25.2], [30, 21.84, 20]] as const) {
      const { host, code } = await hostRoom();
      await host.setViewportSize({ width: 1920, height: 1080 });
      for (const name of CLASS_30.slice(0, n)) await wsPlayer(code, name);
      await host.locator("#projector .seat").nth(n - 1).waitFor({ timeout: WAIT });
      await host.waitForTimeout(800); // the join pops are over
      const where = `lobby with ${n}`;
      const facts = await nameFacts(host, "#projector .circle");
      const sizes = minNameSizes(facts);
      if (sizes.short < before - 0.01) problems.push(`${where}: short names are ${sizes.short.toFixed(2)} px, before ${before} px`);
      if (sizes.long < longFloor - 0.01) problems.push(`${where}: long names are ${sizes.long.toFixed(2)} px, floor ${longFloor} px`);
      for (const f of facts) if (f.lines !== 1) problems.push(`${where}: ${f.name} is on ${f.lines} lines`);
      for (const name of badCuts(facts)) problems.push(`${where}: ${name} is cut, with no long name beside it`);
      const cut = facts.filter((f) => f.cut).map((f) => f.name);
      t.diagnostic(`${where}: ${cut.length ? `cut: ${cut.join(", ")}` : "no name cut"}; long names ${sizes.long.toFixed(1)} px, short ${sizes.short.toFixed(1)} px`);
      const l = await circleLayout(host, "#projector .circle");
      const g = { ...(await drawnBoxes(host, { corner: "#projector .p-corner" })), seat: l.seatBoxes, bomb: [l.bomb] };
      assert.equal(g.seat.length, n, where);
      const named = (p: string) => p.replace(/seat (\d+)/g, (_, i) => `seat ${i} (${l.seatBoxes[Number(i)]?.name})`);
      for (const p of [...withinProblems("seat", g.seat), ...boxProblems(g, [["seat", "bomb"], ["seat", "corner"], ["bomb", "corner"]])]) problems.push(`${where}: ${named(p)}`);
      await closeContexts();
    }
    assert.deepEqual(problems, []);
  });

  // ---- Groups: the final's changeover ----

  // THE FINAL and the finalists' names stand under the bomb for about 4 s. Drawn with the real
  // renderers from a made-up final view (no game needed): on the projector at 1920×1080 and on a
  // laptop at 1366×768, the tiles and the names must stay clear of every seat, with 4 to 8 finalists
  // of 16 characters (the most a name may have) and 8 short ones, and up to 20 (Start the final now).
  test("the final's changeover: THE FINAL and the names clear of every seat, 4 to 20 finalists, projector and laptop", async () => {
    const LONG = ["Kristian Johnsen", "Aleksandra Bergh", "Christoffer Moen", "Mohammed Hussain", "Wilhelmine Moger", "Maximilian Wolff", "Margrethe Wesley", "Andreas Hovdenak"];
    const SHORT = ["Emma", "Sander", "Nora", "Leah", "Magnus", "Ella", "Aksel", "Noah"];
    const longNames = (n: number) => Array.from({ length: n }, (_, i) => (i < LONG.length ? LONG[i] : `${LONG[i % LONG.length].slice(0, 14)}${String(i).padStart(2, "0")}`));
    const cases: [string, string[]][] = [
      ...[4, 5, 6, 7, 8].map((n) => [`${n} long names`, longNames(n)] as [string, string[]]),
      ["8 short names", SHORT],
      ["12 long names", longNames(12)],
      ["20 long names", longNames(20)],
    ];
    const finalView = (names: string[]) => {
      const players = names.map((nickname, i) => ({ id: `f${i}`, nickname, avatar: i, lives: 1, alive: true, connected: true, spectator: false, lastWord: { word: "station", prompt: { text: "st", type: "contains" } } }));
      const ids = players.map((p) => p.id);
      return {
        code: "ABCD", phase: "playing", paused: false, locked: false, theme: "workshop", players, prompt: null, containsOnly: true,
        mode: { seats: ids, current: ids[1], lastWord: null, phase: "final", groups: 3, stillIn: names.length, finalAt: 8, finalists: ids },
        suddenDeath: false, startsInMs: 3600,
      };
    };
    const problems: string[] = [];
    for (const screen of ["projector", "laptop"] as const) {
      const page = screen === "projector" ? await newPage("/host", { width: 1920, height: 1080 }) : await newPage("/", { width: 1366, height: 768 });
      for (const [what, names] of cases) {
        const view = finalView(names);
        await page.evaluate(async ({ view, screen }: { view: any; screen: string }) => {
          const url = screen === "projector" ? "/app/render-projector.js" : "/app/render-player.js"; // a variable, so tsc doesn't look for it
          const mod = await import(url);
          const host = screen === "projector" ? document.getElementById("projector")! : document.getElementById("game")!;
          if (screen === "projector") document.getElementById("start")!.hidden = true;
          else document.getElementById("join")!.hidden = true;
          host.hidden = false;
          const v = screen === "projector" ? view : { ...view, me: { id: "f0", nickname: view.players[0].nickname, avatar: 0, lives: 1, alive: true, score: 0, isOn: false, bonusLeft: [], bonusLetters: [], bonusSaved: false, bonusPending: false, canAnswerSilently: false } };
          for (let i = 0, ringAspect = 1; i < 2; i++) {
            host.innerHTML = screen === "projector"
              ? mod.renderProjector(v, { countdownMs: null, site: "wordfire.no", ringAspect })
              : mod.renderPlayer(v, { status: "open", countdownMs: null, ringAspect });
            const r = host.querySelector(".circle")?.getBoundingClientRect();
            if (r && r.height > 0) ringAspect = r.width / r.height;
          }
          await document.fonts.ready;
        }, { view, screen });
        const sel = screen === "projector" ? "#projector .circle" : "#game .arena .circle";
        const where = `${screen}, ${what}`;
        const announce = await drawnBoxes(page, { tiles: `${sel} .final-announce .tiles`, names: `${sel} .final-announce p`, line: `#${screen === "projector" ? "projector" : "game"} .final-line` });
        if (names.length <= 20 && announce.tiles.length + announce.line.length === 0) problems.push(`${where}: no announcement drawn`);
        const l = await circleLayout(page, sel);
        if (l.seats !== names.length) problems.push(`${where}: ${l.seats} seats`);
        for (const [part, boxes] of [["THE FINAL", announce.tiles], ["the names", announce.names]] as const) {
          for (const box of boxes) for (const seat of l.seatBoxes) if (overlaps(box, seat)) problems.push(`${where}: ${part} covers ${seat.name} ${by(box, seat)}`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  // ---- Batch 10: polish ----

  /**
   * In a classicTrio game: the players over the API answer on their turns until it is the laptop
   * student's turn. Returns the prompt the student is to answer.
   */
  async function untilStudentTurn(host: any, bots: Awaited<ReturnType<typeof wsPlayer>>[], student: any): Promise<Prompt> {
    const deadline = Date.now() + WAIT;
    while (Date.now() < deadline) {
      if ((await student.locator("main.turn-on").count()) > 0) return projectorPrompt(host);
      const b = bots.find((x) => x.view()?.phase === "playing" && x.view()?.me?.isOn);
      if (b) {
        const word = wordFor(b.view().prompt as Prompt);
        b.send({ t: "submit", word });
        await host.locator(".seat .last-word", { hasText: new RegExp(`^${word}$`) }).waitFor({ timeout: WAIT });
      }
      await host.waitForTimeout(50);
    }
    throw new Error("never the student's turn");
  }

  test("a misspelt word on your turn comes back with the cursor at the end, the spotlight keeps it, Esc clears both", async () => {
    const { host, bots, student } = await classicTrio();
    await untilStudentTurn(host, bots, student);
    const box = student.locator("#word");
    await box.pressSequentially("qzqzx");
    await host.locator(".circle > .spotlight", { hasText: "qzqzx" }).waitFor({ timeout: WAIT });
    await box.press("Enter");
    await student.locator(".result.bad").waitFor({ timeout: WAIT });
    // The word comes back into the box, with the cursor at its end and the focus kept, and a hint.
    await student.waitForFunction(() => (document.getElementById("word") as HTMLInputElement).value === "qzqzx", null, { timeout: WAIT });
    const state = await student.evaluate(() => {
      const el = document.getElementById("word") as HTMLInputElement;
      return { at: [el.selectionStart, el.selectionEnd], focused: document.activeElement === el };
    });
    assert.deepEqual(state, { at: [5, 5], focused: true });
    await student.locator(".result.bad .esc-hint", { hasText: "Esc to clear" }).waitFor({ timeout: WAIT });
    assert.equal(await student.locator("main.turn-on").count(), 1, "still the student's turn");
    // The projector's spotlight still shows it once the shake is over.
    await host.waitForTimeout(600);
    assert.equal((await host.locator("#projector .circle > .spotlight").textContent()).trim(), "qzqzx");
    // Esc empties the box, the hint and the spotlight.
    await box.press("Escape");
    assert.equal(await box.inputValue(), "");
    await student.locator(".esc-hint").waitFor({ state: "detached", timeout: WAIT });
    await host.waitForFunction(() => !(document.querySelector("#projector .circle > .spotlight")?.textContent ?? "").includes("qzqzx"), null, { timeout: WAIT });
    assert.equal(await student.evaluate(() => document.activeElement?.id), "word", "the box keeps the focus");
  });

  test("a new prompt empties a half-typed silent answer", async () => {
    const { host, student, botOn } = await classicTrio({ silentAnswers: true });
    const bot = await botOn();
    await host.waitForTimeout(300);
    const box = student.locator("#word");
    await box.click();
    await box.pressSequentially("hel");
    assert.equal(await box.inputValue(), "hel");
    // The player on answers: new letters, and the half-typed answer is gone.
    const prompt = await projectorPrompt(host);
    const word = wordFor(prompt);
    bot.send({ t: "submit", word });
    await host.locator(".seat .last-word", { hasText: new RegExp(`^${word}$`) }).waitFor({ timeout: WAIT });
    await student.waitForFunction(() => (document.getElementById("word") as HTMLInputElement).value === "", null, { timeout: WAIT });
    assert.equal(await student.evaluate(() => document.activeElement?.id), "word", "the box keeps the focus");
    assert.equal(await student.locator("#word-tiles .tile").count(), 0, "no letters left in the box");
  });

  test("the ghost screen has ghost points in the corner and no comeback meter with comebacks off", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben"), await joinPlayer(code, "Cat")];
    await settings(host, code, {
      mode: "classic", timerStyle: "visible", turnTime: 5, startLives: 1, knockout: "ghost", comeback: false, promptTypes: ["contains"],
    });
    await startGame(host);
    const out = await playerOnTurn(players);
    await out.locator(".out-button").click({ timeout: WAIT });
    const ghost = out.locator("main.ghost");
    await ghost.waitFor({ timeout: WAIT });
    assert.match(await ghost.locator(".corner").textContent(), /Ghost points 0/);
    assert.equal(await ghost.locator(".back-meter, .pill").count(), 0, "no comeback meter");
    assert.doesNotMatch(await ghost.textContent(), /Comeback/i);
    // A ghost's word still scores, in the corner.
    const word = wordFor(await projectorPrompt(host));
    await out.fill("#word", word);
    await out.press("#word", "Enter");
    await out.locator(".corner", { hasText: "Ghost points 1" }).waitFor({ timeout: WAIT });
    assert.equal(await out.locator("main.ghost .back-meter, main.ghost .pill").count(), 0, "still no comeback meter");
  });

  test("Could have said is labelled with the missed letters and shortest first, on the projector and a laptop", async () => {
    const { host, student } = await classicTrio({ turnTime: 5, startLives: 2, exampleAnswers: true });
    // Nobody answers: the 5 s bomb goes off on the letters showing now.
    const prompt = await projectorPrompt(host);
    for (const [p, root] of [[host, "#projector"], [student, "main"]] as const) {
      const ex = p.locator(`${root} .circle > .spot-examples`);
      await ex.waitFor({ timeout: WAIT });
      assert.equal((await ex.locator(".spot-examples-label").textContent()).trim(), `FOR "${prompt.text.toUpperCase()}" · COULD HAVE SAID`, root);
      const words: string[] = await ex.locator(".spot-examples-row > .tiles").allTextContents();
      assert.ok(words.length >= 1, `${root}: example words`);
      const lengths = words.map((w) => Array.from(w).length);
      assert.deepEqual(lengths, [...lengths].sort((a, b) => a - b), `${root}: shortest first: ${words}`);
      // Each word's matched letters are the prompt, raised.
      const matched: string[] = await ex.locator(".spot-examples-row > .tiles").evaluateAll((els: Element[]) =>
        els.map((e) => [...e.querySelectorAll(".tile.matched")].map((t) => t.textContent).join("")));
      assert.deepEqual(matched.map((m) => m.toLowerCase()), words.map(() => prompt.text.toLowerCase()), `${root}: ${words}`);
    }
  });

  test("Your game names the prompt for the longest word", async () => {
    const { host, code, bots, student } = await classicTrio({ band: "easy" });
    const prompt = await untilStudentTurn(host, bots, student);
    const word = wordFor(prompt); // the student's only word, so their longest
    await student.fill("#word", word);
    await student.press("#word", "Enter");
    await host.locator(".seat .last-word", { hasText: new RegExp(`^${word}$`) }).waitFor({ timeout: WAIT });
    await command(host, code, "end");
    const row = student.locator("main.results .your-game .yg-row", { hasText: "Your longest" });
    await row.waitFor({ timeout: WAIT });
    assert.equal((await row.locator(".yg-for").textContent()).trim(), `· for "${prompt.text.toUpperCase()}"`);
    assert.equal(await row.locator(".tiles").textContent(), word);
    const matched = await row.locator(".tile.matched").allTextContents();
    assert.equal(matched.join("").toLowerCase(), prompt.text.toLowerCase());
  });

  test("Practice room: ticked on the Create card, never remembered, and the control window says so; the projector doesn't", async () => {
    const host = await newPage("/host");
    await host.click("#havepass");
    assert.equal(await host.locator("#practice").isChecked(), false, "off by default");
    assert.equal(await host.locator("#rejoinform #practice").count(), 0, "not on the reconnect form");
    assert.equal(await host.locator(".counts-note").count(), 0, "the counts note is on the For teachers page, not here");
    await host.check("#practice");
    await host.fill("#passcode", PASSCODE);
    await host.click("#createbtn");
    const code = (await host.locator(".p-code").textContent({ timeout: WAIT })).trim();
    assert.equal(await host.evaluate(() => localStorage.getItem("wordfire.practice")), null, "nothing is stored");
    // The same computer next time: unticked, and an old stored value is removed.
    await host.evaluate(() => localStorage.setItem("wordfire.practice", "true"));
    const again = await newTab(host, "/host");
    await pastBackCard(again); // the first room still runs; this opens the Create card with the passcode box
    assert.equal(await again.locator("#practice").isChecked(), false, "never remembered");
    assert.equal(await again.evaluate(() => localStorage.getItem("wordfire.practice")), null, "the old value is removed");

    const ctl = await newPage("/control");
    await ctl.fill("#code", code);
    await ctl.fill("#passcode", PASSCODE);
    await ctl.click("#controlbtn");
    await ctl.locator(".ctl-practice", { hasText: "Practice room: not counted" }).waitFor({ timeout: WAIT });
    assert.ok(!(await host.locator("#projector").textContent()).includes("Practice"), "the projector never shows it");
    await host.click("#projector [data-more]");
    await host.locator("#overlay .ctl").waitFor({ timeout: WAIT });
    assert.equal(await host.locator("#overlay .ctl-practice").count(), 0, "nor the overlay on the projector");

    // An ordinary room has no label.
    await again.fill("#passcode", PASSCODE);
    await again.click("#createbtn");
    const plain = (await again.locator(".p-code").textContent({ timeout: WAIT })).trim();
    const ctl2 = await newPage("/control");
    await ctl2.fill("#code", plain);
    await ctl2.fill("#passcode", PASSCODE);
    await ctl2.click("#controlbtn");
    await ctl2.locator("#panel .ctl").waitFor({ timeout: WAIT });
    assert.equal(await ctl2.locator(".ctl-practice").count(), 0);
  });

  test("the stats page: the passcode shows the counts; Reset asks for the typed passcode and shows the empty counts; a remembered computer is welcomed back", async () => {
    const page = await newPage("/stats");
    assert.ok(page.url().endsWith("/stats/"), page.url());
    await page.fill("#statspass", "wrong");
    await page.click("#statsbtn");
    await page.locator("#statserror", { hasText: "Wrong passcode" }).waitFor({ timeout: WAIT });
    await page.fill("#statspass", PASSCODE);
    await page.click("#statsbtn");
    await page.locator(".stats-counting", { hasText: "Counting: test (not the real counts)" }).waitFor({ timeout: WAIT });
    assert.equal(await page.locator("#statspass").inputValue(), "", "the passcode box is emptied");
    assert.ok(!page.url().includes(PASSCODE), "never in the URL");
    for (const h of ["Turns", "Word lengths", "Game lengths", "Letter groups", "Refused words"]) {
      await page.locator(".stats-section h2", { hasText: h }).first().waitFor({ timeout: WAIT });
    }

    assert.equal(await page.locator("#resetform").isHidden(), true);
    await page.click("#resetopen");
    await page.locator("#resetform", { hasText: "One copy of the old counts is kept" }).waitFor({ timeout: WAIT });
    await page.click("#resetbtn");
    await page.locator("#reseterror", { hasText: "Type the host passcode" }).waitFor({ timeout: WAIT });
    await page.fill("#resetpass", PASSCODE);
    await page.click("#resetbtn");
    await page.locator("#resetdone", { hasText: "reset" }).waitFor({ timeout: WAIT });
    assert.ok((await page.locator(".stats-empty").count()) >= 4, "the empty counts");
    assert.equal(await page.locator("#resetpass").inputValue(), "");
    const stored: Record<string, string> = await page.evaluate(() => ({ ...localStorage }));
    assert.ok(!Object.values(stored).some((v) => v.includes(PASSCODE)), "the passcode is never stored");

    // A remembered computer: Welcome back, no passcode to see the counts, but Reset still asks for it.
    const host = await newPage("/host");
    await host.click("#havepass");
    await host.fill("#passcode", PASSCODE);
    await host.check("#remember");
    await host.click("#createbtn");
    await host.locator(".p-code").waitFor({ timeout: WAIT });
    const back = await newTab(host, "/stats/");
    await back.locator("#signin-back", { hasText: "Welcome back" }).waitFor({ timeout: WAIT });
    assert.equal(await back.locator("#statspass").isHidden(), true);
    await back.click("#statsbtn");
    await back.locator(".stats-counting").waitFor({ timeout: WAIT });
    await back.click("#resetopen");
    assert.equal(await back.locator("#resetpass").isVisible(), true, "Reset needs the typed passcode");
    const key = await back.evaluate(() => localStorage.getItem("wordfire.hostKey"));
    assert.ok(key && !(await back.content()).includes(key), "the key is never on the page");

    // A refused key: back to the passcode box.
    const stale = await newTab(host, "/stats/");
    await stale.evaluate(() => localStorage.setItem("wordfire.hostKey", "v1.not-a-real-key"));
    await stale.reload();
    await stale.click("#statsbtn");
    await stale.locator("#statserror", { hasText: "isn't remembered any more" }).waitFor({ timeout: WAIT });
    assert.equal(await stale.locator("#statspass").isVisible(), true);
  });
  test("sudden death: the host presses it twice, every screen shows the tag and one heart, the last student standing wins", async () => {
    const { host, code } = await hostRoom();
    const players = [await joinPlayer(code, "Ann"), await joinPlayer(code, "Ben"), await joinPlayer(code, "Cat")];
    await settings(host, code, { mode: "classic", startLives: 3, maxLives: 3 });
    await startGame(host);
    const bar = await showBar(host);
    const button = bar.locator('button[data-cmd="suddenDeath"]');
    assert.equal((await button.textContent())?.trim(), "Sudden death");
    await button.click();
    await bar.locator('button[data-cmd="suddenDeath"].armed', { hasText: "Sudden death now?" }).waitFor({ timeout: WAIT });
    await bar.locator('button[data-cmd="suddenDeath"]').click();
    // The tag on every screen, the announcement under the bomb, and one heart each.
    await host.locator("#projector .sd-tag", { hasText: "SUDDEN DEATH" }).waitFor({ timeout: WAIT });
    await host.locator("#projector .sd-announce").waitFor({ timeout: WAIT });
    for (const p of players) {
      await p.locator("header.top .sd-tag").waitFor({ timeout: WAIT });
      await p.locator('.box-hearts[aria-label="1 of 3 lives"]').waitFor({ timeout: WAIT });
    }
    assert.equal(await host.locator('#hostbar button[data-cmd="suddenDeath"]').count(), 0, "the button is gone once it has started");
    // Short hidden fuses: two explosions (each 4 to 8 s, plus the freezes) leave one winner.
    await host.locator('#projector .gname[data-place="1"]').waitFor({ timeout: 45_000 });
  });
});
