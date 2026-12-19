// Round 14d (docs/phases/14d.md): the pure halves of the round, on z13i-s3's kit (df303ec1). The End's kit at the portal (endKit.ts),
// planks of mixed kinds in one grid (mixedPlanks.ts, pickaxePlan.ts), the room's answer asked ahead about a tool that went
// down since (makeRoom.ts aheadStale), the arrows made after the Nether (earlyGear.ts bowPlan).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { bowKitKnobs } from "./bowKit";
import { bowPlan, type GearView } from "./earlyGear";
import { END_BLOCKS_NO_ARROWS, END_PICKAXES, END_PICKAXE_USES, endGateKnobs, endKitNeeds } from "./endKit";
import { aheadStale } from "./makeRoom";
import { mixedPlanksFill, mixedPlanksRecipe } from "./mixedPlanks";
import { LEG_LOGS, judgeLegLogs, logsWorth, type LegLogsWatch } from "./legLogs";
import { pickaxeNowPlan } from "./pickaxePlan";
import { PILLAR_BLOCKS } from "./pillar";
import type { RoomAdvisor, RoomRequest } from "./roomChoice";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const Recipe = require("prismarine-recipe")(mcData).Recipe as { find(id: number, meta: number | null): unknown[] };
/* eslint-enable @typescript-eslint/no-require-imports */

/** z13i-s3 at the End's portal (299.2 min): what it carried in. */
const Z13I_IN = { cobblestone: 64, netherrack: 25, dirt: 18, stone_bricks: 16, gravel: 20, arrow: 4, bow: 1, oak_planks: 1, crimson_planks: 1, warped_planks: 1, crafting_table: 1, cooked_beef: 13, cooked_porkchop: 13 };

test("14d the End's kit at the portal (no barrier): what the body makes before the step in, on z13i-s3's kit: the spare, with no arrow 192 blocks, the uses, not hungry", () => {
  const one = endKitNeeds({ pickaxes: [{ name: "stone_pickaxe", left: 0.99, uses: 130 }], carried: Z13I_IN, arrows: 4, food: 20 });
  // 19k2 (20g): its 4 arrows and a bow are short of the gate's 32, so the kit wants the blocks too (14d's line: none with any arrow).
  assert.deepEqual([one.good, one.pickaxe, one.blocksWanted, one.hungry], [1, true, END_BLOCKS_NO_ARROWS, false], "z13i-s3: one stone pickaxe, a spare to make; 4 arrows: the blocks");
  endGateKnobs.kitArrows = false;
  try {
    assert.equal(endKitNeeds({ pickaxes: [{ name: "stone_pickaxe", left: 0.99, uses: 130 }], carried: Z13I_IN, arrows: 4, food: 20 }).blocksWanted, 0, "14d's line (END_KIT_ARROWS=off): with arrows no blocks");
  } finally {
    endGateKnobs.kitArrows = true;
  }
  const two = endKitNeeds({ pickaxes: [{ name: "stone_pickaxe", left: 0.99, uses: 130 }, { name: "stone_pickaxe", left: 1, uses: 131 }], carried: Z13I_IN, arrows: 4, food: 20 });
  assert.deepEqual([two.good, two.uses, two.pickaxe], [2, 261, false], "its two whole ones at 298 min");
  // A worn one is no spare; a wooden or golden one neither.
  const worn = endKitNeeds({ pickaxes: [{ name: "stone_pickaxe", left: 0.99 }, { name: "stone_pickaxe", left: 0.09 }, { name: "wooden_pickaxe", left: 1 }], carried: Z13I_IN, arrows: 4, food: 20 });
  assert.deepEqual([worn.good, worn.pickaxe], [1, true]);
  // 14d's drill: a spare beside a worn one is not enough (all 10 crystals took about 190 to 220 uses of stone pickaxes).
  const halfWorn = endKitNeeds({ pickaxes: [{ name: "stone_pickaxe", left: 0.5, uses: 65 }, { name: "stone_pickaxe", left: 1, uses: 131 }], carried: Z13I_IN, arrows: 4, food: 20 });
  assert.deepEqual([halfWorn.uses, halfWorn.pickaxe], [196, true]);
  assert.equal(endKitNeeds({ pickaxes: [{ name: "iron_pickaxe", left: 0.5 }, { name: "stone_pickaxe", left: 1 }], carried: Z13I_IN, arrows: 4, food: 20 }).pickaxe, false, "an iron one at half (125) and a stone one");
  // No arrow: the towers' 3 stacks. z13i-s3's 64 + 25 + 18 and (14d) its 16 stone bricks: 123 of 192.
  const noArrows = endKitNeeds({ pickaxes: [], carried: { ...Z13I_IN, arrow: 0 }, arrows: 0, food: 20 });
  assert.deepEqual([noArrows.blocks, noArrows.blocksWanted], [123, END_BLOCKS_NO_ARROWS]);
  // Hungry: under 18 the body eats before the step in.
  assert.equal(endKitNeeds({ pickaxes: [], carried: Z13I_IN, arrows: 4, food: 17 }).hungry, true);
  assert.equal(END_PICKAXES, 2);
  assert.equal(END_PICKAXE_USES, 240);
});

