import type { Bot } from "mineflayer";
import { Body } from "../../body/body";
import { plannerTaskTools } from "../../build/packageTools";
import { describePerception, perceptionOf, setPerception, type Perception } from "../../body/perception";
import { TaskAgent, type TaskAgentOptions } from "../../brain/agent";
import { brainBody } from "../../brain/brainBody";
import type { BrainUsage } from "../../brain/loop";
import { MemoryStore } from "../../brain/memory/store";
import { Hive, type HiveOptions } from "../../brain/spawn/hive";
import { SpawnRecords } from "../../brain/spawn/records";
import { loadSpawnSettings } from "../../brain/spawn/settings";
import { plannerClient } from "../../brain/spawn/plannerClient";
import { TaskQueue } from "../../brain/tasks/queue";
import { TaskStore } from "../../brain/tasks/store";
import { disconnect } from "../runner";
import { buildScopeOf, type AgentRunContext } from "./agent";
import { buildAssistAllowed } from "../../core/vanilla";
import type { StayingAgent } from "./brainAgent";

/**
 * The eval's sub-agents (phase 5h), with BRAIN_MULTIAGENT=on in the environment and a harness that
 * lets bots join (AgentRunContext.join): a hive for one generation of the run's agent, its
 * sub-agents on the run's memory (each its own queue, plans and journal), their records in the
 * run's trace with their names. Null with the mode off: then the run is as before.
 */
export function evalHive(ctx: AgentRunContext, memoryRoot: string, world: string, generation: number): Hive | null {
  const settings = loadSpawnSettings();
  if (!settings.on || !ctx.join) return null;
  const join = ctx.join;
  const gen = generation > 0 ? { generation } : {};
  // 6v: a planning model of its own records its calls in the owner's ledger as the run's too.
  const own = plannerClient();
  const planner = own && ctx.ledger ? ctx.ledger.client(own, "planning step") : own;
  // w6: BRAIN_JOIN=parent puts a sub-agent beside its parent (a test's site far from the world spawn):
  // a teleport, so only with MC_VANILLA=build-assist in a building scenario (src/core/vanilla.ts).
  const besideParent = joinBesideParent() && buildAssistAllowed(buildScopeOf(ctx).scope);
  ctx.trace("spawn_config", { ...settings, planner: planner?.name ?? "the working model", perception: describePerception(perceptionOf(ctx.bot)), join: besideParent ? "parent" : "spawn", ...gen });
  const options: HiveOptions = {
    settings,
    // 12d, the owner's word: eval runs stay as they were: no hand-over chest (no name chosen by a chest,
    // nothing put into a chest when a sub-agent leaves, nothing taken back when it joins, no "<name> chest").
    handOver: false,
    ...(besideParent ? { joinBesideParent: true } : {}),
    ...(planner ? { planner } : {}),
    worldSpawn: () => {
      const p = ctx.bot.spawnPoint;
      return p ? { x: p.x, y: p.y, z: p.z } : null;
    },
    join: async (name, near) => {
      const bot = await join(name, near);
      takeRootPerception(ctx.bot, bot);
      const body = new Body(bot);
      let leaving = false;
      // Its own build and package tools on its own bot (w6), as the root has them; the planner's
      // world API is served by the root's process alone.
      const { AGENT_WORLD_API_PORT: _port, ...env } = process.env;
      const taskTools = plannerTaskTools(body, { env, followsOthers: true, ...buildScopeOf(ctx), ...(ctx.ledger ? { usage: ctx.ledger.designs() } : {}), log: (event) => ctx.trace("build", { ...event, bot: name, ...gen }) });
      return {
        body: brainBody(body),
        taskTools,
        leave: async () => {
          leaving = true;
          body.reflexes.stop();
          await disconnect(bot);
        },
        onGone: (listener) => {
          bot.once("end", (reason) => {
            if (!leaving) listener(String(reason ?? "the connection ended"));
          });
        }
      };
    },
    stores: (name) => ({
      memory: MemoryStore.open(memoryRoot, world, undefined, name),
      tasks: TaskStore.open(memoryRoot, world, name),
      queue: TaskQueue.open(memoryRoot, world, name)
    }),
    traceFor: (name) => (type, data) => ctx.trace(type, { ...data, bot: name, ...gen }),
    records: SpawnRecords.open(memoryRoot, world)
  };
  // The run's dashboard (w7b) hears of each sub-agent's bot and stores.
  const hive = new Hive(ctx.control?.watchHive(options) ?? options);
  ctx.control?.attachHive(hive);
  return hive;
}

/** BRAIN_JOIN: spawn (the default, a new player at the world spawn) or parent (beside its parent; the eval only). */
export function joinBesideParent(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = (env.BRAIN_JOIN ?? "").trim().toLowerCase();
  if (raw !== "" && raw !== "spawn" && raw !== "parent") throw new Error(`BRAIN_JOIN is spawn or parent, not ${JSON.stringify(env.BRAIN_JOIN)}`);
  return raw === "parent";
}

/**
 * A sub-agent perceives as its root (5h3): the run gave the root its profile (the scenario's,
 * MC_PERCEPTION, --perception, else open); before 5h3 a sub-agent got none and saw through walls in a
 * vanilla run, without hearing or F3.
 */
export function takeRootPerception(root: Bot, child: Bot): Perception {
  const p = perceptionOf(root);
  setPerception(child, p);
  return p;
}

const add = (a: BrainUsage, b: BrainUsage): BrainUsage => ({
  llmCalls: a.llmCalls + b.llmCalls,
  inputTokens: a.inputTokens + b.inputTokens,
  cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens,
  outputTokens: a.outputTokens + b.outputTokens
});

/**
 * The run's agent: a plain TaskAgent without a hive (as before); with one, the hive's root, whose
 * usage counts its sub-agents' too (the budget is the run's), and whose end (a stop, the end of the
 * run, a restart) makes every sub-agent leave the game.
 */
export function hiveAgent(hive: Hive | null, options: TaskAgentOptions): StayingAgent {
  if (!hive) return new TaskAgent(options);
  const agent = hive.root(options);
  return {
    run: async () => {
      try {
        return await agent.run();
      } finally {
        await hive.stop("the run ended");
      }
    },
    stop: (reason) => agent.stop(reason),
    usage: () => add(agent.usage(), hive.usage()),
    status: () => agent.status(),
    addTask: (input) => agent.addTask(input)
  };
}
