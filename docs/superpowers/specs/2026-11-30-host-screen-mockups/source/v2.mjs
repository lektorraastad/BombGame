// Throwaway mockups, round 2: "Start is the bomb". Each shot is CSS + HTML over the real lobby, and
// optionally a new bomb drawn by the game's own bomb.js (lit or not, with a countdown, with text on it).
import { BASE_CSS } from "./variants.mjs";
export { BASE_CSS };

const T = (word, cls = "") => `<span class="st-tiles ${cls}">${word.split("").map((c) => `<span>${c}</span>`).join("")}</span>`;
const seg = (opts, on) => `<div class="hx-seg">${opts.map((s, i) => `<span class="${on === i ? "on" : ""}">${s}</span>`).join("")}</div>`;
const label = (l, inner) => `<div class="hx-col"><div class="hx-label">${l}</div>${inner}</div>`;
const ghost = (t) => `<div class="hx-ghost">${t}</div>`;
const count = (n) => `<div class="hx-count"><b>${n}</b> joined</div>`;

/** Shared by the new versions: the bomb a little bigger, the corners and the small print tidied. */
const COMMON = `
.p-foot { display: none; }
.projector { padding-bottom: 9vh !important; }
.p-lobby .p-ring .circle { --bomb-size: 41cqh !important; }
.p-lobby .p-ring .circle:has(.seat.small) { --bomb-size: 34cqh !important; }
.p-credits { left: 2.2vw !important; right: auto !important; top: 1.6vh; bottom: auto !important; max-width: 24vw; text-align: left !important; font-size: 1.2vh !important; opacity: 0.8; }
/* START on the bomb: yellow tiles, the size of a prompt's, in the place the prompt takes in a game. */
.st-tiles { display: inline-flex; gap: 0.06em; font-family: var(--font-display); font-weight: 800; line-height: 1; }
.st-tiles span { width: 1.02em; text-align: center; padding: 0.1em 0 0.2em; border-radius: 0.17em; border: 0.07em solid var(--tile-ink);
  background: var(--spark); color: var(--tile-ink); box-shadow: inset 0 -0.11em 0 color-mix(in srgb, var(--spark) 68%, var(--tile-ink)); }
.st-tiles.off span { background: color-mix(in srgb, var(--tile) 35%, var(--panel)); color: color-mix(in srgb, var(--tile-ink) 70%, transparent);
  box-shadow: inset 0 -0.11em 0 color-mix(in srgb, var(--tile-edge) 40%, var(--panel)); border-color: color-mix(in srgb, var(--tile-ink) 60%, transparent); }
.st-word { font-size: 15.5cqw; margin-top: 1cqw; }
.st-label { font-family: var(--font-display); font-weight: 800; font-size: 6cqw; line-height: 1; letter-spacing: 0.05em; white-space: nowrap;
  color: var(--names); background: var(--tile-ink); border-radius: 0.4em; padding: 0.22em 0.5em 0.27em; }
/* The mouse over the bomb: it grows a touch, the fuse lights, and a soft ring says "click me". */
.st-hover .circle-centre .bomb { transform: scale(1.05); transition: transform 0.15s; }
.st-hover .circle-centre::before { content: ""; position: absolute; left: 50%; top: 50%; width: calc(var(--bomb-size) * 1.12); height: calc(var(--bomb-size) * 1.12);
  transform: translate(-50%, -46%); border-radius: 50%; box-shadow: 0 0 0 0.5vh color-mix(in srgb, var(--spark) 70%, transparent), 0 0 6vh color-mix(in srgb, var(--spark) 35%, transparent); }
.hx-cursor { position: fixed; width: 3.2vh; height: 3.2vh; transform: translate(-30%, -10%); pointer-events: none; z-index: 30; filter: drop-shadow(0 0.3vh 0.4vh rgba(0,0,0,0.5)); }
/* The corners. */
.st-bl { position: fixed; left: 2.2vw; bottom: 2.2vh; display: flex; align-items: flex-end; gap: 1.6vh; }
.st-br { position: fixed; right: 2.2vw; bottom: 2.2vh; display: flex; align-items: center; gap: 1vh; }
.st-br .hx-count { margin-right: 1.2vh; }
.hx-seg span { font-size: 2.05vh; padding: 1vh 1.6vh 1.15vh; }
.hx-seg span.on { padding-bottom: 1.45vh; padding-top: 0.7vh; }
.st-hint { font-size: 1.55vh; color: var(--muted); margin: 0.6vh 0 0 0.4vh; text-align: left; white-space: nowrap; }
.hx-ghost { font-size: 1.6vh; padding: 0.8vh 1.2vh; }
`;

