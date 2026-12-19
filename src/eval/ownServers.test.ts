// fw1: the eval on servers of its own (ownServers.ts): which server an eval runs on, a short scenario's
// lanes, a whole run's world for each run, and the kept worlds.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TEST_SEED } from "../server/pool";
import { MAX_TEST_SERVERS, NoTestServerError, testServer, type ClaimedServer } from "../server/testServers";
import { NO_USAGE } from "./agents/agent";
import { configForTestServer, describeServer, type EvalConfig } from "./config";
import { DEFAULT_KEEP_WORLDS, givenClaim, givenRefusal, givenServer, keepWorldsSetting, keptWorlds, namedServer, namedWorldSeed, noDockerProgram, pruneWorlds, runOnOwnServers, traceOfSeed, worldPathOf, worldsToPrune, type OwnServersDeps, type OwnServersJob } from "./ownServers";
import { findScenario } from "./scenarios";
import type { WorldTry } from "./spawnBiomes";
import type { RunResult } from "./summary";
import type { WorkerTask } from "./worker";

function scratch(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "fw1-eval-"));
}

interface World {
  /** Every claim: its seed, difficulty, keep, the slot it got. */
  claims: Array<{ seed: string; difficulty: string; keep: boolean; t: number }>;
  /** Every release: the slot and where its world was to be kept. */
  releases: Array<{ t: number; keepWorldAt?: string }>;
  tasks: WorkerTask[];
  log: string[];
  /** Slots held now. */
  held: Set<number>;
  /** The most servers at once. */
  most: number;
  /** fw3: what each claim asked to be kept if the eval is gone. */
  ifGone: Array<{ keepWorldAt?: string; note?: Record<string, unknown> } | undefined>;
  /** rec1: what each claim was told to record. */
  records: Array<{ mode: string } | undefined>;
}

function deps(o: { slots?: number; outcome?: (task: WorkerTask) => RunResult["outcome"]; stopAfter?: number; env?: NodeJS.ProcessEnv; reuse?: boolean } = {}): { deps: OwnServersDeps; world: World } {
  const world: World = { claims: [], releases: [], tasks: [], log: [], held: new Set(), most: 0, ifGone: [], records: [] };
  const slots = o.slots ?? 8;
  const d: OwnServersDeps = {
    env: o.env ?? {},
    log: (line) => world.log.push(line),
    stopping: () => o.stopAfter !== undefined && world.tasks.length >= o.stopAfter,
    claim: async (seed, difficulty, keep, ifGone, record): Promise<ClaimedServer> => {
      world.ifGone.push(ifGone);
      world.records.push(record);
      const t = Array.from({ length: slots }, (_, i) => i + 1).find((n) => !world.held.has(n));
      if (t === undefined) throw new NoTestServerError(`no room for a test server: ${world.held.size} server(s) are up`);
      world.held.add(t);
      world.most = Math.max(world.most, world.held.size);
      world.claims.push({ seed, difficulty, keep, t });
      return {
        server: testServer(t),
        seed,
        reused: o.reuse === true,
        release: async (r = {}) => {
          world.held.delete(t);
          world.releases.push({ t, ...(r.keepWorldAt !== undefined ? { keepWorldAt: r.keepWorldAt } : {}) });
          if (r.keepWorldAt === undefined) return { world: null };
          fs.mkdirSync(r.keepWorldAt, { recursive: true });
          fs.writeFileSync(path.join(r.keepWorldAt, "level.dat"), seed);
          return { world: r.keepWorldAt };
        }
      };
    },
    work: async (task) => {
      world.tasks.push(task);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { scenario: task.scenario, agent: task.agent, run: task.run, outcome: o.outcome?.(task) ?? "success", seconds: 1, deaths: 0, usage: NO_USAGE, detail: "", origin: null, tracePath: task.tracePath, server: null };
    }
  };
  return { deps: d, world };
}

function job(o: Partial<OwnServersJob> & { outDir: string }): OwnServersJob {
  return {
    scenario: { id: "t1-wooden-pickaxe" },
    agent: { name: "brain" },
    runs: 1,
    lanes: 1,
    name: "eval",
    keep: false,
    origin: () => undefined,
    tracePath: (run) => path.join(o.outDir, `run-${String(run).padStart(2, "0")}.jsonl`),
    line: (result) => `run ${result.run}: ${result.outcome}`,
    ...o
  };
}

