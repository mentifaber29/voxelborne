// Round 14s on the server (docs/phases/14s.md), part 1: the owner's iron reserve (ironBudget.ts IRON_RESERVE,
// ironReserveKnobs.reserve; off: the line). z14c-s3 (line d64ef2a1, server 3) carried 15 raw iron and 16 coal into the
// Nether and never an ingot; there every pickaxe after 131.5 min was of wood, the 12 logs went to 1 plank, and back at
// y -55 that plank made no stick. Two drills, line and fix in turn:
//   smelt   before the Nether (112.9 min): the trace's kit in the arena (the iron set worn, the iron pickaxe at 22 % and the
//           stone one at 49 %, the iron sword, 4 shields, a water bucket, 15 raw iron, 16 coal, 64 cobblestone, a crafting
//           table, the wood), the reflexes on, no program, SMELT_MS: the ingots and the raw iron at the end.
//   nether  in the Nether at 131.6 min, both pickaxes broken: a walled crimson nylium site, the trace's kit there (the fix
//           with the reserve smelted: 6 ingots and 9 raw iron; the line 15 raw iron; its 3 doors), the reflexes on, a quiet moment, then
//           a program digging 6 netherrack: the pickaxe made and the wood it took.
// One MEASURE line a rep. IRON14S (a comma list, both by default), IRON14S_REPS (default 2) reps of each arm.
// 16b: the reserve as the tree has it (ironReserveOf: 10, more than one furnace load between programs, so the fix's smelt is
// given SMELT_MS + 60 s for the second load); IRON14S_SWORD=off runs it on the line's 8 (ironReserveKnobs.sword).
// Run with: npx tsx tools/coordinator/lockrun.ts 11 "14s iron reserve" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/ironReserve14s.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { ironReserveKnobs, ironReserveOf } from "./ironBudget";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { woodReserve } from "./woodReserve";

const ONLY = (process.env.IRON14S ?? "smelt,nether").split(",").filter(Boolean);
const REPS = Number(process.env.IRON14S_REPS ?? 2);
const SMELT_MS = Number(process.env.IRON14S_SMELT_MS ?? 150_000);
ironReserveKnobs.sword = (process.env.IRON14S_SWORD ?? "on") !== "off";
const SITE = { x: 1720, z: 1720, top: 40, half: 8 };

let arena: Arena;
const inv = (): Record<string, number> => countInventory(arena.bot.inventory.slots);
const nether = (c: string): Promise<string> => inDim("the_nether", c);

function measure(drill: string, arm: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE iron14s ${drill} ${arm} ${rep} ${JSON.stringify(data)}`);
}

async function give(items: ReadonlyArray<readonly [string, number]>): Promise<void> {
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const last = items[items.length - 1][0].replace(/\[.*$/, "");
  await eventually(() => (inv()[last] ?? 0) > 0, "the kit", 8000);
}

async function wear(head: string): Promise<void> {
  for (const [slot, item] of [["head", head], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
}

function reflexLines(cursor: number): string[] {
  return arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${String(e.detail).slice(0, 220)}`] : []));
}

before(async () => {
  arena = await openArena("Iron14s");
  useArena(arena);
  await arena.cmd("difficulty easy");
});

