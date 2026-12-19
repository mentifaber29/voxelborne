import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, type Vec3Like } from "../core/worldState";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { goals, type Movements } from "mineflayer-pathfinder";
import { runGoal, stopNavigation } from "./nav";
import { dragonPerched, isDragon } from "./dragon";
import { mayTurnTo } from "./dragonSeen";
import { describeEntity, type EntityInfo } from "./observe";
import { watchDeath } from "./threats";
import { crystalCage, shootThroughCage } from "./crystalShot";
import { gazeMeetsEnderman } from "./gaze";
import { BOW_LOCK_ARROWS, arrowsCarried, bowLockReason } from "./bowLock";
import { simpleJumpsOnly } from "./jumps";

/** A fully drawn bow: 20 ticks of drawing give power 1, an arrow speed of 3 blocks per tick. */
export const ARROW_SPEED = 3;
const ARROW_GRAVITY = 0.05;
const ARROW_DRAG = 0.99;
/** The arrow leaves 0.1 below the eyes. */
const LAUNCH_BELOW_EYES = 0.1;
const EYE_HEIGHT = 1.62;
/** Longer than any shot the bot takes: past this many ticks the arrow is treated as lost. */
const MAX_FLIGHT_TICKS = 100;
/** A full draw is 20 ticks; a little more covers lag. */
const DRAW_MS = 1150;
/**
 * The target the client sees is a tick behind the server, and the arrow leaves on the server's
 * next tick after the release: measured on a target walking across the line of fire, the lead
 * fell short by about this much.
 */
const LEAD_EXTRA_TICKS = 1.5;
/** Farther than this a shot is not tried: the spread makes a hit unlikely and a miss wastes an arrow. */
export const MAX_SHOT_DISTANCE = 40;
/**
 * For a target 2 blocks wide (an end crystal) the spread still hits from further: the highest
 * crystals stand 41 to 45 blocks above the ground beside their pillars.
 */
export const WIDE_MAX_SHOT_DISTANCE = 64;

/** The furthest a shot at this target is tried. */
export function maxShotDistance(target: Entity): number {
  return (target.width ?? 0.6) >= 1.5 ? WIDE_MAX_SHOT_DISTANCE : MAX_SHOT_DISTANCE;
}

/**
 * Targets that are no mob: never hurt, never dying, an arrow simply destroys them. The client
 * sees an end crystal only go (no hurt, no death); that it went right after a shot is the hit.
 */
const DESTROYED_BY_A_HIT = new Set(["end_crystal"]);

export function destroyedByAHit(entity: Entity): boolean {
  return DESTROYED_BY_A_HIT.has(entity.name ?? "");
}

/** The low arc rises straight at the target; the high arc is lobbed and comes down onto it from above. */
export type Arc = "low" | "high";

export interface Aim {
  yaw: number;
  pitch: number;
  /** Ticks the arrow needs to the aimed-at point. */
  ticks: number;
  /** The point aimed at (with lead). */
  point: Vec3Like;
}

/**
 * Where an arrow shot with this pitch is when it has covered `distance` blocks horizontally:
 * its height relative to the launch point and the tick count, or null if it falls first.
 * Each tick the arrow moves, then slows by 1 % and drops 0.05 blocks per tick of speed, as in the game.
 */
export function arrowHeightAt(pitch: number, distance: number, speed = ARROW_SPEED): { dy: number; ticks: number } | null {
  let horizontal = Math.cos(pitch) * speed;
  let vertical = Math.sin(pitch) * speed;
  let x = 0;
  let y = 0;
  for (let tick = 1; tick <= MAX_FLIGHT_TICKS; tick++) {
    const nextX = x + horizontal;
    const nextY = y + vertical;
    if (nextX >= distance) {
      const f = (distance - x) / (nextX - x);
      return { dy: y + (nextY - y) * f, ticks: tick - 1 + f };
    }
    x = nextX;
    y = nextY;
    horizontal *= ARROW_DRAG;
    vertical = vertical * ARROW_DRAG - ARROW_GRAVITY;
    if (y < -64) return null;
  }
  return null;
}

/**
 * The flattest pitch that puts the arrow through a point `distance` blocks away horizontally
 * and `height` blocks above the launch point, or null when no pitch reaches it.
 */
export function solvePitch(distance: number, height: number, speed = ARROW_SPEED, arc: Arc = "low"): { pitch: number; ticks: number } | null {
  if (distance < 0.01) return { pitch: height >= 0 ? Math.PI / 2 - 0.01 : -Math.PI / 2 + 0.01, ticks: Math.abs(height) / speed };
  const miss = (pitch: number): number => {
    const at = arrowHeightAt(pitch, distance, speed);
    return at ? at.dy - height : -Infinity;
  };
  if (arc === "high") return solveHighPitch(distance, miss, speed);
  // The low arc: the first pitch, from straight down upwards, at which the arrow reaches the
  // height. Close up and steep (an end crystal 30 up on its pillar) that pitch lies far above the
  // 40 degrees at which the height stops growing for a long shot.
  const step = (2 * Math.PI) / 180;
  let lo = -Math.PI / 2 + 0.001;
  let hi = lo;
  while (miss(hi) < 0) {
    lo = hi;
    hi += step;
    if (hi >= Math.PI / 2 - 0.001) return null;
  }
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (miss(mid) > 0) hi = mid;
    else lo = mid;
  }
  const at = arrowHeightAt(hi, distance, speed);
  return at ? { pitch: hi, ticks: at.ticks } : null;
}

