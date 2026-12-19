// Round want1 on the server (docs/phases/want1.md): the raw iron the body smelted in the model's blind spot counts as carried
// for mc.stripMine's want of iron (smeltWindow.ts, smeltWindowKnobs.count; off: the line). tobycm9's run 13
// (vb-tobycm9-13-toby, 2026-12-15) at 62.45 to 66.77 min: a strip mine's result with 6 raw iron and 3 ingots (the model's
// view), the model's call mc.stripMine({ want: { iron: 7 } }) written then, the cook watcher's 6 raw iron smelted between
// the view and the program (out at 63.63), the program begun with 9 ingots and no raw iron: it dug on for 7 raw iron more
// and took 14 (four veins, 66 s more).
// The place: built rock at y 16 (x 17200.., z 15200..; stone x 0..48, y 10..26, z 0..32, a barrier shell), a room of 4 by 5
// by 2 round the bot's cell (2, 16, 16) for the furnace, the bot facing east, 11 veins of 5 iron ore in the tunnel's walls
// along its way, every 4 cells, the side in turn (14s2's); natural spawning off; the vanilla perception profile (as the run).
// A rep: run 13's kit at the view (the iron armour worn, an iron pickaxe and sword, 3 shields, a water bucket, a flint and
// steel, 6 raw iron, 3 ingots, 13 coal, cobblestone, a table, food);
//   1. a program that returns the inventory (the model's view: 6 raw iron, 3 ingots);
//   2. the reflexes on, no program: the cook watcher smelts the 6 raw iron in a furnace it makes and packs it up again;
//   3. the reflexes off, the model's program of the run: mc.stripMine({ want: { iron: 7 } }).
// Measured: the raw iron carried at the end, the seconds of the call, why it stopped, the line it wrote on the iron counted.
// WANT1_REPS (default 2) reps of each arm, line and fix in turn.
// Run with: npm run test:file -- src/body/want1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { cookLoad, forgetCooking } from "./cook";
import { forgetCraftWindow } from "./craftWindow";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetSmeltWindow, smeltWindowKnobs } from "./smeltWindow";
import { forgetStripMine, type StripMineResult } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.WANT1_REPS ?? 2);
const B = { x: 17200, y: 0, z: 15200 };
const START = { x: 2, y: 16, z: 16 };

let arena: Arena;
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const inv = (): Record<string, number> => countInventory(arena.bot.inventory.slots);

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

/** The rock, its shell, the room, the veins: 11 of 5 ore in the tunnel's walls (feet and head height) and behind them. */
async function buildPlace(): Promise<number> {
  await fill(-1, 9, -1, 49, 27, 33, "minecraft:barrier");
  await fill(0, 10, 0, 48, 26, 32, "minecraft:stone");
  await run(`kill @e[type=!minecraft:player,x=${B.x - 2},y=${B.y + 8},z=${B.z - 2},dx=52,dy=22,dz=36]`);
  // The room for the cook watcher's furnace (run 13's bot stood in its tunnel at y 27).
  await fill(0, 16, 14, 3, 17, 18, "minecraft:air");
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

/** Run 13's kit at the view (62.45 min), less what does not count here (lapis, berries, wool, a boat). */
const KIT: Array<[string, number]> = [
  ["iron_pickaxe", 1],
  ["iron_sword", 1],
  ["stone_pickaxe", 1],
  ["shield", 3],
  ["water_bucket", 1],
  ["flint_and_steel", 1],
  ["raw_iron", 6],
  ["iron_ingot", 3],
  ["coal", 13],
  ["cobblestone", 64],
  ["cobblestone", 64],
  ["crafting_table", 1],
  ["cooked_beef", 15],
  ["cooked_porkchop", 9],
  ["torch", 3],
  ["oak_log", 2],
  ["spruce_log", 8]
];

async function placeBot(): Promise<void> {
  const bot = arena.bot;
  await run(`tp {bot} ${B.x + START.x + 0.5} ${B.y + START.y} ${B.z + START.z + 0.5} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (B.x + START.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - (B.y + START.y)) < 0.2 && bot.entity.onGround, "in its cell", 20000);
  await eventually(() => bot.blockAt(new Vec3(B.x + START.x + 3, B.y + START.y, B.z + START.z)) !== null, "the rock at the client", 20000);
  await arena.cmd("clear {bot}");
  for (const piece of ["head:iron_helmet", "chest:iron_chestplate", "legs:iron_leggings", "feet:iron_boots"]) {
    const [slot, item] = piece.split(":");
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => (inv().raw_iron ?? 0) === 6 && (inv().iron_ingot ?? 0) === 3 && (inv().cobblestone ?? 0) >= 128 && (inv().spruce_log ?? 0) >= 8, "the kit", 10000);
  forgetStripMine(bot);
  forgetCooking(bot);
  forgetCraftWindow(bot);
  forgetSmeltWindow(bot);
  await sleep(1500);
}

before(async () => {
  arena = await openArena("Want1Bot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 4} ${B.z - 4} ${B.x + 52} ${B.z + 36}`);
});

