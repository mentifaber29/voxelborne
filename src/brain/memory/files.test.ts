// The lock shared files use (the queue, the board, the memory): a lock left by a process that is
// gone is taken at once, and an agent process waits only briefly for one that is held.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import { AGENT_LOCK_WAIT_MS, TaskAgent } from "../agent";
import { FakeLlmClient } from "../llm/fakeClient";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody } from "../testing/fakeBody";
import { LockBusyError, lockRefusal, lockWait, parseLock, renameIntoPlace, setLockWaitMs, withFileLock, writeAtomic } from "./files";
import { MemoryStore } from "./store";

const file = (): string => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mc-lock-test-")), "board.json");

afterEach(() => setLockWaitMs(5000));

test("a lock whose process is gone is taken at once, though it is younger than the stale age", () => {
  const target = file();
  // The pid of a process that has ended: as a `--add` killed while it held the lock. Node itself
  // rather than `true`, which Windows does not have (w0).
  const gone = spawnSync(process.execPath, ["-e", ""]).pid;
  fs.writeFileSync(`${target}.lock`, String(gone));
  const started = Date.now();
  const value = withFileLock(target, () => "written");
  assert.equal(value, "written");
  assert.ok(Date.now() - started < 500, `took ${Date.now() - started} ms; before, it waited 5 s and threw`);
  assert.equal(fs.existsSync(`${target}.lock`), false, "and let go after");
});

test("an agent process waits only briefly for a lock a live process holds, then gives LockBusyError", async () => {
  const target = file();
  // A live process: node waiting 10 s, not `sleep`, which Windows does not have (w0).
  const holder = spawn(process.execPath, ["-e", "setTimeout(() => {}, 10000)"]);
  try {
    fs.writeFileSync(`${target}.lock`, String(holder.pid));
    const root = path.dirname(target);
    // Making an agent sets this process's wait (its event loop runs physics and reflexes).
    new TaskAgent({ llm: new FakeLlmClient([]), body: fakeBody(), memory: MemoryStore.inMemory(), tasks: TaskStore.inMemory(), queue: TaskQueue.open(root, "w", "Bot") });
    assert.equal(lockWait(), AGENT_LOCK_WAIT_MS);
    const started = Date.now();
    assert.throws(() => withFileLock(target, () => "never"), LockBusyError);
    const waited = Date.now() - started;
    assert.ok(waited >= AGENT_LOCK_WAIT_MS - 20 && waited < AGENT_LOCK_WAIT_MS + 400, `waited ${waited} ms; before, 5 s`);
  } finally {
    holder.kill();
  }
});

// Jobs on the PC and in a container (docs/docker.md) share these files: each side numbers its
// processes on its own, so a pid of the other side says nothing here.

test("a lock names its machine, and code from before reads it as no pid at all", () => {
  const target = file();
  const held = withFileLock(target, () => fs.readFileSync(`${target}.lock`, "utf8"));
  assert.equal(held, `${process.pid} ${os.hostname()}`);
  assert.deepEqual(parseLock(held), { pid: process.pid, host: os.hostname() });
  // What the code before did with a lock's text: no number, so "not gone", and the lock stays until it is old.
  assert.ok(Number.isNaN(Number(held.trim())));
  // A lock that code wrote: a pid alone, of this machine as far as anyone can tell.
  assert.deepEqual(parseLock("4711\n"), { pid: 4711, host: null });
  for (const text of ["", "abc", "0", "-5 pc", "12.5"]) assert.equal(parseLock(text), null, JSON.stringify(text));
});

test("the lock of another machine's process is not taken for a dead one's, however dead its pid is here; once old, it goes", () => {
  const target = file();
  // A pid that no process of this machine has: here it is "gone", on its own machine it may be at work.
  const gone = spawnSync(process.execPath, ["-e", ""]).pid;
  const theirs = `${gone} another-machine`;
  fs.writeFileSync(`${target}.lock`, theirs);
  setLockWaitMs(150);
  const started = Date.now();
  assert.throws(() => withFileLock(target, () => "never"), LockBusyError);
  assert.ok(Date.now() - started >= 130, "the wait was cut short");
  assert.equal(fs.readFileSync(`${target}.lock`, "utf8"), theirs, "their lock was touched");
  // The same pid without a machine, as before: of this machine, gone, taken at once.
  fs.writeFileSync(`${target}.lock`, String(gone));
  assert.equal(withFileLock(target, () => "taken"), "taken");
  // A holder that never lets go (its machine went down) does not block for ever: an old lock goes.
  fs.writeFileSync(`${target}.lock`, theirs);
  const old = new Date(Date.now() - 11_000);
  fs.utimesSync(`${target}.lock`, old, old);
  assert.equal(withFileLock(target, () => "taken once old"), "taken once old");
  assert.equal(fs.existsSync(`${target}.lock`), false);
});

