// Round 16i (docs/phases/16i.md): the owner's word of 2026-12-01 on round 16b's open points (z15g-s9, z15b-s2: the iron sword
// broken in the Nether). The pure half (no imports: ironBudget.ts reads its knob without rearm.ts's chain, which comes back
// round to it through crafting and cook); rearm.ts acts.
//
// 1. "Sword first": with no usable sword (none, a wooden or a golden one) the quiet moments' iron budget makes the iron
//    sword (2) before the iron pickaxe, the pickaxe after it when the iron covers it; the digging goes on with the stone
//    pickaxe (ironBudget.ts ironOrder). 16b's line: 3 or 4 ingots beside a stone or wooden pickaxe made the iron pickaxe and
//    no sword.
// 2. "sword at once when possible, but not just stand still right by nearby mobs, sprint back briefly, craft a sword
//    quickly and fight on". The defend's sword broken with no other weapon carried and the makings of a sword at hand
//    (armUp.ts armingPlan: iron, else stone of cobblestone, cobbled deepslate or blackstone, else planks; a table near,
//    carried or of planks): the fight broken off, a short sprint back out of the reach of the mobs at hand, the sword made
//    and taken in hand, the fight on (reflexes.ts defend, rearm.ts). 16b's "stay": the defend went on with the bare hand,
//    15 to 18 hits on a blaze, the new sword only after the fight. arm_up within REARM_AFTER_BREAK_MS of a break backs off
//    the same way first (z15b-s2 at 216.53: its wooden sword made with a blaze 1.4 off).
// 3. "if, besides, there is no sword at all or none possible, the next best should be chosen automatically, an axe would
//    be good anyway, and if not, then a pickaxe, until there is a sword again". A weapon broken in a fight: the next best
//    into the hand at once (rearm.ts watchWeaponBreak, as 5r's next shield; combat.ts fightWeapon: chooseWeapon's swords,
//    then axes by their damage, the line's order already; then, with no sword carried nor to be made, the best pickaxe).
//    16b's line: the shield fights went on with the bare hand, mc.attack ended with "no iron_sword in the inventory".
// The owner's answers to the round's two open points (2026-12-01):
// - "Only in the fight under way": the pickaxe stands in for the sword only in the fight whose weapon broke; it never makes
//   the bot count as armed for a new fight (chooseWeapon stays the line's: swords, then axes), and with only a pickaxe a new
//   mob meets the line's choices (the flight, arm_up, the cover). The pickaxe stays for digging (a hit costs it 2 uses).
// - "Yes, make a sword": with an axe carried and the makings of a sword, the sword is made all the same: at once by the
//   rearm when the sword broke in the defend (the axe in hand meanwhile), else in the next quiet moment (rearm.ts
//   axeSwordWanted, the chore make_sword); the axe only bridges until then.

/**
 * 16i: `first`, the iron sword before the iron pickaxe with no usable sword (ironBudget.ts ironOrder); `rearm`, the defend's
 * sword remade at once out of the mobs' reach when no sword is left (an axe carried or not) and the fight on (and arm_up's step
 * back after a break); `nextBest`, the next best weapon into the hand at a break in a fight (an axe, else the pickaxe with no
 * sword to be made); `axeSword`, the sword made in a quiet moment with an axe and no sword carried. Off: the line (16b's tree).
 */
export const swordKnobs: { first: boolean; rearm: boolean; nextBest: boolean; axeSword: boolean } = { first: true, rearm: true, nextBest: true, axeSword: true };

/** A sword worth keeping (stone or better: 5 to 8 damage); a wooden or golden one (4, 59 and 32 uses) is none. */
const USABLE_SWORD = /^(stone|copper|iron|diamond|netherite)_sword$/;

/** 16i: whether a usable sword is carried (pure, on names and counts: the whole inventory). */
export function usableSword(all: Readonly<Record<string, number>>): boolean {
  return Object.keys(all).some((n) => USABLE_SWORD.test(n) && (all[n] ?? 0) > 0);
}

