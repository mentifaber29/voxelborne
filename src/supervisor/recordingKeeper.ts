// The recordings this supervisor started, and its own uses of a server's lock for them (ctl4's review,
// points 3, 5 and 6). One place for both the page's recording and a run's:
//
// - Kept in `recordings.json` in SUPERVISOR_DIR, so that a supervisor started again still stops what it
//   started (read at its start, the watch started then, with no page open). A file that cannot be read is
//   said and never written over (presets.ts's rule); the supervisor then keeps them in memory only.
// - A recording is tracked from the moment its start is sent: an answer that never came counts as "may be
//   recording" (state `unknown`), shown and stopped as one that is.
// - It follows its server: a container that no longer runs, or one started again since the recording
//   began, ended it (the mod saves its recordings at the server's stop). An unhealthy server still runs.
// - A run's recording is stopped once its run's container has ended (or its run never started). The stop
//   waits for the server's lock and for no start of this supervisor on the server; tried again after 30 s,
//   1, 2, 5 and 10 minutes, then every 10 minutes; after an RCON client gave up waiting, at least a minute
//   (the server may still answer into the shared buffer); never on a server that is down. An answer that
//   is neither "stopped" nor "no such recorder" five times over is said in the activity as failed and kept
//   shown, with a stop on the card.
// - One queue per server for every use of its lock by the supervisor (`serial`): the page's start, stop and
//   status, a run's step before it and its last look, a run's recording's end. They never refuse each other.
// - Nothing of it rejects in the background: the watch catches what it calls.
import fs from "node:fs";
import path from "node:path";
import { isPoolNumber } from "../server/pool";
import { isRconTimeout } from "./rconLock";
import { PAGE_RECORDING, RUN_RECORDING, stopCommand, stopOutcome } from "./replay";
import type { ActivityInput } from "./activity";
import type { ChunkAreaView, RecordingView, RunKind } from "./types";

export const RECORDINGS_FILE_NAME = "recordings.json";
/** The waits before a stop is tried again: 30 s, 1, 2, 5, 10 minutes, then 10 minutes. */
export const BACKOFF_MS = [30_000, 60_000, 120_000, 300_000, 600_000] as const;
/** After an RCON client gave up waiting, the next try waits at least this long. */
export const AFTER_TIMEOUT_MS = 60_000;
/** Stops answered with something else this many times are said as failed. */
export const MAX_STOP_TRIES = 5;
/** Run ids whose recording's end is done, kept so that it is never sent again. */
const MAX_ENDED = 500;
const MAX_FILE_BYTES = 512 * 1024;
const NAME = /^(?:page|run-[0-9a-f]{12})$/;

/** What the keeper needs to know of a server, from its container. */
export interface ServerLook {
  /** A container that runs. */
  running: boolean;
  health: string | null;
  startedAt: string | null;
  /** Fabric with ServerReplay. */
  replay: boolean;
  /** Its world's directory, where the recordings are written (for the free space). */
  dataDir?: string | null;
}

export interface Tracked {
  server: number;
  name: string;
  run: string | null;
  by: string;
  kind: RunKind | null;
  area: ChunkAreaView;
  since: string;
  /** The server's container's start when the recording began; another start since ended it. */
  containerStartedAt: string | null;
  state: "recording" | "unknown";
  /** Its stop is due (its run ended or never started). */
  stopDue: boolean;
  tries: number;
  /** Epoch ms of the next try of its stop; 0: at once. */
  nextAt: number;
  waiting: string | null;
  failed: boolean;
}

interface FileShape {
  version: 1;
  tracked: Tracked[];
  ended: string[];
}

