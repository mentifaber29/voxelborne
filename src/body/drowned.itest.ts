// Server tests of round 6d: from drowned the bot gets away, shield or not (the owner's rule of
// 2026-11-19), on the water arena's lake (src/eval/arena/water.ts, laid by command at 12000 40 12000).
// The reflexes alone (no program), the r1 death's kit (iron armour, a shield in the off hand, an iron
// sword), each case DROWNED_REPS times (default 3):
// - deep water, two with tridents, at night: out of the water onto the west shore, alive;
// - at the surface, three without and one with a trident between the bot and the near shore: through or past them to it;
// - on the shore at night, two with tridents in the water: inland out of their throw and sight;
// - on the shore by day, one with a trident in the water: no flight (by day it goes after a player in the water only);
// - on the shore at night, a drowned without a trident walking up: fought on land, not gone after into the water.
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { layWaterArena, SEA_TOP, SHORE_FEET, sweepWater, toWaterWorld } from "../eval/arena/water";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { inWater } from "./waterThreats";
import { proveHands } from "./testing/spawnHand";

const REPS = Number(process.env.DROWNED_REPS ?? 3);
let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("DrownedTestBot");
  // Drowned come only above peaceful (a file before may have left it so); the game's ticks running.
  await cmd("difficulty normal");
  await cmd("tick unfreeze");
  await layWaterArena(cmd);
});

after(async () => {
  arena?.body.reflexes.stop();
  await sweepWater(cmd).catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  const a = toWaterWorld({ x: -16, y: 0, z: -16 });
  const b = toWaterWorld({ x: 79, y: 0, z: 63 });
  await ow(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const reflexLines = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));

async function kit(): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  for (const [item, n] of [["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 16], ["cobblestone", 16], ["oak_door", 3]] as Array<[string, number]>) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(arena.bot, "iron_sword") === 1 && inventoryCount(arena.bot, "oak_door") === 3, "the kit");
}

/** The bot at a local cell of the lake, full health, the lake's mobs gone, the time set. */
async function placeBot(local: Vec3Like, time: "day" | "midnight", yaw = -90): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sweepWater(cmd);
  await cmd(`time set ${time}`);
  await cmd("weather clear");
  const w = toWaterWorld(local);
  await ow(`tp {bot} ${w.x + 0.5} ${w.y} ${w.z + 0.5} ${yaw} 0`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - (w.x + 0.5), arena.bot.entity.position.z - (w.z + 0.5)) < 0.6 && !!arena.bot.blockAt(new Vec3(w.x + 20, w.y, w.z)), "the bot at the lake", 30000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "full health and food", 8000);
  await kit();
}

async function summon(local: Vec3Like, trident: boolean, i: number): Promise<void> {
  const w = toWaterWorld(local);
  const tag = `dt_${i}`;
  const out = await ow(`summon minecraft:drowned ${w.x + 0.5} ${w.y} ${w.z + 0.5} {IsBaby:0b,PersistenceRequired:1b,Tags:["water_drill","${tag}"]}`);
  assert.match(out, /Summoned/, out);
  const hand = await ow(`item replace entity @e[tag=${tag},limit=1] weapon.mainhand with ${trident ? "minecraft:trident" : "minecraft:air"}`);
  assert.doesNotMatch(hand, /Unknown|Incorrect|Expected|not/i, hand);
  // bows2 (docs/phases/bows2.md): the thrower's trident read back from the server.
  if (trident) await proveHands(ow, `@e[tag=${tag}]`, "trident");
}

interface Outcome {
  alive: boolean;
  lowest: number;
  lines: string[];
  hurts: number;
  inWaterAtEnd: boolean;
  at: Vec3;
  nearest: number | null;
}

/** The reflexes on, `ms` long (or until a death); what they did. */
async function watch(ms: number): Promise<Outcome> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  let hurts = 0;
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last) hurts++;
    last = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  const onDeath = (): void => {
    died = true;
  };
  bot.on("health", onHealth);
  bot.once("death", onDeath);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && !died) await sleep(100);
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const near = Object.values(bot.entities).filter((e) => e.name === "drowned" && e.position).map((e) => e.position.distanceTo(bot.entity.position));
  return { alive: !died, lowest: died ? 0 : lowest, lines: reflexLines(cursor).map((l) => `${l.name}: ${l.detail}`), hurts, inWaterAtEnd: inWater(bot), at: bot.entity.position.clone(), nearest: near.length ? Math.round(Math.min(...near)) : null };
}

const local = (p: Vec3): Vec3Like => ({ x: Math.round((p.x - toWaterWorld({ x: 0, y: 0, z: 0 }).x) * 10) / 10, y: Math.round((p.y - toWaterWorld({ x: 0, y: 0, z: 0 }).y) * 10) / 10, z: Math.round((p.z - toWaterWorld({ x: 0, y: 0, z: 0 }).z) * 10) / 10 });

