// fw1 (the owner, 2026-12-04): the servers a job makes for itself and throws away.
//
// Before fw1 the server tests and the eval ran on the pool's servers: they built the arena at (8200, 200,
// 8200) and the recorded places into whatever world the server had, and set inventory, time and weather by
// command. The owner: "Tests only on their own throwaway servers with a fixed test seed from now on, and eval
// runs always in fresh new worlds." So a test run and an eval make their servers here, use them, stop them and
// delete what they wrote; a server someone else started is never touched.
//
// A test server is a slot, 1 to MAX_TEST_SERVERS: its own compose project (`voxelborne-test-<t>`), its own
// ports (game 25800 + t, RCON 25900 + t: clear of the pool's two ranges, of the dashboards and the
// pipeline, and of the town's relay at 25981) and its own data directory (`server-data-test-<t>` in the
// main checkout, ignored by git as every `server-data-*`). A job holds the slot's lock from before the
// server is made until after it is gone, so a container or a directory of a slot whose lock is free is
// what a killed job left behind, and the next job clears it.
//
// Two kinds of world: the tests and the eval's short scenarios get the tests' own seed (pool.ts TEST_SEED;
// the recorded places need its ground); a whole run gets a seed drawn for it, written into its trace, and
// its world is kept beside the trace when the server goes.
//
// Not in the box: there is no Docker there. A job in the box names a server the host started (MC_SERVER).
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { COMPOSE_FILE, dockerMemory, type DockerRun } from "./dockerPool";
import { describeHolder, inspectLock, tryAcquire, ServerBusyError, type AcquireOptions, type ServerLock } from "./lock";
import { DOCKER_HEADROOM_BYTES, SERVER_MEMORY_BYTES, gib, memoryRule } from "./pool";
import { besideWorld, hasRecordings, keepRecordings, keepServerLog, recordingsSettled, writeReplayConfig, type RecordSetting } from "./replayRecording";
import { MAX_TEST_SERVERS, TEST_GAME_BASE, TEST_SLOT_LABEL, testServer, testSlots, type TestServer } from "./testSlots";

export * from "./testSlots";
/** A test server's data directory, in the main checkout. */
const DATA_DIR = /^server-data-test-[1-9]\d?$/;

/** A seed for a whole run's world: a 64-bit number as the game draws one for a world with none given. */
export function randomSeed(bytes: Buffer = randomBytes(8)): string {
  return bytes.readBigInt64BE(0).toString();
}

/** What a server test's process is told when its ports are not a test server's. */
export function offTestServer(port: number): string {
  return (
    `the server tests run only on a test server of their own (ports ${TEST_GAME_BASE + 1} to ${TEST_GAME_BASE + MAX_TEST_SERVERS}), not on port ${port}: ` +
    "they build their arena and their recorded places into the world and set time, weather and inventories by command. " +
    "Run them with npm run test:body, npm run test:shards or npm run test:file -- <file>, which make the server and delete it afterwards."
  );
}

/**
 * Whether this process is a server test's: the file it runs is an `*.itest.ts` (node's test runner starts
 * each file in a process of its own, with the file as its script; so does a file run alone). A runner that
 * only names test files in its arguments (test:file, lockrun) is not one. A test file's process is refused
 * off a test server (the eval's settings, src/eval/config.ts).
 */
export function isServerTestProcess(argv: readonly string[] = process.argv): boolean {
  return /\.itest\.ts$/.test(argv[1] ?? "");
}

/** Docker cannot be reached, a slot or the memory for one more server is missing: said in words for the console. */
export class NoTestServerError extends Error {}

/** What `docker compose` gets for a test server: the environment with .env loaded, then the server's own. */
export function testComposeEnv(base: NodeJS.ProcessEnv, server: TestServer, dataDir: string, world: { seed: string; difficulty: string }): NodeJS.ProcessEnv {
  return { ...base, MC_PORT: String(server.gamePort), RCON_PORT: String(server.rconPort), MC_DATA_DIR: dataDir, MC_SEED: world.seed, MC_DIFFICULTY: world.difficulty };
}

function composeArgs(server: TestServer, args: readonly string[]): string[] {
  return ["compose", "-f", COMPOSE_FILE, "-p", server.project, ...args];
}

/** The data directory of a slot in `root`, checked to be one: nothing else is ever deleted here. */
export function testDataDir(root: string, server: TestServer): string {
  if (!DATA_DIR.test(server.dataDir)) throw new Error(`not a test server's data directory: ${server.dataDir}`);
  return path.join(root, server.dataDir);
}

