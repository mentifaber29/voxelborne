import { fork } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { RconClient } from "../server/rcon";
import { ServerBusyError, ServerLock, inspectLock, tryAcquire, describeHolder } from "../server/lock";
import { poolNumbers, poolServer, portsPinned } from "../server/pool";
import { AGENTS, findAgent } from "./agents";
import type { AgentAdapter } from "./agents/agent";
import { describeServer, dotenvSettings, loadEvalConfig, type EvalConfig } from "./config";
import { planServers, spreadRuns, type Candidate } from "./parallel";
import { EVAL_DEFAULT_PERCEPTION, runOnce } from "./runner";
import type { Scenario } from "./scenario";
import { SCENARIOS, findScenario } from "./scenarios";
import { formatSummary, summarize, type RunResult } from "./summary";
import { PERCEPTION_ENV, describePerception, parsePerception, resolvePerception } from "../body/perception";
import { timestampForPath } from "./trace";
import { CHECK_RUN_ENV } from "../stats/runHook";
import { boxRequest, boxRuns, outDirRefusal, wholeEvalInBox } from "./boxRuns";
import { REPO_ROOT as BOX_CHECKOUT } from "../container/box";
import { givenClaim, givenRefusal, givenServer, namedServer, noDockerProgram, runOnOwnServers, systemDeps } from "./ownServers";
import { SPAWN_CHECK_ENV, SPAWN_RULES, spawnCheckOn, spawnRulesOf } from "./spawnBiomes";
import { unstartedResult, type WorkerMessage, type WorkerTask } from "./worker";
import { hoursText, readResume, resumeRefusal, type ResumeState } from "./resume";
import { stageName } from "./stages";

const USAGE = `Usage: npm run eval -- --scenario <id> --agent <name> [--runs N] [--parallel K] [--origin x,z] [--out dir]
       npm run eval -- --list

  Where it runs: on servers the eval makes for itself and removes afterwards. A whole run
  (z1-...) gets a server of its own per run with a new world of a random seed, the bot joins at its
  spawn as a player does, and the world is kept beside the trace (run-NN.world; the newest
  EVAL_KEEP_WORLDS, default 10). Every other scenario runs in a new world of the tests' seed.
  With MC_SERVER=<n> (or MC_PORT and RCON_PORT in the shell, another MC_HOST, or --resume) it runs
  on that server as it is.
  In the box (npm run box -- npm run eval -- ...) it is the same: this command then runs on the PC,
  makes the servers there and starts each run in the box; --out must lie under runs/.

  --scenario, -s   scenario id (see --list)
  --agent, -a      agent under test (see --list)
  --runs, -n       number of runs, each at a fresh spot (default 1)
  --parallel, -p   K runs side by side, each on a server of its own (as many as Docker's memory
                   holds); with MC_SERVER set: spread over up to K free pool servers that are up
  --check          a check of the harness or the code, not a run to count: no record in the run
                   statistics (the agents smoke and idle never leave one)
  --keep           leave the eval's own server up for the next eval with --keep (not for a whole
                   run: its world is new each time)
  --origin         start search for the first run at these x,z coordinates instead of a random spot
                   (not for a whole run in a world of its own: it starts at the world's spawn)
  --out            directory for traces and summary (default "runs")
  --perception     what the agent may perceive: open (default: through walls;
                   open:radius=48,walls=off) or vanilla (in sight only, hearing, F3). Wins over
                   MC_PERCEPTION, which wins over the scenario's own
  --resume         go on with the run of this trace (run-NN.jsonl) in the world as it is: no setup (the bot
                   keeps what it has, where it is), its memory, plan and last summary back, the run's clock
                   from its seconds on. One run (-n 1), on MC_SERVER's server, no --parallel`;

function printList(): void {
  console.log("Scenarios:");
  for (const s of SCENARIOS) {
    console.log(`  ${s.id.padEnd(20)} ${s.title} (${s.budget.maxSeconds}s)`);
  }
  console.log("Agents:");
  for (const a of AGENTS) {
    console.log(`  ${a.name.padEnd(20)} ${a.description}`);
  }
}

