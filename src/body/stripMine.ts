// Round 9k: mc.stripMine, the strip mine as a player digs it (stripPlan.ts has the owner's word, the pattern and its
// numbers, and the pure decisions).
//
// One call: to the level of what is looked for by mc.digDown's stair (iron y 16, diamonds -53, lava -54 and so on),
// then a main tunnel one wide and two high, and every 4 cells (strip1; 3 till then) a pair of shafts one wide and one
// high at the eyes' height, 4 deep left and right, dug from the tunnel's cell: the eyes see every block the digs expose
// (lava alone looked for: no shafts, strip1). What is seen is
// all it knows (the vanilla perception's rule): the ore in sight is taken with its whole vein (mc.mine's own dig and
// vein, coal along while short), what lies behind the rock is not known until a dig shows it.
// What a dig shows:
//  - lava that runs into the opened cell (beside it, over it), or water: the cell filled again at once with a carried
//    block (lava runs one cell in 1.5 s; the seal was in place 0.22 to 0.29 s after the dig in the server tests), never stepped into or beside;
//  - lava under the next cell of the way (the floor gone): the cell filled again; the way there ends;
//  - open space the call did not dig: a pocket (the way goes on), a hole under the way (its floor filled), a cave (in
//    full gear the call stops and says so, the cue offers mc.exploreCave; out of it the opening is filled again and the
//    tunnel goes on its own way);
//  - gravel or sand falling in: dug again until the cell stays open;
//  - an ore in the way: taken (its vein with it), then on.
// A way that ends (lava, water, bedrock, a cave out of gear): two cells back and 90 degrees to one side (not toward
// lava seen), else the other side, else a few cells further back and again; a dead end all round stops it.
// With lava looked for (want: { lava: true }) the lava is not sealed but approached: under the way it is found at once
// (the stand one over its top, the lava in sight below the opened cell); at or over the feet's height the cell it runs
// into is filled, the bot climbs (dig over the head, jump and place under the feet) in a column two off the lava to one
// over the lava's top, and digs a doorway toward it at that height until the lava lies below the doorway, in sight;
// lava a dig shows across open space (a lake in a cave the tunnel broke into) the same by its top. There
// mc.castPortal() casts the portal (or the call does it itself with { cast: true }).
// It remembers its tunnel from one call to the next (a call cut by a reflex goes on where it was), keeps the stair it
// came down by as the way back, makes a pickaxe when the ones carried are worn (9f's making), and stops at low health,
// under attack, with no food, with a full inventory, at its time, or with all of it carried.
// Round 15b2 (the owner's word of 2026-12-01: "if he sees none right at the entry, strip-mine briefly (watch out for lava)"):
// the same tunnel in the Nether for the body's gold watch only (stripMineNetherGold; the model's mc.stripMine stays the
// overworld's): down `down` steps of its stair into the ground's netherrack, then its tunnel (at the feet's level a Nether
// wall is mostly thin, open space over it and beside it: z15f-s6's place); its gold is nether gold ore (nuggets, any pickaxe)
// until the nuggets' worth asked is carried; no ore taken while a piglin sees the bot (the gold watch's rule); open space a
// dig shows (the Nether's caverns) sealed and the tunnel on, as out of full gear, not a stop; lava as everywhere: the opened
// cell sealed at once, the way turned.
// Round 16a (the owner's word of 2026-12-01, netherGold.ts has it whole: "dig through netherrack ... not in other rock such as
// basalt", docs/phases/16a.md): with `rackOnly` the gold strip digs no cell of other rock (stripPlan.ts NETHERRACK_ROCK): a
// tunnel's face of basalt, blackstone, magma, soul sand and the like is a way blocked (the tunnel turns as at lava), a shaft's
// cell of it ends the shaft. The pattern is 9k's as it was.
// Round 16p (the owner's word of 2026-12-02, "Yes, start again by itself": should the strip mine, at such a stop, go on a little
// by itself and start again there? docs/phases/16p.md): z16f-s7 (the line ad423e5a) had no iron after 50 minutes, its stair
// down to y 16 stopped again and again and only said so: an open cave under its next step at y 33 (out of full gear), water
// round its step at y 53 and at y 62, a perch at its start; each stop ended the call. Now, at water round the step (every way
// blocked, water among them; or open space under it every way), an open cave under the next step (the step refused as 10d's; the stair never goes into it:
// 13n2) or a perch, the strip mine walks a few blocks on to a stand on solid ground (its own stair's steps or open ground in
// sight, the n-th new start n x 5 or more from every stop so far) and starts its stair again there, away
// from its stops, STAIR_RESTARTS (3) times at most, within the call's time; the result's `met` says where. A dig of the stair
// the server did not finish (its pickaxe broken on the dig before) is dug again, as the tunnel's digCell does. And the stair
// runs in legs of STAIR_LEG (10) steps with the tunnel's worn-pickaxe making between them: z16f-s7's first stair wore out its
// stone and wooden pickaxe and stopped "missing_tool" with no spot in the one-wide stair to set the table down.
// Round 20d3 (the owner's 108, docs/phases/20d3.md; pickaxePlan.ts cobbleKeepKnobs.seal): in the Nether the strip's fills (its
// seals and its floor, fillerOf) spare 20d2's reserve of the overworld's stone for spare stone pickaxes (the last 11): the most
// carried counted beyond it (pickaxePlan.ts fillFrom), netherrack and the rest first; the reserve's stone only with no other
// filler carried (a seal against lava is made with it then: life first).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { firstMiningMore, ironReserveFor, ironReserveOf, ironWantFloor } from "./ironBudget";
import { smeltedUnseen } from "./smeltWindow";
import { mine, pickTool, place } from "./blocks";
import { castMissing, castPortal, type CastPortalResult } from "./castPortal";
import { pickaxeUses } from "./castFind";
import { ORES, PICKAXE_RESERVE, caveKitOf, caveKitShort, parseWant, stillShort, takeRange, type CaveWant, type OreKind } from "./caves";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { attackedWhy, digDown, perchOverFall, wayBackUnder, type DigDownResult, type Direction } from "./descend";
import { ActionError } from "./errors";
import { cityAhead } from "./bastion";
import { columnClearOfNests, stepIntoNest } from "./nest";
import { heardSounds, soundSource, soundsKept } from "./hearing";
import { equipUnlocked, inventoryCount } from "./items";
import { isLakeLava, lavaAtOf } from "./lavaKind";
import { lakeKnown, lakeKnownWords, type LakeKnown, type LakeOffer } from "./lavaLakes";
import { backPending, makeRoom, makeRoomKnobs, roomThrownSince, throwBack, withRoomPurpose } from "./makeRoom";
import { goTo, roundPos, runGoal, stopNavigation } from "./nav";
import { nearbyEntities } from "./observe";
import { carriedNow, carriesPickaxe, fillFrom, needsPickaxe, pickaxeNowPlan, stoneKeepOf } from "./pickaxePlan";
import { makePickaxe, pickaxeFirst, tellPickaxe } from "./pickaxeFirst";
import { inSightOnly, perceptionOf } from "./perception";
import { pillar } from "./pillar";
import { ROOM_RESERVE } from "./roomChoice";
import { flightSealsStanding } from "./sealBehind";
import { blockInSight, entityInSight } from "./sight";
import { bodyWebRefusal } from "./cobweb";
import { NEUTRAL } from "./threats";
import { veinRefusal } from "./vein";
import {
  AWAY_OPEN_LOOK,
  BACK_STEP,
  BRANCH_DEPTH,
  BRANCH_EVERY,
  CAVE_CELLS,
  COMPASS,
  DEAD_ENDS,
  LEVEL_SLACK,
  LOWEST_LEVEL,
  RESTART_AWAY,
  RESTART_LOOK,
  RESUME_HEARD_MS,
  RESUME_SEAL_MS,
  RESUME_SEEN_NEAR,
  STAIR_LEG,
  STAIR_RESTARTS,
  STRIP_SECONDS,
  STRIP_SECONDS_MAX,
  TURN_BACK,
  answerTo,
  awayWays,
  backOf,
  compassOf,
  dirOfWords,
  faceNeighbours,
  facingDir,
  floorHolds,
  holeLookStand,
  isAirName,
  keyOf,
  levelFor,
  nextCells,
  openingOf,
  otherRock,
  restartStand,
  restartWays,
  restartWhy,
  resumeHeld,
  shaftCells,
  shaftsFor,
  shaftsHere,
  spaceKind,
  step,
  stripNext,
  turnWays,
  up,
  type CellRead,
  type CellRole,
  type Compass,
  type Dir,
  type Neighbour,
  type Opening,
  type RestartWhy,
  type ResumeFacts,
  type StandCandidate,
  type WantKind
} from "./stripPlan";

/**
 * 16p (docs/phases/16p.md): `restart` (STRIP_STAIR_RESTART=off: the line's stop) starts the stair again a few blocks on at
 * water round its step, an open cave under its next step (out of full gear) or a perch, and digs again a dig of it the
 * server did not finish; `pickaxe` (STRIP_STAIR_PICKAXE=off: one stair to the end, 400 steps at most) runs the stair in legs
 * of STAIR_LEG steps with the worn pickaxes' making between them and the call's time checked.
 */
export const stairRestartKnobs = {
  restart: (process.env.STRIP_STAIR_RESTART ?? "on").trim().toLowerCase() !== "off",
  pickaxe: (process.env.STRIP_STAIR_PICKAXE ?? "on").trim().toLowerCase() !== "off"
};

/**
 * strip1 (the owner's word of 2026-12-07, stripPlan.ts has it): `noShafts` (STRIP_LAVA_SHAFTS=on: the line's shafts) digs
 * no shafts while lava is the only thing looked for (shaftsFor): lava near is heard, the tunnel alone gets on 2.3 times
 * as far for its digs. A pickaxe made on the way then sets its table into a niche of one cell dug beside the stand.
 */
export const stripLavaKnobs = {
  noShafts: (process.env.STRIP_LAVA_SHAFTS ?? "off").trim().toLowerCase() !== "on"
};

/** 16p: a stop the stair starts again from, in words. */
const RESTART_WORDS: Readonly<Record<RestartWhy, string>> = { water: "water round its step", cave: "an open cave under its next step, out of full gear", drop: "open space under its next step every way", perch: "a perch", nest: "a nest of cave spider spawners ahead" };

export interface StripMineOptions {
  /** What to look for: counts of iron, gold, coal, diamond (carried, raw or ore), lava: true for lava to cast the portal at. Default { iron: 20 }. */
  want?: CaveWant;
  /** The feet's level to mine at; default by what is wanted (stripPlan's LEVELS). */
  y?: number;
  /** The call's time in seconds (default 300, at most 570). */
  maxSeconds?: number;
  /** The main tunnel's first way; default the stair's, the lava heard (lava wanted), else the way the bot faces. */
  direction?: Compass;
  /** With lava wanted: cast the portal there itself (mc.castPortal) when the cast's kit is carried and 200 s are left. */
  cast?: boolean;
  /** Forget the tunnel of earlier calls and start a new one here. */
  fresh?: boolean;
}

/** 15b2: the body's gold watch's strip mine in the Nether (netherGold.ts): nether gold ore until `nuggets` worth is carried. */
export interface NetherGoldStrip {
  /** The gold worth to reach, in nuggets (9 an ingot): the helmet's 45. */
  nuggets: number;
  /** The tunnel's level this far under the feet (the stair's steps into the ground). */
  down: number;
  /** Why no ore may be mined now (a piglin sees the bot), or null. */
  refuseOre?: () => string | null;
  /** 16a: dig only netherrack (stripPlan.ts NETHERRACK_ROCK): a cell of other rock is a way blocked, never dug. */
  rackOnly?: boolean;
  /**
   * 20d (netherGold.ts, helmetAheadKnobs.room): a full inventory does not stop the strip while this holds (the nuggets still
   * wanted fit in the nugget stacks carried: they stack there, the netherrack dug is left lying; as vein.ts's 8j goes on while its
   * drop goes into the stack carried). z20g-s8's strips stopped on it at once (194.6, 200.6, 202.6).
   */
  fullOk?: () => boolean;
}

/** 15b2: the gold carried in nuggets' worth (nuggets, 9 an ingot); raw gold wants a furnace and is not counted (pure). */
export function netherGoldWorth(inventory: Readonly<Record<string, number>>): number {
  return (inventory.gold_nugget ?? 0) + 9 * (inventory.gold_ingot ?? 0);
}

/**
 * 15b2: the body's gold watch digs into the netherrack for nether gold ore (the owner's word of 2026-12-01): mc.stripMine's
 * tunnel at the feet's level, `direction` its first way, for at most `maxSeconds`, until `strip.nuggets` worth is carried.
 */
