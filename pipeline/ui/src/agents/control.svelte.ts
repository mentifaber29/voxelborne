/* The agents' side of the dashboard: one store, fed by the control service's
 * event stream (src/control/server.ts in the agent's repository).
 *
 * Every agent process and eval run has a control service, and each serves this
 * page; the one that served it lists them all (/control/peers, every two
 * seconds) and passes /control/peers/<id>/... on to the one chosen in the
 * header. Choosing one swaps the stream: the views below always show one
 * process, and the overview all of them in a few lines each.
 *
 * The stream opens with the whole state, replays the trace records the service
 * kept and then sends every change as it happens: an agent's view (where it is,
 * its task and plan step, its inventory, its tokens), each trace record (model
 * calls, tool calls, chat lines, tasks, sub-agents), structures, the budget and
 * the settings. EventSource reconnects by itself and sends the last record's id,
 * so a reconnect resumes where the page was rather than starting over.
 *
 * The records are kept as raw arrays replaced on every push: a model call's
 * record carries kilobytes of text, and deep proxies on thousands of them would
 * cost more than the redraw they save.
 */
import type {
  AgentView,
  BoardTaskView,
  BoardView,
  BudgetView,
  ControlSettings,
  ControlState,
  NavDecisionView,
  PeersView,
  PeerView,
  ProcessView,
  SettingsSaved,
  SettingsView,
  StructureView,
  TaskView,
  TraceEventView,
} from "./types";
import { LiveOverlays, type OverlayState } from "../overlay/overlay";
import { listed } from "./processes";
import { toast } from "../ui/toast.svelte";

const OWN = "/control";
/** The hub's OVERLAY_ONLY (src/control/hub.ts): streamed for the overlay, not kept as records. */
const OVERLAY_ONLY = new Set(["hotbar", "held", "equipment", "vitals", "mc_call"]);
/** Records kept per agent in the page; the trace file has them all. */
const KEEP = 1500;
/** How often the list of processes is asked for. */
const PEERS_EVERY_MS = 2000;
/** The overview: every process in a few lines; its settings and budget are the page's own service's. */
export const OVERVIEW = "overview";
const REMEMBERED = "agents.process";

export type StreamStatus = "connecting" | "live" | "reconnecting" | "absent";
/** The tabs of an agent's detail, by the name the address carries (ui1: `#/agents/<process>/<agent>/<tab>`).
 *  ui2: "structures", the process's structures, which had a column of their own beside the detail. */
export const DETAIL_TABS = ["calls", "messages", "events", "navigator", "inventory", "replay", "structures"] as const;
export type DetailTab = (typeof DETAIL_TABS)[number];
/** nav1: decisions kept per agent in the page (the service keeps as many). */
const DECISIONS_KEPT = 100;

function remembered(): string | null {
  try {
    return sessionStorage.getItem(REMEMBERED);
  } catch {
    return null;
  }
}

function remember(id: string): void {
  try {
    sessionStorage.setItem(REMEMBERED, id);
  } catch {
    // a page without storage starts on the overview after a reload
  }
}

class ControlStore {
  stream = $state<StreamStatus>("connecting");
  process = $state<ProcessView | null>(null);
  agents = $state.raw<AgentView[]>([]);
  structures = $state.raw<StructureView[]>([]);
  /** ctl4: the team's board of the process shown (null: one agent, or a service before ctl4). */
  board = $state.raw<BoardView | null>(null);
  budget = $state.raw<BudgetView | null>(null);
  settings = $state.raw<SettingsView | null>(null);
  /** Trace records by agent, oldest first. */
  records = $state.raw<Record<string, TraceEventView[]>>({});
  /** nav1: the fortress search's navigator decisions by agent, oldest first (their images are fetched by URL). */
  decisions = $state.raw<Record<string, NavDecisionView[]>>({});
  /** ov1: each agent's overlay (hotbar, gear, what it is doing): the hub's snapshot and the records after it. */
  overlays = $state.raw<Record<string, OverlayState>>({});
  private readonly live = new LiveOverlays();
  selected = $state<string | null>(null);
  tab = $state<DetailTab>("calls");
  message = $state("");
  messageKind = $state<"info" | "error">("info");
  /** Bumped every few seconds so "12 s ago" ages without an event. */
  tick = $state(Date.now());
  /** Every process the registry lists, as the page's own service sees them. */
  peers = $state.raw<PeersView | null>(null);
  /** The process the views show: OVERVIEW, or a registry id. */
  target = $state<string>(OVERVIEW);
  /** The process that served this page no longer answers: every view here is stale. */
  ownGone = $state(false);
  private ownMisses = 0;