function report(t: TestContext, o: Outcome): void {
  t.diagnostic(`${o.alive ? "alive" : "DEAD"}, lowest ${o.lowest.toFixed(1)}, ${o.hurts} hurts, at local (${local(o.at).x}, ${local(o.at).y}, ${local(o.at).z}) ${o.inWaterAtEnd ? "in the water" : "on land"}, nearest drowned ${o.nearest ?? "none"}; ${o.lines.join(" | ") || "no reflex"}`);
}

describe("from drowned the bot gets away, shield or not (6d)", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`deep water at night, two with tridents, full iron and a shield: out onto the west shore, alive (${rep})`, async (t) => {
      await placeBot({ x: 18, y: 3, z: 24 }, "midnight");
      await summon({ x: 25, y: 6, z: 20 }, true, 0);
      await summon({ x: 26, y: 9, z: 28 }, true, 1);
      const o = await watch(25000);
      report(t, o);
      assert.ok(o.alive, "alive");
      assert.ok(o.lines.some((l) => l.startsWith("flee_drowned")), "the flight");
      // No fight with them (on land the shield goes up at their throws: the guard, as for any shooter).
      assert.ok(!o.lines.some((l) => l.startsWith("defend")), "no fight");
      assert.ok(!o.inWaterAtEnd && local(o.at).x <= 9.7, "on the west shore");
    });

    test(`at the surface at night, three without and one with a trident between the bot and the near shore: through or past them to land (${rep})`, async (t) => {
      await placeBot({ x: 27, y: SEA_TOP, z: 24 }, "midnight", 90);
      await summon({ x: 21, y: 15, z: 21 }, false, 0);
      await summon({ x: 20, y: 13, z: 27 }, false, 1);
      await summon({ x: 22, y: 10, z: 24 }, false, 2);
      await summon({ x: 19, y: 16, z: 23 }, true, 3);
      // Out of the water once it is out: a drowned that walks up after it onto the shore may be fought there.
      let wetAfterLand = 0;
      let landed = false;
      const timer = setInterval(() => {
        const wet = inWater(arena.bot);
        if (!wet) landed = true;
        else if (landed) wetAfterLand++;
      }, 100);
      const o = await watch(30000);
      clearInterval(timer);
      report(t, o);
      t.diagnostic(`samples in the water after it was on land: ${wetAfterLand}`);
      assert.ok(o.alive, "alive");
      assert.ok(o.lines.some((l) => l.startsWith("flee_drowned")), "the flight");
      assert.equal(wetAfterLand, 0, "not back into the water (no fight there)");
      assert.ok(!o.inWaterAtEnd, "on land");
    });

    test(`on the shore at night, two with tridents in the water: inland out of their throw and sight (${rep})`, async (t) => {
      await placeBot({ x: 7, y: SHORE_FEET, z: 24 }, "midnight");
      await summon({ x: 14, y: 17, z: 22 }, true, 0);
      await summon({ x: 15, y: 16, z: 28 }, true, 1);
      let wet = 0;
      const timer = setInterval(() => {
        if (inWater(arena.bot)) wet++;
      }, 100);
      const o = await watch(20000);
      clearInterval(timer);
      report(t, o);
      t.diagnostic(`samples in the water: ${wet}`);
      assert.ok(o.alive, "alive");
      assert.ok(o.lines.some((l) => l.startsWith("flee_drowned")), "the flight inland");
      // Not into the water after them (one that walks up onto the shore may be fought there).
      assert.equal(wet, 0, "never in the water");
    });
  }

  test("on the shore by day, one with a trident in the water: no flight (by day it goes after a player in the water only)", async (t) => {
    await placeBot({ x: 7, y: SHORE_FEET, z: 24 }, "day");
    await summon({ x: 14, y: 17, z: 24 }, true, 0);
    const o = await watch(10000);
    report(t, o);
    assert.ok(o.alive);
    assert.ok(!o.lines.some((l) => l.startsWith("flee_drowned") || l.startsWith("defend")), "nothing");
    assert.ok(!o.inWaterAtEnd);
  });

  test("on the shore at night, a drowned without a trident walking up: fought on land, the bot never into the water", async (t) => {
    await placeBot({ x: 6, y: SHORE_FEET, z: 24 }, "midnight");
    await summon({ x: 11, y: SEA_TOP - 1, z: 24 }, false, 0);
    let wet = 0;
    const timer = setInterval(() => {
      if (inWater(arena.bot)) wet++;
    }, 100);
    const o = await watch(25000);
    clearInterval(timer);
    report(t, o);
    t.diagnostic(`samples in the water: ${wet}`);
    assert.ok(o.alive);
    assert.equal(wet, 0, "never in the water");
  });
});
