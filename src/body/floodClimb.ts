// 21e (docs/phases/21e.md): a flooded cave met on the climb to the surface (gatherFood.ts climbUp, 6n and 6t; the same climb
// for dayUp.ts, descentKit.ts and digOut.ts). z21d (snap-4cf14b9f, 21.2 min): from its strip mine at y 16 mc.gatherFood climbed
// toward the dry top at (-205, 64, -183); the walk towered a shaft one wide at (-203, 17..31, -183), went on a column south and
// dug (-203, 36, -182), the block under a waterlogged glow lichen on the floor of a flooded cave (its water all sources, y 37 to
// 39, stone over it). The plugin's own rule against letting water in (mineflayer-pathfinder's dontCreateFlow) looks for a water
// or lava block over or beside a block it digs, not for a block that holds water: the lichen's water came down the shaft, the
// walk held jump in the water as it does and rose into the cave, the air reflex cut it at 8 of 20 at (-202.7, 38.2, -180.3), and
// the bot never got out of the cave's water (the run was stopped at 113 min).
//
// The owner's word (2026-12-06, after reading the causes): "With flooded caves it would make sense to bring in that when he comes
// upon one while building up, he does not go up through it but, so to speak, closes it over himself again where he came from, and
// then first digs sideways and goes up again there, and does not try to go up through the water." So, while the
// climb rises (floodClimbKnobs.on):
// - the watch (floodSeen, every 100 ms over a stage of the climb): water in the head's cell or the cell over it, under cover (a
//   block over the water's top: a flooded cave, an underground lake; not a sea or a lake under the open sky, where 6t's climb
//   swims out onto the land as before) stops the stage at once: no rise through the water;
// - the opening closed where the bot came from (closeOpening): a block set into the water over the head (or beside the head
//   where it runs in), against a solid face, as a player closes a hole over himself; the water left under it has no source
//   and runs off;
// - sideways first (sideWays): 2 cells along one side at the feet and the head (1 where 2 do not go), the side farthest from the
//   water met, never into water or lava, no dug cell with water or lava beside it, a floor under each step, no block that
//   falls over the head cell; not back toward a column where water was met. Right under the cave's floor every cell beside
//   the head has the cave's water over it: then from 1 or 2 lower, down the own shaft first (where the bot came from; its
//   floor dug only onto a solid block, never over a drop). The water let in before the close runs off first (4 s at most);
// - up again there (upThere): straight up as mc.pillar climbs with its caps dug (pillar.ts digCaps: mc.mine's own refusals, a
//   cap with water over it or beside it is not dug, wayOut.ts dryFloodRefusal), in steps of 4 until out from under cover;
// - water met again (a cap refused for water, or the watch): the same once more from there with another side, FLOOD_TURNS in
//   all; then the climb stops with its reason ("no way up").
// The climb's walk does not dig a block a waterlogged block touches (over it or beside it) either (floodClimbKnobs.waterlogged,
// climbDigRule on the walk's movements, nav.ts): the plugin's dontCreateFlow, with what holds water counted as water
// (breathing.ts holdsWater), for the climb's stages only: z21d's dig under the lichen is not made (the server test's fix arm:
// never wet, 4 of 4 at the surface; the turn alone, 4 of 4, about 1 s with the eyes in the lichen's water; the line 2 of 4,
// 27 to 52 s in the water, air down to 2 of 20).
// The owner's other rules stay: no stone dug by hand (the side's cells dug as the pillar digs its caps: mc.mine makes a pickaxe
// first where one can be made; by hand only where the climb itself digs by hand, digOut.ts's emergency), never the floor dug
// (the side's floors are kept), lava as before (no cell with lava beside it, mc.mine's lava refusals).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { mine } from "./blocks";
import { holdsWater } from "./breathing";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { equipUnlocked } from "./items";
import { runGoal, stopNavigation } from "./nav";
import { PILLAR_BLOCKS, pillar } from "./pillar";
import { whileSafe } from "./tidy";
import { bodyCells, boxColumns } from "./wayOut";
import { floodClimbKnobs, type FloodCell, type FloodLookup } from "./climbDig";

// The switches, the dig rule and the climb's mark live in climbDig.ts (nav.ts's import); here for the climb's callers and tests.
export { climbDigRule, floodClimbKnobs, setClimbing, waterBesideDig, type FloodCell, type FloodLookup } from "./climbDig";

