// The local pool of test servers: server 1 is compose.yaml as it always was, servers 2 and up
// come from the same file with their own project name, ports and data directory. Pure logic here;
// the Docker side is in servers.ts.
//
// Ports (pool1, 2026-11-29: the owner wanted more servers than 9, the locks were the bottleneck):
// - servers 1 to 9 keep theirs, game 25565 + n - 1 and RCON 25575 + n - 1 (server 1: 25565 and
//   25575, server 9: 25573 and 25583). The lock files, the agents' memory directories
//   ("127.0.0.1-25565" until 21h; the memory is a world's since, src/brain/memory/worlds.ts), the run statistics and the
//   dashboard's labels are named by these ports;
//   a server 10 on that line would take server 1's RCON port;
// - servers 10 and up are on a second range, game 25600 + n and RCON 25700 + n (server 10: 25610
//   and 25710, server 16: 25616 and 25716): clear of the first range, of each other up to server
//   99, of the dashboards' and the pipeline's ports (8766 to 8780) and of Windows' dynamic range
//   (49152 and up, where Hyper-V's excluded ranges lie); nothing else on the PC used them then.

/**
 * fw1 (the owner, 2026-12-04): the seed of the worlds the tests run on, fixed in code and not a setting. The
 * server tests lay recorded places into the world where they were (src/body/testing/fixtures/sites) and go to
 * places this seed generates (a fortress, a stronghold), so they need exactly this ground; a user with a seed
 * of their own had failures with no word of why. MC_SEED is the seed of a server in normal use, and may be
 * empty (a random world); the test servers (testServers.ts) never read it. 21h (the owner, 2026-12-06): this seed is the tests'
 * alone; every other new world gets a random one (the supervisor's pool servers too, src/supervisor/settings.ts), and a short
 * scenario that needs this seed's places is refused in another world (src/eval/testWorld.ts).
 */
export const TEST_SEED = "mcagent-eval";

/** The most servers the pool may have: 12 run at pool1's switch, the rest is room to grow without code. */
export const MAX_SERVERS = 16;
/** Server 1's ports; servers up to FIRST_RANGE_LAST follow on from them. */
export const BASE_GAME_PORT = 25565;
export const BASE_RCON_PORT = 25575;
/** The last server of the first range: one more would take server 1's RCON port. */
export const FIRST_RANGE_LAST = 9;
/** Servers after FIRST_RANGE_LAST: game SECOND_GAME_BASE + n, RCON SECOND_RCON_BASE + n. */
export const SECOND_GAME_BASE = 25600;
export const SECOND_RCON_BASE = 25700;
/** The compose project of server 1: compose.yaml's name (before 2026-11-29 Docker derived it from the checkout's directory name). */
export const SERVER1_PROJECT = "voxelborne-server";
/** A server's Java heap: compose.yaml's MEMORY, 2560M (pool1; pool.test.ts reads compose.yaml to keep the two the same). */
export const SERVER_HEAP_BYTES = 2.5 * 1024 ** 3;
/**
 * What a server holds in Docker besides its heap: the JVM's own memory (metaspace, code, the
 * collector's tables, threads, Netty's buffers). Measured at pool1 (2026-11-29) on the nine Fabric
 * servers with a 2 GiB heap, 2 to 18 h up: 0.74 to 1.29 GiB above the heap (mean 1.04), all of it
 * anonymous memory (the containers' memory.stat: no page cache to give back).
 */
export const SERVER_NATIVE_BYTES = 1.3 * 1024 ** 3;
/** What one server holds in Docker: its heap and the JVM's own (3.8 GiB with the 2.5 GiB heap). */
export const SERVER_MEMORY_BYTES = SERVER_HEAP_BYTES + SERVER_NATIVE_BYTES;
/**
 * Left free in Docker's VM for its own processes and other containers (measured at pool1: the VM's
 * own 1.1 GiB beside the servers, the box and its dashboard 0.3 GiB).
 */
export const DOCKER_HEADROOM_BYTES = 1.5 * 1024 ** 3;

export interface PoolServer {
  n: number;
  /** Compose project name; the container is `<project>-mc-1`. */
  project: string;
  container: string;
  /** Directory name of the world, next to compose.yaml in the main checkout. */
  dataDir: string;
  gamePort: number;
  rconPort: number;
}

/** Whether this is a pool server's number, 1 to MAX_SERVERS. */
export function isPoolNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_SERVERS;
}

