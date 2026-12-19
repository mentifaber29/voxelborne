// What compose would do with a server's container (remake.ts): the first live test's finding
// (2026-11-26). Server 9's container had VIEW_DISTANCE 10, compose.yaml said 12, a start made it again
// and the card had not said so. Since pool1 (2026-11-29) it is the other way round: the containers were
// made with 12, compose.yaml says 10; the cases below are that. With a Docker that tests replace; its compose resolves the real
// compose.yaml.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { COMPOSE_FILE, composeEnv, composeHash, composeVariables, keptVariables, sameDirectory, variableChanges, variableDigest, worldElsewhere } from "../server/dockerPool";
import { FakeDocker, composeMade, composeService, type FakeContainer } from "../server/fakeDocker";
import { poolServer } from "../server/pool";
import { secretValues } from "./config";
import { RETRY_FAILED_MS, composeStamp } from "./remake";
import { defaultSettings, composeMods, settingsEnv } from "./settings";
import { Supervisor, untoldLine, type SupervisorOptions } from "./supervisor";
import type { ServerSettings } from "./types";

const COMPOSE = fs.readFileSync(COMPOSE_FILE, "utf8");
const PASSWORD = "rcon-secret-4711";
const TOKEN = "b".repeat(64);
const BASE = { RCON_PASSWORD: PASSWORD, MC_EULA: "TRUE", MC_SEED: "mcagent-eval" };
const ALL_MODS = "fabric-api:0.141.6+1.21.11,fabric-language-kotlin:1.14.2+kotlin.2.4.21,server-replay:3.3.1+1.21.11";
const VIEW = { name: "VIEW_DISTANCE", from: "12", to: "10", hidden: false };

/** The variables compose gets for a server as the supervisor starts it: today's settings, or `settings`. */
function envOf(n: number, dataDir: string, settings?: ServerSettings, base: NodeJS.ProcessEnv = BASE): NodeJS.ProcessEnv {
  const wanted = settings ?? defaultSettings(base, COMPOSE).settings;
  return composeEnv(base, poolServer(n), dataDir, settingsEnv(wanted, composeMods(COMPOSE)));
}

function setup(make: (root: string) => FakeContainer[], o: Partial<SupervisorOptions> = {}): { sup: Supervisor; docker: FakeDocker; root: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-remake-"));
  const docker = new FakeDocker(make(root));
  const env = o.env ?? BASE;
  const sup = new Supervisor({
    docker: docker.run,
    env,
    root,
    dir: path.join(root, "supervisor"),
    composeText: COMPOSE,
    secrets: secretValues(env, TOKEN),
    lock: () => ({ state: "free" }),
    worldExists: () => true,
    stateCacheMs: 0,
    composeStamp: () => "same",
    ...o
  });
  return { sup, docker, root };
}

const ours = (root: string, n: number): string => path.join(root, poolServer(n).dataDir);
/** The reads of compose that ask for a hash, and those that read its configuration. */
const hashes = (docker: FakeDocker): number => docker.reads().filter((c) => c.args.includes("--hash")).length;
const configs = (docker: FakeDocker): number => docker.reads().filter((c) => c.args.includes("--format")).length;

