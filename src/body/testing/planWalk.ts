// Round 19f2 (docs/phases/19f2.md): mineflayer-pathfinder's walk without a server, for tests of what its plans hold. A bot over a
// world in memory with enough for the plugin's Movements and its physics (plannerBot), and a plan walked as the plugin walks it
// (walkPlan: its monitorMovement's own key decision over prismarine's physics, a tick at a time). The body's own wrappers of the
// physics (blockSpeed.ts, speedAttribute.ts) are not in it: a walk on plain blocks at the base speed.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { CLIMBABLE_ADDED, installBlockSpeed } from "../blockSpeed";
import { climbPlants, descentColumns, descentKeys, gripWanted, ladderFootNodes, vineKnobs, type DescentState } from "../vines";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("minecraft-data")("1.21.11");
const PluginPhysics = require("mineflayer-pathfinder/lib/physics");
const { Physics, PlayerState } = require("prismarine-physics");
/* eslint-enable @typescript-eslint/no-require-imports */

const CLIMB_PLANT_NAMES = new Set(["vine", ...CLIMBABLE_ADDED]);
/** 19f4: the climbables the game counts no fall in (the climb plants and the ladder). */
const CLIMB_NAMES = new Set([...CLIMB_PLANT_NAMES, "ladder"]);

/** 19f4: walkAsPlugin's options. */
export interface WalkOptions {
  /** The ticks with no key held after the walk's end (the plugin's fullStop); default 40. */
  restTicks?: number;
  /** The walk cut after this many ticks (a stop, a reflex's cut): every key let go there, then the rest. */
  cutAfter?: number;
  /** vines.ts climbControl's hold (78) in the rest: sneak held while gripWanted (its climb cells as vineKnobs have them now). */
  grip?: boolean;
  /** vines.ts climbControl's climb down (79) in the walk: descentKeys over the plugin's keys each tick. */
  descend?: boolean;
  /** Each tick's position and keys (for a look at a walk). */
  trace?: (tick: number, pos: Vec3, keys: Record<string, boolean>) => void;
}

export type MemoryWorld = Bot["world"] & { getBlock: (p: Vec3) => { name: string } | null };

/** A bot over the world: enough for the plugin's Movements (registry, blockAt, game) and for its physics (entity, controls). */
export function plannerBot(w: MemoryWorld): Bot {
  return {
    world: w,
    registry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0, 0, 0), velocity: new Vec3(0, 0, 0), effects: {}, attributes: {}, onGround: true, yaw: 0, pitch: 0 },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    jumpTicks: 0,
    jumpQueued: false,
    physics: Physics(registry, w),
    blockAt: (p: Vec3) => w.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

export type PlannedMove = { x: number; y: number; z: number; parkour?: boolean; toBreak?: Vec3[]; toPlace?: Vec3[] };

/**
 * The plan walked from `start` (at rest) as the plugin walks it (monitorMovement): each tick the next node reached (within 0.35
 * across, under 1 up or down) or the keys its own simulations find (sprint, sprint-jump, walk, walk-jump; none: no key held), then
 * one tick of prismarine's physics. "reached"; "stuck before <node> at <cell>" after `stillTicks` (the plugin's 3.5 s) without a
 * node reached; "a dig or a placing at <node>" (not walked here); "out of time" after `maxTicks`.
 */
export function walkPlan(w: MemoryWorld, start: Vec3, plan: readonly PlannedMove[], stillTicks = 70, maxTicks = 2400): string {
  const bot = plannerBot(w) as unknown as {
    entity: { position: Vec3; yaw: number };
    controlState: Record<string, boolean>;
    physics: { simulatePlayer(state: unknown, world: unknown): void };
  };
  bot.entity.position = start.clone();
  const physics = new PluginPhysics(bot);
  const path = plan.map((n) => Object.assign(new Vec3(n.x + 0.5, n.y, n.z + 0.5), { toBreak: n.toBreak ?? [], toPlace: n.toPlace ?? [] }));
  let last = 0;
  for (let t = 0; t < maxTicks && path.length > 0; t++) {
    const p = bot.entity.position;
    let next = path[0];
    if (Math.abs(next.x - p.x) <= 0.35 && Math.abs(next.z - p.z) <= 0.35 && Math.abs(next.y - p.y) < 1) {
      path.shift();
      last = t;
      if (path.length === 0) return "reached";
      next = path[0];
      if (next.toBreak.length > 0 || next.toPlace.length > 0) return `a dig or a placing at ${next}`;
    }
    if (t - last > stillTicks) return `stuck before ${next.floored()} at ${p.floored()}`;
    bot.entity.yaw = Math.atan2(-(next.x - p.x), -(next.z - p.z));
    const c = bot.controlState;
    c.forward = true;
    c.jump = false;
    c.sprint = false;
    if (physics.canStraightLine(path, true)) c.sprint = true;
    else if (physics.canSprintJump(path)) [c.jump, c.sprint] = [true, true];
    else if (physics.canStraightLine(path)) c.forward = true;
    else if (physics.canWalkJump(path)) c.jump = true;
    else c.forward = false;
    const state = new PlayerState(bot, { ...c });
    bot.physics.simulatePlayer(state, { getBlock: (q: Vec3) => w.getBlock(q) });
    state.apply(bot);
  }
  return "out of time";
}

