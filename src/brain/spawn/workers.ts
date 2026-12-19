// mp1: the main process's side of a team over several processes: its worker processes, which of
// them takes the next sub-agent, and each remote sub-agent as the hive sees it.
//
// The village run of 2026-11-30 (a root and ten sub-agents) was one Node process, and w12 made its
// one thread hold. One core stayed the ceiling (processes.ts has the figures). Here the hive of the
// main process starts a sub-agent either as before, as a bot of its own process, or in a worker
// process (workerSide.ts) that holds the bot's body and the agent's brain. Which: processes.ts's
// rule. The hive itself does not change: a remote member is a JoinedBody whose body is a mirror
// (what the worker last told: place, health, inventory, deaths, what it heard) and whose agent is a
// handle over the channel. The spawn tools of an agent in a worker are answered here, by the hive.
//
// A worker that dies takes its bots with it: each of its members is told to the hive as gone, the
// way a lost connection is, and a re-plan decides what becomes of its part.
import type { ProgramResult } from "../../body/body";
import type { BodyEvent } from "../../body/events";
import { keepClearFrom, keptSites, relayKeepClear, type KeptSite } from "../../body/keepClear";
import type { Observation } from "../../body/observe";
import type { StashResult, TakeBackResult } from "../../body/stash";
import { fromTeam, shareWithTeam, teamNewsNow, type TeamNews } from "../../build/packageTools";
import { processBusy, processLateness, watchProcessLoad, type Lateness } from "../../core/processLoad";
import type { Vec3Like, WorldState } from "../../core/worldState";
import type { BrainBody } from "../brainBody";
import type { TraceFn } from "../loop";
import { Channel, type Port } from "./channel";
import type { Hive, JoinNear, JoinedBody, MemberAgent, RemoteMember, RemoteStart } from "./hive";
import { place, type ProcessSettings, type ProcessSlot } from "./processes";
import type { ContextRef, Mirror, ObservationCut, StartMessage, WorkerLoad } from "./workerSide";

export interface WorkerPoolOptions {
  settings: ProcessSettings;
  /** Starts worker process `id` (from 1) and gives the pipe to it. */
  start(id: number): Port;
  /** This process's own load; default measured (src/core/processLoad.ts). */
  load?: () => { busy: number | null; lateness: Lateness | null };
  /** A line for the console. */
  say?(line: string): void;
  /** A record of the team's processes: when one starts or ends, and every `loadMs` each one's load. */
  trace?(type: string, data: Record<string, unknown>): void;
  /** How often the loads are recorded. Default 30 s. */
  loadMs?: number;
}

/** One process of the team, for the record and the dashboard. */
export interface ProcessView {
  /** 0: the main process. */
  id: number;
  pid: number | null;
  agents: number;
  busy: number | null;
  lateness: Lateness | null;
}

/** The body of a sub-agent in a worker process, as the hive and the dashboard read it here. */
class RemoteBody implements BrainBody {
  mirror: Mirror;
  /** Where it stood when it last asked the planning step (its plan_split brings it). */
  observation: ObservationCut | null = null;
  trace: TraceFn | null = null;
  left = false;
  private readonly events: BodyEvent[] = [];
  private base = 0;
  readonly interrupted: Array<(reason: string) => void> = [];
  readonly programs: Array<(at: number) => void> = [];
  goneListener: ((reason: string) => void) | null = null;

  constructor(readonly name: string, private readonly channel: Channel, mirror: Mirror) {
    this.mirror = mirror;
  }

  runProgram(): Promise<ProgramResult> {
    return Promise.reject(new Error(`${this.name}'s body is in another process: its programs run there`));
  }

  observe(): Observation {
    if (!this.observation) throw new Error(`${this.name}'s body is in another process`);
    // What the hive's planning text reads of it; the rest of an observation is that process's.
    return this.observation as unknown as Observation;
  }

  snapshot(): WorldState {
    const m = this.mirror;
    return { position: { ...m.position }, dimension: m.dimension, health: m.health, food: m.food, inventory: { ...m.inventory }, blockAt: () => null };
  }

  eventCursor(): number {
    return this.base + this.events.length;
  }

  eventsSince(cursor: number): BodyEvent[] {
    return this.events.slice(Math.max(0, cursor - this.base));
  }

  addEvents(events: BodyEvent[]): void {
    this.events.push(...events);
    if (this.events.length > 500) {
      const cut = this.events.length - 500;
      this.events.splice(0, cut);
      this.base += cut;
    }
  }

  interrupt(reason: string): boolean {
    this.channel.note("interrupt", { name: this.name, reason });
    return true;
  }

  username(): string {
    return this.name;
  }

