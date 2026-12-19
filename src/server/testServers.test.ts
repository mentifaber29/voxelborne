// fw1: the servers a job makes for itself (testServers.ts): the slots and their ports, the guard of the
// server tests, and a claim against a Docker that a test stands in for.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { DockerRun } from "./dockerPool";
import { BASE_GAME_PORT, BASE_RCON_PORT, MAX_SERVERS, SERVER_MEMORY_BYTES, DOCKER_HEADROOM_BYTES, TEST_SEED, poolServer, serverForGamePort } from "./pool";
import {
  MAX_TEST_SERVERS,
  NoTestServerError,
  claimTestServer,
  deleteTestData,
  isServerTestProcess,
  leftovers,
  oneMoreFits,
  randomSeed,
  testComposeEnv,
  testDataDir,
  testServer,
  testServerForGamePort,
  testSlots,
  TEST_SLOT_LABEL,
  adoptTestServer,
  clearAbandoned,
  type AbandonedServer
} from "./testServers";
import { RELEASED, wasReleased } from "./testServerGuard";

interface FakeState {
  memTotal: number;
  /** Containers by name. */
  containers: Map<string, { running: boolean; healthy: boolean; seed: string }>;
  /** Servers of the pool that are up beside the test servers. */
  poolUp: number;
  calls: string[][];
  fail?: string;
  /** fw3: containers that play on a test server (runs in the box): id to slot. */
  runs?: Map<string, number>;
  /** fw3: a `docker compose up` that goes on after its job died: the container comes back this often after a down. */
  comesBack?: number;
}

function fake(state: FakeState): DockerRun {
  return async (args, options = {}) => {
    state.calls.push([...args]);
    if (state.fail) throw new Error(state.fail);
    if (args[0] === "info") return { stdout: `${state.memTotal}\n`, stderr: "" };
    if (args[0] === "ps" && args.includes("--filter") && args[args.indexOf("--filter") + 1].startsWith(`label=${TEST_SLOT_LABEL}=`)) {
      const slot = Number(args[args.indexOf("--filter") + 1].split("=")[2]);
      return { stdout: [...(state.runs ?? new Map<string, number>()).entries()].filter(([, t]) => t === slot).map(([id]) => `${id}\n`).join(""), stderr: "" };
    }
    if (args[0] === "rm") {
      for (const id of args.slice(2)) state.runs?.delete(id);
      return { stdout: "", stderr: "" };
    }
    if (args[0] === "ps") {
      const up = [...state.containers.entries()].filter(([, c]) => c.running).map(([name]) => name);
      return { stdout: [...up, ...Array.from({ length: state.poolUp }, (_, i) => poolServer(i + 1).container)].map((n) => `${n}\n`).join(""), stderr: "" };
    }
    if (args[0] === "inspect") {
      const c = state.containers.get(args[1]);
      if (!c) throw new Error(`no such container ${args[1]}`);
      return { stdout: JSON.stringify([{ State: { Running: c.running, Health: { Status: c.healthy ? "healthy" : "starting" } }, Config: { Env: [`SEED=${c.seed}`, "RCON_PASSWORD=x"] } }]), stderr: "" };
    }
    if (args[0] === "compose") {
      const project = args[args.indexOf("-p") + 1];
      const name = `${project}-mc-1`;
      if (args.includes("down")) {
        if ((state.comesBack ?? 0) > 0) state.comesBack = (state.comesBack as number) - 1;
        else state.containers.delete(name);
      } else if (args.includes("up")) {
        const env = options.env ?? {};
        state.containers.set(name, { running: true, healthy: true, seed: env.MC_SEED ?? "" });
        // The server writes its world into the data directory it was given.
        fs.mkdirSync(path.join(env.MC_DATA_DIR as string, "world"), { recursive: true });
        fs.writeFileSync(path.join(env.MC_DATA_DIR as string, "world", "level.dat"), "level");
      }
      return { stdout: "", stderr: "" };
    }
    throw new Error(`unexpected docker ${args.join(" ")}`);
  };
}

function scratch(): { root: string; locks: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fw1-servers-"));
  return { root, locks: path.join(root, "locks") };
}

const FOUR = 4 * SERVER_MEMORY_BYTES + DOCKER_HEADROOM_BYTES;