/** Deletes a slot's data directory. A link there is removed as a link: what it points at is not ours. */
export function deleteTestData(root: string, server: TestServer): void {
  const dir = testDataDir(root, server);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(dir);
  } catch {
    return;
  }
  if (stat.isSymbolicLink()) fs.unlinkSync(dir);
  else fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

/** How many servers are up in Docker, the pool's and the test servers' alike (compose.yaml's one service). */
export async function serversUp(docker: DockerRun): Promise<number> {
  const { stdout } = await docker(["ps", "--filter", "label=com.docker.compose.service=mc", "--format", "{{.Names}}"]);
  return stdout.split("\n").filter((s) => s.trim()).length;
}

/** Whether one more server fits beside `up` running ones (the pool's rule: each server's memory plus Docker's headroom). */
export function oneMoreFits(up: number, dockerTotalBytes: number): boolean {
  return (up + 1) * SERVER_MEMORY_BYTES + DOCKER_HEADROOM_BYTES <= dockerTotalBytes;
}

/** A slot's container as Docker has it: whether it runs, and the seed it was made with. Null: there is none. */
export async function testContainer(docker: DockerRun, server: TestServer): Promise<{ running: boolean; healthy: boolean; seed: string | null } | null> {
  let stdout: string;
  try {
    ({ stdout } = await docker(["inspect", server.container]));
  } catch {
    return null;
  }
  try {
    const c = (JSON.parse(stdout) as Array<{ State?: { Running?: boolean; Health?: { Status?: string } }; Config?: { Env?: string[] | null } }>)[0];
    const seed = (c?.Config?.Env ?? []).find((l) => l.startsWith("SEED="))?.slice("SEED=".length) ?? null;
    return { running: c?.State?.Running === true, healthy: c?.State?.Health?.Status === "healthy", seed };
  } catch {
    return null;
  }
}

/** Stops and removes a slot's container; its data stays. Quiet when there is none. */
export async function stopTestServer(docker: DockerRun, server: TestServer, root: string, base: NodeJS.ProcessEnv): Promise<void> {
  await docker(composeArgs(server, ["down"]), { env: testComposeEnv(base, server, testDataDir(root, server), { seed: "", difficulty: "easy" }), timeoutMs: 180000 });
}

/**
 * Makes a slot's server new: what was left of it removed, an empty data directory, the container up and healthy.
 * `record` (rec1): the mod's config that records every player, written before the server's first start.
 */
export async function startTestServer(docker: DockerRun, server: TestServer, root: string, base: NodeJS.ProcessEnv, world: { seed: string; difficulty: string }, record?: RecordSetting): Promise<void> {
  const dataDir = testDataDir(root, server);
  await stopTestServer(docker, server, root, base);
  // fw3: what a killed job left goes, but for a whole run's world it asked to be kept.
  tidyTestServer(root, server, "as-left");
  fs.mkdirSync(dataDir, { recursive: true });
  if (record) writeReplayConfig(dataDir, record);
  await docker(composeArgs(server, ["up", "-d", "--wait", "--wait-timeout", "900"]), { env: testComposeEnv(base, server, dataDir, world), timeoutMs: 960000 });
}

/**
 * Moves a slot's world (Overworld, Nether and End: the directory `world`) to `to`, for a whole run's
 * world that is kept beside its trace. The server must be stopped. False when there was no world.
 */
export function keepWorld(root: string, server: TestServer, to: string): boolean {
  const world = path.join(testDataDir(root, server), "world");
  if (!fs.existsSync(world)) return false;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.renameSync(world, to);
  } catch (error) {
    // Another volume (an --out elsewhere): copied, then removed.
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    fs.cpSync(world, to, { recursive: true });
    fs.rmSync(world, { recursive: true, force: true });
  }
  return true;
}

/** fw3: what is to stay of a server when it is cleared away: its world at this place, with this note beside it (`<world>.json`). */
export type IfGone = Pick<AbandonedServer, "keepWorldAt" | "note">;

/**
 * fw3: a claimed server's `ifGone`, written into its data directory. Whoever clears the slot without the
 * job that made it (the next claim, `npm run test:servers -- clear`, a guard that was told nothing) reads
 * it there, so a whole run's world is not deleted with a server whose job is gone.
 */
