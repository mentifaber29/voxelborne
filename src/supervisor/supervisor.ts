// The supervisor's work on the pool (stage 3 of docs/plans/dashboard-control.md): the state of the
// pool's servers, a server's settings, and starting, stopping and remaking one. Every Docker call is
// src/server/dockerPool.ts's, the code `npm run servers:up/down/status` runs, so the memory check and
// the lock's rule are the same; Docker is reached through a DockerRun that a test replaces.
//
// An action runs on after its request was answered (a first start takes minutes): the request says it
// was taken, and the state says how it ends. One action at a time per server.
import fs from "node:fs";
import path from "node:path";
import { ServerBusyError, describeHolder, lockDir, tryAcquire, type LockStatus, type LockTarget } from "../server/lock";
import { POOL_NUMBER_PATTERN, SERVER_MEMORY_BYTES, gib, memoryFit, memoryNeeded, memoryRule, poolNumbers, poolServer } from "../server/pool";
import {
  composeEnv,
  containerStats,
  dockerMemory,
  executeStart,
  planStart,
  poolContainers,
  remake,
  scanOutOfMemory,
  serverLock,
  stopServer,
  worldElsewhere,
  type Container,
  type DockerRun,
  SETTING_VARIABLES
} from "../server/dockerPool";
import { errorLine, redact } from "./config";
import { lockTargetOf, releaseFully, type HeldLock } from "./difficulty";
import { moveWorldAside, previousWorld, worldProblem } from "./worldReset";
import { sendUnderLock, type LockedRconOptions } from "./rconLock";
import { MIN_FREE_BYTES, PAGE_RECORDING, RECORDINGS_DIR, STATUS_COMMAND, STATUS_EVERY_MS, chunkAreaOf, freeBytesAt, listRecordings, parseStatus, startCommand, startOutcome } from "./replay";
import { RecordingKeeper } from "./recordingKeeper";
import type { ActivityInput } from "./activity";
import { RemakeWatch, composeStamp } from "./remake";
import { SETTINGS_FILE_NAME, checkSettings, composeMods, defaultSettings, pendingChanges, readServerSettings, runningSettings, settingsEnv, writeServerSettings, type ModList } from "./settings";
import type { ChunkAreaView, RecordingView, RecordingsView, ReplayStatusView } from "./types";
import type { ActionAccepted, ActionResult, LockView, LogsView, PoolView, RemakeView, ServerAction, ServerPhase, ServerSettings, ServerView, SettingsSavedView } from "./types";

/** A request the supervisor does not carry out, with the HTTP status that says why. */
export class Refusal extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export interface SupervisorOptions {
  docker: DockerRun;
  /** The environment compose runs in, with .env loaded (MC_EULA, RCON_PASSWORD). */
  env: NodeJS.ProcessEnv;
  /** The main checkout, where the worlds are. */
  root: string;
  /** SUPERVISOR_DIR: the settings file is kept there. */
  dir: string;
  /** compose.yaml's text: the defaults and the pinned mods. */
  composeText: string;
  /** What must never be in an answer (config.ts secretValues). */
  secrets: readonly string[];
  /** A server's lock; default the lock files (src/server/lock.ts). */
  lock?: (n: number) => LockStatus;
  worldExists?: (dataDir: string) => boolean;
  now?: () => Date;
  /** How long a finished look is reused for the next request. Default 1.5 s. */
  stateCacheMs?: number;
  /** compose.yaml and the .env beside it as they are on the disk now (remake.ts composeStamp); a test replaces it. */
  composeStamp?: () => string;
  /** compose.yaml read anew, called when the stamp changed; without it `composeText` stays for as long as the supervisor runs. */
  readCompose?: () => string;
  /** The lock's code for a reset (stage 6); a test gives its own. Default tryAcquire in the lock directory of `env`. */
  acquire?: (target: LockTarget, job: string) => HeldLock | ServerBusyError;
  /** How long a reset's lock is tried to be removed before that goes on in the background (difficulty.ts releaseFully). */
  releaseMs?: number;
  /** Gives a reset's lock back (default difficulty.ts releaseFully); a test gives one that fails. */
  releaseLock?: (lock: HeldLock, ms?: number) => Promise<boolean>;
  /** The free bytes of a disk (default replay.ts freeBytesAt); a test gives its own. */
  freeBytes?: (dir: string) => number | null;
  /** Stage 6: RCON for ServerReplay's commands (rconLock.ts); a test gives a recorded one. Default the RCON client, the password RCON_PASSWORD of `env` read at each use. */
  rcon?: Pick<LockedRconOptions, "connect" | "lockOptions"> & { password?: () => string };
}

/** The job a reset's lock names (stage 6). A lock of it that could not be given back is tried again in the background (difficulty.ts releaseFully); it is not one Running clears, since a reset under way holds the same. */
export const RESET_JOB = new RegExp(`^supervisor: reset world of server ${POOL_NUMBER_PATTERN}$`);

export const MAX_LOG_LINES = 1000;
/** A log line longer than this is cut: the answer stays bounded. */
const MAX_LOG_LINE = 1000;
/** What a lock's job and directory may show (ctl1: the box's containers can write a lock file). */
const MAX_LOCK_TEXT = 200;
/** The log the out-of-memory check reads at one look: its last lines, and at most this much. */
const OOM_TAIL_LINES = 20000;
const OOM_MAX_BUFFER = 32 * 1024 * 1024;
/** Logs read at once by one look. */
const OOM_PARALLEL = 3;
/** compose asked at once by one look (remake.ts; its answers are kept, so only a first look asks for every server). */
const REMAKE_PARALLEL = 3;
/** What a variable's value may show on the card. */
const MAX_VARIABLE_TEXT = 200;
/** A setting's variable is given whole (the card compares two lists of mods by their entries): bounded all the same. */
const MAX_SETTING_TEXT = 4000;

