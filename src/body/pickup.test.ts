// Where the game picks a drop up (6c, blocks.ts inPickupReach): the player's box grown by 1 sideways and
// 0.5 up and down meets the item's, with a margin.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inPickupReach } from "./blocks";

test("inPickupReach: a drop in a hole at head height in the wall in front is taken from in front of it; one two cells off or two up is not", () => {
  const feet = { x: 1.5, y: 64, z: 0.5 };
  // In the cell beside the head, lying on the block under it (y 65): 1 off.
  assert.ok(inPickupReach(feet, { x: 2.5, y: 65, z: 0.5 }));
  // At the far side of that cell: 1.38 off, within 1.4.
  assert.ok(inPickupReach(feet, { x: 2.88, y: 65, z: 0.5 }));
  assert.ok(!inPickupReach(feet, { x: 3.5, y: 65, z: 0.5 }), "two cells off");
  assert.ok(!inPickupReach(feet, { x: 1.5, y: 66.5, z: 0.5 }), "over the head by 2.5");
  assert.ok(inPickupReach(feet, { x: 1.5, y: 63.5, z: 0.5 }), "in the hole under the feet");
  assert.ok(!inPickupReach(feet, { x: 2.88, y: 65, z: 0.5 }, 1.3), "a tighter margin for a walk's plan");
});
