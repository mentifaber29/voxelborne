// Round 9l, the deaths of z9c-s1 and z9f-s6 (line e181d7a, 14.3 and 15.2 min, "shot by Skeleton", "shot by Parched"):
// both runs began in a desert with nothing, no tree in sight; the bare night came on the sand, and 7y's shelter
// (respawnNight.ts bareNightIn) had none to give there. The roofed hole needs a block over the head that does not fall,
// and a desert's hand digs give only sand; the pillar of the sand carried (z9c: 4) kept the husks off but stood in a
// parched's sight ("left the hold: a skeleton 13 blocks away sees it on top"), and with nothing carried (z9f) there was
// no pillar either. Then the flights from 10, the model's walks cut every 0.5 to 3.7 s, two to four parched shooting at
// the open runs until the health was gone. The night came with no mob near in both: z9c had 43 s of night with none
// within 16, z9f about two minutes on land.
//
// The ground at the places (the same seed on every pool server, read on server 1, 9l's probe): the desert is sand 3 to 5
// deep over sandstone 6 to 11 deep; the badlands one red sand over terracotta. Sand roofs nothing at all: a block of it
// over the head has the head's cell under it, air, so it falls through the bot to its feet (a falling block collides
// with blocks only). What a player does there: down through the sand into the sandstone, and sideways under it, so that
// the sandstone is the roof; the way in is filled with a sand block that rests on the shaft's own floor.
//
//        y   surface   . C .            C: the shaft, dug down through the falling blocks (s of them) and three of the
//            sand      # C #               layer under them (S, S-1, S-2); the bot stands on its floor (S-3).
//        S   sandstone # C P#  <- roof  P: the pocket beside it, two cells (S-1, S-2) under the layer's own block at S,
//        S-1           # X P               walked into from the shaft's bottom (a bot 1.8 high does not drop sideways
//        S-2           # X P               under a roof: the shaft goes as deep as the pocket).
//        S-3           # # #            X: the plug, two carried or dug blocks put into the shaft's cells beside the
//                                          pocket, the lower on the shaft's floor, the upper on it: no falling there.
//
// The pocket's two cells are walled by the layer on every side but the plug's, roofed by the layer, floored by it: sealed
// (reflexes.ts sealedIn), out of every mob's reach and sight. Five digs of the layer by hand: sandstone 4 s each,
// terracotta 6.25 s (the game's hand time, hardness x 5 where the block wants a tool), so about 22 s in a desert.
//
// When: before the mobs are on the bot. A mob that does not see the bot does not take it as its target, and one that
// has it as a target lets it go 3 s after it last saw it (the game's unseen memory, 60 ticks) and stops its walk. The
// bot is out of sight from afar once its eyes are under the ground (after the shaft's first two digs); so the pocket is
// begun only with no mob that walks down a one-wide shaft within the way such a mob covers in that time and the 3 s
// (pocketLead). At night at the surface with nothing, ground that roofs no hole, none within that: at once (reflexes.ts,
// the early dig-in), not when the first mob is within 16. Held until the day (the bare night's hold, 7y: the owner's
// fresh-start exception), then out: the plug dug, up the shaft on a pillar of what it carries, the falling blocks too.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { place } from "./blocks";
import { guarded, sleep, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { runGoal, stopNavigation } from "./nav";
import { nearbyEntities } from "./observe";
import { PILLAR_BLOCKS, pillar, preferPillarBlock } from "./pillar";

/** What a bot stands in (the hole's column and the pocket's): air, low plants, snow (7y's, respawnNight.ts). */
export const HOLE_OPEN = new Set(["air", "cave_air", "short_grass", "tall_grass", "fern", "large_fern", "leaf_litter", "short_dry_grass", "tall_dry_grass", "dead_bush", "snow", "sweet_berry_bush", "dandelion", "poppy"]);
/** Fluids and what stands in water (7y's, respawnNight.ts). */
export const FLUID_CELLS = /^(water|lava|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)$/;
/** What falls when nothing holds it up: dug by hand and kept (a pillar's block, the plug), never a roof. */
export const FALLING = new Set(["sand", "red_sand", "gravel"]);
/** A block of the layer the hand digs in at most this long (sandstone 4 s, terracotta 6.25 s; stone, 7.5 s, is not one). */
export const POCKET_DIG_MAX_MS = 6500;
/** The pocket's digs in all at most this long (the badlands' red sand and five terracotta: about 32 s). */
export const POCKET_TOTAL_MAX_MS = 36_000;
/** Blocks the plug takes (the shaft's two cells beside the pocket). */
export const PLUG_BLOCKS = 2;
/** The falling blocks over the layer at most this many (a desert's sand: 3 to 5). */
export const POCKET_MAX_FALLING = 6;
/** The shaft's column within this many blocks across of the bot (7y's HOLE_NEAR). */
export const POCKET_NEAR = 3;
/** A mob that walks covers about this many blocks a second (a zombie 2.3: respawnNight.ts DIG_IN_LEAD_NARROW; a skeleton a little more). */
export const WALKER_SPEED = 2.5;
/** A mob lets a target it does not see go after this long (the game's unseen memory: 60 ticks), and stops. */
export const UNSEEN_MEMORY_MS = 3000;
/** Each dig's step (onto the middle, the drop) and the reaction's start, beside the digs' own time. */
export const POCKET_STEP_MS = 500;
export const POCKET_START_MS = 1000;
/**
 * The digs until the bot is out of a walker's sight: after two its eyes are 0.38 under the ground, seen only from within
 * 2.8 of the shaft (a zombie's eyes 1.74 up), after three from within 1.1. The server test's lead runs (desertNight9l
 * "lead"): a husk and a zombie that saw the bot walked on to where it was and stopped 3.1 s after its second dig (from
 * 14: 3.8 short; from 22: 11 short), each time; but a block dug beside the shaft's top (a first build took the climb's
 * sand there) let one that came near see in again, and from 10 to 18 one came down the shaft and killed the bot.
 */
export const SEEN_DIGS = 2;
/**
 * At the day the climb out waits in the pocket this long at most while a hostile is within CLIMB_CLEAR of the shaft's top
 * (the server test's lead12: a zombie at the rim hit the bot four times as it came up; zombies burn by day, husks do not).
 */
export const CLIMB_WAIT_MS = 30_000;
export const CLIMB_CLEAR = 8;
/** Blocks beyond the walk: a mob does not stop at the rim. */
export const POCKET_LEAD_MARGIN = 2;
/**
 * POCKET_LEAD (env): the lead measured on the server (desertNight9l.itest.ts "lead"), in place of pocketLead's sum; unset,
 * the sum. A number of blocks.
 */
export const pocketKnobs = {
  lead: Number.isFinite(Number(process.env.POCKET_LEAD)) && process.env.POCKET_LEAD !== undefined && process.env.POCKET_LEAD.trim() !== "" ? Number(process.env.POCKET_LEAD) : null,
  /** POCKET9L=off: no pocket and no early dig-in (the line's 7y shelter alone), for the A/B. */
  on: (process.env.POCKET9L ?? "on").trim().toLowerCase() !== "off"
};

/** What a mob that comes down a one-wide shaft is not: too wide (a spider, 1.4), flying, swimming. */
const NO_SHAFT = new Set(["spider", "drowned", "phantom", "ghast", "blaze", "guardian", "elder_guardian", "shulker", "vex", "bat", "ender_dragon", "wither", "slime", "magma_cube", "ravager", "hoglin", "zoglin", "polar_bear", "iron_golem"]);

/** Whether a mob can come down a one-wide shaft after the bot (it walks and is narrow enough). */
export function shaftWalker(name: string): boolean {
  return !NO_SHAFT.has(name);
}

export interface PocketBlock {
  name: string;
  boundingBox: string;
  hardness?: number | null;
  harvestTools?: unknown;
}
export type PocketLookup = (p: Vec3Like) => PocketBlock | null | undefined;

/** The hand's dig in ms (the game's: hardness x 1.5 s, x 5 where the block wants a tool); null where the hand cannot dig it. */
export function handMs(b: PocketBlock | null | undefined): number | null {
  if (!b || typeof b.hardness !== "number" || b.hardness < 0) return null;
  const tool = !!b.harvestTools && typeof b.harvestTools === "object" && Object.keys(b.harvestTools as object).length > 0;
  return Math.round(b.hardness * (tool ? 5 : 1.5) * 1000);
}

export interface PocketDig {
  x: number;
  y: number;
  z: number;
  name: string;
  ms: number;
}

export interface PocketPlan {
  /** The cell the bot stands in at the shaft's top. */
  shaft: Vec3Like;
  /** The falling blocks over the layer (the shaft's first digs). */
  falling: number;
  /** The layer's top (its first block under the falling ones). */
  layerTop: number;
  /** The side the pocket lies on. */
  dir: { x: number; z: number };
  /** The pocket's feet cell. */
  pocket: Vec3Like;
  /** The shaft's two cells beside the pocket, filled from it: the lower (the shaft's bottom, on its floor) first. */
  plug: [Vec3Like, Vec3Like];
  /** The shaft's digs, top first, then the pocket's two (head, feet). */
  shaftDigs: PocketDig[];
  pocketDigs: PocketDig[];
  totalMs: number;
  /** The time the bot is still seen: the start and the shaft's first SEEN_DIGS digs. */
  seenMs: number;
  /** Blocks the climb out needs (up to one under the ground), and those the bot has for it at its start (the rest from the shaft's falling walls). */
  climb: number;
  blocks: number;
  /** The layer's block (the pocket's roof), for the words. */
  layer: string;
}

export interface PocketOptions {
  /** Blocks carried that a pillar or the plug can be of (falling ones too). */
  carried: number;
  /** Cells that may not be dug (the spawn point's floor, spawnCell.ts). */
  refused?: (cell: Vec3Like) => boolean;
  near?: number;
  /** The hand's time of a block (handMs by default). */
  dig?: (b: PocketBlock) => number | null;
}

const SIDES: ReadonlyArray<{ x: number; z: number }> = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 }
];

