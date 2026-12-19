// Round 14d (docs/phases/14d.md), server tests of planks of mixed kinds in one grid (mixedPlanks.ts) on the real server:
// vanilla takes any planks in a #planks cell, so the crafts must arrive. In the arena:
//   1. sticks of 1 oak and 1 crimson plank (the inventory's grid);
//   2. a wooden pickaxe of 1 oak, 1 crimson and 1 warped plank and 2 sticks (the carried table set down);
//   3. z13i-s3 at 298.8 min, the quiet moment (the reflexes on, no program): one stone pickaxe at 99 %, 64 cobblestone,
//      1 oak, 1 crimson and 1 warped plank, a crafting table, no stick, iron worn and a shield; the line's spare rule
//      failed at its sticks ("cannot craft stick: one craft needs 2 warped_planks (have 1)"). MIXED_PLANKS=on, then off (a
//      failed gear moment waits 30 s and more before the next: the line after the fix, not before it).
//   4. the leg's logs (legLogs.ts): an End run with the eyes and 3 planks, a tree 5 blocks off, the quiet moment: 4 logs
//      taken off its trunk. LEG_LOGS=off and on.
// Every line the record reads is printed as MIXED14D {...}.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { setEndRun } from "./bowLock";

let arena: Arena;
const say = (what: string, data: Record<string, unknown>): void => console.log(`MIXED14D ${JSON.stringify({ what, ...data })}`);

before(async () => {
  arena = await openArena("PlankBot14d");
  await arena.cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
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

test("14d sticks of 1 oak and 1 crimson plank, in the inventory's grid", async () => {
  await give("oak_planks", 1);
  await give("crimson_planks", 1);
  const r = await arena.body.runProgram(`return await mc.craft("stick", 4);`, { timeoutMs: 30000 });
  const c = carried();
  say("sticks", { status: r.status, error: r.error?.message ?? null, stick: c.stick ?? 0, oak: c.oak_planks ?? 0, crimson: c.crimson_planks ?? 0 });
  assert.equal(r.status, "ok", r.error?.message);
  assert.equal(c.stick, 4);
  assert.equal((c.oak_planks ?? 0) + (c.crimson_planks ?? 0), 0);
});

test("14d a wooden pickaxe of 1 oak, 1 crimson and 1 warped plank and 2 sticks, at the carried table", async () => {
  for (const p of ["oak_planks", "crimson_planks", "warped_planks"]) await give(p, 1);
  await give("stick", 2);
  await give("crafting_table", 1);
  const r = await arena.body.runProgram(`return await mc.craft("wooden_pickaxe", 1);`, { timeoutMs: 60000 });
  const c = carried();
  say("wooden_pickaxe", { status: r.status, error: r.error?.message ?? null, wooden_pickaxe: c.wooden_pickaxe ?? 0, left: c, table: c.crafting_table ?? 0 });
  assert.equal(r.status, "ok", r.error?.message);
  assert.equal(c.wooden_pickaxe, 1);
  assert.equal(c.crafting_table, 1, "the table taken back");
});

for (const mixed of ["on", "off"]) {
  test(`14d z13i-s3's spare at 298.8 min, MIXED_PLANKS=${mixed}: the quiet moment with 1 oak, 1 crimson, 1 warped plank, 64 cobblestone, a table, no stick`, async () => {
    process.env.MIXED_PLANKS = mixed;
    try {
      for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
      await give("stone_pickaxe[damage=1]", 1);
      await give("cobblestone", 64);
      for (const p of ["oak_planks", "crimson_planks", "warped_planks"]) await give(p, 1);
      await give("crafting_table", 1);
      await give("iron_sword", 1);
      await give("cooked_beef", 13);
      await sleep(1000);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const t0 = Date.now();
      try {
        await eventually(() => (carried().stone_pickaxe ?? 0) >= 2, "a spare stone pickaxe", 30000).catch(() => undefined);
        await eventually(() => (carried().crafting_table ?? 0) >= 1, "the table back", 15000).catch(() => undefined);
        await sleep(1500);
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const c = carried();
      const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${String(e.detail).slice(0, 240)}`] : []));
      say("spare", { mixed, seconds: Math.round((Date.now() - t0) / 100) / 10, stone_pickaxe: c.stone_pickaxe ?? 0, stick: c.stick ?? 0, planks: (c.oak_planks ?? 0) + (c.crimson_planks ?? 0) + (c.warped_planks ?? 0), cobblestone: c.cobblestone ?? 0, table: c.crafting_table ?? 0, events });
      if (mixed === "on") assert.equal(c.stone_pickaxe, 2, events.join(" | "));
      else assert.equal(c.stone_pickaxe, 1, `the line: no spare (${events.join(" | ")})`);
    } finally {
      delete process.env.MIXED_PLANKS;
    }
  });
}

for (const legLogs of ["off", "on"]) {
  test(`14d the leg's logs, LEG_LOGS=${legLogs}: an End run with 12 eyes and 3 planks of three kinds, an oak 5 blocks off, the quiet moment`, async () => {
    process.env.LEG_LOGS = legLogs;
    setEndRun(arena.bot, true);
    try {
      for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
      await give("ender_eye", 12);
      for (const p of ["oak_planks", "crimson_planks", "warped_planks"]) await give(p, 1);
      await give("stone_pickaxe", 2);
      await give("iron_sword", 1);
      const t = arena.at(5, 0, 0);
      for (let dy = 0; dy < 5; dy++) await arena.cmd(`setblock ${t.x} ${t.y + dy} ${t.z} minecraft:oak_log`);
      await arena.cmd(`fill ${t.x - 2} ${t.y + 4} ${t.z - 2} ${t.x + 2} ${t.y + 5} ${t.z + 2} minecraft:oak_leaves[persistent=true] keep`);
      await sleep(1000);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const t0 = Date.now();
      try {
        await eventually(() => (carried().oak_log ?? 0) >= 3, "the logs", 40000).catch(() => undefined);
        await sleep(3000);
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const c = carried();
      const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${String(e.detail).slice(0, 240)}`] : []));
      say("leg_logs", { legLogs, seconds: Math.round((Date.now() - t0) / 100) / 10, oak_log: c.oak_log ?? 0, events });
      if (legLogs === "on") assert.ok((c.oak_log ?? 0) >= 3, events.join(" | "));
      else assert.equal(c.oak_log ?? 0, 0, events.join(" | "));
    } finally {
      delete process.env.LEG_LOGS;
      setEndRun(arena.bot, false);
    }
  });
}
