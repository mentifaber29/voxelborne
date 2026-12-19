// The way into the Nether (phase 5i): the arrival's lava covered, and a flight that does not lead back
// into mobs met on the way. Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { secureArrival } from "./arrival";
import { ActionError } from "./errors";
import type { BodyEvent } from "./events";
import { recordFalls, type FallRecord } from "./fallLog";

type BodyEventOf<T extends BodyEvent["type"]> = Extract<BodyEvent, { type: T }>;
import { inventoryCount } from "./items";
import { goTo } from "./nav";
import { useOn } from "./use";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context(new AbortController().signal);
const reflexes = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));

before(async () => {
  arena = await openArena("ArrivalTestBot");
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

async function hurtTo(to: number): Promise<void> {
  await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - to))} minecraft:generic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`);
}

describe("unarmed with a mob that stays (5i)", () => {
  test("in a pocket with a zombie, unarmed with planks, sticks and cobblestone: a stone sword made and in hand, not a flight", async () => {
    // A pocket: stone walls round a 5 by 5 floor, two high, a roof on them.
    await h.fill(arena.at(-3, 0, -3), arena.at(3, 2, 3), "stone");
    await h.fill(arena.at(-2, 0, -2), arena.at(2, 1, 2), "air");
    await h.give("oak_planks", 6);
    await h.give("stick", 2);
    await h.give("cobblestone", 3);
    const spot = arena.at(2, 0, 2);
    await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {PersistenceRequired:1b,active_effects:[{id:"minecraft:fire_resistance",duration:4000,amplifier:0}]}`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "arm_up" || e.name === "flee"), "a reaction", 20000);
    const first = reflexes(cursor).find((e) => e.name === "arm_up" || e.name === "flee");
    assert.equal(first?.name, "arm_up", JSON.stringify(reflexes(cursor)));
    assert.match(first?.detail ?? "", /a crafting table set down and a stone_sword/, first?.detail);
    assert.ok(inventoryCount(arena.bot, "stone_sword") >= 1);
    await eventually(() => arena.bot.heldItem?.name === "stone_sword", "the sword in hand (the fight that follows)", 15000);
    await h.run(`kill @e[type=minecraft:zombie,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..20]`);
  });

  test("unarmed with nothing to make a sword of: the flight, as before", async () => {
    const spot = arena.at(3, 0, 0);
    await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,PersistenceRequired:1b,active_effects:[{id:"minecraft:fire_resistance",duration:4000,amplifier:0}]}`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "arm_up" || e.name === "flee"), "a reaction", 20000);
    assert.equal(reflexes(cursor).find((e) => e.name === "arm_up" || e.name === "flee")?.name, "flee");
  });
});

describe("the arrival (5i)", () => {
  test("lava next to the way out: covered with carried cobblestone, and said", async () => {
    await h.give("cobblestone", 16);
    // Lava sources in pits in the floor, two blocks off on two sides, as round 5g's r1 arrival portal.
    for (const [dx, dz] of [
      [2, 0],
      [2, 1],
      [-2, 0],
      [0, -2]
    ]) {
      await h.setBlock(arena.at(dx, -1, dz), "lava");
    }
    await eventually(() => [arena.at(2, -1, 0), arena.at(-2, -1, 0), arena.at(0, -1, -2)].every((p) => h.nameAt(p) === "lava"), "the lava at the client");
    const report = await secureArrival(ctx());
    assert.ok(report.lava >= 4, JSON.stringify(report));
    assert.ok(report.covered >= 4, JSON.stringify(report));
    assert.match(report.text, /lava at \d+ cells within 3 blocks \(.*\), covered \d+ with blocks/);
    for (const p of [arena.at(2, -1, 0), arena.at(-2, -1, 0), arena.at(0, -1, -2)]) assert.notEqual(h.nameAt(p), "lava", `${JSON.stringify(p)} still lava`);
    assert.ok(inventoryCount(arena.bot, "cobblestone") <= 12);
  });

  test("no blocks to cover it with: the lava is said, and that it is left", async () => {
    await h.setBlock(arena.at(2, -1, 0), "lava");
    await eventually(() => h.nameAt(arena.at(2, -1, 0)) === "lava", "the lava at the client");
    const report = await secureArrival(ctx());
    assert.equal(report.covered, 0);
    assert.match(report.text, /left \(no stone or netherrack carried to cover it\): keep off them/);
  });

  test("a flight along the way back stops short of mobs met on it (5g r1: it fled back to the arrival portal into piglins)", async () => {
    // Under a roof, so the flight retreats along the trail.
    await h.fill(arena.at(-12, 3, -12), arena.at(12, 3, 12), "stone");
    arena.body.reflexes.start();
    // The way: from the west end to the east end (the reflexes keep it as the trail; a restart would forget it).
    for (const x of [-9, -6, -3, 0, 3, 6, 9]) await goTo(ctx(), arena.at(x, 0, 0), { range: 0 });
    // Mobs at the west end of the way, 20 blocks from where the bot ends up: beyond the 14 the flight watches.
    for (const dz of [-1, 0, 1]) {
      const spot = arena.at(-11, 0, dz);
      await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,PersistenceRequired:1b,Tags:["westgroup"],active_effects:[{id:"minecraft:fire_resistance",duration:4000,amplifier:0}]}`);
    }
    await hurtTo(5);
    const cursor = arena.body.events.cursor();
    const spot = arena.at(11, 0, 1);
    const west = new Vec3(arena.at(-11, 0, 0).x + 0.5, arena.origin.y, arena.origin.z + 0.5);
    // How close the flight comes to them, sampled as it runs (a leg goes up to 6 s without a second look).
    let closest = Infinity;
    const timer = setInterval(() => {
      closest = Math.min(closest, arena.bot.entity.position.distanceTo(west));
    }, 100);
    try {
      await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,PersistenceRequired:1b,active_effects:[{id:"minecraft:fire_resistance",duration:4000,amplifier:0}]}`);
      // The flight's end: its event comes when it is over.
      await eventually(() => reflexes(cursor).some((e) => e.name === "flee"), "the flight's end", 25000).catch(() => undefined);
      await arena.body.reflexes.settled();
    } finally {
      clearInterval(timer);
    }
    assert.ok(reflexes(cursor).some((e) => e.name === "flee"), JSON.stringify(reflexes(cursor)));
    assert.ok(closest >= 8, `came within ${closest.toFixed(1)} blocks of the mobs at the west end: ${JSON.stringify(reflexes(cursor))}`);
  });
});

describe("the fall record for the trace (5i)", () => {
  test("a drop of 7 blocks is written down, from where it began to the ground, with the ticks before it", async () => {
    const falls: FallRecord[] = [];
    recordFalls(arena.bot, (fall) => falls.push(fall));
    // 7 up: the arena's barrier roof is 9 above its floor.
    await arena.cmd(`tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y + 7} ${arena.origin.z + 0.5}`);
    await eventually(() => falls.length > 0, "a fall written down", 10000);
    assert.ok(falls[0].blocks >= 6 && falls[0].blocks <= 7.5, JSON.stringify(falls[0]));
    assert.equal(falls[0].landedIn, "ground");
    assert.ok(falls[0].ticks.length >= 10, JSON.stringify(falls[0]));
  });
});

describe("lava at the death, for the death notice (5i)", () => {
  const deathEvent = (cursor: number) => arena.body.events.since(cursor).find((e) => e.type === "death") as (BodyEventOf<"death"> | undefined);

  test("dead in the lava itself: the death event says in the lava", async () => {
    await h.fill(arena.at(-1, -1, -1), arena.at(1, 0, 1), "lava");
    await eventually(() => h.nameAt(arena.at(0, 0, 0)) === "lava", "the lava at the client");
    const cursor = arena.body.events.cursor();
    await eventually(() => deathEvent(cursor) !== undefined, "the death", 20000);
    assert.equal(deathEvent(cursor)?.inLava, true, JSON.stringify(deathEvent(cursor)));
    await eventually(() => arena.bot.health > 0, "the respawn", 10000);
  });

  test("dead beside lava, on the ground: not in it, lava beside", async () => {
    await h.setBlock(arena.at(1, -1, 0), "lava");
    await eventually(() => h.nameAt(arena.at(1, -1, 0)) === "lava", "the lava at the client");
    const cursor = arena.body.events.cursor();
    await arena.cmd("kill {bot}");
    await eventually(() => deathEvent(cursor) !== undefined, "the death", 10000);
    const death = deathEvent(cursor);
    assert.notEqual(death?.inLava, true, JSON.stringify(death));
    assert.equal(death?.lavaBeside, true, JSON.stringify(death));
    await eventually(() => arena.bot.health > 0, "the respawn", 10000);
  });
});

describe("a lava bucket poured where it flows onto the bot (5i: r1 run 4 burned so at 1.8 min)", () => {
  test("into its own cell or the one beside its feet: refused; into a pit two off: poured", async () => {
    await h.give("lava_bucket");
    for (const cell of [arena.at(0, 0, 0), arena.at(1, 0, 0)]) {
      const error = await useOn(ctx(), "lava_bucket", cell).then(() => null, (e: unknown) => e);
      assert.ok(error instanceof ActionError && error.code === "cannot_place" && /would flow onto you/.test(error.message), String(error));
    }
    assert.notEqual(h.nameAt(arena.at(0, 0, 0)), "lava");
    // A pit in the floor two off: the lava stays in it.
    await h.setBlock(arena.at(2, -1, 0), "air");
    await eventually(() => h.nameAt(arena.at(2, -1, 0)) === "air", "the pit at the client");
    const poured = await useOn(ctx(), "lava_bucket", arena.at(2, -1, 0));
    assert.equal(poured.after, "lava");
    assert.ok(arena.bot.health >= 19, `health ${arena.bot.health}`);
  });
});

describe("fire the body touches from the next cell (5i: n3 died twice so, the reflex never came)", () => {
  test("soul fire in the diagonal cell the body overlaps: out of it", async () => {
    // The bot at the corner of its cell, its body over the cell diagonally beside, where soul fire burns on soul soil.
    const cell = arena.at(1, 0, 1);
    await h.setBlock(arena.at(1, -1, 1), "soul_soil");
    await h.setBlock(cell, "soul_fire");
    await eventually(() => h.nameAt(cell) === "soul_fire", "the soul fire at the client");
    await arena.cmd(`tp {bot} ${arena.origin.x + 0.78} ${arena.origin.y} ${arena.origin.z + 0.78}`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - (arena.origin.x + 0.78)) < 0.05, "at the corner");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "out_of_fire"), "the out_of_fire reflex", 8000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  });
});
