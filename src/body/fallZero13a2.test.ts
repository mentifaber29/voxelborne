// Round 13a2 (docs/phases/13a2.md): 11i's catch (fallBreak.ts steerBackIntoWater) took a landing that does no damage for a
// fall the health does not outlive with the margin whenever the health was 6 or less (0 > health - FIGHT_FALL_MARGIN), and
// turned a flight that had just got out of the water back into it: the 13a drill at z12a-s8's place (the final merge's
// spider 1), at health 3, a drowned's blow, "pushed out of the water at (-19934, 62, -18564), a fall of 0 onto red_sand: back
// into it", twice, dead. Now a landing with no damage is none at any health; a fall that hurts is as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { fallDamage, landingFactor, predictFall, steerBackIntoWater, yawToward, type SimState, type SimWorld, type Simulator, type SteerState } from "./fallBreak";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (data: unknown, world: SimWorld) => Simulator;
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => SimState;
};
/* eslint-enable @typescript-eslint/no-require-imports */

const NONE = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };

function body(pos: Vec3, vel: Vec3): { bot: unknown } {
  return {
    bot: {
      version: "1.21.11",
      entity: { position: pos.clone(), velocity: vel.clone(), onGround: false, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: false, elytraFlying: false, attributes: {}, yaw: 0, pitch: 0, effects: {} },
      jumpTicks: 0,
      jumpQueued: false,
      fireworkRocketDuration: 0,
      inventory: { slots: [] }
    }
  };
}

function stateAt(pos: Vec3, vel: Vec3): (control: Record<string, boolean>) => SteerState {
  return (control) => new physicsModule.PlayerState(body(pos, vel).bot, control) as unknown as SteerState;
}

/** The steer's own prediction (as steerBackIntoWater makes it): whether steering toward `middle` ends the fall in water. */
function steeredEnds(sim: Simulator, world: SimWorld, state: (c: Record<string, boolean>) => SteerState, middle: { x: number; z: number }): boolean {
  return predictFall(sim, world, state({ ...NONE, forward: true, sprint: true }), 0, -64, undefined, (s) => {
    (s as SteerState).yaw = yawToward(s.pos, middle);
  }).outcome === "ends";
}

// The death's place: the 13a fixture, the beach of red sand level with the lake's top (y 62, the stand at 63).
const SHORE = readSite("13a-z12a-s8-shore");
const WORLD = siteWorld(SHORE, (_x, y) => (y < 44 ? "minecraft:stone" : "minecraft:air")) as unknown as SimWorld;
const physics = physicsModule.Physics(registry, WORLD);
/** The water cell the run's catch named, and its middle. */
const WATER = new Vec3(-19934, 62, -18564);
const MIDDLE = { x: -19933.5, z: -18563.5 };

test("13a2 the death's place: pushed out of the water onto the beach at health 3, a landing of no damage: no catch; the steer would have ended in the water", () => {
  assert.equal(WORLD.getBlock(WATER)?.name, "water");
  assert.equal(WORLD.getBlock(new Vec3(-19934, 62, -18565))?.name, "red_sand");
  // The rep's sample at the catch (14.1 s): risen out of the water cell (-19934, 62, -18564) over its north edge, the box's
  // north side 0.04 over the beach's red sand.
  const state = stateAt(new Vec3(-19934.22, 63.42, -18563.74), new Vec3(-0.06, -0.03, 0));
  const plain = predictFall(physics, WORLD, state(NONE), 0, -64);
  assert.equal(plain.outcome, "ground");
  assert.ok(plain.support && /red_sand|terracotta/.test(plain.support.name), `onto the beach: ${plain.support?.name}`);
  assert.equal(fallDamage(plain.distance, landingFactor(plain.support!.name)), 0, `a fall of ${plain.distance.toFixed(2)}`);
  // The line's reading at health 3 (0 > 3 - 6) went on to the steer, which ends in the water: the run's catch.
  assert.ok(steeredEnds(physics, WORLD, state, MIDDLE), "the steer ends in the water");
  for (const health of [1, 3, 6, 6.5, 20]) assert.equal(steerBackIntoWater(physics, WORLD, state, MIDDLE, 0, -64, health), null, `health ${health}`);
});

// 11i's own measure: a column of water 20 high beside a floor 9 under the body (a fall's hurt of 6), and lower (4: a hurt of 1).
function columnWorld(): SimWorld {
  return siteWorld(
    { name: "made", dim: "overworld", from: "made", kept: { x0: 10, x1: 10, y0: 0, y1: 20, z0: 0, z1: 0 }, palette: ["minecraft:water[level=8]"], rows: Array.from({ length: 21 }, (_, y) => [y, 0, [[0, 1, 0]]] as [number, number, Array<[number, number, number]>]) },
    (_x, y) => (y < 0 ? "minecraft:stone" : "minecraft:air")
  ) as unknown as SimWorld;
}

test("13a2 a fall that hurts is caught as before: 9 down at 10 and at 3, 4 down (a hurt of 1) at 3 and 6; not at 20 nor 4 down at 7 and more", () => {
  const column = columnWorld();
  const sim = physicsModule.Physics(registry, column);
  const beside = (y: number) => stateAt(new Vec3(11.45, y, 0.5), new Vec3(0.1, 0, 0));
  const middle = { x: 10.5, z: 0.5 };
  assert.ok(steerBackIntoWater(sim, column, beside(9), middle, 0, -64, 10), "9 down at 10");
  assert.ok(steerBackIntoWater(sim, column, beside(9), middle, 0, -64, 3), "9 down at 3");
  assert.equal(steerBackIntoWater(sim, column, beside(9), middle, 0, -64, 20), null, "9 down at 20");
  const four = predictFall(sim, column, beside(4)(NONE), 0, -64);
  assert.equal(fallDamage(four.distance, landingFactor(four.support?.name ?? "stone")), 1, `4 down: a fall of ${four.distance.toFixed(2)}`);
  assert.ok(steerBackIntoWater(sim, column, beside(4), middle, 0, -64, 3), "4 down at 3");
  assert.ok(steerBackIntoWater(sim, column, beside(4), middle, 0, -64, 6), "4 down at 6");
  assert.equal(steerBackIntoWater(sim, column, beside(4), middle, 0, -64, 7.5), null, "4 down at 7.5");
  // A step of 2 (no damage) beside the column: none at any health; the steer itself would end in the water.
  assert.ok(steeredEnds(sim, column, beside(2), middle), "the steer from 2 up ends in the water");
  for (const health of [1, 3, 20]) assert.equal(steerBackIntoWater(sim, column, beside(2), middle, 0, -64, health), null, `2 down at ${health}`);
});
