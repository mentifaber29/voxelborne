// Round 8u: no walk of the model's into an open cave without armour or without food. The owner, 2026-11-23 (translated):
// "In caves he should not go without gear ... without gear he should avoid them [the mobs there] and just keep mining";
// and later that day: "For pure mining he does not necessarily need food, but he must not go into caves without food or
// without gear, also not by goTo or mine."
//
// z5a-s1 (the line 6f4ef81, 24.75 min, "shot by Skeleton", no armour, a stone sword, by day): from its own pocket at
// (8908, 50, 5126), one block from a cavern of thousands of cells (a noise cave with a mineshaft through it), the
// model's mc.mine({x: 8913, y: 29, z: 5117}) of an iron ore on the cavern's floor walked there as the pathfinder planned
// it: a stair of 18 blocks dug west and down through the wall, into the cavern at y 44 by (8903, 5125), on down to the
// mineshaft's floor at y 41, where a skeleton shot it 3 off; a spider, a creeper and more skeletons; flights through
// the cavern, a creeper's blast, dead 76 s later. Its first visit at 12.86 had been the same kind: mc.goTo to that ore
// from a floor block over the cavern, cut by a creeper's flight. 7k's rule (bare: mc.exploreCave refused, an opening its
// own digging makes sealed) covered neither: neither call is the cave call, and the opening was made inside the walk.
// z5c-s3 (the line, 31.1 min, "shot by Skeleton"): no food all the run, the model's mine loops walked it through a cave
// its own stair had opened; 2 minutes at health 1 there with nothing to eat, then the last arrow.
//
// 9d (the owner, 2026-11-24: caves only in full gear, else refused hard): the guard is raised from "armour" (8 points
// worn) to full gear (caves.ts caveGear: the armour worn and 5 for a shield, 18 or more, as mc.exploreCave's gate);
// 7p's bare (under 8 points worn) lies inside it. The food stays 8u's.
//
// 9q (z9n-s1, a9ee15c: 5 minutes in a flooded dripstone cave, every way out refused): whether the bot is in a cave is read
// from its body (inCaveAt: a cell of it, or over the water it is in), not from its feet's cell alone, at the walk's start
// as well as at each plan; the stages of a walk out (nav.ts STAGE_PLAN) are no end in the cave; its own dig's drop within
// DROP_NEAR and DROP_DOWN is picked up in the cave it is in; the gather reflex's walks to items are judged too.
//
// The rule (only bots out of full gear or without food, only open caves): for a bot out of full gear (caves.ts
// caveGear, as mc.exploreCave's refusal) or carrying no edible item (food.ts chooseFood, the risky
// ones too) in the overworld, the walks of the model's mc.goTo, mc.mine and mc.collect (and the walks
// inside them: to the block, to its drops, into its vein's opening) are judged by their planned way (nav.ts
// withWalkVeto): a way that goes into an open cave's cells from outside one, or, from a cave the bot is in already,
// one that ends in one, is refused before the step into it (missing_kit, with where the cave is and what is missing:
// the armour to wear first, food first). A way out of a cave the bot is in (to its tunnel, up, to the surface) and every
// way through the rock (the pathfinder's own tunnels: mining needs no food) stay as they were; so does a dig from where
// the bot stands (no walk). In full gear and with food nothing is judged. The cue and the seal of 7k (caveCue, caveSeal.ts) after the model's own digging opens a
// cave, and the reflexes' walks, are not touched (9q: but for the gather reflex's walks to items lying about, which are
// tidying, not a flight).
//
// An open cave's cell (caveCellTest, pure): open air (not water, not lava), under ground (below OUTSIDE_FROM_Y, 56, any
// cell; higher up, caves.ts's column rule with a roof of ROOF_SOLID full blocks or more over it, tree parts not counted:
// a house's roof or the test arena's barrier box at y 200 is no cave's), in open space (caveSeal.ts's ROOMY: 10 of
// the 26 round it open; a stair, a tunnel or a shaft of the bot's has fewer), and joined face to face to CAVE_FREE_CELLS
// (100, caves.ts's stand-in for "in a cave") open cells within CAVE_SPAN of it (a dug room, a hut, a two-wide tunnel
// have fewer; a mineshaft's corridor, a cavern, a ravine more). The pathfinder's way through cells that are rock at the
// plan is the bot's own tunnel and never counts.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { CAVE_FREE_CELLS, OUTSIDE_FROM_Y, TREE, caveGearOf, gearRefusal, type CaveGear } from "./caves";
import { PICK_UP_DROP } from "./blocks";
import { chooseFood } from "./food";
import { ROOMY, type Cell, type SealLookup } from "./caveSeal";
import { withWalkVeto, type WalkVeto } from "./nav";
import { overWater } from "./wayOut";

