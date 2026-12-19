// Round 22e11 (docs/phases/22e11.md; streamWalls.ts): the walls' start in a cave's flowing water. On z19c-s3's recorded cave (the
// fixture 19c-z19c-s3-cave, read without a server) the stream's last cell (-8591, 31, -19200), running water of level 7 by the
// cave's east wall, pushes south-east; the east wall holds x, so the south side's feet cell is the one placed first.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { CellInfo, Lookup } from "./lavaFlow";
import { DOWNSTREAM_SHARE, STREAM_ACROSS, atDownstreamEdge, downstreamSide, isDownstreamCell, sideName, streamPushAt, streamWallsKnobs } from "./streamWalls";
import { readSite, siteLookup } from "./testing/siteFixture";

const cave = siteLookup(readSite("19c-z19c-s3-cave")) as unknown as Lookup;
const caveSolid = (x: number, y: number, z: number): boolean => cave(new Vec3(x, y, z))?.boundingBox === "block";

/** A small world: `cells` by "x,y,z" (water with its level), stone under y 0 and at the given walls, air else. */
function world(cells: Record<string, CellInfo>, walls: string[] = []): { lookup: Lookup; solid: (x: number, y: number, z: number) => boolean } {
  const stone: CellInfo = { name: "stone", boundingBox: "block" };
  const air: CellInfo = { name: "air", boundingBox: "empty" };
  const lookup: Lookup = (p) => {
    const key = `${p.x},${p.y},${p.z}`;
    if (cells[key]) return cells[key];
    if (p.y < 0 || walls.includes(key)) return stone;
    return air;
  };
  return { lookup, solid: (x, y, z) => lookup(new Vec3(x, y, z))?.boundingBox === "block" };
}
const water = (level: number): CellInfo => ({ name: "water", boundingBox: "empty", getProperties: () => ({ level }) });

test("22e11 streamPushAt: the cave's stream pushes south-east across; the dry cell south of it and the knob off read none", () => {
  // C9's break-off began here (22e10's drill, skD rep 2): in the water cell, by the east wall.
  const push = streamPushAt(cave, new Vec3(-8590.3, 31, -19199.9), true);
  assert.ok(push);
  assert.ok(push.x > DOWNSTREAM_SHARE && push.z > DOWNSTREAM_SHARE, `south-east: ${JSON.stringify(push)}`);
  assert.ok(Math.hypot(push.x, push.z) >= STREAM_ACROSS);
  // The group's dry start, a cell south (its box out of the water cell): no push.
  assert.equal(streamPushAt(cave, new Vec3(-8590.3, 31, -19198.5), true), null);
  // R3's and A2's places, dry.
  assert.equal(streamPushAt(cave, new Vec3(-8591.5, 31, -19197.5), true), null);
  assert.equal(streamPushAt(cave, new Vec3(-8589.4, 31, -19195.3), true), null);
  // The line.
  assert.equal(streamPushAt(cave, new Vec3(-8590.3, 31, -19199.9), false), null);
  assert.equal(typeof streamWallsKnobs.on, "boolean");
});

test("22e11 downstreamSide: in the cave's stream the south side (the east is rock); a side shut by a full block is not taken", () => {
  const push = streamPushAt(cave, new Vec3(-8590.3, 31, -19199.9), true)!;
  assert.deepEqual(downstreamSide(push, new Vec3(-8590.3, 31, -19199.9), caveSolid), [0, 1]);
  assert.equal(sideName(0, 1), "south");
  // b14's start: the middle in the dry cell south (-8591, 31, -19199), the box 0.1 in the water cell: its east beside the dry cell
  // is air, but the rock beside the water row holds the box; the south (a skeleton's cell there) is the way it goes.
  assert.deepEqual(downstreamSide(push, new Vec3(-8590.3, 31, -19198.8), caveSolid), [0, 1]);
  // Upstream in the stream (x -8593, the water spreading east and south): the east side first there, open water.
  const up = streamPushAt(cave, new Vec3(-8592.5, 31, -19200.5), true)!;
  assert.deepEqual(downstreamSide(up, new Vec3(-8592.5, 31, -19200.5), caveSolid), [1, 0]);
  // Both downstream sides shut: none.
  const { solid } = world({}, ["1,0,0", "0,0,1"]);
  assert.equal(downstreamSide({ x: 0.71, z: 0.71 }, new Vec3(0.5, 0, 0.5), solid), null);
  // A head-high block shuts the way too.
  const head = world({}, ["1,1,0"]);
  assert.deepEqual(downstreamSide({ x: 0.71, z: 0.71 }, new Vec3(0.5, 0, 0.5), head.solid), [0, 1]);
  // The larger share first; a share under DOWNSTREAM_SHARE is no side; westward and northward.
  assert.deepEqual(downstreamSide({ x: -0.45, z: 0.89 }, new Vec3(0.5, 0, 0.5), world({}).solid), [0, 1]);
  assert.deepEqual(downstreamSide({ x: -0.95, z: 0.2 }, new Vec3(0.5, 0, 0.5), world({}).solid), [-1, 0]);
  assert.deepEqual(downstreamSide({ x: 0.2, z: -0.95 }, new Vec3(0.5, 0, 0.5), world({}).solid), [0, -1]);
});

