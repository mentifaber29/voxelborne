// Round 9f (docs/phases/9f.md; the owner's word of 2026-11-24): out of pickaxes in the Nether the bot dug by hand; it
// makes one of the best there is first (iron, stone, wood), the spare rule takes wood too, the stone for the next
// pickaxes is kept back from towers and pillars while netherrack does as well. Without a server: the choice of
// material, the dig's question (pickaxeWantedFor) on a bot of the real registry, the status's words, the spare rule,
// the stand-in for the kept stone (pillar and the plugin's scaffolding).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Movements } from "mineflayer-pathfinder";
import { kitWords, sparePickaxePlan, type GearView } from "./earlyGear";
import { keepStoneForPickaxes } from "./nav";
import { PILLAR_BLOCKS } from "./pillar";
import { STONE_KEPT, needsPickaxe, noPickaxeWords, pickaxeNowPlan, pickaxeWantedFor, pickaxeWords, setPickaxeMaking, standInForStone, stoneKept } from "./pickaxePlan";
import { setReacting } from "./reacting";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const loadRegistry = require("prismarine-registry") as (version: string) => Bot["registry"];
// eslint-disable-next-line @typescript-eslint/no-require-imports
const loadBlock = require("prismarine-block") as (registry: Bot["registry"]) => { fromStateId(stateId: number, biome: number): { name: string; harvestTools?: Record<string, boolean> } };
const registry = loadRegistry("1.21.11");
const Block = loadBlock(registry);
const block = (name: string): never => Block.fromStateId(registry.blocksByName[name].defaultState, 0) as never;

/** A bot of the real registry carrying `carried` (no table in the world). */
function fakeBot(carried: Record<string, number>, held: string | null = null): Bot {
  const items = Object.entries(carried).map(([name, count]) => ({ name, count, type: registry.itemsByName[name].id }));
  return { registry, inventory: { items: () => items }, heldItem: held ? { name: held } : null, findBlock: () => null } as unknown as Bot;
}

// z7b-s6's inventories (its state records), from line 055c1fa's run on server 6.
/** 166.44 min: no pickaxe, no stone; 8 acacia and 2 oak logs, a table. */
const AT_166 = { golden_helmet: 1, coal: 16, cooked_porkchop: 20, flint_and_steel: 1, weeping_vines: 1, bucket: 1, bone: 8, water_bucket: 1, feather: 4, netherrack: 270, bow: 1, soul_sand: 2, crimson_fungus: 2, flint: 3, shield: 3, acacia_door: 3, oak_log: 2, acacia_log: 8, brown_wool: 2, crafting_table: 1, acacia_boat: 2, furnace: 2, cooked_chicken: 2, arrow: 10, nether_wart_block: 5, crimson_roots: 2, iron_sword: 1 };
/** 172.71 min: 3 warped stems too. */
const AT_172 = { ...AT_166, warped_stem: 3, netherrack: 262 };
/** 138.76 min: no pickaxe, 56 cobblestone, 5 cobbled deepslate, 1 blackstone, 2 oak planks, 2 tables. */
const AT_138 = { coal: 16, cobbled_deepslate: 5, netherrack: 77, oak_log: 2, acacia_log: 8, oak_planks: 2, crafting_table: 2, cobblestone: 56, blackstone: 1, basalt: 38, gold_ingot: 3, iron_sword: 1 };

test("9f: the material: iron (3 ingots), else stone (3 of one kind of cobblestone, cobbled deepslate, blackstone), else wood", () => {
  const base = { stick: 2, crafting_table: 1 };
  assert.equal(pickaxeNowPlan({ ...base, iron_ingot: 3, cobblestone: 64, oak_log: 4 }).plan?.item, "iron_pickaxe");
  assert.equal(pickaxeNowPlan({ ...base, iron_ingot: 2, cobblestone: 64, oak_log: 4 }).plan?.item, "stone_pickaxe");
  assert.equal(pickaxeNowPlan({ ...base, blackstone: 3 }).plan?.of, "3 blackstone");
  assert.equal(pickaxeNowPlan({ ...base, cobbled_deepslate: 3, cobblestone: 2 }).plan?.of, "3 cobbled_deepslate");
  // 2 + 2 + 2 of three kinds: no 3 of one kind (the data's recipes take one kind), so wood.
  assert.equal(pickaxeNowPlan({ ...base, cobblestone: 2, blackstone: 2, cobbled_deepslate: 2, oak_planks: 3 }).plan?.item, "wooden_pickaxe");
  assert.equal(pickaxeNowPlan({ ...base, oak_log: 1 }).plan?.item, "wooden_pickaxe");
  assert.equal(pickaxeNowPlan({ ...base, warped_stem: 1 }).plan?.of, "3 warped_planks");
  // Nothing at all: none, and why.
  const none = pickaxeNowPlan({ crafting_table: 1, netherrack: 64 });
  assert.equal(none.plan, null);
  assert.match(none.why, /no 2 sticks, nor planks or a log for them; no 3 iron ingots, no 3 cobblestone, cobbled deepslate or blackstone/);
});

