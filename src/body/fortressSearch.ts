// Finding a Nether fortress as a player does (5p). In r1's vanilla runs of 5m the bot spent 70 and 85
// minutes in the Nether and saw no fortress, though two to four stood within 160 blocks of its way
// all along (the worlds read offline, docs/phases/5p.md): its walks were goTo({x, z}) legs, which let
// the pathfinder go down to the bedrock floor and dig straight through the netherrack, so 70 and 96 %
// of its time was spent in tunnels of its own, where the eyes see a block or two. A player keeps to
// the open caverns at the height fortresses stand (their bridges and halls at y 48 to 80, above the
// lava sea at 31), looks out over the cavern from the high open places, walks on in long legs while
// remembering where they have been, follows what they hear (blazes and wither skeletons live only in
// fortresses), and stops at the first nether bricks they see.
//
// So the search goes from vantage to vantage, each one a floor the eyes see from where the bot
// stands: the look round of the vanilla eyes (visibleSurface, sight.ts) gives the cells in sight; a
// cell whose top is seen with room above it is a floor; the next vantage is the one that goes
// furthest along the leg at a good height, not near one visited before. Each walk is the body's own
// goTo to that cell, with its y (no dive to the bottom), so the lava bridge, the rim guard and the
// vanilla rules for digging and placing hold as for any walk. While it walks, the eyes look round
// every 2 s and the walk stops when fortress blocks come into sight. The legs turn right after
// 1, 1, 2, 2, 3, 3 ... times the leg length (an expanding square), and the memory of the legs and
// vantages stays with the bot from one call to the next, so a search interrupted by a reflex goes on
// where it was. Nothing a player could not have: no locate, no blocks out of sight (in the open
// profile findBlocks sees through walls, as there).
// 14h (netherOut.ts, z13u-s3: the search among blazes took the last 7 meals 439 blocks from its portal, out at 0, dead in the
// overworld): under the mark of the way back (6 for the surface and a meal each 80 blocks, at most 16) the search stops for
// food (stoppedBecause "food: ...", next: out by the portal); over it nothing changes.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { heardSounds, type HeardSound } from "./hearing";
import { FORBIDDEN, WALK_FALL, boatMayHelp, goTo, runGoal } from "./nav";
import { ghastFiringLately, ghastSeesBot, walkOutOfGhastSight } from "./ghastAway";
import { boatDown, carriedBoat } from "./boatDrop";
import { inSightOnly, perceivedFindBlocks, perceptionOf, pieChart } from "./perception";
import { PILLAR_BLOCKS, pillar } from "./pillar";
import { eyePosition, viewDistance, visibleSurface } from "./sight";
import { cellInfo } from "./sight";
import { SeenSpace, compassOf, eyeOpenness, openAreas, type OpenClass } from "./openSpace";
import { renderSketch } from "./sketch";
import { areaText, bearingGap, defaultArea, netherNavigatorWanted, readChoice, searchMode, searchNavigatorOf, type DecisionImage, type DecisionWhy, type SearchNavigator, type SearchOption, type WayHow } from "./searchChoice";
import { SearchedGround, freshestWay, leastSearchedWays, turnOrder, waysText } from "./searchedGround";
import { renderViewAsync } from "./view";
import { WARPED_BLOCKS, noteWarped, warpedSightings } from "./warpedForest";
import { FORTRESS_FAILS_MAX, agoText, fortressToWalk, fortressWalkFailed, noteFortress, ownFortressBlock } from "./fortressSight";
import { compassDirection } from "./hearing";
import { waitingOnPurpose } from "./standstill";
import { deltaLine, readDelta, type DeltaReading } from "./deltaWay";
import { knownHostiles } from "./mobKnown";
import { BRIDGE_BLOCKS, walkEndedUnderFire } from "./lavaBridge";
import { BASTION_BLOCKS, FORTRESS_MARGIN, GoalOutOfZones, RUIN_BLOCKS, bastionKnobs, bastionZones, depthIn, headingsIntoZones, keepOut, noteBastionBlock, noteFortressBlocks, walkInto, zoneAt, zoneName, type BastionZone } from "./bastion";
import { outNext, outReadingOf, outWhy } from "./netherOut";

export interface FindFortressOptions {
  /** The first leg's compass direction ("north", "north-east", ...); by default the least searched of the open ways in sight (9a). Only for a new search (`fresh`): a search under way keeps its legs. */
  direction?: string;
  /** The time bound, in seconds (default 110, which a program's default 120 s holds; at most 570, for a program of 600 s). */
  maxSeconds?: number;
  /** A bound on the blocks walked (default none). */
  maxBlocks?: number;
  /** The first legs' length (default 320; 5p had 160, twice what the eyes see in the Nether's fog). */
  legBlocks?: number;
  /** Start the legs again from here (with `direction` the first one's way). 9a: where the search has been and what it saw is kept for the whole stay in the Nether, so nothing is searched twice. */
  fresh?: boolean;
  /** 5v: "open" (default: the open caverns first, the navigator at the decision points) or "line" (the search before 5v); MC_FORTRESS_SEARCH sets it too. */
  mode?: "open" | "line";
}

export interface FindFortressResult {
  found: boolean;
  /** The fortress block seen first (the nearest of those in sight then), where, how far and which way from where it was seen. */
  block?: string;
  at?: Vec3Like;
  distance?: number;
  direction?: string;
  seenFrom?: Vec3Like;
  /** Why it stopped without one: "time", "distance", "not in the Nether", "low health", "no way on", "food: ..." (14h). */
  stoppedBecause?: string;
  /** 14h: after a stop for food under the mark of the way back (netherOut.ts), what to do next. */
  next?: string;
  /** What else it met: heard blazes or wither skeletons, the pie chart's hints, a bastion seen. */
  signs: string[];
  seconds: number;
  /** Blocks walked (along the ground, sampled twice a second). */
  walked: number;
  /** Vantages reached in this call, and in the whole search. */
  vantages: number;
  vantagesInSearch: number;
  /** Looks from a pillar in this call. */
  pillarLooks: number;
  /** Descents by boat with nothing ahead or aside (5t), when any. */
  boatDescents?: number;
  /** The leg the search is on (from 1), its direction, and the lowest the feet came in this call. */
  leg: number;
  heading: string;
  lowestY: number;
  position: Vec3Like;
  /** 5v: this call's time (s) and way (blocks) by how open the eyes' place was (5p's classes), sampled every 2 s. */
  open?: { seconds: Record<OpenClass, number>; walked: Record<OpenClass, number> };
  /** 5v: the decisions taken at the decision points in this call (by the model or the default rule): the last six, and how many. */
  decisions?: Array<{ why: DecisionWhy; by: "model" | "rule"; choice: string; how?: WayHow; reason?: string }>;
  decisionsMade?: number;
  /** 9a: the ground searched in the whole stay (cells of 16 by 16 the eyes saw or the feet passed), and the compass ways from here whose ground is searched least (the first the least): the way for a `fresh` search's `direction`. */
  groundSearched?: number;
  leastSearchedWays?: string[];
}

/** Compass directions clockwise from north; north is -z. */
export const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const;

/** The unit vector (x, z) of a compass index. */
export function headingVector(index: number): { x: number; z: number } {
  const angle = ((((index % 8) + 8) % 8) * Math.PI) / 4;
  // + 0 turns a -0 into 0.
  return { x: Math.round(Math.sin(angle) * 1e6) / 1e6 + 0, z: Math.round(-Math.cos(angle) * 1e6) / 1e6 + 0 };
}

/** The compass index of a direction's name, or null. */
export function compassIndex(name: string | undefined): number | null {
  if (!name) return null;
  const i = COMPASS.indexOf(name.toLowerCase().replace(/[\s_]+/g, "-") as (typeof COMPASS)[number]);
  return i >= 0 ? i : null;
}

/** A leg's length: 1, 1, 2, 2, 3, 3 ... times the base (an expanding square, turning right after each). */
export function legLength(leg: number, base: number): number {
  return base * (Math.floor(leg / 2) + 1);
}

/** Where the fortresses' bridges and halls stand: their floors at y 48 to 80, the lava sea at 31 under them. */
export const GOOD_FLOOR = { low: 50, high: 96 };
/** No vantage lower than this: the lava sea's shore (y 31) is no place to look out from; ahead or to the side none below 40. */
export const LOWEST_VANTAGE = 36;
export const LOWEST_AHEAD = 40;
/** A vantage this near one reached before counts as visited; this near, it is the same spot (never again). */
export const VISITED_RADIUS = 24;
export const SAME_SPOT = 12;
/** Vantages from this far along the leg (horizontally), and as far as the eyes see. */
export const VANTAGE_NEAR = 12;
export const VANTAGE_FAR = 72;

export interface FloorCell {
  /** Where the bot would stand: the cell above the seen floor block. */
  x: number;
  y: number;
  z: number;
  /** The floor block's name. */
  floor: string;
}

export interface ScoreContext {
  here: Vec3Like;
  /** 5v: how open the space over a floor is (0 to 1, openSpace.ts), for the open-space search's bonus. */
  openness?: (cell: Vec3Like) => number;
  /** Unit (x, z) of the way to go. */
  heading: { x: number; z: number };
  visited: readonly Vec3Like[];
  failed: readonly Vec3Like[];
  /** Places to keep away from (a bastion's blocks seen). */
  avoid: readonly Vec3Like[];
  /** Furthest along the heading a vantage may be (a lead toward a sound is short). */
  far?: number;
  /** Half the cone round the heading, in degrees (default 60). */
  cone?: number;
  /** A boat carried (5t): a vantage below an edge is a boat's descent away, not a walk down. */
  boat?: boolean;
}

const BASALT_FLOOR = new Set(["basalt", "polished_basalt", "blackstone", "smooth_basalt"]);

/**
 * How good a seen floor is as the next vantage, or null when it is none: along the heading as far
 * as it goes (up to 64), off to the side little, at a fortress's height, not where the bot has been,
 * not by a bastion. Pure, for the unit test.
 */
export function scoreVantage(cell: FloorCell, s: ScoreContext): number | null {
  const dx = cell.x + 0.5 - s.here.x;
  const dz = cell.z + 0.5 - s.here.z;
  const flat = Math.hypot(dx, dz);
  if (flat < VANTAGE_NEAR || flat > VANTAGE_FAR) return null;
  // Within the cone round the heading; with a cone of 180 any way at all (out of a pocket, round a
  // wall), still the way along the heading first and back last.
  const along = dx * s.heading.x + dz * s.heading.z;
  const lateral = Math.abs(dx * s.heading.z - dz * s.heading.x);
  const coneDeg = s.cone ?? 60;
  if (coneDeg < 180 && (along <= 0 || Math.atan2(lateral, along) > (coneDeg * Math.PI) / 180)) return null;
  if (along > (s.far ?? Infinity)) return null;
  if (s.failed.some((f) => Math.hypot(f.x - cell.x, f.y - cell.y, f.z - cell.z) <= 6)) return null;
  // Been there; a bastion's ground (piglin brutes); the lava sea's own shore.
  if (s.visited.some((v) => Math.hypot(v.x - cell.x, v.z - cell.z) <= SAME_SPOT)) return null;
  if (s.avoid.some((a) => Math.hypot(a.x - cell.x, a.z - cell.z) <= 32)) return null;
  if (cell.y < (coneDeg >= 180 ? LOWEST_VANTAGE : LOWEST_AHEAD)) return null;
  let score = Math.min(along, 64) - 0.4 * lateral;
  // At a fortress's height, better; lower, worse by the block (the way back up), much worse near the
  // lava sea; up under the roof a little worse.
  if (cell.y >= GOOD_FLOOR.low && cell.y <= GOOD_FLOOR.high) score += 12;
  else if (cell.y < GOOD_FLOOR.low) score -= (GOOD_FLOOR.low - cell.y) * 2;
  else score -= 10;
  // Down is cheap to see and dear to walk: a vantage far below the bot costs the way back up. With a
  // boat the way down is a descent off the nearest edge (goTo takes it when no walk leads there, 5t):
  // a third of that.
  if (cell.y < s.here.y - 12) score -= (s.here.y - 12 - cell.y) * (s.boat ? 0.25 : 0.8);
  // Up a lot is a climb or a tower of carried blocks, which the lava bridges need.
  if (cell.y > s.here.y + 8) score -= (cell.y - s.here.y - 8) * 0.5;
  if (s.visited.some((v) => Math.hypot(v.x - cell.x, v.z - cell.z) <= VISITED_RADIUS)) score -= 30;
  if (BASALT_FLOOR.has(cell.floor)) score -= 15;
  return score;
}

/** The best vantages among the floors seen, best first; at most `count`. */
export function pickVantages(cells: readonly FloorCell[], s: ScoreContext, count = 4): Array<FloorCell & { score: number }> {
  const scored: Array<FloorCell & { score: number }> = [];
  for (const c of cells) {
    const score = scoreVantage(c, s);
    // 5v: an open place over a cavern beats one in a passage of the same reach.
    if (score !== null) scored.push({ ...c, score: score + (s.openness ? OPEN_BONUS * s.openness(c) : 0) });
  }
  scored.sort((a, b) => b.score - a.score);
  // Not four of the same spot: each one at least 8 from those before it.
  const out: Array<FloorCell & { score: number }> = [];
  for (const c of scored) {
    if (out.length >= count) break;
    if (out.some((o) => Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) < 8)) continue;
    out.push(c);
  }
  return out;
}

/** The compass index whose cone holds the most good floors far off: the most open way from here. */
export function mostOpenHeading(cells: readonly FloorCell[], here: Vec3Like): number {
  return openWays(cells, here)[0];
}

/** 9a: a way with this much good floor far off in sight (openWayCounts: 2 a floor at a fortress's height, 1 another) is open. */
export const OPEN_WAY = 12;

/** 9a: the compass indices by how many good floors far off each way holds, the most open first (north first among equals). */
export function openWays(cells: readonly FloorCell[], here: Vec3Like): number[] {
  const counts = openWayCounts(cells, here);
  return [0, 1, 2, 3, 4, 5, 6, 7].sort((a, b) => counts[b] - counts[a] || a - b);
}

/** 9a: how much good floor far off each compass way holds (2 a floor at a fortress's height, 1 another). Pure. */
export function openWayCounts(cells: readonly FloorCell[], here: Vec3Like): number[] {
  const counts = new Array<number>(8).fill(0);
  for (const c of cells) {
    const dx = c.x + 0.5 - here.x;
    const dz = c.z + 0.5 - here.z;
    const flat = Math.hypot(dx, dz);
    if (flat < 24 || c.y < LOWEST_VANTAGE) continue;
    const angle = (Math.atan2(dx, -dz) * 180) / Math.PI;
    counts[((Math.round(angle / 45) % 8) + 8) % 8] += c.y >= GOOD_FLOOR.low && c.y <= GOOD_FLOOR.high ? 2 : 1;
  }
  return counts;
}

/** The fortress's own blocks (its bridges, walls, fences and stairs). */
export const FORTRESS_BLOCKS = new Set(["nether_bricks", "nether_brick_fence", "nether_brick_stairs", "nether_brick_slab", "nether_brick_wall"]);

/**
 * 7t: what a search looks for. The fortress by default; the pearl hunt's search for a warped forest (pearlHunt.ts)
 * is the same machinery with the forest's blocks, without the fortress's leads (blazes and wither skeletons heard,
 * the pie chart's chests and spawners), the default rule at its decision points (not the navigator's questions,
 * which speak of fortresses), and a memory of its own (its legs not the fortress search's).
 */
export interface SearchTarget {
  what: string;
  blocks: ReadonlySet<string>;
  /** The open profile's findBlocks pattern for it (it sees through walls). */
  pattern: string;
  leads: boolean;
  navigator: boolean;
  /** Blocks of the target that do not count (a forest the hunt has walked already): the search goes on past them. */
  ignore?: (x: number, y: number, z: number) => boolean;
  /** 10l, the pearl hunt in a forest found (the owner's word: walk round in it, no building or pillaring): no pillar's look, no boat descent, no lava bridge, no boat on the walks. */
  onFoot?: boolean;
}
export const FORTRESS_TARGET: SearchTarget = { what: "fortress", blocks: FORTRESS_BLOCKS, pattern: "nether_brick*", leads: true, navigator: true };
/** The target of the search a bot runs now (one at a time: a program's call). */
const activeTargets = new WeakMap<Bot, SearchTarget>();
/** 9t: a ghast's shot at the bot within this is a ghast firing at it now (it fires every 3 s while it sees the bot). */
const GHAST_FIRING_MS = 5000;
const targetOf = (bot: Bot): SearchTarget => activeTargets.get(bot) ?? FORTRESS_TARGET;
// A bastion's blocks (bastion.ts BASTION_BLOCKS): piglin brutes guard it, a place to keep away from. 14e: its zone (bastion.ts).
/** 14e: how far along a heading a leg looks for a bastion's zone on its way (a leg's hop and its vantages: up to 64). */
export const ZONE_AHEAD = 48;

