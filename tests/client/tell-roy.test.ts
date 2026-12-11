import { test } from "node:test";
import assert from "node:assert/strict";
import { tellRoyBody, sendTellRoy, TELL_TEXTS } from "../../public/app/tell-roy.js";

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  f.set("form-name", "tell-roy");
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

test("blank word and message give no body", () => {
  assert.equal(tellRoyBody(form({ word: "  ", message: "", from: "Anna", "bot-field": "" })), null);
});

test("a word alone is enough, and the body is URL-encoded with the form name", () => {
  const body = tellRoyBody(form({ word: "grandma", message: "", from: "", "bot-field": "" }));
  assert.ok(body);
  const p = new URLSearchParams(body!);
  assert.equal(p.get("form-name"), "tell-roy");
  assert.equal(p.get("word"), "grandma");
  assert.equal(p.get("bot-field"), "");
});

test("a message alone is enough, and special characters are encoded", () => {
  const body = tellRoyBody(form({ word: "", message: "a&b=c d", from: "", "bot-field": "" }));
  assert.ok(body);
  assert.ok(!body!.includes("a&b=c d"));
  assert.equal(new URLSearchParams(body!).get("message"), "a&b=c d");
});

test("sendTellRoy posts the body to /teachers.html and says sent on ok", async () => {
  const calls: any[] = [];
  const fetchFn = async (url: string, init: any) => { calls.push([url, init]); return { ok: true }; };
  assert.equal(await sendTellRoy(fetchFn as any, "a=b"), "sent");
  assert.equal(calls[0][0], "/teachers.html");
  assert.equal(calls[0][1].method, "POST");
  assert.equal(calls[0][1].headers["Content-Type"], "application/x-www-form-urlencoded");
  assert.equal(calls[0][1].body, "a=b");
});

test("sendTellRoy says failed on a bad status or a thrown error", async () => {
  assert.equal(await sendTellRoy((async () => ({ ok: false })) as any, "a=b"), "failed");
  assert.equal(await sendTellRoy((async () => { throw new Error("offline"); }) as any, "a=b"), "failed");
});

test("the texts are the agreed ones", () => {
  assert.equal(TELL_TEXTS.blank, "Write a word or a message first.");
  assert.equal(TELL_TEXTS.sent, "Sent. Thank you!");
  assert.equal(TELL_TEXTS.failed, "That didn't send. Try again in a moment.");
});
