// Throwaway: the host sign-in page drawn on the real join page's layout.
import { startDevServer } from "/home/user/BombGame/scripts/dev-server.ts";
import { findPlaywright } from "/home/user/BombGame/scripts/playwright-path.ts";
const OUT = process.argv[2];
const SCALE = Number(process.env.SCALE ?? 1);
const pw = await import(findPlaywright()!);
const browser = await pw.chromium.launch();
const server = await startDevServer(0);
const CSS = `
.hs-check { display: flex; align-items: center; gap: 12px; margin: 0 0 clamp(14px, 3.4vh, 24px); font-size: clamp(16px, 2.7vh, 19px); font-weight: 400; }
.hs-box { flex: none; width: 28px; height: 28px; border-radius: 8px; border: 3px solid var(--tile-ink); background: var(--spark); display: grid; place-items: center; box-shadow: 0 0 0 2px color-mix(in srgb, var(--muted) 60%, transparent); }
.hs-box.off { background: transparent; border-color: color-mix(in srgb, var(--muted) 80%, transparent); box-shadow: none; }
.hs-box svg { width: 16px; height: 16px; }
.hs-links { display: flex; justify-content: space-between; gap: 12px; margin: clamp(14px, 3vh, 22px) 2px 0; font-size: clamp(15px, 2.4vh, 17px); }
.hs-links span { white-space: nowrap; color: var(--names); text-decoration: underline; text-underline-offset: 0.25em; text-decoration-color: color-mix(in srgb, var(--muted) 80%, transparent); }
.hs-links span.q { color: var(--muted); }
.hs-h { font-family: var(--font-display); font-weight: 800; font-size: clamp(26px, 5vh, 34px); margin: 4px 0 6px !important; line-height: 1.1; }
.hs-p { color: var(--muted); font-size: clamp(16px, 2.7vh, 19px); margin: 0 0 clamp(16px, 4vh, 28px); }
#join #nick.pass { letter-spacing: 0.22em; }
.hs-tag { display: inline-block; font-family: var(--font-display); font-weight: 800; font-size: clamp(13px, 2.1vh, 15px); letter-spacing: 0.1em; text-transform: uppercase; color: var(--tile-ink); background: var(--tile); border-radius: 999px; padding: 4px 12px 5px; margin: 0 0 clamp(10px, 2.4vh, 16px); }
`;
const TICK = `<svg viewBox="0 0 16 16"><path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="#2B1D10" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const FIRST = `<span class="hs-tag">For teachers</span>
<div class="join-label"><label>Host passcode</label></div>
<input id="nick" class="pass" type="text" value="••••••••">
<div class="hs-check"><span class="hs-box">${TICK}</span>Remember me on this computer</div>
<button id="joinbtn" type="button">Create a room</button>
<div class="hs-links"><span>Reconnect to a running room</span><span class="q">Join as a player</span></div>`;
const BACK = `<span class="hs-tag">For teachers</span>
<h2 class="hs-h">Welcome back</h2>
<p class="hs-p">This computer is remembered, so you don't need the passcode.</p>
<button id="joinbtn" type="button">Create a room</button>
<div class="hs-links"><span>Reconnect to a running room</span><span class="q">Forget this computer</span></div>`;
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: SCALE });
  const page = await ctx.newPage();
  await page.goto(server.url + "/");
  await page.waitForSelector("#joinbomb *");
  await page.addStyleTag({ content: CSS });
  for (const [name, html] of [["h-signin-first", FIRST], ["h-signin-back", BACK]] as const) {
    await page.evaluate(({ html }: { html: string }) => {
      document.querySelector(".join-card")!.innerHTML = html;
      document.querySelector(".join-line")!.textContent = "Open this page on the screen the class can see.";
      (document.activeElement as HTMLElement | null)?.blur();
    }, { html });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${name}.jpg`, type: "jpeg", quality: 90 });
    console.log(name);
  }
} finally {
  await browser.close();
  await server.close();
}