/**
 * 16i: the pickaxes by their damage (netherite 6, diamond 5, iron 4, stone and copper 3, golden and wooden 2), ties by the
 * tier's uses as chooseWeapon's swords and axes go.
 */
export const PICKAXES_BY_DAMAGE: readonly string[] = ["netherite_pickaxe", "diamond_pickaxe", "iron_pickaxe", "stone_pickaxe", "copper_pickaxe", "golden_pickaxe", "wooden_pickaxe"];

/** 16i: the best pickaxe among `carried` names, or null (pure). */
export function bestPickaxe(carried: readonly string[]): string | null {
  return PICKAXES_BY_DAMAGE.find((p) => carried.includes(p)) ?? null;
}

/** The server's entity event for an item broken in the main hand (vanilla's equipment-break event; 48 the off hand: shield.ts). */
export const MAIN_HAND_BREAK_EVENT = 47;
/** The break event and the emptied slot belong together this long (shield.ts's BREAK_PAIR_MS). */
export const HAND_BREAK_PAIR_MS = 2000;

/**
 * 16i: whether the item gone from the held slot broke there (pure): an item with uses (a tool or a weapon), the slot emptied or
 * holding another item, and the break event just before; without the event, the slot emptied and its last use spent (an item
 * with one use left moved away by an equip leaves another item or nothing with no event: only the emptied slot counts). A death
 * empties the inventory too: the caller passes none then.
 */
export function handItemBroke(old: { name?: string; maxDurability?: number; durabilityUsed?: number } | null | undefined, now: { name?: string } | null | undefined, msSinceBreakEvent: number): boolean {
  if (!old?.name || !((old.maxDurability ?? 0) > 0) || now?.name === old.name) return false;
  return msSinceBreakEvent <= HAND_BREAK_PAIR_MS || (!now?.name && (old.durabilityUsed ?? 0) >= (old.maxDurability ?? 0) - 1);
}

/**
 * 16i: the mobs at hand are out of reach this far for the craft: a mob strikes within about 2 to 3 blocks and walks 2.3 to 3.5
 * blocks a second; the table set down, the sticks and the blade take about 1 to 2 s (the drill's). Every known hostile within it
 * is backed off from before the sword is made.
 */
export const REARM_CLEAR = 6;
/** 16i: the back-off's sprint at most this long ("sprint back briefly"). */
export const REARM_RUN_MS = 2000;
/** 16i: arm_up this soon after a weapon broke in the hand backs off first as the defend's rearm does. */
export const REARM_AFTER_BREAK_MS = 10_000;

/** 16i: whether the craft wants the step back first (pure): a mob within REARM_CLEAR. */
export function backOffWanted(distances: readonly number[]): boolean {
  return distances.some((d) => d < REARM_CLEAR);
}

/**
 * 16i: what the defend does when its weapon broke (pure): "rearm", no sword is left and one can be made of what is carried (an
 * axe carried or not: the owner's "Yes, make a sword"; the axe in hand meanwhile): broken off for it; "swap", a sword is left,
 * or none can be made and an axe or a pickaxe is carried (`weapon`, combat.ts fightWeapon): into the hand and on; "bare",
 * nothing (the line's bare hand).
 */
export function atBreak(s: { sword: boolean; weapon: string | null; swordPossible: boolean }): "swap" | "rearm" | "bare" {
  if (!s.sword && s.swordPossible) return "rearm";
  return s.weapon ? "swap" : "bare";
}

/** 16i: whether a sword of any kind is carried (pure, on names). */
export function carriesSword(carried: readonly string[]): boolean {
  return carried.some((n) => n.endsWith("_sword"));
}

/**
 * 16i, "Yes, make a sword": the quiet moment makes a sword (pure): an axe carried, no sword, and one can be made of what is
 * carried (armUp.ts armingPlan's makings).
 */
export function axeSwordWant(carried: readonly string[], swordPossible: boolean): boolean {
  return carried.some((n) => n.endsWith("_axe")) && !carriesSword(carried) && swordPossible;
}
