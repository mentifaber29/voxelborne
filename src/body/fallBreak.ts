// Breaking a fall with a water bucket, as survival players do: in the last moment of a fall that
// would hurt, water placed on the block the bot lands on, the bot lands in it, and the water goes
// back into the bucket. Runs on the physics tick: from 20 to 40 blocks the landing block is within
// reach for only one or two ticks.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { useAsAimed } from "./gaze";
import { FIGHT_FALL_MARGIN } from "./fightEdge";
import { ownPushes } from "./motionFix";
import { stopNavigation } from "./nav";
import { simulatedFree, usingItem } from "./useSlow";

// The copy mineflayer's physics loads, so that a prediction moves exactly as the bot will.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => SimState;
};

/** What prismarine-physics moves each tick (the fields this module reads). */
export interface SimState {
  pos: Vec3;
  vel: Vec3;
  onGround: boolean;
  isInWater: boolean;
  isInLava: boolean;
  isInWeb: boolean;
}

export interface SimWorld {
  getBlock(p: Vec3): Block | null;
}

export interface Simulator {
  simulatePlayer(state: SimState, world: SimWorld): SimState;
}

const NO_CONTROL = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };

/** The game's safe fall distance: damage is the distance beyond it, rounded up. */
export const SAFE_FALL = 3;
/**
 * The reflex acts from a fall that takes 2 or more: the pathfinder's own drops are up to 4 blocks
 * (1 damage), and the reflex must not cut a goTo for those. A fall of 1 that would kill counts too.
 */
export const ACT_FROM_DAMAGE = 2;
/** The survival block interaction range, less a margin: the server aims the bucket by a ray this long. */
export const REACH = 4.45;
/** Eye height standing and sneaking. */
const EYE = 1.62;
const EYE_SNEAKING = 1.27;
/** Ticks ahead a fall is followed: about 150 blocks. */
const PREDICT_TICKS = 80;
/** A source block's water is this high. */
const SOURCE_HEIGHT = 8 / 9;

/** What the game does to a fall landing on these: damage times the factor. */
const LANDING_FACTOR: Array<[RegExp, number]> = [
  [/^hay_block$/, 0.2],
  [/^honey_block$/, 0.2],
  [/_bed$/, 0.5],
  [/^slime_block$/, 0]
];
/** Cells that end a fall without damage when the body passes into them. */
const ENDS_A_FALL = /^(water|bubble_column|cobweb|powder_snow|ladder|vine|scaffolding|twisting_vines(_plant)?|weeping_vines(_plant)?|cave_vines(_plant)?)$/;

export function fallDamage(distance: number, factor = 1): number {
  const d = (distance - SAFE_FALL) * factor;
  return d <= 0 ? 0 : Math.ceil(d - 1e-6);
}

export function landingFactor(blockName: string): number {
  for (const [pattern, factor] of LANDING_FACTOR) if (pattern.test(blockName)) return factor;
  return 1;
}

export type FallOutcome = "ground" | "ends" | "lava" | "void";

export interface FallPrediction {
  outcome: FallOutcome;
  /** Ticks until it lands (or until the fall ends in water, a ladder, the void). */
  ticks: number;
  /** Where the feet are when it does. */
  feet: Vec3;
  /** The fall distance the game will count, from the highest point. */
  distance: number;
  /** The block that holds the bot up at the landing. */
  support: Block | null;
  /** The feet position on every tick from now on, the last one the landing. */
  path: Vec3[];
  /**
   * 12f: a landing with no block under the box (support null): the block the box met with the landing tick's move down
   * and left with its move across in the same tick, if any. The physics (prismarine's, as the game's) moves a tick down
   * first with the box where it was, then across: on a block's very edge with a little speed outward the box stops on its
   * top and ends the tick past its edge, "on the ground" over nothing (g3d-fix-2: thrown 44 by the dragon's takeoff, it
   * came down onto the edge of a step at 60 with the box 0.02 past it; the reflex found no support and tried nothing).
   */
  edge?: Block | null;
}

/** The cells whose blocks could hold up a box of half width 0.3 with its feet at y. */
function footprint(feet: Vec3Like): Vec3[] {
  const xs = new Set([Math.floor(feet.x - 0.3 + 1e-4), Math.floor(feet.x + 0.3 - 1e-4)]);
  const zs = new Set([Math.floor(feet.z - 0.3 + 1e-4), Math.floor(feet.z + 0.3 - 1e-4)]);
  const out: Vec3[] = [];
  for (const x of xs) for (const z of zs) out.push(new Vec3(x, 0, z));
  return out;
}

/** The top of a block's collision shapes, in world y; null when it has none. */
export function topOf(block: Block): number | null {
  const shapes = (block as unknown as { shapes?: number[][] }).shapes ?? [];
  if (shapes.length === 0) return null;
  return block.position.y + Math.max(...shapes.map((s) => s[4]));
}

/** The part of a block's collision a box with its feet at `feet` stands on: the shape whose top is at the feet, under the box. */
export function shapeUnder(block: Block, feet: Vec3Like): { x0: number; z0: number; x1: number; z1: number; top: number } | null {
  const shapes = (block as unknown as { shapes?: number[][] }).shapes ?? [];
  let best: { x0: number; z0: number; x1: number; z1: number; top: number; area: number } | null = null;
  for (const [sx0, , sz0, sx1, sy1, sz1] of shapes) {
    const top = block.position.y + sy1;
    if (Math.abs(top - feet.y) > 1e-3) continue;
    const x0 = block.position.x + sx0;
    const x1 = block.position.x + sx1;
    const z0 = block.position.z + sz0;
    const z1 = block.position.z + sz1;
    const area = Math.max(0, Math.min(feet.x + 0.3, x1) - Math.max(feet.x - 0.3, x0)) * Math.max(0, Math.min(feet.z + 0.3, z1) - Math.max(feet.z - 0.3, z0));
    if (area <= 1e-6) continue;
    if (!best || area > best.area) best = { x0, z0, x1, z1, top, area };
  }
  return best;
}

/**
 * The block the bot stands on with its feet at `feet`: one with a part whose top is at the feet,
 * under the box (the low step of stairs, not their high half); the one under the middle first,
 * else the one the box overlaps most.
 */
export function supportUnder(world: SimWorld, feet: Vec3Like): Block | null {
  let best: { block: Block; score: number } | null = null;
  for (const column of footprint(feet)) {
    for (const y of [Math.floor(feet.y - 1e-3), Math.floor(feet.y - 1e-3) - 1]) {
      const block = world.getBlock(new Vec3(column.x, y, column.z));
      if (!block) continue;
      const part = shapeUnder(block, feet);
      if (!part) continue;
      const under = feet.x >= part.x0 && feet.x <= part.x1 && feet.z >= part.z0 && feet.z <= part.z1;
      const score = (under ? 10 : 0) + (Math.min(feet.x + 0.3, part.x1) - Math.max(feet.x - 0.3, part.x0)) * (Math.min(feet.z + 0.3, part.z1) - Math.max(feet.z - 0.3, part.z0));
      if (!best || score > best.score) best = { block, score };
    }
  }
  return best?.block ?? null;
}

