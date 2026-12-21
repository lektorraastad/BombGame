// Screenshots of every screen for docs/screenshots/, in every theme: `npm run screenshots`.
// Runs the local dev server (passcode "test") with computer players over WebSocket and a few real
// browser pages through Playwright, at deviceScaleFactor 2. Projector shots are 1920×1080, student
// shots 1366×768 (a school laptop). Files are docs/screenshots/<theme>-<nn>-<screen>.png.
//
// The browser pages are served at https://wordfire.no (the requests are answered by the
// local server), so the projector shows the real address. Nothing is sent to Netlify.
// The names are made up; no real student data.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { THEME_IDS } from "../public/app/theme.js";
import { FINALE } from "../public/app/finale.js";
import { DEV_LINK_SECRET, startDevServer } from "./dev-server.ts";
import { findPlaywright, notFound } from "./playwright-path.ts";

/** Playwright isn't a project dependency: the same global install the end-to-end tests use. */
const PLAYWRIGHT = findPlaywright();
if (!PLAYWRIGHT) {
  console.error(`${notFound()} No screenshots taken.`);
  process.exit(1);
}

delete process.env.HOST_PASSCODE; // the dev server then uses "test"
delete process.env.HOST_LINK_SECRET; // and its own host link secret (DEV_LINK_SECRET)
const PASSCODE = "test";
const SITE = "https://wordfire.no";
const OUT = new URL("../docs/screenshots/", import.meta.url);
/** Every theme the game has (a new theme in THEME_IDS gets its pictures too). */
const THEMES: readonly string[] = THEME_IDS;
const PROJECTOR = { width: 1920, height: 1080 };
const LAPTOP = { width: 1366, height: 768 };
const PHONE = { width: 390, height: 844 };
const WAIT = 20_000;

// ---------------------------------------------------------------------------------------------
// Words: everyday words first (the NGSL list, most frequent first), then the rest the game knows.

const lines = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").split("\n").map((l) => l.trim()).filter(Boolean);
const KNOWN = lines("data/generated/known.txt");
const KNOWN_SET = new Set(KNOWN);
const EVERYDAY = lines("data/raw/ngsl-stats.csv").slice(1).map((l) => l.split(",")[0].toLowerCase()).filter((w) => KNOWN_SET.has(w));
const WORDS = [...new Set([...EVERYDAY, ...KNOWN])];

type Prompt = { text: string; type: "contains" | "starts" | "ends" };
const fits = (p: Prompt, w: string) => {
  const t = p.text.toLowerCase();
  return p.type === "contains" ? w.includes(t) : p.type === "starts" ? w.startsWith(t) : w.endsWith(t);
};

/** An everyday word for the prompt, not used yet in this room, picked from the first few that fit. */
function wordFor(p: Prompt, used: Set<string>, min = 4, max = 9): string {
  const ok = (w: string) => fits(p, w) && !used.has(w);
  const pool = WORDS.filter((w) => ok(w) && w.length >= min && w.length <= max).slice(0, 8);
  const w = pool.length ? pool[Math.floor(Math.random() * pool.length)] : WORDS.find(ok);
  if (!w) throw new Error(`no word for ${p.type} ${p.text}`);
  used.add(w);
  return w;
}

/** A long word for the prompt (for the "Longest word" on the results), or an ordinary one. */
function longWordFor(p: Prompt, used: Set<string>): string {
  const w = KNOWN.filter((x) => fits(p, x) && !used.has(x) && x.length >= 10 && x.length <= 12)[0];
  if (!w) return wordFor(p, used);
  used.add(w);
  return w;
}

// ---------------------------------------------------------------------------------------------
// Small helpers.

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until<T>(what: string, fn: () => T | undefined | null | false, ms = WAIT): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > deadline) throw new Error(`timed out: ${what}`);
    await sleep(25);
  }
}

let server: { url: string; close(): Promise<void> };
const wsUrl = () => server.url.replace(/^http/, "ws") + "/api/ws";
const sockets: WebSocket[] = [];

/** A WebSocket client that keeps its latest view and the server's replies. */
async function socket(first: object, name: string): Promise<{ send(m: object): void; view(): any; next(): Promise<any> }> {
  const ws = new WebSocket(wsUrl());
  sockets.push(ws);
  let view: any = null;
  const replies: any[] = [];
  let welcome: (m: any) => void;
  const welcomed = new Promise<any>((r) => (welcome = r));
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(String(ev.data));
    if (m.t === "view") view = m.view;
    else if (m.t === "welcome" || m.t === "error") welcome(m);
    else if (m.t === "result") replies.push(m);
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error(`${name}: could not connect`)));
  });
  ws.send(JSON.stringify(first));
  const w = await welcomed;
  if (w.t !== "welcome") throw new Error(`${name}: ${w.reason}`);
  await until(`${name}'s first view`, () => view);
  return {
    send: (m) => ws.send(JSON.stringify(m)),
    view: () => view,
    next: () => until(`${name}: a reply`, () => replies.shift(), 5000),
  };
}

type Bot = Awaited<ReturnType<typeof socket>> & { name: string };
const bot = async (code: string, name: string): Promise<Bot> =>
  Object.assign(await socket({ t: "join", code, token: crypto.randomUUID(), nickname: name }, name), { name });

/** The host's control connection (as a phone with the passcode): commands, and the full view. */
async function control(code: string) {
  const s = await socket({ t: "control", code, token: crypto.randomUUID(), passcode: PASSCODE }, "control");
  const cmd = async (m: object) => {
    s.send({ t: "cmd", ...m });
    const r = await s.next();
    if (!r.ok) throw new Error(`command ${JSON.stringify(m)}: ${r.reason}`);
  };
  return { view: s.view, cmd, settings: (settings: object) => cmd({ cmd: "settings", settings }) };
}
type Control = Awaited<ReturnType<typeof control>>;

// ---------------------------------------------------------------------------------------------
// Browser pages, each in its own context (its own laptop), served at SITE by the local server.

let browser: any;
const contexts: any[] = [];

async function newPage(path: string, viewport: { width: number; height: number }): Promise<any> {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  contexts.push(ctx);
  // The one-time "Move the mouse for controls" hint (wordfire.no batch) would sit on every projector shot.
  await ctx.addInitScript({ content: `try { localStorage.setItem("wordfire.controlsHint", "seen"); } catch {}` });
  await ctx.route(`${SITE}/**`, async (route: any) => {
    const u = new URL(route.request().url());
    const response = await route.fetch({ url: server.url + u.pathname + u.search });
    await route.fulfill({ response });
  });
  await ctx.routeWebSocket(`${SITE.replace(/^https/, "wss")}/api/ws`, (page: any) => {
    const up = new WebSocket(wsUrl());
    const queue: string[] = [];
    up.addEventListener("open", () => queue.splice(0).forEach((m) => up.send(m)));
    up.addEventListener("message", (ev) => {
      try {
        page.send(String(ev.data));
      } catch {
        /* the page has gone */
      }
    });
    up.addEventListener("close", () => page.close().catch(() => {}));
    page.onMessage((m: string | Buffer) => (up.readyState === WebSocket.OPEN ? up.send(String(m)) : queue.push(String(m))));
    page.onClose(() => up.close());
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e: Error) => console.warn(`  page error on ${path}: ${e.message}`));
  await page.goto(SITE + path);
  return page;
}

