// npm run servers:up/down/status after ctl1 moved their Docker side into dockerPool.ts (which the
// supervisor shares): the same lines, the same Docker calls, the same exit codes as before.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { COMPOSE_FILE } from "./dockerPool";
import { FakeDocker } from "./fakeDocker";
import { describeHolder, lockPath, type LockHolder } from "./lock";
import { main, type CliDeps } from "./servers";

interface Run {
  code: number;
  out: string[];
  err: string[];
}

function world(): { root: string; locks: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-servers-cli-"));
  const locks = path.join(root, "locks");
  fs.mkdirSync(locks);
  return { root, locks };
}

/** A lock of a job on another machine: held, whatever runs here. */
function hold(locks: string, port: number, job: string): LockHolder {
  const holder: LockHolder = { pid: 4242, hostname: "other-machine", processStartedAt: 0, lockedAt: "2026-11-25T03:00:00.000Z", job, cwd: "/work", server: null, address: `127.0.0.1:${port}`, token: "t" };
  fs.writeFileSync(lockPath({ host: "127.0.0.1", port }, locks), JSON.stringify(holder));
  return holder;
}

async function cli(argv: string[], docker: FakeDocker, root: string, locks: string): Promise<Run> {
  const out: string[] = [];
  const err: string[] = [];
  const d: CliDeps = {
    docker: docker.run,
    env: { MC_LOCK_DIR: locks },
    root: async () => root,
    log: (line) => out.push(line),
    error: (line) => err.push(line),
    tick: async () => "tick 4.7 ms (P99 6.2)",
    sleep: async () => undefined
  };
  return { code: await main(argv, d), out, err };
}

test("servers:status: the same line per server as before, no tick for a held server, the out-of-memory warning", async () => {
  const { root, locks } = world();
  const docker = new FakeDocker([
    { n: 1, running: true, health: "healthy", dataDir: path.join(root, "server-data") },
    { n: 3, running: true, health: "healthy", dataDir: path.join(root, "server-data-3"), nanoCpus: 4e9, log: "[09:16:59] [Server thread/INFO]: ok\n[09:17:00] [Server thread/ERROR]: x\njava.lang.OutOfMemoryError: Java heap space\n" },
    { n: 9, running: false, status: "exited", dataDir: path.join(root, "server-data-9") },
    { n: 12, running: false, status: "exited", dataDir: path.join(root, "server-data-12") }
  ]);
  const holder = hold(locks, 25565, "eval z1/brain, 1 run(s)");
  const run = await cli(["status"], docker, root, locks);
  assert.equal(run.code, 0);
  assert.deepEqual(run.err, []);
  assert.deepEqual(run.out, [
    `Docker: 31.0 GiB, fits 7 servers (3.8 GiB each plus 1.5 GiB headroom). Locks in ${locks}.`,
    `server 1 | up (healthy) | ports 25565/25575 | locked by ${describeHolder(holder)} | memory 2.8 GiB, cpu 6.09% | ${path.join(root, "server-data")}`,
    `server 3 | up but OUT OF MEMORY since 09:17:00 (log time; needs a restart, no bot gets in) | ports 25567/25577 | free | memory 2.8 GiB, cpu 6.09% | tick 4.7 ms (P99 6.2) | CPU limit 4 | ${path.join(root, "server-data-3")}`,
    `server 9 | exited | ports 25573/25583 | free | ${path.join(root, "server-data-9")}`,
    // pool1: server 12 on the second range.
    `server 12 | exited | ports 25612/25712 | free | ${path.join(root, "server-data-12")}`
  ]);
  assert.deepEqual(docker.changes(), [], "status changes nothing");
});

