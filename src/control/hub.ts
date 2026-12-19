import type { AgentStatus } from "../brain/agent";
import type { BrainBody } from "../brain/brainBody";
import type { Priority, QueuedTask, TaskQueue } from "../brain/tasks/queue";
import type { TaskStore } from "../brain/tasks/store";
import { applyRecord, emptyOverlay, type OverlayState } from "../overlay/state";
import { costOf, type Budget } from "./budget";
import { NavDecisions } from "./navDecisions";
import { CLAIM_STALE_MS, type BoardTask, type Member } from "../brain/team/board";
import type { BoardMemberView, BoardTaskView, BoardView } from "./types";
import type { AgentState, AgentSummary, AgentView, ControlEvents, ControlState, NavDecisionView, PlanStepView, ProcessSummary, ProcessView, SettingsView, StructureView, TaskView, TraceEventView, UsageView, Vec3 } from "./types";

/**
 * What the dashboard sees of the agent process, kept up to date from two sources:
 *
 * - **the trace**: every record an agent writes goes through `tap` beside its TraceWriter (the
 *   same records, nothing more): model calls and their tokens, tool calls, chat lines, tasks,
 *   sub-agents, the board, and later the build records; nav1: the fortress search's navigator
 *   decisions with their images (src/control/navDecisions.ts);
 * - **a look at each agent** every `pollMs`: its bot (where, health, food, inventory), its task
 *   and plan step (its own TaskStore, the one the loop writes), and its queue file (28c3: read off the
 *   event loop, its last answer used while a read is under way: TaskQueue.looked).
 *
 * Only what the owner sees: the agents' own perception does not change, the dashboard is no part
 * of what they observe. Every change goes out to the listeners (the server's streams).
 */

/** The agent a root is: what the dashboard asks of it. */
export interface RootAgent {
  status(): AgentStatus;
  /** TaskAgent.addTask: the task and whether it was new (an eval's agent is typed loosely, so unknown here). */
  addTask(input: { goal: string; priority?: Priority; by?: string }): unknown;
}

export interface RootSource {
  name: string;
  body: BrainBody;
  tasks: TaskStore;
  queue: TaskQueue;
  agent: RootAgent;
  traceFile?: string | null;
}

/** The hive's own account of its sub-agents (Hive.subAgents). */
export interface HiveSource {
  subAgents(): Array<{ name: string; depth: number; parent: string; goal: string; state: string; outcome: string | null }>;
}

/** The team's board as the hub needs it (TeamBoard of src/brain/team/board.ts). */
export interface BoardSource {
  list(): BoardTask[];
  members(): Member[];
  revision(): number;
  post(input: { goal: string; by: string }): { task: BoardTask; added: boolean };
  cancel(id: string, by: string): BoardTask | null;
  /**
   * The tasks, members and revision from one read of the file. 28c4: TeamBoard's is the look off the event loop (the file
   * as last read, one read under way at most; this process's own change at once).
   */
  snapshot?(): { tasks: BoardTask[]; members: Member[]; revision: number };
}

/** Open tasks of the board shown at most; the rest are counted. */
const MAX_BOARD_OPEN = 100;

export interface HubOptions {
  budget: Budget;
  settings: () => SettingsView;
  /** How often each agent is looked at. Default 1 s. */
  pollMs?: number;
  /** Records kept per agent for the dashboard; the trace file has them all. Default 600. */
  keepPerAgent?: number;
  now?: () => number;
}

type Listener = <K extends keyof ControlEvents>(event: K, data: ControlEvents[K]) => void;

interface Entry {
  name: string;
  role: "root" | "sub";
  depth: number;
  parent: string | null;
  spawnGoal: string | null;
  body: BrainBody | null;
  tasks: Pick<TaskStore, "get"> | null;
  queue: TaskQueue | null;
  agent: RootAgent | null;
  traceFile: string | null;
  usage: UsageView;
  model: string | null;
  events: TraceEventView[];
  last: string;
  view: AgentView | null;
  /** ov1: the overlay's state from every record so far (src/overlay/state.ts). */
  overlay: OverlayState;
}

