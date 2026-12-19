// Round 11t (docs/phases/11t.md), the owner's words of 2026-11-27 (translated): "'not reachable' does not exist in Minecraft!
// One can build or dig one's way anywhere unless it means going through bedrock or the build limit, so as long as the game
// allows it. Why does it not do it? Are bridges over lava forbidden somehow?" And on the design: "these changes must not
// lead to the bot building everywhere just because it cannot get there right now: standing on a mountain with its goal 500
// blocks off, it must not start building a bridge to it from the top."
//
// z11c-s2 (the Nether, after 8 rods): walks across the lava sea ended "unreachable: goTo (...): no path from (...)" after 20
// to 30 s, or the standstill watch cut them at 30 s first: the whole-way plan ran out of its 10 s with its best node by the
// start (the lava sea in between, which no walk of the bot's own movements crosses), runGoal planned once more with the
// plugin's place cost (10 s more), and the plan with lava bridges (12 s) came last, if at all.
//
// The walk in legs, for a walk's own goal only and only where its plan ran out of time or found no way (a walk whose plan
// succeeds is not touched): from where the bot stands, a leg toward the goal, then the whole way planned again from there.
//   1. The leg is planned, not built blind: to a cell of ground (a floor with room over it, nearest the height on the line
//      to the goal) LEG_AT along the line (LEG_DISTANCES, a little aside when that column has none), or the goal itself
//      when it is within LEG_WITHIN. The plan has the walk's own costs (walk, climb, drop, dig, place): where walking down,
//      round or through is the cheaper way over that stretch it walks.
//   2. No plan on land: the leg planned with lava bridges (lavaBridge.ts walkWithBridges: the plan may cross lava and deadly
//      drops on blocks it places straight on, built by the lava bridge's own routine).
//   3. No plan either: the straight built leg (builtLeg): along x or z toward the goal, over the floor there is, and over
//      lava (a gap with lava under it, or lava at the floor's level: a block into it) by the lava bridge's routine. Never
//      over a dry drop: from a height the way is down, not a bridge (the owner's mountain).
// Bounds: LEG_BLOCKS a leg, WALK_BLOCKS a walk, MAX_LEGS legs; "unreachable" when vanilla forbids the way (bedrock, the build
// limit, the Nether's roof), the blocks are out, the walk's limit is reached, or the walk may not bridge (bridges: false,
// the lava rules in danger), said as such. Not in a reflex's walk, not across water (the swim's).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { BRIDGE_BLOCKS, LAVA_BRIDGE_MIN_BLOCKS, LAVA_BRIDGE_RESERVE, bridgeAcross, bridgeBlocks, lavaBridgeVerdict, walkWithBridges, type LavaGap, type RunGoal } from "./lavaBridge";
import { deadlyColumn, walkModeOf } from "./nav";
import { cagePhase } from "./cagePhase";
import { lavaOverTheFeetBeside } from "./lavaFlow";
import { stepUpOrWhy } from "./pillar";
import { reactingOf } from "./reacting";
import { walkScaffolding } from "./walkOn";
import { GATHER_MAX, GATHER_MS, GATHER_WITHIN, blocksOutWords, gatherHooks, gatherWhyWords, netherrackIn, netherrackToGather, pickaxeCarried } from "./netherrackGather";

/** A goal this near (across) is its own leg. */
export const LEG_WITHIN = 32;
/** A leg's ground looked for this far along the line, the first first (between 16 and 32: a plan that short finishes inside the plugin's 10 s). */
export const LEG_DISTANCES: readonly number[] = [24, 20, 28, 16, 32];
/** And this far aside of the line (a column with no ground: lava, a ravine). */
export const LEG_ASIDE: readonly number[] = [0, 4, -4, 8, -8];
/** A leg's goal: within this of its ground cell. */
export const LEG_RANGE = 2;
/** The leg's plan on land, and its plan with bridges, are searched this long (ms). */
export const LEG_PLAN_MS = 4000;
export const LEG_BRIDGED_MS = 6000;
/** After a leg the whole way is planned again with this long a search (the walk's first plan had the plugin's 10 s). */
export const LEG_REPLAN_MS = 4000;
/** A leg's walks have this long at most. */
export const LEG_WALK_MS = 60000;
/** Blocks a leg places at most (towers, steps, bridges), and a walk. */
export const LEG_BLOCKS = 48;
export const WALK_BLOCKS = 160;
/** Legs a walk goes at most. */
export const MAX_LEGS = 16;
/** A leg that brings the bot less than this nearer the goal got nowhere; two such in a row end the walk. */
export const LEG_MIN_GAIN = 3;
/** The straight built leg goes along x or z where the goal is this far off along it at least. */
export const STRAIGHT_MIN = 1.5;
/** The straight built leg's bridge is this long at most (the next leg goes on from its end). */
export const LEG_BRIDGE_MAX = 32;
/**
 * What the walk said when the blocks are out (the owner's rule: no 'unreachable' a player's blocks would cross); 20b2: the words now
 * name a way round the lava too (netherrackGather.ts blocksOutWords, its knob wayRound off: these).
 */
export const BLOCKS_OUT = "mine more (netherrack, cobblestone: a pickaxe digs them anywhere), then walk on: the bridges built so far stay";
/** No leg is begun with less of the walk's time left. */
export const LEG_TIME_MIN = 8000;

/** A leg's ground is looked for this far over the line's height and under it. */
export const GROUND_UP = 8;
export const GROUND_DOWN = 48;

/** The Nether's roof: bedrock from y 123 to 127; a player stands under it, never on it (the roof's top is no way). */
export const NETHER_ROOF_Y = 123;

type BlockInfo = { name: string; boundingBox: string } | null;
export type Lookup = (p: Vec3) => BlockInfo;
/** Where a walk goes: its goal's point (y null: a column, goTo({x, z})). */
export type Aim = { x: number; y: number | null; z: number };

const BURNING = new Set(["lava", "fire", "soul_fire"]);
/** A floor a leg's ground may not be (it burns or hurts the feet). */
const BAD_FLOOR = new Set(["lava", "fire", "soul_fire", "magma_block", "campfire", "soul_campfire", "cactus", "pointed_dripstone", "powder_snow"]);
const UNBREAKABLE = new Set(["bedrock", "barrier", "end_portal_frame", "reinforced_deepslate", "command_block", "structure_block", "end_portal", "nether_portal", "end_gateway"]);