after(async () => {
  ironReserveKnobs.reserve = true;
  arena?.body.reflexes.stop();
  setEndRun(arena.bot, false);
  if (arena && /nether/.test(String(arena.bot.game.dimension))) {
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`).catch(() => undefined);
    await sleep(2000);
  }
  await nether(`forceload remove ${SITE.x - SITE.half - 1} ${SITE.z - SITE.half - 1} ${SITE.x + SITE.half + 1} ${SITE.z + SITE.half + 1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (/nether/.test(String(arena.bot.game.dimension))) {
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
    await eventually(() => /overworld/.test(String(arena.bot.game.dimension)), "back in the overworld", 20000);
    await sleep(1500);
  }
  await arena.reset();
});

const arms = (): string[] => {
  const out: string[] = [];
  for (let i = 0; i < REPS; i++) out.push("line", "fix");
  return out;
};

if (ONLY.includes("smelt")) {
  arms().forEach((arm, i) => {
    test(`14s before the Nether (112.9 min): the quiet moments with 15 raw iron and 16 coal, ${arm} (rep ${i + 1})`, async () => {
      ironReserveKnobs.reserve = arm === "fix";
      await wear("iron_helmet");
      await give([
        ["iron_pickaxe[minecraft:damage=195]", 1], ["stone_pickaxe[minecraft:damage=67]", 1], ["iron_sword", 1], ["golden_helmet", 1], ["shield", 3], ["water_bucket", 1], ["flint_and_steel", 1],
        ["coal", 16], ["cobblestone", 64], ["crafting_table", 1], ["oak_log", 9], ["birch_log", 2], ["spruce_log", 1], ["oak_planks", 6], ["stick", 3], ["cooked_porkchop", 28], ["raw_iron", 15]
      ]);
      await sleep(1500);
      const cursor = arena.body.events.cursor();
      const t0 = Date.now();
      arena.body.reflexes.start();
      try {
        while (Date.now() - t0 < SMELT_MS + (arm === "fix" ? 60_000 : 0)) {
          await sleep(1000);
          if (arm === "fix" && (inv().iron_ingot ?? 0) >= ironReserveOf()) break;
        }
        await sleep(8000);
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const c = inv();
      const lines = reflexLines(cursor);
      measure("smelt", arm, i + 1, { seconds: Math.round((Date.now() - t0) / 1000), iron_ingot: c.iron_ingot ?? 0, raw_iron: c.raw_iron ?? 0, coal: c.coal ?? 0, furnace: c.furnace ?? 0, reactions: [...new Set(lines.map((l) => l.split(":")[0]))], cook: lines.filter((l) => l.startsWith("cook")).slice(-2) });
      if (arm === "fix") assert.equal(c.iron_ingot ?? 0, ironReserveOf(), lines.join(" | "));
      else assert.equal(c.iron_ingot ?? 0, 0, lines.join(" | "));
    });
  });
}

async function buildSite(): Promise<void> {
  const { x, z, top, half } = SITE;
  await nether(`forceload add ${x - half - 1} ${z - half - 1} ${x + half + 1} ${z + half + 1}`);
  await fillIn("the_nether", { x: x - half - 1, y: top - 2, z: z - half - 1 }, { x: x + half + 1, y: top + 9, z: z + half + 1 }, "minecraft:barrier");
  await fillIn("the_nether", { x: x - half, y: top, z: z - half }, { x: x + half, y: top + 8, z: z + half }, "minecraft:air");
  await fillIn("the_nether", { x: x - half, y: top - 1, z: z - half }, { x: x + half, y: top - 1, z: z + half }, "minecraft:crimson_nylium");
  // The netherrack to dig: a wall 2 east of the bot, 3 wide and 2 high.
  await fillIn("the_nether", { x: x + 2, y: top, z: z - 1 }, { x: x + 2, y: top + 1, z: z + 1 }, "minecraft:netherrack");
  await nether(`kill @e[type=!minecraft:player,x=${x - half - 1},y=${top - 2},z=${z - half - 1},dx=${2 * half + 2},dy=12,dz=${2 * half + 2}]`);
}

if (ONLY.includes("nether")) {
  arms().forEach((arm, i) => {
    test(`14s in the Nether at 131.6 min, both pickaxes broken, 6 netherrack to dig: ${arm} (rep ${i + 1})`, async () => {
      ironReserveKnobs.reserve = arm === "fix";
      await buildSite();
      await nether(`tp ${arena.bot.username} ${SITE.x + 0.5} ${SITE.top} ${SITE.z + 0.5} -90 0`);
      await eventually(() => /nether/.test(String(arena.bot.game.dimension)) && Math.abs(arena.bot.entity.position.x - (SITE.x + 0.5)) < 0.4 && arena.bot.entity.onGround, "at the Nether site", 20000);
      setEndRun(arena.bot, true);
      await wear("golden_helmet");
      const iron: Array<readonly [string, number]> = arm === "fix" ? [["iron_ingot", 6], ["raw_iron", 9]] : [["raw_iron", 15]];
      await give([
        ["iron_sword", 1], ["iron_helmet", 1], ["shield", 3], ["water_bucket", 1], ["flint_and_steel", 1], ["coal", 16], ["crafting_table", 1], ["oak_log", 9], ["birch_log", 2],
        ["spruce_log", 1], ["oak_planks", 6], ["stick", 3], ["netherrack", 82], ["cooked_porkchop", 28], ["blaze_rod", 7], ["spruce_door", 3], ...iron
      ]);
      await sleep(1500);
      const woodBefore = woodReserve(inv()).planks;
      const cursor = arena.body.events.cursor();
      const t0 = Date.now();
      arena.body.reflexes.start();
      let status = "";
      try {
        await sleep(12_000); // the quiet moment before the next program
        const r = await arena.body.runProgram(
          `for (const dz of [-1, 0, 1]) for (const dy of [0, 1]) { const p = { x: ${SITE.x + 2}, y: ${SITE.top} + dy, z: ${SITE.z} + dz }; if (mc.blockAt(p)?.name === "netherrack") await mc.mine(p, { vein: false }); } return mc.inventory();`,
          { timeoutMs: 120_000 }
        );
        status = r.status === "ok" ? "ok" : `${r.status}: ${r.error?.message?.slice(0, 160) ?? ""}`;
        await sleep(6000);
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        setEndRun(arena.bot, false);
      }
      const c = inv();
      const lines = reflexLines(cursor);
      const picks = Object.fromEntries(Object.entries(c).filter(([n]) => n.endsWith("_pickaxe")));
      const dug = ["-1", "0", "1"].flatMap((dz) => [0, 1].map((dy) => arena.bot.blockAt(new Vec3(SITE.x + 2, SITE.top + dy, SITE.z + Number(dz)))?.name)).filter((n) => n !== "netherrack").length;
      measure("nether", arm, i + 1, {
        seconds: Math.round((Date.now() - t0) / 1000),
        status,
        pickaxes: picks,
        iron_ingot: c.iron_ingot ?? 0,
        wood: { before: woodBefore, after: woodReserve(c).planks },
        dug,
        made: lines.filter((l) => /pickaxe/.test(l) && /made/.test(l)).map((l) => l.slice(0, 160))
      });
      if (arm === "fix") assert.ok((picks.iron_pickaxe ?? 0) >= 1 && !picks.wooden_pickaxe, JSON.stringify({ picks, lines }));
      else assert.ok((picks.wooden_pickaxe ?? 0) >= 1, JSON.stringify({ picks, lines }));
    });
  });
}
