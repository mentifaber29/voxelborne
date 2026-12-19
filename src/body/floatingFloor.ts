// Round 23a (z23c, snap-bb0c2db4, 164.1 min, in lava in the Nether at (2, 31, 177); docs/phases/23a.md), the owner's words of
// 2026-12-07 after the death (translated): "When he stands on a floating block such as gravel or
// sand, he may place no block, since that sets the blocks falling, and not only when lava lies under it. That is the game's
// own mechanic and is used for traps: the floor can be walked as usual but can give way at any time, with anything under it."
// "And he should get off such blocks again as fast as he can and not stay standing on them." "Digging next to floating blocks
// is to be avoided too; take special care that the agent does not somehow block and freeze when it stands on such blocks,
// above all not in reflexes for flights and the like."
//
// z23c walked findFortress north over a band of gravel one block thick over the lava sea; the enderman hunt's stand walk set a
// cobblestone beside the band (the plugin's scaffolding), the gravel fell at the update, the floor under the bot with it.
//
// The game's rule for falling blocks: gravel, sand, red sand, suspicious sand and gravel and concrete powder fall when a block
// beside them changes (an update schedules their tick) and the cell under them is free: air, fire, a liquid or a block that is
// replaced (a plant, a snow layer). A falling block over more falling blocks over a free cell falls with them: the lowest
// falls at its update, the rest at theirs, which its fall sends. Such a block is floating here (floatingAt). Walking across it
// sends no update: it is allowed.
//
// The bot's floor (floatingFloorAt): in each column of its box, the first block under the feet within FLOOR_LOOK (a jump's
// top included); it stands over a floating floor when one of them is floating.
// - noPlace: no block placed while the bot stands on a floating floor (on the ground, or in a jump from it: the feet at most
//   JUMP_OVER over its top, not falling faster than FALLING_VY), whoever places (programs, reflexes, the pathfinder's
//   scaffolding): vanilla.ts _genericPlace refuses it (cannot_place), as it refuses the no-place zones. A fall is not standing:
//   the fall break and the clutch drop place as before. The planner (nav.ts) prices a placement that touches a floating block
//   or is made from one (floatingPlaceCost) as the no-place zones are priced, so it plans none it would be refused.
// - noDig: while it stands so, no dig of a block next to a floating block (a face of it): its break updates the floating one
//   (vanilla.ts raw.dig, cannot_dig). The planner never digs such a block (floatingDigCost: the plugin's can't-break).
// - stepOff: not to stand still there. Still on such a floor with no walk under way (reflexes.ts off_floating_floor), or a
//   reaction about to hold the bot there: off it on foot first (floatingStep.ts stepOffFloating) to the nearest cell over a floor that
//   holds, a way with no lava on it or beside its end (magmaWayOff.ts's reading), no block placed and none dug.
// Never freezing (the owner's third word above): the refusals hold for programs and for the reactions that stand (a fight, a
// chore, walls, a hole, a pillar), which step off first; where no way off is found, the reaction runs with the refusals
// lifted (liftFloatingRule), the lesser harm. A flight, or what saves a life, runs with them lifted at once: its walk's
// planner still keeps off such placements and digs, so its way on foot comes first, and its own walls, pillar or hole come
// only where it finds no way (reflexes.ts floorFirst).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";

/** 23a (docs/phases/23a.md): the floating floor's rules; each false is the line. */
export const floatingFloorKnobs = { noPlace: true, noDig: true, stepOff: true };

/**
 * float1 (docs/phases/float1.md; tobycm1 run 10-r2, gave up at 129.9 min on one gravel over a lava lake; the owner's words of
 * 2026-12-13, translated: "standing on a floating gravel block he must not build, that is right. But then he has to take a step
 * aside, or get away from there. If he wants to build, that is to be cut off and he has to get away. Only standing there and
 * then giving up makes no sense."). Each false is the line:
 * - `ways`: with no way on foot, off the floor by the walk's planner (a jump, a dig into a wall, a way round; no block placed),
 *   then by an ender pearl to a landing that holds (floatingWayOut.ts getOffFloating).
 * - `cut`: a block a caller asks to place there is refused with the words that the build is cut off and the body gets off,
 *   and the body's way off begins at once (reflexes.ts floatingStill: no 0.5 s still first); mc.place says the refusal, not
 *   "had no effect" (blocks.ts).
 */
export const float1Knobs = { ways: true, cut: true };