const open = (b: BlockInfo): boolean => !!b && b.boundingBox === "empty" && !BURNING.has(b.name) && b.name !== "water";

/** A cell the body may stand in: its floor a whole block that does not hurt, the cell and the one over it open (loaded). */
export function standable(lookup: Lookup, x: number, y: number, z: number): boolean {
  const floor = lookup(new Vec3(x, y - 1, z));
  return !!floor && floor.boundingBox === "block" && !BAD_FLOOR.has(floor.name) && open(lookup(new Vec3(x, y, z))) && open(lookup(new Vec3(x, y + 1, z)));
}

function dimensionName(d: string): string {
  return d.replace(/^minecraft:/, "");
}

/**
 * The ground in the column (x, z): the cell to stand in nearest `yRef` (ties: the lower), within GROUND_DOWN under it and
 * GROUND_UP over it (a slope's way on, not a ledge high up a cliff: from a height the leg goes down); in the Nether under its
 * roof only. Null when the column has none loaded there (lava, a drop out of sight, the void).
 */
export function groundIn(lookup: Lookup, x: number, z: number, yRef: number, dimension: string): Vec3 | null {
  const nether = dimensionName(dimension) === "the_nether";
  const top = Math.floor(Math.min(yRef + GROUND_UP, nether ? NETHER_ROOF_Y - 2 : 318));
  const bottom = Math.floor(Math.max(yRef - GROUND_DOWN, nether ? 5 : -62));
  let best: Vec3 | null = null;
  for (let y = top; y >= bottom; y--) {
    if (!standable(lookup, x, y, z)) continue;
    if (!best || Math.abs(y - yRef) <= Math.abs(best.y - yRef)) best = new Vec3(x, y, z);
  }
  return best;
}

/**
 * The leg's goal (the owner's mountain): a cell of ground LEG_DISTANCES along the line from `from` toward `aim` (LEG_ASIDE
 * of it when that column has none), its height nearest the line's (from the feet's toward the goal's; the feet's for a
 * column goal). Not at the bot's height over a valley: on its floor. Null when no column there has ground.
 */
export function legTarget(lookup: Lookup, from: Vec3Like, aim: Aim, dimension: string): Vec3 | null {
  const dx = aim.x - from.x;
  const dz = aim.z - from.z;
  const total = Math.hypot(dx, dz);
  if (total < 1) return null;
  const ux = dx / total;
  const uz = dz / total;
  for (const d of LEG_DISTANCES) {
    if (d > total - LEG_RANGE) continue;
    const yRef = aim.y === null ? from.y : from.y + (aim.y - from.y) * (d / total);
    for (const s of LEG_ASIDE) {
      const x = Math.floor(from.x + ux * d - uz * s);
      const z = Math.floor(from.z + uz * d + ux * s);
      const g = groundIn(lookup, x, z, yRef, dimension);
      if (g) return g;
    }
  }
  return null;
}

/** What vanilla forbids of a goal: the Nether's roof, the build limits. Why, or null. */
export function goalForbidden(aim: Aim, dimension: string, minY = -64, height = 384): string | null {
  if (aim.y === null) return null;
  if (dimensionName(dimension) === "the_nether" && aim.y >= NETHER_ROOF_Y + 5) return `the goal at y ${Math.floor(aim.y)} is on the Nether's roof (bedrock up to y 127): no player's way goes up there`;
  if (aim.y >= minY + height) return `the goal at y ${Math.floor(aim.y)} is over the build limit (${minY + height})`;
  if (aim.y < minY) return `the goal at y ${Math.floor(aim.y)} is under the world's floor (${minY})`;
  return null;
}

/** The column under a cell with no floor: lava (or fire) before any floor, at the floor's level or down to `depth`. */
export function lavaBelow(lookup: Lookup, cell: Vec3Like, depth = 128): boolean {
  for (let dy = 1; dy <= depth; dy++) {
    const b = lookup(new Vec3(cell.x, cell.y - dy, cell.z));
    if (!b) return false;
    if (BURNING.has(b.name)) return true;
    if (b.boundingBox === "block" || b.name === "water") return false;
  }
  return false;
}

/** The depth from a cell with no floor down to the first floor (`depth` and more: none looked at). */
function dropBelow(lookup: Lookup, cell: Vec3Like, depth = 64): number {
  for (let dy = 1; dy <= depth; dy++) {
    const b = lookup(new Vec3(cell.x, cell.y - dy, cell.z));
    if (!b || b.boundingBox === "block" || b.name === "water") return dy - 1;
  }
  return depth;
}

/** What the straight built leg does along one way: a bridge over lava (from its shore), a walk to the last floor before what it cannot cross, or why not. */
export type StraightWay = { kind: "bridge"; gap: LavaGap } | { kind: "tunnel"; from: Vec3; to: Vec3; through: string } | { kind: "walk"; to: Vec3; why: string } | { kind: "refused"; why: string };

/** The straight built leg digs through this many cells of rock at most (then the next leg looks again). */
export const TUNNEL_CELLS = 4;

const at = (p: Vec3Like): string => `(${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)})`;

/** A step of the straight way may go up this much (a block's step) and down this much (the walk's own drops). */
export const STEP_UP = 1;
export const STEP_DOWN = 3;

/**
 * The straight way from the feet's cell `from` along `dir` (a unit step along x or z), `until` columns at most (the goal's
 * own coordinate on that axis: no bridge past it) and `maxCells` bridge cells: over the floor as it goes (level, a step up
 * of STEP_UP, down STEP_DOWN), the last floor the shore; then a gap over lava at that level (no floor and lava under it, or
 * lava at the floor's level: the routine's block goes into it), bridged to the firm cell after it or to its own last block.
 * A wall (named; bedrock and the like: vanilla's), lava at the body's height, water, or a drop to dry ground deeper than a
 * step (from a height the way is down, not a bridge) end it: walked to the floor before it, or refused there.
 */