/**
 * The pocket to dig (pure, for the tests), the quickest within POCKET_NEAR across: a column the bot can stand at the top
 * of, s falling blocks under it (1 to POCKET_MAX_FALLING), then a layer the hand digs (each block within
 * POCKET_DIG_MAX_MS, not falling): its three top blocks dug for the shaft, a firm floor under them; beside the lower two a
 * pocket of two layer cells under a layer block that is left as the roof, floored and walled firm, no fluid beside any dug
 * cell. Blocks for the plug (PLUG_BLOCKS): what is carried and the shaft's falling ones; the climb out at day takes the
 * rest from the shaft's falling walls. Null: none here.
 */
export function pocketPlan(lookup: PocketLookup, feet: Vec3Like, opts: PocketOptions): PocketPlan | null {
  const near = opts.near ?? POCKET_NEAR;
  const refused = opts.refused ?? (() => false);
  const digMs = opts.dig ?? handMs;
  const at = (x: number, y: number, z: number): PocketBlock | null | undefined => lookup({ x, y, z });
  const open = (x: number, y: number, z: number): boolean => HOLE_OPEN.has(at(x, y, z)?.name ?? "");
  const solid = (b: PocketBlock | null | undefined): boolean => !!b && b.boundingBox === "block" && !FLUID_CELLS.test(b.name);
  const wet = (b: PocketBlock | null | undefined): boolean => !!b && FLUID_CELLS.test(b.name);
  const firm = (b: PocketBlock | null | undefined): boolean => solid(b) && !FALLING.has(b!.name);
  const layerDig = (x: number, y: number, z: number): PocketDig | null => {
    const b = at(x, y, z);
    if (!firm(b) || refused({ x, y, z })) return null;
    const ms = digMs(b!);
    return ms !== null && ms <= POCKET_DIG_MAX_MS ? { x, y, z, name: b!.name, ms } : null;
  };
  // The cells round a dug cell: solid, no fluid (a shaft open to a cave or a lake is no shaft).
  const walled = (x: number, y: number, z: number, except?: { x: number; z: number }): boolean =>
    SIDES.every((d) => (except && d.x === except.x && d.z === except.z) || (solid(at(x + d.x, y, z + d.z)) && !wet(at(x + d.x, y, z + d.z))));
  let best: PocketPlan | null = null;
  let bestScore = Infinity;
  for (let dx = -near; dx <= near; dx++) {
    for (let dz = -near; dz <= near; dz++) {
      const x = feet.x + dx;
      const z = feet.z + dz;
      const y = [0, -1, 1].map((d) => feet.y + d).find((yy) => open(x, yy, z) && open(x, yy + 1, z) && solid(at(x, yy - 1, z)));
      if (y === undefined) continue;
      let s = 0;
      while (s <= POCKET_MAX_FALLING && FALLING.has(at(x, y - 1 - s, z)?.name ?? "")) s++;
      // 9l: only under a falling layer (sand, red sand, gravel: the ground that roofs no hole); bare terracotta or stone
      // at the top is 7y's (its pillar with the blocks carried, measured there), and its first digs are long in sight.
      if (s < 1 || s > POCKET_MAX_FALLING) continue;
      const S = y - 1 - s;
      const shaftDigs: PocketDig[] = [];
      let ok = true;
      for (let k = 0; k < s && ok; k++) {
        const b = at(x, y - 1 - k, z)!;
        const ms = digMs(b);
        if (ms === null || refused({ x, y: y - 1 - k, z })) ok = false;
        else shaftDigs.push({ x, y: y - 1 - k, z, name: b.name, ms });
      }
      if (!ok) continue;
      const l1 = layerDig(x, S, z);
      const l2 = layerDig(x, S - 1, z);
      const l3 = layerDig(x, S - 2, z);
      if (!l1 || !l2 || !l3 || !firm(at(x, S - 3, z))) continue;
      shaftDigs.push(l1, l2, l3);
      if (!shaftDigs.every((c) => walled(c.x, c.y, c.z))) continue;
      const shaftMs = shaftDigs.reduce((n, c) => n + c.ms, 0);
      for (const dir of SIDES) {
        const px = x + dir.x;
        const pz = z + dir.z;
        const roof = at(px, S, pz);
        if (!firm(roof)) continue;
        const head = layerDig(px, S - 1, pz);
        const foot = layerDig(px, S - 2, pz);
        if (!head || !foot || !solid(at(px, S - 3, pz))) continue;
        const back = { x: -dir.x, z: -dir.z };
        if (!walled(px, S - 1, pz, back) || !walled(px, S - 2, pz, back)) continue;
        // Its walls firm too: a falling block beside the pocket over a cell the digs open would come in.
        if (!SIDES.every((d) => (d.x === back.x && d.z === back.z) || (firm(at(px + d.x, S - 1, pz + d.z)) && firm(at(px + d.x, S - 2, pz + d.z))))) continue;
        // Blocks for the plug at night (PLUG_BLOCKS: what is carried and the shaft's falling ones), and for the climb out at
        // day up the shaft from its floor's top (S - 2) to the ground (y): the same two take the feet to S, the head into
        // the falling layer, and from there its walls give the rest (a falling block dug beside the head, the one over it
        // drops into its cell). No block is dug beside the shaft's top at night: the dip would let a mob near the rim see
        // in (the server test's lead runs).
        const blocks = opts.carried + s;
        if (blocks < PLUG_BLOCKS) continue;
        if (!SIDES.some((d) => FALLING.has(at(x + d.x, S + 1, z + d.z)?.name ?? ""))) continue;
        const climb = y - 1 - (S - 2);
        const pocketDigs = [head, foot];
        const totalMs = shaftMs + head.ms + foot.ms;
        if (totalMs > POCKET_TOTAL_MAX_MS) continue;
        const seenMs = POCKET_START_MS + shaftDigs.slice(0, SEEN_DIGS).reduce((n, c) => n + c.ms + POCKET_STEP_MS, 0);
        const score = totalMs + 400 * Math.hypot(dx, dz) + 200 * Math.abs(y - feet.y);
        if (score < bestScore) {
          bestScore = score;
          best = { shaft: { x, y, z }, falling: s, layerTop: S, dir, pocket: { x: px, y: S - 2, z: pz }, plug: [{ x, y: S - 2, z }, { x, y: S - 1, z }], shaftDigs, pocketDigs, totalMs, seenMs, climb, blocks, layer: roof!.name };
        }
      }
    }
  }
  return best;
}

