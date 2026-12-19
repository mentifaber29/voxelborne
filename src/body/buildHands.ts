import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { matchesName } from "../core/conditions";
import { countInventory, type Vec3Like } from "../core/worldState";
import type { BlockData } from "../build/blockData";
import { compareForBuild, exactState, formatBlockState, isAir, isLiquid, isReplaceable, type BlockState } from "../build/blockState";
import type { WorldLookup } from "../build/diff";
import type { BuildHands, PlaceOptions } from "../build/execute";
import { DIRS, OPPOSITE, cellKey, horizontalOf, nearestOf, rotationOf, yawOf, type Face } from "../build/faces";
import { placementOf } from "../build/materials";
import { moreClicks, plainWays, setsByCommand, waysToPlace, type LookNeed, type PlacingWay } from "../build/placing";
import type { StateSetter } from "../build/stateSetter";
import { itemEntityIds, mine, pickUpNewDrops } from "./blocks";
import { eyesInWater, holdsWater } from "./breathing";
import { MAX_DROP, MIN_DROP, canDrop, findDrops, takeDrop } from "./drops";
import { sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked, inventoryCount } from "./items";
import { FORBIDDEN, defaultNavTimeout, goWithinReach, runGoal, stopNavigation } from "./nav";
import { PILLAR_BLOCKS, PILLAR_FOOT_TOP, pillar, pillarKnobs, preferPillarBlock, standingCell } from "./pillar";
import { isOpenTrapdoor, opensByHand } from "./doorWalk";
import { boxInWater, eyesWet, goUnderWater, outOfWater } from "./swim";
import { airSeconds, readyToWorkUnderWater, secondsToAir } from "./underwater";
import { useOn } from "./use";
import { blockSight, eyesOf } from "./vanilla";
import { TABLE_KEPT_WORDS, tableWoodSpare } from "./tableKit";
import { bodyWebRefusal } from "./cobweb";

/**
 * The body's hands for a build (round w2): placing a block so that it comes out in the state the
 * schematic wants, as a player does it. A stair faces the way the player looks, a log lies along
 * the face clicked, a torch on a wall faces out of it (src/build/placing.ts says which click gives
 * what). So for each way to place a block this finds a spot to stand on from which the point to
 * click is within reach and in sight and the look gives the state; walks there (or builds a column
 * of helper blocks to stand on where nothing is in reach, and takes it down again before it walks
 * on); looks at the point, clicks it, and reads back what came out: when it is wrong, it digs the
 * block and tries the next way. Every check is the vanilla one: the reach of 4.5 from the eyes, a
 * click only on a face the eyes see (src/body/vanilla.ts), never a block into the bot's own cells.
 *
 * Kept out of src/body/blocks.ts and api.ts on purpose: it is used by the build (src/build/
 * execute.ts), not by programs, so the model's reference and the prompt are unchanged.
 */

const EYE_HEIGHT = 1.62;
/** A little inside 4.5: the bot never stands exactly at the middle of its cell. */
const REACH = 4.35;
/**
 * No height a column of helpers stops at: as high as the block to place wants it, up to the world's
 * build limit, in pillars of at most 30 (the body's pillar). Only running out of helper blocks
 * ends one, and says so.
 */
const BUILD_LIMIT = 320;
/** The world's floor: no column's ground is looked for below it. */
const MIN_Y = -64;
const PILLAR_STEP = 30;
/**
 * What a block of column costs a spot (a second up and a second down again), and what starting a
 * new column costs on top: more than a walk round to a side click from the ground (w2, the tower
 * test: at 3 a block the bot built a column of one for nearly every block of the third layer).
 */
const CLIMB_COST = 6;
const NEW_COLUMN_COST = 8;
/**
 * What a block down from where the bot stands costs a spot while it is up on the build: once up,
 * it works from up there (walking the wall it raises, the floors it laid) and goes down only for
 * what it cannot reach from above, and at the end (the owner: not from the ground for every block).
 */
const DESCENT_COST = 4;
/**
 * What a column back up onto the build is worth for each of the next blocks it brings within reach
 * that from the ground would want a column of their own (w2, the wall test: fallen off the wall
 * once, the bot built 40 columns of one block, at about 20 a block, rather than one of five back
 * onto the wall, from which each block costs about 2). How many next blocks are looked at.
 */
const RIDE_CREDIT = 12;
const RIDE_LOOKAHEAD = 12;
/** A block this far above the feet on the ground wants a column (w2, the wall test: from the fifth layer on). */
const RIDE_HEIGHT = 4;
const TRIES = 4;
/** What a spot costs on top that walls the bot in once its block stands: more than any column, taken only when nothing else is left. */
const WALLED_IN_COST = 100_000;
/**
 * Spots in water (w5c, run 5 of the settlement: no spot in water was ever offered, so seagrass on a
 * lake's bed and the fill at its waterline had "no spot to stand on"). Wading, the feet in water and
 * the eyes in air, costs a little; under water, the eyes in it, costs as a column of two does: the
 * dive and the air for it. Dry spots first where they serve.
 */
const WADE_COST = 3;
const UNDER_WATER_COST = 12;
/** The seconds a click or a short dig takes with the eyes in water, beyond the way up: the air checked before it. */
const UNDER_WATER_WORK_S = 3;
/**
 * Blocks dug only for the way (the pathfinder through a hill, a tunnel, a wall dug free) put back
 * at the end with what the dig gave (w5c, the owner: "the tunnel he digs then has to be filled
 * in again too"): the block itself when carried, else the drop a player gets for it.
 */
const DUG_AS: Record<string, string> = {
  stone: "cobblestone",
  deepslate: "cobbled_deepslate",
  grass_block: "dirt",
  podzol: "dirt",
  mycelium: "dirt",
  dirt_path: "dirt",
  farmland: "dirt",
  rooted_dirt: "dirt"
};
/** Ground a helper block (dirt, cobblestone) may stand in for once neither the block nor its drop is carried. */
const GROUND_LIKE = /^(stone|deepslate|tuff|andesite|diorite|granite|calcite|dirt|coarse_dirt|rooted_dirt|grass_block|podzol|mycelium|dirt_path|farmland|sand|red_sand|gravel|clay|sandstone|red_sandstone|netherrack|end_stone|terracotta|[a-z_]+_terracotta|mud|packed_mud)$/;
/**
 * Under attack (w2d, finding 7): after a hit the hands wait this long without another before they
 * act again. The build stops when an attacker hits the bot again after the reflexes have let go of
 * the bot twice since its first hit (within the memory below: two chances to end it), when the bot
 * is hit this often with no reflex answering, at the reflexes' own level of health for running
 * (FLEE_AT_HEALTH in reflexes.ts), or when an attack has gone on this long.
 */
const QUIET_AFTER_HIT_MS = 5000;
/** Free inventory slots below which the hands put away what the build does not need (BuildHandsOptions.stash). */
const STASH_BELOW_FREE = 3;
const ATTACKER_MEMORY_MS = 60_000;
const REFLEX_CHANCES = 2;
const STOP_AFTER_HITS = 2;
const STOP_AT_HEALTH = 8;
const STOP_AFTER_MS = 30_000;
/** How far the look may be off the point clicked, in degrees (rounding of the look sent to the server). */
const MAX_LOOK_ANGLE = 2;
/** prismarine's face numbers, as raycast reports them. */
const FACE_NUMBER: Record<Face, number> = { down: 0, up: 1, north: 2, south: 3, west: 4, east: 5 };
/** Blocks that open on a click, so a block is only placed against them while sneaking (src/body/blocks.ts's list). */
const OPENS_ON_CLICK = [
  "crafting_table", "furnace", "blast_furnace", "smoker", "chest", "trapped_chest", "ender_chest", "barrel", "*shulker_box",
  "hopper", "dropper", "dispenser", "crafter", "brewing_stand", "enchanting_table", "anvil", "*_anvil", "grindstone",
  "stonecutter", "loom", "cartography_table", "smithing_table", "beacon", "lever", "*_button", "*_door", "*_trapdoor",
  "*_fence_gate", "*_bed", "note_block", "repeater", "comparator", "bell", "lectern"
];

/**
 * Helper blocks, best first: dug by hand and dropping themselves, so what a column or a support
 * took comes back; the pillar's own list after them.
 */
const HELPERS = ["dirt", "coarse_dirt", "rooted_dirt", "netherrack", ...PILLAR_BLOCKS];

const v3 = (p: Vec3Like): Vec3 => new Vec3(p.x, p.y, p.z);

/**
 * The carried item that digs this block fastest and still makes it drop: the kit's shovel for dirt,
 * its pickaxe for stone. Gathering spares iron and diamond tools where a bare hand makes a block
 * drop (src/body/tools.ts); a build does not: the kit's tools are there to be used (the owner,
 * 2026-11-18: the shovel and the pickaxe are standard kit, so that digging goes faster).
 */
export function fastestTool(bot: Bot, block: Block): string | null {
  const effects = bot.entity.effects;
  const time = (type: number | null): number => block.digTime(type, false, false, false, [], effects);
  const items = bot.inventory.items();
  const harvests = block.harvestTools ? items.filter((i) => block.canHarvest(i.type)) : items;
  let best: { name: string | null; t: number } = { name: null, t: block.harvestTools ? Number.POSITIVE_INFINITY : time(null) };
  for (const item of harvests) {
    const t = time(item.type);
    if (t < best.t) best = { name: item.name, t };
  }
  return best.name;
}

/** mine, with the fastest tool in the hand first: mine keeps what is held when its own choice is the bare hand. */
async function mineFast(ctx: ActionContext, cell: Vec3, options: Parameters<typeof mine>[2]): ReturnType<typeof mine> {
  const block = ctx.bot.blockAt(cell);
  const tool = block ? fastestTool(ctx.bot, block) : null;
  if (tool && ctx.bot.heldItem?.name !== tool) await equipUnlocked(ctx, tool);
  return mine(ctx, cell, options);
}

/** Soil: standing on it is standing on the ground, also inside a structure's box (a hill it stands on). */
const NATURAL_GROUND = ["dirt", "grass_block", "mycelium", "podzol", "coarse_dirt", "rooted_dirt", "dirt_path", "farmland"];

/** A block as a build compares it: its name and its state as text. */
export function stateOf(block: Block | null | undefined): BlockState | null {
  if (!block) return null;
  const props = (block.getProperties?.() ?? {}) as Record<string, unknown>;
  return { name: block.name, properties: Object.fromEntries(Object.entries(props).map(([k, v]) => [k, String(v)])) };
}

export function worldOf(bot: Bot): WorldLookup {
  return (p) => stateOf(bot.blockAt(v3(p)));
}

export const buildHandsKnobs = {
  /** Off: a flood for a standing spot fetches a cell every time it asks for it (the line before w12). */
  floodMemo: true,
  /** Off: ground the hands put back counts as the build's own block and no walk digs it again (the line before w19). */
  putBackIsGround: true,
  /** Off: no spot to work from on a bottom slab (the line before w20). */
  lowStands: true,
  /** Off: a cell of the build shut in on every side stays open (the line before w20). */
  openEnclosed: true,
  /** Off: a closed door is a wall to the hands' reckoning of where a walk leads (the line before w22). */
  doorsAreWays: true,
  /** Off: from water with no walk and no swim to a spot on land the spot is given up where the bot is (the line before shaft1). */
  outOfWater: true
};

/**
 * w22 (the village's town hall, 2026-11-30): a door or gate a hand opens is a way to the hands as it is to the walk
 * (doorWalk.ts, w16). The hall's door stood, and its last blocks were inside: to the hands' own reckoning of where a
 * walk leads a closed door was a wall, every spot in the hall "no spot to stand on" for a bot outside, and a bot
 * inside counted as walled in and dug its way out through the build.
 */
/**
 * w24: ground a bot stands on: any solid block but a trapdoor that stands open (a plate upright at the side of its
 * cell, its shape as high as the cell). The hands took the cell over one for a spot to work from, and the walk
 * jumped at it for 27 s (doorWalk.ts).
 */
const holdsUp = (b: Block | null): boolean => solidBlock(b) && !isOpenTrapdoor(b);
const wayBlock = (b: Block | null): boolean => passableBlock(b) || (buildHandsKnobs.doorsAreWays && !!b && opensByHand(b.name));

/**
 * w20 (the village's town hall, 2026-11-30): a bottom slab is ground to work from. The hall's platform is of slabs,
 * and the stair on its lectern is set looking north, from behind it: from the platform, where no spot was taken
 * ("ground of full height only", w2: the eyes are not where the look was reckoned from, and the pathfinder's goal
 * is a cell the bot does not stand in). So both are reckoned as they are: the eyes half a block lower, and the
 * walk's goal met in the slab's own cell too. To the walk the bot on a slab is in the cell over it (the plugin's
 * own count), and so it is to the hands (feetNow).
 */
const LOW_STAND = 0.5;
const isLowStand = (b: Pick<Block, "name" | "boundingBox" | "shapes"> | null): boolean =>
  buildHandsKnobs.lowStands && !!b && b.boundingBox === "block" && b.name.endsWith("_slab") && Math.abs(shapeTop(b as Block) - LOW_STAND) < 0.01;

const solidBlock = (b: Block | null): boolean => !!b && b.boundingBox === "block" && !isLiquid({ name: b.name, properties: {} });
const passableBlock = (b: Block | null): boolean => !!b && b.boundingBox === "empty" && !["water", "lava", "fire", "soul_fire", "powder_snow", "sweet_berry_bush", "cobweb"].includes(b.name);

/** The clicked face of a block as a flat box in the world, from its shape; null when it has none. */
function faceBox(block: Block, face: Face): { lo: Vec3; hi: Vec3 } | null {
  const shapes = (block.shapes ?? []) as number[][];
  if (shapes.length === 0) return null;
  const lo = [1, 1, 1];
  const hi = [0, 0, 0];
  for (const s of shapes) {
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], s[i]);
      hi[i] = Math.max(hi[i], s[i + 3]);
    }
  }
  const axis = face === "east" || face === "west" ? 0 : face === "up" || face === "down" ? 1 : 2;
  const positive = face === "east" || face === "up" || face === "south";
  const flatLo = [...lo];
  const flatHi = [...hi];
  flatLo[axis] = flatHi[axis] = positive ? hi[axis] : lo[axis];
  const p = block.position;
  return { lo: new Vec3(p.x + flatLo[0], p.y + flatLo[1], p.z + flatLo[2]), hi: new Vec3(p.x + flatHi[0], p.y + flatHi[1], p.z + flatHi[2]) };
}

/** How high a block's top is in its cell (1 for a full block, 0.5 a bottom slab, 1.5 a fence). */
function shapeTop(block: Block | null): number {
  const shapes = (block?.shapes ?? []) as number[][];
  return shapes.length === 0 ? 0 : Math.max(...shapes.map((s) => s[4]));
}

/** The point to click on `face` of `block`: its middle, at `y` on a side face when given; null when that height is not on the face. */
function pointOn(block: Block, face: Face, y?: number): Vec3 | null {
  const box = faceBox(block, face);
  if (!box) return null;
  const mid = box.lo.plus(box.hi).scaled(0.5);
  if (face === "up" || face === "down" || y === undefined) return mid;
  if (y < box.lo.y + 0.03 || y > box.hi.y - 0.03) return null;
  return new Vec3(mid.x, y, mid.z);
}

/**
 * Points of a face a player may aim at, the middle first: on a top or bottom face also 0.3 off it
 * each way, on a side 0.3 to each side at the same height (the height decides a slab's or a
 * stair's half). Another point serves where the ray to the middle runs along the edge of a block
 * beside it (w2, the half-built wall: no spot, and the bot came down for nothing).
 */
function pointsOn(block: Block, face: Face, y?: number): Vec3[] {
  const mid = pointOn(block, face, y);
  const box = faceBox(block, face);
  if (!mid || !box) return [];
  const inside = (p: Vec3): boolean => p.x >= box.lo.x + 0.05 && p.x <= box.hi.x - 0.05 && p.z >= box.lo.z + 0.05 && p.z <= box.hi.z - 0.05;
  const along: Array<[number, number]> = face === "up" || face === "down" ? [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]] : face === "north" || face === "south" ? [[0.3, 0], [-0.3, 0]] : [[0, 0.3], [0, -0.3]];
  const out = [mid];
  for (const [dx, dz] of along) {
    const p = mid.offset(dx, 0, dz);
    if (face === "up" || face === "down" ? inside(p) : face === "north" || face === "south" ? p.x >= box.lo.x + 0.05 && p.x <= box.hi.x - 0.05 : p.z >= box.lo.z + 0.05 && p.z <= box.hi.z - 0.05) out.push(p);
  }
  return out;
}

/** The eyes are on the outer side of the face's plane: only then can it face them. */
function outside(eye: Vec3, face: Face, point: Vec3): boolean {
  const d = DIRS[face];
  return (eye.x - point.x) * d.x + (eye.y - point.y) * d.y + (eye.z - point.z) * d.z > 0.05;
}

function looksRight(v: Vec3Like, need: LookNeed): boolean {
  if (need.horizontal && horizontalOf(v) !== need.horizontal) return false;
  if (need.nearest && nearestOf(v) !== need.nearest) return false;
  if (need.rotation !== undefined && rotationOf(yawOf(v)) !== need.rotation) return false;
  return true;
}

