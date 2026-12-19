// Round 15a, a gold piece always worn in the Nether (the owner's word, 2026-11-30: "he should always wear a gold piece when he
// goes into the Nether; he may enter without one, but then he crafts a piece at once from nuggets and his remaining gold
// ingots, right after the entry"), without a server: the pure choice of the piece (netherGold.ts goldStep), the watch's gate
// (goldWatchGate), the body's own golden boots giving way to iron (earlyGear.ts wearPlan) and the status's gold words
// (netherGoldWords). z14i-s6 (434.0 min, "slain by Hoglin" after two piglins' blows): back into the Nether at 421.9 with 4 gold
// ingots, no nuggets, a leather helmet and no gold piece; nothing made the boots its 4 ingots make.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NETHER_GOLD_FIRST, NETHER_GOLD_FIRST_15A, NETHER_GOLD_RULE, NETHER_GOLD_RULE_15A, netherGoldWords, wearPlan, type GearView } from "./earlyGear";
import { GOLD_CUTTABLE, GOLD_PIECES, goldStep, goldStepWords, goldWatchGate, goldWornOf, goldWorthOf, netherGoldKnobs, type GoldView, type GoldWatchState } from "./netherGold";

// 15b: these pin 15a's pieces (the helmet of 5, else the boots of 4) and its words; the owner's word of 2026-12-01 (the golden
// helmet, boots only with no pickaxe) is netherGold15b.test.ts's.
netherGoldKnobs.helmet = "off";

/** z14i-s6 at 421.92 min, the arrival: the leather helmet, iron chestplate, leggings and boots worn; what it carried (trace's state, worn left out). */
const Z14I_WORN = { head: "leather_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const Z14I_CARRIED: Record<string, number> = {
  iron_boots: 1, dark_oak_planks: 6, gold_ingot: 4, spruce_door: 3, crimson_fungus: 1, feather: 23, flint_and_steel: 1, weeping_vines: 6, brown_mushroom: 3,
  dark_oak_boat: 2, rotten_flesh: 13, stick: 6, ender_pearl: 11, blaze_rod: 8, crimson_planks: 1, arrow: 13, magma_cream: 1, shield: 2, cooked_porkchop: 12,
  bone: 12, coal: 23, raw_copper: 5, leather: 8, clay_ball: 92, flint: 4, water_bucket: 1, iron_ingot: 1, iron_pickaxe: 1, diamond_sword: 1, cooked_chicken: 6,
  furnace: 1, dark_oak_log: 12, magma_block: 1
};
const NETHER = "the_nether";

function gv(carried: Record<string, number>, more: Partial<GoldView> = {}): GoldView {
  return { dimension: NETHER, worn: { ...Z14I_WORN }, carried, ...more };
}

test("15a: z14i-s6's arrival (4 gold ingots, no nuggets, a leather helmet): golden boots of the 4 ingots, put on", () => {
  assert.deepEqual(goldStep(gv(Z14I_CARRIED)), { kind: "make", item: "golden_boots", slot: "feet", cost: 4, fromNuggets: 0, smelt: 0 });
  assert.equal(goldStepWords(goldStep(gv(Z14I_CARRIED))!), "no gold worn in the Nether (piglins attack): golden_boots made of 4 gold_ingot and put on");
  // The same in the overworld (the way back home, the stay before): nothing (only the Nether wants gold).
  assert.equal(goldStep(gv(Z14I_CARRIED, { dimension: "overworld" })), null);
  assert.equal(goldStep(gv(Z14I_CARRIED, { dimension: "the_end" })), null);
});

