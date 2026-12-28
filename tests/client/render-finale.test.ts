import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderFinale } from "../../public/app/render-finale.js";
import { FINALE, lapPlan, fusePath } from "../../public/app/finale.js";
import { tiles } from "../../public/app/tiles.js";
import { esc } from "../../public/app/escape.js";

const CSS = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");

type P = Record<string, unknown>;
const player = (id: string, over: P = {}): P => ({
  id, nickname: id, lives: 0, alive: false, connected: true, spectator: false, avatar: 0, ...over,
});
/** A results view: everyone seated in order, with these places (seat index to place). */
function results(n: number, placed: Record<number, 1 | 2 | 3>, names: Record<number, string> = {}): any {
  const players = Array.from({ length: n }, (_, i) =>
    player(`p${i}`, { nickname: names[i] ?? `p${i}`, alive: placed[i] === 1, lives: placed[i] === 1 ? 2 : 0 }));
  const places = Object.entries(placed).map(([i, place]) => ({ id: `p${i}`, place }));
  return {
    phase: "results", players, mode: { seats: players.map((p) => p.id) },
    results: { winners: places.filter((p) => p.place === 1).map((p) => p.id), places },
  };
}
const seatPlacesOf = (n: number, placed: Record<number, 1 | 2 | 3>) =>
  Array.from({ length: n }, (_, i) => placed[i] ?? 0) as (0 | 1 | 2 | 3)[];

/** Each seat's opening tag and inner HTML, in order. Seats hold no nested <div>. */
const seats = (html: string) =>
  [...html.matchAll(/<div class="(seat[^"]*)"((?: [\w-]+="[^"]*")*)>(.*?)<\/div>/gs)].map((m) => ({
    cls: m[1].split(" "), attrs: m[2], style: /style="([^"]*)"/.exec(m[2])?.[1] ?? "", inner: m[3],
  }));
/** Each gathered name: its place, style and inner HTML. */
const gnames = (html: string) =>
  [...html.matchAll(/<div class="gname" data-place="(\d)" style="([^"]*)">(.*?)<\/div>/gs)].map((m) => ({ place: m[1], style: m[2], inner: m[3] }));

const PLACED = { 13: 1, 8: 2, 3: 3 } as const;
const NAMES = { 13: "Ingrid", 8: "Jonas", 3: "Emil" };