/** What a cell the body is in does to the fall: lava, or ends it (water, a ladder, a cobweb). */
function bodyInFallEnder(world: SimWorld, feet: Vec3): "lava" | "ends" | null {
  for (const column of footprint(feet)) {
    for (const dy of [0, 1]) {
      const block = world.getBlock(new Vec3(column.x, Math.floor(feet.y) + dy, column.z));
      if (!block) continue;
      if (block.name === "lava") return "lava";
      if (ENDS_A_FALL.test(block.name)) return "ends";
      const props = (block as unknown as { getProperties?: () => Record<string, unknown> }).getProperties?.();
      if (props?.waterlogged === true) return "ends";
    }
  }
  return null;
}

/**
 * Follows the bot's fall with the physics the bot itself moves by, until it lands, ends in water,
 * lava, a ladder, or the void. The distance is counted as the game counts it: every block moved
 * down since the bot left the ground (`descended` so far), a way up in between not taken off.
 */
export function predictFall(sim: Simulator, world: SimWorld, state: SimState, descended: number, minY: number, maxTicks = PREDICT_TICKS, eachTick?: (state: SimState) => void): FallPrediction {
  let distance = descended;
  let lastY = state.pos.y;
  const path: Vec3[] = [];
  for (let tick = 1; tick <= maxTicks; tick++) {
    eachTick?.(state);
    const before = state.pos.clone();
    sim.simulatePlayer(state, world);
    const feet = state.pos.clone();
    path.push(feet);
    distance += Math.max(0, lastY - feet.y);
    lastY = feet.y;
    const cell = bodyInFallEnder(world, feet);
    if (state.isInLava || cell === "lava") return { outcome: "lava", ticks: tick, feet, distance, support: null, path };
    if (state.isInWater || state.isInWeb || cell === "ends") return { outcome: "ends", ticks: tick, feet, distance, support: null, path };
    if (state.onGround) {
      const support = supportUnder(world, feet);
      // 12f: none under the box: the block its move down stopped on, under the box where the tick began (edge).
      const edge = support ? null : supportUnder(world, { x: before.x, y: feet.y, z: before.z });
      return { outcome: "ground", ticks: tick, feet, distance, support, path, ...(edge ? { edge } : {}) };
    }
    if (feet.y < minY - 2) return { outcome: "void", ticks: tick, feet, distance, support: null, path };
  }
  return { outcome: "void", ticks: maxTicks, feet: state.pos.clone(), distance, support: null, path };
}

// ---- 11i: pushed out of the water it swam in ----------------------------------------------------------------------
// z10x-s2 (124.9 min): the bot swam up a waterfall one block wide that hangs free in a huge cave; a skeleton's arrow pushed
// it across (0.32 a tick in the water) out of the column in five ticks, and it fell 25.8 onto the cave floor. A player in
// the air beside the water it was just pushed out of steers back into it: the water ends the fall. Measured on the place
// (prismarine-physics, the fixture 11i-z10x-column): steered toward the column's middle from up to nine ticks after
// leaving it, the body is back in the water 1.4 to 15.6 below where it left; with no key it lands on the floor 26 below.

/** 11i: a fall that begins this many ticks or fewer after the body was in water is looked at for the way back into it. */
export const BACK_INTO_WATER_TICKS = 10;
/**
 * Round old3 (docs/phases/old3.md): coverBack11i red on main 1fd351c3 and on 7f651a3b ("top 1" alone, "climb 1" and "climb 2" on the
 * branch): in every rep in which the shield stayed up through the ticks after the arrow's push out of the waterfall's column (raised
 * at the skeleton, then swim_away, which leaves it up), no steer back and dead 25 below; where it was down, or flee lowered it in
 * time, steered back. Since 15l (useSlow.ts, the owner's word of 2026-12-01) a player who uses an item moves at a fifth of its pace
 * and begins no sprint, in every simulation of the bot, this one's preview too: the steered fall (forward and sprint toward the
 * water's middle) read at a fifth of the pace never reached the water, so 11i's decision was null. A player pushed out of the water
 * lets go of the use and steers. `freeHand` (WATERBACK_OLD3=off for the line): with an item in use the steer is read with the use
 * let go (useSlow.ts simulatedFree), and taken, the use is let go (deactivateItem), so the steer moves at the full pace. Without
 * an item in use, as before. Measured (the drill's top case, the shield held up after the shot): line 0 of 3 alive, fix 3 of 3.
 */
export const waterBackKnobs = { freeHand: (process.env.WATERBACK_OLD3 ?? "on").trim().toLowerCase() !== "off" };

/** 11i: only after a push (the bot's own velocity packet, motionFix.ts ownPushes) within this long: a walk's own step out is the walk's. */
export const BACK_INTO_WATER_PUSH_MS = 1500;

/** 11i: in the water again, the steer goes on toward its middle until the body is this near it, or for STEER_IN_WATER_TICKS. */
const STEER_NEAR = 0.35;
const STEER_IN_WATER_TICKS = 10;

/** 11i: what the steer needs of a predicted state besides the fall's fields: the yaw it faces and the keys held. */
export interface SteerState extends SimState {
  yaw: number;
  control: Record<string, boolean>;
}

