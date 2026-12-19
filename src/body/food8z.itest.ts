// Server tests of round 8z (docs/phases/8z.md): the food by its points. The owner, 2026-11-23 (translated): "a small
// meal would be perfect for that [the bot at 17, where it does not heal], because it does not waste the points of a big
// one ... Food search in the overworld is ALWAYS at the surface."
//  1. "gap": health 15, the bar at 17 or a little under, 4 sweet berries and 4 cooked beef carried, the reflexes on: the
//     berries eaten (2 to 19, where the body heals), the beef kept, the health back up. "big": the bar at 10 or under:
//     the beef first. Both as on the line (food.ts chooseFood weighs the waste already): a check the round keeps it.
//  2. "count": z6a-s1 at 45.5 min, 17 berries and mc.gatherFood({ meals: 16 }) at the surface, 2 cows in sight: on the
//     line it stopped at its target at once (17 "meals"); by points (6.8) it hunts.
//  3. "below": the same 17 berries in a sealed cell under 7 blocks of rock, cows on the ground beside it: on the line
//     the call ends at once below ground; by points it climbs up first and hunts at the surface.
// The file imports nothing of round 8z, so the same file runs on the line (a frozen copy with this file copied in).
// FOOD8Z (a comma list of gap, big, count, below; default all) picks the tests.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 8z -- npx tsx --test --test-concurrency=1 src/body/food8z.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { lookedOver, undergroundAt, type GatherFoodResult } from "./gatherFood";
import { inventoryCount } from "./items";
import { nearbyEntities } from "./observe";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ONLY = (process.env.FOOD8Z ?? "gap,big,count,below").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);

/** A yard of grass in the sky away from the arena: x and z YX-20..YX+20, the floor at YY-1, barriers 3 high round it. */
const YX = 8320;
const YY = 200;
const YZ = 8320;
const YARD = { lo: { x: YX - 20, y: YY - 1, z: YZ - 20 }, hi: { x: YX + 20, y: YY + 14, z: YZ + 20 } };
const inYard = `x=${YARD.lo.x},y=${YARD.lo.y - 40},z=${YARD.lo.z},dx=${YARD.hi.x - YARD.lo.x},dy=80,dz=${YARD.hi.z - YARD.lo.z}`;

async function fillTried(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let r = "";
  for (let attempt = 0; attempt < 50; attempt++) {
    r = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) return;
    await sleep(200);
  }
  throw new Error(`the yard: fill of ${block} answered "${r}"`);
}

async function buildYard(): Promise<void> {
  const { lo, hi } = YARD;
  await h.run(`forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  await fillTried({ x: lo.x, y: lo.y, z: lo.z }, hi, "air");
  await fillTried(lo, { x: hi.x, y: lo.y, z: hi.z }, "grass_block");
  for (const [a, b] of [
    [{ x: lo.x, y: YY, z: lo.z }, { x: hi.x, y: YY + 2, z: lo.z }],
    [{ x: lo.x, y: YY, z: hi.z }, { x: hi.x, y: YY + 2, z: hi.z }],
    [{ x: lo.x, y: YY, z: lo.z }, { x: lo.x, y: YY + 2, z: hi.z }],
    [{ x: hi.x, y: YY, z: lo.z }, { x: hi.x, y: YY + 2, z: hi.z }]
  ]) await fillTried(a, b, "barrier");
  await h.run(`kill @e[type=!minecraft:player,${inYard}]`);
}

const HOSTILES = ["skeleton", "zombie", "creeper", "spider", "enderman", "witch", "slime", "phantom", "drowned", "husk", "stray"];
async function killHostilesAbout(): Promise<void> {
  for (const kind of HOSTILES) await h.run(`execute positioned ${YX} ${YY} ${YZ} run kill @e[type=minecraft:${kind},distance=..160]`);
}

/** The hunger bar to `food` or a little under (no regeneration under 18), then the health to `to` (magic, from full). */
async function lowAt(to: number, food: number): Promise<void> {
  // A slow hunger (amplifier 40): the bar goes down a point at a time, not past what is asked by much.
  await arena.cmd("effect give {bot} minecraft:hunger 30 40 true");
  await eventually(() => arena.bot.food <= food, `food ${food}`, 30000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await eventually(() => arena.bot.health >= 20, "full health", 8000).catch(() => undefined);
  await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - to))} minecraft:magic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`, 5000);
}