/**
 * The steepest pitch that still reaches the point: from straight up downwards, the first pitch at
 * which the arrow comes down at or above it. The arrow drops onto the target from above, past the
 * edge of the pillar a crystal stands on.
 */
function solveHighPitch(distance: number, miss: (pitch: number) => number, speed: number): { pitch: number; ticks: number } | null {
  const step = (2 * Math.PI) / 180;
  let short = Math.PI / 2 - 0.001;
  let reaches = short - step;
  while (miss(reaches) < 0) {
    short = reaches;
    reaches -= step;
    if (reaches <= 0) return null;
  }
  for (let i = 0; i < 50; i++) {
    const mid = (short + reaches) / 2;
    if (miss(mid) >= 0) reaches = mid;
    else short = mid;
  }
  const at = arrowHeightAt(reaches, distance, speed);
  // A lob that needs longer than MAX_FLIGHT_TICKS ends at that limit, not on the point.
  return at && Math.abs(miss(reaches)) <= 0.1 ? { pitch: reaches, ticks: at.ticks } : null;
}

/**
 * The aim for a shot from `from` (the launch point) at a target now at `target` and moving with
 * `velocity` blocks per tick: the target is led by the flight time, found by a few rounds of
 * aim, flight time, new target point.
 */
export function aimAt(from: Vec3Like, target: Vec3Like, velocity: Vec3Like = { x: 0, y: 0, z: 0 }, speed = ARROW_SPEED, extraTicks = 0, arc: Arc = "low"): Aim | null {
  let point = { ...target };
  let solution: { pitch: number; ticks: number } | null = null;
  for (let round = 0; round < 4; round++) {
    const dx = point.x - from.x;
    const dz = point.z - from.z;
    solution = solvePitch(Math.hypot(dx, dz), point.y - from.y, speed, arc);
    if (!solution) return null;
    const lead = solution.ticks + extraTicks;
    point = { x: target.x + velocity.x * lead, y: target.y + velocity.y * lead, z: target.z + velocity.z * lead };
  }
  if (!solution) return null;
  const dx = point.x - from.x;
  const dz = point.z - from.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: solution.pitch, ticks: solution.ticks, point };
}

/** Recent positions of an entity, to tell its velocity. */
export class MotionTracker {
  private samples: Array<{ t: number; p: Vec3Like }> = [];

  note(position: Vec3Like, now = Date.now()): void {
    this.samples.push({ t: now, p: { x: position.x, y: position.y, z: position.z } });
    while (this.samples.length > 2 && now - this.samples[0].t > 600) this.samples.shift();
  }

  /** Blocks per tick over the last half second or so; zero until there are two samples. */
  velocity(): Vec3Like {
    if (this.samples.length < 2) return { x: 0, y: 0, z: 0 };
    const a = this.samples[0];
    const b = this.samples[this.samples.length - 1];
    const ticks = (b.t - a.t) / 50;
    if (ticks < 1) return { x: 0, y: 0, z: 0 };
    // A jump of more than 2 blocks a tick is a teleport, not motion.
    const v = { x: (b.p.x - a.p.x) / ticks, y: (b.p.y - a.p.y) / ticks, z: (b.p.z - a.p.z) / ticks };
    return Math.hypot(v.x, v.y, v.z) > 2 ? { x: 0, y: 0, z: 0 } : v;
  }
}

/** A bow and arrows carried, and the bow free to shoot (6h: not locked for the End, bowLock.ts; 13o: at this target, a ghast free). */
export function carriesBow(bot: Bot, target?: { name?: string } | string | null): boolean {
  return holdsBowAndArrows(bot) && bowLockReason(bot, target) === null;
}

/** A bow and arrows carried, locked or not. */
export function holdsBowAndArrows(bot: Bot): boolean {
  const inv = countInventory(bot.inventory.slots);
  return (inv.bow ?? 0) > 0 && (inv.arrow ?? 0) > 0;
}

/**
 * 6h: the bow locked for the End (bowLock.ts) refuses a shot, as missing_item: the arrows a dragon run keeps. 11k: the
 * data names the lock's line (lockedUnder), not a need: the End needs no count of arrows.
 */
function refuseLockedBow(bot: Bot, target?: Entity): void {
  const locked = bowLockReason(bot, target);
  if (locked) throw new ActionError("missing_item", locked, { item: "arrow", lockedUnder: BOW_LOCK_ARROWS, have: arrowsCarried(bot), bowLocked: true });
}

