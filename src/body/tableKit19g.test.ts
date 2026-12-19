// Round 19g (docs/phases/19g.md, tableKit.ts): the crafting table in the base kit. The owner's word (2026-12-03): always one
// carried; one placed, the model's own too, picked up again after its use; with none carried, 4 planks kept for one and used
// for nothing else. z19a-s1 (e8efd24d): mc.craft("stick", 40) turned the last 20 planks into sticks, the model's own
// mc.place("crafting_table") left the last table in the stronghold's shaft, and the End had no pickaxe to be made again.
// The pure parts: the reserve's arithmetic (the craft steps it allows), the kit's table to make, the room's keep, the words of a
// table the program placed. The server test is tableKit19g.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { placeKept, releaseTable, tableKeep } from "./crafting";
import { junkSurplus } from "./junk";
import { kitLines, leastNeeded, throwOrder } from "./roomChoice";
import { TABLE_PLANKS, TABLE_RESERVE_WORDS, cutsTableWood, roomKeepsTable, tableKitKnobs, tableKitPlan, tableWood } from "./tableKit";

/** One craft's step: `uses` taken, `makes` made. */
const step = (inv: Record<string, number>, uses: Record<string, number>, makes: Record<string, number>): Record<string, number> => {
  const out = { ...inv };
  for (const [n, c] of Object.entries(uses)) out[n] = (out[n] ?? 0) - c;
  for (const [n, c] of Object.entries(makes)) out[n] = (out[n] ?? 0) + c;
  return out;
};

/** craftAt's loop as the reserve sees it: crafts of one recipe until `count` are made or the reserve stops it. */
function craftRun(inv: Record<string, number>, uses: Record<string, number>, makes: Record<string, number>, item: string, count: number, ownTable: boolean, reserve = true): { inv: Record<string, number>; made: number; stopped: boolean } {
  let now = { ...inv };
  let made = 0;
  while (made < count) {
    if (Object.entries(uses).some(([n, c]) => (now[n] ?? 0) < c)) return { inv: now, made, stopped: false };
    const next = step(now, uses, makes);
    if (cutsTableWood(now, next, item, ownTable, reserve)) return { inv: now, made, stopped: true };
    now = next;
    made += makes[item] ?? 0;
  }
  return { inv: now, made, stopped: false };
}

const STICKS = { uses: { birch_planks: 2 }, makes: { stick: 4 } };

test("19g: z19a-s1's mc.craft(\"stick\", 40) of 20 planks: with no table carried 32 sticks and the last 4 planks kept; with one carried all 40, as the line", () => {
  // 320.6 min: 20 birch planks, 5 sticks. No table carried (the reserve's case): 8 crafts, 4 planks left.
  const none = craftRun({ birch_planks: 20, stick: 5 }, STICKS.uses, STICKS.makes, "stick", 40, false);
  assert.deepEqual({ made: none.made, planks: none.inv.birch_planks, stopped: none.stopped }, { made: 32, planks: TABLE_PLANKS, stopped: true });
  // The run's own case: a table carried, nothing kept (the owner's word: only while none is carried).
  const carried = craftRun({ birch_planks: 20, stick: 5, crafting_table: 1 }, STICKS.uses, STICKS.makes, "stick", 40, true);
  assert.deepEqual({ made: carried.made, planks: carried.inv.birch_planks, stopped: carried.stopped }, { made: 40, planks: 0, stopped: false });
  // The line (the knob off): all of them, no table carried or not.
  const line = craftRun({ birch_planks: 20, stick: 5 }, STICKS.uses, STICKS.makes, "stick", 40, false, false);
  assert.deepEqual({ made: line.made, planks: line.inv.birch_planks }, { made: 40, planks: 0 });
});

