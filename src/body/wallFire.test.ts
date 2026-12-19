// Round 10e: the walls among many blazes not cut by a fire at the feet (wallFire.ts), the pure parts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MANY_BLAZES, fireCellsAt, fireCutsReaction, manyBlazes } from "./wallFire";

const blazes = (n: number): Array<{ name: string }> => Array.from({ length: n }, () => ({ name: "blaze" }));

test("many blazes: more than the owner's about 3 in sight, blazes only (10e)", () => {
  assert.equal(MANY_BLAZES, 4);
  // z9x-s6's two break-offs: 10 and 8 shooters in sight, all blazes.
  assert.equal(manyBlazes(blazes(10)), true);
  assert.equal(manyBlazes(blazes(8)), true);
  assert.equal(manyBlazes(blazes(4)), true);
  // A single blaze, two, three: fought directly (9r), the fire's cut as before.
  assert.equal(manyBlazes(blazes(1)), false);
  assert.equal(manyBlazes(blazes(3)), false);
  // Skeletons set no fire: they do not count (four shooters, three of them blazes).
  assert.equal(manyBlazes([...blazes(3), { name: "skeleton" }]), false);
  assert.equal(manyBlazes([{ name: "skeleton" }, { name: "skeleton" }, { name: "skeleton" }, { name: "skeleton" }, { name: "ghast" }]), false);
  assert.equal(manyBlazes([...blazes(4), { name: "ghast" }]), true);
});

test("the fire's cut: every reaction but the walls through the fire (10e)", () => {
  // The walls among many blazes: not cut.
  assert.equal(fireCutsReaction("break_off", true), false);
  // Any other break-off (two or three blazes, the low-health one, the hold in standing walls): cut, out_of_fire next.
  assert.equal(fireCutsReaction("break_off", false), true);
  // The flag goes with the break-off only (a stale one never spares another reaction).
  for (const name of ["defend", "guard", "flee_group", "flee", "take_cover", "gather", "clean_up", "fight_close"]) assert.equal(fireCutsReaction(name, true), true, name);
  assert.equal(fireCutsReaction(undefined, true), true);
  assert.equal(fireCutsReaction(null, false), true);
});

test("the fire cells a body is in: its feet's and head's, the cells its box overlaps (10e)", () => {
  const fires = new Set(["10,64,10", "11,64,10", "10,65,10"]);
  const isFire = (x: number, y: number, z: number): boolean => fires.has(`${x},${y},${z}`);
  // In the middle of its cell: that cell's feet (the fire at the feet) and head.
  assert.deepEqual(fireCellsAt(isFire, { x: 10.5, y: 64, z: 10.5 }).map(String), ["(10, 64, 10)", "(10, 65, 10)"]);
  // Over the cell's east edge: the next cell's fire too, the feet's level first.
  assert.deepEqual(fireCellsAt(isFire, { x: 10.85, y: 64, z: 10.5 }).map(String), ["(10, 64, 10)", "(11, 64, 10)", "(10, 65, 10)"]);
  // Clear of them: none.
  assert.deepEqual(fireCellsAt(isFire, { x: 12.5, y: 64, z: 10.5 }), []);
  // A fire under a soul sand floor's top (the feet at 63.875): the cell the feet are in.
  assert.deepEqual(fireCellsAt((x, y, z) => x === 3 && y === 63 && z === 3, { x: 3.5, y: 63.875, z: 3.5 }).map(String), ["(3, 63, 3)"]);
});
