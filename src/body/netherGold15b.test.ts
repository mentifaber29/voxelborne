// Round 15b's second part without a server (docs/phases/15b.md): the owner's word of 2026-12-01 ("He should simply always put on
// the golden helmet in the Nether ... if he is still in the Nether but cannot farm nuggets because he lacks a pickaxe, but could
// still make boots, he makes them so as not to be attacked by piglins"). z15f-s6: 15a's golden boots put its armour at 14,
// under the full kit's 15. The pure half: the step the body takes for the Nether's gold (netherGold.ts helmetStep, goldStep
// with the knob on), whether it is worn (goldDoneOf), the words of the reaction and of the status (earlyGear.ts netherGoldWords),
// and the body's boots giving way once the helmet is on (earlyGear.ts wearPlan, 15a's ownBootsOff, kept).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NETHER_GOLD_FIRST_15B, NETHER_GOLD_RULE_15B, netherGoldWords, wearPlan, type GearView } from "./earlyGear";
import { goldDoneOf, goldLeastOf, goldStep, goldStepWords, helmetStep, netherGoldKnobs, type GoldView } from "./netherGold";
import { ceilingGoldKnobs } from "./ceilingGold";

const NETHER = "the_nether";
/** The full kit worn: an iron helmet, chestplate, leggings and boots (15 points). */
const IRON = { head: "iron_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };

function gv(carried: Record<string, number>, more: Partial<GoldView> = {}): GoldView {
  return { dimension: NETHER, worn: { ...IRON }, carried: { iron_pickaxe: 1, ...carried }, pickaxe: true, ...more };
}
const noPick = (carried: Record<string, number>, more: Partial<GoldView> = {}): GoldView => ({ ...gv(carried, more), carried, pickaxe: false });

test("15b: the helmet is on by default (netherGoldKnobs.helmet; NETHER_GOLD_HELMET=off is 15a's pieces)", () => {
  if (process.env.NETHER_GOLD_HELMET === "off") return;
  assert.equal(netherGoldKnobs.helmet, "on");
  assert.equal(goldLeastOf(), 5);
  assert.equal(goldLeastOf("pieces"), 4);
});

test("15b: 4 gold ingots and a pickaxe (z15f-s6's kind): no golden boots, the ore in sight mined for the nuggets missing; 15a made the boots", () => {
  assert.deepEqual(helmetStep(gv({ gold_ingot: 4 })), { kind: "short", worth: 4 });
  assert.deepEqual(goldStep(gv({ gold_ingot: 4 }), "helmet"), { kind: "short", worth: 4 });
  assert.deepEqual(goldStep(gv({ gold_ingot: 4 }), "pieces"), { kind: "make", item: "golden_boots", slot: "feet", cost: 4, fromNuggets: 0, smelt: 0 });
  assert.equal(goldStepWords({ kind: "short", worth: 4 }, "helmet"), "no golden helmet worn in the Nether (piglins attack anyone wearing no gold), 4 of 5 gold ingots' worth: the nether_gold_ore in sight mined first");
});

test("15b: the helmet's 5 ingots' worth (ingots, nuggets 9 an ingot, raw gold where it can be smelted): made and put on over the iron helmet", () => {
  assert.deepEqual(helmetStep(gv({ gold_ingot: 5 })), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 0, smelt: 0 });
  assert.deepEqual(helmetStep(gv({ gold_ingot: 4, gold_nugget: 9 })), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 1, smelt: 0 });
  assert.deepEqual(helmetStep(gv({ gold_nugget: 47 })), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 5, smelt: 0 });
  assert.deepEqual(helmetStep(gv({ gold_ingot: 4, raw_gold: 2 }, { smeltable: true })), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 0, smelt: 1 });
  // Raw gold with no furnace and coal at hand: not counted.
  assert.deepEqual(helmetStep(gv({ gold_ingot: 4, raw_gold: 2 })), { kind: "short", worth: 4 });
  assert.equal(goldStepWords(helmetStep(gv({ gold_ingot: 4, gold_nugget: 9 }))!, "helmet"), "no golden helmet worn in the Nether (piglins attack anyone wearing no gold): a golden_helmet made of 4 gold_ingot, 9 gold_nugget and put on");
  // No gold at all: short, the ore first.
  assert.deepEqual(helmetStep(gv({})), { kind: "short", worth: 0 });
});

test("15b: a golden helmet carried goes on; golden boots carried do not while a pickaxe is there; a golden helmet worn, or out of the Nether: nothing", () => {
  assert.deepEqual(helmetStep(gv({ golden_helmet: 1, gold_ingot: 9 })), { kind: "wear", item: "golden_helmet", slot: "head" });
  assert.equal(goldStepWords({ kind: "wear", item: "golden_helmet", slot: "head" }, "helmet"), "no golden helmet worn in the Nether (piglins attack anyone wearing no gold): the golden_helmet carried put on");
  assert.deepEqual(helmetStep(gv({ golden_boots: 1, gold_ingot: 2 })), { kind: "short", worth: 2 });
  assert.equal(helmetStep(gv({ gold_ingot: 9 }, { worn: { ...IRON, head: "golden_helmet" } })), null);
  assert.equal(helmetStep(gv({ gold_ingot: 9 }, { dimension: "overworld" })), null);
  assert.equal(helmetStep(gv({ gold_ingot: 9 }, { dimension: "the_end" })), null);
  // A carved pumpkin on the head: no helmet over it (15a's slot rule), nothing to mine for.
  assert.equal(helmetStep(gv({ gold_ingot: 9 }, { worn: { ...IRON, head: "carved_pumpkin" } })), null);
});

