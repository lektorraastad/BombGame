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

async function apply(page: any, v: any, base: string, n: number) {
  await page.evaluate(async ({ css, html, bomb, rootClass }: any) => {
    document.getElementById("hx-style")?.remove();
    document.getElementById("hx-root")?.remove();
    document.documentElement.classList.remove("st-hover");
    if (rootClass) document.documentElement.classList.add(rootClass);
    const s = document.createElement("style");
    s.id = "hx-style";
    s.textContent = css;
    document.head.append(s);
    const d = document.createElement("div");
    d.id = "hx-root";
    d.innerHTML = html;
    document.body.append(d);
    if (bomb) {
      const { renderBomb } = await import("/app/bomb.js");
      const c = document.querySelector("#projector .circle-centre")!;
      c.innerHTML = renderBomb({ lit: bomb.lit, arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null }, bomb.inner);
    }
  }, { css: base + v.css, html: v.html(n), bomb: v.bomb ?? null, rootClass: v.rootClass ?? null });
  await page.waitForTimeout(400);
  if (v.after) await page.evaluate(v.after);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
}

const shot = async (page: any, name: string) => {
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: "jpeg", quality: 90 });
  console.log(`  ${name}.jpg`);
};

try {
  const { BASE_CSS, shots } = await import(new URL("./v2.mjs", import.meta.url).href);
  const list = shots().filter((v: any) => !ONLY.length || ONLY.some((o) => v.id.startsWith(o)));
  for (const n of [1, 15, 30]) {
    const mine = list.filter((v: any) => v.n === n);
    if (!mine.length) continue;
    const r = await room(n);
    for (const v of mine) {
      await apply(r.host, v, BASE_CSS, n);
      await shot(r.host, v.id);
    }
  }
} finally {
  for (const s of sockets) s.close();
  await browser.close();
  await server.close();
}
