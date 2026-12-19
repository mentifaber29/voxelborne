/**
 * Food that counts for the way into the Nether (netherKit.ts, the owner's rule): meat and fish cooked (the
 * owner, 2026-11-20, translated: "cooked, for meat"), bread, baked potatoes, the golden foods, stews, fruit; raw meat
 * and fish, rotten flesh, spider eyes, raw potatoes and the like do not. Here in core (6n) so that a
 * scenario's success can count them as the gate does (conditions.ts "meals"); the list is netherKit's own.
 */
export const MEALS = /^(cooked_(beef|porkchop|mutton|chicken|rabbit|cod|salmon)|baked_potato|bread|apple|golden_apple|enchanted_golden_apple|carrot|golden_carrot|melon_slice|sweet_berries|glow_berries|cookie|pumpkin_pie|beetroot|beetroot_soup|mushroom_stew|rabbit_stew|dried_kelp)$/;

/** Whether an item is one of the meals the way in counts. */
export function isMeal(name: string): boolean {
  return MEALS.test(name);
}

/**
 * 8z, the owner (2026-11-23): small food counts by its food points, not one meal an item (z6a-s1 at 6.4 min: 14 sweet
 * berries, 28 points, were "18 meals" with the 4 before them, and mc.gatherFood stopped at its target). A meal is the
 * points of the least cooked meat (a cooked cod or rabbit, as bread and a baked potato): 5. What gives 5 or more counts
 * one, as before (the gate's 16 cooked meat are 16); what gives less, its share (a berry 0.4, an apple 0.8).
 */
export const MEAL_POINTS = 5;

/** 8z: the food points (vanilla 1.21, minecraft-data's foodPoints) of the items MEALS names. */
export const MEAL_FOOD_POINTS: Readonly<Record<string, number>> = {
  cooked_beef: 8,
  cooked_porkchop: 8,
  cooked_mutton: 6,
  cooked_chicken: 6,
  cooked_rabbit: 5,
  cooked_cod: 5,
  cooked_salmon: 6,
  baked_potato: 5,
  bread: 5,
  apple: 4,
  golden_apple: 4,
  enchanted_golden_apple: 4,
  carrot: 3,
  golden_carrot: 6,
  melon_slice: 2,
  sweet_berries: 2,
  glow_berries: 2,
  cookie: 2,
  pumpkin_pie: 8,
  beetroot: 1,
  beetroot_soup: 6,
  mushroom_stew: 6,
  rabbit_stew: 10,
  dried_kelp: 1
};

/** 8z: an item's points as the meals count them: its food points up to MEAL_POINTS; 0 when it is no meal. */
function countedPoints(name: string): number {
  return isMeal(name) ? Math.min(MEAL_FOOD_POINTS[name] ?? MEAL_POINTS, MEAL_POINTS) : 0;
}

/** 8z: the meals `count` of an item make (a whole meal for 5 points or more; a share for less). */
export function mealValue(name: string, count = 1): number {
  return (count * countedPoints(name)) / MEAL_POINTS;
}

/** The meals in an inventory (item name to count), by points (8z): 14 berries are 5.6. */
export function countMeals(inventory: Record<string, number>): number {
  // The points summed first and divided once: a tenth reads as it is (5.6, not 5.6000000000000005).
  return Object.entries(inventory).reduce((n, [name, c]) => n + c * countedPoints(name), 0) / MEAL_POINTS;
}

/** 8z: meals as a number to say (a tenth at most: 16 - 7.2 is 8.8). */
export function roundMeals(meals: number): number {
  return Math.round(meals * 10) / 10;
}

/**
 * 8z, the owner (2026-11-23): "when he hardly has any food left he should go searching, not only at 0." The meals
 * under which the observation says so (brain/render.ts lowFoodLine): healing from 4 to 20 eats 24 points (1.5 a
 * health point), some 5 meals, and one more for the way up to the surface; the pearl hunt's OUT_MEALS (7t) leaves the
 * Nether for food under the same 6.
 */
export const FOOD_RESERVE = 6;