/**
 * The lead the pocket needs (pure): no mob that walks down a one-wide shaft within this when it is begun. The way such a
 * mob covers while the bot is still seen and the 3 s it keeps a target it does not see, and POCKET_LEAD_MARGIN; the
 * measured lead (POCKET_LEAD) in its place when set.
 */
export function pocketLead(seenMs: number): number {
  if (pocketKnobs.lead !== null) return pocketKnobs.lead;
  return Math.ceil(((seenMs + UNSEEN_MEMORY_MS) / 1000) * WALKER_SPEED) + POCKET_LEAD_MARGIN;
}

/**
 * How far a mob takes a player it sees as its target (the game's follow range): a zombie's kind 35, most others 16. One
 * farther off does not come after the bot, whatever the pocket's lead (the badlands' terracotta keeps the bot in sight
 * 15 s: its lead, 49, is past every walker's range).
 */
const FOLLOW_RANGE: Record<string, number> = { zombie: 35, husk: 35, zombie_villager: 35, drowned: 35, zombified_piglin: 35, pillager: 32, enderman: 64 };
export const DEFAULT_FOLLOW_RANGE = 16;
export function followRange(name: string): number {
  return FOLLOW_RANGE[name] ?? DEFAULT_FOLLOW_RANGE;
}
/** The walkers are looked for this far (walkersAbout): past the longest follow range of one that walks down a shaft. */
export const POCKET_LEAD_SCAN = 40;

