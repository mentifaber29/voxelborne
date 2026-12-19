// What the review of ctl1 found in the supervisor, each held by a test that failed before its fix:
// the memory check with starts under way, the lock read again before an action, a lock's place
// holding something else, a secret across a cut, a stack line, and the load of the looks.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { COMPOSE_FILE, type DockerRun } from "../server/dockerPool";
import { FakeDocker, type FakeContainer } from "../server/fakeDocker";
import { inspectLock, lockPath, type LockHolder, type LockStatus } from "../server/lock";
import { MAX_SERVERS } from "../server/pool";
import { secretValues } from "./config";
import { Refusal, Supervisor } from "./supervisor";

const COMPOSE = fs.readFileSync(COMPOSE_FILE, "utf8");
const PASSWORD = "rcon-secret-4711";
const TOKEN = "b".repeat(64);
const HOLDER: LockHolder = { pid: 1, hostname: "pc", processStartedAt: 0, lockedAt: "2026-11-25T03:00:00.000Z", job: "eval z1", cwd: "/app", server: 3, address: "127.0.0.1:25567", token: "t" };
const fabricEnv = (): string[] => [`RCON_PASSWORD=${PASSWORD}`, "TYPE=FABRIC", "MODRINTH_PROJECTS=fabric-api:0.141.6+1.21.11", "SEED=mcagent-eval", "DIFFICULTY=easy"];

function setup(containers: FakeContainer[], o: { memTotal?: number; lock?: (n: number) => LockStatus; env?: Record<string, string>; docker?: (fake: FakeDocker) => DockerRun } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-review-"));
  const docker = new FakeDocker(containers);
  if (o.memTotal) docker.memTotal = o.memTotal;
  const env: Record<string, string> = { RCON_PASSWORD: PASSWORD, MC_EULA: "TRUE", MC_SEED: "mcagent-eval", ...o.env };
  const sup = new Supervisor({
    docker: o.docker ? o.docker(docker) : docker.run,
    env,
    root,
    dir: path.join(root, "supervisor"),
    composeText: COMPOSE,
    secrets: secretValues(env, TOKEN),
    // The real lock files only where a test names their directory (MC_LOCK_DIR), never the PC's own.
    ...(o.lock ? { lock: o.lock } : env.MC_LOCK_DIR ? {} : { lock: (): LockStatus => ({ state: "free" }) }),
    worldExists: () => true,
    stateCacheMs: 0
  });
  return { sup, docker, root };
}

const ups = (docker: FakeDocker): string[] => docker.changes().filter((c) => c.args.includes("up")).map((c) => c.args[4]);

test("2: a start taken but not yet running counts in the memory check, at once and one after the other", async () => {
  // 12 GiB fits two servers (9.1 GiB with pool1's 3.8 GiB each), not three (12.9). One runs already.
  const together = setup([{ n: 1, running: true, dataDir: null, env: fabricEnv() }], { memTotal: 12 * 1024 ** 3 });
  let release = (): void => undefined;
  together.docker.hold = new Promise<void>((resolve) => (release = resolve));
  const results = await Promise.allSettled([together.sup.start(2), together.sup.start(3)]);
  assert.deepEqual(results.map((r) => r.status), ["fulfilled", "rejected"]);
  assert.match(String((results[1] as PromiseRejectedResult).reason.message), /3 servers need about 12\.9 GiB/);
  release();
  await together.sup.idle();
  assert.deepEqual(ups(together.docker), ["voxelborne-server-2"]);

  const after = setup([{ n: 1, running: true, dataDir: null, env: fabricEnv() }], { memTotal: 12 * 1024 ** 3 });
  after.docker.hold = new Promise<void>((resolve) => (release = resolve));
  await after.sup.start(2);
  await assert.rejects(after.sup.start(3), (e: unknown) => e instanceof Refusal && e.status === 409);
  // A stop under way frees nothing yet, and counts as nothing either.
  release();
  await after.sup.idle();
});