/** The open cells joined to a cell are counted within this of it (each way). */
export const CAVE_SPAN = 8;
/**
 * At OUTSIDE_FROM_Y or higher a cell is under ground only with this many full blocks (not tree parts) over it in its
 * column: a cave's roof is the hill's or the mountain's rock; a roof of one or two (a house's, a test arena's box of
 * barrier at y 200, a ledge) is the surface's.
 */
export const ROOF_SOLID = 3;
/** The world's top: the column rule looks for a roof below it. */
const TOP_Y = 320;
const LIQUID = new Set(["water", "lava", "bubble_column"]);
const FACES: ReadonlyArray<readonly [number, number, number]> = [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

export type CaveTest = (x: number, y: number, z: number) => boolean;

/**
 * Whether a cell is an open cave's (see the file's head), on a block lookup (pure; every answer kept, so one test
 * serves one call's plans; a cell the bot digs open later stays what it was at the first ask: its own tunnel).
 */
export function caveCellTest(lookup: SealLookup, cells = CAVE_FREE_CELLS, span = CAVE_SPAN): CaveTest {
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const opens = new Map<string, boolean>();
  const roofs = new Map<string, number>();
  const verdicts = new Map<string, boolean>();
  const open = (x: number, y: number, z: number): boolean => {
    const k = key(x, y, z);
    let v = opens.get(k);
    if (v === undefined) {
      const b = lookup(x, y, z);
      v = !!b && b.boundingBox === "empty" && !LIQUID.has(b.name);
      opens.set(k, v);
    }
    return v;
  };
  /**
   * Out of the ground at OUTSIDE_FROM_Y or higher (caves.ts's column rule, with a roof of ROOF_SOLID): fewer than
   * ROOF_SOLID full blocks over it in its column, tree parts not counted. Kept per column: the height of the
   * ROOF_SOLID-th full block from the top.
   */
  const outside = (x: number, y: number, z: number): boolean => {
    if (y < OUTSIDE_FROM_Y) return false;
    const k = `${x},${z}`;
    let roof = roofs.get(k);
    if (roof === undefined) {
      roof = -Infinity;
      let found = 0;
      for (let h = TOP_Y - 1; h >= OUTSIDE_FROM_Y; h--) {
        const b = lookup(x, h, z);
        if (b && b.boundingBox === "block" && !TREE.test(b.name) && ++found >= ROOF_SOLID) {
          roof = h;
          break;
        }
      }
      roofs.set(k, roof);
    }
    return y >= roof;
  };
  const roomy = (x: number, y: number, z: number): boolean => {
    let n = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if ((dx || dy || dz) && open(x + dx, y + dy, z + dz)) n++;
    return n >= ROOMY;
  };
  const spacious = (x0: number, y0: number, z0: number): boolean => {
    const seen = new Set([key(x0, y0, z0)]);
    const queue: Array<[number, number, number]> = [[x0, y0, z0]];
    for (let q = 0; q < queue.length; q++) {
      const [x, y, z] = queue[q];
      for (const [fx, fy, fz] of FACES) {
        const nx = x + fx;
        const ny = y + fy;
        const nz = z + fz;
        if (Math.max(Math.abs(nx - x0), Math.abs(ny - y0), Math.abs(nz - z0)) > span) continue;
        const k = key(nx, ny, nz);
        if (seen.has(k) || !open(nx, ny, nz) || outside(nx, ny, nz)) continue;
        seen.add(k);
        if (seen.size >= cells) return true;
        queue.push([nx, ny, nz]);
      }
    }
    return false;
  };
  return (x, y, z) => {
    const k = key(x, y, z);
    let v = verdicts.get(k);
    if (v === undefined) {
      v = open(x, y, z) && !outside(x, y, z) && roomy(x, y, z) && spacious(x, y, z);
      verdicts.set(k, v);
    }
    return v;
  };
}

export interface CaveOnWay {
  /** The way's first cell in the cave (from outside one), or its end (from a cave the bot is in). */
  at: Cell;
  /** The way ends in it (the bot in a cave already, the walk to another place in it). */
  ends: boolean;
}

/**
 * Where a planned way goes into an open cave, or null (pure). From outside a cave: its first cell in one. From a cave
 * the bot is in: its end, when the plan is whole ("success") and ends in one; a way out (to the bot's tunnel, up, to the
 * surface), even across the cave, is no entry, nor are its stages (9q: nav.ts STAGE_PLAN, ends on a way judged whole).
 */
export function caveOnWay(path: ReadonlyArray<Vec3Like>, startInCave: boolean, status: string, isCave: CaveTest): CaveOnWay | null {
  const cell = (p: Vec3Like): Cell => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
  if (!startInCave) {
    for (const p of path) {
      const c = cell(p);
      if (isCave(c.x, c.y, c.z)) return { at: c, ends: false };
    }
    return null;
  }
  if (status !== "success" || path.length === 0) return null;
  const end = cell(path[path.length - 1]);
  return isCave(end.x, end.y, end.z) ? { at: end, ends: true } : null;
}

/** Water and the plants that stand in it: a cell the bot swims in. */
const WET = new Set(["water", "bubble_column", "seagrass", "tall_seagrass", "kelp", "kelp_plant"]);

/**
 * old4b (headBlock7i's "craft", docs/phases/old4b.md; on since old4c, the owner's word of 2026-12-10: "Yes, out of the water
 * he may walk the one block"): a bot in the water whose
 * walk's first cell of an open cave is the first dry cell out of the water and the walk's end (the one step onto the bank)
 * is let go there: the water drowns, and that one cell takes the bot no farther into the cave. z1q-s5's pit lies by a dry
 * cave, and its dry step out of the water is one of the cave's cells: the model's goTo(nearestLand()) to it was refused and
 * the bot stayed in the water (final1 rep 2, craft10 rep 6, the coordinator's base log). Every walk on from that cell is
 * judged as before (from in a cave: one that ends in one is refused). CAVE_STEP_OUT=off is the line.
 */
export const caveStepKnobs = { outOfWater: (process.env.CAVE_STEP_OUT ?? "on").trim().toLowerCase() !== "off" };

/**
 * old4b (pure): whether a cave hit is that one step out of the water: the walk begins in or over the water (`startWet`), its
 * cells before the hit are all wet (water in the cell or in the one under it: swum through or afloat over), and the hit is
 * its last cell. A way that goes on past the first dry cell, or that crosses dry ground before it, is no such step.
 */
export function stepOutOfWater(path: ReadonlyArray<Vec3Like>, hit: CaveOnWay, startWet: boolean, lookup: SealLookup): boolean {
  if (!startWet || hit.ends || path.length === 0) return false;
  const cells = path.map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }));
  const last = cells[cells.length - 1];
  if (last.x !== hit.at.x || last.y !== hit.at.y || last.z !== hit.at.z) return false;
  const wet = (x: number, y: number, z: number): boolean => WET.has(lookup(x, y, z)?.name ?? "");
  // The same cell may stand twice at the end (a plan's last node and the goal's).
  const before = cells.filter((c) => c.x !== last.x || c.y !== last.y || c.z !== last.z);
  return before.every((c) => wet(c.x, c.y, c.z) || wet(c.x, c.y - 1, c.z));
}

