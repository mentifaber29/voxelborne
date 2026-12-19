// The spawner brought into sight (6b, item 2) on the server, in the vanilla profile: the bisect fortress
// of 5j (its spawners at 10703,63,14571 and 10765,63,14539; eight chests besides, all drawn on the pie
// chart), kept as generated (testing/bisectFortress.ts: its fixture cloned over it before every test).
// From floors of the fortress 35 to 55 from both spawners, and from fortressWay.itest's side start, the
// spawner out of sight at the start: mc.findSpawner within its bound, by the pie chart and the
// fortress's floors. The mobs that strike (wither skeletons, piglins, magma cubes) are killed every 3 s,
// the blazes left (they are leads); resistance and fire resistance on: what is measured is the search.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { findSpawner, forgetSpawnerSearch, spawnerInSight } from "./spawnerSearch";
import { openArena, type Arena } from "./testing/arena";
import { keepFortress } from "./testing/bisectFortress";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("SpawnerSeekBot");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  if (arena) setPerception(arena.bot, OPEN);
  await nether("forceload remove all").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

const SPAWNERS = [new Vec3(10703, 63, 14571), new Vec3(10765, 63, 14539)];
const BOUND_S = 240;

// The starts n3's runs had at this fortress (fortressWay.itest's: the fortress in sight, its spawners
// not): from the side asserted; from the top (over the chests' corridors: 2 of 5 found on the votes),
// from below the fortress (under the far spawner's platform, lava between) and from inside among the
// chests measured only (the record, docs/phases/6b.md, has each run).
for (const [name, start, asserted] of [
  ["the side start (fortressWay.itest's)", new Vec3(10718, 72, 14549), true],
  ["the top start (fortressWay.itest's; measured, not asserted)", new Vec3(10721, 96, 14506), false],
  ["the start below (fortressWay.itest's; measured, not asserted)", new Vec3(10745, 42, 14568), false],
  ["a floor among the chests, 50 from both (measured, not asserted)", new Vec3(10722, 61, 14514), false]
] as const) {
  test(`findSpawner from ${name} (${start.x}, ${start.y}, ${start.z}): a spawner in sight within ${BOUND_S} s`, async (t) => {
    // No arena reset between the starts (a teleport back to the overworld's arena from the Nether does not
    // settle within the reset's 8 s): the walk stopped, the inventory cleared, the next start by teleport.
    stopNavigation(arena.bot);
    const kept = await keepFortress(arena);
    await nether("kill @e[type=!minecraft:player,x=10600,y=20,z=14420,dx=220,dy=110,dz=220]");
    await arena.cmd("clear {bot}");
    await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
    await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
    await arena.cmd("effect give {bot} minecraft:saturation 600 0 true");
    await nether(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5}`);
    const bot = arena.bot;
    await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(start.offset(0.5, 0, 0.5)) < 1.5 && bot.entity.onGround, "at the start", 30000);
    await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
    await arena.cmd("give {bot} minecraft:cobblestone 64");
    await eventually(() => inventoryCount(bot, "cobblestone") === 64, "the kit", 10000);
    await sleep(3000);
    forgetSpawnerSearch(bot);
    const atStart = spawnerInSight(bot);
    const lines: string[] = [];
    const onLine = (line: string): void => {
      lines.push(line);
    };
    bot.on("spawner_search" as never, onLine as never);
    const clearing = setInterval(() => {
      for (const kind of ["wither_skeleton", "piglin", "zombified_piglin", "magma_cube", "ghast", "skeleton", "hoglin"]) {
        void arena.cmd(`execute as {bot} at @s run kill @e[type=minecraft:${kind},distance=..48]`).catch(() => undefined);
      }
    }, 3000);
    const started = Date.now();
    const r = await findSpawner(arena.body.context(), { maxSeconds: BOUND_S }).finally(() => clearInterval(clearing));
    bot.removeListener("spawner_search" as never, onLine as never);
    const real = r.spawner ? SPAWNERS.some((s) => s.x === r.spawner!.x && s.y === r.spawner!.y && s.z === r.spawner!.z) : false;
    t.diagnostic(`fortress ${kept}; at the start in sight: ${atStart ? `${atStart.position.x},${atStart.position.y},${atStart.position.z}` : "none"}`);
    t.diagnostic(`trail: ${lines.join(" | ")}`);
    t.diagnostic(`found ${r.found} ${r.spawner ? `${r.spawner.x},${r.spawner.y},${r.spawner.z} (${r.distance} off, a real one: ${real})` : ""} in ${((Date.now() - started) / 1000).toFixed(1)} s; ${r.walks} walks, ${r.readings} readings, ${r.blazesSeen} blazes seen; ${r.stoppedBecause ?? ""} ${r.lead ?? ""}; at ${bot.entity.position.floored().toString()}`);
    if (asserted) assert.ok(r.found && real, `no spawner in sight after ${r.seconds} s: ${r.stoppedBecause}; ${r.lead ?? "no lead"}`);
  });
}
