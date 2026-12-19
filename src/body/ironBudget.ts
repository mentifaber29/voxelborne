// One iron budget for what the body makes of iron by itself (round 7p, the coordinator's word after z1w-s4: the bot
// carried 18 to 21 raw iron from 12.8 min to its death at 27.9, smelted 4 of it, wore no armour the whole run, and was
// shot dead in a cave; z1v-s8 too went into a cave with a shield and no armour). Pure: it reads names and counts only
// (the whole inventory with what is worn and the off hand), so the cook watcher (cook.ts, which smelts the raw iron)
// and the quiet moments (earlyGear.ts, which make the things) read the same budget.
//
// The order, each thing once while it is missing:
//   1. worn iron pieces made again (their cost: earlyGear.ts's renewals, below 20 % of their uses): armour already
//      paid for, about to break (z1o-open-s7 died with its pieces at 5 to 23 %);
//   2. the iron pickaxe (3): the iron's own ore wants a stone one, but gold, diamonds and the way down want iron
//      (7f's order: its first shield keeps the pickaxe's 3);
//   3. the first shield (1): it blocks a blow or an arrow at a time, the cheapest protection there is;
//   4. the iron chestplate (8) and 5. the iron boots (4): 8 armour points, the least the caves wanted from 7p to 9d
//      (no armour to speak of is under 8 points, the shield not counted), for 12 iron; since 9d the caves want full
//      gear (caves.ts caveGear: 18 with the shield's 5), the leggings of 7. too;
//   6. the bucket (3): water at hand against a touch of lava (z1v-s8), filled by the body;
//   7. the iron leggings (7);
//   8. the iron helmet (5), also while a golden helmet is carried or worn (7v, the owner's word of 2026-11-22: outside
//      the Nether the head wears iron, in the Nether gold; earlyGear.ts headStep swaps them). The golden helmet is
//      never smelted nor made into anything: the Nether's head stays golden.
//   9. 12x, an iron sword (2) once all the rest is there (z11t-s4: 163 min with a stone sword and the full set, 36 raw
//      iron carried from 133 min on, none smelted: betterSword.ts makes one of ingots alone, and nothing wanted ingots;
//      no full kit, so the two wither skeletons by the fortress were run from, and the flight was the death). A player
//      takes an iron sword to the Nether; it is plainCrowd.ts's fullKit for the owner's measured fights (two wither
//      skeletons, up to five zombies, two spiders, piglins). Only once nothing before it is missing: no iron of the
//      armour's goes to it, and the order up to the helmet is the same as before.
// The chestplate and the boots before the leggings: they make 8 points with 12 iron (the leggings and the chestplate
// 11 with 15); points for iron the chestplate gives most (0.75 a ingot), the leggings 0.71, the boots 0.5, the helmet
// 0.4. A thing the iron carried (ingots and raw iron together) cannot cover is passed over for the next ones; one it
// covers but the ingots do not yet waits for the smelting (the order kept). A spare pickaxe of iron, a better sword
// and the Nether kit's other iron come out of what is left beyond kitNeeds (betterSword.ts), as before.
//
// 14s, the owner's word (2026-11-30, after z14c-s3), translated: "the fix for the round would probably rather be a base
// reserve of iron that he takes along at the first mining, e.g. 6 iron to take along from which he can craft pickaxes again;
// he has normally always found more iron early on and can then simply take the rest, a little more than before, along."
// z14c-s3 (line d64ef2a1, server 3) carried 15 raw iron and 16 coal from 96.8 min to its death at 259.6 and never had an
// ingot after 99: nothing in the budget wanted one (the set, the shields, the bucket, the iron pickaxe and the sword all
// there). In the Nether its iron and stone pickaxes broke at 130 and 131.5 min, and the raw iron made nothing there: the
// cook watcher smelts in the overworld only (cook.ts), a furnace takes 8 cobblestone or blackstone (none carried after
// 124 min), and a craft takes ingots. So every pickaxe after was of wood (pickaxePlan.ts, 9f), about 13 of them; the 12
// logs went to 1 plank, and back in the overworld at y -55 that plank made no stick: no pickaxe, no sword, the death.
// The reserve: IRON_RESERVE ingots beyond the budget's things, smelted with them (ironToSmelt: the budget's last want, in
// the overworld, from the raw iron carried; none mined for it). Ingots, not raw iron: they make a pickaxe anywhere (the
// Nether has no furnace's stone to count on). Spent as the 9f order spends iron, on the pickaxe when none is left to use:
// pickaxeFirst's (none carried), the budget's (no iron pickaxe carried), the spare rule's when no pickaxe has its uses
// (earlyGear.ts sparePickaxePlan); held back from the spare while one does (ironReserveOf). ironReserveKnobs.reserve off:
// the line.
// 16b, the owner's word (2026-12-01, docs/phases/16b.md): the reserve raised by 2 to 10, so that a new iron sword can be made
// when the sword breaks in the Nether (z15g-s9, z15b-s2: none left for it). The sword is made at once by what makes it today:
// arm_up with a mob at hand (armUp.ts, iron first, any world) and the quiet moments' budget (12x's sword, below: no longer
// kept from it by an iron pickaxe the iron carried does not make). The spare rule holds all 10 back (no spare iron pickaxe
// of the sword's 2). ironReserveKnobs.sword off: the line (8, 12x's order).
// 16i, the owner's "sword first" (2026-12-01, docs/phases/16i.md, swordBreak.ts): with no usable sword carried (none, a
// wooden or a golden one) the iron sword comes first, after the renewals and before the iron pickaxe; with a stone sword or
// better, 12x's and 16b's place for it as before. swordKnobs.first off: the line (16b's order).
// iron1, the owner's word (2026-12-16, docs/phases/iron1.md; ironReserve.ts has it verbatim): the first mining 4 more
// (ironWantFloor's firstMiningMore, while the set's armour is still to make); the reserve topped up once before the lava search
// (ironTopUp.ts); no iron at the Nether's gate (ironGateOf 0). The reserve's other uses here (ironToSmelt, the spare's hold-back
// in earlyGear.ts, roomReserves.ts) are as before. iron1Knobs off (IRON1=off): the line.

