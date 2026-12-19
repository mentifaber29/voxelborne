import { matchesName } from "../core/conditions";
import type { BlockData } from "./blockData";
import { isAir, isFlowing, isUnseen, type BlockState } from "./blockState";

/**
 * What placing one block takes, as a survival player places it, and the bill of materials of a
 * whole build. A block is placed from its item; where it is not (a wall torch is a torch, wheat is
 * its seeds, water comes from a bucket) the rules below say what is. A name this version does not
 * know is reported, never replaced by something like it (pipeline/AGENTS.md, rule 11).
 */

/** How a survival player comes by an item, where it is not the usual way (mine, craft, smelt, trade). */
export type Obtain = "normal" | "silk_touch" | "shears" | "unobtainable";

export interface Placement {
  /** Items used up, item to count. */
  items: Record<string, number>;
  /** Items used and kept: a flint and steel, any hoe ("hoe"), any shovel ("shovel"). */
  tools: string[];
  /** Poured from a bucket, which is filled again at a source in between. */
  liquid: "water" | "lava" | "powder_snow" | null;
  /** The second cell of a two-cell block (a door's upper half, a bed's head): it comes with the first. */
  secondary: boolean;
  /** For the hardest of its items. */
  obtain: Obtain;
  /** The block (or one of its items) is not known in this version. */
  unknown: boolean;
  /** The block's old name, read as its current one. */
  renamedFrom?: string;
}

/** Blocks a survival player cannot have: not placed, said. */
const UNOBTAINABLE = [
  "bedrock", "barrier", "light", "structure_void", "structure_block", "jigsaw", "*command_block", "spawner", "trial_spawner",
  "vault", "end_portal_frame", "end_portal", "end_gateway", "reinforced_deepslate", "budding_amethyst", "petrified_oak_slab",
  "infested_*", "frogspawn", "suspicious_sand", "suspicious_gravel", "chorus_plant", "moving_piston", "frosted_ice",
  "test_block", "test_instance_block", "player_head", "player_wall_head"
];
/** Items that drop as themselves only to a silk touch tool, and are not crafted (a rough guide: the agent still asks mc.recipes). */
const SILK_TOUCH = [
  "*_ore", "grass_block", "mycelium", "podzol", "ice", "packed_ice", "blue_ice", "turtle_egg", "bee_nest", "*_mushroom_block",
  "mushroom_stem", "sculk", "sculk_vein", "sculk_catalyst", "sculk_shrieker", "sculk_sensor", "amethyst_cluster", "*_amethyst_bud",
  "crimson_nylium", "warped_nylium", "creaking_heart", "tube_coral*", "brain_coral*", "bubble_coral*", "fire_coral*", "horn_coral*",
  "dead_*_coral", "dead_*_coral_fan"
];
/** Items that drop as themselves only to shears. */
const SHEARS = [
  "*_leaves", "cobweb", "vine", "glow_lichen", "short_grass", "tall_grass", "fern", "large_fern", "dead_bush", "seagrass",
  "hanging_roots", "nether_sprouts", "short_dry_grass", "tall_dry_grass", "bush", "pale_hanging_moss"
];

type Rule = Partial<Pick<Placement, "items" | "tools" | "liquid">>;

