// Renders each boom offline in Chromium and prints how loud, how sharp and how deep it is.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "booms.js"), "utf8").replace(/^export /gm, "");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto("about:blank");
  const rows = await page.evaluate(async (src) => {
    const { BOOMS } = new Function(src + "; return { BOOMS };")();
    const SR = 44100, SEC = 3.2;
    function fft(re, im) {
      const n = re.length;
      for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
      for (let len = 2; len <= n; len <<= 1) { const ang = -2 * Math.PI / len; const wr = Math.cos(ang), wi = Math.sin(ang);
        for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2; const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
    }
    const out = [];
    for (const b of BOOMS) {
      for (const small of [false, true]) {
        const ctx = new OfflineAudioContext(1, SR * SEC, SR);
        let dest = ctx.destination;
        if (small) { const h1 = ctx.createBiquadFilter(); h1.type = "highpass"; h1.frequency.value = 180; const h2 = ctx.createBiquadFilter(); h2.type = "highpass"; h2.frequency.value = 180; h1.connect(h2); h2.connect(ctx.destination); dest = h1; }
        b.play(ctx, dest, 0.05);
        const buf = (await ctx.startRendering()).getChannelData(0);
        let peak = 0, sq = 0; for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sq += v * v; }
        // envelope: 5 ms RMS windows
        const W = Math.floor(SR * 0.005); const env = [];
        for (let i = 0; i + W <= buf.length; i += W) { let s = 0; for (let k = 0; k < W; k++) s += buf[i + k] * buf[i + k]; env.push(Math.sqrt(s / W)); }
        const emax = Math.max(...env); const first = env.findIndex((e) => e > emax * 0.05); const at90 = env.findIndex((e) => e > emax * 0.9);
        const lastLoud = env.length - 1 - [...env].reverse().findIndex((e) => e > emax * 0.05);
        // loudest half second
        let half = 0; const H = 100; for (let i = 0; i + H <= env.length; i++) { let s = 0; for (let k = 0; k < H; k++) s += env[i + k] ** 2; half = Math.max(half, Math.sqrt(s / H)); }
        const N = 131072; const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N && i < buf.length; i++) re[i] = buf[i];
        fft(re, im);
        const band = (lo, hi) => { let s = 0; for (let k = Math.floor(lo * N / SR); k < Math.floor(hi * N / SR); k++) s += re[k] * re[k] + im[k] * im[k]; return s; };
        const tot = band(20, 20000); let cen = 0; for (let k = 1; k < N / 2; k++) cen += (k * SR / N) * (re[k] * re[k] + im[k] * im[k]); cen /= band(0, SR / 2) || 1;
        const A = (f) => { const f2 = f * f; return (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)); };
        let aw = 0; for (let k = 1; k < N / 2; k++) { const f = k * SR / N; aw += (re[k] * re[k] + im[k] * im[k]) * A(f) ** 2; }
        out.push({ aWeightedDb: +(10 * Math.log10(aw)).toFixed(1), id: b.id + (small ? " small" : ""), peak: +peak.toFixed(2), loudHalf: +half.toFixed(3), attackMs: (at90 - first) * 5, lengthS: +((lastLoud - first) * 0.005).toFixed(2), centroidHz: Math.round(cen),
          sub80: +(band(20, 80) / tot * 100).toFixed(0), b80_200: +(band(80, 200) / tot * 100).toFixed(0), b200_800: +(band(200, 800) / tot * 100).toFixed(0), over800: +(band(800, 20000) / tot * 100).toFixed(0) });
      }
    }
    return out;
  }, src);
  console.table(rows);
  await browser.close();
})();
