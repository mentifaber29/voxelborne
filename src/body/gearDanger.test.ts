// Round 6o: the gathering's danger by what is worn (the owner, 2026-11-21: "it should not go out of its way to avoid
// mobs, at least not when it has armour"), as mc.gatherFood and the body's cooking read it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ARMOURED_NEAR, ARMOURED_PIECES, CREEPER_NEAR, FULL_GEAR_POINTS, SHOOTER_REACH, armourPoints, armouredBy, fullGear, gatherDanger, ironPieces } from "./gearDanger";
import { unsafeReason, type Safety } from "./tidy";

const NONE = { head: null, chest: null, legs: null, feet: null };
const KIT = { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };

const calm = (over: Partial<Safety> = {}): Safety => ({ health: 20, burning: false, msSinceHurt: Infinity, hostiles: [], projectile: null, ...over });
const mob = (name: string, distance: number, seesBot = true): Safety["hostiles"][number] => ({ name, distance, seesBot });

test("armoured: 3 or 4 pieces of iron or better worn (the Nether kit's golden helmet over iron is 3); gold, chainmail and leather are not", () => {
  assert.equal(ARMOURED_PIECES, 3);
  assert.equal(ironPieces(KIT), 3);
  assert.equal(armouredBy(KIT), true);
  assert.equal(armouredBy({ head: "iron_helmet", chest: "diamond_chestplate", legs: "netherite_leggings", feet: "iron_boots" }), true);
  assert.equal(armouredBy({ ...NONE, chest: "iron_chestplate", legs: "iron_leggings" }), false, "two pieces");
  assert.equal(armouredBy({ head: "chainmail_helmet", chest: "chainmail_chestplate", legs: "chainmail_leggings", feet: "chainmail_boots" }), false);
  assert.equal(armouredBy({ head: "golden_helmet", chest: "golden_chestplate", legs: "leather_leggings", feet: "iron_boots" }), false);
  assert.equal(armouredBy(NONE), false);
});

test("6n's stops are gone: a skeleton in sight 36, 55 and 60 blocks off holds neither the bare bot nor the armoured one (tidy.ts's rule held both)", () => {
  for (const d of [36, 55, 60]) {
    const s = calm({ hostiles: [mob("skeleton", d)] });
    assert.match(unsafeReason(s) ?? "", /^skeleton in sight/, "the cleanup's rule as it was");
    assert.equal(gatherDanger(s, false), null, `bare, ${d}`);
    assert.equal(gatherDanger(s, true), null, `armoured, ${d}`);
  }
});

test("bare: careful as before, a shooter only within its reach (any within 24, one in sight within its kind's reach and 8)", () => {
  assert.equal(SHOOTER_REACH.skeleton, 16);
  assert.equal(gatherDanger(calm(), false), null);
  assert.equal(gatherDanger(calm({ hostiles: [mob("skeleton", 20)] }), false), "skeleton 20 blocks away");
  assert.equal(gatherDanger(calm({ hostiles: [mob("skeleton", 23, false)] }), false), "skeleton 23 blocks away", "within 24 seen or not");
  assert.equal(gatherDanger(calm({ hostiles: [mob("skeleton", 26)] }), false), null, "a skeleton beyond 24 does not reach");
  assert.equal(gatherDanger(calm({ hostiles: [mob("blaze", 40)] }), false), "blaze in sight 40 blocks away", "a blaze shoots from 48");
  assert.equal(gatherDanger(calm({ hostiles: [mob("ghast", 70)] }), false), "ghast in sight 70 blocks away");
  assert.equal(gatherDanger(calm({ hostiles: [mob("zombie", 9)] }), false), "zombie 9 blocks away");
  assert.equal(gatherDanger(calm({ hostiles: [mob("zombie", 12)] }), false), null);
  assert.equal(gatherDanger(calm({ projectile: "arrow" }), false), "a arrow coming");
  assert.equal(gatherDanger(calm({ msSinceHurt: 4000 }), false), "hurt 4 s ago");
  assert.equal(gatherDanger(calm({ health: 15 }), false), "health 15/20");
  assert.equal(gatherDanger(calm({ burning: true }), false), "burning");
});