/** Longest text kept in a record for the dashboard. */
export const MAX_TEXT = 3000;
const MAX_LIST = 60;
const MAX_DEPTH = 6;
/** Fields left out (the system prompt, the same in every run, is 40,000 characters). */
const LEFT_OUT: Record<string, string[]> = { brain_start: ["system"], director_start: ["system"] };
/** Records with a model call's usage, and where its model comes from. */
const USAGE_RECORDS = new Set(["brain_llm", "director_llm", "talk_turn", "spawn_plan"]);
/**
 * ov1: the overlay's frequent records (src/overlay/recorder.ts). They go into the agent's overlay
 * state and out on the stream, but are not kept among its records: a dig's hotbar and mc-call
 * records would push the model calls out of the 600 kept. The state's snapshot covers a reconnect.
 */
export const OVERLAY_ONLY = new Set(["hotbar", "held", "equipment", "vitals", "mc_call"]);
/** Records after which an agent is looked at again at once, not at the next poll. */
const LOOK_AGAIN = new Set([...USAGE_RECORDS, "brain_tool", "agent_task_start", "agent_task_end", "agent_task_added", "agent_task_interrupt", "agent_idle_start", "agent_order_start", "agent_order_end", "spawn_joined", "spawn_left", "spawn_gone", "brain_end"]);

/**
 * nav1: the navigator's images (base64 PNGs, tens of kilobytes each) are not kept among the records
 * nor streamed with them: the Navigator tab shows them from the decisions (GET .../decisions/<id>/images/<i>).
 */
function withoutImages(type: string, data: Record<string, unknown>): Record<string, unknown> {
  if (type !== "brain_navigate_images" || !Array.isArray(data.images)) return data;
  const images = data.images.map((im: unknown) => {
    const o = (typeof im === "object" && im !== null ? im : {}) as Record<string, unknown>;
    const b64 = typeof o.pngBase64 === "string" ? o.pngBase64 : "";
    return { ...o, pngBase64: `[a PNG of ${b64.length.toLocaleString("en-US")} base64 characters: in the Navigator tab and the trace file]` };
  });
  return { ...data, images };
}

/** A copy of a record's data with long texts and lists cut, for the dashboard. */
export function trimForView(type: string, raw: Record<string, unknown>): Record<string, unknown> {
  const data = withoutImages(type, raw);
  const drop = new Set(LEFT_OUT[type] ?? []);
  const cut = (v: unknown, depth: number): unknown => {
    if (typeof v === "string") return v.length > MAX_TEXT ? `${v.slice(0, MAX_TEXT)}… [${(v.length - MAX_TEXT).toLocaleString("en-US")} more characters in the trace file]` : v;
    if (typeof v !== "object" || v === null) return v;
    if (depth >= MAX_DEPTH) return "[…]";
    if (Array.isArray(v)) {
      const head = v.slice(0, MAX_LIST).map((x) => cut(x, depth + 1));
      return v.length > MAX_LIST ? [...head, `… ${v.length - MAX_LIST} more in the trace file`] : head;
    }
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, cut(x, depth + 1)]));
  };
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (drop.has(key)) out[key] = `[left out here: ${typeof value === "string" ? `${value.length.toLocaleString("en-US")} characters` : "see"} the trace file]`;
    else out[key] = cut(value, 1);
  }
  return out;
}

const noUsage = (): UsageView => ({ llmCalls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, dollars: 0, unpricedTokens: 0 });

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

function vec(v: unknown): Vec3 | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  return typeof o.x === "number" && typeof o.y === "number" && typeof o.z === "number" ? { x: o.x, y: o.y, z: o.z } : null;
}

function taskView(t: QueuedTask): TaskView {
  return { id: t.id, goal: t.goal, priority: t.priority, state: t.state, addedBy: t.addedBy, addedAt: t.addedAt, startedAt: t.startedAt ?? null, endedAt: t.endedAt ?? null, outcome: t.outcome ?? null, board: t.board ?? null };
}

const OPEN_STATES = new Set(["waiting", "running", "set_aside", "stopped"]);
/** Ended tasks shown in an agent's queue, newest last. */
const ENDED_SHOWN = 5;

export class ControlHub {
  private readonly entries = new Map<string, Entry>();
  private readonly structures = new Map<string, StructureView>();
  /** nav1: the navigator's decisions of every agent, with the latest ones' images. */
  private readonly decisions: NavDecisions;
  private readonly listeners = new Set<Listener>();
  private hive: HiveSource | null = null;
  /** ctl4: the team's board and its names; what was last sent of it. */
  private board: { source: BoardSource; team: string[] } | null = null;
  private boardSeen: string | null = null;
  private seq = 0;
  private timer: NodeJS.Timeout | null = null;
  private budgetTimer: NodeJS.Timeout | null = null;
  private readonly now: () => number;
  private readonly keep: number;
  private processInfo: ProcessView;
  private readonly unsubscribeBudget: () => void;
  private readonly soon = new Set<string>();
  private lastActivity: number | null = null;
  private soonTimer: NodeJS.Timeout | null = null;

