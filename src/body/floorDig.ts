// Round 13j (docs/phases/13j.md), the owner's word of 2026-11-28, asked how far to close the falls: "Only the
// digging". Never dig the block that holds the bot up when what lies under it is a fall of more than 3
// onto ground (one that hurts), lava or the void; water under it breaks the fall and stays allowed. Every dig, whoever
// begins it: the pathfinder's (it digs a step's blocks from wherever the bot stands: 13b's z12b-s8, its shaft's floor dug
// under it over a cave, 17 down, 20 to 6), mc.mine and mc.collect, the strip mine, the stair down, the vein, a reflex.
// The keys' guard (11j) holds only falls that kill, as before; this is the dig's rule, not the walk's.
//
// Round 19b (docs/phases/19b.md), the owner's word of 2026-12-03 (on z19c-s3's death): "when mining never dig a
// block straight under itself that leads to a fall". z19c-s3 (the line e8efd24d, 38.4 min, an iron chestplate and a shield:
// 11 of 18 points, out of full gear): mc.collect("coal_ore") walked to a drop onto a coal ore that was an open cave's roof,
// one block thick, and dug it from on top; 13j let it pass, the cave's bottom 13 down being a waterfall's water: 15.9 down
// into the cave, zombies and skeletons there, dead 27 s later. So water no longer breaks the fall (floorDigKnobs.water): a
// fall of HURTING_FALL or more into water is refused as one onto ground. And the model's mining calls (mc.mine, mc.collect,
// their veins, the strip mine's mines) judge the dig of the floor under the feet as a walk down the cells under it, by their
// walks' judge (blocks.ts, floorDigKnobs.cave; bareCave.ts caveWalkVeto: out of full gear or with no food, no way into an open
// cave), so a shorter drop into an open cave is refused too.
//
// Round 19h3 (docs/phases/19h3.md), the owner's word of 2026-12-04 (on 19h2's open point 1): in the End with none of the
// means against the crystals (crystalBook.ts deathAllowed: the model is told a death is allowed as the way back) the block
// over the void may be dug (`voidOk`, voidDeath.ts voidAllowed: the dig hook in vanilla.ts and mc.mine in blocks.ts pass
// it): z19a-s1 at 379.6 min, its mc.mine of the end stone at (9, 13, 0) under its feet, the void under it, refused. Lava,
// ground and water under it as before; the pathfinder's step aside (walkOn.ts) as before.
import type { Vec3Like } from "../core/worldState";

/** A fall this long hurts: the game takes a point of health for every block beyond three. */
export const HURTING_FALL = 4;
/** The column under the block is read this far down at most. */
const LOOK_DOWN = 384;

/** A cell as the rule reads it: its name, whether it is a full block (a collision box), null when not loaded. */
export type FloorRead = (p: Vec3Like) => { name: string; full: boolean } | null;

export interface UnderFeet {
  /** The block holds the bot up alone: no other block under the bot's box at its height. */
  only: boolean;
  /** Where the bot comes down once it is dug: ground, water, lava, the void, or an unloaded column. */
  into: "ground" | "water" | "lava" | "void" | "unloaded";
  /** The fall in blocks, from the feet to the landing's top (to the water's top, the lava's). */
  fall: number;
}

const WATER = new Set(["water", "bubble_column"]);

/**
 * What digging `block` does to the bot at `position` (its feet; the box is 0.6 wide): null when the block is not under
 * the feet's cell or another block under the box holds the bot up too. Else where the fall ends and how long it is:
 * the cells under the block read down to the first full block (ground), water, lava, or the world's floor (`minY`).
 */
export function underFeet(position: Vec3Like, block: Vec3Like, read: FloorRead, minY: number): UnderFeet | null {
  const feetY = Math.floor(position.y + 0.05);
  if (block.y !== feetY - 1) return null;
  const xs = new Set([Math.floor(position.x - 0.3 + 1e-3), Math.floor(position.x + 0.3 - 1e-3)]);
  const zs = new Set([Math.floor(position.z - 0.3 + 1e-3), Math.floor(position.z + 0.3 - 1e-3)]);
  if (!xs.has(block.x) || !zs.has(block.z)) return null;
  for (const x of xs) for (const z of zs) if ((x !== block.x || z !== block.z) && read({ x, y: block.y, z })?.full) return null;
  for (let d = 1; d <= LOOK_DOWN; d++) {
    const y = block.y - d;
    if (y < minY) return { only: true, into: "void", fall: feetY - minY + 64 };
    const b = read({ x: block.x, y, z: block.z });
    if (!b) return { only: true, into: "unloaded", fall: d };
    if (b.name === "lava") return { only: true, into: "lava", fall: d };
    if (WATER.has(b.name)) return { only: true, into: "water", fall: d };
    if (b.full) return { only: true, into: "ground", fall: d };
  }
  return { only: true, into: "unloaded", fall: LOOK_DOWN };
}

/**
 * Whether the fall under a dug floor is refused: onto ground one of HURTING_FALL or more (13j), lava, the void or an unloaded
 * column at any depth; 19b, into water one of HURTING_FALL or more too (13j let water break the fall), by floorDigKnobs.water.
 * 19h3: `voidOk`, the void not refused (the End, a death allowed there: voidDeath.ts voidAllowed).
 */
