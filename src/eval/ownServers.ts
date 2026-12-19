// fw1 (the owner, 2026-12-04): the eval on servers it makes for itself (src/server/testServers.ts).
//
// Before fw1 every eval ran on a pool server as it was: the world of all the runs before, a seed that never
// changed, the bot cleared and set down somewhere by command. The owner: "I see no reason why a new world
// isn't simply always taken for each run", and of a whole run: "like a completely normal player into a
// random seed world that has never been loaded before".
//
// - A scenario of the short kind (a kit, a start by command, `locate`, an arena): each lane makes one server
//   with a new world of the tests' seed, runs its share of the runs there, and deletes it. Their starts are
//   by command as before; what is new is that the world is the eval's own.
// - A whole run (Scenario.freshWorld): each run makes its own server with a new world of a seed drawn for it,
//   the bot joins as a player does (no command), and when the run ends the server goes and its world is kept
//   beside the trace (`run-NN.world`), for looking at where it ended. The oldest kept worlds under the same
//   output directory are deleted past EVAL_KEEP_WORLDS (default 10; `all` keeps every one).
//
// Each run is a process of its own (worker.ts), as with --parallel before. This process only makes and
// removes the servers, so it stays until every server is gone, also after Ctrl-C.
//
// Not here: a run on a server the owner names (MC_SERVER, ports in the shell, --resume, another host) goes
// the way it went before (cli.ts), and so does an eval where there is no docker program at all: the box.
import { fork, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { mainCheckout, systemDocker, type DockerRun } from "../server/dockerPool";
import { TEST_SEED, portsPinned } from "../server/pool";
import { besideWorld, recordSetting, recordingsIn, type RecordSetting } from "../server/replayRecording";
import { startGuard } from "../server/testServerGuard";
import { NoTestServerError, claimTestServer, randomSeed, type ClaimOptions, type ClaimedServer, type GuardStarter } from "../server/testServers";
import { isTestSlot, testServer } from "../server/testSlots";
import { spawnRulesOf, type WorldTry } from "./spawnBiomes";
import type { RunResult } from "./summary";
import { unstartedResult, type WorkerMessage, type WorkerTask } from "./worker";

/** How many whole runs' worlds are kept under one output directory when EVAL_KEEP_WORLDS says nothing. */
export const DEFAULT_KEEP_WORLDS = 10;
const WORLD_DIR = /^run-\d+\.world$/;

export interface OwnServersJob {
  scenario: { id: string; freshWorld?: boolean };
  agent: { name: string };
  runs: number;
  /** Runs side by side (--parallel), each on a server of its own. */
  lanes: number;
  outDir: string;
  /** The job, for the servers' locks. */
  name: string;
  /** --keep: a short scenario's server stays up for the next eval with --keep. */
  keep: boolean;
  origin(run: number): { x: number; z: number } | undefined;
  tracePath(run: number): string;
  line(result: RunResult): string;
  /**
   * biome2 (spawnBiomes.ts, EVAL_SPAWN_CHECK): a whole run's spawn is judged by its biomes before the agent starts, and a
   * world thrown away is followed by a new server with a new seed, SPAWN_RULES.tries worlds at most. Not on a server
   * that was given (fw3): its world is the only one.
   */
  spawnCheck?: boolean;
}

export interface OwnServersDeps {
  /** `ifGone` (fw3): for the server's guard, where a whole run's world goes when this eval is killed outright. */
  /** `record` (rec1): a whole run's server records every player who joins (EVAL_RECORD=players). */
  claim(seed: string, difficulty: string, keep: boolean, ifGone?: ClaimOptions["ifGone"], record?: RecordSetting): Promise<ClaimedServer>;
  work(task: WorkerTask): Promise<RunResult>;
  log(line: string): void;
  /** True once the job is told to stop (Ctrl-C, a kill): no further run starts. */
  stopping(): boolean;
  env: NodeJS.ProcessEnv;
}

/**
 * fw1: what names the server of this eval, or null when nothing does and the eval makes its own (ownServers.ts):
 * MC_SERVER (the shell's or .env's), a port set in the shell, a host that is not this machine, or --resume
 * (a run goes on in the world it was in).
 */
export function namedServer(o: { env: Record<string, string | undefined>; dotenv: Record<string, string>; host: string; resume: boolean }): string | null {
  if (o.resume) return "--resume";
  if ((o.env.MC_SERVER ?? "").trim() !== "") return `MC_SERVER=${(o.env.MC_SERVER ?? "").trim()}`;
  if (portsPinned(o.env, o.dotenv)) return "MC_PORT or RCON_PORT in the shell";
  if (!["127.0.0.1", "localhost", "::1"].includes(o.host.trim().toLowerCase())) return `MC_HOST=${o.host}`;
  return null;
}

/**
 * No docker program here at all: the box (docker/agent.Dockerfile has none, and no socket). The eval cannot
 * make a server there and runs on the pool server the host started, as it did before fw1. A Docker that is
 * installed and does not answer is not this case: claimTestServer says that as an error.
 */
export async function noDockerProgram(docker: DockerRun = systemDocker): Promise<boolean> {
  try {
    await docker(["version", "--format", "{{.Client.Version}}"]);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

/** fw3: the test server another process made for this eval and takes down after it (the supervisor, for a run of the Control page). */
export const GIVEN_SERVER_ENV = "EVAL_GIVEN_SERVER";
/** fw3: that server's world was made new for the run with this seed. */
export const GIVEN_SEED_ENV = "EVAL_GIVEN_SEED";

export interface GivenServer {
  t: number;
  /** The seed of a world made new for one whole run, or null for a server of the tests' seed. */
  seed: string | null;
}

/**
 * seed1: the seed of every whole run's new world, when the owner names one. The owner, 2026-12-08: "but for
 * the next tests then use the same world again, reset, to analyse differences in
 * personalities". A world of the same seed is the same land, structures and spawn; each run
 * still gets a server and a world of its own, made new. Unset, a whole run's seed is drawn (fw1).
 */
export const WORLD_SEED_ENV = "EVAL_WORLD_SEED";

/** The seed the owner named for the whole runs' worlds, or null. Throws on one that is no number. */
export function namedWorldSeed(env: Record<string, string | undefined>): string | null {
  const seed = (env[WORLD_SEED_ENV] ?? "").trim();
  if (seed === "") return null;
  if (!/^-?\d{1,19}$/.test(seed)) throw new Error(`${WORLD_SEED_ENV} must be a world seed in digits, got "${seed}"`);
  return seed;
}

/** The server this eval was given, or null. Throws when the variables are there and say no server. */
export function givenServer(env: Record<string, string | undefined>): GivenServer | null {
  const raw = (env[GIVEN_SERVER_ENV] ?? "").trim();
  if (raw === "") return null;
  const t = Number(raw);
  if (!/^\d$/.test(raw) || !isTestSlot(t)) throw new Error(`${GIVEN_SERVER_ENV} must be a test server's number, got "${raw}"`);
  const seed = (env[GIVEN_SEED_ENV] ?? "").trim();
  if (seed !== "" && !/^-?\d{1,20}$/.test(seed)) throw new Error(`${GIVEN_SEED_ENV} must be a world seed in digits`);
  return { t, seed: seed === "" ? null : seed };
}

/** Why this eval cannot run on the one server it was given, or null. */
export function givenRefusal(given: GivenServer, o: { fresh: boolean; runs: number; lanes: number; resume: boolean; origin: boolean }): string | null {
  if (o.resume) return "--resume goes on in the world a run was in; this eval was given a server made new for it";
  if (o.lanes > 1) return "this eval was given one server: its runs go one after the other (no --parallel)";
  if (o.fresh && given.seed === null) return "a whole run needs a world made new for it, and the server this eval was given is of the tests' seed";
  if (o.fresh && o.runs > 1) return "a whole run needs a world of its own, and this eval was given one server: one run per start";
  if (o.fresh && o.origin) return "--origin has no meaning for a whole run in a world of its own: the bot starts at the world's spawn";
  return null;
}

/**
 * The given server as a claim: it is there already and stays when the eval is done with it. Whoever made
 * it holds its lock, takes it down and keeps the world (the supervisor: src/supervisor/runs.ts).
 */
export function givenClaim(given: GivenServer): OwnServersDeps["claim"] {
  return async () => ({ server: testServer(given.t), seed: given.seed ?? TEST_SEED, reused: given.seed === null, release: async () => ({ world: null }) });
}

/**
 * The trace of the whole run that played in the world of this seed, under a directory of traces:
 * `run-NN.jsonl` one or two directories down, whose first records say `fresh_world` with the seed. For
 * the one who made the world and keeps it beside the trace without having chosen where the trace went.
 */
export function traceOfSeed(runsRoot: string, seed: string, notBeforeMs = 0): string | null {
  const needle = `"seed":"${seed}"`;
  const look = (dir: string, depth: number): string | null => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return null;
    }
    for (const e of entries) {
      const at = path.join(dir, e.name);
      if (e.isDirectory() && depth > 0 && !WORLD_DIR.test(e.name)) {
        const found = look(at, depth - 1);
        if (found) return found;
      } else if (e.isFile() && /^run-\d+\.jsonl$/.test(e.name)) {
        try {
          if (fs.statSync(at).mtimeMs < notBeforeMs) continue;
          const fd = fs.openSync(at, "r");
          const head = Buffer.alloc(65536);
          const read = fs.readSync(fd, head, 0, head.length, 0);
          fs.closeSync(fd);
          const text = head.subarray(0, read).toString("utf8");
          if (text.includes('"type":"fresh_world"') && text.includes(needle)) return at;
        } catch {
          continue;
        }
      }
    }
    return null;
  };
  return look(runsRoot, 2);
}

/** Where a whole run's world is kept: beside its trace. */
export function worldPathOf(outDir: string, run: number): string {
  return path.join(outDir, `run-${String(run).padStart(2, "0")}.world`);
}

/** EVAL_KEEP_WORLDS read: a count, or null for `all`. */
export function keepWorldsSetting(env: NodeJS.ProcessEnv): number | null {
  const raw = (env.EVAL_KEEP_WORLDS ?? "").trim().toLowerCase();
  if (raw === "") return DEFAULT_KEEP_WORLDS;
  if (raw === "all") return null;
  if (!/^\d+$/.test(raw)) throw new Error(`EVAL_KEEP_WORLDS must be a number or "all", got "${raw}"`);
  return Number(raw);
}

/** Of the kept worlds (path and time), the ones past the newest `keep`. */
export function worldsToPrune(worlds: ReadonlyArray<{ dir: string; mtimeMs: number }>, keep: number | null): string[] {
  if (keep === null) return [];
  return [...worlds].sort((a, b) => b.mtimeMs - a.mtimeMs).slice(keep).map((w) => w.dir);
}

/** The whole runs' worlds kept under an output root: `<root>/<run directory>/run-NN.world` with a level.dat in it. */
export function keptWorlds(outRoot: string): Array<{ dir: string; mtimeMs: number }> {
  const found: Array<{ dir: string; mtimeMs: number }> = [];
  let runDirs: fs.Dirent[];
  try {
    runDirs = fs.readdirSync(outRoot, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const runDir of runDirs) {
    if (!runDir.isDirectory()) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(outRoot, runDir.name), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory() || !WORLD_DIR.test(e.name)) continue;
      const dir = path.join(outRoot, runDir.name, e.name);
      try {
        if (!fs.statSync(path.join(dir, "level.dat")).isFile()) continue;
        found.push({ dir, mtimeMs: fs.statSync(dir).mtimeMs });
      } catch {
        continue;
      }
    }
  }
  return found;
}

