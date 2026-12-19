import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { ARROW_SPEED, aimAt, blocksInTheWay, findStillShot, neutralInLine, requireBowAndArrows, shootOnce, type Arc, type ShootOptions, type ShootResult } from "./archery";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { gazeMeetsEnderman, lookVector } from "./gaze";
import { equipUnlocked } from "./items";
import { goTo, stopNavigation } from "./nav";

/**
 * A caged end crystal shot through its cage (phase 4l, part E: the user found the way in the game).
 *
 * The cage as the game builds it (1.21.11): iron bars 5 by 5 round
 * the crystal's bedrock, from the bedrock's level 4 high, their connections fixed by the generator:
 * the side walls a straight line along the wall, each corner an L turned to the inside, the roof
 * (the fourth layer) connected to the inside on all sides, a lattice. The pillar under a cage is a
 * disc of radius 2 that leaves out the four corner columns, so under each corner of the cage is open
 * air: an arrow rising steeply from below and outside the corner passes up through the quarter of
 * the corner cell inside the L (about 0.44 by 0.44 blocks) into the cage and hits the crystal.
 *
 * The server stops an arrow at a block's collision shape (a bar's post and its arms) and hits an
 * entity whose box grown by 0.3 its step crosses before that. The bow scatters every arrow's
 * direction a little (by up to 0.0172 per component). So the search simulates real flights against
 * the blocks' shapes as the client has them: stands below and outside each corner, aim points over
 * the corner cell's bottom, the low arc (the high one only when no low one goes through), and the
 * chance of a hit with the scatter; then the bot walks to the best stand near it and shoots from where
 * it stands, with the rotation (mineflayer turns in steps of 0.15°) that hits most often.
 */

/** Per tick the arrow moves, then keeps 0.99 of its speed and falls 0.05 (the game's arrow, as archery.ts). */
const ARROW_DRAG = 0.99;
const ARROW_GRAVITY = 0.05;
/** A player's bow scatters each component of the direction by triangle(0, this) (the game's shot, inaccuracy 1). */
export const ARROW_SPREAD = 0.0172275;
/** A projectile hits an entity whose box, grown by this on every side, its step crosses. */
export const PROJECTILE_HIT_MARGIN = 0.3;
/** The arrow leaves 0.1 below the eyes. */
const LAUNCH_HEIGHT = 1.62 - 0.1;
const MAX_FLIGHT_TICKS = 60;
/** mineflayer turns the head in steps of this (0.15°, a vanilla mouse at full sensitivity). */
const TURN_STEP = (0.15 * Math.PI) / 180;
/** Stands this far from a corner, horizontally. */
const STAND_MIN = 3;
const STAND_MAX = 26;
/**
 * A stand is good enough when a shot from it hits this often. Under the bow's scatter the window
 * (0.44 wide, 18 or more blocks from the ground) lets about 0.6 to 0.7 of the arrows through from
 * the best stands, 10 to 12 out from the corner (in memory, crystalShot.test.ts).
 */
const GOOD_CHANCE = 0.6;
/** Below this from where the bot stands, it walks to another stand instead. */
const SHOOT_CHANCE = 0.35;
const DRAW_MS = 1150;
/** The search for a stand stops after this long (about 8 ms a stand). */
const PLAN_BUDGET_MS = 4000;
/** The bars of a whole generated cage: 16 in each of the three wall rows, 25 in the roof. */
const FULL_CAGE_BARS = 73;
const SAMPLES = 24;

type World = Pick<Bot["world"], "raycast" | "getBlock">;
interface Box {
  min: Vec3;
  max: Vec3;
}

/** The cage round a crystal: its middle column, the bedrock's level, and how many bars it still has. */
export interface Cage {
  x: number;
  y: number;
  z: number;
  bars: number;
}