/** 11i: the yaw (mineflayer's) that faces from `from` toward `to` across. */
export function yawToward(from: Vec3Like, to: { x: number; z: number }): number {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

/**
 * 11i: a fall the health does not outlive with 7b's margin (its hurt leaves less than FIGHT_FALL_MARGIN; into lava or
 * the void any) which the body, steered toward `middle` (its yaw turned there each tick, forward and sprint held, as a
 * player steers in the air), ends in water or another cell that ends a fall instead: both predictions; null when the plain
 * fall is not that or the steered one does not end so. `state(control)` makes a state of the body as it is now with those
 * keys. Pure.
 */
export function steerBackIntoWater(sim: Simulator, world: SimWorld, state: (control: Record<string, boolean>) => SteerState, middle: { x: number; z: number }, descended: number, minY: number, health: number): { plain: FallPrediction; steered: FallPrediction } | null {
  const plain = predictFall(sim, world, state(NO_CONTROL), descended, minY);
  if (plain.outcome === "ends") return null;
  // Narrow (the owner's rule): only a fall that is the danger; a lesser one is no reason to steer back into the water (a
  // drowned's, say). 13a2: a landing that does no damage is none at any health (z12a-s8's place, the 13a drill: at health 3
  // the margin read a fall of 0 onto the beach as one, twice turned the bot back into the drowned's water, dead).
  const damage = plain.support !== null ? fallDamage(plain.distance, landingFactor(plain.support.name)) : 0;
  const hurts = plain.outcome !== "ground" || (plain.support !== null && damage > 0 && damage > health - FIGHT_FALL_MARGIN);
  if (!hurts) return null;
  const steered = predictFall(sim, world, state({ ...NO_CONTROL, forward: true, sprint: true }), descended, minY, PREDICT_TICKS, (s) => {
    (s as SteerState).yaw = yawToward(s.pos, middle);
  });
  return steered.outcome === "ends" ? { plain, steered } : null;
}

/**
 * 12f: a fall that lands on a block's edge and leaves it in the landing tick (`plain.edge`, no block under the box): the
 * game counts the landing there, on the block's top, with the box past its edge, so water poured on that top is beside the
 * body, not in it. As a player steers in the air onto the block he lands on: the body steered toward that block's middle
 * (its yaw turned there each tick, forward held), and the prediction so. Both when the steered fall lands with a block
 * under the box; null otherwise. Pure.
 */
export function steerOntoEdge(sim: Simulator, world: SimWorld, state: (control: Record<string, boolean>) => SteerState, plain: FallPrediction, descended: number, minY: number): { middle: { x: number; z: number }; steered: FallPrediction } | null {
  if (plain.outcome !== "ground" || plain.support || !plain.edge) return null;
  const middle = { x: plain.edge.position.x + 0.5, z: plain.edge.position.z + 0.5 };
  const steered = predictSteered(sim, world, state, middle, descended, minY);
  return steered.outcome === "ground" && steered.support ? { middle, steered } : null;
}

/** 12f: the fall with the body steered toward `middle` across (yaw there each tick, forward held, no sprint). Pure. */
export function predictSteered(sim: Simulator, world: SimWorld, state: (control: Record<string, boolean>) => SteerState, middle: { x: number; z: number }, descended: number, minY: number): FallPrediction {
  return predictFall(sim, world, state({ ...NO_CONTROL, forward: true }), descended, minY, PREDICT_TICKS, (s) => {
    (s as SteerState).yaw = yawToward(s.pos, middle);
  });
}

/** A face to click with the bucket: the water goes into the cell across it. */
export interface Click {
  /** The block clicked, and the face's normal, pointing at the water's cell. */
  against: Vec3;
  normal: Vec3;
  /** The point on that face nearest the eyes (a little inside its edges). */
  aimAt(eye: Vec3Like): Vec3;
  /** prismarine-world's number for the face, as its raycast reports it. */
  face: number;
}

export interface WaterTarget {
  /** Where the water ends up: the cell above the support, or the support itself when it takes water in. */
  cell: Vec3;
  /** The faces whose click puts the water there, the support's top first. */
  clicks: Click[];
}

const FACE_NUMBER: Record<string, number> = { "0,-1,0": 0, "0,1,0": 1, "0,0,-1": 2, "0,0,1": 3, "-1,0,0": 4, "1,0,0": 5 };

function propsOf(block: Block): Record<string, unknown> {
  return (block as unknown as { getProperties?: () => Record<string, unknown> }).getProperties?.() ?? {};
}

function isFullCube(block: Block): boolean {
  const shapes = (block as unknown as { shapes?: number[][] }).shapes ?? [];
  return shapes.length === 1 && shapes[0].every((v, i) => Math.abs(v - (i < 3 ? 0 : 1)) < 1e-9);
}

function click(against: Vec3, normal: Vec3, faceAt: number | null = null): Click {
  const axis = normal.x !== 0 ? "x" : normal.y !== 0 ? "y" : "z";
  const plane = faceAt ?? against[axis] + (normal[axis] > 0 ? 1 : 0);
  const clamp = (v: number, lo: number): number => Math.min(lo + 0.95, Math.max(lo + 0.05, v));
  return {
    against,
    normal,
    face: FACE_NUMBER[`${normal.x},${normal.y},${normal.z}`],
    aimAt: (eye) =>
      new Vec3(axis === "x" ? plane : clamp(eye.x, against.x), axis === "y" ? plane : clamp(eye.y, against.y), axis === "z" ? plane : clamp(eye.z, against.z))
  };
}

/**
 * Where the bucket's water goes, and which faces put it where the bot landing on `support` with
 * its feet at `feetY` is in it. Clicked, a block that can hold water (`waterlogged` in its state:
 * a slab, stairs, leaves, iron bars, a fence) is filled itself, and its water stands 8/9 high: a
 * bottom slab's top is in it, the top of leaves or bars is not. Over such a block the water must
 * come into the cell above it from a face beside that cell or over it: the side of a full block
 * next to it, or the underside of one above, as a player aims at the wall of a shaft. Null with
 * the reason when no face can do it.
 */
export function waterTarget(world: SimWorld, support: Block, feetY: number, feetX?: number, feetZ?: number): WaterTarget | { why: string } {
  const top = topOf(support);
  if (top === null) return { why: `${support.name} has no top to place water on` };
  const swallows = "waterlogged" in propsOf(support);
  // The top clicked is the part the bot lands on (the low step of stairs), aimed inside it.
  const part = feetX === undefined || feetZ === undefined ? null : shapeUnder(support, { x: feetX, y: feetY, z: feetZ });
  const topClick = (): Click => {
    const c = click(support.position, new Vec3(0, 1, 0), part ? part.top : top);
    if (!part) return c;
    const clamp = (v: number, lo: number, hi: number): number => Math.min(hi - 0.05, Math.max(lo + 0.05, v));
    return { ...c, aimAt: (eye) => new Vec3(clamp(eye.x, part.x0, part.x1), part.top, clamp(eye.z, part.z0, part.z1)) };
  };
  if (swallows && support.position.y + SOURCE_HEIGHT >= feetY + 1e-3) return { cell: support.position.clone(), clicks: [topClick()] };
  const cell = support.position.offset(0, 1, 0);
  const above = world.getBlock(cell);
  if (!above || above.boundingBox !== "empty" || above.name === "lava") return { why: `the cell above ${support.name} holds ${above?.name ?? "nothing loaded"}` };
  const clicks: Click[] = swallows ? [] : [topClick()];
  for (const n of [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, 1, 0)]) {
    const block = world.getBlock(cell.plus(n));
    if (!block || !isFullCube(block) || "waterlogged" in propsOf(block)) continue;
    clicks.push(click(block.position, n.scaled(-1)));
  }
  if (clicks.length === 0) return { why: `water poured on ${support.name} goes into it, and stands below its top; no full block beside the cell above it to pour against` };
  return { cell, clicks };
}

const CLIMBABLE = /^(ladder|vine|scaffolding|twisting_vines(_plant)?|weeping_vines(_plant)?|cave_vines(_plant)?)$/;

function inClimbableCell(bot: Bot): boolean {
  const name = bot.blockAt(bot.entity.position.floored(), false)?.name ?? "";
  return CLIMBABLE.test(name);
}

/** A fall as it would go from `pos` with `vel` (a step off an edge), by the bot's own physics. */
export function predictFallFrom(bot: Bot, pos: Vec3, vel: Vec3, maxTicks = PREDICT_TICKS): FallPrediction {
  const sim = bot.physics as unknown as Simulator;
  const world: SimWorld = { getBlock: (p: Vec3) => bot.blockAt(p, false) };
  const state = new physicsModule.PlayerState(bot, NO_CONTROL);
  state.pos = pos.clone();
  state.vel = vel.clone();
  state.onGround = false;
  state.isInWater = false;
  state.isInLava = false;
  const minY = (bot.game as unknown as { minY?: number }).minY ?? -64;
  return predictFall(sim, world, state, 0, minY, maxTicks);
}