/** Opens /host and creates a room: the projector page, the room code and a control connection. */
async function createRoom(): Promise<{ host: any; code: string; ctl: Control }> {
  const host = await newPage("/host", PROJECTOR);
  await host.click("#havepass");
  await host.fill("#passcode", PASSCODE);
  await host.click("#createbtn");
  const code = (await host.locator(".p-code").textContent({ timeout: WAIT })).replace(/\s/g, "");
  return { host, code, ctl: await control(code) };
}

async function joinStudent(code: string, nickname: string, shotBeforeJoin?: string): Promise<any> {
  const page = await newPage("/", LAPTOP);
  await page.fill("#code", code);
  await page.fill("#nick", nickname);
  if (shotBeforeJoin) await shoot(page, shotBeforeJoin);
  await page.click("#joinbtn");
  await page.locator("main.lobby").waitFor({ timeout: WAIT });
  return page;
}

const written: string[] = [];
const toShrink: string[] = [];

/** The Workshop shots the For teachers page shows, as public/teachers/<file>, 800 px wide. */
const TEACHER_PICTURES: Record<string, string> = {
  "workshop-01-student-join": "students-join.png",
  "workshop-02-student-lobby": "students-emoji.png",
  "workshop-06-student-classic-turn": "students-turn.png",
  "workshop-12-student-ghost": "students-ghost.png",
};
const TEACHERS_OUT = new URL("../public/teachers/", import.meta.url);

/** Scaled copies of the four shots (in the browser, so no ImageMagick is needed), written to public/teachers/. */
async function teacherPictures(): Promise<void> {
  mkdirSync(TEACHERS_OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1 });
  contexts.push(ctx);
  const page = await ctx.newPage();
  for (const [shot, file] of Object.entries(TEACHER_PICTURES)) {
    const src = new URL(`${shot}.png`, OUT);
    if (!written.includes(`${shot}.png`)) throw new Error(`the For teachers picture ${file} needs ${shot}.png`);
    const data = readFileSync(src).toString("base64");
    await page.setContent(`<body style="margin:0"><img id="i" style="display:block;width:800px;height:450px" src="data:image/png;base64,${data}"></body>`);
    await page.locator("#i").evaluate((img: HTMLImageElement) => img.decode());
    const path = new URL(file, TEACHERS_OUT).pathname;
    await page.screenshot({ path });
    toShrink.push(path);
    console.log(`  public/teachers/${file}`);
  }
}

/** Logs whether the emoji page fits the laptop's window: the page, the circle and the "this is you" column. */
async function lobbyFits(page: any, students: number): Promise<void> {
  // No named functions inside page.evaluate: tsx would wrap them in a helper the browser lacks.
  const m = await page.evaluate(() => {
    const [ring, you] = [".picker .ring", ".lobby .you"].map((sel) => Math.round(document.querySelector(sel)!.getBoundingClientRect().bottom));
    return { page: document.documentElement.scrollHeight, window: innerHeight, ring, you };
  });
  console.log(`  student lobby with ${students} at 1366×768: page ${m.page}px tall in a ${m.window}px window; circle ends at ${m.ring}px, the left column at ${m.you}px`);
}

/** One screenshot of the page as it is now (or the whole page), once fonts and redraws settle. */
async function shoot(page: any, name: string, fullPage = false): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  // A full-page shot of a long page would show banding from the fixed body background.
  if (fullPage) await page.addStyleTag({ content: "body { background-attachment: scroll !important; }" });
  await page.waitForTimeout(300);
  const path = new URL(`${name}.png`, OUT).pathname;
  await page.screenshot({ path, fullPage });
  // Shrunk at the end, so a timed moment (the awards step) has time for every shot.
  toShrink.push(path);
  written.push(`${name}.png`);
  console.log(`  ${name}.png`);
}

/**
 * With ImageMagick installed, a screenshot is saved with 256 colours: it looks the same and is about
 * a third of the size, which keeps the folder small in git. Without it, the full-colour file stays.
 */
const MAGICK = ["magick", "convert"].find((cmd) => {
  try {
    return execFileSync(cmd, ["-version"], { encoding: "utf8" }).includes("ImageMagick");
  } catch {
    return false;
  }
});
function shrink(path: string): void {
  if (MAGICK) execFileSync(MAGICK, [path, "-strip", "-colors", "256", `PNG8:${path}`]);
}

/**
 * The same moment in every theme: the host changes the theme (it can change at any time, even
 * during a game), every page follows it, and each page is shot under its name.
 */
async function everyTheme(ctl: Control, shots: [page: any, name: string][]): Promise<void> {
  for (const theme of THEMES) await inTheme(ctl, theme, shots);
  await ctl.settings({ theme: "workshop" });
}

async function inTheme(ctl: Control, theme: string, shots: [page: any, name: string][], prepare?: (page: any) => Promise<void>, fullPage = false): Promise<void> {
  await ctl.settings({ theme });
  for (const [page, name] of shots) {
    await page.waitForFunction((t: string) => document.documentElement.dataset.theme === t, theme, { timeout: WAIT });
    if (prepare) await prepare(page);
    await shoot(page, `${theme}-${name}`, fullPage);
  }
}

/**
 * The host bar on the projector, as when the teacher's mouse has just moved: it hides 2 s after the
 * mouse stops, so it is shown again before each shot. The mouse rests in the top-left corner.
 */
async function showBar(host: any): Promise<void> {
  await host.mouse.move(30 + Math.random() * 10, 30 + Math.random() * 10);
  await host.locator("#hostbar .host-bar:not(.hidden)").waitFor({ timeout: WAIT });
  await sleep(300); // it has slid in
}

/** The same moment with the host bar showing, in every theme. */
async function everyThemeWithBar(ctl: Control, host: any, name: string): Promise<void> {
  for (const theme of THEMES) await inTheme(ctl, theme, [[host, name]], showBar);
  await ctl.settings({ theme: "workshop" });
}

// ---------------------------------------------------------------------------------------------
// Playing Classic: whoever is on plays a word, until a condition holds.

type Players = { bots: Bot[]; pages: Map<string, any> };
const nameOf = (view: any, id: string) => view.players.find((p: any) => p.id === id)?.nickname as string;

/** The player on, as seen by the control view, with the prompt. */
function turn(ctl: Control): { id: string; name: string; prompt: Prompt; key: string } | null {
  const v = ctl.view();
  if (v?.phase !== "playing" || typeof v.mode?.current !== "string" || !v.prompt) return null;
  const id = v.mode.current as string;
  return { id, name: nameOf(v, id), prompt: v.prompt, key: `${id} ${v.prompt.type} ${v.prompt.text}` };
}

async function play(ctl: Control, who: Players, used: Set<string>, word: string): Promise<void> {
  const t = (await until("someone's turn", () => turn(ctl)))!;
  const b = who.bots.find((x) => x.name === t.name);
  if (b) b.send({ t: "submit", word });
  else {
    const page = who.pages.get(t.name);
    await page.fill("#word", word);
    await page.press("#word", "Enter");
  }
  // The turn moves on (a refused word would leave it: then try another).
  const moved = await until("the turn to move on", () => turn(ctl)?.key !== t.key, 3000).catch(() => false);
  if (!moved) await play(ctl, who, used, wordFor(t.prompt, used));
}

