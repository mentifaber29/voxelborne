// Exploring caves (round 6q). The owner, 2026-11-21 (translated): "It would also be helpful if the bot could
// explore caves. Above all for vanilla this is much more efficient than mining to get resources like iron or
// gold, or to find a lava lake, since you get on much faster and see many more blocks. At least when it comes
// upon a cave it should explore it a bit. (It could be more dangerous, since many mobs often spawn there, so
// test carefully whether it makes sense.)"
//
// Before 6q the bot got its iron in the vanilla profile by mc.digDown to y 16 and mc.findBlocks in sight: from a
// stair one wide the eyes see a block or two, so the programs went on with goTo legs along the level (tunnels
// the pathfinder digs), and the vanilla z1 runs of 2026-11-21 carried 20 iron after 23 to 65 minutes, some
// none after 40. A cave shows hundreds of blocks from one place.
//
// One call, mc.exploreCave({ want }), the body doing the work as a player does:
//  1. Below ground in a cave, or a cave's mouth in sight (walked down to); else it says so at once: measured from
//     fresh spots (docs/phases/6q.md), digging a stair and tunnels to look for a cave lost to mining as before (0 of 3
//     against 2 of 3 for 20 iron), so that is only with { dig: true }: a staircase (mc.digDown's) in short pieces
//     toward the depth of what is wanted, a look round after each, steered toward the cave sounds heard; the first
//     cave the stair opens into is the one explored (digDown alone floors a cave's hole over with a carried block and
//     passes it by); no cave met, tunnel hops along the level toward what is heard, a look after each.
//  2. Through the cave from open space to open space by what the eyes have seen (frontier exploration): every
//     look round (rays from the eyes, sight.ts's rule: full blocks and lava hide what is behind them; the faces the
//     rays missed by blockInSight's test, seeFaces) is kept in a map of the cells seen, free and solid. The edge of
//     what is known, cells not seen beside seen open space (a passage round a corner, a shaft, a cavern's far side),
//     grouped, is where the next look shows the most; the next stand is a floor seen near the biggest of those
//     edges, not far, not much up or down, at the depth of what is wanted, away from mobs, water and lava. Nothing
//     out of sight is read (but the cell over a seen floor, for the room to stand, as 5p's search).
//  3. What is wanted and in sight is taken on the way, each by mc.mine's own dig with its rules and its vein
//     (vein.ts: the whole vein, round 6c; coal along, round 6o): iron, gold and diamonds (gold and diamonds
//     with an iron pickaxe), coal while short; a lava lake fit for the cast portal (castFind's needs: still
//     lava with air over it, enough of it for the edge or the room beside it) is noted, and the call stops at
//     its shore when lava is wanted. Lava is heard too: a lava sound is a lead when lava is wanted.
//  4. It remembers the way back (its trail from the cave's entry) and the cave's explored parts (the map), from
//     one call to the next while the bot stays near: a call cut by a reflex goes on where it was.
//  5. It stops at what is wanted, at its time, at low health (going back the way it came first when mobs are
//     about), in danger it should leave (a group of mobs, two skeletons: back along its way, then on; the third
//     time it stops), with a full inventory, with the pickaxes worn down, when nothing seen leads on (or only under
//     water; with { dig: true } a stair down to the next cave and tunnel hops first), and says what to do next.
// Safety besides: the reflexes (the flight from groups first and from drowned always, the shield by the mob's
// kind) interrupt the call as any program; its walks keep the head out of water and off cobwebs, dig and place
// little (the cave's own floor first), never step into lava (nav's rules) nor beside it (7p, caveLava.ts) or onto pointed dripstone; a torch is
// set (as a player does, against a seen face) where the bot stands in the dark, so that fewer mobs spawn on
// its way back; the call wants a pickaxe, a weapon and food.
// 7p (the coordinator's reading of the owner's "without gear no caves", after z1v-s8 and z1w-s4 died in caves with a
// shield and no armour): bare below means no armour to speak of, under 8 points worn, whether or not a shield is carried.
// 7k (the coordinator's decision under the owner's "caution by gear", to be confirmed by the owner): not while bare
// (no armour to speak of by caution.ts and no shield): 8 of 12 whole runs on 2026-11-22 died bare in caves, 10 to 18
// minutes in, skeletons shooting across open caves where no seal and no refuge out of sight was. The call refuses
// (missing_kit, saying what to make first); a cave the model's own mining opens is left alone (the cue says so) and,
// with hostiles in sight in it, sealed with carried blocks (caveSeal.ts).
// 8s (the owner, 2026-11-23, translated): "In caves, danger spots should not be avoided specially; there is danger
// almost everywhere and mobs move. The agent simply has to handle them and flee again if it gets too dangerous." No
// part is left alone after a danger (6q's 3 minutes, 7k's refusal of a call near one and the part a cut call left are
// gone): the call leaves the mobs back along its way and goes on, the reflexes deal with what comes, and it stops the
// third time it had to leave.
// 9d (the owner, 2026-11-24, translated): "The model decides; when it looks for something (resources such as gold, or
// lava), exploring the cave is to be preferred, but only when it has full gear; otherwise it must not, and it is refused
// hard." The call wants full gear (gearDanger.ts's 18: the armour worn and 5 for a shield), a sword or an axe and food
// (missing_kit otherwise, 7k's and 7p's bare inside it); the cue says the cave is left alone out of full gear and, in
// full gear, to explore it first for the ore or the lava looked for; it is said also after a call cut by a reflex or
// ended in an error (z7d-s3: no cue from 51.4 to 110.7 min, while 15 such calls of its mining ended below ground).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { mine, place } from "./blocks";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { craft } from "./crafting";
import { digDown } from "./descend";
import { ActionError } from "./errors";
import { outOfCities } from "./bastion";
import { heardSounds } from "./hearing";
import { inventoryCount } from "./items";
import { nearbyEntities } from "./observe";
import { toolsForBlock } from "./knowledge";
import { FORBIDDEN, goTo } from "./nav";
import { cellInfo, entityInSight, eyePosition, lineOfSight, viewDistance } from "./sight";
import { ROOM_LAVA, framesAt, isSolid, planSite, type SiteBlock } from "./castSite";
import { MAX_DIGS, MIN_LAVA_PAST_WATER } from "./castFind";
import { castLeftAt, lakeKnown, lakeKnownWords, type LakeKnown } from "./lavaLakes";
import { veinRefusal } from "./vein";
import { FULL_GEAR_POINTS, SHIELD_POINTS, armourPoints, shieldNow, wornNow, type Worn } from "./gearDanger";
import { SEAL_MOBS_NEAR, sealOpening } from "./caveSeal";
import { caveLavaRule, lavaWayWords } from "./caveLava";
import { ROOM_RESERVE } from "./roomChoice";
import { backPending, makeRoom, roomThrownSince, throwBack, withRoomPurpose } from "./makeRoom";
import { waitingOnPurpose } from "./standstill";
import { withParched } from "./parched";

// ---- the bounds -------------------------------------------------------------------------------------

/** The call's time by default (a program of timeout_seconds 360 holds it), and at most (600). */
export const CAVE_SECONDS = 300;
export const CAVE_SECONDS_MAX = 570;
/** What is wanted when the call names nothing. */
export const DEFAULT_WANT: Readonly<CaveWant> = { iron: 20 };
/** Coal is taken along while fewer than this are carried (torches, smelting), wanted or not. */
export const COAL_ALONG = 16;
/** How far the eyes' rays go in a cave (the view distance caps it), and how many a look round has. */
export const LOOK_REACH = 64;
export const LOOK_RAYS = 20000;
/** A look while walking: fewer rays, every WATCH_MS. */
export const WATCH_RAYS = 5000;
const WATCH_MS = 1500;
/** Frontiers and stands looked at within this of the bot (across), and this up or down. */
export const PLAN_RADIUS = 96;
export const PLAN_DY = 32;
/** A stand serves a frontier group within this of the group's nearest cell. */
export const STAND_NEAR = 6;
/** Frontier groups weighed for the next stand at most (the biggest). */
export const PICK_GROUPS = 80;
/** A stand this near one reached before counts as the same; frontier groups are given up after so many failed walks. */
export const SAME_STAND = 3;
const GROUP_FAILS = 2;
/** No stand further than this below the feet in one walk (the way down a ravine goes in steps). */
export const STAND_DOWN = 12;
/** Ores taken from this far: wanted ones, the valuable ones besides (iron, gold, diamond), coal along. */
export const TAKE_WANTED = 40;
export const TAKE_VALUABLE = 16;
export const TAKE_COAL = 10;
/** A walk stops for a wanted ore that came into sight this near. */
const ORE_STOP = 8;
/** Health below which the call stops (going back first with mobs about); below SAFE_HEALTH it waits a while to heal when nothing is about. */
export const LOW_HEALTH = 12;
const HEAL_HEALTH = 16;
const HEAL_MS = 30_000;
/** Danger to leave: so many hostiles in sight within GROUP_NEAR, or so many shooters within SHOOTERS_NEAR. */
export const GROUP_COUNT = 3;
export const GROUP_NEAR = 20;
export const SHOOTERS_COUNT = 2;
export const SHOOTERS_NEAR = 24;
/** Leaves in one call before it stops in danger. */
const LEAVES_MAX = 3;
/** Back along the way this far from the danger at least. */
const RETREAT_CLEAR = 20;
/** A torch where the block light at the feet is 0, none of the call's own within this. */
export const TORCH_SPACING = 10;
/** The cave's memory is a new one beyond this from where the last call ended, or in another dimension. */
const NEW_CAVE_BEYOND = 160;
/** The map's local frame: cells within this of its origin across are kept. */
const MAP_HALF = 2048;
/** The descent's pieces (stair steps) between looks, and the stand-in for "a cave opened": free cells seen beyond CAVE_FROM. */
const DESCENT_PIECE = 5;
export const CAVE_FREE_CELLS = 100;
const CAVE_FROM = 6;
/** No cave met: tunnel hops along the level (the way before 6q) at most so many per call, each this long. */
const TUNNEL_HOPS = 6;
const TUNNEL_HOP = 16;
/** No cave met down to the depth of what is wanted: the stair goes on this much deeper (not below the band's floor, nor -54) before the tunnel: the big caves of the eval seed lie between -54 and 0 (the survey, 6q). */
const DEEPER = 40;
/** Uses left on all the pickaxes carried at which the call stops (a stair back up is about 30). */
export const PICKAXE_RESERVE = 40;
/** The cave seen through and what is wanted deeper: at most so many stairs down (each up to STAIR_DOWN) to the next cave in one call. */
const STAIRS_MAX = 2;
const STAIR_DOWN = 12;
/**
 * A cell under the open sky this high is outside the caves (the surface): nothing full over it in its column. (Not by
 * the client's sky light: on the server it read 0 at the feet and the head of a bot standing in the open on packed ice,
 * 15 one higher; `6q/light.ts`.) Lower down a cell under the sky is a ravine's or a pit's, and counts as cave.
 */
export const OUTSIDE_FROM_Y = 56;
/** A walk in the cave: a dig weighs this many times the plugin's own, a placed block at least this. */
const CAVE_DIG_COST = 3;
const CAVE_PLACE_COST = 6;
/** Steps in one call at most (a step: a look and what follows it). */
const MAX_ROUNDS = 400;

// ---- what is wanted ---------------------------------------------------------------------------------

export type OreKind = "iron" | "gold" | "coal" | "diamond" | "copper" | "redstone" | "lapis" | "emerald";

export interface CaveWant {
  iron?: number;
  gold?: number;
  coal?: number;
  diamond?: number;
  /** A lava lake fit for the cast portal (mc.castPortal): the call stops at its shore. */
  lava?: boolean;
}

/** Ore block -> kind. */
export const ORES: Readonly<Record<string, OreKind>> = {
  iron_ore: "iron",
  deepslate_iron_ore: "iron",
  gold_ore: "gold",
  deepslate_gold_ore: "gold",
  coal_ore: "coal",
  deepslate_coal_ore: "coal",
  diamond_ore: "diamond",
  deepslate_diamond_ore: "diamond",
  copper_ore: "copper",
  deepslate_copper_ore: "copper",
  redstone_ore: "redstone",
  deepslate_redstone_ore: "redstone",
  lapis_ore: "lapis",
  deepslate_lapis_ore: "lapis",
  emerald_ore: "emerald",
  deepslate_emerald_ore: "emerald"
};

/** What a kind counts of what is carried: the drop, and the ore itself (silk touch). */
export const CARRIED: Readonly<Record<"iron" | "gold" | "coal" | "diamond", readonly string[]>> = {
  iron: ["raw_iron", "iron_ore", "deepslate_iron_ore"],
  gold: ["raw_gold", "gold_ore", "deepslate_gold_ore"],
  coal: ["coal", "coal_ore", "deepslate_coal_ore"],
  diamond: ["diamond", "diamond_ore", "deepslate_diamond_ore"]
};

/** The want asked for, checked: counts are whole numbers 0 to 512, lava true or false; nothing named: DEFAULT_WANT. */
export function parseWant(asked: unknown): CaveWant {
  if (asked === undefined || asked === null) return { ...DEFAULT_WANT };
  if (typeof asked !== "object" || Array.isArray(asked)) throw new ActionError("invalid_argument", `want must be an object like { iron: 20, lava: true }, got ${JSON.stringify(asked)}`);
  const out: CaveWant = {};
  for (const [key, value] of Object.entries(asked as Record<string, unknown>)) {
    if (key === "lava") {
      if (typeof value !== "boolean") throw new ActionError("invalid_argument", `want.lava must be true or false, got ${JSON.stringify(value)}`);
      out.lava = value;
    } else if (key === "iron" || key === "gold" || key === "coal" || key === "diamond") {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 512) throw new ActionError("invalid_argument", `want.${key} must be a whole number from 0 to 512, got ${JSON.stringify(value)}`);
      out[key] = value;
    } else throw new ActionError("invalid_argument", `want knows iron, gold, coal, diamond and lava, not "${key}"`);
  }
  if (!out.lava && !out.iron && !out.gold && !out.coal && !out.diamond) throw new ActionError("invalid_argument", "want names nothing to look for: give a count of iron, gold, coal or diamond, or lava: true");
  return out;
}

/** The time bound in seconds: CAVE_SECONDS by default, 20 to CAVE_SECONDS_MAX. */
export function caveSeconds(asked: unknown): number {
  if (asked === undefined || asked === null) return CAVE_SECONDS;
  if (typeof asked !== "number" || !Number.isFinite(asked) || asked <= 0) throw new ActionError("invalid_argument", `maxSeconds must be a number of seconds, got ${JSON.stringify(asked)}`);
  return Math.max(20, Math.min(CAVE_SECONDS_MAX, asked));
}

/** How many of a kind are carried. */
export function carriedOf(inventory: Readonly<Record<string, number>>, kind: keyof typeof CARRIED): number {
  return CARRIED[kind].reduce((n, name) => n + (inventory[name] ?? 0), 0);
}

/** What is still short of the want (the counts, and lava when no fit lake was found). Empty: all there. */
export function stillShort(want: CaveWant, inventory: Readonly<Record<string, number>>, lavaFound: boolean): string[] {
  const out: string[] = [];
  for (const kind of ["iron", "gold", "coal", "diamond"] as const) {
    const n = want[kind];
    if (n && carriedOf(inventory, kind) < n) out.push(`${kind} ${carriedOf(inventory, kind)} of ${n}`);
  }
  if (want.lava && !lavaFound) out.push("a lava lake for the cast");
  return out;
}