/**
 * 14e: the heading a leg into a bastion's zone turns to (pure): of those not into one (`into`: headingsIntoZones), the
 * nearest to it, the right side first (the expanding square's turn); null when every one leads in.
 */
export function awayFromZones(heading: number, into: ReadonlySet<number>): number | null {
  if (!into.has(heading)) return heading;
  for (const d of [1, -1, 2, -2, 3, -3, 4]) {
    const way = (((heading + d) % 8) + 8) % 8;
    if (!into.has(way)) return way;
  }
  return null;
}
/** What lives only in fortresses: heard, a fortress is within about 16 blocks. */
const FORTRESS_SOUNDS = new Set(["blaze", "wither_skeleton"]);

/** A cell the body stands or walks in: nothing with a box, nothing that burns, flows, holds or carries off. */
function roomFor(block: { name: string; boundingBox: string } | null): boolean {
  return !!block && block.boundingBox === "empty" && !/lava|water|fire|portal|berry|cobweb|powder_snow|vine/.test(block.name);
}
const BAD_FLOOR = /^(lava|magma_block|fire|soul_fire|campfire|soul_campfire|.*_carpet|.*_slab|.*_stairs|.*_fence|.*_wall|.*glass.*|.*_leaves|bedrock|spawner|chest|nether_portal|.*_button|.*_pressure_plate)$/;

export interface SearchMemory {
  dimension: string;
  /** The leg (from 0), its compass index, where it began. */
  leg: number;
  heading: number;
  legFrom: { x: number; z: number };
  /** 5v: the way walked in this search (every 2 s), for the sketch; the area chosen to walk to, and how. */
  way?: Vec3Like[];
  /** 5v: where on its way the eyes last saw far (5p's class "open"), the latest last. */
  openPlaces?: Vec3Like[];
  target?: Vec3Like & { how: WayHow; label: string; fails: number; rounds: number };
  visited: Vec3Like[];
  failed: Vec3Like[];
  avoid: Vec3Like[];
  /** Where the last call ended: a call far from it starts a new search. */
  last: Vec3Like;
  /** Steps in a row on this leg that found no way on. */
  blocked: number;
  /** The furthest the leg got along its heading, and the rounds since it last got 12 further. */
  bestProgress: number;
  stalled: number;
  /** Where it looked out from a pillar. */
  pillars: Vec3Like[];
  /** Where it went down by boat with nothing ahead or aside (5t). */
  boats?: Vec3Like[];
  /** The leg to turn at the next round (5q: after blind tunnels). */
  turn?: boolean;
  /** 9a: the ground searched in the whole stay (searchedGround.ts), and the open-space search's memory of what the eyes saw (5v's, per search before). */
  ground: SearchedGround;
  space?: SeenSpace;
  /** 9a: where the last leg turned, until the bot is SPIN_RADIUS from it; a leg that stalls there does not turn again there. */
  turnSpot?: { x: number; z: number };
  spinHeld?: boolean;
  /** 9a: open areas given up (no way to them, or out of rounds), and where from: not offered again from there. */
  failedAreas?: Array<{ at: Vec3Like; from: Vec3Like }>;
  /** 13k: where the legs turned lately (the last TURNS_KEPT), and the straight run on one bearing when they turned in one place. */
  turns?: Array<{ x: number; z: number }>;
  run?: StraightRun;
  /** 14l: where a way out of a fortress's zone was tried (once from about there). */
  outTried?: Array<{ x: number; z: number }>;
  /** 13k: straight runs in a row that ended where they began, six hops nowhere each (DEAD_RUNS of them: no way on). */
  deadRuns?: number;
  /** 13k: straight runs in the stay, and the ground cells already handed to the trace (resumes read them back). */
  runs?: number;
  told?: Map<number, number>;
}

/**
 * 13k: a straight run: one bearing kept RUN_BLOCKS on through rough ground (its open floors ahead first, else through the
 * rock at a fortress's height), the legs not turned on the way, no way back to an open place taken: what a player does
 * whose search keeps turning in one place. z11z-s3 (line c3278ab, about 95 minutes in the Nether): the whole stay within
 * 200 by 200 blocks, its last 30 minutes' 23 calls within 120 by 160; legs planned at 640 to 1,760 turned after 0 to 110
 * (dead ends, the model's "back to the last open place" at each, then a new leg from there), the ground east searched 0 %
 * all the while.
 */
export interface StraightRun {
  heading: number;
  from: { x: number; z: number };
  /** Hops through the rock in a row that got nowhere, and the side tried after them (-1, 0, 1). */
  fails: number;
  side: number;
  /** The most it has gone along its bearing, and the rounds since it last went RUN_STEP further (runProgress). */
  best?: number;
  stale?: number;
}

/** 13k: the legs' last turns kept for the circle's test. */
export const TURNS_KEPT = 12;
/** 13k: this many leg turns in a row within CIRCLE_RADIUS of their middle (and the bot there too) are a search circling. */
export const CIRCLE_TURNS = 6;
export const CIRCLE_RADIUS = 64;
/** 13k: a straight run's length along its bearing, its hops' height through the rock (a fortress's: its halls and bridges at 48 to 80, the lava sea at 31), the climb a hop takes toward it at most, and the hops that get nowhere before it ends. */
export const RUN_BLOCKS = 320;
export const RUN_Y = 66;
export const RUN_CLIMB = 8;
export const RUN_FAILS = 6;
/**
 * 13k: this many straight runs in a row that ended where they began (six hops nowhere each, every way round tried) end the
 * call "no way on", as the legs did before: the drill's tree on server 6 at (-6144, -9217), stuck at (-6088, 26, -9206) on ground
 * earlier drills had dug and bridged, ran 258 runs of six hops each in 10 minutes, 0 walked.
 */
export const DEAD_RUNS = 8;
/**
 * 13k: a run that went no RUN_STEP further along its bearing in RUN_STALE rounds walks to the floors in sight no more but on
 * along the bearing (the hop). At (-6144, -9217) the fix's first tree walked 400 s to the floors beyond a lava sea's shore,
 * each walk 8 or more somewhere and none on: 116 from the start in 10 minutes.
 */
export const RUN_STEP = 12;
export const RUN_STALE = 4;

/**
 * 13k, the owner (2026-11-28, translated, on a big lava lake on the bearing): "does it still keep to the open
 * ground and try to walk round it, build up onto the next levels that lead on? Or does it also build over the lake for short
 * stretches to reach other pieces of land or over cliffs? As long as there is no danger it should be able to do that." So in
 * a straight run the walks to the floors in sight may bridge over lava too (goTo's own weighing: the bridge where the way
 * round is twice as long or none; lavaBridge.ts's verdict: no hostile within 16, no angry enderman within 64, nothing fired
 * at the bot, health 16, the bridge's blocks and 8 in reserve). Off: the walks to the floors in sight as before 13k (no lava
 * bridge: another floor is the way round), for the drill's line against fix.
 */
export const runKnobs = { vantageBridges: true };

/**
 * 14l's first version: the search's way out of an acting fortress zone first (walkOutWatching): `on` at all; `staged`, its
 * goal with the nearest place outside as its point (the walk's whole way planned standing, walked in stages: bastion.ts
 * GoalOutOfZones), off: the plugin's own goto walking each slice of its search. Off since the owner's design (2026-11-30: the
 * zone acts once the bot is out of the fortress, which the hunt leaves first while it does not act: pearlHunt.ts
 * fortressLeaveKnobs); for the drill's arm "now".
 */
export const outWalkKnobs = { on: false, staged: true };

/** 13k: the blocks carried to bridge and build with (lavaBridge.ts BRIDGE_BLOCKS, every kind), for the run's account. */
export function carriedBlocks(bot: Bot): number {
  return bot.inventory.items().filter((i) => BRIDGE_BLOCKS.includes(i.name)).reduce((n, i) => n + i.count, 0);
}

/** 13k: a round of a straight run: its best along its bearing and its rounds without RUN_STEP more (pure); whether it is stale. */
export function runProgress(run: StraightRun, along: number): boolean {
  if (along > (run.best ?? 0) + RUN_STEP) {
    run.best = along;
    run.stale = 0;
  } else run.stale = (run.stale ?? 0) + 1;
  return run.stale >= RUN_STALE;
}

/** 13k: the next run keeps its bearing unless that ground is searched this much more than the least searched way it may take. */
export const RUN_SLACK = 0.15;

/**
 * 13k: the fixed search's next run: the same bearing first, then 45 degrees either side, 90, 135 (never straight back),
 * the first whose ground ahead is searched no more than RUN_SLACK beyond the least of them (searchedGround.ts freshestWay);
 * without the same bearing when the run ended for lack of a way on; among `prefer` (a basalt delta's ways out) when any
 * of them lies within 90 degrees of the bearing (13k, the owner's word on the basalt delta: through the delta, not round in it; a way
 * out behind is no reason to turn back). Pure.
 */
export function nextRunWay(shares: readonly number[], heading: number, straightFailed: boolean, prefer?: readonly number[]): number {
  const norm = (i: number): number => ((i % 8) + 8) % 8;
  const order = [heading, heading + 1, heading + 7, heading + 2, heading + 6, heading + 3, heading + 5].map(norm).filter((i) => !(straightFailed && i === norm(heading)));
  const within90 = (i: number): boolean => Math.min(norm(i - heading), norm(heading - i)) <= 2;
  const preferred = prefer ? order.filter((i) => prefer.includes(i) && within90(i)) : [];
  return freshestWay(shares, preferred.length > 0 ? preferred : order, RUN_SLACK);
}

/**
 * 13k: whether the search is circling: the last CIRCLE_TURNS turns of its legs, and the bot now, all within CIRCLE_RADIUS of
 * their middle. Pure.
 */
export function circling(turns: ReadonlyArray<{ x: number; z: number }>, here: { x: number; z: number }): boolean {
  const last = turns.slice(-CIRCLE_TURNS);
  if (last.length < CIRCLE_TURNS) return false;
  const pts = [...last, here];
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const cz = pts.reduce((a, p) => a + p.z, 0) / pts.length;
  return pts.every((p) => Math.hypot(p.x - cx, p.z - cz) <= CIRCLE_RADIUS);
}

/**
 * 13k: a straight run's hop through the rock: 24 on along its bearing (a side 45 degrees off after two hops that got
 * nowhere, either side in turn), at the feet's height brought toward RUN_Y by RUN_CLIMB at most. Pure.
 */
export function runHop(run: StraightRun, here: Vec3Like): { x: number; y: number; z: number; heading: number } {
  const heading = (((run.heading + run.side) % 8) + 8) % 8;
  const v = headingVector(heading);
  const y0 = Math.floor(here.y);
  const y = y0 + Math.max(-RUN_CLIMB, Math.min(RUN_CLIMB, RUN_Y - y0));
  return { x: Math.floor(here.x + v.x * 24), y, z: Math.floor(here.z + v.z * 24), heading };
}

/**
 * 9a: the search's memory for a call: a new one (none yet, or another dimension's), the one kept, or the one kept with
 * its legs started again from here (`fresh`, or the bot NEW_SEARCH_BEYOND or more from where the last call ended):
 * the legs, the leg's counters and the area chosen anew; where the search has been, what it saw and gave up, kept.
 * Pure but for the memory it changes.
 */
export function openMemory(kept: SearchMemory | undefined, dimension: string, here: Vec3Like, fresh: boolean): { memory: SearchMemory; how: "new" | "kept" | "legs again" } {
  if (!kept || kept.dimension !== dimension) {
    return { memory: { dimension, leg: 0, heading: -1, legFrom: { x: here.x, z: here.z }, visited: [], failed: [], avoid: [], last: { ...here }, blocked: 0, bestProgress: 0, stalled: 0, pillars: [], ground: new SearchedGround() }, how: "new" };
  }
  if (!fresh && Math.hypot(kept.last.x - here.x, kept.last.z - here.z) <= NEW_SEARCH_BEYOND) return { memory: kept, how: "kept" };
  kept.leg = 0;
  kept.heading = -1;
  kept.legFrom = { x: here.x, z: here.z };
  kept.blocked = 0;
  kept.bestProgress = 0;
  kept.stalled = 0;
  kept.target = undefined;
  kept.turn = false;
  kept.turnSpot = undefined;
  kept.spinHeld = false;
  // 13k: a straight run under way is over too (a new one from here); the ground stays.
  kept.run = undefined;
  kept.turns = [];
  kept.last = { ...here };
  return { memory: kept, how: "legs again" };
}

/**
 * 9a: whether the leg turns this round, and which way. It turns when it ran its length, was told to (`turn`), or
 * stalled (`stalled`: no way on, or no progress along it); not when it stalled at the spot where the last leg turned
 * and the bot has not left it since (`turnSpot`, cleared by the walk's sampler 8 out): z5d's legs 17 to 21 turned
 * within one second at one spot. The way: the right turn of the square, unless the ground that way was searched (seen
 * or walked) and another way's much less (`freshestWay`); a leg that did not run its length does not go on straight.
 * Pure (`shares` is asked only for a turn).
 */
export function legTurn(m: { heading: number; turn?: boolean; turnSpot?: { x: number; z: number } }, here: { x: number; z: number }, byLength: boolean, stalled: boolean, shares: () => number[], open?: ReadonlySet<number>): { spun: boolean; way?: number; shares?: number[] } {
  if (!byLength && !m.turn && !stalled) return { spun: false };
  if (!byLength && !m.turn && m.turnSpot !== undefined && Math.hypot(here.x - m.turnSpot.x, here.z - m.turnSpot.z) < SPIN_RADIUS) return { spun: true };
  const s = shares();
  return { spun: false, way: freshestWay(s, turnOrder(m.heading, !byLength, open)), shares: s };
}

/** 9a: the ways open in sight (OPEN_WAY or more good floor far off). */
export function openWaySet(cells: readonly FloorCell[], here: Vec3Like): Set<number> {
  const counts = openWayCounts(cells, here);
  return new Set([0, 1, 2, 3, 4, 5, 6, 7].filter((i) => counts[i] >= OPEN_WAY));
}

/**
 * 5v's R, the way back to the last open place on the way walked: the latest 16 or more off, not one failed (within 4);
 * 9a: nor one within FAILED_AREA_RADIUS of an area given up from about here (the third set's rule arm took R to the
 * same open place, 13 blocks either way, three times with "no way to it" from one spot). Pure.
 */
export function backPlace(openPlaces: readonly Vec3Like[], here: Vec3Like, failed: readonly Vec3Like[], failedAreas: ReadonlyArray<{ at: Vec3Like; from: Vec3Like }>): Vec3Like | undefined {
  const givenUpHere = failedAreas.filter((f) => Math.hypot(f.from.x - here.x, f.from.z - here.z) <= FAILED_AREA_FROM);
  return [...openPlaces]
    .reverse()
    .find((p) => Math.hypot(p.x - here.x, p.z - here.z) >= 16 && !failed.some((f) => Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z) <= 4) && !givenUpHere.some((f) => Math.hypot(f.at.x - p.x, f.at.z - p.z) <= FAILED_AREA_RADIUS));
}

/** 7t: each target's search memory, by its `what`. */
const memories = new WeakMap<Bot, Map<string, SearchMemory>>();
const memoryOf = (bot: Bot, what: string): SearchMemory | undefined => memories.get(bot)?.get(what);
function keepMemory(bot: Bot, what: string, memory: SearchMemory): void {
  let kept = memories.get(bot);
  if (!kept) memories.set(bot, (kept = new Map()));
  kept.set(what, memory);
}