function launchPoint(bot: Bot): Vec3 {
  return bot.entity.position.offset(0, EYE_HEIGHT - LAUNCH_BELOW_EYES, 0);
}

/** The middle of the entity's body, where an arrow is most likely to hit. */
function bodyCentre(entity: Entity): Vec3 {
  return entity.position.offset(0, (entity.height ?? 1.8) * 0.5, 0);
}

/** A point on the target's height: 0 its feet, 0.5 its middle, 1 its top. */
function pointOn(entity: Entity, share: number): Vec3 {
  return entity.position.offset(0, (entity.height ?? 1.8) * share, 0);
}

/**
 * Heights on a target an arrow is aimed at, as shares of its height: the middle first, then the
 * upper and the lower part. An arrow that enters its box anywhere hits; a blaze whose middle is
 * behind a ledge often shows its head or its rods (4m).
 */
const AIM_HEIGHTS = [0.5, 0.8, 0.25];

/**
 * The share of the target's height to aim at from `from` (a launch point): the first of
 * AIM_HEIGHTS whose arrow, on the low arc, reaches the target's box with no block on its way.
 * Null when none does. Before 4m a single straight line from the eyes to the middle decided, and
 * in 5b's and 5e's Nether runs a blaze in sight had "no clear shot" 156 times.
 */
export function lineHeight(bot: Bot, from: Vec3, entity: Entity): number | null {
  for (const share of AIM_HEIGHTS) {
    const aim = aimAt(from, pointOn(entity, share), { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, "low");
    if (aim && pathClear(bot, from, aim, entity)) return share;
  }
  return null;
}

/** The launch point of a bot standing in `cell`. */
function launchFrom(cell: Vec3Like): Vec3 {
  return new Vec3(cell.x + 0.5, cell.y + EYE_HEIGHT - LAUNCH_BELOW_EYES, cell.z + 0.5);
}

/** How far around the bot a spot to shoot from is looked for, across and up or down. */
export const SPOT_RADIUS = 6;
const SPOT_RISE = 2;
/** Not stood on: they burn, hurt or give way. */
const BAD_FLOOR = new Set(["lava", "fire", "soul_fire", "magma_block", "campfire", "soul_campfire", "cactus", "sweet_berry_bush", "powder_snow", "pointed_dripstone", "scaffolding"]);
/** Not stood in. */
const BAD_CELL = new Set(["lava", "fire", "soul_fire", "water", "powder_snow", "cobweb", "sweet_berry_bush", "nether_portal", "end_portal", "end_gateway"]);

function standable(bot: Bot, cell: Vec3): boolean {
  const floor = bot.blockAt(cell.offset(0, -1, 0));
  const feet = bot.blockAt(cell);
  const head = bot.blockAt(cell.offset(0, 1, 0));
  if (!floor || !feet || !head) return false;
  if (floor.boundingBox !== "block" || BAD_FLOOR.has(floor.name)) return false;
  return feet.boundingBox === "empty" && head.boundingBox === "empty" && !BAD_CELL.has(feet.name) && !BAD_CELL.has(head.name);
}

/**
 * Cells within SPOT_RADIUS of the bot it could stand in and shoot the target from, nearest first:
 * a floor, room for its body, nothing that burns, and an arrow's way to the target from its eyes
 * there. What a player does when the line is blocked: steps out of the trench, to the ledge's edge,
 * round the block in the way. In 5b's and 5e's Nether runs the block in the way was within 2 blocks
 * of the eyes in 55 of 156 "no clear shot"s, within 5 in 125.
 */
export function shootingSpots(bot: Bot, target: Entity, radius = SPOT_RADIUS, looked?: { cells: number }): Array<{ cell: Vec3; share: number; distance: number }> {
  const feet = bot.entity.position.floored();
  const reach = maxShotDistance(target);
  const middle = bodyCentre(target);
  const found: Array<{ cell: Vec3; share: number; distance: number }> = [];
  for (let dy = -SPOT_RISE; dy <= SPOT_RISE; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (dx * dx + dz * dz > radius * radius || (dx === 0 && dy === 0 && dz === 0)) continue;
        const cell = feet.offset(dx, dy, dz);
        if (!standable(bot, cell)) continue;
        if (looked) looked.cells += 1;
        const from = launchFrom(cell);
        const toTarget = from.distanceTo(middle);
        if (toTarget > reach || toTarget < 2) continue;
        const share = lineHeight(bot, from, target);
        if (share === null) continue;
        found.push({ cell, share, distance: Math.hypot(dx, dy * 1.5, dz) });
      }
    }
  }
  return found.sort((a, b) => a.distance - b.distance);
}

/** How far past the target a missing arrow is still dangerous to whoever stands there. */
const LINE_BEHIND_TARGET = 8;
/** A neutral mob this close to the line of fire is not shot past. */
const LINE_CLEARANCE = 1.5;

