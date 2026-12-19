// 16e: the hole the way in from under the stronghold's floor dug onto its inside, climbed up through (strongholdInside.ts
// holeInto; the owner, 2026-12-01: "Yes, through the first hole"; docs/phases/16e.md). On made-up pieces and on z14d-s4's real
// five-way crossing beside its start (the fixture 16e-z14d-s4-crossing, read from the run's world world.z14d-s4-stronghold),
// with the way in's digs as 14x's under drill dug them on the line (15j's way in: 31 of its bricks before a stand in it).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { HOLE_UP, botInside, holeInto, standKind, type InsideCell } from "./strongholdInside";
import { readSite, siteLookup } from "./testing/siteFixture";

type Dug = { x: number; y: number; z: number; name: string };

/** A made-up world: blocks by "x,y,z", air elsewhere within the box, stone outside it, unknown where `unknown` says. */
function world(blocks: Record<string, string>, unknown: (x: number, y: number, z: number) => boolean = () => false): InsideCell {
  return (x, y, z) => {
    if (unknown(x, y, z)) return null;
    const name = blocks[`${x},${y},${z}`] ?? (Math.abs(x) <= 12 && Math.abs(z) <= 12 && y >= -20 && y <= 30 ? "air" : "stone");
    return { name, open: /^(air|cave_air|water|lava|torch|cobweb)$/.test(name) };
  };
}

/** Rock everywhere in a box (x -6..4, y -4..12, z -3..3), then `put` over it. */
function rock(put: Record<string, string>): Record<string, string> {
  const b: Record<string, string> = {};
  for (let x = -6; x <= 4; x++) for (let y = -4; y <= 12; y++) for (let z = -3; z <= 3; z++) b[`${x},${y},${z}`] = "stone";
  return { ...b, ...put };
}

/**
 * A room west of x -1 like the five-way crossing's east side: its east wall at x -1 (y 0..8), its floor at y 0, a 1-high
 * gap at y 1 under a ledge of its bricks at y 2, the room open over the ledge to its ceiling at y 8; rock east of the wall.
 */
function ledgeRoom(): Record<string, string> {
  const b: Record<string, string> = {};
  for (let z = -3; z <= 3; z++) {
    for (let y = 0; y <= 8; y++) b[`-1,${y},${z}`] = "stone_bricks";
    for (let x = -6; x <= -2; x++) {
      b[`${x},0,${z}`] = "mossy_stone_bricks";
      b[`${x},1,${z}`] = "cave_air";
      b[`${x},2,${z}`] = "stone_bricks";
      for (let y = 3; y <= 7; y++) b[`${x},${y},${z}`] = "cave_air";
      b[`${x},8,${z}`] = "stone_bricks";
    }
  }
  return rock(b);
}

/** `blocks` with the dug cells turned to air. */
function dig(blocks: Record<string, string>, dug: readonly Dug[]): Record<string, string> {
  const b = { ...blocks };
  for (const d of dug) b[`${d.x},${d.y},${d.z}`] = "air";
  return b;
}

test("under the ledge: the wall's bricks dug are no hole; its floor's brick dug with its gap and ledge over it is", () => {
  const room = ledgeRoom();
  // The bot at feet -1 east of the wall (x 0), its head beside the wall's bottom brick at (-1, 0, 0).
  const feet = { x: 0, y: -1, z: 0 };
  const wall: Dug[] = [
    { x: -1, y: 0, z: 0, name: "stone_bricks" },
    { x: -1, y: 1, z: 0, name: "stone_bricks" },
    { x: -1, y: 0, z: -1, name: "stone_bricks" }
  ];
  // The wall's bottom brick with its next brick dug over it: the room over it is the way in's own hole, not the stronghold's.
  assert.equal(holeInto(world(dig(room, wall)), wall, feet), null);
  const floor: Dug[] = [...wall, { x: -2, y: 0, z: 0, name: "mossy_stone_bricks" }];
  const got = holeInto(world(dig(room, floor)), floor, feet);
  assert.deepEqual(got, { hole: { x: -2, y: 0, z: 0 }, name: "mossy_stone_bricks", stand: { x: -2, y: -1, z: 0 } });
});

test("its floor straight over the head (a corridor over the bot): the climb from where the feet are", () => {
  const b: Record<string, string> = {};
  for (let x = -3; x <= 3; x++) {
    for (let z = -2; z <= 2; z++) {
      b[`${x},2,${z}`] = "stone_bricks";
      b[`${x},6,${z}`] = "stone_bricks";
    }
    for (let y = 3; y <= 5; y++) {
      b[`${x},${y},-2`] = "stone_bricks";
      b[`${x},${y},2`] = "stone_bricks";
      for (let z = -1; z <= 1; z++) b[`${x},${y},${z}`] = "air";
    }
  }
  const dug: Dug[] = [{ x: 0, y: 2, z: 0, name: "stone_bricks" }];
  const got = holeInto(world(dig(rock(b), dug)), dug, { x: 0, y: 0, z: 0 });
  assert.deepEqual(got, { hole: { x: 0, y: 2, z: 0 }, name: "stone_bricks", stand: { x: 0, y: 0, z: 0 } });
  // HOLE_UP over the feet at most: from 4 under it, no hole (the column's scan and the way in come nearer first).
  assert.equal(holeInto(world(dig(rock(b), dug)), dug, { x: 0, y: 2 - HOLE_UP - 1, z: 0 }), null);
  // Its ceiling unseen yet (the hole seen from below, the corridor's roof not): a hole all the same.
  assert.notEqual(holeInto(world(dig(rock(b), dug), (x, y, z) => x === 0 && z === 0 && y >= 4), dug, { x: 0, y: 0, z: 0 }), null);
  // The room over it unseen: no hole.
  assert.equal(holeInto(world(dig(rock(b), dug), (x, y, z) => x === 0 && z === 0 && y === 3), dug, { x: 0, y: 0, z: 0 }), null);
});

