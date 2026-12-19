// The programs of this checkout that the supervisor starts on the PC (stage 7 of
// docs/plans/dashboard-control.md): the server tests (Checks), the build pipeline's services (Services),
// pipeline:setup, and the run statistics' backfill (Maintenance). This module is the only place in the
// supervisor where a program other than `docker` is started.
//
// - PROGRAMS is the closed list: each entry's file and arguments are written here, its arguments' values
//   come only from closed sets (checkArgs: a pool server's number, a list of them, a mode of two or three
//   words, a boolean). No command line, path, file name or variable of a request reaches a program.
// - Each is started through the guard (programGuard.cjs, a fixed node script of the repository, the only
//   thing spawned here): `node programGuard.cjs <file> <args...>`, an array, never a shell. The guard
//   starts the program the same way and ends its whole tree as soon as its stdin, a pipe from the
//   supervisor, closes: when the supervisor stops it, and when the supervisor ends however it ends (ctl5's
//   review, point 2). Directory: the checkout's (the pipeline's Python services its folder, as `npm
//   run up` starts them); environment: the supervisor's (the .env it loaded at its start); the Python
//   services get pipelineEnv's, which leaves the keys out but for the two model keys.
// - At most one of each at a time; the two checks one at a time between them; the planner and the admin
//   mode (both on port 8768) not together; pipeline:setup not while a Python service runs, this
//   supervisor's or another's (its ports answer: it installs into the venv they run from). A service whose
//   port answers already, by a program that is not this supervisor's (perhaps left from an earlier one), is
//   not started a second time.
// - The admin mode (an observer, and placement by RCON) is refused while its server's lock is held, or
//   while a run is starting on it or plays on it, and the supervisor holds the lock for it from before its
//   start to its end (job "supervisor: admin mode on server n"). The world API only reads (the owner,
//   2026-11-26): it runs beside an agent's run, takes no lock, and is refused only when the lock is held by
//   anything but an agent's run (`npm run agent ...`) or cannot be read, or when an eval or an arena run of
//   the page starts or plays there; while it observes a server, the page starts no eval or arena run there
//   (Runs' observerOn). It takes one of the server's player places. The checks take their locks themselves (testBody.ts,
//   testShards.ts): the supervisor only refuses a server that is not up, busy, reserved by a run, or whose
//   lock is held or unreadable, and takes no lock and sends nothing for them.
// - What runs is kept in memory with who started it and when. Its output is kept bounded (the last
//   MAX_LINES lines in memory, at most MAX_FILE_BYTES in SUPERVISOR_DIR/programs/<program>.log, written
//   anew at each start, closed once the program's streams have ended), each line with the secrets hidden
//   first, then colours, control characters and Unicode's direction controls taken out, then cut to
//   MAX_LINE characters. The supervisor's own lines start with "[supervisor]"; a program's line that starts
//   so is shown after "[program] ". The page shows a program's text only in a panel opened by a click; a
//   card shows counts made from it (CheckProgress), never its words.
// - A stop ends only a program this supervisor started (found by its program's id in a closed set, never
//   by a process id from a request): its pipe to the guard is closed, and the guard ends the tree (on
//   Windows `taskkill /pid <pid> /T /F` by its full path, read; elsewhere SIGTERM to the program's process
//   group, SIGKILL after 10 s). Should the program still run STOP_GRACE_MS later, the supervisor ends the
//   guard's tree itself (taskkill, read); a stop that failed is said and can be asked again. A lock the
//   tool itself took is the tool's to give back: a tree killed on Windows leaves its lock file (ctl5.md).
// - When the supervisor ends, it stops every program it started first, before anything that can wait,
//   and gives back the locks of those that ended. Every start and stop is a line of the activity
//   (http.ts), and the end of each program one more (program-ended) with its exit code.
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import dotenv from "dotenv";
import { worldApiPortOf } from "../container/box";
import { ServerBusyError, describeHolder, tryAcquire, type LockTarget } from "../server/lock";
import { MAX_SERVERS, POOL_NUMBER_PATTERN, isPoolNumber, poolServer } from "../server/pool";
import { redact } from "./config";
import type { ActivityInput } from "./activity";
import { releaseFully, type HeldLock } from "./difficulty";
import { PROGRAM_IDS } from "./programIds";
import { Refusal } from "./supervisor";
import type { CheckProgress, ProgramAccepted, ProgramArgs, ServiceModel, ProgramGroup, ProgramId, ProgramOutputView, ProgramRunView, ProgramView, ProgramsView } from "./types";

export { PROGRAM_IDS };
export const MAX_LINES = 2000;
export const MAX_LINE = 1000;
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
/** A line longer than this without a newline is cut and taken as a line. */
const MAX_CARRY = 64 * 1024;
/** After the pipe to the guard is closed: the guard's own grace (10 s off Windows) and a margin. */
export const STOP_GRACE_MS = 15_000;
/** After a program's exit, its streams are waited for this long (a child of its own may hold them). */
const CLOSE_AFTER_EXIT_MS = 5000;

/** The guard every program is started through (programGuard.cjs). */
export const GUARD = path.join(__dirname, "programGuard.cjs");
/** taskkill by its full path: found by name, the working directory would be looked in first. */
export const TASKKILL = path.join(process.env.SystemRoot || process.env.windir || "C:\\Windows", "System32", "taskkill.exe");

/** What spawn gives back, as far as this module uses it; a test gives its own. */
export interface ChildLike {
  pid?: number;
  stdin: NodeJS.WritableStream | null;
  stdout: NodeJS.ReadableStream | null;
  stderr: NodeJS.ReadableStream | null;
  once(event: "exit" | "close", listener: (code: number | null, signal: NodeJS.Signals | null) => void): unknown;
  once(event: "error", listener: (error: Error) => void): unknown;
}

/** Starts one program (through the guard): a file and its arguments as an array, never a shell. */
export type Starter = (file: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv }) => ChildLike;

/**
 * Ends a started program with its children. "stop": the pipe to the guard is closed (the guard ends the
 * tree); "kill": the guard's tree ended by the supervisor itself. Says whether that was done.
 */
export type TreeKiller = (child: ChildLike, how: "stop" | "kill") => { ok: boolean; detail: string };

export const systemStarter: Starter = (file, args, o) =>
  spawn(process.execPath, [GUARD, file, ...args], { cwd: o.cwd, env: o.env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: false });