import { kitNeeds } from "./betterSword";
import { swordKnobs, usableSword } from "./swordBreak";

export interface IronUse {
  item: string;
  cost: number;
  /** The armour slot of a piece. */
  slot?: "head" | "torso" | "legs" | "feet";
  /** A worn piece made again (its slot's piece replaced). */
  renew?: boolean;
}

const has = (all: Readonly<Record<string, number>>, re: RegExp): boolean => Object.keys(all).some((n) => re.test(n) && (all[n] ?? 0) > 0);

/** The things still missing, in the budget's order; `renew`: worn iron pieces to make again (earlyGear.ts's). */
export function ironOrder(all: Readonly<Record<string, number>>, renew: readonly IronUse[] = []): IronUse[] {
  const out: IronUse[] = [...renew];
  // 16i, the owner's "sword first" (swordBreak.ts swordKnobs.first, docs/phases/16i.md): with no usable sword (none, a
  // wooden or a golden one) the iron sword before the iron pickaxe, the pickaxe after it when the iron covers it; the digging
  // goes on with the stone pickaxe. 16b's line: 3 or 4 ingots beside a stone or wooden pickaxe made the pickaxe and no sword.
  if (swordKnobs.first && !usableSword(all)) out.push({ item: "iron_sword", cost: 2 });
  if (!has(all, /^(iron|diamond|netherite)_pickaxe$/)) out.push({ item: "iron_pickaxe", cost: 3 });
  if ((all.shield ?? 0) === 0) out.push({ item: "shield", cost: 1 });
  if (!has(all, /^(iron|diamond|netherite)_chestplate$/)) out.push({ item: "iron_chestplate", cost: 8, slot: "torso" });
  if (!has(all, /^(iron|diamond|netherite)_boots$/)) out.push({ item: "iron_boots", cost: 4, slot: "feet" });
  if (!has(all, /^(bucket|water_bucket|lava_bucket)$/)) out.push({ item: "bucket", cost: 3 });
  if (!has(all, /^(iron|diamond|netherite)_leggings$/)) out.push({ item: "iron_leggings", cost: 7, slot: "legs" });
  // 7v: a golden helmet is no iron one: it is the Nether's, the iron helmet the head's everywhere else.
  if (!has(all, /^(iron|diamond|netherite)_helmet$|^turtle_helmet$/)) out.push({ item: "iron_helmet", cost: 5, slot: "head" });
  // 12x: the iron sword last, and only with nothing before it missing (not passed over to: the armour's iron is the armour's).
  // 16b (ironReserveKnobs.sword): nor kept from it by the iron pickaxe alone. The pickaxe stays first and takes its 3 when the
  // iron carried covers them (the pickaxes' share first); the sword's 2 then, or alone when the iron does not cover a pickaxe.
  // z15g-s9 carried a wooden pickaxe and 1 shield when its iron sword broke at 230.4: the line's quiet moments make an iron
  // sword there only with 5 ingots (the pickaxe, then the sword); 7a's better sword with 8 (the kit's 3 shields and pickaxe).
  const swordMay = out.length === 0 || (ironReserveKnobs.sword && out.every((u) => u.item === "iron_pickaxe"));
  if (swordMay && !has(all, /^(iron|diamond|netherite)_sword$/) && !out.some((u) => u.item === "iron_sword")) out.push({ item: "iron_sword", cost: 2 });
  return out;
}

export interface IronBudget {
  /** The things the ingots carried make now, in order (up to the first one the ingots do not cover yet). */
  now: IronUse[];
  /** The ingots those take. */
  spent: number;
  /** The ingots all the things the iron carried covers want (made now or after the smelting). */
  wanted: number;
  /** The things it covers, in order. */
  covered: IronUse[];
}

