// The host passcode check and the limit on how often it may be tried.
import { createHash, createHmac, scryptSync, timingSafeEqual } from "node:crypto";

/** Constant time: both sides are hashed first, so the buffers always have equal length. */
export function passcodeMatches(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

/** A remembered host computer stops being trusted after a year. */
export const HOST_KEY_MAX_AGE_MS = 365 * 24 * 3600 * 1000;
/** A key may be a little "from the future" because two servers' clocks differ. */
const HOST_KEY_SKEW_MS = 60_000;

let cachedSecret: { passcode: string; secret: Buffer } | null = null;

/** The secret comes from the passcode through scrypt, so a key read from a browser can't cheaply be used to guess the passcode. Changing the passcode ends every key. */
function hostKeySecret(passcode: string): Buffer {
  if (cachedSecret?.passcode !== passcode) cachedSecret = { passcode, secret: scryptSync(passcode, "wordfire host key", 32) };
  return cachedSecret.secret;
}

function hostKeyMac(passcode: string, text: string): string {
  const secret = hostKeySecret(passcode);
  return createHmac("sha256", secret).update(text, "utf8").digest("base64url");
}

/** A stateless key the browser can send instead of the passcode: v1.<issued, base 36>.<random>.<mac>. */
export function makeHostKey(passcode: string, now: number, random: Buffer): string {
  const text = `v1.${now.toString(36)}.${random.toString("base64url")}`;
  return `${text}.${hostKeyMac(passcode, text)}`;
}

export function hostKeyValid(key: string, passcode: string, now: number): boolean {
  const parts = key.split(".");
  if (parts.length !== 4 || parts[0] !== "v1" || !/^[0-9a-z]+$/.test(parts[1])) return false;
  const issued = parseInt(parts[1], 36);
  if (!Number.isFinite(issued) || issued > now + HOST_KEY_SKEW_MS || now - issued > HOST_KEY_MAX_AGE_MS) return false;
  const given = Buffer.from(parts[3], "utf8");
  const expected = Buffer.from(hostKeyMac(passcode, parts.slice(0, 3).join(".")), "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The host link's secret must be at least this long, or the link is off. */
export const LINK_SECRET_MIN = 16;

export function linkSecretUsable(secret: string | undefined): secret is string {
  return typeof secret === "string" && secret.length >= LINK_SECRET_MIN;
}

let cachedLinkSecret: { linkSecret: string; secret: Buffer } | null = null;

/** Like the host key's secret, but from HOST_LINK_SECRET with its own salt: changing it ends teacher keys only. */
function teacherKeySecret(linkSecret: string): Buffer {
  if (cachedLinkSecret?.linkSecret !== linkSecret) cachedLinkSecret = { linkSecret, secret: scryptSync(linkSecret, "wordfire teacher key", 32) };
  return cachedLinkSecret.secret;
}

function teacherKeyMac(linkSecret: string, text: string): string {
  return createHmac("sha256", teacherKeySecret(linkSecret)).update(text, "utf8").digest("base64url");
}

/** A stateless key for a colleague's computer: t1.<issued, base 36>.<random>.<mac>. */
export function makeTeacherKey(secret: string, now: number, random: Buffer): string {
  const text = `t1.${now.toString(36)}.${random.toString("base64url")}`;
  return `${text}.${teacherKeyMac(secret, text)}`;
}

export function teacherKeyValid(key: string, secret: string, now: number): boolean {
  const parts = key.split(".");
  if (parts.length !== 4 || parts[0] !== "t1" || !/^[0-9a-z]+$/.test(parts[1])) return false;
  const issued = parseInt(parts[1], 36);
  if (!Number.isFinite(issued) || issued > now + HOST_KEY_SKEW_MS || now - issued > HOST_KEY_MAX_AGE_MS) return false;
  const given = Buffer.from(parts[3], "utf8");
  const expected = Buffer.from(teacherKeyMac(secret, parts.slice(0, 3).join(".")), "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const WINDOW_MS = 60_000;
const MAX_PER_KEY = 5;
const MAX_IN_ALL = 30;

/**
 * Counts wrong passcode attempts only: at most 5 per key (connection) and 30 across the server in any one minute.
 * Check blocked() before an attempt, call fail() after a wrong one, and forget() when the connection closes.
 */
export class AttemptLimiter {
  private readonly failures = new Map<string, number[]>();
  private all: number[] = [];

  blocked(key: string, now: number): boolean {
    this.prune(now);
    return this.all.length >= MAX_IN_ALL || (this.failures.get(key)?.length ?? 0) >= MAX_PER_KEY;
  }

  fail(key: string, now: number): void {
    this.prune(now);
    this.all.push(now);
    const times = this.failures.get(key) ?? [];
    times.push(now);
    this.failures.set(key, times);
  }

  forget(key: string): void {
    this.failures.delete(key);
  }

  private prune(now: number): void {
    const recent = (t: number) => now - t < WINDOW_MS;
    this.all = this.all.filter(recent);
    for (const [k, times] of this.failures) {
      const kept = times.filter(recent);
      if (kept.length === 0) this.failures.delete(k);
      else this.failures.set(k, kept);
    }
  }
}
