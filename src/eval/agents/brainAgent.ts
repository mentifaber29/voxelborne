import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Body } from "../../body/body";
import { brainBody } from "../../brain/brainBody";
import { chatRulingsOn, type TaskRouting } from "../../brain/router";
import { routerClient, taskRouterFor } from "../../brain/routerClient";
import { plannerTaskTools } from "../../build/packageTools";
import { buildScopeOf } from "./agent";
import { loadBrainConfig, type BrainConfig } from "../../brain/config";
import { DEFAULT_DIRECTOR_LIMITS, type DirectorLimits, type DirectorResult } from "../../brain/director";
import { brainClient } from "../../brain/llm/clients";
import { TaskAgent, type AgentStatus, type TaskAgentOptions } from "../../brain/agent";
import { idleRoutine } from "../../brain/idle";
import { DEFAULT_LIMITS, type BrainLimits, type BrainResult, type BrainUsage } from "../../brain/loop";
import { TaskQueue, type Priority } from "../../brain/tasks/queue";
import { MemoryStore } from "../../brain/memory/store";
import { TaskStore } from "../../brain/tasks/store";
import { TeamBoard } from "../../brain/team/board";
import type { Bot } from "mineflayer";
import type { LlmClient } from "../../brain/llm/types";
import type { UsageSink } from "../../control/wire";
import type { AgentAdapter, AgentFinish, AgentRunContext, AgentSession } from "./agent";
import { evalHive, hiveAgent } from "./hiveSession";
import { chatLineSetting, describeChatLineSetting, type ChatLineSetting } from "../../brain/talk/chatLine";
import { personalitySetting, setPersonality } from "../../brain/personality";
import { setStuck, stuckSetting } from "../../core/stuck";
import { resumeSightings, seedRunMemory } from "../resume";

/** About what one model call costs in a long task, input and output (5f: 30 to 60 thousand in 4m's Nether runs). */
const TOKENS_PER_CALL = 120_000;

/**
 * The loop's and the director's own limits for a run's budget: never sooner than the budget, which
 * the harness enforces. The defaults (300 turns, 30 M tokens, 2 hours; the director 3 hours, 16
 * workers) would end a run of hours before its budget (5f): 4m's k5 made 244 calls in its hour.
 */
export function limitsForBudget(budget: { maxSeconds: number; maxLlmCalls?: number; maxTokens?: number; restartSeconds?: number }): { limits: Partial<BrainLimits>; directorLimits: Partial<DirectorLimits> } {
  const wall = budget.maxSeconds * 1000 + 60_000;
  const calls = budget.maxLlmCalls ?? 0;
  const tokens = Math.max(budget.maxTokens ?? 0, calls * TOKENS_PER_CALL);
  return {
    limits: {
      maxTurns: Math.max(DEFAULT_LIMITS.maxTurns, calls),
      maxTokens: Math.max(DEFAULT_LIMITS.maxTokens, tokens),
      maxWallMs: Math.max(DEFAULT_LIMITS.maxWallMs, wall),
      ...(budget.restartSeconds ? { restartMs: budget.restartSeconds * 1000 } : {})
    },
    directorLimits: {
      maxWallMs: Math.max(DEFAULT_DIRECTOR_LIMITS.maxWallMs, wall),
      maxTokens: Math.max(DEFAULT_DIRECTOR_LIMITS.maxTokens, tokens),
      maxWorkers: Math.max(DEFAULT_DIRECTOR_LIMITS.maxWorkers, Math.ceil(budget.maxSeconds / 1200)),
      maxTurns: Math.max(DEFAULT_DIRECTOR_LIMITS.maxTurns, Math.ceil(budget.maxSeconds / 300))
    }
  };
}

export function finishFromResult(result: BrainResult | DirectorResult): AgentFinish {
  switch (result.outcome) {
    case "finished":
      return { claimedSuccess: result.success, note: result.summary };
    case "gave_up":
      return { claimedSuccess: false, note: `gave up: ${result.summary}` };
    case "limit":
      return { claimedSuccess: false, note: `brain limit: ${result.summary}` };
    case "stopped":
      return { claimedSuccess: false, note: "stopped" };
  }
}

/** What both LLM agents need. */
interface RunSetup {
  config: BrainConfig;
  /**
   * chat1: the agents' status lines in public chat. Off unless BRAIN_CHAT is set: no player reads an
   * eval run's chat, and the line's runs keep the requests of the runs before them.
   */
  chat: ChatLineSetting | null;
  /** The model's client, its calls not yet named in the owner's ledger: `clientFor` names them by bot. */
  llm: LlmClient;
  body: Body;
  /** Root of this run's memory: one world, "eval", inside. */
  memoryRoot: string;
  agent: string;
}