/** Turns at a flooded cave in one climb (a close, a way sideways and up), at most. */
export const FLOOD_TURNS = 6;
/** The way sideways: this many cells along at most. */
export const SIDE_STEPS = 2;
/**
 * The way sideways from this many lower at most, down the bot's own column first (its floor dug, a solid block under the new
 * feet): where the cave's water lies right over the head's level (z21d: the cave's floor one over the cells beside the head, all
 * of them under water) the way out goes along lower down, where the bot came from.
 */
export const SIDE_DOWN = 2;
/** Water within this many cells of the head counts for "away from the water". */
const NEAR_WATER = 6;
/** Up there in steps of this many (the climb's own CLIMB_STAGE), looked at between them. */
const UP_STEP = 4;
/** Steps up there at most in one turn. */
const UP_STEPS = 16;
/** How long the water let in may take to run off before the ways sideways are given up (ms). */
const SETTLE_MS = 4000;
/** How far over the water's top a block counts as its cover. */
const COVER_UP = 128;

const EYE = 1.62;
const SIDES: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SIX: ReadonlyArray<readonly [number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
/** Not cover: what the sky shows through (gatherFood.ts coveredAt's). */
const NO_COVER = /_leaves$|glass|_pane$/;
/** Blocks that fall when what holds them up is dug (pillar.ts FALLS). */
const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder|anvil|chipped_anvil|damaged_anvil|dragon_egg|pointed_dripstone)$/;
const LAVA = /^lava$/;

const wet = (b: FloodCell): boolean => !!b && holdsWater(b as unknown as Block);
const lava = (b: FloodCell): boolean => !!b && LAVA.test(b.name);
const solid = (b: FloodCell): boolean => !!b && b.boundingBox === "block" && !wet(b);
const key = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;
const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

/** 21e (pure): water in the head's cell or the cell over it, in a column the bot's box is in; null while dry there. */
export function floodOver(lookup: FloodLookup, feet: Vec3Like): Vec3 | null {
  const head = Math.floor(feet.y + EYE);
  for (const [x, z] of boxColumns(feet)) {
    for (const y of [head, head + 1]) {
      const c = new Vec3(x, y, z);
      if (wet(lookup(c))) return c;
    }
  }
  return null;
}

/**
 * 21e (pure): the water at `cell` lies under cover: up through its water, then a full block over its top within COVER_UP (a
 * flooded cave's ceiling, the rock over an underground lake's air). False under the open sky (a sea, a lake, a river: 6t's).
 * 21e3 (the owner's word of 2026-12-07, translated: "this behaviour should only hold for caves or the like, where there is no air
 * over the water's surface; under an ocean, or wanting out of a cave, he may build his way out, since he can simply swim up to the
 * air; not build sideways till land comes over him, which in a large ocean can be several thousand blocks"): with
 * floodClimbKnobs.airOver only water whose top touches a block (no air over it: z21d's cave, its water up to the stone) is under
 * cover; water with air over its top (a sea, an underground lake under a far roof) is swum up, as 6t's climb does.
 */
export function underCover(lookup: FloodLookup, cell: Vec3Like): boolean {
  let y = cell.y;
  if (floodClimbKnobs.airOver) {
    for (let k = 0; k < COVER_UP && wet(lookup(new Vec3(cell.x, y, cell.z))); k++) y++;
    const top = lookup(new Vec3(cell.x, y, cell.z));
    if (!top) return false;
    // Water all the way up (no air within COVER_UP): no swim to air.
    if (wet(top)) return true;
    return top.boundingBox === "block" && !NO_COVER.test(top.name);
  }
  for (let k = 0; k < 64 && wet(lookup(new Vec3(cell.x, y, cell.z))); k++) y++;
  for (let k = 0; k < COVER_UP; k++, y++) {
    const b = lookup(new Vec3(cell.x, y, cell.z));
    if (!b) return false;
    if (b.boundingBox === "block" && !wet(b) && !NO_COVER.test(b.name)) return true;
  }
  return false;
}

