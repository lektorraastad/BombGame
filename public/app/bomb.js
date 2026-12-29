// The bomb: its drawing, the flickering flame, the burning fuse, the turn arrow and the explosion,
// all in this one file. A new bomb design means replacing this file, keeping renderBomb, BOMB_CSS,
// ARROW_SWING_MS, EXPLOSION_MS, data-bomb on the root and data-countdown on the number.
// (data-tension-ms on the root shows the hidden fuse's turn age, for tests.)
//
// Pure: renderBomb returns an HTML string. The pages replace their HTML on every view, so every
// animation is started part-way through with a negative animation-delay of the time already gone.
// Colours come only from the theme's named colours (themes.css).
import { URGENT_MS } from "./countdown.js";

/** How long the arrow takes to swing to the next player, with a small bounce at the end. */
export const ARROW_SWING_MS = 600;
/** The bounce: how far past its seat the arrow goes at most, in degrees. A short swing bounces less. */
const ARROW_BOUNCE = 4;

/** The swing at t (0 to 1): the share of the way gone, and the share of the bounce. @param {number} t */
const swingCurve = (t) => ({
  gone: 1 - (1 - t) ** 4,
  bounce: t <= 0.4 || t >= 1 ? 0 : Math.sin((Math.PI * (t - 0.4)) / 0.6),
});
/** A swing's bounce in degrees, the way it turns. @param {number} turn */
const swingBump = (turn) => Math.sign(turn) * Math.min(ARROW_BOUNCE, Math.abs(turn) / 6);

/**
 * The arrow's angle part-way through a swing: the same curve as the CSS animation (bomb-swing, made from
 * it below), so a swing that is interrupted can go on from where the arrow is.
 * @param {{ from: number, to: number, elapsedMs: number }} swing @returns {number}
 */
export function arrowAt({ from, to, elapsedMs }) {
  if (!(elapsedMs < ARROW_SWING_MS)) return to;
  const { gone, bounce } = swingCurve(Math.max(0, elapsedMs) / ARROW_SWING_MS);
  return from + (to - from) * gone + swingBump(to - from) * bounce;
}

/** How much further out the arrow stands where it would lie on the cap, and how near (degrees) that begins. */
const ARROW_OUT = 5;
const ARROW_OUT_WITHIN = 40;
/** @param {number} deg */
const arrowOut = (deg) => {
  const off = Math.abs(((((deg - 45) % 360) + 540) % 360) - 180); // from the cap, at 45 degrees
  return num(ARROW_OUT * Math.max(0, 1 - off / ARROW_OUT_WITHIN), 1);
};
/** How long the explosion plays. */
export const EXPLOSION_MS = 1200;

/**
 * The arrow's swing. `was` is the swing it interrupted, as it stood then: the renderer that turns the angles
 * for an oval (render-circle.js) works the start out again from it.
 * @typedef {{ from: number, to: number, elapsedMs: number, was?: ArrowSwing }} ArrowSwing
 */
/** @typedef {{
 *   lit: boolean,                                            // false: no flame, fuse unlit (lobby)
 *   arrow: null | ArrowSwing,  // degrees; null = no arrow (lobby, Everyone)
 *   countdownMs: number | null,                              // visible timer → number on the bomb with data-countdown
 *   fuse: null | { totalMs: number, elapsedMs: number },     // visible timer → fuse burns down over totalMs
 *   explosion: null | { elapsedMs: number },                 // within EXPLOSION_MS of an explosion
 *   tension?: Tension,                                       // hidden fuse: the flame grows as the turn goes on
 *   bare?: boolean,                                          // no fuse and no flame of its own (the first screens draw them with the name)
 * }} BombState */
/**
 * The hidden fuse's turn: how long it has gone, and whether it is still going (playing, not paused).
 * The flame grows over TENSION_FULL_MS as one CSS animation, so it needs no redraws. In sudden death (`sudden`) the flame starts grown.
 * @typedef {null | { elapsedMs: number, running: boolean, sudden?: boolean }} Tension
 */

/** How long a hidden-fuse turn lasts before the flame is at its biggest (and flickers fastest). */
export const TENSION_FULL_MS = 25000;
/** The flame's size at TENSION_FULL_MS. */
const TENSION_SCALE = 1.45;
/** Sudden death: the fuses are 4 to 8 s, so the flame starts this far into its growth ... */
export const SUDDEN_TENSION_START = 0.6;
/** ... and reaches its biggest this long into the turn. */
export const SUDDEN_TENSION_FULL_MS = 8000;

