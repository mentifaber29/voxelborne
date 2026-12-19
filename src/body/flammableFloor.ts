// Round 20b (docs/phases/20b.md): no flammable block set as a floor where lava sets it alight. z20b-s2 (main 58b554ce, server
// 2) at 107.6 min in the Nether: stranded on its own lava bridge's end over the lava sea at (752, 33, 857) with 14 netherrack,
// the model crafted 48 spruce planks and placed one at (751, 32, 856), straight over the lava, to build toward the shore. Its
// next mc.place walked onto it to see a face; 25 s after it was set, fire stood in the air beside it ("fire 2 @750,32,856"),
// the plank burned away under the feet, the bot fell into the lava and died there with 8 blaze rods (escape_lava: 10 hits).
// A player knows wood by lava burns. The owner's word on floors by lava (2026-12-04): "flammable blocks
// should never be set as a floor next to lava".
//
// The game's rule: a lava cell, on a random tick, sets fire to an air cell 1 up and up to 1 aside, or 2
// up and up to 2 aside (a walk of one or two steps, each one up and at most one aside), when that air cell touches a block the
// game burns; and it sets fire over a block it burns at its own level, up to 1 aside. The fire then burns the block away.
// So a block is set alight when an open face of it has lava in that reach (lavaThatIgnites, pure), and a floor of it is a
// floor that goes. The model's mc.place (blocks.ts place with floorCheck) refuses such a block where it would be a floor (the
// cell over it open), and its words name the fire-proof block carried to use instead (flammableFloorRefusal). The blocks the
// body builds floors of on its own are fire-proof already (the lava bridge's BRIDGE_BLOCKS, the pillar's PILLAR_BLOCKS, the
// walk's scaffolding), and its walls choose their blocks themselves (wallBlocks.ts): this is for a block the model chose.
// The knob flammableFloorKnobs.refuse off: placed as before (the line of the server test).
//
// 20b2 (docs/phases/20b2.md), the owner's word of 2026-12-04 on 20b's second question (he took the recommendation): the
// refusal holds for the body's own placing too, the walls reflex and mc.placeNearby, not only the model's mc.place.
//   - mc.placeNearby (blocks.ts): a spot where the block placed would be such a floor is passed over for the next (`nearby`); the
//     table, the furnace and the chest it mostly sets down are not blocks the game burns, the model's planks and wool are.
//   - The walls (wallBlocks.ts wallBlockAt, `walls`): "the walls take planks beside lava only when nothing else is carried; a wall
//     of planks is better than no wall". A wall is no floor, but a block of it that lava sets alight (lavaThatIgnites at its cell)
//     burns away and opens the walls, its fire in the cell beside the bot: there the walls take a block that does not burn, and
//     keep enough of those for such cells still open; planks there only when none is carried. Never a wall refused for it.
// The knobs off: as 20b left them (the server test's line).
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";

export const flammableFloorKnobs = {
  refuse: true,
  /** 20b2: mc.placeNearby passes over a spot where the block would be a floor lava sets alight. */
  nearby: true,
  /** 20b2: the walls take a block that does not burn where lava sets one alight (wallBlocks.ts wallBlockAt). */
  walls: true
};

type Cell = { name: string; boundingBox: string } | null;
export type FloorLookup = (p: Vec3) => Cell;

/** Overworld wood (crimson and warped, the Nether's, do not burn). */
const WOOD = "(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak)";
const BURNS: readonly RegExp[] = [
  new RegExp(`^${WOOD}_(planks|log|wood|slab|stairs)$`),
  new RegExp(`^stripped_${WOOD}_(log|wood)$`),
  /^bamboo_(planks|block|mosaic|slab|stairs|mosaic_slab|mosaic_stairs)$/,
  /^stripped_bamboo_block$/,
  /_wool$/,
  /_leaves$/,
  /^(bookshelf|chiseled_bookshelf|hay_block|dried_kelp_block|moss_block|pale_moss_block|scaffolding|tnt)$/
];

/** 20b: a block the game burns that a player could stand on (planks, logs, wood, wool, leaves, bookshelves...). Pure. */
export function burnsAsFloor(name: string): boolean {
  const n = name.replace(/^minecraft:/, "");
  return BURNS.some((re) => re.test(n));
}

/** Fire-proof blocks to build a floor of, best first (the lava bridge's and the pillar's, then the Nether's own wood). */
export const FIREPROOF_FLOORS = ["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "deepslate", "dirt", "andesite", "diorite", "granite", "tuff", "basalt", "end_stone", "crimson_planks", "warped_planks", "crimson_stem", "warped_stem"];

const AIR = new Set(["air", "cave_air", "void_air"]);
const FACES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, 1, 0), new Vec3(0, -1, 0)];

/**
 * 20b: the lava that sets a block at `pos` alight (the game's reach, the head's), the nearest to the block, or null: lava 1
 * under an open face of it and up to 1 aside, or 2 under and up to 2 aside; or lava beside the block at its own level (up to 1
 * aside) with the cell over it open. A cell not loaded is no lava. Pure.
 */
export function lavaThatIgnites(lookup: FloorLookup, pos: Vec3Like): Vec3 | null {
  const p = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
  const lava = (q: Vec3): boolean => lookup(q)?.name === "lava";
  const open = (q: Vec3): boolean => AIR.has(lookup(q)?.name ?? "");
  let best: Vec3 | null = null;
  const take = (q: Vec3): void => {
    if (!q.equals(p) && lava(q) && (!best || q.distanceTo(p) < best.distanceTo(p))) best = q;
  };
  for (const face of FACES) {
    const a = p.plus(face);
    if (!open(a)) continue;
    for (const [down, aside] of [[1, 1], [2, 2]] as const) for (let dx = -aside; dx <= aside; dx++) for (let dz = -aside; dz <= aside; dz++) take(a.offset(dx, -down, dz));
  }
  if (open(p.offset(0, 1, 0))) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) take(p.offset(dx, 0, dz));
  return best;
}

const at = (p: Vec3Like): string => `(${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)})`;

/**
 * 20b: why `item` is not set at `pos`, or null: it burns, the cell over it is open (a floor), and lava sets it alight there.
 * The words name the fire-proof block carried most of (`carried`: item name to count), else where to get one. Pure.
 */
export function flammableFloorRefusal(lookup: FloorLookup, item: string, pos: Vec3Like, carried: Record<string, number>): string | null {
  if (!flammableFloorKnobs.refuse || !burnsAsFloor(item)) return null;
  const p = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
  const over = lookup(p.offset(0, 1, 0));
  if (!over || over.boundingBox !== "empty") return null;
  const lava = lavaThatIgnites(lookup, p);
  if (!lava) return null;
  const best = FIREPROOF_FLOORS.map((name) => ({ name, n: carried[name] ?? 0 })).filter((b) => b.n > 0).sort((a, b) => b.n - a.n)[0];
  const instead = best ? `place a fire-proof block there instead: ${best.name} (${best.n} carried)` : "none fire-proof is carried: mine netherrack or cobblestone first (a pickaxe digs them anywhere)";
  return `${item} burns: the lava at ${at(lava)} sets it alight, and a floor of it at ${at(p)} burns away under the feet (wood, wool and leaves burn; stone, netherrack, dirt and crimson or warped wood do not); ${instead}`;
}
