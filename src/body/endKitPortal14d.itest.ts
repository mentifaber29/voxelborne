// Round 14d (docs/phases/14d.md), the End's kit made at the portal (endKit.ts endKitAtPortal: no barrier, the owner's word):
// z13i-s3's kit at the portal room (298.8 min) with no arrow, in the arena with two walls of stone bricks beside the bot
// (the stronghold's), the hunger bar at 14. What the body makes before the step in: the spare (7p's, its sticks of mixed
// planks), the stone bricks mined to 192 blocks, a third pickaxe for the uses, a meal. END_KIT=off and on.
// Every line the record reads is printed as ENDKIT14D_PORTAL {...}.
// 14d2 (docs/phases/14d2.md): the meal's packets traced (testing/mealTrace.ts), printed from the last consume() on; the
// meal counted (a beef fewer, its end_kit line). The meal failed here twice on 14d ("did not rise (still 14/20)"): eat let
// go when mineflayer's consume() resolved at the use's start, the server's meal still going on.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { setEndRun } from "./bowLock";
import { endKitAtPortal, endKitNeeds, endKitPickaxeKnobs, endKitViewOf } from "./endKit";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { traceMeal } from "./testing/mealTrace";

let arena: Arena;
const say = (what: string, data: Record<string, unknown>): void => console.log(`ENDKIT14D_PORTAL ${JSON.stringify({ what, ...data })}`);

before(async () => {
  arena = await openArena("PortalKit14d");
  await arena.cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
  setEndRun(arena.bot, false);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

async function give(item: string, n: number): Promise<void> {
  const name = item.replace(/\[.*$/, "");
  const had = carried()[name] ?? 0;
  await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => (carried()[name] ?? 0) >= had + n, `${n} ${item}`, 5000);
}

for (const kit of ["off", "on"]) {
  test(`14d z13i-s3's kit at the portal with no arrow, END_KIT=${kit}: the spare, the blocks, the uses, a meal`, async () => {
    process.env.END_KIT = kit;
    // tower1c: its spare and one stone pickaxe make the gate's way, and with END_KIT_PICKAXE_WAY on no brick is mined; 14d's
    // kit is measured with it off (tower1.itest.ts measures tower1c).
    endKitPickaxeKnobs.endStone = false;
    setEndRun(arena.bot, true);
    try {
      for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
      const a = arena.at.bind(arena);
      for (const dz of [4, -4]) {
        const lo = a(-6, 0, dz);
        const hi = a(6, 3, dz);
        await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone_bricks`);
      }
      await give("stone_pickaxe[damage=1]", 1);
      await give("cobblestone", 64);
      await give("netherrack", 25);
      await give("dirt", 18);
      for (const p of ["oak_planks", "crimson_planks", "warped_planks"]) await give(p, 1);
      await give("crafting_table", 1);
      await give("iron_sword", 1);
      await give("cooked_beef", 26);
      await arena.cmd("effect give {bot} minecraft:hunger 20 120 true");
      await eventually(() => arena.bot.food <= 14, "the bar down to 14", 30000).catch(() => undefined);
      await arena.cmd("effect clear {bot} minecraft:hunger");
      await sleep(500);
      const before = endKitNeeds(endKitViewOf(arena.bot));
      const t0 = Date.now();
      const trace = traceMeal(arena.bot);
      const done = await endKitAtPortal(arena.body.context()).finally(() => trace.stop());
      const after = endKitNeeds(endKitViewOf(arena.bot));
      const c = carried();
      const lines = trace.lines();
      const lastMeal = lines.map((l) => l.includes("consume() called")).lastIndexOf(true);
      say("portal", { kit, seconds: Math.round((Date.now() - t0) / 100) / 10, before, after, food: arena.bot.food, stone_pickaxe: c.stone_pickaxe ?? 0, cooked_beef: c.cooked_beef ?? 0, done, meal: lastMeal < 0 ? [] : lines.slice(Math.max(0, lastMeal - 8), lastMeal + 40) });
      if (kit === "on") {
        assert.ok(after.good >= 2, `the spare made: ${done.join(" | ")}`);
        assert.ok(after.blocks > before.blocks, `stone bricks mined: ${done.join(" | ")}`);
        assert.ok(arena.bot.food >= 18, `fed: ${arena.bot.food}`);
        assert.ok((c.cooked_beef ?? 0) < 26 && done.some((l) => /^ate cooked_beef before the step in/.test(l)), `the meal counted: ${c.cooked_beef ?? 0} beef, ${done.join(" | ")}`);
      } else {
        assert.deepEqual(done, []);
        assert.equal(c.stone_pickaxe ?? 0, 1);
      }
    } finally {
      delete process.env.END_KIT;
      endKitPickaxeKnobs.endStone = true;
      setEndRun(arena.bot, false);
    }
  });
}