/** Blocks placed from something else than an item of their name. */
const PLACED_FROM: Record<string, Rule> = {
  // Placed as dirt: grass and mycelium spread onto it by themselves (blockState.ts's sameGround).
  grass_block: { items: { dirt: 1 } },
  mycelium: { items: { dirt: 1 } },
  water: { liquid: "water" },
  // A bubble column is water over soul sand or magma: the column comes by itself.
  bubble_column: { liquid: "water" },
  lava: { liquid: "lava" },
  powder_snow: { liquid: "powder_snow" },
  water_cauldron: { items: { cauldron: 1 }, liquid: "water" },
  lava_cauldron: { items: { cauldron: 1 }, liquid: "lava" },
  powder_snow_cauldron: { items: { cauldron: 1 }, liquid: "powder_snow" },
  fire: { tools: ["flint_and_steel"] },
  soul_fire: { tools: ["flint_and_steel"] },
  nether_portal: { tools: ["flint_and_steel"] },
  farmland: { items: { dirt: 1 }, tools: ["hoe"] },
  dirt_path: { items: { dirt: 1 }, tools: ["shovel"] },
  redstone_wire: { items: { redstone: 1 } },
  tripwire: { items: { string: 1 } },
  wheat: { items: { wheat_seeds: 1 } },
  carrots: { items: { carrot: 1 } },
  potatoes: { items: { potato: 1 } },
  beetroots: { items: { beetroot_seeds: 1 } },
  melon_stem: { items: { melon_seeds: 1 } },
  attached_melon_stem: { items: { melon_seeds: 1 } },
  pumpkin_stem: { items: { pumpkin_seeds: 1 } },
  attached_pumpkin_stem: { items: { pumpkin_seeds: 1 } },
  torchflower_crop: { items: { torchflower_seeds: 1 } },
  pitcher_crop: { items: { pitcher_pod: 1 } },
  cocoa: { items: { cocoa_beans: 1 } },
  sweet_berry_bush: { items: { sweet_berries: 1 } },
  cave_vines: { items: { glow_berries: 1 } },
  cave_vines_plant: { items: { glow_berries: 1 } },
  kelp_plant: { items: { kelp: 1 } },
  twisting_vines_plant: { items: { twisting_vines: 1 } },
  weeping_vines_plant: { items: { weeping_vines: 1 } },
  bamboo_sapling: { items: { bamboo: 1 } },
  big_dripleaf_stem: { items: { big_dripleaf: 1 } },
  // Tall seagrass grows from seagrass with bone meal; its lower half stands for the seagrass.
  tall_seagrass: { items: { seagrass: 1, bone_meal: 1 } },
  potted_azalea_bush: { items: { flower_pot: 1, azalea: 1 } },
  potted_flowering_azalea_bush: { items: { flower_pot: 1, flowering_azalea: 1 } },
  candle_cake: { items: { cake: 1, candle: 1 } }
};

/**
 * Which blocks a design may be made of (the materials level of a `/v1` request; the pipeline's
 * draft/block_policy.py). `survival`: nothing that cannot be had or takes silk touch to pick up,
 * the two lists above, nor what costs a boss or a monument; `any`: every block.
 */
export type MaterialsLevel = "any" | "survival";

/**
 * The lists the drafter's survival level is made of. The drafter runs in another process and
 * language and keeps a copy; materialsPolicy.test.ts reads that copy and fails when it differs.
 * `placedFromOther`: silk touch blocks a builder places from something ordinary (grass from dirt),
 * so a design may name them.
 */
export const SURVIVAL_LISTS: { unobtainable: readonly string[]; silkTouch: readonly string[]; placedFromOther: readonly string[] } = {
  unobtainable: UNOBTAINABLE,
  silkTouch: SILK_TOUCH,
  placedFromOther: Object.keys(PLACED_FROM).filter((name) => SILK_TOUCH.some((pattern) => matchesName(pattern, name)))
};

/**
 * BUILD_MATERIALS: the level of the agent's own designs (design_structure). `survival` always,
 * unless the switch is set to `any` on purpose (the owner, 2026-11-29: the agent's default is
 * fixed; rare blocks are something one turns on). A settlement's buildings follow their plan's
 * level instead, switched on the dashboard's plan panel; a plan that agents build starts at
 * `survival` too.
 */
export function materialsLevel(env: NodeJS.ProcessEnv = process.env): MaterialsLevel {
  const raw = (env.BUILD_MATERIALS ?? "").trim().toLowerCase();
  if (raw !== "" && raw !== "any" && raw !== "survival") throw new Error(`BUILD_MATERIALS is any or survival, not ${JSON.stringify(env.BUILD_MATERIALS)}`);
  return raw === "any" ? "any" : "survival";
}

/** Properties that count items into one cell: a double slab is two slabs, three candles are three. */
const COUNTS = ["candles", "pickles", "eggs", "layers", "flower_amount", "segment_amount"];
/** Blocks with one item per face they cover. */
const PER_FACE = new Set(["glow_lichen", "sculk_vein", "vine", "resin_clump"]);
const FACES = ["north", "south", "east", "west", "up", "down"];
/** Two-cell blocks placed from the cell with these, the other comes with it. */
const PIECES = ["piston_head"];

