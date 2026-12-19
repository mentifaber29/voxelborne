// The supervisor's runs (stage 4 of docs/plans/dashboard-control.md): an agent or a team started from
// the Control page as one detached container of the box's `agent` service, the run's state read back
// from Docker, its log, its stop and its removal.
//
// - The containers are the state. A run of a supervisor's is named `voxelborne-run-<id>` and labelled with
//   that supervisor's own id (kept in its directory), the run's id, who asked (a paired browser's
//   label), when, its server, its bots and the checked description; a restart of the supervisor finds
//   its runs again. "Own" is a run with this supervisor's id: a second supervisor (another checkout or
//   port) is another's, as a run of `npm run box --` is. Only a start that has no container yet and
//   the outcome of a stop or a removal are kept in memory.
// - Every run container of the box is listed: a container is a run when its labels say compose project
//   voxelborne-box, service agent and one-off, checked again here after Docker's own filter. A run
//   is acted on by the id the list gives it and by the container's full id found in that list, never by
//   a name a request sends: the box itself, its dashboard and a pool server are never a run. A list
//   Docker could not give is an error, never an empty list (ctl2's review: a start would pass the
//   one-run-per-server look).
// - Another's run is stopped or removed only with force (the page asks first).
// - Ended runs of the supervisor's own are kept, so that their log and exit code can be read: the newest
//   KEEP_ENDED of them; older ones (and a container that was made but never started) are removed when a
//   new run starts. Remove takes one away at once.
// - One run per server: refused when the server's lock is held or cannot be read, when a start for it
//   is under way (taken before the first wait, so two at once cannot both pass), or when a run container
//   of the box names it. At most MAX_STARTING starts at once.
// - The image: built from the checkout before the run, as `npm run box --` does, unless the description
//   says not to; the page says so before the start. Built as a step of its own (`compose build`), and
//   the box, the server and its lock are looked at again after it, right before the container starts:
//   a first build takes minutes, in which another job could take the server. A start under way can be
//   cancelled until then, and the supervisor's own end cancels the starts under way.
// - Stage 5: an eval or an arena run is one container of the box as an agent's is, its entry the eval's
//   (or the arena's) CLI. Before its container two steps of the owner's script may come, each said in
//   the review and each cancellable: the CPU gate (cpuGate.ts, with a longest wait) before the build, and
//   the server's difficulty (difficulty.ts: one RCON command while the supervisor holds the server's
//   lock, given back before the last look). While a start waits at the gate it holds its server (one
//   start per server) but does not count among the starts at once, which bound the builds.
// - The list shows an eval as what it is: its scenario, its agent, its runs and, read from its log's
//   "run i/n" lines, how many ended; another's eval (npm run eval or arena in the box) from its command.
// - A lock a process of the box holds while no run container of the box is, or may be, on its server
//   (a run killed after its grace period, or by memory) is held for good to the PC: it is said as such,
//   and can be cleared from the page, re-checked at that moment, only that one file.
// - fw3: an eval in a world of its own (the description's `world` "new") names no pool server. The
//   supervisor makes a test server for it before the container starts and removes it when the container
//   has ended, a whole run's world kept beside its trace (ownWorlds.ts). None of the pool's rules holds
//   for it (one run per server, the lock, the observer, the recording); what bounds it is Docker's memory.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BOX_CONTAINER, PROJECT, RUN_SERVICE, buildImageArgs, detachedRunArgs, portsOfReadyFile } from "../container/box";
import { describeHolder, isAgentJob, lockDir, lockPath, MAX_LOCK_FILE_BYTES, type LockHolder, type LockStatus } from "../server/lock";
import { poolContainers, serverLock, type DockerRun } from "../server/dockerPool";
import { MAX_SERVERS, isPoolNumber, plainPoolNumber, poolNumbers, poolServer } from "../server/pool";
import { errorLine, redact } from "./config";
import { abortableSleep, waitForGate, type GateOptions, type GateOutcome } from "./cpuGate";
import type { ActivityInput } from "./activity";
import { confirmsDifficulty, difficultyCommand, lockTargetOf, setDifficultyUnderLock } from "./difficulty";
import { evalCatalog, evalCodeVersion, type EvalCatalog } from "./evalCatalog";
import { RecordingKeeper, type ServerLook } from "./recordingKeeper";
import { SUPERVISOR_JOB, sendUnderLock, type LockedRconOptions } from "./rconLock";
import { MIN_FREE_BYTES, freeBytesAt, runArea, startCommand, startOutcome } from "./replay";
import { GIVEN_SEED_ENV, GIVEN_SERVER_ENV } from "../eval/ownServers";
import { TEST_SEED } from "../server/pool";
import { NoTestServerError, randomSeed, type ClaimedServer } from "../server/testServers";
import { TEST_SLOT_LABEL, isTestSlot } from "../server/testSlots";
import { SUPERVISOR_RUN_JOB, keepNoted, systemOwnServers, worldPlace, worldWithoutTrace, type OwnServers } from "./ownWorlds";
import { BUILD_SERVICE_URLS, ENTRIES, RUN_KINDS, RUN_OPTIONS, RunRequestError, WORLD_API_VARIABLE, botsOf, checkRun, commandLines, envDefaults, makeRun, needsBuildServices, ownWorld, serviceModelsOf, recordCentre, scenarioOf, whatOf, type RunContext } from "./runDescription";
import { runningSettings } from "./settings";
import { Refusal } from "./supervisor";
import type { RecordingView } from "./types";
import type { Difficulty, EvalRunView, RunAccepted, RunAction, RunDescription, RunKind, RunLogsView, RunOptionsView, RunPreview, RunState, RunView, RunsView, ServiceModel } from "./types";

export const MAX_STARTING = 2;
export const KEEP_ENDED = 20;
export const MAX_RUN_LOG_LINES = 1000;
const MAX_LOG_LINE = 1000;
const MAX_LOG_BUFFER = 8 * 1024 * 1024;
const MAX_WHAT = 300;
/** A start that never made a container is shown until removed; at most this many. */
const MAX_FAILED = 20;
/** The image's build and the container's start: a first build takes minutes. */
const START_TIMEOUT_MS = 20 * 60 * 1000;
/** docker stop waits the container's grace period (compose.agent.yaml: 30 s), then kills it. */
const STOP_TIMEOUT_MS = 90 * 1000;

/** The labels the supervisor gives its runs. */
export const LABEL = {
  /** The id of the supervisor that started it. */
  mine: "voxelborne.run.supervisor",
  id: "voxelborne.run.id",
  by: "voxelborne.run.by",
  at: "voxelborne.run.at",
  server: "voxelborne.run.server",
  bots: "voxelborne.run.bots",
  request: "voxelborne.run.request",
  /** fw3: the seed of the world made new for a whole run (its test server is in TEST_SLOT_LABEL). */
  seed: "voxelborne.run.seed"
} as const;
const COMPOSE_LABEL = { project: "com.docker.compose.project", service: "com.docker.compose.service", oneoff: "com.docker.compose.oneoff" } as const;

/** A run's id in an address: a supervisor's 12 hex digits, or "c-" and a container's first 12. */
export const RUN_ID = /^(?:[0-9a-f]{12}|c-[0-9a-f]{12})$/;
const OWN_ID = /^[0-9a-f]{12}$/;
/** A supervisor's own id (supervisorId in config.ts). */
export const SUPERVISOR_ID = /^[0-9a-f]{12}$/;
const CONTAINER_ID = /^[0-9a-f]{64}$/;
/** A world's seed as a label holds it (testServers.ts randomSeed). */
const SEED = /^-?\d{1,20}$/;
/** A paired browser's label (pairing.ts). */
const BROWSER = /^browser-\d{1,6}$/;
/** The hostname every container of the box has (compose.agent.yaml: the box's, which the runs join). */
export const BOX_HOSTNAME = BOX_CONTAINER;

export const runName = (id: string): string => `voxelborne-run-${id}`;

/** Up, or why a run cannot start on it. */
export type ServerReadiness = { up: true } | { up: false; why: string };

export interface RunsOptions {
  docker: DockerRun;
  /** The checkout the box's image is built from; its .env is the run's. */
  checkout: string;
  /** compose.agent.yaml by its full path. */
  composeFile: string;
  /** This supervisor's own id: a run is its own only with this id in its label. */
  supervisorId: string;
  /** The image a run gets when compose's environment names none (box.ts imageFor). */
  image?: string;
  /** compose's environment for a run: box.ts composeEnv over the supervisor's own (the mounts as npm run box makes them). */
  composeEnv: () => NodeJS.ProcessEnv;
  /** The providers and the server's players, for a check. */
  context: () => RunContext & { problems?: string[] };
  /** The checkout's .env as the file says it: where the form starts. */
  envFile?: () => Record<string, string>;
  /**
   * RCON_PASSWORD for the pool's servers, the one the Servers part uses too (cli.ts): without it, the
   * checkout's .env as the file says it. The live test of stage 6: a supervisor in a worktree (no .env of
   * its own) started a recording with the one and could not stop it with the other.
   */
  rconPassword?: () => string;
  /** What must never be in an answer, made at each use (cli.ts runSecrets) or fixed (tests). */
  secrets: readonly string[] | (() => readonly string[]);
  lock?: (n: number) => LockStatus;
  /** Removes server n's lock file if it still holds `expected` (its token); true when removed. */
  clearLock?: (n: number, expected: LockHolder) => boolean;
  /** Whether a pool server is up; default its container as servers:status reads it. */
  server?: (n: number) => Promise<ServerReadiness>;
  envFileExists?: () => boolean;
  now?: () => Date;
  newId?: () => string;
  keepEnded?: number;
  /** The eval's scenarios, agents and arena; default this checkout's code. */
  catalog?: EvalCatalog;
  /** The CPU gate; default cpuGate.ts's on this PC (a test gives its own clock and samples). */
  gate?: (o: GateOptions) => Promise<GateOutcome>;
  /** Sets server n's difficulty under its lock; default difficulty.ts's, the password read from envFile at that moment. */
  setDifficulty?: (n: number, difficulty: Difficulty, job: string) => Promise<string>;
  /** The eval's code as it is now (evalCatalog.ts evalCodeVersion); a start is refused when it is not the catalogue's. */
  codeVersion?: () => string;
  /** An activity line for what happens after a start's 202 (ctl3's review, point 3): the gate, the build, the difficulty, the container, a run's end. */
  record?: (line: ActivityInput) => void;
  /** How long a start past the gate waits for a place among the starts at once before the gate is looked at again. */
  placeWaitMs?: number;
  placePollMs?: number;
  /**
   * Stage 6: commands sent to server n's RCON under its lock (rconLock.ts sendUnderLock), their answers
   * back; default rconLock's with the password read from envFile at that moment. A test records them.
   */
  serverRcon?: (n: number, job: string, commands: string[], what: string, hooks?: Pick<LockedRconOptions, "beforeSend" | "afterAnswer">) => Promise<string[]>;
  /** Whether server n runs Fabric with ServerReplay; default its container's settings. */
  replayOn?: (n: number) => Promise<boolean>;
  /** How often the keeper's watch looks (recordingKeeper.ts). Default 10 s. */
  recordingCheckMs?: number;
  /** SUPERVISOR_DIR, where the recordings started are kept (recordings.json); null: memory only (a test). */
  recordingsDir?: string | null;
  /** Server n's container for the keeper; default poolContainers. */
  serverLook?: (n: number) => Promise<ServerLook | null>;
  /** The lock's and RCON's code for the real RCON path (a test gives a directory and a recorded connection). */
  lockedRcon?: Partial<Pick<LockedRconOptions, "acquire" | "lockOptions" | "connect" | "env" | "releaseMs">>;
  /** The supervisor runs a server's action (a reset holds its lock): set by the supervisor's start (cli.ts). */
  supervisorBusy?: (n: number) => boolean;
  /** Stage 7: the supervisor stops the box now (boxControl.ts): no run starts in it meanwhile. */
  boxStopping?: () => boolean;
  /** Stage 7 (the owner, 2026-11-26): this supervisor's world API observes server n: no eval or arena run starts there. */
  observerOn?: (n: number) => boolean;
  /**
   * ctl6: the build services of an agent's run that builds (programs.ts): why they cannot be made ready now, and the
   * look that starts what does not answer and waits for it. Absent (a test, a supervisor with no programs): the run
   * gets the addresses and nothing is started.
   */
  buildServices?: {
    problem: () => Promise<string | null>;
    ensure: (by: string, o: { say: (line: string) => void; signal: AbortSignal; models: { design: ServiceModel; layout: ServiceModel } }) => Promise<unknown>;
  };
  /** A line for the supervisor's own output. */
  warn?: (line: string) => void;
  /** The free bytes of a disk (a test gives its own). */
  freeBytes?: (dir: string) => number | null;
  /** fw3: the servers of evals in a world of their own; default testServers.ts over `docker` (a test gives its own). */
  ownServers?: OwnServers;
  /** How often the supervisor looks whether such a run has ended, to remove its server. Default 10 s. */
  ownServerCheckMs?: number;
  /** A whole run's seed (a test gives its own). */
  newSeed?: () => string;
}

