import { evaluate, type Condition } from "../core/conditions";
import type { WorldState } from "../core/worldState";
import type { BrainBody } from "./brainBody";
import type { ConversationItem, LlmClient, LlmResponse, ToolCallItem, ToolDefinition } from "./llm/types";
import { Brain, type BrainLimits, type BrainOutcome, type BrainResult, type BrainUsage, type StopKind, type TraceFn } from "./loop";
import { memoryDigest, nearbyPlacesLine } from "./memory/digest";
import { MemoryRecorder } from "./memory/recorder";
import type { MemoryStore } from "./memory/store";
import { CONDITION_SCHEMA_DEFS, PlanInputError, ago, parseCondition } from "./plan";
import { NO_TOOL_REMINDER } from "./prompt";
import { renderObservation } from "./render";
import { withChests } from "./worldView";
import type { DeathWatch } from "./deathWatch";
import { withRetry } from "./llm/retry";
import { journalDigest, sessionsText } from "./tasks/describe";
import { TaskStore, type SavedMilestone, type SavedTask, type TaskOutcome } from "./tasks/store";
import type { TalkHandler } from "./talk/tools";
import type { BesideOutcome } from "./talk/beside";
import type { ChatLineSink } from "./talk/chatLine";
import type { GiveUpAsk, StepAsk, StepRouting } from "./stepRouter";

export interface MilestoneInput {
  title: string;
  /** What the worker should do and what matters. */
  instruction: string;
  doneWhen?: Condition;
}

export interface Milestone extends MilestoneInput {
  status: "pending" | "done" | "failed";
  /** Worker runs spent on it. */
  attempts: number;
  /** Its condition held at some moment while a worker ran. */
  verified: boolean;
  /** ISO time code first saw its condition hold. */
  verifiedAt?: string;
  lastCheck?: string;
}

export interface DirectorLimits {
  /** Worker runs in total. */
  maxWorkers: number;
  /** The director's own LLM calls. */
  maxTurns: number;
  /** Input plus output tokens of the director and all workers. */
  maxTokens: number;
  maxWallMs: number;
}

export const DEFAULT_DIRECTOR_LIMITS: DirectorLimits = { maxWorkers: 16, maxTurns: 40, maxTokens: 60_000_000, maxWallMs: 3 * 60 * 60 * 1000 };
/** One milestone gets at most this much; a worker that needs more should have had a smaller milestone. */
export const DEFAULT_WORKER_LIMITS: Partial<BrainLimits> = { maxTurns: 150, maxWallMs: 40 * 60 * 1000 };
/** A milestone that failed this often as written must be rewritten. */
const MAX_ATTEMPTS_AS_WRITTEN = 2;
const MAX_MILESTONES = 12;
const TEXT_ANSWERS_TO_GIVE_UP = 2;

export interface DirectorOptions {
  llm: LlmClient;
  body: BrainBody;
  memory: MemoryStore;
  goal: string;
  trace?: TraceFn;
  cacheKey?: string;
  limits?: Partial<DirectorLimits>;
  workerLimits?: Partial<BrainLimits>;
  compactAtInputTokens?: number;
  checkIntervalMs?: number;
  /** The plan file (milestones, the worker's steps) and the journal. Default: in memory only. */
  tasks?: TaskStore;
  /** The queue's id of the task (see BrainOptions.taskId). */
  taskId?: string;
  /** Players talking to the bot: each worker's context gets their lines and the talking tools (BrainOptions.talk). */
  talk?: TalkHandler;
  /** The agent's team as text, for each worker's context (BrainOptions.team). */
  team?: () => string;
  /** The agent's death watch and the run's end, for each worker (BrainOptions.deaths, BrainOptions.deadline). */
  deaths?: DeathWatch;
  deadline?: number;
  /** chat1: the agent's status lines, for each worker's loop (BrainOptions.chat); the director's own tools carry none. */
  chat?: ChatLineSink;
  /**
   * rt1: the router's word on the whole task (BrainOptions.endRun, endStay), for every worker: a run for the dragon keeps its
   * rules through every milestone, whatever a milestone's own title names. Absent: each worker by its milestone's words, as before.
   */
  endRun?: boolean;
  endStay?: string | null;
  /** rt2: the step router for each worker's plan (BrainOptions.steps); a worker's steps are told the whole task too. */
  steps?: StepRouting;
}

