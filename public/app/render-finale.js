// The finale: the game's circle at the end, drawn at a given time since the results showed. A lit
// fuse burns one lap round the seats from the winner's seat; each seat hops as the flame passes, the
// others dim and the top three light up. Third and second place walk to the middle and their names
// pop in as tiles; the bomb goes, the winner walks in where it was, and a burst of tiles goes off.
// Pure: returns an HTML string, and every nickname goes through esc() (here or in tiles.js).
// Drawn once: CSS runs the rest. Every moment is a delay of (its time − elapsedMs) in an inline
// custom property, so a redraw part-way through carries on where it was. elapsedMs null is the end
// picture: every delay is far in the past. style.css ("The finale") holds the end states, and the
// movement only with motion allowed.
import { esc } from "./escape.js";
import { renderBomb } from "./bomb.js";
import { avatarImg } from "./avatars.js";
import { tiles } from "./tiles.js";
import { seatPosition, seatedPlayers, ONE_RING_MAX } from "./circle-geometry.js";
import { FINALE, lapPlan, fusePath } from "./finale.js";

/**
 * @typedef {{
 *   elapsedMs: number | null,  // ms since the results showed; null: the end picture
 *   compact: boolean,          // the laptop's circle
 *   aspect?: number,           // the ring box's width / height, measured by the page
 *   meId?: string,             // the student's own seat, on a laptop
 * }} FinaleOptions
 */

/** The end picture's elapsed time: every moment, the last tile included, long over. */
const ENDED = 2 * FINALE.END + 1000;
/** The bomb in the middle, unlit, until it shrinks away. */
const QUIET = { lit: false, arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null };

/**
 * Where each place gathers, from the mockup (a 900 x 520 ring; 1 px there is 1/5.2 cqh here). x is
 * from the middle in cqh, y the seat's centre from the middle in cqh; s scales the emoji, font is the
 * name's tiles in cqh.
 * @typedef {{ x: number, y: number, s: number, font: number, drop?: number }} PlaceSpot
 * @type {Record<1 | 2 | 3, PlaceSpot>}
 */
const SPOTS = {
  1: { x: 0, y: -7.69, s: 2.3, font: 6.92 },
  2: { x: -28.85, y: 15.77, s: 1.5, font: 4.23 },
  3: { x: 28.85, y: 15.77, s: 1.5, font: 4.23 },
};
/**
 * With two rings the middle is the inner ring (30% x 29% of the box, less a seat's size), so the
 * spots move in and up and everything is 0.8 the size. The x of 2 and 3 also shrinks on a narrower
 * ring. @param {1 | 2 | 3} place @param {number} aspect @returns {PlaceSpot}
 */
function twoRingSpot(place, aspect) {
  if (place === 1) return { x: 0, y: -9, s: 1.84, font: 5.54 };
  const x = Math.min(22, 0.42 * innerRoom(aspect));
  return { x: place === 2 ? -x : x, y: 9, s: 1.2, font: 3.38 };
}
/**
 * The laptop's two rings: its ring never fades, so the group stays in the inner ring for good. It
 * uses that room's full height: the winner higher and a little larger, its name dropped (drop, cqh)
 * clear of its emoji; 2 and 3 further out (to where the inner ring's lower seats begin) and larger.
 * @param {1 | 2 | 3} place @param {number} aspect @returns {PlaceSpot}
 */
function laptopTwoRingSpot(place, aspect) {
  if (place === 1) return { x: 0, y: -12.7, s: 1.9, font: 5.3, drop: 0.8 };
  const x = Math.min(22, 0.52 * innerRoom(aspect));
  return { x: place === 2 ? -x : x, y: 6, s: 1.3, font: 3.7 };
}
/**
 * One ring: the mockup's spots, with 2 and 3 moved in on a narrow ring (the laptop's 4:3), so their
 * names clear the side seats. The projector's wide ring keeps the mockup's x.
 * @param {1 | 2 | 3} place @param {number} aspect @returns {PlaceSpot}
 */
