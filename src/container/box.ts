// The box from the PC's side (docs/docker.md): npm run box:up, npm run box -- <command>, npm run
// box:down. It only calls `docker compose -f compose.agent.yaml`, with what compose cannot find out
// itself: the commit the code is at, the owner's memory directory as the agent finds it on the PC
// (also from a worktree), the Minecraft client's jar for the dashboard's icons, the time zone.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dotenv from "dotenv";
import { LLM_PROVIDERS, memoryRoot } from "../brain/config";
import { PROVIDERS_FILE_NAME, readCustomProviders } from "../brain/llm/customProviders";
import { ledgerRoot } from "../control/evalUsage";
import { PIPELINE_SECRETS, PLAIN_SETTINGS } from "../core/plainSettings";
import { defaultJarPath } from "../overlay/icons";
import { evalWords, hostHalfEnv } from "../eval/boxRuns";
import { parsePorts } from "./portForward";

export const REPO_ROOT = path.resolve(__dirname, "..", "..");
export const COMPOSE_FILE = "compose.agent.yaml";
export const BOX_CONTAINER = "voxelborne-box";
export const PROJECT = "voxelborne-box";
/** The service of compose.agent.yaml whose one-off containers are the runs. */
export const RUN_SERVICE = "agent";

type Env = Record<string, string | undefined>;

/**
 * A run's own variables, as `MC_SERVER=3 npm run eval` sets them on the PC: the prefixes the agent
 * reads, and no others (a shell often holds keys of other tools, which have no business in the box).
 */
const FORWARDED = /^(MC|BRAIN|EVAL|BUILD|RCON|OPENAI|PIPELINE|CONTROL|WORLD_API|AGENT_WORLD_API)_/;
/** Not these: they name places on the PC or the box's port; the container has its own (compose.agent.yaml). */
const KEPT_OUT = new Set(["MC_LOCK_DIR", "MC_CLIENT_JAR", "BRAIN_MEMORY_DIR", "BRAIN_PROVIDERS_FILE", "EVAL_LEDGER_DIR", "BUILD_STRUCTURES_DIR", "CONTROL_PORT", "CONTROL_REGISTRY_DIR"]);

/**
 * A key, a token or a password, by its name. ct11: but for the settings that only read like one
 * (`PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY`), and with a list of keys (`PIPELINE_API_KEYS`, which the
 * rule of before passed on as a setting: it ends in KEYS).
 */
const SECRET = { test: (name: string): boolean => (/(KEYS?|TOKEN|SECRET|PASSWORD)$/.test(name) || PIPELINE_SECRETS.has(name)) && !PLAIN_SETTINGS.has(name) };

/** The shell's own settings among its variables: what `forwardedNames` and `heldBackSecrets` choose from. */
function ownSettings(shell: Env, file: Env): string[] {
  return Object.keys(shell)
    .filter((name) => FORWARDED.test(name) && !KEPT_OUT.has(name) && shell[name] !== undefined && shell[name] !== file[name])
    .sort();
}

/**
 * The shell's variables that go into a run's container, by name. What .env says is not among them:
 * the container reads .env as the PC does, and a value sent as the shell's would win where .env's
 * must not (MC_PORT against MC_SERVER, src/server/pool.ts). And no key: the box's keys are .env's.
 */
export function forwardedNames(shell: Env, file: Env): string[] {
  return ownSettings(shell, file).filter((name) => !SECRET.test(name));
}

/**
 * Keys and passwords the shell sets otherwise than .env does, or that .env does not set. On the PC
 * the shell's would win; the box takes none from a shell on its own. A key in the box's environment
 * shows in `docker inspect`, and a shell often holds one that is another tool's or out of date: the
 * first run from this project's own terminal failed on such a key (401) with a good one in .env.
 * `-e NAME` passes one on purpose. Named are the agent's own (by the prefixes above), and any key that
 * .env sets too, to another value (another provider's, a providers file's keyVariable).
 */
export function heldBackSecrets(shell: Env, file: Env): string[] {
  const names = new Set(ownSettings(shell, file).filter((name) => SECRET.test(name)));
  for (const name of Object.keys(file)) if (SECRET.test(name) && shell[name] !== undefined && shell[name] !== file[name]) names.add(name);
  return [...names].sort();
}