test("fw1: a test server's ports and names are its own: clear of every pool server's", () => {
  const pool = new Set<number>();
  for (let n = 1; n <= MAX_SERVERS; n++) {
    pool.add(poolServer(n).gamePort);
    pool.add(poolServer(n).rconPort);
  }
  assert.equal(testSlots().length, MAX_TEST_SERVERS);
  const seen = new Set<number>();
  for (const t of testSlots()) {
    const s = testServer(t);
    for (const port of [s.gamePort, s.rconPort]) {
      assert.ok(!pool.has(port), `port ${port} is a pool server's`);
      assert.ok(!seen.has(port), `port ${port} twice`);
      seen.add(port);
      // The town's relay (BUILD_RCON_PORT of the owner's runs) and the dashboards.
      assert.ok(port !== 25981 && (port < 8766 || port > 8780));
    }
    assert.equal(serverForGamePort(s.gamePort), null, "not a pool server's game port");
    assert.equal(testServerForGamePort(s.gamePort), t);
    assert.equal(s.project, `voxelborne-test-${t}`);
    assert.equal(s.container, `voxelborne-test-${t}-mc-1`);
    assert.equal(s.dataDir, `server-data-test-${t}`);
  }
  assert.equal(testServerForGamePort(BASE_GAME_PORT), null);
  assert.equal(testServerForGamePort(BASE_RCON_PORT), null);
  assert.throws(() => testServer(0));
  assert.throws(() => testServer(MAX_TEST_SERVERS + 1));
});

test("fw1: the tests' seed is the code's, whatever MC_SEED says: a test server's compose environment carries the seed it was claimed with", () => {
  assert.equal(TEST_SEED, "mcagent-eval");
  const env = testComposeEnv({ MC_SEED: "the-owners-own", MC_DIFFICULTY: "peaceful", MC_PORT: "25565", RCON_PASSWORD: "p" }, testServer(2), "/x/server-data-test-2", { seed: TEST_SEED, difficulty: "easy" });
  assert.equal(env.MC_SEED, TEST_SEED);
  assert.equal(env.MC_DIFFICULTY, "easy");
  assert.equal(env.MC_PORT, "25802");
  assert.equal(env.RCON_PORT, "25902");
  assert.equal(env.MC_DATA_DIR, "/x/server-data-test-2");
  assert.equal(env.RCON_PASSWORD, "p");
});

test("fw1: a whole run's seed is a 64-bit number as the game draws one, another each time", () => {
  assert.equal(randomSeed(Buffer.from("0000000000000001", "hex")), "1");
  assert.equal(randomSeed(Buffer.from("ffffffffffffffff", "hex")), "-1");
  assert.equal(randomSeed(Buffer.from("7fffffffffffffff", "hex")), "9223372036854775807");
  assert.match(randomSeed(), /^-?\d+$/);
  assert.notEqual(randomSeed(), randomSeed());
});

test("fw1: a server test's process is told apart by its file", () => {
  assert.equal(isServerTestProcess(["node", "/abs/src/body/water6m.itest.ts"]), true);
  // The runners name test files and are none themselves.
  assert.equal(isServerTestProcess(["node", "src/server/testBody.ts", "src/body/body.itest.ts"]), false);
  assert.equal(isServerTestProcess(["node", "tools/coordinator/lockrun.ts", "2", "x", "--", "npx", "tsx", "--test", "src/body/body.itest.ts"]), false);
  assert.equal(isServerTestProcess(["node"]), false);
  assert.equal(isServerTestProcess(["node", "cli.mjs", "--test", "src/server/pool.test.ts"]), false);
  assert.equal(isServerTestProcess(["node", "src/eval/cli.ts", "-s", "t1-wooden-pickaxe"]), false);
  assert.equal(isServerTestProcess(["node", "src/brain/town/town.series.ts"]), false);
});

test("fw1: one more server fits by the pool's rule", () => {
  assert.equal(oneMoreFits(3, FOUR), true);
  assert.equal(oneMoreFits(4, FOUR), false);
  assert.equal(oneMoreFits(0, SERVER_MEMORY_BYTES + DOCKER_HEADROOM_BYTES - 1), false);
});

