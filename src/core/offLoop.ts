// 28c3 (docs/phases/28c3.md, the owner's word of 2026-12-12): the agent's looks that come again and again, off the event
// loop. z28b was kicked after its loop stood 21.5 s in a synchronous call into a share of Docker Desktop that stalled (28c);
// 28c and 28c2 queued the traces. In the owner's agent (`npm run agent` in the box) the trace was the smaller part: its queue
// file in the mounted memory directory was read about 180 times a minute, idle or working (the agent's look every 500 ms,
// the dashboard's every second), and its seat in the mounted lock directory written and the other seats read every 5 s
// (28c2's count). The first of those that met a stall held the bot's loop until the share answered.
//
// Those looks now make their file calls on a thread of their own, the looks' thread (a worker thread): the queue's look
// (src/brain/tasks/queue.ts `looked`, the agent's and the dashboard's) keeps its last answer while a read is under way, and
// the seat's heartbeat (src/server/agentSeats.ts) skips a beat while the last one is under way. The thread makes each call
// synchronously, one at a time, so a file is open only while it is read, as with a read on the event loop before. Node's
// own asynchronous reads (fs.promises.readFile) were tried first and are not that: they open the file and need the event
// loop for each further step (stat, read, close), so a write of the same process (synchronous, under the file's lock)
// found the file still open, and Windows refused its rename (the agent's own tests: EPERM at once).
//
// A stalled share holds whatever thread waits in it, and libuv's pool is small (4 threads unless UV_THREADPOOL_SIZE says
// otherwise); what else waits there (the DNS lookup before a model call, the traces' appends) must not be crowded out. So
// the calls are bounded for the whole process, whatever the number of agents and traces:
//
// - the looks' thread: 1, its own, none of the pool's. Every queue look of the process (each agent's, each sub-agent's,
//   the dashboard's) and the seat's beat wait their turn there as messages, and each of them has one call at most waiting.
// - `appendSlots`: 1 of the pool. The queued traces' appends (28c, 28c2), every writer of the process: one append under way
//   at a time. Before, each writer had one of its own under way, and a root with its sub-agents' traces had five or six.
//
// So a stall holds at most POOL_BOUND (1) of the pool's threads with the round's calls, and three of four stay free.
//
// 28c4 (docs/phases/28c4.md, the owner's word of 2026-12-13): the team's board too. With a teammate the agent read
// board.json every 500 ms (its wait's claim check, a board task's watch), the dashboard every second, and the agent's
// heartbeat read, changed and wrote it under its lock every 5 s, all on the event loop. The looks now read it here
// (src/brain/team/board.ts: one read per board object under way), and the heartbeat's change is a compare-and-swap here
// (`swapLocked`): the change is computed on the event loop from the file as read here, and written here under the board's
// own lock file only when the file is still that one, the lock taken, the file read again, written and the lock given back
// in one call. So the lock is never held while the event loop has a part to do (a change of the same process at once
// would otherwise wait for a beat that waits for it), and no longer than the line's change held it. The lock's rules are
// `withFileLock`'s (src/brain/memory/files.ts): the same file, the same "<pid> <machine>", a holder gone or a lock older
// than LOCK_STALE_MS removed; the wait here is short (a beat that cannot get the lock is skipped).
//
// Off (BRAIN_FILES_OFF_LOOP=off): the looks read and write synchronously and every queued trace appends on its own, as on
// the line (8971e414; for the board 85a32bb3); the looks' thread is never started. A development knob, in the code alone
// (as 28c's and 28c2's), not in .env.example.
import fs from "node:fs";
import { Worker } from "node:worker_threads";

/** 28c3: the agent's repeated looks at its files off the event loop, their calls bounded; off: the line (8971e414). */
export const offLoopKnobs = {
  on: (process.env.BRAIN_FILES_OFF_LOOP ?? "on").trim().toLowerCase() !== "off"
};

/**
 * A fixed number of calls under way at once in the process. A caller takes a slot when one is free, or waits for one in
 * turn (a callback: nothing of the thread pool's while it waits), and gives it back when its call is over.
 */
