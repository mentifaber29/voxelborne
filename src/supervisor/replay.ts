// ServerReplay's recording (stage 6 of docs/plans/dashboard-control.md), as the mod's commands behave
// (ServerReplay 3.3.1+1.21.11 and the library it bundles; docs/phases/ctl4.md, section 1):
//
//   replay start chunks around <cx> <cz> radius <r> in <dimension> named <name>
//   replay stop chunks named <name> [<save>]     (save is true when left out)
//   replay status
//
// Permission "server-replay.commands.replay", else op level 4: the server's console and RCON have it, and
// none of these three needs a player. Chunk coordinates, not block coordinates. A chunk recording ends
// only by its stop, by the config's limits (none set in the pool's) or when the server stops (it is saved
// then). A player recording (`replay start players <name>`) needs the player online, so it cannot be
// started before a run, while the supervisor holds the lock; it is left out (ctl4.md says why).
//
// Every command is made here from closed sets and bounds: a name of two fixed forms (the page's, a run's
// with the run's id), whole numbers within the world, a radius of 1 to 8 and three dimensions.
import fs from "node:fs";
import path from "node:path";
import { RECORD_RADIUS } from "./runDescription";
import { Refusal } from "./supervisor";

/** The dimensions a recording can be in, as the game names them. */
export const DIMENSIONS = ["minecraft:overworld", "minecraft:the_nether", "minecraft:the_end"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
/** Chunks around the centre: 1 is 3 by 3, 8 is 17 by 17 (289 chunks, all loaded when it starts). */
export const RADIUS = RECORD_RADIUS;
/** The world's border is 29,999,984 blocks out: 1,874,999 chunks. */
const MAX_CHUNK = 1_874_999;
/** The page's own recording on a server: one at a time. */
export const PAGE_RECORDING = "page";
/** A run's recording: `run-<the run's id>`. */
export const RUN_RECORDING = /^run-[0-9a-f]{12}$/;
const NAME = /^(?:page|run-[0-9a-f]{12})$/;

export interface ChunkArea {
  cx: number;
  cz: number;
  radius: number;
  dimension: Dimension;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `{cx, cz, radius, dimension}` and nothing else, each checked; a Refusal (422) says what is wrong. */
export function chunkAreaOf(raw: unknown): ChunkArea {
  if (!isRecord(raw)) throw new Refusal(422, "the body must be {cx, cz, radius, dimension}");
  if (Object.keys(raw).some((k) => !["cx", "cz", "radius", "dimension"].includes(k))) throw new Refusal(422, "the body takes only cx, cz, radius and dimension");
  const { cx, cz, radius, dimension } = raw;
  for (const [name, v] of [["cx", cx], ["cz", cz]] as const) {
    if (typeof v !== "number" || !Number.isInteger(v) || Math.abs(v) > MAX_CHUNK) throw new Refusal(422, `${name} is a chunk's whole number within the world (at most ${MAX_CHUNK} from 0)`);
  }
  if (typeof radius !== "number" || !Number.isInteger(radius) || radius < RADIUS.min || radius > RADIUS.max) throw new Refusal(422, `radius is a whole number from ${RADIUS.min} to ${RADIUS.max}`);
  if (typeof dimension !== "string" || !(DIMENSIONS as readonly string[]).includes(dimension)) throw new Refusal(422, `dimension is one of ${DIMENSIONS.join(", ")}`);
  return { cx: cx as number, cz: cz as number, radius, dimension: dimension as Dimension };
}

/** The chunk a block is in (the game's own: floor of a sixteenth). */
export const chunkOf = (block: number): number => Math.floor(block / 16);

/** The area a run is recorded in: around "x,z" (blocks; the run's own or the eval's origin), else chunk 0,0. */
export function runArea(around: string, radius: number): ChunkArea {
  const at = /^(-?\d{1,8}),(-?\d{1,8})$/.exec(around);
  return { cx: at ? chunkOf(Number(at[1])) : 0, cz: at ? chunkOf(Number(at[2])) : 0, radius, dimension: "minecraft:overworld" };
}

function checkName(name: string): void {
  if (!NAME.test(name)) throw new Error("a recording's name is the page's or a run's");
}

/** The start, made from a checked area and one of the two names. */
export function startCommand(area: ChunkArea, name: string): string {
  checkName(name);
  const a = chunkAreaOf(area);
  return `replay start chunks around ${a.cx} ${a.cz} radius ${a.radius} in ${a.dimension} named ${name}`;
}

/** The stop, saved (the mod's default). */
export function stopCommand(name: string): string {
  checkName(name);
  return `replay stop chunks named ${name}`;
}

export const STATUS_COMMAND = "replay status";

/** "Successfully started chunk replay: <id>"; "Failed to start chunk recorder, already exists". */
export function startOutcome(answer: string): "started" | "exists" | "other" {
  if (/Successfully started chunk replay/i.test(answer)) return "started";
  if (/already exists/i.test(answer)) return "exists";
  return "other";
}

/** "Successfully stopped chunk recording '<name>'"; "No such recorder with name '<name>' exists". */
export function stopOutcome(answer: string, name: string): "stopped" | "none" | "other" {
  checkName(name);
  if (answer.includes(`Successfully stopped chunk recording '${name}'`)) return "stopped";
  if (answer.includes(`No such recorder with name '${name}'`)) return "none";
  return "other";
}

export interface ReplayStatus {
  /** The chunk recordings' names; null when the answer did not say (another mod's or a changed text). */
  chunks: string[] | null;
  /** Whether players are recorded (their names are not given on). */
  players: boolean | null;
  /** Recordings being written after their stop. */
  saving: number;
}

/**
 * `replay status`'s answer: "Replay Status:", then "Not Currently Recording Players" or "Currently
 * Recording Players:" with a line each, the same for chunks, and "Currently Saving:" with a name each.
 * A recorder's line is its kind and its fields in brackets (`...[name=<name>,...]`); only names of the
 * supervisor's two forms are taken from it, the rest is counted.
 */
export function parseStatus(answer: string): ReplayStatus {
  if (!/Replay Status/i.test(answer)) return { chunks: null, players: null, saving: 0 };
  const lines = answer.split(/\r?\n/).map((l) => l.trim());
  let section: "players" | "chunks" | "saving" | null = null;
  const chunks: string[] = [];
  let players: boolean | null = null;
  let chunksSaid = false;
  let saving = 0;
  for (const line of lines) {
    if (/^Not Currently Recording Players/i.test(line)) {
      players = false;
      section = null;
    } else if (/^Currently Recording Players/i.test(line)) {
      players = true;
      section = "players";
    } else if (/^Not Currently Recording Chunks/i.test(line)) {
      chunksSaid = true;
      section = null;
    } else if (/^Currently Recording Chunks/i.test(line)) {
      chunksSaid = true;
      section = "chunks";
    } else if (/^Currently Saving/i.test(line)) {
      section = "saving";
    } else if (section === "chunks" && line) {
      const name = /\bname\s*=\s*([^,\]\s]+)/.exec(line)?.[1] ?? "";
      chunks.push(NAME.test(name) ? name : "another's");
    } else if (section === "saving" && line) {
      saving++;
    }
  }
  return { chunks: chunksSaid ? chunks : null, players, saving };
}

// ---- the files ----------------------------------------------------------------------------------

/** Where the mod writes, by its config's defaults (`./recordings/chunks`, `./recordings/players`), in the server's data directory. */
export const RECORDINGS_DIR = "recordings";
const KINDS = ["chunks", "players"] as const;
/** At most this many files are listed; the rest are counted. */
export const MAX_LISTED = 400;
const MAX_CONFIG_BYTES = 256 * 1024;

export interface RecordingFile {
  kind: "chunks" | "players";
  /** The recorder's directory: a chunk recording's name, a player's id. Cut to 100 characters. */
  name: string;
  /** The file's name (`<yyyy-MM-dd--HH-mm-ss>.mcpr`), cut to 100 characters. */
  file: string;
  bytes: number;
  modifiedAt: string;
}

export interface RecordingFiles {
  /** The directory that holds them. */
  dir: string;
  files: RecordingFile[];
  /** Files past MAX_LISTED, not listed. */
  more: number;
  /** Entries that are no finished recording (being written: no .mcpr yet). */
  partial: number;
  /** Every file's bytes under recordings/; null when unknown. */
  totalBytes: number | null;
  /** Why the files cannot be listed (the config names other directories), or null. */
  problem: string | null;
}

/** The mod's config, read only to see that it writes where the listing looks. */
function configProblem(dataDir: string): string | null {
  const file = path.join(dataDir, "config", "server-replay", "config.json");
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_CONFIG_BYTES) return "ServerReplay's config.json cannot be read";
    const config = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    const chunks = config.chunk_recording_path ?? "./recordings/chunks";
    const players = config.player_recording_path ?? "./recordings/players";
    if (chunks !== "./recordings/chunks" || players !== "./recordings/players") return "ServerReplay's config.json names other directories for its recordings: they are not listed here";
    return null;
  } catch (error) {
    // No config yet: the mod writes its defaults at its first start.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    return "ServerReplay's config.json cannot be read";
  }
}