/** Whether an ore of this kind is taken now, and from how far: wanted and short, else the valuable ones, coal while short. */
export function takeRange(kind: OreKind, want: CaveWant, inventory: Readonly<Record<string, number>>): number {
  if (kind === "iron" || kind === "gold" || kind === "diamond" || kind === "coal") {
    const n = want[kind];
    const have = carriedOf(inventory, kind);
    if (n && have < n) return TAKE_WANTED;
    if (kind === "coal") return have < COAL_ALONG ? TAKE_COAL : 0;
    return TAKE_VALUABLE;
  }
  return 0;
}

/** The depth a kind is found at most (the 1.18 ore heights): the band explored best, and where the stair goes when no cave is met. */
export const BANDS: Readonly<Record<"iron" | "gold" | "coal" | "diamond" | "lava", { low: number; high: number; descend: number }>> = {
  // Iron: a triangle from -24 to 56 at its most round 16 (and small blobs everywhere below 72).
  iron: { low: -24, high: 56, descend: 16 },
  // Gold: -64 to 32, most round -16.
  gold: { low: -64, high: 32, descend: -16 },
  // Coal: 0 to 192 (most of it high up; in caves above 0).
  coal: { low: 0, high: 96, descend: 40 },
  // Diamonds: below 16, most near the bottom.
  diamond: { low: -64, high: 16, descend: -50 },
  // The lava lakes of the deep caves: their top at -55 (castFind's DEEP_LAVA_TOP).
  lava: { low: -60, high: -40, descend: -54 }
};

/** The band of what is still wanted (the union), and the depth to descend to: the shallowest wanted kind's. */
export function bandOf(want: CaveWant, short: readonly string[]): { low: number; high: number; descend: number } {
  const kinds = (["iron", "gold", "coal", "diamond"] as const).filter((k) => want[k] && short.some((s) => s.startsWith(`${k} `)));
  const all: Array<keyof typeof BANDS> = [...kinds, ...(want.lava && short.some((s) => s.startsWith("a lava")) ? (["lava"] as const) : [])];
  const list = all.length > 0 ? all : (["iron"] as const);
  return {
    low: Math.min(...list.map((k) => BANDS[k].low)),
    high: Math.max(...list.map((k) => BANDS[k].high)),
    descend: Math.max(...list.map((k) => BANDS[k].descend))
  };
}

// ---- the map of what the eyes have seen ----------------------------------------------------------------

/** A cell's sight data (sight.ts's StateInfo): its name, whether it hides all behind it, its part boxes. */
export interface CellLook {
  name: string;
  full: boolean;
  boxes: number[][] | null;
}
export type CellAt = (x: number, y: number, z: number) => CellLook | null;

export const FREE = 1;
export const SOLID = 2;
export const LAVA = 3;
export const WATER = 4;
const AIRS = new Set(["air", "cave_air", "void_air"]);
const WATERS = new Set(["water", "bubble_column"]);
/** Floors not to stand on or count: not solid tops, burning, slippery traps, a dungeon's spawner, dripstone's points. */
const BAD_FLOOR = /^(lava|magma_block|fire|soul_fire|campfire|soul_campfire|.*_carpet|.*_slab|.*_stairs|.*_fence|.*_wall|.*glass.*|.*_leaves|bedrock|spawner|chest|pointed_dripstone|powder_snow|.*_button|.*_pressure_plate|cobweb|scaffolding)$/;
/** Rays go on through water this far (a cave pool's floor is seen a few blocks deep). */
const WATER_SIGHT = 6;

export interface Stand {
  x: number;
  y: number;
  z: number;
  /** The floor block's name. */
  floor: string;
}

export interface OreSeen {
  name: string;
  kind: OreKind;
  at: Vec3Like;
  /** "seen", "taken" (dug), or "left" with why (lava touching it, no tool, the dig failed). */
  state: "seen" | "taken" | "left";
  why?: string;
}

export interface Hazard {
  what: "spawner" | "cobweb" | "flowing_lava";
  at: Vec3Like;
}

/** What one look round added. */
export interface LookResult {
  /** Cells seen for the first time. */
  added: number;
  /** Free cells seen in it beyond CAVE_FROM of the eyes, each once (the stand-in for "in a cave"), when asked for. */
  far?: Set<number>;
  /** Rays that got 16 or more: how open the place is. */
  open16: number;
  rays: number;
  ores: OreSeen[];
  stands: Stand[];
  /** The free cells its rays passed within EDGE_REACH of the eyes (for the faces round them, `seeFaces`). */
  passed?: Set<number>;
  /** Cells the rays missed whose face toward a passed free cell the eyes see: seen by that face (`seeFaces`). */
  byFace?: number;
}

/** Free cells within this of the eyes are looked at for the edge of the seen. */
export const EDGE_REACH = 48;

/**
 * Whether the eyes see the face of cell `u` that turns toward its neighbour `u - n`... (a test's world): the face's
 * middle and four points on it (blockInSight's), a hair inside `u`, each by a line from the eye that no full block,
 * no block with a shape and no lava hides before it reaches `u`. In the body sight.ts's own lineOfSight does it (the
 * shapes' boxes met exactly, as blockInSight does).
 */
export type FaceInView = (eye: Vec3Like, u: Vec3Like, point: Vec3Like) => boolean;

/** The pure line of sight for FaceInView in a world of `cellAt` (shaped blocks hide whole: a little less is seen). */
export function lineReaches(cellAt: CellAt, from: Vec3Like, to: Vec3Like, target: Vec3Like): boolean {
  let x = Math.floor(from.x);
  let y = Math.floor(from.y);
  let z = Math.floor(from.z);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? 1 / Math.abs(dx) : Infinity;
  const tDeltaY = dy !== 0 ? 1 / Math.abs(dy) : Infinity;
  const tDeltaZ = dz !== 0 ? 1 / Math.abs(dz) : Infinity;
  let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - from.x : from.x - x) * tDeltaX : Infinity;
  let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - from.y : from.y - y) * tDeltaY : Infinity;
  let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - from.z : from.z - z) * tDeltaZ : Infinity;
  for (let i = 0; i < 4096; i++) {
    if (x === target.x && y === target.y && z === target.z) return true;
    const c = cellAt(x, y, z);
    if (!c || c.full || c.boxes) return false;
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      if (tMaxX > 1) break;
      x += stepX;
      tMaxX += tDeltaX;
    } else if (tMaxY < tMaxZ) {
      if (tMaxY > 1) break;
      y += stepY;
      tMaxY += tDeltaY;
    } else {
      if (tMaxZ > 1) break;
      z += stepZ;
      tMaxZ += tDeltaZ;
    }
  }
  return false;
}

const N6: ReadonlyArray<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** Points on a face in its two tangent directions, the middle first (sight.ts's ON_FACE). */
const ON_FACE: ReadonlyArray<[number, number]> = [[0, 0], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]];

const key3 = (x: number, y: number, z: number, ox: number, oz: number): number => ((x - ox + MAP_HALF) * (2 * MAP_HALF) + (z - oz + MAP_HALF)) * 512 + (y + 64);

/**
 * The cave as the eyes have seen it: every cell a ray from the eyes passed through (free, or water) or stopped at
 * (solid, lava), the floors whose tops were seen with room over them, the ores, still lava tops and hazards seen.
 * In a local frame round `origin` (MAP_HALF across each way; cells beyond are not kept). Pure but for `cellAt`.
 */
export class CaveMap {
  readonly seen = new Map<number, number>();
  readonly stands = new Map<number, Stand>();
  readonly ores = new Map<number, OreSeen>();
  /** Still lava with nothing over it (lake tops), by cell. */
  readonly lavaTops = new Map<number, Vec3Like>();
  readonly hazards: Hazard[] = [];
  /** Stands walked to, and where walks failed. */
  readonly visited: Vec3Like[] = [];
  readonly failed: Vec3Like[] = [];
  /** Frontier cells given up (seen from close by and still unseen: a crevice; or no way to them). */
  readonly dead = new Set<number>();

  /** The way walked since the entry, every few blocks; the entry first. */
  readonly trail: Vec3Like[] = [];
  /** Torches the calls set. */
  readonly torches: Vec3Like[] = [];
  /** Heard ways a tunnel hop got nowhere (lava, water, rock the pathfinder would not dig), and where: not taken again from near there. */
  readonly nowhere: Array<{ at: Vec3Like; direction: string }> = [];

  /** Whether a heard way got nowhere within 8 of `at` before. */
  wentNowhere(at: Vec3Like, direction: string): boolean {
    return this.nowhere.some((n) => n.direction === direction && Math.hypot(n.at.x - at.x, n.at.y - at.y, n.at.z - at.z) <= 8);
  }
  readonly ox: number;
  readonly oz: number;

  constructor(
    readonly origin: Vec3Like,
    readonly dimension = "overworld"
  ) {
    this.ox = Math.floor(origin.x);
    this.oz = Math.floor(origin.z);
  }

  key(x: number, y: number, z: number): number {
    return key3(x, y, z, this.ox, this.oz);
  }

  inFrame(x: number, z: number): boolean {
    return Math.abs(x - this.ox) < MAP_HALF && Math.abs(z - this.oz) < MAP_HALF;
  }

  decode(k: number): Vec3Like {
    const y = (k % 512) - 64;
    const rest = Math.floor(k / 512);
    const lz = rest % (2 * MAP_HALF);
    const lx = Math.floor(rest / (2 * MAP_HALF));
    return { x: lx - MAP_HALF + this.ox, y, z: lz - MAP_HALF + this.oz };
  }

  /**
   * 12e: a cell seen solid once and air now (a block dug or broken since: a door, a wall the stronghold search broke
   * through) is free again; off by default (a grazing ray's solid stays, as before). The stronghold search turns it on:
   * an iron door broken there stayed solid in its map, its upper half's update a tick after the lower's, and the way
   * through it was shut to the search's walk for good (the drill's site at (5648, 768)).
   */
  reopenAir = false;

  private reopen(x: number, y: number, z: number): void {
    const k = this.key(x, y, z);
    if (this.seen.get(k) === SOLID) this.seen.set(k, FREE);
  }

  stateAt(x: number, y: number, z: number): number {
    return this.seen.get(this.key(x, y, z)) ?? 0;
  }

  private mark(x: number, y: number, z: number, state: number): boolean {
    const k = this.key(x, y, z);
    const was = this.seen.get(k);
    if (was === undefined) {
      this.seen.set(k, state);
      return true;
    }
    // Solid and lava win over free (a ray may graze a cell another stops at).
    if ((state === SOLID || state === LAVA) && was !== state) this.seen.set(k, state);
    return false;
  }

  /**
   * One look round from `eye`: rays `from` to `to` of `rays` (a Fibonacci sphere), each to the first cell that
   * hides what is behind it (a full block, lava, a block with a shape), through water a few blocks; the cells
   * passed and the one it stops at are kept. `isStill(x, y, z)`: whether a lava cell is a source (level 0).
   */
  look(eye: Vec3Like, cellAt: CellAt, rays: number, reach: number, out: LookResult, from = 0, to = rays, isStill: (x: number, y: number, z: number) => boolean = () => true, faceInView?: FaceInView): void {
    const outside = (x: number, y: number, z: number): boolean => this.outside(x, y, z, cellAt);
    const passed = (out.passed ??= new Set<number>());
    const golden = Math.PI * (3 - Math.sqrt(5));
    const ex = Math.floor(eye.x);
    const ey = Math.floor(eye.y);
    const ez = Math.floor(eye.z);
    for (let i = from; i < to; i++) {
      const dy = 1 - (2 * (i + 0.5)) / rays;
      const r = Math.sqrt(Math.max(0, 1 - dy * dy));
      const theta = golden * i;
      const dx = Math.cos(theta) * r;
      const dz = Math.sin(theta) * r;
      let x = ex;
      let y = ey;
      let z = ez;
      const stepX = dx > 0 ? 1 : -1;
      const stepY = dy > 0 ? 1 : -1;
      const stepZ = dz > 0 ? 1 : -1;
      const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
      const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
      const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
      let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - eye.x : eye.x - x) * tDeltaX : Infinity;
      let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - eye.y : eye.y - y) * tDeltaY : Infinity;
      let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - eye.z : eye.z - z) * tDeltaZ : Infinity;
      let t = 0;
      /** The axis the ray last crossed into the cell by: 1 means from above (it came down through the top face). */
      let enteredFromAbove = false;
      let water = 0;
      out.rays++;
      for (;;) {
        if (t > reach || !this.inFrame(x, z) || y < -64 || y > 319) {
          break;
        }
        const info = cellAt(x, y, z);
        if (!info) break;
        const name = info.name;
        if (AIRS.has(name)) {
          if (this.mark(x, y, z, FREE)) out.added++;
          else if (this.reopenAir) this.reopen(x, y, z);
          if (t <= EDGE_REACH) passed.add(this.key(x, y, z));
          if (out.far && t >= CAVE_FROM && !outside(x, y, z)) out.far.add(this.key(x, y, z));
        } else if (WATERS.has(name)) {
          if (this.mark(x, y, z, WATER)) out.added++;
          if (++water > WATER_SIGHT) break;
        } else if (name === "lava") {
          if (this.mark(x, y, z, LAVA)) out.added++;
          const above = cellAt(x, y + 1, z);
          if (above && AIRS.has(above.name)) {
            if (isStill(x, y, z)) this.lavaTops.set(this.key(x, y, z), { x, y, z });
            else this.noteHazard("flowing_lava", { x, y, z });
          }
          break;
        } else if (info.full || info.boxes) {
          if (this.mark(x, y, z, SOLID)) out.added++;
          const kind = ORES[name];
          if (kind) {
            const k = this.key(x, y, z);
            if (!this.ores.has(k)) {
              const ore: OreSeen = { name, kind, at: { x, y, z }, state: "seen" };
              this.ores.set(k, ore);
              out.ores.push(ore);
            }
          }
          if (name === "spawner") this.noteHazard("spawner", { x, y, z });
          // A floor: a full block whose top the ray came down onto, room for the body over it.
          if (info.full && enteredFromAbove && !BAD_FLOOR.test(name)) {
            const k = this.key(x, y + 1, z);
            if (!this.stands.has(k)) {
              const above = cellAt(x, y + 1, z);
              const head = cellAt(x, y + 2, z);
              if (above && head && roomFor(above) && roomFor(head)) {
                const stand: Stand = { x, y: y + 1, z, floor: name };
                this.stands.set(k, stand);
                out.stands.push(stand);
              }
            }
          }
          break;
        } else {
          // A plant, a torch, lichen, a cobweb: seen, and the ray goes on.
          if (this.mark(x, y, z, FREE)) out.added++;
          if (name === "cobweb") this.noteHazard("cobweb", { x, y, z });
          if (out.far && t >= CAVE_FROM && !outside(x, y, z)) out.far.add(this.key(x, y, z));
        }
        if (tMaxX < tMaxY && tMaxX < tMaxZ) {
          x += stepX;
          t = tMaxX;
          tMaxX += tDeltaX;
          enteredFromAbove = false;
        } else if (tMaxY < tMaxZ) {
          y += stepY;
          t = tMaxY;
          tMaxY += tDeltaY;
          enteredFromAbove = stepY < 0;
        } else {
          z += stepZ;
          t = tMaxZ;
          tMaxZ += tDeltaZ;
          enteredFromAbove = false;
        }
      }
      if (t >= 16) out.open16++;
    }
    // The look's last piece: the faces round what it passed that the rays missed.
    if (to >= rays) out.byFace = (out.byFace ?? 0) + this.seeFaces(eye, passed, cellAt, out, faceInView ?? ((e, u, p) => lineReaches(cellAt, e, p, u)));
  }

  /**
   * The faces the rays missed: for each free cell this look's rays passed, each of the six neighbours no ray reached
   * whose face toward the free cell the eyes see (turned toward them, and a line to its middle or one of four points on
   * it that nothing hides: blockInSight's test) is seen by that face, as the game draws it: free, water, lava, or solid
   * (and an ore or a floor's top then, as a ray's hit). The rays are a sample (about 1.4 degrees apart) and miss the
   * cells of a wall or a floor seen at a slant down a passage; with this they are seen as they are, and what stays
   * unseen beside the seen open space is what the eyes do not see (round a corner, behind a pillar, beyond the reach):
   * the frontier, with nothing read of it. Returns how many it saw.
   */
  seeFaces(eye: Vec3Like, passed: Iterable<number>, cellAt: CellAt, out: LookResult, faceInView: FaceInView): number {
    let added = 0;
    for (const k of passed) {
      if (this.seen.get(k) !== FREE) continue;
      const f = this.decode(k);
      for (const [nx, ny, nz] of N6) {
        const u = { x: f.x + nx, y: f.y + ny, z: f.z + nz };
        const uk = this.key(u.x, u.y, u.z);
        if (this.seen.has(uk)) continue;
        // The face between f and u: its middle, and its normal toward f (-n); the eyes on f's side of it.
        const cx = f.x + 0.5 + nx * 0.5;
        const cy = f.y + 0.5 + ny * 0.5;
        const cz = f.z + 0.5 + nz * 0.5;
        if ((eye.x - cx) * -nx + (eye.y - cy) * -ny + (eye.z - cz) * -nz <= 0) continue;
        // Its two tangent directions.
        const [ux, uy, uz] = nx !== 0 ? [0, 1, 0] : [1, 0, 0];
        const [vx, vy, vz] = nz !== 0 ? [0, 1, 0] : [0, 0, 1];
        let seen = false;
        for (const [a, b] of ON_FACE) {
          // A hair inside u, so the line ends in it.
          const point = { x: cx + a * ux + b * vx + nx * 0.01, y: cy + a * uy + b * vy + ny * 0.01, z: cz + a * uz + b * vz + nz * 0.01 };
          if (faceInView(eye, u, point)) {
            seen = true;
            break;
          }
        }
        if (!seen) continue;
        const c = cellAt(u.x, u.y, u.z);
        if (!c) continue;
        const name = c.name;
        if (AIRS.has(name) || (!c.full && !c.boxes && !WATERS.has(name) && name !== "lava")) {
          if (!this.mark(u.x, u.y, u.z, FREE) && this.reopenAir && AIRS.has(name)) this.reopen(u.x, u.y, u.z);
        }
        else if (WATERS.has(name)) this.mark(u.x, u.y, u.z, WATER);
        else if (name === "lava") this.mark(u.x, u.y, u.z, LAVA);
        else {
          this.mark(u.x, u.y, u.z, SOLID);
          const kind = ORES[name];
          if (kind && !this.ores.has(uk)) {
            const ore: OreSeen = { name, kind, at: { x: u.x, y: u.y, z: u.z }, state: "seen" };
            this.ores.set(uk, ore);
            out.ores.push(ore);
          }
          // Its top seen from the free cell over it: a floor, with room for the body.
          if (ny === -1 && c.full && !BAD_FLOOR.test(name) && !this.stands.has(k)) {
            const head = cellAt(f.x, f.y + 1, f.z);
            if (head && roomFor(head)) {
              const stand: Stand = { x: f.x, y: f.y, z: f.z, floor: name };
              this.stands.set(k, stand);
              out.stands.push(stand);
            }
          }
        }
        added++;
      }
    }
    return added;
  }

  /** The highest full block of each column looked at (the sky over a cell: none above it), kept. */
  private readonly tops = new Map<number, number>();

  /** Under the open sky (nothing full over it in its column) at OUTSIDE_FROM_Y or higher: the surface, not a cave. */
  outside(x: number, y: number, z: number, cellAt: CellAt): boolean {
    if (y < OUTSIDE_FROM_Y) return false;
    const k = (x - this.ox + MAP_HALF) * (2 * MAP_HALF) + (z - this.oz + MAP_HALF);
    let top = this.tops.get(k);
    if (top === undefined) {
      top = -Infinity;
      for (let h = 319; h >= OUTSIDE_FROM_Y; h--) {
        const c = cellAt(x, h, z);
        // A tree is no roof (series pair 3 explored a mountain's slopes under spruces as a cave).
        if (c?.full && !TREE.test(c.name)) {
          top = h;
          break;
        }
      }
      this.tops.set(k, top);
    }
    return y > top;
  }

  private noteHazard(what: Hazard["what"], at: Vec3Like): void {
    if (this.hazards.length >= 400) return;
    if (this.hazards.some((h) => h.what === what && Math.abs(h.at.x - at.x) + Math.abs(h.at.y - at.y) + Math.abs(h.at.z - at.z) <= 2)) return;
    this.hazards.push({ what, at });
  }
}

