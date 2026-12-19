// mp1: a worker process of a team (workers.ts starts it, workerSide.ts is what it does): forked by
// the team's main process (`npm run agent` with sub-agents on), it holds some of the team's
// sub-agents, their bots and their loops, on a thread of its own.
//
// It is a child process in the same place as its parent: the same checkout, the same container when
// the agent runs in the box (no container starts another; the box has no Docker socket), the same
// environment as the parent had it after `.env` and the dashboard's settings. It builds its own
// model client, task router and stores from that, as cli.ts and cliHive.ts do for the main process,
// and counts its calls into the same ledger file (under the file's lock).
//
// It ends on the main process's word, or when the pipe to it closes (the main process is gone): its
// agents stop, its bots leave, and it exits, so no bot plays on alone. Ctrl-C in a terminal and a
// container's stop reach every process of the group at once; a worker ignores the signal and waits
// for that word, so the hive's order holds (tasks stopped, things into the chests, out of the game).
//
// This file is the process's entry and runs when loaded: nothing imports it.
import { plannerTaskTools } from "../../build/packageTools";
import { AGENT_BUILD_DEFAULT, buildToolsSetting } from "../../build/agentTools";
import { Budget, attributedTo, budgetedClient } from "../../control/budget";
import { loadBrainConfig, memoryRoot } from "../config";
import { brainClient } from "../llm/clients";
import { MemoryStore } from "../memory/store";
import { routerClient, taskRouterFor } from "../routerClient";
import { personalitySetting, setPersonality } from "../personality";
import { setStuck, stuckSetting } from "../../core/stuck";
import { tellProcessWorld } from "../../core/worldSeen";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { Channel, parentPort } from "./channel";
import { joinServer } from "./join";
import { traceBodyNotes } from "../bodyNotes";
import { WORKER_ENV, type WorkerInit } from "./processes";
import { WorkerSide } from "./workerSide";

async function main(): Promise<void> {
  const raw = process.env[WORKER_ENV];
  if (!raw || !process.send) throw new Error("workerMain.ts is started by a team's main process (src/brain/spawn/workers.ts), not by hand");
  const init = JSON.parse(raw) as WorkerInit;
  // What its agents' own processes inherit must not make them workers.
  delete process.env[WORKER_ENV];
  const channel = new Channel(parentPort());
  // chat2: as its main process, which `npm run agent` started: on unless the setting says off.
  setPersonality(personalitySetting(process.env, "on"));
  // stuck1: and the stuck check (src/core/stuck.ts).
  setStuck(stuckSetting(process.env, "body"));
  const brainConfig = loadBrainConfig(process.env);
  const budget = new Budget({ root: memoryRoot(process.env) });
  const llm = budgetedClient(brainClient(brainConfig), budget);
  const router = taskRouterFor(process.env, "model", llm, (client, own) => (own ? budgetedClient(client, budget, { kind: "planning", who: "task router" }) : attributedTo(client, { kind: "planning", who: "task router" })));
  const small = routerClient(process.env);
  const { AGENT_WORLD_API_PORT: _port, ...withoutWorldApi } = process.env;
  // eyes1b: the world the team's main process entered, for the build tools of this process's agents (src/core/worldSeen.ts).
  tellProcessWorld(init.world);
  const usage = { spent: () => budget.exhausted(), record: (model: string, used: { inputTokens: number; cachedInputTokens: number; outputTokens: number }, source: Parameters<Budget["record"]>[2]) => budget.record(model, used, source) };
  const side = new WorkerSide(channel, {
    handOver: init.handOver,
    router,
    llm: (name) => attributedTo(llm, { kind: "agent", who: name }),
    // chat2: the voice's short calls on the router's small model when one is named, as in the main process.
    ...(small ? { voiceLlm: budgetedClient(small, budget, { kind: "agent", who: "chat voice" }) } : {}),
    // As cliHive.ts joins a sub-agent of the main process: its own build and package tools on its own
    // bot (w6); the planner's world API is the root's alone.
    join: (name) =>
      joinServer(init.config, name, (error) => channel.note("say", { who: name, line: `bot error: ${error.message}` }), init.perception, (body) => (
        // wall2 (bodyNotes.ts): the walls' notes into its trace, passed on as its other records are.
        traceBodyNotes(body.bot, (type, data) => channel.note("trace", { name, type, data })),
        plannerTaskTools(body, { env: withoutWorldApi, setting: buildToolsSetting(process.env, AGENT_BUILD_DEFAULT), followsOthers: true, scope: { kind: "cli" }, log: (event) => channel.note("trace", { name, type: "build", data: event }), usage })
      )),
    stores: (name) => ({ memory: MemoryStore.open(init.memoryDir, init.world, undefined, name), tasks: TaskStore.open(init.memoryDir, init.world, name), queue: TaskQueue.open(init.memoryDir, init.world, name) })
  });
  side.shareRegistries();
  let ending = false;
  const end = (reason: string): void => {
    if (ending) return;
    ending = true;
    void side
      .stopAll(reason)
      .catch(() => undefined)
      .then(() => {
        budget.flush();
        process.exit(0);
      });
  };
  channel.on<{ reason: string }>("shutdown", (d) => end(d.reason));
  channel.onClose(() => end("the team's main process is gone"));
  // The group's signal (Ctrl-C, a container's stop) is the main process's to act on.
  process.on("SIGINT", () => undefined);
  process.on("SIGTERM", () => undefined);
  channel.note("ready", { pid: process.pid });
}

main().catch((error: unknown) => {
  console.error(`worker process: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
  process.exit(1);
});
