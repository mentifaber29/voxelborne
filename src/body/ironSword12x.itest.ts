// Round 12x, the iron sword from the raw iron carried, on the server (docs/phases/12x.md). z11t-s4 (the line f73954b) had
// the full iron set from 88 min on and a stone sword the whole run; from 133 min it carried raw iron (6, then up to 36 at
// the portal at 161 min), never smelted: the iron budget (ironBudget.ts) wanted nothing more, and betterSword.ts makes a
// sword of ingots alone. No iron sword, so no full kit (plainCrowd.ts fullKit): two wither skeletons by the fortress were
// run from, and the flight was the death.
// The bot in the arena with the kit of 133.3 min (the full iron set worn, a shield in the off hand and two more, a stone
// sword, an iron pickaxe, a water bucket, a flint and steel), 6 raw iron, coal, cobbled deepslate, logs and two sticks, the
// reflexes on and no program (quiet, as between programs): on the line nothing is made; since 12x the cook watcher
// smelts the sword's 2 raw iron in a furnace of the deepslate and the quiet moment makes the iron sword.
// Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { countInventory } from "../core/worldState";
import { ironReserveKnobs } from "./ironBudget";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
/** How long the quiet is watched (a furnace placed, 2 items at 10 s, the craft). */
const WATCH_MS = Number(process.env.SWORD12X_MS ?? 180_000);
// 14s (ironBudget.ts IRON_RESERVE): with the reserve on, the cook watcher smelts the sword's 2 and the reserve's 4 more of
// the 6 raw iron, and 4 ingots stay carried; SWORD12X_RESERVE=off runs 12x's line (2 smelted, 4 raw left).
ironReserveKnobs.reserve = (process.env.SWORD12X_RESERVE ?? "on") !== "off";

before(async () => {
  arena = await openArena("IronSwordBot");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

describe("the iron sword from the raw iron carried (z11t-s4)", () => {
  test("the full iron set, a stone sword, 6 raw iron and coal, quiet: 2 smelted and an iron sword made, 4 raw iron left", async (t: TestContext) => {
    await arena.reset();
    for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as Array<[string, string]>) {
      await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
    }
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    for (const [item, n] of [["stone_sword", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["shield", 2], ["water_bucket", 1], ["flint_and_steel", 1], ["golden_helmet", 1], ["raw_iron", 6], ["coal", 15], ["cobbled_deepslate", 64], ["oak_log", 9], ["stick", 2], ["crafting_table", 1], ["cooked_mutton", 16], ["oak_boat", 2]] as Array<[string, number]>) {
      await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    }
    await eventually(() => inventoryCount(arena.bot, "raw_iron") === 6 && inventoryCount(arena.bot, "oak_boat") === 2 && arena.bot.inventory.slots[45]?.name === "shield", "the kit", 10000);
    await sleep(500);
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    let made: number | null = null;
    arena.body.reflexes.start();
    try {
      while (Date.now() - t0 < WATCH_MS) {
        if (made === null && inventoryCount(arena.bot, "iron_sword") > 0) made = (Date.now() - t0) / 1000;
        // Done: the sword carried and the body's furnace packed up (nothing under way).
        if (made !== null && arena.body.reflexes.reacting === null && Date.now() - t0 > (made + 10) * 1000) break;
        await sleep(500);
      }
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 30000).catch(() => undefined);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const inv = countInventory(arena.bot.inventory.slots);
    const lines = reflexLines(cursor).filter((l) => /^(cook|early_gear|better_sword)/.test(l));
    t.diagnostic(`after ${((Date.now() - t0) / 1000).toFixed(0)} s: the iron sword ${made === null ? "not made" : `made at ${made.toFixed(0)} s`}; raw iron ${inv.raw_iron ?? 0}, ingots ${inv.iron_ingot ?? 0}, stone sword ${inv.stone_sword ?? 0}, furnace ${inv.furnace ?? 0}\n  ${lines.join("\n  ")}`);
    assert.ok(made !== null, `an iron sword within ${WATCH_MS / 1000} s`);
    if (ironReserveKnobs.reserve) {
      assert.equal(inv.raw_iron ?? 0, 0, "the sword's 2 and the reserve's 4 smelted");
      assert.equal(inv.iron_ingot ?? 0, 4, "the reserve's ingots carried");
    } else {
      assert.equal(inv.raw_iron ?? 0, 4, "only the sword's 2 smelted");
      assert.equal(inv.iron_ingot ?? 0, 0, "the ingots made into the sword");
    }
  });
});
