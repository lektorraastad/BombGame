import { test } from "node:test";
import assert from "node:assert/strict";
import { renderControl, kickClick, promptWarnings } from "../../public/app/render-control.js";
import { AVATARS } from "../../public/app/avatars.js";
import { createRoom, settingsFor } from "../../src/engine/registry.ts";
import { createPromptBank } from "../../src/engine/prompts.ts";
import { controlView } from "../../src/engine/views.ts";
import { makeDeps, makeTestChecker, fixtureBlocked, fixturePrompts } from "../engine/helpers.ts";
import type { SettingDecl } from "../../src/engine/types.ts";

const COUNTS = {
  easy: { contains: 20, starts: 3, ends: 40 },
  normal: { contains: 30, starts: 30, ends: 30 },
  rising: { contains: 12, starts: 2, ends: 20 },
  hard: { contains: 0, starts: 16, ends: 15 },
};

function view(settings: Record<string, unknown> = {}, phase = "lobby"): any {
  const { deps } = makeDeps(2);
  const room = createRoom({ code: "ABCD", deps, checker: makeTestChecker(), bank: createPromptBank(fixturePrompts), blockedNames: fixtureBlocked });
  room.join("t1", "Mia");
  room.join("t2", "Jon");
  room.updateSettings(settings);
  const v: any = { ...controlView(room), promptCounts: COUNTS };
  v.players[0].score = 4242;
  v.players[1].ghostPoints = 7373;
  v.phase = phase;
  v.paused = phase === "paused";
  return v;
}
const ui = (over: Record<string, unknown> = {}): any => ({ overlay: false, ...over });

/** The opening tag of the form control named `key` (the first one, for a group). */
function control(html: string, key: string): string {
  const m = html.match(new RegExp(`<(input|select)[^>]*name="${key}"[^>]*>`));
  assert.ok(m, `an input for ${key}`);
  return m[0];
}

test("control form is generated from settingDecls", () => {
  for (const [mode, knockout] of [["classic", "ghost"], ["everyone", "ghost"]]) {
    const v = view({ mode, knockout });
    const html = renderControl(v, ui());
    const decls: SettingDecl[] = settingsFor(mode, knockout);
    assert.deepEqual(v.settingDecls.map((d: SettingDecl) => d.key), decls.map((d) => d.key));
    for (const d of decls) {
      if (d.key === "preset") continue; // drawn as buttons, see below
      const tag = control(html, d.key);
      if (d.kind === "number") {
        assert.ok(tag.startsWith("<input") && tag.includes(`type="number"`), d.key);
        assert.ok(tag.includes(`min="${d.min}"`) && tag.includes(`max="${d.max}"`) && tag.includes(`step="${d.step}"`), d.key);
        assert.ok(tag.includes(`value="${v.settings[d.key]}"`), d.key);
      } else if (d.kind === "boolean") {
        assert.ok(tag.includes(`type="checkbox"`), d.key);
        assert.equal(tag.includes("checked"), v.settings[d.key] === true, d.key);
      } else if (d.kind === "choice") {
        assert.ok(tag.startsWith("<select"), d.key);
        for (const o of d.options) assert.ok(html.includes(`<option value="${o.value}"`), `${d.key}:${o.value}`);
        assert.ok(html.includes(`<option value="${v.settings[d.key]}" selected>`), d.key);
      } else {
        const boxes = html.match(new RegExp(`<input[^>]*name="${d.key}"[^>]*>`, "g")) ?? [];
        assert.equal(boxes.length, d.options.length, d.key);
        for (const b of boxes) assert.ok(b.includes(`type="checkbox"`), d.key);
        const on = boxes.filter((b) => b.includes("checked")).map((b) => b.match(/value="([^"]*)"/)![1]);
        assert.deepEqual(on, v.settings[d.key], d.key);
      }
    }
    assert.ok(html.includes(`class="lettergrid"`), "bonus letters as a grid");
    assert.ok(!html.includes("<fieldset class=\"settings\" disabled"), "editable in the lobby");
  }
  for (const phase of ["playing", "paused"]) {
    const html = renderControl(view({}, phase), ui());
    assert.ok(html.includes(`<fieldset class="settings" disabled>`), phase);
    assert.ok(html.includes("Settings are locked while a game is running"), phase);
  }
});

