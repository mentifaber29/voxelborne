// Round 6s: with no crafting table near, mc.craft gets one where the bot is (the carried one, or one of
// 4 planks or a log, never what the craft itself needs), and a station counts as near only within 12
// and 3 up or down. The pure parts; the server test is stationCraft.itest.ts. 9i: the table kept for crafts in a
// row and its take-back (the server test: tableKeep9i.itest.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { STATION_LEVELS, STATION_WALK, craftsFrom, furnaceStone, keepTablesFirst, keepsAfterCraft, releaseTable, tableKeep, tablePlan, takesTableBack, withinStationWalk } from "./crafting";

const pickaxe = (planks: string) => ({ ingredients: { [planks]: 3, stick: 2 }, yields: 1 });
const woodenPickaxe = [pickaxe("oak_planks"), pickaxe("birch_planks")];
const stonePickaxe = [{ ingredients: { cobblestone: 3, stick: 2 }, yields: 1 }];
const chest = [{ ingredients: { oak_planks: 8 }, yields: 1 }];

test("craftsFrom: how many the recipes make of what is carried, one craft at a time", () => {
  assert.equal(craftsFrom({ oak_planks: 7, stick: 4 }, woodenPickaxe, 5), 2);
  assert.equal(craftsFrom({ oak_planks: 3, birch_planks: 3, stick: 4 }, woodenPickaxe, 5), 2, "two wood kinds add up");
  assert.equal(craftsFrom({ oak_planks: 2, stick: 2 }, woodenPickaxe, 1), 0);
});

test("tablePlan: the carried table first, then 4 planks the craft does not need, then a log", () => {
  assert.deepEqual(tablePlan({ crafting_table: 1, cobblestone: 3, stick: 2 }, stonePickaxe, 1), { how: "carried" });
  assert.deepEqual(tablePlan({ oak_planks: 4, cobblestone: 3, stick: 2 }, stonePickaxe, 1), { how: "planks", planks: "oak_planks" });
  // The cave case: logs and the pickaxe's stone and sticks, no planks.
  assert.deepEqual(tablePlan({ spruce_log: 3, cobblestone: 3, stick: 2 }, stonePickaxe, 1), { how: "log", log: "spruce_log", planks: "spruce_planks" });
  assert.deepEqual(tablePlan({ crimson_stem: 1, cobblestone: 3, stick: 2 }, stonePickaxe, 1), { how: "log", log: "crimson_stem", planks: "crimson_planks" });
  // The planks the pickaxe needs are not the table's: 5 oak planks make no table and a pickaxe.
  assert.equal(tablePlan({ oak_planks: 5, stick: 2 }, woodenPickaxe, 1), null);
  assert.deepEqual(tablePlan({ oak_planks: 7, stick: 2 }, woodenPickaxe, 1), { how: "planks", planks: "oak_planks" });
  assert.deepEqual(tablePlan({ oak_planks: 5, oak_log: 1, stick: 2 }, woodenPickaxe, 1), { how: "log", log: "oak_log", planks: "oak_planks" });
  // As many as asked for, as before: 18 planks make 2 chests, not a table and 2 chests.
  assert.equal(tablePlan({ oak_planks: 18 }, chest, 2), null);
  assert.deepEqual(tablePlan({ oak_planks: 20 }, chest, 2), { how: "planks", planks: "oak_planks" });
  // Without the ingredients a table would not help: no plan.
  assert.equal(tablePlan({ oak_log: 8, stick: 1 }, stonePickaxe, 1), null);
  // What a smelt needs is kept whole: the logs it burns or smelts are not the table's.
  assert.equal(tablePlan({ oak_log: 2, cobblestone: 8 }, [{ ingredients: { cobblestone: 8 }, yields: 1 }], 1, { oak_log: 2 }), null);
  assert.deepEqual(tablePlan({ oak_log: 3, cobblestone: 8 }, [{ ingredients: { cobblestone: 8 }, yields: 1 }], 1, { oak_log: 2 }), { how: "log", log: "oak_log", planks: "oak_planks" });
});