test("2: apply checks the memory for a server that does not run, and not for one that does", async () => {
  const { sup, docker } = setup(
    [
      { n: 1, running: true, dataDir: null, env: fabricEnv() },
      { n: 2, running: true, dataDir: null, env: fabricEnv() },
      { n: 3, running: false, dataDir: null, env: fabricEnv() }
    ],
    { memTotal: 12 * 1024 ** 3 }
  );
  await assert.rejects(sup.apply(3, false), (e: unknown) => e instanceof Refusal && /3 servers need about 12\.9 GiB/.test(e.message));
  assert.deepEqual(docker.changes(), []);
  await sup.apply(2, false);
  await sup.idle();
  assert.deepEqual(ups(docker), ["voxelborne-server-2"]);
});

test("3: apply reads the lock again after Docker's answers; a job that took it meanwhile keeps its server", async () => {
  let looks = 0;
  const lock = (): LockStatus => (++looks === 1 ? { state: "free" } : { state: "held", holder: HOLDER });
  const { sup, docker } = setup([{ n: 3, running: true, health: "healthy", dataDir: "/w/server-data-3", env: fabricEnv() }], { lock });
  await assert.rejects(sup.apply(3, false), (e: unknown) => e instanceof Refusal && e.status === 409 && /not remade, in use by eval z1/.test(e.message));
  await sup.idle();
  assert.deepEqual(docker.changes(), []);
  assert.ok(looks >= 2);
});

test("3: start looks again right before compose: a server that came up meanwhile is not made again", async () => {
  const { sup, docker } = setup([]);
  let ps = 0;
  docker.beforeCall = (args) => {
    // servers:up started it between the request's look and the start.
    if (args[0] === "ps" && ++ps === 2) docker.containers.set(4, { n: 4, running: true, health: "healthy", dataDir: null, env: fabricEnv() });
  };
  await sup.start(4);
  await sup.idle();
  assert.deepEqual(docker.changes(), []);
  assert.match((await sup.state()).servers[3].last?.message ?? "", /came up meanwhile and is left as it is/);
});

test("4: a directory or a huge file in a lock's place: the state answers, that lock is unreadable, a stop needs force", async () => {
  const { root } = setup([]);
  const locks = path.join(root, "locks");
  fs.mkdirSync(locks);
  fs.mkdirSync(lockPath({ host: "127.0.0.1", port: 25569 }, locks));
  fs.writeFileSync(lockPath({ host: "127.0.0.1", port: 25570 }, locks), "x".repeat(64 * 1024));
  const env = { MC_LOCK_DIR: locks };
  // The lock's own reader: a directory or a large file reads as unreadable, not as an error, and is not read whole.
  assert.deepEqual(inspectLock({ host: "127.0.0.1", port: 25569, server: 5 }, { dir: locks }), { state: "dead", holder: null, reason: "the lock file is unreadable" });
  assert.deepEqual(inspectLock({ host: "127.0.0.1", port: 25570, server: 6 }, { dir: locks }), { state: "dead", holder: null, reason: "the lock file is unreadable" });

  // A lock that throws when read (what the reader cannot turn into a state) is said per server.
  const containers = [5, 6].map((n) => ({ n, running: true, dataDir: null, env: fabricEnv() }));
  const broken = setup(containers, { env, lock: (n) => (n === 5 ? (() => { throw Object.assign(new Error("EISDIR"), { code: "EISDIR" }); })() : { state: "free" }) });
  const view = await broken.sup.state();
  assert.equal(view.servers[4].lock.state, "unreadable");
  assert.equal(view.servers[5].lock.state, "free");
  await assert.rejects(broken.sup.stop(5, false), (e: unknown) => e instanceof Refusal && e.status === 409 && /cannot be read/.test(e.message));
  await broken.sup.stop(5, true);
  await broken.sup.idle();
  assert.deepEqual(broken.docker.changes().map((c) => c.args[4]), ["voxelborne-server-5"]);

  // The real reader on that directory: the whole state answers.
  const real = setup(containers, { env });
  const all = await real.sup.state();
  assert.equal(all.servers.length, MAX_SERVERS);
});