/**
 * Whether the fall reflex would take this fall and catch it: one that hurts enough for it to act,
 * onto ground it can put the water on (or against a block beside).
 */
export function catchable(bot: Bot, p: FallPrediction): boolean {
  if (p.outcome !== "ground" || !p.support) return false;
  if (fallDamage(p.distance, landingFactor(p.support.name)) < ACT_FROM_DAMAGE) return false;
  const world: SimWorld = { getBlock: (q: Vec3) => bot.blockAt(q, false) };
  return !("why" in waterTarget(world, p.support, p.feet.y, p.feet.x, p.feet.z));
}

export function eyeOf(feet: Vec3Like, sneaking = false): Vec3 {
  return new Vec3(feet.x, feet.y + (sneaking ? EYE_SNEAKING : EYE), feet.z);
}

/** Yaw and pitch (mineflayer's) to look from `from` at `to`. */
export function lookAngles(from: Vec3Like, to: Vec3Like): { yaw: number; pitch: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.sqrt(dx * dx + dz * dz)) };
}

/** Should a fall like this be broken: what it would cost, against the health. */
export function worthBreaking(damage: number, health: number): boolean {
  return damage >= ACT_FROM_DAMAGE || (damage > 0 && damage >= health);
}

// ---- The reflex.

export interface FallHost {
  bot: Bot;
  interrupt(reason: string): boolean;
  addEvent(name: string, detail: string): void;
}

export interface FallHooks {
  /** Stops a reflex that is acting: the fall comes first. */
  preempt(reason: string): void;
}

/** One fall the reflex took over, as the arena tests count it. */
export interface FallReport {
  distance: number;
  support: string;
  landedAt: Vec3Like;
  healthBefore: number;
  healthAfter: number;
  /** Ticks from the take-over: first in reach, bucket used, water seen by the client, landed. */
  inReachTick: number | null;
  usedTick: number | null;
  waterSeenTick: number | null;
  landedTick: number;
  ticksInReach: number;
  /** Milliseconds from the bucket's use to the client seeing the water, and to the landing. */
  waterSeenMs: number | null;
  landedMs: number | null;
  placed: boolean;
  /** 11f: the water the bucket poured elsewhere than under the landing (a source that came within reach), if any. */
  spilledAt?: Vec3Like;
  /** The water back in the bucket. */
  refilled: boolean;
  /** A drop an action took on purpose. */
  planned: boolean;
  detail: string;
}

interface Catch {
  /** 11i: the bucket's catch, or the steer back into the water the bot was pushed out of (its cell's middle in `water`). */
  kind: "bucket" | "water";
  water: { x: number; y: number; z: number } | null;
  /** 12f: a bucket's catch steered onto the middle of the block whose edge the plain fall would leave (steerOntoEdge). */
  steer: { x: number; z: number } | null;
  /** 11i: ticks in the water again while the steer goes on toward its middle. */
  waterTicks: number;
  startedTick: number;
  startedMs: number;
  apexY: number;
  healthBefore: number;
  prediction: FallPrediction;
  target: WaterTarget | null;
  hand: "main" | "off" | null;
  /** First tick the aim was within reach, and the tick the bucket was used. */
  inReachTick: number | null;
  usedTick: number | null;
  usedMs: number | null;
  usedWhere: Vec3 | null;
  /** Whether the bucket was poured on the landing block's top or against a face beside the cell. */
  usedFace: "top" | "beside" | null;
  /** 11f: the eyes at the use, the new water sources the client saw come within reach of them since, and the watch's end. */
  usedEye: Vec3 | null;
  spills: Vec3[];
  stopWatch: (() => void) | null;
  waterSeenTick: number | null;
  waterSeenMs: number | null;
  landedTick: number | null;
  landedMs: number | null;
  ticksInReach: number;
  /** What the hand held the first tick the aim was in reach. */
  heldInReach: string | null;
  equipping: boolean;
  /** A drop an action took on purpose (4j): the program was not cut for it. */
  planned: boolean;
  why: string[];
}

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;
const BACK_IN_BUCKET = "the water is back in the bucket";

function holdsWater(b: Block | null): boolean {
  return !!b && (b.name === "water" || (b as unknown as { getProperties?: () => Record<string, unknown> }).getProperties?.().waterlogged === true);
}

/** Water a bucket can take: a source block (level 0), or a block holding water in itself (waterlogged). */
export function waterSource(b: Block | null): boolean {
  if (!b) return false;
  const props = (b as unknown as { getProperties?: () => Record<string, unknown> }).getProperties?.() ?? {};
  if (props.waterlogged === true) return true;
  return b.name === "water" && Number(props.level ?? 0) === 0;
}

/** How far from the eyes at the use a new source counts as the bucket's: the server's ray (4.5) and a margin. */
export const SPILL_RADIUS = 6;

/** 11f: a clutch's water left lying (not taken back), kept this long for the bucket fill (bucketFill.ts, in the End). */
export const SPILL_KEEP_MS = 10 * 60_000;
const leftWater = new WeakMap<Bot, Array<{ at: Vec3; t: number }>>();

/** 11f: the clutch's water the reflex poured and could not take back, still known (newest last). */
export function clutchWaterLeft(bot: Bot, now = Date.now()): Vec3[] {
  const list = (leftWater.get(bot) ?? []).filter((w) => now - w.t < SPILL_KEEP_MS);
  leftWater.set(bot, list);
  return list.map((w) => w.at);
}

/** Records the clutch's water left lying at `at` (exported for the tests). */
export function noteClutchWaterLeft(bot: Bot, at: Vec3, now = Date.now()): void {
  const list = (leftWater.get(bot) ?? []).filter((w) => !w.at.equals(at)).slice(-7);
  list.push({ at: at.clone(), t: now });
  leftWater.set(bot, list);
}

/**
 * 11f: where the bucket's water went when it is not under the landing: of the new sources the client saw come within
 * SPILL_RADIUS of the eyes at the use (`spills`, in the order they came), those that still hold water, the nearest to
 * the cell the water was aimed at. Null when there is none.
 */
export function spillOf(spills: readonly Vec3[], aimedCell: Vec3Like, stillWater: (p: Vec3) => boolean): Vec3 | null {
  let best: { p: Vec3; d: number } | null = null;
  for (const p of spills) {
    if (!stillWater(p)) continue;
    const d = Math.hypot(p.x - aimedCell.x, p.y - aimedCell.y, p.z - aimedCell.z);
    if (!best || d < best.d) best = { p, d };
  }
  return best?.p ?? null;
}
const r1 = (n: number): number => Math.round(n * 10) / 10;

/** Why the reflex leaves a fall alone in this dimension, or null when water can be placed there. */
export function dimensionRefusal(dimension: string): string | null {
  return dimension.replace(/^minecraft:/, "") === "the_nether" ? "water evaporates in the_nether" : null;
}

/**
 * The fall reflex. On every physics tick it follows the bot's fall; when the landing would hurt
 * (2 or more, or a fall that would kill) and a water bucket is carried, it takes over at once:
 * cuts the program and any other reflex, stops the pathfinder, a dig, a bow drawn or a meal, takes
 * the bucket in hand, uses it on the landing block in the first tick that block is within reach
 * (right after that tick's position has gone to the server, which aims the bucket from there),
 * and after the landing takes the water up again. Nothing in the_nether (water evaporates), on
 * lava, in the void, or where the water would not hold the bot.
 */