test("the results offer Lock room and Unlock room, after Copy words, in overlay mode too", () => {
  for (const overlay of [false, true]) {
    const open = renderControl(resultsView("words"), ui({ overlay }));
    assert.ok(/data-copy-words[^>]*>Copy words<\/button><button[^>]*data-cmd="lock"[^>]*>Lock room</.test(open), "Lock room after Copy words");
    const v = resultsView("words");
    v.locked = true;
    assert.match(renderControl(v, ui({ overlay })), /<button[^>]*data-cmd="unlock"[^>]*>Unlock room</);
  }
});

test("before a game the list shows only names: no Lives, Score or Ghost points, in overlay mode too", () => {
  for (const overlay of [false, true]) {
    const html = renderControl(view(), ui({ overlay }));
    const list = html.slice(html.indexOf("ctl-players"));
    assert.ok(!/<th>Lives<\/th>|<th>Score<\/th>|<th>Ghost points<\/th>/.test(list), "no number columns");
    assert.ok(!html.includes("4242") && !html.includes("7373"), "no numbers");
    assert.ok(list.includes("Mia") && list.includes("Rename") && list.includes("Kick"), "names with Rename and Kick");
    assert.equal((list.match(/<tr>/g) ?? []).length, 3, "a head row and one row per player");
    assert.equal((list.match(/<td/g) ?? []).length, 2 * 2, "name (with the state) and buttons for each player");
  }
  const v = view();
  v.players[0].connected = false;
  v.players[1].spectator = true;
  const html = renderControl(v, ui());
  assert.ok(html.includes(">offline<") && html.includes(">next game<"), "offline and next game still show");
  for (const phase of ["playing", "paused", "results"]) {
    const g = renderControl(phase === "results" ? resultsView("words") : view({}, phase), ui());
    assert.ok(g.includes("<th>Lives</th>") && g.includes("<th>Score</th>") && g.includes("<th>Ghost points</th>"), phase);
  }
});

test("overlay hides private columns", () => {
  const full = renderControl(view({}, "playing"), ui());
  assert.ok(/score/i.test(full) && full.includes("4242"));
  assert.ok(/ghost points/i.test(full) && full.includes("7373"));
  const overlay = renderControl(view({}, "playing"), ui({ overlay: true }));
  assert.ok(overlay.includes("<th>Lives</th>"), "the overlay keeps Lives");
  assert.ok(!/score/i.test(overlay), "no score column");
  assert.ok(!/ghost points/i.test(overlay), "no ghost points column");
  assert.ok(!overlay.includes("4242") && !overlay.includes("7373"));
  assert.ok(!/passcode/i.test(overlay));
  assert.ok(overlay.includes("Mia") && overlay.includes("Jon"), "players are still listed");
});

test("few-prompts warning appears for starts/easy", () => {
  const easyStarts = renderControl(view({ band: "easy", promptTypes: ["contains", "starts"] }), ui());
  assert.ok(easyStarts.includes(`class="warning"`));
  assert.ok(easyStarts.includes("Only 3 &quot;Starts with&quot; prompts at Easy"));
  assert.ok(!easyStarts.includes("Contains&quot; prompts"), "contains/easy has 20");
  assert.ok(!renderControl(view({ band: "normal", promptTypes: ["starts"] }), ui()).includes(`class="warning"`));
  assert.deepEqual(promptWarnings(COUNTS, "rising", ["starts"]), [
    `Only 2 "Starts with" prompts at Rising. They will repeat often`,
  ]);
  assert.deepEqual(promptWarnings(COUNTS, "hard", ["contains", "ends"]), [
    `No "Contains" prompts at Hard`,
  ]);
  assert.deepEqual(promptWarnings(COUNTS, "hard", ["starts", "ends"]), []);
  assert.deepEqual(promptWarnings(undefined, "easy", ["starts"]), []);
});

