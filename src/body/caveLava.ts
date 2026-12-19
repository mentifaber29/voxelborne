// No step beside lava on a cave's walk (round 7p). z1v-s8 (2026-11-22, the line d6432ed, 62.1 min) died of it: bare
// but for a shield, mc.exploreCave saw a cave's mouth 6 below and walked toward it from a ledge at y -40 with a pool of
// flowing lava one down in the floor beside it (a source in the wall, its flow spread over the floor below, every cell
// of it flowing). The walk's way ran beside the pool: calm (health 20, nothing about) a plan weighs no lava beside a
// cell (nav.ts's walk modes, the owner's word for walks on the surface and in the Nether), and the one rule that holds
// in every mode, no step beside running lava (lavaFlow.lavaStreamBeside), is asked of the cell a move goes into but not
// of where a diagonal step down or a drop of 2 or more lands (the plugin's getMoveDiagonal and getMoveDropDown weigh
// the cells over the landing only). The bot came down beside the pool's tip, the plugin stopped it for a dig there
// (its fullStop sets the body onto the middle of the cell its position floors to), the body stood in the lava's cell:
// 20 to 8 in 1.5 s, then 15 s of fire with no water at hand. In a cave a player keeps a block away from lava, the more
// so with nothing to put out the fire: on a cave's walk (caves.ts's caveWalk: the walk to a stand, a mouth, an ore, a
// tunnel hop, the way back) no cell with lava in it, under it, or in the 8 cells round it at its level or one below is
// stepped into, nor one over an open column with such lava down to the column's floor (a drop's way and its landing:
// the plugin asks of the cells over a landing, so the landing's lava is asked of them). Pure where it reads the world.
import type { Bot } from "mineflayer";
import type { Vec3 } from "vec3";
import { FORBIDDEN } from "./nav";
import { isLava, isSolid, type Lookup } from "./lavaFlow";
import { worldStepCache, type CachedStepCost } from "./stepCostCache";

/** How far down an open column under a cell is looked along (a drop's way to its landing): the plugin's drop of 4 and its landing. */
export const CAVE_DROP_LOOK = 5;

/**
 * Whether a cave's walk keeps out of `cell` for lava: lava in it, under it, or in the 8 cells round it at its level or
 * the level below (still or flowing); over an open column (nothing solid under the cell), the same for each cell down
 * the column to its floor, at most CAVE_DROP_LOOK down. An unknown cell ends the look (as the plugin's own rules).
 */
export function lavaBesideStep(lookup: Lookup, cell: Vec3): boolean {
  let c = cell;
  for (let down = 0; down <= CAVE_DROP_LOOK; down++) {
    for (let dy = 0; dy >= -1; dy--) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) if (isLava(lookup(c.offset(dx, dy, dz)))) return true;
      }
    }
    const under = lookup(c.offset(0, -1, 0));
    if (!under || isSolid(under)) return false;
    c = c.offset(0, -1, 0);
  }
  return false;
}

export interface CaveLavaRule {
  /** The step rule: FORBIDDEN for a cell lavaBesideStep keeps out of, else 0 (cached per cell, forgotten when a block it read changes). */
  (block: { position?: Vec3 }): number;
  /** Cells it kept out of since the count was last taken (a walk that found no way says so). */
  takeCount(): number;
}

const rules = new WeakMap<Bot, CaveLavaRule>();

/** The bot's cave lava rule (one cached store per bot, stepCostCache.ts: the rule reads the cell's level and below in the 9 columns round it). */
export function caveLavaRule(bot: Bot): CaveLavaRule {
  const known = rules.get(bot);
  if (known) return known;
  const lookup: Lookup = (p) => bot.blockAt(p);
  const cached: CachedStepCost = worldStepCache(bot).cell([(block) => (block.position && lavaBesideStep(lookup, block.position) ? FORBIDDEN : 0)]);
  let kept = 0;
  const rule = ((block: { position?: Vec3 }): number => {
    const cost = cached(block);
    if (cost >= FORBIDDEN) kept++;
    return cost;
  }) as CaveLavaRule;
  rule.takeCount = () => {
    const n = kept;
    kept = 0;
    return n;
  };
  rules.set(bot, rule);
  return rule;
}

/** The words for a walk the lava rule kept from its way. */
export function lavaWayWords(kept: number): string {
  return `${kept} cell${kept === 1 ? "" : "s"} beside lava kept out of the way (no step beside lava in a cave: a touch burns 15 s)`;
}