test("22e11 atDownstreamEdge: a body near or over the cell's downstream edge is carried on first; at the middle or upstream not", () => {
  const push = streamPushAt(cave, new Vec3(-8590.3, 31, -19199.9), true)!;
  // The cell (-8591, 31, -19200), its middle z -19199.5: upstream of it and at it, no.
  assert.equal(atDownstreamEdge(push, new Vec3(-8590.3, 31, -19199.9), caveSolid), false);
  assert.equal(atDownstreamEdge(push, new Vec3(-8590.3, 31, -19199.5), caveSolid), false);
  // 0.1 past it (the box's edge 0.1 from the cell's), at the edge (B14's onset, -19199.3), over it (the review's rep 4, -19199.1).
  assert.equal(atDownstreamEdge(push, new Vec3(-8590.3, 31, -19199.4), caveSolid), true);
  assert.equal(atDownstreamEdge(push, new Vec3(-8590.3, 31, -19199.3), caveSolid), true);
  assert.equal(atDownstreamEdge(push, new Vec3(-8590.3, 31, -19199.1), caveSolid), true);
  // C9's onset in the stream's cell north of it (-19200.4, 0.1 past its middle): carried into the last cell first.
  assert.equal(atDownstreamEdge(push, new Vec3(-8590.4, 31, -19200.4), caveSolid), true);
  // Its x 0.2 east of the middle against the east wall is no edge: the rock holds it, in either row its box covers.
  assert.equal(atDownstreamEdge({ x: 1, z: 0 }, new Vec3(-8590.3, 31, -19199.9), caveSolid), false);
  assert.equal(atDownstreamEdge({ x: 1, z: 0 }, new Vec3(-8590.3, 31, -19198.8), caveSolid), false);
});

test("22e11 streamPushAt: still water, falling water and water over no floor read none; a run on a floor pushes along it", () => {
  // A run east on a stone floor: level 1 to 3.
  const run = world({ "0,0,0": water(1), "1,0,0": water(2), "2,0,0": water(3) });
  const push = streamPushAt(run.lookup, new Vec3(1.5, 0, 0.5), true);
  assert.ok(push && push.x > 0.9, JSON.stringify(push));
  // Still: sources all round.
  const still: Record<string, CellInfo> = {};
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) still[`${x},0,${z}`] = water(0);
  assert.equal(streamPushAt(world(still).lookup, new Vec3(0.5, 0, 0.5), true), null);
  // The same run with no floor under it (swum): none.
  const deep = world({ "0,5,0": water(1), "1,5,0": water(2), "2,5,0": water(3) });
  assert.equal(streamPushAt(deep.lookup, new Vec3(1.5, 5, 0.5), true), null);
  // Out of water.
  assert.equal(streamPushAt(world({}).lookup, new Vec3(0.5, 0, 0.5), true), null);
});

test("22e11 isDownstreamCell: the downstream side's base and feet cells only, no head cell, no other side, none without a side", () => {
  const feet = { x: -8591, y: 31, z: -19200 };
  // The cave's stream: the south side's feet cell and a base under it.
  assert.equal(isDownstreamCell(feet, [0, 1], { x: -8591, y: 31, z: -19199 }), true);
  assert.equal(isDownstreamCell(feet, [0, 1], { x: -8591, y: 30, z: -19199 }), true);
  // Its head cell waits for a shot as ever; so do the other sides' cells.
  assert.equal(isDownstreamCell(feet, [0, 1], { x: -8591, y: 32, z: -19199 }), false);
  assert.equal(isDownstreamCell(feet, [0, 1], { x: -8592, y: 31, z: -19200 }), false);
  assert.equal(isDownstreamCell(feet, [0, 1], { x: -8591, y: 31, z: -19201 }), false);
  // No downstream side (dry ground, the knob off, both shut): none.
  assert.equal(isDownstreamCell(feet, null, { x: -8591, y: 31, z: -19199 }), false);
});
