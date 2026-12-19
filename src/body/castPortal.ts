// The speedrunners' bucket-cast Nether portal (5m, the user's scheme): a portal frame cast at a lava
// lake's straight edge with one water bucket (12a, the owner's word: the water poured at step 2 frees the
// bucket for the lava; at step 9 it takes the water up from (1,1,1) and sets it at (0,1,4), free again for
// the rest of the lava; at step 11 it takes the water back up), no obsidian mined, no diamond
// pickaxe. The scheme, in coordinates relative to the edge, written (x, z, y), y the height: the edge
// is 4 lava blocks (1,0,1) (1,1,1) (1,2,1) (1,3,1); x goes from the shore into the lake, z along the
// edge; (0,0,1) is the shore block right beside the edge's first block. The portal stands in the
// plane x = 1, its frame (1,1..2,0) at the bottom, (1,0,1..3) and (1,3,1..3) the sides, (1,1..2,4)
// the top; the corner (1,0,4) a helper block.
//  1. A helper block at (1,2,1).
//  2. Water against its side into (1,1,1): (1,0,1) and (2,1,1) turn to obsidian.
//  3. The helper taken away: (1,3,1) and (2,2,1) turn to obsidian.
//  4. The water left; the two blocks under it, (1,1,0) and (1,2,0), dug out (unless obsidian) and lava
//     poured into each: the frame's floor.
//  5. A tower of 3 on (0,0,1): (0,0,2) (0,0,3) (0,0,4).
//  6. A block against the tower's top on the lake side: (1,0,4).
//  7. Two helpers at (0,2,2) and (0,3,2), so the water does not run over the lake.
//  8. Air at (0,1,2) (0,1,3) (0,1,4) and (-1,1,2).
//  9. The first water taken back from (1,1,1) and placed against the tower's top side into (0,1,4).
// 10. Lava into the frame's other cells, each turning to obsidian by the water: (1,0,2) (1,0,3) (1,1,4)
//     (1,2,4) (1,3,2) (1,3,3).
// 11. The water taken back from (0,1,4); the portal lit.
// Every step checked with blockAt; a step that does not come out as it should throws ActionError
// "failed" naming the step. The lava for each pour is scooped from the lake (cells off the frame).
// 18i: the helpers of step 7 are full blocks (leaf litter or grass in their cell is none: z18b-s2), checked again before step 10
// at every call; besides keeping the water off the lake they hold the water of step 9 at y 3, where it falls from (0,2,4) onto
// (0,2,2) and runs to (0,3,3) and the opening's (1,2,3): without (0,2,2), (1,3,3) does not turn (5m).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { mine, place, REPLACEABLE } from "./blocks";
import { throwIfAborted, waitFor, type ActionContext } from "./context";
import { lookDirection, serverFeetOf, type Look } from "./aim";
import { clickPoint, EYE_CROUCHED, EYE_UPRIGHT, eyesAgree, pourAstray, serverEyeHeights } from "./pourAim";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { defaultNavTimeout, goTo, intoTheMiddle, runGoal, stopNavigation } from "./nav";
import { pillar } from "./pillar";
import { lineOfSight } from "./sight";
import { useOn } from "./use";
import { blockSight, eyesAt, eyesOf, faceName, faceSight } from "./vanilla";
import { placingOwn, setNoPlaceZone, zoneAround, zonePlaceCost } from "./noPlaceZone";
import { carvePathRules, carveSite, findCastSite, frameKey, type FoundSite } from "./castFind";
import { cellsOnLine, planRoom, reachableOnFoot, planSite, rockToDig, type SitePlan } from "./castSite";
import { castMemory, lastResortWord } from "./castMemory";
import { castFrames, frameToResume, FRAME_CELLS, lakeCastFailed, noteCastFrame, noteFrameLit, noteFrameStopped, notePortalCast, type CastFrame } from "./lavaLakes";
import { bucketHint, roomForCast, stillWaterInSight, waterForCast } from "./castKit";
import { clearLine, fillable, FRONT, FRONT_WAY, frontWhy } from "./castFront";
import { freeSlots, throwOutJunk } from "./junk";
import { bodyCells } from "./wayOut";

/**
 * 18i (docs/phases/18i.md), z18b-s2 at 59 to 64 min: step 10 failed three times at (1,3,3), "stayed lava (taken back): the water
 * does not reach it". Leaf litter stood in the helper's cell (0,2,2): step 7 placed only into air and took any other name but water
 * for its helper; the water of step 9 washed the litter away and fell past y 3 to the shore (castPathRules' note), and the calls back
 * at the frame took step 7 as done. Each change behind its knob:
 * - `recheck` (the owner's word, 2026-12-03: "check the helpers again and set a missing one again"): a helper is a full block (no
 *   plant, fire, water or air: helpersGone); step 7 sets one into any other cell, at every call where step 9 is not done, and before
 *   step 10 (every call that comes to it, a call back's too) the helpers are checked and a missing one set again.
 * - `lastResort` (the owner's word: "only as an emergency, never the standard"): a frame cell whose lava stayed lava (taken back)
 *   after the helpers are whole, turned after the other cells by water set beside it from outside the frame (lastResortSpots), the
 *   lava poured in, the water taken back.
 * - `callBack`: a call back at a frame begun whose water stands in it takes none of that water for its kit (waterForCast's walk to
 *   the frame's own water at (0,1,4) towered on the front stand's way, (2,1,2) and (2,1,3): "(2,1,2) is cobblestone, no room to
 *   stand" in the second and third calls), and from within `near`'s 4 of the frame's stand it walks no bare walk there (the front
 *   stand is 3.2 off it): the cast's own ways move it under the cast's rules.
 */
export const castHelperKnobs = { recheck: true, lastResort: true, callBack: true };

/** 18i: the scheme's helpers that hold the water of step 9 at y 3 (castPathRules' note), (0,2,2) and (0,3,2). */
export const WATER_HELPERS: Array<[number, number, number]> = [[0, 2, 2], [0, 3, 2]];

/**
 * 18i: the helpers of WATER_HELPERS that are not there (pure): a cell with no full block, whatever it holds (air, the water of a cast,
 * leaf litter, grass, fire). z18b-s2's step 7 found leaf litter in (0,2,2) and took it for the helper.
 */
export function helpersGone(blockAt: (p: Vec3) => { boundingBox: string } | null, f: EdgeFrame): Array<[number, number, number]> {
  return WATER_HELPERS.filter(([x, z, y]) => blockAt(cellOf(f, x, z, y))?.boundingBox !== "block");
}

/** 18i: the frame's own cells and its opening (scheme), where the last resort puts no water. */
const OPENING: Array<[number, number, number]> = [[1, 1, 1], [1, 2, 1], [1, 1, 2], [1, 2, 2], [1, 1, 3], [1, 2, 3]];

/**
 * 18i, the last resort (pure): the cells beside the frame cell `c` outside the frame and its opening where its water may go, best
 * first: the shore's side (x 0, where the stands are), along the edge (beyond the frame's ends, a corner), over it, the lake's side
 * last (its water runs over the lake). Whether one is open and has a face to pour against is the caller's.
 */
export function lastResortSpots(c: [number, number, number]): Array<[number, number, number]> {
  const [x, z, y] = c;
  const near: Array<[number, number, number]> = [[x - 1, z, y], [x, z - 1, y], [x, z + 1, y], [x, z, y + 1], [x + 1, z, y]];
  const frame = [...OPENING, ...FRAME_CELLS].map((q) => q.join(","));
  return near.filter((q) => !frame.includes(q.join(",")) && !(q[0] === 0 && q[1] === 0 && q[2] >= 2 && q[2] <= 4));
}


/** Blocks a helper may be, best first. */
const HELPER_BLOCKS = ["cobblestone", "cobbled_deepslate", "netherrack", "stone", "dirt", "andesite", "diorite", "granite", "deepslate", "blackstone", "end_stone"];
/** Helper blocks the scheme places: (1,2,1), the tower's 3, (1,0,4), (0,2,2), (0,3,2); a spare for a 3-long edge. */
export const HELPERS_NEEDED = 8;
const SIDES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];
const FACES = [new Vec3(0, 1, 0), new Vec3(0, -1, 0), ...SIDES];

export interface EdgeFrame {
  /** The world cell of (0, 0, 0). */
  origin: Vec3;
  /** From the shore into the lake (x). */
  lake: Vec3;
  /** Along the edge (z). */
  along: Vec3;
}

/** The world cell of the scheme's (x, z, y). */
export function cellOf(f: EdgeFrame, x: number, z: number, y: number): Vec3 {
  return f.origin.plus(f.lake.scaled(x)).plus(f.along.scaled(z)).offset(0, y, 0);
}

/** The scheme's (x, z, y) of a world cell. */
export function schemeOf(f: EdgeFrame, p: Vec3Like): [number, number, number] {
  const dx = Math.floor(p.x) - f.origin.x;
  const dz = Math.floor(p.z) - f.origin.z;
  // + 0: no -0 from an axis of -1 times 0.
  return [dx * f.lake.x + dz * f.lake.z + 0, dx * f.along.x + dz * f.along.z + 0, Math.floor(p.y) - f.origin.y];
}

/**
 * The pathfinder's rules while the frame is cast (5m), each above its cut-off: it digs no block of
 * the construct's box (-1,-1,0) to (2,4,5), and steps into none of the frame's plane and the cells
 * behind it (x 1 and 2, z -1 to 4), where no stand cell of the scheme lies. In the edge-of-3 test the
 * walk to lava in the channel went through the frame's opening, into the water at (1,2,1), and to
 * climb back out to the shore the pathfinder dug the helper at (0,2,2); the water then ran past y 3,
 * and (1,3,3) did not turn. The scheme's own digs (mine) are not the pathfinder's.
 */
export function castPathRules(f: EdgeFrame): { dig: (b: { position?: Vec3Like }) => number; step: (b: { position?: Vec3Like }) => number } {
  return {
    dig: (b) => {
      if (!b.position) return 0;
      const [x, z, y] = schemeOf(f, b.position);
      return x >= -1 && x <= 2 && z >= -1 && z <= 4 && y >= 0 && y <= 5 ? 1000 : 0;
    },
    step: (b) => {
      if (!b.position) return 0;
      const [x, z, y] = schemeOf(f, b.position);
      return x >= 1 && x <= 2 && z >= -1 && z <= 4 && y >= 1 && y <= 6 ? 1000 : 0;
    }
  };
}

type Lookup = (p: Vec3) => { name: string; boundingBox: string; getProperties?: () => Record<string, unknown> } | null;
const isLava = (b: ReturnType<Lookup>): boolean => b?.name === "lava";
const isStill = (b: ReturnType<Lookup>): boolean => isLava(b) && Number((b?.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) === 0;
const solid = (b: ReturnType<Lookup>): boolean => b?.boundingBox === "block";
const open = (b: ReturnType<Lookup>): boolean => !!b && b.boundingBox === "empty" && b.name !== "lava" && b.name !== "water";

/**
 * Whether the frame fits the place: the edge's lava (4 still blocks, or 3 with a block where the
 * fourth goes when `three` is allowed), the shore beside it solid with room to stand, the frame's
 * room above the edge open, the cells behind the edge not open (lava or a block). Why not, or "".
 */
export function frameFits(blockAt: Lookup, f: EdgeFrame, three = false): string {
  const at = (x: number, z: number, y: number) => blockAt(cellOf(f, x, z, y));
  for (let z = 0; z <= 3; z++) {
    if (!isStill(at(1, z, 1)) && !(three && z === 3 && solid(at(1, z, 1)) && at(1, z, 1)?.name !== "bedrock")) return `the edge at (1,${z},1) is ${at(1, z, 1)?.name ?? "unloaded"}, not still lava`;
    if (!solid(at(0, z, 1))) return `the shore at (0,${z},1) is ${at(0, z, 1)?.name ?? "unloaded"}`;
    for (let y = 2; y <= 4; y++) if (!open(at(1, z, y))) return `(1,${z},${y}) over the edge is ${at(1, z, y)?.name ?? "unloaded"}, not open`;
    if (!open(at(0, z, 2)) || !open(at(0, z, 3))) return `no room to stand at (0,${z},2)`;
  }
  for (const z of [1, 2]) {
    if (open(at(2, z, 1))) return `(2,${z},1) behind the edge is open: the water would run on`;
    if (at(1, z, 0)?.name === "bedrock") return `(1,${z},0) under the edge is bedrock`;
  }
  if (!solid(at(-1, 1, 1)) && !solid(at(-1, 2, 1))) return "no ground behind the shore to stand on";
  return "";
}

/** The frames that fit round still lava in sight within `within`, the nearest first; 3-long edges after 4-long ones. */
export function findFrames(blockAt: Lookup, sources: Vec3[], from: Vec3): Array<{ frame: EdgeFrame; three: boolean }> {
  const out: Array<{ frame: EdgeFrame; three: boolean; d: number }> = [];
  const seen = new Set<string>();
  for (const s of sources) {
    for (const lake of SIDES) {
      for (const along of SIDES) {
        if (along.x === lake.x && along.z === lake.z) continue;
        if (along.x === -lake.x && along.z === -lake.z) continue;
        // s is (1,0,1): origin = s - lake - (0,1,0).
        const origin = s.minus(lake).offset(0, -1, 0);
        const frame = { origin, lake, along };
        const key = `${origin}|${lake}|${along}`;
        if (seen.has(key)) continue;
        seen.add(key);
        for (const three of [false, true]) {
          if (frameFits(blockAt, frame, three) === "") {
            out.push({ frame, three, d: cellOf(frame, 0, 0, 2).distanceTo(from) });
            break;
          }
        }
      }
    }
  }
  return out.sort((a, b) => Number(a.three) - Number(b.three) || a.d - b.d).map(({ frame, three }) => ({ frame, three }));
}

export interface CastPortalResult {
  lit: boolean;
  /** The scheme's (0,0,0) and its axes. */
  at: Vec3Like;
  lake: Vec3Like;
  along: Vec3Like;
  /** The steps done, in order, as checked. */
  steps: string[];
  /** Lava buckets poured, water placed. */
  lava: number;
  water: number;
  seconds: number;
  /** How the site was found (castFind.ts), and the blocks dug to make it. */
  found: string[];
  dug: number;
  /** The lava fetches (5m3): fetchLava's calls, its walks to a stand by the lake, buckets filled, seconds in all; the stands dug out at the back one over the lava's level (7u). */
  fetches: { trips: number; walks: number; fills: number; seconds: number; standsDug: number; freed?: number };
  /** When the cast was made in a room dug beside the lake (5m3): its door (x, z), the door's kind, the entry's feet cell (scheme coordinates). */
  room?: { door: [number, number]; kind: "down" | "sill"; entry: [number, number, number] };
  /** 9c: the call went back to a frame it had begun before and finished it there (what stood done then). */
  resumed?: string;
  /** 9c: the portal was the one cast before: the call went to it, nothing was built. */
  known?: boolean;
}

/** 9c: how far from the eyes a point of the lava's top is in the bucket's reach (the player's 4.5, a hair under). */
export const AIM_REACH = 4.4;
/** 9c: the points of a lava's top besides its middle the aim takes (use.ts liquidPoint's, towards the corners). */
const AIM_CORNERS: Array<[number, number]> = [[0.3, 0.3], [0.3, -0.3], [-0.3, 0.3], [-0.3, -0.3]];

/** 13c: how many cells the walk to a stand for the lava may look at (castSite reachableOnFoot) before it is called not to be walked to. */
export const STAND_WALK_NODES = 20000;

/** About how long a room beside the lake takes to dig out and cast: none is planned with less time left (5m3). */
export const ROOM_SECONDS = 240;

/**
 * The pathfinder's rule while a room is dug out and cast (5m3): it digs nothing in the room's box and
 * the rock round it, (-2..2, -2..5, -1..7) in the scheme's coordinates: a dig of its own there could open
 * the room to the lake (the water's run) or let lava in. The room's own digs are carveSite's.
 */
export function roomPathRule(f: EdgeFrame): (b: { position?: Vec3Like }) => number {
  return (b) => {
    if (!b.position) return 0;
    const [x, z, y] = schemeOf(f, b.position);
    return x >= -2 && x <= 2 && z >= -2 && z <= 5 && y >= -1 && y <= 7 ? 1000 : 0;
  };
}

const carried = (bot: Bot, name: string): number => bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);
const BUCKETS = ["bucket", "water_bucket", "lava_bucket"];

/**
 * Whether filling a bucket now would lose it (5m3): the empty buckets in a stack of two or more and no
 * free slot. In the game a bucket filled from a stack goes to a free slot, and with none it drops to
 * the floor; one alone turns in its own slot. The coordinator's r1 (2026-11-19): the site's 27
 * digs filled the inventory, three buckets went into the lava fetches and two came out, and step 9 found
 * no bucket for the water.
 */
export function fillLosesBucket(items: Array<{ name: string; count: number }>, free: number): boolean {
  return free <= 0 && items.some((i) => i.name === "bucket" && i.count >= 2);
}

/** The cast's buckets carried, by kind. */
export interface CastBuckets {
  water: number;
  empty: number;
  lava: number;
}

const bucketsOf = (bot: Bot): CastBuckets => ({ water: carried(bot, "water_bucket"), empty: carried(bot, "bucket"), lava: carried(bot, "lava_bucket") });

/**
 * 12a, the owner's word (2026-11-27): "for the portal cast he needs only one water bucket": the water poured at the edge
 * for the first obsidian frees the bucket for the lava; at the helper pillar's top the water is taken up from where it
 * stands and set again, the bucket free again; at the end the water is taken back up. What the buckets lack (pure), or
 * null: none with a water bucket, or with an empty bucket and still water in sight to fill it at (the cast fills it
 * itself, castKit's waterForCast). A second bucket is used when carried (step 9's lava before the water runs), never needed.
 */
export function castBucketsMissing(b: CastBuckets, waterNear: boolean): string | null {
  if (b.water > 0) return null;
  if (b.empty > 0 && waterNear) return null;
  if (b.empty > 0) return "a water_bucket (the empty bucket filled at still water: none in sight here)";
  if (b.lava > 0) return "a water_bucket (the lava_bucket emptied into lava and filled at still water)";
  return "a water_bucket (one bucket does the whole cast)";
}

