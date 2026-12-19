// Round 10m4 (docs/phases/10m4.md; the owner's answer 190 of 2026-12-05, 8v2's point 3): the walls with a zombie in a wall cell. 8n's
// first round at it is the owner's two hits with the block; a mob that strikes at hand still in the cell after it gets the next
// rounds with the sword (walls.ts clearWithWeapon), then the block. Off by default after the measure (the record's 4.5).
import assert from "node:assert/strict";
import { test } from "node:test";
import { clearWithWeapon, wallStrikerKnobs } from "./walls";

test("10m4 clearWithWeapon: the first round with the block; a striker still in the cell after it, the sword; a shooter, no weapon or the knob off: the block", () => {
  const was = wallStrikerKnobs.sword;
  try {
    wallStrikerKnobs.sword = true;
    assert.equal(clearWithWeapon({ round: 1, striker: true, weapon: true }), false);
    assert.equal(clearWithWeapon({ round: 2, striker: true, weapon: true }), true);
    assert.equal(clearWithWeapon({ round: 5, striker: true, weapon: true }), true);
    // A skeleton in the cell (it shoots, a step back is all it needs): the block's hits as 8n's.
    assert.equal(clearWithWeapon({ round: 2, striker: false, weapon: true }), false);
    assert.equal(clearWithWeapon({ round: 2, striker: true, weapon: false }), false);
    wallStrikerKnobs.sword = false;
    assert.equal(clearWithWeapon({ round: 2, striker: true, weapon: true }), false);
  } finally {
    wallStrikerKnobs.sword = was;
  }
});

test("10m4 wallStrikerKnobs.sword: off by default (measured no faster; WALLS10M4_STRIKER=on: the sword's rounds)", () => {
  if (process.env.WALLS10M4_STRIKER === undefined) assert.equal(wallStrikerKnobs.sword, false);
});
