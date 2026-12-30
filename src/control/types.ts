/**
 * What the control service (src/control/server.ts) sends and takes: the one description of it.
 * The dashboard (pipeline/ui/src/agents/) imports these types as they are, the way its planner
 * view is typed from the planner's OpenAPI document, so a field renamed here is a compile error
 * there. This file therefore uses nothing of Node and imports only the overlay's types
 * (src/overlay/state.ts, Node-free as well, and bundled by the UI): the UI's compiler reads it.
 */

import type { OverlayState } from "../overlay/state";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Model use: calls and tokens; dollars where the model has a price (null: none of it priced). */
export interface UsageView {
  llmCalls: number;
  /** Every input token, the cached ones included (as the loop's own token limit counts them). */
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  dollars: number | null;
  /** Tokens of calls whose model had no price, so not in `dollars`. */
  unpricedTokens: number;
}

/** A step of the task's plan as the plan file has it. */
export interface PlanStepView {
  title: string;
  status: string;
  /** The step's condition as JSON text, when it has one. */
  doneWhen: string | null;
  verified: boolean;
  lastCheck: string | null;
  note: string | null;
  programs: number;
  failedPrograms: number;
}

export interface TaskView {
  id: string;
  goal: string;
  priority: string;
  state: string;
  addedBy: string;
  addedAt: string;
  startedAt: string | null;
  endedAt: string | null;
  outcome: string | null;
  board: string | null;
}

export type AgentState = "joining" | "starting" | "working" | "idle" | "order" | "ended" | "gone";

/** One agent of the process, as the service saw it at `updatedAt`. */
export interface AgentView {
  name: string;
  /** A root is an agent the CLI started (a --bot); a sub-agent was started by a task (src/brain/spawn). */
  role: "root" | "sub";
  depth: number;
  parent: string | null;
  /** For a sub-agent: the goal its parent gave it. */
  spawnGoal: string | null;
  state: AgentState;
  /** Whether its bot could be read at the last look (false: not joined yet, left, or the connection is gone). */
  online: boolean;
  position: Vec3 | null;
  dimension: string | null;
  health: number | null;
  food: number | null;
  /** Item name to the count over inventory, hotbar, armour and off-hand. */
  inventory: Record<string, number>;
  /** The task it works on now. */
  task: TaskView | null;
  /** That task's plan; null when it has none yet. */
  plan: { steps: PlanStepView[]; current: number | null; criterion: string | null; summary: string | null } | null;
  /** The open tasks of its queue (waiting, set aside, stopped), and the latest ended ones. */
  queue: TaskView[];
  usage: UsageView;
  /** The model it works with (from its loop's start), e.g. "openai:gpt-6-luna". */
  model: string | null;
  /** Its trace file, for the whole record. */
  traceFile: string | null;
  /**
   * ov1: the overlay's state (hotbar, held slot, armour, off-hand, goal, step, program, mc call,
   * reflexes) from every record of its trace so far; the page applies the streamed records after
   * `overlay.seq` on top (src/overlay/state.ts).
   */
  overlay: OverlayState;
  updatedAt: number;
}

/**
 * One record of an agent's trace, as the service keeps it for the dashboard: long texts cut
 * (the system prompt left out), so the full record stays in the trace file.
 */
export interface TraceEventView {
  /** Goes up by one with every record the service sees, over all agents of the process. */
  seq: number;
  /** Epoch ms. */
  at: number;
  agent: string;
  type: string;
  data: Record<string, unknown>;
}

/** nav1: one image the fortress search's navigator showed the model at a decision. */
export interface NavImageView {
  /** What it is, as the navigator named it to the model: "the view north", "the sketch (north up, 160 blocks across)". */
  what: string;
  /** The PNG's size and render time from the brain_navigate record (null: not said). */
  bytes: number | null;
  renderMs: number | null;
  /**
   * Whether the service holds the image now: GET /control/agents/<name>/decisions/<id>/images/<index>
   * (the latest decisions' images only; the trace file has them all).
   */
  kept: boolean;
}