test("fw1: an eval makes its own servers unless one is named: MC_SERVER, a port in the shell, another host, --resume", () => {
  assert.equal(namedServer({ env: {}, dotenv: {}, host: "127.0.0.1", resume: false }), null);
  assert.equal(namedServer({ env: { MC_SERVER: "" }, dotenv: { MC_SERVER: "" }, host: "localhost", resume: false }), null);
  // .env's own port line names nothing: every .env carried one.
  assert.equal(namedServer({ env: { MC_PORT: "25565" }, dotenv: { MC_PORT: "25565" }, host: "127.0.0.1", resume: false }), null);
  assert.equal(namedServer({ env: { MC_SERVER: "3" }, dotenv: {}, host: "127.0.0.1", resume: false }), "MC_SERVER=3");
  assert.equal(namedServer({ env: { MC_SERVER: "3" }, dotenv: { MC_SERVER: "3" }, host: "127.0.0.1", resume: false }), "MC_SERVER=3");
  assert.equal(namedServer({ env: { MC_PORT: "25566" }, dotenv: {}, host: "127.0.0.1", resume: false }), "MC_PORT or RCON_PORT in the shell");
  assert.equal(namedServer({ env: {}, dotenv: {}, host: "192.168.1.20", resume: false }), "MC_HOST=192.168.1.20");
  assert.equal(namedServer({ env: {}, dotenv: {}, host: "127.0.0.1", resume: true }), "--resume");
});

test("fw1: no docker program at all (the box) is told apart from a Docker that does not answer", async () => {
  const missing = Object.assign(new Error("spawn docker ENOENT"), { code: "ENOENT" });
  assert.equal(await noDockerProgram(async () => Promise.reject(missing)), true);
  assert.equal(await noDockerProgram(async () => Promise.reject(new Error("Cannot connect to the Docker daemon"))), false);
  assert.equal(await noDockerProgram(async () => ({ stdout: "28.0.1\n", stderr: "" })), false);
});

test("fw1: the whole runs are the scenarios with a world of their own; the others keep their start by command", () => {
  assert.equal(findScenario("z1-dragon-from-nothing")?.freshWorld, true);
  assert.equal(findScenario("z1-first-100")?.freshWorld, true);
  assert.equal(findScenario("t1-wooden-pickaxe")?.freshWorld, undefined);
});

test("fw1: a test server in the eval's settings: its ports, no pool number, its name in the messages", () => {
  const base: EvalConfig = { mcHost: "127.0.0.1", mcPort: 25565, mcVersion: "auto", rconHost: "127.0.0.1", rconPort: 25575, rconPassword: "p", botUsername: "EvalBot", server: 1, serverSource: "default" };
  const on = configForTestServer(base, 2);
  assert.deepEqual([on.mcPort, on.rconPort, on.server, on.serverSource], [25802, 25902, null, "test server 2"]);
  assert.equal(describeServer(on), "test server 2 (127.0.0.1:25802)");
  assert.equal(describeServer(base), "server 1 (127.0.0.1:25565)");
  assert.equal(describeServer({ server: null, mcHost: "10.0.0.5", mcPort: 25565 }), "10.0.0.5:25565");
});

test("fw1: a short scenario: each lane makes one server of the tests' seed, runs its share there and gives it back once", async () => {
  const outDir = scratch();
  const { deps: d, world } = deps({ env: { MC_DIFFICULTY: "Peaceful" } });
  const origins = new Map([[1, { x: 0, z: 0 }], [2, { x: 512, z: 0 }]]);
  const { results, code } = await runOnOwnServers(job({ outDir, runs: 5, lanes: 2, origin: (run) => origins.get(run) }), d);
  assert.equal(code, 0);
  assert.deepEqual(results.map((r) => r.run), [1, 2, 3, 4, 5]);
  assert.equal(world.claims.length, 2);
  assert.ok(world.claims.every((c) => c.seed === TEST_SEED && c.difficulty === "peaceful" && c.keep === false));
  assert.equal(world.most, 2);
  assert.deepEqual(world.releases.map((r) => r.keepWorldAt), [undefined, undefined], "no world is kept");
  assert.equal(world.held.size, 0);
  assert.ok(world.tasks.every((t) => t.server === null && (t.testServer === 1 || t.testServer === 2) && t.freshWorldSeed === undefined));
  assert.deepEqual(world.tasks.find((t) => t.run === 2)?.origin, { x: 512, z: 0 });
  assert.equal(world.tasks.find((t) => t.run === 3)?.origin, undefined);
});