export class FileSlots {
  private busy = 0;
  private readonly waiting: Array<() => void> = [];
  /** The most slots taken at once since the process began (the tests' and the record's). */
  most = 0;

  constructor(readonly size: number) {}

  /** Slots taken now. */
  get inUse(): number {
    return this.busy;
  }

  /** Callers waiting for a slot now. */
  get queued(): number {
    return this.waiting.length;
  }

  /** `go` is called once a slot is the caller's, with the function that gives it back (once; a second call does nothing). */
  take(go: (give: () => void) => void): void {
    if (this.busy < this.size) this.start(go);
    else this.waiting.push(() => this.start(go));
  }

  private start(go: (give: () => void) => void): void {
    this.busy += 1;
    this.most = Math.max(this.most, this.busy);
    let given = false;
    const give = (): void => {
      if (given) return;
      given = true;
      this.busy -= 1;
      this.waiting.shift()?.();
    };
    try {
      go(give);
    } catch (error) {
      give();
      throw error;
    }
  }
}

/** 28c3: every queued trace's append of the process (28c, 28c2), one at a time in libuv's pool. */
export const appendSlots = new FileSlots(1);
/** 28c3: the most of libuv's pool threads the round's file calls hold at once (the looks have a thread of their own). */
export const POOL_BOUND = appendSlots.size;

/** 28c4: how a locked swap went: written, the lock not had within the wait, or the file not the one expected (its text now). */
export type SwapAnswer =
  | { done: true; heldMs: number; waitedMs: number }
  | { done: false; why: "busy"; waitedMs: number }
  | { done: false; why: "changed"; text: string | null; heldMs: number; waitedMs: number };

/** 28c4: the lock of a swap, as withFileLock has it (src/brain/memory/files.ts). */
export interface SwapLock {
  /** What the lock file says: "<pid> <machine>" (lockHolder). */
  holder: string;
  /** This machine's name, to tell a holder of this machine whose process is gone. */
  host: string;
  /** The most the call waits for the lock; then it answers "busy". */
  waitMs: number;
  /** A lock older than this is removed (LOCK_STALE_MS). */
  staleMs: number;
}

/** 28c3: a file's kind and size, as the looks' thread tells it. */
export interface LookStat {
  isFile: boolean;
  size: number;
}

