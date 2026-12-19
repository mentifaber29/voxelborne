// Round 10c: an offline jump lab. A world in memory (prismarine-world), a bot with mineflayer's own physics
// (prismarine-physics as mineflayer moves the bot, its keys as mineflayer keeps them), mineflayer-pathfinder's walk
// emulated as its monitorMovement presses the keys (lavaShore9v.test's emulateWalk), and the body's guards when asked.
// For the unit tests of jumps.ts and the round's measurements (docs/phases/10c.md).
import { EventEmitter } from "node:events";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { holdJumps } from "../jumps";
import { holdTheDriftAtEdges, keepStepsOnTheirLanding } from "../nav";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const BlockFor = require("prismarine-block")(mcData);
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (data: unknown, world: unknown) => { simulatePlayer: (s: unknown, w: unknown) => void };
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => { apply: (bot: unknown) => void };
};
const PluginPhysics = require("mineflayer-pathfinder/lib/physics.js") as new (bot: unknown) => {
  canStraightLine(path: Vec3[], sprint?: boolean): boolean;
  canSprintJump(path: Vec3[], jumpAfter?: number): boolean;
  canWalkJump(path: Vec3[], jumpAfter?: number): boolean;
};
/* eslint-enable @typescript-eslint/no-require-imports */

export type Keys = { forward: boolean; back: boolean; left: boolean; right: boolean; jump: boolean; sprint: boolean; sneak: boolean };
const NONE: Keys = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
/** A body standing on the ground falls this fast each tick as the physics leaves it (gravity, met by the floor). */
export const ON_GROUND_VY = -0.0784000015258789;

export type LabWorld = Bot["world"] & { setBlockStateId(p: Vec3, stateId: number): void };

/** A world of air over the chunks round (0, 0) (6 by 6), `fill` setting its blocks; stateIds by name. */
export function labWorld(): { world: LabWorld; set: (p: Vec3, name: string) => void; fill: (a: Vec3, b: Vec3, name: string) => void } {
  const world = new WorldFor(null).sync as LabWorld;
  for (let cx = -3; cx < 3; cx++) for (let cz = -3; cz < 3; cz++) (world as unknown as { setColumn(x: number, z: number, c: unknown): void }).setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  const ids = new Map<string, number>();
  const id = (name: string): number => {
    let s = ids.get(name);
    if (s === undefined) {
      s = BlockFor.fromString(name.includes(":") ? name : `minecraft:${name}`, 0).stateId as number;
      ids.set(name, s);
    }
    return s;
  };
  const set = (p: Vec3, name: string): void => world.setBlockStateId(p, id(name));
  const fill = (a: Vec3, b: Vec3, name: string): void => {
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) for (let z = Math.min(a.z, b.z); z <= Math.max(a.z, b.z); z++) set(new Vec3(x, y, z), name);
  };
  return { world, set, fill };
}

export type PhysicsBot = Bot & { tick: () => void };

/** A bot in `world` with mineflayer's physics, calm, the plugin's walk under way. */
export function labBot(world: LabWorld, at: Vec3, yaw: number, extra: Record<string, unknown> = {}): PhysicsBot {
  const physics = physicsModule.Physics(mcData, world);
  const controlState: Keys = { ...NONE };
  const bot = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    registry: mcData,
    entity: { id: 1, position: at.clone(), velocity: new Vec3(0, ON_GROUND_VY, 0), onGround: true, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: true, elytraFlying: false, yaw, pitch: 0, attributes: {}, effects: {}, height: 1.8, width: 0.6 },
    entities: {},
    health: 20,
    game: { dimension: "minecraft:overworld" },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] },
    physics,
    controlState,
    food: 20,
    pathfinder: { isMoving: () => true },
    world,
    blockAt: (p: Vec3) => world.getBlock(p),
    setControlState(control: keyof Keys, state: boolean): void {
      if (controlState[control] === state) return;
      controlState[control] = state;
      if (control === "jump" && state) (bot as unknown as { jumpQueued: boolean }).jumpQueued = true;
    },
    getControlState(control: keyof Keys): boolean {
      return controlState[control];
    },
    clearControlStates(): void {
      for (const k of Object.keys(controlState) as Array<keyof Keys>) controlState[k] = false;
    },
    tick(): void {
      const state = new physicsModule.PlayerState(bot, { ...controlState });
      physics.simulatePlayer(state, { getBlock: (p: Vec3) => world.getBlock(p) });
      state.apply(bot);
    },
    ...extra
  });
  return bot as unknown as PhysicsBot;
}

export const keysOf = (bot: Bot): string => (Object.keys(bot.controlState) as Array<keyof Keys>).filter((k) => bot.controlState[k]).map((k) => (k === "sneak" ? "c" : k[0])).join("") || "-";

