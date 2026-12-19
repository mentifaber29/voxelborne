// 18j (docs/phases/18j.md): the shield's wood in the Nether (shieldWood.ts) and its take (legLogs.ts judgeShieldStems).
import assert from "node:assert/strict";
import test from "node:test";
import { judgeShieldStems, type ShieldStemsWatch } from "./legLogs";
import { SHIELD_STEMS_MAX, mixedShield, shieldWoodHeld, shieldWoodShort, shieldsOf, stemsWanted } from "./shieldWood";

/** z18b-s2 at 138.25 min (after the second shield, the table lost): 1 oak, 2 warped and 2 birch planks, no log, no table. */
const AFTER_SECOND = { oak_planks: 1, warped_planks: 2, birch_planks: 2, stick: 3, iron_ingot: 10 };
/** z18b-s2 into the Nether at 110.9 min: 3 oak planks, 2 birch logs, a crafting table. */
const AT_ENTRY = { oak_planks: 3, birch_log: 2, crafting_table: 1, iron_ingot: 11 };

test("18j shieldWoodHeld: 6 planks of one kind (its logs counted) and a table carried or the wood for one", () => {
  assert.equal(shieldWoodHeld(AFTER_SECOND), false, "z18b-s2 after the second shield: 5 planks of three kinds");
  assert.equal(shieldWoodHeld(AT_ENTRY), true, "the entry's 2 birch logs (8) and the table carried");
  assert.equal(shieldWoodHeld({ birch_log: 2 }), false, "2 birch logs alone: 8 planks, the shield's 6 and 2 left, no table");
  assert.equal(shieldWoodHeld({ birch_log: 3 }), true, "3: a log left for the table");
});

test("18j shieldWoodHeld: the table's wood is counted beyond the shield's", () => {
  assert.equal(shieldWoodHeld({ warped_planks: 6 }), false, "6 planks: the shield's, none for a table");
  assert.equal(shieldWoodHeld({ warped_planks: 10 }), true, "10: the shield's 6 and a table's 4");
  assert.equal(shieldWoodHeld({ warped_planks: 6, crafting_table: 1 }), true, "a table carried");
  assert.equal(shieldWoodHeld({ warped_stem: 2 }), false, "two stems: both made into planks for the shield, 2 left");
  assert.equal(shieldWoodHeld({ warped_stem: 2, warped_planks: 2 }), true, "two stems and 2 planks: one stem for the shield, the other for a table");
  assert.equal(shieldWoodHeld({ warped_planks: 6, oak_planks: 4 }), true, "the table of another kind");
  assert.equal(shieldWoodHeld({ warped_planks: 6, crimson_stem: 1 }), true, "the table of a stem of another kind");
  assert.equal(shieldWoodHeld({ oak_planks: 3, warped_planks: 3, birch_planks: 3, crimson_planks: 3 }), false, "12 planks, none 6 of one kind");
  assert.equal(shieldWoodHeld({ stripped_warped_stem: 4 }), false, "stripped stems are not counted");
});

test("18j stemsWanted: the stems that make it hold, 0 when it does, null past the most one take brings", () => {
  assert.equal(stemsWanted(AFTER_SECOND, "warped_stem"), 2, "z18b-s2 after the second shield: 2 warped stems (2 + 8 planks: the shield's 6 and a table's 4)");
  assert.equal(stemsWanted({ ...AFTER_SECOND, crafting_table: 1 }, "warped_stem"), 1, "with a table carried, one");
  assert.equal(stemsWanted(AT_ENTRY, "crimson_stem"), 0);
  assert.equal(stemsWanted({}, "crimson_stem"), 3, "nothing: 3 stems (12 planks)");
  assert.ok(SHIELD_STEMS_MAX >= 3);
});

