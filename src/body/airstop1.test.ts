// Round airstop1 (docs/phases/airstop1.md): the plugin's stop in the air over a deadly drop, at tobycm12 run 01's own shaft.
// The fixture airstop1-01 is the run's recording at 4109.0 s (the box x -38..-22, y 68..88, z -158..-140 of the Nether): a
// one-wide shaft at (-30, 73..80, -150) open down to its lava, the block the bot took off from at (-30, 79, -149) beside it.
// The body is mineflayer's physics over that world (as ledgeFall10o.test.ts), its tick's listeners in the bot's order: 5q's
// capture first (prependListener), the plugin's (its fullStop and its placement's edge walk, as mineflayer-pathfinder's
// index.js has them), then nav's check (keepTheRecentringOnTheFloor). Each case with the knob off (the line) and on.
//   01     the run's jump: a sprint jump from (-29.7, 80, -148.3) over the shaft; at the first tick in the air with the box
//          over the shaft alone, the plugin's stop (the speed taken, nothing to recentre within 0.2), a tick later its
//          placement's stop again and then its edge walk (back and sneak, the look such that back leads over the shaft).
//   49     the two stops of run 49 at this shaft: the body in the air just past the block's edge, the first stop puts it on
//          the cell's middle (5q sets it back over the block), the placement's own a tick later does so again.
//   shallow the same as 01 over a shaft three deep (netherrack at y 77): no deadly drop, nothing done by the round.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { airStopKnobs, deadlyUnderTheBox, keepTheRecentringOnTheFloor } from "./nav";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (registry: unknown, world: unknown) => { simulatePlayer: (state: unknown, world: unknown) => { apply: (bot: unknown) => void } };
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => unknown;
};
const registry = require("prismarine-registry")("1.21.11");
const BlockFor = require("prismarine-block")(registry);
/* eslint-enable @typescript-eslint/no-require-imports */

type Key = "forward" | "back" | "left" | "right" | "jump" | "sprint" | "sneak";
const NO_KEYS: Record<Key, boolean> = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };

const SITE = readSite("airstop1-01");
/** The fixture as the client's world: netherrack under the box, air over and beside it. */
function shaftWorld(): SiteWorld {
  return siteWorld(SITE, (_x, y) => (y < SITE.kept.y0 ? "minecraft:netherrack" : "minecraft:air"));
}
const SHAFT = { x: -30, z: -150 };
/** The block the run took off from. */
const TOOK_OFF = new Vec3(-30, 79, -149);

type Body = EventEmitter & {
  version: string;
  entity: { position: Vec3; velocity: Vec3; onGround: boolean; yaw: number; pitch: number; attributes: object; effects: object; isInLava?: boolean; isInWater?: boolean };
  health: number;
  jumpTicks: number;
  jumpQueued: boolean;
  fireworkRocketDuration: number;
  inventory: { slots: unknown[] };
  controlState: Record<Key, boolean>;
  getControlState: (k: Key) => boolean;
  setControlState: (k: Key, on: boolean) => void;
  blockAt: (p: Vec3) => ReturnType<SiteWorld["getBlock"]>;
};

function bodyAt(world: SiteWorld, at: Vec3, velocity: Vec3, yaw: number): { bot: Body; tick: () => void } {
  const controlState = { ...NO_KEYS };
  const bot = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    entity: { position: at.clone(), velocity: velocity.clone(), onGround: true, yaw, pitch: 0, attributes: {}, effects: {} },
    health: 20,
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] },
    controlState,
    getControlState: (k: Key) => controlState[k],
    setControlState: (k: Key, on: boolean) => {
      controlState[k] = on;
      if (k === "jump" && on) bot.jumpQueued = true;
    },
    blockAt: (p: Vec3) => world.getBlock(p)
  }) as Body;
  const physics = physicsModule.Physics(registry, world);
  const tick = (): void => {
    physics.simulatePlayer(new physicsModule.PlayerState(bot, { ...bot.controlState }), world).apply(bot);
    bot.emit("physicsTick");
  };
  return { bot, tick };
}

