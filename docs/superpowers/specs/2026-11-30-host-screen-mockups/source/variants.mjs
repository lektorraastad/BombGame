// Throwaway mockups for the host screen: each variant is CSS + HTML laid over the real lobby.
// Sizes are in vh, as the projector's own are. Nothing here is product code.

export const BASE_CSS = `
#toolbar { display: none !important; }
.hx, .hx * { box-sizing: border-box; }
.hx { font-family: var(--font-read); color: var(--names); z-index: 7; }
.hx-row { display: flex; align-items: center; gap: 1.6vh; }
.hx-col { display: flex; flex-direction: column; }
.hx-label { font-size: 1.55vh; color: var(--muted); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; margin: 0 0 0.6vh 0.4vh; text-align: left; }
.hx-seg { display: inline-flex; background: var(--panel); border: 0.2vh solid color-mix(in srgb, var(--muted) 45%, transparent); border-radius: 1.7vh; padding: 0.5vh; gap: 0.3vh; }
.hx-seg span { font-family: var(--font-display); font-weight: 800; font-size: 2.3vh; line-height: 1; padding: 1.1vh 1.9vh 1.3vh; border-radius: 1.2vh; color: var(--names); white-space: nowrap; border: 0.3vh solid transparent; }
.hx-seg span.on { background: var(--tile); color: var(--tile-ink); border-color: var(--tile-ink); box-shadow: inset 0 -0.5vh 0 var(--tile-edge); padding-bottom: 1.6vh; padding-top: 0.8vh; }
.hx-start { display: inline-flex; align-items: center; gap: 1.2vh; background: var(--spark); color: var(--tile-ink); border: 0.4vh solid var(--tile-ink); border-radius: 1.7vh;
  box-shadow: inset 0 -0.8vh 0 color-mix(in srgb, var(--spark) 68%, var(--tile-ink)); font-family: var(--font-display); font-weight: 800; font-size: 3.1vh; line-height: 1; padding: 1.3vh 3.2vh 2.1vh; white-space: nowrap; }
.hx-start svg { width: 0.8em; height: 0.8em; }
.hx-btn { display: inline-flex; align-items: center; gap: 0.8vh; background: var(--tile); color: var(--tile-ink); border: 0.35vh solid var(--tile-ink); border-radius: 1.5vh;
  box-shadow: inset 0 -0.6vh 0 var(--tile-edge); font-family: var(--font-display); font-weight: 800; font-size: 2.5vh; line-height: 1; padding: 1.1vh 2.4vh 1.7vh; white-space: nowrap; }
.hx-ghost { display: inline-flex; align-items: center; gap: 0.7vh; background: var(--panel); color: var(--names); border: 0.2vh solid color-mix(in srgb, var(--muted) 70%, transparent); border-radius: 1.2vh;
  font-size: 1.75vh; font-weight: 600; padding: 0.9vh 1.4vh; white-space: nowrap; }
.hx-count { font-size: 2.6vh; color: var(--muted); white-space: nowrap; }
.hx-count b { color: var(--names); font-family: var(--font-display); font-weight: 800; }
.hx-small { font-size: 1.7vh; color: var(--muted); }
`;

const PLAY = `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 0.6 9 5 1.5 9.4z" fill="currentColor"/></svg>`;
const mode = (on = 0) => `<div class="hx-seg"><span class="${on === 0 ? "on" : ""}">Classic</span><span class="${on === 1 ? "on" : ""}">Everyone at once</span></div>`;
const setup = (on = 1) => `<div class="hx-seg">${["Gentle", "Normal", "Fast"].map((s, i) => `<span class="${on === i ? "on" : ""}">${s}</span>`).join("")}</div>`;
const start = (label = "Start game") => `<div class="hx-start">${PLAY}${label}</div>`;
const more = `<div class="hx-ghost">⚙ More settings</div>`;
const sound = `<div class="hx-ghost">Sound: Normal</div>`;
const labelled = (label, inner) => `<div class="hx-col"><div class="hx-label">${label}</div>${inner}</div>`;