export interface DirectorResult {
  outcome: BrainOutcome;
  success: boolean;
  summary: string;
  milestones: Milestone[];
  workers: number;
  usage: BrainUsage;
}

export const SET_MILESTONES: ToolDefinition = {
  name: "set_milestones",
  description:
    "Stores the milestones that are not done yet, in order; done ones stay as they are. The first one then runs at once and its report is the result.",
  parameters: {
    type: "object",
    properties: {
      milestones: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string", description: "What the milestone achieves, e.g. \"Get an iron pickaxe\"." },
            instruction: { type: "string", description: "What the worker should do and what matters: where, what to bring, what to save, what to avoid." },
            done_when: { anyOf: [{ $ref: "#/$defs/condition" }, { type: "null" }] }
          },
          required: ["title", "instruction", "done_when"],
          additionalProperties: false
        }
      }
    },
    required: ["milestones"],
    additionalProperties: false,
    $defs: CONDITION_SCHEMA_DEFS
  }
};

export const RUN_NEXT: ToolDefinition = {
  name: "run_next",
  description: "Runs the next milestone that is not done, as it is. Its report is the result.",
  parameters: { type: "object", properties: {}, required: [], additionalProperties: false }
};

/** The director's finish: the worker's has a criterion field, which milestones do not need. */
export const DIRECTOR_FINISH: ToolDefinition = {
  name: "finish",
  description: "Ends the run. success: true when the goal is reached, false when it cannot be reached. The summary says what was done or why it failed.",
  parameters: {
    type: "object",
    properties: {
      success: { type: "boolean" },
      summary: { type: "string", description: "One or two sentences." }
    },
    required: ["success", "summary"],
    additionalProperties: false
  }
};

export const DIRECTOR_TOOLS: ToolDefinition[] = [SET_MILESTONES, RUN_NEXT, DIRECTOR_FINISH];

export const DIRECTOR_PROMPT = `You direct a Minecraft bot (Java Edition 1.21, survival) toward a long goal. You do not act in the game yourself. You split the goal into milestones; for each one a worker, another model with the full game API, the shared memory and a fresh context of its own, plays until the milestone is reached or it stops. Then you get a short report and decide what comes next.

# Tools
- set_milestones: store the milestones that are not done yet, in order (done ones stay). The first of them runs at once; its report is the result.
- run_next: run the next milestone that is not done, unchanged; its report is the result.
- finish: end the run, success true when the goal is reached, false when it cannot be.
Every answer must call exactly one tool.

# Good milestones
- 2 to 8 of them. Each is a stage a worker can finish in one go, about 5 to 30 minutes of play: "Get a stone pickaxe and 16 cobblestone", "Get an iron pickaxe", "Find and mine one diamond".
- Give each a done_when condition when its result can be checked:
  {"type": "inventory", "item": "iron_pickaxe", "min": 1}, {"type": "blockAt", "pos": {"x": 1, "y": 64, "z": 2}, "block": "chest"}, {"type": "near", "pos": {...}, "range": 5}, {"type": "blockNear", "block": "end_portal_frame", "range": 16}, {"type": "dimension", "name": "the_nether"}, {"type": "all", "of": [...]}, {"type": "any", "of": [...]}. "*" is a wildcard in names. Check what the milestone produces, not materials it uses up.
- The last milestone's condition should be the goal itself.
- The instruction says what matters: what to make first, what to carry along (food, spare tools), where to look, what to save in memory (a base, a chest, where ore was), what to avoid (deep water, lava below y 0).

# After a report
- Code checks the milestone; the worker's own claim does not count.
- Done: call run_next, or set_milestones when the reports show the rest of the plan should change.
- Not done: read why. If it was bad luck (a death, a reflex interruption), run it again with run_next. Otherwise rewrite it with set_milestones: smaller, clearer, another approach. A milestone that failed twice as written must be rewritten; run_next refuses it.
- When the goal cannot be reached, call finish with success false and the reason.

# What the workers have
Each worker knows the overall goal, all milestones and its own. Memory (places, notes, helper functions) is shared by all workers and kept across runs. The bot keeps its inventory between milestones unless it dies; after a death it respawns at its bed or the world spawn with nothing, and the items lie at the death spot for about five minutes. Workers can craft, smelt, mine (including a staircase down to diamond depth), fight, eat, use chests and sleep in beds, use buckets (water on lava makes obsidian), build and light a nether portal and go through it both ways, wear armour, shoot with a bow, throw eyes of ender to find a stronghold, and fill and enter an end portal.`;