/** The cage of iron bars round this crystal (on its bedrock), or null when it stands free. */
export function crystalCage(bot: Pick<Bot, "blockAt">, crystal: Entity): Cage | null {
  if (crystal.name !== "end_crystal" || !crystal.position) return null;
  const x = Math.floor(crystal.position.x);
  const y = Math.floor(crystal.position.y + 1e-6) - 1;
  const z = Math.floor(crystal.position.z);
  let bars = 0;
  for (let l = -2; l <= 2; l++) {
    for (let n = -2; n <= 2; n++) {
      for (let o = 0; o <= 3; o++) if (bot.blockAt(new Vec3(x + l, y + o, z + n))?.name === "iron_bars") bars++;
    }
  }
  return bars >= 8 ? { x, y, z, bars } : null;
}

/**
 * The cage's bars as the game generates them round the bedrock at (x, y, z): the game places
 * each bar of the 5-by-5, 4-high shell (walls, and all of the fourth layer) with fixed connections,
 * north = (on the west or east wall, or the roof) and not the north row, south likewise, west =
 * (on the north or south wall, or the roof) and not the west column, east likewise.
 */
export function generatedCage(x: number, y: number, z: number): Array<{ position: Vec3; north: boolean; south: boolean; west: boolean; east: boolean }> {
  const bars: Array<{ position: Vec3; north: boolean; south: boolean; west: boolean; east: boolean }> = [];
  for (let l = -2; l <= 2; l++) {
    for (let n = -2; n <= 2; n++) {
      for (let o = 0; o <= 3; o++) {
        const roof = o === 3;
        if (Math.abs(l) !== 2 && Math.abs(n) !== 2 && !roof) continue;
        const alongZ = Math.abs(l) === 2 || roof;
        const alongX = Math.abs(n) === 2 || roof;
        bars.push({ position: new Vec3(x + l, y + o, z + n), north: alongZ && n !== -2, south: alongZ && n !== 2, west: alongX && l !== -2, east: alongX && l !== 2 });
      }
    }
  }
  return bars;
}

/** The crystal's box as an arrow meets it: 2 by 2 by 2, grown by the projectile margin. */
export function crystalHitBox(crystal: { position: Vec3Like; width?: number; height?: number }): Box {
  const half = (crystal.width ?? 2) / 2 + PROJECTILE_HIT_MARGIN;
  const p = crystal.position;
  return { min: new Vec3(p.x - half, p.y - PROJECTILE_HIT_MARGIN, p.z - half), max: new Vec3(p.x + half, p.y + (crystal.height ?? 2) + PROJECTILE_HIT_MARGIN, p.z + half) };
}

/** Where along the segment a→b (0..1) it first is inside the box, or null. */
export function segmentEntersBox(a: Vec3, b: Vec3, box: Box): number | null {
  let lo = 0;
  let hi = 1;
  for (const axis of ["x", "y", "z"] as const) {
    const d = b[axis] - a[axis];
    if (Math.abs(d) < 1e-12) {
      if (a[axis] < box.min[axis] || a[axis] > box.max[axis]) return null;
      continue;
    }
    let t1 = (box.min[axis] - a[axis]) / d;
    let t2 = (box.max[axis] - a[axis]) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    lo = Math.max(lo, t1);
    hi = Math.min(hi, t2);
    if (lo > hi) return null;
  }
  return lo;
}

/** What became of one simulated arrow. */
export interface Flight {
  hit: boolean;
  ticks: number;
  /** The block that stopped it. */
  blocked?: { name: string; position: Vec3Like };
}

/**
 * One arrow from `from` with `velocity` (blocks per tick), tick by tick as the server flies it: each
 * step stops at the first block whose collision shape it meets (without a matcher prismarine tests
 * the ray against each block's own shapes: a bar's post and arms, not its cube), and hits the target
 * when the step (up to that block) crosses the target's box first.
 */
