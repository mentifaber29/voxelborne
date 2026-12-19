// Round 14j (docs/phases/14j.md), the flight from wither skeletons on two open fortresses without a server: z13v-s6's crossing,
// where the flight's first pick lay in a dead-end arm while the bridge south led on (deadEnd.ts deadEndAhead,
// deadEndAheadReader; reflexes.ts pickRefuge's `deadEnd`), and z13n-s6's bridge, where 13u's read found the bot between them
// and called it a dead end (deadEnd.ts mouthsOf), on the fixtures 14j-z13v-s6-arms and 14j-z13n-s6-fortress (server 6's worlds
// at the deaths, read offline).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { REPLACEABLE } from "./blocks";
import { DEAD_END_AHEAD_READS, deadEndAhead, deadEndAheadKnobs, deadEndAheadReader, deadEndBehind, mouthsOf } from "./deadEnd";
import { pickRefuge, reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import { WALL_PLANTS, planWalls, type CellLookup } from "./walls";

function lookupOf(name: string): CellLookup {
  const site = siteLookup(readSite(name));
  return (x, y, z) => {
    const b = site(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
}
const z13v = lookupOf("14j-z13v-s6-arms");
const z13n = lookupOf("14j-z13n-s6-fortress");
const feetOf = (p: { x: number; y: number; z: number }) => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
const at = (x: number, z: number) => ({ position: { x, z }, x, y: 64, z });

test("14j: the switches on by default", () => {
  assert.equal(deadEndAheadKnobs.refuge, true);
  assert.equal(deadEndAheadKnobs.mouths, true);
  assert.equal(DEAD_END_AHEAD_READS, 6);
});

test("z13v-s6's crossing: the first pick in the east arm, a dead end; the north arm one too; the bridge south leads on", () => {
  // The flight's start (-23.6 s): the bot at (343.6, 64, -231.7) after the defend, the three west of it.
  const here = { x: 343.6, y: 64, z: -231.7 };
  const group = [at(340.1, -231.4), at(334.5, -232.3), at(334.5, -226.5)];
  const cells = reachableCells(z13v, feetOf(here));
  assert.equal(cells.enclosed, false, "an open fortress");
  assert.equal(deadEndBehind(z13v, here, feetOf(here), group, reachableCells, () => true), null, "13u's read: the bot's side not closed");
  const line = pickRefuge(cells, here, group)!;
  assert.deepEqual({ x: line.x, y: line.y, z: line.z }, { x: 356, y: 64, z: -232 }, "the line: east along the arm, the run's way");
  assert.equal(deadEndAhead(z13v, line, here, reachableCells)?.length, 160, "the east arm, ending in nether bricks at x 378");
  assert.equal(deadEndAhead(z13v, { x: 345, y: 65, z: -247 }, here, reachableCells)?.length, 230, "the north arm, broken off at z -287");
  const read = deadEndAheadReader(z13v, here, reachableCells);
  const fix = pickRefuge(cells, here, group, new Set(), undefined, undefined, read)!;
  assert.deepEqual({ x: fix.x, y: fix.y, z: fix.z }, { x: 348, y: 64, z: -218 }, "the fix: south down the bridge");
  assert.equal(deadEndAhead(z13v, fix, here, reachableCells), null, "a way on");
  assert.deepEqual(read.passed.dead.map((d) => `${d.x},${d.y},${d.z} ${d.cells}`), ["356,64,-232 160", "345,65,-247 230"]);
  assert.equal(read.passed.reads, 3);
});

test("z13n-s6's bridge: the bot between them is no dead end (two mouths); at the crossing the stub and the corridor are", () => {
  // The flight's start (-22.1 s, the observation): the bot on the east bridge's west rim, #19606 7.3 south-east, #19670 8.5
  // north, #19506 9.9 north-west on the middle bridge.
  const here = { x: 441.2, y: 72, z: -2103.5 };
  const group = [{ x: 445.4, y: 72, z: -2097.5 }, { x: 441.5, y: 72, z: -2112 }, { x: 432.5, y: 72, z: -2108.2 }];
  const wallsClose = (c: { x: number; y: number; z: number }): boolean => planWalls(z13n, c, [], (n) => REPLACEABLE.has(n), (n) => WALL_PLANTS.has(n)).canClose;
  const was = deadEndAheadKnobs.mouths;
  try {
    deadEndAheadKnobs.mouths = false;
    const misread = deadEndBehind(z13n, here, feetOf(here), group, reachableCells, wallsClose);
    assert.match(misread?.why ?? "", /a dead end of 37 cells behind the bot/, "13u's read alone: closed by them on two sides");
    deadEndAheadKnobs.mouths = true;
    assert.equal(deadEndBehind(z13n, here, feetOf(here), group, reachableCells, wallsClose), null);
  } finally {
    deadEndAheadKnobs.mouths = was;
  }
  // The covered corridor south of the crossing: its stair onto the roof, the room east of it, that room's stair up north to the
  // top level and the bridge south from there (13u's 116 cells: its box cut at y 82). From the bridge 9 north of the crossing
  // (the run's -12 s) a way on; from the crossing (-8.6 s) its way up runs back north past the way's middle: a dead end of 97.
  const room = { x: 444, y: 71, z: -2040 };
  assert.equal(deadEndAhead(z13n, room, { x: 441.5, z: -2061 }, reachableCells), null, "from the bridge: on over the roofs");
  assert.equal(deadEndAhead(z13n, room, { x: 446.3, z: -2051.7 }, reachableCells)?.length, 97, "from the crossing");
  // The crossing's east stub (its end open air): a dead end from the bridge too (the way's middle; the bot's spot's split runs
  // on through the crossing).
  assert.ok((deadEndAhead(z13n, { x: 450, y: 71, z: -2053 }, { x: 441.5, z: -2061 }, reachableCells)?.length ?? 999) < 60, "the crossing's east stub");
  // The run's moment at the crossing, two following on the bridge behind: the line into the corridor, the fix west to the
  // middle bridge.
  const at2 = { x: 446.3, y: 71, z: -2051.7 };
  const group2 = [at(443.5, -2056), at(442.5, -2058), at(442.5, -2066)];
  const cells = reachableCells(z13n, feetOf(at2));
  const line = pickRefuge(cells, at2, group2, new Set(), { x: 441.2, z: -2103.5 })!;
  assert.deepEqual({ x: line.x, z: line.z }, { x: 444, z: -2040 });
  const fix = pickRefuge(cells, at2, group2, new Set(), { x: 441.2, z: -2103.5 }, undefined, deadEndAheadReader(z13n, at2, reachableCells))!;
  assert.ok(fix.x >= 428 && fix.x <= 432, `the middle bridge, not ${JSON.stringify(fix)}`);
});

test("10p's gate (witherPair10p.itest.ts): the bot between them on a ledge, the cuts of its 16-cell side in one place: 13u's walls stay", () => {
  // A at hand up the ridge, B below on the slope's east face: the ways out of the small side cut close together, one mouth by
  // mouthsOf. (The arc of the group seen from the bot, 127, would call it two sides; tried and measured worse there: the
  // record's section 5.)
  const gate = lookupOf("10p-z10j-corridor");
  const here = { x: -1031.5, y: 61, z: 2289.5 };
  const group = [{ x: -1032.5, y: 62, z: 2289.5 }, { x: -1028.5, y: 58, z: 2293.5 }];
  assert.match(deadEndBehind(gate, here, feetOf(here), group, reachableCells, () => true)?.why ?? "", /a dead end of 16 cells behind the bot/);
});

test("the dead end ahead: none in open ground, one in a corridor shut at its end; the mouths of a bridge's split", () => {
  const flat: CellLookup = (_x, y) => (y < 64 ? { name: "netherrack", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  assert.equal(deadEndAhead(flat, { x: 0, y: 64, z: -10 }, { x: 0.5, z: 0.5 }, reachableCells), null);
  // A corridor three wide along -z from the bot's spot, walled three high, shut at z -20; open ground to the south of z 2.
  const corridor: CellLookup = (x, y, z) => {
    if (y < 64) return { name: "nether_bricks", boundingBox: "block" };
    if (z > 2) return { name: "air", boundingBox: "empty" };
    return Math.abs(x) <= 1 && z > -20 ? { name: "air", boundingBox: "empty" } : { name: "nether_bricks", boundingBox: "block" };
  };
  assert.ok(deadEndAhead(corridor, { x: 0, y: 64, z: -12 }, { x: 0.5, z: 0.5 }, reachableCells), "the corridor's far part, shut");
  assert.equal(deadEndAhead(corridor, { x: 0, y: 64, z: 12 }, { x: 0.5, z: -5.5 }, reachableCells), null, "out of it, open ground");
  // A bridge three wide over nothing along z: the split's side with one of them north has one mouth, between two of them two.
  const bridge: CellLookup = (x, y) => (Math.abs(x) <= 1 && y === 63 ? { name: "nether_bricks", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  const sideOf = (group: number[]) => (cx: number, cz: number) => group.every((gz) => Math.abs(cz + 0.5 - gz) > Math.abs(cz + 0.5 - 0.5)) || (cx === 0 && cz === 0);
  const cellsOf = (inSide: (x: number, z: number) => boolean) => reachableCells((x, y, z) => (inSide(x, z) ? bridge(x, y, z) : { name: "barrier", boundingBox: "block" }), { x: 0, y: 64, z: 0 });
  const north = sideOf([-5.5]);
  assert.equal(mouthsOf(bridge, cellsOf(north), north), 1);
  const both = sideOf([-5.5, 6.5]);
  assert.equal(mouthsOf(bridge, cellsOf(both), both), 2);
});
