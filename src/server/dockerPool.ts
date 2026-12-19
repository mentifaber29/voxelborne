// The pool's Docker side, shared by `npm run servers:up/down/status` (servers.ts) and the supervisor
// (src/supervisor/): the containers as Docker shows them, the memory check, starting one server and
// stopping one. Docker is reached through a `DockerRun` that a test replaces; the real one is
// `execFile` with an array of arguments, never a shell.
import { execFile } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { describeHolder, inspectLock, lockDir, type LockStatus } from "./lock";
import { firstOutOfMemory, memoryFit, parseDockerBytes, poolServer, serverForProject, type MemoryFit, type PoolServer } from "./pool";

const run = promisify(execFile);

export interface DockerOptions {
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  maxBuffer?: number;
}

/** One call of the docker command: its arguments as an array, its output. Throws when docker fails. */
export type DockerRun = (args: string[], options?: DockerOptions) => Promise<{ stdout: string; stderr: string }>;

export const systemDocker: DockerRun = async (args, options = {}) => {
  const { stdout, stderr } = await run("docker", args, {
    env: options.env ?? process.env,
    timeout: options.timeoutMs ?? 60000,
    maxBuffer: options.maxBuffer ?? 16 * 1024 * 1024,
    windowsHide: true
  });
  return { stdout, stderr };
};

/** The checkout's compose.yaml, which every pool server is made from. */
export const COMPOSE_FILE = path.resolve(__dirname, "..", "..", "compose.yaml");

/** The main checkout (where the worlds live), also when this runs in a worktree. */
export async function mainCheckout(): Promise<string> {
  try {
    const { stdout } = await run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: __dirname, windowsHide: true });
    return path.dirname(stdout.trim());
  } catch {
    return path.resolve(__dirname, "..", "..");
  }
}

/**
 * The variables of a server's container that say how it runs (compose.yaml's TYPE, MODRINTH_PROJECTS,
 * SEED, DIFFICULTY). Only these are kept of `docker inspect`'s environment: it holds RCON_PASSWORD too.
 */
export const SETTING_VARIABLES = ["TYPE", "MODRINTH_PROJECTS", "SEED", "DIFFICULTY"] as const;
export type SettingVariable = (typeof SETTING_VARIABLES)[number];

/**
 * compose.yaml's variables whose values may be shown: none of them holds a secret. Every other
 * variable of a container (RCON_PASSWORD, and one compose.yaml gets later) is kept as a digest only
 * and named without its value.
 */
export const SHOWN_VARIABLES: readonly string[] = [
  ...SETTING_VARIABLES,
  "VERSION",
  "FABRIC_LOADER_VERSION",
  "MODRINTH_DOWNLOAD_DEPENDENCIES",
  "ONLINE_MODE",
  "ENABLE_RCON",
  "MODE",
  "SPAWN_PROTECTION",
  "VIEW_DISTANCE",
  "MAX_PLAYERS",
  "MEMORY",
  "MOTD"
];

/** A variable a container was made with: a digest to compare its value by, the value itself only when it may be shown. */
export interface KeptVariable {
  digest: string;
  value: string | null;
}

/** The digests' key: made anew in each process and written nowhere, so a digest says nothing outside it. */
const DIGEST_KEY = randomBytes(32);

/** A value's digest, for comparing two values of this process without keeping either. */
export function variableDigest(value: string): string {
  return createHmac("sha256", DIGEST_KEY).update(value).digest("hex");
}

/** Every variable of a container's `Config.Env`, as KeptVariable: no value but those of SHOWN_VARIABLES is kept. */
export function keptVariables(env: readonly string[] | null | undefined): Map<string, KeptVariable> {
  const kept = new Map<string, KeptVariable>();
  for (const line of env ?? []) {
    const at = line.indexOf("=");
    if (at <= 0) continue;
    const name = line.slice(0, at);
    const value = line.slice(at + 1);
    kept.set(name, { digest: variableDigest(value), value: SHOWN_VARIABLES.includes(name) ? value : null });
  }
  return kept;
}