/**
 * How far the hidden fuse's turn has gone, from 0 to 1: over TENSION_FULL_MS, or in sudden death from
 * SUDDEN_TENSION_START over SUDDEN_TENSION_FULL_MS. The flame and the tick both follow it.
 * @param {number} ageMs @param {boolean} sudden
 */
export function tensionProgress(ageMs, sudden) {
  const age = Math.max(0, num(ageMs));
  if (sudden) return SUDDEN_TENSION_START + (1 - SUDDEN_TENSION_START) * Math.min(1, age / SUDDEN_TENSION_FULL_MS);
  return Math.min(1, age / TENSION_FULL_MS);
}

/** The flame's size at progress p (ease-in, as the animation). @param {number} p */
const growScale = (p) => 1 + (TENSION_SCALE - 1) * p * p;

// ---- The drawing, in a 120 × 120 box. The body is in the middle, so the arrow turns about it. ----

const R_BODY = 41;
/** The fuse is an arc of a circle: it leaves the cap going up, then curls over to the right. */
const FUSE_R = 18;
const FUSE_START = { x: 60 + 49 * Math.SQRT1_2, y: 60 - 49 * Math.SQRT1_2 }; // the top of the cap
const FUSE_C = { x: FUSE_START.x + FUSE_R, y: FUSE_START.y };
const FUSE_FROM_DEG = 180; // where the fuse leaves the cap, on the arc's circle
const FUSE_TO_DEG = 285; // the fuse's tip
const FUSE_STUB_DEG = 195; // how far it burns down: a short stub is left at the end
/** How far the flame travels back along the arc as the fuse burns, and how much fuse goes. */
const TRAVEL_DEG = FUSE_TO_DEG - FUSE_STUB_DEG;
const BURNT = (100 * TRAVEL_DEG) / (FUSE_TO_DEG - FUSE_FROM_DEG); // in pathLength units of 100

/** @param {number} deg */
const onFuse = (deg) => ({
  x: FUSE_C.x + FUSE_R * Math.cos((deg * Math.PI) / 180),
  y: FUSE_C.y + FUSE_R * Math.sin((deg * Math.PI) / 180),
});
const TIP = onFuse(FUSE_TO_DEG);

/** @param {number} v */
const f1 = (v) => v.toFixed(1);
const px = (/** @type {{ x: number, y: number }} */ p) => `${f1(p.x)}px ${f1(p.y)}px`;

/** A star's points around (60, 60). @param {number} n @param {number} outer @param {number} inner @param {number} turn */
function star(n, outer, inner, turn) {
  return Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = ((i * 180) / n + turn) * (Math.PI / 180);
    return `${f1(60 + r * Math.sin(a))},${f1(60 - r * Math.cos(a))}`;
  }).join(" ");
}

const FUSE_D = `M${f1(FUSE_START.x)} ${f1(FUSE_START.y)} A${FUSE_R} ${FUSE_R} 0 0 1 ${f1(TIP.x)} ${f1(TIP.y)}`;

/** The cap's centre: on the ball's edge at 45°, up and to the right. */
const CAP = { x: 60 + 43 * Math.SQRT1_2, y: 60 - 43 * Math.SQRT1_2 };

/** The ball (polish batch 1, "design 2 with the shadow and gloss"): a thin light ring round it, the red
 * fill, a darker bottom edge, a dark outline in the tiles' ink, a curved gloss with a dot, and a cap in
 * the tile colour. The bomb and the letter tiles look like one set. */
const BODY = `<circle class="bomb-ring" cx="60" cy="60" r="${f1(R_BODY + 3.2)}"/>
<circle class="bomb-shell" cx="60" cy="60" r="${R_BODY}"/>
<path class="bomb-shade" d="M100.75 55.5 A41 41 0 1 1 19.25 55.5 A41 41 0 0 0 100.75 55.5 Z"/>
<circle class="bomb-outline" cx="60" cy="60" r="${R_BODY}"/>
<path class="bomb-gloss" d="M27.1 48.0 A35 35 0 0 1 45.2 28.3"/>
<circle class="bomb-gloss-dot" cx="25.6" cy="54.6" r="2.1"/>
<rect class="bomb-cap" x="${f1(CAP.x - 9)}" y="${f1(CAP.y - 6)}" width="18" height="12" rx="3" transform="rotate(45 ${f1(CAP.x)} ${f1(CAP.y)})"/>`;

