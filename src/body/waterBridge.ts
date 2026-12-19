// Round 13f, the owner's word (2026-11-28, z12c-s7 on server 7, translated: "can my agent not swim at all any
// more? to get across a river he always bridges, which he should not do. server 7 built a bridge over it high up once, and
// then even at the shore's height he builds himself across the river instead of swimming ... build it in that an agent
// swims in open water instead of needlessly building across"), sharpened later: "over very long stretches he should
// take a boat, but by no means build, swim instead: building there makes no sense. if he meets drowned he should just swim
// round them."
//
// The cause is the pathfinder's prices. A block the plugin places for a step forward costs its placeCost (1 in the
// overworld) on top of the move's 1, so a bridge over water is 2 a cell; a move from a water cell costs the move's 1 and
// the line's liquidCost 4 (nav.ts setupNavigation: "Prefer walking around water over swimming through it"), 5 a cell.
// Every walk that carried blocks (z12c-s7: 125 cobblestone at 69 min) bridged the river: goTo({x: -4755, z: 13970}) from
// the east bank 4 over the water 12 blocks at the bank's height, goTo({x: -4754, y: 62, z: 13987}) 13 blocks at the
// water's (13f.md). goTo's own swim (SWIM_ACROSS_FROM) sees only water at the bot's height and the cell under it, on the
// straight line, for a goal without a y: neither walk was one. A dearer bridge cell over the water alone was no answer:
// the plan towered one or four blocks up on the bank and bridged over the river from there (13f.md, the offline plans).
//
// The rules, in the overworld, on every walk but the flight from drowned (waterThreats.ts, as it is):
//   - no planned move places a block over open water: into a water cell, or with the water's top OPEN_WATER_NEAR or fewer
//     under it, nothing but open cells between (waterUnder "near"). The walk swims there. Water deeper under the block
//     (to OPEN_WATER_DEPTH: a pool at a pit's foot, a river far down a canyon, where no swim leads) costs WATER_BRIDGE_COST
//     more a column instead, a bridge cell dearer than a swim's, so that no plan towers up the bank and bridges over the
//     river from above the near reach (the first try's plans did, 13f.md) where it can swim. A waterfall's falling sheet is
//     no open water (8a's gap: the line's bridge through it). Towers and steps on land, a drop into water, the boat across
//     a long stretch (7m, 11o: before the walk) and the descent by boat are as they were; the Nether's lava bridges are
//     lavaBridge.ts's (no water there).
//   - a step into water within DROWNED_KEEP of a drowned in the water costs DROWNED_SWIM_COST more (drownedSwimCost): the
//     swim goes round them, out of the reach that starts the flight (DROWNED_NEAR_IN_WATER).
import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { holdsWater } from "./breathing";
import { worldStepCache } from "./stepCostCache";

/** A block with the water's top this many cells under it at most is over open water: no such block (z12c-s7's east bank: 3). */
export const OPEN_WATER_NEAR = 6;
/** Deeper down to this a column is looked at: such a block costs WATER_BRIDGE_COST more. */
export const OPEN_WATER_DEPTH = 64;
/** A bridge cell over water deep under it: 2 + 4 = 6, dearer than a swim's cell (1 + liquidCost 4). */
export const WATER_BRIDGE_COST = 4;
/** A water cell this near a drowned in the water is out of the swim's way (waterThreats.ts DROWNED_NEAR_IN_WATER, 12: the flight's reach, and one more). */
export const DROWNED_KEEP = 13;
/** What such a cell costs on top of the swim's own 5: round them where the way round is not much longer. */
export const DROWNED_SWIM_COST = 10;
/** The drowned are read this near the bot, once a DROWNED_READ_MS. */
const DROWNED_READ_WITHIN = 64;
const DROWNED_READ_MS = 1000;

type BlockAt = (p: Vec3) => Pick<Block, "name" | "boundingBox" | "getProperties"> | null;