/** fw3: a run in a world of its own, from its start until its server is removed. */
interface OwnRun {
  claimed: ClaimedServer;
  /** The seed of a whole run's world, kept beside its trace; null for a server of the tests' seed. */
  seed: string | null;
  since: number;
  by: string | null;
  request: RunDescription;
  releasing: boolean;
}

/** The job of a run's step under the lock when it records (and may set the difficulty in the same step). */
export const RECORD_JOB = /^supervisor: (?:difficulty (?:peaceful|easy|normal|hard) and )?recording before run [0-9a-f]{12}$/;
// Every job of the supervisor is clearable as its own (rconLock.ts SUPERVISOR_JOB); RECORD_JOB names the step's.

/** A start past the gate waits this long at most for a place, then looks at the gate again (its answer is old by then). */
export const PLACE_WAIT_MS = 2 * 60 * 1000;

/** A run container as `docker inspect` shows it, its labels checked. */
interface RunContainer {
  fullId: string;
  name: string;
  labels: Record<string, string>;
  running: boolean;
  status: string;
  exitCode: number | null;
  oomKilled: boolean;
  createdAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  cmd: string[];
  /** MC_SERVER of its environment. */
  envServer: number | null;
  /** ctl6: AGENT_WORLD_API_PORT of its environment, when it names a port: the run's bot serves the planner's world API there. */
  worldApiPort: number | null;
  /** A supervisor's run, its description read back from the label and checked again. */
  made: { supervisor: string; id: string; by: string | null; request: RunDescription } | null;
  /** This supervisor's own. */
  ours: boolean;
}

interface PendingStart {
  id: string;
  by: string;
  at: string;
  request: RunDescription;
  command: string | null;
  state: "starting" | "failed";
  message: string | null;
  /** Cancelled from the page or by the supervisor's end: no container is made from here on. */
  cancelled: boolean;
  /** Ends a wait at the gate at once when the start is cancelled. */
  abort: AbortController;
  /** What it waits for now. */
  phase: "gate" | "build" | "services" | "difficulty" | "server" | "container";
  /** It holds one of the MAX_STARTING places: from its acceptance, or once it is past the gate (ctl3's review, point 8). */
  counted: boolean;
  /** The phase in words for the page. */
  phaseLine: string;
}

/** An eval's options as the eval's CLI takes them, short or long, `--flag value` or `--flag=value`. */
const EVAL_FLAGS: Record<string, "scenario" | "agent" | "runs" | "parallel" | "origin" | "out" | "perception"> = { "-s": "scenario", "--scenario": "scenario", "-a": "agent", "--agent": "agent", "-n": "runs", "--runs": "runs", "-p": "parallel", "--parallel": "parallel", "--origin": "origin", "--out": "out", "--perception": "perception" };

/**
 * Another's eval from its command (`npm run eval -- -s <id> -a <agent> -n <n>`, `npm run arena -- <name>`,
 * or node with the eval's or the arena's CLI): its scenario and agent only when they are of the eval's
 * closed sets, else nothing is said of it.
 */
export function evalOfCommand(cmd: readonly string[], catalog: EvalCatalog): EvalRunView | null {
  let at = -1;
  let arena = false;
  for (let i = 0; i < cmd.length; i++) {
    const w = cmd[i];
    if ((w === "eval" || w === "arena") && cmd[i - 1] === "run") {
      at = i + 1;
      arena = w === "arena";
      break;
    }
    if (/(^|\/)src\/eval\/cli\.ts$/.test(w) || /(^|\/)src\/eval\/arena\/cli\.ts$/.test(w)) {
      at = i + 1;
      arena = w.endsWith("arena/cli.ts");
      break;
    }
  }
  if (at < 0) return null;
  const rest = cmd.slice(at);
  if (rest[0] === "--") rest.shift();
  const values: Partial<Record<(typeof EVAL_FLAGS)[string], string>> = {};
  let arenaName: string | null = null;
  if (arena && rest[0] && !rest[0].startsWith("-")) arenaName = rest.shift() ?? null;
  for (let i = 0; i < rest.length; i++) {
    const [flag, inline] = rest[i].includes("=") ? [rest[i].slice(0, rest[i].indexOf("=")), rest[i].slice(rest[i].indexOf("=") + 1)] : [rest[i], null];
    const key = Object.hasOwn(EVAL_FLAGS, flag) ? EVAL_FLAGS[flag] : undefined;
    if (!key) continue;
    values[key] = inline ?? rest[++i];
  }
  const arenaEntry = arenaName ? catalog.arena.find((a) => a.name === arenaName) : undefined;
  if (arena && !arenaEntry) return null;
  const scenario = catalog.scenarios.find((s) => s.id === (arenaEntry ? arenaEntry.scenario : values.scenario));
  const agent = catalog.agents.find((a) => a.name === (values.agent ?? (arena ? "brain" : undefined)));
  if (!scenario || !agent) return null;
  const runs = /^\d{1,3}$/.test(values.runs ?? "1") ? Number(values.runs ?? "1") : 1;
  return { scenario: scenario.id, agent: agent.name, arena: arenaEntry?.name ?? null, runs: Math.max(1, runs), maxSeconds: scenario.maxSeconds, maxCalls: scenario.maxCalls };
}

/** An eval's "run i/n: ..." lines (src/eval/cli.ts runLine) in its log: how many ended, of how many. */
export function progressOfLog(lines: readonly string[]): { done: number; of: number } | null {
  let best: { done: number; of: number } | null = null;
  for (const line of lines) {
    const m = /(?:^|\] |\s)run (\d{1,3})\/(\d{1,3})(?: \(server [^)]*\))?: /.exec(line);
    if (!m) continue;
    const done = Number(m[1]);
    const of = Number(m[2]);
    if (of >= 1 && done <= of && (!best || done > best.done)) best = { done, of };
  }
  return best;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" && v !== "" && !v.startsWith("0001-01-01") ? v : null);

/** Docker's time with its fraction padded, so that two times of one log sort as text. */
function sortableTime(stamp: string): string {
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(stamp);
  return m ? `${m[1]}.${(m[2] ?? "").padEnd(9, "0")}` : stamp;
}

/** ag1: a run container of an agent (`npm run agent`, its entry src/brain/cli.ts): this supervisor's or another's (npm run up's). */
function agentContainer(c: RunContainer): boolean {
  if (c.made) return c.made.request.kind === "agent";
  return c.cmd.includes("src/brain/cli.ts") || /(^| )npm run (--silent )?agent( |$)/.test(c.cmd.join(" "));
}

/** ag1: the bots of an agent's lock ("npm run agent (Toby, Ada)", src/brain/cli.ts), names checked. */
export function agentNamesOfJob(job: string): string[] {
  const m = /^npm run agent \(([^)]*)\)/.exec(job);
  return m ? m[1].split(",").map((n) => n.trim()).filter((n) => /^\w{1,16}$/.test(n)) : [];
}

/** A run's bots from another's command (`--bot X` or `--bot=X`), names checked. */
function botsOfCommand(cmd: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < cmd.length; i++) {
    const word = cmd[i];
    const name = word === "--bot" ? cmd[i + 1] : word.startsWith("--bot=") ? word.slice(6) : null;
    if (name && /^\w{1,16}$/.test(name) && !out.includes(name)) out.push(name);
  }
  return out;
}

/** Another's command in a line, each word as written (the page shows it as text). */
const commandLine = (cmd: readonly string[]): string => cmd.map((w) => (/^[A-Za-z0-9_\-./:=+,@]+$/.test(w) ? w : `'${w.replace(/'/g, "''")}'`)).join(" ");

/** The default for clearing a lock: the file removed only if it still holds the same token, read whole and bounded. */
export function removeLockIfSame(n: number, expected: LockHolder, env: NodeJS.ProcessEnv = process.env): boolean {
  const file = lockPath(lockTargetOf(n, env), lockDir(env));
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_LOCK_FILE_BYTES) return false;
    const now = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<LockHolder>;
    if (now.token !== expected.token || now.pid !== expected.pid || now.hostname !== expected.hostname) return false;
    fs.rmSync(file);
    return true;
  } catch {
    return false;
  }
}

export class Runs {
  private readonly pending = new Map<string, PendingStart>();
  /** ctl7: the locks the last list found left by a killed run of the box (server to the lock's token), for the review, which asks Docker nothing. */
  private readonly leftSeen = new Map<number, string>();
  private readonly stopping = new Map<string, string>();
  private readonly last = new Map<string, RunView["last"]>();
  private readonly work = new Set<Promise<void>>();
  /** An eval's progress read from its log, by container: kept for a while, and for good once it ended. */
  private readonly progress = new Map<string, { at: number; value: { done: number; of: number } | null; final: boolean }>();