/**
 * Why compose could not say what a start would do, in fixed words. compose's own text is not given
 * on: an error of its `.env` reading can quote a line of that file, and this is shown at every look,
 * with no click (ctl1d's review). The one thing taken from it is the name of a variable compose.yaml
 * requires.
 */
export function untoldLine(error: unknown): string {
  const required = /required variable (\w{1,64}) is missing a value/.exec(error instanceof Error ? error.message : String(error));
  const why = required ? `compose.yaml requires ${required[1]}, which is not set (.env)` : "docker compose config failed or did not answer (run it in the checkout to see why)";
  return `Whether a start makes a container again cannot be told: ${why}`;
}

/** A lock as the supervisor reads it: the lock's own states, or a lock that could not be read at all. */
type LockLook = LockStatus | { state: "unreadable"; reason: string };

interface MemoryWatch {
  startedAt: string | null;
  /** Where the next look at the log starts. */
  checkedFrom: string | null;
  found: string | null;
}

/** Runs `tasks` with at most `max` of them at once, in their order. */
async function limited<T>(tasks: ReadonlyArray<() => Promise<T>>, max: number): Promise<T[]> {
  const results = new Array<T>(tasks.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const at = next++;
      results[at] = await tasks[at]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(max, tasks.length) }, worker));
  return results;
}

const cap = (text: string | null | undefined, max = MAX_LOCK_TEXT): string | null => (text === null || text === undefined ? null : text.length > max ? `${text.slice(0, max)}…` : text);

/** A reset's body: `{previous}`, the time of the world.prev the question named (ISO), or null for none. */
function previousAsked(raw: unknown): string | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw) || Object.keys(raw).some((k) => k !== "previous") || !("previous" in raw)) throw new Refusal(422, "the body is {previous}: the time of the world.prev the question named, or null");
  const p = (raw as { previous: unknown }).previous;
  if (p === null) return null;
  if (typeof p !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(p)) throw new Refusal(422, "previous is a time as the state gave it, or null");
  return p;
}

export class Supervisor {
  readonly settingsFile: string;
  /** compose.yaml as it was last read: its text (the defaults), its mods, and the file's stamp then. */
  private composeRead: { stamp: string; text: string; mods: ModList };
  /** Why compose.yaml as it is now was not taken, or null. */
  private composeProblem: string | null = null;
  private readonly busy = new Map<number, { action: ServerAction; since: string; done: Promise<void> }>();
  private readonly last = new Map<number, ActionResult>();
  private readonly memoryWatch = new Map<string, MemoryWatch>();
  private readonly remakeWatch: RemakeWatch;
  /** The look under way, which every request meanwhile shares. */
  private inFlight: Promise<PoolView> | null = null;
  /** The last finished look, reused for a moment after it ended. */
  private finished: { endedAt: number; view: PoolView } | null = null;

  constructor(private readonly o: SupervisorOptions) {
    this.settingsFile = path.join(o.dir, SETTINGS_FILE_NAME);
    this.composeRead = { stamp: this.stamp(), text: o.composeText, mods: composeMods(o.composeText) };
    this.remakeWatch = new RemakeWatch(o.docker, { stamp: () => this.stamp(), now: () => this.now().getTime() });
    // Alone (a test): a keeper of its own, in memory; the supervisor's start gives it the runs' (cli.ts).
    this.keeper = new RecordingKeeper({
      dir: null,
      rcon: (n, job, commands, what) => sendUnderLock(n, job, commands, what, this.rconOptions()).then((r) => r.answers),
      server: async (n) => {
        const c = (await poolContainers(this.o.docker)).get(n);
        if (!c) return null;
        const s = runningSettings(c.settings);
        return { running: c.running, health: c.health, startedAt: c.startedAt, replay: s.type === "FABRIC" && s.replay };
      }
    });
  }

  private now(): Date {
    return this.o.now?.() ?? new Date();
  }

  private stamp(): string {
    return this.o.composeStamp?.() ?? composeStamp();
  }

  /**
   * compose.yaml's text and mods as the file is now: read again when it changed since the last read
   * (ctl1d's review: compose reads the file at every start, so the mods and defaults the supervisor
   * gives it must be the file's too, or a start would bring the pins of before back). A file that
   * cannot be used leaves the last good one, and the state's problems say so.
   */
  private compose(): { text: string; mods: ModList } {
    const stamp = this.stamp();
    if (stamp !== this.composeRead.stamp && this.o.readCompose) {
      try {
        const text = this.o.readCompose();
        this.composeRead = { stamp, text, mods: composeMods(text) };
        this.composeProblem = null;
      } catch (error) {
        // Tried once for each change of the file.
        this.composeRead = { ...this.composeRead, stamp };
        this.composeProblem = `compose.yaml changed and cannot be used as it is now (${errorLine(error instanceof Error ? error.message : String(error), this.o.secrets, { lines: 1, max: 300 })}): the mods and defaults are those of before`;
      }
    }
    return this.composeRead;
  }

  private get mods(): ModList {
    return this.compose().mods;
  }

  /** A server's lock; a lock file that cannot be read at all is said so, never thrown (ctl1). */
  private lockOf(n: number): LockLook {
    try {
      return this.o.lock ? this.o.lock(n) : serverLock(n, this.o.env);
    } catch (error) {
      return { state: "unreadable", reason: (error as NodeJS.ErrnoException).code ?? "an error" };
    }
  }

  private worldExists(dataDir: string): boolean {
    return this.o.worldExists ? this.o.worldExists(dataDir) : fs.existsSync(path.join(dataDir, "world"));
  }

  private clean(text: string): string {
    return redact(text, this.o.secrets);
  }