/** @type {{ id: string, name: string, css: string, html: (n: number) => string, after?: string }[]} */
export const VARIANTS = [
  {
    id: "a-dock",
    name: "A. The dock",
    css: `
.projector { padding-bottom: 13.5vh !important; }
.p-foot { display: none; }
.p-credits { bottom: 12vh !important; right: 3vw !important; font-size: 1.35vh !important; text-align: center !important; left: 3vw !important; }
.hx-dock { position: fixed; left: 0; right: 0; bottom: 0; height: 11vh; background: var(--panel); border-top: 0.3vh solid color-mix(in srgb, var(--muted) 45%, transparent);
  display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 0 2.4vw; column-gap: 2vw; }
.hx-dock .mid { display: flex; align-items: flex-end; gap: 2.2vh; }
.hx-dock .mid .hx-start { margin-left: 1vh; }
.hx-dock .right { display: flex; justify-content: flex-end; gap: 1vh; }
`,
    html: (n) => `<div class="hx hx-dock"><div class="hx-count"><b>${n}</b> joined</div>
<div class="mid">${labelled("Mode", mode())}${labelled("Setup", setup())}${start()}</div>
<div class="right">${more}${sound}</div></div>`,
  },
  {
    id: "b-bomb",
    name: "B. Start on the bomb",
    css: `
.p-credits { right: 3vw !important; left: auto !important; top: 1.2vh; bottom: auto !important; max-width: 20vw; text-align: right !important; font-size: 1.25vh !important; }
.p-foot { display: none; }
.projector { padding-bottom: 11vh !important; }
.p-lobby .p-ring .circle { --bomb-size: 44cqh !important; }
.p-lobby .p-ring .circle:has(.seat.small) { --bomb-size: 34cqh !important; }
.hx-onbomb { position: fixed; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 0.9vh; pointer-events: none; }
.hx-onbomb .cap { font-family: var(--font-display); font-weight: 800; font-size: 1.6vh; letter-spacing: 0.06em; color: var(--names); background: var(--tile-ink); border-radius: 0.4em; padding: 0.25em 0.6em 0.3em; }
.hx-onbomb .word { display: flex; gap: 0.35vh; }
.hx-onbomb .word span { font-family: var(--font-display); font-weight: 800; font-size: 3.9vh; line-height: 1; width: 1.14em; text-align: center; background: var(--spark); color: var(--tile-ink);
  border: 0.35vh solid var(--tile-ink); border-radius: 0.9vh; box-shadow: inset 0 -0.55vh 0 color-mix(in srgb, var(--spark) 68%, var(--tile-ink)); padding: 0.45vh 0 1vh; }
.hx-ringglow { position: fixed; transform: translate(-50%, -50%); border-radius: 50%; border: 0.5vh solid var(--spark); opacity: 0.55; pointer-events: none; }
.hx-bl { position: fixed; left: 2.4vw; bottom: 2.2vh; display: flex; align-items: flex-end; gap: 2vh; }
.hx-br { position: fixed; right: 2.4vw; bottom: 2.2vh; display: flex; align-items: center; gap: 1vh; }
.hx-br .hx-count { margin-right: 1.5vh; }
`,
    html: (n) => `<div class="hx hx-onbomb" id="hx-onbomb"><div class="cap">CLICK TO</div><div class="word">${"START".split("").map((c) => `<span>${c}</span>`).join("")}</div></div>
<div class="hx hx-bl">${labelled("Mode", mode())}${labelled("Setup", setup())}</div>
<div class="hx hx-br"><div class="hx-count"><b>${n}</b> joined</div>${more}${sound}</div>`,
    after: `(() => {
      const b = document.querySelector('#projector .bomb, #projector [data-bomb]');
      const body = document.querySelector('#projector .bomb-body') || b;
      const r = (b || body).getBoundingClientRect();
      const c = document.querySelector('#projector .circle-centre').getBoundingClientRect();
      const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
      const on = document.getElementById('hx-onbomb');
      on.style.left = (cx - c.width * 0.03) + 'px'; on.style.top = (cy + c.height * 0.1) + 'px';
      return { bomb: [r.width, r.height], centre: [c.width, c.height] };
    })()`,
  },
  {
    id: "c-card",
    name: "C. The host card",
    css: `
.projector { right: 25vw !important; padding-left: 2vw !important; padding-right: 1vw !important; padding-bottom: 5vh !important; }
.p-foot { display: none; }
.p-credits { right: 27vw !important; font-size: 1.3vh !important; bottom: 1vh !important; }
.hx-card { position: fixed; top: 3vh; right: 1.6vw; bottom: 3vh; width: 22.4vw; background: var(--panel); border: 0.2vh solid color-mix(in srgb, var(--muted) 40%, transparent); border-radius: 2.4vh;
  padding: 2.6vh 1.5vw 2.2vh; display: flex; flex-direction: column; text-align: left; }
.hx-card h2 { font-family: var(--font-display); font-weight: 800; font-size: 3vh; margin: 0 0 0.4vh; }
.hx-card .hx-count { font-size: 2.1vh; margin-bottom: 2.4vh; }
.hx-card .hx-label { margin-top: 0; }
.hx-opt { border: 0.25vh solid color-mix(in srgb, var(--muted) 45%, transparent); border-radius: 1.5vh; padding: 1.1vh 1.4vh 1.3vh; margin-bottom: 0.9vh; }
.hx-opt b { display: block; font-family: var(--font-display); font-weight: 800; font-size: 2.3vh; line-height: 1.15; }
.hx-opt small { display: block; font-size: 1.65vh; line-height: 1.3; color: var(--muted); margin-top: 0.2vh; }
.hx-opt.on { background: var(--tile); color: var(--tile-ink); border-color: var(--tile-ink); border-width: 0.3vh; box-shadow: inset 0 -0.5vh 0 var(--tile-edge); padding-bottom: 1.7vh; }
.hx-opt.on small { color: color-mix(in srgb, var(--tile-ink) 78%, transparent); }
.hx-card .hx-seg { display: flex; }
.hx-card .hx-seg span { flex: 1; text-align: center; padding-left: 0; padding-right: 0; }
.hx-card .gap { height: 1.8vh; flex: none; }
.hx-card .says { font-size: 1.65vh; color: var(--muted); margin: 0.8vh 0.4vh 0; line-height: 1.3; }
.hx-card .grow { flex: 1; }
.hx-card .hx-start { justify-content: center; font-size: 3.3vh; padding: 1.6vh 0 2.4vh; }
.hx-card .foot { display: flex; gap: 0.8vh; margin-top: 1.4vh; }
.hx-card .foot .hx-ghost { flex: 1; justify-content: center; }
`,
    html: (n) => `<div class="hx hx-card"><h2>Host</h2><div class="hx-count"><b>${n}</b> joined</div>
<div class="hx-label">Mode</div>
<div class="hx-opt on"><b>Classic</b><small>The bomb goes round the circle. One player at a time.</small></div>
<div class="hx-opt"><b>Everyone at once</b><small>Everyone answers the same letters, every round.</small></div>
<div class="gap"></div>
<div class="hx-label">Setup</div>${setup()}
<p class="says">Normal: the standard game. Mostly easy letters, 2 lives.</p>
<div class="grow"></div>${start()}
<div class="foot">${more}${sound}</div></div>`,
  },
  {
    id: "d-line",
    name: "D. One quiet line",
    css: `
.projector { padding-bottom: 12vh !important; }
.p-foot { right: 2.4vw !important; bottom: 3.2vh !important; }
.p-count { font-size: 2.6vh !important; margin: 0 !important; }
.p-credits { left: 2.4vw !important; right: 68vw !important; bottom: 2.2vh !important; font-size: 1.25vh !important; }
.hx-line { position: fixed; left: 50%; bottom: 2.6vh; transform: translateX(-50%); display: flex; align-items: center; gap: 2vh; }
.hx-chip { display: inline-flex; align-items: center; gap: 1.2vh; background: var(--panel); border: 0.2vh solid color-mix(in srgb, var(--muted) 45%, transparent); border-radius: 999px; padding: 1.2vh 1.2vh 1.2vh 2.4vh; font-size: 2.2vh; white-space: nowrap; }
.hx-chip b { font-family: var(--font-display); font-weight: 800; }
.hx-chip i { font-style: normal; color: var(--muted); }
.hx-chip .chg { font-size: 1.7vh; font-weight: 600; border: 0.2vh solid color-mix(in srgb, var(--muted) 70%, transparent); border-radius: 999px; padding: 0.6vh 1.4vh; }
.hx-line .hx-ghost { border-radius: 999px; padding: 1.1vh 1.5vh; }
`,
    html: () => `<div class="hx hx-line"><div class="hx-chip"><b>Classic</b><i>·</i><b>Normal</b><span class="chg">Change</span></div>${start()}</div>`,
  },
  {
    id: "d-line-open",
    name: "D. One quiet line, with Change open",
    css: `
.projector { padding-bottom: 12vh !important; }
.p-foot { right: 2.4vw !important; bottom: 3.2vh !important; }
.p-count { font-size: 2.6vh !important; margin: 0 !important; }
.p-credits { left: 2.4vw !important; right: 68vw !important; bottom: 2.2vh !important; font-size: 1.25vh !important; }
.hx-line { position: fixed; left: 50%; bottom: 2.6vh; transform: translateX(-50%); display: flex; align-items: center; gap: 2vh; }
.hx-chip { display: inline-flex; align-items: center; gap: 1.2vh; background: var(--panel); border: 0.2vh solid var(--spark); border-radius: 999px; padding: 1.2vh 1.2vh 1.2vh 2.4vh; font-size: 2.2vh; white-space: nowrap; }
.hx-chip b { font-family: var(--font-display); font-weight: 800; }
.hx-chip i { font-style: normal; color: var(--muted); }
.hx-chip .chg { font-size: 1.7vh; font-weight: 600; border: 0.2vh solid color-mix(in srgb, var(--muted) 70%, transparent); border-radius: 999px; padding: 0.6vh 1.4vh; }
.hx-pop { position: fixed; left: 50%; bottom: 11.6vh; transform: translateX(-50%); background: var(--panel); border: 0.25vh solid color-mix(in srgb, var(--muted) 60%, transparent); border-radius: 2.2vh;
  padding: 2.2vh 2.4vh 1.8vh; display: flex; flex-direction: column; gap: 1.8vh; box-shadow: 0 1.5vh 5vh rgba(0,0,0,0.5); z-index: 9; }
.hx-pop .foot { display: flex; justify-content: space-between; gap: 1vh; margin-top: 0.4vh; }
`,
    html: () => `<div class="hx hx-pop">${labelled("Mode", mode())}${labelled("Setup", setup())}<div class="foot">${more}${sound}</div></div>
<div class="hx hx-line"><div class="hx-chip"><b>Classic</b><i>·</i><b>Normal</b><span class="chg">Close</span></div>${start()}</div>`,
  },
  {
    id: "e-beside",
    name: "E. Beside the code",
    css: `
.p-foot { display: none; }
.projector { padding-bottom: 5vh !important; }
.p-credits { right: 3vw !important; font-size: 1.3vh !important; bottom: 1.2vh !important; text-align: center !important; left: 3vw !important; }
.hx-tl { position: fixed; left: 2.4vw; top: 16.5vh; display: flex; flex-direction: column; align-items: flex-start; gap: 1.5vh; }
.hx-tr { position: fixed; right: 2.4vw; top: 16.5vh; display: flex; flex-direction: column; align-items: flex-end; gap: 1.5vh; }
.hx-tr .hx-count { font-size: 3vh; }
.hx-tr .hx-start { font-size: 3.6vh; padding: 1.6vh 3.6vh 2.5vh; }
.hx-tr .quiet { display: flex; gap: 1vh; }
`,
    html: (n) => `<div class="hx hx-tl">${labelled("Mode", mode())}${labelled("Setup", setup())}</div>
<div class="hx hx-tr"><div class="hx-count"><b>${n}</b> joined</div>${start()}<div class="quiet">${more}${sound}</div></div>`,
  },
];

/** The same bar while a game runs: it shows when the mouse moves, and hides again. */
export const PLAYING = {
  id: "g-playing",
  name: "During a game",
  css: `
.hx-play { position: fixed; left: 50%; bottom: 2.2vh; transform: translateX(-50%); display: flex; align-items: center; gap: 1.4vh; background: var(--panel);
  border: 0.2vh solid color-mix(in srgb, var(--muted) 45%, transparent); border-radius: 2.2vh; padding: 1.2vh 1.4vh; box-shadow: 0 1vh 4vh rgba(0,0,0,0.45); }
.hx-play .sep { width: 0.2vh; align-self: stretch; background: color-mix(in srgb, var(--muted) 40%, transparent); margin: 0 0.6vh; }
.hx-play .end { background: var(--panel); color: var(--names); box-shadow: none; border-color: color-mix(in srgb, var(--muted) 70%, transparent); padding-bottom: 1.4vh; padding-top: 1.4vh; }
`,
  html: () => `<div class="hx hx-play"><div class="hx-btn">❚❚ Pause</div><div class="hx-btn">Skip letters</div><div class="hx-btn end">End game</div><div class="sep"></div>${more}${sound}</div>`,
};