/** The body's top over its feet (the box is 1.8 high), less a hair: the cells from the feet's to this one's are the body's. */
const BODY_TOP = 1.75;

/**
 * 9q: whether the bot at a position is in an open cave (pure). 8u read the feet's cell alone. z9n-s1 (the line a9ee15c,
 * 4.35 to 9.34 min) was held in a flooded dripstone cave under a mountain's overhang, every way out refused as "goes into
 * an open cave", because its own cell never was one: in the cave's lake (water is no open cell), afloat in a hole it had
 * dug in the cave's floor (the hole's cell cramped: not ROOMY), and in a dry corner by the lake among pointed dripstone
 * (8 of the 26 round it open) with its head in the cave's air. So the body is in the cave when one of its cells (the
 * feet's to the head's, in its column) is a cave's or, with its feet in water, one of the two cells over the water in its
 * column (CAVE_SPAN of water over the feet at most), where its body is afloat at the top: a cave's lake, or a hole of its
 * own in the cave's floor, flooded. A pocket or a stair of its own by a cave (the head in it too), its own flooded shaft
 * and water under the open sky stay outside.
 */
export function inCaveAt(isCave: CaveTest, lookup: SealLookup, x: number, y: number, z: number): boolean {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  const feet = Math.floor(y + 0.05);
  const head = Math.floor(y + BODY_TOP);
  for (let h = feet; h <= head; h++) if (isCave(cx, h, cz)) return true;
  const wet = (h: number): boolean => WET.has(lookup(cx, h, cz)?.name ?? "");
  if (!wet(feet)) return false;
  let top = feet;
  while (top - feet < CAVE_SPAN && wet(top)) top++;
  return !wet(top) && (isCave(cx, top, cz) || isCave(cx, top + 1, cz));
}