test("fw1: a whole run: a server and a seed of its own for every run, the bot told to join as a player, the world kept beside the trace", async () => {
  const outDir = path.join(scratch(), "2026-12-04_z1_brain");
  fs.mkdirSync(outDir, { recursive: true });
  const { deps: d, world } = deps();
  const { results, code } = await runOnOwnServers(job({ outDir, scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 3, lanes: 2, keep: true, origin: () => ({ x: 1, z: 1 }) }), d);
  assert.equal(code, 0);
  assert.equal(results.length, 3);
  assert.equal(world.claims.length, 3, "a server for each run");
  assert.equal(new Set(world.claims.map((c) => c.seed)).size, 3, "a seed of its own each");
  assert.ok(world.claims.every((c) => /^-?\d+$/.test(c.seed) && c.seed !== TEST_SEED && c.keep === false && c.difficulty === "easy"), "--keep does not hold a whole run's server");
  assert.equal(world.most, 2);
  for (const task of world.tasks) {
    const claim = world.claims.find((c) => c.seed === task.freshWorldSeed);
    assert.ok(claim, "the run is told its world's seed");
    assert.equal(task.testServer, claim.t);
    assert.equal(task.origin, undefined, "no start spot: the world's spawn");
    const kept = worldPathOf(outDir, task.run);
    assert.equal(fs.readFileSync(path.join(kept, "level.dat"), "utf8"), claim.seed);
    const note = JSON.parse(fs.readFileSync(`${kept}.json`, "utf8")) as { seed: string; run: number; scenario: string; outcome: string };
    assert.deepEqual([note.seed, note.run, note.scenario, note.outcome], [claim.seed, task.run, "z1-dragon-from-nothing", "success"]);
  }
  assert.deepEqual(world.releases.map((r) => path.basename(r.keepWorldAt ?? "")).sort(), ["run-01.world", "run-02.world", "run-03.world"]);
  assert.equal(world.held.size, 0);
  assert.ok(world.log.some((l) => /run 1: test server \d with a new world of seed -?\d+/.test(l)));
  // fw3: each claim says where the world goes if this eval is killed outright: the same place, noted as aborted.
  assert.deepEqual(world.ifGone.map((g) => path.basename(g?.keepWorldAt ?? "")).sort(), ["run-01.world", "run-02.world", "run-03.world"]);
  assert.ok(world.ifGone.every((g) => g?.note?.outcome === "aborted" && world.claims.some((c) => c.seed === g.note?.seed)));
});

test("rec1: a whole run's server records its players when EVAL_RECORD says so; a short scenario's never", async () => {
  const outDir = path.join(scratch(), "2026-12-08_z1_brain");
  fs.mkdirSync(outDir, { recursive: true });
  const on = deps({ env: { EVAL_RECORD: "players", EVAL_RECORD_PIECE: "30m" } }); // rec3: the piece of before is not read
  await runOnOwnServers(job({ outDir, scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 1 }), on.deps);
  assert.deepEqual(on.world.records, [{ mode: "players" }]);
  assert.ok(on.world.log.some((l) => /it records every player who joins, one file a run/.test(l)));
  assert.ok(on.world.log.some((l) => /was to record its players and left no finished recording/.test(l)), "said when nothing was recorded");

  const off = deps();
  await runOnOwnServers(job({ outDir, scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 1 }), off.deps);
  assert.deepEqual(off.world.records, [undefined]);

  const short = deps({ env: { EVAL_RECORD: "players" } });
  await runOnOwnServers(job({ outDir: scratch(), runs: 1 }), short.deps);
  assert.deepEqual(short.world.records, [undefined], "the tests' world is no run to record");
});

