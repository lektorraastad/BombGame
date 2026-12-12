// A letter typed while the word box has lost the cursor goes into the box (polish batch 1:
// docs/polish/handover-polish.md, "Ease of use", 3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { takesLetter } from "../../public/app/type-anywhere.js";

const none = { ctrlKey: false, altKey: false, metaKey: false, isComposing: false };
const body = { tag: "BODY", id: "", type: "" };

test("a plain letter typed on the page goes to the word box", () => {
  for (const key of ["a", "Z", "ø", "Å", "é"]) assert.equal(takesLetter(key, none, body), true, key);
  assert.equal(takesLetter("a", none, null), true, "nothing has the keyboard");
});

test("keys that aren't plain letters are left alone", () => {
  for (const key of ["1", " ", "Enter", "Tab", "Dead", "Escape", "ab", "-", ""]) assert.equal(takesLetter(key, none, body), false, JSON.stringify(key));
  for (const mod of ["ctrlKey", "altKey", "metaKey", "isComposing"]) assert.equal(takesLetter("a", { ...none, [mod]: true }, body), false, mod);
});

test("never while the box itself, another field or a button has the keyboard", () => {
  const cases = [
    { tag: "INPUT", id: "word", type: "text" },
    { tag: "INPUT", id: "nick", type: "text" },
    { tag: "TEXTAREA", id: "", type: "" },
    { tag: "SELECT", id: "", type: "" },
    { tag: "BUTTON", id: "", type: "button" },
    { tag: "DIV", id: "", type: "", editable: true },
  ];
  for (const active of cases) assert.equal(takesLetter("a", none, active), false, JSON.stringify(active));
});