/** mineflayer-pathfinder's fullStop (its index.js): every key off, no speed across, the middle of the cell the position floors to when 0.2 off it. */
function pluginsStop(bot: Body): void {
  for (const k of Object.keys(bot.controlState) as Key[]) bot.controlState[k] = false;
  const e = bot.entity;
  e.velocity.x = 0;
  e.velocity.z = 0;
  const cx = Math.floor(e.position.x) + 0.5;
  const cz = Math.floor(e.position.z) + 0.5;
  if (Math.abs(e.position.x - cx) > 0.2) e.position.x = cx;
  if (Math.abs(e.position.z - cz) > 0.2) e.position.z = cz;
}

type Outcome = { lowest: number; lava: boolean; down: Vec3 | null; kept: string[]; stoppedAt: Vec3 | null };

/**
 * The cell the run's edge walk went for after its stop (the drift of 01's "bc" ticks: +0.2 on z, -0.1 on x, toward the
 * block it took off from): moveToEdge's target, refBlock.offset(edge.x + 0.5, 1, edge.z + 0.5), about (-29.5, 81, -148.5).
 */
const EDGE_TARGET = new Vec3(-29.5, 81, -148.5);

/**
 * mineflayer-pathfinder's moveToEdge (its index.js): further than 0.4 from the target, the look away from it (its pitch
 * left out: the walk goes by the yaw), sneak and back down; there the back let go.
 */
function edgeWalk(bot: Body): void {
  const d = bot.entity.position.minus(EDGE_TARGET);
  if (bot.entity.position.distanceTo(EDGE_TARGET) > 0.4) {
    bot.entity.yaw = Math.atan2(-d.x, -d.z);
    bot.controlState.sneak = true;
    bot.controlState.back = true;
  } else bot.controlState.back = false;
}

/**
 * The listeners of the bot's tick in the bot's order: 5q's capture (prepended by keepTheRecentringOnTheFloor), the plugin's,
 * nav's check. The plugin's does nothing until its trigger; that tick its stop (the stop at a node reached in the air, every
 * key let go: the run's "-"), the next its placement's own stop and from then its edge walk (the run's "bc").
 */
function listen(bot: Body, on: boolean): { arm: (trigger: () => boolean) => void; stopped: () => boolean; outcome: (tick: () => void) => Outcome } {
  airStopKnobs.on = on;
  const check = keepTheRecentringOnTheFloor(bot as never);
  const kept: string[] = [];
  bot.on("recentre_kept", (what: string) => kept.push(what));
  let trigger: (() => boolean) | null = null;
  let phase: "walk" | "stop" | "edge" = "walk";
  let stoppedAt: Vec3 | null = null;
  bot.on("physicsTick", () => {
    if (phase === "walk") {
      if (!trigger?.()) return;
      stoppedAt = bot.entity.position.clone();
      pluginsStop(bot);
      phase = "stop";
      return;
    }
    if (phase === "stop") pluginsStop(bot);
    edgeWalk(bot);
    phase = "edge";
  });
  bot.on("physicsTick", () => check());
  return {
    arm: (t) => {
      trigger = t;
    },
    stopped: () => phase !== "walk",
    outcome: (tick) => {
      assert.notEqual(phase, "walk", "the stop came");
      let lowest = bot.entity.position.y;
      let lava = false;
      let down: Vec3 | null = null;
      for (let i = 0; i < 60; i++) {
        tick();
        lowest = Math.min(lowest, bot.entity.position.y);
        lava ||= bot.entity.isInLava === true;
        if (!down && bot.entity.onGround) down = bot.entity.position.clone();
      }
      airStopKnobs.on = true;
      return { lowest, lava, down, kept, stoppedAt };
    }
  };
}

/**
 * The run's jump (01's fall record, -6.51 to -6.21 s): two ticks on the take-off block at a sprint south a little east, the
 * sprint jump, and the plugin's stop at the `stopAt`th tick in the air (the run's: the 4th, at y 81.17 over the shaft's
 * middle, -29.35, -149.48). The start is set so that the 4th tick in the air is there.
 */