export async function stripMineNetherGold(ctx: ActionContext, strip: NetherGoldStrip, maxSeconds: number, direction: Compass | null): Promise<StripMineResult> {
  const t0 = Date.now();
  const r = await withRoomPurpose(ctx.bot, { asking: `the gold watch's strip mine for nether gold ore (${strip.nuggets} nuggets' worth)`, wanted: ["gold_nugget"] }, () =>
    stripMineHere(ctx, { want: { gold: 1 }, maxSeconds, fresh: true, ...(direction ? { direction } : {}) }, strip)
  );
  const made = roomThrownSince(ctx.bot, t0);
  return made ? { ...r, madeRoom: made } : r;
}

export interface StripMineResult {
  stoppedBecause: string;
  next: string;
  short: string[];
  /** Items gained in this call. */
  got: Record<string, number>;
  /** Ore blocks mined (with their veins), by name. */
  mined: Record<string, number>;
  /** Ore seen and left, with why (the nearest few). */
  left?: Array<{ name: string; at: Vec3Like; why: string }>;
  /** Blocks the call dug for its tunnel and shafts (not the ore), and the blocks round them it saw (a face in sight). */
  dug: number;
  seen: number;
  /** The main tunnel's cells walked, the shafts dug, the turns and the steps back to a spot further back (this call). */
  tunnel: { length: number; shafts: number; turns: number; backs: number; direction: Compass; level: number };
  /** The stair down to the level (this call); 16p: `restarts`, the new starts of it a few blocks on (`met` says where). */
  descended?: { from: number; to: number; steps: number; restarts?: number };
  /** Lava, water and caves met and what was done, in words (the last few). */
  met?: string[];
  sealed?: { lava: number; water: number; cave: number };
  /** With lava wanted: the lava found, where the bot stands for the cast (one over its top), and how far it climbed. */
  lava?: { at: Vec3Like; top: number; stand: Vec3Like; inSight: number; climbed: number };
  /** 11z: lava wanted and met by a lake the eyes kept (lavaLakes.ts lakeKnown): where (its nearest top), its still lava seen, its fit, how far. */
  lakeKnown?: LakeKnown;
  /** cast: true: the cast's result, or why it was not cast. */
  cast?: CastPortalResult | { notCast: string };
  wayBack: { to: Vec3Like; blocks: number };
  seconds: number;
  health: { start: number; lowest: number; end: number };
  position: Vec3Like;
  madeRoom?: string;
}

/** The tunnel kept from one call to the next. */
interface StripMemory {
  dimension: string;
  level: number;
  /** Where the bot stood before its stair down (the way back's end). */
  top: Vec3Like;
  dir: Dir;
  /** The main tunnel's cells in order (the feet's), from where it began. */
  trail: Vec3Like[];
  sinceShafts: number;
  ours: Set<string>;
  lava: Map<string, Vec3Like>;
  seen: Set<string>;
  /** Spots and ways tried and blocked ("x,y,z east"). */
  blocked: Set<string>;
  /** Lava offered for the cast already (a call again there after it: not a lake for the cast). */
  offered: Set<string>;
  /** Caves stopped at in full gear before (a call again there: the model chose to mine on, so the opening is filled). */
  cavesOffered: Set<string>;
  deadEnds: number;
}

const memories = new WeakMap<Bot, StripMemory>();

/** For tests: forget the tunnel. */
export function forgetStripMine(bot: Bot): void {
  memories.delete(bot);
}

/** The bot's strip mine memory (for tests and the record). */
export function stripMemoryOf(bot: Bot): Readonly<StripMemory> | undefined {
  return memories.get(bot);
}

/** A line of the call's trail, as an event on the bot ("strip_mine"), for the trace and the tests. */
function trail(bot: Bot, line: string): void {
  bot.emit("strip_mine" as never, line as never);
}

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;
const vec = (p: Vec3Like): Vec3 => new Vec3(p.x, p.y, p.z);
const AIRS = new Set(["air", "cave_air", "void_air"]);
const UNBREAKABLE = new Set(["bedrock", "barrier", "end_portal_frame", "reinforced_deepslate", "command_block", "structure_block", "jigsaw", "light", "end_portal", "nether_portal"]);
const FALLING = new Set(["gravel", "sand", "red_sand", "suspicious_gravel", "suspicious_sand"]);
/** Plain blocks to fill an opening with (digDown's list): the most carried goes first. */
const FILLERS = ["cobblestone", "cobbled_deepslate", "dirt", "stone", "deepslate", "andesite", "diorite", "granite", "tuff", "netherrack", "blackstone"];
const FOOD = /^(cooked_|baked_potato|bread|apple|golden_apple|golden_carrot|carrot|melon_slice|sweet_berries|glow_berries|dried_kelp|pumpkin_pie|cookie|mushroom_stew|rabbit_stew|beetroot_soup|beetroot|suspicious_stew)/;
const DROP: Readonly<Record<string, string>> = { iron: "raw_iron", gold: "raw_gold", coal: "coal", diamond: "diamond" };
/** At or under this health it stops (caves.ts's LOW_HEALTH). */
const LOW_HEALTH = 12;
/** A torch every so many cells of the main tunnel, when torches are carried (no cell of it dark: light falls by one a block). */
const TORCH_EVERY = 12;
/** The climb to one over the lava's top: at most so high, and the doorway toward it at most so long. */
const CLIMB_MAX = 8;
const DOOR_MAX = 12;
/** How far the eyes look for lava across open space. */
const LAVA_LOOK = 24;
/** The tunnel of an earlier call is gone on with within this of its last cell. */
const REMEMBER_WITHIN = 24;
/** How far the space round the start is counted as the call's own (the stair's foot, a room). */
const START_SPACE = 64;
/** 15k: an ancient city's zone this far ahead of the tunnel turns it (bastion.ts cityAhead). */
const CITY_AHEAD = 8;

/**
 * 9p: what is known at the tunnel's end now (stripPlan.ts resumeHeld reads it): the flights' seals still in place, the
 * hostiles in sight (as the eyes see them), the hostiles heard (their ambient sounds, steps and shots; not a hurt or a
 * death: the bot's own fight there).
 */
function resumeFacts(bot: Bot, mem: StripMemory, end: Vec3Like, here: Vec3Like): ResumeFacts {
  const now = Date.now();
  const seals = flightSealsStanding(bot, RESUME_SEAL_MS).map((s) => ({ cells: s.cells, agoMs: now - s.at, shut: s.shut }));
  const seen = nearbyEntities(bot, { kind: "hostile", maxDistance: REMEMBER_WITHIN + RESUME_SEEN_NEAR }).flatMap((e) => {
    const entity = bot.entities[e.id];
    return entity && entityInSight(bot, entity) ? [{ name: e.name, at: e.position }] : [];
  });
  const hostile = (what: string): boolean => bot.registry.entitiesByName?.[what]?.type === "hostile" && !NEUTRAL.has(what);
  const heard = soundsKept(bot)
    .filter((s) => now - s.t <= RESUME_HEARD_MS && !/\.(hurt|death)$/.test(s.name) && hostile(soundSource(s.name)))
    .map((s) => ({ what: soundSource(s.name), at: s.position, agoMs: now - s.t }));
  return { end, bot: here, trail: mem.trail, seals, seen, heard };
}

function fillerOf(bot: Bot): string | null {
  const counts = new Map<string, number>();
  for (let i = 5; i < bot.inventory.slots.length; i++) {
    const item = bot.inventory.slots[i];
    if (item && FILLERS.includes(item.name)) counts.set(item.name, (counts.get(item.name) ?? 0) + item.count);
  }
  // 20d3 (pickaxePlan.ts fillFrom, cobbleKeepKnobs.seal): the Nether's reserve of the overworld's stone spared while another filler does.
  return fillFrom([...counts.entries()], carriedNow(bot), stoneKeepOf(bot));
}

function freeSlots(bot: Bot): number {
  let free = 0;
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) if (!bot.inventory.slots[i]) free += 1;
  return free;
}

function bestPickaxe(bot: Bot): string | null {
  const order = ["netherite_pickaxe", "diamond_pickaxe", "iron_pickaxe", "copper_pickaxe", "stone_pickaxe", "golden_pickaxe", "wooden_pickaxe"];
  const names = new Set(bot.inventory.items().map((i) => i.name));
  return order.find((n) => names.has(n)) ?? null;
}

const ironPickaxe = (bot: Bot): boolean => bot.inventory.items().some((i) => /^(iron|diamond|netherite)_pickaxe$/.test(i.name));

/** The kinds still short ("iron 3 of 20" -> iron; the lava). */
function shortKinds(short: readonly string[]): WantKind[] {
  return short.map((s) => (s.startsWith("a lava") ? "lava" : (s.split(" ")[0] as WantKind)));
}

/**
 * The strip mine. See the file's head.
 */
export async function stripMine(ctx: ActionContext, options: StripMineOptions = {}): Promise<StripMineResult> {
  // 8j: room for the ore while it runs (the model says what can go): the purpose named in any request for room inside it.
  const want = parseWant(options.want);
  const wanted = Object.entries(want).flatMap(([k, v]) => (k !== "lava" && v ? [DROP[k] ?? k] : []));
  const asking = `mc.stripMine (${Object.entries(want).map(([k, v]) => (k === "lava" ? (v ? "lava for the cast" : "") : `${v} ${k}`)).filter(Boolean).join(", ")})`;
  const t0 = Date.now();
  const r = await withRoomPurpose(ctx.bot, { asking, wanted }, () => stripMineHere(ctx, options));
  const made = roomThrownSince(ctx.bot, t0);
  return made ? { ...r, madeRoom: made } : r;
}

/** The call's options checked (exported for the tests). */
export function stripOptions(options: StripMineOptions): { want: CaveWant; y: number | null; maxSeconds: number; direction: Dir | null; cast: boolean; fresh: boolean } {
  if (options === null || typeof options !== "object" || Array.isArray(options)) throw new ActionError("invalid_argument", `mc.stripMine takes an object like { want: { iron: 20 } }, got ${JSON.stringify(options)}`);
  const known = ["want", "y", "maxSeconds", "direction", "cast", "fresh"];
  const unknown = Object.keys(options).filter((k) => !known.includes(k));
  if (unknown.length > 0) throw new ActionError("invalid_argument", `mc.stripMine knows ${known.join(", ")}, not ${unknown.join(", ")}`);
  const want = parseWant(options.want);
  let y: number | null = null;
  if (options.y !== undefined && options.y !== null) {
    if (typeof options.y !== "number" || !Number.isInteger(options.y) || options.y < LOWEST_LEVEL || options.y > 120) throw new ActionError("invalid_argument", `y must be a whole number from ${LOWEST_LEVEL} to 120, got ${JSON.stringify(options.y)}`);
    y = options.y;
  }
  let maxSeconds = STRIP_SECONDS;
  if (options.maxSeconds !== undefined && options.maxSeconds !== null) {
    if (typeof options.maxSeconds !== "number" || !Number.isFinite(options.maxSeconds) || options.maxSeconds <= 0) throw new ActionError("invalid_argument", `maxSeconds must be a number of seconds, got ${JSON.stringify(options.maxSeconds)}`);
    maxSeconds = Math.max(20, Math.min(STRIP_SECONDS_MAX, options.maxSeconds));
  }
  let direction: Dir | null = null;
  if (options.direction !== undefined && options.direction !== null) {
    if (!(options.direction in COMPASS)) throw new ActionError("invalid_argument", `direction must be north, south, east or west, got ${JSON.stringify(options.direction)}`);
    direction = COMPASS[options.direction];
  }
  return { want, y, maxSeconds, direction, cast: options.cast === true, fresh: options.fresh === true };
}

/**
 * 14s2: what the floor counts, in words, for the call's note. iron1 (ironBudget.ts firstMiningMore): the first mining's 4 more
 * said with it, so that the words add up to the number (50 on a fresh start: 34, 4, 10, and the sword's 2 among the kit's iron).
 */
export function floorWords(all: Readonly<Record<string, number>>): string {
  const more = firstMiningMore(all);
  return `the kit's iron still to make${more > 0 ? `, ${more} more at this first mining` : ""} and the ${ironReserveOf()} ingots kept for ${ironReserveFor()}, less the ingots carried`;
}

/** 14s2: the want with iron raised to ironWantFloor of everything carried and worn when iron is asked (pure). */
export function withIronFloor(asked: CaveWant, all: Readonly<Record<string, number>>): CaveWant {
  if (!asked.iron) return asked;
  const floor = ironWantFloor(all);
  return floor > asked.iron ? { ...asked, iron: floor } : asked;
}

/**
 * want1 (smeltWindow.ts): the want when iron is asked and the body smelted `unseen` raw iron since the model's view: the
 * iron asked less those, then raised to 14s2's floor (pure). `unseen` 0: withIronFloor's. `less` the iron asked less the
 * smelted, before the floor.
 */