/** Tree parts and what grows on the surface: no cave's roof. */
export const TREE = /_(leaves|log|wood)$|^(mushroom_stem|brown_mushroom_block|red_mushroom_block|bamboo|snow_block|powder_snow|pumpkin|melon|hay_block)$/;

/** A cell the body stands or walks in: no box, nothing that burns, flows, holds or carries off. */
function roomFor(c: CellLook): boolean {
  return !c.full && !c.boxes && !/lava|water|fire|portal|berry|cobweb|powder_snow|bubble/.test(c.name);
}

export interface FrontierGroup {
  /** Its cells (unseen, at the edge of the seen open space). */
  size: number;
  centre: Vec3Like;
  /** The cell nearest the bot, and the group's height span. */
  nearest: Vec3Like;
  minY: number;
  maxY: number;
  keys: number[];
}

/** Yields to the event loop every so many steps of a long loop. */
export type Yield = () => Promise<void>;

/**
 * The edge of what is known round `here`: the cells next to a seen free cell that no ray reached and that are
 * open themselves (`open`: air or a plant, not water or lava), not given up; grouped where they touch (the 26
 * round each). Within PLAN_RADIUS across and PLAN_DY up and down of `here`.
 *
 * Why the one cell's openness is read: the eyes' rays are a sample (about 1.4 degrees apart) and miss cells of a
 * wall or a floor seen at a slant down a passage, which then look like the unknown; a player sees those faces
 * (the game draws faces, it does not sample them), and sees just as well where the wall is not: the mouth of a
 * passage off to the side, a hole in the floor, the space beyond the rays' reach. So a cell the rays missed beside
 * one they passed counts as the edge of the cave only when it is open, as the eyes would show it. (First tried
 * without it, by how many of the cell's neighbours were unseen: in a passage 3 wide the walls and the floor 20 to
 * 25 blocks on, seen at a slant, made groups of 35 to 97 cells, bigger than the real way round its corner.)
 */
export async function frontierGroups(map: CaveMap, here: Vec3Like, pause?: Yield, outside?: (x: number, y: number, z: number) => boolean, fromWater = false): Promise<FrontierGroup[]> {
  const cells = new Set<number>();
  let n = 0;
  for (const [k, state] of map.seen) {
    if (++n % 20000 === 0 && pause) await pause();
    // 12e: beside seen water too, when asked (a flooded corridor's far end: the rays see 6 cells into water).
    if (state !== FREE && !(fromWater && state === WATER)) continue;
    const c = map.decode(k);
    if (Math.abs(c.x - here.x) > PLAN_RADIUS || Math.abs(c.z - here.z) > PLAN_RADIUS || Math.abs(c.y - here.y) > PLAN_DY) continue;
    for (const [ax, ay, az] of N6) {
      const x = c.x + ax;
      const y = c.y + ay;
      const z = c.z + az;
      const nk = map.key(x, y, z);
      if (map.seen.has(nk) || cells.has(nk) || map.dead.has(nk)) continue;
      if (outside?.(x, y, z)) continue;
      cells.add(nk);
    }
  }
  // Grouped by touch.
  const groups: FrontierGroup[] = [];
  const taken = new Set<number>();
  for (const start of cells) {
    if (taken.has(start)) continue;
    taken.add(start);
    const queue = [start];
    const keys: number[] = [];
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let minY = Infinity;
    let maxY = -Infinity;
    let nearest: Vec3Like | null = null;
    let nearestD = Infinity;
    for (let i = 0; i < queue.length; i++) {
      const k = queue[i];
      keys.push(k);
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
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            if (!dx && !dy && !dz) continue;
            const nk = map.key(c.x + dx, c.y + dy, c.z + dz);
            if (cells.has(nk) && !taken.has(nk)) {
              taken.add(nk);
              queue.push(nk);
            }
          }
        }
      }
    }
    const size = keys.length;
    groups.push({ size, centre: { x: sx / size, y: sy / size, z: sz / size }, nearest: nearest!, minY, maxY, keys });
  }
  return groups.sort((a, b) => b.size - a.size);
}

/** Seen water beside cells no ray reached within PLAN_RADIUS of `here`: the way on goes under water. Pure but for the map. */
export function waterEdges(map: CaveMap, here: Vec3Like): number {
  let n = 0;
  for (const [k, state] of map.seen) {
    if (state !== WATER) continue;
    const c = map.decode(k);
    if (Math.abs(c.x - here.x) > PLAN_RADIUS || Math.abs(c.z - here.z) > PLAN_RADIUS || Math.abs(c.y - here.y) > PLAN_DY) continue;
    const sides: Array<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]];
    if (sides.some(([a, b, d]) => !map.seen.has(map.key(c.x + a, c.y + b, c.z + d)))) n++;
  }
  return n;
}

export interface PlanContext {
  here: Vec3Like;
  /** The depth band of what is wanted. */
  band: { low: number; high: number };
  /** A compass lead (lava heard), as a unit vector across, and how much it weighs. */
  lead?: { x: number; z: number; weight: number };
  /** Hostiles in sight, to keep away from. */
  hostiles: readonly Vec3Like[];
  /** Whether a stand is outside (open to the sky up high), burning beside, or wet; from the body. */
  bad?: (s: Stand) => string | null;
}

export interface StandPick {
  stand: Stand;
  group: FrontierGroup;
  score: number;
  why: string;
}

/**
 * The next stand: for each frontier group, the seen stand nearest its nearest cell (within STAND_NEAR across and
 * a few up or down), not reached or failed before, not lower than STAND_DOWN below the feet (8s: none left for a
 * danger met before: only the mobs in sight now weigh); weighed by the group's size (what the look from there may
 * show), less the way there, the climb, the depth outside the wanted band, the mobs near it; a lead (lava heard) adds
 * for its way. Pure.
 */
export function pickStand(groups: readonly FrontierGroup[], stands: Iterable<Stand>, map: Pick<CaveMap, "visited" | "failed">, c: PlanContext): StandPick[] {
  // The stands near, in buckets of 8 (a group looks at the buckets round its nearest cell only).
  const buckets = new Map<string, Stand[]>();
  const bucket = (x: number, y: number, z: number): string => `${Math.floor(x / 8)},${Math.floor(y / 8)},${Math.floor(z / 8)}`;
  for (const s of stands) {
    if (Math.abs(s.x - c.here.x) > PLAN_RADIUS + STAND_NEAR || Math.abs(s.z - c.here.z) > PLAN_RADIUS + STAND_NEAR || Math.abs(s.y - c.here.y) > PLAN_DY + 4) continue;
    if (s.y < c.here.y - STAND_DOWN) continue;
    if (Math.hypot(s.x + 0.5 - c.here.x, s.z + 0.5 - c.here.z) < 2.5 && Math.abs(s.y - c.here.y) <= 1) continue;
    if (map.visited.some((v) => Math.hypot(v.x - s.x, v.y - s.y, v.z - s.z) <= SAME_STAND)) continue;
    if (map.failed.some((f) => Math.hypot(f.x - s.x, f.y - s.y, f.z - s.z) <= SAME_STAND)) continue;
    const k = bucket(s.x, s.y, s.z);
    const list = buckets.get(k);
    if (list) list.push(s);
    else buckets.set(k, [s]);
  }
  const picks: StandPick[] = [];
  // The biggest groups (a single cell is the rays' noise), at most PICK_GROUPS of them.
  for (const g of groups.filter((g) => g.size >= 2).slice(0, PICK_GROUPS)) {
    let best: Stand | null = null;
    let bestD = Infinity;
    const near: Stand[] = [];
    const bx = Math.floor(g.nearest.x / 8);
    const by = Math.floor(g.nearest.y / 8);
    const bz = Math.floor(g.nearest.z / 8);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) near.push(...(buckets.get(`${bx + dx},${by + dy},${bz + dz}`) ?? []));
    for (const s of near) {
      if (s.y > g.maxY + 2 || s.y < g.minY - 6) continue;
      const d = Math.hypot(s.x - g.nearest.x, (s.y - g.nearest.y) * 0.5, s.z - g.nearest.z);
      if (d > STAND_NEAR || d >= bestD) continue;
      if (c.bad?.(s)) continue;
      best = s;
      bestD = d;
    }
    if (!best) continue;
    const way = Math.hypot(best.x + 0.5 - c.here.x, best.y - c.here.y, best.z + 0.5 - c.here.z);
    const climb = Math.max(0, best.y - c.here.y - 2);
    const out = best.y < c.band.low ? c.band.low - best.y : best.y > c.band.high ? best.y - c.band.high : 0;
    let score = 12 * Math.log2(1 + Math.min(g.size, 400)) - way - 1.5 * climb - 0.5 * out;
    const mob = c.hostiles.reduce((m, h) => Math.min(m, Math.hypot(h.x - best!.x, h.y - best!.y, h.z - best!.z)), Infinity);
    if (mob < 12) score -= (12 - mob) * 4;
    if (c.lead) {
      const dx = best.x + 0.5 - c.here.x;
      const dz = best.z + 0.5 - c.here.z;
      const flat = Math.hypot(dx, dz) || 1;
      score += c.lead.weight * ((dx * c.lead.x + dz * c.lead.z) / flat);
    }
    picks.push({ stand: best, group: g, score, why: `a frontier of ${g.size} cells ${Math.round(bestD)} from a stand ${Math.round(way)} off${climb ? `, ${climb} up` : ""}${out ? `, ${out} outside the band` : ""}${mob < 12 ? `, a mob ${Math.round(mob)} from it` : ""}` });
  }
  return picks.sort((a, b) => b.score - a.score);
}

// ---- lava lakes ---------------------------------------------------------------------------------------

export interface LakeSeen {
  /** Still lava tops of the lake seen (one level, 4-connected). */
  still: number;
  y: number;
  /** A cell of it nearest the bot, and its middle. */
  nearest: Vec3Like;
  middle: Vec3Like;
  cells: Vec3Like[];
}