function jump01(world: SiteWorld, on: boolean, stopAt = 4): Outcome {
  const { bot, tick } = bodyAt(world, new Vec3(-30.168, 80, -147.582), new Vec3(0.15, 0, -0.2), -0.29);
  const l = listen(bot, on);
  for (const k of ["forward", "sprint"] as const) bot.setControlState(k, true);
  tick();
  tick();
  assert.ok(bot.entity.onGround, "on the block before the jump");
  let inAir = 0;
  l.arm(() => !bot.entity.onGround && ++inAir === stopAt);
  bot.setControlState("jump", true);
  for (let i = 0; i < 20 && !l.stopped(); i++) {
    tick();
    bot.setControlState("jump", false);
  }
  return l.outcome(tick);
}

test("airstop1: deadlyUnderTheBox at the shaft of run 01", () => {
  const world = shaftWorld();
  const at = (p: Vec3): ReturnType<SiteWorld["getBlock"]> => world.getBlock(p);
  assert.equal(deadlyUnderTheBox(at, { x: -29.35, y: 81.17, z: -149.48 }), true, "the run's place at its stop: the box over the shaft alone, lava 8 down");
  assert.equal(deadlyUnderTheBox(at, { x: -29.35, y: 81.17, z: -149.25 }), false, "0.05 of the box over the block it took off from");
  assert.equal(deadlyUnderTheBox(at, { x: -29.7, y: 80, z: -148.3 }), false, "on the take-off block");
  assert.equal(world.getBlock(new Vec3(SHAFT.x, 73, SHAFT.z))?.name, "lava", "the shaft's lava");
  assert.equal(world.getBlock(TOOK_OFF)?.name, "basalt", "the block it took off from");
});

test("airstop1 01: the run's jump, its speed taken over the shaft: the line falls into the lava, the fix comes down on the block it left", () => {
  const line = jump01(shaftWorld(), false);
  const fix = jump01(shaftWorld(), true);
  // The stop came where the run's did: over the shaft's middle at the top of the arc (the run: -29.35, 81.17, -149.48).
  const at = line.stoppedAt!;
  assert.ok(Math.abs(at.x + 29.35) < 0.02 && Math.abs(at.y - 81.17) < 0.01 && Math.abs(at.z + 149.48) < 0.02, `the stop at the run's place: ${at}`);
  assert.ok(line.lava, `the line in the lava (lowest ${line.lowest.toFixed(2)})`);
  assert.equal(line.kept.length, 0, `5q does nothing in the line: ${line.kept.join(" | ")}`);
  assert.ok(!fix.lava && fix.down, `the fix down and not in lava (lowest ${fix.lowest.toFixed(2)})`);
  assert.equal(fix.down!.y, 80, `on the block it left: ${fix.down}`);
  assert.ok(fix.lowest >= 80, `never below its top: lowest ${fix.lowest}`);
  assert.match(fix.kept.join(" | "), /over a deadly drop, its speed taken: over the block it left/);
});

test("airstop1 49: the stop a tick earlier, over the block's edge: 5q sets it back, the placement's own stop a tick later puts it over the shaft; the line falls, the fix holds it", () => {
  const line = jump01(shaftWorld(), false, 3);
  const fix = jump01(shaftWorld(), true, 3);
  assert.match(line.kept.join(" | "), /stopped over the block it left/, "5q sets it back in the line too");
  assert.ok(line.lava, `the line in the lava after the second stop (lowest ${line.lowest.toFixed(2)})`);
  assert.ok(!fix.lava && fix.down?.y === 80, `the fix down on the block (lowest ${fix.lowest.toFixed(2)}, down ${fix.down})`);
  assert.match(fix.kept.join(" | "), /\(a deadly drop under it\), no key until down/);
  assert.match(fix.kept.join(" | "), /stopped again, held there over the block it left/);
});

test("airstop1 shallow: the run's jump and stop over the shaft three deep: the fix does nothing (no deadly drop)", () => {
  const w = shaftWorld();
  w.setBlockStateId(new Vec3(SHAFT.x, 77, SHAFT.z), BlockFor.fromString("minecraft:netherrack", 0).stateId as number);
  const out = jump01(w, true);
  assert.equal(out.kept.length, 0, `nothing kept: ${out.kept.join(" | ")}`);
  assert.ok(out.down && out.down.y === 78, `down in the shaft on its floor at 77: ${out.down}`);
});