  private source: EventSource | null = null;
  private lastSeq = 0;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private peersTimer: ReturnType<typeof setInterval> | null = null;
  /** Bumped on every switch: an answer for the process shown before is dropped. */
  private generation = 0;

  readonly selectedAgent = $derived(this.agents.find((a) => a.name === this.selected) ?? null);
  /** The chosen process in the list (null on the overview, or once it ended). */
  readonly targetPeer = $derived<PeerView | null>(this.target === OVERVIEW ? null : (this.peers?.processes.find((p) => p.entry.id === this.target) ?? null));
  /** Whether the views show another process than the page's own (writes go there through this one). */
  readonly remote = $derived(this.target !== OVERVIEW && this.target !== this.peers?.self && this.target !== "self");

  /** Where the chosen process's /control is: this service's own, or through it. */
  private base(): string {
    return this.remote ? `${OWN}/peers/${encodeURIComponent(this.target)}` : OWN;
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.base()}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    if (!response.ok) throw new Error((payload as { detail?: string } | null)?.detail || `HTTP ${response.status}`);
    return payload as T;
  }

  /** Whether this page's server is the agent control service (the planner's own server is not). */
  async probe(): Promise<boolean> {
    try {
      const response = await fetch(`${OWN}/state`);
      if (!response.ok) return false;
      this.applyState((await response.json()) as ControlState);
      await this.refreshPeers();
      const before = remembered();
      if (before && before !== OVERVIEW && this.peers?.processes.some((p) => p.entry.id === before && listed(p))) {
        this.target = before;
        await this.loadState();
      }
      return true;
    } catch {
      return false;
    }
  }

  connect(): void {
    if (!this.ticker) this.ticker = setInterval(() => (this.tick = Date.now()), 5000);
    if (!this.peersTimer) this.peersTimer = setInterval(() => void this.refreshPeers(), PEERS_EVERY_MS);
    this.openStream();
  }

  private openStream(): void {
    this.source?.close();
    const generation = this.generation;
    const source = new EventSource(`${this.base()}/events?since=${this.lastSeq}`);
    this.source = source;
    this.stream = "connecting";
    const current = () => generation === this.generation;
    source.onopen = () => current() && (this.stream = "live");
    source.onerror = () => {
      if (!current()) return;
      // EventSource tries again by itself; CLOSED means it gave up (a 4xx, or the process ended).
      this.stream = source.readyState === EventSource.CLOSED ? "absent" : "reconnecting";
    };
    const on = <T>(event: string, take: (data: T) => void) =>
      source.addEventListener(event, (e) => {
        if (current()) take(JSON.parse((e as MessageEvent<string>).data) as T);
      });
    on<ControlState>("state", (s) => this.applyState(s));
    on<AgentView>("agent", (a) => this.putAgent(a));
    on<TraceEventView>("trace", (t) => this.addRecord(t));
    on<NavDecisionView>("decision", (d) => this.putDecision(d));
    on<StructureView>("structure", (s) => {
      const others = this.structures.filter((x) => !(x.id === s.id && x.agent === s.agent));
      this.structures = [...others, s];
    });
    on<BudgetView>("budget", (b) => (this.budget = b));
    on<SettingsView>("settings", (s) => (this.settings = s));
    on<BoardView>("board", (b) => (this.board = b));
  }

  disconnect(): void {
    this.source?.close();
    this.source = null;
    if (this.ticker) clearInterval(this.ticker);
    if (this.peersTimer) clearInterval(this.peersTimer);
    this.ticker = this.peersTimer = null;
  }

  /** Shows another process (or the overview) without a reload. */
  async select(id: string): Promise<void> {
    if (id === this.target) return;
    this.generation += 1;
    this.source?.close();
    this.source = null;
    this.target = id;
    remember(id);
    this.process = null;
    this.agents = [];
    this.structures = [];
    this.board = null;
    // ui2: the Settings page fills its form from these: a form of the process
    // shown before must not be filled while the next one's state is on its way.
    this.settings = null;
    this.records = {};
    this.decisions = {};
    this.live.clear();
    this.overlays = {};
    this.selected = null;
    this.lastSeq = 0;
    this.message = "";
    await this.loadState();
    if (this.peersTimer) this.openStream();
  }

  private async loadState(): Promise<void> {
    const generation = this.generation;
    try {
      const state = await this.call<ControlState>("GET", "/state");
      if (generation === this.generation) this.applyState(state);
    } catch (error) {
      if (generation === this.generation) this.say(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async refreshPeers(): Promise<void> {
    try {
      const response = await fetch(`${OWN}/peers`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const peers = (await response.json()) as PeersView;
      const before = this.targetPeer;
      this.peers = peers;
      this.ownMisses = 0;
      this.ownGone = false;
      if (this.target !== OVERVIEW && this.remote && !peers.processes.some((p) => p.entry.id === this.target)) {
        const what = before ? `${before.entry.label} on ${before.entry.server?.label ?? "no server"}` : "The process";
        await this.select(OVERVIEW);
        this.say(`${what} ended; this is the overview.`);
      }
    } catch {
      // Twice in a row: the process that served this page ended (an eval run that finished).
      this.ownMisses += 1;
      if (this.ownMisses >= 2) this.ownGone = true;
    }
  }

  /** Other processes' own pages, the steadiest first, for when this page's process ended. */
  elsewhere(): Array<{ url: string; label: string }> {
    const rank = { control: 0, agent: 1, eval: 2 } as const;
    return (this.peers?.processes ?? [])
      .filter((p) => !p.self && p.entry.port > 0)
      .sort((a, b) => rank[a.entry.kind] - rank[b.entry.kind] || a.entry.startedAt - b.entry.startedAt)
      .map((p) => ({ url: `http://127.0.0.1:${p.entry.port}/#agents`, label: `${p.entry.label}${p.entry.server ? ` on ${p.entry.server.label}` : ""}` }));
  }

  private applyState(s: ControlState): void {
    this.process = s.process;
    this.agents = s.agents;
    let changed = false;
    for (const a of s.agents) changed = this.live.takeView(a) || changed;
    if (changed) this.overlays = this.live.snapshot();
    this.structures = s.structures;
    this.board = s.board ?? null;
    // A service before nav1 sends no decisions; a state after a reconnect has them all again.
    const decisions: Record<string, NavDecisionView[]> = {};
    for (const d of s.decisions ?? []) (decisions[d.agent] ??= []).push(d);
    this.decisions = decisions;
    this.budget = s.budget;
    this.settings = s.settings;
    if (!this.selected || !s.agents.some((a) => a.name === this.selected)) this.selected = s.agents[0]?.name ?? null;
  }

  private putAgent(a: AgentView): void {
    if (this.live.takeView(a)) this.overlays = this.live.snapshot();
    const i = this.agents.findIndex((x) => x.name === a.name);
    this.agents = i === -1 ? [...this.agents, a] : this.agents.map((x, j) => (j === i ? a : x));
    if (!this.selected) this.selected = a.name;
  }

  private addRecord(t: TraceEventView): void {
    if (this.live.takeRecord(t)) this.overlays = this.live.snapshot();
    // ov1: the overlay's frequent records (the hub keeps none of them, src/control/hub.ts OVERLAY_ONLY)
    // go to the overlay only, not into the records the tabs list.
    if (OVERLAY_ONLY.has(t.type)) return;
    // A replay after a reconnect may repeat what the page has.
    if (t.seq <= this.lastSeq) return;
    this.lastSeq = t.seq;
    const list = this.records[t.agent] ?? [];
    const next = list.length >= KEEP ? [...list.slice(list.length - KEEP + 1), t] : [...list, t];
    this.records = { ...this.records, [t.agent]: next };
  }

  /** nav1: a decision, new (appended) or changed (its images came, the search's line on it). */
  private putDecision(d: NavDecisionView): void {
    const list = this.decisions[d.agent] ?? [];
    const i = list.findIndex((x) => x.id === d.id);
    const next = i === -1 ? [...list, d].slice(-DECISIONS_KEPT) : list.map((x, j) => (j === i ? d : x));
    this.decisions = { ...this.decisions, [d.agent]: next };
  }

  decisionsOf(name: string | null): NavDecisionView[] {
    return name ? (this.decisions[name] ?? []) : [];
  }

  /** nav1: a decision's image from the chosen process; its start in the URL, as a decision's id is the process's own. */
  decisionImageUrl(d: NavDecisionView, index: number): string {
    return `${this.base()}/agents/${encodeURIComponent(d.agent)}/decisions/${d.id}/images/${index}?p=${this.process?.startedAt ?? 0}`;
  }

  overlayOf(name: string | null): OverlayState | null {
    return name ? (this.overlays[name] ?? null) : null;
  }

  recordsOf(name: string | null): TraceEventView[] {
    return name ? (this.records[name] ?? []) : [];
  }

  /** The chosen process's trace file of an agent, as a link. */
  traceUrl(agent: string): string {
    return `${this.base()}/agents/${encodeURIComponent(agent)}/trace`;
  }

  say(text: string, kind: "info" | "error" = "info"): void {
    this.message = text;
    this.messageKind = kind;
  }

  /** ui2: what an action came to, in the status line as before and as a toast, which every page shows. */
  private report(text: string, kind: "info" | "error" | "ok" = "ok"): void {
    this.say(text, kind === "error" ? "error" : "info");
    toast(text, kind);
  }

  private failed(error: unknown): void {
    this.report(error instanceof Error ? error.message : String(error), "error");
  }

  async saveSettings(settings: ControlSettings): Promise<SettingsSaved | null> {
    try {
      const saved = await this.call<SettingsSaved>("PUT", "/settings", settings);
      this.settings = saved.settings;
      this.report(`Saved. Now: ${saved.live.join(", ")}. At the next start: ${saved.nextStart.join(", ")}.`);
      return saved;
    } catch (error) {
      this.failed(error);
      return null;
    }
  }

  async resetBudget(): Promise<void> {
    try {
      this.budget = await this.call<BudgetView>("POST", "/budget/reset", {});
      this.report("The budget counts from now.");
    } catch (error) {
      this.failed(error);
    }
  }

  async addTask(agent: string, goal: string, urgent: boolean): Promise<boolean> {
    try {
      const { task, added } = await this.call<{ task: TaskView; added: boolean }>("POST", `/agents/${encodeURIComponent(agent)}/tasks`, { goal, urgent });
      this.report(added ? `${agent}: queued "${task.goal}" (${task.priority}).` : `${agent} has that task already (${task.state}).`, added ? "ok" : "info");
      return true;
    } catch (error) {
      this.failed(error);
      return false;
    }
  }

  /** ctl4: a task for the team, as `npm run agent -- --add "..." --team`: the first agent that is free takes it. */
  async addToBoard(goal: string): Promise<boolean> {
    try {
      const { task, added } = await this.call<{ task: BoardTaskView; added: boolean }>("POST", "/board/tasks", { goal });
      this.report(added ? `On the team's board: "${task.goal}" (${task.id}).` : `The board has that task already (${task.id}, ${task.state}).`, added ? "ok" : "info");
      return true;
    } catch (error) {
      this.failed(error);
      return false;
    }
  }

  /** ctl4: an open task off the team's board, as `--cancel b<n>`: its claimer stops it when it looks. */
  async cancelOnBoard(task: BoardTaskView): Promise<void> {
    try {
      await this.call<BoardTaskView>("POST", `/board/tasks/${encodeURIComponent(task.id)}/cancel`, {});
      this.report(`Off the team's board: "${task.goal}" (${task.id}).`);
    } catch (error) {
      this.failed(error);
    }
  }

  async cancelTask(agent: string, task: TaskView): Promise<void> {
    try {
      await this.call<TaskView>("POST", `/agents/${encodeURIComponent(agent)}/tasks/${encodeURIComponent(task.id)}/cancel`, {});
      this.report(`${agent}: cancelled "${task.goal}".`);
    } catch (error) {
      this.failed(error);
    }
  }
}

export const control = new ControlStore();
