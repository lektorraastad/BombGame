// Groups' projector during the circles (render-groups.js): 2 to 4 circles with a bomb each, the
// top line, no live typing and no example words, a closed circle's student through to the final.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderGroups, THROUGH_TAG, tableMotionView, withoutTableWords } from "../../public/app/render-groups.js";
import { renderProjector } from "../../public/app/render-projector.js";
import { Room } from "../../src/engine/room.ts";
import type { PlayerId } from "../../src/engine/room.ts";
import { MODES, ACTIVITIES } from "../../src/engine/registry.ts";
import { projectorView } from "../../src/engine/views.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import { createWordChecker } from "../../src/engine/words.ts";
import type { Prompt } from "../../src/engine/types.ts";
import { makeDeps, fixtureBlocked } from "../engine/helpers.ts";

const CSS = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");

/** A hand-built circles view: `sizes` students per circle, the first of each circle on. */
function circlesView(sizes: number[], over: { closed?: number[]; nick?: (i: number) => string } = {}) {
  const players: any[] = [];
  const tables: any[] = [];
  let k = 0;
  sizes.forEach((size, c) => {
    const seats: string[] = [];
    for (let i = 0; i < size; i++, k++) {
      const id = "p" + k;
      seats.push(id);
      players.push({ id, nickname: over.nick ? over.nick(k) : "Kid" + k, avatar: k % 60, lives: 2, alive: true, connected: true, spectator: false, lastWord: { word: "lastword" + k, prompt: { text: "la", type: "contains" } } });
    }
    const closed = over.closed?.includes(c) === true;
    const mode: any = { seats, lastWord: null, phase: "circles", group: c + 1, groups: sizes.length, stillIn: 20, finalAt: 8, timerStyle: "hidden" };
    if (closed) {
      mode.through = seats[0];
      for (const id of seats.slice(1)) Object.assign(players.find((p) => p.id === id), { alive: false, lives: 0 });
      tables.push({ id: 10 + c, group: c + 1, mode, prompt: null });
    } else {
      mode.current = seats[0];
      tables.push({ id: 10 + c, group: c + 1, mode, prompt: { text: "ing", type: "contains" }, turnElapsedMs: 1000 });
    }
  });
  return {
    code: "ABCD", phase: "playing", paused: false, locked: false, theme: "workshop", players, prompt: null, containsOnly: false,
    mode: { phase: "circles", groups: sizes.length, stillIn: 20, finalAt: 8 }, suddenDeath: false, tables, moments: [],
  };
}

const ui = (over: Record<string, unknown> = {}): any => ({ countdownMs: null, site: "wordfire.example", ...over });
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
/** Each circle's own markup, in order. */
const circlesIn = (html: string) => html.split(/<div class="g-table(?=[ "])/).slice(1);

test("2, 3 and 4 circles: the layout's class and one bomb per circle", () => {
  for (const [sizes, cls] of [[[10, 10], "groups-2"], [[9, 8, 8], "groups-3"], [[8, 8, 8, 8], "groups-4"]] as const) {
    const html = renderGroups(circlesView([...sizes]), ui());
    assert.ok(html.includes(`class="p-groups ${cls}"`), cls);
    assert.equal(count(html, /data-bomb[\s>]/g), sizes.length, `${cls}: one bomb per circle`);
    assert.equal(count(html, /class="circle[ "]/g), sizes.length);
    assert.equal(circlesIn(html).length, sizes.length);
  }
});

test("renderProjector draws the circles while the view has tables", () => {
  const html = renderProjector(circlesView([9, 8, 8]), ui());
  assert.ok(html.includes('class="p-groups groups-3"'));
  assert.ok(html.includes("wordfire"), "the logo, small, in the corner");
  // Paused: the usual line above.
  assert.ok(renderProjector({ ...circlesView([9, 8, 8]), paused: true }, ui()).includes('class="p-paused"'));
});

