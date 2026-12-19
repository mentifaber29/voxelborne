// mp1: a worker process's side of a team: the sub-agents it holds, each with its body and its brain.
//
// The hive (hive.ts) stays whole in the team's main process: members, messages, waits, the planning
// step, the limits. A worker holds what fills a thread: the bots, their reflexes and path searches,
// and each agent's own loop. It does what the main process tells it over the channel (channel.ts):
// join a bot, start its agent, stop it, put its things into a chest, leave. It tells back what the
// hive reads of a member without waiting: where it is and what it carries, its agent's state, its
// plan steps, its deaths, every record of its trace. And it passes on the spawn tools' calls of its
// agents (message_agent, wait_agents, plan_split, ...), whose answers are the hive's.
//
// Nothing here knows of a child process: the channel is any Port, the bots come from `join`. A
// test runs a WorkerSide and a hive in one process over memoryPorts; workerMain.ts runs one in a
// forked process over its pipe.
import { TaskAgent, type TaskAgentOptions } from "../agent";
import type { BrainBody } from "../brainBody";
import type { BrainUsage } from "../loop";
import type { LlmClient } from "../llm/types";
import type { MemoryStore } from "../memory/store";
import type { TaskRoute, TaskRouting, RouteContext } from "../router";
import type { QueuedTask, TaskQueue } from "../tasks/queue";
import type { SavedTask, TaskStore } from "../tasks/store";
import { namedIn, type AddresseeRuler } from "../talk/addressee";
import { ChatLanguage } from "../talk/chatLine";
import { combineHandlers, type ToolHandler } from "../toolHandler";
import type { BodyEvent } from "../../body/events";
import { keepClearFrom, relayKeepClear, type KeptSite } from "../../body/keepClear";
import { fromTeam, shareWithTeam, type TeamNews } from "../../build/packageTools";
import { processBusy, processLateness, watchProcessLoad, type Lateness } from "../../core/processLoad";
import type { Vec3Like } from "../../core/worldState";
import type { StashResult, TakeBackResult } from "../../body/stash";
import type { Channel } from "./channel";
import { partRouter, type JoinNear, type JoinedBody } from "./hive";
import { DEEPEST_TOOLS, spawnTools } from "./tools";

/** What the hive reads of a member without waiting, as its process last told it. */
export interface Mirror {
  position: Vec3Like;
  dimension: string;
  health: number;
  food: number;
  inventory: Record<string, number>;
  agent: { state: string; task: { id: string; goal: string } | null };
  usage: BrainUsage;
  /** When it last started or ended a program (epoch ms). */
  programAt: number;
  /** The task it works on as its store has it (its plan steps), without its sessions. */
  saved: SavedTask | null;
}

/** A worker's own load, as it measures itself (src/core/processLoad.ts). */
export interface WorkerLoad {
  pid: number;
  agents: number;
  busy: number | null;
  lateness: Lateness | null;
}

/** One task context of an agent, as both sides name it. */
export interface ContextRef {
  name: string;
  entry: QueuedTask;
  route: TaskRoute | null;
}

/** Main process to worker: start the agent of a bot that joined (hive.ts RemoteStart, without its trace). */
export interface StartMessage {
  name: string;
  base: Record<string, unknown>;
  cacheKey?: string;
  depth: number;
  maxDepth: number;
  taskId: string;
  partOf?: NonNullable<RouteContext["partOf"]>;
  /** chat1: the root says its plan and steps in chat, so this one does; null or absent when not. */
  chat?: { gapMs?: number } | null;
}

/** What the planning step is told of where an agent stands, cut to what the hive's text uses. */
export interface ObservationCut {
  position: Vec3Like;
  dimension: string;
  health: number;
  food: number;
  time: { phase: string };
  inventory: Record<string, number>;
  blocks: Array<{ name: string; distance: number }>;
}