test("furnaceStone: 8 of one stone beyond what the smelt uses", () => {
  assert.equal(furnaceStone({ cobblestone: 8 }), "cobblestone");
  assert.equal(furnaceStone({ cobbled_deepslate: 9, cobblestone: 2 }), "cobbled_deepslate");
  assert.equal(furnaceStone({ blackstone: 8 }), "blackstone");
  assert.equal(furnaceStone({ cobblestone: 7, cobbled_deepslate: 7 }), null);
  assert.equal(furnaceStone({ cobblestone: 10 }, { cobblestone: 4 }), null, "smelting cobblestone: the input is not the furnace's");
});

test("a standing station is near within 12 and 3 up or down: the surface over a cave is not", () => {
  assert.equal(STATION_WALK, 12);
  assert.equal(STATION_LEVELS, 3);
  const feet = { x: 0.5, y: 40, z: 0.5 };
  assert.equal(withinStationWalk(feet, { x: 8, y: 40, z: 3 }), true);
  assert.equal(withinStationWalk(feet, { x: 2, y: 43, z: 0 }), true);
  assert.equal(withinStationWalk(feet, { x: 2, y: 44, z: 0 }), false, "4 up: another level");
  assert.equal(withinStationWalk(feet, { x: 1, y: 64, z: 1 }), false, "the surface table 24 up");
  assert.equal(withinStationWalk(feet, { x: 13, y: 40, z: 0 }), false);
});

// ---- 9i: crafts in a row keep the table set down for them standing; it goes back after the last ----

test("9i: a program's crafts and looks leave the kept table standing; every other call takes it back first", () => {
  for (const call of ["craft", "observe", "inventory", "findBlocks", "blockAt", "nearbyEntities", "recipes", "toolsFor", "nearestLand"]) {
    assert.equal(takesTableBack(call), false, call);
  }
  // Walks, digs, fights, waits, the smelt (10 s an item) and the hand's other uses: back first.
  for (const call of ["goTo", "mine", "collect", "digDown", "pillar", "attack", "shoot", "smelt", "wait", "place", "placeNearby", "equip", "wearArmor", "eat", "useOn", "useItem", "gatherFood", "exploreCave", "enterPortal", "deposit", "sleep"]) {
    assert.equal(takesTableBack(call), true, call);
  }
});

test("9i: after a craft in a run, the table stays only when the craft was done and nothing cut it", () => {
  assert.equal(keepsAfterCraft({ failed: false, aborted: false }), true);
  assert.equal(keepsAfterCraft({ failed: true, aborted: false }), false, "a craft that failed: taken back at once, as before");
  assert.equal(keepsAfterCraft({ failed: false, aborted: true }), false, "cut: takeStationBack leaves it and memory hears of it");
});

/** A bot for releaseTable: the block at the kept place and the dimension; no dig (a dig would need a server). */
function fakeTableCtx(opts: { block?: string | null; dimension?: string; aborted?: boolean } = {}) {
  const events: Array<Record<string, unknown>> = [];
  const controller = new AbortController();
  if (opts.aborted) controller.abort("reflex flee: zombie 3 blocks away");
  const bot = {
    game: { dimension: opts.dimension ?? "minecraft:overworld" },
    blockAt: () => (opts.block === null ? null : { name: opts.block ?? "crafting_table" }),
    inventory: { items: () => [] }
  };
  const ctx = { bot, signal: controller.signal, hand: undefined, activity: { fighting: false }, report: (e: Record<string, unknown>) => events.push(e) } as unknown as ActionContext;
  return { ctx, events };
}

