// mp1: a whole team over several processes on a real server, measured: `npm run agent` itself with
// sub-agents on, a root and TEAM_SUBS sub-agents that walk and dig near the world spawn for
// TEAM_SECONDS, and each process's load and lateness as the team recorded them.
//
// No model and no cost: the model is scripted behind HTTP (src/brain/testing/scriptedModel.ts), so
// every process of the team builds its client from the environment as in a real run. Everything
// else is the real thing: the CLI, the server's lock, the hive, the worker processes it forks, the
// bots, their bodies and reflexes, the files of the memory directory (a temporary one).
//
// Run it by hand on a pool server nothing else holds (the CLI takes the lock itself, so not under
// lockrun; the server has to take the bots, MC_MAX_PLAYERS):
//   MC_SERVER=1 npx tsx src/brain/spawn/team.series.ts
//   TEAM_SUBS=10 TEAM_SECONDS=150 BRAIN_AGENTS_PER_PROCESS=4     (the defaults)
//   BRAIN_MAX_PROCESSES=1                                         the same team in one process, to compare
//   TEAM_KILL=1                                                   kills the first worker half-way: its sub-agents are told as gone
//   TEAM_MODEL_PORT=18766                                         only the scripted model, on that port, until stopped
// It prints where each sub-agent joined, one line per process (busy share, lateness), and fails
// when the team did not end by itself, a part went unreported, or the processes are not as asked.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scriptedModel, type ScriptedCall, type ScriptedRequest } from "../testing/scriptedModel";

const subs = Number(process.env.TEAM_SUBS ?? "10");
const seconds = Number(process.env.TEAM_SECONDS ?? "150");
const kill = /^(1|on|true)$/i.test(process.env.TEAM_KILL ?? "");
const REPO = path.resolve(__dirname, "..", "..", "..");
const GOAL = `Load test: walk and dig near the world spawn in ${subs} parts. Use ${subs + 1} agents.`;
const partGoal = (i: number): string => `Walk and dig near the world spawn, part ${i} of ${subs} of the load test.`;
/** How far from where the first sub-agent stood a walk goes. */
const REACH = 40;

let anchor: { x: number; z: number } | null = null;
const partStarted = new Map<string, number>();