function oneRingSpot(place, aspect) {
  const spot = SPOTS[place];
  if (place === 1) return spot;
  const x = Math.min(Math.abs(spot.x), 18 * aspect);
  return { ...spot, x: place === 2 ? -x : x };
}
/** How far out from the middle (cqh) the inner ring leaves room, sideways. @param {number} aspect */
const innerRoom = (aspect) => 30 * aspect - 9;
/** The emoji sits this far above the spot (cqh per unit of s); the name's tiles this far below. */
const UP = 1.923;
const DOWN = 3.846;
const DOWN_PLUS = 0.385;
/** About how wide the emoji is before scaling, a tile with its gap (em), and the gap between students. */
const EMOJI_CQH = 6.5;
const TILE_EM = 1.12;
const SIDE_GAP = 3;
/** Several students in one place stand side by side at this size; more than this many in a row wrap. */
const SHARED = 0.75;
const PER_ROW = 4;
/** The burst's letters: "WORDFIRE" twice. */
const BURST = Array.from("WORDFIREWORDFIRE");

/** drop: how much lower (cqh) the name sits than DOWN puts it. @typedef {{ x: number, y: number, s: number, font: number, f: number, drop: number }} Spot */

/** @param {unknown} n */
const hearts = (n) => "❤".repeat(Math.max(0, Math.min(Math.floor(Number(n)) || 0, 10)));
/** @param {number} v */
const num = (v) => (Math.round(v * 100) / 100).toString();

/**
 * The places that can be drawn: place 1, 2 or 3 for a seated player, each player once.
 * @param {any} view @param {any[]} seated
 * @returns {Map<string, 1 | 2 | 3>}
 */
function placesOf(view, seated) {
  const list = Array.isArray(view?.results?.places) ? view.results.places : [];
  const ids = new Set(seated.map((p) => p.id));
  /** @type {Map<string, 1 | 2 | 3>} */
  const out = new Map();
  for (const e of list) {
    if (!e || typeof e.id !== "string" || !ids.has(e.id) || out.has(e.id)) continue;
    if (e.place === 1 || e.place === 2 || e.place === 3) out.set(e.id, e.place);
  }
  return out;
}

/**
 * Where each student of one place stands in the middle: side by side, centred on the place's spot,
 * smaller when shared, and smaller still when they wouldn't fit across. Many winners stand in rows.
 * @param {1 | 2 | 3} place @param {string[]} names in seat order @param {number} aspect
 * @param {boolean} two two rings: the inner ring's middle
 * @param {boolean} compact the laptop's circle
 * @returns {Spot[]} x, y of the seat's centre from the middle in cqh; the name's tiles go DOWN
 *   below it; f is the size against the place's own spot
 */
function gather(place, names, aspect, two, compact) {
  const spot = two ? (compact ? laptopTwoRingSpot : twoRingSpot)(place, aspect) : oneRingSpot(place, aspect);
  const k = names.length;
  const rowsN = Math.ceil(k / PER_ROW);
  const perRow = Math.ceil(k / rowsN);
  const rows = Array.from({ length: rowsN }, (_, r) => names.slice(r * perRow, (r + 1) * perRow));
  // The widths at full size: the emoji or the name, whichever is wider.
  const width = (/** @type {string} */ name) => Math.max(EMOJI_CQH * spot.s, TILE_EM * Array.from(name).length * spot.font);
  const rowWidth = (/** @type {string[]} */ row) => row.reduce((w, n) => w + width(n), 0) + SIDE_GAP * (row.length - 1);
  const widest = Math.max(...rows.map(rowWidth));
  // Place 1 has the width of the ring; 2 and 3 their half, clear of the middle and of the edge.
  // (On the laptop 2 and 3 sit lower in the inner ring, where it is narrower.)
  const edge = two ? (compact ? 0.86 : 1) * innerRoom(aspect) : aspect * 50 - 4;
  const room = place === 1
    ? (two ? 2 * 0.9 * innerRoom(aspect) : 0.86 * aspect * 100)
    : 2 * Math.max(8, Math.min(Math.abs(spot.x) - 3, edge - Math.abs(spot.x)));
  const pitch = EMOJI_CQH * spot.s + 1.3 * spot.font + 4;
  let f = Math.min(k > 1 ? SHARED : 1, room / widest);
  if (rowsN > 1) f = Math.min(f, 64 / (rowsN * pitch));
  /** @type {Spot[]} */
  const out = [];
  rows.forEach((row, r) => {
    const y = spot.y + (r - (rowsN - 1) / 2) * pitch * f;
    let x = spot.x - (rowWidth(row) * f) / 2;
    for (const name of row) {
      const w = width(name) * f;
      out.push({ x: x + w / 2, y, s: spot.s * f, font: spot.font * f, f, drop: (spot.drop ?? 0) * f });
      x += w + SIDE_GAP * f;
    }
  });
  return out;
}

