// Round 11p (docs/phases/11p.md): the fence at a rim against a hoglin's blocked blows (rimFence.ts): carried blocks at the
// feet's level in the cells beside the bot's on the push's side, the fewest that make the push clear by fightEdge.ts's
// reading (a diagonal closed by blocks on both its sides toward the bot), on built places and on z11a-s7's own rim (the
// fixture 11p-z11a-rim).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { blowCarriesOver } from "./fightEdge";
import { FENCE_KINDS, FENCE_MAX, STEP_IN, fenceFrom, fencePlan, fencedLookup, standCell, standCells } from "./rimFence";
import { readSite, siteLookup } from "./testing/siteFixture";

type Info = { name: string; boundingBox: string };
const AIR: Info = { name: "air", boundingBox: "empty" };
const STONE: Info = { name: "stone", boundingBox: "block" };
const LAVA: Info = { name: "lava", boundingBox: "empty" };
const rim = siteLookup(readSite("11p-z11a-rim"));
const cells = (plan: ReturnType<typeof fencePlan>): string[] => (plan && "cells" in plan ? plan.cells.map((c) => `${c.x},${c.y},${c.z}`) : []);

/**
 * A built place: a floor of stone at y 63 (feet 64) where `floor(x, z)`, at y 62 (feet 63, a step down) where `low(x, z)`,
 * stone at the feet's level where `wall(x, z)`; open down to lava at 40 elsewhere.
 */
function built(floor: (x: number, z: number) => boolean, extra: { low?: (x: number, z: number) => boolean; wall?: (x: number, z: number) => boolean } = {}): (p: Vec3) => Info | null {
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (y <= 40) return LAVA;
    if (y === 64 && extra.wall?.(x, z)) return STONE;
    if (y === 63 && floor(x, z)) return STONE;
    if (y === 62 && (floor(x, z) || extra.low?.(x, z))) return STONE;
    return AIR;
  };
}

test("11p: the fence kinds are the hoglin's (its blocked blow pushes 0.6 to 2.2), a few blocks at most", () => {
  assert.deepEqual([...FENCE_KINDS].sort(), ["hoglin", "zoglin"]);
  assert.equal(FENCE_KINDS.has("zombie"), false);
  assert.equal(FENCE_MAX, 4);
});

test("11p: fencedLookup: the planned cells hold, a diagonal is closed by blocks on both its sides at the bot's level only", () => {
  const field = built(() => true);
  const own = new Vec3(5, 64, 5);
  const lookup = fencedLookup(field, own, [new Vec3(5, 64, 4)]);
  assert.equal(lookup(new Vec3(5, 64, 4))?.boundingBox, "block");
  // Only one side of the diagonal (4, 64, 4) holds: open.
  assert.equal(lookup(new Vec3(4, 64, 4))?.boundingBox, "empty");
  const both = fencedLookup(field, own, [new Vec3(5, 64, 4), new Vec3(4, 64, 5)]);
  assert.equal(both(new Vec3(4.3, 64.2, 4.7))?.boundingBox, "block");
  // Not at another level, nor the other diagonals.
  assert.equal(both(new Vec3(4, 65, 4))?.boundingBox, "empty");
  assert.equal(both(new Vec3(6, 64, 4))?.boundingBox, "empty");
  // A wall of the world counts as one side.
  const walled = built(() => true, { wall: (x, z) => x === 4 && z === 5 });
  assert.equal(fencedLookup(walled, own, [new Vec3(5, 64, 4)])(new Vec3(4, 64, 4))?.boundingBox, "block");
});