/** The ground shadow under the ball. Outside the body, so it stays on the ground; in an explosion it
 * widens and narrows with the ball's jolt about its own middle (Roy's choice B, 12 December 2026). */
const SHADOW = `<ellipse class="bomb-shadow" cx="60" cy="109.5" rx="32" ry="4.6"`;

const FLAME = `<path class="bomb-flame-out" transform="translate(${f1(TIP.x)} ${f1(TIP.y)})" d="M0 3C-7 3-9-4-6-10C-4-14-1-16-1-24C4-19 9-13 8-5C7 0 4 3 0 3Z"/>
<path class="bomb-flame-in" transform="translate(${f1(TIP.x)} ${f1(TIP.y)})" d="M0 2C-4 2-5-3-3-7C-2-10 0-11 0-15C3-11 5-7 4-3C4 0 2 2 0 2Z"/>`;

/** The turn arrow, pointing up before it is turned. It starts at least 52.8 units
 * out (its base corners; the notch between them is 56 out), clear of the prompt's
 * tiles and label (they sit above the drawing and would hide its base when it points sideways), and
 * its tip stops 72 units out, short of the inner ring's seats. It is drawn after the fuse, so it stays
 * on top where it crosses it, and before the flame: on the bigger ball the fuse keeps its length, so
 * the flame's base (about 77 out) is beyond the arrow's tip and never covered by it. */
const ARROW = `<polygon points="60,-12 77,10 60,4 43,10"/>`;

/** Bits flying out of the explosion, every 30°. */
const DEBRIS_ANGLES = Array.from({ length: 12 }, (_, i) => i * 30 + 15);

/** A whole number of ms (or tenth of a degree) for a style value; anything odd becomes 0. */
const num = (/** @type {unknown} */ v, digits = 0) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const k = 10 ** digits;
  return Math.round(n * k) / k;
};

/**
 * The bomb as an HTML string.
 * @param {BombState} state
 * @param {string} inner trusted HTML placed on the bomb's body (the renderers escape their own text)
 * @returns {string}
 */