test("seed1: EVAL_WORLD_SEED names the seed of every whole run's new world; a short scenario keeps the tests' seed", async () => {
  const outDir = path.join(scratch(), "2026-12-08_z1_brain");
  fs.mkdirSync(outDir, { recursive: true });
  const named = deps({ env: { EVAL_WORLD_SEED: "-7408924643170951581" } });
  await runOnOwnServers(job({ outDir, scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 3, lanes: 3 }), named.deps);
  assert.deepEqual(named.world.claims.map((c) => c.seed), ["-7408924643170951581", "-7408924643170951581", "-7408924643170951581"], "each run a server of its own, all of one seed");
  assert.deepEqual(named.world.tasks.map((t) => t.freshWorldSeed), ["-7408924643170951581", "-7408924643170951581", "-7408924643170951581"]);
  assert.ok(named.world.log.some((l) => /a new world of seed -7408924643170951581 \(the seed named with EVAL_WORLD_SEED\)/.test(l)));

  const drawn = deps();
  await runOnOwnServers(job({ outDir, scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 2, lanes: 2 }), drawn.deps);
  assert.notEqual(drawn.world.claims[0].seed, drawn.world.claims[1].seed, "unset: a seed drawn for each run, as before");

  const short = deps({ env: { EVAL_WORLD_SEED: "42" } });
  await runOnOwnServers(job({ outDir: scratch(), runs: 1 }), short.deps);
  assert.deepEqual(short.world.claims.map((c) => c.seed), [TEST_SEED], "a test's world is the tests'");

  const bad = deps({ env: { EVAL_WORLD_SEED: "my world" } });
  await assert.rejects(runOnOwnServers(job({ outDir, scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 1 }), bad.deps), /EVAL_WORLD_SEED must be a world seed in digits/);
  assert.equal(bad.world.claims.length, 0, "no server made for a seed that is no number");
  assert.equal(namedWorldSeed({}), null);
  assert.equal(namedWorldSeed({ EVAL_WORLD_SEED: " 12345 " }), "12345");
});

test("fw3: a short scenario's claim asks for nothing to be kept when the eval is gone", async () => {
  const { deps: d, world } = deps();
  await runOnOwnServers(job({ outDir: scratch(), runs: 2 }), d);
  assert.deepEqual(world.ifGone, [undefined]);
});

test("fw3: a server given to the eval (the supervisor made it): read from the environment, used as it is and left standing, and what cannot run on one server is refused", async () => {
  assert.equal(givenServer({}), null);
  assert.equal(givenServer({ EVAL_GIVEN_SERVER: " " }), null);
  assert.deepEqual(givenServer({ EVAL_GIVEN_SERVER: "3" }), { t: 3, seed: null });
  assert.deepEqual(givenServer({ EVAL_GIVEN_SERVER: "3", EVAL_GIVEN_SEED: "-5021543703708682467" }), { t: 3, seed: "-5021543703708682467" });
  for (const bad of ["0", String(MAX_TEST_SERVERS + 1), "three", "1.5"]) assert.throws(() => givenServer({ EVAL_GIVEN_SERVER: bad }), /EVAL_GIVEN_SERVER must be a test server's number/, bad);
  assert.throws(() => givenServer({ EVAL_GIVEN_SERVER: "3", EVAL_GIVEN_SEED: "mcagent-eval" }), /EVAL_GIVEN_SEED must be a world seed in digits/);

  const whole = { t: 3, seed: "42" };
  const short = { t: 3, seed: null };
  const ok = { fresh: true, runs: 1, lanes: 1, resume: false, origin: false };
  assert.equal(givenRefusal(whole, ok), null);
  assert.equal(givenRefusal(short, { ...ok, fresh: false, runs: 5, origin: true }), null, "a short scenario's runs go one after the other on it");
  assert.match(givenRefusal(whole, { ...ok, resume: true }) ?? "", /--resume/);
  assert.match(givenRefusal(short, { ...ok, fresh: false, lanes: 2 }) ?? "", /no --parallel/);
  assert.match(givenRefusal(short, ok) ?? "", /needs a world made new for it/);
  assert.match(givenRefusal(whole, { ...ok, runs: 2 }) ?? "", /one run per start/);
  assert.match(givenRefusal(whole, { ...ok, origin: true }) ?? "", /--origin has no meaning/);

  // As a claim: the server there, its seed the run's; the release leaves it to whoever made it.
  const claimed = await givenClaim(whole)("ignored", "easy", false);
  assert.deepEqual([claimed.server.t, claimed.seed, claimed.reused], [3, "42", false]);
  assert.deepEqual(await claimed.release({ keepWorldAt: "/nowhere/run-01.world" }), { world: null });
  assert.deepEqual([(await givenClaim(short)("x", "easy", false)).seed, (await givenClaim(short)("x", "easy", false)).reused], [TEST_SEED, true]);

  // A whole run on it: the worker is told the server and the seed, and nothing is kept here (the maker keeps the world).
  const outDir = path.join(scratch(), "given");
  fs.mkdirSync(outDir, { recursive: true });
  const { deps: d, world } = deps();
  const { results } = await runOnOwnServers(job({ outDir, scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 1 }), { ...d, claim: givenClaim(whole) });
  assert.equal(results.length, 1);
  assert.deepEqual([world.tasks[0].testServer, world.tasks[0].freshWorldSeed], [3, "42"]);
  assert.equal(fs.existsSync(worldPathOf(outDir, 1)), false);
});

test("fw3: the trace of a seed: the run-NN.jsonl up to two directories down whose first records name the fresh world's seed", () => {
  const root = scratch();
  const write = (rel: string, text: string): string => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    return file;
  };
  write("2026-12-04_a_brain/run-01.jsonl", `{"t":0,"type":"trace_start"}\n{"t":3,"type":"fresh_world","seed":"111","server":"test server 1"}\n`);
  const b = write("out/2026-12-04_b_brain/run-01.jsonl", `{"t":0,"type":"trace_start"}\n{"t":3,"type":"fresh_world","seed":"222","server":"test server 2"}\n`);
  write("2026-12-04_c_brain/run-01.jsonl", `{"t":0,"type":"run_start","scenario":"t1"}\n{"t":9,"type":"chat","message":"seed 222"}\n`);
  write("2026-12-04_d_brain/notes.jsonl", `{"t":3,"type":"fresh_world","seed":"333"}\n`);
  write("a/b/c/run-01.jsonl", `{"t":3,"type":"fresh_world","seed":"444"}\n`);
  // A kept world's directory is not looked into.
  write("2026-12-04_e_brain/run-01.world/run-01.jsonl", `{"t":3,"type":"fresh_world","seed":"555"}\n`);
  assert.equal(traceOfSeed(root, "222"), b);
  assert.equal(traceOfSeed(root, "22"), null, "the whole seed");
  assert.equal(traceOfSeed(root, "333"), null, "only a run's trace");
  assert.equal(traceOfSeed(root, "444"), null, "two directories down at most");
  assert.equal(traceOfSeed(root, "555"), null);
  assert.equal(traceOfSeed(root, "222", Date.now() + 60_000), null, "not one from before the run");
  assert.equal(traceOfSeed(path.join(root, "nowhere"), "222"), null);
});

