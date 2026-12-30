// 12e: the stronghold found fast, as a player finds it (mc.findStronghold). The owner, 2026-11-27 (translated): "build
// the hardening for the stronghold search. It should also not throw eyes of ender often when they only confirm the
// first triangulation. Is it built in that they can vanish after a throw? That is normal in vanilla. So the search
// should go much faster if possible." Watching z11f-s5r: the bot searched about 50 blocks above the stronghold.
//
// z11f-s5r (line c39660f): 14 eyes crafted at 3 h 40 min, the crossing of two lines 1,570 blocks east (11 off, its
// directions rounded to 3 places), at the site from about 4 h to 5 h 35 min and more, between y 0 and 71, never lower;
// five more throws there, one of which dove onto the stronghold's own point (3680, 11376), read as a bearing. The pack
// said "underground, mostly between y 0 and 40": the rule before 1.18 (strongholdPlan.ts says the vanilla rules now).
//
// What a player does, and this call does:
// 1. Two throws for the crossing: one where it stands, one 150 blocks on, half ahead and half to the side, so that
//    the lines cross well and the walk is not lost; the lines' unrounded directions and a fit that weighs each by
//    how far off its throw the point lies. When the fit is sure to a chunk corner (the stronghold's locate point is
//    one), that is the corner: no more throws.
// 2. Otherwise the walk to the crossing without a throw, in legs; there one throw off the fit's unsure axis: the eye
//    goes to the corner itself (within 12 across: it dives from above y 0) or flies across the old lines at an angle
//    that fixes the point. More throws only for a line not got, nearly parallel lines, or while 13 eyes or more are
//    carried (12 are left for the frames even when it breaks); a broken eye's flight counts as any other.
// 3. At the corner's start column (4, 4 into the chunk: the middle of the start's spiral staircase, 5 by 5) a
//    staircase down, a step each way in turn (mc.digDown's steps, 2 by 2 across, so it stays over the start), until
//    a stronghold block is in sight; the eyes see no block through rock.
// 4. Into the stronghold through the block in sight, then its corridors as they are, open space to open space by what
//    the eyes have seen (the cave explorer's map, frontier and stands, caves.ts: no place twice, kept from call to
//    call), the pie chart's spawners and chests as a lead, until end_portal_frame is in sight; then beside the frames.
//    The owner (2026-11-27): walk through the stronghold, keep where it has been, no passages dug over it (z11f-s5r2
//    dug its own tunnels along and above the corridors for minutes): inside, its walls are never dug, rock only where
//    no open way goes; a wooden door in the way is opened and walked through (door2), an iron one dug (a fifth of its
//    doorways are iron doors), a cobweb cut.
// The stronghold seen on any walk before (strongholdSight.ts, Eye Spy included) is where it goes in, no eye thrown;
// its own walks stop for one newly seen (z11f-s5r's goTo dug up through the stronghold and on).
// Its memory (the throws, the corner, the map) stays with the bot from one call to the next, so a call cut by a
// reflex goes on where it was. No locate, no block out of sight (in the open profile, as findBlocks there, the frames
// are seen through the rock), nothing a vanilla survival player cannot do.
// 13y (z13d-s4, the owner's End food of 2026-11-22): in a run for the dragon its legs at the surface take the grown prey in
// sight while the meals are under the End's 24 (wayFood.ts, its knob wayFoodKnobs). 14i (the owner, 2026-11-29): with no
// food at all a leg gathers the End's 24 first, as mc.gatherFood does (wayFood.ts gatherOnTheWay, the knob's `gather`).
// 14x (z14d-s4, the owner's words of 2026-11-30, strongholdPlan.ts strongholdColumnKnobs): the lines crossed on the point
// itself, the walk came in by a tunnel at y 25 under the sea, under the stronghold (its start's floor at y 37), and the
// stair went only down from there to y -58: "the corner was wrong"; the model then threw five eyes by hand at the point,
// all went to it, four were lost. Now step 3 is the column over the start from where the bot comes into it: up first from
// under the highest start floor and in through its floor (explore's climbIn), then down, the owner's probes at every 5th
// row; never "wrong" while the eyes hold the point. Once the point is confirmed every eye is locked, the search's and the
// model's mc.useItem (useItemChecked); a point only guessed gets its one eye at the column.
// 14x2 (the coordinator's review of 14x, the owner's "the fortress search should not take so long, or fail"): in
// it, the explorer stopped with frontier in sight that no seen way reached ("nothing in sight leads on (2 frontier groups,
// 0 of them by a way seen, 6 cells the way reaches)": under the five-way crossing's floor after the column's climb; 12e's
// cases in a hole 6 deep). Such frontier is now gone to by the pathfinder's way before walls are broken or the search stops
// (strongholdReachKnobs).
// 14x3 (the review of 14x2: its misses ran the time cap in the flooded corridors of z14d-s4's copy, swims stuck at one place
// again and again, once in the sea over it; a cave at y 16 beside 12e's; the tunnel to and fro): the stronghold's own frontier (beside a block of it the eyes have seen) first in every choice,
// other frontier only when none of its own is left (strongholdReachKnobs.ownFirst); a place in the water where swims stuck
// twice no way for the walks (stuckWater); the tunnel's step counted only when it took the bot nearer, and the tunnel kept
// to the cell it began toward (tunnelKeep).
// 14w (z14d-s4, 220 to 253 min: by day 570 blocks in 33 minutes of legs below ground; dayUp.ts): a leg from below ground
// climbs to the surface first by day (or at night once the gear is whole again after the way below); at night below after
// the way below it stops with the night's words.
// 15j (z15i-s11: the start's roof seen from an open cave over and beside the stronghold, then nine minutes of the cave taken
// for it, down to y -54, and a death there to a warden; strongholdInside.ts): once its block is seen, the first aim is to get
// in, onto its floor; only from there the explorer, and its frontier only the stronghold's own, inside. Off its floor for
// OFF_FLOOR_MS (lost in a cave), back to where it last stood on its floor, or where it came upon it, and in again
// (strongholdReachKnobs.enterFirst).
// 16e (15j's open point 1, the owner's "Yes, through the first hole", 2026-12-01; docs/phases/16e.md): from under its floor the way
// in broke 23 to 31 of the five-way crossing's bricks in 14x's under drill before a stand in it came in sight. Now a hole the
// way in dug that opens onto its inside (one of its floor's blocks gone, its own room over it) is climbed up through as
// climbIn climbs through its floor over the head (strongholdInside.ts holeInto; strongholdReachKnobs.holeClimb).
// 20g (z20d-s5: down at once over an ocean with no pickaxe, no wood and 17 meals; the End's gate refused it, and up top it
// found no tree; the owner's word of 2026-12-04, docs/phases/20g.md; descentKit.ts): in a dragon run, near the start's column
// before the way down begins, the End's wood (the pickaxes' uses for digging in, the bricks and a spare, or the arrows' way)
// and food (the gate's meals and the way's) are checked; short, they are restocked up top first (the trees in sight,
// mc.gatherFood), and still short the search stops with the words (descentKitKnobs.on).
// 20g2 (docs/phases/20g2.md, the owner's word on 20g's question 10): the stronghold known (its point located, or its blocks seen)
// marks the End run's stretch "from the stronghold on" (bowLock.ts noteStrongholdOn), from which the junk reflex keeps the End's
// gate's 192 plain blocks (junk.ts keepBlocksOf), before it 128.
// 23b (z23d on snap-bb0c2db4, 2026-12-08, 407.56 to 408.10 min; docs/phases/23b.md): no death; the bot was kicked with
// "disconnect.timeout" in the stronghold's start, its event loop held 32.8 s by this search. The model's goTo had tunnelled
// into the spiral's top under the sea; the bot stood on its own cobblestone in the spiral's open middle, the start's ceiling
// over the head at (-524, 49, -1563), the sea floor's gravel on it and the sea over that. explore's first climb (14x's "its
// block straight over the head", before the map is made) chose the climb through that brick, the pillar refused it at once
// ("gravel sits on it: dug from under it, it falls onto the head"), climbIn gave it up after CLIMB_FAILS, and the next pass
// chose it again with its count set to 0: 2000 passes in 32.6 s, each awaiting only promises already settled (the hand free,
// the refusal thrown before any real wait), so no timer and no packet ran, the keepalive neither. Now (strongholdLoopKnobs):
// a climb given up gives up its block over the head for good, for the climb and for a dig into it (digTarget), at once when
// the pillar's own rule refused that block (pillar.ts capRefusal: a fact of the place); and each pass of the loop is a tick
// long at least, its rest waited for real time, so no pass can hold the event loop.
// The owner's word (2026-12-08, translated): "The climb must not give up because gravel lies over it; just build up
// a little further over (the same logic as the climb in the overworld when it meets water?)." So (strongholdLoopKnobs.sideClimb):
// where the pillar refuses the block over the head for a falling block on it, the climb goes sideways first, as 21e's flooded
// climb does (floodClimb.ts sideWays: 2 cells along one side at the feet and the head, 1 where 2 do not go, a floor under each
// step, no falling block over the head cell, never back toward a column refused), to a column whose way up to the stronghold's
// level carries no falling block, no water and no lava, with a block of the stronghold at that level (sideClimbWays), and climbs
// up there with the same pillar (digCaps); refused there again, once more from there, SIDE_TURNS in all. 23a's rules hold (no
// step onto a floating floor, no cell dug next to a floating block; floatingFloor.ts). The climb is given up as above only where
// no column goes: at z23d's place none does (the sea floor's gravel lies on the whole ceiling round the spiral's top).
// 23b2 (23b's open point 5, taken with its recommendation by the owner's standing word; docs/phases/23b2.md): at z23d's start
// the bot was in already by the owner's test (strongholdInside.ts insideNear: a step of the spiral beside the feet, its floor
// under it and its ceiling over it), yet explore's first climb chose the ceiling over the head; the pillar refused it, the side
// climb looked and found no column, and only the next pass found the bot in. Now (strongholdLoopKnobs.insideFirst) that climb
// is not chosen while insideNear finds such a cell: the map and the walk in it first, no refused climb and no side look. A bot
// under the stronghold's floor (14x's arrival, 23b's side climb) has none beside it and climbs as before.
// mon1 (the owner's word of 2026-12-08, after a whole run in the cloud whose search's way ended over an ocean monument and whose
// bot died there, out of its boat; docs/phases/mon1.md; monument.ts monumentKnobs): no walk of the search ends in a monument's
// reach (its guardians' 16, its elder guardians' 50; goTo moves such an end out to its edge, and a walk that ended there short
// says so): a crossing in it is thrown at from its edge (`endOut`). A start's column in it is gone down to from outside
// (`descentOut`): to the zone's edge on the side the bot comes from, the End's kit checked there, the dive there (swim.ts
// diveInto: the door breaths, the hole sealed over the head) and the tunnel under the sea bed to the column at a depth out of
// the elders' 50 (monument.ts tunnelTop); the column's climb kept under their 50 (reachTop). Under their Mining Fatigue III no
// dive, stair, probe or climb is begun: the search stops with the words and the time left (`fatigue`, miningFatigue.ts).
// sea1 (the owner's word of 2026-12-17, after tobycm12's run 92 whose start's column lay under open sea with no land within 160:
// its stair stopped at all four spots in the water; docs/phases/sea1.md; seaStart.ts seaStartKnobs): a start's column under open
// water with no dry ground within old5b's 16 is gone down at the column itself, through a hole dug in the bed from a door's air
// and roofed (seaHole.ts: no door carried, one made at a table set on the bed), then the tunnel down the column; twice failed,
// the stair as before.
// door2 (the owner's word of 2026-12-18, after tobycm14's run 28 dug out six wooden doors its walks open; docs/phases/door2.md;
// strongholdDoor.ts strongholdDoorKnobs): a wooden door is a way on the search's map, gone into and so opened by the walk
// (doorWalk.ts); iron doors, doors with water beside them and a door the walk does not get into are dug as before.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { outOfCities } from "./bastion";
import { goTo, runGoal, type GoToResult } from "./nav";
import { diveSpot, inside, monumentKnobs, monumentNear, monumentZone, outToEdge, reachTop, tunnelTop, zoneNear, type MonumentSeen } from "./monument";
import { fatigueRefusal } from "./miningFatigue";
import { seaBedAt } from "./swim";
import { POND_STAND_MAX, pondStartKnobs, pondWay, type PondWay } from "./pondStart";
import { seaHolePlan, seaStartKnobs, type SeaHole } from "./seaStart";
import { holeAtSeaBed } from "./seaHole";
import { digDown } from "./descend";
import { upFirst } from "./dayUp";
import { mine } from "./blocks";
import { afloatWanted, waitAfloat } from "./underwater";
import { useItemTraced, type UseItemResult } from "./use";
import { capRefusal, pillar } from "./pillar";
import { sideWays, type SideWay } from "./floodClimb";
import { waterBesideDig, type FloodLookup } from "./climbDig";
import { FALLING_BLOCK, floatingAt, nextToFloating } from "./floatingFloor";
import { holdsWater } from "./breathing";
import { requireItem } from "./knowledge";
import { whileSafe } from "./tidy";
import { WAY_HUNTS, WAY_HUNT_MS, gatherOnTheWay, takePreyOnTheWay, wayFoodOn, wayPreyNow } from "./wayFood";
import { LEG_LOGS_MS, LEG_LOG_TAKES, legLogsOnTheWay } from "./legLogs";
import { LEG_GRAVEL_MS, LEG_GRAVEL_TAKES, legGravelOnTheWay } from "./legGravel";
import { LEG_SPIDER_HUNTS, SPIDER_HUNT_MS, spiderKnobs, spidersOnTheWay } from "./spiders";
import { legGravelKnobs } from "./gravelKit";
import { DESCENT_HOLD, descentRestock } from "./descentKit";
import { forgetStrongholdOn, noteStrongholdOn } from "./bowLock";
import { strongholdSeen, type StrongholdSighting } from "./strongholdSight";
import { inSightOnly, perceivedFindBlocks, perceivedNearbyEntities, perceptionOf, pieChart } from "./perception";
import { heardSounds } from "./hearing";
import { blockInSight, cellInfo, eyePosition, lineOfSight, viewDistance } from "./sight";
import { CaveMap, FREE, LAVA, SOLID, WATER, compassVector, frontierGroups, type CellAt, type FaceInView, type FrontierGroup, type LookResult } from "./caves";
import { LEAD_BLOCKS, ownFrontier, reachedFrontiers, standBesideFrontier, walkKey, walkReach, wayTo, type LowAt, type StateAt, type WalkNode } from "./strongholdWalk";
import { standsOpen } from "./doorWalk";
import { doorway, seenThrough, woodenDoorAt } from "./strongholdDoor";
import { floorUnder, holeInto, insideFrontier, insideNear, onItsFloor, ownCell, roofOver, standKind, type InsideCell } from "./strongholdInside";
import {
  BASELINE_MIN,
  LEG,
  STRONGHOLD_FLOOR,
  STRONGHOLD_TOP,
  NEAR_WALK,
  PARALLEL_SD,
  STRONGHOLD_BLOCKS,
  across,
  behindAThrow,
  crossingSpot,
  fitLines,
  legToward,
  nearestCorner,
  nextSpiral,
  firstPhase,
  readEye,
  eyeLockRefusal,
  pointConfirmed,
  PROBE_DEPTH,
  SPIRAL,
  probeRow,
  START_FLOOR_TOP,
  UP_FEET,
  columnStand,
  strongholdColumnKnobs,
  secondSpot,
  snapCorner,
  startColumn,
  throwAllowed,
  type ColumnPhase,
  type CornerHow,
  type EyeLine,
  type Fit,
  type SpiralWay,
  type XZ
} from "./strongholdPlan";

export interface FindStrongholdOptions {
  /** The time bound, in seconds (default 540, for a program of 600 s; at most 590). */
  maxSeconds?: number;
}

export type StrongholdStage = "throwing" | "walking" | "located" | "descending" | "inside" | "portal room";

export interface FindStrongholdResult {
  stage: StrongholdStage;
  /** Beside the portal room's frames. */
  found: boolean;
  /** The stronghold's locate point (its start chunk's corner) once known, how it was got, and the start's column. */
  corner?: XZ;
  how?: "the eye went to it" | "the lines" | "a guess, no eye to spare";
  start?: XZ;
  /** The crossing so far (before the corner), its error in blocks, and how far off it is. */
  crossing?: { x: number; z: number; within: number };
  distance?: number;
  position: Vec3Like;
  /** Throws in the whole search, eyes lost by them (broken, or left lying), eyes carried. */
  throws: number;
  eyesLost: number;
  eyes: number;
  /** The first stronghold block seen, and the frames in sight at the end with how many lack an eye. */
  firstBlock?: { name: string; at: Vec3Like };
  frames?: Vec3Like[];
  emptyFrames?: number;
  stoppedBecause?: string;
  seconds: number;
  /** The search's last steps, in words. */
  steps: string[];
  next: string;
}

interface Throw {
  line: EyeLine | null;
  near: XZ | null;
  broke: boolean;
  at: Vec3Like;
}

interface StrongholdMemory {
  throws: Throw[];
  throwCount: number;
  eyesLost: number;
  /** Throws made at the crossing (after the two). */
  atCrossing: number;
  side: 1 | -1;
  sideTried: number;
  legFails: number;
  corner?: XZ & { how: CornerHow };
  startedAt: number;
  firstBlock?: { name: string; at: Vec3Like; afterMs: number };
  portalRoom?: { frames: Vec3Like[]; afterMs: number };
  spiral?: SpiralWay;
  stairStops: number;
  /** The lowest the stair's feet came, and which of the start's 2 by 2 spots it digs at (COLUMN_SHIFTS). */
  stairLowest?: number;
  columnShift: number;
  map?: CaveMap;
  /**
   * 14x: the scan of the column over the start: its base column (the start's middle), which way it goes now, the feet's y
   * where it began, and (going up) the start's 2 by 2 spot it climbs at and its fails.
   */
  scan?: { base: XZ; phase: ColumnPhase; from: number; upShift: number; upFails: number };
  /** 14x: the feet's y the climb up through the stronghold's floor goes to, and its fails. */
  climbTo?: number;
  climbFails: number;
  /**
   * 23b: the block over the head the climb under way goes up through (its key, climbKey), and the blocks over the head whose
   * climb was given up: never chosen for a climb again, nor dug (strongholdLoopKnobs.leaveColumn).
   */
  climbBrick?: string;
  climbLeft: Set<string>;
  /** 23b: the climb's turns sideways (sideClimb), and the columns it left (none chosen again in this climb). */
  climbSides: number;
  climbAvoid: Array<{ x: number; z: number }>;
  /**
   * 16e: the cells the way in dug into its blocks (with what they were), the holes among them climbed through that failed
   * (by the hole), and the hole the climb under way goes up through.
   */
  inDug: Array<Vec3Like & { name: string }>;
  holeFails: Map<string, number>;
  climbHole?: string;
  /** 14x2: the pathfinder's ways to a frontier no seen way reaches: failed ones by their stand, and all failed. */
  reachFails: Map<string, number>;
  reachFailed: number;
  /** 14x2: the map's size when the reach ways' fails were last cleared (more seen since: tried again), and the tunnels dug. */
  reachSeen: number;
  tunnels: number;
  /** 14x2: the tunnel's steps toward the pie chart's lead with no frontier left, and the times the dead were cleared. */
  leadTunnels: number;
  deadCleared: number;
  /** 14x: the head rows the owner's probes were dug at, and the eyes that went to the point itself after it was held. */
  probed: Set<number>;
  nearEyes: number;
  confirmTried: boolean;
  digIns: number;
  doors: Set<string>;
  /** door2: the wooden doors gone into (their lower half's cell): a way from then on, water seen beside them since or not. */
  doorsOpened: Set<string>;
  /** door2: the wooden doors the walk did not get into: for the pickaxe, as every door was before. */
  doorsShut: Set<string>;
  walkFails: number;
  /** mon1: dives down outside an ocean monument's reach that failed (downOutside). */
  diveFails?: number;
  /** old5b: the pond's ways down from the dry ground beside the start's column that failed (downFromDry). */
  pondFails?: number;
  /** sea1: the ways down at a start's column under open water that failed (downAtSea), and the one begun (its column, bed and depth). */
  seaFails?: number;
  sea?: { x: number; z: number; bed: number; y: number };
  /** Walks to a sighting (strongholdSight.ts) that got nowhere; past SIGHT_FAILS the sightings are left to the eyes. */
  sightFails: number;
  /** The pie chart's lead last said in the steps. */
  leadSaid?: string;
  /** Failed walks to a frontier's cell (by its key), and the unseen cells round the last target (dead if still unseen after the look there). */
  nodeFails: Map<number, number>;
  lastTarget?: number[];
  /** The silverfish lead last said in the steps. */
  fishSaid?: string;
  /** The last frontier's cell picked, and how many times in a row. */
  lastPick?: number;
  samePick: number;
  /** 14x3: where swims got stuck, and how often there. */
  stuckAt: Array<Vec3Like & { n: number }>;
  /** 14x3: the cell the tunnel goes toward, and where its last step left the bot. */
  tunnelTo?: Vec3Like;
  tunnelFrom?: Vec3Like;
  /**
   * 15j: when the bot first stood on the stronghold's floor (ms into the search) and whether that was said; the last
   * cell it stood on its floor at and when; the ways back in that failed (by their stand), and the walks to its block
   * seen first that failed; the last words of a way back in.
   */
  inAt?: number;
  inSaid: boolean;
  lastInside?: Vec3Like;
  lastOnFloorAt: number;
  entryFails: Map<string, number>;
  anchorFails: number;
  backSaid?: string;

  /** 14x2: each stand picked, how often since the map last grew by SWING_NEW cells there, and the map's size then. */
  swings: Map<number, { count: number; seen: number }>;
  /** Walls broken through (when every way seen was walked), by their feet's cell. */
  wallsBroken: number;
  walls: Set<string>;
  /** Each wall broken, its way through, and whether rock lay behind it. */
  wallTries: Array<Vec3Like & { dx: number; dz: number; rock: boolean }>;
  /** 20g: the End's wood and food checked (descentKit.ts) with the bot over the start's column: the way down begun, no check again. */
  kitDown?: boolean;
  steps: string[];
}

const memories = new WeakMap<Bot, StrongholdMemory>();

function memoryOf(bot: Bot): StrongholdMemory {
  let m = memories.get(bot);
  if (!m) {
    m = { throws: [], throwCount: 0, eyesLost: 0, atCrossing: 0, side: 1, sideTried: 0, legFails: 0, startedAt: Date.now(), stairStops: 0, columnShift: 0, probed: new Set(), reachFails: new Map(), reachFailed: 0, reachSeen: 0, tunnels: 0, leadTunnels: 0, deadCleared: 0, nearEyes: 0, confirmTried: false, climbFails: 0, climbLeft: new Set(), climbSides: 0, climbAvoid: [], inDug: [], holeFails: new Map(), digIns: 0, doors: new Set(), doorsOpened: new Set(), doorsShut: new Set(), walkFails: 0, sightFails: 0, nodeFails: new Map(), wallsBroken: 0, walls: new Set(), wallTries: [], samePick: 0, swings: new Map(), stuckAt: [], inSaid: false, lastOnFloorAt: 0, entryFails: new Map(), anchorFails: 0, steps: [] };
    memories.set(bot, m);
  }
  return m;
}

/**
 * 14x (the owner's words of 2026-11-30: no eyes thrown again and again when they bring nothing; once the position is
 * confirmed, throwing eyes is locked): mc.useItem as the model calls it. An eye of ender once the point is confirmed is
 * refused (eyeLockRefusal: z14d-s4's model threw five near the point after the search said "the corner was wrong", all
 * went to that corner, four were lost). A guessed point's one eye may be thrown by hand: one that went to the point
 * confirms it, one that went to another chunk corner puts it right.
 */