test("19g: the reserve's arithmetic: at most the wood minus 4 planks' worth, logs counted as 4; under 4 there is no table's wood to keep", () => {
  const sticks = (inv: Record<string, number>): number => craftRun(inv, { oak_planks: 2 }, { stick: 4 }, "stick", 1000, false).made / 4;
  assert.equal(sticks({ oak_planks: 4 }), 0, "4 planks: all kept");
  assert.equal(sticks({ oak_planks: 5 }), 0, "5: a craft of 2 would leave 3");
  assert.equal(sticks({ oak_planks: 6 }), 1);
  assert.equal(sticks({ oak_planks: 7 }), 1);
  assert.equal(sticks({ oak_planks: 21 }), 8, "21: 16 of them, 5 left");
  assert.equal(sticks({ oak_planks: 3 }), 1, "3: no table's worth to keep, the craft goes on");
  // A log is a table's worth (it cuts into 4 planks): the planks beside it are free.
  assert.equal(sticks({ oak_planks: 4, oak_log: 1 }), 2);
  assert.equal(sticks({ oak_planks: 2, oak_log: 1 }), 1, "6 planks' worth: one craft, the log left");
  // Planks cut of a log keep the wood's worth: never stopped.
  assert.equal(cutsTableWood({ oak_log: 1 }, { oak_planks: 4 }, "oak_planks", false), false);
  // A chest of 8 planks from 10: stopped (2 left); from 12: made (4 left).
  assert.equal(cutsTableWood({ oak_planks: 10 }, { oak_planks: 2, chest: 1 }, "chest", false), true);
  assert.equal(cutsTableWood({ oak_planks: 12 }, { oak_planks: 4, chest: 1 }, "chest", false), false);
  // Mixed kinds count together (the table takes any planks, mixedPlanks.ts).
  assert.equal(tableWood({ oak_planks: 2, birch_planks: 1, crimson_planks: 1, bamboo_block: 1 }), 6);
  assert.equal(cutsTableWood({ oak_planks: 2, birch_planks: 3 }, { oak_planks: 0, birch_planks: 3, stick: 4 }, "stick", false), true);
  // The table's own craft never; a table of the bot's own (carried, set down, kept) never; the knob off never.
  assert.equal(cutsTableWood({ oak_planks: 4 }, { crafting_table: 1 }, "crafting_table", false), false);
  assert.equal(cutsTableWood({ oak_planks: 5 }, { oak_planks: 3, stick: 4 }, "stick", true), false);
  assert.equal(cutsTableWood({ oak_planks: 5 }, { oak_planks: 3, stick: 4 }, "stick", false, false), false);
  assert.equal(TABLE_PLANKS, 4);
  // The words the model reads (crafting.ts craftAt's missing_ingredients).
  assert.match(TABLE_RESERVE_WORDS, /^no crafting table is carried, so the last 4 planks' worth of wood is kept to make one \(the kit's table\): mc\.craft\("crafting_table"\) first, or get more wood$/);
});

test("19g: the kit's table to make: none carried, of 4 planks of any kinds, else of a log with two logs' worth or more; room for it", () => {
  assert.deepEqual(tableKitPlan({ birch_planks: 20, stick: 5 }, 7, true), { plan: { cut: null }, why: "no crafting table carried, 20 planks" });
  assert.equal(tableKitPlan({ birch_planks: 20, crafting_table: 1 }, 7, true).plan, null);
  assert.deepEqual(tableKitPlan({ oak_planks: 2, crimson_planks: 2 }, 3, true, true).plan, { cut: null }, "mixed kinds");
  assert.equal(tableKitPlan({ oak_planks: 2, crimson_planks: 2 }, 3, true, false).plan, null, "MIXED_PLANKS=off: 4 of one kind");
  // A lone log stays a log: the table's worth the reserve keeps (and maybe what a task gathers).
  assert.equal(tableKitPlan({ oak_log: 1 }, 5, true).plan, null);
  assert.equal(tableKitPlan({ oak_log: 1, oak_planks: 3 }, 5, true).plan, null, "7 planks' worth, no 4 planks");
  assert.deepEqual(tableKitPlan({ oak_log: 2 }, 5, true).plan, { cut: { log: "oak_log", planks: "oak_planks" } });
  assert.deepEqual(tableKitPlan({ warped_stem: 3 }, 5, true).plan, { cut: { log: "warped_stem", planks: "warped_planks" } });
  assert.equal(tableKitPlan({ stripped_oak_log: 4 }, 5, true).plan, null, "stripped logs are not cut for it");
  // Room: the table's slot; a cut's new stack of planks one more (the log's stack stays when more than one).
  assert.equal(tableKitPlan({ oak_planks: 8 }, 0, true).plan, null);
  assert.equal(tableKitPlan({ oak_log: 3 }, 1, true).plan, null);
  assert.ok(tableKitPlan({ oak_log: 3 }, 2, true).plan);
  assert.equal(tableKitPlan({ oak_planks: 8 }, 5, false).plan, null, "the knob off: the line");
  assert.equal(tableKitPlan({ cobblestone: 64 }, 5, true).why, "no wood");
});