/** The lakes among the still lava tops seen: 4-connected cells of one height, biggest first. Pure. */
export function lakesOf(tops: Iterable<Vec3Like>, here: Vec3Like): LakeSeen[] {
  const byKey = new Map<string, Vec3Like>();
  for (const t of tops) byKey.set(`${t.x},${t.y},${t.z}`, t);
  const done = new Set<string>();
  const lakes: LakeSeen[] = [];
  for (const [k0, t0] of byKey) {
    if (done.has(k0)) continue;
    done.add(k0);
    const cells = [t0];
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${c.x + dx},${c.y},${c.z + dz}`;
        const n = byKey.get(k);
        if (n && !done.has(k)) {
          done.add(k);
          cells.push(n);
        }
      }
    }
    let nearest = cells[0];
    let nd = Infinity;
    let mx = 0;
    let mz = 0;
    for (const c of cells) {
      mx += c.x;
      mz += c.z;
      const d = Math.hypot(c.x + 0.5 - here.x, c.y - here.y, c.z + 0.5 - here.z);
      if (d < nd) {
        nd = d;
        nearest = c;
      }
    }
    lakes.push({ still: cells.length, y: t0.y, nearest, middle: { x: mx / cells.length, y: t0.y, z: mz / cells.length }, cells });
  }
  return lakes.sort((a, b) => b.still - a.still);
}

/** Still lava seen a lake needs before its edges are weighed for the cast (a puddle or a channel's end is none). */
export const EDGE_LAKE_SEEN = 8;
/** Lava past the water's run an edge site needs here (castSite's rankSites ranks those with less last). */
export const EDGE_LAVA_OFF = 6;

/**
 * A lake fit for the cast portal (castPortal): with EDGE_LAKE_SEEN still lava seen, an edge site at its seen lava
 * (castSite's planSite, with EDGE_LAVA_OFF past the water's run and at most MAX_DIGS to dig), else enough still
 * lava seen for the room beside it (ROOM_LAVA, castFind's rule). Null when it is neither.
 */
export function lakeFit(lake: LakeSeen, blockAt: (p: Vec3) => SiteBlock | null | undefined, maxFrames = 240): "edge" | "room" | null {
  if (lake.still < EDGE_LAKE_SEEN) return null;
  let frames = 0;
  for (const c of lake.cells) {
    for (const f of framesAt(new Vec3(c.x, c.y, c.z))) {
      if (++frames > maxFrames) break;
      for (const three of [false, true]) {
        const r = planSite(blockAt, f, three);
        if ("plan" in r && r.plan.lavaOff >= Math.max(MIN_LAVA_PAST_WATER, EDGE_LAVA_OFF) && r.plan.digs.length <= MAX_DIGS) return "edge";
      }
    }
    if (frames > maxFrames) break;
  }
  return lake.still >= ROOM_LAVA ? "room" : null;
}

// ---- danger --------------------------------------------------------------------------------------------

/** 17c (parched.ts): the parched too (parchedKnobs.shooter). */
const SHOOTERS = withParched(["skeleton", "stray", "bogged"]);

export interface MobSeen {
  name: string;
  distance: number;
  at: Vec3Like;
}

/** Danger to leave, said, or null: a group of hostiles in sight (GROUP_COUNT within GROUP_NEAR), or shooters (SHOOTERS_COUNT within SHOOTERS_NEAR). Pure. */
export function dangerToLeave(mobs: readonly MobSeen[]): string | null {
  const near = mobs.filter((m) => m.distance <= GROUP_NEAR);
  if (near.length >= GROUP_COUNT) return `${near.length} hostiles in sight within ${GROUP_NEAR} (${[...new Set(near.map((m) => m.name))].join(", ")})`;
  const shooters = mobs.filter((m) => SHOOTERS.has(m.name) && m.distance <= SHOOTERS_NEAR);
  if (shooters.length >= SHOOTERS_COUNT) return `${shooters.length} ${shooters[0].name}s in sight within ${SHOOTERS_NEAR}`;
  return null;
}

/** 7k, 8s: a call cut by a flight from a group (or with such a group in sight as it ends): where and by what, said in the trace (information: since 8s no part is left alone). */
function noteCutByDanger(bot: Bot, reason: unknown): void {
  try {
    const why = typeof reason === "string" ? reason : "";
    const mobs = hostilesInSight(bot);
    const danger = dangerToLeave(mobs) ?? (/flee_group|a dangerous group/.test(why) ? why.replace(/^reflex /, "").slice(0, 140) : null);
    if (!danger) return;
    const near = mobs.slice(0, GROUP_COUNT);
    const p = bot.entity.position;
    const at = near.length > 0 ? { x: near.reduce((s, x) => s + x.at.x, 0) / near.length, y: near.reduce((s, x) => s + x.at.y, 0) / near.length, z: near.reduce((s, x) => s + x.at.z, 0) / near.length } : { x: p.x, y: p.y, z: p.z };
    trail(bot, `cut by danger at ${fmt(at)} (the bot at ${fmt(p)}): ${danger}`);
  } catch {
    // the bot gone: nothing to note
  }
}

/**
 * The point on the way back (the trail, newest last) to walk to, to be `clear` from the danger at `from`: the
 * newest trail point that far from it with the way along the trail to it at least 6. Null when none is (then the
 * entry, the trail's first). Pure.
 */
export function retreatPoint(trail: readonly Vec3Like[], here: Vec3Like, from: Vec3Like, clear = RETREAT_CLEAR): Vec3Like | null {
  let along = 0;
  let last = here;
  for (let i = trail.length - 1; i >= 0; i--) {
    const p = trail[i];
    along += Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z);
    last = p;
    if (along >= 6 && Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) >= clear) return p;
  }
  return trail[0] ?? null;
}

/** The way back's length along the trail from here to the entry. Pure. */
export function wayBackBlocks(trail: readonly Vec3Like[], here: Vec3Like): number {
  let n = 0;
  let last = here;
  for (let i = trail.length - 1; i >= 0; i--) {
    n += Math.hypot(trail[i].x - last.x, trail[i].y - last.y, trail[i].z - last.z);
    last = trail[i];
  }
  return Math.round(n);
}

// ---- what to say after a call ---------------------------------------------------------------------------

export interface NextFacts {
  stoppedBecause: string;
  short: readonly string[];
  lava?: { at: Vec3Like; site: "edge" | "room" } | null;
  lavaWanted: boolean;
  wayBack: number;
  entry: Vec3Like | null;
  noIronPickaxe: boolean;
  goldOrDiamondSeen: boolean;
}

/** The `next` of the result: what to do after this call. Pure. */
export function nextWords(f: NextFacts): string {
  const back = f.entry ? `; the way back to where it came in is ${f.wayBack} blocks (${f.entry.x}, ${f.entry.y}, ${f.entry.z})` : "";
  const gold = f.noIronPickaxe && f.goldOrDiamondSeen ? "; gold or diamonds were seen but need an iron pickaxe: make one (3 iron ingots) and call it again" : "";
  if (f.lava && f.lavaWanted) return `a lava lake fit for the cast is in sight (${f.lava.site === "edge" ? "an edge to cast at" : "a room to dig beside it"}): mc.castPortal() here, timeout_seconds 600${back}`;
  if (f.short.length === 0) return `all of it is carried: go on with your plan (smelt the raw ore in a furnace)${back}${gold}`;
  if (/^low health/.test(f.stoppedBecause)) return `eat and rest first (mc.wait while the body eats; away from mobs), then call it again for ${f.short.join(", ")}${back}`;
  if (/^danger/.test(f.stoppedBecause)) return `mobs keep coming here: fight them from a safe place or go back up the way it came, then call it again${back}`;
  if (/^the inventory is full/.test(f.stoppedBecause)) return `the body asked what can go and nothing more went out (the events say why): store what the task does not need in a chest (mc.deposit) or use it up, then call it again${back}`;
  if (/^time/.test(f.stoppedBecause)) return `call it again to go on (it remembers the cave): still short ${f.short.join(", ")}${back}${gold}`;
  if (/^no pickaxe to spare/.test(f.stoppedBecause)) return `make another pickaxe (3 cobblestone and 2 sticks at a crafting table), then call it again for ${f.short.join(", ")}; keep one for the way back up${back}`;
  if (/^no (food|weapon)/.test(f.stoppedBecause)) return f.stoppedBecause.replace(/^[^:]*: /, "");
  if (/^no way into the cave/.test(f.stoppedBecause)) return `get ${f.short.join(", ")} as before, away from that lava: ore in sight (mc.findBlocks, mc.mine), else mc.stripMine({ want }) at its depth; call it again at another cave's mouth${gold}`;
  if (/^no cave in sight/.test(f.stoppedBecause)) return `get ${f.short.join(", ")} as before: ore in sight (mc.findBlocks, mc.mine: cliffs, ravines, the stair's walls), else mc.stripMine({ want }) at its depth; call it again when a cave or a cave's mouth comes into sight (a stair or a tunnel that opens into one)${gold}`;
  return `this cave is seen through, still short ${f.short.join(", ")}: on as before (mc.stripMine({ want }) at its depth), and call it again in the next cave you come upon${back}${gold}`;
}

// ---- the body --------------------------------------------------------------------------------------------

export interface ExploreCaveOptions {
  /** What to look for: counts of iron, gold, coal, diamond (carried, raw or ore), and lava: true for a lake fit for the cast. Default { iron: 20 }. */
  want?: CaveWant;
  /** The call's time in seconds (default 300, at most 570). */
  maxSeconds?: number;
  /** Set torches carried where the bot stands in the dark (default true; craft them from coal and sticks when out). */
  torches?: boolean;
  /**
   * Dig to look for a cave: with no cave in sight a stair down and tunnel hops toward what is heard, and from a cave
   * seen through a stair down to the next (6q's measurement: from a fresh spot this lost to mining as before, 0 of 3
   * against 2 of 3, so it is off by default: the call explores the cave it is in or whose mouth is in sight, else it
   * says so at once).
   */
  dig?: boolean;
  /** Forget the cave's memory and start a new one here. */
  fresh?: boolean;
}

export interface ExploreCaveResult {
  stoppedBecause: string;
  next: string;
  /** What is still short ([] when all of it is carried). */
  short: string[];
  /** Items gained in this call. */
  got: Record<string, number>;
  /** A lava lake fit for the cast, when one was seen (in this call or before in this cave). */
  lava?: { at: Vec3Like; still: number; site: "edge" | "room"; distance: number };
  /** 11z: lava wanted and met by a lake the eyes kept (lavaLakes.ts lakeKnown): where (its nearest top), its still lava seen, its fit, how far. */
  lakeKnown?: LakeKnown;
  /** Ores seen and left (the nearest few), with why. */
  left?: Array<{ name: string; at: Vec3Like; why: string }>;
  seconds: number;
  walked: number;
  /** Stands walked to in this call; cells newly seen; the cave's cells known; frontier groups left near. */
  stands: number;
  newCells: number;
  known: number;
  frontier: number;
  /** The stair down to the cave in this call, and the tunnel hops along the level. */
  descended?: { from: number; to: number; cave: boolean };
  tunnelled?: number;
  /** Leaves for danger, torches set. */
  leaves?: number;
  torches?: number;
  health: { start: number; lowest: number; end: number };
  /** Hostiles seen in sight (the most at once), and hits taken. */
  hostilesSeen: number;
  hurt: number;
  wayBack: { blocks: number; to: Vec3Like | null };
  position: Vec3Like;
  /** 8j: what was thrown out to make room for the ore, and the model's reason. */
  madeRoom?: string;
}

const memories = new WeakMap<Bot, CaveMap>();

/** For tests: forget the cave. */
export function forgetCave(bot: Bot): void {
  memories.delete(bot);
}

/** The bot's cave memory (for tests and the record). */
export function caveMapOf(bot: Bot): CaveMap | undefined {
  return memories.get(bot);
}

const round1 = (n: number): number => Math.round(n * 10) / 10;
const posOf = (bot: Bot): Vec3Like => ({ x: round1(bot.entity.position.x), y: round1(bot.entity.position.y), z: round1(bot.entity.position.z) });
const fmt = (p: Vec3Like): string => `${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`;
const turn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** A line of the call's trail, as an event on the bot ("cave_explore"), for the trace and the tests. */
function trail(bot: Bot, line: string): void {
  bot.emit("cave_explore" as never, line as never);
}

const FOOD_WORDS = /^(cooked_|baked_potato|bread|apple|golden_apple|golden_carrot|carrot|melon_slice|sweet_berries|glow_berries|dried_kelp|pumpkin_pie|cookie|mushroom_stew|rabbit_stew|beetroot_soup|beetroot|suspicious_stew)/;

function hasFood(bot: Bot): boolean {
  return bot.inventory.items().some((i) => FOOD_WORDS.test(i.name));
}

function hasWeapon(bot: Bot): boolean {
  return bot.inventory.items().some((i) => /_sword$|_axe$/.test(i.name));
}

/** Uses left on all the pickaxes carried. */
function pickaxeUses(bot: Bot): number {
  let n = 0;
  for (const i of bot.inventory.items()) {
    if (!i.name.endsWith("_pickaxe")) continue;
    const item = i as unknown as { maxDurability?: number; durabilityUsed?: number; count: number };
    n += Math.max(0, (item.maxDurability ?? 0) - (item.durabilityUsed ?? 0)) * Math.max(1, item.count);
  }
  return n;
}

function bestPickaxe(bot: Bot): string | null {
  const order = ["netherite_pickaxe", "diamond_pickaxe", "iron_pickaxe", "copper_pickaxe", "stone_pickaxe", "golden_pickaxe", "wooden_pickaxe"];
  const names = new Set(bot.inventory.items().map((i) => i.name));
  return order.find((n) => names.has(n)) ?? null;
}

/** Whether a carried tool makes the ore drop. */
function canHarvest(bot: Bot, block: string, cache: Map<string, boolean>): boolean {
  const hit = cache.get(block);
  if (hit !== undefined) return hit;
  let ok = false;
  try {
    const t = toolsForBlock(bot, block);
    const names = new Set(bot.inventory.items().map((i) => i.name));
    ok = !t.needsTool || t.tools.some((n) => names.has(n));
  } catch {
    ok = false;
  }
  cache.set(block, ok);
  return ok;
}

function freeSlots(bot: Bot): number {
  let free = 0;
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) if (!bot.inventory.slots[i]) free += 1;
  return free;
}

/** The hostiles the eyes see now, within 32 (observe's kinds: a neutral one counts once provoked). */
function hostilesInSight(bot: Bot): MobSeen[] {
  const eye = eyePosition(bot);
  const out: MobSeen[] = [];
  for (const info of nearbyEntities(bot, { kind: "hostile", maxDistance: 32 })) {
    const e = bot.entities[info.id] as Entity | undefined;
    if (!e?.position || !entityInSight(bot, e, eye, 32)) continue;
    out.push({ name: info.name, distance: info.distance, at: { x: e.position.x, y: e.position.y, z: e.position.z } });
  }
  return out;
}

// ---- the cue: a cave the model's own mining opened (the owner, 2026-11-22: "Then it should stay with
// mining, or, when it comes upon a cave while doing so, explore it") ----------------------------------------------

/** The cue's look: rays (fewer than a call's), how far, the free cells beyond CAVE_FROM it needs, and how far apart two cues are. */
export const CUE_RAYS = 6000;
export const CUE_REACH = 48;
export const CUE_FREE_CELLS = 200;
export const CUE_SPACING = 32;

/** What the cue saw: the free cells, the ores, the lava. */
function cueSeen(free: number, ores: Readonly<Record<string, number>>, lava: number): string {
  const seen = Object.entries(ores).filter(([, n]) => n > 0).map(([k, n]) => `${k} ore ${n}`);
  return [`${free} free cells`, ...(seen.length ? [`${seen.join(", ")}`] : []), ...(lava > 0 ? [`lava ${lava}`] : [])].join("; ");
}

/**
 * 9d: what the cue names for a bot fit for the caves, by what is wanted: what is in sight first (lava, then the ores
 * seen), the rest after in this order. The owner (2026-11-24): looking for ore (gold) or lava, in full gear, the cave is
 * to be preferred; the model decides.
 */
const CUE_WANTS: ReadonlyArray<{ key: string; call: string; what: string }> = [
  { key: "lava", call: "mc.exploreCave({ want: { lava: true } })", what: "a lava lake for the cast portal" },
  { key: "gold", call: "mc.exploreCave({ want: { gold: 5 } })", what: "gold" },
  { key: "iron", call: "mc.exploreCave({ want: { iron: 20 } })", what: "iron" }
];

/**
 * The cue's line for a bot fit for the caves (full gear, a weapon, food), said with the call that opened the cave (pure).
 * 11s (the owner's word, 2026-11-27: no gold searched for in the overworld, the golden helmet is the Nether's): the call
 * for gold only with gold ore in sight (any call takes gold in sight besides: takeRange).
 */
