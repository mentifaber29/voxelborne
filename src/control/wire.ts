import path from "node:path";
import { describePerception, resolvePerception } from "../body/perception";
import type { BrainBody } from "../brain/brainBody";
import { memoryRoot } from "../brain/config";
import type { LlmClient } from "../brain/llm/types";
import { describeSpawnSettings, type SpawnSettings } from "../brain/spawn/settings";
import type { TaskQueue } from "../brain/tasks/queue";
import type { TaskStore } from "../brain/tasks/store";
import { Budget, budgetedClient } from "./budget";
import { ledgerRoot } from "./evalUsage";
import { ControlHub, type BoardSource, type HiveSource, type RootSource } from "./hub";
import { Peers } from "./peers";
import { Registry, serverRef, type Registration } from "./registry";
import { DEV_ORIGINS, startControlServer, type RunningControlServer } from "./server";
import { DEFAULT_PLANNER_URL, UI_BUILD_DIR } from "./staticPage";
import { supervisorPort } from "../supervisor/config";
import { AGENT_BOUNDS, applySettingsToEnv, defaultSettings, readSettings, type SettingFlags } from "./settings";
import { SPAWN_DEFAULTS } from "../brain/spawn/settings";
import type { EffectiveSetting, ProcessKind, SettingsView, UsageSource } from "./types";

/** src/control -> the repository root, the same from tsx and from dist/. */
export const REPO_ROOT = path.resolve(__dirname, "..", "..");

/** pipeline/ui's build and the planner's address: src/control/staticPage.ts, shared with the supervisor (ctl1c). */
export { DEFAULT_PLANNER_URL, UI_BUILD_DIR };

export const DEFAULT_CONTROL_PORT = 8770;
/** Ports tried after a busy one before any free port is taken (the registry finds it anyway). */
const PORT_TRIES = 10;

/** What the hive of `npm run agent` tells the control service (src/brain/spawn/cliHive.ts). */
export interface HiveControl {
  tap(name: string, type: string, data: Record<string, unknown>): void;
  /** mp1: `tasks` is read only (get): a sub-agent in a worker process has its plans there, and a view of them here. */
  subStores(name: string, stores: { tasks: Pick<TaskStore, "get">; queue: TaskQueue }): void;
  subJoined(name: string, body: BrainBody): void;
  subTrace(name: string, file: string): void;
  budgeted(client: LlmClient, source?: UsageSource): LlmClient;
  /** The owner's budget for what is not a chat model's call (w9: a design through /v1). */
  usageSink(): UsageSink;
}

/** What a build's design through /v1 needs of the owner's budget (w9): may it start, and what it cost. */
export interface UsageSink {
  spent(): string | null;
  record(model: string, usage: { inputTokens: number; cachedInputTokens: number; outputTokens: number }, source: UsageSource): void;
}

export interface ControlStart {
  /** The server the agents play on; null for the service alone (`npm run control`). */
  server: string | null;
  /** Its address, for the overview's grouping by server (w7b). */
  address?: { host: string; port: number; pool: number | null } | null;
  /** What the process runs, in a few words (the registry's label). */
  label?: string;
  world: string | null;
  /** The sub-agent settings the process runs with. */
  spawn: SpawnSettings;
  /** The working model and the planner's, as their clients name them. */
  models: string[];
  hive?: HiveSource | null;
  /** ctl4: the team's board and its names, for a process that runs a team. */
  board?: { source: BoardSource; team: string[] } | null;
  say?: (line: string) => void;
}

interface ControlMode {
  kind: ProcessKind;
  /** The settings file goes into the environment (`npm run agent`); an eval run never reads it. */
  applySettings: boolean;
  flags: SettingFlags;
  /** The settings' and the ledger's directory, when not memoryRoot (6v: an eval run's is the owner's, ledgerRoot). */
  root?: string;
  /** The budget to show, when the process has one already (6v: the eval run's ledger, EvalLedger). */
  budget?: Budget;
}

