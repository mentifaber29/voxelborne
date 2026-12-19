// Where the supervisor keeps its token and settings, and how the token is written, read and compared.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DEFAULT_SUPERVISOR_PORT, dirRefused, errorLine, newToken, readToken, redact, removeToken, secretValues, supervisorDir, supervisorPort, tokenFile, tokenMatches, writeToken } from "./config";

test("the port is 8780 unless SUPERVISOR_PORT names another; anything else is refused", () => {
  assert.equal(supervisorPort({}), DEFAULT_SUPERVISOR_PORT);
  assert.equal(supervisorPort({ SUPERVISOR_PORT: "9000" }), 9000);
  for (const raw of ["0", "65536", "80a", "-1", "8780 8781"]) assert.throws(() => supervisorPort({ SUPERVISOR_PORT: raw }), /SUPERVISOR_PORT/, raw);
});

test("its directory lies outside what the box shares with every agent's container", () => {
  const home = os.homedir();
  const locks = path.join(home, ".cache", "voxelborne", "locks");
  assert.equal(supervisorDir({}), path.join(home, ".cache", "voxelborne-supervisor"));
  assert.equal(dirRefused(supervisorDir({}), {}, locks), null);
  assert.match(dirRefused(path.join(home, ".cache", "voxelborne", "supervisor"), {}, locks) ?? "", /outside/);
  assert.match(dirRefused(path.join(home, ".cache"), {}, locks) ?? "", /outside/, "nor around it");
  assert.match(dirRefused("/shared/sup", { BOX_CACHE_DIR: "/shared" }, locks) ?? "", /outside/);
  assert.match(dirRefused("/locks/x", {}, "/locks") ?? "", /outside/);
  assert.equal(tokenFile({ SUPERVISOR_DIR: "/s" }), path.resolve("/s", "token"));
  // ctl1b: SUPERVISOR_TOKEN_FILE is gone; the admin token is always in the supervisor's own directory.
  assert.equal(tokenFile({ SUPERVISOR_TOKEN_FILE: "/run/supervisor/token", SUPERVISOR_DIR: "/s" }), path.resolve("/s", "token"));
});

test("a token is 64 hex digits, written whole, read back only in that form, and removed only if it is still ours", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-token-"));
  const file = path.join(dir, "sub", "token");
  const token = newToken();
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.notEqual(newToken(), token);
  assert.equal(readToken(file), null);
  writeToken(file, token);
  assert.equal(readToken(file), token);
  fs.writeFileSync(file, "not a token\r\nAuthorization: x");
  assert.equal(readToken(file), null, "a header can never be built from a file that holds something else");
  writeToken(file, token);
  removeToken(file, newToken());
  assert.equal(readToken(file), token, "another supervisor's token is left alone");
  removeToken(file, token);
  assert.equal(fs.existsSync(file), false);
  assert.equal(tokenMatches(token, token), true);
  assert.equal(tokenMatches(token.slice(1), token), false);
  assert.equal(tokenMatches(null, token), false);
});

test("the values an answer must never carry: .env's keys and passwords, and the token", () => {
  const secrets = secretValues({ RCON_PASSWORD: "rcon-pass", OPENAI_API_KEY: "sk-123456", MC_SEED: "mcagent-eval", SHORT_KEY: "abc", EMPTY_TOKEN: "" }, "f".repeat(64));
  assert.deepEqual(secrets.sort(), ["f".repeat(64), "rcon-pass", "sk-123456"].sort());
  assert.equal(redact("pass rcon-pass and sk-123456, seed mcagent-eval", secrets), "pass [hidden] and [hidden], seed mcagent-eval");
});

test("review 7: every directory the box mounts into an agent's container is refused, also through a link", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-dirs-"));
  const repo = path.join(base, "agent");
  const main = path.join(base, "main");
  const locks = path.join(base, "cache", "locks");
  const env = { BOX_CACHE_DIR: path.join(base, "cache") };
  for (const dir of [path.join(repo, "memory", "s"), path.join(repo, "runs", "s"), path.join(repo, "structures", "s"), path.join(main, "memory", "s"), path.join(base, "cache", "s")]) {
    assert.match(dirRefused(dir, env, locks, [repo, main]) ?? "", /outside/, dir);
  }
  assert.match(dirRefused(path.join(base, "own-memory", "s"), { ...env, BRAIN_MEMORY_DIR: path.join(base, "own-memory") }, locks, [repo]) ?? "", /outside/);
  assert.match(dirRefused(path.join(base, "ledger", "s"), { ...env, EVAL_LEDGER_DIR: path.join(base, "ledger") }, locks, [repo]) ?? "", /outside/);
  assert.match(dirRefused(path.join(base, "st", "s"), { ...env, BUILD_STRUCTURES_DIR: path.join(base, "st") }, locks, [repo]) ?? "", /outside/);
  assert.equal(dirRefused(path.join(base, "supervisor"), env, locks, [repo, main]), null);
  // A link to the cache is the cache.
  fs.mkdirSync(path.join(base, "cache"), { recursive: true });
  const link = path.join(base, "looks-elsewhere");
  fs.symlinkSync(path.join(base, "cache"), link, "junction");
  assert.match(dirRefused(path.join(link, "sup"), env, locks, [repo]) ?? "", /outside/);
});

test("review 5: an error line hides the secrets before it is cut, and leaves the stack's lines out", () => {
  const secret = "rcon-secret-4711";
  const text = `boom ${"y".repeat(795)}${secret}\n    at Object.<anonymous> (C:\\x\\y.js:1:1)\n    at node:internal/main:1:1`;
  const line = errorLine(text, [secret]);
  assert.ok(!line.includes(secret.slice(0, 5)), line.slice(-40));
  assert.ok(!/\bat\s/.test(line));
  assert.ok(line.length <= 801);
});