test("15a: the piece by the gold: the helmet with 5 ingots' worth (the owner's slot), else the boots with 4, never the leggings or the chestplate", () => {
  const step = (carried: Record<string, number>, more: Partial<GoldView> = {}) => goldStep(gv(carried, more));
  assert.deepEqual(step({ gold_ingot: 5 }), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 0, smelt: 0 });
  // The nuggets make up the ingots short (9 each), as few as the piece needs.
  assert.deepEqual(step({ gold_ingot: 4, gold_nugget: 9 }), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 1, smelt: 0 });
  assert.deepEqual(step({ gold_nugget: 45 }), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 5, smelt: 0 });
  assert.deepEqual(step({ gold_ingot: 1, gold_nugget: 30 }), { kind: "make", item: "golden_boots", slot: "feet", cost: 4, fromNuggets: 3, smelt: 0 });
  assert.deepEqual(step({ gold_ingot: 2, gold_nugget: 26 }), { kind: "make", item: "golden_boots", slot: "feet", cost: 4, fromNuggets: 2, smelt: 0 });
  // Plenty of gold: still the helmet (5), never the chestplate (8) or the leggings (7).
  assert.deepEqual(step({ gold_ingot: 20, gold_nugget: 50 }), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 0, smelt: 0 });
  assert.deepEqual(GOLD_PIECES.map((p) => [p.item, p.ingots]), [["golden_helmet", 5], ["golden_boots", 4]]);
  // Short: under 4 ingots' worth (3 and 8 nuggets: 3).
  assert.deepEqual(step({ gold_ingot: 3, gold_nugget: 8 }), { kind: "short", worth: 3 });
  assert.deepEqual(step({}), { kind: "short", worth: 0 });
  // Raw gold counts only where it can be smelted (a furnace and coal at hand): then smelted for what the ingots and nuggets lack.
  assert.deepEqual(step({ gold_ingot: 3, raw_gold: 1 }), { kind: "short", worth: 3 });
  assert.deepEqual(step({ gold_ingot: 3, raw_gold: 1 }, { smeltable: true }), { kind: "make", item: "golden_boots", slot: "feet", cost: 4, fromNuggets: 0, smelt: 1 });
  assert.deepEqual(step({ gold_ingot: 1, gold_nugget: 18, raw_gold: 4 }, { smeltable: true }), { kind: "make", item: "golden_helmet", slot: "head", cost: 5, fromNuggets: 2, smelt: 2 });
  assert.equal(goldWorthOf({ gold_ingot: 1, gold_nugget: 18, raw_gold: 4 }), 3);
  assert.equal(goldWorthOf({ gold_ingot: 1, gold_nugget: 18, raw_gold: 4 }, true), 7);
  // Never over what is no helmet (a carved pumpkin): the boots.
  assert.deepEqual(step({ gold_ingot: 5 }, { worn: { ...Z14I_WORN, head: "carved_pumpkin" } }), { kind: "make", item: "golden_boots", slot: "feet", cost: 4, fromNuggets: 0, smelt: 0 });
  assert.equal(goldStepWords(step({ gold_ingot: 4, gold_nugget: 9 })!), "no gold worn in the Nether (piglins attack): a golden_helmet made of 4 gold_ingot, 9 gold_nugget and put on");
  assert.match(goldStepWords(step({ gold_ingot: 3 })!), /3 of 4 gold ingots' worth: the nether_gold_ore in sight mined first$/);
});

test("15a: a golden piece carried goes on first (the helmet, then the boots, items.ts's order); any gold worn: nothing", () => {
  assert.deepEqual(goldStep(gv({ ...Z14I_CARRIED, golden_boots: 1 })), { kind: "wear", item: "golden_boots", slot: "feet" });
  assert.deepEqual(goldStep(gv({ golden_boots: 1, golden_helmet: 1, gold_ingot: 9 })), { kind: "wear", item: "golden_helmet", slot: "head" });
  assert.deepEqual(goldStep(gv({ golden_chestplate: 1 })), { kind: "wear", item: "golden_chestplate", slot: "torso" });
  for (const slot of ["head", "torso", "legs", "feet"] as const) {
    const worn = { ...Z14I_WORN, [slot]: `golden_${{ head: "helmet", torso: "chestplate", legs: "leggings", feet: "boots" }[slot]}` };
    assert.equal(goldStep(gv({ gold_ingot: 9 }, { worn })), null, slot);
    assert.match(goldWornOf(worn) ?? "", /^golden_/);
  }
  assert.equal(goldWornOf(Z14I_WORN), null);
});

