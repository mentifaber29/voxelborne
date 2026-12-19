// Round 7h: how high a pillar goes to be out of the reach of what strikes at hand, and what is dug for it (pillarUp.ts
// planPillar), pure. The places of the server test: z1o-s1's closed cave 3 high, z1p-s1's one-wide stair (the step above
// one higher), a low ceiling; and the refusals (too high, gravel or water at the ceiling, too few blocks). 14k
// (docs/phases/14k.md): where the floor within 2 is higher than the 8 columns next to it, 7h's plan with pillarKnobs.ring off
// and the ring's beside it; against a wither skeleton 4 up (pillarKnobs.witherHigh, the owner's decision of 2026-11-30).
import assert from "node:assert/strict";
import { test } from "node:test";
import { backOffCell, blowInReach, pillarKnobs, planPillar } from "./pillarUp";
import type { CellLookup } from "./walls";

/** A world from a list of blocks (anything not listed is air), within 20 of the origin. */
function world(blocks: Record<string, string>): CellLookup {
  return (x, y, z) => {
    if (Math.abs(x) > 20 || Math.abs(z) > 20 || Math.abs(y) > 20) return null;
    const name = blocks[`${x},${y},${z}`] ?? "air";
    return { name, boundingBox: name === "air" || name === "water" || name === "lava" || name === "light" ? "empty" : "block" };
  };
}
const fill = (b: Record<string, string>, lo: [number, number, number], hi: [number, number, number], name: string): void => {
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) b[`${x},${y},${z}`] = name;
};
const ZOMBIE = [{ name: "zombie", height: 1.95 }];
const feet = { x: 0, y: 0, z: 0 };
const stoneMs = (): number => 560;
const opts = { carried: 64, digMs: stoneMs };

/** A flat floor at y -1 and rock from `ceiling` up (to 10), as wide as the world. */
function room(ceiling: number | null): Record<string, string> {
  const b: Record<string, string> = {};
  fill(b, [-6, -3, -6], [6, -1, 6], "stone");
  if (ceiling !== null) fill(b, [-6, ceiling, -6], [6, 10, 6], "stone");
  return b;
}

test("on open ground: 2 up for a zombie, nothing to dig", () => {
  const plan = planPillar(world(room(null)), feet, ZOMBIE, opts);
  assert.equal(plan.ok, true, plan.why);
  assert.equal(plan.blocks, 2);
  assert.equal(plan.top, 2);
  assert.deepEqual(plan.dig, []);
});

test("z1o-s1's cave, 3 high: 2 up, the one cell of the ceiling over the head dug first", () => {
  const plan = planPillar(world(room(3)), feet, ZOMBIE, opts);
  assert.equal(plan.ok, true, plan.why);
  assert.equal(plan.blocks, 2);
  assert.deepEqual(plan.dig, [{ x: 0, y: 3, z: 0 }]);
  assert.match(plan.why, /^2 up, out of their reach, 1 of the ceiling dug first$/);
});

test("a low ceiling, 2 high: 2 up, two cells dug from the lowest", () => {
  const plan = planPillar(world(room(2)), feet, ZOMBIE, opts);
  assert.equal(plan.ok, true, plan.why);
  assert.equal(plan.blocks, 2);
  assert.deepEqual(plan.dig, [{ x: 0, y: 2, z: 0 }, { x: 0, y: 3, z: 0 }]);
});

/** 14k: the plan with pillarKnobs.ring as given (7h's 8 columns when off), the knob set back after. */
function ringed<T>(ring: boolean, f: () => T): T {
  const was = pillarKnobs.ring;
  pillarKnobs.ring = ring;
  try {
    return f();
  } finally {
    pillarKnobs.ring = was;
  }
}

test("z1p-s1's one-wide stair (each column cut 3 high, the step above one higher): 3 up, two cells dug; 14k's ring: 4 up (the step two above), three dug", () => {
  const b: Record<string, string> = {};
  fill(b, [-6, -6, -3], [6, 10, 3], "stone");
  // The stair rising east: the feet at x, cut x to x + 2.
  for (let x = -3; x <= 3; x++) fill(b, [x, x, 0], [x, x + 2, 0], "air");
  const plan = ringed(false, () => planPillar(world(b), feet, ZOMBIE, opts));
  assert.equal(plan.ok, true, plan.why);
  assert.equal(plan.blocks, 3);
  assert.equal(plan.top, 3);
  assert.deepEqual(plan.dig, [{ x: 0, y: 3, z: 0 }, { x: 0, y: 4, z: 0 }]);
  assert.match(plan.why, /the floor beside it 1 over its own, 2 of the ceiling dug first/);
  // 14k: the step two east (its floor 2 over the feet) is within the ring of 2: 2 over it, the cap 3 over it.
  const ring = ringed(true, () => planPillar(world(b), feet, ZOMBIE, opts));
  assert.deepEqual([ring.ok, ring.blocks, ring.top, ring.floor], [true, 4, 4, 2], ring.why);
  assert.deepEqual(ring.dig, [{ x: 0, y: 3, z: 0 }, { x: 0, y: 4, z: 0 }, { x: 0, y: 5, z: 0 }]);
  assert.match(ring.why, /the floor beside it 2 over its own, 3 of the ceiling dug first/);
});

test("a ledge 2 up beside the feet: out of reach is 4 up, more than 3: no pillar; 14k's ring: 4 up, 2 over the ledge", () => {
  const b = room(null);
  fill(b, [1, 0, -1], [1, 1, 1], "stone");
  const plan = ringed(false, () => planPillar(world(b), feet, ZOMBIE, opts));
  assert.equal(plan.ok, false);
  assert.match(plan.why, /out of their reach is 4 up, the floor beside it 2 over its own, more than 3/);
  // 14k: the cap counted from the ledge's top (the highest floor within 2): 4 up is 2 over it.
  const ring = ringed(true, () => planPillar(world(b), feet, ZOMBIE, opts));
  assert.deepEqual([ring.ok, ring.blocks], [true, 4], ring.why);
});