export interface KeeperOptions {
  /** SUPERVISOR_DIR; null: kept in memory only (a test). */
  dir: string | null;
  /** Commands to server n under its lock (rconLock.ts sendUnderLock), their answers back. */
  rcon: (n: number, job: string, commands: string[], what: string) => Promise<string[]>;
  /** Server n's container as it is now; null: none. */
  server: (n: number) => Promise<ServerLook | null>;
  /** Whether a run's container still runs (or is still being started): false once it ended or is gone. */
  runRunning?: (id: string) => Promise<boolean>;
  /** A start of this supervisor under way on server n: the stop waits for it. */
  startingOn?: (n: number) => boolean;
  note?: (line: ActivityInput) => void;
  warn?: (line: string) => void;
  now?: () => number;
  /** How often the watch looks. Default 10 s. */
  checkMs?: number;
}

const isTracked = (v: unknown): v is Tracked => {
  if (typeof v !== "object" || v === null) return false;
  const t = v as Record<string, unknown>;
  return isPoolNumber(t.server) && typeof t.name === "string" && NAME.test(t.name) && (t.state === "recording" || t.state === "unknown") && typeof t.area === "object" && t.area !== null;
};

export class RecordingKeeper {
  readonly file: string | null;
  /** Why the file could not be read; it is then not written (memory only). */
  readonly problem: string | null;
  private tracked: Tracked[] = [];
  private ended: string[] = [];
  private readonly queues = new Map<number, Promise<unknown>>();
  private readonly activeOn = new Map<number, number>();
  private timer: NodeJS.Timeout | null = null;
  private ticking: Promise<void> | null = null;
  private closed = false;

  constructor(private readonly o: KeeperOptions) {
    this.file = o.dir ? path.join(o.dir, RECORDINGS_FILE_NAME) : null;
    let problem: string | null = null;
    if (this.file) try {
      const stat = fs.statSync(this.file);
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error("not a file of its size");
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8")) as Partial<FileShape>;
      this.tracked = (Array.isArray(raw.tracked) ? raw.tracked : []).filter(isTracked).map((t) => ({ ...t, waiting: null, nextAt: 0 }));
      this.ended = (Array.isArray(raw.ended) ? raw.ended : []).filter((x): x is string => typeof x === "string" && /^[0-9a-f]{12}$/.test(x)).slice(-MAX_ENDED);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") problem = `${this.file} cannot be read: the recordings it names are not stopped by this supervisor, and it is not written over`;
    }
    this.problem = problem;
  }

  private now(): number {
    return this.o.now?.() ?? Date.now();
  }

  private save(): void {
    if (this.problem || !this.file || !this.o.dir) return;
    try {
      fs.mkdirSync(this.o.dir, { recursive: true });
      const temp = `${this.file}.${process.pid}.tmp`;
      fs.writeFileSync(temp, `${JSON.stringify({ version: 1, tracked: this.tracked, ended: this.ended } satisfies FileShape, null, 1)}\n`);
      fs.renameSync(temp, this.file);
    } catch {
      this.o.warn?.(`${this.file} could not be written: the recordings are kept in memory until it can`);
    }
  }

  // ---- the queue ------------------------------------------------------------------------------

  /** Runs `work` after every earlier use of server n's lock by this supervisor has ended. */
  serial<T>(n: number, work: () => Promise<T>): Promise<T> {
    const before = this.queues.get(n) ?? Promise.resolve();
    // Counted from the moment it is queued: a reset asked meanwhile is refused.
    this.activeOn.set(n, (this.activeOn.get(n) ?? 0) + 1);
    const run = before.then(async () => {
      try {
        return await work();
      } finally {
        this.activeOn.set(n, (this.activeOn.get(n) ?? 1) - 1);
      }
    });
    const settled = run.then(
      () => undefined,
      () => undefined
    );
    this.queues.set(n, settled);
    return run;
  }

  /** A use of server n's lock by this supervisor is queued or under way. */
  active(n: number): boolean {
    return (this.activeOn.get(n) ?? 0) > 0;
  }

  // ---- what is tracked ------------------------------------------------------------------------