const GATE: GoldWatchState = { mode: "on", dimension: NETHER, goldWorn: false, fighting: false, handLocked: false, steady: true, busy: false, calls: [], free: true, ownGold: false, now: 100_000, againAt: 0, cutQuietUntil: 0 };

test("15a: the watch's gate: in the Nether with no gold, between programs; into a walk, a wait or the Nether's long calls; never the model's own gold work", () => {
  assert.deepEqual(goldWatchGate(GATE), { go: true, cut: false });
  assert.deepEqual(goldWatchGate({ ...GATE, mode: "off" }), { go: false, cut: false }, "the line");
  assert.deepEqual(goldWatchGate({ ...GATE, dimension: "overworld" }), { go: false, cut: false });
  assert.deepEqual(goldWatchGate({ ...GATE, goldWorn: true }), { go: false, cut: false });
  for (const k of ["fighting", "handLocked"] as const) assert.equal(goldWatchGate({ ...GATE, [k]: true }).go, false, k);
  assert.equal(goldWatchGate({ ...GATE, steady: false }).go, false);
  assert.equal(goldWatchGate({ ...GATE, againAt: GATE.now + 1 }).go, false, "a failure's wait");
  // A program: cut only into the cuttable calls, the bot free, not the model's gold.
  for (const c of GOLD_CUTTABLE) assert.deepEqual(goldWatchGate({ ...GATE, busy: true, calls: [c] }), { go: true, cut: true }, c);
  assert.deepEqual(goldWatchGate({ ...GATE, busy: true, calls: ["goTo", "wait"] }), { go: true, cut: true });
  for (const c of ["craft", "castPortal", "blazeCage", "mine", "attack", "boatDown"]) assert.equal(goldWatchGate({ ...GATE, busy: true, calls: ["goTo", c] }).go, false, c);
  assert.equal(goldWatchGate({ ...GATE, busy: true, calls: [] }).go, false, "a program between its calls");
  assert.equal(goldWatchGate({ ...GATE, busy: true, calls: ["goTo"], free: false }).go, false, "digging or building for it");
  assert.equal(goldWatchGate({ ...GATE, busy: true, calls: ["collect"], ownGold: true }).go, false, "its own gold work");
  assert.equal(goldWatchGate({ ...GATE, busy: true, calls: ["goTo"], cutQuietUntil: GATE.now + 1 }).go, false, "a cut not again at once");
});

/** The gear view of earlyGear (the quiet moments): the 15a boots worn, iron boots carried. */
function gearView(worn: GearView["worn"], carried: Record<string, number>, more: Partial<GearView> = {}): GearView {
  return { worn, offHand: "shield", carried, tableNear: false, free: 10, wornLeft: {}, pickaxes: [{ name: "iron_pickaxe", left: 1 }], dimension: NETHER, ...more };
}
const steps = (v: GearView): string[] => wearPlan(v).map((w) => `${w.slot}:${w.item}`);