test("19g: the room never throws the kit's last table; with none carried, the wood only down to 4 planks' worth", () => {
  const knobs = { kit: true, reserve: true };
  const asked = (pairs: Array<[string, number]>) => new Map(pairs);
  assert.deepEqual(roomKeepsTable({ crafting_table: 1 }, asked([["crafting_table", 1]]), knobs), { allowed: new Map([["crafting_table", 0]]), kept: ["crafting_table: the kit's table, kept"] });
  assert.deepEqual(roomKeepsTable({ crafting_table: 2 }, asked([["crafting_table", 2]]), knobs).allowed.get("crafting_table"), 1);
  // No table: 20 planks asked, 16 may go; 3 planks: none; 2 logs and no planks: one log.
  assert.deepEqual(roomKeepsTable({ birch_planks: 20 }, asked([["birch_planks", 20]]), knobs), { allowed: new Map([["birch_planks", 16]]), kept: ["birch_planks: 4 kept for a crafting table (none carried)"] });
  assert.equal(roomKeepsTable({ oak_planks: 3 }, asked([["oak_planks", 3]]), knobs).allowed.get("oak_planks"), 0);
  assert.equal(roomKeepsTable({ oak_log: 2 }, asked([["oak_log", 2]]), knobs).allowed.get("oak_log"), 1);
  // With a table carried the wood is the model's to judge (the kit line); other things are untouched.
  assert.equal(roomKeepsTable({ crafting_table: 1, oak_planks: 20 }, asked([["oak_planks", 20]]), knobs).allowed.get("oak_planks"), 20);
  assert.equal(roomKeepsTable({ gravel: 16 }, asked([["gravel", 16]]), knobs).allowed.get("gravel"), 16);
  // The line: as asked.
  assert.equal(roomKeepsTable({ crafting_table: 1 }, asked([["crafting_table", 1]]), { kit: false, reserve: false }).allowed.get("crafting_table"), 1);
  // throwOrder with the knobs on (the default): the table stays, the planks down to 4, the rest thrown; what was kept said.
  assert.equal(tableKitKnobs.kit && tableKitKnobs.reserve, true);
  const stacks = [
    { slot: 9, name: "crafting_table", count: 1 },
    { slot: 10, name: "gravel", count: 21 },
    { slot: 11, name: "granite", count: 7 }
  ];
  const order = throwOrder({ items: [{ item: "crafting_table", count: 1 }, { item: "gravel", count: 21 }, { item: "granite", count: 7 }], reason: "r" }, stacks);
  assert.deepEqual(order.tosses.map((t) => `${t.item} ${t.count}`), ["gravel 21", "granite 7"]);
  assert.deepEqual(order.kept, ["crafting_table: the kit's table, kept"]);
  const noTable = throwOrder({ items: [{ item: "birch_planks", count: 20 }], reason: "r" }, [{ slot: 9, name: "birch_planks", count: 20 }]);
  assert.deepEqual(noTable.tosses.map((t) => `${t.item} ${t.count} ${t.whole ? "whole" : "part"}`), ["birch_planks 16 part"]);
});

