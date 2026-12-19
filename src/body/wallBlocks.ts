// Round 12n (docs/phases/12n.md): z11k-s1 (server 1, 17 min into a whole run, the first night, a badlands lake) carried 21
// oak planks and 57 terracotta of six colours, 2 coarse dirt, and its flight's walls said "no blocks to wall in with": the
// break-off walls counted the pillar's blocks only (pillar.ts PILLAR_BLOCKS: cobblestone, dirt, netherrack ...), none of
// which it had but the 2 coarse dirt. A player walls itself in with whatever full block it carries.
//
// The walls' blocks are their own list: the pillar's and the walk's lists (pillar.ts PILLAR_BLOCKS, walkOn.ts
// walkScaffolding) stay as they are, so planks never become the walk's bridges or the pillar's tower (the bot makes its
// tools of them) and no other user of PILLAR_BLOCKS changes.
//
// 19g4 (tableKit.ts spend, the owner's word of 2026-12-04: with no crafting table carried, 4 planks' worth of wood kept for one,
// "even when a model wants to use them"): the walls' planks only beyond that wood. With none carried and 4 planks' worth or
// more (logs count 4), the planks that would take the wood under it are no wall blocks (wallBlockOf, wallBlocksIn); under 4
// planks' worth, or a table carried, all of them as before.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { burnsAsFloor, flammableFloorKnobs, lavaThatIgnites, type FloorLookup } from "./flammableFloor";
import { PILLAR_BLOCKS } from "./pillar";
import { TABLE_PLANKS, tableKitKnobs, tableWood } from "./tableKit";

const COLOURS = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"];

/** Terracotta of every colour, the plain first, then the glazed (full blocks too, by the game's collision). */
export const TERRACOTTA_WALLS: readonly string[] = ["terracotta", ...COLOURS.map((c) => `${c}_terracotta`), ...COLOURS.map((c) => `${c}_glazed_terracotta`)];

/**
 * Other full blocks a player carries that do not fall: the sandstones, mud bricks and packed mud, the crafted stones, clay
 * and snow. Not mud (its top is at 7/8), nothing that falls (sand, red sand, gravel, concrete powder), nothing that is
 * not a whole cube (slabs, stairs, walls), nothing used for something else first (logs, wool, obsidian, a crafting
 * table), nothing that hurts or opens on a click.
 */
export const PLAIN_WALLS: readonly string[] = [
  "sandstone",
  "cut_sandstone",
  "chiseled_sandstone",
  "smooth_sandstone",
  "red_sandstone",
  "cut_red_sandstone",
  "chiseled_red_sandstone",
  "smooth_red_sandstone",
  "mud_bricks",
  "packed_mud",
  "mossy_cobblestone",
  "stone_bricks",
  "mossy_stone_bricks",
  "cracked_stone_bricks",
  "chiseled_stone_bricks",
  "smooth_stone",
  "bricks",
  "polished_andesite",
  "polished_diorite",
  "polished_granite",
  "polished_deepslate",
  "deepslate_bricks",
  "deepslate_tiles",
  "polished_tuff",
  "tuff_bricks",
  "calcite",
  "dripstone_block",
  "clay",
  "snow_block",
  "moss_block",
  "end_stone_bricks",
  "purpur_block",
  "quartz_block",
  "red_nether_bricks",
  "prismarine",
  "prismarine_bricks",
  "dark_prismarine"
];

/** Planks of every wood, the last resort: they burn, and the body makes its tools and tables of them. */
export const PLANK_WALLS: readonly string[] = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak", "bamboo", "crimson", "warped"].map((w) => `${w}_planks`);

/**
 * What the break-off walls are built of (reflexes.ts bunker and the walls before it, wallWindow.ts's shut), in the order
 * they are used up: the pillar's blocks first as before (a kit the walls served is walled in as it was), then terracotta,
 * the other full blocks, the planks last.
 */
export const WALL_BLOCKS: readonly string[] = [...new Set([...PILLAR_BLOCKS, ...TERRACOTTA_WALLS, ...PLAIN_WALLS, ...PLANK_WALLS])];

const WALL_SET: ReadonlySet<string> = new Set(WALL_BLOCKS);
const PLANK_SET: ReadonlySet<string> = new Set(PLANK_WALLS);

