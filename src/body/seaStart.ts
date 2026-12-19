// Round sea1 (docs/phases/sea1.md; the owner's word of 2026-12-17). tobycm12's run 92 (seed 1634438060470693731, code 736fe9da,
// Haiku 5.5, the vanilla profile): 10 blaze rods and 14 eyes at 130 min, the eyes' lines crossed at (-1600, -160) at 139.5 min,
// and at 173.8 min the bot stood over the start's column (-1596, -156) in deep ocean: water from y 48 to 62, a sea bed of
// gravel at 47 and stone under it, no land within 160 (mc.nearestLand null). old5b's way (pondStart.ts) needs dry ground within
// POND_STAND_MAX (16) of the column, mon1's dive (monument.ts) is only beside an ocean monument, so the search tried its stair at
// each of the start's four 2 by 2 spots, each stopped 4 times ("every direction is blocked here: north: water at ...; no dry
// ground in sight within 64 blocks"), and the call came back after 110 s with found: false. The model's own tries then failed
// (a goTo dive "no way across the water to its column", a dive cut by the air reflex at 6/20, mc.digDown refused, blocks set into
// water out of reach); what got it down at last was mining the stone under its feet from y 46 to 42 while the air reflex gave it
// breaths from a door on the bed, and the run's three hours were over. tobycm7's run 18 had a start under open sea too.
//
// The owner's way down there (2026-12-17, translated): "without a door on the bed it will probably not go. If he has none he
// places a crafting table on the bed, crafts one and places it at once, so that he can take the table back and dig the hole.
// Probably best: standing in the door, dig a hole 2 deep one block beside it, then dig the door away, swim into the hole and set
// a block over it as its roof, with a helper block beside the hole so that the roof can be placed there. Then the bot stands dry
// in the hole and can breathe." Measured in the case's world against the other ways (tools/sea1/realSea.ts ways, a scratch tool not published; the dive of 4o,
// which digs into the bed under water with door breaths at its stops and seals over the head; the hole dug three deep from the
// door and roofed in the bed's own top; the owner's way with no door carried): the owner's hole 10 of 10 in 17.6 to 18.4 s, the
// eyes in water 6.2 to 7.2 s, the air never under 13; the dive 3 of 4 in 36 s, the eyes in water 18 s, the air down to 6 (its
// fourth drowned to -1 and failed). docs/phases/sea1.md.
//
// Now (seaStartKnobs.on): the start's column under water, no dry stand within POND_STAND_MAX (old5b's way first where there is
// one), the bot over its bed: down at the column itself. A door on the bed beside the column (seaHole.ts; made at a crafting
// table set on the bed when none is carried), from its air the hole dug in the column, the helper set beside it, the door dug
// away, into the hole, the roof set against the helper; dry, the tunnel straight down the column to SEA_UNDER_BED under the bed,
// and from there the scan as ever. The knob off is the line (the stair at the column as before).
// This file is the pure half (the plan); seaHole.ts acts, strongholdSearch.ts (downAtSea) calls it.
import { Vec3 } from "vec3";
import { holdsWater } from "./breathing";
import { sturdyTop } from "./underwater";

export const seaStartKnobs = {
  on: (process.env.STRONGHOLD_SEA ?? "on").trim().toLowerCase() !== "off",
  /** The hole's depth in the bed: 2 (the owner's: its roof over the bed, set against a helper block) or 3 (its roof in the bed's own top, set against the hole's wall). */
  depth: ((process.env.SEA1_DEPTH ?? "2").trim() === "3" ? 3 : 2) as 2 | 3
};

/** The tunnel's feet at the column this far under the bed (as old5b's POND_UNDER_BED and mon1's UNDER_BED). */
export const SEA_UNDER_BED = 4;
/** The hardest block the hole digs (stone 1.5, deepslate 3; no obsidian, no bedrock). */
const HARDEST = 3;

type BlockLike = { name: string; boundingBox: string; hardness?: number | null; shapes?: number[][] };
type BlockAt = (p: Vec3) => BlockLike | null;
interface XZ {
  x: number;
  z: number;
}