/**
 * The ports of the addresses that are this PC's own (127.0.0.1, localhost, ::1): a model server on the
 * PC (llm4: an entry of llm-providers.json such as Ollama's http://127.0.0.1:11434/v1, or BRAIN_BASE_URL).
 * In the box that address is the box, so the forwarder passes these ports on to the PC too.
 */
export function loopbackPorts(urls: readonly (string | undefined)[]): number[] {
  const ports: number[] = [];
  for (const text of urls) {
    let url: URL;
    try {
      url = new URL((text ?? "").trim());
    } catch {
      continue;
    }
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname.toLowerCase())) continue;
    const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
    if (!ports.includes(port)) ports.push(port);
  }
  return ports;
}

/**
 * The command as the container runs it. `npm run <script> ...` and a script's name alone ("eval -s
 * t1") both become `npm run <script> -- ...`: PowerShell can swallow the second "--" of
 * `npm run box -- npm run eval -- -s t1`, and npm would then keep the script's flags for itself.
 */
export function containerCommand(words: readonly string[], scripts: readonly string[]): string[] {
  const asScript = (script: string, rest: readonly string[]): string[] => ["npm", "run", script, ...(rest.length > 0 && rest[0] !== "--" ? ["--", ...rest] : rest)];
  if (words[0] === "npm" && words[1] === "run" && words[2] !== undefined && !words[2].startsWith("-")) return asScript(words[2], words.slice(3));
  if (words[0] !== undefined && scripts.includes(words[0])) return asScript(words[0], words.slice(1));
  return [...words];
}

export interface RunRequest {
  /** -e NAME or -e NAME=VALUE, before the command: a variable for this run that the prefixes above do not cover. */
  env: string[];
  build: boolean;
  command: string[];
}

/** `[-e NAME[=VALUE]]... [--no-build] <command...>`; throws when no command is left. */
export function parseRun(args: readonly string[]): RunRequest {
  const env: string[] = [];
  let build = true;
  let i = 0;
  for (; i < args.length; i++) {
    if (args[i] === "-e" || args[i] === "--env") {
      const value = args[++i];
      if (value === undefined || !/^[A-Za-z_][A-Za-z0-9_]*(=.*)?$/s.test(value)) throw new Error(`-e takes NAME or NAME=VALUE, got "${value ?? ""}"`);
      env.push(value);
    } else if (args[i] === "--no-build") build = false;
    else break;
  }
  const command = args.slice(i);
  if (command.length === 0) throw new Error('nothing to run: npm run box -- npm run agent -- --goal "..."');
  return { env, build, command };
}

/** Builds the image before a run, so that the run has the checkout's code as it is (cached when unchanged). */
const BUILD_FIRST = ["--build", "--quiet-build"];

/** `docker compose` arguments for one command in the box. `labels`: the container's (fw3: a run on a test server names its slot). */
export function runArgs(request: RunRequest, forwarded: readonly string[], scripts: readonly string[], labels: ReadonlyArray<readonly [string, string]> = []): string[] {
  const named = new Set(request.env.map((e) => e.split("=")[0]));
  const env = [...forwarded.filter((name) => !named.has(name)), ...request.env];
  return ["compose", "-f", COMPOSE_FILE, "run", "--rm", "--no-deps", ...(request.build ? BUILD_FIRST : []), ...labels.flatMap(([name, value]) => ["--label", `${name}=${value}`]), ...env.flatMap((e) => ["-e", e]), RUN_SERVICE, ...containerCommand(request.command, scripts)];
}

/**
 * `docker compose` arguments (the project named, as in detachedRunArgs) that build the image of the box's agent service from the checkout, as a run
 * of `npm run box --` does before it starts; the supervisor builds first and starts afterwards, so that
 * it can look at the server again between the two (a first build takes minutes).
 */
export function buildImageArgs(composeFile: string): string[] {
  return ["compose", "-p", PROJECT, "-f", composeFile, "build", "--quiet", RUN_SERVICE];
}

/**
 * `docker compose` arguments for a run the supervisor starts (stage 4, src/supervisor/runs.ts): the
 * same service and the same image rule as `npm run box --`, but detached, named and labelled by the
 * supervisor, and kept after its end (no --rm) so that its log and exit code can be read. The compose
 * file is named by its full path: the supervisor's working directory is not the checkout's.
 */