/** Water that stands (a source, a block that holds water): a lake's or a sea's, not water running down a shaft. */
function standing(b: FloodCell): boolean {
  if (!wet(b)) return false;
  if (b?.name !== "water") return true;
  return Number(b.getProperties?.().level ?? 0) === 0;
}

/**
 * 21e (pure): the bot swims in a body of water: standing water at its feet (a lake the walk went into, a sea; 6t's, the
 * walk's swim and the air reflexes' case, not an opening the climb dug into water over it).
 */
export function swimmingIn(lookup: FloodLookup, feet: Vec3Like): boolean {
  return boxColumns(feet).some(([x, z]) => standing(lookup(new Vec3(x, Math.floor(feet.y + 1e-3), z))));
}

/**
 * 21e (pure): the water met, in words; null while dry, with the water under the open sky, or with the bot swimming in a body
 * of water already (the rule is for water let in over a dry climb: its feet dry, or in the water running down onto it).
 */
export function floodMet(lookup: FloodLookup, feet: Vec3Like): string | null {
  if (swimmingIn(lookup, feet)) return null;
  const at = floodOver(lookup, feet);
  if (!at || !underCover(lookup, at)) return null;
  return `water over the climb at ${fmt(at)}, ${lookup(at)?.name ?? "water"} under cover (a flooded cave)`;
}

/** 21e: the climb's watch (whileSafe's rule; floodMet on the bot's own blocks). */
export function floodSeen(bot: Bot): string | null {
  if (!bot.entity) return null;
  return floodMet((p) => bot.blockAt(p), bot.entity.position);
}

/** Where a seal goes: the cell, the solid block it is set against, the face (from that block toward the cell). */
export interface SealSpot {
  cell: Vec3;
  against: Vec3;
  face: Vec3;
}

/**
 * 21e (pure): where the opening is closed, the water's way into the climb: the cells over the head that hold water (the climb's
 * own dig up), then those beside the head that do (a dig beside it); each an open cell (water, or a plant or lichen water fills)
 * with a solid block beside it, over it or under it to set the seal against, none of them the bot's own cells. Empty: none.
 */
export function sealSpots(lookup: FloodLookup, feet: Vec3Like): SealSpot[] {
  const head = Math.floor(feet.y + EYE);
  const body = new Set(bodyCells(feet).map(key));
  const out: SealSpot[] = [];
  const seen = new Set<string>();
  const consider = (cell: Vec3): void => {
    if (seen.has(key(cell)) || body.has(key(cell))) return;
    seen.add(key(cell));
    const b = lookup(cell);
    if (!wet(b) || b?.boundingBox !== "empty") return;
    for (const [dx, dy, dz] of SIX) {
      const against = cell.offset(dx, dy, dz);
      if (body.has(key(against)) || !solid(lookup(against))) continue;
      out.push({ cell, against, face: new Vec3(-dx, -dy, -dz) });
      return;
    }
  };
  for (const [x, z] of boxColumns(feet)) consider(new Vec3(x, head + 1, z));
  for (const [x, z] of boxColumns(feet)) for (const [dx, dz] of SIDES) consider(new Vec3(x + dx, head, z + dz));
  return out;
}

/**
 * A way out of the shaft sideways: the side, how far down the own column first, the cells to dig (the floor's first, top down;
 * then head's and feet's, step by step), where it stands.
 */
export interface SideWay {
  dir: [number, number];
  steps: number;
  down: number;
  dig: Vec3[];
  stand: Vec3;
  /** How far the stand's head cell is from the nearest water within NEAR_WATER (Infinity: none). */
  clear: number;
}

/** A cell the way may dig or pass: open (not water, not lava) or a block a player digs. */
function passable(b: FloodCell): boolean {
  if (!b || wet(b) || lava(b)) return false;
  if (b.boundingBox === "empty") return true;
  return b.hardness !== null && b.hardness !== undefined && b.hardness >= 0 && b.hardness < 50;
}

/**
 * 21e (pure): the ways sideways out of the shaft at `feet`, best first: SIDE_STEPS cells along one of the four sides (1 where 2 do
 * not go), each step's feet and head cells open or diggable, no water or lava in them or beside them (over, under and on the
 * sides, the shaft's own cells and the way's aside), a solid floor under each step, no falling block over a head cell, the
 * stand not in a column of `avoid` (where water was met, the shafts left). From the feet's level first; where no side goes
 * there, from 1 and then SIDE_DOWN lower, down the own column (each floor cell dug the same way: no water or lava beside it, a
 * solid block under the lowest, never a drop). Ordered by the level (the highest first), then by the distance from the water
 * within NEAR_WATER (the farthest first: away from the water), then the longer way.
 */