function parseOrigin(raw: string | undefined): { x: number; z: number } | undefined {
  if (raw === undefined) return undefined;
  const parts = raw.split(",").map((part) => Number(part.trim()));
  if (parts.length !== 2 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error(`--origin expects "x,z", got "${raw}"`);
  }
  return { x: Math.trunc(parts[0]), z: Math.trunc(parts[1]) };
}

/** Later runs with a fixed origin move one grid cell east so they do not reuse a changed area. */
function originOf(first: { x: number; z: number } | undefined, run: number): { x: number; z: number } | undefined {
  return first ? { x: first.x + (run - 1) * 512, z: first.z } : undefined;
}

function tracePathOf(outDir: string, run: number): string {
  return path.join(outDir, `run-${String(run).padStart(2, "0")}.jsonl`);
}

function runLine(result: RunResult, runs: number, withServer: boolean): string {
  const server = withServer ? ` (server ${result.server ?? "?"})` : "";
  return `  run ${result.run}/${runs}${server}: ${result.outcome} after ${result.seconds.toFixed(1)}s (${result.detail || result.error || "-"})`;
}

interface Job {
  scenario: Scenario;
  agent: AgentAdapter;
  runs: number;
  firstOrigin: { x: number; z: number } | undefined;
  outDir: string;
  name: string;
  /** 11u: the run this one goes on with. */
  resume?: ResumeState;
}

/** Today's way: the runs one after the other, in this process, on the one configured server. */
async function runSequential(job: Job, config: EvalConfig): Promise<{ results: RunResult[]; code: number }> {
  let lock: ServerLock;
  try {
    lock = ServerLock.acquire({ host: config.mcHost, port: config.mcPort, server: config.server }, job.name);
  } catch (error) {
    if (error instanceof ServerBusyError) {
      console.error(error.message);
      return { results: [], code: 2 };
    }
    throw error;
  }
  const note = lock.takeoverNote();
  if (note) console.log(note);
  try {
    let rcon: RconClient;
    try {
      rcon = await RconClient.connect({
        host: config.rconHost,
        port: config.rconPort,
        password: config.rconPassword,
        // Locating a biome or generating fresh chunks can take the server a while.
        timeoutMs: 60000
      });
    } catch (error) {
      console.error(`${error instanceof Error ? error.message : String(error)}`);
      const start = config.server !== null && config.server > 1 ? `npm run servers:up -- ${config.server}` : "npm run server:up";
      console.error(`Is the test server running? Start it with: ${start} (${describeServer(config)}, ${config.serverSource})`);
      return { results: [], code: 2 };
    }
    console.log(`Agent ${job.agent.name}, ${job.runs} run(s) on ${describeServer(config)}, traces in ${job.outDir}`);
    const results: RunResult[] = [];
    try {
      for (let run = 1; run <= job.runs; run++) {
        const result = await runOnce({
          scenario: job.scenario,
          agent: job.agent,
          config,
          rcon,
          run,
          origin: originOf(job.firstOrigin, run),
          tracePath: tracePathOf(job.outDir, run),
          ...(job.resume ? { resume: job.resume } : {})
        });
        results.push(result);
        console.log(runLine(result, job.runs, false));
      }
    } finally {
      rcon.close();
    }
    return { results, code: 0 };
  } finally {
    lock.release();
  }
}

/** True when the server answers RCON within a few seconds. */
async function answers(config: EvalConfig, port: number): Promise<boolean> {
  try {
    const rcon = await RconClient.connect({ host: config.rconHost, port, password: config.rconPassword, timeoutMs: 4000 });
    try {
      await rcon.send("list");
      return true;
    } finally {
      rcon.close();
    }
  } catch {
    return false;
  }
}

/** One run in a process of its own (worker.ts), on pool server n. */
function runInWorker(task: WorkerTask): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = fork(path.join(__dirname, "worker.ts"), [], { stdio: ["ignore", "pipe", "pipe", "ipc"] });
    let result: RunResult | null = null;
    const prefix = `[run ${task.run} server ${task.server}] `;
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
    child.on("message", (message: WorkerMessage) => {
      if (message.type === "result") result = message.result;
    });
    child.on("exit", (code, signal) => {
      resolve(result ?? unstartedResult(task, task.server, `the run's process ended (${signal ?? `exit code ${code}`}) before it reported a result`));
    });
    child.send(task);
  });
}