after(async () => {
  smeltWindowKnobs.count = true;
  arena?.body.reflexes.stop();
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
  test(`want1 run 13 at 62.45 to 66.77 min: 6 raw iron smelted by the body between the view and mc.stripMine({ want: { iron: 7 } }): ${arm} (rep ${i + 1})`, { timeout: 900_000 }, async () => {
    smeltWindowKnobs.count = arm === "fix";
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const ore = await buildPlace();
    await placeBot();
    // 1. the view: a program's result with 6 raw iron and 3 ingots.
    const view = await arena.body.runProgram("return mc.inventory();", { timeoutMs: 30000 });
    assert.equal(view.status, "ok");
    // 2. between programs: the cook watcher smelts the 6 raw iron and packs its furnace up.
    const c0 = Date.now();
    arena.body.reflexes.start();
    try {
      await eventually(() => (inv().raw_iron ?? 0) === 0 && (inv().iron_ingot ?? 0) >= 9, "the body's smelt of the 6 raw iron", 240_000);
      await eventually(() => arena.body.reflexes.reacting === null && cookLoad(arena.bot) === null, "the cook watcher done (the furnace packed)", 60_000).catch(() => undefined);
      await sleep(2000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const smeltSeconds = Math.round((Date.now() - c0) / 1000);
    const ingots0 = inv().iron_ingot ?? 0;
    // Back in its cell facing east, where the veins lie (the cook watcher turned the bot to its furnace; run 13's program
    // went back to its tunnel first): the tunnel goes the way it did in 14s2's drill.
    await run(`tp {bot} ${B.x + START.x + 0.5} ${B.y + START.y} ${B.z + START.z + 0.5} -90 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - (B.x + START.x + 0.5)) < 0.3 && Math.abs(arena.bot.entity.position.z - (B.z + START.z + 0.5)) < 0.3 && arena.bot.entity.onGround, "back in its cell", 20000);
    forgetStripMine(arena.bot);
    await sleep(1000);
    // 3. the model's program of the run.
    const t0 = Date.now();
    const out = await arena.body.runProgram(`return await mc.stripMine({ want: { iron: 7 } });`, { timeoutMs: 400_000 });
    const v = out.value as StripMineResult | undefined;
    const raw = inventoryCount(arena.bot, "raw_iron");
    const m = {
      seconds: Math.round((Date.now() - t0) / 1000),
      status: out.status,
      stopped: v?.stoppedBecause ?? (out.error as { message?: string } | undefined)?.message?.slice(0, 160) ?? "",
      raw_iron: raw,
      ingots: ingots0,
      smeltSeconds,
      ore,
      ironLine: (v?.met ?? []).filter((l) => /^iron: /.test(l)).slice(0, 1),
      tunnel: v?.tunnel,
      met: (v?.met ?? []).map((l) => l.slice(0, 120))
    };
    console.log(`MEASURE want1 ${arm} ${i + 1} ${JSON.stringify(m)}`);
    assert.equal(out.status, "ok", JSON.stringify(m));
    assert.equal(ingots0, 9, `the body smelted the 6: ${JSON.stringify(m)}`);
    if (arm === "fix") {
      assert.ok(raw >= 1 && raw < 7, `the fix stops at the first vein: ${raw} raw iron (${JSON.stringify(m)})`);
      assert.match(m.ironLine[0] ?? "", /the 6 raw iron the body smelted since your last view count as carried: on till 1 raw iron/);
    } else assert.ok(raw >= 7, `the line digs for 7 raw iron more: ${raw} (${JSON.stringify(m)})`);
  });
});
