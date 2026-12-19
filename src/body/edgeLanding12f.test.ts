// Round 12f (docs/phases/12f.md): the fall reflex and a landing on a block's very edge. g3d-fix-2's death: thrown 44
// blocks and 20 up by the dragon's takeoff, the bot came down 26 onto the edge of a step of end stone (top 60, the
// ground beside it at 59) with a full water bucket, and the reflex tried nothing. The physics moves a tick down first,
// with the box where it was (over the step's edge by a hair), then across: the box stops on the step's top and ends the
// tick 0.02 past its edge, "on the ground" over no block; the prediction (the same from every tick of the flight) found
// no support, and consider() left the fall alone. The game counts the landing there too: 23 of fall damage at 20.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { fallDamage, predictFall, steerOntoEdge, waterTarget, type FallPrediction, type SimState, type SimWorld, type Simulator, type SteerState } from "./fallBreak";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const registry = require("prismarine-registry")("1.21.11");
const BlockClass = require("prismarine-block")(registry) as { fromStateId(id: number, biome: number): Block };
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (data: unknown, world: SimWorld) => Simulator;
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => SimState;
};
/* eslint-enable @typescript-eslint/no-require-imports */

const NONE = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };

function world(layout: (p: Vec3) => string): SimWorld {
  return {
    getBlock: (p: Vec3) => {
      const block = BlockClass.fromStateId(mcData.blocksByName[layout(p.floored())].defaultState, 0);
      block.position = p.floored();
      return block;
    }
  };
}

/** The death's ground: end stone to 58 (feet at 59), a step one up (feet at 60) for x 30 and below. */
const STEP = world((p) => (p.y < 59 ? "end_stone" : p.y === 59 && p.x <= 30 ? "end_stone" : "air"));

function stateAt(pos: Vec3, vel: Vec3): (control: Record<string, boolean>) => SteerState {
  return (control) =>
    new physicsModule.PlayerState(
      {
        version: "1.21.11",
        entity: { position: pos.clone(), velocity: vel.clone(), onGround: false, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: false, elytraFlying: false, attributes: {}, yaw: 0, pitch: 0, effects: {} },
        jumpTicks: 0,
        jumpQueued: false,
        fireworkRocketDuration: 0,
        inventory: { slots: [] }
      },
      control
    ) as unknown as SteerState;
}

function plainFall(pos: Vec3, vel: Vec3, descended = 0): FallPrediction {
  return predictFall(physicsModule.Physics(mcData, STEP), STEP, stateAt(pos, vel)(NONE), descended, -64, 120);
}

/**
 * The flight's state at tick 74 of the death's fall record ((27.2, 85.5, 14.8), 0.4 a tick east), its x moved in steps of
 * a thousandth until the plain fall lands on the step's edge and leaves it in the landing tick.
 */
function edgeCase(): { pos: Vec3; vel: Vec3; plain: FallPrediction } {
  const vel = new Vec3(0.4, -0.3, 0.1);
  for (let i = 0; i < 3000; i++) {
    const pos = new Vec3(26 + i / 1000, 85.5, 14.8);
    const plain = plainFall(pos, vel, 0.5);
    if (plain.outcome === "ground" && !plain.support && plain.edge) return { pos, vel, plain };
  }
  throw new Error("no start found whose fall leaves the step's edge in its landing tick");
}

test("a fall onto a step's very edge: on the ground at the step's top with no block under the box, the step's block kept as the edge", () => {
  const { plain } = edgeCase();
  assert.equal(plain.feet.y, 60, "on the step's top");
  assert.equal(plain.support, null, "no block under the box at the tick's end");
  assert.deepEqual(plain.edge?.position, new Vec3(30, 59, Math.floor(plain.feet.z)));
  assert.ok(plain.feet.x - 0.3 >= 31, `the box past the step's edge: x ${plain.feet.x.toFixed(3)}`);
  // The fall the game counts there: 26 blocks, 23 of damage, more than a full health.
  assert.ok(fallDamage(plain.distance) >= 20, `damage ${fallDamage(plain.distance)}`);
  // Its water on the step's top would stand beside the body, not in it.
  const target = waterTarget(STEP, plain.edge as Block, plain.feet.y, plain.feet.x, plain.feet.z);
  assert.ok("cell" in target);
  assert.ok(target.cell.x + 1 <= plain.feet.x - 0.3, "the water's cell is beside the box");
});

test("steered toward the step's middle from the flight, the fall lands with a block under the box and the box over its water", () => {
  const { pos, vel, plain } = edgeCase();
  const onto = steerOntoEdge(physicsModule.Physics(mcData, STEP), STEP, stateAt(pos, vel), plain, 0.5, -64);
  assert.ok(onto, "a steered landing");
  assert.deepEqual(onto.middle, { x: 30.5, z: Math.floor(plain.feet.z) + 0.5 });
  const landed = onto.steered;
  assert.equal(landed.outcome, "ground");
  assert.ok(landed.support, "a block under the box");
  // Forward held toward the middle from 3 blocks west of the step, moving east: it lands past the step on the ground at 59
  // (31, 58): a landing with a block under the box all the same, whose water the box is in.
  assert.equal(landed.feet.y, landed.support.position.y + 1);
  const target = waterTarget(STEP, landed.support, landed.feet.y, landed.feet.x, landed.feet.z);
  assert.ok("cell" in target, JSON.stringify(target));
  // The box at the landing overlaps the water's cell across: the water ends the fall.
  assert.ok(landed.feet.x - 0.3 < target.cell.x + 1 && landed.feet.x + 0.3 > target.cell.x, `box ${(landed.feet.x - 0.3).toFixed(3)} to ${(landed.feet.x + 0.3).toFixed(3)}, water's cell ${target.cell.x}`);
  assert.ok(fallDamage(landed.distance) >= 20, "the same fall, now caught");
});

test("a plain landing with a block under the box keeps no edge, and no steer is taken", () => {
  // Well onto the step, and well onto the ground beside it.
  for (const x of [29.5, 33.5]) {
    const p = plainFall(new Vec3(x, 80, 15.5), new Vec3(0, 0, 0));
    assert.equal(p.outcome, "ground");
    assert.ok(p.support, `a block under the box at x ${x}`);
    assert.equal(p.edge, undefined);
    assert.equal(steerOntoEdge(physicsModule.Physics(mcData, STEP), STEP, stateAt(new Vec3(x, 80, 15.5), new Vec3(0, 0, 0)), p, 0, -64), null);
  }
});