export async function useItemChecked(ctx: ActionContext, itemName: unknown, options: { toward?: Vec3Like } = {}): Promise<UseItemResult> {
  const { bot } = ctx;
  let isEye = false;
  try {
    isEye = requireItem(bot.registry, itemName).name === "ender_eye";
  } catch {
    // useItemTraced says what is wrong with the name
  }
  const m = isEye && strongholdColumnKnobs.eyeLock && normalizeDimension(bot.game?.dimension) === "overworld" ? memories.get(bot) : undefined;
  if (m) {
    const why = eyeLockRefusal(m.corner, m.nearEyes, m.confirmTried, bot.entity.position);
    if (why) {
      bot.emit("stronghold_search" as never, `a throw by hand refused: ${why}` as never);
      throw new ActionError("cannot_use", why, { item: "ender_eye", ...(m.corner ? { corner: { x: m.corner.x, z: m.corner.z } } : {}) });
    }
  }
  const { result, flight } = await useItemTraced(ctx, itemName, options);
  if (m?.corner && flight) {
    // A guessed point's one eye, thrown by hand at its column.
    if (Math.hypot(flight.from.x - startColumn(m.corner).x, flight.from.z - startColumn(m.corner).z) <= NEAR_WALK) m.confirmTried = true;
    const reading = readEye(flight);
    if (reading.near && reading.near.x === m.corner.x && reading.near.z === m.corner.z) m.nearEyes++;
    else if (reading.near && onChunkCorner(reading.near)) {
      m.corner = { ...reading.near, how: "the eye went to it" };
      m.nearEyes = 1;
      restartColumn(m);
      bot.emit("stronghold_search" as never, `an eye thrown by hand went to ${fmt(reading.near)}: the stronghold's point is that one` as never);
    }
  }
  return result;
}

/**
 * 14x2: the explorer's way to frontier the eyes see but no seen way reaches (off: the line's "nothing in sight leads on"
 * there, or walls broken first). STRONGHOLD_REACH=off gives the line.
 */
export const strongholdReachKnobs = {
  on: (process.env.STRONGHOLD_REACH ?? "on").trim().toLowerCase() !== "off",
  /** Two stands picked in turn with nothing new seen: their groups left (off: only the same stand in a row, SAME_PICKS). */
  swing: (process.env.STRONGHOLD_REACH ?? "on").trim().toLowerCase() !== "off",
  /**
   * 14x3: the stronghold's own frontier first (beside its blocks the eyes have seen), in every choice: the walks', the
   * pathfinder's stand, the tunnel's target; other frontier (caves, the sea) only when none of its own is left.
   * STRONGHOLD_OWN_FIRST=off: as 14x2.
   */
  ownFirst: (process.env.STRONGHOLD_OWN_FIRST ?? "on").trim().toLowerCase() !== "off",
  /**
   * 14x3: a place in the water where swims stuck twice is no way: walks whose way passes it are left to the pathfinder's
   * way (z14d-s4's flooded corridors by its library: "stuck: swimming to ...: stuck at (-12933.7, 34.9, -6461.7)" again
   * and again, a new target each time, the 20 minutes gone). STRONGHOLD_STUCK_WATER=off: as before.
   */
  stuckWater: (process.env.STRONGHOLD_STUCK_WATER ?? "on").trim().toLowerCase() !== "off",
  /**
   * 14x3: the tunnel's step counts only when it took the bot nearer its target (14x2's v5 run: three steps that left it
   * further off counted), and the tunnel keeps to the cell it began toward while that is frontier and nothing else moved
   * the bot (the under drill's line arm: toward two cells in turn, each step nearer its own and back, to the time cap).
   * STRONGHOLD_TUNNEL_KEEP=off: as 14x2.
   */
  tunnelKeep: (process.env.STRONGHOLD_TUNNEL_KEEP ?? "on").trim().toLowerCase() !== "off",
  /**
   * 15j (z15i-s11 took the open cave over and beside the stronghold for it, nine minutes, a death there; the owner,
   * 2026-12-01): its block seen, in first, onto its floor (strongholdInside.ts insideStand), then the explorer from there,
   * its frontier only the stronghold's own, inside; off its floor for OFF_FLOOR_MS, back in. Code-internal (the drills
   * set it); off: as 14x3.
   */
  enterFirst: true,
  /**
   * 16e (the owner, 2026-12-01: "Yes, through the first hole"; docs/phases/16e.md): the way in from under its floor, once a hole
   * it dug opens onto its inside (one of its floor's blocks gone, its own room over it), climbs up through that hole
   * (climbIn) instead of digging more of its bricks round it. Code-internal (the drills set it); off: as 15j.
   */
  holeClimb: true
};
/**
 * 23b (z23d: the search's loop held the event loop 32.8 s, the bot kicked; docs/phases/23b.md). Code-internal (the drill sets
 * them); off: the line.
 */
export const strongholdLoopKnobs = {
  /**
   * A climb given up (the pillar's own refusal of the block over the head at once, other fails after CLIMB_FAILS) gives up
   * that block for good: no climb chosen through it again, and no dig into it (digTarget). Off: the climb chosen again with
   * its count at 0 (z23d's 2000 passes).
   */
  leaveColumn: true,
  /** Each pass of the search's loop is a tick (PASS_MS) long at least, its rest waited for real time. Off: passes back to back. */
  tickAPass: true,
  /**
   * The owner's word (2026-12-08): a block over the head refused for a falling block on it sends the climb sideways first
   * (sideClimbWays, floodClimb.ts sideWays), up a column beside it, SIDE_TURNS in a climb. Off: given up at once (with
   * leaveColumn) or tried again (without).
   */
  sideClimb: true,
  /**
   * 23b2 (23b's open point 5; docs/phases/23b2.md): explore's first climb (14x's block straight over the head, before the map)
   * is not chosen while the bot is in the stronghold already by the owner's test (inAlready: z23d's step of the spiral beside
   * the feet); the map and the walk in it first. Off: the climb chosen as 23b had it (refused there, a side look, given up).
   */
  insideFirst: true
};
/**
 * 23b2: the cell the bot is in the stronghold at already by the owner's test (strongholdInside.ts insideNear: the feet's cell,
 * or one beside it at their height, on its floor under its ceiling), which holds explore's first climb back; null where there
 * is none (or the knob is off): the climb as before. Pure.
 */
export function inAlready(cellAt: InsideCell, feet: Vec3Like, on = strongholdLoopKnobs.insideFirst): Vec3Like | null {
  return on ? insideNear(cellAt, feet) : null;
}

/** 23b2: the step line where the first climb is held back: the block over the head, and the cell in it the bot is at. */
export function inAlreadyLine(name: string, cap: Vec3Like, at: Vec3Like, feet: Vec3Like): string {
  const where = at.x === feet.x && at.y === feet.y && at.z === feet.z ? "the feet's cell" : `${fmt(at)} beside the feet`;
  return `${name} over the head at ${fmt(cap)}: in the stronghold already (${where}: its floor under, its ceiling over): no climb through it, the walk in it first`;
}
/** 23b: the shortest pass of the search's loop: a game tick. */
export const PASS_MS = 50;

/**
 * 23b: how long a pass of the search's loop that began at `passAt` waits at its end (`now`): the rest of a tick, and at least
 * 1 ms, a real wait (a timer), so the event loop runs its timers and packets (the keepalive) between any two passes. Pure.
 */
export function passWait(passAt: number, now: number): number {
  return Math.max(1, PASS_MS - (now - passAt));
}

/** 23b: a block's key in the search's climbs given up. */
export function climbKey(at: Vec3Like): string {
  return `${at.x},${at.y},${at.z}`;
}

/** 23b: whether a climb up through the block over the head at `at` may be chosen (not given up before). Pure. */
export function climbOpen(left: ReadonlySet<string>, at: Vec3Like, on = strongholdLoopKnobs.leaveColumn): boolean {
  return !on || !left.has(climbKey(at));
}

/**
 * 23b: whether a failed climb is given up now: after CLIMB_FAILS fails as before, or at once (with leaveColumn) when the
 * pillar's own rule refused the block over the head (`refused`: pillar.ts capRefusal's words: a block that falls sits on it,
 * it cannot be dug), a fact of the place no try again changes (as scanUp takes "stops the pillar" for shut). Pure.
 */
export function climbGivenUp(fails: number, refused: string | null, on = strongholdLoopKnobs.leaveColumn): boolean {
  return fails >= CLIMB_FAILS || (on && refused !== null);
}

/** 23b: how often one climb into the stronghold goes sideways for a block over the head with a falling block on it. */
export const SIDE_TURNS = 3;

/** 23b: a column beside to climb up into the stronghold in: the way there (floodClimb.ts sideWays) and its block of the stronghold. */
export interface SideClimb {
  way: SideWay;
  brick: Vec3;
}

/** 23b: a side's word. */
export function sideWord([dx, dz]: [number, number]): string {
  return dx > 0 ? "east" : dx < 0 ? "west" : dz > 0 ? "south" : "north";
}

const cellWords = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;
const OVER_AND_SIDES: ReadonlyArray<readonly [number, number, number]> = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

/**
 * 23b (the owner's word of 2026-12-08): why the column a way sideways from the feet at `from` leads to is no climb up into the
 * stronghold to the feet's level `to`, or null where it is one. 23a's rules: no step of the way over a floating floor, no cell
 * of it dug next to a floating block. A block of the stronghold (no portal frame) over there at the level the climb goes
 * through (to - 1). Each cell the climb rises through, from the one over the head to the head's at the end (to + 1): neither a
 * falling block nor water nor lava; one to dig, one the pillar digs (pillar.ts capRefusal: not unbreakable, no falling block
 * on it), with no water or lava over it or beside it and no floating block next to it. Pure but for the lookup.
 */
export function sideClimbRefusal(lookup: FloodLookup, from: Vec3Like, way: SideWay, to: number): string | null {
  const f = new Vec3(Math.floor(from.x), Math.floor(from.y + 1e-3), Math.floor(from.z));
  const read = (p: Vec3): { name: string; boundingBox: string; hardness?: number | null } | null => lookup(p) ?? null;
  for (let k = 1; k <= way.steps; k++) {
    const floor = f.offset(way.dir[0] * k, -1, way.dir[1] * k);
    if (floatingAt(read, floor)) return `${read(floor)?.name} floating under ${cellWords(floor.offset(0, 1, 0))}`;
  }
  const near = way.dig.find((c) => nextToFloating(read, c));
  if (near) return `a floating block next to ${cellWords(near)}`;
  const brick = new Vec3(way.stand.x, to - 1, way.stand.z);
  const name = read(brick)?.name;
  if (!name || !STRONGHOLD_BLOCKS.has(name) || name === "end_portal_frame") return `no block of it at ${cellWords(brick)} (${name ?? "not loaded"})`;
  for (let y = way.stand.y + 2; y <= to + 1; y++) {
    const cell = new Vec3(way.stand.x, y, way.stand.z);
    const b = read(cell);
    if (!b) return `${cellWords(cell)} not loaded`;
    if (FALLING_BLOCK.test(b.name) || b.name === "lava" || holdsWater(b as unknown as Block)) return `${b.name} at ${cellWords(cell)}`;
    if (b.boundingBox === "empty") continue;
    const refusal = capRefusal(read, cell);
    if (refusal) return `${b.name} at ${cellWords(cell)}: ${refusal}`;
    if (waterBesideDig(lookup, cell) || OVER_AND_SIDES.some(([dx, dy, dz]) => read(cell.offset(dx, dy, dz))?.name === "lava")) return `water or lava over or beside ${cellWords(cell)}`;
    if (nextToFloating(read, cell)) return `a floating block next to ${cellWords(cell)}`;
  }
  return null;
}

/**
 * 23b: the columns beside the feet to climb up into the stronghold in, instead of one refused, best first (floodClimb.ts
 * sideWays's order, at the feet's level only: 2 cells along one side at the feet and the head, 1 where 2 do not go or where
 * the second's column is no climb; none in a column of `avoid`), and the ways refused with why. Pure but for the lookup.
 */
export function sideClimbWays(lookup: FloodLookup, feet: Vec3Like, to: number, avoid: ReadonlyArray<{ x: number; z: number }>): { ways: SideClimb[]; refused: string[] } {
  const f = new Vec3(Math.floor(feet.x), Math.floor(feet.y + 1e-3), Math.floor(feet.z));
  const ways: SideClimb[] = [];
  const refused: string[] = [];
  for (const way of sideWays(lookup, feet, avoid, 0)) {
    // 1 along where 2 went but the second's column is no climb: its cells passed sideWays's checks as the first of 2.
    const [dx, dz] = way.dir;
    const one: SideWay = { ...way, steps: 1, dig: way.dig.filter((c) => c.x === f.x + dx && c.z === f.z + dz), stand: f.offset(dx, 0, dz) };
    const tries = way.steps === 2 && !avoid.some((a) => a.x === one.stand.x && a.z === one.stand.z) ? [way, one] : [way];
    for (const w of tries) {
      const why = sideClimbRefusal(lookup, feet, w, to);
      if (why) {
        refused.push(`${w.steps} ${sideWord(w.dir)}: ${why}`);
        continue;
      }
      ways.push({ way: w, brick: new Vec3(w.stand.x, to - 1, w.stand.z) });
      break;
    }
  }
  return { ways, refused };
}
/**
 * 15j, the owner (2026-12-01): short stretches out of it (no floor of it under the feet or no ceiling of it over
 * the head: a stair, a small cave's gap) are no matter; this long out of it, back in.
 */
export const OFF_FLOOR_MS = 20_000;
/** 15j: how often the search reads whether the bot is on the stronghold's floor (during its walks too). */
const FLOOR_SAMPLE_MS = 500;
/** 15j: a stand in it the eyes have seen within this of the bot or of where it came upon it is a way back in. */
const ENTRY_NEAR = 10;
const ENTRY_NEAR_Y = 6;
/** 15j: walks to one stand in it that failed before it is left; walks to its block seen first before a tunnel goes there. */
const ENTRY_FAILS = 2;
const ANCHOR_FAILS = 2;
/** 15j: within this of its block seen first, the bot digs in there (else it goes back to it first). */
const ANCHOR_NEAR = 6;
/** 15j: what a stand whose ceiling the eyes have not seen yet weighs more than one under its ceiling seen, in blocks. */
const UNSEEN_CEILING = 3;
/** 16e: walks under a hole into it, or climbs up through it, that fail before the hole is left (the way in digs on as 15j's). */
const HOLE_FAILS = 2;

/** 14x3: swims stuck within STUCK_NEAR of one place that make it no way. */
const STUCK_TIMES = 2;
const STUCK_NEAR = 1.5;
/** The coordinator's review of 14x3: a stuck place this near the feet blocks no way (the ways start there). */
const STUCK_FEET = 3;
/** 14x2: a stand's picks with the map grown by fewer than SWING_NEW cells, before its group is left. */
const SWING_PICKS = 3;
const SWING_NEW = 12;
/** 14x2: a stand's pathfinder ways that fail before it is left; all of them in one search before the explorer stops as before. */
const REACH_FAILS = 2;
const REACH_FAILED = 16;
/** 14x2: cells newly seen that clear the reach ways' fails; walks to the frames that failed before its walls are dear. */
const REACH_SEEN_NEW = 50;
/** 14x2: with no frontier left, the tunnel's steps toward the pie chart's lead, and the times the left cells are looked at again, in a search. */
const LEAD_TUNNELS = 40;
const DEAD_CLEARS = 3;
const FRAMES_WALL_AFTER = 3;
/** 14x2: not in it yet, a stand this near the block of it seen first. */
const INTO_SEEN = 8;
/**
 * 14x2: what one of its blocks costs the pathfinder's way to frontier no seen way reaches (the walks' NO_DIG shuts them;
 * the pathfinder breaks nothing that costs 100 or more): dearer than rock (INSIDE_DIG_COST), so a way through rock first.
 * The drill's first fix arm: under the crossing's floor, its east wall's brick over the head the only way up, every
 * pathfinder way "no path ... (the pathfinder found no move from here)".
 */
const REACH_WALL_COST = 60;

/** A new search from scratch (another stronghold, a test's next run). */
/** 14w, for the drills: the stronghold's point as if the lines had crossed there (the legs toward its start's column next). */
export function noteStrongholdCorner(bot: Bot, corner: XZ): void {
  memoryOf(bot).corner = { x: corner.x, z: corner.z, how: "the lines" };
}

export function forgetStronghold(bot: Bot): void {
  memories.delete(bot);
  forgetStrongholdOn(bot);
}

/** 20g2: the stronghold known (its point, or its blocks seen): the End run's stretch from the stronghold on (bowLock.ts). */
function markKnown(bot: Bot, m: StrongholdMemory): void {
  if (m.corner || m.firstBlock) noteStrongholdOn(bot);
}

/**
 * 14x: a drill's search memory as a run left it: the point located (and how), so many throws made before. 15j: with
 * `scanDownFrom`, the column's scan going down from there (z15i-s11's: from y 38, probed to row 2, the stair at y 0).
 */
export function presetStrongholdPoint(bot: Bot, corner: XZ, how: CornerHow, throws = 0, scanDownFrom?: number): void {
  memories.delete(bot);
  const m = memoryOf(bot);
  m.corner = { x: corner.x, z: corner.z, how };
  m.throwCount = throws;
  if (scanDownFrom !== undefined) {
    m.scan = { base: startColumn(corner), phase: "down", from: scanDownFrom, upShift: 0, upFails: 0 };
    m.confirmTried = true;
    for (let y = STRONGHOLD_TOP; y >= Math.floor(bot.entity.position.y) + 1; y--) if (probeRow(y)) m.probed.add(y);
  }
}

/** The search's map of the stronghold so far (for a test's look at what it saw), if it went in. */
export function strongholdMapOf(bot: Bot): CaveMap | undefined {
  return memories.get(bot)?.map;
}

/** The search's timing so far, for a measurement: since its first call, to the first stronghold block and to the portal room (ms). */
export function strongholdTimes(bot: Bot): { startedAt: number; firstBlockMs?: number; insideMs?: number; portalRoomMs?: number; throws: number; eyesLost: number; lines: number; located: boolean } | null {
  const m = memories.get(bot);
  if (!m) return null;
  // 14i: the lines got (a throw a reflex cut keeps its line when the flight was seen) and the corner known, for the drill.
  return { startedAt: m.startedAt, ...(m.firstBlock ? { firstBlockMs: m.firstBlock.afterMs } : {}), ...(m.inAt !== undefined ? { insideMs: m.inAt } : {}), ...(m.portalRoom ? { portalRoomMs: m.portalRoom.afterMs } : {}), throws: m.throwCount, eyesLost: m.eyesLost, lines: m.throws.filter((t) => t.line).length, located: m.corner !== undefined };
}

const MAX_THROWS = 8;
const LEG_FAILS = 4;
const STAIR_STOPS = 4;
const DIG_INS = 8;
const WALK_FAILS = 8;
/** The stair goes no lower: the overworld's floor (bedrock from -64, a stronghold no lower than -62). */
const LOWEST_FEET = -58;
const LOOK_RAYS = 16000;
const LOOK_REACH = 48;
/** A stronghold block within this of the eyes stops the stair. */
const BRICK_NEAR = 5;
const FRAMES_REACH = 48;
/** How far the frames' room is worth a walk from a stand: beside them. */
const BESIDE_FRAMES = 3.5;

const round1 = (n: number): number => Math.round(n * 10) / 10;
const fmt = (p: Vec3Like | XZ): string => ("y" in p ? `(${Math.round(p.x)}, ${Math.round((p as Vec3Like).y)}, ${Math.round(p.z)})` : `(${Math.round(p.x)}, ${Math.round(p.z)})`);
const flat = (a: XZ, b: XZ): number => Math.hypot(a.x - b.x, a.z - b.z);

function eyesOf(bot: Bot): number {
  return countInventory(bot.inventory.slots).ender_eye ?? 0;
}

function here(bot: Bot): Vec3Like {
  const p = bot.entity.position;
  return { x: round1(p.x), y: round1(p.y), z: round1(p.z) };
}

/**
 * The stronghold block nearest the eyes within BRICK_NEAR that they see (any within it in the open profile), or null.
 */
export function strongholdBlockNear(bot: Bot, reach = BRICK_NEAR): { name: string; at: Vec3Like } | null {
  const eye = eyePosition(bot);
  const e = eye.floored();
  const sighted = inSightOnly(perceptionOf(bot));
  let best: { name: string; at: Vec3Like; d: number } | null = null;
  for (let dx = -reach; dx <= reach; dx++) {
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dz = -reach; dz <= reach; dz++) {
        const cell = e.offset(dx, dy, dz);
        const d = cell.offset(0.5, 0.5, 0.5).distanceTo(eye);
        if (d > reach + 0.5 || (best && d >= best.d)) continue;
        const name = bot.blockAt(cell)?.name;
        if (!name || !STRONGHOLD_BLOCKS.has(name)) continue;
        if (sighted && !blockInSight(bot, cell, eye, reach + 1)) continue;
        best = { name, at: { x: cell.x, y: cell.y, z: cell.z }, d };
      }
    }
  }
  return best ? { name: best.name, at: best.at } : null;
}

/** The end portal frames the profile shows (in sight in the vanilla profile, through rock in the open one). */
function framesSeen(bot: Bot, reach = FRAMES_REACH): Vec3Like[] {
  return perceivedFindBlocks(bot, "end_portal_frame", { maxDistance: reach, count: 12 }).map((b) => b.position);
}

/** The pie chart's fullest sector, as a unit vector across: the spawners and chests drawn within 64 (the portal room has one). */
function pieLead(bot: Bot): { x: number; z: number; sector: string; count: number } | null {
  if (!inSightOnly(perceptionOf(bot))) return null;
  const pie = pieChart(bot);
  let best: string | null = null;
  let most = 0;
  for (const [sector, n] of Object.entries(pie.sectors)) {
    if (n > most) {
      most = n;
      best = sector;
    }
  }
  if (!best) return null;
  // 12e: the way of all its sectors together (each by its count), not the fullest alone: in the drill's stronghold at
  // (5648, 768) the fullest flipped between west and south-west from step to step, and a wall west and one south weighed
  // alike under "south-west".
  let sx = 0;
  let sz = 0;
  for (const [sector, n] of Object.entries(pie.sectors)) {
    const u = compassVector(sector);
    if (!u) continue;
    sx += u.x * n;
    sz += u.z * n;
  }
  const len = Math.hypot(sx, sz);
  const v = len > 0 ? { x: sx / len, z: sz / len } : compassVector(best);
  return v ? { ...v, sector: best, count: most } : null;
}

/**
 * How much the pie chart's lead weighs against a frontier's size and the way: a little (its count is of chests and
 * spawners alike: in the seed's stronghold its fullest sector was 3 chests north-east, the portal room's spawner 1
 * south-west).
 */
const LEAD_WEIGHT = 15;
/** A stand on the stronghold's own floor (its corridors, rooms, stairs) over one on a cave's: what walking through it is. */
const OWN_FLOOR = 25;
const CAVE_FLOOR = -15;

/**
 * The search for the nearest stronghold's portal room from wherever the bot is in the overworld (12e). See the top of
 * the file; the result says the stage it got to and what to do next.
 */