/** The nearest mob that could come down the shaft after the bot within `lead`, or within its follow range where that is shorter (pure), or null. */
export function walkerWithin(mobs: ReadonlyArray<{ name: string; distance: number }>, lead: number): { name: string; distance: number } | null {
  return mobs.find((m) => shaftWalker(m.name) && m.distance <= Math.min(lead, followRange(m.name))) ?? null;
}

/** Blocks carried that a pillar or the plug can be of, the falling ones too. */
export function pocketBlocksCarried(bot: Bot): number {
  return bot.inventory.items().filter((i) => FALLING.has(i.name) || PILLAR_BLOCKS.includes(i.name)).reduce((n, i) => n + i.count, 0);
}

/** The pocket for the bot where it stands now, or null (pocketPlan on the bot's world). */
export function pocketHere(bot: Bot, refused?: (cell: Vec3Like) => boolean): PocketPlan | null {
  if (!bot.entity) return null;
  const feet = bot.entity.position.floored();
  return pocketPlan((p) => bot.blockAt(new Vec3(p.x, p.y, p.z)) as unknown as PocketBlock | null, { x: feet.x, y: feet.y, z: feet.z }, { carried: pocketBlocksCarried(bot), ...(refused ? { refused } : {}) });
}

/** The hostile mobs within POCKET_LEAD_SCAN, for the lead (nearbyEntities). */
export function walkersAbout(bot: Bot): Array<{ name: string; distance: number }> {
  return nearbyEntities(bot, { kind: "hostile", maxDistance: POCKET_LEAD_SCAN }).map((e) => ({ name: e.name, distance: e.distance }));
}