export function flyArrow(world: World, from: Vec3, velocity: Vec3, box: Box, maxTicks = MAX_FLIGHT_TICKS): Flight {
  let p = from.clone();
  let v = velocity.clone();
  for (let tick = 1; tick <= maxTicks; tick++) {
    const next = p.plus(v);
    const step = next.minus(p);
    const length = step.norm();
    if (length < 1e-9) return { hit: false, ticks: tick };
    const block = world.raycast(p, step.scaled(1 / length), length) as { name?: string; position: Vec3; intersect: Vec3 } | null;
    const end = block ? block.intersect : next;
    const t = segmentEntersBox(p, end, box);
    if (t !== null) return { hit: true, ticks: tick - 1 + t };
    if (block) return { hit: false, ticks: tick, blocked: { name: block.name ?? "block", position: { x: block.position.x, y: block.position.y, z: block.position.z } } };
    p = next;
    v = v.scaled(ARROW_DRAG);
    v.y -= ARROW_GRAVITY;
    if (v.y < 0 && p.y < box.min.y - 2) return { hit: false, ticks: tick };
  }
  return { hit: false, ticks: maxTicks };
}

/** A pseudo-random source for the scatter: seeded, so a search gives the same answer twice. */
function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

/** The arrow's velocity for a rotation (mineflayer's radians), scattered as the bow does with `random`. */
function arrowVelocity(yaw: number, pitch: number, random?: () => number): Vec3 {
  const d = lookVector(yaw, pitch);
  if (random) {
    const tri = (): number => ARROW_SPREAD * (random() - random());
    d.x += tri();
    d.y += tri();
    d.z += tri();
  }
  return d.scaled(ARROW_SPEED);
}

/** How often an arrow loosed with this rotation from `from` hits, over `samples` scattered flights. */
export function hitChance(world: World, from: Vec3, yaw: number, pitch: number, box: Box, samples = SAMPLES, seed = 1): number {
  const random = seeded(seed);
  let hits = 0;
  for (let i = 0; i < samples; i++) if (flyArrow(world, from, arrowVelocity(yaw, pitch, random), box).hit) hits++;
  return hits / samples;
}

/** The corners of a cage, each with the cell at its bottom and the way out from the crystal. */
function corners(cage: Cage): Array<{ cell: Vec3; out: { x: number; z: number } }> {
  const list: Array<{ cell: Vec3; out: { x: number; z: number } }> = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) list.push({ cell: new Vec3(cage.x + 2 * sx, cage.y, cage.z + 2 * sz), out: { x: sx / Math.SQRT2, z: sz / Math.SQRT2 } });
  return list;
}

const GRID = [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95];

/** A way through: the rotation from `from`, the point of the corner cell's bottom it passes, and how often it hits. */
export interface CageAim {
  yaw: number;
  pitch: number;
  arc: Arc;
  through: Vec3Like;
  chance: number;
  ticks: number;
}

/**
 * The best rotation from the launch point `from` through any corner of the cage into the crystal:
 * every aim point on the corner cells' bottoms (low arc, the high one only if no low one goes
 * through), each with its chance under the scatter. Null when no arrow goes through.
 */