const isDir = (p: string): boolean => {
  try {
    const s = fs.lstatSync(p);
    return s.isDirectory() && !s.isSymbolicLink();
  } catch {
    return false;
  }
};

/** Files read at most (ctl4's review, point 9: past it the listing says it stopped counting). */
const MAX_SCANNED = 20_000;
/** A recording is not started under this much free space on the disk it is written to. */
export const MIN_FREE_BYTES = 5 * 1024 ** 3;
/** The page's status is asked at most this often per server. */
export const STATUS_EVERY_MS = 10_000;

/** The free bytes of the disk a directory is on, or null when the system does not say. */
export function freeBytesAt(dir: string): number | null {
  try {
    const s = fs.statfsSync(dir);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return null;
  }
}

/**
 * The recordings in a server's data directory, newest first: `recordings/<chunks|players>/<name>/<file>`,
 * two levels, no link followed at any level (`recordings` itself included), all of them sorted before the
 * newest MAX_LISTED are kept and the rest counted; with all their bytes. Reads only; a read error is said in
 * `problem`, never thrown.
 */
export function listRecordings(dataDir: string): RecordingFiles {
  const dir = path.join(dataDir, RECORDINGS_DIR);
  const problem = configProblem(dataDir);
  const out: RecordingFiles = { dir, files: [], more: 0, partial: 0, totalBytes: 0, problem };
  if (problem) return { ...out, totalBytes: null };
  try {
    if (!fs.existsSync(dir)) return out;
    if (!isDir(dir)) return { ...out, totalBytes: null, problem: `${dir} is not a directory (a link or a file): not listed` };
    const all: RecordingFile[] = [];
    let scanned = 0;
    let stopped = false;
    for (const kind of KINDS) {
      const base = path.join(dir, kind);
      if (!isDir(base)) continue;
      for (const name of fs.readdirSync(base)) {
        const sub = path.join(base, name);
        if (!isDir(sub)) continue;
        for (const file of fs.readdirSync(sub)) {
          if (++scanned > MAX_SCANNED) {
            stopped = true;
            break;
          }
          let s: fs.Stats;
          try {
            s = fs.lstatSync(path.join(sub, file));
          } catch {
            continue;
          }
          if (s.isFile()) out.totalBytes = (out.totalBytes ?? 0) + s.size;
          if (!s.isFile() || !file.endsWith(".mcpr")) {
            if (!s.isSymbolicLink()) out.partial++;
            continue;
          }
          all.push({ kind, name: name.slice(0, 100), file: file.slice(0, 100), bytes: s.size, modifiedAt: s.mtime.toISOString() });
        }
        if (stopped) break;
      }
      if (stopped) break;
    }
    all.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
    out.files = all.slice(0, MAX_LISTED);
    out.more = Math.max(0, all.length - MAX_LISTED);
    if (stopped) out.problem = `more than ${MAX_SCANNED.toLocaleString("en-US")} files: only those read are listed and counted`;
    return out;
  } catch (error) {
    return { ...out, files: [], totalBytes: null, problem: `${dir} cannot be read (${(error as NodeJS.ErrnoException).code ?? "an error"})` };
  }
}