export function floorFallRefused(u: UnderFeet, water = floorDigKnobs.water, voidOk = false): boolean {
  if (u.into === "ground") return u.fall >= HURTING_FALL;
  if (u.into === "water") return water && u.fall >= HURTING_FALL;
  if (u.into === "void") return !voidOk;
  return true;
}

/**
 * 13j's rule: why `block` (named `name`) must not be dug with the bot at `position`, or null. Onto ground a fall of
 * HURTING_FALL or more; lava or the void at any depth; an unloaded column too (no ground known under it). 19b: into water a
 * fall of HURTING_FALL or more too (floorFallRefused).
 */
export function floorDigRefusal(position: Vec3Like, block: Vec3Like, name: string, read: FloorRead, minY: number, voidOk = false): string | null {
  const u = underFeet(position, block, read, minY);
  if (!u || !floorFallRefused(u, floorDigKnobs.water, voidOk)) return null;
  const at = `(${block.x}, ${block.y}, ${block.z})`;
  const what =
    u.into === "lava"
      ? `lava ${u.fall - 1} under it`
      : u.into === "void"
        ? "the void under it"
        : u.into === "unloaded"
          ? "no ground known under it"
          : u.into === "water"
            ? `${u.fall - 1} blocks of air under it and water at their bottom: a fall of ${u.fall}`
            : `${u.fall - 1} blocks of air under it: a fall of ${u.fall} (a fall hurts from ${HURTING_FALL})`;
  return `${name} at ${at} holds the bot up, with ${what}: not dug from on top of it`;
}

/**
 * 19b: the cells the feet drop through once `block` under them is dug, the dug cell first, down to the cell they come to
 * rest in (on the ground's top, or afloat at the water's top): the drop as a walk's way (the cells' middles, as the
 * plugin's moves are) for a judge of walks (blocks.ts: bareCave.ts caveWalkVeto).
 */
export function dropWay(block: Vec3Like, u: UnderFeet): Vec3Like[] {
  const way: Vec3Like[] = [];
  for (let y = block.y; y > block.y - u.fall; y--) way.push({ x: block.x + 0.5, y, z: block.z + 0.5 });
  return way;
}

/**
 * 13j: `hold` off (FLOOR_DIG_HOLD=off) for measuring the line's way on the same tree: no dig refused, no step aside put in.
 * 19b (FLOOR_DIG_WATER=off, FLOOR_DIG_CAVE=off: the line): `water`, a fall of HURTING_FALL or more into water refused too
 * (floorFallRefused); `cave`, the model's mining calls judge the dig of the floor under the feet as a walk down the cells
 * under it (dropWay) by their walks' judge (blocks.ts digOne).
 */
export const floorDigKnobs = {
  hold: (process.env.FLOOR_DIG_HOLD ?? "on").trim().toLowerCase() !== "off",
  water: (process.env.FLOOR_DIG_WATER ?? "on").trim().toLowerCase() !== "off",
  cave: (process.env.FLOOR_DIG_CAVE ?? "on").trim().toLowerCase() !== "off"
};

/** A step of the pathfinder's plan as the rule reads it (lib/move.js: the cell's corner, the blocks to dig and to set). */
export interface PlanStep {
  x: number;
  y: number;
  z: number;
  toBreak?: Vec3Like[];
  toPlace?: unknown[];
}

const passable = (b: { name: string; full: boolean } | null): boolean => !!b && !b.full && b.name !== "lava" && !WATER.has(b.name);

/**
 * 13j: the plugin's first step digs the block that holds the bot up over a fall that hurts (floorDigRefusal): where the
 * plan meant the bot to stand for it. mineflayer-pathfinder's pathFromPlayer drops a plan's first step as passed when the
 * corner of the next one (a step with digs keeps its cell's corner as its point) is nearer the bot: z12b-s8's plan "down
 * into (4857, 16, 17947), then dig (4857, 16, 17946) and set a block under it" lost its first step with the bot on
 * (4857, 16, 17946), and the plugin dug it from there (13b). The cell: beside the step's own cell at its height (its four
 * sides), open for the feet and the head, on a floor that holds and is not the block dug, nearest the bot. Null: none.
 */
export function stepAsideCell(step: PlanStep, support: Vec3Like, read: FloorRead, from: Vec3Like): Vec3Like | null {
  const cells: Vec3Like[] = [];
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const c = { x: step.x + dx, y: step.y, z: step.z + dz };
    const floor = { x: c.x, y: c.y - 1, z: c.z };
    if (floor.x === support.x && floor.y === support.y && floor.z === support.z) continue;
    if ((step.toBreak ?? []).some((b) => b.x === floor.x && b.y === floor.y && b.z === floor.z)) continue;
    if (!passable(read(c)) || !passable(read({ x: c.x, y: c.y + 1, z: c.z }))) continue;
    const f = read(floor);
    if (!f || !f.full || f.name === "lava") continue;
    cells.push(c);
  }
  const d = (c: Vec3Like): number => Math.hypot(c.x + 0.5 - from.x, c.y - from.y, c.z + 0.5 - from.z);
  return cells.sort((a, b) => d(a) - d(b))[0] ?? null;
}

/** The world's floor as mineflayer has it (bot.game.minY, untyped there), -64 by default. */
export function minYOf(bot: { game?: unknown }): number {
  const y = (bot.game as { minY?: number } | undefined)?.minY;
  return typeof y === "number" ? y : -64;
}
