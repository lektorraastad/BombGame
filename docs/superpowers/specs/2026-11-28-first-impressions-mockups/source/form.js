// The join form, shared by both mockups. filled: the code and name typed in.
export function form(filled) {
  const code = filled ? ["X", "A", "V", "U"] : [];
  const slots = [0, 1, 2, 3].map((i) =>
    code[i] ? `<div class="m-slot full">${code[i]}</div>` : `<div class="m-slot ${i === code.length ? "active" : "empty"}"></div>`).join("");
  const name = filled ? `Aisha<span class="caret"></span>` : `<span class="ph">Type your name</span>`;
  return `<div class="m-label"><span>Room code</span><small>It's on the big screen</small></div>
<div class="m-code">${slots}</div>
<div class="m-label"><span>Your name</span></div>
<div class="m-plate">${name}</div>
<button class="m-join" type="button">Join the game</button>`;
}
export const filled = new URLSearchParams(location.search).has("filled");
