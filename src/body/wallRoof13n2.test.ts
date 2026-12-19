// Round 13n2, the coordinator's second piece: the roof over the head (walls.ts roofOf) against blazes, only if z12c-s7's
// place bears it out. z12c-s7 (the line dd97504, server 7, 296.2 min, the Nether, "slain by Blaze"): the break-off walled the
// bot in at (-550, 68, 1564) beside a blaze spawner's cage room; a fireball's fire came into its cell over the open top,
// out_of_fire stepped it up onto its own walls, and a blaze hovering at the head's height struck it twice. The fixture
// 13n2-z12c-s7-walls is the place at the death (a copy of server 7's DIM-1 region files). The cell over the head there
// has nothing a player could place a block against from inside (the room's air over it, fire or air beside it at its
// height): roofOf gives no roof, so a blaze trigger alone would not have changed this death. 13q (the owner, "the three-high
// walls"): a block a jump puts on a wall's top first (walls.ts roofStepOf), then the roof against its side.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { REPLACEABLE } from "./blocks";
import { readSite, siteLookup } from "./testing/siteFixture";
import { boxOf, planWalls, roofOf, type CellLookup } from "./walls";

const replaceable = (name: string): boolean => REPLACEABLE.has(name);

function place(): CellLookup {
  const site = siteLookup(readSite("13n2-z12c-s7-walls"));
  return (x, y, z) => site(new Vec3(x, y, z));
}
const FEET = { x: -550, y: 68, z: 1564 };

test("z12c-s7's walls: the eight cells closed round (-550, 68, 1564), fire in the cell and on the walls' tops", () => {
  const lookup = place();
  const plan = planWalls(lookup, FEET, [], replaceable);
  assert.equal(plan.why, "walled in already");
  assert.equal(lookup(FEET.x, FEET.y, FEET.z)?.name, "fire", "the fire in the bot's cell at the death");
  // The fireballs' fire on the tops of the east, west and south walls, at the height of the cell over the head.
  for (const [x, z] of [[-549, 1564], [-551, 1564], [-550, 1565]]) assert.equal(lookup(x, 70, z)?.name, "fire", `fire at (${x}, 70, ${z})`);
});

test("z12c-s7's walls: the cell over the head is open to the side and over it, with nothing to place a block against from inside: no roof", () => {
  const lookup = place();
  assert.equal(lookup(FEET.x, 70, FEET.z)?.boundingBox, "empty", "the cell over the head");
  assert.equal(lookup(FEET.x, 71, FEET.z)?.boundingBox, "empty", "the room's air over it");
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.notEqual(lookup(FEET.x + dx, 70, FEET.z + dz)?.boundingBox, "block", `beside it at ${dx},${dz}`);
  assert.equal(roofOf(lookup, FEET, [], replaceable), null);
});

test("13q: z12c-s7's walls: a block on a wall's top in a jump gives the roof something to be placed against", async () => {
  const { roofStepOf } = await import("./walls");
  const site = siteLookup(readSite("13n2-z12c-s7-walls"));
  // The fires taken out (the drill's start), and then the jump's block put.
  const noFire = (put: string[] = []): CellLookup => (x, y, z) => {
    if (put.includes(`${x},${y},${z}`)) return { name: "netherrack", boundingBox: "block" };
    const b = site(new Vec3(x, y, z));
    return b && (b.name === "fire" || b.name === "soul_fire") ? { name: "air", boundingBox: "empty" } : b;
  };
  assert.equal(roofOf(noFire(), FEET, [], replaceable), null, "no roof from inside");
  const step = roofStepOf(noFire(), FEET, [], replaceable);
  assert.deepEqual(step && { x: step.x, y: step.y, z: step.z, side: step.side }, { x: -549, y: 70, z: 1564, side: "east" }, "on the east wall's top");
  // The sides toward the shooters first: north first, the north wall's top.
  assert.equal(roofStepOf(noFire(), FEET, [], replaceable, [[0, -1], [1, 0]])?.side, "north");
  // A blaze's box in the east cell: the next side.
  const blaze = { name: "blaze", box: boxOf({ x: -548.5, y: 70, z: 1564.5 }, 0.6, 1.8) };
  assert.equal(roofStepOf(noFire(), FEET, [blaze], replaceable)?.side, "west");
  // The block in: the roof over the head has its face (the block's side), and no jump is wanted any more.
  const put = noFire(["-549,70,1564"]);
  assert.equal(roofOf(put, FEET, [], replaceable)?.state, "fill");
  assert.equal(roofStepOf(put, FEET, [], replaceable), null);
  // Over a full block over the cell (a ceiling): roofOf's, no jump.
  assert.equal(roofStepOf(noFire(["-550,71,1564"]), FEET, [], replaceable), null);
});