test("9f: the wood: crimson and warped first (no boat of them), the sticks of a log when no planks, a table carried or made", () => {
  // z7b-s6 at 166.4: no nether wood yet: acacia (the most), 2 logs cut (the sticks' 2 planks and the head's 3), the table carried.
  const at166 = pickaxeNowPlan(AT_166).plan;
  assert.ok(at166);
  assert.deepEqual([at166.item, at166.of, at166.table], ["wooden_pickaxe", "3 acacia_planks", "carried"]);
  assert.deepEqual(at166.sticks, { cut: { log: "acacia_log", planks: "acacia_planks" } });
  assert.deepEqual(at166.cuts, [{ log: "acacia_log", planks: "acacia_planks", count: 1 }]);
  assert.equal(pickaxeWords(at166), "a wooden_pickaxe of 3 acacia_planks (2 acacia_log cut into planks, 4 sticks made, the crafting table carried set down and taken back)");
  // At 172.7 with warped stems: warped first, the overworld logs (the boats' wood) kept.
  const at172 = pickaxeNowPlan(AT_172).plan;
  assert.equal(at172?.of, "3 warped_planks");
  assert.equal(at172 && pickaxeWords(at172), "a wooden_pickaxe of 3 warped_planks (2 warped_stem cut into planks, 4 sticks made, the crafting table carried set down and taken back)");
  // No table carried: one made of what is left (3 logs: 12 planks for 3 + 2 + 4).
  assert.equal(pickaxeNowPlan({ oak_log: 3 }).plan?.table, "made");
  // 2 logs and no table: 8 planks, 9 wanted: none.
  assert.match(pickaxeNowPlan({ oak_log: 2 }).why, /no crafting table near, none carried, and no wood left for one/);
  assert.equal(pickaxeNowPlan({ oak_log: 2 }, { tableNear: true }).plan?.table, "near");
  // Planks carried: no cut; the sticks of another kind's planks where the head's kind would fall short.
  const planks = pickaxeNowPlan({ oak_planks: 3, birch_planks: 2, crafting_table: 1 }).plan;
  assert.deepEqual([planks?.of, planks?.cuts, planks?.sticks], ["3 oak_planks", [], { cut: null }]);
  // Stone with no wood and no sticks: none (the sticks), so the stone pickaxe needs its sticks.
  assert.match(pickaxeNowPlan({ blackstone: 10, crafting_table: 1 }).why, /^no 2 sticks, nor planks or a log for them$/);
  // z7b-s6 at 138.8 (56 cobblestone, no pickaxe for 4 minutes in a findFortress call): stone, the oak planks' sticks.
  const at138 = pickaxeNowPlan(AT_138).plan;
  assert.equal(at138 && pickaxeWords(at138), "a stone_pickaxe of 3 cobblestone (4 sticks made, the crafting table carried set down and taken back)");
  // The slots the making takes (room asked for when short, 8j): the pickaxe, the sticks, a new stack of planks, a table made.
  assert.deepEqual([at166.slots, at138?.slots, pickaxeNowPlan({ oak_log: 3 }).plan?.slots, pickaxeNowPlan({ iron_ingot: 3, stick: 2, crafting_table: 1 }).plan?.slots], [3, 2, 4, 1]);
});

