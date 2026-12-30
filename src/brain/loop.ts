import type { BodyEvent } from "../body/events";
import { LOOK, look, type LookState, type Looker } from "./look";
import { ModelNavigator } from "./navigator";
import { ModelRoomAdvisor } from "./roomAdvisor";
import type { WorldState } from "../core/worldState";
import type { BrainBody } from "./brainBody";
import { DEATH_MESSAGE_MS, matchDeaths, type DeathSeen } from "./deaths";
import type { ConversationItem, LlmClient, LlmRequest, LlmResponse, ToolCallItem, ToolDefinition } from "./llm/types";
import { memoryDigest, nearbyPlacesLine, type Here } from "./memory/digest";
import { MemoryRecorder, takenBackNote } from "./memory/recorder";
import { packClosed, packText, type Pack } from "./packs/library";
import { DeathWatch } from "./deathWatch";
import { woodLine } from "./woodLine";
import { villageLine } from "./villageLine";
import { modesAmong } from "../core/taskModes";
import { endHoldWords, endRunGoal, endStayGoal, finishHomeWords } from "./endRun";
import { isBuildingGoal } from "../build/goals";
import { withBuiltins } from "./builtinHelpers";
import { withRetry, type RetryOptions } from "./llm/retry";
import type { Observation } from "../body/observe";
import { MemoryStore } from "./memory/store";
import { netherRecordOf } from "./memory/netherRecord";
import { trailStoreOf } from "./memory/trails";
import { runMemoryTool } from "./memory/tools";
import { Plan, PlanInputError, ago, parseCriterion, parseSteps, triesText } from "./plan";
import { NO_TOOL_REMINDER, SAVE_BEFORE_COMPACTION, SUMMARY_INSTRUCTION, SYSTEM_PROMPT, TEAM_SYSTEM_PROMPT, compactedMessage, firstMessage, goalIntro, resumedMessage } from "./prompt";
import { renderEvents, renderObservation, renderProgramResult } from "./render";
import { journalDigest, sessionsText } from "./tasks/describe";
import { TaskStore, type SavedTask, type TaskOutcome } from "./tasks/store";
import { MEMORY_TOOL_NAMES, TOOLS } from "./tools";
import { TALK_TOOLS, TALK_TOOL_NAMES, type TalkHandler } from "./talk/tools";
import { chatLanguageRule, withChatLine, type ChatLineSink } from "./talk/chatLine";
import { BESIDE_NOT_STARTED, BESIDE_TIMEOUT_MS, besideRunning, type BesideCall, type BesideOutcome } from "./talk/beside";
import type { ToolHandler } from "./toolHandler";
import { withChests } from "./worldView";
import { UNDERGROUND_WORDS } from "../body/oreSearch";
import { stuckModel } from "../core/stuck";
import { StuckWatch, actionOf, failureOf, inventoryKey, type StuckFinding } from "./stuck";
import { adviceNote, askStuckAdvice } from "./stuckAdvice";
import { CacheWarmer, cacheWarmKnobs } from "./cacheWarm";
import { stepLine, stepTitle, type StepRoute, type StepRouting } from "./stepRouter";

export interface BrainLimits {
  /** LLM calls. */
  maxTurns: number;
  /** Input plus output tokens over all calls. */
  maxTokens: number;
  maxWallMs: number;
  /**
   * 6e, the owner's word (a respawn is a fresh start of the task): after a death a give-up is held
   * while at least this much of the task's time is left: how long a start of the task has taken at
   * the fastest in the runs. 0 (the default, a task with no runs to go by, the whole run z1): held
   * while more than GIVE_UP_FLOOR_MS is left.
   */
  restartMs: number;
}

export const DEFAULT_LIMITS: BrainLimits = { maxTurns: 300, maxTokens: 30_000_000, maxWallMs: 2 * 60 * 60 * 1000, restartMs: 0 };

/** Limits as they are given: a field left out is the default's, null is none at all (JSON has no Infinity: a worker process gets them so). */
export type LimitsGiven = { [K in keyof BrainLimits]?: BrainLimits[K] | null };

/**
 * lim1, the owner's word (2026-12-08, after the beach village's task ended at "turn limit of 300 reached" with its tower not
 * begun): "I don't want any limit on the model's turns either, that limit comes more from the number of tokens I set, but it
 * shouldn't exist like that in the code". A task of `npm run agent` has no limit of the code's own, not of turns
 * and not of tokens or time either (the two hours would have ended that task 18 minutes later): what ends it is the owner's
 * budget (the dashboard's settings; `llm.limit`), a finish, or a stop. An eval run keeps its scenario's budget, and a loop
 * that is given nothing (a test, a director's worker) the defaults above.
 */
export const OWNER_LIMITS: LimitsGiven = { maxTurns: null, maxTokens: null, maxWallMs: null };

/**
 * lim1: what the owner reads once when the agent starts (pure): what ends a task. With no budget set nothing but a finish or
 * a stop does, which the command line says in red.
 */
export function ownerLimitWords(budget: { maxTokens: number | null; maxDollars: number | null }): { line: string; none: boolean } {
  const parts = [...(budget.maxTokens !== null ? [`${budget.maxTokens.toLocaleString("en-US")} tokens`] : []), ...(budget.maxDollars !== null ? [`$${budget.maxDollars.toFixed(2)}`] : [])];
  const head = "A task has no limit of turns, tokens or time of its own.";
  if (parts.length === 0) return { none: true, line: `${head} No budget is set (the dashboard's Settings: tokens or dollars), so nothing but its finish or a stop ends a task, whatever it spends.` };
  return { none: false, line: `${head} The owner's budget ends it: ${parts.join(" or ")} (the dashboard's Settings).` };
}

/** The limits a loop runs with (pure): the defaults, what is given over them, null as no limit. */
export function limitsOf(given: LimitsGiven = {}): BrainLimits {
  const one = (key: "maxTurns" | "maxTokens" | "maxWallMs"): number => {
    const v = given[key];
    if (v === null) return Number.POSITIVE_INFINITY;
    return typeof v === "number" && !Number.isNaN(v) ? v : DEFAULT_LIMITS[key];
  };
  const restart = given.restartMs;
  return { maxTurns: one("maxTurns"), maxTokens: one("maxTokens"), maxWallMs: one("maxWallMs"), restartMs: typeof restart === "number" && Number.isFinite(restart) ? restart : DEFAULT_LIMITS.restartMs };
}

/** 6e: under this much time left a give-up after a death is no different from the time running out. */
export const GIVE_UP_FLOOR_MS = 2 * 60_000;
/**
 * A whole run (a deadline this far from the task's start or more, z1's five hours): a give-up is held
 * without a death too while WHOLE_RUN_HOLD_LEFT_MS or more is left. z1j on fc68548 gave up after 15 min
 * of 300 ("no trees found after hundreds of blocks from the desert start, night, 3.3 health").
 */
export const WHOLE_RUN_MS = 2 * 60 * 60_000;
export const WHOLE_RUN_HOLD_LEFT_MS = 60 * 60_000;
/**
 * 6e: give-ups held in a row with no program between that end the run after all: a model that does
 * nothing but give up would otherwise spend the task's calls on it.
 */
export const HOLDS_IN_A_ROW = 4;
/** 21f: finishes held for a failed way home through the End's exit portal (homeBeforeFinish); the next one is taken. */
export const FINISH_HOME_HOLDS = 2;

/**
 * 9j, the owner's word (2026-11-24): ore, diamonds and lava lakes are found by mining at their depth in the bot's own
 * tunnels, and that is only a matter of time: no give-up, no new plan, no walk over the surface for them; up only for
 * food or from danger. z8a-s5 (4edadc6) gave up at 22.5 min at y 16 ("only found one iron ore and could not assemble
 * the required Nether kit"); the whole-run hold answered "go much further, a few hundred to a thousand blocks", and the
 * model walked the surface 200 blocks and more for iron, chests and villagers. A give-up whose words or current step
 * name what lies underground (letters only round the word: "raw_iron" and "iron_ore" count) is a mining give-up.
 */
// The words live in src/body/oreSearch.ts (9w reads the plan's step with them too).

/** 9j: whether a give-up is about what lies underground (pure, for the tests): the summary or the current step names it. */
export function miningGiveUp(...texts: Array<string | undefined>): boolean {
  return texts.some((t) => typeof t === "string" && UNDERGROUND_WORDS.test(t));
}

/** 9j: the hold's words for a mining give-up: mine on at the depth, keep the plan, up only for food or from danger. */
export const MINE_ON_WORDS = [
  "Ore, diamonds and lava lakes are found by mining, and finding them is only a matter of time: mine on at their depth in your own shafts and tunnels (iron round y 16, diamonds round y -53, the lava lakes' tops at y -55): mc.stripMine({ want }) (a stair to the level, a tunnel with shafts left and right, the ore in sight with its vein; call it again to go on). A lava lake seen before (the LAVA LAKE line) comes first: mc.castPortal() goes there itself. Not a walk over the surface, not a search for caves, no new plan; come up only for food or from danger.",
  "Keep the plan as it is and mine on now."
].join("\n");

/** Compact once the last answer's input reached this many tokens. */
export const DEFAULT_COMPACT_AT_INPUT_TOKENS = 100_000;

