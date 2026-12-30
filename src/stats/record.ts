// stats1: one record per eval run from its trace (runs/<label>/<stamp>/run-NN.jsonl): when it reached each
// milestone of a whole run, how each death came, what it carried, and the context to filter and correlate by.
// Fed one parsed trace line at a time (traceFile.ts streams a file through it), so a 30 MB trace is never
// held whole. Nothing here throws on a strange line: a field missing is a figure missing.
import { countMeals } from "../core/meals";
import { pearlsOf, rodsOf } from "../core/runItems";
import {
  EXTRACTOR_VERSION,
  LONG_PROMPT_TOKENS,
  MILESTONES,
  PEARLS_TARGET,
  RODS_TARGET,
  modeOf,
  type CarriedGear,
  type CodeVersion,
  type DeathKind,
  type DeathRecord,
  type Milestone,
  type ModelUsage,
  type RunBrain,
  type RunRecord,
  type RunUsage,
  type TokenCount
} from "./types";

/**
 * bench1: the records that each stand for one call of a model (or a few, `calls`), with its tokens as `usage`. Records whose
 * `usage` is a running total (run_end, brain_end, agent_end, agent_task_end, spawn_left) are none of them.
 */
const CALL_TYPES = [
  "brain_llm", "brain_beside", "brain_warm", "brain_room", "brain_navigate", "brain_stuck", "brain_step_packs", "director_llm",
  "agent_task_route", "spawn_plan", "talk_turn", "talk_voice", "talk_promise"
] as const;
const CALLS = new Set<string>(CALL_TYPES);

/** The trace's record types the extraction reads; every other line is skipped before it is parsed. */
export const READ_TYPES = new Set<string>([
  "run_start", "run_end", "state", "death", "equipment", "overlay_start", "chat", "hurt", "brain_tool", "end_exit",
  "brain_config", "brain_start", "director_start", "fresh_world", "spawn_biomes", ...CALL_TYPES
]);

/** A trace with no end whose file changed within this long is a run still going, else one that was stopped. */
export const RUNNING_WITHIN_MS = 10 * 60 * 1000;
/** A death message is looked for this long before and after the death record (z4a: 8 s before, "doomed to fall"). */
const DEATH_CHAT_BEFORE_MS = 12_000;
const DEATH_CHAT_AFTER_MS = 4_000;
/** The last hurt before a death that names its cause when no message came. */
const DEATH_HURT_MS = 15_000;
/** A gap between two states longer than this (a stalled process; states come every 5 s) is not counted as time in a dimension. */
const MAX_STATE_GAP_MS = 120_000;

const ARMOUR_SLOTS = ["helmet", "chestplate", "leggings", "boots"] as const;
const STRONG = /^(iron|diamond|netherite)_/;
/** A piece of the kit: iron or better, or the golden helmet the Nether is entered with (the owner's rule). */
const kitPiece = (name: string): boolean => STRONG.test(name) || name === "golden_helmet";
const SWORDS = ["netherite_sword", "diamond_sword", "iron_sword", "stone_sword", "golden_sword", "wooden_sword"];
/** What counts as having found a fortress: blocks and items only a fortress gives (rods, wart, its bricks). */
const FORTRESS_ITEMS = ["blaze_rod", "nether_wart", "nether_bricks", "nether_brick", "nether_brick_fence", "nether_brick_stairs", "nether_brick_slab", "red_nether_bricks"];
/** Mobs that live only in fortresses (blazes away from a spawner too): a hurt by one says the bot is at one. */
const FORTRESS_MOBS = new Set(["blaze", "wither_skeleton"]);