export async function findStronghold(ctx: ActionContext, options: FindStrongholdOptions = {}): Promise<FindStrongholdResult> {
  const { bot } = ctx;
  if (normalizeDimension(bot.game?.dimension) !== "overworld") {
    throw new ActionError("invalid_argument", `strongholds are in the overworld; the bot is in ${normalizeDimension(bot.game?.dimension)}`);
  }
  const m = memoryOf(bot);
  const maxMs = Math.min(590, Math.max(20, options.maxSeconds ?? 540)) * 1000;
  const started = Date.now();
  const deadline = started + maxMs;
  const step = (line: string): void => {
    m.steps.push(line);
    if (m.steps.length > 40) m.steps.splice(0, m.steps.length - 40);
    bot.emit("stronghold_search" as never, line as never);
  };
  if (!m.corner && m.throws.length === 0 && eyesOf(bot) === 0) {
    throw new ActionError("missing_item", "no ender_eye carried: a stronghold is found by throwing eyes of ender (blaze powder and an ender pearl make one)", { item: "ender_eye" });
  }
  let stop: string | undefined;
  let stage: StrongholdStage = "throwing";
  // 15j: whether the bot stands on the stronghold's floor, read through the whole call (its walks too).
  const sampler = strongholdReachKnobs.enterFirst ? setInterval(() => sampleFloor(bot, m), FLOOR_SAMPLE_MS) : null;
  let passAt = Date.now();
  try {
    for (let round = 0; round < 2000 && !stop; round++) {
      // 23b (z23d: 2000 passes in 32.6 s, each awaiting only promises already settled; the keepalive never ran, the bot was
      // kicked): the rest of a tick waited for real time before each pass after the first.
      if (round > 0 && strongholdLoopKnobs.tickAPass) await sleep(ctx, passWait(passAt, Date.now()));
      passAt = Date.now();
      markKnown(bot, m);
      throwIfAborted(ctx);
      if (Date.now() > deadline - 1500) {
        stop = "time";
        break;
      }
      if (m.portalRoom) {
        stage = "portal room";
        break;
      }
      // Its blocks in sight from where the bot is (z11f-s5r2 stood beside them): in from here, nothing thrown.
      if (!m.firstBlock) {
        const near = strongholdBlockNear(bot);
        if (near) {
          m.firstBlock = { ...near, afterMs: Date.now() - m.startedAt };
          step(`${near.name} in sight at ${fmt(near.at)}: the stronghold, ${Math.round((Date.now() - m.startedAt) / 1000)} s into the search`);
        }
      }
      // The stronghold seen (or the bot inside it) on any walk: in from there, the eyes' crossing no more.
      const seen = m.firstBlock ? null : sightingToGo(bot, m);
      if (seen) {
        stage = "located";
        stop = await toSighting(ctx, m, seen, deadline, step);
        continue;
      }
      // In it (its blocks seen): the corridors, whatever the eyes said or not.
      if (!m.firstBlock && !m.corner) {
        const r = await locate(ctx, m, deadline, step);
        stage = r.stage;
        stop = r.stop;
        continue;
      }
      if (!m.firstBlock) {
        stage = "descending";
        stop = await descend(ctx, m, deadline, step);
        // 20g: held up top for the End's wood and food: not down yet.
        if (stop?.startsWith(DESCENT_HOLD)) stage = "located";
        continue;
      }
      stage = "inside";
      stop = await explore(ctx, m, deadline, step);
    }
  } catch (error) {
    if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
    stop = error instanceof Error ? error.message.slice(0, 300) : String(error);
  } finally {
    if (sampler) clearInterval(sampler);
  }
  if (m.portalRoom) stage = "portal room";
  else if (m.corner && !m.firstBlock && stage !== "descending") stage = "located";
  return resultOf(bot, m, stage, stop, started);
}

function resultOf(bot: Bot, m: StrongholdMemory, stage: StrongholdStage, stop: string | undefined, started: number): FindStrongholdResult {
  markKnown(bot, m);
  const position = here(bot);
  const fit = fitLines(m.throws.flatMap((t) => (t.line ? [t.line] : [])));
  const frames = m.portalRoom ? framesSeen(bot) : [];
  const empty = frames.filter((f) => bot.blockAt(new Vec3(f.x, f.y, f.z))?.getProperties?.().eye === false).length;
  const found = m.portalRoom !== undefined;
  const corner = m.corner ? { x: m.corner.x, z: m.corner.z } : undefined;
  const target = corner ? startColumn(corner) : fit ? { x: fit.x, z: fit.z } : undefined;
  const next = found
    ? `the portal room: put an eye into each end_portal_frame whose eye is false (mc.useOn("ender_eye", frame)); with the 12th the portal opens: mc.enterPortal()`
    : stop === "time" || stop === undefined
      ? "call mc.findStronghold() again: it goes on where it stopped (its throws, lines and the way in are kept)"
      : `it stopped: ${stop}; deal with that, then call mc.findStronghold() again (it goes on where it was)`;
  return {
    stage,
    found,
    ...(corner ? { corner, how: m.corner!.how, start: startColumn(corner) } : {}),
    ...(!corner && fit ? { crossing: { x: Math.round(fit.x), z: Math.round(fit.z), within: Math.round(2.5 * fit.sdMajor) } } : {}),
    ...(target ? { distance: Math.round(flat(position, target)) } : {}),
    position,
    throws: m.throwCount,
    eyesLost: m.eyesLost,
    eyes: eyesOf(bot),
    ...(m.firstBlock ? { firstBlock: { name: m.firstBlock.name, at: m.firstBlock.at } } : {}),
    ...(found ? { frames, emptyFrames: empty } : {}),
    ...(stop && stop !== "time" ? { stoppedBecause: stop } : stop === "time" && !found ? { stoppedBecause: "time" } : {}),
    seconds: Math.round((Date.now() - started) / 100) / 10,
    steps: m.steps.slice(-8),
    next
  };
}

// ---- 1, 2: the throws and the walk ------------------------------------------------------------------------------