  constructor(private readonly options: HubOptions) {
    this.now = options.now ?? Date.now;
    this.keep = options.keepPerAgent ?? 600;
    this.decisions = new NavDecisions(this.now);
    this.processInfo = { id: null, kind: "agent", label: "", serverRef: null, pid: process.pid, startedAt: this.now(), server: null, world: null, model: null, plannerModel: null, perception: null, spawn: null, plannerUrl: "", readOnly: false };
    // The budget's own changes (every call adds to it) go out at most once a second.
    this.unsubscribeBudget = options.budget.onChange(() => {
      if (this.budgetTimer) return;
      this.budgetTimer = setTimeout(() => {
        this.budgetTimer = null;
        this.emit("budget", this.options.budget.view());
      }, 1000);
      this.budgetTimer.unref?.();
    });
  }

  setProcess(info: Partial<ProcessView>): void {
    this.processInfo = { ...this.processInfo, ...info };
  }

  /** A root agent of this process (one per --bot). */
  addRoot(source: RootSource): void {
    const e = this.entry(source.name, "root");
    Object.assign(e, { role: "root", depth: 0, parent: null, body: source.body, tasks: source.tasks, queue: source.queue, agent: source.agent, traceFile: source.traceFile ?? null });
    this.look(e);
  }

  /** A root agent that is still to come (an eval run's bot while the harness sets it up). */
  expectRoot(name: string): void {
    const e = this.entry(name, "root");
    e.role = "root";
    e.depth = 0;
  }

  /** A sub-agent's stores, when the hive makes them (before its bot joins). */
  subStores(name: string, stores: { tasks: Pick<TaskStore, "get">; queue: TaskQueue }): void {
    const e = this.entry(name, "sub");
    e.tasks = stores.tasks;
    e.queue = stores.queue;
  }

  /** A sub-agent's trace file, once the hive opened it. */
  subTrace(name: string, file: string): void {
    this.entry(name, "sub").traceFile = file;
  }

  /** A sub-agent's bot, once it joined. */
  subJoined(name: string, body: BrainBody): void {
    const e = this.entry(name, "sub");
    e.body = body;
    this.look(e);
  }

  attachHive(hive: HiveSource | null): void {
    this.hive = hive;
  }

  private entry(name: string, role: "root" | "sub"): Entry {
    let e = this.entries.get(name);
    if (!e) {
      e = { name, role, depth: role === "root" ? 0 : 1, parent: null, spawnGoal: null, body: null, tasks: null, queue: null, agent: null, traceFile: null, usage: noUsage(), model: null, events: [], last: "", view: null, overlay: emptyOverlay() };
      this.entries.set(name, e);
    }
    return e;
  }

  /** One trace record of `agent`, as its TraceWriter got it. Never throws: the agent's run matters more. */
  tap(agent: string, type: string, data: Record<string, unknown>): void {
    try {
      this.take(agent, type, data);
    } catch {
      // a record the dashboard cannot read is still in the trace file
    }
  }

