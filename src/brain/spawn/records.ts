import fs from "node:fs";
import path from "node:path";
import { withFileLock, writeAtomic } from "../memory/files";
import { worldDirName } from "../memory/store";

/** One sub-agent that was spawned: kept after the process ends, so a resumed parent knows of it. */
export interface SpawnRecord {
  name: string;
  /** The agent that spawned it, and the task it was spawned for (the parent's queue id). */
  parent: string;
  parentTask: string;
  goal: string;
  depth: number;
  /** Its own queue's task id. */
  taskId: string;
  startedAt: string;
  endedAt?: string;
  /** How its task ended (finished, gave_up, cancelled, left the game: ...). */
  outcome?: string;
}

interface RecordsFile {
  version: 1;
  spawns: SpawnRecord[];
}

/** Records beyond this many drop out, the oldest first. */
const KEEP = 100;

/**
 * `spawn.json` in the world's memory directory: which sub-agents were spawned, for which task, and
 * how they ended. Written by the agent process that spawns (one per server), read again when a
 * parent's task goes on in a later process. In memory only without a directory (tests).
 */
export class SpawnRecords {
  private memory: RecordsFile = { version: 1, spawns: [] };

  private constructor(readonly file: string | null) {}

  static open(root: string, world: string): SpawnRecords {
    const dir = path.join(root, worldDirName(world));
    fs.mkdirSync(dir, { recursive: true });
    return new SpawnRecords(path.join(dir, "spawn.json"));
  }

  static inMemory(): SpawnRecords {
    return new SpawnRecords(null);
  }

  list(): SpawnRecord[] {
    return this.read().spawns.map((r) => ({ ...r }));
  }

  add(record: SpawnRecord): void {
    this.change((file) => {
      file.spawns.push({ ...record });
    });
  }

  /** Notes how a sub-agent's spawned task ended (the latest record with that name and task). */
  end(name: string, taskId: string, outcome: string, at: Date = new Date()): void {
    this.change((file) => {
      const record = [...file.spawns].reverse().find((r) => r.name === name && r.taskId === taskId && !r.endedAt);
      if (!record) return;
      record.endedAt = at.toISOString();
      record.outcome = outcome.slice(0, 300);
    });
  }

  private read(): RecordsFile {
    if (!this.file) return this.memory;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, "utf8")) as RecordsFile;
      return parsed && Array.isArray(parsed.spawns) ? parsed : { version: 1, spawns: [] };
    } catch {
      return { version: 1, spawns: [] };
    }
  }

  private change(apply: (file: RecordsFile) => void): void {
    const write = (): void => {
      const file = this.read();
      apply(file);
      if (file.spawns.length > KEEP) file.spawns.splice(0, file.spawns.length - KEEP);
      if (this.file) writeAtomic(this.file, file);
      else this.memory = file;
    };
    if (this.file) withFileLock(this.file, write);
    else write();
  }
}
