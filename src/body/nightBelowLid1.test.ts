// Round lid1 (docs/phases/lid1.md): the roof of go_below's shaft over the head's cell, not over the floored feet's second
// cell. tobyclara1 run 12 stood on mud at the shaft's bottom (feet 68.875): the floored feet were the mud's cell, the roof
// went to the head's cell 70 and was refused; the shaft stayed open.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { sealCells, sealFeet } from "./nightBelow";

/** A shaft one wide at x 0, z 0: solid all round, open over `floorY`, `floor` the block at floorY. */
function shaft(floorY: number, floor: string): (x: number, y: number, z: number) => { name: string; boundingBox: string } {
  return (x, y, z) => {
    if (x === 0 && z === 0 && y > floorY) return { name: "air", boundingBox: "empty" };
    if (x === 0 && z === 0 && y === floorY) return { name: floor, boundingBox: "block" };
    return { name: "stone", boundingBox: "block" };
  };
}

const roof = (cells: Vec3Like[] | null): number | null => {
  const over = (cells ?? []).filter((c) => c.x === 0 && c.z === 0);
  return over.length === 1 ? over[0].y : null;
};

test("lid1: on a full block the cell is the floored feet's, as before the round", () => {
  assert.deepEqual(sealFeet({ x: 0.5, y: 69, z: 0.5 }, true), { x: 0, y: 69, z: 0 });
  assert.deepEqual(sealFeet({ x: 0.5, y: 69, z: 0.5 }, false), { x: 0, y: 69, z: 0 });
  // A little over the block (a step's settling): the head is still in the second cell.
  assert.deepEqual(sealFeet({ x: 0.5, y: 69.15, z: 0.5 }, true), { x: 0, y: 69, z: 0 });
});

test("lid1: on mud or soul sand (14/16), a path (15/16) and a slab (8/16) the cell over the short block, the line's the block's own", () => {
  for (const top of [0.875, 0.9375, 0.5]) {
    const p = { x: 0.5, y: 68 + top, z: 0.5 };
    assert.deepEqual(sealFeet(p, true), { x: 0, y: 69, z: 0 }, `top ${top}`);
    assert.deepEqual(sealFeet(p, false), { x: 0, y: 68, z: 0 }, `top ${top}: the line`);
  }
});

test("lid1: run 12's shaft, mud at 68: the roof at 71 over the head (68.875 to 70.675), the line's at 70 in the head", () => {
  const lookup = shaft(68, "mud");
  const feet = { x: 0.5, y: 68.875, z: 0.5 };
  assert.equal(roof(sealCells(lookup, sealFeet(feet, true))), 71);
  assert.equal(roof(sealCells(lookup, sealFeet(feet, false))), 70);
  // The head's top cell is 70: the fix's roof is the first cell over the body.
  assert.equal(Math.floor(feet.y + 1.8 - 1e-4), 70);
});

test("lid1: a shaft on stone: the roof at 71 in both (feet 69.0)", () => {
  const lookup = shaft(68, "stone");
  const feet = { x: 0.5, y: 69, z: 0.5 };
  assert.equal(roof(sealCells(lookup, sealFeet(feet, true))), 71);
  assert.equal(roof(sealCells(lookup, sealFeet(feet, false))), 71);
});