async function playUntil(ctl: Control, who: Players, used: Set<string>, done: () => boolean, long = 0): Promise<void> {
  let longLeft = long;
  for (let i = 0; i < 200 && !done(); i++) {
    const t = (await until("someone's turn", () => turn(ctl)))!;
    const word = longLeft-- > 0 ? longWordFor(t.prompt, used) : wordFor(t.prompt, used);
    await play(ctl, who, used, word);
  }
  if (!done()) throw new Error("the game didn't reach the wanted state");
}

const everyoneHasAWord = (ctl: Control) => ctl.view().players.every((p: any) => p.lastWord);

/** A word for the player on, and its first letters, as if they are halfway through typing it. */
function halfTyped(p: Prompt, used: Set<string>): { word: string; typed: string } {
  const word = wordFor(p, used, 7, 9);
  return { word, typed: word.slice(0, Math.max(word.indexOf(p.text.toLowerCase()) + p.text.length, word.length - 2)) };
}

// ---------------------------------------------------------------------------------------------
// The finale's clock on the projector: the page records when its results first appear.

/** When the mid-lap shot is taken, in ms after the results show. */
const FINALE_LAP_SHOT_MS = 3000;

/** In the page: window.__resultsAt, the moment the projector's results first appear. A string: it runs as written. */
const WATCH_RESULTS = `new MutationObserver(() => {
  if (window.__resultsAt === undefined && document.querySelector("#projector main.p-results")) window.__resultsAt = performance.now();
}).observe(document, { childList: true, subtree: true })`;

/**
 * In the page: every animation paused at `ms` after the results showed. Each one is moved by the
 * same amount (each started at its own draw, but all run on the same clock), so the picture is the
 * finale exactly at that time.
 */
const HOLD_AT = (ms: number) => {
  const shift = performance.now() - (window as any).__resultsAt - ms;
  for (const a of document.getAnimations()) {
    a.pause();
    a.currentTime = Number(a.currentTime ?? 0) - shift;
  }
};

/** Waits until `ms` after the projector's results showed. */
async function untilAfterResults(page: any, ms: number): Promise<void> {
  const since = await page.evaluate(() => performance.now() - (window as any).__resultsAt);
  if (!Number.isFinite(since)) throw new Error("the projector's results were not seen");
  if (ms > since) await sleep(ms - since);
}

// ---------------------------------------------------------------------------------------------
// The names: ordinary first names, a few long ones (16 characters is the most allowed).

const CLASS_OF_30 = [
  "Ingrid", "Ola", "Jonas", "Kristian Johnsen", "Emil", "Aisha", "Mats", "Nora", "Filip", "Ella",
  "Oskar", "Maja", "Henrik", "Leah", "Sander", "Emma", "Aleksandra Berg", "Sofie", "Lukas", "Kari",
  "Per", "Ida", "Jakob", "Thea", "Noah", "Amalie", "Elias", "Hedda", "Tobias", "Selma",
];

/**
 * The host page before a room exists (always the Workshop look, as the join page): a first visit,
 * then, once Remember me was ticked, the same computer coming back.
 */
async function hostSignIn(): Promise<void> {
  console.log("Host sign-in");
  const first = await newPage("/host", PROJECTOR);
  await shoot(first, "workshop-28-host-signin");
  // The Create card with Practice room ticked (and the counts line under it), on a teacher's laptop.
  const laptop = await newPage("/host", LAPTOP);
  await laptop.click("#havepass");
  await laptop.check("#practice");
  await shoot(laptop, "workshop-40-host-signin-practice");
  await first.click("#havepass");
  await first.fill("#passcode", PASSCODE);
  await first.check("#remember");
  await first.click("#createbtn");
  await first.locator(".p-code").waitFor({ timeout: WAIT });
  const back = await first.context().newPage();
  await back.goto(SITE + "/host");
  // The room still runs, so this computer is offered Back to room first (polish batch 1).
  await back.locator("#card-back").waitFor({ state: "visible", timeout: WAIT });
  await shoot(back, "workshop-61-host-back-to-room");
  await back.click("#back-new");
  await back.locator("#signin-back").waitFor({ timeout: WAIT });
  await shoot(back, "workshop-29-host-signin-back");
}

/**
 * Room 1: three players in the lobby; then a short game with ghosts to its results: the winner and
 * the awards, "Words we played" (a few dozen words) and Jonas's private "Your game" card (he plays
 * words on his turns and silently while he waits).
 */
