// The whole end of the game on the big screen, in real time: the last turn and explosion, the 1.5 s
// hold, the fuse round the ring (big.js), the award cards for 10 s, then "Words we played".
window.WHOLE = true;
await import("/mock/big.js");
import { renderBomb } from "/app/bomb.js";
import { tiles } from "/app/tiles.js";
import { renderResults } from "/app/render-results.js";
import { MIXED, makeRing, seatsHtml, boomHtml } from "/mock/fuse.js";

const BOOM = 1800, HOLD = 1500, OFFSET = BOOM + HOLD;           // the results start 1.5 s after the explosion
const CARDS = OFFSET + window.CARDS, WALL = CARDS + 700 + 10000;  // 10 s from the cards to the wall
const DONE = WALL + 5000;

// Everything big.js made starts when the results start.
for (const a of document.getAnimations()) { const t = a.effect.getTiming(); a.effect.updateTiming({ delay: (Number(t.delay) || 0) + OFFSET }); }
const fade = (el, from, to, at, ms = 350) => el.animate([{ opacity: from }, { opacity: to }], { duration: ms, delay: at, fill: "both" });
fade(document.querySelector(".lift"), 0, 1, OFFSET);
fade(document.querySelector(".r-awards"), 0, 1, OFFSET, 1);

// The last turn: the circle as in the game, the bomb lit with the prompt, then the explosion.
const ring = makeRing({ W: 900, H: 520, n: MIXED.length, even: true });
const seats = seatsHtml(MIXED.map(([name, a]) => [name, a]), ring, () => "").replaceAll('class="seat dim"', 'class="seat"');
const lit = { lit: true, arrow: null, countdownMs: null, fuse: null, explosion: null, tension: null };
const prompt = `<span class="m-prompt">${tiles("ER")}</span>`;
const intro = document.createElement("div");
intro.className = "lift intro";
intro.innerHTML = `<div class="ring"><div class="glow"></div>${seats}<div class="mid"><div class="b-lit">${renderBomb(lit, prompt)}</div><div class="b-boom">${boomHtml(BOOM)}</div></div></div>`;
document.body.append(intro);
fade(intro.querySelector(".b-lit"), 1, 0, BOOM, 1);
fade(intro.querySelector(".b-boom"), 0, 1, BOOM, 1);
fade(intro, 1, 0, OFFSET);

// "Words we played", drawn by the game's own code.
const WORDS = ["after", "aircraft", "answer", "apple", "australian", "baker", "banana", "bedroom", "better", "brother", "butter", "cereal", "chair", "computer", "corner", "danger", "dinner", "doctor", "eraser", "father", "finger", "flower", "football", "garden", "germany", "hamburger", "helper", "here", "ice cream", "jumper", "ladder", "later", "letter", "lion", "mother", "never", "number", "order", "other", "paper", "pepper", "player", "rain", "river", "ruler", "seven", "sister", "slower", "soccer", "spider", "summer", "super", "teacher", "teeth", "tiger", "tower", "under", "water", "weather", "winter", "wonder", "yesterday"];
const view = { players: [], results: { step: "words", words: WORDS, awards: [{ kind: "longest", word: "australian", players: [] }, { kind: "rarest", word: "aircraft", players: [] }] } };
const wall = document.createElement("div");
wall.className = "projector wall-layer";
wall.innerHTML = renderResults(view, {});
wall.querySelector(".r-wall").style.fontSize = "2.9vh";
document.body.append(wall);
fade(wall, 0, 1, WALL, 500);

// A caption for Roy (not part of the design): the time and what is happening.
const clock = document.createElement("div");
clock.id = "clock";
document.body.append(clock);
const PHASES = [[0, "The last turn"], [BOOM, "The last explosion"], [OFFSET, "The fuse runs round the ring"], [OFFSET + window.END + 600, "The winner"], [CARDS, "Award cards (10 s)"], [WALL, "Words we played"]];
window.caption = (ms) => { const p = PHASES.filter(([t]) => t <= ms).pop()[1]; clock.textContent = `${(ms / 1000).toFixed(1)} s · ${p}`; };
window.caption(0);
window.TOTAL = DONE; window.AT = { BOOM, OFFSET, CARDS, WALL };
document.body.classList.add("ready");