export function detachedRunArgs(o: { composeFile: string; name: string; labels: ReadonlyArray<readonly [string, string]>; env: readonly string[]; build: boolean; command: readonly string[] }): string[] {
  return [
    "compose",
    // The project by name: COMPOSE_PROJECT_NAME in a shell or .env outranks the file's `name:`, and a
    // run of another project's label would be no run of the box's to the list (ctl2's review).
    "-p",
    PROJECT,
    "-f",
    o.composeFile,
    "run",
    "--detach",
    "--no-deps",
    ...(o.build ? BUILD_FIRST : []),
    "--name",
    o.name,
    ...o.labels.flatMap(([key, value]) => ["--label", `${key}=${value}`]),
    ...o.env.flatMap((e) => ["-e", e]),
    RUN_SERVICE,
    ...o.command
  ];
}

/**
 * What `npm run box:up` asks compose for, after "compose -f <file>" (stage 7: the supervisor's Start of the
 * box is the same, with the project named and the file by its full path): a box that runs already is left
 * as it is and only its dashboard brought up (a restart would cut the network of the runs in it); else
 * everything, the image built from the checkout (cached when unchanged).
 */
export function boxUpWords(boxRunning: boolean): string[] {
  return boxRunning ? ["up", "-d", "--no-recreate", "--wait", "dashboard"] : ["up", "-d", "--build", "--wait"];
}

/** What `npm run box:down` asks compose for, after its runs were stopped (or there were none). */
export const BOX_DOWN_WORDS: readonly string[] = ["down"];

/** The directories `npm run box:up` makes before compose, so that on Linux they are the owner's and not root's. */
export function boxDirs(found: Pick<Found, "memoryDir" | "ledgerDir" | "cacheDir" | "checkout">): string[] {
  return [found.memoryDir, found.ledgerDir, found.cacheDir, path.join(found.checkout, "runs")];
}

/** An image name per checkout: two checkouts that build at once never run each other's code. */
export function imageFor(checkout: string): string {
  return `${PROJECT}:${createHash("sha256").update(path.resolve(checkout).toLowerCase()).digest("hex").slice(0, 10)}`;
}

/** Docker takes a Windows path with either slash; with forward ones nothing in it reads as an escape. */
const forDocker = (p: string): string => p.split(path.sep).join("/");

export interface Found {
  checkout: string;
  /** "<commit>|<ISO date>|<subject>" of the checkout's HEAD, or null outside a checkout (a snapshot has its own). */
  codeVersion: string | null;
  memoryDir: string;
  ledgerDir: string;
  cacheDir: string;
  /** The Minecraft client's jar, or null when none is installed. */
  clientJar: string | null;
  /** llm4: the owner's providers file (llm-providers.json, BRAIN_PROVIDERS_FILE), or null when there is none. */
  providersFile: string | null;
  /** Ports of model servers on this PC that the box must reach as 127.0.0.1 (loopbackPorts). */
  modelPorts: number[];
  timeZone: string;
}

/** compose.agent.yaml's own default of BOX_OUT_PORTS (the build planner's port and the design service's). */
export const DEFAULT_OUT_PORTS = "8768 8766";
/** compose.agent.yaml's own default of BOX_WORLD_API_PORT: the agent's world API, which the planner on the PC asks (sw2). */
export const DEFAULT_WORLD_API_PORT = 18770;
/** The port the box publishes for the agent's world API: BOX_WORLD_API_PORT of that environment, else compose's default. */
export const worldApiPortOf = (env: Record<string, string | undefined>): number => Number((env.BOX_WORLD_API_PORT ?? "").trim()) || DEFAULT_WORLD_API_PORT;

/**
 * What compose gets besides the shell's variables; a variable the owner set wins. Only BOX_OUT_PORTS is
 * added to: the model servers' ports go after what the owner (the shell, else .env: `file`) or the
 * default names.
 */