test("fw1: a claim makes the server new with its seed, and the release stops it, keeps the world when asked and deletes the rest", async () => {
  const { root, locks } = scratch();
  const state: FakeState = { memTotal: FOUR, containers: new Map(), poolUp: 0, calls: [] };
  const claimed = await claimTestServer(fake(state), root, { RCON_PASSWORD: "p" }, { job: "a test", seed: "12345", difficulty: "easy", lock: { dir: locks } });
  assert.equal(claimed.server.t, 1);
  assert.equal(claimed.reused, false);
  assert.deepEqual(state.containers.get("voxelborne-test-1-mc-1"), { running: true, healthy: true, seed: "12345" });
  assert.ok(fs.existsSync(path.join(root, "server-data-test-1", "world", "level.dat")));
  // Held: a second claim takes the next slot.
  const second = await claimTestServer(fake(state), root, {}, { job: "another", seed: TEST_SEED, difficulty: "easy", lock: { dir: locks } });
  assert.equal(second.server.t, 2);
  assert.deepEqual(await second.release(), { world: null });
  assert.equal(fs.existsSync(path.join(root, "server-data-test-2")), false, "its data is deleted");
  assert.equal(state.containers.has("voxelborne-test-2-mc-1"), false);

  const kept = path.join(root, "runs", "a-run", "run-01.world");
  assert.deepEqual(await claimed.release({ keepWorldAt: kept }), { world: kept });
  assert.ok(fs.existsSync(path.join(kept, "level.dat")), "the world is beside the trace");
  assert.equal(fs.existsSync(path.join(root, "server-data-test-1")), false);
  assert.equal(state.containers.size, 0);
  // The slot is free again.
  const again = await claimTestServer(fake(state), root, {}, { job: "again", seed: TEST_SEED, difficulty: "easy", lock: { dir: locks } });
  assert.equal(again.server.t, 1);
  await again.release();
});

test("fw1: what a killed job left in a slot is cleared before the server is made: its container, its world", async () => {
  const { root, locks } = scratch();
  const state: FakeState = { memTotal: SERVER_MEMORY_BYTES + DOCKER_HEADROOM_BYTES, containers: new Map([["voxelborne-test-1-mc-1", { running: true, healthy: true, seed: "old" }]]), poolUp: 0, calls: [] };
  fs.mkdirSync(path.join(root, "server-data-test-1", "world"), { recursive: true });
  fs.writeFileSync(path.join(root, "server-data-test-1", "world", "old.dat"), "the run before");
  assert.deepEqual((await leftovers(fake(state), root, "127.0.0.1", locks)).map((l) => [l.server.t, l.container, l.data]), [[1, true, true]]);
  // Docker holds one server, and the one that is up is the leftover itself: it goes first, so the new one fits.
  const claimed = await claimTestServer(fake(state), root, {}, { job: "next", seed: TEST_SEED, difficulty: "easy", lock: { dir: locks } });
  assert.equal(claimed.server.t, 1);
  assert.equal(fs.existsSync(path.join(root, "server-data-test-1", "world", "old.dat")), false, "the old world is gone");
  assert.equal(state.containers.get("voxelborne-test-1-mc-1")?.seed, TEST_SEED);
  const order = state.calls.filter((c) => c[0] === "compose").map((c) => c[c.length - 1] === "down" ? "down" : "up");
  assert.deepEqual(order, ["down", "up"]);
  await claimed.release();
});

test("fw1: no claim past Docker's memory, the pool's servers counted; no slot, no Docker: said in words, and no lock is left", async () => {
  const { root, locks } = scratch();
  const full: FakeState = { memTotal: 3 * SERVER_MEMORY_BYTES + DOCKER_HEADROOM_BYTES, containers: new Map(), poolUp: 3, calls: [] };
  await assert.rejects(claimTestServer(fake(full), root, {}, { job: "j", seed: TEST_SEED, difficulty: "easy", lock: { dir: locks } }), (e: unknown) => e instanceof NoTestServerError && /no room for a test server: 3 server\(s\) are up/.test(e.message));
  assert.equal(full.calls.some((c) => c[0] === "compose"), false, "nothing was made or stopped");
  assert.deepEqual(fs.existsSync(locks) ? fs.readdirSync(locks) : [], [], "its lock is given back");

  const gone: FakeState = { memTotal: 0, containers: new Map(), poolUp: 0, calls: [], fail: "spawn docker ENOENT" };
  await assert.rejects(claimTestServer(fake(gone), root, {}, { job: "j", seed: TEST_SEED, difficulty: "easy", lock: { dir: locks } }), (e: unknown) => e instanceof NoTestServerError && /Docker is not reachable/.test(e.message) && /MC_SERVER/.test(e.message));

  const room: FakeState = { memTotal: 64 * 1024 ** 3, containers: new Map(), poolUp: 0, calls: [] };
  const one = await claimTestServer(fake(room), root, {}, { job: "j", seed: TEST_SEED, difficulty: "easy", lock: { dir: locks }, slots: [1] });
  await assert.rejects(claimTestServer(fake(room), root, {}, { job: "k", seed: TEST_SEED, difficulty: "easy", lock: { dir: locks }, slots: [1] }), (e: unknown) => e instanceof NoTestServerError && /no test server is free/.test(e.message));
  await one.release();
});

