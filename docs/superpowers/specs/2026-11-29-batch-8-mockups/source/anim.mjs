// Record a mockup's animation as numbered frames, by stepping every animation's clock by hand.
import { createRequire } from "node:module";
import { mkdirSync, rmSync } from "node:fs";
const { chromium } = createRequire("/opt/")("playwright");
const [name, totalMs = "4600", stepMs = "70"] = process.argv.slice(2);
const dir = `out/frames-${name}`;
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1366, height: 700 }, deviceScaleFactor: 1 })).newPage();
await page.goto(`http://localhost:4599/mock/${name}.html?anim`);
await page.waitForSelector(".anim");
await page.evaluate(() => document.fonts.ready);
let n = 0;
for (let t = 0; t <= Number(totalMs); t += Number(stepMs)) {
  await page.evaluate((ms) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = ms; } }, t);
  await page.screenshot({ path: `${dir}/f${String(n++).padStart(4, "0")}.png` });
}
console.log(dir, n, "frames");
await b.close();