test("15b: the boots' one way: no pickaxe for the nuggets, the helmet's worth not carried, 4 ingots' worth: golden boots made (carried ones put on)", () => {
  assert.deepEqual(helmetStep(noPick({ gold_ingot: 4 })), { kind: "make", item: "golden_boots", slot: "feet", cost: 4, fromNuggets: 0, smelt: 0 });
  assert.deepEqual(helmetStep(noPick({ gold_ingot: 3, gold_nugget: 9 })), { kind: "make", item: "golden_boots", slot: "feet", cost: 4, fromNuggets: 1, smelt: 0 });
  assert.deepEqual(helmetStep(noPick({ golden_boots: 1 })), { kind: "wear", item: "golden_boots", slot: "feet" });
  assert.equal(goldStepWords(helmetStep(noPick({ gold_ingot: 4 }))!, "helmet"), "no golden helmet in the Nether and no pickaxe to mine its nuggets: golden_boots made of 4 gold_ingot and put on (piglins leave the bot alone)");
  // The helmet's worth carried: the helmet, pickaxe or not.
  assert.deepEqual(helmetStep(noPick({ gold_ingot: 5 })), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 0, smelt: 0 });
  // Less than 4: nothing to make, short (the watch mines nothing without a pickaxe).
  assert.deepEqual(helmetStep(noPick({ gold_ingot: 3 })), { kind: "short", worth: 3 });
  // The boots worn already (no pickaxe): no second piece; short of the helmet.
  assert.deepEqual(helmetStep(noPick({ gold_ingot: 4 }, { worn: { ...IRON, feet: "golden_boots" } })), { kind: "short", worth: 4 });
  // A pickaxe there again: the helmet as above (short with 4, the ore first), the boots worn or not.
  assert.deepEqual(helmetStep(gv({ gold_ingot: 4 }, { worn: { ...IRON, feet: "golden_boots" } })), { kind: "short", worth: 4 });
  assert.deepEqual(helmetStep(gv({ gold_ingot: 5 }, { worn: { ...IRON, feet: "golden_boots" } })), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 0, smelt: 0 });
  // The pickaxe unknown (a view without it): no boots (only a view that says none makes them).
  assert.deepEqual(helmetStep({ dimension: NETHER, worn: { ...IRON }, carried: { gold_ingot: 4 } }), { kind: "short", worth: 4 });
});

test("15b: the Nether's gold worn by the rule: the golden helmet only (golden boots leave the watch at work); 15a's pieces any golden piece", () => {
  assert.equal(goldDoneOf({ ...IRON, head: "golden_helmet" }, "helmet"), true);
  assert.equal(goldDoneOf({ ...IRON, feet: "golden_boots" }, "helmet"), false);
  assert.equal(goldDoneOf(IRON, "helmet"), false);
  assert.equal(goldDoneOf({ ...IRON, feet: "golden_boots" }, "pieces"), true);
  assert.equal(goldDoneOf(IRON, "pieces"), false);
});

/** The gear view of earlyGear.ts for the words and the wear plan. */
function gearView(worn: GearView["worn"], carried: Record<string, number>, more: Partial<GearView> = {}): GearView {
  return { worn, offHand: "shield", carried, tableNear: false, free: 10, wornLeft: {}, pickaxes: [{ name: "iron_pickaxe", left: 1 }], dimension: NETHER, ...more };
}
const steps = (v: GearView): string[] => wearPlan(v).map((w) => `${w.slot}:${w.item}`);

test("15b: the status's gold words: the helmet's (no boots), and said while golden boots are worn", () => {
  assert.doesNotMatch(NETHER_GOLD_RULE_15B, /boots/);
  assert.doesNotMatch(NETHER_GOLD_FIRST_15B, /boots/);
  assert.match(NETHER_GOLD_RULE_15B, /a golden helmet is always worn in the Nether \(when it breaks the body makes a new one of 5 ingots' worth/);
  // 18g: 15b's words pinned with the ceiling's hint off (ceilingGoldKnobs.hint; ceilingGold18g.test.ts has 18g's).
  ceilingGoldKnobs.hint = "off";
  try {
    const wornOut = gearView({ ...IRON, head: "golden_helmet" }, { gold_ingot: 2 }, { wornLeft: { head: 0.05 } });
    assert.equal(netherGoldWords(wornOut), `A new golden helmet in the Nether (2 gold_ingot, 0 gold_nugget carried): ${NETHER_GOLD_RULE_15B}.`);
    const short = `No golden helmet in the Nether (piglins attack anyone wearing no gold: keep away from them until it is on; 3 gold_ingot, 0 gold_nugget carried, 3 of 5 ingots' worth): ${NETHER_GOLD_FIRST_15B}.`;
    assert.equal(netherGoldWords(gearView(IRON, { gold_ingot: 3 })), short);
    // The boots' one way worn: the helmet still wanted, said (15a said nothing).
    assert.equal(netherGoldWords(gearView({ ...IRON, feet: "golden_boots" }, { gold_ingot: 3, iron_boots: 1 })), short);
    // A golden helmet carried: the body puts it on, nothing said.
    assert.equal(netherGoldWords(gearView(IRON, { golden_helmet: 1 })), null);
  } finally {
    ceilingGoldKnobs.hint = "on";
  }
});

test("15b: the body's boots of the one way give way to the iron ones carried once the golden helmet is on (15a's rule, kept)", () => {
  const boots = { ...IRON, feet: "golden_boots" };
  assert.deepEqual(steps(gearView(boots, { iron_boots: 1 }, { goldFeetOwn: true })), []);
  assert.deepEqual(steps(gearView({ ...boots, head: "golden_helmet" }, { iron_boots: 1, iron_helmet: 1 }, { goldFeetOwn: true })), ["feet:iron_boots"]);
});
