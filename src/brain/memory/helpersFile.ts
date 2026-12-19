// Round 21h2 (docs/phases/21h2.md), the owner's word of 2026-12-06, on 21h's open question: "yes, helper programs can be taken
// along across worlds too, build that in, at least for normal agent use. for end/speedrun runs it should start without helper
// programs, with an empty memory so to speak."
//
// The helpers an agent saves (save_helper) are code, not knowledge of a world. Since 21h2 they are one file in the memory root,
// `helpers.json` beside worlds.json, settings.json and budget.json, and every world of that memory reads and writes it
// (MemoryStore: a change is a read, change and write under its lock, as before 21h2 a world's file was). A helper saved in one
// world is there in every other at once: in `npm run agent`, a team, its worker processes, a town's site managers and
// `--beside`, which all open the same root (BRAIN_MEMORY_DIR). The places, the chests, each agent's knowledge.md and
// profile.md, the queue, the plans and the journal stay the world's (worlds.ts).
//
// An eval run opens a fresh temporary memory root of its own (src/eval/agents/brainAgent.ts runMemoryRoot), a short run and a
// whole run alike, so its helpers.json is its own and empty at the start: such a run starts with no helper, as before. A
// resumed run (--resume) gets its old run's helpers into its root (src/eval/resume.ts seedRunMemory), as before.
//
// The gathering: the helpers saved in the worlds' own directories (`world-<hashed seed>/helpers.json` of 21h, and the old
// per-server directories of before 21h, `<host>-<port>/` and `<host>-<port>.aside-<time>/`) go into the root's file, under its
// lock, at the first opening of a store after 21h2 (and again whenever such a file turns up, a copy of the older code having
// written one). Of two helpers of one name the newest (by the time it was saved) is taken; the other, when its code differs,
// is kept in helpers.aside.json with where it came from and why; so are the oldest past MAX_HELPERS. Each world's file is
// renamed helpers.json.migrated and left in its directory. Nothing is deleted.
import fs from "node:fs";
import path from "node:path";
import { withFileLock, writeAtomic } from "./files";
import type { Helper } from "./store";

/** The helpers every world of a memory shares, in its root. */
export const HELPERS_FILE = "helpers.json";
/** Helpers the gathering did not take (a newer one of the same name was taken, or past the limit), kept for a person. */
export const HELPERS_ASIDE_FILE = "helpers.aside.json";
/** The most helpers a memory holds: every program gets them all, and the digest lists them (since 21h2 a memory's, not a world's). */
export const MAX_HELPERS = 60;
/** What a world's own helpers.json is renamed to once gathered. */
export const MIGRATED_SUFFIX = ".migrated";

/** A helper the gathering did not take, with where it was and why. */
export interface HelperAside {
  helper: Helper;
  /** Its file, relative to the memory root (`world-.../helpers.json`, or `helpers.json` for the root's own). */
  from: string;
  why: string;
  /** ISO time of the gathering. */
  at: string;
}

/**
 * Whether a directory of the memory root held a world's memory, by its name: a world's key (`world-...`, 21h), an old
 * per-server directory (`<host>-<port>`) or one moved aside (`<host>-<port>.aside-<time>[-n]`). Nothing else is gathered from:
 * an eval run's temporary root (`mc-brain-memory-<6 characters>`), say, where the memory root is the system's temporary directory.
 */
export function isMemoryDirName(name: string): boolean {
  return /^world-/.test(name) || /-\d{1,5}$/.test(name) || /-\d{1,5}\.aside-\d{8}T\d{6}(-\d+)?$/.test(name);
}

/** The worlds' own helpers.json files under a memory root, by directory name, sorted. */
export function worldHelperFiles(root: string): Array<{ dir: string; file: string }> {
  let names: string[];
  try {
    names = fs
      .readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && isMemoryDirName(d.name))
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
  return names.map((dir) => ({ dir, file: path.join(root, dir, HELPERS_FILE) })).filter((f) => fs.existsSync(f.file));
}

/** A list of helpers as written: [] for none; a damaged file is kept beside, renamed (as the store does), and reads as []. */
export function readHelpers(file: string): Helper[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    try {
      fs.renameSync(file, `${file}.damaged-${Date.now()}`);
    } catch {
      // another reader moved it first
    }
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: Helper[] = [];
  for (const h of parsed as Array<Partial<Helper> | null>) {
    if (!h || typeof h.name !== "string" || h.name === "" || typeof h.code !== "string") continue;
    out.push({ name: h.name, description: typeof h.description === "string" ? h.description : "", code: h.code, time: typeof h.time === "string" ? h.time : "" });
  }
  return out;
}

/**
 * The root's own helpers with the worlds' merged in (pure). The root's keep their order; the worlds' come in by the time they
 * were saved, oldest first, so a new name is added at the end, as save_helper adds it. Of one name the newest is taken (on the
 * same time, the one met first: the root's, then the worlds' in the order given); the other is set aside when its code differs,
 * and is a copy otherwise. Past `max`, the oldest are set aside.
 */