  private take(agent: string, type: string, data: Record<string, unknown>): void {
    const e = this.entries.get(agent) ?? this.entry(agent, "sub");
    const event: TraceEventView = { seq: ++this.seq, at: this.now(), agent, type, data: trimForView(type, data) };
    this.lastActivity = event.at;
    e.overlay = applyRecord(e.overlay, { ...data, t: event.at, type }, event.seq);
    if (OVERLAY_ONLY.has(type)) {
      this.emit("trace", event);
      return;
    }
    e.events.push(event);
    if (e.events.length > this.keep) e.events.splice(0, e.events.length - this.keep);
    if ((type === "brain_start" || type === "director_start") && str(data.llm)) {
      e.model = str(data.llm);
      // An eval run knows its model from its agent's first loop.
      this.processInfo.model ??= e.model;
    }
    if (USAGE_RECORDS.has(type) && typeof data.usage === "object" && data.usage !== null) {
      const u = data.usage as Record<string, unknown>;
      const usage = { inputTokens: num(u.inputTokens), cachedInputTokens: num(u.cachedInputTokens), outputTokens: num(u.outputTokens) };
      const model = (type === "spawn_plan" ? str(data.model) : null) ?? e.model;
      const dollars = model ? costOf(this.options.budget.priceOf(model), usage) : null;
      e.usage.llmCalls += 1;
      e.usage.inputTokens += usage.inputTokens;
      e.usage.cachedInputTokens += usage.cachedInputTokens;
      e.usage.outputTokens += usage.outputTokens;
      if (dollars === null) e.usage.unpricedTokens += usage.inputTokens + usage.outputTokens;
      else e.usage.dollars = (e.usage.dollars ?? 0) + dollars;
    }
    // The parent writes spawn_start before the sub-agent has a record of its own.
    if (type === "spawn_start" && str(data.name)) {
      const sub = this.entry(String(data.name), "sub");
      sub.parent = agent;
      sub.depth = num(data.depth) || e.depth + 1;
      sub.spawnGoal = str(data.goal);
    }
    if (type.startsWith("build_")) this.structure(agent, type, data);
    this.emit("trace", event);
    const decision = this.decisions.take(agent, type, data);
    if (decision) this.emit("decision", decision);
    if (LOOK_AGAIN.has(type)) this.lookSoon(agent);
  }

  private structure(agent: string, type: string, data: Record<string, unknown>): void {
    const id = str(data.id) ?? str(data.structure) ?? str(data.name) ?? `${agent}:unnamed`;
    const key = `${agent}\u0000${id}`;
    const was = this.structures.get(key);
    const progress = (() => {
      const p = data.progress;
      if (typeof p === "object" && p !== null) {
        const o = p as Record<string, unknown>;
        if (typeof o.done === "number" && typeof o.total === "number") return { done: o.done, total: o.total };
        if (typeof o.step === "number" && typeof o.steps === "number") return { done: o.step, total: o.steps };
      }
      if (typeof data.step === "number" && typeof data.steps === "number") return { done: data.step, total: data.steps };
      return null;
    })();
    const bill = (() => {
      const b = data.bill;
      if (typeof b !== "object" || b === null || Array.isArray(b)) return null;
      const entries = Object.entries(b as Record<string, unknown>).filter((x): x is [string, number] => typeof x[1] === "number");
      return entries.length > 0 ? Object.fromEntries(entries) : null;
    })();
    const view: StructureView = {
      id,
      agent,
      name: str(data.name) ?? was?.name ?? null,
      status: type.slice("build_".length) || "build",
      preset: str(data.preset) ?? was?.preset ?? null,
      origin: vec(data.origin) ?? vec(data.at) ?? was?.origin ?? null,
      size: vec(data.size) ?? was?.size ?? null,
      progress: progress ?? was?.progress ?? null,
      bill: bill ?? was?.bill ?? null,
      source: str(data.jobId) ?? str(data.job) ?? str(data.file) ?? str(data.source) ?? was?.source ?? null,
      detail: (str(data.summary) ?? str(data.why) ?? str(data.error) ?? str(data.prompt) ?? was?.detail ?? null)?.slice(0, 300) ?? null,
      updatedAt: this.now()
    };
    this.structures.set(key, view);
    this.emit("structure", view);
  }

  /** Looks at one agent again shortly (several records in a row are one look). */
  private lookSoon(name: string): void {
    this.soon.add(name);
    if (this.soonTimer) return;
    this.soonTimer = setTimeout(() => {
      this.soonTimer = null;
      for (const n of this.soon) {
        const e = this.entries.get(n);
        if (e) this.look(e);
      }
      this.soon.clear();
    }, 50);
    this.soonTimer.unref?.();
  }

  /** Builds the agent's view; sends it when it changed. */
  private look(e: Entry): AgentView {
    const view = this.viewOf(e);
    const { updatedAt: _ignored, ...rest } = view;
    const json = JSON.stringify(rest);
    if (json !== e.last) {
      e.last = json;
      e.view = view;
      this.emit("agent", view);
    }
    return e.view ?? view;
  }