export function straightWay(lookup: Lookup, from: Vec3, dir: Vec3, until: number, maxCells: number): StraightWay {
  const floorOf = (c: Vec3): BlockInfo => lookup(c.offset(0, -1, 0));
  const solid = (b: BlockInfo): boolean => !!b && b.boundingBox === "block";
  if (!solid(floorOf(from))) return { kind: "refused", why: `not on a floor at ${at(from)}` };
  // 9v's rule for the straight way too: no cell whose floor is lower than a lava's top beside it at the floor's level (soul
  // sand by the lava sea: the feet 0.875 up, a source's top 0.889): at its edge the box is in that lava (fix6 siteG 2: a
  // bridge begun from soul sand at the lava sea's level, burned at its first block's edge).
  const lowBy = (c: Vec3): boolean => lavaOverTheFeetBeside(lookup, c);
  if (lowBy(from)) return { kind: "refused", why: `the floor at ${at(from)} is lower than the lava's top beside it` };
  let shore = from;
  const end = (why: string): StraightWay => (shore.equals(from) ? { kind: "refused", why } : { kind: "walk", to: shore, why });
  for (let k = 1; k <= until; k++) {
    const level = shore.plus(dir);
    // The floor as it goes: level first, then a step up (room over the shore for the head), then down.
    const steps = [0, ...Array.from({ length: STEP_UP }, (_, i) => i + 1).filter((up) => open(lookup(shore.offset(0, 1 + up, 0)))), ...Array.from({ length: STEP_DOWN }, (_, i) => -(i + 1))];
    const onward = steps.map((dy) => level.offset(0, dy, 0)).find((c) => standable(lookup, c.x, c.y, c.z) && !lowBy(c) && (c.y <= shore.y || open(lookup(level.offset(0, 1, 0)))) && (c.y >= shore.y || [...Array(shore.y - c.y).keys()].every((i) => open(lookup(level.offset(0, -i, 0))))));
    if (onward) {
      shore = onward;
      continue;
    }
    const feet = lookup(level);
    const head = lookup(level.offset(0, 1, 0));
    if (!feet || !head || !floorOf(level)) return end(`the way at ${at(level)} is not loaded`);
    if (BURNING.has(feet.name) || BURNING.has(head.name)) return end(`lava at the body's height at ${at(level)}`);
    const wall = solid(feet) ? feet : solid(head) ? head : null;
    if (wall) {
      const where = solid(feet) ? level : level.offset(0, 1, 0);
      if (UNBREAKABLE.has(wall.name)) return end(`${wall.name} at ${at(where)} on the straight way (no player digs it)`);
      // A tunnel through: the cells of rock at the shore's level with a floor under them, TUNNEL_CELLS at most; the plugin
      // digs them by its own rules (no dig that lets lava or water in).
      let n = 0;
      for (let j = 1; j <= Math.min(TUNNEL_CELLS, until - k + 1); j++) {
        const t = shore.plus(dir.scaled(j));
        const tf = lookup(t);
        const th = lookup(t.offset(0, 1, 0));
        const floor = lookup(t.offset(0, -1, 0));
        if (!tf || !th || !floor || !solid(floor) || BURNING.has(tf.name) || BURNING.has(th.name) || UNBREAKABLE.has(tf.name) || UNBREAKABLE.has(th.name)) break;
        n = j;
        if (!solid(tf) && !solid(th)) break;
      }
      if (n === 0) return end(`${wall.name} at ${at(where)} on the straight way, no floor to tunnel on`);
      return { kind: "tunnel", from: shore, to: shore.plus(dir.scaled(n)), through: `${wall.name} at ${at(where)}` };
    }
    if (feet.name === "water" || head.name === "water") return end(`water at ${at(level)} (the swim's)`);
    const floor = floorOf(level)!;
    if (solid(floor) && lowBy(level)) return end(`the floor at ${at(level)} (${floor.name}) is lower than the lava's top beside it`);
    if (solid(floor)) return end(`${floor.name} under ${at(level)}`);
    // No floor within a step: a gap over lava is bridged; a drop to dry ground is not (down, not a bridge).
    if (!lavaBelow(lookup, level)) return end(`a drop of ${dropBelow(lookup, level)} to dry ground at ${at(level)}: down, not a bridge`);
    let length = 0;
    let far: Vec3 | null = null;
    for (let j = k; j <= until && length < maxCells; j++) {
      const g = shore.plus(dir.scaled(j - k + 1));
      const gf = lookup(g);
      const gh = lookup(g.offset(0, 1, 0));
      const gFloor = floorOf(g);
      if (!gf || !gh || !gFloor || !open(gf) || !open(gh)) break;
      if (solid(gFloor)) {
        if (!BAD_FLOOR.has(gFloor.name) && !lavaBelow(lookup, g.offset(0, -1, 0), 6)) far = g;
        break;
      }
      if (!lavaBelow(lookup, g)) break;
      length++;
    }
    if (length === 0) return end(`no room to bridge at ${at(level)}`);
    return { kind: "bridge", gap: { shore, dir, length, span: length, far: far ?? shore.plus(dir.scaled(length)) } };
  }
  return end(`the floor ends at the goal's line`);
}

