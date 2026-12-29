import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderBomb, BOMB_CSS, ARROW_SWING_MS, arrowAt, EXPLOSION_MS, tensionProgress, SUDDEN_TENSION_START, SUDDEN_TENSION_FULL_MS, TENSION_FULL_MS } from "../../public/app/bomb.js";

type BombState = Parameters<typeof renderBomb>[0];
const still = (over: Partial<BombState> = {}): BombState =>
  ({ lit: true, arrow: null, countdownMs: null, fuse: null, explosion: null, ...over });

test("the timings", () => {
  assert.equal(ARROW_SWING_MS, 600);
  assert.equal(EXPLOSION_MS, 1200);
});

test("unlit bomb has no flame; lit bomb has one", () => {
  const unlit = renderBomb(still({ lit: false }), "");
  const lit = renderBomb(still(), "");
  assert.ok(!/flame/.test(unlit), "no flame in the lobby");
  assert.match(lit, /class="[^"]*\bflame\b/);
  assert.match(lit, /class="bomb[ "]/);
});

test("a bare bomb draws no fuse and no flame of its own (the first screens draw them with the name)", () => {
  const h = renderBomb({ lit: false, bare: true, arrow: null, countdownMs: null, fuse: null, explosion: null }, "<i>face</i>");
  assert.ok(!h.includes("bomb-fuse") && !h.includes("bomb-flame"), h);
  assert.ok(h.includes("bomb-shell") && h.includes("<i>face</i>"));
  assert.ok(renderBomb({ lit: false, arrow: null, countdownMs: null, fuse: null, explosion: null }, "").includes("bomb-fuse"));
});

test("countdown keeps data-countdown and data-bomb", () => {
  const calm = renderBomb(still({ countdownMs: 7_200 }), "");
  assert.match(calm, /^<div class="bomb[^"]*"[^>]* data-bomb[ >]/, "data-bomb on the root");
  assert.match(calm, /<span class="bomb-count" data-countdown>8<\/span>/);
  assert.ok(!/class="bomb[^"]*\burgent\b/.test(calm));
  const urgent = renderBomb(still({ countdownMs: 2_500 }), "");
  assert.match(urgent, /^<div class="bomb[^"]*\burgent\b/);
  assert.match(urgent, /data-countdown>3</);
  const hidden = renderBomb(still(), "");
  assert.match(hidden, /data-bomb/);
  assert.ok(!hidden.includes("data-countdown"), "no number for a hidden fuse");
});

test("inner is placed on the bomb body", () => {
  const html = renderBomb(still({ countdownMs: 5_000 }), `<span class="tiles">ST</span>`);
  assert.match(html, /class="bomb-face"[^>]*>[^]*<span class="tiles">ST<\/span>[^]*data-countdown/);
});

test("a running swing animates from --from to --to, started elapsedMs ago", () => {
  const html = renderBomb(still({ arrow: { from: -90, to: 0, elapsedMs: 200 } }), "");
  const arrow = html.match(/<g class="bomb-arrow[^"]*"[^>]*>/)?.[0] ?? "";
  assert.match(arrow, /swing/);
  assert.match(arrow, /--from:-90deg/);
  assert.match(arrow, /--to:0deg/);
  assert.match(arrow, /animation-delay:-200ms/);
});

test("finished swing is static at --to", () => {
  for (const elapsedMs of [ARROW_SWING_MS, 5_000]) {
    const html = renderBomb(still({ arrow: { from: 0, to: 90, elapsedMs } }), "");
    const arrow = html.match(/<g class="bomb-arrow[^"]*"[^>]*>/)?.[0] ?? "";
    assert.match(arrow, /--to:90deg/);
    assert.ok(!/swing|--from|animation-delay/.test(arrow), arrow);
  }
  assert.ok(!renderBomb(still(), "").includes("bomb-arrow"), "no arrow when arrow is null");
});

test("an explosion plays from elapsedMs, and only while it's reported", () => {
  const boom = renderBomb(still({ explosion: { elapsedMs: 300 } }), "");
  assert.match(boom, /class="bomb[^"]*\bexploding\b/);
  assert.match(boom, /class="bomb-burst"[^>]*animation-delay:-300ms/);
  assert.ok(!/flame/.test(boom), "the burst takes the flame's place");
  assert.ok(!renderBomb(still(), "").includes("bomb-burst"));
});

