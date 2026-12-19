// ct4: a small town of two districts built by two site managers with a real model, on a real
// server. The owner's token run: "just take a look once that everything fits together".
//
// The real things: everything of town.series.ts (two `npm run agent` processes, the second started
// by the first, the planner with its towns), and beyond it the agents' own model, the task router,
// the planner's planning model (the town call and each district's composition), each manager's
// builders, the work packages built in survival, the streets to the gate.
// Test aids, and only these: the planner's drafter is a hut (pipeline/tools/agents_planner.py: a
// floor of cobblestone, walls of stone bricks, a roof of oak planks; no draft model), so that the
// materials are known; they lie in chests this script sets by command near each district's middle
// once the district is planned (the owner's decision 4 of docs/plans/town-districts.md); the day
// is held and the weather clear.
//
// Run it by hand on a pool server nothing else holds, with the pipeline's Python (PIPELINE_PYTHON,
// or pipeline/.venv). It costs money: the agents' model and three calls of the planning model.
//   MC_SERVER=2 npx tsx src/brain/town/townBuild.series.ts
// (Run ct4-2, 2026-11-30: 21 minutes, 136 model calls of the agents and 3 of the planner.)
// TOWN_BUILDINGS (4): the town's buildings; TOWN_BUILDERS (2): the most builders a manager has;
// TOWN_MINUTES (90): the run is stopped after this long; TOWN_CONTROL_PORT (8775): the first
// manager's dashboard. It watches the machine's memory pressure each half minute and stops the
// run when it stays at "warn" or worse for two minutes. Files: the folder it prints.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { parse as parseEnv } from "dotenv";
import { pipelinePython } from "../../build/pipelinePaths";
import type { PlanView, TownView } from "../../build/planner";
import { loadEvalConfig } from "../../eval/config";
import { RconClient } from "../../server/rcon";

const REPO = path.resolve(__dirname, "..", "..", "..");
const FIRST = "TownBob";
const SECOND = "TownEmma";
const BUILDINGS = Number(process.env.TOWN_BUILDINGS ?? 4);
const BUILDERS = Number(process.env.TOWN_BUILDERS ?? 2);
const MINUTES = Number(process.env.TOWN_MINUTES ?? 90);
const TOWN_GOAL =
  process.env.TOWN_GOAL ??
  `Build a small town in two districts here: a market quarter and a craft quarter, ${BUILDINGS} small huts in all (${BUILDINGS / 2} in each district, none larger than 7 by 7 blocks), of cobblestone, stone bricks and oak planks, with plain cobblestone streets and no lamps. Use 2 site managers. Once a district is planned, its materials and tools are put into chests near its middle; a build takes them from there by itself.`;

/** A store's four chests: tools and food, then what a hut, a street and a levelled ground take. */
const TOOLS: Array<[string, number]> = [
  ["diamond_pickaxe", 1], ["diamond_pickaxe", 1], ["diamond_pickaxe", 1], ["diamond_shovel", 1], ["diamond_shovel", 1], ["diamond_shovel", 1],
  ["diamond_axe", 1], ["diamond_axe", 1], ["diamond_axe", 1], ["water_bucket", 1], ["water_bucket", 1], ["cooked_beef", 64], ["cooked_beef", 64],
  ["torch", 64], ["ladder", 64], ["crafting_table", 2], ["oak_log", 64], ["oak_slab", 64], ["cobblestone_slab", 64], ["oak_fence", 64], ["gravel", 64], ["cobblestone_stairs", 64]
];
const stacks = (item: string, n: number): Array<[string, number]> => Array.from({ length: n }, () => [item, 64] as [string, number]);
const CHESTS: Array<Array<[string, number]>> = [
  TOOLS,
  stacks("cobblestone", 27),
  [...stacks("stone_bricks", 16), ...stacks("oak_planks", 11)],
  [...stacks("dirt", 14), ...stacks("sand", 4), ...stacks("stone", 5), ...stacks("sandstone", 2), ...stacks("cobblestone", 2)]
];

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const stamp = (): string => new Date().toTimeString().slice(0, 8);
const say = (line: string): void => console.log(`${stamp()} ${line}`);

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = (server.address() as net.AddressInfo).port;
      server.close(() => resolve(port));
    });
  });
}

/** The main checkout a worktree belongs to (its .env files hold the keys; nothing of them is printed). */
function mainCheckoutDir(): string {
  try {
    const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: REPO, encoding: "utf8" }).trim();
    return path.dirname(common);
  } catch {
    return REPO;
  }
}