/** Items whose first carrying is kept, by name, plus the families below (any bed, any boat). */
const FIRST_ITEMS = [
  "crafting_table",
  "stone_pickaxe",
  "iron_ingot",
  "iron_pickaxe",
  "iron_sword",
  "iron_helmet",
  "iron_chestplate",
  "iron_leggings",
  "iron_boots",
  "shield",
  "bucket",
  "water_bucket",
  "flint_and_steel",
  "furnace",
  "diamond",
  "diamond_pickaxe",
  "diamond_sword",
  "diamond_helmet",
  "diamond_chestplate",
  "diamond_leggings",
  "diamond_boots",
  "golden_helmet",
  "obsidian",
  "blaze_rod",
  "blaze_powder",
  "ender_pearl",
  "ender_eye",
  "bow",
  "arrow"
];
const FIRST_FAMILIES: Array<[RegExp, string]> = [
  [/_bed$/, "bed"],
  [/_boat$/, "boat"]
];

export interface ExtractMeta {
  tracePath: string;
  bytes: number;
  /** The file's last change, for telling a run still going from one that was stopped. */
  mtimeMs: number;
  version: CodeVersion;
  /** Now, in epoch ms (tests). */
  now?: number;
}

interface StateRow {
  t: number;
  dimension: string | null;
  health: number | null;
  food: number | null;
  inventory: Record<string, number>;
  x: number | null;
  y: number | null;
  z: number | null;
}

type Worn = Array<string | null>;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const obj = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** 14m: whether a scenario's success (run_start's, as JSON) asks for the dragon's killing blow: alone (before 14m) or in an "all" (DRAGON_KILLED_AND_HOME). */
export function asksForTheDragon(success: unknown): boolean {
  const c = obj(success);
  if (!c) return false;
  if (c.type === "advancement") return c.id === "minecraft:end/kill_dragon";
  return c.type === "all" && Array.isArray(c.of) && c.of.some(asksForTheDragon);
}
const round1 = (n: number): number => Math.round(n * 10) / 10;

function itemName(v: unknown): string | null {
  const o = obj(v);
  return o ? str(o.name) : str(v);
}

function inventoryOf(v: unknown): Record<string, number> {
  const o = obj(v);
  if (!o) return {};
  const out: Record<string, number> = {};
  for (const [k, c] of Object.entries(o)) if (typeof c === "number" && c > 0) out[k] = c;
  return out;
}

/** Four armour pieces of iron or better (worn or carried; a golden helmet for the head), a shield and an iron-or-better sword. */
export function hasFullGear(inventory: Record<string, number>): boolean {
  const names = Object.keys(inventory).filter((k) => inventory[k] > 0);
  const armour = ARMOUR_SLOTS.every((slot) => names.some((n) => n.endsWith(`_${slot}`) && kitPiece(n)));
  const sword = names.some((n) => /^(iron|diamond|netherite)_sword$/.test(n));
  return armour && sword && (inventory.shield ?? 0) > 0;
}

// 11u: in core, so the eval's rods and pearls conditions count as the statistics do.
export { pearlsOf, rodsOf };

export function gearOf(worn: Worn, inventory: Record<string, number>): CarriedGear {
  return {
    armour: [...worn],
    pieces: worn.filter((n) => n !== null && kitPiece(n)).length,
    shield: (inventory.shield ?? 0) > 0,
    sword: SWORDS.find((s) => (inventory[s] ?? 0) > 0) ?? null,
    meals: round1(countMeals(inventory))
  };
}