export interface BrainUsage {
  llmCalls: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

export type BrainOutcome =
  /** The model called finish. */
  | "finished"
  /** The model stopped calling tools. */
  | "gave_up"
  /** A loop limit (turns, tokens, wall clock) was reached. */
  | "limit"
  /** stop() was called from outside. */
  | "stopped";

export interface BrainResult {
  outcome: BrainOutcome;
  /** What the model claimed in finish; false for every other outcome. */
  success: boolean;
  summary: string;
  turns: number;
  usage: BrainUsage;
  /** How often the context was compacted. */
  compactions: number;
}

export type TraceFn = (type: string, data: Record<string, unknown>) => void;

export interface BrainOptions {
  llm: LlmClient;
  body: BrainBody;
  goal: string;
  /** Opens the first message instead of "Goal: ...", e.g. a milestone briefing from the director. */
  briefing?: string;
  /** Places, notes and helpers. Default: a store in memory only. */
  memory?: MemoryStore;
  /** Writes deaths and placed blocks into memory. Pass one to share it with other loops on the same body. */
  recorder?: MemoryRecorder;
  limits?: LimitsGiven;
  /** One event per LLM turn and per tool call; enough to follow a run from the trace alone. */
  trace?: TraceFn;
  /** Same for every request of this run, so the provider can route them to the same cache. */
  cacheKey?: string;
  /** How often the plan's conditions are checked while a program runs. Default 250 ms. */
  checkIntervalMs?: number;
  /** Replaces the standard system prompt (tests, prompt experiments). */
  system?: string;
  /** Compact the context once an answer's input reached this many tokens. Default 100,000; 0 never compacts. */
  compactAtInputTokens?: number;
  /** The plan file and the journal. Default: a store in memory only. */
  tasks?: TaskStore;
  /**
   * "task" (default): the loop owns its task. It goes on with the open task when the goal is the
   * same, closes an open task with another goal as abandoned, and writes the journal when it ends.
   * "worker": a director's worker. The director owns the task; the loop keeps its steps in it,
   * under the milestone (its goal), and goes on with them when a worker for the same milestone ran before.
   */
  role?: "task" | "worker";
  /**
   * The queue's id of the task: its plan goes on under that id if it has one, other open tasks are
   * left alone. Without it the task is found by its goal, as in round 1 (a task with another goal
   * that is open is closed as abandoned).
   */
  taskId?: string;
  /**
   * Players talking to the bot: their lines come into the conversation before the next turn, and
   * the talking tools (say, take_task, order) are offered beside the others.
   */
  talk?: TalkHandler;
  /** The agent's team as text (teammates, the board, this task's place on it), after the memory digest of each context. */
  team?: () => string;
  /** What code knows after a death (src/brain/deathWatch.ts); pass the agent's to share it across contexts. */
  deaths?: DeathWatch;
  /** When the whole run must end (epoch ms), for the time left a give-up is weighed against; else the loop's own limit. */
  deadline?: number;
  /** How model requests that fail on the way are tried again (src/brain/llm/retry.ts); default up to 5 minutes. */
  llmRetry?: Partial<RetryOptions>;
  /** Tools beside the loop's own (src/brain/toolHandler.ts), e.g. 5h's sub-agents; absent, the loop is as before. */
  extra?: ToolHandler;
  /** w10: the tool groups the router gave the task: the packs a group stands for are marked by it, not by the goal's words. Absent: by the words. */
  groups?: readonly string[];
  /**
   * rt1: the router's word on whether the task is a run for the ender dragon (the body's End run mode, src/body/bowLock.ts)
   * and what it names to do in the End beyond the kill (null: home after it, src/body/endExit.ts). Absent: the goal's words
   * (endRun.ts), as before the router said it.
   */
  endRun?: boolean;
  endStay?: string | null;
  /**
   * rt2 (stepRouter.ts): marks the knowledge packs of the plan step the loop starts on, one short call a step; its
   * packs end the tool result that changed the step and are the digest's marks after a compaction. Absent: the packs
   * that fit are the goal's words' (PackLibrary.fitting), at a context's start, as before.
   */
  steps?: StepRouting;
  /**
   * chat1: the agent's status lines in public chat. update_plan and run_program get a `chat` field,
   * and what the model writes there goes here; absent, the tools are as before.
   */
  chat?: ChatLineSink;
}

/** Why a loop was stopped from outside: the journal and the queue tell them apart. */
export type StopKind = "stopped" | "set_aside" | "cancelled";

const DEFAULT_PROGRAM_TIMEOUT_S = 120;
const MIN_PROGRAM_TIMEOUT_S = 5;
const MAX_PROGRAM_TIMEOUT_S = 600;
/** Text-only answers in a row that end the run. The first one gets a reminder. */
const TEXT_ANSWERS_TO_GIVE_UP = 2;
/** Used when the model writes no summary at compaction. */
const NO_SUMMARY = "(No summary was written. The plan, memory and the situation below are all there is.)";

interface ToolOutcome {
  output: string;
  /** The look tool's views (5g). */
  images?: Array<{ pngBase64: string; detail?: "low" | "high" }>;
  /** Set by finish: the run ends after this call. */
  finish?: { success: boolean; summary: string; observed?: string };
}



interface CallContext {
  /** A program already ran in this answer: finish has to wait for the model to read its result. */
  ranProgram: boolean;
}

/** Thrown inside the loop when stop() ends it during an LLM call. */
class Stopped extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const answerText = (items: readonly ConversationItem[]): string =>
  items.flatMap((item) => (item.type === "assistant_text" && item.text.trim() ? [item.text.trim()] : [])).join("\n");

/**
 * The agent loop. The model sees the goal, its memory and the situation, and from then on
 * acts only through tools: it plans, runs programs on the body, reads what happened, keeps
 * what it learns in memory, and decides the next step, until it calls finish, stops calling
 * tools, or a limit is reached.
 *
 * The conversation is a plain list that only grows at the end and is sent in full every
 * turn, which keeps the provider's prompt cache warm. When it gets too large it is compacted:
 * the model saves what it wants to keep, writes a summary, and the conversation starts over
 * from that summary, the plan, the memory digest and a fresh observation.
 */
export class Brain {
  readonly conversation: ConversationItem[] = [];
  readonly plan: Plan;
  readonly limits: BrainLimits;
  readonly memory: MemoryStore;
  readonly tasks: TaskStore;
  private readonly role: "task" | "worker";
  /** The saved task this loop works on (the director's, for a worker). */
  private task: SavedTask | null = null;
  private resumed = false;
  private readonly deaths: DeathSeen[] = [];
  /** Events before this were looked at for deaths. */
  private deathCursor = 0;
  /** The bot's own server lines of the last moments that no death took yet. */
  private deathLines: Array<Extract<BodyEvent, { type: "chat" }>> = [];
  private readonly recorder: MemoryRecorder;
  private readonly totals: BrainUsage = { llmCalls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
  private readonly abort = new AbortController();
  private readonly trace: TraceFn;
  private readonly system: string;
  private tools: ToolDefinition[];
  private readonly looker: Looker | null;
  private readonly lookState: LookState = { last: 0, count: 0 };
  /** 5v: the fortress search's navigator (the model choosing its way from images), with the look tool only. */
  private readonly navigator: ModelNavigator | null;
  /** 8j: what a full inventory throws out, the model's word in a short call of its own (src/brain/roomAdvisor.ts). */
  private readonly roomAdvisor: ModelRoomAdvisor;
  private readonly compactAt: number;
  /** warm1 (cacheWarm.ts): null when the client keeps no cache warm. */
  private readonly warmer: CacheWarmer | null;
  /** warm1: the run has ended; a keep-alive still on its way says nothing more. */
  private ended = false;
  private stopped = false;
  private stopKind: StopKind = "stopped";
  private stopReason = "";
  private eventCursor = 0;
  private startedAt = 0;
  /** Packs read whole in this conversation (since its start or its last compaction). */
  private readonly packsHere = new Set<string>();
  /** rt2: what the step router said of each step title of this task (a step taken up again is not asked again). */
  private readonly stepRoutes = new Map<string, StepRoute>();
  /** rt2: the step last asked about with its packs (the digest's marks), and the title last said to the model. */
  private stepMarks: { title: string; packs: string[]; by: "model" | "rules"; underground?: boolean; cubes?: boolean } | null = null;
  private stepSaid: string | null = null;
  /** chat3: the language of the chat lines as this task started, for each context's first message; "" with chat lines off or no owner's words yet. */
  private chatRule = "";
  /** 6h: the villages the VILLAGE line has named (villageLine.ts), each once. */
  private readonly villagesNamed = new Set<string>();
  private readonly deathWatch: DeathWatch;
  /** 6e: give-ups held since the last program ran (HOLDS_IN_A_ROW), and in all. */
  private holdsInARow = 0;
  /** stuck1: the watch of this task's calls (stuck.ts). */
  private readonly stuckWatch = new StuckWatch();
  private holds = 0;
  /** 21f: finishes held for a failed way home (FINISH_HOME_HOLDS). */
  private homeHolds = 0;
  private turns = 0;
  private compactions = 0;
  /** ov1: the last plan_now written, so an unchanged plan is not written again. */
  private planTraced = "";
  /** chat5: the tool call that runs now, and the calls of the same answer that come after it. */
  private running: { call: ToolCallItem; since: number; after: ToolCallItem[] } | null = null;

  constructor(private readonly options: BrainOptions) {
    this.limits = limitsOf(options.limits);
    this.trace = options.trace ?? (() => undefined);
    // The Team section only for an agent with teammates (options.team): a solo run pays none of it (the owner, 2026-11-22).
    this.system = options.system ?? (options.team ? TEAM_SYSTEM_PROMPT : SYSTEM_PROMPT);
    this.memory = options.memory ?? MemoryStore.inMemory();
    this.recorder = options.recorder ?? new MemoryRecorder(this.memory, options.body, (message) => this.trace("brain_lock_busy", { where: "memory recorder", error: message }));
    this.compactAt = options.compactAtInputTokens ?? DEFAULT_COMPACT_AT_INPUT_TOKENS;
    // warm1: the provider's cache of the conversation kept alive while a tool runs, where the client can.
    this.warmer = cacheWarmKnobs.on && options.llm.warms === true ? new CacheWarmer((request, n) => this.warm(request, n)) : null;
    this.tasks = options.tasks ?? TaskStore.inMemory();
    this.role = options.role ?? "task";
    this.plan = new Plan({
      now: () => this.tasks.clockNow(),
      onChange: () => {
        this.savePlan();
        this.tracePlan();
      }
    });
    this.tools = options.talk ? [...TOOLS, ...(options.talk.tools ?? TALK_TOOLS)] : TOOLS;
    if (options.extra) this.tools = [...this.tools, ...options.extra.tools];
    // Images of its own view, only where the perception profile allows them (5g).
    this.looker = options.body.looker?.() ?? null;
    if (this.looker) this.tools = [...this.tools, LOOK];
    // chat1: the one field for the status line, on the two tools that plan and act; the rest as it is.
    // Its language is the owner's latest words as this task starts (the goal's before any).
    // chat2: with a profile the line is asked for in the profile's voice; decided as the task starts, as the language is.
    if (options.chat) {
      const words = options.chat.setting.language.words();
      this.tools = withChatLine(this.tools, words, options.chat.voice?.() ?? false);
      // chat3: and once in every context's first message, under the profile: the field's description alone did not hold a sub-agent to it.
      // chat6: with the owner's lines before the latest, until they are twenty words.
      this.chatRule = chatLanguageRule(options.chat.setting.language.lines(), options.chat.voice?.() ?? false);
    }
    // 5v: where the profile allows images, the fortress search's decisions are the model's too, each
    // in a call of its own; its images and the call count in the run's totals. 9a: in the vanilla
    // profile without the look tool's images=on too (the body's searchViews).
    this.navigator = this.looker || options.body.searchViews?.()
      ? new ModelNavigator({
          llm: options.llm,
          signal: this.abort.signal,
          count: (usage, images) => {
            this.totals.llmCalls += 1 + images;
            this.totals.inputTokens += usage.inputTokens;
            this.totals.cachedInputTokens += usage.cachedInputTokens;
            this.totals.outputTokens += usage.outputTokens;
          },
          trace: (type, data) => this.trace(type, { turn: this.turns, ...data }),
          limitReached: () => this.limitReached() !== null
        })
      : null;
    this.roomAdvisor = new ModelRoomAdvisor({
      llm: options.llm,
      signal: this.abort.signal,
      context: () => this.roomContext(),
      count: (usage) => {
        this.totals.llmCalls += 1;
        this.totals.inputTokens += usage.inputTokens;
        this.totals.cachedInputTokens += usage.cachedInputTokens;
        this.totals.outputTokens += usage.outputTokens;
      },
      trace: (type, data) => this.trace(type, { turn: this.turns, ...data }),
      limitReached: () => this.limitReached() !== null
    });
    this.deathWatch = options.deaths ?? new DeathWatch(options.body);
  }

  /** 8j: what the room advisor is told of the task: the goal, the plan with the step it is on, the packs read for it. */
  private roomContext(): { goal: string; plan: string; step: string | null; packs: string[] } {
    const steps = this.plan.current;
    const at = this.plan.currentIndex();
    const plan = steps.map((s, i) => `${i + 1}. [${s.status.replace("_", " ")}] ${s.title}`).join("\n");
    const packs = [...new Set([...this.packsHere, ...(this.task?.packsRead ?? []).map((p) => p.id)])];
    return { goal: this.options.goal, plan, step: at >= 0 ? `${at + 1}. ${steps[at].title}` : null, packs };
  }

  usage(): BrainUsage {
    return { ...this.totals };
  }

  /** Ends the run from outside: cancels the LLM request in flight and interrupts a running program. */
  /**
   * Ends the run from outside: cancels the LLM request in flight and interrupts a running program.
   * `kind` says why: "stopped" (Ctrl-C, the end of an eval run) and "set_aside" (an urgent task came
   * first) leave the task open; "cancelled" closes it.
   */
  stop(reason = "the run was stopped", kind: StopKind = "stopped"): void {
    if (this.stopped) return;
    this.stopped = true;
    this.stopKind = kind;
    this.stopReason = reason;
    this.warmer?.quiet();
    this.abort.abort(reason);
    this.options.body.interrupt(reason);
    // chat5: and a tool that waits (wait_build, work_packages) returns, so that the loop ends now.
    this.wake(reason);
  }

  /** chat5: the tool that runs now and for how long; null between tools and while the model is asked. */
  inTool(): { tool: string; ms: number } | null {
    return this.running ? { tool: this.running.call.name, ms: Date.now() - this.running.since } : null;
  }

  /** chat5: ends a wait of the task's tools that runs now (ToolHandler.wake); what it waited for goes on. */
  wake(reason: string): boolean {
    try {
      return this.options.extra?.wake?.(reason) ?? false;
    } catch {
      return false;
    }
  }

  /**
   * chat5 (src/brain/talk/beside.ts): one call of the task's model beside the tool that runs, on a copy of
   * the conversation: the running call answered "still running", then `message` (the players' lines). The
   * talking tools it calls are run; the first other tool it calls is not, and is named in `act`. The task's
   * own conversation is not touched. Null when no tool runs now (the lines are read at the next turn anyway).
   * Rejects when the call fails or takes longer than BESIDE_TIMEOUT_MS.
   */
  async beside(message: string): Promise<BesideOutcome | null> {
    const running = this.running;
    const talk = this.options.talk;
    if (!running || !talk || this.stopped) return null;
    const during = running.call.name;
    const items: ConversationItem[] = [
      ...this.conversation,
      { type: "tool_result", callId: running.call.callId, output: besideRunning(Math.round((Date.now() - running.since) / 1000)) },
      ...running.after.map((c): ConversationItem => ({ type: "tool_result", callId: c.callId, output: BESIDE_NOT_STARTED })),
      { type: "user", text: message }
    ];
    const startedAt = Date.now();
    const controller = new AbortController();
    const onStop = (): void => controller.abort(this.abort.signal.reason);
    this.abort.signal.addEventListener("abort", onStop, { once: true });
    const timer = setTimeout(() => controller.abort(new Error(`no answer within ${BESIDE_TIMEOUT_MS / 1000} s`)), BESIDE_TIMEOUT_MS);
    let response: LlmResponse;
    try {
      // The task's own request but for its last items: the provider's cached prefix is the task's.
      response = await this.options.llm.complete({ system: this.system, tools: this.tools, items, signal: controller.signal, ...(this.options.cacheKey ? { cacheKey: this.options.cacheKey } : {}) });
    } catch (error) {
      this.trace("brain_beside_error", { during, ms: Date.now() - startedAt, error: error instanceof Error ? error.message : String(error) });
      throw error;
    } finally {
      clearTimeout(timer);
      this.abort.signal.removeEventListener("abort", onStop);
    }
    this.totals.llmCalls += 1;
    this.totals.inputTokens += response.usage.inputTokens;
    this.totals.cachedInputTokens += response.usage.cachedInputTokens;
    this.totals.outputTokens += response.usage.outputTokens;
    const calls = response.items.filter((item): item is ToolCallItem => item.type === "tool_call");
    const ran: BesideCall[] = [];
    let act: string | null = null;
    for (const call of calls) {
      // What it says before it acts is said; from the first other tool on, the task's next turn does it.
      if (act !== null) continue;
      if (!TALK_TOOL_NAMES.has(call.name)) {
        act = call.name;
        continue;
      }
      const parsed = parseArguments(call.arguments);
      let result: string;
      if (parsed.error !== undefined) result = `error: the arguments are not valid JSON (${parsed.error})`;
      else {
        try {
          result = await talk.execute(call.name, parsed.value);
        } catch (error) {
          result = `error: ${error instanceof Error ? error.message : String(error)}`;
        }
      }
      ran.push({ tool: call.name, arguments: parsed.value ?? call.arguments, result });
    }
    const outcome: BesideOutcome = { during, calls: ran, act, text: answerText(response.items), ms: Date.now() - startedAt };
    this.trace("brain_beside", { turn: this.turns, during, message, ms: outcome.ms, usage: response.usage, total: this.usage(), ...(outcome.text ? { text: outcome.text } : {}), calls: calls.map((c) => c.name), ran, ...(act ? { act } : {}) });
    return outcome;
  }

  private get intro(): string {
    return this.options.briefing ?? goalIntro(this.options.goal);
  }

  async run(): Promise<BrainResult> {
    try {
      return await this.runLoop();
    } finally {
      // warm1: whatever ended the run, no keep-alive after it.
      this.ended = true;
      this.warmer?.quiet();
    }
  }

  private async runLoop(): Promise<BrainResult> {
    try {
      return await this.loop();
    } catch (error) {
      if (error instanceof Stopped) return this.end("stopped", false, "stopped from outside");
      if (this.navigator) this.options.body.setSearchNavigator?.(null);
      this.options.body.setRoomAdvisor?.(null);
      this.options.body.setTaskStep?.(null);
    this.options.body.setStepMarks?.(null);
      // mode14: the task's modes end with its run, however it ended (see end()).
      this.options.body.setTaskModes?.([]);
      // The task stays open for the next process; the session says how it ended.
      if (this.role === "task" && this.task) {
        try {
          this.tallyDeaths();
          const message = (error instanceof Error ? error.message : String(error)).slice(0, 300);
          this.tasks.endSession({
            how: `error: ${message}`,
            outcome: "stopped",
            llmCalls: this.totals.llmCalls,
            deaths: this.deaths.length,
            problems: [...this.deathLinesForJournal(), `the run failed: ${message}`],
            atEnd: this.leftAtEnd(false, false)
          });
        } catch {
          // the error that ended the run is the one to report
        }
      }
      throw error;
    }
  }

  private async loop(): Promise<BrainResult> {
    const { llm, body, goal } = this.options;
    this.startedAt = Date.now();
    this.eventCursor = body.eventCursor();
    this.deathCursor = this.eventCursor;
    this.recorder.sync();
    if (this.navigator) body.setSearchNavigator?.(this.navigator);
    body.setRoomAdvisor?.(this.roomAdvisor);
    // 9w: the body reads the plan's current step (an ore search by hand, src/body/oreSearch.ts).
    body.setTaskStep?.(() => {
      const at = this.plan.currentIndex();
      return at >= 0 ? this.plan.current[at].title : null;
    });
    // rt5: what the step router's model said of that step (after ore, after magma cubes); the body reads the words without it.
    body.setStepMarks?.(() => this.marksNow());
    // 6h: a run for the dragon keeps the bow for the End (src/body/bowLock.ts); 11l: its chicken and enderman watchers.
    // rt1: the router's word where it gave one (the task read by a model, in any language); else the goal's words.
    const endRun = this.options.endRun ?? endRunGoal(goal);
    const endStay = this.options.endStay !== undefined ? this.options.endStay : endStayGoal(goal);
    body.setEndRun?.(endRun);
    // 20f4: a building task (w10: the router's building group, else the goal's words, as the build tools and the packs read it):
    // the body's "some wood" rule holds not in it (src/body/legLogs.ts).
    body.setBuildingTask?.(this.options.groups ? this.options.groups.includes("building") : isBuildingGoal(goal));
    // mode1: the task's modes (src/core/taskModes.ts), the router's word among its groups; none without a route. Told at every
    // task's start, and taken back at its end (mode14, end()): a mode ends with its task (src/body/taskMode.ts).
    const modes = modesAmong(this.options.groups);
    body.setTaskModes?.(modes);
    // 14m: after the dragon home through the exit portal (src/body/endExit.ts), unless the ask names more to do in the End.
    body.setEndStay?.(endStay);
    // 19j3: the first way into the Nether kept on disk per world and bot (memory/netherRecord.ts), beside the journal: the
    // Nether's food gate after a restart (src/body/netherFirstFood.ts).
    body.keepNetherRecord?.(netherRecordOf(this.tasks));
    // 25e: the Nether's known ways kept on disk per world beside places.json (memory/trails.ts, src/body/trailWalk.ts).
    body.keepTrails?.(trailStoreOf(this.tasks));
    const opened = this.openTask();
    // mp1: only a handler whose answers come from another process has `prepare` (toolHandler.ts); without it nothing is awaited.
    if (this.options.extra?.prepare) await this.options.extra.prepare("context");
    const first = this.resumed ? this.resumedFirstMessage() : firstMessage(this.intro, this.digest(), this.situation(), this.journalText());
    this.conversation.push({ type: "user", text: first });
    this.trace("brain_start", {
      llm: llm.name,
      goal,
      limits: { ...this.limits },
      compactAtInputTokens: this.compactAt,
      cacheKey: this.options.cacheKey ?? null,
      tools: this.tools.map((t) => t.name),
      system: this.system,
      firstMessage: first,
      task: { id: this.task?.id ?? null, role: this.role, resumed: this.resumed, planFile: this.tasks.planFile, ...(opened.abandoned ? { abandoned: opened.abandoned } : {}) },
      // rt1: the End run's mode as the body was told it, and who said so.
      endRun: { on: endRun, stay: endStay, by: this.options.endRun !== undefined ? "route" : "words" },
      // mode1: the task's modes as the body was told them; absent for a task with none, so its record is as before.
      ...(modes.length > 0 ? { modes } : {})
    });

    let textAnswers = 0;
    let lastText = "";
    for (;;) {
      const limit = this.limitReached();
      if (this.stopped) return this.end("stopped", false, "stopped from outside");
      if (limit) return this.end("limit", false, limit);

      // What players said meanwhile, before the model's next turn.
      // chat5: an answer beside the work that is still on its way is waited for: what it said is in the news.
      // (Awaited only when one is: a turn with none starts as it always did.)
      const beside = this.options.talk?.settle?.();
      if (beside) await beside;
      const heard = this.options.talk?.pending();
      if (heard) {
        this.conversation.push({ type: "user", text: heard });
        this.trace("brain_heard", { text: heard });
      }
      if (this.options.extra?.prepare) await this.options.extra.prepare("turn");
      const news = this.options.extra?.pending() ?? null;
      if (news) {
        this.conversation.push({ type: "user", text: news });
        this.trace("brain_news", { text: news });
      }
      const response = await this.ask("act");
      if (this.stopped) return this.end("stopped", false, "stopped from outside");

      const calls = response.items.filter((item): item is ToolCallItem => item.type === "tool_call");
      const text = answerText(response.items);
      if (calls.length === 0) {
        textAnswers += 1;
        if (text) lastText = text;
        if (textAnswers >= TEXT_ANSWERS_TO_GIVE_UP) {
          // 6e: after a death no give-up while the task's time is left, by a finish or by silence.
          const held = await this.holdGiveUp("stopped calling tools");
          if (held) {
            this.conversation.push({ type: "user", text: `Your last answers called no tool. ${held}` });
            textAnswers = 1;
            continue;
          }
          return this.end("gave_up", false, lastText ? `stopped calling tools; last words: ${lastText.slice(0, 300)}` : "stopped calling tools");
        }
        const cutOff = response.incomplete ? `Your answer was cut off (${response.incomplete}) before it called a tool. Think less per answer and keep programs short. ` : "";
        this.conversation.push({ type: "user", text: `${cutOff}${NO_TOOL_REMINDER}` });
        continue;
      }
      textAnswers = 0;

      const context: CallContext = { ranProgram: false };
      let finish: ToolOutcome["finish"];
      for (const [index, call] of calls.entries()) {
        let outcome: ToolOutcome;
        const callStartedAt = Date.now();
        if (finish) {
          outcome = { output: "skipped: the run already ended with finish" };
        } else if (this.stopped) {
          outcome = { output: "skipped: the run was stopped" };
        } else {
          this.running = { call, since: callStartedAt, after: calls.slice(index + 1) };
          try {
            outcome = await this.execute(call, context);
            // stuck1, stuck2 (stuck.ts): a failure of the same kind for the third time with nothing changed gets a second look,
            // whose advice ends this result.
            // Awaited only for the second look: a turn without one runs as it always did, tick for tick.
            if (!outcome.finish) {
              const looked = this.stuckNote(call, outcome.output);
              const noticed = looked instanceof Promise ? await looked : looked;
              if (noticed) outcome = { ...outcome, output: `${outcome.output}\n\n${noticed}` };
              // rt2: the step worked on changed with this call (a plan stored, a check that finished a step): its packs
              // end the result. Awaited only then: every other call runs as it always did.
              const step = this.stepNote();
              const packs = step ? await step : null;
              if (packs) outcome = { ...outcome, output: `${outcome.output}\n${packs}` };
            }
          } finally {
            this.running = null;
          }
        }
        this.answer(call, outcome.output, callStartedAt, outcome.images);
        finish ??= outcome.finish;
      }
      if (finish) return this.end("finished", finish.success, finish.summary, finish.observed);
      if (this.compactAt > 0 && response.usage.inputTokens >= this.compactAt && !this.stopped) {
        await this.compact(response.usage.inputTokens);
      }
    }
  }

  /**
   * stuck1, stuck2 (src/core/stuck.ts, stuck.ts, stuckAdvice.ts): the call that just ended, told to the stuck watch;
   * what the working model is to read of it at the end of this call's result, or null. A finding is one short call of
   * the task's model with the last calls only, whose advice is passed on (and counted in the run's usage); code says
   * nothing of its own (stuck2). With BRAIN_STUCK=watch or body (stuck4: the default of npm run agent) the finding goes
   * into the trace and nothing is asked. Never
   * throws; a promise only for the second look.
   */
  private stuckNote(call: ToolCallItem, output: string): string | null | Promise<string | null> {
    const mode = stuckModel();
    if (mode === "off") return null;
    try {
      const failure = failureOf(call.name, output);
      if (failure === "skip") return null;
      const now = this.options.body.snapshot();
      const args = parseArguments(call.arguments).value ?? call.arguments;
      const finding = this.stuckWatch.note({
        tool: call.name,
        action: actionOf(call.name, args),
        kind: failure ? failure.kind : null,
        words: failure ? failure.words : (output.split("\n", 1)[0] ?? "").slice(0, 200),
        state: { inventory: inventoryKey(now.inventory), dimension: now.dimension, position: now.position }
      });
      if (!finding) return null;
      const seen = { turn: this.turns, mode, kind: finding.kind, count: finding.count, of: finding.of, tool: call.name };
      if (mode === "watch") {
        this.trace("brain_stuck", seen);
        return null;
      }
      // The owner's budget is spent: no call beside the task either.
      if (this.options.llm.limit?.()) {
        this.trace("brain_stuck", { ...seen, said: null, error: "the budget's limit is reached: no second look" });
        return null;
      }
      return this.secondLook(finding, seen).catch((error: unknown) => {
        this.trace("brain_stuck_error", { turn: this.turns, error: error instanceof Error ? error.message : String(error) });
        return null;
      });
    } catch (error) {
      this.trace("brain_stuck_error", { turn: this.turns, error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  /** The second look and what is said of it: its advice, or nothing ("go on", or a call that gave no answer). */
  private async secondLook(finding: StuckFinding, seen: Record<string, unknown>): Promise<string | null> {
    const step = this.plan.current[this.plan.currentIndex()];
    const canAsk = !!this.options.talk && this.tools.some((t) => t.name === "say");
    const asked = await askStuckAdvice(
      this.options.llm,
      { goal: this.options.goal, step: step ? `${step.title}${step.lastCheck ? ` (its check now: ${step.lastCheck})` : ""}` : null, finding, situation: this.situation(), canAsk },
      this.abort.signal
    );
    if (asked.usage) {
      this.totals.llmCalls += 1;
      this.totals.inputTokens += asked.usage.inputTokens;
      this.totals.cachedInputTokens += asked.usage.cachedInputTokens;
      this.totals.outputTokens += asked.usage.outputTokens;
    }
    if (this.stopped) return null;
    if (!asked.advice) {
      this.trace("brain_stuck", { ...seen, ms: asked.ms, error: asked.error, said: null, ...(asked.usage ? { usage: asked.usage } : {}) });
      return null;
    }
    if (asked.advice.verdict === "go_on") this.stuckWatch.quiet(finding.kind);
    const said = adviceNote(finding, asked.advice);
    this.trace("brain_stuck", { ...seen, ms: asked.ms, usage: asked.usage, total: this.usage(), verdict: asked.advice.verdict, why: asked.advice.why, advice: asked.advice.advice, said });
    return said;
  }

  /** One LLM call on the current conversation; its answer is appended and traced. */
  private async ask(purpose: "act" | "save" | "summary", extra: Pick<LlmRequest, "toolChoice" | "parallelToolCalls"> = {}): Promise<LlmResponse> {
    const startedAt = Date.now();
    // warm1: this request reads the cache itself; the one kept warm from its answer on is this one as sent.
    this.warmer?.quiet();
    const asked = this.warmer ? this.conversation.slice() : null;
    const tools = this.tools;
    let response: LlmResponse;
    try {
      // A failure on the way (network, timeout, 429, 5xx) is tried again for some minutes before the task ends.
      response = await withRetry(
        () =>
          this.options.llm.complete({
            system: this.system,
            tools: this.tools,
            items: this.conversation,
            signal: this.abort.signal,
            ...(this.options.cacheKey ? { cacheKey: this.options.cacheKey } : {}),
            ...extra
          }),
        {
          ...this.options.llmRetry,
          signal: this.abort.signal,
          onRetry: (r) => this.trace("brain_llm_retry", { turn: this.turns + 1, purpose, attempt: r.attempt, waitMs: r.waitMs, elapsedMs: r.elapsedMs, error: r.error })
        }
      );
    } catch (error) {
      if (this.stopped) throw new Stopped();
      this.trace("brain_llm_error", { turn: this.turns + 1, purpose, error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
    this.turns += 1;
    this.totals.llmCalls += 1;
    this.totals.inputTokens += response.usage.inputTokens;
    this.totals.cachedInputTokens += response.usage.cachedInputTokens;
    this.totals.outputTokens += response.usage.outputTokens;
    this.conversation.push(...response.items);
    if (asked && !this.stopped) {
      this.warmer?.asked({ system: this.system, tools, items: asked, ...(this.options.cacheKey ? { cacheKey: this.options.cacheKey } : {}), ...extra }, startedAt);
    }

    const calls = response.items.filter((item): item is ToolCallItem => item.type === "tool_call");
    const text = answerText(response.items);
    const notes = response.items.flatMap((item) => (item.type === "opaque" && item.note ? [item.note] : []));
    this.trace("brain_llm", {
      turn: this.turns,
      ...(purpose !== "act" ? { purpose } : {}),
      ms: Date.now() - startedAt,
      usage: response.usage,
      total: this.usage(),
      ...(text ? { text } : {}),
      ...(notes.length > 0 ? { notes } : {}),
      calls: calls.map((c) => ({ name: c.name, callId: c.callId })),
      ...(response.incomplete ? { incomplete: response.incomplete } : {})
    });
    return response;
  }

  /**
   * warm1: one keep-alive of the task's last request (cacheWarm.ts). Its tokens count in the run's
   * totals as they cost (a cache read), its call not: it is no turn of the model. A failure is traced and
   * nothing else; the next request of the task writes what was lost, as it would have without.
   */
  private async warm(request: LlmRequest, n: number): Promise<void> {
    if (this.stopped || this.ended || this.options.llm.limit?.()) return;
    const startedAt = Date.now();
    try {
      const response = await this.options.llm.complete({ ...request, warmOnly: true, signal: this.abort.signal });
      if (this.ended) return;
      this.totals.inputTokens += response.usage.inputTokens;
      this.totals.cachedInputTokens += response.usage.cachedInputTokens;
      this.totals.outputTokens += response.usage.outputTokens;
      this.trace("brain_warm", { turn: this.turns, n, ms: Date.now() - startedAt, usage: response.usage, total: this.usage() });
    } catch (error) {
      if (this.stopped || this.ended) return;
      this.trace("brain_warm_error", { turn: this.turns, n, ms: Date.now() - startedAt, error: error instanceof Error ? error.message : String(error) });
    }
  }

  private answer(call: ToolCallItem, output: string, startedAt: number, images?: ToolOutcome["images"]): void {
    this.conversation.push({ type: "tool_result", callId: call.callId, output, ...(images && images.length > 0 ? { images } : {}) });
    this.trace("brain_tool", {
      turn: this.turns,
      tool: call.name,
      callId: call.callId,
      arguments: parseArguments(call.arguments).value ?? call.arguments,
      ms: Date.now() - startedAt,
      result: output,
      ...(images && images.length > 0 ? { images: images.length } : {})
    });
  }

  /**
   * Replaces a conversation that got too large. The model first gets one answer to save what
   * it wants to keep, then writes a summary with a fixed instruction; the new conversation is
   * that summary plus the plan, the memory digest and a fresh observation.
   */
  private async compact(inputTokens: number): Promise<void> {
    const itemsBefore = this.conversation.length;
    this.trace("brain_compaction_start", { turn: this.turns, inputTokens, items: itemsBefore });

    this.conversation.push({ type: "user", text: SAVE_BEFORE_COMPACTION });
    const saveAnswer = await this.ask("save", { parallelToolCalls: true });
    const saved: string[] = [];
    for (const call of saveAnswer.items.filter((item): item is ToolCallItem => item.type === "tool_call")) {
      const startedAt = Date.now();
      let output: string;
      if (MEMORY_TOOL_NAMES.has(call.name)) {
        const parsed = parseArguments(call.arguments);
        output = parsed.error !== undefined ? `error: the arguments are not valid JSON (${parsed.error})` : runMemoryTool(call.name, parsed.value, this.memory, () => this.options.body.snapshot(), this.tasks.journal, (pack, again) => this.packRead(pack, call.name, again), (id) => this.packsHere.has(id), (pack) => packClosed(pack, this.options.groups));
        if (!output.startsWith("error")) saved.push(output);
      } else {
        output = "skipped: only save_place, save_note, save_helper and recall now; the context is being compacted";
      }
      this.answer(call, output, startedAt);
    }
    if (this.stopped) throw new Stopped();

    this.conversation.push({ type: "user", text: SUMMARY_INSTRUCTION });
    const summaryAnswer = await this.ask("summary", { toolChoice: "none" });
    const summary = answerText(summaryAnswer.items) || NO_SUMMARY;
    if (this.stopped) throw new Stopped();

    this.compactions += 1;
    if (this.task && summary !== NO_SUMMARY) {
      this.task.summary = { text: summary, at: this.tasks.clockNow().toISOString(), compaction: this.compactions };
      this.tasks.save();
    }
    const events = renderEvents(this.takeEvents());
    // The conversation that held the packs read so far is about to go: the new one is told of them.
    this.packsHere.clear();
    if (this.options.extra?.prepare) await this.options.extra.prepare("context");
    const message = compactedMessage({
      intro: this.intro,
      compaction: this.compactions,
      summary,
      plan: this.plan.describeNow(this.snapshot()),
      digest: this.digest(),
      journal: this.journalText(),
      situation: events ? `${this.situation()}\n${events}` : this.situation()
    });
    this.conversation.splice(0, this.conversation.length, { type: "user", text: message });
    this.trace("brain_compaction", { turn: this.turns, compaction: this.compactions, inputTokens, itemsBefore, saved, summary, message });
  }

  private limitReached(): string | null {
    const outside = this.options.llm.limit?.();
    if (outside) return outside;
    if (this.turns >= this.limits.maxTurns) return `turn limit of ${this.limits.maxTurns} reached`;
    const tokens = this.totals.inputTokens + this.totals.outputTokens;
    if (tokens >= this.limits.maxTokens) return `token limit of ${this.limits.maxTokens} reached (${tokens} used)`;
    if (Date.now() - this.startedAt >= this.limits.maxWallMs) return `time limit of ${Math.round(this.limits.maxWallMs / 1000)} s reached`;
    return null;
  }

  private end(outcome: BrainOutcome, success: boolean, summary: string, observed?: string): BrainResult {
    this.ended = true;
    this.warmer?.quiet();
    this.recorder.sync();
    if (this.navigator) this.options.body.setSearchNavigator?.(null);
    this.options.body.setRoomAdvisor?.(null);
    this.options.body.setTaskStep?.(null);
    this.options.body.setStepMarks?.(null);
    // mode14 (docs/phases/mode14.md): the task's modes end with it. Until the round the body kept them until the next
    // task's start, so an agent that waited after a task of the deep dark had the ancient city's zone off and let two
    // warnings of a sculk shrieker pass. From here the body has the rules of every task, which are the careful ones there.
    this.options.body.setTaskModes?.([]);
    const result: BrainResult = { outcome, success, summary, turns: this.turns, usage: this.usage(), compactions: this.compactions };
    let journal: unknown = null;
    try {
      journal = this.closeSession(outcome, success, summary, observed);
    } catch (error) {
      // The run's result counts more than its record; a disk that fails here must not lose it.
      this.trace("brain_task_error", { error: error instanceof Error ? error.message : String(error) });
    }
    this.trace("brain_end", {
      ...result,
      seconds: (Date.now() - this.startedAt) / 1000,
      plan: this.plan.current.map((s) => ({ title: s.title, status: s.status, verified: s.verified })),
      ...(journal ? { journal } : {})
    });
    return result;
  }

  /**
   * Opens the task this loop works on. A task loop goes on with the open task when the goal is
   * the same (the plan is restored) and starts a new one otherwise; a worker keeps its steps in
   * the director's task and goes on with them when they belong to its milestone.
   */
  private openTask(): { abandoned: unknown } {
    const goal = this.options.goal;
    if (this.role === "task") {
      const begun = this.options.taskId ? { ...this.tasks.beginTask(this.options.taskId, goal), abandoned: null } : this.tasks.begin(goal);
      this.task = begun.task;
      this.resumed = begun.resumed;
      if (begun.resumed) {
        this.plan.restore(begun.task.steps, begun.task.criterion);
        this.tracePlan();
      }
      this.tasks.startSession(begun.resumed);
      return { abandoned: begun.abandoned };
    }
    this.task = this.tasks.openTask();
    if (this.task) {
      if (this.task.stepsFor === goal && this.task.steps.length > 0) {
        this.resumed = true;
        this.plan.restore(this.task.steps, this.task.criterion);
        this.tracePlan();
      } else {
        this.task.stepsFor = goal;
        this.task.steps = [];
        delete this.task.criterion;
        this.tasks.save();
      }
    }
    return { abandoned: null };
  }

  /** ov1: the stored plan after every change, for the trace's overlay (src/overlay/state.ts reads it). */
  private tracePlan(): void {
    const steps = this.plan.current;
    const index = this.plan.currentIndex();
    const data = { steps: steps.map((s) => ({ title: s.title, status: s.status })), current: index >= 0 ? index : null };
    // A program's tries are a change of the plan file, not of what the overlay shows.
    const json = JSON.stringify(data);
    if (json === this.planTraced) return;
    this.planTraced = json;
    this.trace("plan_now", data);
  }

  /** The plan goes into the plan file on every change. */
  private savePlan(): void {
    if (!this.task) return;
    this.task.steps = this.plan.saved();
    if (this.plan.criterion) this.task.criterion = this.plan.criterion;
    try {
      this.tasks.save();
    } catch (error) {
      this.trace("brain_task_error", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  private resumedFirstMessage(): string {
    const task = this.task;
    const now = this.tasks.clockNow();
    const sessions = task && this.role === "task" ? sessionsText(task, now) : "An earlier worker on this milestone left the steps below.";
    const summary = task?.summary && this.role === "task" ? `Your last summary (written at compaction ${task.summary.compaction}, ${ago(task.summary.at, now)}):\n${task.summary.text}` : undefined;
    return resumedMessage({
      intro: this.intro,
      sessions,
      plan: this.plan.describeNow(this.snapshot(), "The saved plan, each step with what was (when code saw its check hold) and what is (its check now):"),
      ...(summary ? { summary } : {}),
      journal: this.journalText(),
      digest: this.digest(),
      situation: this.situation()
    });
  }

  /** The journal digest without the task at hand; empty when there is nothing else. */
  private journalText(): string {
    const others = this.tasks.journal.filter((e) => e.id !== this.task?.id);
    return others.length > 0 ? journalDigest(others, this.tasks.clockNow()) : "";
  }

  /** Ends this loop's session of its task and writes the journal; a worker leaves that to the director. */
  private closeSession(outcome: BrainOutcome, success: boolean, summary: string, observed?: string): unknown {
    if (this.role !== "task" || !this.task) return null;
    this.tallyDeaths();
    const taskOutcome: TaskOutcome =
      outcome === "finished" ? (success ? "finished" : "gave_up") : outcome === "gave_up" ? "gave_up" : outcome === "stopped" ? this.stopKind : "stopped";
    const problems = this.deathLinesForJournal();
    if (outcome === "limit") problems.push(`the loop's limit: ${summary}`);
    return this.tasks.endSession({
      how: outcome === "limit" ? `limit: ${summary}` : outcome === "stopped" && this.stopKind !== "stopped" ? `${this.stopKind === "set_aside" ? "set aside" : "cancelled"}: ${this.stopReason}` : outcome,
      outcome: taskOutcome,
      llmCalls: this.totals.llmCalls,
      deaths: this.deaths.length,
      ...(outcome === "finished" ? { claimedSuccess: success } : {}),
      ...(outcome === "finished" || outcome === "gave_up" ? { summary } : {}),
      ...(observed ? { observed } : {}),
      problems,
      atEnd: this.leftAtEnd(taskOutcome === "finished", outcome === "finished" && success)
    });
  }

  /** The deaths of this session for the journal: they stay true whatever comes later. */
  private deathLinesForJournal(): string[] {
    return this.deaths.map((d) => `died at (${d.position.x}, ${d.position.y}, ${d.position.z}) in ${d.dimension}${d.message ? `: ${d.message}` : ""}`);
  }

  /** What this session leaves: steps not done that programs were run for, and a claimed success the last check does not bear out. */
  private leftAtEnd(finished: boolean, claimedSuccess: boolean): string[] {
    const now = this.tasks.clockNow();
    const lines: string[] = [];
    if (!finished) {
      this.plan.current.forEach((step, i) => {
        if (step.status === "done" || !step.tries || step.tries.programs === 0) return;
        lines.push(`step ${i + 1} "${step.title}" not done after ${triesText(step.tries, now, 1)}`);
      });
    }
    const last = this.plan.current[this.plan.current.length - 1];
    if (claimedSuccess && last?.doneWhen && !last.verified) lines.push(`finish said success, but the last step's check never held (${last.lastCheck ?? "not evaluated"})`);
    return lines;
  }

  /**
   * Notes the deaths among the events since the last look, each with the bot's own death line from
   * the server when there is one (it comes a moment before the death event, matchDeaths). Lines of
   * the last moments that no death took are kept for a death in the next batch.
   */
  private tallyDeaths(): void {
    const { body } = this.options;
    const events = body.eventsSince(this.deathCursor);
    this.deathCursor = body.eventCursor();
    const { deaths, unused } = matchDeaths(events, body.username?.(), this.deathLines);
    this.deaths.push(...deaths);
    const latest = events.length > 0 ? events[events.length - 1].t : Date.now();
    this.deathLines = unused.filter((line) => latest - line.t <= DEATH_MESSAGE_MS);
  }

  /** The world as conditions see it: the body's snapshot, plus what the bot saw in chests. */
  private snapshot(): WorldState {
    return withChests(this.options.body.snapshot(), this.memory, this.tasks.clockNow());
  }

  private async execute(call: ToolCallItem, context: CallContext): Promise<ToolOutcome> {
    const parsed = parseArguments(call.arguments);
    if (parsed.error !== undefined) {
      return { output: `error: the arguments are not valid JSON (${parsed.error}). Call ${call.name} again with a JSON object.` };
    }
    const args = parsed.value;
    try {
      if (this.options.talk && TALK_TOOL_NAMES.has(call.name)) {
        return { output: await this.options.talk.execute(call.name, args) };
      }
      if (this.options.extra?.tools.some((t) => t.name === call.name)) return { output: await this.options.extra.execute(call.name, args) };
      if (MEMORY_TOOL_NAMES.has(call.name)) {
        return { output: runMemoryTool(call.name, args, this.memory, () => this.options.body.snapshot(), this.tasks.journal, (pack, again) => this.packRead(pack, call.name, again), (id) => this.packsHere.has(id), (pack) => packClosed(pack, this.options.groups)) };
      }
      switch (call.name) {
        case "run_program":
          context.ranProgram = true;
          this.holdsInARow = 0;
          return await this.runProgram(args);
        case "update_plan": {
          const steps = parseSteps(args);
          const criterion = parseCriterion(args);
          if (this.plan.lacksEnd(steps, criterion)) {
            throw new PlanInputError(
              "the last step has no done_when, so the plan needs a criterion: what you will observe that shows the goal is reached. Give the last step a done_when, or a criterion"
            );
          }
          const output = this.plan.update(steps, this.snapshot(), criterion);
          // Said once the plan is stored (a refused one is not the plan).
          this.options.chat?.say("plan", isRecord(args) ? args.chat : undefined);
          return { output };
        }
        case "observe":
          return { output: this.observeNow() };
        case "look": {
          if (!this.looker) return { output: "error: look is not available: the perception profile has no images." };
          const seen = await look(this.looker, args, this.lookState);
          // Each view counts as a model call in the budget.
          this.totals.llmCalls += seen.views;
          return { output: seen.output, ...(seen.images ? { images: seen.images } : {}) };
        }
        case "finish": {
          if (this.options.extra?.prepare) await this.options.extra.prepare("finish");
          // 21f, the owner's word after z21a (src/body/endExit.ts homeAtFinish): in the End after the dragon's death, into the
          // exit portal first, waited for; a way home that failed holds the finish with its words.
          const held = await this.homeBeforeFinish(context);
          if (held) return { output: held };
          // 14m: a way home through the End's exit portal under way (src/body/endExit.ts) is the run's own end: waited for.
          await this.options.body.homeBound?.();
          return this.finishRun(args, context);
        }
        default:
          return { output: `error: there is no tool "${call.name}". The tools are ${this.tools.map((t) => t.name).join(", ")}.` };
      }
    } catch (error) {
      if (error instanceof PlanInputError) return { output: `error: ${error.message}. Nothing was stored; call update_plan again.` };
      return { output: `error: ${call.name} failed: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  private async runProgram(args: unknown): Promise<ToolOutcome> {
    const { body } = this.options;
    const code = isRecord(args) ? args.code : undefined;
    if (typeof code !== "string" || code.trim() === "") {
      return { output: "error: run_program needs code, a non-empty string with the program." };
    }
    const requested = isRecord(args) ? args.timeout_seconds : undefined;
    let seconds = typeof requested === "number" && Number.isFinite(requested) ? requested : DEFAULT_PROGRAM_TIMEOUT_S;
    seconds = Math.min(Math.max(Math.round(seconds), MIN_PROGRAM_TIMEOUT_S), MAX_PROGRAM_TIMEOUT_S);
    // A program never outlives the run's own time limit.
    const remainingMs = this.limits.maxWallMs - (Date.now() - this.startedAt);
    const timeoutMs = Math.max(1000, Math.min(seconds * 1000, remainingMs));
    // What the program is for, as the program starts; the line never waits for it.
    this.options.chat?.say("step", isRecord(args) ? args.chat : undefined);

    const newlyDone: number[] = [];
    // The step this program is for: what it comes to is kept with that step.
    const stepIndex = this.plan.currentIndex();
    const checkPlan = (): void => {
      try {
        // A chest looked into during the program counts as soon as memory has it.
        this.recorder.sync();
        newlyDone.push(...this.plan.check(this.snapshot()));
      } catch {
        // the world cannot be read right now (disconnected); the next check will tell
      }
    };
    const poll = setInterval(checkPlan, this.options.checkIntervalMs ?? 250);
    const unwatch = body.watchInventory?.(checkPlan);
    let result;
    try {
      // 10k, the owner's word: a program whose bot stands about (no wait declared) is cut and the model woken (render.ts).
      result = await body.runProgram(code, { timeoutMs, helpers: withBuiltins(this.memory.programHelpers()), standstill: true });
    } finally {
      clearInterval(poll);
      unwatch?.();
    }
    checkPlan();
    this.recorder.sync();
    const takenBack = takenBackNote(this.recorder.takeTakenBack());
    const events = this.takeEvents();
    if (stepIndex >= 0) {
      this.plan.recordTry(stepIndex, {
        status: result.status,
        ...(result.error ? { error: { code: result.error.code, message: result.error.message, ...(result.error.line !== undefined ? { line: result.error.line } : {}) } } : {}),
        died: !!result.death || events.some((e) => e.type === "death")
      });
    }
    const output = renderProgramResult(result, { events, plan: this.plan.progress(newlyDone), places: this.placesLine(result.observation) });
    return { output: takenBack ? `${output}\n${takenBack}` : output };
  }

  private observeNow(): string {
    const newlyDone = this.plan.check(this.snapshot());
    this.recorder.sync();
    const events = renderEvents(this.takeEvents());
    return [this.situation(), ...(events ? [events] : []), this.plan.progress(newlyDone)].join("\n");
  }

  /**
   * 21f, the owner's word after z21a ("still always goes and stands in the portal and waits there"): a finish in the End after the
   * dragon's death takes the bot home through the exit portal first (the body's homeAtFinish: null when none is due, as
   * every other finish). Home: the finish goes on. Failed: held with its words (finishHomeWords), FINISH_HOME_HOLDS times at
   * most; the next finish is taken. Not with a program in the same answer (that finish is refused anyway).
   */
  private async homeBeforeFinish(context: CallContext): Promise<string | null> {
    if (context.ranProgram || !this.options.body.homeAtFinish) return null;
    const t0 = Date.now();
    const home = await this.options.body.homeAtFinish();
    if (!home) return null;
    const held = !home.home && this.homeHolds < FINISH_HOME_HOLDS;
    this.trace("brain_finish_home", { home: home.home, seconds: Math.round((Date.now() - t0) / 100) / 10, text: home.text.slice(0, 300), held });
    if (!held) return null;
    this.homeHolds += 1;
    return finishHomeWords(home.text);
  }

  private async finishRun(args: unknown, context: CallContext): Promise<ToolOutcome> {
    if (context.ranProgram) {
      return { output: "error: finish was called in the same answer as run_program, before you read the program's result. Read it, then call finish again." };
    }
    const success = isRecord(args) ? args.success : undefined;
    const summary = isRecord(args) ? args.summary : undefined;
    const observedRaw = isRecord(args) ? args.criterion_observed : undefined;
    if (typeof success !== "boolean" || typeof summary !== "string") {
      return { output: "error: finish needs success (true or false) and summary (a string)." };
    }
    const observed = typeof observedRaw === "string" && observedRaw.trim() ? observedRaw.trim() : undefined;
    const criterion = this.plan.criterion;
    if (success && criterion && !observed) {
      return {
        output: `error: the plan's end is a criterion that code cannot check: "${criterion}". Call finish again with criterion_observed: what you observed in the game that meets it. If it is not met yet, go on instead.`
      };
    }
    if (!success) {
      const held = await this.holdGiveUp(summary);
      if (held) return { output: held };
    }
    const extraHeld = this.options.extra?.holdFinish?.(success) ?? null;
    if (extraHeld) return { output: extraHeld };
    return { output: "The run ends here.", finish: { success, summary, ...(observed ? { observed } : {}) } };
  }

  /** Time left before the run's end (the deadline given) or this loop's own limit, whichever comes first. */
  private timeLeftMs(): number {
    const own = this.limits.maxWallMs - (Date.now() - (this.startedAt || Date.now()));
    return this.options.deadline !== undefined ? Math.min(own, this.options.deadline - Date.now()) : own;
  }

  /**
   * The rule on giving up after a death (5e, made the owner's in 6e: a respawn is a fresh start of the
   * task, as at its very beginning; the task goes on from what the bot carries). After a death in this
   * task every give-up (a finish with success false, or no tool called) is held while the time left is
   * at least what a start of the task has taken (limits.restartMs, from the runs), or more than
   * GIVE_UP_FLOOR_MS where no figure is known (z1, a player's task), and answered with the numbers (the
   * death, the things, the time left) and the fresh start. Before 6e it was held once, and the second
   * give-up ended the run: two of the coordinator's three r1s on the full line gave up so after a death,
   * with 60 and 22 minutes left (docs/phases/6d.md, last section). After HOLDS_IN_A_ROW held with no
   * program between, the give-up ends the run after all (the trace says so: brain_give_up_taken).
   */
  private async holdGiveUp(why: string): Promise<string | null> {
    const deaths = this.deathWatch.since(this.startedAt);
    const latest = deaths[deaths.length - 1];
    if (!latest) return this.holdWholeRunGiveUp(why);
    const left = this.timeLeftMs();
    const restart = this.limits.restartMs;
    if (left < Math.max(GIVE_UP_FLOOR_MS, restart)) return null;
    if (this.holdsInARow >= HOLDS_IN_A_ROW) {
      this.trace("brain_give_up_taken", { deaths: deaths.length, leftMs: left, holds: this.holds, holdsInARow: this.holdsInARow, why: why.slice(0, 300) });
      return null;
    }
    this.holdsInARow += 1;
    this.holds += 1;
    let observation: Observation | undefined;
    try {
      observation = this.options.body.observe();
    } catch {
      // the summary does without what the bot sees
    }
    const minutes = (ms: number): string => `${Math.round(ms / 60_000)} min`;
    // 19h2: in the End, the End's words (endRun.ts endHoldWords), not the fresh start's.
    const end = this.endHold(observation);
    this.trace("brain_give_up_held", { deaths: deaths.length, leftMs: left, restartMs: restart, holds: this.holds, holdsInARow: this.holdsInARow, death: { at: latest.at, message: latest.message ?? null, lost: latest.lost }, ...(end ? { end: true } : {}) });
    const measured = restart > 0 ? `, more than a start of this task has taken (${minutes(restart)})` : "";
    return [
      // lim1: a task with no time limit has no time left to name.
      `Not ended: you give up after a death${Number.isFinite(left) ? ` with ${minutes(left)} of this task's time left${measured}` : ""} (${deaths.length} death${deaths.length === 1 ? "" : "s"} so far). ${this.deathWatch.summary(observation)}`,
      ...(end
        ? [end]
        : [
            "A respawn is a fresh start of the task, as at its very beginning: go on with the task from where you stand and what you carry now, not from what you lost. Plan it again from here (update_plan: the first steps from what you carry and what is near, then on as the task needs) and do them as you would at the start. Your things are worth fetching only when they lie near and the way is safe: never a long way or a risk for them.",
            "The run does not end by a give-up after a death while the task's time is left: run the first step now."
          ])
    ].join("\n");
  }

  /**
   * A give-up with no death in a whole run (the deadline WHOLE_RUN_MS or more from the task's start) is held while
   * WHOLE_RUN_HOLD_LEFT_MS or more is left, as 6e holds one after a death: the goal of a run from nothing is the
   * whole game, and a hard start (a desert, a night at low health) is a reason to change the way, not to stop.
   * 9j: a give-up over what lies underground (miningGiveUp) is answered with the mining at its depth and the plan
   * kept (MINE_ON_WORDS); the far walk only for what the land near lacks.
   */
  private async holdWholeRunGiveUp(why: string): Promise<string | null> {
    const deadline = this.options.deadline;
    if (deadline === undefined || !this.startedAt || deadline - this.startedAt < WHOLE_RUN_MS) return null;
    const left = this.timeLeftMs();
    if (left < WHOLE_RUN_HOLD_LEFT_MS) return null;
    if (this.holdsInARow >= HOLDS_IN_A_ROW) {
      this.trace("brain_give_up_taken", { deaths: 0, leftMs: left, holds: this.holds, holdsInARow: this.holdsInARow, why: why.slice(0, 300) });
      return null;
    }
    this.holdsInARow += 1;
    this.holds += 1;
    const step = this.plan.current[this.plan.currentIndex()];
    // 19h2: in the End, the End's words (endRun.ts endHoldWords), not the far walk's or the mining's.
    const end = this.endHold();
    // rt5: a model's word on whether the give-up is over what lies underground (the words where none can be asked); not asked in the End.
    const { mining, by: miningBy } = end ? { mining: miningGiveUp(why, step?.title), by: "rules" as const } : await this.miningNow(why, step?.title);
    this.trace("brain_give_up_held", { deaths: 0, leftMs: left, wholeRun: true, holds: this.holds, holdsInARow: this.holdsInARow, mining, miningBy, ...(end ? { end: true } : {}) });
    const minutes = Math.round(left / 60_000);
    if (end) return [`Not ended: you give up with ${minutes} min of this run's time left. The goal is the whole game.`, end].join("\n");
    // 9j: a mining give-up is answered with the mining, not with a far walk or a new plan.
    if (mining) return [`Not ended: you give up with ${minutes} min of this run's time left. The goal is the whole game.`, MINE_ON_WORDS].join("\n");
    return [
      `Not ended: you give up with ${minutes} min of this run's time left. The goal is the whole game, and a hard start is a reason to change the way, not to stop.`,
      "Hurt or hungry: heal and eat first (a hole in the ground for a moment is fine), then go on. Short of what lies underground (ore, a lava lake): mine on at its depth in your own shafts and tunnels, not on the surface. Short of what the land near lacks (trees, animals, a village, another biome): go much further, a few hundred to a thousand blocks (the land changes: deserts and oceans end, forests and animals come), keeping to land you can walk back over.",
      "Plan it again from what you carry and see now (update_plan) and run the first step now."
    ].join("\n");
  }

  /** 19h2: the End's words for a held give-up, or null (out of the End, or on the way home through the exit portal). */
  private endHold(observation?: Observation): string | null {
    try {
      if (this.options.body.homeBound?.()) return null;
      return endHoldWords(observation ?? this.options.body.observe());
    } catch {
      return null;
    }
  }

  private here(): Here {
    const state = this.options.body.snapshot();
    return { position: state.position, dimension: state.dimension };
  }

  /**
   * rt2: the step worked on, when it is another than the one last said: its packs asked of the step router (once a
   * title), and the line for the model, or null. Null at once (no promise) when there is no step router or the step
   * is the same. Never throws.
   */
  private stepNote(): Promise<string | null> | null {
    const steps = this.options.steps;
    if (!steps) return null;
    const at = this.plan.currentIndex();
    if (at < 0) return null;
    const title = this.plan.current[at].title;
    if (title === this.stepSaid) return null;
    this.stepSaid = title;
    return this.markStep(steps, at, title);
  }

  private async markStep(steps: StepRouting, at: number, title: string): Promise<string | null> {
    try {
      const offered = this.memory.packs.packs.filter((p) => p.when === undefined || (this.options.groups ?? []).includes(p.when));
      let route = this.stepRoutes.get(title);
      const known = route !== undefined;
      if (!route) {
        const here = this.here();
        // The net under a call that fails: the title's words against the packs' own (and `before:`), never a mark of the place alone.
        const fallback = this.memory.packs
          .fitting(title, here?.dimension ?? null, [])
          .filter((f) => f.why.some((w) => !w.startsWith("you are in ")))
          .map((f) => f.pack.id);
        route = await steps.step({
          goal: this.options.goal,
          steps: this.plan.current.map((s) => ({ title: s.title, status: s.status })),
          at,
          dimension: here?.dimension ?? null,
          packs: offered.map((p) => ({ id: p.id, title: p.title, for: p.for })),
          fallback
        });
        this.stepRoutes.set(title, route);
      }
      const packs = offered.map((p) => p.id).filter((id) => route.packs.includes(id));
      // rt5: the two marks of the step's work, only as a model said them.
      const marks = route.by === "model" && route.underground !== undefined && route.cubes !== undefined ? { underground: route.underground, cubes: route.cubes } : {};
      this.stepMarks = { title, packs, by: route.by, ...marks };
      if (this.task) {
        this.task.stepPacks = { ...this.stepMarks };
        try {
          this.tasks.save();
        } catch (error) {
          this.trace("brain_task_error", { error: error instanceof Error ? error.message : String(error) });
        }
      }
      const unread = packs.filter((id) => !this.packsHere.has(id));
      const line = stepLine(title, unread);
      this.trace("brain_step_packs", { turn: this.turns, seconds: (Date.now() - this.startedAt) / 1000, step: title, index: at + 1, packs, unread, said: line, ...marks, by: route.by, why: route.why, asked: !known, model: route.model ?? null, usage: known ? null : (route.usage ?? null), ms: known ? null : (route.ms ?? null) });
      return line;
    } catch (error) {
      this.trace("brain_step_packs", { turn: this.turns, step: title, index: at + 1, error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  /**
   * rt2: the digest's marks where a step router decides: the packs of the step in progress as they were last asked
   * (in this loop, or by an earlier one of the task: the plan file), and then that step counts as said; null with no
   * step, or a step not asked about yet (its packs come with the next tool result). Undefined: no step router.
   */
  private stepForDigest(): { title: string; packs: readonly string[] } | null | undefined {
    if (!this.options.steps) return undefined;
    const at = this.plan.currentIndex();
    if (at < 0) return null;
    const title = this.plan.current[at].title;
    const marks = this.stepMarks?.title === title ? this.stepMarks : this.task?.stepPacks?.title === title ? this.task.stepPacks : null;
    if (!marks) return null;
    this.stepMarks = { ...marks, title, packs: [...marks.packs] };
    this.stepSaid = title;
    return { title: stepTitle(title), packs: marks.packs };
  }

  /**
   * rt5: what a model said of the step worked on, for the body (src/body/oreSearch.ts stepMarksOf): from this loop's
   * step call, or an earlier loop's of the task (the plan file). Null: no model said it of this step (no step router,
   * a call that failed, the call still under way): the body reads the title's words.
   */
  private marksNow(): { underground: boolean; cubes: boolean } | null {
    const at = this.plan.currentIndex();
    if (at < 0) return null;
    const title = this.plan.current[at].title;
    const marks = this.stepMarks?.title === title ? this.stepMarks : this.task?.stepPacks?.title === title ? this.task.stepPacks : null;
    return marks && marks.by === "model" && marks.underground !== undefined && marks.cubes !== undefined ? { underground: marks.underground, cubes: marks.cubes } : null;
  }

  /**
   * rt5: whether a give-up that is held is over what lies underground: one short call of the router's model, told what
   * the agent said and the step it is on (stepRouter.ts judgeGiveUp); the words (miningGiveUp) where there is no such
   * call or it fails.
   */
  private async miningNow(why: string, title: string | undefined): Promise<{ mining: boolean; by: "model" | "rules" }> {
    const words = miningGiveUp(why, title);
    const judge = this.options.steps?.giveUp;
    if (!judge) return { mining: words, by: "rules" };
    try {
      const ruling = await judge({ goal: this.options.goal, step: title ?? null, summary: why, fallback: words });
      return { mining: ruling.underground, by: ruling.by };
    } catch {
      return { mining: words, by: "rules" };
    }
  }

  private digest(): string {
    const team = this.options.team?.() ?? "";
    const extra = this.options.extra?.context?.() ?? "";
    // Packs read in an earlier context of this task are named, not given again: recall brings one back.
    const read = (this.task?.packsRead ?? []).map((p) => p.id).filter((id) => !this.packsHere.has(id));
    const step = this.stepForDigest();
    return `${memoryDigest(this.memory, this.here(), this.tasks.clockNow(), { goal: this.options.goal, read, ...(step !== undefined ? { step } : {}), ...(this.options.groups ? { groups: this.options.groups } : {}), ...(this.chatRule ? { underProfile: this.chatRule } : {}) })}${team ? `\n\n${team}` : ""}${extra ? `\n\n${extra}` : ""}`;
  }

  /**
   * A knowledge pack came whole into this conversation: kept in the plan file as read, traced with
   * what it cost. `again`: a recall asked for one this conversation has already and got a line that
   * says so instead (traced with no cost).
   */
  private packRead(pack: Pack, tool: string, again = false): void {
    if (again) {
      this.trace("brain_pack_read", { pack: pack.id, turn: this.turns, seconds: (Date.now() - this.startedAt) / 1000, chars: 0, tool, againInThisContext: true });
      return;
    }
    this.packsHere.add(pack.id);
    if (this.task && !(this.task.packsRead ?? []).some((p) => p.id === pack.id)) {
      this.task.packsRead = [...(this.task.packsRead ?? []), { id: pack.id, at: this.tasks.clockNow().toISOString() }];
      try {
        this.tasks.save();
      } catch (error) {
        this.trace("brain_task_error", { error: error instanceof Error ? error.message : String(error) });
      }
    }
    this.trace("brain_pack_read", { pack: pack.id, turn: this.turns, seconds: (Date.now() - this.startedAt) / 1000, chars: packText(pack).length, tool, againInThisContext: false });
  }

  /** The known places nearby, and, after a death, where the things lie and how long they last. */
  private placesLine(observation: Observation): string {
    const places = nearbyPlacesLine(this.memory, { position: observation.position, dimension: observation.dimension, ...(observation.stationLoads ? { loads: observation.stationLoads } : {}) });
    let death = "";
    try {
      death = this.deathWatch.line(observation);
    } catch {
      // nothing to say then
    }
    // 6h: a village the watcher saw, named once (villageLine.ts).
    let village = "";
    try {
      village = villageLine(this.memory.places, observation, this.villagesNamed);
    } catch {
      // nothing to say then
    }
    // The wood reserve while it is short (6c, the owner's rule: wood always carried).
    return [places, death, village, woodLine(observation)].filter(Boolean).join("\n");
  }

  /** The current observation, with the known places nearby. */
  private situation(): string {
    const observation = this.options.body.observe();
    return renderObservation(observation, this.placesLine(observation));
  }

  /** Events since the previous result that showed events; moves the cursor past them. */
  private takeEvents(): BodyEvent[] {
    const { body } = this.options;
    const events = body.eventsSince(this.eventCursor);
    this.eventCursor = body.eventCursor();
    // A death message can come a moment after the death: look again once the events are older.
    if (!events.some((e) => e.type === "death") || Date.now() - (events[events.length - 1]?.t ?? 0) > DEATH_MESSAGE_MS) this.tallyDeaths();
    return events;
  }
}

function parseArguments(text: string): { value?: unknown; error?: string } {
  if (text.trim() === "") return { value: {} };
  try {
    return { value: JSON.parse(text) as unknown };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