test("11p: one cell in from a rim, a hoglin's blocked blow over it: one block in the cell between; none needed away from the rim", () => {
  // The floor x 0..9, z 0..9; the bot in (5, 64, 1), the rim north of z 0; the hoglin south of it.
  const field = built((x, z) => x >= 0 && x <= 9 && z >= 0 && z <= 9);
  const own = new Vec3(5, 64, 1);
  const hoglin = { x: 5.5, y: 64, z: 3.3, name: "hoglin", width: 1.4 };
  assert.equal(blowCarriesOver(field, { x: 5.5, y: 64, z: 1.5 }, hoglin, 20, true), true);
  const plan = fencePlan(field, own, 64, [hoglin], 20);
  assert.deepEqual(cells(plan), ["5,64,0"]);
  // With it the push is clear by fightEdge.ts's own reading.
  assert.equal(blowCarriesOver(fencedLookup(field, own, [new Vec3(5, 64, 0)]), { x: 5.5, y: 64, z: 1.5 }, hoglin, 20, true), false);
  // In the middle of the floor: nothing to fence.
  assert.equal(fencePlan(field, new Vec3(5, 64, 5), 64, [{ x: 5.5, y: 64, z: 7.3, name: "hoglin" }], 20), null);
  // The rim behind the hoglin, not the bot: nothing either.
  assert.equal(fencePlan(field, own, 64, [{ x: 5.5, y: 64, z: -0.2, name: "hoglin" }], 20), null);
});

test("11p: a corner, a hoglin from the south-east: one block on the diagonal with a floor; over a drop there, north and west close it", () => {
  // The floor x 0..9, z 0..9, the bot in (1, 64, 1): the diagonal (0, 0) has a floor, its block stops the push's ways.
  const field = built((x, z) => x >= 0 && x <= 9 && z >= 0 && z <= 9);
  const own = new Vec3(1, 64, 1);
  const hoglin = { x: 3.0, y: 64, z: 3.0, name: "hoglin", width: 1.4 };
  assert.deepEqual(cells(fencePlan(field, own, 64, [hoglin], 20)), ["0,64,0"]);
  // The diagonal open down to the lava (z11a-s7's corner): no face of it to click from the bot's cell; the blocks north and
  // west close it.
  const corner = built((x, z) => x >= 0 && x <= 9 && z >= 0 && z <= 9 && !(x === 0 && z === 0));
  assert.deepEqual(cells(fencePlan(corner, own, 64, [hoglin], 20)).sort(), ["0,64,1", "1,64,0"]);
});

test("11p: over a step down on the push's side: a block under the cell first, then the fence on it", () => {
  // The bot's floor at y 63 (x 0..9, z 2..9); z 1 a step down (floor 62); north of it the drop.
  const field = built((x, z) => x >= 0 && x <= 9 && z >= 2 && z <= 9, { low: (x, z) => x >= 0 && x <= 9 && z === 1 });
  const own = new Vec3(5, 64, 2);
  const hoglin = { x: 5.5, y: 64, z: 4.6, name: "hoglin", width: 1.4 };
  const plan = fencePlan(field, own, 64, [hoglin], 20);
  assert.deepEqual(cells(plan), ["5,63,1", "5,64,1"]);
});

test("11p: a cell over the drop takes a block only against one beside it, put in before it; none at the rim's own edge", () => {
  // The floor round the bot's cell (5, 64, 5) but north of it (5, 4) open down to the lava: the fence there goes against a
  // block in the cell beside it that has a floor, which goes in first.
  const field = built((x, z) => x >= 0 && x <= 9 && z >= 0 && z <= 9 && !(x === 5 && z === 4));
  const own = new Vec3(5, 64, 5);
  const hoglin = { x: 5.5, y: 64, z: 7.5, name: "hoglin", width: 1.4 };
  // Straight along the way the floor beyond (5, 3) holds: the open cell itself is the drop (pushCarriesOver at 1.0).
  const plan = fencePlan(field, own, 64, [hoglin], 20);
  const got = cells(plan);
  assert.equal(got.length, 2, JSON.stringify(plan));
  assert.equal(got[1], "5,64,4");
  assert.ok(["4,64,4", "6,64,4"].includes(got[0]), got[0]);
  // The bot at the rim's own edge (its cell's north side open, nothing beside the cells there to click): no fence.
  const strip = built((x, z) => x >= 0 && x <= 9 && z >= 5 && z <= 9);
  const edge = fencePlan(strip, new Vec3(5, 64, 5), 64, [{ x: 5.5, y: 64, z: 7.3, name: "hoglin" }], 20);
  assert.ok(edge && "why" in edge, JSON.stringify(edge));
});

