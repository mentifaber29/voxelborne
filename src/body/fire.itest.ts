// Server tests of phase 4j, part A: the breath under repeated fire (clouds placed at the bot's new
// spot after each move stand in for the dragon firing at it again), and the defend reflex leaving
// the dragon alone.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { SKY, fillIn, inDim, prepareSite, releaseSites, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const reflexes = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));
/** A fireball's cloud: radius 3, growing to 7 over its 30 s. */
const cloudAt = (p: { x: number; y: number; z: number }, dim = "overworld"): Promise<string> =>
  arena.cmd(`execute in minecraft:${dim} run summon minecraft:area_effect_cloud ${p.x} ${p.y} ${p.z} {Radius:3.0f,Duration:600,RadiusPerTick:0.00667f,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
const killClouds = (): Promise<string> => h.run(`kill @e[type=minecraft:area_effect_cloud,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..120]`);

before(async () => {
  arena = await openArena("FireTestBot");
  useArena(arena);
});

after(async () => {
  arena?.body.reflexes.stop();
  await killClouds().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await releaseSites();
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await killClouds().catch(() => undefined);
  await arena.reset();
});

/** Waits for the next out_of_breath line after `cursor`, up to `ms`; null when none came. */
async function nextBreathLine(cursor: number, ms = 12000): Promise<string | null> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline && arena.bot.health > 0) {
    const line = reflexes(cursor).find((e) => e.name === "out_of_breath");
    if (line) return line.detail;
    await sleep(100);
  }
  return null;
}

describe("the breath under repeated fire", () => {
  test("on open ground with clouds landing at its spot again and again, it walks away each time, not one up beside them", async () => {
    await h.wearIron();
    await h.give("cobblestone", 32);
    arena.body.reflexes.start();
    const first = { x: arena.bot.entity.position.x, y: arena.origin.y, z: arena.bot.entity.position.z };
    const lines: string[] = [];
    try {
      for (let round = 0; round < 3; round++) {
        const p = arena.bot.entity.position;
        const cursor = arena.body.events.cursor();
        // The dragon fires at the bot where it stands now.
        await cloudAt({ x: p.x, y: Math.floor(p.y + 0.01), z: p.z });
        const line = await nextBreathLine(cursor);
        lines.push(line ?? "no reflex");
        await arena.body.reflexes.settled();
      }
    } finally {
      arena.body.reflexes.stop();
      await killClouds();
    }
    // Before 4j the quickest way won: one up, onto a block beside the cloud, where the next cloud lands too.
    for (const line of lines) assert.match(line, /a walk of \d+ blocks away/, lines.join(" | "));
    const q = arena.bot.entity.position;
    assert.ok(Math.hypot(q.x - first.x, q.z - first.z) > 6, `away from the first cloud: ${Math.hypot(q.x - first.x, q.z - first.z).toFixed(1)}; ${lines.join(" | ")}`);
    assert.ok(arena.bot.health > 0, "alive");
  });

  test("on a tower's top with a full water bucket, under fire, it drops off the tower away from the cloud, and the fall is caught", async () => {
    await prepareSite(SKY);
    const top = SKY.top + 20;
    await fillIn(SKY.dim, { x: SKY.x, y: SKY.top, z: SKY.z }, { x: SKY.x, y: top - 1, z: SKY.z }, "minecraft:end_stone");
    await inDim(SKY.dim, `tp {bot} ${SKY.x + 0.5} ${top} ${SKY.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - top) < 0.1, "on the tower", 15000);
    await h.wearIron();
    await h.give("cobblestone", 16);
    await h.give("water_bucket");
    await arena.cmd(`kill @e[type=!minecraft:player,x=${SKY.x - 8},y=${SKY.top - 3},z=${SKY.z - 8},dx=16,dy=40,dz=16]`);
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    let line: string | null = null;
    try {
      await cloudAt({ x: SKY.x + 0.5, y: top, z: SKY.z + 0.5 });
      line = await nextBreathLine(cursor, 15000);
      await arena.body.reflexes.settled();
    } finally {
      arena.body.reflexes.stop();
      await inDim(SKY.dim, `kill @e[type=minecraft:area_effect_cloud,x=${SKY.x},y=${top},z=${SKY.z},distance=..30]`);
    }
    const q = arena.bot.entity.position;
    const fall = reflexes(cursor).find((e) => e.name === "break_fall")?.detail ?? "no break_fall";
    // Before 4j: one up, on the tower, where the next fireball lands.
    assert.match(line ?? "", /a drop of \d+ blocks/, `${line} | ${fall}`);
    assert.ok(Math.abs(q.y - SKY.top) < 0.6 && Math.hypot(q.x - (SKY.x + 0.5), q.z - (SKY.z + 0.5)) > 0.9, `down off the tower: ${q}; ${line}`);
    assert.match(fall, /a planned drop: .*water placed.*the water is back in the bucket/, fall);
    assert.equal(inventoryCount(arena.bot, "water_bucket"), 1);
    assert.ok(arena.bot.health >= 12, `health ${arena.bot.health}; ${line} | ${fall}`);
  });
});