  /** The defaults and each server's wanted settings, with what is wrong with them. */
  private wantedAll(): { defaults: ServerSettings; wanted: Map<number, ServerSettings>; problems: string[] } {
    const { settings: defaults, problems } = defaultSettings(this.o.env, this.compose().text);
    const file = readServerSettings(this.settingsFile);
    const wanted = new Map<number, ServerSettings>();
    for (const n of poolNumbers()) wanted.set(n, file.servers.get(n) ?? defaults);
    return { defaults, wanted, problems: [...(this.composeProblem ? [this.composeProblem] : []), ...problems, ...file.problems] };
  }

  /**
   * The whole pool. A look takes seconds: requests while one is under way share it, and a finished
   * one is reused for a moment after it ended (ctl1: counted from its start, looks overlapped).
   */
  state(o: { fresh?: boolean } = {}): Promise<PoolView> {
    // Fresh: a look of its own, not the one under way or of a moment ago (a preset's run step, ctl3's review, point 2).
    if (o.fresh) this.forget();
    if (this.inFlight) return this.inFlight;
    if (this.finished && Date.now() - this.finished.endedAt < (this.o.stateCacheMs ?? 1500)) return Promise.resolve(this.finished.view);
    const view = this.look().then(
      (result) => {
        if (this.inFlight === view) {
          this.inFlight = null;
          this.finished = { endedAt: Date.now(), view: result };
        }
        return result;
      },
      (error: unknown) => {
        if (this.inFlight === view) this.inFlight = null;
        throw error;
      }
    );
    this.inFlight = view;
    return view;
  }

  /** The next request looks again (after a change); a look under way is not reused. */
  private forget(): void {
    this.inFlight = null;
    this.finished = null;
  }

  /**
   * An OutOfMemoryError since the container's start, reading only the log written since the last look,
   * and at most its last lines. A read that failed is tried again from the same place next time.
   */
  private async outOfMemory(c: Container): Promise<string | null> {
    let watch = this.memoryWatch.get(c.name);
    if (!watch || watch.startedAt !== c.startedAt) {
      watch = { startedAt: c.startedAt, checkedFrom: c.startedAt, found: null };
      this.memoryWatch.set(c.name, watch);
    }
    if (watch.found) return watch.found;
    // A few seconds back, so that a line written while the last look ran is not missed.
    const next = new Date(this.now().getTime() - 5000).toISOString();
    const scan = await scanOutOfMemory(this.o.docker, c, watch.checkedFrom, { tail: OOM_TAIL_LINES, maxBuffer: OOM_MAX_BUFFER });
    if (!scan.ok) return null;
    watch.found = scan.found;
    watch.checkedFrom = next;
    return watch.found;
  }

  private async look(): Promise<PoolView> {
    const [total, containers] = await Promise.all([dockerMemory(this.o.docker), poolContainers(this.o.docker)]);
    const running = [...containers.values()].filter((c) => c.running);
    const { defaults, wanted, problems } = this.wantedAll();
    const untold = new Set<string>();
    const [stats, memory, remade] = await Promise.all([
      containerStats(this.o.docker, running.map((c) => c.name)),
      limited(
        running.map((c) => async () => [c.n, await this.outOfMemory(c)] as const),
        OOM_PARALLEL
      ),
      limited(
        [...containers.values()].map((c) => async () => [c.n, await this.remakeOf(c, wanted.get(c.n) ?? defaults, untold)] as const),
        REMAKE_PARALLEL
      )
    ]);
    const oom = new Map(memory);
    const remakes = new Map(remade);
    const servers: ServerView[] = [];
    for (const n of poolNumbers()) {
      const server = poolServer(n);
      const c = containers.get(n);
      const ours = path.join(this.o.root, server.dataDir);
      const dataDir = c?.dataDir ?? ours;
      const outOfMemorySince = c?.running ? (oom.get(n) ?? null) : null;
      const s = c?.running ? stats.get(c.name) : undefined;
      const run = c ? runningSettings(c.settings) : null;
      // ctl4's review, point 5: what is recorded follows the server (a stopped or restarted container ended it).
      this.keeper.follow(n, c ? { running: c.running, health: c.health, startedAt: c.startedAt, replay: !!run && run.type === "FABRIC" && run.replay } : null);
      const want = wanted.get(n) ?? defaults;
      const busy = this.busy.get(n);
      servers.push({
        n,
        gamePort: server.gamePort,
        rconPort: server.rconPort,
        container: c?.name ?? null,
        phase: phaseOf(c, outOfMemorySince),
        status: c?.status ?? null,
        health: c?.health ?? null,
        outOfMemorySince,
        memory: s ? { usedBytes: s.usedBytes, text: s.usedBytes === null ? s.usedText : gib(s.usedBytes) } : null,
        cpu: s?.cpu ?? null,
        cpuLimit: c?.nanoCpus ? c.nanoCpus / 1e9 : null,
        dataDir,
        worldExists: this.worldExists(dataDir),
        previousWorld: previousWorld(dataDir),
        foreignWorld: worldElsewhere(c, ours),
        lock: this.lockViewOf(this.lockOf(n)),
        running: run,
        wanted: want,
        pending: pendingChanges(run, want),
        remake: remakes.get(n) ?? null,
        busy: busy ? { action: busy.action, since: busy.since } : null,
        last: this.last.get(n) ?? null,
        recordings: this.recordingsOf(n)
      });
    }
    return {
      servers,
      docker: { memoryBytes: total, fits: memoryFit(1, total).fits, serverBytes: SERVER_MEMORY_BYTES, running: running.length },
      mods: { base: [...this.mods.base], replay: [...this.mods.replay] },
      defaults,
      settingsFile: this.settingsFile,
      problems: [...problems, ...untold],
      at: this.now().toISOString()
    };
  }