export function composeEnv(shell: Env, found: Found, file: Env = {}): Env {
  const set: Env = {
    BOX_IMAGE: imageFor(found.checkout),
    ...(found.codeVersion ? { BOX_CODE_VERSION: found.codeVersion } : {}),
    BOX_MEMORY_DIR: forDocker(found.memoryDir),
    BOX_LEDGER_DIR: forDocker(found.ledgerDir),
    BOX_CACHE_DIR: forDocker(found.cacheDir),
    ...(found.clientJar ? { BOX_CLIENT_JAR: forDocker(found.clientJar) } : {}),
    ...(found.providersFile ? { BOX_PROVIDERS_FILE: forDocker(found.providersFile) } : {}),
    TZ: found.timeZone
  };
  for (const name of Object.keys(set)) if ((shell[name] ?? "").trim() !== "") delete set[name];
  const base = (shell.BOX_OUT_PORTS ?? "").trim() || (file.BOX_OUT_PORTS ?? "").trim() || DEFAULT_OUT_PORTS;
  const more = found.modelPorts.filter((port) => !parsePorts(base, "BOX_OUT_PORTS").includes(port));
  return { ...shell, ...set, ...(more.length > 0 ? { BOX_OUT_PORTS: `${base} ${more.join(" ")}` } : {}) };
}

/** What `npm run box` finds about this checkout and the PC: the supervisor makes a run's compose environment from it too. */
export function findBox(): Found {
  const git = spawnSync("git", ["log", "-1", "--format=%h|%cI|%s"], { cwd: REPO_ROOT, encoding: "utf8", windowsHide: true });
  const jar = defaultJarPath(process.env);
  // As the agent finds it (src/brain/llm/customProviders.ts), from the checkout the commands run in.
  const providers = path.resolve(REPO_ROOT, (process.env.BRAIN_PROVIDERS_FILE ?? "").trim() || PROVIDERS_FILE_NAME);
  const urls: (string | undefined)[] = [process.env.BRAIN_BASE_URL];
  try {
    for (const entry of Object.values(readCustomProviders(providers, LLM_PROVIDERS) ?? {})) urls.push(entry.baseUrl);
  } catch {
    // A file that is wrong: the agent in the box says so, as it does on the PC.
  }
  return {
    checkout: REPO_ROOT,
    codeVersion: git.status === 0 && git.stdout.trim() ? git.stdout.trim() : null,
    // The agent's own rules, so the box mounts the directory the same command uses on the PC.
    memoryDir: memoryRoot(process.env),
    ledgerDir: ledgerRoot(process.env, REPO_ROOT).dir,
    cacheDir: path.join(os.homedir(), ".cache", "voxelborne"),
    clientJar: jar && fs.existsSync(jar) ? jar : null,
    providersFile: fs.existsSync(providers) ? providers : null,
    modelPorts: loopbackPorts(urls),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  };
}

function docker(args: string[], env: Env): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn("docker", args, { cwd: REPO_ROOT, env: env as NodeJS.ProcessEnv, stdio: "inherit", windowsHide: true });
    // Ctrl-C goes to the container through docker; this process waits for it to end.
    const ignore = (): void => undefined;
    process.on("SIGINT", ignore);
    child.on("error", (error) => {
      console.error(`docker could not be started (${error.message}); is Docker installed and running?`);
      resolve(127);
    });
    child.on("exit", (code, signal) => {
      process.off("SIGINT", ignore);
      resolve(code ?? (signal ? 130 : 1));
    });
  });
}

/** The eval's own command on the PC, told that its runs go into the box. */
function hostHalf(evalArgs: readonly string[], request: RunRequest): Promise<number> {
  return new Promise((resolve) => {
    const tsxCli = path.join(REPO_ROOT, "node_modules", "tsx", "dist", "cli.mjs");
    const child = spawn(process.execPath, [tsxCli, path.join("src", "eval", "cli.ts"), ...evalArgs], {
      cwd: REPO_ROOT,
      env: hostHalfEnv(process.env, { env: request.env, build: request.build }),
      stdio: "inherit",
      windowsHide: true
    });
    // Ctrl-C reaches the eval through the terminal; this process waits for it to take its servers down.
    const ignore = (): void => undefined;
    process.on("SIGINT", ignore);
    child.on("error", (error) => {
      console.error(`the eval could not be started (${error.message})`);
      resolve(1);
    });
    child.on("exit", (code, signal) => {
      process.off("SIGINT", ignore);
      resolve(code ?? (signal ? 130 : 1));
    });
  });
}

function capture(args: string[]): string | null {
  const out = spawnSync("docker", args, { cwd: REPO_ROOT, encoding: "utf8", windowsHide: true });
  return out.status === 0 ? out.stdout.trim() : null;
}

/** Whether the box's own container runs. */
export const boxRuns = (): boolean => capture(["inspect", "-f", "{{.State.Running}}", BOX_CONTAINER]) === "true";

