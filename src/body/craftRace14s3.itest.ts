// Round 14s3 on the server (docs/phases/14s3.md), the second part: the race of z14j-s1 at 45.29 to 45.54 min (line a1f6ae18,
// server 1): the model's smelt program ended with 43 ingots and no iron armour; while the model thought, the body's
// early_gear made and put on the set; the model's next program crafted the helmet and the chestplate again. The fix
// (craftWindow.ts, craftWindowKnobs.skip; off: the line) leaves out what the body made after the model's last view.
// A rep in the arena: 43 iron ingots, an iron pickaxe, a stone sword, a shield on, a water bucket, sticks, planks, a table;
//   1. a program that returns the inventory (the model's view: no iron armour);
//   2. the reflexes on, no program: the quiet moments make the set (and the sword) of the ingots;
//   3. the model's program of the run: mc.craft of an iron helmet, chestplate, leggings, boots and sword, each tried;
//   4. after that program's result (a view with the set), a program crafting one more iron helmet on purpose.
// Measured: the pieces each kind (worn and carried), the ingots left, the crafts left out and their words, step 4's helmets.
// IRONRACE14S3_REPS (default 2) reps of each arm, line and fix in turn.
// Run with: npx tsx tools/coordinator/lockrun.ts 11 "14s3 craft race" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/craftRace14s3.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { countInventory } from "../core/worldState";
import { craftWindowKnobs, forgetCraftWindow } from "./craftWindow";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.IRONRACE14S3_REPS ?? 2);
const PIECES = ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots", "iron_sword"];

let arena: Arena;
const inv = (): Record<string, number> => countInventory(arena.bot.inventory.slots);

before(async () => {
  arena = await openArena("CraftRace14s3");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  craftWindowKnobs.skip = true;
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  forgetCraftWindow(arena.bot);
});

const arms: string[] = [];
for (let i = 0; i < REPS; i++) arms.push("line", "fix");

arms.forEach((arm, i) => {
  test(`14s3 the race of z14j-s1 at 45.29 to 45.54 min: the body's set made between the view and the model's crafts: ${arm} (rep ${i + 1})`, { timeout: 300_000 }, async () => {
    craftWindowKnobs.skip = arm === "fix";
    for (const [item, n] of [["iron_ingot", 43], ["iron_pickaxe", 1], ["stone_sword", 1], ["shield", 1], ["water_bucket", 1], ["stick", 8], ["oak_planks", 16], ["crafting_table", 1], ["cooked_beef", 16]] as const) {
      await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    }
    await eventually(() => (inv().iron_ingot ?? 0) === 43 && (inv().cooked_beef ?? 0) >= 16, "the kit", 10000);
    await readyShield(arena.bot);
    // 1. the view: a program's result with no iron armour.
    const view = await arena.body.runProgram("return mc.inventory();", { timeoutMs: 30000 });
    assert.equal(view.status, "ok");
    // 2. the quiet moments: the body's set (and its sword) of the ingots.
    arena.body.reflexes.start();
    try {
      await eventually(() => PIECES.every((p) => (inv()[p] ?? 0) >= 1), "the body's set and sword", 120_000);
      await sleep(3000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const afterBody = inv();
    // 3. the model's program of the run.
    const program = await arena.body.runProgram(
      `const out = {};
       for (const item of ${JSON.stringify(PIECES)}) {
         try { const r = await mc.craft(item, 1); out[item] = r.skipped ? "skipped: " + r.skipped.words : "crafted " + r.crafted.count; }
         catch (e) { out[item] = "error: " + String(e.message).slice(0, 80); }
       }
       return out;`,
      { timeoutMs: 120_000 }
    );
    const afterModel = inv();
    // 4. a second helmet on purpose, the set in the view.
    const again = await arena.body.runProgram(`const r = await mc.craft("iron_helmet", 1); return { crafted: r.crafted.count, skipped: r.skipped ? r.skipped.count : 0 };`, { timeoutMs: 60000 });
    const end = inv();
    const pieces = Object.fromEntries(PIECES.map((p) => [p, afterModel[p] ?? 0]));
    console.log(
      `MEASURE race14s3 ${arm} ${i + 1} ${JSON.stringify({
        ingots: { start: 43, afterBody: afterBody.iron_ingot ?? 0, afterModel: afterModel.iron_ingot ?? 0, end: end.iron_ingot ?? 0 },
        pieces,
        twice: PIECES.filter((p) => (afterModel[p] ?? 0) >= 2).length,
        crafts: program.value,
        again: again.value ?? again.error?.message,
        helmetsEnd: end.iron_helmet ?? 0
      })}`
    );
    assert.equal(program.status, "ok", JSON.stringify(program.error));
    // Step 4 where the ingots allow it (the line's crafts again leave 1): a helmet asked for on purpose, the set seen, crafted.
    if ((afterModel.iron_ingot ?? 0) >= 5) {
      assert.equal(again.status, "ok", JSON.stringify(again.error));
      assert.equal((end.iron_helmet ?? 0) - (afterModel.iron_helmet ?? 0), 1, "a helmet asked for on purpose, the set seen: crafted");
    }
    if (arm === "fix") {
      for (const p of PIECES) assert.equal(afterModel[p] ?? 0, 1, `${p}: none crafted twice (${JSON.stringify(program.value)})`);
      assert.equal(afterModel.iron_ingot ?? 0, afterBody.iron_ingot ?? 0, "no ingot spent by the model's program");
    } else assert.ok(PIECES.some((p) => (afterModel[p] ?? 0) >= 2), `the line crafts again (${JSON.stringify(program.value)})`);
  });
});