/** The running fall reflex of each bot, for actions that drop on purpose (4j). */
const running = new WeakMap<Bot, FallBreaker>();

/** The bot's fall reflex when it is running: a planned drop needs it to catch the fall. */
export function fallBreakerOf(bot: Bot): FallBreaker | null {
  return running.get(bot) ?? null;
}

export class FallBreaker {
  private tickCount = 0;
  /** Until when a fall is a planned drop: caught as any other, but the program is not cut for it. */
  private plannedUntil = 0;
  /** Blocks moved down since the bot last stood, as the game counts its fall; and the y last tick. */
  private descended = 0;
  private lastY: number | null = null;
  private apexY: number | null = null;
  private current: Catch | null = null;
  private finishing: Promise<void> | null = null;
  /** The last falls taken over, newest last (at most 50), and how many there have been in all. */
  readonly reports: FallReport[] = [];
  private reported = 0;
  get reportsTotal(): number {
    return this.reported;
  }
  private running = false;
  /**
   * 11f: the bucket's use goes with its rotation as aimed, not turned off a calm enderman's eyes by the gaze guard
   * (gaze.ts useAsAimed). False only in a server test that reproduces the line (the water turned aside, then found
   * and taken up as a spill).
   */
  bucketAsAimed = true;
  private readonly onTick = (): void => this.physicsTick();
  private readonly onMove = (): void => this.afterPositionSent();
  private readonly onDeath = (): void => {
    this.current?.stopWatch?.();
    this.current = null;
    this.resetFall();
  };
  /** A teleport from the server starts the count anew, as the game does. */
  private readonly onForcedMove = (): void => this.resetFall();

  constructor(
    private readonly host: FallHost,
    private readonly hooks: FallHooks
  ) {}

  /** 11i: steering the bot back into the water it was pushed out of (its fall's points are no way back: reflexes.ts noteTrail). */
  get steeringBack(): boolean {
    return this.current?.kind === "water";
  }

  /** True from the moment the reflex takes over a fall until it has reported. */
  get active(): boolean {
    return this.current !== null || this.finishing !== null;
  }

