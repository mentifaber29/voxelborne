// Round pool1 (2026-11-29): the pool past 9 servers. Each place of the supervisor that took a server's
// number by a literal 1 to 9 (a check, or a single digit in a pattern) takes the pool's numbers now:
// servers 10 to 16 pass, 17 and a written-out "012" do not.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkLine } from "./activity";
import { checkArgs, countLine, programJob } from "./programs";
import { SUPERVISOR_JOB } from "./rconLock";
import { serverNumber } from "./settings";
import { Refusal, RESET_JOB } from "./supervisor";
import type { ActivityLine, CheckProgress } from "./types";

test("pool1: the supervisor's own lock jobs are known on servers 10 to 16, never on 17", () => {
  for (const n of [1, 9, 10, 12, 16]) {
    assert.ok(RESET_JOB.test(`supervisor: reset world of server ${n}`), `reset ${n}`);
    assert.ok(SUPERVISOR_JOB.test(`supervisor: reset world of server ${n}`), `reset ${n} is the supervisor's`);
    assert.ok(SUPERVISOR_JOB.test(programJob("admin", n)), `admin ${n}`);
    assert.ok(SUPERVISOR_JOB.test(programJob("world-api", n)), `world API ${n}`);
    assert.ok(SUPERVISOR_JOB.test(`supervisor: recording on server ${n}`), `recording ${n}`);
    assert.ok(SUPERVISOR_JOB.test(`supervisor: replay status of server ${n}`), `replay ${n}`);
  }
  for (const raw of ["0", "17", "012", "1x", "99"]) {
    assert.equal(RESET_JOB.test(`supervisor: reset world of server ${raw}`), false, raw);
    assert.equal(SUPERVISOR_JOB.test(`supervisor: world API on server ${raw}`), false, raw);
  }
  // The rest of the pattern as before.
  assert.ok(SUPERVISOR_JOB.test("supervisor: difficulty easy before run 0123456789ab"));
  assert.equal(SUPERVISOR_JOB.test("eval z1/brain on server 12"), false);
});

test("pool1: a server's number 10 to 16 passes the routes', the programs' and the activity's checks", () => {
  assert.equal(serverNumber("12"), 12);
  assert.equal(serverNumber("17"), null);
  assert.deepEqual(checkArgs("test-shards", { servers: [16, 1, 12] }), { servers: [1, 12, 16] });
  assert.throws(() => checkArgs("test-shards", { servers: [1, 17] }), (e: unknown) => e instanceof Refusal && e.status === 422 && /1 to 16/.test(e.message));
  assert.throws(() => checkArgs("test-shards", { servers: Array.from({ length: 17 }, (_, i) => i + 1) }), (e: unknown) => e instanceof Refusal && /a list of 1 to 16/.test(e.message));
  assert.equal(checkArgs("admin", { server: 12 }).server, 12);
  const line: ActivityLine = { at: "2026-11-29T04:00:00.000Z", by: "browser-1", action: "server-start", server: 12, run: null, preset: null, presetId: null, previous: null, replaced: false, browser: null, kind: null, outcome: "ok", status: 202, forced: false, via: null, count: 1, exit: null, program: null };
  assert.deepEqual(checkLine(line), line);
  assert.equal(checkLine({ ...line, server: 17 }), null);
});

test("pool1: test:shards' line of a file on server 12 is counted", () => {
  const p: CheckProgress = { passed: 0, failed: 0, files: 0, broken: 0, logDir: null, summary: false };
  countLine("shards", "[server 12] src/body/a.itest.ts: 4 passed, 1 failed in 1m02s", p);
  countLine("shards", "[server 16] src/body/b.itest.ts: no result (exit code 1) in 5s", p);
  countLine("shards", "[server 17] src/body/c.itest.ts: 9 passed, 0 failed in 1m", p);
  assert.deepEqual([p.files, p.passed, p.failed], [2, 4, 1], "17 is no pool server's line");
});