/** What water a block placed into a cell stands over: none, water deep under it, open water near under it (or in the cell). */
export type WaterUnder = "none" | "deep" | "near";

/**
 * What a block placed into the cell (x, top, z) stands over (pure but for the reads): "near" when the cell holds water (a
 * placed block replaces it) or the cells under it are open (no block's box) down to water OPEN_WATER_NEAR or fewer under
 * it; "deep" for such water deeper down, to OPEN_WATER_DEPTH; else "none": a floor first, lava first, falling water first
 * (a waterfall's sheet), or no water within reach. Still or running water alike (no exception for a current).
 */
export function waterUnder(blockAt: BlockAt, x: number, top: number, z: number): WaterUnder {
  for (let k = 0; k <= OPEN_WATER_DEPTH; k++) {
    const b = blockAt(new Vec3(x, top - k, z));
    if (!b) return "none";
    if (b.name === "water" && Number((b.getProperties?.() as { level?: unknown } | undefined)?.level ?? 0) >= 8) return "none";
    if (holdsWater(b as Block)) return k <= OPEN_WATER_NEAR ? "near" : "deep";
    if (b.name === "lava" || b.boundingBox !== "empty") return "none";
  }
  return "none";
}

/** Whether a block placed into the cell stands over open water near under it (waterUnder "near"): never planned. */
export function overOpenWater(blockAt: BlockAt, x: number, top: number, z: number): boolean {
  return waterUnder(blockAt, x, top, z) === "near";
}

type Placed = { x: number; y: number; z: number; dx?: number; dy?: number; dz?: number; useOne?: boolean };
type Move = { x: number; y: number; z: number; cost: number; toPlace?: Placed[] };

/**
 * A planned move's placed blocks by the water under them (`under` answers for a cell: waterUnder): whether one is over open
 * water near under it, and how many columns are over water deep under them (each once); a gate it only opens (useOne) is none.
 */
export function bridgeOverWater(under: (x: number, y: number, z: number) => WaterUnder, move: Move): { near: boolean; deep: number } {
  let deep = 0;
  const columns = new Set<string>();
  for (const p of move.toPlace ?? []) {
    if (p.useOne) continue;
    const x = p.x + (p.dx ?? 0);
    const z = p.z + (p.dz ?? 0);
    const w = under(x, p.y + (p.dy ?? 0), z);
    if (w === "near") return { near: true, deep: 0 };
    if (w === "deep" && !columns.has(`${x},${z}`)) {
      columns.add(`${x},${z}`);
      deep++;
    }
  }
  return { near: false, deep };
}

/** The step cost of a water cell by the drowned in the water about (pure): DROWNED_SWIM_COST within DROWNED_KEEP of one, else 0. */
export function drownedSwimCostAt(drowned: ReadonlyArray<{ x: number; y: number; z: number }>, cell: { x: number; y: number; z: number }): number {
  for (const d of drowned) {
    if (Math.hypot(d.x - (cell.x + 0.5), d.y - cell.y, d.z - (cell.z + 0.5)) <= DROWNED_KEEP) return DROWNED_SWIM_COST;
  }
  return 0;
}

export interface WaterBridgeRule {
  /** Off: the line's walks (the tests' A/B; SWIM_OVER_BRIDGES=off). */
  on: boolean;
  /** The moves taken out since setupNavigation (for the record). */
  refused: number;
  /** The moves priced up for water deep under their blocks. */
  priced: number;
}

const rules = new WeakMap<Bot, WaterBridgeRule>();

/** The bot's rule, when swimOverBridges set one. */
export function waterBridgeRule(bot: Bot): WaterBridgeRule | undefined {
  return rules.get(bot);
}

const inOverworld = (bot: Bot): boolean => String(bot.game?.dimension ?? "").replace(/^minecraft:/, "") === "overworld";

