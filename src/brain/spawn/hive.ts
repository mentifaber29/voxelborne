import { TaskAgent, type TaskAgentOptions } from "../agent";
import type { BrainBody } from "../brainBody";
import type { BrainUsage, TraceFn } from "../loop";
import { relativeTo } from "../memory/digest";
import type { MemoryStore, Place } from "../memory/store";
import type { StashResult, TakeBackResult } from "../../body/stash";
import { processBusy, processFull, watchProcessLoad } from "../../core/processLoad";
import { isOpen, type QueuedTask, type TaskQueue } from "../tasks/queue";
import { sameGoal, type TaskStore } from "../tasks/store";
import { combineHandlers, type ToolHandler } from "../toolHandler";
import type { LlmClient, LlmUsage } from "../llm/types";
import type { Vec3Like } from "../../core/worldState";
import { agentsAsked, agentsWished, askPlanner, saidAgents, checkPlan, fewerThanAsked, plannerMessage, plannerPrompt, type PlanPart, type PlanPool, type PlannerInput, type SplitPlan } from "./planner";
import { Addressees, type AddresseeAgent } from "../talk/addressee";
import type { RouteContext, TaskRoute, TaskRouting } from "../router";
import { SpawnRecords, type SpawnRecord } from "./records";
import type { SpawnSettings } from "./settings";
import { DEEPEST_TOOLS, spawnTools } from "./tools";

/** What the hive asks of a member's agent: a TaskAgent of this process, or its stand-in for one in a worker process (mp1). */
export interface MemberAgent {
  run(): Promise<unknown>;
  stop(reason?: string): void;
  usage(): BrainUsage;
  status(): { state: string; task: { id: string; goal: string } | null };
}

/** A member's saved tasks as the hive reads them: the plan steps of the task it works on. */
export type MemberTasks = Pick<TaskStore, "get">;

/** mp1: what the hive tells a worker process to make a sub-agent's agent there. */
export interface RemoteStart {
  /** What every sub-agent gets as its root does, as far as it is plain data (owners, limits, compaction, timings, chat). */
  base: Record<string, unknown>;
  cacheKey?: string;
  depth: number;
  maxDepth: number;
  /** Its spawned task in its queue. */
  taskId: string;
  /** w10: the task its part is a part of, for its router; absent when its root has no router. */
  partOf?: NonNullable<RouteContext["partOf"]>;
  /** chat1: its root says its plan and steps in public chat, so it does (the language is each process's own copy); null when not. */
  chat: { gapMs?: number } | null;
  /** Where its records go in this process (the hive's own reading of them included). */
  trace: TraceFn;
}

/**
 * mp1: a sub-agent whose body and brain are in a worker process (src/brain/spawn/workers.ts). Its
 * JoinedBody.body is then a mirror: where it is and what it carries as that process last told, its
 * deaths and what it heard as events, and interrupt, the give list, the stash and the take-back
 * passed on to it.
 */
export interface RemoteMember {
  /** Its agent, made in the other process when run() is called. */
  agent(start: RemoteStart): MemberAgent;
  tasks: MemberTasks;
  /** Its body was interrupted over there (a stop, an owner's line): its waits here end. */
  onInterrupted(listener: (reason: string) => void): void;
  /** It started or ended a program over there. */
  onProgram(listener: (at: number) => void): void;
}

/** A bot that joined the server for a sub-agent. */
export interface JoinedBody {
  body: BrainBody;
  /** Leaves the game; resolves once it is gone. */
  leave(): Promise<void>;
  /** Called once if the connection ends without leave() (kicked, lost). */
  onGone(listener: (reason: string) => void): void;
  /**
   * Its own tools beside the spawn tools, per task (w6: the build and package tools on its own bot,
   * as a root has them through TaskAgentOptions.taskTools); none without.
   */
  taskTools?: (task: QueuedTask, route?: TaskRoute | null) => ToolHandler | null;
  /** mp1: set when the bot joined from a worker process: its agent and its own tools are there. */
  remote?: RemoteMember;
}

/** Where a sub-agent joins when it joins beside its parent (HiveOptions.joinBesideParent). */
export interface JoinNear {
  position: Vec3Like;
  dimension: string;
}

/** What every sub-agent's TaskAgent gets as its root does: the model, owners, limits, deadline, compaction, timings. */
export type SpawnBase = Omit<TaskAgentOptions, "body" | "memory" | "tasks" | "queue" | "trace" | "team" | "idle" | "untilEmpty" | "taskTools" | "director">;

export interface HiveOptions {
  /** w12: the busy share of this process's thread over the last half minute, or null (default: measured, core/processLoad.ts). */
  busy?: () => number | null;
  /**
   * mp1: with worker processes (src/brain/spawn/workers.ts): why none of the team's processes has
   * room for another agent, or null. Given, it stands in for the one thread's own measure.
   */
  room?: () => string | null;
  /** mp1: the stores of a sub-agent in a worker process as this process reads them: its queue and the world's memory (its plans are the worker's). */
  remoteStores?(name: string, tasks: MemberTasks): { memory: MemoryStore; queue: TaskQueue };
  /** mp1: called once stop() has ended every sub-agent (the worker processes end then). */
  afterStop?(): Promise<void>;
  settings: SpawnSettings;
  /**
   * A new bot joins the server under this name: as a new player, at the world spawn with nothing
   * (the eval makes it so); with `near`, beside its parent there (joinBesideParent).
   */
  join(name: string, near?: JoinNear): Promise<JoinedBody>;
  /**
   * Sub-agents join beside their parent, still with nothing, instead of at the world spawn (w6,
   * BRAIN_JOIN=parent, the eval only: it puts them there by command). For tests whose site is far
   * from the world spawn, as a settlement's is.
   */
  joinBesideParent?: boolean;
  /**
   * 12d: the hand-over chest: a leaving sub-agent puts the rest it carries into a chest beside itself
   * (recorded as "<name> chest"), a new one prefers a free name with such a chest and takes its kit back
   * from it. On for `npm run agent` (cliHive). Off, the default and an eval run's (evalHive; the owner's
   * word: eval runs stay as they were): everything as before 12d, what a sub-agent carries leaves with it.
   */
  handOver?: boolean;
  /**
   * chat4: an owner's public line that names a sub-agent is for whom one ruling of the small model says
   * (src/brain/talk/addressee.ts), and so is the line after it. On for `npm run agent` (cliHive). Off, the
   * default and an eval run's: a line is for whoever is named in it or hears every line, as before chat4.
   */
  rulings?: boolean;
  /** A sub-agent's stores: the world's shared memory (saying it wrote), its own plans, journal and queue. */
  stores(name: string): { memory: MemoryStore; tasks: TaskStore; queue: TaskQueue };
  /** A sub-agent's trace (the CLI: a file of its own; the eval: the run's, with its name). */
  traceFor(name: string): TraceFn;
  /**
   * What sub-agents get as their roots do; default the first root's own options (its model, owners,
   * limits, deadline, compaction, timings), so a limit given to the root holds for them too.
   */
  base?: SpawnBase;
  /** Where spawns are recorded (spawn.json); default in memory. */
  records?: SpawnRecords;
  /** A line for the console. */
  say?(who: string, line: string): void;
  /** How long close_agent waits for a sub-agent to end before it makes it leave. Default 15 s. */
  closeWaitMs?: number;
  /** How often sub-agents' deaths are looked for. Default 500 ms. */
  pollMs?: number;
  /** The planning step's model (BRAIN_PLANNER_MODEL); default the first root's own model. */
  planner?: LlmClient;
  /** Where a new player joins (the world spawn), when the harness or the CLI knows it. */
  worldSpawn?: () => Vec3Like | null;
  /** A sub-agent this long on one plan step, with most programs failed, is shown as stuck. Default 10 min. */
  stuckMinutes?: number;
  /**
   * A parent that has run no program this long while it waits for working sub-agents has the wait
   * held back once, with the open parts (and again after as long). Default 3 min (5h3).
   */
  idleHoldMinutes?: number;
}

/** A plan_split this task context asked for, and what became of its parts. */
interface StoredPlan {
  plan: SplitPlan;
  ctx: Context;
  parts: Array<{ part: PlanPart; child: string | null }>;
  replans: number;
}

/** plan_split calls one task may make (the planner runs seldom: it is the larger model). */
const MAX_PLAN_ASKS = 2;
/** Re-plans by code after a part failed, per task. */
const MAX_REPLANS = 2;
/** An owner's "use N agents" in chat counts this long. */
const ASKED_WITHIN_MS = 10 * 60_000;
/** sub4: the most of an owner's lines the router's model is asked about at once. */
const ASKED_LINES = 6;

type NoteKind = "message" | "report" | "death" | "left" | "plan";

/** Something for an agent's task context: from its parent or one of its sub-agents, or by code. */
interface Note {
  to: string;
  taskId: string;
  from: string;
  kind: NoteKind;
  text: string;
  at: number;
  read: boolean;
}

interface Waiter {
  taskId: string;
  names: string[] | null;
  done(why: string): void;
}

/** An agent of this process: a root (an agent the CLI or the harness made) or a sub-agent. */
interface Member {
  name: string;
  depth: number;
  /** The root's name: sub-agents are named after it. */
  root: string;
  /** For a sub-agent: who spawned it, for which task of its, and that task's goal. */
  parent: { name: string; taskId: string; goal: string } | null;
  agent: MemberAgent | null;
  /** The body the agent uses (its interrupt also ends a wait). */
  body: BrainBody | null;
  /** Its own task tools beside the spawn tools (w6: building), from TaskAgentOptions.taskTools or JoinedBody.taskTools. */
  ownTools: ((task: QueuedTask, route?: TaskRoute | null) => ToolHandler | null) | null;
  tasks: MemberTasks | null;
  queue: TaskQueue | null;
  /** The world's memory as this agent writes it (its places go to the planner). */
  memory: MemoryStore | null;
  /** Players who may give this agent tasks: an owner's "use N agents" in chat counts. */
  owners: string[];
  /** own1: no owner is named: every player is one (TaskAgentOptions.everyone). */
  everyone: boolean;
  joined: JoinedBody | null;
  /** Who the body may hand items to besides its family: owners (and teammates for a root). */
  giveBase: string[];
  /** A sub-agent's task from its parent. */
  task: { id: string; goal: string; plan: string | null } | null;
  state: "joining" | "working" | "ended";
  startedAt: number;
  trace: TraceFn;
  /** The report written when its task ended (or how it went). */
  endText: string | null;
  endOutcome: string | null;
  reported: boolean;
  closing: string | null;
  gone: string | null;
  deaths: number;
  cursor: number;
  run: Promise<void> | null;
  waiters: Set<Waiter>;
  /** When it last started or ended a program (5h3: a parent idle in wait_agents is told to work). */
  programAt: number;
  /** As a sub-agent: how often its parent's waits showed it stuck in a row, the first and latest time, waits refused since. */
  stuck: { notices: number; first: number; at: number; refused: number } | null;
  /** 12d: its leaving, once begun (the stash, then out of the game): a second leave waits for the same. */
  leaving: Promise<void> | null;
  /** 12d: its gear by code (the stash when leaving, the take-back when joining), to cut when the process stops. */
  gearWork: AbortController | null;
  /** 12d: what became of what it carried when it left, for the hand-back ("" when nothing was tried). */
  stashText: string | null;
  /** 12d: what it took back from its chest when it joined, for its own context. */
  tookBack: string | null;
  /** 12d: the report (or the "left" note) for its parent, delivered once it has put its things away and left. */
  pending: { kind: NoteKind; text: string; replan: boolean } | null;
}

/** One task context's view: whose, which task, its parent for this task (a sub-agent's spawned task) and what it held back. */
interface Context {
  member: Member;
  taskId: string;
  goal: string;
  /** Who gave the task (the queue's addedBy). */
  givenBy: string;
  parent: Member["parent"];
  finishHeld: boolean;
  /** When a wait of this task was last held back for idling (5h3). */
  idleHeldAt: number | null;
  /** The agent's own tools in this context (w6: building), for the planning step's hint. */
  own: ToolHandler | null;
  /** w10: what the router gave the task (its tool groups, the agents its owner asks for); null without a router. */
  route: TaskRoute | null;
  /** sub3: the owner's own words in chat that the task was made of (the queue's `said`); null for any other task. */
  said: string | null;
  /**
   * sub4: the number of agents the router's model read out of the owner's lines in chat up to `upTo`
   * (a heard line's time); null agents: those lines name none. Null: not read (no router, no line).
   */
  askedRead: { upTo: number; agents: number | null } | null;
  /**
   * rt4: up to which heard line the router's model could not be asked about the owner's lines (its call failed): the
   * pattern reads those, as the net. 0: none. Where a model reads the lines, the pattern reads no other.
   */
  askedNet: number;
}

const NO_USAGE: BrainUsage = { llmCalls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
const addUsage = (a: BrainUsage, b: BrainUsage): BrainUsage => ({
  llmCalls: a.llmCalls + b.llmCalls,
  inputTokens: a.inputTokens + b.inputTokens,
  cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens,
  outputTokens: a.outputTokens + b.outputTokens
});
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
/**
 * At work on its task: in the game, its task not ended, not closing or gone. 12d: one whose report is
 * held back while it puts its things into a chest counts as at work until the report is out.
 */
const working = (m: { state: string; reported: boolean; closing: string | null; gone: string | null; pending?: unknown }): boolean =>
  m.state !== "ended" && (!m.reported || Boolean(m.pending)) && !m.closing && !m.gone;
/** Read again after an await: the state changes meanwhile. */
const gone = (m: { state: string }): boolean => m.state === "ended";
const DEFAULT_WAIT_S = 120;
/** The stuck notice for the same sub-agent from which its parent must act (5h3: 13 notices in p2's run, answered by messages and waits). */
const STUCK_ACT_NOTICES = 2;
/** Waits refused for a sub-agent stuck that often before one is let through (so a parent that cannot act is not kept in a loop). */
const STUCK_REFUSALS = 2;
const MIN_WAIT_S = 5;
const MAX_WAIT_S = 600;

function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

function carryingText(inventory: Record<string, number>): string {
  const items = Object.entries(inventory).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n, c]) => `${n} ${c}`);
  return items.length > 0 ? items.join(", ") : "nothing";
}