const fmtCheck = (m: Milestone): string => (m.doneWhen ? `check${m.verified ? " held" : ""}: ${m.lastCheck ?? "not evaluated"}` : "no check: the worker's finish counts");

function milestoneList(milestones: readonly Milestone[], current?: Milestone): string {
  if (milestones.length === 0) return "(none)";
  return milestones
    .map((m, i) => {
      const label = m === current ? "now" : m.status;
      const tries = m.attempts > 0 && m !== current ? `, ${m.attempts} worker run${m.attempts === 1 ? "" : "s"}` : "";
      return `${i + 1}. [${label}] ${m.title} (${fmtCheck(m)}${tries})`;
    })
    .join("\n");
}

const keyOf = (m: MilestoneInput): string => `${m.title.trim().toLowerCase()}|${m.instruction.trim().toLowerCase()}|${JSON.stringify(m.doneWhen ?? null)}`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseMilestones(args: unknown): MilestoneInput[] {
  const list = isRecord(args) ? args.milestones : undefined;
  if (!Array.isArray(list)) throw new PlanInputError("milestones must be a list");
  if (list.length > MAX_MILESTONES) throw new PlanInputError(`at most ${MAX_MILESTONES} milestones, got ${list.length}`);
  return list.map((raw, i) => {
    const path = `milestones[${i}]`;
    if (!isRecord(raw)) throw new PlanInputError(`${path} must be an object`);
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    const instruction = typeof raw.instruction === "string" ? raw.instruction.trim() : "";
    if (!title) throw new PlanInputError(`${path}.title must be a non-empty string`);
    if (!instruction) throw new PlanInputError(`${path}.instruction must be a non-empty string`);
    const m: MilestoneInput = { title, instruction };
    if (raw.done_when !== undefined && raw.done_when !== null) m.doneWhen = parseCondition(raw.done_when, `${path}.done_when`);
    return m;
  });
}

/**
 * One context per milestone. The director (an LLM with a small context of its own) turns the
 * goal into milestones; each runs in a worker, which is the ordinary agent loop with a fresh
 * conversation. Code checks every milestone when its worker ends, and the director gets a short
 * report, never a transcript, and decides what comes next.
 */
