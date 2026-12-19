// Round 7p, iron armour from the raw iron carried, on the server (docs/phases/7p.md, section 7). z1w-s4 (the line
// 9bc0c73) carried 18 to 21 raw iron and no coal from 12.8 min to its death at 27.9, logs and planks enough for fuel,
// smelted 4 of it (the shield's and the iron pickaxe's), wore no armour the whole run and was shot dead in a cave.
// The bot in the arena with 20 raw iron, 10 oak logs and 8 planks, 16 cobblestone (a furnace's 8), no coal, a stone
// pickaxe and sword and food, the reflexes on and no program (quiet, as between programs and while the model waits):
// on the line nothing is made; since 7p the cook watcher smelts the raw iron the iron budget wants in a furnace made of
// the cobblestone, with wood beyond the reserve (woodReserve.ts: 20 planks' worth kept), and the quiet moments make the
// iron pickaxe, the shield, the chestplate and the boots and put them on: 8 armour points within a few minutes.
// old2 (docs/phases/old2.md): the kit as a run has it since the rules that came after 7p. The wood reserve is 32 planks' worth
// since 5a062593 (the owner's word of 2026-11-28; 7p's 20): 13 oak logs instead of 10. The crafting table is in the base kit
// since 19g (tableKit.ts, the owner's word of 2026-12-03; with none carried the quiet moment makes one of 4 planks), and doors
// for air under water since 8a (earlyGear.ts doors: 3 made of 6 planks when none is carried): one table and 3 oak doors given.
// On 7p's kit those took 10 planks and the 12 of the raised reserve the smelting's fuel: 6 of the 20 raw iron smelted.
// Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { countInventory } from "../core/worldState";
import { inventoryCount } from "./items";
import { armourPoints } from "./endermen";
import { WOOD_RESERVE_MIN, woodReserve } from "./woodReserve";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
/** How long the quiet is watched (the 20 s a furnace is placed after, 19 items at 10 s, the crafts). */
const WATCH_MS = Number(process.env.IRON7P_MS ?? 390_000);

before(async () => {
  arena = await openArena("IronArmourBot");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
const worn = (): Array<string | null> => [5, 6, 7, 8].map((i) => arena.bot.inventory.slots[i]?.name ?? null);

describe("iron armour from the raw iron carried (z1w-s4)", () => {
  test("20 raw iron, logs and planks, no coal, quiet: the iron smelted, the chestplate and boots worn within minutes, the wood reserve kept", async (t: TestContext) => {
    await arena.reset();
    for (const [item, n] of [["stone_pickaxe", 1], ["stone_sword", 1], ["raw_iron", 20], ["oak_log", 13], ["oak_planks", 8], ["cobblestone", 16], ["cooked_beef", 16], ["crafting_table", 1], ["oak_door", 3]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    await eventually(() => inventoryCount(arena.bot, "raw_iron") === 20 && inventoryCount(arena.bot, "cooked_beef") === 16, "the kit", 10000);
    await sleep(500);
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    const marks: string[] = [];
    let firstIngot: number | null = null;
    let eightPoints: number | null = null;
    arena.body.reflexes.start();
    try {
      while (Date.now() - t0 < WATCH_MS) {
        const s = (Date.now() - t0) / 1000;
        if (firstIngot === null && (inventoryCount(arena.bot, "iron_ingot") > 0 || worn().some((w) => w?.startsWith("iron_")) || inventoryCount(arena.bot, "iron_pickaxe") > 0)) {
          firstIngot = s;
          marks.push(`${s.toFixed(0)} s: the first iron out of the furnace`);
        }
        if (eightPoints === null && armourPoints(worn()) >= 8) {
          eightPoints = s;
          marks.push(`${s.toFixed(0)} s: ${armourPoints(worn())} armour points (${worn().filter(Boolean).join(", ")})`);
        }
        // Done: the chestplate and the boots on and the furnace (the body's own) packed up, or the whole budget made.
        if (eightPoints !== null && arena.body.reflexes.reacting === null && inventoryCount(arena.bot, "raw_iron") === 0 && Date.now() - t0 > (eightPoints + 20) * 1000) break;
        await sleep(500);
      }
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 30000).catch(() => undefined);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const inv = countInventory(arena.bot.inventory.slots);
    const reserve = woodReserve(inv);
    const lines = reflexLines(cursor).filter((l) => /^(cook|early_gear)/.test(l));
    t.diagnostic(
      `after ${((Date.now() - t0) / 1000).toFixed(0)} s: worn ${JSON.stringify(worn())} (${armourPoints(worn())} points), off hand ${arena.bot.inventory.slots[45]?.name ?? "nothing"}; raw iron ${inv.raw_iron ?? 0}, ingots ${inv.iron_ingot ?? 0}, iron pickaxe ${inv.iron_pickaxe ?? 0}, bucket ${(inv.bucket ?? 0) + (inv.water_bucket ?? 0)}, furnace ${inv.furnace ?? 0}; wood: ${reserve.planks} planks' worth (logs ${inv.oak_log ?? 0}, planks ${inv.oak_planks ?? 0}, sticks ${inv.stick ?? 0})\n  ${marks.join("\n  ")}\n  ${lines.join("\n  ")}`
    );
    assert.ok(eightPoints !== null, `8 armour points within ${WATCH_MS / 1000} s: ${JSON.stringify(worn())}`);
    assert.equal(worn()[1], "iron_chestplate");
    assert.equal(worn()[3], "iron_boots");
    assert.ok(reserve.planks >= WOOD_RESERVE_MIN, `the wood reserve kept: ${reserve.planks} planks' worth`);
  });
});
