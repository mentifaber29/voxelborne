// Round 14s2 on the server (docs/phases/14s2.md): the owner's iron reserve taken along at the first mining
// (ironBudget.ts ironWantFloor, ironReserveKnobs.mine; off: the line). z14j-s1's first strip mine (line a1f6ae18, server 1,
// 18.4 min): no iron of any kind, stone pickaxes, a leather chestplate; the model asked mc.stripMine({ want: { iron: 20 } }).
// The place: built rock at y 16 (x 15400.., z 15000..; stone x 0..48, y 10..26, z 0..32, a barrier shell), the bot in its
// cell (2, 16, 16) facing east, 11 veins of 5 iron ore (55) in the main tunnel's walls along its way, every 4 cells, the side
// in turn; natural spawning off while the file runs; the vanilla perception profile (as the run).
// A rep: the call as the model made it, and again while its result says it stopped for its time with iron short (as the
// model is told to), at most 3 calls: the raw iron carried at the end and the seconds it took. Line and fix in turn.
// IRON14S2_REPS (default 2) reps of each arm.
// Run with: npx tsx tools/coordinator/lockrun.ts 11 "14s2 first mining" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/ironMine14s2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { ironReserveKnobs, ironWantFloor } from "./ironBudget";
import { countInventory } from "../core/worldState";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStripMine, type StripMineResult } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.IRON14S2_REPS ?? 2);
const B = { x: 15400, y: 0, z: 15000 };
const START = { x: 2, y: 16, z: 16 };

let arena: Arena;
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((Math.abs(y1 - y0) + 1) * (Math.abs(z1 - z0) + 1))));
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += per) {
    for (let attempt = 0; ; attempt++) {
      const out = await run(`fill ${B.x + x} ${B.y + y0} ${B.z + z0} ${B.x + Math.min(Math.max(x0, x1), x + per - 1)} ${B.y + y1} ${B.z + z1} ${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      if (attempt > 60) throw new Error(`fill answered "${out}"`);
      await sleep(250);
    }
  }
}
const set = (x: number, y: number, z: number, block: string): Promise<void> => fill(x, y, z, x, y, z, `minecraft:${block}`);

/** The rock, its shell, the veins: 11 of 5 ore in the tunnel's walls (feet and head height) and behind them. */
async function buildPlace(): Promise<number> {
  await fill(-1, 9, -1, 49, 27, 33, "minecraft:barrier");
  await fill(0, 10, 0, 48, 26, 32, "minecraft:stone");
  await run(`kill @e[type=!minecraft:player,x=${B.x - 2},y=${B.y + 8},z=${B.z - 2},dx=52,dy=22,dz=36]`);
  let ore = 0;
  for (let k = 0; k < 11; k++) {
    const x = 5 + 4 * k;
    const s = k % 2 === 0 ? -1 : 1;
    for (const [dx, y, dz] of [[0, 16, s], [0, 17, s], [1, 17, s], [0, 17, 2 * s], [1, 16, s]] as const) {
      await set(x + dx, y, START.z + dz, "iron_ore");
      ore += 1;
    }
  }
  return ore;
}

/** z14j-s1's kit at 18.4 min (no iron), food and blocks for the call's own rules. */
const KIT: Array<[string, number]> = [["stone_pickaxe", 4], ["stone_sword", 1], ["cooked_beef", 16], ["cobblestone", 64], ["oak_log", 6], ["oak_planks", 4], ["crafting_table", 2], ["flint", 1]];

async function placeBot(): Promise<void> {
  const bot = arena.bot;
  await set(START.x, START.y, START.z, "air");
  await set(START.x, START.y + 1, START.z, "air");
  await run(`tp {bot} ${B.x + START.x + 0.5} ${B.y + START.y} ${B.z + START.z + 0.5} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (B.x + START.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - (B.y + START.y)) < 0.2 && bot.entity.onGround, "in its cell", 20000);
  await eventually(() => bot.blockAt(new Vec3(B.x + START.x + 3, B.y + START.y, B.z + START.z)) !== null, "the rock at the client", 20000);
  await arena.cmd("clear {bot}");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:leather_chestplate");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => KIT.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 10000);
  forgetStripMine(bot);
  await sleep(1500);
}

before(async () => {
  arena = await openArena("IronMine14s2");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 4} ${B.z - 4} ${B.x + 52} ${B.z + 36}`);
});

after(async () => {
  ironReserveKnobs.mine = true;
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run(`forceload remove ${B.x - 4} ${B.z - 4} ${B.x + 52} ${B.z + 36}`).catch(() => undefined);
  if (arena) {
    setPerception(arena.bot, OPEN);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`).catch(() => undefined);
    await sleep(1500);
    await arena.close();
  }
});

const arms: string[] = [];
for (let i = 0; i < REPS; i++) arms.push("line", "fix");

arms.forEach((arm, i) => {
  test(`14s2 z14j-s1's first strip mine, mc.stripMine({ want: { iron: 20 } }) with no iron carried: ${arm} (rep ${i + 1})`, async () => {
    ironReserveKnobs.mine = arm === "fix";
    const ore = await buildPlace();
    await placeBot();
    const floor = ironWantFloor(countInventory(arena.bot.inventory.slots));
    const t0 = Date.now();
    const calls: Array<{ seconds: number; status: string; stopped: string; short: string[]; raw: number }> = [];
    let trail: string[] = [];
    for (let call = 0; call < 3; call++) {
      const c0 = Date.now();
      const out = await arena.body.runProgram(`return await mc.stripMine({ want: { iron: 20 } });`, { timeoutMs: 400_000 });
      const v = out.value as StripMineResult | undefined;
      const raw = inventoryCount(arena.bot, "raw_iron");
      calls.push({ seconds: Math.round((Date.now() - c0) / 1000), status: out.status, stopped: v?.stoppedBecause ?? (out.error as { message?: string } | undefined)?.message?.slice(0, 120) ?? "", short: v?.short ?? [], raw });
      if (call === 0) trail = v?.met ?? [];
      if (out.status !== "ok" || !v || v.short.length === 0 || !/^time/.test(v.stoppedBecause)) break;
    }
    const raw = inventoryCount(arena.bot, "raw_iron");
    console.log(`MEASURE iron14s2 ${arm} ${i + 1} ${JSON.stringify({ seconds: Math.round((Date.now() - t0) / 1000), raw_iron: raw, ore, floor, calls, floorLine: trail.filter((l) => /asked; on till/.test(l)).slice(0, 1) })}`);
    if (arm === "fix") assert.ok(raw >= 44, `the kit's iron and the reserve: ${raw} raw iron (${JSON.stringify(calls)})`);
    else assert.ok(raw >= 20 && raw < 44, `the line stops at the 20 asked: ${raw} raw iron (${JSON.stringify(calls)})`);
  });
});