/**
 * The control service as `npm run agent` uses it (src/brain/cli.ts):
 *
 * 1. `prepare` before the settings are read: the settings file goes into the environment where it
 *    sets nothing (flags and variables win), and the budget is opened;
 * 2. `budgeted` around every model client, so every call counts against the budget;
 * 3. `start` once the process holds its server: the hub and the HTTP service (CONTROL_PORT,
 *    default 8770, the next free one up to 8779, then any free one; CONTROL_PORT=off: none), and the
 *    process's entry in the registry, through which every service's page lists and reaches the others;
 * 4. `tap` beside each TraceWriter, `addRoot` for each agent, the HiveControl for sub-agents;
 * 5. `stop` at the end.
 *
 * An eval run (src/control/evalRun.ts) uses `observe` instead: the same service on any free port,
 * without the settings file or the budget's limit in its run. Since 6v it shows the owner's ledger
 * (src/control/evalUsage.ts ledgerRoot), into which the run records its calls as kind "eval".
 */
export class Control implements HiveControl {
  readonly root: string;
  readonly budget: Budget;
  readonly hub: ControlHub;
  private readonly effective: EffectiveSetting[];
  private server: RunningControlServer | null = null;
  private registration: Registration | null = null;
  private readonly readOnly: boolean;

  private constructor(private readonly env: NodeJS.ProcessEnv, private readonly mode: ControlMode) {
    this.root = mode.root ?? memoryRoot(env);
    const { settings, exists } = readSettings(this.root);
    // An eval run shows what it runs with (its variables, else the defaults), and leaves its env alone.
    // Its sub-agents' defaults are an eval run's own (off), not `npm run agent`'s.
    this.effective = mode.applySettings ? applySettingsToEnv(env, exists ? settings : null, mode.flags) : applySettingsToEnv({ ...env }, null, mode.flags, defaultSettings(SPAWN_DEFAULTS));
    this.budget = mode.budget ?? new Budget({ root: this.root });
    this.readOnly = /^(on|true|yes|1)$/i.test((env.CONTROL_READONLY ?? "").trim());
    this.hub = new ControlHub({ budget: this.budget, settings: () => this.settingsView() });
  }

  /** Reads the settings file into `env` (throws SettingsError on a broken file, saying where). */
  static prepare(env: NodeJS.ProcessEnv, flags: SettingFlags = {}, kind: ProcessKind = "agent"): Control {
    return new Control(env, { kind, applySettings: true, flags });
  }

  /**
   * For a process that only shows its agents (an eval run): the settings file stays out of its run.
   * Its settings and ledger are the owner's (6v, ledgerRoot), its budget the run's ledger when given.
   */
  static observe(env: NodeJS.ProcessEnv, kind: ProcessKind = "eval", budget?: Budget): Control {
    return new Control(env, { kind, applySettings: false, flags: {}, root: budget ? path.dirname(budget.ledgerFile) : ledgerRoot(env).dir, ...(budget ? { budget } : {}) });
  }

  settingsView(): SettingsView {
    let file: ReturnType<typeof readSettings>;
    try {
      file = readSettings(this.root);
    } catch {
      // broken since the start: what the budget last read
      file = { settings: this.budget.settings(), exists: true, file: path.join(this.root, "settings.json") };
    }
    return { file: file.file, exists: file.exists, saved: file.settings, effective: this.effective, bounds: { ...AGENT_BOUNDS }, readOnly: this.readOnly };
  }

  budgeted(client: LlmClient, source?: UsageSource): LlmClient {
    return budgetedClient(client, this.budget, source);
  }

  usageSink(): UsageSink {
    return { spent: () => this.budget.exhausted(), record: (model, usage, source) => this.budget.record(model, usage, source) };
  }

  /** The ports to try: CONTROL_PORT (default 8770) and the nine after it, then any free one; an eval run takes any free one. */
  private ports(): number[] | null {
    const setting = (this.env.CONTROL_PORT ?? "").trim().toLowerCase();
    if (setting === "off") return null;
    if (this.mode.kind === "eval") return [0];
    const first = setting === "" ? DEFAULT_CONTROL_PORT : Number(setting);
    if (!Number.isInteger(first) || first < 0 || first > 65535) throw new Error(`CONTROL_PORT must be a port number (0: any free one) or off, got "${setting}"`);
    if (first === 0) return [0];
    const tries = Array.from({ length: PORT_TRIES }, (_, i) => first + i).filter((p) => p <= 65535);
    return [...tries, 0];
  }

