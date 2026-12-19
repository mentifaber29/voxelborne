import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ServerBusyError, ServerLock, holderState, inspectLock, isAgentJob, lockPath, parseEtime, seatBeside, systemProbe, threadGroupOf, tryAcquire, type LockHolder, type ProcessProbe } from "./lock";

const target = { host: "127.0.0.1", port: 25566, server: 2 };

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mc-lock-test-"));
}

/** A machine with these processes running, started at these times. */
function probe(running: Record<number, number>, hostname = "this-host"): ProcessProbe {
  return {
    alive: (pid) => pid in running,
    startedAt: (pid) => running[pid] ?? null,
    hostname
  };
}

function holder(extra: Partial<LockHolder> = {}): LockHolder {
  return {
    pid: 100,
    hostname: "this-host",
    processStartedAt: 1_000_000,
    lockedAt: "2026-11-14T12:00:00.000Z",
    job: "eval g1-end-crystals/brain, 2 run(s)",
    cwd: "/checkout",
    server: 2,
    address: "127.0.0.1:25566",
    token: "t-100",
    ...extra
  };
}

test("ps elapsed times", () => {
  assert.equal(parseEtime("00:07"), 7);
  assert.equal(parseEtime("  12:05\n"), 725);
  assert.equal(parseEtime("01:02:03"), 3723);
  assert.equal(parseEtime("35-17:15:40"), 35 * 86400 + 17 * 3600 + 15 * 60 + 40);
  assert.equal(parseEtime(""), null);
});

test("a holder is dead when its pid is gone or now belongs to a process started at another time", () => {
  assert.deepEqual(holderState(holder(), probe({ 100: 1_000_000 })), { state: "held" });
  assert.deepEqual(holderState(holder(), probe({ 100: 1_002_000 })), { state: "held" }, "ps reports whole seconds");
  assert.equal(holderState(holder(), probe({})).state, "dead");
  const reused = holderState(holder(), probe({ 100: 9_000_000 }));
  assert.equal(reused.state, "dead");
  assert.match(reused.state === "dead" ? reused.reason : "", /another process/);
  // From another machine (a shared home directory): cannot be checked, counts as held.
  assert.deepEqual(holderState(holder({ hostname: "other-host" }), probe({})), { state: "held" });
});

test("boxlock1: a Linux thread's id is no process, so a lock whose pid is a thread's now is dead", () => {
  // /proc/<id>/status of a thread of Node's in the box (id 21 of process 20), and of the process itself.
  const status = (tgid: number, pid: number): string => `Name:\tnode\nUmask:\t0022\nState:\tS (sleeping)\nTgid:\t${tgid}\nNgid:\t0\nPid:\t${pid}\nPPid:\t7\n`;
  assert.equal(threadGroupOf(status(20, 21)), 20);
  assert.equal(threadGroupOf(status(20, 20)), 20);
  assert.equal(threadGroupOf("Name:\tnode\n"), null);
  // This process is one, on every system (where there is no /proc the check is left out).
  assert.equal(systemProbe.alive(process.pid), true);
});

test("ct44: a machine renamed by its network still knows its own locks, by the machine's id", () => {
  // town3-s7: the Mac was `MacBook-Air.local` when the agent took the lock and
  // `5e6f7a8b-....router.lan` at the next start; the agent's process was gone.
  const renamed: ProcessProbe = { ...probe({}, "5e6f7a8b.router.lan"), machine: "0a1b2c3d" };
  assert.equal(holderState(holder({ hostname: "MacBook-Air.local", machine: "0a1b2c3d" }), renamed).state, "dead");
  assert.deepEqual(holderState(holder({ hostname: "MacBook-Air.local", machine: "0a1b2c3d" }), { ...renamed, alive: () => true, startedAt: () => 1_000_000 }), { state: "held" });
  // Another machine, whatever it is called: never looked into.
  assert.deepEqual(holderState(holder({ hostname: "5e6f7a8b.router.lan", machine: "another" }), renamed), { state: "held" });
  // A lock written before the id was, and a container's (the box has a hostname and no id): by the name.
  assert.deepEqual(holderState(holder({ hostname: "MacBook-Air.local" }), renamed), { state: "held" });
  assert.equal(holderState(holder({ hostname: "5e6f7a8b.router.lan" }), renamed).state, "dead");
  assert.deepEqual(holderState(holder({ hostname: "voxelborne-box" }), renamed), { state: "held" });

  const dir = tempDir();
  const before: ProcessProbe = { ...probe({ 100: 1_000_000 }, "MacBook-Air.local"), machine: "0a1b2c3d" };
  ServerLock.acquire(target, "npm run agent (MrBob)", { dir, probe: before, pid: 100, processStartedAt: 1_000_000 });
  const written = JSON.parse(fs.readFileSync(lockPath(target, dir), "utf8")) as LockHolder;
  assert.equal(written.machine, "0a1b2c3d");
  assert.equal(written.hostname, "MacBook-Air.local");
  const after: ProcessProbe = { ...probe({ 200: 2_000_000 }, "5e6f7a8b.router.lan"), machine: "0a1b2c3d" };
  const next = ServerLock.acquire(target, "npm run agent (MrBob)", { dir, probe: after, pid: 200, processStartedAt: 2_000_000 });
  assert.match(next.takeoverNote() ?? "", /process 100 is gone/);
  next.release();
});