export interface Container {
  n: number;
  name: string;
  running: boolean;
  status: string;
  health: string | null;
  dataDir: string | null;
  nanoCpus: number;
  /** When the container last started (docker's State.StartedAt). */
  startedAt: string | null;
  /** The settings' variables it was made with (SETTING_VARIABLES), nothing else of its environment. */
  settings: Partial<Record<SettingVariable, string>>;
  /** compose's hash of the service it was made from (the label `up` compares), or null without one. */
  configHash: string | null;
  /** Every variable it was made with, to compare with compose's (variableChanges): digests, and the values that may be shown. */
  variables: Map<string, KeptVariable>;
}

/** The settings' variables of a container's `Config.Env` ("NAME=value" lines); every other line is dropped. */
export function settingVariables(env: readonly string[] | null | undefined): Partial<Record<SettingVariable, string>> {
  const kept: Partial<Record<SettingVariable, string>> = {};
  for (const line of env ?? []) {
    const at = line.indexOf("=");
    if (at <= 0) continue;
    const name = line.slice(0, at);
    if ((SETTING_VARIABLES as readonly string[]).includes(name)) kept[name as SettingVariable] = line.slice(at + 1);
  }
  return kept;
}

/** compose.yaml's one service. */
const SERVICE = "mc";
/** The label compose writes on a container it makes: its hash of the service's configuration. */
const CONFIG_HASH_LABEL = "com.docker.compose.config-hash";
/** How long compose may take to read its configuration (it answers in under a second). */
const COMPOSE_READ_MS = 10000;