/** Lines no death says: advancements, joins, the night's skip. */
const NOT_A_DEATH = /has (made the advancement|completed the challenge|reached the goal)|joined the game|left the game|Sleeping through|^\[|^<|Set the|Teleported|Gave |Applied/;

export function looksLikeDeath(message: string): boolean {
  return /^\S+ \S/.test(message) && !NOT_A_DEATH.test(message);
}

/** A death message read: what it says without the name, the mob it names, its kind. */
export function readDeathMessage(message: string): { cause: string; killer: string | null; kind: DeathKind } {
  return readCause(message.replace(/^\S+\s+/, "").trim());
}

/**
 * A death message without the bot's name (a DeathRecord's cause) read: the mob it names, its kind. stats2
 * (docs/phases/stats2.md): "didn't want to live in the same world as <mob>" names its mob (the game's
 * death.attack.outOfWorld.player, the void after a mob's hit).
 */
export function readCause(cause: string): { cause: string; killer: string | null; kind: DeathKind } {
  const by = /\b(?:by|while fighting|to escape|trying to escape|whilst fighting|the same world as) (.+?)(?: using .+| with .+)?$/.exec(cause);
  const killer = by ? by[1].trim() : null;
  // The kind from the words without the killer's name: "was impaled by Drowned" is a shot, not a drowning.
  return { cause, killer, kind: kindOfCause(killer ? cause.replace(killer, "") : cause) };
}

function kindOfCause(cause: string): DeathKind {
  const c = cause.toLowerCase();
  if (/lava|floor was lava/.test(c)) return "lava";
  if (/drown/.test(c)) return "drowning";
  if (/fireballed|shot|impaled|skewered|spit/.test(c)) return "ranged";
  if (/blown up|blew up|went off with a bang|explosion|intentional game design/.test(c)) return "explosion";
  // stats2 (docs/phases/stats2.md): the void before the fall. The game's two void messages (1.21.11, damage type
  // out_of_world, no fall variants) are "fell out of the world" and, after a mob's hit, "didn't want to live in the
  // same world as <mob>"; the first was read as "fell", a fall, so the Runs tab grouped a void death under "fall".
  if (/out of the world|same world as|void/.test(c)) return "void";
  if (/fell|fall|hit the ground|kinetic energy/.test(c)) return "fall";
  if (/burn|flames|crisp|fire/.test(c)) return "fire";
  if (/suffocated|in a wall|squished|crammed/.test(c)) return "suffocation";
  if (/starved/.test(c)) return "starvation";
  if (/magic|withered|poison/.test(c)) return "magic";
  if (/slain|killed|stung|pummeled|clawed|squashed|obliterated|pricked|sonically/.test(c)) return /pricked/.test(c) ? "other" : "melee";
  return "other";
}

/** The kind of a hurt's damage type (the trace's hurt.damage), for a death with no message. */
function kindOfDamage(damage: string | null): DeathKind {
  switch (damage) {
    case "mob_attack":
    case "mob_attack_no_aggro":
    case "player_attack":
    case "sting":
      return "melee";
    case "arrow":
    case "trident":
    case "mob_projectile":
    case "fireball":
    case "spit":
      return "ranged";
    case "lava":
    case "hot_floor":
      return "lava";
    case "on_fire":
    case "in_fire":
    case "campfire":
      return "fire";
    case "drown":
      return "drowning";
    case "fall":
      return "fall";
    case "in_wall":
    case "cramming":
      return "suffocation";
    case "starve":
      return "starvation";
    case "magic":
    case "indirect_magic":
    case "wither":
      return "magic";
    case "explosion":
    case "player_explosion":
      return "explosion";
    case "out_of_world":
      return "void";
    default:
      return "other";
  }
}

const idOf = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, "_");

/** The word deaths are grouped by: the mob for a blow, a shot, a blast or a spell; else the kind. */
export function deathLabel(kind: DeathKind, killer: string | null): string {
  return killer && (kind === "melee" || kind === "ranged" || kind === "explosion" || kind === "magic") ? idOf(killer) : kind;
}

/**
 * stats2 (docs/phases/stats2.md): a stored record with each death's message read again as this extractor reads it
 * (its killer, kind and label), or null when every one reads as it was stored. A death with no message (named by
 * its last hurt) stays as it is. For the runs whose traces are gone: an EXTRACTOR_VERSION bump re-extracts only the
 * runs whose traces a backfill reads (of the store's 349 runs on 2026-12-05, 14 still at the path they were read
 * from), and a death with a message takes its kind from the message alone, which the record keeps (its cause).
 */
export function rereadDeaths(record: RunRecord): RunRecord | null {
  let changed = false;
  const reread = (d: DeathRecord): DeathRecord => {
    if (d.cause === null) return d;
    const { killer, kind } = readCause(d.cause);
    const label = deathLabel(kind, killer);
    if (killer === d.killer && kind === d.kind && label === d.label) return d;
    changed = true;
    return { ...d, killer, kind, label };
  };
  const deaths = record.deaths.map(reread);
  const allowedDeaths = record.allowedDeaths?.map(reread);
  if (!changed) return null;
  return { ...record, deaths, ...(allowedDeaths ? { allowedDeaths } : {}) };
}

