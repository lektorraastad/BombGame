import { test } from "node:test";
import assert from "node:assert/strict";
import { shortName, shortAttr, fitNames } from "../../public/app/fit-names.js";

test("shortName: the last word becomes its first letter and a full stop", () => {
  assert.equal(shortName("Aleksandra Wiśni"), "Aleksandra W.");
  assert.equal(shortName("Per Øyvind Åsmo"), "Per Øyvind Å.");
  assert.equal(shortName("Kristian Johnsen"), "Kristian J.");
  assert.equal(shortName("Mia  åse"), "Mia å.");
});

test("shortName: null for one word, and when it would not get shorter", () => {
  for (const n of ["Jo", "Christoffer", "Emma-Margrethe H", "Kristian Jo", "", "   "]) assert.equal(shortName(n), null, n);
  assert.equal(shortName(undefined as any), null);
});

test("shortName: a last word that starts with an emoji keeps the whole emoji", () => {
  assert.equal(shortName("Mia 👩‍🚀abc"), "Mia 👩‍🚀.");
});

test("shortAttr: escaped, and nothing without a shorter name", () => {
  assert.equal(shortAttr(`"<b> Johnsen`), ` data-short="&quot;&lt;b&gt; J."`);
  assert.equal(shortAttr("Ola"), "");
});

const name = (text: string, short: string | null, room: number) => {
  const el: any = { textContent: text, dataset: short === null ? {} : { short }, title: "", clientWidth: room };
  Object.defineProperty(el, "scrollWidth", { get: () => Math.max(room, el.textContent.length * 10) });
  return el;
};
const root = (els: any[]): any => ({ querySelectorAll: () => els });

test("fitNames: only a name that is cut gets the short one, with the whole name as its title", () => {
  const fits = name("Kristian Johnsen", "Kristian J.", 160), cut = name("Kristian Johnsen", "Kristian J.", 120);
  const one = name("Christoffer", null, 80), tiny = name("Kristian Johnsen", "Kristian J.", 85);
  fitNames(root([fits, cut, one, tiny]));
  assert.deepEqual([fits.textContent, fits.title], ["Kristian Johnsen", ""]);
  assert.deepEqual([cut.textContent, cut.title], ["Kristian J.", "Kristian Johnsen"]);
  assert.deepEqual([one.textContent, one.title], ["Christoffer", "Christoffer"]);
  assert.deepEqual([tiny.textContent, tiny.title], ["Kristian", "Kristian Johnsen"], "too narrow for the initial too");
});