async function smallRoom(): Promise<void> {
  console.log("Lobby with 3, ghost, results");
  const { host, code, ctl } = await createRoom();
  const aisha = await joinStudent(code, "Aisha", "workshop-01-student-join");
  const jonas = await joinStudent(code, "Jonas");
  await sleep(1000); // the join pops are over
  await lobbyFits(aisha, 2);
  await everyTheme(ctl, [[aisha, "25-student-lobby-2"]]);
  const bots = [await bot(code, "Ingrid")];
  await host.locator(".seat").nth(2).waitFor({ timeout: WAIT });
  await sleep(1000); // the join pops are over
  await everyTheme(ctl, [[aisha, "02-student-lobby"], [host, "03-projector-lobby"]]);

  // The mouse over the bomb, the Start button: its fuse lights (Workshop only).
  await host.locator("#projector [data-start]").hover();
  await shoot(host, "workshop-33-projector-lobby-hover");
  await host.mouse.move(0, 0);

  // The ⚙ overlay over the lobby, from the corner's More settings (Workshop only).
  await host.click("#projector [data-more]");
  await host.locator("#overlay .ctl").waitFor({ timeout: WAIT });
  await shoot(host, "workshop-18-projector-overlay");
  await host.click("#overlayclose");

  // Four more join, then a quick game: one life, 10-second turns, ghosts, no comebacks.
  for (const name of ["Emil", "Nora", "Oskar", "Sofie"]) bots.push(await bot(code, name));
  await ctl.settings({
    mode: "classic", timerStyle: "visible", turnTime: 10, startLives: 1, maxLives: 1, knockout: "ghost",
    comeback: false, promptTypes: ["contains"], band: "easy", liveTyping: true, exampleAnswers: true,
  });
  await ctl.cmd({ cmd: "start" });
  await host.evaluate(WATCH_RESULTS);

  // Ingrid always answers, and wins. Jonas answers until Aisha's ghost screen is taken and the class
  // has played enough words for the wall, and answers silently on a few of the others' turns. The
  // others let the bomb go off; once out, the computer players answer each prompt as ghosts.
  const WALL_WORDS = 36;
  const SILENT_WORDS = 3;
  let silentLeft = SILENT_WORDS;
  let played = 0; // words played on a turn: the wall's words
  const used = new Set<string>();
  const ghostAnswered = new Map<string, string>();
  let jonasPlays = true;
  let lastKey = "";
  let longWords = 1;
  let ghostShotDone = false;
  let sparkShotDone = false;
  const deadline = Date.now() + 180_000;
  while (ctl.view().phase !== "results") {
    if (Date.now() > deadline) throw new Error("the small game didn't end");
    const t = turn(ctl);
    if (!t || t.key === lastKey) {
      await sleep(50);
      continue;
    }
    lastKey = t.key;
    for (const b of bots) {
      const me = b.view()?.me;
      if (me?.activity && ghostAnswered.get(b.name) !== t.key) {
        ghostAnswered.set(b.name, t.key);
        b.send({ t: "submit", word: wordFor(t.prompt, used) });
      }
    }
    // Batch 11: knocked out, Aisha clicks through "You're out!" to her ghost screen.
    if (!ghostShotDone && (await aisha.locator("main.knocked .out-button").count()) > 0) {
      await aisha.click("main.knocked .out-button");
      await aisha.locator("main.ghost").waitFor({ timeout: WAIT });
    }
    // Aisha's ghost screen, once she is out: she answers as a ghost early in someone else's turn.
    if (!ghostShotDone && (await aisha.locator("main.ghost").count()) > 0) {
      await sleep(1500); // a turn can start with an explosion: let it finish
      if (turn(ctl)?.key !== t.key) continue;
      await aisha.fill("#word", wordFor(t.prompt, used));
      await aisha.press("#word", "Enter");
      await aisha.locator(".result.good").waitFor({ timeout: WAIT });
      await everyTheme(ctl, [[aisha, "12-student-ghost"]]);
      ghostShotDone = true;
    }
    if (jonasPlays && ghostShotDone && played >= WALL_WORDS) jonasPlays = false;
    // Jonas answers silently while someone else is on (Ingrid, so the turn doesn't move on meanwhile).
    if (silentLeft > 0 && t.name === "Ingrid" && (await jonas.locator("main.waiting").count()) > 0) {
      const score = (await jonas.locator(".corner .score").textContent()) ?? "";
      await jonas.fill("#word", wordFor(t.prompt, used, 6, 11));
      await jonas.press("#word", "Enter");
      const ok = await jonas.waitForFunction((s: string) => document.querySelector(".corner .score")?.textContent !== s, score, { timeout: 3000 }).then(() => true, () => false);
      if (ok) silentLeft--;
      // The first silent answer's spark on Jonas's seat, part-way through its 0.7 s (Workshop only).
      if (ok && !sparkShotDone) {
        const seen = await host.locator("#projector .seat > .spark").first().waitFor({ state: "attached", timeout: 1000 }).then(() => true, () => false);
        if (seen) {
          await shoot(host, "workshop-23-projector-spark");
          sparkShotDone = true;
        }
      }
    }
    if (t.name === "Ingrid" || (t.name === "Jonas" && jonasPlays)) {
      await sleep(900); // the arrow's swing, so the turns don't fly past
      if (turn(ctl)?.key !== t.key) continue;
      const word = longWords-- > 0 ? longWordFor(t.prompt, used) : wordFor(t.prompt, used);
      if (t.name === "Ingrid") bots[0].send({ t: "submit", word });
      else {
        await jonas.fill("#word", word);
        await jonas.press("#word", "Enter");
      }
      played++;
    }
  }
  if (!ghostShotDone) console.warn("  Aisha was never a ghost during the game: no ghost screenshot");
  if (!sparkShotDone) console.warn("  no spark was caught on the projector: no spark screenshot");
  if (silentLeft > 0) console.warn(`  Jonas answered only ${SILENT_WORDS - silentLeft} of ${SILENT_WORDS} words silently`);
  await host.locator(".p-results.step-awards").waitFor({ timeout: WAIT });
  // The finale: the fuse part-way round, 3 s after the results show (Workshop only), held still.
  await untilAfterResults(host, FINALE_LAP_SHOT_MS - 300);
  await host.evaluate(HOLD_AT, FINALE_LAP_SHOT_MS);
  await shoot(host, "workshop-27-projector-finale-lap");
  // On again from there; one already over stays paused at its end (play() would start it again).
  await host.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (a.playState === "paused" && Number(a.currentTime) < Number(a.effect?.getComputedTiming().endTime ?? 0)) a.play();
    }
  });
  // Its end picture, with the top three and the award cards: the awards step lasts 21.5 s with
  // places, so there is time for every theme. Jonas's card stays through both steps.
  await untilAfterResults(host, FINALE.END + 500);
  await everyTheme(ctl, [[host, "13-projector-results"]]);
  // The same with the host bar at the top, as when Roy moves the mouse.
  await everyThemeWithBar(ctl, host, "31-projector-results-bar");
  await host.mouse.move(0, 0);
  if (ctl.view().results?.step !== "awards") console.warn("  the wall came before every awards shot was taken");
  await ctl.cmd({ cmd: "showWords" });
  await host.locator(".p-results.step-words .r-word").first().waitFor({ timeout: WAIT });
  await sleep(500);
  console.log(`  the wall has ${ctl.view().words?.length ?? "?"} words`);
  await everyTheme(ctl, [[host, "21-projector-results-words"], [jonas, "14-student-results"]]);

  // The control panel on the results, with Show words (done) and Copy words (Workshop only).
  const panel = await newPage("/control", LAPTOP);
  await panel.fill("#code", code);
  await panel.fill("#passcode", PASSCODE);
  await panel.click("#controlbtn");
  await panel.locator("[data-copy-words]").waitFor({ timeout: WAIT });
  await shoot(panel, "workshop-22-control-results", true);
}

/** Room 2: the usual class of 15, playing Classic. Then the Workshop-only extras. */
async function classOf15(): Promise<void> {
  console.log("Classic with 15");
  const { host, code, ctl } = await createRoom();
  const names = CLASS_OF_30.filter((n) => n !== "Thea" && n !== "Kristian Johnsen").slice(0, 13);
  const bots: Bot[] = [];
  for (const n of names.slice(0, 7)) bots.push(await bot(code, n));
  const thea = await joinStudent(code, "Thea");
  for (const n of names.slice(7)) bots.push(await bot(code, n));
  const kristian = await joinStudent(code, "Kristian Johnsen");
  await host.locator(".seat").nth(14).waitFor({ timeout: WAIT });
  await sleep(1000);
  await lobbyFits(thea, 15);
  await everyTheme(ctl, [[thea, "26-student-lobby-15"]]);
  await ctl.settings({ mode: "classic", timerStyle: "visible", turnTime: 60, startLives: 3, maxLives: 3, promptTypes: ["contains"], band: "hard", liveTyping: true });
  await ctl.cmd({ cmd: "start" });

  // One lap, so every seat has a last word; then it's Thea's turn and she is typing.
  const who: Players = { bots, pages: new Map([["Thea", thea], ["Kristian Johnsen", kristian]]) };
  const used = new Set<string>();
  await playUntil(ctl, who, used, () => everyoneHasAWord(ctl) && turn(ctl)?.name === "Thea", 1);
  const t = turn(ctl)!;
  const { word: theasWord, typed } = halfTyped(t.prompt, used);
  await thea.locator("main.turn-on").waitFor({ timeout: WAIT });
  await thea.locator("#word").pressSequentially(typed, { delay: 40 });
  await host.locator(".spotlight").waitFor({ timeout: WAIT });
  await sleep(800);
  await everyTheme(ctl, [[thea, "06-student-classic-turn"], [kristian, "07-student-classic-waiting"], [host, "08-projector-classic"]]);
  // The host bar at the bottom, as when Roy moves the mouse during the game.
  await everyThemeWithBar(ctl, host, "30-projector-classic-bar");
  await host.mouse.move(0, 0);
  await drawnScreens(structuredClone(bots[0].view()));

  // Paused.
  await ctl.cmd({ cmd: "pause" });
  await host.locator(".p-paused").waitFor({ timeout: WAIT });
  await shoot(host, "workshop-17-projector-paused");
  await ctl.cmd({ cmd: "resume" });
  await host.locator(".p-paused").waitFor({ state: "detached", timeout: WAIT });

  // Thea plays her word; the next player lets the bomb run down: the last seconds, then the explosion.
  await play(ctl, who, used, theasWord);
  const next = (await until("the next turn", () => turn(ctl)))!;
  const endsAt = Date.now() + Number(ctl.view().bombRemainingMs ?? 60_000);
  if (who.pages.has(next.name)) console.warn(`  ${next.name} is a browser student; the countdown runs down anyway`);
  await sleep(Math.max(0, endsAt - Date.now() - 2300));
  await shoot(host, "workshop-15-projector-urgent");
  await until("the explosion", () => turn(ctl)?.key !== next.key || ctl.view().examples?.length, 10_000);
  await sleep(150);
  await shoot(host, "workshop-16-projector-explosion");
}

