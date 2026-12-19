// Round 10z2 (docs/phases/10z2.md): 10z's step out of a blow's push round a corner at the pace (fightEdge.ts stepVia,
// viaCleared, pushViaKnobs), on z10q-s8's own ledge (the fixture 10z-z10q-ledge, the portal's blocks as air) and on built places.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { pushClearStand, pushViaKnobs, stepVia, viaCleared } from "./fightEdge";
import { readSite, siteLookup } from "./testing/siteFixture";

type Info = { name: string; boundingBox: string };
const AIR: Info = { name: "air", boundingBox: "empty" };
const STONE: Info = { name: "stone", boundingBox: "block" };
const ledge = siteLookup(readSite("10z-z10q-ledge"));
/** z10q's ledge with the portal's blocks as air (the drill's). */
const site = (p: Vec3): Info | null => {
  const b = ledge(p);
  return b && b.name === "nether_portal" ? AIR : b;
};

test("10z2: on z10q's ledge 10z's stand north of the step is reached through the step's cell, not past the frame side's corner", () => {
  const out = { x: 1173.6, y: 66, z: 368.6 };
  const frame = { x: 1173.4, y: 66, z: 369.4 };
  const step = { x: 1172.5, y: 67, z: 368.5 };
  const stand = pushClearStand(site, out, [frame, step], 20);
  assert.deepEqual(stand, new Vec3(1172, 67, 367));
  // The straight way passes the frame's obsidian side (1173, 67, 367): through the step (1172, 67, 368), which has room.
  assert.equal(site(new Vec3(1173, 67, 367))?.name, "obsidian");
  assert.deepEqual(stepVia(site, out, stand as Vec3), new Vec3(1172, 67, 368));
  // The line's step stuck at x 1172.72 and 1172.73 (the body 0.02 into the side's column): not clear; at 1172.65 clear.
  const from = new Vec3(1173, 66, 368);
  const via = new Vec3(1172, 67, 368);
  assert.equal(viaCleared({ x: 1172.72, y: 67, z: 368.3 }, from, via), false);
  assert.equal(viaCleared({ x: 1172.73, y: 67, z: 368.3 }, from, via), false);
  assert.equal(viaCleared({ x: 1172.65, y: 67, z: 368.3 }, from, via), true);
  assert.equal(viaCleared({ x: 1172.3, y: 67, z: 368.3 }, from, via), true);
  // The knob off: the line (straight at the stand).
  assert.equal(stepVia(site, out, stand as Vec3, false), null);
  assert.equal(pushViaKnobs.corner, true, "on by default");
});

/** A built place: a floor of stone at y 63 (feet 64) everywhere; `blocks` the stone above it. */
function built(blocks: (x: number, y: number, z: number) => boolean): (p: Vec3) => Info | null {
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (y === 63 || blocks(x, y, z)) return STONE;
    return AIR;
  };
}

test("10z2: a via only where one side of the diagonal is closed and the other has room", () => {
  const feet = { x: 5.5, y: 64, z: 5.5 };
  const ne = new Vec3(6, 64, 4);
  // Both sides open: straight, as the line.
  assert.equal(stepVia(built(() => false), feet, ne), null);
  // The north side (5, 64, 4) closed at the feet: through the east side (6, 64, 5).
  assert.deepEqual(stepVia(built((x, y, z) => x === 5 && y === 64 && z === 4), feet, ne), new Vec3(6, 64, 5));
  // Closed at the head only (a block at 65): a body passes it no more.
  assert.deepEqual(stepVia(built((x, y, z) => x === 5 && y === 65 && z === 4), feet, ne), new Vec3(6, 64, 5));
  // The east side closed: through the north side.
  assert.deepEqual(stepVia(built((x, y, z) => x === 6 && y === 64 && z === 5), feet, ne), new Vec3(5, 64, 4));
  // Both closed (19d9's corner of two): none.
  assert.equal(stepVia(built((x, y, z) => y === 64 && ((x === 5 && z === 4) || (x === 6 && z === 5))), feet, ne), null);
  // The open side with no floor (a hole down): none, the line's straight step.
  const holed = (p: Vec3): Info | null => (Math.floor(p.x) === 6 && Math.floor(p.z) === 5 && Math.floor(p.y) <= 63 ? AIR : built((x, y, z) => x === 5 && y === 64 && z === 4)(p));
  assert.equal(stepVia(holed, feet, ne), null);
  // Not a diagonal neighbour: none (a straight neighbour, a stand two off).
  assert.equal(stepVia(built((x, y, z) => x === 5 && y === 64 && z === 4), feet, new Vec3(5, 64, 4)), null);
  assert.equal(stepVia(built((x, y, z) => x === 5 && y === 64 && z === 4), feet, new Vec3(7, 64, 3)), null);
});

test("10z2: a stand one up or one down: the corner read at the higher of the two levels", () => {
  const feet = { x: 5.5, y: 64, z: 5.5 };
  // One up onto (6, 65, 4) (a block under it at 64): the north side (5, 65, 4) closed, the east (6, 65, 5) on a block at 64.
  const up = built((x, y, z) => (y === 64 && ((x === 6 && z === 4) || (x === 6 && z === 5))) || (x === 5 && z === 4 && y <= 66));
  assert.deepEqual(stepVia(up, feet, new Vec3(6, 65, 4)), new Vec3(6, 65, 5));
  // One down to (6, 63, 4) (its floor at 62): read at the feet's level 64, where the north side (5, 64, 4) is closed.
  const downStand = (p: Vec3): Info | null => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x === 6 && z === 4) return y <= 62 ? STONE : AIR;
    return built((bx, by, bz) => bx === 5 && bz === 4 && by === 64)(p);
  };
  assert.deepEqual(stepVia(downStand, feet, new Vec3(6, 63, 4)), new Vec3(6, 64, 5));
  // viaCleared along z: a via north or south of the feet's cell.
  assert.equal(viaCleared({ x: 5.4, y: 64, z: 4.6 }, new Vec3(5, 64, 5), new Vec3(5, 64, 4)), true);
  assert.equal(viaCleared({ x: 5.4, y: 64, z: 4.75 }, new Vec3(5, 64, 5), new Vec3(5, 64, 4)), false);
});
