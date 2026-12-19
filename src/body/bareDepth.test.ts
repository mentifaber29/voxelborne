// 7w: mc.digDown bare with no iron keeps to y 0 and above (bareDepth.ts), on z1y-s8's descent at 12.58 min
// (2026-11-22): mc.digDown(-30) from y 16 with stone tools, no iron at all and no armour.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BARE_FLOOR_Y, bareDepthRule, carriesIron } from "./bareDepth";

/** What it carried at 12.58 (the run's state record), by name. */
const Z1Y_KIT = ["birch_log", "stick", "wooden_pickaxe", "birch_planks", "cobblestone", "stone_sword", "coal", "feather", "granite", "chicken", "flint", "gravel", "raw_copper", "stone_pickaxe", "crafting_table", "andesite", "dirt"];
const AT_1258 = { dimension: "overworld", targetY: -30, feetY: 16, iron: carriesIron(Z1Y_KIT), bare: true, deep: false };

test("z1y-s8 at 12.58: digDown(-30) from y 16, no iron, no armour: the stair stops at y 0 and says why", () => {
  assert.equal(carriesIron(Z1Y_KIT), false, "raw copper and stone tools are no iron");
  const rule = bareDepthRule(AT_1258);
  assert.ok(rule);
  assert.equal(rule.floor, BARE_FLOOR_Y);
  assert.equal(rule.refuse, false);
  assert.match(rule.text, /^kept at y 0: no iron carried and no armour/);
  assert.match(rule.text, /Iron is most common round y 16/);
  assert.match(rule.text, /\{ deep: true \} digs on below y 0/);
});

test("from below y 0 already (z1y-s8 at y -17 after the cave opened): a digDown deeper is refused", () => {
  const rule = bareDepthRule({ ...AT_1258, feetY: -17 });
  assert.ok(rule?.refuse);
  assert.match(rule.text, /^digDown to y -30 refused: /);
});

test("the rule lets the descent go: iron carried (raw, an ingot, an iron tool), armour worn, deep: true, the Nether, a target at y 0 or above", () => {
  for (const iron of [["raw_iron"], ["iron_ingot"], ["iron_pickaxe"], ["iron_nugget"], ["diamond_pickaxe"]]) assert.ok(carriesIron([...Z1Y_KIT, ...iron]), iron[0]);
  for (const none of [["deepslate_iron_ore"], ["iron_ore"], ["raw_copper"], ["iron_bars"]]) assert.ok(!carriesIron([...Z1Y_KIT, ...none]), none[0]);
  assert.equal(bareDepthRule({ ...AT_1258, iron: true }), null);
  assert.equal(bareDepthRule({ ...AT_1258, bare: false }), null);
  assert.equal(bareDepthRule({ ...AT_1258, deep: true }), null);
  assert.equal(bareDepthRule({ ...AT_1258, dimension: "the_nether" }), null);
  assert.equal(bareDepthRule({ ...AT_1258, targetY: 0 }), null);
  assert.equal(bareDepthRule({ ...AT_1258, targetY: 16, feetY: 40 }), null, "down to the iron band");
});