/**
 * nav1: one decision of the fortress search's navigator (src/brain/navigator.ts), from the agent's
 * brain_navigate and brain_navigate_images records and the search's own line on it: what the model
 * was shown and what it chose. The navigator's `n` starts again with each brain loop; `id` is the
 * service's own and unique in the process.
 */
export interface NavDecisionView {
  id: number;
  agent: string;
  /** The navigator's count of its decisions. */
  n: number | null;
  /** Epoch ms, when the service read it. */
  at: number;
  /** Why the search asked: start, leg end, dead end, ... */
  why: string;
  turn: number | null;
  taskId: string | null;
  /** Where the bot stood, read from the state text. */
  position: Vec3 | null;
  /** The state text the model read (where, how long, the ground searched before each way). */
  state: string | null;
  /** The options as the model read them ("A: open floor 68 off south-east ..."). */
  options: string[];
  /** What the search's own rule would have taken. */
  defaultChoice: string | null;
  /** The model's answer (its choose call); null when it gave none. */
  answer: { choice: string; how: string; reason: string } | null;
  /** The option's label the answer names ("B"), null for a compass direction or no answer. */
  chosenOption: string | null;
  /** The call failed (the search's own rule decided). */
  error: string | null;
  /** The model's text when it answered without the tool. */
  text: string | null;
  ms: number | null;
  usage: { inputTokens: number; cachedInputTokens: number; outputTokens: number } | null;
  images: NavImageView[];
  /** The search's own line on the decision (fortress_search "decision (...) at ...: ... the model: ..."). */
  searchLine: string | null;
}

/**
 * A structure an agent asked for, was given or builds. Fed by trace records whose type starts with
 * `build_` (rounds w3 and w4 write them): `build_request` (what was asked, preset, where),
 * `build_generated` (the job, the size, the file), `build_start` (origin, steps, the bill),
 * `build_progress` (step of steps), `build_end` (the report). Each record names its structure by
 * `id` (else `structure`, else `name`); the service keeps the latest of each field.
 */
export interface StructureView {
  id: string;
  agent: string;
  name: string | null;
  /** The type of the latest record without `build_`: request, generated, start, progress, end, ... */
  status: string;
  preset: string | null;
  origin: Vec3 | null;
  size: Vec3 | null;
  progress: { done: number; total: number } | null;
  /** Item to count, when a record carried the bill of materials. */
  bill: Record<string, number> | null;
  /** Where the result came from: a /v1 job id or a file. */
  source: string | null;
  /** What the latest record said beside the known fields, short. */
  detail: string | null;
  updatedAt: number;
}

/** A /v1 request's template (the pipeline's inference service): what to ask for when the agent requests a structure (w4). */
export interface BuildPreset {
  name: string;
  prompt: string;
  labels: string[];
  /** Block ids the drafter should prefer; empty leaves it free. */
  palette: string[];
  /** The draft region in blocks. */
  size: Vec3;
}

/** One set of prices, in dollars per million tokens. */
export interface PriceTier {
  input: number;
  cachedInput: number;
  output: number;
  /**
   * llm1: tokens written to the prompt cache (Anthropic's 5-minute writes are 1.25x input; OpenAI
   * bills writes from GPT-5.6). Unset: a written token costs as input, as before.
   */
  cacheWrite?: number;
}

/** A model's prices, in dollars per million tokens. */
export interface ModelPrice extends PriceTier {
  /**
   * llm5: the prices of a call whose prompt (all its input tokens, the cached ones too) is over LONG_PROMPT_TOKENS
   * (src/stats/types.ts), for a model whose provider charges such a call more. Unset: every call at the prices above.
   */
  long?: PriceTier;
}