  private viewOf(e: Entry): AgentView {
    const sub = e.role === "sub" ? (this.hive?.subAgents().find((s) => s.name === e.name) ?? null) : null;
    if (sub) {
      e.parent = sub.parent || e.parent;
      e.depth = sub.depth || e.depth;
      e.spawnGoal = sub.goal || e.spawnGoal;
    }
    let state: AgentState;
    let running: QueuedTask | null = null;
    if (e.agent) {
      const status = e.agent.status();
      state = status.state;
      running = status.task;
    } else if (sub) {
      state = sub.state === "joining" ? "joining" : sub.state === "ended" ? "ended" : "working";
    } else {
      state = e.body ? "working" : "joining";
    }
    let queueList: QueuedTask[] = [];
    try {
      // 28c3: the look off the event loop (TaskQueue.looked): the file as last read, a write of this process at once.
      queueList = e.queue?.looked() ?? [];
    } catch {
      // a queue file being written: the next look reads it
    }
    // The queue file says how the task stands now (the status keeps the task as it was taken).
    if (running) running = queueList.find((t) => t.id === running?.id) ?? running;
    else if (state === "working") running = queueList.find((t) => t.state === "running") ?? null;
    let online = false;
    let position: Vec3 | null = null;
    let dimension: string | null = null;
    let health: number | null = null;
    let food: number | null = null;
    let inventory: Record<string, number> = {};
    const gone = state === "ended" && e.role === "sub";
    if (e.body && !gone) {
      try {
        const s = e.body.snapshot();
        position = { x: Math.round(s.position.x * 10) / 10, y: Math.round(s.position.y * 10) / 10, z: Math.round(s.position.z * 10) / 10 };
        dimension = s.dimension;
        health = s.health;
        food = s.food;
        inventory = { ...s.inventory };
        online = true;
      } catch {
        // not in the game now (left, lost): the last view stays with online false
        const before = e.view;
        if (before) ({ position, dimension, health, food, inventory } = before);
      }
    } else if (e.view) {
      ({ position, dimension, health, food, inventory } = e.view);
    }
    if (gone && sub && sub.outcome === null) state = "gone";
    const saved = running ? (e.tasks?.get(running.id) ?? null) : null;
    const steps: PlanStepView[] = (saved?.steps ?? []).map((s) => ({
      title: s.title,
      status: s.status,
      doneWhen: s.doneWhen ? JSON.stringify(s.doneWhen) : null,
      verified: s.verified,
      lastCheck: s.lastCheck ?? null,
      note: s.note ?? null,
      programs: s.tries?.programs ?? 0,
      failedPrograms: (s.tries?.errors ?? 0) + (s.tries?.timeouts ?? 0)
    }));
    const current = steps.findIndex((s) => s.status !== "done");
    const open = queueList.filter((t) => OPEN_STATES.has(t.state));
    const ended = queueList.filter((t) => !OPEN_STATES.has(t.state)).slice(-ENDED_SHOWN);
    return {
      name: e.name,
      role: e.role,
      depth: e.depth,
      parent: e.parent,
      spawnGoal: e.spawnGoal,
      state,
      online,
      position,
      dimension,
      health,
      food,
      inventory,
      task: running ? taskView(running) : null,
      plan: saved ? { steps, current: steps.length === 0 ? null : current === -1 ? steps.length - 1 : current, criterion: saved.criterion ?? null, summary: saved.summary?.text ?? null } : null,
      queue: [...ended, ...open].map(taskView),
      usage: { ...e.usage },
      model: e.model,
      traceFile: e.traceFile,
      overlay: e.overlay,
      updatedAt: this.now()
    };
  }

  /** Looks at every agent now, and the team's board; the timer does it every pollMs. */
  lookAll(): void {
    for (const e of this.entries.values()) {
      try {
        this.look(e);
      } catch {
        // one agent that cannot be read does not stop the others
      }
    }
    this.lookBoard();
  }

  // ---- the team's board (ctl4) ----------------------------------------------------------------

  /** The team's board of this process (src/brain/team/board.ts) and the team's names; null for one agent. */
  attachBoard(board: BoardSource | null, team: readonly string[] = []): void {
    this.board = board ? { source: board, team: [...team] } : null;
    this.boardSeen = null;
    this.lookBoard();
  }

