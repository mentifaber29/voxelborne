// Where the supervisor is, for itself and for the control service that passes requests on to it:
// its port, its directory (the settings file and the token) and the token's file.
//
// The directory is NOT the locks' ~/.cache/voxelborne: the box mounts that one read-write into
// every agent's container (compose.agent.yaml), so a token there would be every agent's, and the
// servers' settings could be rewritten from a container. It is ~/.cache/voxelborne-supervisor,
// beside it, which only the box's dashboard gets, read-only.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_SUPERVISOR_PORT = 8780;
export const TOKEN_FILE_NAME = "token";

type Env = Record<string, string | undefined>;

export function supervisorPort(env: Env): number {
  const raw = (env.SUPERVISOR_PORT ?? "").trim();
  if (raw === "") return DEFAULT_SUPERVISOR_PORT;
  const port = Number(raw);
  if (!/^\d{1,5}$/.test(raw) || port < 1 || port > 65535) throw new Error(`SUPERVISOR_PORT must be a port number, got "${raw}"`);
  return port;
}

export function supervisorDir(env: Env): string {
  return path.resolve((env.SUPERVISOR_DIR ?? "").trim() || path.join(os.homedir(), ".cache", "voxelborne-supervisor"));
}

/** The directory the box shares with every agent's container (compose.agent.yaml, BOX_CACHE_DIR). */
export function boxSharedDir(env: Env): string {
  return path.resolve((env.BOX_CACHE_DIR ?? "").trim() || path.join(os.homedir(), ".cache", "voxelborne"));
}

const inside = (dir: string, parent: string): boolean => {
  const rel = path.relative(process.platform === "win32" ? parent.toLowerCase() : parent, process.platform === "win32" ? dir.toLowerCase() : dir);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

/** A path with its links resolved, as far as it exists: the part that does not exist yet is kept as written. */
export function realPath(p: string): string {
  let existing = path.resolve(p);
  const rest: string[] = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync.native(existing), ...rest);
    } catch {
      const parent = path.dirname(existing);
      if (parent === existing) return path.resolve(p);
      rest.unshift(path.basename(existing));
      existing = parent;
    }
  }
}

/**
 * Every directory compose.agent.yaml mounts into an agent's container, as the PC names it: the memory,
 * the ledger, the traces, the structures (relative ones from each checkout the box may be started
 * from), the cache with the locks, and the lock directory itself.
 */
export function agentDirs(env: Env, lockDir: string, checkouts: readonly string[]): string[] {
  const dirs = new Set<string>([boxSharedDir(env), path.resolve(lockDir)]);
  const named = (name: string): string => (env[name] ?? "").trim();
  for (const checkout of checkouts) {
    const at = (p: string): string => path.resolve(checkout, p);
    const memory = named("BOX_MEMORY_DIR") || named("BRAIN_MEMORY_DIR") || "./memory";
    dirs.add(at(memory));
    dirs.add(at(named("BOX_LEDGER_DIR") || named("EVAL_LEDGER_DIR") || named("BRAIN_MEMORY_DIR") || "./memory"));
    dirs.add(at("./runs"));
    dirs.add(at(named("BUILD_STRUCTURES_DIR") || "./structures"));
  }
  return [...dirs];
}

/**
 * Why the supervisor's directory may not be used, or null: never inside a directory that an agent's
 * container gets (nor around one), compared with links resolved.
 */
export function dirRefused(dir: string, env: Env, lockDir: string, checkouts: readonly string[] = []): string | null {
  const mine = realPath(dir);
  for (const shared of agentDirs(env, lockDir, checkouts)) {
    const theirs = realPath(shared);
    if (inside(mine, theirs) || inside(theirs, mine)) return `SUPERVISOR_DIR (${dir}) must lie outside ${shared}: the box mounts that directory into every agent's container`;
  }
  return null;
}

/** The admin token's file (ctl1b: read by `npm run supervisor:pair` on the PC, by nothing else). */
export function tokenFile(env: Env): string {
  return path.join(supervisorDir(env), TOKEN_FILE_NAME);
}

/**
 * The pairing link a person opens on this PC: the supervisor's own address (ctl1c: the page that
 * holds the key is the supervisor's) and the Control page's pairing path.
 */
export function pairLink(env: Env, code: string): string {
  return `http://127.0.0.1:${supervisorPort(env)}/#/control/pair/${code}`;
}

/** A loopback http address with a port: what the supervisor passes requests on to. */
export function loopbackUpstream(raw: string, name: string): { hostname: string; port: number; url: string } | { problem: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { problem: `${name} is not an address: "${raw}"` };
  }
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname) || !url.port || url.pathname !== "/" || url.search || url.username || url.password) {
    return { problem: `${name} must be http://127.0.0.1:<port> (a service on this PC), not "${raw}"` };
  }
  return { hostname: url.hostname, port: Number(url.port), url: `http://${url.hostname}:${url.port}` };
}

