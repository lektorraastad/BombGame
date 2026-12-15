// The tab icon and the link preview picture (the wordfire.no batch): `npm run icons`.
// Drawn in a real browser (Playwright, the same global install the screenshots use) from the game's
// own drawing code, so they always match the game:
//   public/favicon.svg          the bomb from bomb.js (Workshop colours), lit, no ground shadow, cropped square
//   public/favicon.ico          the same at 16, 32 and 48 px (three PNG pictures in one ICO file)
//   public/apple-touch-icon.png 180 × 180, the bomb on ink navy (a phone fills a clear background with black)
//   public/wordfire-card.png    1200 × 630, the students' first-screen drawing (firstScreen()) on ink navy
// The pages are served from public/ through Playwright's routes: nothing goes to the network.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";
import { findPlaywright, notFound } from "./playwright-path.ts";

const PLAYWRIGHT = findPlaywright();
if (!PLAYWRIGHT) {
  console.error(`${notFound()} No icons made.`);
  process.exit(1);
}

const PUBLIC = new URL("../public/", import.meta.url);
const ORIGIN = "https://wordfire.no";
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml" };
/** The tan ring round the ball is drawn wider than in the game (2.6), as in Roy's portal icon: it gives the bomb a light edge on a dark tab. */
const RING_WIDTH = 4.4;
const STAGE = "#182238";

const pages = new Map<string, string>();
const HEAD = `<!doctype html><html lang="en" data-theme="workshop"><head><meta charset="utf-8">
<link rel="stylesheet" href="/app/themes.css"><link rel="stylesheet" href="/app/style.css">
<style>html,body{margin:0} *{animation:none!important;transition:none!important}</style></head>`;

// The bomb, lit, its colours read from the page and written into the drawing, so the SVG stands alone.
pages.set("/__icon.html", `${HEAD}<body><div id="b" style="--bomb-size:480px"></div>
<script type="module">
import { renderBomb, BOMB_CSS } from "/app/bomb.js";
const st = document.createElement("style"); st.textContent = BOMB_CSS + "*{animation:none!important}"; document.head.append(st);
document.getElementById("b").innerHTML = renderBomb({ lit: true, arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null }, "");
const svg = document.querySelector(".bomb-svg");
svg.querySelectorAll(".bomb-shadow").forEach((e) => e.remove());
svg.querySelector(".bomb-ring")?.style.setProperty("stroke-width", "${RING_WIDTH}");
const DEFAULTS = { fill: "rgb(0, 0, 0)", stroke: "none", "stroke-width": "1px", "stroke-linecap": "butt", "stroke-linejoin": "miter", opacity: "1", "stroke-dasharray": "none", "stroke-dashoffset": "0px" };
const hex = (v) => v.replace(/rgb\\((\\d+), (\\d+), (\\d+)\\)/g, (_, r, g, b) => "#" + [r, g, b].map((n) => (+n).toString(16).padStart(2, "0")).join(""));
const out = [];
function walk(el) {
  const cs = getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden") return;
  const tag = el.tagName.toLowerCase();
  if (tag === "g") { out.push("<g>"); [...el.children].forEach(walk); out.push("</g>"); return; }
  const attrs = [];
  for (const a of el.attributes) if (!["class", "style", "pathLength"].includes(a.name)) attrs.push(a.name + '="' + a.value + '"');
  if (el.getAttribute("pathLength")) attrs.push('pathLength="' + el.getAttribute("pathLength") + '"');
  for (const [k, d] of Object.entries(DEFAULTS)) {
    const v = cs.getPropertyValue(k);
    if (v && v !== d) attrs.push(k + '="' + hex(v).replace(/px/g, "") + '"');
  }
  out.push("<" + tag + " " + attrs.join(" ") + "/>");
}
[...svg.children].forEach(walk);
const bb = svg.getBBox();
const pad = 2 + ${RING_WIDTH} / 2;
let x = bb.x - pad, y = bb.y - pad, w = bb.width + 2 * pad, h = bb.height + 2 * pad;
const side = Math.max(w, h); x -= (side - w) / 2; y -= (side - h) / 2;
window.ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [x, y, side, side].map((n) => n.toFixed(1)).join(" ") + '">' + out.join("") + "</svg>\\n";
window.DONE = true;
</script></body></html>`);