function countOf(state: BlockState): number {
  const p = state.properties;
  if (state.name.endsWith("_slab") && p.type === "double") return 2;
  for (const key of COUNTS) if (p[key] !== undefined) return Math.max(1, Number(p[key]) || 1);
  if (PER_FACE.has(state.name)) return Math.max(1, FACES.filter((f) => p[f] === "true").length);
  return 1;
}

/** The item a block is placed from, by the general rules: its name, or its name without the wall. */
function itemOf(name: string, data: BlockData): string | null {
  if (data.isItem(name)) return name;
  // wall_torch, oak_wall_sign, white_wall_banner, skeleton_wall_skull, tube_coral_wall_fan, oak_wall_hanging_sign.
  const unwalled = name.startsWith("wall_") ? name.slice("wall_".length) : name.replace("_wall_", "_");
  if (unwalled !== name && data.isItem(unwalled)) return unwalled;
  return null;
}

const obtainOf = (name: string): Obtain =>
  UNOBTAINABLE.some((p) => matchesName(p, name)) ? "unobtainable" : SILK_TOUCH.some((p) => matchesName(p, name)) ? "silk_touch" : SHEARS.some((p) => matchesName(p, name)) ? "shears" : "normal";

const RANK: Record<Obtain, number> = { normal: 0, shears: 1, silk_touch: 2, unobtainable: 3 };

/**
 * ct47: the empty block a filled one is placed as (a cauldron for a water cauldron), or null for
 * every other block. A filled cauldron is no item: a player sets the empty one down and empties a
 * bucket into it. The build knew what it takes (a cauldron and the liquid) and no way to place it:
 * the smithy of town4-s7 (2026-12-02) stayed one cell short for good, and with its package open
 * its district's five streets were never laid.
 */
export function vesselOf(state: BlockState, data: BlockData): BlockState | null {
  const rule = PLACED_FROM[data.current(state.name)?.name ?? state.name];
  const items = Object.keys(rule?.items ?? {});
  if (!rule?.liquid || items.length !== 1 || items[0] === state.name) return null;
  return { name: items[0], properties: {} };
}

/** What placing this block takes. Air, flowing liquid and unseen cells take nothing. */
export function placementOf(state: BlockState, data: BlockData): Placement {
  const nothing: Placement = { items: {}, tools: [], liquid: null, secondary: false, obtain: "normal", unknown: false };
  if (isAir(state) || isUnseen(state) || isFlowing(state)) return nothing;
  const current = data.current(state.name);
  if (!current) return { ...nothing, unknown: true };
  const name = current.name;
  const renamed = current.renamedFrom ? { renamedFrom: current.renamedFrom } : {};
  const p = state.properties;
  if (p.half === "upper" || p.part === "head" || PIECES.includes(name)) return { ...nothing, secondary: true, ...renamed };
  if (UNOBTAINABLE.some((pattern) => matchesName(pattern, name))) return { ...nothing, obtain: "unobtainable", ...renamed };

  let rule: Rule | undefined = PLACED_FROM[name];
  if (!rule && name.startsWith("potted_")) rule = { items: { flower_pot: 1, [name.slice("potted_".length)]: 1 } };
  if (!rule && name.endsWith("_candle_cake")) rule = { items: { cake: 1, [name.slice(0, -"_cake".length)]: 1 } };
  let items: Record<string, number>;
  if (rule) {
    items = { ...(rule.items ?? {}) };
  } else {
    const item = itemOf(name, data);
    if (!item) return { ...nothing, unknown: true, ...renamed };
    items = { [item]: countOf(state) };
  }
  const unknown = Object.keys(items).some((item) => !data.isItem(item));
  const liquid = rule?.liquid ?? (p.waterlogged === "true" ? "water" : null);
  const obtain = Object.keys(items).map(obtainOf).reduce<Obtain>((a, b) => (RANK[b] > RANK[a] ? b : a), "normal");
  return { items, tools: [...(rule?.tools ?? [])], liquid, secondary: false, obtain, unknown, ...renamed };
}