test("11p: no block into a cell a mob stands in, nor into lava", () => {
  const field = built((x, z) => x >= 0 && x <= 9 && z >= 0 && z <= 9);
  const own = new Vec3(5, 64, 1);
  // A second hoglin in the cell the fence would take (its feet in (5, 0)): no block there, and no other cell stops the push.
  const plan = fencePlan(field, own, 64, [{ x: 5.5, y: 64, z: 3.3, name: "hoglin", width: 1.4 }, { x: 5.5, y: 64, z: 0.4, name: "hoglin", width: 1.4 }], 20);
  assert.ok(!cells(plan).includes("5,64,0"), JSON.stringify(plan));
  const lava = (p: Vec3): Info | null => (Math.floor(p.y) === 64 && Math.floor(p.x) === 5 && Math.floor(p.z) === 0 ? LAVA : field(p));
  const inLava = fencePlan(lava, own, 64, [{ x: 5.5, y: 64, z: 3.3, name: "hoglin", width: 1.4 }], 20);
  assert.ok(!cells(inLava).includes("5,64,0"), JSON.stringify(inLava));
});

test("11p: standCell: the cell under the feet, else the one under the box on a block's edge; none in the air", () => {
  const field = built((x, z) => x === 5 && z === 5);
  assert.deepEqual(standCell(field, { x: 5.5, y: 64, z: 5.5 }), new Vec3(5, 64, 5));
  // The feet over the open cell west, the box still on (5, 5)'s edge.
  assert.deepEqual(standCell(field, { x: 4.8, y: 64, z: 5.5 }), new Vec3(5, 64, 5));
  assert.equal(standCell(field, { x: 3.5, y: 64, z: 5.5 }), null);
});

test("11p: z11a-s7's rim: where defend began and in the corner the blows pushed the bot into, the fence; none at the rim's edge", () => {
  const hoglinAt = { x: 2070.7, y: 99, z: 96.7, name: "hoglin", width: 1.4 };
  // Where defend began (2069.7, 98, 94.4): north of it a step down to the cell at the rim; the fence west and north (a block
  // under the north one first: the step down).
  const start = standCell(rim, { x: 2069.7, y: 98, z: 94.4 });
  assert.deepEqual(start, new Vec3(2069, 98, 94));
  assert.deepEqual(cells(fencePlan(rim, start as Vec3, 98, [hoglinAt], 20, { x: 2069.7, y: 98, z: 94.4 })).sort(), ["2068,98,94", "2069,97,93", "2069,98,93"]);
  // After its first blocked blow (down the step to (2069.7, 97, 93.5)): north and west, the north-west diagonal closed by them.
  const corner = standCell(rim, { x: 2069.7, y: 97, z: 93.5 }) as Vec3;
  assert.deepEqual(corner, new Vec3(2069, 97, 93));
  const after1 = { x: 2070.2, y: 98, z: 95.5, name: "hoglin", width: 1.4 };
  assert.equal(blowCarriesOver(rim, { x: 2069.5, y: 97, z: 93.5 }, after1, 20, true), true);
  assert.deepEqual(cells(fencePlan(rim, corner, 97, [after1], 20)).sort(), ["2068,97,93", "2069,97,92"]);
  // The run's own corner after the second blow, the bot at the cell's north edge (2069.1, 97, 92.0): its cell the rim's own,
  // nothing beside it to click: no fence (the fence comes after the first blow, one cell in).
  const edge = standCell(rim, { x: 2069.1, y: 97, z: 92.0 }) as Vec3;
  const late = fencePlan(rim, edge, 97, [{ x: 2070.0, y: 97, z: 94.3, name: "hoglin", width: 1.4 }], 20, { x: 2069.1, y: 97, z: 92.0 });
  assert.ok(late && "why" in late, JSON.stringify(late));
  // On the plateau's middle (2071.5, 98, 98.5) nothing to fence.
  assert.equal(fencePlan(rim, new Vec3(2071, 98, 98), 98, [{ x: 2073, y: 98, z: 99.5, name: "hoglin" }], 20), null);
});