export function renderBomb(state, inner) {
  const ms = typeof state.countdownMs === "number" && Number.isFinite(state.countdownMs) ? Math.max(0, state.countdownMs) : null;
  const boom = state.explosion ? num(state.explosion.elapsedMs) : null;
  const lit = state.lit === true;
  const cls = `bomb${lit ? " lit" : ""}${ms !== null && ms <= URGENT_MS ? " urgent" : ""}${boom !== null ? " exploding" : ""}`;

  // The fuse: burning down while lit with a visible timer, held where it was while unlit.
  const fuse = state.fuse;
  const total = fuse ? Math.max(1, num(fuse.totalMs)) : 1;
  const gone = fuse ? Math.max(0, num(fuse.elapsedMs)) : 0;
  const burning = lit && fuse !== null;
  const burnStyle = `animation-duration:${total}ms;animation-delay:-${gone}ms`;
  const fuseOpen = burning
    ? `<g class="bomb-fuse burning" style="${burnStyle}">`
    : fuse
      ? `<g class="bomb-fuse" style="stroke-dashoffset:${f1((BURNT * Math.min(gone, total)) / total)}">`
      : `<g class="bomb-fuse">`;
  const fusePaths = state.bare === true ? "" : `${fuseOpen}<path class="bomb-fuse-edge" pathLength="100" d="${FUSE_D}"/><path class="bomb-fuse-core" pathLength="100" d="${FUSE_D}"/></g>`;

  // The flame rides the tip of the fuse and flickers; the burst takes its place in an explosion.
  // The flicker starts from a clock that keeps running between redraws, so it never restarts.
  const flickerAt = num(fuse ? fuse.elapsedMs : state.arrow ? state.arrow.elapsedMs : 0);
  // The hidden fuse's tension: the flame grows in one animation started part-way through, held while
  // the turn is paused, and flickers faster in steps of 0.05 s (each new view may take the next step).
  const t = state.tension;
  const age = t && typeof t === "object" ? Math.max(0, num(t.elapsedMs)) : null;
  const sudden = t?.sudden === true;
  const flickerS = age === null ? null : Math.round(20 * (0.9 - 0.45 * tensionProgress(age, sudden))) / 20;
  const flickerStyle = `animation-delay:-${flickerAt}ms${flickerS === null ? "" : `;animation-duration:${flickerS}s`}`;
  const flickering = `<g class="bomb-flame" style="${flickerStyle}">${FLAME}</g>`;
  // Without motion the flame is drawn at its size for now (ease-in, as the animation), on each view.
  const p = age === null ? 0 : tensionProgress(age, sudden);
  const flameInner = age === null
    ? flickering
    : `<g class="bomb-grow${sudden ? " sudden" : ""}" style="transform:scale(${num(growScale(p), 3)});animation-delay:-${age}ms${t?.running ? "" : ";animation-play-state:paused"}">${flickering}</g>`;
  const flame = !lit || boom !== null || state.bare === true
    ? ""
    : burning
      ? `<g class="bomb-travel" style="${burnStyle}"><g class="bomb-upright" style="${burnStyle}">${flameInner}</g></g>`
      : flameInner;

  // The arrow: swinging for ARROW_SWING_MS, then still at --to.
  let arrow = "";
  if (state.arrow) {
    const to = num(state.arrow.to, 1);
    const from = num(state.arrow.from, 1);
    const elapsed = num(state.arrow.elapsedMs);
    const [out, outFrom] = [arrowOut(to), arrowOut(from)];
    const stand = `--to:${to}deg${out ? `;--out:${out}px` : ""}`;
    arrow = elapsed >= ARROW_SWING_MS
      ? `<g class="bomb-arrow" style="${stand}">${ARROW}</g>`
      : `<g class="bomb-arrow swing" style="--from:${from}deg;${stand}${outFrom ? `;--out-from:${outFrom}px` : ""};--bump:${num(swingBump(to - from), 1)}deg;animation-delay:-${Math.max(0, elapsed)}ms">${ARROW}</g>`;
  }

  const delay = boom === null ? "" : ` style="animation-delay:-${boom}ms"`;
  const explosion = boom === null
    ? ""
    : `<svg class="bomb-boom" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
<circle class="bomb-shock" cx="60" cy="60" r="46"${delay}/>
${DEBRIS_ANGLES.map((a, i) => `<circle class="bomb-debris${i % 2 ? " alt" : ""}" cx="60" cy="60" r="${i % 3 ? 4 : 6}" style="--a:${a}deg;animation-delay:-${boom}ms"/>`).join("")}
<polygon class="bomb-burst" points="${star(12, 62, 34, 0)}"${delay}/>
<polygon class="bomb-burst-core" points="${star(9, 38, 20, 20)}"${delay}/>
</svg>`;

  const count = ms === null ? "" : `<span class="bomb-count" data-countdown>${Math.ceil(ms / 1000)}</span>`;
  const tensionAttr = age === null ? "" : ` data-tension-ms="${age}"`;
  return `<div class="${cls}" data-bomb${tensionAttr}><svg class="bomb-svg" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
${SHADOW}${delay}/>
${fusePaths}
<g class="bomb-body"${delay}>${BODY}</g>
${arrow}${flame}
</svg><div class="bomb-face">${inner}${count}</div>${explosion}</div>`;
}

/** The swing's keyframes, from swingCurve: 20 steps, straight lines between them. */
const SWING_FRAMES = Array.from({ length: 21 }, (_, i) => {
  const { gone, bounce } = swingCurve(i / 20);
  const [g, b] = [num(gone, 4), num(bounce, 4)];
  return `  ${i * 5}% { transform: rotate(calc(var(--from) + (var(--to) - var(--from)) * ${g} + var(--bump) * ${b})) `
    + `translateY(calc(-1 * (var(--out-from, 0px) + (var(--out, 0px) - var(--out-from, 0px)) * ${g}))); }`;
}).join("\n");