/**
 * 12a: whether step 9 fills a bucket of lava before the water moves (pure): only with a bucket to spare beside the one
 * that takes the water up from (1,1,1) (`waterAtEdge`; at a frame come back to with the water carried, any empty one).
 * With one bucket there is none: it takes the water, and step 10's first lava is fetched after the water runs, from the
 * stand found or dug out beyond its run before (standForAfterTheWater).
 */
export function lavaBeforeTheWater(b: CastBuckets, waterAtEdge: boolean): boolean {
  return b.lava === 0 && b.empty > (waterAtEdge ? 1 : 0);
}

/**
 * 12a: whether the water of step 9, set aside to get down off a raised stand (dryForWalk), goes back to (0,1,4) at once
 * (pure): when it took the only bucket, so none is left for the lava fetched next.
 */
export function waterBackAtOnce(b: CastBuckets): boolean {
  return b.empty === 0 && b.lava === 0;
}

/** Lava's spread delay in the overworld, in game ticks (water's is 5). */
export const LAVA_SPREAD_TICKS = 30;
/** How often the server tells the client the world's age, in game ticks (mineflayer's bot.time.age). */
export const AGE_HEARD_EVERY = 20;

/**
 * 12a: whether the helper at (1,2,1) may go after lava was poured into the row's far end (1,3,1) (pure): `heardSince` is
 * the world age heard now less the one heard right after the pour. A source just poured has its first spread scheduled
 * LAVA_SPREAD_TICKS after the pour; the helper dug before that tick has run lets the lava into (1,2,1) ahead of the water
 * (whose spread comes 5 ticks after the dig): the flowing lava meets the water there and turns to cobblestone, and (1,3,1)
 * stays lava (server 7, castLake9o.itest and castPortal.itest's 3-long edge: the helper dug, (1,2,1) cobblestone again
 * half a second later, "(1,3,1) is lava, not obsidian"). Once that tick has run with nowhere to go, the dig starts the
 * lava's next 30 ticks and the water's 5, and the water reaches (1,3,1) first, as on the line, which poured the row's end
 * before step 1. The age is heard once a second, so the one heard at the pour lies up to 19 ticks before it: 50 heard
 * means more than 30 gone by.
 */
export function helperMayGo(heardSince: number): boolean {
  return heardSince >= LAVA_SPREAD_TICKS + AGE_HEARD_EVERY;
}

/** 12a: a failure at a lava cell noted by its key (pure, in place): two and the cell is left (lavaFromHere, ordinaryPick). */
export function noteLavaFailed(failed: Map<string, number>, key: string): void {
  failed.set(key, (failed.get(key) ?? 0) + 1);
}

/**
 * The lava cell to fill from where the bot stands (pure): the first of `cells` (nearest first) in reach with fewer than
 * two failures noted. 12a: a fill that changed nothing is noted too (castCave9c.itest 10 with one bucket: (1,8,1), the
 * cell nearest the stand dug out for step 10, lay on a sight line the server's aim clipped by a hair, and the same fill
 * was tried eight times; the line had filled it from there before the water, the bot standing a few hundredths over).
 */
export function lavaFromHere<T extends { toString(): string }>(cells: T[], failed: Map<string, number>, inReach: (p: T) => boolean): T | undefined {
  return cells.find((p) => (failed.get(p.toString()) ?? 0) < 2 && inReach(p));
}

/** 12a: one piece of the cast's bucket work and the buckets after it (castBucketLedger). */
export interface BucketStep {
  step: string;
  act: "pour water" | "fill lava" | "pour lava" | "take water";
  buckets: CastBuckets;
}

/**
 * 12a: the cast's bucket work in castOnce's order (pure), for a kit and a site: step 2's water into (1,1,1); in a room the
 * row's first cell (1,0,1), into which that water ran, filled with lava; at a 3-long edge or in a room the row's far end
 * (1,3,1) filled while the helper still parts it from the water (step 3 then turns it); step 4's floor, a cell at a
 * time (a shallow lake or a room: at a deep one the water turns the lava under it); step 9's lava before the water when a
 * bucket is to spare (lavaBeforeTheWater), the water taken up from (1,1,1) and set at (0,1,4); step 10's six cells, a
 * bucket at a time; step 11's water taken back. Throws naming the step that finds no bucket for its work.
 */
export function castBucketLedger(kit: CastBuckets, site: { room?: boolean; three?: boolean; deep?: boolean } = {}): { steps: BucketStep[]; lava: number } {
  const b = { ...kit };
  const steps: BucketStep[] = [];
  let lava = 0;
  const act = (step: string, what: BucketStep["act"]): void => {
    const need: keyof CastBuckets = what === "pour water" ? "water" : what === "pour lava" ? "lava" : "empty";
    if (b[need] <= 0) throw new Error(`${step}: no ${need === "empty" ? "empty" : need} bucket to ${what}`);
    b[need]--;
    if (what === "pour water" || what === "pour lava") b.empty++;
    else if (what === "fill lava") b.lava++;
    else b.water++;
    if (what === "pour lava") lava++;
    steps.push({ step, act: what, buckets: { ...b } });
  };
  const lavaInto = (step: string): void => {
    if (b.lava === 0) act(step, "fill lava");
    act(step, "pour lava");
  };
  act("2 water into (1,1,1)", "pour water");
  if (site.room) lavaInto("2 the room's (1,0,1)");
  if (site.room || site.three) lavaInto(site.room ? "3 the room's (1,3,1)" : "3 the edge made 4 long");
  if (site.room || !site.deep) for (const z of [1, 2]) lavaInto(`4 the floor (1,${z},0)`);
  if (lavaBeforeTheWater(b, true)) act("9 lava before the water runs", "fill lava");
  act("9 the water up from (1,1,1)", "take water");
  act("9 the water into (0,1,4)", "pour water");
  for (const c of ["(1,0,2)", "(1,0,3)", "(1,1,4)", "(1,2,4)", "(1,3,2)", "(1,3,3)"]) lavaInto(`10 lava into ${c}`);
  act("11 the water back from (0,1,4)", "take water");
  return { steps, lava };
}

/**
 * What the cast needs and is missing, as a player checks before going to the lake. `waterNear`: still water in sight to
 * fill an empty bucket at (looked for when not given and it matters).
 */
export function castMissing(bot: Bot, options: { waterNear?: boolean; frameWater?: boolean } = {}): string[] {
  const missing: string[] = [];
  const b = bucketsOf(bot);
  const waterNear = b.water === 0 && b.empty > 0 ? (options.waterNear ?? stillWaterInSight(bot).length > 0) : false;
  // 13c: a frame come back to with its water standing in it (frameWater): that water is the cast's, any bucket carried does the
  // rest (a lava bucket of a fetch the cut stopped pours on; step 11 takes the water back).
  const bucket = options.frameWater && b.water + b.empty + b.lava > 0 ? null : castBucketsMissing(b, waterNear);
  if (bucket) missing.push(bucket);
  if (carried(bot, "flint_and_steel") === 0) missing.push("flint_and_steel");
  const helpers = HELPER_BLOCKS.reduce((n, name) => n + carried(bot, name), 0);
  if (helpers < HELPERS_NEEDED) missing.push(`${HELPERS_NEEDED - helpers} more helper blocks (cobblestone, dirt, netherrack...; ${HELPERS_NEEDED} wanted)`);
  return missing;
}

function helperName(bot: Bot): string {
  const name = HELPER_BLOCKS.find((n) => carried(bot, n) > 0);
  if (!name) throw new ActionError("missing_item", "no helper blocks left (cobblestone, dirt, netherrack...)", { item: "cobblestone" });
  return name;
}

/** The world's age as the client last heard it (the server sends it once a second), or null. */
function worldAge(bot: Bot): number | null {
  const age = (bot as { time?: { age?: unknown } }).time?.age;
  return typeof age === "number" && Number.isFinite(age) ? age : null;
}

async function ticks(bot: Bot, n: number): Promise<void> {
  let count = 0;
  await new Promise<void>((resolve) => {
    const onTick = (): void => {
      if (++count >= n) {
        bot.removeListener("physicsTick", onTick);
        resolve();
      }
    };
    bot.on("physicsTick", onTick);
  });
}

/**
 * Empties the bucket in hand into `cell` (which may hold air, water or lava), against a solid
 * neighbour's face the eyes see (the crosshair checked on it), as a player does. The neighbour can be
 * named; else the first seen. False when none is seen from here.
 */