/**
 * A neutral mob (a zombified piglin, an enderman, a piglin while the bot wears gold) or a player
 * standing near the line of fire, from the bow to some blocks past the target, or null. An arrow
 * that misses, or one it walks into, makes the whole group of zombified piglins angry.
 */
export function neutralInLine(bot: Bot, target: Entity, aimPoint?: Vec3Like): EntityInfo | null {
  const from = launchPoint(bot);
  const to = aimPoint ? new Vec3(aimPoint.x, aimPoint.y, aimPoint.z) : bodyCentre(target);
  const length = from.distanceTo(to);
  if (length < 0.01) return null;
  const unit = to.minus(from).scaled(1 / length);
  const reach = length + LINE_BEHIND_TARGET;
  for (const other of Object.values(bot.entities)) {
    if (other === bot.entity || other.id === target.id || !other.position) continue;
    const info = describeEntity(bot, other);
    if (info.kind !== "neutral" && info.kind !== "player") continue;
    const c = bodyCentre(other);
    const along = Math.max(0, Math.min(reach, c.minus(from).dot(unit)));
    if (c.distanceTo(from.plus(unit.scaled(along))) < LINE_CLEARANCE) return info;
  }
  return null;
}

/**
 * The game finds an arrow's hit on an entity along the arrow's move each tick, against the entity's
 * box grown by 0.3 all round.
 */
const ARROW_HIT_GROW = 0.3;

/**
 * Where on the way from `a` to `b` (0 to 1) the arrow enters the target's box as the game grows it,
 * or null if it does not. The way is checked as a whole: an arrow moves 3 blocks a tick, and a
 * blaze is 0.6 wide (4m: only the ends of each tick's move were checked before, which a crystal's
 * 2 blocks caught and a blaze's box seldom did).
 */
function entersBox(a: Vec3, b: Vec3, target: Entity): number | null {
  const half = (target.width ?? 0.6) / 2 + ARROW_HIT_GROW;
  const t = target.position;
  const lo = [t.x - half, t.y - ARROW_HIT_GROW, t.z - half];
  const hi = [t.x + half, t.y + (target.height ?? 1.8) + ARROW_HIT_GROW, t.z + half];
  const start = [a.x, a.y, a.z];
  const d = [b.x - a.x, b.y - a.y, b.z - a.z];
  let enter = 0;
  let leave = 1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (start[i] < lo[i] || start[i] > hi[i]) return null;
      continue;
    }
    let t0 = (lo[i] - start[i]) / d[i];
    let t1 = (hi[i] - start[i]) / d[i];
    if (t0 > t1) [t0, t1] = [t1, t0];
    enter = Math.max(enter, t0);
    leave = Math.min(leave, t1);
    if (enter > leave) return null;
  }
  return enter;
}

/** A block as a raycast's matcher gets it, and the iterator that can test the ray against its shapes. */
type ShapedBlock = { position: Vec3; shapes: number[][]; face?: number; intersect?: Vec3 };
type ShapeTest = { intersect(shapes: number[][], position: Vec3): { pos: Vec3; face: number } | null };

/**
 * True when the ray meets the block's real shapes (a fence post, a bar, a slab, not the whole cell),
 * as the raycast without a matcher tests them (and the server's collider clip for an arrow); it keeps
 * where, as that raycast does. With a matcher prismarine takes the matcher's word alone: before 4m
 * every fence, bar, slab and stair on an arrow's way counted as a full cube.
 */
function hitsShapes(block: ShapedBlock, iter: ShapeTest): boolean {
  const hit = iter.intersect(block.shapes, block.position);
  if (!hit) return false;
  block.face = hit.face;
  block.intersect = hit.pos;
  return true;
}

/** A raycast matcher for the blocks not seen yet whose shapes the ray meets (prismarine passes the iterator second; its typings do not say so). */
function unseenShapes(seen: Set<string>): (block: Block) => boolean {
  const matcher = (b: ShapedBlock, iter: ShapeTest): boolean => !seen.has(b.position.toString()) && hitsShapes(b, iter);
  return matcher as unknown as (block: Block) => boolean;
}

/** How far along a raycast from `from` its hit lies: at its hit point, else at the near side of the block. */
function hitDistance(from: Vec3, hit: { position: Vec3; intersect?: Vec3 }): number {
  if (hit.intersect) return from.distanceTo(hit.intersect);
  return Math.max(0, from.distanceTo(hit.position.offset(0.5, 0.5, 0.5)) - 0.5);
}

/**
 * True when nothing solid lies on the arrow's path for this aim, tick by tick along its arc, up to
 * where it enters the target's box. A straight line from the ground to a crystal on its pillar
 * clips the pillar's top edge although the lobbed arrow passes well above it.
 */