export interface MaterialBill {
  /** Items to carry and use up, item to count. */
  items: Record<string, number>;
  /** Kept: a flint and steel, "hoe", "shovel"; a bucket whenever a liquid is poured. */
  tools: string[];
  /** Liquids poured, liquid to cells. */
  liquids: Record<string, number>;
  /** Items that take silk touch or shears to come by, with how many the build uses. */
  special: Array<{ item: string; count: number; obtain: Exclude<Obtain, "normal" | "unobtainable"> }>;
  /** Blocks a survival player cannot have, block to cells: not built. */
  unobtainable: Record<string, number>;
  /** Names this version does not know, name to cells: not built. */
  unknown: Record<string, number>;
  /** Old names read as their current ones, old to new. */
  renamed: Record<string, string>;
  /** Cells that take something (not air, not the second half of a two-cell block). */
  cells: number;
}

const add = (into: Record<string, number>, key: string, n: number): void => {
  into[key] = (into[key] ?? 0) + n;
};

/** Sorted the way a reader wants it: the most first, then by name. */
function sorted(record: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(record).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

/** The bill of materials for these block states (the cells to place, as a diff or a whole structure gives them). */
export function materialBill(states: Iterable<BlockState>, data: BlockData): MaterialBill {
  const items: Record<string, number> = {};
  const liquids: Record<string, number> = {};
  const unobtainable: Record<string, number> = {};
  const unknown: Record<string, number> = {};
  const renamed: Record<string, string> = {};
  const tools = new Set<string>();
  let cells = 0;
  for (const state of states) {
    const p = placementOf(state, data);
    if (p.renamedFrom) renamed[p.renamedFrom] = data.current(state.name)?.name ?? state.name;
    if (p.unknown) {
      add(unknown, state.name, 1);
      continue;
    }
    if (p.obtain === "unobtainable") {
      add(unobtainable, state.name, 1);
      continue;
    }
    if (p.secondary || (Object.keys(p.items).length === 0 && !p.liquid && p.tools.length === 0)) continue;
    cells++;
    for (const [item, n] of Object.entries(p.items)) add(items, item, n);
    for (const tool of p.tools) tools.add(tool);
    if (p.liquid) {
      add(liquids, p.liquid, 1);
      tools.add("bucket");
    }
  }
  const special = Object.entries(items)
    .map(([item, count]) => ({ item, count, obtain: obtainOf(item) }))
    .filter((s): s is MaterialBill["special"][number] => s.obtain === "silk_touch" || s.obtain === "shears")
    .sort((a, b) => b.count - a.count || a.item.localeCompare(b.item));
  return { items: sorted(items), tools: [...tools].sort(), liquids: sorted(liquids), special, unobtainable: sorted(unobtainable), unknown: sorted(unknown), renamed, cells };
}

/** The bill in a few lines, for a log or the model. */
export function describeBill(bill: MaterialBill, maxItems = 30): string {
  const list = (r: Record<string, number>, max = Infinity): string =>
    Object.entries(r)
      .slice(0, max)
      .map(([k, n]) => `${k} ${n}`)
      .join(", ");
  const lines = [`Materials for ${bill.cells} blocks: ${list(bill.items, maxItems)}${Object.keys(bill.items).length > maxItems ? `, and ${Object.keys(bill.items).length - maxItems} more` : ""}.`];
  if (bill.tools.length > 0) lines.push(`Tools: ${bill.tools.join(", ")}.`);
  if (Object.keys(bill.liquids).length > 0) lines.push(`Poured: ${list(bill.liquids)} (cells).`);
  if (bill.special.length > 0) lines.push(`Need silk touch or shears: ${bill.special.map((s) => `${s.item} ${s.count} (${s.obtain === "silk_touch" ? "silk touch" : "shears"})`).join(", ")}.`);
  if (Object.keys(bill.unobtainable).length > 0) lines.push(`Not obtainable in survival, not built: ${list(bill.unobtainable)}.`);
  if (Object.keys(bill.unknown).length > 0) lines.push(`Unknown in this version, not built: ${list(bill.unknown)}.`);
  if (Object.keys(bill.renamed).length > 0) lines.push(`Read by their current names: ${Object.entries(bill.renamed).map(([a, b]) => `${a} as ${b}`).join(", ")}.`);
  return lines.join("\n");
}
