// Round 17i2 (docs/phases/17i2.md), a follow-up of 17i (z17g-s8: 11 meals begun in 9 s and none eaten, each cut by a small cube
// in reach or its blow, the melon slice left in the hand; the swats then struck with it and the cubes struck again). The owner's
// answers (2026-12-02): "small cubes should not interrupt eating." and "only to the sword when the cube does not die with the
// current one." The decisions: which mob cuts no meal (cubeCutsNoMeal), what one hit of an item does to a small cube at a
// charge (handHit, smallCubeHit, swatKills, ticksToKill), the weapon a swat takes first (swatWeapon, armWaitMs), and the hand's
// charge watched (watchHand, msCharged, noteStrike).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { armWaitMs, ARM_SETTLE_MS, chargedTicks, cubeCutsNoMeal, handHit, letBeKnobs, msCharged, noteStrike, SMALL_CUBE_HEALTH, smallCubeHit, smallSwarmKnobs, swatKills, swatWeapon, ticksToKill, watchHand } from "./smallCubes";

const small = { name: "magma_cube" };
const medium = { name: "magma_cube", metadata: Object.assign([], { 16: 2 }) as unknown[] };
const zombie = { name: "zombie" };
const calm = { wanted: false, swarm: 1, atRim: false, swatted: false };

afterEach(() => {
  letBeKnobs.meal = true;
  letBeKnobs.sword = true;
  letBeKnobs.start = false;
  smallSwarmKnobs.on = true;
  smallSwarmKnobs.from = 3;
});

test("17i2 letBeKnobs: a meal under way not cut, the swat's sword on; a small cube's fresh blow still holds the next meal back (start off: measured worse on)", () => {
  assert.deepEqual({ ...letBeKnobs }, { meal: true, sword: true, start: false });
});

test("17i2 cubeCutsNoMeal: a small cube 12o lets be cuts no meal (one or two about); a swarm, a rim, the cubes wanted, another mob or the knob off: as before", () => {
  assert.equal(cubeCutsNoMeal(small, calm), true, "one small cube about: the meal goes on");
  assert.equal(cubeCutsNoMeal(small, { ...calm, swarm: 2 }), true, "two: 12o's let be");
  assert.equal(cubeCutsNoMeal(small, { ...calm, swarm: 3 }), false, "three about: 17i's swarm is fought, its reach cuts the meal for the fight");
  assert.equal(cubeCutsNoMeal(small, { ...calm, atRim: true }), false, "its blow's push over a deadly edge: fought as 12o");
  assert.equal(cubeCutsNoMeal(small, { ...calm, wanted: true }), false, "the cubes wanted: every one fought");
  assert.equal(cubeCutsNoMeal(medium, calm), false, "a medium one is fight_cubes'");
  assert.equal(cubeCutsNoMeal(zombie, calm), false, "any other mob as ever");
  assert.equal(cubeCutsNoMeal(undefined, { ...calm, swatted: true }), true, "gone, one the swat struck (a small cube): its blow holds no meal back");
  assert.equal(cubeCutsNoMeal(undefined, calm), false, "gone and unknown: as before");
  letBeKnobs.meal = false;
  assert.equal(cubeCutsNoMeal(small, calm), false, "the line: a small cube in reach cuts the meal");
  letBeKnobs.meal = true;
  smallSwarmKnobs.on = false;
  assert.equal(cubeCutsNoMeal(small, { ...calm, swarm: 5 }), true, "17i off (12o): no swarm is fought, so none cuts the meal");
});

test("17i2 handHit: vanilla 1.21.11's hits and speeds (the player's 1 with them)", () => {
  assert.deepEqual(handHit("iron_sword"), { damage: 6, speed: 1.6 });
  assert.deepEqual(handHit("stone_sword"), { damage: 5, speed: 1.6 });
  assert.deepEqual(handHit("netherite_sword"), { damage: 8, speed: 1.6 });
  assert.deepEqual(handHit("stone_pickaxe"), { damage: 3, speed: 1.2 });
  assert.deepEqual(handHit("diamond_pickaxe"), { damage: 5, speed: 1.2 });
  assert.deepEqual(handHit("iron_axe"), { damage: 9, speed: 0.9 });
  assert.deepEqual(handHit("iron_shovel"), { damage: 4.5, speed: 1 });
  for (const item of ["melon_slice", null, undefined, "basalt", "iron_hoe", "cooked_porkchop"]) assert.deepEqual(handHit(item), { damage: 1, speed: 4 }, String(item));
});

