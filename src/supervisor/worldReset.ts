// The world's reset (stage 6 of docs/plans/dashboard-control.md), as the owner's coordinator does it
// before every full run (~/.cache/voxelborne/coordinator/reset-world-inner.sh, under the server's
// lock): the server stopped, its world moved aside as `world.prev` (the `world.prev` before it deleted),
// the server started again so that the world is made new from the same seed. The dead run's world stays
// as `world.prev` until the next reset. 21h: with no seed set (the default since 21h: settings.ts isSeedSetting) the new world
// has a random seed: compose gives the image SEED="", and the image writes level-seed= empty into server.properties, which
// the reset keeps (src/brain/memory/worlds21h.itest.ts, step B, on 2026-12-06: test server 4's server.properties said
// level-seed=mcagent-eval, its world was moved aside and the server started with SEED=""; the file then said level-seed= and the
// new world's hashed seed was 9d379a38aaf9c9d6, not mcagent-eval's b5b04c3088a82c4b).
//
// What "the world" is: the directory `world` in the server's data directory. compose.yaml sets no
// LEVEL, so the image's `level-name=world` holds, and a vanilla and a Fabric server keep the Nether and
// the End inside it (`world/DIM-1`, `world/DIM1`; read from server-data-9, a Fabric server). Everything
// else of the data directory stays: server.properties, the mods and their config, ServerReplay's
// recordings, the logs, ops and the whitelist.
//
// Every path is built here from the data directory the supervisor made from the pool's constants
// (src/server/pool.ts) and three fixed names; nothing of a request is in a path. None of them may be a
// link: a link would point the move or the deletion somewhere else.
//
// ctl4's review, point 7: the deletion comes last. The older `world.prev` is first moved aside under a
// fixed third name, `world` then becomes `world.prev`, and only then is the aside one deleted; when the
// second move fails the first is moved back. A move is tried again for about 3 s on EPERM, EBUSY and
// EACCES (Windows holds a file for a moment after the server's stop). All of it without blocking.
import fs from "node:fs";
import path from "node:path";
import { Refusal } from "./supervisor";

/** The world's directory in a server's data directory (the image's level-name). */
export const WORLD_DIR = "world";
/** The world before the last reset, kept until the next one. */
export const PREVIOUS_DIR = "world.prev";
/** The older `world.prev` while the reset moves the world: deleted last. */
export const ASIDE_DIR = "world.prev.deleting";
/** server.properties is read only this far (it is a few KiB). */
const MAX_PROPERTIES_BYTES = 256 * 1024;
/** How long a move is tried again on a file Windows still holds. */
const MOVE_RETRY_MS = 3000;
const MOVE_PAUSE_MS = 200;

export interface WorldDirs {
  world: string;
  previous: string;
  aside: string;
}

export function worldDirs(dataDir: string): WorldDirs {
  return { world: path.join(dataDir, WORLD_DIR), previous: path.join(dataDir, PREVIOUS_DIR), aside: path.join(dataDir, ASIDE_DIR) };
}

/**
 * server.properties' level-name as Java reads it (the last line holds), "none" when the file or the line is
 * not there (a server never started), or a problem when the file cannot be read or is too large.
 */
export function levelNameOf(dataDir: string): { name: string | null } | { problem: string } {
  const file = path.join(dataDir, "server.properties");
  let text: string;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_PROPERTIES_BYTES) return { problem: "its server.properties is not a file of a few KiB" };
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { name: null };
    return { problem: `its server.properties cannot be read (${(error as NodeJS.ErrnoException).code ?? "an error"})` };
  }
  const lines = text.split(/\r?\n/).filter((l) => /^\s*level-name\s*[=:]/.test(l));
  const line = lines.at(-1);
  if (!line) return { name: null };
  // Java's properties escape a colon (`minecraft\:normal`); a level name has none here.
  return { name: line.replace(/^\s*level-name\s*[=:]\s*/, "").replace(/\\(.)/g, "$1").trim() };
}

/** What a directory is, without following a link. */
function kind(p: string): "none" | "directory" | "link" | "other" {
  try {
    const stat = fs.lstatSync(p);
    if (stat.isSymbolicLink()) return "link";
    return stat.isDirectory() ? "directory" : "other";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "none";
    throw error;
  }
}

/**
 * The world before the last reset, with its directory's time, or null without one. That time is when the
 * world was last written (a rename keeps it), which the live test showed: the page says "as of", not
 * "moved aside".
 */