  /**
   * What compose would do with a server's container (remake.ts), asked with the variables its start
   * gives compose; for a container a start leaves alone or that runs, with those of a restart. Never
   * throws: what it could not be told for goes to `untold`.
   *
   * The values it names are the ones that may be shown. The four settings' values are given as they
   * are: the state has them already (`running`, `wanted`), and a seed is the browser's own text, so
   * hiding a secret in it here would tell a guess sent as a seed whether it holds one (ctl1d's
   * review). Every other value comes from compose.yaml and .env, never from a request: the secrets
   * are hidden in it first, then it is cut (ctl1).
   */
  private async remakeOf(c: Container, wanted: ServerSettings, untold: Set<string>): Promise<RemakeView | null> {
    const server = poolServer(c.n);
    const plan = planStart(c.n, c, this.o.root, (dir) => this.worldExists(dir));
    const dataDir = plan.kind === "compose" ? plan.dataDir : (c.dataDir ?? path.join(this.o.root, server.dataDir));
    const settings = settingsEnv(wanted, this.mods);
    try {
      const look = await this.remakeWatch.look(server, c, composeEnv(this.o.env, server, dataDir, settings), settings, dataDir);
      if (!look) return null;
      const shown = (name: string, value: string | null): string | null => {
        if (value === null) return null;
        return (SETTING_VARIABLES as readonly string[]).includes(name) ? cap(value, MAX_SETTING_TEXT) : cap(this.clean(value), MAX_VARIABLE_TEXT);
      };
      return { differs: look.differs, changes: look.changes.map((change) => ({ ...change, from: shown(change.name, change.from), to: shown(change.name, change.to) })) };
    } catch (error) {
      untold.add(untoldLine(error));
      return null;
    }
  }

  /** A lock for the page: who holds it, its texts bounded and with no secret in them. */
  private lockViewOf(lock: LockLook): LockView {
    const none = { job: null, pid: null, host: null, cwd: null, since: null };
    if (lock.state === "free") return { state: "free", ...none, reason: null, text: "free" };
    if (lock.state === "unreadable") return { state: "unreadable", ...none, reason: lock.reason, text: `its lock file cannot be read (${lock.reason})` };
    const h = lock.holder;
    const job = h ? this.clean(cap(String(h.job ?? "")) ?? "") : null;
    const cwd = h ? this.clean(cap(String(h.cwd ?? "")) ?? "") : null;
    const base = { job, pid: typeof h?.pid === "number" ? h.pid : null, host: cap(h?.hostname ?? null, 64), cwd, since: cap(h?.lockedAt ?? null, 40) };
    if (lock.state === "held") return { state: "held", ...base, reason: null, text: `locked by ${job} (pid ${base.pid} in ${cwd}, since ${base.since})` };
    return { state: "dead", ...base, reason: cap(lock.reason), text: `free (dead lock: ${cap(lock.reason)})` };
  }

  saveSettings(n: number, raw: unknown): SettingsSavedView {
    const settings = checkSettings(raw);
    writeServerSettings(this.settingsFile, n, settings);
    this.forget();
    return { n, wanted: settings };
  }

  private refuseBusy(n: number): void {
    const busy = this.busy.get(n);
    if (busy) throw new Refusal(409, `server ${n} is busy: ${busy.action} since ${busy.since}`);
  }

  /**
   * The recordings this supervisor started (the page's and the runs'), and its queue of uses of each
   * server's lock (recordingKeeper.ts). The supervisor's start gives it the runs' one (cli.ts), so that one
   * file, one queue and one watch hold for both; alone (a test) it has its own, in memory.
   */
  private keeper: RecordingKeeper;

  /** The keeper the runs have: one for the whole supervisor. */
  useKeeper(keeper: RecordingKeeper): void {
    this.keeper = keeper;
  }

  get recordingKeeper(): RecordingKeeper {
    return this.keeper;
  }

  private recordingsOf(n: number): RecordingView[] {
    return this.keeper.views(n);
  }

  /** Whether a run is starting on server n (runs.ts, set by the supervisor's start): a reset waits for none. */
  private runStarting: (n: number) => boolean = () => false;
  /** Whether a run's container plays on server n now (runs.ts): a reset is refused then. */
  private runPlaying: (n: number) => Promise<boolean> = async () => false;

  /** The runs' starts under way and containers that play, which a reset refuses (stage 6). */
  watchRuns(starting: (n: number) => boolean, playing?: (n: number) => Promise<boolean>): void {
    this.runStarting = starting;
    if (playing) this.runPlaying = playing;
  }

  /** Where an action's end goes (the activity): the reset's (ctl4's review, point 4c). */
  private record: ((line: ActivityInput) => void) | null = null;

  recordTo(record: (line: ActivityInput) => void): void {
    this.record = record;
  }

  private note(line: ActivityInput): void {
    try {
      this.record?.(line);
    } catch {
      // the activity says itself when it cannot write
    }
  }

  /** Whether an action of the supervisor runs on server n (a reset holds its lock for minutes): Running clears no lock of it then. */
  isBusy(n: number): boolean {
    return this.busy.has(n);
  }

  /** Refused on a held lock, and on one that cannot be read, unless forced. Returns the lock it read. */
  private refuseHeld(n: number, force: boolean, what: "stopped" | "remade" | "reset"): LockLook {
    const lock = this.lockOf(n);
    const anyway = what === "reset" ? "a reset is never forced" : `force ${what === "stopped" ? "stops" : "remakes"} it anyway`;
    if (force) return lock;
    if (lock.state === "held") throw new Refusal(409, this.clean(`server ${n}: not ${what}, in use by ${cap(describeHolder(lock.holder), 400)} (${anyway})`));
    if (lock.state === "unreadable") throw new Refusal(409, `server ${n}: not ${what}, its lock file cannot be read (${lock.reason}; ${anyway})`);
    return lock;
  }

