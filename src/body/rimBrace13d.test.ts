// Round 13d (docs/phases/13d.md): the brace at a rim one wide over the lava sea, with no stand off the hoglin's side, no way back
// on foot and no fence (12t's open point: z11r-s2's drill, 2 of 6 dead on 12t's fix; shoreRim12t's set). Offline on the places
// (12t's fixtures): where the shield fight's sword waits for the hoglin's blow (rimFence.ts holdForTheBlow), and the cell whose
// middle the feet go back to (toTheMiddle's reading: standCell, MIDDLE_OFF).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { HOGLIN_REACH, INSIDE_SHIFT, MIDDLE_OFF, edgeCell, holdForTheBlow, inHoglinReach, insidePlace, standCell } from "./rimFence";
import { rimGuardOnlyRead } from "./shield";
import { readSite, siteLookup } from "./testing/siteFixture";

const R11 = siteLookup(readSite("12t-z11r-s2-rim"));
const SHORE = siteLookup(readSite("12t-z11o-s7-rim"));

function botOn(lookup: (p: Vec3) => unknown, feet: Vec3, health = 20): Bot {
  return { entity: { position: feet }, health, blockAt: (p: Vec3) => lookup(p) } as unknown as Bot;
}

test("13d holdForTheBlow: a hoglin whose open blow carries the bot over the rim (z11r-s2's cell, the shore's): the sword waits; not a zombie there, not a hoglin on open ground", () => {
  const atRim = botOn(R11, new Vec3(-385.5, 39, -695.5));
  assert.equal(holdForTheBlow(atRim, { name: "hoglin", position: new Vec3(-383.3, 39.2, -696.7) }), true, "z11r-s2's hoglin, at hand from the east");
  assert.equal(holdForTheBlow(atRim, { name: "zoglin", position: new Vec3(-383.3, 39.2, -696.7) }), true);
  assert.equal(holdForTheBlow(atRim, { name: "zombie", position: new Vec3(-383.3, 39.2, -696.7) }), false, "not the zombie kind (its blocked blow pushes nothing)");
  assert.equal(holdForTheBlow(atRim, { name: "hoglin" }), false, "no position");
  const onShore = botOn(SHORE, new Vec3(-1672.5, 33, 1092.5));
  assert.equal(holdForTheBlow(onShore, { name: "hoglin", position: new Vec3(-1670.5, 34, 1093.5) }), true, "the shore's rim column, the hoglin east");
  // Inland on the shore's nylium, the hoglin pushing east (away from the lava): open ground for 6 along its way.
  const inland = botOn(SHORE, new Vec3(-1660.5, 34, 1096.5));
  assert.equal(holdForTheBlow(inland, { name: "hoglin", position: new Vec3(-1662.5, 34, 1096.5) }), false, "pushed inland: the fight as before");
});

test("13d toTheMiddle's cell: the floor's cell under the feet after a blocked push toward the edge (z11r-s2's 0.97 off), its middle; MIDDLE_OFF below the pushes measured", () => {
  // The drill's first blocked push left the feet at (-386.26, 39, -694.9): still over the rim's cell (-387 is the drop).
  const own = standCell(R11 as never, { x: -386.26, y: 39, z: -694.9 });
  assert.ok(own, "a cell under the feet");
  assert.deepEqual([own.x, own.y, own.z], [-386, 39, -696], "the rim's cell it was pushed out of (its box still over it): its middle is where the bot stood");
  const off = Math.hypot(-386.26 - (own.x + 0.5), -694.9 - (own.z + 0.5));
  assert.ok(off >= MIDDLE_OFF, `stepped back from ${off.toFixed(2)}`);
  assert.ok(MIDDLE_OFF < 0.3, "a blocked hoglin push carries 0.3 at the least (11d, 12t's drill)");
});

test("13d insidePlace: the cell's middle INSIDE_SHIFT toward the hoglin (z11r-s2's rim: 0.2 more floor along its push west), the box still over the cell", () => {
  const own = new Vec3(-386, 39, -696);
  const p = insidePlace(own, { x: -383.3, y: 39.2, z: -696.7 });
  assert.ok(Math.abs(Math.hypot(p.x - -385.5, p.z - -695.5) - INSIDE_SHIFT) < 1e-9, "INSIDE_SHIFT off the middle");
  assert.ok(p.x > -385.5, "toward the hoglin (east)");
  assert.ok(p.x + 0.3 <= own.x + 1 + 1e-9 && p.x - 0.3 >= own.x - 1e-9 && p.z + 0.3 <= own.z + 1 + 1e-9 && p.z - 0.3 >= own.z - 1e-9, "the box over the cell");
  // From there to the rim's west edge (-386, the body over the drop once its middle is past -386.3): about 1.0 instead of 0.8.
  assert.ok(p.x - -386.3 >= 0.95, `${(p.x - -386.3).toFixed(2)} of floor to go over (the hoglin east-south-east: 0.18 of the 0.2 along x)`);
  assert.deepEqual(insidePlace(own, { x: -385.5, y: 39, z: -695.5 }), { x: -385.5, z: -695.5 }, "a mob over the middle: the middle");
});

