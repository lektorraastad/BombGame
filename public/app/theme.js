// Which colour theme a page shows. The colours themselves live in themes.css, one block per theme;
// the page sets <html data-theme="…"> from each view. A value the client doesn't know (an older
// server, a tampered message) falls back to Workshop and never reaches the page as it came.

/** A copy of the server's THEME_IDS (src/engine/settings.ts); a test checks they match. */
export const THEME_IDS = ["workshop", "enamel", "night-fuse"];

/**
 * @param {any} view any view from the server
 * @returns {string} one of THEME_IDS
 */
export function themeOf(view) {
  const theme = view?.theme;
  return typeof theme === "string" && THEME_IDS.includes(theme) ? theme : "workshop";
}

/** Each theme's stage colour, a copy of --stage in themes.css (a test checks they match), for the
 * browser's theme-color: a meta tag needs a real colour, not a CSS name. */
const STAGE = { workshop: "#182238", enamel: "#243244", "night-fuse": "#16202A" };

/**
 * The colour for <meta name="theme-color"> in this theme.
 * @param {string} theme a theme id (anything else gives Workshop's)
 * @returns {string}
 */
export function stageColour(theme) {
  return STAGE[/** @type {keyof typeof STAGE} */ (themeOf({ theme }))];
}
