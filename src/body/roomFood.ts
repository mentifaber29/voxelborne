// Round 25f (docs/phases/25f.md): food is never thrown out for room. The owner's word of 2026-12-10 (translated): "Food
// may not be thrown away, above all not when he gathered it explicitly at the start; extra food for End runs should not be
// thrown away either."
//
// z25f (snap-dfcd9f95): back in the overworld for FOOD AHEAD's 64 meals (19j), the room's model threw 55 sweet berries, 22 meals,
// at 349.5 min (the need "mine a block > a crafting_table lying with no slot for it", 0 free; the answer asked ahead at 348.7,
// "a gathering", 3 free, 6 wanted: "the remaining food still meets the reserve"): 63 meals to 41, and mc.gatherFood again from
// 363.7 to 378.1 min. And 4 cooked rabbit at 391.4 for a rotten flesh lying ("surplus beyond the 64-meal reserve"). The room's
// system text already said never to throw what the base kit names, food among it, but the kit's food line read "up to 64 meals
// for the whole run", and nothing in the code checked the answer for food: throwOrder (roomChoice.ts) only checks that what is
// named is carried.
//
// So (roomFoodKnobs, ROOM_FOOD=off: the line; `keep` the throw's check, `words` the kit line, apart for the series):
// - the throw keeps the body's food whatever the model names: what it eats (food.ts: an edible item of the game's registry, as
//   chooseFood reads it, not one of RISKY_FOODS), every meal it counts (core/meals.ts isMeal: the gates', FOOD AHEAD's and the
//   cage's count) and the raw meat and fish it cooks into one (netherKit.ts RAW_MEAT, the keys of cook.ts RAW_TO_COOKED, raw
//   chicken among them: gatherFood.ts's "raw to cook"; netherKit's list, not cook's, so that roomChoice.ts loads no part of the
//   body's actions); not a fish in a bucket (minecraft-data names cod_bucket and the like among its foods)
//   (makeRoom.ts: throwOrder's keep, the words "kept by the body: <item> (food: never thrown out)" in the room's line the task's
//   model reads). An answer that names only food is the model keeping everything (8j's quiet and its stop of a full gathering);
// - the request's kit line says so instead of "up to 64 meals" (`words`; roomChoice.ts kitLines: model-facing, measured in
//   roomFood25f.series.ts);
// - the risky foods stay as the body treats them: rotten flesh, spider eyes, poisonous potatoes, pufferfish, suspicious stew and
//   chorus fruit are no meals and no food it eats by choice (food.ts RISKY_FOODS; rotten flesh and raw chicken its last resort,
//   7l), the model may name them, and the body's own throws take some of them (roomChoice.ts SPOIL: rotten flesh, spider eyes,
//   poisonous potatoes; junk.ts SPOIL_KEEP: poisonous potatoes).
// The body's own throws never took food (roomChoice.ts leastNeeded, junk.ts junkSurplus, castKit.ts castRoomPlan): unchanged.
//
// 25f2 (docs/phases/25f2.md), the owner's answers of 2026-12-10 (translated):
// - "In theory the pearl should be preferred over the food." In the rare full inventory with nothing else the body may spare
//   (leastNeeded: no spoil, no plain blocks, no spare pickaxe or sword), the body's own throw for a lying ender pearl takes one
//   meal: a food stack of exactly one item, of any kind (`pearl`: foodForPearl, makeRoom.ts bodyThrow). The owner was asked
//   whether one meal may go for a pearl; the coordinator's word after the review (2026-12-11): one meal, never a larger stack;
//   with no stack of one the pearl is left lying. Only the pearl: a rod or an eye (the other MUST_PICK items) and every other
//   wish never beat food.
// - food into a chest is always forbidden in the End run: while the End run is on (bowLock.ts isEndRun, the brain's endRun.ts)
//   mc.deposit refuses the food this rule keeps (keptFood), before anything is moved, with the reason (`deposit`:
//   depositFoodRefused, storage.ts deposit). Outside the End run a deposit is as before.
import { isMeal, mealValue } from "../core/meals";
import { RISKY_FOODS } from "./food";
import { RAW_MEAT } from "./netherKit";