/** 23a: the blocks that fall and make floors: anvils, the dragon egg and dripstone left out. */
export const FALLING_BLOCK = /^(gravel|sand|red_sand|suspicious_sand|suspicious_gravel|[a-z_]+_concrete_powder)$/;
/** 23a: the cells a falling block falls into (air, fire, a liquid, a block that is replaced). */
export const FALL_FREE = /^(air|cave_air|void_air|fire|soul_fire|lava|water|bubble_column|short_grass|tall_grass|fern|large_fern|dead_bush|short_dry_grass|tall_dry_grass|bush|vine|glow_lichen|seagrass|tall_seagrass|snow|light|structure_void|crimson_roots|warped_roots|nether_sprouts|hanging_roots|leaf_litter)$/;
/** Falling blocks followed down to what holds them (a stack over a free cell falls as one). */
const STACK = 8;
/** The cells under the feet a floor is looked for in (the top of a jump is 1.25 over the floor). */
const FLOOR_LOOK = 3;
/** In the air: standing while the feet are at most this much over the floor's top (a jump's tower block goes in there). */
export const JUMP_OVER = 1.3;
/** In the air: falling (not standing) at this vertical speed or faster (blocks a tick; a jump's top is about 0). */
export const FALLING_VY = -0.5;
/** The planner's price of a placement or a dig the rules refuse (nav.ts FORBIDDEN: the plugin's can't-break from 100). */
export const FLOAT_COST = 1000;
/** A body's half width. */
const HALF = 0.3;

export type FloatLookup = (p: Vec3) => { name: string; boundingBox?: string } | null;
const SIDES: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Whether the block at `cell` is a floating falling block: one that falls, over falling blocks down to a free cell. */
export function floatingAt(lookup: FloatLookup, cell: Vec3Like): boolean {
  for (let dy = 0; dy < STACK; dy++) {
    const b = lookup(new Vec3(cell.x, cell.y - dy, cell.z));
    if (!b) return false;
    if (dy > 0 && FALL_FREE.test(b.name)) return true;
    if (!FALLING_BLOCK.test(b.name)) return false;
  }
  return false;
}

/**
 * The floating block the body with its feet at `feet` stands over (the first block under the feet in a column of its box,
 * within FLOOR_LOOK), or null. Pure but for the lookup.
 */
export function floatingFloorAt(lookup: FloatLookup, feet: Vec3Like): { cell: Vec3; name: string } | null {
  return floatingFloorsAt(lookup, feet)[0] ?? null;
}

/** 23a2 (docs/phases/23a2.md): every floating block the body with its feet at `feet` stands over, one a column of its box at most. */
export function floatingFloorsAt(lookup: FloatLookup, feet: Vec3Like): Array<{ cell: Vec3; name: string }> {
  const out: Array<{ cell: Vec3; name: string }> = [];
  const top = Math.floor(feet.y - 1e-3);
  for (const x of new Set([Math.floor(feet.x - HALF + 1e-6), Math.floor(feet.x + HALF - 1e-6)])) {
    for (const z of new Set([Math.floor(feet.z - HALF + 1e-6), Math.floor(feet.z + HALF - 1e-6)])) {
      for (let y = top; y > top - FLOOR_LOOK; y--) {
        const cell = new Vec3(x, y, z);
        const b = lookup(cell);
        if (!b) break;
        if (b.boundingBox !== "block" && !FALLING_BLOCK.test(b.name)) continue;
        if (floatingAt(lookup, cell)) out.push({ cell, name: b.name });
        break;
      }
    }
  }
  return out;
}

/** The floating floor the bot stands on now (on the ground, or in a jump from it: not in a fall), or null. */
export function standingOnFloating(bot: Bot): { cell: Vec3; name: string } | null {
  const e = bot.entity;
  if (!e?.position) return null;
  const floor = floatingFloorAt((p) => bot.blockAt(p), e.position);
  if (!floor) return null;
  if (e.onGround) return floor;
  return e.position.y - (floor.cell.y + 1) <= JUMP_OVER && (e.velocity?.y ?? 0) > FALLING_VY ? floor : null;
}

/**
 * Whether a face of `cell` (under, the four sides, and above unless `above` is false) is a floating block. Above matters only
 * where `cell` is itself the lowest of a hanging stack (a block over a solid cell is no floating one); the planner leaves it
 * out, so that its price is cached per cell (stepCostCache.ts reads nothing over a cell).
 */
export function nextToFloating(lookup: FloatLookup, cell: Vec3Like, above = true): boolean {
  const c = new Vec3(cell.x, cell.y, cell.z);
  const near = [...(above ? [c.offset(0, 1, 0)] : []), c.offset(0, -1, 0), ...SIDES.map(([dx, dz]) => c.offset(dx, 0, dz))];
  return near.some((n) => FALLING_BLOCK.test(lookup(n)?.name ?? "") && floatingAt(lookup, n));
}

/**
 * The planner's price of a block placed into `cell`: FLOAT_COST when a floating block lies under it, beside it or under a
 * cell beside it (the plugin places a tower's block over the floor, a bridge's beside the floor, a step's from the floor
 * beside), else 0. It reads the cell's column below it and the eight round it at its level and below (stepCostCache.ts).
 */
export function floatingPlaceCost(lookup: FloatLookup, cell: Vec3Like): number {
  const c = new Vec3(cell.x, cell.y, cell.z);
  const near = [c.offset(0, -1, 0), ...SIDES.flatMap(([dx, dz]) => [c.offset(dx, 0, dz), c.offset(dx, -1, dz)])];
  return near.some((n) => FALLING_BLOCK.test(lookup(n)?.name ?? "") && floatingAt(lookup, n)) ? FLOAT_COST : 0;
}