test("18j shieldWoodShort: the Nether, fewer than the kit's 3 shields (the off hand counted), the wood short", () => {
  const base = { on: true, dimension: "the_nether", carried: AFTER_SECOND as Record<string, number>, offHand: "shield" as string | null };
  assert.match(shieldWoodShort(base) ?? "", /^1 shield of the kit's 3 and no wood for the next/);
  assert.equal(shieldWoodShort({ ...base, on: false }), null, "the line");
  assert.equal(shieldWoodShort({ ...base, dimension: "overworld" }), null, "only in the Nether");
  assert.equal(shieldWoodShort({ ...base, carried: { ...AFTER_SECOND, shield: 2 } }), null, "three shields carried: the kit's");
  assert.match(shieldWoodShort({ ...base, offHand: null }) ?? "", /^0 shields/, "the last one broken");
  assert.equal(shieldWoodShort({ ...base, carried: AT_ENTRY }), null, "the entry's wood holds");
  assert.equal(shieldsOf({ shield: 2 }, "shield"), 3);
});

test("18j judgeShieldStems: between programs or cutting a walk, safe, a stem in sight; never the model's wood nor a fight", () => {
  const base: ShieldStemsWatch = {
    stemsOn: true,
    dimension: "the_nether",
    carried: AFTER_SECOND,
    offHand: "shield",
    busy: false,
    calls: [],
    ownWood: false,
    free: true,
    fighting: false,
    now: 0,
    cutQuietUntil: 0,
    unsafe: () => null,
    trunk: () => ({ at: { x: 295, y: 43, z: 585 }, name: "warped_stem", distance: 3.2 })
  };
  const call = judgeShieldStems(base);
  assert.ok(call, "z18b-s2 at 142.58 min: a warped stem 3.2 off between programs");
  assert.equal(call.want, 2);
  assert.equal(call.stems, true);
  assert.equal(call.cut, false);
  assert.match(call.why, /in the Nether with 1 shield of the kit's 3 .* warped_stem in sight at \(295, 43, 585\), 3 blocks away, 2 of it$/);
  assert.equal(judgeShieldStems({ ...base, stemsOn: false }), null, "the line");
  assert.equal(judgeShieldStems({ ...base, fighting: true }), null);
  assert.equal(judgeShieldStems({ ...base, free: false }), null);
  assert.equal(judgeShieldStems({ ...base, unsafe: () => "a blaze 20 off" }), null);
  assert.equal(judgeShieldStems({ ...base, trunk: () => null }), null);
  assert.equal(judgeShieldStems({ ...base, carried: AT_ENTRY }), null, "the wood holds");
  const walk = judgeShieldStems({ ...base, busy: true, calls: ["goTo"] });
  assert.equal(walk?.cut, true, "a walk cut for it");
  assert.equal(judgeShieldStems({ ...base, busy: true, calls: ["pearlHunt"] }), null, "a skill's program is not cut");
  assert.equal(judgeShieldStems({ ...base, busy: true, calls: ["goTo"], ownWood: true }), null, "the model's own wood");
  assert.equal(judgeShieldStems({ ...base, busy: true, calls: ["goTo"], now: 10, cutQuietUntil: 20 }), null, "not again so soon");
});

test("18j mixed planks (shieldWoodKnobs.mixed, the owner's word): 6 planks of any kinds make the shield, the fewest kinds spent first", () => {
  assert.deepEqual([...(mixedShield(new Map([["oak", 3], ["spruce", 4]]))?.spent ?? [])], [["oak", 3], ["spruce", 3]]);
  assert.equal(mixedShield(new Map([["oak", 1], ["warped", 2], ["birch", 2]])), null, "z18b-s2 at 152.4 min: 5 planks in all, none");
  assert.equal(shieldWoodHeld({ oak_planks: 3, birch_planks: 3, crafting_table: 1 }, true), true, "a table carried");
  assert.equal(shieldWoodHeld({ oak_planks: 3, birch_planks: 3, crafting_table: 1 }, false), false, "the line: of one kind only");
  assert.equal(shieldWoodHeld({ oak_planks: 3, birch_planks: 3, warped_planks: 4 }, true), true, "the fewest first: oak 3 and birch 3, the warped 4 left for a table");
  assert.equal(stemsWanted({ oak_planks: 3, birch_planks: 3 }, "warped_stem", true), 1, "one stem for the table");
  assert.equal(stemsWanted({ oak_planks: 3, birch_planks: 3 }, "warped_stem", false), 3, "the line: three (6 warped planks of two, a third for the table)");
});