test("the top line has the numbers from the view's mode", () => {
  const v = { ...circlesView([10, 10]), mode: { phase: "circles", groups: 2, stillIn: 17, finalAt: 6 } };
  const html = renderGroups(v, ui());
  assert.ok(html.includes("<b>17</b> still in. The final starts at <b>6</b>."), html.slice(0, 400));
});

test("each circle has its own seats, letters and bomb from ui.bombs", () => {
  const v = circlesView([9, 8, 8]);
  v.tables[1].prompt = { text: "tr", type: "contains" };
  const bombs = new Map([
    [10, { lit: true, arrow: { from: 0, to: 0, elapsedMs: 9999 }, countdownMs: null, fuse: null, explosion: null, tension: null }],
    [11, { lit: true, arrow: { from: 0, to: 0, elapsedMs: 9999 }, countdownMs: null, fuse: null, explosion: { elapsedMs: 100 }, tension: null }],
    [12, { lit: false, arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null }],
  ]);
  const parts = circlesIn(renderGroups(v, ui({ bombs })));
  assert.ok(parts[0].includes("Kid0") && !parts[0].includes("Kid9"));
  assert.ok(parts[1].includes("Kid9") && !parts[1].includes("Kid0") && !parts[1].includes("Kid17"));
  assert.ok(parts[2].includes("Kid17"));
  assert.ok(!parts[0].includes("exploding") && parts[1].includes("exploding"), "only circle 2's bomb explodes");
  assert.ok(parts[0].includes("bomb-arrow") && !parts[2].includes("bomb-arrow"));
  assert.ok(parts[1].includes(">T<") && parts[0].includes(">I<"), "each circle's own letters");
  // The current student's plate in each circle.
  assert.ok(parts[0].includes('class="seat on'), "circle 1's current student");
});

test("no live typing and no example words, even if a table or the page has them", () => {
  const v: any = circlesView([10, 10]);
  v.typing = "secrettop";
  v.tables[0].typing = "secrettyped";
  v.tables[0].examples = ["zebraexample"];
  v.examples = ["yakexample"];
  const html = renderGroups(v, ui({ examples: ["walrusexample"], examplesPrompt: { text: "wa", type: "contains" }, examplesMs: 10, suddenAnnounce: 100 }));
  for (const s of ["SECRET", "secret", "ZEBRA", "zebra", "YAK", "yak", "WALRUS", "walrus", "COULD HAVE SAID", "Could have said", "SUDDEN"]) assert.ok(!html.includes(s), s);
  assert.ok(!html.includes("spotlight") && !html.includes("caret"));
  // A seat's last word is plain text, as in Classic on the projector.
  assert.ok(html.includes('<span class="last-word"'));
});

test("a closed circle shows its student through to the final, with the tag and no bomb", () => {
  const html = renderGroups(circlesView([9, 8, 8], { closed: [1] }), ui());
  const parts = circlesIn(html);
  assert.equal(count(html, /data-bomb[\s>]/g), 2);
  assert.ok(!parts[1].includes("data-bomb"), "no bomb in the closed circle");
  assert.ok(parts[1].includes(THROUGH_TAG) && THROUGH_TAG === "Through to the final");
  assert.ok(!parts[0].includes(THROUGH_TAG) && !parts[2].includes(THROUGH_TAG));
  // The tag sits on the through student's seat (Kid9), and that seat is still in.
  const seat = parts[1].split('<div class="seat').find((s) => s.includes(THROUGH_TAG)) ?? "";
  assert.ok(seat.includes("Kid9") && seat.startsWith(" through"), seat.slice(0, 80));
  assert.ok(parts[1].includes("closed"), "the circle is marked closed");
});