/*
 * 20b (docs/phases/20b.md), z20b-s2 (main 58b554ce, server 2) at 102.2 to 106.5 min: the pearl hunt's walk back to its portal
 * (664 off, FOOD OUT) met the Nether's lava sea at a gravel spit (752, 33, 732), the far side more than 200 south along the line.
 * Each straight leg was a bridge of 32 that 12z let begin (the 32 and the 8 of the reserve carried: 138, then 106, 74, 42), so
 * leg by leg the walk went out over the sea with no far side the blocks could reach; a ghast's charge cut the fourth at its 28th
 * block, and the bot stood on its own bridge's end, one layer of netherrack over the lava, 125 out, with 14 blocks: no way on
 * ("a lava gap of 42, 14 blocks to bridge with, 50 wanted"), the firm ground 120 back along a one-wide bridge. The model's planks
 * then burned under it (flammableFloor.ts). A player crosses a lava sea only with the blocks to reach its far side.
 * So a leg's bridge that ends over the lava (the sea goes on past its 32) is begun only when the crossing's far end lies within the
 * blocks carried less the reserve (crossingEnd); else the leg says so and the walk is out of blocks there, on the shore. A
 * crossing that ends within the leg is 12z's as before. The knob crossingKnobs.whole off: the leg as 12z had it (the line).
 *
 * 25d (docs/phases/25d.md), z25f (snap-dfcd9f95) at 423.6 min, the walk back to the known fortress (goTo (-400, 65, -1800), 2769
 * blocks from the portal): on a netherrack cliff at (-244, 66, -1426) over a lava sea some 90 wide whose top is 34 below (y 31),
 * a few basalt pillars standing in it, the straight leg north began a bridge of 32 with 83 netherrack. Its crossing "ended" 53 on
 * at (-244, 66, -1479): no floor there and no lava under it before the first floor, the top of a basalt pillar in the lava 34
 * down, which crossingCell took for a far end (a dry drop). From that cell the straight way itself says "a drop of 34 to dry
 * ground: down, not a bridge", and down is a fall no one outlives: no far side at all. The walk went on 54 blocks out over the sea
 * at y 66, one block wide (32, then the plan with bridges 21 and 1), turned 19 east on the model's word, and there a ghast's
 * bursts (17 dodges by firm_ground on the one-layer floor) broke it: 41.7 down into the lava, the only ender pearl thrown out,
 * and 34 minutes on the pillar's foot in the sea before a staircase of planks got it back up. A dry drop is a far end only where
 * the walk can go down it: one a fall does not outlive (nav.ts deadlyColumn, cliffEdgeStepCost's rule: 20 or more) is none, the
 * crossing not known to end there (crossingEnd null: the leg says the lava goes on past it), and no land beside the crossing
 * either (sideLand). crossingKnobs.deadly off: such a drop ends the crossing as before (the line).
 */
export const crossingKnobs = { whole: true, side: true, deadly: true };

/**
 * 20b, the neighbours' drill (docs/phases/20b.md section 7): land beside the crossing ends it too. z11c-s2's walk (walkLegs11t
 * siteH) bridged 32 west from (-2213, 41, 2077), then 22 more, then turned 5 north to a wall of the island beside the line: the
 * straight crossing along z 2077 goes on over the lava past the goal's line, so the whole crossing alone refused that leg, the
 * walk went north instead and ended 84 short. Within CROSSING_SIDE either side of a cell past the leg's own bridge (land beside
 * the leg's own cells is the shore it starts from), land within reach of the blocks ends the crossing: the next leg's way with a
 * lava bridge turns to it. crossingKnobs.side off: the straight cells only.
 */
export const CROSSING_SIDE = 8;

type CrossingCell = "unknown" | "burning" | "end" | "crust" | "lava" | "deadly";

/**
 * 20b: one cell of a crossing at the body's height: its far end (a firm floor, a wall, a dry drop, water), an old crust, or lava.
 * 25d (crossingKnobs.deadly): a dry drop a fall does not outlive (deadlyColumn) is no far end ("deadly").
 */
function crossingCell(lookup: Lookup, c: Vec3): CrossingCell {
  const feet = lookup(c);
  const head = lookup(c.offset(0, 1, 0));
  const floor = lookup(c.offset(0, -1, 0));
  if (!feet || !head || !floor) return "unknown";
  if (BURNING.has(feet.name) || BURNING.has(head.name)) return "burning";
  if (feet.boundingBox === "block" || head.boundingBox === "block" || feet.name === "water" || head.name === "water") return "end";
  if (floor.boundingBox === "block") return !BAD_FLOOR.has(floor.name) && !lavaBelow(lookup, c.offset(0, -1, 0), 6) ? "end" : "crust";
  if (lavaBelow(lookup, c)) return "lava";
  return crossingKnobs.deadly && deadlyColumn(lookup, c.x, c.y - 1, c.z) ? "deadly" : "end";
}

/** 20b: the blocks a bridge from `c` sideways (either side of `dir`) places to land within CROSSING_SIDE; null with none. */
function sideLand(lookup: Lookup, c: Vec3, dir: Vec3): number | null {
  let best: number | null = null;
  for (const side of [new Vec3(-dir.z, 0, dir.x), new Vec3(dir.z, 0, -dir.x)]) {
    let lava = 0;
    for (let s = 1; s <= CROSSING_SIDE; s++) {
      const kind = crossingCell(lookup, c.plus(side.scaled(s)));
      if (kind === "end") {
        if (best === null || lava < best) best = lava;
        break;
      }
      if (kind === "unknown" || kind === "burning" || kind === "deadly") break;
      if (kind === "lava") lava++;
    }
  }
  return best;
}

/**
 * 20b: the crossing straight on from the shore `from` along `dir`: the blocks a bridge over it places (its cells with lava under
 * them; a floor met on the way, an old bridge's crust, takes none) up to its far end (a firm floor, a wall to tunnel, a dry drop,
 * or water). At the goal's line (`until` columns on) still over the lava the walk's next leg turns toward the goal: the crossing
 * goes on along `then` (the other way, its own `until`); at the goal's column it ends. With `sideFrom` (the leg's own bridge),
 * land beside a cell past it (sideLand) ends the crossing too, the side bridge's blocks counted. Null when the far end is not
 * within `blocks` blocks (or the way is not loaded, or lava stands at the body's height, or, 25d, a dry drop a fall does not
 * outlive comes first: no far end the walk goes on from). Pure.
 */
export function crossingEnd(lookup: Lookup, from: Vec3, dir: Vec3, until: number, blocks: number, then?: { dir: Vec3; until: number }, sideFrom?: number): { blocks: number; cells: number } | null {
  let placed = 0;
  let cells = 0;
  let start = from;
  for (const way of then ? [{ dir, until }, then] : [{ dir, until }]) {
    for (let j = 1; j <= way.until; j++) {
      const c = start.plus(way.dir.scaled(j));
      const kind = crossingCell(lookup, c);
      if (kind === "unknown" || kind === "burning" || kind === "deadly") return null;
      if (kind === "end") return { blocks: placed, cells };
      if (kind === "lava") {
        placed++;
        if (placed > blocks) return null;
      }
      cells++;
      if (sideFrom !== undefined && crossingKnobs.side && cells > sideFrom) {
        const side = sideLand(lookup, c, way.dir);
        if (side !== null && placed + side <= blocks) return { blocks: placed + side, cells: cells + side };
      }
    }
    start = start.plus(way.dir.scaled(way.until));
  }
  return { blocks: placed, cells };
}

