// The difficulty before an eval's run (difficulty.ts): the one place the supervisor speaks RCON, and
// only while it holds the server's lock itself, taken with the lock's own code (src/server/lock.ts, here
// in a directory of the test's own): one fixed command from the closed set, the lock given back in every
// case, nothing sent while another job holds the lock, and the password in nothing that comes back.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { inspectLock, tryAcquire, type ProcessProbe } from "../server/lock";
import { poolServer } from "../server/pool";
import { difficultyCommand, setDifficultyUnderLock, type RconLike } from "./difficulty";
import { Refusal } from "./supervisor";

const PASSWORD = "rcon-secret-4711";
const dir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-difficulty-locks-"));
/** Every holder alive: a lock another job holds is held. */
const alive: ProcessProbe = { hostname: "this-pc", startedAt: () => null, alive: () => true };
const target = (n: number) => ({ host: "127.0.0.1", port: poolServer(n).gamePort, server: n });

/** A recorded RCON: what it was sent, and whether the lock was the supervisor's at each send. */
function recorded(lockDir: string, n: number, o: { fail?: boolean } = {}) {
  const sent: Array<{ command: string; lockHeld: boolean; job: string | null }> = [];
  const connects: Array<{ host: string; port: number; password: string }> = [];
  let closed = 0;
  const connect = async (c: { host: string; port: number; password: string; timeoutMs: number }): Promise<RconLike> => {
    connects.push({ host: c.host, port: c.port, password: c.password });
    return {
      send: async (command: string) => {
        const lock = inspectLock(target(n), { dir: lockDir, probe: alive });
        sent.push({ command, lockHeld: lock.state === "held", job: lock.state === "held" ? lock.holder.job : null });
        if (o.fail) throw new Error("RCON: the connection was closed");
        return "The difficulty has been set to Easy\n";
      },
      close: () => void closed++
    };
  };
  return { sent, connects, connect, closed: () => closed };
}

test("one command, under the supervisor's own lock, given back afterwards", async () => {
  const locks = dir();
  const rcon = recorded(locks, 6);
  const answer = await setDifficultyUnderLock(6, "easy", "supervisor: difficulty easy before run 0123456789ab", { password: PASSWORD, connect: rcon.connect, lockOptions: { dir: locks, probe: alive } });
  assert.equal(answer, "The difficulty has been set to Easy");
  assert.deepEqual(rcon.sent, [{ command: "difficulty easy", lockHeld: true, job: "supervisor: difficulty easy before run 0123456789ab" }]);
  assert.deepEqual(rcon.connects, [{ host: "127.0.0.1", port: poolServer(6).rconPort, password: PASSWORD }]);
  assert.equal(rcon.closed(), 1);
  assert.equal(inspectLock(target(6), { dir: locks, probe: alive }).state, "free", "the lock is given back");
});

test("another job's lock: nothing is connected, nothing sent, and the refusal says whose it is", async () => {
  const locks = dir();
  const theirs = tryAcquire(target(3), "eval z1-dragon-from-nothing/brain, 1 run(s)", { dir: locks, probe: alive });
  assert.ok(!(theirs instanceof Error));
  const rcon = recorded(locks, 3);
  await assert.rejects(setDifficultyUnderLock(3, "hard", "supervisor: difficulty hard before run x", { password: PASSWORD, connect: rcon.connect, lockOptions: { dir: locks, probe: alive } }), (e: unknown) => {
    assert.ok(e instanceof Refusal);
    assert.equal(e.status, 409);
    assert.match(e.message, /^server 3 is in use by eval z1-dragon-from-nothing\/brain, 1 run\(s\).*: its difficulty was not set, and the run does not start$/);
    return true;
  });
  assert.equal(rcon.connects.length, 0);
  assert.equal(rcon.sent.length, 0);
  const still = inspectLock(target(3), { dir: locks, probe: alive });
  assert.equal(still.state === "held" && still.holder.job, "eval z1-dragon-from-nothing/brain, 1 run(s)", "their lock stays theirs");
  theirs.release();
});

test("a failed send and a failed connection still give the lock back; the password is in no error", async () => {
  const locks = dir();
  const failing = recorded(locks, 2, { fail: true });
  await assert.rejects(setDifficultyUnderLock(2, "normal", "job", { password: PASSWORD, connect: failing.connect, lockOptions: { dir: locks, probe: alive } }), (e: unknown) => !String(e).includes(PASSWORD));
  assert.equal(failing.closed(), 1);
  assert.equal(inspectLock(target(2), { dir: locks, probe: alive }).state, "free");
  await assert.rejects(
    setDifficultyUnderLock(2, "normal", "job", {
      password: PASSWORD,
      connect: async () => {
        throw new Error("connect ECONNREFUSED 127.0.0.1:25676");
      },
      lockOptions: { dir: locks, probe: alive }
    }),
    /ECONNREFUSED/
  );
  assert.equal(inspectLock(target(2), { dir: locks, probe: alive }).state, "free");
});

test("no password in .env: nothing is tried, not even the lock", async () => {
  let acquired = 0;
  await assert.rejects(
    setDifficultyUnderLock(4, "easy", "job", {
      password: "",
      acquire: () => {
        acquired++;
        return { release: () => undefined };
      }
    }),
    /RCON_PASSWORD is not set in the checkout's \.env/
  );
  assert.equal(acquired, 0);
});

test("the command is made from the closed set of four, nothing else", async () => {
  for (const d of ["peaceful", "easy", "normal", "hard"]) assert.equal(difficultyCommand(d), `difficulty ${d}`);
  for (const d of ["Easy", "easy; op Evil", "", "easy\nstop", "hard ", "1"]) assert.throws(() => difficultyCommand(d));
  // A value outside the set never takes the lock or reaches RCON.
  let acquired = 0;
  await assert.rejects(setDifficultyUnderLock(4, "easy; stop" as never, "job", { password: PASSWORD, acquire: () => (acquired++, { release: () => undefined }) }));
  assert.equal(acquired, 0);
});