  /** The board as the page sees it, or null without one (or when its file cannot be read now). */
  boardView(): BoardView | null {
    if (!this.board) return null;
    try {
      const b = this.board.source;
      // One read of the file per look (ctl4's review, point 10); 28c4: off the event loop (TeamBoard.snapshot).
      const snap = b.snapshot ? b.snapshot() : { tasks: b.list(), members: b.members(), revision: b.revision() };
      const now = this.now();
      const cut = (s: string | undefined | null, max: number): string | null => (s ? (s.length > max ? `${s.slice(0, max)}…` : s) : null);
      const name = (s: string | undefined | null): string | null => cut(s, 40);
      const all = snap.tasks.map(
        (t): BoardTaskView => ({
          id: cut(t.id, 12) ?? "",
          goal: cut(t.goal, 2000) ?? "",
          state: t.state,
          postedBy: name(t.postedBy) ?? "",
          for: name(t.for) ?? "",
          postedAt: t.postedAt,
          parent: cut(t.parent, 12),
          claimedBy: name(t.claimedBy),
          claimedAt: t.claimedAt ?? null,
          renewedAt: t.renewedAt ?? null,
          fresh: t.state === "claimed" && now - Date.parse(t.renewedAt ?? t.claimedAt ?? "") <= CLAIM_STALE_MS,
          endedAt: t.endedAt ?? null,
          outcome: cut(t.outcome, 300),
          summary: cut(t.summary, 600),
          tried: (t.tried ?? []).slice(0, 10).map((x) => name(x) ?? "")
        })
      );
      const isOpen = (t: BoardTaskView): boolean => t.state === "open" || t.state === "claimed";
      const open = all.filter(isOpen);
      const tasks = [...open.slice(0, MAX_BOARD_OPEN), ...all.filter((t) => !isOpen(t))];
      const members = snap.members.slice(0, 20).map(
        (m): BoardMemberView => ({ name: name(m.name) ?? "", seenAt: m.seenAt, doing: cut(m.doing, 300), dimension: cut(m.dimension, 40), position: m.position ? { ...m.position } : null, health: typeof m.health === "number" ? m.health : null })
      );
      return { team: this.board.team.slice(0, 20).map((x) => name(x) ?? ""), tasks, moreOpen: Math.max(0, open.length - MAX_BOARD_OPEN), members, revision: snap.revision, claimStaleMs: CLAIM_STALE_MS };
    } catch {
      return null;
    }
  }

  /**
   * Sends the board when it changed since the last look: its tasks (a claim that went stale too), or what an
   * agent says it does. A heartbeat alone (a member's time and place, a claim renewed in time) is not a
   * change (ctl4's review, point 10): the page has them with the next change or the next state.
   */
  private lookBoard(): void {
    if (!this.board) return;
    const view = this.boardView();
    if (!view) return;
    const key = JSON.stringify({
      ...view,
      revision: 0,
      tasks: view.tasks.map((t) => ({ ...t, renewedAt: null })),
      members: view.members.map((m) => ({ ...m, seenAt: "", position: null, health: null }))
    });
    if (key === this.boardSeen) return;
    this.boardSeen = key;
    this.emit("board", view);
  }

  /** A task for the team, as `npm run agent -- --add "..." --team` gives it: the first agent that is free takes it. */
  postToBoard(goal: string, by = "dashboard"): { task: BoardTaskView; added: boolean } {
    if (!this.board) throw new HubError(404, "this process runs no team, so it has no board");
    const { task, added } = this.board.source.post({ goal, by });
    this.lookBoard();
    const view = this.boardView()?.tasks.find((t) => t.id === task.id);
    if (!view) throw new HubError(500, "the board took the task but cannot be read now");
    return { task: view, added };
  }

  /** Takes an open task off the board, as `--cancel b<n>` does: its claimer stops it when it looks. */
  cancelOnBoard(id: string, by = "dashboard"): BoardTaskView {
    if (!this.board) throw new HubError(404, "this process runs no team, so it has no board");
    if (!/^b\d{1,6}$/i.test(id)) throw new HubError(404, `no task ${id.slice(0, 20)} on the board`);
    const task = this.board.source.cancel(id, by);
    if (!task) throw new HubError(404, `no open task ${id} on the team's board`);
    this.lookBoard();
    const view = this.boardView()?.tasks.find((t) => t.id === task.id);
    if (!view) throw new HubError(500, "the board took the cancel but cannot be read now");
    return view;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.lookAll(), this.options.pollMs ?? 1000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.budgetTimer) clearTimeout(this.budgetTimer);
    if (this.soonTimer) clearTimeout(this.soonTimer);
    this.timer = this.budgetTimer = this.soonTimer = null;
    this.unsubscribeBudget();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit<K extends keyof ControlEvents>(event: K, data: ControlEvents[K]): void {
    for (const listener of this.listeners) {
      try {
        listener(event, data);
      } catch {
        // a stream that broke is closed by the server
      }
    }
  }