function envFile(file: string): Record<string, string> {
  try {
    return parseEnv(fs.readFileSync(file));
  } catch {
    return {};
  }
}

/** The planning model's settings for the planner's process, from the pipeline's own .env; the key is passed on and never shown. */
function plannerModelEnv(): Record<string, string> {
  const dirs = [REPO, mainCheckoutDir()];
  const pipeline = Object.assign({}, ...dirs.reverse().map((d) => envFile(path.join(d, "pipeline", ".env")))) as Record<string, string>;
  const root = Object.assign({}, ...dirs.map((d) => envFile(path.join(d, ".env")))) as Record<string, string>;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(pipeline)) if (key.startsWith("PIPELINE_PLANNER_LLM_") && value) out[key] = value;
  if (!out.PIPELINE_PLANNER_LLM_API_KEY) {
    const key = pipeline.OPENAI_API_KEY || process.env.OPENAI_API_KEY || root.OPENAI_API_KEY || root.BRAIN_API_KEY || "";
    if (key) out.OPENAI_API_KEY = key;
  }
  return out;
}

function pressure(): number {
  if (process.platform !== "darwin") return 1;
  try {
    return Number(execFileSync("sysctl", ["-n", "kern.memorystatus_vm_pressure_level"], { encoding: "utf8" }).trim());
  } catch {
    return 1;
  }
}

function swapouts(): number {
  if (process.platform !== "darwin") return 0;
  try {
    return Number(/Swapouts:\s+(\d+)/.exec(execFileSync("vm_stat", { encoding: "utf8" }))?.[1] ?? 0);
  } catch {
    return 0;
  }
}

/** The cells near a district's middle that no building and no street takes, nearest first. */
export function storeCells(middle: number[], rect: number[], plan: PlanView, want: number): Array<[number, number]> {
  const taken = new Set<string>();
  for (const p of plan.plots) {
    for (const c of p.roadCells ?? []) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) taken.add(`${c[0]! + dx},${c[c.length - 1]! + dz}`);
    if (p.kind !== "building" || !p.origin || p.size.length !== 3) continue;
    for (let x = p.origin[0]! - 5; x < p.origin[0]! + p.size[0]! + 5; x++) for (let z = p.origin[2]! - 5; z < p.origin[2]! + p.size[2]! + 5; z++) taken.add(`${x},${z}`);
  }
  const [mx, mz] = [Math.round(middle[0]!), Math.round(middle[1]!)];
  const cells: Array<[number, number, number]> = [];
  // Every second cell, so that no two chests join into one.
  for (let x = rect[0]! + 2; x < rect[0]! + rect[2]! - 2; x += 2) for (let z = rect[1]! + 2; z < rect[1]! + rect[3]! - 2; z += 2) if (!taken.has(`${x},${z}`)) cells.push([x, z, Math.hypot(x - mx, z - mz)]);
  return cells.sort((a, b) => a[2] - b[2]).slice(0, want).map(([x, z]) => [x, z]);
}

/** Sets a district's store: chests on dry ground near its middle, filled by command. Answers where they are. */
async function stock(rcon: RconClient, middle: number[], rect: number[], plan: PlanView): Promise<string[]> {
  const placed: string[] = [];
  for (const [x, z] of storeCells(middle, rect, plan, 40)) {
    if (placed.length >= CHESTS.length) break;
    const over = `execute in minecraft:overworld positioned ${x} 0 ${z} positioned over motion_blocking_no_leaves`;
    let at: RegExpExecArray | null = null;
    for (const ground of ["#minecraft:dirt", "#minecraft:sand", "#minecraft:base_stone_overworld", "minecraft:gravel", "minecraft:sandstone"]) {
      at = /at (-?\d+), (-?\d+), (-?\d+)/.exec(await rcon.send(`${over} if block ~ ~-1 ~ ${ground} run setblock ~ ~ ~ minecraft:chest`));
      if (at) break;
    }
    if (!at) continue;
    const items = CHESTS[placed.length]!;
    for (let slot = 0; slot < items.length; slot++) await rcon.send(`execute in minecraft:overworld run item replace block ${at[1]} ${at[2]} ${at[3]} container.${slot} with minecraft:${items[slot]![0]} ${items[slot]![1]}`);
    placed.push(`(${at[1]}, ${at[2]}, ${at[3]})`);
  }
  return placed;
}