async function throwEye(ctx: ActionContext, m: StrongholdMemory, why: string, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const eyes = eyesOf(bot);
  // 14x: once the point is held, the eyes are locked (a guessed point's one eye at its column excepted, see confirmAtColumn).
  const locked = strongholdColumnKnobs.eyeLock ? eyeLockRefusal(m.corner, m.nearEyes, m.confirmTried, bot.entity.position) : null;
  if (locked) {
    step(`no throw (${why}): ${locked.slice(0, 160)}`);
    return undefined;
  }
  m.throwCount++;
  let outcome: Throw;
  // The flight kept as soon as it is seen: a reflex that cuts the walk to the dropped eye (z11f-s5r's and the fresh
  // drill's zombies) loses no line, and the next call throws no other eye for it.
  let kept: Throw | null = null;
  const onFlight = (f: Parameters<typeof readEye>[0]): void => {
    const reading = readEye(f);
    kept = { line: reading.line, near: reading.near, broke: false, at: here(bot) };
    m.throws.push(kept);
  };
  try {
    const throwIt = (): ReturnType<typeof useItemTraced> => useItemTraced(ctx, "ender_eye", { onFlight });
    // rise1 (seaRise.ts): up at the sea's top with no land near, the throw is made afloat, the jump held.
    const { result, flight } = afloatWanted(bot) ? await afloatMeanwhile(ctx, throwIt) : await throwIt();
    const lost = result.lost.ender_eye ?? 0;
    m.eyesLost += lost;
    const reading = flight ? readEye(flight) : null;
    outcome = { line: reading?.line ?? null, near: reading?.near ?? null, broke: result.eye?.outcome === "broke", at: (kept as Throw | null)?.at ?? here(bot) };
    const heading = result.eye ? `heading ${result.eye.heading}` : "no flight seen";
    step(`throw ${m.throwCount} (${why}) at ${fmt(outcome.at)}: ${reading?.near ? `the eye went to the stronghold's own point ${fmt(reading.near)}${reading.dove ? " (a dive)" : ""}` : heading}, ${result.eye?.outcome ?? "?"}${lost ? `, ${lost} eye lost` : ""}; ${eyes - lost} eyes left`);
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    step(`throw ${m.throwCount} (${why}): ${error.message}`);
    if (error.code === "missing_item") return "no ender_eye carried";
    return undefined;
  }
  // The flight noted already: its outcome put in its place.
  const i = kept ? m.throws.indexOf(kept) : -1;
  if (i >= 0) m.throws[i] = outcome;
  else m.throws.push(outcome);
  return undefined;
}

/** rise1: `work` with the bot held at the water's top meanwhile (underwater.ts waitAfloat). */
async function afloatMeanwhile<T>(ctx: ActionContext, work: () => Promise<T>): Promise<T> {
  let value: { of: T } | undefined;
  await waitAfloat(ctx, 0, async () => {
    value = { of: await work() };
  });
  return value!.of;
}

/** What a walk of the search says when it stopped for a stronghold newly seen. */
const SEEN = "a stronghold seen";

/**
 * A walk of the search that stops for a stronghold newly seen on it (strongholdSight.ts's "stronghold_seen", or the
 * bot inside one): the search goes from that sighting then, not on to where the eyes sent it (z11f-s5r's goTo dug
 * through the stronghold and on). SEEN when it stopped for one; the walk's own errors as they come.
 */
async function walkWatching(ctx: ActionContext, run: (c: ActionContext) => Promise<unknown>): Promise<typeof SEEN | null> {
  const { bot } = ctx;
  const stop = new AbortController();
  const follow = (): void => stop.abort(ctx.signal.reason);
  if (ctx.signal.aborted) follow();
  ctx.signal.addEventListener("abort", follow, { once: true });
  let seen = false;
  const onSeen = (data: { fresh?: boolean; how?: string } | undefined): void => {
    if (!data?.fresh && data?.how !== "inside") return;
    seen = true;
    stop.abort(SEEN);
  };
  bot.on("stronghold_seen" as never, onSeen as never);
  try {
    await run({ ...ctx, signal: stop.signal });
    return seen ? SEEN : null;
  } catch (error) {
    if (seen && !ctx.signal.aborted) return SEEN;
    throw error;
  } finally {
    bot.removeListener("stronghold_seen" as never, onSeen as never);
    ctx.signal.removeEventListener("abort", follow);
  }
}

/**
 * A walk toward a column; null when it got there (or near), SEEN when it stopped for a stronghold seen, else why not.
 * 13y (z13d-s4, wayFood.ts): a leg (`step` given) takes the End's food on the way: the prey in sight first, and the walk
 * stopped for prey coming into sight, then on toward the same end.
 * 14i (the owner's word of 2026-11-29, wayFood.ts gatherOnTheWay): with no food at all a leg gathers the End's 24 first,
 * as mc.gatherFood gathers; then null, and the search looks again from where the gathering left the bot.
 * 20f (legLogs.ts legLogsOnTheWay): a leg takes the wood it lacks off a tree in sight as it takes the prey: before the walk,
 * and the walk stopped for a tree coming into sight, then on toward the same end.
 * endbow2 (spiders.ts spidersOnTheWay, legGravel.ts legGravelOnTheWay; the owner's word of 2026-12-14): once the stronghold's
 * place is reckoned (markKnown), a leg takes a spider in sight for the bow's string (no bow, fewer than 3 string) and gravel in
 * sight up to 8 flint and gravel together the same way: before the walk, and the walk stopped for one coming into sight.
 */
async function walkTo(ctx: ActionContext, to: XZ, range: number, deadline: number, step?: (line: string) => void): Promise<string | null> {
  const { bot } = ctx;
  // 14w (dayUp.ts, z14d-s4: 33 minutes of legs below ground by day): a leg from below ground climbs to the surface first by
  // day (or at night once the gear is whole again after the way below); at night below after the way below it stops.
  if (step !== undefined) await upFirst(ctx, deadline, step);
  if (step !== undefined && (await gatherOnTheWay(ctx, deadline, step))) return null;
  const logs = step !== undefined ? legLogsOnTheWay() : null;
  const spiders = step !== undefined ? spidersOnTheWay() : null;
  const gravel = step !== undefined ? legGravelOnTheWay() : null;
  for (let hunts = 0, stops = 0, takes = 0, spiderHunts = 0, gravelTakes = 0; ; ) {
    const hunting = step !== undefined && wayFoodOn(bot) && hunts < WAY_HUNTS && stops < WAY_HUNTS && deadline - Date.now() > WAY_HUNT_MS;
    if (hunting && (await takePreyOnTheWay(ctx, step))) {
      hunts++;
      continue;
    }
    const logging = logs !== null && step !== undefined && takes < LEG_LOG_TAKES && deadline - Date.now() > LEG_LOGS_MS;
    if (logging && (await logs.take(ctx, step))) {
      takes++;
      continue;
    }
    const spidering = spiderKnobs.on && spiders !== null && step !== undefined && spiderHunts < LEG_SPIDER_HUNTS && deadline - Date.now() > SPIDER_HUNT_MS;
    if (spidering && (await spiders.take(ctx, step))) {
      spiderHunts++;
      continue;
    }
    const gravelling = legGravelKnobs.on && gravel !== null && step !== undefined && gravelTakes < LEG_GRAVEL_TAKES && deadline - Date.now() > LEG_GRAVEL_MS;
    if (gravelling && (await gravel.take(ctx, step))) {
      gravelTakes++;
      continue;
    }
    const timeoutMs = Math.max(10_000, Math.min(deadline - Date.now() - 1000, 20_000 + flat(bot.entity.position, to) * 1200, 240_000));
    let lastLook = 0;
    const preyStop = (b: Bot): string | null => {
      if (Date.now() - lastLook < 500) return null;
      lastLook = Date.now();
      const p = wayPreyNow(b);
      return p ? `prey: a ${p.name} in sight ${Math.round(p.distance)} blocks away` : null;
    };
    let forPrey: string | undefined;
    let ended: GoToResult | undefined;
    try {
      const seen = await walkWatching(ctx, async (c) => {
        const walk = async (w: ActionContext): Promise<unknown> => (ended = await goTo(w, { x: Math.round(to.x * 10) / 10, z: Math.round(to.z * 10) / 10 }, { range, timeoutMs }));
        if (!hunting && !logging && !spidering && !gravelling) return walk(c);
        const r = await whileSafe(c, walk, (b) => (hunting ? preyStop(b) : null) ?? (logging ? logs.stop(b) : null) ?? (spidering ? spiders.stop(b) : null) ?? (gravelling ? gravel.stop(b) : null));
        forPrey = r.stopped;
        return r.value;
      });
      if (seen === null && forPrey) {
        if (forPrey.startsWith("prey")) stops++;
        continue;
      }
      // mon1 (monumentKnobs.endOut): the walk's end lay in an ocean monument's reach and the walk ended at its edge: not there.
      if (seen === null && ended?.monument && flat(bot.entity.position, to) > range + 2) return `monument: ${ended.monument}`;
      return seen;
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      return `${error.code}: ${error.message.slice(0, 160)}`;
    }
  }
}

/** A sighting farther than this from the eyes' corner or crossing is another structure's bricks (strongholds lie 1,000s apart). */
const SIGHT_FROM_EYES = 160;
const SIGHT_FAILS = 3;

/** The stronghold seen to go to: the nearest kept (strongholdSight.ts), one the eyes' corner or crossing does not gainsay. */
function sightingToGo(bot: Bot, m: StrongholdMemory): StrongholdSighting | null {
  if (m.sightFails >= SIGHT_FAILS) return null;
  const s = strongholdSeen(bot);
  if (!s) return null;
  const fit = fitLines(m.throws.flatMap((t) => (t.line ? [t.line] : [])));
  const ref = m.corner ? startColumn(m.corner) : fit && fit.sdMajor < 60 ? { x: fit.x, z: fit.z } : null;
  return ref && flat(s.at, ref) > SIGHT_FROM_EYES ? null : s;
}

/** To the stronghold seen: beside the block (the feet's cell for one the bot was inside), then in from there. */
async function toSighting(ctx: ActionContext, m: StrongholdMemory, s: StrongholdSighting, deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const off = (): number => Math.hypot(bot.entity.position.x - s.at.x - 0.5, bot.entity.position.y - s.at.y, bot.entity.position.z - s.at.z - 0.5);
  const range = s.how === "inside" ? 1 : 2;
  if (off() > range + 1.5) {
    step(`to the stronghold seen: ${s.how === "inside" ? "where the bot was inside it" : s.block} at ${fmt(s.at)}, ${Math.round(off())} off`);
    const timeoutMs = Math.max(10_000, Math.min(deadline - Date.now() - 1000, 20_000 + off() * 1200, 240_000));
    try {
      await goTo(ctx, { x: s.at.x, y: s.at.y, z: s.at.z }, { range, timeoutMs, boat: false });
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      m.sightFails++;
      step(`the walk to the stronghold seen at ${fmt(s.at)}: ${error.code}: ${error.message.slice(0, 120)}${m.sightFails >= SIGHT_FAILS ? "; left to the eyes" : ""}`);
      return undefined;
    }
    if (off() > range + 1.5) return undefined;
  }
  m.firstBlock = { name: s.block, at: s.at, afterMs: Math.max(0, s.firstSeen - m.startedAt) };
  step(`at the stronghold seen (${s.how === "inside" ? "Eye Spy" : s.block} at ${fmt(s.at)}), ${Math.round((Date.now() - m.startedAt) / 1000)} s into the search`);
  return undefined;
}

async function locate(ctx: ActionContext, m: StrongholdMemory, deadline: number, step: (line: string) => void): Promise<{ stage: StrongholdStage; stop?: string }> {
  const { bot } = ctx;
  const eyes = eyesOf(bot);
  const near = m.throws.find((t) => t.near)?.near;
  if (near) {
    m.corner = { ...near, how: "the eye went to it" };
    step(`the stronghold's point ${fmt(near)}: its start's staircase at ${fmt(startColumn(near))}`);
    return { stage: "located" };
  }
  const lines = m.throws.flatMap((t) => (t.line ? [t.line] : []));
  let fit = fitLines(lines);
  if (fit && behindAThrow(fit)) {
    // The lines do not meet ahead of the throws: a nearer stronghold now, or a bad line. On from the newest.
    step(`the lines meet behind a throw (${fmt(fit)}): the search goes on from the newest throw`);
    m.throws = m.throws.slice(-1);
    m.atCrossing = 0;
    return { stage: "throwing" };
  }
  const sure = fit ? snapCorner(fit) : null;
  if (sure) {
    m.corner = { ...sure, how: "the lines" };
    step(`the lines cross at ${fmt(fit!)} (within ${round1(2.5 * fit!.sdMajor)}): the stronghold's point ${fmt(sure)}, its start's staircase at ${fmt(startColumn(sure))}`);
    return { stage: "located" };
  }
  if (m.throwCount >= MAX_THROWS) {
    if (fit) {
      m.corner = { ...nearestCorner(fit), how: "a guess, no eye to spare" };
      return { stage: "located" };
    }
    return { stage: "throwing", stop: `${m.throwCount} throws and no crossing` };
  }
  const pos = bot.entity.position;
  if (lines.length === 0) {
    if (!throwAllowed(eyes, true)) return { stage: "throwing", stop: "no ender_eye carried" };
    // rise1 (dayUp.ts): no throw from below ground, up to the surface first (the eye rises into the rock there and its drop is lost).
    if (await upFirst(ctx, deadline, step, "throw")) return { stage: "throwing" };
    const stop = await throwEye(ctx, m, "the first", step);
    return { stage: "throwing", ...(stop ? { stop } : {}) };
  }
  if (lines.length === 1 || !fit || fit.sdMajor > PARALLEL_SD) {
    // The second throw (or one further to the side: the lines nearly parallel), ahead and to the side.
    const first = lines[0];
    const last = m.throws[m.throws.length - 1];
    const base = lines[lines.length - 1];
    const farFromLast = flat(pos, last.at) >= BASELINE_MIN;
    if (farFromLast && across(base, pos) >= BASELINE_MIN && across(first, pos) >= BASELINE_MIN) {
      if (!throwAllowed(eyes, true)) return { stage: "throwing", stop: "no ender_eye carried" };
      if (await upFirst(ctx, deadline, step, "throw")) return { stage: "throwing" };
      const stop = await throwEye(ctx, m, lines.length === 1 ? "the second, to the side" : "further to the side: the lines nearly parallel", step);
      return { stage: "throwing", ...(stop ? { stop } : {}) };
    }
    const to = secondSpot(base, m.side);
    step(`to ${fmt(to)} for the ${lines.length === 1 ? "second" : "next"} throw, ahead and to the ${m.side === 1 ? "right" : "left"} of the line`);
    const failed = await walkTo(ctx, to, 4, deadline, step);
    if (failed === SEEN) return { stage: "throwing" };
    if (failed) {
      const moved = across(base, bot.entity.position);
      step(`the walk there: ${failed} (${Math.round(moved)} across the line)`);
      if (moved < BASELINE_MIN) {
        m.sideTried++;
        if (m.sideTried >= 4) return { stage: "throwing", stop: `no way to either side of the line for the second throw: ${failed}` };
        m.side = m.side === 1 ? -1 : 1;
      }
    }
    return { stage: "throwing" };
  }
  // A crossing, not sure enough for its corner: walk there without throwing, then one throw off its unsure axis.
  fit = fit as Fit;
  const crossing = { x: fit.x, z: fit.z };
  // mon1 (monumentKnobs.endOut): a crossing in an ocean monument's reach is walked to at its edge, and thrown at from there.
  const toward = monumentKnobs.endOut ? outToEdge(zoneNear(bot, { x: crossing.x, y: pos.y, z: crossing.z }), crossing, pos) : crossing;
  const d = flat(pos, toward);
  if (d > NEAR_WALK) {
    let to = legToward(pos, toward, LEG);
    if (m.legFails > 0) {
      // Round what stopped the last leg: half a leg 35 degrees off, either side in turn.
      const a = Math.atan2(to.z - pos.z, to.x - pos.x) + (m.legFails % 2 === 1 ? 0.6 : -0.6);
      to = { x: pos.x + Math.cos(a) * (LEG / 2), z: pos.z + Math.sin(a) * (LEG / 2) };
    }
    const failed = await walkTo(ctx, to, 6, deadline, step);
    if (failed === SEEN) return { stage: "walking" };
    if (failed) {
      m.legFails++;
      step(`a leg toward the crossing ${fmt(crossing)} (${Math.round(d)} off): ${failed}`);
      if (m.legFails >= LEG_FAILS) return { stage: "walking", stop: `the way toward the crossing ${fmt(crossing)} failed ${m.legFails} times: ${failed}` };
    } else m.legFails = 0;
    return { stage: "walking" };
  }
  const needed = m.atCrossing === 0;
  if (!throwAllowed(eyes, needed)) {
    m.corner = { ...nearestCorner(crossing), how: "a guess, no eye to spare" };
    step(`no eye to spare for another throw (${eyes} carried, 12 kept for the frames): the nearest chunk corner ${fmt(m.corner)}`);
    return { stage: "located" };
  }
  if (await upFirst(ctx, deadline, step, "throw")) return { stage: "walking" };
  const spot = crossingSpot(fit, pos);
  const failed = await walkTo(ctx, spot, 1.5, deadline);
  if (failed === SEEN) return { stage: "walking" };
  if (failed) step(`to the throw's spot ${fmt(spot)}: ${failed}; thrown from here`);
  m.atCrossing++;
  const stop = await throwEye(ctx, m, `at the crossing, within ${round1(2.5 * fit.sdMajor)}`, step);
  return { stage: "walking", ...(stop ? { stop } : {}) };
}

// ---- 3: the staircase down at the start ---------------------------------------------------------------------------

async function descend(ctx: ActionContext, m: StrongholdMemory, deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const corner = m.corner!;
  // The start's middle column, or (blocked there) one of its other 2 by 2 spots: the spiral stays inside its 5 by 5.
  // 14x: going up, the 2 by 2 spot the climb is at.
  const mid = startColumn(corner);
  const scanning = strongholdColumnKnobs.both && m.scan !== undefined && m.scan.base.x === mid.x && m.scan.base.z === mid.z;
  const shift = COLUMN_SHIFTS[(scanning && m.scan!.phase === "up" ? m.scan!.upShift : m.columnShift) % COLUMN_SHIFTS.length];
  const column = { x: mid.x + shift.x, z: mid.z + shift.z };
  // mon1 (monumentKnobs.descentOut): the column in an ocean monument's reach: the way down outside it (downOutside), the kit
  // checked at its point; below the ground already, the walk to the column at its own level (no stand looked for over it).
  const outside = outsideWay(bot, column);
  // 20g (descentKit.ts): near the start's column (in the open profile, whose frames are seen from afar, on every leg), before
  // the way down begins, the End's wood and food; short, restocked up top first, still short a stop with the words. Once the
  // bot stood over the column with them (or the scan had begun), never again.
  if (!m.kitDown) {
    const at = bot.entity.position;
    const kitAt = outside !== null && outside !== "below" ? outside.at : { x: column.x + 0.5, z: column.z + 0.5 };
    const off = Math.hypot(at.x - kitAt.x, at.z - kitAt.z);
    if (scanning) m.kitDown = true;
    else if (off <= NEAR_WALK || !inSightOnly(perceptionOf(bot))) {
      const kit = await descentRestock(ctx, deadline, step);
      if (kit.what === "hold") return kit.words;
      if (kit.what === "time") return "time";
      if (kit.what === "again") return undefined;
      if (off <= (outside !== null && outside !== "below" ? DIVE_NEAR : 1.6)) m.kitDown = true;
    }
  }
  // The open profile sees the frames through the rock, as its findBlocks does: straight to them.
  if (!inSightOnly(perceptionOf(bot))) {
    const frames = framesSeen(bot, 128);
    if (frames.length > 0) {
      m.firstBlock = { name: "end_portal_frame", at: frames[0], afterMs: Date.now() - m.startedAt };
      return undefined;
    }
  }
  const seen = strongholdBlockNear(bot);
  if (seen) {
    m.firstBlock = { ...seen, afterMs: Date.now() - m.startedAt };
    step(`${seen.name} in sight at ${fmt(seen.at)}: the stronghold, ${Math.round((Date.now() - m.startedAt) / 1000)} s into the search`);
    return undefined;
  }
  if (outside !== null && outside !== "below") return downOutside(ctx, m, column, outside, deadline, step);
  const pos = bot.entity.position;
  // Over the start: within 1.5 of its middle column, so the 2 by 2 spiral stays in its 5 by 5.
  if (Math.hypot(pos.x - (column.x + 0.5), pos.z - (column.z + 0.5)) > 1.6) {
    // From afar in legs, as the walk to the crossing: one goTo of 400 blocks through mountains stuck 9 times at the same
    // cell (the drill's surface arm at (-2800, -13840), "no progress for 12 s at (-3178.3, 105, -13711)"); a leg that
    // fails is followed by half a leg 35 degrees off, either side in turn.
    const away = Math.hypot(pos.x - (column.x + 0.5), pos.z - (column.z + 0.5));
    if (away > NEAR_WALK) return legTo(ctx, m, { x: column.x + 0.5, z: column.z + 0.5 }, `the start's column ${fmt(column)}`, deadline, step);
    // old5b (pondStart.ts): the column under water, the bot over its bed: down from the dry ground nearest the column and under
    // the water to it (12e's surface start at (3684, 11380), in a lake's shallows: the stair at the column stopped in the water
    // again and again). Twice failed, the stair at the column as before.
    if (pondStartKnobs.on && !scanning && outside === null && (m.pondFails ?? 0) < POND_FAILS) {
      const pond = pondWay((p) => bot.blockAt(p), column, pos, LOWEST_FEET + 2);
      if (pond) return downFromDry(ctx, m, column, pond, deadline, step);
    }
    // 14x: come in under the highest start floor, to a dry stand in the column at the walk's height or over it (not down
    // into the water under it: z14d-s4's aquifer at y 16 to 25 under its tunnel); by x and z alone after STAND_TRIES. Only
    // into the column: once its scan has begun, back over it by x and z as before (the stair's own cells are dug).
    const standY = strongholdColumnKnobs.both && !scanning && outside !== "below" && pos.y < UP_FEET && m.walkFails < STAND_TRIES ? columnStand((cy) => standRead(bot, column.x, cy, column.z), Math.floor(pos.y)) : null;
    // 14x: the scan going down and the stair off the column (the drill's "above" arm: 2 west after the probes' row, then
    // back over it by x and z up its own stair to y 42, three times): back over it at the stair's own depth.
    const depthY = strongholdColumnKnobs.both && scanning && m.scan!.phase === "down" && m.walkFails < STAND_TRIES ? Math.floor(pos.y) : null;
    const atY = standY ?? depthY;
    const failed = atY !== null ? await walkToStand(ctx, { x: column.x + 0.5, y: atY, z: column.z + 0.5 }, deadline) : await walkTo(ctx, { x: column.x + 0.5, z: column.z + 0.5 }, 0.5, deadline);
    if (failed === SEEN) return undefined;
    if (failed) {
      m.walkFails++;
      step(`to the start's column ${fmt(column)}: ${failed}`);
      if (Math.hypot(bot.entity.position.x - (column.x + 0.5), bot.entity.position.z - (column.z + 0.5)) > 2.6 && m.walkFails >= WALK_FAILS) return `no way to the start's column ${fmt(column)}: ${failed}`;
      if (Math.hypot(bot.entity.position.x - (column.x + 0.5), bot.entity.position.z - (column.z + 0.5)) > 2.6) return undefined;
    } else {
      step(strongholdColumnKnobs.both ? `over the start at ${fmt(here(bot))}` : `over the start at ${fmt(here(bot))}: a staircase down`);
      return undefined;
    }
  }
  // sea1 (seaStart.ts, seaStartKnobs.on): over the column under open water with no dry ground within POND_STAND_MAX (old5b's
  // way there first): down at the column itself, through a hole dug from a door's air on the bed and roofed (tobycm12's run 92:
  // the stair here stopped at each of the start's four spots, "every direction is blocked here: ... water"); in that hole already,
  // dry under its roof (a call cut after it), the tunnel on down the column. Twice failed, the stair as before.
  if (seaStartKnobs.on && !scanning && outside === null && (m.seaFails ?? 0) < SEA_FAILS) {
    const sea = m.sea && m.sea.x === column.x && m.sea.z === column.z ? m.sea : null;
    if (sea && pos.y < sea.bed + 0.5 && pos.y > sea.y + 0.5 && !holdsWater(bot.blockAt(pos.offset(0, 1.62, 0).floored()))) return seaTunnel(ctx, m, column, sea, deadline, step);
    if (!pondWay((p) => bot.blockAt(p), column, pos, LOWEST_FEET + 2)) {
      // The knob's depth first (the owner's 2 with its roof over the bed), the other where it has no plan (a roof against no block).
      const holePlan = (depth: 2 | 3): SeaHole | null => seaHolePlan((p) => bot.blockAt(p), column, pos, depth, LOWEST_FEET + 2);
      const plan = holePlan(seaStartKnobs.depth) ?? holePlan(seaStartKnobs.depth === 2 ? 3 : 2);
      if (plan) return downAtSea(ctx, m, column, plan, deadline, step);
    }
  }
  const y = Math.floor(pos.y);
  if (strongholdColumnKnobs.both) {
    // 14x: the column from where the bot came into it: up first from under the highest start floor (z14d-s4 came in by a
    // tunnel at y 25, the start's floor at 37 over it), then down.
    if (!scanning && strongholdColumnKnobs.eyeLock && !pointConfirmed(corner, m.nearEyes) && !m.confirmTried) {
      const moved = await confirmAtColumn(ctx, m, step);
      if (moved) return moved === "stop" ? undefined : moved;
    }
    if (!scanning) {
      m.scan = { base: mid, phase: firstPhase(y), from: y, upShift: 0, upFails: 0 };
      step(`the column at ${fmt(mid)} from y ${y}: ${m.scan.phase === "up" ? `up first (a start's floor can be over the feet up to y ${START_FLOOR_TOP}), then down` : "down"}`);
    }
    if (m.scan!.phase === "up") return scanUp(ctx, m, step);
  }
  if (y <= LOWEST_FEET) {
    if (!strongholdColumnKnobs.both) return `the staircase reached y ${y} with no stronghold block in sight: the corner ${fmt(corner)} (${corner.how}) was wrong`;
    return columnDone(m);
  }
  // mon1 (monumentKnobs.fatigue): no stair or probe dug under the elders' Mining Fatigue III (a block takes minutes).
  const tired = fatigueRefusal(bot, `the staircase down at the start's column ${fmt(column)} from y ${y}`);
  if (tired) return tired;
  // 14x, the owner's probes: at a probe's row not dug yet, the four shafts from the stair's stand before its next step.
  if (strongholdColumnKnobs.probes && probeRow(y + 1) && !m.probed.has(y + 1)) {
    m.probed.add(y + 1);
    return probe(ctx, m, step);
  }
  const stop = await stairStep(ctx, m, step);
  // Blocked for good at this depth (water on every side, as an aquifer over the fresh drill's surface start): the
  // start's next 2 by 2 spot, from the top of its own stair, before the search gives up with the words why.
  if (stop && !/under attack/.test(stop) && m.columnShift < COLUMN_SHIFTS.length - 1) {
    m.columnShift++;
    m.stairStops = 0;
    m.stairLowest = undefined;
    step(`${stop}: the staircase again at the start's next spot`);
    return undefined;
  }
  return stop;
}

/**
 * A leg of the walk toward a far goal (the start's column; mon1's way down outside a monument): undefined to go on, else the
 * stop. From afar in legs, as the walk to the crossing: one goTo of 400 blocks through mountains stuck 9 times at the same
 * cell (the drill's surface arm at (-2800, -13840), "no progress for 12 s at (-3178.3, 105, -13711)"); a leg that fails is
 * followed by half a leg 35 degrees off, either side in turn.
 */
async function legTo(ctx: ActionContext, m: StrongholdMemory, goal: XZ, what: string, deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const pos = ctx.bot.entity.position;
  const away = flat(pos, goal);
  let to = legToward(pos, goal, LEG);
  if (m.legFails > 0) {
    const a = Math.atan2(to.z - pos.z, to.x - pos.x) + (m.legFails % 2 === 1 ? 0.6 : -0.6);
    to = { x: pos.x + Math.cos(a) * (LEG / 2), z: pos.z + Math.sin(a) * (LEG / 2) };
  }
  const failed = await walkTo(ctx, to, 6, deadline, step);
  if (failed === SEEN) return undefined;
  if (failed) {
    m.legFails++;
    step(`a leg toward ${what} (${Math.round(away)} off): ${failed}`);
    if (m.legFails >= 2 * LEG_FAILS) return `the way toward ${what} failed ${m.legFails} times: ${failed}`;
  } else m.legFails = 0;
  return undefined;
}

/** mon1: the way down outside an ocean monument's reach: its point on the zone's edge, and the tunnel's feet y from there. */
export interface OutsideWay {
  at: XZ;
  y: number;
  /** Below the ground already, at the edge (the dive's sealed hole) or in the zone, over the depth the column's tunnel needs: on from here (belowPlan). */
  dug?: boolean;
}

/** mon1: within this of the way down's point the bot is there (a boat ride's end lies within 2). */
const DIVE_NEAR = 3;
/** mon1: dives down outside a monument that failed before the search stops with the words. */
const DIVE_FAILS = 2;
/** mon1: the tunnel's feet at least this far under the sea bed at the column. */
const UNDER_BED = 4;
/** mon1: below the ground within this of the zone's edge the bot is at its way down (the dive's sealed hole lies within 3 of it). */
const BELOW_NEAR = 8;

/**
 * mon1 (monumentKnobs.descentOut): the start's column in an ocean monument's zone (monument.ts: its guardians' 16, its elder
 * guardians' 50) with water over it: the way down outside it, at the zone's edge on the side the bot comes from, and the
 * tunnel's feet y from there to the column: 4 under the sea bed at the column, and under the elders' reach all along the
 * tunnel (tunnelTop). "below": so, but the bot is below the ground already (the tunnel under the sea, a cave), where its walk
 * to the column goes on at its own level. Null otherwise (no monument known about the column, the column out of its zone or
 * on land, the knob off).
 */
function outsideWay(bot: Bot, column: XZ): OutsideWay | "below" | null {
  if (!monumentKnobs.descentOut) return null;
  const c = { x: column.x + 0.5, z: column.z + 0.5 };
  const pos = bot.entity.position;
  const seen = monumentNear(bot, { x: c.x, y: pos.y, z: c.z });
  const zone = monumentZone(seen);
  if (!zone || !inside(zone, c.x, c.z)) return null;
  const bed = seaBedAt((p) => bot.blockAt(p), c.x, c.z, Math.max(pos.y, 64) + 1);
  if (underRoof(bot)) return bed === null ? "below" : belowPlan(seen, c, pos, bed);
  return bed === null ? null : outsidePlan(seen, c, pos, bed);
}

/**
 * mon1: below the ground (the column `c` in the zone, its sea bed at `bed`), pure: "below" (the walk to the column at its own
 * level, as ever) when that level keeps out of the elders' reach all the way to the column (tunnelTop), or the bot is far
 * from the zone (a cave of its own). Else (drill 6: the dive's tunnel failed on its way down in its sealed hole at the edge, at
 * y 18, and the walk at that level took the bot 20 into the elders' 50 and their Mining Fatigue) the tunnel on from where the
 * bot is, down to a depth out of their reach first.
 */
export function belowPlan(seen: MonumentSeen | null, c: XZ, pos: { x: number; y: number; z: number }, bed: number): OutsideWay | "below" {
  const zone = monumentZone(seen);
  const near = zone && inside({ ...zone, minX: zone.minX - BELOW_NEAR, maxX: zone.maxX + BELOW_NEAR, minZ: zone.minZ - BELOW_NEAR, maxZ: zone.maxZ + BELOW_NEAR }, pos.x, pos.z);
  const top = tunnelTop(seen, pos, c);
  if (!near || top === null || Math.floor(pos.y) <= top) return "below";
  return { at: { x: pos.x, z: pos.z }, y: Math.max(LOWEST_FEET + 2, Math.min(bed - UNDER_BED, top)), dug: true };
}

/**
 * mon1: outsideWay's choice, pure: for a column (its middle `c`) in the monument's zone with its sea bed at `bed`, the point
 * on the zone's edge on the side of `from` (or `from`'s own cell out of the zone near it, diveSpot), and the tunnel's feet y: 4 under the bed, under the elders' reach along the
 * tunnel, never under the stair's floor. Null when the column is out of the zone.
 */
export function outsidePlan(seen: MonumentSeen | null, c: XZ, from: XZ, bed: number): OutsideWay | null {
  const zone = monumentZone(seen);
  if (!zone || !inside(zone, c.x, c.z)) return null;
  const at = diveSpot(zone, c, from);
  const top = tunnelTop(seen, at, c);
  return { at, y: Math.max(LOWEST_FEET + 2, Math.min(bed - UNDER_BED, top ?? Infinity)) };
}

/** mon1: a block over the head that is not a tree's, within 64: the bot is below the ground. */
function underRoof(bot: Bot): boolean {
  const feet = bot.entity.position.floored();
  for (let dy = 2; dy <= 64; dy++) {
    const b = bot.blockAt(feet.offset(0, dy, 0));
    if (!b) return false;
    if (b.boundingBox === "block" && !/(_leaves|_log|_wood)$/.test(b.name)) return true;
  }
  return false;
}

/**
 * mon1 (monumentKnobs.descentOut; the owner's word of 2026-12-08): the start's column in an ocean monument's reach. To the way
 * down's point on the zone's edge (legs from afar; the boat's way goes round the zone, boatWater.ts), the End's kit checked
 * there (20g), then the dive there: down through the water with the door breaths, the hole sealed over the head, and the
 * tunnel under the sea bed to the column at a depth out of the elders' 50 (swim.ts diveInto; its dive point stays where the
 * bot is, out of the zone). From the column the scan as ever, its climb kept under their 50 (scanUp).
 */
async function downOutside(ctx: ActionContext, m: StrongholdMemory, column: XZ, way: OutsideWay, deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  if (way.dug) return tunnelOn(ctx, m, column, way, deadline, step);
  const away = flat(bot.entity.position, way.at);
  const what = `the way down outside the ocean monument's reach at ${fmt(way.at)}`;
  if (away > NEAR_WALK) return legTo(ctx, m, way.at, what, deadline, step);
  // Under the water (a dive cut for air at the sea bed, the edge moved with the elders since): no walk from there, the dive's own
  // swim to its spot (drill 10: from the sea bed 8 inside the grown zone the walk to the edge found no path 9 times, each try
  // ended by the air reflex, and the search stopped there; drill 6 the same twice).
  const wet = holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  if (away > DIVE_NEAR && !wet) {
    const failed = await walkTo(ctx, way.at, 2, deadline);
    if (failed === SEEN) return undefined;
    // The walk's own look from the point moved its end out to a wider zone's edge (from there fewer elders tracked: the blocks'
    // 50; drill 8, its walks ended 7 to 10 short, again and again, and the search stopped at the edge): the bot is out of the
    // reach, and the dive's own swim takes it to its point.
    const movedOut = failed !== null && failed.startsWith("monument: ");
    if (failed && !movedOut) {
      m.walkFails++;
      step(`to ${what}: ${failed}`);
      if (m.walkFails >= WALK_FAILS) return `no way to ${what}: ${failed}`;
    }
    if (!movedOut) return undefined;
  }
  const tired = fatigueRefusal(bot, `the dive to the start's column ${fmt(column)} at ${fmt(way.at)}`);
  if (tired) return tired;
  const target = { x: column.x + 0.5, y: way.y, z: column.z + 0.5 };
  step(`the start's column ${fmt(column)} lies in an ocean monument's reach (its guardians beam within 16; its elder guardians' Mining Fatigue within 50 stops every dig): down at ${fmt(way.at)} outside it, and under the sea bed to the column at y ${way.y}`);
  const timeoutMs = Math.max(10_000, Math.min(deadline - Date.now() - 1000, 600_000));
  try {
    const seen = await walkWatching(ctx, (c) => goTo(c, target, { underWater: "dive", range: 1, timeoutMs }));
    if (seen === SEEN) return undefined;
    m.diveFails = 0;
    step(`down outside the ocean monument and under the sea bed to ${fmt(here(bot))}`);
    return undefined;
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    m.diveFails = (m.diveFails ?? 0) + 1;
    const words = `${error.code}: ${error.message.slice(0, 240)}`;
    step(`the dive at ${fmt(way.at)}: ${words}`);
    if (m.diveFails >= DIVE_FAILS || /Mining Fatigue/.test(error.message)) return `no way down outside the ocean monument's reach to the start's column ${fmt(column)}: ${words}`;
    return undefined;
  }
}

/**
 * mon1 (belowPlan): below the ground by the monument over the depth the column needs: the tunnel on from here, down out of the
 * elders' reach first (swim.ts digTunnel, by goTo's way "tunnel"); failed DIVE_FAILS times in all with the dives, the search
 * stops with the words.
 */
async function tunnelOn(ctx: ActionContext, m: StrongholdMemory, column: XZ, way: OutsideWay, deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const tired = fatigueRefusal(bot, `the tunnel to the start's column ${fmt(column)} from ${fmt(here(bot))}`);
  if (tired) return tired;
  const target = { x: column.x + 0.5, y: way.y, z: column.z + 0.5 };
  step(`below the ground at ${fmt(here(bot))} by an ocean monument, over the depth out of its elder guardians' 50: the tunnel on from here to the start's column ${fmt(column)} at y ${way.y}`);
  const timeoutMs = Math.max(10_000, Math.min(deadline - Date.now() - 1000, 600_000));
  try {
    const seen = await walkWatching(ctx, (c) => goTo(c, target, { underWater: "tunnel", range: 1, timeoutMs }));
    if (seen === SEEN) return undefined;
    m.diveFails = 0;
    step(`under the sea bed to ${fmt(here(bot))}`);
    return undefined;
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    m.diveFails = (m.diveFails ?? 0) + 1;
    const words = `${error.code}: ${error.message.slice(0, 240)}`;
    step(`the tunnel from ${fmt(here(bot))}: ${words}`);
    if (m.diveFails >= DIVE_FAILS || /Mining Fatigue/.test(error.message)) return `no way under the ocean monument's reach to the start's column ${fmt(column)}: ${words}`;
    return undefined;
  }
}

/** old5b: the pond's ways down (the walk to the dry stand, the tunnel from it) that may fail before the stair at the column. */
const POND_FAILS = 2;

/**
 * old5b (pondStart.ts, pondStartKnobs.on): the start's column under water. To the dry ground nearest it, then down there and
 * under the water to the column at the pond's way's depth (swim.ts digTunnel, by goTo's way "tunnel": straight down where the
 * bot stands, then across in legs, never a dig beside water). From the column the scan as ever.
 */
async function downFromDry(ctx: ActionContext, m: StrongholdMemory, column: XZ, way: PondWay, deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const stand = { x: way.stand.x + 0.5, z: way.stand.z + 0.5 };
  const what = `the dry ground at ${fmt(way.stand)} beside the water over the start's column ${fmt(column)}`;
  if (flat(bot.entity.position, stand) > 1.5) {
    const failed = await walkTo(ctx, stand, 1, deadline);
    if (failed === SEEN) return undefined;
    if (failed) {
      m.pondFails = (m.pondFails ?? 0) + 1;
      step(`to ${what}: ${failed}`);
      return undefined;
    }
  }
  const target = { x: column.x + 0.5, y: way.y, z: column.z + 0.5 };
  step(`the start's column ${fmt(column)} lies under water (its bed at y ${way.bed}): down from ${fmt(here(bot))} on the dry ground beside it, and under the water to the column at y ${way.y}`);
  const timeoutMs = Math.max(10_000, Math.min(deadline - Date.now() - 1000, 600_000));
  try {
    const seen = await walkWatching(ctx, (c) => goTo(c, target, { underWater: "tunnel", range: 1, timeoutMs }));
    if (seen === SEEN) return undefined;
    step(`under the water to ${fmt(here(bot))}`);
    return undefined;
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    m.pondFails = (m.pondFails ?? 0) + 1;
    step(`the tunnel from ${fmt(here(bot))} under the water: ${error.code}: ${error.message.slice(0, 240)}`);
    return undefined;
  }
}

/** sea1: the ways down at a column under open water (the hole and the tunnel from it) that may fail before the stair at the column. */
const SEA_FAILS = 2;

/**
 * sea1 (seaStart.ts, seaHole.ts; the owner's word of 2026-12-17): the start's column under open water, no dry ground near. A door
 * on the bed beside the column, the hole in the column dug from its air, the door dug away, into the hole and its roof set; dry
 * there, the tunnel straight down the column to the plan's depth (seaTunnel). From the column the scan as ever.
 */
async function downAtSea(ctx: ActionContext, m: StrongholdMemory, column: XZ, plan: SeaHole, deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const tired = fatigueRefusal(ctx.bot, `the way down at the start's column ${fmt(column)} under the sea`);
  if (tired) return tired;
  m.sea = { x: column.x, z: column.z, bed: plan.bed, y: plan.y };
  step(`the start's column ${fmt(column)} lies under open water (its bed at y ${plan.bed}, no dry ground within ${POND_STAND_MAX}): a door on the bed at ${fmt(plan.door)}, from its air a hole ${plan.hole.length} deep in the column, roofed${plan.helper ? ` against a helper block at ${fmt(plan.helper)}` : " in the bed"}, then down the column to y ${plan.y}`);
  try {
    const words = await holeAtSeaBed(ctx, plan);
    step(`in the hole under the sea bed at ${fmt(here(ctx.bot))}, dry: ${words.join("; ").slice(0, 600)}`);
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    m.seaFails = (m.seaFails ?? 0) + 1;
    step(`the hole in the sea bed at ${fmt(column)}: ${error.code}: ${error.message.slice(0, 300)}`);
    return undefined;
  }
  return seaTunnel(ctx, m, column, m.sea, deadline, step);
}

/** sea1: from the dry hole under the sea bed, the tunnel straight down the column to the way's depth (swim.ts digTunnel, by goTo's way "tunnel"). */
async function seaTunnel(ctx: ActionContext, m: StrongholdMemory, column: XZ, sea: { bed: number; y: number }, deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const target = { x: column.x + 0.5, y: sea.y, z: column.z + 0.5 };
  const timeoutMs = Math.max(10_000, Math.min(deadline - Date.now() - 1000, 600_000));
  try {
    const seen = await walkWatching(ctx, (c) => goTo(c, target, { underWater: "tunnel", range: 1, timeoutMs }));
    if (seen === SEEN) return undefined;
    step(`down the column under the sea bed to ${fmt(here(bot))}`);
    return undefined;
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    m.seaFails = (m.seaFails ?? 0) + 1;
    step(`the tunnel down the column from ${fmt(here(bot))} under the sea bed: ${error.code}: ${error.message.slice(0, 240)}`);
    return undefined;
  }
}

/** The start's 2 by 2 spots for the spiral (its north-west cell from the middle column): all inside its 5 by 5. */
const COLUMN_SHIFTS: ReadonlyArray<XZ> = [{ x: 0, z: 0 }, { x: -2, z: 2 }, { x: -2, z: 0 }, { x: 0, z: 2 }];

/** 14x: walks to the column's dry stand before the walk by x and z alone. */
const STAND_TRIES = 4;

/** 14x: a cell of the column for columnStand: its name, and whether it is a full block to stand on. */
function standRead(bot: Bot, x: number, y: number, z: number): { name: string; solid: boolean } | null {
  const b = bot.blockAt(new Vec3(x, y, z));
  if (!b) return null;
  return { name: b.name, solid: b.boundingBox === "block" };
}

/** 14x: the walk to the column's dry stand (a height given): null there, SEEN for a stronghold seen, else why not. */
async function walkToStand(ctx: ActionContext, to: Vec3Like, deadline: number): Promise<string | null> {
  const { bot } = ctx;
  const timeoutMs = Math.max(10_000, Math.min(deadline - Date.now() - 1000, 20_000 + flat(bot.entity.position, to) * 1200, 240_000));
  try {
    return await walkWatching(ctx, (c) => goTo(c, to, { range: 0.5, timeoutMs }));
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    return `${error.code}: ${error.message.slice(0, 160)}`;
  }
}

/** 14x: failed steps up at one 2 by 2 spot before the next (a mob in the way once is no reason). */
const UP_FAILS = 3;
/** 14x: what a column's scan does not climb into: over it the column is shut that way. */
const UP_SHUT = /^(water|lava|bubble_column|bedrock)$/;

/**
 * 14x: a step of the column's scan up (pillar.ts's step, the block over the head dug as mc.pillar digs it), the eyes on
 * the cell over the head: the stronghold's block there is the main loop's to see (the start's floor, then the climb in
 * through it: explore's climbIn). Up to UP_FEET; open over the head (a cave, the sky), water or lava over it, or a pillar
 * that cannot go on at each of the start's 2 by 2 spots: the column down from where the scan began.
 */
async function scanUp(ctx: ActionContext, m: StrongholdMemory, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const s = m.scan!;
  const feet = bot.entity.position.floored();
  if (feet.y >= UP_FEET) return toDown(ctx, m, step, `up to y ${feet.y}, the cell over the head above every start's floor`);
  // mon1 (monumentKnobs.descentOut): under an ocean monument the climb stays out of its elder guardians' 50; and none begun
  // under their Mining Fatigue III (monumentKnobs.fatigue).
  const reach = monumentKnobs.descentOut ? reachTop(monumentNear(bot, feet), feet.x + 0.5, feet.z + 0.5) : null;
  if (reach !== null && feet.y >= reach) return toDown(ctx, m, step, `up to y ${feet.y}: over it an ocean monument's elder guardians' reach (within 50 their Mining Fatigue stops every dig)`);
  const tired = fatigueRefusal(bot, `the column's climb at ${fmt(feet)}`);
  if (tired) return tired;
  const over = [2, 3].map((dy) => bot.blockAt(feet.offset(0, dy, 0))?.name ?? "");
  // The stronghold is built in the rock: no tower into the open over the column (its blocks there are in sight already).
  if (over.every((n) => n === "air" || n === "cave_air")) return toDown(ctx, m, step, `open over the head at ${fmt(feet.offset(0, 2, 0))}`);
  if (UP_SHUT.test(over[0])) return upBlocked(ctx, m, step, `${over[0]} over the head at ${fmt(feet.offset(0, 2, 0))}`);
  try {
    await pillar(ctx, 1, { digCaps: true });
    s.upFails = 0;
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    s.upFails++;
    const words = error.message.slice(0, 200);
    // Shut for good here: the block over the head kept (water or gravel over it), the feet in water, no blocks to climb on.
    const shut = /stops the pillar|from here|no blocks left/.test(error.message);
    if (!shut && s.upFails < UP_FAILS) {
      step(`the column up at ${fmt(here(bot))}: ${words}`);
      return undefined;
    }
    return upBlocked(ctx, m, step, words);
  }
  return undefined;
}

/** 14x: the climb up shut at this spot: the start's next 2 by 2 spot (as the stair's), else the column down. */
async function upBlocked(ctx: ActionContext, m: StrongholdMemory, step: (line: string) => void, why: string): Promise<string | undefined> {
  const s = m.scan!;
  if (s.upShift < COLUMN_SHIFTS.length - 1 && !/no blocks left/.test(why)) {
    s.upShift++;
    s.upFails = 0;
    step(`the column up at ${fmt(here(ctx.bot))}: ${why}: up again at the start's next spot`);
    return undefined;
  }
  return toDown(ctx, m, step, `the column up shut: ${why}`);
}

/**
 * 14x: the scan up done (or shut): back down its own pillar to where the scan began (its blocks under the feet, all seen
 * on the way up), then the stair down as before; begun at the floor of the world, the column is done.
 */
async function toDown(ctx: ActionContext, m: StrongholdMemory, step: (line: string) => void, why: string): Promise<string | undefined> {
  const { bot } = ctx;
  const s = m.scan!;
  s.phase = "down";
  if (s.from <= LOWEST_FEET + 1) {
    step(`${why}: the column from y ${s.from} up scanned`);
    return columnDone(m);
  }
  step(`${why}: the column down from y ${s.from}`);
  const back = Math.min(30, Math.floor(bot.entity.position.y) - s.from);
  if (back >= 3) {
    try {
      await pillar(ctx, -back);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      step(`back down the column's own pillar: ${error.message.slice(0, 120)}; the stair from here`);
    }
  }
  return undefined;
}

/**
 * 14x: the column scanned to the floor of the world with no stronghold block in sight. Never "the corner was wrong" while
 * the eyes hold it, and no eye thrown down there (the owner: locked once confirmed): the words of what was scanned.
 */
function columnDone(m: StrongholdMemory): string {
  const corner = m.corner!;
  const s = m.scan;
  const up = s && s.from < UP_FEET ? ` (up from y ${s.from} first)` : "";
  return `the column over the start at ${fmt(startColumn(corner))} scanned to y ${LOWEST_FEET}${up}${m.probed.size > 0 ? `, ${m.probed.size} rows probed four ways` : ""}, with no stronghold block in sight; the point ${fmt(corner)} (${corner.how}${m.nearEyes > 0 ? ", an eye went to it" : ""})${pointConfirmed(corner, m.nearEyes) ? "" : ": a guess"}`;
}

/**
 * 14x, the owner's probes: from the stair's stand, north, east, south and west, the strip mine's shaft (stripPlan.ts:
 * one high at the head's row, PROBE_DEPTH deep, each cell dug from the stand within the hand's reach, its eyes on what
 * each dig shows), until a stronghold block is in sight; no cell dug beside water or lava (a shaft must not let it into
 * the stair). A block seen: the shaft's feet row dug too and the bot at its end, the block within the hand's reach, so
 * that the search goes in there as from the stair.
 */
async function probe(ctx: ActionContext, m: StrongholdMemory, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const stand = bot.entity.position.floored();
  const row = stand.y + 1;
  let dug = 0;
  for (const way of SPIRAL) {
    const d = WAYS[way];
    for (let k = 1; k <= PROBE_DEPTH; k++) {
      throwIfAborted(ctx);
      const cell = stand.offset(d.x * k, 1, d.z * k);
      const name = bot.blockAt(cell)?.name;
      if (!name) break;
      if (name !== "air" && name !== "cave_air" && !STRONGHOLD_BLOCKS.has(name)) {
        const wet = PROBE_FACES.map((f) => cell.plus(f)).filter((c) => !c.equals(cell.minus(d))).find((c) => /^(water|lava|flowing_water|flowing_lava)$/.test(bot.blockAt(c)?.name ?? ""));
        if (wet) break;
        try {
          await mine(ctx, cell, { allowNoDrop: true, pickUp: false });
          dug++;
        } catch (error) {
          if (!(error instanceof ActionError) || error.code === "aborted") throw error;
          break;
        }
      }
      const seen = strongholdBlockNear(bot, BRICK_NEAR + 1);
      if (seen) {
        m.firstBlock = { ...seen, afterMs: Date.now() - m.startedAt };
        step(`the probe ${way} at row ${row}: ${seen.name} in sight at ${fmt(seen.at)}, the stronghold, ${Math.round(m.firstBlock.afterMs / 1000)} s into the search (${dug} blocks dug in this row's probes)`);
        await probeIn(ctx, stand, d, k, seen, step);
        return undefined;
      }
      // Its block in the way: seen or not, the shaft goes no further.
      if (STRONGHOLD_BLOCKS.has(name)) break;
    }
  }
  step(`the probes at row ${row}: nothing of a stronghold in sight four ways (${dug} blocks dug)`);
  return undefined;
}

/** 14x: a probe's find: its shaft's feet row dug to the cell `k` out and the bot there, the block seen within the hand's reach. */
async function probeIn(ctx: ActionContext, stand: Vec3, d: Vec3, k: number, seen: { name: string; at: Vec3Like }, step: (line: string) => void): Promise<void> {
  const { bot } = ctx;
  const reach = (): number => eyePosition(bot).distanceTo(new Vec3(seen.at.x + 0.5, seen.at.y + 0.5, seen.at.z + 0.5));
  if (reach() <= 4.4) return;
  let last = 0;
  for (let i = 1; i <= k; i++) {
    const feet = stand.offset(d.x * i, 0, d.z * i);
    const name = bot.blockAt(feet)?.name;
    if (name && name !== "air" && name !== "cave_air" && !STRONGHOLD_BLOCKS.has(name)) {
      try {
        await mine(ctx, feet, { allowNoDrop: true, pickUp: false });
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        break;
      }
    }
    if (bot.blockAt(feet.offset(0, -1, 0))?.boundingBox !== "block") break;
    last = i;
  }
  if (last === 0) return;
  try {
    await goTo(ctx, { x: stand.x + d.x * last + 0.5, y: stand.y, z: stand.z + d.z * last + 0.5 }, { range: 0.5, timeoutMs: 15_000, bridges: false, boat: false });
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    step(`into the probe toward ${fmt(seen.at)}: ${error.message.slice(0, 120)}`);
  }
}

/** 14x: the faces of a probe's cell (its own way back excepted) that must hold no water or lava before it is dug. */
const PROBE_FACES = [new Vec3(0, 1, 0), new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];

/**
 * 14x: a guessed point's one eye (the owner: at most one, at the spot, confirms the position), thrown where the bot has
 * come into its column: within 12 it goes to the point itself. To it: confirmed. To another chunk corner: that is the
 * point. A line on past it: not the point, the lines (this one among them) again. "stop" when the point changed (the
 * search goes on from the new one), a stop's words when no eye was carried, else null (the scan goes on).
 */
async function confirmAtColumn(ctx: ActionContext, m: StrongholdMemory, step: (line: string) => void): Promise<string | null> {
  const corner = m.corner!;
  m.confirmTried = true;
  if (!throwAllowed(eyesOf(ctx.bot), true)) return null;
  const before = m.throws.length;
  // The lock is the point's own: open for this one throw.
  m.confirmTried = false;
  const stop = await throwEye(ctx, m, "the one eye at the start's column: the point was a guess", step);
  m.confirmTried = true;
  if (stop) return stop;
  const t = m.throws.length > before ? m.throws[m.throws.length - 1] : null;
  if (t?.near && t.near.x === corner.x && t.near.z === corner.z) {
    m.nearEyes++;
    step(`the eye went to the point ${fmt(corner)} itself: confirmed, the eyes locked`);
    return null;
  }
  if (t?.near && onChunkCorner(t.near)) {
    m.corner = { ...t.near, how: "the eye went to it" };
    restartColumn(m);
    step(`the eye went to ${fmt(t.near)}, not ${fmt(corner)}: the stronghold's point is that one, its start's column ${fmt(startColumn(t.near))}`);
    return "stop";
  }
  if (t?.line && !t.near) {
    m.corner = undefined;
    restartColumn(m);
    step(`the eye flew on past ${fmt(corner)}: not the stronghold's point; the lines again`);
    return "stop";
  }
  return null;
}

/** 14x: the column's scan from the start again (another point). */
function restartColumn(m: StrongholdMemory): void {
  m.scan = undefined;
  m.probed.clear();
  m.columnShift = 0;
  m.stairStops = 0;
  m.stairLowest = undefined;
}

/** 14x: a point on the chunks' grid (a near eye's end is its stronghold's point only there). */
function onChunkCorner(p: XZ): boolean {
  return ((p.x % 16) + 16) % 16 === 0 && ((p.z % 16) + 16) % 16 === 0;
}

/**
 * One step of the spiral staircase (digDown's step, the ways in turn); over open space digDown takes none, and the
 * blocks ahead are dug to look down. Also the way in from on top of the stronghold, its only block in sight the one
 * under the feet (a pocket on the start's ceiling: the fresh drill's first arm).
 */
async function stairStep(ctx: ActionContext, m: StrongholdMemory, step: (line: string) => void): Promise<string | undefined> {
  const y = Math.floor(ctx.bot.entity.position.y);
  const way = m.spiral ?? "north";
  // The water in the rock over a start (an aquifer) sealed face by face as the step meets it (12e's surface arm at
  // (-6480, -12176): water at two faces or more of every step at y 40).
  const r = await digDown(ctx, y - 1, { direction: way, maxSteps: 1, sealFaces: STAIR_SEAL_FACES });
  m.spiral = nextSpiral(r.direction);
  if (r.steps === 0) {
    m.stairStops++;
    step(`the staircase at ${fmt(here(ctx.bot))}: ${r.stoppedBecause ?? "no step"}`);
    if (/under attack/.test(r.stoppedBecause ?? "")) return r.stoppedBecause;
    if (m.stairStops >= STAIR_STOPS) return `the staircase down stopped ${m.stairStops} times: ${r.stoppedBecause ?? "no step"}`;
    // Over the start's open middle (9 deep) digDown takes no step: the blocks ahead dug, so the eyes see what lies under them.
    if (/open drop/.test(r.stoppedBecause ?? "")) await peekAhead(ctx, way, step);
  } else {
    // Only a step deeper than any before counts as getting on (back up its own stair and down again is not).
    const now = Math.floor(ctx.bot.entity.position.y);
    if (m.stairLowest === undefined || now < m.stairLowest) {
      m.stairLowest = now;
      m.stairStops = 0;
    }
  }
  return undefined;
}

/** The water faces a stair step may seal (descend.ts's sealFaces): the three cells of a step have up to 9 beside them. */
const STAIR_SEAL_FACES = 9;

const WAYS: Record<SpiralWay, Vec3> = { north: new Vec3(0, 0, -1), east: new Vec3(1, 0, 0), south: new Vec3(0, 0, 1), west: new Vec3(-1, 0, 0) };

/** The head's and the feet's cells a step ahead dug (as the stair's step digs them), not the one under: a look down past them. */
async function peekAhead(ctx: ActionContext, way: SpiralWay, step: (line: string) => void): Promise<void> {
  const feet = ctx.bot.entity.position.floored();
  const ahead = feet.plus(WAYS[way]);
  for (const cell of [ahead.offset(0, 1, 0), ahead]) {
    const name = ctx.bot.blockAt(cell)?.name;
    if (!name || name === "air" || name === "cave_air") continue;
    try {
      await mine(ctx, cell, { allowNoDrop: true });
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      step(`a look ahead at ${fmt(cell)}: ${error.message.slice(0, 100)}`);
      return;
    }
  }
  step(`open space under the stair's next step ${way}: the blocks ahead dug to look down`);
}

// ---- 4: in the stronghold, to the portal room -------------------------------------------------------------------

async function explore(ctx: ActionContext, m: StrongholdMemory, deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const frames = framesSeen(bot);
  if (frames.length > 0) return besideFrames(ctx, m, frames, deadline, step);
  // 14x: climbing up into it from under its floor (the column scanned up): on until the feet are on the floor's level.
  if (m.climbTo !== undefined) return climbIn(ctx, m, step);
  // 14x: come up under it (the column's scan up), its block straight over the head: up through it before any walk (the
  // walks climb no shaft, and the cave the column came up from is no way in: z14d-s4's water at y 14 to 25 under its start).
  if (strongholdColumnKnobs.both && !m.map) {
    const cap = bot.entity.position.floored().offset(0, 2, 0);
    const name = bot.blockAt(cap)?.name;
    // 23b: not through one given up (z23d: the start's ceiling with the sea floor's gravel on it, chosen 667 times in 2000 passes).
    if (name && STRONGHOLD_BLOCKS.has(name) && name !== "end_portal_frame" && (!inSightOnly(perceptionOf(bot)) || blockInSight(bot, cap, eyePosition(bot), 3)) && climbOpen(m.climbLeft, cap)) {
      // 23b2 (z23d: a step of the spiral beside the feet, the climb refused for the gravel and a side look before the next
      // pass found the bot in): not while it is in already by the owner's test; the map and the walk in it first.
      const feet = botFeet(bot);
      const inAt = inAlready(worldCell(bot), feet);
      if (inAt) step(inAlreadyLine(name, cap, inAt, feet));
      else {
        m.climbTo = cap.y + 1;
        m.climbFails = 0;
        m.climbSides = 0;
        m.climbAvoid = [];
        m.climbBrick = climbKey(cap);
        step(`${name} over the head at ${fmt(cap)}: up into the stronghold through it`);
        return climbIn(ctx, m, step);
      }
    }
  }
  if (!m.map) {
    m.map = new CaveMap(here(bot));
    m.map.reopenAir = true;
  }
  const map = m.map;
  // door2: an open wooden door is looked through (from its doorway the eyes are in its cell).
  const cellAt: CellAt = (x, y, z) => seenThrough(cellInfo(bot, x, y, z), () => {
    const door = bot.blockAt(new Vec3(x, y, z));
    return !!door && standsOpen(door);
  });
  const faceInView: FaceInView = (eye, u, point) => lineOfSight(bot, eye, point, u);
  const out: LookResult = { added: 0, open16: 0, rays: 0, ores: [], stands: [] };
  const eye = eyePosition(bot);
  const reach = Math.min(viewDistance(bot), LOOK_REACH);
  for (let i = 0; i < LOOK_RAYS; i += 4000) {
    map.look(eye, cellAt, LOOK_RAYS, reach, out, i, Math.min(LOOK_RAYS, i + 4000), () => true, faceInView);
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  // The cells round the last target still unseen after the look from there: hidden (a crevice, behind bars), no frontier.
  if (m.lastTarget) {
    for (const k of m.lastTarget) if (!map.seen.has(k)) map.dead.add(k);
    m.lastTarget = undefined;
  }
  const pos = here(bot);
  const origin = { x: map.ox, z: map.oz };
  // A cell seen solid that is air now (a door or a wall broken since, its update after the look: series A's iron door at
  // (5621, 6, 762), its upper half solid in the map for good) is walked as air: what the eyes saw there before is gone.
  const stateAt: StateAt = (x, y, z) => {
    const st = map.stateAt(x, y, z);
    if (st !== SOLID) return st;
    const name = cellInfo(bot, x, y, z)?.name;
    if (name === "air" || name === "cave_air") return FREE;
    // door2: a wooden door is a way, shut or open: the walk opens it.
    return name?.endsWith("_door") && handDoorAt(bot, map, m, { x, y, z }) ? FREE : st;
  };
  const lowAt: LowAt = (x, y, z) => lowCell(bot, x, y, z);
  const feet = feetCell(bot, stateAt, lowAt);
  // 15j: in it means on its floor (strongholdInside.ts): the map's cells read so, for its own frontier and the ways in.
  const enter = strongholdReachKnobs.enterFirst;
  const mapCell: InsideCell = (x, y, z) => {
    const st = stateAt(x, y, z);
    if (st === 0) return null;
    if (st === SOLID) return { name: cellInfo(bot, x, y, z)?.name ?? "stone", open: false };
    return { name: st === WATER ? "water" : st === LAVA ? "lava" : "air", open: true };
  };
  // The map's cells read by ownCell: its own unless what the eyes saw says otherwise (a flooded corridor's floor unseen).
  const insideMemo = new Map<number, boolean>();
  const insideAt = (x: number, y: number, z: number): boolean => {
    const k = map.key(x, y, z);
    let v = insideMemo.get(k);
    if (v === undefined) {
      v = ownCell(mapCell, x, y, z);
      insideMemo.set(k, v);
    }
    return v;
  };
  if (enter) {
    // 15j (z15i-s11 took the cave over and beside it for the stronghold; the owner, 2026-12-01): not on its floor before
    // it ever stood on it, or off it for OFF_FLOOR_MS since (lost in a cave): in first; short steps off it are no matter.
    if (sampleFloor(bot, m)) {
      m.anchorFails = 0;
      const at = m.lastInside ?? botFeet(bot);
      const under = floorUnder(worldCell(bot), at.x, at.y, at.z) ?? "?";
      if (!m.inSaid) {
        m.inSaid = true;
        m.backSaid = undefined;
        step(`in the stronghold at ${fmt(at)} (${under} under the feet, its ceiling over the head), ${Math.round((m.inAt ?? 0) / 1000)} s into the search`);
      } else if (m.backSaid) {
        m.backSaid = undefined;
        step(`back in the stronghold at ${fmt(at)} (${under} under the feet)`);
      }
    } else if (m.inAt === undefined || Date.now() - m.lastOnFloorAt > OFF_FLOOR_MS) {
      return getIn(ctx, m, map, mapCell, deadline, step);
    }
  }
  const climbAt: LowAt = (x, y, z) => stateAt(x, y, z) === SOLID && CLIMBABLE.has(cellInfo(bot, x, y, z)?.name ?? "");
  const nodes = walkReach(stateAt, feet, origin, { maxUnder: underBudget(bot), climbAt }, lowAt);
  const yieldNow = (): Promise<void> => new Promise<void>((resolve) => setImmediate(resolve));
  // Anywhere a stronghold can be (y -62 to 52); the stair it came down by is open sky over the strongholds' top.
  const allGroups = (await frontierGroups(map, pos, yieldNow, (x, y, z) => map.outside(x, y, z, cellAt), true)).filter((g) => g.size >= 2 && g.maxY <= STRONGHOLD_TOP + 2);
  // 15j: only the stronghold's own frontier, inside (beside a cell on its floor under its roof or between its walls); a
  // cave's, though it touches its blocks, never (z15i-s11's cave on its roof: "0 of 45 frontier groups by a way seen").
  const groups = enter ? insideGroups(allGroups, map, pos, stateAt, insideAt) : allGroups;
  // 14x3 (the coordinator's review of 14x2: a miss ran the time cap after frontier off the stronghold, the sea over
  // z14d-s4's copy; a cave at y 16 beside 12e's): its own frontier, beside a block of it the eyes have seen, first.
  const ownSolid = (x: number, y: number, z: number): boolean => map.stateAt(x, y, z) === SOLID && STRONGHOLD_BLOCKS.has(bot.blockAt(new Vec3(x, y, z))?.name ?? "");
  const own = enter ? new Set(groups) : strongholdReachKnobs.ownFirst ? new Set(groups.filter((g) => g.keys.some((k) => !map.dead.has(k)) && ownFrontier(g.keys, (k) => map.decode(k), ownSolid))) : new Set<(typeof groups)[number]>();
  const lead = pieLead(bot);
  const leadWords = lead ? `${lead.sector} (${lead.count})` : "none";
  if (leadWords !== m.leadSaid) {
    m.leadSaid = leadWords;
    step(`the pie chart's spawners and chests: most ${leadWords}`);
  }
  const fish = silverfishLead(bot, m.wallTries);
  if (fish && fish.words !== m.fishSaid) {
    m.fishSaid = fish.words;
    step(`silverfish ${fish.words}: the portal room's spawner wakes within 16 of a player`);
  }
  const hostiles = perceivedNearbyEntities(bot, { kind: "hostile", maxDistance: 32 }).filter((e) => e.name !== "silverfish").map((e) => e.position);
  const creepers = creepersNear(bot);
  const byCreeper = (n: Vec3Like): boolean => creepers.some((c) => c.distanceTo(new Vec3(n.x + 0.5, n.y, n.z + 0.5)) <= CREEPER_KEEP);
  const scoreOf = (n: WalkNode, size: number): number => {
    let score = 12 * Math.log2(1 + Math.min(size, 400)) - n.cost;
    const mob = hostiles.reduce((d, h) => Math.min(d, Math.hypot(h.x - n.x - 0.5, h.y - n.y, h.z - n.z - 0.5)), Infinity);
    if (mob < 12) score -= (12 - mob) * 4;
    if (lead) {
      const dx = n.x + 0.5 - pos.x;
      const dz = n.z + 0.5 - pos.z;
      const d = Math.hypot(dx, dz) || 1;
      score += LEAD_WEIGHT * ((dx * lead.x + dz * lead.z) / d);
    }
    // Silverfish seen or heard: the portal room's spawner near (it spawns them only within 16 of a player).
    if (fish) score += FISH_WEIGHT * Math.max(0, 1 - Math.hypot(n.x + 0.5 - fish.at.x, (n.y - fish.at.y) * 1.5, n.z + 0.5 - fish.at.z) / FISH_REACH);
    // Its own corridors first: a stand on its floor before one on a cave's that cuts through it.
    const floor = bot.blockAt(new Vec3(n.x, stateAt(n.x, n.y, n.z) === SOLID ? n.y : n.y - 1, n.z))?.name;
    if (floor) score += STRONGHOLD_BLOCKS.has(floor) ? OWN_FLOOR : CAVE_FLOOR;
    return score;
  };
  interface Choice {
    node: WalkNode;
    nodeKey: number;
    score: number;
    what: string;
    door?: Vec3Like;
    keys: number[];
  }
  const choices: Choice[] = [];
  // Not by the cell the bot stands on: the look from here did not show those cells (behind a corner of the edge, deep
  // down a shaft); by the next cell that reaches them, if any (the restarted series' first arm picked the cell it stood
  // on in the start's spiral four times, then broke walls).
  const at = bot.entity.position;
  const standingOn = (n: WalkNode): boolean => Math.abs(n.x + 0.5 - at.x) <= 1.2 && Math.abs(n.z + 0.5 - at.z) <= 1.2 && Math.abs(n.y - Math.floor(at.y + 0.01)) <= 1;
  // 15j: the walks' stands in it only (a walk ends on its floor).
  const reached = reachedFrontiers(nodes, groups, origin, stateAt, enter ? (n) => standingOn(n) || !insideAt(n.x, n.y, n.z) : standingOn);
  // The coordinator's review of 14x3: not a place within STUCK_FEET of the feet (every way seen starts there, so every walk
  // was left for good: the under drill's third fix rep, stuck twice at (-12956, 32, -6510) where it stood, then "16 of 17
  // frontier groups by a way seen" and no walk to them for the rest of the 20 minutes). The walks from there are held by
  // NODE_FAILS as before.
  const blocked = m.stuckAt.filter((b) => b.n >= STUCK_TIMES && Math.hypot(b.x - at.x, b.y - at.y, b.z - at.z) > STUCK_FEET);
  // A creeper by a frontier makes it dear, not gone (left out, the ways by a creeper that lurked at a door made "no way
  // on" and walls were broken instead: the drill's third arm at (5648, 768)).
  const creeperCost = (n: Vec3Like): number => (byCreeper(n) ? CREEPER_STAND_COST : 0);
  // 15k: no stand, door or tunnel into an ancient city's zone, from inside one only further out (bastion.ts outOfCities): its
  // chests and spawners pull the pie chart's lead as the stronghold's do.
  const cityOk = (n: Vec3Like): boolean => outOfCities(bot, [n], 0.5).length > 0;
  for (const r of reached) {
    if (!cityOk(r.node)) continue;
    if ((m.nodeFails.get(r.nodeKey) ?? 0) >= NODE_FAILS) continue;
    // 14x3: while frontier of its own is alive, no walk to other frontier (those are for when its own is used up).
    if (own.size > 0 && !own.has(r.group)) continue;
    // 14x3: a way through a place in the water where swims stuck twice: no way (its stand left to the pathfinder's way).
    if (strongholdReachKnobs.stuckWater && blocked.length > 0 && wayTo(nodes, r.nodeKey).some((n) => blocked.some((b) => Math.hypot(n.x + 0.5 - b.x, n.y - b.y, n.z + 0.5 - b.z) <= STUCK_NEAR))) {
      m.nodeFails.set(r.nodeKey, NODE_FAILS);
      continue;
    }
    choices.push({ node: r.node, nodeKey: r.nodeKey, score: scoreOf(r.node, r.group.size) - creeperCost(r.node), what: `${r.group.size} unseen cells`, keys: r.group.keys });
  }
  for (const d of doorsBeside(bot, map, nodes, origin, m)) {
    if ((m.nodeFails.get(d.nodeKey) ?? 0) >= NODE_FAILS) continue;
    if (!cityOk(d.node)) continue;
    if (enter && !insideAt(d.node.x, d.node.y, d.node.z)) continue;
    choices.push({ node: d.node, nodeKey: d.nodeKey, score: scoreOf(d.node, DOOR_SIZE) - creeperCost(d.node), what: `a door at ${fmt(d.door)}`, door: d.door, keys: [] });
  }
  // In it once a place walked has its own floor (the stair down from the surface walked on rock: the drill's two surface
  // arms, the stronghold's top in sight, "nothing in sight leads on" with 26 and 27 cells, no way in dug).
  // 15j: in it once it has stood on its floor (strongholdInside.ts).
  const inside = enter ? m.inAt !== undefined : map.visited.some((v) => STRONGHOLD_BLOCKS.has(cellInfo(bot, v.x, v.y - 1, v.z)?.name ?? "") || STRONGHOLD_BLOCKS.has(cellInfo(bot, v.x, v.y, v.z)?.name ?? ""));
  // 14x2 (the coordinator's review of 14x: z14d-s4's copy, "nothing in sight leads on (2 frontier groups, 0 of them by a
  // way seen, 6 cells the way reaches) after 8 digs into its blocks", the bot under the stronghold's floor beside its
  // five-way crossing after the column's climb; 12e's inside and sight cases the same in a hole 6 deep, 10 and 13 cells):
  // frontier in sight that no seen way reaches (or whose seen way failed) is gone to by the pathfinder's way, rock dug and
  // blocks placed to climb as a player gets there (its walls dear, insideWalk), before walls are broken or the search stops.
  // 14x2: what more the eyes have seen since the reach ways failed may open them: their fails cleared.
  if (strongholdReachKnobs.on && map.seen.size >= m.reachSeen + REACH_SEEN_NEW) {
    m.reachFails.clear();
    m.reachFailed = 0;
    m.reachSeen = map.seen.size;
  }
  if (choices.length === 0 && strongholdReachKnobs.on && m.reachFailed < REACH_FAILED) {
    const failedNode = new Set(reached.filter((r) => (m.nodeFails.get(r.nodeKey) ?? 0) >= NODE_FAILS).map((r) => r.group));
    const openAll = groups.filter((g) => !reached.some((r) => r.group === g) || failedNode.has(g));
    // 14x3: its own frontier first; other only with none of its own open.
    const openOwn = openAll.filter((g) => own.has(g));
    const open = openOwn.length > 0 ? openOwn : own.size > 0 ? [] : openAll;
    // Not in it yet: only by the block of it seen (into it where it was seen, not off into a cave beside); in it, any.
    const first = m.firstBlock?.at;
    const skip = (sd: Vec3Like): boolean => (m.reachFails.get(`${sd.x},${sd.y},${sd.z}`) ?? 0) >= REACH_FAILS || (!inside && (!first || Math.hypot(sd.x - first.x, sd.y - first.y, sd.z - first.z) > INTO_SEEN)) || (enter && !insideAt(sd.x, sd.y, sd.z)) || !cityOk(sd);
    const there = standBesideFrontier(open, (k) => map.decode(k), stateAt, pos, skip, lowAt, 400, lead);
    if (there) {
      const { stand, group, dry } = there;
      const id = `${stand.x},${stand.y},${stand.z}`;
      // The group's cells by the stand: still unseen after the look from there, hidden (behind bars, a crevice): dead.
      m.lastTarget = group.keys.filter((k) => {
        const c = map.decode(k);
        return Math.abs(c.x - stand.x) <= 1 && c.y >= stand.y - 1 && c.y <= stand.y + 2 && Math.abs(c.z - stand.z) <= 1;
      });
      const timeoutMs = Math.max(8000, Math.min(deadline - Date.now() - 1000, 15_000 + Math.hypot(stand.x - pos.x, stand.y - pos.y, stand.z - pos.z) * 3000, 60_000));
      try {
        // Its walls dear but not shut (a brick over the head to climb into it, as a player digs one): no seen way goes there.
        await floorWatch(ctx, m, (w) => insideWalk(w, (c) => goTo(c, { x: stand.x + 0.5, y: stand.y, z: stand.z + 0.5 }, { range: dry ? 1 : 2, timeoutMs, bridges: false, boat: false }), REACH_WALL_COST));
        map.visited.push({ x: stand.x, y: stand.y, z: stand.z });
        m.walkFails = 0;
        step(`${group.size} unseen cells in sight that no way seen goes to (${reached.length} of ${groups.length} frontier groups by a way seen, ${nodes.size} cells it reaches): to ${fmt(stand)} beside them by the pathfinder's way, now at ${fmt(here(bot))}`);
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        m.lastTarget = undefined;
        m.reachFails.set(id, (m.reachFails.get(id) ?? 0) + 1);
        m.reachFailed++;
        step(`to ${fmt(stand)} beside ${group.size} unseen cells no way seen goes to: ${error.code}: ${error.message.slice(0, 120)}`);
      }
      return undefined;
    }
  }
  // 14x2 (the owner, 2026-11-30: "the fortress search should not somehow fail to find the portal ... a
  // failure makes no sense, above all when there are unexplored areas"): frontier left and no way to it, not
  // the seen way nor the pathfinder's: a tunnel toward its nearest cell, a step a round (its own blocks, doors and bars
  // dug as rock is), the look again from there. Only where the frontier is used up does the search stop.
  const aliveAll = groups.filter((g) => g.keys.some((k) => !map.dead.has(k)) && cityOk(g.nearest));
  // 14x3: its own first (a tunnel toward a cave's or the sea's frontier only with none of its own left).
  const aliveOwn = aliveAll.filter((g) => own.has(g));
  const alive = aliveOwn.length > 0 ? aliveOwn : aliveAll;
  if (choices.length === 0 && strongholdReachKnobs.on && alive.length > 0 && (inside || m.digIns >= DIG_INS)) {
    // The nearest, a bigger one a little first, one the pie chart's way up to LEAD_BLOCKS first (as the stands above).
    const cost = (g: (typeof alive)[number]): number => {
      const dx = g.nearest.x + 0.5 - pos.x;
      const dz = g.nearest.z + 0.5 - pos.z;
      const toLead = lead ? (dx * lead.x + dz * lead.z) / (Math.hypot(dx, dz) || 1) : 0;
      return Math.hypot(dx, g.nearest.y - pos.y, dz) - 4 * Math.log2(1 + g.size) - LEAD_BLOCKS * toLead;
    };
    // 14x3: on toward the cell the last step went toward while it is frontier and the bot stands where that step left it
    // (the second version's under drill, its line arm at (-12921, 36, -6487): toward (-12915, 34, -6510) and (-12917, 37, -6479) in turn,
    // the pie chart's lead turning with each step, every step nearer its own target and back, 329 of them to the cap).
    const keepTo = strongholdReachKnobs.tunnelKeep && m.tunnelTo && m.tunnelFrom && bot.entity.position.distanceTo(new Vec3(m.tunnelFrom.x, m.tunnelFrom.y, m.tunnelFrom.z)) <= 1 ? m.tunnelTo : undefined;
    const keptKey = keepTo ? map.key(keepTo.x, keepTo.y, keepTo.z) : undefined;
    const kept = keptKey === undefined ? undefined : alive.find((g) => g.keys.includes(keptKey));
    const target = kept ?? alive.reduce((a, b) => (cost(a) <= cost(b) ? a : b));
    const to = kept && keepTo ? keepTo : target.nearest;
    const moved = await tunnelToward(ctx, m, to, step);
    m.tunnels++;
    m.tunnelTo = moved ? { x: to.x, y: to.y, z: to.z } : undefined;
    m.tunnelFrom = moved ? bot.entity.position.clone() : undefined;
    if (!moved) for (const k of target.keys) map.dead.add(k);
    return undefined;
  }
  if (choices.length === 0 && inside) {
    // Every way seen walked, and the stronghold goes on behind its own wall (pieces built against each other shut a
    // doorway: the 12e drill's stronghold at (5648, 768), its start's part 284 cells, the other 2,442 behind one brick):
    // through the wall toward the pie chart's lead, a column of its bricks at a time, as a player breaks through.
    const wall = m.wallsBroken < WALL_BREAKS ? wallToBreak(bot, map, nodes, origin, m, lead, fish) : null;
    if (wall) {
      m.wallsBroken++;
      m.walls.add(`${wall.feet.x},${wall.feet.y},${wall.feet.z}`);
      try {
        // A walk only when the wall is out of the hand's reach (the pathfinder found no move off a slab beside one: the
        // drill's site, (5637, 6.5, 761)).
        const reachOf = (c: Vec3Like): number => eyePosition(bot).distanceTo(new Vec3(c.x + 0.5, c.y + 0.5, c.z + 0.5));
        if (Math.max(reachOf(wall.feet), reachOf(wall.head)) > 4.2) {
          await insideWalk(ctx, (c) => goTo(c, { x: wall.node.x + 0.5, y: wall.node.y, z: wall.node.z + 0.5 }, { range: 0.5, timeoutMs: Math.max(8000, Math.min(deadline - Date.now() - 1000, 45_000)), bridges: false, boat: false }));
        }
        for (const cell of [wall.head, wall.feet]) {
          const name = bot.blockAt(new Vec3(cell.x, cell.y, cell.z))?.name;
          if (name && STRONGHOLD_BLOCKS.has(name)) await mine(ctx, new Vec3(cell.x, cell.y, cell.z), { allowNoDrop: true, pickUp: false });
        }
        opened(bot, map, [wall.head, wall.feet]);
        // What the hole shows behind (in sight now, a block off): open, more of its bricks (a wall two thick), or rock
        // (no stronghold there: the wall's next columns that way are left).
        const behind = [0, 1].map((dy) => bot.blockAt(new Vec3(wall.feet.x + wall.dx, wall.feet.y + dy, wall.feet.z + wall.dz))?.name ?? "");
        const open = behind.some((n) => n === "air" || n === "cave_air" || n === "water");
        const bricks = behind.every((n) => STRONGHOLD_BLOCKS.has(n));
        m.wallTries.push({ ...wall.feet, dx: wall.dx, dz: wall.dz, rock: !open && !bricks });
        step(`no way on in sight (${map.visited.length} places walked): through its wall at ${fmt(wall.feet)}, ${wall.why}; behind it ${open ? "open" : bricks ? "more of its bricks" : `rock (${behind[0]})`}`);
        // Open behind: through the hole and a step into what lies behind, so the next look is from there (series A's
        // third site: the hole open at (2142, 27, 5180), the look through it from the side, and more walls broken).
        if (open) {
          const into = { x: wall.feet.x + wall.dx + 0.5, y: wall.feet.y, z: wall.feet.z + wall.dz + 0.5 };
          await insideWalk(ctx, (c) => goTo(c, into, { range: 0.8, timeoutMs: 10_000, bridges: false, boat: false })).catch((error: unknown) => {
            if (!(error instanceof ActionError) || error.code === "aborted") throw error;
          });
        }
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        step(`through the wall at ${fmt(wall.feet)}: ${error.code}: ${error.message.slice(0, 120)}`);
      }
      return undefined;
    }
  }
  if (choices.length === 0) {
    // Not in yet (the bricks seen from the stair): through the stronghold block in sight. Once in, its walls are not dug.
    // 14x2 (the owner: no fail while unexplored parts remain): inside, no frontier left alive and no wall to break, and
    // the room not found (the arrival drill's second fix arm: "0 frontier groups ... 270 places walked in it", 17 north of
    // the room's door): toward the pie chart's lead (the room's spawner is the stronghold's only one) by a tunnel's step;
    // with no lead, what was left looked at again once (the dead cleared).
    if (inside && strongholdReachKnobs.on) {
      if (lead && m.leadTunnels < LEAD_TUNNELS) {
        m.leadTunnels++;
        await tunnelToward(ctx, m, { x: pos.x + lead.x * 8, y: pos.y, z: pos.z + lead.z * 8 }, step);
        return undefined;
      }
      if (map.dead.size > 0 && m.deadCleared < DEAD_CLEARS) {
        m.deadCleared++;
        step(`no frontier left in sight and no wall to break, the portal room not found: the ${map.dead.size} cells left before looked at again`);
        map.dead.clear();
        m.swings.clear();
        m.nodeFails.clear();
        m.reachFails.clear();
        m.reachFailed = 0;
        return undefined;
      }
    }
    if (inside || m.digIns >= DIG_INS) return `nothing in sight leads on (${groups.length} frontier groups, ${reached.length} of them by a way seen, ${nodes.size} cells the way reaches)${inside ? `; ${map.visited.length} places walked in it` : ` after ${m.digIns} digs into its blocks`}`;
    const brick = digTarget(bot, m.climbLeft);
    // Only the block under the feet in sight: a stair step down beside it, as from the surface.
    if (!brick) return stairStep(ctx, m, step);
    m.digIns++;
    // 14x: its block straight over the head (the column scanned up from under the start: its floor): dug and climbed
    // through, as a player pillars up into it; the walks climb no shaft (z14d-s4's start was 12 over the feet).
    const feetNow = bot.entity.position.floored();
    if (strongholdColumnKnobs.both && brick.at.x === feetNow.x && brick.at.z === feetNow.z && brick.at.y === feetNow.y + 2) {
      m.climbTo = brick.at.y + 1;
      m.climbFails = 0;
      m.climbSides = 0;
      m.climbAvoid = [];
      m.climbBrick = climbKey(brick.at);
      step(`${brick.name} over the head at ${fmt(brick.at)}: up into the stronghold through it`);
      return climbIn(ctx, m, step);
    }
    try {
      await mine(ctx, brick.at, { allowNoDrop: true, pickUp: false });
      step(`into the stronghold: ${brick.name} at ${fmt(brick.at)} dug`);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      step(`the dig into ${brick.name} at ${fmt(brick.at)}: ${error.message.slice(0, 120)}`);
    }
    return undefined;
  }
  const pick = choices.sort((a, b) => b.score - a.score)[0];
  const target = pick.node;
  // The group's cells the look from the target must show if they are open: those beside its feet and head only (a cell
  // 2 or 3 down is no more sure to be seen: the start spiral's next turn under its steps, killed so, and walls broken
  // in the spiral). A cell picked again and again with nothing new seen: its group dead.
  const near = (cx: number, cy: number, cz: number): boolean => Math.abs(cx - target.x) <= 1 && cy >= target.y - 1 && cy <= target.y + 2 && Math.abs(cz - target.z) <= 1;
  m.lastTarget = pick.keys.filter((k) => {
    const c = map.decode(k);
    return near(c.x, c.y, c.z);
  });
  m.samePick = m.lastPick === pick.nodeKey ? m.samePick + 1 : 0;
  m.lastPick = pick.nodeKey;
  if (m.samePick >= SAME_PICKS) {
    for (const k of pick.keys) map.dead.add(k);
    m.samePick = 0;
    return undefined;
  }
  // 14x2: two stands in turn, the look from each showing nothing new (the drill's fix arms on z14d-s4's copy: to and fro
  // between (-12892, 36, -6532) and (-12896, 36, -6532), 304 and 357 of their step lines there, 8 to 13 minutes): a stand
  // gone to SWING_PICKS - 1 times with the map grown by fewer than SWING_NEW cells since the first is left, not its frontier
  // (the group goes to the pathfinder's way from another stand: a group of 89 cells left so sent the final drill's third
  // under rep east into the sea). Only the visits count (a version that counted picks left groups of 106 and 70 cells after
  // walks to them that failed).
  if (strongholdReachKnobs.swing) {
    const was = m.swings.get(pick.nodeKey);
    if (was && was.count >= SWING_PICKS - 1 && map.seen.size < was.seen + SWING_NEW) {
      m.nodeFails.set(pick.nodeKey, NODE_FAILS);
      m.reachFails.set(`${target.x},${target.y},${target.z}`, REACH_FAILS);
      m.swings.delete(pick.nodeKey);
      step(`${fmt(target)} gone to ${was.count} times with nothing new seen from it (${pick.what}): that stand left, its frontier to another way`);
      return undefined;
    }
  }
  const visited = (): void => {
    if (!strongholdReachKnobs.swing) return;
    const was = m.swings.get(pick.nodeKey);
    const grown = !was || map.seen.size >= was.seen + SWING_NEW;
    m.swings.set(pick.nodeKey, grown ? { count: 1, seen: map.seen.size } : { count: was.count + 1, seen: was.seen });
  };
  const way = wayTo(nodes, pick.nodeKey);
  // The swim only for a way into water the eyes go under, from a dry start, the water ahead 2 cells or more (from the
  // water's edge itself every way began wet: the flooded drill's arm sent dry targets behind it to goTo's swim, "cannot
  // swim there", ten times): else the walk, which wades and climbs out itself.
  const under = way.findIndex((n) => n.under > 0);
  const firstUnder = under > 0 && way[0].wetCells === 0 && way.slice(under).filter((n) => n.under > 0).length >= 2 ? under : -1;
  // door2: a wooden door is gone into, not up to: the walk opens it, and the next look is from its doorway.
  const into = pick.door && firstUnder < 0 ? handDoorAt(bot, map, m, pick.door) : null;
  const there = (): boolean => Math.hypot(bot.entity.position.x - target.x - 0.5, bot.entity.position.y - target.y, bot.entity.position.z - target.z - 0.5) <= 2.5;
  const timeoutMs = Math.max(8000, Math.min(deadline - Date.now() - 1000, 12_000 + target.cost * 1000, 60_000));
  try {
    if (firstUnder >= 0) {
      // Through water the eyes are in: to its edge on foot, then the swim with its air (doors carried for breaths).
      const edge = way[Math.max(0, firstUnder - 1)];
      if (Math.hypot(bot.entity.position.x - edge.x - 0.5, bot.entity.position.y - edge.y, bot.entity.position.z - edge.z - 0.5) > 1.5) {
        await floorWatch(ctx, m, (w) => insideWalk(w, (c) => goTo(c, { x: edge.x + 0.5, y: edge.y, z: edge.z + 0.5 }, { range: 1, timeoutMs, bridges: false, boat: false })));
      }
      step(`into the water at ${fmt(edge)}: a swim of ${way.length - firstUnder} cells to ${fmt(target)} (${pick.what})`);
      await floorWatch(ctx, m, (w) => insideWalk(w, (c) => goTo(c, { x: target.x + 0.5, y: target.y, z: target.z + 0.5 }, { range: 1, timeoutMs, underWater: "swim", bridges: false, boat: false })));
    } else {
      const to = into ?? target;
      await floorWatch(ctx, m, (w) => insideWalk(w, (c) => goTo(c, { x: to.x + 0.5, y: to.y, z: to.z + 0.5 }, { range: into ? DOORWAY_RANGE : 1, timeoutMs, bridges: false, boat: false })));
    }
    map.visited.push({ x: target.x, y: target.y, z: target.z });
    visited();
    m.walkFails = 0;
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    if (there()) {
      map.visited.push({ x: target.x, y: target.y, z: target.z });
      visited();
    }
    else if (into) {
      // The doorway not got into and the bot not by it: the door to the pickaxe, by the walk to the stand beside it.
      m.doorsShut.add(doorKey(into));
      step(`into the doorway at ${fmt(into)}: ${error.code}: ${error.message.slice(0, 100)}`);
      return undefined;
    } else {
      m.lastTarget = undefined;
      map.failed.push({ x: target.x, y: target.y, z: target.z });
      m.nodeFails.set(pick.nodeKey, (m.nodeFails.get(pick.nodeKey) ?? 0) + 1);
      m.walkFails++;
      // 14x3: a swim stuck: where (the next walks through there are left after STUCK_TIMES).
      // (Not only the explorer's own swim: goTo's swim after a walk "and swimming: ..." as well: the second version's drill
      // stuck so twice at (-12954.2, 30, -6481.3) and noted nothing.)
      if (strongholdReachKnobs.stuckWater && /swimming to .*stuck|stuck at .*swim|cannot swim/.test(error.message)) {
        const p = bot.entity.position;
        const near = m.stuckAt.find((b) => Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) <= STUCK_NEAR);
        if (near) near.n++;
        else m.stuckAt.push({ x: p.x, y: p.y, z: p.z, n: 1 });
        if (near && near.n === STUCK_TIMES) step(`swims stuck ${near.n} times at ${fmt(near)}: no way through there`);
      }
      step(`to ${fmt(target)} (${pick.what}, ${Math.round(target.cost)} by the way seen): ${error.code}: ${error.message.slice(0, 100)}`);
      if (m.walkFails >= WALK_FAILS) {
        // 14x2: no stop while frontier is left: the walks' failed stands are left to the pathfinder's way (the reach).
        if (!strongholdReachKnobs.on) return `${m.walkFails} walks in a row in the stronghold failed: ${error.message.slice(0, 160)}`;
        step(`${m.walkFails} walks in a row in the stronghold failed (${error.message.slice(0, 100)}): their stands left to the pathfinder's way`);
        m.walkFails = 0;
      }
      return undefined;
    }
  }
  if (pick.door) {
    const door = pick.door;
    m.doors.add(`${door.x},${door.y},${door.z}`);
    if (into && inDoorway(bot, into)) {
      wentInto(bot, map, m, into);
      step(`a door in the way at ${fmt(door)} opened`);
      return undefined;
    }
    if (into) {
      m.doorsShut.add(doorKey(into));
      step(`the walk did not get into the doorway at ${fmt(into)}, now at ${fmt(here(bot))}: the door dug`);
    }
    try {
      await mine(ctx, new Vec3(door.x, door.y, door.z), { allowNoDrop: true, pickUp: false });
      opened(bot, map, [door, { x: door.x, y: door.y + 1, z: door.z }]);
      step(`a door in the way at ${fmt(door)} broken`);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      step(`the door at ${fmt(door)}: ${error.message.slice(0, 120)}`);
    }
  }
  return undefined;
}

/** door2: a walk into a doorway ends in the door's own cell. */
const DOORWAY_RANGE = 0.4;
const DOORWAY_MS = 10_000;

const doorKey = (lower: Vec3Like): string => `${lower.x},${lower.y},${lower.z}`;

/** door2: the lower half's cell of the door at `cell` that the search walks through (strongholdDoor.ts), or null: no such door. */
function handDoorAt(bot: Bot, map: CaveMap | undefined, m: StrongholdMemory, cell: Vec3Like): Vec3Like | null {
  const nameAt = (x: number, y: number, z: number): string | undefined => cellInfo(bot, x, y, z)?.name;
  const lower = woodenDoorAt(nameAt, cell);
  if (!lower || m.doorsShut.has(doorKey(lower))) return null;
  const opened = m.doorsOpened.has(doorKey(lower));
  return doorway(nameAt, (x, y, z) => !opened && map?.stateAt(x, y, z) === WATER, lower);
}

/** door2: whether the bot stands in the door's cell. */
function inDoorway(bot: Bot, lower: Vec3Like): boolean {
  const p = bot.entity.position;
  return Math.floor(p.x) === lower.x && Math.floor(p.z) === lower.z && Math.abs(p.y - lower.y) < 1;
}

/** door2: the bot is in the doorway: a way on the map from now on. */
function wentInto(bot: Bot, map: CaveMap | undefined, m: StrongholdMemory, lower: Vec3Like): void {
  m.doorsOpened.add(doorKey(lower));
  if (map) opened(bot, map, [lower, { x: lower.x, y: lower.y + 1, z: lower.z }]);
}

/**
 * 14x2: a step of a tunnel toward `to` (a frontier's nearest cell no way goes to, or the frames), as a player digs one:
 * up a pillar step (the block over the head dug), down a stair step, or across: the head's and the feet's cells ahead dug
 * (the stronghold's own blocks, iron doors and bars as rock; door2: a wooden door gone into), a block under the next cell
 * if it has no floor, then the step.
 * mine's own refusals hold (lava touching, water let in). True when the bot moved.
 */
async function tunnelToward(ctx: ActionContext, m: StrongholdMemory, to: Vec3Like, step: (line: string) => void): Promise<boolean> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  const dx = to.x - feet.x;
  const dy = to.y - feet.y;
  const dz = to.z - feet.z;
  const before = bot.entity.position.clone();
  // 14x3: a step that took the bot no nearer the target is none (14x2's v5 run: three steps toward (-12891, 36, -6516)
  // left it 2 to 3 further off, z -6526 to -6529, and counted as moved).
  const off = (p: Vec3Like): number => Math.hypot(p.x - (to.x + 0.5), p.y - to.y, p.z - (to.z + 0.5));
  const before0 = off(before);
  const moved = (): boolean => bot.entity.position.distanceTo(before) >= 0.7 && (!strongholdReachKnobs.tunnelKeep || off(bot.entity.position) <= before0 - 0.5);
  try {
    if (dy >= 2 && Math.abs(dy) >= Math.max(Math.abs(dx), Math.abs(dz))) {
      await pillar(ctx, 1, { digCaps: true });
    } else if (dy <= -2 && Math.abs(dy) >= Math.max(Math.abs(dx), Math.abs(dz))) {
      const way = Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? "east" : "west") : dz >= 0 ? "south" : "north";
      await digDown(ctx, feet.y - 1, { direction: way, maxSteps: 1, sealFaces: STAIR_SEAL_FACES });
    } else {
      const d = Math.abs(dx) >= Math.abs(dz) ? new Vec3(Math.sign(dx) || 1, 0, 0) : new Vec3(0, 0, Math.sign(dz) || 1);
      const next = feet.plus(d);
      const door = handDoorAt(bot, m.map, m, next) ?? handDoorAt(bot, m.map, m, next.offset(0, 1, 0));
      if (!door || !(await intoDoorway(ctx, m, door, step))) {
        for (const cell of [next.offset(0, 1, 0), next]) {
          const name = bot.blockAt(cell)?.name;
          if (name && name !== "air" && name !== "cave_air" && !/water/.test(name)) await mine(ctx, cell, { allowNoDrop: true, pickUp: false });
        }
        await goTo(ctx, { x: next.x + 0.5, y: next.y, z: next.z + 0.5 }, { range: 0.4, timeoutMs: 10_000, bridges: false, boat: false });
      }
    }
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    step(`a tunnel toward ${fmt(to)} from ${fmt(here(bot))}: ${error.code}: ${error.message.slice(0, 120)}${moved() ? "" : "; that way left"}`);
    return moved();
  }
  step(`no way seen or found to ${fmt(to)}: a tunnel toward it, now at ${fmt(here(bot))}`);
  return moved();
}

// ---- 15j: on its floor ------------------------------------------------------------------------------------------

/** The world's cells for the inside test round the bot (what the bot sees of its own floor, roof and walls). */
function worldCell(bot: Bot): InsideCell {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, open: b.boundingBox === "empty" } : null;
  };
}

