// The server's difficulty set before an eval's run (stage 5), as tools/coordinator/lockrun.ts does
// before the owner's long runs: the one place the supervisor speaks RCON. The rule:
//
// - only while the supervisor itself holds the server's lock, taken with the lock's own code
//   (src/server/lock.ts tryAcquire, the lock every job of the pool takes) for the same file every other
//   look reads (lockTargetOf: MC_HOST as serverLock and the eval's own lock take it; ctl3's review,
//   point 6), and given back before the run starts; a lock another job holds means nothing is sent (RCON
//   shares one buffer per server: a second connection mixes a running job's answers);
// - one fixed command, `difficulty <d>`, d of the closed set of four (settings.ts DIFFICULTIES), made
//   here and nowhere from a request's text; the server's answer must say the difficulty is d (set now,
//   or already), else the step fails (an "Unknown command" is no difficulty set);
// - the password read from the checkout's .env by the caller at the moment it is needed, given to the
//   RCON client and to nothing else: never in an answer, a label, a log line or the activity;
// - the RCON port is the pool's (src/server/pool.ts), on 127.0.0.1, as lockrun.ts reaches it;
// - the lock is given back for sure (releaseFully): the lock's own release() marks itself done before it
//   removes the file, so a file another program holds open at that moment (Windows) stayed behind with
//   this process as its holder (ctl3's review, point 4). The file is removed here, if it still holds this
//   lock's token, tried for a moment and then again in the background while the supervisor runs; until
//   it is gone the step fails and says so, and Running can clear it (runs.ts boxLockOf).
import fs from "node:fs";
import { ServerBusyError, describeHolder, lockDir, lockPath, MAX_LOCK_FILE_BYTES, tryAcquire, type AcquireOptions, type LockTarget } from "../server/lock";
import { poolServer } from "../server/pool";
import { RconClient } from "../server/rcon";
import { DIFFICULTIES } from "./settings";
import { Refusal } from "./supervisor";
import type { Difficulty } from "./types";

/** What the step needs of an RCON connection. */
export interface RconLike {
  send(command: string): Promise<string>;
  close(): void;
}

/** What the step needs of a lock: the one tryAcquire gives (its file and token, to remove it for sure). */
export interface HeldLock {
  release(): void;
  readonly file?: string;
  readonly holder?: { token: string };
}

/** The job a lock of this step names: the page may clear such a lock when its process is this supervisor. */
export const DIFFICULTY_JOB = /^supervisor: difficulty (?:peaceful|easy|normal|hard) before run [0-9a-f]{12}$/;

/** Pool server n's lock as every look takes it: MC_HOST (else 127.0.0.1) and the game's port, as serverLock (dockerPool.ts) and the eval's own lock do. */
export function lockTargetOf(n: number, env: NodeJS.ProcessEnv = process.env): LockTarget {
  return { host: (env.MC_HOST ?? "").trim() || "127.0.0.1", port: poolServer(n).gamePort, server: n };
}

export interface DifficultyOptions {
  /** RCON_PASSWORD of the checkout's .env, read at this moment; empty: nothing is tried. */
  password: string;
  /** Where MC_HOST and MC_LOCK_DIR are read; default the process's (the supervisor's, with .env loaded). */
  env?: NodeJS.ProcessEnv;
  /** The lock's code; a test gives its own directory or probe. */
  acquire?: (target: LockTarget, job: string) => HeldLock | ServerBusyError;
  lockOptions?: AcquireOptions;
  connect?: (o: { host: string; port: number; password: string; timeoutMs: number }) => Promise<RconLike>;
  /** Hides a secret in what is said (the run's errorLine does it again). */
  clean?: (text: string) => string;
  /** How long the lock's removal is tried before the step gives up on it (then it is tried in the background). */
  releaseMs?: number;
}

/** The one command the supervisor sends: made here from the closed set, nothing else. */
export function difficultyCommand(d: string): string {
  if (!(DIFFICULTIES as readonly string[]).includes(d)) throw new Error("a difficulty is peaceful, easy, normal or hard");
  return `difficulty ${d}`;
}