test("a lit visible fuse burns over totalMs; an unlit one stays where it was", () => {
  const burning = renderBomb(still({ countdownMs: 6_000, fuse: { totalMs: 10_000, elapsedMs: 4_000 } }), "");
  assert.match(burning, /class="bomb-fuse burning"[^>]*animation-duration:10000ms;animation-delay:-4000ms/);
  const paused = renderBomb(still({ lit: false, countdownMs: 6_000, fuse: { totalMs: 10_000, elapsedMs: 4_000 } }), "");
  assert.ok(!paused.includes("burning"));
  assert.ok(!paused.includes("animation"), "nothing moves on an unlit bomb");
  assert.match(paused, /stroke-dashoffset:\d/);
});

test("numbers in the state can't put text into the markup", () => {
  const html = renderBomb(
    still({ countdownMs: NaN, arrow: { from: Infinity, to: "1deg;}<x" as any, elapsedMs: NaN }, fuse: { totalMs: NaN, elapsedMs: -1 }, explosion: { elapsedMs: "<b>" as any } }),
    "",
  );
  assert.ok(!html.includes("<x") && !html.includes("<b>") && !/NaN|Infinity/.test(html), html);
});

test("BOMB_CSS has a reduced-motion block", () => assert.match(BOMB_CSS, /prefers-reduced-motion:\s*reduce/));

test("BOMB_CSS uses the theme's bomb colours and no colour values", () => {
  for (const name of ["--bomb", "--bomb-shade", "--bomb-rim", "--spark", "--lives"]) {
    assert.ok(BOMB_CSS.includes(`var(${name})`), name);
  }
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(BOMB_CSS));
  assert.ok(!/\b(rgba?|hsla?)\(/.test(BOMB_CSS));
  for (const k of ["bomb-swing", "bomb-flicker", "bomb-burst"]) assert.match(BOMB_CSS, new RegExp(`@keyframes ${k}\\b`));
});

test("every bomb style lives in the bomb file, none in style.css", () => {
  const css = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");
  // style.css may hold the seat pop's keyframes (the one animation outside the bomb), never the bomb's.
  // .bomb-start (the lobby's Start button round the bomb, render-circle.js) is the circle's, not the bomb's.
  assert.ok(!/@keyframes bomb-|\.bomb-svg|\.bomb(?!-start\b)\b/.test(css), "no bomb rules in style.css");
});

test("the countdown number leaves room on the bomb for the prompt above it", () => {
  // The prompt type and the prompt's tiles share the bomb's face with the number, so the number is
  // no more than a fifth of the bomb across, even when urgent.
  const size = (sel: string) => Number(BOMB_CSS.match(new RegExp(`\\n${sel} \\{[^}]*font-size: ([\\d.]+)cqw`))?.[1]);
  assert.ok(size("\\.bomb-count") <= 20, `calm ${size("\\.bomb-count")}`);
  assert.ok(size("\\.urgent \\.bomb-count") <= 22, `urgent ${size("\\.urgent \\.bomb-count")}`);
  assert.ok(size("\\.urgent \\.bomb-count") > size("\\.bomb-count"), "bigger when urgent");
});

