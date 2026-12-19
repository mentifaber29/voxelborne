// The iron reserve's number and knobs (14s, 14s2, 14s3, 16b, iron1; ironBudget.ts has the why and re-exports them). A module of its
// own with no imports, so that netherKit.ts (the Nether's gate, 14s3) reads them without ironBudget.ts's imports, which come
// back round to netherKit.ts (betterSword, crafting, cook) and left its constants uninitialised for netherOut.ts.
/**
 * 14s: the ingots kept for pickaxes made again (the owner's "e.g. 6 iron": two iron pickaxes' heads). Raised to 8 on the
 * owner's word after the round's review (2026-11-30, "yes, a reserve of 8 iron fits"): 8 would also have remade z14c-s3's iron
 * sword when it broke at 187.2 min (two pickaxes and a sword's 2).
 * 16b, the owner's word (2026-12-01: raise the reserve by 2 ingots, so that a new sword can be made): 10 (docs/phases/16b.md).
 * z15g-s9 (233.1 min) went into the Nether with 8 ingots: two iron pickaxes (the body's) and a spare iron sword (the model's,
 * at 168.6) took them; z15b-s2 (221.5 min) with 11: a spare iron pickaxe of the 3 beyond the reserve, then a spare iron sword
 * and two shields (the model's) and an iron pickaxe (the body's). When the second iron sword broke (230.4, 216.4) 0 and 1 were
 * left: arm_up made a wooden sword at once (a blaze at hand), the model then a golden one (z15g-s9) and a stone one (z15b-s2).
 */
export const IRON_RESERVE = 10;
/** 16b: the line's reserve (14s's 8), with ironReserveKnobs.sword off. */
export const IRON_RESERVE_LINE = 8;
/**
 * 14s: the reserve on (the fix); off, the line (no ingot wanted beyond the budget's things). 14s2: `mine`, the reserve mined
 * at the first mining (ironWantFloor); off, the line (stripMine's iron want as the model asked it). 14s3: `gate`, the reserve
 * in hand before the Nether (netherKit.ts netherKitCheck: the way in refused without it); off, the line. 16b: `sword`, the
 * reserve's 2 more for a new iron sword (IRON_RESERVE 10, the gate's words name the sword) and the budget's iron sword made of
 * them beside an iron pickaxe the iron carried does not make (ironBudget.ts ironOrder); off, the line (8, 12x's order).
 */
export const ironReserveKnobs: { reserve: boolean; mine: boolean; gate: boolean; sword: boolean } = { reserve: true, mine: true, gate: true, sword: true };
/**
 * Round iron1 (docs/phases/iron1.md), the owner's word of 2026-12-16 (translated): "yes, reserve before the lava search.
 * Besides, there should then be no gate at the Nether portal any more. He should simply gather the reserves together before
 * that and enter the Nether with what is left. Also, at the start, where he gathers a lot of iron for the first time, simply
 * raise the amount by 4, so that right at the start he has just a bit more. Only if he then has fewer than 10 before the lava
 * search should he top up once more, but then straight through".
 * pc4-04 and pc4-06 (2026-12-16) lit their cast portals at 85.2 and 86.6 min with 0 ingots and were held at 14s3's gate (the
 * reserve's 10) until the two-hour rule stopped them: back up for iron, never in the Nether by 120 min. Three knobs, each the
 * fix when on; IRON1=off gives the line for all three:
 * - `more`: the first mining's want floor IRON1_MORE (4) more while the set's armour is still to make (ironBudget.ts
 *   ironWantFloor, firstMiningMore): 50 raw iron on a fresh start, not 46.
 * - `topUp`: before the lava search, once a bot and before its first way into the Nether, the reserve topped up to
 *   IRON_RESERVE (ingots and raw iron together) by the strip mine's own iron mining when fewer are carried (ironTopUp.ts);
 *   then "straight through": nothing asks for the iron again. iron1b (the owner's word of 2026-12-16): only in an End run
 *   (bowLock.ts isEndRun); an ordinary task never tops up.
 * - `noGate`: no iron at the Nether's gate (ironGateOf 0): the bot goes in with what is left. The rest of the gate stays.
 */
const IRON1_OFF = (process.env.IRON1 ?? "on").trim().toLowerCase() === "off";
export const iron1Knobs: { more: boolean; topUp: boolean; noGate: boolean } = { more: !IRON1_OFF, topUp: !IRON1_OFF, noGate: !IRON1_OFF };
/** iron1: the first mining's iron beyond the kit, the sword and the reserve (the owner's "simply raise the amount by 4"). */
export const IRON1_MORE = 4;
/** 14s: the ingots the reserve keeps now (IRON_RESERVE, 16b: IRON_RESERVE_LINE with the sword's knob off; 0 with the reserve's off). */
export function ironReserveOf(): number {
  if (!ironReserveKnobs.reserve) return 0;
  return ironReserveKnobs.sword ? IRON_RESERVE : IRON_RESERVE_LINE;
}
/**
 * 14s3: the iron the Nether's gate asks for (ironReserveOf; 14s4: iron ingots only), or 0 with the gate's or the reserve's knob off.
 * iron1 (iron1Knobs.noGate): 0, no gate of iron at the portal any more (the reserve is gathered before the lava search instead).
 */
export function ironGateOf(): number {
  return ironReserveKnobs.gate && !iron1Knobs.noGate ? ironReserveOf() : 0;
}
/** 16b: what the reserve's ingots are for, in the gate's and the strip mine's words ("new pickaxes" on the line). */
export function ironReserveFor(): string {
  return ironReserveKnobs.sword ? "new pickaxes and a sword" : "new pickaxes";
}