test("19g: the junk rule and the body's own throw never name a crafting table or planks; the room's kit lines name the table", () => {
  const junk = junkSurplus({ crafting_table: 3, oak_planks: 200, cobblestone: 300, gravel: 40 }).map((j) => j.name);
  assert.ok(!junk.includes("crafting_table") && !junk.includes("oak_planks"), junk.join(", "));
  const least = leastNeeded([{ slot: 9, name: "crafting_table", count: 1 }, { slot: 10, name: "oak_planks", count: 4 }]);
  assert.equal(least, null);
  // 19g4 (tableKit.ts hold): the line's words with the knob off; with it on, no table made ahead (tableKit19g4.test.ts).
  const hold = tableKitKnobs.hold;
  try {
    tableKitKnobs.hold = false;
    assert.match(kitLines().join("\n"), /A crafting table always carried \(one; the body makes it of 4 planks when none is, and takes back every one placed\); with none carried, 4 planks' worth of wood kept for it\./);
  } finally {
    tableKitKnobs.hold = hold;
  }
});

/** A bot and context for placeKept and releaseTable (no dig: the signal aborted, as a cut). */
function fakeCtx(opts: { aborted?: boolean } = {}) {
  const events: Array<Record<string, unknown>> = [];
  const controller = new AbortController();
  if (opts.aborted) controller.abort("reflex defend: zombie 3.4 blocks away");
  const bot = { game: { dimension: "minecraft:overworld" }, blockAt: () => ({ name: "crafting_table" }), inventory: { items: () => [] } };
  const ctx = { bot, signal: controller.signal, hand: undefined, activity: { fighting: false }, report: (e: Record<string, unknown>) => events.push(e) } as unknown as ActionContext;
  return { ctx, events };
}

test("19g: a crafting table the program places is the run's kept table; memory hears of it only when it is left; its words", async () => {
  const { ctx, events } = fakeCtx({ aborted: true });
  const keep = tableKeep();
  // z19a-s1 320.6 min: mc.place("crafting_table", {15315, 27, 7140}); the place's own "placed" event is not passed on.
  const placed = await placeKept(ctx, keep, "mc.place", "crafting_table", async (c) => {
    c.report?.({ type: "placed", block: "crafting_table", position: { x: 15315, y: 27, z: 7140 }, dimension: "overworld" });
    return { placed: { name: "crafting_table", position: { x: 15315, y: 27, z: 7140 } } };
  });
  assert.deepEqual(placed.placed.position, { x: 15315, y: 27, z: 7140 });
  assert.deepEqual(keep.kept, { at: new Vec3(15315, 27, 7140), dimension: "overworld", crafts: 0, by: "mc.place" });
  assert.deepEqual(events, [], "no placed event at the place");
  keep.kept!.crafts = 1;
  // Cut at the program's end (as 313.96's take-back was): left standing and remembered, said so.
  const words = await releaseTable(ctx, keep, "the program's end");
  assert.equal(words, "the crafting table mc.place put at (15315, 27, 7140), 1 craft at it: left it standing (stopped; remembered) (the program's end)");
  assert.deepEqual(events[0], { type: "placed", block: "crafting_table", position: { x: 15315, y: 27, z: 7140 }, dimension: "overworld" });
  // Another block, or no run (Body.api()), or the knob off: the place as before, its event passed on.
  const other = fakeCtx();
  const keep2 = tableKeep();
  await placeKept(other.ctx, keep2, "mc.place", "cobblestone", async (c) => {
    c.report?.({ type: "placed", block: "cobblestone", position: { x: 1, y: 2, z: 3 }, dimension: "overworld" });
    return { placed: { name: "cobblestone", position: { x: 1, y: 2, z: 3 } } };
  });
  assert.equal(keep2.kept, null);
  assert.equal(other.events.length, 1);
  await placeKept(other.ctx, undefined, "mc.placeNearby", "crafting_table", async (c) => {
    c.report?.({ type: "placed", block: "crafting_table", position: { x: 4, y: 5, z: 6 }, dimension: "overworld" });
    return { placed: { name: "crafting_table", position: { x: 4, y: 5, z: 6 } } };
  });
  assert.equal(other.events.length, 2, "no run: memory hears of it as before");
  const was = tableKitKnobs.placed;
  tableKitKnobs.placed = false;
  try {
    const keep3 = tableKeep();
    await placeKept(other.ctx, keep3, "mc.place", "crafting_table", async () => ({ placed: { name: "crafting_table", position: { x: 7, y: 8, z: 9 } } }));
    assert.equal(keep3.kept, null, "the line: not kept");
  } finally {
    tableKitKnobs.placed = was;
  }
  // No craft at it: said so.
  const none = fakeCtx({ aborted: true });
  const keep4 = tableKeep();
  keep4.kept = { at: new Vec3(0, 64, 0), dimension: "overworld", crafts: 0, by: "mc.placeNearby" };
  assert.equal(await releaseTable(none.ctx, keep4, "before mc.goTo"), "the crafting table mc.placeNearby put at (0, 64, 0), no craft at it: left it standing (stopped; remembered) (before mc.goTo)");
});
