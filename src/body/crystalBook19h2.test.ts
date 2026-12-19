// Round 19h2 (docs/phases/19h2.md), the owner's word (2026-12-04): a death in the End is allowed as the way back only when
// the dragon cannot be beaten: crystals stand and nothing carried clears one (no pickaxe, none to be made; fewer of the
// pillar's blocks than a tower takes; no arrow with a bow or one to be made). Decided in code from the inventory
// (crystalBook.ts endMeansOf); with any one of the means 19h's words hold. z19a-s1 (snap-e8efd24d) had none from 351 min.
import assert from "node:assert/strict";
import { test } from "node:test";
import { END_TOWER_BLOCKS, NO_WAY_BACK_19H, crystalsLineKnobs, crystalsLineText, deathAllowed, endMeansLeft, endMeansOf, endMeansWords, freshPillars, noMeansText, noMeansWhy, noteGone, pillarsOpenIn } from "./crystalBook";

/** z19a-s1's inventory at 424.1 min (the observation before turn 755): no pickaxe, no pillar block, 18 arrows and no bow, 6 string, 34 sticks, no wood, no table. */
const Z19A: Record<string, number> = { stick: 34, iron_door: 24, torch: 23, arrow: 18, gravel: 12, warped_roots: 10, feather: 9, string: 6, warped_nylium: 5, oak_door: 4, jungle_door: 3, leather: 2, nether_brick_fence: 2, ender_eye: 1, flint_and_steel: 1, furnace: 1, golden_helmet: 1, iron_bars: 1, iron_boots: 1, iron_chestplate: 1, iron_helmet: 1, iron_ingot: 1, iron_leggings: 1, jungle_boat: 1, shield: 1, stone_sword: 1, warped_fungus: 1, water_bucket: 1, white_dye: 1 };

const TAIL = "No dragon fight before all 10 are cleared: mc.shoot(id) each crystal seen (a caged one too), a top not seen yet looked at from farther out.";

/** Four cleared, six open, as z19a-s1's End from 345 min. */
function sixOpen() {
  const pillars = freshPillars();
  for (const p of pillars.slice(0, 4)) noteGone(p, "destroyed");
  return pillars;
}

function withDeathKnob<T>(on: boolean, f: () => T): T {
  const before = crystalsLineKnobs.noMeansDeath;
  crystalsLineKnobs.noMeansDeath = on;
  try {
    return f();
  } finally {
    crystalsLineKnobs.noMeansDeath = before;
  }
}

test("19h2: z19a-s1's kit at 424.1 min has none of the means: no pickaxe nor one to make, no pillar block, 18 arrows and no bow", () => {
  const m = endMeansOf(Z19A);
  assert.deepEqual(m, { pickaxe: null, blocks: 0, arrows: 18, bow: null });
  assert.equal(endMeansLeft(m), false);
  assert.equal(deathAllowed(6, m), true);
  assert.equal(deathAllowed(0, m), false, "no pillar open: the dragon fight is open");
  assert.equal(noMeansWhy(m), `no pickaxe and none to be made, 0 of the ${END_TOWER_BLOCKS} blocks a tower takes, 18 arrows and no bow`);
  assert.equal(endMeansWords(m), "");
  assert.equal(noMeansWhy(endMeansOf({})), `no pickaxe and none to be made, 0 of the ${END_TOWER_BLOCKS} blocks a tower takes, no arrows`);
});