export function caveCueText(free: number, ores: Readonly<Record<string, number>>, lava: number): string {
  const seen = (key: string): boolean => (key === "lava" ? lava > 0 : (ores[key] ?? 0) > 0);
  const calls = CUE_WANTS.filter((w) => w.key !== "gold" || seen("gold")).sort((a, b) => Number(seen(b.key)) - Number(seen(a.key))).map((w) => `${w.call} for ${w.what}`);
  return `a cave opened here (in sight: ${cueSeen(free, ores, lava)}). In full gear a cave is the better way to ore and lava than digging on (far more in sight than from a stair): looking for either, explore this one first: ${calls.join(", ")} (coal and diamond alike); it takes what is named with its veins. Not looking for any: mining as before`;
}

// ---- the gear for the caves (7k, 7p; round 9d: full gear) ----------------------------------------------------
// 9d, the owner (2026-11-24, translated): "The model decides; when it looks for something (resources such as gold, or
// lava), exploring the cave is to be preferred, but only when it has full gear; otherwise it must not, and it is refused
// hard." Full gear is gearDanger.ts's (6p's night rule): the armour points worn and SHIELD_POINTS for a shield carried
// come to FULL_GEAR_POINTS (18) or more: an iron chestplate, leggings and boots and a shield (18), all iron and a shield
// (20), diamond all over. 7p's floor (under 8 armour points worn is bare, the shield not counted) lies inside it: 7 worn
// and a shield are 12. mc.exploreCave wants full gear, a sword or an axe and food carried (missing_kit, saying what is
// missing); the model's goTo, mine and collect walk into no open cave out of full gear or without food (bareCave.ts, 8u
// raised); a cave the model's own digging opens is left alone while the call would refuse (the cue says so and what is
// missing; with hostiles in sight near, the opening sealed, as 7k's for a bare bot).

/** A thing the gear for the caves lacks: the piece, its iron, the points it adds, and whether it is carried already (to put on). */
export interface GearPiece {
  item: string;
  iron: number;
  points: number;
  carried: boolean;
}

export interface CaveGear {
  /** The armour points worn and SHIELD_POINTS for a shield carried. */
  points: number;
  full: boolean;
  /** What makes it full for the fewest iron (a piece carried costs none), in the body's order; [] when full. */
  make: GearPiece[];
}

/** The shield and the iron pieces, in the body's order (ironBudget.ts: the shield, the chestplate, the boots, the leggings, the helmet). */
const GEAR_PIECES: ReadonlyArray<{ item: string; slot: keyof Worn | null; iron: number; points: number }> = [
  { item: "shield", slot: null, iron: 1, points: SHIELD_POINTS },
  { item: "iron_chestplate", slot: "chest", iron: 8, points: 6 },
  { item: "iron_boots", slot: "feet", iron: 4, points: 2 },
  { item: "iron_leggings", slot: "legs", iron: 7, points: 5 },
  { item: "iron_helmet", slot: "head", iron: 5, points: 2 }
];
const NOTHING_WORN: Worn = { head: null, chest: null, legs: null, feet: null };

/** The gear for the caves (pure): the points worn with the shield's, full or not, and what makes it full for the fewest iron. */
export function caveGear(worn: Worn, shield: boolean, carried: Readonly<Record<string, number>> = {}): CaveGear {
  const points = armourPoints(worn) + (shield ? SHIELD_POINTS : 0);
  if (points >= FULL_GEAR_POINTS) return { points, full: true, make: [] };
  const gains = GEAR_PIECES.map((p) => {
    const now = p.slot ? armourPoints({ ...NOTHING_WORN, [p.slot]: worn[p.slot] }) : shield ? SHIELD_POINTS : 0;
    return { item: p.item, iron: p.iron, points: p.points - now, carried: p.slot !== null && (carried[p.item] ?? 0) > 0 };
  }).filter((g) => g.points > 0);
  let best: GearPiece[] = gains;
  let bestIron = Infinity;
  for (let mask = 1; mask < 1 << gains.length; mask++) {
    const set = gains.filter((_, i) => mask & (1 << i));
    if (points + set.reduce((s, g) => s + g.points, 0) < FULL_GEAR_POINTS) continue;
    const iron = set.reduce((s, g) => s + (g.carried ? 0 : g.iron), 0);
    if (iron < bestIron || (iron === bestIron && set.length < best.length)) {
      best = set;
      bestIron = iron;
    }
  }
  return { points, full: false, make: best };
}

/** The bot's gear for the caves: its armour slots, a shield carried, the pieces carried. */
export function caveGearOf(bot: Bot): CaveGear {
  return caveGear(wornNow(bot), shieldNow(bot), countInventory(bot.inventory.slots));
}

const PIECE_WORDS: Readonly<Record<string, string>> = {
  shield: "a shield (1 iron, 6 planks)",
  iron_chestplate: "an iron chestplate (8 iron)",
  iron_boots: "iron boots (4 iron)",
  iron_leggings: "iron leggings (7 iron)",
  iron_helmet: "an iron helmet (5 iron)"
};

const andList = (parts: readonly string[]): string => (parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

/** What full gear lacks, short (pure): "13 of 18 points; iron leggings (7 iron)". */
export function gearShortWords(g: CaveGear): string {
  const pieces = g.make.map((p) => (p.carried ? `the ${p.item} you carry, put on` : PIECE_WORDS[p.item] ?? p.item));
  return `${g.points} of ${FULL_GEAR_POINTS} points (the armour worn and ${SHIELD_POINTS} for a shield); ${andList(pieces)}`;
}

/** 9d: why the caves are out of full gear, and what to make or put on first by what is carried (pure). */
export function gearRefusal(g: CaveGear, inventory: Readonly<Record<string, number>>): string {
  const made = g.make.filter((p) => !p.carried);
  const worn = g.make.filter((p) => p.carried);
  const need = made.reduce((s, p) => s + p.iron, 0);
  const ingots = inventory.iron_ingot ?? 0;
  const raw = inventory.raw_iron ?? 0;
  const crafts = made.map((p) => `mc.craft("${p.item}")`).join(", ");
  const how = [
    ...(worn.length ? [`put on ${andList(worn.map((p) => `the ${p.item}`))} you carry (mc.wearArmor())`] : []),
    ...(need === 0
      ? []
      : ingots >= need
        ? [`you carry ${ingots} iron ingots: the body makes and puts on the pieces in the next quiet moment between programs (or ${crafts})`]
        : ingots + raw >= need
          ? [`smelt first: ${raw} raw iron carried (mc.smelt("raw_iron", ${Math.min(raw, need - ingots)}), then ${crafts}; the body smelts it by itself too while you stay or mc.wait, with a furnace or 8 cobblestone and fuel, and makes the pieces)`]
          : // 9w: z9v-s6 read "mc.findBlocks in sight, mc.mine" here and wrote its own tunnel loops at once: the strip mine named.
            [`get ${need - ingots - raw} iron more first (${ingots + raw} of ${need} carried): mc.stripMine({ want: { iron: ${need - ingots} } }) (a tunnel with shafts at y 16, the ore in sight taken with its vein)`])
  ];
  return `out of full gear: ${gearShortWords(g)} make it ${FULL_GEAR_POINTS} (an iron chestplate, leggings and boots and a shield are ${FULL_GEAR_POINTS}); ${how.join("; ")}`;
}

/** 9d: the kit mc.exploreCave wants besides a pickaxe: full gear, a sword or an axe, food. */
export interface CaveKit {
  gear: CaveGear;
  weapon: boolean;
  food: boolean;
}

/** What of the kit is missing, short (pure): "full gear", "a sword or an axe", "food". */
export function caveKitShort(k: CaveKit): string[] {
  return [...(k.gear.full ? [] : ["full gear"]), ...(k.weapon ? [] : ["a sword or an axe"]), ...(k.food ? [] : ["food"])];
}

/** The words for no food carried, for the refusal (8u's: food first, from the surface). */
export const CAVE_FOOD_WORDS = "no food carried: with nothing to eat the body cannot heal there; get food first: mc.gatherFood() at the surface (it hunts, the body cooks)";

/** 9d: mc.exploreCave's refusal (pure): what is missing, what to make first, mining on away from the cave. */
export function caveKitRefusal(k: CaveKit, inventory: Readonly<Record<string, number>>): string {
  const parts = [
    ...(k.gear.full ? [] : [gearRefusal(k.gear, inventory)]),
    ...(k.weapon ? [] : ["no sword or axe carried: make a stone sword first (2 cobblestone and a stick)"]),
    ...(k.food ? [] : [CAVE_FOOD_WORDS])
  ];
  return `not into a cave without ${andList(caveKitShort(k))} (only in full gear, the owner's rule): its mobs come in groups and shoot from the dark. ${parts.join(". ")}. Until then mine on as before, away from the cave`;
}

/** The bot's kit for the caves now. */
export function caveKitOf(bot: Bot): CaveKit {
  return { gear: caveGearOf(bot), weapon: hasWeapon(bot), food: hasFood(bot) };
}

export interface UnfitCue {
  /** The hostiles in sight near, by name. */
  mobs: Readonly<Record<string, number>>;
  /** Blocks the body put into the opening; null when no seal was tried (no hostile in sight, or a reflex has the bot). */
  sealed: number | null;
  /** Why the opening is (partly) open still, when a seal was tried. */
  open?: string;
  /** Where the cave lies from the bot (north, south, east, west), or null. */
  lies: string | null;
  /** What the kit lacks (caveKitShort, the gear's with gearShortWords). */
  missing: string;
}

const OPPOSITE: Readonly<Record<string, string>> = { north: "south", south: "north", east: "west", west: "east" };

/** What the kit lacks, for the cue (pure): "full gear (13 of 18 points ...; iron leggings (7 iron)) and food". */
export function kitMissingWords(k: CaveKit): string {
  return andList(caveKitShort(k).map((s) => (s === "full gear" ? `full gear (${gearShortWords(k.gear)})` : s)));
}

/** 7k, 9d: the cue's line for a bot unfit for the caves (pure): the cave left alone, the opening sealed when mobs are in sight, mining on away from it. */
export function unfitCueText(free: number, ores: Readonly<Record<string, number>>, lava: number, f: UnfitCue): string {
  const mobs = Object.entries(f.mobs).map(([n, c]) => `${c} ${n}${c > 1 ? "s" : ""}`).join(", ");
  const seal =
    f.sealed === null ? "" : f.sealed > 0 && !f.open ? `; ${mobs} in sight: the body sealed the opening (${f.sealed} blocks)` : f.sealed > 0 ? `; ${mobs} in sight: the body sealed part of the opening (${f.sealed} blocks; ${f.open})` : `; ${mobs} in sight, and the opening could not be sealed (${f.open ?? "no cell to fill"}): back up your way, away from them`;
  const away = f.lies ? `; it lies ${f.lies}: on away from it (mc.digDown(y, { direction: "${OPPOSITE[f.lies]}" }))` : "";
  return `a cave opened here (in sight: ${cueSeen(free, ores, lava)})${seal}. Caves only in full gear: the cave is left alone until you have ${f.missing}, and mc.exploreCave and walks into it are refused until then; mining as before goes on${away}`;
}

/** 7k: where the cave's far cells lie from `here`, by the compass (the larger way across), or null when they lie round it (pure). */
export function caveLies(cells: Iterable<Vec3Like>, here: Vec3Like): string | null {
  let sx = 0;
  let sz = 0;
  let n = 0;
  for (const c of cells) {
    sx += c.x + 0.5 - here.x;
    sz += c.z + 0.5 - here.z;
    n++;
  }
  if (n === 0) return null;
  const dx = sx / n;
  const dz = sz / n;
  if (Math.max(Math.abs(dx), Math.abs(dz)) < 2) return null;
  return Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? "east" : "west") : dz > 0 ? "south" : "north";
}

const cues = new WeakMap<Bot, Vec3Like[]>();
/**
 * The look itself at most this often and only after this many blocks moved since the last (the coordinator, at the
 * merge): in solid rock, with no cave to find, it would otherwise run after every goTo, collect, mine and digDown.
 */
export const CUE_LOOK_EVERY_MS = 20_000;
export const CUE_LOOK_MOVED = 8;
const looks = new WeakMap<Bot, { at: Vec3Like; time: number }>();

/**
 * After the model's own mining (mc.digDown, mc.mine, mc.collect, a goTo through the rock): below ground in the overworld,
 * a cheap look round (CUE_RAYS rays to CUE_REACH, in pieces, the event loop given back between; the faces the rays
 * missed not tested) for a cave's open space in sight; when one opened (CUE_FREE_CELLS free cells beyond CAVE_FROM, none
 * under the open sky up high), its line goes to the events the program's result shows, once within CUE_SPACING. Returns
 * the line, or null. Never throws: a cue is no reason for the call to fail.
 * 9d: also after a call that ended in an error or was cut (withCaveCue): the look runs to its end whatever the program's
 * signal (a few thousand rays), and the seal of 7k only while the program still has the bot (its signal not aborted:
 * a reflex that cut the call has the bot then).
 */
export async function caveCue(ctx: ActionContext): Promise<string | null> {
  try {
    const { bot } = ctx;
    if (!bot.entity || !(bot.health > 0) || normalizeDimension(bot.game?.dimension) !== "overworld" || !underground(bot)) return null;
    const here = bot.entity.position.clone();
    const t0 = Date.now();
    // 7k, 9d: unfit for the caves (mc.exploreCave would refuse) with hostiles in sight near, the opening is sealed even
    // where a cue was said before (the look's limit holds); only while the program has the bot.
    const kit = caveKitOf(bot);
    const unfit = caveKitShort(kit).length > 0;
    const canSeal = (): boolean => !ctx.signal.aborted;
    const mobsNear = (): MobSeen[] => hostilesInSight(bot).filter((h) => h.distance <= SEAL_MOBS_NEAR);
    const urgent = unfit && canSeal() && mobsNear().length > 0;
    const last = cues.get(bot) ?? [];
    const spaced = last.some((c) => Math.hypot(c.x - here.x, c.y - here.y, c.z - here.z) < CUE_SPACING);
    if (spaced && !urgent) return null;
    // Not in a cave the call is going through (its memory near): the call says its own.
    const known = memories.get(bot)?.trail;
    if (!urgent && known?.length && Math.hypot(known[known.length - 1].x - here.x, known[known.length - 1].z - here.z) < CUE_SPACING) return null;
    const lastLook = looks.get(bot);
    if (lastLook && Date.now() - lastLook.time < CUE_LOOK_EVERY_MS && Math.hypot(lastLook.at.x - here.x, lastLook.at.y - here.y, lastLook.at.z - here.z) < CUE_LOOK_MOVED) return null;
    looks.set(bot, { at: { x: here.x, y: here.y, z: here.z }, time: Date.now() });
    const map = new CaveMap({ x: here.x, y: here.y, z: here.z });
    const out: LookResult = { added: 0, open16: 0, rays: 0, ores: [], stands: [], far: new Set<number>() };
    const eye = eyePosition(bot);
    const reach = Math.min(viewDistance(bot), CUE_REACH);
    const cellAt: CellAt = (x, y, z) => cellInfo(bot, x, y, z);
    for (let i = 0; i < CUE_RAYS; i += 2000) {
      map.look(eye, cellAt, CUE_RAYS, reach, out, i, Math.min(CUE_RAYS, i + 2000), () => true, () => false);
      await turn();
      if (!bot.entity || !(bot.health > 0)) return null;
    }
    const free = out.far?.size ?? 0;
    if (free < CUE_FREE_CELLS) return null;
    if (!spaced) {
      last.push({ x: here.x, y: here.y, z: here.z });
      if (last.length > 16) last.splice(0, last.length - 16);
      cues.set(bot, last);
    }
    const ores: Record<string, number> = {};
    for (const o of map.ores.values()) if (o.kind === "iron" || o.kind === "gold" || o.kind === "diamond" || o.kind === "coal") ores[o.kind] = (ores[o.kind] ?? 0) + 1;
    let text: string;
    if (!unfit) text = caveCueText(free, ores, map.lavaTops.size);
    else {
      // 7k, 9d: unfit: the cave left alone; with hostiles in sight near, the opening sealed first (caveSeal.ts).
      const mobs = canSeal() ? mobsNear() : [];
      let sealed: number | null = null;
      let open: string | undefined;
      if (mobs.length > 0) {
        const s = await sealOpening(ctx, { mobs: () => mobsNear().map((m) => m.at), outside: (x, y, z) => map.outside(x, y, z, cellAt) });
        sealed = s.placed.length;
        open = s.why;
        trail(bot, `unfit for caves (${caveKitShort(kit).join(", ")}), ${mobs.length} hostiles in sight at a cave's opening: ${s.placed.length} ${s.block ?? "blocks"} placed${s.back ? ` from ${s.back} back along the way` : ""}${s.why ? ` (${s.why})` : ""}`);
        // Said before here and nothing new done: no second line.
        if (spaced && sealed === 0) return null;
      } else if (spaced) return null;
      const counted: Record<string, number> = {};
      for (const m of mobs) counted[m.name] = (counted[m.name] ?? 0) + 1;
      const far: Vec3Like[] = [];
      for (const k of out.far ?? []) far.push(map.decode(k));
      text = unfitCueText(free, ores, map.lavaTops.size, { mobs: counted, sealed, ...(open ? { open } : {}), lies: caveLies(far, here), missing: kitMissingWords(kit) });
    }
    trail(bot, `cue at ${fmt(here)}${ctx.signal.aborted ? " (after the call was cut)" : ""}: ${free} free cells, the look ${Date.now() - t0} ms`);
    ctx.report?.({ type: "reflex", name: "cave", detail: text });
    return text;
  } catch {
    return null;
  }
}