/** The settings file (`<BRAIN_MEMORY_DIR>/settings.json`), as the dashboard writes it. */
export interface ControlSettings {
  version: 1;
  agents: {
    /** BRAIN_MULTIAGENT: tasks may start sub-agents. */
    multiagent: boolean;
    /** BRAIN_MAX_AGENTS, 2 to 16: agents in the game at once in a process, roots and sub-agents. */
    maxAgents: number;
    /** BRAIN_MAX_DEPTH, 1 to 5. */
    maxDepth: number;
    /** BRAIN_MAX_SPAWNS_PER_TASK, 1 to 20. */
    maxSpawnsPerTask: number;
    /** MC_PERCEPTION: "open", "vanilla", or a profile with options ("vanilla:images=on"). */
    perception: string;
    /**
     * BUILD_PLACE: "vanilla", a build placed as a player places it (walks there, climbs, clicks), or
     * "remote", every cell within the radius placed from where the bot stands, in its exact state.
     */
    buildPlace: "vanilla" | "remote";
    /** BUILD_PLACE_RADIUS, 8 to 64: how far "remote" places from the bot. */
    buildPlaceRadius: number;
    /**
     * BUILD_SUPPLY: "chests", a build takes from the chests near and says what none holds, or
     * "given", for tests of building: what no chest holds is given by command (w6).
     */
    buildSupply: "chests" | "given";
    /** BRAIN_JOIN: "spawn", a sub-agent joins at the world spawn, or "parent", beside its parent (the eval only, w6). */
    join: "spawn" | "parent";
  };
  /** A hard limit over every model call of `npm run agent` and the pipeline, counted since the last reset (eval runs not: 6v); null: none. */
  budget: { maxTokens: number | null; maxDollars: number | null };
  /** By model name without the provider ("gpt-6-luna"). */
  prices: Record<string, ModelPrice>;
  buildPresets: BuildPreset[];
}

export type SettingSource = "flag" | "env" | "file" | "default";

/** One agent setting as this process started with it, and where that value came from. */
export interface EffectiveSetting {
  key: keyof ControlSettings["agents"];
  value: string;
  from: SettingSource;
  /** The variable that set it, when `from` is env or file (the file's value goes in under that name). */
  variable: string;
}

export interface SettingsView {
  file: string;
  /** Whether the file exists; without it the defaults below are what a save would write. */
  exists: boolean;
  saved: ControlSettings;
  /** What the running agents use; null when no agent runs in this process. */
  effective: EffectiveSetting[] | null;
  /** The bounds the service checks, for the form. */
  bounds: Record<"maxAgents" | "maxDepth" | "maxSpawnsPerTask" | "buildPlaceRadius", { min: number; max: number }>;
  readOnly: boolean;
}

export interface UsageByModel {
  calls: number;
  inputTokens: number;
  cachedInputTokens: number;
  /** llm1: of the input, written to the prompt cache; absent while no call reported a write. */
  cacheWriteTokens?: number;
  outputTokens: number;
  dollars: number | null;
}

/**
 * Who a model call was for (w9): an agent's own loop, its planning step (sub-agents), a design it
 * asked /v1 for, or the build pipeline's composer (a settlement) and drafter (a building).
 *
 * 6v: "eval" is every call of an eval run (its agents, sub-agents, planning step and designs). It
 * is in the statistics only: the owner's limit neither counts it nor stops it (the owner's word,
 * 2026-11-22, translated: "Only in the statistics").
 */
export type UsageKind = "agent" | "planning" | "design" | "composer" | "drafter" | "eval" | "other";

export interface UsageSource {
  kind: UsageKind;
  /** The agent's name, the settlement's, or the plot's key. */
  who: string;
  /** A building's key ("<plan id>/<plot key>", or "design/<name>"): its calls are summed under it too. */
  building?: string;
  /** How the building is shown ("cottage-one (building)"). */
  label?: string;
}

/** One row of the usage overview: a source or a building, its total and by model. */
export interface UsageRow {
  key: string;
  kind: UsageKind;
  who: string;
  label: string;
  total: UsageByModel;
  byModel: Record<string, UsageByModel>;
}

/** A part of the ledger summed: calls, tokens (input with the cached ones, plus output) and dollars. */
export type UsageTotal = Omit<UsageByModel, "dollars"> & { dollars: number; tokens: number; unpricedTokens: number };

/** One minute of the ledger: every call, and of them the eval runs' (6v). */
export interface UsageMinute {
  calls: number;
  tokens: number;
  cachedInputTokens: number;
  dollars: number;
}