test("19h2: each means alone is enough (a pickaxe carried or made, a tower's blocks, arrows with a bow carried or made)", () => {
  const means = (extra: Record<string, number>) => endMeansOf({ ...Z19A, ...extra });
  assert.equal(means({ bow: 1 }).bow, "carried");
  assert.equal(means({ crossbow: 1 }).bow, "carried");
  assert.equal(means({ crafting_table: 1 }).bow, "made", "6 string, 34 sticks and a table carried make a bow");
  assert.equal(means({ oak_planks: 4 }).bow, "made", "a table of 4 planks");
  assert.equal(means({ oak_planks: 3 }).bow, null, "3 planks make no table");
  assert.equal(endMeansOf({ arrow: 5, string: 3, stick: 1, crafting_table: 1 }).bow, null, "1 stick and no planks for 2 more");
  assert.equal(endMeansOf({ arrow: 5, string: 3, stick: 1, crafting_table: 1, birch_planks: 2 }).bow, "made", "2 planks make the sticks");
  assert.equal(means({ stone_pickaxe: 1 }).pickaxe, "carried");
  assert.equal(means({ wooden_pickaxe: 1 }).pickaxe, "carried", "any pickaxe digs end stone");
  assert.equal(means({ cobblestone: 3, crafting_table: 1 }).pickaxe, "made", "3 cobblestone, sticks and a table");
  assert.equal(means({ iron_ingot: 3, crafting_table: 1 }).pickaxe, "made");
  assert.equal(means({ cobblestone: 3 }).pickaxe, null, "no table and no wood for one");
  assert.equal(means({ cobblestone: END_TOWER_BLOCKS }).blocks, END_TOWER_BLOCKS);
  assert.equal(means({ end_stone: 10, stone_bricks: 6 }).blocks, 16);
  for (const extra of [{ bow: 1 }, { crossbow: 1 }, { crafting_table: 1 }, { stone_pickaxe: 1 }, { cobblestone: 3, crafting_table: 1 }, { cobblestone: 16 }, { end_stone: 16 }] as Array<Record<string, number>>) {
    assert.equal(endMeansLeft(means(extra)), true, JSON.stringify(extra));
    assert.equal(deathAllowed(6, means(extra)), false, JSON.stringify(extra));
  }
  for (const extra of [{ cobblestone: 15 }, { end_stone: 15 }, { moss_block: 64 }, { gravel: 64 }, { oak_planks: 3 }] as Array<Record<string, number>>) assert.equal(endMeansLeft(means(extra)), false, JSON.stringify(extra));
  assert.equal(endMeansLeft(endMeansOf({ bow: 1 })), false, "a bow with no arrow");
  assert.equal(endMeansWords(means({ bow: 1 })), "18 arrows and a bow (mc.shoot(id))");
  assert.equal(endMeansWords(means({ stone_pickaxe: 1, cobblestone: 40 })), 'a pickaxe (end stone for the towers: mc.collect("end_stone", n), then mc.smashCrystal(id)); 40 blocks for the towers (mc.smashCrystal(id))');
  assert.equal(endMeansWords(means({ crafting_table: 1 })), "18 arrows and a bow to make of what you carry (3 string and 3 sticks at a crafting table)");
});

test("19h2: the CRYSTALS line follows what is carried: none of the means, a death allowed; any of them, 19h's words", () => {
  assert.equal(crystalsLineKnobs.noMeansDeath, true);
  const none = crystalsLineText(sixOpen(), null, endMeansOf(Z19A));
  assert.ok(none.endsWith(`${TAIL} ${noMeansText(endMeansOf(Z19A))}`), none);
  assert.ok(!none.includes(NO_WAY_BACK_19H));
  assert.equal(
    noMeansText(endMeansOf(Z19A)),
    `Home only through the exit portal the dragon's death lights; no other portal leads back. Nothing you carry clears a crystal (no pickaxe and none to be made, 0 of the ${END_TOWER_BLOCKS} blocks a tower takes, 18 arrows and no bow), and nothing in the End makes one: the dragon cannot be beaten from here, so a death is allowed now as the way back: you respawn in the overworld with nothing (all you carry is lost), restock there and come back through the end portal.`
  );
  for (const extra of [{ bow: 1 }, { stone_pickaxe: 1 }, { cobblestone: 64 }] as Array<Record<string, number>>) {
    const line = crystalsLineText(sixOpen(), null, endMeansOf({ ...Z19A, ...extra }));
    assert.ok(line.endsWith(`${TAIL} ${NO_WAY_BACK_19H}`), JSON.stringify(extra));
  }
  assert.ok(crystalsLineText(sixOpen(), null).endsWith(`${TAIL} ${NO_WAY_BACK_19H}`), "no means given (19h's callers): 19h's words");
  const all = freshPillars();
  for (const p of all) noteGone(p, "seen empty");
  assert.equal(crystalsLineText(all, null, endMeansOf(Z19A)), "CRYSTALS: all 10 pillars cleared: the dragon fight is open.");
});

test("19h2: the knob off is 19h's line whatever is carried", () => {
  const line = withDeathKnob(false, () => crystalsLineText(sixOpen(), null, endMeansOf(Z19A)));
  assert.ok(line.endsWith(`${TAIL} ${NO_WAY_BACK_19H}`), line);
  assert.equal(withDeathKnob(false, () => deathAllowed(6, endMeansOf(Z19A))), false);
});

test("19h2: pillarsOpenIn reads the line: open pillars, none, or no line", () => {
  assert.equal(pillarsOpenIn(crystalsLineText(sixOpen(), null)), true);
  assert.equal(pillarsOpenIn(crystalsLineText(freshPillars(), null)), true);
  const all = freshPillars();
  for (const p of all) noteGone(p, "seen empty");
  assert.equal(pillarsOpenIn(crystalsLineText(all, null)), false);
  assert.equal(pillarsOpenIn(undefined), false);
  assert.equal(pillarsOpenIn(""), false);
});
