// Round 19j3 on the server (docs/phases/19j3.md), the owner's word of 2026-12-04 on 19j2's questions:
//   restart  (question 1) the first way into the Nether kept on disk per world and bot (brain/memory/netherRecord.ts,
//            netherFirstFood.ts keepNetherBook; firstNetherFoodKnobs.disk, off: the line, the book of the process only).
//            A bot of the End run handed its record through the brain's seam (brainBody keepNetherRecord, as loop.ts does at a
//            task's start) goes into the Nether the first time with 40 meals (mc.enterPortal); it goes home and leaves (the
//            process ends). A new bot object of the same name joins (a restart of npm run agent), is handed the record of the
//            same memory directory and goes to the portal with the full set and 16 meals: the line asks the 40 again
//            (missing_kit), the fix reads the record and goes in (the gate 16). The fix then joins once more with a fresh
//            memory directory (an eval run's): the 40 again.
//   observe  (question 3) the observation of a bot of the End run never in the Nether with a stone pickaxe and sword, no
//            armour, no shield and 10 meals: the fix's FOOD AHEAD line names the first way in's 40 (render.ts foodAheadLine,
//            foodAheadLineKnobs.early); the line's has none.
// One MEASURE line a rep; FOOD19J3_REPS (default 2) reps of each arm, line and fix in turn (FOOD19J3_ARMS: the arms).
// Run with: MC_SERVER=9 npx tsx tools/coordinator/lockrun.ts 9 "19j3 restart" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/netherFirstFood19j3.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { Vec3 } from "vec3";
import { brainBody } from "../brain/brainBody";
import { netherRecordOf } from "../brain/memory/netherRecord";
import { renderObservation, foodAheadLineKnobs } from "../brain/render";
import { TaskStore } from "../brain/tasks/store";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { firstNetherFoodKnobs, netherFoodGateOf } from "./netherFirstFood";
import { observe } from "./observe";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.FOOD19J3 ?? "restart,observe").split(",").filter(Boolean);
const REPS = Number(process.env.FOOD19J3_REPS ?? 2);
/** The arms run (FOOD19J3_ARMS=line: the line's alone). */
const ARMS = (process.env.FOOD19J3_ARMS ?? "line,fix").split(",").filter(Boolean);
const NAME = "Food19j3";
const WORLD = "itest-19j3";

let open: Arena | null = null;