/** The pointer, drawn where the bomb is. */
const CURSOR = `<svg class="hx-cursor" id="hx-cursor" viewBox="0 0 24 24"><path d="M4 2l15 9.5-6.6 1.4L16 20l-2.6 1.3-3.6-7.2L4 18.5z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
const placeCursor = `(() => { const c = document.getElementById('hx-cursor'); if (!c) return; const r = document.querySelector('#projector .circle-centre').getBoundingClientRect();
  c.style.left = (r.left + r.width * 0.62) + 'px'; c.style.top = (r.top + r.height * 0.7) + 'px'; })()`;

const setupB1 = (n, { hint = true } = {}) => `<div class="hx st-bl">${label("Mode", seg(["Classic", "Everyone at once"], 0))}<div class="hx-col"><div class="hx-label">Setup</div>${seg(["Gentle", "Normal", "Fast"], 1)}${hint ? `<div class="st-hint">Mostly easy letters · 2 lives · 10–30 s</div>` : ""}</div></div>
<div class="hx st-br">${count(n)}${ghost("⚙ More settings")}${ghost("Sound: Normal")}</div>`;

/** @type {{ id: string, n: number, css: string, html: (n: number) => string, bomb?: object, after?: string }[]} */
export const shots = () => [
  // ---- B1, refined ----
  { id: "b1-15", n: 15, css: COMMON, html: (n) => setupB1(n), bomb: { lit: false, inner: `<div class="st-label">CLICK TO</div><div class="st-word">${T("START")}</div>` } },
  { id: "b1-30", n: 30, css: COMMON, html: (n) => setupB1(n), bomb: { lit: false, inner: `<div class="st-label">CLICK TO</div><div class="st-word">${T("START")}</div>` } },
  { id: "b1-hover", n: 15, css: COMMON, html: (n) => `<div class="hx st-hover-on"></div>${setupB1(n)}${CURSOR}`, rootClass: "st-hover", after: placeCursor,
    bomb: { lit: true, inner: `<div class="st-label">CLICK TO</div><div class="st-word">${T("START")}</div>` } },
  { id: "b1-waiting", n: 1, css: COMMON, html: (n) => setupB1(n), bomb: { lit: false, inner: `<div class="st-label">WAITING FOR 2</div><div class="st-word">${T("START", "off")}</div>` } },

  // ---- B2, everything on the bomb ----
  ...[15, 30].map((n) => ({ id: `b2-${n}`, n, css: COMMON + B2_CSS(), html: (k) => B2_CORNERS(k), bomb: { lit: false, inner: B2_FACE() } })),
  { id: "b2-hover", n: 15, css: COMMON + B2_CSS(), html: (k) => B2_CORNERS(k) + B2_TIP + CURSOR, bomb: { lit: false, inner: B2_FACE("mode") },
    after: `(() => { const chip = document.querySelector('#projector .b2-chip.hot'); const r = chip.getBoundingClientRect(); const t = document.getElementById('b2-tip');
      t.style.left = (r.left + r.width / 2) + 'px'; t.style.top = (r.top - 1.2 * innerHeight / 100) + 'px';
      const c = document.getElementById('hx-cursor'); c.style.left = (r.left + r.width * 0.7) + 'px'; c.style.top = (r.top + r.height * 0.55) + 'px'; })()` },

  // ---- B3, a countdown before the first letters ----
  { id: "b3-15", n: 15, css: COMMON + B3_CSS, html: (n) => B3_CORNERS(n), bomb: { lit: false, inner: `<div class="st-label">PRESS TO</div><div class="st-word">${T("START")}</div>` } },
  { id: "b3-30", n: 30, css: COMMON + B3_CSS, html: (n) => B3_CORNERS(n), bomb: { lit: false, inner: `<div class="st-label">PRESS TO</div><div class="st-word">${T("START")}</div>` } },
  { id: "b3-count", n: 15, css: COMMON + B3_CSS + B3_COUNT_CSS, html: () => B3_COUNTING, bomb: { lit: true, inner: `<div class="st-label">GET READY</div><div class="b3-num">3</div>` } },
];

function B2_CSS() {
  return `