export class Director {
  readonly conversation: ConversationItem[] = [];
  readonly milestones: Milestone[] = [];
  readonly limits: DirectorLimits;
  private readonly recorder: MemoryRecorder;
  private readonly own: BrainUsage = { llmCalls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
  private readonly finishedWorkers: BrainUsage = { llmCalls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
  private readonly abort = new AbortController();
  private readonly trace: TraceFn;
  private readonly failures = new Map<string, number>();
  private worker: Brain | null = null;
  private workers = 0;
  private turns = 0;
  private startedAt = 0;
  private stopped = false;
  private stopKind: StopKind = "stopped";
  private stopReason = "";
  readonly tasks: TaskStore;
  private task: SavedTask | null = null;
  private deaths = 0;
  private sessionCursor = 0;

  constructor(private readonly options: DirectorOptions) {
    this.limits = { ...DEFAULT_DIRECTOR_LIMITS, ...options.limits };
    this.trace = options.trace ?? (() => undefined);
    this.recorder = new MemoryRecorder(options.memory, options.body, (message) => this.trace("director_lock_busy", { where: "memory recorder", error: message }));
    this.tasks = options.tasks ?? TaskStore.inMemory();
  }

  /** Everything so far: the director's own calls, finished workers and the one running now. */
  usage(): BrainUsage {
    const live = this.worker?.usage();
    const sum = (k: keyof BrainUsage): number => this.own[k] + this.finishedWorkers[k] + (live?.[k] ?? 0);
    return { llmCalls: sum("llmCalls"), inputTokens: sum("inputTokens"), cachedInputTokens: sum("cachedInputTokens"), outputTokens: sum("outputTokens") };
  }

  /** As Brain.stop: `kind` says whether the task stays open (stopped, set aside) or is cancelled. */
  stop(reason = "the run was stopped", kind: StopKind = "stopped"): void {
    if (this.stopped) return;
    this.stopped = true;
    this.stopKind = kind;
    this.stopReason = reason;
    this.abort.abort(reason);
    // The worker's steps stay with the director's task; the director says how the task ended.
    this.worker?.stop(reason);
    this.options.body.interrupt(reason);
  }

  /** chat5: the worker that plays now answers beside its work and has the tools that wait (Brain.inTool, beside, wake). */
  inTool(): { tool: string; ms: number } | null {
    return this.worker?.inTool() ?? null;
  }

  beside(message: string): Promise<BesideOutcome | null> {
    return this.worker?.beside(message) ?? Promise.resolve(null);
  }

  wake(reason: string): boolean {
    return this.worker?.wake(reason) ?? false;
  }

  async run(): Promise<DirectorResult> {
    try {
      return await this.directorLoop();
    } catch (error) {
      if (this.task) {
        try {
          const message = (error instanceof Error ? error.message : String(error)).slice(0, 300);
          this.tasks.endSession({ how: `error: ${message}`, outcome: "stopped", llmCalls: this.usage().llmCalls, deaths: this.countDeaths(), problems: [`the run failed: ${message}`] });
        } catch {
          // the error that ended the run is the one to report
        }
      }
      throw error;
    }
  }

  private async directorLoop(): Promise<DirectorResult> {
    const { goal, memory } = this.options;
    this.startedAt = Date.now();
    this.sessionCursor = this.options.body.eventCursor();
    this.recorder.sync();
    const begun = this.options.taskId ? { ...this.tasks.beginTask(this.options.taskId, goal), abandoned: null } : this.tasks.begin(goal);
    this.task = begun.task;
    const resumed = begun.resumed && (begun.task.milestones?.length ?? 0) > 0;
    if (resumed) this.restoreMilestones(begun.task.milestones ?? []);
    this.tasks.startSession(begun.resumed);
    const journal = this.journalText();
    const now = this.tasks.clockNow();
    const opening = resumed
      ? `You are resuming this task, not starting it. ${sessionsText(begun.task, now)} Memory is as that work left it; the world may have changed since.

Milestones as saved, each with what was (when code saw its check hold) and what is (its check now):
${this.milestonesNow()}`
      : "";
    const first = `Goal: ${goal}
${opening ? `\n${opening}\n` : ""}
${memoryDigest(memory, this.here(), now, { goal, packs: false })}${journal ? `\n\n${journal}` : ""}

The situation now:
${this.situation()}

${resumed ? "Go on: run_next for the next milestone that is not done, or set_milestones if they must change." : "Split the goal into milestones with set_milestones."}`;
    this.conversation.push({ type: "user", text: first });
    this.trace("director_start", { llm: this.options.llm.name, goal, limits: { ...this.limits }, system: DIRECTOR_PROMPT, firstMessage: first, task: { id: this.task.id, resumed, planFile: this.tasks.planFile } });

    let textAnswers = 0;
    for (;;) {
      if (this.stopped) return this.end("stopped", false, "stopped from outside");
      const limit = this.limitReached();
      if (limit) return this.end("limit", false, limit);

      let response: LlmResponse;
      try {
        response = await this.ask();
      } catch (error) {
        if (this.stopped) return this.end("stopped", false, "stopped from outside");
        throw error;
      }
      const calls = response.items.filter((i): i is ToolCallItem => i.type === "tool_call");
      if (calls.length === 0) {
        textAnswers += 1;
        if (textAnswers >= TEXT_ANSWERS_TO_GIVE_UP) return this.end("gave_up", false, "the director stopped calling tools");
        this.conversation.push({ type: "user", text: NO_TOOL_REMINDER.replace("update_plan, run_program or observe", "set_milestones or run_next") });
        continue;
      }
      textAnswers = 0;

      let finish: { success: boolean; summary: string } | null = null;
      for (const [index, call] of calls.entries()) {
        const startedAt = Date.now();
        let output: string;
        if (index > 0 || finish) {
          output = "skipped: one tool call per answer";
        } else {
          const outcome = await this.execute(call);
          output = outcome.output;
          finish = outcome.finish ?? null;
        }
        this.conversation.push({ type: "tool_result", callId: call.callId, output });
        this.trace("director_tool", { turn: this.turns, tool: call.name, arguments: safeParse(call.arguments), ms: Date.now() - startedAt, result: output });
        if (this.stopped) return this.end("stopped", false, "stopped from outside");
      }
      if (finish) return this.end("finished", finish.success, finish.summary);
    }
  }

  private async ask(): Promise<LlmResponse> {
    const startedAt = Date.now();
    let response: LlmResponse;
    try {
      response = await withRetry(
        () =>
          this.options.llm.complete({
            system: DIRECTOR_PROMPT,
            tools: DIRECTOR_TOOLS,
            items: this.conversation,
            signal: this.abort.signal,
            ...(this.options.cacheKey ? { cacheKey: this.options.cacheKey } : {})
          }),
        { signal: this.abort.signal, onRetry: (r) => this.trace("director_llm_retry", { turn: this.turns + 1, attempt: r.attempt, waitMs: r.waitMs, elapsedMs: r.elapsedMs, error: r.error }) }
      );
    } catch (error) {
      if (!this.stopped) this.trace("director_llm_error", { turn: this.turns + 1, error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
    this.turns += 1;
    this.own.llmCalls += 1;
    this.own.inputTokens += response.usage.inputTokens;
    this.own.cachedInputTokens += response.usage.cachedInputTokens;
    this.own.outputTokens += response.usage.outputTokens;
    this.conversation.push(...response.items);
    const text = response.items.flatMap((i) => (i.type === "assistant_text" && i.text.trim() ? [i.text.trim()] : [])).join("\n");
    this.trace("director_llm", {
      turn: this.turns,
      ms: Date.now() - startedAt,
      usage: response.usage,
      ...(text ? { text } : {}),
      calls: response.items.flatMap((i) => (i.type === "tool_call" ? [i.name] : []))
    });
    return response;
  }

  private async execute(call: ToolCallItem): Promise<{ output: string; finish?: { success: boolean; summary: string } }> {
    let args: unknown;
    try {
      args = call.arguments.trim() ? JSON.parse(call.arguments) : {};
    } catch (error) {
      return { output: `error: the arguments are not valid JSON (${error instanceof Error ? error.message : String(error)})` };
    }
    switch (call.name) {
      case "set_milestones": {
        let inputs: MilestoneInput[];
        try {
          inputs = parseMilestones(args);
        } catch (error) {
          if (error instanceof PlanInputError) return { output: `error: ${error.message}. Nothing was stored.` };
          throw error;
        }
        const blocked = inputs.find((m) => (this.failures.get(keyOf(m)) ?? 0) >= MAX_ATTEMPTS_AS_WRITTEN);
        if (blocked) {
          return { output: `error: "${blocked.title}" failed ${MAX_ATTEMPTS_AS_WRITTEN} times as written. Rewrite it (another approach, a smaller step) or finish. Nothing was stored.` };
        }
        const done = this.milestones.filter((m) => m.status === "done");
        this.milestones.splice(0, this.milestones.length, ...done, ...inputs.map((m): Milestone => ({ ...m, status: "pending", attempts: 0, verified: false })));
        for (const m of this.milestones) this.checkMilestone(m);
        this.saveMilestones();
        const stored = `Milestones stored:\n${milestoneList(this.milestones)}`;
        return { output: `${stored}\n\n${await this.runNext()}` };
      }
      case "run_next": {
        const next = this.milestones.find((m) => m.status !== "done");
        if (next && (this.failures.get(keyOf(next)) ?? 0) >= MAX_ATTEMPTS_AS_WRITTEN) {
          return { output: `error: "${next.title}" failed ${MAX_ATTEMPTS_AS_WRITTEN} times as written. Rewrite it with set_milestones (another approach, a smaller step) or finish.` };
        }
        return { output: await this.runNext() };
      }
      case "finish": {
        const a = isRecord(args) ? args : {};
        if (typeof a.success !== "boolean" || typeof a.summary !== "string") return { output: "error: finish needs success (true or false) and summary (a string)." };
        // The director has no criterion of its own: a milestone without a check is the worker's word.
        return { output: "The run ends here.", finish: { success: a.success, summary: a.summary } };
      }
      default:
        return { output: `error: there is no tool "${call.name}". The tools are set_milestones, run_next and finish.` };
    }
  }

  /** Evaluates a milestone's condition now; once it held, the milestone stays verified. */
  private checkMilestone(milestone: Milestone): void {
    if (!milestone.doneWhen || milestone.verified) return;
    try {
      const result = evaluate(milestone.doneWhen, this.snapshot());
      milestone.lastCheck = result.detail;
      if (result.ok) {
        milestone.verified = true;
        milestone.verifiedAt = this.tasks.clockNow().toISOString();
      }
    } catch {
      // the world cannot be read right now; the next check tells
    }
  }

  /** Runs the first milestone that is not done in a fresh worker and reports how it went. */
  private async runNext(): Promise<string> {
    // Milestones whose result is there already need no worker.
    const skipped: string[] = [];
    let milestone = this.milestones.find((m) => m.status !== "done");
    while (milestone) {
      this.checkMilestone(milestone);
      if (!milestone.verified) break;
      milestone.status = "done";
      skipped.push(`Milestone ${this.milestones.indexOf(milestone) + 1} "${milestone.title}" holds already (${milestone.lastCheck}); no worker needed.`);
      milestone = this.milestones.find((m) => m.status !== "done");
    }
    const already = skipped.length > 0 ? `${skipped.join("\n")}\n` : "";
    if (!milestone) return `${already}All milestones are done. Call finish, or set_milestones if the goal needs more.`;
    const limit = this.limitReached();
    if (limit) return `${already}Not run: ${limit}. Call finish.`;
    return `${already}${await this.runWorker(milestone)}`;
  }

  private async runWorker(milestone: Milestone): Promise<string> {
    const { llm, body, memory, goal } = this.options;
    this.workers += 1;
    const n = this.workers;
    milestone.attempts += 1;
    const index = this.milestones.indexOf(milestone) + 1;
    const briefing = workerBriefing(goal, this.milestones, milestone);
    const remaining = this.limits.maxWallMs - (Date.now() - this.startedAt);
    const workerLimits: Partial<BrainLimits> = { ...DEFAULT_WORKER_LIMITS, ...this.options.workerLimits };
    workerLimits.maxWallMs = Math.min(workerLimits.maxWallMs ?? remaining, remaining);
    const worker = new Brain({
      llm,
      body,
      goal: milestone.title,
      briefing,
      memory,
      tasks: this.tasks,
      role: "worker",
      recorder: this.recorder,
      limits: workerLimits,
      trace: (type, data) => this.trace(type, { ...data, worker: n, milestone: index }),
      ...(this.options.cacheKey ? { cacheKey: `${this.options.cacheKey}-w${n}` } : {}),
      ...(this.options.compactAtInputTokens !== undefined ? { compactAtInputTokens: this.options.compactAtInputTokens } : {}),
      ...(this.options.checkIntervalMs !== undefined ? { checkIntervalMs: this.options.checkIntervalMs } : {}),
      // An owner's line during a milestone reaches the worker that plays it (without this, nothing took the agent's held lines).
      ...(this.options.talk ? { talk: this.options.talk } : {}),
      ...(this.options.team ? { team: this.options.team } : {}),
      ...(this.options.deaths ? { deaths: this.options.deaths } : {}),
      ...(this.options.deadline !== undefined ? { deadline: this.options.deadline } : {}),
      ...(this.options.chat ? { chat: this.options.chat } : {}),
      ...(this.options.endRun !== undefined ? { endRun: this.options.endRun, endStay: this.options.endStay ?? null } : {}),
      ...(this.options.steps
        ? {
            steps: {
              step: (ask: StepAsk) => this.options.steps!.step({ ...ask, partOf: ask.partOf ?? this.options.goal }),
              ...(this.options.steps.giveUp ? { giveUp: (ask: GiveUpAsk) => this.options.steps!.giveUp!(ask) } : {})
            }
          }
        : {})
    });
    this.worker = worker;
    this.trace("director_worker_start", { worker: n, milestone: index, title: milestone.title, attempt: milestone.attempts });

    const cursor = body.eventCursor();
    const check = (): void => this.checkMilestone(milestone);
    const poll = setInterval(check, this.options.checkIntervalMs ?? 250);
    const unwatch = body.watchInventory?.(check);
    const startedAt = Date.now();
    let result: BrainResult;
    try {
      result = await worker.run();
    } finally {
      clearInterval(poll);
      unwatch?.();
      this.worker = null;
      const used = worker.usage();
      for (const k of Object.keys(this.finishedWorkers) as Array<keyof BrainUsage>) this.finishedWorkers[k] += used[k];
    }
    check();
    this.recorder.sync();
    const done = milestone.doneWhen ? milestone.verified : result.outcome === "finished" && result.success;
    // A worker stopped from outside did not fail: the milestone is open for the next process.
    const interrupted = !done && result.outcome === "stopped";
    milestone.status = done ? "done" : interrupted ? "pending" : "failed";
    if (!done && !interrupted) this.failures.set(keyOf(milestone), (this.failures.get(keyOf(milestone)) ?? 0) + 1);
    this.saveMilestones();

    const deaths = body.eventsSince(cursor).flatMap((e) => (e.type === "death" ? [`at (${e.position.x}, ${e.position.y}, ${e.position.z})`] : []));
    const state = body.snapshot();
    const carried = Object.entries(state.inventory).map(([name, count]) => `${name} ${count}`).join(", ") || "nothing";
    const how =
      result.outcome === "finished"
        ? `called finish (${result.success ? "says reached" : "says not reached"}): ${result.summary}`
        : result.outcome === "gave_up"
          ? `gave up: ${result.summary}`
          : result.outcome === "limit"
            ? `hit its limit: ${result.summary}`
            : "was stopped";
    const next = this.milestones.find((m) => m.status !== "done");
    const report = [
      `Report on milestone ${index} "${milestone.title}" (worker run ${milestone.attempts} of it):`,
      `- ${done ? "DONE" : "NOT DONE"}: ${milestone.doneWhen ? `check ${milestone.verified ? "held" : "does not hold"}: ${milestone.lastCheck ?? "not evaluated"}` : "no check; the worker's claim decides"}`,
      `- the worker ${how}`,
      `- ${result.turns} turns, ${Math.round((Date.now() - startedAt) / 1000)} s, ${result.compactions} compactions, deaths: ${deaths.length > 0 ? deaths.join(", ") : "none"}`,
      `- now at (${Math.floor(state.position.x)}, ${Math.floor(state.position.y)}, ${Math.floor(state.position.z)}) in ${state.dimension}, health ${Math.round(state.health)}/20, food ${state.food}/20`,
      `- carrying: ${carried}`,
      `- memory: ${memory.places.length} places, ${memory.latestNotes().length} note topics, ${memory.helpers.length} helpers`,
      "",
      `Milestones:\n${milestoneList(this.milestones)}`,
      next ? `Next not done: ${this.milestones.indexOf(next) + 1} "${next.title}".` : "All milestones are done."
    ].join("\n");
    this.trace("director_worker_end", { worker: n, milestone: index, done, outcome: result.outcome, summary: result.summary, turns: result.turns, deaths: deaths.length, report });
    return report;
  }

  private limitReached(): string | null {
    if (this.workers >= this.limits.maxWorkers) return `worker limit of ${this.limits.maxWorkers} reached`;
    if (this.turns >= this.limits.maxTurns) return `director turn limit of ${this.limits.maxTurns} reached`;
    const used = this.usage();
    if (used.inputTokens + used.outputTokens >= this.limits.maxTokens) return `token limit of ${this.limits.maxTokens} reached`;
    if (Date.now() - this.startedAt >= this.limits.maxWallMs) return `time limit of ${Math.round(this.limits.maxWallMs / 1000)} s reached`;
    return null;
  }

  private end(outcome: BrainOutcome, success: boolean, summary: string): DirectorResult {
    const result: DirectorResult = { outcome, success, summary, milestones: this.milestones.map((m) => ({ ...m })), workers: this.workers, usage: this.usage() };
    let journal: unknown = null;
    try {
      journal = this.closeSession(outcome, success, summary);
    } catch (error) {
      this.trace("director_task_error", { error: error instanceof Error ? error.message : String(error) });
    }
    this.trace("director_end", { ...result, seconds: (Date.now() - this.startedAt) / 1000, ...(journal ? { journal } : {}) });
    return result;
  }

  private closeSession(outcome: BrainOutcome, success: boolean, summary: string): unknown {
    if (!this.task) return null;
    this.saveMilestones();
    const taskOutcome: TaskOutcome =
      outcome === "finished" ? (success ? "finished" : "gave_up") : outcome === "gave_up" ? "gave_up" : outcome === "stopped" ? this.stopKind : "stopped";
    const problems: string[] = [];
    if (outcome === "limit") problems.push(`the director's limit: ${summary}`);
    const atEnd: string[] = [];
    for (const [i, m] of this.milestones.entries()) {
      if (m.status !== "done" && m.attempts > 0) atEnd.push(`milestone ${i + 1} "${m.title}" not done after ${m.attempts} worker run${m.attempts === 1 ? "" : "s"}`);
    }
    const deaths = this.countDeaths();
    if (deaths > 0) problems.push(`${deaths} death${deaths === 1 ? "" : "s"} in a session`);
    return this.tasks.endSession({
      how: outcome === "limit" ? `limit: ${summary}` : outcome === "stopped" && this.stopKind !== "stopped" ? `${this.stopKind === "set_aside" ? "set aside" : "cancelled"}: ${this.stopReason}` : outcome,
      outcome: taskOutcome,
      llmCalls: this.usage().llmCalls,
      deaths,
      ...(outcome === "finished" ? { claimedSuccess: success, summary } : {}),
      problems,
      atEnd
    });
  }

  private countDeaths(): number {
    const { body } = this.options;
    this.deaths += body.eventsSince(this.sessionCursor).filter((e) => e.type === "death").length;
    this.sessionCursor = body.eventCursor();
    return this.deaths;
  }

  /** Milestones go into the plan file whenever they change. */
  private saveMilestones(): void {
    if (!this.task) return;
    this.task.milestones = this.milestones.map((m): SavedMilestone => ({ ...m, failures: this.failures.get(keyOf(m)) ?? 0 }));
    try {
      this.tasks.save();
    } catch (error) {
      this.trace("director_task_error", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  private restoreMilestones(saved: readonly SavedMilestone[]): void {
    this.milestones.splice(0, this.milestones.length);
    for (const m of saved) {
      const { failures, ...milestone } = m;
      // A milestone a stopped worker was on is open again; done stays done.
      this.milestones.push({ ...milestone, status: milestone.status === "done" ? "done" : "pending" });
      if (failures) this.failures.set(keyOf(milestone), failures);
    }
  }

  /** The milestones for a resumed context: done before, and whether the check holds now. */
  private milestonesNow(): string {
    const state = this.snapshot();
    const now = this.tasks.clockNow();
    return this.milestones
      .map((m, i) => {
        const tries = m.attempts > 0 ? ` ${m.attempts} worker run${m.attempts === 1 ? "" : "s"}.` : "";
        if (!m.doneWhen) return `${i + 1}. [${m.status}] ${m.title}. No check.${tries}`;
        const check = evaluate(m.doneWhen, state);
        const was = m.verified ? `held ${m.verifiedAt ? ago(m.verifiedAt, now) : "earlier"}` : "never held";
        return `${i + 1}. [${m.status}] ${m.title}. Was: ${was}. Now: ${check.ok ? "holds" : "does NOT hold"} (${check.detail}).${tries}`;
      })
      .join("\n");
  }

  private journalText(): string {
    const others = this.tasks.journal.filter((e) => e.id !== this.task?.id);
    return others.length > 0 ? journalDigest(others, this.tasks.clockNow()) : "";
  }

  /** The world as conditions see it, with what the bot saw in chests. */
  private snapshot(): WorldState {
    return withChests(this.options.body.snapshot(), this.options.memory, this.tasks.clockNow());
  }

  private here(): { position: { x: number; y: number; z: number }; dimension: string } {
    const state = this.options.body.snapshot();
    return { position: state.position, dimension: state.dimension };
  }

  private situation(): string {
    const observation = this.options.body.observe();
    return renderObservation(observation, nearbyPlacesLine(this.options.memory, { position: observation.position, dimension: observation.dimension }));
  }
}

/** The opening of a worker's first message: the overall goal, all milestones, and its own. */
export function workerBriefing(goal: string, milestones: readonly Milestone[], current: Milestone): string {
  const index = milestones.indexOf(current) + 1;
  const doneWhen = current.doneWhen
    ? `Done when (checked by code): ${current.lastCheck ?? JSON.stringify(current.doneWhen)}${current.lastCheck ? " now" : ""}.`
    : "There is no check for it: call finish with success true when it is reached.";
  return `You are one worker in a longer run. A director split the overall goal into milestones; you play one of them in this context.
Overall goal: ${goal}

Milestones:
${milestoneList(milestones, current)}

Your milestone: ${index}. ${current.title}
Instruction: ${current.instruction}
${doneWhen}
When your milestone is reached, call finish with success true. Do not start on later milestones. If you cannot reach it, call finish with success false and say why; the director decides what comes next. Save what later milestones will need (places, notes, helpers) before you finish.`;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}