test("14d the stronghold's stone bricks are pillar blocks, after every other kind (z13i-s3's towers counted its 27 as none)", () => {
  for (const name of ["stone_bricks", "cracked_stone_bricks", "mossy_stone_bricks"]) assert.ok(PILLAR_BLOCKS.includes(name), name);
  assert.deepEqual(PILLAR_BLOCKS.slice(-3), ["stone_bricks", "cracked_stone_bricks", "mossy_stone_bricks"]);
});

const ids = (name: string): number => mcData.itemsByName[name].id;
const isPlanks = (id: number): boolean => /_planks$/.test(mcData.items[id]?.name ?? "");
const shapesOf = (item: string): number[][][] => (Recipe.find(ids(item), null) as Array<{ inShape?: Array<Array<{ id: number }>> }>).filter((r) => r.inShape).map((r) => r.inShape!.map((row) => row.map((c) => c.id)));

test("14d mixed planks: the data's one-kind variants of a tagged recipe filled with the kinds carried, the fewest first; none where one kind does, or for a door's one-kind recipe", () => {
  const carried = new Map([[ids("oak_planks"), 1], [ids("crimson_planks"), 1], [ids("warped_planks"), 1]]);
  const sticks = mixedPlanksFill(shapesOf("stick"), isPlanks, carried);
  assert.ok(sticks, "sticks of oak and crimson: z13i-s3's spare's sticks at 298.8");
  assert.equal([...sticks.used.values()].reduce((a, b) => a + b, 0), 2);
  const head = mixedPlanksFill(shapesOf("wooden_pickaxe"), isPlanks, carried);
  assert.ok(head);
  assert.deepEqual([...head.used.values()].sort(), [1, 1, 1], "one plank of each kind in the head");
  assert.equal(head.shape[1][1], ids("stick"), "the sticks' cells as the data has them");
  assert.equal(mixedPlanksFill(shapesOf("stick"), isPlanks, new Map([[ids("oak_planks"), 3]])), null, "one kind does: the variant itself");
  assert.equal(mixedPlanksFill(shapesOf("wooden_pickaxe"), isPlanks, new Map([[ids("oak_planks"), 1], [ids("birch_planks"), 1]])), null, "2 of 3");
  assert.equal(mixedPlanksFill(shapesOf("oak_door"), isPlanks, new Map([[ids("oak_planks"), 3], [ids("birch_planks"), 3]])), null, "a door takes one kind");
  // The fewest first: the 1 warped, then the 3 oak; the 3 spruce left whole.
  const table = mixedPlanksFill(shapesOf("crafting_table"), isPlanks, new Map([[ids("oak_planks"), 3], [ids("warped_planks"), 1], [ids("spruce_planks"), 3]]));
  assert.deepEqual(table && [...table.used.entries()].map(([id, n]) => [mcData.items[id].name, n]).sort(), [["oak_planks", 3], ["warped_planks", 1]]);
});

test("14d mixed planks: the recipe mineflayer crafts by (its shape's cells, its delta), the inventory's grid for sticks, a table for the pickaxe; MIXED_PLANKS=off none", () => {
  const items = [
    { type: ids("oak_planks"), count: 1, name: "oak_planks" },
    { type: ids("crimson_planks"), count: 1, name: "crimson_planks" },
    { type: ids("warped_planks"), count: 1, name: "warped_planks" },
    { type: ids("stick"), count: 2, name: "stick" }
  ];
  const bot = { registry: mcData, inventory: { items: () => items }, recipesAll: (id: number) => Recipe.find(id, null) } as unknown as Bot;
  const stick = mixedPlanksRecipe(bot, ids("stick"), false) as unknown as { inShape: Array<Array<{ id: number }>>; delta: Array<{ id: number; count: number }>; result: { count: number }; requiresTable: boolean };
  assert.ok(stick);
  assert.equal(stick.requiresTable, false);
  assert.equal(stick.result.count, 4);
  assert.deepEqual(stick.inShape.flat().map((c) => mcData.items[c.id].name).sort(), ["crimson_planks", "oak_planks"]);
  assert.deepEqual(stick.delta.filter((d) => d.count < 0).map((d) => [mcData.items[d.id].name, d.count]).sort(), [["crimson_planks", -1], ["oak_planks", -1]].sort());
  assert.equal(mixedPlanksRecipe(bot, ids("wooden_pickaxe"), false), null, "the pickaxe needs a table");
  const pick = mixedPlanksRecipe(bot, ids("wooden_pickaxe"), true) as unknown as { delta: Array<{ id: number; count: number }> };
  assert.deepEqual(pick.delta.filter((d) => d.count < 0).map((d) => [mcData.items[d.id].name, d.count]).sort(), [["crimson_planks", -1], ["oak_planks", -1], ["stick", -2], ["warped_planks", -1]]);
  process.env.MIXED_PLANKS = "off";
  try {
    assert.equal(mixedPlanksRecipe(bot, ids("stick"), false), null);
  } finally {
    delete process.env.MIXED_PLANKS;
  }
});