async function main(): Promise<number> {
  const python = pipelinePython();
  if (!fs.existsSync(python)) {
    console.error(`no Python for the planner at ${python}: set PIPELINE_PYTHON, or npm run pipeline:setup`);
    return 2;
  }
  if (pressure() >= 2) {
    console.error("the machine's memory pressure is at warn or worse: not started");
    return 2;
  }
  const modelEnv = plannerModelEnv();
  if (!modelEnv.PIPELINE_PLANNER_LLM_PROVIDER) {
    console.error("no planning model: pipeline/.env sets PIPELINE_PLANNER_LLM_PROVIDER and a key");
    return 2;
  }
  const dir = process.env.TOWN_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), "mc-town-build-"));
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, "runs");
  const config = loadEvalConfig();
  const rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword });
  for (const command of ["time set 1000", "gamerule advance_time false", "gamerule doDaylightCycle false", "weather clear 999999", "gamerule advance_weather false", "gamerule doWeatherCycle false"]) {
    say(`server: ${command}: ${(await rcon.send(command).catch((e: Error) => e.message)).slice(0, 80)}`);
  }

  const port = await freePort();
  const plannerUrl = `http://127.0.0.1:${port}`;
  const plannerLog = fs.createWriteStream(path.join(dir, "planner.log"));
  const planner: ChildProcess = spawn(python, [path.join(REPO, "pipeline", "tools", "agents_planner.py"), "--port", String(port), "--world", "http://127.0.0.1:9", "--data", path.join(dir, "planner")], {
    cwd: path.join(REPO, "pipeline"),
    env: {
      ...process.env,
      ...modelEnv,
      PYTHONPATH: path.join(REPO, "pipeline", "src"),
      PYTHONUNBUFFERED: "1",
      PIPELINE_PLANNER_LOG_LEVEL: "INFO",
      PIPELINE_PLANNER_PACKAGE_POLL_SECONDS: "2",
      PIPELINE_PLANNER_MAX_PARALLEL_BUILDS: "4"
    }
  });
  planner.stdout?.pipe(plannerLog);
  planner.stderr?.pipe(plannerLog);
  const api = async <T>(route: string): Promise<T> => (await (await fetch(`${plannerUrl}/api${route}`, { signal: AbortSignal.timeout(20_000) })).json()) as T;
  let child: ChildProcess | null = null;
  const started = Date.now();
  try {
    for (let i = 0; ; i++) {
      try {
        await api("/health");
        break;
      } catch {
        if (i > 120) throw new Error(`the planner did not start: see ${path.join(dir, "planner.log")}`);
        await sleep(500);
      }
    }
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      // sw2: a series is its developer's own command: the agent as a process on this PC.
      AGENT_RUNTIME: "node",
      BRAIN_BUILD: "auto",
      BRAIN_CHAT: "on",
      BRAIN_MULTIAGENT: "on",
      BRAIN_MAX_AGENTS: String(BUILDERS + 1),
      BRAIN_MAX_SPAWNS_PER_TASK: String(BUILDERS * 2),
      BRAIN_MAX_PROCESSES: "1",
      BRAIN_MEMORY_DIR: path.join(dir, "memory"),
      BRAIN_AGENT_NAMES: "TownAnna,TownLeo,TownKate,TownJack",
      BRAIN_TOWN_MANAGERS: "2",
      BRAIN_TOWN_MANAGER_NAMES: SECOND,
      BRAIN_PLANNER_MODEL: process.env.BRAIN_PLANNER_MODEL ?? "gpt-6.2-sol",
      MC_PERCEPTION: "vanilla",
      MC_VANILLA: "strict",
      PIPELINE_PLANNER_URL: plannerUrl,
      CONTROL_PORT: process.env.TOWN_CONTROL_PORT ?? "8775",
      MC_USERNAME: FIRST
    };
    delete env.AGENT_WORLD_API_PORT;
    delete env.BRAIN_ROUTER;
    say(`town: ${FIRST} and ${SECOND}, a process each, at most ${BUILDERS} builders each, server ${env.MC_SERVER ?? "1"}; the planner at ${plannerUrl}; files in ${dir}`);
    say(`goal: ${TOWN_GOAL}`);
    const consoleLog = fs.createWriteStream(path.join(dir, "console.log"));
    child = spawn(process.execPath, ["--import", "tsx", "src/brain/cli.ts", "--bot", FIRST, "--goal", TOWN_GOAL, "--multiagent", "--until-empty", "--out", out], { cwd: REPO, env, stdio: ["ignore", "pipe", "pipe"] });
    const lines: string[] = [];
    const take = (chunk: Buffer): void => {
      consoleLog.write(chunk);
      for (const line of chunk.toString("utf8").split("\n")) {
        if (!line.trim()) continue;
        lines.push(line);
        if (/town:|site manager|plan_town|plan_district|message_manager|writes|Tasks ended|runs beside|sub-agent|spawn|take_package|finished|died|death|Error/i.test(line)) console.log(`  ${line.slice(0, 300)}`);
      }
    };
    child.stdout?.on("data", take);
    child.stderr?.on("data", take);
    let code: number | null | undefined;
    child.once("exit", (c) => (code = c));

    const stocked = new Map<string, string[]>();
    let warnSince = 0;
    let lastWord = 0;
    let why = "";
    const swapAtStart = swapouts();
    while (code === undefined) {
      await sleep(3000);
      const town = (await api<{ towns: TownView[] }>("/towns").catch(() => ({ towns: [] as TownView[] }))).towns[0];
      for (const d of town?.districts ?? []) {
        if (d.state !== "fixed" || !d.planId || !d.rect || !d.middle || stocked.has(d.key)) continue;
        const plan = (await api<{ plan: PlanView }>(`/plans/${d.planId}`)).plan;
        const chests = await stock(rcon, d.middle, d.rect, plan);
        stocked.set(d.key, chests);
        say(`store of ${d.title} (${d.manager}): ${chests.length} chests at ${chests.join(", ") || "no dry cell found"}`);
      }
      const level = pressure();
      if (level >= 2) warnSince ||= Date.now();
      else warnSince = 0;
      if (warnSince && Date.now() - warnSince > 120_000) why = `memory pressure at level ${level} for two minutes`;
      if (Date.now() - started > MINUTES * 60_000) why = `not ended after ${MINUTES} minutes`;
      if (Date.now() - lastWord > 30_000) {
        lastWord = Date.now();
        const parts = (town?.districts ?? []).map((d) => `${d.key} ${d.state}${d.planning ? `/${d.planning}` : ""} ${d.progress.applied}/${d.progress.plots}${d.progress.failed ? ` (${d.progress.failed} failed)` : ""}`);
        say(`${Math.round((Date.now() - started) / 60_000)} min; town ${town?.status ?? "none yet"}; ${parts.join("; ")}; memory level ${level}, swap-outs +${swapouts() - swapAtStart}`);
      }
      if (why) {
        say(`stopping: ${why}`);
        child.kill("SIGINT");
        for (let i = 0; i < 75 && code === undefined; i++) await sleep(1000);
        if (code === undefined) child.kill("SIGKILL");
        break;
      }
    }
    await sleep(500);

    const town = (await api<{ towns: TownView[] }>("/towns")).towns[0];
    say(`ended (code ${code ?? "killed"}) after ${Math.round((Date.now() - started) / 60_000)} min${why ? `: ${why}` : ""}`);
    const summary: Record<string, unknown> = { goal: TOWN_GOAL, minutes: (Date.now() - started) / 60_000, code: code ?? null, why, town, stores: Object.fromEntries(stocked), plans: {} as Record<string, unknown>, packages: {} as Record<string, unknown> };
    for (const d of town?.districts ?? []) {
      console.log(`  ${d.title} (${d.key}), ${d.manager || "no manager"}: ${d.state}; rect ${JSON.stringify(d.rect)}; gates ${d.gates.map((g) => `${g.to} ${g.side} ${JSON.stringify(g.cell)}`).join(", ") || "none"}; notes: ${d.notes.join("; ") || "none"}`);
      if (!d.planId) continue;
      const plan = (await api<{ plan: PlanView }>(`/plans/${d.planId}`)).plan;
      const packages = (await api<{ packages: Array<{ id: string; kind: string; plotKey: string; status: string; agent?: string }> }>(`/packages?planId=${d.planId}`)).packages;
      (summary.plans as Record<string, unknown>)[d.key] = plan;
      (summary.packages as Record<string, unknown>)[d.key] = packages;
      for (const p of plan.plots) console.log(`    ${p.key} (${p.kind}${p.kind === "building" ? ` ${p.size.join("x")}` : ""}): ${p.status}${p.statusDetail ? ` - ${p.statusDetail.slice(0, 120)}` : ""}`);
      console.log(`    packages: ${packages.map((p) => `${p.kind} of ${p.plotKey} ${p.status}${p.agent ? ` (${p.agent})` : ""}`).join("; ") || "none"}`);
    }
    fs.writeFileSync(path.join(dir, "summary.json"), JSON.stringify(summary, null, 2));
    say(`the console is in ${path.join(dir, "console.log")}, the summary in ${path.join(dir, "summary.json")}`);
    return 0;
  } finally {
    child?.kill("SIGKILL");
    planner.kill("SIGTERM");
    rcon.close();
  }
}

if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? (error.stack ?? error.message) : error);
      process.exit(1);
    }
  );
}