/** The world name of every eval run's memory; the directory is the run's own. */
const EVAL_WORLD = "eval";

/**
 * 6s, the owner's rule (2026-11-21): an eval run is a vanilla run from zero, so every run gets a fresh,
 * empty memory in a temporary directory of its own (places, helpers, each agent's knowledge.md and
 * profile.md), independent of other runs and of BRAIN_MEMORY_DIR. Within the run it is kept: a death
 * changes nothing in it, and a restart (stores below) opens the same directory again from disk.
 */
export function runMemoryRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mc-brain-memory-"));
}

/** What both LLM agents need, with the run's own fresh memory (runMemoryRoot). */
function setUp({ bot, trace }: AgentRunContext): RunSetup {
  const config = loadBrainConfig();
  // llm1: BRAIN_PROVIDER's client (OpenAI's as before unless set).
  const llm = brainClient(config);
  const memoryRoot = runMemoryRoot();
  const body = new Body(bot);
  const chat = chatLineSetting(process.env, "off");
  // chat2: an eval run measures the plain agent: no profile in any context, whatever the bots'
  // names, unless BRAIN_PERSONALITY=on asks for a run with personalities. Said before the memory opens.
  const personality = personalitySetting(process.env, "off");
  setPersonality(personality);
  // stuck1 (src/core/stuck.ts): an eval run only writes down what the stuck check sees (brain_stuck):
  // the agent measured stays the one of before, and its traces say where the check would have spoken.
  setStuck(stuckSetting(process.env, "watch"));
  trace("brain_config", {
    // llm1: only another provider is named, so an OpenAI run's trace is as before.
    ...(config.provider !== "openai" ? { provider: config.provider } : {}),
    // llm4: an entry of the providers file with its format and address, the file may change later.
    ...(config.custom ? { providerFormat: config.custom.format, ...(config.custom.baseUrl ? { providerBaseUrl: config.custom.baseUrl } : {}) } : {}),
    model: config.model,
    reasoningEffort: config.reasoningEffort ?? "model default",
    compactAtInputTokens: config.compactAtInputTokens,
    memoryDir: path.join(memoryRoot, EVAL_WORLD),
    chat: describeChatLineSetting(chat),
    // Only a run with personalities says so: a plain run's trace is as before.
    ...(personality === "on" ? { personality } : {})
  });
  return { config, chat, llm, body, memoryRoot, agent: bot.username ?? "agent" };
}

/**
 * 6v: the client of one bot of the run, its calls (and its sub-agents' and planning step's, through
 * `as`) recorded in the owner's ledger as the run's, never limited; the model's own without a ledger.
 */
export function clientFor(ctx: Pick<AgentRunContext, "ledger">, llm: LlmClient, bot: string): LlmClient {
  return ctx.ledger ? ctx.ledger.client(llm, bot) : llm;
}

/**
 * w10: the task router of an eval run, its calls in the ledger as the run's.
 *
 * rt3 (docs/phases/rt3.md), the owner's word of 2026-12-13: an eval run asks the router as npm run agent does
 * (BRAIN_ROUTER unset: model). Until then it was on the rules unless switched on by hand, so that a measured run
 * changed only on purpose; but then every measurement was one of the word lists (src/build/goals.ts, endRun.ts, the
 * packs' goal words), which the agent a user starts never asks. BRAIN_ROUTER=rules gives a run of before: the words
 * decide, for a comparison or when no model should be asked beside the task's.
 */
export const EVAL_ROUTER_DEFAULT = "model" as const;

export function routerOf(ctx: Pick<AgentRunContext, "ledger">, llm: LlmClient, bot: string, env: NodeJS.ProcessEnv = process.env): { router?: TaskRouting } {
  const router = taskRouterFor(env, EVAL_ROUTER_DEFAULT, llm, (client) => clientFor(ctx, client, bot));
  return router ? { router } : {};
}

/**
 * rt9 (docs/phases/rt9.md), the owner's word of 2026-12-13: the two short calls about a chat line (rt6: is a public
 * line spoken to the whole team; rt7: did an answer only promise an action) in an eval run too, as npm run agent has
 * them, the word lists only the net. On where the router is asked (BRAIN_ROUTER=rules: the words, a run of before);
 * on the router's small model when one is named (BRAIN_ROUTER_MODEL: the agents' voice client, as in cli.ts), else
 * on the task's own; their calls in the ledger as the run's.
 */