export function pathClear(bot: Bot, from: Vec3, aim: Aim, target: Entity): boolean {
  const dirX = -Math.sin(aim.yaw);
  const dirZ = -Math.cos(aim.yaw);
  const half = (target.width ?? 0.6) / 2;
  const tall = target.height ?? 1.8;
  const t = target.position;
  const inside = (p: Vec3): boolean => Math.abs(p.x - t.x) <= half && Math.abs(p.z - t.z) <= half && p.y >= t.y && p.y <= t.y + tall;
  const horizontalToTarget = Math.hypot(t.x - from.x, t.z - from.z);
  let horizontal = Math.cos(aim.pitch) * ARROW_SPEED;
  let vertical = Math.sin(aim.pitch) * ARROW_SPEED;
  let at = from.clone();
  let travelled = 0;
  for (let tick = 0; tick < MAX_FLIGHT_TICKS; tick++) {
    const next = at.offset(dirX * horizontal, vertical, dirZ * horizontal);
    const step = next.minus(at);
    const length = step.norm();
    const entry = entersBox(at, next, target);
    if (length > 0.001) {
      const hit = bot.world.raycast(at, step.scaled(1 / length), length) as { position: Vec3; intersect?: Vec3 } | null;
      if (hit && (entry === null || hitDistance(at, hit) < entry * length)) return inside(new Vec3(hit.position.x + 0.5, hit.position.y + 0.5, hit.position.z + 0.5));
    }
    if (entry !== null) return true;
    travelled += horizontal;
    if (travelled > horizontalToTarget + half + 1) return false;
    at = next;
    horizontal *= ARROW_DRAG;
    vertical = vertical * ARROW_DRAG - ARROW_GRAVITY;
  }
  return false;
}

/**
 * The aim for a target that keeps still and dies of one hit (an end crystal): the low arc if its
 * path is clear, else the high arc if that one's is, else null.
 */
