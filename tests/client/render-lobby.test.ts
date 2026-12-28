import { test } from "node:test";
import assert from "node:assert/strict";
import { renderPlayer } from "../../public/app/render-player.js";
import { renderPicker, renderLobby, MAX_OTHERS } from "../../public/app/render-lobby.js";
import { AVATARS, avatarImg } from "../../public/app/avatars.js";
import { tiles } from "../../public/app/tiles.js";
import { ringSeats, seatOf } from "../../public/app/emoji-ring.js";

const mkPlayer = (n: number, avatar: number, extra: Record<string, unknown> = {}) =>
  ({ id: `p${n}`, nickname: `Pl${n}`, lives: 3, alive: true, connected: true, spectator: false, avatar, ...extra });
const withAvatars = [mkPlayer(1, 5), mkPlayer(2, 7)];

function view(over: Record<string, unknown> = {}, me: Record<string, unknown> = {}): any {
  return {
    code: "ABCD", phase: "lobby", paused: false, locked: false, players: withAvatars, prompt: null, mode: null,
    me: { id: "p1", nickname: "Pl1", avatar: 5, lives: 3, alive: true, score: 0, isOn: true, bonusLeft: [], canAnswerSilently: false, ...me },
    ...over,
  };
}
const ui = (over: Record<string, unknown> = {}): any => ({ countdownMs: null, status: "open", ...over });

function pickBtn(html: string, i: number): string {
  const m = html.match(new RegExp(`<button[^>]*data-avatar="${i}"[^>]*>`));
  assert.ok(m, `a button for avatar ${i}`);
  return m[0];
}

test("the lobby's you-section is in order, with the picker after it", () => {
  const html = renderLobby(view(), ui(), "lobby");
  assert.ok(html.startsWith('<main class="lobby">'));
  assert.ok(html.indexOf('<section class="you">') < html.indexOf('<section class="picker" aria-labelledby="pickhead">'));
  const order = [
    avatarImg(5, "big"), '<div class="you-plate name">Pl1</div>', '<div class="you-word">', '<p class="you-cap">This is you on the big screen</p>',
    '<h1 id="pickhead">Pick your emoji</h1>', "You're in! The game starts soon.",
    '<button type="button" id="surprise" class="surprise">', "Surprise me", '<p class="room-count">', '<ul class="names">',
  ].map((s) => html.indexOf(s));
  order.forEach((x, k) => assert.ok(x >= 0, `piece ${k} present`));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(html.match(/id="surprise"[^]*?<\/button>/)![0].includes(AVATARS[55].file));
  assert.ok(html.includes("2 in the room"));
});

test("the lobby's name plate carries the name's length class, so a long name shrinks onto one line", () => {
  const html = renderLobby(view({}, { nickname: "Christoffersen12" }), ui(), "lobby");
  assert.ok(html.includes('<div class="you-plate name long-3">Christoffersen12</div>'), html);
});

test("the spectator screen has its own class and line", () => {
  const html = renderLobby(view(), ui(), "spectator");
  assert.ok(html.startsWith('<main class="lobby spectator">'));
  assert.ok(html.includes("You'll join the next game. Watch the big screen for now."));
  assert.ok(!html.includes("You're in!"));
});

test("a two-word label becomes word tiles", () => {
  const saved = AVATARS[5].label;
  AVATARS[5].label = "Ice Cream";
  try {
    assert.ok(renderLobby(view(), ui(), "lobby").includes(`<div class="you-word">${tiles("ice cream")}</div>`));
  } finally {
    AVATARS[5].label = saved;
  }
});