export interface SeaHole {
  /** The bed's top at the column. */
  bed: number;
  /** The door's lower cell, on the bed beside the column. */
  door: Vec3;
  /** From the column to the door, across. */
  side: [number, number];
  /** The cells the hole digs, top first. */
  hole: Vec3[];
  /** Where the bot stands in the hole when it is roofed (its feet). */
  bottom: Vec3;
  /** The plants (seagrass, kelp) in the door's cells and the helper's, dug out before the door or the helper goes in. */
  plants: Vec3[];
  /** The cell the roof goes into. */
  roof: Vec3;
  /** The helper's cell, set from the door before it is dug; null where the roof has a solid side of its own. */
  helper: Vec3 | null;
  /** The block the roof is set against (the helper's cell, or a wall), and the way from it to the roof. */
  against: Vec3;
  face: Vec3;
  /** The tunnel's feet y at the column. */
  y: number;
}

const SIDES: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

/** A full cube with no water in it: a wall of the hole, a floor, a block to set the roof against (a door or a slab is none). */
function solid(b: BlockLike | null): boolean {
  if (!b || b.boundingBox !== "block" || holdsWater(b as never)) return false;
  if (!b.shapes) return true;
  return b.shapes.length === 1 && b.shapes[0].every((v, i) => v === (i < 3 ? 0 : 1));
}

/** Plain water (or air): a door goes into it, a block is set into it. */
function open(b: BlockLike | null): boolean {
  return !!b && (b.name === "water" || b.name === "air" || b.name === "cave_air");
}

/** A plant of the sea bed, broken at a touch: the server keeps it under a door (underwater.ts doorRoom), so it is dug out first. */
function plant(b: BlockLike | null): boolean {
  return !!b && /^(seagrass|tall_seagrass|kelp|kelp_plant)$/.test(b.name);
}

/** Water, air, or a plant to dig out first. */
function clearable(b: BlockLike | null): boolean {
  return open(b) || plant(b);
}

/** A block the hole digs: a full block, no water in it, not lava, not too hard (and not unbreakable). */
function diggable(b: BlockLike | null): boolean {
  if (!solid(b)) return false;
  const h = b!.hardness;
  return h !== null && (h === undefined || (h >= 0 && h <= HARDEST)) && !/lava|bedrock|barrier|obsidian|end_portal/.test(b!.name);
}

/**
 * The bed's top under water in a column: the first full block down from `fromY` after water (not under a roof of air first). Null when
 * there is no water over it.
 */
export function seaBedTop(blockAt: BlockAt, x: number, z: number, fromY: number): number | null {
  let wet = false;
  for (let y = Math.floor(fromY); y > fromY - 160; y--) {
    const b = blockAt(new Vec3(x, y, z));
    if (!b) return null;
    if (holdsWater(b as never)) {
      wet = true;
      continue;
    }
    if (b.boundingBox === "block") return wet ? y : null;
    if (wet) return null;
  }
  return null;
}

/**
 * The way down at a start's column under open water (pure): the bed's top at the column, the door's cell beside it (plain water in
 * both of its cells, the column's wall its floor, nearest `from` first), the hole's cells in the column (diggable, a full block on
 * every side of each, none of them water), the roof's cell and what it is set against (depth 2: over the bed, against a full block
 * beside it there or a helper set from the door, the cell straight across from the door first; depth 3: in the bed's own top,
 * against the hole's wall), and the tunnel's depth. Null when the column has no water over its bed, `from` is not over the bed
 * (below the ground already), or no door's cell or hole fits.
 */