  allowGiveTo(names: readonly string[] | null): void {
    this.channel.note("give", { name: this.name, names: names ? [...names] : null });
  }

  stashAll(options: { timeoutMs: number; signal?: AbortSignal }): Promise<StashResult> {
    return this.gear<StashResult>("stash", { name: this.name, timeoutMs: options.timeoutMs }, options.signal);
  }

  takeBack(chests: Vec3Like[], options: { timeoutMs: number; signal?: AbortSignal }): Promise<TakeBackResult> {
    return this.gear<TakeBackResult>("takeBack", { name: this.name, chests, timeoutMs: options.timeoutMs }, options.signal);
  }

  private async gear<T>(type: string, data: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
    const abort = (): void => this.channel.note("abort", { name: this.name, reason: String(signal?.reason ?? "stopped") });
    signal?.addEventListener("abort", abort);
    if (signal?.aborted) abort();
    try {
      return await this.channel.request<T>(type, data);
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  }
}

/** One worker process as the main process holds it. */
class RemoteWorker {
  readonly bodies = new Map<string, RemoteBody>();
  /** Sub-agents on their way into it. */
  joining = 0;
  load: WorkerLoad | null = null;
  ended: string | null = null;

  constructor(readonly id: number, readonly channel: Channel) {}

  get agents(): number {
    return this.joining + [...this.bodies.values()].filter((b) => !b.left).length;
  }
}

export class WorkerPool {
  private hive: Hive | null = null;
  private readonly workers: RemoteWorker[] = [];
  private nextId = 1;
  private timer: NodeJS.Timeout | null = null;
  private wordsTimer: NodeJS.Timeout | null = null;
  private words: string | null = null;
  /** own1: the agents' names as the workers were told them last. */
  private agents = "";
  private sharing = false;
  private stopped = false;

  constructor(private readonly options: WorkerPoolOptions) {
    if (!options.load) watchProcessLoad();
  }

  /** The hive whose members these processes hold: it answers their agents' spawn tools. */
  attach(hive: Hive): void {
    this.hive = hive;
    this.timer = setInterval(() => this.record(), this.options.loadMs ?? 30_000);
    this.timer.unref?.();
    // chat1: the language of the chat lines is the owners' latest words; every process keeps a copy.
    this.wordsTimer = setInterval(() => {
      this.tellWords();
      this.tellAgents();
    }, 1000);
    this.wordsTimer.unref?.();
  }

  /**
   * The ground kept clear (src/body/keepClear.ts), the package holds and the settlements at work
   * (src/build/packageTools.ts) are each process's own registries: what an agent of this process
   * changes is told to every worker, and what a worker tells to the others. Called once, by the
   * process that has the pool (cliHive.ts).
   */
  shareRegistries(): void {
    this.sharing = true;
    relayKeepClear((owner, sites) => this.broadcast("keepClear", { owner, sites }));
    shareWithTeam((news) => this.broadcast("team", news));
  }

  /** The team's processes now, the main one first. */
  processes(): ProcessView[] {
    const own = this.options.load?.() ?? { busy: processBusy(), lateness: processLateness() };
    return [
      { id: 0, pid: process.pid, agents: this.localAgents(0), busy: own.busy, lateness: own.lateness },
      ...this.live().map((w) => ({ id: w.id, pid: w.load?.pid ?? null, agents: w.agents, busy: w.load?.busy ?? null, lateness: w.load?.lateness ?? null }))
    ];
  }

  /** HiveOptions.room: why no process of the team takes another agent now, or null. */
  room(): string | null {
    const placed = place(this.slots(0), this.options.settings);
    return placed.kind === "none" ? placed.why : null;
  }

  /**
   * HiveOptions.join: the bot joins from the process the rule names: this one (`local`, as before
   * mp1), a worker that has room, or a new worker.
   */
  async join(name: string, near: JoinNear | undefined, local: () => Promise<JoinedBody>): Promise<JoinedBody> {
    if (this.stopped) throw new Error("the team's processes are stopping");
    // The hive counts the one that is joining already; it is not yet in any process.
    const placed = place(this.slots(1), this.options.settings);
    if (placed.kind === "none") throw new Error(`no process of the team has room: ${placed.why}`);
    if (placed.kind === "process" && placed.id === 0) return local();
    const worker = placed.kind === "new" ? this.startWorker() : this.live().find((w) => w.id === placed.id);
    if (!worker) return local();
    worker.joining += 1;
    try {
      const { mirror } = await worker.channel.request<{ mirror: Mirror }>("join", { name, ...(near ? { near } : {}) });
      const body = new RemoteBody(name, worker.channel, mirror);
      worker.bodies.set(name, body);
      // `joining` still counts this one, so the bodies alone are the agents there now.
      const there = worker.agents - worker.joining;
      this.options.say?.(`${name} joined from worker process ${worker.id}${worker.load ? ` (pid ${worker.load.pid})` : ""}: ${there} agent${there === 1 ? "" : "s"} there now`);
      return this.joined(worker, body);
    } finally {
      worker.joining -= 1;
    }
  }

