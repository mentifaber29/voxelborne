// The supervisor's work on the pool, with a Docker that tests replace: the state it reads, and what it
// starts, stops and remakes, with which variables, and what it refuses.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { COMPOSE_FILE } from "../server/dockerPool";
import { FakeDocker, type FakeContainer } from "../server/fakeDocker";
import type { LockHolder, LockStatus } from "../server/lock";
import { MAX_SERVERS } from "../server/pool";
import { secretValues } from "./config";
import { Refusal, Supervisor } from "./supervisor";

const COMPOSE = fs.readFileSync(COMPOSE_FILE, "utf8");
const PASSWORD = "rcon-secret-4711";
const KEY = "sk-test-0123456789";
const TOKEN = "a".repeat(64);
const ALL_MODS = "fabric-api:0.141.6+1.21.11,fabric-language-kotlin:1.14.2+kotlin.2.4.21,server-replay:3.3.1+1.21.11";
const HOLDER: LockHolder = { pid: 77, hostname: "pc", processStartedAt: 0, lockedAt: "2026-11-25T03:00:00.000Z", job: "eval z1/brain", cwd: "/app", server: 3, address: "127.0.0.1:25567", token: "lock-token" };

function setup(containers: FakeContainer[], o: { held?: number[]; memTotal?: number } = {}): { sup: Supervisor; docker: FakeDocker; root: string; dir: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-"));
  const dir = path.join(root, "supervisor");
  const docker = new FakeDocker(containers);
  if (o.memTotal) docker.memTotal = o.memTotal;
  const env = { RCON_PASSWORD: PASSWORD, OPENAI_API_KEY: KEY, MC_EULA: "TRUE", MC_SEED: "mcagent-eval" };
  const lock = (n: number): LockStatus => ((o.held ?? []).includes(n) ? { state: "held", holder: { ...HOLDER, server: n } } : { state: "free" });
  const sup = new Supervisor({ docker: docker.run, env, root, dir, composeText: COMPOSE, secrets: secretValues(env, TOKEN), lock, worldExists: (d) => d.endsWith("server-data") || d.endsWith("server-data-3"), stateCacheMs: 0 });
  return { sup, docker, root, dir };
}

const fabricEnv = (seed = "mcagent-eval", mods = ALL_MODS): string[] => [`RCON_PASSWORD=${PASSWORD}`, "TYPE=FABRIC", `MODRINTH_PROJECTS=${mods}`, `SEED=${seed}`, "DIFFICULTY=easy", "EULA=TRUE"];