test("servers:up: a running server is left alone, a missing one made by compose with its ports and world", async () => {
  const { root, locks } = world();
  const docker = new FakeDocker([{ n: 1, running: true, health: "healthy", dataDir: path.join(root, "server-data") }]);
  const run = await cli(["up", "2"], docker, root, locks);
  assert.equal(run.code, 0);
  assert.deepEqual(run.out.slice(0, 2), [
    "server 1: already up (healthy)",
    `server 2: starting on ports 25566 and 25576, world in ${path.join(root, "server-data-2")} (new, from the seed; the first start downloads the server and takes a few minutes)`
  ]);
  assert.deepEqual(docker.changes(), [
    { args: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-2", "up", "-d", "--wait", "--wait-timeout", "900"], env: { MC_PORT: "25566", RCON_PORT: "25576", MC_DATA_DIR: path.join(root, "server-data-2") } }
  ]);
  assert.ok(fs.existsSync(path.join(root, "server-data-2")));
  // The status follows, as before.
  assert.match(run.out[2], /^Docker: /);
});

test("servers:up: a stopped server with its world elsewhere is started as it is; too little memory starts nothing", async () => {
  const { root, locks } = world();
  const docker = new FakeDocker([{ n: 1, running: false, dataDir: "/elsewhere/server-data" }]);
  const run = await cli(["up", "1"], docker, root, locks);
  assert.equal(run.out[0], "server 1: starting the existing container with its world in /elsewhere/server-data");
  assert.deepEqual(docker.changes().map((c) => c.args), [["start", "voxelborne-server-mc-1"]]);

  const small = new FakeDocker();
  small.memTotal = 8 * 1024 ** 3;
  const refused = await cli(["up", "3"], small, root, locks);
  assert.equal(refused.code, 2);
  assert.deepEqual(refused.err, [
    "3 servers need about 12.9 GiB in Docker (3.8 GiB each plus 1.5 GiB headroom); Docker has 8.0 GiB, which fits 1. Raise Docker Desktop's memory (Settings, Resources) or start fewer."
  ]);
  assert.deepEqual(small.changes(), []);
  await assert.rejects(cli(["up", "17"], small, root, locks), /count from 1 to 16/);
});

test("servers:down: a held server is refused without --force, the others are removed with their world kept", async () => {
  const { root, locks } = world();
  const containers = [
    { n: 1, running: true, dataDir: path.join(root, "server-data") },
    { n: 2, running: true, dataDir: path.join(root, "server-data-2") },
    { n: 3, running: true, dataDir: "/elsewhere/server-data-3" }
  ];
  const holder = hold(locks, 25566, "coordinator: 10a");
  const docker = new FakeDocker(containers);
  const run = await cli(["down"], docker, root, locks);
  assert.equal(run.code, 1);
  assert.deepEqual(run.err, [`server 2: not stopped, in use by ${describeHolder(holder)} (--force stops it anyway)`]);
  assert.deepEqual(run.out, ["server 3: stopped and removed; its world stays in /elsewhere/server-data-3"]);
  assert.deepEqual(docker.changes(), [
    { args: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-3", "down"], env: { MC_PORT: "25567", RCON_PORT: "25577", MC_DATA_DIR: "/elsewhere/server-data-3" } }
  ]);

  const forced = new FakeDocker(containers);
  const all = await cli(["down", "--all", "--force"], forced, root, locks);
  assert.equal(all.code, 0);
  assert.deepEqual(forced.changes().map((c) => c.args[4]), ["voxelborne-server", "voxelborne-server-2", "voxelborne-server-3"]);

  const none = await cli(["down", "5"], new FakeDocker(), root, locks);
  assert.deepEqual([none.code, none.out], [0, ["server 5: not there"]]);
  const only1 = await cli(["down"], new FakeDocker([containers[0]]), root, locks);
  assert.deepEqual(only1.out, ["No pool server to stop (server 1 only with --all, or use npm run server:down)."]);
  const usage = await cli(["restart"], new FakeDocker(), root, locks);
  assert.deepEqual([usage.code, usage.err], [2, ["usage: tsx src/server/servers.ts up <count> | down [<n>...] [--all] [--force] | status"]]);
});