  /** Ends every worker process: each lets its bots leave and exits. After the hive stopped its sub-agents. */
  async stop(waitMs = 8000): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.wordsTimer) clearInterval(this.wordsTimer);
    if (this.sharing) {
      relayKeepClear(null);
      shareWithTeam(null);
    }
    this.record();
    const live = this.live();
    await Promise.all(
      live.map(
        (w) =>
          new Promise<void>((resolve) => {
            const timer = setTimeout(() => {
              w.channel.close();
              resolve();
            }, waitMs);
            timer.unref?.();
            w.channel.onClose(() => {
              clearTimeout(timer);
              resolve();
            });
            w.channel.note("shutdown", { reason: "the team ended" });
          })
      )
    );
  }

  private live(): RemoteWorker[] {
    return this.workers.filter((w) => w.ended === null);
  }

  /** The agents of this process: the hive's count less those in workers (and less `placing`, counted by the hive but nowhere yet). */
  private localAgents(placing: number): number {
    const remote = this.live().reduce((sum, w) => sum + w.agents, 0);
    return Math.max(0, (this.hive?.agentsInGame() ?? 0) - remote - placing);
  }

  private slots(placing: number): ProcessSlot[] {
    const own = this.options.load?.() ?? { busy: processBusy(), lateness: null };
    return [{ id: 0, agents: this.localAgents(placing), busy: own.busy }, ...this.live().map((w) => ({ id: w.id, agents: w.agents, busy: w.load?.busy ?? null }))];
  }

  private broadcast(type: string, data: unknown, except: RemoteWorker | null = null): void {
    for (const w of this.live()) if (w !== except) w.channel.note(type, data);
  }

  private tellWords(): void {
    const words = this.hive?.chatWords() ?? null;
    if (!words || words === this.words) return;
    this.words = words;
    this.broadcast("chatWords", { words });
  }

  /** own1: which names are agents (Hive.agentNames): to every worker when the list changed, and before an agent starts there. */
  private tellAgents(): void {
    const told = this.agentsNote();
    const now = JSON.stringify(told);
    if (now === this.agents) return;
    this.agents = now;
    this.broadcast("agents", told);
  }

  /** own1: the team's agents by name; chat4: and which of them are sub-agents in the game now (a line that names one waits for the hive's ruling). */
  private agentsNote(): { names: string[]; subs: string[]; talking: string[] } {
    return {
      names: this.hive?.agentNames() ?? [],
      subs: (this.hive?.addresseeAgents() ?? []).filter((a) => a.parent !== null).map((a) => a.name),
      // The players whose line before was a sub-agent's: their next line with no name in it is ruled on too.
      talking: this.hive?.addressees.talking() ?? []
    };
  }

  private record(): void {
    try {
      if (this.workers.length > 0) this.options.trace?.("process_load", { processes: this.processes() });
    } catch {
      // the record is no reason to fail
    }
  }

  private startWorker(): RemoteWorker {
    const id = this.nextId++;
    const channel = new Channel(this.options.start(id));
    const worker = new RemoteWorker(id, channel);
    this.workers.push(worker);
    this.options.say?.(`starting worker process ${id}: this process holds its share of the team (at most ${this.options.settings.perProcess} agents each, BRAIN_AGENTS_PER_PROCESS)`);
    this.options.trace?.("process_start", { id });
    const bodyOf = (name: string): RemoteBody | undefined => worker.bodies.get(name);
    channel.on<{ name: string; mirror: Mirror }>("status", (d) => {
      const body = bodyOf(d.name);
      if (body) body.mirror = d.mirror;
    });
    channel.on<{ name: string; events: BodyEvent[] }>("events", (d) => bodyOf(d.name)?.addEvents(d.events));
    channel.on<{ name: string; type: string; data: Record<string, unknown> }>("trace", (d) => bodyOf(d.name)?.trace?.(d.type, d.data));
    channel.on<{ name: string; reason: string }>("interrupted", (d) => {
      for (const l of bodyOf(d.name)?.interrupted ?? []) l(d.reason);
    });
    channel.on<{ name: string; at: number }>("program", (d) => {
      const body = bodyOf(d.name);
      if (!body) return;
      body.mirror = { ...body.mirror, programAt: d.at };
      for (const l of body.programs) l(d.at);
    });
    channel.on<{ name: string; reason: string }>("gone", (d) => {
      const body = bodyOf(d.name);
      if (body && !body.left) body.goneListener?.(d.reason);
    });
    channel.on<WorkerLoad>("load", (d) => {
      worker.load = d;
    });
    channel.on<{ pid: number }>("ready", (d) => {
      worker.load ??= { pid: d.pid, agents: 0, busy: null, lateness: null };
    });
    channel.on<{ who: string; line: string }>("say", (d) => this.options.say?.(`${d.who}: ${d.line}`));
    channel.on<{ owner: string; sites: KeptSite[] }>("keepClear", (d) => {
      keepClearFrom(d.owner, d.sites);
      this.broadcast("keepClear", d, worker);
    });
    channel.on<TeamNews>("team", (d) => {
      fromTeam(d);
      this.broadcast("team", d, worker);
    });
    channel.on<ContextRef>("open", (d) => void this.hive?.remoteContext(d.name, d.entry, d.route, true));
    channel.handle<ContextRef & { tool: string; args: unknown; hint?: string | null; observation?: ObservationCut | null }, string>("tool", (d) => {
      const handler = this.hive?.remoteContext(d.name, d.entry, d.route) ?? null;
      if (!handler || !this.hive) return `error: ${d.tool} failed: ${d.name} is not an agent of this team now.`;
      if (d.tool === "plan_split") {
        this.hive.remoteHint(d.name, d.entry.id, d.hint ?? null);
        const body = bodyOf(d.name);
        if (body) body.observation = d.observation ?? null;
      }
      return handler.execute(d.tool, d.args);
    });
    // chat4: for whom an owner's line is that names a sub-agent: the hive's one ruling, for that process's agents too.
    channel.handle<{ from: string; text: string }, string[]>("addressee", async (d) => [...((await this.hive?.addressees.rule(d)) ?? [])]);
    channel.handle<ContextRef & { what: "turn" | "context" | "finish" }, { text: string | null }>("read", async (d) => {
      const handler = this.hive?.remoteContext(d.name, d.entry, d.route) ?? null;
      if (!handler) return { text: null };
      if (d.what === "turn") return { text: handler.pending() };
      if (d.what === "context") {
        // rt4: the hive reads the owner's lines since (its router's model) before it names the owner's number.
        await handler.prepare?.("context");
        return { text: handler.context?.() ?? "" };
      }
      return { text: handler.holdFinish?.(true) ?? null };
    });
    channel.onClose((why) => {
      if (worker.ended !== null) return;
      worker.ended = why;
      const lost = [...worker.bodies.values()].filter((b) => !b.left);
      if (!this.stopped) this.options.say?.(`worker process ${id} is gone (${why})${lost.length > 0 ? `, and with it ${lost.map((b) => b.name).join(", ")}` : ""}`);
      this.options.trace?.("process_end", { id, why, lost: lost.map((b) => b.name) });
      for (const body of lost) {
        try {
          body.goneListener?.(`its worker process is gone (${why})`);
        } catch {
          // the next one is told all the same
        }
      }
    });
    // What every process of the team knows: the ground kept clear, the settlements and holds, the owners' latest words.
    for (const kept of keptSites()) channel.note("keepClear", kept);
    if (this.sharing) for (const news of teamNewsNow()) channel.note("team", news);
    if (this.words) channel.note("chatWords", { words: this.words });
    channel.note("agents", this.agentsNote());
    return worker;
  }

  private joined(worker: RemoteWorker, body: RemoteBody): JoinedBody {
    const { channel } = worker;
    const { name } = body;
    const agent = (start: RemoteStart): MemberAgent => {
      body.trace = start.trace;
      const { trace: _trace, ...rest } = start;
      const message: StartMessage = { name, ...rest };
      return {
        run: async () => {
          // own1: the agent's own name among them, before its first chat line is read.
          this.tellAgents();
          const { error } = await channel.request<{ error: string | null }>("start", message);
          if (error) throw new Error(error);
        },
        stop: (reason = "stopped") => channel.note("stop", { name, reason }),
        usage: () => body.mirror.usage,
        status: () => body.mirror.agent
      };
    };
    const remote: RemoteMember = {
      agent,
      tasks: { get: (id) => (body.mirror.saved && body.mirror.saved.id === id ? body.mirror.saved : null) },
      onInterrupted: (listener) => void body.interrupted.push(listener),
      onProgram: (listener) => void body.programs.push(listener)
    };
    return {
      body,
      remote,
      leave: async () => {
        if (body.left) return;
        body.left = true;
        // A worker that is gone has let its bots go already.
        if (worker.ended === null) await channel.request("leave", { name }).catch(() => undefined);
      },
      onGone: (listener) => {
        body.goneListener = listener;
      }
    };
  }
}
