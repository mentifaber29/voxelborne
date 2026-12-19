// One lock per server, so two jobs (an eval, a test run, the agent CLI) never share a world.
// The locks live outside the checkout, in ~/.cache/voxelborne/locks (MC_LOCK_DIR), so all
// checkouts and worktrees of the repository see the same ones.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { machineId, sameMachine } from "../core/machine";

export interface LockTarget {
  host: string;
  port: number;
  /** Pool server number, for messages; null outside the pool. */
  server: number | null;
}

export interface LockHolder {
  pid: number;
  hostname: string;
  /** ct44: the machine's own id where it has one (src/core/machine.ts): a hostname given by the network changes. */
  machine?: string;
  /** When the holding process started (ms since the epoch), to tell a reused pid from the holder. */
  processStartedAt: number;
  lockedAt: string;
  /** What holds it, e.g. "eval g1-end-crystals/brain, 2 runs". */
  job: string;
  cwd: string;
  server: number | null;
  address: string;
  token: string;
}

export function lockDir(env: Record<string, string | undefined> = process.env): string {
  const configured = (env.MC_LOCK_DIR ?? "").trim();
  return configured || path.join(os.homedir(), ".cache", "voxelborne", "locks");
}

export function lockPath(target: Pick<LockTarget, "host" | "port">, dir = lockDir()): string {
  const host = target.host.replace(/[^A-Za-z0-9.-]/g, "_");
  return path.join(dir, `server-${host}-${target.port}.lock`);
}

/** Parses `ps -o etime=`: "mm:ss", "hh:mm:ss" or "d-hh:mm:ss", in seconds. */
export function parseEtime(text: string): number | null {
  const match = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/.exec(text);
  if (!match) return null;
  const [, d, h, m, s] = match;
  return Number(d ?? 0) * 86400 + Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s);
}

export interface ProcessProbe {
  /** True when the pid runs, false when it does not, null when that cannot be told. */
  alive(pid: number): boolean | null;
  /** When the pid started (ms since the epoch), or null when unknown. */
  startedAt(pid: number): number | null;
  hostname: string;
  /** ct44: this machine's own id, where it has one. */
  machine?: string | undefined;
}

/**
 * boxlock1: the process a Linux id belongs to, from the "Tgid:" line of /proc/<id>/status. On Linux kill(id, 0) answers
 * for a thread's id as for a process's, and `ps -p` finds no process under it: a lock whose pid had become a thread's was
 * held, with no start to compare. The owner's game of 2026-12-11: the stop killed the box's agent (exit 137) and its lock
 * stayed as pid 171; `npm run up` made the box anew for the next commit, and the next agent refused server 1 as held by
 * pid 171, very likely a thread of its own (a box has about seven thread ids to each process's: Node's and esbuild's).
 */
export function threadGroupOf(status: string): number | null {
  const match = /^Tgid:\s*(\d+)\s*$/m.exec(status);
  return match ? Number(match[1]) : null;
}

/** The id's thread group, where /proc tells it (Linux); null elsewhere (macOS, Windows) or when the id is gone. */
function threadGroup(pid: number): number | null {
  try {
    return threadGroupOf(fs.readFileSync(`/proc/${pid}/status`, "utf8"));
  } catch {
    return null;
  }
}