test("no hole: its roof with a cave or the open sky over it, water over it, under the feet, not its block, given up", () => {
  // Its roof brick dug from under it, a cave over it (open 10 up, or the cave's rock over): not into its inside.
  const roof: Dug[] = [{ x: 0, y: 2, z: 0, name: "stone_bricks" }];
  const open = rock({ "0,2,0": "air" });
  for (let y = 3; y <= 12; y++) for (let x = -2; x <= 2; x++) open[`${x},${y},0`] = "air";
  assert.equal(holeInto(world(open), roof, { x: 0, y: 0, z: 0 }), null);
  const caveRock = rock({ "0,2,0": "air", "0,3,0": "air", "0,4,0": "air", "1,3,0": "air" });
  assert.equal(holeInto(world(caveRock), roof, { x: 0, y: 0, z: 0 }), null);
  // Water over the hole (a flooded corridor): no room to climb into.
  const wet = rock({ "0,2,0": "air", "0,3,0": "water", "0,4,0": "water", "0,5,0": "stone_bricks" });
  assert.equal(holeInto(world(wet), roof, { x: 0, y: 0, z: 0 }), null);
  // From over its roof (z15i-s11's way in): the holes it dug are under the feet.
  const under: Dug[] = [{ x: 0, y: -1, z: 0, name: "cracked_stone_bricks" }];
  const below = rock({ "0,-1,0": "air", "0,0,0": "air", "0,1,0": "air", "0,-2,0": "air", "0,-3,0": "air", "0,-4,0": "stone_bricks" });
  assert.equal(holeInto(world(below), under, { x: 0, y: 0, z: 0 }), null);
  // Not one of its floors (an iron door, a frame), or a hole given up.
  const room = ledgeRoom();
  const floor: Dug = { x: -2, y: 0, z: 0, name: "mossy_stone_bricks" };
  assert.equal(holeInto(world(dig(room, [floor])), [{ ...floor, name: "iron_door" }], { x: 0, y: -1, z: 0 }), null);
  assert.equal(holeInto(world(dig(room, [floor])), [floor], { x: 0, y: -1, z: 0 }, (h) => h.x === -2 && h.y === 0 && h.z === 0), null);
  // Filled again (the climb's own block in it): no hole.
  assert.equal(holeInto(world({ ...dig(room, [floor]), "-2,0,0": "cobblestone" }), [floor], { x: 0, y: -1, z: 0 }), null);
});

test("z14d-s4's five-way crossing: the line's first five digs from under it, the fifth the hole; up through it, in it", () => {
  const site = siteLookup(readSite("16e-z14d-s4-crossing"));
  const over = new Map<string, string>();
  const cell: InsideCell = (x, y, z) => {
    const put = over.get(`${x},${y},${z}`);
    if (put) return { name: put, open: put === "air" };
    const b = site(new Vec3(x, y, z));
    return b ? { name: b.name, open: b.boundingBox === "empty" } : null;
  };
  // 14x's under drill: the bot at (-12877.5, 34, -6521.5), the start's 2 by 2 spot (-12878, -6522) of the column's scan,
  // its head beside the crossing's east wall (x -12879); the drill's inRock carves its feet's and head's cells.
  const feet = { x: -12878, y: 34, z: -6522 };
  over.set("-12878,34,-6522", "air");
  over.set("-12878,35,-6522", "air");
  assert.equal(cell(-12880, 36, -6522)?.name, "cave_air", "the gap under the ledge");
  assert.equal(cell(-12880, 37, -6522)?.name, "mossy_stone_bricks", "the ledge's brick over the gap");
  // The line's (15j's) way in, the order its log shows (under-line0.log; 14x's under4.log the same).
  const digs: Dug[] = [
    { x: -12879, y: 35, z: -6522, name: "cracked_stone_bricks" },
    { x: -12879, y: 36, z: -6522, name: "stone_bricks" },
    { x: -12879, y: 35, z: -6523, name: "cracked_stone_bricks" },
    { x: -12879, y: 35, z: -6521, name: "mossy_stone_bricks" },
    { x: -12880, y: 35, z: -6522, name: "mossy_stone_bricks" }
  ];
  const dug: Dug[] = [];
  for (const [i, d] of digs.entries()) {
    assert.equal(cell(d.x, d.y, d.z)?.name, d.name, `dig ${i + 1} is ${d.name}`);
    over.set(`${d.x},${d.y},${d.z}`, "air");
    dug.push(d);
    const got = holeInto(cell, dug, feet);
    if (i < 4) assert.equal(got, null, `no hole after dig ${i + 1}`);
    else assert.deepEqual(got, { hole: { x: -12880, y: 35, z: -6522 }, name: "mossy_stone_bricks", stand: { x: -12880, y: 34, z: -6522 } });
  }
  // Up through it as climbIn climbs: under it (the rock at (-12879, 34) and (-12880, 34) dug), a block under the feet each
  // step, the ledge's brick over the head dug, the feet at 36 on the block in the hole: in it (the gap beside, its floor
  // under and the ledge over: insideNear), its room open over the head.
  over.set("-12879,34,-6522", "air");
  over.set("-12880,34,-6522", "cobblestone");
  over.set("-12880,35,-6522", "cobblestone");
  over.set("-12880,37,-6522", "air");
  assert.equal(standKind(cell, -12880, 36, -6522), "off", "its own block under the feet");
  assert.equal(botInside(cell, { x: -12880, y: 36, z: -6522 }), true);
  assert.equal(cell(-12880, 38, -6522)?.name, "cave_air", "the room over the ledge");
});
