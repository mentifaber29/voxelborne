// Round 25e (docs/phases/25e.md): the Nether's known ways kept on disk, per world, beside the world's places.json (21h: the
// world's directory, BRAIN_MEMORY_DIR/world-<hashed seed>/trails.json), as the body walked them (src/body/trail.ts, trailWalk.ts:
// the owner's word of 2026-12-10, "he should go the known way as far as possible"). Every agent of the world writes its own
// pieces into the one file and reads the others' back, under the file's lock (files.ts), as places.json is shared. The brain
// hands the body this store at every task's start (loop.ts, beside the Nether's record); the body writes an ended piece at once
// and the one being walked every 30 s. The newest TRAIL_POINTS_MAX points are kept; a person may delete the file (the ways are
// then walked anew). An eval run opens a fresh memory directory of its own (src/eval/agents/brainAgent.ts): its trails are its
// own run's.
import fs from "node:fs";
import path from "node:path";
import { decodePoints, encodePoints, prunePieces, type Cell, type TrailBreak, type TrailPiece, type TrailStore } from "../../body/trail";
import { LockBusyError, withFileLock, writeTextAtomic } from "./files";

export const TRAILS_FILE = "trails.json";

const BREAKS: ReadonlySet<string> = new Set<TrailBreak>(["start", "arrival", "respawn", "fall", "teleport", "lava", "ride", "death", "left", "split", "off"]);

/** A piece as the file holds it: times as ISO, the points as "x,y,z x,y,z ...". */
interface StoredPiece {
  id: string;
  by: string;
  began: string;
  ended: string | null;
  from: string;
  to: string | null;
  fellFrom?: string | null;
  points: string;
}

interface TrailsFile {
  version: 1;
  note: string;
  pieces: StoredPiece[];
}

const NOTE =
  "The Nether's ways the agents of this world walked (round 25e): each piece the cells their feet stood on, simplified (the ends of each straight stretch at one height), as x,y,z. A walk to a far goal near one of them follows them first. Delete this file to forget them.";

const toStored = (p: TrailPiece): StoredPiece => ({
  id: p.id,
  by: p.by,
  began: new Date(p.began).toISOString(),
  ended: p.ended === null ? null : new Date(p.ended).toISOString(),
  from: p.from,
  to: p.to,
  ...(p.fellFrom ? { fellFrom: encodePoints([p.fellFrom]) } : {}),
  points: encodePoints(p.points)
});

function fromStored(s: Partial<StoredPiece> | null): TrailPiece | null {
  if (!s || typeof s.id !== "string" || typeof s.by !== "string" || typeof s.points !== "string") return null;
  const began = Date.parse(String(s.began ?? ""));
  const ended = s.ended === null || s.ended === undefined ? null : Date.parse(String(s.ended));
  if (!Number.isFinite(began) || (ended !== null && !Number.isFinite(ended))) return null;
  const points = decodePoints(s.points);
  if (points.length < 2) return null;
  const fell: Cell | undefined = typeof s.fellFrom === "string" ? decodePoints(s.fellFrom)[0] : undefined;
  const from = BREAKS.has(String(s.from)) ? (s.from as TrailBreak) : "start";
  const to = s.to === null || s.to === undefined ? null : BREAKS.has(String(s.to)) ? (s.to as TrailBreak) : "split";
  return { id: s.id, by: s.by, began, ended, from, to, ...(fell ? { fellFrom: fell } : {}), points };
}

/** The pieces in the file (none when there is none; a file that does not read is kept for a person, renamed). */
export function readTrails(file: string): TrailPiece[] {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return [];
  }
  try {
    const v = JSON.parse(text) as Partial<TrailsFile> | null;
    if (v && v.version === 1 && Array.isArray(v.pieces)) return v.pieces.map((p) => fromStored(p)).filter((p): p is TrailPiece => p !== null);
  } catch {
    // damaged: below
  }
  try {
    fs.renameSync(file, `${file}.damaged-${Date.now()}`);
  } catch {
    // another reader moved it first
  }
  return [];
}

/** The file's pieces with `own` (a piece of the same id: own's), the newest TRAIL_POINTS_MAX points. Pure. */
export function mergeTrails(file: readonly TrailPiece[], own: readonly TrailPiece[]): TrailPiece[] {
  const byId = new Map<string, TrailPiece>();
  for (const p of file) byId.set(p.id, p);
  for (const p of own) byId.set(p.id, p);
  return prunePieces([...byId.values()]);
}

/** Writes the pieces (atomically). */
export function writeTrails(file: string, pieces: readonly TrailPiece[]): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const data: TrailsFile = { version: 1, note: NOTE, pieces: pieces.map(toStored) };
  // One piece a line: the points are long, the rest short.
  const lines = data.pieces.map((p) => `    ${JSON.stringify(p)}`);
  writeTextAtomic(file, `{\n  "version": 1,\n  "note": ${JSON.stringify(NOTE)},\n  "pieces": [\n${lines.join(",\n")}${lines.length ? "\n" : ""}  ]\n}\n`);
}

/** The body's store of the trails in `file`: read; written merged with the file under its lock (a busy lock: not now, null). */
export function trailStoreAt(file: string): TrailStore {
  return {
    id: path.resolve(file),
    load: () => readTrails(file),
    save: (own) => {
      try {
        return withFileLock(file, () => {
          const all = mergeTrails(readTrails(file), own);
          writeTrails(file, all);
          return all;
        });
      } catch (error) {
        if (error instanceof LockBusyError) return null;
        throw error;
      }
    }
  };
}

/** The trails of a task store's world (TaskStore.open: `<root>/<world>/`), or null for a store in memory only. */
export function trailStoreOf(tasks: { readonly dir: string | null }): TrailStore | null {
  return tasks.dir ? trailStoreAt(path.join(tasks.dir, TRAILS_FILE)) : null;
}