/** A search this far from where the last one ended starts its legs again (9a: the ground searched is kept). */
const NEW_SEARCH_BEYOND = 160;
/** 9a: a leg that stalls within this of where the last leg turned, the bot not out of it since, turns no more there. */
export const SPIN_RADIUS = 8;
/** 9a: an open area within this (across) of one given up from within FAILED_AREA_FROM of here is that one again. */
export const FAILED_AREA_RADIUS = 16;
export const FAILED_AREA_FROM = 24;
/**
 * 9a: an area option's score loses this much for the ground beyond it searched before (0 to 1): a tie-break among areas
 * near alike (at 20 it turned the bisect fortress's south start from the big open area the line took and found it from).
 */
export const SEARCHED_AREA_WEIGHT = 10;
const DEFAULT_SECONDS = 110;
const MAX_SECONDS = 570;
/**
 * The first legs' length (5q; 5p's was 160). On 5p's tree the search walked 560 to 1,145 blocks in
 * n4's 900 s and got 137 to 303 from its start: the square's passes 160 apart kept it on the ground
 * round the start, where a start whose nearest fortress is 500 or more off has none. With legs of
 * 320 the same walk goes twice as far out, the passes still a fog's sight from each other twice over.
 */
const DEFAULT_LEG = 320;
/**
 * A walk goes to a vantage in hops (5q): when the vantage is further than HOP_MAX across, to a floor
 * in sight on the way 10 to HOP_MAX off, then a look round and the next pick from there. A goal
 * within 24 across is the plugin's own plan (nav's stagedGoto plans a farther one whole first, the
 * bot standing): on 5p's bisect searches the whole plans of walks to vantages 50 to 70 off took 1 to
 * 10 s each and ran out of their 10 s in 8 of 9 from the south start (80 of its 281 s walking).
 */
export const HOP_MAX = 24;
export const HOP_MIN = 10;
/** No step of a search's walk below this (the lava sea's level is 31), unless the feet are lower already. */
export const SEARCH_FLOOR = 34;
/**
 * A dig in a search's walk weighs this many times the plugin's own (5q): its walks dug 124 to 300
 * blocks in 4 to 5 minutes (5p's profiles, the reach test), the iron pickaxe of n4's kit lasts 250,
 * and a way through the rock sees nothing.
 */
export const SEARCH_DIG_COST = 3;
/**
 * A placed block in a search's walk costs at least this (5q; the Nether's own is 3, 5n): in the reach
 * test six hops in a row from one spot of a crimson forest towered and bridged 6 to 19 blocks each and
 * ended "no move from here", 76 of the kit's 64 cobblestone and the netherrack gone in 110 s; a
 * search's hop goes round, and the blocks are the lava bridges'.
 */
export const SEARCH_PLACE_COST = 6;
/**
 * Straight-on walks through the rock in a row with nothing in sight, before the leg turns (5q). With 2
 * the first counted n4 run (R265) turned its leg every 50 blocks in a body of netherrack, legs 1 to
 * 7 in 480 s and never out of it; 6 is some 150 blocks of tunnel, as 5p went on through a ridge.
 */
const TUNNEL_HOPS = 6;
/** A pillar's look at most once within this many blocks of the last (5p's 48; the hops make the rounds come oftener). */
const PILLAR_SPACING = 80;
/** The eyes look round this often while the bot walks to a vantage; with fewer rays than at a vantage. */
const WATCH_MS = 2000;
const WATCH_RAYS = 6000;
/** 10a: the walk back to a fortress seen goes in at most this many of the search's walks (each up to 35 s). */
const KEPT_LEGS = 12;
const LOOK_RAYS = 20000;
/** Health at which the search stops (a player does not explore on four hearts). */
const LOW_HEALTH = 8;

// 5v: the open-space search.
/** Points a vantage gains for open space over it (openSpace.ts's openness, 0 to 1): a ledge over a cavern beats a floor in a passage. */
export const OPEN_BONUS = 20;
/** The legs with the model choosing (each leg's end is a decision; 5q's 320 without). */
const MODEL_LEG = 160;
/** How often the eyes' openness is sampled for the record. */
const OPEN_SAMPLE_MS = 2000;
/** The views at a decision look a little down, at the floors of the cavern. */
const VIEW_PITCH = (-12 * Math.PI) / 180;
/** Rounds a chosen area is walked toward before it is given up. */
const TARGET_ROUNDS = 8;
/** A tunnel chosen at a decision goes at a fortress's height: from no lower than this. */
const TUNNEL_LOW = 48;
/** The default rule takes the way back to the last open place after this many blind tunnels along the leg. */
const BACK_AFTER_TUNNELS = 2;
/** A narrow passage (rock on both sides) weighs this much more in an open-space search's walk, for each of the body's cells in it. */
const PASSAGE_COST = 1;
/** The bots whose search walks now prefer the open (walkWatching's step rule). */
const openWalks = new WeakSet<Bot>();

interface Look {
  /** The nearest fortress block in sight. */
  fortress: { name: string; at: Vec3Like; distance: number } | null;
  floors: FloorCell[];
  /** Bastion blocks seen, counted, and one of them. */
  bastion: { count: number; at: Vec3Like } | null;
}

/** What the eyes see from here: fortress blocks, floors to stand on, a bastion. */
function lookRound(bot: Bot, rays: number, wantFloors: boolean, space?: SeenSpace): Look {
  const target = targetOf(bot);
  const sighted = inSightOnly(perceptionOf(bot));
  const reach = Math.min(viewDistance(bot), 96);
  const eye = eyePosition(bot);
  const states = bot.registry.blocksByStateId;
  let fortress: Look["fortress"] = null;
  const floors: FloorCell[] = [];
  let bastionCount = 0;
  let bastionAt: Vec3Like | null = null;
  const cells = visibleSurface(bot, reach, rays);
  // 5v: what the eyes saw, into the search's memory of it (the open-space search only).
  space?.add(bot, eye, cells.values());
  // 9a: and into the ground searched (every look: the rounds', the walks' watch, a pillar's).
  const searched = memoryOf(bot, target.what)?.ground;
  // 9a: a warped forest in sight on the fortress search, kept for the pearl hunt (warpedForest.ts; its own watcher
  // sees only the looks of its moment).
  let warped: { at: Vec3Like; name: string; d: number } | null = null;
  // 10a: a fortress's block in sight, whatever the target (the forest's search keeps off its floors and dropped it), kept
  // (fortressSight.ts).
  let brick: { at: Vec3Like; name: string; d: number } | null = null;
  // 14l: every fortress block in sight, for the fortress zone's book (bastion.ts), not the bot's own.
  const bricks: Array<{ x: number; y: number; z: number; name: string }> = [];
  for (const cell of cells.values()) {
    const name = states[cell.stateId]?.name;
    if (!name) continue;
    searched?.addSeen(cell.x, cell.z);
    const distance = Math.hypot(cell.x + 0.5 - eye.x, cell.y + 0.5 - eye.y, cell.z + 0.5 - eye.z);
    if (FORTRESS_BLOCKS.has(name) && (!brick || distance < brick.d)) brick = { at: { x: cell.x, y: cell.y, z: cell.z }, name, d: distance };
    if (FORTRESS_BLOCKS.has(name) && !ownFortressBlock(bot, cell)) bricks.push({ x: cell.x, y: cell.y, z: cell.z, name });
    if (target === FORTRESS_TARGET && WARPED_BLOCKS.has(name)) {
      // Its floor before a stem or the canopy, then the nearest.
      const rank = (n: string, d: number): number => (n === "warped_nylium" ? 0 : 1000) + d;
      if (!warped || rank(name, distance) < rank(warped.name, warped.d)) warped = { at: { x: cell.x, y: cell.y, z: cell.z }, name, d: distance };
    }
    if (target.blocks.has(name)) {
      if ((!fortress || distance < fortress.distance) && !target.ignore?.(cell.x, cell.y, cell.z)) fortress = { name, at: { x: cell.x, y: cell.y, z: cell.z }, distance };
      continue;
    }
    // 7t: another target's search keeps off a fortress's floors (its wither skeletons and blazes).
    if (FORTRESS_BLOCKS.has(name)) continue;
    if (BASTION_BLOCKS.has(name)) {
      bastionCount++;
      bastionAt ??= { x: cell.x, y: cell.y, z: cell.z };
      // 14e: into the bastion book too (bastion.ts), whatever the target: its zone keeps the walks out.
      noteBastionBlock(bot, cell, name);
      continue;
    }
    // 14e: a ruined portal's obsidian: the bastion bricks by it are the portal's (bastion.ts).
    if (RUIN_BLOCKS.has(name)) noteBastionBlock(bot, cell, name);
    if (!wantFloors || BAD_FLOOR.test(name)) continue;
    // A floor: a full block (not a plant on one: the rays see those too), its top seen from above,
    // room for the body over it (air, or a plant one walks through), no lava or fire beside.
    if (eye.y <= cell.y + 1) continue;
    const ground = bot.blockAt(new Vec3(cell.x, cell.y, cell.z));
    if (!ground || ground.boundingBox !== "block") continue;
    const above = bot.blockAt(new Vec3(cell.x, cell.y + 1, cell.z));
    const head = bot.blockAt(new Vec3(cell.x, cell.y + 2, cell.z));
    if (!roomFor(above) || !roomFor(head)) continue;
    floors.push({ x: cell.x, y: cell.y + 1, z: cell.z, floor: name });
  }
  if (warped) noteWarped(bot, warped.at, warped.name);
  if (brick) noteFortress(bot, brick.at, brick.name);
  if (bricks.length > 0) noteFortressBlocks(bot, bricks);
  // The open profile sees through walls: its own findBlocks, as everywhere in that profile.
  if (!sighted && !fortress) {
    const found = perceivedFindBlocks(bot, target.pattern, { maxDistance: 96, count: target.ignore ? 200 : 1 }).find((f) => !target.ignore?.(f.position.x, f.position.y, f.position.z));
    if (found) fortress = { name: found.name, at: found.position, distance: found.distance };
    if (found && target === FORTRESS_TARGET) noteFortress(bot, found.position, found.name);
  }
  return { fortress, floors, bastion: bastionCount >= 12 && bastionAt ? { count: bastionCount, at: bastionAt } : null };
}

/** Lava or fire in the 8 cells round a stand cell or under them: not a place to stop at. */
function burningBeside(bot: Bot, c: Vec3Like): boolean {
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (const dy of [-1, 0]) {
        const name = bot.blockAt(new Vec3(c.x + dx, c.y + dy, c.z + dz))?.name;
        if (name === "lava" || name === "fire" || name === "soul_fire" || name === "magma_block") return true;
      }
    }
  }
  return false;
}

/** The compass index of a heard sound's direction, or null. */
function soundLead(heard: readonly HeardSound[]): { index: number; what: string; distance: number; height?: string } | null {
  const sign = heard.find((h) => FORTRESS_SOUNDS.has(h.what) && h.direction !== "here");
  if (!sign) return null;
  const index = compassIndex(sign.direction);
  return index === null ? null : { index, what: sign.what, distance: sign.distance, height: sign.height };
}

/** The pie chart's fullest sector, when it has one (a chest's or a spawner's direction within 64). */
function pieLead(bot: Bot): { index: number; count: number } | null {
  const pie = pieChart(bot);
  if (pie.total === 0) return null;
  let best: string | null = null;
  for (const [sector, n] of Object.entries(pie.sectors)) if (n > 0 && (!best || n > pie.sectors[best])) best = sector;
  const index = compassIndex(best ?? undefined);
  return index === null ? null : { index, count: pie.sectors[best!] };
}

/** Few good floors far off in sight, or the feet low: a view worth a pillar. */
export function poorView(floors: readonly FloorCell[], here: Vec3Like): boolean {
  if (here.y < 48) return true;
  let far = 0;
  for (const f of floors) if (f.y >= 45 && Math.hypot(f.x + 0.5 - here.x, f.z + 0.5 - here.z) >= 24) far++;
  return far < 40;
}

/** How high a pillar may go here: free cells over the head (nothing that falls or flows above), at most 8. */
function pillarRoom(bot: Bot): number {
  const feet = bot.entity.position.floored();
  let free = 0;
  for (let dy = 2; dy <= 11; dy++) {
    const b = bot.blockAt(feet.offset(0, dy, 0));
    if (!b || b.boundingBox !== "empty" || /lava|water|fire/.test(b.name)) break;
    free++;
  }
  // The block over the free cells must not fall onto the pillar's top.
  const over = bot.blockAt(feet.offset(0, 2 + free, 0));
  if (over && /gravel|sand|concrete_powder/.test(over.name)) free -= 1;
  return Math.min(8, free - 2);
}

function blocksCarried(bot: Bot): number {
  return bot.inventory.items().filter((i) => PILLAR_BLOCKS.includes(i.name)).reduce((n, i) => n + i.count, 0);
}

/** A pillar's way up, and its way down, at most this long each (5q: in the reach test one look took 86 s). */
const PILLAR_UP_MS = 20000;
const PILLAR_DOWN_MS = 30000;

/** `run` with the context's signal and a time bound of its own: the bound aborts it, the context's abort is thrown. */
async function bounded<T>(ctx: ActionContext, ms: number, run: (c: ActionContext) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  const follow = (): void => stop.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", follow, { once: true });
  const timer = setTimeout(() => stop.abort("the pillar's time"), ms);
  try {
    return await run({ ...ctx, signal: stop.signal });
  } finally {
    clearTimeout(timer);
    ctx.signal.removeEventListener("abort", follow);
  }
}

/** Up a pillar, a look round from its top, and down again with the pickaxe. Null when it could not go up. */
async function pillarLook(ctx: ActionContext, height: number, space?: SeenSpace): Promise<(Look & { from: Vec3Like }) | null> {
  const { bot } = ctx;
  const base = Math.floor(bot.entity.position.y);
  let up = 0;
  try {
    up = (await bounded(ctx, PILLAR_UP_MS, (c) => pillar(c, height))).placed;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    up = Math.max(0, Math.floor(bot.entity.position.y) - base);
  }
  let look: (Look & { from: Vec3Like }) | null = null;
  if (up >= 3) look = { ...lookRound(bot, LOOK_RAYS, true, space), from: posOf(bot) };
  const down = Math.floor(bot.entity.position.y) - base;
  if (down > 0) {
    try {
      await bounded(ctx, PILLAR_DOWN_MS, (c) => pillar(c, -down));
    } catch (error) {
      if (ctx.signal.aborted) throw error;
    }
  }
  return look;
}

/**
 * The hop toward a vantage further than HOP_MAX across (5q): among the floors in sight, one HOP_MIN
 * to HOP_MAX off (across) that brings the bot 8 or more nearer the vantage, not much below the lower
 * of the feet and the vantage (6), not at a spot reached or failed before; the one nearest the
 * vantage, then the one nearest the straight way to it. Null when the vantage is within HOP_MAX or
 * no floor in sight leads that way (the walk then goes to the vantage itself). Pure, for the unit test.
 */
export function hopToward(floors: readonly FloorCell[], here: Vec3Like, vantage: Vec3Like, been: { visited: readonly Vec3Like[]; failed: readonly Vec3Like[] }, openness?: (cell: Vec3Like) => number): FloorCell | null {
  const flat = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x + 0.5 - b.x, a.z + 0.5 - b.z);
  const toVantage = Math.hypot(vantage.x + 0.5 - here.x, vantage.z + 0.5 - here.z);
  if (toVantage <= HOP_MAX) return null;
  const lowest = Math.min(here.y, vantage.y) - 6;
  const dx = vantage.x + 0.5 - here.x;
  const dz = vantage.z + 0.5 - here.z;
  let best: { cell: FloorCell; left: number; off: number } | null = null;
  for (const f of floors) {
    const d = flat(f, here);
    if (d < HOP_MIN || d > HOP_MAX || f.y < lowest || f.y < LOWEST_AHEAD) continue;
    const near = Math.hypot(vantage.x - f.x, vantage.z - f.z);
    if (toVantage - near < 8) continue;
    // 5v: the open-space search counts an open floor up to 8 blocks nearer than it is (the hop by the open ledge).
    const left = openness ? near - 8 * openness(f) : near;
    if (been.visited.some((v) => Math.hypot(v.x - f.x, v.z - f.z) <= 4) || been.failed.some((v) => Math.hypot(v.x - f.x, v.y - f.y, v.z - f.z) <= 4)) continue;
    const off = Math.abs((f.x + 0.5 - here.x) * dz - (f.z + 0.5 - here.z) * dx) / toVantage;
    if (!best || left < best.left - 1 || (Math.abs(left - best.left) <= 1 && off < best.off)) best = { cell: f, left, off };
  }
  return best?.cell ?? null;
}