/** Deletes the kept worlds past the setting; returns what went. Never throws: a world left over is no failed run. */
export function pruneWorlds(outRoot: string, env: NodeJS.ProcessEnv): string[] {
  try {
    const gone = worldsToPrune(keptWorlds(outRoot), keepWorldsSetting(env));
    for (const dir of gone) fs.rmSync(dir, { recursive: true, force: true });
    return gone;
  } catch {
    return [];
  }
}

/** What a kept world is, written beside it (`run-NN.world.json`), so the directory says where it is from. Never throws. */
export function noteWorld(worldDir: string, what: Record<string, unknown>): void {
  try {
    fs.writeFileSync(`${worldDir}.json`, `${JSON.stringify(what, null, 2)}\n`);
  } catch {
    // The world is kept all the same.
  }
}

/** The runs on servers of the eval's own: `lanes` at a time. */
export async function runOnOwnServers(job: OwnServersJob, deps: OwnServersDeps): Promise<{ results: RunResult[]; code: number }> {
  const fresh = job.scenario.freshWorld === true;
  const difficulty = (deps.env.MC_DIFFICULTY ?? "").trim().toLowerCase() || "easy";
  // rec1: only a whole run is recorded: its server is one run's, so "every player" is that run's bots.
  const record = fresh ? recordSetting(deps.env) : undefined;
  const recording = record?.mode === "players" ? record : undefined;
  // seed1: read before a server is made, so a seed that is no number costs nothing.
  const named = fresh ? namedWorldSeed(deps.env) : null;
  const spawnCheck = fresh && job.spawnCheck === true;
  const tries = spawnRulesOf(deps.env).tries;
  const queue = Array.from({ length: job.runs }, (_, i) => i + 1);
  const results: RunResult[] = [];
  const reasons: string[] = [];
  const task = (run: number): Pick<WorkerTask, "scenario" | "agent" | "run" | "tracePath"> => ({ scenario: job.scenario.id, agent: job.agent.name, run, tracePath: job.tracePath(run) });

  const lane = async (): Promise<void> => {
    let held: ClaimedServer | null = null;
    try {
      for (let run = queue.shift(); run !== undefined; run = queue.shift()) {
        if (deps.stopping()) {
          results.push(unstartedResult(task(run), undefined, "the eval was stopped before this run started"));
          continue;
        }
        /** biome2: the worlds of this run thrown away for their spawn's biomes, in order. */
        const thrownAway: WorldTry[] = [];
        let result: RunResult | null = null;
        while (result === null) {
          if (!held) {
            // A whole run's world is a random seed's, or the one the owner named for all of them (seed1); a short
            // scenario is a test, on the tests' seed (21h keeps it so). biome2: a world after one thrown away is always
            // drawn anew, also where the first was named.
            const seed = fresh ? (thrownAway.length === 0 ? (named ?? randomSeed()) : randomSeed()) : TEST_SEED;
            try {
              // fw3: a whole run's world is kept beside its trace even when this process is killed outright (the server's guard).
              const ifGone = fresh ? { keepWorldAt: worldPathOf(job.outDir, run), note: { scenario: job.scenario.id, agent: job.agent.name, run, seed, outcome: "aborted", why: "the eval's process was gone before the run ended", trace: job.tracePath(run) } } : undefined;
              held = await deps.claim(seed, difficulty, job.keep && !fresh, ifGone, recording);
            } catch (error) {
              if (!(error instanceof NoTestServerError)) throw error;
              // No server for this lane: its run goes back for the lanes that have one.
              reasons.push(error.message);
              queue.unshift(run);
              return;
            }
            deps.log(
              fresh
                ? `run ${run}: test server ${held.server.t} with a new world of seed ${held.seed}${named && thrownAway.length === 0 ? ` (the seed named with ${WORLD_SEED_ENV})` : ""}${spawnCheck ? ` (world ${thrownAway.length + 1} of at most ${tries}: its spawn's biomes are judged first)` : ""} (ports ${held.server.gamePort} and ${held.server.rconPort})${recording ? "; it records every player who joins, one file a run" : ""}`
                : `test server ${held.server.t}${held.reused ? " (left up by a run with --keep)" : ` with a new world of the tests' seed`} (ports ${held.server.gamePort} and ${held.server.rconPort})`
            );
          }
          const origin = fresh ? undefined : job.origin(run);
          const check = spawnCheck ? { try: thrownAway.length + 1, of: tries, earlier: [...thrownAway] } : undefined;
          const done: RunResult = await deps.work({ ...task(run), server: null, testServer: held.server.t, ...(origin ? { origin } : {}), ...(fresh ? { freshWorldSeed: held.seed } : {}), ...(check ? { spawnCheck: check } : {}) });
          if (!done.worldRejected) {
            result = done;
            break;
          }
          // biome2: the world is thrown away (its server and data go, nothing kept), and the next try gets a new one.
          thrownAway.push(done.worldRejected);
          deps.log(`run ${run}: the world of seed ${done.worldRejected.seed} is thrown away: ${Math.round(done.worldRejected.avoided * 100)} % of the ground within ${done.worldRejected.radius} of the spawn is of the biomes avoided${Object.keys(done.worldRejected.groups).length > 0 ? ` (${Object.keys(done.worldRejected.groups).join(", ").replaceAll("_", " ")})` : ""}`);
          await held.release();
          held = null;
          if (deps.stopping()) result = unstartedResult(task(run), undefined, "the eval was stopped while a new world was made for the run");
        }
        results.push(result);
        deps.log(job.line(result));
        // biome2: no server is held after a world thrown away when the eval was stopped before the next one.
        if (fresh && held) {
          const at = worldPathOf(job.outDir, run);
          const seed = held.seed;
          const { world } = await held.release({ keepWorldAt: at });
          held = null;
          if (world) {
            noteWorld(world, { scenario: job.scenario.id, agent: job.agent.name, run, seed, outcome: result.outcome, trace: result.tracePath, ...(thrownAway.length > 0 ? { worldsThrownAway: thrownAway.map((w) => ({ seed: w.seed, avoided: w.avoided, groups: w.groups })) } : {}) });
            deps.log(`run ${run}: its world (seed ${seed}) is kept in ${world}`);
            const replays = recordingsIn(besideWorld(world, "replay"));
            if (replays.length > 0) deps.log(`run ${run}: ${replays.length} recording${replays.length === 1 ? "" : "s"} (${(replays.reduce((sum, r) => sum + r.bytes, 0) / 1e6).toFixed(1)} MB) kept in ${besideWorld(world, "replay")}`);
            else if (recording) deps.log(`run ${run}: the server was to record its players and left no finished recording (${besideWorld(world, "replay")})`);
            for (const gone of pruneWorlds(path.dirname(job.outDir), deps.env)) deps.log(`an older run's world deleted: ${gone} (EVAL_KEEP_WORLDS)`);
          }
        } else if (!fresh && held && (result.outcome === "harness_error" || result.outcome === "disconnected")) {
          // The server may be what failed: the next run of this lane gets a new one.
          await held.release();
          held = null;
        }
      }
    } finally {
      if (held) await held.release();
    }
  };

  const lanes = Math.max(1, Math.min(job.lanes, job.runs));
  await Promise.all(Array.from({ length: lanes }, () => lane()));
  for (const run of queue.splice(0)) results.push(unstartedResult(task(run), undefined, `no server for the run: ${reasons[reasons.length - 1] ?? "none could be made"}`));
  if (results.every((r) => r.outcome === "harness_error" && r.seconds === 0) && reasons.length > 0) {
    for (const reason of new Set(reasons)) deps.log(reason);
    return { results: [], code: 2 };
  }
  return { results: results.sort((a, b) => a.run - b.run), code: 0 };
}

/** One run's process, started: the child whose output is shown and whose end is the run's, and where its result is found then. */
export interface StartedRun {
  child: ChildProcess;
  /** The run's result once the child has ended, or null when it left none. */
  result(): RunResult | null;
}
export type RunStarter = (task: WorkerTask) => StartedRun;

/** A run as a process of this machine (worker.ts by fork): the task and the result over its channel. */
export const forkedRun: RunStarter = (task) => {
  const child = fork(path.join(__dirname, "worker.ts"), [], { stdio: ["ignore", "pipe", "pipe", "ipc"] });
  let result: RunResult | null = null;
  child.on("message", (message: WorkerMessage) => {
    if (message.type === "result") result = message.result;
  });
  child.send(task);
  return { child, result: () => result };
};

/**
 * The real thing: servers through Docker, one claim after the other (each counts Docker's memory before it
 * makes its server), each run in a process of its own, and a stop (Ctrl-C, a kill) that ends the runs and
 * still takes the servers down. `start`: where a run's process runs (fw2: in the box, boxRuns.ts).
 */
export async function systemDeps(jobName: string, host: string, docker: DockerRun = systemDocker, start: RunStarter = forkedRun, guard: GuardStarter | undefined = startGuard): Promise<OwnServersDeps> {
  const root = await mainCheckout();
  let stopping = false;
  const children = new Set<ChildProcess>();
  // Ctrl-C reaches the runs' processes through the terminal; a kill of this process is passed on to them.
  process.on("SIGINT", () => {
    stopping = true;
  });
  process.on("SIGTERM", () => {
    stopping = true;
    for (const child of children) child.kill("SIGTERM");
  });
  let turn: Promise<unknown> = Promise.resolve();
  return {
    env: process.env,
    log: (line) => console.log(line),
    stopping: () => stopping,
    claim: (seed, difficulty, keep, ifGone, record) => {
      const mine = turn.then(() => claimTestServer(docker, root, process.env, { job: jobName, seed, difficulty, keep, host, guard, ...(ifGone ? { ifGone } : {}), ...(record ? { record } : {}) }));
      turn = mine.catch(() => undefined);
      return mine;
    },
    work: (task) =>
      new Promise((resolve) => {
        let started: StartedRun;
        try {
          started = start(task);
        } catch (error) {
          resolve(unstartedResult(task, null, `the run's process could not be started: ${error instanceof Error ? error.message : String(error)}`));
          return;
        }
        const child = started.child;
        children.add(child);
        const prefix = `[run ${task.run} test server ${task.testServer}] `;
        const relay = (stream: NodeJS.ReadableStream | null, out: NodeJS.WriteStream): void => {
          let rest = "";
          stream?.on("data", (chunk: Buffer) => {
            const lines = (rest + chunk.toString("utf8")).split("\n");
            rest = lines.pop() ?? "";
            // Node's own warning about tsx's loader hooks says nothing about the run.
            for (const line of lines) if (line && !/DEP0205|module\.register\(\)|--trace-deprecation/.test(line)) out.write(`${prefix}${line}\n`);
          });
        };
        relay(child.stdout, process.stdout);
        relay(child.stderr, process.stderr);
        child.on("error", (error) => {
          children.delete(child);
          resolve(unstartedResult(task, null, `the run's process could not be started: ${error.message}`));
        });
        child.on("exit", (code, signal) => {
          children.delete(child);
          resolve(started.result() ?? unstartedResult(task, null, `the run's process ended (${signal ?? `exit code ${code}`}) before it reported a result`));
        });
      })
  };
}