/**
 * The ports a running box passes on, as its forwarder wrote them down when it began (forwardCli.ts):
 * `out` to the PC, `in` from the PC into the box. A box of before sw2 names no `in`.
 */
export function portsOfReadyFile(text: string | null): { out: number[]; in: number[] } {
  const line = (name: string): number[] => {
    const found = new RegExp(`^${name} (.*)$`, "m").exec(text ?? "");
    return found ? found[1].split(/\s+/).filter(Boolean).map(Number).filter((n) => Number.isInteger(n)) : [];
  };
  return { out: line("out"), in: line("in") };
}

/** The same of the box that runs now. */
export const boxPorts = (): { out: number[]; in: number[] } => portsOfReadyFile(capture(["exec", BOX_CONTAINER, "cat", "/tmp/box.ready"]));

/** The box's two containers that stay: the forwarder's and the dashboard's (compose's name for the service's first). */
const STAYING: readonly string[] = [BOX_CONTAINER, `${PROJECT}-dashboard-1`];

/**
 * up2: the code a running box has, as its image wrote it down ("<commit>|<date>|<subject>", docker/agent.Dockerfile),
 * for each of its containers that stay; null for one that does not run or names none. Read from the container, not
 * from its image: Docker keeps no image by its id once its name went to a newer build, and a build's id is a new one
 * each time, the same files or not (tried on Docker Desktop 2026-12-09: two builds of one checkout a second apart).
 */
export const boxCodeVersions = (): (string | null)[] => STAYING.map((name) => (capture(["exec", name, "cat", "src/stats/archived-version.txt"]) ?? "").split(/\r?\n/, 1)[0].trim() || null);

const commitOf = (version: string): string => version.split("|", 1)[0].trim();

/** A code version for a line on the console: the commit and when it was made. */
export function versionWords(version: string): string {
  const [commit, date] = version.split("|");
  const when = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(date ?? "");
  return when ? `${commit} (${when[1]} ${when[2]})` : commit;
}

/**
 * up2 (the owner's word, 2026-12-09: one command, `npm run up`, and the code that runs is the checkout's). The
 * agent's own container is built from the checkout at every start (runArgs). The box's two containers that stay,
 * the forwarder and the dashboard, were left as they were for as long as they ran: on that day they still ran the
 * image of a commit eleven commits back. This says whether a running box is of another commit than the checkout:
 * the version of the first container that names another one, or null. Nothing is said without a commit on either
 * side (a snapshot without git; a container that could not be read). Git's short commit grows with the repository,
 * so one that begins the other is the same. Files changed since the commit are not seen: the image names its commit only.
 */
export function boxBehind(checkout: string | null, running: ReadonlyArray<string | null>): string | null {
  const now = checkout ? commitOf(checkout) : "";
  if (!now) return null;
  for (const version of running) {
    const then = version ? commitOf(version) : "";
    if (then && !then.startsWith(now) && !now.startsWith(then)) return version;
  }
  return null;
}

/**
 * What `npm run up` does with a box that runs. A box that lacks a port this start needs (sw2) or is of another
 * commit than the checkout (up2) is renewed when no run is in it. With a run in it, renewing would cut that run's
 * network: a missing port is refused (the start cannot work), an older commit is left and said ("keep_old").
 */
export type BoxMove = "keep" | "renew" | "refuse" | "keep_old";

export function boxMove(o: { lacking: number; behind: boolean; runs: number }): BoxMove {
  if (o.lacking > 0) return o.runs > 0 ? "refuse" : "renew";
  if (o.behind) return o.runs > 0 ? "keep_old" : "renew";
  return "keep";
}

/** The names of the runs in the box (containers of `npm run box -- ...`). */
export function runsInBox(): string[] {
  const out = capture(["ps", "--filter", `label=com.docker.compose.project=${PROJECT}`, "--filter", "label=com.docker.compose.oneoff=True", "--format", "{{.Names}}"]);
  return out ? out.split(/\r?\n/).filter(Boolean) : [];
}