  /** fw3: the runs in a world of their own whose server this supervisor holds, by run id. */
  private readonly own = new Map<string, OwnRun>();
  private ownTimer: NodeJS.Timeout | null = null;
  private ownServersMade: OwnServers | null = null;

  /** No new start is taken: the supervisor is ending (ctl3's review, point 9). */
  private closing = false;
  /** Own runs whose end was recorded in the activity. */
  private readonly endsRecorded = new Set<string>();
  private readonly startedAt = Date.now();

  constructor(private readonly o: RunsOptions) {
    if (!SUPERVISOR_ID.test(o.supervisorId)) throw new Error("a supervisor's id is 12 hex digits");
    this.keeper = new RecordingKeeper({
      dir: o.recordingsDir ?? null,
      rcon: (n, job, commands, what) => this.rcon(n, job, commands, what),
      server: (n) => this.serverLook(n),
      runRunning: (id) => this.runRunning(id),
      startingOn: (n) => this.startingOn(n),
      note: (line) => this.note(line),
      warn: o.warn,
      checkMs: o.recordingCheckMs
    });
    this.keeper.resume();
  }

  /** Where the lines of what happens after a start's 202 go (the supervisor's activity). */
  recordTo(record: (line: ActivityInput) => void): void {
    this.o.record = record;
  }

  private note(line: ActivityInput): void {
    try {
      this.o.record?.(line);
    } catch {
      // the activity says itself when it cannot write
    }
  }

  /**
   * A lock this supervisor's difficulty step took and could not give back (a file held open by another
   * program at that moment): its job is the step's, its process this one (a dead one reads as free). The
   * page may clear it as one the box left behind (ctl3's review, point 4).
   */
  private ownLeftLock(holder: LockHolder): boolean {
    return holder.hostname === os.hostname() && holder.pid === process.pid && typeof holder.job === "string" && SUPERVISOR_JOB.test(holder.job);
  }

  /**
   * The supervisor uses server n's lock itself now (ctl4's review, point 8): a step of a start under way,
   * its queue of RCON uses, or a server's action (a reset holds the lock for minutes). A lock of its own is
   * cleared from Running only when none of these runs.
   */
  private ownUses(n: number): boolean {
    return this.keeper.active(n) || (this.o.supervisorBusy?.(n) ?? false) || [...this.pending.values()].some((p) => p.state === "starting" && p.request.server === n && p.phase === "difficulty");
  }

  // ---- a run's recording (stage 6; ctl4's review, points 3 and 6) ---------------------------------

  /** The recordings this supervisor started, its own uses of a server's lock, and their stops (recordingKeeper.ts). */
  readonly keeper: RecordingKeeper;

  /** The recordings of this supervisor on server n, for its card. */
  recordingsOn(n: number): RecordingView[] {
    return this.keeper.views(n);
  }

  /** Every tracked recording (Running shows a run's). */
  allRecordings(): RecordingView[] {
    return this.keeper.all();
  }

  /** The pool's RCON password, read now: the supervisor's one source (cli.ts), else the checkout's .env. */
  private rconPassword(): string {
    return (this.o.rconPassword ? this.o.rconPassword() : (this.o.envFile?.().RCON_PASSWORD ?? "")).trim();
  }

  private rcon(n: number, job: string, commands: string[], what: string, hooks: Pick<LockedRconOptions, "beforeSend" | "afterAnswer"> = {}): Promise<string[]> {
    // A recorded RCON (tests) is given the hooks, and calls them as sendUnderLock does.
    if (this.o.serverRcon) return this.o.serverRcon(n, job, commands, what, hooks);
    const password = this.rconPassword();
    return sendUnderLock(n, job, commands, what, { password, clean: (t) => this.clean(t), ...this.o.lockedRcon, ...hooks }).then((r) => r.answers);
  }

  /** Server n's container as the keeper needs it. */
  private async serverLook(n: number): Promise<ServerLook | null> {
    if (this.o.serverLook) return this.o.serverLook(n);
    const c = (await poolContainers(this.o.docker)).get(n);
    if (!c) return null;
    const s = runningSettings(c.settings);
    return { running: c.running, health: c.health, startedAt: c.startedAt, replay: s.type === "FABRIC" && s.replay, dataDir: c.dataDir };
  }

  /** Whether server n runs Fabric with ServerReplay now. */
  private async replayOn(n: number): Promise<boolean> {
    if (this.o.replayOn) return this.o.replayOn(n);
    const look = await this.serverLook(n);
    return !!look?.running && look.replay;
  }

  /** Whether a run of this supervisor still runs or starts: false once its container ended, or it never started. */
  private async runRunning(id: string): Promise<boolean> {
    const p = this.pending.get(id);
    if (p) return p.state === "starting";
    const c = (await this.containers()).find((x) => x.made?.id === id);
    return !!c && (c.running || c.status === "created");
  }

  /**
   * The step under the server's lock before a run that records: the difficulty (an eval's, when set) and
   * the recording's start, on one connection, one after the other: the difficulty confirmed before the
   * start is sent. The recording is tracked from the moment its start is sent; an answer that never came
   * leaves it "may be recording", stopped once the run does not start.
   */
  private async prepareUnderLock(d: RunDescription, id: string, by: string): Promise<void> {
    const difficulty = d.kind !== "agent" && d.difficulty ? (d.difficulty as Difficulty) : null;
    const name = `run-${id}`;
    const area = runArea(recordCentre(d), d.recordRadius);
    const commands = [...(difficulty ? [difficultyCommand(difficulty)] : []), startCommand(area, name)];
    const job = `supervisor: ${difficulty ? `difficulty ${difficulty} and ` : ""}recording before run ${id}`;
    const look = await this.serverLook(d.server);
    const startAt = difficulty ? 1 : 0;
    const answers = await this.rcon(d.server, job, commands, "the run does not start", {
      beforeSend: (i) => {
        if (i === startAt) this.keeper.begin({ server: d.server, name, run: id, by, kind: d.kind, area, containerStartedAt: look?.startedAt ?? null });
      },
      afterAnswer: (i, answer) => {
        if (difficulty && i === 0 && !confirmsDifficulty(answer, difficulty)) throw new Refusal(502, `server ${d.server} did not confirm the difficulty ${difficulty} (it answered: ${answer.slice(0, 200) || "nothing"}): the run does not start, and no recording was started`);
      }
    });
    const started = answers[startAt] ?? "";
    if (startOutcome(started) !== "started") {
      this.keeper.drop(d.server, name);
      throw new Refusal(502, `server ${d.server} did not start the recording (it answered: ${started.slice(0, 200) || "nothing"}): the run does not start`);
    }
    this.keeper.confirm(d.server, name);
  }

  /** An own run's end, once, when the list first sees it ended (and it ended while this supervisor ran). */
  private noteEnd(c: RunContainer): void {
    if (!c.ours || !c.made || c.running || c.status === "created" || this.endsRecorded.has(c.fullId)) return;
    this.endsRecorded.add(c.fullId);
    const ended = Date.parse(c.finishedAt ?? "");
    if (!Number.isFinite(ended) || ended < this.startedAt) return;
    const r = c.made.request;
    this.note({ by: c.made.by ?? "this PC", action: "run-ended", run: c.made.id, server: ownWorld(r) ? null : r.server, kind: r.kind, outcome: c.exitCode === 0 ? "ok" : "failed", status: 200, exit: c.exitCode });
  }

  /** The eval's code is still what the catalogue was read from: else the scenario's limits said could be another's (ctl3's review, point 5). */
  private refuseChangedCode(d: RunDescription): void {
    if (d.kind === "agent") return;
    const now = (this.o.codeVersion ?? (() => evalCodeVersion(this.o.checkout)))();
    if (now !== this.catalog().version) throw new Refusal(409, "the eval's code in this checkout changed since the supervisor read its scenarios: restart the supervisor (npm run supervisor) so that what the page says is what runs");
  }

  private now(): Date {
    return this.o.now?.() ?? new Date();
  }

  /** The values to hide, as they are now (.env may have changed since the supervisor's start). */
  private secrets(): readonly string[] {
    return typeof this.o.secrets === "function" ? this.o.secrets() : this.o.secrets;
  }

  private clean(line: string): string {
    return redact(line, this.secrets());
  }

  private envFileExists(): boolean {
    if (this.o.envFileExists) return this.o.envFileExists();
    try {
      return fs.statSync(path.join(this.o.checkout, ".env")).isFile();
    } catch {
      return false;
    }
  }

  private lockOf(n: number): LockStatus | { state: "unreadable"; reason: string } {
    try {
      const lock = this.o.lock ? this.o.lock(n) : serverLock(n, process.env);
      // A file that is no lock (garbage, too large, a directory) reads as dead with no holder: it cannot be read.
      if (lock.state === "dead" && lock.holder === null) return { state: "unreadable", reason: lock.reason };
      return lock;
    } catch (error) {
      return { state: "unreadable", reason: (error as NodeJS.ErrnoException).code ?? "an error" };
    }
  }

  private async serverReady(n: number): Promise<ServerReadiness> {
    if (this.o.server) return this.o.server(n);
    const c = (await poolContainers(this.o.docker)).get(n);
    if (!c || !c.running) return { up: false, why: `server ${n} is not up: start it on Servers` };
    if (c.health === "starting") return { up: false, why: `server ${n} is still starting: wait until it is healthy` };
    if (c.health === "unhealthy") return { up: false, why: `server ${n} is unhealthy: look at its log on Servers` };
    return { up: true };
  }

  private async boxUp(): Promise<{ up: boolean; problem: string | null }> {
    const down = { up: false, problem: "the box is not up: start it from the box's card (Overview or Running), or with npm run box:up on this PC" };
    if (this.o.boxStopping?.()) return { up: false, problem: "the box is being stopped from the page: no run starts in it now" };
    try {
      const { stdout } = await this.o.docker(["inspect", "--format", "{{.State.Running}}", BOX_CONTAINER], { timeoutMs: 15000 });
      return stdout.trim() === "true" ? { up: true, problem: null } : down;
    } catch {
      return down;
    }
  }

  /**
   * ctl6: a run that builds reaches /v1 and the planner on the PC through the box's forwarder, and the planner reaches
   * the run's bot through the port the box publishes. A box that passes one of them on not (started with other ports,
   * or before building was switched on) is refused in words: the run would have tools whose every call fails. What a
   * box passes on is what its forwarder wrote down (box.ts portsOfReadyFile); a box that cannot be read is not refused.
   */
  private async refuseBoxWithoutBuildPorts(env: ReadonlyArray<{ name: string; value: string }>): Promise<void> {
    let text: string;
    try {
      text = (await this.o.docker(["exec", BOX_CONTAINER, "cat", "/tmp/box.ready"], { timeoutMs: 15000 })).stdout;
    } catch {
      return;
    }
    const ports = portsOfReadyFile(text);
    if (ports.out.length === 0 && ports.in.length === 0) return;
    const out = [BUILD_SERVICE_URLS.v1, BUILD_SERVICE_URLS.planner].map((url) => Number(new URL(url).port)).filter((port) => !ports.out.includes(port));
    const world = Number(env.find((e) => e.name === WORLD_API_VARIABLE)?.value ?? "");
    const into = world > 0 && !ports.in.includes(world) ? [world] : [];
    if (out.length + into.length === 0) return;
    const what = [...(out.length > 0 ? [`port ${out.join(" and ")} to this PC (the build services')`] : []), ...(into.length > 0 ? [`port ${into[0]} into the box (the agent's world API, which the planner reads)`] : [])].join(" and ");
    throw new Refusal(409, `the box does not pass on ${what}: it was started with other ports (BOX_OUT_PORTS or BOX_WORLD_API_PORT in .env) or before building was switched on. With no run in it, stop the box and start it again from its card, then launch again; or launch with Build tools off`);
  }