/** 9d: a call that ended in an error or was cut looks for a cave only when it moved the bot this far (its stair, its walk). */
export const CUE_MOVED_ON_ERROR = 2;

/**
 * A call's promise with the cue after it: when the call ended without an error, and (9d, z7d-s3: between its cues at
 * 51.4 and 110.7 min, 15 of the model's goTo and digDown calls ended below ground cut by a reflex or in an error, no cue)
 * when it ended in an error or was cut after moving the bot CUE_MOVED_ON_ERROR or more; the error is thrown on after it,
 * the cue in the events of the same result.
 */
export function withCaveCue<T>(ctx: ActionContext, run: Promise<T>): Promise<T> {
  const from = ctx.bot.entity?.position?.clone();
  return run.then(
    async (value) => {
      await caveCue(ctx);
      return value;
    },
    async (error: unknown) => {
      const p = ctx.bot.entity?.position;
      if (from && p && Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) >= CUE_MOVED_ON_ERROR) await caveCue(ctx);
      throw error;
    }
  );
}

/** For tests: forget the cues given, the cue's last look (its rate limit) and the cave's memory, so that a test starts clean. */
export function forgetCaveCues(bot: Bot): void {
  cues.delete(bot);
  looks.delete(bot);
  memories.delete(bot);
}

/** Below ground: a full block over the head within 8 (a stair's step, a cave's roof), or the feet low (a ravine's floor). */
function underground(bot: Bot): boolean {
  const feet = bot.entity.position.floored();
  if (feet.y < OUTSIDE_FROM_Y) return true;
  for (let dy = 2; dy <= 9; dy++) {
    const c = cellInfo(bot, feet.x, feet.y + dy, feet.z);
    if (c?.full === true && !TREE.test(c.name)) return true;
  }
  return false;
}

/**
 * Explores the cave the bot is in (or the first one a stair down meets) for what is wanted. See the file's head.
 */
export async function exploreCave(ctx: ActionContext, options: ExploreCaveOptions = {}): Promise<ExploreCaveResult> {
  // 8j: room for the ore while it runs (the model says what can go, makeRoom.ts): the purpose named in any request for
  // room inside it, what went out said in the result.
  const want = parseWant(options.want);
  const ORE_DROP: Record<string, string> = { iron: "raw_iron", gold: "raw_gold", coal: "coal", diamond: "diamond" };
  const wanted = Object.entries(want).flatMap(([k, v]) => (k !== "lava" && v ? [ORE_DROP[k] ?? k] : []));
  const asking = `mc.exploreCave (${Object.entries(want).map(([k, v]) => (k === "lava" ? (v ? "a lava lake" : "") : `${v} ${k}`)).filter(Boolean).join(", ")})`;
  const t0 = Date.now();
  const r = await withRoomPurpose(ctx.bot, { asking, wanted }, () => exploreCaveHere(ctx, options));
  const made = roomThrownSince(ctx.bot, t0);
  return made ? { ...r, madeRoom: made } : r;
}