/** The run's folder name under the eval's --out: the parent of its stamp folder (cli.ts claimOutDir), unless that is "runs". */
export function labelOf(tracePath: string): string | null {
  const parts = tracePath.split(/[\\/]+/).filter(Boolean);
  if (parts.length < 3 || !/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_/.test(parts[parts.length - 2])) return null;
  const label = parts[parts.length - 3];
  return label && label !== "runs" && !/:$/.test(label) ? label : null;
}

/** "YYYY-MM-DD_hh-mm-ss" in the stamp folder's name, as a local time. */
function stampOf(tracePath: string): number | null {
  const m = /(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})_[^\\/]*[\\/][^\\/]+$/.exec(tracePath);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime();
}

/**
 * The id of a trace without the clock (before ov1): its folders' names, which the eval made unique
 * (cli.ts claimOutDir; two runs started in one second on two servers have their scenario or a "-2" apart),
 * and the trace file's name.
 */
export function folderId(tracePath: string): string {
  const parts = tracePath.split(/[\\/]+/).filter(Boolean);
  return parts.slice(-3).join("/").replace(/\.jsonl$/, "");
}

interface PendingDeath {
  t: number;
  x: number | null;
  y: number | null;
  z: number | null;
  state: StateRow | null;
  worn: Worn;
  /** 19h4: the death record's why, for a death the owner allows (allowed: true). */
  allowed?: string;
}

/**
 * Takes a trace's records in order (add) and makes the run's record (finish). Records before run_start
 * (the harness's setup) count for nothing: the runner does not count a death there either.
 */
export class RunCollector {
  private start: Record<string, unknown> | null = null;
  private startT = 0;
  private end: Record<string, unknown> | null = null;
  private lastT = 0;
  private records = 0;
  private worn: Worn = [null, null, null, null];
  private lastState: StateRow | null = null;
  private dimension: string | null = null;
  private readonly milestoneT: Partial<Record<Milestone, number>> = {};
  private readonly firstT: Record<string, number> = {};
  /** 14m: the first way home from the End through its exit portal (the harness's end_exit). */
  private homeT: number | null = null;
  private readonly most = { blazeRods: 0, pearls: 0, eyes: 0, diamonds: 0, meals: 0 };
  private nether: { t: number; state: StateRow; worn: Worn } | null = null;
  private readonly dimensionMs: Record<string, number> = {};
  private readonly deaths: PendingDeath[] = [];
  private readonly chats: Array<{ t: number; message: string }> = [];
  private readonly hurts: Array<{ t: number; by: string | null; damage: string | null }> = [];
  private usageSeen: RunUsage | null = null;
  /** bench1: the working model as brain_config and brain_start name it, the tokens by model, the world's seed. */
  private config: Record<string, unknown> | null = null;
  private llm: string | null = null;
  private readonly byModel = new Map<string, ModelUsage & { priced: number }>();
  private seed: string | null = null;
  private spawnCheck = false;

  /** A line of a type not read: counted, and its time kept as the trace's last. */
  skip(t: number): void {
    this.records += 1;
    if (Number.isFinite(t)) this.lastT = Math.max(this.lastT, t);
  }