test("60 buttons in ring order: mine pressed, others' taken and disabled", () => {
  const html = renderPicker(view());
  assert.equal(html.match(/<button /g)?.length, 60);
  const order = [...html.matchAll(/data-avatar="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(order, ringSeats().map((s) => s.avatar));
  for (const s of ringSeats()) {
    const b = pickBtn(html, s.avatar);
    assert.ok(b.includes('type="button"') && b.includes(`aria-label="${AVATARS[s.avatar].label}"`));
    assert.ok(b.includes(`left:${s.left}%`) && b.includes(`top:${s.top}%`), String(s.avatar));
  }
  const mine = pickBtn(html, 5);
  assert.ok(mine.includes('aria-pressed="true"') && !/disabled|taken/.test(mine));
  const taken = pickBtn(html, 7);
  assert.ok(/\bdisabled\b/.test(taken) && /class="pick taken"/.test(taken) && taken.includes('aria-pressed="false"'));
  assert.equal(html.match(/aria-pressed="true"/g)?.length, 1);
  assert.equal(html.match(/\bdisabled\b/g)?.length, 1);
  assert.ok(html.includes('<div class="ring">') && html.includes("data-bomb"));
});

test("the arrow: still at my seat, or the swing given", () => {
  const angle = seatOf(5)!.angle;
  assert.ok(renderPicker(view()).includes(`<g class="bomb-arrow" style="--to:${Math.round(angle * 10) / 10}deg`) && !renderPicker(view()).includes("bomb-arrow swing"), "still, at my seat");
  assert.ok(renderPicker(view(), { from: 10, to: 20, elapsedMs: 100 }).includes("bomb-arrow"));
  assert.notEqual(renderPicker(view()), renderPicker(view(), { from: 10, to: angle, elapsedMs: 100 }));
});

test("the picker escapes the avatar label", () => {
  const saved = AVATARS[0].label;
  AVATARS[0].label = `<b onclick="x">'`;
  try {
    const html = renderPicker(view());
    assert.ok(!html.includes("<b onclick"));
    assert.ok(html.includes("&lt;b onclick=&quot;x&quot;&gt;&#39;"));
  } finally {
    AVATARS[0].label = saved;
  }
});

test("an evil nickname is escaped on the plate and in the room list", () => {
  const evil = "<img src=x onerror=alert(1)>";
  const html = renderLobby(
    view({ players: [mkPlayer(1, 5, { nickname: evil }), mkPlayer(2, 7, { nickname: evil })] }, { nickname: evil }),
    ui(),
    "lobby",
  );
  assert.ok(!html.includes("<img src=x"));
  assert.equal(html.split("&lt;img src=x onerror=alert(1)&gt;").length - 1, 2);
});

test("the room list shows MAX_OTHERS others, then + N more", () => {
  const others = (n: number) => Array.from({ length: n }, (_, k) => mkPlayer(k + 2, k + 10));
  const fourteen = renderLobby(view({ players: [withAvatars[0], ...others(14)] }), ui(), "lobby");
  assert.equal(fourteen.match(/<ul class="names">.*?<\/ul>/s)![0].match(/<li>/g)?.length, MAX_OTHERS);
  assert.ok(fourteen.includes('<li class="more">+ 4 more</li>'));
  assert.ok(fourteen.includes("15 in the room"));
  const exact = renderLobby(view({ players: [withAvatars[0], ...others(MAX_OTHERS)] }), ui(), "lobby");
  assert.ok(!exact.includes('class="more"'));
});

test("one over MAX_OTHERS shows that name instead of + 1 more", () => {
  const others = (n: number) => Array.from({ length: n }, (_, k) => mkPlayer(k + 2, k + 10));
  const names = (html: string) => html.match(/<ul class="names">.*?<\/ul>/s)![0].match(/<li>/g)?.length;
  const eleven = renderLobby(view({ players: [withAvatars[0], ...others(MAX_OTHERS + 1)] }), ui(), "lobby");
  assert.equal(names(eleven), MAX_OTHERS + 1);
  assert.ok(!eleven.includes('class="more"'));
  const twelve = renderLobby(view({ players: [withAvatars[0], ...others(MAX_OTHERS + 2)] }), ui(), "lobby");
  assert.equal(names(twelve), MAX_OTHERS);
  assert.ok(twelve.includes('<li class="more">+ 2 more</li>'));
});

test("a bad own avatar renders without throwing, with no arrow and nothing pressed", () => {
  for (const avatar of [-1, 60, undefined]) {
    const html = renderLobby(view({ players: [mkPlayer(1, avatar as any)] }, { avatar }), ui(), "lobby");
    assert.ok(!html.includes("bomb-arrow"), String(avatar));
    assert.ok(!html.includes('aria-pressed="true"'), String(avatar));
  }
});

test("29 others taken give 29 disabled buttons", () => {
  const others = Array.from({ length: 29 }, (_, k) => mkPlayer(k + 2, k + 10));
  const html = renderPicker(view({ players: [withAvatars[0], ...others] }));
  assert.equal(html.match(/\bdisabled\b/g)?.length, 29);
});

test("the result line sits after Surprise me and before the room list", () => {
  const html = renderLobby(view(), ui({ lastResult: { ok: false, reason: "avatar-taken" } }), "lobby");
  assert.ok(html.indexOf("Surprise me") < html.indexOf("✗ Taken, pick another"));
  assert.ok(html.indexOf("✗ Taken, pick another") < html.indexOf('<p class="room-count">'));
});

test("the picker shows on the lobby and spectator screens only", () => {
  assert.ok(renderPlayer(view(), ui()).includes("data-avatar="));
  const spec = renderPlayer(
    view({ phase: "playing", players: [withAvatars[0], { ...withAvatars[1], spectator: true }] }, { id: "p2", nickname: "Pl2", avatar: 7 }),
    ui(),
  );
  assert.ok(spec.includes("lobby spectator") && spec.includes("data-avatar="));
  const playing = renderPlayer(view({ phase: "playing", prompt: { text: "an", type: "contains" }, mode: { seats: ["p1", "p2"], current: "p1", lastWord: null } }), ui({ countdownMs: 5000 }));
  assert.ok(!playing.includes("data-avatar="));
  const waiting = renderPlayer(view({ phase: "playing", prompt: { text: "an", type: "contains" }, mode: { seats: ["p1", "p2"], current: "p2", lastWord: null } }), ui({ countdownMs: 5000 }));
  assert.ok(!waiting.includes("data-avatar="));
  const ghost = renderPlayer(view({ phase: "playing", prompt: { text: "an", type: "contains" }, mode: { seats: ["p1", "p2"], current: "p2", lastWord: null } }, { alive: false, isOn: false }), ui({ countdownMs: 5000 }));
  assert.ok(!ghost.includes("data-avatar="));
  const results = renderPlayer(view({ phase: "results", results: { winners: [], ghostRanking: [], longestWord: null } }), ui());
  assert.ok(!results.includes("data-avatar="));
});

test("the emoji page's bomb is unlit: no flame there (polish batch 1, Roy's choice)", () => {
  const html = renderLobby(view(), ui(), "lobby");
  assert.match(html, /data-bomb/);
  assert.ok(!/flame/.test(html), "no flame on the emoji page");
});