/** 25d2: the crossing straight on past a partial plan's run is looked at this many cells past its blocks (a crust takes none). */
export const FAR_SIDE_LOOK = 64;

/**
 * 25d2 (docs/phases/25d2.md; 25d's open point 1): the far side straight on from the shore `from` along `dir`, with no goal's line
 * (a partial plan's last run, lavaBridge.ts firstBridge: the plan out of time, its best node out over the lava): crossingEnd's
 * cells one by one (lava takes a block, a crust none) to the first far end (a firm floor, a wall, water, a dry drop the walk goes
 * down), land beside a cell past `sideFrom` (the run's own cells: sideLand) counted as crossingEnd counts it. Null when none comes
 * within `blocks` (the blocks carried less the reserve), the way is not loaded, lava stands at the body's height, or a dry drop a
 * fall does not outlive comes first (25d's "deadly"): no far side known. Pure.
 */
export function farSideAhead(lookup: Lookup, from: Vec3, dir: Vec3, blocks: number, sideFrom: number): { blocks: number; cells: number } | null {
  let placed = 0;
  for (let j = 1; j <= Math.max(0, blocks) + FAR_SIDE_LOOK; j++) {
    const c = from.plus(dir.scaled(j));
    const kind = crossingCell(lookup, c);
    if (kind === "unknown" || kind === "burning" || kind === "deadly") return null;
    if (kind === "end") return { blocks: placed, cells: j - 1 };
    if (kind === "lava") {
      placed++;
      if (placed > blocks) return null;
    }
    if (crossingKnobs.side && j > sideFrom) {
      const side = sideLand(lookup, c, dir);
      if (side !== null && placed + side <= blocks) return { blocks: placed + side, cells: j + side };
    }
  }
  return null;
}

/** 20b's words for a bridge whose far side is not within the blocks `carried` less the reserve (builtLegOnce's; 25d2: the partial run's too). */
export function farSideWords(carried: number): string {
  return `the lava goes on past it, its far side not within the ${Math.max(0, carried - LAVA_BRIDGE_RESERVE)} blocks carried (${LAVA_BRIDGE_RESERVE} kept in reserve): a bridge begun would end out over the lava with the blocks out; ${blocksOutWords()}`;
}

// ---- the walk in legs -------------------------------------------------------------------------------------------------

/** Per bot: the walks in legs under way, each with whether legs fit it now (legsFit), the innermost last. */
const legWalks = new WeakMap<Bot, Array<() => boolean>>();

/**
 * 11t: a walk in legs is under way and legs fit it now: runGoal plans no second time with the plugin's place cost under it
 * (the legs do it). A walk the legs do not fit (a reflex's, a fight's, the blaze cage's, across water) gets no leg, so its
 * second plan stays runGoal's, as before the round (in the Nether: the cage's way into its room, a fight's walk).
 */
export function legsUnderWay(bot: Bot): boolean {
  const walks = legWalks.get(bot);
  return !!walks && walks.length > 0 && walks[walks.length - 1]();
}

/** The blocks carried that the walks build with (the lava bridge's and the plain blocks). */
export function buildBlocksCarried(bot: Bot): number {
  const names = new Set<string>([...BRIDGE_BLOCKS, ...walkScaffolding(), "dirt", "cobblestone", "end_stone"]);
  return bot.inventory.items().filter((i) => names.has(i.name)).reduce((n, i) => n + i.count, 0);
}

async function withThink<T>(bot: Bot, ms: number, work: () => Promise<T>): Promise<T> {
  const was = bot.pathfinder.thinkTimeout;
  bot.pathfinder.thinkTimeout = Math.min(was, ms);
  try {
    return await work();
  } finally {
    bot.pathfinder.thinkTimeout = was;
  }
}

/** Whether a walk's failure is one the legs are for: no way found or the plan out of time (runGoal's `plan`). */
export function legsFor(error: unknown): error is ActionError {
  if (!(error instanceof ActionError) || error.code !== "unreachable") return false;
  const plan = (error.data as { plan?: unknown; legs?: unknown } | undefined) ?? {};
  return (plan.plan === "timeout" || plan.plan === "noPath" || plan.plan === "noMove") && !plan.legs;
}

export interface LegOptions {
  /** The walk may bridge over lava (goTo's `bridges`). */
  bridges: boolean;
  /** Whether legs fit the walk now (not across water: the swim's). */
  wanted?: () => boolean;
}

/** The walk's state of its legs: what each did, the blocks carried at their start. */
interface Legs {
  notes: string[];
  startBlocks: number;
}

const fmt = (p: Vec3Like): string => `(${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})`;

/** How far the bot is from the aim (its height counted when it has one). */
function toAim(bot: Bot, aim: Aim): number {
  const p = bot.entity.position;
  return Math.hypot(aim.x - p.x, aim.y === null ? 0 : aim.y - p.y, aim.z - p.z);
}

/** The walk's error after its legs: unreachable with why, or (`code` "timeout") its time out with the goal still off. */
function legError(first: ActionError, legs: Legs, why: string, code: "unreachable" | "timeout" = "unreachable"): ActionError {
  const said = legs.notes.length ? `; in legs: ${legs.notes.join("; ")}` : "";
  return new ActionError(code, `${first.message}${said}; ${why}`, { ...(first.data as object), legs: true, legsGone: legs.notes.length, why });
}

/**
 * 11t: `run` to the walk's goal, and when its plan runs out of time or finds no way (legsFor), the walk in legs (the file's
 * head): a leg toward `aim`, the whole way planned again from there (LEG_REPLAN_MS), up to MAX_LEGS and the walk's time.
 * Each leg's line is said as the bot's "walk_leg" event. Errors other than legsFor's are the walk's as before.
 */