/**
 * 9q: a drop this near (blocks, from where the bot stands to the cell its pick-up walk ends in) is picked up in the cave
 * the bot is in: its own block's, dug from where it stands (no walk), lying a step or two off and no more than DROP_DOWN
 * below its feet. z9n-s1 left every stone it mined by its corner (5.16, 5.67, 9.27: "pick up drop" refused) and had no
 * block to build up with. Only the dig's own pick-up (blocks.ts PICK_UP_DROP): no other item walk in a cave (the gather
 * reflex's, reflexes.ts, judged by the same guard since 9q), nothing deeper.
 */
export const DROP_NEAR = 5;
/**
 * 9q, the coordinator's review: the own drop's cell at most this far below the feet's (a step down, not deeper into the
 * cave): the trial merge's "drop 1" walked 6.5 across and 4 down after an arrow (the gather reflex, unjudged then).
 */
export const DROP_DOWN = 1;

/** Why a bot may not go into a cave: out of full gear (9d; 7k's and 7p's bare inside it), no food (the owner, 2026-11-23). */
export interface CaveUnfit {
  /** The gear for the caves (caves.ts caveGear): unfit when not full. */
  gear: CaveGear;
  noFood: boolean;
}

/**
 * The owner, 2026-11-23: no food, no cave, also by goTo or mine (z5c-s3: 2 minutes at health 1 in a cave with no food to
 * heal by, then shot). What to do: food first, from the surface.
 */
export const NO_FOOD_WORDS = "not into a cave without food: its mobs wear you down, and with nothing to eat the body cannot heal there. Get food first: mc.gatherFood() at the surface (it hunts, the body cooks)";