test("9i: a program cut by a reflex: the kept table is left standing and remembered (a placed event), not dug", async () => {
  const { ctx, events } = fakeTableCtx({ aborted: true });
  const keep = tableKeep();
  keep.kept = { at: new Vec3(10, 64, -3), dimension: "overworld", crafts: 3 };
  const words = await releaseTable(ctx, keep, "the program's end");
  assert.equal(keep.kept, null, "the keep is empty: nothing later digs at a place left");
  assert.equal(words, "the crafting table set down at (10, 64, -3) for 3 crafts in a row: left it standing (stopped; remembered) (the program's end)");
  assert.deepEqual(events[0], { type: "placed", block: "crafting_table", position: { x: 10, y: 64, z: -3 }, dimension: "overworld" });
  assert.deepEqual(events[1], { type: "reflex", name: "station", detail: words });
  assert.equal(await releaseTable(ctx, keep, "again"), null, "nothing kept: nothing said");
});

test("9i: a kept table in another dimension or out of the loaded world is remembered; one gone is forgotten", async () => {
  const away = fakeTableCtx({ dimension: "minecraft:the_nether" });
  const keep = tableKeep();
  keep.kept = { at: new Vec3(1, 70, 2), dimension: "overworld", crafts: 2 };
  assert.match((await releaseTable(away.ctx, keep, "the program's end")) ?? "", /: left it standing \(in the overworld; remembered\) \(the program's end\)$/);
  assert.deepEqual(away.events[0], { type: "placed", block: "crafting_table", position: { x: 1, y: 70, z: 2 }, dimension: "overworld" });

  const unloaded = fakeTableCtx({ block: null });
  keep.kept = { at: new Vec3(1, 70, 2), dimension: "overworld", crafts: 1 };
  assert.match((await releaseTable(unloaded.ctx, keep, "before mc.goTo")) ?? "", /for 1 craft in a row: left it standing \(out of the loaded world; remembered\)/);

  const gone = fakeTableCtx({ block: "air" });
  keep.kept = { at: new Vec3(1, 70, 2), dimension: "overworld", crafts: 2 };
  assert.match((await releaseTable(gone.ctx, keep, "the program's end")) ?? "", /: it is no longer there \(the program's end\)$/);
  assert.equal(gone.events.filter((e) => e.type === "placed").length, 0, "no placed event for a table not there");
});

test("9i: the program's api: crafts in a row share the table, counted as carried in the looks; the first other call takes it back before it runs", async () => {
  const { ctx } = fakeTableCtx();
  const keep = tableKeep();
  const order: string[] = [];
  const api = keepTablesFirst(
    ctx,
    keep,
    {
      craft: async (item: string) => {
        order.push(`craft ${item}`);
        // The first table craft leaves its table standing (craftAtOwnTable with the keep).
        if (!keep.kept) keep.kept = { at: new Vec3(0, 64, 1), dimension: "overworld", crafts: 1 };
        else keep.kept.crafts += 1;
      },
      inventory: () => ({ stone_pickaxe: 1 }),
      observe: () => ({ inventory: { stone_pickaxe: 1 }, freeSlots: 35 }),
      goTo: async () => {
        order.push("goTo");
      },
      wait: async () => {
        order.push("wait");
      }
    },
    async (_ctx, k, when) => {
      order.push(`back after ${k?.kept?.crafts} (${when})`);
      if (k) k.kept = null;
      return "";
    }
  );
  assert.deepEqual(api.inventory(), { stone_pickaxe: 1 }, "nothing kept: the inventory as it is");
  await api.craft("stone_pickaxe");
  await api.craft("stone_sword");
  // A look stays a look (its value at once, not a promise), and the kept table counts as carried in it.
  assert.deepEqual(api.inventory(), { stone_pickaxe: 1, crafting_table: 1 });
  assert.deepEqual(api.observe(), { inventory: { stone_pickaxe: 1, crafting_table: 1 }, freeSlots: 34 });
  await api.craft("bucket");
  await api.goTo();
  await api.wait();
  assert.deepEqual(order, ["craft stone_pickaxe", "craft stone_sword", "craft bucket", "back after 3 (before mc.goTo)", "goTo", "wait"]);
  assert.deepEqual(api.inventory(), { stone_pickaxe: 1 }, "taken back: no table counted twice");
});