export async function poolContainers(docker: DockerRun): Promise<Map<number, Container>> {
  const { stdout: out } = await docker(["ps", "-a", "--filter", "label=com.docker.compose.service=mc", "--format", "{{.Names}}"]);
  const names = out.split("\n").map((s) => s.trim()).filter(Boolean);
  const found = new Map<number, Container>();
  if (names.length === 0) return found;
  const inspected = JSON.parse((await docker(["inspect", ...names])).stdout) as Array<{
    Name: string;
    State: { Running: boolean; Status: string; Health?: { Status: string }; StartedAt?: string };
    Config: { Labels: Record<string, string>; Env?: string[] | null };
    Mounts: Array<{ Source: string; Destination: string }>;
    HostConfig: { NanoCpus?: number };
  }>;
  for (const c of inspected) {
    const n = serverForProject(c.Config.Labels["com.docker.compose.project"] ?? "");
    if (n === null) continue;
    found.set(n, {
      n,
      name: c.Name.replace(/^\//, ""),
      running: c.State.Running,
      status: c.State.Status,
      health: c.State.Health?.Status ?? null,
      dataDir: c.Mounts.find((m) => m.Destination === "/data")?.Source ?? null,
      nanoCpus: c.HostConfig.NanoCpus ?? 0,
      startedAt: c.State.StartedAt ?? null,
      settings: settingVariables(c.Config.Env),
      configHash: c.Config.Labels[CONFIG_HASH_LABEL] || null,
      variables: keptVariables(c.Config.Env)
    });
  }
  return found;
}

export async function dockerMemory(docker: DockerRun): Promise<number> {
  return Number((await docker(["info", "--format", "{{.MemTotal}}"])).stdout.trim());
}

/**
 * What `docker compose` gets for one server: the environment it runs in (`base`, with .env loaded),
 * a server's own settings over it (src/supervisor/settings.ts; none from the CLI), and the server's
 * ports and world directory last.
 */
export function composeEnv(base: NodeJS.ProcessEnv, server: PoolServer, dataDir: string, settings: Record<string, string> = {}): NodeJS.ProcessEnv {
  return { ...base, ...settings, MC_PORT: String(server.gamePort), RCON_PORT: String(server.rconPort), MC_DATA_DIR: dataDir };
}

export function composeArgs(server: PoolServer, args: readonly string[]): string[] {
  return ["compose", "-f", COMPOSE_FILE, "-p", server.project, ...args];
}

/**
 * compose's hash of a server's service for the variables in `env` (composeEnv): `up` makes a
 * container again when this is not the container's `configHash` (compose.yaml, .env or a setting
 * changed since it was made). Reads only: nothing is made or changed.
 *
 * Not all of `up`'s reasons: it also makes a container again whose image was pulled anew since.
 */
export async function composeHash(docker: DockerRun, server: PoolServer, env: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await docker(composeArgs(server, ["config", "--hash", SERVICE]), { env, timeoutMs: COMPOSE_READ_MS });
  const line = stdout.split("\n").map((s) => s.trim()).find((l) => l.startsWith(`${SERVICE} `));
  const hash = line?.split(/\s+/)[1] ?? "";
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("compose printed no hash for the service (docker compose config --hash)");
  return hash;
}

/**
 * The service's variables as compose resolves them from compose.yaml and `env`. RCON_PASSWORD is
 * among them: they are for variableChanges alone, which gives back no value that may not be shown.
 * compose prints a dollar sign of a value doubled (its output can be read as a compose file again):
 * taken back here, or a password with one in it would never compare equal.
 */
export async function composeVariables(docker: DockerRun, server: PoolServer, env: NodeJS.ProcessEnv): Promise<Map<string, string>> {
  const { stdout } = await docker(composeArgs(server, ["config", "--format", "json"]), { env, timeoutMs: COMPOSE_READ_MS });
  let environment: unknown;
  try {
    environment = (JSON.parse(stdout) as { services?: Record<string, { environment?: unknown }> }).services?.[SERVICE]?.environment;
  } catch {
    throw new Error("compose's configuration could not be read (docker compose config --format json)");
  }
  if (!environment || typeof environment !== "object" || Array.isArray(environment)) throw new Error("compose's configuration names no variables for the service");
  const variables = new Map<string, string>();
  for (const [name, value] of Object.entries(environment as Record<string, unknown>)) variables.set(name, value === null || value === undefined ? "" : String(value).replaceAll("$$", () => "$"));
  return variables;
}

/** A variable of compose.yaml that a container was made with another value of. */
export interface VariableChange {
  name: string;
  /** The container's value and compose's; null for a variable the container does not have, and both null when `hidden`. */
  from: string | null;
  to: string | null;
  /** Its values may not be shown (not one of SHOWN_VARIABLES): only that it differs is said. */
  hidden: boolean;
}

/**
 * compose's variables (`wanted`) whose value is not the container's (`made`), in the order compose
 * prints them (by name). A value is given only of SHOWN_VARIABLES; of any other only its name. A
 * variable the container has and compose.yaml no longer names is not among them.
 */
export function variableChanges(made: ReadonlyMap<string, KeptVariable>, wanted: ReadonlyMap<string, string>): VariableChange[] {
  const changes: VariableChange[] = [];
  for (const [name, value] of wanted) {
    const has = made.get(name);
    if (has && has.digest === variableDigest(value)) continue;
    const hidden = !SHOWN_VARIABLES.includes(name);
    changes.push({ name, from: hidden ? null : (has?.value ?? null), to: hidden ? null : value, hidden });
  }
  return changes;
}

/**
 * Whether two paths name the same directory, however they are written: `C:/a/b` and `C:\a\b`, a
 * slash at the end, and on Windows and macOS the letters' case. Docker gives a container's world
 * back as it was given it, which need not be how this checkout writes the same directory.
 */
export function sameDirectory(a: string, b: string): boolean {
  const written = (p: string): string => {
    const resolved = path.resolve(p);
    return process.platform === "win32" || process.platform === "darwin" ? resolved.toLowerCase() : resolved;
  };
  return written(a) === written(b);
}

/** A container keeps its world outside this checkout's directory for the server (`ours`): another checkout's. */
export function worldElsewhere(container: Pick<Container, "dataDir"> | undefined, ours: string): boolean {
  return !!container?.dataDir && !sameDirectory(container.dataDir, ours);
}

/** How a server is started (servers:up's rules, which the supervisor keeps). */
export type StartPlan =
  /** Never recreated: a job may be using it, and compose would move it to this checkout's settings. */
  | { kind: "running"; n: number; message: string }
  /** Stopped, with a world elsewhere: started as it is, never moved to another directory. */
  | { kind: "existing"; n: number; container: string; message: string }
  /** Made (or made again when its settings changed) by compose, with its world in this checkout. */
  | { kind: "compose"; n: number; dataDir: string; message: string };

/**
 * "Elsewhere" is another directory, not the same one written another way (ctl1d, the owner's word of
 * 2026-11-26): the pool's containers had their world as `C:/...`, this checkout writes `C:\...`, and
 * every one of them counted as another checkout's, so a start applied no setting to it.
 *
 * compose gets the directory as the container has it: its hash of the service covers that text, and
 * the same directory written another way would make it remake the container for nothing (seen with
 * the real compose: two writings, two hashes).
 */
export function planStart(n: number, container: Container | undefined, root: string, worldExists: (dir: string) => boolean = (dir) => fs.existsSync(path.join(dir, "world"))): StartPlan {
  const server = poolServer(n);
  const ours = path.join(root, server.dataDir);
  const elsewhere = worldElsewhere(container, ours);
  if (container?.running) {
    const where = elsewhere ? `, world in ${container.dataDir} (not this checkout's)` : "";
    return { kind: "running", n, message: `server ${n}: already up (${container.health ?? container.status})${where}` };
  }
  if (container && elsewhere) {
    return { kind: "existing", n, container: container.name, message: `server ${n}: starting the existing container with its world in ${container.dataDir}` };
  }
  const dataDir = container?.dataDir ?? ours;
  const fresh = !worldExists(ours);
  return {
    kind: "compose",
    n,
    dataDir,
    message: `server ${n}: starting on ports ${server.gamePort} and ${server.rconPort}, world in ${dataDir}${fresh ? " (new, from the seed; the first start downloads the server and takes a few minutes)" : ""}`
  };
}

/** Carries out a plan of `planStart`; `settings` are a server's own variables (none from the CLI). */
export async function executeStart(docker: DockerRun, plan: StartPlan, base: NodeJS.ProcessEnv, settings: Record<string, string> = {}): Promise<void> {
  if (plan.kind === "running") return;
  if (plan.kind === "existing") {
    await docker(["start", plan.container]);
    return;
  }
  const server = poolServer(plan.n);
  fs.mkdirSync(plan.dataDir, { recursive: true });
  await docker(composeArgs(server, ["up", "-d", "--wait", "--wait-timeout", "900"]), { env: composeEnv(base, server, plan.dataDir, settings), timeoutMs: 960000 });
}

/**
 * Makes a server's container again with `settings` (src/supervisor/): its world stays where the
 * container had it (this checkout's directory for a server that has none).
 */
export async function remake(docker: DockerRun, n: number, container: Container | undefined, root: string, base: NodeJS.ProcessEnv, settings: Record<string, string>): Promise<string> {
  const server = poolServer(n);
  const dataDir = container?.dataDir ?? path.join(root, server.dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  await docker(composeArgs(server, ["up", "-d", "--force-recreate", "--wait", "--wait-timeout", "900"]), { env: composeEnv(base, server, dataDir, settings), timeoutMs: 960000 });
  return dataDir;
}

/** The memory check of servers:up: whether every server that is up afterwards fits into Docker. */
export function fitAfter(up: Iterable<number>, dockerTotalBytes: number): { count: number; fit: MemoryFit } {
  const count = new Set(up).size;
  return { count, fit: memoryFit(count, dockerTotalBytes) };
}

export type StopOutcome =
  | { kind: "refused"; message: string; lock: LockStatus }
  | { kind: "absent"; message: string }
  | { kind: "stopped"; message: string };

/** The lock that guards a server's world, as servers:down reads it. */
export function serverLock(n: number, env: NodeJS.ProcessEnv = process.env): LockStatus {
  const server = poolServer(n);
  const host = (env.MC_HOST ?? "").trim() || "127.0.0.1";
  return inspectLock({ host, port: server.gamePort, server: n }, { dir: lockDir(env) });
}

/**
 * Stops and removes one server's container (compose down); its world stays. Refused while the
 * server's lock is held, unless `force`.
 */
export async function stopServer(docker: DockerRun, n: number, container: Container | undefined, root: string, base: NodeJS.ProcessEnv, o: { force: boolean; lock: LockStatus }): Promise<StopOutcome> {
  const server = poolServer(n);
  if (o.lock.state === "held" && !o.force) {
    return { kind: "refused", lock: o.lock, message: `server ${n}: not stopped, in use by ${describeHolder(o.lock.holder)} (--force stops it anyway)` };
  }
  if (!container) return { kind: "absent", message: `server ${n}: not there` };
  const dataDir = container.dataDir ?? path.join(root, server.dataDir);
  await docker(composeArgs(server, ["down"]), { env: composeEnv(base, server, dataDir), timeoutMs: 120000 });
  return { kind: "stopped", message: `server ${n}: stopped and removed; its world stays in ${dataDir}` };
}

/**
 * The time of the first OutOfMemoryError in the container's log since `since` (default: since it
 * last started), or null. Docker's health check stays "healthy" after one, while no player can join
 * any more (4o2: server 1 ran out of heap and took no login for hours).
 */
export async function outOfMemorySince(docker: DockerRun, c: Pick<Container, "name" | "startedAt">, since: string | null = c.startedAt): Promise<string | null> {
  return (await scanOutOfMemory(docker, c, since)).found;
}

/**
 * outOfMemorySince with its bounds and whether the log could be read at all (ctl1: the supervisor
 * looks again from the same place after a failed read). `tail` keeps only the log's last lines,
 * `maxBuffer` what docker may print.
 */
export async function scanOutOfMemory(
  docker: DockerRun,
  c: Pick<Container, "name" | "startedAt">,
  since: string | null,
  bounds: { tail?: number; maxBuffer?: number } = {}
): Promise<{ ok: boolean; found: string | null }> {
  try {
    const args = ["logs", ...(since ? ["--since", since] : []), ...(bounds.tail ? ["--tail", String(bounds.tail)] : []), c.name];
    const { stdout, stderr } = await docker(args, { timeoutMs: 20000, maxBuffer: bounds.maxBuffer ?? 256 * 1024 * 1024 });
    return { ok: true, found: firstOutOfMemory(`${stdout}\n${stderr}`) };
  } catch {
    return { ok: false, found: null };
  }
}

export interface ContainerStats {
  /** Bytes in use, or null when docker's figure could not be read. */
  usedBytes: number | null;
  /** Docker's own text of it ("2.768GiB"). */
  usedText: string;
  /** "6.09%". */
  cpu: string;
}

/** `docker stats` once for the named containers. */
export async function containerStats(docker: DockerRun, names: readonly string[]): Promise<Map<string, ContainerStats>> {
  const stats = new Map<string, ContainerStats>();
  if (names.length === 0) return stats;
  const { stdout } = await docker(["stats", "--no-stream", "--format", "{{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}", ...names]);
  for (const line of stdout.split("\n").filter(Boolean)) {
    const [name, mem = "", cpu = ""] = line.split("\t");
    const usedText = mem.split("/")[0].trim();
    stats.set(name.trim(), { usedBytes: parseDockerBytes(usedText), usedText, cpu: cpu.trim() });
  }
  return stats;
}