test("kick needs a second click", () => {
  const first = kickClick(null, "p1");
  assert.deepEqual(first, { send: false, pending: "p1" });
  assert.deepEqual(kickClick(first.pending, "p1"), { send: true, pending: null });
  assert.deepEqual(kickClick("p1", "p2"), { send: false, pending: "p2" }, "another player's button starts over");
  const v = view();
  const id = v.players[0].id;
  const idle = renderControl(v, ui());
  assert.ok(idle.includes(`data-action="kick" data-pid="${id}">Kick</button>`));
  assert.ok(!idle.includes("Really kick?"));
  const armed = renderControl(v, ui({ confirmKick: id }));
  assert.ok(armed.includes(`data-action="kick" data-pid="${id}">Really kick?</button>`));
  assert.equal(armed.match(/Really kick\?/g)?.length, 1);
});

test("rename is an inline field, and names are escaped", () => {
  const v = view();
  v.players[1].nickname = `<img src=x>`;
  const id = v.players[0].id;
  const html = renderControl(v, ui({ renaming: id }));
  assert.ok(html.includes(`<input class="rename" data-pid="${id}"`));
  assert.ok(html.includes(`value="Mia"`));
  assert.ok(!html.includes("<img src=x") && html.includes("&lt;img src=x&gt;"));
});

/** The markup outside the Settings fieldset, where nothing is ever greyed out. */
const outsideSettings = (html: string) => html.replace(/<fieldset class="settings"[\s\S]*?<\/fieldset><\/form>/, "");
const resultsView = (step: string, words = ["apple", "milk"]) => ({ ...view({}, "results"), results: { winners: [], awards: [], words, step }, words });

test("phase tags", () => {
  const tag = (html: string) => html.match(/<span class="ctl-phase">([^<]*)<\/span>/)?.[1];
  assert.equal(tag(renderControl(view(), ui())), "Waiting to start");
  assert.equal(tag(renderControl(view({}, "playing"), ui())), "Playing");
  assert.equal(tag(renderControl(view({}, "paused"), ui())), "Paused");
  assert.equal(tag(renderControl(resultsView("awards"), ui())), "Game over");
  const top = renderControl(view(), ui()).match(/<header class="ctl-top">([\s\S]*?)<\/header>/)![1];
  assert.ok(top.includes(`class="logo logo-small"`), "the small logo");
  assert.ok(top.includes("Room <strong>ABCD</strong>"));
});

test("the overlay leaves the logo out: the projector shows its own", () => {
  for (const phase of ["lobby", "playing"]) {
    const overlay = renderControl(view({}, phase), ui({ overlay: true }));
    assert.ok(!overlay.includes(`class="logo`), phase);
    assert.ok(overlay.includes("Room <strong>ABCD</strong>"), `${phase}: the room still shows`);
    assert.ok(renderControl(view({}, phase), ui()).includes(`class="logo logo-small"`), `${phase}: the window keeps it`);
  }
});