/** --parallel: the runs spread over up to k free pool servers, each run in a process of its own. */
async function runParallel(job: Job, config: EvalConfig, k: number, preferred: number | null): Promise<{ results: RunResult[]; code: number; servers: number[] }> {
  const host = config.mcHost;
  const candidates: Candidate[] = await Promise.all(
    poolNumbers().map(async (n): Promise<Candidate> => {
      const server = poolServer(n);
      const lock = inspectLock({ host, port: server.gamePort, server: n });
      if (lock.state === "held") return { n, state: "locked", holder: describeHolder(lock.holder) };
      return { n, state: (await answers(config, server.rconPort)) ? "free" : "down" };
    })
  );
  const plan = planServers(k, job.runs, candidates, preferred);
  const locks: ServerLock[] = [];
  for (const n of plan.servers) {
    const taken = tryAcquire({ host, port: poolServer(n).gamePort, server: n }, job.name);
    if (taken instanceof ServerBusyError) {
      console.log(`server ${n} was taken in the meantime: ${taken.message}`);
      continue;
    }
    const note = taken.takeoverNote();
    if (note) console.log(note);
    locks.push(taken);
  }
  const servers = locks.map((l) => l.target.server as number);
  if (plan.note) console.log(plan.note);
  if (servers.length === 0) {
    if (!plan.note) console.error("no free server for the runs");
    return { results: [], code: 2, servers };
  }
  try {
    console.log(`Agent ${job.agent.name}, ${job.runs} run(s) side by side on ${servers.map((n) => `server ${n}`).join(", ")}, traces in ${job.outDir}`);
    const results = await spreadRuns(
      Array.from({ length: job.runs }, (_, i) => i + 1),
      servers,
      async (run, server) => {
        const result = await runInWorker({
          scenario: job.scenario.id,
          agent: job.agent.name,
          run,
          server,
          tracePath: tracePathOf(job.outDir, run),
          origin: originOf(job.firstOrigin, run)
        });
        console.log(runLine(result, job.runs, true));
        return result;
      },
      (server) => answers(config, poolServer(server).rconPort),
      (run, reason) => unstartedResult({ scenario: job.scenario.id, agent: job.agent.name, run, tracePath: tracePathOf(job.outDir, run) }, undefined, reason),
      {
        retired: (server, run, reason) => console.log(`server ${server} stopped answering after run ${run} (${reason}); it takes no more runs`),
        // A server with no runs left is free for other jobs while the last runs go on elsewhere.
        done: (server) => locks.find((l) => l.target.server === server)?.release()
      }
    );
    return { results, code: 0, servers };
  } finally {
    for (const lock of locks) lock.release();
  }
}

/**
 * The run directory, made here so that it is this eval's alone: two evals of the same scenario and
 * agent started in the same second (one per server) had the same name and wrote into one trace.
 */