export interface WorkerDeps {
  /** A bot joins the server under this name: its body, its own task tools, how it leaves. */
  join(name: string, near?: JoinNear): Promise<JoinedBody>;
  /** An agent's stores in this process: the world's memory, its plans and journal, its queue. */
  stores(name: string): { memory: MemoryStore; tasks: TaskStore; queue: TaskQueue };
  /** The working model for an agent, its calls counted as its own. */
  llm(name: string): LlmClient;
  /** chat2: the client of the agents' voice calls (TaskAgentOptions.voiceLlm); absent, each agent's own. */
  voiceLlm?: LlmClient;
  /** w10: this process's task router; a part is routed with the task it is a part of. */
  router?: TaskRouting | null;
  /** 12d: the hand-over chest (HiveOptions.handOver), for close_agent's words. */
  handOver: boolean;
  /** How often each agent's mirror is looked at and told when it changed. Default 250 ms. */
  tickMs?: number;
  /** This process's load; default measured (processLoad.ts). */
  load?: () => { busy: number | null; lateness: Lateness | null };
  /** How often the load is told. Default 5 s. */
  loadMs?: number;
}

interface Hosted {
  name: string;
  joined: JoinedBody;
  /** The body its agent uses: an interrupt and a program's start and end are told to the main process. */
  body: BrainBody;
  stores: { memory: MemoryStore; tasks: TaskStore; queue: TaskQueue } | null;
  agent: TaskAgent | null;
  programAt: number;
  cursor: number;
  told: string;
  gear: AbortController | null;
  left: boolean;
  /** Who it may hand items to, as the hive last said (its parent and sub-agents among them); undefined before it said. */
  giveTo?: string[] | null;
}