test("14d the pickaxe plan: a wooden head of mixed planks where no kind has 3; z13i-s3's End (1 + 1 + 1, no stick) still none", () => {
  const mixed = pickaxeNowPlan({ oak_planks: 2, crimson_planks: 2, warped_planks: 1, crafting_table: 1 }).plan;
  assert.deepEqual([mixed?.item, mixed?.of, mixed?.sticks], ["wooden_pickaxe", "3 planks of mixed kinds", { cut: null }]);
  assert.equal(pickaxeNowPlan({ oak_planks: 1, crimson_planks: 1, warped_planks: 1, stick: 2, crafting_table: 1 }).plan?.of, "3 planks of mixed kinds");
  const end = pickaxeNowPlan({ oak_planks: 1, crimson_planks: 1, warped_planks: 1, crafting_table: 1 });
  assert.equal(end.plan, null, "3 planks: 2 for the sticks leave 1 for the head");
  assert.match(end.why, /^no 3 planks of one kind \(nor its logs\); no 3 iron ingots, no 3 cobblestone/, "the line's words");
  // A kind that covers the head is taken as before.
  assert.equal(pickaxeNowPlan({ oak_planks: 3, birch_planks: 2, crafting_table: 1 }).plan?.of, "3 oak_planks");
  process.env.MIXED_PLANKS = "off";
  try {
    assert.equal(pickaxeNowPlan({ oak_planks: 2, crimson_planks: 2, warped_planks: 1, crafting_table: 1 }).plan, null);
  } finally {
    delete process.env.MIXED_PLANKS;
  }
});

test("14d the room's answer asked ahead: a tool it names a part of went down since (z13i-s3: 1 of 3 stone pickaxes named, the worn one broke): stale; stacks as before", () => {
  const advisor: RoomAdvisor = { advise: async () => ({ answer: null, ms: 0, inputTokens: 0, outputTokens: 0 }) };
  const request = { wanted: [], slots: [{ name: "stone_pickaxe", count: 1, uses: "12/131" }, { name: "stone_pickaxe", count: 1, uses: "130/131" }, { name: "stone_pickaxe", count: 1, uses: "131/131" }, { name: "cobblestone", count: 64 }, { name: "cobblestone", count: 16 }, { name: "book", count: 3 }] } as unknown as RoomRequest;
  const answer = { items: [{ item: "book", count: 3 }, { item: "stone_pickaxe", count: 1 }, { item: "cobblestone", count: 16 }], reason: "Books are unused, and these are surplus: two stone pickaxes remain and 64 cobblestone still exceeds the End block requirement." };
  const ahead = { advisor, stamp: null, request, carried: { stone_pickaxe: 3, cobblestone: 80, book: 3 }, outcome: { answer, tokens: { in: 0, out: 0 }, ms: 1 } };
  const atNeed = [{ name: "stone_pickaxe", count: 1 }, { name: "stone_pickaxe", count: 1 }, { name: "cobblestone", count: 64 }, { name: "cobblestone", count: 16 }, { name: "book", count: 9 }];
  assert.equal(aheadStale(ahead, advisor, atNeed, []), "stone_pickaxe: 1 of 3 named, 2 carried now");
  assert.equal(aheadStale(ahead, advisor, [...atNeed, { name: "stone_pickaxe", count: 1 }], []), null, "all three still carried: it holds");
  // A stack that went down holds as before (8t's rule: still the count named).
  assert.equal(aheadStale(ahead, advisor, [...atNeed.filter((s) => s.name !== "cobblestone"), { name: "cobblestone", count: 60 }, { name: "stone_pickaxe", count: 1 }], []), null);
  process.env.ROOM_AHEAD_TOOLS = "off";
  try {
    assert.equal(aheadStale(ahead, advisor, atNeed, []), null, "the line threw on it");
  } finally {
    delete process.env.ROOM_AHEAD_TOOLS;
  }
});

