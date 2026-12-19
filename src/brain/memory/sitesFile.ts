// Round site2 (docs/phases/site2.md), the owner's word of 2026-12-10. Dieter, on a survival task after his death, called
// mc.collect("*_log", 24, { maxDistance: 64 }) at the beach village and took the logs out of its houses, which a settlement
// of 2026-12-08 had built (runs/2026-12-10_agent_Dieter.jsonl at 1828 s). The owner: "I thought buildings are locked
// and must not be mined". They were, for the process that built them: the ground kept clear
// (src/body/keepClear.ts) was that process's memory alone. A process started anew knew no building until a building task asked
// the planner again (packageTools.ts heldPlan), and a survival task never does.
//
// Now the registry is the world's too: `sites.json` in the world's directory, beside places.json, holds what each owner (a plan's
// id, `build:<bot>` for an agent's own builds, `town:<plan>`) named last. Every change of the registry in the process that entered
// the world is written there (a worker of a team relays its changes to that process, which writes them once), and that process
// puts it all back before its agents start (`keepSitesOfWorld` in cli.ts). A town's site managers are processes of their own with
// the same world: each writes its own owners, under the file's lock, and leaves the others' as they are.
//
// The planner is not asked at the start: it holds the settlements of every world it planned for (MrBob's town of server 7 beside
// the beach village), and their boxes would close ground in a world where they do not stand. An eval run keeps a fresh memory of
// its own and does not come here (the registry stays the process's, as before).
import fs from "node:fs";
import path from "node:path";
import type { KeptSite } from "../../body/keepClear";
import { restoreKeepClear, storeKeepClear } from "../../body/keepClear";
import { withFileLock, writeAtomic } from "./files";
import { worldDirName } from "./store";

/** The world's ground kept clear, in its directory. */
export const SITES_FILE = "sites.json";

/** What the file holds: each owner's sites as it named them last, and when. */
export interface SitesDoc {
  owners: Record<string, { sites: KeptSite[]; at: string }>;
}

/** How long a write that found the file's lock held waits before it tries again. */
const RETRY_MS = 2_000;

/** The file of a world under a memory root. */
export function sitesFileOf(root: string, world: string): string {
  return path.join(root, worldDirName(world), SITES_FILE);
}

const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const column = (v: unknown): v is { x: number; z: number } => !!v && typeof v === "object" && whole((v as { x?: unknown }).x) && whole((v as { z?: unknown }).z);

/** One site as stored, or null when it is not one (a hand's edit, a damaged entry). Unknown fields are left out. */
export function readSite(raw: unknown): KeptSite | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.name !== "string" || !column(r.min) || !column(r.max)) return null;
  const site: KeptSite = { name: r.name, min: { x: r.min.x, z: r.min.z }, max: { x: r.max.x, z: r.max.z } };
  const g = r.guard as Record<string, unknown> | undefined;
  if (g !== undefined) {
    if (!g || typeof g !== "object" || !whole(g.minY) || !whole(g.maxY)) return null;
    site.guard = { minY: g.minY, maxY: g.maxY };
  }
  if (r.road === true) site.road = true;
  if (r.wall === true) site.wall = true;
  if (r.stands === true) site.stands = true;
  if (r.own === true) site.own = true;
  return site;
}

/** The file read: an owner whose list holds no site is left out. A missing file is none; a damaged one is kept aside, and none. */
export function readSitesFile(file: string): SitesDoc {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { owners: {} };
    try {
      fs.renameSync(file, `${file}.damaged-${Date.now()}`);
    } catch {
      // another reader moved it first
    }
    return { owners: {} };
  }
  const owners: SitesDoc["owners"] = {};
  const given = parsed && typeof parsed === "object" ? (parsed as { owners?: unknown }).owners : undefined;
  if (given && typeof given === "object") {
    for (const [owner, entry] of Object.entries(given as Record<string, unknown>)) {
      const list = entry && typeof entry === "object" ? (entry as { sites?: unknown }).sites : undefined;
      const sites = Array.isArray(list) ? list.map(readSite).filter((s): s is KeptSite => s !== null) : [];
      if (sites.length > 0) owners[owner] = { sites, at: typeof (entry as { at?: unknown }).at === "string" ? (entry as { at: string }).at : "" };
    }
  }
  return { owners };
}