interface Stand {
  feet: Vec3;
  /** The point of the face to click from there: one the eyes there see. */
  point: Vec3;
  /** Helper blocks to build under the feet first (a column from the ground). */
  climb: number;
  cost: number;
  /**
   * A spot up on the build that no walk reaches from here: a column first, beside the build up to
   * its top, and from the column's top the walk along the build to the spot.
   */
  via?: { base: Vec3; blocks: number; top: Vec3 };
}

/**
 * The column of helper blocks the bot climbed: its way up, and its way down again. It stays while
 * the bot works up there, on the column or on the build beside it (a wall it walks along as it
 * raises it), and grows when the work goes higher; the bot comes down it at the end, digging it
 * block by block under its feet, and before it walks anywhere it cannot reach from up there.
 */
/** Blocks that close a way through the build once they stand (src/build/order.ts places them last). */
const CLOSES_A_WAY = /_(door|fence_gate)$/;
/** In mine's own sight from where the bot stands: a face point within reach, nothing between. */
const inSightNow = (bot: Bot, cell: Vec3): boolean => "sight" in blockSight(bot.world, eyesOf(bot), cell);

class Scaffold {
  /** The column the bot climbs now, bottom first. */
  cells: Vec3[] = [];
  /**
   * Cells of columns left standing: the bot went on from the build rather than back down them, or
   * could not dig them yet. Dug at the end of a pass (w2, the house: a block of an old column out
   * of reach kept the column "climbed", and every later spot sent the bot back to it and down).
   */
  left: Vec3[] = [];

  constructor(private readonly ctxOf: () => ActionContext) {}

  get active(): boolean {
    return this.cells.length > 0;
  }

  /** Any helper block of a column still standing. */
  get standing(): boolean {
    return this.cells.length + this.left.length > 0;
  }

  /** The bot goes on without this column: it stands until the end of the pass. */
  retire(): void {
    this.left.push(...this.cells);
    this.cells = [];
  }

  /** Stands on a helper block: on this column's top or on one left standing. */
  under(feet: Vec3): boolean {
    const below = feet.offset(0, -1, 0);
    return [...this.cells, ...this.left].some((c) => c.equals(below));
  }

  /**
   * Climbing on from the top of a column left standing: it is the column again (w3, the half-built
   * wall: back on such a top, the bot was taken to be down, and built a new column from the ground).
   */
  resume(base: Vec3): boolean {
    const stack = this.left.filter((c) => c.x === base.x && c.z === base.z && c.y < base.y);
    if (stack.length === 0 || !stack.some((c) => c.y === base.y - 1)) return false;
    this.retire();
    this.left = this.left.filter((c) => !stack.includes(c));
    this.cells = stack.sort((a, b) => a.y - b.y);
    return true;
  }

  /** The cell to stand in on its top. */
  top(): Vec3 | null {
    const t = this.cells.at(-1);
    return t ? t.offset(0, 1, 0) : null;
  }

  /** Stands on its top? */
  on(feet: Vec3): boolean {
    const t = this.top();
    return !!t && t.equals(feet);
  }

  /** Back onto its top (along the build up here), then down it, digging it under the feet. */
  async down(): Promise<void> {
    if (!this.active) return;
    const ctx = this.ctxOf();
    const { bot } = ctx;
    const top = this.top()!;
    const feet = (): Vec3 => standingCell(bot) ?? bot.entity.position.floored();
    if (!this.on(feet())) {
      await runGoal(ctx, new goals.GoalBlock(top.x, top.y, top.z), 15000, `back to the column of helper blocks at (${top.x}, ${top.y}, ${top.z}) to come down`).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      });
    }
    try {
      if (this.on(feet())) await pillar(ctx, -this.cells.length);
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      // dug one by one below
    }
    // Whatever is left of this column (the bot was moved off it) is dug from the top, as far as it
    // reaches; what it does not reach stays standing for `clearLeftovers` at the end of the pass,
    // with the columns left standing before. Those are not dug here: one far off sent the bot to
    // the foot of the house's hill mid-build (w2), from where nothing above was in reach.
    const left: Vec3[] = [];
    for (const cell of [...this.cells].sort((a, b) => b.y - a.y)) {
      if (!bot.blockAt(cell) || isAir(stateOf(bot.blockAt(cell))!)) continue;
      // Only what is in sight from here: mine walks to a block and digs what lies between (w2d,
      // the cottage: a helper inside the room dug from outside through its wall), and the
      // pass end's `clearLeftovers` seeks a spot that sees it.
      if (!inSightNow(bot, cell)) {
        left.push(cell);
        continue;
      }
      try {
        await mineFast(ctx, cell, { allowNoDrop: true });
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        left.push(cell);
      }
    }
    this.cells = [];
    this.left.push(...left);
  }

  /**
   * Columns left standing, dug at the end of a pass: those in sight from where the bot stands; the
   * others are `clearLeftovers`' (a spot that sees them), never through what lies between (w2d).
   */
  async digLeft(): Promise<void> {
    const ctx = this.ctxOf();
    const left: Vec3[] = [];
    for (const cell of [...this.left].sort((a, b) => b.y - a.y)) {
      if (!ctx.bot.blockAt(cell) || isAir(stateOf(ctx.bot.blockAt(cell))!)) continue;
      if (!inSightNow(ctx.bot, cell)) {
        left.push(cell);
        continue;
      }
      try {
        await mineFast(ctx, cell, { allowNoDrop: true });
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        left.push(cell);
      }
    }
    this.left = left;
  }
}

export interface BuildHandsOptions {
  data: BlockData;
  /** The build's box: the pathfinder neither digs nor places in it while the hands work. */
  region?: { min: Vec3Like; max: Vec3Like };
  /** What the hands do, one event at a time (a trace, a test's log). */
  log?: (event: Record<string, unknown>) => void;
  /**
   * Resolves once no reflex is steering the bot (Body.settled): the hands wait for it before they
   * walk, click or dig, so a fight with a zombie pauses the build instead of fighting it for the controls.
   */
  settled?: () => Promise<void>;
  /** A context that is not stopped with the build's, for taking the helpers down after a stop. */
  cleanup?: () => ActionContext;
  /**
   * Sets a cell to exactly a block state by command (src/build/stateSetter.ts; the owner's rule of
   * 2026-11-18). With it, a block is placed with a plain click from any side and any look,
   * and set to the target's state after; a bed and per-face blocks still go by look and click.
   * Without it, or once it fails, the clicks are made so that the game gives the state.
   */
  setState?: StateSetter;
  /**
   * Puts away what the bot carries and the rest of the build does not need, in chests near the
   * build (src/build/supply.ts's `storeSpoils`): called before a dig when fewer than
   * STASH_BELOW_FREE slots of the inventory are free, and at a pass's end (w2d, the owner: an undo
   * digs a whole house, and with the inventory full its drops stay on the ground).
   */
  stash?: () => Promise<void>;
}

export interface BodyBuildHands extends BuildHands {
  /** Ends the build's rules for the pathfinder; call when the build is over. */
  release(): void;
}