export function findStillShot(bot: Bot, target: Entity): { aim: Aim; arc: Arc } | null {
  const from = launchPoint(bot);
  for (const arc of ["low", "high"] as const) {
    const aim = aimAt(from, bodyCentre(target), { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, arc);
    if (aim && pathClear(bot, from, aim, target)) return { aim, arc };
  }
  return null;
}

/** A block on an arrow's way. */
export interface BlockInTheWay {
  name: string;
  position: Vec3Like;
}

/**
 * Every block the arrow's path for this aim runs through, tick by tick along its arc, up to where
 * it enters the target's box (`reached`), or until the arrow is past it or has fallen.
 */
export function blocksOnPath(bot: Bot, from: Vec3, aim: Aim, target: Entity, limit = 12): { blocks: BlockInTheWay[]; reached: boolean } {
  const dirX = -Math.sin(aim.yaw);
  const dirZ = -Math.cos(aim.yaw);
  const half = (target.width ?? 0.6) / 2;
  const tall = target.height ?? 1.8;
  const t = target.position;
  const inside = (p: Vec3Like): boolean => Math.abs(p.x - t.x) <= half && Math.abs(p.z - t.z) <= half && p.y >= t.y && p.y <= t.y + tall;
  const horizontalToTarget = Math.hypot(t.x - from.x, t.z - from.z);
  const seen = new Set<string>();
  const blocks: BlockInTheWay[] = [];
  let horizontal = Math.cos(aim.pitch) * ARROW_SPEED;
  let vertical = Math.sin(aim.pitch) * ARROW_SPEED;
  let at = from.clone();
  let travelled = 0;
  for (let tick = 0; tick < MAX_FLIGHT_TICKS && blocks.length < limit; tick++) {
    const next = at.offset(dirX * horizontal, vertical, dirZ * horizontal);
    const step = next.minus(at);
    const length = step.norm();
    if (length > 0.001) {
      const entry = entersBox(at, next, target);
      for (;;) {
        const hit = bot.world.raycast(at, step.scaled(1 / length), length, unseenShapes(seen)) as { name?: string; position: Vec3; intersect?: Vec3 } | null;
        if (!hit) break;
        if (entry !== null && hitDistance(at, hit) >= entry * length) return { blocks, reached: true };
        if (inside({ x: hit.position.x + 0.5, y: hit.position.y + 0.5, z: hit.position.z + 0.5 })) return { blocks, reached: true };
        seen.add(hit.position.toString());
        blocks.push({ name: hit.name ?? "block", position: { x: hit.position.x, y: hit.position.y, z: hit.position.z } });
        if (blocks.length >= limit) break;
      }
      if (entry !== null) return { blocks, reached: true };
    }
    if (inside(next)) return { blocks, reached: true };
    travelled += horizontal;
    if (travelled > horizontalToTarget + half + 1) break;
    at = next;
    horizontal *= ARROW_DRAG;
    vertical = vertical * ARROW_DRAG - ARROW_GRAVITY;
  }
  return { blocks, reached: false };
}

/**
 * What stands in the way of a still target: every block on the low arc's path, so that all of them
 * can be cleared in one go (a cage's bars), or on the high arc's when the low one cannot reach it.
 * Measured on a caged crystal from the ground 25 out: through the side, with its one bar mined, one
 * arrow did it; lobbed through the one roof bar mined above it, 3 arrows of 3 missed.
 */
export function blocksInTheWay(bot: Bot, target: Entity): { arc: Arc; blocks: BlockInTheWay[] } | null {
  const from = launchPoint(bot);
  for (const arc of ["low", "high"] as const) {
    const aim = aimAt(from, bodyCentre(target), { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, arc);
    if (!aim) continue;
    const path = blocksOnPath(bot, from, aim, target);
    if (path.reached) return { arc, blocks: path.blocks };
  }
  return null;
}

const at = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

/**
 * ": iron_bars at (x, y, z) in the way" for the first block on the straight line to the target, or
 * "". For a still target, every block on the arrow's path instead, as the arrow flies.
 */
function blockInTheWay(bot: Bot, entity: Entity): { text: string; blocks?: BlockInTheWay[]; arc?: Arc } {
  if (destroyedByAHit(entity)) {
    const way = blocksInTheWay(bot, entity);
    if (way && way.blocks.length > 0) {
      const list = way.blocks.map((b) => `${b.name} at ${at(b.position)}`).join(", ");
      return { text: `: on the ${way.arc} arc ${way.blocks.length === 1 ? "this block is" : `these ${way.blocks.length} blocks are`} in the arrow's way, ${list}`, blocks: way.blocks, arc: way.arc };
    }
  }
  const from = launchPoint(bot);
  const to = bodyCentre(entity);
  const hit = bot.world.raycast(from, to.minus(from).normalize(), from.distanceTo(to)) as { name?: string; position: Vec3 } | null;
  return { text: hit ? `: ${hit.name ?? "a block"} at ${at(hit.position)} in the way` : "" };
}

/** True when an arrow from where the bot stands has a way to some part of the target (lineHeight). */
export function lineToTarget(bot: Bot, entity: Entity): boolean {
  return lineHeight(bot, launchPoint(bot), entity) !== null;
}

/** True when nothing solid lies between the bot's eyes and the target's body. */
export function clearShot(bot: Bot, entity: Entity): boolean {
  const from = launchPoint(bot);
  const to = bodyCentre(entity);
  const distance = from.distanceTo(to);
  const hit = bot.world.raycast(from, to.minus(from).normalize(), distance);
  return !hit;
}

export interface ShotOutcome {
  hit: boolean;
  killed: boolean;
  /** The draw was given up without loosing the arrow: a neutral mob stayed in the line of fire. */
  held?: boolean;
}

/**
 * Draws, aims (leading a moving target, re-aiming while drawing) and looses one arrow, then waits
 * for it to land. Does not take the hand lock: for actions that already hold it.
 */
export async function shootOnce(ctx: ActionContext, entity: Entity, arc: Arc = "low", share = 0.5): Promise<ShotOutcome> {
  const { bot } = ctx;
  refuseLockedBow(bot, entity);
  await equipUnlocked(ctx, "bow");
  stopNavigation(bot);
  const motion = new MotionTracker();
  const death = watchDeath(bot, entity);
  let hit = false;
  const onHurt = (hurt: Entity, source?: Entity): void => {
    if (hurt?.id === entity.id && source === bot.entity) hit = true;
  };
  bot.on("entityHurt", onHurt);
  let aim: Aim | null = null;
  try {
    bot.activateItem();
    const drawEnds = Date.now() + DRAW_MS;
    while (Date.now() < drawEnds) {
      throwIfAborted(ctx);
      motion.note(entity.position);
      aim = aimAt(launchPoint(bot), pointOn(entity, share), motion.velocity(), ARROW_SPEED, LEAD_EXTRA_TICKS, arc);
      if (aim) await bot.look(aim.yaw, aim.pitch, true);
      await sleep(ctx, 50);
    }
    if (!aim) {
      bot.deactivateItem();
      return { hit: false, killed: false };
    }
    // Something neutral walked into the line: hold the draw a moment; cancel it if the line stays blocked.
    for (let held = 0; (neutralInLine(bot, entity, aim.point) || gazeMeetsEnderman(bot, aim.yaw, aim.pitch)) && held < 10; held++) {
      await sleep(ctx, 100);
      motion.note(entity.position);
      aim = aimAt(launchPoint(bot), pointOn(entity, share), motion.velocity(), ARROW_SPEED, LEAD_EXTRA_TICKS, arc) ?? aim;
      if (aim) await bot.look(aim.yaw, aim.pitch, true);
    }
    if (!aim || neutralInLine(bot, entity, aim.point) || gazeMeetsEnderman(bot, aim.yaw, aim.pitch)) {
      // Another hotbar slot ends the draw without loosing the arrow.
      bot.setQuickBarSlot((bot.quickBarSlot + 1) % 9);
      return { hit: false, killed: false, held: true };
    }
    // The server takes the direction from the last rotation it got; give it a tick to arrive.
    await bot.look(aim.yaw, aim.pitch, true);
    await sleep(ctx, 60);
    bot.deactivateItem();
    const landed = Date.now() + aim.ticks * 50 + 600;
    const gone = (): boolean => destroyedByAHit(entity) && bot.entities[entity.id] !== entity;
    while (Date.now() < landed && !hit && !gone()) await sleep(ctx, 50);
    if (gone()) return { hit: true, killed: true };
    // The death event follows the hit within a tick or two.
    if (hit) await sleep(ctx, 300);
    return { hit, killed: death.dead() };
  } finally {
    death.dispose();
    bot.removeListener("entityHurt", onHurt);
    if (bot.usingHeldItem) bot.deactivateItem();
  }
}

export interface ShootResult {
  target: string;
  shots: number;
  hits: number;
  arrowsUsed: number;
  killed: boolean;
  /** 6h: stopped when the arrows fell under the stack a dragon run keeps for the End (bowLock.ts): why. */
  bowLocked?: string;
}

export interface ShootOptions {
  /** Arrows to loose at most. Default 8. */
  shots?: number;
  timeoutMs?: number;
  /** How long to wait for a clear line before giving up. Default 6 s; a reflex under fire waits 1 s. */
  waitForLineMs?: number;
  /** Heal before starting a fight the bot is too hurt for (default true, for programs). */
  heal?: boolean;
  /**
   * With no line from where it stands, step to a spot nearby that has one (default true): within
   * SPOT_RADIUS, up to MAX_STEPS_FOR_A_LINE times in one call.
   */
  moveForLine?: boolean;
}

/** Steps to a spot with a line in one `shoot`. */
const MAX_STEPS_FOR_A_LINE = 3;

/**
 * How the bot may move for such a step: it walks, nothing else. No digging (walled in, the step dug
 * out through the stone), no blocks placed, no drop of more than 2. 10c, the owner's word: the simple jumps (over a gap
 * one wide, jumps.ts), not the long ones (no parkour at all before).
 */
export function stepMovements(usual: Movements): Movements {
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual) as Movements & { scafoldingBlocks: number[] };
  m.canDig = false;
  m.scafoldingBlocks = [];
  m.allow1by1towers = false;
  simpleJumpsOnly(m, usual);
  m.maxDropDown = 2;
  return m;
}
/** A target that moves may come back into the line by itself: this long before the bot steps. */
const LOOK_BEFORE_STEPPING_MS = 800;
const STEP_FOR_A_LINE_MS = 8000;

/** What `shoot` and the reflexes need to know before the first arrow; throws when it cannot shoot at all. */
export function requireBowAndArrows(bot: Bot): void {
  const inv = countInventory(bot.inventory.slots);
  if (!inv.bow) throw new ActionError("missing_item", "no bow in the inventory", { item: "bow" });
  if (!inv.arrow) throw new ActionError("missing_item", "no arrows in the inventory", { item: "arrow" });
}

/**
 * Shoots arrows at an entity until it is dead, `shots` arrows are gone, or the time is up. Each
 * arrow is aimed with the arc and leads a moving target. Waits for a clear line instead of
 * shooting into a wall; stops with `unreachable` after 6 s without one.
 */
export async function shoot(ctx: ActionContext, target: Entity, options: ShootOptions = {}): Promise<ShootResult> {
  const { bot } = ctx;
  requireBowAndArrows(bot);
  refuseLockedBow(bot, target);
  if (destroyedByAHit(target) && crystalCage(bot, target)) return shootThroughCage(ctx, target, options);
  const maxShots = Math.max(1, Math.min(64, options.shots ?? 8));
  const deadline = Date.now() + (options.timeoutMs ?? 60000);
  const arrowsBefore = countInventory(bot.inventory.slots).arrow ?? 0;
  const name = target.name ?? "target";
  let shots = 0;
  let hits = 0;
  let destroyed = false;
  const reach = maxShotDistance(target);
  const death = watchDeath(bot, target);
  let steps = 0;
  /** Steps that got there, and spots with a line the bot could not walk to. */
  let arrived = 0;
  let unwalkable = 0;
  /** Cells to stand on the last search looked at; `searched` once a search ran in this call. */
  const looked = { cells: 0 };
  let searched = false;
  const tried = new Set<string>();
  let lockedNow: string | null = null;
  try {
    await ctx.hand.run(async () => {
      let blockedSince: number | null = null;
      while (shots < maxShots && !death.dead() && !destroyed) {
        throwIfAborted(ctx);
        if (death.gone()) throw new ActionError("not_found", `the ${name} went out of sight before it died`, { shots, hits });
        if (Date.now() > deadline) throw new ActionError("timeout", `${name} is still alive after ${shots} arrows`, { shots, hits });
        if ((countInventory(bot.inventory.slots).arrow ?? 0) === 0) break;
        // 6h: under the stack a dragon run keeps for the End the shooting stops (bowLock.ts).
        if ((lockedNow = bowLockReason(bot, target))) break;
        // Sitting on the exit portal the dragon takes no arrows (measured: one did 0).
        if (isDragon(target) && dragonPerched(bot, target)) {
          throw new ActionError("unreachable", "the dragon sits on the exit portal, where arrows do nothing to it; a sword on its head does (mc.attack)", { shots, hits });
        }
        const distance = bot.entity.position.distanceTo(target.position);
        // A crystal keeps still: its shot may be lobbed over the edge of its pillar.
        const still = destroyedByAHit(target) && distance <= reach ? findStillShot(bot, target) : null;
        const share = destroyedByAHit(target) ? null : lineHeight(bot, launchPoint(bot), target);
        const clear = destroyedByAHit(target) ? still !== null : share !== null;
        const inLine = distance <= reach && clear ? neutralInLine(bot, target, share !== null ? pointOn(target, share) : undefined) : null;
        if (distance > reach || !clear || inLine) {
          blockedSince ??= Date.now();
          // No line from here: a step to a spot nearby that has one, as a player steps out of the
          // trench or to the ledge's edge (4m; before, the bot waited 6 s where it stood and gave up).
          if (!clear && !destroyedByAHit(target) && (options.moveForLine ?? true) && steps < MAX_STEPS_FOR_A_LINE && distance <= reach + SPOT_RADIUS && Date.now() - blockedSince >= LOOK_BEFORE_STEPPING_MS) {
            looked.cells = 0;
            searched = true;
            const spot = shootingSpots(bot, target, SPOT_RADIUS, looked).find((s) => !tried.has(s.cell.toString()));
            if (spot) {
              tried.add(spot.cell.toString());
              steps += 1;
              const usual = bot.pathfinder.movements;
              bot.pathfinder.setMovements(stepMovements(usual));
              try {
                await runGoal(ctx, new goals.GoalBlock(spot.cell.x, spot.cell.y, spot.cell.z), STEP_FOR_A_LINE_MS, `a step to (${spot.cell.x}, ${spot.cell.y}, ${spot.cell.z}), which has a line to the ${name}`);
                // The pathfinder can end its walk without a way there and without an error.
                const here = bot.entity.position.floored();
                if (here.x === spot.cell.x && here.z === spot.cell.z && Math.abs(bot.entity.position.y - spot.cell.y) < 0.6) arrived += 1;
                else unwalkable += 1;
              } catch (error) {
                if (ctx.signal.aborted) throw error;
                unwalkable += 1;
              } finally {
                bot.pathfinder.setMovements(usual);
              }
              blockedSince = Date.now();
              continue;
            }
          }
          const patience = options.waitForLineMs ?? 6000;
          if (Date.now() - blockedSince > patience) {
            const way = !inLine && distance <= reach ? blockInTheWay(bot, target) : null;
            // Said only from a search that ran (5f review: it said "no spot" with no search, or a stale count).
            const stepped =
              arrived > 0
                ? `; ${arrived} step${arrived === 1 ? "" : "s"} to spots with a line did not keep one`
                : unwalkable > 0
                  ? `; no spot within ${SPOT_RADIUS} blocks with a line can be walked to (${unwalkable} tried)`
                  : searched
                    ? `; no spot within ${SPOT_RADIUS} blocks has one either (${looked.cells} to stand on looked at)`
                    : "";
            const why = inLine
              ? `a ${inLine.name} ${inLine.distance} blocks away stands in the line of fire`
              : distance > reach
                ? `${name} is ${Math.round(distance)} blocks away, beyond the ${reach} a shot is tried from`
                : `no clear shot at ${name} (${Math.round(distance)} blocks away)${way?.text ?? ""}${stepped}`;
            throw new ActionError("unreachable", `${why} for ${Math.round(patience / 1000)} s`, { shots, hits, ...(way?.blocks ? { inTheWay: way.blocks, arc: way.arc } : {}) });
          }
          // dive1 (dragonSeen.ts): the dragon is turned to only while the eyes see it, not through the blocks in the line's way.
          if (mayTurnTo(bot, target)) await bot.lookAt(bodyCentre(target), true);
          await sleep(ctx, 250);
          continue;
        }
        const outcome = await shootOnce(ctx, target, still?.arc ?? "low", share ?? 0.5);
        if (outcome.held) {
          // Not shot: as blocked as a wall in the way.
          blockedSince ??= Date.now();
          const patience = options.waitForLineMs ?? 6000;
          if (Date.now() - blockedSince > patience) {
            const neutral = neutralInLine(bot, target);
            throw new ActionError("unreachable", `${neutral ? `a ${neutral.name} ${neutral.distance} blocks away` : "a neutral mob"} stands in the line of fire for ${Math.round(patience / 1000)} s`, { shots, hits });
          }
          continue;
        }
        blockedSince = null;
        shots += 1;
        if (outcome.hit) hits += 1;
        if (outcome.killed && destroyedByAHit(target)) destroyed = true;
      }
    });
  } finally {
    death.dispose();
  }
  const arrowsUsed = arrowsBefore - (countInventory(bot.inventory.slots).arrow ?? 0);
  return { target: name, shots, hits, arrowsUsed, killed: destroyed || death.dead(), ...(lockedNow ? { bowLocked: lockedNow } : {}) };
}