/** The budget over `ingots` carried and `raw` iron still to smelt (pure). */
export function ironBudget(all: Readonly<Record<string, number>>, renew: readonly IronUse[] = []): IronBudget {
  const ingots = all.iron_ingot ?? 0;
  let avail = ingots + (all.raw_iron ?? 0);
  let have = ingots;
  let waiting = false;
  const now: IronUse[] = [];
  const covered: IronUse[] = [];
  let wanted = 0;
  for (const use of ironOrder(all, renew)) {
    if (avail < use.cost) continue;
    avail -= use.cost;
    wanted += use.cost;
    covered.push(use);
    if (!waiting && have >= use.cost) {
      now.push(use);
      have -= use.cost;
    } else waiting = true;
  }
  return { now, spent: ingots - have, wanted, covered };
}

// 14s3: the reserve's number and knobs live in ironReserve.ts (no imports: netherKit.ts reads them without the budget's
// chain of imports, which comes back to netherKit through cook.ts); re-exported here as before.
export { IRON1_MORE, IRON_RESERVE, IRON_RESERVE_LINE, iron1Knobs, ironGateOf, ironReserveFor, ironReserveKnobs, ironReserveOf } from "./ironReserve";
import { IRON1_MORE, iron1Knobs, ironReserveKnobs, ironReserveOf } from "./ironReserve";

/** A sword of iron or better: the 12x sword's 2 are the kit's till one is carried. */
const IRON_SWORD = /^(iron|diamond|netherite)_sword$/;

/** iron1: the set's four armour pieces, each of iron or better (betterSword.ts kitNeeds counts the same). */
const ARMOUR_OF_THE_SET = ["helmet", "chestplate", "leggings", "boots"].map((kind) => new RegExp(`^(iron|diamond|netherite)_${kind}$`));

/**
 * iron1: a piece of the set's armour (helmet, chestplate, leggings, boots of iron or better, worn or carried) still to make
 * (pure). The armour is the first mining's work (24 of the kit's 34 iron) and is made once a life: what decides that a mining
 * is the first one (a death that took the armour makes the next one a first one again: a respawn is a fresh start).
 */
export function armourToMake(all: Readonly<Record<string, number>>): boolean {
  return ARMOUR_OF_THE_SET.some((re) => !has(all, re));
}

/**
 * iron1, the owner's word (2026-12-16): "Also, at the start, where he gathers a lot of iron for the first time, simply raise
 * the amount by 4".
 * The first mining's floor IRON1_MORE more while the set's armour is still to make (armourToMake); 0 once it is made (the
 * later minings: the reserve and what the kit lacks, as before), or with iron1Knobs.more off (the line).
 */
export function firstMiningMore(all: Readonly<Record<string, number>>): number {
  return iron1Knobs.more && armourToMake(all) ? IRON1_MORE : 0;
}

/**
 * 14s2, the owner's word on 14s (2026-11-30): "a base reserve of iron that he takes along at the first mining, e.g. 6 iron
 * ... he has normally always found more iron early on and can then simply take the rest along, a little more than before"
 * (raised to 8; 16b: 10). 14s smelted it of the raw iron carried only; z14j-s1 (line a1f6ae18) went into the Nether at 100 min with
 * none of it, raw or smelted. So a gathering for iron (mc.stripMine with iron wanted) stops only once the kit's iron and the
 * reserve are in hand: the raw iron it counts at least the kit's iron still to make (betterSword.ts kitNeeds: the armour,
 * the shields to 3, a bucket, a flint and steel, the iron pickaxe), the 12x sword's 2 while no sword of iron or better is
 * carried, and the reserve (ironReserveOf), less the ingots carried (pure, on everything carried and worn). 0 with either knob off.
 * iron1 (firstMiningMore): and 4 more while the set's armour is still to make: a fresh start's 34 + 2 + 10 + 4 = 50.
 */
export function ironWantFloor(all: Readonly<Record<string, number>>): number {
  if (!ironReserveKnobs.mine) return 0;
  const reserve = ironReserveOf();
  if (reserve === 0) return 0;
  const sword = has(all, IRON_SWORD) ? 0 : 2;
  return Math.max(0, kitNeeds({ ...all }).iron + sword + reserve + firstMiningMore(all) - (all.iron_ingot ?? 0));
}

/**
 * The raw iron the body smelts now for the budget (cook.ts): what it wants beyond the ingots carried, at most what is carried.
 * 14s: and the reserve's ingots after the budget's things (ironReserveOf).
 */
export function ironToSmelt(all: Readonly<Record<string, number>>): number {
  const b = ironBudget(all);
  return Math.max(0, Math.min(all.raw_iron ?? 0, b.wanted + ironReserveOf() - (all.iron_ingot ?? 0)));
}