/** The dashboard's usage tab (w9): the owner's ledger since the last reset, every source in it. */
export interface UsageReport {
  since: string;
  now: string;
  limits: ControlSettings["budget"];
  exhausted: string | null;
  /** 6v: every call since the reset, the eval runs' included (`limited` plus `eval`). */
  total: UsageTotal;
  /** 6v: what the owner's limit counts and is checked against: the agents and the build pipeline. */
  limited: UsageTotal;
  /** 6v: the eval runs: in the statistics, never under the limit. */
  eval: UsageTotal;
  /** Every call by model, the eval runs' included. */
  byModel: Record<string, UsageByModel>;
  /** 6v: the eval runs' part of `byModel`. */
  evalByModel: Record<string, UsageByModel>;
  /** By who made the calls; an eval run's rows have kind "eval". */
  bySource: UsageRow[];
  byBuilding: UsageRow[];
  /** Per minute (UTC, "YYYY-MM-DDTHH:MM"), oldest first, the minutes with calls only: every call, and `eval` the eval runs' part. */
  timeline: Array<UsageMinute & { minute: string; eval: UsageMinute }>;
  ledgerFile: string;
}

export interface BudgetView {
  limits: ControlSettings["budget"];
  /** Over every process since the last reset (the ledger file): what the limit counts, the agents and the pipeline. */
  spent: { since: string; tokens: number; dollars: number; unpricedTokens: number; byModel: Record<string, UsageByModel> };
  /** 6v: the eval runs since the last reset, in the same ledger: counted apart, never limited. */
  eval: { calls: number; tokens: number; dollars: number; unpricedTokens: number };
  /** This process alone. */
  process: { tokens: number; dollars: number; unpricedTokens: number; byModel: Record<string, UsageByModel> };
  /** Why no model call may be made now, or null. */
  exhausted: string | null;
  /** Models in use that have no price while a dollar limit is set. */
  unpricedModels: string[];
  ledgerFile: string;
}

/** What a process with a control service is (w7b): `npm run agent`, one eval run, `npm run control`. */
export type ProcessKind = "agent" | "eval" | "control";

/** A Minecraft server: its address, and the pool's number when it is one of the pool's (1 to MAX_SERVERS, src/server/pool.ts). */
export interface ServerRef {
  host: string;
  port: number;
  pool: number | null;
  /** "server 9 (127.0.0.1:25573)", or the address alone. */
  label: string;
}

export interface ProcessView {
  /** The process's id in the registry (null: not registered, CONTROL_PORT=off or a test). */
  id: string | null;
  kind: ProcessKind;
  /** What it runs in a few words: "npm run agent: Bot1, Bot2", "eval s1-wood/brain, run 2". */
  label: string;
  serverRef: ServerRef | null;
  pid: number;
  startedAt: number;
  /** The server the agents play on, e.g. "server 5 (127.0.0.1:25569)". */
  server: string | null;
  world: string | null;
  model: string | null;
  plannerModel: string | null;
  perception: string | null;
  /** The sub-agent settings in one line. */
  spawn: string | null;
  /** The planner (of the build pipeline) this service passes /api to. */
  plannerUrl: string;
  readOnly: boolean;
}

/** GET /control/state, and the first `state` event of every stream. */
export interface ControlState {
  version: 1;
  process: ProcessView;
  agents: AgentView[];
  structures: StructureView[];
  budget: BudgetView;
  settings: SettingsView;
  /** The latest trace record's seq: a stream opened with `since` this value misses nothing. */
  lastSeq: number;
  /** nav1: the navigator's decisions of every agent, oldest first (a service before nav1 sends none). */
  decisions?: NavDecisionView[];
  /** ctl4: the team's board (src/brain/team/board.ts) when the process runs a team; null for one agent, absent before ctl4. */
  board?: BoardView | null;
}