/** The refusal's words (pure): the walk, where the cave is, the own tunnels, and what is missing: full gear (9d), food. */
export function caveWalkWords(what: string, hit: CaveOnWay, unfit: CaveUnfit, inventory: Readonly<Record<string, number>>): string {
  const at = `(${hit.at.x}, ${hit.at.y}, ${hit.at.z})`;
  const where = hit.ends ? `its way ends in the open cave you are in, at ${at}` : `its way goes into an open cave at ${at}`;
  const own = `Mine your own tunnels and stairs instead${unfit.noFood ? " (mining needs no food)" : ""}`;
  const gear = unfit.gear.full ? "" : `not into a cave ${gearRefusal(unfit.gear, inventory)}`;
  const why = gear && unfit.noFood ? `two things are missing: ${gear}; and ${NO_FOOD_WORDS}` : gear || NO_FOOD_WORDS;
  return `${what}: refused, ${where} (the walk stopped before it). ${own}; ${why}`;
}

/** The bot's world as the lookup the test reads (the block's state; its type's box: "block" or "empty"). */
function lookupOf(bot: Bot): SealLookup {
  const v = new Vec3(0, 0, 0);
  const types = bot.registry.blocksByStateId as unknown as Record<number, { name: string; boundingBox: string } | undefined>;
  return (x, y, z) => {
    v.set(x, y, z);
    const id = bot.world.getBlockStateId(v);
    if (id === undefined || id === null) return null;
    const t = types[id];
    return t ? { name: t.name, boundingBox: t.boundingBox } : null;
  };
}

/** No edible item carried (food.ts's own reading, the risky foods too: rotten flesh, raw chicken are food). */
function carriesNoFood(bot: Bot): boolean {
  return chooseFood(bot, true) === null;
}

/**
 * The judge of one call's walks (nav.ts WalkVeto) for a bot unfit for caves: out of full gear (9d) or with no food;
 * nothing judged in full gear and with food, or out of the overworld.
 */