export function buildHands(initial: ActionContext, options: BuildHandsOptions): BodyBuildHands {
  const { bot } = initial;
  // The build's context; a stop's cleanup swaps in one that is not stopped.
  let ctx = initial;
  const scaffold = new Scaffold(() => ctx);
  const at = (p: Vec3Like): Block | null => bot.blockAt(v3(p));
  const log = (type: string, data: Record<string, unknown> = {}): void => options.log?.({ type, ...data });
  const xyz = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

  // Under attack (w2d, settlement run 6, finding 7): a skeleton shot the bot while the hands dug a
  // footing, from 16.6 to 2 in 20 s, and it died with the house's blocks. The reflexes do steer
  // during a build (the hands wait for them), but one that cannot end the attack (a shooter out of
  // reach, "stayed out of reach for 8 s") lets go again, and the hands built on under fire. Now the
  // hands do nothing until no mob has hit the bot for a while; and an attack the reflexes do not
  // end stops the build, as a reflex stops a program, so that the model deals with it.
  /** The hits of entities on the bot (for an arrow: the one who shot it), latest last. */
  const hits: Array<{ t: number; by: string; id: number }> = [];
  const onHurt = (entity: { id?: number } | null, source?: { id?: number; name?: string } | null): void => {
    if (!entity || entity !== bot.entity || !source || source === bot.entity) return;
    hits.push({ t: Date.now(), by: source.name ?? "something", id: source.id ?? -1 });
    if (hits.length > 64) hits.shift();
  };
  bot.on("entityHurt", onHurt as never);
  /** When a reflex (or the model's own program) let go of the bot, latest last: hits before were theirs to answer. */
  const letGos: number[] = [];
  let letGo = 0;
  let attackFrom: number | null = null;
  /** The cleanup after a stop works under fire too. */
  let cleaningUp = false;
  /** No reflex steering the bot, no attack going on, and the build not stopped: before every walk, click and dig. */
  const gate = async (): Promise<void> => {
    for (;;) {
      if (options.settled) {
        const asked = Date.now();
        await options.settled();
        if (Date.now() - asked > 50) {
          letGo = Date.now();
          letGos.push(letGo);
          if (letGos.length > 64) letGos.shift();
        }
      }
      throwIfAborted(ctx);
      const now = Date.now();
      const last = hits.at(-1);
      if (cleaningUp || !last || now - last.t >= QUIET_AFTER_HIT_MS) {
        if (attackFrom !== null) log("attack_over", { seconds: Math.round((now - attackFrom) / 1000), health: Math.round(bot.health) });
        attackFrom = null;
        return;
      }
      if (attackFrom === null) {
        // The attack began with the first of the hits that came less than the quiet time apart.
        let i = hits.length - 1;
        while (i > 0 && hits[i].t - hits[i - 1].t < QUIET_AFTER_HIT_MS) i--;
        attackFrom = hits[i].t;
        log("under_attack", { by: last.by, health: Math.round(bot.health), feet: xyz(feetNow()) });
      }
      const unanswered = hits.filter((h) => h.t > Math.max(letGo, attackFrom! - 1)).length;
      // The same attacker again after the reflexes had two chances at it: they did not end it (a
      // skeleton out of reach, "stayed out of reach for 8 s"). Not after one: a second zombie hits
      // while the reflex fights the first, and is fought next.
      const first = hits.find((h) => h.id === last.id && now - h.t < ATTACKER_MEMORY_MS);
      const chances = first && first.t < last.t ? letGos.filter((l) => l > first.t && l < last.t).length : 0;
      const why =
        chances >= REFLEX_CHANCES ? `it hit the bot again after the reflexes had let go ${chances} times`
        : unanswered >= STOP_AFTER_HITS ? `hit ${unanswered} times with no reflex answering`
        : bot.health <= STOP_AT_HEALTH ? `health ${Math.round(bot.health)}/20`
        : now - attackFrom >= STOP_AFTER_MS ? `attacked for ${Math.round((now - attackFrom) / 1000)} s, and the reflexes did not end it`
        : null;
      if (why) {
        log("attack_stop", { by: last.by, why, health: Math.round(bot.health) });
        throw new ActionError("aborted", `under attack by ${last.by} (${why}): the build stops for you to deal with it; taken again, it goes on from what stands`);
      }
      await sleep(ctx, 250);
    }
  };

  /**
   * The item into the hand. Right after a placement the server's count of the stack may not have
   * reached the client yet, and a swap in the inventory then comes back undone: once more after a
   * moment before it counts as failed.
   */
  const equip = async (item: string): Promise<void> => {
    // A window left open (a chest clicked by mistake) takes every inventory click for its own.
    if (bot.currentWindow) bot.closeWindow(bot.currentWindow);
    for (let attempt = 1; ; attempt++) {
      try {
        await equipUnlocked(ctx, item);
        return;
      } catch (error) {
        if (attempt >= 3 || !(error instanceof ActionError) || error.code !== "failed") throw error;
        log("equip_retry", { item, attempt, held: bot.heldItem?.name ?? null, why: error.message });
        await sleep(ctx, 300 * attempt);
      }
    }
  };

  // The pathfinder must not dig into the build or leave its own blocks in it.
  const movements = bot.pathfinder?.movements as unknown as
    | { exclusionAreasBreak?: Array<(b: { position?: Vec3 }) => number>; exclusionAreasPlace?: Array<(b: { position?: Vec3 }) => number>; scafoldingBlocks?: number[]; allowParkour?: boolean; allowSprinting?: boolean; canDig?: boolean }
    | undefined;
  // Nor anywhere else: a tower the pathfinder builds to get somewhere is left standing (w2, the
  // tower test: two blocks of dirt beside it). The hands climb on columns of their own, which they
  // take down again.
  const scaffoldingBefore = movements?.scafoldingBlocks;
  if (movements) movements.scafoldingBlocks = [];
  // No jumps across gaps and no sprint while it builds: along the top of a wall one block wide a
  // sprint or a parkour jump carries it over the edge (w2, the wall test: off the wall at a corner).
  const stepsBefore = movements ? { allowParkour: movements.allowParkour, allowSprinting: movements.allowSprinting } : null;
  if (movements) {
    movements.allowParkour = false;
    movements.allowSprinting = false;
  }
  const inside = (p: Vec3): boolean => {
    const r = options.region;
    return !!r && p.x >= r.min.x && p.y >= r.min.y && p.z >= r.min.z && p.x <= r.max.x && p.y <= r.max.y && p.z <= r.max.z;
  };
  /**
   * In the box or standing on its top (the cell above it): not out of the build. Out is beside it
   * (w2: on the roof of a hut the bot counted as out, and stayed up there).
   */
  const overBox = (p: Vec3): boolean => {
    const r = options.region;
    return !!r && p.x >= r.min.x && p.y >= r.min.y && p.z >= r.min.z && p.x <= r.max.x && p.y <= r.max.y + 1 && p.z <= r.max.z;
  };
  /**
   * Out of the build: beside its box, or on the ground in it (soil, a hill the structure stands
   * on). w2, the house: with "beside the box" only, the bot came down off the house to the foot of
   * its hill outside the box, from where no walk led back up, and nothing above was in reach again.
   */
  const outOfBuild = (p: Vec3): boolean => {
    if (!overBox(p)) return true;
    const under = at(p.offset(0, -1, 0));
    return !!under && NATURAL_GROUND.includes(under.name);
  };
  const noBreak = (b: { position?: Vec3 }): number => (b.position && inside(b.position) ? 100 : 0);
  const noPlace = (b: { position?: Vec3 }): number => (b.position && inside(b.position) ? FORBIDDEN : 0);
  movements?.exclusionAreasBreak?.push(noBreak);
  // The pathfinder digs its way with the fastest tool too while the build runs (released with it).
  const toolBefore = bot.pathfinder?.bestHarvestTool;
  if (bot.pathfinder) bot.pathfinder.bestHarvestTool = (block: Block) => {
    const name = fastestTool(bot, block);
    return name ? (bot.inventory.items().find((i) => i.name === name) ?? null) : null;
  };
  movements?.exclusionAreasPlace?.push(noPlace);
  /** What the rest of the build needs (BuildHands.reserve): no helper of it. */
  let reserved: Record<string, number> = {};
  const helperItem = (): string | null => HELPERS.find((name) => inventoryCount(bot, name) > (reserved[name] ?? 0)) ?? null;
  // Columns of the helper, not of the build's own cobblestone (which a hand digs to nothing).
  preferPillarBlock(bot, helperItem());

  /** The cell the bot stands in: on a chest (0.875 high) that is the cell above it, as for a player. */
  const feetNow = (): Vec3 => {
    const c = standingCell(bot) ?? bot.entity.position.offset(0, 0.2, 0).floored();
    // w20: on a bottom slab, the cell over it (as the walk counts it).
    return isLowStand(bot.blockAt(c)) && Math.abs(bot.entity.position.y - (c.y + LOW_STAND)) < 0.05 ? c.offset(0, 1, 0) : c;
  };
  /** The walk's goal for a cell: over a bottom slab the bot's own place is the slab's cell, half a block lower (w20). */
  const goalAt = (c: Vec3): goals.GoalBlock => {
    const goal = new goals.GoalBlock(c.x, c.y, c.z);
    if (isLowStand(bot.blockAt(c.offset(0, -1, 0)))) (goal as unknown as { isEnd(node: Vec3Like): boolean }).isEnd = (node) => node.x === c.x && node.z === c.z && (node.y === c.y || node.y === c.y - 1);
    return goal;
  };
  /** The angle between where the bot looks (its yaw and pitch) and the line from its eyes to `point`, in degrees. */
  const angleTo = (point: Vec3): number => {
    const { yaw, pitch } = bot.entity;
    const look = new Vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    const to = point.minus(eyesOf(bot));
    const cos = look.dot(to) / (look.norm() * to.norm());
    return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  };
  const eyeAt = (feet: Vec3): Vec3 => new Vec3(feet.x + 0.5, feet.y + EYE_HEIGHT, feet.z + 0.5);

  /** Water, or a plant that stands in it (seagrass, kelp): the body fits there, in water (w5c). */
  const wet = (b: Block | null): boolean => !!b && b.boundingBox === "empty" && holdsWater(b);
  /** A cell the body fits in: open (air, a plant on land) or water. */
  const roomy = (b: Block | null): boolean => passableBlock(b) || wet(b);
  /** A spot with the feet or the head in water. */
  const inWaterAt = (feet: Vec3): boolean => wet(at(feet)) || wet(at(feet.offset(0, 1, 0)));
  /** A spot with the eyes in water there: the air counts. */
  const eyesWetAt = (feet: Vec3): boolean => eyesWet((p) => bot.blockAt(p), feet);
  /** The cell holds water, or water is beside it: reached through the water, never dug to. */
  const wetAround = (c: Vec3): boolean => holdsWater(at(c)) || (["up", "down", "north", "south", "east", "west"] as Face[]).some((f) => wet(at(c.plus(v3(DIRS[f])))));

  /**
   * What the bot dug while it built, other than its own blocks and the build's digs (w5c, the owner):
   * the pathfinder's way through a hill or out of a hole, a wall dug free, the swim's way into the
   * water, a tunnel. Each with what stood there, put back at the end (`putBack`). Every dig goes
   * through `bot.dig` (mine, the pathfinder, the swim's digs), wrapped while the hands build.
   */
  const dugOnTheWay = new Map<string, { pos: Vec3; state: BlockState; order: number }>();
  /** shaft1: on the way out of a pit's water (outOntoLand): what is dug then is no way to fill again. */
  let gettingOut = false;
  /**
   * w19 (the owner, 2026-11-30, Kate before the town hall's entrance): ground the hands put back (putBack) is ground
   * again, not a block of the build. A package's builds share one pair of hands; the first dug a dirt of the bank on
   * its way in, (158, 63, 72), and put it back at its end, by the hands' own place, which made it "the build's own".
   * The next build's walk up from the hollow before the entrance led through that dirt: the pathfinder dug, the dig
   * was refused, and it planned the same way again, 4,134 times in four minutes at one cell, every spot "no progress
   * for 12 s". Dug for a way again, it is on the list again and put back again at the end.
   */
  const putBackCells = new Set<string>();
  /** Cells the hands placed a block in during this build: theirs to dig again (a helper, a wrong click). */
  const ownCells = new Set<string>();
  /** Cells the build asked dug, or dug for its block (a plant where it goes). */
  const askedDigs = new Set<string>();
  let digCount = 0;
  let released = false;
  /** The cell the hands dig now for itself (digOnly), and whether they dig their way out of the build. */
  let digTarget: string | null = null;
  let escaping = false;
  /**
   * The server's word on a cell being dug (w2d, water.itest.ts flaky under load): mineflayer's dig
   * ends only once the cell is air in the bot's world, and sets that air itself when its own timer
   * for the dig runs out. A block that breaks at once (a seagrass, hardness 0) is broken by the
   * server at the start, which sends what is left there (the seagrass's water) right away. When the
   * bot's timer fires after that update (its event loop busy: all eight servers testing at once),
   * the air overwrites the water, and no update comes again: the bot sees air where the server has
   * water, pours into it, and the bucket empties into the water with nothing changed. So while a
   * cell is dug, every update the server sends for it is kept, and after the dig the bot's world is
   * set back to the server's last word, as the game's own client does with the blocks it predicted.
   */
  const serverSaid = new Map<string, { state: number; n: number } | null>();
  const heard = (pos: Vec3, state: number): void => {
    const k = cellKey(pos);
    if (!serverSaid.has(k)) return;
    serverSaid.set(k, { state, n: (serverSaid.get(k)?.n ?? 0) + 1 });
  };
  const onBlockChange = (packet: { location: { x: number; y: number; z: number }; type: number }): void => {
    if (serverSaid.size > 0) heard(new Vec3(packet.location.x, packet.location.y, packet.location.z), packet.type);
  };
  const onMultiBlockChange = (packet: { chunkCoordinates?: Vec3Like; chunkX?: number; chunkZ?: number; records: Array<number | { horizontalPos: number; y: number; blockId: number }> }): void => {
    if (serverSaid.size === 0) return;
    // As mineflayer reads it (lib/plugins/blocks.js).
    const single = bot.supportFeature("usesMultiblockSingleLong");
    const base = bot.supportFeature("usesMultiblock3DChunkCoords") && packet.chunkCoordinates ? new Vec3(packet.chunkCoordinates.x, packet.chunkCoordinates.y, packet.chunkCoordinates.z) : new Vec3(packet.chunkX ?? 0, 0, packet.chunkZ ?? 0);
    for (const record of packet.records) {
      if (single && typeof record === "number") heard(base.scaled(16).offset((record >> 8) & 0x0f, record & 0x0f, (record >> 4) & 0x0f), record >> 12);
      else if (typeof record === "object") heard(base.scaled(16).offset((record.horizontalPos >> 4) & 0x0f, record.y, record.horizontalPos & 0x0f), record.blockId);
    }
  };
  bot._client.on("block_change", onBlockChange);
  bot._client.on("multi_block_change", onMultiBlockChange);
  const digBefore = bot.dig;
  // A caller may give up on a dig before it listens to it: `guarded(ctx, bot.dig(b), ...)` starts the
  // dig, then throws at once when the build was just stopped, and the next dig's stopDigging rejects
  // the orphaned one ("Digging aborted"), which ended the whole eval process (w6, the vanilla run of
  // bw6-settlement-4). The promise handed back is marked handled; whoever awaits it still gets the error.
  const digWrapped = function (this: Bot, block: Block, ...rest: unknown[]): Promise<void> {
    const p = digHeard(block, ...rest);
    p.catch(() => undefined);
    return p;
  };
  const digHeard = async function (block: Block, ...rest: unknown[]): Promise<void> {
    const pos = block.position.clone();
    const was = solidBlock(block) ? stateOf(block) : null;
    const k = cellKey(pos);
    // The build's own blocks are dug only by the hands, each for itself (a wrong click, a support
    // taken down) or to get out when walled in: never as what lies between (mine's line to a block,
    // the pathfinder's way). w2d, the cottage: the wall beside the door, dug from outside to reach a
    // helper left in the room, and one block short at the end.
    const groundAgain = buildHandsKnobs.putBackIsGround && putBackCells.has(k);
    if (!released && !escaping && placedCells.has(k) && digTarget !== k && !groundAgain) {
      log("dig_refused_own", { cell: xyz(pos), was: was ? formatBlockState(was, { namespaced: false }) : block.name, feet: xyz(feetNow()), for: digTarget });
      throw new ActionError("cannot_dig", `the ${block.name} at (${pos.x}, ${pos.y}, ${pos.z}) is the build's own; it is not dug to get at something else`);
    }
    serverSaid.set(k, null);
    try {
      await (digBefore as (b: Block, ...r: unknown[]) => Promise<void>).call(bot, block, ...rest);
      const said = serverSaid.get(k);
      if (said && bot.blockAt(pos)?.stateId !== said.state) {
        // A later word may be on its way (the dig's own air, then what flows in): a moment for it.
        const n = said.n;
        await waitFor(ctx, () => (serverSaid.get(k)?.n ?? 0) > n, 300, 25);
        const last = serverSaid.get(k);
        if (last && bot.blockAt(pos)?.stateId !== last.state) {
          const update = (bot as unknown as { _updateBlockState?: (p: Vec3, id: number) => void })._updateBlockState;
          if (update) update(pos, last.state);
          else bot.world.setBlockStateId(pos, last.state);
          log("dig_resynced", { cell: xyz(pos), to: stateOf(bot.blockAt(pos)) ? formatBlockState(stateOf(bot.blockAt(pos))!, { namespaced: false }) : last.state });
        }
      }
    } finally {
      serverSaid.delete(k);
    }
    // w19: ground put back and dug for a way again is the way's once more (dugOnTheWay below), no block of the hands.
    if (groundAgain) {
      putBackCells.delete(k);
      placedCells.delete(k);
      ownCells.delete(k);
      // The place that put it back asked for its cell (a plant there goes first): no word on this dig.
      askedDigs.delete(k);
    }
    // A block of the hands' own dug (a helper, a wrong click, or one of the build's placed blocks):
    // in the trace, with where the bot stood (w2d: the cottage lost two of its wall blocks unseen).
    if (!released && was && ownCells.has(k) && !askedDigs.has(k)) log("dug_own", { cell: xyz(pos), was: formatBlockState(was, { namespaced: false }), feet: xyz(feetNow()), placed: placedCells.has(k) });
    if (released || !was || ownCells.has(k) || askedDigs.has(k) || dugOnTheWay.has(k)) return;
    // shaft1: the way out of a flooded pit (a step in its wall, its lid) is not put back: that would be done from in the pit.
    if (gettingOut) {
      log("dug_way_out", { cell: xyz(pos), was: formatBlockState(was, { namespaced: false }) });
      return;
    }
    dugOnTheWay.set(k, { pos, state: was, order: digCount++ });
    log("dug_on_the_way", { cell: xyz(pos), was: formatBlockState(was, { namespaced: false }) });
  };
  (bot as unknown as { dig: typeof digWrapped }).dig = digWrapped;

  /**
   * The cells in the build's box from which the bot can still walk out of it, with the cells in
   * `blocked` taken as standing: a player does not wall himself into a tower. Walked backwards
   * from the ring round the box: a step up of one, a step down of up to three, as the pathfinder
   * walks. Worked out once per block placed, and only when a spot in the box is asked about.
   */
  /** The rim cells the last `leavingCells` found a planned drop from. */
  const dropFrom: Vec3[] = [];
  const leavingCells = (blocked: Set<string>): Set<string> => {
    const r = options.region!;
    const lo = new Vec3(r.min.x - 1, r.min.y - 1, r.min.z - 1);
    const hi = new Vec3(r.max.x + 1, r.max.y + 1, r.max.z + 1);
    const within = (p: Vec3): boolean => p.x >= lo.x && p.y >= lo.y && p.z >= lo.z && p.x <= hi.x && p.y <= hi.y && p.z <= hi.z;
    // Water is a way out too: the bot swims out of a lake in the box (w5c: a foundation in a lake's
    // edge counted the bot on its bed as walled in, and it dug itself free).
    const open = (p: Vec3): boolean => !blocked.has(cellKey(p)) && (roomy(at(p)) || wayBlock(at(p)));
    const ground = (p: Vec3): boolean => blocked.has(cellKey(p)) || solidBlock(at(p));
    const afloat = (p: Vec3): boolean => !blocked.has(cellKey(p)) && (wet(at(p)) || wet(at(p.offset(0, 1, 0))));
    const walkable = (p: Vec3): boolean => open(p) && open(p.offset(0, 1, 0)) && (ground(p.offset(0, -1, 0)) || afloat(p));
    const leaving = new Set<string>();
    const queue: Vec3[] = [];
    dropFrom.length = 0;
    // The column the bot climbed is a way down too: from up there, walking back onto its top is getting out.
    const top = scaffold.top();
    if (top && walkable(top)) {
      leaving.add(cellKey(top));
      queue.push(top);
    }
    // With a full water bucket (and the fall reflex to catch it) an edge of the build over the
    // ground outside is a way down at any height: a planned drop, the water put down and taken up
    // again (src/body/drops.ts). Looked for on the build's outer rim, where its edges are.
    if (canDrop(bot)) {
      for (let x = r.min.x; x <= r.max.x; x++) {
        for (let y = r.min.y; y <= r.max.y + 1; y++) {
          for (let z = r.min.z; z <= r.max.z; z++) {
            if (x !== r.min.x && x !== r.max.x && z !== r.min.z && z !== r.max.z) continue;
            const c = new Vec3(x, y, z);
            if (leaving.has(cellKey(c)) || !walkable(c)) continue;
            for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const edge = c.offset(dx, 0, dz);
              if (overBox(edge) || !open(edge) || !open(edge.offset(0, 1, 0))) continue;
              let land = edge.offset(0, -1, 0);
              while (land.y > MIN_Y && open(land)) land = land.offset(0, -1, 0);
              const height = c.y - (land.y + 1);
              // Shorter falls are walked (three at most); four would hurt and is no planned drop.
              if (height < MIN_DROP || height > MAX_DROP || !solidBlock(at(land)) || ["water", "lava"].includes(at(land.offset(0, 1, 0))?.name ?? "")) continue;
              leaving.add(cellKey(c));
              dropFrom.push(c);
              queue.push(c);
              break;
            }
          }
        }
      }
    }
    for (let x = lo.x; x <= hi.x; x++) {
      for (let y = lo.y; y <= hi.y; y++) {
        for (let z = lo.z; z <= hi.z; z++) {
          const p = new Vec3(x, y, z);
          if (outOfBuild(p) && walkable(p)) {
            leaving.add(cellKey(p));
            queue.push(p);
          }
        }
      }
    }
    for (let i = 0; i < queue.length; i++) {
      const n = queue[i];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        // From c into n: c is one lower (a step up), as high, or up to three higher (a drop).
        for (const rise of [1, 0, -1, -2, -3]) {
          const c = new Vec3(n.x - dx, n.y - rise, n.z - dz);
          if (!within(c) || leaving.has(cellKey(c)) || !walkable(c)) continue;
          if (rise === 1 && !open(c.offset(0, 2, 0))) continue;
          if (rise < 0 && ![...Array(-rise).keys()].every((k) => open(new Vec3(n.x, n.y + 1 + k + 1, n.z)))) continue;
          leaving.add(cellKey(c));
          queue.push(c);
        }
      }
      // In water, up and down as well: a swim.
      for (const dy of [1, -1]) {
        const c = n.offset(0, dy, 0);
        if (!within(c) || leaving.has(cellKey(c)) || !walkable(c) || !(afloat(c) || afloat(n))) continue;
        leaving.add(cellKey(c));
        queue.push(c);
      }
    }
    return leaving;
  };

  /** A cell the bot may dig through to get out: empty already, or a block a player breaks (no liquid, no bedrock). */
  const UNBREAKABLE = ["bedrock", "barrier", "end_portal_frame", "reinforced_deepslate", "*command_block", "structure_block", "jigsaw", "light"];
  const diggable = (p: Vec3): boolean => {
    const b = at(p);
    if (!b) return false;
    if (passableBlock(b)) return true;
    // 20e3 (cobweb.ts cobwebKnobs.bodyDigs, docs/phases/20e3.md): a cobweb with neither a sword nor shears carried is no way out (never
    // broken by hand): the way goes round it.
    if (bodyWebRefusal(bot, b.name, p)) return false;
    if (["water", "lava"].includes(b.name) || UNBREAKABLE.some((u) => matchesName(u, b.name))) return false;
    const hardness = (b as unknown as { hardness?: number | null }).hardness;
    return hardness !== null && hardness !== undefined && hardness >= 0;
  };

  /** Walled in by the build: inside its box, and no walk leads out of it. */
  const walledIn = (): boolean => !!options.region && overBox(feetNow()) && !leavingCells(new Set()).has(cellKey(feetNow()));

  /**
   * Out of the build's box when nothing leads out any more, as a player who walled himself in gets
   * out: the way through the build with the fewest blocks to dig, dug and walked step by step. What
   * it dug comes back with the drops, and the next pass puts it back (the diff finds it missing).
   * Returns the blocks dug.
   */
  const escape = async (): Promise<number> => {
    if (!options.region) return 0;
    if (scaffold.active) await scaffold.down();
    if (!walledIn()) return 0;
    const start = feetNow();
    const leaving = leavingCells(new Set());
    const r = options.region;
    const within = (p: Vec3): boolean => p.x >= r.min.x - 1 && p.y >= r.min.y - 1 && p.z >= r.min.z - 1 && p.x <= r.max.x + 1 && p.y <= r.max.y + 1 && p.z <= r.max.z + 1;
    // The cells a step from c to n passes through: n's feet and head, and the head room of a step up or down.
    const through = (c: Vec3, n: Vec3): Vec3[] => [n, n.offset(0, 1, 0), ...(n.y > c.y ? [c.offset(0, 2, 0)] : n.y < c.y ? [n.offset(0, 2, 0)] : [])];
    const toDig = (cells: Vec3[]): number => cells.filter((p) => !passableBlock(at(p))).length;
    // Under the box is not out of it: a cell dug into the ground below the build's lowest layer has
    // the build's walls still round it (6u: build.itest's closed room, with a block left under the
    // site's floor, "escaped" one down into the floor and found no spot outside the room).
    const underBox = (p: Vec3): boolean => p.y < r.min.y && p.x >= r.min.x && p.x <= r.max.x && p.z >= r.min.z && p.z <= r.max.z;
    const dist = new Map<string, number>([[cellKey(start), 0]]);
    const prev = new Map<string, Vec3>();
    const queue: Array<[number, Vec3]> = [[0, start]];
    let goal: Vec3 | null = null;
    while (queue.length > 0) {
      queue.sort((a, b) => a[0] - b[0]);
      const [d, c] = queue.shift()!;
      if (d > (dist.get(cellKey(c)) ?? Infinity)) continue;
      if ((!overBox(c) && !underBox(c)) || leaving.has(cellKey(c))) {
        goal = c;
        break;
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (const rise of [0, 1, -1]) {
          const n = c.offset(dx, rise, dz);
          if (!within(n) || !solidBlock(at(n.offset(0, -1, 0)))) continue;
          const cells = through(c, n);
          if (!cells.every(diggable)) continue;
          // A block to dig costs as much as a long walk: the way with the fewest wins.
          const cost = d + 1 + 6 * toDig(cells);
          if (cost < (dist.get(cellKey(n)) ?? Infinity)) {
            dist.set(cellKey(n), cost);
            prev.set(cellKey(n), c);
            queue.push([cost, n]);
          }
        }
      }
    }
    if (!goal) throw new ActionError("stuck", `walled in by the build at (${start.x}, ${start.y}, ${start.z}), and no way out to dig`);
    const path: Vec3[] = [];
    for (let p: Vec3 | undefined = goal; p && !p.equals(start); p = prev.get(cellKey(p))) path.unshift(p);
    let dug = 0;
    let cur = start;
    escaping = true;
    try {
      for (const next of path) {
        for (const cell of through(cur, next)) {
          if (passableBlock(at(cell))) continue;
          await mineFast(ctx, cell, { allowNoDrop: true });
          dug++;
        }
        await runGoal(ctx, new goals.GoalBlock(next.x, next.y, next.z), 10000, `out of the build through (${next.x}, ${next.y}, ${next.z})`);
        cur = next;
      }
    } finally {
      escaping = false;
    }
    log("escaped", { from: xyz(start), to: xyz(cur), dug });
    return dug;
  };

  /**
   * Up on the build: over its box (standing on its top layer is a cell above the box), above its
   * first layer, not on the column it climbed (w2: on the roof of a hut three high the bot was
   * taken to be down, and stayed there), and not on the ground the structure stands on: a hill in
   * its box is ground (w2, the house: on its hill the bot counted as up, and no column up onto the
   * house's top was offered: 352 blocks left with "no spot").
   */
  const upOnBuild = (): boolean => {
    const r = options.region;
    const f = feetNow();
    const under = at(f.offset(0, -1, 0));
    // In water is not up on the build: on a lake's bed in the box the bot is down (w5c).
    return !!r && overBox(f) && f.y > r.min.y && !scaffold.under(f) && !(under && NATURAL_GROUND.includes(under.name)) && !inWaterAt(f);
  };
  const parseCell = (key: string): Vec3 => {
    const [x, y, z] = key.split(",").map(Number);
    return new Vec3(x, y, z);
  };

  /**
   * Down from up on the build without a column under the feet: a walk out of its box (drops of
   * three at most), or along its top to an edge over the ground outside and a planned drop with
   * the water bucket, which the fall reflex catches and takes up again (src/body/drops.ts).
   * Digging free (`escape`) only when neither leads down.
   */
  const comeDown = async (): Promise<void> => {
    for (let round = 0; round < 6 && upOnBuild(); round++) {
      const here = feetNow();
      const leaving = leavingCells(new Set());
      const near = (cells: Vec3[]): Vec3[] => cells.sort((a, b) => a.distanceTo(here) - b.distanceTo(here)).slice(0, 3);
      let down = false;
      for (const out of near([...leaving].map(parseCell).filter((p) => outOfBuild(p) && p.y <= here.y))) {
        if (await walkTo(out, 20000)) {
          down = true;
          break;
        }
      }
      if (down) break;
      if (canDrop(bot)) {
        for (const rim of near([...dropFrom])) {
          if (!(await walkTo(rim, 20000))) continue;
          const drops = findDrops(bot, (d) => d.height, (d) => outOfBuild(d.prediction.feet.floored()));
          if (drops.length === 0) continue;
          const account = await takeDrop(ctx, drops[0]);
          log("drop", { from: xyz(rim), height: drops[0].height, account });
          down = true;
          break;
        }
      }
      if (!down) break;
    }
    if (upOnBuild() || walledIn()) await escape();
  };

  /**
   * Helper blocks of columns left standing that no dig reached from where the bot got to: each from
   * a spot that sees it (for the top of a tall one, a column of its own beside it, which comes down
   * again at once), the highest first. The helper rule has no exception.
   */
  /**
   * What the build does not need into the chests (options.stash) when the inventory is nearly full:
   * from the ground, off any column first. A stash that fails is said, and the build goes on.
   */
  const stashIfFull = async (): Promise<void> => {
    if (!options.stash || bot.inventory.emptySlotCount() >= STASH_BELOW_FREE) return;
    await gate();
    if (scaffold.active) await scaffold.down();
    const free = bot.inventory.emptySlotCount();
    try {
      await options.stash();
      log("stashed", { freeBefore: free, freeAfter: bot.inventory.emptySlotCount(), feet: xyz(feetNow()) });
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      log("stash_failed", { why: error instanceof Error ? error.message : String(error) });
    }
  };
  const clearLeftovers = async (): Promise<void> => {
    for (let round = 0; round < 3 && scaffold.left.length > 0; round++) {
      const cells = [...scaffold.left].sort((a, b) => b.y - a.y);
      scaffold.left = [];
      for (const cell of cells) {
        if (passableBlock(at(cell))) continue;
        try {
          // A column to reach it may stand anywhere but in the cells still to dig.
          await digOnly(cell, new Set([cellKey(cell)]), (p) => !cells.some((c) => c.equals(v3(p))));
          log("leftover_dug", { cell: xyz(cell) });
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          scaffold.left.push(cell);
        }
        if (scaffold.active) await scaffold.down();
      }
    }
  };

  /**
   * What lies on the ground in and around the build, picked up as a player does after a day's
   * building: helper blocks dug from a column top or a roof's edge fall to the ground, and the dig
   * does not walk off a narrow perch for them (w2, the house: 128 dirt gone by the third pass, and
   * then the build's own cobblestone went into the helpers). A minute at most; what no walk reaches
   * stays.
   */
  /**
   * A drop picked up by walking only: never dug for (w2b's settlement run 4: a drop that fell into
   * a hole beside the site took the pathfinder 12 blocks down through the rock, and the way back
   * then tunnelled under the house, which the next package saw as stone to place).
   */
  const pickUpWalking = async (around: Vec3, known: Set<number>): Promise<void> => {
    const canDig = movements?.canDig;
    if (movements) movements.canDig = false;
    try {
      await pickUpNewDrops(ctx, around, known);
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    } finally {
      if (movements && canDig !== undefined) movements.canDig = canDig;
    }
  };

  const gatherDrops = async (): Promise<void> => {
    const r = options.region;
    if (!r) return;
    const near = (p: Vec3): boolean => p.x >= r.min.x - 4 && p.x <= r.max.x + 5 && p.z >= r.min.z - 4 && p.z <= r.max.z + 5 && p.y >= r.min.y - 6 && p.y <= r.max.y + 2;
    const end = Date.now() + 60_000;
    const given = new Set<number>();
    let gathered = 0;
    while (Date.now() < end) {
      // Not one in water: the way to it would swim, and open what holds the water (w2b).
      const wet = (e: { position: Vec3 }): boolean => {
        const b = at(e.position.floored());
        return !!b && (b.name === "water" || b.name === "lava" || stateOf(b)?.properties.waterlogged === "true");
      };
      // Nor one more than two below the feet: a hole's, which a walk down would leave the bot in.
      const deep = (e: { position: Vec3 }): boolean => e.position.y < bot.entity.position.y - 2.5;
      const items = Object.values(bot.entities).filter((e) => e.name === "item" && !given.has(e.id) && near(e.position) && !wet(e) && !deep(e));
      const drop = items.sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
      if (!drop) break;
      given.add(drop.id);
      const others = new Set(Object.values(bot.entities).filter((e) => e.name === "item" && e.position.distanceTo(drop.position) > 6).map((e) => e.id));
      const before = bot.inventory.items().reduce((n, i) => n + i.count, 0);
      await gate();
      await pickUpWalking(drop.position, others);
      gathered += Math.max(0, bot.inventory.items().reduce((n, i) => n + i.count, 0) - before);
    }
    if (gathered > 0) log("gathered", { items: gathered });
  };

  /**
   * Down, whatever it takes: down the column (dug under the feet), off the build (a walk out, a drop
   * with the bucket, dug free last), and columns it could not get onto or left standing taken down
   * from where it reaches them; what stays of one is said.
   */
  const descend = async (endOfPass = true): Promise<void> => {
    try {
      await scaffold.down();
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      log("descend_failed", { why: error instanceof Error ? error.message : String(error) });
    }
    await comeDown();
    // The columns left standing come down at the end of a pass (or a stop), not on a way down in the
    // middle of the build.
    if (scaffold.active || (endOfPass && scaffold.standing)) {
      try {
        await scaffold.down();
        if (endOfPass) {
          await scaffold.digLeft();
          await clearLeftovers();
        }
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      }
      if (endOfPass && scaffold.standing) log("column_left", { cells: [...scaffold.left, ...scaffold.cells].map(xyz) });
    }
    // Down means standing: a drop off the roof is still in the air when the walk says it is done
    // (w2, the hill test: the pass ended with the bot falling).
    await waitFor(ctx, () => bot.entity.onGround && Math.abs(bot.entity.velocity.y) < 0.1, 3000, 50);
  };

  /**
   * The cells the bot can walk to from where it stands, as the pathfinder walks without placing or
   * digging in the build: a step up of one, a drop of up to three. A spot on top of a wall two high
   * is not among them from the ground (w2: 145 walks to such spots found no path); from the column
   * beside the wall, its top is.
   */
  /**
   * w12: the world as one flood reads it, each cell fetched once. A flood asks for a cell from every
   * neighbour and from the cells above and below it, some seventy lookups a cell reached, and each
   * lookup builds a block object: 170 to 440 ms in one piece before a placement in the village run's
   * profile, the longest stretches the agents' process stood still in (pathBudget.ts has the run).
   * The world does not change while a flood runs, so what it finds is the same.
   */
  const remembering = (): ((p: Vec3Like) => Block | null) => {
    if (!buildHandsKnobs.floodMemo) return at;
    const read = new Map<string, Block | null>();
    return (p) => {
      const key = `${p.x},${p.y},${p.z}`;
      let b = read.get(key);
      if (b === undefined) {
        b = at(p);
        read.set(key, b);
      }
      return b;
    };
  };

  const reachableFrom = (start: Vec3, around: Vec3): Set<string> => {
    const at = remembering();
    const r = options.region;
    const lo = new Vec3(Math.min(start.x, around.x, r ? r.min.x : around.x) - 8, Math.min(start.y, around.y, r ? r.min.y : around.y) - 6, Math.min(start.z, around.z, r ? r.min.z : around.z) - 8);
    const hi = new Vec3(Math.max(start.x, around.x, r ? r.max.x : around.x) + 8, Math.max(start.y, around.y, r ? r.max.y : around.y) + 4, Math.max(start.z, around.z, r ? r.max.z : around.z) + 8);
    const within = (p: Vec3): boolean => p.x >= lo.x && p.y >= lo.y && p.z >= lo.z && p.x <= hi.x && p.y <= hi.y && p.z <= hi.z;
    const walkable = (p: Vec3): boolean => wayBlock(at(p)) && wayBlock(at(p.offset(0, 1, 0))) && holdsUp(at(p.offset(0, -1, 0)));
    const seen = new Set<string>([cellKey(start)]);
    const queue: Vec3[] = [start];
    for (let i = 0; i < queue.length && queue.length < 40_000; i++) {
      const c = queue[i];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (const rise of [0, 1, -1, -2, -3]) {
          const n = c.offset(dx, rise, dz);
          if (!within(n) || seen.has(cellKey(n)) || !walkable(n)) continue;
          if (rise === 1 && !passableBlock(at(c.offset(0, 2, 0)))) continue;
          if (rise < 0 && ![...Array(-rise).keys()].every((k) => passableBlock(at(new Vec3(n.x, n.y + 2 + k, n.z))))) continue;
          seen.add(cellKey(n));
          queue.push(n);
        }
      }
    }
    return seen;
  };

  /**
   * The cells the bot gets to from where it is by walking and swimming (w5c): the walk's steps, into
   * water and out of it, and in water a step to any cell beside, above or below that the body fits.
   * Whether the air lasts the way is the swim's to say when it goes (goUnderWater); a pond beyond a
   * shore is reached over the shore. Deeper than the walk's box: a lake's bed.
   */
  const swimReachableFrom = (start: Vec3, around: Vec3): Set<string> => {
    const at = remembering();
    const r = options.region;
    const lo = new Vec3(Math.min(start.x, around.x, r ? r.min.x : around.x) - 10, Math.min(start.y, around.y, r ? r.min.y : around.y) - 16, Math.min(start.z, around.z, r ? r.min.z : around.z) - 10);
    const hi = new Vec3(Math.max(start.x, around.x, r ? r.max.x : around.x) + 10, Math.max(start.y, around.y, r ? r.max.y : around.y) + 6, Math.max(start.z, around.z, r ? r.max.z : around.z) + 10);
    const within = (p: Vec3): boolean => p.x >= lo.x && p.y >= lo.y && p.z >= lo.z && p.x <= hi.x && p.y <= hi.y && p.z <= hi.z;
    const body = (p: Vec3): boolean => roomy(at(p)) && roomy(at(p.offset(0, 1, 0)));
    const ok = (p: Vec3): boolean => body(p) && (inWaterAt(p) || solidBlock(at(p.offset(0, -1, 0))));
    const seen = new Set<string>([cellKey(start)]);
    const queue: Vec3[] = [start];
    for (let i = 0; i < queue.length && queue.length < 60_000; i++) {
      const c = queue[i];
      const swimming = inWaterAt(c);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (const rise of [0, 1, -1, -2, -3]) {
          const n = c.offset(dx, rise, dz);
          if (!within(n) || seen.has(cellKey(n)) || !ok(n)) continue;
          if (rise === 1 && !swimming && !roomy(at(c.offset(0, 2, 0)))) continue;
          if (rise < 0 && ![...Array(-rise).keys()].every((k) => roomy(at(new Vec3(n.x, n.y + 2 + k, n.z))))) continue;
          seen.add(cellKey(n));
          queue.push(n);
        }
      }
      for (const dy of [1, -1]) {
        const n = c.offset(0, dy, 0);
        if (!within(n) || seen.has(cellKey(n)) || !ok(n) || !(swimming || inWaterAt(n))) continue;
        seen.add(cellKey(n));
        queue.push(n);
      }
    }
    return seen;
  };

  /** The cells of the next blocks to place (set by `place` for its block): what a column back up onto the build is worth. */
  let upcoming: Vec3[] = [];

  /**
   * The top of the build a spot up there is on: the cells walked to from it with steps of one up or
   * down (so walked back as well), on the build, not down to the ground.
   */
  const topNetwork = (start: Vec3): Vec3[] => {
    const r = options.region!;
    const walkable = (p: Vec3): boolean => passableBlock(at(p)) && passableBlock(at(p.offset(0, 1, 0))) && solidBlock(at(p.offset(0, -1, 0)));
    const within = (p: Vec3): boolean => p.x >= r.min.x - 2 && p.x <= r.max.x + 2 && p.z >= r.min.z - 2 && p.z <= r.max.z + 2 && p.y > r.min.y && p.y <= r.max.y + 2;
    const seen = new Set<string>([cellKey(start)]);
    const queue: Vec3[] = [start];
    for (let i = 0; i < queue.length && queue.length < 4000; i++) {
      const c = queue[i];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (const rise of [0, 1, -1]) {
          const n = c.offset(dx, rise, dz);
          if (!within(n) || seen.has(cellKey(n)) || !walkable(n)) continue;
          if (rise === 1 && !passableBlock(at(c.offset(0, 2, 0)))) continue;
          seen.add(cellKey(n));
          queue.push(n);
        }
      }
    }
    return queue;
  };

  /** Spots to stand on for a click on `point` of `face` of `ref`, best first. */
  const standsFor = (cell: Vec3, ref: Block, face: Face, points: Vec3[], need: LookNeed, keep: Set<string>, mayFill: (p: Vec3Like) => boolean, diag: Record<string, number> = {}, anyMount = false): Stand[] => {
    for (const k of ["inReach", "blocked", "noGround", "noHelper", "noWalk", "noMount", "noCredit", "unseen"]) diag[k] ??= 0;
    const out: Stand[] = [];
    const here = feetNow();
    let reach: Set<string> | null = null;
    /** Walked to from here: a spot itself, or a column's foot. */
    const walksTo = (p: Vec3): boolean => {
      reach ??= reachableFrom(here, cell);
      return reach.has(cellKey(p));
    };
    let swimReach: Set<string> | null = null;
    /** Walked and swum to (w5c): a spot in water, or any spot while the bot is in water. */
    const swimsTo = (p: Vec3): boolean => {
      swimReach ??= swimReachableFrom(here, cell);
      return swimReach.has(cellKey(p));
    };
    const fromWater = inWaterAt(here);
    type Mount = { base: Vec3; blocks: number; top: Vec3; cost: number };
    type Top = { mounts: Mount[]; credit: number };
    const tops = new Map<string, Top>();
    /**
     * Down on the ground with blocks high up to come: a spot on the build's top that no walk reaches
     * is reached by one column beside the build up to it, and the walk along the top. Worth it when
     * the next blocks are within reach from up there and want a column each from the ground.
     */
    // Down on the ground only: on its own column the bot reaches the next blocks from there, and the
    // column grows with the build (w2, the tower test: on its column, the column's own top taken for
    // the foot of a new one; the column taken down first, and then no way to that top).
    const riding = !!options.region && (upcoming.length > 0 || anyMount) && !upOnBuild() && !scaffold.under(here);
    const haveHelper = helperItem() !== null;
    const topOf = (spot: Vec3): Top => {
      const known = tops.get(cellKey(spot));
      if (known) return known;
      const cells = topNetwork(spot);
      const onTop = new Set(cells.map(cellKey));
      const mounts: Mount[] = [];
      for (const t of cells) {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const top = t.offset(dx, 0, dz);
          if (onTop.has(cellKey(top)) || keep.has(cellKey(top)) || keep.has(cellKey(top.offset(0, 1, 0)))) continue;
          if (!passableBlock(at(top)) || !passableBlock(at(top.offset(0, 1, 0)))) continue;
          let blocks = 0;
          let below = top.offset(0, -1, 0);
          while (!solidBlock(at(below))) {
            if (below.y <= MIN_Y || !passableBlock(at(below)) || !mayFill(below) || keep.has(cellKey(below))) {
              blocks = -1;
              break;
            }
            blocks++;
            below = below.offset(0, -1, 0);
          }
          if (!haveHelper || blocks < 1 || Math.abs(shapeTop(at(below)) - 1) > 0.01 || OPENS_ON_CLICK.some((p) => matchesName(p, at(below)?.name ?? ""))) continue;
          const base = below.offset(0, 1, 0);
          if (!walksTo(base)) continue;
          mounts.push({ base, blocks, top, cost: 1 + here.distanceTo(base) + blocks * CLIMB_COST + NEW_COLUMN_COST });
        }
      }
      // The next blocks up there that a column each would reach from the ground.
      const eyes = cells.map((c) => new Vec3(c.x + 0.5, c.y + EYE_HEIGHT, c.z + 0.5));
      const served = upcoming.filter((u) => u.y - here.y >= RIDE_HEIGHT && eyes.some((e) => e.distanceTo(u.offset(0.5, 0.5, 0.5)) <= REACH)).length;
      const top: Top = { mounts, credit: served * RIDE_CREDIT };
      for (const c of cells) tops.set(cellKey(c), top);
      return top;
    };
    let leaving: Set<string> | null = null;
    /**
     * Whether the bot can still walk out of the box from there once the block stands (from a
     * column's foot for a column: it comes down to it). A spot that walls it in is not refused: it
     * costs much more, and when it is the one way, the bot digs itself free afterwards (`escape`)
     * and the next pass puts back what it dug.
     */
    const canLeave = (base: Vec3): boolean => {
      if (!options.region || !overBox(base)) return true;
      leaving ??= leavingCells(keep);
      return leaving.has(cellKey(base));
    };
    const r = Math.ceil(REACH);
    for (let dy = -5; dy <= 2; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          const feet = cell.offset(dx, dy, dz);
          const head = feet.offset(0, 1, 0);
          if (keep.has(cellKey(feet)) || keep.has(cellKey(head))) continue;
          // w20: on a bottom slab the feet, and the eyes with them, are half a block lower than the cell.
          const sink = isLowStand(at(feet.offset(0, -1, 0))) ? 1 - LOW_STAND : 0;
          const eye = new Vec3(feet.x + 0.5, feet.y - sink + EYE_HEIGHT, feet.z + 0.5);
          const near = points.filter((p) => {
            const v = p.minus(eye);
            return v.norm() <= REACH && outside(eye, face, p) && looksRight(v, need);
          });
          if (near.length === 0) continue;
          diag.inReach++;
          // In water as well (w5c): standing on its bed or wading at its edge, never on a column in it
          // (the ground under the feet must be there: water is no cell for a helper's column).
          if (!roomy(at(feet)) || !roomy(at(head))) {
            diag.blocked++;
            continue;
          }
          const wading = inWaterAt(feet);
          // Ground under the feet, or a column of helpers down to ground through cells free for them.
          let climb = 0;
          let below = feet.offset(0, -1, 0);
          while (!solidBlock(at(below))) {
            // No column through water, nor through a seagrass on a bed (it is water to a pillar).
            if (below.y <= MIN_Y || !passableBlock(at(below)) || wet(at(below)) || !mayFill(below) || keep.has(cellKey(below))) {
              climb = -1;
              break;
            }
            climb++;
            below = below.offset(0, -1, 0);
          }
          if (climb < 0 || feet.y + 1 >= BUILD_LIMIT) {
            diag.noGround++;
            continue;
          }
          // No column without a helper block beyond what the build needs: its own blocks are not for
          // columns (w3: one cobblestone of a wall went into a column, and the wall came out one short).
          if (climb > 0 && !haveHelper) {
            diag.noHelper++;
            continue;
          }
          // Ground of full height only: on a trapdoor, a slab or a carpet the feet are lower than the
          // cell above it, so the eyes are not where the look was reckoned from, and the pathfinder
          // jumps for a cell it cannot stand in (w2: a look 3.7 degrees off, from a trapdoor).
          if (climb === 0 && sink === 0 && (Math.abs(shapeTop(at(below)) - 1) > 0.01 || !holdsUp(at(below)))) continue;
          // w24: nor a column's foot on a plate that holds nothing up.
          if (climb > 0 && !holdsUp(at(below))) continue;
          // w18: nor a column's foot on one (pillar.ts lowBlockUnderFeet): from a slab no jump gets a block under the
          // feet (the town hall's platform of slabs, (161, 64, 85): the column asked for there three times a pass).
          if (climb > 0 && pillarKnobs.lowBlockRule && shapeTop(at(below)) < PILLAR_FOOT_TOP) continue;
          // A column starts with a click on the block under the feet: a chest or a door there opens instead.
          if (climb > 0 && OPENS_ON_CLICK.some((p) => matchesName(p, at(below)?.name ?? ""))) continue;
          // Only where the bot can walk: the spot, or the foot of its column (on its own column's top, the column grows).
          const base = climb > 0 ? below.offset(0, 1, 0) : feet;
          // The first point of the face the eyes there see, nothing between (a ray along the edge of
          // a block beside it is blocked; another point of the face is not).
          const seen = (): Vec3 | null => near.find((p) => sees(eye, ref, face, p)) ?? null;
          if (!feet.equals(here) && !(wading || fromWater ? swimsTo(base) : walksTo(base))) {
            // Up on the build where no walk goes: by a column beside it, when that pays.
            if (climb > 0 || !riding || feet.y - here.y < 2 || wading) {
              diag.noWalk++;
              continue;
            }
            const top = topOf(feet);
            const mount = top.mounts.reduce<Mount | null>((best, m) => (!best || m.cost + m.top.distanceTo(feet) < best.cost + best.top.distanceTo(feet) ? m : best), null);
            if (!mount || (top.credit === 0 && !anyMount)) {
              if (!mount) diag.noMount++;
              else diag.noCredit++;
              continue;
            }
            const point = seen();
            if (!point) {
              diag.unseen++;
              continue;
            }
            out.push({ feet, point, climb: 0, cost: mount.cost + mount.top.distanceTo(feet) - top.credit, via: { base: mount.base, blocks: mount.blocks, top: mount.top } });
            continue;
          }
          const walledIn = !canLeave(climb > 0 ? below.offset(0, 1, 0) : feet);
          const onPerch = scaffold.on(feet) || (feet.equals(here) && climb === 0);
          const grows = climb > 0 && scaffold.top()?.equals(base) === true;
          // Up on the build (above its first layer) every block down to the spot, or to its column's foot, costs.
          const up = options.region ? here.y > options.region.min.y : false;
          const descent = up ? Math.max(0, here.y - (climb > 0 && !grows ? base.y : feet.y)) * DESCENT_COST : 0;
          const watery = wading ? (eyesWetAt(feet) ? UNDER_WATER_COST : WADE_COST) : 0;
          const cost = (onPerch ? 0 : 1 + feet.distanceTo(here)) + climb * CLIMB_COST + (climb > 0 && !grows ? NEW_COLUMN_COST : 0) + descent + watery + (walledIn ? WALLED_IN_COST : 0);
          const point = seen();
          if (!point) {
            diag.unseen++;
            continue;
          }
          out.push({ feet, point, climb, cost });
        }
      }
    }
    return out.sort((a, b) => a.cost - b.cost);
  };

  /** Whether eyes at `eye` see `point` on `face` of `ref`, nothing between. */
  const sees = (eye: Vec3, ref: Block, face: Face, point: Vec3): boolean => {
    const d = point.minus(eye);
    const dist = d.norm();
    const hit = bot.world.raycast(eye, d.scaled(1 / dist), dist + 0.02) as (Block & { face: number }) | null;
    return !!hit && hit.position.equals(ref.position) && hit.face === FACE_NUMBER[face];
  };

  /** A cell beside it (or it) open over a drop of two or more: an edge a step could go over. */
  const edgeNear = (c: Vec3): boolean => {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const n = c.offset(dx, 0, dz);
        if (passableBlock(at(n)) && !solidBlock(at(n.offset(0, -1, 0))) && !solidBlock(at(n.offset(0, -2, 0)))) return true;
      }
    }
    return false;
  };

  /**
   * One step to a cell beside the feet, as a player takes it up on a build: sneaking where an edge
   * is near (the game keeps a sneaking player from walking off a block); a step up as a jump from
   * standing, pushed forward only until it is over the block, so that it lands on it and not
   * beyond; a step down sneaking to the edge, then one push off it (w2: the pathfinder's walk
   * carried the bot off a wall one block wide, and four times off the top of a pillar three wide).
   */
  const carefulStep = async (target: Vec3): Promise<boolean> => {
    const from = feetNow();
    const rise = target.y - from.y;
    if (Math.abs(target.x - from.x) + Math.abs(target.z - from.z) !== 1 || Math.abs(rise) > 1) return false;
    const goal = new Vec3(target.x + 0.5, target.y, target.z + 0.5);
    const flat = (): number => Math.hypot(goal.x - bot.entity.position.x, goal.z - bot.entity.position.z);
    const still = (): boolean => Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.003;
    const aim = (): Promise<void> => bot.look(Math.atan2(-(goal.x - bot.entity.position.x), -(goal.z - bot.entity.position.z)), 0, true);
    /**
     * Forward toward the goal's middle, aimed again every tick, until within `near` of it, past it
     * (the distance grows again), or out of time (w2, the house: a step that missed the middle by a
     * little walked on for its whole timeout, 11 blocks across the house).
     */
    const push = async (near: number, ms: number): Promise<void> => {
      const end = Date.now() + ms;
      let best = flat();
      bot.setControlState("forward", true);
      while (Date.now() < end && flat() > near) {
        await aim();
        await bot.waitForTicks(1);
        const d = flat();
        if (d > best + 0.1) break;
        best = Math.min(best, d);
      }
      bot.setControlState("forward", false);
    };
    stopNavigation(bot);
    await centre(from);
    await aim();
    try {
      if (rise === 1) {
        bot.setControlState("jump", true);
        bot.setControlState("forward", true);
        await waitFor(ctx, () => !bot.entity.onGround, 500, 10);
        bot.setControlState("jump", false);
        // In the air: pushed until over the block, so the push does not carry it beyond.
        await waitFor(ctx, () => flat() <= 0.45 || (bot.entity.onGround && bot.entity.position.y > from.y + 0.9), 800, 10);
        bot.setControlState("forward", false);
        await waitFor(ctx, () => bot.entity.onGround, 1200, 10);
        // Landed at the block's near edge (w2, the tower test: then taken for not there, and off it):
        // on to its middle, sneaking.
        if (flat() > 0.3 && bot.entity.position.y > from.y + 0.9) {
          bot.setControlState("sneak", true);
          await push(0.3, 1500);
        }
      } else if (rise === -1) {
        bot.setControlState("sneak", true);
        bot.setControlState("forward", true);
        await sleep(ctx, 150);
        await waitFor(ctx, () => still(), 1500, 10);
        // At the edge, over the lower cell already but still on the edge of the block (w2: the push
        // stopped there, near the goal's middle, and the step was taken for missed): pushed until it
        // drops.
        bot.setControlState("sneak", false);
        await waitFor(ctx, () => !bot.entity.onGround || bot.entity.position.y < from.y - 0.3, 700, 10);
        bot.setControlState("forward", false);
        await waitFor(ctx, () => bot.entity.onGround && bot.entity.position.y < from.y - 0.5, 1200, 10);
      } else {
        const sneaking = edgeNear(from) || edgeNear(target);
        bot.setControlState("sneak", sneaking);
        await push(0.25, sneaking ? 2000 : 800);
      }
    } finally {
      for (const control of ["forward", "jump", "sneak"] as const) bot.setControlState(control, false);
    }
    // There when standing over the target cell at its height (its middle is reached by centre).
    const p = bot.entity.position;
    const there = Math.floor(p.x) === target.x && Math.floor(p.z) === target.z && Math.abs(p.y - target.y) < 0.6 && bot.entity.onGround;
    if (!there) {
      log("careful_step_missed", { rise, to: xyz(target), at: [p.x, p.y, p.z].map((n) => Math.round(n * 100) / 100), onGround: bot.entity.onGround, goalDistance: Math.round(flat() * 100) / 100 });
      return false;
    }
    await centre(target);
    return true;
  };

  /**
   * Level cells in a row at walking pace, steered every tick to the next cell's middle, so the bot
   * stays over the cells (a turn overshoots by a fifth of a block, a fall needs eight tenths); it
   * stops at the last one (w2, the house: cell by cell and sneaking, a walk across the roof took
   * 20 s). False when it left the row's height (slipped) or did not get there in time.
   */
  const levelRun = async (cells: Vec3[]): Promise<boolean> => {
    const y = cells[0].y;
    const end = Date.now() + 1200 + 700 * cells.length;
    stopNavigation(bot);
    bot.setControlState("sneak", false);
    let i = 0;
    try {
      bot.setControlState("forward", true);
      while (i < cells.length && Date.now() < end) {
        const p = bot.entity.position;
        const gx = cells[i].x + 0.5;
        const gz = cells[i].z + 0.5;
        const last = i === cells.length - 1;
        if (Math.hypot(gx - p.x, gz - p.z) <= (last ? 0.25 : 0.4)) {
          i++;
          continue;
        }
        if (p.y < y - 0.6) return false;
        await bot.look(Math.atan2(-(gx - p.x), -(gz - p.z)), 0, true);
        await bot.waitForTicks(1);
      }
    } finally {
      bot.setControlState("forward", false);
    }
    await waitFor(ctx, () => Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.01, 600, 25);
    return i >= cells.length && feetNow().equals(cells[cells.length - 1]);
  };

  /**
   * Up on the build or on a column: a walk over the build's top cell by cell (steps of one up or
   * down), each taken carefully. Null when no such way leads there (the pathfinder then walks);
   * false when a step did not come off (the bot may have slipped: the caller plans again).
   */
  const walkCarefully = async (target: Vec3): Promise<boolean | null> => {
    const start = feetNow();
    if (start.equals(target)) return true;
    if (!options.region || !(upOnBuild() || scaffold.under(start))) return null;
    const r = options.region;
    const within = (p: Vec3): boolean => p.x >= r.min.x - 3 && p.x <= r.max.x + 3 && p.z >= r.min.z - 3 && p.z <= r.max.z + 3 && p.y >= r.min.y && p.y <= r.max.y + 3;
    const walkable = (p: Vec3): boolean => passableBlock(at(p)) && passableBlock(at(p.offset(0, 1, 0))) && solidBlock(at(p.offset(0, -1, 0)));
    const prev = new Map<string, Vec3 | null>([[cellKey(start), null]]);
    const queue: Vec3[] = [start];
    for (let i = 0; i < queue.length && queue.length < 4000 && !prev.has(cellKey(target)); i++) {
      const c = queue[i];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (const rise of [0, 1, -1]) {
          const n = c.offset(dx, rise, dz);
          if (!within(n) || prev.has(cellKey(n)) || !walkable(n)) continue;
          if (rise === 1 && !passableBlock(at(c.offset(0, 2, 0)))) continue;
          if (rise === -1 && !passableBlock(at(n.offset(0, 2, 0)))) continue;
          prev.set(cellKey(n), c);
          queue.push(n);
        }
      }
    }
    if (!prev.has(cellKey(target))) return null;
    const path: Vec3[] = [];
    for (let p: Vec3 | null = target; p && !p.equals(start); p = prev.get(cellKey(p)) ?? null) path.unshift(p);
    // No edge anywhere along it (a floor, a wide roof): the pathfinder's walk is safe there, and faster.
    if (!edgeNear(start) && !path.some(edgeNear)) return null;
    for (let i = 0; i < path.length; ) {
      await gate();
      const before = feetNow();
      // Level cells in a row, walked in one go; a step up or down, on its own.
      let n = 0;
      while (i + n < path.length && path[i + n].y === (n === 0 ? before.y : path[i + n - 1].y)) n++;
      let done: boolean;
      if (n > 0) {
        done = await levelRun(path.slice(i, i + n));
        if (done) {
          i += n;
          continue;
        }
      } else {
        done = await carefulStep(path[i]);
        if (!done && feetNow().equals(before)) done = await carefulStep(path[i]);
        if (done) {
          i++;
          continue;
        }
      }
      const stayed = feetNow().equals(before);
      log("careful_step_failed", { from: xyz(before), to: xyz(path[i]), now: xyz(feetNow()), target: xyz(target) });
      // Still where it was: the pathfinder walks on from there; slipped elsewhere: planned again.
      return stayed ? null : false;
    }
    await centre(target);
    return true;
  };

  /** A walk that may find no way: false then (the pathfinder may neither dig into the build nor place). */
  const walkTo = async (target: Vec3, timeoutMs: number): Promise<boolean> => {
    if (feetNow().equals(target)) return true;
    const careful = await walkCarefully(target);
    if (careful !== null) return careful && feetNow().equals(target);
    try {
      await runGoal(ctx, goalAt(target), timeoutMs, `walk to (${target.x}, ${target.y}, ${target.z}) up on the build`);
      return feetNow().equals(target);
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      return false;
    }
  };

  /**
   * Walks onto the spot (or builds a column to it); the look is checked again from where the bot
   * then is. Up on the column, a spot on the build is walked to from up there (along a wall it
   * raises), and a column that has to go higher grows from its top; anything else, the bot comes
   * down the column first.
   */
  const goStand = async (stand: Stand): Promise<void> => {
    if (feetNow().equals(stand.feet)) return;
    await gate();
    if (stand.via) {
      // Back up onto the build: a column beside it to its top, and along the top to the spot. The
      // column stays the way down, and grows if the bot rides the build on up.
      const { base: foot, blocks, top } = stand.via;
      // A column of its own: one the bot is not on stands until the end of the pass.
      if (scaffold.active) scaffold.retire();
      if (!feetNow().equals(foot)) {
        await runGoal(ctx, goalAt(foot), defaultNavTimeout(bot.entity.position.distanceTo(foot)), `walk to (${foot.x}, ${foot.y}, ${foot.z}) to go up onto the build`);
      }
      log("mount", { base: xyz(foot), blocks, top: xyz(top), onto: xyz(stand.feet) });
      await climb(foot, blocks);
      if (!(await walkTo(stand.feet, 10_000))) throw new ActionError("failed", `from the column at (${foot.x}, ${foot.y}, ${foot.z}) no walk onto the build to (${stand.feet.x}, ${stand.feet.y}, ${stand.feet.z})`);
      await centre(stand.feet);
      return;
    }
    const base = stand.feet.offset(0, -stand.climb, 0);
    if (scaffold.active) {
      // Riding the wall up: the column grows with the bot, so that its top is never more than a
      // step below where it works (w2, the wall test: the bot ended 6 above its column, which then
      // could be reached and taken down from nowhere). Walked back onto, grown to the spot's height.
      const below = scaffold.top()!;
      // Only beside its column: far off on the build (w2, the house: 14 blocks away on the upper
      // floor) the bot does not walk back to grow it, and the column stays as it is.
      const here = feetNow();
      const nearColumn = Math.hypot(here.x - below.x, here.z - below.z) <= 6;
      if (stand.climb === 0 && stand.feet.y > below.y + 2 && nearColumn && (await walkTo(below, 8000))) {
        try {
          await climb(below, stand.feet.y - below.y);
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          // Blocked above the column: the bot works on without it, and comes down another way.
        }
      }
      const top = scaffold.top()!;
      const grows = stand.climb > 0 && base.equals(top);
      // Up here only: a spot no lower than one below the column's top. Lower, the bot comes down the
      // column rather than jump off it (and leave it standing where it cannot be reached).
      const upHere = stand.climb === 0 && stand.feet.y >= top.y - 1;
      if ((upHere || grows) && (await walkTo(grows ? top : stand.feet, 8000))) {
        if (grows) await climb(base, stand.climb);
        await centre(stand.feet);
        return;
      }
      // Off its column, on the build, with a walk from here to the spot (the spots are those a walk
      // from here reaches): the column stays standing until the end of the pass, and the bot does
      // not go back to it and down (w2, the house: from down there the spot was out of reach).
      if (!nearColumn && !scaffold.on(feetNow()) && (feetNow().equals(base) || (await walkTo(base, 10_000)))) {
        scaffold.retire();
        if (stand.climb > 0) await climb(base, stand.climb);
        await centre(stand.feet);
        return;
      }
      await scaffold.down();
    }
    // Under water at either end (w5c): the swim, with its air, and never a tunnel; a pond beyond a
    // shore over the shore (src/body/swim.ts). Wading is walked, and swum if the walk finds no way.
    if (stand.climb === 0 && !feetNow().equals(stand.feet) && (eyesWetAt(stand.feet) || eyesInWater(bot))) {
      await swimTo(stand.feet);
      await centre(stand.feet);
      return;
    }
    if (!feetNow().equals(base) && (await walkCarefully(base)) !== true) {
      try {
        await runGoal(ctx, goalAt(base), defaultNavTimeout(bot.entity.position.distanceTo(base)), `walk to (${base.x}, ${base.y}, ${base.z}) to place a block of the build`);
      } catch (error) {
        // The bot itself in water too (the windows merge: afloat in w5d's stream three deep, the eyes
        // over the surface, every walk to the bank "no path"): the swim to the spot, as the line's
        // goTo swims when its walk finds no way out of the water (4o).
        if (!(error instanceof ActionError) || error.code === "aborted" || stand.climb > 0 || !(inWaterAt(stand.feet) || inWaterAt(feetNow()))) throw error;
        await swimTo(stand.feet);
      }
    }
    if (stand.climb > 0) await climb(base, stand.climb);
    await centre(stand.feet);
  };

  /** To a spot by the swim (w5c): `way: "swim"`, so a target it cannot swim to throws, and no tunnel is dug for it. */
  const swimTo = async (feet: Vec3): Promise<void> => {
    stopNavigation(bot);
    log("swim", { from: xyz(feetNow()), to: xyz(feet), eyesWet: eyesWetAt(feet), air: bot.oxygenLevel ?? null });
    await goUnderWater(ctx, { x: feet.x + 0.5, y: feet.y, z: feet.z + 0.5 }, { range: 0, way: "swim", timeoutMs: 90_000 });
  };

  /**
   * Before a click or a dig with the eyes in water (w5c): the air for the work and the way up after
   * it. With doors carried, a door's breath on the spot when short (readyToWorkUnderWater, which
   * also gets the bot onto the floor first); in open water without one, up for a full breath, and
   * false: the caller goes back to its spot. Under a ceiling the air reflex and its pockets serve.
   */
  const airFor = async (seconds: number): Promise<boolean> => {
    if (!eyesInWater(bot)) return true;
    await readyToWorkUnderWater(ctx, () => seconds);
    const up = secondsToAir(bot);
    if (up === null || airSeconds(bot.oxygenLevel ?? 20) - 1 >= seconds + up + 1) return true;
    log("breath_up", { feet: xyz(feetNow()), air: bot.oxygenLevel ?? null, up: Math.round(up * 10) / 10 });
    stopNavigation(bot);
    bot.setControlState("jump", true);
    try {
      await waitFor(ctx, () => !eyesInWater(bot), 10_000, 50);
      await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 19, 6000, 100);
    } finally {
      bot.setControlState("jump", false);
    }
    return false;
  };

  /** Up a column of helper blocks from `base` (a column already there grows by them). */
  const climb = async (base: Vec3, blocks: number): Promise<void> => {
    // From the top of a column left standing, that column again; from anywhere else but the top of
    // the column it climbed, a new column, the old one left standing.
    if (!scaffold.top()?.equals(base) && !scaffold.resume(base) && scaffold.active) scaffold.retire();
    await centre(base);
    log("climb", { base: xyz(base), blocks, helper: helperItem(), feet: xyz(feetNow()), column: scaffold.cells.length });
    try {
      // The body's pillar goes 30 at a time: as many as it takes.
      let placed = 0;
      while (placed < blocks) {
        preferPillarBlock(bot, helperItem());
        const result = await pillar(ctx, Math.min(PILLAR_STEP, blocks - placed));
        for (let i = 0; i < result.placed; i++) {
          scaffold.cells.push(base.offset(0, placed + i, 0));
          ownCells.add(cellKey(base.offset(0, placed + i, 0)));
        }
        placed += result.placed;
        if (result.placed === 0) break;
      }
      if (placed !== blocks) throw new ActionError("failed", `the column to stand on got ${placed} of ${blocks} blocks`);
    } catch (error) {
      // A column cut short is still a column: whatever stands of it in its cells is the scaffold's to take down.
      for (let i = 0; i < blocks; i++) {
        const c = base.offset(0, i, 0);
        if (!scaffold.cells.some((s) => s.equals(c)) && solidBlock(at(c))) scaffold.cells.push(c);
      }
      log("climb_failed", { base: xyz(base), standing: scaffold.cells.length, why: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  };

  /** Steps onto the middle of its cell, sneaking (so it does not step off a column), where the look is reckoned from. */
  const centre = async (feet: Vec3): Promise<void> => {
    const target = new Vec3(feet.x + 0.5, bot.entity.position.y, feet.z + 0.5);
    if (Math.hypot(bot.entity.position.x - target.x, bot.entity.position.z - target.z) < 0.15) return;
    stopNavigation(bot);
    await bot.look(Math.atan2(-(target.x - bot.entity.position.x), -(target.z - bot.entity.position.z)), 0, true);
    bot.setControlState("sneak", true);
    bot.setControlState("forward", true);
    try {
      await waitFor(ctx, () => Math.hypot(bot.entity.position.x - target.x, bot.entity.position.z - target.z) < 0.15, 1500, 10);
    } finally {
      bot.setControlState("forward", false);
      bot.setControlState("sneak", false);
    }
    await sleep(ctx, 100);
  };

  /**
   * One click with `item` on `point` of `face` of `ref`; returns once the cell changed, or after
   * 2.5 s. "refused": no click made, the bot no longer where its look was worked out (a fight moved it).
   */
  const click = async (item: string, ref: Block, face: Face, point: Vec3, cell: Vec3): Promise<BlockState | null | "refused"> => {
    const before = formatBlockState(stateOf(at(cell)) ?? { name: "air", properties: {} });
    const had = inventoryCount(bot, item);
    let lookAngle = 180;
    let clickDistance = Number.NaN;
    let clickFeet: Vec3 | null = null;
    let refused = false;
    await gate();
    await ctx.hand.run(async () => {
      await equip(item);
      stopNavigation(bot);
      const sneak = OPENS_ON_CLICK.some((p) => matchesName(p, ref.name));
      if (sneak) {
        bot.setControlState("sneak", true);
        await sleep(ctx, 150);
      }
      try {
        // Still first, then aim: a bot that slides on after its walk moves its eyes off the point
        // it looked at (w2: looks 2 to 5 degrees off, refused). Aimed again if it still drifted.
        await waitFor(ctx, () => Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.005 && bot.entity.onGround, 800, 25);
        for (let aim = 0; aim < 3; aim++) {
          await bot.lookAt(point, true);
          await bot.waitForTicks(1);
          lookAngle = angleTo(point);
          if (lookAngle <= MAX_LOOK_ANGLE / 2) break;
        }
        // Where a player clicks is where the crosshair is: the look is measured against the point,
        // and a click off it is not made.
        if (lookAngle > MAX_LOOK_ANGLE) throw new ActionError("cannot_place", `the look is ${lookAngle.toFixed(1)}° off the point to click; not clicking where the bot does not look`);
        const place = (bot as unknown as { _genericPlace: (b: Block, f: Vec3, o: Record<string, unknown>) => Promise<unknown> })._genericPlace;
        // Without forceLook "ignore": the click itself looks at its point once more.
        // Measured at the click: a fight may knock the bot back while the hands wait for the block
        // (w2, the zombie test: 4.85 measured after it, from where a hit had put the bot).
        clickDistance = point.distanceTo(eyesOf(bot));
        // A player's reach is 4.5, measured here, not only by the body's rule (w2, the house: 4.51).
        if (clickDistance > 4.5) throw new ActionError("cannot_place", `the point is ${clickDistance.toFixed(2)} from the eyes, beyond the 4.5 a player reaches`);
        clickFeet = feetNow();
        await place(ref, v3(DIRS[face]), { delta: point.minus(ref.position), forceLook: true, swingArm: "right" });
      } catch (error) {
        // The body's rule refused the click (a hit knocked the bot back, the face out of reach or
        // sight now): no click was made; the caller plans again from where the bot is.
        if (!(error instanceof ActionError) || error.code !== "cannot_place") throw error;
        log("click_refused", { cell: xyz(cell), why: error.message });
        refused = true;
      } finally {
        if (sneak) bot.setControlState("sneak", false);
      }
    });
    if (refused) return "refused";
    // A click places a block: water or lava flowing in the cell (its level going up and down) or
    // running off to air is not what the click did, and is no answer (6u: undo.itest, a cell of
    // flowing water read as "got water[level=4]" before the server's stone came, then "got air";
    // each time the stone the server had placed was dug as a wrong one, and the undo ran out of
    // stone, which a dig gives back as cobblestone).
    const changed = await waitFor(ctx, () => {
      const s = stateOf(at(cell));
      return s && formatBlockState(s) !== before && !isLiquid(s) && !isAir(s) ? s : null;
    }, 2500, 50);
    if (changed) {
      // The hands' own block now: dug again (a wrong click, a helper) it is no way dug (w5c).
      ownCells.add(cellKey(cell));
      await waitFor(ctx, () => inventoryCount(bot, item) < had, 1500, 50);
    }
    log("click", { item, cell: xyz(cell), against: xyz(ref.position), face, point: [point.x, point.y, point.z].map((n) => Math.round(n * 100) / 100), feet: xyz(clickFeet ?? feetNow()), lookAngle: Math.round(lookAngle * 100) / 100, distance: Math.round(clickDistance * 100) / 100, got: changed ? formatBlockState(changed, { namespaced: false }) : null });
    return changed;
  };

  /** Onto the spot, then the look and the sight once more from where the bot really is. */
  /**
   * shaft1 (the beach village, 2026-12-08): out of the water onto dry land when neither the walk nor the swim leads from
   * it to a spot on land, as goTo's walk gets out (swim.ts outOfWater: up and over a bank, a step set or dug, out of a
   * flooded pit by its lid and its water's top). Leo's builder stood in the water of a pit its own walk had dug, 6.5
   * minutes long: the hands only swam to their spots, each one on the land ("cannot swim there: no way through the water
   * to there", 85 spots), and he drowned there. True when it is out. Where no way out was found, not asked again from
   * that cell for half a minute (a pass asks for a hundred spots).
   * Out of the water is a dry step in the pit's wall, not yet the land: from there the walk toward the spot, with its
   * own digs and its tower, as goTo's walk goes on (to the hands' own reckoning no spot is reached from a pit: it digs
   * nothing). What is dug on this way stays dug: put back, it would be put back from in the pit (Leo's builder went
   * down into the pit again after his respawn to put back the stair its walk had dug).
   */
  let noWayOut: { cell: string; at: number } | null = null;
  const outOntoLand = async (toward: Vec3): Promise<boolean> => {
    if (!buildHandsKnobs.outOfWater || inWaterAt(toward) || !boxInWater((p) => bot.blockAt(p), bot.entity.position)) return false;
    const here = cellKey(feetNow());
    if (noWayOut && noWayOut.cell === here && Date.now() - noWayOut.at < 30_000) return false;
    stopNavigation(bot);
    let out: string | null = null;
    let walked = "";
    gettingOut = true;
    try {
      out = await outOfWater(ctx, { x: toward.x + 0.5, y: toward.y, z: toward.z + 0.5 });
      if (out) {
        try {
          await runGoal(ctx, new goals.GoalNear(toward.x, toward.y, toward.z, 4), 45_000, `walk out of the pit toward (${toward.x}, ${toward.y}, ${toward.z})`);
          walked = "walked on to the land";
        } catch (error) {
          if (!(error instanceof ActionError) || error.code === "aborted") throw error;
          walked = `no walk on from there: ${error.message}`;
        }
      }
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    } finally {
      gettingOut = false;
    }
    log("out_of_water", { from: here, toward: xyz(toward), out, walked, feet: xyz(feetNow()) });
    noWayOut = out ? null : { cell: here, at: Date.now() };
    return out !== null;
  };

  const arrive = async (stand: Stand, cell: Vec3, ref: Block, face: Face, point: Vec3, need: LookNeed): Promise<boolean> => {
    log("stand", { cell: xyz(cell), against: xyz(ref.position), face, feet: xyz(stand.feet), climb: stand.climb, cost: Math.round(stand.cost * 10) / 10 });
    try {
      await goStand(stand);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted" || error.code === "missing_item") throw error;
      log("stand_unreached", { feet: xyz(stand.feet), why: error.message });
      // Up on the build with no walk to the spot: down first (a walk out, a drop with the bucket);
      // in water with the spot on land: out of the water first (shaft1); walled in by the build: dug
      // free (the next pass puts it back). Then once more from there.
      if (upOnBuild()) await comeDown();
      else if (!(await outOntoLand(stand.feet))) {
        if (walledIn()) await escape();
        else return false;
      }
      try {
        await goStand(stand);
      } catch (again) {
        if (!(again instanceof ActionError) || again.code === "aborted" || again.code === "missing_item") throw again;
        return false;
      }
    }
    // Under water: the air for the click and the way up; after a breath, down to the spot again (w5c).
    if (eyesInWater(bot) && !(await airFor(UNDER_WATER_WORK_S))) {
      try {
        await goStand(stand);
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted" || error.code === "missing_item") throw error;
        log("stand_unreached", { feet: xyz(stand.feet), why: error.message });
        return false;
      }
    }
    const v = point.minus(eyesOf(bot));
    return v.norm() <= 4.5 && looksRight(v, need) && sees(eyesOf(bot), ref, face, point);
  };

  /**
   * Spots to dig a block without a shape from (a plant: seagrass, kelp, grass), for which the stand
   * search finds none: it reads the faces of a block's shape, and a plant has none (w5c's pond
   * test: seagrass on a bed had no spot, and the fallback walk refused at the ridge). Any spot
   * whose eyes see it within reach as mine sees it (blockSight: its middle), on ground, walked or
   * swum to; dry first, as for a click.
   */
  const digSpots = (cell: Vec3, keep: Set<string>): Stand[] => {
    const here = feetNow();
    const fromWater = inWaterAt(here);
    let walk: Set<string> | null = null;
    let swim: Set<string> | null = null;
    const out: Stand[] = [];
    const middle = cell.offset(0.5, 0.5, 0.5);
    for (let dy = -5; dy <= 2; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        for (let dz = -4; dz <= 4; dz++) {
          const feet = cell.offset(dx, dy, dz);
          const head = feet.offset(0, 1, 0);
          if (feet.equals(cell) || head.equals(cell) || keep.has(cellKey(feet)) || keep.has(cellKey(head))) continue;
          if (!roomy(at(feet)) || !roomy(at(head)) || !solidBlock(at(feet.offset(0, -1, 0))) || Math.abs(shapeTop(at(feet.offset(0, -1, 0))) - 1) > 0.01) continue;
          const eye = eyeAt(feet);
          if (eye.distanceTo(middle) > REACH || !("sight" in blockSight(bot.world, eye, cell))) continue;
          const wading = inWaterAt(feet);
          if (!feet.equals(here)) {
            if (wading || fromWater) {
              swim ??= swimReachableFrom(here, cell);
              if (!swim.has(cellKey(feet))) continue;
            } else {
              walk ??= reachableFrom(here, cell);
              if (!walk.has(cellKey(feet))) continue;
            }
          }
          const cost = (feet.equals(here) ? 0 : 1 + feet.distanceTo(here)) + (wading ? (eyesWetAt(feet) ? UNDER_WATER_COST : WADE_COST) : 0);
          out.push({ feet, point: middle, climb: 0, cost });
        }
      }
    }
    return out.sort((a, b) => a.cost - b.cost);
  };

  /** A spot from which a click on that face is right, walked to: the point to click from there, or null when there is none. */
  const reachFor = async (cell: Vec3, ref: Block, face: Face, points: Vec3[], need: LookNeed, keep: Set<string>, mayFill: (p: Vec3Like) => boolean, anyMount = false): Promise<Vec3 | null> => {
    for (const stand of standsFor(cell, ref, face, points, need, keep, mayFill, {}, anyMount).slice(0, 40)) {
      if (await arrive(stand, cell, ref, face, stand.point, need)) return stand.point;
    }
    return null;
  };

  /**
   * w20 (the village's town hall, 2026-11-30): a cell of the build with a block on every side has no face a player
   * sees. The hall's wall went up while its cobblestone ran short, and one cell of its foot stayed open under the
   * planks, (160, 63, 86): the floor north of it, the wall over it, the bank's sand south of it, "no spot to stand
   * on" in every pass. A player takes the ground beside the wall away, sets the block and puts the ground back.
   * So: the ground beside the cell and outside the build (never a block of the build), from its top down to the
   * cell's height, dug as a way is dug: each on the list of what the way dug, put back at the build's end
   * (putBack). True when the cell has an open side then.
   */
  const openEnclosed = async (cell: Vec3, keep: Set<string>, mayFill: (p: Vec3Like) => boolean): Promise<boolean> => {
    const shut = (["up", "down", "north", "east", "south", "west"] as Face[]).every((f) => solidBlock(at(cell.plus(v3(DIRS[f])))));
    if (!shut || !options.region) return false;
    const ground = (c: Vec3): boolean => {
      const b = at(c);
      return !!b && solidBlock(b) && GROUND_LIKE.test(b.name) && !inside(c) && !ownCells.has(cellKey(c)) && !placedCells.has(cellKey(c));
    };
    for (const side of ["north", "east", "south", "west"] as Face[]) {
      const beside = cell.plus(v3(DIRS[side]));
      if (!ground(beside)) continue;
      // What lies on it, as far as it is ground too: three at most, and open air over that.
      const column = [beside];
      while (column.length < 4 && ground(column[column.length - 1].offset(0, 1, 0))) column.push(column[column.length - 1].offset(0, 1, 0));
      if (column.length === 4 || !roomy(at(column[column.length - 1].offset(0, 1, 0)))) continue;
      log("open_enclosed", { cell: xyz(cell), side, dig: column.map(xyz) });
      try {
        for (const c of column.reverse()) {
          // Sand over it comes down into the cell just dug: dug again until it is open.
          for (let n = 0; n < 4 && solidBlock(at(c)); n++) await digOnly(c, keep, mayFill);
          if (solidBlock(at(c))) return false;
        }
        return true;
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        log("open_enclosed_failed", { cell: xyz(cell), side, why: error instanceof Error ? error.message : String(error) });
        return false;
      }
    }
    return false;
  };

  /**
   * Digs this block and no other: first to a spot from which the eyes see it, so the dig does not
   * tunnel to it through a block of the build (mc.mine digs what is between the eyes and its block).
   */
  const digOnly = async (cell: Vec3, keep: Set<string>, mayFill: (p: Vec3Like) => boolean, breaths = 0): Promise<void> => {
    const block = at(cell);
    log("dig", { cell: xyz(cell), there: block ? formatBlockState(stateOf(block)!, { namespaced: false }) : null, tool: block ? fastestTool(bot, block) : null });
    if (!block || isAir(stateOf(block)!)) return;
    await gate();
    if (scaffold.active && !scaffold.on(feetNow())) {
      // Up on the build off its column (gone along the top to dig there): the column stands until
      // the pass's end, as for placing (w2d, an undo's roof: one column up and down again for every
      // block, 12 s a block).
      if (upOnBuild()) scaffold.retire();
      else await scaffold.down();
    }
    // Seen as mc.mine sees it (blockSight: a face point within reach), not only as a click's spot
    // sees a face: else mine digs what lies between (w2b, a pond's dirt ring dug through from the
    // start, its water out over the floor).
    const clear = (): boolean => "sight" in blockSight(bot.world, eyesOf(bot), cell);
    if (!clear()) {
      // A spot that sees one of its open faces; with none, one up on the build, for this block alone
      // (w2, the house: the last helper at its ridge, dug in a pass of its own, had no way up).
      // Only spots from whose eyes mine will see it too, tried before anything is walked.
      let reached = false;
      for (const anyMount of [false, true]) {
        for (const face of ["up", "north", "east", "south", "west", "down"] as Face[]) {
          const beside = cell.plus(v3(DIRS[face]));
          // A face open to water is seen too (w5c run 5: seagrass on a lake's bed has water on every
          // side, and with air only no face of it counted, so no spot to dig it from).
          if (!roomy(at(beside))) continue;
          const points = pointsOn(block, face);
          if (points.length === 0) continue;
          const stands = standsFor(beside, block, face, points, {}, keep, mayFill, {}, anyMount)
            .filter((s) => "sight" in blockSight(bot.world, eyeAt(s.feet), cell))
            .slice(0, 20);
          for (const stand of stands) {
            if ((await arrive(stand, beside, block, face, stand.point, {})) && clear()) {
              reached = true;
              break;
            }
          }
          if (reached) break;
        }
        if (reached) break;
      }
      // A block without a shape (a plant): a spot that sees its middle (w5c).
      if (!reached && !clear() && (block.shapes ?? []).length === 0) {
        for (const stand of digSpots(cell, keep).slice(0, 12)) {
          log("stand", { cell: xyz(cell), feet: xyz(stand.feet), climb: 0, cost: Math.round(stand.cost * 10) / 10, for: "dig" });
          try {
            await goStand(stand);
          } catch (error) {
            if (!(error instanceof ActionError) || error.code === "aborted") throw error;
            log("stand_unreached", { feet: xyz(stand.feet), why: error.message });
            continue;
          }
          if (clear()) break;
        }
      }
      // A spot whose face point was just beyond the reach mine measures: nearer. To a block in water
      // by walking only: the pathfinder's digging went down through the shore and under the lake's
      // bed toward a seagrass (w5c's lake test, as in run 5), which no dry way reaches.
      if (!clear()) {
        const canDig = movements?.canDig;
        if (movements && wetAround(cell)) movements.canDig = false;
        try {
          await goWithinReach(ctx, cell, `get within reach of the ${block.name} to dig`);
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
        } finally {
          if (movements && canDig !== undefined) movements.canDig = canDig;
        }
      }
    }
    // Never through a block that holds water or lava back: mine digs what lies between the eyes and
    // the block, and one of those dug lets the liquid out.
    if (!clear()) {
      const wall = linePast(eyesOf(bot), cell).find((p) => holdsLiquidBack(p));
      if (wall) {
        log("dig_refused", { cell: xyz(cell), behind: xyz(wall), blocker: at(wall)?.name, feet: xyz(feetNow()) });
        throw new ActionError("cannot_dig", `the ${block.name} at (${cell.x}, ${cell.y}, ${cell.z}) is seen only through the ${at(wall)?.name} at (${wall.x}, ${wall.y}, ${wall.z}), which holds water back`);
      }
      // In water and still out of sight or reach: said, not dug to (mine's own way would tunnel).
      if (wetAround(cell)) throw new ActionError("cannot_dig", `the ${block.name} at (${cell.x}, ${cell.y}, ${cell.z}) is in water, and no spot in it or on its shore saw it within reach`);
    }
    // With the eyes in water: the air for the dig and the way up first (w5c). After a breath at the
    // surface, to the block again (twice at most; then the air reflex is the guard).
    if (eyesInWater(bot) && breaths < 2) {
      const now = at(cell);
      const seconds = now ? bot.digTime(now) / 1000 : 0;
      if (!(await airFor(seconds + 1))) return digOnly(cell, keep, mayFill, breaths + 1);
      // In water the bot drifts (onto the floor, the current): still in reach and in sight, or to a spot again.
      if (!clear()) return digOnly(cell, keep, mayFill, breaths + 1);
    }
    // Beside water its drop falls into the water, and mine's pick-up swims after it, opening the
    // wall between (w2b: a pond's ring dug from outside, its water out over the floor). Left for
    // the pass end's gathering, which leaves drops in water alone.
    const known = itemEntityIds(bot);
    digTarget = cellKey(cell);
    try {
      await mineFast(ctx, cell, { allowNoDrop: true, pickUp: false });
    } finally {
      digTarget = null;
    }
    if (!holdsLiquidBack(cell)) await pickUpWalking(cell.offset(0.5, 0.5, 0.5), known);
  };

  /** The solid cells a line from the eyes to the cell's middle passes, the cell itself left out. */
  const linePast = (eye: Vec3, cell: Vec3): Vec3[] => {
    const to = cell.offset(0.5, 0.5, 0.5);
    const out = new Map<string, Vec3>();
    const steps = Math.ceil(eye.distanceTo(to) * 10);
    for (let i = 0; i <= steps; i++) {
      const p = eye.plus(to.minus(eye).scaled(i / steps)).floored();
      if (p.equals(cell)) continue;
      if (solidBlock(at(p))) out.set(cellKey(p), p);
    }
    return [...out.values()];
  };

  /** A block with water or lava beside it or above it: dug, the liquid runs into its cell. */
  const holdsLiquidBack = (p: Vec3): boolean =>
    (["up", "north", "east", "south", "west"] as Face[]).some((f) => {
      const n = at(p.plus(v3(DIRS[f])));
      return !!n && (n.name === "water" || n.name === "lava");
    });

  /**
   * The block just placed at `cell` set to exactly `target` by command, when it came from the same
   * item (a wall torch from a torch: a state, never another block): true once the world shows it,
   * "failed" when the command could not be sent or was refused, else what the world shows.
   */
  /** The state setter failed once (no RCON, refused): the rest of the build goes by look and click. */
  let commandBroken = false;
  /** Every block the hands placed, with the state wanted there: set exactly at the end (`exact`). */
  const placedCells = new Map<string, { pos: Vec3; target: BlockState }>();
  const setExactly = async (setter: StateSetter, cell: Vec3, target: BlockState, now: BlockState, item: string): Promise<true | "failed" | string> => {
    const fmt = (s: BlockState | null): string => (s ? formatBlockState(s, { namespaced: false }) : "nothing");
    if (!(item in placementOf(now, options.data).items)) return `came out ${fmt(now)}, which is not ${item}'s`;
    // A lantern set hanging with no ceiling yet (or standing with no floor): strict, without the
    // shape update that would find it unsupported and take it away; the block it hangs from comes
    // later, and the game checks it only when that block changes (w2d).
    const support = target.properties.hanging === "true" ? cell.offset(0, 1, 0) : cell.offset(0, -1, 0);
    const strict = target.properties.hanging !== undefined && /lantern$/.test(target.name) && !solidBlock(at(support));
    try {
      await setter(cell, target, bot.game?.dimension, strict || undefined);
    } catch (error) {
      log("state_set_failed", { cell: xyz(cell), to: fmt(target), why: error instanceof Error ? error.message : String(error) });
      return "failed";
    }
    const ok = await waitFor(ctx, () => {
      const s = stateOf(at(cell));
      return !!s && compareForBuild(target, s) !== "different";
    }, 3000, 50);
    log("state_set", { cell: xyz(cell), from: fmt(now), to: fmt(target), ok, ...(strict ? { strict: true } : {}) });
    return ok ? true : `came out ${fmt(now)}, set by command to ${fmt(target)}, but the world shows ${fmt(stateOf(at(cell)))}`;
  };

  /** A water source that fills again once scooped: two sources beside it, and a floor or a source under it. */
  const endlessWater = (p: Vec3): boolean => {
    const source = (q: Vec3): boolean => {
      const s = stateOf(at(q));
      return !!s && s.name === "water" && Number(s.properties.level ?? 0) === 0;
    };
    if (!source(p)) return false;
    const beside = (["north", "east", "south", "west"] as Face[]).filter((f) => source(p.plus(v3(DIRS[f])))).length;
    const below = p.offset(0, -1, 0);
    return beside >= 2 && (solidBlock(at(below)) || source(below));
  };

  /**
   * The empty bucket filled at an endless water source near `near`, as a player does at a pond: the
   * cell fills again from its neighbours, so a build's own water stays. False when there is none
   * (a lone source would be taken from the build), or no empty bucket.
   */
  const refillBucket = async (near: Vec3): Promise<boolean> => {
    if (inventoryCount(bot, "water_bucket") > 0) return true;
    if (inventoryCount(bot, "bucket") === 0) return false;
    const water = bot.registry.blocksByName.water?.id;
    if (water === undefined) return false;
    const eyes = eyesOf(bot);
    const found = bot
      .findBlocks({ matching: water, point: near, maxDistance: 8, count: 256 })
      .filter((p) => endlessWater(p))
      .sort((a, b) => a.distanceTo(eyes) - b.distanceTo(eyes));
    for (const p of found.slice(0, 4)) {
      try {
        const filled = await useOn(ctx, "bucket", p);
        log("refill", { cell: xyz(p), feet: xyz(feetNow()), after: filled.after, changed: filled.changed });
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        log("refill_failed", { cell: xyz(p), why: error instanceof Error ? error.message : String(error) });
        continue;
      }
      if (inventoryCount(bot, "water_bucket") > 0) {
        log("refilled", { cell: xyz(p) });
        return true;
      }
    }
    log("no_endless_water", { near: xyz(near), endless: found.length });
    return false;
  };

  /** The block's item not carried: the error `place` throws for it before anything else (ct53: asked before helpers go up too). */
  const lackOf = (target: BlockState, item: string): ActionError | null => {
    if (inventoryCount(bot, item) < 1 + moreClicks(target)) return new ActionError("missing_item", `no ${item} carried for ${formatBlockState(target, { namespaced: false })}`, { item });
    // 19g4 (tableKit.ts spend, the owner's word): with no crafting table carried, the build's wood only beyond the 4 planks' worth kept for one.
    if (tableWoodSpare(countInventory(bot.inventory.slots), item) < 1 + moreClicks(target)) return new ActionError("missing_item", `no ${item} for ${formatBlockState(target, { namespaced: false })} beyond the wood kept: ${TABLE_KEPT_WORDS}`, { item, keptForTable: true });
    return null;
  };

  const hands: BodyBuildHands = {
    world: worldOf(bot),
    isSolid: (p) => solidBlock(at(p)),
    helperItem,
    lack: lackOf,
    // A plain click and the state by command (w2b), until a command fails: the order then waits
    // for any block to click, not for the side whose click gives the state (w2d).
    get setsStates() {
      return !!options.setState && !commandBroken;
    },

    async exact() {
      const setter = options.setState;
      if (!setter || commandBroken) return 0;
      const defaults = (name: string): Record<string, string> | null => options.data.defaults?.(name) ?? null;
      let set = 0;
      let failed = 0;
      const sent: Array<{ pos: Vec3; want: BlockState }> = [];
      for (const { pos, target } of placedCells.values()) {
        const have = stateOf(at(pos));
        const want = have ? exactState(target, have, defaults) : null;
        if (!want) continue;
        try {
          await setter(pos, want, bot.game?.dimension, true);
          sent.push({ pos, want });
          set++;
        } catch (error) {
          failed++;
          log("exact_failed", { cell: xyz(pos), to: formatBlockState(want, { namespaced: false }), why: error instanceof Error ? error.message : String(error) });
          if (failed >= 3) break;
        }
      }
      // Until the bot's own world shows them: what reads it next (a check, the next build) sees them.
      const shown = (): boolean => sent.every(({ pos, want }) => {
        const now = stateOf(at(pos));
        return !!now && Object.entries(want.properties).every(([k, v]) => now.properties[k] === v);
      });
      const seen = sent.length === 0 || (await waitFor(ctx, shown, 3000, 50));
      log("exact", { placed: placedCells.size, set, failed, seen });
      return set;
    },

    reserve(items) {
      reserved = { ...items };
      preferPillarBlock(bot, helperItem());
    },

    async putBack(named) {
      // The last dug first: a tunnel is filled from its far end back out, the bot walking out of it.
      let todo = [...dugOnTheWay.values()].filter((d) => !named(d.pos)).sort((a, b) => b.order - a.order);
      const out = { put: 0, left: [] as Array<{ pos: Vec3Like; was: string; why: string }> };
      if (todo.length === 0) return out;
      log("put_back_start", { cells: todo.length });
      /** What to put back: the block when carried, else what the dig gave (stone's cobblestone), else a helper for ground. */
      const choice = (was: BlockState): { target: BlockState; item: string } | null => {
        const placement = placementOf(was, options.data);
        const items = Object.keys(placement.items);
        if (items.length === 1 && placement.tools.length === 0 && inventoryCount(bot, items[0]) > 0) return { target: was, item: items[0] };
        const as = DUG_AS[was.name.replace(/^minecraft:/, "")];
        if (as && inventoryCount(bot, as) > 0) return { target: { name: as, properties: {} }, item: as };
        const helper = HELPERS.find((name) => inventoryCount(bot, name) > 0);
        if (helper && GROUND_LIKE.test(was.name.replace(/^minecraft:/, ""))) return { target: { name: helper, properties: {} }, item: helper };
        return null;
      };
      // No new way dug while the old one is filled: a walk only (pickUpWalking's rule).
      const canDig = movements?.canDig;
      if (movements) movements.canDig = false;
      try {
        for (let round = 0; round < 2 && todo.length > 0; round++) {
          const left: typeof todo = [];
          for (const d of todo) {
            throwIfAborted(ctx);
            const now = stateOf(at(d.pos));
            // Something stands there again (water ran in is no block: it is filled).
            if (now && !isAir(now) && !isLiquid(now) && !isReplaceable(now)) continue;
            const pick = choice(d.state);
            if (!pick) {
              left.push(d);
              out.left.push({ pos: d.pos, was: formatBlockState(d.state, { namespaced: false }), why: `no ${d.state.name.replace(/^minecraft:/, "")} or block for it carried` });
              continue;
            }
            try {
              await hands.place(d.pos, pick.target, pick.item, waysToPlace(pick.target, pick.item, options.data), { keepClear: [d.pos], mayFill: () => false, next: [] });
              out.put++;
              dugOnTheWay.delete(cellKey(d.pos));
              putBackCells.add(cellKey(d.pos));
              log("put_back", { cell: xyz(d.pos), was: formatBlockState(d.state, { namespaced: false }), as: pick.item });
            } catch (error) {
              if (error instanceof ActionError && error.code === "aborted") throw error;
              left.push(d);
              if (round === 1) out.left.push({ pos: d.pos, was: formatBlockState(d.state, { namespaced: false }), why: error instanceof Error ? error.message : String(error) });
            }
          }
          // Those with nothing to put them back with are said once; the others are tried once more.
          todo = left.filter((d) => !out.left.some((l) => cellKey(l.pos) === cellKey(d.pos)));
        }
        // Down off whatever it stood on to reach them.
        await descend();
      } finally {
        if (movements && canDig !== undefined) movements.canDig = canDig;
      }
      log("put_back_end", { put: out.put, left: out.left.length });
      return out;
    },

    async dig(p, digOptions) {
      // Room for what the dig drops: what the build does not need goes to a chest first, from the ground.
      await stashIfFull();
      // The next cells to dig, as for placing: a helper high up on the build is reached from up there.
      upcoming = (digOptions?.next ?? []).slice(0, RIDE_LOOKAHEAD).map(v3);
      const cell = v3(p);
      askedDigs.add(cellKey(cell));
      const mayFill = digOptions?.mayFill ?? (() => false);
      // Water or lava where the structure wants none: filled with a helper block, as a player
      // drains a pool, all of it first; the fillers are dug as the next pass's digs, once no water
      // runs back (two sources beside an emptied cell would fill it again). w2, the house: water a
      // caught fall left behind stayed, since the dig had nothing to mine there.
      const there = at(cell);
      if (there && (there.name === "water" || there.name === "lava")) {
        const helper = helperItem();
        if (!helper) throw new ActionError("missing_item", `no helper block to fill the ${there.name} at (${cell.x}, ${cell.y}, ${cell.z}) with`, { item: "dirt" });
        const filler = { name: helper, properties: {} };
        await hands.place(cell, filler, helper, waysToPlace(filler, helper, options.data), { keepClear: [cell], mayFill, next: digOptions?.next ?? [] });
        log("drained", { cell: xyz(cell), was: there.name, filler: helper });
        return;
      }
      await digOnly(cell, new Set([cellKey(p)]), mayFill);
    },

    async place(p, target, item, ways, placeOptions: PlaceOptions) {
      throwIfAborted(ctx);
      const cell = v3(p);
      const lack = lackOf(target, item);
      if (lack) throw lack;
      const keep = new Set(placeOptions.keepClear.map(cellKey));
      upcoming = (placeOptions.next ?? []).slice(0, RIDE_LOOKAHEAD).map(v3);
      // A door or a gate closes a way (the order places them last): the columns left standing come
      // down first, while the way through it is open (w2d, the cottage: a helper left in the room was
      // dug at the pass end from outside, through the wall beside the door).
      if (CLOSES_A_WAY.test(target.name) && scaffold.standing) {
        if (scaffold.active) await scaffold.down();
        await scaffold.digLeft();
        await clearLeftovers();
      }
      // A plant in the cell would take the click (a player's crosshair meets grass first): gone first.
      const there = stateOf(at(cell));
      askedDigs.add(cellKey(cell));
      if (there && !isAir(there) && isReplaceable(there) && !isLiquid(there)) await digOnly(cell, keep, placeOptions.mayFill);
      let attempts = 0;
      const tried: string[] = [];
      // Every way with a block to click and a point on it, with its spots; the cheapest spot of all
      // ways first. A wall's top row is clicked on the side of the block before it from the ground,
      // rather than from a column on the top of the block under it.
      type Plan = { way: PlacingWay; ref: Block; face: Face; point: Vec3; stand: Stand };
      // A block with states: a plain click from any side and with any look, and the state by
      // command after (the owner's rule); the clicks that give the state only once no plain click
      // has a spot. A block without states goes as in w2. (w2b: trying the stating clicks first, the
      // stone cottage's roof found no spot 92 times and took three passes and 383 s; plain first,
      // none, one pass, 170 s.)
      let setter = options.setState && !commandBroken && setsByCommand(target) && Object.keys(target.properties).length > 0 ? options.setState : null;
      let plain = setter ? plainWays(target, item, options.data) : [];
      const keyOf = (way: PlacingWay): string => (plain.includes(way) ? `p${plain.indexOf(way)}` : `w${ways.indexOf(way)}`);
      const failedWays = new Set<PlacingWay>();
      const triedSpots = new Set<string>();
      /** The plans from where the bot stands now: after a spot that did not work, the bot is elsewhere, and what it can walk to with it. */
      let lastDiag: Record<string, number> = {};
      const plansNow = (list: PlacingWay[], anyMount = false): Plan[] => {
        lastDiag = {};
        const plans: Plan[] = [];
        tried.length = 0;
        for (const way of list) {
          if (failedWays.has(way)) continue;
          const ref = at(cell.plus(v3(DIRS[way.toward])));
          const face = OPPOSITE[way.toward];
          if (!ref || !solidBlock(ref)) continue;
          const points = pointsOn(ref, face, way.toward === "down" || way.toward === "up" ? undefined : cell.y + way.hitY);
          if (points.length === 0) continue;
          // Each spot with a point of the face its eyes see, before anything is walked or climbed (a
          // column adds only what is under the feet).
          const stands = standsFor(cell, ref, face, points, way, keep, placeOptions.mayFill, lastDiag, anyMount).filter((s) => !triedSpots.has(`${keyOf(way)}|${cellKey(s.feet)}`));
          if (stands.length === 0) tried.push(`against the ${face} face of ${ref.name}: no spot to stand on`);
          for (const stand of stands.slice(0, 4)) plans.push({ way, ref, face, point: stand.point, stand });
        }
        // A door is a room's way out, placed last: from outside the box, or the bot shuts itself in
        // and digs through the wall (w2b: with any look allowed, the cheapest spot was in the room).
        const outsideFirst = !!setter && target.name.endsWith("_door");
        const rank = (p: Plan): number => (outsideFirst && inside(p.stand.feet) ? 1 : 0);
        return plans.sort((a, b) => rank(a) - rank(b) || a.stand.cost - b.stand.cost);
      };
      let descended = false;
      let landed = false;
      let opened = false;
      let refusals = 0;
      for (let round = 0; round < 16 && attempts < TRIES; round++) {
        // No spot at all: a column up onto the build is worth it for this block alone (w2, a pool
        // behind a wall two high: its floor is seen only from the wall top, and no column for one
        // block counted).
        const plan = plansNow(plain)[0] ?? plansNow(ways)[0] ?? plansNow(plain, true)[0] ?? plansNow(ways, true)[0];
        if (!plan) {
          // Nothing from up here (a support for a floating block wants a column from the ground): down, and plan from there.
          if (!descended && (scaffold.active || upOnBuild())) {
            descended = true;
            await descend(false);
            continue;
          }
          // shaft1: in the water of a pit, no walk out of it to any spot: out onto the land first, and plan from there.
          if (!landed && (await outOntoLand(cell))) {
            landed = true;
            continue;
          }
          // Walled in by the build, every spot outside: dug free now, not at the end of the pass.
          if (!descended && walledIn()) {
            descended = true;
            await escape();
            continue;
          }
          // w20: a cell shut in on every side (a wall's foot left open while its row above went up) is opened
          // from the ground beside the build, once.
          if (!opened && buildHandsKnobs.openEnclosed) {
            opened = true;
            if (await openEnclosed(cell, keep, placeOptions.mayFill)) continue;
          }
          // Why no spot (w2, the house: no column up onto its top was planned from outside).
          log("no_spot", { cell: xyz(cell), feet: xyz(feetNow()), up: upOnBuild(), next: upcoming.length, helper: helperItem(), ...lastDiag });
          break;
        }
        const { way, ref, face, point, stand } = plan;
        const spot = `${keyOf(way)}|${cellKey(stand.feet)}`;
        triedSpots.add(spot);
        if (!(await arrive(stand, cell, ref, face, point, way))) continue;
        const got = await click(item, at(ref.position)!, face, point, cell);
        if (got === "refused") {
          // Moved off it before the click (the reflexes fought): the way and the spot are still good.
          if (++refusals <= 3) triedSpots.delete(spot);
          continue;
        }
        attempts++;
        if (!got) {
          tried.push(`against the ${face} face of ${ref.name}: nothing happened`);
          failedWays.add(way);
          continue;
        }
        // More clicks on the block itself: a double slab, candles.
        let now = got;
        for (let k = 0; k < way.more && now; k++) {
          const self = at(cell)!;
          const selfFace: Face = now.properties.type === "top" ? "down" : "up";
          const selfPoint = await reachFor(cell.plus(v3(DIRS[selfFace])), self, selfFace, pointsOn(self, selfFace), {}, keep, placeOptions.mayFill);
          if (!selfPoint) break;
          const again = await click(item, self, selfFace, selfPoint, cell);
          if (again !== "refused" && again) now = again;
        }
        if (compareForBuild(target, now) !== "different") {
          if (reserved[item]) reserved[item] = Math.max(0, reserved[item] - 1 - way.more);
          placedCells.set(cellKey(cell), { pos: cell, target });
          return { attempts };
        }
        if (setter) {
          const set = await setExactly(setter, cell, target, now, item);
          if (set === true) {
            if (reserved[item]) reserved[item] = Math.max(0, reserved[item] - 1 - way.more);
            placedCells.set(cellKey(cell), { pos: cell, target });
            return { attempts };
          }
          if (set === "failed") {
            // No command after all: this block and the rest of the build by look and click.
            commandBroken = true;
            setter = null;
            plain = [];
            await digOnly(cell, keep, placeOptions.mayFill);
            continue;
          }
          tried.push(`against the ${face} face of ${ref.name}: ${set}`);
          failedWays.add(way);
          await digOnly(cell, keep, placeOptions.mayFill);
          continue;
        }
        tried.push(`against the ${face} face of ${ref.name}: came out ${formatBlockState(now, { namespaced: false })}`);
        failedWays.add(way);
        // Wrong: dug again (that block only), and the next way.
        await digOnly(cell, keep, placeOptions.mayFill);
      }
      throw new ActionError("cannot_place", `${formatBlockState(target, { namespaced: false })} at (${cell.x}, ${cell.y}, ${cell.z}) did not come out right${tried.length > 0 ? `: ${tried.slice(0, 4).join("; ")}` : ": no way had a block to click against"}`);
    },

    async pour(p, liquid, into) {
      await gate();
      if (scaffold.active) await scaffold.down();
      const cell = v3(p);
      // ct47: into a vessel that stands there (a cauldron): the bucket emptied onto the block itself, as a player fills one.
      if (into) {
        if (at(cell)?.name === into.name) return;
        if (liquid === "water") await refillBucket(cell);
        const filled = await useOn(ctx, `${liquid}_bucket`, p);
        log("poured", { cell: xyz(cell), feet: xyz(feetNow()), into: into.name, before: filled.before, after: filled.after });
        if (at(cell)?.name !== into.name) throw new ActionError("failed", `the ${liquid} bucket emptied onto (${cell.x}, ${cell.y}, ${cell.z}) left ${at(cell)?.name ?? "nothing"} there, not ${into.name}`);
        if (liquid === "water") await refillBucket(cell);
        return;
      }
      // A source there already: nothing to pour (the upper half of a tall seagrass, gone with its lower).
      const source = (): boolean => {
        const b = at(cell);
        return !!b && b.name === liquid && Number((b.getProperties?.() as Record<string, unknown> | undefined)?.level ?? 0) === 0;
      };
      if (source()) return;
      // A plant in the cell first (w5c: a seagrass the structure wants water in was a pour into an
      // occupied cell). Dug, a seagrass or a kelp leaves its water: then nothing is left to pour.
      const there = stateOf(at(cell));
      if (there && !isAir(there) && !isLiquid(there) && isReplaceable(there)) {
        askedDigs.add(cellKey(cell));
        await digOnly(cell, new Set([cellKey(cell)]), () => false);
        await waitFor(ctx, source, 1000, 50);
        if (source()) {
          log("poured", { cell: xyz(cell), feet: xyz(feetNow()), by: "the plant dug, its water left" });
          return;
        }
      }
      // An empty bucket (a pour before, a caught fall): filled first at water that fills again.
      if (liquid === "water") await refillBucket(cell);
      const poured = await useOn(ctx, `${liquid}_bucket`, p);
      log("poured", { cell: xyz(cell), feet: xyz(feetNow()), before: poured.before, after: poured.after, changed: poured.changed });
      // And filled again at once, so the next pour and the next fall find it full (w5b's settlement:
      // a pond in a house's ring, one cell poured, the bucket empty for the rest).
      if (liquid === "water") await refillBucket(cell);
    },

    async adjust(p, target) {
      upcoming = [];
      const want = target.properties.open;
      const now = stateOf(at(p));
      if (!now || want === undefined || now.properties.open === want) return;
      await gate();
      if (scaffold.active) await scaffold.down();
      await goWithinReach(ctx, v3(p), `get within reach of the ${now.name} to set it ${want === "true" ? "open" : "shut"}`);
      const block = at(p)!;
      const sight = blockSight(bot.world, eyesOf(bot), block.position);
      if (!("sight" in sight)) throw new ActionError("cannot_use", `the ${block.name} at (${p.x}, ${p.y}, ${p.z}) is not in sight: ${sight.why}`);
      await ctx.hand.run(async () => {
        await bot.lookAt(sight.sight.point, true);
        await bot.activateBlock(block, sight.sight.face, sight.sight.point.minus(block.position));
      });
      const done = await waitFor(ctx, () => stateOf(at(p))?.properties.open === want, 2000, 50);
      if (!done) throw new ActionError("failed", `the ${block.name} at (${p.x}, ${p.y}, ${p.z}) did not ${want === "true" ? "open" : "shut"}`);
    },

    async settle() {
      // A pass ends with the bot down: off its column, off the build (a walk, a drop with the bucket),
      // dug free only if it must be; then what is left of a column it could not get onto, from below.
      await descend();
      await gatherDrops();
      // Down and with the drops: what the build does not need into the chests, before the next pass.
      await stashIfFull();
    },

    async abandon(helpers) {
      // A stopped build's context is stopped too: the cleanup works with one that is not.
      if (options.cleanup) ctx = options.cleanup();
      cleaningUp = true;
      log("abandon", { helpers: helpers.length, column: scaffold.cells.length, feet: xyz(feetNow()) });
      for (const p of [...helpers].reverse()) {
        try {
          await digOnly(v3(p), new Set([cellKey(p)]), () => true);
        } catch (error) {
          log("abandon_failed", { cell: xyz(p), why: error instanceof Error ? error.message : String(error) });
        }
      }
      await descend();
      log("abandoned", { feet: xyz(feetNow()) });
    },

    release() {
      released = true;
      if ((bot as unknown as { dig: unknown }).dig === digWrapped) (bot as unknown as { dig: unknown }).dig = digBefore;
      bot.off("entityHurt", onHurt as never);
      bot._client.off("block_change", onBlockChange);
      bot._client.off("multi_block_change", onMultiBlockChange);
      if (toolBefore) bot.pathfinder.bestHarvestTool = toolBefore;
      preferPillarBlock(bot, null);
      if (movements && scaffoldingBefore) movements.scafoldingBlocks = scaffoldingBefore;
      if (movements && stepsBefore) Object.assign(movements, stepsBefore);
      for (const [list, rule] of [[movements?.exclusionAreasBreak, noBreak], [movements?.exclusionAreasPlace, noPlace]] as const) {
        const i = list?.indexOf(rule) ?? -1;
        if (list && i >= 0) list.splice(i, 1);
      }
    }
  };
  return hands;
}