describe("the breath on a tower's top, with clouds on the ground below", () => {
  test("clouds by the tower's foot from the fire before: a drop off the tower anyway, landing out of their reach", async () => {
    await prepareSite(SKY);
    const top = SKY.top + 9;
    await fillIn(SKY.dim, { x: SKY.x, y: SKY.top, z: SKY.z }, { x: SKY.x, y: top - 1, z: SKY.z }, "minecraft:end_stone");
    await inDim(SKY.dim, `tp {bot} ${SKY.x + 0.5} ${top} ${SKY.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - top) < 0.1, "on the tower", 15000);
    await h.wearIron();
    await h.give("cobblestone", 16);
    await h.give("water_bucket");
    await arena.cmd(`kill @e[type=!minecraft:player,x=${SKY.x - 8},y=${SKY.top - 3},z=${SKY.z - 8},dx=16,dy=40,dz=16]`);
    // Two on the ground, 4.5 east and west of the tower's column: no landing is away from both (6 or
    // more), those north and south are out of their reach for the next 5 s, those east and west not.
    const ground = [
      { x: SKY.x + 5, y: SKY.top, z: SKY.z + 0.5 },
      { x: SKY.x - 4, y: SKY.top, z: SKY.z + 0.5 }
    ];
    for (const g of ground) await cloudAt(g);
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    let line: string | null = null;
    try {
      await cloudAt({ x: SKY.x + 0.5, y: top, z: SKY.z + 0.5 });
      line = await nextBreathLine(cursor, 15000);
      await arena.body.reflexes.settled();
    } finally {
      arena.body.reflexes.stop();
      await inDim(SKY.dim, `kill @e[type=minecraft:area_effect_cloud,x=${SKY.x},y=${top},z=${SKY.z},distance=..30]`);
    }
    const q = arena.bot.entity.position;
    const fall = reflexes(cursor).find((e) => e.name === "break_fall")?.detail ?? "no break_fall";
    // Before: "1 up", on the tower's top, where the fire is aimed.
    assert.match(line ?? "", /a drop of \d+ blocks/, `${line} | ${fall}`);
    assert.ok(Math.abs(q.y - SKY.top) < 0.6, `down off the tower: ${q}; ${line}`);
    const nearest = Math.min(...ground.map((g) => Math.hypot(q.x - g.x, q.z - g.z)));
    assert.ok(nearest > 3.5, `landed out of the ground clouds' reach: ${nearest.toFixed(1)} from the nearest; ${line}`);
    assert.match(fall, /a planned drop: .*the water is back in the bucket/, fall);
    assert.ok(arena.bot.health >= 12, `health ${arena.bot.health}; ${line} | ${fall}`);
  });
});

describe("the defend reflex and the dragon", () => {
  test("hit by the dragon as it swoops past, the bot does not stand and fight it", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    // Within the defend reflex's reach (3.5): where it swoops past the bot.
    const spot = arena.at(3, 0, 0);
    await h.run(`summon minecraft:ender_dragon ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Silent:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "ender_dragon"), "the dragon at the client", 10000);
    const dragon = Object.values(arena.bot.entities).find((e) => e.name === "ender_dragon");
    const reach = dragon ? dragon.position.distanceTo(arena.bot.entity.position) : Infinity;
    assert.ok(reach < 3.5, `the dragon within the defend reflex's reach: ${reach.toFixed(1)}`);
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    try {
      await h.run(`damage {bot} 2 minecraft:mob_attack by @e[type=minecraft:ender_dragon,limit=1,sort=nearest]`);
      await sleep(3000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await h.run("kill @e[type=minecraft:ender_dragon]");
    }
    // Before 4j: "defend: attacked by ender_dragon", and a sword fight for up to 20 s.
    const fights = reflexes(cursor).filter((e) => e.name === "defend");
    assert.deepEqual(fights, [], JSON.stringify(reflexes(cursor)));
  });
});