/** A plan's part as the plan its sub-agent gets: the steps, what it needs, what it hands over. */
function partPlanText(part: PlanPart): string {
  return [part.steps, part.needs ? `You need: ${part.needs}.` : null, part.handsOver ? `When done: ${part.handsOver}.` : null, `Expected: about ${part.expectedMinutes} min.`].filter(Boolean).join(" ");
}

/**
 * The client counting its calls for another in the owner's ledger (w9), when it can (the control's
 * budgeted client has `as`); any other client as it is. Duck-typed: the brain does not import the control.
 */
export function countedAs(client: LlmClient, kind: "agent" | "planning", who: string): LlmClient {
  const as = (client as { as?: (source: { kind: string; who: string }) => LlmClient }).as;
  return typeof as === "function" ? as.call(client, { kind, who }) : client;
}

/**
 * mp1: what of a root's options crosses to a worker process: the plain data (owners, limits,
 * compaction, timings, chat). The model client, the router and every function stay; the worker has
 * its own.
 */
export function plainData(base: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(base)) {
    if (key === "llm" || key === "voiceLlm" || key === "router" || key === "knownAgents" || key === "chat" || value === undefined || typeof value === "function") continue;
    try {
      out[key] = JSON.parse(JSON.stringify(value)) as unknown;
    } catch {
      // not data: the worker's own default
    }
  }
  return out;
}

/** ct35: how long a leaving sub-agent may take its helper blocks down. */
const TIDY_BEFORE_LEAVING_MS = 45_000;
/** 12d: how long a leaving sub-agent's stash may take (take armour off, craft a chest, place it, fill it; no walk). */
export const STASH_MS = 90_000;
/** 12d: the stash's (and the take-back's) cap once the process stops (the owner's Ctrl-C, docker stop). */
export const STOP_STASH_MS = 20_000;
/** 12d: how far a sub-agent that joined goes to its own chest (BRAIN_JOIN=parent may put it farther from it: then not). */
export const CHEST_REACH = 32;
/** 12d: how long the take-back on joining may take. */
export const TAKE_BACK_MS = 60_000;

/** 12d: the name of a sub-agent's hand-over chest in the world's places (n = 0 the first, 1 the second of a double). */
export function stashPlaceName(name: string, n: number): string {
  return n === 0 ? `${name} chest` : `${name} chest ${n + 1}`;
}

/**
 * 12d: whether a leaving sub-agent puts what it carries into a chest beside itself, and within how
 * long: not when it is gone (a death or a lost connection hands nothing over) or its body cannot;
 * capped short when the process stops.
 */
export function stashPlan(m: { gone: string | null; canStash: boolean }, stopping: boolean): { timeoutMs: number } | null {
  if (m.gone || !m.canStash) return null;
  return { timeoutMs: stopping ? STOP_STASH_MS : STASH_MS };
}

/** 12d: a sub-agent's own hand-over chests in the places, within `reach` blocks of where it stands, in its dimension. */
export function ownChests(places: readonly Place[], name: string, here: { position: Vec3Like; dimension: string } | null, reach = CHEST_REACH): Vec3Like[] {
  if (!here) return [];
  const mine = new Set([0, 1].map((n) => stashPlaceName(name, n).toLowerCase()));
  return places
    .filter((p) => mine.has(p.name.toLowerCase()) && p.dimension === here.dimension && Math.hypot(p.position.x - here.position.x, p.position.y - here.position.y, p.position.z - here.position.z) <= reach)
    .map((p) => p.position);
}

const cell = (p: Vec3Like): string => `(${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)})`;

/** 12d: what became of what a leaving sub-agent carried, for its hand-back: in a chest beside it, nothing, or why not. */
export function stashText(result: StashResult | null, error: string | null = null): string {
  if (!result) return error ? ` It could not put what it carries into a chest (${error}); that stays with it.` : "";
  const hasLeft = Object.keys(result.left).length > 0;
  if (result.chests.length === 0) return hasLeft ? ` It could not put what it carries into a chest (${result.why ?? "no room"}): ${carryingText(result.left)} stays with it.` : " It carried nothing more.";
  const items: Record<string, number> = {};
  for (const c of result.chests) for (const [n, k] of Object.entries(c.items)) items[n] = (items[n] ?? 0) + k;
  const where = result.chests.map((c) => cell(c.position)).join(" and ");
  const left = hasLeft ? ` Not in it (${result.why ?? "no room"}): ${carryingText(result.left)}; that stays with it.` : "";
  return ` It put what it still carried into ${result.chests.length === 1 ? "a chest" : "two chests"} beside it at ${where} in ${result.dimension} (${carryingText(items)}), to take back when it joins again.${left}`;
}

/** 12d: what a sub-agent took back from its chest when it joined, for its context; null when nothing. */
export function takeBackText(result: TakeBackResult): string | null {
  if (Object.keys(result.took).length === 0) return null;
  const from = result.chests.map(cell).join(" and ");
  return `You took your things back from your chest at ${from}: ${carryingText(result.took)}${result.wore.length > 0 ? `; you wear ${result.wore.join(", ")}` : ""}. The rest stays in it.`;
}

/**
 * The n-th name a root's sub-agents are tried under (n from 1): the owner's names in their order
 * (BRAIN_AGENT_NAMES, without the names roots have), then `<root>_s1`, `_s2`, ... as before.
 */
export function nthSubAgentName(root: string, given: readonly string[], n: number): string {
  return n <= given.length ? given[n - 1]! : subAgentName(root, n - given.length);
}

/** A chat line as one line, as it is compared and shown to the router. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** The owner's own lines a task was made of (sub3), each as one line. */
function madeOf(said: string | null | undefined): Set<string> {
  return new Set((said ?? "").split("\n").map(oneLine));
}

/** A router for a sub-agent: every task it routes is told the task its parent does (w10). */
export function partRouter(router: TaskRouting, partOf: NonNullable<RouteContext["partOf"]>): TaskRouting {
  return {
    route: async (task, context) => {
      const route = await router.route(task, { ...context, partOf: context?.partOf ?? partOf });
      // The number of agents is the whole task's, asked of its root: a part has one only when its own words
      // name one. The router read "use 10 agents" out of the larger task for every part (the run of
      // 2026-11-29), and each sub-agent was then told that its owner asks ten agents of it; from then until rt4
      // the pattern read the part's words in place of the model's answer. rt4 (docs/phases/rt4.md): the model is
      // told that rule and is held to it by the series' parts of tasks that name a number, so its answer for the
      // part counts; a route of the rules has the pattern's number already (routeByRules).
      return { ...route, partOf: [...(partOf.groups ?? [])] };
    },
    // rt2: a part's plan steps are marked with the task it is a part of told too.
    ...(router.step ? { step: (ask) => router.step!({ ...ask, partOf: ask.partOf ?? partOf.goal }) } : {}),
    // rt5: a held give-up is judged for a part as for any task.
    ...(router.giveUp ? { giveUp: (ask) => router.giveUp!(ask) } : {})
  };
}

/** The name of the n-th sub-agent of a root: its name and `_s<n>`, at most 16 characters (a player name). */
export function subAgentName(root: string, n: number): string {
  const suffix = `_s${n}`;
  return `${root.slice(0, 16 - suffix.length)}${suffix}`;
}

/**
 * The agents of one process with phase 5h's sub-agents: the roots (made by the CLI or the harness
 * through `root`) and the sub-agents they and theirs spawn. It runs each sub-agent as a TaskAgent in
 * this process, keeps the limits, carries messages and reports between parent and sub-agent (a
 * mailbox, not the game's chat), lets a context wait for them without polling, closes sub-agents
 * (by the parent, or when the parent's task ends), and tells a parent of a sub-agent's death. Made
 * only with the mode on: without it nothing of this exists.
 */