export const systemKiller: TreeKiller = (child, how) => {
  if (how === "stop") {
    try {
      child.stdin?.end();
      return { ok: true, detail: "its pipe was closed" };
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }
  const pid = child.pid;
  if (pid === undefined) return { ok: false, detail: "it has no process id" };
  if (process.platform === "win32") {
    // Read, so that a failure is said; synchronous, so that the pid cannot be another's meanwhile.
    const out = spawnSync(TASKKILL, ["/pid", String(pid), "/T", "/F"], { windowsHide: true, encoding: "utf8", shell: false });
    return out.status === 0 ? { ok: true, detail: "taskkill ended its tree" } : { ok: false, detail: `taskkill answered ${out.status ?? out.error?.message ?? "nothing"}: ${(out.stderr || out.stdout || "").trim().slice(0, 200)}` };
  }
  try {
    process.kill(pid, "SIGTERM");
    return { ok: true, detail: "SIGTERM to its guard" };
  } catch (error) {
    return { ok: false, detail: (error as NodeJS.ErrnoException).code ?? "an error" };
  }
};

/** The places a program's command is made from: this checkout's, found at the supervisor's start. */
export interface LaunchContext {
  checkout: string;
  /** The node that runs the supervisor, and tsx's own CLI in the checkout (testBody.ts tsx()). */
  node: string;
  tsxCli: string;
  /** The pipeline's Python and its folder (src/build/pipelinePaths.ts). */
  python: string;
  inferenceDir: string;
  /** The supervisor's environment. */
  env: NodeJS.ProcessEnv;
  /** pipelineEnv(extra): the Python services' environment, as npm run up gives it. */
  pipelineEnv: (extra: Record<string, string>) => NodeJS.ProcessEnv;
  /** The dashboard whose budget the planner asks (the box's), or null. */
  budgetUrl: string | null;
  /** ctl6: the port the box publishes for an agent's world API, the one a run is told (RunContext.worldApiPort); absent: BOX_WORLD_API_PORT of `env`, else compose's default. */
  worldApiPort?: number;
}

export interface Launch {
  file: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
}

interface ProgramSpec {
  id: ProgramId;
  group: ProgramGroup;
  title: string;
  about: string;
  /** The command a person would run (without its arguments). */
  command: string;
  port: number | null;
  asks: boolean;
  /** The arguments it takes, each checked in checkArgs. */
  takes: ReadonlyArray<keyof ProgramArgs>;
  /** The servers that must be up and free for it. */
  servers: (a: ProgramArgs) => number[];
  /** It joins its server or speaks RCON there: the supervisor holds that server's lock for it. */
  holdsLock: boolean;
  /** It only reads (the world API): it may run beside an agent's run, never beside an eval's. */
  besideAgents?: boolean;
  progress: "body" | "shards" | null;
  /** Programs that must not run with it. */
  notWith: readonly ProgramId[];
  /** The command line it stands for. */
  shown: (a: ProgramArgs) => string;
  launch: (a: ProgramArgs, c: LaunchContext) => Launch;
}

const V1 = "http://127.0.0.1:8766";
export const PORTS = { inference: 8766, worldApi: 8767, planner: 8768 } as const;

/** A pool server's ports for a program, so nothing in the environment points it at another server (testShards.ts does the same). */
const serverEnv = (n: number): Record<string, string> => {
  const s = poolServer(n);
  return { MC_SERVER: String(n), MC_PORT: String(s.gamePort), RCON_PORT: String(s.rconPort) };
};

const tsxLaunch = (c: LaunchContext, script: string, args: string[], extra: Record<string, string> = {}): Launch => ({
  file: c.node,
  args: [c.tsxCli, script, ...args],
  cwd: c.checkout,
  env: { ...c.env, ...extra }
});

export const PROGRAMS: readonly ProgramSpec[] = [
  {
    id: "test-body",
    group: "check",
    title: "Server tests on one server",
    about: "Every src/**/*.itest.ts file, one after the other, on a test server the tool makes for itself (a new world of the tests' seed) and stops and deletes afterwards (fw1). The server chosen here is not touched: the tool no longer runs on a pool server.",
    command: "npm run test:body",
    port: null,
    asks: false,
    takes: ["server"],
    servers: (a) => [a.server as number],
    holdsLock: false,
    progress: "body",
    notWith: ["test-shards"],
    shown: () => "npm run test:body",
    launch: (a, c) => tsxLaunch(c, "src/server/testBody.ts", [], serverEnv(a.server as number))
  },
  {
    id: "test-shards",
    group: "check",
    title: "Server tests spread over servers",
    about: "The same files spread over test servers the tool makes for itself, as many as servers are chosen here (fw1: the chosen pool servers themselves are not touched); each takes the longest file left. The servers are stopped and deleted afterwards; logs go to runs/itest_<time>/.",
    command: "npm run test:shards",
    port: null,
    asks: false,
    takes: ["servers"],
    servers: (a) => [...(a.servers ?? [])],
    holdsLock: false,
    progress: "shards",
    notWith: ["test-body"],
    shown: (a) => `npm run test:shards -- --servers ${(a.servers ?? []).length}`,
    launch: (a, c) => tsxLaunch(c, "src/server/testShards.ts", ["--servers", String((a.servers ?? []).length)])
  },
  {
    id: "inference",
    group: "service",
    title: "/v1 service (build pipeline)",
    about: "the pipeline's model service with the real drafter, on 127.0.0.1:8766, from the pipeline's Python and pipeline/.env. It touches no Minecraft server.",
    command: "npm run up (its step 3)",
    port: PORTS.inference,
    asks: false,
    takes: ["model", "modelProvider"],
    servers: () => [],
    holdsLock: false,
    progress: null,
    notWith: ["pipeline-setup"],
    shown: (a) => `python -m building_inference.main (in pipeline/, as npm run up starts it)${modelShown(a, "design")}`,
    launch: (a, c) => ({ file: c.python, args: ["-m", "building_inference.main"], cwd: c.inferenceDir, env: c.pipelineEnv({ PYTHONUNBUFFERED: "1", ...serviceModelEnv("PIPELINE_DRAFT_", a) }) })
  },
  {
    id: "planner",
    group: "service",
    title: "Build planner (agents mode)",
    about: "The build pipeline's planner on 127.0.0.1:8768, placing nothing: it hands each result to agents as a work package. An agent's settlement is read through that agent's own bots, which fetch the planner's questions about the ground. What is made on the planner's own page is read through its one world API: started here, the observer below on 8767; started by a launch with Build tools, the bot of the first agent that builds. Its models go through /v1, and it asks the box's dashboard for the owner's budget. It touches no Minecraft server itself.",
    command: "npm run up -- --no-agent (its step 5)",
    port: PORTS.planner,
    asks: false,
    takes: ["world", "model", "modelProvider"],
    servers: () => [],
    holdsLock: false,
    progress: null,
    notWith: ["admin", "pipeline-setup"],
    shown: (a) => `the planner as npm run up starts it (PIPELINE_PLANNER_PLACEMENT=agents, port 8768), its world ${a.world === "agent" ? "the bot of the agent that builds" : "the World API's observer on 8767"}${modelShown(a, "layout")}`,
    launch: (a, c) => ({
      file: c.python,
      args: ["-c", "from settlement_planner.service.app import run; run()"],
      cwd: c.inferenceDir,
      env: c.pipelineEnv({
        PYTHONPATH: path.join(c.checkout, "pipeline", "src"),
        PYTHONUNBUFFERED: "1",
        PIPELINE_PLANNER_PORT: String(PORTS.planner),
        PIPELINE_PLANNER_DATA_DIR: path.join(c.inferenceDir, "data", "planner"),
        PIPELINE_PLANNER_PLACEMENT: "agents",
        // ctl6: a launch's planner reads the world where npm run up's does, at the port the box publishes for the agent's bot.
        PIPELINE_PLANNER_WORLD_API_URL: `http://127.0.0.1:${a.world === "agent" ? (c.worldApiPort ?? worldApiPortOf(c.env)) : PORTS.worldApi}`,
        PIPELINE_PLANNER_INFERENCE_URL: V1,
        ...serviceModelEnv("PIPELINE_PLANNER_LLM_", a),
        ...(c.budgetUrl ? { PIPELINE_PLANNER_OWNER_BUDGET_URL: c.budgetUrl } : {})
      })
    })
  },
  {
    id: "world-api",
    group: "service",
    title: "World API (observer)",
    about: "An observer bot (PlannerEye) joins the server chosen and serves what it has loaded on 127.0.0.1:8767 for the planner. It places nothing and sends no RCON. It runs beside an agent's run (the planner needs it where the agents build) and takes one of the server's 8 player places; while it runs, the page starts no eval or arena run on that server.",
    command: "npm run world-api",
    port: PORTS.worldApi,
    asks: false,
    takes: ["server"],
    servers: (a) => [a.server as number],
    holdsLock: false,
    besideAgents: true,
    progress: null,
    notWith: [],
    shown: (a) => `MC_SERVER=${a.server} npm run world-api`,
    launch: (a, c) => tsxLaunch(c, "src/build/worldApiCli.ts", [], { ...serverEnv(a.server as number), WORLD_API_PORT: String(PORTS.worldApi) })
  },
  {
    id: "admin",
    group: "service",
    title: "Admin mode (placement by command)",
    about: "The planner's admin mode on the server chosen: /v1 (unless it answers), an observer in spectator mode, RCON, and the planner on 8768 placing by setblock and fill while its window is open. Its window opens with the start (60 minutes unless chosen otherwise) and shuts by itself; for more, it is started again. It needs MC_VANILLA=build-assist. The supervisor holds the server's lock while it runs.",
    command: "npm run admin",
    port: PORTS.planner,
    asks: false,
    takes: ["server", "drafter", "arm"],
    servers: (a) => [a.server as number],
    holdsLock: true,
    progress: null,
    notWith: ["planner", "pipeline-setup"],
    shown: (a) => `npm run admin -- --server ${a.server} --drafter ${a.drafter ?? "real"} --arm ${a.arm ?? 3600}`,
    launch: (a, c) =>
      tsxLaunch(c, "src/build/adminRun.ts", ["--server", String(a.server), "--drafter", a.drafter ?? "real", "--arm", String(a.arm ?? 3600), "--planner-port", String(PORTS.planner)], serverEnv(a.server as number))
  },
  {
    id: "pipeline-setup",
    group: "setup",
    title: "Set up the build pipeline",
    about: "Once per checkout: a Python 3.12 or newer, pipeline/.venv with the project's requirements (pip, from the network), pipeline/.env from its example when there is none (no key in it), and unless skipped npm ci and npm run build in pipeline/ui. It starts nothing and touches no Minecraft server.",
    command: "npm run pipeline:setup",
    port: null,
    asks: true,
    takes: ["skipUi", "provider"],
    servers: () => [],
    holdsLock: false,
    progress: null,
    notWith: ["inference", "planner", "admin"],
    shown: (a) => `npm run pipeline:setup -- ${a.skipUi ? "--skip-ui " : ""}--provider ${a.provider ?? "openai"}`,
    launch: (a, c) => tsxLaunch(c, "src/build/pipelineSetup.ts", [...(a.skipUi ? ["--skip-ui"] : []), "--provider", a.provider ?? "openai"])
  },
  {
    id: "stats-backfill",
    group: "maintenance",
    title: "Backfill the run statistics",
    about: "Reads every trace under this checkout's runs/ and writes the runs the store has not got, or has otherwise; a run it has as it is stays untouched, so it can run again at any time.",
    command: "npm run stats -- backfill",
    port: null,
    asks: false,
    takes: [],
    servers: () => [],
    holdsLock: false,
    progress: null,
    notWith: [],
    shown: () => "npm run stats -- backfill",
    launch: (_a, c) => tsxLaunch(c, "src/stats/cli.ts", ["backfill"])
  }
];

const specOf = (id: ProgramId): ProgramSpec => PROGRAMS.find((p) => p.id === id) as ProgramSpec;

export function programId(raw: string): ProgramId | null {
  return (PROGRAM_IDS as readonly string[]).includes(raw) ? (raw as ProgramId) : null;
}

const serverNo = (v: unknown, what: string): number => {
  if (!isPoolNumber(v)) throw new Refusal(422, `${what} is a pool server's number, 1 to ${MAX_SERVERS}`);
  return v;
};

/** A program's arguments, each from its closed set; anything else (an unknown field, a value outside its set) is refused. */
export function checkArgs(id: ProgramId, raw: unknown): ProgramArgs {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Refusal(422, "the body must be an object");
  const spec = specOf(id);
  const body = raw as Record<string, unknown>;
  for (const key of Object.keys(body)) if (!(spec.takes as readonly string[]).includes(key)) throw new Refusal(422, `${spec.command} takes ${spec.takes.length > 0 ? `only ${spec.takes.join(", ")}` : "nothing"} from the page, not ${key.slice(0, 40)}`);
  const out: ProgramArgs = {};
  if (spec.takes.includes("server")) out.server = serverNo(body.server, "server");
  if (spec.takes.includes("servers")) {
    const list = body.servers;
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX_SERVERS) throw new Refusal(422, `servers is a list of 1 to ${MAX_SERVERS} pool servers`);
    const seen = new Set<number>();
    for (const v of list) seen.add(serverNo(v, "each of servers"));
    if (seen.size !== list.length) throw new Refusal(422, "servers names each server once");
    out.servers = [...seen].sort((a, b) => a - b);
  }
  if (spec.takes.includes("drafter")) {
    const v = body.drafter ?? "real";
    if (v !== "real" && v !== "hut") throw new Refusal(422, "drafter is real or hut");
    out.drafter = v;
  }
  if (spec.takes.includes("arm")) {
    // The owner (2026-11-26): starting the admin mode is the check; its window opens with it, the tool's own default.
    const v = body.arm ?? 3600;
    if (v !== 0 && v !== 600 && v !== 3600) throw new Refusal(422, "arm is 0, 600 or 3600 seconds");
    out.arm = v;
  }
  if (spec.takes.includes("skipUi")) {
    const v = body.skipUi ?? false;
    if (typeof v !== "boolean") throw new Refusal(422, "skipUi is true or false");
    out.skipUi = v;
  }
  if (spec.takes.includes("provider")) {
    const v = body.provider ?? "openai";
    if (v !== "openai" && v !== "anthropic") throw new Refusal(422, "provider is openai or anthropic");
    out.provider = v;
  }
  if (spec.takes.includes("world")) {
    const v = body.world ?? "observer";
    if (v !== "observer" && v !== "agent") throw new Refusal(422, "world is observer or agent");
    out.world = v;
  }
  // bmod1: a service's model, "" or absent for pipeline/.env's.
  if (spec.takes.includes("model") && body.model !== undefined && body.model !== "") {
    if (typeof body.model !== "string" || !SERVICE_MODEL.test(body.model)) throw new Refusal(422, "model is a model's name: letters, digits and . _ : / @ + -, at most 128");
    out.model = body.model;
  }
  if (spec.takes.includes("modelProvider") && body.modelProvider !== undefined && body.modelProvider !== "") {
    const v = body.modelProvider;
    if (v !== "openai" && v !== "anthropic") throw new Refusal(422, "modelProvider is openai or anthropic");
    out.modelProvider = v;
  }
  return out;
}