// The students' first-screen drawing, larger, on the stage with its soft light.
pages.set("/__card.html", `${HEAD}<body style="width:1200px;height:630px;overflow:hidden;background:var(--stage);color:var(--names);font-family:var(--font-read)">
<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at 40% 50%, var(--stage-light), var(--stage) 70%)">
<div class="join-show" id="s" style="width:1000px"></div></div>
<script type="module">
import { firstScreen } from "/app/join-form.js";
import { BOMB_CSS } from "/app/bomb.js";
const st = document.createElement("style"); st.textContent = BOMB_CSS; document.head.prepend(st);
document.getElementById("s").innerHTML = firstScreen();
document.querySelector(".first").style.setProperty("--draw", "330px");
await document.fonts.ready;
window.DONE = true;
</script></body></html>`);

const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch();

async function open(path: string, width: number, height: number): Promise<any> {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  await ctx.route(`${ORIGIN}/**`, (route: any) => {
    const p = new URL(route.request().url()).pathname;
    if (pages.has(p)) return route.fulfill({ contentType: "text/html", body: pages.get(p) });
    const file = new URL(`.${p}`, PUBLIC);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[extname(p)] ?? "application/octet-stream", body: readFileSync(file) });
  });
  const page = await ctx.newPage();
  await page.goto(ORIGIN + path);
  await page.waitForFunction("window.DONE === true");
  return page;
}

/** The SVG drawn at `size` px on `background` (transparent when null), as a PNG. */
async function rasterise(svg: string, size: number, background: string | null, inset = 0): Promise<Buffer> {
  const uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  pages.set("/__raster.html", `<!doctype html><html><head><style>html,body{margin:0;background:${background ?? "transparent"}}
img{display:block;position:absolute;left:${inset}px;top:${inset}px;width:${size - 2 * inset}px;height:${size - 2 * inset}px}</style></head>
<body><img src="${uri}"><script>document.querySelector("img").decode().then(() => window.DONE = true)</script></body></html>`);
  const page = await open("/__raster.html", size, size);
  const png = await page.screenshot({ omitBackground: background === null, clip: { x: 0, y: 0, width: size, height: size } });
  await page.context().close();
  return png;
}

/** An ICO file holding PNG pictures (every browser since 2010 reads them). */
function ico(images: { size: number; png: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const e = 6 + 16 * i;
    head[e] = size % 256;
    head[e + 1] = size % 256;
    head.writeUInt16LE(1, e + 4); // planes
    head.writeUInt16LE(32, e + 6); // bits per pixel
    head.writeUInt32LE(png.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.png)]);
}

try {
  const iconPage = await open("/__icon.html", 600, 600);
  const svg: string = await iconPage.evaluate("window.ICON");
  await iconPage.context().close();
  writeFileSync(new URL("favicon.svg", PUBLIC), svg);
  console.log("  public/favicon.svg");

  const sizes = [16, 32, 48];
  const pngs = [];
  for (const size of sizes) pngs.push({ size, png: await rasterise(svg, size, null) });
  writeFileSync(new URL("favicon.ico", PUBLIC), ico(pngs));
  console.log("  public/favicon.ico (16, 32, 48)");

  writeFileSync(new URL("apple-touch-icon.png", PUBLIC), await rasterise(svg, 180, STAGE, 16));
  console.log("  public/apple-touch-icon.png");

  const card = await open("/__card.html", 1200, 630);
  await card.waitForTimeout(200);
  writeFileSync(new URL("wordfire-card.png", PUBLIC), await card.screenshot({ clip: { x: 0, y: 0, width: 1200, height: 630 } }));
  await card.context().close();
  console.log("  public/wordfire-card.png");
} finally {
  await browser.close();
}