export const systemProbe: ProcessProbe = {
  alive(pid) {
    // boxlock1: a thread of some process is no process, and so not the holder.
    const group = threadGroup(pid);
    if (group !== null && group !== pid) return false;
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ESRCH") return false;
      // EPERM: it runs, under another user.
      return code === "EPERM" ? true : null;
    }
  },
  startedAt(pid) {
    try {
      const seconds = parseEtime(execFileSync("ps", ["-o", "etime=", "-p", String(pid)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
      return seconds === null ? null : Date.now() - seconds * 1000;
    } catch {
      return null;
    }
  },
  hostname: os.hostname(),
  machine: machineId()
};

/** `ps` reports whole seconds; a start this close to the recorded one is the same process. */
const START_TOLERANCE_MS = 3000;

/**
 * Whether a lock's holder still runs. A lock from another machine (a shared home directory)
 * cannot be checked and counts as held. A pid that runs but started at another time than the
 * holder did was reused by an unrelated process: the holder is dead. Which machine: its own id
 * where both sides have one, else the hostname (ct44: a Mac renamed by its network is the same Mac).
 */
export function holderState(holder: Pick<LockHolder, "pid" | "hostname" | "machine" | "processStartedAt">, probe: ProcessProbe): { state: "held" } | { state: "dead"; reason: string } {
  if (!sameMachine(holder, probe)) return { state: "held" };
  const alive = probe.alive(holder.pid);
  if (alive === false) return { state: "dead", reason: `process ${holder.pid} is gone` };
  if (alive === null) return { state: "held" };
  const started = probe.startedAt(holder.pid);
  if (started !== null && Number.isFinite(holder.processStartedAt) && Math.abs(started - holder.processStartedAt) > START_TOLERANCE_MS) {
    return { state: "dead", reason: `process ${holder.pid} is another process now (started ${new Date(started).toISOString()})` };
  }
  return { state: "held" };
}

export function describeHolder(holder: LockHolder): string {
  const since = new Date(holder.lockedAt);
  const time = Number.isNaN(since.getTime()) ? holder.lockedAt : since.toLocaleTimeString("en-GB", { hour12: false });
  return `${holder.job} (pid ${holder.pid} in ${holder.cwd}, since ${time})`;
}

function targetName(target: LockTarget): string {
  const address = `${target.host}:${target.port}`;
  return target.server !== null ? `server ${target.server} (${address})` : address;
}

export class ServerBusyError extends Error {
  constructor(readonly target: LockTarget, readonly holder: LockHolder) {
    super(
      `${targetName(target)} is in use by ${describeHolder(holder)}. Wait for it to end, or pick another server ` +
        `with MC_SERVER=<n> (see npm run servers:status).`
    );
  }
}

/** A lock file is a few hundred bytes; anything larger is not read (ctl1: the box's containers can write this directory). */
export const MAX_LOCK_FILE_BYTES = 16 * 1024;

function readHolder(file: string): LockHolder | "missing" | "unreadable" {
  let text: string;
  try {
    // ctl1: a directory or a huge file in a lock's place is unreadable, not an error and not read whole.
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_LOCK_FILE_BYTES) return "unreadable";
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "missing";
    throw error;
  }
  try {
    const parsed = JSON.parse(text) as LockHolder;
    return typeof parsed.pid === "number" && typeof parsed.token === "string" ? parsed : "unreadable";
  } catch {
    return "unreadable";
  }
}

export type LockStatus = { state: "free" } | { state: "held"; holder: LockHolder } | { state: "dead"; holder: LockHolder | null; reason: string };

/** What a lock file says now, without touching it. */
export function inspectLock(target: LockTarget, options: { dir?: string; probe?: ProcessProbe } = {}): LockStatus {
  const holder = readHolder(lockPath(target, options.dir));
  if (holder === "missing") return { state: "free" };
  if (holder === "unreadable") return { state: "dead", holder: null, reason: "the lock file is unreadable" };
  const verdict = holderState(holder, options.probe ?? systemProbe);
  return verdict.state === "held" ? { state: "held", holder } : { state: "dead", holder, reason: verdict.reason };
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * A short mutex around taking over a dead lock, so two jobs that both find the same dead lock do
 * not both take it (the second would otherwise remove the first one's fresh lock). A mutex left by
 * a job that died inside it is old after a few seconds and removed.
 */
function withTakeoverMutex<T>(file: string, body: () => T): T {
  const mutex = `${file}.takeover`;
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      fs.mkdirSync(mutex);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        if (Date.now() - fs.statSync(mutex).mtimeMs > 10000) fs.rmdirSync(mutex);
      } catch {
        // gone in the meantime
      }
      if (Date.now() > deadline) throw new Error(`could not take the lock ${file}: ${mutex} stays in the way`);
      sleepSync(50);
    }
  }
  try {
    return body();
  } finally {
    try {
      fs.rmdirSync(mutex);
    } catch {
      // already gone
    }
  }
}

/** Creates the lock file with its whole content at once: a hard link fails if the name exists. */
function createExclusive(file: string, holder: LockHolder): boolean {
  const temp = `${file}.${process.pid}.${holder.token}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(holder, null, 2)}\n`);
  try {
    fs.linkSync(temp, file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  } finally {
    fs.unlinkSync(temp);
  }
}

export interface AcquireOptions {
  dir?: string;
  probe?: ProcessProbe;
  /** For tests: the holder's pid and start, default this process. */
  pid?: number;
  processStartedAt?: number;
}

export class ServerLock {
  private released = false;
  private readonly onExit = (): void => this.release();

  private constructor(readonly target: LockTarget, readonly file: string, readonly holder: LockHolder, readonly tookOver: { holder: LockHolder | null; reason: string } | null) {
    process.once("exit", this.onExit);
  }