test("fw1: --keep: the server stays up at the release and the next claim with keep and the same seed uses it as it is", async () => {
  const { root, locks } = scratch();
  const state: FakeState = { memTotal: FOUR, containers: new Map(), poolUp: 0, calls: [] };
  const first = await claimTestServer(fake(state), root, {}, { job: "j", seed: TEST_SEED, difficulty: "easy", keep: true, lock: { dir: locks } });
  await first.release();
  assert.equal(state.containers.get("voxelborne-test-1-mc-1")?.running, true, "left up");
  assert.ok(fs.existsSync(path.join(root, "server-data-test-1", "world")));
  const made = state.calls.filter((c) => c[0] === "compose").length;
  const second = await claimTestServer(fake(state), root, {}, { job: "j", seed: TEST_SEED, difficulty: "easy", keep: true, lock: { dir: locks } });
  assert.equal(second.reused, true);
  assert.equal(state.calls.filter((c) => c[0] === "compose").length, made, "neither stopped nor made again");
  await second.release();
  // Another seed, or no keep: made new.
  const third = await claimTestServer(fake(state), root, {}, { job: "j", seed: "77", difficulty: "easy", keep: true, lock: { dir: locks } });
  assert.equal(third.reused, false);
  assert.equal(state.containers.get("voxelborne-test-1-mc-1")?.seed, "77");
  await third.release();
  const fourth = await claimTestServer(fake(state), root, {}, { job: "j", seed: "77", difficulty: "easy", lock: { dir: locks } });
  assert.equal(fourth.reused, false);
  await fourth.release();
  assert.equal(state.containers.size, 0);
});

test("fw3: a claim starts its server's guard before the server is made and tells it of the release; none with --keep; a claim that fails tells it too", async () => {
  const { root, locks } = scratch();
  const state: FakeState = { memTotal: FOUR, containers: new Map(), poolUp: 0, calls: [] };
  const started: Array<{ server: AbandonedServer; composeCallsBefore: number; released: number }> = [];
  const guard = (server: AbandonedServer) => {
    const mine = { server, composeCallsBefore: state.calls.filter((c) => c[0] === "compose").length, released: 0 };
    started.push(mine);
    return { released: () => void (mine.released += 1) };
  };
  const kept = path.join(root, "runs", "r", "run-01.world");
  const claimed = await claimTestServer(fake(state), root, {}, { job: "an eval", seed: "77", difficulty: "easy", lock: { dir: locks }, guard, ifGone: { keepWorldAt: kept, note: { run: 1 } } });
  assert.equal(started.length, 1);
  assert.deepEqual(started[0].server, { t: 1, root, host: "127.0.0.1", job: "an eval", keepWorldAt: kept, note: { run: 1 } });
  assert.equal(started[0].composeCallsBefore, 0, "the guard is there before the server is");
  assert.equal(started[0].released, 0);
  await claimed.release({ keepWorldAt: kept });
  assert.equal(started[0].released, 1);

  // --keep: the server is left up on purpose, so nobody guards it.
  const stays = await claimTestServer(fake(state), root, {}, { job: "j", seed: TEST_SEED, difficulty: "easy", keep: true, lock: { dir: locks }, guard });
  await stays.release();
  assert.equal(started.length, 1);
  state.containers.clear();
  fs.rmSync(path.join(root, "server-data-test-1"), { recursive: true, force: true });

  // No room: the claim fails after its guard was started, and says so to it.
  const full: FakeState = { memTotal: SERVER_MEMORY_BYTES + DOCKER_HEADROOM_BYTES, containers: new Map(), poolUp: 1, calls: [] };
  await assert.rejects(claimTestServer(fake(full), root, {}, { job: "j", seed: TEST_SEED, difficulty: "easy", lock: { dir: locks }, guard }), NoTestServerError);
  assert.equal(started.length, 2);
  assert.equal(started[1].released, 1);
});