/** The pool's numbers in order, 1 to MAX_SERVERS. */
export function poolNumbers(): number[] {
  return Array.from({ length: MAX_SERVERS }, (_, i) => i + 1);
}

/** A pool server's number written plainly ("7", "12"; not "07", "+7" or " 7"), or null. */
export function plainPoolNumber(raw: string): number | null {
  return /^[1-9]\d?$/.test(raw) && isPoolNumber(Number(raw)) ? Number(raw) : null;
}

/** A regular expression's part that matches exactly the pool's numbers written plainly, the longest first. */
export const POOL_NUMBER_PATTERN = `(?:${poolNumbers().reverse().join("|")})`;

export function poolServer(n: number): PoolServer {
  if (!isPoolNumber(n)) throw new Error(`a pool server is numbered 1 to ${MAX_SERVERS}, not ${n}`);
  const project = n === 1 ? SERVER1_PROJECT : `${SERVER1_PROJECT}-${n}`;
  const first = n <= FIRST_RANGE_LAST;
  return {
    n,
    project,
    container: `${project}-mc-1`,
    dataDir: n === 1 ? "server-data" : `server-data-${n}`,
    gamePort: first ? BASE_GAME_PORT + n - 1 : SECOND_GAME_BASE + n,
    rconPort: first ? BASE_RCON_PORT + n - 1 : SECOND_RCON_BASE + n
  };
}

/** The pool server whose game port this is, or null for a port outside the pool. */
export function serverForGamePort(port: number): number | null {
  if (!Number.isInteger(port)) return null;
  const first = port - BASE_GAME_PORT + 1;
  if (first >= 1 && first <= Math.min(FIRST_RANGE_LAST, MAX_SERVERS)) return first;
  const second = port - SECOND_GAME_BASE;
  return second > FIRST_RANGE_LAST && second <= MAX_SERVERS ? second : null;
}

/** The pool server number a container belongs to, from its compose project name. */
export function serverForProject(project: string): number | null {
  if (project === SERVER1_PROJECT) return 1;
  const match = new RegExp(`^${SERVER1_PROJECT}-(\\d+)$`).exec(project);
  if (!match) return null;
  const n = plainPoolNumber(match[1]);
  return n !== null && n >= 2 ? n : null;
}

export function parseServerNumber(raw: string, what = "MC_SERVER"): number {
  const n = Number(raw.trim());
  if (!/^\d+$/.test(raw.trim()) || n < 1 || n > MAX_SERVERS) throw new Error(`${what} must be a server number from 1 to ${MAX_SERVERS}, got "${raw}"`);
  return n;
}

export interface ServerSelection {
  /** The pool server, or null when explicit ports point outside the pool. */
  server: number | null;
  mcPort: number;
  rconPort: number;
  /** How the ports were chosen, for messages. */
  source: string;
}

type Env = Record<string, string | undefined>;

function value(env: Env, name: string): string | undefined {
  const v = (env[name] ?? "").trim();
  return v === "" ? undefined : v;
}

function port(raw: string, name: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`${name} must be a port number, got "${raw}"`);
  return n;
}

/**
 * Which server a job talks to. `env` is the process environment after .env was loaded, `dotenv`
 * what .env itself says. MC_SERVER=<n> (shell or .env) picks pool server n; a port set in the
 * shell (MC_PORT, RCON_PORT) still wins over it. A port that only .env sets gives way to
 * MC_SERVER: the MC_PORT=25565 line every .env carried would otherwise pin all jobs to server 1.
 * Without MC_SERVER the ports come from the environment as before (default server 1).
 */