/**
 * Screens drawn from a copy of a live player's view with the real renderer, on a fresh laptop page
 * that has no connection, in each theme: the out screen (with Just watch), and batch 11's moments,
 * held part-way (each moment's CSS runs from its elapsed time): the heart breaking in the box, "You're
 * out!" as a ghost and with Just watch, and the comeback.
 */
async function drawnScreens(live: any): Promise<void> {
  const mine = (over: object) => live.players.map((p: any) => (p.id === live.me.id ? { ...p, ...over } : p)); // their seat too
  const out = { ...live, players: mine({ alive: false, lives: 0 }), me: { ...live.me, alive: false, lives: 0, isOn: false } };
  delete out.me.activity;
  const ghost = { ...out, me: { ...out.me, activity: { ghostPoints: 0, streak: 0, comebackOn: true, comebackAvailable: true, comebackStreak: 3 } } };
  const oneHeart = { ...live, players: mine({ alive: true, lives: 1 }), me: { ...live.me, alive: true, lives: 1, isOn: false } };
  // Part B: every bonus letter used at full hearts (saved), and a bonus heart arriving (2 to 3), "+1" in the box and on the seat.
  const letters: string[] = live.me.bonusLetters ?? [];
  const saved = { ...live, players: mine({ alive: true, lives: 3 }), me: { ...live.me, alive: true, lives: 3, isOn: false, bonusLeft: [], bonusSaved: true } };
  const gained = { ...live, players: mine({ alive: true, lives: 3 }), me: { ...live.me, alive: true, lives: 3, isOn: false, bonusLeft: [...letters] } };
  const shots: [name: string, view: any, ui: object][] = [
    ["24-student-out", out, {}],
    ["34-student-knocked-out", ghost, { out: { lead: false } }],
    ["35-student-knocked-out-watch", out, { out: { lead: false } }],
    ["36-student-heart-break", oneHeart, { maxLives: 3, heartBreak: 450 }],
    ["37-student-comeback", oneHeart, { maxLives: 3, comeback: 1650 }],
    ["43-student-bonus-saved", saved, { maxLives: 3 }],
    ["44-student-bonus-heart", gained, { maxLives: 3, heartUp: 250, heartUpsList: [[live.me.id, 250]] }],
  ];
  const page = await newPage("/", LAPTOP);
  for (const theme of THEMES) {
    for (const [name, view, ui] of shots) {
      await page.evaluate(async ({ view, theme, ui }: { view: any; theme: string; ui: object }) => {
        const url = "/app/render-player.js"; // the browser's own copy (a variable, so tsc doesn't look for it)
        const { renderPlayer } = await import(url);
        const { heartUpsList, ...rest } = ui as { heartUpsList?: [string, number][] };
        const moments = heartUpsList ? { ...rest, heartUps: new Map(heartUpsList) } : rest;
        document.getElementById("join")!.hidden = true;
        const game = document.getElementById("game")!;
        game.hidden = false;
        document.documentElement.dataset.theme = theme;
        for (let i = 0, ringAspect = 1; i < 2; i++) {
          game.innerHTML = renderPlayer({ ...view, theme }, { status: "open", countdownMs: null, ringAspect, ...moments });
          const r = game.querySelector(".arena .circle")?.getBoundingClientRect(); // as the page does: again with the oval's real shape
          if (r && r.height > 0) ringAspect = r.width / r.height;
        }
        // Each moment held where it was drawn.
        for (const a of document.getAnimations()) a.pause();
      }, { view, theme, ui });
      await shoot(page, `${theme}-${name}`);
    }
  }
}

/** Room 3: a class of 30. The lobby, Classic on two rings, then Everyone at once. */
async function classOf30(): Promise<void> {
  console.log("Lobby, Classic and Everyone at once with 30");
  const { host, code, ctl } = await createRoom();
  const bots: Bot[] = [];
  for (const n of CLASS_OF_30.slice(0, 29)) bots.push(await bot(code, n));
  const selma = await joinStudent(code, "Selma");
  await host.locator(".seat").nth(29).waitFor({ timeout: WAIT });
  await sleep(1000);
  await lobbyFits(selma, 30);
  await everyTheme(ctl, [[host, "04-projector-lobby-30"], [selma, "05-student-lobby-30"]]);

  // Classic: one lap, so every seat has a word, then someone is typing.
  await ctl.settings({ mode: "classic", timerStyle: "visible", turnTime: 60, startLives: 3, maxLives: 3, promptTypes: ["contains"], band: "hard", liveTyping: true });
  await ctl.cmd({ cmd: "start" });
  const who: Players = { bots, pages: new Map([["Selma", selma]]) };
  const used = new Set<string>();
  await playUntil(ctl, who, used, () => everyoneHasAWord(ctl) && turn(ctl)?.name !== "Selma", 2);
  const t = turn(ctl)!;
  bots.find((b) => b.name === t.name)!.send({ t: "typing", text: halfTyped(t.prompt, used).typed });
  await host.locator(".seat.on .typing").waitFor({ timeout: WAIT });
  await sleep(800);
  await everyTheme(ctl, [[host, "09-projector-classic-30"], [selma, "10-student-classic-30"]]);

  // Everyone at once: a new game; two thirds of the class have answered.
  await ctl.cmd({ cmd: "end" });
  await ctl.cmd({ cmd: "playAgain" });
  await ctl.settings({ mode: "everyone" });
  await ctl.settings({ roundTime: 45 });
  await ctl.cmd({ cmd: "start" });
  const prompt = await until("the first round", () => ctl.view().phase === "playing" && ctl.view().prompt);
  const everyoneUsed = new Set<string>();
  for (const b of bots.slice(0, 20)) {
    b.send({ t: "submit", word: wordFor(prompt, everyoneUsed) });
    await sleep(60);
  }
  await until("20 ticks", () => ctl.view().players.filter((p: any) => p.answered).length >= 20, 5000).catch(() => {});
  await sleep(500);
  await everyTheme(ctl, [[host, "11-projector-everyone-30"]]);
}