test("11p: fenceFrom: a body straddling the rim's own cell and the one inside it fences from the inner one (the drill's defend after a long blocked push)", () => {
  // The fix's defend 1 in ab4's third run: the first blocked blow carried the bot 1.7 down the step to (2069.06, 97, 92.74),
  // its feet over the rim's own cell (2069, 92), its box still on (2069, 93) and (2068, 93): from the rim's cell no fence, from
  // the inner one north and west.
  const feet = { x: 2069.06, y: 97, z: 92.74 };
  const hoglin = { x: 2069.8, y: 98, z: 95.0, name: "hoglin", width: 1.4 };
  assert.deepEqual(standCells(rim, feet), [new Vec3(2069, 97, 92), new Vec3(2069, 97, 93), new Vec3(2068, 97, 93)]);
  const rimCell = fencePlan(rim, new Vec3(2069, 97, 92), 97, [hoglin], 20, feet);
  assert.ok(rimCell && "why" in rimCell, JSON.stringify(rimCell));
  const from = fenceFrom(rim, feet, [hoglin], 20);
  assert.deepEqual(from?.own, new Vec3(2069, 97, 93));
  assert.deepEqual(cells(from?.plan ?? null).sort(), ["2068,97,93", "2069,97,92"]);
  // In the plateau's middle nothing; at the rim's edge with nothing to click, the nearest one's why.
  assert.equal(fenceFrom(rim, { x: 2071.5, y: 98, z: 98.5 }, [{ x: 2073, y: 98, z: 99.5, name: "hoglin" }], 20), null);
  const edge = fenceFrom(rim, { x: 2069.5, y: 97, z: 92.35 }, [{ x: 2070.0, y: 97, z: 94.3, name: "hoglin", width: 1.4 }], 20);
  assert.ok(edge && "why" in edge.plan, JSON.stringify(edge));
});

test("11p: fenceFrom: a body pushed whole into the rim's own cell steps back into the one inside for the fence (ab5's defend, a blocked push of 1.8)", () => {
  // The fix's defend 1 and 2 in ab5's third run: the first blocked blow carried the bot 1.8 down the step to (2069.4, 97,
  // 92.64), its box whole in the rim's own cell (2069, 92): no fence from there, none within 2 clear of the push.
  const feet = { x: 2069.4, y: 97, z: 92.64 };
  const hoglin = { x: 2069.9, y: 98, z: 94.8, name: "hoglin", width: 1.4 };
  assert.deepEqual(standCells(rim, feet), [new Vec3(2069, 97, 92)]);
  const from = fenceFrom(rim, feet, [hoglin], 20);
  assert.deepEqual(from?.own, new Vec3(2069, 97, 93));
  assert.ok(Math.hypot(2069.5 - feet.x, 93.5 - feet.z) <= STEP_IN);
  assert.deepEqual(cells(from?.plan ?? null).sort(), ["2068,97,93", "2069,97,92"]);
  // Not into a cell the hoglin stands in.
  const inIt = fenceFrom(rim, feet, [{ x: 2069.5, y: 97, z: 93.6, name: "hoglin", width: 1.4 }], 20);
  assert.ok(!inIt || !inIt.own.equals(new Vec3(2069, 97, 93)), JSON.stringify(inIt));
});