/** A line of the search's own trail, as an event on the bot ("fortress_search"), for the tests and the record. */
function trail(bot: Bot, line: string): void {
  const target = targetOf(bot);
  bot.emit("fortress_search" as never, (target === FORTRESS_TARGET ? line : `[${target.what}] ${line}`) as never);
}
const at = (p: Vec3Like): string => `${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`;

const round1 = (n: number): number => Math.round(n * 10) / 10;
const posOf = (bot: Bot): Vec3Like => {
  const p = bot.entity.position;
  return { x: round1(p.x), y: round1(p.y), z: round1(p.z) };
};

/**
 * 5v: the open areas in sight as lettered options: floors that hang together (openAreas), not where
 * the search has been or failed, not by a bastion, not low by the lava sea; the best five by how open,
 * big and far they are, spread round. Exported for the views-against-sketch study's samples.
 */
export function listAreaOptions(
  floors: readonly FloorCell[],
  here: Vec3Like,
  space: SeenSpace,
  been: { visited: readonly Vec3Like[]; failed: readonly Vec3Like[]; avoid: readonly Vec3Like[]; failedAreas?: ReadonlyArray<{ at: Vec3Like; from: Vec3Like }>; ground?: SearchedGround },
  boat = false
): SearchOption[] {
  // 9a: an area given up from about here is not offered again (z5d: 16 of its 39 areas with no way to them were the
  // same area again, a few blocks off the one before, from the same spot).
  const givenUpHere = (been.failedAreas ?? []).filter((f) => Math.hypot(f.from.x - here.x, f.from.z - here.z) <= FAILED_AREA_FROM);
  const ranked = openAreas(floors, here, space)
    .filter((a) => a.target.y >= LOWEST_AHEAD)
    .filter((a) => !been.visited.some((v) => Math.hypot(v.x - a.target.x, v.z - a.target.z) <= SAME_SPOT))
    .filter((a) => !been.failed.some((f) => Math.hypot(f.x - a.target.x, f.y - a.target.y, f.z - a.target.z) <= 6))
    .filter((a) => !givenUpHere.some((f) => Math.hypot(f.at.x - a.target.x, f.at.z - a.target.z) <= FAILED_AREA_RADIUS))
    .filter((a) => !been.avoid.some((b) => Math.hypot(b.x - a.target.x, b.z - a.target.z) <= 32))
    // 9a: the ground beyond it searched before counts against it.
    .map((a) => ({ a, searched: been.ground ? been.ground.beyond(here, a.target) : 0 }))
    .map(({ a, searched }) => ({ a, searched, score: a.openness * 40 + Math.min(a.cells, 800) / 40 + Math.min(a.distance, 64) / 4 - Math.min(a.lava, 30) / 2 - SEARCHED_AREA_WEIGHT * searched }))
    .sort((p, q) => q.score - p.score);
  const out: SearchOption[] = [];
  for (const { a, searched } of ranked) {
    if (out.length >= 5) break;
    if (out.some((o) => bearingGap(o.bearing, a.bearing) < 25 && Math.abs((o.distance ?? 0) - a.distance) < 24)) continue;
    const label = String.fromCharCode(65 + out.length);
    out.push({
      label,
      kind: "area",
      text: areaText(label, { distance: a.distance, bearing: a.bearing, y: a.target.y, feetY: here.y, cells: a.cells, openness: a.openness, lava: a.lava, boat, ...(been.ground ? { searched } : {}) }),
      heading: compassOf(a.bearing),
      bearing: a.bearing,
      target: { x: a.target.x, y: a.target.y, z: a.target.z },
      distance: a.distance,
      lava: a.lava,
      openness: a.openness,
      cells: a.cells,
      ...(been.ground ? { searched } : {})
    });
  }
  return out;
}

/** 5v: the search's look round (fortress blocks, floors, a bastion), fed into a seen space: for the study's samples. */
export function searchLook(bot: Bot, space?: SeenSpace): { fortress: Vec3Like | null; floors: FloorCell[] } {
  const look = lookRound(bot, LOOK_RAYS, true, space);
  return { fortress: look.fortress?.at ?? null, floors: look.floors.filter((f) => !burningBeside(bot, f)) };
}

/**
 * Searches the Nether for a fortress until the first fortress block is in sight, the time or the
 * distance runs out, or there is no way on. See the file's head for how.
 */
export async function findFortress(ctx: ActionContext, options: FindFortressOptions = {}, target: SearchTarget = FORTRESS_TARGET): Promise<FindFortressResult> {
  // 7t: the target for the looks of this call (lookRound, the walks' watch, the trail).
  activeTargets.set(ctx.bot, target);
  try {
    return await searchFor(ctx, options, target);
  } finally {
    activeTargets.delete(ctx.bot);
  }
}