/** Whether the server's answer says the difficulty is d: "The difficulty has been set to Easy", "The difficulty did not change; it is already set to easy". */
export function confirmsDifficulty(answer: string, d: string): boolean {
  return new RegExp(`\\b(?:set|already set) to ${d}\\b`, "i").test(answer);
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The lock's file removed if it still holds `token`; true when it is gone (or another's now). */
function removeIfOurs(file: string, token: string): boolean {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_LOCK_FILE_BYTES) return true;
    const now = JSON.parse(fs.readFileSync(file, "utf8")) as { token?: unknown };
    if (now.token !== token) return true;
    fs.rmSync(file);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

/** Locks whose file could not be removed yet: tried again every 2 s for 10 minutes while the supervisor runs. */
const leftBehind = new Map<string, { token: string; until: number }>();
let retrying: NodeJS.Timeout | null = null;

function retryLater(file: string, token: string): void {
  leftBehind.set(file, { token, until: Date.now() + 10 * 60_000 });
  if (retrying) return;
  retrying = setInterval(() => {
    for (const [f, l] of leftBehind) if (removeIfOurs(f, l.token) || Date.now() > l.until) leftBehind.delete(f);
    if (leftBehind.size === 0 && retrying) {
      clearInterval(retrying);
      retrying = null;
    }
  }, 2000);
  retrying.unref();
}

/**
 * Gives a lock back for sure: the lock's own release(), then, while its file still holds this lock's
 * token, its removal tried again for `ms`; after that again in the background. True when it is gone.
 */
export async function releaseFully(lock: HeldLock, ms = 3000): Promise<boolean> {
  try {
    lock.release();
  } catch {
    // tried again below
  }
  if (!lock.file || !lock.holder) return true;
  const until = Date.now() + ms;
  for (;;) {
    if (removeIfOurs(lock.file, lock.holder.token)) return true;
    if (Date.now() >= until) break;
    await sleep(100);
  }
  retryLater(lock.file, lock.holder.token);
  return false;
}

/**
 * Sets pool server n's difficulty under its lock: the lock taken (refused when another job holds it),
 * one command sent, its answer checked, the connection closed and the lock given back for sure. Returns
 * what the server answered, in a line.
 */
export async function setDifficultyUnderLock(n: number, difficulty: Difficulty, job: string, o: DifficultyOptions): Promise<string> {
  const command = difficultyCommand(difficulty);
  if (!o.password) throw new Refusal(409, "RCON_PASSWORD is not set in the checkout's .env: the difficulty cannot be set (choose \"as it is\")");
  const env = o.env ?? process.env;
  const target = lockTargetOf(n, env);
  const options: AcquireOptions = { dir: lockDir(env), ...o.lockOptions };
  const taken = o.acquire ? o.acquire(target, job) : tryAcquire(target, job, options);
  if (taken instanceof ServerBusyError) {
    const clean = o.clean ?? ((t: string) => t);
    throw new Refusal(409, `server ${n} is in use by ${clean(describeHolder(taken.holder)).slice(0, 400)}: its difficulty was not set, and the run does not start`);
  }
  let answer = "";
  let failure: unknown = null;
  try {
    const connect = o.connect ?? ((c) => RconClient.connect(c));
    const rcon = await connect({ host: "127.0.0.1", port: poolServer(n).rconPort, password: o.password, timeoutMs: 4000 });
    try {
      answer = (await rcon.send(command)).replace(/\s+/g, " ").trim().slice(0, 200);
    } finally {
      rcon.close();
    }
  } catch (error) {
    failure = error;
  }
  const given = await releaseFully(taken, o.releaseMs);
  if (failure) throw failure;
  if (!confirmsDifficulty(answer, difficulty)) throw new Refusal(502, `server ${n} did not confirm the difficulty ${difficulty} (it answered: ${answer || "nothing"}): the run does not start`);
  if (!given) {
    throw new Refusal(409, `server ${n}'s lock could not be given back after its difficulty was set (${target.host}:${target.port}'s lock file is held open by another program): it is tried again in the background, and Running can clear it; the run does not start`);
  }
  return answer;
}

/** The lock file of server n, for a test or the page's clearing. */
export const lockFileOf = (n: number, env: NodeJS.ProcessEnv = process.env): string => lockPath(lockTargetOf(n, env), lockDir(env));
