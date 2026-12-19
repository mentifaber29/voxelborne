import { fork } from "node:child_process";
import path from "node:path";
import type { EvalConfig } from "../../eval/config";
import type { Perception } from "../../body/perception";
import { agentTrace, type TraceWriter } from "../../eval/trace";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { Hive, type JoinedBody } from "./hive";
import type { TraceFn } from "../loop";
import { plannerTaskTools } from "../../build/packageTools";
import { AGENT_BUILD_DEFAULT, buildToolsSetting } from "../../build/agentTools";
import { lendEyes } from "../../build/worldEyes";
import { joinServer } from "./join";
import { traceBodyNotes } from "../bodyNotes";
import { SpawnRecords } from "./records";
import { plannerClient } from "./plannerClient";
import type { SpawnSettings } from "./settings";
import type { HiveControl } from "../../control/wire";
import { processBusy, processLateness } from "../../core/processLoad";
import { childPort } from "./channel";
import { WORKER_ENV, describeProcessSettings, loadProcessSettings, type WorkerInit } from "./processes";
import { WorkerPool } from "./workers";

export interface CliHiveOptions {
  settings: SpawnSettings;
  config: EvalConfig;
  memoryDir: string;
  world: string;
  /** Directory and time stamp of the traces: a sub-agent's is `<stamp>_agent_<name>.jsonl` beside its root's. */
  out: string;
  stamp: string;
  /** A console line, with the agent's name. */
  say(who: string, line: string): void;
  /** The profile the CLI gives its own bots (--perception, MC_PERCEPTION, open): its sub-agents get it too (5h3). */
  perception?: Perception;
  /** The dashboard (w7, src/control): each sub-agent's records, stores and bot, and the planner's calls through the budget. */
  control?: HiveControl;
}

/**
 * The hive of `npm run agent` with the mode on: sub-agents join the same server as bots of this
 * process, each with its own trace file, the world's memory, its own queue, plans and journal, and
 * the console's lines for its tasks. What else they get (the model, owners, compaction) is the
 * root agent's own.
 */