  /** Tracks a recording whose start is being sent: `unknown` until the server confirms it. */
  begin(t: Pick<Tracked, "server" | "name" | "run" | "by" | "kind" | "area" | "containerStartedAt">): void {
    if (!NAME.test(t.name)) throw new Error("a recording's name is the page's or a run's");
    this.tracked = this.tracked.filter((x) => !(x.server === t.server && x.name === t.name));
    this.tracked.push({ ...t, since: new Date(this.now()).toISOString(), state: "unknown", stopDue: false, tries: 0, nextAt: 0, waiting: null, failed: false });
    this.save();
  }

  confirm(n: number, name: string): void {
    const t = this.find(n, name);
    if (t) {
      t.state = "recording";
      this.save();
    }
  }

  /** It did not start (the server said so): no longer tracked. */
  drop(n: number, name: string): void {
    this.tracked = this.tracked.filter((x) => !(x.server === n && x.name === name));
    this.save();
  }

  /** Its stop is due now (its run did not start, or ended). */
  due(n: number, name: string): void {
    const t = this.find(n, name);
    if (t && !t.stopDue) {
      t.stopDue = true;
      t.nextAt = 0;
      this.save();
      this.start();
    }
  }

  private find(n: number, name: string): Tracked | undefined {
    return this.tracked.find((x) => x.server === n && x.name === name);
  }

  has(n: number, name: string): boolean {
    return !!this.find(n, name);
  }

  /** A run whose recording's end is done (stopped, gone with its server, or never started). */
  endedRun(id: string): boolean {
    return this.ended.includes(id);
  }

  views(n: number): RecordingView[] {
    return this.tracked
      .filter((t) => t.server === n)
      .map((t) => ({
        name: t.name,
        area: { ...t.area },
        since: t.since,
        run: t.run,
        state: t.failed ? "stop-failed" : t.stopDue ? "stopping" : t.state,
        waiting: t.waiting
      }));
  }

  all(): RecordingView[] {
    return [...new Set(this.tracked.map((t) => t.server))].flatMap((n) => this.views(n));
  }

  /** The recording is over: no longer tracked; a run's is remembered as done. */
  private finish(t: Tracked, outcome: "ok" | "failed", status: number): void {
    this.tracked = this.tracked.filter((x) => x !== t);
    if (t.run) {
      this.ended = [...this.ended.filter((x) => x !== t.run), t.run].slice(-MAX_ENDED);
      this.note({ by: t.by, action: "run-recording-end", run: t.run, server: t.server, kind: t.kind, outcome, status });
    }
    this.save();
  }

  private note(line: ActivityInput): void {
    try {
      this.o.note?.(line);
    } catch {
      // the activity says itself when it cannot write
    }
  }

  /**
   * Server n as it is now: a recording whose container no longer runs, or was started again since it
   * began, ended with the server (saved then). An unhealthy container still runs and records.
   */
  follow(n: number, look: ServerLook | null): void {
    for (const t of this.tracked.filter((x) => x.server === n)) {
      const gone = !look || !look.running || (t.containerStartedAt !== null && look.startedAt !== null && look.startedAt !== t.containerStartedAt);
      if (gone) this.finish(t, "ok", 200);
    }
  }

  // ---- stops ----------------------------------------------------------------------------------

  private wait(t: Tracked, why: string, ms: number): void {
    t.nextAt = this.now() + ms;
    t.waiting = `${why}; next try at ${new Date(t.nextAt).toLocaleTimeString("en-GB", { hour12: false })}`;
  }

  private backoff(t: Tracked): number {
    // After the first failed try 30 s, after the second a minute, ... (t.tries counts the tries made).
    return BACKOFF_MS[Math.min(Math.max(t.tries - 1, 0), BACKOFF_MS.length - 1)];
  }