export function sideWays(lookup: FloodLookup, feet: Vec3Like, avoid: ReadonlyArray<{ x: number; z: number }> = [], maxDown = SIDE_DOWN): SideWay[] {
  const f0 = new Vec3(Math.floor(feet.x), Math.floor(feet.y + 1e-3), Math.floor(feet.z));
  const water: Vec3[] = [];
  for (let dx = -NEAR_WATER; dx <= NEAR_WATER; dx++) {
    for (let dy = -2 - maxDown; dy <= NEAR_WATER; dy++) {
      for (let dz = -NEAR_WATER; dz <= NEAR_WATER; dz++) {
        const c = f0.offset(dx, dy, dz);
        if (wet(lookup(c))) water.push(c);
      }
    }
  }
  const out: SideWay[] = [];
  for (let down = 0; down <= maxDown; down++) {
    const f = f0.offset(0, -down, 0);
    // Down the own column: its floor cells dug (top down), the lowest on a solid block; none beside water or lava.
    const column: Vec3[] = [f0.offset(0, 1, 0), f0];
    const floors: Vec3[] = [];
    let colOk = true;
    for (let k = 1; k <= down && colOk; k++) {
      const c = f0.offset(0, -k, 0);
      column.push(c);
      if (!passable(lookup(c))) colOk = false;
      if (lookup(c)?.boundingBox !== "empty") floors.push(c);
    }
    if (!colOk || (down > 0 && !solid(lookup(f.offset(0, -1, 0))))) continue;
    const ownColumn = new Set(column.map(key));
    if (column.slice(2).some((c) => SIX.some(([ox, oy, oz]) => {
      const n = c.offset(ox, oy, oz);
      return !ownColumn.has(key(n)) && (wet(lookup(n)) || lava(lookup(n)));
    }))) continue;
    for (const [dx, dz] of SIDES) {
      for (let steps = SIDE_STEPS; steps >= 1; steps--) {
        const way: Vec3[] = [...column];
        const dig: Vec3[] = [...floors];
        let ok = true;
        for (let k = 1; k <= steps && ok; k++) {
          const foot = f.offset(dx * k, 0, dz * k);
          const headCell = foot.offset(0, 1, 0);
          way.push(foot, headCell);
          if (!passable(lookup(foot)) || !passable(lookup(headCell))) ok = false;
          else if (!solid(lookup(foot.offset(0, -1, 0)))) ok = false;
          else if (FALLS.test(lookup(headCell.offset(0, 1, 0))?.name ?? "")) ok = false;
          for (const c of [headCell, foot]) if (lookup(c)?.boundingBox !== "empty") dig.push(c);
        }
        if (!ok) continue;
        const own = new Set(way.map(key));
        for (const c of way.slice(column.length)) {
          for (const [ox, oy, oz] of SIX) {
            const n = c.offset(ox, oy, oz);
            if (own.has(key(n))) continue;
            const b = lookup(n);
            if (wet(b) || lava(b)) ok = false;
          }
        }
        if (!ok) continue;
        const stand = f.offset(dx * steps, 0, dz * steps);
        if (avoid.some((a) => a.x === stand.x && a.z === stand.z)) continue;
        const eyes = stand.offset(0, 1, 0);
        const clear = water.length === 0 ? Infinity : Math.round(Math.min(...water.map((w) => w.distanceTo(eyes))) * 10) / 10;
        out.push({ dir: [dx, dz], steps, down, dig, stand, clear });
        break;
      }
    }
  }
  return out.sort((a, b) => a.down - b.down || b.clear - a.clear || b.steps - a.steps);
}

/** The blocks a seal is made of: the pillar's, in its order. */
function sealBlock(bot: Bot): string | null {
  return PILLAR_BLOCKS.find((name) => bot.inventory.items().some((i) => i.name === name)) ?? null;
}

