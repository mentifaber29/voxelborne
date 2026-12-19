// Round 18a (docs/phases/18a.md), the owner's word on 17k: a strider in a lava bridge's way is struck away, the way not given up
// (lavaBridge.ts bridgeBlockKnobs.strike, strikeOffLine). Which box in the bridge's cell is struck: a strider with nothing riding it;
// any other is waited out as 17k does (a zombified piglin struck angers its kin).
import assert from "node:assert/strict";
import { test } from "node:test";
import { BRIDGE_BLOCKED_WAIT_MS, BRIDGE_STRIKE_AGAIN_MS, blockerInCell, bridgeBlockKnobs, strikeOffLine } from "./lavaBridge";

const CELL = { x: -2088, y: 33, z: 149 };

test("18a: a strider in the bridge's cell is struck off the line", () => {
  // z17a-s1's: on the lava under the sixth block at (-2088, 33, 149), its box up into the cell.
  const strider = { id: 1, name: "strider", position: { x: -2087.5, y: 31.5, z: 149.5 }, width: 0.9, height: 1.7, passengers: [] };
  const blocker = blockerInCell([strider], CELL);
  assert.equal(blocker?.id, 1);
  assert.equal(strikeOffLine(blocker!), true);
  // mineflayer's entity before any passenger word: no list at all.
  assert.equal(strikeOffLine({ name: "strider" }), true);
});

test("18a: a strider with a rider on it is not struck (the rider is in the way of the blow), nor any other mob", () => {
  assert.equal(strikeOffLine({ name: "strider", passengers: [{ name: "zombified_piglin" }] }), false);
  assert.equal(strikeOffLine({ name: "strider", passengers: [{ name: "strider" }] }), false);
  for (const name of ["zombified_piglin", "piglin", "magma_cube", "hoglin", "player", "oak_boat", "ghast", undefined]) assert.equal(strikeOffLine({ name }), false, String(name));
});

test("18a: the knob on; a blow again after a sword's swing, within 17k's ten seconds for the block", () => {
  assert.equal(bridgeBlockKnobs.strike, true);
  assert.equal(bridgeBlockKnobs.retry, true);
  // Past a hurt mob's half second of no blows (10 ticks), a sword's full charge (0.625 s).
  assert.ok(BRIDGE_STRIKE_AGAIN_MS >= 625 && BRIDGE_STRIKE_AGAIN_MS < 1000);
  assert.equal(BRIDGE_BLOCKED_WAIT_MS, 10000);
});
