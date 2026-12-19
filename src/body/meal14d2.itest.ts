// Round 14d2 (docs/phases/14d2.md): the meal that "did not raise the bar" (14d's endKitPortal14d, the bar at 14, and z11l-s5,
// z11u-s1, z13c-s3 in runs). One meal by food.ts eat with the meal's packets traced (testing/mealTrace.ts), the food where
// the test puts it: "hotbar" (the beef the first stack given, in the hotbar), "bag" (nine stacks before it, the beef in the
// main inventory as at 14d's portal), "bag-late" (the same, eaten 5 s after the hunger effect is cleared), "pickup" (the bag's,
// a drop at the feet picked up 0.6 s into the meal), "give" (the bag's, a cobblestone given as the use goes out: a slot
// update a tick or two into the server's 32, on which mineflayer's consume() resolves), "bag-tool" (the bag's, the held
// slot a worn stone pickaxe that the swap puts in the bag, as at 14d's portal: the server sends that slot again). The bar
// is taken down as 14d's test took it (a strong hunger effect, cleared). Every line the record reads is printed as
// MEAL14D2 {...}.
// MEAL14D2 (a comma list of the cases; default all) picks the cases.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "14d2 meal" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/meal14d2.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eat } from "./food";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { traceMeal } from "./testing/mealTrace";

let arena: Arena;
const ONLY = (process.env.MEAL14D2 ?? "hotbar,bag,bag-late,pickup,give,bag-tool").split(",").map((s) => s.trim()).filter(Boolean);
const say = (what: string, data: Record<string, unknown>): void => console.log(`MEAL14D2 ${JSON.stringify({ what, ...data })}`);

before(async () => {
  arena = await openArena("Meal14d2");
  await arena.cmd("difficulty easy");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

async function give(item: string, n: number): Promise<void> {
  const name = item.replace(/\[.*$/, "");
  const had = inventoryCount(arena.bot, name);
  await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(arena.bot, name) >= had + n, `${n} ${item}`, 5000);
}

const FILLERS = ["cobblestone", "netherrack", "dirt", "oak_planks", "crimson_planks", "warped_planks", "crafting_table", "iron_sword", "stone_pickaxe"];

for (const kind of ["hotbar", "bag", "bag-late", "pickup", "give", "bag-tool"]) {
  if (!ONLY.includes(kind)) continue;
  test(`14d2 one meal with the beef in the ${kind}: the bar risen and the beef counted`, async () => {
    if (kind === "hotbar") await give("cooked_beef", 26);
    // "bag-tool": the held slot a worn stone pickaxe (as at 14d's portal after its mining), the swap puts it in the bag.
    if (kind === "bag-tool") await give("stone_pickaxe[damage=76]", 1);
    for (const item of kind === "bag-tool" ? FILLERS.filter((i) => i !== "stone_pickaxe") : FILLERS) await give(item, item === "crafting_table" || item.endsWith("_sword") || item.endsWith("_pickaxe") ? 1 : 8);
    if (kind !== "hotbar") await give("cooked_beef", 26);
    if (kind === "bag-tool") {
      arena.bot.setQuickBarSlot(0);
      await eventually(() => arena.bot.heldItem?.name === "stone_pickaxe", "the worn pickaxe in hand", 3000);
    }
    const slot = arena.bot.inventory.slots.findIndex((s, i) => i >= 9 && s?.name === "cooked_beef");
    await arena.cmd("effect give {bot} minecraft:hunger 20 120 true");
    await eventually(() => arena.bot.food <= 14, "the bar down to 14", 30000).catch(() => undefined);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    await sleep(kind === "bag-late" ? 5000 : 500);
    const from = { food: arena.bot.food, beef: inventoryCount(arena.bot, "cooked_beef") };
    // "give": a slot update the moment the use goes out (a cobblestone given): mineflayer's consume() resolves on it, a
    // tick or two into the server's 32.
    const trace = traceMeal(arena.bot, kind === "give" ? { onUse: () => void arena.cmd("give {bot} minecraft:cobblestone 1").catch(() => undefined) } : {});
    // "pickup": a block's drop at the feet, picked up 0.6 s into the meal (as the bricks mined at 14d's portal, a run's
    // dig): one slot update while the server eats.
    if (kind === "pickup") {
      const p = arena.bot.entity.position;
      await arena.cmd(`execute in minecraft:overworld run summon minecraft:item ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} {Item:{id:"minecraft:cobblestone",count:1},PickupDelay:12}`);
    }
    const t0 = Date.now();
    let outcome: string;
    try {
      const r = await eat(arena.body.context());
      outcome = `ok: ate ${r.ate}, the bar ${r.food}`;
    } catch (error) {
      outcome = `error: ${error instanceof Error ? error.message : String(error)}`;
    }
    const ms = Date.now() - t0;
    const atEnd = { food: arena.bot.food, beef: inventoryCount(arena.bot, "cooked_beef") };
    await sleep(3000);
    const later = { food: arena.bot.food, beef: inventoryCount(arena.bot, "cooked_beef") };
    const lines = trace.stop();
    say("meal", { kind, slot, from, outcome, ms, atEnd, later3s: later, trace: lines });
    assert.ok(outcome.startsWith("ok"), `${outcome} (trace: ${lines.join(" | ")})`);
    assert.ok(atEnd.food > from.food && atEnd.beef === from.beef - 1, `the bar risen and the beef counted: ${JSON.stringify({ from, atEnd })}`);
  });
}
