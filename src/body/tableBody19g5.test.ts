// Round 19g5 (docs/phases/19g5.md, tableKit.ts body): the owner's word on 19g4's open point 3 (2026-12-04, his question
// 77): only the program's crafts fetched a table a cut left before they made one; the body's own crafts (the bed, the early gear's
// tiers, the gold pieces, the furnace, the boat and the like) fetch it first too, by 19g2's fetch and its rules (within 16, a short
// way, 7x's danger rule), before they make one of the reserve; in danger the make goes on (19g3's question 1), and never for the
// air's door or another emergency's craft (life first).
// The pure parts: which craft fetches first and in which reaction (tableFetchAtCraft), the fetch run inside the reaction that
// crafts (fetchLeftTableWhy's `own`), the emergencies' crafts (craftForLife). The server test is tableBody19g5.itest.ts.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { fetchLeftTableWhy, leftTablesOf, noteLeftByCut } from "./crafting";
import { setReacting } from "./reacting";
import { tableFetchAtCraft, tableKitKnobs } from "./tableKit";

const ON = { craft: true, body: true };
const at = (item: string, reacting: string | null, more: { program?: boolean; lifeFirst?: boolean } = {}): { item: string; program: boolean; lifeFirst: boolean; reacting: string | null } => ({ item, program: more.program === true, lifeFirst: more.lifeFirst === true, reacting });

test("19g5 body: the body's own crafts that would make a table fetch a table a cut left first, in the reaction that runs them", () => {
  assert.equal(tableKitKnobs.body, true, "on by default");
  // The callers whose craft goes through crafting.ts craftWith's make (none carried, none at hand or a short walk off):
  const cases: Array<[string, string, string | null]> = [
    ["the early gear's first shield", "shield", "early_gear"],
    ["the early gear's spare pickaxe", "stone_pickaxe", "early_gear"],
    ["the early gear's golden helmet", "golden_helmet", "early_gear"],
    ["the bed (nightBed.ts, a table near but beyond the craft's walk)", "white_bed", "sleep"],
    ["the Nether gold watch's piece (netherGold.ts)", "golden_helmet", "nether_gold"],
    ["the Nether gold watch's ingots of nuggets", "gold_ingot", "nether_gold"],
    ["the cook's furnace (cook.ts, a table near)", "furnace", "cook"],
    ["the better sword (betterSword.ts)", "iron_sword", "better_sword"],
    ["the axe's sword (rearm.ts makeAxeSword)", "stone_sword", "make_sword"],
    ["the Nether stew's bowl (netherFoodWatch.ts)", "bowl", "nether_food"]
  ];
  for (const [what, item, reacting] of cases) {
    assert.deepEqual(tableFetchAtCraft(at(item, reacting), ON), { when: `before the body's ${item} craft in ${reacting} makes a new one`, own: reacting }, what);
  }
  // Inside a program's call (no reaction steers): mc.smelt's furnace, the boat before goTo's sea, the 9f pickaxe before a dig,
  // the cast's pickaxe, the hunt's sword, the bread of mc.gatherFood.
  for (const item of ["furnace", "oak_boat", "stone_pickaxe", "stone_sword", "bread"]) {
    assert.deepEqual(tableFetchAtCraft(at(item, null), ON), { when: `before the body's ${item} craft makes a new one` }, item);
  }
});

test("19g5 body: the program's craft keeps 19g4's fetch and words; the line (body off) leaves the body's crafts as they were", () => {
  assert.deepEqual(tableFetchAtCraft(at("stone_pickaxe", null, { program: true }), ON), { when: 'before mc.craft("stone_pickaxe") makes a new one' });
  assert.deepEqual(tableFetchAtCraft(at("stone_pickaxe", null, { program: true }), { craft: true, body: false }), { when: 'before mc.craft("stone_pickaxe") makes a new one' }, "19g4's own knob");
  assert.equal(tableFetchAtCraft(at("stone_pickaxe", null, { program: true }), { craft: false, body: true }), null, "19g4 off");
  assert.equal(tableFetchAtCraft(at("shield", "early_gear"), { craft: true, body: false }), null, "the line: the body's craft makes one at once");
  assert.equal(tableFetchAtCraft(at("furnace", null), { craft: false, body: false }), null, "TABLE_KIT=line");
});

