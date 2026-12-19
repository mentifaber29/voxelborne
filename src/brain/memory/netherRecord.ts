// Round 19j3 (docs/phases/19j3.md), the owner's word of 2026-12-04 on 19j2's first question: the first way into
// the Nether is remembered on disk, per world and bot, in the agent's memory directory as the journal and the queue are:
// BRAIN_MEMORY_DIR/<host>-<port>/nether.<bot>.json. 19j2's book of it (src/body/netherFirstFood.ts) lived in the process: an
// `npm run agent` restarted after the first way in (or a new bot object after a reconnect) asked the End run's 40 meals again
// at the next way in, where the gate is 16. The brain hands the body this record at every task's start (loop.ts); the body
// reads it then and writes it as the client's dimension first turns to the Nether. An eval run opens a fresh memory directory
// of its own (src/eval/agents/brainAgent.ts runMemoryRoot): no record there, the first way in is 40 as before; a resumed run
// (11u) is seeded with it when the run it goes on with was in the Nether (src/eval/resume.ts seedRunMemory).
// The file is human-readable JSON written once, atomically; a person may delete it to have the gate of 40 again.
// 19j4 (docs/phases/19j4.md): the directory is the server's (<host>-<port>), not the world's; the body counts the record only
// while the world's own advancements say the bot has been in the Nether ("We Need to Go Deeper", src/body/netherFirstFood.ts),
// so the record of a world since replaced on the same server counts as none.
// 21h (docs/phases/21h.md): the memory directory is the world's now (BRAIN_MEMORY_DIR/world-<hashed seed>/, told by the login,
// src/brain/memory/worlds.ts): a new world on the same server opens a directory of its own, with no record in it. 19j4's
// check stays as the net (a directory copied by hand, a world the registry could not tell apart).
import fs from "node:fs";
import path from "node:path";
import type { NetherRecord } from "../../body/netherFirstFood";
import { agentFileName } from "../tasks/store";

/** What the file holds. */
export interface NetherRecordFile {
  version: 1;
  agent: string;
  /** When this bot first went into the Nether in this world (ISO), as this process saw it. */
  firstWayIn: string;
  note: string;
}

const NOTE = "This bot has been in the Nether in this world: the Nether's food gate is 16 meals from now on, not the End run's 40 of the first way in (round 19j3). Delete this file to have the 40 again. It counts only in the world whose advancements say so (We Need to Go Deeper, round 19j4): in a new world on the same server it is none.";

/** The record's file of `agent` in a world's directory (`<root>/<world>/`, 21h), beside its journal and queue. */
export function netherRecordFile(worldDir: string, agent: string): string {
  return path.join(worldDir, `nether.${agentFileName(agent)}.json`);
}

/** The record as written, or null when there is none (or it cannot be read: a damaged file is kept for a person, renamed). */
export function readNetherRecord(file: string): NetherRecordFile | null {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
  try {
    const v = JSON.parse(text) as Partial<NetherRecordFile> | null;
    if (v && v.version === 1 && typeof v.firstWayIn === "string") return v as NetherRecordFile;
  } catch {
    // damaged: below
  }
  try {
    fs.renameSync(file, `${file}.damaged-${Date.now()}`);
  } catch {
    // another reader moved it first
  }
  return null;
}

/** Writes the record (atomically); true when written. */
export function writeNetherRecord(file: string, agent: string, at: Date = new Date()): boolean {
  const data: NetherRecordFile = { version: 1, agent, firstWayIn: at.toISOString(), note: NOTE };
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
    fs.renameSync(tmp, file);
    return true;
  } catch {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // nothing to clean
    }
    return false;
  }
}

/** The body's view of the record at `file` (read once, written once). */
export function netherRecordAt(file: string, agent: string, now: () => Date = () => new Date()): NetherRecord {
  let known: boolean | null = null;
  return {
    file,
    entered: () => (known ??= readNetherRecord(file) !== null),
    enter: () => {
      if (known) return;
      if (writeNetherRecord(file, agent, now())) known = true;
    }
  };
}

/** The record of a task store's agent in its world (TaskStore.open: `<root>/<world>/`), or null for a store in memory only. */
export function netherRecordOf(tasks: { readonly dir: string | null; readonly agent: string }, now?: () => Date): NetherRecord | null {
  return tasks.dir ? netherRecordAt(netherRecordFile(tasks.dir, tasks.agent), tasks.agent, now) : null;
}