export async function walkInLegs(ctx: ActionContext, goal: goals.Goal, aim: Aim, timeoutMs: number, what: string, run: RunGoal, options: LegOptions): Promise<number> {
  const { bot } = ctx;
  const started = Date.now();
  const left = (): number => Math.max(5000, timeoutMs - (Date.now() - started));
  const walks = legWalks.get(bot) ?? [];
  legWalks.set(bot, walks);
  const fits = (): boolean => legsFit(ctx, options);
  walks.push(fits);
  try {
    let error: ActionError;
    try {
      return await run(ctx, goal, left(), what);
    } catch (e) {
      if (!legsFor(e) || !legsFit(ctx, options)) throw e;
      error = e;
    }
    const game = bot.game as unknown as { dimension?: string; minY?: number; height?: number } | undefined;
    const forbidden = goalForbidden(aim, String(game?.dimension ?? ""), game?.minY, game?.height);
    const legs: Legs = { notes: [], startBlocks: buildBlocksCarried(bot) };
    if (forbidden) throw legError(error, legs, forbidden);
    let noGain = 0;
    // 20b2: a leg that gathered netherrack (netherrackGather.ts) is the walk's work, not a way on: the next leg gathers none.
    let gatheredLast = false;
    for (let n = 1; ; n++) {
      throwIfAborted(ctx);
      if (n > MAX_LEGS) throw legError(error, legs, `${MAX_LEGS} legs gone, the goal ${Math.round(toAim(bot, aim))} off`);
      if (timeoutMs - (Date.now() - started) < LEG_TIME_MIN) throw legError(error, legs, `the walk's time is out, the goal ${Math.round(toAim(bot, aim))} off: the walk again goes on from here`, "timeout");
      const placed = Math.max(0, legs.startBlocks - buildBlocksCarried(bot));
      if (placed >= WALK_BLOCKS) throw legError(error, legs, `the walk placed ${placed} blocks, its limit (${WALK_BLOCKS})`);
      const before = toAim(bot, aim);
      const from = bot.entity.position.clone();
      let how: string;
      let gathered = false;
      try {
        const onGather = (got: number): void => {
          legs.startBlocks += got;
          gathered = true;
        };
        how = await oneLeg(ctx, goal, aim, run, { bridges: options.bridges, cap: Math.min(LEG_BLOCKS, WALK_BLOCKS - placed), what, left, mayGather: !gatheredLast, onGather });
      } catch (e) {
        if (!(e instanceof ActionError) || e.code === "aborted" || ctx.signal.aborted) throw e;
        throw legError(error, legs, e.message);
      }
      const gain = before - toAim(bot, aim);
      const line = `leg ${n}: ${how}; from ${fmt(from)} to ${fmt(bot.entity.position)}, ${Math.round(toAim(bot, aim))} to go`;
      legs.notes.push(line);
      bot.emit("walk_leg" as never, `${what}: ${line}` as never);
      if (goal.isEnd(bot.entity.position.floored() as never)) return 0;
      gatheredLast = gathered;
      if (gathered) {
        // 20b2: the gather's leg counts neither way (gathers do not follow each other, so the walk still ends).
      } else if (gain < LEG_MIN_GAIN) {
        noGain += 1;
        if (noGain >= 2) throw legError(error, legs, `two legs in a row got no nearer`);
      } else noGain = 0;
      try {
        return await withThink(bot, LEG_REPLAN_MS, () => run(ctx, goal, left(), what));
      } catch (e) {
        if (!legsFor(e) || !legsFit(ctx, options)) throw e;
        error = e;
      }
    }
  } finally {
    const i = walks.lastIndexOf(fits);
    if (i >= 0) walks.splice(i, 1);
  }
}

/**
 * Legs fit now: no reflex steers the bot (a flight's walk is its own), no fight, not in the blaze cage's work (its walks are
 * its own), not in the End (the void and the dragon: its walks as before), the walk not across water, the bot here.
 */
function legsFit(ctx: ActionContext, options: LegOptions): boolean {
  const { bot } = ctx;
  if (!bot.entity || ctx.signal.aborted || reactingOf(bot) !== null || ctx.activity?.fighting) return false;
  if (dimensionName(String(bot.game?.dimension ?? "")) === "the_end" || cagePhase(bot)) return false;
  return options.wanted ? options.wanted() : true;
}

/**
 * A walk of a leg with no more than `cap` blocks placed: the pathfinder's walk stopped at the cap (the error then says so).
 * Only the pathfinder's goal is taken (no key let go: a lava bridge's routine under way holds sneak at its edge; its bridges
 * are no longer than the cap anyway).
 */
async function capped<T>(ctx: ActionContext, cap: number, work: () => Promise<T>): Promise<T> {
  const { bot } = ctx;
  const start = buildBlocksCarried(bot);
  let over = false;
  const watch = setInterval(() => {
    if (!over && bot.pathfinder.goal && start - buildBlocksCarried(bot) > cap) {
      over = true;
      bot.pathfinder.setGoal(null);
    }
  }, 250);
  try {
    return await work();
  } catch (error) {
    if (over && !ctx.signal.aborted) throw new ActionError("failed", `the leg placed ${start - buildBlocksCarried(bot)} blocks, its limit (${cap})`);
    throw error;
  } finally {
    clearInterval(watch);
  }
}

interface LegCall {
  bridges: boolean;
  cap: number;
  what: string;
  left: () => number;
  /** 20b2 (netherrackGather.ts): this leg may gather netherrack (not right after a leg that did). */
  mayGather?: boolean;
  /** 20b2: a gather done; the netherrack it brought, counted back into the walk's own (its WALK_BLOCKS are blocks placed). */
  onGather?: (n: number) => void;
}

/** A walk error the leg goes on past (to its next way); others are thrown. */
function legWalkFailed(error: unknown): error is ActionError {
  return error instanceof ActionError && ["unreachable", "stuck", "failed", "timeout"].includes(error.code);
}