const ROOM_FOOD_ON = (process.env.ROOM_FOOD ?? "on").trim().toLowerCase() !== "off";
/**
 * 25f: the throw keeps food (`keep`) and the kit line says so (`words`); 25f2: a lying pearl beats one food stack (`pearl`), and
 * no food into a chest in the End run (`deposit`). ROOM_FOOD=off: the line (the model's word as named, the old line).
 */
export const roomFoodKnobs = { keep: ROOM_FOOD_ON, words: ROOM_FOOD_ON, pearl: ROOM_FOOD_ON, deposit: ROOM_FOOD_ON };

/** 25f: why food named for room is kept (throwOrder's words, the room's line). */
export const FOOD_KEPT_WHY = "food: never thrown out";

/**
 * 25f (pure): food the room never throws: a meal as the body counts it (isMeal), raw meat or fish it cooks into one (RAW_MEAT),
 * or what `edible` (the registry's foods: makeRoom.ts gives bot.registry's) names and the body eats by choice (not RISKY_FOODS);
 * no fish in a bucket. Without `edible`, the meals and the raw meat.
 */
export function keptFood(name: string, edible: (name: string) => boolean = () => false): boolean {
  const n = name.replace(/^minecraft:/, "");
  if (n.endsWith("_bucket")) return false;
  return isMeal(n) || RAW_MEAT.test(n) || (edible(n) && !RISKY_FOODS.has(n));
}

/** 25f (pure): the food among `stacks`, by name, that the throw keeps now (none with the knob off). */
export function foodKeeps(stacks: ReadonlyArray<{ name: string }>, edible?: (name: string) => boolean, on = roomFoodKnobs.keep): Set<string> {
  return on ? new Set(stacks.map((s) => s.name).filter((n) => keptFood(n, edible))) : new Set();
}

/**
 * 25f2: what one item of a food is worth to the pearl's choice: its meals (core/meals.ts mealValue), raw meat and fish (and a
 * raw potato) as the meal they cook into; a golden apple last of all (it counts 0.8 meals and is the one that heals in a fight).
 */
function oneMealValue(name: string): number {
  const n = name.replace(/^minecraft:/, "");
  if (/^(enchanted_)?golden_apple$/.test(n)) return Number.MAX_SAFE_INTEGER;
  return mealValue(RAW_MEAT.test(n) ? (n === "potato" ? "baked_potato" : `cooked_${n}`) : n);
}

/**
 * 25f2 (pure): the one meal the body's own throw gives for a lying ender pearl when nothing else can go (makeRoom.ts bodyThrow
 * after leastNeeded's null), or null: none wanted but the pearl, no food stack of exactly one item, or the knob off. A slot is
 * freed only by a whole stack, so only a food stack of one item goes (the coordinator's word after the review: one meal, never a
 * larger stack; with none the pearl is left lying); of several, the one worth the least (raw meat as the meal it cooks into,
 * not as nothing: oneMealValue), the first slot between equals.
 */
export function foodForPearl<S extends { slot: number; name: string; count: number }>(stacks: readonly S[], wanted: readonly string[], edible?: (name: string) => boolean, on = roomFoodKnobs.pearl): { slot: number; name: string; count: number; why: string } | null {
  if (!on || !wanted.some((n) => n.replace(/^minecraft:/, "") === "ender_pearl")) return null;
  const food = stacks.filter((s) => s.count === 1 && keptFood(s.name, edible)).sort((a, b) => oneMealValue(a.name) - oneMealValue(b.name) || a.slot - b.slot)[0];
  if (!food) return null;
  return { slot: food.slot, name: food.name, count: 1, why: `a lying ender pearl beats one meal: a food stack of one (${food.name}), with nothing else to spare (the owner's word)` };
}

/** 25f2: the reason of a deposit refused for food in the End run (storage.ts deposit's error; the model reads it). */
export const END_RUN_DEPOSIT_WHY = "food never goes into a chest in the End run (the owner's rule): keep it carried";

/** 25f2 (pure): the food among `names` a deposit refuses now: in the End run, what the room keeps (keptFood); none otherwise. */
export function depositFoodRefused(names: readonly string[], endRun: boolean, edible?: (name: string) => boolean, on = roomFoodKnobs.deposit): string[] {
  if (!on || !endRun) return [];
  return names.filter((n) => keptFood(n, edible));
}