test("17i2 smallCubeHit: 17i's hand measure (a melon slice never kills, a stone pickaxe at full charge only, an iron sword at any)", () => {
  // 17i (smallSwarm17i.itest hand, server 3): melon slice alive at full charge and at none; stone pickaxe killed at full,
  // alive a tick after the swap; iron sword killed at both.
  assert.ok(smallCubeHit("melon_slice", 100) < SMALL_CUBE_HEALTH, "a melon slice at full charge: 0.9");
  assert.ok(Math.abs(smallCubeHit("melon_slice", 100) - 0.9) < 1e-9);
  assert.equal(swatKills("melon_slice", 0), false);
  assert.equal(swatKills(null, 100), false, "the fist: 0.9");
  assert.equal(swatKills("stone_pickaxe", 24), true, "1.2 s after the swap");
  assert.equal(swatKills("stone_pickaxe", 1), false, "a tick after the swap");
  assert.equal(swatKills("iron_sword", 0), true, "6 x 0.2 = 1.2, 1.09 through armour 3");
  assert.equal(swatKills("iron_sword", 24), true);
  assert.equal(swatKills("stone_sword", 0), false, "5 x 0.2 = 1.0, 0.9 through the armour");
  assert.equal(swatKills("stone_sword", 2), true);
});

test("17i2 ticksToKill and armWaitMs: the charge a weapon needs after its swap, and the strike's wait", () => {
  assert.equal(ticksToKill("melon_slice"), null);
  assert.equal(ticksToKill(null), null);
  assert.equal(ticksToKill("iron_hoe"), null);
  assert.equal(ticksToKill("iron_sword"), 0);
  assert.equal(ticksToKill("diamond_sword"), 0);
  assert.equal(ticksToKill("wooden_axe"), 0);
  assert.equal(ticksToKill("stone_sword"), 2);
  assert.equal(ticksToKill("wooden_sword"), 4);
  assert.equal(ticksToKill("stone_pickaxe"), 8);
  assert.equal(armWaitMs("iron_sword"), ARM_SETTLE_MS, "armed at the server's next tick");
  assert.equal(armWaitMs("stone_sword"), ARM_SETTLE_MS + 100);
});

test("17i2 swatWeapon: the best weapon first where the item in hand would not kill at its charge; as before where it kills", () => {
  assert.equal(swatWeapon("melon_slice", 5000, "iron_sword"), "iron_sword", "z17g-s8: the melon slice from the cut meals");
  assert.equal(swatWeapon(null, 5000, "iron_sword"), "iron_sword", "the bare hand");
  assert.equal(swatWeapon("stone_pickaxe", 60, "iron_sword"), "iron_sword", "a pickaxe just taken (a goTo's dig)");
  assert.equal(swatWeapon("stone_pickaxe", 1200, "iron_sword"), null, "a pickaxe long in hand kills: as before");
  assert.equal(chargedTicks(449), 7);
  assert.equal(swatWeapon("stone_pickaxe", 449, "iron_sword"), "iron_sword", "8 ticks needed, one short counted");
  assert.equal(swatWeapon("stone_pickaxe", 450, "iron_sword"), null);
  assert.equal(swatWeapon("iron_sword", 0, "iron_sword"), null, "the sword in hand");
  assert.equal(swatWeapon("melon_slice", 5000, null), null, "no weapon carried: as before");
  assert.equal(swatWeapon("diamond_axe", 0, "iron_sword"), null, "an axe kills at once");
  letBeKnobs.sword = false;
  assert.equal(swatWeapon("melon_slice", 5000, "iron_sword"), null, "the line: struck with the melon slice");
});

test("17i2 watchHand: a new kind of item starts the charge again, a count or wear does not, nor does an unwatched bot charge", async () => {
  const fake = Object.assign(new EventEmitter(), { heldItem: { name: "iron_sword" } as { name: string } | null });
  const bot = fake as unknown as Bot;
  assert.equal(msCharged(bot), 0, "not watched: no charge counted");
  watchHand(bot);
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(msCharged(bot) >= 50, String(msCharged(bot)));
  fake.heldItem = { name: "melon_slice" };
  assert.equal(msCharged(bot), 0, "a new item not yet told: no charge");
  fake.emit("heldItemChanged", fake.heldItem);
  const t = Date.now();
  assert.ok(msCharged(bot, t) <= 5);
  await new Promise((r) => setTimeout(r, 60));
  fake.emit("heldItemChanged", { name: "melon_slice" });
  assert.ok(msCharged(bot) >= 50, "the same item (a count): the charge goes on");
  noteStrike(bot);
  assert.ok(msCharged(bot) <= 5, "a strike starts it again");
  fake.heldItem = null;
  fake.emit("heldItemChanged", null);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(msCharged(bot) >= 20, "the bare hand charges too");
});
