// The Wordfire logo, version 2 (polish batch 1, docs/polish/logo.md): the word "wordfire" in Rubik
// ExtraBold with the bomb's rope running under it (a dark edge with a tan core) into the game's own
// flame after the "e". One self-contained file, a pure function returning SVG markup (like bomb.js).
//
// Units are the logo's own: the font size is 100, the baseline is y = 0, the text starts at x = 0.
// The name's numbers are from section 4.3 of docs/superpowers/specs/2026-11-27-look-and-moments-design.md,
// measured in Chromium with public/fonts/rubik-latin-800-normal.woff2; the rope and the flame are from
// logo.md. They are only valid for this font file, this letter-spacing (-2) and this text.
// The flame is a copy of the bomb's two flame paths (bomb.js stays one swappable file; a test checks the
// copy). Its inner group has the flame's base at its origin, so the first screens can flicker it.
// Colours come only from the theme's named colours (themes.css). The page's Rubik is already loaded.

/** Where the rope starts under the "w"; the first screens start it at the big bomb's cap instead. */
export const LOGO_ROPE_LEAD = "M10 14.5";
const ROPE = "C150 17.8 330 18.3 438 16 C450 15.7 458 10.5 464 2.5";
const FLAME_OUT = "M0 3C-7 3-9-4-6-10C-4-14-1-16-1-24C4-19 9-13 8-5C7 0 4 3 0 3Z";
const FLAME_IN = "M0 2C-4 2-5-3-3-7C-2-10 0-11 0-15C3-11 5-7 4-3C4 0 2 2 0 2Z";

/**
 * The logo's marks without the <svg> round them: the rope, the name, the flame.
 * @param {string} [lead] the rope's path up to the point (10, 14.5) under the "w"
 * @returns {string}
 */
export function logoMarks(lead = LOGO_ROPE_LEAD) {
  const d = `${lead} ${ROPE}`;
  return `<path d="${d}" fill="none" stroke-width="15.5" stroke-linecap="round" style="stroke: var(--tile-ink)"/>
<path d="${d}" fill="none" stroke-width="8.2" stroke-linecap="round" style="stroke: var(--tile)"/>
<text x="0" y="0" font-family="Rubik, sans-serif" font-size="100" font-weight="800" letter-spacing="-2" style="fill: var(--names)">wordfire</text>
<g transform="translate(468 9) scale(3.25)"><g class="logo-flame"><path transform="translate(0 -3)" d="${FLAME_OUT}" stroke-width="1.5" stroke-linejoin="round" style="fill: var(--lives); stroke: var(--spark)"/><path transform="translate(0 -3)" d="${FLAME_IN}" style="fill: var(--spark)"/></g></g>`;
}

/**
 * @param {"large" | "small"} size which size class to put on the logo (style.css sizes it)
 * @returns {string}
 */
export function renderLogo(size) {
  return `<svg class="logo logo-${size}" viewBox="0 -76 498 94" role="img" aria-label="Wordfire">
${logoMarks()}
</svg>`;
}