/** One leg (the file's head, 1 to 3): what it did; ActionError with why when none of its ways moved the bot. */
async function oneLeg(ctx: ActionContext, goal: goals.Goal, aim: Aim, run: RunGoal, call: LegCall): Promise<string> {
  const { bot } = ctx;
  const lookup: Lookup = (p) => bot.blockAt(p);
  const dimension = String(bot.game?.dimension ?? "");
  const here = bot.entity.position;
  const near = Math.hypot(aim.x - here.x, aim.z - here.z) <= LEG_WITHIN;
  const target = near ? null : legTarget(lookup, here, aim, dimension);
  const ms = (): number => Math.min(call.left(), LEG_WALK_MS);
  const tried: string[] = [];
  // 1. Planned on land, with the walk's own costs, to the ground on the line (a near goal: the walk's own plan was this).
  let landError: ActionError | undefined;
  if (target) {
    try {
      await withThink(bot, LEG_PLAN_MS, () => capped(ctx, call.cap, () => run(ctx, new goals.GoalNear(target.x, target.y, target.z, LEG_RANGE), ms(), `${call.what}: the leg to ${fmt(target)}`)));
      return `walked to the ground at ${fmt(target)}`;
    } catch (error) {
      if (!legWalkFailed(error) || ctx.signal.aborted) throw error;
      landError = error;
      tried.push(`to ${fmt(target)} on land: ${error.message.slice(0, 100)}`);
    }
  } else if (!near) tried.push("no ground on the line 16 to 32 on");
  // 2. Planned with lava bridges, to the same ground (or the near goal), in the calm only.
  const legGoal = target ? new goals.GoalNear(target.x, target.y, target.z, LEG_RANGE) : near ? goal : null;
  const calm = walkModeOf(bot) === "calm";
  if (legGoal && call.bridges && calm) {
    const unreachable = landError ?? new ActionError("unreachable", `${call.what}: no way on land`);
    const before = bot.entity.position.clone();
    try {
      await withThink(bot, LEG_PLAN_MS, () => capped(ctx, call.cap, () => walkWithBridges(ctx, legGoal, ms(), `${call.what}: the leg`, run, unreachable, { planMs: LEG_BRIDGED_MS, maxBlocks: call.cap })));
      return target ? `to the ground at ${fmt(target)} with lava bridges` : "to the goal with lava bridges";
    } catch (error) {
      if (!legWalkFailed(error) || ctx.signal.aborted) throw error;
      // A bridge built before the plan gave out is the leg's way all the same.
      if (bot.entity.position.distanceTo(before) >= LEG_MIN_GAIN) return `part of the way with lava bridges (${error.message.slice(0, 80)})`;
      tried.push(`with lava bridges: ${error.message.slice(0, 100)}`);
    }
  }
  // 3. The straight built leg toward the ground (or the goal).
  try {
    return await builtLeg(ctx, target ?? aim, run, call, calm);
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted" || ctx.signal.aborted) throw error;
    tried.push(error.message);
    throw new ActionError("unreachable", tried.join("; "));
  }
}

/**
 * 20b2 (netherrackGather.ts): the blocks of one kind a leg's bridge over `gap` wants: the lava bridge's verdict's (the bridge and
 * its reserve, LAVA_BRIDGE_MIN_BLOCKS at least) and, where the bridge ends over the lava (`overLava`, 20b's crossing), its crossing
 * to the far side and the reserve; null when that far side is not within GATHER_MAX more than the `carried` (no gather makes the
 * leg go). Pure.
 */
export function legWant(lookup: Lookup, gap: LavaGap, dir: Vec3, until: number, then: { dir: Vec3; until: number }, carried: number, overLava: boolean): number | null {
  const bridge = Math.max(LAVA_BRIDGE_MIN_BLOCKS, gap.length + LAVA_BRIDGE_RESERVE);
  if (!overLava) return bridge;
  const crossing = crossingEnd(lookup, gap.shore, dir, until, Math.max(0, carried - LAVA_BRIDGE_RESERVE) + GATHER_MAX, then, gap.length);
  return crossing ? Math.max(bridge, crossing.blocks + LAVA_BRIDGE_RESERVE) : null;
}

/**
 * The straight built leg (the file's head, 3): along x or z toward `toward` (the longer way first, then the other), the floor
 * walked to the shore and the gap over lava bridged by the lava bridge's own routine, its verdict asked; never over a dry
 * drop. ActionError with each way's why when neither goes.
 */
async function builtLeg(ctx: ActionContext, toward: Vec3Like | Aim, run: RunGoal, call: LegCall, calm: boolean): Promise<string> {
  try {
    return await builtLegOnce(ctx, toward, run, call, calm);
  } catch (error) {
    if (!(error instanceof ActionError) || error.code !== "unreachable" || ctx.signal.aborted) throw error;
    // On a floor at or under the lava's level (soul sand by the lava sea; lava at the body's height): a block's step up
    // first, as a player does, and the straight way again from its top (fix8x siteG+64 2: the plan with bridges walked the
    // bot down onto soul sand at the lava sea's level, and no straight way was left from there).
    if (!/lower than the lava's top beside it|lava at the body's height/.test(error.message) || !ctx.bot.entity.onGround || !call.bridges || !calm) throw error;
    const up = await stepUpOrWhy(ctx);
    if (up !== null) throw new ActionError("unreachable", `${error.message}; and no step up off that floor: ${up}`);
    return `a step up off the floor by the lava, then ${await builtLegOnce(ctx, toward, run, call, calm)}`;
  }
}

