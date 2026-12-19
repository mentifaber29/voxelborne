// Round 19g4 (docs/phases/19g4.md, tableKit.ts hold, spend, craft): the owner's word on 19g3's questions
// (2026-12-04): with no crafting table carried, the 4 planks' worth stays in the inventory as it is, kept against every other use, "even
// when a model wants to use them"; no table is made of it ahead of time ("he does not craft another table at once, but simply
// leaves the 4 wood as they are"); it becomes a table only when a craft needs one and none is carried, standing near or fetchable.
// The pure parts: the quiet moment's step (a fetch, never a make), the reserve against the other spenders (places, walls, the
// build, mc.smelt), the table made of mixed planks at a craft, the words. The server test is tableKit19g4.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ActionContext } from "./context";
import { placeKept, smeltFuel, tablePlan, tableKeep } from "./crafting";
import { earlyGearPlan, type ArmourSlot, type GearView } from "./earlyGear";
import { ActionError } from "./errors";
import { kitLines } from "./roomChoice";
import { TABLE_KEPT_WORDS, TABLE_RESERVE_WORDS, tableKitKnobs, tableKitStep, tableReserveWords, tableWoodPlaceRefusal, tableWoodSpare, type LeftNear } from "./tableKit";
import { wallBlockOf, wallBlocksIn, wallPlanksFree } from "./wallBlocks";

const SHAFT: LeftNear = { at: { x: 15315, y: 27, z: 7140 }, distance: 1.58 };
const HOLD = { kit: true, quiet: true, hold: true };