/**
 * 13f: the movements' planned moves that place a block over open water taken out (over water deep under it priced), and a step into water near a drowned
 * priced (drownedSwimCost), in the overworld while `exempt` gives no reason (nav.ts: the flight from drowned). Over the
 * movements' own getNeighbors as it is (an own property: the copies of the movements take it along, as nav.ts's and
 * surfaceWalk.ts's wrappers); call it after them. The column verdicts cached in the bot's step cache (stepCostCache.ts:
 * forgotten when a block in the column changes).
 */
export function swimOverBridges(bot: Bot, movements: Movements, exempt: () => string | null): WaterBridgeRule {
  const rule: WaterBridgeRule = { on: (process.env.SWIM_OVER_BRIDGES ?? "on").trim().toLowerCase() !== "off", refused: 0, priced: 0 };
  rules.set(bot, rule);
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  const column = worldStepCache(bot).column((a: BlockAt, x: number, top: number, z: number) => waterUnder(a, x, top, z));
  const under = (x: number, y: number, z: number): WaterUnder => column(blockAt, x, y, z);
  type Self = { getNeighbors(node: unknown): Move[] };
  const before = (movements as unknown as Self).getNeighbors;
  (movements as unknown as Self).getNeighbors = function (this: Self, node: unknown): Move[] {
    const neighbors = before.call(this, node);
    if (!rule.on || !inOverworld(bot) || exempt() !== null) return neighbors;
    for (let i = neighbors.length - 1; i >= 0; i--) {
      if (!neighbors[i].toPlace?.length) continue;
      const w = bridgeOverWater(under, neighbors[i]);
      if (w.near) {
        neighbors.splice(i, 1);
        rule.refused++;
      } else if (w.deep > 0) {
        neighbors[i].cost += w.deep * WATER_BRIDGE_COST;
        rule.priced++;
      }
    }
    return neighbors;
  };
  movements.exclusionAreasStep.push(drownedSwimCost(bot, rule, exempt));
  return rule;
}

/**
 * 13f, the owner's word ("if he meets drowned he should just swim round them"): nav.ts's step rule, so that a swim keeps
 * out of a drowned's reach: a step into a water cell within DROWNED_KEEP of a drowned in the water costs DROWNED_SWIM_COST.
 * The drowned within DROWNED_READ_WITHIN read once a DROWNED_READ_MS, each cell weighed once a read; none about, 0.
 */
export function drownedSwimCost(bot: Bot, rule: WaterBridgeRule, exempt: () => string | null): (block: { position?: { x: number; y: number; z: number } }) => number {
  let read: { at: number; drowned: Array<{ x: number; y: number; z: number }>; cells: Map<string, number> } | null = null;
  return (block) => {
    const p = block.position;
    if (!p || !rule.on) return 0;
    const now = Date.now();
    if (!read || now - read.at > DROWNED_READ_MS) {
      const here = bot.entity?.position;
      const drowned: Array<{ x: number; y: number; z: number }> = [];
      if (here && inOverworld(bot) && exempt() === null) {
        for (const e of Object.values(bot.entities ?? {})) {
          if (e?.name !== "drowned" || !e.position || e === bot.entity || e.position.distanceTo(here) > DROWNED_READ_WITHIN) continue;
          const feet = bot.blockAt(e.position.floored());
          const eyes = bot.blockAt(e.position.offset(0, 1.6, 0).floored());
          if (holdsWater(feet) || holdsWater(eyes)) drowned.push({ x: e.position.x, y: e.position.y, z: e.position.z });
        }
      }
      read = { at: now, drowned, cells: new Map() };
    }
    if (read.drowned.length === 0) return 0;
    const key = `${p.x},${p.y},${p.z}`;
    let cost = read.cells.get(key);
    if (cost === undefined) {
      cost = holdsWater(bot.blockAt(new Vec3(p.x, p.y, p.z))) ? drownedSwimCostAt(read.drowned, p) : 0;
      read.cells.set(key, cost);
    }
    return cost;
  };
}