export function mergeHelpers(own: readonly Helper[], worlds: ReadonlyArray<{ from: string; helpers: readonly Helper[] }>, max: number, at: string, ownFrom: string = HELPERS_FILE): { helpers: Helper[]; aside: HelperAside[] } {
  const incoming = worlds.flatMap((w) => w.helpers.map((helper) => ({ helper, from: w.from })));
  const ordered = [
    ...own.map((helper) => ({ helper, from: ownFrom })),
    ...incoming
      .map((c, i) => ({ c, i }))
      .sort((a, b) => a.c.helper.time.localeCompare(b.c.helper.time) || a.i - b.i)
      .map((x) => x.c)
  ];
  let kept: Array<{ helper: Helper; from: string }> = [];
  const aside: HelperAside[] = [];
  const index = new Map<string, number>();
  for (const c of ordered) {
    const i = index.get(c.helper.name);
    if (i === undefined) {
      index.set(c.helper.name, kept.length);
      kept.push(c);
      continue;
    }
    const current = kept[i]!;
    const newer = c.helper.time > current.helper.time;
    const [taken, left] = newer ? [c, current] : [current, c];
    if (newer) kept[i] = c;
    if (left.helper.code === taken.helper.code) continue;
    const when = taken.helper.time || "no time given";
    aside.push({ helper: left.helper, from: left.from, why: `${taken.helper.time > left.helper.time ? "a newer helper" : "a helper saved at the same time"} of this name was taken, from ${taken.from} (saved ${when})`, at });
  }
  if (kept.length > max) {
    const oldest = kept
      .map((k, i) => ({ k, i }))
      .sort((a, b) => a.k.helper.time.localeCompare(b.k.helper.time) || a.i - b.i)
      .slice(0, kept.length - max);
    const drop = new Set(oldest.map((x) => x.i));
    for (const { k } of oldest) aside.push({ helper: k.helper, from: k.from, why: `past the limit of ${max} helpers: the newest ${max} were taken`, at });
    kept = kept.filter((_, i) => !drop.has(i));
  }
  return { helpers: kept.map((k) => k.helper), aside };
}

/** What a gathering did. */
export interface Gathered {
  /** The worlds' files taken in: the directory, how many helpers it held, the name it has now (null: it could not be renamed). */
  from: Array<{ dir: string; helpers: number; keptAs: string | null }>;
  /** The helpers the root's file holds now. */
  helpers: number;
  /** Set aside into helpers.aside.json by this gathering. */
  aside: number;
}

/** A world's own file renamed out of the way, never deleted: helpers.json.migrated, or with the time when that is taken. */
function keepAs(file: string): string | null {
  // A damaged file was renamed by its read (readHelpers) already.
  if (!fs.existsSync(file)) return `${HELPERS_FILE}.damaged-<time>`;
  const name = fs.existsSync(`${file}${MIGRATED_SUFFIX}`) ? `${file}${MIGRATED_SUFFIX}-${Date.now()}` : `${file}${MIGRATED_SUFFIX}`;
  try {
    fs.renameSync(file, name);
    return path.basename(name);
  } catch {
    // Held a moment (Windows): left as it is, gathered again at the next opening, which changes nothing.
    return null;
  }
}

/** The helpers set aside so far, read; [] for none. */
function readAside(file: string): HelperAside[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
    return Array.isArray(parsed) ? (parsed as HelperAside[]) : [];
  } catch {
    return [];
  }
}

/**
 * The helpers of the worlds' own directories gathered into the memory root's helpers.json (see the head of this file); null
 * when there were none. Under the root file's lock, the lock every change of the helpers takes, so two processes that open
 * their stores at once gather once.
 */
export function gatherHelpers(root: string, now: () => Date = () => new Date()): Gathered | null {
  if (worldHelperFiles(root).length === 0) return null;
  const target = path.join(root, HELPERS_FILE);
  return withFileLock(target, () => {
    const files = worldHelperFiles(root);
    if (files.length === 0) return null;
    const at = now().toISOString();
    const lists = files.map((f) => ({ from: `${f.dir}/${HELPERS_FILE}`, helpers: readHelpers(f.file) }));
    const merged = mergeHelpers(readHelpers(target), lists, MAX_HELPERS, at);
    writeAtomic(target, merged.helpers);
    if (merged.aside.length > 0) {
      const side = path.join(root, HELPERS_ASIDE_FILE);
      writeAtomic(side, [...readAside(side), ...merged.aside]);
    }
    const from = files.map((f, i) => ({ dir: f.dir, helpers: lists[i]!.helpers.length, keptAs: keepAs(f.file) }));
    return { from, helpers: merged.helpers.length, aside: merged.aside.length };
  });
}

/** One line for the console: what a gathering took in. */
export function describeGathered(g: Gathered, root: string): string {
  const worlds = g.from.map((f) => `${f.dir} (${f.helpers})`).join(", ");
  const left = g.from.filter((f) => f.keptAs === null).map((f) => f.dir);
  return [
    `The helpers saved in the worlds' own directories (${worlds}) are in ${path.join(root, HELPERS_FILE)} now, which every world shares: ${g.helpers} in all.`,
    g.aside > 0 ? `${g.aside} set aside (an older one of a name with other code, or past the limit of ${MAX_HELPERS}), in ${path.join(root, HELPERS_ASIDE_FILE)}.` : "",
    `Each world's old file is kept as ${HELPERS_FILE}${MIGRATED_SUFFIX}.`,
    left.length > 0 ? `Not renamed (held a moment; gathered again at the next start, which changes nothing): ${left.join(", ")}.` : ""
  ]
    .filter(Boolean)
    .join(" ");
}