test("19g4 hold: the quiet moment makes no table and cuts no log; with none carried it fetches a table a cut left near, any wood or none", () => {
  // No left table: nothing, whatever wood (19g's make of 4 planks, and its cut of a log, gone).
  for (const carried of [{ birch_planks: 20 }, { oak_planks: 2, oak_log: 5 }, { oak_planks: 2, birch_planks: 2 }] as Array<Record<string, number>>) {
    const step = tableKitStep(carried, 10, null, HOLD, true);
    assert.equal(step.plan, null, JSON.stringify(carried));
    assert.match(step.why, /^no crafting table carried, \d+ planks' worth of wood: kept as it is \(a table made of it when a craft needs one\)$/);
  }
  // A left table near: fetched, no make behind it, with 4 planks, 2, none (19g3's question 2: any planks).
  for (const [carried, wood] of [[{ birch_planks: 4, stick: 43 }, 4], [{ birch_planks: 2 }, 2], [{ stick: 43 }, 0]] as const) {
    const step = tableKitStep(carried, 10, SHAFT, HOLD, true);
    assert.deepEqual(step.plan, { cut: null, fetch: SHAFT, make: false });
    assert.equal(step.why, `no crafting table carried, ${wood} planks' worth of wood: the crafting table a cut left standing at (15315, 27, 7140), 2 blocks away, fetched back (the kit's table; no new one made of the wood)`);
  }
  // A table carried: the left one stands (19g2's word); no room: no fetch; the quiet knob off: no fetch either.
  assert.equal(tableKitStep({ birch_planks: 4, crafting_table: 1 }, 10, SHAFT, HOLD, true).plan, null);
  assert.equal(tableKitStep({ birch_planks: 4 }, 0, SHAFT, HOLD, true).plan, null);
  assert.equal(tableKitStep({ birch_planks: 4 }, 10, SHAFT, { ...HOLD, quiet: false }, true).plan, null);
  // The line (hold off): 19g3's fetch first with the make kept, 19g's make with no left table.
  assert.deepEqual(tableKitStep({ birch_planks: 4 }, 10, SHAFT, { kit: true, quiet: true, hold: false }, true).plan, { cut: null, fetch: SHAFT });
  assert.deepEqual(tableKitStep({ birch_planks: 4 }, 10, null, { kit: true, quiet: true, hold: false }, true).plan, { cut: null });
});

const IRON: Record<ArmourSlot, string | null> = { head: "iron_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...IRON }, offHand: "shield", carried, tableNear: false, free: 10, ...more });

test("19g4 hold: the early gear's plan: the fetch alone in its moment; with no left table nothing for the table, the tier's other things go on", () => {
  assert.equal(tableKitKnobs.hold, true, "on by default");
  const two = [{ name: "stone_pickaxe", left: 1 }, { name: "stone_pickaxe", left: 1 }];
  const fetch = earlyGearPlan(view({ stick: 43, cobblestone: 125, stone_pickaxe: 2 }, { leftTable: SHAFT, pickaxes: two }));
  assert.deepEqual(fetch.plan?.table, { cut: null, fetch: SHAFT, make: false });
  assert.match(fetch.why, /^no crafting table carried, 0 planks' worth of wood: the crafting table a cut left standing at \(15315, 27, 7140\)/);
  // z19a-s1's shaft with 4 planks and two pickaxes, no left table (danger, beyond 16): nothing to do.
  assert.equal(earlyGearPlan(view({ birch_planks: 4, stick: 43, cobblestone: 125, stone_pickaxe: 2 }, { leftTable: null, pickaxes: two })).plan, null);
  // A spare pickaxe wanted: planned as before (its craft makes a table then, crafting.ts: a craft that needs one).
  const spare = earlyGearPlan(view({ birch_planks: 8, stick: 4, cobblestone: 125, stone_pickaxe: 1 }, { leftTable: null, pickaxes: two.slice(1) }));
  assert.equal(spare.plan?.table, undefined);
  assert.ok(spare.plan?.pickaxe, spare.why);
});

test("19g4 spend: the wood that may go with no table carried: only what leaves 4 planks' worth; under 4 all of it; a table carried, all", () => {
  assert.equal(tableWoodSpare({ oak_planks: 6 }, "oak_planks", {}, true), 2);
  assert.equal(tableWoodSpare({ oak_planks: 4 }, "oak_planks", {}, true), 0);
  assert.equal(tableWoodSpare({ oak_planks: 3 }, "oak_planks", {}, true), 3, "under 4 planks' worth: nothing to keep (19g)");
  assert.equal(tableWoodSpare({ oak_planks: 4, crafting_table: 1 }, "oak_planks", {}, true), 4);
  assert.equal(tableWoodSpare({ oak_planks: 4 }, "oak_planks", {}, false), 4, "the line");
  // Logs count 4: 2 logs, one may go; planks beside a log go whole.
  assert.equal(tableWoodSpare({ oak_log: 2 }, "oak_log", {}, true), 1);
  assert.equal(tableWoodSpare({ oak_log: 1, oak_planks: 3 }, "oak_planks", {}, true), 3);
  // With an input smelted beside it: 4 logs, 2 smelted, 1 more may burn.
  assert.equal(tableWoodSpare({ oak_log: 4 }, "oak_log", { oak_log: 2 }, true), 1);
  // Not wood: all of it.
  assert.equal(tableWoodSpare({ cobblestone: 64 }, "cobblestone", {}, true), 64);
  assert.equal(tableWoodPlaceRefusal({ oak_planks: 4 }, "oak_planks", true), `no oak_planks to place beyond the wood kept for a crafting table: ${TABLE_KEPT_WORDS}; place another block, or get more wood`);
  assert.equal(tableWoodPlaceRefusal({ oak_planks: 5 }, "oak_planks", true), null);
  assert.equal(tableWoodPlaceRefusal({ oak_planks: 4, crafting_table: 1 }, "oak_planks", true), null);
  assert.equal(tableWoodPlaceRefusal({ cobblestone: 4 }, "cobblestone", true), null);
});

test("19g4 spend: the walls take planks only beyond the table's wood with none carried", () => {
  assert.equal(wallBlockOf([{ name: "oak_planks", count: 4 }, { name: "sand", count: 30 }], true), null, "the 4 are the table's");
  assert.equal(wallBlockOf([{ name: "oak_planks", count: 4 }, { name: "sand", count: 30 }], false), "oak_planks", "the line");
  assert.equal(wallBlockOf([{ name: "oak_planks", count: 4 }, { name: "crafting_table", count: 1 }], true), "oak_planks", "a table carried");
  assert.equal(wallBlockOf([{ name: "oak_planks", count: 4 }, { name: "oak_log", count: 1 }], true), "oak_planks", "a log keeps the table's wood");
  assert.equal(wallBlocksIn([{ name: "oak_planks", count: 10 }, { name: "cobblestone", count: 3 }], true), 3 + 6);
  assert.equal(wallBlocksIn([{ name: "oak_planks", count: 10 }, { name: "cobblestone", count: 3 }], false), 13);
  assert.equal(wallPlanksFree([{ name: "oak_planks", count: 3 }], true), Infinity, "under 4: nothing kept");
  // The walls' order is kept: cobblestone first, the planks last, and they stop at the table's 4.
  const kit = [{ name: "cobblestone", count: 2 }, { name: "oak_planks", count: 7 }];
  const used: string[] = [];
  for (let n = 0; n < 20; n++) {
    const name = wallBlockOf(kit, true);
    if (!name) break;
    used.push(name);
    kit.find((i) => i.name === name)!.count -= 1;
  }
  assert.deepEqual(used, ["cobblestone", "cobblestone", "oak_planks", "oak_planks", "oak_planks"]);
});

test("19g4 spend: mc.smelt burns no wood of the table's 4 planks' worth, nor smelts it into charcoal", () => {
  // 1 raw iron, 4 oak planks the only fuel, no table: no fuel, said why; 5 planks: one burns.
  assert.throws(() => smeltFuel({ raw_iron: 1, oak_planks: 4 }, 1, "raw_iron", undefined, false, true), (e: unknown) => e instanceof ActionError && e.code === "missing_item" && e.message === `no fuel for 1 item(s): carry coal, charcoal, planks or logs (${TABLE_KEPT_WORDS})`);
  assert.deepEqual(smeltFuel({ raw_iron: 1, oak_planks: 5 }, 1, "raw_iron", undefined, false, true), { name: "oak_planks", count: 1 });
  assert.deepEqual(smeltFuel({ raw_iron: 1, oak_planks: 4, crafting_table: 1 }, 1, "raw_iron", undefined, false, true), { name: "oak_planks", count: 1 }, "a table carried");
  assert.deepEqual(smeltFuel({ raw_iron: 1, oak_planks: 4 }, 1, "raw_iron", undefined, false, false), { name: "oak_planks", count: 1 }, "the line");
  assert.deepEqual(smeltFuel({ raw_iron: 1, oak_planks: 4, coal: 1 }, 1, "raw_iron", undefined, false, true), { name: "coal", count: 1 }, "coal untouched");
  // A named wood fuel short of the reserve: how much may burn said.
  assert.throws(() => smeltFuel({ raw_iron: 3, oak_planks: 5 }, 3, "raw_iron", "oak_planks", false, true), (e: unknown) => e instanceof ActionError && e.message === `need 2 oak_planks as fuel, have 1 beyond the wood kept (${TABLE_KEPT_WORDS})`);
  // Logs into charcoal burning logs: 4 logs, 2 smelted, 2 to burn would leave none: kept; 5 logs: they burn.
  assert.throws(() => smeltFuel({ oak_log: 4 }, 2, "oak_log", undefined, false, true), /^ActionError: no fuel/);
  assert.deepEqual(smeltFuel({ oak_log: 5 }, 2, "oak_log", undefined, false, true), { name: "oak_log", count: 2 });
});

test("19g4 craft: a table of the kept wood at a craft: 4 planks of one kind, else of mixed kinds (the knob), else a log", () => {
  const pickaxe = [{ ingredients: { cobblestone: 3, stick: 2 }, yields: 1 }];
  assert.deepEqual(tablePlan({ oak_planks: 4, cobblestone: 3, stick: 2 }, pickaxe, 1, {}, true), { how: "planks", planks: "oak_planks" });
  assert.deepEqual(tablePlan({ oak_planks: 2, birch_planks: 2, cobblestone: 3, stick: 2 }, pickaxe, 1, {}, true), { how: "mixed", spent: { birch_planks: 2, oak_planks: 2 } });
  assert.deepEqual(tablePlan({ oak_planks: 3, birch_planks: 1, spruce_planks: 2, cobblestone: 3, stick: 2 }, pickaxe, 1, {}, true), { how: "mixed", spent: { birch_planks: 1, spruce_planks: 2, oak_planks: 1 } }, "the fewest kinds first");
  assert.equal(tablePlan({ oak_planks: 2, birch_planks: 2, cobblestone: 3, stick: 2 }, pickaxe, 1, {}, false), null, "the line: needs_crafting_table");
  // The craft's own planks stay: a wooden pickaxe of 3 planks and 2 sticks with 2 + 2 planks: no table of them.
  assert.equal(tablePlan({ oak_planks: 2, birch_planks: 2, stick: 2 }, [{ ingredients: { oak_planks: 3, stick: 2 }, yields: 1 }], 1, {}, true), null);
  assert.deepEqual(tablePlan({ oak_log: 1, cobblestone: 3, stick: 2 }, pickaxe, 1, {}, true), { how: "log", log: "oak_log", planks: "oak_planks" });
});

test("19g4 hold: the words: no mc.craft(\"crafting_table\") first; the room's kit line", () => {
  assert.equal(tableReserveWords(false), TABLE_RESERVE_WORDS);
  assert.equal(tableReserveWords(true), "no crafting table is carried, so the last 4 planks' worth of wood is kept as it is to make one when a craft needs a table (the kit's table): get more wood");
  assert.ok(!tableReserveWords(true).includes('mc.craft("crafting_table")'));
  assert.match(kitLines().join("\n"), /A crafting table always carried \(one; the body takes back every one placed\); with none carried, 4 planks' worth of wood kept as it is, made into a table when a craft needs one\./);
});

test("19g4 spend: the program's mc.place and mc.placeNearby of the table's wood refused with none carried; other blocks, a table carried, the line: placed", async () => {
  const ctxOf = (items: Array<{ name: string; count: number }>): ActionContext => {
    const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
    items.forEach((it, i) => (slots[9 + i] = it));
    const bot = { game: { dimension: "minecraft:overworld" }, inventory: { slots, items: () => items } };
    return { bot, signal: new AbortController().signal, report: () => undefined } as unknown as ActionContext;
  };
  const placed = (name: string) => async () => ({ placed: { name, position: { x: 1, y: 2, z: 3 } } });
  await assert.rejects(placeKept(ctxOf([{ name: "oak_planks", count: 4 }]), tableKeep(), "mc.place", "oak_planks", placed("oak_planks")), (e: unknown) => e instanceof ActionError && e.code === "missing_item" && /^no oak_planks to place beyond the wood kept for a crafting table/.test(e.message));
  await assert.rejects(placeKept(ctxOf([{ name: "oak_log", count: 1 }]), undefined, "mc.placeNearby", "minecraft:oak_log", placed("oak_log")), /no oak_log to place/);
  assert.equal((await placeKept(ctxOf([{ name: "oak_planks", count: 5 }]), tableKeep(), "mc.place", "oak_planks", placed("oak_planks"))).placed.name, "oak_planks");
  assert.equal((await placeKept(ctxOf([{ name: "oak_planks", count: 4 }, { name: "crafting_table", count: 1 }]), tableKeep(), "mc.place", "oak_planks", placed("oak_planks"))).placed.name, "oak_planks");
  assert.equal((await placeKept(ctxOf([{ name: "cobblestone", count: 1 }]), tableKeep(), "mc.place", "cobblestone", placed("cobblestone"))).placed.name, "cobblestone");
  const was = tableKitKnobs.spend;
  tableKitKnobs.spend = false;
  try {
    assert.equal((await placeKept(ctxOf([{ name: "oak_planks", count: 4 }]), tableKeep(), "mc.place", "oak_planks", placed("oak_planks"))).placed.name, "oak_planks", "the line");
  } finally {
    tableKitKnobs.spend = was;
  }
});