function claimOutDir(base: string): string {
  fs.mkdirSync(path.dirname(base), { recursive: true });
  for (let n = 1; ; n++) {
    const dir = n === 1 ? base : `${base}-${n}`;
    try {
      fs.mkdirSync(dir);
      return dir;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      scenario: { type: "string", short: "s" },
      agent: { type: "string", short: "a" },
      runs: { type: "string", short: "n", default: "1" },
      parallel: { type: "string", short: "p" },
      origin: { type: "string" },
      out: { type: "string", default: "runs" },
      perception: { type: "string" },
      resume: { type: "string" },
      keep: { type: "boolean", default: false },
      check: { type: "boolean", default: false },
      list: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false }
    }
  });

  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (values.list) {
    printList();
    return 0;
  }

  const scenario = values.scenario ? findScenario(values.scenario) : undefined;
  const agent = values.agent ? findAgent(values.agent) : undefined;
  const runs = Number.parseInt(values.runs ?? "1", 10);
  const parallel = values.parallel === undefined ? null : Number.parseInt(values.parallel, 10);
  if (!scenario || !agent || !Number.isInteger(runs) || runs < 1 || (parallel !== null && (!Number.isInteger(parallel) || parallel < 1))) {
    if (values.scenario && !scenario) console.error(`Unknown scenario "${values.scenario}".`);
    if (values.agent && !agent) console.error(`Unknown agent "${values.agent}".`);
    if (parallel !== null && !(Number.isInteger(parallel) && parallel >= 1)) console.error(`--parallel expects a number of servers, got "${values.parallel}".`);
    console.error(USAGE);
    return 2;
  }
  // fw2: started by `npm run box` on the PC (boxRuns.ts). With a server named, the whole command goes
  // into the box as it always did; without one this process makes the servers and only the runs go in.
  const boxed = boxRequest(process.env);
  if (boxed) {
    const why = values.resume !== undefined ? "--resume" : namedServer({ env: process.env, dotenv: dotenvSettings(), host: loadEvalConfig().mcHost, resume: false });
    if (why) return wholeEvalInBox(boxed, process.argv.slice(2));
    const refusal = outDirRefusal(BOX_CHECKOUT, path.resolve(values.out ?? "runs"));
    if (refusal) {
      console.error(refusal);
      return 2;
    }
  }
  const firstOrigin = parseOrigin(values.origin);
  let resume: ResumeState | undefined;
  if (values.resume !== undefined) {
    const args = { runs, parallel, team: scenario.team !== undefined, scenario: scenario.id, budgetSeconds: scenario.budget.maxSeconds };
    const early = resumeRefusal(args);
    if (early) {
      console.error(early);
      return 2;
    }
    try {
      resume = await readResume(path.resolve(values.resume));
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      return 2;
    }
    const why = resumeRefusal({ ...args, resume });
    if (why) {
      console.error(why);
      return 2;
    }
    console.log(`Resuming ${resume.trace}: ${resume.outcome ?? "no end"} after ${hoursText(resume.seconds)} (${resume.usage.llmCalls} calls), memory ${resume.memory ? `${resume.memory.places.length} places, ${resume.memory.notes.length} notes` : "none"}, ${resume.tasks?.queue.length ?? 0} queued, summary ${resume.summary ? `of compaction ${resume.summary.compaction}` : "none"}, sightings ${resume.sightings.warped.length} warped, ${resume.sightings.lavaLakes.length} lava lakes, ${resume.sightings.fortresses.length} fortresses, stages met ${resume.stagesMet.map((m) => `${stageName(m.atSeconds)} at ${hoursText(m.runSeconds)}`).join(", ") || "none"}`);
  }
  if (values.perception) {
    try {
      parsePerception(values.perception);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      return 2;
    }
    // Through the environment, so the runs in worker processes (--parallel) get it too.
    process.env[PERCEPTION_ENV] = values.perception;
    process.env.MC_PERCEPTION_FROM = "flag";
  }

  // fw3: a check of the harness or of the code, not a run to count: no record in the run statistics.
  // Through the environment, so the runs' own processes get it too (in the box as well: EVAL_ is passed on).
  if (values.check) process.env[CHECK_RUN_ENV] = "1";

  const config = loadEvalConfig();
  // fw3: a server that was made for this eval (the supervisor's, for a run of the Control page).
  let given: ReturnType<typeof givenServer>;
  try {
    given = givenServer(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }
  if (given) {
    const refusal = givenRefusal(given, { fresh: scenario.freshWorld === true, runs, lanes: parallel ?? 1, resume: resume !== undefined, origin: firstOrigin !== undefined });
    if (refusal) {
      console.error(refusal);
      return 2;
    }
  }
  // biome2 (spawnBiomes.ts): a whole run's spawn judged by its biomes, a new world for a bad one.
  let spawnCheck: boolean;
  try {
    spawnCheck = scenario.freshWorld === true && spawnCheckOn(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }
  // fw1: a server the owner names is used as it is; without one the eval makes its own (ownServers.ts).
  let named = given ? null : namedServer({ env: process.env, dotenv: dotenvSettings(), host: config.mcHost, resume: resume !== undefined });
  if (!given && !named && (await noDockerProgram())) named = `no Docker here (the box): pool server ${config.server ?? "of MC_PORT"}, which the host started`;
  if (!named && scenario.freshWorld && firstOrigin) {
    console.error("--origin has no meaning for a whole run in a world of its own: the bot starts at the world's spawn, as a player does. Leave it out (or name a server with MC_SERVER=<n> for a start by command).");
    return 2;
  }
  if (named && values.keep) {
    console.error(`--keep is for the eval's own servers; this run is on a server that was named (${named}).`);
    return 2;
  }
  if (!config.rconPassword) {
    console.error("RCON_PASSWORD is not set. Copy .env.example to .env first.");
    return 2;
  }
  if (parallel !== null && portsPinned(process.env, dotenvSettings())) {
    console.error("--parallel spreads the runs over the pool's servers; MC_PORT or RCON_PORT set in the shell pins them to one. Unset them, or leave out --parallel.");
    return 2;
  }

  const outDir = claimOutDir(path.resolve(values.out ?? "runs", `${timestampForPath()}_${scenario.id}_${agent.name}`));
  console.log(`Scenario ${scenario.id}: ${scenario.title}`);
  const perception = resolvePerception({ env: process.env, scenario: scenario.perception, fallback: EVAL_DEFAULT_PERCEPTION });
  console.log(`Perception ${describePerception(perception.perception)} (from ${values.perception ? "--perception" : perception.from === "env" ? PERCEPTION_ENV : perception.from === "scenario" ? "the scenario" : "the default"})`);
  const job: Job = { scenario, agent, runs, firstOrigin, outDir, name: `eval ${scenario.id}/${agent.name}, ${runs} run(s)${parallel !== null ? ` --parallel ${parallel}` : ""}${resume ? " --resume" : ""}`, ...(resume ? { resume } : {}) };

  const startedAt = Date.now();
  const preferred = (process.env.MC_SERVER ?? "").trim() ? config.server : null;
  let outcome: { results: RunResult[]; code: number };
  if (named) {
    if (scenario.freshWorld) console.log(`On a server that was named (${named}) the eval makes no world: the run starts the way it did before fw1, set down at a random spot of that server's world by command.`);
    outcome = parallel === null ? await runSequential(job, config) : await runParallel(job, config, parallel, preferred);
  } else {
    console.log(`Agent ${agent.name}, ${runs} run(s)${parallel !== null && parallel > 1 ? `, ${Math.min(parallel, runs)} side by side` : ""} on ${scenario.freshWorld ? "a server and a new world of a random seed for each run" : "servers of the eval's own (new worlds of the tests' seed)"}, traces in ${outDir}`);
    let inBox: Awaited<ReturnType<typeof boxRuns>> | null = null;
    if (boxed) {
      inBox = await boxRuns(boxed);
      if ("refusal" in inBox) {
        console.error(inBox.refusal);
        return 2;
      }
      console.log("The servers are made on this PC; each run plays in the box.");
    }
    let deps = await systemDeps(job.name, config.mcHost, undefined, inBox && "start" in inBox ? inBox.start : undefined);
    if (given) {
      console.log(`Test server ${given.t} was made for this eval${given.seed !== null ? ` with a new world of seed ${given.seed}` : ""}; whoever made it takes it down afterwards.`);
      if (spawnCheck) console.log(`${SPAWN_CHECK_ENV} is on, but this eval was given its one world: it is played whatever its spawn.`);
      deps = { ...deps, claim: givenClaim(given) };
    } else if (spawnCheck) {
      console.log(`${SPAWN_CHECK_ENV}: each run's spawn is judged by the biomes within ${SPAWN_RULES.radius} blocks before the agent starts; a world mostly of ice, snowy mountains, desert, jungle or badlands is thrown away for a new one (${spawnRulesOf(process.env).tries} worlds at most, the last one played).`);
    }
    outcome = await runOnOwnServers(
      {
        scenario,
        agent,
        runs,
        lanes: parallel ?? 1,
        outDir,
        name: job.name,
        keep: values.keep === true,
        origin: (run) => originOf(firstOrigin, run),
        tracePath: (run) => tracePathOf(outDir, run),
        line: (result) => runLine(result, runs, false),
        spawnCheck: spawnCheck && !given
      },
      deps
    );
  }
  if (outcome.results.length === 0) return outcome.code;
  const wallSeconds = Math.round((Date.now() - startedAt) / 100) / 10;

  const summary = summarize(outcome.results, { parallel: parallel ?? 1, wallSeconds });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "summary.json"), `${JSON.stringify({ summary, results: outcome.results }, null, 2)}\n`);
  console.log("");
  console.log(formatSummary(summary, outcome.results));
  return outcome.code;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error);
    process.exit(1);
  }
);