/** The block a pillar or the plug is made of now: a falling one first (the pocket's own), then the pillar's. */
function blockToPlace(bot: Bot): string | null {
  const items = bot.inventory.items();
  return [...FALLING].find((n) => items.some((i) => i.name === n)) ?? PILLAR_BLOCKS.find((n) => items.some((i) => i.name === n)) ?? null;
}

const LIVING = new Set(["hostile", "mob", "animal", "passive", "player", "ambient", "water_creature"]);

/** A living entity in the shaft's column or the pocket's (other than the bot): one came down after it. */
function inShaft(bot: Bot, plan: PocketPlan): { name?: string } | undefined {
  const columns = [plan.shaft, plan.pocket];
  return Object.values(bot.entities).find(
    (e) =>
      e !== bot.entity &&
      e.position &&
      LIVING.has(String(e.type)) &&
      columns.some((c) => Math.abs(e.position.x - (c.x + 0.5)) < 0.5 + (e.width ?? 0.6) / 2 && Math.abs(e.position.z - (c.z + 0.5)) < 0.5 + (e.width ?? 0.6) / 2) &&
      e.position.y >= plan.pocket.y - 0.5 &&
      e.position.y < plan.shaft.y
  );
}

/** Digs one cell by hand with the hand held (the face in sight: mineflayer's dig looks at a seen face). */
async function digCell(ctx: ActionContext, cell: Vec3Like, what: string): Promise<void> {
  const { bot } = ctx;
  const block = bot.blockAt(new Vec3(cell.x, cell.y, cell.z));
  if (!block || block.boundingBox !== "block") return;
  stopNavigation(bot);
  await ctx.hand.run(() => guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 4000, cancel: () => bot.stopDigging(), what: `digging the ${block.name} ${what}` }));
}