/**
 * Writes the registry's changes into one world's file: each owner's list as it was named last, an empty list taking the owner out.
 * A list the file has already (a settlement's poll names its sites again every ten seconds) is not written again. A write that
 * finds the lock held (an agent waits only briefly for one: files.ts setLockWaitMs) or fails is tried again a little later; the
 * registry holds the change meanwhile.
 */
export class SitesKeeper {
  /** Each owner's list as the file has it, as JSON. */
  private readonly written = new Map<string, string>();
  /** Owners whose list is still to be written, with the list. */
  private readonly pending = new Map<string, KeptSite[]>();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    readonly file: string,
    private readonly now: () => Date = () => new Date(),
    private readonly retryMs = RETRY_MS
  ) {}

  /** What the file holds now, read; what was read counts as written. */
  read(): Array<{ owner: string; sites: KeptSite[] }> {
    const doc = readSitesFile(this.file);
    const out = Object.entries(doc.owners).map(([owner, entry]) => ({ owner, sites: entry.sites }));
    for (const { owner, sites } of out) this.written.set(owner, JSON.stringify(sites));
    return out;
  }

  /** One owner's list named anew. */
  note(owner: string, list: readonly KeptSite[]): void {
    const json = JSON.stringify(list);
    if ((this.written.get(owner) ?? "[]") === json) {
      this.pending.delete(owner);
      return;
    }
    this.pending.set(owner, [...list]);
    this.flush();
  }

  /** Writes what is pending; true when nothing is left. */
  flush(): boolean {
    if (this.pending.size === 0) return true;
    const batch = new Map(this.pending);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      withFileLock(this.file, () => {
        const doc = readSitesFile(this.file);
        const at = this.now().toISOString();
        for (const [owner, list] of batch) {
          if (list.length === 0) delete doc.owners[owner];
          else doc.owners[owner] = { sites: list, at };
        }
        writeAtomic(this.file, doc);
      });
    } catch {
      this.later();
      return false;
    }
    for (const [owner, list] of batch) {
      this.written.set(owner, JSON.stringify(list));
      // Named anew while it was written: that one is still to come.
      if (this.pending.get(owner) === list) this.pending.delete(owner);
    }
    return this.pending.size === 0;
  }

  /** No retry from now on (what is pending stays so). */
  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private later(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.retryMs);
    this.timer.unref?.();
  }
}

/** What keepSitesOfWorld did: how many sites of how many owners came back, and the keeper to flush at the end. */
export interface KeptWorld {
  file: string;
  owners: number;
  sites: number;
  keeper: SitesKeeper;
  /** Writes what is pending once more and ends the store (the process ends). */
  close(): void;
}

/**
 * For the process that entered `world` (cli.ts): the sites the world's file holds put back into the registry, and every change
 * from now on written there. Throws only when the file cannot be read at all (then nothing is stored either).
 */
export function keepSitesOfWorld(root: string, world: string, now: () => Date = () => new Date()): KeptWorld {
  const keeper = new SitesKeeper(sitesFileOf(root, world), now);
  const entries = keeper.read();
  restoreKeepClear(entries);
  storeKeepClear((owner, list) => keeper.note(owner, list));
  return {
    file: keeper.file,
    owners: entries.length,
    sites: entries.reduce((n, e) => n + e.sites.length, 0),
    keeper,
    close: () => {
      storeKeepClear(null);
      keeper.flush();
      keeper.stop();
    }
  };
}

/** The console's line for it. */
export function describeKeptWorld(kept: KeptWorld): string {
  return kept.sites === 0
    ? `Ground kept clear (buildings, roads, walls): none stored for this world yet; what the agents plan and build from now on is kept in ${kept.file}.`
    : `Ground kept clear (buildings, roads, walls): ${kept.sites} site${kept.sites === 1 ? "" : "s"} (${kept.owners} settlement${kept.owners === 1 ? "" : "s"} or agents' builds) back from ${kept.file}.`;
}
