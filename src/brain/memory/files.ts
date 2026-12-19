import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Files that several agents (in one process or in several) read and write: a change is a read,
 * change and write under a lock file of a few milliseconds, and a write replaces the file at once
 * (a temporary file renamed into place), so a reader never sees half of one.
 */

/** A lock older than this is removed by whoever wants it (its holder stalled or is on another machine). 28c4: the board's beat on the looks' thread keeps the same rule. */
export const LOCK_STALE_MS = 10_000;
/** This machine's name in a lock file. A container has its own (the box's containers share one, docs/docker.md). */
const HOST = os.hostname();

/** What this process writes into a lock file: "<pid> <machine>" (28c4: the board's beat on the looks' thread writes the same). */
export function lockHolder(): string {
  return `${process.pid} ${HOST}`;
}

/** This machine's name as a lock file has it. */
export function lockHost(): string {
  return HOST;
}
/** How long a change waits for the lock before it gives up. */
const DEFAULT_LOCK_WAIT_MS = 5_000;
let lockWaitMs = DEFAULT_LOCK_WAIT_MS;

/**
 * How long this process waits for a lock. The wait blocks the event loop (a change is a few
 * milliseconds of synchronous file work): fine for a command, not for an agent process, whose
 * physics and reflexes run on that loop. Agents set it short (TaskAgent): a lock still held then
 * gives LockBusyError, and the change is tried again at the next poll or reported to the model.
 */
export function setLockWaitMs(ms: number): void {
  lockWaitMs = Math.max(0, ms);
}

export function lockWait(): number {
  return lockWaitMs;
}

/** The lock stayed held for the whole wait. */
export class LockBusyError extends Error {}

/** What a lock file says: "<pid> <machine>", or a pid alone as written before the machine was. */
export function parseLock(text: string): { pid: number; host: string | null } | null {
  const [pidText, host] = text.trim().split(/\s+/);
  const pid = Number(pidText);
  if (!Number.isInteger(pid) || pid <= 0) return null;
  return { pid, host: host ?? null };
}

/**
 * Whether the process that wrote a lock file is gone (then its lock can go at once). Only a process
 * of this machine can be asked. The lock of another machine's process, or of a container's when
 * this is the PC (and the other way round), stays until it is old: its pid means nothing here, and
 * taking it for a dead one's let both sides change a file at once (a counter raised from the PC and
 * from the box at the same time, 10 s: 83 of 573 changes lost).
 */
function holderGone(lockFile: string): boolean {
  let holder: ReturnType<typeof parseLock>;
  try {
    holder = parseLock(fs.readFileSync(lockFile, "utf8"));
  } catch {
    return false;
  }
  if (!holder || (holder.host !== null && holder.host !== HOST) || holder.pid === process.pid) return false;
  const pid = holder.pid;
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH";
  }
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Writes a file so that a reader never sees half of it: write a temporary file, then rename. */
export function writeAtomic(file: string, data: unknown): void {
  writeTextAtomic(file, `${JSON.stringify(data, null, 2)}\n`);
}

/** The same for a text file (6s: the Markdown files of memory). */
export function writeTextAtomic(file: string, text: string): void {
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmp, text);
  renameIntoPlace(tmp, file);
}

/**
 * Why a lock file could not be made. "held": another holds it. "leaving": its holder is removing it
 * this moment on the other side of a directory shared between the PC and a container, where the
 * removal is not done at once: the box then gets "no such file" though the directory is there, and
 * Windows "not permitted" (the PC and the box changing one file for 10 s: 4 and 2 times). Both mean
 * try again. Anything else is an error, as a missing directory is.
 */
export function lockRefusal(code: string | undefined, directoryExists: () => boolean, platform: NodeJS.Platform = process.platform): "held" | "leaving" | "error" {
  if (code === "EEXIST") return "held";
  if (code === "ENOENT" && directoryExists()) return "leaving";
  if (platform === "win32" && (code === "EPERM" || code === "EACCES")) return "leaving";
  return "error";
}

/** How long a write waits for a reader to let go of the file (Windows): an agent's wait for a lock. */
const RENAME_WAIT_MS = 250;

/**
 * The temporary file into the file's place. Windows refuses the rename while another process holds
 * the file open in a way that does not allow it. Node's own readers allow it; a container that reads
 * the file through Docker Desktop does not (the PC writing a file the box read at the same time: 196
 * of 710 writes failed with EPERM, none the other way round). Such a reader is done in a millisecond
 * or two, so the rename is tried again for a moment; what still fails is thrown as before, and the
 * temporary file is not left behind. Exported, with the rename and the platform, for the tests.
 */
export function renameIntoPlace(tmp: string, file: string, rename: (from: string, to: string) => void = fs.renameSync, platform: NodeJS.Platform = process.platform): void {
  const deadline = Date.now() + RENAME_WAIT_MS;
  for (;;) {
    try {
      rename(tmp, file);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      const held = platform === "win32" && (code === "EPERM" || code === "EACCES" || code === "EBUSY");
      if (!held || Date.now() > deadline) {
        try {
          fs.rmSync(tmp, { force: true });
        } catch {
          // the error below is the one to tell
        }
        throw error;
      }
      sleepSync(5);
    }
  }
}

/**
 * Runs `body` while holding `<file>.lock`, an exclusive lock file holding the holder's pid and its
 * machine. A lock whose process is gone (a killed `--add`) is removed at once; one older than
 * LOCK_STALE_MS (a holder on another machine, or a reused pid) too. The queue, the board and the
 * memory files use it. Code from before the machine was written reads "<pid> <machine>" as no pid
 * and leaves such a lock until it is old, as it should.
 */
export function withFileLock<T>(file: string, body: () => T): T {
  const lockFile = `${file}.lock`;
  const wait = lockWaitMs;
  const deadline = Date.now() + wait;
  for (;;) {
    try {
      fs.writeFileSync(lockFile, lockHolder(), { flag: "wx" });
      break;
    } catch (error) {
      const why = lockRefusal((error as NodeJS.ErrnoException).code, () => fs.existsSync(path.dirname(lockFile)));
      if (why === "error") throw error;
      try {
        if (holderGone(lockFile) || Date.now() - fs.statSync(lockFile).mtimeMs > LOCK_STALE_MS) fs.rmSync(lockFile, { force: true });
      } catch {
        // gone meanwhile
      }
      // A lock that "is being removed" for the whole wait is not that: the error says what it is.
      if (Date.now() > deadline) throw why === "held" ? new LockBusyError(`${file} stayed locked for ${wait} ms`) : error;
      sleepSync(5);
    }
  }
  try {
    return body();
  } finally {
    fs.rmSync(lockFile, { force: true });
  }
}

/** What tells one version of a file from the next: a rename gives a new inode; null when there is none. */
export function fileSignature(file: string): string | null {
  try {
    const s = fs.statSync(file);
    return `${s.ino}:${s.mtimeMs}:${s.size}`;
  } catch {
    return null;
  }
}