async function searchFor(ctx: ActionContext, options: FindFortressOptions, target: SearchTarget): Promise<FindFortressResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const started = Date.now();
  const maxSeconds = Math.min(Math.max(10, options.maxSeconds ?? DEFAULT_SECONDS), MAX_SECONDS);
  if (options.maxSeconds !== undefined && !(Number.isFinite(options.maxSeconds) && options.maxSeconds > 0)) {
    throw new ActionError("invalid_argument", `findFortress maxSeconds must be a positive number, got ${String(options.maxSeconds)}`);
  }
  // 5v: the open-space search, and the navigator that chooses at its decision points (the brain's,
  // with images of the bot's view, when the profile allows images; in sight only). With the model
  // choosing, the legs are shorter (MODEL_LEG): each leg's end is a decision, not a turn to the right.
  const mode = searchMode(options.mode);
  const open = mode === "open";
  // 13k: the model chooses no more in the Nether (the owner's word): only with MC_NETHER_NAVIGATOR=model. Without it the
  // fixed search: every leg a straight run (holdBearing), no decision points.
  const navigator: SearchNavigator | null = open && target.navigator && netherNavigatorWanted() && inSightOnly(perceptionOf(bot)) ? searchNavigatorOf(bot) : null;
  // Not for a search on foot (10l: the pearl hunt walking round in a forest found: no building, no pillaring): its walks as before.
  const fixed = open && !navigator && !target.onFoot;
  const base = Math.min(Math.max(48, options.legBlocks ?? (navigator ? MODEL_LEG : DEFAULT_LEG)), 640);
  const deadline = started + maxSeconds * 1000;
  const dimension = normalizeDimension(bot.game?.dimension);
  // 5v: the record of open space (time and way by 5p's classes) and of the decisions, in every mode.
  const openRecord = { seconds: { open: 0, between: 0, tunnel: 0 }, walked: { open: 0, between: 0, tunnel: 0 } };
  const decisions: NonNullable<FindFortressResult["decisions"]> = [];
  const signs: string[] = [];
  let walked = 0;
  let vantages = 0;
  let pillarLooks = 0;
  let boatDescents = 0;
  let lowestY = bot.entity.position.y;
  // 9a: the warped forests known before this call; one seen in it is named in the signs (where it is, for the pearls).
  const forestsBefore = target === FORTRESS_TARGET && bot.entity ? warpedSightings(bot).map((s) => s.at) : [];
  const result = (extra: Partial<FindFortressResult>): FindFortressResult => {
    const m = memoryOf(bot, target.what);
    if (m) m.last = posOf(bot);
    if (target === FORTRESS_TARGET && dimension === "the_nether" && bot.entity) {
      const here = bot.entity.position;
      for (const s of warpedSightings(bot)) {
        if (forestsBefore.some((b) => Math.hypot(b.x - s.at.x, b.z - s.at.z) <= 24)) continue;
        forestsBefore.push(s.at);
        signs.push(`a warped forest seen at ${s.at.x},${s.at.y},${s.at.z} (${Math.round(Math.hypot(s.at.x - here.x, s.at.z - here.z))} blocks ${compassDirection(here, s.at)} of here): kept for mc.pearlHunt`);
      }
    }
    // 9a: the ground searched in the whole stay, and the ways from here searched least.
    const ground = m && dimension === "the_nether" ? { groundSearched: m.ground.size().searched, leastSearchedWays: leastSearchedWays(m.ground.wayShares(bot.entity.position)) } : {};
    return {
      found: false,
      signs,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      walked: Math.round(walked),
      vantages,
      vantagesInSearch: m?.visited.length ?? 0,
      pillarLooks,
      ...(boatDescents > 0 ? { boatDescents } : {}),
      leg: (m?.leg ?? 0) + 1,
      heading: COMPASS[m?.heading ?? 0],
      lowestY: Math.floor(lowestY),
      position: posOf(bot),
      open: { seconds: { ...openRecord.seconds }, walked: { ...openRecord.walked } },
      // The last few for the model's reading (each with its reason), and how many there were.
      ...(decisions.length > 0 ? { decisions: decisions.slice(-6).map((d) => ({ ...d, ...(d.reason ? { reason: d.reason.slice(0, 120) } : {}) })), decisionsMade: decisions.length } : {}),
      ...ground,
      ...extra
    };
  };
  if (dimension !== "the_nether") return result({ stoppedBecause: "not in the Nether" });

  // The memory of the search: kept from call to call. 9a: for the whole stay in the Nether: `fresh` and a call far
  // from where the last one ended (5q's 160) start the legs again from here, and keep where the search has been and
  // what it saw (z5d to z5g: 5 to 11 `fresh` calls each wiped it, and the searches came back over the same ground).
  const here0 = bot.entity.position.clone();
  const opened = openMemory(memoryOf(bot, target.what), dimension, posOf(bot), !!options.fresh);
  const m = opened.memory;
  if (opened.how === "new") keepMemory(bot, target.what, m);
  // 10a (the owner, 2026-11-25: does the pearl hunt's search avoid places visited already?): another target's search
  // (the forest's) counts the ground the fortress search saw and walked in this stay as searched; the fortress search's
  // own memory is left as it is.
  const fortressGround = target !== FORTRESS_TARGET ? memoryOf(bot, FORTRESS_TARGET.what) : undefined;
  if (fortressGround && fortressGround.dimension === dimension) m.ground.absorb(fortressGround.ground);
  if (opened.how === "legs again") {
    const size = m.ground.size();
    trail(bot, `legs again from ${at(here0)} (${options.fresh ? "fresh" : "far from where the last call ended"}), the ground searched before kept: ${size.searched} cells of 16 searched, ${size.walked} walked, ${m.visited.length} vantages`);
  }

  // The walk measured: steps along the ground twice a second (a teleport or a fall's jump left out).
  let lastSample = bot.entity.position.clone();
  const sampler = setInterval(() => {
    const p = bot.entity.position;
    const step = Math.hypot(p.x - lastSample.x, p.z - lastSample.z);
    if (step < 12) walked += step;
    lastSample = p.clone();
    if (p.y < lowestY) lowestY = p.y;
    // Where the search is, kept as it walks (5q): a call cut off by a reflex ends with a throw, not
    // its result, and the next call measured itself against where the call before had begun; 160 or
    // more from it, it began a new search, leg 1 again (n4 R302: three restarts in 900 s).
    m.last = posOf(bot);
    // 9a: the ground the feet passed, and out of the spot where the last leg turned.
    m.ground.addWalked(p.x, p.z);
    if (m.turnSpot && Math.hypot(p.x - m.turnSpot.x, p.z - m.turnSpot.z) >= SPIN_RADIUS) {
      m.turnSpot = undefined;
      m.spinHeld = false;
    }
  }, 500);
  // 5v: how open the eyes' place is, every 2 s (600 rays to 48: a few ms), the time and the way since
  // the last sample put to its class; the way kept for the sketch.
  let openAt = Date.now();
  let openFrom = bot.entity.position.clone();
  let openClass: OpenClass = eyeOpenness(bot).cls;
  const openSampler = setInterval(() => {
    try {
      const p = bot.entity.position;
      const step = Math.hypot(p.x - openFrom.x, p.z - openFrom.z);
      openRecord.seconds[openClass] += (Date.now() - openAt) / 1000;
      if (step < 24) openRecord.walked[openClass] += step;
      openAt = Date.now();
      openFrom = p.clone();
      openClass = eyeOpenness(bot).cls;
      // Not by the lava sea (5v: the counted set's R back to an open place at y 35, 10 below the feet,
      // walked the bot onto magma by the lava sea, and the off_magma reflex's step into lava killed it).
      if (open && openClass === "open" && bot.entity.onGround && p.y >= LOWEST_AHEAD) {
        const places = (m.openPlaces ??= []);
        const lastPlace = places[places.length - 1];
        if (!lastPlace || Math.hypot(lastPlace.x - p.x, lastPlace.z - p.z) >= 8) places.push({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
        if (places.length > 40) places.splice(0, places.length - 40);
      }
      if (open) {
        const way = (m.way ??= []);
        const lastWay = way[way.length - 1];
        if (!lastWay || Math.hypot(lastWay.x - p.x, lastWay.z - p.z) >= 2) way.push(posOf(bot));
        if (way.length > 3000) way.splice(0, way.length - 3000);
      }
    } catch {
      // the bot gone: the search ends by itself
    }
  }, OPEN_SAMPLE_MS);

  const found = (f: NonNullable<Look["fortress"]>, from: Vec3Like): FindFortressResult => {
    const eye = eyePosition(bot);
    const dx = f.at.x + 0.5 - eye.x;
    const dz = f.at.z + 0.5 - eye.z;
    const angle = (Math.atan2(dx, -dz) * 180) / Math.PI;
    return result({ found: true, block: f.name, at: f.at, distance: Math.round(f.distance), direction: COMPASS[((Math.round(angle / 45) % 8) + 8) % 8], seenFrom: from });
  };

  /** Rounds in a row that moved the bot less than 4 blocks, over the turns of the legs. */
  let stuckRounds = 0;
  /** Straight-on walks in a row from where the view was poor (a tunnel of its own). */
  let tunnelled = 0;
  /**
   * Walks to the first of the picks it can reach (or that takes it 8 on); whether it moved. A pick
   * further than HOP_MAX across is walked to by a hop (hopToward) when a floor in sight leads that
   * way: the hop is the walk, and the next round looks again from there. A fortress seen on the way
   * is kept in `onWay`.
   */
  const onWay: { saw: Look["fortress"]; from: Vec3Like } = { saw: null, from: posOf(bot) };
  const walkToPicks = async (picks: Array<FloorCell & { score: number }>, floors: readonly FloorCell[] = []): Promise<boolean> => {
    const from = bot.entity.position.clone();
    for (const pick of picks) {
      if (Date.now() >= deadline - 3000) return false;
      const hop = hopToward(floors, from, pick, { visited: m.visited, failed: m.failed }, openness);
      const to = hop ?? pick;
      const outcome = await walkWatching(ctx, to, deadline, 2, !!m.run && runKnobs.vantageBridges && !target.onFoot);
      if (outcome.saw) {
        onWay.saw = outcome.saw;
        onWay.from = outcome.from;
        return true;
      }
      const there = Math.hypot(bot.entity.position.x - to.x - 0.5, bot.entity.position.y - to.y, bot.entity.position.z - to.z - 0.5) <= 4;
      if (there) {
        m.visited.push({ x: to.x, y: to.y, z: to.z });
        vantages++;
      } else m.failed.push({ x: to.x, y: to.y, z: to.z });
      if (there || Math.hypot(bot.entity.position.x - from.x, bot.entity.position.z - from.z) >= 8) {
        m.blocked = 0;
        stuckRounds = 0;
        return true;
      }
    }
    return false;
  };
  let pieLeads = 0;
  let soundLeads = 0;
  /** 5v: the pie chart's way the model chose against (weighPie): not a lead again in this call. */
  let pieDeclined = -1;
  /** 12o (deltaWay.ts): this round's reading of a basalt delta about the bot, and the magma cubes about. */
  let delta: DeltaReading | null = null;
  let cubesAbout = 0;

  // 5v: the open-space search's own steps (none of them in the "line" mode).
  // 9a: the memory's own, for the whole stay (5v's was the bot's, new with each new search).
  const space = open ? (m.space ??= new SeenSpace()) : undefined;
  if (open) openWalks.add(bot);
  const openness = space ? (c: Vec3Like): number => space.openness(c) : undefined;
  /** A new leg from here that way (the leg's count stays). */
  const newLeg = (heading: number, here: Vec3): void => {
    m.heading = heading;
    m.legFrom = { x: here.x, z: here.z };
    m.bestProgress = 0;
    m.stalled = 0;
    m.blocked = 0;
  };
  const areaOptions = (floors: readonly FloorCell[], here: Vec3): SearchOption[] => (space ? listAreaOptions(floors, here, space, m, !!carriedBoat(bot)) : []);
  /** The images for a decision: four views round and the sketch, or the view the search heads and the sketch, or the sketch. */
  const decisionImages = async (count: number, options: readonly SearchOption[], here: Vec3, heading: number): Promise<DecisionImage[]> => {
    const images: DecisionImage[] = [];
    const marks = options.flatMap((o) => (o.target ? [{ x: o.target.x + 0.5, y: o.target.y + 1.2, z: o.target.z + 0.5, label: o.label }] : []));
    const ways = count >= 5 ? [0, 2, 4, 6] : count >= 2 ? [heading] : [];
    for (const w of ways) {
      throwIfAborted(ctx);
      const v = await renderViewAsync(bot, { yaw: (-w * Math.PI) / 4, pitch: VIEW_PITCH, width: 512, height: 288, marks, caption: COMPASS[w] });
      images.push({ what: `the view ${COMPASS[w]}`, png: v.png, ms: v.ms });
    }
    if (space && count >= 1) {
      const sketch = renderSketch(space, {
        here,
        heading: Math.max(0, m.heading) * 45,
        trail: m.way ?? [],
        marks: options.flatMap((o) => (o.target ? [{ x: o.target.x, z: o.target.z, label: o.label }] : [])),
        leads: options.filter((o) => o.kind === "lead").map((o) => ({ bearing: o.bearing, label: o.label })),
        avoid: m.avoid
      });
      images.push({ what: `the sketch (north up, ${sketch.span} blocks across)`, png: sketch.png, ms: sketch.ms });
    }
    return images;
  };
  /** One decision by the navigator (the model): null when there is none now or its answer names nothing. */
  const ask = async (why: DecisionWhy, at0: Vec3, options: SearchOption[], defaultChoice: string, heading: number, again = true): Promise<{ answer: { choice: string; how: WayHow; reason: string }; option?: SearchOption; heading?: number } | null> => {
    if (!navigator) return null;
    const count = navigator.allowance(why);
    if (count <= 0) return null;
    // 9t (z9p-s4, 231.32 and 231.69 min): not stood for the model's decision (seconds) in the sight of a ghast firing at the
    // bot: the run stood twice at a dead end on the lava sea's shore for it, three hits and the fires under it. On foot out
    // of its sight first (or back along the way the search came), then the decision there.
    let here = at0;
    const firing = ghastFiringLately(bot, GHAST_FIRING_MS);
    if (firing && ghastSeesBot(bot, firing.eyes)) {
      const away = await walkOutOfGhastSight(ctx, firing.eyes, { trail: m.way ?? [] });
      trail(bot, `decision (${why}) under a ghast's fire at ${at(here)}: ${away ?? "nowhere out of its sight in reach: asked where it stands"}`);
      throwIfAborted(ctx);
      if (away) here = bot.entity.position.clone();
    }
    const images = await decisionImages(count, options, here, heading);
    const view = eyeOpenness(bot);
    const state = [
      `Decision: ${why}. The bot stands at ${at(here)} (its feet's y ${Math.floor(here.y)}) in the Nether, ${Math.round((Date.now() - started) / 1000)} s into this search call (${Math.round((deadline - Date.now()) / 1000)} s left), ${Math.round(walked)} blocks walked in it, on leg ${m.leg + 1} heading ${COMPASS[m.heading]}.`,
      `Here the eyes see ${view.cls === "open" ? "far: an open place" : view.cls === "tunnel" ? "little: a tunnel or a pocket" : "some way"} (${Math.round(view.share32 * 100)} % of the rays reach 32 blocks).`,
      `Signs so far: ${signs.join("; ") || "none"}. Places reached in this search: ${m.visited.length}; areas given up: ${m.failed.length}.`,
      // 9a: what the search has searched (seen or walked) in this stay, each way from here, 64 to 192 blocks out.
      `The ground searched before each way from here (seen or walked in this stay, 64 to 192 blocks out), the least first: ${waysText(m.ground.wayShares(here))}. Choose ground not searched yet.`,
      // 12o: in a basalt delta, the way out of it (deltaWay.ts).
      ...(delta ? [deltaLine(delta, cubesAbout)].filter((l): l is string => !!l) : [])
    ].join("\n");
    // 9a: the compass ways it may name: those searched least, the leg's own and the rule's (not back over searched ground).
    // 12o: in a basalt delta also the ways out of it.
    const outWays = delta?.inDelta ? delta.outWays.map((i) => COMPASS[i]) : [];
    const ways = [...new Set([...leastSearchedWays(m.ground.wayShares(here)), ...outWays, COMPASS[m.heading], COMPASS[heading]])].filter((w): w is (typeof COMPASS)[number] => !!w);
    // 9t: a ghast's fire coming at the bot in its sight while the model thinks: the decision given up there (the bot stood
    // for it), out of its sight on foot, then asked again from there once (after that the rule decides).
    const thinking = new AbortController();
    const passOn = (): void => thinking.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", passOn, { once: true });
    const since = Date.now();
    let fired: { eyes: Vec3 } | null = null;
    const watch = setInterval(() => {
      const f = ghastFiringLately(bot, GHAST_FIRING_MS);
      if (!fired && f && f.at >= since && ghastSeesBot(bot, f.eyes)) {
        fired = f;
        thinking.abort("a ghast's fire");
      }
    }, 100);
    let outcome: Awaited<ReturnType<SearchNavigator["choose"]>>;
    try {
      // 10k: the model choosing the way is a wait of its own (standstill.ts).
      outcome = await waitingOnPurpose(bot, "the model choosing the way", () => navigator.choose({ why, state, options, defaultChoice, images, ways }, thinking.signal));
    } finally {
      clearInterval(watch);
      ctx.signal.removeEventListener("abort", passOn);
    }
    throwIfAborted(ctx);
    const cutBy = fired as { eyes: Vec3 } | null;
    if (cutBy) {
      const away = await walkOutOfGhastSight(ctx, cutBy.eyes, { trail: m.way ?? [] });
      trail(bot, `decision (${why}) at ${at(here)} given up for a ghast's fire: ${away ?? "nowhere out of its sight in reach"}${again ? ", asked again" : ", the rule decides"}`);
      throwIfAborted(ctx);
      return again ? ask(why, bot.entity.position.clone(), options, defaultChoice, heading, false) : null;
    }
    const read = outcome.answer ? readChoice(outcome.answer, options, ways) : null;
    const renderMs = images.reduce((n, i) => n + i.ms, 0);
    trail(bot, `decision (${why}) at ${at(here)}: ${options.map((o) => o.label).join(" ") || "no options"}, ${images.length} images (${renderMs} ms to render); ${outcome.answer ? `the model: ${outcome.answer.choice} (${outcome.answer.how})${read ? "" : " [names nothing]"}: ${outcome.answer.reason.slice(0, 200)}` : `no answer (${outcome.error ?? "none"})`}; ${outcome.ms} ms, ${outcome.inputTokens} tokens in, ${outcome.outputTokens} out`);
    if (!outcome.answer || !read) return null;
    return { answer: outcome.answer, ...read };
  };
  const takeArea = (o: SearchOption, how: WayHow, here: Vec3, why: DecisionWhy, by: "model" | "rule", reason?: string): void => {
    m.target = { ...o.target!, how, label: o.label, fails: 0, rounds: 0 };
    // Back to the last open place: from there the leg turns (not on the way back further).
    if (o.label === "R") m.turn = true;
    else newLeg(o.heading, here);
    decisions.push({ why, by, choice: o.label, how, ...(reason ? { reason: reason.slice(0, 200) } : {}) });
    trail(bot, `to the area ${o.label} (${by}, ${how}): ${o.text}`);
  };
  /** A way chosen with no place: a new leg that way; "tunnel": first 24 straight through the rock. */
  const takeWay = (heading: number, how: WayHow, here: Vec3, why: DecisionWhy, by: "model" | "rule", reason?: string): void => {
    newLeg(heading, here);
    if (how === "tunnel") {
      const v = headingVector(heading);
      // At a fortress's height: a tunnel from low down climbs (5v: one run's tunnels at the feet's
      // height went down 30 blocks in six, each ending a block or two lower).
      m.target = { x: Math.floor(here.x + v.x * 24), y: Math.min(Math.max(Math.floor(here.y), TUNNEL_LOW), GOOD_FLOOR.high - 16), z: Math.floor(here.z + v.z * 24), how, label: COMPASS[heading], fails: 0, rounds: TARGET_ROUNDS - 2 };
    }
    decisions.push({ why, by, choice: COMPASS[heading], how, ...(reason ? { reason: reason.slice(0, 200) } : {}) });
  };
  /** The start or a leg's end: the model chooses the way, else the default rule (the best open area that way). */
  const decideWay = async (why: "start" | "leg end", floors: readonly FloorCell[], here: Vec3): Promise<void> => {
    const options = areaOptions(floors, here);
    const ruleHeading = m.heading;
    // 12o: in a basalt delta with a way out in sight the start's rule keeps to that way (its heading), as a leg's end does.
    const outOfDelta = !!delta?.inDelta && delta.outWays.length > 0;
    const rule = defaultArea(options, ruleHeading * 45, why === "start" && !outOfDelta ? 180 : 60);
    // The view toward the way the rule would take (an area's), else along the heading.
    const asked = await ask(why, here, options, rule ? rule.label : COMPASS[ruleHeading], rule ? rule.heading : ruleHeading);
    if (asked?.option?.target) return takeArea(asked.option, asked.answer.how, here, why, "model", asked.answer.reason);
    if (asked?.heading !== undefined) return takeWay(asked.heading, asked.answer.how, here, why, "model", asked.answer.reason);
    if (rule) return takeArea(rule, rule.lava !== undefined && rule.lava >= 2 ? "bridge" : "walk", here, why, "rule");
    decisions.push({ why, by: "rule", choice: COMPASS[ruleHeading] });
  };
  /** A dead end (nothing ahead or aside led on): an open area any way, by the model or the rule; false: on through the rock as before. */
  const deadEnd = async (floors: readonly FloorCell[], here: Vec3): Promise<boolean> => {
    const options = areaOptions(floors, here);
    // The way back to the last open place on the way, when the eyes see little here (5v: one run's
    // model tunnelled on six times from a pocket with nothing open in sight, down to y 36).
    const back = backOption(here);
    if (back) options.push(back);
    const rule = defaultArea(options.filter((o) => o !== back), m.heading * 45, 135) ?? (back && tunnelled >= BACK_AFTER_TUNNELS ? back : null);
    const asked = await ask("dead end", here, options, rule ? rule.label : `${COMPASS[m.heading]} (on through the rock)`, rule ? rule.heading : m.heading);
    if (asked?.option?.target) {
      takeArea(asked.option, asked.answer.how, here, "dead end", "model", asked.answer.reason);
      return true;
    }
    if (asked?.heading !== undefined) {
      takeWay(asked.heading, asked.answer.how, here, "dead end", "model", asked.answer.reason);
      return asked.answer.how === "tunnel" || asked.heading !== m.heading;
    }
    if (rule) {
      takeArea(rule, rule.lava !== undefined && rule.lava >= 2 ? "bridge" : "walk", here, "dead end", "rule");
      return true;
    }
    return false;
  };
  /** "R": back to the last open place on the way (16 or more off, the eyes not in the open here), or null. */
  const backOption = (here: Vec3): SearchOption | null => {
    if (eyeOpenness(bot).cls === "open") return null;
    const place = backPlace(m.openPlaces ?? [], here, m.failed, m.failedAreas ?? []);
    if (!place) return null;
    const distance = Math.hypot(place.x + 0.5 - here.x, place.z + 0.5 - here.z);
    const bearing = (((Math.atan2(place.x + 0.5 - here.x, -(place.z + 0.5 - here.z)) * 180) / Math.PI) + 360) % 360;
    const dy = place.y - Math.floor(here.y);
    return {
      label: "R",
      kind: "area",
      text: `R: back to the last open place on the way walked (the eyes saw far there), ${Math.round(distance)} off ${COMPASS[compassOf(bearing)]} (bearing ${Math.round(bearing)}), y ${place.y} (${dy === 0 ? "at your feet's height" : dy > 0 ? `${dy} above your feet` : `${-dy} below your feet`}); from there another way`,
      heading: compassOf(bearing),
      bearing,
      target: { x: place.x, y: place.y, z: place.z },
      distance,
      lava: 0,
      openness: 0,
      cells: 0
    };
  };
  /** The pie chart's lead weighed against the open areas in sight, by the model: true follows the lead. */
  const weighPie = async (pie: { index: number; count: number }, floors: readonly FloorCell[], here: Vec3): Promise<boolean> => {
    if (!navigator) return true;
    const areas = areaOptions(floors, here);
    if (areas.length === 0) return true;
    const pieOption: SearchOption = {
      label: "pie",
      kind: "lead",
      text: `pie: the pie chart shows ${pie.count} block entities (chests, spawners) within 64 blocks to the ${COMPASS[pie.index]}, through walls; a fortress has them, so do bastions and ruined portals; the search would go that way, through the rock if no floor in sight leads there`,
      heading: pie.index,
      bearing: pie.index * 45
    };
    const asked = await ask("leads", here, [pieOption, ...areas], "pie", pie.index);
    if (!asked || asked.option?.label === "pie") {
      if (asked) decisions.push({ why: "leads", by: "model", choice: "pie", how: asked.answer.how, reason: asked.answer.reason.slice(0, 200) });
      return true;
    }
    if (asked.option?.target) takeArea(asked.option, asked.answer.how, here, "leads", "model", asked.answer.reason);
    else if (asked.heading !== undefined) takeWay(asked.heading, asked.answer.how, here, "leads", "model", asked.answer.reason);
    pieDeclined = pie.index;
    return false;
  };
  /**
   * Toward the area chosen (m.target): on the ground by the openest floor in sight that brings the
   * bot nearer (a hop of up to 24), else to the area itself; with lava between and no way on land, a
   * lava bridge (goTo's bridged way, mc.bridge's routine); "tunnel" straight through the rock. Given
   * up after two walks that got nowhere or TARGET_ROUNDS rounds.
   */
  const towardTarget = async (floors: readonly FloorCell[], here: Vec3): Promise<void> => {
    const t = m.target!;
    const flat = Math.hypot(t.x + 0.5 - here.x, t.z + 0.5 - here.z);
    if (flat <= 6 || t.rounds >= TARGET_ROUNDS) {
      trail(bot, `the area ${t.label} at ${at(t)}: ${flat <= 6 ? "reached" : `given up after ${t.rounds} rounds, ${Math.round(flat)} off`}`);
      if (flat <= 6) m.visited.push({ x: t.x, y: t.y, z: t.z });
      else {
        m.failed.push({ x: t.x, y: t.y, z: t.z });
        (m.failedAreas ??= []).push({ at: { x: t.x, y: t.y, z: t.z }, from: posOf(bot) });
      }
      m.target = undefined;
      return;
    }
    t.rounds += 1;
    const from = bot.entity.position.clone();
    const goal: FloorCell = { x: t.x, y: t.y, z: t.z, floor: "" };
    let outcome: Awaited<ReturnType<typeof walkWatching>>;
    if (t.how === "tunnel") outcome = await crossWatching(ctx, goal, deadline, "tunnel");
    else {
      const hop = hopToward(floors, here, goal, { visited: m.visited, failed: m.failed }, openness);
      outcome = await walkWatching(ctx, hop ?? goal, deadline);
      const moved = Math.hypot(bot.entity.position.x - from.x, bot.entity.position.z - from.z);
      if (!outcome.saw && moved < 4 && (t.how === "bridge" || (space?.lavaBetween(here, goal) ?? 0) >= 2)) outcome = await crossWatching(ctx, hop ?? goal, deadline, "bridge");
    }
    if (outcome.saw) {
      onWay.saw = outcome.saw;
      onWay.from = outcome.from;
      return;
    }
    if (Math.hypot(bot.entity.position.x - from.x, bot.entity.position.z - from.z) >= 4) {
      stuckRounds = 0;
      return;
    }
    t.fails += 1;
    if (t.fails >= 2) {
      trail(bot, `the area ${t.label} at ${at(t)}: no way to it (${t.how})`);
      m.failed.push({ x: t.x, y: t.y, z: t.z });
      (m.failedAreas ??= []).push({ at: { x: t.x, y: t.y, z: t.z }, from: posOf(bot) });
      m.target = undefined;
    }
  };
  /**
   * 10a: a fortress the eyes saw on this visit, whatever ran then (fortressSight.ts), is walked back to before any search:
   * to where it was seen from (a place the bot stood on, from which it was in sight), leg after leg of the search's own
   * walk (the eyes' watch stops it when a fortress block comes into sight; the floor rule holds). A leg that gets less
   * than 8 nearer counts against the sighting (left after FORTRESS_FAILS_MAX); where it was seen from with no fortress
   * block in sight, it is left at once. Then, or with `fresh`, the search as before.
   */
  const backToKept = async (): Promise<FindFortressResult | null> => {
    if (target !== FORTRESS_TARGET || options.fresh) return null;
    for (let leg = 0; leg < KEPT_LEGS; leg++) {
      if (Date.now() >= deadline - 3000) return null;
      const s = fortressToWalk(bot);
      if (!s) return null;
      const look = lookRound(bot, LOOK_RAYS, false);
      if (look.fortress) return found(look.fortress, posOf(bot));
      const goal: FloorCell = { x: s.from.x, y: s.from.y, z: s.from.z, floor: "" };
      const offGoal = (): number => Math.hypot(bot.entity.position.x - goal.x - 0.5, bot.entity.position.z - goal.z - 0.5);
      const before = offGoal();
      const what = `the fortress seen ${agoText(Date.now() - s.seenAt)} at ${at(s.at)} (from ${at(s.from)})`;
      if (before <= 4) {
        fortressWalkFailed(bot, s, true);
        trail(bot, `${what}: where it was seen from, no fortress block in sight: left`);
        signs.push(`${what}: not in sight from there any more, searched anew`);
        continue;
      }
      trail(bot, `back to ${what}, ${Math.round(before)} off: kept by the eyes, no new search`);
      const outcome = await walkWatching(ctx, goal, deadline);
      if (outcome.saw) {
        signs.push(`walked back to ${what}`);
        return found(outcome.saw, outcome.from);
      }
      const after = offGoal();
      if (before - after < 8 && after > 4) {
        fortressWalkFailed(bot, s);
        if ((s.failed ?? 0) >= FORTRESS_FAILS_MAX) {
          trail(bot, `${what}: no way back to it (${outcome.error ?? `${Math.round(after)} off`}): left`);
          signs.push(`no way back to ${what}: searched anew`);
        }
      }
    }
    return null;
  };
  // 14h (netherOut.ts, z13u-s3: the search among blazes took the last 7 meals 439 blocks from the portal): under the mark of
  // the way back the search stops for food, before the walk back to a fortress kept and at every round; over it, as before.
  const foodStop = (): FindFortressResult | null => {
    const reading = outReadingOf(bot);
    const why = reading ? outWhy(reading) : null;
    if (!reading || !why) return null;
    trail(bot, `${why}: the search stops, out for food`);
    return result({ stoppedBecause: why, next: outNext(reading) });
  };
  try {
    const fed = foodStop();
    if (fed) return fed;
    const back = await backToKept();
    if (back) return back;
    for (;;) {
      // A real yield each round (the event loop, not only microtasks): a walk that fails at once must
      // not keep the bot's physics and keepalives waiting.
      await sleep(ctx, 50);
      const seenOnWay = onWay.saw as Look["fortress"];
      if (seenOnWay) return found(seenOnWay, onWay.from);
      // A copy: the bot's own position object moves with it.
      const here = bot.entity.position.clone();
      const look = lookRound(bot, LOOK_RAYS, true, space);
      if (look.fortress) return found(look.fortress, posOf(bot));
      if (look.bastion && !m.avoid.some((a) => Math.hypot(a.x - look.bastion!.at.x, a.z - look.bastion!.at.z) < 32)) {
        m.avoid.push(look.bastion.at);
        signs.push(`a bastion's blocks seen at ${look.bastion.at.x},${look.bastion.at.y},${look.bastion.at.z} (kept away from)`);
      }
      // 14e (z13p-s6: the straight run and the pie chart's lead went north through the rock into a bastion seen once 19 off):
      // the bastion zones known (bastion.ts): no leg, lead, hop or vantage into one; from inside one only out of it. 14l: and
      // with all the rods carried the fortresses' (z13v-s6: the hunt's search outward ran from the spawner onto the bridges),
      // never for the fortress search itself (the rods' place).
      const zones: BastionZone[] = bastionKnobs.search ? bastionZones(bot).filter((z) => z.kind !== "fortress" || target !== FORTRESS_TARGET) : [];
      const intoZones = zones.length > 0 ? headingsIntoZones(zones, here, ZONE_AHEAD) : new Set<number>();
      const zoneHere = zones.length > 0 ? zoneAt(zones, here) : null;
      for (const z of zones) {
        const sign = z.kind === "fortress" ? `a fortress's zone about ${z.x},${z.z} (${FORTRESS_MARGIN} round its blocks, the rods carried: kept out of)` : `a bastion's zone about ${z.x},${z.z} (${z.radius} round it: kept out of)`;
        if (!signs.includes(sign) && signs.filter((x) => /^a (bastion|fortress)'s zone/.test(x)).length < 3) signs.push(sign);
      }
      if (Date.now() >= deadline) return result({ stoppedBecause: "time" });
      if (options.maxBlocks !== undefined && walked >= options.maxBlocks) return result({ stoppedBecause: "distance" });
      if (bot.health <= LOW_HEALTH) return result({ stoppedBecause: `low health (${Math.round(bot.health)}): eat and heal first` });
      const fedNow = foodStop();
      if (fedNow) return fedNow;
      // 12o (deltaWay.ts): in a basalt delta (its floors in sight, its cubes about) the legs lead out of it: the first leg
      // and each turn toward the ground beyond it in sight, the model's decisions told so.
      // 12m: only the cubes the bot knows of (mobKnown.ts: seen, heard with nothing between, its hit).
      cubesAbout = knownHostiles(bot, 32, "magma_cube").length;
      const deltaNow = readDelta(look.floors, here, cubesAbout);
      delta = deltaNow;
      const outOfDelta = deltaNow.inDelta && deltaNow.outWays.length > 0 ? new Set(deltaNow.outWays) : null;

      // The leg: the first one the most open way in sight (or the one asked for); then the square.
      // 9a: of the open ways the one searched least (the most open where none was searched yet).
      if (m.heading < 0) {
        // Only among the open ways (none open: the most open, as before 9a).
        const openSet = openWaySet(look.floors, here);
        const openOnes = openWays(look.floors, here).filter((i) => openSet.has(i));
        m.heading = compassIndex(options.direction) ?? (outOfDelta ? deltaNow.outWays[0] : openOnes.length > 0 ? freshestWay(m.ground.wayShares(here), openOnes) : mostOpenHeading(look.floors, here));
        m.legFrom = { x: here.x, z: here.z };
        // 5v: the start's way chosen among the open areas in sight (the model with the views, or the rule).
        if (open && !fixed && compassIndex(options.direction) === null) await decideWay("start", look.floors.filter((f) => !burningBeside(bot, f)), here);
      }
      // 13k: the fixed search's legs are straight runs: the first from the start's way (the least searched open way, the
      // way out of a basalt delta, or the one asked for).
      if (fixed && !m.run) {
        m.run = { heading: m.heading, from: { x: here.x, z: here.z }, fails: 0, side: 0 };
        m.runs = (m.runs ?? 0) + 1;
        newLeg(m.heading, here);
        m.target = undefined;
        trail(bot, `a straight run ${COMPASS[m.heading]} for ${RUN_BLOCKS} from ${at(here)} (its open floors ahead, else on through: a tunnel at y ${RUN_Y}, a tower, a bridge); searched each way ${waysText(m.ground.wayShares(here))}`);
      }
      // 13k: a straight run on: the leg is its bearing and does not turn until the run has gone RUN_BLOCKS along it (or its
      // hops through the rock got nowhere RUN_FAILS times in a row).
      if (m.run) {
        const rv = headingVector(m.run.heading);
        const along = (here.x - m.run.from.x) * rv.x + (here.z - m.run.from.z) * rv.z;
        if (along >= RUN_BLOCKS || m.run.fails >= RUN_FAILS) {
          const ended = m.run;
          m.deadRuns = along < 8 && ended.fails >= RUN_FAILS ? (m.deadRuns ?? 0) + 1 : 0;
          if (m.deadRuns >= DEAD_RUNS) {
            m.deadRuns = 0;
            m.run = undefined;
            trail(bot, `${DEAD_RUNS} straight runs in a row from ${at(here)} got nowhere (six hops each, every way round): no way on from here`);
            return result({ stoppedBecause: `no way on: ${DEAD_RUNS} straight runs from here, every way round, got nowhere through the rock (six hops each)` });
          }
          trail(bot, `the straight run ${COMPASS[ended.heading]} ends after ${Math.round(along)} of ${RUN_BLOCKS} (${along >= RUN_BLOCKS ? "its length" : `${ended.fails} hops on got nowhere`}) at ${at(here)}`);
          m.run = undefined;
          m.turns = [];
          if (fixed) {
            // The next run: on the same bearing when its ground ahead is not searched more than the others', else the
            // nearest way round that is (never straight back); out of a basalt delta first when in one (12o).
            const shares = m.ground.wayShares(here);
            const inDeltaNow = readDelta(look.floors, here, knownHostiles(bot, 32, "magma_cube").length);
            const way = nextRunWay(shares, ended.heading, along < RUN_BLOCKS, inDeltaNow.inDelta ? inDeltaNow.outWays : undefined);
            m.leg += 1;
            m.run = { heading: way, from: { x: here.x, z: here.z }, fails: 0, side: 0 };
            m.runs = (m.runs ?? 0) + 1;
            newLeg(way, here);
            trail(bot, `a straight run ${COMPASS[way]} for ${RUN_BLOCKS} from ${at(here)}; searched each way ${waysText(shares)}`);
          } else m.turn = true;
        } else {
          m.heading = m.run.heading;
          m.turn = false;
          m.stalled = 0;
          m.blocked = 0;
          m.target = undefined;
          runProgress(m.run, along);
        }
      }
      let legVec = headingVector(m.heading);
      const progress = (here.x - m.legFrom.x) * legVec.x + (here.z - m.legFrom.z) * legVec.z;
      // A leg that has gone its length turns; so does one that got nowhere along it in three rounds
      // (the vantages that way all reached, or a dead end), or found no way on twice.
      if (progress > m.bestProgress + 12) {
        m.bestProgress = progress;
        m.stalled = 0;
      } else m.stalled += 1;
      const byLength = progress >= legLength(m.leg, base) && !m.run;
      const turning = m.run ? { spun: false as const } : legTurn(m, here, byLength, m.blocked >= 2 || m.stalled >= 3, () => m.ground.wayShares(here), outOfDelta ?? openWaySet(look.floors, here));
      if (turning.spun && !m.spinHeld) {
        m.spinHeld = true;
        trail(bot, `the leg ${m.leg + 1} ${COMPASS[m.heading]} stalled where the last leg turned (${at({ ...m.turnSpot!, y: here.y })}): no new leg here`);
      }
      if (turning.way !== undefined) {
        const way = turning.way;
        const right = (m.heading + 2) % 8;
        trail(bot, `the leg ${m.leg + 1} ${COMPASS[m.heading]} turns after ${Math.round(Math.max(m.bestProgress, progress))} of ${legLength(m.leg, base)} (${byLength ? "its length" : m.turn ? "turned" : m.blocked >= 2 ? "blocked" : "stalled"}) to ${COMPASS[way]}${way === right ? "" : ` (not ${COMPASS[right]}: searched each way ${waysText(turning.shares!)})`}`);
        m.turn = false;
        m.leg += 1;
        m.heading = way;
        m.legFrom = { x: here.x, z: here.z };
        m.blocked = 0;
        m.bestProgress = 0;
        m.stalled = 0;
        m.turnSpot = { x: here.x, z: here.z };
        m.spinHeld = false;
        legVec = headingVector(m.heading);
        // 13k: the legs turned CIRCLE_TURNS times in one place: one bearing for a straight run, the ground searched least
        // any way from here (rock or open: in rough ground the open ways are the ones it kept coming back over).
        const turns = (m.turns ??= []);
        turns.push({ x: here.x, z: here.z });
        if (turns.length > TURNS_KEPT) turns.splice(0, turns.length - TURNS_KEPT);
        if (circling(turns, here)) {
          const shares = m.ground.wayShares(here);
          const runWay = freshestWay(shares, turnOrder(m.heading, false), 0.05);
          m.run = { heading: runWay, from: { x: here.x, z: here.z }, fails: 0, side: 0 };
          m.runs = (m.runs ?? 0) + 1;
          m.turns = [];
          m.target = undefined;
          newLeg(runWay, here);
          legVec = headingVector(m.heading);
          trail(bot, `the last ${CIRCLE_TURNS} legs turned within ${CIRCLE_RADIUS} of one place: a straight run ${COMPASS[runWay]} for ${RUN_BLOCKS} (its open floors ahead, else through the rock at y ${RUN_Y}); searched each way ${waysText(shares)}`);
        }
        // 5v: the leg's end: the next way chosen (the model with the views, or the rule) instead of the turn to the right alone.
        if (open && !m.target && !m.run) {
          await decideWay("leg end", look.floors.filter((f) => !burningBeside(bot, f)), here);
          legVec = headingVector(m.heading);
        }
      }

      // 14l: in a fortress's zone (the rods carried), out of it first by the walk's own way to the nearest place outside (its
      // steps on the fortress's blocks cost: off them where a way is), once from about here; then the legs from there, a new
      // round from where the walk ended (the drill's z13v: a walk that got 3 on left the round's place stale, the hop's goal
      // 21 off and walked slice by slice in the cage).
      if (outWalkKnobs.on && zoneHere?.kind === "fortress" && !(m.outTried ??= []).some((p) => Math.hypot(p.x - here.x, p.z - here.z) < OUT_TRIED_NEAR)) {
        m.outTried.push({ x: here.x, z: here.z });
        if (Date.now() >= deadline - 3000) return result({ stoppedBecause: "time" });
        const out = await walkOutWatching(ctx, zones, deadline);
        const p = bot.entity.position;
        const still = zoneAt(zones, p);
        trail(bot, `out of the fortress's zone about ${zoneHere.x},${zoneHere.z} first (the rods carried): ${out.error ? `${out.error.slice(0, 160)}; ` : ""}at ${at(p)}, ${still ? `still in it, ${Math.round(depthIn(still, p))} deep (from ${Math.round(depthIn(zoneHere, here))})` : "out of it"}`);
        if (out.saw) {
          onWay.saw = out.saw;
          onWay.from = out.from;
        }
        if (out.saw || Math.hypot(p.x - here.x, p.z - here.z) >= 4 || outWalkKnobs.staged) continue;
      }
      // 14e: a leg (a straight run's bearing too) into a bastion's zone, or not out of the one the bot is in, turns away.
      if (intoZones.has(m.heading)) {
        const way = awayFromZones(m.heading, intoZones);
        const z = zoneHere ?? zones.find((zz) => walkInto([zz], here, { x: here.x + headingVector(m.heading).x * ZONE_AHEAD, z: here.z + headingVector(m.heading).z * ZONE_AHEAD })) ?? zones[0];
        if (way !== null && way !== m.heading) {
          trail(bot, `the leg ${m.leg + 1} ${COMPASS[m.heading]} ${zoneHere ? "does not lead out of" : "leads into"} ${zoneName(z).replace(/^a /, "the ")} about ${z.x},${z.z} (${z.kind === "fortress" ? `${FORTRESS_MARGIN} round its blocks` : `${z.radius} round it`}): turned to ${COMPASS[way]}`);
          m.leg += 1;
          newLeg(way, here);
          m.target = undefined;
          if (m.run) m.run = { heading: way, from: { x: here.x, z: here.z }, fails: 0, side: 0 };
          legVec = headingVector(m.heading);
        }
      }
      // 14e: an area chosen before (the open search's) in a bastion's zone, or deeper into the one the bot is in: dropped.
      if (m.target && zones.length > 0 && walkInto(zones, here, m.target)) {
        trail(bot, `the area ${m.target.label} lies in ${zoneName(zoneAt(zones, m.target) ?? zoneHere)}: dropped`);
        m.target = undefined;
      }
      trail(bot, `round at ${at(here)}: ${look.floors.length} floors in sight, leg ${m.leg + 1} ${COMPASS[m.heading]} ${Math.round(progress)} of ${legLength(m.leg, base)}${m.stalled ? `, stalled ${m.stalled}` : ""}${deltaNow.inDelta ? `; in a basalt delta (${Math.round(deltaNow.share * 100)} % of the floors, ${cubesAbout} magma cubes about; ${deltaNow.outWays.length > 0 ? `out of it: ${deltaNow.outWays.map((i) => COMPASS[i]).join(", ")}` : "no end of it in sight"})` : ""}`);
      // A lead first: a blaze or a wither skeleton heard (a fortress within about 16), else the pie
      // chart's direction (a chest or a spawner within 64, through walls; a bastion has them too).
      const sighted = inSightOnly(perceptionOf(bot));
      const vanilla = perceptionOf(bot).mode === "vanilla";
      const hearing = vanilla && perceptionOf(bot).hearing !== false;
      let heading = m.heading;
      let far: number | undefined;
      let cone = 60;
      let lead = "";
      const heard = hearing && target.leads && soundLeads < 6 ? soundLead(heardSounds(bot)) : null;
      // 14e: no lead into a bastion's zone (the pie chart's chests there are the bastion's).
      const sound = heard && !intoZones.has(heard.index) ? heard : null;
      if (sound) {
        heading = sound.index;
        far = 32;
        cone = 50;
        soundLeads++;
        lead = `heard ${sound.what} ${COMPASS[sound.index]} ~${sound.distance}`;
        if (!signs.includes(lead)) signs.push(lead);
      } else if (vanilla && sighted && target.leads && pieLeads < 3 && m.avoid.length === 0) {
        const pie = pieLead(bot);
        if (pie && pie.index !== pieDeclined && !intoZones.has(pie.index)) {
          heading = pie.index;
          far = 48;
          cone = 45;
          pieLeads++;
          lead = `pie chart ${COMPASS[pie.index]} (${pie.count})`;
          if (!signs.includes(lead)) signs.push(lead);
          // 5v: weighed against the open areas in sight by the model (a chest within 64 is a fortress's, a bastion's or a ruined portal's).
          if (open && navigator && !(await weighPie(pie, look.floors.filter((f) => !burningBeside(bot, f)), here))) {
            heading = m.heading;
            far = undefined;
            cone = 60;
            lead = "";
          }
        }
      }

      // A poor view low down (a delta, a valley, a cave's floor): a look from a pillar of up to 8,
      // as a player climbs to see over the spikes; at most once within 48 blocks, with blocks to
      // spare for the lava bridges, never with a shooter in sight (mc.pillar refuses then). Down
      // again by the pickaxe before it walks on.
      let floorsSeen = look.floors;
      if (!target.onFoot && !lead && poorView(look.floors, here) && !m.pillars.some((p) => Math.hypot(p.x - here.x, p.z - here.z) < PILLAR_SPACING)) {
        const height = pillarRoom(bot);
        if (height >= 4 && blocksCarried(bot) >= height + 16 && deadline - Date.now() > 45000) {
          m.pillars.push(posOf(bot));
          const top = await pillarLook(ctx, height, space);
          trail(bot, `pillar of ${height} at ${at(here)}: ${top ? `${top.floors.length} floors in sight from the top${top.fortress ? ", a fortress" : ""}` : "could not go up"}`);
          if (top) {
            pillarLooks++;
            if (top.fortress) return found(top.fortress, top.from);
            floorsSeen = top.floors;
            // 12o (deltaWay.ts): from the top a delta's end may come in sight that the ground hid: a leg not out of it turns
            // toward the way out seen from up there.
            const fromTop = readDelta(top.floors, here, cubesAbout);
            // 13k, the owner (2026-11-28): through the delta and out, "simply walk through": a straight run keeps
            // its bearing through it (12o's way out stays the choice of a run's first bearing: the start's, a run's end's).
            if (m.run && fromTop.inDelta && fromTop.outWays.length > 0 && !fromTop.outWays.includes(m.heading)) {
              trail(bot, `from the pillar's top in a basalt delta (${Math.round(fromTop.share * 100)} % of the floors): the straight run ${COMPASS[m.run.heading]} keeps its bearing through it (out of it: ${fromTop.outWays.map((i) => COMPASS[i]).join(", ")})`);
            } else if (fromTop.inDelta && fromTop.outWays.length > 0 && !fromTop.outWays.includes(m.heading)) {
              trail(bot, `from the pillar's top in a basalt delta (${Math.round(fromTop.share * 100)} % of the floors): the leg ${m.leg + 1} ${COMPASS[m.heading]} turns out of it to ${COMPASS[fromTop.outWays[0]]} (out of it: ${fromTop.outWays.map((i) => COMPASS[i]).join(", ")})`);
              m.leg += 1;
              newLeg(fromTop.outWays[0], here);
              m.target = undefined;
              heading = m.heading;
              legVec = headingVector(m.heading);
            }
          }
        }
      }
      // 14e: no vantage in a bastion's zone; from inside one only those further out (bastion.ts keepOut).
      const floors = keepOut(zones, floorsSeen.filter((f) => !burningBeside(bot, f)), here, 0.5);
      const scoring = { here, visited: m.visited, failed: m.failed, avoid: m.avoid, boat: !!carriedBoat(bot) };
      // Ahead (or toward the lead), then to the side of the leg; never back while the way ahead is
      // only out of sight.
      // On along a way, 24 at the feet's height (45 at least), the pathfinder digging or bridging where
      // it must, as a player keeps their direction through a wall or a ridge. Whether it got 8 on.
      const straightOn = async (way: { x: number; z: number }): Promise<boolean> => {
        const y = Math.min(Math.max(Math.floor(here.y), LOWEST_VANTAGE + 9), GOOD_FLOOR.high);
        const on = { x: Math.floor(here.x + way.x * 24), y, z: Math.floor(here.z + way.z * 24), floor: "" };
        const straight = await walkWatching(ctx, on, deadline, 3);
        if (straight.saw) {
          onWay.saw = straight.saw;
          onWay.from = straight.from;
          return true;
        }
        return Math.hypot(bot.entity.position.x - here.x, bot.entity.position.z - here.z) >= 8;
      };
      // 5v: toward the area chosen at a decision first; a blaze or a wither skeleton heard comes before it.
      // The vantages of the open-space search count the open space over them (openScoring).
      const openScoring = { ...scoring, openness };
      // A lead beats an area chosen before it (5v: the bisect north start walked to an open area
      // north-east while the pie chart pointed south at the fortress 54 off, which the line's search
      // follows at once); the model, asked, may keep an area against the pie chart (weighPie: no lead then).
      if (open && m.target && lead) {
        trail(bot, `the area ${m.target.label} left for the lead (${lead})`);
        m.target = undefined;
      }
      if (open && m.target) {
        if (Date.now() >= deadline - 3000) return result({ stoppedBecause: "time" });
        await towardTarget(floors, here);
        continue;
      }
      let picks = pickVantages(floors, { ...openScoring, heading: headingVector(heading), far, cone });
      // A lead with no floor in sight its way: straight toward it first, as a player goes where the
      // blaze was heard or the pie chart points, through the rock if need be (5p: from the bisect
      // fortress's north the pie chart pointed south at it, and the search walked on north-east
      // along its leg); then the leg's vantages.
      if (picks.length === 0 && lead) {
        trail(bot, `picks (${lead}): none that way, straight toward it`);
        if (Date.now() >= deadline - 3000) return result({ stoppedBecause: "time" });
        if (await straightOn(headingVector(heading))) {
          stuckRounds = 0;
          continue;
        }
        picks = pickVantages(floors, { ...openScoring, heading: legVec });
      }
      if (picks.length === 0) picks = pickVantages(floors, { ...openScoring, heading: legVec, cone: 110 }, 3);
      // 13k: a straight run that went no RUN_STEP further along its bearing in RUN_STALE rounds (its walks to the floors in
      // sight led round, not on: a lava sea's shore): on along the bearing instead, through, up or over (the hop below).
      if (m.run && !lead && picks.length > 0 && (m.run.stale ?? 0) >= RUN_STALE) {
        trail(bot, `the straight run ${COMPASS[m.run.heading]}: ${m.run.stale} rounds without ${RUN_STEP} more along it (at most ${Math.round(m.run.best ?? 0)}): on along it, not to the floors in sight`);
        picks = [];
      }
      trail(bot, `picks${lead ? ` (${lead})` : ""}: ${picks.map((p) => `${at(p)} ${p.floor} ${Math.round(p.score)}`).join("; ") || "none ahead or aside"}`);
      if (await walkToPicks(picks, floors)) {
        tunnelled = 0;
        continue;
      }
      // Nothing ahead or aside from high up, a boat carried (5t): down off an edge toward the leg, to
      // look again from below, before the way through the rock or a pillar's look (a pillar sees over
      // what is near; from a ledge the floors ahead are below it). Not lower than LOWEST_AHEAD, once
      // within PILLAR_SPACING, not in danger.
      if (!target.onFoot && picks.length === 0 && here.y >= LOWEST_AHEAD + 12 && !(m.boats ?? []).some((b) => Math.hypot(b.x - here.x, b.z - here.z) < PILLAR_SPACING) && deadline - Date.now() > 30000) {
        const toward = { x: here.x + legVec.x * 24, y: Math.max(LOWEST_AHEAD + 4, Math.floor(here.y) - 30), z: here.z + legVec.z * 24 };
        if (boatMayHelp(ctx, toward, {}, 0)) {
          (m.boats ??= []).push(posOf(bot));
          try {
            const down = await boatDown(ctx, { toward, lowestY: LOWEST_AHEAD, maxDistance: 8 });
            boatDescents++;
            trail(bot, `nothing ahead or aside from ${at(here)}: down by boat ${down.height} to ${at(down.landedAt)}${down.boatBack ? "" : ", the boat left there"}`);
            stuckRounds = 0;
            continue;
          } catch (error) {
            if (!(error instanceof ActionError) || error.code === "aborted") throw error;
            trail(bot, `nothing ahead or aside from ${at(here)}, no boat descent: ${error.message.slice(0, 160)}`);
          }
        }
      }
      // Nothing ahead in sight: on along the leg, through a ridge; not on and on through the rock
      // (5q: in the reach test one search tunnelled 190 blocks north at 1.8 a second, the eyes seeing
      // 18 to 20 floors in each round, and wore the iron pickaxe out on the 300 blocks dug).
      if (Date.now() >= deadline - 3000) return result({ stoppedBecause: "time" });
      // 13k: in a straight run nothing ahead in sight is no dead end to turn back from: on through the rock along its bearing
      // (two hops that got nowhere: 45 degrees aside, either side in turn).
      if (m.run) {
        const hop = runHop(m.run, here);
        // 14e: a hop aside into a bastion's zone is one that got nowhere (the next one tries the other side, then a new run).
        if (intoZones.has(hop.heading)) {
          m.run.fails += 1;
          m.run.side = m.run.fails < 2 ? 0 : m.run.fails % 2 === 0 ? 1 : -1;
          trail(bot, `the straight run ${COMPASS[m.run.heading]}: the hop on ${COMPASS[hop.heading]} ${zoneHere ? "does not lead out of" : "leads into"} ${zoneName(zoneHere ?? zones[0])} (${m.run.fails} in a row)`);
          continue;
        }
        const before = bot.entity.position.clone();
        const carried = carriedBlocks(bot);
        const bridgeLines: string[] = [];
        const onBridge = (what: string): void => {
          if (/^bridging \d+ over lava|not now:|no bridge:/.test(what)) bridgeLines.push(what.replace(/ from \([^)]*\)/, "").replace(/ along \([^)]*\).*$/, "").replace(/^the way goes over /, "").slice(0, 140));
        };
        bot.on("lava_bridge" as never, onBridge as never);
        const outcome = await crossWatching(ctx, { x: hop.x, y: hop.y, z: hop.z, floor: "" }, deadline, "through").finally(() => bot.removeListener("lava_bridge" as never, onBridge as never));
        {
          const p = bot.entity.position;
          const hv0 = headingVector(hop.heading);
          trail(bot, `the hop on ${COMPASS[hop.heading]}: ${Math.round((p.x - before.x) * hv0.x + (p.z - before.z) * hv0.z)} on, ${Math.round(p.y - before.y) >= 0 ? "up" : "down"} ${Math.abs(Math.round(p.y - before.y))}${bridgeLines.length ? `; ${bridgeLines.join("; ")}` : ""}; blocks carried ${carried} to ${carriedBlocks(bot)}`);
        }
        if (outcome.saw) {
          onWay.saw = outcome.saw;
          onWay.from = outcome.from;
          continue;
        }
        const run = m.run as StraightRun | undefined;
        if (!run) continue;
        // Got on: 8 or more along the hop's own way (not 8 anywhere: a fall, a walk round).
        const hv = headingVector(hop.heading);
        if ((bot.entity.position.x - before.x) * hv.x + (bot.entity.position.z - before.z) * hv.z >= 8) {
          run.fails = 0;
          run.side = 0;
          stuckRounds = 0;
        } else {
          run.fails += 1;
          run.side = run.fails < 2 ? 0 : run.fails % 2 === 0 ? 1 : -1;
          trail(bot, `the straight run ${COMPASS[run.heading]}: a hop on ${COMPASS[hop.heading]} got nowhere (${run.fails} in a row)${outcome.error ? `: ${outcome.error.slice(0, 240)}` : ""}`);
        }
        continue;
      }
      // 5v: a dead end: an open area in sight any way (the model with the views, or the rule) before the way through the rock.
      if (open && (await deadEnd(floors, here))) {
        stuckRounds = 0;
        continue;
      }
      if (tunnelled < TUNNEL_HOPS && (await straightOn(legVec))) {
        stuckRounds = 0;
        if (poorView(floorsSeen, here)) tunnelled++;
        continue;
      }
      if (tunnelled >= TUNNEL_HOPS) {
        trail(bot, `tunnelled ${tunnelled} times along the leg with nothing in sight: the leg turns`);
        tunnelled = 0;
        m.turn = true;
        continue;
      }
      // That way is shut: any floor in sight that leads somewhere new, the way along the leg first.
      const anyWay = pickVantages(floors, { ...openScoring, heading: legVec, cone: 180 }, 3);
      trail(bot, `any way: ${anyWay.map((p) => `${at(p)} ${p.floor} ${Math.round(p.score)}`).join("; ") || "none"}`);
      if (await walkToPicks(anyWay, floors)) continue;
      m.blocked += 1;
      const gone = Math.hypot(bot.entity.position.x - here.x, bot.entity.position.z - here.z);
      stuckRounds = gone < 4 ? stuckRounds + 1 : 0;
      if (stuckRounds >= 6) return result({ stoppedBecause: "no way on: no floor in sight led on and the way along the leg was shut six times in a row, the legs turned" });
    }
  } finally {
    clearInterval(sampler);
    if (bot.entity.position.y < lowestY) lowestY = bot.entity.position.y;
    // 5v: the open-space record of this call, also when a reflex cut it off (a throw, no result).
    clearInterval(openSampler);
    openWalks.delete(bot);
    const r = (n: number): number => Math.round(n);
    // 13k: the ground this search (fortress, forest) searched, the cells changed in this call, for the trace (a resume reads
    // them back: restoreSearchedGround).
    {
      const cells = m.ground.cellsChangedSince((m.told ??= new Map()));
      if (cells.length > 0) bot.emit("nether_ground" as never, { what: target.what, cells, searched: m.ground.size().searched } as never);
    }
    trail(bot, `open space this call (${mode}): seconds open ${r(openRecord.seconds.open)} between ${r(openRecord.seconds.between)} tunnel ${r(openRecord.seconds.tunnel)}; walked open ${r(openRecord.walked.open)} between ${r(openRecord.walked.between)} tunnel ${r(openRecord.walked.tunnel)}; decisions ${decisions.length} (${decisions.filter((d) => d.by === "model").length} by the model)`);
  }
}

/** 14l: a way out of a fortress's zone tried once from within this of where it was tried. */
export const OUT_TRIED_NEAR = 16;
/**
 * 14l: the way out's walk has this long at most: its whole way planned standing (10 s, a plan out of time walked as far as it
 * got and planned again: nav.ts stagedGoto) and walked (the drill's z13v from the closed cage: 47 moves, 26 digs and 13 blocks
 * up through its roof into the ceiling and west). The round's first version had 30 s (the third smoke's 60 s up the cage's
 * column and on its own bridge, each slice of the plugin's search walked as it came).
 */
export const OUT_WALK_MS = 60_000;

/**
 * 14l: out of the zones by the walk's own way (bastion.ts GoalOutOfZones: the nearest place outside every one), the eyes
 * looking round every 2 s for the target as walkWatching's; no step below SEARCH_FLOOR. Walk errors end the walk, not the
 * search.
 */
async function walkOutWatching(ctx: ActionContext, zones: readonly BastionZone[], deadline: number): Promise<{ saw: Look["fortress"]; from: Vec3Like; error?: string }> {
  const { bot } = ctx;
  const stop = new AbortController();
  const follow = (): void => stop.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", follow, { once: true });
  const walkCtx: ActionContext = { ...ctx, signal: stop.signal };
  let saw: Look["fortress"] = null;
  let from: Vec3Like = posOf(bot);
  const watch = setInterval(() => {
    if (saw || stop.signal.aborted) return;
    try {
      const look = lookRound(bot, WATCH_RAYS, false);
      if (look.fortress) {
        saw = look.fortress;
        from = posOf(bot);
        stop.abort("the target in sight");
      }
    } catch {
      // a look that fails is no reason to stop the walk
    }
  }, WATCH_MS);
  const steps = (bot.pathfinder.movements as unknown as { exclusionAreasStep: Array<(block: { position?: Vec3 }) => number> }).exclusionAreasStep;
  const floorY = Math.min(SEARCH_FLOOR, Math.floor(bot.entity.position.y) - 1);
  const noDeeper = (block: { position?: Vec3 }): number => (block.position && block.position.y < floorY ? FORBIDDEN : 0);
  steps.push(noDeeper);
  let error: string | undefined;
  try {
    await runGoal(walkCtx, new GoalOutOfZones(zones, outWalkKnobs.staged ? bot.entity.position : undefined), Math.max(5000, Math.min(deadline - Date.now() - 1000, OUT_WALK_MS)), "out of the fortress's zone");
  } catch (e) {
    if (ctx.signal.aborted) throw e;
    if (!(e instanceof ActionError)) throw e;
    if (!saw && !["unreachable", "stuck", "timeout", "failed", "aborted"].includes(e.code)) throw e;
    error = `${e.code}: ${e.message.slice(0, 120)}`;
  } finally {
    clearInterval(watch);
    ctx.signal.removeEventListener("abort", follow);
    const k = steps.indexOf(noDeeper);
    if (k >= 0) steps.splice(k, 1);
  }
  return { saw, from, ...(error ? { error } : {}) };
}

/**
 * The body's goTo to a vantage, the eyes looking round every 2 s on the way: fortress blocks in
 * sight stop the walk. Walk errors (no path, stuck, the walk's time) end the walk, not the search.
 */
async function walkWatching(ctx: ActionContext, to: FloorCell, deadline: number, range = 2, bridges = false): Promise<{ saw: Look["fortress"]; from: Vec3Like; error?: string }> {
  const { bot } = ctx;
  const stop = new AbortController();
  const follow = (): void => stop.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", follow, { once: true });
  const walkCtx: ActionContext = { ...ctx, signal: stop.signal };
  let saw: Look["fortress"] = null;
  let from: Vec3Like = posOf(bot);
  const watch = setInterval(() => {
    if (saw || stop.signal.aborted) return;
    try {
      const look = lookRound(bot, WATCH_RAYS, false);
      if (look.fortress) {
        saw = look.fortress;
        from = posOf(bot);
        stop.abort("a fortress block in sight");
      }
    } catch {
      // a look that fails (the bot gone) is no reason to stop the walk; the walk itself will end
    }
  }, WATCH_MS);
  const distance = Math.hypot(bot.entity.position.x - to.x, bot.entity.position.z - to.z);
  const startY = bot.entity.position.y;
  // 5q: a hop of 24 has 30 s, a vantage of 70 at most 35 (5p's 20 s and 0.8 a block, at most 75: walks
  // of 50 to 70 that ran out spent 52 to 74 s on 20 to 30 blocks).
  const timeoutMs = Math.max(5000, Math.min(deadline - Date.now() - 1000, 8000 + distance * 900, 35000));
  let failure: string | undefined;
  const t0 = Date.now();
  // No step below SEARCH_FLOOR on the way (5q: from the bisect fortress's south start a walk to a
  // vantage at y 41 dug down through the netherrack to y 26, under the lava sea's level), unless the
  // feet are lower already: then none lower than they are.
  const steps = (bot.pathfinder.movements as unknown as { exclusionAreasStep: Array<(block: { position?: Vec3 }) => number> }).exclusionAreasStep;
  const floorY = Math.min(SEARCH_FLOOR, Math.floor(bot.entity.position.y) - 1);
  const noDeeper = (block: { position?: Vec3 }): number => (block.position && block.position.y < floorY ? FORBIDDEN : 0);
  steps.push(noDeeper);
  // 5v: in an open-space search, a narrow passage (rock on both sides) is dear: the way by the open first.
  const passage = openWalks.has(bot) ? passageCost(bot) : null;
  if (passage) steps.push(passage);
  // A dig weighs SEARCH_DIG_COST times the plugin's (5q): the way round on the ground before the way
  // through the rock, which is blind and wears the one pickaxe out.
  const movements = bot.pathfinder.movements as unknown as { digCost: number; placeCost: number };
  const digCost = movements.digCost;
  const placeCost = movements.placeCost;
  movements.digCost = Math.max(digCost, SEARCH_DIG_COST);
  movements.placeCost = Math.max(placeCost, SEARCH_PLACE_COST);
  try {
    // No plan with lava bridges for a vantage: another vantage is the search's way round (5q); in a straight run (13k, the
    // owner's word: runKnobs) a short bridge in calm before a long way round the shore.
    // Down by boat where no walk leads to a vantage 4 or more below (5t; goTo's own rule), never under the floor the walk keeps.
    await goTo(walkCtx, { x: to.x, y: to.y, z: to.z }, { range, timeoutMs, bridges, boatLowestY: floorY + 1, ...(targetOf(bot).onFoot ? { boat: false } : {}) });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    if (!(error instanceof ActionError)) throw error;
    // 24b4 (lavaBridge.ts ghastEndKnobs): a walk ended under a ghast's fire at the stand it went back to is the program's, not
    // a walk that got nowhere (the search's next walk from there went out over the lava by its own plan again).
    if (!saw && walkEndedUnderFire(error)) throw error;
    if (!saw && !["unreachable", "stuck", "timeout", "failed", "aborted"].includes(error.code)) throw error;
    failure = `${error.code}: ${error.message.slice(0, 120)}`;
  } finally {
    clearInterval(watch);
    ctx.signal.removeEventListener("abort", follow);
    const k = steps.indexOf(noDeeper);
    if (k >= 0) steps.splice(k, 1);
    const q = passage ? steps.indexOf(passage) : -1;
    if (q >= 0) steps.splice(q, 1);
    movements.digCost = digCost;
    movements.placeCost = placeCost;
  }
  // A last look where the walk ended (the watch looks only every 2 s).
  if (!saw) {
    const look = lookRound(bot, WATCH_RAYS, false);
    if (look.fortress) {
      saw = look.fortress;
      from = posOf(bot);
    }
  }
  failure ??= fellShort(bot, startY, to);
  trail(bot, `walk to ${at(to)} (${Math.round(distance)} off): ${saw ? `${sightWord(bot)} in sight at ${at(saw.at)}` : (failure ?? "ok")} after ${((Date.now() - t0) / 1000).toFixed(1)} s, at ${at(bot.entity.position)}`);
  return { saw, from, ...(failure ? { error: failure } : {}) };
}

/**
 * 10o: the search's own walk to a place (walkWatching: its floor rule, its dig and place costs, and in an open-space
 * search its passage cost), for the server test of z10f-s3's walk back toward R (ledgeFall10o.itest.ts) and 13r's shore drill. Nothing else
 * calls it.
 */
export async function searchWalk(ctx: ActionContext, to: FloorCell, maxMs: number, open: boolean, bridges = false): Promise<{ saw: Look["fortress"]; from: Vec3Like; error?: string }> {
  if (open) openWalks.add(ctx.bot);
  try {
    // 13r: `bridges` as a straight run's walks to the floors in sight have them (13k's runKnobs.vantageBridges), for the shore drill.
    return await walkWatching(ctx, to, Date.now() + maxMs, 2, bridges);
  } finally {
    if (open) openWalks.delete(ctx.bot);
  }
}

/**
 * 5v: the way between two open areas when the ground gives none: a lava bridge (goTo's bridged way,
 * mc.bridge's routine: sneak to the edge, block after block) or a short tunnel (the plugin's own dig
 * cost, not the search's three times; at most 32 off). The eyes look round every 2 s on the way as in
 * walkWatching; the floor rule (no step below SEARCH_FLOOR) holds.
 */
async function crossWatching(ctx: ActionContext, to: FloorCell, deadline: number, how: "bridge" | "tunnel" | "through"): Promise<{ saw: Look["fortress"]; from: Vec3Like; error?: string }> {
  const { bot } = ctx;
  const stop = new AbortController();
  const follow = (): void => stop.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", follow, { once: true });
  const walkCtx: ActionContext = { ...ctx, signal: stop.signal };
  let saw: Look["fortress"] = null;
  let from: Vec3Like = posOf(bot);
  const watch = setInterval(() => {
    if (saw || stop.signal.aborted) return;
    try {
      const look = lookRound(bot, WATCH_RAYS, false);
      if (look.fortress) {
        saw = look.fortress;
        from = posOf(bot);
        stop.abort("a fortress block in sight");
      }
    } catch {
      // the walk itself will end
    }
  }, WATCH_MS);
  const distance = Math.hypot(bot.entity.position.x - to.x, bot.entity.position.z - to.z);
  const startY = bot.entity.position.y;
  const timeoutMs = Math.max(5000, Math.min(deadline - Date.now() - 1000, how === "bridge" ? 15000 + distance * 1500 : 8000 + distance * 1200, how === "bridge" ? 60000 : 45000));
  const steps = (bot.pathfinder.movements as unknown as { exclusionAreasStep: Array<(block: { position?: Vec3 }) => number> }).exclusionAreasStep;
  const floorY = Math.min(SEARCH_FLOOR, Math.floor(bot.entity.position.y) - 1);
  const noDeeper = (block: { position?: Vec3 }): number => (block.position && block.position.y < floorY ? FORBIDDEN : 0);
  steps.push(noDeeper);
  const movements = bot.pathfinder.movements as unknown as { digCost: number; placeCost: number };
  const digCost = movements.digCost;
  const placeCost = movements.placeCost;
  if (how === "bridge") movements.digCost = Math.max(digCost, SEARCH_DIG_COST);
  movements.placeCost = Math.max(placeCost, SEARCH_PLACE_COST);
  let failure: string | undefined;
  const t0 = Date.now();
  // A tunnel's goal: at most 32 straight on.
  const goal = distance > 32 ? { x: Math.floor(bot.entity.position.x + ((to.x - bot.entity.position.x) * 32) / distance), y: to.y, z: Math.floor(bot.entity.position.z + ((to.z - bot.entity.position.z) * 32) / distance) } : { x: to.x, y: to.y, z: to.z };
  try {
    // As the search's walks (5t's boat descent never under the floor the walk keeps).
    // 13k: "through" (a straight run's hop): a tunnel's goal, the walk's own ways to it: dig, tower, a lava bridge (whose own
    // rules keep it off in danger: lavaBridge.ts), no bridge on foot.
    await goTo(walkCtx, how === "tunnel" || how === "through" ? goal : { x: to.x, y: to.y, z: to.z }, { range: 2, timeoutMs, bridges: (how === "bridge" || how === "through") && !targetOf(bot).onFoot, boatLowestY: floorY + 1, ...(targetOf(bot).onFoot ? { boat: false } : {}) });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    if (!(error instanceof ActionError)) throw error;
    // 24b4: as walkWatching's (lavaBridge.ts walkEndedUnderFire).
    if (!saw && walkEndedUnderFire(error)) throw error;
    if (!saw && !["unreachable", "stuck", "timeout", "failed", "aborted", "not_found"].includes(error.code)) throw error;
    failure = `${error.code}: ${error.message.slice(0, how === "through" ? 300 : 160)}`;
  } finally {
    clearInterval(watch);
    ctx.signal.removeEventListener("abort", follow);
    const k = steps.indexOf(noDeeper);
    if (k >= 0) steps.splice(k, 1);
    movements.digCost = digCost;
    movements.placeCost = placeCost;
  }
  if (!saw) {
    const look = lookRound(bot, WATCH_RAYS, false);
    if (look.fortress) {
      saw = look.fortress;
      from = posOf(bot);
    }
  }
  failure ??= fellShort(bot, startY, to);
  trail(bot, `${how} to ${at(to)} (${Math.round(distance)} off): ${saw ? `${sightWord(bot)} in sight at ${at(saw.at)}` : (failure ?? "ok")} after ${((Date.now() - t0) / 1000).toFixed(1)} s, at ${at(bot.entity.position)}`);
  return { saw, from, ...(failure ? { error: failure } : {}) };
}

/**
 * 6b: a walk that ended far below its start and its vantage is no "ok" (the delta's corner: "ok after
 * 4.9 s, at 2144,28,1167", 36 below where it began, in the lava sea). goTo says a fall itself; this is
 * the walk line's own check of where the feet are.
 */
export function fellShortOf(startY: number, endY: number, to: Vec3Like): string | undefined {
  const below = startY - endY;
  if (below < WALK_FALL || endY >= to.y - WALK_FALL) return undefined;
  return `ended ${Math.round(below)} below its start (y ${Math.round(startY)} to ${Math.round(endY)}), ${Math.round(to.y - endY)} below the vantage`;
}

function fellShort(bot: Bot, startY: number, to: Vec3Like): string | undefined {
  return fellShortOf(startY, bot.entity.position.y, to);
}

/** 5v: the step cost of a narrow passage: a cell with rock (a full block) on both sides along x or along z. */
function passageCost(bot: Bot): (block: { position?: Vec3 }) => number {
  const cache = new Map<string, number>();
  const full = (x: number, y: number, z: number): boolean => cellInfo(bot, x, y, z)?.full === true;
  return (block) => {
    const p = block.position;
    if (!p) return 0;
    const key = `${p.x},${p.y},${p.z}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const narrow = (full(p.x + 1, p.y, p.z) && full(p.x - 1, p.y, p.z)) || (full(p.x, p.y, p.z + 1) && full(p.x, p.y, p.z - 1));
    const cost = narrow ? PASSAGE_COST : 0;
    cache.set(key, cost);
    return cost;
  };
}

/** 10a: what a walk's trail says came into sight: "fortress", or the other target's name (z9x-s6's "[warped forest] ... fortress in sight" was the forest's nylium). */
function sightWord(bot: Bot): string {
  const target = targetOf(bot);
  return target === FORTRESS_TARGET ? "fortress" : target.what;
}

/** For tests: forget the search's memory. */
/**
 * 13k (--resume): the ground an earlier run's Nether search for `what` (the fortress's, the forest's) saw and walked (its
 * trace's nether_ground), kept as that search's own: the next calls weigh it as searched and do not start over in the same
 * circle. The cells taken.
 */
export function restoreSearchedGround(bot: Bot, cells: ReadonlyArray<readonly number[]>, what = FORTRESS_TARGET.what): number {
  if (cells.length === 0) return 0;
  let m = memoryOf(bot, what);
  if (!m) {
    m = openMemory(undefined, "the_nether", posOf(bot), false).memory;
    keepMemory(bot, what, m);
  }
  const kept = m.ground.restore(cells);
  m.ground.cellsChangedSince((m.told ??= new Map()));
  return kept;
}

export function forgetSearch(bot: Bot): void {
  memories.delete(bot);
}