export function chatRulingsOf(ctx: Pick<AgentRunContext, "ledger">, bot: string, env: NodeJS.ProcessEnv = process.env): Pick<TaskAgentOptions, "teamRulings" | "judgePromises" | "voiceLlm"> {
  if (!chatRulingsOn(env, EVAL_ROUTER_DEFAULT)) return {};
  const small = routerClient(env);
  return { teamRulings: true, judgePromises: true, ...(small ? { voiceLlm: clientFor(ctx, small, bot) } : {}) };
}

/** 6v: the build tools' designs through /v1 in the owner's ledger as the run's (never refused). */
export function designUsageOf(ctx: Pick<AgentRunContext, "ledger">): { usage?: UsageSink } {
  return ctx.ledger ? { usage: ctx.ledger.designs() } : {};
}

/** What a session needs of a staying agent (TaskAgent). */
export interface StayingAgent {
  run(): Promise<AgentStatus>;
  stop(reason: string): void;
  usage(): BrainUsage;
  status(): AgentStatus;
  addTask(input: { goal: string; priority?: Priority; by?: string }): unknown;
}

const NO_BRAIN_USAGE: BrainUsage = { llmCalls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };

const addUsage = (a: BrainUsage, b: BrainUsage): BrainUsage => ({
  llmCalls: a.llmCalls + b.llmCalls,
  inputTokens: a.inputTokens + b.inputTokens,
  cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens,
  outputTokens: a.outputTokens + b.outputTokens
});

/**
 * A session on an agent that stays between tasks. The harness gives it tasks (`addTask`) and reads
 * whether it waits (`status`); `finished` settles only if the agent breaks (or ends by itself). A
 * restart stops the agent as Ctrl-C stops `npm run agent` and starts the next generation that
 * `start` builds, on the same memory and queue read again from disk: the task that was running goes
 * on first. `usage` and the tasks' ends count every generation.
 */
export function stayingSession(start: (generation: number) => StayingAgent, onEnd: () => void = () => undefined): AgentSession {
  let generation = 0;
  let agent = start(0);
  let running = agent.run();
  let before = NO_BRAIN_USAGE;
  const endedBefore: AgentStatus["ended"] = [];
  let settle!: (finish: AgentFinish) => void;
  let fail!: (error: unknown) => void;
  const finished = new Promise<AgentFinish>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });
  const watch = (gen: number, promise: Promise<AgentStatus>): void => {
    promise.then(
      (status) => {
        if (gen !== generation) return;
        const last = status.ended[status.ended.length - 1];
        settle({ claimedSuccess: last?.claimedSuccess === true, note: `the agent ended${last ? `; its last task "${last.goal}" ended ${last.outcome}` : ""}` });
      },
      (error) => {
        if (gen === generation) fail(error);
      }
    );
  };
  watch(0, running);
  let ended = false;
  return {
    finished,
    stop: async () => {
      if (ended) return;
      ended = true;
      generation += 1;
      agent.stop("the run ended");
      await running.catch(() => undefined);
      onEnd();
    },
    usage: () => addUsage(before, agent.usage()),
    addTask: ({ goal, urgent }) => {
      agent.addTask({ goal, priority: urgent ? "urgent" : "normal", by: "harness" });
    },
    status: () => {
      const now = agent.status();
      return { idleSince: now.idleSince, ended: [...endedBefore, ...now.ended] };
    },
    restart: async () => {
      const old = agent;
      const oldRun = running;
      generation += 1;
      old.stop("stopped by the user");
      await oldRun.catch(() => undefined);
      before = addUsage(before, old.usage());
      endedBefore.push(...old.status().ended);
      agent = start(generation);
      running = agent.run();
      watch(generation, running);
    }
  };
}

/**
 * The stores of one generation, opened from the run's memory directory: the world's memory with the
 * agent's own files (agents/<bot>/); in a team, the memory says which agent writes.
 */
export function runStores(memoryRoot: string, agent: string, team = false): { memory: MemoryStore; tasks: TaskStore; queue: TaskQueue } {
  return {
    memory: MemoryStore.forAgent(memoryRoot, EVAL_WORLD, agent, team),
    tasks: TaskStore.open(memoryRoot, EVAL_WORLD, agent),
    queue: TaskQueue.open(memoryRoot, EVAL_WORLD, agent)
  };
}

function stores(run: RunSetup, agent = run.agent, team = false): { memory: MemoryStore; tasks: TaskStore; queue: TaskQueue } {
  return runStores(run.memoryRoot, agent, team);
}