// ---------------------------------------------------------------------------------------------

/**
 * Room 4: the control window on a laptop before and during a game on a real setup (Normal), in every
 * theme; and on a phone during the game (Workshop only).
 */
async function controlPanel(): Promise<void> {
  console.log("Control window before and during a game");
  const { host, code, ctl } = await createRoom();
  await bot(code, "Ingrid");
  await bot(code, "Emil");
  await host.locator(".seat").nth(1).waitFor({ timeout: WAIT });
  const panel = await newPage("/control", LAPTOP);
  await panel.fill("#code", code);
  await panel.fill("#passcode", PASSCODE);
  await panel.click("#controlbtn");
  await panel.locator(".ctl", { hasText: "Using: Normal" }).waitFor({ timeout: WAIT });
  for (const theme of THEMES) await inTheme(ctl, theme, [[panel, "32-control-lobby"]], undefined, true);
  await ctl.cmd({ cmd: "start" }); // no settings changed: the room is still on Normal
  await panel.locator('.ctl button[data-cmd="pause"]').waitFor({ timeout: WAIT });
  for (const theme of THEMES) await inTheme(ctl, theme, [[panel, "19-control-laptop"]], undefined, true);
  await ctl.settings({ theme: "workshop" });
  const phone = await newPage("/control", PHONE);
  await phone.fill("#code", code);
  await phone.fill("#passcode", PASSCODE);
  await phone.click("#controlbtn");
  await phone.locator(".ctl", { hasText: "Using: Normal" }).waitFor({ timeout: WAIT });
  await shoot(phone, "workshop-20-control-phone", true);
}

/**
 * Room 5 (Workshop only): the lobby with Random pressed in the corner, then a Random game with
 * "You're next!" on: Thea's laptop in the turn before hers.
 */
async function randomRoom(): Promise<void> {
  console.log("Random order, You're next!");
  const { host, code, ctl } = await createRoom();
  const bots: Bot[] = [];
  for (const n of ["Ingrid", "Emil", "Nora"]) bots.push(await bot(code, n));
  const thea = await joinStudent(code, "Thea");
  await host.locator(".seat").nth(3).waitFor({ timeout: WAIT });
  await sleep(1000);
  await host.click('#projector [data-mode="random"]');
  await host.locator('#projector [data-mode="random"][aria-pressed="true"]').waitFor({ timeout: WAIT });
  await sleep(500);
  await shoot(host, "workshop-38-projector-lobby-random");
  await ctl.settings({ mode: "random", headsUp: true, timerStyle: "visible", turnTime: 60, startLives: 3, maxLives: 3, promptTypes: ["contains"], band: "easy", liveTyping: true });
  await ctl.cmd({ cmd: "start" });
  const who: Players = { bots, pages: new Map([["Thea", thea]]) };
  const used = new Set<string>();
  // Play until it is the turn before Thea's (her laptop says "You're next!").
  for (let i = 0; i < 40; i++) {
    if ((await thea.locator(".next-up").count()) > 0) break;
    await play(ctl, who, used, wordFor((await until("a turn", () => turn(ctl)))!.prompt, used));
    await sleep(300);
  }
  await thea.locator(".next-up").waitFor({ timeout: WAIT });
  await sleep(500);
  await shoot(thea, "workshop-39-student-youre-next");
}

/**
 * The teacher side (Workshop only): the host link's welcome (steps closed and open) and the Create
 * card on a laptop, the demo strip on the projector, the name box on the waiting screen, and the
 * control panel on a phone with Sudden death armed (that one is in suddenDeath()).
 */
async function teacherSide(): Promise<void> {
  console.log("Host link, welcome, Create card, demo, name box");
  const laptop = await newPage(`/host#${DEV_LINK_SECRET}`, LAPTOP);
  await laptop.locator("#welcome-heading").waitFor({ timeout: WAIT });
  await shoot(laptop, "workshop-51-host-welcome");
  await laptop.click("#steps summary");
  await laptop.locator("#steps[open]").waitFor({ timeout: WAIT });
  await shoot(laptop, "workshop-52-host-welcome-steps");
  // Create a room from the welcome card, then come back to /host on the same (now remembered) computer.
  await laptop.click("#welcome-create");
  await laptop.locator("#card-create").waitFor({ state: "visible", timeout: WAIT });
  await shoot(laptop, "workshop-53-host-create-card");

  // The demo, on the projector: the strip with its two buttons, and the computer players round the bomb.
  const demo = await newPage(`/host#${DEV_LINK_SECRET}`, PROJECTOR);
  await demo.click("#welcome-demo");
  await demo.locator(".p-demo").waitFor({ timeout: WAIT });
  await demo.locator("#projector [data-seat]").nth(5).waitFor({ timeout: WAIT });
  await sleep(1500); // the join pops are over
  await shoot(demo, "workshop-54-projector-demo");
  // The same demo during a game: the strip stays in the top right corner, clear of the seats.
  await demo.click("#projector [data-start]");
  await demo.locator(".p-classic").waitFor({ timeout: WAIT });
  await sleep(2500);
  await shoot(demo, "workshop-60-projector-demo-game");

  // The name box: a click on a seat on the waiting screen.
  const { host, code } = await createRoom();
  for (const n of ["Ingrid", "Emil", "Nora"]) await bot(code, n);
  await host.locator("#projector [data-seat]").nth(2).waitFor({ timeout: WAIT });
  await sleep(1200);
  await host.locator("#projector [data-seat]").nth(1).click();
  await host.locator("[data-name-box]").waitFor({ timeout: WAIT });
  await shoot(host, "workshop-55-projector-name-box");
}

/** The For teachers page (/teachers) on a laptop and on a phone, closed and with every fold open. */
async function teachersPage(): Promise<void> {
  console.log("For teachers page");
  const laptop = await newPage("/teachers", LAPTOP);
  await laptop.locator("#teachers-logo svg, #teachers-logo *").first().waitFor({ timeout: WAIT });
  await shoot(laptop, "workshop-57-teachers-closed", true);
  await laptop.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
  await shoot(laptop, "workshop-58-teachers-open", true);
  const phone = await newPage("/teachers", PHONE);
  await phone.locator("#teachers-logo svg, #teachers-logo *").first().waitFor({ timeout: WAIT });
  await shoot(phone, "workshop-59-teachers-phone", true);
}

/**
 * The plain counts page (/stats/) on a teacher's laptop, after the rooms above: the dev server
 * counts into its test store, so the class of 15 and the class of 30 are in it.
 */
async function statsPage(): Promise<void> {
  console.log("Stats page");
  const page = await newPage("/stats/", LAPTOP);
  await shoot(page, "workshop-41-stats-signin");
  await page.fill("#statspass", PASSCODE);
  await page.click("#statsbtn");
  await page.locator(".stats-counting").waitFor({ timeout: WAIT });
  await shoot(page, "workshop-42-stats", true);
}

/**
 * Sudden death (part C) with 13 students: the game bar's button, the announcement under the bomb on
 * the projector and a laptop (Workshop only: it shows for 3 s), then the tag and one heart in every theme.
 */