test("a file whose directory is missing is still an error, not a busy lock", () => {
  const target = path.join(path.dirname(file()), "no-such-directory", "board.json");
  setLockWaitMs(2000);
  const started = Date.now();
  assert.throws(() => withFileLock(target, () => "never"), (error: NodeJS.ErrnoException) => error.code === "ENOENT" && !(error instanceof LockBusyError));
  assert.ok(Date.now() - started < 500, "it waited as for a busy lock");
});

const refusal = (code: string): NodeJS.ErrnoException => Object.assign(new Error(`${code}: operation not permitted, rename`), { code });

test("a write waits a moment for a reader that holds the file on Windows, and gives up as before", () => {
  const target = file();
  const tmp = (): string => {
    const t = `${target}.tmp-${Math.random().toString(36).slice(2)}`;
    fs.writeFileSync(t, "new");
    return t;
  };
  // Held twice (a container reading it through Docker Desktop), then free.
  let calls = 0;
  renameIntoPlace(tmp(), target, (from, to) => {
    if (++calls <= 2) throw refusal("EPERM");
    fs.renameSync(from, to);
  }, "win32");
  assert.equal(calls, 3);
  assert.equal(fs.readFileSync(target, "utf8"), "new");
  // Held for good: the error it always was, after the wait, and no temporary file left lying.
  for (const code of ["EPERM", "EACCES", "EBUSY"]) {
    const t = tmp();
    const started = Date.now();
    assert.throws(() => renameIntoPlace(t, target, () => { throw refusal(code); }, "win32"), (error: NodeJS.ErrnoException) => error.code === code);
    const waited = Date.now() - started;
    assert.ok(waited >= 200 && waited < 1500, `${code}: waited ${waited} ms`);
    assert.equal(fs.existsSync(t), false, `${code}: the temporary file stayed`);
  }
  // Elsewhere a refused rename is a matter of rights, not of a moment; and another error is none of this.
  for (const [code, platform] of [["EPERM", "linux"], ["EACCES", "darwin"], ["ENOSPC", "win32"]] as const) {
    const t = tmp();
    let tries = 0;
    const started = Date.now();
    assert.throws(() => renameIntoPlace(t, target, () => { tries++; throw refusal(code); }, platform), (error: NodeJS.ErrnoException) => error.code === code);
    assert.equal(tries, 1, `${code} on ${platform}`);
    assert.ok(Date.now() - started < 150);
    assert.equal(fs.existsSync(t), false);
  }
});

test("an atomic write still replaces the file whole", () => {
  const target = file();
  writeAtomic(target, { n: 1 });
  writeAtomic(target, { n: 2, text: "x".repeat(5000) });
  assert.deepEqual(JSON.parse(fs.readFileSync(target, "utf8")), { n: 2, text: "x".repeat(5000) });
  assert.deepEqual(fs.readdirSync(path.dirname(target)), [path.basename(target)]);
});

test("a lock that is just being removed on the other side is busy, not an error; a missing directory and a matter of rights are errors", () => {
  const there = (): boolean => true;
  const missing = (): boolean => false;
  assert.equal(lockRefusal("EEXIST", missing, "linux"), "held");
  // In the box, while the PC lets go of its lock.
  assert.equal(lockRefusal("ENOENT", there, "linux"), "leaving");
  assert.equal(lockRefusal("ENOENT", missing, "linux"), "error");
  // On Windows, while the box lets go of its lock.
  for (const code of ["EPERM", "EACCES"]) {
    assert.equal(lockRefusal(code, there, "win32"), "leaving", code);
    assert.equal(lockRefusal(code, there, "linux"), "error", code);
    assert.equal(lockRefusal(code, there, "darwin"), "error", code);
  }
  for (const code of ["ENOSPC", "EROFS", "EISDIR", undefined]) assert.equal(lockRefusal(code, there, "win32"), "error", String(code));
});