/** 28c3: the file calls of the looks, each made on the looks' thread; an error keeps its code (ENOENT, EPERM, ...). */
export interface LookFiles {
  readFile(file: string): Promise<string>;
  writeFile(file: string, text: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  /** With its parents, as mkdirSync(dir, { recursive: true }). */
  mkdir(dir: string): Promise<void>;
  readdir(dir: string): Promise<string[]>;
  stat(file: string): Promise<LookStat>;
  /** As rmSync(file, { force: true }). */
  rm(file: string): Promise<void>;
  /**
   * 28c4: `text` written into `file` (a temporary file renamed into place, as writeTextAtomic) under `<file>.lock`, only
   * when the file is still `expected` (null: there is none); the lock taken, the file read, written and the lock given back
   * in this one call, as withFileLock's change does. Otherwise nothing is written: "busy" (the lock not had within
   * `lock.waitMs`) or "changed" with the file's text now, read under the lock.
   */
  swapLocked(file: string, expected: string | null, text: string, lock: SwapLock): Promise<SwapAnswer>;
}

/**
 * For the tests: a share that stalls, from `from` to `to` (ms since the epoch), under `dir`: a call into it begun then
 * waits on the looks' thread until `to`, as a call into Docker Desktop's stalled share does.
 */
export interface StalledShare {
  dir: string;
  from: number;
  to: number;
}

/** The looks' thread: plain JavaScript (no tsx in a worker), each call made synchronously, one message at a time. */
const LOOKS_THREAD = `
const { parentPort, workerData } = require("node:worker_threads");
const fs = require("node:fs");
const path = require("node:path");
const stall = workerData && workerData.stall;
function share(file) {
  if (!stall) return;
  const rel = path.relative(stall.dir, file);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return;
  const now = Date.now();
  if (now >= stall.from && now < stall.to) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, stall.to - now);
}
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
// 28c4: withFileLock's rules (src/brain/memory/files.ts holderGone, lockRefusal, renameIntoPlace), in plain JavaScript.
function holderGone(lockFile, host) {
  let text;
  try {
    text = fs.readFileSync(lockFile, "utf8");
  } catch {
    return false;
  }
  const [pidText, holderHost] = text.trim().split(/\\s+/);
  const pid = Number(pidText);
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if ((holderHost !== undefined && holderHost !== host) || pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return error.code === "ESRCH";
  }
}
function lockRefusal(code, lockFile) {
  if (code === "EEXIST") return "held";
  if (code === "ENOENT" && fs.existsSync(path.dirname(lockFile))) return "leaving";
  if (process.platform === "win32" && (code === "EPERM" || code === "EACCES")) return "leaving";
  return "error";
}
function renameIntoPlace(tmp, file) {
  const deadline = Date.now() + 250;
  for (;;) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (error) {
      const held = process.platform === "win32" && (error.code === "EPERM" || error.code === "EACCES" || error.code === "EBUSY");
      if (!held || Date.now() > deadline) {
        try {
          fs.rmSync(tmp, { force: true });
        } catch {}
        throw error;
      }
      sleepSync(5);
    }
  }
}
function swapLocked(file, expected, text, lock) {
  const lockFile = file + ".lock";
  const began = Date.now();
  const deadline = began + lock.waitMs;
  for (;;) {
    share(lockFile);
    try {
      fs.writeFileSync(lockFile, lock.holder, { flag: "wx" });
      break;
    } catch (error) {
      if (lockRefusal(error.code, lockFile) === "error") throw error;
      try {
        if (holderGone(lockFile, lock.host) || Date.now() - fs.statSync(lockFile).mtimeMs > lock.staleMs) fs.rmSync(lockFile, { force: true });
      } catch {}
      if (Date.now() > deadline) return { done: false, why: "busy", waitedMs: Date.now() - began };
      sleepSync(5);
    }
  }
  const took = Date.now();
  let answer;
  try {
    share(file);
    let now = null;
    try {
      now = fs.readFileSync(file, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (now !== expected) answer = { done: false, why: "changed", text: now };
    else {
      const tmp = file + "." + process.pid + "." + Date.now() + "." + Math.random().toString(36).slice(2) + ".tmp";
      fs.writeFileSync(tmp, text);
      renameIntoPlace(tmp, file);
      answer = { done: true };
    }
  } finally {
    fs.rmSync(lockFile, { force: true });
  }
  answer.heldMs = Date.now() - took;
  answer.waitedMs = took - began;
  return answer;
}
const calls = {
  swapLocked,
  readFile: (file) => (share(file), fs.readFileSync(file, "utf8")),
  writeFile: (file, text) => void (share(file), fs.writeFileSync(file, text)),
  rename: (from, to) => void (share(to), fs.renameSync(from, to)),
  mkdir: (dir) => void (share(dir), fs.mkdirSync(dir, { recursive: true })),
  readdir: (dir) => (share(dir), fs.readdirSync(dir)),
  stat: (file) => {
    share(file);
    const s = fs.statSync(file);
    return { isFile: s.isFile(), size: s.size };
  },
  rm: (file) => void (share(file), fs.rmSync(file, { force: true }))
};
parentPort.on("message", (m) => {
  // 28c4: the tests' end of a thread, between two calls (a swap holds a lock while it runs).
  if (m.op === "end") return void process.exit(0);
  try {
    parentPort.postMessage({ id: m.id, value: calls[m.op](...m.args) });
  } catch (error) {
    parentPort.postMessage({ id: m.id, error: { message: String((error && error.message) || error), code: error && error.code } });
  }
});
`;

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  /** 28c4: a swap's lock file and what it says while the thread holds it. */
  lock?: { file: string; holder: string };
}

/** The looks' thread and the calls that wait for its answer. */
interface LooksThread {
  worker: Worker;
  pending: Map<number, Pending>;
}

