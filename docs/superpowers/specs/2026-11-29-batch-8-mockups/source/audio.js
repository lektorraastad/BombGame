// Sound for the whole-end mockup (option A), rendered offline with the game's own sounds (sound.js),
// plus a mockup of the one new sound: a soft fizz while the flame runs round the ring.
import { createSound } from "/app/sound.js";
import { TUNES } from "/mock/tunes.js";

/** Render the end of the game's sound; returns a WAV file as base64. */
export async function renderAudio(tune = null) {
  const { BOOM, OFFSET } = window.AT, s = (ms) => ms / 1000, SR = 44100;
  const off = new OfflineAudioContext(2, Math.ceil(SR * s(window.TOTAL)), SR);
  let now = 0;
  // The game's sounds play "now": a stand-in context whose clock we set before each one.
  const ctx = new Proxy(off, { get: (t, k) => (k === "currentTime" ? now : k === "state" ? "running" : typeof t[k] === "function" ? t[k].bind(t) : t[k]) });
  const sound = createSound(() => ctx);
  sound.unlock();
  const at = (ms, fn) => { now = s(ms); fn(); };

  // The last turn: tick-tock once a second, then the explosion and the lost heart's falling note.
  for (let ms = 0; ms < BOOM; ms += 1000) at(ms, () => sound.tick(false));
  at(BOOM, () => sound.explode());
  at(BOOM + 350, () => sound.fall());

  // The fizz: hissing, crackling noise while the flame burns round; it quietens as the flame slows.
  const T = window.T, start = OFFSET + T.t0, end = start + T.dur, len = Math.ceil(SR * s(end - start + 300));
  const buf = off.createBuffer(1, len, SR), d = buf.getChannelData(0);
  for (let i = 0, crackle = 0; i < len; i++) {
    if (Math.random() < 0.0009) crackle = 1;            // now and then a small crackle
    crackle *= 0.9993;
    d[i] = (Math.random() * 2 - 1) * (0.55 + 0.9 * crackle);
  }
  const src = off.createBufferSource(); src.buffer = buf;
  const band = off.createBiquadFilter(); band.type = "bandpass"; band.frequency.value = 4200; band.Q.value = 0.8;
  const g = off.createGain(), t0 = s(start), slow = s(start + T.dur * T.stops[1][0]), t1 = s(end);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.25);   // well under the chime, so it stays in the background
  g.gain.setValueAtTime(0.05, slow);
  g.gain.exponentialRampToValueAtTime(0.02, t1 - 0.05);  // quieter as the flame slows
  g.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.25); // and out with the flame
  src.connect(band).connect(g).connect(off.destination);
  src.start(t0);

  // A chime as third and second place arrive in the middle (their names pop in as tiles),
  // and the winner's tune on the burst.
  for (const n of [3, 2]) at(OFFSET + window.GO[n] + 880 + 120, () => sound.chime());
  if (tune) TUNES[tune](off, off.destination, { name: s(OFFSET + window.GO[1] + 880 + 120), step: 0.075, pop: s(OFFSET + window.POP) });
  else at(OFFSET + window.POP, () => sound.fanfare());

  const out = await off.startRendering();
  return wav(out);
}

/** 16-bit stereo WAV, as base64. @param {AudioBuffer} b */
function wav(b) {
  const n = b.length, ch = [b.getChannelData(0), b.getChannelData(1)], bytes = new DataView(new ArrayBuffer(44 + n * 4));
  const str = (o, t) => [...t].forEach((c, i) => bytes.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); bytes.setUint32(4, 36 + n * 4, true); str(8, "WAVEfmt "); bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true); bytes.setUint16(22, 2, true); bytes.setUint32(24, b.sampleRate, true);
  bytes.setUint32(28, b.sampleRate * 4, true); bytes.setUint16(32, 4, true); bytes.setUint16(34, 16, true);
  str(36, "data"); bytes.setUint32(40, n * 4, true);
  for (let i = 0, o = 44; i < n; i++) for (const c of ch) { bytes.setInt16(o, Math.max(-1, Math.min(1, c[i])) * 32767, true); o += 2; }
  let bin = ""; const u = new Uint8Array(bytes.buffer);
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(bin);
}