const portOf = (raw: string | undefined): string | null => {
  const text = (raw ?? "").trim();
  return /^\d{1,5}$/.test(text) && Number(text) > 0 && Number(text) <= 65535 ? text : null;
};

/**
 * The dashboard the supervisor's page reads its data from (ctl1c): SUPERVISOR_DASHBOARD_URL, else the
 * box's (BOX_CONTROL_PORT), else this PC's (CONTROL_PORT), else 8770. Loopback http only.
 */
export function supervisorDashboard(env: Env): { hostname: string; port: number; url: string } | { problem: string } {
  const named = (env.SUPERVISOR_DASHBOARD_URL ?? "").trim();
  if (named) return loopbackUpstream(named, "SUPERVISOR_DASHBOARD_URL");
  return loopbackUpstream(`http://127.0.0.1:${portOf(env.BOX_CONTROL_PORT) ?? portOf(env.CONTROL_PORT) ?? "8770"}`, "the dashboard's port");
}

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function newToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/** Written so that only this user reads it (on Windows the home directory's own rights hold). */
export function writeToken(file: string, token: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${token}\n`, { mode: 0o600 });
  fs.renameSync(temp, file);
}

/** The token in the file, or null when there is none or it is not one this supervisor writes. */
export function readToken(file: string): string | null {
  try {
    const text = fs.readFileSync(file, "utf8").trim();
    return TOKEN_PATTERN.test(text) ? text : null;
  } catch {
    return null;
  }
}

/** Removes the file if it still holds this token (a second supervisor's is left alone). */
export function removeToken(file: string, token: string): void {
  if (readToken(file) === token) fs.rmSync(file, { force: true });
}

/** Compared in constant time: both sides hashed to the same length first. */
export function tokenMatches(given: string | null | undefined, token: string): boolean {
  if (typeof given !== "string") return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(token).digest();
  return crypto.timingSafeEqual(a, b);
}

/** The values a log line or an error must never carry: .env's keys and passwords, and the token. */
export function secretValues(env: Env, token: string | null): string[] {
  const values = Object.entries(env)
    .filter(([name, value]) => /(KEY|TOKEN|SECRET|PASSWORD)$/i.test(name) && typeof value === "string" && value.trim().length >= 4)
    .map(([, value]) => (value as string).trim());
  if (token) values.push(token);
  return [...new Set(values)].sort((a, b) => b.length - a.length);
}

/**
 * The values to hide in what a run shows (ctl2's review): every value whose name ends in KEY, TOKEN,
 * SECRET or PASSWORD in each source (the checkout's .env as the file says it now, the process's own
 * environment), the value of every name in `names` in each source (a provider's key variable, of any
 * name), and the token. Made at each use, so a key changed in .env since the start is hidden too.
 */
export function secretValuesFrom(sources: ReadonlyArray<Env>, token: string | null, names: readonly string[] = []): string[] {
  const values = new Set<string>();
  for (const env of sources) {
    for (const value of secretValues(env, null)) values.add(value);
    for (const name of names) {
      const value = (env[name] ?? "").trim();
      if (value.length >= 4) values.add(value);
    }
  }
  if (token) values.add(token);
  return [...values].sort((a, b) => b.length - a.length);
}

export const SUPERVISOR_ID_FILE = "supervisor-id";

/**
 * This supervisor's own id, kept in its directory (made once, 12 random hex digits): a run is its own
 * only with this id in its label, so a second supervisor (another directory) never takes the first's.
 */
export function supervisorId(dir: string): string {
  const file = path.join(dir, SUPERVISOR_ID_FILE);
  try {
    const text = fs.readFileSync(file, "utf8").trim();
    if (/^[0-9a-f]{12}$/.test(text)) return text;
  } catch {
    // made below
  }
  const id = crypto.randomBytes(6).toString("hex");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, `${id}
`, { mode: 0o600 });
  return id;
}

export function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) out = out.split(secret).join("[hidden]");
  return out;
}

/** A line of a stack ("    at f (file.js:1:2)"), which no answer carries. */
const STACK_FRAME = /^\s*at\s+\S/;

/**
 * An error's text as an answer says it: the secrets hidden first (ctl1: a secret across the cut would
 * come back in part), the stack's lines left out, the last `lines` lines joined, then cut to `max`
 * characters from the end.
 */
export function errorLine(text: string, secrets: readonly string[], o: { lines?: number; max?: number } = {}): string {
  const kept = redact(text, secrets)
    .split(/\r?\n/)
    .filter((line) => !STACK_FRAME.test(line))
    .map((line) => line.trim())
    .filter(Boolean);
  const said = kept.slice(-(o.lines ?? 6)).join(" / ");
  const max = o.max ?? 800;
  return said.length > max ? `…${said.slice(-max)}` : said;
}

/** The arguments the supervisor takes: none, or --hub (npm run hub). */
export function hubArgument(argv: readonly string[]): boolean | null {
  if (argv.length === 0) return false;
  if (argv.length === 1 && argv[0] === "--hub") return true;
  return null;
}