const USAGE = `The agent in a container (docs/docker.md):
  npm run box:up                          build the image, start the box and the dashboard
  npm run box -- <command>                run a command of the agent in the box, e.g.
      npm run box -- npm run agent -- --goal "get a stone pickaxe"
      npm run box -- eval -s t1-wooden-pickaxe -a brain        (a script's name alone is enough)
                                          an eval's servers are made on this PC, its runs play in the box
      npm run box -- -e CAVE=1 npx tsx --test src/body/program.test.ts
  npm run box:ps                          the box's containers, the runs among them
  npm run box:logs                        the dashboard's and the forwarder's output
  npm run box:down                        stop the box (refused while runs are in it; -- --force)`;

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    console.log(USAGE);
    return command ? 0 : 2;
  }
  const envFile = path.join(REPO_ROOT, ".env");
  if (!fs.existsSync(envFile)) {
    console.error(`No .env in ${REPO_ROOT}: copy .env.example to .env and fill it in (the box reads it as the agent on the PC does).`);
    return 2;
  }
  const found = findBox();
  const env = composeEnv(process.env, found, dotenv.parse(fs.readFileSync(envFile)));
  const compose = (...args: string[]): Promise<number> => docker(["compose", "-f", COMPOSE_FILE, ...args], env);

  if (command === "up") {
    // Made here, so that on Linux they are the owner's and not root's (Docker would make them as root).
    for (const dir of boxDirs(found)) fs.mkdirSync(dir, { recursive: true });
    if (boxRuns()) {
      const behind = boxBehind(found.codeVersion, boxCodeVersions());
      console.log(`The box is up already and is left as it is (a restart would cut the network of the runs in it). To renew it: npm run box:down, then npm run box:up${behind ? "; npm run up renews it by itself when no run is in it" : ""}.`);
      if (behind && found.codeVersion) console.log(`It runs the code of ${versionWords(behind)}; this checkout is at ${versionWords(found.codeVersion)}.`);
      return compose(...boxUpWords(true));
    }
    const code = await compose(...boxUpWords(false));
    if (code === 0) console.log(`The box is up. Dashboard: http://127.0.0.1:${(env.BOX_CONTROL_PORT ?? "").trim() || dotenvPort(envFile) || "8770"}/`);
    return code;
  }
  if (command === "down") {
    const runs = runsInBox();
    if (runs.length > 0 && !rest.includes("--force")) {
      console.error(`${runs.length} run${runs.length === 1 ? " is" : "s are"} still in the box: ${runs.join(", ")}. Stopping the box cuts their network. End them first (docker stop <name> stops one as Ctrl-C does), or: npm run box:down -- --force`);
      return 2;
    }
    for (const name of runs) spawnSync("docker", ["stop", name], { stdio: "inherit", windowsHide: true });
    return compose(...BOX_DOWN_WORDS);
  }
  if (command === "ps") return compose("ps", "--all");
  if (command === "logs") return compose("logs", ...(rest.length > 0 ? rest : ["--tail", "100", "box", "dashboard"]));
  if (command === "run") {
    let request: RunRequest;
    try {
      request = parseRun(rest);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      return 2;
    }
    if (!boxRuns()) {
      console.error("The box is not up: npm run box:up");
      return 2;
    }
    const file = dotenv.parse(fs.readFileSync(envFile));
    const named = new Set(request.env.map((e) => e.split("=")[0]));
    for (const name of heldBackSecrets(process.env, file).filter((n) => !named.has(n))) {
      console.error(`Note: ${name} of this shell is not passed into the box; the box uses ${file[name] ? ".env's" : "none (.env sets none)"}. To pass the shell's: npm run box -- -e ${name} ...`);
    }
    const scripts = Object.keys((JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")) as { scripts?: Record<string, string> }).scripts ?? {});
    // fw2: an eval is started on the PC. That half makes each run's server, which the box cannot, and
    // starts the run itself in the box; with a server named it sends the whole command into the box, as
    // it always went (src/eval/boxRuns.ts).
    const evalArgs = evalWords(containerCommand(request.command, scripts));
    if (evalArgs) return hostHalf(evalArgs, request);
    return docker(runArgs(request, forwardedNames(process.env, file), scripts), env);
  }
  console.error(`Unknown: ${command}\n${USAGE}`);
  return 2;
}

/** BOX_CONTROL_PORT as .env sets it (compose reads it there too), for the line that names the dashboard. */
function dotenvPort(envFile: string): string {
  return (dotenv.parse(fs.readFileSync(envFile)).BOX_CONTROL_PORT ?? "").trim();
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    }
  );
}