  /**
   * The memory check of servers:up: every server that is up afterwards must fit into Docker, and
   * that counts a start or a remake that was taken but whose container does not run yet (ctl1).
   */
  private refuseMemory(n: number, total: number, containers: Map<number, Container>): void {
    const starting = [...this.busy].filter(([, b]) => b.action !== "stop").map(([k]) => k);
    const after = new Set<number>([n, ...starting, ...[...containers.values()].filter((c) => c.running).map((c) => c.n)]);
    const fit = memoryFit(after.size, total);
    if (!fit.ok) {
      throw new Refusal(
        409,
        `${after.size} servers need about ${gib(memoryNeeded(after.size))} in Docker (${memoryRule()}); ` +
          `Docker has ${gib(total)}, which fits ${fit.fits}. Raise Docker Desktop's memory (Settings, Resources) or stop another server.`
      );
    }
  }

  /** Runs an action on after the request was answered; its end is in the state. */
  private launch(n: number, action: ServerAction, work: () => Promise<string>): void {
    const since = this.now().toISOString();
    const done = work()
      .then(
        (message) => {
          this.last.set(n, { action, ok: true, message: errorLine(message, this.o.secrets), at: this.now().toISOString() });
        },
        (error: unknown) => {
          this.last.set(n, { action, ok: false, message: errorLine(error instanceof Error ? error.message : String(error), this.o.secrets), at: this.now().toISOString() });
        }
      )
      .finally(() => {
        this.busy.delete(n);
        this.forget();
      });
    this.busy.set(n, { action, since, done });
    this.forget();
  }

  /** Waits for a server's action, if one runs (tests, and the supervisor's end). */
  async idle(n?: number): Promise<void> {
    const waits = n === undefined ? [...this.busy.values()] : [this.busy.get(n)].filter((b) => b !== undefined);
    await Promise.all(waits.map((b) => b.done));
  }

  async start(n: number): Promise<ActionAccepted> {
    this.refuseBusy(n);
    const [total, containers] = await Promise.all([dockerMemory(this.o.docker), poolContainers(this.o.docker)]);
    const container = containers.get(n);
    if (container?.running) throw new Refusal(409, `server ${n} is up already (${container.health ?? container.status})`);
    this.refuseBusy(n);
    this.refuseMemory(n, total, containers);
    const plan = planStart(n, container, this.o.root, (dir) => this.worldExists(dir));
    const wanted = this.wantedAll().wanted.get(n) as ServerSettings;
    this.launch(n, "start", async () => {
      // Looked at again right before compose: a server that came up meanwhile (servers:up, another
      // page) is left as it is, never made again with these settings.
      const now = (await poolContainers(this.o.docker)).get(n);
      if (now?.running) return `server ${n} came up meanwhile and is left as it is`;
      const fresh = planStart(n, now, this.o.root, (dir) => this.worldExists(dir));
      await executeStart(this.o.docker, fresh, this.o.env, settingsEnv(wanted, this.mods));
      return fresh.kind === "existing" ? `${fresh.message}; its settings as they were (its world is not this checkout's)` : `server ${n} is up`;
    });
    return { n, action: "start", message: plan.message };
  }

  async stop(n: number, force: boolean): Promise<ActionAccepted> {
    this.refuseBusy(n);
    this.refuseHeld(n, force, "stopped");
    const containers = await poolContainers(this.o.docker);
    const container = containers.get(n);
    if (!container) throw new Refusal(409, `server ${n} has no container to stop`);
    this.refuseBusy(n);
    // Read again after Docker's answer, right before the stop.
    const lock = this.refuseHeld(n, force, "stopped");
    const checked: LockStatus = lock.state === "unreadable" ? { state: "dead", holder: null, reason: "its lock file cannot be read" } : lock;
    this.launch(n, "stop", async () => {
      const outcome = await stopServer(this.o.docker, n, container, this.o.root, this.o.env, { force, lock: checked });
      if (outcome.kind === "refused") throw new Refusal(409, outcome.message);
      return outcome.message;
    });
    return { n, action: "stop", message: `server ${n} is stopping; its world stays` };
  }

  /** Makes the container again with the wanted settings (also one that is stopped or not there); the world stays. */
  async apply(n: number, force: boolean): Promise<ActionAccepted> {
    this.refuseBusy(n);
    this.refuseHeld(n, force, "remade");
    const [total, containers] = await Promise.all([dockerMemory(this.o.docker), poolContainers(this.o.docker)]);
    const container = containers.get(n);
    this.refuseBusy(n);
    if (!container?.running) this.refuseMemory(n, total, containers);
    // Read again after Docker's answers, right before the remake (ctl1: a job could take it meanwhile).
    this.refuseHeld(n, force, "remade");
    const wanted = this.wantedAll().wanted.get(n) as ServerSettings;
    this.launch(n, "apply", async () => {
      const dataDir = await remake(this.o.docker, n, container, this.o.root, this.o.env, settingsEnv(wanted, this.mods));
      return `server ${n} was made again with its settings; its world stays in ${dataDir}`;
    });
    return { n, action: "apply", message: `server ${n} is being made again with its settings; its world stays` };
  }