/**
 * The burst: 16 letter tiles flying out from the winner and fading, each in its own fixed direction.
 * @param {(ms: number) => string} at
 */
function burst(at) {
  const parts = BURST.map((c, i) => {
    const a = ((i + 0.5) / BURST.length) * 2 * Math.PI;
    const r = i % 2 ? 33.65 : 45.19; // cqh
    const spin = ((i * 53) % 90) - 45;
    return `<span class="b" style="--bx:${num(Math.cos(a) * r)}cqh;--by:${num(Math.sin(a) * r * 0.66)}cqh;--spin:${spin}deg"><span class="tile">${c}</span></span>`;
  });
  return `<div class="burst" style="--b0:${at(FINALE.POP + 40)}" aria-hidden="true">${parts.join("")}</div>`;
}

/** The flame: a flickering drop round the theme's lives and spark colours with a soft glow, its base on the path. */
const FLAME =
  `<g class="flame-out"><circle class="glow" cx="0" cy="-3.33" r="9.23" fill="url(#finale-glow)"/><g class="flick">`
  + `<g transform="translate(-3.85 -10) scale(0.1923)">`
  + `<path class="flame-a" d="M20 0 C27 13 40 22 37 38 C35 50 27 56 20 56 C12 56 3 50 3 38 C3 25 14 19 20 0Z"/>`
  + `<path class="flame-b" d="M20 22 C24 30 30 34 28 43 C27 50 23 52 20 52 C16 52 12 49 12 43 C12 35 18 31 20 22Z"/>`
  + `</g></g></g>`;

/**
 * The finale ring at elapsedMs since the results showed.
 * @param {any} view a projector or player view in the results phase
 * @param {FinaleOptions} opts
 * @returns {string}
 */