const NO_USAGE: BrainUsage = { llmCalls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export class WorkerSide {
  private readonly hosted = new Map<string, Hosted>();
  private readonly language = new ChatLanguage();
  /** own1: the team's agents by name, as the main process told them (Hive.agentNames). */
  private agentNames: string[] = [];
  /** chat4: the team's sub-agents in the game now, as the main process told them: a line that names one waits for the hive's ruling. */
  private subNames: string[] = [];
  /** chat4: the players whose line before was ruled a sub-agent's (at most a second old): their next line with no name in it is ruled on too. */
  private talking: string[] = [];
  /** chat4: this process's ear for those rulings: the hive of the main process gives them, over the channel. */
  private readonly addressees: AddresseeRuler = {
    // Every agent of a worker process is a sub-agent.
    subAgent: () => true,
    concerns: (line) => namedIn(line.text, this.subNames).length > 0 || (namedIn(line.text, this.agentNames).length === 0 && this.talking.some((p) => p.toLowerCase() === line.from.toLowerCase())),
    rule: (line) => this.channel.request<string[]>("addressee", line)
  };
  private timer: NodeJS.Timeout | null = null;
  private loadTimer: NodeJS.Timeout | null = null;
  private stopping = false;
  private sharing = false;

  constructor(private readonly channel: Channel, private readonly deps: WorkerDeps) {
    if (!deps.load) watchProcessLoad();
    channel.handle<{ name: string; near?: JoinNear }, { mirror: Mirror }>("join", (d) => this.join(d.name, d.near));
    channel.handle<StartMessage, { error: string | null }>("start", (d) => this.run(d));
    channel.handle<{ name: string; timeoutMs: number }, StashResult>("stash", (d) => this.gearWork(d.name, (body, signal) => this.need(body.stashAll, "stash")({ timeoutMs: d.timeoutMs, signal })));
    channel.handle<{ name: string; chests: Vec3Like[]; timeoutMs: number }, TakeBackResult>("takeBack", (d) => this.gearWork(d.name, (body, signal) => this.need(body.takeBack, "take back")(d.chests, { timeoutMs: d.timeoutMs, signal })));
    channel.handle<{ name: string }, null>("leave", async (d) => {
      await this.leave(d.name);
      return null;
    });
    channel.on<{ name: string; reason: string }>("stop", (d) => this.hosted.get(d.name)?.agent?.stop(d.reason));
    // The hive's own interrupt: to the body itself, so that it is not told back as one of this side's.
    channel.on<{ name: string; reason: string }>("interrupt", (d) => void this.hosted.get(d.name)?.joined.body.interrupt(d.reason));
    channel.on<{ name: string; names: string[] | null }>("give", (d) => {
      const h = this.hosted.get(d.name);
      if (!h) return;
      h.giveTo = d.names;
      h.joined.body.allowGiveTo?.(d.names);
    });
    channel.on<{ name: string; reason: string }>("abort", (d) => this.hosted.get(d.name)?.gear?.abort(d.reason));
    channel.on<{ words: string }>("chatWords", (d) => this.language.put(d.words.split("\n")));
    channel.on<{ names: string[]; subs?: string[]; talking?: string[] }>("agents", (d) => {
      this.agentNames = [...d.names];
      this.subNames = [...(d.subs ?? [])];
      this.talking = [...(d.talking ?? [])];
    });
    channel.on<{ owner: string; sites: KeptSite[] }>("keepClear", (d) => keepClearFrom(d.owner, d.sites));
    channel.on<TeamNews>("team", (d) => fromTeam(d));
    this.timer = setInterval(() => this.tick(), deps.tickMs ?? 250);
    this.timer.unref?.();
    this.loadTimer = setInterval(() => this.tellLoad(), deps.loadMs ?? 5000);
    this.loadTimer.unref?.();
  }

  /**
   * The process-wide registries a team shares (the ground kept clear, src/body/keepClear.ts; the
   * package holds and the settlements at work, src/build/packageTools.ts): what an agent of this
   * process changes is told to the main process, which tells the others. Called by
   * the worker process itself (workerMain.ts), once: the registries are the process's, not this object's.
   */
  shareRegistries(): void {
    relayKeepClear((owner, sites) => this.channel.note("keepClear", { owner, sites }));
    shareWithTeam((news) => this.channel.note("team", news));
    this.sharing = true;
  }

  /** The agents this process holds now. */
  get agents(): number {
    return [...this.hosted.values()].filter((h) => !h.left).length;
  }

  /**
   * Ends everything this process holds: every agent stopped, every bot out of the game. For the end
   * of the team (the main process said so) and for a main process that is gone.
   */
  async stopAll(reason: string, waitMs = 5000): Promise<void> {
    if (this.stopping) return;
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    if (this.loadTimer) clearInterval(this.loadTimer);
    if (this.sharing) {
      relayKeepClear(null);
      shareWithTeam(null);
    }
    const all = [...this.hosted.values()].filter((h) => !h.left);
    for (const h of all) {
      h.gear?.abort(reason);
      h.agent?.stop(reason);
    }
    await Promise.race([Promise.all(all.map((h) => this.leave(h.name))), new Promise<void>((r) => setTimeout(r, waitMs))]);
  }

  private need<F>(fn: F | undefined, what: string): F {
    if (!fn) throw new Error(`this body cannot ${what}`);
    return fn;
  }

  private async join(name: string, near?: JoinNear): Promise<{ mirror: Mirror }> {
    if (this.stopping) throw new Error("this process is stopping");
    const before = this.hosted.get(name);
    if (before && !before.left) throw new Error(`${name} is in this process already`);
    const joined = near ? await this.deps.join(name, near) : await this.deps.join(name);
    const h: Hosted = { name, joined, body: joined.body, stores: null, agent: null, programAt: Date.now(), cursor: 0, told: "", gear: null, left: false };
    h.body = this.watched(h, joined.body);
    h.cursor = joined.body.eventCursor();
    this.hosted.set(name, h);
    joined.onGone((reason) => this.channel.note("gone", { name, reason }));
    const mirror = this.mirror(h);
    h.told = JSON.stringify(mirror);
    return { mirror };
  }

  /** The agent's whole run: resolves when it ended (its queue empty, stopped, or failed). */
  private async run(d: StartMessage): Promise<{ error: string | null }> {
    const h = this.hosted.get(d.name);
    if (!h || h.left) throw new Error(`${d.name} is not in this process`);
    const stores = this.deps.stores(d.name);
    h.stores = stores;
    const router = this.deps.router && d.partOf ? partRouter(this.deps.router, d.partOf) : null;
    const options: TaskAgentOptions = {
      ...(d.base as Partial<TaskAgentOptions>),
      llm: this.deps.llm(d.name),
      ...(this.deps.voiceLlm ? { voiceLlm: this.deps.voiceLlm } : {}),
      body: h.body,
      ...stores,
      // Its state first: what the hive does on a record (a task's end, a report) reads the mirror.
      trace: (type, data) => {
        this.tell(h);
        this.channel.note("trace", { name: d.name, type, data });
      },
      untilEmpty: true,
      ...(d.cacheKey ? { cacheKey: d.cacheKey } : {}),
      // 12c: a sub-agent hears an owner only when addressed; its root hears the owner's other lines.
      listen: "addressed",
      // own1: the other agents are no players to it (and so no owners when every player is one).
      knownAgents: () => this.agentNames,
      // chat4: an owner's line with its name in it is its own only when the hive's ruling says so.
      addressees: this.addressees,
      chat: d.chat ? { language: this.language, ...d.chat } : null,
      taskTools: (entry, route) => this.handlerFor(h, entry, route ?? null, d),
      ...(router ? { router } : {})
    };
    h.agent = new TaskAgent(options);
    // A TaskAgent sets the give list to its owners when it is made; in the hive's own process the
    // family's list comes after that. Here the hive's word came before the agent: said again.
    if (h.giveTo !== undefined) h.joined.body.allowGiveTo?.(h.giveTo);
    let error: string | null = null;
    try {
      await h.agent.run();
    } catch (e) {
      error = message(e);
    }
    // The last word on it before the answer: its final model use and state.
    this.tell(h, true);
    return { error };
  }

  /**
   * One task context's tools: the agent's own (its build and package tools, on its own bot) and the
   * spawn tools, whose list is this side's (it follows from the depth alone) and whose answers are
   * the hive's. `prepare` fetches what the loop then reads plainly (toolHandler.ts).
   */
  private handlerFor(h: Hosted, entry: QueuedTask, route: TaskRoute | null, start: StartMessage): ToolHandler {
    const own = h.joined.taskTools?.(entry, route) ?? null;
    const tools = start.depth < start.maxDepth ? spawnTools(this.deps.handOver) : entry.id === start.taskId ? DEEPEST_TOOLS : [];
    const ref: ContextRef = { name: h.name, entry, route };
    this.channel.note("open", ref);
    let pending: string | null = null;
    let context = "";
    let hold: string | null = null;
    const quietly = <T>(fn: () => T): T | null => {
      try {
        return fn();
      } catch {
        return null;
      }
    };
    const spawning: ToolHandler = {
      tools,
      execute: async (tool, args) => {
        // The planning step is told what the agent's own tools mean for a split, and where it stands.
        const extra = tool === "plan_split" ? { hint: quietly(() => own?.splitHint?.() ?? null), observation: quietly(() => cutObservation(h.body)) } : {};
        // The hive answers from the mirror (where it is, what it carries, its task): told first.
        this.tell(h);
        try {
          return await this.channel.request<string>("tool", { ...ref, tool, args, ...extra });
        } catch (error) {
          return `error: ${tool} failed: the team's main process did not answer (${message(error)}).`;
        }
      },
      prepare: async (what) => {
        this.tell(h);
        try {
          const { text } = await this.channel.request<{ text: string | null }>("read", { ...ref, what });
          if (what === "turn") pending = [pending, text].filter(Boolean).join("\n\n") || null;
          else if (what === "context") context = text ?? "";
          // A hold not read yet (the loop held the finish back for a reason of its own) stays for the next finish.
          else hold = text ?? hold;
        } catch {
          // the main process does not answer: nothing new from it
        }
      },
      pending: () => {
        const news = pending;
        pending = null;
        return news;
      },
      context: () => context,
      holdFinish: () => {
        const held = hold;
        hold = null;
        return held;
      }
    };
    return combineHandlers(own, spawning) ?? spawning;
  }

  /** The agent's body: its interrupts end its waits in the hive, its programs are noted there (when it last worked). */
  private watched(h: Hosted, body: BrainBody): BrainBody {
    return new Proxy(body, {
      get: (target, prop, receiver) => {
        if (prop === "interrupt") {
          return (reason: string): boolean => {
            this.channel.note("interrupted", { name: h.name, reason });
            return target.interrupt(reason);
          };
        }
        if (prop === "runProgram") {
          const run = Reflect.get(target, prop, receiver) as BrainBody["runProgram"];
          return async (...args: Parameters<BrainBody["runProgram"]>): ReturnType<BrainBody["runProgram"]> => {
            this.program(h);
            try {
              return await run.apply(receiver, args);
            } finally {
              this.program(h);
            }
          };
        }
        return Reflect.get(target, prop, receiver);
      }
    });
  }

  private program(h: Hosted): void {
    h.programAt = Date.now();
    this.channel.note("program", { name: h.name, at: h.programAt });
  }

  /** Its gear by code (the stash when leaving, the take-back when joining), cut when the hive says so. */
  private async gearWork<T>(name: string, work: (body: BrainBody, signal: AbortSignal) => Promise<T>): Promise<T> {
    const h = this.hosted.get(name);
    if (!h || h.left) throw new Error(`${name} is not in this process`);
    const controller = new AbortController();
    h.gear = controller;
    try {
      return await work(h.joined.body, controller.signal);
    } finally {
      h.gear = null;
      this.tell(h, true);
    }
  }

  private async leave(name: string): Promise<void> {
    const h = this.hosted.get(name);
    if (!h || h.left) return;
    this.tell(h, true);
    h.left = true;
    await h.joined.leave();
  }

  private mirror(h: Hosted): Mirror {
    const s = h.joined.body.snapshot();
    const status = h.agent?.status();
    const task = status?.task ?? null;
    let saved: SavedTask | null = null;
    if (task && h.stores) {
      const full = h.stores.tasks.get(task.id);
      // Its sessions are the store's own (and long); the hive and the dashboard read the steps.
      if (full) saved = { ...full, sessions: [] };
    }
    return {
      position: { x: s.position.x, y: s.position.y, z: s.position.z },
      dimension: s.dimension,
      health: s.health,
      food: s.food,
      inventory: { ...s.inventory },
      agent: { state: status?.state ?? "starting", task: task ? { id: task.id, goal: task.goal } : null },
      usage: h.agent?.usage() ?? NO_USAGE,
      programAt: h.programAt,
      saved
    };
  }

  /** Tells the main process an agent's mirror when it changed, and its deaths and what it heard since. */
  private tell(h: Hosted, always = false): void {
    if (h.left) return;
    try {
      const events = h.joined.body.eventsSince(h.cursor);
      h.cursor = h.joined.body.eventCursor();
      const kept = events.filter((e: BodyEvent) => e.type === "death" || e.type === "heard");
      if (kept.length > 0) this.channel.note("events", { name: h.name, events: kept });
      const text = JSON.stringify(this.mirror(h));
      if (!always && text === h.told) return;
      h.told = text;
      this.channel.note("status", { name: h.name, mirror: JSON.parse(text) as Mirror });
    } catch {
      // not readable now (between two worlds, leaving): the next look tells it
    }
  }

  private tick(): void {
    for (const h of this.hosted.values()) this.tell(h);
  }

  private tellLoad(): void {
    const { busy, lateness } = this.deps.load?.() ?? { busy: processBusy(), lateness: processLateness() };
    const load: WorkerLoad = { pid: process.pid, agents: this.agents, busy, lateness };
    this.channel.note("load", load);
  }
}

function cutObservation(body: BrainBody): ObservationCut {
  const o = body.observe();
  return {
    position: o.position,
    dimension: o.dimension,
    health: o.health,
    food: o.food,
    time: { phase: o.time.phase },
    inventory: { ...o.inventory },
    blocks: o.blocks.slice(0, 10).map((b) => ({ name: b.name, distance: b.distance }))
  };
}