test("fw3: a server whose job is gone is cleared away: the runs that play on it removed, the server down, a whole run's world kept with its note, the data deleted, the lock free", async () => {
  const { root, locks } = scratch();
  const state: FakeState = { memTotal: FOUR, containers: new Map(), poolUp: 0, calls: [] };
  // The job claims its server, starts its runs in the box and is killed: nothing of it runs any more, so no release. Its lock is a dead process's.
  await claimTestServer(fake(state), root, {}, { job: "npm run eval", seed: "4242", difficulty: "easy", lock: { dir: locks, pid: 999_999_999, processStartedAt: 1 } });
  state.runs = new Map([["run-of-1", 1], ["run-of-2", 2]]);
  const kept = path.join(root, "runs", "z1", "run-01.world");
  const gone: AbandonedServer = { t: 1, root, host: "127.0.0.1", job: "npm run eval", keepWorldAt: kept, note: { seed: "4242", outcome: "aborted" } };
  const done = await clearAbandoned(fake(state), {}, gone, { lock: { dir: locks }, settle: async () => undefined });
  assert.deepEqual({ cleared: done.cleared, world: done.world, runs: done.runs }, { cleared: true, world: kept, runs: 1 });
  assert.deepEqual([...(state.runs as Map<string, number>).keys()], ["run-of-2"], "only the runs of this server");
  assert.equal(state.containers.size, 0);
  assert.ok(fs.existsSync(path.join(kept, "level.dat")));
  assert.deepEqual(JSON.parse(fs.readFileSync(`${kept}.json`, "utf8")), { seed: "4242", outcome: "aborted" });
  assert.equal(fs.existsSync(path.join(root, "server-data-test-1")), false);
  assert.deepEqual(fs.readdirSync(locks), [], "the lock is nobody's");
  // The runs are stopped before the server goes.
  const order = state.calls.map((c) => (c[0] === "rm" ? "rm" : c[0] === "compose" && c.includes("down") ? "down" : null)).filter((x) => x !== null);
  assert.deepEqual(order.slice(-2), ["rm", "down"]);
});

