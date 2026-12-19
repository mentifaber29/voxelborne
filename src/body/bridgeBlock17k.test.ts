// Round 17k (docs/phases/17k.md): what keeps a bridge's block out of its cell (lavaBridge.ts boxInCell, blockerInCell), on
// z17a-s1's numbers: the bridge's sixth block at (-2088, 33, 149), a strider on the lava under it (the lava's top as a mob
// stands on it at 31.5, a strider's box 0.9 wide and 1.7 high), the bot on the fifth block at its edge.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BRIDGE_BLOCKED_WAIT_MS, BRIDGE_PLACE_TRIES, blockerInCell, boxInCell, bridgeBlockKnobs } from "./lavaBridge";

const CELL = { x: -2088, y: 33, z: 149 };
const STRIDER = { width: 0.9, height: 1.7 };

test("17k: a strider on the lava under the cell keeps the block out (its box 31.5 to 33.2 reaches into 33)", () => {
  assert.equal(boxInCell({ x: -2087.5, y: 31.5, z: 149.5 }, STRIDER.width, STRIDER.height, CELL), true);
  // Half out of the column still in it (the run's strider 1.3 s after: (-2086.3, 31.5, 149.3), its box from -2086.75: out).
  assert.equal(boxInCell({ x: -2086.6, y: 31.5, z: 149.5 }, STRIDER.width, STRIDER.height, CELL), true);
  assert.equal(boxInCell({ x: -2086.3, y: 31.5, z: 149.3 }, STRIDER.width, STRIDER.height, CELL), false);
});

test("17k: a box touching the cell at a face only is no overlap", () => {
  // A strider standing on a block's top at 31 (its box to 32.7): under the cell, not in it.
  assert.equal(boxInCell({ x: -2087.5, y: 31, z: 149.5 }, STRIDER.width, STRIDER.height, { x: -2088, y: 33, z: 149 }), false);
  // A player's box whose feet stand on the cell's top (y 34): touching, not in.
  assert.equal(boxInCell({ x: -2087.5, y: 34, z: 149.5 }, 0.6, 1.8, CELL), false);
  // The box's side flush with the cell's east face.
  assert.equal(boxInCell({ x: -2086.55, y: 33, z: 149.5 }, 0.9, 1.7, CELL), false);
});

test("17k: the bot at the fifth block's edge is not in the sixth's cell; on a soul sand shore it is", () => {
  // On netherrack at y 33 (feet 34), its middle 0.75 past the fifth cell's middle (z 149.25): its box over the column, above the cell.
  assert.equal(boxInCell({ x: -2087.5, y: 34, z: 149.25 }, 0.6, 1.8, CELL), false);
  // z16c-s3 (151.1 min): feet at 32.875 on soul sand by a bridge's first block at y 32, the middle 0.75 west of the shore's middle (the bridge along -x).
  assert.equal(boxInCell({ x: -52.25, y: 32.875, z: -143.5 }, 0.6, 1.8, { x: -53, y: 32, z: -144 }), true);
});

test("17k: blockerInCell counts mobs, players and boats, not items, orbs or projectiles", () => {
  const at = { x: -2087.5, y: 32.6, z: 149.5 };
  assert.equal(blockerInCell([{ id: 1, name: "item", position: at, width: 0.25, height: 0.25 }], CELL), null);
  assert.equal(blockerInCell([{ id: 2, name: "experience_orb", position: at, width: 0.5, height: 0.5 }], CELL), null);
  assert.equal(blockerInCell([{ id: 3, name: "arrow", position: at, width: 0.5, height: 0.5 }], CELL), null);
  assert.equal(blockerInCell([{ id: 4, name: "magma_cube", position: { x: -2087.5, y: 32.2, z: 149.5 }, width: 1.04, height: 1.04 }], CELL)?.id, 4);
  assert.equal(blockerInCell([{ id: 5, name: "oak_boat", position: at, width: 1.375, height: 0.5625 }], CELL)?.id, 5);
  assert.equal(blockerInCell([{ id: 6, name: "strider", position: { x: -2087.5, y: 31.5, z: 149.5 }, ...STRIDER }], CELL)?.name, "strider");
  // No box known: not counted.
  assert.equal(blockerInCell([{ id: 7, name: "strider", position: { x: -2087.5, y: 31.5, z: 149.5 } }], CELL), null);
});

test("17k: the knob on, three clicks a block and ten seconds of waiting at most", () => {
  assert.equal(bridgeBlockKnobs.retry, true);
  assert.equal(BRIDGE_PLACE_TRIES, 3);
  assert.equal(BRIDGE_BLOCKED_WAIT_MS, 10000);
});
