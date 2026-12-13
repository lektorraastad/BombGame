import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderLogo, logoMarks } from "../../public/app/logo.js";

const FLAME_OUT = "M0 3C-7 3-9-4-6-10C-4-14-1-16-1-24C4-19 9-13 8-5C7 0 4 3 0 3Z";
const FLAME_IN = "M0 2C-4 2-5-3-3-7C-2-10 0-11 0-15C3-11 5-7 4-3C4 0 2 2 0 2Z";

test("the logo is version 2: the rope and the game's own flame (polish batch 1, logo.md)", () => {
  const s = renderLogo("large");
  for (const part of [
    'viewBox="0 -76 498 94"',
    "M10 14.5 C150 17.8 330 18.3 438 16 C450 15.7 458 10.5 464 2.5",
    'stroke-width="15.5"',
    'stroke-width="8.2"',
    'stroke-linecap="round"',
    "translate(468 9) scale(3.25)",
    'transform="translate(0 -3)"',
    FLAME_OUT,
    FLAME_IN,
    'letter-spacing="-2"',
    'font-size="100"',
    'font-weight="800"',
  ]) assert.ok(s.includes(part), part);
  assert.ok(!s.includes("M4.9 7.8"), "the old thin fuse is gone");
  assert.ok(s.indexOf("<path") < s.indexOf("<text"), "the rope is drawn before the name");
  assert.ok(s.lastIndexOf("<path") > s.indexOf("<text"), "the flame is drawn after the name");
  assert.ok(s.includes('class="logo logo-large"'));
  assert.ok(renderLogo("small").includes('class="logo logo-small"'));
});

test("the logo's flame is the bomb's own flame shape", () => {
  const bomb = readFileSync(new URL("../../public/app/bomb.js", import.meta.url), "utf8");
  assert.ok(bomb.includes(FLAME_OUT) && bomb.includes(FLAME_IN), "bomb.js still has these flame paths");
});

test("the rope can start somewhere else (the first screens start it at the bomb's cap)", () => {
  const m = logoMarks("M-69.6 -4.3 C-56 -18 -20 14.3 10 14.5");
  assert.ok(m.includes('d="M-69.6 -4.3 C-56 -18 -20 14.3 10 14.5 C150 17.8 330 18.3 438 16 C450 15.7 458 10.5 464 2.5"'));
  assert.ok(!m.includes("<svg"));
  assert.ok(logoMarks().includes('d="M10 14.5 C150'));
});

test("the logo uses only theme colours", () => {
  const s = renderLogo("small");
  assert.ok(!/#[0-9a-fA-F]{3,8}/.test(s));
  for (const v of ["--names", "--tile-ink", "--tile", "--lives", "--spark"]) assert.ok(s.includes(`var(${v})`), v);
  assert.ok(!s.includes("--tile-edge"));
});

test("the logo is labelled", () => {
  assert.ok(renderLogo("large").includes('aria-label="Wordfire"'));
});