  private catalog(): EvalCatalog {
    return this.o.catalog ?? evalCatalog();
  }

  private context(): RunContext & { problems?: string[] } {
    return { catalog: this.catalog(), ...this.o.context() };
  }

  /** The image compose will run: its environment's BOX_IMAGE (a shell's or .env's wins over the checkout's own). */
  private image(): string {
    try {
      return (this.o.composeEnv().BOX_IMAGE ?? "").trim() || this.o.image || "the image compose.agent.yaml names";
    } catch {
      return this.o.image ?? "the image compose.agent.yaml names";
    }
  }

  options(): RunOptionsView {
    const ctx = this.context();
    const file = this.o.envFile?.() ?? {};
    const byKind = Object.fromEntries(RUN_KINDS.map((kind) => [kind, envDefaults(file, ctx, kind)])) as Record<RunKind, ReturnType<typeof envDefaults>>;
    const start = byKind.agent;
    const catalog = this.catalog();
    // The closed sets as they are now; the eval's long ones go in the catalogue and stay named in the option.
    const options = RUN_OPTIONS.map((spec) => (spec.choices === "providers" ? { ...spec, choices: ctx.providers.map((p) => p.name) } : { ...spec, choices: Array.isArray(spec.choices) ? [...spec.choices] : spec.choices }));
    const problems = new Set([...start.problems, ...byKind.eval.problems, ...byKind.arena.problems]);
    return {
      options,
      defaults: start.defaults,
      byKind: { agent: byKind.agent.defaults, eval: byKind.eval.defaults, arena: byKind.arena.defaults },
      catalog: { scenarios: catalog.scenarios.map((s) => ({ ...s })), agents: catalog.agents.map((a) => ({ ...a })), arena: catalog.arena.map((a) => ({ ...a })) },
      providers: [...ctx.providers],
      maxPlayers: ctx.maxPlayers,
      checkout: this.o.checkout,
      envFile: this.envFileExists(),
      image: this.image(),
      problems: [...(ctx.problems ?? []), ...catalog.problems, ...problems].map((p) => errorLine(p, this.secrets())),
      fromEnv: [...new Set([...start.fromEnv, ...byKind.eval.fromEnv, ...byKind.arena.fromEnv])]
    };
  }

  private check(raw: unknown): RunDescription {
    try {
      return checkRun(raw, this.context());
    } catch (error) {
      if (error instanceof RunRequestError) throw new Refusal(422, errorLine(error.message, this.secrets()));
      throw error;
    }
  }

  /** A description checked as a start checks it (a 422 when it does not pass): what a preset is checked with. */
  describe(raw: unknown): RunDescription {
    return this.check(raw);
  }

  /** What a description is, in a line, its secrets hidden. */
  whatLine(d: RunDescription): string {
    return this.whatOf(d);
  }

  /** A text with every secret hidden (a preset's step says an error in it). */
  cleanText(text: string): string {
    return this.clean(text);
  }

  /** A start under way names server n (a preset's start is refused then: one start per server). */
  /** A run container of the box plays on server n now (a world's reset is refused then). */
  async playsOn(n: number): Promise<boolean> {
    return (await this.containers()).some((c) => c.running && (c.made ? c.made.request.server === n : c.envServer === n));
  }

  startingOn(n: number): boolean {
    return [...this.pending.values()].some((p) => p.state === "starting" && p.request.server === n);
  }

  /** Stage 7: an eval or an arena run is starting on server n (the world API may observe an agent's run, never an eval's). */
  evalStartingOn(n: number): boolean {
    return [...this.pending.values()].some((p) => p.state === "starting" && p.request.server === n && p.request.kind !== "agent");
  }

  /** Stage 7: a run of the box that is not an agent's (an eval, an arena run, or another's of no known kind) plays on server n. */
  async evalPlaysOn(n: number): Promise<boolean> {
    return (await this.containers()).some((c) => c.running && (c.made ? c.made.request.server === n : c.envServer === n) && !["agent", "team"].includes(this.viewOf(c).kind));
  }

  /** An eval's or an arena's start is refused on a server this supervisor's world API observes. */
  private refuseObserved(d: RunDescription): void {
    if (d.kind !== "agent" && this.o.observerOn?.(d.server)) throw new Refusal(409, `this supervisor's world API observes server ${d.server} (an observer bot is on it): an ${d.kind} run does not start there, its world must have no other player; stop the world API on Services first`);
  }

  preview(raw: unknown): RunPreview {
    const d = this.check(raw);
    const made = makeRun(d, this.context().maxPlayers, this.catalog(), this.context().worldApiPort);
    // ag1: where an agent process holds the server, an agent's run starts beside it: the review shows the arguments it gets.
    const lock = this.lockOf(d.server);
    // ctl7: not beside a lock the last list found left behind: the start clears it and the agent is alone.
    if (this.besideOf(d, lock) === null || (lock.state === "held" && this.leftSeen.get(d.server) === lock.holder.token)) return made;
    const args = [...made.args, "--beside"];
    return { ...made, args, ...commandLines(args, made.env, "agent") };
  }

  /** ag1: the agent process an agent's run sits beside: the server's lock held by `npm run agent`, not by this supervisor's own step. */
  private besideOf(d: RunDescription | undefined, lock: ReturnType<Runs["lockOf"]>): LockHolder | null {
    return d?.kind === "agent" && lock.state === "held" && isAgentJob(lock.holder) && !this.ownLeftLock(lock.holder) ? lock.holder : null;
  }

  // ---- the containers --------------------------------------------------------------------------