/** bmod1: a model's name, as the Launch form's model fields take one (runDescription.ts MODEL_PATTERN). */
const SERVICE_MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;

/**
 * bmod1: the variables that give a build service the model chosen on the page: PIPELINE_DRAFT_ for /v1 (design),
 * PIPELINE_PLANNER_LLM_ for the planner (layout). A variable of the process wins over pipeline/.env in both services
 * (pydantic-settings), so what is not chosen stays the file's.
 */
export function serviceModelEnv(prefix: "PIPELINE_DRAFT_" | "PIPELINE_PLANNER_LLM_", a: ProgramArgs): Record<string, string> {
  return { ...(a.model ? { [`${prefix}MODEL`]: a.model } : {}), ...(a.modelProvider ? { [`${prefix}PROVIDER`]: a.modelProvider } : {}) };
}

function modelShown(a: ProgramArgs, what: "design" | "layout"): string {
  if (!a.model && !a.modelProvider) return `, its ${what} model pipeline/.env's`;
  return `, its ${what} model ${[a.modelProvider, a.model].filter(Boolean).join(" ")}${a.model ? "" : " (the model pipeline/.env's)"}`;
}

/** bmod1: the models pipeline/.env names, read at each look (no key is read out of it). */
export function pipelineModels(file: string): ProgramsView["models"] {
  let vars: Record<string, string> = {};
  try {
    vars = dotenv.parse(fs.readFileSync(file, "utf8"));
  } catch {
    vars = {};
  }
  const v = (name: string): string => (vars[name] ?? "").trim();
  return {
    design: { provider: v("PIPELINE_DRAFT_PROVIDER"), model: v("PIPELINE_DRAFT_MODEL") },
    layout: { provider: v("PIPELINE_PLANNER_LLM_PROVIDER"), model: v("PIPELINE_PLANNER_LLM_MODEL") }
  };
}

