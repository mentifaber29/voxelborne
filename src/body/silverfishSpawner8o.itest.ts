// Round 8o, the owner's word (2026-11-23): "A silverfish spawner should also be mined, at least the one in the end portal
// room." Round 8g's put-out (spawners.ts) took the dungeon and mineshaft kinds only ("the body leaves it be" for a
// silverfish spawner); this round adds the silverfish (mined only: silverfish spawn at any light, torches do not stop them).
// The place, in the sky at (9600, 170, 9600): a room of stone bricks 13 by 13 and 6 high inside, its floor 2 thick, barrier
// round it all (a portal room's stone; a silverfish goes into its walls and comes out again as in a stronghold), a silverfish spawner on a block 1 high 3 north of
// the middle (a portal room's sits on its stair), the first batch at once (SpawnCount 4, at most 6 about, the player range
// 16), light blocks under the ceiling (no other mob spawns). The bot at the room's south end, 8 off the spawner, facing it;
// the reflexes on, no program, 60 s.
// Cases (SILVERFISHSP8O, default "iron,bare"; SILVERFISHSP8O_REPS, 3): "iron" (full iron, an iron sword, a shield, an iron
// pickaxe), "bare" (no armour, a stone sword, a shield, a stone pickaxe); 64 cobblestone and 4 cooked beef each.
// Measured: whether the spawner is gone and when, alive, the lowest health, the damage taken, the silverfish seen.
// Asserted (the fix; the line leaves the spawner be): gone within 45 s, alive.
// Run with: npx tsx tools/coordinator/lockrun.ts 6 "8o spawner" -- npx tsx --test --test-concurrency=1 src/body/silverfishSpawner8o.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells, watchHealthLoss } from "./breakOff";
import { forgetCaution } from "./caution";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const CASES = (process.env.SILVERFISHSP8O ?? "iron,bare").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.SILVERFISHSP8O_REPS ?? 3);
const CASE_MS = 60_000;

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

const G = { x: 9600, y: 170, z: 9600 };
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: G.x + x, y: G.y + y, z: G.z + z });
const SPAWNER = at(0, 1, -3);
const START = at(0.5, 0, 5.5);
const BOX = { lo: at(-8, -3, -8), hi: at(8, 7, 8) };
const inBox = `x=${BOX.lo.x},y=${BOX.lo.y},z=${BOX.lo.z},dx=16,dy=10,dz=16`;
const r1 = (v: number): number => Math.round(v * 10) / 10;

async function fill(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

async function killAll(): Promise<void> {
  await ow(`kill @e[type=!minecraft:player,${inBox}]`).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${inBox}]`).catch(() => undefined);
}

/**
 * The room afresh (its walls again stone bricks, none infested), the spawner on its block, the lights. Its floor 2 thick and
 * a shell of barrier round it all: a silverfish called out of a floor brick leaves a hole 1 deep, not one into the sky (the
 * first run's third rep fell through such a hole, 83 down).
 */
async function room(): Promise<void> {
  await ow(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:air`);
  await killAll();
  await fill(at(-8, -3, -8), at(8, 7, 8), "barrier");
  await fill(at(-7, -2, -7), at(7, 6, 7), "stone_bricks");
  await fill(at(-6, 0, -6), at(6, 5, 6), "air");
  await ow(`setblock ${SPAWNER.x} ${SPAWNER.y - 1} ${SPAWNER.z} minecraft:stone_bricks`);
  for (const [x, z] of [[-5, -5], [5, -5], [-5, 5], [5, 5], [0, 0]]) await ow(`setblock ${G.x + x} ${G.y + 5} ${G.z + z} minecraft:light[level=15]`);
}

async function kit(name: string): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0 && !bot.inventory.slots[45], "an empty inventory", 8000);
  const iron = name === "iron";
  if (iron) for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await cmd(`give {bot} minecraft:${iron ? "iron_sword" : "stone_sword"}`);
  await cmd(`give {bot} minecraft:${iron ? "iron_pickaxe" : "stone_pickaxe"}`);
  await cmd("give {bot} minecraft:cobblestone 64");
  await cmd("give {bot} minecraft:cooked_beef 4");
  await readyShield(bot);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name.endsWith("_pickaxe")) && (!iron || bot.inventory.slots[6]?.name === "iron_chestplate"), "the kit on", 8000);
  forgetCaution(bot);
}