export function withUnseenSmelt(asked: CaveWant, all: Readonly<Record<string, number>>, unseen: number): { want: CaveWant; less: number } {
  if (!asked.iron || unseen <= 0) return { want: withIronFloor(asked, all), less: asked.iron ?? 0 };
  const less = Math.max(0, asked.iron - unseen);
  return { want: { ...asked, iron: Math.max(less, ironWantFloor(all)) }, less };
}

async function stripMineHere(ctx: ActionContext, options: StripMineOptions, nether?: NetherGoldStrip): Promise<StripMineResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const o = stripOptions(options);
  const dimension = normalizeDimension(bot.game?.dimension);
  // 15b2: the Nether only for the gold watch's own call (stripMineNetherGold).
  if (dimension !== "overworld" && !(nether && dimension === "the_nether")) throw new ActionError("invalid_argument", `mc.stripMine is for the overworld's rock; the bot is in ${dimension}`);
  /** 15b2: the ore a block is for this call: the Nether's gold ore as gold (its nuggets), else the overworld's ores. */
  const oreOf = (name: string): OreKind | undefined => (nether ? (name === "nether_gold_ore" ? "gold" : undefined) : ORES[name]);
  // 11z: a want of lava already met by a lake the eyes kept (lavaLakes.ts lakeKnown: fit for the cast, within its trip,
  // not left): no digging for another (z11f-s5 dug down for a lake 37 blocks from the one it kept). Lava the only want:
  // back at once with the lake (cast: true casts there); ore wanted too: the call goes on for the ore alone (its level,
  // lava sealed as for ore), the lake said with the result.
  const lakeMet = o.want.lava === true ? lakeKnown(bot) : null;
  const asked: CaveWant = lakeMet ? { ...o.want, lava: false } : o.want;
  // 14s2 (ironBudget.ts ironWantFloor): iron asked for, the call goes on till the kit's iron and the pickaxes' reserve are
  // in hand (the owner's "taken along at the first mining"); said in the log. want1 (smeltWindow.ts): the raw iron the
  // body smelted since the model's view counts as carried (tobycm9's run 13: 6 smelted between the view and the program).
  const unseen = asked.iron ? smeltedUnseen(bot) : 0;
  const carried0 = countInventory(bot.inventory.slots);
  const { want, less } = withUnseenSmelt(asked, carried0, unseen);
  const wantLava = want.lava === true;
  /** strip1: shafts dug at all (not with lava alone looked for); the Nether's gold strip keeps them. */
  const shaftsOn = !!nether || shaftsFor(want, stripLavaKnobs.noShafts);
  if (lakeMet && !want.iron && !want.gold && !want.coal && !want.diamond) return lakeMetResult(ctx, lakeMet, o);
  // A pickaxe first (9f's making: iron, stone, wood), else refused.
  if (!carriesPickaxe(bot)) {
    const first = pickaxeNowPlan(carriedNow(bot)).plan;
    if (!first) throw new ActionError("missing_item", "no pickaxe carried and nothing to make one of (3 cobblestone, cobbled deepslate or planks and 2 sticks): a strip mine needs one", { item: "stone_pickaxe" });
    tellPickaxe(ctx, `mc.stripMine: no pickaxe carried, ${await makePickaxe(ctx, first)}`);
  }
  if ((want.diamond || (want.gold && !nether)) && !ironPickaxe(bot)) {
    throw new ActionError("missing_tool", `${want.diamond ? "diamonds" : "gold"} drop only to an iron pickaxe (or better): make one first (3 iron ingots and 2 sticks), then call it again`, { tools: ["iron_pickaxe", "diamond_pickaxe", "netherite_pickaxe"] });
  }
  const started = Date.now();
  const deadline = started + o.maxSeconds * 1000;
  const before = countInventory(bot.inventory.slots);
  const inv = (): Record<string, number> => countInventory(bot.inventory.slots);
  const health = { start: bot.health, lowest: bot.health, end: bot.health };
  const onHealth = (): void => {
    health.lowest = Math.min(health.lowest, bot.health);
  };
  bot.on("health", onHealth);

  const feetCell = (): Vec3Like => {
    const p = bot.entity.position;
    return { x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) };
  };
  const nameAt = (p: Vec3Like): string | undefined => bot.blockAt(vec(p))?.name;
  /** 13b: a cell's name and whether it is a full block, for stripPlan.ts's floorHolds. */
  const readCell: CellRead = (p) => {
    const b = bot.blockAt(vec(p));
    return b ? { name: b.name, full: b.boundingBox === "block" } : null;
  };
  /** 10w: still lava or flowing at a cell (lavaKind.ts): lava looked for is a lake's still lava, not a fall's. */
  const lavaAt = lavaAtOf(bot);
  /** 15b2: what is still short: the Nether's gold in nuggets' worth, else the want (caves.ts stillShort). */
  const shortOf = (inventory: Readonly<Record<string, number>>, lavaFound: boolean): string[] => {
    if (!nether) return stillShort(want, inventory, lavaFound);
    const worth = netherGoldWorth(inventory);
    return worth >= nether.nuggets ? [] : [`gold ${worth} of ${nether.nuggets} nuggets' worth`];
  };
  // 15b2: in the Nether `down` under the feet (the stair into the ground's netherrack).
  const level0 = o.y ?? (nether ? feetCell().y - nether.down : levelFor(shortKinds(shortOf(inv(), false))));

  // ---- the stats of this call ----
  const mined: Record<string, number> = {};
  const met: string[] = [];
  const sealed = { lava: 0, water: 0, cave: 0 };
  const left = new Map<string, { name: string; at: Vec3Like; why: string }>();
  let dug = 0;
  let seenAtStart = 0;
  let length = 0;
  let shafts = 0;
  let turns = 0;
  let backs = 0;
  let torchesAt = 0;
  let descended: StripMineResult["descended"];
  let found: StripMineResult["lava"] | undefined;
  let castResult: StripMineResult["cast"] | undefined;
  /** Ore seen in sight and not yet taken: key -> where and what. */
  const ores = new Map<string, { at: Vec3Like; name: string; kind: OreKind }>();
  const note = (line: string): void => {
    met.push(line);
    if (met.length > 12) met.shift();
    trail(bot, line);
  };
  if (lakeMet) note(`lava for the cast: ${lakeKnownWords(bot, lakeMet.lake).lake}: counted as found, on for ${shortOf(inv(), false).join(", ") || "the rest"}`);
  if (unseen > 0) note(`iron: ${asked.iron} asked; the ${unseen} raw iron the body smelted since your last view count as carried: on till ${want.iron} raw iron are carried${(want.iron ?? 0) > less ? `: ${floorWords(carried0)}` : ""}`);
  else if (want.iron !== asked.iron) note(`iron: ${asked.iron} asked; on till ${want.iron} raw iron are carried: ${floorWords(carried0)}`);

  // ---- the memory: the tunnel of an earlier call near, or a new one here ----
  const mem = memories.get(bot);
  const here0 = feetCell();
  const lastCell = mem?.trail[mem.trail.length - 1];
  const near = !o.fresh && !!mem && mem.dimension === dimension && !!lastCell && Math.hypot(lastCell.x - here0.x, lastCell.y - here0.y, lastCell.z - here0.z) <= REMEMBER_WITHIN && (o.y === null || o.y === mem.level);
  // 9p (z9l-s6): not on in it while something is known at its end (a flight's fresh seal there or on the way back, a
  // hostile seen or heard there): a new tunnel from here, away from them (stripPlan.ts resumeHeld).
  const held = near && mem && lastCell ? resumeHeld(resumeFacts(bot, mem, lastCell, here0)) : null;
  const goOn = near && !held;
  /** The tunnel this call digs on (set once it is at its level). */
  let m: StripMemory | undefined;
  const isOurs = (p: Vec3Like): boolean => !!m?.ours.has(keyOf(p));

  const result = (stoppedBecause: string): StripMineResult => {
    const carried = inv();
    const short = shortOf(carried, !!found);
    const got: Record<string, number> = {};
    for (const [k, n] of Object.entries(carried)) if (n > (before[k] ?? 0)) got[k] = n - (before[k] ?? 0);
    const mm = m;
    const here = bot.entity.position;
    const to = mm?.top ?? here0;
    let blocks = 0;
    if (mm) {
      let last: Vec3Like = feetCell();
      for (let i = mm.trail.length - 1; i >= 0; i--) {
        blocks += Math.abs(mm.trail[i].x - last.x) + Math.abs(mm.trail[i].y - last.y) + Math.abs(mm.trail[i].z - last.z);
        last = mm.trail[i];
      }
      blocks += Math.abs(to.x - last.x) + Math.abs(to.y - last.y) + Math.abs(to.z - last.z);
    }
    const leftList = [...left.values()].concat([...ores.values()].map((x) => ({ name: x.name, at: x.at, why: "seen, not taken (out of reach from the tunnel, or the call ended first)" })));
    health.end = bot.health;
    const wayBack = { to: { x: to.x, y: to.y, z: to.z }, blocks };
    const next = stripNext({ stoppedBecause, short, lava: found ? { at: found.at, stand: found.stand } : null, lavaWanted: wantLava, castDone: !!castResult && "lit" in castResult && castResult.lit === true, wayBack, level: mm?.level ?? level0 });
    const known = lakeMet ? lakeKnownWords(bot, lakeMet.lake) : null;
    return {
      stoppedBecause,
      next: known ? `${next}; lava for the cast: ${known.lake}: ${known.next}` : next,
      ...(known ? { lakeKnown: known.known } : {}),
      short,
      got,
      mined,
      ...(leftList.length > 0 ? { left: leftList.sort((a, b) => Math.hypot(a.at.x - here.x, a.at.y - here.y, a.at.z - here.z) - Math.hypot(b.at.x - here.x, b.at.y - here.y, b.at.z - here.z)).slice(0, 6) } : {}),
      dug,
      seen: (mm?.seen.size ?? 0) - seenAtStart,
      tunnel: { length, shafts, turns, backs, direction: compassOf(mm?.dir ?? facingDir(bot.entity.yaw)), level: mm?.level ?? level0 },
      ...(descended ? { descended } : {}),
      ...(met.length > 0 ? { met: met.slice(-6) } : {}),
      ...(sealed.lava + sealed.water + sealed.cave > 0 ? { sealed } : {}),
      ...(found ? { lava: found } : {}),
      ...(castResult ? { cast: castResult } : {}),
      wayBack,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      health: { start: Math.round(health.start * 10) / 10, lowest: Math.round(health.lowest * 10) / 10, end: Math.round(health.end * 10) / 10 },
      position: roundPos(bot.entity.position)
    };
  };

  // want1: the iron asked in hand with what the body smelted, nothing else short: back at once, no stair dug for it.
  if (unseen > 0 && shortOf(inv(), false).length === 0) return result("found: all of it is carried");

  // ---- digging one cell, and what it shows ----

  /** Digs the cell (and what falls into it), from where the bot stands; null when open now, else why not. */
  const digCell = async (at: Vec3Like): Promise<string | null> => {
    let first: string | null = null;
    /** Digs that did not finish (the stair's server run: once a stone the server did not break in 6 s): tried again. */
    let failed = 0;
    for (let attempt = 0; attempt < 24; attempt++) {
      throwIfAborted(ctx);
      const b = bot.blockAt(vec(at));
      if (!b) return `the world at ${fmt(at)} is not loaded`;
      if (AIRS.has(b.name) || (b.boundingBox === "empty" && b.name !== "water" && b.name !== "lava" && b.name !== "bubble_column")) return null;
      if (b.name === "lava" || b.name === "water" || b.name === "bubble_column") return `${b.name} at ${fmt(at)}`;
      if (b.hardness === null || b.hardness < 0 || UNBREAKABLE.has(b.name)) return `${b.name} at ${fmt(at)} cannot be dug`;
      // 9f: no pickaxe carried and the block needs one: one made first, of the best there is.
      if (!carriesPickaxe(bot) && needsPickaxe(bot, b)) await pickaxeFirst(ctx, b, `the strip mine's dig of ${b.name}`);
      const tool = pickTool(bot, b, true);
      try {
        await ctx.hand.run(async () => {
          stopNavigation(bot);
          if (tool) await equipUnlocked(ctx, tool);
          const block = bot.blockAt(vec(at)) as Block | null;
          if (!block || block.name !== b.name) return;
          const ms = block.digTime(bot.heldItem?.type ?? null, false, false, !bot.entity.onGround, [], bot.entity.effects);
          await guarded(ctx, bot.dig(block, true), { timeoutMs: ms + 5000, cancel: () => bot.stopDigging(), what: `digging ${block.name}` });
        });
      } catch (error) {
        if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
        try {
          bot.stopDigging();
        } catch {
          // nothing being dug
        }
        if (++failed < 3) {
          trail(bot, `the dig of ${b.name} at ${fmt(at)} did not finish (${error instanceof Error ? error.message.slice(0, 80) : String(error)}): again`);
          await waitFor(ctx, () => bot.entity.onGround, 1500, 50);
          await sleep(ctx, 250);
          continue;
        }
        return `digging ${b.name} at ${fmt(at)} failed ${failed} times: ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`;
      }
      if (first === null) first = b.name;
      dug++;
      await waitFor(ctx, () => bot.blockAt(vec(at))?.name !== b.name, 2000, 50);
      // Gravel or sand over it slides down into the gap: given a moment to land, then dug again.
      if (FALLING.has(nameAt(up(at)) ?? "")) {
        await waitFor(ctx, () => !AIRS.has(nameAt(at) ?? "air"), 1500, 50);
        continue;
      }
      if (AIRS.has(nameAt(at) ?? "")) return null;
    }
    return `${fmt(at)} keeps filling up (falling gravel or sand)`;
  };

  /** The opened cell's face neighbours (what the opening shows), and the blocks round it the eyes see now, kept. */
  const lookAround = (at: Vec3Like): Neighbour[] => {
    const out: Neighbour[] = [];
    const mm = m;
    for (const n of faceNeighbours(at)) {
      if (isOurs(n)) continue;
      const b = bot.blockAt(vec(n));
      if (!b) continue;
      out.push({ at: n, name: b.name, ...(b.name === "lava" ? { lake: isLakeLava(n, lavaAt) } : {}) });
      if (b.boundingBox !== "block" || !blockInSight(bot, n)) continue;
      mm?.seen.add(keyOf(n));
      const kind = oreOf(b.name);
      if (kind && !ores.has(keyOf(n)) && takeRange(kind, want, inv()) > 0) ores.set(keyOf(n), { at: n, name: b.name, kind });
    }
    return out;
  };

  type Opened = { state: "open"; opening: Opening; act: ReturnType<typeof answerTo> } | { state: "ore"; name: string } | { state: "blocked"; why: string };
  /** Digs a cell of the tunnel, a shaft, a climb or a doorway, and says what it showed (nothing done about it yet). */
  const openCell = async (at: Vec3Like, role: CellRole): Promise<Opened> => {
    const mm = m as StripMemory;
    const b = bot.blockAt(vec(at));
    if (!b) return { state: "blocked", why: `the world at ${fmt(at)} is not loaded` };
    if (isOurs(at)) {
      const around = lookAround(at);
      const opening = openingOf(at, around, isOurs);
      return { state: "open", opening, act: answerTo(opening, role, wantLava) };
    }
    const kind = oreOf(b.name);
    if (kind && takeRange(kind, want, inv()) > 0) {
      // An ore in the way (its face toward the bot in sight): taken with its vein by the caller.
      if (!ores.has(keyOf(at))) ores.set(keyOf(at), { at: { ...at }, name: b.name, kind });
      return { state: "ore", name: b.name };
    }
    if (AIRS.has(b.name)) {
      // Open space the call did not dig, in the way: as if a dig had shown it.
      const opening = openingOf(at, lookAround(at), isOurs);
      opening.open.unshift({ ...at });
      return { state: "open", opening, act: answerTo(opening, role, wantLava) };
    }
    // 16a: the gold strip digs only netherrack: other rock (basalt, blackstone, magma, soul sand ...) is no way for it.
    if (nether?.rackOnly && otherRock(b.name, b.boundingBox === "block")) return { state: "blocked", why: `${b.name} at ${fmt(at)}, not netherrack (the gold strip digs only netherrack)` };
    // 20e3 (cobweb.ts cobwebKnobs.bodyDigs, docs/phases/20e3.md): a cobweb in the way with neither a sword nor shears carried is
    // no way (never broken by hand, nor walked into): the tunnel turns there as at bedrock. With one the walk cuts it (nav.ts).
    const webWords = bodyWebRefusal(bot, b.name, at);
    if (webWords) return { state: "blocked", why: webWords };
    const why = await digCell(at);
    if (why) return { state: "blocked", why };
    mm.ours.add(keyOf(at));
    openedAt.set(keyOf(at), Date.now());
    const around = lookAround(at);
    for (const n of around) if (n.name === "lava") mm.lava.set(keyOf(n.at), n.at);
    const opening = openingOf(at, around, isOurs);
    return { state: "open", opening, act: answerTo(opening, role, wantLava) };
  };

  /** When each cell was opened by a dig (the seal's time after it, said: lava runs a cell in 1.5 s). */
  const openedAt = new Map<string, number>();
  /**
   * The call's own cells beside a cave's opening that could not be filled (its cell in the cave has nothing solid to
   * place against: the server test's call again from the doorway), closed once the turn has taken the bot back.
   */
  const toClose: Vec3Like[] = [];
  /** The milliseconds from the newest seal's dig to the seal placed. */
  let sealMs: number | null = null;
  /** The opened cell filled again with a carried block (the seal); true when it is shut. */
  const seal = async (at: Vec3Like, why: string): Promise<boolean> => {
    const mm = m as StripMemory;
    const block = fillerOf(bot);
    if (!block) {
      note(`no block carried to seal ${fmt(at)} (${why})`);
      return false;
    }
    try {
      await place(ctx, block, at);
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      if (!AIRS.has(nameAt(at) ?? "air") && nameAt(at) !== "lava" && nameAt(at) !== "water") {
        mm.ours.delete(keyOf(at));
        return true;
      }
      note(`the seal at ${fmt(at)} failed (${why}): ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`);
      return false;
    }
    mm.ours.delete(keyOf(at));
    const t = openedAt.get(keyOf(at));
    sealMs = t === undefined ? null : Date.now() - t;
    return true;
  };

  /** Open space a dig showed: its connected cells the call did not dig, counted up to `cap` (within 16). */
  const spaceCount = (from: readonly Vec3Like[], cap = CAVE_CELLS): { cells: number; list: Vec3Like[] } => {
    const seen = new Set<string>();
    const list: Vec3Like[] = [];
    const queue = from.filter((p) => isAirName(nameAt(p)));
    for (const p of queue) seen.add(keyOf(p));
    const origin = from[0];
    while (queue.length > 0 && list.length < cap) {
      const p = queue.shift() as Vec3Like;
      list.push(p);
      for (const n of faceNeighbours(p)) {
        const k = keyOf(n);
        if (seen.has(k) || isOurs(n) || Math.abs(n.x - origin.x) + Math.abs(n.y - origin.y) + Math.abs(n.z - origin.z) > 16) continue;
        seen.add(k);
        if (isAirName(nameAt(n))) queue.push(n);
      }
    }
    return { cells: list.length, list };
  };

  /** Still lava in sight within LAVA_LOOK (the eyes' own test), highest first. */
  const lavaInSight = (): Vec3Like[] => {
    const id = bot.registry.blocksByName.lava?.id;
    if (id === undefined) return [];
    const out: Vec3Like[] = [];
    for (const p of bot.findBlocks({ matching: id, maxDistance: LAVA_LOOK, count: 400 })) {
      if (!blockInSight(bot, p)) continue;
      out.push({ x: p.x, y: p.y, z: p.z });
      m?.lava.set(keyOf(p), { x: p.x, y: p.y, z: p.z });
    }
    return out.sort((a, b) => b.y - a.y);
  };
  /** 10w: of the lava in sight, a lake's tops (still, no lava over them, not the single source a fall runs out of), highest first. */
  const lakeTopsInSight = (): Vec3Like[] => lavaInSight().filter((p) => isLakeLava(p, lavaAt) && lavaAt(p.x, p.y + 1, p.z) === null);
  /** 10w: a fall or a stream seen across open space with lava looked for, said once a call. */
  let fallSaid = false;

  // ---- walking in its own tunnel ----

  const standAt = async (cellAt: Vec3Like, what: string): Promise<boolean> => {
    const here = feetCell();
    if (here.x === cellAt.x && here.y === cellAt.y && here.z === cellAt.z) return true;
    const far = Math.abs(here.x - cellAt.x) + Math.abs(here.y - cellAt.y) + Math.abs(here.z - cellAt.z);
    try {
      await runGoal(ctx, new goals.GoalBlock(cellAt.x, cellAt.y, cellAt.z), Math.max(5000, 1500 * far + 3000), what);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      const now = feetCell();
      return now.x === cellAt.x && now.y === cellAt.y && now.z === cellAt.z;
    }
    return true;
  };

  // ---- the ore ----

  /**
   * A hole an ore left in the main tunnel's wall at the feet's height is one high: from the eyes in the tunnel its back
   * and its sides are out of sight (the line to them passes through the rock over the hole), so the vein's rule saw no
   * more of it there (the first server run: a vein of 3 in the wall, 1 taken). As a player does, the block over the hole
   * is dug (looked at as any opened cell: lava, water, open space) from the tunnel's cell beside it, and the hole looked
   * into again: the ore it shows goes on the list.
   */
  const lookIntoNooks = async (cells: readonly Vec3Like[]): Promise<void> => {
    const mm = m as StripMemory;
    for (const c of cells) {
      throwIfAborted(ctx);
      const over = up(c);
      const at = mm.trail.find((t) => t.y === c.y && Math.abs(t.x - c.x) + Math.abs(t.z - c.z) === 1);
      if (!at || isOurs(over) || isAirName(nameAt(over))) continue;
      const b = bot.blockAt(vec(over));
      if (!b || b.boundingBox !== "block" || b.name === "lava" || b.name === "water") continue;
      if (!(await standAt(at, "to the tunnel's cell beside a hole an ore left"))) continue;
      const r = await openCell(over, "shaft");
      if (r.state === "open") {
        const out = await actOn(over, "shaft", r);
        if (out !== "go") continue;
      }
      if (r.state === "blocked") continue;
      lookAround(c);
      trail(bot, `a hole an ore left at ${fmt(c)} looked into (the block over it ${r.state === "ore" ? "is ore" : "dug"})`);
    }
  };

  /**
   * A hole an ore left over a shaft's cell (its roof): from the stand and the shaft's mouth the hole's sides and top are
   * out of sight (the shaft is one high), so the vein's rule saw no more there, and whether the pickup's walk stood under
   * it was chance (the second rep of the stair: 2 of a roof vein of 3 left). As a player does: into the shaft's foot under
   * the hole (the walk digs the cells under the shaft), the eyes in the shaft's cell under it, and a look up.
   */
  const lookFromUnder = async (cells: readonly Vec3Like[]): Promise<void> => {
    const mm = m as StripMemory;
    for (const c of cells) {
      throwIfAborted(ctx);
      const shaft = up(c, -1);
      if (shaft.y !== mm.level + 1 || !isOurs(shaft) || !isAirName(nameAt(shaft)) || !isAirName(nameAt(c))) continue;
      if (mm.trail.some((t) => t.x === shaft.x && t.z === shaft.z)) continue;
      const outOfSight = faceNeighbours(c).some((n) => !isOurs(n) && !isAirName(nameAt(n)) && !blockInSight(bot, n));
      if (!outOfSight) continue;
      // 13b: the shaft's foot only with a floor that holds under it; else the shaft's own cell, the eyes in the hole.
      const stand = holeLookStand(shaft, readCell);
      if (!stand) {
        trail(bot, `a hole an ore left at ${fmt(c)} over a shaft not looked up into: no floor that holds under the shaft's foot ${fmt(up(shaft, -1))} nor under the shaft`);
        continue;
      }
      if (!(await standAt(stand.at, stand.foot ? "under a hole an ore left over a shaft" : "into the shaft under a hole an ore left"))) continue;
      if (stand.foot) mm.ours.add(keyOf(stand.at));
      lookAround(c);
      trail(bot, `a hole an ore left at ${fmt(c)} over a shaft looked up into from ${fmt(stand.at)}${stand.foot ? "" : ` (in the shaft: no floor that holds under its foot ${fmt(up(shaft, -1))})`}`);
    }
  };

  /** The ore seen, taken nearest first with its vein (mc.mine's own dig and walk), then back to the stand. */
  const takeOres = async (stand: Vec3Like): Promise<void> => {
    let tookAny = false;
    const mm = m as StripMemory;
    for (let round = 0; round < 12 && ores.size > 0; round++) {
      throwIfAborted(ctx);
      if (Date.now() > deadline - 4000) break;
      const here = bot.entity.position;
      const next = [...ores.values()].sort((a, b) => Math.hypot(a.at.x + 0.5 - here.x, a.at.y + 0.5 - here.y, a.at.z + 0.5 - here.z) - Math.hypot(b.at.x + 0.5 - here.x, b.at.y + 0.5 - here.y, b.at.z + 0.5 - here.z))[0];
      ores.delete(keyOf(next.at));
      if (nameAt(next.at) !== next.name) continue;
      if (takeRange(next.kind, want, inv()) <= 0) continue;
      // 15b2: a piglin sees the bot: the ore left (gold ore mined in its sight angers it).
      const seen = nether?.refuseOre?.();
      if (seen) {
        left.set(keyOf(next.at), { name: next.name, at: next.at, why: seen });
        break;
      }
      const refused = veinRefusal(bot as never, vec(next.at));
      if (refused) {
        left.set(keyOf(next.at), { name: next.name, at: next.at, why: refused });
        continue;
      }
      const had = inv();
      // The cells round the ore that are rock now: those the ore's digs open become the call's own (no "open space" met there later).
      const box: Vec3Like[] = [];
      for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) for (let dy = -5; dy <= 5; dy++) {
        const p = { x: next.at.x + dx, y: next.at.y + dy, z: next.at.z + dz };
        if (!isAirName(nameAt(p)) && !isOurs(p)) box.push(p);
      }
      const opened = (): Vec3Like[] => {
        const now = box.filter((p) => isAirName(nameAt(p)));
        for (const p of now) m?.ours.add(keyOf(p));
        return now;
      };
      try {
        const r = await mine(ctx, next.at, { vein: true });
        const cells = opened();
        tookAny = true;
        mined[r.mined.name] = (mined[r.mined.name] ?? 0) + 1;
        for (const [name, n] of Object.entries(r.vein?.blocks ?? {})) mined[name] = (mined[name] ?? 0) + n;
        const got = Object.entries(inv()).filter(([k, n]) => n > (had[k] ?? 0)).map(([k, n]) => `${n - (had[k] ?? 0)} ${k}`);
        trail(bot, `mined ${next.name} at ${fmt(next.at)}${r.vein ? ` and ${r.vein.mined} more of its vein (${r.vein.stoppedBecause})` : ""}: ${got.join(", ") || "nothing picked up"}`);
        // What the digs opened, looked at from where the pickup left the bot (the server run: a vein's next block over a
        // shaft's roof was in sight only from the cell under the shaft the pickup walked to).
        for (const c of cells) lookAround(c);
        await lookFromUnder(cells);
        await lookIntoNooks(cells);
      } catch (error) {
        opened();
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        left.set(keyOf(next.at), { name: next.name, at: next.at, why: `${error.code}: ${error.message.slice(0, 100)}` });
        trail(bot, `left ${next.name} at ${fmt(next.at)}: ${error.code}: ${error.message.slice(0, 100)}`);
      }
      // The vein's other blocks dug: gone from the list.
      for (const [k, x] of ores) if (nameAt(x.at) !== x.name) ores.delete(k);
    }
    if (!tookAny) return;
    // Back to the stand, and the tunnel's floor whole again where a dig took it (a player keeps the way back flat).
    await standAt(stand, "back to the strip mine's stand after the ore");
    for (const c of mm.trail.slice(-4)) {
      const under = up(c, -1);
      const here = feetCell();
      if (!isAirName(nameAt(under)) || (here.x === c.x && here.z === c.z)) continue;
      const block = fillerOf(bot);
      if (!block) break;
      await place(ctx, block, under).then(
        () => mm.ours.delete(keyOf(under)),
        (error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
        }
      );
    }
  };

  // ---- lava looked for: the stand one over its top ----

  /** The column to climb in: the tunnel's newest cell two or more off every lava seen at or over its floor. */
  const climbColumn = (minY: number): Vec3Like | null => {
    const mm = m as StripMemory;
    const clear = (c: Vec3Like): boolean => [...mm.lava.values()].every((l) => l.y < minY - 1 || Math.abs(l.x - c.x) + Math.abs(l.z - c.z) >= 2);
    const here = feetCell();
    if (clear(here)) return here;
    for (let i = mm.trail.length - 1; i >= 0; i--) if (clear(mm.trail[i]) && mm.trail[i].y === here.y) return mm.trail[i];
    return null;
  };

  /** Found: the lava's top one under the feet, in sight. */
  const foundAt = (k: Vec3Like, climbed: number): void => {
    const seenNow = lakeTopsInSight();
    found = { at: { ...k }, top: k.y, stand: feetCell(), inSight: seenNow.length, climbed };
    m?.offered.add(keyOf(k));
    note(`lava for the cast at ${fmt(k)} (its top at y ${k.y}), ${seenNow.length} still lava of the lake in sight from ${fmt(found.stand)}, the feet one over it${climbed > 0 ? `, ${climbed} climbed` : ""}`);
  };

  /** The lava seen across open space a dig showed: found (its top under the feet), or the height to climb to (null: none in sight). */
  const lavaAcross = (): { found: Vec3Like } | { climbTo: number; k: Vec3Like } | null => {
    // 10w: a lake's tops only; a fall or a stream across the open space is no lava for the cast.
    const lava = lakeTopsInSight().filter((p) => !m?.offered.has(keyOf(p)));
    if (lava.length === 0) {
      const flowing = fallSaid ? [] : lavaInSight();
      if (flowing.length > 0) {
        fallSaid = true;
        note(`lava in sight at ${fmt(flowing[0])} (${flowing.length} in all): flowing, a lava fall or stream, no lake: not lava for the cast`);
      }
      return null;
    }
    const feet = feetCell().y;
    const top = lava[0];
    if (top.y <= feet - 1) {
      const here = feetCell();
      const nearest = lava.filter((p) => p.y === top.y).sort((a, b) => Math.hypot(a.x - here.x, a.z - here.z) - Math.hypot(b.x - here.x, b.z - here.z))[0];
      return { found: nearest };
    }
    return { climbTo: top.y + 1, k: top };
  };

  /**
   * To one over the lava's top (lava at `first`, at or over the feet's height; its cell's opening sealed already): a
   * climb in a column two off the lava (the cell over the head dug, a jump and a block under the feet), then a doorway
   * toward the lava's column at that height, a cell at a time, its head and then its feet, until a cell shows the lava
   * under it or across open space. "found", or why not.
   */
  const approach = async (first: Vec3Like): Promise<string> => {
    const mm = m as StripMemory;
    let k = first;
    let target = k.y + 1;
    let climbed = 0;
    let doorSteps = 0;
    const col = climbColumn(feetCell().y);
    if (!col) return `no cell of the tunnel two off the lava at ${fmt(k)} to climb in`;
    if (!(await standAt(col, "to the strip mine's climb toward the lava's top"))) return `could not get to ${fmt(col)} to climb`;
    note(`lava at ${fmt(k)} at or over the feet: up to y ${target} in the column ${fmt(col)}, then a doorway toward it`);
    for (let guard = 0; guard < 40; guard++) {
      throwIfAborted(ctx);
      if (Date.now() > deadline - 5000) return "the time ran out on the way up to the lava";
      // Up to the target, in this column.
      while (feetCell().y < target) {
        if (climbed >= CLIMB_MAX) return `the lava's top is more than ${CLIMB_MAX} over the tunnel`;
        const over = up(feetCell(), 2);
        const r = await openCell(over, "climb");
        if (r.state === "blocked") return `the climb is blocked: ${r.why}`;
        if (r.state === "ore") {
          await mine(ctx, over, { vein: false }).catch(() => undefined);
          continue;
        }
        if (r.act.act === "seal" || r.act.act === "climb" || r.act.act === "lake") {
          await seal(over, r.act.why);
          if (r.opening.lava.length > 0) sealed.lava++;
          else sealed.water++;
          return `lava or water over the climb at ${fmt(over)}: sealed (${r.act.why})`;
        }
        if (r.act.act === "space") {
          const across = wantLava ? lavaAcross() : null;
          if (across && "found" in across) {
            foundAt(across.found, climbed);
            return "found";
          }
          if (across && "climbTo" in across) target = Math.max(target, across.climbTo);
        }
        if (!fillerOf(bot)) return "no blocks left to build up on";
        try {
          await pillar(ctx, 1);
        } catch (error) {
          if (!(error instanceof ActionError) || error.code === "aborted") throw error;
          return `the climb failed at y ${feetCell().y}: ${error.message.slice(0, 120)}`;
        }
        climbed++;
        mm.ours.add(keyOf(up(feetCell(), 1)));
      }
      // Toward the lava's column at this height, a doorway at a time.
      const here = feetCell();
      const dx = k.x - here.x;
      const dz = k.z - here.z;
      if (dx === 0 && dz === 0) return `the lava's column reached without the lava under it (at ${fmt(here)})`;
      const way: Dir = Math.abs(dx) >= Math.abs(dz) ? { x: Math.sign(dx), z: 0 } : { x: 0, z: Math.sign(dz) };
      const next = step(here, way);
      const head = up(next);
      let raised = false;
      for (const [c, role] of [[head, "doorHead"], [next, "doorFeet"]] as Array<[Vec3Like, CellRole]>) {
        const r = await openCell(c, role);
        if (r.state === "blocked") return `the doorway is blocked: ${r.why}`;
        if (r.state === "ore") {
          await mine(ctx, c, { vein: true }).catch(() => undefined);
          const again = await openCell(c, role);
          if (again.state !== "open") return `the doorway is blocked at ${fmt(c)}`;
          continue;
        }
        const act = r.act.act;
        if (act === "lake") {
          foundAt(r.opening.lakeLava[0], climbed);
          return "found";
        }
        if (act === "climb" || act === "seal") {
          await seal(c, r.act.why);
          // 10w: higher only toward a lake's lava; a fall or a stream met in the doorway ends the way up.
          if (r.opening.lakeLava.length > 0) {
            sealed.lava++;
            k = r.opening.lakeLava.sort((a, b) => b.y - a.y)[0];
            target = Math.max(target, k.y + 1);
            raised = true;
            break;
          }
          if (r.opening.lava.length > 0) {
            sealed.lava++;
            return `${r.act.why}: sealed`;
          }
          sealed.water++;
          return `water in the doorway at ${fmt(c)}: sealed`;
        }
        if (act === "space") {
          const across = lavaAcross();
          if (across && "found" in across) {
            foundAt(across.found, climbed);
            return "found";
          }
          if (across && "climbTo" in across) {
            target = Math.max(target, across.climbTo);
            k = across.k;
            raised = true;
            break;
          }
        }
      }
      if (raised) {
        // A new top: on up from a column two off every lava seen (here, or back along the doorway).
        const c2 = climbColumn(feetCell().y);
        if (!c2) return `no column two off the lava at ${fmt(k)} to climb on in`;
        if (!(await standAt(c2, "to a column two off the lava"))) return `could not get to ${fmt(c2)}`;
        continue;
      }
      if (++doorSteps > DOOR_MAX) return `the doorway toward the lava at ${fmt(k)} is ${DOOR_MAX} long with no lava under it`;
      // The doorway's floor: the lava under it is the top, one under the feet: found from here.
      if (nameAt(up(next, -1)) === "lava" && isLakeLava(up(next, -1), lavaAt) && blockInSight(bot, up(next, -1))) {
        foundAt(up(next, -1), climbed);
        return "found";
      }
      if (!(await standAt(next, "into the doorway toward the lava"))) return `could not step into the doorway at ${fmt(next)}`;
    }
    return "the way up to the lava took too many steps";
  };

  // ---- acting on what an opened cell showed ----

  type Outcome = "go" | "blocked" | "found" | { stop: string };

  /** The seal, the lake, the climb, the open space, by the answer for an opened cell (main tunnel or shaft). */
  const actOn = async (at: Vec3Like, role: CellRole, r: Extract<Opened, { state: "open" }>): Promise<Outcome> => {
    const mm = m as StripMemory;
    const { act, why } = r.act;
    if (act === "go") return "go";
    if (act === "lake") {
      const k = r.opening.lakeLava[0];
      if (mm.offered.has(keyOf(k))) {
        await seal(at, `${why}; offered for the cast before`);
        sealed.lava++;
        note(`lava under the way at ${fmt(k)} offered for the cast before: sealed, the tunnel turns`);
        return "blocked";
      }
      foundAt(k, 0);
      return "found";
    }
    if (act === "seal") {
      const shut = await seal(at, why);
      if (r.opening.lava.length > 0) sealed.lava++;
      else sealed.water++;
      note(`${why}: ${shut ? `sealed${sealMs !== null ? ` ${sealMs} ms after its dig` : ""}` : "NOT sealed"} at ${fmt(at)} (${role === "shaft" ? "the shaft ends" : "the way ends here"})`);
      if (!shut) await retreat(`${why} not sealed`);
      return "blocked";
    }
    if (act === "climb") {
      const shut = await seal(at, why);
      sealed.lava++;
      if (!shut) {
        await retreat(`${why} not sealed`);
        return "blocked";
      }
      const highest = r.opening.lakeLava.sort((a, b) => b.y - a.y)[0];
      if (mm.offered.has(keyOf(highest))) return "blocked";
      const done = await approach(highest);
      if (done === "found") return "found";
      note(`no stand one over the lava at ${fmt(highest)}: ${done}`);
      // Back down to the tunnel's level: the climb's blocks dug under the feet.
      const level = mm.level;
      if (feetCell().y > level) {
        const col = feetCell();
        try {
          await pillar(ctx, -(col.y - level));
        } catch (error) {
          if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        }
      }
      return "blocked";
    }
    // Open space the call did not dig.
    const space = spaceCount(r.opening.open);
    const kind = spaceKind(space.cells, r.opening.openBelow, role);
    if (wantLava) {
      const across = lavaAcross();
      if (across && "found" in across) {
        foundAt(across.found, 0);
        return "found";
      }
      if (across && "climbTo" in across) {
        await seal(at, `lava across open space, over the feet (its top at y ${across.k.y})`);
        const done = await approach(across.k);
        if (done === "found") return "found";
        note(`no stand one over the lava at ${fmt(across.k)}: ${done}`);
        return "blocked";
      }
    }
    if (kind === "pocket") {
      for (const p of space.list) mm.ours.add(keyOf(p));
      return "go";
    }
    if (kind === "hole") {
      const shut = await seal(up(at, -1), "a hole under the way");
      if (shut) {
        note(`a hole under the way at ${fmt(up(at, -1))}: its floor filled`);
        return "go";
      }
      return "blocked";
    }
    // A cave.
    const kit = caveKitOf(bot);
    const missing = caveKitShort(kit);
    const offeredBefore = mm.cavesOffered.has(keyOf(at)) || space.list.some((p) => mm.cavesOffered.has(keyOf(p)));
    // 15b2: in the Nether open space is everywhere (its caverns): sealed and the tunnel on, as out of full gear, not a stop.
    if (missing.length === 0 && !offeredBefore && !nether) {
      // In full gear the cave goes first (9d): the opening made a doorway (the main tunnel's head cell broke in: its feet
      // cell too, looked at as any opened cell), so that the eyes and the cave's call see more of it than a hole at the
      // eyes' height shows (the server test: the cue saw too little through the one cell to say the cave).
      let door = "";
      if (role === "head") {
        const feet = up(at, -1);
        const r2 = await openCell(feet, "feet");
        if (r2.state === "open" && (r2.act.act === "go" || r2.act.act === "space")) door = `, a doorway dug at ${fmt(feet)}`;
        else if (r2.state === "open") {
          await seal(feet, r2.act.why);
          door = `; its feet cell showed ${r2.act.why}: filled`;
        }
      }
      // Into the doorway, at the cave's mouth: what mc.exploreCave looks from (the server test: from a cell back it saw
      // too little of a cave of 1,500 cells through the doorway to call it one).
      if (role === "head" && door.startsWith(", a doorway")) {
        const feet = up(at, -1);
        if (bot.blockAt(vec(up(feet, -1)))?.boundingBox === "block" && (await standAt(feet, "into the doorway at the cave's mouth"))) {
          mm.trail.push(feet);
          door += ", the bot in it";
        }
      }
      mm.cavesOffered.add(keyOf(at));
      for (const p of space.list) mm.cavesOffered.add(keyOf(p));
      note(`a cave opened at ${fmt(at)} in full gear${door}`);
      return { stop: `a cave opened at ${fmt(at)} (${space.cells}+ open cells beyond the opening${door})` };
    }
    const shut = await seal(at, offeredBefore ? "a cave stopped at before" : "a cave opened, out of full gear");
    sealed.cave++;
    if (!shut) for (const q of [at, ...space.list]) for (const n of faceNeighbours(q)) if (isOurs(n) && isAirName(nameAt(n)) && !toClose.some((c) => keyOf(c) === keyOf(n))) toClose.push(n);
    note(`a cave opened at ${fmt(at)} ${nether ? "(the Nether's open space)" : offeredBefore ? "(stopped at before: mining on)" : `out of full gear (short of ${missing.join(", ")})`}: ${shut ? "the opening filled again" : "nothing to fill its cell against: the tunnel's cells beside it closed once the bot has turned"}, the tunnel goes its own way`);
    return "blocked";
  };

  /** Lava or water not shut: back along the tunnel, away from it. */
  const retreat = async (why: string): Promise<void> => {
    const mm = m as StripMemory;
    const back = mm.trail[Math.max(0, mm.trail.length - 1 - 3)];
    if (!back) return;
    note(`back to ${fmt(back)}: ${why}`);
    await standAt(back, "back from an opening not sealed");
  };

  // ---- the tunnel's steps ----

  /** The shafts at the stand: left and right, each until it is BRANCH_DEPTH deep, an ore, or what its digs show. */
  const digShafts = async (stand: Vec3Like, depth = BRANCH_DEPTH): Promise<Outcome> => {
    const mm = m as StripMemory;
    for (const side of ["left", "right"] as const) {
      for (const c of shaftCells(stand, mm.dir, side, depth)) {
        throwIfAborted(ctx);
        const r = await openCell(c, "shaft");
        if (r.state === "ore") break;
        if (r.state === "blocked") break;
        const out = await actOn(c, "shaft", r);
        if (out === "found" || typeof out === "object") return out;
        if (out === "blocked") break;
      }
      shafts++;
    }
    return "go";
  };

  /** The next step of the main tunnel: its head cell, its feet cell, the floor under it, then the step. */
  const advance = async (): Promise<Outcome | { blockedBy: string }> => {
    const mm = m as StripMemory;
    const stand = feetCell();
    const [head, feet] = nextCells(stand, mm.dir);
    for (const [c, role] of [[head, "head"], [feet, "feet"]] as Array<[Vec3Like, CellRole]>) {
      let r = await openCell(c, role);
      if (r.state === "ore") {
        // An ore in the way: taken with its vein, then the cell again.
        const name = r.name;
        ores.set(keyOf(c), { at: c, name, kind: oreOf(name) as OreKind });
        await takeOres(stand);
        if (nameAt(c) === name) {
          left.set(keyOf(c), { name, at: c, why: "in the way and not taken" });
          return { blockedBy: `${name} in the way at ${fmt(c)} not taken` };
        }
        r = await openCell(c, role);
      }
      if (r.state === "ore") return { blockedBy: `${r.name} in the way at ${fmt(c)}` };
      if (r.state === "blocked") return { blockedBy: r.why };
      const out = await actOn(c, role, r);
      if (out === "found" || typeof out === "object") return out;
      if (out === "blocked") return { blockedBy: r.act.why || `the way at ${fmt(c)}` };
    }
    // The floor under the next cell: nothing to stand on is a hole (filled in actOn); still open (a fill failed): no step.
    // The floor under the next cell gone (an ore's dig took it: the first server run's floor vein): filled, as a player
    // does; a hole a fill does not shut ends the way.
    const floor = up(feet, -1);
    if (isAirName(nameAt(floor))) {
      const shut = await seal(floor, "the floor under the next cell gone");
      if (!shut || isAirName(nameAt(floor))) return { blockedBy: `no floor under ${fmt(feet)}` };
      note(`the floor under ${fmt(feet)} filled (an ore's dig had taken it)`);
    }
    if (!(await standAt(feet, "the strip mine's step"))) return { blockedBy: `the step to ${fmt(feet)} did not happen` };
    mm.trail.push(feet);
    if (mm.trail.length > 4000) mm.trail.splice(0, mm.trail.length - 4000);
    length++;
    mm.sinceShafts++;
    // A torch now and then, when torches are carried (none crafted for it).
    if (++torchesAt >= TORCH_EVERY && inventoryCount(bot, "torch") > 0) {
      torchesAt = 0;
      const behind = step(feet, backOf(mm.dir));
      if (isAirName(nameAt(behind))) await place(ctx, "torch", behind).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      });
    }
    return "go";
  };

  /** The way blocked: two back and 90 degrees, the other side, then further back; "turned", or the stop. */
  const turnFrom = async (why: string): Promise<"turned" | { stop: string }> => {
    const mm = m as StripMemory;
    const blockedDir = mm.dir;
    mm.blocked.add(`${keyOf(feetCell())} ${compassOf(blockedDir)}`);
    const lead = wantLava ? heardSounds(bot, 10_000).filter((h) => h.what === "lava").map((h) => dirOfWords(h.direction)).find((d): d is Dir => !!d) : null;
    const oursAhead = (from: Vec3Like) => (w: Dir): number => {
      let n = 0;
      for (let k = 1; k <= 8; k++) if (isOurs(step(from, w, k))) n++;
      return n;
    };
    const lavaSeen = (p: Vec3Like): boolean => mm.lava.has(keyOf(p));
    // The spots to turn from: TURN_BACK back along the tunnel, then BACK_STEP further each time.
    let index = Math.max(0, mm.trail.length - 1 - TURN_BACK);
    for (let attempt = 0; attempt < DEAD_ENDS && index >= 0; attempt++) {
      const spot = mm.trail[index];
      // The way the tunnel ran at that spot: from the cell before it.
      const prev = mm.trail[index - 1];
      const along: Dir = prev && (prev.x !== spot.x || prev.z !== spot.z) ? { x: Math.sign(spot.x - prev.x), z: Math.sign(spot.z - prev.z) } : blockedDir;
      const tried: Dir[] = [along, backOf(along)].concat([...COMPASS_LIST].filter((w) => mm.blocked.has(`${keyOf(spot)} ${compassOf(w)}`)));
      const ways = turnWays(along, spot, tried, lavaSeen, oursAhead(spot), turns, lead);
      for (const w of ways) {
        mm.blocked.add(`${keyOf(spot)} ${compassOf(w)}`);
        if (!(await standAt(spot, "back to turn the strip mine"))) continue;
        // The way into a cave whose opening could not be filled: the tunnel's own cells beside it, from here.
        for (const c of toClose.splice(0)) {
          const f = feetCell();
          if ((c.x === f.x && c.z === f.z && (c.y === f.y || c.y === f.y + 1)) || !isAirName(nameAt(c))) continue;
          if (await seal(c, "the way into a cave")) note(`the way into the cave closed at ${fmt(c)}`);
        }
        // Cut the trail back to the spot (the way back runs through it), and on from there.
        mm.trail.splice(index + 1);
        mm.dir = w;
        mm.sinceShafts = 0;
        turns++;
        if (attempt > 0) backs++;
        note(`${why}: the tunnel turns ${compassOf(w)} at ${fmt(spot)}${attempt > 0 ? ` (${attempt} spot${attempt === 1 ? "" : "s"} further back)` : ""}`);
        return "turned";
      }
      index -= BACK_STEP;
    }
    mm.deadEnds++;
    return { stop: `a dead end: ${why}, and no way on to either side from ${DEAD_ENDS} spots back along the tunnel` };
  };

  /** A cell of the call's own shafts within reach (the head's row, rock under it, off the main tunnel) with the carried table set in it; null when none. */
  const tableIntoShaft = async (): Promise<Vec3Like | null> => {
    const mm = m as StripMemory;
    if (inventoryCount(bot, "crafting_table") === 0) return null;
    const here = feetCell();
    const onWay = new Set(mm.trail.map((t) => keyOf(up(t))));
    const cells: Vec3Like[] = [];
    const gather = (): void => {
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
        const c = { x: here.x + dx, y: here.y + 1, z: here.z + dz };
        if (!isOurs(c) || onWay.has(keyOf(c)) || !isAirName(nameAt(c)) || bot.blockAt(vec(up(c, -1)))?.boundingBox !== "block") continue;
        cells.push(c);
      }
    };
    gather();
    // strip1: no shafts dug (lava alone looked for): a niche of one cell beside the stand, left and right, as a shaft's
    // first cell (what its dig shows answered the same way).
    if (cells.length === 0 && !shaftsOn) {
      const out = await digShafts(here, 1);
      if (out !== "go") note(`the niche for the table beside ${fmt(here)}: ${out === "found" ? "lava for the cast found" : typeof out === "object" ? out.stop : "blocked"}`);
      else gather();
    }
    cells.sort((a, b) => Math.abs(a.x - here.x) + Math.abs(a.z - here.z) - (Math.abs(b.x - here.x) + Math.abs(b.z - here.z)));
    for (const c of cells.slice(0, 3)) {
      try {
        await place(ctx, "crafting_table", c);
        mm.ours.delete(keyOf(c));
        return c;
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      }
    }
    return null;
  };

  // ---- the checks before each step ----

  const checks = async (): Promise<{ stop: string } | { turn: string } | null> => {
    const mm = m as StripMemory;
    const stop = (s: string): { stop: string } => ({ stop: s });
    if (Date.now() >= deadline - 3000) return stop("time");
    if (shortOf(inv(), !!found).length === 0) return stop("found: all of it is carried");
    // 15b2: no gold ore mined in a piglin's sight (netherGold.ts): the call stops while one sees the bot.
    const refused = nether?.refuseOre?.();
    if (refused) return stop(refused);
    if (bot.health <= LOW_HEALTH) return stop(`low health (${Math.round(bot.health)}): it stopped mining`);
    const attacked = attackedWhy(bot, started, new Vec3(mm.dir.x, 0, mm.dir.z));
    if (attacked) return stop(attacked);
    if (bot.food <= 6 && !bot.inventory.items().some((i) => FOOD.test(i.name))) return stop("no food: the hunger bar is low and no food is carried");
    // throw2 (makeRoom.ts throwBack): what came back of the body's throws out again at once; makeRoomKnobs.stripAway: every throw of
    // the room away from the tunnel ahead, where the next steps go (before, the room named nothing here: the most open way).
    const ahead = makeRoomKnobs.stripAway
      ? [1, 2, 3].map((n) => {
          const c = step(feetCell(), mm.dir, n);
          return { x: c.x + 0.5, y: c.y, z: c.z + 0.5 };
        })
      : [];
    if (backPending(bot)) await throwBack(ctx, { away: ahead });
    if (freeSlots(bot) <= ROOM_RESERVE) await makeRoom(ctx, { away: ahead });
    if (freeSlots(bot) <= 1 && !nether?.fullOk?.()) return stop("the inventory is full");
    if (pickaxeUses(bot) <= PICKAXE_RESERVE) {
      // A stone one (9f's making) of the stone the tunnel gave, else stopped: the way back needs one.
      const carried = { ...carriedNow(bot), iron_ingot: 0 };
      let plan = pickaxeNowPlan(carried).plan;
      let failedWhy = "";
      if (plan && plan.item === "stone_pickaxe") {
        // The carried table set into one of the call's own shafts (a dead end off the way; crafting.ts finds no spot in a
        // tunnel one wide: the server run's "no spot beside the bot ... that leaves the way open"), taken back after.
        const tableAt = plan.table === "carried" ? await tableIntoShaft() : null;
        if (tableAt) plan = pickaxeNowPlan(carried, { tableNear: true }).plan ?? plan;
        try {
          tellPickaxe(ctx, `mc.stripMine: the pickaxes worn down to ${pickaxeUses(bot)} uses, ${await makePickaxe(ctx, plan)}${tableAt ? ` (the table set into the shaft at ${fmt(tableAt)})` : ""}`);
        } catch (error) {
          if (ctx.signal.aborted) throw error;
          failedWhy = `the making failed: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`;
          note(`a stone pickaxe for the worn ones: ${failedWhy}`);
        } finally {
          if (tableAt && nameAt(tableAt) === "crafting_table") {
            await mine(ctx, tableAt, { vein: false }).then(
              () => mm.ours.add(keyOf(tableAt)),
              (error: unknown) => {
                if (error instanceof ActionError && error.code === "aborted") throw error;
                note(`the table at ${fmt(tableAt)} not taken back: ${error instanceof Error ? error.message.slice(0, 100) : String(error)}`);
              }
            );
          }
        }
      }
      if (pickaxeUses(bot) <= PICKAXE_RESERVE) return stop(`the pickaxes are worn: ${pickaxeUses(bot)} uses left on those carried, and none made (${failedWhy || pickaxeNowPlan(carried).why})`);
    }
    // Lava beside the bot (an opening not shut, a flow from elsewhere into the tunnel): back away from it, the way turns.
    const here = feetCell();
    for (const c of [here, up(here)]) {
      for (const n of faceNeighbours(c)) {
        if (nameAt(n) !== "lava") continue;
        mm.lava.set(keyOf(n), n);
        await retreat(`lava at ${fmt(n)} beside the bot`);
        return { turn: `lava at ${fmt(n)} beside the bot` };
      }
    }
    // 15k: an ancient city's zone ahead, or deeper into it from inside (bastion.ts cityAhead): the way turns.
    const city = cityAhead(bot, here, mm.dir, CITY_AHEAD);
    if (city) return { turn: `the ancient city's zone about (${city.x}, ${city.z}) ahead` };
    // nest1 (nest.ts): nor into the reach of a nest of cave spider spawners.
    const nest = stepIntoNest(bot, here, nextCells(here, mm.dir)[1]);
    if (nest) return { turn: `${nest.text} ahead` };
    // Back on the tunnel's newest cell when an ore's walk or a reflex left the bot elsewhere.
    const last = mm.trail[mm.trail.length - 1];
    if (last && (here.x !== last.x || here.y !== last.y || here.z !== last.z) && !(await standAt(last, "back onto the strip mine's tunnel"))) {
      if (!(await standAt(last, "back onto the strip mine's tunnel"))) return stop(`off the tunnel at ${fmt(feetCell())}: no way back onto its cell ${fmt(last)}`);
    }
    return null;
  };

  // ---- 16p: the stair in legs, and started again a few blocks on ----

  /** 16p: before a leg of the stair, a stone pickaxe for the worn ones (the tunnel's check, 9f's making) while one still digs; why none was made, or null. */
  const pickaxeForStair = async (): Promise<string | null> => {
    if (pickaxeUses(bot) > PICKAXE_RESERVE) return null;
    const carried = { ...carriedNow(bot), iron_ingot: 0 };
    const planned = pickaxeNowPlan(carried);
    if (!planned.plan || planned.plan.item !== "stone_pickaxe") return `none made (${planned.why})`;
    try {
      tellPickaxe(ctx, `mc.stripMine's stair: the pickaxes worn down to ${pickaxeUses(bot)} uses, ${await makePickaxe(ctx, planned.plan)}`);
      return null;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      return `the making failed: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`;
    }
  };

  /** 16p: the body's two cells open (no block, no liquid) and a floor that holds under them (stripPlan.ts floorHolds). */
  const bodyOpen = (p: Vec3Like): boolean => [p, up(p)].every((c) => {
    const b = bot.blockAt(vec(c));
    return !!b && b.boundingBox === "empty" && b.name !== "water" && b.name !== "lava" && b.name !== "bubble_column";
  });
  const standable = (p: Vec3Like): boolean => bodyOpen(p) && floorHolds(up(p, -1), readCell);

  /**
   * 16p: the stands the bot can walk to from where it stands (steps of one up or down, drops of up to 3), within RESTART_LOOK,
   * with the walk's length: its own stair's steps (`own`) and, in the vanilla profile, those whose floor is in sight.
   */
  const standsAround = (own: ReadonlySet<string>): StandCandidate[] => {
    const sightOnly = inSightOnly(perceptionOf(bot));
    const from = feetCell();
    const out: StandCandidate[] = [];
    const walks = new Map<string, number>([[keyOf(from), 0]]);
    const queue: Vec3Like[] = [from];
    for (let i = 0; i < queue.length && walks.size < 4000; i++) {
      const c = queue[i];
      const walk = walks.get(keyOf(c)) as number;
      if (own.has(keyOf(c)) || !sightOnly || blockInSight(bot, up(c, -1))) out.push({ at: c, walk });
      for (const w of COMPASS_LIST) {
        const h = step(c, w);
        if (Math.abs(h.x - from.x) > RESTART_LOOK || Math.abs(h.z - from.z) > RESTART_LOOK) continue;
        for (const dy of [0, 1, -1, -2, -3]) {
          if (dy === 1 && !bodyOpen(up(c, 1))) continue;
          if (dy < 0 && !bodyOpen(h)) break;
          const n = up(h, dy);
          if (!standable(n)) continue;
          if (!walks.has(keyOf(n))) {
            walks.set(keyOf(n), walk + 1);
            queue.push(n);
          }
          break;
        }
      }
    }
    return out;
  };

  /**
   * 16p: the stand a few blocks on to start the stair again from (stripPlan.ts restartStand: the n-th n x RESTART_AWAY from
   * `stop` and every stop before, the nearest walk; no perch, a floor that holds, over the level), walked to,
   * and the ways from it away from the stops (restartWays); with none round the bot, from the stair's top (`own[0]`, where
   * the call began) after a walk up there. Or why none.
   */
  const newStairStart = async (stop: Vec3Like, earlier: readonly Vec3Like[], n: number, own: readonly Vec3Like[]): Promise<{ at: Vec3Like; ways: Direction[]; walked: number } | { none: string }> => {
    const ownKeys = new Set(own.map(keyOf));
    // nest1 (nest.ts): nor over the reach of a nest of cave spider spawners.
    const fit = (p: Vec3Like): boolean => p.y > level0 + LEVEL_SLACK && standable(p) && perchOverFall(bot, vec(p)) === null && columnClearOfNests(bot, p);
    const failed = new Set<string>();
    let lastWhy = "";
    for (let pass = 0; pass < 2; pass++) {
      const cands = standsAround(ownKeys);
      for (let attempt = 0; attempt < 3; attempt++) {
        const pick = restartStand(cands.filter((c) => !failed.has(keyOf(c.at))), stop, earlier, n, fit);
        if (!pick) break;
        failed.add(keyOf(pick.at));
        try {
          await goTo(ctx, pick.at, { range: 0, timeoutMs: 10_000 + 1_000 * pick.walk, bridges: false, boat: false });
        } catch (error) {
          if (!(error instanceof ActionError) || error.code === "aborted") throw error;
          lastWhy = `; the walk to ${fmt(pick.at)} failed (${error.code}: ${error.message.slice(0, 100)})`;
          continue;
        }
        const here = feetCell();
        const cameBy = (c: Vec3): boolean => ownKeys.has(keyOf(c));
        const backUnder = (w: Dir): boolean => wayBackUnder((p) => bot.blockAt(p)?.name, vec(here), new Vec3(w.x, 0, w.z), cameBy) !== null;
        return { at: here, ways: restartWays(here, [...earlier, stop], backUnder).map(compassOf), walked: pick.walk };
      }
      const top = own[0];
      if (pass > 0 || !top || keyOf(feetCell()) === keyOf(top)) break;
      try {
        await goTo(ctx, top, { range: 0, timeoutMs: 10_000 + 1_000 * own.length, bridges: false, boat: false });
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        lastWhy += `; the walk back up to the stair's top ${fmt(top)} failed (${error.code}: ${error.message.slice(0, 100)})`;
        break;
      }
    }
    return { none: `no stand on solid ground ${RESTART_AWAY * n} or more blocks from ${fmt(stop)} to walk to${lastWhy}` };
  };

  /**
   * 16p: the stair to the level: digDown's, in legs of STAIR_LEG steps with the worn pickaxes' making between them
   * (stairRestartKnobs.pickaxe), and at water round its step, an open cave under its next step (out of full gear) or a
   * perch, started again a few blocks on (stairRestartKnobs.restart; STAIR_RESTARTS at most, within the call's time).
   * digDown's last result (or what it threw, thrown on), the steps of all legs, the new starts in words.
   */
  const stairDown = async (dir0: Dir | null, own: Vec3Like[]): Promise<{ r: DigDownResult; steps: number; restarts: string[] }> => {
    let direction: Direction | undefined = dir0 ? compassOf(dir0) : undefined;
    let ways: Direction[] | undefined;
    let steps = 0;
    let digAgain = 0;
    const restarts: string[] = [];
    const stops: Vec3Like[] = [];
    const legSteps = stairRestartKnobs.pickaxe ? STAIR_LEG : 400;
    for (;;) {
      throwIfAborted(ctx);
      if (stairRestartKnobs.pickaxe) {
        const none = await pickaxeForStair();
        if (none) note(`a stone pickaxe for the worn ones before the stair's next steps: ${none}`);
      }
      let r: DigDownResult | null = null;
      let thrown: ActionError | null = null;
      try {
        r = await digDown(ctx, level0, { maxSteps: legSteps, ...(direction ? { direction } : ways && ways.length > 0 ? { ways } : {}) });
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        thrown = error;
      }
      if (r) {
        steps += r.steps;
        direction = r.direction;
        ways = undefined;
        if (r.reached) return { r, steps, restarts };
        if (legSteps < 400 && r.stoppedBecause === `the step limit of ${legSteps}`) {
          if (Date.now() >= deadline - 3000) return { r: { ...r, stoppedBecause: "the call's time ran out on the way down" }, steps, restarts };
          continue;
        }
      }
      // A dig the server did not finish (z16f-s7 at 32.6 min, "digging stone did not finish within 6 s": the pickaxe broke on
      // the dig before, the next began with it still in hand): dug again from where the bot stands, as the tunnel's digCell does.
      if (thrown && stairRestartKnobs.restart && thrown.code === "timeout" && /^digging /.test(thrown.message) && digAgain < 2) {
        digAgain++;
        note(`a dig of the stair did not finish (${thrown.message}): again from ${fmt(feetCell())}`);
        await sleep(ctx, 300);
        continue;
      }
      const why = restartWhy({ stoppedBecause: r?.stoppedBecause, tried: r?.tried, cave: !!r?.cave, ...(thrown ? { error: { code: thrown.code, message: thrown.message } } : {}) });
      // 10d's tunnel at the cave's height within LEVEL_SLACK of the level stays the caller's.
      const nearLevel = !!r?.cave?.shut && feetCell().y <= level0 + LEVEL_SLACK;
      const done = (): { r: DigDownResult; steps: number; restarts: string[] } => {
        if (thrown) throw thrown;
        return { r: r as DigDownResult, steps, restarts };
      };
      if (!stairRestartKnobs.restart || !why || nearLevel) return done();
      const stop = feetCell();
      const head = `the stair stopped at y ${stop.y} at ${fmt(stop)} (${RESTART_WORDS[why]})`;
      if (restarts.length >= STAIR_RESTARTS) {
        note(`${head}: started again ${restarts.length} times already, no more`);
        return done();
      }
      if (Date.now() >= deadline - 30_000) {
        note(`${head}: too little of the call's time left to start it again`);
        return done();
      }
      const start = await newStairStart(stop, stops, restarts.length + 1, own);
      stops.push(stop);
      if ("none" in start) {
        note(`${head}: ${start.none}`);
        if (thrown) throw new ActionError(thrown.code, `${thrown.message}; ${start.none}`, thrown.data);
        return { r: { ...(r as DigDownResult), stoppedBecause: `${(r as DigDownResult).stoppedBecause ?? "no step"}; ${start.none}` }, steps, restarts };
      }
      const words = `${head}: started again (${restarts.length + 1} of ${STAIR_RESTARTS}) ${Math.round(Math.hypot(start.at.x - stop.x, start.at.z - stop.z))} blocks from it, at ${fmt(start.at)} after a walk of ${start.walked}${start.ways.length > 0 ? `, the ways ${start.ways.join(", ")} first` : ""}`;
      restarts.push(words);
      note(words);
      direction = undefined;
      ways = start.ways;
      digAgain = 0;
    }
  };

  try {
    // ---- 1. to the level ----
    if (goOn && mem) {
      m = mem;
      const lastC = m.trail[m.trail.length - 1];
      if (!(await standAt(lastC, "back into the strip mine's tunnel"))) {
        m.trail.push(feetCell());
      }
      note(`on in the tunnel of before at ${fmt(feetCell())}, ${compassOf(m.dir)}`);
    } else {
      const top = { x: Math.round(bot.entity.position.x * 10) / 10, y: Math.round(bot.entity.position.y * 10) / 10, z: Math.round(bot.entity.position.z * 10) / 10 };
      const stairCells = new Set<string>();
      // 9p: held from the tunnel of before: the new one's way away from what is known at its end (the given way unless
      // that is toward them), into rock (its own tunnel and open space ahead cost a way its score).
      let away: Dir | null = null;
      if (held && mem) {
        const from = feetCell();
        const openAhead = (w: Dir): number => {
          let n = 0;
          for (let k = 1; k <= AWAY_OPEN_LOOK; k++) if (isAirName(nameAt(step(from, w, k)))) n++;
          return n;
        };
        const ways = awayWays(from, held.from, openAhead, (p) => mem.lava.has(keyOf(p)));
        away = o.direction && ways.some((w) => w.x === o.direction?.x && w.z === o.direction?.z) ? o.direction : (ways[0] ?? null);
      }
      let dir: Dir | null = away ?? o.direction;
      const feet0 = feetCell().y;
      if (feet0 > level0 + LEVEL_SLACK) {
        // The stair (mc.digDown's): its cells kept as the call's own, the way back; 16p: its feet's cells in order (own stands
        // for a new start a few blocks on).
        const stairFeet: Vec3Like[] = [];
        const sample = (): void => {
          const f = feetCell();
          for (let dy = 0; dy <= 2; dy++) stairCells.add(keyOf(up(f, dy)));
          const last = stairFeet[stairFeet.length - 1];
          if (!last || keyOf(last) !== keyOf(f)) stairFeet.push(f);
        };
        const timer = setInterval(sample, 100);
        sample();
        try {
          const legs = stairRestartKnobs.restart || stairRestartKnobs.pickaxe;
          const s = legs ? await stairDown(dir, stairFeet) : { r: await digDown(ctx, level0, { maxSteps: 400, ...(dir ? { direction: compassOf(dir) } : {}) }), steps: 0, restarts: [] as string[] };
          const r = s.r;
          descended = { from: feet0, to: feetCell().y, steps: legs ? s.steps : r.steps, ...(s.restarts.length > 0 ? { restarts: s.restarts.length } : {}) };
          sample();
          // 10d (z10b-s2): the stair's step refused at an open cave out of full gear, its opening filled again (digDown),
          // within LEVEL_SLACK of the level: the tunnel at this height, as a call from here would dig it (the run's model
          // dug its own stair on down through the opening into the cave instead).
          const caveStop = !r.reached && r.cave?.shut === true && feetCell().y <= level0 + LEVEL_SLACK ? r.cave : null;
          if (!r.reached && !caveStop) {
            clearInterval(timer);
            return result(`the stair down stopped at y ${feetCell().y} (the level is ${level0}): ${r.stoppedBecause ?? "no step"}${s.restarts.length > 0 ? ` (started again ${s.restarts.length} time${s.restarts.length === 1 ? "" : "s"} a few blocks on before: see met)` : ""}`);
          }
          if (caveStop) {
            // The step's cells left open are the call's own dig (shut off from the cave), not open space it met.
            for (const c of caveStop.open) stairCells.add(keyOf(c));
            note(`the stair stopped at y ${feetCell().y} over an open cave at ${fmt(caveStop.at)} (out of full gear: ${caveStop.filled.length > 0 ? `the step's opening filled again at ${caveStop.filled.map(fmt).join(", ")}` : "none of the step's cells opens into it"}), within ${LEVEL_SLACK} of the level ${level0}: the tunnel at y ${feetCell().y}`);
          }
          dir = dir ?? COMPASS[r.direction];
        } finally {
          clearInterval(timer);
        }
      } else if (feet0 < level0 - LEVEL_SLACK) {
        const p = bot.entity.position;
        try {
          await goTo(ctx, { x: Math.floor(p.x), y: level0, z: Math.floor(p.z) }, { range: 1, timeoutMs: 90_000 });
        } catch (error) {
          if (!(error instanceof ActionError) || error.code === "aborted") throw error;
          return result(`the stair up to the level y ${level0} failed: ${error.message.slice(0, 160)}`);
        }
      }
      const lead = wantLava ? heardSounds(bot, 10_000).filter((h) => h.what === "lava").map((h) => dirOfWords(h.direction)).find((d): d is Dir => !!d) : null;
      // 9p: a new tunnel held from the tunnel of before keeps what it knew (its cells its own: no cave to the new one; the
      // lava and the spots seen) and, with no stair of its own, the way back of before.
      const kept = held ? mem : undefined;
      m = {
        dimension,
        level: feetCell().y,
        top: kept && !descended ? kept.top : top,
        dir: dir ?? lead ?? facingDir(bot.entity.yaw),
        trail: [feetCell()],
        sinceShafts: BRANCH_EVERY,
        ours: new Set([...(kept?.ours ?? []), ...stairCells]),
        lava: new Map(kept?.lava ?? []),
        seen: new Set(kept?.seen ?? []),
        blocked: new Set(kept?.blocked ?? []),
        offered: mem?.offered ?? new Set(),
        cavesOffered: mem?.cavesOffered ?? new Set(),
        deadEnds: 0
      };
      memories.set(bot, m);
      // The space round the start (the stair's foot, a room it stands in) is its own.
      const f = feetCell();
      const start = spaceCount([f, up(f)], START_SPACE);
      if (start.cells < START_SPACE) for (const p of start.list) m.ours.add(keyOf(p));
      m.ours.add(keyOf(f));
      m.ours.add(keyOf(up(f)));
      const stairWords = descended ? ` (a stair down from y ${descended.from})` : "";
      if (held && lastCell) note(`not on in the tunnel of before at ${fmt(lastCell)}: ${held.why}; a new tunnel from ${fmt(f)}, ${compassOf(m.dir)}, away from them${stairWords}`);
      else note(`a strip mine at y ${m.level} from ${fmt(f)}, ${compassOf(m.dir)}${stairWords}`);
    }
    const mm = m as StripMemory;
    seenAtStart = mm.seen.size;

    // ---- 2. the tunnel ----
    for (let round = 0; round < 2000; round++) {
      await sleep(ctx, 10);
      throwIfAborted(ctx);
      const check = await checks();
      if (check && "stop" in check) return result(check.stop);
      if (check && "turn" in check) {
        const t = await turnFrom(check.turn);
        if (t !== "turned") return result(t.stop);
        continue;
      }
      const stand = feetCell();
      if (shaftsOn && shaftsHere(mm.sinceShafts)) {
        const out = await digShafts(stand);
        mm.sinceShafts = 0;
        if (out === "found") break;
        if (typeof out === "object") return result(out.stop);
        await takeOres(stand);
        if (shortOf(inv(), !!found).length === 0) return result("found: all of it is carried");
      }
      const step1 = await advance();
      if (step1 === "found") break;
      if (typeof step1 === "object" && "stop" in step1) return result(step1.stop);
      if (typeof step1 === "object" && "blockedBy" in step1) {
        const t = await turnFrom(step1.blockedBy);
        if (t !== "turned") return result(t.stop);
        continue;
      }
      // Ore the step showed in the main tunnel's walls: taken now.
      if (ores.size > 0) await takeOres(feetCell());
    }
    if (!found) return result("the call's step limit");
    // ---- 3. lava found: cast there (asked), else said ----
    const f = found as NonNullable<typeof found>;
    if (o.cast) castResult = await castFor(ctx, deadline);
    return result(`found: lava for the cast at ${fmt(f.at)}, the feet one over its top`);
  } finally {
    bot.removeListener("health", onHealth);
  }
}