  /**
   * One try of a stop under the lock, in the server's queue. True when the recording is over (stopped, or
   * not there); false when it waits (the time is set).
   */
  private async tryStop(t: Tracked, why: string): Promise<boolean> {
    const n = t.server;
    const look = await this.o.server(n);
    this.follow(n, look);
    if (!this.tracked.includes(t)) return true;
    if (look && look.health === "starting") {
      this.wait(t, "the server is starting", this.backoff(t));
      return false;
    }
    if (this.o.startingOn?.(n)) {
      this.wait(t, "a run of this supervisor is starting on the server", this.backoff(t));
      return false;
    }
    try {
      const [answer] = await this.serial(n, () => this.o.rcon(n, t.run ? `supervisor: recording end after run ${t.run}` : `supervisor: recording on server ${n}`, [stopCommand(t.name)], why));
      const outcome = stopOutcome(answer ?? "", t.name);
      if (outcome !== "other") {
        this.finish(t, "ok", 200);
        return true;
      }
      t.tries++;
      if (t.tries >= MAX_STOP_TRIES) {
        t.failed = true;
        t.stopDue = false;
        t.waiting = `the server answered its stop with something else ${t.tries} times: stop it from the card`;
        if (t.run) this.note({ by: t.by, action: "run-recording-end", run: t.run, server: n, kind: t.kind, outcome: "failed", status: 502 });
        return false;
      }
      this.wait(t, "the server did not confirm the stop", this.backoff(t));
      return false;
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      const held = /is in use by/.test(text);
      const timeout = isRconTimeout(error);
      t.tries++;
      this.wait(t, held ? "waiting for the server's lock" : timeout ? "RCON did not answer in time" : "RCON could not be reached", Math.max(this.backoff(t), timeout ? AFTER_TIMEOUT_MS : 0));
      return false;
    } finally {
      this.save();
    }
  }

  /** The watch: due stops tried, ended runs found. Never rejects. */
  async tick(): Promise<void> {
    if (this.ticking) return this.ticking;
    this.ticking = (async () => {
      for (const t of [...this.tracked]) {
        try {
          if (!this.tracked.includes(t) || t.failed) continue;
          if (!t.stopDue && t.run && this.o.runRunning && !(await this.o.runRunning(t.run))) {
            t.stopDue = true;
            t.nextAt = 0;
            this.save();
          }
          if (!t.stopDue) {
            this.follow(t.server, await this.o.server(t.server));
            continue;
          }
          if (this.now() < t.nextAt) continue;
          await this.tryStop(t, "the recording was not stopped yet (tried again)");
        } catch (error) {
          this.o.warn?.(`a recording's watch failed once (${error instanceof Error ? error.message.split("\n")[0].slice(0, 200) : "an error"}); tried again later`);
        }
      }
    })().finally(() => {
      this.ticking = null;
    });
    return this.ticking;
  }

  /** The watch every checkMs, while anything is tracked. */
  start(): void {
    if (this.timer || this.closed) return;
    this.timer = setInterval(() => {
      if (this.tracked.length === 0) {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        return;
      }
      void this.tick();
    }, this.o.checkMs ?? 10_000);
    this.timer.unref?.();
  }

  /** At the supervisor's start: the watch for what the file names. */
  resume(): void {
    if (this.tracked.length > 0) this.start();
  }

  /** A stop asked for from the page (the page's recording, or a tracked one of the server). */
  async stopNow(n: number, name: string): Promise<"stopped" | "none"> {
    if (!NAME.test(name)) throw new Error("a recording's name is the page's or a run's");
    const [answer] = await this.serial(n, () => this.o.rcon(n, RUN_RECORDING.test(name) ? `supervisor: recording end after run ${name.slice(4)}` : `supervisor: recording on server ${n}`, [stopCommand(name)], "its recording was not stopped"));
    const outcome = stopOutcome(answer ?? "", name);
    if (outcome === "other") throw Object.assign(new Error(`server ${n} did not confirm the stop (it answered: ${(answer ?? "").slice(0, 200) || "nothing"})`), { status: 502 });
    const t = this.find(n, name);
    if (t) this.finish(t, "ok", 200);
    return outcome;
  }

  /** Names a stop from the page may take on server n: the page's, and the ones tracked there. */
  stoppable(n: number): string[] {
    return [...new Set([PAGE_RECORDING, ...this.tracked.filter((t) => t.server === n).map((t) => t.name)])];
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.ticking;
  }
}