async function suddenDeath(): Promise<void> {
  console.log("Sudden death");
  const { host, code, ctl } = await createRoom();
  const bots: Bot[] = [];
  for (const n of CLASS_OF_30.filter((n) => n !== "Thea").slice(0, 12)) bots.push(await bot(code, n));
  const thea = await joinStudent(code, "Thea");
  await host.locator(".seat").nth(12).waitFor({ timeout: WAIT });
  await ctl.settings({ mode: "classic", timerStyle: "visible", turnTime: 60, startLives: 3, maxLives: 3, liveTyping: true });
  await ctl.cmd({ cmd: "start" });
  await host.locator(".p-classic").waitFor({ timeout: WAIT });
  await sleep(800);
  await everyThemeWithBar(ctl, host, "45-projector-sudden-death-button");
  // The same on a phone: the control panel with the players first and the armed button's time hint.
  const phone = await newPage("/control", PHONE);
  await phone.fill("#code", code);
  await phone.fill("#passcode", PASSCODE);
  await phone.click("#controlbtn");
  await phone.locator('.ctl button[data-cmd="suddenDeath"]').click();
  await phone.locator('.ctl button[data-cmd="suddenDeath"].armed').waitFor({ timeout: WAIT });
  await shoot(phone, "workshop-56-control-phone-sudden-death-armed", true);
  await showBar(host);
  await host.locator('#hostbar button[data-cmd="suddenDeath"]').click();
  await host.locator('#hostbar button[data-cmd="suddenDeath"].armed').waitFor({ timeout: WAIT });
  await shoot(host, "workshop-46-projector-sudden-death-armed");
  await host.locator('#hostbar button[data-cmd="suddenDeath"]').click();
  await host.locator("#projector .sd-announce").waitFor({ timeout: WAIT });
  await host.mouse.move(0, 0);
  await Promise.all([shoot(host, "workshop-47-projector-sudden-death-announced"), shoot(thea, "workshop-48-student-sudden-death-announced")]);
  await host.locator("#projector .sd-announce").waitFor({ state: "detached", timeout: WAIT });
  await everyTheme(ctl, [[host, "49-projector-sudden-death"], [thea, "50-student-sudden-death"]]);
}

// ---------------------------------------------------------------------------------------------
// Groups: 2 to 4 circles, each with its own bomb, then the final.

type Turn = { id: string; name: string; prompt: Prompt; key: string };

/** Everyone on in the control view: one per open circle while the circles play, else the one bomb's. */
function turnsOf(ctl: Control): Turn[] {
  const v = ctl.view();
  if (v?.phase !== "playing") return [];
  if (!Array.isArray(v.tables)) return turn(ctl) && typeof v.startsInMs !== "number" ? [turn(ctl)!] : [];
  return v.tables
    .filter((t: any) => typeof t.mode?.current === "string" && t.prompt && typeof t.startsInMs !== "number")
    .map((t: any) => ({ id: t.mode.current, name: nameOf(v, t.mode.current), prompt: t.prompt, key: `${t.id} ${t.mode.current} ${t.prompt.type} ${t.prompt.text}` }));
}

/**
 * In the background, whoever is on at each circle (and in the final) plays a word, if `answers` says
 * so; a refused word is tried again with another after 2.5 s. `stop()` ends it; `played` counts the words.
 */
function autoplay(ctl: Control, who: Players, used: Set<string>, answers: (name: string) => boolean = () => true) {
  let on = true;
  let played = 0;
  const tried = new Map<string, number>();
  const loop = (async () => {
    while (on) {
      for (const t of turnsOf(ctl)) {
        if (!on || !answers(t.name)) continue;
        const at = tried.get(t.key);
        if (at !== undefined && Date.now() - at < 2500) continue;
        tried.set(t.key, Date.now());
        const word = wordFor(t.prompt, used);
        const b = who.bots.find((x) => x.name === t.name);
        if (b) b.send({ t: "submit", word });
        else {
          const page = who.pages.get(t.name);
          if (!page) continue;
          await page.fill("#word", word);
          await page.press("#word", "Enter");
        }
        played++;
      }
      await sleep(60);
    }
  })();
  return { played: () => played, stop: async () => { on = false; await loop; } };
}

/** The circle (table) a student sits at, from the control view while the circles play. */
const circleOf = (ctl: Control, id: string): any => (ctl.view().tables ?? []).find((t: any) => (t.mode?.seats ?? []).includes(id));
const idOf = (ctl: Control, name: string): string => ctl.view().players.find((p: any) => p.nickname === name)!.id;

/** One Groups game until every student has played a word; the bombs then wait (60 s turns) for the shots. */
async function groupsLap(ctl: Control, who: Players, groups: string): Promise<void> {
  await ctl.settings({ mode: "groups", groups, timerStyle: "visible", turnTime: 60, startLives: 2, maxLives: 3, promptTypes: ["contains"], band: "normal", liveTyping: true, exampleAnswers: true });
  await ctl.cmd({ cmd: "start" });
  const used = new Set<string>();
  const play = autoplay(ctl, who, used);
  await until("every student's first word", () => ctl.view().phase === "playing" && everyoneHasAWord(ctl), 120_000);
  await play.stop();
  await sleep(1500); // the last word's moment is over
}

/**
 * Room 6: Groups with 25 students (Thea on a laptop). The lobby needing 3 more, then with the setup
 * line; More settings for Groups; the circles with 2, 3 and 4 bombs; the control panel by group; and
 * Thea's laptop in her circle while a classmate types. Every theme.
 */