test("armoured: nothing far holds it; a mob at hand (6), a creeper within 10, health under 16 and fire do; hurts and arrows are the reflexes'", () => {
  assert.equal(ARMOURED_NEAR, 6);
  assert.equal(CREEPER_NEAR, 10);
  for (const far of [mob("skeleton", 12), mob("skeleton", 20, false), mob("zombie", 8), mob("spider", 7), mob("creeper", 11)]) {
    assert.equal(gatherDanger(calm({ hostiles: [far] }), true), null, `${far.name} ${far.distance}`);
  }
  assert.equal(gatherDanger(calm({ projectile: "arrow", msSinceHurt: 1000 }), true), null, "an arrow and a hurt: the shield and the reflexes");
  assert.equal(gatherDanger(calm({ hostiles: [mob("zombie", 5)] }), true), "zombie 5 blocks away");
  assert.equal(gatherDanger(calm({ hostiles: [mob("creeper", 9)] }), true), "creeper 9 blocks away");
  assert.equal(gatherDanger(calm({ hostiles: [mob("skeleton", 30), mob("creeper", 9), mob("zombie", 4)] }), true), "creeper 9 blocks away", "the creeper first");
  assert.equal(gatherDanger(calm({ health: 15 }), true), "health 15/20", "never at low health");
  assert.equal(gatherDanger(calm({ burning: true }), true), "burning");
});

test("6o, from 6p: full gear is the armour's points and 5 for a shield, 18 or more (the Nether kit is; iron without a shield is not)", () => {
  assert.equal(FULL_GEAR_POINTS, 18);
  assert.equal(armourPoints(KIT), 15, "a golden helmet 2, iron 6, 5 and 2");
  assert.equal(fullGear(KIT, true), true);
  assert.equal(fullGear(KIT, false), false);
  assert.equal(armourPoints({ head: "diamond_helmet", chest: "diamond_chestplate", legs: "diamond_leggings", feet: "diamond_boots" }), 20);
  assert.equal(fullGear({ head: "diamond_helmet", chest: "diamond_chestplate", legs: "diamond_leggings", feet: "diamond_boots" }, false), true);
  assert.equal(fullGear({ head: "leather_helmet", chest: "leather_chestplate", legs: "leather_leggings", feet: "leather_boots" }, true), false, "7 and 5");
  assert.equal(fullGear({ ...NONE, chest: "iron_chestplate", legs: "iron_leggings" }, true), false, "11 and 5: part gear");
  assert.equal(armourPoints({ ...NONE, head: "turtle_helmet" }), 2);
});

test("8c: a quiet chore under way gives way to a hurt within 1.5 s, a mob at hand (6), a creeper within 10, a polar bear near and fire, whatever is worn", async () => {
  const { CHORE_HURT_MS, choreCut } = await import("./gearDanger");
  const calm: Safety = { health: 20, burning: false, msSinceHurt: Infinity, hostiles: [], projectile: null };
  assert.equal(choreCut(calm), null);
  assert.match(choreCut({ ...calm, msSinceHurt: 400 }) ?? "", /^hurt 0\.4 s ago$/);
  assert.equal(choreCut({ ...calm, msSinceHurt: CHORE_HURT_MS + 1 }), null);
  // the golem of neutrals7o, made angry 4 off
  assert.equal(choreCut({ ...calm, hostiles: [{ name: "iron_golem", distance: 4, seesBot: false }] }), "iron_golem 4 blocks away");
  assert.equal(choreCut({ ...calm, hostiles: [{ name: "zombie", distance: ARMOURED_NEAR + 1, seesBot: true }] }), null);
  assert.equal(choreCut({ ...calm, hostiles: [{ name: "creeper", distance: CREEPER_NEAR - 1, seesBot: true }] }), "creeper 9 blocks away");
  assert.equal(choreCut({ ...calm, hostiles: [{ name: "polar_bear", distance: 9, seesBot: true }] }), "polar_bear 9 blocks away");
  assert.equal(choreCut({ ...calm, burning: true }), "burning");
  // a skeleton 20 off in sight is the reflexes' and the step's own rule's, not a cut
  assert.equal(choreCut({ ...calm, hostiles: [{ name: "skeleton", distance: 20, seesBot: true }] }), null);
  // low health alone is no cut (the step is short; between the steps gatherDanger holds)
  assert.equal(choreCut({ ...calm, health: 9 }), null);
});