/** A pool server as a program needs it. */
export interface ServerLook {
  n: number;
  up: boolean;
  /** A server action of the supervisor's runs on it (a start, a stop, a reset). */
  busy: boolean;
  /** A run of the box is starting on it (also one waiting at the CPU gate) or plays on it (ctl5's review, point 6). */
  reserved: boolean;
  /** Of those, an eval or an arena run (or another's of no known kind): the world API is refused only then. */
  evalReserved: boolean;
  /** Whose the lock is when held: an agent's run (`npm run agent ...`) or anything else. */
  holderKind: "agent" | "other" | null;
  lock: "free" | "held" | "unreadable";
  holder: string | null;
}

/** A lock the supervisor holds for a program; a test gives its own. */
export type HeldServerLock = HeldLock;

export interface ProgramsOptions {
  /** Where the output files go: SUPERVISOR_DIR/programs. */
  dir: string;
  /** Made at the supervisor's start: nothing on the way of a look or a line asks git or the disk for it. */
  context: () => LaunchContext;
  start?: Starter;
  kill?: TreeKiller;
  /** The pool's servers; `fresh` for a start (not the look of a moment ago). */
  servers: (fresh: boolean) => Promise<ServerLook[]>;
  /** Takes a server's lock for a program (src/server/lock.ts tryAcquire with lockTargetOf's file). */
  acquire: (n: number, job: string) => HeldServerLock | ServerBusyError;
  /** Gives a lock back for sure (difficulty.ts releaseFully). */
  release?: (lock: HeldServerLock) => Promise<boolean>;
  /** Whether something listens on 127.0.0.1:port now. */
  listens?: (port: number) => Promise<boolean>;
  /** The values to hide: cheap, made again only when the files they come from changed (cli.ts). */
  secrets: () => readonly string[];
  record?: (line: ActivityInput) => void;
  warn?: (line: string) => void;
  now?: () => Date;
  graceMs?: number;
  closeAfterExitMs?: number;
  /** ctl6: how long a build service started for a run is waited for until its port answers, and how often it is looked at. */
  serviceWaitMs?: number;
  servicePollMs?: number;
}

/** ctl6: what a look at the build services for a run came to: each answered already or was started for it. */
export interface BuildServicesUp {
  inference: "answers" | "started";
  planner: "answers" | "started";
}

/** As npm run up waits for /v1 and for the planner (src/up.ts waitUp). */
export const SERVICE_WAIT_MS = 120_000;

interface Output {
  lines: string[];
  dropped: number;
  carry: string;
  fd: number | null;
  bytes: number;
  full: boolean;
}

interface Started {
  id: string;
  program: ProgramId;
  args: ProgramArgs;
  command: string;
  by: string;
  at: string;
  child: ChildLike | null;
  pid: number | null;
  state: "running" | "stopping" | "ended";
  exit: number | null;
  signal: string | null;
  exited: boolean;
  endedAt: string | null;
  stopped: boolean;
  stopProblem: string | null;
  holds: number | null;
  lock: HeldServerLock | null;
  file: string;
  out: Output;
  progress: CheckProgress | null;
  /** test:body: the suites open at each indentation (the spec reporter closes a suite with its own line). */
  suites: string[];
  failed: string | null;
  ended: Promise<void>;
  settle: () => void;
  killTimer: ReturnType<typeof setTimeout> | null;
}

/** The job text a lock of the supervisor's says for a program (rconLock.ts SUPERVISOR_JOB names these). */
export const programJob = (id: ProgramId, n: number): string => (id === "admin" ? `supervisor: admin mode on server ${n}` : `supervisor: world API on server ${n}`);

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)/g;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f]/g;
/** Unicode's direction controls (U+061C, U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069), made from their code points. */
const DIRECTION = new RegExp(`[${[0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069].map((c) => String.fromCodePoint(c)).join("")}]`, "g");
const OWN = "[supervisor]";
/** testShards.ts's line for one file: "[server n] <file>: P passed, F failed[, C cancelled]..." or "... no result". */
const SHARD_FILE_LINE = new RegExp(`^\\[server ${POOL_NUMBER_PATTERN}\\] \\S+: (?:(\\d+) passed, (\\d+) failed(?:, (\\d+) cancelled)?|no result)`);

/** A line of a program's output as it is kept: the secrets hidden first, then colours and control characters out, then cut. */
export function keptLine(text: string, secrets: readonly string[]): string {
  const clean = redact(text, secrets).replace(ANSI, "").replace(CONTROL, "").replace(DIRECTION, "");
  return clean.length > MAX_LINE ? `${clean.slice(0, MAX_LINE)}…` : clean;
}

/** `suites[0]` while test:body runs its files one at a time (old1), and between a file's summary and the next file. */
const PER_FILE = "[a file]";
const BETWEEN = "[between files]";

