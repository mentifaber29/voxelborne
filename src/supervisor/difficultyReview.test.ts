// ctl3's review on the difficulty's step (difficulty.ts): point 6, the lock under MC_HOST as every other
// look takes it; point 4, the lock given back for sure when another program holds its file open at that
// moment (Windows: a real file held open without sharing by a second process); point 11, the server's
// answer checked. Every lock in a directory of the test's own; no RCON (a recorded client).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { serverLock } from "../server/dockerPool";
import { inspectLock, tryAcquire, type ProcessProbe } from "../server/lock";
import { confirmsDifficulty, lockFileOf, lockTargetOf, releaseFully, setDifficultyUnderLock, type RconLike } from "./difficulty";
import { Refusal } from "./supervisor";

const PASSWORD = "rcon-secret-4711";
const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-difficulty-review-"));
const alive: ProcessProbe = { hostname: os.hostname(), startedAt: () => null, alive: () => true };
const answering = (answer: string, sent: string[] = []) => async (): Promise<RconLike> => ({ send: async (c: string) => (sent.push(c), answer), close: () => undefined });

test("review 6: with MC_HOST set, the difficulty's lock is the one the supervisor's look and the eval's own lock read; a job's lock there sends nothing", async () => {
  const locks = tmp();
  const env = { MC_HOST: "localhost", MC_LOCK_DIR: locks };
  const n = 6;
  // The eval's own lock (its host is MC_HOST) holds server 6.
  const job = tryAcquire({ host: "localhost", port: lockTargetOf(n, env).port, server: n }, "eval z1-dragon-from-nothing/brain, 1 run(s)", { dir: locks, probe: alive });
  assert.ok(!(job instanceof Error));
  assert.equal(serverLock(n, env).state, "held", "the supervisor's own look");
  assert.equal(lockFileOf(n, env), job.file, "one file for all of them");
  const sent: string[] = [];
  await assert.rejects(setDifficultyUnderLock(n, "peaceful", "supervisor: difficulty peaceful before run 0123456789ab", { password: PASSWORD, env, lockOptions: { probe: alive }, connect: answering("The difficulty has been set to Peaceful", sent) }), /server 6 is in use by eval z1-dragon-from-nothing/);
  assert.deepEqual(sent, [], "no RCON while the job holds the lock");
  job.release();
  // Free: taken under MC_HOST's file and given back.
  assert.equal(await setDifficultyUnderLock(n, "peaceful", "supervisor: difficulty peaceful before run 0123456789ab", { password: PASSWORD, env, lockOptions: { probe: alive }, connect: answering("The difficulty has been set to Peaceful", sent) }), "The difficulty has been set to Peaceful");
  assert.equal(serverLock(n, env).state, "free");
});

test("review 11: only an answer that says the difficulty is d counts; 'Unknown command' fails the step, the lock given back", async () => {
  assert.ok(confirmsDifficulty("The difficulty has been set to Easy", "easy"));
  assert.ok(confirmsDifficulty("The difficulty did not change; it is already set to easy", "easy"));
  for (const wrong of ["Unknown or incomplete command, see below for error", "", "The difficulty has been set to Hard", "set to easygoing"]) assert.equal(confirmsDifficulty(wrong, "easy"), false, wrong);
  const locks = tmp();
  await assert.rejects(setDifficultyUnderLock(2, "easy", "supervisor: difficulty easy before run 0123456789ab", { password: PASSWORD, env: { MC_LOCK_DIR: locks }, lockOptions: { probe: alive }, connect: answering("Unknown or incomplete command") }), (e: unknown) => {
    assert.ok(e instanceof Refusal);
    assert.match(e.message, /^server 2 did not confirm the difficulty easy \(it answered: Unknown or incomplete command\): the run does not start$/);
    return true;
  });
  assert.equal(inspectLock(lockTargetOf(2, { MC_LOCK_DIR: locks }), { dir: locks, probe: alive }).state, "free");
});

test("review 4: a lock whose file cannot be removed at once is tried again; a release() that throws changes nothing of that", async () => {
  const locks = tmp();
  const file = path.join(locks, "server-x.lock");
  fs.writeFileSync(file, JSON.stringify({ token: "ours" }));
  const lock = {
    file,
    holder: { token: "ours" },
    release: () => {
      throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
    }
  };
  assert.equal(await releaseFully(lock, 500), true, "removed by the retry");
  assert.equal(fs.existsSync(file), false);
  // Another's file in its place now: left as it is.
  fs.writeFileSync(file, JSON.stringify({ token: "another job's" }));
  assert.equal(await releaseFully({ ...lock, release: () => undefined }, 200), true);
  assert.equal(fs.existsSync(file), true, "another's lock is never removed");
});

/** Holds `file` open without sharing for `ms` in a PowerShell of its own, as a scanner or a backup would. */
function holdOpen(file: string, ms: number): Promise<void> {
  const helper = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", `$f=[System.IO.File]::Open('${file}','Open','Read','None'); Start-Sleep -Milliseconds ${ms}; $f.Close()`], { stdio: "ignore", windowsHide: true });
  return new Promise((resolve) => helper.once("exit", () => resolve()));
}

async function untilHeldOpen(file: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    try {
      fs.readFileSync(file);
    } catch {
      return;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail("the file was never held open");
}

test("review 4, on Windows: a file held open at the release is removed once it is free; held longer, the step fails, says so, and the lock goes in the background", { skip: process.platform !== "win32", timeout: 40_000 }, async () => {
  const locks = tmp();
  const env = { MC_LOCK_DIR: locks };
  const n = 4;
  const file = lockFileOf(n, env);
  let held: Promise<void> = Promise.resolve();
  const connect = (ms: number) => async (): Promise<RconLike> => ({
    send: async () => {
      held = holdOpen(file, ms);
      await untilHeldOpen(file);
      return "The difficulty has been set to Easy";
    },
    close: () => undefined
  });
  // Held 1.5 s: the release is tried again within its 3 s and the step goes through.
  assert.equal(await setDifficultyUnderLock(n, "easy", "supervisor: difficulty easy before run 0123456789ab", { password: PASSWORD, env, connect: connect(1500) }), "The difficulty has been set to Easy");
  await held;
  assert.equal(fs.existsSync(file), false, "given back");
  // Held 5 s: the step fails and says why; the lock is removed in the background once the file is free.
  await assert.rejects(setDifficultyUnderLock(n, "easy", "supervisor: difficulty easy before run aaaaaaaaaaaa", { password: PASSWORD, env, connect: connect(5000), releaseMs: 1000 }), /lock could not be given back after its difficulty was set .* tried again in the background, and Running can clear it/);
  await held;
  for (let i = 0; i < 40 && fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 250));
  assert.equal(fs.existsSync(file), false, "removed by the background retry");
  // And the next start's step is not refused by a lock of this supervisor's that stayed behind.
  assert.equal(await setDifficultyUnderLock(n, "easy", "supervisor: difficulty easy before run bbbbbbbbbbbb", { password: PASSWORD, env, connect: answering("The difficulty did not change; it is already set to easy") }), "The difficulty did not change; it is already set to easy");
});