test("fw1: no room for a second server: the lane that got none gives its run back, and the other lane does them all", async () => {
  const outDir = scratch();
  const { deps: d, world } = deps({ slots: 1 });
  const { results, code } = await runOnOwnServers(job({ outDir, runs: 4, lanes: 3 }), d);
  assert.equal(code, 0);
  assert.deepEqual(results.map((r) => [r.run, r.outcome]), [[1, "success"], [2, "success"], [3, "success"], [4, "success"]]);
  assert.equal(world.claims.length, 1);
  assert.equal(world.held.size, 0);
});

test("fw1: no server at all: nothing ran, the reason is said and the code is 2", async () => {
  const outDir = scratch();
  const { deps: d, world } = deps({ slots: 0 });
  const { results, code } = await runOnOwnServers(job({ outDir, runs: 2, lanes: 2 }), d);
  assert.deepEqual([results.length, code], [0, 2]);
  assert.ok(world.log.some((l) => /no room for a test server/.test(l)));
});

test("fw1: a run that ends as a harness error or disconnected gives its server back: the next run of the lane gets a new one", async () => {
  const outDir = scratch();
  const { deps: d, world } = deps({ outcome: (task) => (task.run === 1 ? "disconnected" : "success") });
  const { results } = await runOnOwnServers(job({ outDir, runs: 3, lanes: 1 }), d);
  assert.deepEqual(results.map((r) => r.outcome), ["disconnected", "success", "success"]);
  assert.equal(world.claims.length, 2);
  assert.equal(world.releases.length, 2);
  assert.equal(world.held.size, 0);
});

test("fw1: told to stop, no further run starts and every server is given back", async () => {
  const outDir = scratch();
  const { deps: d, world } = deps({ stopAfter: 1 });
  const { results } = await runOnOwnServers(job({ outDir, runs: 3, lanes: 1 }), d);
  assert.equal(world.tasks.length, 1);
  assert.deepEqual(results.map((r) => r.outcome), ["success", "harness_error", "harness_error"]);
  assert.match(results[1].error ?? "", /stopped before this run started/);
  assert.equal(world.held.size, 0);
});

