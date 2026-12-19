// w17: a settlement's buildings are closed boxes (keepClear.ts guardedAt) and no walk breaks glass (walkOn.ts).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { buildingsGuarded, guardedAt, holdWalksOffBuildings, keepClear, keptClearAt } from "./keepClear";
import { isGlass } from "./walkOn";

afterEach(() => keepClear("plan_t", []));

const hall = [
  // The site with its seam, for the leaving chest; and the building's own box, floor to roof.
  { name: "town-hall", min: { x: 148, z: 71 }, max: { x: 167, z: 88 } },
  { name: "town-hall", min: { x: 150, z: 73 }, max: { x: 165, z: 86 }, guard: { minY: 64, maxY: 75 } }
];

test("a building's own box is closed, floor to roof; its seam is only kept clear of chests", () => {
  assert.equal(buildingsGuarded(), false);
  assert.equal(guardedAt({ x: 155, y: 66, z: 80 }), null, "no settlement: nothing is closed");
  keepClear("plan_t", hall);
  assert.equal(buildingsGuarded(), true);
  assert.equal(guardedAt({ x: 155, y: 66, z: 80 }), "town-hall");
  assert.equal(guardedAt({ x: 150, y: 64, z: 73 }), "town-hall", "its corner, at the floor");
  assert.equal(guardedAt({ x: 165.9, y: 75.9, z: 86.9 }), "town-hall", "its far corner, at the roof");
  assert.equal(guardedAt({ x: 155, y: 76, z: 80 }), null, "over the roof");
  assert.equal(guardedAt({ x: 155, y: 63, z: 80 }), null, "under the floor");
  assert.equal(guardedAt({ x: 149, y: 66, z: 80 }), null, "the seam beside it is open ground");
  assert.equal(keptClearAt(149, 80), "town-hall", "but no leaving chest there");
  assert.equal(keptClearAt(155, 80), "town-hall");
  keepClear("plan_t", hall.filter((s) => s.guard));
  assert.equal(keptClearAt(149, 80), null, "the settlement built: its ground is free again");
  assert.equal(guardedAt({ x: 155, y: 66, z: 80 }), "town-hall", "and its buildings stay closed");
});

test("the walk's plan breaks and sets nothing in a building's box", () => {
  const movements = { exclusionAreasBreak: [] as Array<(b: { position?: { x: number; y: number; z: number } }) => number>, exclusionAreasPlace: [] as Array<(b: { position?: { x: number; y: number; z: number } }) => number> };
  holdWalksOffBuildings(movements);
  const [breaks] = movements.exclusionAreasBreak;
  const [places] = movements.exclusionAreasPlace;
  assert.equal(breaks({ position: { x: 155, y: 66, z: 80 } }), 0, "no building named: the rule costs nothing");
  keepClear("plan_t", hall);
  assert.ok(breaks({ position: { x: 155, y: 66, z: 80 } }) >= 100, "a wall of the town hall is not dug");
  assert.ok(places({ position: { x: 155, y: 66, z: 80 } }) >= 100, "and no tower is set in it");
  assert.equal(breaks({ position: { x: 149, y: 66, z: 80 } }), 0);
  assert.equal(breaks({}), 0);
});

test("glass is glass in all its kinds", () => {
  for (const name of ["glass", "glass_pane", "tinted_glass", "white_stained_glass", "light_blue_stained_glass_pane"]) assert.equal(isGlass(name), true, name);
  for (const name of ["birch_planks", "glass_bottle", "sea_lantern", "ice", "glowstone"]) assert.equal(isGlass(name), false, name);
});
