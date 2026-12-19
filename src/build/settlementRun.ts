// Round w5b: the settlement model run, repeatable and without the owner's hands.
//   npx tsx src/build/settlementRun.ts [--server 5] [--runs 1] [--scenario bw5-settlement] [--supply given|chests] [--check]
// Starts the pipeline's /v1 service with the real drafter (from PIPELINE_DIR, default this
// repository's pipeline/ with its .venv and the owner's pipeline/.env, so the models set there are
// the ones used) unless one answers already, and this checkout's planner in agents mode (that
// .env for the composer and the /v1 token; its
// data in runs/), then runs the eval scenario bw5-settlement on MC_SERVER's server with the
// planner's URL and AGENT_WORLD_API_PORT, so that the agent's process serves the planner's world
// API from its own bot. Afterwards it writes what the planner did (plots, packages, tokens) next
// to the eval's traces, and stops what it started. The agent's key comes from the main checkout's
// .env (MAIN_ENV), never from this process's environment, and no key is printed.
// w6: --scenario bw6-settlement-2 or -4 runs the settlement with "use 2 (4) agents", with
// BRAIN_MULTIAGENT=on and BRAIN_JOIN=parent; every run has BUILD_SUPPLY=given (what no chest holds
// is given by command: the building is tested, not the fetching) unless --supply chests.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { parseArgs } from "node:util";
import { timestampForPath } from "../eval/trace";
import { inferenceDir, mainEnvFile, missingPipeline, pipelineEnv, pipelinePython } from "./pipelinePaths";
import { vanillaMode } from "../core/vanilla";
import dotenv from "dotenv";

const ROOT = path.resolve(__dirname, "..", "..");
const INFERENCE_DIR = inferenceDir();
const MAIN_ENV = mainEnvFile();
const PYTHON = pipelinePython();
const V1 = "http://127.0.0.1:8766";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}


async function answers(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}

async function waitFor(url: string, what: string, child: ChildProcess, seconds = 90): Promise<void> {
  const deadline = Date.now() + seconds * 1000;
  while (!(await answers(url))) {
    if (child.exitCode !== null) throw new Error(`${what} exited with ${child.exitCode}`);
    if (Date.now() > deadline) throw new Error(`${what} did not answer within ${seconds} s`);
    await sleep(500);
  }
}