/**
 * Walks the bot (no pathfinder) from the cell beside (`from`, its column) into `cell` until its whole box is in it: its middle at least
 * IN_CELL_DEPTH past the face between the two (fix-ab-2's badlands: stopped 0.3 from the middle, the box still 0.1 in the
 * shaft, the plug's first block was refused: "where the bot's own body is"), and it stands. Whether it is in.
 */
async function stepInto(ctx: ActionContext, cell: Vec3Like, from: Vec3Like): Promise<boolean> {
  const { bot } = ctx;
  const dir = { x: Math.sign(cell.x - from.x), z: Math.sign(cell.z - from.z) };
  // The face between the cell it comes from and `cell`, along the way in; the depth of the middle past it.
  const face = { x: dir.x > 0 ? cell.x : cell.x + 1, z: dir.z > 0 ? cell.z : cell.z + 1 };
  const depth = (): number => (dir.x !== 0 ? (bot.entity.position.x - face.x) * dir.x : (bot.entity.position.z - face.z) * dir.z);
  const inCell = (): boolean => {
    const p = bot.entity.position;
    return Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z && Math.floor(p.y + 0.2) === cell.y;
  };
  stopNavigation(bot);
  const target = { x: cell.x + 0.5 + dir.x * 0.25, z: cell.z + 0.5 + dir.z * 0.25 };
  const p = bot.entity.position;
  await bot.look(Math.atan2(-(target.x - p.x), -(target.z - p.z)), 0, true);
  bot.setControlState("forward", true);
  try {
    await waitFor(ctx, () => inCell() && depth() >= IN_CELL_DEPTH, 2500, 10);
  } finally {
    bot.setControlState("forward", false);
  }
  await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  return inCell() && depth() >= IN_CELL_DEPTH - 0.05;
}

/** The middle this far past the face into a cell: the box (0.3 each way) wholly in it, with a margin. */
const IN_CELL_DEPTH = 0.4;

export interface PocketDeps {
  /** Onto the middle of a cell before the first dig (7y's centreOn). */
  centre(ctx: ActionContext, cell: Vec3Like): Promise<void>;
  /** The hold in the pocket (7y's holdInHole): until the day, a breach, or `ms`. */
  hold(ctx: ActionContext, here: Vec3Like, ms: number): Promise<string>;
  /** Day for the monsters in the open (caution.ts nightHour false). */
  day(): boolean;
}

const at3 = (c: Vec3Like): string => `(${c.x}, ${c.y}, ${c.z})`;

/**
 * Digs the pocket of `plan` (pocketPlan), seals it with the plug, holds there (deps.hold) for `holdMs`, and at the day
 * climbs out (climbOut). Throws when the build cannot go on (a mob came down after the bot, a dig did not take): the
 * reflexes have the bot then. Says what it did, for the model.
 */
