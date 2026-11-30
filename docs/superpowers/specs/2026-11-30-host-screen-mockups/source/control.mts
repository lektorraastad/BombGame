// Throwaway: the control window tidied, drawn over the real control page with CSS and a fixed header.
import { readFileSync } from "node:fs";
import { startDevServer } from "/home/user/BombGame/scripts/dev-server.ts";
import { findPlaywright } from "/home/user/BombGame/scripts/playwright-path.ts";
const OUT = process.argv[2];
const SCALE = Number(process.env.SCALE ?? 1);
const NAMES = ["Ingrid", "Ola", "Jonas", "Kristian Johnsen", "Emil", "Aisha", "Mats", "Nora", "Filip", "Ella", "Oskar", "Maja", "Henrik", "Leah", "Sander"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
delete process.env.HOST_PASSCODE;
const pw = await import(findPlaywright()!);
const browser = await pw.chromium.launch();
const server = await startDevServer(0);
const wsUrl = server.url.replace(/^http/, "ws") + "/api/ws";
const socks: WebSocket[] = [];
function sock(first: object): Promise<{ ws: WebSocket; view: () => any }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl); socks.push(ws); let view: any = null;
    ws.addEventListener("open", () => ws.send(JSON.stringify(first)));
    ws.addEventListener("message", (ev) => { const m = JSON.parse(String(ev.data)); if (m.t === "view") { view = m.view; resolve({ ws, view: () => view }); } else if (m.t === "error") reject(new Error(m.reason)); });
  });
}
const CSS = `
body.controlbody { background-image: none; }
.panelpage { max-width: 1180px; padding: 0 28px 40px; }
.cx-top { position: sticky; top: 0; z-index: 5; background: var(--stage); display: flex; align-items: center; gap: 18px; padding: 16px 28px 14px; border-bottom: 2px solid color-mix(in srgb, var(--muted) 35%, transparent); max-width: 1180px; margin: 0 auto; }
.cx-top .logo { height: 30px; }
.cx-room { font-size: 17px; color: var(--muted); }
.cx-room b { font-family: var(--font-display); font-weight: 800; color: var(--spark); letter-spacing: 0.12em; font-size: 22px; margin-left: 6px; }
.cx-phase { font-family: var(--font-display); font-weight: 800; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; background: var(--tile); color: var(--tile-ink); border-radius: 999px; padding: 4px 11px 5px; }
.cx-acts { margin-left: auto; display: flex; gap: 10px; }
.cx-acts span { font-family: var(--font-display); font-weight: 800; font-size: 17px; border-radius: 12px; padding: 9px 18px 12px; border: 3px solid var(--tile-ink); background: var(--tile); color: var(--tile-ink); box-shadow: inset 0 -4px 0 var(--tile-edge); white-space: nowrap; }
.cx-acts span.go { background: var(--spark); box-shadow: inset 0 -4px 0 color-mix(in srgb, var(--spark) 68%, var(--tile-ink)); }
.cx-acts span.q { background: transparent; color: var(--names); border: 2px solid color-mix(in srgb, var(--muted) 70%, transparent); box-shadow: none; font-family: var(--font-read); font-weight: 600; font-size: 15px; padding: 9px 14px; }
/* Today's header and button rows go: the bar above has the room and the buttons for now. */
.ctl-head, .ctl-buttons { display: none !important; }
.ctl { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); column-gap: 40px; align-items: start; padding-top: 8px; }
.ctl > * { grid-column: 2; }
.ctl > .ctl-form { grid-column: 1; grid-row: 1 / span 6; }
.ctl > .ctl-status { grid-column: 2; grid-row: 1; background: var(--panel); border-radius: 12px; padding: 10px 14px; margin: 14px 0 0; font-size: 18px; }
.ctl-form fieldset.settings, .ctl-form fieldset.look { border: 2px solid color-mix(in srgb, var(--muted) 45%, transparent); background: var(--panel); border-radius: 16px; padding: 10px 18px 16px; }
.ctl-form fieldset.look { order: 2; }
.ctl-form { display: flex; flex-direction: column; }
.ctl-form fieldset.settings { order: 1; }
.ctl h2 { margin-top: 22px; }
.ctl table { font-size: 16px; }
.ctl th, .ctl td { border-bottom-color: color-mix(in srgb, var(--muted) 35%, transparent); padding: 7px 4px; }
.ctl td.name img { width: 24px; height: 24px; vertical-align: -6px; }
/* Rename and Kick only show on the row under the mouse. */
.ctl tr:not(:hover) button.small { visibility: hidden; }
.ctl tr.cx-hot button.small { visibility: visible; }
.ctl .field { margin: 10px 0; }
`;
try {
  for (const phase of ["lobby", "playing"] as const) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: SCALE });
    const page = await ctx.newPage();
    // a room, with its host connection kept open
    const host = await sock({ t: "create", passcode: "test", token: crypto.randomUUID() });
    const code = host.view().code;
    const bots = [];
    for (const n of NAMES) bots.push({ n, ...(await sock({ t: "join", code, token: crypto.randomUUID(), nickname: n })) });
    await page.goto(server.url + "/control");
    await page.fill("#code", code); await page.fill("#passcode", "test"); await page.click("#controlbtn");
    await page.waitForSelector(".ctl");
    if (phase === "playing") {
      host.ws.send(JSON.stringify({ t: "cmd", cmd: "start" }));
      const known = readFileSync("/home/user/BombGame/data/generated/beginner.txt", "utf8").split("\n").filter((w) => w.length >= 4 && w.length <= 8);
      const used = new Set<string>();
      for (let i = 0; i < 6; i++) {
        await sleep(600);
        const v = host.view(); const p = v?.prompt; const cur = v?.mode?.current; if (!p || !cur) continue;
        const name = v.players.find((x: any) => x.id === cur)?.nickname; const b = bots.find((x) => x.n === name);
        const t = p.text.toLowerCase(); const w = known.find((x) => !used.has(x) && x.includes(t));
        if (b && w) { used.add(w); b.ws.send(JSON.stringify({ t: "submit", word: w })); }
      }
      await sleep(800);
    }
    const acts = phase === "lobby"
      ? `<span class="go">▶ Start game</span><span>Lock room</span>`
      : `<span>❚❚ Pause</span><span>Skip letters</span><span>End game</span><span>Lock room</span>`;
    const { renderLogo } = { renderLogo: null } as any;
    await page.evaluate(async ({ css, acts, phase, code }: any) => {
      const { renderLogo } = await import("/app/logo.js");
      const s = document.createElement("style"); s.textContent = css; document.head.append(s);
      const top = document.createElement("div"); top.className = "cx-top";
      top.innerHTML = `${renderLogo("small")}<span class="cx-room">Room<b>${code}</b></span><span class="cx-phase">${phase === "lobby" ? "Waiting to start" : "Playing"}</span><div class="cx-acts">${acts}</div>`;
      document.body.prepend(top);
      const rows = document.querySelectorAll(".ctl tbody tr, .ctl table tr");
      
    }, { css: CSS, acts, phase, code });
    await page.mouse.move(1000, 260); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/ctl-${phase}.jpg`, type: "jpeg", quality: 90 });
    // today's, for comparison
    console.log(phase);
    await ctx.close();
  }
} finally { for (const s of socks) s.close(); await browser.close(); await server.close(); }