  /**
   * Every run container of the box, its labels checked here again (Docker's filter is not trusted
   * alone). Docker's failure is an error: only an `inspect` whose output is still a JSON array (a
   * container removed between the two calls) is read as a list with that container gone.
   */
  private async containers(): Promise<RunContainer[]> {
    const { stdout } = await this.o.docker(
      ["ps", "-a", "-q", "--no-trunc", "--filter", `label=${COMPOSE_LABEL.project}=${PROJECT}`, "--filter", `label=${COMPOSE_LABEL.service}=${RUN_SERVICE}`, "--filter", `label=${COMPOSE_LABEL.oneoff}=True`],
      { timeoutMs: 20000 }
    );
    const ids = [...new Set(stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => CONTAINER_ID.test(l)))];
    if (ids.length === 0) return [];
    let raw: unknown;
    try {
      raw = JSON.parse((await this.o.docker(["inspect", ...ids], { timeoutMs: 20000, maxBuffer: 32 * 1024 * 1024 })).stdout);
    } catch (error) {
      const printed = (error as { stdout?: unknown }).stdout;
      let partly: unknown = null;
      try {
        partly = typeof printed === "string" ? JSON.parse(printed) : null;
      } catch {
        partly = null;
      }
      if (!Array.isArray(partly)) throw new Error(`Docker did not list the box's runs: ${error instanceof Error ? error.message : String(error)}`);
      raw = partly;
    }
    if (!Array.isArray(raw)) throw new Error("Docker did not list the box's runs: its answer was no list");
    const ctx = this.context();
    const out: RunContainer[] = [];
    for (const entry of raw) {
      const c = this.runContainer(entry, ctx);
      if (c) out.push(c);
    }
    return out;
  }

  private runContainer(entry: unknown, ctx: RunContext): RunContainer | null {
    if (!isRecord(entry) || typeof entry.Id !== "string" || !CONTAINER_ID.test(entry.Id)) return null;
    const config = isRecord(entry.Config) ? entry.Config : {};
    const state = isRecord(entry.State) ? entry.State : {};
    const labels: Record<string, string> = {};
    if (isRecord(config.Labels)) for (const [k, v] of Object.entries(config.Labels)) if (typeof v === "string") labels[k] = v;
    // A run of the box and nothing else: the box itself, its dashboard and the pool's servers never pass.
    if (labels[COMPOSE_LABEL.project] !== PROJECT || labels[COMPOSE_LABEL.service] !== RUN_SERVICE || labels[COMPOSE_LABEL.oneoff] !== "True") return null;
    const name = typeof entry.Name === "string" ? entry.Name.replace(/^\//, "") : "";
    const cmd = Array.isArray(config.Cmd) ? config.Cmd.filter((w): w is string => typeof w === "string") : [];
    let envServer: number | null = null;
    for (const line of Array.isArray(config.Env) ? config.Env : []) if (typeof line === "string" && line.startsWith("MC_SERVER=") && plainPoolNumber(line.slice(10)) !== null) envServer = Number(line.slice(10));
    let worldApiPort: number | null = null;
    for (const line of Array.isArray(config.Env) ? config.Env : []) if (typeof line === "string" && line.startsWith(`${WORLD_API_VARIABLE}=`) && /^\d{1,5}$/.test(line.slice(WORLD_API_VARIABLE.length + 1).trim())) worldApiPort = Number(line.slice(WORLD_API_VARIABLE.length + 1));
    const made = this.madeOf(name, labels, ctx);
    return {
      fullId: entry.Id,
      name,
      labels,
      running: state.Running === true,
      status: typeof state.Status === "string" ? state.Status : "unknown",
      exitCode: typeof state.ExitCode === "number" ? state.ExitCode : null,
      oomKilled: state.OOMKilled === true,
      createdAt: text(entry.Created),
      startedAt: text(state.StartedAt),
      finishedAt: text(state.FinishedAt),
      cmd,
      envServer,
      worldApiPort: worldApiPort !== null && worldApiPort > 0 ? worldApiPort : null,
      made,
      ours: made !== null && made.supervisor === this.o.supervisorId
    };
  }

  /** A supervisor's run: its labels as a supervisor writes them, the description read back and checked again. */
  private madeOf(name: string, labels: Record<string, string>, ctx: RunContext): RunContainer["made"] {
    const id = labels[LABEL.id];
    const supervisor = labels[LABEL.mine] ?? "";
    if (!SUPERVISOR_ID.test(supervisor) || !id || !OWN_ID.test(id) || name !== runName(id)) return null;
    let request: RunDescription;
    try {
      const raw: unknown = JSON.parse(labels[LABEL.request] ?? "");
      // A provider that this checkout no longer knows still reads back (the run was checked when it started).
      const provider = isRecord(raw) && typeof raw.provider === "string" && /^[a-z0-9][a-z0-9._-]{0,39}$/.test(raw.provider) ? raw.provider : null;
      const providers = provider && !ctx.providers.some((p) => p.name === provider) ? [...ctx.providers, { name: provider, builtIn: false, model: null, keyVariable: null, keySet: true, format: null }] : ctx.providers;
      request = checkRun(raw, { ...ctx, providers }, { agentChecks: false });
    } catch {
      return null;
    }
    const by = labels[LABEL.by];
    return { supervisor, id, by: by && BROWSER.test(by) ? by : null, request };
  }

  /** The list's id: a supervisor's own runs by their id, every other container by "c-" and its first 12. */
  private idOf(c: RunContainer): string {
    return c.ours && c.made ? c.made.id : `c-${c.fullId.slice(0, 12)}`;
  }

  /** What a description is, in a line, its secrets hidden. */
  private whatOf(r: RunDescription): string {
    return this.clean(whatOf(r, this.catalog()));
  }

  /** A run's kind as the list says it. */
  private kindOf(r: RunDescription): RunView["kind"] {
    return r.kind === "agent" ? (r.bots.length > 1 ? "team" : "agent") : r.kind;
  }

  /** An eval's or an arena's run from its description. */
  private evalOf(r: RunDescription): EvalRunView | null {
    if (r.kind === "agent") return null;
    const s = scenarioOf(r, this.catalog());
    return { scenario: s?.id ?? r.scenario, agent: r.evalAgent, arena: r.kind === "arena" ? r.arena : null, runs: r.runs, maxSeconds: s?.maxSeconds ?? null, maxCalls: s?.maxCalls ?? null };
  }

  /**
   * An eval's runs ended so far, from the "run i/n" lines of its log's last 400 lines: read again at
   * most every 15 s while it runs, and kept once it ended. Nothing else of the log is kept.
   */
  private async progressOf(c: RunContainer, of: number): Promise<{ done: number; of: number } | null> {
    const seen = this.progress.get(c.fullId);
    const now = Date.now();
    if (seen && (seen.final || now - seen.at < 15_000)) return seen.value ?? (c.running ? { done: 0, of } : null);
    let value: { done: number; of: number } | null = null;
    try {
      const { stdout, stderr } = await this.o.docker(["logs", "--tail", "400", c.fullId], { timeoutMs: 10000, maxBuffer: 4 * 1024 * 1024 });
      value = progressOfLog([...stdout.split(/\r?\n/), ...stderr.split(/\r?\n/)]);
    } catch {
      value = seen?.value ?? null;
    }
    this.progress.set(c.fullId, { at: now, value, final: !c.running });
    if (this.progress.size > 200) for (const key of [...this.progress.keys()].slice(0, 100)) this.progress.delete(key);
    return value ?? (c.running ? { done: 0, of } : null);
  }

  private shownRequest(r: RunDescription): RunDescription {
    return { ...r, goal: this.clean(r.goal) };
  }

  private viewOf(c: RunContainer): RunView {
    const id = this.idOf(c);
    const pending = this.pending.get(id);
    const created = !c.running && c.status === "created";
    const state: RunState = c.running ? (this.stopping.has(c.fullId) ? "stopping" : "running") : created ? (c.ours && pending?.state === "starting" ? "starting" : "failed") : "ended";
    const ended = state === "ended" ? `exit ${c.exitCode ?? "?"}${c.oomKilled ? ", killed: out of memory" : ""}` : state === "failed" ? "its container was made but never started: remove it" : null;
    const base = { id, container: c.name.slice(0, 128), state, createdAt: c.createdAt, startedAt: c.startedAt, endedAt: state === "ended" ? c.finishedAt : null, exitCode: state === "ended" ? c.exitCode : null, ended, cancellable: false, last: this.last.get(id) ?? null, progress: null, phase: null };
    if (c.made) {
      const r = c.made.request;
      const made = makeRun(r, this.context().maxPlayers, this.catalog(), this.context().worldApiPort);
      return {
        ...base,
        ours: c.ours,
        by: c.made.by,
        otherSupervisor: c.ours ? null : c.made.supervisor,
        kind: this.kindOf(r),
        eval: this.evalOf(r),
        what: this.whatOf(r),
        server: ownWorld(r) ? null : r.server,
        ownWorld: ownWorld(r) ? { testServer: isTestSlot(Number(c.labels[TEST_SLOT_LABEL])) ? Number(c.labels[TEST_SLOT_LABEL]) : null, seed: SEED.test(c.labels[LABEL.seed] ?? "") ? c.labels[LABEL.seed] : null } : null,
        bots: botsOf(r, this.catalog()),
        goal: r.kind === "agent" && r.goal ? this.clean(r.goal) : null,
        // ag1: a run started beside an agent has --beside in its container's command, not in its request.
        command: (() => {
          const line = r.kind === "agent" && c.cmd.includes("--beside") ? commandLines([...made.args, "--beside"], made.env, "agent").command : made.command;
          return line ? this.clean(line) : null;
        })(),
        request: this.shownRequest(r)
      };
    }
    const what = this.clean(commandLine(c.cmd));
    return {
      ...base,
      ours: false,
      by: null,
      otherSupervisor: null,
      kind: "other",
      eval: evalOfCommand(c.cmd, this.catalog()),
      what: what.length > MAX_WHAT ? `${what.slice(0, MAX_WHAT)}…` : what,
      server: c.envServer,
      ownWorld: null,
      bots: botsOfCommand(c.cmd),
      goal: null,
      command: null,
      request: null
    };
  }

  private pendingView(p: PendingStart): RunView {
    const r = p.request;
    return {
      id: p.id,
      container: null,
      ours: true,
      by: p.by,
      otherSupervisor: null,
      kind: this.kindOf(r),
      eval: this.evalOf(r),
      progress: null,
      phase: p.state === "starting" ? p.phaseLine : null,
      what: this.whatOf(r),
      server: ownWorld(r) ? null : r.server,
      ownWorld: ownWorld(r) ? { testServer: this.own.get(p.id)?.claimed.server.t ?? null, seed: this.own.get(p.id)?.seed ?? null } : null,
      bots: botsOf(r, this.catalog()),
      goal: r.kind === "agent" && r.goal ? this.clean(r.goal) : null,
      state: p.state,
      createdAt: p.at,
      startedAt: null,
      endedAt: null,
      exitCode: null,
      ended: p.state === "failed" ? `it never started: ${p.message ?? "an error"}` : null,
      cancellable: p.state === "starting" && !p.cancelled,
      command: p.command ? this.clean(p.command) : null,
      request: this.shownRequest(r),
      last: this.last.get(p.id) ?? null
    };
  }

  /** A run container of the box that is, or may be, on server n (another's whose server is not known may be). */
  private mayBeOn(n: number, containers: RunContainer[]): RunContainer | undefined {
    return containers.find((c) => c.running && (c.made ? c.made.request.server === n : c.envServer === n || c.envServer === null));
  }

  /**
   * ctl7 (the owner's word of 2026-12-15: the box and a run in it had been stopped together in Docker Desktop, the run
   * was killed with its lock, and the next day's start was refused for an agent that no longer played): the lock a
   * process of the box holds on server n while no run container of the box is, or may be, on n is cleared by the start
   * that meets it. Looked at again at this moment, as the button on Running does: the containers are read anew, after
   * the lock (a process of the box writes its lock inside a container that runs, so one that took the lock since the
   * caller's list is in this one), and only the file that still names the same holder is removed. Null: the server's
   * lock is free now; else why the start is refused. `said`: the holder in words, cleaned. The activity has the line.
   */
  private async clearLeft(n: number, holder: LockHolder, said: string, self: string): Promise<string | null> {
    if (this.mayBeOn(n, await this.containers())) return `a run of the box came onto server ${n} while its lock was looked at (${said}): start again`;
    const cleared = this.o.clearLock ? this.o.clearLock(n, holder) : removeLockIfSame(n, holder);
    const now = cleared ? null : this.lockOf(n);
    // Not removed and free all the same: its holder gave it back at that moment.
    const free = cleared || (now !== null && now.state !== "held" && now.state !== "unreadable");
    const p = this.pending.get(self);
    if (p && (cleared || !free)) this.note({ by: p.by, action: "lock-clear", server: n, run: self, kind: p.request.kind, outcome: cleared ? "ok" : "failed", status: cleared ? 200 : 409 });
    return free ? null : `server ${n}'s lock, left by a run of the box that was killed (${said}), changed while this start cleared it: start again, or clear it on Running`;
  }

  /** Server n's lock when a process of the box holds it while no run container of the box is, or may be, on n, and no start is under way for n. */
  private boxLockOf(n: number, containers: RunContainer[]): LockHolder | null {
    const lock = this.lockOf(n);
    if (lock.state !== "held" || !(lock.holder.hostname === BOX_HOSTNAME || (this.ownLeftLock(lock.holder) && !this.ownUses(n)))) return null;
    if (this.mayBeOn(n, containers)) return null;
    if ([...this.pending.values()].some((p) => p.state === "starting" && p.request.server === n)) return null;
    return lock.holder;
  }

  async list(): Promise<RunsView> {
    const [containers, box] = await Promise.all([this.containers(), this.boxUp()]);
    for (const c of containers) this.noteEnd(c);
    // fw3: a run in a world of its own that has ended: its server goes (not waited for here).
    if (this.own.size > 0) this.track(this.checkOwn());
    const seen = new Set<string>();
    const runs: RunView[] = [];
    for (const c of containers) {
      const view = this.viewOf(c);
      // An eval's runs ended so far, read from its log (at most every 15 s; for good once it ended).
      if (view.eval && view.state !== "failed") view.progress = await this.progressOf(c, view.eval.runs);
      seen.add(view.id);
      runs.push(view);
    }
    // A start whose container is there is shown by the container; the rest as the start stands.
    for (const p of this.pending.values()) if (!seen.has(p.id)) runs.push(this.pendingView(p));
    const order = (r: RunView): number => (r.state === "ended" || r.state === "failed" ? 1 : 0);
    runs.sort((a, b) => order(a) - order(b) || (b.startedAt ?? b.createdAt ?? "").localeCompare(a.startedAt ?? a.createdAt ?? ""));
    const boxLocks: RunsView["boxLocks"] = [];
    this.leftSeen.clear();
    for (const n of poolNumbers()) {
      const holder = this.boxLockOf(n, containers);
      if (!holder) continue;
      // ctl7: a start on n clears the lock of a process of the box itself; this supervisor's own step's it tries again in the background.
      const startClears = holder.hostname === BOX_HOSTNAME && !this.ownLeftLock(holder);
      if (startClears) this.leftSeen.set(n, holder.token);
      boxLocks.push({ server: n, job: this.clean(String(holder.job ?? "")).slice(0, 200), since: typeof holder.lockedAt === "string" ? holder.lockedAt.slice(0, 40) : null, startClears });
    }
    return { runs, box, starting: this.startingCount(), maxStarting: MAX_STARTING, keepEnded: this.o.keepEnded ?? KEEP_ENDED, boxLocks, recordings: this.keeper.all(), at: this.now().toISOString() };
  }

  /** Starts that hold a place: every start from its acceptance, a gated one once it is past the gate. A start at the gate only holds its server. */
  private startingCount(): number {
    return [...this.pending.values()].filter((p) => p.state === "starting" && p.counted).length;
  }

  /** A run of the list by its id: the only way a request names a container. */
  private async find(id: string): Promise<RunContainer | null> {
    if (!RUN_ID.test(id)) return null;
    for (const c of await this.containers()) if (this.idOf(c) === id) return c;
    return null;
  }

  // ---- start -----------------------------------------------------------------------------------

  /**
   * Why a run cannot start on server n now, if anything; `self` is the start asking (its own reservation does not count).
   * ag1 (the owner's word of 2026-12-11: more agents from Launch where agents play already, as where none does): an agent's
   * run on a server an agent process holds sits beside it (`npm run agent -- --beside`, ct3's seat: never beside an eval or a
   * test run); the holder is returned then, else null.
   */
  private async refuseServer(n: number, containers: RunContainer[], self: string, d?: RunDescription): Promise<LockHolder | null> {
    if (d) this.refuseObserved(d);
    const ready = await this.serverReady(n);
    if (!ready.up) throw new Refusal(409, ready.why);
    if ([...this.pending.values()].some((p) => p.id !== self && p.state === "starting" && p.request.server === n)) throw new Refusal(409, `a run is starting on server ${n} already: one run per server`);
    const lock = this.lockOf(n);
    const besideAgent = this.besideOf(d, lock) !== null;
    // Every running container is asked (ctl3's review, point 7: another's run of no known server listed first hid one on n).
    const all = containers.filter((c) => c.running && (c.made ? c.made.request.server === n : c.envServer === n));
    const there = all.find((c) => !(besideAgent && agentContainer(c)));
    if (there) {
      throw new Refusal(409, `a run of the box plays on server ${n} already (${there.ours && there.made ? `run ${there.made.id}` : "another's"}): one run per server`);
    }
    if (lock.state === "unreadable") throw new Refusal(409, `server ${n}: its lock file cannot be read (${lock.reason}), so whether a run uses it is not known`);
    if (lock.state === "held") {
      // Hidden first, then cut (a secret across the cut would come back in part).
      const holder = this.clean(describeHolder(lock.holder)).slice(0, 400);
      if (this.ownLeftLock(lock.holder) && !this.ownUses(n)) {
        const job = String(lock.holder.job ?? "");
        const what = / before run [0-9a-f]{12}$/.test(job) && !job.includes("recording") ? "difficulty" : job.replace(/^supervisor: /, "");
        throw new Refusal(409, `server ${n}'s lock is held by this supervisor's ${what} step, which could not give it back (another program held the file open): it is tried again in the background; clear it on Running`);
      }
      if (lock.holder.hostname === BOX_HOSTNAME && !this.mayBeOn(n, containers)) {
        // ctl7: a run of the box that was killed left it, and the start clears it itself (before: refused, with the button on Running named).
        const why = await this.clearLeft(n, lock.holder, holder, self);
        if (why !== null) throw new Refusal(409, why);
        return null;
      }
      if (besideAgent && d) {
        // A second player of a name already in the game ends the first one's connection: a name of its own.
        const playing = [...agentNamesOfJob(lock.holder.job), ...all.flatMap((c) => (c.made ? c.made.request.bots : botsOfCommand(c.cmd)))];
        const twice = d.bots.filter((b) => playing.some((p) => p.toLowerCase() === b.toLowerCase()));
        if (twice.length > 0) throw new Refusal(409, `${twice.join(", ")} ${twice.length === 1 ? "plays" : "play"} on server ${n} already (${holder}): an agent beside it needs a name of its own`);
        return lock.holder;
      }
      throw new Refusal(409, `server ${n} is in use by ${holder}: one run per server`);
    }
    return null;
  }

  async start(raw: unknown, by: string): Promise<RunAccepted> {
    if (this.closing) throw new Refusal(503, "the supervisor is ending: no start is taken");
    const d = this.check(raw);
    if (!BROWSER.test(by)) throw new Refusal(400, "who asks is a paired browser");
    this.refuseChangedCode(d);
    if (!this.envFileExists()) throw new Refusal(409, `${this.o.checkout} has no .env: copy .env.example to .env and fill it in (the box reads it as the agent on the PC does)`);
    // ctl6: what stands in the way of the build services is said before the start is taken, where the form shows it.
    if (needsBuildServices(d)) {
      const why = (await this.o.buildServices?.problem()) ?? null;
      if (why) throw new Refusal(409, `Build tools are ${d.build}, so this launch starts the build services, and they cannot be made ready: ${why} (or launch with Build tools off)`);
    }
    // A start that waits for the CPU gate first takes its turn after the gate.
    if (!(d.kind !== "agent" && d.gate) && this.startingCount() >= MAX_STARTING) throw new Refusal(429, `${MAX_STARTING} runs are starting already: wait until one is up`);
    // fw3: an eval in a world of its own names no pool server: none of a pool server's rules is asked.
    const own = ownWorld(d);
    if (!own && [...this.pending.values()].some((p) => p.state === "starting" && p.request.server === d.server)) throw new Refusal(409, `a run is starting on server ${d.server} already: one run per server`);
    if (!own) this.refuseObserved(d);
    const id = this.o.newId?.() ?? crypto.randomBytes(6).toString("hex");
    if (!OWN_ID.test(id)) throw new Error("a run's id is 12 hex digits");
    const made = makeRun(d, this.context().maxPlayers, this.catalog(), this.context().worldApiPort);
    const at = this.now().toISOString();
    const gated = d.kind !== "agent" && d.gate;
    // Taken before the first wait: a second start for the server, or a third start, is refused from here on.
    const pending: PendingStart = {
      id,
      by,
      at,
      request: d,
      command: made.command,
      state: "starting",
      message: null,
      cancelled: false,
      abort: new AbortController(),
      counted: !gated,
      phase: gated ? "gate" : d.buildImage ? "build" : "container",
      phaseLine: gated ? `waiting for the CPU gate (at most ${d.gateMinutes} minutes)` : d.buildImage ? "building the image" : "starting the container"
    };
    this.pending.set(id, pending);
    // ag1: the agent's job this run sits beside (its command gets --beside), else null; looked at again before the container.
    let beside: LockHolder | null = null;
    try {
      const box = await this.boxUp();
      if (!box.up) throw new Refusal(409, box.problem ?? "the box is not up");
      if (own) {
        const problem = await this.ownServers().boxProblem();
        if (problem) throw new Refusal(409, problem);
      } else beside = await this.refuseServer(d.server, await this.containers(), id, d);
      // ag1: a recording's start takes the server's lock, which the agent it sits beside holds.
      if (beside && d.record) throw new Refusal(409, `server ${d.server} is held by ${this.clean(describeHolder(beside)).slice(0, 300)}: an agent beside it starts without "Record this run" (a recording's start takes the server's lock)`);
      // Stage 6: the option exists only for a server with the mod.
      if (d.record && !(await this.replayOn(d.server))) throw new Refusal(409, `server ${d.server} runs without ServerReplay, so this run cannot be recorded: configure it as Fabric with ServerReplay and restart it, or start the run without "Record this run"`);
      if (d.record) {
        const dataDir = (await this.serverLook(d.server))?.dataDir;
        const free = dataDir ? (this.o.freeBytes ?? freeBytesAt)(dataDir) : null;
        if (free !== null && free < MIN_FREE_BYTES) throw new Refusal(409, `the disk of server ${d.server}'s world has ${(free / 1024 ** 3).toFixed(1)} GiB free, under ${MIN_FREE_BYTES / 1024 ** 3} GiB: a recording grows until it is stopped, so this run is not recorded (start it without "Record this run")`);
      }
    } catch (error) {
      this.pending.delete(id);
      throw error;
    }
    const labels: Array<[string, string]> = [
      [LABEL.mine, this.o.supervisorId],
      [LABEL.id, id],
      [LABEL.by, by],
      [LABEL.at, at],
      [LABEL.server, String(d.server)],
      [LABEL.bots, botsOf(d, this.catalog()).join(",")],
      [LABEL.request, JSON.stringify(d)]
    ];
    // ctl6: made's variables, but for the world API's port when another run's bot holds it (below, before the container).
    let runEnv = made.env;
    const argsWith = (moreLabels: ReadonlyArray<[string, string]>, moreEnv: readonly string[], moreArgs: readonly string[] = []): string[] =>
      detachedRunArgs({ composeFile: this.o.composeFile, name: runName(id), labels: [...labels, ...moreLabels], env: [...runEnv.map((e) => `${e.name}=${e.value}`), ...moreEnv], build: false, command: [...ENTRIES[d.kind], ...made.args, ...moreArgs] });
    const cancelled = (): void => {
      if (pending.cancelled) throw new Refusal(409, "cancelled before its container was made");
    };
    const phase = (p: PendingStart["phase"], line: string): void => {
      pending.phase = p;
      pending.phaseLine = line;
    };
    /** A step after the 202, its outcome an activity line: the gate, the build, the difficulty, the container (ctl3's review, point 3). */
    const step = async <T>(action: "run-gate" | "run-build" | "run-services" | "run-difficulty" | "run-recording" | "run-server" | "run-container", work: () => Promise<T>): Promise<T> => {
      const base = { by, action, run: id, server: own ? null : d.server, kind: d.kind } as const;
      try {
        const done = await work();
        this.note({ ...base, outcome: "ok", status: 200 });
        return done;
      } catch (error) {
        const status = error instanceof Refusal ? error.status : 500;
        this.note({ ...base, outcome: pending.cancelled ? "cancelled" : status >= 500 ? "failed" : "refused", status });
        throw error;
      }
    };
    this.track(
      (async () => {
        try {
          const env = this.o.composeEnv();
          cancelled();
          if (gated) {
            await step("run-gate", async () => {
              // The gate, then a place among the starts at once, both within the gate's longest wait. A place waited for
              // longer than placeWaitMs makes the gate's answer old: the gate is looked at again (ctl3's review, point 8).
              // One reading of the clock for the deadline and the first wait (ctl4's review, point 12: read twice, 1 ms went missing).
              const gateFrom = Date.now();
              const deadline = gateFrom + d.gateMinutes * 60_000;
              const placeWait = this.o.placeWaitMs ?? PLACE_WAIT_MS;
              for (let first = true; ; first = false) {
                const outcome = await (this.o.gate ?? waitForGate)({
                  maxMs: first ? deadline - gateFrom : Math.max(0, deadline - Date.now()),
                  signal: pending.abort.signal,
                  onCheck: (c) => phase("gate", `waiting for the CPU gate: ${c.inRow} of 3 checks in a row passed (idle ${c.idle.toFixed(0)} %, probe ${c.probe.toFixed(1)}), ${Math.round(c.waitedMs / 60_000)} of at most ${d.gateMinutes} minutes`)
                });
                if (!outcome.open) throw new Refusal(409, outcome.why === "cancelled" ? "cancelled while it waited for the CPU gate" : `the CPU gate did not open within ${d.gateMinutes} minutes: nothing was started`);
                const placeUntil = Math.min(deadline, Date.now() + placeWait);
                while (this.startingCount() >= MAX_STARTING && Date.now() < placeUntil) {
                  phase("gate", `the CPU gate opened; waiting until fewer than ${MAX_STARTING} runs are starting (the gate is looked at again after ${Math.max(1, Math.round(placeWait / 60_000))} minutes)`);
                  await abortableSleep(this.o.placePollMs ?? 1000, pending.abort.signal).catch(() => undefined);
                  cancelled();
                }
                if (this.startingCount() < MAX_STARTING) {
                  // Taken in the same tick as the count was read: no two starts take the last place.
                  pending.counted = true;
                  return;
                }
                if (Date.now() >= deadline) throw new Refusal(409, `no place among the starts at once within the gate's ${d.gateMinutes} minutes: nothing was started`);
              }
            });
          }
          cancelled();
          this.refuseChangedCode(d);
          if (d.buildImage) {
            phase("build", "building the image");
            await step("run-build", () => this.o.docker(buildImageArgs(this.o.composeFile), { env, timeoutMs: START_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }));
          }
          cancelled();
          // ctl6: the build services before the container, as npm run up has them up before its agent: a box that passes
          // their ports on, then /v1 and the planner, each started unless it answers and waited for.
          if (needsBuildServices(d)) {
            phase("services", "looking at the build services (/v1 and the planner)");
            await step("run-services", async () => {
              await this.refuseBoxWithoutBuildPorts(made.env);
              await this.o.buildServices?.ensure(by, { say: (line) => phase("services", line), signal: pending.abort.signal, models: serviceModelsOf(d) });
            });
            cancelled();
          }
          // Looked at again right before the container starts: the box, the server and its lock may have changed meanwhile.
          const again = await this.boxUp();
          if (!again.up) throw new Refusal(409, again.problem ?? "the box is not up");
          if (own) {
            // fw3: the run's server, then its container. A start that fails or is cancelled past the server takes it down again.
            const problem = await this.ownServers().boxProblem();
            if (problem) throw new Refusal(409, problem);
            const whole = scenarioOf(d, this.catalog())?.wholeRun === true;
            const seed = whole ? (this.o.newSeed ?? randomSeed)() : null;
            phase("server", `making the run's server: ${seed ? `a world of the random seed ${seed}` : "a new world of the tests' seed"} (a minute or two)`);
            const held = await step("run-server", () => this.claimOwn(id, d, by, seed));
            try {
              cancelled();
              await step("run-container", async () => {
                this.refuseChangedCode(d);
                phase("container", "starting the container");
                const t = String(held.claimed.server.t);
                const moreLabels: Array<[string, string]> = [[TEST_SLOT_LABEL, t], ...(seed ? [[LABEL.seed, seed] as [string, string]] : [])];
                await this.o.docker(argsWith(moreLabels, [`${GIVEN_SERVER_ENV}=${t}`, ...(seed ? [`${GIVEN_SEED_ENV}=${seed}`] : [])]), { env, timeoutMs: START_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 });
              });
            } catch (error) {
              await this.releaseOwn(id);
              throw error;
            }
            this.pending.delete(id);
            this.watchOwn();
            await this.pruneEnded();
            return;
          }
          beside = await this.refuseServer(d.server, await this.containers(), id, d);
          cancelled();
          const locked = (d.kind !== "agent" && !!d.difficulty) || d.record;
          // ctl4's review, point 6: the step under the lock and the last look in the server's queue of the
          // supervisor's own uses of its lock, so that no status or stop of the supervisor comes between them.
          await this.keeper.serial(d.server, async () => {
            if (d.record) {
              // Stage 6: the difficulty (when set) and the recording's start in one step under the lock.
              phase("difficulty", `${d.kind !== "agent" && d.difficulty ? `setting server ${d.server}'s difficulty to ${d.difficulty} and ` : ""}starting its recording under its lock`);
              await step("run-recording", () => this.prepareUnderLock(d, id, by));
              cancelled();
            } else if (d.kind !== "agent" && d.difficulty) {
              phase("difficulty", `setting server ${d.server}'s difficulty to ${d.difficulty} under its lock`);
              await step("run-difficulty", () => this.setDifficulty(d.server, d.difficulty as Difficulty, `supervisor: difficulty ${d.difficulty} before run ${id}`));
              cancelled();
            }
            await step("run-container", async () => {
              // The last look before the container, after the step's lock was given back, as for every start.
              if (locked) beside = await this.refuseServer(d.server, await this.containers(), id, d);
              cancelled();
              this.refuseChangedCode(d);
              // ctl6: the box has one port for the planner's one world API. A run whose bot holds it keeps it; this one is
              // then given none (a second listener there could not start). eyes1: nothing of this run's building waits for
              // that port any more: the ground of the settlement it asks for is read through its own bots, which fetch the
              // planner's questions (src/build/worldEyes.ts). The port serves what has no channel: a settlement made on
              // the planner's page, and one of before the round.
              const worldHolder = needsBuildServices(d) ? ((await this.containers()).find((c) => c.running && c.worldApiPort !== null) ?? null) : null;
              if (worldHolder) runEnv = made.env.map((e) => (e.name === WORLD_API_VARIABLE ? { ...e, value: "" } : e));
              phase("container", `${beside ? `starting the container: an agent beside ${this.clean(describeHolder(beside)).slice(0, 200)}` : "starting the container"}${worldHolder ? `; the planner's own world API (for settlements made on its page) stays with the bot of ${worldHolder.name}; this agent's settlements are read through its own bots` : ""}`);
              if (beside) pending.command = commandLines([...made.args, "--beside"], made.env, "agent").command;
              await this.o.docker(argsWith([], [], beside ? ["--beside"] : []), { env, timeoutMs: START_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 });
            });
          });
          this.pending.delete(id);
          await this.pruneEnded();
        } catch (error) {
          pending.state = "failed";
          pending.message = errorLine(error instanceof Error ? error.message : String(error), this.secrets(), { lines: 4, max: 600 });
          this.dropOldFailures();
          // A recording started (or maybe started) for a run that then did not start is stopped at once.
          if (this.keeper.has(d.server, `run-${id}`)) {
            this.keeper.due(d.server, `run-${id}`);
            await this.keeper.tick();
          }
        }
      })()
    );
    const who = d.kind !== "agent" ? `${d.kind} ${d.kind === "arena" ? d.arena : d.scenario} with ${d.evalAgent}` : d.bots.length > 1 ? `the team ${d.bots.join(", ")}` : d.bots[0];
    const first = gated ? "; it waits for the CPU gate first" : d.buildImage ? "; the image is built from the checkout first" : "";
    return { id, action: "start", message: `run ${id} is starting: ${who} ${own ? "in a new world, on a server made for it" : `on server ${d.server}`}${first}` };
  }

  // ---- fw3: runs in a world of their own (ownWorlds.ts) ---------------------------------------

  private ownServers(): OwnServers {
    return this.o.ownServers ?? (this.ownServersMade ??= systemOwnServers(this.o.docker));
  }

  /** Where the box's runs write their traces on this PC (compose.agent.yaml mounts it). */
  private runsRoot(): string {
    return path.join(this.o.checkout, "runs");
  }

  private worldNote(id: string, d: RunDescription, seed: string, ended: string, trace: string | null = null): Record<string, unknown> {
    return { scenario: d.scenario, agent: d.evalAgent, run: 1, seed, ended, trace, supervisorRun: id, container: runName(id) };
  }

  /** The server of a run in a world of its own: made now, held until the run's container has ended. */
  private async claimOwn(id: string, d: RunDescription, by: string, seed: string | null): Promise<OwnRun> {
    let claimed: ClaimedServer;
    try {
      claimed = await this.ownServers().claim({
        job: SUPERVISOR_RUN_JOB(id),
        // A whole run's world is a random seed's; a short scenario is a test, on the tests' seed (21h keeps it so).
        seed: seed ?? TEST_SEED,
        difficulty: d.difficulty || "easy",
        // If nobody of this supervisor is there when the server is cleared away, the world still stays.
        ...(seed ? { ifGone: { keepWorldAt: worldWithoutTrace(this.runsRoot(), seed), note: this.worldNote(id, d, seed, "not known: the supervisor was gone when the run's server was cleared away (the trace that names this seed has the run)") } } : {})
      });
    } catch (error) {
      if (error instanceof NoTestServerError) throw new Refusal(409, `no server could be made for the run: ${error.message}`);
      throw error;
    }
    const run: OwnRun = { claimed, seed, since: Date.now(), by, request: d, releasing: false };
    this.own.set(id, run);
    return run;
  }

  /** Removes the server of a run in a world of its own; a whole run's world is kept beside its trace. Never throws. */
  private async releaseOwn(id: string, c?: RunContainer): Promise<void> {
    const run = this.own.get(id);
    if (!run || run.releasing) return;
    run.releasing = true;
    const base = { by: run.by ?? "this PC", action: "run-server-end", run: id, server: null, kind: run.request.kind } as const;
    try {
      const at = run.seed ? worldPlace(this.runsRoot(), run.seed, run.since) : undefined;
      const { world } = await run.claimed.release(at ? { keepWorldAt: at } : {});
      if (world && run.seed) {
        const trace = world.replace(/\.world$/, ".jsonl");
        keepNoted(world, this.worldNote(id, run.request, run.seed, c ? `exit ${c.exitCode ?? "?"}` : "the run's container did not start", fs.existsSync(trace) ? trace : null));
      }
      this.note({ ...base, outcome: "ok", status: 200 });
    } catch (error) {
      this.o.warn?.(`the server of run ${id} (test server ${run.claimed.server.t}) could not be removed: ${errorLine(error instanceof Error ? error.message : String(error), this.secrets(), { lines: 1, max: 300 })}; npm run test:servers -- clear removes it`);
      this.note({ ...base, outcome: "failed", status: 500 });
    } finally {
      this.own.delete(id);
      if (this.own.size === 0 && this.ownTimer) {
        clearInterval(this.ownTimer);
        this.ownTimer = null;
      }
    }
  }

  /**
   * The runs in a world of their own whose container has ended (or is gone): their servers go. The list is
   * read here, after the starts under way were set aside: a start's container is in it once its start is over.
   */
  private async checkOwn(): Promise<void> {
    const due = [...this.own.entries()].filter(([id, run]) => !run.releasing && this.pending.get(id)?.state !== "starting").map(([id]) => id);
    if (due.length === 0) return;
    const containers = await this.containers();
    for (const id of due) {
      const c = containers.find((x) => x.ours && x.made?.id === id);
      if (c?.running) continue;
      await this.releaseOwn(id, c);
    }
  }

  private watchOwn(): void {
    if (this.ownTimer || this.closing || this.own.size === 0) return;
    this.ownTimer = setInterval(() => this.track(this.checkOwn()), this.o.ownServerCheckMs ?? 10_000);
    this.ownTimer.unref?.();
  }

  /**
   * The supervisor started again: the servers of its runs in a world of their own are its again. A run
   * that still plays: its slot, whatever lock the supervisor before left. A whole run that ended meanwhile:
   * its slot only if the server there still has the run's seed, and then it is removed at once, the world
   * kept. (A run of the tests' seed that ended meanwhile: its server is the next claim's to clear.)
   */
  async resumeOwn(): Promise<void> {
    let containers: RunContainer[];
    try {
      containers = await this.containers();
    } catch {
      return;
    }
    for (const c of containers) {
      if (!c.ours || !c.made || !ownWorld(c.made.request) || this.own.has(c.made.id) || c.status === "created") continue;
      const t = Number(c.labels[TEST_SLOT_LABEL]);
      if (!isTestSlot(t)) continue;
      const seed = SEED.test(c.labels[LABEL.seed] ?? "") ? c.labels[LABEL.seed] : null;
      if (!c.running && seed === null) continue;
      try {
        const claimed = await this.ownServers().adopt({ t, job: SUPERVISOR_RUN_JOB(c.made.id), seed: seed ?? TEST_SEED, onlyWithSeed: !c.running });
        if (claimed) this.own.set(c.made.id, { claimed, seed, since: Date.parse(c.createdAt ?? "") || Date.now(), by: c.made.by, request: c.made.request, releasing: false });
      } catch (error) {
        this.o.warn?.(`the server of run ${c.made.id} could not be taken over: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
      }
    }
    await this.checkOwn();
    this.watchOwn();
  }

  /** The difficulty's step: the given one, else difficulty.ts's with the password of the checkout's .env read now. */
  private setDifficulty(n: number, difficulty: Difficulty, job: string): Promise<string> {
    if (this.o.setDifficulty) return this.o.setDifficulty(n, difficulty, job);
    const password = this.rconPassword();
    return setDifficultyUnderLock(n, difficulty, job, { password, clean: (t) => this.clean(t) });
  }

  /** Cancels a start under way: no container is made from here on (a wait at the gate ends at once; a build under way runs to its end). */
  cancel(id: string): RunAccepted {
    const p = RUN_ID.test(id) ? this.pending.get(id) : undefined;
    if (!p || p.state !== "starting") throw new Refusal(409, "no start of this run is under way to cancel");
    if (p.cancelled) throw new Refusal(409, `run ${id} is cancelled already`);
    p.cancelled = true;
    p.abort.abort();
    return { id, action: "cancel", message: `run ${id} is cancelled: no container is made for it${p.phase === "build" ? " (the build under way runs to its end)" : ""}` };
  }

  private dropOldFailures(): void {
    const failed = [...this.pending.values()].filter((p) => p.state === "failed").sort((a, b) => a.at.localeCompare(b.at));
    for (const p of failed.slice(0, Math.max(0, failed.length - MAX_FAILED))) this.pending.delete(p.id);
  }

  /** The newest ended runs of the supervisor's own are kept; older ones, and one made but never started, go. Another's are never touched here. */
  private async pruneEnded(): Promise<void> {
    const keep = this.o.keepEnded ?? KEEP_ENDED;
    const mine = (await this.containers()).filter((c) => c.ours && !c.running && !(c.made && this.pending.get(c.made.id)?.state === "starting"));
    const never = mine.filter((c) => c.status === "created");
    const ended = mine.filter((c) => c.status !== "created").sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""));
    for (const c of [...never, ...ended.slice(keep)]) {
      try {
        await this.o.docker(["rm", c.fullId], { timeoutMs: 30000 });
      } catch {
        // Tried again at the next start.
      }
    }
  }

  /** Work after an answer: it never rejects (ctl4's review, point 2: a rejection there ended the supervisor). */
  private track(work: Promise<void>): void {
    const safe = work.catch((error: unknown) => {
      this.o.warn?.(`a step after an answer failed: ${errorLine(error instanceof Error ? error.message : String(error), this.secrets(), { lines: 1, max: 300 })}`);
    });
    this.work.add(safe);
    void safe.finally(() => this.work.delete(safe));
  }

  /** Waits for the starts and stops under way (tests). */
  async idle(): Promise<void> {
    while (this.work.size > 0) await Promise.all([...this.work]);
  }

  /** The supervisor's end: the starts under way are cancelled (none makes a container afterwards), then waited for. */
  async close(): Promise<void> {
    this.closing = true;
    // fw3: the runs in a world of their own go on without the supervisor; their servers stay theirs (resumeOwn).
    if (this.ownTimer) clearInterval(this.ownTimer);
    this.ownTimer = null;
    await this.keeper.close();
    for (const p of this.pending.values()) {
      if (p.state !== "starting") continue;
      p.cancelled = true;
      p.abort.abort();
    }
    await this.idle();
  }

  // ---- log, stop, remove, a lock left behind ---------------------------------------------------

  async logs(id: string, lines: number): Promise<RunLogsView> {
    if (!Number.isInteger(lines) || lines < 1 || lines > MAX_RUN_LOG_LINES) throw new Refusal(422, `lines must be a whole number from 1 to ${MAX_RUN_LOG_LINES}`);
    const c = await this.find(id);
    if (!c) {
      const p = this.pending.get(id);
      if (p) return { id, container: "", lines: p.state === "failed" ? [this.clean(`it never started: ${p.message ?? "an error"}`)] : ["starting: the image is built and the container made; its log follows"] };
      throw new Refusal(404, "no such run");
    }
    let stdout = "";
    let stderr = "";
    let cut = false;
    try {
      ({ stdout, stderr } = await this.o.docker(["logs", "--timestamps", "--tail", String(lines), c.fullId], { timeoutMs: 20000, maxBuffer: MAX_LOG_BUFFER }));
    } catch (error) {
      // Lines too long for the buffer: what came is shown, and that it was cut (ctl2's review: a 500 before).
      const e = error as { code?: unknown; stdout?: unknown; stderr?: unknown };
      if (e.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") throw error;
      stdout = typeof e.stdout === "string" ? e.stdout : "";
      stderr = typeof e.stderr === "string" ? e.stderr : "";
      cut = true;
    }
    // The two streams come apart: put back in the order they were written, by Docker's time.
    const stamped = [...stdout.split(/\r?\n/), ...stderr.split(/\r?\n/)]
      .filter((line) => line.length > 0)
      .map((line, i) => {
        const space = line.indexOf(" ");
        const stamp = space > 0 ? line.slice(0, space) : "";
        return { key: sortableTime(stamp), i, line: space > 0 ? line.slice(space + 1) : line };
      })
      .sort((a, b) => a.key.localeCompare(b.key) || a.i - b.i);
    const kept = stamped.slice(-lines).map(({ line }) => {
      const clean = this.clean(line);
      return clean.length > MAX_LOG_LINE ? `${clean.slice(0, MAX_LOG_LINE)} …` : clean;
    });
    if (cut) kept.push(`(the log's lines came to more than ${MAX_LOG_BUFFER / 1024 / 1024} MiB: cut there; ask for fewer lines)`);
    return { id, container: c.name, lines: kept };
  }

  private done(id: string, action: RunAction, ok: boolean, message: string): void {
    this.last.set(id, { action, ok, message: errorLine(message, this.secrets(), { lines: 3, max: 400 }), at: this.now().toISOString() });
  }

  /** Stops a run as Ctrl-C does (the container's stop signal, SIGINT): the agent ends its task and frees its lock. */
  async stop(id: string, force: boolean): Promise<RunAccepted> {
    const c = await this.find(id);
    if (!c) throw new Refusal(404, this.pending.get(id)?.state === "starting" ? "this run has no container yet: cancel its start instead" : "no such run");
    if (!c.running) throw new Refusal(409, c.status === "created" ? `run ${id} never started: remove it` : `run ${id} has ended`);
    if (!c.ours && !force) throw new Refusal(409, `run ${id} was not started by this supervisor (${this.viewOf(c).what}): force stops it anyway`);
    if (this.stopping.has(c.fullId)) throw new Refusal(409, `run ${id} is stopping already`);
    this.stopping.set(c.fullId, this.now().toISOString());
    this.track(
      this.o
        .docker(["stop", c.fullId], { timeoutMs: STOP_TIMEOUT_MS })
        .then(
          () => this.done(id, "stop", true, `run ${id} stopped`),
          (error: unknown) => this.done(id, "stop", false, error instanceof Error ? error.message : String(error))
        )
        .finally(() => this.stopping.delete(c.fullId))
    );
    return { id, action: "stop", message: `run ${id} is stopping as by Ctrl-C: the agent ends its task and frees its server (up to 30 s)` };
  }

  /** Removes an ended run (its container, its log with it), one made but never started, or a start that failed. */
  async remove(id: string, force: boolean): Promise<RunAccepted> {
    const p = this.pending.get(id);
    if (p && p.state === "failed" && RUN_ID.test(id)) {
      this.pending.delete(id);
      return { id, action: "remove", message: `run ${id} removed from the list` };
    }
    if (p && p.state === "starting") throw new Refusal(409, "this run is starting: cancel its start instead");
    const c = await this.find(id);
    if (!c) throw new Refusal(404, "no such run");
    if (c.running || this.stopping.has(c.fullId)) throw new Refusal(409, `run ${id} has not ended: stop it first`);
    if (!c.ours && !force) throw new Refusal(409, `run ${id} was not started by this supervisor: force removes it anyway`);
    await this.o.docker(["rm", c.fullId], { timeoutMs: 30000 });
    this.last.delete(id);
    return { id, action: "remove", message: `run ${id} removed, its log with it` };
  }

  /**
   * Clears server n's lock when, at this moment, a process of the box holds it and no run container of
   * the box is, or may be, on n, and no start for n is under way; only that file, only if it still holds
   * the same holder (the lock's token).
   */
  async clearBoxLock(n: number): Promise<RunAccepted> {
    if (!isPoolNumber(n)) throw new Refusal(404, `a pool server is numbered 1 to ${MAX_SERVERS}`);
    const holder = this.boxLockOf(n, await this.containers());
    if (!holder) throw new Refusal(409, `server ${n}'s lock is not one a process of the box left behind (it is free, held from the PC, or a run of the box may use the server): nothing was changed`);
    const cleared = this.o.clearLock ? this.o.clearLock(n, holder) : removeLockIfSame(n, holder);
    if (!cleared) throw new Refusal(409, `server ${n}'s lock changed meanwhile: nothing was changed`);
    return { id: `server-${n}`, action: "clear-lock", message: `server ${n}'s lock, left by a process of the box, is cleared` };
  }
}