/** Why the last emptyInto found no face (each support's reason), for the cast's trail. */
let lastPourWhy = "";
/** 12u: how long a pour waits for the server's pose to be heard after the sneak key changed (a tick and a trip). */
export const POSE_HEARD_MS = 600;
/** 12u: ticks after the sneak key went up before a pour's aim: the server's pose follows the key at its next tick. */
export const POSE_TICKS = 3;
const heardEyeHeight = (bot: Bot): number => (bot.entity as { eyeHeight?: number }).eyeHeight ?? EYE_UPRIGHT;
export async function emptyInto(ctx: ActionContext, item: "water_bucket" | "lava_bucket", cell: Vec3, prefer?: Vec3): Promise<boolean> {
  const { bot } = ctx;
  // 12u: aimed from the eyes the server clicks from. The stands set the sneak key just before most pours, and the line's
  // stopNavigation in the hand below let go of it again between the aim and the click: the server's pose (it follows the key at
  // its next tick) was crouched at the click whenever a tick fell between the two keys, the aim from the upright eyes (z11p-s3:
  // the lava into the bot's own cell, pourAim.ts; on the place 8 clicks of 24). Now the pose is settled before the aim, the one
  // the line's click had in most cases: crouched when the crouch is heard already (the sneak held), else upright (a sneak just
  // set let go, as the line's hand did); the key's ticks waited out and mineflayer's eye height (the server's pose heard) that
  // pose's before the sight is taken; with no face in sight from where it stands nothing is let go (as on the line).
  let settled = false;
  const settle = async (): Promise<void> => {
    settled = true;
    // The bucket in hand first, while the sneak still holds the body against the water's push (the line equipped it under the
    // held sneak: castSite.itest's z1, a wet stand, drifted off its sight during the equip once the sneak was let go first).
    await ctx.hand.run(() => equipUnlocked(ctx, item));
    const sneak = bot.getControlState("sneak");
    const crouched = sneak && heardEyeHeight(bot) < (EYE_UPRIGHT + EYE_CROUCHED) / 2;
    stopNavigation(bot);
    if (crouched) bot.setControlState("sneak", true);
    else if (sneak) {
      // Still while the server's pose rises (pour's own rule before a click, "still and upright").
      for (let i = 0; i < POSE_TICKS; i++) {
        bot.entity.velocity.x = 0;
        bot.entity.velocity.z = 0;
        await ticks(bot, 1);
      }
      bot.entity.velocity.x = 0;
      bot.entity.velocity.z = 0;
    }
    if (!eyesAgree(crouched, heardEyeHeight(bot))) await waitFor(ctx, () => eyesAgree(crouched, heardEyeHeight(bot)), POSE_HEARD_MS, 25);
  };
  const supports = (prefer ? [prefer] : FACES.map((f) => cell.minus(f))).filter((p) => solid(bot.blockAt(p)));
  const whys: string[] = [];
  lastPourWhy = supports.length ? "" : "no solid block beside it";
  // 13c: the point clicked is one whose stepped look (mineflayer's 0.15-degree steps) meets the face, a step round it too
  // (pourAim.ts clickPoint); faceSight's own point, which may lie 0.005 inside the face's edge, only says why when there is none.
  const look = (): Look => ({ yaw: bot.entity.yaw, pitch: bot.entity.pitch });
  for (const support of supports) {
    const face = cell.minus(support);
    let seen = faceSight(bot.world, eyesOf(bot), support, face);
    let point = clickPoint(bot.world, eyesOf(bot), look(), support, face);
    if ((point || "sight" in seen) && !settled) {
      await settle();
      seen = faceSight(bot.world, eyesOf(bot), support, face);
      point = clickPoint(bot.world, eyesOf(bot), look(), support, face);
    }
    if (!point) {
      whys.push(`${bot.blockAt(support)?.name} ${support}: ${"sight" in seen ? `its ${faceName(face)} in sight only in a strip at its edge, narrower than the look's steps` : seen.why}`);
      lastPourWhy = whys.join("; ");
      continue;
    }
    let done = false;
    await ctx.hand.run(async () => {
      await equipUnlocked(ctx, item);
      // 12u: the navigation stopped before the aim (above), the keys not let go again here.
      // 13c: the point again from the look as it is now, the last step before the turn.
      const at = clickPoint(bot.world, eyesOf(bot), look(), support, face) ?? point;
      await bot.lookAt(at, true);
      // 13c: the crosshair from the eyes. mineflayer's blockAtCursor casts its ray from the head's top (position + height: 1.8, 1.5
      // crouched), not from the eyes the server clicks from (1.62, 1.27): past a face's edge it met nothing or another face
      // (castLake9o.itest and castSite.itest's z1 at (1,0,3), "the crosshair met nothing", "on face 5, not 0", on both trees).
      const cursor = bot.world.raycast(eyesOf(bot), lookDirection(look()), 4.5) as unknown as (Block & { face?: number }) | null;
      if (!cursor || !cursor.position.equals(support)) {
        whys.push(`${support}: the crosshair met ${cursor ? `${cursor.name} ${cursor.position}` : "nothing"}`);
        lastPourWhy = whys.join("; ");
        return;
      }
      // The face that opens into `cell`, as prismarine numbers them: the bucket empties into the cell
      // beside the face the crosshair is on (5m2, p1 b: a pour left (1,0,2) air, the lava elsewhere).
      const want = face.y < 0 ? 0 : face.y > 0 ? 1 : face.z < 0 ? 2 : face.z > 0 ? 3 : face.x < 0 ? 4 : 5;
      if (cursor.face !== undefined && cursor.face !== want) {
        whys.push(`${support}: the crosshair on face ${cursor.face}, not ${want}`);
        lastPourWhy = whys.join("; ");
        return;
      }
      // 12u: the click empties the bucket into `cell` from every eye the server may click from (the sneak key's pose, and the
      // one heard while it is not that yet), or it is not made: never into the bot's own cell or anywhere else unplanned.
      const astray = pourAstray(bot.world, serverFeetOf(bot), serverEyeHeights(bot.getControlState("sneak"), heardEyeHeight(bot)), lookDirection({ yaw: bot.entity.yaw, pitch: bot.entity.pitch }), cell);
      if (astray) {
        whys.push(`${support}: ${astray}`);
        lastPourWhy = whys.join("; ");
        return;
      }
      bot.activateItem();
      done = true;
    });
    if (done) {
      await ticks(bot, 6);
      return true;
    }
  }
  return false;
}

/**
 * castPortal: finds a site at a lava lake (castFind.ts: the lava in sight, along its shore, towards lava
 * heard, deep down one over the lakes' top), digs it out (castSite.ts: the rock over the edge and where
 * the bot stands), casts the frame by the scheme above and lights it. Throws missing_item first with
 * what is missing; not_found when no site is found (with what the search did); failed naming the step
 * that did not come out. Every not_found and failed counts in the cast memory (7u), and after
 * LAST_RESORT_AFTER of them the error names the last resort, the obsidian frame (told, never done here).
 */
export async function castPortal(ctx: ActionContext, options: { maxSeconds?: number; roomOnly?: boolean } = {}): Promise<CastPortalResult> {
  const { bot } = ctx;
  const mem = castMemory(bot);
  /** 9c: the lava of the site the call took (its lake), and the frame it built at, for the book (lavaLakes.ts). */
  const taken: Taken = { lava: [], frame: null, resumed: false };
  // 9c (the owner's word): the cast's own portal, or a frame it began, before any new site.
  const back = normalizeDimension(bot.game?.dimension) === "overworld" && bot.entity ? frameToResume(castFrames(bot), bot.entity.position) : null;
  try {
    const r = await castOnce(ctx, options, taken, back);
    if (r.lit) {
      notePortalCast(bot);
      if (taken.frame) noteFrameLit(taken.frame);
      // Into the brain's places too (recorder.ts: a portal), as a crafting table set down is.
      // The opening's first cell, (1,1,1).
      if (!r.known) ctx.report?.({ type: "placed", block: "nether_portal", position: { x: r.at.x + r.lake.x + r.along.x, y: r.at.y + 1, z: r.at.z + r.lake.z + r.along.z }, dimension: normalizeDimension(bot.game?.dimension) });
    }
    return r;
  } catch (error) {
    // The step and its cause, without the steps done (the book keeps those) or the water's word.
    if (taken.frame) noteFrameStopped(taken.frame, error instanceof ActionError && error.code === "aborted" ? "cut" : (error instanceof Error ? error.message : String(error)).replace(/^bucket-cast portal, /, "").replace(/ \(done: [\s\S]*$/, ""), taken.resumed);
    if (error instanceof ActionError && (error.code === "not_found" || error.code === "failed")) {
      // 10w: only a lava fall or stream in sight is no failed cast (it does not count towards the last resort).
      if (error.data.noLake !== true) mem.fails++;
      // 9c: a lake a cast failed at is not offered again (z7d-s3: exploreCave stopped at it four times after).
      if (error.code === "failed" && taken.lava.length > 0) lakeCastFailed(bot, taken.lava, error.message.replace(/^bucket-cast portal, /, "").slice(0, 100));
      if (taken.frame && !taken.frame.lit) error.message += taken.frame.left ? ` The frame begun there is left now (${taken.frame.left}).` : ` The frame begun stays remembered: mc.castPortal() goes back to it and finishes it.`;
      error.message += lastResortWord(mem.fails);
    }
    throw error;
  }
}

/** 9c: what a call took, for the book: the lava of its site, the frame it built at, whether it came back to one. */
interface Taken {
  lava: Vec3[];
  frame: CastFrame | null;
  resumed: boolean;
}

/** 9c: whether the frame begun is still there to finish: the edge's first cell lava, obsidian, water or dug (not built over). */
function frameStands(name: (x: number, z: number, y: number) => string): boolean {
  return ["lava", "obsidian", "water", "air", "cave_air"].includes(name(1, 0, 1));
}

async function castOnce(ctx: ActionContext, options: { maxSeconds?: number; roomOnly?: boolean }, taken: Taken = { lava: [], frame: null, resumed: false }, back: CastFrame | null = null): Promise<CastPortalResult> {
  const { bot } = ctx;
  const started = Date.now();
  const mem = castMemory(bot);
  const kitSaid: string[] = [];
  // A free slot made by the body (7u: 132.7, 183.5 and 226.2 min ended at once with inventory_full, the
  // buckets each alone in its slot): the partial stacks merged, the cast's spoil thrown out; an error only
  // when a fill would lose a bucket and no slot could be made (castKit's roomForCast). First, as a bucket
  // filled at the water from a stack of two with no slot free would drop.
  const room0 = await roomForCast(ctx, 2);
  if (room0) kitSaid.push(room0);
  // 12a: one bucket does the cast; an empty one not filled just now had no still water in sight.
  // 13c: a frame begun before whose water stands in it (step 9's at (0,1,4), or step 2's at (1,1,1)): the call goes back to it with
  // whatever bucket it carries. z11p-s3's place on server 2 (the fix's rep 5) and z11z-s3 at 67.6 min: a call cut in step 10 by the
  // surface reflex left the bucket holding a fetch's lava, and the next call refused, "needs a water_bucket (the lava_bucket emptied
  // into lava and filled at still water)" (z11z-s3's model smelted iron for a second bucket).
  const frameWaterNow = (): boolean => !!back && !back.lit && [[0, 1, 4], [1, 1, 1]].some(([x, z, y]) => {
    const w = bot.blockAt(cellOf(back.plan.frame, x, z, y));
    return w?.name === "water" && Number((w.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) === 0;
  });
  // The water bucket filled at the water in sight when a bucket is to spare (7u: 138.3 min); 10t: one alone too. 18i (castHelperKnobs.callBack):
  // not when the frame come back to holds its water: that water is the cast's (13c), and the walk to it was the pathfinder's, the cast's rules
  // not in force yet (z18b-s2's second call towered on the front stand's way (2,1,2) (2,1,3) to reach (0,1,4) from the front stand).
  const refill = castHelperKnobs.callBack && frameWaterNow() ? "" : await waterForCast(ctx);
  if (refill) kitSaid.push(refill);
  const frameWater = frameWaterNow();
  const missing = castMissing(bot, { waterNear: false, frameWater });
  if (missing.length) {
    // The iron for a bucket only with none carried; else where water was seen to fill it at.
    const none = BUCKETS.every((n) => carried(bot, n) === 0);
    const hint = missing.some((m) => /bucket/.test(m)) ? `${none ? bucketHint(bot) : ""}${refill ? `; ${refill}` : mem.water ? `; still water seen at (${mem.water.x}, ${mem.water.y}, ${mem.water.z})` : ""}` : "";
    throw new ActionError("missing_item", `the bucket-cast portal needs ${missing.join(", ")}${hint}`, { missing });
  }
  const deadline = started + (options.maxSeconds ?? 480) * 1000;
  const within = 32;
  const lavaId = bot.registry.blocksByName.lava?.id;
  const blockAt: Lookup = (p) => bot.blockAt(p) as never;
  type Rule = (b: { position?: Vec3Like }) => number;
  const movements = bot.pathfinder?.movements as unknown as { exclusionAreasPlace?: Rule[]; exclusionAreasBreak?: Rule[]; exclusionAreasStep?: Rule[] } | undefined;
  // The search's share: all but about 150 s for digging the site out and casting (r1: with maxSeconds
  // 240 the search had 60 s and ran out in its tunnel).
  const search = (): Promise<FoundSite> => findCastSite(ctx, { maxSeconds: Math.min(300, Math.max(60, (deadline - Date.now()) / 1000 - 150)), roomBy: deadline - ROOM_SECONDS * 1000, roomOnly: options.roomOnly });
  /** The site dug out (none of the pathfinder's own digs at the lake's level round it, no step over the edge). */
  const carve = async (found: FoundSite): Promise<number> => {
    const plan = found.plan;
    if (plan.digs.length === 0) return 0;
    // A room's box and the rock round it: no pathfinder dig there while it is dug out and cast (5m3).
    const roomRule = plan.room ? roomPathRule(plan.frame) : null;
    // The spoil out before the digs: what they drop is picked up as the bot walks the site (r1: 27 digs
    // filled the last two free slots before the first bucket was filled).
    if (freeSlots(bot) < 3) await throwOutJunk(ctx).catch(() => undefined);
    const rules = carvePathRules(plan.frame);
    movements?.exclusionAreasBreak?.push(rules.dig as Rule);
    if (roomRule) movements?.exclusionAreasBreak?.push(roomRule as Rule);
    // No block at or round the construct while it is dug out either (the owner's rule): the pathfinder's
    // towers and bridges on the way about the site are refused there.
    const zone = (x: number, z: number, y: number): Vec3 => cellOf(plan.frame, x, z, y);
    setNoPlaceZone(bot, zoneAround([zone(-1, -1, 0), zone(2, 4, 5)], 2, "digging out the bucket-cast portal's site"));
    const zoneRule = zonePlaceCost(bot);
    movements?.exclusionAreasPlace?.push(zoneRule as Rule);
    let dug = 0;
    try {
      dug = await carveSite(ctx, plan, deadline);
    } catch (error) {
      if (error instanceof ActionError && (error.code === "aborted" || error.code === "timeout")) throw error;
      throw new ActionError("failed", `bucket-cast portal, making the site (${found.log.join("; ")}): ${error instanceof Error ? error.message : String(error)}`, { log: found.log });
    } finally {
      setNoPlaceZone(bot, null);
      for (const [list, rule] of [[movements?.exclusionAreasBreak, rules.dig], [movements?.exclusionAreasBreak, roomRule], [movements?.exclusionAreasPlace, zoneRule]] as Array<[Rule[] | undefined, Rule | null]>) {
        const i = rule ? (list?.indexOf(rule) ?? -1) : -1;
        if (i >= 0) list!.splice(i, 1);
      }
    }
    const again = plan.room ? planRoom(blockAt as never, plan.frame, plan.room.door, found.lava) : planSite(blockAt as never, plan.frame, plan.three);
    if ("why" in again || again.plan.digs.length > 0) {
      throw new ActionError("failed", `bucket-cast portal, making the site: ${"why" in again ? again.why : `${again.plan.digs.length} blocks still to dig`} (${found.log.join("; ")})`, { log: found.log });
    }
    return dug;
  };
  /** A site not to be taken again (7u), nor one within 2 of it. */
  const leave = (p: SitePlan, why: string): void => {
    mem.badSites.push({ key: frameKey(p.frame), at: cellOf(p.frame, 0, 1, 2), why });
  };
  // 9c: back to the cast's own portal or the frame it began (the owner's word: "a portal cast already begun, or one
  // already standing, he should always find again"): to its main stand behind the shore; there the portal stands (the
  // result, nothing built), or the frame is finished, each step skipped that its blocks show done.
  let resumed: CastFrame | null = null;
  const backLog: string[] = [];
  if (back) {
    const bf = back.plan.frame;
    const at = (x: number, z: number, y: number): string => bot.blockAt(cellOf(bf, x, z, y))?.name ?? "unloaded";
    const stand = cellOf(bf, -1, 1, 2);
    const word = `(${cellOf(bf, 1, 0, 1).x}, ${cellOf(bf, 1, 0, 1).y}, ${cellOf(bf, 1, 0, 1).z})`;
    let why = "";
    // Begun means some of its obsidian stands (a frame cut before step 2 has none: a new search finds its dug site
    // again); judged before the walk when the place is loaded, and again there.
    const obsidian = (): number => FRAME_CELLS.filter(([x, z, y]) => at(x, z, y) === "obsidian").length;
    const loaded = at(1, 0, 1) !== "unloaded";
    if (loaded && obsidian() === 0) {
      back.left = "none of its obsidian stands";
      backLog.push(`the frame begun at ${word} is gone (${back.left}); a new site looked for`);
    } else if (bot.entity.position.distanceTo(stand.offset(0.5, 0, 0.5)) > (castHelperKnobs.callBack ? 4 : 3)) {
      // 18i (castHelperKnobs.callBack): from within `near`'s 4 no bare walk (from the front stand, 3.2 off, it went into the frame's box).
      await goTo(ctx, { x: stand.x, y: stand.y, z: stand.z }, { range: 2, timeoutMs: Math.max(20_000, Math.min(deadline - Date.now() - 120_000, defaultNavTimeout(bot.entity.position.distanceTo(stand)))) }).catch((e: unknown) => {
        if (e instanceof ActionError && e.code === "aborted") throw e;
        why = e instanceof Error ? e.message.slice(0, 140) : String(e);
      });
    }
    const near = bot.entity.position.distanceTo(stand.offset(0.5, 0, 0.5)) <= 4;
    const portalHere = at(1, 1, 1) === "nether_portal" || at(1, 2, 2) === "nether_portal";
    if (back.left) {
      // let go above
    } else if (back.lit && portalHere) {
      if (!near) throw new ActionError("failed", `the nether portal you cast stands at ${word}, but the way there did not come off (${why || "not reached"}): go there with mc.goTo`, { portal: cellOf(bf, 1, 1, 1) });
      taken.frame = back;
      return { lit: true, at: { x: bf.origin.x, y: bf.origin.y, z: bf.origin.z }, lake: { x: bf.lake.x, y: 0, z: bf.lake.z }, along: { x: bf.along.x, y: 0, z: bf.along.z }, steps: [], lava: 0, water: 0, seconds: Math.round((Date.now() - started) / 100) / 10, found: [`the nether portal you cast before stands at ${word}: went back to it (mc.enterPortal() goes through)`], dug: 0, fetches: { trips: 0, walks: 0, fills: 0, seconds: 0, standsDug: 0 }, known: true };
    }
    if (back.left) {
      // let go above, before the walk
    } else if (!near) {
      backLog.push(`the frame begun at ${word} not reached (${why || "not reached"}); a new site looked for`);
      noteFrameStopped(back, `not reached: ${why || "no way"}`, true);
    } else if (!frameStands(at) || obsidian() === 0) {
      back.left = obsidian() === 0 ? "none of its obsidian stands" : `its edge's first cell is ${at(1, 0, 1)} now`;
      backLog.push(`the frame begun at ${word} is gone (${back.left}); a new site looked for`);
    } else {
      resumed = back;
      taken.resumed = true;
      backLog.push(`back at the portal cast begun at ${word}${back.lit ? " (its portal gone out)" : ""} (${back.why ? `stopped: ${back.why.slice(0, 100)}; ` : ""}done: ${back.steps.join("; ") || "the site dug out"})`);
    }
  }
  let found: FoundSite;
  let dug = 0;
  if (resumed) {
    found = { plan: resumed.plan as SitePlan, log: backLog, seen: resumed.lava.length, lava: resumed.lava };
    taken.lava = found.lava;
  } else {
  found = await search();
  if (backLog.length) found.log.unshift(...backLog);
  taken.lava = found.lava;
  try {
    dug = await carve(found);
  } catch (error) {
    // The site's stands not to be got at (7u: 136.8 and 183.8 min, "could not get at (1,0,4) to dig the
    // site out ... no path"): that site left, another looked for while there is time for one.
    if (!(error instanceof ActionError) || error.code !== "failed" || !/could not get at/.test(error.message)) throw error;
    leave(found.plan, "could not get at it to dig it out");
    if (deadline - Date.now() < ROOM_SECONDS * 1000) throw error;
    const first = error.message.slice(0, 300);
    found = await search().catch((e: unknown) => {
      if (e instanceof ActionError && e.code === "not_found") e.message = `${first}; that site left, then: ${e.message}`;
      throw e;
    });
    found.log.unshift(`the first site left (${first.slice(0, 160)})`);
    taken.lava = found.lava;
    dug = await carve(found);
  }
  }
  if (kitSaid.length) found.log.unshift(...kitSaid);
  const plan = found.plan;
  // A room's box and the rock round it: no pathfinder dig there while it is cast (5m3).
  const roomRule = plan.room ? roomPathRule(plan.frame) : null;
  const { frame: f, three } = plan;
  const W = (x: number, z: number, y: number): Vec3 => cellOf(f, x, z, y);
  const name = (x: number, z: number, y: number): string => bot.blockAt(W(x, z, y))?.name ?? "unloaded";
  // 9c: the steps done at this frame, kept in the book with it (a frame came back to keeps its own and goes on).
  const steps: string[] = resumed ? resumed.steps : [];
  const stepsBefore = steps.length;
  taken.frame = resumed ?? noteCastFrame(bot, plan as CastFrame["plan"], found.lava, steps);
  let lava = 0;
  let water = 0;
  /** The scheme's cells round the frame by name, for the error's data: what stood where when a step failed. */
  const layout = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (let y = 0; y <= 4; y++) for (let z = 0; z <= 3; z++) for (let x = -1; x <= 2; x++) out[`${x},${z},${y}`] = name(x, z, y);
    return out;
  };
  const fail = (step: string, why: string): never => {
    // 13c: said as the bot's "cast_fail" event before the throw (the catch then takes the water back): a drill reads the place as
    // the step left it there.
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("cast_fail", { step, why, at: f.origin.clone(), lake: f.lake.clone(), along: f.along.clone(), feet: bot.entity.position.clone(), trail: trail.slice(-40) });
    throw new ActionError("failed", `bucket-cast portal, ${step}: ${why} (done: ${steps.join("; ") || "nothing"})`, { step, at: { x: f.origin.x, y: f.origin.y, z: f.origin.z }, lake: { x: f.lake.x, z: f.lake.z }, along: { x: f.along.x, z: f.along.z }, trail: trail.slice(-25), layout: layout(), fetches: { ...fetched }, found: found.log.slice(-6) });
  };
  const expect = (step: string, cells: Array<[number, number, number]>, want: (n: string) => boolean, what: string): void => {
    const wrong = cells.filter(([x, z, y]) => !want(name(x, z, y)));
    if (wrong.length) fail(step, `${wrong.map(([x, z, y]) => `(${x},${z},${y}) is ${name(x, z, y)}`).join(", ")}, not ${what}`);
  };
  /** What the build did and where the bot stood, for the error's data (5m2: a cave site failed at a stand). */
  const trail: string[] = [];
  const mark = (what: string): void => {
    const p = bot.entity.position;
    trail.push(`${Math.round((Date.now() - started) / 100) / 10}s ${what} @(${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)})`);
    if (trail.length > 60) trail.splice(0, trail.length - 60);
    // 13m: said as the bot's "cast_mark" event too, for the drills (the walks, the stands, where a call was cut).
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("cast_mark", trail[trail.length - 1]);
  };
  /**
   * Lava off the frame: x 3 or more, or along the shore beyond the frame. A room's lake lies on any side
   * of it (5m3, p1 b: behind the room, x below 0, and every fetch after the first found "none in sight
   * off the frame"): there all lava outside the room's box is the lake's.
   */
  const offFrame = (p: Vec3): boolean => {
    const [x, z, y] = schemeOf(f, p);
    if (plan.room) return !(x >= -2 && x <= 2 && z >= -2 && z <= 5 && y >= -1 && y <= 7);
    return x >= 3 || z < -1 || z > 4;
  };
  /** The lava fetches (5m3, measured for the room): calls of fetchLava, walks to a stand, buckets filled, time. */
  const fetched = { trips: 0, walks: 0, fills: 0, ms: 0, freed: 0 };
  /** 13m: fills from under the lake's top (lavaUnderOff), for the trail. */
  let underFills = 0;
  const bucketsCarried = (): number => BUCKETS.reduce((n, b) => n + carried(bot, b), 0);
  const bucketsAtStart = bucketsCarried();
  const bucketWord = (): string => `${carried(bot, "bucket")} empty, ${carried(bot, "lava_bucket")} lava, ${carried(bot, "water_bucket")} water${bucketsCarried() < bucketsAtStart ? `, ${bucketsAtStart - bucketsCarried()} lost` : ""}`;
  /**
   * Room for a bucket about to be filled (5m3): when the fill would drop it (the empty ones in a stack,
   * no free slot), the spoil thrown out first; with nothing to throw out, `failed` (or false when
   * `soft`) rather than a bucket on the floor.
   */
  const roomForFill = async (step: string, soft = false): Promise<boolean> => {
    if (!fillLosesBucket(bot.inventory.items(), freeSlots(bot))) return true;
    const said = await throwOutJunk(ctx).catch((e: unknown) => (e instanceof ActionError && e.code === "aborted" ? Promise.reject(e) : String(e)));
    mark(`${step}: no free slot for a filled bucket; ${said.slice(0, 160)}`);
    if (!fillLosesBucket(bot.inventory.items(), freeSlots(bot))) return true;
    if (soft) return false;
    return fail(step, `no free inventory slot for the filled bucket (it would drop to the floor) and no spoil to throw out (${bucketWord()}): make room first`);
  };
  /**
   * One lava bucket emptied back into the lake's still lava (off the frame, a face beside it in sight
   * and reach), so an empty bucket is there for the water (in the game lava poured into a source of
   * lava empties the bucket). False when none is in reach from here.
   */
  const emptyLavaBack = async (): Promise<boolean> => {
    if (carried(bot, "lava_bucket") === 0) return false;
    const eye = eyesOf(bot);
    const cells = bot
      .findBlocks({ matching: lavaId, maxDistance: 6, count: 64 })
      .filter((p) => isStill(blockAt(p)) && offFrame(p) && eye.distanceTo(p.offset(0.5, 0.5, 0.5)) <= 4.5)
      .sort((a, b) => a.distanceTo(eye) - b.distanceTo(eye));
    for (const p of cells.slice(0, 6)) {
      if (await emptyInto(ctx, "lava_bucket", p)) {
        mark(`a lava bucket emptied back into the lake at (${p.x}, ${p.y}, ${p.z}) for an empty one`);
        return carried(bot, "bucket") > 0;
      }
    }
    return false;
  };
  // Dry, or shallow running water (not a source): sneak holds the bot against its push there.
  const wet = (b: ReturnType<Lookup>): boolean => b?.name === "water" && Number((b.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) > 0;
  const room = (b: ReturnType<Lookup>): boolean => open(b) || wet(b);
  /**
   * The cast's step rule lifted while the bot stands in the frame's plane (7u, the owner's question "why no
   * way back to the lava?"). In the server test of the thin lake the water of step 9 put the bot in (1,3,2),
   * the far column still open; outOfTheFrame's push to the shore met the helper (0,3,2) with rock over it,
   * and with every step in the plane ruled out the pathfinder found no move at all ("no path" eight times
   * from 100 to 123 s, then the fetch failed "no way to the stand by ..."). Lifted for the walk that starts
   * there, the dig rule holding: no helper, tower or frame block is dug on the way out.
   */
  const inPlane = (): boolean => {
    const [x, z, y] = schemeOf(f, bot.entity.position);
    return x >= 1 && x <= 2 && z >= -1 && z <= 4 && y >= 1 && y <= 6;
  };
  const outOfPlane = async <T>(fn: () => Promise<T>): Promise<T> => {
    const list = movements?.exclusionAreasStep;
    const i = inPlane() && list ? list.indexOf(pathRules.step) : -1;
    if (i >= 0) {
      list!.splice(i, 1);
      mark("in the frame's plane: its step rule lifted for the walk out");
    }
    try {
      return await fn();
    } finally {
      if (i >= 0 && !list!.includes(pathRules.step)) list!.push(pathRules.step);
    }
  };
  /**
   * The water of step 9 set aside for a walk off a raised stand (7u). With one bucket for the lava a fetch comes
   * after the far column's first cell, poured from the helper's top (0,2,3): there the water spread from (0,1,4)
   * is at the eyes and pushes the body back from the column, its only way down; the pathfinder plans no way from
   * up there ("no path" eight times in a second in castSite.itest's laid pocket), and once the bot drowned. A
   * player takes the water back first (the empty bucket is to hand, (0,1,4) in reach), steps down the dry column,
   * fetches the lava and pours the water back to (0,1,4) before the next cell (waterBack), as at step 9.
   */
  let waterAside = false;
  /**
   * 13m: raised cells the water was set aside from and the body did not get down off: no second time from there. z12d-s8 at
   * 131.6 min: on the helper's top (0,2,3) the water went up and back to (0,1,4) six times in 30 s, each walk for the lava
   * refused between, the bot where it was, till the standstill watch cut the call (and again at 132.7).
   */
  const raisedStuck = new Set<string>();
  const dryForWalk = async (what: string): Promise<void> => {
    if (waterAside) return;
    const feet = bot.entity.position.floored();
    if (schemeOf(f, feet)[2] < 3 || bot.blockAt(feet.offset(0, 1, 0))?.name !== "water") return;
    if (raisedStuck.has(feet.toString())) {
      mark(`${what}: the water not set aside again from (${schemeOf(f, feet).join(",")}): it did not get the body down from there`);
      return;
    }
    const src = W(0, 1, 4);
    const b = bot.blockAt(src);
    if (b?.name !== "water" || Number((b.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) !== 0 || carried(bot, "bucket") === 0) return;
    if (!(await roomForFill(`${what} (the water set aside)`, true))) return;
    const ok = await useOn(ctx, "bucket", src).then(
      () => carried(bot, "water_bucket") > 0,
      (e: unknown) => {
        if (e instanceof ActionError && e.code === "aborted") throw e;
        return false;
      }
    );
    if (!ok) return;
    waterAside = true;
    mark(`${what}: the water of step 9 taken back from (0,1,4) to get down off the raised stand`);
    for (let i = 0; i < 40 && [W(0, 1, 3), W(0, 1, 2), W(0, 2, 4)].some((c) => bot.blockAt(c)?.name === "water"); i++) await ticks(bot, 2);
    await offRaised(what);
    if (schemeOf(f, bot.entity.position)[2] >= 3) raisedStuck.add(feet.toString());
    // 12a: the water took the only bucket: back to (0,1,4) from the floor at once, the bucket free for the lava.
    if (waterBackAtOnce(bucketsOf(bot))) {
      mark(`${what}: the water back to (0,1,4) at once, its bucket the one for the lava`);
      await waterBack(what);
    }
  };
  /** The water set aside put back to (0,1,4), from the step 9 stands, before the next cell of step 10. */
  const waterBack = async (step: string): Promise<void> => {
    if (!waterAside) return;
    await pour("water_bucket", [0, 1, 4], `${step} (the water back to (0,1,4))`, [0, 0, 4], 2, [[0, 1, 2], [-1, 1, 2], [-1, 2, 2]]);
    await ticks(bot, 30);
    if (name(0, 1, 4) === "water") waterAside = false;
    else fail(step, "the water set aside did not go back to (0,1,4)");
  };
  const walk = async (w: Vec3, what: string, options: { dry?: boolean } = {}): Promise<boolean> => {
    if (bot.entity.position.floored().equals(w)) return true;
    // Off a raised stand with the water at the eyes, for a fetch or for air only: the water set aside first
    // (dryForWalk). Never on the way between the stands of one pour: the lava poured then would find no water
    // to turn it (castPortal.itest's edge of 3: "(1,3,2) stayed lava").
    if (options.dry) await dryForWalk(what);
    // 13m: off the front stand onto its way first (from (2,2,2) the frame's opening leads onto the helper (0,2,2)).
    await offFront(what);
    // No walk is planned from the frame's plane (the cast's own step rule): out of it first (p1 e: after
    // step 8 the bot stood in (1,3,2), and every walk for the lava found no path).
    await outOfTheFrame(what);
    await outOfTheColumn(w, what);
    for (let attempt = 0; attempt < 2; attempt++) {
      const ok = await outOfPlane(() =>
        runGoal(ctx, new goals.GoalBlock(w.x, w.y, w.z), 30000, what).then(
          () => true,
          (e: unknown) => {
            if (e instanceof ActionError && e.code === "aborted") throw e;
            mark(`${what}: ${e instanceof Error ? e.message.slice(0, 90) : String(e)}`);
            return false;
          }
        )
      );
      if (ok) return true;
      // Wedged at a cell's edge (no progress): once more from the middle of its cell; afloat in the water's
      // column (no path from there), out of it first (7u).
      intoTheMiddle(bot);
      await outOfTheColumn(w, what);
    }
    return false;
  };
  /**
   * Air: with the eyes long in the water of step 9 (at a cave lake it runs over the stands), to a cell
   * of the site whose head is out of the water before the surface reflex has to break the cast off.
   */
  const air = async (step: string): Promise<void> => {
    const oxygen = (bot as unknown as { oxygenLevel?: number }).oxygenLevel ?? 20;
    if (oxygen >= 15) return;
    const here = bot.entity.position;
    const cells: Vec3[] = [];
    for (let x = -2; x <= 0; x++) for (let z = -2; z <= 5; z++) for (const y of [2, 3]) cells.push(W(x, z, y));
    const dry = cells
      .filter((c) => solid(bot.blockAt(c.offset(0, -1, 0))) && room(bot.blockAt(c)) && open(bot.blockAt(c.offset(0, 1, 0))))
      .sort((a, b) => a.distanceTo(here) - b.distanceTo(here));
    mark(`air for ${step} (${oxygen}/20)`);
    for (const c of dry.slice(0, 3)) {
      if (await walk(c, `to air for ${step}`, { dry: true })) break;
    }
    for (let i = 0; i < 40 && ((bot as unknown as { oxygenLevel?: number }).oxygenLevel ?? 20) < 18; i++) await ticks(bot, 2);
  };
  /**
   * Out of a column of falling water (5m3: after step 9 the water falls through (0,1,2..3) and (-1,1,2..3)
   * and the stands behind the shore; in a room the bot floated in one, the pathfinder holding it up, and
   * every walk out to the lake found no path): to a cell beside it, on firm ground with the head dry, the
   * one towards `to` first, by the controls.
   */
  const outOfTheColumn = async (to: Vec3, step: string): Promise<void> => {
    const feet = bot.entity.position.floored();
    const isWater = (p: Vec3): boolean => bot.blockAt(p)?.name === "water";
    if (!isWater(feet) || (solid(bot.blockAt(feet.offset(0, -1, 0))) && !isWater(feet.offset(0, 1, 0)))) return;
    // Floating in the column the feet are a cell or two over the floor: the cells beside it on firm
    // ground at that level or one or two below.
    const stand = (c: Vec3): boolean => solid(bot.blockAt(c.offset(0, -1, 0))) && room(bot.blockAt(c)) && open(bot.blockAt(c.offset(0, 1, 0))) && !(schemeOf(f, c)[0] >= 1 && schemeOf(f, c)[0] <= 2);
    const cells: Vec3[] = [];
    for (const d of SIDES) {
      for (const k of [1, 2]) {
        const c = [0, -1, -2].map((dy) => feet.plus(d.scaled(k)).offset(0, dy, 0)).find(stand);
        if (c) cells.push(c);
      }
    }
    // The diagonals too (7u: in castSite.itest's rooms, with one bucket for the lava, the bot floated in the
    // column at (0,1,3) after step 10's first pour: every side cell had the column's water at its head or was
    // the tower or a helper, the dry-headed corridor cells (-1,0,2) and (-1,2,2) lay diagonally, and every
    // walk for the next bucket found no path).
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const c = [0, -1, -2].map((dy) => feet.offset(dx, dy, dz)).find(stand);
      if (c) cells.push(c);
    }
    const ok = cells
      // Two off only where the cell between is no wall; a diagonal where one of the two cells beside both is none.
      .filter((c) => {
        const dx = c.x - feet.x;
        const dz = c.z - feet.z;
        // One beside, lower: over first at the height the body is now.
        if (Math.abs(dx) + Math.abs(dz) < 2) return c.y >= feet.y || (room(bot.blockAt(new Vec3(c.x, feet.y, c.z))) && room(bot.blockAt(new Vec3(c.x, feet.y + 1, c.z))));
        // A diagonal where one of the two cells beside both is no wall, at the height the body is now (a step down
        // goes over first, then down: the laid pocket's helper top had rock at the head's height round it).
        if (Math.abs(dx) === 1 && Math.abs(dz) === 1) return [feet.offset(dx, 0, 0), feet.offset(0, 0, dz)].some((m) => room(bot.blockAt(m)) && room(bot.blockAt(m.offset(0, 1, 0))) && (c.y >= feet.y || (room(bot.blockAt(m.offset(0, c.y - feet.y, 0))))));
        return room(bot.blockAt(new Vec3((c.x + feet.x) / 2, c.y, (c.z + feet.z) / 2)));
      })
      .sort((a, b) => a.distanceTo(feet) + a.distanceTo(to) * 0.5 - (b.distanceTo(feet) + b.distanceTo(to) * 0.5));
    if (ok.length === 0) return;
    const c = ok[0];
    mark(`out of the falling water for ${step}, to (${schemeOf(f, c).join(",")})`);
    stopNavigation(bot);
    bot.setControlState("sneak", false);
    bot.setControlState("jump", false);
    await bot.lookAt(c.offset(0.5, bot.entity.position.y - c.y + 1.6, 0.5), true);
    bot.setControlState("forward", true);
    try {
      const there = (): boolean => Math.floor(bot.entity.position.x) === c.x && Math.floor(bot.entity.position.z) === c.z;
      for (let i = 0; i < 40 && !there(); i++) {
        // Up a step out of the water where the cell lies higher than the feet.
        bot.setControlState("jump", c.y > Math.floor(bot.entity.position.y + 0.1) && Boolean((bot.entity as unknown as { isCollidedHorizontally?: boolean }).isCollidedHorizontally));
        await ticks(bot, 1);
      }
    } finally {
      bot.setControlState("forward", false);
      bot.setControlState("jump", false);
    }
    await ticks(bot, 4);
  };
  /**
   * Out of the frame's plane (x 1 and over) when the water's push or a pour's step put the bot there:
   * towards the shore (-x), sneaking, jumping when a block is in the way, until it stands on the shore's
   * side. No walk is planned from the frame's opening in the water (the pathfinder found no path).
   */
  const outOfTheFrame = async (step: string): Promise<void> => {
    const rel = (): number => schemeOf(f, bot.entity.position)[0];
    // Only in the frame's plane and the cells behind it (castPathRules' step rule): elsewhere x 1 or more
    // is the lake's far side, where a push towards the shore would be a step into the lake.
    const [x0, z0, y0] = schemeOf(f, bot.entity.position);
    if (x0 < 1 || x0 > 2 || z0 < -1 || z0 > 4 || y0 < 1 || y0 > 6) return;
    mark(`out of the frame's plane for ${step}`);
    await bot.look(Math.atan2(f.lake.x, f.lake.z), 0, true);
    bot.setControlState("sneak", false);
    bot.setControlState("forward", true);
    bot.setControlState("jump", true);
    try {
      for (let i = 0; i < 40 && rel() >= 1; i++) await ticks(bot, 1);
    } finally {
      bot.setControlState("forward", false);
      bot.setControlState("jump", false);
    }
    await ticks(bot, 10);
  };
  /**
   * Stands on firm ground behind the shore at (-1, z, 2) (or a cell near it), out of the water's way:
   * a dry cell first, else one with shallow running water, sneak held (5m2: at a lake in a cave the
   * water of step 9 runs over every cell behind the shore, where in the open it spreads thin and far).
   */
  const standAt = async (z: number, step: string): Promise<void> => {
    throwIfAborted(ctx);
    const cells = [W(-1, z, 2), W(-2, z, 2), W(-1, z + 1, 2), W(-1, z - 1, 2)];
    for (const dry of [true, false]) {
      for (const c of cells) {
        const ok = (b: ReturnType<Lookup>): boolean => (dry ? open(b) : room(b));
        if (!solid(bot.blockAt(c.offset(0, -1, 0))) || !ok(bot.blockAt(c)) || !open(bot.blockAt(c.offset(0, 1, 0)))) continue;
        if (await walk(c, `to the shore for ${step}`)) {
          if (!dry) bot.setControlState("sneak", true);
          return;
        }
      }
    }
    fail(step, `no firm ground behind the shore at (-1,${z},2) to stand on`);
  };
  /** To the cell (feet) `c` of the scheme, on firm ground; false when it cannot be reached. */
  const goStand = async (c: [number, number, number], step: string): Promise<boolean> => {
    throwIfAborted(ctx);
    const w = W(...c);
    if (!solid(bot.blockAt(w.offset(0, -1, 0))) || !room(bot.blockAt(w)) || !room(bot.blockAt(w.offset(0, 1, 0)))) return false;
    // A raised stand (on the helper or the tower) with water at the head only with a way down beside it at its
    // height (7u: in castSite.itest's laid pocket, with one bucket, the bot went back onto the helper's top (0,2,3)
    // for the far column after step 9, the water spread from (0,1,4) at its head, walled at the head's height on
    // three sides, and drowned there; the water's column beside it is its way down: offRaised).
    if (c[2] >= 3 && bot.blockAt(w.offset(0, 1, 0))?.name === "water" && raisedExits(w).length === 0) {
      mark(`${step}: not onto (${c.join(",")}): water at its head, raised, no way down beside it`);
      return false;
    }
    return walk(w, `to (${c.join(",")}) for ${step}`);
  };
  /** Cells beside a raised stand `w` at its height that the body can go into and down from (water or open, the head's cell too). */
  const raisedExits = (w: Vec3): Vec3[] =>
    SIDES.map((d) => w.plus(d)).filter((c) => {
      const [x] = schemeOf(f, c);
      return x <= 0 && room(bot.blockAt(c)) && (room(bot.blockAt(c.offset(0, 1, 0))) || bot.blockAt(c.offset(0, 1, 0))?.name === "water") && !solid(bot.blockAt(c.offset(0, -1, 0)));
    });
  /**
   * Down off a raised stand after a pour from it (7u): over the edge into the cell beside it with nothing under it
   * (on the helper's top, the water's column), by the controls, and down to the floor, before any walk is planned
   * from up there (the pathfinder found none, and the bot drowned with the water at its head).
   */
  const offRaised = async (step: string): Promise<void> => {
    const feet = bot.entity.position.floored();
    if (schemeOf(f, feet)[2] < 3) return;
    const exits = raisedExits(feet).sort((a, b) => a.distanceTo(W(0, 1, 2)) - b.distanceTo(W(0, 1, 2)));
    for (const c of exits) {
      mark(`${step}: down off the raised stand into (${schemeOf(f, c).join(",")})`);
      stopNavigation(bot);
      bot.setControlState("sneak", false);
      await bot.lookAt(c.offset(0.5, bot.entity.position.y - c.y + 1.6, 0.5), true);
      bot.setControlState("forward", true);
      try {
        for (let i = 0; i < 30 && !(Math.floor(bot.entity.position.x) === c.x && Math.floor(bot.entity.position.z) === c.z); i++) await ticks(bot, 1);
      } finally {
        bot.setControlState("forward", false);
      }
      for (let i = 0; i < 30 && Math.floor(bot.entity.position.y + 0.05) > c.y - 1 && !bot.entity.onGround; i++) await ticks(bot, 1);
      await ticks(bot, 6);
      if (schemeOf(f, bot.entity.position)[2] < 3) return;
    }
  };
  /**
   * 13m, the owner's word (castFront.ts): the front stand (2,2,2), on the obsidian the water makes beyond the frame at (2,2,1),
   * got onto over (2,1,2) on (2,1,1). Steps 9 and 10 are done from it: the water taken from (1,1,1) and poured at (0,1,4), each
   * bucket of lava filled from the lake beside it and poured into the frame, no walk between. Got onto by the keys as a player
   * steps there: from the shore cell (0,1,2) before the frame's opening down into its foot (1,1,1), up onto (2,1,1), along onto
   * (2,2,1), sneaking over the lake (the pathfinder steps into no cell of the frame's plane, castPathRules); left the same way
   * back (offFront). Given up for the stands behind the shore when it cannot serve (frontWhy: no firm ground, no room to stand,
   * lava beside it; not got onto; no face in sight from it), the reason in the trail.
   */
  const front = W(...FRONT);
  const frontWay = W(...FRONT_WAY);
  let frontLeft = "";
  const onFront = (): boolean => bot.entity.position.floored().equals(front);
  const onFrontWay = (): boolean => bot.entity.position.floored().equals(frontWay);
  const leaveFront = (step: string, why: string): void => {
    if (frontLeft) return;
    frontLeft = why;
    mark(`${step}: not from the front stand (2,2,2): ${why}; from the stands behind the shore`);
  };
  /**
   * The scheme's x and z of the body, not floored, from the cells' middles (a cell k spans k to k + 1 whichever way the axis
   * runs in the world): the front stand's cell spans x 2 to 3 (the lake beyond) and z 2 to 3.
   */
  const schemeAxis = (a: Vec3): number => (bot.entity.position.x - f.origin.x - 0.5) * a.x + (bot.entity.position.z - f.origin.z - 0.5) * a.z + 0.5;
  const intoLake = (): number => schemeAxis(f.lake);
  const alongEdge = (): number => schemeAxis(f.along);
  /**
   * By the keys facing `yaw` until `there` (on the ground), forward let go past `past` (the cell's middle), jumping and sneaking
   * while `jump` and `sneak` say (the sneak holds the body at the front blocks' edge over the lake: the lava guard lets the keys go
   * when the way they begin stays off the lava, held on past the landing).
   */
  const stepBy = async (yaw: number, there: () => boolean, past: () => boolean, jump: () => boolean, sneak: () => boolean): Promise<void> => {
    stopNavigation(bot);
    bot.setControlState("sneak", sneak());
    bot.setControlState("jump", false);
    await bot.look(yaw, 0, true);
    bot.setControlState("forward", true);
    try {
      for (let i = 0; i < 80; i++) {
        bot.setControlState("jump", jump() && !there());
        bot.setControlState("sneak", sneak());
        if (past()) bot.setControlState("forward", false);
        if (there() && bot.entity.onGround) break;
        await ticks(bot, 1);
      }
    } finally {
      bot.setControlState("forward", false);
      bot.setControlState("jump", false);
    }
    bot.setControlState("sneak", true);
    bot.entity.velocity.x = 0;
    bot.entity.velocity.z = 0;
    await ticks(bot, 4);
  };
  /** Whether still lava of the lake (its top, or under a cell taken) is in the bucket's reach from the front stand's eyes. */
  const frontReach = (): boolean => {
    const eye = eyesAt(front);
    return lavaCellsOff(12).some((p) => reach(eye, p)) || lavaUnderOff(8).some((p) => reach(eye, p, true));
  };
  /**
   * The buckets of lava the front stand's bucket takes as the fetches find them (their reach, corners and all): the top cells in
   * reach, the sources under each down while in reach, the sources under a cell taken. frontLava (castFront) counts a straight line
   * to each top's middle only: at castSite.itest's r1 channel it said under 6 where the stand took all 6 of step 10.
   */
  const frontReachCount = (): number => {
    const eye = eyesAt(front);
    let n = 0;
    for (const p of lavaCellsOff(12)) {
      if (!reach(eye, p)) continue;
      n++;
      for (let d = 1; d <= 4 && isStill(blockAt(p.offset(0, -d, 0))) && reach(eye, p.offset(0, -d, 0), true); d++) n++;
    }
    return n + lavaUnderOff(8).filter((p) => reach(eye, p, true)).length;
  };
  const toFront = async (step: string): Promise<boolean> => {
    if (frontLeft) return false;
    if (onFront()) return true;
    const why = frontWhy(blockAt as never, f);
    if (why) {
      leaveFront(step, why);
      return false;
    }
    if (!onFrontWay()) {
      if (!bot.entity.position.floored().equals(W(0, 1, 2)) && !(await goStand([0, 1, 2], `${step} (to the front stand)`))) {
        leaveFront(step, "the shore cell (0,1,2) before it not reached");
        return false;
      }
      throwIfAborted(ctx);
      // Down into the opening's foot and up onto (2,1,1); never on past its middle (the lake beyond).
      const inOpening = (): boolean => schemeOf(f, bot.entity.position)[0] >= 1;
      await stepBy(Math.atan2(-f.lake.x, -f.lake.z), onFrontWay, () => intoLake() > 2.55, inOpening, inOpening);
      if (!onFrontWay()) {
        leaveFront(step, `not got onto (2,1,2) (at (${schemeOf(f, bot.entity.position).join(",")}))`);
        return false;
      }
    }
    throwIfAborted(ctx);
    intoTheMiddle(bot);
    // Along onto (2,2,1), sneaking: the lake beside.
    await stepBy(Math.atan2(-f.along.x, -f.along.z), onFront, () => alongEdge() > 2.55, () => false, () => true);
    if (!onFront()) {
      leaveFront(step, `not got onto it (at (${schemeOf(f, bot.entity.position).join(",")}))`);
      return false;
    }
    intoTheMiddle(bot);
    await ticks(bot, 2);
    mark(`${step}: onto the front stand (2,2,2)`);
    return true;
  };
  /** Off the front stand the way it came, onto (2,1,2), before a walk (from there outOfTheFrame takes it to the shore). */
  const offFront = async (step: string): Promise<void> => {
    if (!onFront()) return;
    mark(`${step}: off the front stand`);
    await stepBy(Math.atan2(f.along.x, f.along.z), onFrontWay, () => alongEdge() < 1.45, () => false, () => true);
    if (onFrontWay()) intoTheMiddle(bot);
  };
  /**
   * Digs `cell` from the first of `stands` it is in sight from, never through a block in the way (a
   * dig that clears the line to it took the shore block beside the water in the first server test,
   * and the water ran out over the shore).
   */
  const mineFrom = async (cell: [number, number, number], step: string, stands: Array<[number, number, number]>): Promise<void> => {
    for (const st of stands) {
      if (!(await goStand(st, step))) continue;
      bot.setControlState("sneak", true);
      if (!("sight" in blockSight(bot.world, eyesOf(bot), W(...cell)))) continue;
      // The drop left where it falls: picking it up walked the bot into the hole beside the lava
      // once (5m), and the kit's helpers do not count on it.
      await mine(ctx, W(...cell), { allowLava: true, lavaPlanned: true, pickUp: false }).catch((e: unknown) => {
        // 13m: open by now (the water in it ran off as it was looked at: z12d-s8's "nothing to mine ...: it is air").
        if (e instanceof ActionError && e.code === "aborted") throw e;
        if (open(bot.blockAt(W(...cell)))) return;
        fail(step, `could not dig (${cell.join(",")}): ${e instanceof Error ? e.message : String(e)}`);
      });
      return;
    }
    fail(step, `(${cell.join(",")}) is in sight from none of ${stands.map((c) => `(${c.join(",")})`).join(" ")} without digging another block`);
  };
  /**
   * Whether the pathfinder may dig `c` by the dig rules in force now (the cast's boxes): reachableOnFoot
   * checks a way by them (7u: at 132.6 min in z1v-s5 two walks of 30 s each went to stands whose way lay
   * through the room's no-dig box, "no way to the stand by ...").
   */
  const ruledOut = (c: Vec3): boolean => {
    let n = 0;
    for (const r of movements?.exclusionAreasBreak ?? []) {
      try {
        n += Number(r({ position: c })) || 0;
      } catch {
        // A rule that wants a whole block: none of the cast's.
      }
    }
    return n >= 100;
  };
  /** The site's main cell, from which the lava's distance is told. */
  const site = W(0, 1, 2);
  /**
   * The lava's level (7u, the owner's word): the shore's floor is the scheme's y 1, and the water of step
   * 9 runs over it at y 2. No way is dug at that height round the site (the water would run out along it,
   * and on over the lake), only one block higher.
   */
  // Within 9 of the site: the water of step 9 spreads 7 from where it lands (the castSite.itest rooms and
  // revcast: a stand at the shore's height beyond that is no way out for it).
  const atLavaLevel = (c: Vec3): boolean => schemeOf(f, c)[2] <= 2 && c.distanceTo(site) <= 9;
  const lavaAt = (b: ReturnType<Lookup>): boolean => b?.name === "lava";
  /** Still lava off the frame with open air over it, within `within` of the bot, not the bottom of a cell scooped. */
  const lavaCellsOff = (within: number): Vec3[] =>
    bot
      .findBlocks({ matching: lavaId, maxDistance: within, count: 6000 })
      // Not the bottom of a cell already scooped (lava beside the air over it: in the lake, no stand by
      // it; 5m3, p1 e: a room's fetches went to such cells, "no way to the stand", till none was left).
      .filter((p) => isStill(blockAt(p)) && open(blockAt(p.offset(0, 1, 0))) && offFrame(p) && !SIDES.some((d) => lavaAt(blockAt(p.plus(d).offset(0, 1, 0)))));
  /**
   * 13m (the owner's word: "more come free under them that he can take"): the lake's sources under its top, off the frame, that
   * lavaCellsOff leaves out: under a top cell taken (flowing lava over them now, or the air of a cell scooped). The empty bucket's
   * ray takes sources only and passes the flowing lava to them (castFront.ts fillable). Filled
   * from where the bot stands only (ordinaryPick's `under`), never a stand looked for by them (5m3: no stand in the lake).
   */
  const lavaUnderOff = (within: number): Vec3[] =>
    bot
      .findBlocks({ matching: lavaId, maxDistance: within, count: 6000 })
      .filter((p) => offFrame(p) && fillable(blockAt as never, p) && !(open(blockAt(p.offset(0, 1, 0))) && !SIDES.some((d) => lavaAt(blockAt(p.plus(d).offset(0, 1, 0))))));
  const inFrame = (c: Vec3): boolean => {
    const [x, z, y] = schemeOf(f, c);
    return x >= 1 && x <= 2 && z >= -1 && z <= 4 && y >= 1 && y <= 6;
  };
  // A stand on firm ground with no lava beside it: dry, or (after step 9, when at a cave lake the
  // water has run over every cell near the site) in shallow running water, sneak held (5m2, p1).
  const standKind = (c: Vec3): "dry" | "wet" | null => {
    if (!solid(blockAt(c.offset(0, -1, 0))) || inFrame(c)) return null;
    if (SIDES.some((d) => lavaAt(blockAt(c.plus(d))) || lavaAt(blockAt(c.plus(d).offset(0, 1, 0))))) return null;
    if (open(blockAt(c)) && open(blockAt(c.offset(0, 1, 0)))) return "dry";
    // Wet at the feet only: with the eyes in the water the air runs out while it waits (p1 e: the
    // surface reflex broke off a cast at step 10).
    return room(blockAt(c)) && open(blockAt(c.offset(0, 1, 0))) ? "wet" : null;
  };
  const topOf = (p: Vec3): Vec3 => p.offset(0.5, 0.8, 0.5);
  /**
   * In reach for the bucket from `eye` (9c, the owner's word: "the bot can get lava from a distance"): a point of the
   * lava's top the aim can take (its middle, or 0.3 off it towards a corner, as useOn's aim takes them) within 4.4 of
   * the eyes (the player's 4.5) and in the line of the aim. The line took the middle only, within 4.3.
   */
  // 13m: `throughLava` for a source under flowing lava (lavaUnderOff): the line passes the lava over it, as the bucket's ray does.
  const reach = (eye: Vec3, p: Vec3, throughLava = false): boolean => {
    const mid = topOf(p);
    if (eye.distanceTo(mid) > AIM_REACH + 0.5) return false;
    if (eye.distanceTo(mid) <= AIM_REACH && lineOfSight(bot, eye, mid, p, throughLava)) return true;
    for (const [a, b] of AIM_CORNERS) {
      const q = mid.offset(a, 0, b);
      if (eye.distanceTo(q) <= AIM_REACH && lineOfSight(bot, eye, q, p, throughLava)) return true;
    }
    return false;
  };
  /**
   * A stand for one of `cells` (the owner's word, 7u: "a player fills the bucket from a distance, within
   * reach"): from where the bot stands when one is in reach and in the line of the aim; else an open cell
   * on firm ground up to 4 off the lava sideways and 1 or 2 over it, the lava's top within 4.3 of the
   * eyes and in sight, within 16 of the site (5m2: at revcast's lake a stand 7 off, by the lake's far
   * shore, left the bot with no way back once the water had run); near the site first; one the bot can
   * walk to by the pathfinder's own rules (reachableOnFoot, the dig rules in force or `noDig`); a lava
   * cell whose stands failed twice left (5m2, p1: seven stands by one lava cell tried in turn).
   */
  const ordinaryPick = (
    cells: Vec3[],
    badStands: Set<string>,
    badLava: Map<string, number>,
    options: { fromHere?: boolean; standOk?: (c: Vec3) => boolean; noDig?: (c: Vec3) => boolean; under?: Vec3[] } = {}
  ): { p: Vec3; stand: Vec3 | null; under?: boolean } | null => {
    const here = bot.entity.position;
    if (options.fromHere !== false) {
      const eye = eyesOf(bot);
      const fromHere = lavaFromHere(cells, badLava, (p) => reach(eye, p));
      if (fromHere) return { p: fromHere, stand: null };
      // 13m: the layers under the top in reach from here, after the top's own.
      const under = lavaFromHere(options.under ?? [], badLava, (p) => reach(eye, p, true));
      if (under) return { p: under, stand: null, under: true };
    }
    const found: Array<{ p: Vec3; stand: Vec3; d: number }> = [];
    // 160 of the lava cells, not 64 (7u: in the server test 1b on the line the stand by the lava 11 along the
    // shore was never looked at, its lava not among the 64 cells nearest the bot, all of them out in the lake).
    for (const p of cells.slice(0, 160)) {
      for (let dx = -4; dx <= 4; dx++) {
        for (let dz = -4; dz <= 4; dz++) {
          for (const dy of [1, 2]) {
            const c = p.offset(dx, dy, dz);
            if (c.distanceTo(site) > 16 || badStands.has(c.toString())) continue;
            if (options.standOk && !options.standOk(c)) continue;
            const kind = standKind(c);
            if (!kind || !reach(eyesAt(c), p)) continue;
            found.push({ p, stand: c, d: c.distanceTo(here) + c.distanceTo(site) + (kind === "wet" ? 4 : 0) });
          }
        }
      }
    }
    found.sort((a, b) => a.d - b.d);
    const feet = bot.entity.position.floored();
    let checked = 0;
    lastPick = `${cells.length} still lava cells, ${found.length} stands in reach of one`;
    for (const cand of found) {
      if ((badLava.get(cand.p.toString()) ?? 0) >= 2) continue;
      if (++checked > 10) break;
      // 13c: up to STAND_WALK_NODES cells (6000 before): the walk's check floods the diggable rock round it as well, and a stand by a lake
      // 11 off whose way goes round the frame's no-dig box was not reached within 6000 though the bot had walked there (z11p-s3's place
      // on server 2, step 10's (1,0,3) from (0,-1,2): "the 11 nearest not to be walked to"; 12000 reach it, digStandOut's own limit).
      if (cand.stand.distanceTo(feet) < 1 || reachableOnFoot(blockAt as never, feet, cand.stand, STAND_WALK_NODES, options.noDig ?? ruledOut)) return { p: cand.p, stand: cand.stand };
      badStands.add(cand.stand.toString());
    }
    if (found.length) lastPick += `, the ${Math.min(checked, found.length)} nearest not to be walked to`;
    return null;
  };
  /** What the last ordinaryPick saw, for the fetch's failure. */
  let lastPick = "";
  /** Stands dug out by the last resort, for the result. */
  let dugStands = 0;
  /**
   * The last resort (the owner's word, 7u: "it may dig a way out behind it, but never at the height of
   * the lava's level: the water would flow out there too; dig one block higher, so the water cannot run
   * out"). A stand with its feet at the scheme's y 3, its floor the rock at y 2 kept, outside the frame's
   * plane, from which one of `cells` is within reach and in the line of the aim once the rock on that
   * line is dug (none of it at the lava's level, none with a liquid beside it); the way to it dug by the
   * pathfinder at y 3 and up only (atLavaLevel), the cast's dig rules holding. Walked to, the line dug:
   * the lava and the stand, or null with why in the trail.
   */
  const digStandOut = async (step: string, cells: Vec3[]): Promise<{ p: Vec3; stand: Vec3 } | null> => {
    const noDig = (c: Vec3): boolean => atLavaLevel(c) || ruledOut(c);
    const feet = bot.entity.position.floored();
    const cands: Array<{ p: Vec3; stand: Vec3; digs: Vec3[]; d: number }> = [];
    const seenStand = new Set<string>();
    for (const p of cells.slice(0, 48)) {
      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) for (const dy of [2, 1]) {
          // Feet one block over the shore's height (scheme y 3); at the shore's height (y 2) only beyond the
          // water's run (atLavaLevel), where neither the stand nor its way can let the water out.
          const c = new Vec3(p.x + dx, p.y + dy, p.z + dz);
          const sy = schemeOf(f, c)[2];
          if (c.distanceTo(site) > 24 || inFrame(c) || (sy !== 3 && !(sy === 2 && !atLavaLevel(c)))) continue;
          const floor = blockAt(c.offset(0, -1, 0));
          if (!solid(floor) || lavaAt(floor)) continue;
          const eye = c.offset(0.5, 1.62, 0.5);
          if (eye.distanceTo(topOf(p)) > 4.3) continue;
          const digs: Vec3[] = [];
          let ok = true;
          for (const q of [c, c.offset(0, 1, 0), ...cellsOnLine(eye, topOf(p))]) {
            if (q.equals(p) || digs.some((d) => d.equals(q))) continue;
            const b = blockAt(q);
            if (open(b)) continue;
            // Running water on the line: the bucket's aim goes through it (it takes sources only).
            if (b?.name === "water" && !q.equals(c) && !q.equals(c.offset(0, 1, 0)) && Number((b.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) > 0) continue;
            if (!rockToDig(blockAt as never, q, noDig)) {
              ok = false;
              break;
            }
            digs.push(q);
          }
          if (!ok || digs.length === 0) continue;
          const k = c.toString();
          if (seenStand.has(k)) continue;
          seenStand.add(k);
          cands.push({ p, stand: c, digs, d: c.distanceTo(feet) + 1.5 * digs.length });
        }
      }
    }
    cands.sort((a, b) => a.d - b.d);
    let checked = 0;
    let walks = 0;
    for (const cand of cands) {
      // At most two walks of up to 90 s: the way is the pathfinder's digging.
      if (++checked > 8 || walks >= 2) break;
      if (!reachableOnFoot(blockAt as never, feet, cand.stand, 12000, noDig)) continue;
      walks++;
      const { p, stand } = cand;
      mark(`${step}: a stand dug out at the back ${schemeOf(f, stand)[2] === 3 ? "one block over the lava's level" : "beyond the water's run"}, (${schemeOf(f, stand).join(",")}) for the lava at (${p.x}, ${p.y}, ${p.z}), ${cand.digs.length} blocks on its line`);
      // The way there dug by the pathfinder, never at the lava's level.
      const lowRule = (b: { position?: Vec3Like }): number => (b.position && atLavaLevel(new Vec3(Math.floor(b.position.x), Math.floor(b.position.y), Math.floor(b.position.z))) ? 1000 : 0);
      movements?.exclusionAreasBreak?.push(lowRule);
      let there = false;
      try {
        await dryForWalk(step);
        await offFront(step);
        await outOfTheFrame(step);
        there = await outOfPlane(() =>
          runGoal(ctx, new goals.GoalBlock(stand.x, stand.y, stand.z), 90000, `to a stand dug out at the back for ${step}`).then(
            () => true,
            (e: unknown) => {
              if (e instanceof ActionError && e.code === "aborted") throw e;
              mark(`${step}: the way to the stand dug out: ${e instanceof Error ? e.message.slice(0, 120) : String(e)}`);
              return false;
            }
          )
        );
      } finally {
        const i = movements?.exclusionAreasBreak?.indexOf(lowRule) ?? -1;
        if (i >= 0) movements!.exclusionAreasBreak!.splice(i, 1);
      }
      if (!there || !bot.entity.position.floored().equals(stand)) continue;
      // The rock on the aim's line, nearest the eyes first.
      const eye = eyesOf(bot);
      for (const q of cand.digs.filter((d) => !open(blockAt(d))).sort((a, b) => a.distanceTo(eye) - b.distanceTo(eye))) {
        if (open(blockAt(q))) continue;
        const dug = await mine(ctx, q, { allowLava: true, pickUp: false }).then(
          () => true,
          (e: unknown) => {
            if (e instanceof ActionError && e.code === "aborted") throw e;
            mark(`${step}: the aim's line at (${q.x}, ${q.y}, ${q.z}): ${e instanceof Error ? e.message.slice(0, 100) : String(e)}`);
            return false;
          }
        );
        if (!dug) break;
      }
      if (reach(eyesOf(bot), p)) {
        dugStands++;
        return { p, stand };
      }
      mark(`${step}: the lava at (${p.x}, ${p.y}, ${p.z}) still not in the line of the aim from the stand dug out`);
    }
    if (cands.length === 0) mark(`${step}: no stand to dig out one over the lava's level in reach of the lava`);
    return null;
  };
  /**
   * Buckets of lava from the lake, off the frame (x 3 or more, or along the shore beyond the frame), one
   * bucket at a time (the owner's word, 7u: one bucket for the lava, fill, pour, fill again; 12a: the water's
   * own bucket, free while the water stands in the frame). Once the water runs (step 9) it turns the lake near the frame, and the
   * lava left is further off along the shore. Each from a stand in reach (ordinaryPick), walked to first
   * (5m2: at a cave lake useOn's own walk to the lava, within 2 of it, ended with the bot in the lake);
   * with none, a stand dug out at the back one block over the lava's level (digStandOut).
   */
  /**
   * 9c, the owner's fourth word ("even when only one block of the lake is visible and the rest is walled in, dig the
   * lava free"): with no lava in reach, the rock over still lava of the lake (off the frame) dug from where the bot
   * stands, nearest first, in sight and reach (mc.mine's rules): none that lets lava or water in, none in the cast's
   * no-dig boxes (the frame's, the room's), and at an edge site none at the shore's height or lower near the site
   * (atLavaLevel, 7u: the water of step 9 would run out there; a room keeps its water in by its door). In
   * castCave9c.itest 6 the lake under the rock showed 4 still lava cells of its 24 at step 9, none in reach. True when
   * one was dug: its lava is open to the bucket then.
   */
  const freeLava = async (step: string): Promise<boolean> => {
    const eye = eyesOf(bot);
    const under = bot.entity.position.floored().offset(0, -1, 0);
    const noDig = (c: Vec3): boolean => ruledOut(c) || (!plan.room && atLavaLevel(c));
    const cands: Vec3[] = [];
    for (const p of bot.findBlocks({ matching: lavaId, maxDistance: 7, count: 800 })) {
      if (!isStill(blockAt(p)) || !offFrame(p)) continue;
      const c = p.offset(0, 1, 0);
      if (!solid(blockAt(c)) || c.equals(under) || eye.distanceTo(c.offset(0.5, 0.5, 0.5)) > 4.5) continue;
      if (!rockToDig(blockAt as never, c, noDig)) continue;
      cands.push(c);
    }
    cands.sort((a, b) => a.distanceTo(eye) - b.distanceTo(eye));
    for (const c of cands.slice(0, 24)) {
      if (!("sight" in blockSight(bot.world, eye, c))) continue;
      const ok = await mine(ctx, c, { allowLava: true, pickUp: false }).then(
        () => true,
        (e: unknown) => {
          if (e instanceof ActionError && e.code === "aborted") throw e;
          return false;
        }
      );
      if (!ok) continue;
      fetched.freed++;
      mark(`${step}: the rock over the lava at (${c.x}, ${c.y - 1}, ${c.z}) dug, the lake dug free further`);
      return true;
    }
    return false;
  };
  const fetchLava = async (step: string, count = 1, keep = 0): Promise<void> => {
    const tried: string[] = [];
    let freed = 0;
    const want = Math.min(count, carried(bot, "bucket") + carried(bot, "lava_bucket") - keep);
    const fetchStart = Date.now();
    const lavaBefore = carried(bot, "lava_bucket");
    const badStands = new Set<string>();
    const badLava = new Map<string, number>();
    let attempts = 0;
    let dugOut = false;
    while (carried(bot, "lava_bucket") < want && carried(bot, "bucket") > keep && attempts < 8) {
      throwIfAborted(ctx);
      await air(step);
      // Enough to reach the lake's top: findBlocks keeps the nearest, and over a deep lake the 400 nearest
      // were all under its top (5m3, p1 e: a room's fetch found "none in sight off the frame" with still
      // lava open to the air 8 to 12 off).
      const here = bot.entity.position;
      const cells = lavaCellsOff(24).sort((a, b) => a.distanceTo(here) - b.distanceTo(here));
      const under = lavaUnderOff(8).sort((a, b) => a.distanceTo(here) - b.distanceTo(here));
      let pick: { p: Vec3; stand: Vec3 | null; under?: boolean } | null = ordinaryPick(cells, badStands, badLava, { under });
      if (pick?.under) underFills++;
      // 9c: the lake dug free further from here before a stand is dug out at the back.
      if (!pick && freed < 8 && (await freeLava(step))) {
        freed++;
        continue;
      }
      if (!pick && !dugOut) {
        dugOut = true;
        pick = await digStandOut(step, [...cells].sort((a, b) => a.distanceTo(site) - b.distanceTo(site)));
      }
      if (!pick) break;
      attempts++;
      if (pick.stand) fetched.walks++;
      if (pick.stand && !(await walk(pick.stand, `to (${pick.stand.x}, ${pick.stand.y}, ${pick.stand.z}) for lava`, { dry: true }))) {
        badStands.add(pick.stand.toString());
        badLava.set(pick.p.toString(), (badLava.get(pick.p.toString()) ?? 0) + 1);
        tried.push(`no way to the stand by (${pick.p.x}, ${pick.p.y}, ${pick.p.z})`);
        continue;
      }
      if (pick.stand && standKind(pick.stand) === "wet") bot.setControlState("sneak", true);
      await roomForFill(step);
      // 9c: the lava still in reach from where the bot is now, else no fill from here: useOn would walk "within 2" of
      // the lava itself (5m2: into the lake). In castCave9c.itest 3 the water of step 9 moved the bot off its pick
      // between the pick and the fill, and useOn's walk took it into the lake (157 samples in lava, fire resistance on).
      if (!reach(eyesOf(bot), pick.p, pick.under === true)) {
        badLava.set(pick.p.toString(), (badLava.get(pick.p.toString()) ?? 0) + 1);
        if (pick.stand) badStands.add(pick.stand.toString());
        tried.push(`(${pick.p.x}, ${pick.p.y}, ${pick.p.z}) out of reach again before the fill`);
        mark(`${step}: (${pick.p.x}, ${pick.p.y}, ${pick.p.z}) out of reach again before the fill, no walk to it`);
        continue;
      }
      const before = bucketsCarried();
      await useOn(ctx, "bucket", pick.p).catch((e: unknown) => {
        tried.push(`(${pick!.p.x}, ${pick!.p.y}, ${pick!.p.z}): ${e instanceof Error ? e.message.slice(0, 100) : String(e)}`);
        // 12a: a fill that changed nothing counts against its cell: twice, and the next cell is filled (lavaFromHere).
        noteLavaFailed(badLava, pick!.p.toString());
      });
      if (bucketsCarried() < before) mark(`${step}: a filled bucket dropped (${bucketWord()})`);
    }
    fetched.trips++;
    fetched.fills += carried(bot, "lava_bucket") - lavaBefore;
    fetched.ms += Date.now() - fetchStart;
    mark(`lava for ${step}: ${carried(bot, "lava_bucket")} bucket(s)${tried.length ? `, ${tried.length} tries failed` : ""}${underFills ? `, ${underFills} from under the lake's top so far` : ""}`);
    if (carried(bot, "lava_bucket") > 0) return;
    fail(step, `no still lava of the lake in reach from a dry stand to fill the bucket from (${tried.join("; ") || "none in sight off the frame"}${lastPick ? `; ${lastPick}` : ""}${dugOut ? "; no stand to dig out at the back one over the lava's level either" : ""})`);
  };
  /**
   * 12a: a lava bucket emptied back into the lake from a stand in reach of its still lava (ordinaryPick's), walked to
   * first, for a failed cast whose only bucket holds lava while its water stands in the frame: the bucket is then free to
   * take the water back up, and the bot leaves with its water bucket as it came. True when the bucket is empty.
   */
  const lavaBackToLake = async (): Promise<boolean> => {
    if (carried(bot, "lava_bucket") === 0) return carried(bot, "bucket") > 0;
    if (await emptyLavaBack()) return true;
    const here = bot.entity.position;
    const pick = ordinaryPick(lavaCellsOff(24).sort((a, b) => a.distanceTo(here) - b.distanceTo(here)), new Set(), new Map(), { fromHere: false });
    if (!pick?.stand) return false;
    mark(`the lava bucket back to the lake, from (${pick.stand.x}, ${pick.stand.y}, ${pick.stand.z}), for the water's bucket`);
    if (!(await walk(pick.stand, "to the lake to empty the lava bucket back", { dry: true }))) return false;
    return emptyLavaBack();
  };
  /**
   * Before the water runs (7u): a stand for the lava of step 10, beyond the water's run (8 or more from
   * the site), that the bot can walk to without a dig; else one dug out at the back now, while the site is
   * dry. The server test of z1v-s5's thin lake (one cell of air over its top, rock up to the roof): after
   * step 9 the water filled the dug site, the only open cells about were the site's own, none in reach of
   * still lava, and the pathfinder digs no block that touches water, so no way out could be dug then.
   */
  const standForAfterTheWater = async (): Promise<void> => {
    const far = lavaCellsOff(24)
      .filter((p) => p.distanceTo(site) >= 8)
      .sort((a, b) => a.distanceTo(site) - b.distanceTo(site));
    if (far.length === 0) return;
    const known = ordinaryPick(far, new Set(), new Map(), { fromHere: false, standOk: (c) => c.distanceTo(site) >= 7, noDig: () => true });
    if (known) return;
    const dug = await digStandOut("a stand for step 10, before the water runs", far);
    if (dug) mark(`a stand for step 10 dug out before the water runs: (${schemeOf(f, dug.stand).join(",")})`);
  };
  /** The stand (scheme feet cell) each column's last pour came off from, by the column's z (7u). */
  const pouredFrom = new Map<number, [number, number, number]>();
  /** Feet down in the water before a pour from a stand: afloat, the eyes see from higher than the stand. */
  const settle = async (): Promise<void> => {
    bot.setControlState("jump", false);
    for (let i = 0; i < 15 && !bot.entity.onGround; i++) await ticks(bot, 1);
  };
  const pour = async (item: "water_bucket" | "lava_bucket", cell: [number, number, number], step: string, prefer?: [number, number, number], standZ?: number, stands?: Array<[number, number, number]>): Promise<void> => {
    const target = W(...cell);
    const support = prefer ? W(...prefer) : undefined;
    const done = (): void => {
      if (item === "lava_bucket") lava++;
      else water++;
    };
    const poured = async (): Promise<void> => {
      done();
      // 13m: the front stand is no stand to walk to (the pathfinder steps into none of the frame's plane): not kept as one.
      if (!onFront()) pouredFrom.set(cell[1], schemeOf(f, bot.entity.position));
      mark(`${step}: poured from (${schemeOf(f, bot.entity.position).join(",")})`);
    };
    /**
     * 9c: never from inside the frame's plane (x 1 and 2): every stand of the scheme lies behind it. In castCave9c.itest 9
     * (on the line) the water of step 9 pushed the bot from (0,1,2) into the opening (1,1,2); the pour of (1,0,2) made
     * from there left the cell air, (0,1,2) turned obsidian, the water's column shut, and step 10 failed with no stand
     * left behind the shore (z7d-s3 100.0 min failed at the same cell: "no face to pour against at (1,0,2)").
     */
    const fromHere = async (): Promise<boolean> => {
      if (inPlane() && !onFront()) {
        mark(`${step}: not from inside the frame's plane (${schemeOf(f, bot.entity.position).join(",")})`);
        return false;
      }
      return emptyInto(ctx, item, target, support);
    };
    if (await fromHere()) return poured();
    // From the middle of the cell it stands in, upright: a face past the tower's corner is in sight only
    // from about there (5m2: the near column from the shore cell beside it).
    intoTheMiddle(bot);
    const sneaking = bot.getControlState("sneak");
    bot.setControlState("sneak", false);
    await ticks(bot, 3);
    if (await fromHere()) return poured();
    mark(`${step}: not from here (${lastPourWhy.slice(0, 300)})`);
    // 13m: no face in sight from the front stand: the stands behind the shore for the rest of the call.
    if (onFront()) leaveFront(step, `no face in sight from it (${lastPourWhy.slice(0, 160)})`);
    bot.setControlState("sneak", sneaking);
    // Where the last pour into this column came off first (7u: with one bucket a fetch comes between the
    // near column's two cells; in castSite.itest's rooms (1,0,3) was in sight only from (0,1,2), where
    // (1,0,2) had been poured from, and the stands tried before it hid it behind the tower).
    const known = pouredFrom.get(cell[1]);
    const list: Array<[number, number, number]> = [...(known ? [known] : []), ...(stands ?? []).filter((st) => !known || st.join(",") !== known.join(","))];
    // Not seen from here: from the stand cells given, else from behind the shore beside it.
    for (const st of list) {
      if (!(await goStand(st, step))) continue;
      await settle();
      bot.setControlState("sneak", true);
      if (await fromHere()) return poured();
      mark(`${step}: not from (${st.join(",")}) either (${lastPourWhy.slice(0, 160)})`);
    }
    await standAt(standZ ?? cell[1], step);
    if (await fromHere()) return poured();
    fail(step, `no face to pour against at (${cell.join(",")}) in sight (${lastPourWhy.slice(0, 400)})`);
  };
  bot.setControlState("sneak", false);
  // No block at or round the construct but the scheme's own (the user's rule, 5m): the box from
  // (-1,0,0) to (2,3,5) and 2 round it, for every placement (the pathfinder's, the reflexes', pillar's).
  setNoPlaceZone(bot, zoneAround([W(-1, -1, 0), W(2, 4, 5)], 2, "the bucket-cast portal's build"));
  const placements = movements?.exclusionAreasPlace;
  const zoneRule = zonePlaceCost(bot);
  placements?.push(zoneRule);
  // Nor does the pathfinder dig the construct or walk through the frame (castPathRules).
  const pathRules = castPathRules(f);
  movements?.exclusionAreasBreak?.push(pathRules.dig);
  movements?.exclusionAreasStep?.push(pathRules.step);
  if (roomRule) movements?.exclusionAreasBreak?.push(roomRule);
  const own = <T>(cells: Array<[number, number, number]>, fn: () => Promise<T>): Promise<T> => placingOwn(bot, cells.map((c) => W(...c)), fn);
  type Cell3 = [number, number, number];
  /**
   * Step 10's stands behind the shore for a cell of the frame. The far side (z 3) from the shore beyond the helpers, where the water
   * does not run. For the top row (z 1 and 2) a face of (1,1,4) or the rock over the frame is in sight from the helper's top, or
   * from behind the shore (5m2: at a cave lake (0,2,3) could not be reached). The near and far columns from the shore beyond the
   * edge's ends, else from the shore cells next to them, in the water (5m2: at revcast's lake the shore ended at the edge's near
   * end, lava under (0,-1,2), and from behind the shore the tower hides (1,0,3); from (0,1,2) it is in sight). The top row from
   * behind the shore first: on the helper's top (0,2,3) the water running off it pushed the bot into the frame's opening once (5m2,
   * 5v's pool), where no walk starts.
   */
  const cellStands = (c: Cell3): Cell3[] => (c[1] === 3 ? [[0, 4, 2], [-1, 4, 2], [-1, 3, 2], [0, 2, 3]] : c[1] === 0 ? [[0, -1, 2], [0, 1, 2], [0, 1, 3], [-1, 0, 2], [-1, -1, 2]] : [[-1, 2, 2], [-1, 1, 2], [-1, 3, 2], [0, 2, 3]]);
  /** 18i: the water of step 9 standing at (0,1,4) (a source). */
  const water014 = (): boolean => {
    const b = blockAt(W(0, 1, 4));
    return b?.name === "water" && Number((b.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) === 0;
  };
  /** 18i: a block in a helper's cell that a block placed there does not replace (a flower, a torch): broken first (no stone: by hand). */
  const clearForHelper = async (c: Cell3, step: string): Promise<void> => {
    const b = blockAt(W(...c));
    if (!b || solid(b) || REPLACEABLE.has(b.name)) return;
    await mine(ctx, W(...c), { pickUp: false }).catch((e: unknown) => {
      if (e instanceof ActionError && e.code === "aborted") throw e;
      fail(step, `could not clear (${c.join(",")}) of ${b.name} for the helper: ${e instanceof Error ? e.message : String(e)}`);
    });
  };
  /**
   * 18i: the body out of a helper's cell before its click (no block goes into the bot): into the middle of the cell it stands in,
   * else to the stands behind the shore. A call back with the water running in the cells: the stand's water pushed the box 0.2 into
   * (0,2,2), and the place was refused ("where the bot's own body is").
   */
  const bodyOff = async (c: Cell3, step: string): Promise<void> => {
    const inIt = (): boolean => bodyCells(bot.entity.position).some((b) => b.equals(W(...c)));
    for (let i = 0; i < 2 && inIt(); i++) {
      if (i === 1 || bot.entity.position.floored().equals(W(...c))) await standAt(2, step);
      mark(`${step}: 18i off the helper's cell (${c.join(",")}): ${intoTheMiddle(bot)}`);
      await ticks(bot, 4);
    }
  };
  /**
   * 18i (castHelperKnobs.recheck, the owner's word): the helpers (0,2,2) and (0,3,2) checked before step 10, at every call that comes
   * to it, and a missing one set again: from where the bot stands (the front stand sees the shore block's top under (0,2,2) over the
   * opening), else from behind the shore. z18b-s2: (0,2,2) held leaf litter at step 7, the water of step 9 washed it away and ran past
   * y 3, and three calls failed at (1,3,3). Then the water of step 9 runs over them again before the next pour.
   */
  const helpersWhole = async (step: string): Promise<void> => {
    if (!castHelperKnobs.recheck) return;
    const gone = helpersGone(blockAt as never, f);
    if (gone.length === 0) return;
    mark(`${step}: 18i the helper${gone.length > 1 ? "s" : ""} ${gone.map((c) => `(${c.join(",")}) (${name(...c)})`).join(" ")} not there: set again`);
    for (const c of gone) {
      if (!helpersGone(blockAt as never, f).some((g) => g.join() === c.join())) continue;
      const what = `${step} (18i: the helper at (${c.join(",")}) set again)`;
      await clearForHelper(c, what);
      const here = await own([c], () => place(ctx, helperName(bot), W(...c), { stayPut: true, noLean: true })).then(
        () => true,
        (e: unknown) => {
          if (e instanceof ActionError && e.code === "aborted") throw e;
          mark(`${what}: not from here (${e instanceof Error ? e.message.slice(0, 140) : String(e)})`);
          return false;
        }
      );
      if (here) continue;
      await standAt(2, what);
      await bodyOff(c, what);
      await own([c], () => place(ctx, helperName(bot), W(...c))).catch((e: unknown) => fail(what, e instanceof Error ? e.message : String(e)));
    }
    const still = helpersGone(blockAt as never, f);
    if (still.length) fail(`${step} (18i: the helpers set again)`, `${still.map((c) => `(${c.join(",")}) is ${name(...c)}`).join(", ")}, not a block`);
    if (water014()) await ticks(bot, 30);
    mark(`${step}: 18i the helpers whole again`);
  };
  /** 18i: the water of step 9 taken up from (0,1,4) (step 11's stands), off the front stand first. */
  const waterUp014 = async (step: string): Promise<void> => {
    await roomForFill(step);
    if (onFront()) {
      await offFront(step);
      await outOfTheFrame(step);
    }
    let up = await useOn(ctx, "bucket", W(0, 1, 4)).then(() => carried(bot, "water_bucket") > 0, () => false);
    for (const st of [[0, 2, 3], [-1, 1, 2], [0, 1, 2], [-1, 2, 2]] as Cell3[]) {
      if (up || !water014()) break;
      if (!(await goStand(st, step))) continue;
      up = await useOn(ctx, "bucket", W(0, 1, 4)).then(() => carried(bot, "water_bucket") > 0, () => false);
    }
    mark(`${step}: the water of step 9 ${up ? "taken up from (0,1,4)" : "not taken up from (0,1,4)"}`);
  };
  /** 18i: where the last resort's water stands while its cell is cast (the catch takes it back too). */
  let lastSpot: Cell3 | null = null;
  /** 18i: the last resort took the water of step 9 from (0,1,4): step 11 takes nothing back from there. */
  let lastResortRan = false;
  /**
   * 18i, the last resort (castHelperKnobs.lastResort; the owner's word, 2026-12-03: "only as an emergency, never the standard"): a frame
   * cell whose lava stayed lava (taken back) with the helpers whole, after the frame's other cells: water set from outside the frame
   * into a cell beside it (lastResortSpots: open, a face to pour against), the lava poured in (turned at once by the water beside it),
   * the water taken back. One bucket: the lava taken back is emptied into the lake, the water of step 9 taken up from (0,1,4) (the other
   * cells are cast), the lava fetched after the water is set.
   */
  const lastResortCell = async (c: Cell3): Promise<void> => {
    const step = `step 10 (18i: the last resort at (${c.join(",")}))`;
    await helpersWhole(step);
    const spot = lastResortSpots(c).find((q) => {
      const b = blockAt(W(...q));
      return (open(b) || wet(b)) && FACES.some((d) => !W(...q).plus(d).equals(W(...c)) && solid(blockAt(W(...q).plus(d))));
    });
    if (!spot) return fail(step, `no open cell beside (${c.join(",")}) outside the frame with a face to pour the water against`);
    mark(`${step}: water beside it at (${spot.join(",")}) from outside the frame, the lava in, the water back`);
    // The water of step 9 itself when it stands at (0,1,4) (step 11 then has none to take back there), else a water bucket carried.
    if (water014()) {
      if (carried(bot, "bucket") === 0 && carried(bot, "lava_bucket") > 0 && !(await lavaBackToLake())) fail(step, `the lava bucket not emptied back into the lake for the water (${bucketWord()})`);
      if (carried(bot, "bucket") > 0) {
        await waterUp014(step);
        if (water014()) fail(step, `the water at (0,1,4) not taken up (${bucketWord()})`);
        lastResortRan = true;
      }
    }
    if (carried(bot, "water_bucket") === 0) fail(step, `no water carried and none at (0,1,4) (${bucketWord()})`);
    lastSpot = spot;
    await pour("water_bucket", spot, `${step} (water into (${spot.join(",")}))`, undefined, spot[1], cellStands(c));
    await ticks(bot, 10);
    if (carried(bot, "lava_bucket") === 0) await fetchLava(step);
    bot.entity.velocity.x = 0;
    bot.entity.velocity.z = 0;
    await ticks(bot, 2);
    await pour("lava_bucket", c, step, undefined, c[1], cellStands(c));
    await ticks(bot, 10);
    if (name(...c) === "lava") {
      await roomForFill(step, true);
      await useOn(ctx, "bucket", W(...c)).catch(() => undefined);
      fail(step, `(${c.join(",")}) stayed lava with the water beside it at (${spot.join(",")}) (taken back)`);
    }
    expect(step, [c], (n) => n === "obsidian", "obsidian");
    // The water back from beside it (the lava emptied the bucket).
    const n = W(...spot);
    const there = (): boolean => blockAt(n)?.name === "water" && Number((blockAt(n)?.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) === 0;
    let back = !there();
    if (!back) {
      await roomForFill(step, true);
      if (onFront()) {
        await offFront(step);
        await outOfTheFrame(step);
      }
      back = await useOn(ctx, "bucket", n).then(() => !there(), () => false);
      for (const st of cellStands(c)) {
        if (back) break;
        if (!(await goStand(st, step))) continue;
        back = await useOn(ctx, "bucket", n).then(() => !there(), () => false);
      }
    }
    if (!back) fail(step, `the water at (${spot.join(",")}) beside it not taken back (${bucketWord()})`);
    lastSpot = null;
    mark(`${step}: (${c.join(",")}) obsidian, the water back from (${spot.join(",")})`);
  };
  try {
    // 9c: each step below is skipped when its blocks show it done (a frame begun before and come back to: the owner's
    // word, "a portal cast already begun he should always find again", and finish). In a cast begun now none is done.
    const helperAt121 = (): boolean => solid(blockAt(W(1, 2, 1))) && name(1, 2, 1) !== "obsidian";
    /**
     * The water at (1,1,1), where steps 3 and 4 need it over the edge: a frame come back to after a failed call has it
     * taken back (the kit kept whole), and it goes in again as at step 2.
     */
    const waterAtEdge = async (step: string): Promise<void> => {
      if (name(1, 1, 1) === "water") return;
      if (carried(bot, "water_bucket") === 0) fail(step, `no water at (1,1,1) and no water bucket carried (${bucketWord()})`);
      await pour("water_bucket", [1, 1, 1], `${step} (the water back into (1,1,1))`, helperAt121() ? [1, 2, 1] : undefined, 1);
      await ticks(bot, 20);
      expect(step, [[1, 1, 1]], (n) => n === "water", "water");
    };
    /**
     * 12a: lava into a cell of the edge's row that holds no still lava (a room's row, dug; the end of a 3-long edge): the
     * bucket filled when it holds none (with one bucket the water poured at step 2 freed it), poured from the shore cell
     * over the cell or the one behind it.
     */
    const lavaIntoRow = async (z: 0 | 3, step: string): Promise<number | null> => {
      if (carried(bot, "lava_bucket") === 0) await fetchLava(step);
      await pour("lava_bucket", [1, z, 1], step, undefined, z, [[0, z, 2], [-1, z, 2]]);
      const poured = worldAge(bot);
      await ticks(bot, 10);
      return poured;
    };
    mark(`site ${resumed ? `as left before (${stepsBefore} steps done)` : plan.digs.length ? `dug out (${dug})` : "as it was"}`);
    // 1. The helper at (1,2,1). At a deep lake (lava under the edge too) the only face to place it
    // against is the shore block's side over the lake, seen by leaning out from the shore cell over it
    // (place's lean, from (0,2,2)); over a shallow one the floor's top under the lava will do (5m2:
    // revcast's lake, two deep, refused from behind the shore).
    if (name(1, 0, 1) !== "obsidian" && !helperAt121()) {
      if (solid(bot.blockAt(W(1, 2, 0))) || !(await goStand([0, 2, 2], "step 1"))) await standAt(2, "step 1");
      await own([[1, 2, 1]], () => place(ctx, helperName(bot), W(1, 2, 1))).catch((e: unknown) => fail("step 1 (a helper at (1,2,1))", e instanceof Error ? e.message : String(e)));
      expect("step 1 (a helper at (1,2,1))", [[1, 2, 1]], (n) => n !== "lava" && n !== "air", "a block");
      steps.push("1 helper at (1,2,1)");
      mark("1 helper at (1,2,1)");
    }
    // 2. Water against its side into (1,1,1): (1,0,1) turns. 12a (one bucket): in a room the row is dug, no lava yet (5m3
    // poured the row of 4 first, which took a bucket beside the water's: here the water is in the only one). The water
    // runs into (1,0,1), rock round it but the frame's plane over it, and lava poured into it then turns at once.
    if (name(1, 0, 1) !== "obsidian") {
      if (name(1, 1, 1) !== "water") {
        await pour("water_bucket", [1, 1, 1], "step 2 (water into (1,1,1))", [1, 2, 1], 1);
        await ticks(bot, 20);
      }
      expect("step 2 (water into (1,1,1))", [[1, 1, 1]], (n) => n === "water", "water");
      if (name(1, 0, 1) !== "obsidian" && name(1, 0, 1) !== "lava") await lavaIntoRow(0, "step 2 (lava into the row's (1,0,1))");
      expect("step 2 (water into (1,1,1))", [[1, 0, 1]], (n) => n === "obsidian", "obsidian");
      steps.push("2 water at (1,1,1): (1,0,1) obsidian");
      mark("2 water at (1,1,1): (1,0,1) obsidian");
    }
    // 3. The helper away: (1,3,1) turns. 12a: the row's far end filled first where it holds no still lava (the end of a
    // 3-long edge, dug; a room's), while the helper still parts it from the water: after step 2, which freed the bucket
    // (5m and 5m3 poured it before step 1, with a bucket beside the water's).
    if (name(1, 3, 1) !== "obsidian") {
      await waterAtEdge("step 3 (the helper away)");
      // The world age heard when lava went into (1,3,1) in this call (null: none heard; undefined: none poured).
      let rowEndPoured: number | null | undefined;
      if (!isStill(blockAt(W(1, 3, 1)))) {
        const step = plan.room ? "step 3 (lava into the row's (1,3,1))" : "making the edge 4 long";
        if (solid(blockAt(W(1, 3, 1)))) await mineFrom([1, 3, 1], step, [[-1, 3, 2], [0, 3, 2], [-1, 2, 2]]);
        rowEndPoured = await lavaIntoRow(3, step);
        // Still lava with the helper between it and the water; turned at once where the water reaches it already.
        expect(step, [[1, 3, 1]], (n) => n === "lava" || n === "obsidian", "lava");
        if (!plan.room) {
          steps.push("the edge made 4 long");
          mark("the edge made 4 long");
        }
      }
      // The lava just poured at (1,3,1) settles first, its first spread run with nowhere to go (helperMayGo); with no world
      // age heard, the spread's ticks and the age's interval waited out.
      if (rowEndPoured !== undefined && helperAt121()) {
        if (rowEndPoured === null) await ticks(bot, LAVA_SPREAD_TICKS + AGE_HEARD_EVERY);
        else {
          for (let i = 0; i < 100; i++) {
            const now = worldAge(bot);
            if (now === null || helperMayGo(now - rowEndPoured)) break;
            await ticks(bot, 2);
          }
        }
      }
      if (helperAt121()) await mineFrom([1, 2, 1], "step 3 (the helper away)", [[-1, 2, 2], [0, 2, 2], [-1, 3, 2]]);
      await ticks(bot, 30);
      expect("step 3 (the helper away)", [[1, 3, 1]], (n) => n === "obsidian", "obsidian");
      steps.push("3 helper away: (1,3,1) obsidian");
      mark("3 helper away: (1,3,1) obsidian");
    }
    // 4. The floor: (1,1,0) and (1,2,0) dug (unless obsidian), lava poured into each.
    if (name(1, 1, 0) !== "obsidian" || name(1, 2, 0) !== "obsidian") {
      for (const z of [1, 2]) {
        if (name(1, z, 0) === "obsidian") continue;
        await waterAtEdge(`step 4 (the floor at (1,${z},0))`);
        // From the shore's edge cell itself: from further back the shore block hides it.
        if (!open(blockAt(W(1, z, 0))) && name(1, z, 0) !== "lava") await mineFrom([1, z, 0], `step 4 (the floor at (1,${z},0))`, [[0, z, 2], [0, z === 1 ? 0 : 3, 2]]);
        // One bucket for the lava (the owner's word, 7u), each floor cell's its own fetch.
        if (carried(bot, "lava_bucket") === 0) await fetchLava(`step 4 (the floor at (1,${z},0))`);
        await pour("lava_bucket", [1, z, 0], `step 4 (the floor at (1,${z},0))`, undefined, z, [[0, z, 2]]);
        await ticks(bot, 10);
        expect(`step 4 (the floor at (1,${z},0))`, [[1, z, 0]], (n) => n === "obsidian", "obsidian");
      }
      steps.push("4 floor (1,1,0) (1,2,0) obsidian");
      mark("4 floor (1,1,0) (1,2,0) obsidian");
    }
    // 5. The tower of 3 on (0,0,1): stand on it, pillar up. 6 needs the bot on its top: a tower left part-built, or
    // whole with no block at (1,0,4) yet (a cast cut between the two), is taken down and built again from its base.
    const towerBlock = (y: number): boolean => !["air", "cave_air", "water", "lava", "unloaded"].includes(name(0, 0, y));
    const towerWhole = (): boolean => [2, 3, 4].every(towerBlock);
    const sixDone = (): boolean => !["air", "cave_air", "water", "lava"].includes(name(1, 0, 4));
    if (!towerWhole() || !sixDone()) {
      for (const y of [4, 3, 2]) {
        if (!towerBlock(y)) continue;
        await mineFrom([0, 0, y], "step 5 (a tower left part-built taken down)", [[-1, 0, 2], [0, -1, 2], [0, 1, 2], [-1, 1, 2]]);
        mark(`step 5: the tower's (0,0,${y}) left from before taken down`);
      }
      const base = W(0, 0, 2);
      const onBase = await runGoal(ctx, new goals.GoalBlock(base.x, base.y, base.z), 30000, "onto the tower's base").then(
        () => true,
        () => false
      );
      if (!onBase) fail("step 5 (the tower on (0,0,1))", "could not stand on (0,0,1)");
      await own([[0, 0, 2], [0, 0, 3], [0, 0, 4]], () => pillar(ctx, 3)).catch((e: unknown) => fail("step 5 (the tower on (0,0,1))", e instanceof Error ? e.message : String(e)));
      expect("step 5 (the tower on (0,0,1))", [[0, 0, 2], [0, 0, 3], [0, 0, 4]], (n) => n !== "air" && n !== "water" && n !== "lava", "a block");
      steps.push("5 tower (0,0,2..4)");
      mark("5 tower (0,0,2..4)");
    }
    // 6. From the tower's top, sneaking to its lake side, a block against it into (1,0,4).
    if (!sixDone()) {
      const top = W(0, 0, 4);
      const along = (): number => (bot.entity.position.x - (top.x + 0.5)) * f.lake.x + (bot.entity.position.z - (top.z + 0.5)) * f.lake.z;
      bot.setControlState("sneak", true);
      await bot.look(Math.atan2(f.lake.x, f.lake.z), -1.2, true);
      bot.setControlState("back", true);
      for (let i = 0; i < 40 && along() < 0.7; i++) await ticks(bot, 1);
      bot.setControlState("back", false);
      const ref = bot.blockAt(top);
      if (!ref) fail("step 6 (a block at (1,0,4))", "the tower's top is not loaded");
      await equipUnlocked(ctx, helperName(bot));
      await own([[1, 0, 4]], () => bot.placeBlock(ref as Block, f.lake.clone())).catch((e: unknown) => fail("step 6 (a block at (1,0,4))", e instanceof Error ? e.message : String(e)));
      await ticks(bot, 4);
      expect("step 6 (a block at (1,0,4))", [[1, 0, 4]], (n) => n !== "air", "a block");
      steps.push("6 block at (1,0,4)");
      mark("6 block at (1,0,4)");
      // Back to the tower's middle, then down behind it to the shore.
      bot.setControlState("forward", true);
      for (let i = 0; i < 40 && along() > 0.05; i++) await ticks(bot, 1);
      bot.setControlState("forward", false);
      bot.setControlState("sneak", false);
    }
    // 9c: once the water stands at (0,1,4) (step 9 done) steps 7 and 8 are behind it.
    const waterSource = (x: number, z: number, y: number): boolean => {
      const b = blockAt(W(x, z, y));
      return b?.name === "water" && Number((b.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) === 0;
    };
    const nineDone = (): boolean => waterSource(0, 1, 4);
    // 7. Helpers at (0,2,2) and (0,3,2), from the shore behind. 18i (castHelperKnobs.recheck): into any cell with no full block, at
    // every call where step 9 is not done (helpersGone; the line placed only into air and took any other name but water for the helper:
    // z18b-s2's leaf litter in (0,2,2)).
    const helperWanted = (z: number): boolean => (castHelperKnobs.recheck ? helpersGone(blockAt as never, f).some((c) => c[1] === z) : name(0, z, 2) === "air" || name(0, z, 2) === "cave_air");
    if (!nineDone() && [2, 3].some(helperWanted)) {
      await standAt(2, "step 7");
      for (const z of [2, 3]) {
        if (!helperWanted(z)) continue;
        if (castHelperKnobs.recheck) {
          await clearForHelper([0, z, 2], `step 7 (a helper at (0,${z},2))`);
          await bodyOff([0, z, 2], `step 7 (a helper at (0,${z},2))`);
        }
        await own([[0, z, 2]], () => place(ctx, helperName(bot), W(0, z, 2))).catch((e: unknown) => fail(`step 7 (a helper at (0,${z},2))`, e instanceof Error ? e.message : String(e)));
      }
      const notThere = castHelperKnobs.recheck ? helpersGone(blockAt as never, f) : [];
      if (notThere.length) fail("step 7 (helpers at (0,2,2) (0,3,2))", `${notThere.map((c) => `(${c.join(",")}) is ${name(...c)}`).join(", ")}, not a block`);
      expect("step 7 (helpers at (0,2,2) (0,3,2))", [[0, 2, 2], [0, 3, 2]], (n) => n !== "air" && n !== "water", "a block");
      steps.push("7 helpers (0,2,2) (0,3,2)");
      mark("7 helpers (0,2,2) (0,3,2)");
    }
    // 8. Air at (0,1,2) (0,1,3) (0,1,4) and (-1,1,2).
    const eightCells: Array<[number, number, number]> = [[0, 1, 2], [0, 1, 3], [0, 1, 4], [-1, 1, 2]];
    /**
     * 13m: running water in those cells is the cast's own, running off: a call cut in step 9 or 10 (the standstill watch, a
     * reflex) whose water was taken back from (0,1,4) or set aside. The line dug at it: "could not dig (0,1,2): water at ...
     * cannot be dug" (z11o-s7, z11q-s6, z11y-s7, z12c-s7), "nothing to mine ...: it is air" (z12d-s8, run off by the dig),
     * "(0,1,2) is in sight from none of ..." (z12c-s7, z11y-s7). Waited out (about 2 s); still running, it is no block to dig.
     */
    const running = (x: number, z: number, y: number): boolean => {
      const b = bot.blockAt(W(x, z, y));
      return b?.name === "water" && Number((b.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) > 0;
    };
    if (!nineDone() && eightCells.some((c) => !open(bot.blockAt(W(...c))))) {
      if (eightCells.some((c) => running(...c))) {
        mark("step 8: the water of a call before running off");
        for (let i = 0; i < 40 && eightCells.some((c) => running(...c)); i++) await ticks(bot, 2);
      }
      for (const c of eightCells) {
        if (open(bot.blockAt(W(...c))) || running(...c)) continue;
        await mineFrom(c, `step 8 (air at (${c.join(",")}))`, [[-1, 2, 2], [-2, 1, 2], [-1, 0, 2]]);
      }
      expect("step 8 (air at (0,1,2..4) and (-1,1,2))", eightCells, (n) => n === "air" || n === "cave_air" || n === "water", "air");
      const still = eightCells.filter((c) => name(...c) === "water" && !running(...c));
      if (still.length) fail("step 8 (air at (0,1,2..4) and (-1,1,2))", `still water at ${still.map((c) => `(${c.join(",")})`).join(" ")}, not air`);
      steps.push("8 air checked");
      mark("8 air checked");
    }
    // 9. The first water back from (1,1,1), then against the tower's top side into (0,1,4). First a stand for the lava
    // of step 10 beyond the water's run, dug out at the back now if there is none, while all is dry. 12a (the owner's
    // word): one bucket does it, the one step 4 emptied takes the water up from (1,1,1), and step 10's first lava is
    // fetched after the water runs. A second bucket carried is filled with lava first, while the lake beside the frame
    // is still lava (one bucket of lava, the owner's word, 7u), the other kept empty for the water.
    if (!nineDone()) {
      // 9c: at a frame come back to the water may be carried already (a failed call took it back): then no bucket is
      // kept empty for it, and nothing is taken back from (1,1,1).
      const atEdge = waterSource(1, 1, 1);
      // 13m: from the front stand (castFront.ts); the stand for step 10 beyond the water's run as before where the lava of step 10
      // is not in its bucket's reach (a room's lake beyond the rock, a lake under the rock).
      // Onto it only where its bucket reaches the lake's lava (castCave9c's lakes under the rock, 9 and 10: the walks of every fetch
      // from it were slower than from the shore).
      if (!frontLeft && frontWhy(blockAt as never, f) === "" && !frontReach()) leaveFront("step 9", "no lava in its bucket's reach");
      const fromFront = await toFront("step 9");
      // The stand beyond the water's run only where the front stand's bucket takes less than step 10's 6 (castSite.itest's r1 channel:
      // dug at the back from the front stand and walked back, 48 s more than the line, its 6 pours then all from the front stand).
      if (!fromFront || frontReachCount() < 6) await standForAfterTheWater();
      if (lavaBeforeTheWater(bucketsOf(bot), atEdge)) await fetchLava("step 9 (lava buckets filled before the water runs)", 1, atEdge ? 1 : 0);
      else mark(`step 9: no lava before the water runs (${bucketWord()}): the bucket takes the water`);
      if (fromFront) await toFront("step 9");
      if (atEdge) {
        // An empty bucket for the water (5m3: r1 had none here, a bucket dropped at a fill with no free
        // slot): one lava bucket emptied back into the lake when none is left, else a clear failure (the
        // water at (1,1,1) is then taken back with the bucket the failure frees, below).
        if (carried(bot, "bucket") === 0 && !(await emptyLavaBack())) fail("step 9 (the water back from (1,1,1))", `no empty bucket for the water (${bucketWord()})`);
        // 13m: from the front stand when the water's top is in reach and in the line of the aim from it (useOn walks otherwise).
        if (onFront()) {
          const eye = eyesOf(bot);
          const top = W(1, 1, 1).offset(0.5, 0.8, 0.5);
          if (eye.distanceTo(top) > AIM_REACH || !clearLine(blockAt as never, eye, top, W(1, 1, 1))) leaveFront("step 9", "the water at (1,1,1) not in reach from it");
        }
        if (!onFront() || frontLeft) await standAt(2, "step 9");
        await roomForFill("step 9 (the water back from (1,1,1))");
        await useOn(ctx, "bucket", W(1, 1, 1)).catch((e: unknown) => fail("step 9 (the water back from (1,1,1))", e instanceof Error ? e.message : String(e)));
      } else if (!onFront() || frontLeft) await standAt(2, "step 9");
      if (carried(bot, "water_bucket") === 0) fail("step 9 (the water back from (1,1,1))", `the bucket did not fill (${bucketWord()})`);
      bot.setControlState("sneak", true);
      // From the shore cell under it first: the tower top's side is in sight straight up from there
      // (p1 e: from behind the shore no face was in sight once).
      // 13m: from the front stand against any face into (0,1,4) in sight (the tower's top, the rock over a cave lake's cell).
      await pour("water_bucket", [0, 1, 4], "step 9 (water into (0,1,4))", onFront() ? undefined : [0, 0, 4], 2, [[0, 1, 2], [-1, 1, 2], [-1, 2, 2]]);
      await ticks(bot, 30);
      expect("step 9 (water into (0,1,4))", [[0, 1, 4]], (n) => n === "water", "water");
      steps.push("9 water moved to (0,1,4)");
      mark("9 water moved to (0,1,4)");
    }
    // 10. Lava into the frame's other cells, each turned by the water. 18i: the helpers whole first (castHelperKnobs.recheck).
    await helpersWhole("step 10");
    /** 18i: cells whose lava stayed lava (taken back), for the last resort after the others (castHelperKnobs.lastResort). */
    const short: Cell3[] = [];
    for (const c of [[1, 0, 2], [1, 0, 3], [1, 1, 4], [1, 2, 4], [1, 3, 2], [1, 3, 3]] as Array<[number, number, number]>) {
      const step = `step 10 (lava into (${c.join(",")}))`;
      // 9c: cast before at a frame come back to.
      if (name(...c) === "obsidian") continue;
      // 13m: on the front stand before the fetch: the lava beside it is filled from there. With none in its bucket's reach (a room's
      // lake beyond the rock, a lake under the rock) the stands behind the shore, as before: once the water of step 9 falls through
      // the opening the way back onto it is under the water's column, the body pushed down in the opening's foot (z12d-s8's room on
      // the fix: "not got onto (2,1,2) (at (1,1,1))" after a fetch out of the door).
      if (!frontLeft && carried(bot, "lava_bucket") === 0 && !frontReach()) leaveFront(step, "no lava in its bucket's reach");
      await toFront(step);
      if (carried(bot, "lava_bucket") === 0) await fetchLava(step);
      const stands = cellStands(c);
      mark(step);
      for (let attempt = 0; attempt < 2; attempt++) {
        if (carried(bot, "lava_bucket") === 0) await fetchLava(step);
        await air(step);
        // The water back at (0,1,4) if it was set aside for the fetch (dryForWalk).
        await waterBack(step);
        // 13m: the pour from the front stand (back on it when a fetch walked off it).
        await toFront(step);
        // Still and upright for the click: the water's push between the look and the click sent the
        // lava elsewhere (p1 runs: "(1,0,2) is air, not obsidian" after a pour that counted as done).
        bot.entity.velocity.x = 0;
        bot.entity.velocity.z = 0;
        await ticks(bot, 2);
        await pour("lava_bucket", c, step, undefined, c[1], stands);
        await ticks(bot, 10);
        if (!onFront()) await outOfTheFrame(step);
        if (name(...c) !== "air" && name(...c) !== "cave_air" && name(...c) !== "water") break;
        mark(`${step}: the cell is still ${name(...c)} after the pour, once more`);
      }
      if (name(...c) === "lava") {
        // Did not turn: taken back at once, so no lava runs from the frame.
        await roomForFill(step, true);
        await useOn(ctx, "bucket", W(...c)).catch(() => undefined);
        // 18i: the last resort for it after the other cells (castHelperKnobs.lastResort).
        if (castHelperKnobs.lastResort && name(...c) !== "lava") {
          short.push(c);
          mark(`${step}: (${c.join(",")}) stayed lava (taken back): 18i the last resort for it after the other cells`);
          continue;
        }
        fail(step, `(${c.join(",")}) stayed lava (taken back): the water does not reach it`);
      }
      expect(step, [c], (n) => n === "obsidian", "obsidian");
    }
    for (const c of short) await lastResortCell(c);
    steps.push("10 frame cast");
    mark("10 frame cast");
    // 11. The water back from (0,1,4); the portal lit.
    // From where its top or a side is in sight: at a cave lake the cell behind it is rock, and from
    // behind the shore the source is hidden (p1: "cannot see the liquid" with the frame cast whole).
    // 18i: not when the last resort took it up from there and carries it.
    if (!(lastResortRan && !water014() && carried(bot, "water_bucket") > 0)) {
      if (carried(bot, "bucket") === 0 && !(await emptyLavaBack())) fail("step 11 (the water back from (0,1,4))", `no empty bucket for the water (${bucketWord()})`);
      await roomForFill("step 11 (the water back from (0,1,4))");
      // 13m: off the front stand to the shore first (from it the frame's top hides the source; the pathfinder walks off it nowhere).
      if (onFront()) {
        await offFront("step 11");
        await outOfTheFrame("step 11");
      }
      let back = await useOn(ctx, "bucket", W(0, 1, 4)).then(() => true, () => false);
      for (const st of [[0, 2, 3], [-1, 1, 2], [0, 1, 2], [-1, 2, 2]] as Array<[number, number, number]>) {
        if (back || name(0, 1, 4) !== "water") break;
        if (!(await goStand(st, "step 11"))) continue;
        back = await useOn(ctx, "bucket", W(0, 1, 4)).then(() => true, () => false);
      }
      if (!back && name(0, 1, 4) === "water") fail("step 11 (the water back from (0,1,4))", "the water at (0,1,4) is in sight from none of the stands round it");
    }
    bot.setControlState("sneak", false);
    // The opening drained first, and the cells beside it the water ran through: water left in it
    // keeps a portal from forming, and puts out the fire (5m: one lighting found the opening air
    // afterwards, no portal; under load the server drains slower).
    const opening: Array<[number, number, number]> = [[1, 1, 1], [1, 2, 1], [1, 1, 2], [1, 2, 2], [1, 1, 3], [1, 2, 3], [0, 1, 2], [0, 1, 3], [0, 1, 4], [-1, 1, 2]];
    for (let i = 0; i < 20 && opening.some((c) => name(...c) === "water"); i++) await ticks(bot, 10);
    await ticks(bot, 20);
    await standAt(1, "step 11 (lighting)");
    let lit = false;
    for (let attempt = 0; attempt < 2 && !lit; attempt++) {
      await useOn(ctx, "flint_and_steel", W(1, 1, 1)).catch((e: unknown) => (attempt === 1 ? fail("step 11 (lighting)", e instanceof Error ? e.message : String(e)) : undefined));
      await ticks(bot, 20);
      lit = name(1, 1, 1) === "nether_portal" || name(1, 2, 2) === "nether_portal";
    }
    if (!lit) fail("step 11 (lighting)", `no portal formed: (1,1,1) is ${name(1, 1, 1)}`);
    steps.push("11 lit");
    mark("11 lit");
    return {
      lit,
      at: { x: f.origin.x, y: f.origin.y, z: f.origin.z },
      lake: { x: f.lake.x, y: 0, z: f.lake.z },
      along: { x: f.along.x, y: 0, z: f.along.z },
      steps,
      lava,
      water,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      found: found.log,
      dug,
      fetches: { trips: fetched.trips, walks: fetched.walks, fills: fetched.fills, seconds: Math.round(fetched.ms / 100) / 10, standsDug: dugStands, freed: fetched.freed },
      ...(plan.room ? { room: { door: plan.room.door.door, kind: plan.room.door.kind, entry: plan.room.entry } } : {}),
      ...(resumed ? { resumed: backLog.join("; ") } : {})
    };
  } catch (error) {
    // A cast that failed after its water was placed: the water taken back, so the kit is whole for
    // the next lake (5m2, p1: the model's next call found "needs a water_bucket").
    // With no empty bucket left (5m3), one lava bucket emptied back into the lake first; the spoil thrown
    // out when the filled bucket would find no slot.
    // The site of a cast that failed is not taken again, nor one within 2 of it (7u: at 136.8 min the next
    // call took a site beside the frame 135.0 had left half cast).
    if (error instanceof ActionError && error.code === "failed") leave(plan, error.message.slice(0, 120));
    // 12u: not once the call is cut (a reflex has the body; the water stays with the frame, which the next call goes back to).
    // z11p-s3: the step failed as escape_lava cut the call, and the take-back that followed (its look, its stopNavigation, its
    // keys let go at the end) ran 0.2 s into the escape's step, whose forward key it took.
    if (!ctx.signal.aborted && !(error instanceof ActionError && error.code === "aborted") && carried(bot, "water_bucket") === 0) {
      // 18i: the last resort's water beside its cell too.
      const sources = ([[0, 1, 4], [1, 1, 1], [1, 2, 1], ...(lastSpot ? [lastSpot] : [])] as Array<[number, number, number]>).filter((c) => {
        const b = bot.blockAt(W(...c));
        return b?.name === "water" && Number((b.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) === 0;
      });
      if (sources.length > 0 && carried(bot, "bucket") === 0) {
        // 12a: with one bucket it may hold lava now (a fetch done, its pour not): emptied back into the lake from here, else
        // from a stand by the lake.
        const emptied = await emptyLavaBack().catch(() => false);
        if (!emptied && !ctx.signal.aborted && carried(bot, "lava_bucket") > 0) await lavaBackToLake().catch(() => false);
      }
      // 12u: and before each of its moves, the cut may come while it is under way.
      if (!ctx.signal.aborted && sources.length > 0 && carried(bot, "bucket") > 0 && (await roomForFill("taking the water back", true).catch(() => false))) {
        for (const c of sources) {
          if (ctx.signal.aborted) break;
          await useOn(ctx, "bucket", W(...c)).catch(() => undefined);
          if (carried(bot, "water_bucket") > 0) break;
        }
      }
      if (error instanceof ActionError && sources.length > 0) {
        const back = carried(bot, "water_bucket") > 0;
        error.message += back ? " (the water was taken back)" : " (the water could not be taken back: it is still in the frame)";
      }
    }
    throw error;
  } finally {
    setNoPlaceZone(bot, null);
    for (const [list, rule] of [[placements, zoneRule], [movements?.exclusionAreasBreak, pathRules.dig], [movements?.exclusionAreasStep, pathRules.step], [movements?.exclusionAreasBreak, roomRule]] as Array<[Rule[] | undefined, Rule | null]>) {
      const i = rule ? (list?.indexOf(rule) ?? -1) : -1;
      if (i >= 0) list!.splice(i, 1);
    }
    // 12u: a cut call's keys went with the program's end (body.ts, stopNavigation); let go of now, they are the keys of the
    // reaction that cut it.
    if (!ctx.signal.aborted) {
      bot.setControlState("sneak", false);
      bot.setControlState("back", false);
      bot.setControlState("forward", false);
    }
  }
}