const IF_GONE_FILE = "if-gone.json";

function writeIfGone(root: string, server: TestServer, ifGone: IfGone): void {
  try {
    fs.writeFileSync(path.join(testDataDir(root, server), IF_GONE_FILE), `${JSON.stringify(ifGone)}\n`);
  } catch {
    // The world is then not kept by a stranger's clearing; the job's own release keeps it all the same.
  }
}

function readIfGone(root: string, server: TestServer): IfGone | null {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(testDataDir(root, server), IF_GONE_FILE), "utf8")) as IfGone;
    return typeof value?.keepWorldAt === "string" && path.isAbsolute(value.keepWorldAt) ? { keepWorldAt: value.keepWorldAt, ...(value.note && typeof value.note === "object" ? { note: value.note } : {}) } : null;
  } catch {
    return null;
  }
}

/**
 * What is left of a stopped server put away: its world kept where `keep` says (`as-left`: where the job
 * that made it wrote down, if it did), the rest deleted. Returns where the world is now, or null.
 */
export function tidyTestServer(root: string, server: TestServer, keep: IfGone | "as-left"): { world: string | null; problem: string | null } {
  const want = keep === "as-left" ? readIfGone(root, server) : keep;
  let world: string | null = null;
  let problem: string | null = null;
  if (want?.keepWorldAt !== undefined) {
    try {
      if (keepWorld(root, server, want.keepWorldAt)) {
        world = want.keepWorldAt;
        if (want.note) fs.writeFileSync(`${world}.json`, `${JSON.stringify(want.note, null, 2)}\n`);
      }
    } catch (error) {
      problem = `its world could not be kept in ${want.keepWorldAt}: ${error instanceof Error ? error.message : String(error)}`;
    }
    // rec1: what the server recorded and its log follow the world, beside it (run-NN.replay, run-NN.server.log).
    try {
      const dataDir = testDataDir(root, server);
      keepRecordings(dataDir, besideWorld(want.keepWorldAt, "replay"));
      keepServerLog(dataDir, besideWorld(want.keepWorldAt, "server.log"));
    } catch (error) {
      problem = `${problem ? `${problem}; ` : ""}its recordings or log could not be kept beside ${want.keepWorldAt}: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  deleteTestData(root, server);
  return { world, problem };
}

/** The containers that play on a slot's server now and are not the server (TEST_SLOT_LABEL): a run in the box. `all`: ended ones too. */
export async function runsOn(docker: DockerRun, t: number, all = false): Promise<string[]> {
  const { stdout } = await docker(["ps", ...(all ? ["-a"] : []), "-q", "--filter", `label=${TEST_SLOT_LABEL}=${t}`]);
  return stdout.split(/\s+/).filter((id) => id !== "");
}

export interface ClaimOptions {
  /** The job, for the lock ("npm run test:body"). */
  job: string;
  seed: string;
  difficulty: string;
  /**
   * A server of this slot that is up, healthy and of this seed is used as it is (and left up at the end):
   * the switch for the same test file run again and again, where a start costs a minute or two.
   */
  keep?: boolean;
  host?: string;
  lock?: AcquireOptions;
  /** The slots to try, in order (default: all). */
  slots?: readonly number[];
  /**
   * fw3: starts the process that clears the server away when this one is gone without having given it back
   * (killed outright; testServerGuard.ts startGuard). Without one, and always with `keep`, what a killed job
   * left stays until the next claim of the slot or `npm run test:servers -- clear`.
   */
  guard?: GuardStarter;
  /** rec1: the server records every player who joins (replayRecording.ts): a whole run's server. */
  record?: RecordSetting;
  /** For the guard: where a whole run's world goes when the job is gone, and what is written beside it (`<world>.json`). */
  ifGone?: Pick<AbandonedServer, "keepWorldAt" | "note">;
}

/** fw3: a claimed server as its guard knows it: enough to clear it away without the job that made it. */
export interface AbandonedServer {
  t: number;
  /** The main checkout (the data directory's place). */
  root: string;
  host: string;
  /** The job that claimed it, for the lock and the log. */
  job: string;
  keepWorldAt?: string;
  note?: Record<string, unknown>;
}

/** The guard of one claimed server, as the claiming process holds it. */
export interface Guard {
  /** The server was given back in order: the guard ends and does nothing. */
  released(): void;
}
export type GuardStarter = (server: AbandonedServer) => Guard;

export interface ClaimedServer {
  server: TestServer;
  seed: string;
  /** It was up already (keep) and is used as it is. */
  reused: boolean;
  /**
   * Gives the server back: stopped, its world moved to `keepWorldAt` if asked, its data deleted, the
   * lock released. With `keep` it stays up as it is and only the lock goes.
   */
  release(o?: { keepWorldAt?: string }): Promise<{ world: string | null }>;
}

/** A claimed server's release: stopped, its world kept if asked, the rest deleted, the lock and the guard let go. */
function releaser(docker: DockerRun, root: string, base: NodeJS.ProcessEnv, server: TestServer, lock: ServerLock, keep: boolean, guard: Guard | null): ClaimedServer["release"] {
  return async (r = {}) => {
    try {
      if (keep) return { world: null };
      // rec1: a recording is saved when its player has left, and a long one takes a while to pack; the
      // server's stop would cut it (the container is killed ten seconds after it was told to stop).
      const dataDir = testDataDir(root, server);
      if (hasRecordings(dataDir)) await recordingsSettled(dataDir);
      await stopTestServer(docker, server, root, base);
      return { world: tidyTestServer(root, server, { keepWorldAt: r.keepWorldAt }).world };
    } finally {
      lock.release();
      guard?.released();
    }
  };
}

/**
 * fw3: takes over a server that a process before this one claimed for a run that is still there (the
 * supervisor started again: src/supervisor/runs.ts): the slot's lock, which the dead process left to be
 * taken, and with it the release. Null when the slot is another job's.
 */
export function adoptTestServer(docker: DockerRun, root: string, base: NodeJS.ProcessEnv, o: { t: number; job: string; seed: string; host?: string; lock?: AcquireOptions }): ClaimedServer | null {
  const server = testServer(o.t);
  const lock = tryAcquire({ host: (o.host ?? "").trim() || "127.0.0.1", port: server.gamePort, server: null }, o.job, o.lock);
  if (lock instanceof ServerBusyError) return null;
  return { server, seed: o.seed, reused: true, release: releaser(docker, root, base, server, lock, false, null) };
}

/**
 * Takes a free slot and makes its server. Throws NoTestServerError, in words, when Docker is not there, no
 * slot is free or one more server does not fit into Docker's memory.
 *
 * Two claims at once in one process must not overlap (the memory is counted, then the server made): callers
 * with several lanes take their servers one after the other.
 */
export async function claimTestServer(docker: DockerRun, root: string, base: NodeJS.ProcessEnv, o: ClaimOptions): Promise<ClaimedServer> {
  const host = (o.host ?? "").trim() || "127.0.0.1";
  let total: number;
  let up: number;
  try {
    total = await dockerMemory(docker);
    up = await serversUp(docker);
  } catch (error) {
    throw new NoTestServerError(
      `Docker is not reachable (${error instanceof Error ? error.message.split("\n")[0] : String(error)}): a test server cannot be made here. ` +
        "In the box there is no Docker: name a server the host started (MC_SERVER=<n>)."
    );
  }
  const busy: string[] = [];
  for (const t of o.slots ?? testSlots()) {
    const server = testServer(t);
    const target = { host, port: server.gamePort, server: null };
    const status = inspectLock(target, o.lock);
    if (status.state === "held") {
      busy.push(`test server ${t}: ${describeHolder(status.holder)}`);
      continue;
    }
    const lock: ServerLock | ServerBusyError = tryAcquire(target, o.job, o.lock);
    if (lock instanceof ServerBusyError) {
      busy.push(`test server ${t}: ${describeHolder(lock.holder)}`);
      continue;
    }
    // fw3: a run still plays on this slot's server though no job holds it (a run the supervisor started,
    // while the supervisor is away): the slot is that run's until it has ended.
    let playing: string[];
    try {
      playing = await runsOn(docker, t);
    } catch (error) {
      lock.release();
      throw error;
    }
    if (playing.length > 0) {
      lock.release();
      busy.push(`test server ${t}: a run still plays on it though its job is gone (${playing.length} container${playing.length === 1 ? "" : "s"}); it is free once that has ended`);
      continue;
    }
    // fw3: from here on the server is this process's to remove. If the process is killed before it has
    // (while the server starts, during the run, in the middle of the release), its guard does it.
    const guard = o.keep ? null : (o.guard?.({ t, root, host, job: o.job, ...o.ifGone }) ?? null);
    try {
      const there = await testContainer(docker, server);
      const reused = o.keep === true && there?.running === true && there.healthy && there.seed === o.seed;
      if (!reused) {
        // A container of this slot that is still up is a killed job's: it goes first, so it does not count.
        const others = there?.running ? up - 1 : up;
        if (!oneMoreFits(others, total)) {
          throw new NoTestServerError(`no room for a test server: ${others} server(s) are up and Docker has ${gib(total)} (${memoryRule()}). Stop one, or wait for the job that uses it.`);
        }
        await startTestServer(docker, server, root, base, { seed: o.seed, difficulty: o.difficulty }, o.record);
        if (o.ifGone?.keepWorldAt !== undefined) writeIfGone(root, server, o.ifGone);
      }
      return { server, seed: o.seed, reused, release: releaser(docker, root, base, server, lock, o.keep === true, guard) };
    } catch (error) {
      lock.release();
      guard?.released();
      throw error;
    }
  }
  throw new NoTestServerError(`no test server is free (${MAX_TEST_SERVERS} slots):\n  ${busy.join("\n  ")}`);
}

export interface Cleared {
  /** False: the slot was another job's by then, and nothing was touched. */
  cleared: boolean;
  /** Where the world was kept, if it was. */
  world: string | null;
  /** How many containers that played on the server were removed (runs in the box). */
  runs: number;
  why: string;
}

/**
 * fw3 (the owner, 2026-12-04: "a hard abort should be handled cleanly too"): what a job would have
 * done at its end, done for a job that is gone (killed outright: no signal handler ran). Under the slot's
 * lock, which a dead holder leaves to be taken: the containers that play on the server are removed (a run in
 * the box goes on playing without its eval), the server is taken down, a whole run's world is kept where
 * the job would have kept it, the data is deleted. A slot that another job holds by now is not touched.
 *
 * The job may have died while `docker compose up` was making the server, and that command goes on without
 * it: the server is taken down again until none is left (`settle`: the wait between two looks).
 */
export async function clearAbandoned(
  docker: DockerRun,
  base: NodeJS.ProcessEnv,
  gone: AbandonedServer,
  o: { lock?: AcquireOptions; settle?: () => Promise<void> } = {}
): Promise<Cleared> {
  const server = testServer(gone.t);
  const lock = tryAcquire({ host: gone.host, port: server.gamePort, server: null }, `clearing up after ${gone.job}`, o.lock);
  if (lock instanceof ServerBusyError) return { cleared: false, world: null, runs: 0, why: `test server ${gone.t} is another job's by now: ${describeHolder(lock.holder)}` };
  const settle = o.settle ?? (() => new Promise<void>((resolve) => setTimeout(resolve, 2000)));
  try {
    const runs = await runsOn(docker, gone.t, true);
    if (runs.length > 0) await docker(["rm", "-f", ...runs], { timeoutMs: 60000 });
    for (let look = 0; look < 5; look++) {
      await stopTestServer(docker, server, gone.root, base);
      await settle();
      if ((await testContainer(docker, server)) === null) break;
    }
    const { world, problem } = tidyTestServer(gone.root, server, gone.keepWorldAt !== undefined ? { keepWorldAt: gone.keepWorldAt, note: gone.note } : "as-left");
    const why = `test server ${gone.t} of ${gone.job} cleared away${problem ? ` (${problem})` : ""}`;
    return { cleared: true, world, runs: runs.length, why };
  } finally {
    lock.release();
  }
}

/**
 * Every slot whose lock is free and that still has a container or data: what killed jobs left behind. `lockDir`: where the
 * locks are read (the default directory unless given; the tests give their own, as a claim's `lock.dir` does).
 */
export async function leftovers(docker: DockerRun, root: string, host = "127.0.0.1", lockDir?: string): Promise<Array<{ server: TestServer; container: boolean; data: boolean }>> {
  const found: Array<{ server: TestServer; container: boolean; data: boolean }> = [];
  for (const t of testSlots()) {
    const server = testServer(t);
    if (inspectLock({ host, port: server.gamePort, server: null }, lockDir ? { dir: lockDir } : {}).state === "held") continue;
    // fw3: a run that still plays on it holds the slot as a job would.
    if ((await runsOn(docker, t)).length > 0) continue;
    const container = (await testContainer(docker, server)) !== null;
    const data = fs.existsSync(testDataDir(root, server));
    if (container || data) found.push({ server, container, data });
  }
  return found;
}
