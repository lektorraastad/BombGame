import { test } from "node:test";
import assert from "node:assert/strict";
import { renderStats } from "../../public/app/render-stats.js";
import { emptyCounts } from "../../src/server/counting/counts.ts";
import { statsView, type StatsView } from "../../src/server/counting/stats-view.ts";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

/** An empty view as the server sends it, with `over` on top. */
function view(over: Partial<StatsView> = {}): StatsView {
  const base = statsView(emptyCounts(), "live", { isWord: () => false, isKnown: () => false, levelOf: () => "easy" });
  return { ...base, ...over };
}

/** A group row: turns, accepted, skipped, refused tries, answer times x4, explosions x4, then silent and ghost. */
function row(): number[] {
  const r = new Array(24).fill(0);
  r[0] = 40; r[1] = 31; r[2] = 2; r[3] = 9;
  r[4] = 10; r[5] = 11; r[6] = 6; r[7] = 4;
  r[8] = 3; r[9] = 2; r[10] = 1; r[11] = 1;
  r[12] = 20; r[15] = 5; r[18] = 8; r[21] = 3;
  return r;
}

function full(): StatsView {
  const v = view();
  v.totals.normal.easy.contains = [120, 97, 18, 5];
  v.totals.fast.hard.ends = [7, 3, 4, 0];
  v.lengths[4] = 33;
  v.lengths[15] = 2;
  v.games.classic.normal[1][2] = 6;
  v.games.random.gentle[4][0] = 1;
  v.games.groups.normal[3][2] = 2;
  return {
    ...v,
    groups: [{ key: "contains:ing", level: "veryEasy", row: row() }, { key: "ends:tion", level: "hard", row: row() }],
    refused: [{ word: "goed", times: 12, fits: 9, rooms: 4 }],
    refusedWaiting: 5,
    unknown: [{ word: "yeet", times: 8, rooms: 3 }],
    unknownWaiting: 1,
  };
}

test("says where the counts go: live, test (not the real counts) or off", () => {
  assert.match(text(renderStats(view({ counting: "live" }))), /Counting: live/);
  assert.match(text(renderStats(view({ counting: "test" }))), /Counting: test \(not the real counts\)/);
  assert.match(text(renderStats(view({ counting: "off" }))), /Counting: off/);
});

test("the totals: one row per setup, level and type that has turns, in teacher words", () => {
  const t = text(renderStats(full()));
  for (const h of ["Turns", "Answered", "Bomb went off", "Skipped"]) assert.ok(t.includes(h), h);
  assert.match(t, /Normal easy contains 120 97 18 5/);
  assert.match(t, /Fast hard ends with 7 3 4 0/);
  // Rows with no turns are left out.
  assert.ok(!/Gentle very easy/.test(t));
});

test("word lengths, game lengths, the top letter groups", () => {
  const t = text(renderStats(full()));
  assert.match(t, /4 letters 33/);
  assert.match(t, /15 or more letters 2/);
  assert.match(t, /Classic Normal 8–12 players 0 0 6 0 0/);
  assert.match(t, /Groups Normal 18–24 players 0 0 2 0 0/);
  assert.match(t, /Random Gentle 25 or more players 1 0 0 0 0/);
  assert.match(t, /contains ING very easy 40 31 7 2 9/);
  assert.match(t, /ends with TION hard/);
});

test("the refused and unknown words, and how many wait for a third room", () => {
  const t = text(renderStats(full()));
  assert.match(t, /goed 12 9 4/);
  assert.match(t, /yeet 8 3/);
  assert.match(t, /5 more are waiting for a third room/);
  assert.match(t, /1 more is waiting for a third room/);
  const none = text(renderStats(view()));
  assert.ok(!/waiting for a third room/.test(none));
});

test("empty counts say so", () => {
  const t = text(renderStats(view()));
  assert.ok((t.match(/Nothing counted yet/g) ?? []).length >= 4, t);
});

test("everything is escaped", () => {
  const v = full();
  v.refused = [{ word: "<b>x</b>", times: 1, fits: 0, rooms: 3 }];
  v.unknown = [{ word: "<img src=x onerror=alert(1)>", times: 1, rooms: 3 }];
  v.groups = [{ key: "contains:<i>", level: "easy", row: row() }];
  (v as any).counting = "<script>";
  (v.groups[0] as any).level = "toString";
  const html = renderStats(v);
  assert.ok(!html.includes("<b>"), "no <b>");
  assert.ok(!html.includes("<img"), "no <img");
  assert.ok(!html.includes("<i>"), "no <i>");
  assert.ok(!html.includes("<script>"), "no <script>");
  assert.ok(html.includes("&lt;b&gt;x&lt;/b&gt;"));
  assert.ok(!html.includes("function"), "no inherited names");
});

test("a broken view does not throw", () => {
  assert.doesNotThrow(() => renderStats({} as any));
  assert.doesNotThrow(() => renderStats(null as any));
});

test("games per week: the heading, its line and one row per week (wordfire.no batch)", () => {
  const t = text(renderStats(view({ weeks: [{ week: "2026-12-14", games: 7 }, { week: "2026-12-07", games: 0 }] })));
  assert.match(t, /Games per week/);
  assert.match(t, /Every game started with 4 or more players, in all four modes\. Practice and demo rooms aren&#39;t counted\. A game counts when it starts, so this won&#39;t match the Game lengths table, which only has finished Classic, Random and Groups games with a winner\./);
  assert.match(t, /Week of 14 December 2026 7/);
  assert.match(t, /Week of 7 December 2026 0/);
  assert.match(text(renderStats(view({ weeks: [] }))), /Games per week .*Nothing counted yet/);
  assert.doesNotMatch(renderStats(view({ weeks: [{ week: "<b>", games: 1 }] as any })), /<b>/);
});