/** What a check's line says, counted into its progress. `suites`: test:body's open suites. */
export function countLine(kind: "body" | "shards", line: string, p: CheckProgress, suites: string[] = []): void {
  if (kind === "body") {
    if (p.summary) return;
    // old1 (docs/phases/old1.md): test:body runs its files one at a time (src/server/testBody.ts: the test servers' difficulty
    // set before each), each after a line "[file i/n] <file>" and with a summary of its own, and ends with "<k> of <n> file(s)
    // run: ...". Its tests are counted from their own lines; a file's summary ends nothing but that file, and what follows it
    // until the next file (the failures listed again) is not counted.
    const file = /^\[file (\d+)\/\d+\] \S/.exec(line);
    if (file) {
      p.files = Number(file[1]) - 1;
      suites.splice(0, suites.length, PER_FILE);
      return;
    }
    const perFile = suites[0] === PER_FILE || suites[0] === BETWEEN;
    const end = perFile ? /^(\d+) of \d+ file\(s\) run\b/.exec(line) : null;
    if (end) {
      p.files = Number(end[1]);
      p.summary = true;
      return;
    }
    if (suites[0] === BETWEEN) return;
    // Node's spec reporter (what it writes into a pipe since Node 23; Node 26 here): "▶ suite" opens a
    // suite, "✔ name (t)" / "✖ name (t)" ends a test, or the suite opened at the same indentation; then
    // "ℹ pass N", "ℹ fail N", "ℹ cancelled N", "ℹ duration_ms t". TAP's "# pass N" is read too.
    const open = /^(\s*)▶ (.+)$/.exec(line);
    if (open) {
      suites.push(`${open[1].length}|${open[2].trim()}`);
      return;
    }
    const done = /^(\s*)([✔✖]) (.+?)(?: \([\d.]+m?s\))?$/.exec(line);
    if (done) {
      const key = `${done[1].length}|${done[3].trim()}`;
      if (suites.at(-1) === key) {
        suites.pop();
        return;
      }
      if (done[2] === "✔") p.passed += 1;
      else p.failed += 1;
      return;
    }
    const count = /^(?:ℹ|#) (pass|fail|cancelled) (\d+)\s*$/.exec(line);
    if (count && !perFile) {
      if (count[1] === "pass") p.passed = Number(count[2]);
      else if (count[1] === "fail") p.failed = Number(count[2]);
      else p.failed += Number(count[2]);
    }
    if (/^(?:ℹ|#) duration_ms \d/.test(line)) {
      if (perFile) suites.splice(0, suites.length, BETWEEN);
      else p.summary = true;
    }
    return;
  }
  // testShards.ts: "[server n] <file>: P passed, F failed[, C cancelled][, S skipped] in <time>", or "no
  // result (exit code x)"; "TIMEOUT" when killed. Cancelled ones count as failed, as its own summary does.
  const file = SHARD_FILE_LINE.exec(line);
  if (file) {
    p.files += 1;
    if (file[1] !== undefined) {
      p.passed += Number(file[1]);
      p.failed += Number(file[2]) + Number(file[3] ?? 0);
    }
    if (file[1] === undefined || /; TIMEOUT: /.test(line)) p.broken += 1;
  }
  const dir = /[\\/]runs[\\/](itest_[0-9A-Za-z_.:-]{1,40})\s*$/.exec(line);
  if (dir && /logs in /.test(line)) p.logDir = dir[1];
  const total = /^Tests \d+ \| passed (\d+) \| failed (\d+)/.exec(line);
  if (total) {
    p.passed = Number(total[1]);
    p.failed = Number(total[2]);
    p.summary = true;
  }
}

const newProgress = (): CheckProgress => ({ passed: 0, failed: 0, files: 0, broken: 0, logDir: null, summary: false });

/** Whether something listens on 127.0.0.1:port (a connection opened and closed at once; nothing is sent). */
export function portListens(port: number, timeoutMs = 800): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    const done = (yes: boolean): void => {
      socket.destroy();
      resolve(yes);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

/** What ensureBuildServices is given: lines for the run's start, its cancel, and the models chosen (bmod1). */
export interface BuildServicesOptions {
  say?: (line: string) => void;
  signal?: AbortSignal;
  models?: { design?: ServiceModel; layout?: ServiceModel };
}

export class Programs {
  private readonly runs = new Map<ProgramId, Started>();
  private closing = false;

  constructor(private readonly o: ProgramsOptions) {}

  private now(): Date {
    return this.o.now?.() ?? new Date();
  }

  private note(line: ActivityInput): void {
    try {
      this.o.record?.(line);
    } catch {
      // the activity says itself when it cannot write
    }
  }

  /** Where the lines of what happens after a start go (the activity). */
  recordTo(record: (line: ActivityInput) => void): void {
    this.o.record = record;
  }

  /** This supervisor's world API observes server n (Runs starts no eval or arena run there). */
  observes(n: number): boolean {
    const r = this.running("world-api");
    return !!r && r.args.server === n;
  }

  /** A server the supervisor holds the lock of for a program (Runs' ownUses: Running clears no such lock). */
  holds(n: number): boolean {
    return [...this.runs.values()].some((r) => r.holds === n && r.lock !== null);
  }

  private running(id: ProgramId): Started | null {
    const r = this.runs.get(id);
    return r && r.state !== "ended" ? r : null;
  }

  private async listens(port: number): Promise<boolean> {
    try {
      return await (this.o.listens ?? portListens)(port);
    } catch {
      return false;
    }
  }

  /** Why a program cannot start now, whatever its arguments; null when it can. */
  private async blocked(spec: ProgramSpec): Promise<string | null> {
    if (this.closing) return "the supervisor is ending";
    if (this.running(spec.id)) return `${spec.command} runs already (started from this page)`;
    for (const other of spec.notWith) {
      const r = this.running(other);
      if (r) return `${specOf(other).command} runs (started from this page): ${spec.id === "pipeline-setup" ? "it installs into the venv the Python services run from; stop them first" : other === "planner" || other === "admin" ? "both use port 8768" : "one check at a time"}`;
    }
    if (spec.port !== null && (await this.listens(spec.port))) return `something answers on 127.0.0.1:${spec.port} already, not started by this supervisor (perhaps left from an earlier one, or started elsewhere): stop it where it runs`;
    if (spec.id === "pipeline-setup") {
      // ctl5's review, point 12: a /v1 or a planner of npm run up runs from the venv pip would install into.
      for (const port of [PORTS.inference, PORTS.planner]) if (await this.listens(port)) return `something answers on 127.0.0.1:${port} (a Python service of the pipeline, perhaps of npm run up): pip would install into the venv it runs from; stop it first`;
    }
    return this.missing(spec);
  }

  /** What the program needs of the PC that is not there: the pipeline's Python, MC_VANILLA=build-assist for the admin mode. */
  private missing(spec: ProgramSpec): string | null {
    let ctx: LaunchContext;
    try {
      ctx = this.o.context();
    } catch {
      return null;
    }
    if ((spec.id === "inference" || spec.id === "planner" || spec.id === "admin") && !fs.existsSync(ctx.python)) return `no Python for the build pipeline at ${ctx.python}: run Set up the build pipeline (npm run pipeline:setup) first`;
    if (spec.id === "admin" && (ctx.env.MC_VANILLA ?? "").trim().toLowerCase() !== "build-assist") return "the admin mode places blocks by server command, which a vanilla player cannot: it needs MC_VANILLA=build-assist in the checkout's .env (and the supervisor started again)";
    return null;
  }

  /** Each server a program needs: up, no action of the supervisor's under way, no run on it or starting there, its lock free. */
  private async checkServers(spec: ProgramSpec, args: ProgramArgs): Promise<void> {
    const wanted = spec.servers(args);
    if (wanted.length === 0) return;
    const looks = await this.o.servers(true);
    for (const n of wanted) {
      const s = looks.find((x) => x.n === n);
      if (!s || !s.up) throw new Refusal(409, `server ${n} is not up: start it on Servers first`);
      if (s.busy) throw new Refusal(409, `server ${n} is busy with an action of the supervisor's: wait for it`);
      if (spec.besideAgents ? s.evalReserved : s.reserved) throw new Refusal(409, `${spec.besideAgents ? "an eval or an arena run" : "a run"} is starting on server ${n} or plays on it: ${spec.command} does not start there`);
      if (s.lock === "unreadable") throw new Refusal(409, `server ${n}'s lock file cannot be read: whether a job uses it is not known`);
      if (s.lock === "held" && !(spec.besideAgents && s.holderKind === "agent")) throw new Refusal(409, `server ${n} is in use by ${(s.holder ?? "a job").slice(0, 300)}: ${spec.command} does not start on it${spec.besideAgents ? " (it runs beside an agent's run only)" : ""}`);
    }
  }

  async view(): Promise<ProgramsView> {
    const programs: ProgramView[] = [];
    for (const spec of PROGRAMS) {
      const listens = spec.port !== null ? await this.listens(spec.port) : null;
      programs.push({
        observing: spec.id === "world-api" ? (this.running("world-api")?.args.server ?? null) : null,
        id: spec.id,
        group: spec.group,
        title: spec.title,
        about: spec.about,
        command: spec.command,
        port: spec.port !== null ? { port: spec.port, answers: listens === true } : null,
        run: this.runView(spec.id),
        blocked: await this.blocked(spec),
        asks: spec.asks
      });
    }
    let servers: ProgramsView["servers"] = [];
    try {
      servers = (await this.o.servers(false)).map((s) => ({ n: s.n, up: s.up && !s.busy && !s.reserved, lock: s.lock, holder: s.holder, observable: s.up && !s.busy && !s.evalReserved && (s.lock === "free" || (s.lock === "held" && s.holderKind === "agent")) }));
    } catch {
      servers = [];
    }
    return {
      programs,
      models: pipelineModels(path.join(this.o.context().inferenceDir, ".env")),
      up: {
        command: "npm run up",
        why: "npm run up starts, besides /v1 and the planner, a dashboard of its own on this PC (port 8770 or the next free one, beside the box's) and in agents mode an agent on this PC, outside the box; Launch starts agents in the box. Its pieces are here one by one instead: /v1, the planner, and the admin mode (npm run up -- --mode admin without its dashboard)."
      },
      servers,
      at: this.now().toISOString()
    };
  }

  runView(id: ProgramId): ProgramRunView | null {
    const r = this.runs.get(id);
    if (!r) return null;
    return {
      id: r.id,
      program: r.program,
      args: { ...r.args, ...(r.args.servers ? { servers: [...r.args.servers] } : {}) },
      command: r.command,
      by: r.by,
      at: r.at,
      pid: r.pid,
      state: r.state,
      exit: r.exit,
      signal: r.signal,
      endedAt: r.endedAt,
      stopped: r.stopped,
      stopProblem: r.stopProblem,
      holds: r.lock ? r.holds : null,
      lines: r.out.lines.length,
      file: r.file,
      progress: r.progress ? { ...r.progress } : null,
      failed: r.failed
    };
  }

  /** The latest start's output, the last `lines` lines kept in memory. */
  output(id: ProgramId, lines: number): ProgramOutputView {
    const r = this.runs.get(id);
    if (!r) throw new Refusal(404, `${specOf(id).command} was not started by this supervisor`);
    const kept = r.out.lines;
    const shown = kept.slice(-lines);
    return { id: r.id, program: id, lines: shown, dropped: r.out.dropped + (kept.length - shown.length), file: r.file, at: this.now().toISOString() };
  }

  private async giveBack(r: Started): Promise<void> {
    const lock = r.lock;
    if (!lock) return;
    r.lock = null;
    let given = false;
    try {
      given = await (this.o.release ?? releaseFully)(lock);
    } catch {
      given = false;
    }
    if (!given) this.o.warn?.(`server ${r.holds}'s lock of ${r.program} could not be given back (its file is held open by another program); it reads as free once the supervisor has ended`);
  }

  /**
   * ctl6: why the build services cannot be made ready for a run now; null when they can. Asked before a launch is
   * accepted, so that the form says it, and again when the services are looked at.
   */
  async buildServicesProblem(): Promise<string | null> {
    if (this.closing) return "the supervisor is ending";
    // Its planner holds port 8768 and places blocks itself: an agent would be given a planner that hands out no work package.
    if (this.running("admin")) return "the admin mode runs (started from this page): its planner on port 8768 places blocks by server command and hands out no work packages to agents. Stop it under Services first";
    if (this.running("pipeline-setup")) return "the build pipeline is being set up (npm run pipeline:setup, started from this page): the services start from the venv it installs into. Wait for it to end";
    // eyes1: a planner of this page's card is left as it is, whatever its one world API is (the observer, running or
    // not): an agent's settlement is read through that agent's own bots (src/build/worldEyes.ts), not through it.
    // Before the round such a planner with no observer was refused: it would have planned on ground it could not read.
    // What is to be started needs the pipeline's Python; services that answer already (npm run up's, another's) need nothing of this PC.
    for (const id of ["inference", "planner"] as const) {
      const spec = specOf(id);
      if (this.running(id) || (await this.listens(spec.port as number))) continue;
      const lack = this.missing(spec);
      if (lack) return lack;
    }
    return null;
  }

  private servicesTurn: Promise<unknown> = Promise.resolve();

  /**
   * ctl6: /v1 and the planner for an agent's run that builds (Runs' step before the run's container), as `npm run up`
   * has them ready for its agent (src/up.ts, steps 3 and 4). One whose port answers is left as it is, whoever started
   * it. The other is started as its card starts it, by `by`, and waited for until its port answers; the planner with
   * the agent's bot as its world. Nothing started here is stopped when the run ends: the cards under Services show
   * both, and stop them. One look at a time: two launches at once start each service once.
   */
  ensureBuildServices(by: string, o: BuildServicesOptions = {}): Promise<BuildServicesUp> {
    const turn = this.servicesTurn.then(
      () => this.buildServicesUp(by, o),
      () => this.buildServicesUp(by, o)
    );
    this.servicesTurn = turn.catch(() => undefined);
    return turn;
  }

  private async buildServicesUp(by: string, o: BuildServicesOptions): Promise<BuildServicesUp> {
    const why = await this.buildServicesProblem();
    if (why) throw new Refusal(409, `the build services are not started: ${why}`);
    const up: BuildServicesUp = { inference: "answers", planner: "answers" };
    // bmod1: the models the launch chose, "" for pipeline/.env's.
    const model = (m: ServiceModel | undefined): ProgramArgs => ({ ...(m?.model ? { model: m.model } : {}), ...(m?.provider ? { modelProvider: m.provider } : {}) });
    const wanted: ReadonlyArray<[keyof BuildServicesUp, ProgramArgs, "design" | "layout"]> = [
      ["inference", model(o.models?.design), "design"],
      ["planner", { world: "agent", ...model(o.models?.layout) }, "layout"]
    ];
    for (const [id, args, what] of wanted) {
      const spec = specOf(id);
      const port = spec.port as number;
      if (await this.listens(port)) {
        // bmod1: a service that answers keeps its model; a model chosen for it is said, never passed over in silence.
        const asked = args.model || args.modelProvider ? `; the ${what} model chosen (${[args.modelProvider, args.model].filter(Boolean).join(" ")}) is not its own unless it was started so: stop it under Services and launch again for that model` : "";
        o.say?.(`${spec.title} answers on 127.0.0.1:${port} already: left as it is${asked}`);
        continue;
      }
      // One that this page started a moment ago and that does not answer yet is waited for, not started twice.
      if (!this.running(id)) await this.start(id, args, by);
      o.say?.(`started ${spec.title}; waiting until it answers on 127.0.0.1:${port} (a minute or two the first time)`);
      await this.waitForService(id, port, o.signal);
      up[id] = "started";
    }
    return up;
  }

  /** Waits until a service started from this page answers on its port; refuses when it ends first, takes too long or the start is cancelled. */
  private async waitForService(id: ProgramId, port: number, signal?: AbortSignal): Promise<void> {
    const spec = specOf(id);
    const waitMs = this.o.serviceWaitMs ?? SERVICE_WAIT_MS;
    const deadline = Date.now() + waitMs;
    for (;;) {
      if (await this.listens(port)) return;
      const r = this.runs.get(id);
      if (!r || r.state === "ended") {
        const last = r?.out.lines.slice(-3).join(" | ") ?? "";
        throw new Refusal(409, `${spec.title} ended before it answered on 127.0.0.1:${port}${r?.failed ? ` (${r.failed})` : r && r.exit !== null ? ` (exit ${r.exit})` : ""}: its output is on its card under Services${last ? `. Its last lines: ${last.slice(0, 400)}` : ""}`);
      }
      if (signal?.aborted) throw new Refusal(409, `cancelled while ${spec.title} was starting; it goes on starting and is stopped on its card under Services`);
      if (Date.now() >= deadline) throw new Refusal(409, `${spec.title} did not answer on 127.0.0.1:${port} within ${Math.round(waitMs / 1000)} s: its output is on its card under Services`);
      await new Promise((resolve) => setTimeout(resolve, this.o.servicePollMs ?? 500));
    }
  }

  /** Starts a program of the closed list with checked arguments; `by` is the paired browser's label. */
  async start(id: ProgramId, raw: unknown, by: string): Promise<ProgramAccepted> {
    const spec = specOf(id);
    const args = checkArgs(id, raw);
    const why = await this.blocked(spec);
    if (why) throw new Refusal(409, `${spec.command} does not start: ${why}`);
    await this.checkServers(spec, args);
    // Checked again after the awaits above: two starts of one program at once are one, and none starts once the supervisor ends.
    if (this.closing) throw new Refusal(409, `${spec.command} does not start: the supervisor is ending`);
    if (this.running(id)) throw new Refusal(409, `${spec.command} runs already (started from this page)`);
    for (const other of spec.notWith) if (this.running(other)) throw new Refusal(409, `${spec.command} does not start: ${specOf(other).command} runs`);
    const ctx = this.o.context();
    let lock: HeldServerLock | null = null;
    const holds = spec.holdsLock ? (args.server as number) : null;
    if (holds !== null) {
      const taken = this.o.acquire(holds, programJob(id, holds));
      if (taken instanceof ServerBusyError) throw new Refusal(409, `server ${holds} is in use by ${redact(describeHolder(taken.holder), this.o.secrets()).slice(0, 300)}: ${spec.command} does not start on it`);
      lock = taken;
    }
    let r: Started;
    try {
      r = this.entry(spec, args, by, ctx, holds, lock);
    } catch (error) {
      // ctl5's review, point 11: a throw between the taking and the entry gives the lock back.
      if (lock) await (this.o.release ?? releaseFully)(lock).catch(() => false);
      throw error;
    }
    const launch = spec.launch(args, ctx);
    let child: ChildLike;
    try {
      child = (this.o.start ?? systemStarter)(launch.file, launch.args, { cwd: launch.cwd, env: launch.env });
    } catch (error) {
      r.failed = `it could not be started: ${redact(error instanceof Error ? error.message : String(error), this.o.secrets()).slice(0, 300)}`;
      this.finish(r);
      throw new Refusal(500, `${spec.command} could not be started: ${r.failed}`);
    }
    r.child = child;
    r.pid = child.pid ?? null;
    this.watch(r, spec, child);
    return { program: id, run: r.id, message: `${spec.command} started${holds !== null ? `; the supervisor holds server ${holds}'s lock while it runs` : ""}` };
  }

  private entry(spec: ProgramSpec, args: ProgramArgs, by: string, _ctx: LaunchContext, holds: number | null, lock: HeldServerLock | null): Started {
    fs.mkdirSync(this.o.dir, { recursive: true, mode: 0o700 });
    const file = path.join(this.o.dir, `${spec.id}.log`);
    let fd: number | null = null;
    try {
      fd = fs.openSync(file, "w", 0o600);
    } catch (error) {
      this.o.warn?.(`${file} cannot be written (${(error as NodeJS.ErrnoException).code ?? "an error"}): the output is kept in memory only`);
    }
    let settle: () => void = () => undefined;
    const ended = new Promise<void>((resolve) => (settle = resolve));
    const r: Started = {
      id: crypto.randomBytes(4).toString("hex"),
      program: spec.id,
      args,
      command: spec.shown(args),
      by,
      at: this.now().toISOString(),
      child: null,
      pid: null,
      state: "running",
      exit: null,
      signal: null,
      exited: false,
      endedAt: null,
      stopped: false,
      stopProblem: null,
      holds,
      lock,
      file,
      out: { lines: [], dropped: 0, carry: "", fd, bytes: 0, full: false },
      progress: spec.progress ? newProgress() : null,
      suites: [],
      failed: null,
      ended,
      settle,
      killTimer: null
    };
    this.runs.set(spec.id, r);
    this.write(r, `${OWN} $ ${r.command}`);
    return r;
  }

  /** The child's streams and ends; a throw in a handler is caught here (an uncaught one would end the supervisor). */
  private watch(r: Started, spec: ProgramSpec, child: ChildLike): void {
    const safe =
      <A extends unknown[]>(f: (...a: A) => void) =>
      (...a: A): void => {
        try {
          f(...a);
        } catch (error) {
          this.o.warn?.(`${spec.command}: its output could not be kept (${error instanceof Error ? error.message : String(error)})`);
        }
      };
    const take = safe((chunk: Buffer | string) => this.take(r, spec, typeof chunk === "string" ? chunk : chunk.toString("utf8")));
    child.stdout?.on("data", take);
    child.stderr?.on("data", take);
    child.once(
      "error",
      safe((error: Error) => {
        if (r.state === "ended") return;
        r.failed = `it could not be started: ${redact(error.message, this.o.secrets()).slice(0, 300)}`;
        this.finish(r);
      })
    );
    child.once(
      "exit",
      safe((code: number | null, signal: NodeJS.Signals | null) => {
        r.exited = true;
        r.exit = code;
        r.signal = signal;
        // The streams' end closes the file; a child of the program holding them is not waited for long.
        setTimeout(safe(() => this.finish(r)), this.o.closeAfterExitMs ?? CLOSE_AFTER_EXIT_MS).unref?.();
      })
    );
    child.once(
      "close",
      safe((code: number | null, signal: NodeJS.Signals | null) => {
        if (!r.exited) {
          r.exited = true;
          r.exit = code;
          r.signal = signal;
        }
        this.finish(r);
      })
    );
  }

  /** Stops the running program `id` that this supervisor started, with its children; a stop that failed can be asked again. */
  stop(id: ProgramId, why: "page" | "end" = "page"): ProgramAccepted {
    const spec = specOf(id);
    const r = this.running(id);
    if (!r || !r.child) throw new Refusal(409, `${spec.command} does not run from this page: nothing to stop`);
    if (r.state === "stopping") return { program: id, run: r.id, message: `${spec.command} is being stopped` };
    r.state = "stopping";
    r.stopped = true;
    r.stopProblem = null;
    this.write(r, `${OWN} stopped ${why === "page" ? "from the page" : "at the supervisor's end"}`);
    const kill = this.o.kill ?? systemKiller;
    const child = r.child;
    const asked = this.tryKill(kill, child, "stop");
    if (!asked.ok) this.write(r, `${OWN} its pipe could not be closed: ${asked.detail}`);
    if (r.killTimer) clearTimeout(r.killTimer);
    r.killTimer = setTimeout(() => {
      if (r.state === "ended" || r.exited) return;
      const killed = this.tryKill(kill, child, "kill");
      if (killed.ok) return;
      // ctl5's review, point 10: a stop that failed is said, and can be asked again.
      r.state = "running";
      r.stopProblem = `the stop did not end it: ${killed.detail}`;
      this.write(r, `${OWN} ${r.stopProblem}`);
      this.o.warn?.(`${spec.command} (pid ${r.pid ?? "?"}): ${r.stopProblem}`);
    }, this.o.graceMs ?? STOP_GRACE_MS);
    r.killTimer.unref?.();
    const lockNote =
      spec.group === "check"
        ? ": the servers' locks are the tool's to give back. One ended this way on Windows leaves its lock file; it reads as free once its process is gone, but where Windows gives that pid to another process before a job takes the lock over, the lock can read as held (ctl5.md, section 8, point 14)"
        : r.lock
          ? `; server ${r.holds}'s lock is given back when it has ended`
          : "";
    return { program: id, run: r.id, message: `${spec.command} is being stopped with its child processes${lockNote}` };
  }

  private tryKill(kill: TreeKiller, child: ChildLike, how: "stop" | "kill"): { ok: boolean; detail: string } {
    try {
      return kill(child, how);
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * The supervisor's end: no start is taken, what it started is stopped, and the locks of those that ended
   * given back. What did not end within the grace is said on the console (the guard still ends it once
   * the supervisor's pipe is gone with the supervisor).
   */
  async close(): Promise<void> {
    this.closing = true;
    const waits: Promise<void>[] = [];
    for (const r of this.runs.values()) {
      if (r.state === "ended") continue;
      if (r.state === "running") {
        try {
          this.stop(r.program, "end");
        } catch {
          // not stoppable: waited for below as far as it goes
        }
      }
      waits.push(r.ended);
    }
    const grace = (this.o.graceMs ?? STOP_GRACE_MS) + 2000;
    await Promise.race([Promise.all(waits), new Promise<void>((resolve) => setTimeout(resolve, grace).unref?.())]);
    for (const r of this.runs.values()) {
      if (r.state === "ended") continue;
      this.o.warn?.(`${specOf(r.program).command} (pid ${r.pid ?? "?"}) did not end within ${Math.round(grace / 1000)} s${r.lock ? `; server ${r.holds}'s lock stays with the supervisor until it ends` : ""}; its guard ends it when the supervisor is gone`);
    }
  }

  private finish(r: Started): void {
    if (r.state === "ended") return;
    if (r.out.carry) this.keep(r, specOf(r.program), r.out.carry);
    r.out.carry = "";
    r.state = "ended";
    r.endedAt = this.now().toISOString();
    if (r.killTimer) clearTimeout(r.killTimer);
    const code = r.exit;
    this.write(r, `${OWN} ${r.failed ?? `ended: ${code !== null ? `exit ${code}` : `signal ${r.signal ?? "unknown"}`}`}`);
    if (r.out.fd !== null) {
      try {
        fs.closeSync(r.out.fd);
      } catch {
        // closed
      }
      r.out.fd = null;
    }
    const exit = code !== null && code >= 0 && code <= 255 ? code : null;
    this.note({ by: r.by, action: "program-ended", program: r.program, server: r.args.server ?? null, outcome: r.stopped ? "cancelled" : r.failed || code !== 0 ? "failed" : "ok", status: 200, exit });
    void this.giveBack(r).finally(() => r.settle());
  }

  /** A chunk of output, cut into lines. */
  private take(r: Started, spec: ProgramSpec, text: string): void {
    if (r.state === "ended") {
      // After the end (a child of the program still printing): kept in memory under the last line, never after it.
      for (const part of text.split(/\r?\n|\r/)) if (part) this.memoryOnly(r, `${OWN} after its end: ${keptLine(part, this.o.secrets())}`);
      return;
    }
    const parts = (r.out.carry + text).split(/\r?\n|\r/);
    r.out.carry = parts.pop() ?? "";
    if (r.out.carry.length > MAX_CARRY) {
      parts.push(r.out.carry);
      r.out.carry = "";
    }
    for (const part of parts) this.keep(r, spec, part);
  }

  private keep(r: Started, spec: ProgramSpec, raw: string): void {
    let line = keptLine(raw, this.o.secrets());
    if (spec.progress && r.progress) countLine(spec.progress, line, r.progress, r.suites);
    if (line.startsWith(OWN)) line = `[program] ${line}`;
    this.write(r, line);
  }

  private memoryOnly(r: Started, line: string): void {
    r.out.lines.splice(Math.max(0, r.out.lines.length - 1), 0, line);
    if (r.out.lines.length > MAX_LINES) {
      r.out.lines.shift();
      r.out.dropped += 1;
    }
  }

  private write(r: Started, line: string): void {
    r.out.lines.push(line);
    if (r.out.lines.length > MAX_LINES) {
      r.out.lines.shift();
      r.out.dropped += 1;
    }
    if (r.out.fd === null || r.out.full) return;
    const bytes = Buffer.byteLength(line) + 1;
    try {
      if (r.out.bytes + bytes > MAX_FILE_BYTES) {
        r.out.full = true;
        fs.writeSync(r.out.fd, `${OWN} the file stops here at ${MAX_FILE_BYTES / 1024 / 1024} MiB; the newest lines are on the page\n`);
        return;
      }
      fs.writeSync(r.out.fd, `${line}\n`);
      r.out.bytes += bytes;
    } catch {
      r.out.full = true;
    }
  }
}

/** The lock a program's server is held with: the lock's own code, for the file every other look reads. */
export function acquireFor(target: (n: number) => LockTarget, dir: string) {
  return (n: number, job: string): HeldServerLock | ServerBusyError => tryAcquire(target(n), job, { dir });
}