/** A block's top where the plugin aims a node (its getPositionOnTopOf; MIT, THIRD_PARTY_NOTICES.md), null for a block with no shape. */
function topOf(b: { position: Vec3; shapes: number[][] } | null | undefined): Vec3 | null {
  if (!b || b.shapes.length === 0) return null;
  const p = new Vec3(0.5, 0, 0.5);
  let n = 1;
  for (const s of b.shapes) {
    const h = s[4];
    if (h === p.y) {
      p.x += (s[0] + s[3]) / 2;
      p.z += (s[2] + s[5]) / 2;
      n++;
    } else if (h > p.y) {
      n = 2;
      p.x = 0.5 + (s[0] + s[3]) / 2;
      p.y = h;
      p.z = 0.5 + (s[2] + s[5]) / 2;
    }
  }
  p.x /= n;
  p.z /= n;
  return b.position.plus(p);
}

/**
 * 19f5: the plan's targets as the plugin's postProcessPath sets them (a node in a vine or ladder with a lower next aimed at its
 * own cell's middle, else on top of its block or the one under it, else one under; raw from the first node with work on),
 * each with whether it has work. ladder1: with vineKnobs.ladderFoot on, a ladder's foot at its floor (ladderFootNodes), as the body
 * sets it on each plan.
 */
export function pluginTargets(w: MemoryWorld, plan: readonly PlannedMove[]): Array<Vec3 & { work: boolean }> {
  const blockAt = (p: Vec3): { name: string; position: Vec3; shapes: number[][] } | null => w.getBlock(p) as never;
  const path: Array<Vec3 & { work: boolean }> = [];
  let raw = false;
  plan.forEach((c, i) => {
    const work = (c.toBreak?.length ?? 0) > 0 || (c.toPlace?.length ?? 0) > 0;
    raw ||= work;
    const b = blockAt(new Vec3(c.x, c.y, c.z));
    let target: Vec3;
    if (raw) target = new Vec3(c.x, c.y, c.z);
    else if (b && (b.name === "water" || ((b.name === "ladder" || b.name === "vine") && i + 1 < plan.length && plan[i + 1].y < c.y))) target = new Vec3(c.x + 0.5, c.y, c.z + 0.5);
    else target = topOf(b) ?? topOf(blockAt(new Vec3(c.x, c.y - 1, c.z))) ?? new Vec3(c.x + 0.5, c.y - 1, c.z + 0.5);
    path.push(Object.assign(target, { work }));
  });
  const firstWork = path.findIndex((n) => n.work);
  if (vineKnobs.ladderFoot) ladderFootNodes(firstWork < 0 ? path : path.slice(0, firstWork), (p) => w.getBlock(p));
  return path;
}

/**
 * Round 19f3 (docs/phases/19f3.md): the plan walked from `start` (at rest) as the plugin walks it, climbs too: its
 * postProcessPath's targets (a node in a vine or ladder with a lower next aimed at its own cell, else on top of its block or the
 * one under it, else one under), then each tick the next target reached (within 0.35 across, under 1 up or down) or
 * monitorMovement's keys (sprint, sprint-jump, walk, walk-jump; none: no key), one tick of prismarine's physics in the body's
 * climbing world (blockSpeed.ts); at the plan's end, `restTicks` with no key held (the plugin's goal reached: its fullStop). The
 * end, the deepest drop out of the climb plants (a tick in one counts as a stand) and the feet's height after the rest.
 * 19f4: a ladder's tick counts as a stand too; `options` (a number: the rest's ticks) cut the walk early, hold on in the rest
 * (vines.ts climbControl's 78), climb down as climbControl does (79), trace it; `slid` the blocks gone down in the rest, `cutY`
 * the feet's height at the cut. 19f5: the targets by pluginTargets; the climb down's column phase in a ladder's column too
 * with vineKnobs.ladderDown on (descentColumns).
 */