function decide(r: ScriptedRequest): ScriptedCall {
  // The planning step: every part to a sub-agent of its own.
  if (r.tools.includes("submit_plan")) {
    const part = (goal: string, who: "sub_agent" | "parent") => ({ goal, who, expected_minutes: 30, needs_from_others: null, hands_over: null, steps: null });
    return {
      tool: "submit_plan",
      args: { decision: "split", reason: "the parts are in different places and need nothing of each other", expected_minutes_alone: 30 * subs, parts_count: subs + 1, independent: true, parts: [part("Wait for the parts and read their reports.", "parent"), ...Array.from({ length: subs }, (_, i) => part(partGoal(i + 1), "sub_agent"))], expected_minutes_split: 35, fewer_agents_because: null }
    };
  }
  const goal = /^Goal: (.*)$/m.exec(r.first)?.[1] ?? "";
  if (goal === GOAL) {
    if (r.turn === 0) return { tool: "plan_split", args: { reason: "many parts in many places", expected_minutes: 30 * subs } };
    const all = r.texts.join("\n");
    const started = new Set([...all.matchAll(/^- (\w+) for "/gm)].map((m) => m[1]));
    const ended = new Set([...all.matchAll(/(\w+) (?:ended its task|left the game)/g)].map((m) => m[1]));
    if (started.size > 0 && [...started].every((name) => ended.has(name))) return { tool: "finish", args: { success: true, summary: `${started.size} parts ended.`, criterion_observed: null } };
    if (started.size === 0 && r.turn > 2) return { tool: "finish", args: { success: false, summary: "no sub-agent was started", criterion_observed: null } };
    return { tool: "wait_agents", args: { agents: null, timeout_seconds: 60 } };
  }
  // A part: programs in a row for the time asked, then its report.
  const at = /Position \((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/.exec(r.texts.join("\n"));
  if (at) anchor ??= { x: Number(at[1]), z: Number(at[3]) };
  const began = partStarted.get(goal) ?? Date.now();
  partStarted.set(goal, began);
  if (Date.now() - began >= seconds * 1000) return { tool: "finish", args: { success: true, summary: "Walked and dug for the load test.", criterion_observed: null } };
  const a = anchor ?? { x: 0, z: 0 };
  const x = Math.round(a.x + (Math.random() * 2 - 1) * REACH);
  const z = Math.round(a.z + (Math.random() * 2 - 1) * REACH);
  const code = `
    try { await mc.goTo({ x: ${x}, z: ${z} }, { range: 2, timeoutMs: 40000 }); } catch (e) { log("walk: " + e.message); }
    for (const name of ["dirt", "grass_block", "sand"]) {
      try { await mc.collect(name, 2, { maxDistance: 10 }); break; } catch (e) { log("dig " + name + ": " + e.message); }
    }`;
  return { tool: "run_program", args: { code, timeout_seconds: 90 } };
}

interface ProcessView {
  id: number;
  pid: number | null;
  agents: number;
  busy: number | null;
  lateness: { p50Ms: number; p99Ms: number; maxMs: number } | null;
}

async function main(): Promise<number> {
  // The model alone, for a team started otherwise (the CLI as a container's own command, to stop it with docker stop).
  if (process.env.TEAM_MODEL_PORT) {
    const only = await scriptedModel(decide, Number(process.env.TEAM_MODEL_PORT));
    console.log(`the scripted model alone at ${only.url}; the root's goal: ${GOAL}`);
    await new Promise(() => undefined);
  }
  const model = await scriptedModel(decide);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-team-series-"));
  const out = path.join(dir, "runs");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    // sw2: a series is its developer's own command: the agent as a process on this PC.
    AGENT_RUNTIME: "node",
    BRAIN_PROVIDER: "compatible",
    BRAIN_BASE_URL: model.url,
    BRAIN_MODEL: "scripted",
    BRAIN_PLANNER_MODEL: "",
    BRAIN_ROUTER: "rules",
    BRAIN_BUILD: "off",
    BRAIN_CHAT: "off",
    BRAIN_MEMORY_DIR: path.join(dir, "memory"),
    BRAIN_AGENT_NAMES: "",
    CONTROL_PORT: "off",
    MC_USERNAME: "TeamBot"
  };
  const perProcess = env.BRAIN_AGENTS_PER_PROCESS?.trim() || "4";
  console.log(`team: a root and ${subs} sub-agents for ${seconds} s, ${perProcess} agents a process${env.BRAIN_MAX_PROCESSES ? `, at most ${env.BRAIN_MAX_PROCESSES} processes` : ""}, server ${env.MC_SERVER ?? "1"}; files in ${dir}`);
  const child = spawn(process.execPath, ["--import", "tsx", "src/brain/cli.ts", "--bot", "TeamBot", "--goal", GOAL, "--multiagent", "--max-agents", String(subs + 1), "--max-spawns", String(subs), "--until-empty", "--no-shelter", "--out", out], { cwd: REPO, env, stdio: ["ignore", "pipe", "pipe"] });
  const lines: string[] = [];
  const take = (chunk: Buffer): void => {
    for (const line of chunk.toString("utf8").split("\n")) {
      if (!line.trim() || /DeprecationWarning|trace-deprecation/.test(line)) continue;
      lines.push(line);
      if (/processes:|joined from worker|worker process|no room|task ended|sub-agent of|Error|error:/.test(line)) console.log(`  ${line.slice(0, 220)}`);
    }
  };
  child.stdout.on("data", take);
  child.stderr.on("data", take);
  let killed: number | null = null;
  if (kill) {
    setTimeout(() => {
      const pid = Number(/worker process 1 \(pid (\d+)\)/.exec(lines.join("\n"))?.[1]);
      if (Number.isInteger(pid) && pid > 0) {
        killed = pid;
        console.log(`  (killing worker process 1, pid ${pid})`);
        process.kill(pid, "SIGKILL");
      }
    }, (seconds * 1000) / 2).unref();
  }
  const limit = setTimeout(() => {
    console.log("  (the team did not end in time: stopping it)");
    child.kill("SIGINT");
  }, (seconds + 420) * 1000);
  const code = await new Promise<number>((resolve) => child.once("exit", (c) => resolve(c ?? 1)));
  clearTimeout(limit);
  await model.close();

  // The team's own record of its processes.
  const file = fs.existsSync(out) ? fs.readdirSync(out).find((f) => f.endsWith("_processes.jsonl")) : undefined;
  const records = file ? fs.readFileSync(path.join(out, file), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { type: string; processes?: ProcessView[] }) : [];
  const loads = records.filter((r) => r.type === "process_load").map((r) => r.processes ?? []);
  const ids = [...new Set(loads.flatMap((l) => l.map((p) => p.id)))].sort((a, b) => a - b);
  console.log("process | pid | agents (most) | busy % mean (most) | late p50 ms | late p99 ms (worst) | late max ms (worst) | samples");
  for (const id of ids) {
    const mine = loads.map((l) => l.find((p) => p.id === id)).filter((p): p is ProcessView => !!p && p.agents > 0 && p.busy !== null);
    if (mine.length === 0) continue;
    const busy = mine.map((p) => (p.busy ?? 0) * 100);
    const late = mine.map((p) => p.lateness).filter((l): l is NonNullable<ProcessView["lateness"]> => l !== null);
    const mean = (v: number[]): string => (v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "-");
    const most = (v: number[]): string => (v.length ? Math.max(...v).toFixed(1) : "-");
    console.log(`${String(id).padStart(7)} | ${mine.at(-1)?.pid ?? "?"} | ${Math.max(...mine.map((p) => p.agents))} | ${mean(busy)} (${most(busy)}) | ${mean(late.map((l) => l.p50Ms))} | ${mean(late.map((l) => l.p99Ms))} (${most(late.map((l) => l.p99Ms))}) | ${mean(late.map((l) => l.maxMs))} (${most(late.map((l) => l.maxMs))}) | ${mine.length}`);
  }
  const all = lines.join("\n");
  const inWorkers = [...all.matchAll(/(\w+) joined from worker process (\d+)/g)].map((m) => `${m[1]}:${m[2]}`);
  const reported = new Set([...all.matchAll(/sub-agent of TeamBot \(depth 1\) for "[^"]*": (\w+)/g)].map((m) => m[0])).size;
  const workers = new Set(inWorkers.map((s) => s.split(":")[1])).size;
  console.log(`exit code ${code}; ${model.requests} model requests; ${inWorkers.length} of ${subs} sub-agents in ${workers} worker process${workers === 1 ? "" : "es"}; ${reported} sub-agents in the CLI's totals${killed ? `; worker ${killed} was killed` : ""}`);
  const problems: string[] = [];
  if (code !== 0) problems.push(`the CLI ended with code ${code}`);
  if (reported < subs) problems.push(`only ${reported} of ${subs} sub-agents in the totals`);
  const oneProcess = env.BRAIN_MAX_PROCESSES?.trim() === "1";
  if (oneProcess && workers > 0) problems.push("a worker was started with BRAIN_MAX_PROCESSES=1");
  if (!oneProcess && subs + 1 > Number(perProcess) && workers < 1) problems.push("no worker process was started");
  if (/Still in the game|could not join/.test(all)) problems.push("a bot could not join or stayed");
  if (problems.length > 0) {
    console.log(`FAILED: ${problems.join("; ")}`);
    console.log(lines.slice(-25).join("\n"));
    return 1;
  }
  console.log("ok");
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  }
);