  /** Sends the settings to every stream (after a save). */
  settingsChanged(): void {
    this.emit("settings", this.options.settings());
    this.emit("budget", this.options.budget.view());
  }

  budgetChanged(): void {
    this.emit("budget", this.options.budget.view());
  }

  /** The records kept after `since` (all agents, oldest first). */
  eventsSince(since: number): TraceEventView[] {
    const all: TraceEventView[] = [];
    for (const e of this.entries.values()) for (const ev of e.events) if (ev.seq > since) all.push(ev);
    return all.sort((a, b) => a.seq - b.seq);
  }

  /** nav1: one agent's navigator decisions, oldest first. */
  decisionsOf(name: string): NavDecisionView[] {
    return this.decisions.of(name);
  }

  /** nav1: an image of a navigator decision while the hub holds it (the latest decisions'), else null. */
  decisionImage(name: string, id: number, index: number): Buffer | null {
    return this.decisions.image(name, id, index);
  }

  traceFileOf(name: string): string | null {
    return this.entries.get(name)?.traceFile ?? null;
  }

  state(): ControlState {
    // A fresh look: a record since the last poll (a model call's tokens) is in it.
    const agents = [...this.entries.values()].map((e) => this.look(e));
    return {
      version: 1,
      process: { ...this.processInfo },
      agents,
      structures: [...this.structures.values()],
      budget: this.options.budget.view(),
      settings: this.options.settings(),
      lastSeq: this.seq,
      decisions: this.decisions.all(),
      board: this.boardView()
    };
  }

  /** The owner's task for a root agent, as `npm run agent -- --add` gives it, from the dashboard. */
  addTask(name: string, goal: string, urgent: boolean, by = "dashboard"): { task: TaskView; added: boolean } {
    const e = this.entries.get(name);
    if (!e || !e.agent) throw new HubError(404, e ? `${name} is a sub-agent: its tasks come from its parent` : `no agent ${name} in this process`);
    const result = e.agent.addTask({ goal, priority: urgent ? "urgent" : "normal", by }) as { task?: QueuedTask; added?: boolean } | undefined;
    this.lookSoon(name);
    if (!result?.task) throw new HubError(500, `${name} took the task but did not say how it stands`);
    return { task: taskView(result.task), added: result.added !== false };
  }

  /** This process's id in the registry, or null. */
  processId(): string | null {
    return this.processInfo.id;
  }

  /** The process in a few lines, for the overview of all processes (GET /control/summary). */
  summary(): ProcessSummary {
    const agents: AgentSummary[] = [];
    const usage = noUsage();
    for (const e of this.entries.values()) {
      // The poll keeps the views fresh; a summary every two seconds per page reads no bot itself.
      const v = e.view ?? this.look(e);
      const step = v.plan && v.plan.current !== null ? (v.plan.steps[v.plan.current]?.title ?? null) : null;
      agents.push({ name: v.name, role: v.role, depth: v.depth, state: v.state, online: v.online, task: v.task?.goal ?? null, step, position: v.position, dimension: v.dimension, usage: { ...e.usage } });
      usage.llmCalls += e.usage.llmCalls;
      usage.inputTokens += e.usage.inputTokens;
      usage.cachedInputTokens += e.usage.cachedInputTokens;
      usage.outputTokens += e.usage.outputTokens;
      usage.unpricedTokens += e.usage.unpricedTokens;
      usage.dollars = usage.dollars === null || e.usage.dollars === null ? null : usage.dollars + e.usage.dollars;
    }
    const p = this.processInfo;
    return { id: p.id, kind: p.kind, label: p.label, server: p.serverRef, pid: p.pid, startedAt: p.startedAt, agents, usage, lastActivity: this.lastActivity, readOnly: p.readOnly };
  }

  /** Takes a task off a root agent's queue, as `--cancel` does: a running one is stopped within half a second. */
  cancelTask(name: string, id: string, by = "dashboard"): TaskView {
    const e = this.entries.get(name);
    if (!e || !e.agent || !e.queue) throw new HubError(404, e ? `${name} is a sub-agent: its parent closes it` : `no agent ${name} in this process`);
    const task = e.queue.cancel(id, by);
    if (!task) throw new HubError(404, `no open task ${id} in ${name}'s queue`);
    this.lookSoon(name);
    return taskView(task);
  }
}

/** A request the hub refuses, with the HTTP status to answer it with. */
export class HubError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
