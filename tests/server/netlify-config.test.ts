import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const toml = readFileSync(new URL("../../netlify.toml", import.meta.url), "utf8");
/** The `command = "..."` line in a [section], or null. */
function commandIn(section: string): string | null {
  const start = toml.indexOf(`[${section}]\n`);
  if (start < 0) return null;
  const rest = toml.slice(start + section.length + 3);
  const body = rest.slice(0, rest.search(/\n\[/) >= 0 ? rest.search(/\n\[/) : undefined);
  return body.match(/^\s*command\s*=\s*"([^"]*)"/m)?.[1] ?? null;
}

test("the live site never has the bot page: the production build removes public/bots", () => {
  const prod = commandIn("context.production");
  assert.ok(prod, "netlify.toml has a [context.production] command");
  assert.match(prod, /npm run build:words/);
  assert.match(prod, /rm -rf public\/bots\b/);
});

test("deploy previews keep the bot page", () => {
  const build = commandIn("build");
  assert.equal(build, "npm run build:words");
});

test("only the production build writes the live marker, after build:words", () => {
  const prod = commandIn("context.production")!;
  assert.ok(prod.indexOf("npm run build:words") < prod.indexOf("echo live > data/generated/counting-live.txt"));
  assert.ok(prod.endsWith("echo live > data/generated/counting-live.txt"));
  assert.doesNotMatch(commandIn("build")!, /counting-live/);
});

test("the marker is git-ignored and never committed", () => {
  const ignore = readFileSync(new URL("../../.gitignore", import.meta.url), "utf8").split("\n");
  assert.ok(ignore.includes("data/generated/counting-live.txt"));
  const tracked = execFileSync("git", ["ls-files", "data/generated"], { cwd: new URL("../..", import.meta.url) }).toString();
  assert.doesNotMatch(tracked, /counting-live/);
});

test("/teachers is served from teachers.html", () => {
  assert.match(toml, /\[\[redirects\]\]\s+from = "\/teachers"\s+to = "\/teachers\.html"\s+status = 200/);
});