test("the lock is refused while its holder runs, with a message that names the holder", () => {
  const dir = tempDir();
  const machine = probe({ 100: 1_000_000, 200: 2_000_000 });
  const first = ServerLock.acquire(target, "eval g1-end-crystals/brain, 2 run(s)", { dir, probe: machine, pid: 100, processStartedAt: 1_000_000 });
  assert.equal(first.takeoverNote(), null);
  const second = tryAcquire(target, "npm run test:body", { dir, probe: machine, pid: 200, processStartedAt: 2_000_000 });
  assert.ok(second instanceof ServerBusyError);
  assert.match(second.message, /^server 2 \(127\.0\.0\.1:25566\) is in use by eval g1-end-crystals\/brain, 2 run\(s\) \(pid 100 in /);
  assert.match(second.message, /MC_SERVER=<n>/);
  // Another server's lock is a lock of its own.
  const other = ServerLock.acquire({ ...target, port: 25567, server: 3 }, "npm run test:body", { dir, probe: machine, pid: 200, processStartedAt: 2_000_000 });
  first.release();
  assert.equal(inspectLock(target, { dir, probe: machine }).state, "free");
  const third = ServerLock.acquire(target, "npm run test:body", { dir, probe: machine, pid: 200, processStartedAt: 2_000_000 });
  third.release();
  third.release();
  other.release();
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("a dead holder's lock is taken over, and the note says from whom", () => {
  const dir = tempDir();
  fs.writeFileSync(lockPath(target, dir), JSON.stringify(holder()));
  assert.equal(inspectLock(target, { dir, probe: probe({ 300: 3_000_000 }) }).state, "dead");
  const lock = ServerLock.acquire(target, "npm run test:shards", { dir, probe: probe({ 300: 3_000_000 }), pid: 300, processStartedAt: 3_000_000 });
  assert.match(lock.takeoverNote() ?? "", /took over server 2 \(127\.0\.0\.1:25566\)'s lock from eval g1-end-crystals\/brain, 2 run\(s\) \(pid 100 .*process 100 is gone/);
  const now = inspectLock(target, { dir, probe: probe({ 300: 3_000_000 }) });
  assert.equal(now.state === "held" ? now.holder.pid : null, 300);
  lock.release();
  // An unreadable lock file (a job killed while writing it) is taken over too.
  fs.writeFileSync(lockPath(target, dir), "{");
  const again = ServerLock.acquire(target, "npm run test:shards", { dir, probe: probe({ 300: 3_000_000 }), pid: 300, processStartedAt: 3_000_000 });
  assert.match(again.takeoverNote() ?? "", /unreadable/);
  again.release();
});

test("release leaves a lock alone that another job took over in the meantime", () => {
  const dir = tempDir();
  const lock = ServerLock.acquire(target, "eval", { dir, probe: probe({ 100: 1_000_000 }), pid: 100, processStartedAt: 1_000_000 });
  fs.writeFileSync(lockPath(target, dir), JSON.stringify(holder({ pid: 400, token: "someone-else" })));
  lock.release();
  assert.ok(fs.existsSync(lockPath(target, dir)));
});

test("ct3: an agent process sits beside the agent that holds the server, never beside an eval, and takes the lock when the holder is gone", async () => {
  const dir = tempDir();
  const up = { 100: 1_000_000, 200: 2_000_000 } as Record<number, number>;
  const machine = probe(up);
  // Nobody there: it takes the lock as any agent does.
  const alone = seatBeside(target, "npm run agent (Emma)", { dir, probe: machine, pid: 200, processStartedAt: 2_000_000 });
  assert.equal(alone.beside, null);
  assert.equal(inspectLock(target, { dir, probe: machine }).state, "held");
  alone.release();
  assert.equal(inspectLock(target, { dir, probe: machine }).state, "free");

  // The first site manager holds the server: the second runs beside it, with no lock file of its own.
  const first = ServerLock.acquire(target, "npm run agent (MrBob)", { dir, probe: machine, pid: 100, processStartedAt: 1_000_000 });
  assert.equal(isAgentJob(first.holder), true);
  const second = seatBeside(target, "npm run agent (Emma)", { dir, probe: machine, pid: 200, processStartedAt: 2_000_000, everyMs: 10 });
  assert.equal(second.beside?.pid, 100);
  assert.match(second.takeoverNote() ?? "", /^runs beside npm run agent \(MrBob\) \(pid 100 .*\) on server 2 \(127\.0\.0\.1:25566\)$/);
  const held = inspectLock(target, { dir, probe: machine });
  assert.equal(held.state === "held" ? held.holder.pid : null, 100, "the holder's lock is untouched");
  // The holder ends: the one beside it takes the lock, so the server stays an agents' server.
  first.release();
  for (let i = 0; i < 100 && second.beside !== null; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(second.beside, null);
  const now = inspectLock(target, { dir, probe: machine });
  assert.equal(now.state === "held" ? now.holder.pid : null, 200);
  second.release();
  assert.equal(inspectLock(target, { dir, probe: machine }).state, "free");

  // An eval or a test run owns its world: no agent sits beside it.
  const evalRun = ServerLock.acquire(target, "eval z1-dragon-from-nothing/brain, 1 run(s)", { dir, probe: machine, pid: 100, processStartedAt: 1_000_000 });
  assert.throws(() => seatBeside(target, "npm run agent (Emma)", { dir, probe: machine, pid: 200, processStartedAt: 2_000_000 }), ServerBusyError);
  evalRun.release();
});