/** A task of the team's board, as `npm run agent -- --list` describes it. */
export interface BoardTaskView {
  /** "b1", "b2", ... */
  id: string;
  goal: string;
  state: "open" | "claimed" | "done" | "given_up" | "cancelled";
  postedBy: string;
  /** Who hears how it ended (the owner who gave it; for a part, the agent that shared it). */
  for: string;
  postedAt: string;
  /** For a part an agent shared: the task it is a part of. */
  parent: string | null;
  claimedBy: string | null;
  claimedAt: string | null;
  /** When the claimer last said it is alive; a claim not renewed for `claimStaleMs` is free for another. */
  renewedAt: string | null;
  /** A claim renewed within `claimStaleMs` when the board was read; false: free for another agent to take. */
  fresh: boolean;
  endedAt: string | null;
  outcome: string | null;
  summary: string | null;
  /** Agents whose claim ended without it done: they do not take it again. */
  tried: string[];
}

/** What an agent of the team last said of itself on the board. */
export interface BoardMemberView {
  name: string;
  seenAt: string;
  doing: string | null;
  dimension: string | null;
  position: Vec3 | null;
  health: number | null;
}

/** The team's board (ctl4). */
export interface BoardView {
  /** The team: this process's bots and teammates elsewhere. */
  team: string[];
  /** Open and claimed first, then the ended ones the board keeps (40 at most), each in the order posted. */
  tasks: BoardTaskView[];
  /** Open tasks past the 100 shown. */
  moreOpen: number;
  members: BoardMemberView[];
  /** The board's own revision: it changes with every write. */
  revision: number;
  claimStaleMs: number;
}

/** The events of GET /control/events (Server-Sent Events, the `event:` field names them). */
export interface ControlEvents {
  state: ControlState;
  agent: AgentView;
  trace: TraceEventView;
  /** nav1: a decision, new or changed (its images came, the search's line on it): replaces the one of its id. */
  decision: NavDecisionView;
  structure: StructureView;
  budget: BudgetView;
  settings: SettingsView;
  /** ctl4: the team's board, whole, whenever it changed. */
  board: BoardView;
}

/**
 * One file in the registry directory (src/control/registry.ts): a live process with a control
 * service. Written once the service listens, removed when it stops.
 */
export interface RegistryEntry {
  version: 1;
  id: string;
  pid: number;
  /** The machine's name: an entry from another machine (a shared home) is never checked or removed. */
  hostname: string;
  /** ct44: the machine's own id where it has one; it decides before the name, which a network can change. */
  machine?: string;
  port: number;
  kind: ProcessKind;
  label: string;
  server: ServerRef | null;
  /** The checkout it runs from; the settings file it reads is in that checkout's memory. */
  checkout: string;
  startedAt: number;
}

/** One agent of a process, in a line: for the overview. */
export interface AgentSummary {
  name: string;
  role: "root" | "sub";
  depth: number;
  state: AgentState;
  online: boolean;
  /** The running task's goal. */
  task: string | null;
  /** The plan's current step. */
  step: string | null;
  position: Vec3 | null;
  dimension: string | null;
  usage: UsageView;
}

/** GET /control/summary: a process in a few lines, cheap enough to ask every two seconds. */
export interface ProcessSummary {
  id: string | null;
  kind: ProcessKind;
  label: string;
  server: ServerRef | null;
  pid: number;
  startedAt: number;
  agents: AgentSummary[];
  /** All its agents' together. */
  usage: UsageView;
  /** The newest trace record's time; null before the first. */
  lastActivity: number | null;
  readOnly: boolean;
}

/** A process the registry lists, as the page's own service sees it. */
export interface PeerView {
  entry: RegistryEntry;
  /** The page's own process. */
  self: boolean;
  /** Its summary now, or the last one it gave while it does not answer. */
  summary: ProcessSummary | null;
  answering: boolean;
  /** Why it does not answer ("busy: no answer within 1.5 s"). */
  problem: string | null;
}

/** GET /control/peers. */
export interface PeersView {
  /** The page's own process's id (null when it is not registered). */
  self: string | null;
  processes: PeerView[];
  /** Where the registry is. */
  registry: string;
}

/** PUT /control/settings answers with this. */
export interface SettingsSaved {
  settings: SettingsView;
  /** What took effect at once: the budget and the prices. */
  live: string[];
  /** What the next `npm run agent` reads: the agent settings and the presets. */
  nextStart: string[];
}

/** An error's body: what went wrong, in words. */
export interface ControlError {
  detail: string;
}