/** The feet's cell (a slab's own when on one). */
function botFeet(bot: Bot): Vec3Like {
  const p = bot.entity.position;
  return { x: Math.floor(p.x), y: Math.floor(p.y + 0.01), z: Math.floor(p.z) };
}

/** 15j: whether the bot stands on the stronghold's floor now (once its block is seen); when it does, when and where kept. */
function sampleFloor(bot: Bot, m: StrongholdMemory): boolean {
  if (!m.firstBlock || !bot.entity) return false;
  const cell = insideNear(worldCell(bot), botFeet(bot));
  if (!cell) return false;
  m.lastOnFloorAt = Date.now();
  m.lastInside = cell;
  if (m.inAt === undefined) m.inAt = Date.now() - m.startedAt;
  return true;
}

/** What a walk of the explorer stopped for: out of the stronghold (no floor of it under the feet, or no ceiling of it over the head) too long. */
const OFF_FLOOR = "out of the stronghold";

/**
 * 15j: an explorer's walk in the stronghold, cut once the bot has been off its floor for OFF_FLOOR_MS (a way through a
 * cave that goes on and on): a failed walk then, and the next round goes back in. Before it ever stood on its floor, as is.
 */
async function floorWatch<T>(ctx: ActionContext, m: StrongholdMemory, run: (c: ActionContext) => Promise<T>): Promise<T> {
  if (!strongholdReachKnobs.enterFirst || m.inAt === undefined) return run(ctx);
  const stop = new AbortController();
  const follow = (): void => stop.abort(ctx.signal.reason);
  if (ctx.signal.aborted) follow();
  ctx.signal.addEventListener("abort", follow, { once: true });
  let off = false;
  const timer = setInterval(() => {
    if (Date.now() - m.lastOnFloorAt <= OFF_FLOOR_MS) return;
    off = true;
    stop.abort(OFF_FLOOR);
  }, FLOOR_SAMPLE_MS);
  try {
    return await run({ ...ctx, signal: stop.signal });
  } catch (error) {
    if (off && !ctx.signal.aborted) throw new ActionError("unreachable", `${OFF_FLOOR} for ${Math.round(OFF_FLOOR_MS / 1000)} s on the way`);
    throw error;
  } finally {
    clearInterval(timer);
    ctx.signal.removeEventListener("abort", follow);
  }
}