test("9f: a dig's question: a pickaxe to make for netherrack, blackstone, stone; none for what the hand digs, with one carried, in a reflex or while one is made", () => {
  assert.equal(needsPickaxe(fakeBot({}), block("netherrack")), true);
  assert.equal(needsPickaxe(fakeBot({}), block("blackstone")), true);
  assert.equal(needsPickaxe(fakeBot({}), block("nether_bricks")), true);
  assert.equal(needsPickaxe(fakeBot({}), block("soul_sand")), false);
  assert.equal(needsPickaxe(fakeBot({}), block("dirt")), false);
  const bot = fakeBot(AT_172);
  assert.equal(pickaxeWantedFor(bot, block("netherrack"))?.of, "3 warped_planks");
  assert.equal(pickaxeWantedFor(bot, block("soul_sand")), null);
  assert.equal(pickaxeWantedFor(fakeBot({ ...AT_172, stone_pickaxe: 1 }), block("netherrack")), null);
  assert.equal(pickaxeWantedFor(fakeBot(AT_172, "wooden_pickaxe"), block("netherrack")), null);
  setReacting(bot, "flee");
  assert.equal(pickaxeWantedFor(bot, block("netherrack")), null, "a reflex's walk digs on as before");
  setReacting(bot, null);
  setPickaxeMaking(bot, true);
  assert.equal(pickaxeWantedFor(bot, block("netherrack")), null, "the making's own digs ask nothing");
  setPickaxeMaking(bot, false);
  // Wood for iron ore: a wooden pickaxe would not harvest it: none made, the reason said.
  let why = "";
  assert.equal(pickaxeWantedFor(fakeBot({ oak_log: 3 }), block("iron_ore"), (w) => (why = w)), null);
  assert.match(why, /would not harvest iron_ore/);
  // Nothing at all: none, the reason said.
  assert.equal(pickaxeWantedFor(fakeBot({ netherrack: 64 }), block("netherrack"), (w) => (why = w)), null);
  assert.match(why, /no 2 sticks/);
  // A table at hand counts when none is carried and the wood makes none.
  const near = { ...fakeBot({ oak_log: 2 }), findBlock: () => ({}) } as unknown as Bot;
  assert.equal(pickaxeWantedFor(near, block("netherrack"))?.table, "near");
});

