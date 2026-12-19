// Round 8k: the pathfinder's walk in water as the body can follow it (z3a-s1, 2026-11-23, server 1, the line 71028ef:
// a goTo south across a river 8 wide, seagrass on its bed, bobbed for 3 minutes at the north bank until its own limit).
//
// What the plugin did there (river8k.itest's "bank", the fixture 8k-z3a-river): it planned the way across along the
// river's bed, 2 to 3 under the water's top, and its follower, which holds jump whenever the body is in water, kept the
// body at the surface, never within 1 of the next node's height; after its 3.5 s it planned again, the same way or one
// back up the bank and down into the bed again, for good. Two things in the plugin's picture of water made the bed the
// way:
//   - seagrass, tall seagrass, kelp and bubble columns are no liquid to it (its `liquids` holds water and lava), so a
//     cell of them is air: no liquid cost (the line's 4 a move in water), a drop into one allowed ("dont go
//     underwater" asks for liquid), a parkour jump out of one allowed ("cant jump from water"); the game and its
//     physics (prismarine-physics' waterLike) have them as water;
//   - a move keeps the height it starts at, so from a node under the surface every node is under it, and a drop into
//     water lands two under the edge it left (getLandingBlock looks from two down): nodes the body floats over.
// The rules here: those plants are liquid to the plugin; a planned node in open water is where the body floats in that
// column (floatCell: the surface's cell; water under a ceiling, a flooded tunnel or cave, is left as the line has it),
// as the follower can only rise there; a path's node the plugin's own post-processing set a cell lower (a node in a
// plant has no shape to stand on: one down) is set back up the same way; and from the surface over deep water a move
// out onto a bank level with it (outOntoTheBank), which the plugin's jump up refuses there (it measures the jump from
// the water under the feet).
import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";

/** The blocks the game has as water that the pathfinder has as air (its `liquids` holds water and lava only). */
export const WATER_PLANTS = ["seagrass", "tall_seagrass", "kelp", "kelp_plant", "bubble_column"] as const;

type BlockAt = (p: Vec3) => Block | null;

/** At most this far up a column is looked at for its surface. */
const MAX_RISE = 64;

/** 8k: water that runs (flowing or falling: a water block whose level is not a source's 0); a source, a plant in water or a waterlogged block is still. */
export function runningWater(block: Block | null): boolean {
  if (!block || block.name !== "water") return false;
  const level = Number((block.getProperties?.() as { level?: unknown } | undefined)?.level ?? 0);
  return Number.isFinite(level) && level !== 0;
}

/** Water that stands: a source, a water plant, a waterlogged block (holdsWater, not runningWater). */
const stillWater = (block: Block | null): boolean => holdsWater(block) && !runningWater(block);

/**
 * The feet's cell the body floats in, from the cell `cell` up (pure): in open still water the surface's cell (the top
 * water cell of the column, the air over it: the feet in it bobbing 0.1 to 0.9 over its floor, the head out), as the
 * plugin holds jump in water and the body rises while it can. Anything else as it is: a cell with no water; water
 * under a ceiling (the column's water ends at a full block's box: a flooded tunnel or cave); a column with running
 * water in it (a stream's current, a waterfall's falling sheet: the line's walk there unchanged). The death was a river
 * of sources open to the sky.
 */
export function floatCell(blockAt: BlockAt, cell: Vec3Like): number {
  const x = Math.floor(cell.x);
  const z = Math.floor(cell.z);
  const y = Math.floor(cell.y);
  if (!stillWater(blockAt(new Vec3(x, y, z)))) return y;
  let top = y;
  while (top - y < MAX_RISE && holdsWater(blockAt(new Vec3(x, top + 1, z)))) {
    if (!stillWater(blockAt(new Vec3(x, top + 1, z)))) return y;
    top++;
  }
  if (top - y >= MAX_RISE) return y;
  // The water's top under a roof (a full block right over it): no surface to float at, the cell as it is.
  if (blockAt(new Vec3(x, top + 1, z))?.boundingBox === "block") return y;
  return top;
}

type Node = { x: number; y: number; z: number; hash?: string; toBreak?: unknown[]; toPlace?: unknown[]; remainingBlocks?: number };

/* eslint-disable @typescript-eslint/no-require-imports */
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number, toBreak?: unknown[], toPlace?: unknown[], parkour?: boolean) => Node;
/* eslint-enable @typescript-eslint/no-require-imports */

const CARDINAL: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** The plugin's cost of a jump up (getMoveJumpUp). */
const JUMP_OUT_COST = 2;

type PlannerBlock = { physical: boolean; safe: boolean; liquid: boolean };
type Planner = { getBlock(node: Node, dx: number, dy: number, dz: number): PlannerBlock; exclusionStep(block: PlannerBlock): number };