function measure(c: string, arm: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE food19j3 ${c} ${arm} ${rep} ${JSON.stringify(data)}`);
}

const where = (a: Arena): string => String(a.bot.game.dimension).replace(/^minecraft:/, "");

/** Back in the overworld at the arena (a case may end in the Nether). */
async function home(a: Arena): Promise<void> {
  if (!/nether/.test(String(a.bot.game.dimension))) return;
  await a.cmd(`execute in minecraft:overworld run tp {bot} ${a.origin.x + 0.5} ${a.origin.y} ${a.origin.z + 0.5}`);
  await eventually(() => /overworld/.test(String(a.bot.game.dimension)), "back in the overworld", 20000);
  await sleep(2000);
}

/** A process's bot: a new bot object of the same name (openArena joins anew), the End run's mode on. */
async function join(): Promise<Arena> {
  const a = await openArena(NAME);
  open = a;
  await a.cmd("gamerule spawn_mobs false");
  setEndRun(a.bot, true);
  return a;
}

/** The process ends: home first, so the next one joins in the overworld. */
async function leave(a: Arena): Promise<void> {
  await home(a).catch(() => undefined);
  await a.reset().catch(() => undefined);
  await a.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await a.close();
  open = null;
  await sleep(1500);
}

/** The full set with `meals` cooked beef (19j2's itest kit). */
async function kit(a: Arena, meals: number): Promise<void> {
  await a.cmd("clear {bot}");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await a.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await a.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["iron_sword", 1], ["shield", 2], ["stone_pickaxe", 2], ["oak_boat", 2], ["cooked_beef", meals], ["flint_and_steel", 1], ["water_bucket", 1], ["cobblestone", 64], ["oak_log", 10], ["stick", 4], ["crafting_table", 1], ["coal", 21], ["iron_ingot", 12]] as const) {
    await a.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => inventoryCount(a.bot, "iron_ingot") >= 12 && inventoryCount(a.bot, "cooked_beef") >= meals, "the kit", 10000);
}

/** A lit frame with its opening's lower cells at `lo` and `lo + (1, 0, 0)`, the axis x (19j2's itest). */
async function portalAt(a: Arena, lo: { x: number; y: number; z: number }): Promise<void> {
  const run = (c: string): Promise<string> => a.cmd(`execute in minecraft:overworld run ${c}`);
  await run(`fill ${lo.x - 1} ${lo.y - 1} ${lo.z} ${lo.x + 2} ${lo.y + 3} ${lo.z} minecraft:obsidian`);
  await run(`fill ${lo.x} ${lo.y} ${lo.z} ${lo.x + 1} ${lo.y + 2} ${lo.z} minecraft:air`);
  await run(`fill ${lo.x} ${lo.y} ${lo.z} ${lo.x + 1} ${lo.y + 2} ${lo.z} minecraft:nether_portal[axis=x]`);
  await eventually(() => a.bot.blockAt(new Vec3(lo.x, lo.y + 1, lo.z))?.name === "nether_portal", "the portal lit", 10000);
}

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const said = (r: Result): Record<string, unknown> => ({ status: r.status, code: r.error?.code ?? null, words: r.error?.message?.slice(0, 400) ?? null });

/** To the portal with `meals` and mc.enterPortal() as the model calls it: the gate read before, where it ended. */
async function wayIn(a: Arena, meals: number): Promise<Record<string, unknown>> {
  const lo = a.at(4, 0, 3);
  await portalAt(a, lo);
  await kit(a, meals);
  const gate = netherFoodGateOf(a.bot);
  const r = await a.body.runProgram("return await mc.enterPortal();", { timeoutMs: 90000 });
  return { gate, ...said(r), where: where(a) };
}

after(async () => {
  firstNetherFoodKnobs.disk = true;
  foodAheadLineKnobs.early = true;
  if (open) await leave(open).catch(() => undefined);
});

const arms: string[] = [];
for (let i = 0; i < REPS; i++) arms.push(...ARMS);

if (ONLY.includes("restart")) {
  arms.forEach((arm, i) => {
    test(`19j3 a restart after the first way in: the record on disk read by a new bot object: ${arm} (rep ${Math.floor(i / ARMS.length) + 1})`, { timeout: 420_000 }, async () => {
      firstNetherFoodKnobs.disk = arm === "fix";
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-19j3-"));
      const recordOf = (dir: string) => netherRecordOf(TaskStore.open(dir, WORLD, NAME));
      // The first process: the record handed over at the task's start, the first way in with 40 meals.
      const first = await join();
      brainBody(first.body).keepNetherRecord?.(recordOf(root));
      const firstIn = await wayIn(first, 40);
      const file = recordOf(root)!.file;
      const written = fs.existsSync(file);
      await leave(first);
      // The restart: a new bot object of the same name, the record of the same memory directory, the full set with 16 meals.
      const again = await join();
      brainBody(again.body).keepNetherRecord?.(recordOf(root));
      const later = await wayIn(again, 16);
      await leave(again);
      const data: Record<string, unknown> = { firstIn, written, later };
      if (arm === "line") {
        measure("restart", arm, Math.floor(i / ARMS.length) + 1, data);
        assert.equal(firstIn.where, "the_nether", JSON.stringify(firstIn));
        assert.equal(written, false);
        assert.equal(later.gate, 40, "the 40 asked again after the restart");
        assert.equal(later.code, "missing_kit", JSON.stringify(later));
        assert.match(String(later.words), /only 16 of 40 food/);
        assert.equal(later.where, "overworld");
        return;
      }
      // An eval run's memory: a fresh directory, nothing in it.
      const fresh = await join();
      brainBody(fresh.body).keepNetherRecord?.(recordOf(fs.mkdtempSync(path.join(os.tmpdir(), "mc-19j3-eval-"))));
      const evalIn = await wayIn(fresh, 16);
      await leave(fresh);
      measure("restart", arm, Math.floor(i / ARMS.length) + 1, { ...data, evalIn });
      assert.equal(firstIn.where, "the_nether", JSON.stringify(firstIn));
      assert.equal(written, true);
      assert.equal(later.gate, 16);
      assert.equal(later.where, "the_nether", JSON.stringify(later));
      assert.equal(evalIn.gate, 40);
      assert.equal(evalIn.code, "missing_kit", JSON.stringify(evalIn));
      assert.equal(evalIn.where, "overworld");
    });
  });
}

if (ONLY.includes("observe")) {
  arms.forEach((arm, i) => {
    test(`19j3 the observation with the set incomplete before the first way in names the 40: ${arm} (rep ${Math.floor(i / ARMS.length) + 1})`, { timeout: 180_000 }, async () => {
      foodAheadLineKnobs.early = arm === "fix";
      const a = await join();
      try {
        brainBody(a.body).keepNetherRecord?.(null);
        for (const [item, n] of [["stone_pickaxe", 1], ["stone_sword", 1], ["crafting_table", 1], ["cooked_beef", 10], ["coal", 6]] as const) await a.cmd(`give {bot} minecraft:${item} ${n}`);
        await eventually(() => inventoryCount(a.bot, "cooked_beef") >= 10, "the items", 10000);
        const text = renderObservation(observe(a.bot));
        const line = text.split("\n").find((l) => l.startsWith("FOOD AHEAD:")) ?? null;
        measure("observe", arm, Math.floor(i / ARMS.length) + 1, { gate: netherFoodGateOf(a.bot), line });
        assert.equal(netherFoodGateOf(a.bot), 40);
        if (arm === "line") assert.equal(line, null, text);
        else assert.match(line ?? "", /^FOOD AHEAD: 10 meals carried, the rest of the Nether set still to make: the first way into the Nether in this run takes 40 meals .*Get the food early, by day at the surface before you go below ground again/);
      } finally {
        await leave(a);
        foodAheadLineKnobs.early = true;
      }
    });
  });
}