test("fw1: --keep on a short scenario asks for a server that stays", async () => {
  const outDir = scratch();
  const { deps: d, world } = deps({ reuse: true });
  await runOnOwnServers(job({ outDir, runs: 1, keep: true }), d);
  assert.deepEqual(world.claims.map((c) => c.keep), [true]);
  assert.ok(world.log.some((l) => /left up by a run with --keep/.test(l)));
});

test("fw1: the kept worlds: the newest EVAL_KEEP_WORLDS under one output directory stay, older ones go; `all` keeps every one", () => {
  assert.equal(keepWorldsSetting({}), DEFAULT_KEEP_WORLDS);
  assert.equal(keepWorldsSetting({ EVAL_KEEP_WORLDS: "3" }), 3);
  assert.equal(keepWorldsSetting({ EVAL_KEEP_WORLDS: " ALL " }), null);
  assert.throws(() => keepWorldsSetting({ EVAL_KEEP_WORLDS: "many" }));
  assert.deepEqual(worldsToPrune([{ dir: "a", mtimeMs: 1 }, { dir: "b", mtimeMs: 3 }, { dir: "c", mtimeMs: 2 }], 2), ["a"]);
  assert.deepEqual(worldsToPrune([{ dir: "a", mtimeMs: 1 }, { dir: "b", mtimeMs: 3 }], null), []);
  assert.deepEqual(worldsToPrune([{ dir: "a", mtimeMs: 1 }], 0), ["a"]);

  const root = scratch();
  const make = (run: string, name: string, at: number, level = true): string => {
    const dir = path.join(root, run, name);
    fs.mkdirSync(dir, { recursive: true });
    if (level) fs.writeFileSync(path.join(dir, "level.dat"), "x");
    fs.utimesSync(dir, at, at);
    return dir;
  };
  const old = make("2026-12-01_z1_brain", "run-01.world", 1000);
  const mid = make("2026-12-02_z1_brain", "run-01.world", 2000);
  const young = make("2026-12-02_z1_brain", "run-02.world", 3000);
  // Not a kept world: no level.dat, or another name.
  const other = make("2026-12-03_t1_brain", "run-01.world", 500, false);
  const named = make("2026-12-03_t1_brain", "world", 400);
  assert.deepEqual(keptWorlds(root).map((w) => w.dir).sort(), [old, mid, young].sort());
  assert.deepEqual(pruneWorlds(root, { EVAL_KEEP_WORLDS: "all" }), []);
  assert.deepEqual(pruneWorlds(root, { EVAL_KEEP_WORLDS: "2" }), [old]);
  assert.equal(fs.existsSync(old), false);
  for (const dir of [mid, young, other, named]) assert.ok(fs.existsSync(dir), dir);
  // A setting that cannot be read deletes nothing.
  assert.deepEqual(pruneWorlds(root, { EVAL_KEEP_WORLDS: "x" }), []);
  assert.deepEqual(pruneWorlds(path.join(root, "nowhere"), {}), []);
});

/** biome2: a try's world judged by its spawn's biomes, as the runner gives it back. */
function judged(task: WorkerTask, verdict: WorldTry["verdict"]): WorldTry {
  return { try: task.spawnCheck?.try ?? 0, of: task.spawnCheck?.of ?? 0, seed: task.freshWorldSeed ?? "", verdict, spawn: { x: 0, y: 70, z: 0 }, radius: 64, columns: 812, unknown: 0, shares: { desert: 0.9, plains: 0.1 }, avoided: 0.9, groups: { desert: 0.9 } };
}

/** The deps of a whole run whose worker throws a world away while `reject` says so (the runner's part, faked). */
function rejecting(o: Parameters<typeof deps>[0], reject: (task: WorkerTask) => boolean): { deps: OwnServersDeps; world: World } {
  const made = deps(o);
  const work = made.deps.work;
  return {
    world: made.world,
    deps: {
      ...made.deps,
      work: async (task) => {
        const done = await work(task);
        return task.spawnCheck && reject(task) ? { ...done, worldRejected: judged(task, "new_world") } : done;
      }
    }
  };
}

