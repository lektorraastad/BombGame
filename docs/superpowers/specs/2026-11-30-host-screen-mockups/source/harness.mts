// Throwaway: draws the host-screen mockups over the real lobby. Run from the repo:
//   npx tsx <this file> <outdir> [variant-id ...]
import { mkdirSync, readFileSync } from "node:fs";
import { startDevServer } from "/home/user/BombGame/scripts/dev-server.ts";
import { findPlaywright } from "/home/user/BombGame/scripts/playwright-path.ts";

const OUT = process.argv[2];
const ONLY = process.argv.slice(3);
mkdirSync(OUT, { recursive: true });
const SITE = "https://wordfire.netlify.app";
const SCALE = Number(process.env.SCALE ?? 1);
const NAMES = [
  "Ingrid", "Ola", "Jonas", "Kristian Johnsen", "Emil", "Aisha", "Mats", "Nora", "Filip", "Ella",
  "Oskar", "Maja", "Henrik", "Leah", "Sander", "Emma", "Aleksandra Berg", "Sofie", "Lukas", "Kari",
  "Per", "Ida", "Jakob", "Thea", "Noah", "Amalie", "Elias", "Hedda", "Tobias", "Selma",
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

delete process.env.HOST_PASSCODE;
const pw = await import(findPlaywright()!);
const browser = await pw.chromium.launch();
const server = await startDevServer(0);
const wsUrl = server.url.replace(/^http/, "ws") + "/api/ws";
const sockets: WebSocket[] = [];

function sock(first: object): Promise<{ ws: WebSocket; view: () => any }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    sockets.push(ws);
    let view: any = null;
    ws.addEventListener("open", () => ws.send(JSON.stringify(first)));
    ws.addEventListener("error", reject);
    ws.addEventListener("message", (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.t === "view") {
        view = m.view;
        resolve({ ws, view: () => view });
      } else if (m.t === "error") reject(new Error(m.reason));
    });
  });
}

async function newPage(path: string, viewport = { width: 1920, height: 1080 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SCALE });
  await ctx.route(`${SITE}/**`, async (route: any) => {
    const u = new URL(route.request().url());
    const response = await route.fetch({ url: server.url + u.pathname + u.search });
    await route.fulfill({ response });
  });
  await ctx.routeWebSocket(`${SITE.replace(/^https/, "wss")}/api/ws`, (page: any) => {
    const up = new WebSocket(wsUrl);
    const queue: string[] = [];
    up.addEventListener("open", () => queue.splice(0).forEach((m) => up.send(m)));
    up.addEventListener("message", (ev) => { try { page.send(String(ev.data)); } catch { /* gone */ } });
    up.addEventListener("close", () => page.close().catch(() => {}));
    page.onMessage((m: string | Buffer) => (up.readyState === WebSocket.OPEN ? up.send(String(m)) : queue.push(String(m))));
    page.onClose(() => up.close());
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e: Error) => console.warn(`page error: ${e.message}`));
  await page.goto(SITE + path);
  return page;
}

async function room(n: number) {
  const host = await newPage("/host");
  await host.fill("#passcode", "test");
  await host.click("#createbtn");
  const code = (await host.locator(".p-code").textContent({ timeout: 20000 })).replace(/\s/g, "");
  const bots = [];
  for (const name of NAMES.slice(0, n)) bots.push({ name, ...(await sock({ t: "join", code, token: crypto.randomUUID(), nickname: name })) });
  const ctl = await sock({ t: "control", code, token: crypto.randomUUID(), passcode: "test" });
  await sleep(900); // the seats' pop
  return { host, code, bots, ctl };
}

async function apply(page: any, v: { css: string; html: (n: number) => string; after?: string }, base: string, n: number) {
  await page.evaluate(({ css, html }: { css: string; html: string }) => {
    document.getElementById("hx-style")?.remove();
    document.getElementById("hx-root")?.remove();
    const s = document.createElement("style");
    s.id = "hx-style";
    s.textContent = css;
    document.head.append(s);
    const d = document.createElement("div");
    d.id = "hx-root";
    d.innerHTML = html;
    document.body.append(d);
  }, { css: base + v.css, html: v.html(n) });
  await page.waitForTimeout(500);
  if (v.after) console.log("  after:", JSON.stringify(await page.evaluate(v.after)));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
}

const shot = async (page: any, name: string) => {
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: "jpeg", quality: 90 });
  console.log(`  ${name}.jpg`);
};

try {
  const { BASE_CSS, VARIANTS, PLAYING } = await import(new URL("./variants.mjs", import.meta.url).href);
  const want = (id: string) => !ONLY.length || ONLY.some((o) => id.startsWith(o));
  for (const n of [15, 30]) {
    if (!VARIANTS.some((v: any) => want(v.id))) break;
    const r = await room(n);
    for (const v of VARIANTS) {
      if (!want(v.id)) continue;
      await apply(r.host, v, BASE_CSS, n);
      await shot(r.host, `${v.id}-${n}`);
    }
    if (n === 15 && want(PLAYING.id)) {
      // A short game, so the in-game picture has words in it.
      const known = readFileSync("/home/user/BombGame/data/generated/beginner.txt", "utf8").split("\n").filter((w) => w.length >= 4 && w.length <= 8);
      const used = new Set<string>();
      r.ctl.ws.send(JSON.stringify({ t: "cmd", cmd: "start" }));
      for (let i = 0; i < 9; i++) {
        await sleep(700);
        const v = r.ctl.view();
        const cur = v?.mode?.current;
        const p = v?.prompt;
        if (!cur || !p) continue;
        const name = v.players.find((x: any) => x.id === cur)?.nickname;
        const b = r.bots.find((x) => x.name === name);
        const t = p.text.toLowerCase();
        const w = known.find((x) => !used.has(x) && (p.type === "contains" ? x.includes(t) : p.type === "starts" ? x.startsWith(t) : x.endsWith(t)));
        if (b && w) {
          used.add(w);
          b.ws.send(JSON.stringify({ t: "submit", word: w }));
        }
      }
      await sleep(1500);
      await apply(r.host, PLAYING, BASE_CSS, n);
      await shot(r.host, `${PLAYING.id}-${n}`);
    }
  }
} finally {
  for (const s of sockets) s.close();
  await browser.close();
  await server.close();
}