  /**
   * A new world from the seed (stage 6), as the owner's coordinator makes one before every full run: the
   * server's container stopped and removed as Stop does it, its world moved aside as world.prev (the
   * world.prev before it deleted, last), the server started again with its saved settings and waited for
   * as Start does, so that the world is made new from the seed. All of it under the server's lock, taken by
   * the supervisor itself (job "supervisor: reset world of server n"), so that no job takes the server
   * meanwhile; given back for sure at the end.
   *
   * `raw` is `{previous}`: the time of the world.prev the page's question named, or null for none. The reset
   * is refused (409) when that is not what is on the disk now (ctl4's review, point 4b): it never deletes a
   * world.prev the question did not name.
   *
   * Refused while the lock is held or cannot be read (never forced), while a run is starting or plays on the
   * server, while the supervisor speaks to its RCON, for a world that is another checkout's, for a server
   * without a world, and when the servers up afterwards would not fit into Docker. Every path is the pool's
   * (worldReset.ts).
   */
  async resetWorld(n: number, raw: unknown = { previous: null }): Promise<ActionAccepted> {
    const asked = previousAsked(raw);
    this.refuseBusy(n);
    if (this.runStarting(n)) throw new Refusal(409, `server ${n}: a run is starting on it; its world is not reset`);
    if (this.keeper.active(n)) throw new Refusal(409, `server ${n}: the supervisor speaks to its RCON now; try again in a moment`);
    this.refuseHeld(n, false, "reset");
    const lock = this.lockOf(n);
    if (lock.state === "dead" && lock.holder === null) throw new Refusal(409, `server ${n}: its lock file cannot be read (${lock.reason}); its world is not reset`);
    if (await this.runPlaying(n)) throw new Refusal(409, `server ${n}: a run of the box plays on it; its world is not reset`);
    const [total, containers] = await Promise.all([dockerMemory(this.o.docker), poolContainers(this.o.docker)]);
    const container = containers.get(n);
    const ours = path.join(this.o.root, poolServer(n).dataDir);
    if (worldElsewhere(container, ours)) throw new Refusal(409, `server ${n}'s world is another checkout's (${container?.dataDir}): it is not reset from here`);
    // The container's own writing of the same directory (ctl1d), else this checkout's; an empty one is none.
    const dataDir = container?.dataDir || ours;
    const problem = worldProblem(n, dataDir);
    if (problem) throw new Refusal(409, problem);
    const onDisk = previousWorld(dataDir)?.modifiedAt ?? null;
    if (onDisk !== asked) throw new Refusal(409, onDisk ? `server ${n} has a world.prev of ${onDisk} now, which the question did not name: ask again` : `server ${n} has no world.prev now, unlike when it was asked: ask again`);
    this.refuseBusy(n);
    this.refuseMemory(n, total, containers);
    if (this.runStarting(n)) throw new Refusal(409, `server ${n}: a run is starting on it; its world is not reset`);
    const env = this.o.env;
    const wanted = this.wantedAll().wanted.get(n) as ServerSettings;
    const settings = settingsEnv(wanted, this.mods);
    const job = `supervisor: reset world of server ${n}`;
    const taken = this.o.acquire ? this.o.acquire(lockTargetOf(n, env), job) : tryAcquire(lockTargetOf(n, env), job, { dir: lockDir(env) });
    if (taken instanceof ServerBusyError) throw new Refusal(409, this.clean(`server ${n}: not reset, in use by ${cap(describeHolder(taken.holder), 400)}`));
    // Read again under the lock: the container and the world.prev as they are now.
    let now: Container | undefined;
    try {
      now = (await poolContainers(this.o.docker)).get(n);
      if (worldElsewhere(now, ours) || (now?.dataDir || ours) !== dataDir) throw new Refusal(409, `server ${n}'s container changed meanwhile: its world is not reset`);
      if ((previousWorld(dataDir)?.modifiedAt ?? null) !== asked) throw new Refusal(409, `server ${n}'s world.prev changed meanwhile: ask again`);
    } catch (error) {
      await (this.o.releaseLock ?? releaseFully)(taken, this.o.releaseMs);
      throw error;
    }
    this.launch(n, "reset", async () => {
      let done = "";
      let failure: unknown = null;
      let replaced = false;
      try {
        if (now) {
          // The lock is the supervisor's own now: Stop's rule reads it as free.
          const outcome = await stopServer(this.o.docker, n, now, this.o.root, env, { force: false, lock: { state: "free" } });
          if (outcome.kind === "refused") throw new Refusal(409, outcome.message);
        }
        let moved: { replaced: boolean; leftAside: boolean };
        try {
          moved = await moveWorldAside(n, dataDir);
        } catch (error) {
          throw new Error(`server ${n} is stopped and its world was not moved (${error instanceof Error ? error.message : String(error)}); Start brings it up with the world it had`);
        }
        replaced = moved.replaced;
        try {
          await executeStart(this.o.docker, { kind: "compose", n, dataDir, message: "" }, env, settings);
        } catch (error) {
          // ctl4's review, point 4a: the world is world.prev already; a second Reset would delete it.
          throw new Error(
            `server ${n}'s world is world.prev now, and the server did not come up (${error instanceof Error ? error.message.split("\n")[0].slice(0, 300) : String(error)}). The next step is Start, not Reset: a Reset now would delete that world.prev`
          );
        }
        const older = moved.leftAside ? " (the older world.prev could not be deleted: it is world.prev.deleting)" : moved.replaced ? " (the older world.prev was deleted)" : "";
        // 21h: a server with no seed setting gets a world of a random one (settings.ts isSeedSetting); the seed is not repeated (ctl1d).
        done = `server ${n} is up with a new world ${wanted.seed === "" ? "of a random seed" : "from its seed"}; the one before is world.prev${older}`;
      } catch (error) {
        failure = error;
      }
      const given = await (this.o.releaseLock ?? releaseFully)(taken, this.o.releaseMs);
      this.note({ by: this.resetBy.get(n) ?? "this PC", action: "server-reset-end", server: n, outcome: failure ? "failed" : "ok", status: failure ? 500 : 200, replaced });
      this.resetBy.delete(n);
      if (failure) throw failure;
      if (!given) throw new Error(`${done}, but its lock could not be given back (its file is held open by another program): it is tried again in the background, and Running can clear it`);
      return done;
    });
    return { n, action: "reset", message: `server ${n}: stopping, moving its world aside as world.prev and starting it with a new world ${wanted.seed === "" ? "of a random seed" : "from its seed"}` };
  }