test("15a: the body's own golden boots give way to the iron ones carried once a golden helmet is worn or out of the Nether; the model's stay", () => {
  const boots = { ...Z14I_WORN, feet: "golden_boots" };
  const helmed = { ...boots, head: "golden_helmet" };
  // In the Nether, the boots the only gold: kept.
  assert.deepEqual(steps(gearView(boots, { iron_boots: 2 }, { goldFeetOwn: true })), []);
  // A golden helmet worn: the iron boots back on.
  assert.deepEqual(steps(gearView(helmed, { iron_boots: 2 }, { goldFeetOwn: true })), ["feet:iron_boots"]);
  // Out of the Nether: the iron boots back on; in a portal on the way (the Nether's head rule): kept.
  assert.deepEqual(steps(gearView(boots, { iron_boots: 1 }, { goldFeetOwn: true, dimension: "overworld" })), ["feet:iron_boots"]);
  assert.deepEqual(steps(gearView(boots, { iron_boots: 1 }, { goldFeetOwn: true, dimension: "overworld", inPortal: true })), []);
  // No better boots carried (leather has gold's 1 point): kept.
  assert.deepEqual(steps(gearView(helmed, { leather_boots: 1 }, { goldFeetOwn: true })), []);
  // The model's golden boots (not the body's): 7f's rule, never over a golden piece.
  assert.deepEqual(steps(gearView(helmed, { iron_boots: 1 }, { dimension: "overworld" })), []);
  // The knob off: the line.
  netherGoldKnobs.piece = "off";
  try {
    assert.deepEqual(steps(gearView(helmed, { iron_boots: 1 }, { goldFeetOwn: true })), []);
  } finally {
    netherGoldKnobs.piece = "on";
  }
});

test("15a: the status's gold words: 8r's pearl-hunt exception gone; nothing while another gold piece is worn or carried; the line's with the knob off", () => {
  const view = (worn: GearView["worn"], carried: Record<string, number>, more: Partial<GearView> = {}): GearView => gearView(worn, carried, more);
  const helmetOn = { ...Z14I_WORN, head: "golden_helmet" };
  // 8r: the golden helmet worn out, no spare, under 5 ingots.
  const wornOut = view(helmetOn, { gold_ingot: 2 }, { wornLeft: { head: 0.05 } });
  assert.equal(netherGoldWords(wornOut), `A new golden helmet in the Nether (2 gold_ingot, 0 gold_nugget carried): ${NETHER_GOLD_RULE_15A}.`);
  assert.doesNotMatch(NETHER_GOLD_RULE_15A, /only before the pearl hunt|no new one/);
  assert.match(NETHER_GOLD_RULE_15A, /in the warped forest too: a gold piece is always worn in the Nether/);
  assert.ok(NETHER_GOLD_RULE_15A.length < 320, `short: ${NETHER_GOLD_RULE_15A.length}`);
  // None worn nor carried, too little gold: the first job, without "none in the forest".
  const none = netherGoldWords(view(Z14I_WORN, { gold_ingot: 3 }));
  assert.equal(none, `No golden helmet in the Nether (piglins attack anyone wearing no gold: keep away from them until it is on; 3 gold_ingot, 0 gold_nugget carried, 3 of 5 ingots' worth): ${NETHER_GOLD_FIRST_15A}.`);
  assert.doesNotMatch(NETHER_GOLD_FIRST_15A, /finish them, then back/);
  // The body's golden boots worn (or golden boots carried, which it puts on): nothing said.
  assert.equal(netherGoldWords(view({ ...Z14I_WORN, feet: "golden_boots" }, { iron_boots: 1 })), null);
  assert.equal(netherGoldWords(view(Z14I_WORN, { golden_boots: 1 })), null);
  // The knob off: the line's words.
  netherGoldKnobs.piece = "off";
  try {
    assert.equal(netherGoldWords(wornOut), `A new golden helmet in the Nether (2 gold_ingot, 0 gold_nugget carried): ${NETHER_GOLD_RULE}.`);
    assert.equal(netherGoldWords(view(Z14I_WORN, { gold_ingot: 3 })), `No golden helmet in the Nether (piglins attack anyone wearing no gold: keep away from them until it is on; 3 gold_ingot, 0 gold_nugget carried, 3 of 5 ingots' worth): ${NETHER_GOLD_FIRST}.`);
    assert.match(netherGoldWords(view({ ...Z14I_WORN, feet: "golden_boots" }, {})) ?? "", /^No golden helmet in the Nether \(piglins attack/);
  } finally {
    netherGoldKnobs.piece = "on";
  }
});
