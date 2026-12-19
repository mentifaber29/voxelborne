// Round 19j2 on the server (docs/phases/19j2.md): the Nether's food gate 40 on the first way in of the End run
// (netherFirstFood.ts, the owner's word of 2026-12-04; firstNetherFoodKnobs.gate, off: the line's 16). The kit: the full set
// (iron armour worn, an iron sword, 3 shields, 2 stone pickaxes, 2 boats, the reserve's 12 iron ingots, a flint and steel, a
// water bucket, cobblestone, wood, coal) with 16 cooked beef, a lit nether portal by the bot, the End run's mode on and the
// bot never in the Nether. Cases (FOOD19J2, both by default):
//   gate  mc.enterPortal() as the model calls it: the line goes in with 16; the fix is refused (missing_kit, "only 16 of 40
//         food"), stays in the overworld, then with 24 more (40) goes in; back home with 16 again (a later way in) it goes in;
//         outside the End run (the mode off, the fix) 16 goes in.
//   walk  the bot walked into the portal (mc.goTo, the reflexes on) with 16: the line's trip goes through; the fix's reflex
//         steps it out with the 40's words.
// One MEASURE line a rep; FOOD19J2_REPS (default 2) reps of each arm, line and fix in turn.
// Run with: npx tsx tools/coordinator/lockrun.ts 7 "19j2 gate" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/netherFirstFood19j2.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { firstNetherFoodKnobs, netherFoodGateOf, setNetherEntered } from "./netherFirstFood";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.FOOD19J2 ?? "gate,walk").split(",").filter(Boolean);
const REPS = Number(process.env.FOOD19J2_REPS ?? 2);

let arena: Arena;
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const where = (): string => String(arena.bot.game.dimension).replace(/^minecraft:/, "");

