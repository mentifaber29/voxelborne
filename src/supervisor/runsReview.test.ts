// ctl2's review, the points outside runs.ts and runDescription.ts: the values hidden in what a run
// shows (point 3), a supervisor's own id (point 6), and that the supervisor reads its own checkout's
// .env whatever directory it was started in (point 9).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { redact, secretValuesFrom, supervisorId } from "./config";

test("review 3: the hidden values are the checkout's .env as the file says it and the process's, every provider's key variable of any name, and the token", () => {
  const file = { OPENAI_API_KEY: "key-of-the-env-file-123", DEEP_AUTH: "auth-of-a-custom-provider-456", BRAIN_MODEL: "gpt-6-luna" };
  const shell = { OPENAI_API_KEY: "stale-key-of-the-shell-000", PATH: "/usr/bin" };
  const secrets = secretValuesFrom([file, shell], "t".repeat(64), ["DEEP_AUTH", "OPENAI_API_KEY"]);
  for (const value of ["key-of-the-env-file-123", "stale-key-of-the-shell-000", "auth-of-a-custom-provider-456", "t".repeat(64)]) assert.ok(secrets.includes(value), value);
  assert.ok(!secrets.includes("gpt-6-luna") && !secrets.includes("/usr/bin"));
  assert.equal(redact("401: bad key key-of-the-env-file-123 (auth-of-a-custom-provider-456)", secrets), "401: bad key [hidden] ([hidden])");
  // Longest first: a key that holds another is hidden whole.
  const nested = secretValuesFrom([{ A_KEY: "abcd", B_KEY: "abcdefgh" }], null);
  assert.equal(redact("abcdefgh", nested), "[hidden]");
});

test("review 6: a supervisor's own id is kept in its directory, the same at each start, another directory's another", () => {
  const a = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-id-"));
  const b = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-id-"));
  const first = supervisorId(a);
  assert.match(first, /^[0-9a-f]{12}$/);
  assert.equal(supervisorId(a), first);
  assert.notEqual(supervisorId(b), first);
  fs.writeFileSync(path.join(a, "supervisor-id"), "not an id");
  assert.match(supervisorId(a), /^[0-9a-f]{12}$/, "a file that holds no id gets a new one");
  for (const dir of [a, b]) fs.rmSync(dir, { recursive: true, force: true });
});

test("review 9: the supervisor reads its own checkout's .env, not the one of the directory it was started in", () => {
  const cli = fs.readFileSync(path.join(__dirname, "cli.ts"), "utf8");
  const imports = cli.split(/\r?\n/).filter((l) => /^import\b/.test(l));
  assert.equal(imports[0], 'import "./ownCheckout";', "the first import, before src/brain/config.ts is loaded");
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-cwd-"));
  fs.writeFileSync(path.join(cwd, ".env"), "REVIEW_FROM_THE_WRONG_DIRECTORY=yes\n");
  const tsx = path.dirname(require.resolve("tsx/package.json"));
  const run = (first: string[]): string =>
    execFileSync(
      process.execPath,
      ["--require", path.join(tsx, "dist", "preflight.cjs"), "--import", pathToFileURL(path.join(tsx, "dist", "loader.mjs")).href, "-e", `${first.map((m) => `require(${JSON.stringify(m)});`).join(" ")} require(${JSON.stringify(path.join(__dirname, "..", "brain", "config.ts"))}); process.stdout.write(String(process.env.REVIEW_FROM_THE_WRONG_DIRECTORY) + " " + process.cwd());`],
      { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "" }, timeout: 60000, windowsHide: true }
    ).trim();
  // Without it, src/brain/config.ts reads the working directory's .env: the test bites.
  assert.match(run([]), /^yes /);
  const [value, where] = run([path.join(__dirname, "ownCheckout.ts")]).split(" ");
  assert.equal(value, "undefined");
  assert.equal(path.resolve(where).toLowerCase(), path.resolve(__dirname, "..", "..").toLowerCase());
  fs.rmSync(cwd, { recursive: true, force: true });
});