test("the live test's case: a stopped container made with another view distance (12, before pool1) is made again by a start, and the state says so", async () => {
  const { sup, docker, root } = setup((r) => [composeMade(9, envOf(9, ours(r, 9)), { then: { VIEW_DISTANCE: "12" } })]);
  const s9 = (await sup.state()).servers[8];
  assert.equal(s9.phase, "stopped");
  assert.deepEqual(s9.pending, [], "the page's four settings are the same: this is what the card went by before");
  assert.deepEqual(s9.remake, { differs: true, changes: [VIEW] });
  assert.deepEqual(docker.changes(), [], "asking compose makes and changes nothing");
  // Asked with the variables the start gives compose.
  const asked = docker.reads()[0];
  assert.deepEqual(asked.args, ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-9", "config", "--hash", "mc"]);
  const variables = { MC_PORT: "25573", RCON_PORT: "25583", MC_DATA_DIR: ours(root, 9), MC_SERVER_TYPE: "FABRIC", MC_MODRINTH_PROJECTS: ALL_MODS, MC_SEED: "mcagent-eval", MC_DIFFICULTY: "easy" };
  assert.deepEqual(asked.env, variables);

  // The start is as it was: it waits for no question to compose, and gives compose the same variables.
  const before = docker.reads().length;
  await sup.start(9);
  assert.equal(docker.reads().length, before, "a start asks compose nothing before it is taken");
  await sup.idle(9);
  assert.deepEqual(docker.changes(), [{ args: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-9", "up", "-d", "--wait", "--wait-timeout", "900"], env: variables }]);
});

test("a container made from today's compose.yaml is not made again: nothing is said, and compose is asked once, not at every look", async () => {
  const { sup, docker } = setup((r) => [composeMade(9, envOf(9, ours(r, 9))), composeMade(2, envOf(2, ours(r, 2)), { running: true })]);
  const view = await sup.state();
  assert.deepEqual(view.servers[8].remake, { differs: false, changes: [] });
  assert.deepEqual(view.servers[1].remake, { differs: false, changes: [] });
  assert.deepEqual(view.problems, []);
  assert.equal(hashes(docker), 2, "one hash a server");
  assert.equal(configs(docker), 0, "no configuration is read when the hashes are the same");
  await sup.state();
  await sup.state();
  assert.equal(docker.reads().length, 2, "kept: later looks ask compose nothing");
});

test("a variable whose value may not be shown is named and nothing more: the password is in no answer", async () => {
  const { sup } = setup((r) => [composeMade(4, envOf(4, ours(r, 4)), { then: { RCON_PASSWORD: "the-old-password", MEMORY: "3G" } })]);
  const view = await sup.state();
  assert.deepEqual(view.servers[3].remake, {
    differs: true,
    changes: [
      { name: "MEMORY", from: "3G", to: "2560M", hidden: false },
      { name: "RCON_PASSWORD", from: null, to: null, hidden: true }
    ]
  });
  const text = JSON.stringify(view);
  for (const secret of [PASSWORD, "the-old-password", TOKEN]) assert.ok(!text.includes(secret), `${secret} is in the state`);
});

test("a password with a dollar sign: compose prints it doubled, and it still compares equal", async () => {
  const env = { ...BASE, RCON_PASSWORD: "pa$$word$1" };
  const { sup } = setup((r) => [composeMade(4, envOf(4, ours(r, 4), undefined, env), { then: { VIEW_DISTANCE: "12" } })], { env });
  // The review's case: any difference made the configuration be read, and the password was then listed as one too.
  assert.deepEqual((await sup.state()).servers[3].remake, { differs: true, changes: [VIEW] });
});

test("a shown variable's value is cut to a length and carries no secret", async () => {
  const { sup } = setup((r) => [composeMade(4, envOf(4, ours(r, 4)), { then: { MOTD: `x${PASSWORD}${"y".repeat(400)}` } })]);
  const change = (await sup.state()).servers[3].remake?.changes[0];
  assert.equal(change?.name, "MOTD");
  assert.equal(change?.to, "Voxelborne eval server");
  assert.ok(change?.from?.startsWith("x[hidden]yyy") && change.from.length <= 201, change?.from ?? "");
});

test("a seed is given as it is: hiding a secret in it would tell a guess sent as a seed whether it holds one", async () => {
  const { sup } = setup((r) => [composeMade(5, envOf(5, ours(r, 5)))]);
  // A paired browser's guess: a seed that holds the RCON password.
  sup.saveSettings(5, { type: "FABRIC", replay: true, seed: PASSWORD, difficulty: "easy" });
  const s5 = (await sup.state()).servers[4];
  assert.deepEqual(s5.remake?.changes, [{ name: "SEED", from: "mcagent-eval", to: PASSWORD, hidden: false }]);
  assert.equal(s5.wanted.seed, PASSWORD, "the state has the seed as it was sent anyway");
  assert.ok(!JSON.stringify(s5).includes("[hidden]"), "no answer differs by whether the guess was right");
});

test("the mods are given whole, not cut: the card compares two lists by their entries", async () => {
  const many = Array.from({ length: 14 }, (_, i) => `some-long-mod-name-${i}:1.2.${i}+1.21.11`).join(",");
  const { sup } = setup((r) => [composeMade(5, envOf(5, ours(r, 5)), { then: { MODRINTH_PROJECTS: many } })]);
  const change = (await sup.state()).servers[4].remake?.changes.find((c) => c.name === "MODRINTH_PROJECTS");
  assert.ok(many.length > 400);
  assert.equal(change?.from, many);
  assert.equal(change?.to, ALL_MODS);
});

test("the settings count: a saved setting makes compose's hash another, and the variables say which", async () => {
  const { sup, docker } = setup((r) => [composeMade(5, envOf(5, ours(r, 5)))]);
  assert.equal((await sup.state()).servers[4].remake?.differs, false);
  sup.saveSettings(5, { type: "FABRIC", replay: true, seed: "mcagent-eval", difficulty: "hard" });
  const s5 = (await sup.state()).servers[4];
  assert.deepEqual(s5.pending, ["difficulty"]);
  assert.deepEqual(s5.remake, { differs: true, changes: [{ name: "DIFFICULTY", from: "easy", to: "hard", hidden: false }] });
  assert.equal(hashes(docker), 2, "asked again for the new settings, once");
});

test("compose.yaml or the .env beside it edited while the supervisor runs: compose is asked again", async () => {
  let stamp = "one";
  const { sup, docker } = setup((r) => [composeMade(9, envOf(9, ours(r, 9)))], { composeStamp: () => stamp });
  await sup.state();
  await sup.state();
  assert.equal(docker.reads().length, 1);
  stamp = "two";
  await sup.state();
  assert.equal(docker.reads().length, 2);

  // The stamp is of both files compose reads: a key added to .env reaches compose at the next start (the review's case).
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-stamp-"));
  const file = path.join(dir, "compose.yaml");
  assert.equal(composeStamp(file), "none|none");
  fs.writeFileSync(file, "a");
  const first = composeStamp(file);
  fs.writeFileSync(file, "ab");
  const second = composeStamp(file);
  assert.notEqual(second, first);
  fs.writeFileSync(path.join(dir, ".env"), "MC_SERVER_VERSION=1.21.10\n");
  assert.notEqual(composeStamp(file), second);
});

test("compose.yaml's mods edited while the supervisor runs: read again, so a start gives compose the file's pins, not those of before", async () => {
  let stamp = "one";
  const bumped = COMPOSE.replace("fabric-api:0.141.6+1.21.11", () => "fabric-api:0.142.0+1.21.11");
  let text = COMPOSE;
  const { sup, docker } = setup(() => [], { composeStamp: () => stamp, readCompose: () => text });
  assert.deepEqual((await sup.state()).mods.base, ["fabric-api:0.141.6+1.21.11"]);
  text = bumped;
  stamp = "two";
  const view = await sup.state();
  assert.deepEqual(view.mods.base, ["fabric-api:0.142.0+1.21.11"]);
  assert.deepEqual(view.problems, []);
  await sup.start(3);
  await sup.idle();
  assert.match(docker.changes()[0].env.MC_MODRINTH_PROJECTS ?? "", /^fabric-api:0\.142\.0\+1\.21\.11,/);

  // A file that cannot be used: the last good one stays, and the state says so (once for the change).
  text = "services: {}";
  stamp = "three";
  const broken = await sup.state();
  assert.deepEqual(broken.mods.base, ["fabric-api:0.142.0+1.21.11"]);
  assert.equal(broken.problems.length, 1);
  assert.match(broken.problems[0], /^compose\.yaml changed and cannot be used as it is now \(.*MC_MODRINTH_PROJECTS.*\): the mods and defaults are those of before$/);
});

test("a container a start leaves as it is (its world elsewhere) and one that runs: said for a restart, and the start is not compose's", async () => {
  const { sup, docker } = setup(() => [
    composeMade(4, envOf(4, "/other/server-data-4"), { then: { VIEW_DISTANCE: "12" } }),
    composeMade(6, envOf(6, "/other/server-data-6"), { running: true, then: { VIEW_DISTANCE: "12" } })
  ]);
  const view = await sup.state();
  for (const n of [4, 6]) {
    assert.deepEqual(view.servers[n - 1].remake, { differs: true, changes: [VIEW] });
    assert.equal(view.servers[n - 1].foreignWorld, true);
  }
  // Asked with the directory the container has, as a restart keeps it there.
  assert.equal(docker.reads()[0].env.MC_DATA_DIR, "/other/server-data-4");
  await sup.start(4);
  await sup.idle();
  assert.deepEqual(docker.changes().map((c) => c.args), [["start", "voxelborne-server-4-mc-1"]]);
});

test("the same directory written another way (the coordinator's containers) is this checkout's: compose starts it, with the directory as the container has it", async () => {
  // Docker gave the pool's containers' world back as C:/..., this checkout writes C:\...: here a slash at the end makes the same difference.
  const other = (r: string, n: number): string => `${ours(r, n)}/`;
  const { sup, docker, root } = setup((r) => [composeMade(3, envOf(3, other(r, 3))), composeMade(5, envOf(5, other(r, 5)), { then: { VIEW_DISTANCE: "12" } })]);
  const view = await sup.state();
  for (const n of [3, 5]) assert.equal(view.servers[n - 1].foreignWorld, false, "the same directory: not another checkout's");
  // Asked with the container's own writing: with this checkout's, compose's hash would be another for nothing.
  assert.deepEqual(docker.reads().filter((c) => c.args.includes("--hash")).map((c) => c.env.MC_DATA_DIR), [other(root, 3), other(root, 5)]);
  assert.deepEqual(view.servers[2].remake, { differs: false, changes: [] }, "as compose would make it: a start only starts it");
  assert.deepEqual(view.servers[4].remake, { differs: true, changes: [VIEW] }, "made with another view distance: said, as for any container of this checkout");

  // Before, a start of such a container was `docker start` and a saved setting was never applied to it.
  sup.saveSettings(3, { type: "FABRIC", replay: true, seed: "mcagent-eval", difficulty: "hard" });
  assert.deepEqual((await sup.state()).servers[2].remake, { differs: true, changes: [{ name: "DIFFICULTY", from: "easy", to: "hard", hidden: false }] });
  const accepted = await sup.start(3);
  assert.equal(accepted.message, `server 3: starting on ports 25567 and 25577, world in ${other(root, 3)}`);
  await sup.idle();
  assert.deepEqual(docker.changes(), [
    {
      args: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-3", "up", "-d", "--wait", "--wait-timeout", "900"],
      env: { MC_PORT: "25567", RCON_PORT: "25577", MC_DATA_DIR: other(root, 3), MC_SERVER_TYPE: "FABRIC", MC_MODRINTH_PROJECTS: ALL_MODS, MC_SEED: "mcagent-eval", MC_DIFFICULTY: "hard" }
    }
  ]);
});

test("the same directory, however it is written: slashes, a slash at the end, and on Windows and macOS the letters' case", () => {
  const dir = path.join(os.tmpdir(), "Pool", "server-data-2");
  assert.equal(sameDirectory(dir, `${dir}${path.sep}`), true);
  assert.equal(sameDirectory(dir, path.join(os.tmpdir(), "Pool", ".", "x", "..", "server-data-2")), true);
  assert.equal(sameDirectory(dir, path.join(os.tmpdir(), "Pool", "server-data-3")), false);
  assert.equal(sameDirectory(dir, dir.toUpperCase()), process.platform === "win32" || process.platform === "darwin");
  if (process.platform === "win32") {
    // The pool's own case: Docker's writing against path.join's.
    assert.equal(sameDirectory("C:/Users/x/checkout/server-data-2", "C:\\Users\\x\\checkout\\server-data-2"), true);
    assert.equal(sameDirectory("C:/Users/x/checkout/server-data-2", "C:\\Users\\x\\Other\\server-data-2"), false);
  }
  assert.equal(worldElsewhere({ dataDir: null }, dir), false, "a container without a world directory has none elsewhere");
  assert.equal(worldElsewhere(undefined, dir), false);
});

test("a container compose wrote no hash on: nothing is told and compose is not asked", async () => {
  const { sup, docker } = setup(() => [{ n: 7, running: false, dataDir: null, env: ["TYPE=FABRIC", "VIEW_DISTANCE=10"] }]);
  const view = await sup.state();
  assert.equal(view.servers[6].remake, null);
  assert.equal(view.servers[0].remake, null, "no container");
  assert.deepEqual(docker.reads(), []);
});

test("compose cannot say (a required variable is missing): no claim, the reason once in fixed words, and nothing asked again for a while", async () => {
  const env = { RCON_PASSWORD: PASSWORD, MC_SEED: "mcagent-eval" };
  let clock = Date.parse("2026-11-26T03:00:00Z");
  const { sup, docker } = setup((r) => [1, 2, 3, 4, 5].map((n) => composeMade(n, envOf(n, ours(r, n)))), { env, now: () => new Date(clock) });
  const view = await sup.state();
  for (const n of [1, 2, 3, 4, 5]) assert.equal(view.servers[n - 1].remake, null);
  assert.deepEqual(view.problems, ["Whether a start makes a container again cannot be told: compose.yaml requires MC_EULA, which is not set (.env)"], "the same reason for every server is said once");
  // Three are asked at once; once one failed, the others are not asked at all.
  assert.equal(docker.reads().length, 3);
  clock += 10_000;
  assert.equal((await sup.state()).problems.length, 1);
  assert.equal(docker.reads().length, 3, "not asked again at once");
  // A start is not held up by it: compose says the same when it is asked to start.
  await sup.start(1);
  await sup.idle();
  clock += RETRY_FAILED_MS;
  await sup.state();
  assert.equal(docker.reads().length, 6, "asked again after the wait");
});

test("compose's own words are not given on: an error of its .env reading can quote a line of that file", () => {
  const quoted = 'Command failed: docker compose config\nfailed to read .env: line 3: unexpected character "!" in variable name "OPENAI_API!KEY=sk-live-0123456789"';
  assert.equal(untoldLine(new Error(quoted)), "Whether a start makes a container again cannot be told: docker compose config failed or did not answer (run it in the checkout to see why)");
  assert.equal(untoldLine("anything"), untoldLine(new Error(quoted)));
  // The one thing taken from compose: the name of a variable compose.yaml requires.
  assert.match(untoldLine(new Error("x: required variable RCON_PASSWORD is missing a value: Set RCON_PASSWORD in .env")), /compose\.yaml requires RCON_PASSWORD, which is not set \(\.env\)$/);
});

test("the hash differs but compose's configuration cannot be read: the remake is said, with no variable named", async () => {
  const { sup, docker } = setup((r) => [composeMade(9, envOf(9, ours(r, 9)), { then: { VIEW_DISTANCE: "12" } })]);
  docker.failures.push({ prefix: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-9", "config", "--format"], message: "boom" });
  const view = await sup.state();
  assert.deepEqual(view.servers[8].remake, { differs: true, changes: [] });
  assert.deepEqual(view.problems, []);
});

test("compose's hash and variables are read as it prints them; anything else is refused", async () => {
  const server = poolServer(9);
  const printing = (stdout: string) => async () => ({ stdout, stderr: "" });
  assert.equal(await composeHash(printing(`mc ${"a".repeat(64)}\n`), server, {}), "a".repeat(64));
  await assert.rejects(composeHash(printing("mc\n"), server, {}), /no hash/);
  await assert.rejects(composeHash(printing(`other ${"a".repeat(64)}\n`), server, {}), /no hash/);
  // The shape `docker compose config --format json` printed here on 2026-11-26 (Compose v5.7.0), with made-up values: the
  // variables sorted by name, a dollar sign doubled, and more beside the environment.
  const printed = {
    name: "voxelborne-server-9",
    networks: { default: { name: "voxelborne-server-9_default", ipam: {}, external: false } },
    services: {
      mc: {
        restart: "no",
        command: null,
        entrypoint: null,
        environment: { DIFFICULTY: "easy", ENABLE_RCON: "TRUE", RCON_PASSWORD: "du$$mmy$$$$x", VIEW_DISTANCE: "12", UNSET: null, NUMBER: 3 },
        image: "itzg/minecraft-server:java21",
        networks: { default: null },
        volumes: [{ type: "bind", source: "C:\\tmp\\x", target: "/data", bind: {} }],
        ports: [{ mode: "ingress", target: 25565, published: "25573", protocol: "tcp" }]
      }
    }
  };
  assert.deepEqual([...(await composeVariables(printing(JSON.stringify(printed)), server, {}))], [
    ["DIFFICULTY", "easy"],
    ["ENABLE_RCON", "TRUE"],
    ["RCON_PASSWORD", "du$mmy$$x"],
    ["VIEW_DISTANCE", "12"],
    ["UNSET", ""],
    ["NUMBER", "3"]
  ]);
  await assert.rejects(composeVariables(printing("not json"), server, {}), /could not be read/);
  await assert.rejects(composeVariables(printing(JSON.stringify({ services: { mc: { environment: ["A=1"] } } })), server, {}), /names no variables/);
});

test("a container's variables are kept as digests; a value only of those that may be shown", () => {
  const kept = keptVariables([`RCON_PASSWORD=${PASSWORD}`, "VIEW_DISTANCE=10", "PATH=/usr/bin", "ODD", "=x", "SEED=a=b"]);
  assert.deepEqual([...kept.keys()], ["RCON_PASSWORD", "VIEW_DISTANCE", "PATH", "SEED"]);
  assert.deepEqual(kept.get("VIEW_DISTANCE"), { digest: variableDigest("10"), value: "10" });
  assert.equal(kept.get("SEED")?.value, "a=b");
  assert.equal(kept.get("RCON_PASSWORD")?.value, null);
  assert.equal(kept.get("PATH")?.value, null);
  assert.ok(![...kept.values()].some((v) => JSON.stringify(v).includes(PASSWORD)));
  assert.notEqual(variableDigest("10"), variableDigest("12"));

  const changes = variableChanges(kept, new Map([["VIEW_DISTANCE", "12"], ["RCON_PASSWORD", PASSWORD], ["SEED", "a=b"], ["MEMORY", "2G"], ["NEW_SECRET", "s3cret"]]));
  assert.deepEqual(changes, [
    { name: "VIEW_DISTANCE", from: "10", to: "12", hidden: false },
    { name: "MEMORY", from: null, to: "2G", hidden: false },
    { name: "NEW_SECRET", from: null, to: null, hidden: true }
  ]);
});

test("the test Docker's compose reads every variable of the real compose.yaml", () => {
  // Its line pattern would skip a name with a digit or a value without double quotes: the count is pinned to the file.
  const inFile = COMPOSE.split(/\r?\n/).filter((line) => /^ {6}[A-Za-z0-9_]+:\s/.test(line)).length;
  const read = composeService(BASE);
  assert.equal(Object.keys(read).length, inFile);
  assert.equal(inFile, 17);
  assert.equal(read.VIEW_DISTANCE, "10");
  assert.equal(read.MEMORY, "2560M");
  assert.equal(read.RCON_PASSWORD, PASSWORD);
  assert.throws(() => composeService({ RCON_PASSWORD: PASSWORD }), /required variable MC_EULA is missing a value/);
});