/** What the bot eats while the reflexes run, in order: an item whose count goes down. */
async function mealsWhile(ms: number, until: () => boolean, names: string[]): Promise<string[]> {
  const eaten: string[] = [];
  let last = Object.fromEntries(names.map((n) => [n, inventoryCount(arena.bot, n)]));
  const deadline = Date.now() + ms;
  const look = (): void => {
    const now = Object.fromEntries(names.map((n) => [n, inventoryCount(arena.bot, n)]));
    for (const n of names) for (let i = now[n]; i < last[n]; i++) eaten.push(n);
    last = now;
  };
  while (Date.now() < deadline && !until()) {
    await sleep(50);
    look();
  }
  // The slot's update can come after the bar's (the first run's "big": the bar at 18, the beef still 4 at that look).
  await sleep(800);
  look();
  return eaten;
}

async function gather(options: Record<string, unknown>, timeoutMs: number): Promise<{ status: string; value: GatherFoodResult; error?: unknown; seconds: number }> {
  const t0 = Date.now();
  const r = await arena.body.runProgram(`return await mc.gatherFood(${JSON.stringify(options)});`, { timeoutMs });
  return { status: r.status, value: r.value as GatherFoodResult, error: r.error, seconds: (Date.now() - t0) / 1000 };
}

const cows = (): number => nearbyEntities(arena.bot, { name: "cow", maxDistance: 64 }).length;