function measure(c: string, arm: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE food19j2 ${c} ${arm} ${rep} ${JSON.stringify(data)}`);
}

/** Back in the overworld at the arena (a case may end in the Nether). */
async function home(): Promise<void> {
  if (!/nether/.test(String(arena.bot.game.dimension))) return;
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
  await eventually(() => /overworld/.test(String(arena.bot.game.dimension)), "back in the overworld", 20000);
  await sleep(2000);
}

/** The full set with `meals` cooked beef. */
async function kit(meals: number): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["iron_sword", 1], ["shield", 2], ["stone_pickaxe", 2], ["oak_boat", 2], ["cooked_beef", meals], ["flint_and_steel", 1], ["water_bucket", 1], ["cobblestone", 64], ["oak_log", 10], ["stick", 4], ["crafting_table", 1], ["coal", 21], ["iron_ingot", 12]] as const) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => inventoryCount(arena.bot, "iron_ingot") >= 12 && inventoryCount(arena.bot, "cooked_beef") >= meals, "the kit", 10000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
}

/** A lit frame with its opening's lower cells at `lo` and `lo + (1, 0, 0)`, the axis x (netherGate14s3.itest's). */
async function portalAt(lo: { x: number; y: number; z: number }): Promise<void> {
  await run(`fill ${lo.x - 1} ${lo.y - 1} ${lo.z} ${lo.x + 2} ${lo.y + 3} ${lo.z} minecraft:obsidian`);
  await run(`fill ${lo.x} ${lo.y} ${lo.z} ${lo.x + 1} ${lo.y + 2} ${lo.z} minecraft:air`);
  await run(`fill ${lo.x} ${lo.y} ${lo.z} ${lo.x + 1} ${lo.y + 2} ${lo.z} minecraft:nether_portal[axis=x]`);
  await eventually(() => arena.bot.blockAt(new Vec3(lo.x, lo.y + 1, lo.z))?.name === "nether_portal", "the portal lit", 10000);
}

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const said = (r: Result): Record<string, unknown> => ({ status: r.status, code: r.error?.code ?? null, words: r.error?.message?.slice(0, 260) ?? null });

before(async () => {
  arena = await openArena("Food19j2");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  firstNetherFoodKnobs.gate = true;
  setEndRun(arena?.bot ?? {}, false);
  await home().catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (arena) {
    await arena.reset().catch(() => undefined);
    await arena.close();
  }
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await home();
  await arena.reset();
  // The End run, the bot never in the Nether (the arena's bot of the earlier tests has been).
  setEndRun(arena.bot, true);
  setNetherEntered(arena.bot, false);
});

const arms: string[] = [];
for (let i = 0; i < REPS; i++) arms.push("line", "fix");

if (ONLY.includes("gate")) {
  arms.forEach((arm, i) => {
    test(`19j2 the gate: the full set with 16 meals, the End run's first way in, mc.enterPortal(): ${arm} (rep ${i + 1})`, { timeout: 300_000 }, async () => {
      firstNetherFoodKnobs.gate = arm === "fix";
      const lo = arena.at(4, 0, 3);
      await portalAt(lo);
      await kit(16);
      const gateBefore = netherFoodGateOf(arena.bot);
      const first = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
      const firstWhere = where();
      const data: Record<string, unknown> = { gate: gateBefore, first: { ...said(first), where: firstWhere } };
      if (arm === "line") {
        measure("gate", arm, i + 1, data);
        assert.equal(gateBefore, 16);
        assert.equal(firstWhere, "the_nether", JSON.stringify(first.error));
        return;
      }
      assert.equal(gateBefore, 40);
      assert.equal(first.error?.code, "missing_kit", JSON.stringify(first));
      assert.match(first.error?.message ?? "", /^not into the Nether without the full set \(.*a shield, 40 food \(meat cooked; on the first way in of a run for the dragon, 16 on the later ones\) and a boat\): only 16 of 40 food \(16 of it cooked meat\)\. Make first: food, 40 or more, all of it in one go/);
      assert.equal(firstWhere, "overworld");
      // 24 more: 40 carried, in.
      await arena.cmd("give {bot} minecraft:cooked_beef 24");
      await eventually(() => inventoryCount(arena.bot, "cooked_beef") >= 40, "40 cooked beef", 8000);
      const second = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
      const secondWhere = where();
      // A later way in: home, the kit with 16 again, a portal again (the reset clears it).
      await home();
      await arena.reset();
      await portalAt(lo);
      await kit(16);
      const gateLater = netherFoodGateOf(arena.bot);
      const third = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
      const thirdWhere = where();
      // Outside the End run: 16, as before.
      await home();
      await arena.reset();
      setNetherEntered(arena.bot, false);
      setEndRun(arena.bot, false);
      await portalAt(lo);
      await kit(16);
      const gateOff = netherFoodGateOf(arena.bot);
      const fourth = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
      const fourthWhere = where();
      measure("gate", arm, i + 1, { ...data, with40: { ...said(second), where: secondWhere }, later: { gate: gateLater, ...said(third), where: thirdWhere }, noEndRun: { gate: gateOff, ...said(fourth), where: fourthWhere } });
      assert.equal(secondWhere, "the_nether", JSON.stringify(second.error));
      assert.equal(gateLater, 16);
      assert.equal(thirdWhere, "the_nether", JSON.stringify(third.error));
      assert.equal(gateOff, 16);
      assert.equal(fourthWhere, "the_nether", JSON.stringify(fourth.error));
    });
  });
}

if (ONLY.includes("walk")) {
  arms.forEach((arm, i) => {
    test(`19j2 the walk into the portal with 16 meals (the reflexes on), the End run's first way in: ${arm} (rep ${i + 1})`, { timeout: 240_000 }, async () => {
      firstNetherFoodKnobs.gate = arm === "fix";
      const lo = arena.at(4, 0, 3);
      await portalAt(lo);
      await kit(16);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      let walk: Result;
      try {
        walk = await arena.body.runProgram(`await mc.goTo(${JSON.stringify(lo)}, { range: 0 }); await mc.wait(7000); return mc.observe().dimension;`, { timeoutMs: 30000 });
        await arena.body.reflexes.settled();
      } finally {
        arena.body.reflexes.stop();
      }
      await sleep(1500);
      const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      const out = lines.find((l) => l.startsWith("out_of_portal"));
      measure("walk", arm, i + 1, { where: where(), status: walk.status, outOfPortal: out?.slice(0, 300) ?? null });
      if (arm === "line") {
        assert.equal(where(), "the_nether", lines.join(" | "));
        assert.equal(out, undefined);
      } else {
        assert.equal(where(), "overworld", lines.join(" | "));
        assert.match(out ?? "", /^out_of_portal: .*stepped out of it; not into the Nether without the full set \(.*40 food .*\): only 16 of 40 food/);
      }
    });
  });
}