/** 21e: the opening closed (sealSpots), each spot a block set against its face; what was set, in words (empty: none). */
export async function closeOpening(ctx: ActionContext): Promise<string[]> {
  const { bot } = ctx;
  const done: string[] = [];
  for (const spot of sealSpots((p) => bot.blockAt(p), bot.entity.position).slice(0, 3)) {
    const fill = sealBlock(bot);
    if (!fill) break;
    const against = bot.blockAt(spot.against);
    if (!against) continue;
    try {
      await ctx.hand.run(async () => {
        await equipUnlocked(ctx, fill);
        await bot.lookAt(spot.against.offset(0.5 + spot.face.x * 0.5, 0.5 + spot.face.y * 0.5, 0.5 + spot.face.z * 0.5), true);
        await guarded(ctx, bot.placeBlock(against, spot.face), { timeoutMs: 3000, what: `closing the water's way with ${fill}` });
      });
      done.push(`${fill} at ${fmt(spot.cell)}`);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      // Placed though the client did not hear it in time: counted by the world.
      if (bot.blockAt(spot.cell)?.boundingBox === "block") done.push(`${fill} at ${fmt(spot.cell)}`);
    }
  }
  return done;
}

/** What one climb keeps of its flooded caves. */
export interface FloodMemory {
  turns: number;
  /** The columns where water was met and the shafts left: no way sideways ends in one of them. */
  avoid: Array<{ x: number; z: number }>;
}

export function newFloodMemory(): FloodMemory {
  return { turns: 0, avoid: [] };
}

type Say = (bot: Bot, data: Record<string, unknown>) => void;

/** A stage's work run under the flood watch: the water met, or null when the work ended without it. */
export async function watchedForFlood(ctx: ActionContext, work: (c: ActionContext) => Promise<void>): Promise<string | null> {
  if (!floodClimbKnobs.on) {
    await work(ctx);
    return null;
  }
  const r = await whileSafe(ctx, work, floodSeen);
  // A walk that ended of itself with the water already over the head (between two looks of the watch): met too.
  return r.stopped ?? floodSeen(ctx.bot);
}

/**
 * 21e: the turn at a flooded cave (the owner's word): the walk stopped, the opening closed over the head, then sideways and up
 * there; water met again on the way up, the same from there with another side. Null when the climb goes on (out from under
 * cover, or up as far as the straight way went: the stages go on from there); the climb's stop otherwise. `covered`: the bot
 * still under cover (gatherFood.ts coveredAt).
 */
export async function floodTurn(ctx: ActionContext, memory: FloodMemory, met: string, covered: () => boolean, say: Say): Promise<string | null> {
  const { bot } = ctx;
  let why = met;
  for (;;) {
    throwIfAborted(ctx);
    memory.turns += 1;
    if (memory.turns > FLOOD_TURNS) return `no way up: a flooded cave over the climb at y ${Math.floor(bot.entity.position.y)} (${why}); closed and gone round it ${FLOOD_TURNS} times, no dry way up found`;
    stopNavigation(bot);
    bot.clearControlStates();
    const lookup: FloodLookup = (p) => bot.blockAt(p);
    const water = floodOver(lookup, bot.entity.position);
    const column = { x: Math.floor(bot.entity.position.x), z: Math.floor(bot.entity.position.z) };
    memory.avoid.push(column);
    if (water) memory.avoid.push({ x: water.x, z: water.z });
    await waitFor(ctx, () => bot.entity.onGround, 1500, 50);
    const sealed = water ? await closeOpening(ctx) : [];
    const dry = await waitFor(ctx, () => !floodOver(lookup, bot.entity.position), 3000, 100);
    say(bot, { flood: { turn: memory.turns, why: why.slice(0, 160), at: roundTo(bot.entity.position), sealed, dry: dry !== null } });
    if (dry === null) return `no way up: a flooded cave over the climb at y ${Math.floor(bot.entity.position.y)} (${why}), and its water's way not closed (${sealed.length ? sealed.join(", ") : "no block or face to close it with"})`;
    // The water let in before the close runs off for a moment (falling water left with no source: a few ticks a cell): the ways
    // beside it looked at again until one is dry, SETTLE_MS at most.
    await waitFor(ctx, () => sideWays(lookup, bot.entity.position, memory.avoid).length > 0, SETTLE_MS, 250);
    const side = await sideways(ctx, memory, say);
    if (!side) return `no way up: a flooded cave over the climb at y ${Math.floor(bot.entity.position.y)} (${why}); closed over the head, but no dry way sideways out of the shaft (water, lava or no floor on every side)`;
    const up = await upThere(ctx, covered, say);
    if (up === null) return null;
    why = up;
  }
}