/** Every bomb style, keyframe and reduced-motion rule. The page puts it in a <style> once. */
export const BOMB_CSS = `
.bomb {
  position: relative; display: inline-block; flex: none; vertical-align: middle; line-height: 1;
  width: var(--bomb-size, 8em); aspect-ratio: 1; container-type: inline-size;
}
.bomb-svg, .bomb-boom { position: absolute; inset: 0; width: 100%; height: 100%; display: block; overflow: visible; pointer-events: none; }
.bomb-svg *, .bomb-boom * { transform-box: view-box; }

.bomb-shadow { fill: black; opacity: 0.34; transform-origin: 60px 109.5px; }
.bomb-ring { fill: none; stroke: var(--bomb-rim); stroke-width: 2.6; }
.bomb-shell { fill: var(--bomb); }
.bomb-shade { fill: var(--bomb-shade); }
.bomb-outline { fill: none; stroke: var(--tile-ink); stroke-width: 2.8; }
.bomb-gloss { fill: none; stroke: white; stroke-width: 4.6; stroke-linecap: round; opacity: 0.42; }
.bomb-gloss-dot { fill: white; opacity: 0.5; }
.bomb-cap { fill: var(--tile); stroke: var(--tile-ink); stroke-width: 2.6; }
.bomb-body { transform-origin: 60px 60px; }

.bomb-fuse { stroke-dasharray: 100 200; stroke-dashoffset: 0; }
.bomb-fuse path { fill: none; stroke-linecap: round; }
.bomb-fuse-edge { stroke: var(--tile-ink); stroke-width: 8.5; }
.bomb-fuse-core { stroke: var(--tile); stroke-width: 4.6; }
.bomb-fuse.burning { animation: bomb-burn linear both; }
.bomb-travel { transform-origin: ${px(FUSE_C)}; animation: bomb-travel linear both; }
.bomb-upright { transform-origin: ${px(TIP)}; animation: bomb-upright linear both; }

.bomb-flame { transform-origin: ${px(TIP)}; animation: bomb-flicker 0.5s ease-in-out infinite; }
.bomb-flame-out { fill: var(--lives); stroke: var(--spark); stroke-width: 1.5; stroke-linejoin: round; }
.bomb-flame-in { fill: var(--spark); }
.urgent .bomb-flame { animation-duration: 0.22s; }
.bomb-grow { transform-origin: ${px(TIP)}; }

.bomb-arrow { transform-origin: 60px 60px; transform: rotate(var(--to)) translateY(calc(-1 * var(--out, 0px))); }
.bomb-arrow polygon { fill: var(--spark); stroke: var(--tile-ink); stroke-width: 2.5; stroke-linejoin: round; }
.bomb-arrow.swing { animation: bomb-swing ${ARROW_SWING_MS}ms linear both; }

.bomb-face {
  position: absolute; left: 50%; top: 50%; width: ${f1((200 * R_BODY) / 120)}%; height: ${f1((200 * R_BODY) / 120)}%;
  transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2cqw;
}
.bomb-count {
  font-family: var(--font-display, sans-serif); font-weight: 800; font-size: 18cqw; line-height: 1;
  font-variant-numeric: tabular-nums; color: var(--names);
}
/* The number shares the face with the prompt type and the prompt's tiles above it, so it stays
   smaller than the tiles. On the bomb itself: spark is at least 3:1 on every bomb (Workshop red
   included), lives is not. */
.urgent .bomb-count { color: var(--spark); font-size: 21cqw; }
.urgent .bomb-body { animation: bomb-shake 0.25s linear infinite; }

.bomb.exploding .bomb-body { animation: bomb-jolt ${EXPLOSION_MS}ms ease-out both; }
.bomb.exploding .bomb-shadow { animation: bomb-shadow-jolt ${EXPLOSION_MS}ms ease-out both; }
.bomb-boom * { transform-origin: 60px 60px; }
.bomb-burst { fill: var(--spark); stroke: var(--lives); stroke-width: 4; stroke-linejoin: round; animation: bomb-burst ${EXPLOSION_MS}ms ease-out both; }
.bomb-burst-core { fill: var(--lives); animation: bomb-burst-core ${EXPLOSION_MS}ms ease-out both; }
.bomb-shock { fill: none; stroke: var(--spark); stroke-width: 5; animation: bomb-shock ${EXPLOSION_MS}ms ease-out both; }
.bomb-debris { fill: var(--spark); animation: bomb-debris ${EXPLOSION_MS}ms cubic-bezier(0.2, 0.7, 0.3, 1) both; }
.bomb-debris.alt { fill: var(--lives); }

@keyframes bomb-burn { from { stroke-dashoffset: 0; } to { stroke-dashoffset: ${f1(BURNT)}; } }
@keyframes bomb-travel { from { transform: rotate(0deg); } to { transform: rotate(-${TRAVEL_DEG}deg); } }
@keyframes bomb-upright { from { transform: rotate(0deg); } to { transform: rotate(${TRAVEL_DEG}deg); } }
@keyframes bomb-flicker {
  0%, 100% { transform: scale(1, 1) rotate(0deg); }
  20% { transform: scale(0.9, 1.14) rotate(-5deg); }
  45% { transform: scale(1.08, 0.88) rotate(3deg); }
  70% { transform: scale(0.94, 1.1) rotate(-2deg); }
  85% { transform: scale(1.04, 0.95) rotate(4deg); }
}
@keyframes bomb-swing {
${SWING_FRAMES}
}
@keyframes bomb-shake {
  0%, 100% { transform: translate(0, 0) rotate(0deg); }
  25% { transform: translate(-2px, 1px) rotate(-4deg); }
  50% { transform: translate(2px, -1px) rotate(3deg); }
  75% { transform: translate(-1px, 2px) rotate(-2deg); }
}
@keyframes bomb-jolt {
  0% { transform: scale(1); }
  8% { transform: scale(1.16); }
  18% { transform: scale(0.9); }
  32%, 100% { transform: scale(1); }
}
@keyframes bomb-shadow-jolt {
  0% { transform: scale(1); }
  8% { transform: scale(1.16); }
  18% { transform: scale(0.9); }
  32%, 100% { transform: scale(1); }
}
@keyframes bomb-burst {
  0% { transform: scale(0.2) rotate(0deg); opacity: 1; }
  22% { transform: scale(1.05) rotate(8deg); opacity: 1; }
  60% { transform: scale(1.18) rotate(12deg); opacity: 0.9; }
  100% { transform: scale(1.35) rotate(16deg); opacity: 0; }
}
@keyframes bomb-burst-core {
  0% { transform: scale(0.1); opacity: 1; }
  18% { transform: scale(1.1); opacity: 1; }
  55% { transform: scale(0.95); opacity: 0.8; }
  100% { transform: scale(0.6); opacity: 0; }
}
@keyframes bomb-shock {
  0% { transform: scale(0.5); opacity: 1; stroke-width: 8; }
  60%, 100% { transform: scale(2.3); opacity: 0; stroke-width: 1; }
}
@keyframes bomb-debris {
  0% { transform: rotate(var(--a)) translateY(-20px) scale(1); opacity: 1; }
  75% { opacity: 1; }
  100% { transform: rotate(var(--a)) translateY(-100px) scale(0.4); opacity: 0; }
}
@keyframes bomb-flash { from { opacity: 1; } to { opacity: 0; } }

/* The hidden fuse's growing flame, started part-way through (animation-delay on the element). Without
   motion allowed, its inline scale is the size for now, updated on each view. */
@media (prefers-reduced-motion: no-preference) {
  .bomb-grow { animation: bomb-grow ${TENSION_FULL_MS}ms ease-in forwards; }
  @keyframes bomb-grow { from { transform: scale(1); } to { transform: scale(${TENSION_SCALE}); } }
  .bomb-grow.sudden { animation: bomb-grow-sudden ${SUDDEN_TENSION_FULL_MS}ms ease-in forwards; }
  @keyframes bomb-grow-sudden { from { transform: scale(${num(growScale(SUDDEN_TENSION_START), 3)}); } to { transform: scale(${TENSION_SCALE}); } }
}

/* Reduced motion: the flame is still, the arrow jumps, the fuse moves only when the screen is
   redrawn, and the explosion is a brief still flash. */
@media (prefers-reduced-motion: reduce) {
  .bomb-flame, .bomb-arrow.swing, .urgent .bomb-body, .bomb.exploding .bomb-body, .bomb.exploding .bomb-shadow { animation: none; }
  .bomb-fuse.burning, .bomb-travel, .bomb-upright { animation-play-state: paused; }
  .bomb-shock, .bomb-debris { display: none; }
  .bomb-burst, .bomb-burst-core { transform: none; animation: bomb-flash 500ms step-end both; }
}
`;