/** What a run leaves: memory, the queue, the plan files and the journal, into the trace. */
function traceFinal(trace: AgentRunContext["trace"], memory: MemoryStore, tasks: TaskStore, queue: TaskQueue): void {
  trace("memory_final", memory.snapshot());
  trace("tasks_final", { queueFile: queue.file, queue: queue.list(), plansDir: tasks.plansDir, plan: tasks.current, open: tasks.openTasks(), journal: tasks.journal });
}

/** A generation's own trace: records of a restarted agent say which generation wrote them. */
const traceOf =
  (ctx: AgentRunContext, generation: number) =>
  (type: string, data: Record<string, unknown>): void =>
    ctx.trace(type, generation > 0 ? { ...data, generation } : data);

/**
 * A team scenario: one staying agent per bot, all on the run's one memory and the team's board,
 * each with its own queue, plans, journal and model context. The session's usage is theirs together;
 * it waits (status) once every one of them waits, and its tasks' ends are all of theirs in order.
 */
function teamSession(ctx: AgentRunContext, run: RunSetup, director: boolean, team: NonNullable<AgentRunContext["team"]>): AgentSession {
  const board = TeamBoard.open(run.memoryRoot, EVAL_WORLD);
  const bots: Bot[] = [ctx.bot, ...team.mates];
  const names = bots.map((b) => b.username);
  ctx.control?.attachBoard?.(board, names);
  if (ctx.goal.trim()) {
    if (team.goalToBoard) {
      const { task } = board.post({ goal: ctx.goal, by: team.by });
      ctx.trace("board_post", { id: task.id, goal: task.goal, by: team.by });
    } else {
      TaskQueue.open(run.memoryRoot, EVAL_WORLD, names[0]).add({ goal: ctx.goal, by: "harness" });
    }
  }
  const members = bots.map((bot, i) => {
    const own = stores(run, bot.username, true);
    const body = brainBody(i === 0 ? run.body : new Body(bot));
    const trace = (type: string, data: Record<string, unknown>): void => ctx.trace(type, { ...data, bot: bot.username });
    const agent = new TaskAgent({
      llm: clientFor(ctx, run.llm, bot.username),
      body,
      ...own,
      trace,
      director,
      cacheKey: `mc-brain-${randomUUID()}`,
      compactAtInputTokens: run.config.compactAtInputTokens,
      owners: ctx.owners ?? [],
      ...(run.chat ? { chat: run.chat } : {}),
      ...(ctx.deadline !== undefined ? { deadline: ctx.deadline } : {}),
      ...(ctx.budget ? limitsForBudget(ctx.budget) : {}),
      team: { board, mates: names.filter((n) => n !== bot.username) },
      ...(run.config.idleShelter ? { idle: idleRoutine(body, trace) } : {}),
      // rt3: a team's members ask the router too (they never did, whatever BRAIN_ROUTER said).
      ...routerOf(ctx, run.llm, bot.username),
      // rt9: and the two short calls about a chat line (a line to the whole team, a promise), as npm run agent.
      ...chatRulingsOf(ctx, bot.username)
    });
    ctx.control?.addRoot({ name: bot.username, body, tasks: own.tasks, queue: own.queue, agent });
    return { name: bot.username, agent, own, running: agent.run() };
  });
  const finished = Promise.all(members.map((m) => m.running)).then((statuses): AgentFinish => {
    const ends = statuses.flatMap((s) => s.ended).sort((a, b) => a.at - b.at);
    const last = ends[ends.length - 1];
    return { claimedSuccess: last?.claimedSuccess === true, note: `the agents ended${last ? `; the last task "${last.goal}" ended ${last.outcome}` : ""}` };
  });
  let ended = false;
  return {
    finished,
    stop: async () => {
      if (ended) return;
      ended = true;
      for (const m of members) m.agent.stop("the run ended");
      await Promise.all(members.map((m) => m.running.catch(() => undefined)));
      for (const m of members) traceFinal((type, data) => ctx.trace(type, { ...data, bot: m.name }), m.own.memory, m.own.tasks, m.own.queue);
      ctx.trace("board_final", { file: board.file, tasks: board.list(), members: board.members() });
    },
    usage: () => members.reduce((sum, m) => addUsage(sum, m.agent.usage()), NO_BRAIN_USAGE),
    addTask: ({ goal, urgent, agent, board: toBoard }) => {
      if (toBoard) {
        const { task } = board.post({ goal, by: team.by });
        ctx.trace("board_post", { id: task.id, goal: task.goal, by: team.by });
        return;
      }
      (members[agent ?? 0] ?? members[0]).agent.addTask({ goal, priority: urgent ? "urgent" : "normal", by: "harness" });
    },
    status: () => {
      const all = members.map((m) => m.agent.status());
      const idle = all.every((s) => s.idleSince !== null);
      return {
        idleSince: idle ? Math.max(...all.map((s) => s.idleSince ?? 0)) : null,
        ended: all.flatMap((s) => s.ended).sort((a, b) => a.at - b.at)
      };
    }
  };
}