  /** Takes the server's lock, or throws ServerBusyError naming the holder. A dead holder's lock is taken over. */
  static acquire(target: LockTarget, job: string, options: AcquireOptions = {}): ServerLock {
    const dir = options.dir ?? lockDir();
    const probe = options.probe ?? systemProbe;
    fs.mkdirSync(dir, { recursive: true });
    const file = lockPath(target, dir);
    const holder: LockHolder = {
      pid: options.pid ?? process.pid,
      hostname: probe.hostname,
      ...(probe.machine !== undefined ? { machine: probe.machine } : {}),
      processStartedAt: options.processStartedAt ?? Date.now() - process.uptime() * 1000,
      lockedAt: new Date().toISOString(),
      job,
      cwd: process.cwd(),
      server: target.server,
      address: `${target.host}:${target.port}`,
      token: randomUUID()
    };
    for (let attempt = 0; attempt < 20; attempt++) {
      if (createExclusive(file, holder)) return new ServerLock(target, file, holder, null);
      const status = inspectLock(target, { dir, probe });
      if (status.state === "free") continue;
      if (status.state === "held") throw new ServerBusyError(target, status.holder);
      const tookOver = withTakeoverMutex(file, () => {
        // Look again inside the mutex: another job may have taken it over already.
        const now = inspectLock(target, { dir, probe });
        if (now.state === "held") throw new ServerBusyError(target, now.holder);
        if (now.state === "dead") {
          const same = status.holder === null || now.holder === null || now.holder.token === status.holder.token;
          if (!same) return null;
          fs.rmSync(file, { force: true });
        }
        return createExclusive(file, holder) ? { holder: now.state === "dead" ? now.holder : null, reason: now.state === "dead" ? now.reason : "" } : null;
      });
      if (tookOver) return new ServerLock(target, file, holder, tookOver);
    }
    throw new Error(`could not take the lock ${file}`);
  }

  /** ct3: a lock is held, not sat beside (ServerSeat). */
  readonly beside: LockHolder | null = null;

  /** Removes the lock if it is still this job's. Safe to call twice. */
  release(): void {
    if (this.released) return;
    this.released = true;
    process.removeListener("exit", this.onExit);
    const current = readHolder(this.file);
    if (typeof current === "object" && current.token === this.holder.token) fs.rmSync(this.file, { force: true });
  }

  /** "took over the lock of eval ... (pid 123 ...): process 123 is gone", or null. */
  takeoverNote(): string | null {
    if (!this.tookOver) return null;
    const who = this.tookOver.holder ? describeHolder(this.tookOver.holder) : "an unreadable lock";
    return `took over ${targetName(this.target)}'s lock from ${who}${this.tookOver.reason ? `: ${this.tookOver.reason}` : ""}`;
  }
}

/** Tries to take the lock; null when another job holds it. */
export function tryAcquire(target: LockTarget, job: string, options: AcquireOptions = {}): ServerLock | ServerBusyError {
  try {
    return ServerLock.acquire(target, job, options);
  } catch (error) {
    if (error instanceof ServerBusyError) return error;
    throw error;
  }
}

/** What an agent process has of its server: the lock itself, or a seat beside the agent that holds it. */
export interface ServerSeat {
  /** The agent job this process runs beside; null when it holds the lock itself. */
  readonly beside: LockHolder | null;
  release(): void;
  takeoverNote(): string | null;
}

/** Whether a lock's holder is an agent process (`npm run agent`), which other agents may run beside. */
export function isAgentJob(holder: LockHolder): boolean {
  return holder.job.startsWith("npm run agent");
}

/**
 * ct3: an agent process on a server that an agent process holds already. A town's site managers
 * are a process each (the owner, 2026-11-30), all on one server, and the lock is one job per
 * server: so a manager's process takes no lock of its own but a seat beside the agent that has it
 * (`npm run agent -- --beside`). Never beside an eval or a test run: those own their world.
 *
 * With nobody holding the server it takes the lock as any agent does. While it sits beside, it
 * looks now and then, and when the holder has gone it takes the lock itself, so that the server
 * stays an agents' server for as long as one of them plays there.
 */
export function seatBeside(target: LockTarget, job: string, options: AcquireOptions & { everyMs?: number } = {}): ServerSeat {
  const first = inspectLock(target, { ...(options.dir ? { dir: options.dir } : {}), ...(options.probe ? { probe: options.probe } : {}) });
  if (first.state !== "held") return asSeat(ServerLock.acquire(target, job, options));
  if (!isAgentJob(first.holder)) throw new ServerBusyError(target, first.holder);
  let own: ServerLock | null = null;
  let released = false;
  const look = (): void => {
    if (own || released) return;
    const now = inspectLock(target, { ...(options.dir ? { dir: options.dir } : {}), ...(options.probe ? { probe: options.probe } : {}) });
    if (now.state === "held") return;
    const taken = tryAcquire(target, job, options);
    if (taken instanceof ServerLock) own = taken;
  };
  const timer = setInterval(look, options.everyMs ?? 5_000);
  timer.unref?.();
  return {
    get beside() {
      return own ? null : first.holder;
    },
    release: () => {
      released = true;
      clearInterval(timer);
      own?.release();
    },
    takeoverNote: () => `runs beside ${describeHolder(first.holder)} on ${targetName(target)}`
  };
}

function asSeat(lock: ServerLock): ServerSeat {
  return { beside: null, release: () => lock.release(), takeoverNote: () => lock.takeoverNote() };
}