const BARE = { head: null, torso: null, legs: null, feet: null };
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 10, dimension: "overworld", endRun: true, ...more });

test("14d the arrows of the makings carried after the Nether too (z13i-s3's stronghold leg: a bow, 2 flint, 4 feathers, 6 sticks, the eyes): made in every world; the bow as 13o's", () => {
  const leg = { bow: 1, flint: 2, feather: 4, stick: 6, flint_and_steel: 1, crafting_table: 1, ender_eye: 14 };
  const { plan, why } = bowPlan(view(leg));
  assert.deepEqual(plan, { bow: false, arrows: 2, sticks: 0 }, why);
  assert.match(why, /^the arrows' makings carried, a bow carried, 2 feathers and flint$/);
  assert.equal(bowPlan(view({ ...leg, flint_and_steel: 0 })).plan?.arrows, 1, "a flint kept without a flint and steel");
  assert.equal(bowPlan(view(leg, { dimension: "the_nether" })).plan?.arrows, 2);
  assert.equal(bowPlan(view(leg, { dimension: "the_end" })).plan?.arrows, 2);
  // No bow after the Nether: none made (13o's), the reasons as before. room1 (bowKit.ts) makes it there: on its line here.
  bowKitKnobs.anywhere = false;
  try {
    assert.match(bowPlan(view({ string: 3, stick: 4, crafting_table: 1, ender_eye: 1 })).why, /after the Nether/);
  } finally {
    bowKitKnobs.anywhere = true;
  }
  process.env.ARROWS_ANYWHERE = "off";
  try {
    assert.match(bowPlan(view(leg)).why, /after the Nether/);
  } finally {
    delete process.env.ARROWS_ANYWHERE;
  }
});

test("14d the leg's logs (legLogs.ts): the End run, the overworld, the eyes carried, under 4 logs' worth (z13i-s3's 1 + 1 + 1 planks: none); between programs or a walk's cut, never the model's own wood", () => {
  const base: LegLogsWatch = { endRun: true, dimension: "overworld", carried: { ender_eye: 14, oak_planks: 1, crimson_planks: 1, warped_planks: 1 }, busy: false, calls: [], ownWood: false, free: true, fighting: false, now: 0, cutQuietUntil: 0, unsafe: () => null, trunk: () => ({ at: { x: 5, y: 64, z: 0 }, name: "oak_log", distance: 5.2 }) };
  assert.equal(logsWorth(base.carried), 0);
  assert.equal(logsWorth({ oak_log: 2, spruce_planks: 9, stick: 4 }), 4);
  const call = judgeLegLogs(base);
  assert.deepEqual([call?.want, call?.cut, call?.name], [LEG_LOGS, false, "oak_log"]);
  assert.ok((call?.why ?? "").startsWith("on the way to the stronghold with 0 logs' worth of wood (4 wanted: a table, sticks, a pickaxe, arrows): oak_log in sight at (5, 64, 0), 5 blocks away"), call?.why);
  assert.equal(judgeLegLogs({ ...base, carried: { ...base.carried, ender_eye: 0 } }), null, "before the eyes: the run's own start");
  assert.equal(judgeLegLogs({ ...base, endRun: false }), null);
  assert.equal(judgeLegLogs({ ...base, dimension: "the_nether" }), null);
  assert.equal(judgeLegLogs({ ...base, carried: { ...base.carried, oak_log: 4 } }), null, "4 logs' worth carried");
  assert.equal(judgeLegLogs({ ...base, carried: { ...base.carried, oak_log: 2 } })?.want, 2);
  assert.equal(judgeLegLogs({ ...base, busy: true, calls: ["findStronghold"] }), null, "a stronghold search is not cut");
  assert.equal(judgeLegLogs({ ...base, busy: true, calls: ["goTo"] })?.cut, true);
  assert.equal(judgeLegLogs({ ...base, busy: true, calls: ["goTo"], ownWood: true }), null);
  assert.equal(judgeLegLogs({ ...base, busy: true, calls: ["goTo"], now: 10, cutQuietUntil: 20 }), null);
  assert.equal(judgeLegLogs({ ...base, unsafe: () => "zombie 4 blocks away" }), null);
  assert.equal(judgeLegLogs({ ...base, trunk: () => null }), null);
  assert.equal(judgeLegLogs({ ...base, free: false }), null);
});
