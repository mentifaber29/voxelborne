// Round 7p, the kept kit (docs/phases/7p.md, section 6; the owner's word of 2026-11-22: a spare pickaxe always
// carried, armour replaced before it breaks), without a server: tools.ts's choice keeps a worn pickaxe back and uses
// one up at a time; earlyGear.ts's spare pickaxe, worn armour made again, and the status's words for what it cannot.
import assert from "node:assert/strict";
import { test } from "node:test";
import { earlyGearPlan, kitWords, renewPlan, sparePickaxePlan, ARMOUR_WORN, type GearView } from "./earlyGear";
import { chooseTool, usesLeftShare, WORN_TOOL } from "./tools";

const BARE = { head: null, torso: null, legs: null, feet: null };
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 10, ...more });
/** The whole kit's names for kitNeeds: what is carried and worn. */
const allOf = (v: GearView): Record<string, number> => {
  const all = { ...v.carried };
  for (const w of Object.values(v.worn)) if (w) all[w] = (all[w] ?? 0) + 1;
  if (v.offHand) all[v.offHand] = (all[v.offHand] ?? 0) + 1;
  return all;
};

// ---- the tool's choice ----

type FakeItem = { name: string; type: number; count: number; maxDurability?: number; durabilityUsed?: number };
const ids: Record<string, number> = { stone_pickaxe: 1, iron_pickaxe: 2, wooden_pickaxe: 3 };
const pick = (name: string, left: number, max = name === "iron_pickaxe" ? 250 : 131): FakeItem => ({ name, type: ids[name], count: 1, maxDurability: max, durabilityUsed: max - left });
function bench(items: FakeItem[]): { bot: never; stone: never; dirt: never } {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  items.forEach((it, i) => (slots[36 + i] = it));
  const bot = { inventory: { slots }, entity: { effects: {} } };
  // Stone: a pickaxe harvests it, every pickaxe of a tier as quick; the hand does not harvest it.
  const speed = (type: number | null): number => (type === 2 ? 0.4 : type === 1 ? 0.6 : type === 3 ? 1.1 : 7.5);
  const stone = { name: "stone", harvestTools: { 1: true, 2: true, 3: true }, canHarvest: (t: number | null) => t !== null, digTime: (t: number | null) => speed(t) * 1000 };
  // Dirt: anything digs it as quick as the hand.
  const dirt = { name: "dirt", harvestTools: undefined, canHarvest: () => true, digTime: () => 750 };
  return { bot: bot as never, stone: stone as never, dirt: dirt as never };
}

test("7p: of two pickaxes as quick, the worn one (under 15 %) is kept back; of two not worn the one with fewer uses left is used up first", () => {
  assert.equal(WORN_TOOL, 0.15);
  // z1o-open-s7's kind of moment: the main at 3 uses, a spare made: the spare digs.
  let b = bench([pick("stone_pickaxe", 3), pick("stone_pickaxe", 131)]);
  assert.equal(usesLeftShare(chooseTool(b.bot, b.stone, false).item), 1);
  // The main at 25 of 131 (19 %), a fresh spare: the main is used (one used up at a time).
  b = bench([pick("stone_pickaxe", 131), pick("stone_pickaxe", 25)]);
  assert.equal(chooseTool(b.bot, b.stone, false).item && (chooseTool(b.bot, b.stone, false).item as unknown as FakeItem).durabilityUsed, 106);
  // Only a worn one: it is used (better than none).
  b = bench([pick("stone_pickaxe", 2)]);
  assert.equal((chooseTool(b.bot, b.stone, false).item as unknown as FakeItem)?.durabilityUsed, 129);
  // The cheap tier still first: a fresh iron pickaxe is kept for what needs it, a worn stone one is not used while a fresh stone one is.
  b = bench([pick("iron_pickaxe", 250), pick("stone_pickaxe", 3), pick("stone_pickaxe", 100)]);
  const c = chooseTool(b.bot, b.stone, false).item as unknown as FakeItem;
  assert.deepEqual([c.name, c.durabilityUsed], ["stone_pickaxe", 31]);
  // Dirt: the hand as before (it does not wear), not the pickaxe with fewest uses left.
  b = bench([pick("stone_pickaxe", 20)]);
  assert.equal(chooseTool(b.bot, b.dirt, false).item, null);
});

// ---- the spare pickaxe ----