export class Hive {
  /** Every agent of the process so far, in the order they came; a name can come again after its holder left. */
  private readonly members: Member[] = [];
  private readonly notes: Note[] = [];
  private readonly spawns = new Map<string, number>();
  private readonly records: SpawnRecords;
  private deathTimer: NodeJS.Timeout | null = null;
  private stopping = false;
  private stopReason = "";
  private base: SpawnBase | null;
  /** The planning step's plans, by agent and task. */
  private readonly plans = new Map<string, StoredPlan>();
  private readonly planAsks = new Map<string, number>();
  private readonly plannerUsed: BrainUsage = { llmCalls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
  /** Per sub-agent: what it carried (items in all) every minute, and how much that grew over the last ten. */
  private readonly carried = new Map<string, number[]>();
  private readonly carriedGrowth = new Map<string, number>();
  private lastCarriedAt = 0;
  private plannerCalls = 0;
  /** mp1: the task contexts of members in worker processes, and their own tools' split hints. */
  private readonly remoteHandlers = new Map<string, ToolHandler>();
  private readonly remoteHints = new Map<string, string | null>();
  /**
   * chat4: for whom an owner's line is that names a sub-agent: one ruling for the team, by the small
   * model the chat's voice uses (the working model without one). Every agent of this process reads
   * it here; an agent in a worker process asks over the channel (workers.ts).
   */
  readonly addressees = new Addressees({
    llm: () => (this.base?.voiceLlm ?? this.base?.llm ?? null) as LlmClient | null,
    agents: () => this.addresseeAgents(),
    trace: (type, data) => this.members.find((m) => m.depth === 0 && m.state !== "ended")?.trace(type, data)
  });

  constructor(private readonly options: HiveOptions) {
    this.records = options.records ?? SpawnRecords.inMemory();
    this.base = options.base ?? null;
    if (!options.busy) watchProcessLoad();
  }

  /** mp1: the agents in the game or joining, sub-agents in worker processes among them. */
  agentsInGame(): number {
    return this.alive().length;
  }

  /**
   * mp1: the spawn tools' side of one task context of a member whose agent runs in a worker process:
   * what handlerFor gives a TaskAgent of this process, kept here per task so that what it held back
   * once stays held back. `fresh`: that agent opened the task's context anew. Null when no such
   * member is in the game.
   */
  remoteContext(name: string, entry: QueuedTask, route: TaskRoute | null, fresh = false): ToolHandler | null {
    const member = this.members.find((m) => same(m.name, name) && m.state !== "ended" && m.joined?.remote);
    if (!member) return null;
    const key = `${member.name.toLowerCase()}\n${entry.id}`;
    let handler = fresh ? undefined : this.remoteHandlers.get(key);
    if (!handler) {
      handler = this.handlerFor(member, entry, route);
      this.remoteHandlers.set(key, handler);
    }
    return handler;
  }

  /** mp1: the owners' latest words, by which the chat lines' language is chosen (chat1): a worker process keeps its own copy. chat6: the lines of them, a line break between two. */
  chatWords(): string | null {
    const lines = this.base?.chat?.language.lines() ?? [];
    return lines.length > 0 ? lines.join("\n") : null;
  }

  /**
   * own1: every agent this hive knows by name (its members, and the ones its roots were told run
   * elsewhere). With no owner named every player is one, and an agent must never be: a sub-agent
   * tells them apart by this list, in this process and in a worker (told as `agents`).
   */
  agentNames(): string[] {
    return [...new Set([...(this.base?.knownAgents?.() ?? []), ...this.members.map((m) => m.name)])];
  }

  /** chat4: the agents in the game now as a ruling names them: who leads, whose sub-agent each is, and what each works on. */
  addresseeAgents(): AddresseeAgent[] {
    return this.alive().map((m) => ({ name: m.name, parent: m.parent?.name ?? null, doing: m.task?.goal ?? m.agent?.status().task?.goal ?? null }));
  }

  /** mp1: what that agent's own tools mean for a split (the planning step's hint), told with its plan_split. */
  remoteHint(name: string, taskId: string, hint: string | null): void {
    this.remoteHints.set(`${name.toLowerCase()}\n${taskId}`, hint);
  }

  /**
   * w12 (the village run of 2026-11-30): whether this process has room for another agent. All its
   * agents share one thread; ten of them filled it, and every one moved in jerks. BRAIN_MAX_AGENTS
   * is the owner's limit; this is the machine's, measured: a thread busy 80 % of the last half
   * minute takes no further agent, on whatever machine and with however many agents that comes.
   */
  private noRoom(): string | null {
    if (this.options.room) return this.options.room();
    const busy = (this.options.busy ?? processBusy)();
    if (!processFull(busy)) return null;
    return `${Math.round((busy ?? 0) * 100)} % of the last half minute`;
  }

  get settings(): SpawnSettings {
    return this.options.settings;
  }

  /** 12d: the hand-over chest (HiveOptions.handOver): on for `npm run agent`; off for an eval run and by default. */
  get handOver(): boolean {
    return this.options.handOver === true;
  }

  /**
   * A root agent (one the CLI or the harness starts): its TaskAgent with the spawn tools in every
   * task context, its body's interrupts ending its waits, and its trace watched for its tasks' ends.
   */
  root(options: TaskAgentOptions): TaskAgent {
    const name = options.body.username?.() ?? "agent";
    const trace = options.trace ?? (() => undefined);
    if (!this.base) {
      // ag2: the agents beside on the server are the root's teammates, not its sub-agents'.
      const { body: _b, memory: _m, tasks: _t, queue: _q, trace: _tr, team: _te, serverMates: _sm, idle: _i, untilEmpty: _u, taskTools: _tt, director: _d, ...base } = options;
      this.base = base;
    }
    const member = this.newMember(name, 0, name, null, trace);
    member.giveBase = [...(options.owners ?? []), ...(options.team?.mates ?? []).filter((m) => !same(m, name))];
    member.everyone = options.everyone === true;
    member.body = this.watched(member, options.body);
    member.ownTools = options.taskTools ?? null;
    member.tasks = options.tasks;
    member.queue = options.queue;
    member.memory = options.memory;
    member.owners = [...(options.owners ?? [])];
    member.state = "working";
    // 12c: the hive's own bots (roots and sub-agents) are no real players for BRAIN_LISTEN=auto.
    const knownAgents = (): string[] => [...(options.knownAgents?.() ?? []), ...this.members.map((m) => m.name)];
    const agent = new TaskAgent({ ...options, knownAgents, ...(this.options.rulings ? { addressees: this.addressees } : {}), body: member.body, trace: this.traced(member), taskTools: (entry, route) => this.handlerFor(member, entry, route) });
    member.agent = agent;
    this.members.push(member);
    return agent;
  }

  /** Model use of every sub-agent so far, the ended ones included, and the planning step's (the roots count their own). */
  usage(): BrainUsage {
    return addUsage(this.members.filter((m) => m.depth > 0 && m.agent).reduce((sum, m) => addUsage(sum, m.agent?.usage() ?? NO_USAGE), NO_USAGE), this.plannerUsed);
  }

  /** The planning step's model use alone: its calls (planner requests) and tokens. */
  plannerUsage(): BrainUsage & { plans: number } {
    return { ...this.plannerUsed, plans: this.plannerCalls };
  }

  /** Every sub-agent so far: name, depth, parent, goal, state, how it ended. */
  subAgents(): Array<{ name: string; depth: number; parent: string; goal: string; state: string; outcome: string | null; usage: BrainUsage }> {
    return this.members
      .filter((m) => m.depth > 0)
      .map((m) => ({ name: m.name, depth: m.depth, parent: m.parent?.name ?? "", goal: m.task?.goal ?? "", state: m.state, outcome: m.endOutcome, usage: m.agent?.usage() ?? NO_USAGE }));
  }

  /** Stops every sub-agent (as Ctrl-C stops an agent: its task stays running in its queue) and waits until each has left. */
  async stop(reason = "the process ends"): Promise<void> {
    this.stopping = true;
    this.stopReason = reason;
    if (this.deathTimer) clearInterval(this.deathTimer);
    this.deathTimer = null;
    for (const m of this.members) for (const w of [...m.waiters]) w.done(reason);
    const children = this.members.filter((m) => m.depth > 0 && m.state !== "ended");
    for (const c of children) c.agent?.stop(reason);
    // 12d: a stash or take-back under way is cut at the short cap (one not begun gets that cap itself: stashPlan).
    for (const c of children) {
      const work = c.gearWork;
      if (work) setTimeout(() => work.abort(`the process stops: ${reason}`), STOP_STASH_MS).unref?.();
    }
    await Promise.all(children.map((c) => Promise.race([c.run ?? Promise.resolve(), sleep(this.options.closeWaitMs ?? 15_000)])));
    for (const c of children.filter((x) => !gone(x))) await this.leave(c, `stopped: ${reason}`);
    await this.options.afterStop?.();
  }

  // ---- the tools ----

  /** The tools for one task context of an agent. */
  private handlerFor(member: Member, entry: QueuedTask, route: TaskRoute | null = null): ToolHandler {
    // A sub-agent's own task has its parent; a task an owner gave it besides has none.
    const parent = member.task && member.task.id === entry.id ? member.parent : null;
    const ctx: Context = { member, taskId: entry.id, goal: entry.goal, givenBy: entry.addedBy, parent, finishHeld: false, idleHeldAt: null, own: null, route, said: entry.said ?? null, askedRead: null, askedNet: 0 };
    const canSpawn = member.depth < this.settings.maxDepth;
    const spawning: ToolHandler = {
      tools: canSpawn ? spawnTools(this.handOver) : parent ? DEEPEST_TOOLS : [],
      execute: (name, args) => this.execute(ctx, name, args),
      pending: () => this.pendingText(ctx),
      context: () => this.contextText(ctx),
      holdFinish: () => this.holdFinish(ctx),
      // rt4: before a context names the owner's number, the router's model reads what the owner wrote in chat
      // since (one short call, only when there is a line it has not read). Without a router the handler has no
      // prepare and its loop awaits nothing, as before (mp1).
      ...(this.base?.router
        ? {
            prepare: async (what: "turn" | "context" | "finish"): Promise<void> => {
              if (what === "context") await this.readAsked(ctx);
            }
          }
        : {})
    };
    // Its own tools (building) first: their finish holds (a build still running) come before the hive's.
    const own = member.ownTools?.(entry, route) ?? null;
    ctx.own = own;
    return combineHandlers(own, spawning) ?? spawning;
  }

  /** What the agent's own tools mean for a split (w6), for the planning step; null when nothing. */
  private toolsHint(ctx: Context): string | null {
    try {
      return ctx.own?.splitHint?.() ?? null;
    } catch {
      return null;
    }
  }

  /** Where the parent stands, for a sub-agent that joins beside it; null where it cannot be read. */
  private nearOf(parent: Member): JoinNear | null {
    try {
      const s = parent.body?.snapshot();
      return s ? { position: { x: s.position.x, y: s.position.y, z: s.position.z }, dimension: s.dimension } : null;
    } catch {
      return null;
    }
  }

  private async execute(ctx: Context, name: string, args: unknown): Promise<string> {
    const a = (args ?? {}) as Record<string, unknown>;
    let out: string;
    try {
      if (name === "plan_split") out = await this.planSplit(ctx, a.reason, a.expected_minutes);
      else if (name === "message_agent") out = this.message(ctx, a.agent, a.text, a.now === true);
      else if (name === "wait_agents") out = await this.wait(ctx, a.agents, a.timeout_seconds);
      else if (name === "close_agent") out = await this.closeTool(ctx, a.agent, a.reason);
      else if (name === "list_agents") out = this.list(ctx);
      else out = `error: no tool "${name}" for sub-agents`;
    } catch (error) {
      out = `error: ${name} failed: ${error instanceof Error ? error.message : String(error)}`;
    }
    return out;
  }

  /** Starts one sub-agent for a part (a plan's). Returns what to tell the parent; `child` is its name when it joined. */
  private async spawn(ctx: Context, goalArg: unknown, planArg: unknown, shared = false): Promise<string> {
    const { settings } = this;
    const parent = ctx.member;
    if (typeof goalArg !== "string" || goalArg.trim().length < 3) return "error: goal is needed: its task in one sentence, what it delivers and where.";
    const goal = goalArg.trim();
    const plan = typeof planArg === "string" && planArg.trim() ? planArg.trim() : null;
    if (this.stopping) return "error: the process is stopping; no agent joins now.";
    if (parent.depth + 1 > settings.maxDepth) return `error: you are at depth ${parent.depth}, and sub-agents go down to depth ${settings.maxDepth} only (BRAIN_MAX_DEPTH): do this part yourself.`;
    const alive = this.alive();
    if (alive.length >= settings.maxAgents) {
      return `error: ${alive.length} agents are in the game (${alive.map((m) => m.name).join(", ")}), and at most ${settings.maxAgents} may be at once (BRAIN_MAX_AGENTS): wait for one to end, close one of yours, or do this part yourself.`;
    }
    const full = this.noRoom();
    if (full) {
      this.say(parent.name, this.options.room ? `no room for another agent: ${full}, with ${alive.length} agents in the game` : `no room for another agent: the agents' process was busy ${full} with ${alive.length} agents in the game`);
      // mp1: with worker processes the reason is the processes' own (every one measured full).
      if (this.options.room) return `error: this machine has no room for another agent now: of the ${alive.length} agents in the game, ${full}; one more would slow them. Wait for one to end, close one of yours, or do this part yourself.`;
      return `error: this machine has no room for another agent now: the ${alive.length} agents in the game share one process, and it was busy ${full}; one more would slow every one of them. Wait for one to end, close one of yours, or do this part yourself.`;
    }
    const key = `${parent.name.toLowerCase()}\n${ctx.taskId}`;
    const used = this.spawns.get(key) ?? 0;
    if (used >= settings.maxSpawnsPerTask) return `error: this task has spawned ${used} sub-agents, the most one task may (BRAIN_MAX_SPAWNS_PER_TASK): do the rest yourself.`;
    // One sub-agent per part: a second start for a goal that is at work is the same part asked for twice.
    // Not so for the parts of one plan with the same words (`shared`): nine builders on the planner's one
    // queue of packages are nine parts. Before w11 the second to the ninth were refused here and fell
    // back to the parent, and a village asked of ten agents was built by two (the run of 2026-11-29).
    const mine = shared ? undefined : this.childrenOf(ctx).find((c) => working(c) && c.task && sameGoal(c.task.goal, goal));
    if (mine) return `error: ${mine.name} works on that already ("${mine.task?.goal}"); message it, or wait for it.`;
    const name = this.pickName(ctx, goal);
    this.spawns.set(key, used + 1);
    const child = this.newMember(name, parent.depth + 1, parent.root, { name: parent.name, taskId: ctx.taskId, goal: ctx.goal }, this.options.traceFor(name));
    child.task = { id: "", goal, plan };
    this.members.push(child);
    parent.trace("spawn_start", { name, depth: child.depth, goal, plan, taskId: ctx.taskId });
    this.say(parent.name, `spawning ${name} (depth ${child.depth}): ${goal}`);
    let joined: JoinedBody;
    try {
      const near = this.options.joinBesideParent ? this.nearOf(parent) : null;
      joined = near ? await this.options.join(name, near) : await this.options.join(name);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      child.state = "ended";
      child.endOutcome = `could not join: ${message}`;
      parent.trace("spawn_join_failed", { name, error: message, taskId: ctx.taskId });
      this.say(parent.name, `${name} could not join: ${message}`);
      return `error: ${name} could not join the game: ${message}. Nothing was started; this counts as a spawn of this task.`;
    }
    child.joined = joined;
    if (this.stopping || child.closing) {
      await this.leave(child, this.stopping ? "the process is stopping" : (child.closing ?? "closed"));
      return `error: ${name} joined but leaves again: ${this.stopping ? "the process is stopping" : `closed (${child.closing})`}.`;
    }
    // mp1: a sub-agent in a worker process has its plans there; its queue and the world's memory are files both read.
    const remote = joined.remote ?? null;
    const own = remote ? null : this.options.stores(name);
    let stores: { memory: MemoryStore; tasks: MemberTasks; queue: TaskQueue };
    try {
      if (own) stores = own;
      else {
        if (!remote || !this.options.remoteStores) throw new Error("no stores for a sub-agent in a worker process");
        stores = { ...this.options.remoteStores(name, remote.tasks), tasks: remote.tasks };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.leave(child, `its stores could not be opened: ${message}`);
      return `error: ${name}'s stores could not be opened (${message}); it left again. Try again in a moment.`;
    }
    child.tasks = stores.tasks;
    child.queue = stores.queue;
    child.memory = stores.memory;
    let queued: { task: QueuedTask; added: boolean };
    try {
      // Its queue holds only this: old open tasks of another goal (an earlier spawn under this name) are
      // cancelled; the same goal open from before (the process stopped) goes on from its plan.
      for (const old of stores.queue.list().filter((t) => isOpen(t) && !sameGoal(t.goal, goal))) stores.queue.cancel(old.id, `${parent.name} (a new spawn)`);
      queued = stores.queue.add({ goal, by: parent.name });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.leave(child, `its queue could not be written: ${message}`);
      return `error: ${name}'s queue could not be written (${message}); it left again. Try again in a moment.`;
    }
    const { task, added } = queued;
    child.task.id = task.id;
    child.body = this.watched(child, joined.body);
    child.cursor = child.body.eventCursor();
    if (!this.base) throw new Error("no root agent yet: a sub-agent needs one's options");
    const { cacheKey, ...base } = this.base;
    // w10: a part is routed with the task it is a part of: "build the fish market's package" is
    // read as a piece of the village its parent builds, "bring 64 cobblestone" as carrying.
    const partOf: NonNullable<RouteContext["partOf"]> = { goal: ctx.goal, ...(ctx.route ? { groups: ctx.route.groups } : {}) };
    let agent: MemberAgent;
    if (remote) {
      // mp1: its agent is made in its worker process, from what of the root's options is plain data
      // (its model client, router and tools are that process's own). Its own tools are there too:
      // here only what they mean for a split, as that process told it last.
      const hintKey = (taskId: string): string => `${name.toLowerCase()}\n${taskId}`;
      child.ownTools = (entry) => ({ tools: [], execute: async () => "error: this tool is the agent's own process's", pending: () => null, splitHint: () => this.remoteHints.get(hintKey(entry.id)) ?? null });
      remote.onInterrupted((reason) => {
        for (const w of [...child.waiters]) w.done(reason);
      });
      remote.onProgram((at) => {
        child.programAt = at;
      });
      agent = remote.agent({ base: plainData(base), ...(cacheKey ? { cacheKey: `${cacheKey}-${name}` } : {}), depth: child.depth, maxDepth: settings.maxDepth, taskId: task.id, ...(base.router ? { partOf } : {}), chat: base.chat ? { ...(base.chat.gapMs !== undefined ? { gapMs: base.chat.gapMs } : {}) } : null, trace: this.traced(child) });
    } else {
      if (!own) throw new Error("no stores for the sub-agent");
      child.ownTools = joined.taskTools ?? null;
      agent = new TaskAgent({
        ...base,
        llm: countedAs(base.llm, "agent", name),
        body: child.body,
        ...own,
        trace: this.traced(child),
        untilEmpty: true,
        ...(cacheKey ? { cacheKey: `${cacheKey}-${name}` } : {}),
        // 12c: a sub-agent hears an owner only when addressed; its root hears the owner's other lines.
        listen: "addressed",
        // own1: its parent and the other agents are no players to it (and so no owners when every player is one).
        knownAgents: () => this.agentNames(),
        // chat4: an owner's line with its name in it is its own only when the team's ruling says so.
        ...(this.options.rulings ? { addressees: this.addressees } : {}),
        taskTools: (entry, route) => this.handlerFor(child, entry, route),
        ...(base.router ? { router: partRouter(base.router, partOf) } : {})
      });
    }
    child.agent = agent;
    child.giveBase = [...(this.base.owners ?? [])];
    child.owners = [...(this.base.owners ?? [])];
    child.everyone = this.base.everyone === true;
    child.state = "working";
    // Parent and sub-agent may hand each other items (mc.give), as owners and teammates.
    this.refreshGive(child);
    this.refreshGive(parent);
    joined.onGone((reason) => this.gone(child, reason));
    // 12d: back beside its own chest (the same name again), it takes its kit back first; with the
    // hand-over only (an eval run starts its agent at once, as before).
    const started: Promise<unknown> = this.handOver ? this.takeBackGear(child).then(() => (this.stopping ? undefined : agent.run())) : agent.run();
    child.run = started.then(
      () => this.ended(child, null),
      (error: unknown) => this.ended(child, error)
    );
    this.safely(parent, "spawn records", () => this.records.add({ name, parent: parent.name, parentTask: ctx.taskId, goal, depth: child.depth, taskId: task.id, startedAt: new Date(child.startedAt).toISOString() }));
    this.startDeathWatch();
    const at = this.whereText(child, parent);
    parent.trace("spawn_joined", { name, depth: child.depth, goal, taskId: ctx.taskId, childTask: task.id, resumed: !added, at });
    this.say(parent.name, `${name} joined ${at}`);
    return `Spawned ${name} (depth ${child.depth}) for: ${goal}${added ? "" : ` It goes on from its plan of before (the task was still open in its queue).`} It joined ${at}. It works by itself now and reports to you when it ends; its messages and the report reach you before your next turn (or with wait_agents). Go on with your own part.`;
  }


  // ---- the planning step ----

  /** plan_split: the planner decides one agent or a split; code holds it to the rules and the pool and starts the sub-agents. */
  private async planSplit(ctx: Context, reasonArg: unknown, minutesArg: unknown): Promise<string> {
    const key = this.key(ctx);
    const asks = this.planAsks.get(key) ?? 0;
    if (asks >= MAX_PLAN_ASKS) return `error: this task asked the planning step ${asks} times already; go on with the plan you have.`;
    // Again while sub-agents work only when the owner asked for more agents than work now (w6: the
    // first ask, before the settlement was planned, started one builder of the three asked for).
    const busy = this.childrenOf(ctx).filter(working);
    // sub4: the owner's lines in chat since, read by the router's model before the number is asked for.
    await this.readAsked(ctx);
    const asked = this.askedAgents(ctx);
    if (busy.length > 0 && !(asked !== null && busy.length + 1 < asked)) return "error: sub-agents of this task are at work already: wait for them, message them or close them; the planning step is for the start of a task.";
    if (this.stopping) return "error: the process is stopping.";
    this.planAsks.set(key, asks + 1);
    const reason = typeof reasonArg === "string" && reasonArg.trim() ? reasonArg.trim() : "(no reason given)";
    const minutes = typeof minutesArg === "number" && Number.isFinite(minutesArg) ? Math.max(0, Math.round(minutesArg)) : null;
    const pool = this.pool(ctx);
    const tools = this.toolsHint(ctx);
    const atWork = busy.length > 0 ? `
- sub-agents of this task at work already (plan only the parts for the agents still to start): ${busy.map((c) => `${c.name} on "${c.task?.goal ?? "?"}"`).join("; ")}` : "";
    const input: PlannerInput = { goal: ctx.goal, givenBy: ctx.givenBy, reason, estimateMinutes: minutes, situation: `${this.situationText(ctx.member)}${atWork}`, joinAt: this.joinText(ctx.member), pool, ...(tools ? { tools } : {}) };
    const answer = await this.runPlanner(ctx, input, "plan");
    if (!answer) return "The planning step could not be asked (see the trace): do the task yourself, as one agent.";
    let { plan, changed } = checkPlan(answer, pool);
    // ct32: an owner's number is the owner's. A split that starts fewer sub-agents than the owner
    // asked for and the pool allows is asked about once more, with the number said plainly; the
    // plan with more sub-agents is carried out. The castle town of 2026-12-01: 3, 3, 2 and 1
    // builders for "each site manager builds its district with 3 builders".
    // sub2 (the owner, 2026-12-08: "use 4 agents for it", a stack of food, and the planning step
    // said one agent because four would hunt the same thing): one agent alone is fewer than asked
    // too, whether the planning step said so or code made it of a split, and is asked about the
    // same way, once.
    const want = pool.asked !== null && pool.asked > 1 ? pool.subAgents : 0;
    const subsOf = (p: SplitPlan): number => (p.decision === "split" ? p.parts.filter((part) => part.who === "sub_agent").length : 0);
    if (subsOf(plan) < want) {
      const because = plan.decision === "split" ? plan.fewerBecause : (plan.fewerBecause ?? plan.reason);
      const again = await this.runPlanner(ctx, { ...input, replan: fewerThanAsked(pool.asked!, want, subsOf(plan), because) }, "asked");
      if (again) {
        const second = checkPlan(again, pool, { ownersWord: true });
        if (second.plan.decision === "split" && subsOf(second.plan) > subsOf(plan)) ({ plan, changed } = second);
      }
    }
    const stored: StoredPlan = { plan, ctx, parts: plan.parts.map((part) => ({ part, child: null })), replans: 0 };
    this.plans.set(key, stored);
    const model = this.planner().name;
    const code = changed.length > 0 ? ` Code changed the plan: ${changed.join("; ")}.` : "";
    const cap = pool.asked !== null && pool.asked > this.settings.maxAgents ? ` The owner asked for ${pool.asked} agents; the settings allow at most ${this.settings.maxAgents} in the game (BRAIN_MAX_AGENTS).` : "";
    if (plan.decision === "one_agent") {
      ctx.member.trace("spawn_plan_result", { taskId: ctx.taskId, decision: "one_agent", changed });
      return `The planning step (${model}): one agent. Do the task yourself; no sub-agent is started. Its reason: ${plan.reason} (about ${plan.expectedMinutesAlone} min alone).${cap}`;
    }
    const started: string[] = [];
    for (const entry of stored.parts) {
      if (entry.part.who !== "sub_agent") continue;
      // The plan's own parts are each a worker, the same words or not (see spawn).
      const result = await this.spawn(ctx, entry.part.goal, partPlanText(entry.part), true);
      const name = /^Spawned (\w+) /.exec(result)?.[1] ?? null;
      if (name) {
        entry.child = name;
        const joined = / It joined (.*?\.) It works by itself/.exec(result)?.[1] ?? "joined";
        const resumed = /It goes on from its plan of before/.test(result) ? " It goes on from its plan of before (its task was still open in its queue)." : "";
        started.push(`- ${name} for "${entry.part.goal}" (about ${entry.part.expectedMinutes} min${entry.part.needs ? `; it needs: ${entry.part.needs}` : ""}${entry.part.handsOver ? `; it hands over: ${entry.part.handsOver}` : ""}): joined ${joined}${resumed}`);
      } else {
        entry.part = { ...entry.part, who: "parent" };
        started.push(`- not started (${result.replace(/^error: /, "")}): "${entry.part.goal}" is yours now`);
      }
    }
    const mine = stored.parts.filter((e) => e.part.who === "parent").map((e) => `- "${e.part.goal}" (about ${e.part.expectedMinutes} min)${e.part.steps ? `: ${e.part.steps}` : ""}${e.part.handsOver ? ` You hand over: ${e.part.handsOver}.` : ""}${e.part.needs ? ` You need: ${e.part.needs}.` : ""}`);
    ctx.member.trace("spawn_plan_result", { taskId: ctx.taskId, decision: "split", changed, parts: stored.parts.map((e) => ({ goal: e.part.goal, who: e.part.who, child: e.child, minutes: e.part.expectedMinutes })) });
    return [
      `The planning step (${model}): a split, about ${plan.expectedMinutesAlone} min alone and ${plan.expectedMinutesSplit ?? "?"} min this way. Its reason: ${plan.reason}${code}${cap}`,
      ...(mine.length > 0 ? ["Your part:", ...mine] : ["Your part: hand over what the parts need and collect the results."]),
      "Sub-agents started now (each joins as a new player, with nothing, and comes to its work):",
      ...started,
      ...(plan.fewerBecause ? [`Fewer agents because: ${plan.fewerBecause}`] : []),
      "Hand each what its part needs from you when it comes (mc.give). Their messages and reports reach you before your next turn or in wait_agents. When your part is done and theirs are not, work on an open part yourself (the same thing, in an area of your own away from the sub-agent's) and look at their news between your programs; wait_agents only when there is nothing you can do."
    ].join("\n");
  }

  /** The planner's model: the one given (BRAIN_PLANNER_MODEL), else the first root's. */
  private planner(): LlmClient {
    const llm = this.options.planner ?? (this.base?.llm ? countedAs(this.base.llm, "planning", "planning step") : undefined);
    if (!llm) throw new Error("no planner model and no root agent yet");
    return llm;
  }

  /** One planning step: asked, traced (with its model use apart), null when it could not be had. */
  private async runPlanner(ctx: Context, input: PlannerInput, purpose: "plan" | "replan" | "asked"): Promise<SplitPlan | null> {
    const llm = this.planner();
    let answer;
    try {
      answer = await askPlanner(llm, input, this.base?.cacheKey ? `${this.base.cacheKey}-planner` : undefined, undefined, plannerPrompt(this.handOver));
    } catch (error) {
      ctx.member.trace("spawn_plan", { purpose, taskId: ctx.taskId, model: llm.name, error: error instanceof Error ? error.message : String(error) });
      return null;
    }
    this.plannerCalls += 1;
    const u: LlmUsage = answer.usage;
    this.plannerUsed.llmCalls += answer.calls;
    this.plannerUsed.inputTokens += u.inputTokens;
    this.plannerUsed.cachedInputTokens += u.cachedInputTokens;
    this.plannerUsed.outputTokens += u.outputTokens;
    ctx.member.trace("spawn_plan", { purpose, taskId: ctx.taskId, model: llm.name, message: plannerMessage(input), plan: answer.plan, error: answer.error ?? null, usage: u, calls: answer.calls, ms: answer.ms });
    this.say(ctx.member.name, `planning step (${llm.name}, ${purpose}): ${answer.plan ? `${answer.plan.decision}, ${answer.plan.parts.length} parts: ${answer.plan.reason.slice(0, 160)}` : `no plan: ${answer.error}`}`);
    return answer.plan;
  }

  /** After a sub-agent's part failed: the planner decides what becomes of it; code starts what the pool allows and tells the parent. */
  private async replan(stored: StoredPlan, child: Member): Promise<void> {
    const { ctx } = stored;
    stored.replans += 1;
    const running = stored.parts.filter((e) => e.child && this.childrenOf(ctx).some((c) => same(c.name, e.child ?? "") && working(c)));
    const failed = stored.parts.find((e) => e.child && same(e.child, child.name));
    const replan = [
      `Re-plan: the plan so far split this task; the part "${failed?.part.goal ?? child.task?.goal ?? ""}" ended without success:`,
      child.endText ?? `${child.name} ended: ${child.endOutcome ?? "?"}`,
      `Parts still at work: ${running.length > 0 ? running.map((e) => `${e.child} on "${e.part.goal}"`).join("; ") : "none"}. The parent's own parts: ${stored.parts.filter((e) => e.part.who === "parent").map((e) => `"${e.part.goal}"`).join("; ") || "none"}.`,
      "Plan only what becomes of the failed part: a new sub-agent for it (who: sub_agent, its goal with what is left to do), the parent takes it (who: parent), or leave it out if the task can be done without it (decision one_agent and no parts). Do not repeat the parts still at work."
    ].join("\n");
    // rt4: the owner's lines since, read by the router's model before the pool is held to the owner's number.
    await this.readAsked(ctx);
    const pool = this.pool(ctx);
    const input: PlannerInput = { goal: ctx.goal, givenBy: ctx.givenBy, reason: `a part failed: ${child.endOutcome ?? "?"}`, estimateMinutes: null, situation: this.situationText(ctx.member), joinAt: this.joinText(ctx.member), pool, replan, ...(this.toolsHint(ctx) ? { tools: this.toolsHint(ctx)! } : {}) };
    const answer = await this.runPlanner(ctx, input, "replan");
    if (!answer || this.stopping || ctx.member.agent?.status().task?.id !== ctx.taskId) return;
    const { plan, changed } = checkPlan(answer, pool, { replan: true });
    const lines: string[] = [`Re-plan after ${child.name}'s part failed (${this.planner().name}): ${plan.reason}${changed.length > 0 ? ` [code: ${changed.join("; ")}]` : ""}`];
    for (const part of plan.parts) {
      if (part.who === "sub_agent") {
        const result = await this.spawn(ctx, part.goal, partPlanText(part));
        const name = /^Spawned (\w+) /.exec(result)?.[1] ?? null;
        stored.parts.push({ part: name ? part : { ...part, who: "parent" }, child: name });
        lines.push(name ? `- ${name} started for "${part.goal}" (about ${part.expectedMinutes} min)` : `- "${part.goal}" is yours: ${result.replace(/^error: /, "")}`);
      } else {
        stored.parts.push({ part, child: null });
        lines.push(`- yours now: "${part.goal}" (about ${part.expectedMinutes} min)${part.steps ? `: ${part.steps}` : ""}`);
      }
    }
    if (plan.parts.length === 0) {
      // One agent in a re-plan: no new sub-agent; the part is the parent's now (or left out, as the reason says).
      if (failed) stored.parts.push({ part: { ...failed.part, who: "parent" }, child: null });
      lines.push(`- no new sub-agent: what is left of "${failed?.part.goal ?? child.task?.goal ?? ""}" is yours now (unless the reason above says the task can do without it).`);
    }
    this.deliver({ to: ctx.member.name, taskId: ctx.taskId, from: ctx.member.name, kind: "plan", text: lines.join("\n") });
  }

  private key(ctx: Context): string {
    return `${ctx.member.name.toLowerCase()}\n${ctx.taskId}`;
  }

  /** What this task may start now: the free agents, the spawns left, the depth, and the owner's number. */
  private pool(ctx: Context): PlanPool {
    const s = this.settings;
    const alive = this.alive().length;
    const spawnsLeft = Math.max(0, s.maxSpawnsPerTask - (this.spawns.get(this.key(ctx)) ?? 0));
    const asked = this.askedAgents(ctx);
    const depthOk = ctx.member.depth + 1 <= s.maxDepth;
    let subAgents = depthOk && !this.noRoom() ? Math.min(Math.max(0, s.maxAgents - alive), spawnsLeft) : 0;
    if (asked !== null) subAgents = Math.min(subAgents, Math.max(0, asked - 1 - this.childrenOf(ctx).filter(working).length));
    return { subAgents, asked, agentsInGame: alive, maxAgents: s.maxAgents, depth: ctx.member.depth, maxDepth: s.maxDepth, spawnsLeft };
  }

  /** An owner's "use N agents": the latest of the task's own words and an owner's line in chat within ten minutes. */
  private askedAgents(ctx: Context): number | null {
    // w10: the router read the task's words ("use 10 sub-agents": eleven); where the rules decided, the pattern.
    // sub3: where the rules decide, the owner's own words that the task was made of too: the goal is the chat
    // model's sentence for them and left "feel free to use 4 sub-agents for it" out (the owner's game of 2026-12-08).
    // sub5: sub-agents asked for with no number are one (the model's answer has it; where the rules decide, agentsWished).
    let asked = ctx.route?.by === "model" ? ctx.route.agents : agentsAsked(ctx.goal) ?? saidAgents(ctx.said) ?? agentsWished(ctx.goal) ?? agentsWished(ctx.said);
    // ct32: the task's own tools know it better where the task's words say nothing of it: a town's
    // site manager has one sentence of a task, and the owner's "3 builders each" is the town's.
    try {
      const own = ctx.own?.askedAgents?.() ?? null;
      if (own !== null && own >= 1) asked = own;
    } catch {
      // the tools cannot say now: the task's words count
    }
    // sub4: the owner's lines in chat. Those the router's model read have its number (the latest it found,
    // none when they name none).
    // rt4: where a router's model reads them (before a planning step, a re-plan and a context: readAsked), the
    // pattern reads no line of its own: until this round it read every line after the model's last read, and the
    // task's own lines again beside the route, so "sara said she would use 3 agents for her farm" was three
    // agents in a context's note. It is the net now: the lines a call failed on, and every line where there is
    // no router.
    const read = ctx.askedRead;
    if (read && read.agents !== null) asked = read.agents;
    const model = Boolean(this.base?.router);
    const made = model && ctx.route?.by === "model" ? madeOf(ctx.said) : null;
    for (const line of this.ownerLines(ctx)) {
      if (read && line.t <= read.upTo) continue;
      if (model && (line.t > ctx.askedNet || made?.has(oneLine(line.text)))) continue;
      const n = agentsAsked(line.text);
      if (n !== null) asked = n;
    }
    return asked;
  }

  /** What this task's owners wrote in chat within the last ten minutes, as its agent's body heard it, oldest first. */
  private ownerLines(ctx: Context): Array<{ t: number; text: string }> {
    const lines: Array<{ t: number; text: string }> = [];
    try {
      const now = Date.now();
      for (const e of ctx.member.body?.eventsSince(0) ?? []) {
        if (e.type !== "heard" || now - e.t > ASKED_WITHIN_MS || !(ctx.member.everyone ? !this.members.some((m) => same(m.name, e.from)) : ctx.member.owners.some((o) => same(o, e.from)))) continue;
        lines.push({ t: e.t, text: e.text });
      }
    } catch {
      // the events cannot be read now: the task's words count
    }
    return lines;
  }

  /**
   * sub4: the number of agents in the owner's lines in chat, read by the router's model (the pattern
   * did not know "use 4 more sub-agents to farm diamonds in parallel" in German, and the planning step
   * was asked with no number of the owner's: the owner's game of 2026-12-08, after sub3). One short
   * call before a planning step, when the owner wrote since the last one; without a router, or when
   * it cannot be asked, the pattern reads the lines as before.
   */
  private async readAsked(ctx: Context): Promise<void> {
    const router = this.base?.router;
    if (!router) return;
    const lines = this.ownerLines(ctx);
    const newest = lines[lines.length - 1];
    if (!newest || (ctx.askedRead && ctx.askedRead.upTo >= newest.t)) return;
    // The lines the task was made of stand apart; what was heard since is the rest.
    const made = madeOf(ctx.said);
    const since = lines.map((l) => oneLine(l.text)).filter((l) => l.length > 0 && !made.has(l)).slice(-ASKED_LINES);
    if (since.length === 0) return;
    try {
      const route = await router.route({ id: `${ctx.taskId}#since@${newest.t}`, goal: ctx.goal }, { ...(ctx.said ? { said: ctx.said } : {}), since: since.join("\n") });
      ctx.member.trace("spawn_asked", { taskId: ctx.taskId, since, agents: route.agents, by: route.by, why: route.why });
      if (route.by === "model") ctx.askedRead = { upTo: newest.t, agents: route.agents };
      // rt4: the model could not be asked: these lines are the pattern's to read (askedAgents).
      else ctx.askedNet = Math.max(ctx.askedNet, newest.t);
    } catch (error) {
      ctx.member.trace("spawn_asked", { taskId: ctx.taskId, since, error: error instanceof Error ? error.message : String(error) });
      ctx.askedNet = Math.max(ctx.askedNet, newest.t);
    }
  }

  /** The parent's situation for the planner: where, what it carries, what it knows. */
  private situationText(member: Member): string {
    const lines: string[] = [];
    try {
      const o = member.body?.observe();
      if (o) {
        lines.push(`- at (${Math.floor(o.position.x)}, ${Math.floor(o.position.y)}, ${Math.floor(o.position.z)}) in ${o.dimension}, health ${Math.round(o.health)}, food ${o.food}, ${o.time.phase}`);
        lines.push(`- carrying: ${Object.entries(o.inventory).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join(", ") || "nothing"}`);
        const blocks = o.blocks.slice(0, 10).map((b) => `${b.name} ${b.distance} m`);
        if (blocks.length > 0) lines.push(`- blocks near: ${blocks.join(", ")}`);
      }
    } catch {
      lines.push("- where it is cannot be read now");
    }
    const places = (member.memory?.places ?? []).slice(-15).map((p) => `${p.name} [${p.kind}] (${Math.floor(p.position.x)}, ${Math.floor(p.position.y)}, ${Math.floor(p.position.z)}) in ${p.dimension}`);
    if (places.length > 0) lines.push(`- known places: ${places.join("; ")}`);
    return lines.join("\n");
  }

  /** Where a new sub-agent joins, and how far that is from the parent. */
  private joinText(member: Member): string {
    if (this.options.joinBesideParent) return "beside the parent, wherever it is then, with nothing";
    let spawn: Vec3Like | null = null;
    try {
      spawn = this.options.worldSpawn?.() ?? null;
    } catch {
      spawn = null;
    }
    try {
      const s = member.body?.snapshot();
      if (spawn && s) {
        const where = s.dimension === "overworld" ? `${Math.round(Math.hypot(s.position.x - spawn.x, s.position.z - spawn.z))} blocks from the parent` : `the parent is in ${s.dimension}`;
        return `at the world spawn (${Math.floor(spawn.x)}, ${Math.floor(spawn.y)}, ${Math.floor(spawn.z)}) in the overworld, with nothing; ${where}`;
      }
      if (s && s.dimension !== "overworld") return `at the world spawn in the overworld, with nothing; the parent is in ${s.dimension}`;
    } catch {
      // unknown
    }
    return "at the world spawn in the overworld, with nothing";
  }

  /** The plan for this task as the parent's context shows it. */
  private planText(ctx: Context): string {
    const stored = this.plans.get(this.key(ctx));
    if (!stored) return "";
    if (stored.plan.decision === "one_agent") return `The planning step's plan for this task: one agent, you do it all (${stored.plan.reason.slice(0, 200)}).`;
    const lines = [`The planning step's plan for this task: a split (about ${stored.plan.expectedMinutesSplit ?? "?"} min against ${stored.plan.expectedMinutesAlone} alone).`];
    for (const e of stored.parts) lines.push(e.part.who === "parent" || !e.child ? `- yours: "${e.part.goal}"${e.part.handsOver ? `; you hand over: ${e.part.handsOver}` : ""}` : `- ${e.child}'s: "${e.part.goal}"${e.part.needs ? `; it needs: ${e.part.needs}` : ""}`);
    return lines.join("\n");
  }

  private message(ctx: Context, agentArg: unknown, textArg: unknown, now = false): string {
    if (typeof agentArg !== "string" || !agentArg.trim()) return "error: agent is needed: the sub-agent's name, or your parent's.";
    if (typeof textArg !== "string" || !textArg.trim()) return "error: text is needed: the message.";
    const text = textArg.trim().slice(0, 2000);
    const who = agentArg.trim();
    const parent = ctx.parent;
    if (parent && (same(who, parent.name) || same(who, "parent"))) {
      this.deliver({ to: parent.name, taskId: parent.taskId, from: ctx.member.name, kind: "message", text });
      return `Sent to ${parent.name}, your parent; it reads it at its next turn (or at once if it waits).`;
    }
    const child = this.childNamed(ctx, who);
    if (!child) return `error: ${who} is ${parent ? "neither your parent nor" : "not"} a sub-agent of this task of yours. ${this.familyText(ctx)}`;
    if (child.state === "ended") return `error: ${child.name} is not in the game any more (${child.endOutcome ?? "ended"}).`;
    if (!child.task?.id) return `error: ${child.name} is still joining; message it once spawn_agent has returned.`;
    this.deliver({ to: child.name, taskId: child.task.id, from: ctx.member.name, kind: "message", text }, now);
    return now ? `Sent to ${child.name}; it reads it now (the program it ran is stopped).` : `Sent to ${child.name}; it reads it when the program it runs ends (or at once if it waits or is between programs).`;
  }

  private async wait(ctx: Context, agentsArg: unknown, timeoutArg: unknown): Promise<string> {
    const children = this.childrenOf(ctx);
    let names: string[] | null = null;
    if (Array.isArray(agentsArg) && agentsArg.length > 0) {
      names = agentsArg.filter((n): n is string => typeof n === "string").map((n) => n.trim());
      const unknown = names.filter((n) => !children.some((c) => same(c.name, n)) && !(ctx.parent && (same(n, ctx.parent.name) || same(n, "parent"))));
      if (unknown.length > 0) return `error: ${unknown.join(", ")}: not a sub-agent of this task of yours. ${this.familyText(ctx)}`;
      names = names.map((n) => (ctx.parent && same(n, "parent") ? ctx.parent.name : n));
    }
    // What can still bring news: sub-agents at work (those named), or the parent.
    const waitedFor = children.filter((c) => working(c) && (!names || names.some((n) => same(n, c.name))));
    const parentCounts = !!ctx.parent && (!names || names.some((n) => same(n, ctx.parent?.name ?? "")));
    if (waitedFor.length === 0 && !parentCounts && this.unread(ctx, names).length === 0) {
      const ended = children.filter((c) => !working(c) && (!names || names.some((n) => same(n, c.name))));
      if (names && ended.length > 0) return `Nothing to wait for: ${ended.map((c) => this.endedLine(c)).join("; ")}. ${ended.some((c) => c.reported) ? "Their reports came to you before (above). " : ""}Go on with your task.`;
      return `error: no sub-agent of this task is working, so nothing would come. ${children.length > 0 ? "Those you had have ended (list_agents shows how). " : ""}Go on with your task.`;
    }
    const held = this.unread(ctx, names).length === 0 ? this.waitHeld(ctx, waitedFor) : null;
    if (held) return held;
    const seconds = Math.min(MAX_WAIT_S, Math.max(MIN_WAIT_S, typeof timeoutArg === "number" && Number.isFinite(timeoutArg) ? Math.round(timeoutArg) : DEFAULT_WAIT_S));
    const startedAt = Date.now();
    let why = "news";
    if (this.unread(ctx, names).length === 0) {
      why = await new Promise<string>((resolve) => {
        const timer = setTimeout(() => finish("timeout"), seconds * 1000);
        const waiter: Waiter = { taskId: ctx.taskId, names, done: (w) => finish(w) };
        function finish(w: string): void {
          clearTimeout(timer);
          ctx.member.waiters.delete(waiter);
          resolve(w);
        }
        ctx.member.waiters.add(waiter);
      });
    }
    const news = this.takeNews(ctx);
    const waited = duration(Date.now() - startedAt);
    const head =
      why === "timeout" ? `No news within ${seconds} s.` :
      why !== "news" ? `The wait ended early after ${waited}: ${why}.` :
      news ? `After ${waited}:` : `After ${waited}: nothing more will come from ${names ? names.join(", ") : "them"}.`;
    const still = this.childrenOf(ctx).filter(working);
    const gone = this.childrenOf(ctx).filter((c) => !working(c));
    const status = still.length > 0 ? ["Still working:", ...still.map((c) => `- ${this.statusLine(c, ctx.member)}`)].join("\n") : children.length > 0 ? `None of your sub-agents of this task is working now (${gone.map((c) => `${c.name}: ${c.endOutcome ?? "leaving"}`).join("; ")}).` : "";
    return [head, news ?? "", status, this.stuckText(ctx, still)].filter(Boolean).join("\n");
  }

  /**
   * The stuck notices of a wait's result, counted per sub-agent (5h3): the first says what to do
   * instead of waiting; from the second in a row on, the parent is told to act now, and its waits
   * for that sub-agent are refused until it has run a program (`waitHeld`).
   */
  private stuckText(ctx: Context, still: Member[]): string {
    const now = Date.now();
    const stuck: Member[] = [];
    for (const c of still) {
      if (!this.progress(c)?.stuck) {
        c.stuck = null;
        continue;
      }
      c.stuck = { notices: (c.stuck?.notices ?? 0) + 1, first: c.stuck?.first ?? now, at: now, refused: 0 };
      stuck.push(c);
    }
    if (stuck.length === 0) return "";
    ctx.member.trace("spawn_stuck", { taskId: ctx.taskId, stuck: stuck.map((c) => ({ name: c.name, notices: c.stuck?.notices ?? 1, progress: this.progress(c)?.text ?? "" })) });
    const lines: string[] = [];
    const first = stuck.filter((c) => (c.stuck?.notices ?? 1) < STUCK_ACT_NOTICES);
    if (first.length > 0) {
      const one = first.length === 1;
      lines.push(`${first.map((c) => c.name).join(", ")} ${one ? "seems" : "seem"} stuck (long on one step, most programs failed or nothing gained). Waiting more will not help: hand ${one ? "it" : "them"} what ${one ? "it lacks" : "they lack"}, tell ${one ? "it" : "them"} what to do instead, or close ${one ? "it" : "them"} (close_agent) and do the part yourself.`);
    }
    for (const c of stuck.filter((m) => (m.stuck?.notices ?? 1) >= STUCK_ACT_NOTICES)) {
      lines.push(`${c.name} is still stuck (shown stuck ${c.stuck?.notices ?? STUCK_ACT_NOTICES} times in a row, the first ${duration(now - (c.stuck?.first ?? now))} ago; ${this.progress(c)?.text ?? ""}). Messages and waiting have not helped. Act now, with a program: take its part over (have it deliver what it carries first, close it with close_agent, and do the rest yourself), hand it what it lacks (mc.give), or work on its part yourself beside it. wait_agents does not wait for ${c.name} again until you have run a program.`);
    }
    return lines.join("\n");
  }

  /**
   * A wait for working sub-agents held back (5h3; in p2's run the root spent 2,344 of 3,600 s in
   * wait_agents at the chest with an iron axe, while the only work left was the logs it could cut):
   * - refused while a sub-agent waited for has been shown stuck twice in a row and the parent has run
   *   no program since (at most twice per notice, so that a parent that cannot act is not kept in a
   *   loop);
   * - held back once when the parent has run no program for `idleHoldMinutes` (since its last
   *   program, or the last hold): it is told the open parts and to take up work on one itself. Called
   *   again, it waits: that is for a parent with nothing it can do.
   */
  private waitHeld(ctx: Context, waitedFor: Member[]): string | null {
    if (waitedFor.length === 0) return null;
    const now = Date.now();
    const member = ctx.member;
    const status = ["Still working:", ...waitedFor.map((c) => `- ${this.statusLine(c, member)}`)].join("\n");
    const unattended = waitedFor.filter((c) => !!c.stuck && c.stuck.notices >= STUCK_ACT_NOTICES && member.programAt < c.stuck.at && c.stuck.refused < STUCK_REFUSALS && !!this.progress(c)?.stuck);
    if (unattended.length > 0) {
      for (const c of unattended) if (c.stuck) c.stuck.refused += 1;
      member.trace("spawn_wait_refused", { taskId: ctx.taskId, stuck: unattended.map((c) => ({ name: c.name, notices: c.stuck?.notices ?? 0 })) });
      const one = unattended.length === 1;
      return [
        `Not waited: ${unattended.map((c) => c.name).join(", ")} ${one ? "was" : "were"} shown stuck ${STUCK_ACT_NOTICES} times or more in a row, and you have run no program since. Act first, with a program: take the part over (have it deliver what it carries, close_agent, and do the rest yourself), hand it what it lacks (mc.give), or work on its part yourself beside it.`,
        status
      ].join("\n");
    }
    const limit = (this.options.idleHoldMinutes ?? 3) * 60_000;
    if (now - Math.max(member.programAt, ctx.idleHeldAt ?? 0) < limit) return null;
    ctx.idleHeldAt = now;
    const one = waitedFor.length === 1;
    member.trace("spawn_idle_held", { taskId: ctx.taskId, idleSeconds: Math.round((now - member.programAt) / 1000), working: waitedFor.map((c) => c.name) });
    return [
      `Not waited yet: you have run no program for ${duration(now - member.programAt)} while ${waitedFor.map((c) => c.name).join(", ")} ${one ? "works" : "work"} on ${one ? "its part" : "their parts"}, and waiting does not make a part go faster. If your own part is done, take up work on an open part yourself: the same thing ${one ? "it gathers or makes" : "they gather or make"}, in an area of your own away from ${one ? "it" : "them"} (so that you do not take what ${one ? "it works" : "they work"} on), delivered where the part delivers; look at ${one ? "its" : "their"} news between your programs (it comes before each of your turns; list_agents shows each one's step). Call wait_agents again only when there is nothing you can do: then it waits.`,
      status
    ].join("\n");
  }

  private async closeTool(ctx: Context, agentArg: unknown, reasonArg: unknown): Promise<string> {
    if (typeof agentArg !== "string" || !agentArg.trim()) return "error: agent is needed: the sub-agent's name.";
    const child = this.childNamed(ctx, agentArg.trim());
    if (!child) return `error: ${agentArg.trim()} is not a sub-agent of this task of yours. ${this.familyText(ctx)}`;
    if (child.state === "ended") return `${child.name} is not in the game any more (${child.endOutcome ?? "ended"}).`;
    const reason = typeof reasonArg === "string" && reasonArg.trim() ? reasonArg.trim() : "no reason given";
    return this.close(child, `${ctx.member.name} (${reason})`);
  }

  private list(ctx: Context): string {
    const s = this.settings;
    const alive = this.alive();
    const used = this.spawns.get(`${ctx.member.name.toLowerCase()}\n${ctx.taskId}`) ?? 0;
    const lines = [`Agents in the game: ${alive.length} of at most ${s.maxAgents} (${alive.map((m) => m.name).join(", ")}); sub-agents down to depth ${s.maxDepth} (you are at ${ctx.member.depth}); spawns of this task: ${used} of ${s.maxSpawnsPerTask}.`];
    if (ctx.parent) lines.push(`Your parent: ${this.parentLine(ctx)}`);
    const children = this.childrenOf(ctx);
    const tree = (m: Member, indent: string): void => {
      lines.push(`${indent}- ${m.state === "ended" ? this.endedLine(m) : this.statusLine(m, ctx.member)}`);
      for (const c of this.members.filter((x) => x.parent && same(x.parent.name, m.name) && x.parent.taskId === m.task?.id)) tree(c, `${indent}  `);
    };
    if (children.length === 0) lines.push("You have no sub-agents for this task.");
    else {
      lines.push("Your sub-agents for this task (and theirs):");
      for (const c of children) tree(c, "");
    }
    const earlier = this.earlierRecords(ctx);
    if (earlier.length > 0) lines.push(`Before this process: ${earlier.map((r) => `${r.name} for "${r.goal}" (${r.outcome ?? "stopped with the process"})`).join("; ")}; not in the game now.`);
    return lines.join("\n");
  }

  // ---- what the loop shows the model ----

  private pendingText(ctx: Context): string | null {
    return this.takeNews(ctx);
  }

  private contextText(ctx: Context): string {
    const s = this.settings;
    const { member } = ctx;
    const lines: string[] = [];
    if (ctx.parent) {
      const parent = this.find(ctx.parent.name);
      const plan = member.task?.plan ? ` ${ctx.parent.name}'s plan for you: ${member.task.plan}` : "";
      lines.push(
        `You are a sub-agent (depth ${member.depth}): ${ctx.parent.name} spawned you for this task, a part of its own task "${ctx.parent.goal}".${plan} You joined the game as a new player does, ${this.options.joinBesideParent ? "with nothing, beside your parent" : "at the world spawn with nothing"}.${member.tookBack ? ` ${member.tookBack}` : ""} ${parent ? this.whereOf(parent, member) : ""}`.trim(),
        `- Deliver what your goal asks where it says before you finish (to ${ctx.parent.name} itself: mc.give(${JSON.stringify(ctx.parent.name)}, item, count) walks to it and hands them over). When your task ends you leave the game, and ${this.handOver ? `the rest you carry goes by itself into a chest beside you (yours when you join again), not to ${ctx.parent.name}` : "what you carry leaves with you"}. Deliver a large amount in batches as you go (a death loses what you carry).`,
        `- Items ${ctx.parent.name} hands you are thrown to you and reach your inventory only when you stand on them: if what it says it handed you is not in your inventory a few seconds later, walk over the items lying around you (await helpers.pickUpAround(mc.observe().position, 6)).`,
        `- Your finish summary is your report to ${ctx.parent.name}: say what you delivered, how many and where.`,
        `- To ask or tell ${ctx.parent.name} something, message_agent (agent "parent"); wait_agents waits for its answer. Its messages reach you before your next turn: they are about this task (where to deliver, enough already, stop). A task of another kind comes only from an owner.`
      );
    }
    if (member.depth < s.maxDepth) {
      const used = this.spawns.get(`${member.name.toLowerCase()}\n${ctx.taskId}`) ?? 0;
      const asked = this.askedAgents(ctx);
      lines.push(
        `Sub-agents: for a large task (20 minutes or more alone, with parts that each take many minutes and need nothing of each other) ask the planning step first (plan_split): it decides one agent or a split, and starts the sub-agents. Agents in the game now: ${this.alive().length} of at most ${s.maxAgents}; sub-agents down to depth ${s.maxDepth} (you are at ${member.depth}); spawns of this task so far: ${used} of ${s.maxSpawnsPerTask}.`
      );
      if (asked !== null && !this.plans.has(this.key(ctx))) lines.push(`The owner asked for ${asked} agents for this task (you included): call plan_split before you start.`);
      const plan = this.planText(ctx);
      if (plan) lines.push(plan);
      const children = this.childrenOf(ctx);
      if (children.length > 0) lines.push("Your sub-agents for this task:", ...children.map((c) => `- ${c.state === "ended" ? this.endedLine(c) : this.statusLine(c, member)}`));
      if (children.some(working)) {
        lines.push("While they work: when your own part is done, do not sit in wait_agents: work on an open part yourself (the same thing, in an area of your own away from theirs, delivered where the part delivers) and look at their news between your programs. A sub-agent shown stuck twice needs you to act (take its part over, hand it what it lacks, or close it), not a message.");
      }
      const earlier = this.earlierRecords(ctx);
      if (earlier.length > 0) {
        lines.push(`Sub-agents this task had before (in an earlier process; not in the game now): ${earlier.map((r) => `${r.name} for "${r.goal}" (${r.outcome ?? "stopped with the process"})`).join("; ")}. A plan that gives the same part again (plan_split) brings the same one back where it left, ${this.handOver ? "beside the chest it put its things in" : "with what it carried"}, to go on from its plan.`);
      }
    }
    return lines.join("\n");
  }

  /** The first finish while sub-agents of this task still work is held back once. */
  private holdFinish(ctx: Context): string | null {
    if (ctx.finishHeld) return null;
    const busy = this.childrenOf(ctx).filter(working);
    if (busy.length === 0) return null;
    ctx.finishHeld = true;
    ctx.member.trace("spawn_finish_held", { taskId: ctx.taskId, working: busy.map((c) => c.name) });
    return [
      `Not ended yet: sub-agents of this task still work: ${busy.map((c) => `${c.name} on "${c.task?.goal ?? ""}"`).join("; ")}.`,
      `Their work is part of your task: wait for them (wait_agents) or close them (close_agent) first. If you finish now they are closed, and ${this.handOver ? "what they carry goes into a chest beside each, not to you" : "what they carry leaves the game with them"}. Call finish again to end anyway.`
    ].join("\n");
  }

  // ---- members, notes, waits ----

  private newMember(name: string, depth: number, root: string, parent: Member["parent"], trace: TraceFn): Member {
    return { name, depth, root, parent, agent: null, body: null, ownTools: null, tasks: null, queue: null, memory: null, owners: [], everyone: false, joined: null, giveBase: [], task: null, state: "joining", startedAt: Date.now(), trace, endText: null, endOutcome: null, reported: false, closing: null, gone: null, deaths: 0, cursor: 0, run: null, waiters: new Set(), programAt: Date.now(), stuck: null, leaving: null, gearWork: null, stashText: null, tookBack: null, pending: null };
  }

  /** Agents in the game (or joining): every root, and the sub-agents not ended. */
  private alive(): Member[] {
    return this.members.filter((m) => m.state !== "ended");
  }

  /** The agent of that name now in the game, else the last one that had it. */
  private find(name: string): Member | undefined {
    const all = this.members.filter((m) => same(m.name, name));
    return all.find((m) => m.state !== "ended") ?? all[all.length - 1];
  }

  /** The sub-agents spawned for this task context. */
  private childrenOf(ctx: Context): Member[] {
    return this.members.filter((m) => m.parent && same(m.parent.name, ctx.member.name) && m.parent.taskId === ctx.taskId);
  }

  /** This context's sub-agent of that name: the one in the game, else the last that had it. */
  private childNamed(ctx: Context, name: string): Member | undefined {
    const all = this.childrenOf(ctx).filter((c) => same(c.name, name));
    return all.find((c) => c.state !== "ended") ?? all[all.length - 1];
  }

  /** A name for a new sub-agent: the one an earlier spawn of the same goal for the same task had (now gone), else the lowest free. */
  private pickName(ctx: Context, goal: string): string {
    const taken = (name: string): boolean => this.members.some((m) => same(m.name, name) && m.state !== "ended");
    const before = this.safely(ctx.member, "spawn records", () => this.records.list()) ?? [];
    const again = [...before].reverse().find((r) => same(r.parent, ctx.member.name) && r.parentTask === ctx.taskId && sameGoal(r.goal, goal) && !taken(r.name));
    if (again) return again.name;
    // 12d: else a free name that left its things in a chest (the server keeps where it was: it joins beside
    // it); with the hand-over only (an eval run names as before).
    // The owner's names first (BRAIN_AGENT_NAMES), then `<root>_s<n>` as before. A name another
    // agent of this process has, a root's among them, is passed over like a taken one.
    // A name a player on the server has who is no agent of this process (another process's agent under the
    // same default names, a person) is passed over too: two players of one name cannot be in the game.
    const online = this.members.find((m) => m.body?.onlinePlayers !== undefined)?.body?.onlinePlayers?.() ?? [];
    const foreign = (name: string): boolean => online.some((p) => same(p, name)) && !this.members.some((m) => same(m.name, name));
    const given = (this.settings.names ?? []).filter((name) => !this.members.some((m) => same(m.root, name)) && !foreign(name));
    const nth = (n: number): string => nthSubAgentName(ctx.member.root, given, n);
    if (this.handOver) {
      const places = this.safely(ctx.member, "memory", () => ctx.member.memory?.places ?? []) ?? [];
      for (let n = 1; n <= 50; n++) {
        const name = nth(n);
        if (!taken(name) && places.some((p) => same(p.name, stashPlaceName(name, 0)))) return name;
      }
    }
    for (let n = 1; ; n++) {
      const name = nth(n);
      if (!taken(name)) return name;
    }
  }

  /** Records of this task's sub-agents from an earlier process (no member of this process has that name and task). */
  private earlierRecords(ctx: Context): SpawnRecord[] {
    const records = this.safely(ctx.member, "spawn records", () => this.records.list()) ?? [];
    return records.filter((r) => same(r.parent, ctx.member.name) && r.parentTask === ctx.taskId && !this.childrenOf(ctx).some((c) => same(c.name, r.name) && c.task?.id === r.taskId));
  }

  private deliver(note: Omit<Note, "at" | "read">, interrupt = false): void {
    const full: Note = { ...note, at: Date.now(), read: false };
    this.notes.push(full);
    if (this.notes.length > 500) this.notes.splice(0, this.notes.length - 500);
    const to = this.find(note.to);
    const from = this.find(note.from);
    // Traced where the model reads it (the receiver's trace); a message also in the sender's tool record.
    (to ?? from)?.trace(note.kind === "plan" ? "spawn_replan_note" : `spawn_${note.kind}`, { from: note.from, to: note.to, taskId: note.taskId, text: note.text });
    this.say(note.from, note.kind === "message" ? `-> ${note.to}: ${note.text}` : note.text);
    if (!to) return;
    for (const w of [...to.waiters]) if (w.taskId === note.taskId && (!w.names || w.names.some((n) => same(n, note.from)))) w.done("news");
    // A parent's message with now: true is read at once: the program its sub-agent runs for that task
    // is stopped for it (the parent's word changes the part). Without, it waits for the program's end
    // (w6: in the homestead run three lines of news stopped the food agent's smelt twice and its work
    // was lost). A sub-agent's message to its parent stops nothing: in
    // the server test one cut off the parent's give in its last step, and a parent with several
    // sub-agents would have its programs cut off by every line of theirs; it reads them at its next
    // turn, or in a wait.
    const toChild = to.parent !== null && same(to.parent.name, note.from) && to.task?.id === note.taskId;
    if (interrupt && note.kind === "message" && toChild && to.agent?.status().task?.id === note.taskId && to.state === "working") to.body?.interrupt(`${note.from} wrote: ${JSON.stringify(note.text.slice(0, 80))}`);
  }

  private unread(ctx: Context, names: string[] | null): Note[] {
    return this.notes.filter((n) => !n.read && same(n.to, ctx.member.name) && n.taskId === ctx.taskId && (!names || names.some((x) => same(x, n.from))));
  }

  /** The unread notes of this task context as one message, marked read; null when none. */
  private takeNews(ctx: Context): string | null {
    const notes = this.unread(ctx, null);
    if (notes.length === 0) return null;
    for (const n of notes) n.read = true;
    const lines = notes.map((n) => {
      if (n.kind !== "message") return n.kind === "plan" ? n.text : `- ${n.text}`;
      if (ctx.parent && same(n.from, ctx.parent.name)) return `- ${n.from} (your parent) wrote: ${JSON.stringify(n.text)}`;
      const child = this.childNamed(ctx, n.from);
      return `- ${n.from} (your sub-agent, on "${child?.task?.goal ?? "?"}") wrote: ${JSON.stringify(n.text)}`;
    });
    const asked = notes.some((n) => n.kind === "message");
    return [
      ctx.parent && !this.childrenOf(ctx).length ? "From your parent (through the process, not the game's chat):" : "From the agents of this task (through the process, not the game's chat):",
      ...lines,
      asked ? "Answer with message_agent when one asks something; then go on." : "Go on with your task."
    ].join("\n");
  }

  /** A body whose interrupt (a stop, an owner's line, a message) also ends the agent's waits, and whose programs are noted (when it last worked). */
  private watched(member: Member, body: BrainBody): BrainBody {
    return new Proxy(body, {
      get: (target, prop, receiver) => {
        if (prop === "interrupt") {
          return (reason: string): boolean => {
            for (const w of [...member.waiters]) w.done(reason);
            return target.interrupt(reason);
          };
        }
        if (prop === "allowGiveTo") {
          // ag2: the agent's own list (its owners and teammates, and the teammates change while it runs) is the base, the
          // family is the hive's: each call of either side hands the body both.
          return (names: readonly string[] | null): void => {
            if (names) member.giveBase = [...names];
            (Reflect.get(target, prop, receiver) as BrainBody["allowGiveTo"])?.call(receiver, this.giveList(member));
          };
        }
        if (prop === "runProgram") {
          const run = Reflect.get(target, prop, receiver) as BrainBody["runProgram"];
          return async (...args: Parameters<BrainBody["runProgram"]>): ReturnType<BrainBody["runProgram"]> => {
            member.programAt = Date.now();
            try {
              return await run.apply(receiver, args);
            } finally {
              member.programAt = Date.now();
            }
          };
        }
        return Reflect.get(target, prop, receiver);
      }
    });
  }

  /** The agent's trace, also read here: a task's end reports a sub-agent's part and closes the sub-agents of a parent's task. */
  private traced(member: Member): TraceFn {
    return (type, data) => {
      member.trace(type, data);
      if (type !== "agent_task_end") return;
      try {
        this.taskEnded(member, data);
      } catch (error) {
        member.trace("spawn_error", { where: "task end", error: error instanceof Error ? error.message : String(error) });
      }
    };
  }

  private taskEnded(member: Member, data: Record<string, unknown>): void {
    const id = String(data.id ?? "");
    const outcome = String(data.outcome ?? "");
    // Set aside (an urgent task, an order) or stopped (Ctrl-C): not the end of the task.
    if (outcome === "set_aside" || outcome === "stopped") return;
    if (member.task && member.task.id === id && !member.reported) this.report(member, data);
    for (const child of this.members.filter((m) => m.parent && same(m.parent.name, member.name) && m.parent.taskId === id && m.state !== "ended" && !m.closing)) {
      void this.close(child, `${member.name} (its task ended: ${outcome.slice(0, 80)})`).catch((error: unknown) => member.trace("spawn_error", { where: "close", child: child.name, error: String(error) }));
    }
  }

  /** The hand-back: how a sub-agent's task ended, written by code from its end, to its parent. */
  private report(member: Member, data: Record<string, unknown>): void {
    member.reported = true;
    const outcome = String(data.outcome ?? "");
    member.endOutcome = outcome.slice(0, 200);
    const how =
      outcome === "finished" ? "finished, and says it succeeded" :
      outcome === "gave_up" ? "gave up" :
      outcome === "cancelled" ? (member.closing ? `was cancelled by ${member.closing}` : "was cancelled in its queue") :
      outcome.startsWith("limit") ? `was stopped by its ${outcome}` :
      outcome.startsWith("error") ? `failed (${outcome})` : outcome;
    const usage = data.usage as BrainUsage | undefined;
    const calls = usage ? `, ${usage.llmCalls} model calls` : "";
    const deaths = member.deaths > 0 ? `, ${member.deaths} death${member.deaths === 1 ? "" : "s"}` : "";
    const summary = typeof data.summary === "string" && data.summary.trim() ? ` Its summary: ${JSON.stringify(data.summary.trim().slice(0, 600))}.` : "";
    const parent = member.parent ? this.find(member.parent.name) : undefined;
    const others = member.queue?.list().filter((t) => isOpen(t) && t.id !== member.task?.id).length ?? 0;
    // 12d: with the hand-over, what becomes of what it carries is told once it is done (the pending
    // report, leaveOnce); without it (an eval run) as before: it leaves with it.
    const leaves =
      others > 0
        ? ` It stays for ${others} more task${others === 1 ? "" : "s"} an owner gave it, then ${this.handOver ? "puts what it carries into a chest beside it and leaves" : "leaves"} the game.`
        : this.handOver ? "" : " It leaves the game now, with what it carries.";
    const where = parent ? this.whereText(member, parent) : "";
    member.endText = `${member.name} ended its task "${member.task?.goal ?? ""}": it ${how} after ${duration(Date.now() - member.startedAt)}${calls}${deaths}.${summary}${where ? ` It is ${where}.` : ""}${leaves}`;
    this.safely(member, "spawn records", () => this.records.end(member.name, member.task?.id ?? "", outcome));
    if (member.closing || !member.parent) {
      member.trace("spawn_report", { to: member.parent?.name ?? null, text: member.endText, closed: member.closing });
      return;
    }
    // A part of a plan that failed: the planning step decides what becomes of it.
    const replan = outcome !== "finished";
    // 12d: leaving now: the report goes once its things are in a chest, with where (leaveOnce).
    if (this.handOver && others === 0) {
      member.pending = { kind: "report", text: member.endText, replan };
      return;
    }
    this.deliver({ to: member.parent.name, taskId: member.parent.taskId, from: member.name, kind: "report", text: member.endText });
    if (replan) this.maybeReplan(member);
  }

  /** A part of a plan that failed: a re-plan, while the task has re-plans left. */
  private maybeReplan(member: Member): void {
    if (!member.parent) return;
    const stored = this.plans.get(`${member.parent.name.toLowerCase()}\n${member.parent.taskId}`);
    if (stored && stored.replans < MAX_REPLANS && stored.parts.some((e) => e.child && same(e.child, member.name))) {
      void this.replan(stored, member).catch((error: unknown) => member.trace("spawn_error", { where: "replan", error: String(error) }));
    }
  }

  /**
   * Closes a sub-agent: its task cancelled in its queue (by `why`: who and why, "Alex (enough)"), the
   * agent stopped, out of the game; returns how it ended.
   */
  private async close(child: Member, why: string): Promise<string> {
    if (child.state === "ended") return `${child.name} is not in the game any more (${child.endOutcome ?? "ended"}).`;
    child.closing = why;
    child.trace("spawn_close", { name: child.name, why });
    this.say(child.parent?.name ?? child.name, `closing ${child.name}: ${why}`);
    const wait = this.options.closeWaitMs ?? 15_000;
    if (child.state === "joining") return `${child.name} was still joining; it leaves as soon as it is in.`;
    let where = "";
    try {
      const parent = child.parent ? this.find(child.parent.name) : undefined;
      if (parent) where = this.whereText(child, parent);
    } catch {
      // where cannot be read now
    }
    if (child.task?.id && !child.reported) {
      this.safely(child, "queue", () => child.queue?.cancel(child.task?.id ?? "", why.slice(0, 160)));
      // Its agent sees the cancel within a poll and closes the task's plan and journal as cancelled.
      const until = Date.now() + wait;
      while (!child.reported && !gone(child) && Date.now() < until) await sleep(50);
    }
    child.agent?.stop(why);
    await Promise.race([child.run ?? Promise.resolve(), sleep(wait)]);
    if (!gone(child)) await this.leave(child, why);
    return `Closed ${child.name}: its task "${child.task?.goal ?? ""}" was cancelled. ${where ? `It was ${where}. ` : ""}It has left the game.${child.stashText ?? ""}`;
  }

  /** The sub-agent's agent ended (its queue empty, stopped, or failed): it leaves the game. */
  private async ended(member: Member, error: unknown): Promise<void> {
    if (error) member.trace("spawn_error", { where: "agent run", error: error instanceof Error ? error.message : String(error) });
    if (!member.reported && !member.closing && !this.stopping && member.parent && !member.gone) {
      // Its task never ended (its agent failed): the parent hears it left.
      member.endOutcome = `left: ${error instanceof Error ? error.message : String(error ?? "its agent ended")}`.slice(0, 200);
      const text = `${member.name} left the game before its task "${member.task?.goal ?? ""}" ended (${member.endOutcome}).`;
      // 12d: with the hand-over the note waits until its things are in a chest (leaveOnce); else at once, as before.
      if (this.handOver) member.pending = { kind: "left", text, replan: false };
      else this.deliver({ to: member.parent.name, taskId: member.parent.taskId, from: member.name, kind: "left", text });
    }
    await this.leave(member, member.closing ? `closed by ${member.closing}` : (member.gone ?? (this.stopping ? `stopped: ${this.stopReason}` : "its task ended")));
  }

  /**
   * Out of the game, once: a second call (close and the agent's end both) waits for the first. Without
   * the hand-over (an eval run) as before 12d: a second call returns at once.
   */
  private leave(member: Member, why: string): Promise<void> {
    if (!this.handOver) return this.leaveOnce(member, why);
    member.leaving ??= this.leaveOnce(member, why);
    return member.leaving;
  }

  /**
   * 12d (the owner's word): before it leaves, a sub-agent puts everything it still carries into a chest
   * beside itself, by code (what its part asks for it delivered itself); never to its parent. Not after
   * a death or a lost connection; capped short when the process stops.
   */
  private async stash(member: Member): Promise<void> {
    const body = member.body;
    const plan = stashPlan({ gone: member.gone, canStash: member.depth > 0 && typeof body?.stashAll === "function" }, this.stopping);
    if (!plan || !body?.stashAll) return;
    const controller = new AbortController();
    member.gearWork = controller;
    member.trace("spawn_stash", { name: member.name, timeoutMs: plan.timeoutMs });
    try {
      const result = await body.stashAll({ timeoutMs: plan.timeoutMs, signal: controller.signal });
      member.stashText = stashText(result);
      result.chests.forEach((c, i) =>
        this.safely(member, "memory", () =>
          member.memory?.savePlace({ name: stashPlaceName(member.name, i), kind: "chest", position: c.position, dimension: result.dimension, note: `${member.name}'s things, put there when it left (${carryingText(c.items)}); it takes its kit back when it joins again`, auto: true })
        )
      );
      member.trace("spawn_stashed", { name: member.name, chests: result.chests, left: result.left, why: result.why ?? null, dimension: result.dimension });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      member.stashText = stashText(null, message);
      member.trace("spawn_error", { where: "stash", error: message });
    } finally {
      member.gearWork = null;
    }
  }

  /** 12d: joined again under its name beside its own chest (within CHEST_REACH): its armour, tools, food and wood back from it first. */
  private async takeBackGear(child: Member): Promise<void> {
    const body = child.body;
    if (!body?.takeBack || this.stopping) return;
    let chests: Vec3Like[] = [];
    try {
      const s = body.snapshot();
      chests = ownChests(child.memory?.places ?? [], child.name, { position: s.position, dimension: s.dimension });
    } catch {
      return;
    }
    if (chests.length === 0) return;
    const controller = new AbortController();
    child.gearWork = controller;
    try {
      const result = await body.takeBack(chests, { timeoutMs: TAKE_BACK_MS, signal: controller.signal });
      child.tookBack = takeBackText(result);
      child.trace("spawn_took_back", { name: child.name, chests: result.chests, took: result.took, wore: result.wore, why: result.why ?? null });
    } catch (error) {
      child.trace("spawn_error", { where: "take back", error: error instanceof Error ? error.message : String(error) });
    } finally {
      child.gearWork = null;
    }
  }

  private async leaveOnce(member: Member, why: string): Promise<void> {
    if (member.state === "ended") return;
    // ct35: a builder that leaves takes its helper blocks with it (the towers and bridges of its
    // walks on a building site): nobody takes them after it, and the castle town of 2026-12-01
    // was left with them in a road's line. Not when the process stops, nor after a death or a
    // lost connection: there is no body to do it with, or no time.
    if (!this.stopping && !member.gone && member.depth > 0 && typeof member.body?.tidyHelpers === "function") {
      try {
        const tidied = await member.body.tidyHelpers({ timeoutMs: TIDY_BEFORE_LEAVING_MS });
        if (tidied) member.trace("spawn_tidied", { name: member.name, did: tidied });
      } catch (error) {
        member.trace("spawn_error", { where: "tidy", error: error instanceof Error ? error.message : String(error) });
      }
    }
    // 12d: the stash with the hand-over only; without it (an eval run) what it carries leaves with it.
    if (this.handOver) await this.stash(member);
    // 12d: the report held back until now, with what became of what it carried (before it is marked
    // gone: a parent's wait that sees it ended finds the report there).
    const pending = member.pending;
    member.pending = null;
    if (pending && member.parent) {
      const text = `${pending.text}${member.stashText ?? ""}`;
      if (pending.kind === "report") member.endText = text;
      this.deliver({ to: member.parent.name, taskId: member.parent.taskId, from: member.name, kind: pending.kind, text });
    }
    member.state = "ended";
    if (member.joined?.remote) {
      for (const key of [...this.remoteHandlers.keys()]) if (key.startsWith(`${member.name.toLowerCase()}\n`)) this.remoteHandlers.delete(key);
      for (const key of [...this.remoteHints.keys()]) if (key.startsWith(`${member.name.toLowerCase()}\n`)) this.remoteHints.delete(key);
    }
    try {
      await member.joined?.leave();
    } catch (error) {
      member.trace("spawn_error", { where: "leave", error: String(error) });
    }
    if (!member.endOutcome) member.endOutcome = why.slice(0, 200);
    if (!member.reported) this.safely(member, "spawn records", () => this.records.end(member.name, member.task?.id ?? "", member.endOutcome ?? why));
    member.trace("spawn_left", { name: member.name, why, usage: member.agent?.usage() ?? NO_USAGE });
    this.say(member.name, `left the game (${why})`);
    for (const w of [...member.waiters]) w.done("you are leaving the game");
    // A failed part's re-plan once it is out of the game (its name free again, beside its chest).
    if (pending?.replan) this.maybeReplan(member);
    const parent = member.parent ? this.find(member.parent.name) : undefined;
    if (parent) {
      this.refreshGive(parent);
      // A parent waiting for this one: it ended, and nothing more will come from it.
      for (const w of [...parent.waiters]) if (w.taskId === member.parent?.taskId && (!w.names || w.names.some((n) => same(n, member.name)))) w.done("news");
    }
  }

  /** The sub-agent's connection ended without leave(): kicked, or the server went. */
  private gone(member: Member, reason: string): void {
    if (member.state === "ended" || member.gone) return;
    member.gone = `left the game: ${reason}`;
    member.trace("spawn_gone", { name: member.name, reason });
    if (!member.reported && !member.closing && !this.stopping && member.parent) {
      member.endOutcome = member.gone.slice(0, 200);
      member.reported = true;
      this.deliver({ to: member.parent.name, taskId: member.parent.taskId, from: member.name, kind: "left", text: `${member.name} left the game (${reason}) before its task "${member.task?.goal ?? ""}" ended; the task stays open in its queue (a re-plan decides what becomes of the part).` });
      member.endText ??= `${member.name} left the game (${reason}) before its part ended.`;
      this.maybeReplan(member);
    }
    member.gearWork?.abort(member.gone);
    member.agent?.stop(member.gone);
  }

  /** Every half second while sub-agents work: their deaths, for their parents. */
  private startDeathWatch(): void {
    if (this.deathTimer) return;
    this.deathTimer = setInterval(() => {
      if (Date.now() - this.lastCarriedAt >= 60_000) {
        this.lastCarriedAt = Date.now();
        for (const m of this.members) {
          if (m.depth === 0 || m.state !== "working" || !m.body) continue;
          try {
            const total = Object.values(m.body.snapshot().inventory).reduce((a, b) => a + b, 0);
            const kept = [...(this.carried.get(m.name.toLowerCase()) ?? []), total].slice(-11);
            this.carried.set(m.name.toLowerCase(), kept);
            if (kept.length === 11) this.carriedGrowth.set(m.name.toLowerCase(), Math.max(...kept.slice(1)) - kept[0]);
          } catch {
            // not readable now
          }
        }
      }
      for (const m of this.members) {
        if (m.depth === 0 || m.state !== "working" || !m.body || !m.parent || m.leaving) continue;
        try {
          const events = m.body.eventsSince(m.cursor);
          m.cursor = m.body.eventCursor();
          for (const e of events) {
            if (e.type !== "death") continue;
            m.deaths += 1;
            const carried = carryingText(e.carried);
            this.deliver({
              to: m.parent.name,
              taskId: m.parent.taskId,
              from: m.name,
              kind: "death",
              text: `${m.name} died at (${Math.floor(e.position.x)}, ${Math.floor(e.position.y)}, ${Math.floor(e.position.z)}) in ${e.dimension}, carrying ${carried}; it respawns (its bed, else the world spawn) and goes on with its task.`
            });
          }
        } catch (error) {
          m.trace("spawn_error", { where: "death watch", error: String(error) });
        }
      }
    }, this.options.pollMs ?? 500);
    this.deathTimer.unref?.();
  }

  /** Whom a member's body may hand items to: its base and its family; own1: anyone when every player is an owner. */
  private giveList(member: Member): string[] | null {
    const family = [
      ...(member.parent ? [member.parent.name] : []),
      ...this.members.filter((m) => m.parent && same(m.parent.name, member.name) && m.state !== "ended").map((m) => m.name)
    ];
    return member.everyone ? null : [...new Set([...member.giveBase, ...family])];
  }

  private refreshGive(member: Member): void {
    try {
      // Through the watched body (watched): it adds the family to the base.
      member.body?.allowGiveTo?.(member.everyone ? null : member.giveBase);
    } catch (error) {
      member.trace("spawn_error", { where: "give list", error: String(error) });
    }
  }

  // ---- text ----

  /** "at (x, y, z) in overworld, 40 m NE of you, health 18, carrying ...". */
  private whereText(member: Member, from: Member): string {
    try {
      const s = member.body?.snapshot();
      if (!s) return "";
      const here = from.body?.snapshot();
      const off = here && here.dimension === s.dimension ? relativeTo(here.position, s.position).text : null;
      const rel = off === "here" ? ", where you are" : off ? `, ${off} of you` : here ? ", in another dimension than you" : "";
      return `at (${Math.floor(s.position.x)}, ${Math.floor(s.position.y)}, ${Math.floor(s.position.z)}) in ${s.dimension}${rel}, health ${Math.round(s.health)}, carrying ${carryingText(s.inventory)}`;
    } catch {
      return "(where it is cannot be read now)";
    }
  }

  /** For a sub-agent: where its parent is from it. */
  private whereOf(parent: Member, from: Member): string {
    try {
      const p = parent.body?.snapshot();
      const me = from.body?.snapshot();
      if (!p) return "";
      const off = me && me.dimension === p.dimension ? relativeTo(me.position, p.position).text : null;
      const rel = off === "here" ? ", where you are" : off ? `, ${off} of you` : ` in ${p.dimension}`;
      return `${parent.name} is at (${Math.floor(p.position.x)}, ${Math.floor(p.position.y)}, ${Math.floor(p.position.z)})${rel}.`;
    } catch {
      return "";
    }
  }

  private doingText(m: Member): string {
    const status = m.agent?.status();
    const task = status?.task;
    if (!task) return status?.state === "ended" ? "stopped" : "starting";
    const steps = m.tasks?.get(task.id)?.steps ?? [];
    const at = steps.findIndex((st) => st.status !== "done");
    const step = steps.length === 0 ? "no plan yet" : at === -1 ? `all ${steps.length} plan steps done` : `plan step ${at + 1} of ${steps.length}: ${steps[at].title}`;
    const progress = this.progress(m);
    return task.id === m.task?.id ? `${step}${progress ? ` (${progress.text})` : ""}` : `an owner's task "${task.goal.slice(0, 80)}"`;
  }

  /**
   * How a sub-agent's current plan step goes: how long it has been on it, and its programs there.
   * `stuck` when it has been on the step 10 minutes or more with 5 programs or more, most of them
   * failed or with nothing added to what it carries: in q3's first split run a sub-agent was stuck in
   * one spot for 27 minutes (32 programs ended "stuck") while its parent waited in wait_agents, 1,667 s.
   */
  private progress(m: Member): { text: string; stuck: boolean } | null {
    const task = m.agent?.status().task;
    if (!task || task.id !== m.task?.id) return null;
    const steps = m.tasks?.get(task.id)?.steps ?? [];
    const at = steps.findIndex((st) => st.status !== "done");
    if (at === -1) return null;
    const since = [...steps.slice(0, at)].reverse().find((st) => st.verifiedAt)?.verifiedAt;
    const from = since ? Date.parse(since) : m.startedAt;
    const minutes = Math.max(0, Math.round((Date.now() - from) / 60_000));
    const tries = steps[at].tries;
    const failed = tries ? tries.errors + tries.timeouts + tries.interrupted : 0;
    const text = `on this step for ${minutes} min${tries && tries.programs > 0 ? `, ${tries.programs} programs, ${failed} of them failed${tries.failures.length > 0 ? `, the latest: ${tries.failures[tries.failures.length - 1].what.slice(0, 80)}` : ""}` : ""}`;
    const stuck = minutes >= (this.options.stuckMinutes ?? 10) && !!tries && tries.programs >= 5 && (failed * 2 >= tries.programs || (this.carriedGrowth.get(m.name.toLowerCase()) ?? Infinity) <= 0);
    return { text, stuck };
  }

  private statusLine(m: Member, from: Member): string {
    const goal = `on "${m.task?.goal ?? ""}"`;
    if (m.state === "joining") return `${m.name} (depth ${m.depth}) ${goal}: joining the game`;
    const calls = m.agent ? `; ${m.agent.usage().llmCalls} model calls` : "";
    const deaths = m.deaths > 0 ? `, ${m.deaths} death${m.deaths === 1 ? "" : "s"}` : "";
    const owner = m.parent && !same(m.parent.name, from.name) ? `${m.parent.name}'s, ` : "";
    const stuck = m.stuck ? `; shown stuck ${m.stuck.notices} time${m.stuck.notices === 1 ? "" : "s"} in a row` : "";
    return `${m.name} (depth ${m.depth}, ${owner}${goal}): working ${duration(Date.now() - m.startedAt)}, ${this.doingText(m)}${stuck}; ${this.whereText(m, from)}${calls}${deaths}`;
  }

  private endedLine(m: Member): string {
    return `${m.name} (depth ${m.depth}) on "${m.task?.goal ?? ""}": ended, ${m.endOutcome ?? "gone"}; not in the game now`;
  }

  private parentLine(ctx: Context): string {
    if (!ctx.parent) return "";
    const parent = this.find(ctx.parent.name);
    const where = parent?.body ? this.whereOf(parent, ctx.member) : "";
    return `${ctx.parent.name}, on "${ctx.parent.goal}". ${where}`.trim();
  }

  private familyText(ctx: Context): string {
    const children = this.childrenOf(ctx).map((c) => `${c.name}${c.state === "ended" ? " (ended)" : ""}`);
    return `${ctx.parent ? `Your parent is ${ctx.parent.name}. ` : ""}${children.length > 0 ? `Your sub-agents for this task: ${children.join(", ")}.` : "You have no sub-agents for this task."}`;
  }

  private say(who: string, line: string): void {
    try {
      this.options.say?.(who, line);
    } catch {
      // the console is no reason to fail
    }
  }

  /** A write to a shared file that must not throw into a tool or a timer (a busy lock): traced, null. */
  private safely<T>(member: Member, where: string, fn: () => T): T | null {
    try {
      return fn();
    } catch (error) {
      member.trace("spawn_error", { where, error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }
}
