// A made-up game for the playing-screen mockups, drawn with the game's own renderers.
import { renderPlayer } from "/app/render-player.js";
import { BOMB_CSS } from "/app/bomb.js";
import { arrowAngle, screenAngle } from "/app/circle-geometry.js";
import { avatarImg } from "/app/avatars.js";
export { avatarImg };

const P = (text, type = "contains") => ({ text, type });
const ROWS = [
  ["p1", "Kristian", 24, "necessary", P("ss")], ["p2", "Ingrid", 33, "weekly", P("wee", "starts")], ["p3", "Ola", 44, "physical", P("ph", "starts")],
  ["p4", "Jonas", 52, "little", P("ttl")], ["p5", "Emil", 20, "across", P("cro")], ["me", "Aisha", 11, "astonish", P("ton")],
  ["p7", "Mats", 36, "other", P("he")], ["p8", "Nora", 14, "victory", P("cto")], ["p9", "Thea", 6, null, null],
  ["p10", "Filip", 29, "arab", P("rab", "ends")], ["p11", "Ella", 41, "reason", P("rea", "starts")], ["p12", "Oskar", 51, "share", P("sha", "starts")],
  ["p13", "Maja", 13, "smart", P("sm", "starts")], ["p14", "Henrik", 7, "officer", P("fic")], ["p15", "Leah", 32, "remark", P("rem", "starts")],
];
export const ME_AVATAR = 11;
const LEFT = "bdfghijklmoptuvw".split("");
/** @param {{ out?: string[], me?: object, current?: string, typing?: string | null }} o */
export function gameView(o = {}) {
  const out = new Set(o.out ?? []);
  const players = ROWS.map(([id, nickname, avatar, word, prompt]) => ({
    id, nickname, avatar, lives: out.has(id) ? 0 : id === "p4" ? 2 : 3, alive: !out.has(id), connected: true, spectator: false,
    ...(word && !out.has(id) ? { lastWord: { word, prompt } } : {}),
  }));
  const current = o.current ?? "p9";
  return {
    code: "XAVU", phase: "playing", paused: false, locked: false, players, prompt: P("bu"),
    mode: { seats: players.map((p) => p.id), current, lastWord: null },
    ...(o.typing === null ? {} : { typing: o.typing ?? "attribu" }),
    me: { id: "me", nickname: "Aisha", avatar: ME_AVATAR, lives: 3, alive: true, score: 4, isOn: current === "me", bonusLeft: LEFT, canAnswerSilently: true, ...o.me },
  };
}
/** Draw the player screen as the game does now (twice: the second time the arrow knows the circle's shape). */
export function mount(view, ui = {}) {
  const style = document.createElement("style"); style.textContent = BOMB_CSS; document.head.append(style);
  const page = document.createElement("div"); page.className = "gamepage"; document.body.append(page);
  const draw = (aspect) => {
    const angle = arrowAngle(view), to = angle === null ? null : screenAngle(angle, aspect);
    page.innerHTML = renderPlayer(view, { countdownMs: 57000, status: "open", ringAspect: aspect, ...ui,
      bomb: { lit: true, arrow: to === null ? null : { from: to, to, elapsedMs: 5000 }, countdownMs: 57000, fuse: { totalMs: 60000, elapsedMs: 3000 }, explosion: null, tension: null } });
  };
  draw(1);
  const box = page.querySelector(".arena .circle")?.getBoundingClientRect();
  if (box && box.height > 0) draw(box.width / box.height);
  return page;
}
/** The bonus letters as small tiles: the ones you have used lit, the ones left quiet. */
export function letterRow(left) {
  const all = "abcdefghijklmnoprstuvwy".split(""), todo = new Set(left);
  return `<div class="m-letters"><span class="m-letters-k">Use every letter for an extra <span class="heart">❤</span></span><span class="m-letters-v">${
    all.map((l) => `<span class="${todo.has(l) ? "lt" : "lt got"}">${l.toUpperCase()}</span>`).join("")}</span></div>`;
}