test("19g5 body: never for an emergency's craft (life first): the air's door, the arm-up's sword, the defend's rearm", () => {
  for (const [item, reacting] of [["oak_door", "surface"], ["oak_door", null], ["stone_sword", "arm_up"], ["wooden_sword", "arm_up"], ["iron_sword", "defend"]] as Array<[string, string | null]>) {
    assert.equal(tableFetchAtCraft(at(item, reacting, { lifeFirst: true }), ON), null, `${item} in ${reacting}`);
  }
});

test("19g5 body: the emergencies craft through craftForLife (doorAir.ts's door, armUp.ts's sword), and no other body module does", () => {
  const dir = __dirname;
  const uses = new Map<string, string[]>();
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".ts") || f.endsWith(".test.ts") || f.endsWith(".itest.ts") || f === "crafting.ts") continue;
    const lines = fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter((l) => /\bcraftForLife\(ctx/.test(l) && !/^\s*(import|\/\/|\*)/.test(l));
    if (lines.length > 0) uses.set(f, lines.map((l) => l.trim()));
  }
  assert.deepEqual([...uses.keys()].sort(), ["armUp.ts", "doorAir.ts"]);
  assert.deepEqual(uses.get("armUp.ts"), ["await craftForLife(ctx, plan.sword, 1);"]);
  assert.deepEqual(uses.get("doorAir.ts"), ["const made = await craftForLife(ctx, plan.door, 1);"]);
  // The one fetch before a make in craftWith asks tableFetchAtCraft (the program's and the body's alike).
  const crafting = fs.readFileSync(path.join(dir, "crafting.ts"), "utf8");
  assert.equal(crafting.split("\n").filter((l) => /await fetchLeftTableWhy\(ctx, fetchFirst\.when/.test(l)).length, 1);
  assert.equal(crafting.split("\n").filter((l) => /fetchLeftTableWhy\(ctx, `before mc\.craft/.test(l)).length, 0, "19g4's own fetch line folded into it");
  assert.match(crafting, /tableFetchAtCraft\(\{ item: item\.name, program: options\.program === true, lifeFirst: options\.lifeFirst === true, reacting: reactingOf\(bot\) \}\)/);
});

/** A bot and context (no way, no dig: those need a server): the table standing, the inventory's slots, riding when asked. */
function fakeBot(opts: { riding?: boolean } = {}) {
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  const bot = {
    game: { dimension: "minecraft:overworld" },
    entity: { position: new Vec3(8195.5, 200, 8208.5) },
    blockAt: () => ({ name: "crafting_table" }),
    inventory: { slots, items: () => slots.filter((s) => s !== null) },
    ...(opts.riding ? { vehicle: {} } : {})
  };
  const ctx = { bot, signal: new AbortController().signal, hand: undefined, activity: { fighting: false }, report: () => undefined } as unknown as ActionContext;
  return { bot, ctx };
}

test("19g5 body: the fetch runs inside the reaction that crafts (own), and still holds while another reaction steers", async () => {
  // Riding stops the fetch right after the reaction's rule: it shows which side of that rule the fetch is on.
  const { bot, ctx } = fakeBot({ riding: true });
  noteLeftByCut(bot as never, { x: 8207, y: 200, z: 8208 }, "overworld");
  setReacting(bot as never, "sleep");
  try {
    assert.equal((await fetchLeftTableWhy(ctx, "before the body's white_bed craft in sleep makes a new one", { knob: true, own: "sleep" })).why, "riding", "the bed's own reaction: on to the fetch's other rules");
    assert.equal((await fetchLeftTableWhy(ctx, 'before mc.craft("white_bed") makes a new one', { knob: true })).why, "a reaction steers the bot (sleep)", "a program's craft while a reaction steers: none");
    assert.equal((await fetchLeftTableWhy(ctx, "before the body's shield craft in early_gear makes a new one", { knob: true, own: "early_gear" })).why, "a reaction steers the bot (sleep)", "another reaction's");
  } finally {
    setReacting(bot as never, null);
  }
  assert.equal(leftTablesOf(bot as never).length, 1, "the note kept");
});