/**
 * 8k: out of deep still water onto a bank level with it, as a player swims out (the game's lift out of a liquid: a body
 * in water pressed against a block with the space 0.6 over it free is lifted 0.3 a tick): from a node at the surface
 * (its feet cell water, the head's out) over water (the plugin's jump up measures from the floor under the feet, water
 * there, and finds the bank's top 2 over it: "too high"; with the nodes in open water at the surface, floatTheNodes,
 * the line's ways out from the bed are gone too), to the cell over a bank block beside it at the feet's height with
 * room for the body there and over the head. A bank one or more over the water is none: on the server the plugin's
 * follower, its jump held against such a bank, was lifted to within half a block of its top and let go of its keys
 * there again and again (the hand-over's try, section 6); the swim's outOfWater sets or digs a step after the walk's
 * "no path" or "no progress". The moves pushed.
 */
export function outOntoTheBank(planner: Planner, blockAt: BlockAt, node: Node, neighbors: Node[]): number {
  const at = (dx: number, dy: number, dz: number): Block | null => blockAt(new Vec3(node.x + dx, node.y + dy, node.z + dz));
  if (!stillWater(at(0, 0, 0)) || holdsWater(at(0, 1, 0)) || !stillWater(at(0, -1, 0))) return 0;
  if (!planner.getBlock(node, 0, 1, 0).safe || !planner.getBlock(node, 0, 2, 0).safe) return 0;
  let pushed = 0;
  for (const [dx, dz] of CARDINAL) {
    if (!planner.getBlock(node, dx, 0, dz).physical) continue;
    const feet = planner.getBlock(node, dx, 1, dz);
    const head = planner.getBlock(node, dx, 2, dz);
    if (!feet.safe || !head.safe || feet.liquid || head.liquid) continue;
    if (neighbors.some((n) => n.x === node.x + dx && n.y === node.y + 1 && n.z === node.z + dz)) continue;
    const cost = JUMP_OUT_COST + planner.exclusionStep(feet);
    if (cost > 100) continue;
    neighbors.push(new Move(node.x + dx, node.y + 1, node.z + dz, node.remainingBlocks ?? 0, cost, [], [], false));
    pushed++;
  }
  return pushed;
}

/**
 * The nodes of a planned way set at the height the body floats at in their columns (floatCell), in place: a node with
 * blocks to dig or place is left as it is. The number of nodes set up.
 */
export function floatTheNodes(blockAt: BlockAt, nodes: Node[]): number {
  let raised = 0;
  for (const n of nodes) {
    if ((n.toBreak?.length ?? 0) > 0 || (n.toPlace?.length ?? 0) > 0) continue;
    const y = floatCell(blockAt, n);
    if (y <= Math.floor(n.y)) continue;
    // A post-processed node stands at its floor's height (a whole number in water); a planned one is its cell.
    n.y = y;
    if (n.hash !== undefined) n.hash = `${n.x},${n.y},${n.z}`;
    raised++;
  }
  return raised;
}

/**
 * The surface rule's switch (8k), one per bot: `on` lifts the nodes and offers the move out (the plants stay liquid
 * either way); `floated` counts the nodes it lifted since the walk began (nav.ts runGoal sets both: the rule only for a
 * walk that does not start afloat, and a walk it left with no way planned once more without it).
 */
export interface SurfaceRule {
  on: boolean;
  floated: number;
}

const surfaceRules = new WeakMap<Bot, SurfaceRule>();

/** The bot's surface rule, when keepWalksAtTheSurface set one. */
export function surfaceRule(bot: Bot): SurfaceRule | undefined {
  return surfaceRules.get(bot);
}

/**
 * The pathfinder's movements kept to what the body can follow in water (8k): the water plants liquid; while the
 * bot's surface rule is on, every planned move's node in open still water at the body's floating height, a move out of
 * deep water onto a level bank, and the plugin's paths set back up where its post-processing put a node in a plant a
 * cell lower. Call once, on the movements setupNavigation makes (its copies keep it), after the other wrappers of
 * getNeighbors (it calls the one it finds).
 */
export function keepWalksAtTheSurface(bot: Bot, movements: Movements): void {
  const liquids = (movements as unknown as { liquids: Set<number> }).liquids;
  for (const name of WATER_PLANTS) {
    const block = bot.registry.blocksByName[name];
    if (block) liquids.add(block.id);
  }
  const blockAt: BlockAt = (p) => bot.blockAt(p);
  const rule: SurfaceRule = { on: true, floated: 0 };
  surfaceRules.set(bot, rule);
  type Self = { getNeighbors(node: Node): Node[] };
  // Over the movements' own getNeighbors as it is (nav.ts's climb rule wraps it too: holdReactionsToTheClimbRule), the
  // plugin's when none; called on the object it is called on (`this`), as nav.ts's wrappers: copies keep it.
  const before = (movements as unknown as Self).getNeighbors;
  (movements as unknown as Self).getNeighbors = function (this: Self, node: Node): Node[] {
    const neighbors = before.call(this, node);
    if (!rule.on) return neighbors;
    rule.floated += floatTheNodes(blockAt, neighbors);
    outOntoTheBank(this as unknown as Planner, blockAt, node, neighbors);
    return neighbors;
  };
  // Before the plugin takes the path (it emits path_update, then follows results.path: the same nodes).
  bot.on("path_update" as never, ((results: { path?: Node[] }) => {
    if (rule.on && results?.path?.length) floatTheNodes(blockAt, results.path);
  }) as never);
}
