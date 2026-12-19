// Round 18n (docs/phases/18n.md): arrows count for the End's kit only with a bow (or a crossbow) to shoot them. z19a-s1 (e8efd24d)
// went into the End at 335.4 min with 18 arrows and no bow; the kit took it for a bot with arrows and wanted no blocks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { END_BLOCKS_NO_ARROWS, arrowsThatShoot, endGateKnobs, endKitNeeds } from "./endKit";

/** z19a-s1's kit at the end portal (335.4 min): 18 arrows, no bow, 128 cobblestone, 9 moss, 2 stone bricks, one stone pickaxe. */
const Z19A_IN = { arrow: 18, cobblestone: 128, moss_block: 9, stone_bricks: 2, stone_sword: 1, shield: 1, water_bucket: 1, iron_door: 24 };

test("18n z19a-s1: 18 arrows with no bow count as none, so the 3 stacks of blocks are wanted", () => {
  const need = endKitNeeds({ pickaxes: [{ name: "stone_pickaxe", left: 1, uses: 131 }], carried: Z19A_IN, arrows: 18, food: 20 });
  assert.equal(need.blocksWanted, END_BLOCKS_NO_ARROWS, "no bow: the towers' blocks wanted");
  assert.equal(arrowsThatShoot(18, Z19A_IN), 0);
});

test("18n arrows with a bow or a crossbow still count (no blocks wanted, 14d's rule; 19k2: 32 of them, the gate's)", () => {
  assert.equal(endKitNeeds({ pickaxes: [], carried: { ...Z19A_IN, bow: 1, arrow: 32 }, arrows: 32, food: 20 }).blocksWanted, 0);
  assert.equal(endKitNeeds({ pickaxes: [], carried: { ...Z19A_IN, crossbow: 1, arrow: 32 }, arrows: 32, food: 20 }).blocksWanted, 0);
  assert.equal(arrowsThatShoot(18, { bow: 1 }), 18);
  // 19k2 (20g): 18 with a bow are short of the gate's 32: the blocks wanted; END_KIT_ARROWS=off, 14d's any arrow.
  assert.equal(endKitNeeds({ pickaxes: [], carried: { ...Z19A_IN, bow: 1 }, arrows: 18, food: 20 }).blocksWanted, END_BLOCKS_NO_ARROWS);
  endGateKnobs.kitArrows = false;
  try {
    assert.equal(endKitNeeds({ pickaxes: [], carried: { ...Z19A_IN, bow: 1 }, arrows: 18, food: 20 }).blocksWanted, 0);
    assert.equal(endKitNeeds({ pickaxes: [], carried: { ...Z19A_IN, crossbow: 1 }, arrows: 18, food: 20 }).blocksWanted, 0);
  } finally {
    endGateKnobs.kitArrows = true;
  }
});

test("18n the knob off: any arrow counts (the line before 18n)", () => {
  assert.equal(arrowsThatShoot(18, Z19A_IN, false), 18);
});