  /** Resolves when no fall is being handled. */
  async settled(): Promise<void> {
    while (this.active) {
      if (this.finishing) await this.finishing;
      else await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  /** The next fall, within `ms`, is a planned drop: catch it without interrupting the program. */
  expectDrop(ms: number): void {
    this.plannedUntil = Date.now() + ms;
  }

  /** 11j: a planned drop announced now (drops.ts takeDrop): the only fall the lava guard (lavaGuard.ts) lets through when it would kill. */
  get dropExpected(): boolean {
    return this.plannedUntil > Date.now();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const { bot } = this.host;
    running.set(bot, this);
    bot.on("physicsTick", this.onTick);
    bot.on("move", this.onMove);
    bot.on("death", this.onDeath);
    bot.on("forcedMove", this.onForcedMove);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    const { bot } = this.host;
    bot.removeListener("physicsTick", this.onTick);
    bot.removeListener("move", this.onMove);
    bot.removeListener("death", this.onDeath);
    bot.removeListener("forcedMove", this.onForcedMove);
    if (running.get(bot) === this) running.delete(bot);
    this.current?.stopWatch?.();
    this.current = null;
    this.resetFall();
  }

  private resetFall(): void {
    this.descended = 0;
    this.lastY = null;
    this.apexY = null;
    // 11i: nor is the water it was in before a teleport or a death any way back.
    this.lastWater = null;
  }

  private simulator(): { sim: Simulator; world: SimWorld } {
    const { bot } = this.host;
    return { sim: bot.physics as unknown as Simulator, world: { getBlock: (p: Vec3) => bot.blockAt(p, false) } };
  }

  private predict(): FallPrediction {
    const { bot } = this.host;
    const { sim, world } = this.simulator();
    const state = new physicsModule.PlayerState(bot, NO_CONTROL);
    const minY = (bot.game as unknown as { minY?: number }).minY ?? -64;
    return predictFall(sim, world, state, this.descended, minY);
  }

  /** 12f: a state of the body as it is now with these keys, for a steered prediction. */
  private steerState(control: Record<string, boolean>): SteerState {
    return new physicsModule.PlayerState(this.host.bot, control) as unknown as SteerState;
  }

  /** 12f: the steer onto the block whose edge the plain fall leaves in its landing tick (steerOntoEdge), from now. */
  private edgeSteer(plain: FallPrediction): { middle: { x: number; z: number }; steered: FallPrediction } | null {
    const { sim, world } = this.simulator();
    const minY = (this.host.bot.game as unknown as { minY?: number }).minY ?? -64;
    return steerOntoEdge(sim, world, (control) => this.steerState(control), plain, this.descended, minY);
  }

  /** 12f: the fall from now with the body steered toward `middle` (predictSteered). */
  private predictSteeredNow(middle: { x: number; z: number }): FallPrediction {
    const { sim, world } = this.simulator();
    const minY = (this.host.bot.game as unknown as { minY?: number }).minY ?? -64;
    return predictSteered(sim, world, (control) => this.steerState(control), middle, this.descended, minY);
  }

  /** The hand the water bucket is in, after taking it there if need be; null when none is carried. */
  private takeBucket(c: Catch): "main" | "off" | null {
    const { bot } = this.host;
    if (bot.heldItem?.name === "water_bucket") return "main";
    if (bot.inventory.slots[45]?.name === "water_bucket") return "off";
    const slot = bot.inventory.slots.findIndex((item, i) => i >= 9 && i <= 44 && item?.name === "water_bucket");
    if (slot < 0) return null;
    if (slot >= 36) {
      bot.setQuickBarSlot(slot - 36);
      return "main";
    }
    // In the main inventory: into the hand through the inventory, as a player does with a key.
    c.equipping = true;
    const item = bot.inventory.slots[slot];
    if (item) {
      void bot
        .equip(item, "hand")
        .catch((error: unknown) => c.why.push(`taking the bucket from the inventory failed: ${error instanceof Error ? error.message : String(error)}`))
        .finally(() => {
          c.equipping = false;
        });
    }
    return "main";
  }

  private physicsTick(): void {
    const { bot } = this.host;
    this.tickCount += 1;
    if (!bot.entity || bot.health <= 0) return;
    const e = bot.entity as typeof bot.entity & { isInWater?: boolean; isInLava?: boolean };
    const p = e.position;
    if (e.onGround || e.isInWater || e.isInLava || inClimbableCell(bot)) {
      if (e.isInWater) this.noteWater();
      // 11i: back in the water it was pushed out of: on toward its middle a few ticks more, so the body stops inside it.
      const steering = this.current?.kind === "water" && e.isInWater && !e.onGround && this.steerOnInWater(this.current);
      if (!steering && this.current && this.current.landedTick === null) this.landed();
      this.descended = 0;
      this.lastY = p.y;
      this.apexY = p.y;
      return;
    }
    if (this.lastY !== null) this.descended += Math.max(0, this.lastY - p.y);
    this.lastY = p.y;
    this.apexY = this.apexY === null ? p.y : Math.max(this.apexY, p.y);
    if (this.current) {
      const c = this.current;
      if (c.kind === "water" && c.water) {
        this.steerToward(c.water, true);
        return;
      }
      // 12f: steered onto the block whose edge the plain fall would leave in its landing tick, to the landing.
      if (c.steer) this.steerToward(c.steer, false);
      // Keep the landing current: a push or a sideways speed moves it.
      if (c.usedTick === null) this.refresh(c);
      else if (c.waterSeenTick === null && c.usedWhere && holdsWater(bot.blockAt(c.usedWhere))) {
        c.waterSeenTick = this.tickCount - c.startedTick;
        c.waterSeenMs = c.usedMs === null ? null : Date.now() - c.usedMs;
      }
      return;
    }
    if (this.finishing) return;
    // 11i: pushed out of the water it was in a moment ago, over a fall it does not outlive with the margin: steered back into it.
    if (this.lastWater && this.tickCount - this.lastWater.tick <= BACK_INTO_WATER_TICKS && this.considerWater()) return;
    if (e.velocity.y > -0.1 || this.descended < 0.5) return;
    this.consider();
  }

  /** 11i: the water cell the body's middle is in (the feet's, else the head's), noted with the tick. */
  private lastWater: { cell: Vec3; tick: number } | null = null;

  private noteWater(): void {
    const { bot } = this.host;
    const feet = bot.entity.position.floored();
    const cell = [feet, feet.offset(0, 1, 0)].find((c) => holdsWater(bot.blockAt(c)));
    if (cell) this.lastWater = { cell, tick: this.tickCount };
  }

  /** No fall damage now: creative or spectator mode, or slow falling. */
  private noFallDamage(): boolean {
    const { bot } = this.host;
    if (bot.game?.gameMode === "creative" || bot.game?.gameMode === "spectator") return true;
    const slowFalling = bot.registry.effectsByName?.SlowFalling?.id;
    return slowFalling !== undefined && !!(bot.entity.effects as unknown as Record<number, unknown> | undefined)?.[slowFalling];
  }

  /**
   * 11i: out of the water it was in BACK_INTO_WATER_TICKS ago or less, after a push (BACK_INTO_WATER_PUSH_MS), a fall that
   * leaves less than FIGHT_FALL_MARGIN of the health which steering toward that water's middle ends in it
   * (steerBackIntoWater): taken over as a catch, the program and any reaction cut, the bot steered there until it is in the
   * water and near its middle. True when taken.
   */
  private considerWater(): boolean {
    const { bot } = this.host;
    const last = this.lastWater;
    if (!last || this.noFallDamage()) return false;
    if (ownPushes(bot, Date.now() - BACK_INTO_WATER_PUSH_MS).length === 0) return false;
    const { sim, world } = this.simulator();
    const minY = (bot.game as unknown as { minY?: number }).minY ?? -64;
    const middle = { x: last.cell.x + 0.5, y: last.cell.y, z: last.cell.z + 0.5 };
    // old3 (waterBackKnobs.freeHand): with an item in use (a shield raised at the shot) the steer is read as made with the hand let go,
    // and the use is let go when it is taken (below).
    const freeHand = waterBackKnobs.freeHand && usingItem(bot);
    const decide = (): ReturnType<typeof steerBackIntoWater> => steerBackIntoWater(sim, world, (control) => new physicsModule.PlayerState(bot, control) as unknown as SteerState, middle, this.descended, minY, bot.health);
    const decision = freeHand ? simulatedFree(bot, decide) : decide();
    if (!decision) return false;
    if (freeHand) bot.deactivateItem();
    const onto = decision.plain.outcome === "ground" ? (decision.plain.support?.name ?? "the ground") : decision.plain.outcome;
    const reason = `pushed out of the water at ${fmt(last.cell)}, a fall of ${Math.round(decision.plain.distance)} onto ${onto}: back into it`;
    const planned = Date.now() < this.plannedUntil;
    this.plannedUntil = 0;
    if (!planned) {
      this.hooks.preempt(reason);
      this.host.interrupt(`reflex break_fall: ${reason}`);
    }
    stopNavigation(bot);
    if ((bot as Bot & { targetDigBlock?: unknown }).targetDigBlock) bot.stopDigging();
    this.current = {
      kind: "water",
      water: middle,
      steer: null,
      waterTicks: 0,
      startedTick: this.tickCount,
      startedMs: Date.now(),
      apexY: bot.entity.position.y + this.descended,
      healthBefore: bot.health,
      prediction: decision.plain,
      target: null,
      hand: null,
      inReachTick: null,
      usedTick: null,
      usedMs: null,
      usedWhere: null,
      usedFace: null,
      waterSeenTick: null,
      waterSeenMs: null,
      landedTick: null,
      landedMs: null,
      ticksInReach: 0,
      heldInReach: null,
      equipping: false,
      // 11f's bucket watch: no bucket used in a steer back into the water (the merge of 11i onto 11f).
      usedEye: null,
      spills: [],
      stopWatch: null,
      planned,
      why: [`steered toward (${r1(middle.x)}, ${r1(middle.z)}) from ${this.tickCount - last.tick} ticks out of it`]
    };
    this.steerToward(middle, true);
    return true;
  }

  /** 11i: the body turned toward `middle` across, forward (and sprint) held, the jump let go. */
  private steerToward(middle: { x: number; z: number }, sprint: boolean): void {
    const { bot } = this.host;
    void bot.look(yawToward(bot.entity.position, middle), 0, true);
    bot.setControlState("forward", true);
    bot.setControlState("sprint", sprint);
    bot.setControlState("jump", false);
  }

  /** 11i: in the water again: on toward its middle until STEER_NEAR of it or STEER_IN_WATER_TICKS; true while it goes on. */
  private steerOnInWater(c: Catch): boolean {
    const { bot } = this.host;
    if (!c.water) return false;
    c.waterTicks += 1;
    const p = bot.entity.position;
    if (c.waterTicks <= STEER_IN_WATER_TICKS && Math.hypot(p.x - c.water.x, p.z - c.water.z) > STEER_NEAR) {
      this.steerToward(c.water, false);
      return true;
    }
    bot.setControlState("forward", false);
    bot.setControlState("sprint", false);
    return false;
  }

  /** A fall under way: break it if it will hurt and water can do it. */
  private consider(): void {
    const { bot } = this.host;
    if (dimensionRefusal(String(bot.game?.dimension ?? ""))) return;
    // No fall damage in creative or spectator mode, nor with slow falling.
    if (bot.game?.gameMode === "creative" || bot.game?.gameMode === "spectator") return;
    const slowFalling = bot.registry.effectsByName?.SlowFalling?.id;
    if (slowFalling !== undefined && (bot.entity.effects as unknown as Record<number, unknown> | undefined)?.[slowFalling]) return;
    if (!bot.inventory.slots.some((item, i) => i >= 9 && item?.name === "water_bucket")) return;
    const plain = this.predict();
    // 12f: a landing on a block's edge that the box leaves in the landing tick: steered onto that block (steerOntoEdge).
    const onto = plain.outcome === "ground" && !plain.support ? this.edgeSteer(plain) : null;
    const prediction = onto ? onto.steered : plain;
    if (prediction.outcome !== "ground" || !prediction.support) return;
    const damage = fallDamage(prediction.distance, landingFactor(prediction.support.name));
    if (!worthBreaking(damage, bot.health)) return;
    const target = waterTarget(this.simulator().world, prediction.support, prediction.feet.y, prediction.feet.x, prediction.feet.z);
    if ("why" in target) return;
    // Take over: nothing else may move the bot or use its hand now. A planned drop is the program's
    // own move: it is not cut, and the action that dropped waits for the catch.
    const reason = `falling ${Math.round(prediction.distance)} blocks onto ${prediction.support.name}`;
    const planned = Date.now() < this.plannedUntil;
    this.plannedUntil = 0;
    if (!planned) {
      this.hooks.preempt(reason);
      this.host.interrupt(`reflex break_fall: ${reason}`);
    }
    stopNavigation(bot);
    if ((bot as Bot & { targetDigBlock?: unknown }).targetDigBlock) bot.stopDigging();
    const c: Catch = {
      kind: "bucket",
      water: null,
      steer: onto?.middle ?? null,
      waterTicks: 0,
      startedTick: this.tickCount,
      startedMs: Date.now(),
      apexY: bot.entity.position.y + this.descended,
      healthBefore: bot.health,
      prediction,
      target,
      hand: null,
      inReachTick: null,
      usedTick: null,
      usedMs: null,
      usedWhere: null,
      usedFace: null,
      usedEye: null,
      spills: [],
      stopWatch: null,
      waterSeenTick: null,
      waterSeenMs: null,
      landedTick: null,
      landedMs: null,
      ticksInReach: 0,
      heldInReach: null,
      equipping: false,
      planned,
      why: onto && plain.edge ? [`steered onto the middle of the ${plain.edge.name} at ${fmt(plain.edge.position)}: the fall would land on its edge and leave it in the landing tick, the box over nothing`] : []
    };
    this.current = c;
    c.hand = this.takeBucket(c);
    // A bow drawn or a meal under way stopped when the hand changed; the client's flag follows.
    (bot as Bot & { usingHeldItem: boolean }).usingHeldItem = false;
    const aim = target.clicks[0].aimAt(eyeOf(bot.entity.position));
    const look = lookAngles(eyeOf(bot.entity.position), aim);
    void bot.look(look.yaw, look.pitch, true);
  }

  private refresh(c: Catch): void {
    const prediction = c.steer ? this.predictSteeredNow(c.steer) : this.predict();
    if (prediction.outcome === "ground" && prediction.support) {
      c.prediction = prediction;
      const target = waterTarget(this.simulator().world, prediction.support, prediction.feet.y, prediction.feet.x, prediction.feet.z);
      c.target = "why" in target ? null : target;
      if ("why" in target && !c.why.includes(target.why)) c.why.push(target.why);
    } else {
      c.prediction = prediction;
      c.target = null;
    }
  }

  /** Right after this tick's position went to the server: use the bucket if the aim is in reach. */
  private afterPositionSent(): void {
    const c = this.current;
    if (!c || c.usedTick !== null || c.landedTick !== null || !c.target) return;
    const { bot } = this.host;
    const held = c.hand === "off" ? bot.inventory.slots[45]?.name : bot.heldItem?.name;
    const eye = eyeOf(bot.entity.position);
    // The faces in reach, nearest first.
    const inReach = c.target.clicks
      .map((k) => ({ k, aim: k.aimAt(eye) }))
      .map((x) => ({ ...x, distance: eye.distanceTo(x.aim) }))
      .filter((x) => x.distance <= REACH)
      .sort((a, b) => a.distance - b.distance);
    if (inReach.length === 0) return;
    c.ticksInReach += 1;
    if (c.inReachTick === null) {
      c.inReachTick = this.tickCount - c.startedTick;
      c.heldInReach = held ?? null;
    }
    if (held !== "water_bucket") return;
    const raycast = (bot.world as unknown as { raycast: (from: Vec3, dir: Vec3, range: number) => (Block & { face?: number }) | null }).raycast.bind(bot.world);
    for (const { k, aim, distance } of inReach) {
      // The server aims along the look from the eyes it knows: the first face on that ray must be this one.
      const hit = raycast(eye, aim.minus(eye).normalize(), distance + 0.3);
      if (!hit || !hit.position.equals(k.against) || hit.face !== k.face) {
        const why = `the aim was blocked${hit ? ` by ${hit.name} at ${fmt(hit.position)}` : ""}`;
        if (!c.why.includes(why) && c.why.length < 3) c.why.push(why);
        continue;
      }
      const look = lookAngles(eye, aim);
      void bot.look(look.yaw, look.pitch, true);
      // Where the water goes, as the client hears it: the new sources within reach of these eyes from now on.
      this.watchSpills(c, eye);
      // 11f: as aimed, not turned off an enderman standing on the landing block (gaze.ts useAsAimed).
      if (this.bucketAsAimed) useAsAimed(bot, () => bot.activateItem(c.hand === "off"));
      else bot.activateItem(c.hand === "off");
      (bot as Bot & { usingHeldItem: boolean }).usingHeldItem = false;
      c.usedTick = this.tickCount - c.startedTick;
      c.usedMs = Date.now();
      c.usedWhere = c.target.cell.clone();
      c.usedFace = k.against.equals(c.prediction.support?.position ?? new Vec3(0, -999, 0)) ? "top" : "beside";
      return;
    }
  }

  /** 11f: from the use on, every new water source within SPILL_RADIUS of the eyes then, until the report. */
  private watchSpills(c: Catch, eye: Vec3): void {
    const { bot } = this.host;
    c.usedEye = eye.clone();
    const onUpdate = (oldBlock: Block | null, newBlock: Block | null): void => {
      if (!newBlock || !waterSource(newBlock) || waterSource(oldBlock)) return;
      if (newBlock.position.offset(0.5, 0.5, 0.5).distanceTo(eye) > SPILL_RADIUS) return;
      if (c.spills.length < 8) c.spills.push(newBlock.position.clone());
    };
    bot.on("blockUpdate", onUpdate);
    c.stopWatch = () => {
      bot.removeListener("blockUpdate", onUpdate);
      c.stopWatch = null;
    };
  }

  private landed(): void {
    const c = this.current;
    if (!c) return;
    c.landedTick = this.tickCount - c.startedTick;
    c.landedMs = c.usedMs === null ? null : Date.now() - c.usedMs;
    // Sneaking at once keeps the bot on its block while the water flows (at a pillar's edge it
    // would push it off); let go once the water is taken up.
    if (c.usedTick !== null) this.host.bot.setControlState("sneak", true);
    // 11i: the steer's keys let go (in the water near its middle, or a landing it did not reach).
    // 12f: and the steer onto an edge's block.
    if (c.kind === "water" || c.steer) {
      this.host.bot.setControlState("forward", false);
      this.host.bot.setControlState("sprint", false);
    }
    const done = this.finish(c).finally(() => {
      if (this.finishing === done) this.finishing = null;
    });
    this.finishing = done;
    this.current = null;
  }

  private async finish(c: Catch): Promise<void> {
    if (c.kind === "water") return this.finishWater(c);
    const { bot } = this.host;
    const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
    const landedAt = bot.entity.position.clone();
    const distance = c.apexY - landedAt.y;
    // The health the server sets after the landing, and the water as the client sees it (a plant
    // on the landing block puts the water a cell higher: the server's aim stops at the plant).
    await sleep(350);
    const target = c.usedWhere ? [c.usedWhere, c.usedWhere.offset(0, 1, 0)].find((cell) => holdsWater(bot.blockAt(cell))) ?? c.usedWhere : null;
    const placed = target ? holdsWater(bot.blockAt(target)) : false;
    // 11f: not under the landing: where it went, of the new sources the client saw come within reach of the use.
    const spill = !placed && c.usedWhere ? spillOf(c.spills, c.usedWhere, (p) => waterSource(bot.blockAt(p))) : null;
    c.stopWatch?.();
    const handNow = (): string | undefined => (c.hand === "off" ? bot.inventory.slots[45]?.name : bot.heldItem?.name);
    const parts: string[] = [];
    const supportName = c.prediction.support?.name ?? "the ground";
    parts.push(`${c.planned ? "a planned drop: " : ""}fell ${r1(distance)} blocks onto ${supportName} at ${fmt(landedAt.floored())}`);
    if (c.usedTick === null) {
      parts.push(
        c.inReachTick === null
          ? "no water: the landing block was never within reach before the landing"
          : c.heldInReach !== "water_bucket"
            ? `no water: the bucket was not in hand in time (it held ${c.heldInReach ?? "nothing"})`
            : `no water: the bucket could not be aimed at it (in reach for ${c.ticksInReach} ticks)`
      );
    } else if (placed) {
      parts.push(`water placed${c.usedFace === "beside" ? " against a block beside the landing" : ""} ${c.landedTick !== null ? c.landedTick - c.usedTick : "?"} ticks before the landing`);
    } else if (spill) {
      parts.push(`the bucket's water went to ${fmt(spill)}, not into ${fmt(c.usedWhere as Vec3)} under the landing`);
    } else if (handNow() === "water_bucket") {
      parts.push("the bucket was used but the server poured no water (the bucket is still full)");
    } else {
      parts.push(`the bucket was used but no water came: no new water seen within ${SPILL_RADIUS} blocks, the bucket is empty`);
    }
    const healthAfter = bot.health;
    parts.push(`health ${r1(c.healthBefore)} -> ${r1(healthAfter)}`);
    if (c.why.length > 0) parts.push(c.why.join("; "));
    // The water back into the bucket, so the next fall finds it full: from under the landing, or (11f) from where it went.
    const water = placed && target ? target : spill;
    const back = water ? await this.takeWaterUp(c, water) : null;
    bot.setControlState("sneak", false);
    if (back) parts.push(back);
    // Left lying: the bucket fill takes it later, also in the End (bucketFill.ts).
    if (water && back !== BACK_IN_BUCKET && waterSource(bot.blockAt(water))) noteClutchWaterLeft(bot, water);
    const detail = parts.join("; ");
    this.reports.push({
      distance: r1(distance),
      support: supportName,
      landedAt: { x: r1(landedAt.x), y: r1(landedAt.y), z: r1(landedAt.z) },
      healthBefore: c.healthBefore,
      healthAfter,
      inReachTick: c.inReachTick,
      usedTick: c.usedTick,
      waterSeenTick: c.waterSeenTick,
      landedTick: c.landedTick ?? -1,
      ticksInReach: c.ticksInReach,
      waterSeenMs: c.waterSeenMs,
      landedMs: c.landedMs,
      placed,
      ...(spill ? { spilledAt: { x: spill.x, y: spill.y, z: spill.z } } : {}),
      refilled: back === BACK_IN_BUCKET,
      planned: c.planned,
      detail
    });
    if (this.reports.length > 50) this.reports.shift();
    this.reported += 1;
    this.host.addEvent("break_fall", detail);
  }

  /** 11i: the steer's end said: back in the water (where, how far below the point it left it), or the landing it did not reach. */
  private async finishWater(c: Catch): Promise<void> {
    const { bot } = this.host;
    const at = bot.entity.position.clone();
    const inWater = (bot.entity as unknown as { isInWater?: boolean }).isInWater === true;
    // The landing's hurt, if it came down short, is the server's next health.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const water = c.water ? fmt({ x: Math.floor(c.water.x), y: c.water.y, z: Math.floor(c.water.z) }) : "?";
    const parts = [
      inWater
        ? `pushed out of the water at ${water}: steered back into it, ${r1(c.apexY - at.y)} below where it fell from, at ${fmt({ x: r1(at.x), y: r1(at.y), z: r1(at.z) })}`
        : `pushed out of the water at ${water}: steered back toward it but came down at ${fmt({ x: r1(at.x), y: r1(at.y), z: r1(at.z) })}, a fall of ${r1(c.apexY - at.y)}`,
      `health ${r1(c.healthBefore)} -> ${r1(bot.health)}`,
      ...c.why
    ];
    this.host.addEvent("break_fall", parts.join("; "));
  }

  private async takeWaterUp(c: Catch, target: Vec3): Promise<string> {
    const { bot } = this.host;
    const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
    const handItem = (): string | undefined => (c.hand === "off" ? bot.inventory.slots[45]?.name : bot.heldItem?.name);
    bot.setControlState("sneak", true);
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        if (!holdsWater(bot.blockAt(target))) return handItem() === "water_bucket" ? BACK_IN_BUCKET : "the water is gone, the bucket is empty: refill it at a water source";
        if (handItem() !== "bucket") {
          await sleep(100);
          continue;
        }
        const eye = eyeOf(bot.entity.position, true);
        const aim = target.offset(0.5, SOURCE_HEIGHT * 0.6, 0.5);
        if (eye.distanceTo(aim) > REACH) return `the water at ${fmt(target)} is out of reach, the bucket is empty: take it up with mc.useOn("bucket", ${fmt(target)})`;
        const look = lookAngles(eye, aim);
        await bot.look(look.yaw, look.pitch, true);
        // Let the look and the sneak reach the server before the use.
        await sleep(60);
        // 11f: as aimed, as the pour was (an enderman beside the water turned it off the source).
        if (this.bucketAsAimed) useAsAimed(bot, () => bot.activateItem(c.hand === "off"));
        else bot.activateItem(c.hand === "off");
        (bot as Bot & { usingHeldItem: boolean }).usingHeldItem = false;
        for (let i = 0; i < 8 && handItem() !== "water_bucket"; i++) await sleep(50);
        if (handItem() === "water_bucket") return BACK_IN_BUCKET;
      }
      return `the water at ${fmt(target)} could not be taken up, the bucket is empty: take it up with mc.useOn("bucket", ${fmt(target)})`;
    } finally {
      bot.setControlState("sneak", false);
    }
  }
}