export function caveWalkVeto(bot: Bot): WalkVeto {
  let test: CaveTest | null = null;
  let look: SealLookup | null = null;
  return (path, status, what, from) => {
    if (!bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld") return null;
    const unfit: CaveUnfit = { gear: caveGearOf(bot), noFood: carriesNoFood(bot) };
    if (unfit.gear.full && !unfit.noFood) return null;
    look ??= lookupOf(bot);
    test ??= caveCellTest(look);
    const p = bot.entity.position;
    // 9q: a walk that began in a cave is judged as from in it for all its plans (z9n-s1 4.85: its plan made again on an
    // open-sky ledge halfway out was read from outside, the roofed shore ahead "an entry").
    const inCave = inCaveAt(test, look, p.x, p.y, p.z) || (!!from && inCaveAt(test, look, from.x, from.y, from.z));
    const hit = caveOnWay(path, inCave, status, test);
    if (!hit) return null;
    // old4b, old4c (caveStepKnobs.outOfWater, on by the owner's word): the one step out of the water onto a dry cell of the cave, and no farther.
    if (caveStepKnobs.outOfWater && !inCave && stepOutOfWater(path, hit, overWater((c) => bot.blockAt(c), p), look)) return null;
    // 9q: its own fresh drop a step or two off and not below its feet's level by more than DROP_DOWN, in the cave it is in.
    if (hit.ends && what === PICK_UP_DROP && hit.at.y >= Math.floor(p.y + 0.05) - DROP_DOWN && Math.hypot(hit.at.x + 0.5 - p.x, hit.at.y - p.y, hit.at.z + 0.5 - p.z) <= DROP_NEAR) return null;
    const words = caveWalkWords(what, hit, unfit, countInventory(bot.inventory.slots));
    const who = [unfit.gear.full ? "" : `out of full gear (${unfit.gear.points} points)`, unfit.noFood ? "no food" : ""].filter(Boolean).join(", ");
    bot.emit("cave_explore" as never, `${who}: a walk into an open cave refused: ${words.slice(0, 160)}` as never);
    return new ActionError("missing_kit", words, { fullGear: unfit.gear.full, gearPoints: unfit.gear.points, noFood: unfit.noFood, cave: hit.at, ends: hit.ends, make: [...unfit.gear.make.map((p) => p.item), ...(unfit.noFood ? ["food"] : [])] });
  };
}

/** The context for one of the model's mc.goTo, mc.mine, mc.collect: its walks judged by caveWalkVeto. */
export function caveWalkGuard(ctx: ActionContext): ActionContext {
  return withWalkVeto(ctx, caveWalkVeto(ctx.bot));
}

/**
 * 13n2, the owner's word (2026-11-29, on 13n's open point, z12h-s8's stair into a lush cave: "stop digDown before a
 * cave"): the cave rule for the model's mc.digDown out of full gear (9d's caveGear, as the walks are
 * judged; food is not asked: digging needs none), for descend.ts's stair (caveAtStep). The test of an open cave's cell
 * (caveCellTest, one for the call), whether a body at a position is in one (inCaveAt), and the rule's words for the stop.
 * Null in full gear or out of the overworld: the stair as before (a cave floor at most three below is walked into).
 */
export interface StairCaveGuard {
  isCave: CaveTest;
  inCave: (p: Vec3Like) => boolean;
  /**
   * The open space a stair begins in (openRegion from the body's cells): the cave it leaves is no cave it breaks into
   * (7k's and 9d's room over the corridor: the stair north out of the room stopped under the room's own cells).
   */
  region: (p: Vec3Like) => CaveTest;
  /** "not into a cave out of full gear: 13 of 18 points ...; ... make it 18 ...", as the walks' refusal says it. */
  words: () => string;
}

export function stairCaveGuard(bot: Bot): StairCaveGuard | null {
  if (!bot.entity || normalizeDimension(bot.game?.dimension) !== "overworld") return null;
  if (caveGearOf(bot).full) return null;
  const look = lookupOf(bot);
  const test = caveCellTest(look);
  return {
    isCave: test,
    inCave: (p) => inCaveAt(test, look, p.x, p.y, p.z),
    region: (p) => openRegion(look, { x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) }),
    words: () => `not into a cave ${gearRefusal(caveGearOf(bot), countInventory(bot.inventory.slots))}`
  };
}

/** 13n2: the start's open space is followed this far (cells) and this far across (each way) at most. */
export const REGION_CELLS = 8000;
export const REGION_SPAN = 32;

/**
 * 13n2: the open cells (air, not water nor lava) joined face to face to the body's cells at `feet` (its feet's and its
 * head's), within REGION_SPAN of it, REGION_CELLS at most, as a test (pure): the space a stair begins in.
 */
export function openRegion(lookup: SealLookup, feet: Cell, cells = REGION_CELLS, span = REGION_SPAN): CaveTest {
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const open = (x: number, y: number, z: number): boolean => {
    const b = lookup(x, y, z);
    return !!b && b.boundingBox === "empty" && !LIQUID.has(b.name);
  };
  const seen = new Set<string>();
  const queue: Array<[number, number, number]> = [];
  for (const dy of [0, 1]) {
    if (open(feet.x, feet.y + dy, feet.z)) {
      seen.add(key(feet.x, feet.y + dy, feet.z));
      queue.push([feet.x, feet.y + dy, feet.z]);
    }
  }
  for (let q = 0; q < queue.length && seen.size < cells; q++) {
    const [x, y, z] = queue[q];
    for (const [fx, fy, fz] of FACES) {
      const nx = x + fx;
      const ny = y + fy;
      const nz = z + fz;
      if (Math.max(Math.abs(nx - feet.x), Math.abs(ny - feet.y), Math.abs(nz - feet.z)) > span) continue;
      const k = key(nx, ny, nz);
      if (seen.has(k) || !open(nx, ny, nz)) continue;
      seen.add(k);
      queue.push([nx, ny, nz]);
    }
  }
  return (x, y, z) => seen.has(key(x, y, z));
}
