// "Check your school network" on the For teachers page: turns the three quick checks of /check/
// into one plain sentence. No DOM here, so it can be tested.

/** @typedef {import("../check/check-client.js").StepResult} StepResult */

/** What to tell the teacher when a step fails, in the order the steps are looked at. */
const FAILED = /** @type {const} */ ([
  ["http", "The page loads, but the game server can't be reached from this network. Ask your school's IT to allow wordfire.netlify.app."],
  ["ws-open", "Live connections are blocked on this network. Ask your school's IT to allow WebSockets for wordfire.netlify.app."],
  ["round-trip", "Messages don't get through reliably on this network. Tell Roy with the form at the bottom of this page."],
]);

/**
 * @param {StepResult[]} results
 * @returns {{ ok: boolean, text: string }}
 */
export function checkVerdict(results) {
  for (const [step, text] of FAILED) {
    if (!results.find((r) => r.step === step)?.ok) return { ok: false, text };
  }
  // The page loading is the fourth check.
  return { ok: true, text: "This network can run Wordfire. 4 of 4 checks passed." };
}