before(async () => {
  arena = await openArena("Food8zBot");
  await arena.cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
  await h.run(`kill @e[type=!minecraft:player,${inYard}]`).catch(() => undefined);
  await h.run(`forceload remove ${YARD.lo.x} ${YARD.lo.z} ${YARD.hi.x} ${YARD.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  lookedOver(arena.bot, true);
});

describe("8z: the meal by the gap (the eat reflex)", () => {
  test("health 15, the bar at 17: the berries eaten, not the steak, and the health comes back", { skip: !want("gap"), timeout: 90_000 }, async (t) => {
    await h.give("sweet_berries", 4);
    await h.give("cooked_beef", 4);
    await lowAt(15, 17);
    const from = { health: arena.bot.health, food: arena.bot.food };
    arena.body.reflexes.start();
    const eaten = await mealsWhile(25_000, () => arena.bot.health >= from.health + 2, ["sweet_berries", "cooked_beef"]);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const end = { health: arena.bot.health, food: arena.bot.food, berries: inventoryCount(arena.bot, "sweet_berries"), beef: inventoryCount(arena.bot, "cooked_beef") };
    t.diagnostic(JSON.stringify({ from, eaten, end }));
    assert.ok(from.food >= 13 && from.food <= 17, `the bar at 13 to 17 (${from.food}): a gap the berries fill without waste`);
    assert.ok(eaten.length >= 1, "a meal");
    assert.equal(eaten[0], "sweet_berries", `the small meal first: ${eaten.join(", ")}`);
    assert.equal(end.beef, 4, "the steak kept");
    assert.ok(end.health >= from.health + 2, `healed: ${from.health} to ${end.health}`);
  });

  test("the bar at 10 or under: the steak first (a big gap, the big meal)", { skip: !want("big"), timeout: 90_000 }, async (t) => {
    await h.give("sweet_berries", 4);
    await h.give("cooked_beef", 4);
    await lowAt(15, 10);
    const from = { health: arena.bot.health, food: arena.bot.food };
    arena.body.reflexes.start();
    const eaten = await mealsWhile(15_000, () => arena.bot.food >= 18, ["sweet_berries", "cooked_beef"]);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    t.diagnostic(JSON.stringify({ from, eaten, end: { health: arena.bot.health, food: arena.bot.food, berries: inventoryCount(arena.bot, "sweet_berries"), beef: inventoryCount(arena.bot, "cooked_beef") } }));
    assert.ok(from.food <= 12, `a gap of 8 or more (${from.food})`);
    assert.equal(eaten[0], "cooked_beef", `the big meal first: ${eaten.join(", ")}`);
  });
});

describe("8z: mc.gatherFood by points (z6a-s1: 17 berries)", () => {
  test("at the surface, 17 berries and the call for 16: it hunts the cows in sight (the line: 'target' at once)", { skip: !want("count"), timeout: 120_000 }, async (t) => {
    await buildYard();
    await killHostilesAbout();
    await h.give("stone_sword");
    await h.give("sweet_berries", 17);
    await h.run(`tp ${arena.bot.username} ${YX + 0.5} ${YY} ${YZ + 0.5} -90 0`);
    await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(YX + 0.5, YY, YZ + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot in the yard", 10000);
    await eventually(() => arena.bot.blockAt(new Vec3(YX + 10, YY - 1, YZ))?.name === "grass_block", "the yard at the client", 15000);
    for (const [dx, dz] of [[7, 3], [9, -4]]) await h.run(`summon minecraft:cow ${YX + dx + 0.5} ${YY} ${YZ + dz + 0.5} {PersistenceRequired:1b}`);
    await eventually(() => cows() === 2, "2 cows in the yard", 10000);
    const r = await gather({ meals: 16, maxSeconds: 45 }, 70_000);
    t.diagnostic(JSON.stringify({ status: r.status, seconds: r.seconds, value: r.value, error: r.error, inv: countInventory(arena.bot.inventory.slots) }));
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.notEqual(r.value.stoppedBecause, "target", "17 berries are not 16 meals");
    assert.ok((r.value.killed.cow ?? 0) >= 1, `the cows hunted: ${JSON.stringify(r.value.killed)}`);
  });

  test("below ground, the same 17 berries: it climbs up first and hunts at the surface (the line: ends at once below ground)", { skip: !want("below"), timeout: 200_000 }, async (t) => {
    await buildYard();
    await killHostilesAbout();
    await h.give("stone_sword");
    await h.give("stone_pickaxe");
    await h.give("sweet_berries", 17);
    // A stone block 5 by 5 and 9 high, grass on top, the bot sealed in a cell at its bottom: 7 blocks of rock over its head
    // (gatherFood.ts DEEP_COVER 6), its top 9 over the yard (the cows within PREY_DY 10 of it: the first run's 11 were not).
    await fillTried({ x: YX - 2, y: YY, z: YZ - 2 }, { x: YX + 2, y: YY + 8, z: YZ + 2 }, "stone");
    await fillTried({ x: YX - 2, y: YY + 8, z: YZ - 2 }, { x: YX + 2, y: YY + 8, z: YZ + 2 }, "grass_block");
    await fillTried({ x: YX, y: YY, z: YZ }, { x: YX, y: YY + 1, z: YZ }, "air");
    await h.run(`tp ${arena.bot.username} ${YX + 0.5} ${YY} ${YZ + 0.5}`);
    await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(YX + 0.5, YY, YZ + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot in the cell", 10000);
    await eventually(() => arena.bot.blockAt(new Vec3(YX, YY + 8, YZ))?.name === "grass_block", "the block at the client", 15000);
    await sleep(1500);
    const below = undergroundAt(arena.bot);
    for (const [dx, dz] of [[9, 4], [-10, -5]]) await h.run(`summon minecraft:cow ${YX + dx + 0.5} ${YY} ${YZ + dz + 0.5} {PersistenceRequired:1b}`);
    // Counted from the client's entities (the bot in its cell sees none of them).
    const cowsAll = (): string[] => Object.values(arena.bot.entities).filter((e) => e.name === "cow").map((e) => `${Math.round(e.position.x - YX)},${Math.round(e.position.y - YY)},${Math.round(e.position.z - YZ)}`);
    await eventually(() => cowsAll().length === 2, "2 cows in the yard", 10000);
    const r = await gather({ meals: 16, maxSeconds: 120 }, 150_000);
    const endBelow = undergroundAt(arena.bot);
    t.diagnostic(JSON.stringify({ below, endBelow, cowsAfter: cowsAll(), status: r.status, seconds: r.seconds, value: r.value, error: r.error }));
    assert.ok(below, "the cell counts as below ground");
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value.climbedFrom, YY, "it climbed up from the cell first");
    assert.equal(endBelow, false, "at the surface at the end");
    assert.ok((r.value.killed.cow ?? 0) >= 1, `the cows hunted at the surface: ${JSON.stringify(r.value.killed)}`);
  });
});