test("4: a lock's job and directory are bounded and carry no secret", async () => {
  const long = { ...HOLDER, job: `${"j".repeat(5000)}${PASSWORD}`, cwd: "c".repeat(5000) };
  const { sup } = setup([], { lock: (n) => (n === 2 ? { state: "held", holder: long } : { state: "free" }) });
  const lock = (await sup.state()).servers[1].lock;
  assert.ok((lock.job ?? "").length <= 201 && (lock.cwd ?? "").length <= 201);
  assert.ok(lock.text.length < 600);
  const withSecret = setup([], { lock: (n) => (n === 2 ? { state: "held", holder: { ...HOLDER, job: `eval ${PASSWORD}` } } : { state: "free" }) });
  assert.ok(!JSON.stringify(await withSecret.sup.state()).includes(PASSWORD));
});

test("5: hidden first, then cut: a secret across the cut of a log line or a failure never comes back in part", async () => {
  const line = `${"x".repeat(990)}${PASSWORD} tail`;
  const { sup, docker } = setup([{ n: 1, running: true, dataDir: null, env: fabricEnv(), log: line }]);
  const view = await sup.logs(1, 1);
  assert.ok(!view.lines[0].includes(PASSWORD.slice(0, 6)), view.lines[0].slice(980));
  docker.failures.push({ prefix: ["compose"], message: `${"y".repeat(795)}${PASSWORD}\n    at Object.<anonymous> (C:\\Users\\x\\y.js:1:1)\n    at node:internal/main:1:1` });
  await sup.apply(1, false);
  await sup.idle();
  const last = (await sup.state()).servers[0].last;
  assert.equal(last?.ok, false);
  assert.ok(!last?.message.includes(PASSWORD.slice(0, 6)), "no part of the password");
  assert.ok(!/\bat Object\.<anonymous>|node:internal/.test(last?.message ?? ""), "no line of a stack");
});

test("9: requests while a look runs share it, however long it takes; a finished look is reused for a moment after its end", async () => {
  const fake = new FakeDocker([{ n: 1, running: true, dataDir: null, env: fabricEnv() }]);
  // A look that takes longer than the moment a look is reused (3 to 4 s against 1.5 s on the PC).
  const docker: DockerRun = async (args, options) => {
    if (args[0] === "info") await new Promise((resolve) => setTimeout(resolve, 120));
    return fake.run(args, options);
  };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-review-"));
  const sup = new Supervisor({ docker, env: {}, root, dir: path.join(root, "s"), composeText: COMPOSE, secrets: [], lock: () => ({ state: "free" }), worldExists: () => true, stateCacheMs: 60 });
  const first = sup.state();
  await new Promise((resolve) => setTimeout(resolve, 80));
  const second = sup.state();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a, b, "one look for both");
  await sup.state();
  assert.equal(fake.calls.filter((c) => c.args[0] === "info").length, 1, "the look that just ended was reused");
});

test("9: the out-of-memory check reads a bounded log, at most three at once, and looks again from the same place after a failed read", async () => {
  const containers = [1, 2, 3, 4, 5, 6].map((n) => ({ n, running: true, dataDir: null, env: fabricEnv(), startedAt: "2026-11-25T01:00:00Z" }));
  let active = 0;
  let most = 0;
  let failLogs = true;
  const fake = new FakeDocker(containers);
  const docker: DockerRun = async (args, options) => {
    if (args[0] !== "logs") return fake.run(args, options);
    active++;
    most = Math.max(most, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    if (failLogs) throw new Error("docker logs failed");
    return fake.run(args, options);
  };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-review-"));
  const sup = new Supervisor({ docker, env: {}, root, dir: path.join(root, "s"), composeText: COMPOSE, secrets: [], lock: () => ({ state: "free" }), worldExists: () => true, stateCacheMs: 0 });
  await sup.state();
  assert.ok(most <= 3, `${most} logs at once`);
  failLogs = false;
  (fake.containers.get(2) as FakeContainer).log = "[01:30:00] [Server thread/ERROR]: x\njava.lang.OutOfMemoryError: Java heap space";
  const view = await sup.state();
  const logs = fake.calls.filter((c) => c.args[0] === "logs");
  assert.ok(logs.every((c) => c.args.includes("--tail") && c.args[c.args.indexOf("--since") + 1] === "2026-11-25T01:00:00Z"), "the second look starts where the failed one did");
  assert.equal(view.servers[1].outOfMemorySince, "01:30:00");
});
