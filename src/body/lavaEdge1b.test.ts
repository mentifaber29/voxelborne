// Round lavaedge1b (docs/phases/lavaedge1b.md; the owner's word of 2026-12-13: "yes, he should simply take a step to the side
// and not throw a pearl right away"): a body on its dry floor that only reaches into lava beside it (tobycm1 run 40's
// stand, 0.0004 into a lavafall's cell by a corner) steps aside to its own cell's middle before escape_lava's pearl (10x).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { asideCell, lavaAsideKnobs, lavaRunsIn, planWays } from "./lavaEscape";
import { lavaTopsOf, lavaTouchCell, type Lookup } from "./lavaFlow";
import { labWorld } from "./testing/jumpLab";

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);

/** Run 40's place in the lab (lavaEdge1.test.ts's): a lavafall's column at (-1, 1..4, -1) down a hole, the body's cell (0, 1, 0). */
function run40(): { lookup: Lookup; set: (p: Vec3, name: string) => void } {
  const lab = labWorld();
  lab.fill(V(-20, 0, -20), V(20, 0, 20), "nether_wart_block");
  lab.set(V(-1, 5, -1), "lava");
  for (let y = 1; y <= 4; y++) lab.set(V(-1, y, -1), "lava[level=8]");
  lab.set(V(-1, 0, -1), "lava[level=8]");
  lab.fill(V(-1, -1, -1), V(-1, -3, -1), "lava[level=8]");
  return { lookup: (p) => lab.world.getBlock(p) as never, set: lab.set };
}

const STAND = V(0.039, 1, 0.2996);

test("lavaedge1b run 40's stand: the body touches the lavafall's cell by the server's rule, and its own cell's middle is the step aside", () => {
  const { lookup } = run40();
  assert.ok(lavaTouchCell(lavaTopsOf(lookup, true), STAND, { server: true }), "in the lava at the stand");
  assert.deepEqual(asideCell(lookup, STAND, true, "minecraft:the_nether"), V(0, 1, 0));
  assert.equal(lavaTouchCell(lavaTopsOf(lookup, true), V(0.5, 1, 0.5), { server: true }), null, "the middle clear");
});

test("lavaedge1b no step aside: in the air, with the knob off, the feet in a lava cell, over a floor of lava, or where the lava will run in", () => {
  const { lookup, set } = run40();
  assert.equal(asideCell(lookup, STAND, false, "minecraft:the_nether"), null, "in the air");
  lavaAsideKnobs.step = false;
  try {
    assert.equal(asideCell(lookup, STAND, true, "minecraft:the_nether"), null, "knob off");
  } finally {
    lavaAsideKnobs.step = true;
  }
  // A pool: the feet in a lava cell (its middle in the lava).
  set(V(5, 1, 5), "lava");
  assert.equal(asideCell(lookup, V(5.5, 1, 5.5), true, "minecraft:the_nether"), null, "in a lava cell");
  // Standing at a hole's rim, the own cell over lava (no floor of its own): a step to its middle is a fall into it.
  set(V(8, 0, 8), "lava");
  assert.equal(asideCell(lookup, V(8.25, 1, 8.5), true, "minecraft:the_nether"), null, "the floor under the middle is lava");
  // A source just let in beside the own cell on the floor: it runs into the cell (lavaRunsIn), so the pearl as 10x has it.
  set(V(13, 1, 12), "lava");
  assert.equal(lavaRunsIn(lookup, V(12, 1, 12), "minecraft:overworld"), true);
  assert.equal(asideCell(lookup, V(12.75, 1, 12.5), true, "minecraft:overworld"), null, "the lava runs into the cell");
  // Lava over the head's cell falls in.
  set(V(16, 3, 16), "lava");
  assert.equal(lavaRunsIn(lookup, V(16, 1, 16), "minecraft:overworld"), true, "lava over the head");
});

test("lavaedge1b the lava at rest beside: a pool's edge whose run is spent, and run 40's lavafall down its hole, run into nothing", () => {
  const { lookup, set } = run40();
  assert.equal(lavaRunsIn(lookup, V(0, 1, 0), "minecraft:the_nether"), false, "run 40's lavafall falls on down its hole");
  // The overworld's lava at the end of its run (level 6: amount 2, a run of 0 left) beside the own cell.
  set(V(13, 1, 12), "lava[level=6]");
  assert.equal(lavaRunsIn(lookup, V(12, 1, 12), "minecraft:overworld"), false);
  assert.deepEqual(asideCell(lookup, V(12.75, 1, 12.5), true, "minecraft:overworld"), V(12, 1, 12), "a step aside from the pool's edge");
});

test("lavaedge1b the ways: the step aside first, the pearl after it; with none the pearl first as 10x has it", () => {
  const { lookup } = run40();
  const options = { blocks: true, maxPillar: 3, digMs: () => 500, dimension: "minecraft:the_nether", pearls: 8, here: STAND };
  const feet = V(0, 1, 0);
  const aside = planWays(lookup, feet, { ...options, aside: asideCell(lookup, STAND, true, "minecraft:the_nether") });
  assert.deepEqual(aside.slice(0, 2).map((w) => w.kind), ["aside", "pearl"]);
  const none = planWays(lookup, feet, { ...options, aside: null });
  assert.equal(none[0].kind, "pearl");
  assert.ok(!none.some((w) => w.kind === "aside"));
});