test("7p: a spare pickaxe: fewer than two of stone or better not worn, one made of stone (iron only beyond the kit's needs)", () => {
  // z1o-open-s7 at 37 min: one iron pickaxe about to break, cobblestone and sticks carried, a table near: a stone spare.
  const worn = view({ iron_pickaxe: 1, cobblestone: 64, stick: 4, iron_ingot: 2 }, { tableNear: true, pickaxes: [{ name: "iron_pickaxe", left: 0.04 }] });
  assert.deepEqual(sparePickaxePlan(worn, allOf(worn)).plan, { item: "stone_pickaxe", sticks: false });
  // Two not worn: nothing.
  const two = view({ iron_pickaxe: 1, stone_pickaxe: 1, cobblestone: 64 }, { pickaxes: [{ name: "iron_pickaxe", left: 0.9 }, { name: "stone_pickaxe", left: 0.5 }] });
  assert.equal(sparePickaxePlan(two, allOf(two)).plan, null);
  // A wooden one and a worn one count for nothing: one made (the gaps of the run: none at all, 3 cobblestone, planks).
  const none = view({ wooden_pickaxe: 1, cobbled_deepslate: 5, oak_planks: 6 }, { pickaxes: [{ name: "wooden_pickaxe", left: 1 }] });
  assert.deepEqual(sparePickaxePlan(none, allOf(none)).plan, { item: "stone_pickaxe", sticks: true });
  // Sticks of a log when no planks: planks first.
  const logs = view({ stone_pickaxe: 1, cobblestone: 11, oak_log: 2 }, { pickaxes: [{ name: "stone_pickaxe", left: 0.5 }] });
  assert.deepEqual(sparePickaxePlan(logs, allOf(logs)).plan, { item: "stone_pickaxe", sticks: true, planksFrom: { log: "oak_log", planks: "oak_planks" } });
  // Iron beyond what the kit still needs (here the whole Nether kit carried): an iron spare.
  const kit = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 3, water_bucket: 1, bucket: 1, flint_and_steel: 1 };
  const rich = view({ ...kit, iron_pickaxe: 1, iron_ingot: 5, stick: 2, cobblestone: 20 }, { tableNear: true, pickaxes: [{ name: "iron_pickaxe", left: 0.1 }] });
  assert.equal(sparePickaxePlan(rich, allOf(rich)).plan?.item, "iron_pickaxe");
  // The same iron with the kit short (no armour): the iron is the kit's, the spare of stone.
  const short = view({ iron_pickaxe: 1, iron_ingot: 5, stick: 2, cobblestone: 20 }, { tableNear: true, pickaxes: [{ name: "iron_pickaxe", left: 0.1 }] });
  assert.equal(sparePickaxePlan(short, allOf(short)).plan?.item, "stone_pickaxe");
  // Nothing to make it of: the reason.
  const bare = view({ iron_pickaxe: 1, stick: 2 }, { tableNear: true, pickaxes: [{ name: "iron_pickaxe", left: 0.6 }] });
  assert.match(sparePickaxePlan(bare, allOf(bare)).why, /^one pickaxe \(iron_pickaxe, 60 %\), no spare: no 11 cobblestone \(3 and a furnace's 8 kept\)/);
  // A furnace's 8 kept: 10 cobblestone and a pickaxe carried make no spare (cook.ts's furnace first).
  const ten = view({ stone_pickaxe: 1, cobblestone: 10, stick: 2 }, { tableNear: true, pickaxes: [{ name: "stone_pickaxe", left: 0.6 }] });
  assert.equal(sparePickaxePlan(ten, allOf(ten)).plan, null);
});

// ---- worn armour made again ----

test("7p: worn armour (under 20 %) made again of its own material, the golden helmet golden; what it cannot make is short", () => {
  assert.equal(ARMOUR_WORN, 0.2);
  const worn = { ...BARE, head: "iron_helmet", feet: "iron_boots" };
  // A helmet and boots at 3 % and 9 iron ingots, a table near: both.
  const both = renewPlan(view({ iron_ingot: 9 }, { worn, tableNear: true, wornLeft: { head: 0.03, feet: 0.03 } }));
  assert.deepEqual(both.pieces.map((p) => [p.item, p.cost]), [["iron_helmet", 5], ["iron_boots", 4]]);
  assert.deepEqual(both.short, []);
  // 6 ingots: the helmet (5), the boots short (1 of 4 left).
  const six = renewPlan(view({ iron_ingot: 6 }, { worn, tableNear: true, wornLeft: { head: 0.03, feet: 0.03 } }));
  assert.deepEqual(six.pieces.map((p) => p.item), ["iron_helmet"]);
  assert.deepEqual(six.short.map((s) => [s.item, s.need, s.have]), [["iron_boots", 4, 1]]);
  // 25 % left: not yet.
  assert.deepEqual(renewPlan(view({ iron_ingot: 9 }, { worn, tableNear: true, wornLeft: { head: 0.25, feet: 0.25 } })).pieces, []);
  // The golden helmet (the Nether's gate) of gold, not of the iron carried.
  const gold = renewPlan(view({ iron_ingot: 9, gold_ingot: 5 }, { worn: { ...BARE, head: "golden_helmet" }, tableNear: true, wornLeft: { head: 0.14 } }));
  assert.deepEqual(gold.pieces.map((p) => [p.item, p.material]), [["golden_helmet", "gold_ingot"]]);
  const noGold = renewPlan(view({ iron_ingot: 9 }, { worn: { ...BARE, head: "golden_helmet" }, tableNear: true, wornLeft: { head: 0.14 } }));
  assert.deepEqual(noGold.short.map((s) => [s.item, s.material, s.need, s.have]), [["golden_helmet", "gold_ingot", 5, 0]]);
  // Chainmail: no table makes it.
  assert.equal(renewPlan(view({ iron_ingot: 9 }, { worn: { ...BARE, torso: "chainmail_chestplate" }, tableNear: true, wornLeft: { torso: 0.05 } })).short[0].material, null);
  // No table and no wood: short.
  assert.equal(renewPlan(view({ iron_ingot: 9 }, { worn, wornLeft: { head: 0.03 } })).pieces.length, 0);
});

test("7p: the iron in order: the shield (7f's tier, its own moment), then the worn armour, the bucket, the spare pickaxe", () => {
  const v = view(
    // 19g: the kit's crafting table carried (without it, it is the moment's one thing: tableKit.ts).
    { iron_pickaxe: 1, iron_ingot: 10, oak_planks: 12, cobblestone: 30, stick: 4, crafting_table: 1 },
    { worn: { ...BARE, feet: "iron_boots" }, wornLeft: { feet: 0.05 }, tableNear: true, pickaxes: [{ name: "iron_pickaxe", left: 0.5 }] }
  );
  const first = earlyGearPlan(v);
  assert.ok(first.plan, first.why);
  assert.equal(first.plan.shield?.iron, 10);
  assert.deepEqual(first.plan.renew ?? [], [], "the second tier waits for the next moment");
  // The next moment, the shield in the off hand and 9 ingots: the boots (4), the chestplate passed over (5 < 8), the bucket (3).
  const { plan, why } = earlyGearPlan({ ...v, offHand: "shield", carried: { ...v.carried, iron_ingot: 9, oak_planks: 6 } });
  assert.ok(plan, why);
  assert.deepEqual(plan.renew?.map((r) => r.item), ["iron_boots"]);
  assert.deepEqual(plan.bucket, { make: true, fill: null });
  assert.equal(plan.pickaxe?.item, "stone_pickaxe");
  assert.match(why, /the iron_boots worn down to 5 %: a new one made of 4 iron_ingot and put on/);
  assert.match(why, /one pickaxe \(iron_pickaxe, 50 %\), no spare: a stone_pickaxe made/);
  // 6 ingots: the boots 4, 2 left: no bucket this moment.
  const less = earlyGearPlan({ ...v, offHand: "shield", carried: { ...v.carried, iron_ingot: 6 } });
  assert.equal(less.plan?.bucket ?? null, null);
});

test("7p: the status says plainly what is worn, how much is left and what a new one needs, when the body cannot make it", () => {
  const v = view(
    { iron_ingot: 1, raw_iron: 3, iron_pickaxe: 1, stick: 2 },
    { worn: { ...BARE, head: "golden_helmet", feet: "iron_boots" }, wornLeft: { head: 0.14, feet: 0.05 }, tableNear: true, pickaxes: [{ name: "iron_pickaxe", left: 0.3 }] }
  );
  const line = kitWords(v, allOf(v));
  assert.ok(line);
  assert.match(line, /^Kit wearing out \(the body makes these again itself when it can\): /);
  assert.match(line, /golden_helmet 14 % left: a new one needs 5 gold_ingot \(0 carried\)/);
  assert.match(line, /iron_boots 5 % left: a new one needs 4 iron_ingot \(1 carried, smelt raw_iron \(3 carried\)\)/);
  assert.match(line, /one pickaxe \(iron_pickaxe, 30 %\), no spare: no 11 cobblestone .*: a spare needs 3 cobblestone \(or iron ingots\) and 2 sticks at a crafting table/);
  // All kept (or about to be made): no line; before the first stone pickaxe, nothing about pickaxes.
  assert.equal(kitWords(view({ wooden_pickaxe: 1 }, { pickaxes: [{ name: "wooden_pickaxe", left: 1 }] }), {}), null);
  const fine = view({ stone_pickaxe: 2 }, { worn: { ...BARE, head: "iron_helmet" }, wornLeft: { head: 0.9 }, pickaxes: [{ name: "stone_pickaxe", left: 1 }, { name: "stone_pickaxe", left: 0.8 }] });
  assert.equal(kitWords(fine, allOf(fine)), null);
});
