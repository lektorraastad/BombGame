// The shared host link: /host#<secret>. The secret is read once, the address bar is cleaned first,
// and the computer keeps only the key the server answers with. The secret itself is never stored,
// logged or shown: it lives only inside claimLink's closure.
import { readHostKey, saveHostKey } from "./host-memory.js";

const MIN_SECRET = 16;
const MAX_SECRET = 200;

/**
 * The secret in a location hash ("#...", URL-decoded and trimmed), or null when there is none or
 * it is shorter than 16 or longer than 200 characters.
 * @param {string} hash
 * @returns {string | null}
 */
export function linkSecretFrom(hash) {
  if (typeof hash !== "string" || !hash.startsWith("#")) return null;
  let text = hash.slice(1);
  try {
    text = decodeURIComponent(text);
  } catch {
    /* not valid escapes: use the text as it is */
  }
  text = text.trim();
  return text.length < MIN_SECRET || text.length > MAX_SECRET ? null : text;
}

/** @param {string | null} key @returns {"passcode" | "teacher" | null} */
export function keyKind(key) {
  if (typeof key !== "string") return null;
  if (key.startsWith("v1.")) return "passcode";
  if (key.startsWith("t1.")) return "teacher";
  return null;
}

/** A computer that already holds a passcode key keeps it (it opens more); otherwise the new key. @param {string | null} existing @param {string} linked */
export function keyToKeep(existing, linked) {
  return keyKind(existing) === "passcode" ? /** @type {string} */ (existing) : linked;
}

/**
 * Reads the link from the address, cleans the address bar first, then asks the server for a
 * teacher key and stores it (see keyToKeep).
 * "none": no usable secret. "linked": a key is stored. "wrong": the server refused the secret
 * (wrong, or too many wrong tries). "off": the server has no host link.
 * @param {{ hash: string, replaceUrl: (url: string) => void, path: string,
 *   store: import("./host-memory.js").Store,
 *   connect: (hello: object, onMessage: (m: any) => void) => { close(): void } }} opts
 * @returns {Promise<"linked" | "none" | "wrong" | "off">}
 */
export async function claimLink({ hash, replaceUrl, path, store, connect }) {
  if (typeof hash !== "string" || !hash.startsWith("#")) return "none";
  const secret = linkSecretFrom(hash);
  replaceUrl(path); // before anything else: the secret leaves the address bar
  if (secret === null) return "none";
  return new Promise((resolve) => {
    /** @type {{ close(): void } | null} */ let c = null;
    let done = false;
    /** @param {any} m */
    const onMessage = (m) => {
      if (done || !m) return;
      if (m.t === "linked" && typeof m.hostKey === "string" && m.hostKey) {
        done = true;
        saveHostKey(store, keyToKeep(readHostKey(store), m.hostKey));
        c?.close();
        resolve("linked");
      } else if (m.t === "error") {
        done = true;
        c?.close();
        resolve(m.reason === "no-host-link" ? "off" : "wrong");
      }
    };
    c = connect({ t: "link", secret }, onMessage);
    if (done) c.close();
  });
}
