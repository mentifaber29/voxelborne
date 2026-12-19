// The bucket-cast portal's place (5m): a straight edge of 4 still lava with a shore and room above;
// one of 3 with a block where the fourth goes; none without a shore or under a roof.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { castPathRules, cellOf, fillLosesBucket, findFrames, frameFits, schemeOf } from "./castPortal";

type Cell = { name: string; boundingBox: string; getProperties?: () => Record<string, unknown> };
/** Ground (stone) up to y 1 everywhere; lava at y 1 where `lava` says; `extra` on top. */
function world(lava: (x: number, z: number) => boolean, extra: Record<string, string> = {}) {
  return (p: Vec3): Cell | null => {
    const k = `${p.x},${p.y},${p.z}`;
    if (extra[k]) return { name: extra[k], boundingBox: extra[k] === "air" || extra[k] === "lava" ? "empty" : "block" };
    if (p.y === 1 && lava(p.x, p.z)) return { name: "lava", boundingBox: "empty", getProperties: () => ({ level: 0 }) };
    if (p.y <= 1) return { name: "stone", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
}

test("a lake with a straight edge of 4 and a shore: found, 4-long first; 3 long: found as a 3; a roof over the edge or no shore: none", () => {
  // A lake x 1..6, z 0..5: its west edge at x 1 is straight and 6 long.
  const lake = world((x, z) => x >= 1 && x <= 6 && z >= 0 && z <= 5);
  const sources = [new Vec3(1, 1, 1)];
  const found = findFrames(lake as never, sources, new Vec3(-3, 2, 1));
  assert.ok(found.length > 0 && !found[0].three, "an edge of 4");
  const f = found[0].frame;
  assert.equal(lake(cellOf(f, 1, 0, 1))?.name, "lava");
  assert.equal(lake(cellOf(f, 0, 0, 1))?.name, "stone", "(0,0,1) the shore block");
  // A lake 3 wide: only edges of 3, found as such (the fourth cell a block).
  const narrow = world((x, z) => x >= 1 && x <= 3 && z >= 0 && z <= 2);
  const three = findFrames(narrow as never, [new Vec3(1, 1, 0)], new Vec3(-3, 2, 1));
  assert.ok(three.length > 0 && three[0].three, "an edge of 3");
  // A roof 3 over the lake (y 4): no room for the frame.
  const roofed: Record<string, string> = {};
  for (let x = -2; x <= 7; x++) for (let z = -2; z <= 7; z++) roofed[`${x},4,${z}`] = "stone";
  const under = world((x, z) => x >= 1 && x <= 6 && z >= 0 && z <= 5, roofed);
  assert.equal(findFrames(under as never, sources, new Vec3(-3, 2, 1)).length, 0, "under a roof");
  assert.match(frameFits(under as never, f), /over the edge is stone, not open/);
});

test("while the frame is cast the pathfinder digs nothing of the construct and walks not through the frame", () => {
  // The edge-of-3 test's frame: the lake to +x, the edge along -z.
  const f = { origin: new Vec3(9600, 149, 9402), lake: new Vec3(1, 0, 0), along: new Vec3(0, 0, -1) };
  for (const c of [[0, 2, 2], [-1, 0, 1], [1, 3, 3], [2, 4, 5]] as Array<[number, number, number]>) assert.deepEqual(schemeOf(f, cellOf(f, ...c)), c);
  const rules = castPathRules(f);
  const at = (x: number, z: number, y: number) => ({ position: cellOf(f, x, z, y) });
  // 5m: the helper at (0,2,2), dug to climb out of the frame's opening; the ground behind the shore.
  assert.ok(rules.dig(at(0, 2, 2)) >= 100 && rules.dig(at(-1, 0, 1)) >= 100 && rules.dig(at(0, 0, 3)) >= 100, "the helper, the shore's ground, the tower");
  assert.equal(rules.dig(at(-2, 1, 1)), 0, "behind the box");
  assert.equal(rules.dig(at(3, 1, 1)), 0, "the lake beyond it");
  assert.ok(rules.step(at(1, 2, 1)) >= 100 && rules.step(at(1, 1, 2)) >= 100 && rules.step(at(2, 1, 2)) >= 100, "the opening, the cells behind it");
  for (const c of [[0, 2, 3], [0, 4, 2], [-1, 2, 2], [0, -1, 2], [0, 0, 5]] as Array<[number, number, number]>) assert.equal(rules.step(at(...c)), 0, `the stand cell (${c.join(",")})`);
  assert.equal(rules.step({}), 0);
});

test("a bucket filled from a stack with no free slot would drop (5m3, the coordinator's r1): room is made first; one alone turns in its slot", () => {
  const items = (...xs: Array<[string, number]>) => xs.map(([name, count]) => ({ name, count }));
  // r1 at step 9: the empty buckets 2 in one stack and 1 alone, no free slot.
  assert.equal(fillLosesBucket(items(["bucket", 2], ["bucket", 1], ["cobblestone", 64]), 0), true);
  assert.equal(fillLosesBucket(items(["bucket", 2]), 1), false, "a free slot takes the filled one");
  assert.equal(fillLosesBucket(items(["bucket", 1], ["bucket", 1], ["lava_bucket", 1]), 0), false, "each alone: filled in place");
  assert.equal(fillLosesBucket(items(["water_bucket", 1], ["lava_bucket", 2]), 0), false, "no empty bucket at all");
});