  add(record: Record<string, unknown>): void {
    const t = num(record.t);
    const type = str(record.type);
    if (t === null || type === null) return;
    this.records += 1;
    this.lastT = Math.max(this.lastT, t);
    if (type === "overlay_start") {
      const armor = obj(record.armor);
      if (armor) this.worn = [itemName(armor.head), itemName(armor.chest), itemName(armor.legs), itemName(armor.feet)];
      return;
    }
    if (type === "equipment") {
      // Mates' records carry their bot's name; the run's record is its first bot's.
      if (record.bot !== undefined) return;
      this.worn = [itemName(record.head), itemName(record.chest), itemName(record.legs), itemName(record.feet)];
      return;
    }
    if (type === "run_start") {
      this.start = record;
      this.startT = t;
      return;
    }
    // bench1: the world is made, and the brain set up, before the run starts.
    if (type === "fresh_world") {
      this.seed = str(record.seed) ?? (num(record.seed) !== null ? String(record.seed) : null);
      return;
    }
    if (type === "spawn_biomes") {
      this.spawnCheck = true;
      return;
    }
    if (type === "brain_config") {
      this.config = record;
      return;
    }
    if (type === "brain_start" || type === "director_start") {
      this.llm = str(record.llm) ?? this.llm;
      return;
    }
    if (CALLS.has(type)) this.addCall(record);
    if (!this.start) return;
    switch (type) {
      case "run_end":
        this.end = record;
        return;
      case "end_exit":
        this.homeT ??= t;
        return;
      case "state":
        return this.addState(t, record);
      case "death":
        if (record.bot !== undefined) return;
        this.deaths.push({ t, x: num(record.x), y: num(record.y), z: num(record.z), state: this.lastState, worn: [...this.worn], ...(record.allowed === true ? { allowed: str(record.why) ?? "" } : {}) });
        return;
      case "chat": {
        const message = str(record.message);
        if (!message) return;
        if (record.position === "system") this.chats.push({ t, message });
        if (/\[Free the End\]/.test(message) && /has (made the advancement|completed the challenge)/.test(message)) this.reach("dragon", t);
        return;
      }
      case "hurt": {
        const cause = obj(record.cause) ?? obj(record.direct);
        const by = cause ? str(cause.name) : null;
        this.hurts.push({ t, by, damage: str(record.damage) });
        if (by && FORTRESS_MOBS.has(by)) this.reach("fortress", t);
        return;
      }
      case "brain_tool": {
        // mc.findFortress's answer in a program's result: found, with a nether brick block (not a warped forest's nylium).
        const result = str(record.result);
        if (result && this.inNether() && /"found":\s*true/.test(result) && /"block":\s*"(nether_brick|red_nether_brick)/.test(result)) this.reach("fortress", t);
        return;
      }
      case "brain_llm": {
        const total = obj(record.total);
        if (total) this.usageSeen = usageOf(total);
        return;
      }
    }
  }

  private inNether(): boolean {
    return this.dimension !== null && this.dimension.includes("nether");
  }

  private reach(milestone: Milestone, t: number): void {
    if (this.milestoneT[milestone] === undefined || t < (this.milestoneT[milestone] as number)) this.milestoneT[milestone] = t;
  }

  private addState(t: number, record: Record<string, unknown>): void {
    const row: StateRow = {
      t,
      dimension: str(record.dimension),
      health: num(record.health),
      food: num(record.food),
      inventory: inventoryOf(record.inventory),
      x: num(record.x),
      y: num(record.y),
      z: num(record.z)
    };
    if (this.lastState?.dimension) {
      const gap = t - this.lastState.t;
      if (gap > 0 && gap <= MAX_STATE_GAP_MS) this.dimensionMs[this.lastState.dimension] = (this.dimensionMs[this.lastState.dimension] ?? 0) + gap;
    }
    this.lastState = row;
    this.dimension = row.dimension;
    const inv = row.inventory;
    if (row.dimension?.includes("nether")) {
      this.reach("nether", t);
      if (!this.nether) this.nether = { t, state: row, worn: [...this.worn] };
    }
    if (row.dimension?.includes("end") && !row.dimension.includes("overworld")) this.reach("end", t);
    if (hasFullGear(inv)) this.reach("gear", t);
    const rods = rodsOf(inv);
    const pearls = pearlsOf(inv);
    if (rods >= RODS_TARGET) this.reach("rods", t);
    if (pearls >= PEARLS_TARGET) this.reach("pearls", t);
    if (FORTRESS_ITEMS.some((name) => (inv[name] ?? 0) > 0)) this.reach("fortress", t);
    this.most.blazeRods = Math.max(this.most.blazeRods, rods);
    this.most.pearls = Math.max(this.most.pearls, pearls);
    this.most.eyes = Math.max(this.most.eyes, inv.ender_eye ?? 0);
    this.most.diamonds = Math.max(this.most.diamonds, inv.diamond ?? 0);
    this.most.meals = Math.max(this.most.meals, round1(countMeals(inv)));
    for (const name of Object.keys(inv)) {
      let key: string | null = FIRST_ITEMS.includes(name) ? name : null;
      if (!key) for (const [pattern, family] of FIRST_FAMILIES) if (pattern.test(name)) key = family;
      if (key && this.firstT[key] === undefined) this.firstT[key] = t;
    }
  }

  /** bench1: one call's tokens to its model: the record's own when it names one (the router's), else the working model. */
  private addCall(record: Record<string, unknown>): void {
    const u = obj(record.usage);
    if (!u || num(u.inputTokens) === null) return;
    const named = str(record.model) ?? this.llm ?? str(this.config?.model);
    if (named === null) return;
    const model = named.slice(named.indexOf(":") + 1);
    const row = this.byModel.get(model) ?? { model, ...noTokens(), priced: 0 };
    this.byModel.set(model, row);
    const calls = num(record.calls);
    const one: TokenCount = {
      calls: calls !== null && calls > 0 ? calls : 1,
      inputTokens: num(u.inputTokens) ?? 0,
      cachedInputTokens: num(u.cachedInputTokens) ?? 0,
      cacheWriteTokens: num(u.cacheWriteTokens) ?? 0,
      outputTokens: num(u.outputTokens) ?? 0
    };
    addTokens(row, one);
    if (one.inputTokens > LONG_PROMPT_TOKENS && one.calls === 1) addTokens((row.long ??= noTokens()), one);
    const cost = num(u.costDollars);
    if (cost !== null) {
      row.costDollars = (row.costDollars ?? 0) + cost;
      row.priced += one.calls;
    }
  }

  private modelUsage(): ModelUsage[] {
    const working = this.workingModel();
    return [...this.byModel.values()]
      .map(({ priced, costDollars, ...row }) => ({ ...row, ...(costDollars !== undefined && priced === row.calls ? { costDollars: Math.round(costDollars * 1e6) / 1e6 } : {}) }))
      .sort((a, b) => Number(b.model === working) - Number(a.model === working) || b.inputTokens - a.inputTokens);
  }

  private workingModel(): string | null {
    return str(this.config?.model) ?? (this.llm !== null ? this.llm.slice(this.llm.indexOf(":") + 1) : null);
  }

  private brainOf(): RunBrain | null {
    const model = this.workingModel();
    if (model === null) return null;
    const colon = this.llm?.indexOf(":") ?? -1;
    return { model, provider: str(this.config?.provider) ?? (colon > 0 ? (this.llm as string).slice(0, colon) : null), effort: str(this.config?.reasoningEffort), personality: this.config?.personality === "on" };
  }

  /** The run's record; null when the trace has no run_start (not an eval run's, or cut before it began) or is a check run's (fw3). */
  finish(meta: ExtractMeta): RunRecord | null {
    const start = this.start;
    if (!start) return null;
    // fw3: a check run (eval --check, a self-test agent) is no run of the statistics: its run_start says so
    // (src/eval/runner.ts), so a backfill over its trace brings nothing back either.
    if (typeof start.check === "string" && start.check !== "") return null;
    const now = meta.now ?? Date.now();
    const minute = (t: number): number => round1((t - this.startT) / 60_000);
    const clock = obj(start.clock);
    const t0 = num(clock?.t0EpochMs);
    // The trace's t = 0 (without the clock: the stamp folder's time, else its file's last change less its length), plus run_start's t.
    const startedMs = (t0 ?? stampOf(meta.tracePath) ?? meta.mtimeMs - this.lastT) + this.startT;
    const run = num(start.run) ?? 1;
    const end = this.end;
    const seconds = end ? num(end.seconds) : null;
    const minutes = seconds !== null ? round1(seconds / 60) : minute(this.lastT);
    const success = obj(start.success);
    let outcome = end ? (str(end.outcome) ?? "aborted") : now - meta.mtimeMs < RUNNING_WITHIN_MS ? "running" : "aborted";
    // 14m: the success asks for the kill in an "all" with the way home since (the chat's advancement line has its minute).
    if (end && outcome === "success" && asksForTheDragon(success) && seconds !== null) {
      this.reach("dragon", this.startT + seconds * 1000);
    }
    const milestones: Partial<Record<Milestone, number>> = {};
    for (const m of MILESTONES) if (this.milestoneT[m] !== undefined) milestones[m] = minute(this.milestoneT[m] as number);
    const firsts: Record<string, number> = {};
    for (const [k, t] of Object.entries(this.firstT)) firsts[k] = minute(t);
    const perceptionProfile = str(obj(start.perception)?.profile);
    const ledgerRun = str(obj(start.usageLedger)?.run);
    const serverFromLedger = ledgerRun ? /server (\d+)/.exec(ledgerRun) : null;
    const server = serverFromLedger ? Number(serverFromLedger[1]) : end ? num(end.server) : null;
    const budget = obj(start.budget);
    const budgetSeconds = num(budget?.maxSeconds);
    const budgetCalls = num(budget?.maxLlmCalls);
    const brain = this.brainOf();
    const models = this.modelUsage();
    const goal = str(start.goal);
    const difficulty = str(start.difficulty);
    const dimensionMinutes: Record<string, number> = {};
    for (const [d, ms] of Object.entries(this.dimensionMs)) dimensionMinutes[d] = round1(ms / 60_000);
    const usage = end && obj(end.usage) ? usageOf(obj(end.usage) as Record<string, unknown>) : this.usageSeen;
    const resumed = obj(start.resumedFrom);
    // 19h4: a death the owner allows is kept apart: the run went on from it, no figure counts it as a death.
    const deaths = this.deathRecords(minute, milestones);
    const allowedDeaths = deaths.filter((d) => d.allowed !== undefined);
    return {
      schema: 1,
      extractor: EXTRACTOR_VERSION,
      id: t0 !== null ? `${t0}-${run}` : folderId(meta.tracePath),
      label: labelOf(meta.tracePath),
      scenario: str(start.scenario) ?? "unknown",
      agent: str(start.agent) ?? "unknown",
      run,
      perception: perceptionProfile,
      mode: modeOf(perceptionProfile),
      version: meta.version,
      server,
      startedAt: new Date(startedMs).toISOString(),
      endedAt: end ? new Date(startedMs + (seconds ?? 0) * 1000).toISOString() : null,
      minutes,
      budgetMinutes: budgetSeconds !== null ? round1(budgetSeconds / 60) : null,
      outcome,
      detail: end ? (str(end.error) ?? str(end.detail)) : null,
      deaths: deaths.filter((d) => d.allowed === undefined),
      ...(allowedDeaths.length > 0 ? { allowedDeaths } : {}),
      milestones,
      ...(this.homeT !== null && milestones.dragon !== undefined ? { home: minute(this.homeT) } : {}),
      firsts,
      most: { ...this.most, blazeRods: round1(this.most.blazeRods) },
      netherEntry: this.nether
        ? { minute: minute(this.nether.t), health: this.nether.state.health !== null ? round1(this.nether.state.health) : null, food: this.nether.state.food, gear: gearOf(this.nether.worn, this.nether.state.inventory) }
        : null,
      dimensionMinutes,
      usage,
      ...(brain ? { brain } : {}),
      ...(models.length > 0 ? { models } : {}),
      ...(this.seed !== null ? { seed: this.seed } : {}),
      ...(this.spawnCheck ? { spawnCheck: true } : {}),
      ...(goal !== null ? { goal } : {}),
      ...(difficulty !== null ? { difficulty } : {}),
      ...(budgetCalls !== null ? { budgetCalls } : {}),
      ...(resumed ? { resumedFrom: { id: str(resumed.id), trace: str(resumed.trace), seconds: num(resumed.seconds) ?? 0 } } : {}),
      trace: { path: meta.tracePath, bytes: meta.bytes, records: this.records },
      extractedAt: new Date(now).toISOString()
    };
  }

  private deathRecords(minute: (t: number) => number, milestones: Partial<Record<Milestone, number>>): DeathRecord[] {
    const used = new Set<number>();
    return this.deaths.map((d) => {
      // The death message nearest the death record, each message for one death only.
      let best: { i: number; gap: number } | null = null;
      this.chats.forEach((c, i) => {
        if (used.has(i) || c.t < d.t - DEATH_CHAT_BEFORE_MS || c.t > d.t + DEATH_CHAT_AFTER_MS || !looksLikeDeath(c.message)) return;
        const gap = Math.abs(c.t - d.t);
        if (!best || gap < best.gap) best = { i, gap };
      });
      let cause: string | null = null;
      let killer: string | null = null;
      let kind: DeathKind = "other";
      const found = best as { i: number; gap: number } | null;
      if (found) {
        used.add(found.i);
        const read = readDeathMessage(this.chats[found.i].message);
        cause = read.cause;
        killer = read.killer;
        kind = read.kind;
      } else {
        const hurt = [...this.hurts].reverse().find((h) => h.t <= d.t && h.t >= d.t - DEATH_HURT_MS);
        if (hurt) {
          kind = kindOfDamage(hurt.damage);
          killer = hurt.by;
        }
      }
      const m = minute(d.t);
      const phase = phaseAt(milestones, m);
      const s = d.state;
      return {
        minute: m,
        cause,
        killer,
        kind,
        label: deathLabel(kind, killer),
        dimension: s?.dimension ?? null,
        at: d.x !== null && d.y !== null && d.z !== null ? { x: d.x, y: d.y, z: d.z } : null,
        phase,
        health: s?.health != null ? round1(s.health) : null,
        food: s?.food ?? null,
        gear: s ? gearOf(d.worn, s.inventory) : null,
        ...(d.allowed !== undefined ? { allowed: { why: d.allowed } } : {})
      };
    });
  }
}

/**
 * What a run was on its way to at a minute: the milestone after the furthest one reached by then (z5h-s8 died
 * at a fortress without the full gear: on its way to the rods, not to the gear); "done" after the last.
 */
export function phaseAt(milestones: Partial<Record<Milestone, number>>, minute: number): Milestone | "done" {
  let furthest = -1;
  MILESTONES.forEach((m, i) => {
    const at = milestones[m];
    if (at !== undefined && at <= minute) furthest = i;
  });
  return furthest + 1 < MILESTONES.length ? MILESTONES[furthest + 1] : "done";
}

const noTokens = (): TokenCount => ({ calls: 0, inputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0 });

function addTokens(into: TokenCount, one: TokenCount): void {
  into.calls += one.calls;
  into.inputTokens += one.inputTokens;
  into.cachedInputTokens += one.cachedInputTokens;
  into.cacheWriteTokens += one.cacheWriteTokens;
  into.outputTokens += one.outputTokens;
}

function usageOf(o: Record<string, unknown>): RunUsage {
  return {
    llmCalls: num(o.llmCalls) ?? 0,
    inputTokens: num(o.inputTokens) ?? 0,
    cachedInputTokens: num(o.cachedInputTokens) ?? 0,
    outputTokens: num(o.outputTokens) ?? 0
  };
}

/** The time and record type of a trace line without parsing all of it (TraceWriter writes t, then type, first). */
export function peekLine(line: string): { t: number; type: string } | null {
  const m = /^\{"t":(-?[\d.]+(?:e[+-]?\d+)?),"type":"([^"]+)"/.exec(line);
  return m ? { t: Number(m[1]), type: m[2] } : null;
}

/** One trace line into the collector: lines of types it does not read are skipped unparsed; broken ones too. */
export function addLine(collector: RunCollector, line: string): void {
  if (!line.trim()) return;
  const peek = peekLine(line);
  if (peek !== null && !READ_TYPES.has(peek.type)) {
    collector.skip(peek.t);
    return;
  }
  try {
    const parsed: unknown = JSON.parse(line);
    if (parsed && typeof parsed === "object") collector.add(parsed as Record<string, unknown>);
  } catch {
    // A line cut by a crash mid-write: the rest of the trace still counts.
  }
}
