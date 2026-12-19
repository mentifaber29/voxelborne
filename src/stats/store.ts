// stats1: the run records' store, one JSON line per record in a file outside every checkout
// (~/.cache/voxelborne/run-stats.jsonl, RUN_STATS_FILE), beside the server locks and the control
// registry: the coordinator's runs start from snapshot copies in temp folders, which go, and their records
// stay. Only appended to (but for removeRecords, fw3), one line in one write and under the store's lock, so
// runs ending side by side do not mix or lose their lines; a run written again (the backfill after a run went on, or a newer extractor)
// is a later line with the same id, and the last line of an id is its record.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LockBusyError, lockWait, setLockWaitMs, withFileLock } from "../brain/memory/files";
import type { RunRecord } from "./types";

export const RUN_STATS_ENV = "RUN_STATS_FILE";

/** The store's file: RUN_STATS_FILE, "off" for none; under the test runner none unless it is set. */
export function statsFile(env: NodeJS.ProcessEnv = process.env): string | null {
  const configured = (env[RUN_STATS_ENV] ?? "").trim();
  if (configured.toLowerCase() === "off") return null;
  if (configured) return path.resolve(configured);
  if (env.NODE_TEST_CONTEXT) return null;
  return path.join(os.homedir(), ".cache", "voxelborne", "run-stats.jsonl");
}

export interface StoreRead {
  /** The last record of each id, in the order the ids first came. */
  records: RunRecord[];
  /** Lines that were not a record (a cut line, another schema), each said once. */
  problems: string[];
}

export function readStore(file: string): StoreRead {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { records: [], problems: [] };
    throw error;
  }
  const byId = new Map<string, RunRecord>();
  const problems: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    try {
      const record = JSON.parse(line) as RunRecord;
      if (record?.schema !== 1 || typeof record.id !== "string") {
        problems.push(`line ${i + 1}: not a run record of schema 1`);
        return;
      }
      byId.set(record.id, record);
    } catch {
      problems.push(`line ${i + 1}: not JSON`);
    }
  });
  return { records: [...byId.values()], problems };
}

/** What a record says, without when it was read and where its trace was: two readings of one run compare equal. */
function essence(record: RunRecord): string {
  const { extractedAt: _at, trace: _trace, ...rest } = record;
  return JSON.stringify(rest);
}

export type SaveChange = "added" | "updated" | "same";

/**
 * Keeps a run's record: appended when the store has none of its id or a different one; nothing written when
 * it says what the stored one says. The stored record's known version stays (the runner read it from the
 * snapshot itself; the backfill only has the folder's name).
 */
export function saveRecord(file: string, record: RunRecord, stored?: RunRecord | null): { change: SaveChange; record: RunRecord } {
  const save = (): { change: SaveChange; record: RunRecord } => {
    const before = stored === undefined ? (readStore(file).records.find((r) => r.id === record.id) ?? null) : stored;
    let next = record;
    if (before) {
      if (before.version.commit !== null && (record.version.commit === null || record.version.source === "path")) next = { ...next, version: before.version };
      if (before.label !== null && next.label === null) next = { ...next, label: before.label };
      if (essence(before) === essence(next)) return { change: "same", record: before };
    }
    fs.appendFileSync(file, `${JSON.stringify(next)}\n`);
    return { change: before ? "updated" : "added", record: next };
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return underStoreLock(file, save);
}

/**
 * fw3: takes runs out of the store: every line whose record has one of these ids or labels (a check run that
 * got in before check runs were kept out, `npm run stats -- remove`). The one change that is not an append:
 * the file is written anew beside itself and put in its place in one step, under the store's lock, so a run
 * that ends meanwhile appends before or after it. Lines that are no record stay as they are.
 */
export function removeRecords(file: string, names: readonly string[]): RunRecord[] {
  const wanted = new Set(names);
  const remove = (): RunRecord[] => {
    let text: string;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
    const recordOf = (line: string): RunRecord | null => {
      try {
        const record = JSON.parse(line) as RunRecord;
        return record && typeof record.id === "string" ? record : null;
      } catch {
        return null; // Not a record: kept.
      }
    };
    // Every line of a run goes (a run written again is a later line of its id), whichever of them had the name.
    const gone = new Map<string, RunRecord>();
    for (const line of lines) {
      const record = recordOf(line);
      if (record && (wanted.has(record.id) || (typeof record.label === "string" && wanted.has(record.label)))) gone.set(record.id, record);
    }
    const kept = lines.filter((line) => {
      const record = recordOf(line);
      return !record || !gone.has(record.id);
    });
    if (gone.size === 0) return [];
    const next = `${file}.${process.pid}.next`;
    fs.writeFileSync(next, kept.map((l) => `${l}\n`).join(""));
    fs.renameSync(next, file);
    return [...gone.values()];
  };
  return underStoreLock(file, remove);
}

/** Longer than a lock is left lying before it counts as nobody's (files.ts): a save waits that out. */
const STORE_LOCK_WAIT_MS = 15_000;

/**
 * One save at a time (docs/docker.md). An append is one write, which a disk of the PC keeps whole, but not
 * every place a container reaches: on a directory of the PC shared into Docker Desktop, three runs saving
 * at the same moment kept 182 of 360 records. Under the lock each one is kept. A save is a few milliseconds
 * at a run's end, so it waits for the lock however short this process's own wait is (an agent's is short,
 * for its event loop). A lock that stays busy for the whole wait is not worth a lost record: the record is
 * then appended without it, as before.
 */
function underStoreLock<T>(file: string, body: () => T): T {
  const wait = lockWait();
  setLockWaitMs(Math.max(wait, STORE_LOCK_WAIT_MS));
  try {
    return withFileLock(file, body);
  } catch (error) {
    if (!(error instanceof LockBusyError)) throw error;
    return body();
  } finally {
    setLockWaitMs(wait);
  }
}