export function walkAsPlugin(w: MemoryWorld, start: Vec3, plan: readonly PlannedMove[], options: number | WalkOptions = 40): { end: string; fall: number; restY: number; slid: number; cutY: number } {
  const o: WalkOptions = typeof options === "number" ? { restTicks: options } : options;
  const restTicks = o.restTicks ?? 40;
  const bot = plannerBot(w) as unknown as Bot & { physics: { simulatePlayer(s: unknown, world: unknown): void } };
  installBlockSpeed(bot);
  bot.entity.position = start.clone();
  const physics = new PluginPhysics(bot);
  const path = pluginTargets(w, plan);
  let last = 0;
  let fall = 0;
  let from: number | null = null;
  let ticks = 0;
  const descent: DescentState = { creeping: false, last: null, still: 0 };
  const plant = (name: string | undefined): boolean => name !== undefined && climbPlants().includes(name);
  // 19f5: the column phase in a ladder's column too, with vineKnobs.ladderDown on (vines.ts descentColumns).
  const column = (name: string | undefined): boolean => name !== undefined && descentColumns().includes(name);
  const tick = (): void => {
    const state = new PlayerState(bot, { ...bot.controlState });
    bot.physics.simulatePlayer(state, { getBlock: (q: Vec3) => w.getBlock(q) });
    state.apply(bot);
    const q = bot.entity.position;
    o.trace?.(ticks++, q.clone(), { ...bot.controlState });
    const inPlant = CLIMB_NAMES.has(w.getBlock(q.floored())?.name ?? "");
    if (bot.entity.onGround || inPlant) {
      if (from !== null) fall = Math.max(fall, from - q.y);
      from = null;
    } else from ??= q.y;
  };
  let end = "out of time";
  for (let t = 0; t < 2400; t++) {
    if (o.cutAfter !== undefined && t >= o.cutAfter) {
      end = `cut after ${t} ticks`;
      break;
    }
    const p = bot.entity.position;
    let next = path[0];
    if (Math.abs(next.x - p.x) <= 0.35 && Math.abs(next.z - p.z) <= 0.35 && Math.abs(next.y - p.y) < 1) {
      path.shift();
      last = t;
      if (path.length === 0) {
        end = "reached";
        break;
      }
      next = path[0];
      if (next.work) {
        end = `a dig or a placing at ${next}`;
        break;
      }
    }
    if (t - last > 70) {
      end = `stuck before ${next.floored()} at ${p.floored()}`;
      break;
    }
    bot.entity.yaw = Math.atan2(-(next.x - p.x), -(next.z - p.z));
    const c = bot.controlState;
    c.forward = true;
    c.jump = false;
    c.sprint = false;
    if (physics.canStraightLine(path, true)) c.sprint = true;
    else if (physics.canSprintJump(path)) [c.jump, c.sprint] = [true, true];
    else if (physics.canStraightLine(path)) c.forward = true;
    else if (physics.canWalkJump(path)) c.jump = true;
    else c.forward = false;
    if (o.descend) {
      const keys = descentKeys((q) => w.getBlock(q) as never, p, bot.entity.onGround, { x: next.x, y: next.y, z: next.z, toBreak: next.work ? [next] : [] }, descent, plant, column);
      if (keys) {
        for (const k of ["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const) if (keys[k] !== undefined) c[k] = keys[k] as boolean;
      } else c.sneak = false;
    }
    tick();
  }
  Object.assign(bot.controlState, { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false });
  const cutY = bot.entity.position.y;
  let slid = 0;
  for (let t = 0; t < restTicks; t++) {
    const q = bot.entity.position;
    if (o.grip) {
      const feet = q.floored();
      const e = bot.entity as unknown as { onGround: boolean; isInWater?: boolean; isInLava?: boolean };
      bot.controlState.sneak = gripWanted(w.getBlock(feet)?.name, w.getBlock(feet.offset(0, -1, 0)) as { name?: string; boundingBox?: string } | null, e.onGround, e.isInWater === true || e.isInLava === true);
    }
    const y0 = q.y;
    tick();
    if (bot.entity.position.y < y0) slid += y0 - bot.entity.position.y;
  }
  const r2 = (n: number): number => Math.round(n * 100) / 100;
  return { end, fall: r2(fall), restY: r2(bot.entity.position.y), slid: r2(slid), cutY: r2(cutY) };
}
