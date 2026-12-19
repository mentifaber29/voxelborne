// 23b2 (docs/phases/23b2.md; 23b's open point 5, taken with its recommendation by the owner's standing word): at z23d's start
// (snap-bb0c2db4, 407.56 min; fixtures/sites/23b-z23d-start) the bot was in the stronghold already by the owner's test, a step
// of the spiral beside the feet, yet explore's first climb chose the ceiling over the head with the sea floor's gravel on it.
// The pure decision (strongholdSearch.ts inAlready, strongholdLoopKnobs.insideFirst): that climb is held back while insideNear
// finds a cell in it at the feet or beside them; under the stronghold's floor (23b's side shaft, 14x's arrival) none is found
// and the climb is chosen as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { inAlready, inAlreadyLine, strongholdLoopKnobs } from "./strongholdSearch";
import { standKind, type InsideCell } from "./strongholdInside";
import { readSite, siteLookup } from "./testing/siteFixture";

const site = siteLookup(readSite("23b-z23d-start"));
const cell: InsideCell = (x, y, z) => {
  const b = site(new Vec3(x, y, z));
  return b ? { name: b.name, open: b.boundingBox === "empty" } : null;
};
/** The feet's cell where the call began (the bot's own cobblestone under it), and the block over the head (gravel on it). */
const FEET = { x: -524, y: 47, z: -1563 };
const CAP = { x: -524, y: 49, z: -1563 };

test("23b2: at z23d's start the first climb is held back: a step of the spiral beside the feet is in the stronghold", () => {
  assert.equal(strongholdLoopKnobs.insideFirst, true, "on by default");
  assert.equal(site(new Vec3(CAP.x, CAP.y, CAP.z))?.name, "stone_bricks", "the climb's block over the head");
  assert.equal(site(new Vec3(CAP.x, CAP.y + 1, CAP.z))?.name, "gravel");
  assert.equal(standKind(cell, FEET.x, FEET.y, FEET.z), "off", "its own cobblestone under the feet");
  assert.deepEqual(inAlready(cell, FEET, true), { x: -525, y: 47, z: -1564 });
  assert.equal(inAlready(cell, FEET, false), null, "the line: the climb chosen as 23b had it");
  assert.equal(
    inAlreadyLine("stone_bricks", CAP, { x: -525, y: 47, z: -1564 }, FEET),
    "stone_bricks over the head at (-524, 49, -1563): in the stronghold already ((-525, 47, -1564) beside the feet: its floor under, its ceiling over): no climb through it, the walk in it first"
  );
});

test("23b2: the same from where 23b's drill's reps began after a join again, a little off the start", () => {
  // 23b's series 3: (-523.5, -1563.1), (-522.7, -1561.7), (-523.1, -1562.1); each chose a ceiling block with gravel on it.
  for (const [x, z] of [[-524, -1564], [-523, -1562], [-524, -1563], [-523, -1563]]) {
    assert.notEqual(inAlready(cell, { x, y: 47, z }, true), null, `${x}, ${z}`);
  }
  // On a step of the spiral itself, its own cell.
  assert.deepEqual(inAlready(cell, { x: -523, y: 47, z: -1562 }, true), { x: -523, y: 47, z: -1562 });
  assert.match(inAlreadyLine("stone_bricks", { x: -523, y: 49, z: -1562 }, { x: -523, y: 47, z: -1562 }, { x: -523, y: 47, z: -1562 }), /in the stronghold already \(the feet's cell: its floor under, its ceiling over\)/);
});

/** 23b's side shaft: one wide, 2 deep under a stronghold's floor (stone_bricks at y 2, its corridor's air over it), the feet at (0, 0, 0). */
const shaft: InsideCell = (x, y, z) => {
  if (x === 0 && z === 0 && (y === 0 || y === 1)) return { name: "air", open: true };
  if (y < 2) return { name: y < -3 ? "barrier" : "stone", open: false };
  if (y === 2 || y === 6) return { name: "stone_bricks", open: false };
  return x === 0 && z === 0 && y === 3 ? { name: "gravel", open: false } : { name: "air", open: true };
};

test("23b2: under the stronghold's floor (23b's side shaft) none is in it: the first climb as before, and the side climb after it", () => {
  assert.equal(inAlready(shaft, { x: 0, y: 0, z: 0 }, true), null);
  // On its floor's level after the climb, in it.
  assert.deepEqual(inAlready(shaft, { x: 1, y: 3, z: 0 }, true), { x: 1, y: 3, z: 0 });
});

test("23b2: in a cave under the start (14x's arrival: its floor over the head, the cave's rock beside) none is in it", () => {
  const cave: InsideCell = (x, y, z) => {
    if (y === 2) return { name: "stone_bricks", open: false };
    if (y > 2) return { name: "air", open: true };
    if (y >= 0 && Math.abs(x) <= 1 && Math.abs(z) <= 1) return { name: "cave_air", open: true };
    return { name: "stone", open: false };
  };
  assert.equal(inAlready(cave, { x: 0, y: 0, z: 0 }, true), null, "the cave's stone under the feet and beside: off");
});