/** Sideways out of the shaft (sideWays, best first), each cell dug for its drop and stepped into; the way taken in words, or null. */
async function sideways(ctx: ActionContext, memory: FloodMemory, say: Say): Promise<string | null> {
  const { bot } = ctx;
  const from = bot.entity.position.floored();
  for (const way of sideWays((p) => bot.blockAt(p), bot.entity.position, memory.avoid)) {
    try {
      const low = from.offset(0, -way.down, 0);
      for (const cell of way.dig) {
        throwIfAborted(ctx);
        if (bot.blockAt(cell)?.boundingBox === "empty") continue;
        // As the pillar digs its caps (pillar.ts capDug): mc.mine's refusals and its pickaxe first; an ore only for its drop.
        await mine(ctx, cell, { allowNoDrop: !/_ore$|^ancient_debris$/.test(bot.blockAt(cell)?.name ?? ""), pickUp: false });
        // Down the own column: onto the next floor before the next dig (a drop of one, a solid block under it).
        if (cell.x === from.x && cell.z === from.z && cell.y < from.y) await waitFor(ctx, () => bot.entity.onGround && bot.entity.position.y < cell.y + 0.2, 2000, 50);
      }
      if (way.down > 0 && Math.floor(bot.entity.position.y + 0.05) !== low.y) {
        await runGoal(ctx, new goals.GoalBlock(low.x, low.y, low.z), 5000, `down the shaft to ${fmt(low)}`);
      }
      await runGoal(ctx, new goals.GoalBlock(way.stand.x, way.stand.y, way.stand.z), 8000, `sideways out of the flooded shaft to ${fmt(way.stand)}`);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      say(bot, { flood: { side: way.dir, failed: (error instanceof Error ? error.message : String(error)).slice(0, 160) } });
      continue;
    }
    if (bot.entity.position.floored().distanceTo(way.stand) > 0.5) continue;
    memory.avoid.push({ x: from.x, z: from.z });
    const words = `${way.down ? `${way.down} down the shaft, then ` : ""}${way.steps} sideways ${dirWords(way.dir)} to ${fmt(way.stand)}`;
    say(bot, { flood: { sideways: words, clear: way.clear } });
    return words;
  }
  return null;
}

/**
 * Up from the new column as mc.pillar climbs, its caps dug (mc.mine's refusals: a cap with water over or beside it is not dug),
 * UP_STEP at a time while under cover, the flood watch on. Null: out from under cover, or the straight way ended for another
 * reason than water (the climb's stages go on from there: sand over the head is 6t's). The water met, in words, else.
 */
async function upThere(ctx: ActionContext, covered: () => boolean, say: Say): Promise<string | null> {
  const { bot } = ctx;
  const from = Math.floor(bot.entity.position.y);
  for (let n = 0; n < UP_STEPS && covered(); n++) {
    let stop: string | null = null;
    const met = await watchedForFlood(ctx, async (c) => {
      try {
        await pillar(c, UP_STEP, { digCaps: true });
      } catch (error) {
        if (c.signal.aborted) throw error;
        stop = error instanceof Error ? error.message : String(error);
      }
    });
    if (met) return met;
    if (stop) {
      const words: string = stop;
      say(bot, { flood: { up: Math.floor(bot.entity.position.y) - from, stopped: words.slice(0, 200) } });
      // Water over or beside the cap (wayOut.ts dryFloodRefusal's words): met again, another side.
      if (/water/.test(words)) return `the way up refused: ${words.slice(0, 200)}`;
      return null;
    }
    await sleep(ctx, 50);
  }
  say(bot, { flood: { up: Math.floor(bot.entity.position.y) - from, out: !covered() } });
  return null;
}

function dirWords([dx, dz]: [number, number]): string {
  return dx > 0 ? "east" : dx < 0 ? "west" : dz > 0 ? "south" : "north";
}

function roundTo(p: Vec3Like): Vec3Like {
  return { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 };
}