test("fw3: a slot that is another job's by now is not touched; a server still being made when its job died is taken down until it is gone; no world asked for, none kept", async () => {
  const { root, locks } = scratch();
  const state: FakeState = { memTotal: FOUR, containers: new Map(), poolUp: 0, calls: [] };
  // The next job has the slot already (this process: alive).
  const next = await claimTestServer(fake(state), root, {}, { job: "the next job", seed: TEST_SEED, difficulty: "easy", lock: { dir: locks } });
  const calls = state.calls.length;
  const not = await clearAbandoned(fake(state), {}, { t: 1, root, host: "127.0.0.1", job: "the job before" }, { lock: { dir: locks }, settle: async () => undefined });
  assert.equal(not.cleared, false);
  assert.match(not.why, /another job's by now.*the next job/);
  assert.equal(state.calls.length, calls, "Docker was not asked for anything");
  assert.ok(fs.existsSync(path.join(root, "server-data-test-1", "world", "level.dat")));
  await next.release();

  // `docker compose up` of the dead job goes on: after the first two downs the container is there again.
  const late: FakeState = { memTotal: FOUR, containers: new Map([["voxelborne-test-2-mc-1", { running: true, healthy: false, seed: "1" }]]), poolUp: 0, calls: [], comesBack: 2 };
  fs.mkdirSync(path.join(root, "server-data-test-2", "world"), { recursive: true });
  const done = await clearAbandoned(fake(late), {}, { t: 2, root, host: "127.0.0.1", job: "a test run" }, { lock: { dir: locks }, settle: async () => undefined });
  assert.deepEqual({ cleared: done.cleared, world: done.world, runs: done.runs }, { cleared: true, world: null, runs: 0 });
  assert.equal(late.calls.filter((c) => c[0] === "compose" && c.includes("down")).length, 3);
  assert.equal(late.containers.size, 0);
  assert.equal(fs.existsSync(path.join(root, "server-data-test-2")), false);
});

test("fw3: a whole run's world that its job asked to be kept outlives the job: the next claim of the slot keeps it before it makes its own", async () => {
  const { root, locks } = scratch();
  const state: FakeState = { memTotal: FOUR, containers: new Map(), poolUp: 0, calls: [] };
  const kept = path.join(root, "runs", "abandoned-9", "run-01.world");
  // Claimed with the wish, by a process that is gone (no guard: the supervisor's way).
  await claimTestServer(fake(state), root, {}, { job: "supervisor: run 1", seed: "9", difficulty: "easy", slots: [1], lock: { dir: locks, pid: 999_999_998, processStartedAt: 1 }, ifGone: { keepWorldAt: kept, note: { seed: "9" } } });
  fs.writeFileSync(path.join(root, "server-data-test-1", "world", "level.dat"), "the run's world");
  assert.deepEqual((await leftovers(fake(state), root, "127.0.0.1", locks)).map((l) => l.server.t), [1], "a leftover: its job is gone");
  const next = await claimTestServer(fake(state), root, {}, { job: "the next job", seed: TEST_SEED, difficulty: "easy", slots: [1], lock: { dir: locks } });
  assert.equal(fs.readFileSync(path.join(kept, "level.dat"), "utf8"), "the run's world");
  assert.deepEqual(JSON.parse(fs.readFileSync(`${kept}.json`, "utf8")), { seed: "9" });
  assert.equal(fs.readFileSync(path.join(root, "server-data-test-1", "world", "level.dat"), "utf8"), "level", "the next job has its own world");
  assert.equal(fs.existsSync(path.join(root, "server-data-test-1", "if-gone.json")), false, "and no wish of the job before");
  // A release in order keeps the world where the release says, or nowhere: the wish is for a clearing by others only.
  assert.deepEqual(await next.release(), { world: null });
});

test("fw3: a slot whose server a run still plays on is nobody's to claim or clear, though no job holds its lock; the one who made it takes it over", async () => {
  const { root, locks } = scratch();
  const state: FakeState = { memTotal: FOUR, containers: new Map(), poolUp: 0, calls: [] };
  await claimTestServer(fake(state), root, {}, { job: "supervisor: run a", seed: "5", difficulty: "easy", lock: { dir: locks, pid: 999_999_997, processStartedAt: 1 } });
  state.runs = new Map([["the-run", 1]]);
  assert.deepEqual(await leftovers(fake(state), root, "127.0.0.1", locks), [], "not a leftover while the run plays");
  const other = await claimTestServer(fake(state), root, {}, { job: "a test run", seed: TEST_SEED, difficulty: "easy", lock: { dir: locks } });
  assert.equal(other.server.t, 2, "the next job gets the next slot");
  await assert.rejects(claimTestServer(fake(state), root, {}, { job: "j", seed: TEST_SEED, difficulty: "easy", slots: [1], lock: { dir: locks } }), (e: unknown) => e instanceof NoTestServerError && /a run still plays on it/.test(e.message));
  assert.equal(state.containers.get("voxelborne-test-1-mc-1")?.seed, "5", "its server stands");
  await other.release();
  // The supervisor is back: the slot is its again, and the release is the claim's.
  const mine = adoptTestServer(fake(state), root, {}, { t: 1, job: "supervisor: run a", seed: "5", lock: { dir: locks } });
  assert.ok(mine);
  assert.equal(adoptTestServer(fake(state), root, {}, { t: 1, job: "another", seed: "5", lock: { dir: locks } }), null, "held now");
  const kept = path.join(root, "runs", "r", "run-01.world");
  assert.deepEqual(await mine.release({ keepWorldAt: kept }), { world: kept });
  assert.equal(state.containers.size, 0);
  assert.deepEqual(fs.readdirSync(locks), []);
});

test("fw3: the guard tells a release from a pipe that only closed", () => {
  assert.equal(wasReleased(`${RELEASED}\n`), true);
  assert.equal(wasReleased(""), false);
  assert.equal(wasReleased("releas"), false);
});

test("fw1: only a test server's data directory is ever deleted, and a link there is removed as a link", () => {
  const { root } = scratch();
  assert.throws(() => testDataDir(root, { ...testServer(1), dataDir: "server-data" }));
  assert.throws(() => testDataDir(root, { ...testServer(1), dataDir: "server-data-2" }));
  assert.throws(() => testDataDir(root, { ...testServer(1), dataDir: "../server-data-test-1" }));
  const real = path.join(root, "somewhere-else");
  fs.mkdirSync(real);
  fs.writeFileSync(path.join(real, "keep.txt"), "not ours");
  // merge-build (docs/phases/merge-build.md): as a junction on Windows, where a plain link to a directory needs a right an
  // ordinary user does not have (EPERM); the type is ignored elsewhere, and lstat reads a junction as a link too.
  fs.symlinkSync(real, path.join(root, "server-data-test-3"), "junction");
  deleteTestData(root, testServer(3));
  assert.equal(fs.existsSync(path.join(root, "server-data-test-3")), false);
  assert.ok(fs.existsSync(path.join(real, "keep.txt")), "what the link pointed at stays");
  deleteTestData(root, testServer(4));
});