test("9f: the status says when no pickaxe is carried and how the body makes one; none to make: why, but not in the overworld", () => {
  assert.equal(noPickaxeWords({ stone_pickaxe: 1 }), null);
  assert.equal(noPickaxeWords(AT_172, "the_nether"), "No pickaxe carried: before a dig that needs one the body makes a wooden_pickaxe of 3 warped_planks (2 warped_stem cut into planks, 4 sticks made, the crafting table carried set down and taken back).");
  assert.match(noPickaxeWords({ netherrack: 300 }, "the_nether") ?? "", /^No pickaxe carried, and none can be made \(no 2 sticks.*\): a dig that needs one goes by hand, slow and with no drop\. One takes 3 iron ingots, or 3 cobblestone/);
  // A run's start: nothing carried in the overworld, no line.
  assert.equal(noPickaxeWords({}, "overworld"), null);
  // kitWords: the line with no pickaxe (none in the view), not with one.
  const view = (carried: Record<string, number>, pickaxes: GearView["pickaxes"]): GearView => ({ worn: { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, offHand: "shield", carried, tableNear: false, free: 4, wornLeft: {}, pickaxes, dimension: "the_nether" });
  assert.match(kitWords(view(AT_172, []), AT_172) ?? "", /^No pickaxe carried: before a dig that needs one the body makes a wooden_pickaxe of 3 warped_planks/);
  assert.equal(kitWords(view({ ...AT_172, wooden_pickaxe: 1 }, [{ name: "wooden_pickaxe", left: 1 }, { name: "wooden_pickaxe", left: 1 }]), AT_172), null);
});

test("9f: the spare rule takes wood with no stone or iron and no pickaxe to use, outside the overworld", () => {
  const BARE = { head: null, torso: null, legs: null, feet: null };
  const view = (carried: Record<string, number>, pickaxes: Array<{ name: string; left: number }>, dimension = "the_nether"): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 6, pickaxes, dimension });
  // z7b-s6 at 166.4: none: a wooden one, between programs.
  const none = sparePickaxePlan(view(AT_166, []), AT_166);
  assert.equal(none.plan?.item, "wooden_pickaxe");
  assert.deepEqual(none.plan?.wood?.cuts, [{ log: "acacia_log", planks: "acacia_planks", count: 1 }]);
  assert.match(none.why, /^no pickaxe to use, no stone or iron for one: a wooden_pickaxe of 3 acacia_planks/);
  // Only a worn one (under 15 %): the same.
  assert.equal(sparePickaxePlan(view(AT_166, [{ name: "stone_pickaxe", left: 0.05 }]), AT_166).plan?.item, "wooden_pickaxe");
  // The reserve's wood too, with none to use (the reserve is for such a need).
  const few = { crafting_table: 1, oak_log: 2 };
  assert.equal(sparePickaxePlan(view(few, []), few).plan?.item, "wooden_pickaxe");
  // One left to use (a stone one, a wooden one): no wooden spare; the dig makes the next when it breaks (pickaxeFirst.ts).
  assert.equal(sparePickaxePlan(view(AT_166, [{ name: "stone_pickaxe", left: 0.5 }]), AT_166).plan, null);
  assert.equal(sparePickaxePlan(view(AT_166, [{ name: "wooden_pickaxe", left: 0.9 }]), AT_166).plan, null);
  // In the overworld the first pickaxes are the model's: none (7f's quiet moment as it was).
  assert.equal(sparePickaxePlan(view(AT_166, [], "overworld"), AT_166).plan, null);
  // In the End as in the Nether.
  assert.equal(sparePickaxePlan(view(AT_166, [], "the_end"), AT_166).plan?.item, "wooden_pickaxe");
  // Stone comes first still (7p's test: a wooden one counts for nothing there).
  assert.equal(sparePickaxePlan(view({ ...AT_166, blackstone: 3 }, [{ name: "wooden_pickaxe", left: 1 }]), AT_166).plan?.item, "stone_pickaxe");
  // Nothing of wood either: the 7p words, and why not of wood.
  assert.match(sparePickaxePlan(view({ netherrack: 64 }, []), {}).why, /^no pickaxe to use, no spare: no 3 cobblestone \(nor 3 iron ingots beyond the kit's\), nor of wood: no 2 sticks/);
});

test("9f: the stone for the next pickaxes kept from pillars while another of their blocks is carried", () => {
  assert.equal(STONE_KEPT, 11);
  assert.equal(stoneKept({ cobblestone: 11 }), true);
  assert.equal(stoneKept({ cobblestone: 6, blackstone: 6 }), false);
  // z7b-s6 at 143 (20 cobblestone, 100 netherrack): above the reserve: cobblestone as before.
  assert.equal(standInForStone("cobblestone", { cobblestone: 20, netherrack: 100 }, PILLAR_BLOCKS), "cobblestone");
  // Down to 11: netherrack in its stead; no other block: the stone after all.
  assert.equal(standInForStone("cobblestone", { cobblestone: 11, netherrack: 100 }, PILLAR_BLOCKS), "netherrack");
  assert.equal(standInForStone("cobbled_deepslate", { cobbled_deepslate: 5, dirt: 3 }, PILLAR_BLOCKS), "dirt");
  assert.equal(standInForStone("cobblestone", { cobblestone: 5 }, PILLAR_BLOCKS), "cobblestone");
  // Not a stone: as chosen.
  assert.equal(standInForStone("end_stone", { end_stone: 3, cobblestone: 2, netherrack: 9 }, PILLAR_BLOCKS), "end_stone");
});

test("9f: the plugin's towers and bridges place netherrack for the kept stone; the plan's count as before", () => {
  const itemsOf = (carried: Record<string, number>): Array<{ name: string; type: number; count: number }> => Object.entries(carried).map(([name, count]) => ({ name, count, type: registry.itemsByName[name].id }));
  let carried: Record<string, number> = {};
  const bot = { registry, inventory: { items: () => itemsOf(carried) }, version: "1.21.11" } as unknown as Bot;
  const m = new Movements(bot) as Movements & { getScaffoldingItem(): { name: string } | null; countScaffoldingItems(): number; scafoldingBlocks: number[] };
  keepStoneForPickaxes(m);
  carried = { cobblestone: 20, netherrack: 100 };
  assert.equal(m.getScaffoldingItem()?.name, "cobblestone", "above the reserve: as before");
  carried = { cobblestone: 11, netherrack: 100 };
  assert.equal(m.getScaffoldingItem()?.name, "netherrack");
  assert.equal(m.countScaffoldingItems(), 11, "the plan counts the plugin's blocks as before");
  carried = { cobblestone: 11, dirt: 2, netherrack: 100 };
  assert.equal(m.getScaffoldingItem()?.name, "dirt", "the plugin's own order before cobblestone");
  carried = { cobblestone: 5 };
  assert.equal(m.getScaffoldingItem()?.name, "cobblestone", "no other block: the stone after all");
  carried = { netherrack: 100 };
  assert.equal(m.getScaffoldingItem(), null, "no stone: none, as before (netherrack is no block of the plugin's list)");
  // A copy (as bridgingMovements and the reflexes make them) takes the rule with its own list; an empty list gives none.
  const copy = Object.assign(Object.create(Object.getPrototypeOf(m)), m) as typeof m;
  copy.scafoldingBlocks = [];
  carried = { cobblestone: 11, netherrack: 100 };
  assert.equal(copy.getScaffoldingItem(), null);
});