test("13d edgeCell: a body on the shore rim's very edge (12t's drill: its box's side on the floor cell's line), none under the box, the rim's cell beside", () => {
  const feet = { x: -1673.3, y: 33, z: 1092.0 };
  assert.equal(standCell(SHORE as never, feet), null, "none under the box (it hangs over the lava's column)");
  const cell = edgeCell(SHORE as never, feet);
  assert.ok(cell, "a cell beside");
  assert.deepEqual([cell.x, cell.y], [-1673, 33], "the rim's column");
  assert.ok(cell.z === 1091 || cell.z === 1092, `one of its two cells the box was over (both middles 0.94 off): ${cell}`);
  assert.equal(edgeCell(SHORE as never, { x: -1676.5, y: 33, z: 1088.5 }), null, "over the open lava: none");
});

test("13d rimGuardOnlyRead: the rim guard's words of a read only (the shield fight keeps its shield as it was); a fence's clicks, a step, a walk or a step back in: lowered as before", () => {
  const push = "hoglin's blocked blow pushes it over a deadly edge";
  const atHand = "hoglin at hand, its blow's push over a deadly edge";
  // The shore drill's death on 3aa529c, 13.18 s: woken by a far mob's swing, 0.15 s before the hoglin's blow.
  assert.equal(rimGuardOnlyRead(`${push}: no fence (no 4 blocks beside it stop the push); ${atHand}: no stand within 2 where it is not`), true, "no fence, no stand: read only");
  assert.equal(rimGuardOnlyRead(`${push}: no fence (no 4 blocks beside it stop the push)`), true, "no fence, no step looked for");
  assert.equal(rimGuardOnlyRead(`${push}: no blocks for a fence`), true, "no blocks");
  assert.equal(rimGuardOnlyRead(`${push}: fenced it with 2 cobblestone at (-386, 39, -697), (-387, 39, -696)`), false, "the fence's clicks");
  assert.equal(rimGuardOnlyRead(`${push}: no block of the fence went in; (-386, 39, -697) not placed: no face`), false, "clicks tried");
  assert.equal(rimGuardOnlyRead(`${push}: no fence (no 4 blocks beside it stop the push); ${atHand}: stepped to (-1672, 33, 1091), where it is not, the shield up`), false, "10z's step");
  assert.equal(rimGuardOnlyRead(`${push}: no fence (no 4 blocks beside it stop the push); ${atHand}: walked to (-1670, 33, 1091), where it is not`), false, "10z's walk");
  assert.equal(rimGuardOnlyRead(`${push}: no fence (no 4 blocks beside it stop the push); ${atHand}: the step to (-1672, 33, 1091) did not get there`), false, "a step tried");
  assert.equal(rimGuardOnlyRead(`${push}: no fence (no 4 blocks beside it stop the push); ${atHand}: no stand within 2 where it is not; back into (-1673, 33, 1091), its side toward the hoglin, from 0.45 off (0.05 now), the shield toward it`), false, "13d's step back in");
  assert.equal(rimGuardOnlyRead("back into (-1673, 33, 1092), its side toward the hoglin, from 0.2 off (0.01 now), the shield toward it"), false, "the step back in from the floor's edge");
  assert.equal(rimGuardOnlyRead("something else"), false, "words not known: lowered as before");
});

test("13d inHoglinReach (the review): vanilla's attack box, 1.83 a side; at z11r-s2's rim a blocked blow's 0.8 west takes the bot out of a hoglin's reach", () => {
  assert.ok(Math.abs(HOGLIN_REACH - 1.826) < 0.01, `${HOGLIN_REACH}`);
  // The hoglin struck from 2.1 to 2.4 (rimBack's swings): 1.6 east and 1.2 south of the bot, say, within the box on both.
  const hoglin = { x: -384.0, y: 39, z: -694.3 };
  assert.equal(inHoglinReach(hoglin, { x: -385.5, y: 39, z: -695.5 }), true, "at the cell's middle: in its reach");
  assert.equal(inHoglinReach(hoglin, { x: -386.3, y: 39, z: -695.5 }), false, "pushed 0.8 west to the rim's edge: out of it (2.3 on x)");
  assert.equal(inHoglinReach(hoglin, { x: -385.5, y: 35, z: -695.5 }), false, "four below: out of it");
});
