// The bomb's size on each screen and the prompt's size on it, as style.css sets them
// (polish batch 1: docs/polish/bomb-changes.md, change 5, and the brief's three-letter tiles).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const CSS = readFileSync(new URL("../../public/app/style.css", import.meta.url), "utf8");

/** The value of `prop` in the rule whose selector is exactly `sel` (the last such rule wins, as in CSS). */
function value(sel: string, prop: string): string {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rules = [...CSS.matchAll(new RegExp(`(?:^|\\n|\\}|\\*/)\\s*${esc}\\s*\\{([^}]*)\\}`, "g"))];
  const found = rules.map((m) => m[1].match(new RegExp(`(?:^|;)\\s*${prop.replace(/-/g, "\\-")}:\\s*([^;]+)`))?.[1].trim()).filter(Boolean);
  assert.ok(found.length > 0, `${sel} sets ${prop}`);
  return found[found.length - 1] as string;
}

test("the emoji page's bomb is 20% of its circle", () => {
  assert.equal(value(".ring", "--bomb-size"), "20cqw");
});

test("the projector's bomb: 31% with one ring, 28% with two, the finale the same", () => {
  assert.equal(value(":is(.p-ring, .p-finale) .circle", "--bomb-size"), "31cqh");
  assert.equal(value(":is(.p-ring, .p-finale) .circle:has(.seat.small)", "--bomb-size"), "28cqh");
});

test("the laptop's bomb: 32% with one ring and with two, the finale the same", () => {
  assert.equal(value(".arena .circle", "--bomb-size"), "32cqh");
  assert.equal(value(".arena .circle:has(.seat.small)", "--bomb-size"), "32cqh");
  assert.equal(value(".r-finale .circle", "--bomb-size"), "32cqh");
  assert.equal(value(".r-finale .circle:has(.seat.small)", "--bomb-size"), "32cqh");
});

test("on the laptop a prompt of three letters or more is 24/27 of the two-letter size, so the whole arrow shows", () => {
  const cqw = (sel: string) => Number(value(sel, "font-size").replace("cqw", ""));
  const cases: [string, string, number][] = [
    [".circle.compact .p-prompt", ".circle.compact .p-prompt.long", 24],
    [".circle.compact:has(.seat.small) .p-prompt", ".circle.compact:has(.seat.small) .p-prompt.long", 19.6],
    [".circle.compact .circle-centre:has([data-countdown]) .p-prompt", ".circle.compact .circle-centre:has([data-countdown]) .p-prompt.long", 19.1],
    [".circle.compact:has(.seat.small) .circle-centre:has([data-countdown]) .p-prompt", ".circle.compact:has(.seat.small) .circle-centre:has([data-countdown]) .p-prompt.long", 17.8],
  ];
  for (const [short, long, want] of cases) {
    assert.equal(cqw(long), want, long);
    assert.ok(Math.abs(cqw(long) - (cqw(short) * 24) / 27) < 0.06, `${long} is 24/27 of ${short}`);
  }
});

test("on the projector a hidden fuse's prompt of three letters or more is 24/27 of the two-letter size (the tiles hid the arrow there too)", () => {
  const cqw = (sel: string) => Number(value(sel, "font-size").replace("cqw", ""));
  const cases: [string, string, number][] = [
    [".p-prompt", ".p-prompt.long", 22.2],
    [".circle:has(.seat.small) .p-prompt", ".circle:has(.seat.small) .p-prompt.long", 20.4],
  ];
  for (const [short, long, want] of cases) {
    assert.equal(cqw(long), want, long);
    assert.ok(Math.abs(cqw(long) - (cqw(short) * 24) / 27) < 0.06, `${long} is 24/27 of ${short}`);
  }
});

test("on the projector with a countdown the prompt keeps its size: the arrow showed there, and the letters stay at least 60px", () => {
  assert.ok(!/\n\.circle-centre:has\(\[data-countdown\]\) \.p-prompt\.long\s*\{/.test(CSS), "no smaller long prompt with a countdown, one ring");
  assert.equal(
    value(".circle:has(.seat.small) .circle-centre:has([data-countdown]) .p-prompt.long", "font-size"),
    value(".circle-centre:has([data-countdown]) .p-prompt", "font-size"),
    "two rings with a countdown: a long prompt is the countdown's usual size",
  );
});

test("the finale rope has the new fuse's dark edge (polish batch 1)", () => {
  assert.equal(value(".finale .fuse .edge", "stroke"), "var(--tile-ink)");
});