async function builtLegOnce(ctx: ActionContext, toward: Vec3Like | Aim, run: RunGoal, call: LegCall, calm: boolean): Promise<string> {
  const { bot } = ctx;
  const lookup: Lookup = (p) => bot.blockAt(p);
  const feet = bot.entity.position.floored();
  const dx = toward.x - (feet.x + 0.5);
  const dz = toward.z - (feet.z + 0.5);
  const ways: Array<{ dir: Vec3; until: number }> = [];
  const xWay = { dir: new Vec3(Math.sign(dx), 0, 0), until: Math.round(Math.abs(dx)), d: Math.abs(dx) };
  const zWay = { dir: new Vec3(0, 0, Math.sign(dz)), until: Math.round(Math.abs(dz)), d: Math.abs(dz) };
  // A way the goal is less than STRAIGHT_MIN off along is no leg (half a block south is no way on).
  for (const w of Math.abs(dx) >= Math.abs(dz) ? [xWay, zWay] : [zWay, xWay]) if (w.d >= STRAIGHT_MIN) ways.push(w);
  const why: string[] = [];
  for (const w of ways) {
    const name = w.dir.x > 0 ? "east" : w.dir.x < 0 ? "west" : w.dir.z > 0 ? "south" : "north";
    // 12z: the gap is looked at as far as the leg's bridge goes, not cut at the blocks carried, and a bridge the blocks do
    // not carry that far (its reserve kept: the lava bridge's verdict, the bridge and 8) is not begun: before, it was built
    // as long as they allowed and ended over the lava with the reserve's 8 and no way on (z11x-s2: 27 of a lava sea 62
    // wide with 35 carried; z11u-s1 twice, z11o-s7 one short of its far shore); a player gets the blocks on land first.
    const carried = bridgeBlocks(bot).count;
    const way = straightWay(lookup, feet, w.dir, w.until, Math.min(LEG_BRIDGE_MAX, call.cap));
    if (way.kind === "refused") {
      why.push(`${name}: ${way.why}`);
      continue;
    }
    if (way.kind === "tunnel") {
      try {
        if (!feet.equals(way.from)) await run(ctx, new goals.GoalBlock(way.from.x, way.from.y, way.from.z), Math.min(call.left(), LEG_WALK_MS), `${call.what}: straight on ${name}`);
        await run(ctx, new goals.GoalBlock(way.to.x, way.to.y, way.to.z), Math.min(call.left(), LEG_WALK_MS), `${call.what}: a tunnel ${name}`);
        return `a tunnel ${name} through ${way.through} to ${fmt(way.to)}`;
      } catch (error) {
        if (!legWalkFailed(error) || ctx.signal.aborted) throw error;
        why.push(`${name}: the tunnel through ${way.through}: ${error.message.slice(0, 100)}`);
        continue;
      }
    }
    if (way.kind === "walk") {
      try {
        await run(ctx, new goals.GoalBlock(way.to.x, way.to.y, way.to.z), Math.min(call.left(), LEG_WALK_MS), `${call.what}: straight on ${name}`);
        return `straight on ${name} to ${fmt(way.to)} (then ${way.why})`;
      } catch (error) {
        if (!legWalkFailed(error) || ctx.signal.aborted) throw error;
        why.push(`${name}: ${error.message.slice(0, 100)}`);
        continue;
      }
    }
    const gap = way.gap;
    const bridge = `a lava bridge of ${gap.length} ${name} from ${fmt(gap.shore)}`;
    if (!call.bridges) {
      why.push(`${name}: ${bridge} wanted, and this walk builds none (bridges: false)`);
      continue;
    }
    if (!calm) {
      why.push(`${name}: ${bridge} wanted, not now: in danger the walks keep off lava`);
      continue;
    }
    // 20b2 (netherrackGather.ts, the owner's word): in the Nether short of blocks for the bridge or its crossing, the netherrack
    // gathered near first, and that is the leg: the walk weighs its way again from where the gather left the bot (its plan,
    // the plan with lava bridges, the straight legs). One gather a leg, none right after a leg that gathered.
    const overLava = crossingKnobs.whole && lookup(gap.far.offset(0, -1, 0))?.boundingBox !== "block";
    const rest = Math.max(0, w.until - (Math.abs(gap.shore.x - feet.x) + Math.abs(gap.shore.z - feet.z)));
    const other = w === xWay ? zWay : xWay;
    let gatheredWhy = "";
    if (call.mayGather) {
      const want = legWant(lookup, gap, w.dir, rest, other, carried, overLava);
      const items = bot.inventory.items();
      const count = netherrackToGather({ dimension: String(bot.game?.dimension ?? ""), pickaxe: pickaxeCarried(bot), want, carried, netherrack: netherrackIn(items) });
      const verdict = count > 0 ? lavaBridgeVerdict(bot, gap.length) : null;
      if (verdict && (verdict.ok || /blocks to bridge with/.test(verdict.why))) {
        call.mayGather = false;
        const g = await gatherHooks.gather(ctx, count, Math.min(GATHER_MS, call.left()));
        call.onGather?.(g.got);
        const said = `${g.got} netherrack gathered within ${GATHER_WITHIN} for ${bridge} (${want} blocks wanted, ${carried} carried${g.why ? `; ${gatherWhyWords(g.why)}` : ""})`;
        if (g.got > 0) return said;
        gatheredWhy = `; ${said}`;
      }
    }
    if (carried - LAVA_BRIDGE_RESERVE < gap.length) {
      const farther = lookup(gap.far.offset(0, -1, 0))?.boundingBox === "block" ? "" : ` (its far shore beyond ${gap.length})`;
      why.push(`${name}: ${bridge}${farther} wanted, and the blocks to bridge with are out (${carried} carried, ${LAVA_BRIDGE_RESERVE} kept in reserve): ${blocksOutWords()}${gatheredWhy}`);
      continue;
    }
    // 20b (crossingEnd): a bridge that ends over the lava is begun only with the blocks to reach the crossing's far end.
    if (overLava && !crossingEnd(lookup, gap.shore, w.dir, rest, carried - LAVA_BRIDGE_RESERVE, other, gap.length)) {
      why.push(`${name}: ${bridge} wanted, and ${farSideWords(carried)}${gatheredWhy}`);
      continue;
    }
    const verdict = lavaBridgeVerdict(bot, gap.length);
    if (!verdict.ok) {
      why.push(`${name}: ${bridge} wanted, not now: ${verdict.why}${/blocks to bridge with/.test(verdict.why) ? `: ${blocksOutWords()}${gatheredWhy}` : ""}`);
      continue;
    }
    if (!feet.equals(gap.shore)) {
      try {
        await run(ctx, new goals.GoalBlock(gap.shore.x, gap.shore.y, gap.shore.z), Math.min(call.left(), LEG_WALK_MS), `${call.what}: to the lava's shore`);
      } catch (error) {
        if (!legWalkFailed(error) || ctx.signal.aborted) throw error;
        why.push(`${name}: the shore at ${fmt(gap.shore)} not reached (${error.message.slice(0, 80)})`);
        continue;
      }
    }
    // On the shore's floor itself (not a step lower: a walk's goal counts the cell over the feet as there, z11c's soul sand).
    const p = bot.entity.position;
    if (!p.floored().equals(gap.shore) || Math.abs(p.y - gap.shore.y) > 0.05) {
      why.push(`${name}: ${bridge} wanted, and the walk to its shore ended at (${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)}), not on it`);
      continue;
    }
    const placed = await bridgeAcross(ctx, gap);
    return `${bridge}, built (${placed} placed)`;
  }
  throw new ActionError("unreachable", `no straight leg: ${why.join("; ") || "nothing to go along"}`);
}

/** For the tests: the leg's ground and the straight way read off a lookup with no bot. */
export const forTests = { straightWay, legTarget, groundIn };