export function seaHolePlan(blockAt: BlockAt, column: XZ, from: XZ & { y: number }, depth: 2 | 3 = seaStartKnobs.depth, lowest = -56): SeaHole | null {
  const cx = Math.floor(column.x);
  const cz = Math.floor(column.z);
  const fromY = Math.max(Math.floor(from.y), 62) + 2;
  const bed = seaBedTop(blockAt, cx, cz, fromY);
  if (bed === null || from.y < bed + 1) return null;
  const at = (dx: number, y: number, dz: number): BlockLike | null => blockAt(new Vec3(cx + dx, y, cz + dz));
  // The hole: each cell diggable, walled all round, and a floor under it to stand on.
  const hole: Vec3[] = [];
  for (let k = 0; k < depth; k++) {
    const y = bed - k;
    if (!diggable(at(0, y, 0))) return null;
    if (!SIDES.every(([dx, dz]) => solid(at(dx, y, dz)))) return null;
    hole.push(new Vec3(cx, y, cz));
  }
  if (!solid(at(0, bed - depth, 0))) return null;
  const bottom = new Vec3(cx, bed - depth + 1, cz);
  // The door's side: the one with no plant to dig out first, then the nearest to the bot.
  const weeds = ([dx, dz]: [number, number]): number => [1, 2].filter((dy) => plant(at(dx, bed + dy, dz))).length;
  const far = ([dx, dz]: [number, number]): number => Math.hypot(cx + dx + 0.5 - from.x, cz + dz + 0.5 - from.z);
  const sides = [...SIDES].sort((a, b) => weeds(a) - weeds(b) || far(a) - far(b));
  for (const side of sides) {
    const [sx, sz] = side;
    if (!clearable(at(sx, bed + 1, sz)) || !clearable(at(sx, bed + 2, sz))) continue;
    // The door's floor is the hole's wall at the bed's top: solid already; a door wants its top full.
    if (!sturdyTop(at(sx, bed, sz) as never)) continue;
    const door = new Vec3(cx + sx, bed + 1, cz + sz);
    // The door's cells, and the cell over the hole: a door's table goes there when none is carried (doorAir.ts tableCells:
    // plain water only; a run's sixth trial without a door had tall seagrass there and no other cell, "no cell beside the bot").
    const plants = [door, door.offset(0, 1, 0), new Vec3(cx, bed + 1, cz)].filter((c) => plant(blockAt(c)));
    const y = Math.max(lowest, bed - SEA_UNDER_BED);
    if (depth === 3) {
      // The roof in the bed's top, against a wall of the hole there (the one across from the door first).
      const roof = new Vec3(cx, bed, cz);
      const wall = [[-sx, -sz] as [number, number], ...SIDES.filter(([dx, dz]) => !(dx === -sx && dz === -sz))][0];
      const against = roof.offset(wall[0], 0, wall[1]);
      return { bed, door, side, hole, bottom, plants, roof, helper: null, against, face: new Vec3(0 - wall[0], 0, 0 - wall[1]), y };
    }
    // The roof's cell over the hole: a plant there goes with the gravel under it.
    const roof = new Vec3(cx, bed + 1, cz);
    if (!clearable(blockAt(roof))) continue;
    // A full block beside the roof's cell already (the bed higher there): set against it, no helper.
    const others = [[-sx, -sz] as [number, number], ...SIDES.filter(([dx, dz]) => !(dx === -sx && dz === -sz) && !(dx === sx && dz === sz))];
    const wall = others.find(([dx, dz]) => solid(at(dx, bed + 1, dz)));
    if (wall) return { bed, door, side, hole, bottom, plants, roof, helper: null, against: roof.offset(wall[0], 0, wall[1]), face: new Vec3(0 - wall[0], 0, 0 - wall[1]), y };
    // The helper: a cell beside the roof's (not the door's), water or a plant to dig out, a full block under it to set it on.
    const help = others.find(([dx, dz]) => clearable(at(dx, bed + 1, dz)) && solid(at(dx, bed, dz)));
    if (!help) continue;
    const helper = roof.offset(help[0], 0, help[1]);
    if (plant(blockAt(helper))) plants.push(helper);
    return { bed, door, side, hole, bottom, plants, roof, helper, against: helper, face: new Vec3(0 - help[0], 0, 0 - help[1]), y };
  }
  return null;
}