  async start(o: ControlStart): Promise<void> {
    const say = o.say ?? ((line: string) => console.log(line));
    if (this.mode.applySettings) {
      for (const model of o.models) this.budget.use(model);
      const unpriced = this.budget.unpricedModels();
      if (unpriced.length > 0) throw new Error(`The dollar budget cannot be counted: no price for ${unpriced.join(", ")} in ${this.settingsView().file} (add it in the dashboard, or clear the dollar limit).`);
      const spent = this.budget.exhausted();
      if (spent) say(`Budget: ${spent}. The agents start, and every task ends at once as a limit until it is raised or reset.`);
    }
    const perception = describePerception(resolvePerception({ env: this.env, fallback: "open" }).perception);
    const plannerUrl = (this.env.PIPELINE_PLANNER_URL ?? "").trim() || DEFAULT_PLANNER_URL;
    const ref = o.address ? serverRef(o.address.host, o.address.port, o.address.pool) : null;
    const label = o.label ?? (this.mode.kind === "control" ? "npm run control" : this.mode.kind);
    this.hub.setProcess({ kind: this.mode.kind, label, serverRef: ref, server: o.server, world: o.world, model: o.models[0] ?? null, plannerModel: o.models[1] ?? null, perception, spawn: describeSpawnSettings(o.spawn), plannerUrl, readOnly: this.readOnly });
    this.hub.attachHive(o.hive ?? null);
    this.hub.attachBoard(o.board?.source ?? null, o.board?.team ?? []);
    this.hub.start();
    const ports = this.ports();
    if (!ports) return;
    const registry = new Registry({ dir: this.registryDir() });
    const peers = new Peers({ registry, selfId: () => this.registration?.id ?? null, selfSummary: () => this.hub.summary() });
    // ctl1c: the Control page is the supervisor's own page on the PC; this service only names it.
    let supervisorPage: string | undefined;
    try {
      supervisorPage = `http://127.0.0.1:${supervisorPort(this.env)}/#/control`;
    } catch {
      supervisorPage = undefined;
    }
    for (const port of ports) {
      try {
        this.server = await startControlServer({ hub: this.hub, budget: this.budget, root: this.root, port, readOnly: this.readOnly, uiDir: UI_BUILD_DIR, plannerUrl, extraOrigins: DEV_ORIGINS, peers, supervisorPage });
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
      }
    }
    if (!this.server) {
      say("Dashboard: no port was free; the agents run without it.");
      return;
    }
    try {
      this.registration = registry.register({ port: this.server.port, kind: this.mode.kind, label, server: ref, checkout: REPO_ROOT });
      this.hub.setProcess({ id: this.registration.id });
    } catch (error) {
      say(`Dashboard: not in the registry at ${registry.dir} (${error instanceof Error ? error.message : String(error)}); other pages do not list this process.`);
    }
    if (this.mode.kind !== "eval") say(`Dashboard: ${this.server.url} (${this.readOnly ? "read-only" : "settings, budget and tasks can be changed there"}; every agent process and eval run is listed there; CONTROL_PORT=off turns it off)`);
  }

  private registryDir(): string | undefined {
    const dir = (this.env.CONTROL_REGISTRY_DIR ?? "").trim();
    return dir || undefined;
  }

  get url(): string | null {
    return this.server?.url ?? null;
  }

  get id(): string | null {
    return this.registration?.id ?? null;
  }

  tap(name: string, type: string, data: Record<string, unknown>): void {
    this.hub.tap(name, type, data);
  }

  addRoot(source: RootSource): void {
    this.hub.addRoot(source);
  }

  attachHive(hive: HiveSource | null): void {
    this.hub.attachHive(hive);
  }

  subStores(name: string, stores: { tasks: Pick<TaskStore, "get">; queue: TaskQueue }): void {
    this.hub.subStores(name, stores);
  }

  subJoined(name: string, body: BrainBody): void {
    this.hub.subJoined(name, body);
  }

  subTrace(name: string, file: string): void {
    this.hub.subTrace(name, file);
  }

  async stop(): Promise<void> {
    // Out of the list first: a page that asks now does not offer a process that is closing.
    this.registration?.remove();
    this.registration = null;
    this.hub.lookAll();
    this.hub.stop();
    if (this.mode.applySettings) this.budget.flush();
    await this.server?.close();
    this.server = null;
  }
}