test("the arrow starts outside the prompt's tiles, stays short of the inner ring, and the flame is drawn above it", () => {
  const html = renderBomb(still({ arrow: { from: 0, to: 90, elapsedMs: 5_000 }, fuse: { totalMs: 10_000, elapsedMs: 2_000 } }), "");
  const points = (html.match(/<g class="bomb-arrow[^>]*><polygon points="([^"]+)"/)?.[1] ?? "")
    .split(" ")
    .map((p) => p.split(",").map(Number));
  assert.ok(points.length >= 3, html);
  // Distance from the bomb's middle (60, 60 in its 120 box) to the nearest point of each edge.
  const toEdge = ([ax, ay]: number[], [bx, by]: number[]) => {
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((60 - ax) * dx + (60 - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(ax + t * dx - 60, ay + t * dy - 60);
  };
  const nearest = Math.min(...points.map((p, i) => toEdge(p, points[(i + 1) % points.length])));
  const furthest = Math.max(...points.map(([x, y]) => Math.hypot(x - 60, y - 60)));
  // Three prompt tiles on the two-ring bomb reach about 46 units out sideways (the label less far
  // up), and the tiles sit above the drawing: an arrow that starts nearer is partly hidden.
  assert.ok(nearest >= 50, `the arrow starts ${nearest.toFixed(1)} units from the middle`);
  // The tip may poke out past the bomb's box, but not so far that it reaches the inner ring's seats.
  assert.ok(furthest <= 72, `the tip is ${furthest.toFixed(1)} units from the middle`);
  // Where it crosses the fuse (pointing up and to the right) the arrow is on top; the flame, beyond the
  // arrow's tip, is drawn last, so the arrow never covers it (polish batch 1, bomb-changes.md change 1).
  assert.ok(html.indexOf('class="bomb-flame"') > html.indexOf('class="bomb-arrow'), "flame after the arrow");
  assert.ok(html.indexOf('class="bomb-arrow') > html.indexOf('class="bomb-fuse'), "arrow after the fuse");
});

// ---- The new bomb (polish batch 1: docs/polish/bomb-changes.md, changes 1, 2 and 6) ----

/** The declarations of the first BOMB_CSS rule whose selector is exactly `sel`. */
const rule = (sel: string) => {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return BOMB_CSS.match(new RegExp(`(?:^|\\n|\\}|,)\\s*${esc}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
};

test("the body is the bigger ball (radius 41) and the face follows it", () => {
  const html = renderBomb(still(), "");
  assert.match(html, /<circle class="bomb-shell" cx="60" cy="60" r="41"\/>/);
  assert.match(html, /<circle class="bomb-ring" cx="60" cy="60" r="44.2"\/>/);
  assert.match(rule(".bomb-shell"), /fill: var\(--bomb\)/);
  assert.match(rule(".bomb-face"), /width: 68.3%; height: 68.3%/);
});

test("the new look: ring, bottom edge, outline, gloss and cap", () => {
  const html = renderBomb(still(), "");
  assert.match(rule(".bomb-ring"), /stroke: var\(--bomb-rim\); stroke-width: 2.6/);
  assert.match(html, /<path class="bomb-shade" d="M100.75 55.5 A41 41 0 1 1 19.25 55.5 A41 41 0 0 0 100.75 55.5 Z"\/>/);
  assert.match(rule(".bomb-shade"), /fill: var\(--bomb-shade\)/);
  assert.match(html, /<circle class="bomb-outline" cx="60" cy="60" r="41"\/>/);
  assert.match(rule(".bomb-outline"), /stroke: var\(--tile-ink\); stroke-width: 2.8/);
  assert.match(html, /<path class="bomb-gloss" d="M27.1 48.0 A35 35 0 0 1 45.2 28.3"\/>/);
  assert.match(rule(".bomb-gloss"), /stroke: white; stroke-width: 4.6; stroke-linecap: round; opacity: 0.42/);
  assert.match(html, /<circle class="bomb-gloss-dot" cx="25.6" cy="54.6" r="2.1"\/>/);
  assert.match(rule(".bomb-cap"), /fill: var\(--tile\); stroke: var\(--tile-ink\); stroke-width: 2.6/);
  // The cap sits on the bigger ball: its centre 43 units out at 45° (43 / √2 = 30.4).
  assert.match(html, /<rect class="bomb-cap"[^>]*transform="rotate\(45 90.4 29.6\)"/);
});

test("the fuse is a rope: a dark edge and a tan core", () => {
  assert.match(rule(".bomb-fuse-edge"), /stroke: var\(--tile-ink\); stroke-width: 8.5/);
  assert.match(rule(".bomb-fuse-core"), /stroke: var\(--tile\); stroke-width: 4.6/);
});

test("the flame sits beyond the arrow's tip (72 units out)", () => {
  const html = renderBomb(still(), "");
  const [x, y] = (html.match(/class="bomb-flame-out" transform="translate\(([\d.]+) ([\d.]+)\)"/) ?? []).slice(1).map(Number);
  assert.ok(Math.hypot(x - 60, y - 60) >= 75, `the flame's base is ${Math.hypot(x - 60, y - 60).toFixed(1)} units out`);
});

test("a shadow under the ball, drawn first, that jolts with it", () => {
  const calm = renderBomb(still(), "");
  assert.match(calm, /<svg class="bomb-svg"[^>]*>\n<ellipse class="bomb-shadow" cx="60" cy="109.5" rx="32" ry="4.6"\/>/);
  assert.match(rule(".bomb-shadow"), /fill: black; opacity: 0.34; transform-origin: 60px 109.5px/);
  const boom = renderBomb(still({ explosion: { elapsedMs: 300 } }), "");
  assert.match(boom, /<ellipse class="bomb-shadow"[^>]* style="animation-delay:-300ms"\/>/);
  assert.match(rule(".bomb.exploding .bomb-shadow"), /animation: bomb-shadow-jolt 1200ms ease-out both/);
  const jolt = (k: string) => BOMB_CSS.match(new RegExp(`@keyframes ${k} \\{([^]*?)\\n\\}`))?.[1].replace(/\s+/g, " ").trim();
  assert.equal(jolt("bomb-shadow-jolt"), jolt("bomb-jolt"), "the same steps as the ball's jolt");
  const reduce = BOMB_CSS.slice(BOMB_CSS.indexOf("prefers-reduced-motion: reduce"));
  assert.match(reduce, /\.bomb\.exploding \.bomb-shadow[^{]*\{ animation: none; \}/);
});

test("tension grows the flame in one CSS animation from the turn's age, up to 1.45; absent when null", () => {
  const html = renderBomb(still({ tension: { elapsedMs: 12_345.6, running: true } }), "");
  assert.match(html, /^<div class="bomb[^"]*" data-bomb data-tension-ms="12346">/);
  const grow = html.match(/<g class="bomb-grow" style="([^"]*)">/);
  assert.ok(grow, "the flame sits in a growing group");
  assert.match(grow[1], /animation-delay:-12346ms/);
  assert.ok(!grow[1].includes("paused"));
  // Paused (or the game paused): held where it is.
  const held = renderBomb(still({ tension: { elapsedMs: 3000, running: false } }), "");
  assert.match(held, /<g class="bomb-grow" style="[^"]*animation-play-state:paused/);
  // The flicker speeds up from 0.9 s towards 0.45 s, in steps, as the turn goes on.
  assert.match(renderBomb(still({ tension: { elapsedMs: 0, running: true } }), ""), /class="bomb-flame" style="[^"]*animation-duration:0\.9s/);
  assert.match(renderBomb(still({ tension: { elapsedMs: 25_000, running: true } }), ""), /class="bomb-flame" style="[^"]*animation-duration:0\.45s/);
  assert.match(renderBomb(still({ tension: { elapsedMs: 60_000, running: true } }), ""), /class="bomb-flame" style="[^"]*animation-duration:0\.45s/);
  // The CSS: one animation over TENSION_FULL_MS, ease-in, forwards, to 1.45; only with motion allowed.
  assert.match(BOMB_CSS, /@keyframes bomb-grow \{ from \{ transform: scale\(1\); \} to \{ transform: scale\(1\.45\); \} \}/);
  assert.match(BOMB_CSS, /\.bomb-grow \{[^}]*animation: bomb-grow 25000ms ease-in forwards/);
  const noPref = BOMB_CSS.slice(BOMB_CSS.indexOf("@media (prefers-reduced-motion: no-preference)"));
  assert.ok(noPref.includes("animation: bomb-grow"), "the growth only with motion allowed");
  // Without tension: no attribute, no growth.
  for (const t of [null, undefined]) {
    const plain = renderBomb(still({ tension: t }), "");
    assert.ok(!plain.includes("data-tension-ms") && !plain.includes("bomb-grow"));
  }
});

// ---- sudden death ----

test("tensionProgress: 0 to 1 over 25 s, and in sudden death 0.6 to 1 over 8 s", () => {
  assert.equal(SUDDEN_TENSION_START, 0.6);
  assert.equal(SUDDEN_TENSION_FULL_MS, 8000);
  assert.equal(tensionProgress(0, false), 0);
  assert.equal(tensionProgress(TENSION_FULL_MS / 2, false), 0.5);
  assert.equal(tensionProgress(99_000, false), 1);
  assert.equal(tensionProgress(0, true), 0.6);
  assert.ok(Math.abs(tensionProgress(4000, true) - 0.8) < 1e-9);
  assert.equal(tensionProgress(8000, true), 1);
  assert.equal(tensionProgress(30_000, true), 1);
});

test("sudden death: the flame is drawn already grown, and grows to full in 8 s", () => {
  const html = renderBomb(still({ tension: { elapsedMs: 0, running: true, sudden: true } }), "");
  const grow = html.match(/<g class="bomb-grow sudden" style="([^"]*)">/);
  assert.ok(grow, "a sudden growing group");
  assert.match(grow[1], /transform:scale\(1\.162\)/);
  assert.match(grow[1], /animation-delay:-0ms/);
  // The flicker is already quick: 0.9 - 0.45 * 0.6 = 0.63, in steps of 0.05.
  assert.match(html, /class="bomb-flame" style="[^"]*animation-duration:0\.65s/);
  // The CSS: its own animation over 8 s from the grown size, only with motion allowed.
  const noPref = BOMB_CSS.slice(BOMB_CSS.indexOf("@media (prefers-reduced-motion: no-preference)"));
  assert.match(noPref, /\.bomb-grow\.sudden \{[^}]*animation: bomb-grow-sudden 8000ms ease-in forwards/);
  assert.match(noPref, /@keyframes bomb-grow-sudden \{ from \{ transform: scale\(1\.162\); \} to \{ transform: scale\(1\.45\); \} \}/);
});

