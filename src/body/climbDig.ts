// 21e (docs/phases/21e.md, floodClimb.ts): the climb's switches and the walk's dig rule while a climb is under way, apart from
// floodClimb.ts so that nav.ts (which puts the rule on every bot's movements) imports no more than breathing.ts for it: no
// import cycle through the climb's turn (floodClimb.ts uses nav.ts, blocks.ts, pillar.ts).
// z21d (snap-4cf14b9f, 21.2 min): the climb's walk dug (-203, 36, -182), the block under a waterlogged glow lichen on a flooded
// cave's floor; mineflayer-pathfinder's dontCreateFlow looks for a water or lava block over or beside a block it digs, not for a
// block that holds water, and the cave's water came down the shaft.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";

/**
 * 21e's switches (the server test's arms, line against fix on the same place): `on`, the climb's rule at a flooded cave (off: the
 * line, the walk goes on in the water); `waterlogged`, the climb's walk digs no block a waterlogged block touches (off: the
 * plugin's dontCreateFlow alone, blind to it). 21e3's `airOver` (FLOOD_AIR_OVER=off: 21e's cover, any block within 128 over the
 * water's top): the rule only for water with no air over its top (floodClimb.ts underCover).
 */
export const floodClimbKnobs = { on: true, waterlogged: true, airOver: (process.env.FLOOD_AIR_OVER ?? "on").trim().toLowerCase() !== "off" };

export type FloodCell = { name: string; boundingBox: string; hardness?: number | null; getProperties?: () => Record<string, unknown> } | null | undefined;
export type FloodLookup = (p: Vec3) => FloodCell;

/** Over and the four sides: where a dug block's neighbour lets water into it. */
const OVER_AND_SIDES: ReadonlyArray<readonly [number, number, number]> = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

/** 21e (pure): a dig of the block at `cell` lets water in: a block that holds water over it or beside it (waterlogged ones too). */
export function waterBesideDig(lookup: FloodLookup, cell: Vec3Like): boolean {
  const c = new Vec3(cell.x, cell.y, cell.z);
  return OVER_AND_SIDES.some(([dx, dy, dz]) => {
    const b = lookup(c.offset(dx, dy, dz));
    return !!b && holdsWater(b as unknown as Block);
  });
}

/** The bots whose climb is under way (climbDigRule's). */
const climbing = new WeakSet<Bot>();
export function setClimbing(bot: Bot, on: boolean): void {
  if (on) climbing.add(bot);
  else climbing.delete(bot);
}

/**
 * 21e (floodClimbKnobs.waterlogged): the walk's break rule (nav.ts setupNavigation): in the climb no block dug that a block holding
 * water touches over it or beside it (the plugin's dontCreateFlow sees water and lava blocks only: z21d's lichen). 100: not dug.
 */
export function climbDigRule(bot: Bot): (block: { position?: Vec3 }) => number {
  return (block) => (floodClimbKnobs.waterlogged && climbing.has(bot) && block.position && waterBesideDig((p) => bot.blockAt(p), block.position) ? 100 : 0);
}