interface Rep {
  alive: boolean;
  goneS: number | null;
  lowest: number;
  damage: number;
  seen: number;
  lines: string[];
}

async function watch(): Promise<Rep> {
  const bot = arena.bot;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  let lowest = bot.health;
  let damage = 0;
  const seen = new Set<number>();
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const h = (data as { health: number[] }).health;
    damage += Math.max(0, h[0] - h[1]);
  });
  bot.once("death", onDeath);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let goneS: number | null = null;
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < CASE_MS && !died) {
      lowest = Math.min(lowest, bot.health);
      for (const e of Object.values(bot.entities)) if (e.name === "silverfish") seen.add(e.id);
      if (goneS === null && bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") goneS = r1((Date.now() - t0) / 1000);
      // Once it is gone and none is about, the rep is over.
      if (goneS !== null && !Object.values(bot.entities).some((e) => e.name === "silverfish" && e.position && e.position.distanceTo(bot.entity.position) <= 16) && !arena.body.reflexes.reacting) break;
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    stopHits(bot);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 300)}`] : []));
  return { alive: !died, goneS: died ? goneS : goneS, lowest: died ? 0 : r1(lowest), damage: r1(damage), seen: seen.size, lines };
}

before(async () => {
  arena = await openArena("SilverfishSp8o");
  watchHealthLoss(arena.bot);
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await ow(`forceload add ${BOX.lo.x} ${BOX.lo.z} ${BOX.hi.x} ${BOX.hi.z}`);
  await cmd("effect give {bot} minecraft:slow_falling 30 0 true");
  await ow(`tp {bot} ${START.x} ${G.y + 12} ${START.z}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - START.x, arena.bot.entity.position.z - START.z) < 1, "the bot over the place", 20000);
});

after(async () => {
  arena?.body.reflexes.stop();
  await killAll().catch(() => undefined);
  await ow(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:air`).catch(() => undefined);
  await ow(`forceload remove ${BOX.lo.x} ${BOX.lo.z} ${BOX.hi.x} ${BOX.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

describe("8o: a silverfish spawner in a room of stone bricks", { timeout: 1_800_000 }, () => {
  for (const name of CASES) {
    test(`${name}: the spawner mined, alive`, async (t) => {
      const reps: Rep[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await room();
        await kit(name);
        await ow(`tp {bot} ${START.x} ${START.y} ${START.z} 180 0`);
        await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.3 && arena.bot.entity.onGround, "the bot in its place", 10000);
        await cmd("effect clear {bot}");
        await cmd("effect give {bot} minecraft:instant_health 1 10 true");
        await cmd("effect give {bot} minecraft:saturation 1 10 true");
        await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "health and food full", 5000);
        await cmd("effect clear {bot}");
        walledCells(arena.bot).length = 0;
        placedBlocks(arena.bot).length = 0;
        for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity && e.name === "silverfish") delete arena.bot.entities[e.id];
        await ow(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:silverfish"}},Delay:0s}`);
        await eventually(() => arena.bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name === "spawner", "the spawner at the client", 5000);
        const o = await watch();
        reps.push(o);
        t.diagnostic(`${name} rep ${rep}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; damage ${o.damage}; the spawner ${o.goneS !== null ? `gone at ${o.goneS} s` : "still there at 60 s"}; ${o.seen} silverfish seen; ${o.lines.join(" | ")}`);
      }
      t.diagnostic(`SUMMARY ${name}: alive ${reps.filter((o) => o.alive).length}/${reps.length}; spawner gone ${reps.map((o) => (o.goneS === null ? "-" : `${o.goneS} s`)).join(", ")}; damage ${reps.map((o) => o.damage).join(", ")}; seen ${reps.map((o) => o.seen).join(", ")}`);
      for (const o of reps) {
        assert.ok(o.alive, "alive");
        assert.ok(o.goneS !== null && o.goneS <= 45, `the spawner gone within 45 s (${o.goneS})`);
      }
    });
  }
});
