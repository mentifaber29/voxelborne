// Round 19b (docs/phases/19b.md), the owner's word on z19c-s3 (2026-12-03): when mining, no dig of the block under the bot that
// leads to a fall, into water too; and no cave out of full gear. floorDig.ts floorFallRefused (water no longer breaks the fall,
// floorDigKnobs.water) and dropWay (the drop as a walk's way, judged by bareCave.ts's cave rule in blocks.ts digOne,
// floorDigKnobs.cave), on z19c-s3's own place (the fixture 19b-z19c-s3-cave, the coal ore under the feet put back).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { caveCellTest, caveOnWay, inCaveAt } from "./bareCave";
import { dropWay, floorDigKnobs, floorDigRefusal, floorFallRefused, underFeet, type FloorRead } from "./floorDig";
import { FLOOR_COAL, STAND, atTheStand } from "./testing/coal19b";
import { siteLookup } from "./testing/siteFixture";

const site = siteLookup(atTheStand());
const read: FloorRead = (p) => {
  const b = site(new Vec3(p.x, p.y, p.z));
  return b ? { name: b.name, full: b.boundingBox === "block" } : null;
};
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => site(new Vec3(x, y, z));

test("floorFallRefused (19b): water no longer breaks a fall of 4 or more (the knob off: 13j's line); ground, lava, the void as 13j", () => {
  const water = floorDigKnobs.water;
  try {
    floorDigKnobs.water = true;
    assert.equal(floorFallRefused({ only: true, into: "water", fall: 3 }), false, "a drop of 3 into water: no fall");
    assert.equal(floorFallRefused({ only: true, into: "water", fall: 4 }), true);
    assert.equal(floorFallRefused({ only: true, into: "water", fall: 13 }), true, "z19c-s3's");
    assert.equal(floorFallRefused({ only: true, into: "ground", fall: 3 }), false);
    assert.equal(floorFallRefused({ only: true, into: "ground", fall: 4 }), true);
    assert.equal(floorFallRefused({ only: true, into: "lava", fall: 1 }), true);
    assert.equal(floorFallRefused({ only: true, into: "void", fall: 80 }), true);
    assert.equal(floorFallRefused({ only: true, into: "unloaded", fall: 5 }), true);
    floorDigKnobs.water = false;
    assert.equal(floorFallRefused({ only: true, into: "water", fall: 13 }), false, "13j: water broke the fall");
    assert.equal(floorFallRefused({ only: true, into: "ground", fall: 4 }), true);
  } finally {
    floorDigKnobs.water = water;
  }
});

test("floorDigRefusal (19b) on z19c-s3's place: the coal ore under the feet, the open cave's roof, 12 of air and the waterfall's water under it", () => {
  assert.equal(read(FLOOR_COAL)?.name, "coal_ore");
  assert.deepEqual(underFeet(STAND, FLOOR_COAL, read, -64), { only: true, into: "water", fall: 13 });
  const water = floorDigKnobs.water;
  try {
    floorDigKnobs.water = false;
    assert.equal(floorDigRefusal(STAND, FLOOR_COAL, "coal_ore", read, -64), null, "the line: dug, the fall of 15.9 into the cave");
    floorDigKnobs.water = true;
    assert.equal(
      floorDigRefusal(STAND, FLOOR_COAL, "coal_ore", read, -64),
      "coal_ore at (-8595, 50, -19204) holds the bot up, with 12 blocks of air under it and water at their bottom: a fall of 13: not dug from on top of it"
    );
    // From beside it (the bot on the stone south of it, its box over that block alone) it is no floor of the bot's.
    assert.equal(floorDigRefusal({ x: -8594.5, y: 51, z: -19202.5 }, FLOOR_COAL, "coal_ore", read, -64), null);
  } finally {
    floorDigKnobs.water = water;
  }
});

test("dropWay (19b): the cells the feet drop through, the dug cell first, to where they rest (on the ground's top, afloat at the water's)", () => {
  assert.deepEqual(dropWay({ x: 0, y: 10, z: 0 }, { only: true, into: "ground", fall: 1 }), [{ x: 0.5, y: 10, z: 0.5 }]);
  assert.deepEqual(dropWay({ x: 0, y: 10, z: 0 }, { only: true, into: "ground", fall: 3 }).map((c) => c.y), [10, 9, 8]);
  const way = dropWay(FLOOR_COAL, { only: true, into: "water", fall: 13 });
  assert.equal(way.length, 13);
  assert.deepEqual(way[0], { x: -8594.5, y: 50, z: -19203.5 });
  assert.equal(way[12].y, 38, "the last air cell over the water at y 37");
});

test("the cave rule on the drop (19b): z19c-s3's drop goes into the open cave at the first cell under the ore; the bot on its roof is in none", () => {
  const isCave = caveCellTest(lookup);
  assert.equal(inCaveAt(isCave, lookup, STAND.x, STAND.y, STAND.z), false, "the bot's pocket over the roof: no cave");
  const u = underFeet(STAND, FLOOR_COAL, read, -64);
  assert.ok(u);
  assert.deepEqual(caveOnWay(dropWay(FLOOR_COAL, u), false, "success", isCave), { at: { x: -8595, y: 49, z: -19204 }, ends: false });
});

test("the cave rule on a short drop (19b): a floor one block thick over an open cave 2 high, a drop of 3 the fall rule lets pass, goes into the cave", () => {
  // Stone x -6..6, y 0..12, z -6..6 (above y 56: the column rule wants a roof of 3); the cave x -4..4, y 4..5, z -4..4; the
  // bot's pocket (0, 7..8, 0) on the floor (0, 6, 0).
  const Y = 100;
  const cell = (x: number, y: number, z: number): { name: string; boundingBox: string } => {
    const inBox = Math.abs(x) <= 6 && Math.abs(z) <= 6 && y >= Y && y <= Y + 12;
    const cave = Math.abs(x) <= 4 && Math.abs(z) <= 4 && (y === Y + 4 || y === Y + 5);
    const pocket = x === 0 && z === 0 && (y === Y + 7 || y === Y + 8);
    return inBox && !cave && !pocket ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" };
  };
  const shortRead: FloorRead = (p) => {
    const b = cell(p.x, p.y, p.z);
    return { name: b.name, full: b.boundingBox === "block" };
  };
  const bot = { x: 0.5, y: Y + 7, z: 0.5 };
  const floor = { x: 0, y: Y + 6, z: 0 };
  const u = underFeet(bot, floor, shortRead, -64);
  assert.deepEqual(u, { only: true, into: "ground", fall: 3 });
  assert.equal(floorDigRefusal(bot, floor, "stone", shortRead, -64), null, "a drop of 3 onto ground: no fall that hurts");
  const isCave = caveCellTest(cell);
  assert.equal(inCaveAt(isCave, cell, bot.x, bot.y, bot.z), false);
  assert.deepEqual(caveOnWay(dropWay(floor, u!), false, "success", isCave), { at: { x: 0, y: Y + 5, z: 0 }, ends: false });
});