/** The planner's price of a dig of `cell`: FLOAT_COST (can't break) when a face of it under or beside is a floating block, else 0. */
export function floatingDigCost(lookup: FloatLookup, cell: Vec3Like): number {
  return nextToFloating(lookup, cell, false) ? FLOAT_COST : 0;
}

const lifted = new WeakMap<object, number>();

/** Whether the refusals are lifted now (a reaction's lesser harm, liftFloatingRule). */
export function floatingRuleLifted(bot: object): boolean {
  return (lifted.get(bot) ?? 0) > 0;
}

/**
 * Runs `fn` with the body's refusals lifted (the planner's prices stay), until it settles or `signal` aborts (a reaction cut
 * with its await left behind lifts them no longer).
 */
export async function liftFloatingRule<T>(bot: object, fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  let held = true;
  const end = (): void => {
    if (!held) return;
    held = false;
    lifted.set(bot, Math.max(0, (lifted.get(bot) ?? 1) - 1));
  };
  lifted.set(bot, (lifted.get(bot) ?? 0) + 1);
  signal?.addEventListener("abort", end, { once: true });
  try {
    return await fn();
  } finally {
    end();
    signal?.removeEventListener("abort", end);
  }
}

export const where = (c: Vec3Like): string => `(${c.x}, ${c.y}, ${c.z})`;

/** The words of a floating floor: what it is, where, and why it is no place to stand on. */
export function floatingWords(floor: { cell: Vec3; name: string }): string {
  return `standing on ${floor.name} at ${where(floor.cell)} with nothing under it to hold it (it falls when a block beside it changes)`;
}

/** vanilla.ts: why a block may not be placed now (noPlace), or null. Only a block held: a boat or a bucket places none. */
export function floatingPlaceRefusal(bot: Bot): string | null {
  if (!floatingFloorKnobs.noPlace || floatingRuleLifted(bot)) return null;
  const held = bot.heldItem?.name;
  if (!held || !bot.registry?.blocksByName?.[held]) return null;
  const floor = standingOnFloating(bot);
  if (!floor) return null;
  if (!float1Knobs.cut) return `no block placed while ${floatingWords(floor)}: step off it onto a floor that holds first`;
  // float1: the build is cut off and the body gets off (reflexes.ts floatingStill reads the ask: the way off at once); where
  // its way off this floor found none lately, what it found.
  buildsAsked.set(bot, Date.now());
  const last = wayOffOf(bot);
  const age = last ? Date.now() - last.at : Infinity;
  const tail =
    last && !last.off && last.floor === where(floor.cell) && age < WAY_OFF_TOLD_MS
      ? `the body found no way off it ${Math.round(age / 1000)} s ago (${last.text}) and tries again shortly; place from a floor that holds`
      : "the build is cut off and the body gets off it now (on foot, by a jump or a dig into a wall, else by an ender pearl); place from a floor that holds";
  return `no block placed while ${floatingWords(floor)}: ${tail}`;
}

/** float1: a way off a floating floor (floatingWayOut.ts getOffFloating) said in a refusal this long after it was tried. */
export const WAY_OFF_TOLD_MS = 30_000;
const waysOff = new WeakMap<object, { at: number; off: boolean; text: string; floor: string | null }>();
const buildsAsked = new WeakMap<object, number>();

/** float1 (cut): when a block was last refused on a floating floor (a build asked there), or null; `clear` takes it as answered. */
export function buildAskedAt(bot: object, clear = false): number | null {
  const at = buildsAsked.get(bot) ?? null;
  if (clear) buildsAsked.delete(bot);
  return at;
}

/** float1: the body's last way off a floating floor (the block it stood on, `floor`), for the refusal's words. */
export function noteWayOff(bot: object, out: { off: boolean; text: string }, floor: Vec3Like | null): void {
  waysOff.set(bot, { at: Date.now(), off: out.off, text: out.text, floor: floor ? where(floor) : null });
}

/** float1: the body's last way off a floating floor, or null. */
export function wayOffOf(bot: object): { at: number; off: boolean; text: string; floor: string | null } | null {
  return waysOff.get(bot) ?? null;
}


/** vanilla.ts: why `cell` may not be dug now (noDig: a face of it floating, the bot on a floating floor), or null. */
export function floatingDigRefusal(bot: Bot, cell: Vec3Like): string | null {
  if (!floatingFloorKnobs.noDig || floatingRuleLifted(bot)) return null;
  const lookup: FloatLookup = (p) => bot.blockAt(p);
  if (!nextToFloating(lookup, cell)) return null;
  const floor = standingOnFloating(bot);
  return floor ? `no dig beside a floating block while ${floatingWords(floor)}: step off it onto a floor that holds first` : null;
}