/** 15j: the frontier groups cut to their cells beside a cell in it (insideFrontier); groups with none left out. */
function insideGroups(groups: readonly FrontierGroup[], map: CaveMap, here: Vec3Like, stateAt: StateAt, insideAt: (x: number, y: number, z: number) => boolean): FrontierGroup[] {
  const openAt = (x: number, y: number, z: number): boolean => {
    const st = stateAt(x, y, z);
    return st === FREE || st === WATER;
  };
  const out: FrontierGroup[] = [];
  for (const g of groups) {
    const keys = insideFrontier(g.keys, (k) => map.decode(k), openAt, insideAt);
    if (keys.length === 0) continue;
    if (keys.length === g.keys.length) {
      out.push(g);
      continue;
    }
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let minY = Infinity;
    let maxY = -Infinity;
    let nearest: Vec3Like = map.decode(keys[0]);
    let nearestD = Infinity;
    for (const k of keys) {
      const c = map.decode(k);
      sx += c.x;
      sy += c.y;
      sz += c.z;
      minY = Math.min(minY, c.y);
      maxY = Math.max(maxY, c.y);
      const d = Math.hypot(c.x + 0.5 - here.x, c.y + 0.5 - here.y, c.z + 0.5 - here.z);
      if (d < nearestD) {
        nearestD = d;
        nearest = c;
      }
    }
    const size = keys.length;
    out.push({ size, centre: { x: sx / size, y: sy / size, z: sz / size }, nearest, minY, maxY, keys });
  }
  return out;
}

