// Round 14s3 (docs/phases/14s3.md): the owner's word (2026-11-30) on the model's own crafts: "In itself, if an
// LLM decides that it needs this, that's ok, but at least the reserve has to be there, and then he just has to farm iron a
// little longer, or more right away". The Nether's gate (netherKit.ts netherKitCheck, mc.enterPortal's missing_kit and the
// portal's step out) asks for the reserve's iron for new pickaxes, IRON_RESERVE (8); 14s4 ("Yes, only ingots"): ingots only;
// the words send the bot to smelt the raw iron carried, else to mine (mc.stripMine: 14s2's floor) and smelt it. ironReserveKnobs.gate off: the line. On z14j-s1's kit at its way in (line
// a1f6ae18, server 1, 70.0 min: no iron of any kind, its 47 mined gone into the set, a second helmet and chestplate).
import assert from "node:assert/strict";
import { test } from "node:test";
import { IRON_RESERVE_LINE as IRON_RESERVE, iron1Knobs, ironReserveKnobs } from "./ironReserve";
import { kitRefusal, netherKitCheck, type KitView } from "./netherKit";
import { netherFoodLine } from "../brain/deathWatch";

// 16b: pinned on the line's 8 (IRON_RESERVE_LINE, ironReserveKnobs.sword off) and its words ("for new pickaxes"), the reserve
// this round's case was measured with; the 10 and the words naming the sword are ironReserve16b.test.ts's.
ironReserveKnobs.sword = false;
// iron1: the gate's iron is gone (iron1Knobs.noGate, the owner's word of 2026-12-16); this file pins 14s3's gate, so the knob
// is off here. The gate with no iron is iron1.test.ts's.
iron1Knobs.noGate = false;

function withGate<T>(on: boolean, run: () => T): T {
  const was = { ...ironReserveKnobs };
  ironReserveKnobs.gate = on;
  ironReserveKnobs.reserve = true;
  try {
    return run();
  } finally {
    Object.assign(ironReserveKnobs, was);
  }
}

