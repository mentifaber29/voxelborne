// Round mount3 (horseRoute.ts, horseRide.ts, steer.ts; docs/phases/mount3.md): a ridden horse jumps up a rise. The pure
// halves: the charge of a jump as the game's client reckons it, the jump as a move of the horse's way on a world made up
// in memory, and the jump itself in the horse's physics (against the rise, up, and onto its top).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { beginJump, horseJumpStrength, horsePhysics, horseState } from "./horseRide";
import { HORSE_BOX, HorseWorld, chargeOf, horseJump, horseRoute, jumpApex, jumpCharge, jumpRise } from "./horseRoute";
import { shortOfIt } from "./steer";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("minecraft-data")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

const FLOOR = 63;
const FEET = FLOOR + 1;
const from = { x: 0.5, y: FEET, z: 0.5 };
/** Stone up to y 63 from -40 to 40, and a terrace `rise` high from x 12 on. */
function terrace(rise: number): { at: (p: Vec3) => Block | null; set: (x: number, y: number, z: number, name: string) => void } {
  const w = new WorldFor(null).sync;
  for (let cx = -3; cx < 3; cx++) for (let cz = -3; cz < 3; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  const stone = registry.blocksByName.stone.defaultState;
  for (let x = -40; x < 40; x++) for (let z = -40; z < 40; z++) for (let y = FLOOR - 3; y <= FLOOR + (x >= 12 ? rise : 0); y++) w.setBlockStateId(new Vec3(x, y, z), stone);
  return {
    at: (p) => w.getBlock(p) as Block | null,
    set: (x, y, z, name) => w.setBlockStateId(new Vec3(x, y, z), registry.blocksByName[name].defaultState)
  };
}

test("mount3: a jump's charge: the key's ticks, the power sent, the share of the jump strength, the height", () => {
  // The game's fall: 0.42 up (a player's jump) carries 1.25 blocks.
  assert.ok(Math.abs(jumpApex(0.42) - 1.2522) < 0.01, String(jumpApex(0.42)));
  assert.deepEqual([1, 5, 8, 9].map((t) => chargeOf(0.7, t).power), [10, 50, 80, 90]);
  assert.ok(Math.abs(chargeOf(0.7, 1).scale - (0.4 + 0.4 / 9)) < 1e-9);
  assert.ok(Math.abs(chargeOf(0.7, 8).scale - (0.4 + 3.2 / 9)) < 1e-9);
  assert.equal(chargeOf(0.7, 9).scale, 1, "from a power of 90 on the whole strength");
  assert.equal(chargeOf(0.7, 30).ticks, 9, "no longer than 9: after 10 ticks the client's bar falls again");
  // The least charge that clears the rise; none for a rise the horse does not reach.
  const two = jumpCharge(0.7, 2)!;
  assert.ok(two.apex >= 2.35 && two.ticks === 9, JSON.stringify(two));
  const strong = jumpCharge(1.0, 2)!;
  assert.ok(strong.ticks < 9 && strong.apex >= 2.35 && strong.apex < 3.2, `a strong horse does not jump its whole height at a rise of two: ${JSON.stringify(strong)}`);
  assert.equal(jumpCharge(0.7, 3), null);
  assert.equal(jumpCharge(0, 2), null);
  assert.deepEqual([0, 0.4, 0.5, 0.7, 0.85, 1.0].map(jumpRise), [0, 0, 0, 2, 4, 5]);
  assert.equal(horseJumpStrength({ attributes: { "minecraft:jump_strength": { value: 0.7 } } } as unknown as Entity), 0.7);
  assert.equal(horseJumpStrength({ attributes: {} } as unknown as Entity), 0, "not told: not asked to jump");
});

test("mount3: the jump as a move of the way: straight at a rise from two columns off, onto a top that holds the horse, with room to its height", () => {
  const w = terrace(2);
  const jump = (x: number, z: number, dx: number, dz: number, strength: number, at = w.at): ReturnType<typeof horseJump> => horseJump(new HorseWorld(at), x, z, FEET, dx, dz, strength);
  const j = jump(10, 0, 1, 0, 0.7)!;
  assert.equal(j.h, FEET + 2);
  assert.equal(j.charge.power, 90);
  assert.equal(jump(10, 0, 1, 0, 0.5), null, "a weak horse");
  assert.equal(jump(9, 0, 1, 0, 0.7), null, "three columns off: no rise there");
  assert.equal(jump(10, 0, 0, 1, 0.7), null, "along the rise: level ground, no jump");
  // The way: without a jump it ends before the rise; with one it goes on over it.
  const no = horseRoute(w.at, from, { x: 20.5, z: 0.5 }, 1.5);
  assert.equal(no.reached, false);
  assert.match(no.stoppedBy ?? "", /a rise of more than 1 block \(stone\)/);
  const yes = horseRoute(w.at, from, { x: 20.5, z: 0.5 }, 1.5, HORSE_BOX, undefined, undefined, 0.7);
  assert.equal(yes.reached, true);
  const at = yes.cells.findIndex((c) => c.jump);
  assert.deepEqual([yes.cells[at - 1].x, yes.cells[at - 1].y, yes.cells[at].x, yes.cells[at].y], [10.5, FEET, 12.5, FEET + 2]);
  assert.equal(yes.cells.filter((c) => c.jump).length, 1);
  // A rise of three: not this horse, a stronger one.
  const three = terrace(3);
  assert.equal(horseRoute(three.at, from, { x: 20.5, z: 0.5 }, 1.5, HORSE_BOX, undefined, undefined, 0.7).reached, false);
  assert.equal(horseRoute(three.at, from, { x: 20.5, z: 0.5 }, 1.5, HORSE_BOX, undefined, undefined, 0.9).reached, true);
  // A roof over the take-off within the jump's height; a second rise right behind the first; water before it; a fence on top.
  const roofed = terrace(2);
  for (let z = -40; z < 40; z++) roofed.set(11, FEET + 5, z, "stone");
  assert.equal(jump(10, 0, 1, 0, 0.7, roofed.at), null, "no room for the rider at the jump's top");
  const stairs = terrace(2);
  for (let z = -40; z < 40; z++) stairs.set(13, FEET + 2, z, "stone");
  assert.equal(jump(10, 0, 1, 0, 0.7, stairs.at), null, "the top holds no horse: the ground rises again a column on");
  const thin = terrace(0);
  for (let z = -40; z < 40; z++) for (let y = FEET; y <= FEET + 1; y++) thin.set(12, y, z, "stone");
  assert.equal(jump(10, 0, 1, 0, 0.7, thin.at), null, "a wall one column thick is no landing");
  assert.equal(horseRoute(thin.at, from, { x: 20.5, z: 0.5 }, 1.5, HORSE_BOX, 20, undefined, 0.7).cells.some((c) => c.jump), false);
  const wet = terrace(2);
  wet.set(11, FLOOR, 0, "water");
  assert.equal(jump(10, 0, 1, 0, 0.7, wet.at), null);
  const fenced = terrace(1);
  for (let z = -40; z < 40; z++) fenced.set(12, FEET + 1, z, "oak_fence");
  assert.equal(jump(10, 0, 1, 0, 0.7, fenced.at), null, "a fence's top is no landing");
});

test("mount3: the jump in the horse's physics: at rest against the rise, up with the charge's speed, forward onto the top", () => {
  for (const [strength, rise] of [[0.7, 2], [1.0, 2], [0.9, 3], [1.0, 5]] as const) {
    const w = terrace(rise);
    const { physics, world } = horsePhysics(registry, w.at, HORSE_BOX);
    const charge = jumpCharge(strength, rise)!;
    let s = horseState({ x: 12 - HORSE_BOX.half, y: FEET, z: 0.5 }, Math.atan2(-1, 0), 0.225, physics.movementSpeedAttribute);
    beginJump(s, charge, true);
    s.onGround = false;
    s.control.forward = true;
    let top = 0;
    let ticks = 0;
    do {
      s = physics.simulatePlayer(s, world);
      top = Math.max(top, s.pos.y - FEET);
      ticks++;
    } while (!s.onGround && ticks < 80);
    assert.equal(s.pos.y, FEET + rise, `strength ${strength}, a rise of ${rise}: landed at ${s.pos.y - FEET} after ${ticks} ticks (top ${top.toFixed(2)}, x ${s.pos.x.toFixed(2)})`);
    assert.ok(Math.abs(top - charge.apex) < 0.05, `the height reckoned (${charge.apex.toFixed(2)}) is the height jumped (${top.toFixed(2)})`);
    assert.ok(s.pos.x > 12 - HORSE_BOX.half + 0.05, "over the edge");
  }
});

test("mount3: a way that ends short says what this horse jumps", () => {
  assert.match(shortOfIt("ride", "horse", { rode: 20, left: 9, outcome: "no_way", stoppedBy: "a rise of more than 1 block (stone)", jumpRise: 2 }).message, /steps of one block, this one jumps up a rise of 2 at most \(straight at it over level ground, onto a top that holds it\), and it needs room over its rider\. You are still on it/);
  assert.match(shortOfIt("ride", "horse", { rode: 20, left: 9, outcome: "no_way", stoppedBy: null, jumpRise: 0 }).message, /this one jumps no higher/);
});