/**
 * 15j: a stand in it to go to: the last one the bot stood on its floor at (the owner: "always go back to where he came upon
 * the stronghold"), else one the eyes have seen within ENTRY_NEAR of the bot or of its block seen first: its floor under,
 * the head's cell open, and over it its ceiling, or what the eyes have not seen yet (a corridor seen from above through
 * the hole dug in its roof: its ceiling's underside is out of sight from there; the bot's own look decides once there),
 * never the cave's rock or open space (on its roof); the nearest the bot, a ceiling seen first; none whose ways in failed
 * ENTRY_FAILS times. Only cells whose floor and head the eyes have seen: a version that also took cells by the blocks
 * the way in dug with their floor or head unseen sent the drill's bot on its roof over the start to cells in the spiral's
 * open middle, "no path" twice each, two minutes, and did not spare 14x's under drill a brick.
 */
function entryStand(m: StrongholdMemory, map: CaveMap, mapCell: InsideCell, pos: Vec3Like): Vec3Like | null {
  const failed = (c: Vec3Like): boolean => (m.entryFails.get(`${c.x},${c.y},${c.z}`) ?? 0) >= ENTRY_FAILS;
  if (m.lastInside && !failed(m.lastInside)) return m.lastInside;
  const looked = new Set<number>();
  let best: Vec3Like | null = null;
  let bestD = Infinity;
  const centres = [{ x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) }, ...(m.firstBlock ? [m.firstBlock.at] : [])];
  for (const o of centres) {
    for (let dx = -ENTRY_NEAR; dx <= ENTRY_NEAR; dx++) {
      for (let dy = -ENTRY_NEAR_Y; dy <= ENTRY_NEAR_Y; dy++) {
        for (let dz = -ENTRY_NEAR; dz <= ENTRY_NEAR; dz++) {
          const x = o.x + dx;
          const y = o.y + dy;
          const z = o.z + dz;
          const k = map.key(x, y, z);
          if (looked.has(k)) continue;
          looked.add(k);
          if (!mapCell(x, y, z)?.open || !mapCell(x, y + 1, z)?.open || !onItsFloor(mapCell, x, y, z)) continue;
          const roof = roofOver(mapCell, x, y, z);
          if (roof === false) continue;
          const c = { x, y, z };
          if (failed(c)) continue;
          const d = Math.hypot(x + 0.5 - pos.x, y - pos.y, z + 0.5 - pos.z) + (roof ? 0 : UNSEEN_CEILING);
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
      }
    }
  }
  return best;
}

/**
 * 15j (z15i-s11: its start's roof seen from the cave over it at 248.86 min, then the cave taken for it until a warden killed
 * the bot at 257.8; the owner, 2026-12-01: "build/dig in so that he stands on bricks as the floor in there"): into the
 * stronghold. A stand in it (entryStand) by the pathfinder's way (rock dug, its walls dear, REACH_WALL_COST); with none
 * seen, back to its block seen first and in through its block in reach there (digTarget, as from the stair; straight over
 * the head: the climb), the look through the hole next round; a way back that fails ANCHOR_FAILS times: a tunnel there.
 */
async function getIn(ctx: ActionContext, m: StrongholdMemory, map: CaveMap, mapCell: InsideCell, deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const pos = here(bot);
  const feetNow = botFeet(bot);
  const under = floorUnder(worldCell(bot), feetNow.x, feetNow.y, feetNow.z) ?? "nothing";
  // The owner: bricks under the feet and over the head; on its roof is not in it.
  const where = standKind(worldCell(bot), feetNow.x, feetNow.y, feetNow.z) === "roof" ? `on its roof (${under} under the feet, none of it over the head)` : `${under} under the feet`;
  const why = m.inAt === undefined ? `not in the stronghold yet at ${fmt(pos)} (${where})` : `out of the stronghold for ${Math.round((Date.now() - m.lastOnFloorAt) / 1000)} s at ${fmt(pos)} (${where})`;
  /** Said once for each way in (by its target, not the place and the seconds). */
  const say = (id: string, line: string): void => {
    if (m.backSaid === id) return;
    m.backSaid = id;
    step(line);
  };
  const stand = entryStand(m, map, mapCell, pos);
  if (stand) {
    const id = `${stand.x},${stand.y},${stand.z}`;
    const last = m.lastInside !== undefined && m.lastInside.x === stand.x && m.lastInside.y === stand.y && m.lastInside.z === stand.z;
    const off = Math.hypot(stand.x + 0.5 - pos.x, stand.y - pos.y, stand.z + 0.5 - pos.z);
    if (off <= 1.2) {
      // There, and not on its floor by the bot's own look (a block of it dug since, or the map's reading wrong): no way in.
      m.entryFails.set(id, ENTRY_FAILS);
      if (last) m.lastInside = undefined;
      return undefined;
    }
    say(id, `${why}: to ${fmt(stand)} on its floor${last ? ", where it last stood in it" : ""}`);
    const timeoutMs = Math.max(8000, Math.min(deadline - Date.now() - 1000, 15_000 + off * 3000, 90_000));
    try {
      await insideWalk(ctx, (c) => goTo(c, { x: stand.x + 0.5, y: stand.y, z: stand.z + 0.5 }, { range: 0.8, timeoutMs, bridges: false, boat: false }), REACH_WALL_COST);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      const n = (m.entryFails.get(id) ?? 0) + 1;
      m.entryFails.set(id, n);
      if (n >= ENTRY_FAILS && last) m.lastInside = undefined;
      step(`the way into it to ${fmt(stand)}: ${error.code}: ${error.message.slice(0, 120)}`);
    }
    return undefined;
  }
  // 16e (15j's open point 1; the owner, 2026-12-01: "Yes, through the first hole"): a hole the way in dug over the feet that opens
  // onto its inside (one of its floor's blocks gone, its own room over it, by what the eyes have seen): under it and up
  // through it, as climbIn climbs through its floor over the head, instead of more of its bricks dug round it (14x's under
  // drill: 23 to 31 of the five-way crossing's floor, wall and ledge bricks before a stand in it came in sight).
  if (strongholdReachKnobs.holeClimb && m.inDug.length > 0) {
    const holeLeft = (c: Vec3Like): boolean => (m.holeFails.get(`${c.x},${c.y},${c.z}`) ?? 0) >= HOLE_FAILS;
    const found = holeInto(mapCell, m.inDug, feetNow, holeLeft);
    if (found) {
      const { hole, name, stand: under } = found;
      const id = `${hole.x},${hole.y},${hole.z}`;
      const inColumn = (): boolean => {
        const f = botFeet(bot);
        return f.x === hole.x && f.z === hole.z && f.y < hole.y + 1;
      };
      if (!inColumn()) {
        say(`hole ${id}`, `${why}: a hole into it at ${fmt(hole)} (its ${name} dug, its room over it): under it at ${fmt(under)} to climb up through it`);
        try {
          await insideWalk(ctx, (c) => goTo(c, { x: under.x + 0.5, y: under.y, z: under.z + 0.5 }, { range: 0, timeoutMs: Math.max(8000, Math.min(deadline - Date.now() - 1000, 30_000)), bridges: false, boat: false }), REACH_WALL_COST);
        } catch (error) {
          if (!(error instanceof ActionError) || error.code === "aborted") throw error;
          m.holeFails.set(id, (m.holeFails.get(id) ?? 0) + 1);
          step(`under the hole into it at ${fmt(hole)}: ${error.code}: ${error.message.slice(0, 120)}`);
          return undefined;
        }
        if (!inColumn()) {
          m.holeFails.set(id, (m.holeFails.get(id) ?? 0) + 1);
          step(`under the hole into it at ${fmt(hole)}: the walk ended at ${fmt(here(bot))}, not in its column`);
          return undefined;
        }
      }
      m.climbTo = hole.y + 1;
      m.climbFails = 0;
      m.climbSides = 0;
      m.climbAvoid = [];
      m.climbHole = id;
      m.climbBrick = undefined;
      step(`the hole into it at ${fmt(hole)} over the head: up into the stronghold through it`);
      return climbIn(ctx, m, step);
    }
  }
  // None seen: where it came upon it, and in there.
  const first = m.firstBlock!.at;
  const brick = Math.hypot(first.x + 0.5 - pos.x, first.y - pos.y, first.z + 0.5 - pos.z) <= ANCHOR_NEAR ? digTarget(bot, m.climbLeft) : null;
  if (!brick) {
    const off = Math.hypot(first.x + 0.5 - pos.x, first.y + 0.5 - pos.y, first.z + 0.5 - pos.z);
    if (off > 2.5) {
      if (m.anchorFails >= ANCHOR_FAILS) {
        say(`tunnel ${fmt(first)}`, `${why}: a tunnel toward its block at ${fmt(first)}, where it came upon it`);
        if (!(await tunnelToward(ctx, m, first, step))) m.anchorFails = 0;
        return undefined;
      }
      say(`back ${fmt(first)}`, `${why}: back to its block at ${fmt(first)}, where it came upon it, to get in there`);
      const timeoutMs = Math.max(8000, Math.min(deadline - Date.now() - 1000, 15_000 + off * 3000, 120_000));
      try {
        await insideWalk(ctx, (c) => goTo(c, { x: first.x, y: first.y, z: first.z }, { range: 2, timeoutMs, bridges: false, boat: false }), REACH_WALL_COST);
        m.anchorFails = 0;
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        m.anchorFails++;
        step(`back to its block at ${fmt(first)}: ${error.code}: ${error.message.slice(0, 120)}`);
      }
      return undefined;
    }
    // Only the block under the feet in sight: a stair step down beside it, as from the surface.
    return stairStep(ctx, m, step);
  }
  m.digIns++;
  // Its block straight over the head (under its floor): dug and climbed through, as a player pillars up into it.
  const feet = bot.entity.position.floored();
  if (strongholdColumnKnobs.both && brick.at.x === feet.x && brick.at.z === feet.z && brick.at.y === feet.y + 2) {
    m.climbTo = brick.at.y + 1;
    m.climbFails = 0;
    m.climbSides = 0;
    m.climbAvoid = [];
    m.climbBrick = climbKey(brick.at);
    step(`${brick.name} over the head at ${fmt(brick.at)}: up into the stronghold through it`);
    return climbIn(ctx, m, step);
  }
  try {
    await mine(ctx, brick.at, { allowNoDrop: true, pickUp: false });
    opened(bot, map, [brick.at]);
    // 16e: what the way in dug, for a hole onto its inside to climb up through.
    m.inDug.push({ x: brick.at.x, y: brick.at.y, z: brick.at.z, name: brick.name });
    step(`into the stronghold: ${brick.name} at ${fmt(brick.at)} dug`);
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    step(`the dig into ${brick.name} at ${fmt(brick.at)}: ${error.message.slice(0, 120)}`);
  }
  return undefined;
}

/** 14x: blocks up in one call of the climb into the stronghold from under its floor (its floor dug, then up onto its level). */
const CLIMB_IN = 3;
const CLIMB_FAILS = 3;

/** 14x: the climb up through the stronghold's floor over the head (pillar.ts's steps, the floor's block dug), the feet onto its level. */
async function climbIn(ctx: ActionContext, m: StrongholdMemory, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const to = m.climbTo!;
  const feet = Math.floor(bot.entity.position.y + 0.01);
  if (feet >= to) {
    m.climbTo = undefined;
    m.climbHole = undefined;
    m.climbBrick = undefined;
    return undefined;
  }
  // 16e: a climb up through a hole goes on only from its column (a reflex took the bot off it: the way in looks again).
  if (m.climbHole) {
    const [hx, , hz] = m.climbHole.split(",").map(Number);
    if (Math.floor(bot.entity.position.x) !== hx || Math.floor(bot.entity.position.z) !== hz) {
      m.climbTo = undefined;
      m.climbHole = undefined;
      m.climbBrick = undefined;
      return undefined;
    }
  }
  try {
    const r = await pillar(ctx, Math.min(CLIMB_IN, to - feet), { digCaps: true });
    if (Math.floor(bot.entity.position.y + 0.01) >= to) {
      m.climbTo = undefined;
      m.climbHole = undefined;
      m.climbBrick = undefined;
    }
    step(`up into the stronghold: ${r.placed} up to ${fmt(here(bot))}${m.climbTo === undefined ? ", on its floor's level" : ""}`);
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    m.climbFails++;
    step(`up into the stronghold at ${fmt(here(bot))}: ${error.message.slice(0, 160)}`);
    // 23b: the block over the head the pillar's own rule refused (pillar.ts capDug names it), read again: a fact of the place.
    const capAt = (error.data.cap as { position?: Vec3Like } | undefined)?.position;
    const refused = capAt ? capRefusal((p) => bot.blockAt(p), new Vec3(capAt.x, capAt.y, capAt.z)) : null;
    // 23b, the owner's word (2026-12-08): a falling block on it sends the climb sideways first, up a column beside it.
    if (capAt && refused && /sits on it/.test(refused) && strongholdLoopKnobs.sideClimb && m.climbSides < SIDE_TURNS) {
      if (await sideClimb(ctx, m, to, capAt, refused, step)) return undefined;
    }
    // Left to the walks and digs as before after a few. 16e: a hole climbed through so is left (the way in digs on as 15j's).
    if (climbGivenUp(m.climbFails, refused)) {
      m.climbTo = undefined;
      if (m.climbHole) m.holeFails.set(m.climbHole, HOLE_FAILS);
      m.climbHole = undefined;
      // 23b (z23d): given up for good, the block chosen and the one refused, so no pass chooses the climb through it again
      // (its count set to 0 each time before) and no dig lets what sits on it fall.
      if (strongholdLoopKnobs.leaveColumn) {
        const left = [m.climbBrick, capAt ? climbKey(capAt) : undefined].filter((k): k is string => k !== undefined);
        for (const k of left) m.climbLeft.add(k);
        if (left.length > 0) step(`the climb up through (${left[0].split(",").join(", ")}) given up (${refused ?? `${m.climbFails} tries failed`}): neither climbed through nor dug from now on`);
      }
      m.climbBrick = undefined;
    }
  }
  return undefined;
}