// ---- The arrow's swing and where it stands (refinements 14 and 18) ----

test("the swing starts and ends on its angles, and its bounce is at most 4 degrees however far it turns", () => {
  for (const turn of [10, 24, 45, 90, 168, 180, -10, -60, -179]) {
    const at = (elapsedMs: number) => arrowAt({ from: 30, to: 30 + turn, elapsedMs });
    assert.equal(at(0), 30);
    assert.equal(at(ARROW_SWING_MS), 30 + turn);
    assert.equal(at(9_999), 30 + turn);
    let past = 0, last = 30;
    for (let ms = 0; ms <= ARROW_SWING_MS; ms += 5) {
      past = Math.max(past, (at(ms) - (30 + turn)) * Math.sign(turn));
      assert.ok(Math.abs(at(ms) - last) < Math.abs(turn) * 0.06 + 0.5, `no jump at ${ms} ms of ${turn}`);
      last = at(ms);
    }
    assert.ok(past > 0.3 && past <= 4, `${turn} degrees goes ${past.toFixed(1)} past`);
  }
});

test("the page's swing is the same curve: keyframes from arrowAt, and a still arrow for reduced motion", () => {
  const frames = BOMB_CSS.match(/@keyframes bomb-swing \{([^]*?)\n\}/)![1];
  const html = renderBomb(still({ arrow: { from: 10, to: 100, elapsedMs: 100 } }), "");
  const bump = Number(html.match(/--bump:([-\d.]+)deg/)![1]);
  const steps = [...frames.matchAll(/([\d.]+)% \{ transform: rotate\(calc\(var\(--from\) \+ \(var\(--to\) - var\(--from\)\) \* ([\d.]+) \+ var\(--bump\) \* ([\d.]+)\)\)/g)];
  assert.ok(steps.length >= 12);
  for (const [, pct, p, b] of steps) {
    const css = 10 + 90 * Number(p) + bump * Number(b);
    assert.ok(Math.abs(css - arrowAt({ from: 10, to: 100, elapsedMs: (Number(pct) / 100) * ARROW_SWING_MS })) < 0.2, `${pct}%`);
  }
  assert.match(rule(".bomb-arrow.swing"), /animation: bomb-swing 600ms linear both/);
});

test("the arrow stands a little further out where the bomb's cap and fuse are, up and to the right", () => {
  const out = (deg: number) => Number(renderBomb(still({ arrow: { from: deg, to: deg, elapsedMs: 9_999 } }), "").match(/--out:([\d.]+)px/)?.[1] ?? 0);
  assert.equal(out(45), 5);
  assert.equal(out(405), 5);
  assert.equal(out(-315), 5);
  for (const deg of [0, 90, 135, 180, 225, 270, -90]) assert.equal(out(deg), 0, String(deg));
  assert.ok(out(60) > 0 && out(60) < 5);
  // Its tip (72 units out) stays short of the flame's base, 77 out.
  assert.ok(72 + out(45) <= 77.5);
});