let thread: LooksThread | null = null;
let nextId = 1;
let stalled: StalledShare | null = null;
/** The most calls waiting for the looks' thread at once since the process began (the tests' and the record's). */
let mostWaiting = 0;

function looksThread(): LooksThread {
  if (thread) return thread;
  // Plain JavaScript: none of the parent's options (tsx's loader) in it.
  const worker = new Worker(LOOKS_THREAD, { eval: true, execArgv: [], workerData: { stall: stalled } });
  const made: LooksThread = { worker, pending: new Map() };
  worker.unref();
  worker.on("message", (m: { id: number; value?: unknown; error?: { message: string; code?: string } }) => {
    const p = made.pending.get(m.id);
    if (!p) return;
    made.pending.delete(m.id);
    // The thread keeps the process alive only while a call waits for it.
    if (made.pending.size === 0) worker.unref();
    if (m.error) p.reject(Object.assign(new Error(m.error.message), m.error.code ? { code: m.error.code } : {}));
    else p.resolve(m.value);
  });
  // A thread that failed or ended fails its calls; the next call makes a new one.
  const gone = (error: Error): void => {
    // 28c4: a swap the thread was making may have left its lock behind. It says this process's pid, so no other process
    // takes it for a holder that is gone, and it would stand until LOCK_STALE_MS: taken out here, unless a new thread of
    // this process is already about (it may hold the same lock now).
    const alone = thread === made || thread === null;
    if (thread === made) thread = null;
    for (const p of made.pending.values()) {
      if (alone && p.lock) {
        try {
          if (fs.readFileSync(p.lock.file, "utf8") === p.lock.holder) fs.rmSync(p.lock.file, { force: true });
        } catch {
          // no lock left
        }
      }
      p.reject(error);
    }
    made.pending.clear();
  };
  worker.on("error", gone);
  worker.on("exit", (code) => gone(new Error(`the looks' thread ended (${code})`)));
  thread = made;
  return made;
}

function call<T>(op: keyof LookFiles, args: unknown[], lock?: Pending["lock"]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const { worker, pending } = looksThread();
    const id = nextId++;
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject, ...(lock ? { lock } : {}) });
    mostWaiting = Math.max(mostWaiting, pending.size);
    worker.ref();
    worker.postMessage({ op, args, id });
  });
}

/** 28c3: the looks' file calls, on their own thread. */
export const lookFiles: LookFiles = {
  readFile: (file) => call<string>("readFile", [file]),
  writeFile: (file, text) => call<void>("writeFile", [file, text]),
  rename: (from, to) => call<void>("rename", [from, to]),
  mkdir: (dir) => call<void>("mkdir", [dir]),
  readdir: (dir) => call<string[]>("readdir", [dir]),
  stat: (file) => call<LookStat>("stat", [file]),
  rm: (file) => call<void>("rm", [file]),
  swapLocked: (file, expected, text, lock) => call<SwapAnswer>("swapLocked", [file, expected, text, lock], { file: `${file}.lock`, holder: lock.holder })
};

/** 28c3: the looks' calls waiting for their thread now (the one it makes included), and the most at once so far. */
export function looksWaiting(): { now: number; most: number } {
  return { now: thread?.pending.size ?? 0, most: mostWaiting };
}

/**
 * For the tests: the looks' thread ended and made anew at the next call, with a share that stalls (or none), and the
 * count of the most calls waiting begun anew. Calls waiting for the old thread fail.
 */
export async function looksThreadForTests(stall: StalledShare | null): Promise<void> {
  stalled = stall;
  mostWaiting = 0;
  const old = thread;
  if (!old) return;
  thread = null;
  // 28c4: ended between two calls, never inside one: terminate() stopped a swap between the lock file's making and its
  // text, and the empty lock stood for LOCK_STALE_MS. The calls sent to it before are made and answered first, later ones
  // go to a new thread; a thread held in its stall ends when that stall is over.
  const ended = new Promise<void>((resolve) => old.worker.once("exit", () => resolve()));
  old.worker.ref();
  old.worker.postMessage({ op: "end" });
  await ended;
}