  /** Who asked for a reset under way, for its end's activity line. */
  private readonly resetBy = new Map<number, string>();

  /** The reset of a paired browser (http.ts): its label goes into the end's activity line. */
  async resetWorldFor(n: number, raw: unknown, by: string): Promise<ActionAccepted> {
    const accepted = await this.resetWorld(n, raw);
    this.resetBy.set(n, by);
    return accepted;
  }

  // ---- ServerReplay's recording (stage 6; ctl4's review, points 1, 3 and 5) -----------------------

  private rconOptions(): LockedRconOptions {
    const r = this.o.rcon ?? {};
    return {
      password: (r.password ? r.password() : (this.o.env.RCON_PASSWORD ?? "")).trim(),
      env: this.o.env,
      ...(this.o.acquire ? { acquire: this.o.acquire } : {}),
      ...(r.lockOptions ? { lockOptions: r.lockOptions } : {}),
      ...(r.connect ? { connect: r.connect } : {}),
      clean: (t) => this.clean(t),
      ...(this.o.releaseMs !== undefined ? { releaseMs: this.o.releaseMs } : {})
    };
  }

  /** Server n's container when it is up, healthy and with ServerReplay; else a Refusal that says why not. */
  private async replayServer(n: number, what: string): Promise<Container> {
    const c = (await poolContainers(this.o.docker)).get(n);
    if (!c?.running) throw new Refusal(409, `server ${n} is not up: ${what}`);
    if (c.health === "starting") throw new Refusal(409, `server ${n} is still starting: ${what}`);
    if (c.health === "unhealthy") throw new Refusal(409, `server ${n} is unhealthy: ${what}`);
    const run = runningSettings(c.settings);
    if (run.type !== "FABRIC" || !run.replay) throw new Refusal(409, `server ${n} runs without ServerReplay (Configure: Fabric with ServerReplay, then restart it): ${what}`);
    return c;
  }

  /** Refused while another job holds server n's lock, or it cannot be read, or the supervisor's queue uses it. */
  private refuseLockFor(n: number, what: string): void {
    const lock = this.lockOf(n);
    if (lock.state === "held") throw new Refusal(409, this.clean(`server ${n} is in use by ${cap(describeHolder(lock.holder), 300)}: ${what} (RCON to a server a job holds would mix its answers)`));
    if (lock.state === "unreadable" || (lock.state === "dead" && lock.holder === null)) throw new Refusal(409, `server ${n}'s lock file cannot be read: ${what}`);
  }

  /** The last status asked of each server, and when (one at most every STATUS_EVERY_MS). */
  private readonly statusOf = new Map<number, { view: ReplayStatusView; at: number }>();

  /**
   * The recordings of server n, read from the disk and from what the supervisor keeps: it takes no lock and
   * sends nothing (ctl4's review, point 1). The status is the last one asked from the page, with its time.
   */
  async recordings(n: number): Promise<RecordingsView> {
    const c = (await poolContainers(this.o.docker)).get(n);
    const ours = path.join(this.o.root, poolServer(n).dataDir);
    const dataDir = c?.dataDir || ours;
    const run = c ? runningSettings(c.settings) : null;
    const installed = !!run && run.type === "FABRIC" && run.replay;
    const usable = installed && !!c?.running && c.health !== "starting" && c.health !== "unhealthy";
    this.keeper.follow(n, c ? { running: c.running, health: c.health, startedAt: c.startedAt, replay: installed } : null);
    const base = { n, installed, usable, status: this.statusOf.get(n)?.view ?? null, started: this.recordingsOf(n), at: this.now().toISOString() };
    if (worldElsewhere(c, ours)) {
      return { ...base, dir: path.join(dataDir, RECORDINGS_DIR), files: [], more: 0, partial: 0, totalBytes: null, freeBytes: null, problem: `server ${n}'s data directory is another checkout's (${dataDir}): its recordings are not listed here` };
    }
    return { ...base, ...listRecordings(dataDir), freeBytes: (this.o.freeBytes ?? freeBytesAt)(dataDir) };
  }

  /**
   * `replay status`, asked by a click only (POST .../recordings/status): refused unless the server is up,
   * healthy and with the mod, no action runs on it and its lock is free; at most one every 10 s per server
   * (a sooner one gets the last answer, with its time, and takes nothing).
   */
  async askStatus(n: number): Promise<ReplayStatusView> {
    const last = this.statusOf.get(n);
    if (last && this.now().getTime() - last.at < STATUS_EVERY_MS) return last.view;
    this.refuseBusy(n);
    await this.replayServer(n, "its status was not asked");
    this.refuseLockFor(n, "its status was not asked");
    const { answers } = await this.keeper.serial(n, () => sendUnderLock(n, `supervisor: replay status of server ${n}`, [STATUS_COMMAND], "its status was not asked", this.rconOptions()));
    const parsed = parseStatus(answers[0] ?? "");
    if (parsed.chunks === null) throw new Refusal(502, `server ${n}'s answer to replay status was not understood (it answered: ${(answers[0] ?? "").slice(0, 200) || "nothing"})`);
    const at = this.now();
    const view: ReplayStatusView = { ...parsed, at: at.toISOString() };
    this.statusOf.set(n, { view, at: at.getTime() });
    return view;
  }