export async function digPocket(ctx: ActionContext, plan: PocketPlan, holdMs: number, deps: PocketDeps): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const breach = (): void => {
    const mob = inShaft(bot, plan);
    if (mob) throw new ActionError("failed", `a ${mob.name ?? "mob"} came down the shaft at ${at3(plan.shaft)} after the bot: no pocket with it in there`);
  };
  const feet = bot.entity.position.floored();
  if (feet.x !== plan.shaft.x || feet.z !== plan.shaft.z || feet.y !== plan.shaft.y) {
    await runGoal(ctx, new goals.GoalBlock(plan.shaft.x, plan.shaft.y, plan.shaft.z), 5000, `to the shaft's column at ${at3(plan.shaft)}`);
  }
  await deps.centre(ctx, plan.shaft);
  // The shaft: the falling blocks, then three of the layer, one at a time under the feet.
  for (let i = 0; i < plan.shaftDigs.length; i++) {
    breach();
    // Still seen (the first SEEN_DIGS digs): one that walks down shafts come within the lead that is left gives the pocket
    // up while the bot can still step out of its hole (the server test's lead runs: a husk and a zombie at 10 to 16 came
    // down the shaft after it, and there the bot was hit to death).
    if (i < SEEN_DIGS) {
      const left = plan.shaftDigs.slice(i, SEEN_DIGS).reduce((n, c) => n + c.ms + POCKET_STEP_MS, 0);
      const lead = pocketLead(left);
      const near = walkerWithin(walkersAbout(bot), lead);
      if (near && lead > 0) throw new ActionError("failed", `a ${near.name} ${near.distance} off came within ${lead} before the bot was out of its sight (${i} dug at ${at3(plan.shaft)}): the pocket given up for the flight`);
    }
    await pillar(ctx, -1);
  }
  const bottom = bot.entity.position.floored();
  const [lower, upper] = plan.plug;
  if (bottom.x !== lower.x || bottom.z !== lower.z || bottom.y !== lower.y) throw new ActionError("failed", `the shaft's digs left the bot at ${at3(bottom)}, not on its floor at ${at3(lower)}`);
  // The pocket: its head's cell, then its feet's (both beside the bot), then into it, then the plug, the lower first.
  breach();
  await digCell(ctx, { x: plan.pocket.x, y: plan.pocket.y + 1, z: plan.pocket.z }, "for the pocket's head");
  await digCell(ctx, plan.pocket, "for the pocket's feet");
  breach();
  if (!(await stepInto(ctx, plan.pocket, plan.shaft))) throw new ActionError("failed", `did not get into the pocket at ${at3(plan.pocket)}`);
  const plugged: string[] = [];
  for (const cell of [lower, upper]) {
    const block = blockToPlace(bot);
    if (!block) throw new ActionError("missing_item", `in the pocket at ${at3(plan.pocket)} with no block to fill the way in (${plugged.length} of 2 in)`);
    breach();
    await place(ctx, block, cell);
    plugged.push(block);
  }
  const sealedMs = Date.now() - t0;
  const dug = `down ${plan.shaftDigs.length} at ${at3(plan.shaft)} (${plan.falling} ${plan.falling > 0 ? plan.shaftDigs[0].name : ""} and 3 ${plan.layer}), a pocket beside it under the ${plan.layer} at ${at3(plan.pocket)}, the way in filled with ${plugged.join(" and ")}: sealed in ${Math.round(sealedMs / 1000)} s`;
  // The hold's own way out (7y's hole: the roof and a stair) is not the pocket's: the climb below says it.
  const held = (await deps.hold(ctx, plan.pocket, holdMs)).replace(/: out by digging the roof and a stair \(mc\.goTo digs its way\), or work on below ground$/, "");
  if (!deps.day()) return `${dug}; ${held}; still night: stay in the pocket; at the day dig the ${plugged[1]} at ${at3(upper)} and the ${plugged[0]} under it, then mc.goTo the ground beside the shaft's top at ${at3(plan.shaft)}`;
  return `${dug}; ${held}; ${await waitClear(ctx, plan)}${await climbOut(ctx, plan)}`;
}

/** At the day, in the pocket: up to CLIMB_WAIT_MS while a hostile is within CLIMB_CLEAR of the shaft's top. Says what it waited for. */
async function waitClear(ctx: ActionContext, plan: PocketPlan): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const top = { x: plan.shaft.x + 0.5, y: plan.shaft.y, z: plan.shaft.z + 0.5 };
  const near = (): { name: string } | undefined =>
    nearbyEntities(bot, { kind: "hostile", maxDistance: POCKET_LEAD_SCAN }).find((e) => Math.hypot(e.position.x - top.x, e.position.z - top.z) <= CLIMB_CLEAR && Math.abs(e.position.y - top.y) <= 4);
  let first = near();
  if (!first) return "";
  const name = first.name;
  while (Date.now() - t0 < CLIMB_WAIT_MS && (first = near())) await sleep(ctx, 1000);
  return `waited ${Math.round((Date.now() - t0) / 1000)} s in the pocket for the ${name} by the shaft's top${first ? " (still there)" : ""}; `;
}