type Items = ReadonlyArray<{ name: string; count: number }>;

/** 19g4: how many planks the walls may take (pure): all, or with no table carried only those beyond the table's 4 planks' worth. */
export function wallPlanksFree(items: Items, knob = tableKitKnobs.spend): number {
  const carried: Record<string, number> = {};
  for (const i of items) carried[i.name] = (carried[i.name] ?? 0) + i.count;
  const wood = tableWood(carried);
  if (!knob || (carried.crafting_table ?? 0) > 0 || wood < TABLE_PLANKS) return Infinity;
  return Math.max(0, wood - TABLE_PLANKS);
}

/** The wall block to place next: the first of WALL_BLOCKS carried, else null (pure). 19g4: planks only beyond the table's wood. */
export function wallBlockOf(items: Items, knob = tableKitKnobs.spend): string | null {
  const planks = wallPlanksFree(items, knob);
  return WALL_BLOCKS.find((name) => (planks >= 1 || !PLANK_SET.has(name)) && items.some((i) => i.name === name && i.count > 0)) ?? null;
}

/** How many wall blocks are carried (pure). 19g4: the planks only beyond the table's wood. */
export function wallBlocksIn(items: Items, knob = tableKitKnobs.spend): number {
  const plain = items.reduce((n, i) => n + (WALL_SET.has(i.name) && !PLANK_SET.has(i.name) ? i.count : 0), 0);
  const planks = items.reduce((n, i) => n + (PLANK_SET.has(i.name) ? i.count : 0), 0);
  return plain + Math.min(planks, wallPlanksFree(items, knob));
}

export function wallBlock(bot: Bot): string | null {
  return wallBlockOf(bot.inventory.items());
}

/**
 * 20b2 (flammableFloor.ts, docs/phases/20b2.md), the owner's word: "the walls take planks beside lava only when nothing else is
 * carried; a wall of planks is better than no wall". The wall block for a cell (`lit`: lava sets a block there alight), with
 * `litLeft` other cells of the walls still open that lava sets alight: at a lit cell the first carried that does not burn (the
 * planks last as ever, and moss; crimson and warped planks do not burn), else the first carried; at a cell lava does not reach
 * the first carried, but a block that burns while the ones that do not are no more than the lit cells still open (they are kept
 * for those). With flammableFloorKnobs.walls off: wallBlockOf (the line). Pure.
 */
export function wallBlockAt(items: Items, lit: boolean, litLeft = 0): string | null {
  if (!flammableFloorKnobs.walls) return wallBlockOf(items);
  const carried = WALL_BLOCKS.filter((name) => items.some((i) => i.name === name && i.count > 0));
  if (carried.length === 0) return null;
  const proof = carried.filter((name) => !burnsAsFloor(name));
  if (lit) return proof[0] ?? carried[0];
  const burning = carried.find((name) => burnsAsFloor(name));
  const proofCount = items.reduce((n, i) => n + (proof.includes(i.name) ? i.count : 0), 0);
  if (burning && litLeft > 0 && proofCount <= litLeft) return burning;
  return carried[0];
}

/** 20b2: lava sets a block at `cell` alight (flammableFloor.ts lavaThatIgnites), on the bot's world. */
export function litByLava(bot: Bot, cell: Vec3Like): boolean {
  const lookup: FloorLookup = (p) => bot.blockAt(p);
  return lavaThatIgnites(lookup, new Vec3(cell.x, cell.y, cell.z)) !== null;
}

/** 20b2: the wall block for `cell` (wallBlockAt), the walls' other open cells `open` counted for the lit ones still to fill. */
export function wallBlockFor(bot: Bot, cell: Vec3Like, open: ReadonlyArray<Vec3Like> = []): string | null {
  if (!flammableFloorKnobs.walls) return wallBlock(bot);
  const same = (c: Vec3Like): boolean => c.x === cell.x && c.y === cell.y && c.z === cell.z;
  const litLeft = open.filter((c) => !same(c) && litByLava(bot, c)).length;
  return wallBlockAt(bot.inventory.items(), litByLava(bot, cell), litLeft);
}

export function carriedWallBlocks(bot: Bot): number {
  return wallBlocksIn(bot.inventory.items());
}