/** z14j-s1 at 69.9 min, the last overworld state before the way in (y -55, by its cast portal): worn counted in the items. */
const WORN = { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const ITEMS: Record<string, number> = {
  amethyst_block: 2, apple: 1, coal: 21, cobbled_deepslate: 7, cobblestone: 120, cooked_beef: 12, cooked_chicken: 2, cooked_mutton: 13, cooked_porkchop: 15,
  feather: 1, flint_and_steel: 1, furnace: 1, gravel: 16, gray_wool: 1, iron_boots: 1, iron_chestplate: 2, iron_helmet: 2, iron_leggings: 1, iron_sword: 1,
  leather_chestplate: 1, oak_boat: 2, oak_door: 3, oak_log: 10, oak_planks: 6, oak_sapling: 3, shield: 2, smoker: 1, spruce_log: 1, stick: 1,
  stone_pickaxe: 2, stone_sword: 1, water_bucket: 1, white_wool: 2
};
const AT_WAY_IN: KitView = { worn: WORN, items: ITEMS };

test("14s3 the knob's default: the gate asks for the reserve, 8 iron", () => {
  assert.equal(ironReserveKnobs.gate, true);
  assert.equal(IRON_RESERVE, 8);
});

test("14s3 z14j-s1 at its way in (70.0 min, no iron): the line lets it in; the gate refuses it, the words say to mine and smelt 8 (14s4: ingots)", () => {
  assert.deepEqual(withGate(false, () => netherKitCheck(AT_WAY_IN).missing), [], "the line: the full set, in");
  const check = withGate(true, () => netherKitCheck(AT_WAY_IN));
  assert.deepEqual(check.missing, ["no iron ingots for new pickaxes"]);
  assert.deepEqual(check.make, ['8 iron ingots for new pickaxes: mine it, mc.stripMine({ want: { iron: 8 } }), then smelt it, mc.smelt("raw_iron", 8)']);
  assert.deepEqual(check.iron, { carried: 0, short: 8 });
  const words = kitRefusal(check);
  assert.match(words, /^not into the Nether without the full set \(.*\): no iron ingots for new pickaxes\. Make first: 8 iron ingots for new pickaxes: mine it, mc\.stripMine\(\{ want: \{ iron: 8 \} \}\), then smelt it, mc\.smelt\("raw_iron", 8\)\./);
});

test("14s4 ingots only (the owner: 'Yes, only ingots'); raw iron enough for the shortfall: the smelt's words; else mine and smelt", () => {
  withGate(true, () => {
    const raw8 = netherKitCheck({ worn: WORN, items: { ...ITEMS, raw_iron: 8 } });
    assert.deepEqual(raw8.missing, ["no iron ingots for new pickaxes"], "8 raw iron: refused (it makes nothing in the Nether)");
    assert.deepEqual(raw8.make, ['8 iron ingots for new pickaxes: smelt the raw iron carried, mc.smelt("raw_iron", 8)']);
    assert.deepEqual(raw8.iron, { carried: 0, short: 8 });
    assert.deepEqual(netherKitCheck({ worn: WORN, items: { ...ITEMS, iron_ingot: 8 } }).missing, []);
    const mixed = netherKitCheck({ worn: WORN, items: { ...ITEMS, iron_ingot: 5, raw_iron: 3 } });
    assert.deepEqual(mixed.missing, ["only 5 of 8 iron ingots for new pickaxes"]);
    assert.deepEqual(mixed.make, ['8 iron ingots for new pickaxes: smelt the raw iron carried, mc.smelt("raw_iron", 3)']);
    const five = netherKitCheck({ worn: WORN, items: { ...ITEMS, iron_ingot: 5 } });
    assert.deepEqual(five.missing, ["only 5 of 8 iron ingots for new pickaxes"]);
    // The strip mine's want counts raw iron carried: 3 more beside the 5 ingots.
    assert.deepEqual(five.make, ['8 iron ingots for new pickaxes: mine it, mc.stripMine({ want: { iron: 3 } }), then smelt it, mc.smelt("raw_iron", 3)']);
    const raw2 = netherKitCheck({ worn: WORN, items: { ...ITEMS, raw_iron: 2 } });
    assert.deepEqual(raw2.missing, ["no iron ingots for new pickaxes"]);
    // The strip mine counts the raw iron carried: its want of 8 mines 6 more beside the 2.
    assert.deepEqual(raw2.make, ['8 iron ingots for new pickaxes: mine it, mc.stripMine({ want: { iron: 8 } }), then smelt it, mc.smelt("raw_iron", 8)']);
  });
});

test("14s3 the rest of the gate as before: the iron one more part of what is missing, said with the others", () => {
  withGate(true, () => {
    const bare = netherKitCheck({ worn: { head: null, chest: null, legs: null, feet: null }, items: { stone_sword: 1, stone_pickaxe: 1, cooked_beef: 20, oak_boat: 1, shield: 1 } });
    assert.deepEqual(bare.missing, ["no chestplate", "no leggings", "no boots", "no iron ingots for new pickaxes"]);
    // A run that comes out without it (its later trip) is refused the same way.
    const back = netherKitCheck({ worn: WORN, items: { ...ITEMS, blaze_rod: 7, ender_pearl: 8 } });
    assert.deepEqual(back.missing, ["no iron ingots for new pickaxes"]);
  });
});

test("14s3 the food's line stays as it was beside the iron short (the gate and the PORTAL line say the iron)", () => {
  const obs = { dimension: "overworld", armor: WORN, inventory: { ...ITEMS, cooked_beef: 2, cooked_chicken: 0, cooked_mutton: 0, cooked_porkchop: 0, apple: 0 }, blocks: [] };
  const fix = withGate(true, () => netherFoodLine(obs as unknown as Parameters<typeof netherFoodLine>[0]));
  const line = withGate(false, () => netherFoodLine(obs as unknown as Parameters<typeof netherFoodLine>[0]));
  assert.match(line, /^NETHER KIT: all of the full set but the food/);
  assert.equal(fix, line);
});