test("only the buttons for now, never disabled", () => {
  const btn = (html: string, cmd: string) => html.match(new RegExp(`<button[^>]*data-cmd="${cmd}"[^>]*>([^<]*)<`));
  const cmds = (html: string) => [...html.matchAll(/<button[^>]*data-cmd="([^"]+)"/g)].map((m) => m[1]);
  for (const overlay of [false, true]) {
    const lobby = renderControl(view(), ui({ overlay }));
    assert.deepEqual(cmds(lobby), ["start", "lock"]);
    assert.ok(btn(lobby, "start")![1].endsWith("Start game") && btn(lobby, "start")![0].includes("spark"), "Start game in the spark colour");
    assert.equal(btn(lobby, "lock")![1], "Lock room");
    const playing = renderControl(view({}, "playing"), ui({ overlay }));
    assert.deepEqual(cmds(playing), ["pause", "skip", "end", "lock"]);
    assert.ok(btn(playing, "pause")![1].endsWith("Pause"));
    assert.equal(btn(playing, "skip")![1], "Skip letters");
    assert.equal(btn(playing, "end")![1], "End game");
    const paused = renderControl(view({}, "paused"), ui({ overlay }));
    assert.deepEqual(cmds(paused), ["resume", "skip", "end", "lock"]);
    assert.ok(btn(paused, "resume")![1].endsWith("Resume"));
    const results = renderControl(resultsView("awards"), ui({ overlay }));
    assert.deepEqual(cmds(results), ["playAgain", "showWords", "lock"]);
    assert.equal(btn(results, "playAgain")![1], "Play again");
    assert.ok(/<button[^>]*data-copy-words[^>]*>Copy words</.test(results));
    assert.deepEqual(cmds(renderControl(resultsView("words"), ui({ overlay }))), ["playAgain", "lock"], "no Show words on the wall");
    for (const html of [lobby, playing, paused, results, renderControl(resultsView("words"), ui({ overlay }))]) {
      assert.equal((outsideSettings(html).match(/disabled/g) ?? []).length, 0, "nothing greyed out");
    }
  }
});

test("Lock room becomes Unlock room when locked", () => {
  for (const phase of ["lobby", "playing", "results"]) {
    const v = view({}, phase);
    v.locked = true;
    const html = renderControl(v, ui());
    assert.ok(/<button[^>]*data-cmd="unlock"[^>]*>Unlock room</.test(html), phase);
    assert.ok(!html.includes(`data-cmd="lock"`), phase);
  }
});

test("End game arms: endArmed shows Really end?", () => {
  for (const phase of ["playing", "paused"]) {
    const armed = renderControl(view({}, phase), ui({ endArmed: true }));
    const b = armed.match(/<button[^>]*data-cmd="end"[^>]*>([^<]*)</)!;
    assert.equal(b[1], "Really end?");
    assert.ok(b[0].includes("armed"));
    assert.ok(!/<button[^>]*data-cmd="end"[^>]*armed/.test(renderControl(view({}, phase), ui())), "not armed by default");
  }
});

test("two columns: settings before players in the markup", () => {
  for (const phase of ["lobby"]) {
    const html = renderControl(view({}, phase), ui());
    const at = (s: string) => {
      const i = html.indexOf(s);
      assert.ok(i >= 0, `${phase}: ${s}`);
      return i;
    };
    const order = [at(`<header class="ctl-top">`), at(`<div class="ctl-cols">`), at(`<div class="ctl-left">`), at(`<fieldset class="settings"`),
      at(`<fieldset class="look">`), at(`<div class="ctl-right">`), at(`class="ctl-players"`)];
    assert.deepEqual(order, [...order].sort((a, b) => a - b), phase);
  }
  const playing = renderControl({ ...view({}, "playing"), prompt: { text: "ri", type: "contains" } }, ui());
  assert.ok(playing.indexOf(`class="ctl-status"`) > playing.indexOf(`<div class="ctl-running">`), "the prompt line leads the single column");
  assert.ok(playing.indexOf(`class="ctl-status"`) < playing.indexOf(`class="ctl-players"`), "above the players");
});

test("Rename and Kick buttons carry class row-action", () => {
  const html = renderControl(view(), ui());
  for (const action of ["rename", "kick"]) {
    const tags = html.match(new RegExp(`<button[^>]*data-action="${action}"[^>]*>`, "g")) ?? [];
    assert.equal(tags.length, 2, action);
    for (const t of tags) assert.ok(/class="[^"]*\brow-action\b/.test(t), t);
  }
});