export interface WalkOptions {
  /** The body's step guard and drift hold after the plugin's keys (as setupNavigation's tick). */
  guard?: boolean;
  /** Every key let go from the first tick in the air on (the plugin's let-go). */
  letGoInAir?: boolean;
  /** A hit's push (vanilla's knockback 0.4 in the air: the speed across halved, the push added) on this tick after the take-off. */
  hit?: { tick: number; push: { x: number; z: number } };
  /** Called each tick after the plugin's keys and before the guard (another guard's hold). */
  each?: (bot: PhysicsBot, tick: number) => void;
  /** 10c: the jump's take-off guard (jumps.ts holdJumps) after the step guard, as setupNavigation's tick; the plan emitted (path_update) for it. */
  jumpHold?: boolean;
  /** 11j: called at the end of each tick, after every guard (the lava guard's decision: lavaGuard.ts settle). */
  settle?: () => void;
}

export interface WalkTrack {
  /** The tick the body left the ground first with the jump key, -1 when none. */
  tookOff: number;
  /** Where it took off. */
  takeOff: Vec3 | null;
  lowest: number;
  end: Vec3;
  /** The plan's nodes left (0: walked). */
  left: number;
  track: string[];
  held: string[];
  /** Ticks the body pressed into a block across (collided horizontally) while in the air. */
  caught: number;
}

/**
 * mineflayer-pathfinder's walk along `nodes` (its monitorMovement: a node reached within 0.35 across and 1 up or down,
 * the look at the next one, forward, then its four physics checks in order), `ticks` ticks.
 */
export function emulateWalk(bot: PhysicsBot, nodes: Vec3[], ticks: number, options: WalkOptions = {}): WalkTrack {
  const helper = new PluginPhysics(bot);
  const drift = options.guard ? holdTheDriftAtEdges(bot) : null;
  const stepHold = options.guard ? keepStepsOnTheirLanding(bot, () => 4, () => drift?.holding() ?? false) : null;
  const jumpHold = options.jumpHold ? holdJumps(bot) : null;
  const held: string[] = [];
  bot.on("step_held" as never, ((w: string) => held.push(w)) as never);
  bot.on("jump_held" as never, ((w: string) => held.push(`jump: ${w}`)) as never);
  // The nodes as the plugin keeps them (a parkour landing flagged), the same array it shifts (jumps.ts tapPlan reads it).
  const path = nodes.map((n) => Object.assign(n.clone(), { parkour: (n as Vec3 & { parkour?: boolean }).parkour === true }));
  if (jumpHold) bot.emit("path_update" as never, { status: "success", path } as never);
  let lowest = bot.entity.position.y;
  const track: string[] = [];
  let tookOff = -1;
  let takeOff: Vec3 | null = null;
  let caught = 0;
  let wasGround = bot.entity.onGround;
  for (let i = 0; i < ticks; i++) {
    const before = bot.entity.position.clone();
    bot.tick();
    const airborne = !bot.entity.onGround;
    if (airborne && wasGround && tookOff < 0 && bot.entity.velocity.y > 0) {
      tookOff = i;
      takeOff = before;
    }
    wasGround = bot.entity.onGround;
    if (airborne && (bot.entity as { isCollidedHorizontally?: boolean }).isCollidedHorizontally) caught++;
    if (options.hit && tookOff >= 0 && i === tookOff + options.hit.tick) {
      const v = bot.entity.velocity;
      v.x = v.x / 2 + options.hit.push.x;
      v.z = v.z / 2 + options.hit.push.z;
    }
    const letGo = options.letGoInAir && tookOff >= 0 && airborne;
    if (letGo) bot.clearControlStates();
    else if (path.length > 0) {
      const p = bot.entity.position;
      let dx = path[0].x - p.x;
      let dz = path[0].z - p.z;
      if (Math.abs(dx) <= 0.35 && Math.abs(dz) <= 0.35 && Math.abs(path[0].y - p.y) < 1) {
        path.shift();
        if (path.length > 0) {
          dx = path[0].x - p.x;
          dz = path[0].z - p.z;
        } else bot.clearControlStates();
      }
      if (path.length > 0) {
        bot.entity.yaw = Math.atan2(-dx, -dz);
        bot.setControlState("forward", true);
        bot.setControlState("jump", false);
        if ((bot.entity as { isInWater?: boolean }).isInWater) {
          bot.setControlState("jump", true);
          bot.setControlState("sprint", false);
        } else if (helper.canStraightLine(path, true)) bot.setControlState("sprint", true);
        else if (helper.canSprintJump(path)) {
          bot.setControlState("jump", true);
          bot.setControlState("sprint", true);
        } else if (helper.canStraightLine(path)) bot.setControlState("sprint", false);
        else if (helper.canWalkJump(path)) {
          bot.setControlState("jump", true);
          bot.setControlState("sprint", false);
        } else {
          bot.setControlState("forward", false);
          bot.setControlState("sprint", false);
        }
      }
    }
    options.each?.(bot, i);
    stepHold?.();
    jumpHold?.();
    drift?.();
    options.settle?.();
    const p = bot.entity.position;
    lowest = Math.min(lowest, p.y);
    track.push(`${i} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} ${keysOf(bot)}`);
  }
  return { tookOff, takeOff, lowest, end: bot.entity.position.clone(), left: path.length, track, held, caught };
}