export function aimThroughCage(world: World, cage: Cage, crystal: Entity, from: Vec3, samples = SAMPLES): CageAim | null {
  const box = crystalHitBox(crystal);
  for (const arc of ["low", "high"] as const) {
    let best: CageAim | null = null;
    for (const corner of corners(cage)) {
      // Only from below and outside the corner: the cell's open bottom faces the stand.
      const cx = corner.cell.x + 0.5 - from.x;
      const cz = corner.cell.z + 0.5 - from.z;
      if (cx * corner.out.x + cz * corner.out.z > 0.5 || from.y > corner.cell.y - 0.5) continue;
      for (const u of GRID) {
        for (const w of GRID) {
          const point = new Vec3(corner.cell.x + u, corner.cell.y, corner.cell.z + w);
          const aim = aimAt(from, point, { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, arc);
          if (!aim) continue;
          const straight = flyArrow(world, from, arrowVelocity(aim.yaw, aim.pitch), box);
          if (!straight.hit) continue;
          if (best && best.chance >= 1) continue;
          const chance = hitChance(world, from, aim.yaw, aim.pitch, box, samples);
          if (!best || chance > best.chance) best = { yaw: aim.yaw, pitch: aim.pitch, arc, through: { x: point.x, y: point.y, z: point.z }, chance, ticks: straight.ticks };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/** The rotation the bot will really send for an asked one: mineflayer turns from its current one in steps of 0.15°. */
function turned(current: number, asked: number): number {
  return current + Math.round((asked - current) / TURN_STEP) * TURN_STEP;
}

/** Among the rotations mineflayer can turn to round `aim`, the one that hits most often. */
export function bestTurn(world: World, from: Vec3, aim: CageAim, box: Box, current: { yaw: number; pitch: number }, samples = 48): CageAim {
  let best = aim;
  let bestChance = -1;
  const yaw0 = turned(current.yaw, aim.yaw);
  const pitch0 = turned(current.pitch, aim.pitch);
  for (const dy of [-1, 0, 1]) {
    for (const dp of [-1, 0, 1]) {
      const yaw = yaw0 + dy * TURN_STEP;
      const pitch = pitch0 + dp * TURN_STEP;
      const chance = hitChance(world, from, yaw, pitch, box, samples, 7);
      if (chance > bestChance) {
        bestChance = chance;
        best = { ...aim, yaw, pitch, chance };
      }
    }
  }
  return best;
}

function passable(world: World, p: Vec3): boolean {
  const b = world.getBlock(p) as { shapes?: number[][]; name?: string } | null;
  return !!b && (!b.shapes || b.shapes.length === 0) && b.name !== "lava" && b.name !== "water" && b.name !== "fire";
}

function standsOn(world: World, p: Vec3): boolean {
  const b = world.getBlock(p) as { boundingBox?: string; shapes?: number[][] } | null;
  return !!b && b.boundingBox === "block" && !!b.shapes && b.shapes.some((s) => s[4] >= 1 - 1e-6);
}

/** A stand (the feet's cell) below and outside a corner, and the launch point a bot standing there has. */
export interface CageStand {
  feet: Vec3;
  from: Vec3;
}

/** Cells to stand in below and outside the corners of the cage, nearest to `near` first. */
export function cageStands(world: World, cage: Cage, near: Vec3Like): CageStand[] {
  const stands: CageStand[] = [];
  const seen = new Set<string>();
  for (const corner of corners(cage)) {
    const c = new Vec3(corner.cell.x + 0.5, corner.cell.y, corner.cell.z + 0.5);
    for (let dx = -STAND_MAX; dx <= STAND_MAX; dx++) {
      for (let dz = -STAND_MAX; dz <= STAND_MAX; dz++) {
        const r = Math.hypot(dx, dz);
        if (r < STAND_MIN || r > STAND_MAX) continue;
        // Outward of the corner, within 70° of its diagonal.
        if ((dx * corner.out.x + dz * corner.out.z) / r < Math.cos((70 * Math.PI) / 180)) continue;
        const x = Math.floor(c.x + dx);
        const z = Math.floor(c.z + dz);
        const key = `${x},${z}`;
        if (seen.has(key)) continue;
        for (let y = cage.y - 3; y >= cage.y - 60; y--) {
          const feet = new Vec3(x, y, z);
          if (!passable(world, feet) || !passable(world, feet.offset(0, 1, 0))) continue;
          if (!standsOn(world, feet.offset(0, -1, 0))) continue;
          seen.add(key);
          stands.push({ feet, from: new Vec3(x + 0.5, y + LAUNCH_HEIGHT, z + 0.5) });
          break;
        }
      }
    }
  }
  const d = (s: CageStand): number => Math.hypot(s.feet.x + 0.5 - near.x, s.feet.z + 0.5 - near.z) + Math.abs(s.feet.y - near.y);
  return stands.sort((a, b) => d(a) - d(b));
}

/** A stand with its best way through. */
export interface CagePlan {
  stand: CageStand;
  aim: CageAim;
  /** Stands tried before this one. */
  tried: number;
}

/**
 * The nearest stand (to `near`) from which an arrow goes through the cage often enough, or the best
 * one found within the budget; null when none of them has a way through.
 */
export async function planCageShot(world: World, cage: Cage, crystal: Entity, near: Vec3Like, options: { skip?: Set<string>; budgetMs?: number; maxStands?: number; stats?: { tried: number; timedOut: boolean } } = {}): Promise<CagePlan | null> {
  const started = Date.now();
  const budget = options.budgetMs ?? PLAN_BUDGET_MS;
  let best: CagePlan | null = null;
  let tried = 0;
  for (const stand of cageStands(world, cage, near)) {
    if (options.skip?.has(stand.feet.toString())) continue;
    // A bound by count (the unit test's: a budget the machine's load cannot cut, 4p); the bot's shot has none.
    if (options.maxStands !== undefined && tried >= options.maxStands) break;
    if (Date.now() - started > budget) {
      if (options.stats) options.stats.timedOut = true;
      break;
    }
    if (options.stats) options.stats.tried++;
    // About 8 ms a stand: let the bot's physics and reflexes run in between.
    if (tried % 4 === 3) await new Promise((resolve) => setImmediate(resolve));
    tried++;
    const aim = aimThroughCage(world, cage, crystal, stand.from, 12);
    if (!aim) continue;
    if (!best || aim.chance > best.aim.chance) best = { stand, aim, tried };
    if (aim.chance >= GOOD_CHANCE) break;
  }
  return best;
}

function launchPoint(bot: Bot): Vec3 {
  return bot.entity.position.offset(0, LAUNCH_HEIGHT, 0);
}

/** Draws fully, turns to the rotation, gives it two ticks to reach the server, looses; true when the crystal went. */
async function looseAt(ctx: ActionContext, crystal: Entity, aim: CageAim): Promise<boolean> {
  const { bot } = ctx;
  await equipUnlocked(ctx, "bow");
  stopNavigation(bot);
  await bot.look(aim.yaw, aim.pitch, true);
  bot.activateItem();
  try {
    await sleep(ctx, DRAW_MS);
    await bot.look(aim.yaw, aim.pitch, true);
    await sleep(ctx, 100);
    bot.deactivateItem();
  } finally {
    if (bot.usingHeldItem) bot.deactivateItem();
  }
  const until = Date.now() + aim.ticks * 50 + 800;
  while (Date.now() < until && bot.entities[crystal.id] === crystal) await sleep(ctx, 50);
  return bot.entities[crystal.id] !== crystal;
}

/**
 * Shoots a caged crystal through a corner of its cage without taking a bar: walks to a stand below
 * and outside a corner, and shoots from there with the rotation that hits most often, again from
 * another stand when one does not work out. Throws `unreachable` when no stand within reach of the
 * pillar has a way through.
 */
export async function shootThroughCage(ctx: ActionContext, crystal: Entity, options: ShootOptions = {}): Promise<ShootResult> {
  const { bot } = ctx;
  requireBowAndArrows(bot);
  const cage = crystalCage(bot, crystal);
  if (!cage) throw new ActionError("invalid_argument", "that end_crystal has no cage");
  const maxShots = Math.max(1, Math.min(64, options.shots ?? 8));
  const deadline = Date.now() + (options.timeoutMs ?? 180000);
  const arrows = (): number => bot.inventory.items().filter((i) => i.name === "arrow").reduce((n, i) => n + i.count, 0);
  const arrowsBefore = arrows();
  // Not "end_crystal at (x, y, z)": an error names the blocks in the way so, and only those.
  const where = `standing on the bedrock ${cage.x}, ${cage.y}, ${cage.z}`;
  const skip = new Set<string>();
  let shots = 0;
  let misses = 0;
  while (shots < maxShots) {
    throwIfAborted(ctx);
    if (bot.entities[crystal.id] !== crystal) return { target: "end_crystal", shots, hits: shots > 0 ? 1 : 0, arrowsUsed: arrowsBefore - arrows(), killed: true };
    if (Date.now() > deadline) throw new ActionError("timeout", `the caged end_crystal ${where} is still there after ${shots} arrows`, { shots, hits: 0 });
    if (arrows() === 0) break;
    // A cage opened (a bar of its 73 gone): the plain shot, as for an open crystal, where it has a
    // way. Not through a whole cage: the line through a corner's gap has no room for the scatter
    // (on the real island it took 5 arrows where the search's stand takes 1 or 2).
    const opened = (crystalCage(bot, crystal)?.bars ?? 0) < FULL_CAGE_BARS;
    const still = opened ? findStillShot(bot, crystal) : null;
    if (still) {
      shots++;
      const outcome = await ctx.hand.run(() => shootOnce(ctx, crystal, still.arc));
      if (outcome.killed || bot.entities[crystal.id] !== crystal) return { target: "end_crystal", shots, hits: 1, arrowsUsed: arrowsBefore - arrows(), killed: true };
      if (outcome.held) shots--;
      continue;
    }
    const box = crystalHitBox(crystal);
    let aim = aimThroughCage(bot.world, cage, crystal, launchPoint(bot));
    if (!aim || aim.chance < SHOOT_CHANCE || misses >= 3) {
      if (misses >= 3) skip.add(bot.entity.position.floored().toString());
      const stats = { tried: 0, timedOut: false };
      const plan = await planCageShot(bot.world, cage, crystal, bot.entity.position, { skip, stats });
      if (!plan) {
        // As shoot says it for any block in the way: the bars on the arrow's arc from here.
        const way = blocksInTheWay(bot, crystal);
        const bars = way?.blocks ?? [];
        const named = bars.length > 0 ? `: on the ${way?.arc} arc these are in the arrow's way, ${bars.map((b) => `${b.name} at (${b.position.x}, ${b.position.y}, ${b.position.z})`).join(", ")}` : "";
        throw new ActionError("unreachable", `no way for an arrow through the cage of the end_crystal ${where}: ${stats.timedOut ? `none of the ${stats.tried} stands below its corners searched in ${PLAN_BUDGET_MS / 1000} s has one (not all were searched)` : `none of the stands below its corners within ${STAND_MAX} blocks has one`}; mining a bar of it opens one${named}`, { shots, hits: 0, ...(bars.length > 0 ? { inTheWay: bars, arc: way?.arc } : {}) });
      }
      skip.add(plan.stand.feet.toString());
      misses = 0;
      try {
        await goTo(ctx, plan.stand.feet, { range: 0, timeoutMs: 60000 });
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        continue;
      }
      // Still for a moment: an arrow takes on the shooter's movement.
      await sleep(ctx, 400);
      aim = aimThroughCage(bot.world, cage, crystal, launchPoint(bot));
      if (!aim || aim.chance < SHOOT_CHANCE) continue;
    }
    aim = bestTurn(bot.world, launchPoint(bot), aim, box, { yaw: bot.entity.yaw, pitch: bot.entity.pitch });
    // A calm enderman's eyes on the line: wait for it to move (the body never looks one in the eyes).
    // Nor past a player or a neutral mob near the line (as shootOnce holds its draw for them).
    const blocked = (a: CageAim): boolean => gazeMeetsEnderman(bot, a.yaw, a.pitch) !== null || neutralInLine(bot, crystal, a.through) !== null;
    for (let waited = 0; blocked(aim) && waited < 60; waited++) await sleep(ctx, 100);
    if (blocked(aim)) {
      skip.add(bot.entity.position.floored().toString());
      misses = 3;
      continue;
    }
    shots++;
    const through = aim;
    if (await ctx.hand.run(() => looseAt(ctx, crystal, through))) return { target: "end_crystal", shots, hits: 1, arrowsUsed: arrowsBefore - arrows(), killed: true };
    misses++;
  }
  return { target: "end_crystal", shots, hits: 0, arrowsUsed: arrowsBefore - arrows(), killed: bot.entities[crystal.id] !== crystal };
}