test("theme picker sits outside the locked settings, in overlay mode too", () => {
  for (const phase of ["lobby", "playing", "paused"]) {
    for (const overlay of [false, true]) {
      const html = renderControl(view({ theme: "enamel" }, phase), ui({ overlay }));
      const look = html.match(/<fieldset class="look"><legend>Look<\/legend>([\s\S]*?)<\/fieldset>/);
      assert.ok(look, `${phase} overlay=${overlay}: a Look fieldset`);
      assert.ok(look[1].includes(`<select name="theme">`), "the theme select is in it");
      assert.ok(look[1].includes(`<option value="enamel" selected>Enamel</option>`));
      const locked = html.match(/<fieldset class="settings"[^>]*>[\s\S]*?<\/fieldset><\/form>|<fieldset class="settings"[^>]*>[\s\S]*$/)![0];
      assert.ok(!locked.includes(`name="theme"`), "not in the settings fieldset");
      assert.equal(html.match(/name="theme"/g)?.length, 1, "only once");
      assert.ok(!/<fieldset class="look"[^>]*disabled/.test(html), "never disabled");
    }
  }
});

test("each player row shows the player's emoji, in overlay mode too", () => {
  for (const overlay of [false, true]) {
    const v = view();
    const html = renderControl(v, ui({ overlay }));
    for (const p of v.players) {
      const row = html.split("<tr>").find((r) => r.includes(`data-pid="${p.id}"`)) ?? "";
      assert.ok(row.includes(`<img class="avatar`) && row.includes(`alt="${AVATARS[p.avatar].label}"`), `${p.nickname} overlay=${overlay}`);
    }
  }
});

/** The Settings fieldset's inner HTML. */
const settingsSet = (html: string) => html.match(/<fieldset class="settings"[^>]*>([\s\S]*?)<\/fieldset><\/form>/)![1];
const presetBtn = (html: string, id: string) => html.match(new RegExp(`<button[^>]*data-preset="${id}"[^>]*>([^<]*)</button>`));