export function cliHive(o: CliHiveOptions): Hive {
  // One file per name: a name that comes again in this process writes on in it.
  const files = new Map<string, TraceWriter>();
  const own = plannerClient();
  const planner = own && o.control ? o.control.budgeted(own, { kind: "planning", who: "planning step" }) : own;
  if (planner) o.say("planner", `the planning step uses ${planner.name}`);
  const traceOf = (name: string): TraceFn => {
    // 28c2 (docs/phases/28c2.md): queued as the root's (agentTrace); a worker's sub-agent's records are written here too.
    const file = files.get(name) ?? agentTrace(path.resolve(o.out, `${o.stamp}_agent_${name}.jsonl`));
    files.set(name, file);
    o.control?.subTrace(name, file.filePath);
    return (type, data) => {
      file.write(type, data);
      o.control?.tap(name, type, data);
      if (type === "agent_task_start") o.say(name, `task: ${String(data.goal)}`);
      if (type === "agent_task_end") o.say(name, `task ended: ${String(data.goal)}: ${String(data.outcome)}${data.summary ? ` - ${String(data.summary).slice(0, 200)}` : ""}`);
      if (type === "talk_said") o.say(name, `-> ${String(data.to)}${data.whisper ? " (whisper)" : ""}: ${String(data.text)}`);
      if (type === "chat_line") o.say(name, `-> chat: ${String(data.text)}`);
      if (type === "talk_heard" && (data.listen || data.note)) o.say(name, `${String(data.from)}${data.owner ? " (owner)" : ""}${data.whisper ? " whispers" : ""}: ${String(data.text)}`);
    };
  };
  const withoutWorldApi = (): NodeJS.ProcessEnv => {
    const { AGENT_WORLD_API_PORT: _port, ...env } = process.env;
    return env;
  };
  // mp1: a team larger than one process holds (BRAIN_AGENTS_PER_PROCESS) goes on in worker processes:
  // child processes of this one, in the same place (the same container in the box), each with the
  // bodies and brains of its sub-agents on a thread of its own. The hive stays here, whole.
  const processes = loadProcessSettings(process.env, o.settings.maxAgents);
  o.say("processes", describeProcessSettings(processes));
  let processTrace: TraceWriter | null = null;
  const traceProcesses = (type: string, data: Record<string, unknown>): void => {
    processTrace ??= agentTrace(path.resolve(o.out, `${o.stamp}_processes.jsonl`));
    processTrace.write(type, data);
  };
  const pool =
    processes.maxProcesses > 1
      ? new WorkerPool({
          settings: processes,
          say: (line) => o.say("processes", line),
          trace: traceProcesses,
          start: (id) => {
            // Without the RCON password: a worker sends no command. The keys are its environment's, as this process's.
            const init: WorkerInit = { id, config: { ...o.config, rconPassword: "" }, ...(o.perception ? { perception: o.perception } : {}), memoryDir: o.memoryDir, world: o.world, handOver: true };
            // The same loader as this process runs under (tsx): fork passes process.execArgv on.
            const child = fork(path.join(__dirname, `workerMain${path.extname(__filename)}`), [], { env: { ...process.env, [WORKER_ENV]: JSON.stringify(init) } });
            return childPort(child);
          }
        })
      : null;
  pool?.shareRegistries();
  const joinHere = (name: string): Promise<JoinedBody> =>
    joinServer(o.config, name, (error) => o.say(name, `bot error: ${error.message}`), o.perception, (body) => (lendEyes(body.bot), traceBodyNotes(body.bot, traceOf(name)), plannerTaskTools)(body, { env: withoutWorldApi(), setting: buildToolsSetting(process.env, AGENT_BUILD_DEFAULT), followsOthers: true, scope: { kind: "cli" }, log: (event) => traceOf(name)("build", event), ...(o.control ? { usage: o.control.usageSink() } : {}) }));
  const hive = new Hive({
    settings: o.settings,
    // 12d: the hand-over chest (a sub-agent's things into a chest beside it, its kit back at its next join).
    handOver: true,
    // chat4: for whom an owner's line is that names a sub-agent is one ruling for the team.
    rulings: true,
    ...(planner ? { planner } : {}),
    // Its own build and package tools on its own bot (w6); the planner's world API is the root's alone.
    join: (name, near) => (pool ? pool.join(name, near, () => joinHere(name)) : joinHere(name)).then((joined) => (o.control?.subJoined(name, joined.body), joined)),
    ...(pool
      ? {
          room: () => pool.room(),
          // A sub-agent in a worker process: its queue and the world's memory are files both processes
          // read under their locks; its plans are the worker's, and what it tells of them is read here.
          remoteStores: (name, tasks) => {
            const stores = { memory: MemoryStore.open(o.memoryDir, o.world, undefined, name), queue: TaskQueue.open(o.memoryDir, o.world, name) };
            o.control?.subStores(name, { tasks, queue: stores.queue });
            return stores;
          },
          afterStop: () => pool.stop()
        }
      : {}),
    stores: (name) => {
      const stores = { memory: MemoryStore.open(o.memoryDir, o.world, undefined, name), tasks: TaskStore.open(o.memoryDir, o.world, name), queue: TaskQueue.open(o.memoryDir, o.world, name) };
      o.control?.subStores(name, stores);
      return stores;
    },
    traceFor: traceOf,
    records: SpawnRecords.open(o.memoryDir, o.world),
    say: o.say
  });
  pool?.attach(hive);
  if (!pool) {
    // One process: its load every half minute while it holds sub-agents, in the same record a team
    // of several writes (the pool's), so that the two can be laid side by side.
    const timer = setInterval(() => {
      try {
        if (hive.agentsInGame() > 1) traceProcesses("process_load", { processes: [{ id: 0, pid: process.pid, agents: hive.agentsInGame(), busy: processBusy(), lateness: processLateness() }] });
      } catch {
        // the record is no reason to fail
      }
    }, 30_000);
    timer.unref?.();
  }
  return hive;
}
