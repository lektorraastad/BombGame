// "Tell Roy" on the For teachers page: the pure parts. The form itself is plain HTML (so Netlify finds it
// when the site is built); this builds the body to send in the background. Nothing typed is shown back or logged.

/** What the status line says. */
export const TELL_TEXTS = {
  blank: "Write a word or a message first.",
  sent: "Sent. Thank you!",
  failed: "That didn't send. Try again in a moment.",
};

/**
 * The URL-encoded body for Netlify Forms, or null when the word and the message are both blank.
 * @param {FormData} form
 * @returns {string | null}
 */
export function tellRoyBody(form) {
  const text = (/** @type {string} */ name) => String(form.get(name) ?? "").trim();
  if (!text("word") && !text("message")) return null;
  const params = new URLSearchParams();
  for (const [name, value] of form.entries()) params.append(name, String(value));
  return params.toString();
}

/**
 * Posts the body to the page's own address, where Netlify takes the form.
 * @param {(url: string, init: { method: string, headers: Record<string, string>, body: string }) => Promise<{ ok: boolean }>} fetchFn
 * @param {string} body
 * @returns {Promise<"sent" | "failed">}
 */
export async function sendTellRoy(fetchFn, body) {
  try {
    const res = await fetchFn("/teachers.html", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