.b2-chip { display: inline-flex; align-items: center; gap: 0.35em; font-family: var(--font-display); font-weight: 800; font-size: 5.6cqw; line-height: 1; letter-spacing: 0.04em; white-space: nowrap;
  color: var(--names); background: var(--tile-ink); border: 0.12em solid color-mix(in srgb, var(--names) 45%, transparent); border-radius: 999px; padding: 0.25em 0.55em 0.3em 0.7em; }
.b2-chip i { font-style: normal; font-size: 0.85em; color: var(--spark); }
.b2-chip.hot { border-color: var(--spark); box-shadow: 0 0 0 0.12em var(--spark); }
.b2-gap { height: 1.6cqw; }
.b2-tip { position: fixed; transform: translate(-50%, -100%); z-index: 20; background: var(--names); color: var(--tile-ink); border-radius: 1vh; padding: 0.9vh 1.4vh; font-size: 1.8vh; font-weight: 600; white-space: nowrap; box-shadow: 0 1vh 3vh rgba(0,0,0,0.4); }
.b2-tip::after { content: ""; position: absolute; left: 50%; bottom: -0.9vh; transform: translateX(-50%); border: 0.9vh solid transparent; border-bottom: 0; border-top-color: var(--names); }
.b2-tip b { font-family: var(--font-display); font-weight: 800; }
`;
}
function B2_FACE(hot = "") {
  return `<div class="b2-chip${hot === "mode" ? " hot" : ""}">CLASSIC <i>⇄</i></div><div class="st-word">${T("START")}</div><div class="b2-gap"></div><div class="b2-chip${hot === "setup" ? " hot" : ""}">NORMAL <i>⇄</i></div>`;
}
const B2_TIP = `<div class="hx b2-tip" id="b2-tip">Click to switch to <b>Everyone at once</b></div>`;
const B2_CORNERS = (n) => `<div class="hx st-br">${count(n)}${ghost("⚙ More settings")}${ghost("Sound: Normal")}</div>`;

const B3_CSS = `
.b3-dock { position: fixed; left: 2.2vw; bottom: 2.2vh; display: flex; align-items: center; gap: 1.2vh; }
.b3-key { display: inline-flex; align-items: center; gap: 0.8vh; color: var(--muted); font-size: 1.7vh; }
.b3-key kbd { font-family: var(--font-read); font-weight: 600; font-size: 1.5vh; color: var(--names); border: 0.2vh solid color-mix(in srgb, var(--muted) 70%, transparent); border-bottom-width: 0.45vh; border-radius: 0.7vh; padding: 0.3vh 1vh; }
.b3-num { font-family: var(--font-display); font-weight: 800; font-size: 34cqw; line-height: 1; color: var(--spark); margin-top: 1cqw; text-shadow: 0 0.4cqw 0 var(--tile-ink); }
`;
const B3_CORNERS = (n) => `<div class="hx b3-dock"><div class="hx-col">${label("Mode", seg(["Classic", "Everyone at once"], 0))}</div><div class="hx-col"><div class="hx-label">Setup</div>${seg(["Gentle", "Normal", "Fast"], 1)}</div></div>
<div class="hx st-br"><div class="b3-key">or press <kbd>Space</kbd></div>${count(n)}${ghost("⚙ More settings")}${ghost("Sound: Normal")}</div>`;
const B3_COUNT_CSS = `
.p-goto, .p-code { opacity: 0.35; }
.p-credits { display: none; }
.b3-cancel { position: fixed; left: 50%; bottom: 2.6vh; transform: translateX(-50%); display: flex; align-items: center; gap: 1.2vh; }
`;
const B3_COUNTING = `<div class="hx b3-cancel"><div class="hx-ghost">✕ Cancel (Esc)</div></div>`;