async function groupsRoom(): Promise<void> {
  console.log("Groups with 25: lobby, More settings, 2, 3 and 4 circles, control panel, laptop");
  const { host, code, ctl } = await createRoom();
  await ctl.settings({ mode: "groups" });
  const names = CLASS_OF_30.filter((n) => n !== "Thea");
  const bots: Bot[] = [];
  for (const n of names.slice(0, 9)) bots.push(await bot(code, n));
  await host.locator(".seat").nth(8).waitFor({ timeout: WAIT });
  await host.locator("#projector [data-start]", { hasText: "NEEDS 3 MORE" }).waitFor({ timeout: WAIT });
  await sleep(1000);
  await everyTheme(ctl, [[host, "62-projector-lobby-groups-needs"]]);

  const thea = await joinStudent(code, "Thea");
  for (const n of names.slice(9, 24)) bots.push(await bot(code, n));
  await host.locator(".seat").nth(24).waitFor({ timeout: WAIT });
  await host.locator("#projector", { hasText: "3 groups · final at 8" }).waitFor({ timeout: WAIT });
  await sleep(1000);
  await everyTheme(ctl, [[host, "63-projector-lobby-groups"]]);

  // More settings, opened from the lobby's corner, scrolled to Groups' own three.
  await host.click("#projector [data-more]");
  await host.locator("#overlay .ctl").waitFor({ timeout: WAIT });
  const openMore = async (page: any) => {
    const more = page.locator("#overlay details.more");
    if (!(await more.evaluate((d: HTMLDetailsElement) => d.open))) await page.click("#overlay details.more > summary");
    await page.locator("#overlay", { hasText: "Final hearts" }).waitFor({ timeout: WAIT });
    await page.locator("#overlay details.more").getByText("Final hearts", { exact: false }).first().scrollIntoViewIfNeeded();
  };
  for (const theme of THEMES) await inTheme(ctl, theme, [[host, "64-projector-more-settings-groups"]], openMore);
  await ctl.settings({ theme: "workshop" });
  await host.click("#overlayclose");

  const who: Players = { bots, pages: new Map([["Thea", thea]]) };
  // Two circles; and the control panel by group, on a laptop.
  await groupsLap(ctl, who, "2");
  await everyTheme(ctl, [[host, "66-projector-groups-2"]]);
  const panel = await newPage("/control", LAPTOP);
  await panel.fill("#code", code);
  await panel.fill("#passcode", PASSCODE);
  await panel.click("#controlbtn");
  await panel.locator(".ctl-group").first().waitFor({ timeout: WAIT });
  for (const theme of THEMES) await inTheme(ctl, theme, [[panel, "65-control-groups"]], undefined, true);
  await ctl.settings({ theme: "workshop" });
  await ctl.cmd({ cmd: "end" });
  await ctl.cmd({ cmd: "playAgain" });

  // Three circles, and Thea's laptop: a classmate in her circle is on and typing.
  await groupsLap(ctl, who, "3");
  const theaId = idOf(ctl, "Thea");
  if (circleOf(ctl, theaId)?.mode?.current === theaId) {
    const t = turnsOf(ctl).find((x) => x.id === theaId)!;
    await thea.fill("#word", wordFor(t.prompt, new Set()));
    await thea.press("#word", "Enter");
    await until("Thea's turn to pass", () => circleOf(ctl, theaId)?.mode?.current !== theaId);
    await sleep(1500);
  }
  const mine = turnsOf(ctl).find((x) => circleOf(ctl, theaId)?.mode?.current === x.id)!;
  bots.find((b) => b.name === mine.name)!.send({ t: "typing", text: halfTyped(mine.prompt, new Set()).typed });
  await thea.locator(".spotlight").waitFor({ timeout: WAIT });
  await sleep(800);
  await everyTheme(ctl, [[host, "67-projector-groups-3"], [thea, "68-student-groups-circle"]]);
  await ctl.cmd({ cmd: "end" });
  await ctl.cmd({ cmd: "playAgain" });

  // Four circles.
  await groupsLap(ctl, who, "4");
  await everyTheme(ctl, [[host, "69-projector-groups-4"]]);
}

/**
 * Room 7: Groups with 12 (Thea on a laptop): one heart each and 12 s turns. Thea's classmates let
 * their bombs go off, so she is through to the final and watches the other circle. Then the host
 * starts the final now: the changeover (about 4 s: Workshop on the laptop, as many themes as fit on
 * the projector), and the final with its tag while a finalist types.
 */
async function groupsFinal(): Promise<void> {
  console.log("Groups with 12: through to the final, the changeover and the final");
  const { host, code, ctl } = await createRoom();
  const bots: Bot[] = [];
  for (const n of CLASS_OF_30.filter((n) => n !== "Thea").slice(0, 11)) bots.push(await bot(code, n));
  const thea = await joinStudent(code, "Thea");
  await host.locator(".seat").nth(11).waitFor({ timeout: WAIT });
  await ctl.settings({ mode: "groups", groups: "2", timerStyle: "visible", turnTime: 12, startLives: 1, maxLives: 1, knockout: "ghost", comeback: false, promptTypes: ["contains"], band: "easy", liveTyping: true });
  await ctl.cmd({ cmd: "start" });
  const theaId = await until("Thea's circle", () => ctl.view().tables && idOf(ctl, "Thea"));
  const mates = new Set<string>((circleOf(ctl, theaId)?.mode?.seats ?? []).filter((id: string) => id !== theaId).map((id: string) => nameOf(ctl.view(), id)));
  const who: Players = { bots, pages: new Map([["Thea", thea]]) };
  const used = new Set<string>();
  let play = autoplay(ctl, who, used, (name) => !mates.has(name));
  await thea.locator(".through-note").waitFor({ timeout: 180_000 });
  await sleep(1500);
  await everyTheme(ctl, [[thea, "70-student-groups-through"], [host, "71-projector-groups-through"]]);
  await play.stop();

  // Start the final now: the changeover.
  await ctl.cmd({ cmd: "startFinal" });
  await Promise.all([host, thea].map((p) => p.locator(".final-announce").first().waitFor({ timeout: WAIT })));
  await sleep(400); // popped in
  await Promise.all([shoot(host, "workshop-72-projector-changeover"), shoot(thea, "workshop-73-student-changeover")]);
  for (const theme of THEMES.filter((t) => t !== "workshop")) {
    await ctl.settings({ theme });
    await host.waitForFunction((t: string) => document.documentElement.dataset.theme === t, theme, { timeout: WAIT });
    if ((await host.locator(".final-announce").count()) === 0) {
      console.warn(`  the changeover ended before the ${theme} shot`);
      break;
    }
    await shoot(host, `${theme}-72-projector-changeover`);
  }
  await ctl.settings({ theme: "workshop" });

  // The final: a lap of words, then a finalist other than Thea types.
  await host.locator(".final-announce").waitFor({ state: "detached", timeout: WAIT });
  play = autoplay(ctl, who, used);
  const finalists = (ctl.view().mode?.finalists ?? []).length;
  await until("a lap of the final", () => play.played() >= finalists + 1, 120_000);
  await play.stop();
  let t = (await until("a finalist's turn", () => turnsOf(ctl)[0]))!;
  if (t.name === "Thea") {
    await thea.fill("#word", wordFor(t.prompt, used));
    await thea.press("#word", "Enter");
    t = (await until("the next finalist", () => turnsOf(ctl).find((x) => x.key !== t.key)))!;
  }
  await sleep(1200);
  bots.find((b) => b.name === t.name)!.send({ t: "typing", text: halfTyped(t.prompt, used).typed });
  await host.locator("#projector .spotlight").waitFor({ timeout: WAIT });
  await sleep(500);
  await everyTheme(ctl, [[host, "74-projector-final"]]);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const pw = await import(PLAYWRIGHT!);
  try {
    // Inside the try, so a failed start still closes whatever did start.
    browser = await pw.chromium.launch();
    server = await startDevServer(0);
    await hostSignIn();
    await smallRoom();
    await classOf15();
    await classOf30();
    await controlPanel();
    await randomRoom();
    await suddenDeath();
    await groupsRoom();
    await groupsFinal();
    await statsPage();
    await teacherSide();
    await teacherPictures();
    await teachersPage();
  } finally {
    for (const ws of sockets) ws.close();
    await Promise.all(contexts.map((c) => c.close().catch(() => {})));
    await browser?.close();
    await server?.close();
  }
  for (const path of toShrink) shrink(path);
  // A screenshot this script wrote on an earlier run under a name it no longer uses is removed.
  // Other files in the folder are left alone.
  const keep = new Set(written);
  const ownName = new RegExp(`^(${THEMES.join("|")})-\\d\\d-[a-z0-9-]+\\.png$`);
  for (const f of readdirSync(OUT)) if (ownName.test(f) && !keep.has(f)) rmSync(new URL(f, OUT));
  console.log(`${written.length} screenshots in docs/screenshots/${MAGICK ? "" : " (full colour: ImageMagick isn't installed)"}`);
}

await main();
process.exit(0);