test("the state: every place of the pool (pool1: 16), each with its phase, lock, settings and what a restart would change; no secret in it", async () => {
  const { sup, root } = setup(
    [
      { n: 1, running: true, health: "healthy", dataDir: "", env: fabricEnv() },
      { n: 3, running: true, health: "healthy", dataDir: "/elsewhere/server-data-3", env: fabricEnv("mcagent-eval", "fabric-api:0.141.6+1.21.11"), nanoCpus: 2e9, log: `[09:17:00] boom\njava.lang.OutOfMemoryError: Java heap space` },
      { n: 5, running: true, health: "starting", dataDir: null, env: fabricEnv() },
      { n: 9, running: false, status: "exited", dataDir: null, env: [...fabricEnv(), "TYPE=VANILLA"] }
    ],
    { held: [3] }
  );
  const view = await sup.state();
  assert.equal(view.servers.length, MAX_SERVERS);
  assert.deepEqual(view.servers.map((s) => s.phase), ["healthy", "absent", "out-of-memory", "absent", "starting", "absent", "absent", "absent", "stopped", ...Array<string>(MAX_SERVERS - 9).fill("absent")]);
  assert.deepEqual([view.servers[9].gamePort, view.servers[9].rconPort], [25610, 25710], "server 10 on the second range");
  const s3 = view.servers[2];
  assert.equal(s3.outOfMemorySince, "09:17:00");
  assert.equal(s3.foreignWorld, true);
  assert.equal(s3.cpuLimit, 2);
  assert.deepEqual(s3.memory, { usedBytes: 2.768 * 1024 ** 3, text: "2.8 GiB" });
  assert.deepEqual(s3.lock, { state: "held", job: "eval z1/brain", pid: 77, host: "pc", cwd: "/app", since: "2026-11-25T03:00:00.000Z", reason: null, text: s3.lock.text });
  assert.match(s3.lock.text, /^locked by eval z1\/brain \(pid 77 in \/app/);
  assert.deepEqual(s3.running, { type: "FABRIC", replay: false, seed: "mcagent-eval", difficulty: "easy", mods: ["fabric-api:0.141.6+1.21.11"] });
  assert.deepEqual(s3.pending, ["replay"], "the wanted settings (today's) have ServerReplay");
  assert.deepEqual(view.servers[8].pending, ["type", "replay"]);
  assert.equal(view.servers[1].dataDir, path.join(root, "server-data-2"));
  assert.equal(view.servers[1].running, null);
  assert.deepEqual(view.defaults, { type: "FABRIC", replay: true, seed: "mcagent-eval", difficulty: "easy" });
  // Docker's 31.0 GiB of 2026-11-29: seven servers of 3.8 GiB (the 2.5 GiB heap and the JVM's own) beside 1.5 GiB headroom.
  assert.deepEqual(view.docker, { memoryBytes: 33_324_748_800, fits: 7, serverBytes: 3.8 * 1024 ** 3, running: 3 });
  const text = JSON.stringify(view);
  for (const secret of [PASSWORD, KEY, TOKEN, "lock-token", "EULA"]) assert.ok(!text.includes(secret), `${secret} is in the state`);
});

test("an out-of-memory error is found once and kept; later looks read only the log written since", async () => {
  const { sup, docker } = setup([{ n: 1, running: true, health: "healthy", dataDir: null, env: fabricEnv(), log: "[08:00:00] fine" }]);
  assert.equal((await sup.state()).servers[0].phase, "healthy");
  const first = docker.calls.filter((c) => c.args[0] === "logs");
  // Bounded: since the start, and only the last 20,000 lines of that (ctl1).
  assert.deepEqual(first[0].args, ["logs", "--since", "2026-11-25T01:00:00.000000000Z", "--tail", "20000", "voxelborne-server-mc-1"]);
  (docker.containers.get(1) as FakeContainer).log = "[10:00:00] x\njava.lang.OutOfMemoryError";
  assert.equal((await sup.state()).servers[0].outOfMemorySince, "10:00:00");
  const logs = docker.calls.filter((c) => c.args[0] === "logs");
  assert.notEqual(logs[1].args[2], "2026-11-25T01:00:00.000000000Z", "the second look starts later");
  await sup.state();
  assert.equal(docker.calls.filter((c) => c.args[0] === "logs").length, 2, "a found error is not looked for again");
});

test("start: compose makes a missing server with its wanted settings; a running one and one over memory are refused", async () => {
  const { sup, docker, root } = setup([{ n: 1, running: true, health: "healthy", dataDir: null, env: fabricEnv() }]);
  sup.saveSettings(9, { type: "FABRIC", replay: false, seed: "nine", difficulty: "hard" });
  const accepted = await sup.start(9);
  assert.equal(accepted.action, "start");
  assert.match(accepted.message, /^server 9: starting on ports 25573 and 25583/);
  await sup.idle(9);
  assert.deepEqual(docker.changes(), [
    {
      args: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-9", "up", "-d", "--wait", "--wait-timeout", "900"],
      env: { MC_PORT: "25573", RCON_PORT: "25583", MC_DATA_DIR: path.join(root, "server-data-9"), MC_SERVER_TYPE: "FABRIC", MC_MODRINTH_PROJECTS: "fabric-api:0.141.6+1.21.11", MC_SEED: "nine", MC_DIFFICULTY: "hard" }
    }
  ]);
  assert.deepEqual((await sup.state()).servers[8].last?.ok, true);
  await assert.rejects(sup.start(1), (e: unknown) => e instanceof Refusal && e.status === 409 && /up already/.test(e.message));

  // pool1: server 12 on the second range, its world beside the others.
  const twelve = setup([]);
  assert.match((await twelve.sup.start(12)).message, /^server 12: starting on ports 25612 and 25712, world in /);
  await twelve.sup.idle(12);
  assert.deepEqual(twelve.docker.changes().map((c) => [c.args[4], c.env?.MC_PORT, c.env?.RCON_PORT, c.env?.MC_DATA_DIR]), [["voxelborne-server-12", "25612", "25712", path.join(twelve.root, "server-data-12")]]);

  const full = setup([1, 2].map((n) => ({ n, running: true, dataDir: null, env: fabricEnv() })), { memTotal: 8 * 1024 ** 3 });
  await assert.rejects(full.sup.start(3), (e: unknown) => e instanceof Refusal && e.status === 409 && /3 servers need about 12\.9 GiB/.test(e.message));
  assert.deepEqual(full.docker.changes(), []);
});

test("start: a stopped server whose world is another checkout's is started as it is, never moved", async () => {
  const { sup, docker } = setup([{ n: 4, running: false, dataDir: "/other/server-data-4", env: fabricEnv() }]);
  await sup.start(4);
  await sup.idle();
  assert.deepEqual(docker.changes().map((c) => c.args), [["start", "voxelborne-server-4-mc-1"]]);
});

test("stop and remake are refused while the lock is held, unless forced; the world stays", async () => {
  // pub12: the remake makes the world's directory, so it is one under the temporary directory (not `/w`, which no test may make on Linux).
  const world = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-world-")), "server-data-3");
  const containers: FakeContainer[] = [{ n: 3, running: true, health: "healthy", dataDir: world, env: fabricEnv() }];
  const { sup, docker } = setup(containers, { held: [3] });
  await assert.rejects(sup.stop(3, false), (e: unknown) => e instanceof Refusal && e.status === 409 && /not stopped, in use by eval z1\/brain/.test(e.message));
  await assert.rejects(sup.apply(3, false), (e: unknown) => e instanceof Refusal && e.status === 409 && /not remade, in use by/.test(e.message));
  assert.deepEqual(docker.changes(), [], "nothing was touched");

  await sup.apply(3, true);
  await sup.idle();
  await sup.stop(3, true);
  await sup.idle();
  assert.deepEqual(docker.changes(), [
    {
      args: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-3", "up", "-d", "--force-recreate", "--wait", "--wait-timeout", "900"],
      env: { MC_PORT: "25567", RCON_PORT: "25577", MC_DATA_DIR: world, MC_SERVER_TYPE: "FABRIC", MC_MODRINTH_PROJECTS: ALL_MODS, MC_SEED: "mcagent-eval", MC_DIFFICULTY: "easy" }
    },
    // Down as servers:down does it: the environment as it is (.env's MC_SEED here), no settings of the server.
    { args: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-3", "down"], env: { MC_PORT: "25567", RCON_PORT: "25577", MC_DATA_DIR: world, MC_SEED: "mcagent-eval" } }
  ]);
  const free = setup([]);
  await assert.rejects(free.sup.stop(2, false), (e: unknown) => e instanceof Refusal && /no container/.test(e.message));
});

test("one action at a time per server; a failed one says docker's words without a secret", async () => {
  const { sup, docker } = setup([{ n: 2, running: true, dataDir: null, env: fabricEnv() }]);
  let release = (): void => undefined;
  docker.hold = new Promise((resolve) => (release = resolve));
  await sup.stop(2, false);
  assert.equal((await sup.state()).servers[1].busy?.action, "stop");
  await assert.rejects(sup.apply(2, false), (e: unknown) => e instanceof Refusal && /busy: stop/.test(e.message));
  release();
  await sup.idle();
  docker.hold = null;
  docker.failures.push({ prefix: ["compose"], message: `Error response from daemon: password ${PASSWORD} rejected\n    at Object.<anonymous> (x.js:1:1)` });
  await sup.apply(2, false);
  await sup.idle();
  const last = (await sup.state()).servers[1].last;
  assert.equal(last?.ok, false);
  assert.ok(!last?.message.includes(PASSWORD), "the password is hidden");
  assert.match(last?.message ?? "", /\[hidden\]/);
});

test("the log: the last lines, each bounded, with no value of .env in them", async () => {
  const lines = Array.from({ length: 50 }, (_, i) => `[10:00:${String(i).padStart(2, "0")}] line ${i}`);
  lines.push(`[10:01:00] RCON password is ${PASSWORD}`, `[10:01:01] ${"x".repeat(5000)}`);
  const { sup } = setup([{ n: 1, running: true, dataDir: null, env: fabricEnv(), log: lines.join("\n") }]);
  const view = await sup.logs(1, 3);
  assert.equal(view.lines.length, 3);
  assert.equal(view.lines[0], "[10:00:49] line 49");
  assert.equal(view.lines[1], "[10:01:00] RCON password is [hidden]");
  assert.ok(view.lines[2].length <= 1002);
  await assert.rejects(sup.logs(1, 0), /lines must be/);
  await assert.rejects(sup.logs(1, 1001), /lines must be/);
  await assert.rejects(sup.logs(2, 10), (e: unknown) => e instanceof Refusal && e.status === 404);
});
