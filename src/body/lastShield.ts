// 21c (docs/phases/21c.md): the last shield made again before it breaks. z21g (main 4cf14b9f, a world of its own, vanilla
// perception) went into the Nether at 177.1 min with the kit's 3 shields. Two broke in enderman fights in the warped forest
// (211.5 and 231.2 min); 5r's swap put the next on each time (shield.ts watchShieldBreak). From 231.2 to 314.3, 83 minutes, it
// carried that one shield alone: 111 of 336 uses left by 238.2 in the forest, 24 % at 287.7, 9 % after the blaze cage (307.5 to
// 313.0), broken on a wither skeleton's first blow at 314.26, dead 20 s later ("slain by Blaze"). The whole time it carried a
// crafting table, 5 to 9 oak logs and 1 to 5 iron ingots with an iron pickaxe (but 259.7 to 265.4), and the body's early gear
// came eight times after 238.2 (earlyGear.ts makeEarlyGear: stone pickaxes, two iron pickaxes, at 313.89 an iron helmet put on
// 22 s before the blow). The body made a shield only when none was left (earlyGear.ts shieldPlan: "a shield carried"); the
// model read "31/336 ALMOST BROKEN" from 313.1 and made none.
//
// The owner's word (2026-12-06, on the causes): "See to it that the last shield is replaced sooner, not only when it breaks,
// provided all the resources for it are there". His standing rule: 3 shields in the Nether, a broken one replaced at once.
//
// So, narrowly: when one shield is left (the off hand's or the one carried) and it has less than lastShieldKnobs.mark of its
// uses left, the body's quiet moment between programs (earlyGear.ts, the first shield's own step, in every world) makes a new
// one as it makes the first: 1 iron ingot and 6 planks at a table carried, near or made, room for it, nothing near by the
// chores' danger rule. The new one goes into the off hand; the worn one stays carried as the spare and goes on when the new one
// breaks (5r). The iron: the iron budget's order (ironBudget.ts ironOrder) puts the iron pickaxe (none of iron or better
// carried: 3) and, with no usable sword, 16i's iron sword (2) before a shield, so their ingots are kept and the new shield takes
// the next one; the reserve's ingots (14s, 16b: they hold back only a spare pickaxe, behind the kit's shields: earlyGear.ts
// sparePickaxePlan, betterSword.ts kitNeeds) do not. Nothing else of the kit or the words changes. lastShieldKnobs.on off
// (LAST_SHIELD=off): the line's (a shield made only when none is left).
//
// 29d (docs/phases/29d.md): the shield's ingot before the iron pickaxe's. z29d (snap-6eb85cfd, a world of its own, vanilla
// perception) carried its last shield alone from 170.2 min, under 21c's mark from 275.44 (108 of 336), with 1 iron ingot (from
// 198.6), 17 oak planks (from 267.4) and 2 crafting tables, a diamond sword and stone pickaxes only (its iron pickaxe broken). The
// quiet moment at 276.20 (no program, health 20, nothing near) made nothing: 21c's order kept the ingot "for the iron_pickaxe (3)"
// (ironBudget.ts ironOrder: no pickaxe of iron or better carried). The shield broke at 291.67 on a fortress bridge, two wither
// skeletons at it; 9.5 s later the bot was knocked from its walls into the lava, 47 blocks down. With none left, 7f's first-shield
// rule (earlyGear.ts shieldPlan) kept the ingot the same way: without an iron pickaxe a shield only from SHIELD_IRON_WITHOUT_PICKAXE.
// The owner's word (2026-12-13, translated): "Yes: when there is no shield left but there is still iron, he may use it. Pickaxes
// can also be made of stone or wood in a pinch." So, narrowly, the iron pickaxe no longer holds the shield's ingot back:
//  1. no shield left (none carried, none in the off hand) after a shield broke in the off hand since the spawn (shield.ts
//     watchShieldBreak, 5r's watch; earlyGear.ts GearView.shieldBroken): the owner's word. The first shield of the early game
//     (none broken yet since the spawn) keeps 7f's rule as it was;
//  2. the last shield worn under 21c's mark: the coordinator's reading of the two words together (21c's "as long as all the
//     resources are there", and the ingot now counts as there).
// 16i's iron sword (no usable sword) keeps its place before the shield in both; the iron pickaxe takes the next ingots as before
// (the budget's order), and the digging goes on with the stone or wooden pickaxes carried or made. shieldIronKnobs.first off
// (SHIELD29D=off): the line's (24b9fab1).

/** A shield's uses (vanilla's durability, 1.21). */
export const SHIELD_USES = 336;

/**
 * The round's switches. `on`: the last shield made again before it breaks (LAST_SHIELD=off: the line). `mark`: the share of its
 * uses under which the last one is made again (a third, 112 uses: in z21g an enderman fight in the forest took a third in a
 * minute, 231.2 to 232.2; the blaze cage and the last fight the last fifth in eight, 306.7 to 314.3).
 */
export const lastShieldKnobs = {
  on: (process.env.LAST_SHIELD ?? "on").trim().toLowerCase() !== "off",
  mark: 1 / 3
};

/**
 * 29d: `first`, the shield's ingot before the iron pickaxe's, with no shield left after one broke in the off hand and with the last
 * one worn under 21c's mark (SHIELD29D=off: the line, 7f's and 21c's order: the iron pickaxe's 3 first).
 */
export const shieldIronKnobs = {
  first: (process.env.SHIELD29D ?? "on").trim().toLowerCase() !== "off"
};

/**
 * The last shield's share of its uses left when it is the only shield (the off hand's or one carried) and worn under the mark
 * (pure), else null. `shieldsLeft`: each shield's share of its uses left (gearViewOf's), none given reads as none worn.
 */
export function lastShieldWorn(shieldsLeft: readonly number[] | undefined, knobs: { on: boolean; mark: number } = lastShieldKnobs): number | null {
  if (!knobs.on || !shieldsLeft || shieldsLeft.length !== 1) return null;
  const left = shieldsLeft[0];
  return left < knobs.mark ? left : null;
}

/** The uses a share of them is, of a shield's (for the words). */
export const shieldUses = (share: number): number => Math.round(share * SHIELD_USES);