  /**
   * The page's recording started: one chunk area, in the server's queue, under its lock. Tracked from the
   * moment its start is sent: an answer that never came leaves it "may be recording", with Stop on the card.
   * Refused under 5 GiB free on the disk the recordings are written to.
   */
  async startRecording(n: number, raw: unknown, by = "this PC"): Promise<RecordingView> {
    const area: ChunkAreaView = chunkAreaOf(raw);
    this.refuseBusy(n);
    const c = await this.replayServer(n, "nothing was recorded");
    const dataDir = c.dataDir || path.join(this.o.root, poolServer(n).dataDir);
    const free = (this.o.freeBytes ?? freeBytesAt)(dataDir);
    if (free !== null && free < MIN_FREE_BYTES) throw new Refusal(409, `the disk of ${dataDir} has ${(free / 1024 ** 3).toFixed(1)} GiB free, under ${MIN_FREE_BYTES / 1024 ** 3} GiB: a recording grows until it is stopped, so none is started`);
    this.refuseLockFor(n, "its recording was not started");
    let answers: string[];
    try {
      ({ answers } = await this.keeper.serial(n, () =>
        sendUnderLock(n, `supervisor: recording on server ${n}`, [startCommand(area, PAGE_RECORDING)], "its recording was not started", {
          ...this.rconOptions(),
          beforeSend: () => this.keeper.begin({ server: n, name: PAGE_RECORDING, run: null, by, kind: null, area, containerStartedAt: c.startedAt })
        })
      ));
    } catch (error) {
      if (this.keeper.has(n, PAGE_RECORDING) && this.keeper.views(n).some((r) => r.name === PAGE_RECORDING && r.state === "unknown")) {
        throw new Refusal(502, `server ${n}'s answer to the start did not come (${error instanceof Error ? error.message.split("\n")[0].slice(0, 200) : "an error"}): it may be recording; the card shows it with Stop`);
      }
      throw error;
    } finally {
      this.forget();
    }
    const outcome = startOutcome(answers[0] ?? "");
    if (outcome === "exists") {
      // The server records the page's area already (started before this supervisor knew of it): tracked now, with Stop.
      this.keeper.confirm(n, PAGE_RECORDING);
      throw new Refusal(409, `server ${n} records the page's area already: it is shown on the card now, with Stop`);
    }
    if (outcome !== "started") {
      this.keeper.drop(n, PAGE_RECORDING);
      throw new Refusal(502, `server ${n} did not confirm the recording (it answered: ${(answers[0] ?? "").slice(0, 200) || "nothing"})`);
    }
    this.keeper.confirm(n, PAGE_RECORDING);
    return this.recordingsOf(n).find((r) => r.name === PAGE_RECORDING) as RecordingView;
  }

  /**
   * A recording stopped and saved (the mod writes its file in the background): `{name}`, the page's when
   * left out, else one the supervisor tracks on that server (a run's); never a name the supervisor did not
   * make. A stop of a recording that is not there says so.
   */
  async stopRecording(n: number, raw: unknown = {}): Promise<{ n: number; stopped: boolean; message: string }> {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw) || Object.keys(raw).some((k) => k !== "name")) throw new Refusal(422, "the body takes only name");
    const given = (raw as { name?: unknown }).name;
    if (given !== undefined && typeof given !== "string") throw new Refusal(422, "name is a recording's name");
    const name = given ?? PAGE_RECORDING;
    if (!this.keeper.stoppable(n).includes(name)) throw new Refusal(422, `name is "${PAGE_RECORDING}" or a recording this supervisor tracks on server ${n}`);
    this.refuseBusy(n);
    const c = (await poolContainers(this.o.docker)).get(n);
    if (!c?.running) throw new Refusal(409, `server ${n} is not up: its recordings ended with it (saved at its stop)`);
    this.refuseLockFor(n, "its recording was not stopped");
    let outcome: "stopped" | "none";
    try {
      outcome = await this.keeper.stopNow(n, name);
    } catch (error) {
      if (error instanceof Refusal) throw error;
      const status = (error as { status?: number }).status;
      throw new Refusal(status === 502 ? 502 : 409, error instanceof Error ? error.message : String(error));
    } finally {
      this.forget();
    }
    return outcome === "stopped"
      ? { n, stopped: true, message: `server ${n}: the recording ${name} stopped; ServerReplay writes its file now (recordings/chunks/${name})` }
      : { n, stopped: false, message: `server ${n} had no recording ${name} running` };
  }

  /** The last lines of a server's log: no value of .env or the token in them, then each cut to a length. */
  async logs(n: number, lines: number): Promise<LogsView> {
    if (!Number.isInteger(lines) || lines < 1 || lines > MAX_LOG_LINES) throw new Refusal(422, `lines must be a whole number from 1 to ${MAX_LOG_LINES}`);
    const container = (await poolContainers(this.o.docker)).get(n);
    if (!container) throw new Refusal(404, `server ${n} has no container, so no log`);
    const { stdout, stderr } = await this.o.docker(["logs", "--tail", String(lines), container.name], { timeoutMs: 20000, maxBuffer: 8 * 1024 * 1024 });
    const all = `${stdout}${stderr ? `\n${stderr}` : ""}`.split(/\r?\n/).filter((line) => line.length > 0);
    // Hidden first, then cut (ctl1: a secret across the cut came back in part).
    const kept = all.slice(-lines).map((raw) => {
      const line = this.clean(raw);
      return line.length > MAX_LOG_LINE ? `${line.slice(0, MAX_LOG_LINE)} …` : line;
    });
    return { n, container: container.name, lines: kept };
  }
}

function phaseOf(c: Container | undefined, outOfMemory: string | null): ServerPhase {
  if (!c) return "absent";
  if (!c.running) return "stopped";
  if (outOfMemory) return "out-of-memory";
  if (c.health === "starting" || c.health === "healthy" || c.health === "unhealthy") return c.health;
  return "running";
}