/** With cast: true, lava found: mc.castPortal() from here when the cast's kit is carried and 200 s of the call are left, else why not. */
async function castFor(ctx: ActionContext, deadline: number): Promise<CastPortalResult | { notCast: string }> {
  const missing = castMissing(ctx.bot);
  const leftS = Math.floor((deadline - Date.now()) / 1000);
  if (missing.length > 0) return { notCast: `the cast needs ${missing.join(", ")}` };
  if (leftS < 200) return { notCast: `only ${leftS} s of the call left (the cast takes up to 480): call mc.castPortal() here` };
  try {
    return await castPortal(ctx, { maxSeconds: leftS });
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    return { notCast: `${error.code}: ${error.message.slice(0, 200)}` };
  }
}

/**
 * 11z: lava the only want and a lake kept for the cast (lakeKnown): the call's result at once, nothing dug; with
 * cast: true the cast made from here (mc.castPortal goes to that lake itself).
 */
async function lakeMetResult(ctx: ActionContext, offer: LakeOffer, o: ReturnType<typeof stripOptions>): Promise<StripMineResult> {
  const { bot } = ctx;
  const started = Date.now();
  const before = countInventory(bot.inventory.slots);
  const health0 = bot.health;
  const words = lakeKnownWords(bot, offer.lake);
  trail(bot, words.found);
  const cast = o.cast ? await castFor(ctx, started + o.maxSeconds * 1000) : undefined;
  const lit = !!cast && "lit" in cast && cast.lit === true;
  const got: Record<string, number> = {};
  for (const [k, n] of Object.entries(countInventory(bot.inventory.slots))) if (n > (before[k] ?? 0)) got[k] = n - (before[k] ?? 0);
  const p = bot.entity.position;
  const feet = { x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) };
  return {
    stoppedBecause: words.found,
    next: lit ? "the portal is lit: on with the plan (mc.enterPortal() at it)" : words.next,
    short: [],
    got,
    mined: {},
    dug: 0,
    seen: 0,
    tunnel: { length: 0, shafts: 0, turns: 0, backs: 0, direction: compassOf(facingDir(bot.entity.yaw)), level: feet.y },
    lakeKnown: words.known,
    ...(cast ? { cast } : {}),
    wayBack: { to: feet, blocks: 0 },
    seconds: Math.round((Date.now() - started) / 100) / 10,
    health: { start: Math.round(health0 * 10) / 10, lowest: Math.round(Math.min(health0, bot.health) * 10) / 10, end: Math.round(bot.health * 10) / 10 },
    position: roundPos(bot.entity.position)
  };
}

const COMPASS_LIST: readonly Dir[] = [COMPASS.north, COMPASS.east, COMPASS.south, COMPASS.west];
