// Round 11s, the owner's word (2026-11-27, translated): "For the Nether kit, change the golden helmet so that it is no longer
// in the gate and no longer has to be crafted in the overworld. The bot should simply take along the gold it has already
// found in the overworld (it should still keep an eye out for gold: when it sees some, it takes it for the helmet, or
// crafts it when it can). Otherwise it must make up the rest, worst case all of it, in the Nether with nuggets, which on
// average is or will be faster than strip mining in the overworld for ever." (eval n6-gold-helmet-nuggets, 2026-11-27: a
// random Nether arrival with an iron helmet had 47 nuggets after 6 min and the helmet at 617 s, no death; z10z-s1 strip
// mined 12 times for gold before the Nether.)
//
// The gold's rules, pure (names and counts of the whole inventory, what is worn with it), read by the cook watcher (cook.ts:
// raw gold smelted after the iron budget's raw iron, gold ore in reach and sight taken along the way in the overworld) and
// the quiet moments (earlyGear.ts goldHelmetPlan: the nuggets made into ingots and the helmet made once there is gold for
// it). Only for the first helmet: one carried or worn wants no more gold (the 8r rule replaces a worn one in the Nether).

/** A golden helmet's gold, in ingots, and the nuggets an ingot takes. */
export const HELMET_INGOTS = 5;
export const NUGGETS_PER_INGOT = 9;

/** A golden helmet worn or carried (`all`: the whole inventory with what is worn). */
export function goldenHelmetHeld(all: Readonly<Record<string, number>>): boolean {
  return (all.golden_helmet ?? 0) > 0;
}

/** The gold carried in whole ingots' worth: the ingots, the raw gold (an ingot each when smelted) and the nuggets, 9 an ingot. */
export function goldWorth(all: Readonly<Record<string, number>>): number {
  return (all.gold_ingot ?? 0) + (all.raw_gold ?? 0) + Math.floor((all.gold_nugget ?? 0) / NUGGETS_PER_INGOT);
}

/** Whether the helmet still wants gold: none worn or carried, and less than its 5 ingots' worth carried. */
export function goldWanted(all: Readonly<Record<string, number>>): boolean {
  return !goldenHelmetHeld(all) && goldWorth(all) < HELMET_INGOTS;
}

/**
 * The raw gold the body smelts now (cook.ts, after the iron budget's raw iron): with no golden helmet, what the helmet still
 * wants beyond the ingots and the nuggets carried, at most what is carried; 0 with a helmet.
 */
export function goldToSmelt(all: Readonly<Record<string, number>>): number {
  if (goldenHelmetHeld(all)) return 0;
  const have = (all.gold_ingot ?? 0) + Math.floor((all.gold_nugget ?? 0) / NUGGETS_PER_INGOT);
  return Math.max(0, Math.min(all.raw_gold ?? 0, HELMET_INGOTS - have));
}