/**
 * 23b: sideways from under a block over the head refused for what sits on it (the owner's word: build up a little further
 * over), as 21e's flooded climb goes sideways (floodClimb.ts sideways): each cell of the way dug as the pillar digs its caps
 * (mc.mine: its refusals, a pickaxe first), the walk onto its stand; the climb goes on from there, up through the stronghold's
 * block over there, and the column refused is left for the climb (and for a dig into it). False where no column goes.
 */
async function sideClimb(ctx: ActionContext, m: StrongholdMemory, to: number, capAt: Vec3Like, refused: string, step: (line: string) => void): Promise<boolean> {
  const { bot } = ctx;
  const from = bot.entity.position.floored();
  m.climbSides++;
  for (const c of [from, capAt]) if (!m.climbAvoid.some((a) => a.x === c.x && a.z === c.z)) m.climbAvoid.push({ x: c.x, z: c.z });
  const { ways, refused: notThere } = sideClimbWays((p) => bot.blockAt(p), bot.entity.position, to, m.climbAvoid);
  const cap = new Vec3(capAt.x, capAt.y, capAt.z);
  for (const { way, brick } of ways) {
    try {
      for (const cell of way.dig) {
        throwIfAborted(ctx);
        if (bot.blockAt(cell)?.boundingBox === "empty") continue;
        await mine(ctx, cell, { allowNoDrop: !/_ore$|^ancient_debris$/.test(bot.blockAt(cell)?.name ?? ""), pickUp: false });
      }
      await runGoal(ctx, new goals.GoalBlock(way.stand.x, way.stand.y, way.stand.z), 8000, `sideways to ${fmt(way.stand)} for the climb up into the stronghold`);
    } catch (error) {
      if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
      notThere.push(`${way.steps} ${sideWord(way.dir)}: ${(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
      continue;
    }
    if (bot.entity.position.floored().distanceTo(way.stand) > 0.5) {
      notThere.push(`${way.steps} ${sideWord(way.dir)}: not at ${fmt(way.stand)} after the walk`);
      continue;
    }
    if (strongholdLoopKnobs.leaveColumn) for (const k of [m.climbBrick, climbKey(cap)]) if (k) m.climbLeft.add(k);
    if (m.climbHole) m.holeFails.set(m.climbHole, HOLE_FAILS);
    m.climbHole = undefined;
    m.climbFails = 0;
    m.climbBrick = climbKey(brick);
    step(`the block over the head at ${fmt(cap)} refused (${refused}): ${way.steps} sideways ${sideWord(way.dir)} to ${fmt(way.stand)}, up into the stronghold there through ${bot.blockAt(brick)?.name ?? "its block"} at ${fmt(brick)}`);
    return true;
  }
  step(`the block over the head at ${fmt(cap)} refused (${refused}): no column beside it to climb up in instead (${notThere.length > 0 ? notThere.slice(0, 3).join("; ") : "no side open at the feet"})`);
  return false;
}

/** What silverfish seen or heard weigh for a stand near them, and how near counts. */
const FISH_WEIGHT = 40;
const FISH_REACH = 32;
/** Silverfish this near a wall the search broke are its own (infested bricks), no lead. */
const FISH_FROM_BREAK = 12;

/**
 * Silverfish seen (the vanilla sight) or heard in the last 15 s: where they are (heard: its compass direction and rough
 * distance, above or below), as a lead to the portal room (its spawner spawns them only with a player within 16; the
 * stronghold's other silverfish hide in its infested bricks until one is broken). Null when none.
 */
function silverfishLead(bot: Bot, broken: readonly Vec3Like[] = []): { at: Vec3Like; words: string } | null {
  const p = bot.entity.position;
  // Not those out of the walls it broke itself (their infested bricks, and the ones they wake 10 round): the drill's arm
  // heard "silverfish south, about 5 off" after each break and broke the next wall toward them.
  const byBreak = (q: Vec3Like, within: number): boolean => broken.some((b) => Math.hypot(b.x - q.x, b.y - q.y, b.z - q.z) <= within);
  const seen = perceivedNearbyEntities(bot, { kind: "hostile", maxDistance: 40 }).filter((e) => e.name === "silverfish" && !byBreak(e.position, FISH_FROM_BREAK));
  if (seen.length > 0) {
    const off = (q: Vec3Like): number => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    const e = seen.reduce((a, b) => (off(a.position) <= off(b.position) ? a : b));
    return { at: { x: e.position.x, y: e.position.y, z: e.position.z }, words: `seen at ${fmt(e.position)}` };
  }
  const heard = heardSounds(bot, 15_000).filter((h) => h.what === "silverfish" && h.direction !== "here");
  if (heard.length === 0 || byBreak(p, FISH_FROM_BREAK + 6)) return null;
  const h = heard[0];
  const v = compassVector(h.direction);
  if (!v) return null;
  const dy = h.height === "above" ? 6 : h.height === "below" ? -6 : 0;
  return { at: { x: p.x + v.x * h.distance, y: p.y + dy, z: p.z + v.z * h.distance }, words: `heard ${h.direction}${h.height ? ` ${h.height}` : ""}, about ${h.distance} off` };
}

/**
 * Cells the search broke open (a door, a wall's column) marked free in its map: the map keeps a cell once seen solid (a
 * ray grazing a shape), so the way through stayed shut to the walk (the drill's arm broke the one brick to the stronghold's
 * other 2,442 cells, "behind it open", and its walk never went through).
 */
function opened(bot: Bot, map: CaveMap, cells: Vec3Like[]): void {
  for (const c of cells) {
    const name = bot.blockAt(new Vec3(c.x, c.y, c.z))?.name;
    // A door's upper half goes with its lower (its block update can come a tick after the dig's end: the drill's iron
    // door at (5635, 6, 762), its upper half still standing in the map, the way through it shut).
    if (name === "air" || name === "cave_air" || name === "oak_door" || name === "iron_door") map.seen.set(map.key(c.x, c.y, c.z), FREE);
  }
}

/** Walls broken through in one search at most (a column of bricks each: feet and head). */
const WALL_ROCK_SPAN = 6;
const THROUGH_BONUS = 60;
const WALL_BREAKS = 24;

/**
 * The wall to break through when every way seen is walked: a column of the stronghold's own bricks (the feet's and the
 * head's cell) beside a cell the walk reaches, the unseen behind it; weighed by the pie chart's lead (its spawners and
 * chests through the walls: the portal room has a spawner), then away from the middle of what was walked (the
 * stronghold's rest lies beyond it), then near. Pure but for the blocks' names; null when there is none.
 */
function wallToBreak(bot: Bot, map: CaveMap, nodes: Map<number, WalkNode>, origin: { x: number; z: number }, m: StrongholdMemory, lead: { x: number; z: number; sector: string } | null, fish: { at: Vec3Like; words: string } | null): { node: WalkNode; feet: Vec3Like; head: Vec3Like; dx: number; dz: number; why: string } | null {
  const walked = map.visited;
  const cx = walked.reduce((a, v) => a + v.x, 0) / Math.max(1, walked.length);
  const cz = walked.reduce((a, v) => a + v.z, 0) / Math.max(1, walked.length);
  const brick = (x: number, y: number, z: number): boolean => {
    if (map.stateAt(x, y, z) !== SOLID) return false;
    const name = bot.blockAt(new Vec3(x, y, z))?.name;
    return !!name && STRONGHOLD_BLOCKS.has(name) && !/slab|stairs|bars|door|frame/.test(name);
  };
  let best: { node: WalkNode; feet: Vec3Like; head: Vec3Like; dx: number; dz: number; why: string; score: number } | null = null;
  for (const n of nodes.values()) {
    if (n.under > 0 || n.wetCells > 0) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const fx = n.x + dx;
      const fz = n.z + dz;
      if (m.walls.has(`${fx},${n.y},${fz}`)) continue;
      // Rock found behind this wall near here before: its next columns that way are rock too (the drill's first arm broke
      // seven columns of one corridor's wall into the rock beside it).
      if (m.wallTries.some((t) => t.rock && t.dx === dx && t.dz === dz && (dx !== 0 ? t.x === fx && Math.abs(t.z - fz) <= WALL_ROCK_SPAN : t.z === fz && Math.abs(t.x - fx) <= WALL_ROCK_SPAN) && Math.abs(t.y - n.y) <= 3)) continue;
      if (!brick(fx, n.y, fz) || !brick(fx, n.y + 1, fz)) continue;
      if (map.stateAt(fx + dx, n.y, fz + dz) !== 0 || map.stateAt(fx + dx, n.y + 1, fz + dz) !== 0) continue;
      const out = Math.hypot(n.x - cx, n.z - cz) || 1;
      const away = ((n.x - cx) * dx + (n.z - cz) * dz) / out;
      const toLead = lead ? dx * lead.x + dz * lead.z : 0;
      // Toward silverfish (seen or heard) before all: near them, and the way through facing them.
      const fd = fish ? Math.hypot(fish.at.x - fx - 0.5, (fish.at.y - n.y) * 1.5, fish.at.z - fz - 0.5) : Infinity;
      const toFish = fish ? (dx * (fish.at.x - n.x - 0.5) + dz * (fish.at.z - n.z - 0.5)) / (Math.hypot(fish.at.x - n.x - 0.5, fish.at.z - n.z - 0.5) || 1) : 0;
      // On through a wall two thick: the hole broken last with more of its bricks behind, the same way.
      const onThrough = m.wallTries.some((t) => !t.rock && t.x === n.x && t.y === n.y && t.z === n.z && t.dx === dx && t.dz === dz) ? THROUGH_BONUS : 0;
      const score = 3 * LEAD_WEIGHT * toLead + 10 * away - 0.3 * n.cost + onThrough + (fish ? FISH_WEIGHT * (toFish + Math.max(0, 1 - fd / FISH_REACH)) : 0);
      if (!best || score > best.score) {
        const way = dx === 1 ? "east" : dx === -1 ? "west" : dz === 1 ? "south" : "north";
        best = { node: n, feet: { x: fx, y: n.y, z: fz }, head: { x: fx, y: n.y + 1, z: fz }, dx, dz, why: `${way}${fish ? `, toward the silverfish ${fish.words}` : lead ? `, the pie chart's most ${lead.sector}` : ", away from what was walked"}`, score };
      }
    }
  }
  return best ? { node: best.node, feet: best.feet, head: best.head, dx: best.dx, dz: best.dz, why: best.why } : null;
}

/** Climbed by the walk (a library's ladders between its floors). */
const CLIMBABLE: ReadonlySet<string> = new Set(["ladder", "vine"]);

/** The same frontier's cell picked this many times in a row: its group given up (series A's first arm: 2,000 rounds in 23 s, the bot standing on the cell). */
const SAME_PICKS = 4;

/** A frontier left after this many failed walks to the cell beside it (a mob in the way once is no reason). */
const NODE_FAILS = 2;
/** What a door that shuts a way weighs as a frontier: as a group of so many unseen cells. */
const DOOR_SIZE = 12;

/** Whether a seen cell holds a low block (its top at half height or under: a bottom slab, the spiral stair's steps). */
function lowCell(bot: Bot, x: number, y: number, z: number): boolean {
  const c = cellInfo(bot, x, y, z);
  if (!c || c.full || !c.boxes || c.boxes.length === 0) return false;
  return c.boxes.every((b) => b[4] <= 0.5 + 1e-6);
}

/** The feet's cell for the walk: the cell the feet are in (a low block's own when on one), or the one over a solid it is in. */
function feetCell(bot: Bot, stateAt: StateAt, lowAt: LowAt): Vec3Like {
  const p = bot.entity.position;
  const x = Math.floor(p.x);
  const y = Math.floor(p.y + 0.01);
  const z = Math.floor(p.z);
  if (stateAt(x, y, z) === SOLID && !lowAt(x, y, z)) return { x, y: y + 1, z };
  return { x, y, z };
}

/** The cells in a row the walk may take with the eyes under water: the air left (with a door carried, more: its breaths). */
function underBudget(bot: Bot): number {
  const doors = bot.inventory.items().some((i) => /_door$/.test(i.name) && i.name !== "iron_door");
  const base = doors ? 24 : 14;
  const eyes = bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored());
  if (!eyes || !/water|bubble/.test(eyes.name)) return base;
  const air = bot.oxygenLevel ?? 20;
  return Math.max(0, Math.floor((base * air) / 20) - 2);
}

/**
 * The doors that shut a way: a door (its lower half) the eyes have seen (a solid cell of the map that holds one) beside
 * a cell the walk reaches, and on its other side a cell the walk does not reach (unseen, or open but cut off), not tried
 * before; each with that cell. Not only those in sight now: at the drill's site the iron door at (5621, 6, 762), seen on
 * an earlier walk, was out of sight when the ways ran out, and walls were broken instead. door2: a wooden one is gone into
 * (the walk opens it) and is a way of the walk's from then on, an iron one is dug.
 */
function doorsBeside(bot: Bot, map: CaveMap, nodes: Map<number, WalkNode>, origin: { x: number; z: number }, m: StrongholdMemory): Array<{ door: Vec3Like; node: WalkNode; nodeKey: number }> {
  const out: Array<{ door: Vec3Like; node: WalkNode; nodeKey: number }> = [];
  const taken = new Set<string>();
  const isDoor = (x: number, y: number, z: number): string | null => {
    const name = cellInfo(bot, x, y, z)?.name;
    return name === "oak_door" || name === "iron_door" ? name : null;
  };
  for (const [k, node] of nodes) {
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      // The door beside the node, its lower half at the node's height or the one over (a half step).
      for (const dy of [0, 1]) {
        const x = node.x - sx;
        const y = node.y + dy;
        const z = node.z - sz;
        if (map.stateAt(x, y, z) !== SOLID) continue;
        const name = isDoor(x, y, z);
        if (!name || isDoor(x, y - 1, z) === name) continue;
        const id = `${x},${y},${z}`;
        // (The upper half of one broken is taken again only if it still stands: mine finds the air and goes on.)
        if (taken.has(id) || m.doors.has(id)) continue;
        // The far side not reached by the walk (unseen, or seen through another opening but cut off by the door).
        if (nodes.has(walkKey(x - sx, y, z - sz, origin.x, origin.z))) continue;
        const far = map.stateAt(x - sx, y, z - sz);
        if (far !== 0 && far !== FREE) continue;
        taken.add(id);
        out.push({ door: { x, y, z }, node, nodeKey: k });
      }
    }
  }
  return out;
}

/**
 * The stronghold block to dig into from the stair: one in sight within 4, never the one under the feet (the start's
 * staircase is open 9 deep down its middle), the lowest beside the feet's column first, then the nearest. 23b: never one
 * whose climb was given up (`left`: what sits on it falls when it is dug).
 */
function digTarget(bot: Bot, left: ReadonlySet<string> = new Set()): { name: string; at: Vec3Like } | null {
  const eye = eyePosition(bot);
  const feet = bot.entity.position.floored();
  const sighted = inSightOnly(perceptionOf(bot));
  let best: { name: string; at: Vec3Like; score: number } | null = null;
  for (let dx = -4; dx <= 4; dx++) {
    for (let dy = -4; dy <= 3; dy++) {
      for (let dz = -4; dz <= 4; dz++) {
        if (dx === 0 && dz === 0 && dy < 0) continue;
        const cell = feet.offset(dx, dy, dz);
        const name = bot.blockAt(cell)?.name;
        if (!name || !STRONGHOLD_BLOCKS.has(name) || name === "end_portal_frame") continue;
        if (!climbOpen(left, cell)) continue;
        const d = cell.offset(0.5, 0.5, 0.5).distanceTo(eye);
        if (d > 4.5) continue;
        if (sighted && !blockInSight(bot, cell, eye, 5)) continue;
        // Beside the feet's column and low: a hole there shows the inside without a drop under the bot.
        const score = d + (Math.abs(dx) + Math.abs(dz) === 1 ? -2 : 0) + Math.max(0, dy) * 0.5;
        if (!best || score < best.score) best = { name, at: { x: cell.x, y: cell.y, z: cell.z }, score };
      }
    }
  }
  return best ? { name: best.name, at: best.at } : null;
}

/** The flee reflex's creeper range and a block more: no stand and a dear step within it. */
const CREEPER_KEEP = 7;
/**
 * creep1 (docs/phases/creep1.md): what a cell within CREEPER_KEEP of a creeper adds to a walk inside, dear and never forbidden. The
 * pathfinder asks for it for each cell a move takes (three times a step forward or up, four a diagonal, five or six a diagonal up)
 * and drops a move that costs more than 100: 12e's 40 shut every step within 7 blocks of a creeper, through walls too ("the
 * pathfinder found no move from here", some 45 walks in 30 s from a doorway with a creeper 4 off behind a wall). At 10 the dearest
 * move is at 63, and a web cut on the way (44 more with a sword, INSIDE_DIG_COST) still fits; a step costs 30 more, so a way round
 * is taken while it is not some 30 steps longer for each step it saves. Knob creeperWayKnobs.stepCost (CREEP1=off: 40).
 */
export const creeperWayKnobs = { stepCost: ["off", "line"].includes((process.env.CREEP1 ?? "").trim().toLowerCase()) ? 40 : 10 };
/** 12e, creep1: the rule of the walks' steps (the pathfinder's exclusionAreasStep) for the creepers at `creepers`. */
export function creeperStep(creepers: readonly Vec3[]): (block: { position?: Vec3 }) => number {
  return (block) => (block.position && creepers.some((c) => c.distanceTo(block.position!) <= CREEPER_KEEP) ? creeperWayKnobs.stepCost : 0);
}
/** A frontier's cell within CREEPER_KEEP of a creeper the body knows weighs this much less. */
const CREEPER_STAND_COST = 80;

/** The creepers the body knows within 24 (the reflexes' own knowledge: the flee is theirs). */
function creepersNear(bot: Bot): Vec3[] {
  const here = bot.entity.position;
  return Object.values(bot.entities)
    .filter((e) => e.name === "creeper" && e.position && e.position.distanceTo(here) <= 24)
    .map((e) => e.position.clone());
}

/** A dig of rock on a walk inside costs this (a tunnel of its own only where no way is open); the stronghold's own blocks are not dug at all. */
const INSIDE_DIG_COST = 20;
const INSIDE_PLACE_COST = 8;
/**
 * Of its own blocks a walk inside may take a door and a cobweb (a way shut by one block), never its walls. An iron door
 * too: a fifth of a stronghold's doorways are iron doors (the game's rule for its small doors), the walks take one
 * for a wall, and gone round they shut off much of it (the fresh drill's third arm: 55 places walked, then only ways
 * behind doors left). A wooden one the walks open (doorWalk.ts): none is dug for a way.
 */
const INSIDE_PASSABLE = new Set(["oak_door", "iron_door", "cobweb"]);
const NO_DIG = 1000;

/**
 * The walks inside the stronghold (the owner, 2026-11-27: "walk through the stronghold, no digging of passages over
 * it"; z11f-s5r2 dug its own tunnels along and above the corridors for minutes): its corridors, stairs and rooms as
 * they are, its walls never dug, rock only where no open way goes (a dear dig), a door or a cobweb in the way taken.
 */
async function insideWalk<T>(ctx: ActionContext, run: (c: ActionContext) => Promise<T>, wallCost = NO_DIG): Promise<T> {
  const movements = ctx.bot.pathfinder.movements as unknown as { exclusionAreasBreak: Array<(block: { name?: string }) => number>; exclusionAreasStep: Array<(block: { position?: Vec3 }) => number>; digCost: number; placeCost: number };
  const walls = (block: { name?: string }): number => (block.name && STRONGHOLD_BLOCKS.has(block.name) && !INSIDE_PASSABLE.has(block.name) ? wallCost : 0);
  // Round a creeper where it is now (the flee reflex runs from one within 6, in sight or not: the drill's walks went
  // back to the same one 77 times in 15 minutes); no memory of it, only the walk's own way.
  const creepers = creepersNear(ctx.bot);
  const nearCreeper = creeperStep(creepers);
  const digCost = movements.digCost;
  const placeCost = movements.placeCost;
  movements.exclusionAreasBreak.push(walls);
  if (creepers.length > 0) movements.exclusionAreasStep.push(nearCreeper);
  movements.digCost = Math.max(digCost, INSIDE_DIG_COST);
  movements.placeCost = Math.max(placeCost, INSIDE_PLACE_COST);
  try {
    return await run(ctx);
  } finally {
    const k = movements.exclusionAreasBreak.indexOf(walls);
    if (k >= 0) movements.exclusionAreasBreak.splice(k, 1);
    const c = movements.exclusionAreasStep.indexOf(nearCreeper);
    if (c >= 0) movements.exclusionAreasStep.splice(c, 1);
    movements.digCost = digCost;
    movements.placeCost = placeCost;
  }
}

/** door2: into a wooden door's doorway, the door opened by the walk (doorWalk.ts); false when the bot does not get there (then it is dug). */
async function intoDoorway(ctx: ActionContext, m: StrongholdMemory, lower: Vec3Like, step: (line: string) => void): Promise<boolean> {
  try {
    await insideWalk(ctx, (c) => goTo(c, { x: lower.x + 0.5, y: lower.y, z: lower.z + 0.5 }, { range: DOORWAY_RANGE, timeoutMs: DOORWAY_MS, bridges: false, boat: false }));
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    step(`into the doorway at ${fmt(lower)}: ${error.code}: ${error.message.slice(0, 100)}`);
  }
  if (!inDoorway(ctx.bot, lower)) {
    m.doorsShut.add(doorKey(lower));
    return false;
  }
  wentInto(ctx.bot, m.map, m, lower);
  step(`a door in the way at ${fmt(lower)} opened`);
  return true;
}

/** Frames in sight: to a stand beside them (a seen floor within BESIDE_FRAMES of a frame), then the room is reached. */
async function besideFrames(ctx: ActionContext, m: StrongholdMemory, frames: Vec3Like[], deadline: number, step: (line: string) => void): Promise<string | undefined> {
  const { bot } = ctx;
  const nearest = (): number => Math.min(...frames.map((f) => Math.hypot(bot.entity.position.x - f.x - 0.5, bot.entity.position.y - f.y, bot.entity.position.z - f.z - 0.5)));
  if (nearest() <= BESIDE_FRAMES + 1) {
    m.portalRoom = { frames, afterMs: Date.now() - m.startedAt };
    step(`the portal room: ${frames.length} frames in sight, ${Math.round(m.portalRoom.afterMs / 1000)} s into the search`);
    return undefined;
  }
  const f = frames.reduce((a, b) => (Math.hypot(a.x - bot.entity.position.x, a.y - bot.entity.position.y, a.z - bot.entity.position.z) <= Math.hypot(b.x - bot.entity.position.x, b.y - bot.entity.position.y, b.z - bot.entity.position.z) ? a : b));
  const timeoutMs = Math.max(8000, Math.min(deadline - Date.now() - 1000, 60_000));
  try {
    // 14x2: after failed walks, its walls dear but not shut (the frames in sight: through what stands between).
    const wallCost = strongholdReachKnobs.on && m.walkFails >= FRAMES_WALL_AFTER ? REACH_WALL_COST : NO_DIG;
    await insideWalk(ctx, (c) => goTo(c, { x: f.x, y: f.y, z: f.z }, { range: BESIDE_FRAMES, timeoutMs, bridges: false, boat: false }), wallCost);
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    m.walkFails++;
    step(`to the frames at ${fmt(f)}: ${error.message.slice(0, 120)}`);
    if (m.walkFails >= WALK_FAILS) {
      if (!strongholdReachKnobs.on) return `the frames are in sight at ${fmt(f)} but the walks there failed: ${error.message.slice(0, 160)}`;
      // 14x2: the frames in sight: a tunnel toward them, a step, then the walk again.
      await tunnelToward(ctx, m, f, step);
      m.walkFails = FRAMES_WALL_AFTER;
    }
    return undefined;
  }
  if (nearest() <= BESIDE_FRAMES + 1) {
    m.portalRoom = { frames: framesSeen(bot), afterMs: Date.now() - m.startedAt };
    step(`the portal room: beside its frames at ${fmt(here(bot))}, ${Math.round(m.portalRoom.afterMs / 1000)} s into the search`);
  }
  return undefined;
}