test("biome2: a whole run's world thrown away for its spawn: its server goes with nothing kept, the next try gets a new server and seed, the earlier tries go along", async () => {
  const outDir = path.join(scratch(), "2026-12-15_z1_brain");
  fs.mkdirSync(outDir, { recursive: true });
  const named = "-7408924643170951581";
  const { deps: d, world } = rejecting({ env: { EVAL_WORLD_SEED: named } }, (task) => (task.spawnCheck?.try ?? 0) < 3);
  const { results, code } = await runOnOwnServers(job({ outDir, scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 1, spawnCheck: true }), d);
  assert.equal(code, 0);
  assert.equal(results.length, 1, "one run, played in the third world");
  assert.equal(results[0].worldRejected, undefined);
  assert.equal(world.claims.length, 3);
  assert.equal(world.claims[0].seed, named, "the first world is the one named");
  assert.equal(new Set(world.claims.map((c) => c.seed)).size, 3, "a world after one thrown away is drawn anew");
  assert.deepEqual(world.tasks.map((t) => [t.spawnCheck?.try, t.spawnCheck?.of, t.spawnCheck?.earlier.map((w) => w.seed)]), [
    [1, 5, []],
    [2, 5, [world.claims[0].seed]],
    [3, 5, [world.claims[0].seed, world.claims[1].seed]]
  ]);
  assert.deepEqual(world.tasks.map((t) => t.freshWorldSeed), world.claims.map((c) => c.seed));
  assert.deepEqual(world.releases.map((r) => (r.keepWorldAt ? path.basename(r.keepWorldAt) : null)), [null, null, "run-01.world"], "only the world played is kept");
  assert.equal(world.held.size, 0);
  const note = JSON.parse(fs.readFileSync(`${worldPathOf(outDir, 1)}.json`, "utf8")) as { seed: string; worldsThrownAway: Array<{ seed: string; avoided: number; groups: Record<string, number> }> };
  assert.equal(note.seed, world.claims[2].seed, "the note names the seed played");
  assert.deepEqual(note.worldsThrownAway.map((w) => w.seed), [world.claims[0].seed, world.claims[1].seed]);
  assert.deepEqual(note.worldsThrownAway[0].groups, { desert: 0.9 });
  assert.equal(world.log.filter((l) => /the world of seed -?\d+ is thrown away: 90 % of the ground within 64 of the spawn is of the biomes avoided \(desert\)/.test(l)).length, 2);
  assert.ok(world.log.some((l) => l.includes("(world 3 of at most 5: its spawn's biomes are judged first)")));
});

test("biome2: five worlds at most; the eval stopped after one thrown away leaves the run unstarted with no server held", async () => {
  const outDir = path.join(scratch(), "2026-12-15_z1_brain");
  fs.mkdirSync(outDir, { recursive: true });
  // The runner plays the last try whatever it holds (spawnVerdict's play_last): here every try but the last is thrown away.
  const most = rejecting({}, (task) => (task.spawnCheck?.try ?? 0) < (task.spawnCheck?.of ?? 0));
  await runOnOwnServers(job({ outDir, scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 1, spawnCheck: true }), most.deps);
  assert.equal(most.world.claims.length, 5);
  assert.equal(most.world.tasks.at(-1)?.spawnCheck?.earlier.length, 4);

  const stopped = rejecting({ stopAfter: 1 }, () => true);
  const { results } = await runOnOwnServers(job({ outDir: path.join(scratch(), "stopped"), scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 1, spawnCheck: true }), stopped.deps);
  assert.equal(stopped.world.claims.length, 1);
  assert.deepEqual(stopped.world.releases, [{ t: stopped.world.claims[0].t }], "given back, nothing kept");
  assert.equal(results[0].outcome, "harness_error");
  assert.match(results[0].error ?? "", /stopped while a new world was made/);
  assert.equal(stopped.world.held.size, 0);
});

test("biome2: no check unless asked, and none for a short scenario", async () => {
  const off = deps();
  await runOnOwnServers(job({ outDir: scratch(), scenario: { id: "z1-dragon-from-nothing", freshWorld: true }, runs: 1 }), off.deps);
  assert.equal(off.world.tasks[0].spawnCheck, undefined);
  const short = deps();
  await runOnOwnServers(job({ outDir: scratch(), runs: 1, spawnCheck: true }), short.deps);
  assert.equal(short.world.tasks[0].spawnCheck, undefined);
});