export function selectServer(env: Env, dotenv: Env = {}): ServerSelection {
  const fromShell = (name: string): string | undefined => {
    const v = value(env, name);
    return v !== undefined && v !== value(dotenv, name) ? v : undefined;
  };
  const rawServer = value(env, "MC_SERVER");
  if (rawServer !== undefined) {
    const s = poolServer(parseServerNumber(rawServer));
    const shellGame = fromShell("MC_PORT");
    const shellRcon = fromShell("RCON_PORT");
    const mcPort = shellGame !== undefined ? port(shellGame, "MC_PORT") : s.gamePort;
    const rconPort = shellRcon !== undefined ? port(shellRcon, "RCON_PORT") : s.rconPort;
    const overridden = [shellGame !== undefined ? "MC_PORT" : null, shellRcon !== undefined ? "RCON_PORT" : null].filter(Boolean);
    return {
      server: serverForGamePort(mcPort),
      mcPort,
      rconPort,
      source: overridden.length > 0 ? `MC_SERVER=${s.n}, ${overridden.join(" and ")} from the shell` : `MC_SERVER=${s.n}`
    };
  }
  const rawGame = value(env, "MC_PORT");
  const rawRcon = value(env, "RCON_PORT");
  const mcPort = rawGame !== undefined ? port(rawGame, "MC_PORT") : BASE_GAME_PORT;
  const rconPort = rawRcon !== undefined ? port(rawRcon, "RCON_PORT") : BASE_RCON_PORT;
  return { server: serverForGamePort(mcPort), mcPort, rconPort, source: rawGame !== undefined || rawRcon !== undefined ? "MC_PORT and RCON_PORT" : "default" };
}

/** True when the shell set a port, so a job cannot spread over the pool. */
export function portsPinned(env: Env, dotenv: Env = {}): boolean {
  return ["MC_PORT", "RCON_PORT"].some((name) => {
    const v = value(env, name);
    return v !== undefined && v !== value(dotenv, name);
  });
}

export interface MemoryFit {
  /** Servers that fit in Docker's memory. */
  fits: number;
  /** Bytes Docker needs for the requested count. */
  needBytes: number;
  ok: boolean;
}

export function memoryNeeded(count: number): number {
  return count * SERVER_MEMORY_BYTES + DOCKER_HEADROOM_BYTES;
}

/** Whether `count` servers fit into Docker's memory (`docker info` MemTotal). */
export function memoryFit(count: number, dockerTotalBytes: number): MemoryFit {
  const fits = Math.max(0, Math.floor((dockerTotalBytes - DOCKER_HEADROOM_BYTES) / SERVER_MEMORY_BYTES));
  const needBytes = memoryNeeded(count);
  return { fits: Math.min(fits, MAX_SERVERS), needBytes, ok: needBytes <= dockerTotalBytes };
}

/** The rule of the memory check, for its messages: "3.8 GiB each plus 1.5 GiB headroom". */
export function memoryRule(): string {
  return `${gib(SERVER_MEMORY_BYTES)} each plus ${gib(DOCKER_HEADROOM_BYTES)} headroom`;
}

export function gib(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
}

/** Docker's memory figures, e.g. "2.768GiB / 7.748GiB" from `docker stats`, in bytes. */
export function parseDockerBytes(text: string): number | null {
  const match = /^\s*([\d.]+)\s*([KMGT]?i?B)\s*$/i.exec(text);
  if (!match) return null;
  const unit = match[2].toUpperCase();
  const scale: Record<string, number> = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KIB: 1024, MIB: 1024 ** 2, GIB: 1024 ** 3, TIB: 1024 ** 4 };
  const factor = scale[unit];
  return factor === undefined ? null : Number(match[1]) * factor;
}

/**
 * A line the JVM itself writes about running out of memory: its own line ("java.lang.OutOfMemoryError:
 * ...", after "Exception in thread ..." or "Caused by:"), or a logged line at ERROR, WARN or FATAL that
 * names the class. Not a chat line, a player's name or a join line (ctl1: the game port is open to the
 * LAN in offline mode, so a player may be called "OutOfMemoryError"): those are INFO, and a name has
 * no dots.
 */
const JVM_LINE = /^(?:Exception in thread "[^"]*" |Caused by: )?java\.lang\.OutOfMemoryError\b/;
const LOGGED_LINE = /^\[\d\d:\d\d:\d\d\] \[[^\]]*\/(?:ERROR|WARN|FATAL)\]: .*\bjava\.lang\.OutOfMemoryError\b/;

/**
 * The time of the first OutOfMemoryError in a server's log (its "[hh:mm:ss]"), "?" without one, or
 * null when there is none (4o2: docker's health check stays "healthy" after one).
 */
export function firstOutOfMemory(log: string): string | null {
  const lines = log.split("\n").map((l) => l.replace(/\r$/, ""));
  const at = lines.findIndex((l) => JVM_LINE.test(l) || LOGGED_LINE.test(l));
  if (at < 0) return null;
  for (let i = at; i >= Math.max(0, at - 3); i--) {
    const time = /^\[(\d\d:\d\d:\d\d)\]/.exec(lines[i]);
    if (time) return time[1];
  }
  return "?";
}