test("every nickname is escaped", () => {
  const html = renderGroups(circlesView([9, 8, 8], { closed: [2], nick: (i) => `<b>x${i}</b>&` }), ui());
  assert.ok(!html.includes("<b>x"));
  assert.ok(html.includes("&lt;b&gt;x0&lt;/b&gt;&amp;"));
  assert.ok(html.includes("&lt;b&gt;x17&lt;/b&gt;&amp;"), "the through student too");
});

test("a real Groups view from the engine draws (3 circles for 25 students)", () => {
  const ST: Prompt = { text: "st", type: "contains", count: 480, common: 0 };
  const words = ["stab", "stack", "staff", "stage"];
  const { deps } = makeDeps(11);
  const checker = createWordChecker({ dictionary: [...words, ...fixtureBlocked], known: words, everyday: words, blocked: fixtureBlocked });
  const room = new Room({ code: "ABCD", deps, checker, bank: createPromptBank([ST]), blockedNames: fixtureBlocked, modes: MODES, activities: ACTIVITIES });
  const ids: PlayerId[] = [];
  for (let i = 0; i < 25; i++) {
    const j = room.join("tok" + i, "Name" + i);
    if (j.ok) ids.push(j.playerId);
  }
  room.updateSettings({ mode: "groups", liveTyping: true });
  assert.deepEqual(room.start(), { ok: true });
  const v = projectorView(room);
  const html = renderProjector(v, ui());
  assert.ok(html.includes('class="p-groups groups-3"'));
  assert.equal(count(html, /data-bomb[\s>]/g), 3);
  for (let i = 0; i < 25; i++) assert.ok(html.includes(`>Name${i}<`), `Name${i} is on a circle`);
  assert.ok(html.includes("<b>25</b> still in. The final starts at <b>8</b>."));
});

test("the layouts have their CSS: side by side, a row, two rows of two", () => {
  for (const cls of ["groups-2", "groups-3", "groups-4"]) assert.ok(CSS.includes(`.p-groups.${cls}`), cls);
  assert.ok(CSS.includes(".through-tag"));
});

test("tableMotionView: one circle as a whole game, for its own motion tracker", () => {
  const v: any = circlesView([9, 8, 8]);
  v.lastEvent = "explosion";
  v.tables[1].bombRemainingMs = 5000;
  v.moments = [
    { kind: "word", pid: "p0" }, { kind: "word", pid: "p10" },
    { kind: "explosion", table: 11 }, { kind: "hearts", pids: ["p10"] },
  ];
  const a = tableMotionView(v, v.tables[0]);
  assert.deepEqual(a.mode, v.tables[0].mode);
  assert.deepEqual(a.prompt, v.tables[0].prompt);
  assert.equal(a.turnElapsedMs, 1000);
  assert.equal(a.players, v.players);
  assert.equal(a.phase, "playing");
  assert.deepEqual(a.moments, [{ kind: "word", pid: "p0" }], "only its own students' words");
  assert.equal(a.lastEvent, null, "the explosion was another circle's");
  const b = tableMotionView(v, v.tables[1]);
  assert.equal(b.lastEvent, "explosion");
  assert.equal(b.bombRemainingMs, 5000);
  assert.deepEqual(b.moments, [{ kind: "word", pid: "p10" }]);
  assert.equal("typing" in b || "examples" in b, false);
});

test("withoutTableWords: the page's own tracker leaves the circles' words to theirs", () => {
  const v: any = circlesView([9, 8, 8]);
  v.moments = [{ kind: "word", pid: "p0" }, { kind: "refused", pid: "p1" }, { kind: "explosion", table: 10 }];
  assert.deepEqual(withoutTableWords(v).moments, [{ kind: "refused", pid: "p1" }, { kind: "explosion", table: 10 }]);
  assert.equal(v.moments.length, 3, "the view itself is unchanged");
  const classic = { phase: "playing", mode: { seats: ["a"] }, moments: [{ kind: "word", pid: "a" }] };
  assert.equal(withoutTableWords(classic), classic, "a view without tables is passed on as it is");
});
