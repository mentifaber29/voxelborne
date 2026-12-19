// Round 13x (docs/phases/13x.md): z13f-s6 (df303ec1, server 6, the Nether) called mc.blazeCage at its fortress's spawner
// (-1184, 60, 2011) with the iron sword at 3 uses of 250 and a fresh stone sword; the iron sword broke on the way into the
// room, the next strike asked for it by name and the call ended after 12.3 s, "could not get near: no way to the spawner: no
// iron_sword in the inventory". The fights before the cage is closed take the best weapon carried once the call's is gone.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cageWeaponKnobs, weaponToUse } from "./blazeCage";

test("13x: the call's weapon while it is carried, the best carried once it broke (z13f-s6: the iron sword, then the stone sword)", () => {
  // The call's weapon still carried: kept, whatever else is carried.
  assert.equal(weaponToUse("iron_sword", true, "iron_sword"), "iron_sword");
  assert.equal(weaponToUse("stone_sword", true, "iron_sword"), "stone_sword");
  // z13f-s6: the iron sword broke 2 s into the call; the stone sword (131 of 131) carried.
  assert.equal(weaponToUse("iron_sword", false, "stone_sword"), "stone_sword");
  // An axe when no sword is left (chooseWeapon's order).
  assert.equal(weaponToUse("stone_sword", false, "iron_axe"), "iron_axe");
  // Nothing left to fight with: the call's name, its missing_item as before (the farm's own "no sword left" ends the farm).
  assert.equal(weaponToUse("iron_sword", false, null), "iron_sword");
});

test("13x: the knob off is df303ec1's line: the call's weapon by name", () => {
  assert.equal(cageWeaponKnobs.rechoose, true);
  assert.equal(weaponToUse("iron_sword", false, "stone_sword", false), "iron_sword");
  assert.equal(weaponToUse("iron_sword", true, "stone_sword", false), "iron_sword");
});