export function previousWorld(dataDir: string): { modifiedAt: string } | null {
  try {
    const p = worldDirs(dataDir).previous;
    if (kind(p) !== "directory") return null;
    return { modifiedAt: fs.statSync(p).mtime.toISOString() };
  } catch {
    return null;
  }
}

/**
 * Why server n's world cannot be reset as it is on the disk, or null. Read before anything is done and
 * again right before the move.
 */
export function worldProblem(n: number, dataDir: string): string | null {
  const { world, previous, aside } = worldDirs(dataDir);
  if (kind(dataDir) !== "directory") return `server ${n}'s data directory ${dataDir} is not a directory: not reset`;
  const level = levelNameOf(dataDir);
  if ("problem" in level) return `server ${n}: ${level.problem}, so which directory is its world is not known: not reset`;
  if (level.name !== null && level.name !== WORLD_DIR) return `server ${n}'s server.properties names its world "${level.name.slice(0, 64)}", not "${WORLD_DIR}": the reset moves only ${WORLD_DIR}, so it is not done`;
  const w = kind(world);
  if (w === "none") return `server ${n} has no world yet (${world}): its first start makes one (from its seed, or of a random one when it has none)`;
  if (w !== "directory") return `server ${n}'s ${WORLD_DIR} is not a directory but ${w === "link" ? "a link" : "a file"}: not reset`;
  const p = kind(previous);
  if (p === "link" || p === "other") return `server ${n}'s ${PREVIOUS_DIR} is ${p === "link" ? "a link" : "a file"}, not a directory: nothing is deleted through it, so the world is not reset`;
  if (kind(aside) !== "none") return `server ${n} has a ${ASIDE_DIR} (left by a reset that could not delete it): remove it by hand first; nothing is deleted that the question did not name`;
  return null;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** A rename, tried again for about 3 s while Windows still holds a file in it. */
export async function renameRetrying(from: string, to: string, rename: (a: string, b: string) => Promise<void> = (a, b) => fs.promises.rename(a, b)): Promise<void> {
  const until = Date.now() + MOVE_RETRY_MS;
  for (;;) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (!(code === "EPERM" || code === "EBUSY" || code === "EACCES") || Date.now() >= until) throw error;
      await sleep(MOVE_PAUSE_MS);
    }
  }
}

export interface MoveOutcome {
  /** An older world.prev was there (and is deleted, or left as world.prev.deleting). */
  replaced: boolean;
  /** The older world.prev could not be deleted: it is left as world.prev.deleting. */
  leftAside: boolean;
}

/**
 * Moves server n's world aside, deleting last: the older `world.prev` to `world.prev.deleting`, `world` to
 * `world.prev`, then the aside one deleted. When the second move fails the first is moved back, and the
 * refusal says what is where. Only while the server is stopped (its container gone).
 */
export async function moveWorldAside(n: number, dataDir: string, o: { rename?: (a: string, b: string) => Promise<void> } = {}): Promise<MoveOutcome> {
  const problem = worldProblem(n, dataDir);
  if (problem) throw new Refusal(409, problem);
  const { world, previous, aside } = worldDirs(dataDir);
  const replaced = kind(previous) === "directory";
  const rename = o.rename;
  if (replaced) {
    try {
      await renameRetrying(previous, aside, rename);
    } catch (error) {
      throw new Error(`${PREVIOUS_DIR} could not be moved aside (${(error as NodeJS.ErrnoException).code ?? "an error"}): ${WORLD_DIR} and ${PREVIOUS_DIR} are where they were`);
    }
  }
  try {
    await renameRetrying(world, previous, rename);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "an error";
    if (!replaced) throw new Error(`${WORLD_DIR} could not be moved to ${PREVIOUS_DIR} (${code}): it is where it was`);
    try {
      await renameRetrying(aside, previous, rename);
    } catch {
      throw new Error(`${WORLD_DIR} could not be moved to ${PREVIOUS_DIR} (${code}), and the older ${PREVIOUS_DIR} could not be moved back: it is ${ASIDE_DIR}; ${WORLD_DIR} is where it was`);
    }
    throw new Error(`${WORLD_DIR} could not be moved to ${PREVIOUS_DIR} (${code}): both are where they were`);
  }
  if (!replaced) return { replaced, leftAside: false };
  try {
    await fs.promises.rm(aside, { recursive: true, force: false, maxRetries: 5, retryDelay: 200 });
    return { replaced, leftAside: false };
  } catch {
    return { replaced, leftAside: true };
  }
}