export function renderFinale(view, opts) {
  const seated = seatedPlayers(view);
  const n = seated.length;
  const aspect = typeof opts.aspect === "number" && Number.isFinite(opts.aspect) && opts.aspect > 0 ? opts.aspect : 1;
  const e = typeof opts.elapsedMs === "number" && Number.isFinite(opts.elapsedMs) ? Math.max(0, opts.elapsedMs) : ENDED;
  /** A moment's delay: how long until it starts (negative once it has). @param {number} ms */
  const at = (ms) => `${Math.round(ms - e)}ms`;

  const placed = placesOf(view, seated);
  const seatPlaces = seated.map((p) => placed.get(p.id) ?? 0);
  const { start, dir, passMs } = lapPlan(n, seatPlaces, aspect);
  const { d } = fusePath(n, start, dir, aspect);
  const small = n > ONE_RING_MAX;

  /** @type {Map<number, Spot>} seat index to its spot in the middle */
  const spots = new Map();
  for (const place of /** @type {const} */ ([1, 2, 3])) {
    const idx = seatPlaces.flatMap((p, i) => (p === place ? [i] : []));
    if (!idx.length) continue;
    gather(place, idx.map((i) => String(seated[i].nickname ?? "")), aspect, small, Boolean(opts.compact)).forEach((s, k) => spots.set(idx[k], s));
  }
  /** When a top-three seat walks to the middle: 2 and 3 after the flame passes, 1 at the lap's end. @param {number} i */
  const walkAt = (i) => (seatPlaces[i] === 1 ? FINALE.WINNER_WALK : passMs[i] + FINALE.WALK_AFTER);

  const seatsHtml = seated
    .map((p, i) => {
      const pos = seatPosition(i, n);
      const place = seatPlaces[i];
      const spot = spots.get(i);
      const cls = [
        "seat",
        p.alive ? "" : "out",
        pos.ring === 1 ? "ring-1" : "",
        small ? "small" : "",
        place ? "hi" : "dim",
        typeof opts.meId === "string" && p.id === opts.meId ? "me" : "",
      ].filter(Boolean).join(" ");
      let style = `left:${pos.left.toFixed(1)}%;top:${pos.top.toFixed(1)}%;--p:${at(passMs[i])};--d:${at(passMs[i])}`;
      let tile = "";
      // Two rings: the dim seats fade further as the winner walks in, so the middle reads cleanly.
      if (!place && small) style += `;--x:${at(FINALE.WINNER_WALK)}`;
      if (place && spot) {
        const wx = `calc(${num(50 - Number(pos.left.toFixed(1)))}cqw + ${num(spot.x)}cqh)`;
        const wy = `${num(50 + spot.y - UP * spot.s - Number(pos.top.toFixed(1)))}cqh`;
        style += `;--w:${at(walkAt(i))};--wx:${wx};--wy:${wy};--s2:${num(spot.s)}`;
        tile = `<span class="tiles place"><span class="${place === 1 ? "tile matched" : "tile"}">${place}</span></span>`;
      }
      const data = place ? ` data-place="${place}"` : "";
      const lives = `<span class="lives">${p.alive ? hearts(p.lives) : "out"}</span>`;
      return `<div class="${cls}"${data} style="${style}">${avatarImg(p.avatar)}<span class="name">${esc(p.nickname)}</span>${lives}${tile}</div>`;
    })
    .join("");

  // The dashed circles left where the top three sat, and their names in the middle.
  let empties = "";
  let names = "";
  for (const [i, spot] of spots) {
    const pos = seatPosition(i, n);
    const walk = walkAt(i);
    empties += `<div class="empty${small ? " small" : ""}" style="left:${pos.left.toFixed(1)}%;top:${pos.top.toFixed(1)}%;--t:${at(walk + FINALE.EMPTY_AFTER - FINALE.WALK_AFTER)}" aria-hidden="true"></div>`;
    const lift = seatPlaces[i] === 1 ? `;--l:${at(FINALE.POP)}` : "";
    const top = 50 + spot.y + DOWN * spot.s + DOWN_PLUS * spot.f + spot.drop;
    names += `<div class="gname" data-place="${seatPlaces[i]}" style="left:calc(50% + ${num(spot.x)}cqh);top:${num(top)}%;font-size:${num(spot.font)}cqh;--t0:${at(walk + FINALE.TILES_AFTER)}${lift}">${tiles(String(seated[i].nickname ?? ""))}</div>`;
  }

  const box = `viewBox="0 0 ${num(100 * aspect)} 100" preserveAspectRatio="none" aria-hidden="true" focusable="false"`;
  const fuse = `<svg class="fuse" ${box} style="--f0:${at(FINALE.WAIT)}">`
    + `<path class="ash" d="${d}"/><path class="edge" pathLength="100" d="${d}"/><path class="core" pathLength="100" d="${d}"/></svg>`;
  const flame = `<svg class="fuse-top" ${box} style="--f0:${at(FINALE.WAIT)};--f1:${at(FINALE.FLAME_OUT)}">`
    + `<defs><radialGradient id="finale-glow"><stop offset="0" class="glow-in"/><stop offset="0.68" class="glow-out"/></radialGradient></defs>`
    + `<g class="flame" style="offset-path:path('${d}')">${FLAME}</g></svg>`;
  const hasWinner = seatPlaces.includes(1);
  const light = hasWinner
    ? `<div class="warm" style="--h:${at(FINALE.POP)}" aria-hidden="true"></div>`
    : "";
  const after = hasWinner ? `<div class="halo" style="--h:${at(FINALE.POP)}" aria-hidden="true"></div>${burst(at)}` : "";
  const bomb = `<div class="circle-centre" style="--b:${at(FINALE.BOMB_OUT)}">${renderBomb(QUIET, "")}</div>`;
  // The seats come first, as in render-circle.js: the seat sizes in style.css count them with
  // :nth-child. The fuse, the light and the dashed circles sit under them by z-index.
  return `<div class="circle finale${opts.compact ? " compact" : ""}">${seatsHtml}${bomb}${fuse}${light}${empties}${names}${after}${flame}</div>`;
}