/**
 * Out of the pocket at the day: the plug dug (its block back), onto the shaft's floor, up the shaft on a pillar of the
 * blocks carried (the falling ones too: each placed on the one under it, none falls), then out onto the ground beside.
 */
export async function climbOut(ctx: ActionContext, plan: PocketPlan): Promise<string> {
  const { bot } = ctx;
  const here = bot.entity.position.floored();
  const [lower, upper] = plan.plug;
  if (here.x === plan.pocket.x && here.z === plan.pocket.z) {
    // The upper first: the lower dug under a falling one would bring it down.
    await digCell(ctx, upper, "that fills the way in");
    await digCell(ctx, lower, "that fills the way in");
    await sleep(ctx, 300);
    if (!(await stepInto(ctx, lower, plan.pocket))) return `out of the pocket: the way in dug open, but the step into the shaft at ${at3(lower)} did not take; up the shaft on a pillar of the blocks carried (sand too)`;
  }
  let up = 0;
  let dug = 0;
  try {
    // Up to one under the ground: from there a jump takes it out (the block beside the feet holds it, or a dip the climb's
    // digs left is walked into; fix-ab-3's dusk: up 6 to there, then no block for a seventh it did not need).
    while (bot.entity.position.y + 0.2 < plan.shaft.y - 1) {
      if (!blockToPlace(bot)) {
        if (!(await wallBlock(ctx))) return `out of the pocket, up ${up} in the shaft, no block left for the next step and no falling block beside the head or the feet to dig for one`;
        dug += 1;
      }
      const block = blockToPlace(bot)!;
      preferPillarBlock(bot, FALLING.has(block) ? block : null);
      await pillar(ctx, 1);
      up += 1;
    }
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return `out of the pocket, up ${up} in the shaft, then the pillar stopped (${error instanceof Error ? error.message : String(error)})`;
  } finally {
    preferPillarBlock(bot, null);
  }
  // Onto the ground two off the shaft's top (beside it, or past a dip the climb's digs left: the walk finds the way).
  const ground = [...SIDES.map((d) => ({ x: plan.shaft.x + 2 * d.x, y: plan.shaft.y, z: plan.shaft.z + 2 * d.z })), ...SIDES.map((d) => ({ x: plan.shaft.x + d.x, y: plan.shaft.y, z: plan.shaft.z + d.z }))].find((c) => {
    const b = bot.blockAt(new Vec3(c.x, c.y, c.z));
    const over = bot.blockAt(new Vec3(c.x, c.y + 1, c.z));
    const under = bot.blockAt(new Vec3(c.x, c.y - 1, c.z));
    return !!b && HOLE_OPEN.has(b.name) && !!over && HOLE_OPEN.has(over.name) && !!under && under.boundingBox === "block";
  });
  if (ground) {
    try {
      await runGoal(ctx, new goals.GoalBlock(ground.x, ground.y, ground.z), 6000, `out of the shaft onto ${at3(ground)}`);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
    }
  }
  const p = bot.entity.position.floored();
  return `out at the day: the way in dug open, up the shaft ${up}${dug ? ` (${dug} of its blocks dug from its sand walls)` : ""}, now at ${at3(p)}`;
}

/**
 * A block for the climb's next step from the shaft's own walls: a falling block beside the head, else beside the feet;
 * the one over it drops into its cell and the dug block's item is pushed out into the shaft, where the bot picks it up.
 * Whether one came.
 */
async function wallBlock(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  const count = (): number => bot.inventory.items().reduce((n, it) => n + it.count, 0);
  for (const dy of [1, 0]) {
    for (const d of SIDES) {
      const cell = { x: feet.x + d.x, y: feet.y + dy, z: feet.z + d.z };
      const b = bot.blockAt(new Vec3(cell.x, cell.y, cell.z));
      if (!b || !FALLING.has(b.name)) continue;
      const known = count();
      await digCell(ctx, cell, "of the shaft's wall, for the climb");
      if (await waitFor(ctx, () => count() > known, 2500, 50)) return true;
    }
  }
  return false;
}