/** A process tree ended (on Windows a venv's python is a launcher with a child). */
function stop(child: ChildProcess | null): void {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill("SIGTERM");
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      server: { type: "string", default: process.env.MC_SERVER ?? "5" },
      runs: { type: "string", default: "1" },
      scenario: { type: "string", default: "bw5-settlement" },
      supply: { type: "string", default: "given" },
      check: { type: "boolean", default: false }
    }
  });
  if (!/^bw[56]-settlement(-\d)?$|^bw6-homestead$/.test(values.scenario)) throw new Error(`--scenario is a settlement scenario (bw5-settlement, bw6-settlement-2, bw6-settlement-4, bw6-homestead), not ${values.scenario}`);
  if (values.supply !== "given" && values.supply !== "chests") throw new Error(`--supply is given or chests, not ${values.supply}`);
  const multi = values.scenario.startsWith("bw6-");
  if (!fs.existsSync(PYTHON)) throw new Error(missingPipeline(PYTHON));
  if (!fs.existsSync(MAIN_ENV)) throw new Error(`no .env for the agent at ${MAIN_ENV} (MAIN_ENV)`);
  const out = path.join(ROOT, "runs", `${timestampForPath()}_settlement-run_s${values.server}${multi ? `_${values.scenario}` : ""}`);
  fs.mkdirSync(out, { recursive: true });
  const log = (name: string): fs.WriteStream => fs.createWriteStream(path.join(out, `${name}.log`));
  let inference: ChildProcess | null = null;
  let planner: ChildProcess | null = null;
  try {
    // 1. /v1 with the real drafter, unless it runs already.
    if (await answers(`${V1}/v1/health`)) console.log(`/v1 answers at ${V1} already; it is left running`);
    else {
      inference = spawn(PYTHON, ["-m", "building_inference.main"], { cwd: INFERENCE_DIR, env: pipelineEnv({ PYTHONUNBUFFERED: "1" }) });
      const l = log("inference");
      inference.stdout?.pipe(l);
      inference.stderr?.pipe(l);
      await waitFor(`${V1}/v1/health`, "the /v1 service", inference);
      console.log(`/v1 started at ${V1}`);
    }
    const health = (await (await fetch(`${V1}/v1/health`)).json()) as { backend?: string };
    console.log(`/v1 backend: ${health.backend}`);
    // 2. The planner in agents mode: this checkout's code, that checkout's .env, a data directory of its own.
    const plannerPort = await freePort();
    const worldPort = await freePort();
    const data = path.join(out, "planner");
    planner = spawn(PYTHON, ["-c", "from settlement_planner.service.app import run; run()"], {
      cwd: INFERENCE_DIR,
      env: pipelineEnv({
        PYTHONPATH: path.join(ROOT, "pipeline", "src"),
        PYTHONUNBUFFERED: "1",
        PIPELINE_PLANNER_PORT: String(plannerPort),
        PIPELINE_PLANNER_DATA_DIR: data,
        PIPELINE_PLANNER_DATABASE_PATH: path.join(data, "planner.sqlite3"),
        PIPELINE_PLANNER_PLACEMENT: "agents",
        PIPELINE_PLANNER_WORLD_API_URL: `http://127.0.0.1:${worldPort}`,
        PIPELINE_PLANNER_INFERENCE_URL: V1
      })
    });
    const pl = log("planner");
    planner.stdout?.pipe(pl);
    planner.stderr?.pipe(pl);
    const plannerUrl = `http://127.0.0.1:${plannerPort}`;
    await waitFor(`${plannerUrl}/api/health`, "the planner", planner);
    console.log(`planner ${plannerUrl} (agents), world API for it on :${worldPort} from the agent's bot`);
    // MC_VANILLA as the eval will have it (this environment, else the agent's .env): strict builds as a player, and --supply given is then ignored.
    const mode = vanillaMode({ MC_VANILLA: process.env.MC_VANILLA ?? dotenv.parse(fs.readFileSync(MAIN_ENV)).MC_VANILLA });
    console.log(`MC_VANILLA=${mode}${mode === "strict" ? `: built as a player${values.supply === "given" ? "; --supply given is ignored, the chests are all" : ""}${multi ? "; sub-agents join at the world spawn" : ""}` : ": the build aids as BUILD_* say"}`);
    if (values.check) {
      // --check: the services start and answer; no model is called.
      console.log(`planner health: ${JSON.stringify(await (await fetch(`${plannerUrl}/api/health`)).json())}`);
      return 0;
    }
    // 3. The eval: the agent's key from the main checkout's .env (node --env-file does not override a set variable, so it is unset here).
    const evalEnv: NodeJS.ProcessEnv = {
      ...process.env,
      MC_SERVER: values.server,
      PIPELINE_PLANNER_URL: plannerUrl,
      AGENT_WORLD_API_PORT: String(worldPort),
      BUILD_SUPPLY: values.supply,
      ...(multi ? { BRAIN_MULTIAGENT: "on", BRAIN_JOIN: "parent" } : {})
    };
    delete evalEnv.OPENAI_API_KEY;
    delete evalEnv.PIPELINE_V1_URL;
    const started = Date.now();
    const code = await new Promise<number>((resolve) => {
      const child = spawn(process.execPath, [`--env-file=${MAIN_ENV}`, "--import", "tsx", "src/eval/cli.ts", "-s", values.scenario, "-a", "brain", "-n", values.runs, "--out", out], { cwd: ROOT, env: evalEnv, stdio: "inherit" });
      child.on("exit", (c) => resolve(c ?? 1));
    });
    // 4. What the planner did.
    const summary = await plannerSummary(plannerUrl);
    summary.evalExit = code;
    summary.seconds = Math.round((Date.now() - started) / 1000);
    fs.writeFileSync(path.join(out, "settlement-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
    console.log(`planner summary: ${path.join(out, "settlement-summary.json")}`);
    for (const line of summary.lines as string[]) console.log(line);
    return code;
  } finally {
    stop(planner);
    stop(inference);
  }
}

async function plannerSummary(url: string): Promise<Record<string, unknown>> {
  const get = async <T>(route: string): Promise<T> => (await (await fetch(`${url}/api${route}`)).json()) as T;
  const settlements = (await get<{ settlements: Array<{ id: string; name: string }> }>("/settlements")).settlements;
  const lines: string[] = [];
  const plans: unknown[] = [];
  for (const s of settlements) {
    for (const plan of (await get<{ plans: Array<{ id: string; status: string }> }>(`/settlements/${s.id}/plans`)).plans) {
      const full = (await get<{ plan: { plots: Array<{ key: string; kind: string; status: string; statusDetail: string; size: number[]; prompt: string }> } }>(`/plans/${plan.id}`)).plan;
      const builds = (await get<{ builds: Array<{ plotKey: string; stage: string; model: string; tokens: { input: number; output: number; cacheRead: number; cacheWrite: number } }> }>(`/plans/${plan.id}/builds`)).builds;
      const compositions = (await get<{ compositions: Array<{ model: string; tokens: Record<string, number> }> }>(`/plans/${plan.id}/compositions`)).compositions;
      const packages = (await get<{ packages: Array<{ id: string; kind: string; plotKey: string; status: string; toDo: number; placed: number; agent: string; claimedAt: string | null; finishedAt: string | null }> }>(`/packages?planId=${plan.id}`)).packages;
      plans.push({ plan: plan.id, status: plan.status, plots: full.plots.map((p) => ({ key: p.key, kind: p.kind, status: p.status, detail: p.statusDetail, size: p.size, prompt: p.prompt })), builds, compositions, packages });
      lines.push(`${s.name}, plan ${plan.id}: ${full.plots.map((p) => `${p.key} (${p.kind}${p.kind === "building" ? ` ${p.size.join("x")}` : ""}) ${p.status}`).join(", ")}`);
      const drafter = builds.reduce((a, b) => ({ input: a.input + b.tokens.input, output: a.output + b.tokens.output, cacheRead: a.cacheRead + b.tokens.cacheRead }), { input: 0, output: 0, cacheRead: 0 });
      lines.push(`  drafter (${[...new Set(builds.map((b) => b.model).filter(Boolean))].join(", ")}): ${drafter.input} input, ${drafter.cacheRead} cache read, ${drafter.output} output; composer: ${compositions.map((c) => `${c.model} ${JSON.stringify(c.tokens)}`).join("; ")}`);
      for (const p of packages) {
        const seconds = p.claimedAt && p.finishedAt ? Math.round((Date.parse(p.finishedAt) - Date.parse(p.claimedAt)) / 1000) : null;
        lines.push(`  ${p.id} ${p.kind} of ${p.plotKey}: ${p.status}, ${p.placed} placed of ${p.toDo}${seconds !== null ? `, ${seconds} s` : ""}`);
      }
    }
  }
  return { plans, lines };
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);