/**
 * An eval run of the staying agent (src/brain/agent.ts): the scenario's goal is its first task in
 * the queue, later tasks come through `addTask`, each task in a loop of its own.
 */
function stayingAdapter(name: string, description: string, director: boolean): AgentAdapter {
  return {
    name,
    description,
    teams: true,
    async start(ctx) {
      const run = setUp(ctx);
      if (ctx.team) return teamSession(ctx, run, director, ctx.team);
      // 11u (--resume): the run's fresh memory seeded from the old run's end before the stores open it; the queue's
      // running task then goes on from its plan and last summary (loop.ts resumedFirstMessage), as after a restart.
      if (ctx.resume) ctx.trace("memory_resumed", { from: ctx.resume.trace, ...seedRunMemory(run.memoryRoot, EVAL_WORLD, run.agent, ctx.resume) });
      // 11x: what the body's eyes noted in the old run (the warped forests, the lava lakes, the fortresses) back into its
      // books, the Body made: mc.pearlHunt goes to the forest the old run knew, not outward from where it stands.
      if (ctx.resume) ctx.trace("resume_sightings", { from: ctx.resume.trace, ...resumeSightings(ctx.bot, ctx.resume.sightings) });
      let current = stores(run);
      if (ctx.goal.trim()) current.queue.add({ goal: ctx.goal, by: "harness" });
      return stayingSession(
        (generation) => {
          const hive = evalHive(ctx, run.memoryRoot, EVAL_WORLD, generation);
          current = stores(run, run.agent, hive !== null);
          const body = brainBody(run.body);
          const trace = traceOf(ctx, generation);
          const agent = hiveAgent(hive, {
            llm: clientFor(ctx, run.llm, run.agent),
            body,
            ...current,
            trace,
            director,
            // A new process would have a new key: nothing of the old context is cached for it.
            cacheKey: `mc-brain-${randomUUID()}`,
            compactAtInputTokens: run.config.compactAtInputTokens,
            // The scenario's player when it is an owner; an eval run never takes BRAIN_OWNERS.
            owners: ctx.owners ?? [],
            ...(run.chat ? { chat: run.chat } : {}),
            ...(ctx.deadline !== undefined ? { deadline: ctx.deadline } : {}),
            ...(ctx.budget ? limitsForBudget(ctx.budget) : {}),
            ...(run.config.idleShelter ? { idle: idleRoutine(body, trace) } : {}),
            // The build tools (w3, BRAIN_BUILD); with sub-agents on, beside the hive's (w6), as every sub-agent has them.
            taskTools: plannerTaskTools(run.body, { log: (event) => trace("build", event), ...buildScopeOf(ctx), ...designUsageOf(ctx) }),
            // w10, rt3: the router, as for npm run agent (BRAIN_ROUTER=rules: the goal's words, a run of before rt3).
            ...routerOf(ctx, run.llm, run.agent),
            // rt9: and the two short calls about a chat line (a line to the whole team, a promise), as npm run agent.
            ...chatRulingsOf(ctx, run.agent)
          });
          ctx.control?.addRoot({ name: run.agent, body, tasks: current.tasks, queue: current.queue, agent });
          return agent;
        },
        () => traceFinal(ctx.trace, current.memory, current.tasks, current.queue)
      );
    }
  };
}

/**
 * The single-context agent: one conversation per task, with memory, compaction, a saved plan and a
 * queue (src/brain/loop.ts, src/brain/agent.ts).
 */
export const brainAgent = stayingAdapter("brain", "LLM agent loop with memory, compaction, a saved plan and a queue of tasks, one context per task (needs OPENAI_API_KEY, or ANTHROPIC_API_KEY with BRAIN_PROVIDER=anthropic).", false);

/** One context per milestone: a director plans milestones, a fresh worker plays each (src/brain/director.ts). */
export const directorAgent = stayingAdapter("director", "Director with milestones, each played by a fresh agent loop; shared memory, a saved plan and a queue (needs OPENAI_API_KEY, or ANTHROPIC_API_KEY with BRAIN_PROVIDER=anthropic).", true);
