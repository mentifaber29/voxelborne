import type { HiveOptions } from "../brain/spawn/hive";
import { loadSpawnSettings } from "../brain/spawn/settings";
import { describeServer, type EvalConfig } from "../eval/config";
import { TraceWriter, type TraceOptions } from "../eval/trace";
import type { EvalLedger } from "./evalUsage";
import type { BoardSource, HiveSource, RootSource } from "./hub";
import { Control } from "./wire";

/**
 * An eval run in the dashboard (w7b): each run of `npm run eval` (each worker of --parallel, each
 * run of a sequential eval in turn) has a control service of its own on a free port, in the
 * registry for as long as the run lasts, so the page of any process lists it under its server.
 *
 * It only shows: the run's settings come from its environment and its scenario as before (the
 * settings file is never read), and its model calls are never limited by the owner's budget (the
 * scenario's budget limits a run). Since 6v they are recorded in the owner's ledger as kind "eval",
 * in the statistics only (src/control/evalUsage.ts, also with CONTROL_PORT=off); the service shows
 * that ledger. Tasks from the dashboard go to its agents' queues as they go to `npm run agent`'s.
 *
 * What it sees: every record of the run's trace (the harness's own, the agents', the sub-agents'),
 * by the bot that wrote it (a record without `bot` is the run's first bot's), less the harness's
 * samples every few seconds; and through `addRoot` and `watchHive`, the agents' bots, plans and queues.
 */

/** What an agent adapter gives the run's dashboard (AgentRunContext.control). */
export interface RunControl {
  /** A staying agent of the run (one per bot; again for each generation after a restart). */
  addRoot(source: Omit<RootSource, "traceFile">): void;
  /** The hive's options, with its sub-agents' bots and stores told to the dashboard on the way. */
  watchHive(options: HiveOptions): HiveOptions;
  attachHive(hive: HiveSource | null): void;
  /** ctl4: a team scenario's board, for the dashboard's view of it. */
  attachBoard?(board: BoardSource | null, team: readonly string[]): void;
}

/** The harness's samples (tick times, the bot's state) every few seconds: in the trace file only. */
const NOT_SHOWN = new Set(["tick", "tick_error", "state"]);

export interface EvalRunInfo {
  scenario: string;
  agent: string;
  run: number;
  config: Pick<EvalConfig, "mcHost" | "mcPort" | "server" | "botUsername">;
  tracePath: string;
}

export class EvalRunControl implements RunControl {
  private constructor(
    private readonly control: Control,
    private readonly root: string,
    private readonly tracePath: string
  ) {
    control.hub.expectRoot(root);
  }

  /**
   * The run's service, or null with CONTROL_PORT=off or when it cannot start (the run goes on without
   * it). With the run's ledger (6v) it shows that one, so its budget stream hears each call.
   */
  static async start(info: EvalRunInfo, env: NodeJS.ProcessEnv = process.env, ledger?: EvalLedger): Promise<EvalRunControl | null> {
    if ((env.CONTROL_PORT ?? "").trim().toLowerCase() === "off") return null;
    let control: Control | null = null;
    try {
      control = Control.observe(env, "eval", ledger?.budget);
      const { config } = info;
      await control.start({
        server: describeServer(config),
        address: { host: config.mcHost, port: config.mcPort, pool: config.server },
        label: `eval ${info.scenario}/${info.agent}, run ${info.run}`,
        world: null,
        spawn: loadSpawnSettings(env),
        models: [],
        say: () => undefined
      });
      if (!control.url) {
        await control.stop();
        return null;
      }
      return new EvalRunControl(control, config.botUsername, info.tracePath);
    } catch {
      await control?.stop().catch(() => undefined);
      return null;
    }
  }

  get url(): string | null {
    return this.control.url;
  }

  get id(): string | null {
    return this.control.id;
  }

  /** The run's trace file: every record also goes to the dashboard. */
  writer(file: string, options: TraceOptions = {}): TraceWriter {
    const tap = (type: string, data: Record<string, unknown>): void => this.tap(type, data);
    return new (class extends TraceWriter {
      override write(type: string, data: Record<string, unknown> = {}): void {
        super.write(type, data);
        tap(type, data);
      }
    })(file, options);
  }

  tap(type: string, data: Record<string, unknown>): void {
    if (NOT_SHOWN.has(type)) return;
    const name = typeof data.bot === "string" && data.bot.trim() ? data.bot : this.root;
    if (type === "run_start") {
      const perception = (data.perception as { profile?: unknown } | undefined)?.profile;
      if (typeof perception === "string") this.control.hub.setProcess({ perception });
    }
    this.control.tap(name, type, data);
  }

  addRoot(source: Omit<RootSource, "traceFile">): void {
    this.control.addRoot({ ...source, traceFile: this.tracePath });
  }

  watchHive(options: HiveOptions): HiveOptions {
    return {
      ...options,
      // The place too (w6, BRAIN_JOIN=parent): without it a sub-agent joined at the world spawn.
      join: async (name, near) => {
        const joined = near ? await options.join(name, near) : await options.join(name);
        this.control.subJoined(name, joined.body);
        return joined;
      },
      stores: (name) => {
        const stores = options.stores(name);
        this.control.subStores(name, stores);
        this.control.subTrace(name, this.tracePath);
        return stores;
      }
    };
  }

  attachHive(hive: HiveSource | null): void {
    this.control.attachHive(hive);
  }

  attachBoard(board: BoardSource | null, team: readonly string[]): void {
    this.control.hub.attachBoard(board, team);
  }

  async stop(): Promise<void> {
    await this.control.stop();
  }
}