test("settings: Mode, the setup buttons, Using, the warnings, then More settings holding the rest", () => {
  for (const mode of ["classic", "everyone"]) {
    const v = view({ mode, band: "easy", promptTypes: ["contains", "starts"] });
    const html = renderControl(v, ui());
    const set = settingsSet(html);
    const at = (s: string) => {
      const i = set.indexOf(s);
      assert.ok(i >= 0, `${mode}: ${s}`);
      return i;
    };
    const order = [at(`<select name="mode">`), at(`data-preset="gentle"`), at(`data-preset="normal"`), at(`data-preset="fast"`),
      at("Using: "), at(`class="warning"`), at(`<details class="more"><summary>More settings</summary>`)];
    assert.deepEqual(order, [...order].sort((a, b) => a - b), `${mode}: in order`);
    const more = set.slice(set.indexOf(`<details class="more">`));
    assert.ok(more.endsWith("</details>"), "the fold closes the fieldset");
    const keys = v.settingDecls.map((d: SettingDecl) => d.key).filter((k: string) => !["mode", "preset", "theme"].includes(k));
    const inMore = [...more.matchAll(/<(?:input|select)[^>]*name="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(inMore)], keys, `${mode}: every other setting, in today's order`);
    assert.ok(!more.includes(`class="warning"`), "warnings are never folded away");
    assert.ok(!set.includes(`name="theme"`), "theme stays under Look");
  }
});

test("the setup is three buttons, never a select, pressed to match the view", () => {
  for (const id of ["gentle", "normal", "fast"]) {
    const html = renderControl(view({ preset: id }), ui());
    assert.ok(!html.includes(`name="preset"`), "no form control for preset");
    for (const [other, label] of [["gentle", "Gentle"], ["normal", "Normal"], ["fast", "Fast"]]) {
      const b = presetBtn(html, other);
      assert.ok(b, other);
      assert.ok(b[0].startsWith(`<button type="button" data-preset="${other}" aria-pressed="${other === id}"`), b[0]);
      assert.equal(b[1], label);
    }
    assert.ok(!html.includes(`data-preset="custom"`), "Custom is never a button");
    assert.ok(html.includes(`Using: ${id[0].toUpperCase()}${id.slice(1)}`));
  }
  const custom = renderControl(view({ preset: "gentle", fuseMin: 20 }), ui());
  assert.ok(custom.includes("Using: Custom"));
  assert.ok(!custom.includes(`aria-pressed="true"`), "nothing pressed under Custom");
});

test("while a game runs the setup buttons are disabled and the locked note shows", () => {
  for (const phase of ["playing", "paused"]) {
    const html = renderControl(view({}, phase), ui());
    for (const id of ["gentle", "normal", "fast"]) assert.ok(presetBtn(html, id)![0].includes(" disabled"), `${phase} ${id}`);
    assert.ok(html.includes("Settings are locked while a game is running"));
  }
  for (const id of ["gentle", "normal", "fast"]) assert.ok(!presetBtn(renderControl(view(), ui()), id)![0].includes("disabled"));
});

test("More settings is folded unless the page says it is open, in overlay mode too", () => {
  for (const overlay of [false, true]) {
    assert.ok(renderControl(view(), ui({ overlay })).includes(`<details class="more"><summary>`));
    assert.ok(renderControl(view(), ui({ overlay, moreOpen: true })).includes(`<details class="more" open><summary>`));
  }
});

test("the control panel shows Show words, left out on the words step, and Copy words", () => {
  const btn = (html: string, cmd: string) => html.match(new RegExp(`<button[^>]*data-cmd="${cmd}"[^>]*>([^<]*)<`));
  const copy = (html: string) => html.match(/<button[^>]*data-copy-words[^>]*>([^<]*)</);
  const fallback = (html: string) => html.match(/<textarea[^>]*data-copy-fallback[^>]*>([^<]*)<\/textarea>/);
  const results = (step: string, words = ["apple", "milk"]) => ({ ...view({}, "results"), results: { winners: [], awards: [], words, step }, words });
  for (const overlay of [false, true]) {
    const html = renderControl(results("awards"), ui({ overlay }));
    assert.equal(btn(html, "showWords")![1], "Show words");
    assert.ok(!btn(html, "showWords")![0].includes("disabled"));
    assert.equal(copy(html)![1], "Copy words");
    assert.ok(!copy(html)![0].includes("disabled"));
    const box = fallback(html);
    assert.ok(box && box[0].includes("readonly") && box[0].includes("hidden"), "the fallback box waits, hidden");
    assert.equal(box[1], "apple\nmilk");
  }
  const wall = renderControl(results("words"), ui());
  assert.ok(!btn(wall, "showWords"), "no Show words on the wall");
  assert.ok(!copy(wall)![0].includes("disabled"), "Copy words works on the wall too");
  assert.equal(copy(renderControl(results("words"), ui({ copied: true })))![1], "Copied");
  const shown = fallback(renderControl(results("words"), ui({ copyFallback: true })));
  assert.ok(shown && !shown[0].includes("hidden"), "the box shows when the clipboard refuses");
  assert.ok(!copy(renderControl(results("words", []), ui())), "nothing to copy: no Copy words");
  for (const phase of ["lobby", "playing", "paused"]) {
    const html = renderControl(view({}, phase), ui());
    assert.ok(!btn(html, "showWords") && !copy(html) && !fallback(html), phase);
  }
});

test("the copy fallback box escapes the words", () => {
  const v = { ...view({}, "results"), results: { winners: [], awards: [], words: ["<b>x</b>"], step: "words" }, words: ["<b>x</b>"] };
  const html = renderControl(v, ui({ copyFallback: true }));
  assert.ok(!html.includes("<b>x"));
  assert.ok(html.includes("&lt;b&gt;x&lt;/b&gt;"));
});

test("the lobby says Practice room: not counted in a practice room, in the control window only", () => {
  const label = "Practice room: not counted";
  assert.ok(renderControl({ ...view(), practice: true }, ui()).includes(label));
  assert.ok(!renderControl({ ...view(), practice: false }, ui()).includes(label));
  assert.ok(!renderControl(view(), ui()).includes(label));
  // The overlay sits on the projector, which never shows the practice flag.
  assert.ok(!renderControl({ ...view(), practice: true }, ui({ overlay: true })).includes(label));
  // Only the lobby.
  assert.ok(!renderControl({ ...view({}, "playing"), practice: true }, ui()).includes(label));
});

// ---- sudden death ----

test("the control panel's Sudden death button: ready, armed, waiting, gone", () => {
  const playing = { ...view({}, "playing"), suddenDeathButton: "ready" };
  const ready = renderControl(playing, ui());
  assert.match(ready, /<button type="button" data-hold="Sudden death now\?" class="sudden" data-cmd="suddenDeath">Sudden death<\/button>/);
  assert.ok(ready.indexOf("Skip letters") < ready.indexOf("Sudden death") && ready.indexOf("Sudden death") < ready.indexOf("End game"));
  assert.match(renderControl(playing, ui({ sdArmed: true })), /<button type="button" data-hold="Sudden death now\?" class="armed" data-cmd="suddenDeath">Sudden death now\?<\/button>/);
  const paused = renderControl({ ...view({}, "paused"), suddenDeathButton: "waiting" }, ui());
  assert.match(paused, /<button type="button" class="sudden waiting" disabled>Sudden death on Resume<\/button>/);
  assert.ok(!renderControl({ ...view({}, "playing"), suddenDeathButton: null }, ui()).includes("Sudden death"));
});

test("the armed Sudden death button in the panel carries the time hint", () => {
  const v = view({}, "playing");
  v.suddenDeathButton = "ready";
  v.players = Array.from({ length: 15 }, (_, i) => ({ ...v.players[0], id: `p${i}`, alive: true, spectator: false }));
  assert.match(renderControl(v, ui({ sdArmed: true })), /data-cmd="suddenDeath"><span>Sudden death now\?<\/span> <small>About 3 min<\/small><\/button>/);
  assert.match(renderControl(v, ui()), /class="sudden" data-cmd="suddenDeath">Sudden death<\/button>/);
});

test("the control panel has Copy link beside the room code in every phase, and a fallback box", () => {
  const copy = (html: string) => html.match(/<button[^>]*data-copy-link[^>]*>([^<]*)</);
  for (const overlay of [false, true]) {
    for (const phase of ["lobby", "playing", "paused", "results"]) {
      assert.equal(copy(renderControl(view({}, phase), ui({ overlay })))![1], "Copy link", phase);
    }
  }
  assert.equal(copy(renderControl(view(), ui({ linkCopied: true })))![1], "Copied");
  assert.ok(!renderControl(view(), ui()).includes("data-link-fallback"));
  const html = renderControl(view(), ui({ linkFallback: true, origin: "https://x.example" }));
  const box = html.match(/<input[^>]*data-link-fallback[^>]*>/);
  assert.ok(box && box[0].includes("readonly") && box[0].includes('value="https://x.example/?code=ABCD"'), box?.[0]);
});

test("while a game runs the players come before the settings", () => {
  const html = renderControl(view({}, "playing"), ui());
  assert.ok(html.indexOf("ctl-players") < html.indexOf("locked-settings"));
  assert.ok(html.indexOf("locked-settings") < html.indexOf('class="look"'));
  assert.match(html, /<details class="locked-settings">/);
  assert.match(html, /<summary>Settings \(locked during a game\)<\/summary>/);
});

test("with settingsOpen the locked settings fold is open", () => {
  assert.match(renderControl(view({}, "paused"), ui({ settingsOpen: true })), /<details class="locked-settings" open>/);
});

test("in the lobby the order is today's", () => {
  for (const phase of ["lobby", "results"]) {
    const html = renderControl(view({}, phase), ui());
    assert.ok(!html.includes("locked-settings"));
    assert.ok(html.indexOf('class="settings"') < html.indexOf("ctl-players"));
  }
});

function groupsView(withTables: boolean): any {
  const v = view({}, "playing");
  v.players = ["a", "b", "c", "d"].map((id, i) => ({ id, nickname: `N${i}`, avatar: 0, lives: 2, alive: true, connected: true, spectator: false, score: 0, ghostPoints: 0 }));
  if (withTables) {
    v.tables = [
      { id: 1, group: 1, mode: { seats: ["a", "c"], current: "a" }, prompt: null },
      { id: 2, group: 2, mode: { seats: ["b", "d"], current: "b" }, prompt: null },
    ];
  }
  return v;
}

test("during Groups' circles the players sit under Group 1, Group 2; otherwise one list", () => {
  const html = renderControl(groupsView(true), ui());
  assert.ok(html.indexOf("Group 1") > -1 && html.indexOf("Group 1") < html.indexOf("N0") && html.indexOf("N0") < html.indexOf("N2"));
  assert.ok(html.indexOf("N2") < html.indexOf("Group 2") && html.indexOf("Group 2") < html.indexOf("N1") && html.indexOf("N1") < html.indexOf("N3"));
  assert.ok(html.includes("Players (4)"));
  const plain = renderControl(groupsView(false), ui());
  assert.ok(!plain.includes("Group 1"));
  assert.equal(plain.match(/<table>/g)!.length, 1);
});

test("the control panel shows the Start the final now button", () => {
  const v = groupsView(true);
  v.suddenDeathButton = "final";
  assert.ok(renderControl(v, ui()).includes('data-cmd="startFinal"'));
  assert.ok(renderControl(v, ui({ sdArmed: true })).includes("Start the final now?"));
});

test("Groups' settings show in More settings", () => {
  const v = view({ mode: "groups" });
  const html = renderControl(v, ui());
  for (const key of ["groups", "finalHearts", "order"]) assert.ok(control(html, key), key);
});

test("one row a student: the name and what they are in one cell, Rename and Kick together in the last", () => {
  const v = view({}, "playing");
  v.players[0].connected = false;
  const html = renderControl(v, ui());
  const rows = [...html.matchAll(/<tr><td class="name">(.*?)<\/td>(.*?)<\/tr>/gs)];
  assert.equal(rows.length, v.players.length);
  assert.match(rows[0][1], /<span class="state">offline<\/span>$/);
  for (const r of rows) {
    assert.ok(!r[1].includes("<button"), "no button inside the name");
    assert.match(r[2], /<td class="acts"><button[^>]*data-action="rename"[^>]*>Rename<\/button><button[^>]*data-action="kick"/);
  }
  // Asking "Really kick?" takes Rename's place too, so the row stays as wide.
  const armed = renderControl(v, ui({ confirmKick: v.players[0].id }));
  const first = armed.match(/<td class="acts">(.*?)<\/td>/s)![1];
  assert.ok(first.includes("Really kick?") && !first.includes("Rename"));
  // Renaming: the box in the name's place, Save and Cancel where the buttons were.
  const ren = renderControl(v, ui({ renaming: v.players[0].id }));
  assert.match(ren, /<td class="name" colspan="4">[^]*?<input class="rename"[^]*?<\/td>[^]*?<td class="acts"><button[^>]*data-action="rename-save"/);
});

test("Copy link is a small button beside the room code", () => {
  assert.match(renderControl(view({}, "playing"), ui()), /<button type="button" class="small" data-hold="Copy link" data-copy-link>Copy link<\/button>/);
});