test("a wither skeleton (2.4 high): 3 up on a flat floor; 14k (the owner's decision of 2026-11-30): 4 up, out of a jumping one's reach", () => {
  const wither = [{ name: "wither_skeleton", height: 2.4 }];
  const was = pillarKnobs.witherHigh;
  pillarKnobs.witherHigh = 3;
  try {
    const plan = planPillar(world(room(null)), feet, wither, opts);
    assert.equal(plan.ok, true, plan.why);
    assert.equal(plan.blocks, 3);
  } finally {
    pillarKnobs.witherHigh = was;
  }
  const plan = planPillar(world(room(null)), feet, wither, opts);
  assert.deepEqual([plan.ok, plan.blocks, plan.climbMax], [true, 4, 4], plan.why);
});

test("the floor round it one lower (on a step): 1 up is out of their reach", () => {
  const b: Record<string, string> = {};
  fill(b, [-6, -4, -6], [6, -2, 6], "stone");
  b["0,-1,0"] = "stone";
  const plan = planPillar(world(b), feet, ZOMBIE, opts);
  assert.equal(plan.ok, true, plan.why);
  assert.equal(plan.blocks, 1);
});

test("gravel over the ceiling it would dig, water beside it, a ceiling of obsidian, too few blocks, nothing under the feet: no pillar", () => {
  const gravel = room(3);
  gravel["0,4,0"] = "gravel";
  assert.match(planPillar(world(gravel), feet, ZOMBIE, opts).why, /gravel over the ceiling it would dig/);
  const wet = room(3);
  wet["1,3,0"] = "water";
  assert.match(planPillar(world(wet), feet, ZOMBIE, opts).why, /water beside the stone it would dig/);
  const hard = room(3);
  hard["0,3,0"] = "obsidian";
  assert.match(planPillar(world(hard), feet, ZOMBIE, { carried: 64, digMs: (_c, name) => (name === "obsidian" ? 9400 : 560) }).why, /obsidian over the head takes 9.4 s/);
  assert.match(planPillar(world(room(null)), feet, ZOMBIE, { carried: 1, digMs: stoneMs }).why, /1 blocks carried, 2 wanted/);
  assert.match(planPillar(world({}), feet, ZOMBIE, opts).why, /nothing under the feet/);
});

test("on its own pillar's top (the floor round it 2 under the feet, or none within 3): out of their reach already, 0 up", () => {
  const two = room(null);
  fill(two, [0, -1, 0], [0, 1, 0], "cobblestone");
  const plan = planPillar(world(two), { x: 0, y: 2, z: 0 }, ZOMBIE, opts);
  assert.equal(plan.ok, true, plan.why);
  assert.equal(plan.blocks, 0);
  assert.match(plan.why, /out of their reach already \(the floor beside it 2 under its feet\)/);
  const tall = room(null);
  fill(tall, [0, -1, 0], [0, 4, 0], "cobblestone");
  assert.equal(planPillar(world(tall), { x: 0, y: 5, z: 0 }, ZOMBIE, opts).blocks, 0);
});

test("z1p-s1's stair, the zombies on the step above (east): one cell back is one down the stair (west); a flat tunnel's level; a step up; none at the stair's foot or into lava", () => {
  const stair: Record<string, string> = {};
  fill(stair, [-6, -6, -3], [6, 10, 3], "stone");
  for (let x = -3; x <= 3; x++) fill(stair, [x, x, 0], [x, x + 2, 0], "air");
  assert.deepEqual(backOffCell(world(stair), { x: 0, y: 0, z: 0 }, { dx: 1, dz: 0 }), { x: -1, y: -1, z: 0 });
  // At the stair's foot (x -3, rock west of it): no cell back.
  assert.equal(backOffCell(world(stair), { x: -3, y: -3, z: 0 }, { dx: 1, dz: 0 }), null);
  // Coming down the stair at the bot from the west: one back is one up (east), the head room over the old head cut.
  assert.deepEqual(backOffCell(world(stair), { x: 0, y: 0, z: 0 }, { dx: -1, dz: 0 }), { x: 1, y: 1, z: 0 });
  const tunnel: Record<string, string> = {};
  fill(tunnel, [-6, -3, -3], [6, 4, 3], "stone");
  fill(tunnel, [-5, 0, 0], [5, 1, 0], "air");
  assert.deepEqual(backOffCell(world(tunnel), { x: 0, y: 0, z: 0 }, { dx: 1, dz: 0 }), { x: -1, y: 0, z: 0 });
  tunnel["-1,-1,0"] = "lava";
  tunnel["-1,-2,0"] = "stone";
  assert.equal(backOffCell(world(tunnel), { x: 0, y: 0, z: 0 }, { dx: 1, dz: 0 }), null);
});

test("8b: a blow out of reach after the turn to it is skipped, one the reach rule refuses is no throw; in reach it is made", () => {
  let made = 0;
  assert.equal(blowInReach(() => false, () => ((made += 1), true)), false);
  assert.equal(made, 0, "not made out of reach");
  assert.equal(
    blowInReach(
      () => true,
      () => {
        throw new Error("cannot hit zombie: 3.0 from the eyes, beyond the 3 a player reaches");
      }
    ),
    false
  );
  assert.equal(blowInReach(() => true, () => ((made += 1), true)), true);
  assert.equal(made, 1);
  // strike's false (it jumps for the blow instead) passes through.
  assert.equal(blowInReach(() => true, () => false), false);
});