test("end picture: top three in the middle, others dim", () => {
  const html = renderFinale(results(15, PLACED, NAMES), { elapsedMs: null, compact: false });
  assert.ok(html.startsWith(`<div class="circle finale"><div class="seat `), "the seats first: the seat sizes count them");
  const g = gnames(html);
  assert.equal(g.length, 3);
  assert.deepEqual(g.map((x) => x.place).sort(), ["1", "2", "3"]);
  assert.equal(g.find((x) => x.place === "1")?.inner, tiles("Ingrid"));
  const all = seats(html);
  assert.equal(all.length, 15);
  assert.equal(all.filter((s) => s.cls.includes("dim")).length, 12);
  const hi = all.filter((s) => s.cls.includes("hi"));
  assert.deepEqual(hi.map((s) => /data-place="(\d)"/.exec(s.attrs)?.[1]), ["3", "2", "1"]);
  const placeTiles = [...html.matchAll(/<span class="tiles place"><span class="tile[^"]*">(\d)<\/span><\/span>/g)].map((m) => m[1]);
  assert.deepEqual(placeTiles.sort(), ["1", "2", "3"]);
  // Every animation sits at its end: every delay is far in the past.
  for (const m of html.matchAll(/--[a-z0-9]+:(-?\d+)ms/g)) assert.ok(Number(m[1]) <= -FINALE.END, m[0]);
  // The fuse, the flame, the bomb and the pieces of the burst are all there to animate.
  assert.match(html, /<svg class="fuse" viewBox="0 0 100 100" preserveAspectRatio="none"/);
  for (const part of ["ash", "edge", "core"]) assert.match(html, new RegExp(`<path class="${part}"`));
  assert.equal((html.match(/<path class="(edge|core)" pathLength="100"/g) ?? []).length, 2);
  assert.match(html, /class="circle-centre"/);
  assert.equal((html.match(/<span class="b"/g) ?? []).length, 16);
  assert.match(html, /class="warm"/);
  assert.match(html, /class="halo"/);
  assert.equal((html.match(/class="empty/g) ?? []).length, 3);
});

test("delays come from elapsed", () => {
  const html = renderFinale(results(15, PLACED, NAMES), { elapsedMs: 1000, compact: false });
  const { passMs } = lapPlan(15, seatPlacesOf(15, PLACED), 1);
  const all = seats(html);
  all.forEach((s, i) => {
    assert.ok(s.style.includes(`--p:${Math.round(passMs[i] - 1000)}ms`), `seat ${i}: ${s.style}`);
    assert.ok(s.style.includes(`--d:${Math.round(passMs[i] - 1000)}ms`), `seat ${i}: ${s.style}`);
  });
  assert.ok(all[13].style.includes(`--w:${FINALE.WINNER_WALK - 1000}ms`), all[13].style);
  assert.ok(all[8].style.includes(`--w:${Math.round(passMs[8] + FINALE.WALK_AFTER - 1000)}ms`), all[8].style);
  const first = gnames(html).find((g) => g.place === "1");
  assert.ok(first?.style.includes(`--t0:${FINALE.WINNER_TILES - 1000}ms`), first?.style);
  assert.ok(first?.style.includes(`--l:${FINALE.POP - 1000}ms`), first?.style);
});

test("the flame is drawn on the fuse's path, in the same viewBox", () => {
  const aspect = 1.5;
  const html = renderFinale(results(15, PLACED, NAMES), { elapsedMs: 0, compact: false, aspect });
  const plan = lapPlan(15, seatPlacesOf(15, PLACED), aspect);
  const { d } = fusePath(15, plan.start, plan.dir, aspect);
  assert.ok(html.includes(`<path class="core" pathLength="100" d="${d}"/>`));
  assert.ok(html.includes(`style="offset-path:path('${d}')"`), "the flame follows the fuse");
  const boxes = [...html.matchAll(/<svg class="(fuse[^"]*)" viewBox="([^"]*)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(boxes, [["fuse", "0 0 150 100"], ["fuse-top", "0 0 150 100"]]);
  assert.match(html, /<g class="flame"/);
  assert.ok(html.indexOf("fuse-top") > html.lastIndexOf('class="seat'), "the flame passes over the seats");
});

test("names are escaped", () => {
  const html = renderFinale(results(4, { 0: 1, 1: 2 }, { 0: "<b>&", 2: `"'` }), { elapsedMs: null, compact: false });
  assert.ok(!html.includes("<b>"));
  assert.ok(html.includes(`<span class="name">${esc("<b>&")}</span>`));
  assert.ok(html.includes(tiles("<b>&")));
  assert.ok(html.includes(`<span class="name">${esc(`"'`)}</span>`));
});

test("a seat's 16-character name gets the long class, so it stays on one line as in the game", () => {
  const html = renderFinale(results(6, { 0: 1, 1: 2 }, { 3: "Kristian Johnsen", 4: "Christoffer" }), { elapsedMs: null, compact: false });
  assert.ok(html.includes('<span class="name long-3" data-short="Kristian J.">Kristian Johnsen</span>'), html);
  assert.ok(html.includes('<span class="name long-1">Christoffer</span>'));
  assert.ok(html.includes('<span class="name">p5</span>'));
});

test("two winners: both gnames place 1, side by side", () => {
  const html = renderFinale(results(10, { 2: 1, 7: 1, 5: 3 }), { elapsedMs: null, compact: false, aspect: 1.8 });
  const ones = gnames(html).filter((g) => g.place === "1");
  assert.equal(ones.length, 2);
  const x = ones.map((g) => Number(/left:calc\(50% \+ (-?[\d.]+)cqh\)/.exec(g.style)?.[1]));
  const top = ones.map((g) => /top:([\d.]+)%/.exec(g.style)?.[1]);
  assert.ok(x[0] < 0 && x[1] > 0, `${x}`);
  assert.ok(Math.abs(x[0] + x[1]) < 0.05, "centred on the spot");
  assert.equal(top[0], top[1]);
  const size = (s: string) => Number(/font-size:([\d.]+)cqh/.exec(s)?.[1]);
  const alone = gnames(renderFinale(results(10, { 2: 1, 5: 3 }), { elapsedMs: null, compact: false, aspect: 1.8 })).find((g) => g.place === "1");
  assert.ok(alone && Math.abs(size(ones[0].style) - 0.75 * size(alone.style)) < 0.02, "0.75 of one winner alone");
  // Both winners walk with the first, at the end of the lap.
  const now = renderFinale(results(10, { 2: 1, 7: 1, 5: 3 }), { elapsedMs: 0, compact: false, aspect: 1.8 });
  const w = seats(now).filter((s) => s.cls.includes("hi") && s.attrs.includes('data-place="1"'));
  assert.equal(w.length, 2);
  for (const s of w) assert.ok(s.style.includes(`--w:${FINALE.WINNER_WALK}ms`), s.style);
});

test("compact adds the class and keeps the same structure", () => {
  const view = results(15, PLACED, NAMES);
  const big = renderFinale(view, { elapsedMs: 2000, compact: false });
  const small = renderFinale(view, { elapsedMs: 2000, compact: true });
  assert.ok(small.startsWith(`<div class="circle finale compact">`));
  assert.equal(small.replace(`<div class="circle finale compact">`, `<div class="circle finale">`), big);
});

test("meId marks the seat .me", () => {
  const html = renderFinale(results(15, PLACED, NAMES), { elapsedMs: null, compact: false, meId: "p5" });
  const all = seats(html);
  assert.ok(all[5].cls.includes("me"));
  assert.equal(all.filter((s) => s.cls.includes("me")).length, 1);
});

test("more than 20: seats are small and on two rings", () => {
  const html = renderFinale(results(30, { 0: 1, 9: 2, 20: 3 }), { elapsedMs: null, compact: false });
  const all = seats(html);
  assert.equal(all.length, 30);
  assert.ok(all.every((s) => s.cls.includes("small")));
  assert.ok(all[1].cls.includes("ring-1") && !all[0].cls.includes("ring-1"));
  assert.ok(all.filter((s) => !s.cls.includes("hi")).every((s) => s.cls.includes("dim")));
});

test("CSS: the finale moves only with motion allowed, through the lap's stops", () => {
  const start = CSS.indexOf("The finale (render-finale.js)");
  assert.ok(start > 0, "the finale's section");
  const end = CSS.indexOf("/* ---- ", start);
  const section = CSS.slice(start, end < 0 ? undefined : end);
  const media = section.indexOf("@media (prefers-reduced-motion: no-preference)");
  assert.ok(media > 0);
  assert.ok(!/animation\s*:/.test(section.slice(0, media)), "no animation outside the motion block");
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(section), "theme colours only");
  const stops = FINALE.STOPS.map(([t, f]) => `${Math.round(t * 100)}% { stroke-dashoffset: ${-Math.round(f * 100)}; }`.replace("-0;", "0;"));
  for (const s of stops) assert.ok(section.includes(s), s);
});

test("two rings: 2nd and 3rd gather inside the inner ring", () => {
  for (const aspect of [1.8, 1.3]) {
    const names = { 0: "Ola", 9: "Kristian", 20: "Filippa" };
    const html = renderFinale(results(30, { 0: 1, 9: 2, 20: 3 }, names), { elapsedMs: null, compact: false, aspect });
    for (const g of gnames(html).filter((x) => x.place !== "1")) {
      const x = Number(/left:calc\(50% \+ (-?[\d.]+)cqh\)/.exec(g.style)?.[1]);
      const y = Number(/top:([\d.]+)%/.exec(g.style)?.[1]) - 50;
      const font = Number(/font-size:([\d.]+)cqh/.exec(g.style)?.[1]);
      const letters = (g.inner.match(/class="tile"/g) ?? []).length;
      const half = (1.12 * letters * font) / 2;
      // The tiles' outer bottom corner, against the inner ring less a seat's size.
      const cx = Math.abs(x) + half;
      const cy = y + 0.65 * font;
      assert.ok((cx / (30 * aspect - 8)) ** 2 + (cy / (29 - 4)) ** 2 < 1, `aspect ${aspect}, place ${g.place}: ${cx}, ${cy}`);
    }
  }
});

test("two rings: the dim seats fade further as the winner walks", () => {
  const html = renderFinale(results(30, { 0: 1, 9: 2, 20: 3 }), { elapsedMs: 1000, compact: false });
  const dim = seats(html).filter((s) => s.cls.includes("dim"));
  assert.ok(dim.every((s) => s.style.includes(`--x:${FINALE.WINNER_WALK - 1000}ms`)));
  const one = renderFinale(results(15, PLACED, NAMES), { elapsedMs: 1000, compact: false });
  assert.ok(!one.includes("--x:"), "one ring: no further fade");
  assert.match(CSS, /\.finale \.seat\.small\.dim > \.avatar[^{]*\{[^}]*opacity: 0\.2;/);
});

/** A gathered name's x, y (its centre, from the middle) and font, in cqh. */
const spotOf = (g: { style: string }) => ({
  x: Number(/left:calc\(50% \+ (-?[\d.]+)cqh\)/.exec(g.style)?.[1]),
  y: Number(/top:(-?[\d.]+)%/.exec(g.style)?.[1]) - 50,
  font: Number(/font-size:([\d.]+)cqh/.exec(g.style)?.[1]),
});

test("one ring on a narrow oval (the laptop's 4:3): 2nd and 3rd move in, clear of the side seats", () => {
  const at = (aspect: number) => gnames(renderFinale(results(12, { 3: 1, 8: 2, 6: 3 }, { 8: "Jonas", 6: "Thea" }), { elapsedMs: null, compact: true, aspect }))
    .filter((g) => g.place !== "1").map(spotOf);
  for (const s of at(2.1)) assert.equal(Math.abs(s.x), 28.85, "the projector's wide ring: as before");
  for (const s of at(4 / 3)) assert.ok(Math.abs(s.x) <= 24.5 && Math.abs(s.x) >= 20, `x ${s.x}`);
});

test("laptop, two rings: 2nd and 3rd further apart and larger, inside the inner ring, the winner's emoji clear of its name", () => {
  const aspect = 4 / 3;
  const view = results(24, { 0: 1, 9: 2, 20: 3 }, { 0: "Ingrid", 9: "Jonas", 20: "Emil" });
  const laptop = renderFinale(view, { elapsedMs: null, compact: true, aspect });
  const big = renderFinale(view, { elapsedMs: null, compact: false, aspect });
  const two = (html: string) => gnames(html).filter((g) => g.place !== "1").map((g) => ({ ...spotOf(g), letters: (g.inner.match(/class="tile"/g) ?? []).length }));
  const [l, b] = [two(laptop), two(big)];
  for (let k = 0; k < 2; k++) {
    assert.ok(Math.abs(l[k].x) > Math.abs(b[k].x) + 2, `further apart: ${l[k].x} against ${b[k].x}`);
    assert.ok(l[k].font > b[k].font, `larger: ${l[k].font} against ${b[k].font}`);
    const cx = Math.abs(l[k].x) + (1.12 * l[k].letters * l[k].font) / 2;
    const cy = l[k].y + 0.65 * l[k].font;
    assert.ok((cx / (30 * aspect - 8)) ** 2 + (cy / (29 - 4)) ** 2 < 1, `inside the inner ring: ${cx}, ${cy}`);
  }
  // The winner: the emoji's bottom (its centre from --wy, 6.5cqh x --s2 tall) at least 1cqh above
  // the top of its raised tiles (0.6em above the centre, raised 0.2em more).
  const seat = seats(laptop).find((s) => s.attrs.includes('data-place="1"'))!;
  const top = Number(/top:([\d.]+)%/.exec(seat.style)?.[1]);
  const wy = Number(/--wy:(-?[\d.]+)cqh/.exec(seat.style)?.[1]);
  const s2 = Number(/--s2:([\d.]+)/.exec(seat.style)?.[1]);
  const emojiBottom = top + wy - 50 + 3.25 * s2;
  const win = spotOf(gnames(laptop).find((g) => g.place === "1")!);
  assert.ok(win.y - 0.8 * win.font - emojiBottom >= 1, `gap ${win.y - 0.8 * win.font - emojiBottom}`);
});

test("CSS: nothing in the finale runs forever, so the end picture is still (the flame's flicker stops with the lap)", () => {
  const start = CSS.indexOf("The finale (render-finale.js)");
  const end = CSS.indexOf("/* ---- ", start);
  const section = CSS.slice(start, end < 0 ? undefined : end);
  assert.doesNotMatch(section, /animation:[^;]*\binfinite\b/);
  // The flicker is timed from the flame's start (--f0) and lasts the lap.
  const flick = /\.finale \.flick \{[^}]*animation: fin-flick (\d+)ms [^;]*var\(--f0\) (\d+);/.exec(section);
  assert.ok(flick, "the flicker starts with the flame");
  assert.ok(Number(flick[1]) * Number(flick[2]) >= 4800 - 400, "and flickers until the flame goes out");
});

test("two long names side by side at the top keep the game's room in the finale ring", () => {
  const html = renderFinale(results(15, { 5: 1, 6: 2, 7: 3 }, { 0: "Aleksandra Berg", 1: "Kristian Johnsen" }), { elapsedMs: null, compact: false });
  const s = seats(html);
  assert.match(s[0].style, /--room:(min\()?calc\([\d.]+cqw/);
  assert.match(s[1].style, /--room:(min\()?calc\([\d.]+cqw/);
  assert.doesNotMatch(s[2].style, /--room/);
});

test("the finale's bomb shrinks a little and fades; it never shrinks to nothing", () => {
  const css = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");
  assert.match(css, /@keyframes fin-bomb-out \{ from \{ opacity: 1; scale: 1; \} to \{ opacity: 0; scale: 0\.94; \} \}/);
  assert.match(css, /fin-bomb-out \d+ms (ease-out|cubic-bezier)/);
  assert.match(css, /\.finale \.circle-centre \{ opacity: 0; \}/);
});
