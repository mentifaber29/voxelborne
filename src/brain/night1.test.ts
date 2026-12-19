// night1 (src/brain/render.ts inGearAtNight, docs/phases/night1.md): in full gear (the body's rule, gearDanger.ts fullGear:
// the armour worn and a shield, 18 points or more) the food lines say that the night is no reason to wait and drop "by day";
// bare or in part gear, and with the knob off, word for word as before. The numbers are tobycm9's run 13 at 33.26 min.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Observation } from "../body/observe";
import { NIGHT_IN_GEAR, foodAheadLine, foodAheadLineKnobs, inGearAtNight, lowFoodLine } from "./render";

type Armor = Observation["armor"];
const BARE: Armor = { head: null, chest: null, legs: null, feet: null, offhand: null };
const IRON: Armor = { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots", offhand: "shield" };

const obs = (inventory: Record<string, number>, armor: Armor, extra: Partial<Observation> = {}): Observation =>
  ({ dimension: "overworld", position: { x: 0, y: 64, z: 0 }, health: 20, food: 18, armor, inventory, blocks: [], ...extra }) as unknown as Observation;

/** Run 13 at 32.96: 21.8 meals, the first way in's 40, the set without the flint and steel's iron made (a pickaxe carried). */
const RUN13 = { iron_pickaxe: 1, stone_pickaxe: 3, iron_sword: 1, cooked_porkchop: 6, cooked_mutton: 3, sweet_berries: 32, coal: 18, iron_ingot: 5, cobblestone: 173 };

const withKnob = <T>(on: boolean, f: () => T): T => {
  const was = foodAheadLineKnobs.night;
  foodAheadLineKnobs.night = on;
  try {
    return f();
  } finally {
    foodAheadLineKnobs.night = was;
  }
};

test("night1 full gear by the body's rule: the iron set and a shield, not part gear, not without the shield", () => {
  assert.equal(inGearAtNight({ armor: IRON, inventory: {} }), true, "run 13 from 32.96: 15 points and a shield");
  assert.equal(inGearAtNight({ armor: { ...IRON, offhand: null }, inventory: { shield: 1 } }), true, "a shield carried counts as gearDanger's does");
  assert.equal(inGearAtNight({ armor: { ...IRON, offhand: null }, inventory: {} }), false, "15 points alone");
  assert.equal(inGearAtNight({ armor: { ...BARE, chest: "iron_chestplate", feet: "iron_boots", offhand: "shield" }, inventory: {} }), false, "chestplate, boots and a shield: 13");
  assert.equal(inGearAtNight({ armor: { ...IRON, head: null }, inventory: {} }), true, "no helmet: 13 and the shield's 5");
  assert.equal(inGearAtNight({ armor: BARE, inventory: { shield: 1 } }), false);
  assert.equal(inGearAtNight({ inventory: {} }), false, "no armour known");
  assert.equal(withKnob(false, () => inGearAtNight({ armor: IRON, inventory: {} })), false, "the knob off");
});

test("night1 run 13's FOOD AHEAD line in full gear: no 'by day', the night no reason to wait", () => {
  const line = foodAheadLine(obs(RUN13, IRON, { netherFoodGate: 40 }));
  assert.match(line, /^FOOD AHEAD: 21\.8 meals carried, the rest of the Nether set still to make: /);
  assert.ok(!line.includes("by day"), line);
  assert.ok(line.includes(`Get the food early, at the surface before you go below ground again (${NIGHT_IN_GEAR}; with no meals given it stops at 64), so that the 40 are there when the set stands.`), line);
});

test("night1 bare or in part gear, and with the knob off: the line of before, word for word", () => {
  const before = "Get the food early, by day at the surface before you go below ground again (mc.gatherFood(): with no meals given it stops at 64), so that the 40 are there when the set stands.";
  const bare = foodAheadLine(obs(RUN13, BARE, { netherFoodGate: 40 }));
  assert.ok(bare.endsWith(before), bare);
  const part = foodAheadLine(obs(RUN13, { ...BARE, chest: "iron_chestplate", feet: "iron_boots", offhand: "shield" }, { netherFoodGate: 40 }));
  assert.ok(part.endsWith(before), part);
  const off = withKnob(false, () => foodAheadLine(obs(RUN13, IRON, { netherFoodGate: 40 })));
  assert.ok(off.endsWith(before), off);
  assert.equal(off.replace(before, ""), bare.replace(before, ""), "the rest of the line the same");
});

test("night1 the other two FOOD AHEAD lines and FOOD LOW: the same rule", () => {
  // All of the set but the food (19j2's line): the flint and steel, three shields, the bucket, the reserve's 10 ingots.
  const set = { ...RUN13, iron_ingot: 10, shield: 2, flint_and_steel: 1, water_bucket: 1, golden_helmet: 1, oak_boat: 2, oak_log: 20 };
  const inGear = foodAheadLine(obs(set, IRON, { netherFoodGate: 40 }));
  const bare = withKnob(false, () => foodAheadLine(obs(set, IRON, { netherFoodGate: 40 })));
  if (bare.includes("all of the Nether set but the food")) {
    assert.ok(bare.includes("Get them first, in one go by day, before you go down to cast the portal or to it (mc.gatherFood(): with no meals given"), bare);
    assert.ok(inGear.includes(`Get them first, in one go, before you go down to cast the portal or to it (${NIGHT_IN_GEAR}; with no meals given`), inGear);
  }
  // Going back to the work left in the Nether (19j's line).
  const ahead = { need: 30, rods: 3, pearls: 2, words: "x" } as unknown as Observation["foodAhead"];
  const backBare = withKnob(false, () => foodAheadLine(obs({ cooked_beef: 5 }, IRON, { foodAhead: ahead })));
  const backGear = foodAheadLine(obs({ cooked_beef: 5 }, IRON, { foodAhead: ahead }));
  assert.ok(backBare.includes("Get the rest first, in one go by day, before you go back to the portal (mc.gatherFood(): with no meals given it stops at 64)."), backBare);
  assert.ok(backGear.includes(`Get the rest first, in one go, before you go back to the portal (${NIGHT_IN_GEAR}; with no meals given it stops at 64).`), backGear);
  // FOOD LOW (8z), under the reserve.
  const low = { stone_pickaxe: 1, cooked_beef: 2 };
  assert.ok(lowFoodLine(obs(low, BARE)).includes("mc.gatherFood() hunts at the surface by day (from below ground"));
  assert.ok(lowFoodLine(obs(low, IRON)).includes("mc.gatherFood() hunts at the surface by day and in full gear at night too: no reason to wait for the day (from below ground"));
  assert.equal(withKnob(false, () => lowFoodLine(obs(low, IRON))), lowFoodLine(obs(low, BARE)));
});