async function exploreCaveHere(ctx: ActionContext, options: ExploreCaveOptions): Promise<ExploreCaveResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const asked = parseWant(options.want);
  const maxSeconds = caveSeconds(options.maxSeconds);
  const torchesOn = options.torches !== false;
  const started = Date.now();
  const deadline = started + maxSeconds * 1000;
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "overworld") throw new ActionError("invalid_argument", `mc.exploreCave is for the overworld's caves; the bot is in ${dimension}`);
  // 11z: a want of lava already met by a lake the eyes kept (lavaLakes.ts lakeKnown: fit for the cast, within its trip,
  // not left): no cave explored for another (z11f-s5 went into a cave for iron and a lake 37 blocks from the lake it
  // kept). Lava the only want: back at once with the lake (a met want, before the gear's gate); ore wanted too: the call
  // goes on for the ore alone, the lake said with the result.
  const lakeMet = asked.lava === true ? lakeKnown(bot) : null;
  const want: CaveWant = lakeMet ? { ...asked, lava: false } : asked;
  if (lakeMet && !want.iron && !want.gold && !want.coal && !want.diamond) {
    const words = lakeKnownWords(bot, lakeMet.lake);
    trail(bot, words.found);
    return {
      stoppedBecause: words.found,
      next: words.next,
      short: [],
      got: {},
      lakeKnown: words.known,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      walked: 0,
      stands: 0,
      newCells: 0,
      known: memories.get(bot)?.seen.size ?? 0,
      frontier: 0,
      health: { start: Math.round(bot.health * 10) / 10, lowest: Math.round(bot.health * 10) / 10, end: Math.round(bot.health * 10) / 10 },
      hostilesSeen: 0,
      hurt: 0,
      wayBack: { blocks: 0, to: null },
      position: posOf(bot)
    };
  }
  if (lakeMet) trail(bot, `lava for the cast: ${lakeKnownWords(bot, lakeMet.lake).lake}: counted as found, on for ${stillShort(want, countInventory(bot.inventory.slots), false).join(", ") || "the rest"}`);
  // 9d (the owner, 2026-11-24: only in full gear, else refused hard; 7k, 7p before it): full gear, a sword or an axe and
  // food carried, else missing_kit with what is missing and what to make first.
  const kit = caveKitOf(bot);
  const short = caveKitShort(kit);
  if (short.length > 0) {
    trail(bot, `refused: no ${short.join(", no ")} (${kit.gear.points} of ${FULL_GEAR_POINTS} gear points)`);
    throw new ActionError("missing_kit", caveKitRefusal(kit, countInventory(bot.inventory.slots)), { missing: short, gearPoints: kit.gear.points, fullGear: kit.gear.full, make: kit.gear.make.map((p) => p.item), weapon: kit.weapon, food: kit.food });
  }
  const pickaxe = bestPickaxe(bot);
  if (!pickaxe) throw new ActionError("missing_item", "no pickaxe carried: a cave is no place without one (the way back up, the ore); make a stone pickaxe first", { item: "stone_pickaxe" });

  const before = countInventory(bot.inventory.slots);
  const here0 = bot.entity.position.clone();
  let map = memories.get(bot);
  const last = map?.trail[map.trail.length - 1];
  if (options.fresh || !map || map.dimension !== dimension || !last || Math.hypot(last.x - here0.x, last.z - here0.z) > NEW_CAVE_BEYOND) {
    map = new CaveMap({ x: here0.x, y: here0.y, z: here0.z }, dimension);
    memories.set(bot, map);
  }
  const m = map;
  // 7p: a cave's walk takes no step beside lava (caveLava.ts); counted, so that a walk with no way says why.
  const lavaRule = caveLavaRule(bot);
  const harvest = new Map<string, boolean>();
  const health = { start: bot.health, lowest: bot.health, end: bot.health };
  let hurt = 0;
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health < lastHealth - 0.01) hurt += 1;
    lastHealth = bot.health;
    health.lowest = Math.min(health.lowest, bot.health);
  };
  bot.on("health", onHealth);
  let walked = 0;
  let stands = 0;
  let newCells = 0;
  let leaves = 0;
  /** The danger of the newest leave, said when the call stops in danger. */
  let lastDanger = "mobs";
  let torches = 0;
  let tunnelled = 0;
  let hostilesSeen = 0;
  let descended: ExploreCaveResult["descended"];
  /** The lake fit for the cast, once seen (a holder: the closures set it). */
  const found: { lake: { at: Vec3Like; still: number; site: "edge" | "room" } | null } = { lake: null };
  let lastSample = bot.entity.position.clone();
  // The way walked, sampled every second; the trail's points every 3 blocks.
  const sampler = setInterval(() => {
    try {
      const p = bot.entity.position;
      const step = Math.hypot(p.x - lastSample.x, p.z - lastSample.z);
      if (step < 12) walked += step;
      lastSample = p.clone();
      const t = m.trail[m.trail.length - 1];
      if (!t || Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z) >= 3) m.trail.push({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
      if (m.trail.length > 4000) m.trail.splice(1, m.trail.length - 4000);
    } catch {
      // the bot gone: the call ends by itself
    }
  }, 1000);
  if (m.trail.length === 0) m.trail.push({ x: Math.floor(here0.x), y: Math.floor(here0.y), z: Math.floor(here0.z) });

  const cellAt: CellAt = (x, y, z) => cellInfo(bot, x, y, z);
  /** The face test (seeFaces): sight.ts's own line of sight, as blockInSight's. */
  const faceInView: FaceInView = (eye, u, point) => lineOfSight(bot, eye, point, u);
  const isStill = (x: number, y: number, z: number): boolean => {
    const b = bot.blockAt(new Vec3(x, y, z)) as unknown as { getProperties?: () => Record<string, unknown> } | null;
    return Number(b?.getProperties?.()?.level ?? 0) === 0;
  };
  const inv = (): Record<string, number> => countInventory(bot.inventory.slots);
  /** A look round from the eyes, in pieces with the event loop given back between. */
  const lookRound = async (rays: number, countFar = false): Promise<LookResult> => {
    const out: LookResult = { added: 0, open16: 0, rays: 0, ores: [], stands: [], ...(countFar ? { far: new Set<number>() } : {}) };
    const eye = eyePosition(bot);
    const reach = Math.min(viewDistance(bot), LOOK_REACH);
    for (let i = 0; i < rays; i += 2500) {
      m.look(eye, cellAt, rays, reach, out, i, Math.min(rays, i + 2500), isStill, faceInView);
      await turn();
    }
    newCells += out.added;
    return out;
  };
  const shortNow = (): string[] => stillShort(want, inv(), found.lake !== null);

  /** Lakes seen, checked for the cast once each (by their size when seen). */
  const lakesChecked = new Map<string, number>();
  const checkLakes = async (): Promise<void> => {
    if (found.lake || m.lavaTops.size === 0) return;
    for (const lake of lakesOf(m.lavaTops.values(), bot.entity.position).slice(0, 4)) {
      const k = `${lake.cells[0].x},${lake.y},${lake.cells[0].z}`;
      if ((lakesChecked.get(k) ?? 0) >= lake.still) continue;
      lakesChecked.set(k, lake.still);
      // 9c: not a lake the cast passed by or failed at (z7d-s3, 59.3 to 61.7 min: four calls stopped at once at the
      // small lake a cast had failed at just before).
      const left = castLeftAt(bot, lake.cells);
      if (left) {
        trail(bot, `a lava lake of ${lake.still} still lava at y ${lake.y}, the nearest at ${fmt(lake.nearest)}, left: ${left}`);
        continue;
      }
      await turn();
      const site = lakeFit(lake, (p) => bot.blockAt(p) as unknown as SiteBlock | null);
      if (site) {
        found.lake = { at: lake.nearest, still: lake.still, site };
        trail(bot, `a lava lake fit for the cast: ${lake.still} still lava at y ${lake.y}, the nearest at ${fmt(lake.nearest)} (${site})`);
        return;
      }
    }
  };

  /** Ores in sight to take now, nearest first: wanted or valuable, a tool for them, in reach of a seen stand, not refused. */
  const oresToTake = (): OreSeen[] => {
    const here = bot.entity.position;
    const carried = inv();
    const out: Array<{ o: OreSeen; d: number }> = [];
    for (const o of m.ores.values()) {
      if (o.state !== "seen") continue;
      const range = takeRange(o.kind, want, carried);
      if (range <= 0) continue;
      const d = Math.hypot(o.at.x + 0.5 - here.x, o.at.y + 0.5 - here.y, o.at.z + 0.5 - here.z);
      if (d > range) continue;
      const now = bot.blockAt(new Vec3(o.at.x, o.at.y, o.at.z))?.name;
      if (now !== o.name) {
        o.state = "taken";
        continue;
      }
      if (!canHarvest(bot, o.name, harvest)) continue;
      if (!reachableOre(o.at)) continue;
      out.push({ o, d });
    }
    return out.sort((a, b) => a.d - b.d).map((x) => x.o);
  };
  /** A seen stand from whose eyes the ore is within a player's reach (4.5), or the bot's own place. */
  const reachableOre = (at: Vec3Like): boolean => {
    const near = (ex: number, ey: number, ez: number): boolean => {
      const n = (v: number, lo: number): number => Math.max(lo, Math.min(lo + 1, v));
      return Math.hypot(ex - n(ex, at.x), ey - n(ey, at.y), ez - n(ez, at.z)) <= 4.5;
    };
    const eye = eyePosition(bot);
    if (near(eye.x, eye.y, eye.z)) return true;
    for (let dx = -5; dx <= 5; dx++) {
      for (let dz = -5; dz <= 5; dz++) {
        for (let dy = -6; dy <= 2; dy++) {
          const s = m.stands.get(m.key(at.x + dx, at.y + dy, at.z + dz));
          if (s && near(s.x + 0.5, s.y + 1.62, s.z + 0.5)) return true;
        }
      }
    }
    return false;
  };
  const takeOre = async (o: OreSeen): Promise<void> => {
    const why = veinRefusal(bot as never, new Vec3(o.at.x, o.at.y, o.at.z));
    if (why) {
      o.state = "left";
      o.why = why;
      return;
    }
    const had = inv();
    try {
      const r = await caveWalk(ctx, (c) => mine(c, o.at, { vein: true }));
      o.state = "taken";
      const v = r.vein;
      // The vein's other blocks dug: taken too.
      for (const ore of m.ores.values()) if (ore.state === "seen" && bot.blockAt(new Vec3(ore.at.x, ore.at.y, ore.at.z))?.name !== ore.name) ore.state = "taken";
      const got = Object.entries(countInventory(bot.inventory.slots)).filter(([k, n]) => n > (had[k] ?? 0)).map(([k, n]) => `${n - (had[k] ?? 0)} ${k}`);
      trail(bot, `mined ${o.name} at ${fmt(o.at)}${v ? ` and ${v.mined} more of its vein (${v.stoppedBecause})` : ""}: ${got.join(", ") || "nothing picked up"}`);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      o.state = "left";
      o.why = `${error.code}: ${error.message.slice(0, 100)}`;
      trail(bot, `left ${o.name} at ${fmt(o.at)}: ${o.why}`);
    }
  };

  /** Whether a stand is no place to go: open to the sky up high, burning or lava beside, the head in water, a spawner or cobwebs near. */
  const badStand = (s: Stand): string | null => {
    if (m.outside(s.x, s.y, s.z, cellAt)) return "outside";
    // 15k: none in an ancient city's zone, from inside one only further out (bastion.ts outOfCities).
    if (outOfCities(bot, [s], 0.5).length === 0) return "an ancient city's zone";
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const dy of [-1, 0, 1]) {
          const n = cellInfo(bot, s.x + dx, s.y + dy, s.z + dz)?.name;
          if (n === "lava" || n === "fire" || n === "magma_block") return "lava beside";
        }
      }
    }
    if (m.hazards.some((h) => (h.what === "spawner" && Math.hypot(h.at.x - s.x, h.at.y - s.y, h.at.z - s.z) <= 16) || (h.what === "cobweb" && Math.hypot(h.at.x - s.x, h.at.y - s.y, h.at.z - s.z) <= 4))) return "a spawner or cobwebs near";
    return null;
  };

  /** Danger now: leave (back along the way; 8s: the part not left alone after it, the mobs move); true when it left, "stop" when it must stop. */
  const watchDanger = async (): Promise<"stop" | boolean> => {
    const mobs = hostilesInSight(bot);
    hostilesSeen = Math.max(hostilesSeen, mobs.length);
    const danger = dangerToLeave(mobs);
    if (!danger) return false;
    leaves++;
    const centre = mobs.slice(0, GROUP_COUNT).reduce((a, mob) => ({ x: a.x + mob.at.x / Math.min(mobs.length, GROUP_COUNT), y: a.y + mob.at.y / Math.min(mobs.length, GROUP_COUNT), z: a.z + mob.at.z / Math.min(mobs.length, GROUP_COUNT) }), { x: 0, y: 0, z: 0 });
    lastDanger = danger;
    trail(bot, `danger: ${danger}; back along the way (leave ${leaves})`);
    await retreat(centre);
    return leaves >= LEAVES_MAX ? "stop" : true;
  };
  /** Back along the trail, out of the danger at `from`; a walk of the way it came. */
  const retreat = async (from: Vec3Like): Promise<void> => {
    for (let i = 0; i < 3; i++) {
      const p = retreatPoint(m.trail, bot.entity.position, from);
      if (!p || Math.hypot(p.x - bot.entity.position.x, p.z - bot.entity.position.z) < 2) return;
      try {
        await caveWalk(ctx, (c) => goTo(c, p, { range: 1, timeoutMs: 20000, bridges: false, boat: false, underWater: "tunnel" }));
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        return;
      }
      if (Math.hypot(bot.entity.position.x - from.x, bot.entity.position.y - from.y, bot.entity.position.z - from.z) >= RETREAT_CLEAR) return;
    }
  };

  /** A torch where the bot stands in the dark (none of the call's within TORCH_SPACING): against a seen face beside the feet. */
  const torchHere = async (): Promise<void> => {
    if (!torchesOn) return;
    const feet = bot.entity.position.floored();
    const light = (bot.world as unknown as { getBlockLight?: (p: Vec3) => number }).getBlockLight?.(feet) ?? 0;
    if (light > 0) return;
    if (m.torches.some((t) => Math.hypot(t.x - feet.x, t.y - feet.y, t.z - feet.z) < TORCH_SPACING)) return;
    if (inventoryCount(bot, "torch") === 0) {
      const coal = inventoryCount(bot, "coal") + inventoryCount(bot, "charcoal");
      if (coal === 0) return;
      try {
        if (inventoryCount(bot, "stick") === 0) {
          const planks = bot.inventory.items().find((i) => i.name.endsWith("_planks") && i.count >= 2);
          if (!planks) return;
          await craft(ctx, "stick", 4);
        }
        await craft(ctx, "torch", 4);
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        return;
      }
    }
    // A cell beside the feet (or the feet's own, the torch has no box) with a solid floor under it.
    const cells = [feet.offset(1, 0, 0), feet.offset(-1, 0, 0), feet.offset(0, 0, 1), feet.offset(0, 0, -1)];
    for (const c of cells) {
      const here = bot.blockAt(c);
      const under = bot.blockAt(c.offset(0, -1, 0));
      if (!here || !AIRS.has(here.name) || !isSolid(under as SiteBlock | null) || BAD_FLOOR.test(under?.name ?? "")) continue;
      try {
        await place(ctx, "torch", c);
        m.torches.push({ x: c.x, y: c.y, z: c.z });
        torches++;
        return;
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      }
    }
  };

  /** Health: wait a while to heal when nothing is about; "stop" when low. */
  const watchHealth = async (): Promise<"stop" | null> => {
    if (bot.health >= HEAL_HEALTH) return null;
    const mobs = hostilesInSight(bot);
    if (bot.health <= LOW_HEALTH) {
      if (mobs.length > 0) await retreat(mobs[0].at);
      return "stop";
    }
    if (mobs.length > 0 || !hasFood(bot)) return null;
    const until = Math.min(deadline - 5000, Date.now() + HEAL_MS);
    // 10k: the heal is a wait of its own (standstill.ts).
    await waitingOnPurpose(bot, "healing", async () => {
      while (bot.health < HEAL_HEALTH && Date.now() < until && hostilesInSight(bot).length === 0) await sleep(ctx, 500);
    });
    return null;
  };

  /** A walk to a stand, the eyes looking round on the way: it stops for a wanted ore in sight near, danger, a fit lake (lava wanted). */
  const walkTo = async (s: Stand): Promise<{ ok: boolean; why: string; lava?: number }> => {
    const stop = new AbortController();
    const follow = (): void => stop.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", follow, { once: true });
    let saw = "";
    let watching = false;
    const watch = setInterval(() => {
      if (saw || watching || stop.signal.aborted) return;
      watching = true;
      void (async () => {
        try {
          const look = await lookRound(WATCH_RAYS);
          if (look.ores.length > 0) {
            const near = oresToTake().find((o) => Math.hypot(o.at.x - bot.entity.position.x, o.at.y - bot.entity.position.y, o.at.z - bot.entity.position.z) <= ORE_STOP);
            if (near) saw = `${near.name} in sight at ${fmt(near.at)}`;
          }
          if (!saw && dangerToLeave(hostilesInSight(bot))) saw = "danger";
          if (!saw && want.lava && m.lavaTops.size > 0) {
            await checkLakes();
            if (found.lake) saw = "a lava lake";
          }
          if (saw) stop.abort(saw);
        } catch {
          // a look that fails is no reason to stop the walk
        } finally {
          watching = false;
        }
      })();
    }, WATCH_MS);
    const distance = Math.hypot(bot.entity.position.x - s.x, bot.entity.position.z - s.z);
    const timeoutMs = Math.max(6000, Math.min(deadline - Date.now() - 1000, 8000 + distance * 900, 35000));
    const from = bot.entity.position.clone();
    lavaRule.takeCount();
    try {
      // Dry: a cave's floor under the sea bed is no dive (goTo's own rule for a column that opens into water above: cv1's first after-run, under an icy sea).
      await caveWalk({ ...ctx, signal: stop.signal }, (c) => goTo(c, { x: s.x, y: s.y, z: s.z }, { range: 1, timeoutMs, bridges: false, boat: false, underWater: "tunnel" }));
      return { ok: true, why: "there" };
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      if (saw) return { ok: false, why: saw };
      if (!(error instanceof ActionError)) throw error;
      const moved = from.distanceTo(bot.entity.position);
      // 7p: the cells the lava rule kept out of the way, said (a way that passes lava is none in a cave).
      const kept = lavaRule.takeCount();
      return { ok: false, why: `${error.code}: ${error.message.slice(0, 100)} (moved ${Math.round(moved)})${kept > 0 ? `; ${lavaWayWords(kept)}` : ""}`, ...(kept > 0 ? { lava: kept } : {}) };
    } finally {
      clearInterval(watch);
      ctx.signal.removeEventListener("abort", follow);
    }
  };

  /**
   * The cave's own walk: no head in water, no cobweb, a dig dearer and a placed block dearer still (the cave's floor
   * first); 7p: no step beside lava (caveLava.ts: z1v-s8 walked from a ledge into the pool one down beside it).
   */
  async function caveWalk<T>(c: ActionContext, run: (c: ActionContext) => Promise<T>): Promise<T> {
    const movements = bot.pathfinder.movements as unknown as { exclusionAreasStep: Array<(block: { position?: Vec3 }) => number>; digCost: number; placeCost: number };
    const steps = movements.exclusionAreasStep;
    steps.push(lavaRule);
    const wet = (block: { position?: Vec3 }): number => {
      const p = block.position;
      if (!p) return 0;
      const head = cellInfo(bot, p.x, p.y + 1, p.z)?.name;
      const feet = cellInfo(bot, p.x, p.y, p.z)?.name;
      if (head && WATERS.has(head)) return FORBIDDEN;
      if (feet === "cobweb" || head === "cobweb") return FORBIDDEN;
      return feet && WATERS.has(feet) ? 3 : 0;
    };
    steps.push(wet);
    const digCost = movements.digCost;
    const placeCost = movements.placeCost;
    movements.digCost = Math.max(digCost, CAVE_DIG_COST);
    movements.placeCost = Math.max(placeCost, CAVE_PLACE_COST);
    try {
      return await run(c);
    } finally {
      const k = steps.indexOf(wet);
      if (k >= 0) steps.splice(k, 1);
      const l = steps.indexOf(lavaRule);
      if (l >= 0) steps.splice(l, 1);
      movements.digCost = digCost;
      movements.placeCost = placeCost;
    }
  }

  const worn = (): string => `no pickaxe to spare: ${pickaxeUses(bot)} uses left on the pickaxes carried: make another (3 cobblestone and 2 sticks at a crafting table) before going on, and keep one for the way back up`;
  const result = (stoppedBecause: string): ExploreCaveResult => {
    const short = shortNow();
    const here = bot.entity.position;
    const got: Record<string, number> = {};
    for (const [k, n] of Object.entries(inv())) if (n > (before[k] ?? 0)) got[k] = n - (before[k] ?? 0);
    const left = [...m.ores.values()]
      .filter((o) => o.state === "left" || (o.state === "seen" && (o.kind === "gold" || o.kind === "diamond" || o.kind === "iron")))
      .map((o) => ({ o, d: Math.hypot(o.at.x - here.x, o.at.y - here.y, o.at.z - here.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 6)
      .map(({ o }) => ({ name: o.name, at: o.at, why: o.why ?? (canHarvest(bot, o.name, harvest) ? "out of reach from the floors seen" : "needs a better pickaxe") }));
    const lake = found.lake;
    const noIron = !bot.inventory.items().some((i) => /^(iron|diamond|netherite)_pickaxe$/.test(i.name));
    const entry = m.trail[0] ?? null;
    const wayBack = wayBackBlocks(m.trail, here);
    health.end = bot.health;
    const next = nextWords({ stoppedBecause, short, lava: lake, lavaWanted: !!want.lava, wayBack, entry, noIronPickaxe: noIron, goldOrDiamondSeen: [...m.ores.values()].some((o) => o.state === "seen" && (o.kind === "gold" || o.kind === "diamond")) });
    const known = lakeMet ? lakeKnownWords(bot, lakeMet.lake) : null;
    return {
      stoppedBecause,
      next: known ? `${next}; lava for the cast: ${known.lake}: ${known.next}` : next,
      short,
      got,
      ...(known ? { lakeKnown: known.known } : {}),
      ...(lake ? { lava: { ...lake, distance: Math.round(Math.hypot(lake.at.x - here.x, lake.at.y - here.y, lake.at.z - here.z)) } } : {}),
      ...(left.length > 0 ? { left } : {}),
      seconds: Math.round((Date.now() - started) / 100) / 10,
      walked: Math.round(walked),
      stands,
      newCells,
      known: m.seen.size,
      frontier: frontierLeft,
      ...(descended ? { descended } : {}),
      ...(tunnelled ? { tunnelled } : {}),
      ...(leaves ? { leaves } : {}),
      ...(torches ? { torches } : {}),
      health: { start: Math.round(health.start * 10) / 10, lowest: Math.round(health.lowest * 10) / 10, end: Math.round(health.end * 10) / 10 },
      hostilesSeen,
      hurt,
      wayBack: { blocks: wayBack, to: entry },
      position: posOf(bot)
    };
  };
  let frontierLeft = 0;

  try {
    // Not into a cave hurt (a call made again after a reflex's fight): healed first when nothing is about, else not at all.
    /** Health and danger before each piece of the way down and each hop: a reason to stop, or null. */
    const stopNow = async (): Promise<string | null> => {
      if (pickaxeUses(bot) <= PICKAXE_RESERVE) return worn();
      if ((await watchHealth()) === "stop") return `low health (${Math.round(bot.health)}): it stopped exploring`;
      const danger = await watchDanger();
      if (danger === "stop") return `danger: it had to leave ${leaves} times (${lastDanger})`;
      return null;
    };
    const first = await stopNow();
    if (first) return result(first);
    // 1. Into a cave: from the surface or a tunnel, a stair down in pieces, a look after each.
    let look = await lookRound(LOOK_RAYS, true);
    const inCave = (l: LookResult): boolean => underground(bot) && (l.far?.size ?? 0) >= CAVE_FREE_CELLS;
    // 0. A cave's mouth in sight from where it stands (a ravine, a hole, a slope going down): the floor seen down
    // there, nearest first, walked to (the cave's own walk); a player goes in by the mouth rather than dig a stair.
    /** 7p: a mouth whose way down the lava rule kept the walk from (the first), said when no other way in was found. */
    let mouthByLava: Stand | null = null;
    if (!inCave(look)) {
      const feetY = Math.floor(bot.entity.position.y);
      const mouths = mouthStands(m, bot.entity.position, (x, y, z) => m.outside(x, y, z, cellAt)).filter((s) => !badStand(s)).slice(0, 3);
      for (const s of mouths) {
        throwIfAborted(ctx);
        const stop = await stopNow();
        if (stop) return result(stop);
        trail(bot, `a cave's mouth in sight: down to ${fmt(s)} (${feetY - s.y} below the feet)`);
        const walk = await walkTo(s);
        if (!walk.ok) {
          m.failed.push({ x: s.x, y: s.y, z: s.z });
          if (walk.lava && !mouthByLava) mouthByLava = s;
          trail(bot, `no way down to ${fmt(s)}: ${walk.why}`);
          continue;
        }
        look = await lookRound(LOOK_RAYS, true);
        if (inCave(look)) break;
      }
    }
    // 7p: the only way in passes lava: said so (the model can mine on elsewhere), not "no cave in sight".
    if (!inCave(look) && !options.dig && mouthByLava) return result(`no way into the cave: the way down to its mouth at ${fmt(mouthByLava)} passes beside lava, and a cave's walk takes no step beside lava (a touch burns 15 s)`);
    // No cave in sight: said at once (mining as before is the way from here), unless asked to dig to look for one.
    if (!inCave(look) && !options.dig) return result(`no cave in sight: no cave's open space or mouth is in sight from here (y ${Math.floor(bot.entity.position.y)})`);
    if (!inCave(look)) {
      const band = bandOf(want, shortNow());
      const fromY = Math.floor(bot.entity.position.y);
      // First to the depth of what is wanted; no cave met there, DEEPER on (the big caves of 1.18 lie low), not below its floor.
      const firstY = band.descend;
      const deepY = Math.max(band.low, band.descend - DEEPER, -54);
      const targetNow = (): number => (Math.floor(bot.entity.position.y) > firstY ? firstY : deepY);
      let stalls = 0;
      let leadWays: Array<"north" | "south" | "east" | "west"> = [];
      while (!inCave(look) && Math.floor(bot.entity.position.y) > targetNow() && Date.now() < deadline - 10_000) {
        throwIfAborted(ctx);
        const stop = await stopNow();
        if (stop) return result(stop);
        const y0 = bot.entity.position.y;
        const target = targetNow();
        // Toward a cave heard below or at the level (its groans, its bats, its dripping), as a player digs toward them.
        const lead = caveSoundLead(heardSounds(bot, 10_000).filter((h) => want.lava || h.what !== "lava"));
        if (lead && lead.height !== "above") {
          const ways = stairWays(lead.direction);
          if (ways.length > 0 && ways.join() !== leadWays.join()) trail(bot, `the stair toward ${lead.what} heard ${lead.direction} ~${lead.distance}${lead.height ? ` ${lead.height}` : ""}`);
          leadWays = ways;
        }
        let why = "";
        try {
          const r = await digDown(ctx, Math.max(target, Math.floor(y0) - DESCENT_PIECE), { maxSteps: DESCENT_PIECE + 2, ...(leadWays.length > 0 ? { direction: leadWays[stalls % leadWays.length] } : {}) });
          why = r.stoppedBecause ?? "";
        } catch (error) {
          if (!(error instanceof ActionError) || error.code === "aborted") throw error;
          why = `${error.code}: ${error.message.slice(0, 120)}`;
        }
        look = await lookRound(LOOK_RAYS, true);
        for (const o of oresToTake().slice(0, 2)) await takeOre(o);
        if (bot.entity.position.y > y0 - 1) {
          stalls++;
          trail(bot, `the stair down stopped at y ${Math.floor(bot.entity.position.y)}: ${why || "no step"}`);
          if (stalls >= 2) break;
        } else stalls = 0;
      }
      descended = { from: fromY, to: Math.floor(bot.entity.position.y), cave: inCave(look) };
      trail(bot, `down from y ${fromY} to ${descended.to}: ${descended.cave ? `a cave opened (${look.far?.size ?? 0} free cells seen beyond ${CAVE_FROM})` : "no cave met"}`);
      // No cave met: tunnels along the level, a look after each hop (the way before 6q).
      const stop = await tunnelOn();
      if (stop) return result(stop);
      if (!inCave(look) && shortNow().length > 0) return result(`no cave: none met down to y ${Math.floor(bot.entity.position.y)} nor along ${tunnelled} tunnel hops`);
    }
    // The cave seen through (below): on along the level toward what is heard, a hop at a time, until another opens.
    const exploredFrom = new Set<number>();
    /** Tunnel hops along the level until a cave is in sight (TUNNEL_HOPS in a call): a reason to stop, or null. */
    async function tunnelOn(leave = false): Promise<string | null> {
      const dirs: Array<[number, number]> = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      let dir = Math.floor(Math.random() * 4);
      const startFree = m.seen.size;
      while ((leave || !inCave(look)) && tunnelled < TUNNEL_HOPS && Date.now() < deadline - 10_000 && shortNow().length > 0) {
        throwIfAborted(ctx);
        const stop = await stopNow();
        if (stop) return stop;
        let [dx, dz] = dirs[dir % 4];
        let dy = 0;
        // Toward a cave heard, else on the way it went (turning when it got nowhere). Not toward lava unless lava is
        // wanted (the hop's goal lies in it: series 1's hops toward "lava west ~15 below" went nowhere, call after
        // call), and not a way a hop got nowhere from near here before.
        const lead = caveSoundLead(heardSounds(bot, 10_000).filter((h) => (want.lava || h.what !== "lava") && !m.wentNowhere(bot.entity.position, h.direction)));
        const v = lead ? compassVector(lead.direction) : null;
        if (lead && v) {
          [dx, dz] = [v.x, v.z];
          dy = lead.height === "below" ? -4 : lead.height === "above" ? 3 : 0;
          trail(bot, `the tunnel toward ${lead.what} heard ${lead.direction} ~${lead.distance}${lead.height ? ` ${lead.height}` : ""}`);
        }
        const p = bot.entity.position;
        const from = p.clone();
        try {
          // The cave's own walk (no step with the head in water): cv1's first after-run at an icy coast tunnelled into the sea with plain goTo and was surfaced by the air reflex nine times.
          await caveWalk(ctx, (c) => goTo(c, { x: Math.floor(p.x + dx * TUNNEL_HOP), y: Math.floor(p.y) + dy, z: Math.floor(p.z + dz * TUNNEL_HOP) }, { range: 2, timeoutMs: 45000, bridges: false, boat: false, underWater: "tunnel" }));
        } catch (error) {
          if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        }
        if (from.distanceTo(bot.entity.position) < 4) {
          if (lead && v) m.nowhere.push({ at: { x: Math.floor(from.x), y: Math.floor(from.y), z: Math.floor(from.z) }, direction: lead.direction });
          else dir++;
        }
        tunnelled++;
        look = await lookRound(LOOK_RAYS, true);
        for (const o of oresToTake().slice(0, 4)) await takeOre(o);
        trail(bot, `tunnel hop ${tunnelled} to ${fmt(bot.entity.position)}: ${look.far?.size ?? 0} free cells seen beyond ${CAVE_FROM}`);
        // Out of the cave seen through: new open space in sight (not the old cave's) ends the hops.
        if (leave && look.added >= CAVE_FREE_CELLS && m.seen.size - startFree >= CAVE_FREE_CELLS && inCave(look)) break;
      }
      return null;
    }

    // 2. Through the cave, stand to stand.
    let groupFails = new Map<number, number>();
    let stairs = 0;
    /** The group the last walk went to look at, when the walk got there. */
    let lookedFor: FrontierGroup | null = null;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      await sleep(ctx, 30);
      throwIfAborted(ctx);
      if (round > 0) look = await lookRound(LOOK_RAYS);
      // Seen from its stand and still unseen: a crevice the eyes do not get into; given up.
      if (lookedFor && lookedFor.keys.every((k) => !m.seen.has(k))) for (const k of lookedFor.keys) m.dead.add(k);
      lookedFor = null;
      await checkLakes();
      const short = shortNow();
      if (short.length === 0) {
        if (found.lake && want.lava) await toLake();
        return result(found.lake && want.lava ? "found: a lava lake fit for the cast" : "found: all of it is carried");
      }
      if (found.lake && want.lava && !short.some((s) => !s.startsWith("a lava"))) {
        await toLake();
        return result("found: a lava lake fit for the cast");
      }
      if (Date.now() >= deadline - 3000) return result("time");
      // throw2 (makeRoom.ts throwBack): what came back of the body's throws (the cave's walks over them) out again at once.
      if (backPending(bot)) await throwBack(ctx);
      // 8j: the reserve of free slots kept for the ore (the model says what can go); full with none made, it stops.
      if (freeSlots(bot) <= ROOM_RESERVE) await makeRoom(ctx);
      if (freeSlots(bot) <= 1) return result("the inventory is full");
      if (pickaxeUses(bot) <= PICKAXE_RESERVE) return result(worn());
      if ((await watchHealth()) === "stop") return result(`low health (${Math.round(bot.health)}): it stopped exploring`);
      if (!hasFood(bot) && bot.food <= 10) return result("no food: the hunger bar is low and no food is carried: get food before going on");
      const danger = await watchDanger();
      if (danger === "stop") return result(`danger: it had to leave ${leaves} times (${lastDanger})`);
      if (danger) continue;
      // What is wanted and in sight first.
      const ores = oresToTake();
      if (ores.length > 0) {
        await takeOre(ores[0]);
        continue;
      }
      await torchHere();
      // The next stand by the frontier.
      const here = bot.entity.position.clone();
      const groups = await frontierGroups(m, here, turn, (x, y, z) => m.outside(x, y, z, cellAt));
      frontierLeft = groups.length;
      const heardLava = want.lava && !found.lake ? heardSounds(bot, 10_000).find((h) => h.what === "lava" && h.direction !== "here") : undefined;
      const lead = heardLava ? compassVector(heardLava.direction) : null;
      const band = bandOf(want, short);
      const picks = pickStand(groups, m.stands.values(), m, {
        here,
        band,
        ...(lead ? { lead: { ...lead, weight: 20 } } : {}),
        hostiles: hostilesInSight(bot).map((h) => h.at),
        bad: badStand
      });
      if (picks.length === 0) {
        trail(bot, `no way on in sight from ${fmt(here)}: ${groups.length} frontier groups, none with a stand to look from`);
        // The cave seen through: a stair down to the next one when what is wanted lies deeper (twice at most), else stop.
        if (options.dig && Math.floor(here.y) > band.low + 8 && Date.now() < deadline - 30_000 && stairs < STAIRS_MAX) {
          stairs++;
          const y0 = here.y;
          try {
            await digDown(ctx, Math.max(band.low + 4, Math.floor(y0) - STAIR_DOWN), { maxSteps: STAIR_DOWN + 4 });
          } catch (error) {
            if (!(error instanceof ActionError) || error.code === "aborted") throw error;
          }
          const below = await lookRound(LOOK_RAYS, true);
          const opened = inCave(below);
          trail(bot, `a stair down from y ${Math.floor(y0)} to ${Math.floor(bot.entity.position.y)}: ${opened ? "another cave" : "no cave"}`);
          descended = { from: descended?.from ?? Math.floor(y0), to: Math.floor(bot.entity.position.y), cave: opened };
          if (opened) continue;
        }
        // Then along the level toward a cave heard (or on the way it faces), a hop at a time, once from each place.
        const hereKey = m.key(Math.floor(here.x / 8), Math.floor(here.y / 8), Math.floor(here.z / 8));
        if (options.dig && tunnelled < TUNNEL_HOPS && Date.now() < deadline - 30_000 && !exploredFrom.has(hereKey)) {
          exploredFrom.add(hereKey);
          const before = m.seen.size;
          const stop = await tunnelOn(true);
          if (stop) return result(stop);
          if (m.seen.size - before >= CAVE_FREE_CELLS) continue;
        }
        const wet = waterEdges(m, here);
        return result(`explored: nothing seen leads on${wet > 0 ? " but under water" : ""} (${groups.length} frontier groups left, none with a dry stand near)`);
      }
      const pick = picks[0];
      trail(bot, `to ${fmt(pick.stand)} (${pick.why}; score ${Math.round(pick.score)})`);
      const walk = await walkTo(pick.stand);
      const there = Math.hypot(bot.entity.position.x - pick.stand.x - 0.5, bot.entity.position.y - pick.stand.y, bot.entity.position.z - pick.stand.z - 0.5) <= 2.5;
      if (there || walk.ok) {
        m.visited.push({ x: pick.stand.x, y: pick.stand.y, z: pick.stand.z });
        stands++;
        lookedFor = pick.group;
      } else if (/in sight|danger|lava lake/.test(walk.why)) {
        trail(bot, `the walk stopped: ${walk.why}`);
      } else {
        m.failed.push({ x: pick.stand.x, y: pick.stand.y, z: pick.stand.z });
        const g = pick.group.keys[0];
        const fails = (groupFails.get(g) ?? 0) + 1;
        groupFails.set(g, fails);
        if (fails >= GROUP_FAILS) for (const k of pick.group.keys) m.dead.add(k);
        trail(bot, `no way to ${fmt(pick.stand)}: ${walk.why}`);
      }
      if (groupFails.size > 200) groupFails = new Map();
    }
    return result("the call's step limit");
  } finally {
    clearInterval(sampler);
    bot.removeListener("health", onHealth);
    // 7k: a call cut by a flight from a group (z1r-s6 at 17.32: flee_group from three skeletons): said in the trace (8s: no part left alone).
    if (ctx.signal.aborted) noteCutByDanger(bot, ctx.signal.reason);
  }

  /** To a stand on the lake's shore (in sight of its lava, nothing burning beside), for mc.castPortal. */
  async function toLake(): Promise<void> {
    const lake = found.lake;
    if (!lake) return;
    const here = bot.entity.position;
    if (Math.hypot(lake.at.x - here.x, lake.at.y - here.y, lake.at.z - here.z) <= 10) return;
    let best: Stand | null = null;
    let bd = Infinity;
    for (const s of m.stands.values()) {
      const d = Math.hypot(s.x - lake.at.x, s.y - lake.at.y - 1, s.z - lake.at.z);
      if (d > 8 || d >= bd || badStand(s)) continue;
      best = s;
      bd = d;
    }
    if (!best) return;
    try {
      await caveWalk(ctx, (c) => goTo(c, { x: best.x, y: best.y, z: best.z }, { range: 1, timeoutMs: 30000, bridges: false, boat: false, underWater: "tunnel" }));
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    }
  }
}

/** A mouth's floor lies this much below the feet at least, within this across. */
export const MOUTH_DOWN = 6;
export const MOUTH_NEAR = 48;

/**
 * Stands seen well below the feet that are not under the open sky up high (the floor of a ravine, the bottom of a
 * hole, a cave's floor seen through its mouth), nearest first: where a player walks down into a cave. Pure but for
 * the map.
 */
export function mouthStands(map: Pick<CaveMap, "stands" | "failed" | "visited">, here: Vec3Like, outside: (x: number, y: number, z: number) => boolean): Stand[] {
  const out: Array<{ s: Stand; d: number }> = [];
  for (const s of map.stands.values()) {
    if (s.y > here.y - MOUTH_DOWN) continue;
    const d = Math.hypot(s.x + 0.5 - here.x, s.z + 0.5 - here.z);
    if (d > MOUTH_NEAR) continue;
    if (outside(s.x, s.y, s.z)) continue;
    if (map.failed.some((f) => Math.hypot(f.x - s.x, f.y - s.y, f.z - s.z) <= SAME_STAND)) continue;
    out.push({ s, d: d + (here.y - s.y) * 0.5 });
  }
  return out.sort((a, b) => a.d - b.d).map((x) => x.s);
}

/** What lives or sounds in a cave, heard through the rock (hearing.ts): mobs of the dark, bats, dripping, water and lava. */
export const CAVE_SOUNDS = new Set(["bat", "zombie", "skeleton", "spider", "cave_spider", "creeper", "stray", "husk", "witch", "slime", "pointed_dripstone", "water", "lava", "bubble_column"]);

/**
 * The way to a cave heard (a player digs toward the groans and the dripping behind the rock): the nearest cave sound
 * of the last 10 s that has a direction, as a compass way and its height. Pure.
 */
export function caveSoundLead(heard: ReadonlyArray<{ what: string; direction: string; distance: number; height?: "above" | "below" }>): { direction: string; height?: "above" | "below"; what: string; distance: number } | null {
  const lead = heard.filter((h) => CAVE_SOUNDS.has(h.what) && h.direction !== "here").sort((a, b) => a.distance - b.distance)[0];
  return lead ? { direction: lead.direction, what: lead.what, distance: lead.distance, ...(lead.height ? { height: lead.height } : {}) } : null;
}

/** The four ways a stair can go, nearest a compass way first (a diagonal: both of its sides). */
export function stairWays(direction: string): Array<"north" | "south" | "east" | "west"> {
  const map: Record<string, Array<"north" | "south" | "east" | "west">> = {
    north: ["north"],
    south: ["south"],
    east: ["east"],
    west: ["west"],
    "north-east": ["north", "east"],
    "north-west": ["north", "west"],
    "south-east": ["south", "east"],
    "south-west": ["south", "west"]
  };
  return map[direction] ?? [];
}

/** A compass direction's unit vector across (north is -z). */
export function compassVector(direction: string): { x: number; z: number } | null {
  const names = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  const i = names.indexOf(direction);
  if (i < 0) return null;
  const a = (i * Math.PI) / 4;
  return { x: Math.round(Math.sin(a) * 1e6) / 1e6 + 0, z: Math.round(-Math.cos(a) * 1e6) / 1e6 + 0 };
}

