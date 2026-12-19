// Server tests of round 6n: mc.gatherFood, the food for the Nether in one go. A pasture beyond sight (the bot
// walks out to it, kills the grown animals, leaves the calf, cooks the meat and ends at its target); below ground
// (it climbs up first); a night falling (it stops at dusk and says so); the target met with chickens in sight
// (the owner's word: they are killed all the same); the chicken watcher with 40 meals carried (it hunts; 11l: in an End
// run, the mode set for that test).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 6n -- npx tsx --test --test-concurrency=1 src/body/gatherFood.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { cookLoad } from "./cook";
import { lookedOver, undergroundAt, type GatherFoodResult } from "./gatherFood";
import { inventoryCount } from "./items";
import { GATHER_MEALS } from "./netherKit";
import { nearbyEntities } from "./observe";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { armed, summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

/** A long pasture in the sky: x X0-8..X0+132, z Z0-12..Z0+12, a grass floor at Y-1, barriers round it. */
const X0 = 12600;
const Y = 200;
const Z0 = 12600;
const FIELD = { lo: { x: X0 - 9, y: Y - 2, z: Z0 - 13 }, hi: { x: X0 + 133, y: Y + 14, z: Z0 + 13 } };
const inField = `x=${FIELD.lo.x},y=${FIELD.lo.y},z=${FIELD.lo.z},dx=${FIELD.hi.x - FIELD.lo.x},dy=30,dz=${FIELD.hi.z - FIELD.lo.z}`;

async function buildField(): Promise<void> {
  await h.run(`forceload add ${FIELD.lo.x} ${FIELD.lo.z} ${FIELD.hi.x} ${FIELD.hi.z}`);
  // The barriers face by face (6u): one fill of the whole box with "outline" counts its 65,637 cells,
  // over the 32,768 a fill takes, so it was refused every time and the field had no barriers at all.
  const { lo, hi } = FIELD;
  const faces: Array<[{ x: number; y: number; z: number }, { x: number; y: number; z: number }]> = [
    [lo, { x: hi.x, y: lo.y, z: hi.z }],
    [{ x: lo.x, y: hi.y, z: lo.z }, hi],
    [lo, { x: lo.x, y: hi.y, z: hi.z }],
    [{ x: hi.x, y: lo.y, z: lo.z }, hi],
    [lo, { x: hi.x, y: hi.y, z: lo.z }],
    [{ x: lo.x, y: lo.y, z: hi.z }, hi]
  ];
  // Each fill tried again while the forceloaded chunks are still on their way ("not loaded").
  const fill = async (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, block: string): Promise<void> => {
    let r = "";
    for (let attempt = 0; attempt < 50; attempt++) {
      r = await h.run(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(r)) return;
      await sleep(200);
    }
    throw new Error(`the field: fill of ${block} answered "${r}"`);
  };
  for (const [a, b] of faces) await fill(a, b, "barrier");
  // In pieces: a fill is at most 32,768 blocks.
  for (let x = FIELD.lo.x + 1; x < FIELD.hi.x; x += 40) {
    const x2 = Math.min(FIELD.hi.x - 1, x + 39);
    await fill({ x, y: Y, z: FIELD.lo.z + 1 }, { x: x2, y: FIELD.hi.y - 1, z: FIELD.hi.z - 1 }, "air");
    await fill({ x, y: Y - 1, z: FIELD.lo.z + 1 }, { x: x2, y: Y - 1, z: FIELD.hi.z - 1 }, "grass_block");
  }
  // Light blocks over the floor (invisible, no collision): no monster spawns on it, by night either (under the
  // barrier roof a zombie does not burn by day; the second run's first test died to one that had spawned there).
  for (let x = FIELD.lo.x + 4; x < FIELD.hi.x; x += 10) for (const z of [Z0 - 7, Z0, Z0 + 7]) await h.run(`setblock ${x} ${Y + 5} ${z} minecraft:light[level=15]`);
}

/** Hostile mobs about the field (a skeleton in sight 55 off stopped the first run's hunts: tidy.ts's rule). */
const HOSTILES = ["skeleton", "stray", "bogged", "zombie", "husk", "zombie_villager", "drowned", "creeper", "spider", "cave_spider", "witch", "enderman", "slime", "phantom"];

async function killHostilesAbout(): Promise<void> {
  for (const kind of HOSTILES) await h.run(`execute positioned ${X0 + 60} ${Y} ${Z0} run kill @e[type=minecraft:${kind},distance=..160]`);
}

/** The bot at the field's west end, the field empty of mobs and items, the client with its blocks. */
async function toField(): Promise<void> {
  await killHostilesAbout();
  await h.run(`kill @e[type=!minecraft:player,${inField}]`);
  // 6o: and what fell through the floor to the ground under the field (a hole a test dug or a sand that fell).
  await h.run(`kill @e[type=!minecraft:player,x=${FIELD.lo.x},y=-64,z=${FIELD.lo.z},dx=${FIELD.hi.x - FIELD.lo.x},dy=${FIELD.lo.y + 63},dz=${FIELD.hi.z - FIELD.lo.z}]`);
  await h.run(`tp ${arena.bot.username} ${X0 + 0.5} ${Y} ${Z0 + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(X0 + 0.5, Y, Z0 + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot in the field", 10000);
  await eventually(() => arena.bot.blockAt(new Vec3(X0 + 120, Y - 1, Z0))?.name === "grass_block", "the field at the client", 15000);
  await sleep(500);
  await h.run(`kill @e[type=!minecraft:player,${inField}]`);
  await sleep(300);
}

async function summon(kind: string, x: number, z: number, nbt = "{PersistenceRequired:1b}"): Promise<void> {
  // bows1 (docs/phases/bows1.md): a skeleton with its bow (a /summon with NBT gives none: it drew no bow before).
  await summonArmed(h.run, `summon minecraft:${kind} ${x + 0.5} ${Y} ${z + 0.5} ${armed(kind, nbt)}`);
}

/** Mobs of a kind alive on the field (not those fallen through a hole to the ground 134 below: the floor has no barrier under it). */
const alive = (name: string, within = 160): number => nearbyEntities(arena.bot, { name, maxDistance: within }).filter((e) => e.position.y >= Y - 2).length;

async function gather(options: Record<string, unknown>, timeoutMs: number): Promise<{ status: string; value: GatherFoodResult; error?: unknown; seconds: number; hostiles: string[] }> {
  await killHostilesAbout();
  const hostiles = nearbyEntities(arena.bot, { kind: "hostile", maxDistance: 128 }).map((e) => `${e.name} ${Math.round(e.distance)}`);
  const t0 = Date.now();
  const r = await arena.body.runProgram(`return await mc.gatherFood(${JSON.stringify(options)});`, { timeoutMs });
  return { status: r.status, value: r.value as GatherFoodResult, error: r.error, seconds: (Date.now() - t0) / 1000, hostiles };
}

before(async () => {
  arena = await openArena("FoodTestBot");
  await buildField();
});

after(async () => {
  arena?.body.reflexes.stop();
  setPerception(arena.bot, OPEN);
  await h.run(`forceload remove ${FIELD.lo.x} ${FIELD.lo.z} ${FIELD.hi.x} ${FIELD.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await arena.cmd("time set 1000");
  setPerception(arena.bot, VANILLA);
  lookedOver(arena.bot, true);
});

describe("mc.gatherFood", () => {
  test("a pasture beyond sight: walks out to it, kills the grown animals (not the calf), cooks the meat, ends at its target", async (t) => {
    await h.give("stone_sword");
    // A pickaxe: the body digs its furnace back with one.
    await h.give("stone_pickaxe");
    await h.give("furnace");
    await h.give("coal", 4);
    await toField();
    // 95 to 110 blocks east: beyond the 68 a cow is drawn at.
    for (const [dx, dz] of [[95, -4], [100, 3], [104, -2], [110, 5]]) await summon("cow", X0 + dx, Z0 + dz);
    await summon("cow", X0 + 98, Z0 + 6, "{PersistenceRequired:1b,Age:-24000}");
    await eventually(() => alive("cow") === 5, "5 cows in the field", 10000);
    // 4 cows give 4 beef or more (1 to 3 each).
    const r = await gather({ meals: 4, maxSeconds: 300 }, 330_000);
    const inv = countInventory(arena.bot.inventory.slots);
    t.diagnostic(JSON.stringify({ hostiles: r.hostiles, status: r.status, seconds: r.seconds, value: r.value, error: r.error, inv }));
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value.stoppedBecause, "target");
    assert.ok(r.value.meals >= 4 && countMeals(inv) >= 4, `${r.value.meals} meals`);
    assert.ok((r.value.killed.cow ?? 0) >= 2, JSON.stringify(r.value.killed));
    assert.ok(r.value.legs >= 1, "a leg walked out to them");
    assert.ok(r.value.cooked >= 1, "the beef cooked");
    // The calf is left (a baby drops nothing).
    const calf = Object.values(arena.bot.entities).find((e) => e.name === "cow" && (e.metadata as unknown[])?.[16] === true);
    assert.ok(calf, "the calf lives");
    // The station packed: the furnace carried again, none standing.
    await eventually(() => inventoryCount(arena.bot, "furnace") === 1, "the furnace carried again", 20000);
  });

  test("below ground: climbs to the surface first, then takes the chickens in sight", async (t) => {
    await h.give("stone_sword");
    await h.give("stone_pickaxe");
    await toField();
    // A stone block 5 by 5 and 11 high round the bot, the bot in a sealed cell at its bottom, grass on top: 9 blocks
    // of rock over its head.
    const bx = X0 + 20;
    await h.fill({ x: bx - 2, y: Y, z: Z0 - 2 }, { x: bx + 2, y: Y + 10, z: Z0 + 2 }, "stone");
    await h.fill({ x: bx - 2, y: Y + 10, z: Z0 - 2 }, { x: bx + 2, y: Y + 10, z: Z0 + 2 }, "grass_block");
    await h.fill({ x: bx, y: Y, z: Z0 }, { x: bx, y: Y + 1, z: Z0 }, "air");
    await h.run(`tp ${arena.bot.username} ${bx + 0.5} ${Y} ${Z0 + 0.5}`);
    await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(bx + 0.5, Y, Z0 + 0.5)) < 0.5, "the bot in the cell", 10000);
    await sleep(1500);
    const below = undergroundAt(arena.bot);
    for (const [dx, dz] of [[8, 4], [12, -5]]) await summon("chicken", bx + dx, Z0 + dz);
    // Two raw chickens are no load for a station (3 or more): the call ends at its time, the chickens taken.
    const r = await gather({ meals: 2, maxSeconds: 120 }, 150_000);
    t.diagnostic(JSON.stringify({ below, status: r.status, seconds: r.seconds, value: r.value, error: r.error }));
    assert.ok(below, "the cell counts as below ground");
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value.climbedFrom, Y, "it climbed up from the cell");
    assert.ok((r.value.killed.chicken ?? 0) >= 1, `the chickens: ${JSON.stringify(r.value)}`);
    assert.equal(undergroundAt(arena.bot), false, "not below ground at the end");
  });

  test("30 blocks of rock over the head: climbs up them, in its time (the pathfinder's stair)", async (t) => {
    await h.give("stone_sword");
    await h.give("stone_pickaxe");
    // A stone tower 5 by 5 in the sky over the field's east end (y 220 to 250), grass on top, the bot sealed in a
    // cell at its bottom; nothing round it to hunt.
    const bx = X0 + 100;
    const by = 220;
    await h.run(`forceload add ${bx - 3} ${Z0 - 3} ${bx + 3} ${Z0 + 3}`);
    for (let y = by - 1; y <= by + 30; y += 8) await h.fill({ x: bx - 2, y, z: Z0 - 2 }, { x: bx + 2, y: Math.min(by + 30, y + 7), z: Z0 + 2 }, "stone");
    await h.fill({ x: bx - 2, y: by + 30, z: Z0 - 2 }, { x: bx + 2, y: by + 30, z: Z0 + 2 }, "grass_block");
    await h.fill({ x: bx, y: by, z: Z0 }, { x: bx, y: by + 1, z: Z0 }, "air");
    await h.run(`tp ${arena.bot.username} ${bx + 0.5} ${by} ${Z0 + 0.5}`);
    await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(bx + 0.5, by, Z0 + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot in the tower's cell", 10000);
    await sleep(1500);
    const below = undergroundAt(arena.bot);
    const r = await gather({ meals: 2, maxSeconds: 240 }, 270_000);
    const top = arena.bot.entity.position.y;
    t.diagnostic(JSON.stringify({ below, top, status: r.status, seconds: r.seconds, value: r.value, error: r.error }));
    await h.fill({ x: bx - 2, y: by - 1, z: Z0 - 2 }, { x: bx + 2, y: by + 33, z: Z0 + 2 }, "air").catch(() => undefined);
    await h.run(`forceload remove ${bx - 3} ${Z0 - 3} ${bx + 3} ${Z0 + 3}`).catch(() => undefined);
    assert.ok(below, "the cell counts as below ground");
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value.climbedFrom, by);
    assert.ok(top >= by + 30, `on top (y ${top})`);
  });

  test("a batch left in its station (the call cut while it cooked, the bot 50 blocks off): the next call walks back for it", async (t) => {
    await h.give("stone_sword");
    await h.give("stone_pickaxe");
    await h.give("furnace");
    await h.give("coal", 2);
    await h.give("beef", 6);
    await toField();
    // The first call cooks at once (the 6 raw make the 6) and is cut 12 s in, the load under way in its furnace.
    const cut = await arena.body.runProgram(`return await mc.gatherFood({ meals: 6 });`, { timeoutMs: 12_000 });
    const left = cookLoad(arena.bot);
    t.diagnostic(JSON.stringify({ cut: cut.status, left: left && { input: left.input, count: left.count, at: left.at } }));
    assert.ok(left, "a load under way when the call was cut");
    await h.run(`tp ${arena.bot.username} ${X0 + 55.5} ${Y} ${Z0 + 0.5}`);
    await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(X0 + 55.5, Y, Z0 + 0.5)) < 1, "the bot 50 blocks off", 10000);
    const r = await gather({ meals: 6, maxSeconds: 150 }, 170_000);
    t.diagnostic(JSON.stringify({ status: r.status, seconds: r.seconds, value: r.value, error: r.error, inv: countInventory(arena.bot.inventory.slots) }));
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value.stoppedBecause, "target");
    assert.ok(r.value.meals >= 6, `${r.value.meals} meals`);
    assert.equal(cookLoad(arena.bot), null, "nothing left under way");
    await eventually(() => inventoryCount(arena.bot, "furnace") === 1, "the furnace carried again", 20000);
  });

  test("raw meat and no station (no furnace, no cobblestone; c2's run C after): 8 stone in sight dug, a furnace made, the beef cooked", async (t) => {
    await h.give("stone_sword");
    await h.give("stone_pickaxe");
    await h.give("oak_log", 16);
    await h.give("beef", 6);
    await toField();
    // A wall of stone 5 long, 2 high, 6 blocks east of the bot: 10 blocks in sight.
    await h.fill({ x: X0 + 6, y: Y, z: Z0 - 2 }, { x: X0 + 6, y: Y + 1, z: Z0 + 2 }, "stone");
    // 6o: 300 s, not 200 (it stops at its target: 60 to 80 s on a quiet server; the review's loaded run had 7 of 8
    // cobblestone and walked off: the fetch now goes again at once).
    const r = await gather({ meals: 6, maxSeconds: 300 }, 330_000);
    const inv = countInventory(arena.bot.inventory.slots);
    t.diagnostic(JSON.stringify({ status: r.status, seconds: r.seconds, value: r.value, error: r.error, inv }));
    await h.fill({ x: X0 + 6, y: Y, z: Z0 - 2 }, { x: X0 + 6, y: Y + 1, z: Z0 + 2 }, "air").catch(() => undefined);
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value.stoppedBecause, "target");
    assert.ok(r.value.meals >= 6, `${r.value.meals} meals`);
  });

  test("a night falling: stops at the dusk and says what to do", async (t) => {
    await h.give("stone_sword");
    await toField();
    // 30 s of day left (a day's tick is 1/20 s), no animals in sight: it walks on until the dusk.
    await arena.cmd("time set 11400");
    const r = await gather({ meals: 10, maxSeconds: 200 }, 220_000);
    t.diagnostic(JSON.stringify({ status: r.status, seconds: r.seconds, value: r.value, error: r.error }));
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value.stoppedBecause, "night");
    // 6o, the owner's night rule in 6p's words: no idle night, other work meanwhile, below ground by preference.
    assert.match(r.value.next, /^night: no hunt until day; do other work meanwhile, below ground by preference \(mining, ore, obsidian\), .*; then call mc\.gatherFood\(\) again$/);
    assert.doesNotMatch(r.value.next, /pillar|wait until day/);
    assert.ok(r.seconds < 60, `${r.seconds} s`);
  });

  test("the owner's word: the target met, the chickens in sight are killed all the same and their feathers picked up", async (t) => {
    await h.give("stone_sword");
    // red1 (docs/phases/red1.md): the call's default target carried, GATHER_MEALS (64 since the owner's word of 2026-11-22,
    // 9a8337a0; 40 before). The 40 cooked beef of 6n met the default of then; against 64 the call hunted on to the program's
    // 120 s and never reached its chickens (red on the line since 9a8337a0, the bisect in the record).
    await h.give("cooked_beef", GATHER_MEALS);
    await toField();
    for (const [dx, dz] of [[6, 3], [9, -4]]) await summon("chicken", X0 + dx, Z0 + dz);
    await eventually(() => alive("chicken", 40) === 2, "2 chickens", 10000);
    const r = await gather({}, 120_000);
    t.diagnostic(JSON.stringify({ status: r.status, seconds: r.seconds, value: r.value, error: r.error }));
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value.stoppedBecause, "target");
    assert.ok(r.value.meals >= GATHER_MEALS);
    await eventually(() => alive("chicken", 40) === 0, "both chickens killed", 5000);
    assert.match(r.value.chickens ?? "", /killed 2 chickens/);
    assert.ok(inventoryCount(arena.bot, "chicken") >= 2, "their meat picked up");
  });
});

describe("the chicken watcher with enough food", () => {
  test("40 meals carried: it still hunts the chickens round about (the feathers for arrows)", async (t) => {
    await h.give("stone_sword");
    await h.give("cooked_beef", 40);
    await toField();
    for (const [dx, dz] of [[7, 2], [10, -3]]) await summon("chicken", X0 + dx, Z0 + dz);
    await eventually(() => alive("chicken", 40) === 2, "2 chickens", 10000);
    // 11l, the owner's word: the watcher is the End run's (a dragon goal sets the mode at a task's start).
    setEndRun(arena.bot, true);
    try {
      arena.body.reflexes.start();
      await eventually(() => alive("chicken", 40) === 0, "both chickens killed by the watcher", 60000);
      await arena.body.reflexes.settled();
    } finally {
      arena.body.reflexes.stop();
      setEndRun(arena.bot, false);
    }
    t.diagnostic(JSON.stringify({ chicken: inventoryCount(arena.bot, "chicken"), feather: inventoryCount(arena.bot, "feather"), meals: countMeals(countInventory(arena.bot.inventory.slots)) }));
    assert.ok(inventoryCount(arena.bot, "chicken") >= 2);
  });

  // ---- 6o -------------------------------------------------------------------------------------------------

  /** A skeleton shut in a glass cell with a stone roof (no sun on it, no arrow out of it) at (x, z) in the field. */
  async function caged(x: number, z: number): Promise<void> {
    await h.fill({ x: x - 1, y: Y, z: z - 1 }, { x: x + 1, y: Y + 2, z: z + 1 }, "glass");
    await h.fill({ x: x - 1, y: Y + 3, z: z - 1 }, { x: x + 1, y: Y + 3, z: z + 1 }, "stone");
    await h.fill({ x, y: Y, z }, { x, y: Y + 1, z }, "air");
    await summon("skeleton", x, z);
  }
  async function uncage(x: number, z: number): Promise<void> {
    await h.run(`execute positioned ${x} ${Y} ${z} run kill @e[type=minecraft:skeleton,distance=..4]`).catch(() => undefined);
    await h.fill({ x: x - 1, y: Y, z: z - 1 }, { x: x + 1, y: Y + 3, z: z + 1 }, "air").catch(() => undefined);
  }

  /** mc.gatherFood with the skeleton in its cell (summoned after the hostiles about are killed), its walks away counted. */
  async function gatherBySkeleton(options: Record<string, unknown>, timeoutMs: number): Promise<{ status: string; value: GatherFoodResult; error?: unknown; seconds: number; avoided: string[] }> {
    await killHostilesAbout();
    await caged(X0 + 14, Z0 + 9);
    await eventually(() => alive("skeleton", 40) === 1, "the skeleton in its cell", 10000);
    const avoided: string[] = [];
    const onNote = (data: Record<string, unknown>): void => {
      if (data.avoid) avoided.push(String(data.avoid));
    };
    arena.bot.on("gather_food" as never, onNote as never);
    const t0 = Date.now();
    try {
      const r = await arena.body.runProgram(`return await mc.gatherFood(${JSON.stringify(options)});`, { timeoutMs });
      return { status: r.status, value: r.value as GatherFoodResult, error: r.error, seconds: (Date.now() - t0) / 1000, avoided };
    } finally {
      arena.bot.removeListener("gather_food" as never, onNote as never);
      await uncage(X0 + 14, Z0 + 9);
    }
  }

  async function cowsEast(): Promise<void> {
    for (const [dx, dz] of [[24, -2], [27, 2], [30, 0]]) await summon("cow", X0 + dx, Z0 + dz);
    await eventually(() => alive("cow", 60) === 3, "3 cows", 10000);
  }

  test("6o, the owner's word: armoured (iron on), a skeleton 15 blocks off does not stop it nor send it away: the cows hunted, the target met", async (t) => {
    await h.give("stone_sword");
    await h.give("stone_pickaxe");
    await h.give("furnace");
    await h.give("coal", 4);
    await h.wearIron();
    await toField();
    await cowsEast();
    // 240 s, not 150: it stops at its target (63 to 87 s quiet; 148 s under load in the review's check, the target met).
    const r = await gatherBySkeleton({ meals: 4, maxSeconds: 240 }, 260_000);
    t.diagnostic(JSON.stringify({ status: r.status, seconds: r.seconds, avoided: r.avoided, value: r.value, error: r.error }));
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.deepEqual(r.avoided, [], "never walked away from it");
    assert.equal(r.value.stoppedBecause, "target");
    assert.ok((r.value.killed.cow ?? 0) >= 2, JSON.stringify(r.value.killed));
  });

  test("6o: bare, the same skeleton 15 blocks off: careful as before (it keeps clear of a shooter within 24)", async (t) => {
    await h.give("stone_sword");
    await h.give("stone_pickaxe");
    await h.give("furnace");
    await h.give("coal", 4);
    await toField();
    await cowsEast();
    const r = await gatherBySkeleton({ meals: 4, maxSeconds: 60 }, 80_000);
    t.diagnostic(JSON.stringify({ status: r.status, seconds: r.seconds, avoided: r.avoided, value: r.value, error: r.error }));
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.ok(r.avoided.length >= 1 || /^danger: skeleton/.test(r.value.stoppedBecause), `kept clear: ${JSON.stringify(r.avoided)} ${r.value.stoppedBecause}`);
    assert.match(r.avoided[0] ?? r.value.stoppedBecause, /skeleton 1\d blocks away/);
  });

  test("6o, coal for the cooking: raw beef, a furnace, no fuel beyond the wood reserve, coal ore and a tree in sight: the coal mined, no log cut", async (t) => {
    await h.give("stone_sword");
    await h.give("stone_pickaxe");
    await h.give("furnace");
    await h.give("oak_log", 5);
    await h.give("beef", 6);
    await toField();
    // Coal ore on the face of a stone block 8 east, an oak 4 high 8 west.
    await h.fill({ x: X0 + 8, y: Y, z: Z0 - 1 }, { x: X0 + 9, y: Y + 2, z: Z0 + 1 }, "stone");
    for (const [y, z] of [[0, 0], [1, 0], [1, 1]]) await h.setBlock({ x: X0 + 8, y: Y + y, z: Z0 + z }, "coal_ore");
    await h.fill({ x: X0 - 8, y: Y, z: Z0 }, { x: X0 - 8, y: Y + 3, z: Z0 }, "oak_log");
    try {
      const r = await gather({ meals: 6, maxSeconds: 150 }, 170_000);
      const inv = countInventory(arena.bot.inventory.slots);
      const logsLeft = [0, 1, 2, 3].filter((y) => h.nameAt({ x: X0 - 8, y: Y + y, z: Z0 }) === "oak_log").length;
      const coalLeft = [[0, 0], [1, 0], [1, 1]].filter(([y, z]) => h.nameAt({ x: X0 + 8, y: Y + y, z: Z0 + z }) === "coal_ore").length;
      t.diagnostic(JSON.stringify({ status: r.status, seconds: r.seconds, value: r.value, error: r.error, inv, logsLeft, coalLeft }));
      assert.equal(r.status, "ok", JSON.stringify(r.error));
      assert.equal(r.value.stoppedBecause, "target");
      assert.ok(r.value.meals >= 6, `${r.value.meals} meals`);
      assert.equal(coalLeft, 0, "the coal ore mined (the vein)");
      assert.equal(logsLeft, 4, "the tree left standing");
      assert.ok((inv.oak_log ?? 0) + (inv.oak_planks ?? 0) / 4 >= 5, "the wood reserve kept");
    } finally {
      await h.fill({ x: X0 + 8, y: Y, z: Z0 - 1 }, { x: X0 + 9, y: Y + 2, z: Z0 + 1 }, "air").catch(() => undefined);
      await h.fill({ x: X0 - 8, y: Y, z: Z0 }, { x: X0 - 8, y: Y + 3, z: Z0 }, "air").catch(() => undefined);
    }
  });

  test("6o, c2's after-G death: the bot pressed against a cactus: it steps off at once, not left there", async (t) => {
    await h.give("stone_sword");
    await toField();
    // A cactus on sand 1 east, the bot against its west side. The sand on a block of stone: the field's floor was one
    // layer of grass over the air (its barrier outline was more than a fill takes; built face by face since 6u), and
    // sand there fell at the cactus's update now and then (the review's whole-file runs): the cactus popped off, the
    // bot walked into the hole and fell to the ground 134 below.
    await h.fill({ x: X0 + 1, y: Y - 2, z: Z0 }, { x: X0 + 1, y: Y - 2, z: Z0 }, "stone");
    await h.fill({ x: X0 + 1, y: Y - 1, z: Z0 }, { x: X0 + 1, y: Y - 1, z: Z0 }, "sand");
    await h.setBlock({ x: X0 + 1, y: Y, z: Z0 }, "cactus");
    await sleep(1000);
    assert.equal(h.nameAt({ x: X0 + 1, y: Y, z: Z0 }), "cactus", "the cactus stands");
    assert.equal(h.nameAt({ x: X0 + 1, y: Y - 1, z: Z0 }), "sand", "on its sand");
    try {
      // Its own state (the review's whole-file runs: a teleport into the cactus's box gave no prick there, alone it
      // did): the bot beside it, nothing held down, then walked into it as G's walk-away did, until a hurt is heard
      // (a listener: at full food the bot heals the half heart back within a second).
      const bot = arena.bot;
      bot.clearControlStates();
      await h.run(`tp ${bot.username} ${X0 + 0.5} ${Y} ${Z0 + 0.5} -90 0`);
      await eventually(() => Math.abs(bot.entity.position.x - (X0 + 0.5)) < 0.1 && bot.entity.onGround, "beside the cactus", 8000);
      let pricks = 0;
      let last = bot.health;
      const onHealth = (): void => {
        if (bot.health < last - 0.01) pricks += 1;
        last = bot.health;
      };
      bot.on("health", onHealth);
      try {
        await bot.lookAt(new Vec3(X0 + 1.5, Y + 1.0, Z0 + 0.5), true);
        bot.setControlState("forward", true);
        await eventually(() => pricks > 0, "the first prick, walked into the cactus", 8000);
      } finally {
        bot.setControlState("forward", false);
        bot.removeListener("health", onHealth);
      }
      const before = { at: bot.entity.position.clone(), health: bot.health, food: bot.food };
      let deaths = 0;
      const onDeath = (): void => {
        deaths += 1;
      };
      bot.on("death", onDeath);
      const offs: unknown[] = [];
      const onNote = (data: Record<string, unknown>): void => {
        if (data.offHurting) offs.push(data);
      };
      arena.bot.on("gather_food" as never, onNote as never);
      const r = await gather({ meals: 1, maxSeconds: 30 }, 50_000).finally(() => {
        arena.bot.removeListener("gather_food" as never, onNote as never);
        bot.removeListener("death", onDeath);
      });
      const p = arena.bot.entity.position;
      const off = Math.hypot(p.x - (X0 + 1.5), p.z - (Z0 + 0.5));
      t.diagnostic(JSON.stringify({ status: r.status, seconds: r.seconds, stoppedBecause: r.value?.stoppedBecause, health: arena.bot.health, off: Math.round(off * 10) / 10, offs, pricks, deaths, before: { x: before.at.x - X0, y: before.at.y - Y, z: before.at.z - Z0, health: before.health, food: before.food } }));
      assert.equal(deaths, 0, "not dead against it");
      assert.equal(r.status, "ok", JSON.stringify(r.error));
      assert.ok(offs.length >= 1, "the step off the cactus, first thing");
      assert.ok(off > 1.5, `off the cactus: ${off}`);
      assert.ok(arena.bot.health >= 14, `health ${arena.bot.health}`);
    } finally {
      await h.fill({ x: X0 + 1, y: Y, z: Z0 }, { x: X0 + 1, y: Y, z: Z0 }, "air").catch(() => undefined);
      await h.fill({ x: X0 + 1, y: Y - 1, z: Z0 }, { x: X0 + 1, y: Y - 1, z: Z0 }, "grass_block").catch(() => undefined);
      await h.fill({ x: X0 + 1, y: Y - 2, z: Z0 }, { x: X0 + 1, y: Y - 2, z: Z0 }, "barrier").catch(() => undefined);
    }
  });

  test("6o, from 6p: in full gear (iron armour and a shield) the night does not stop it: cows hunted at night", async (t) => {
    await h.give("stone_sword");
    await h.give("stone_pickaxe");
    await h.give("furnace");
    await h.give("coal", 4);
    await h.wearIron();
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await toField();
    await cowsEast();
    await arena.cmd("time set 14000");
    const r = await gather({ meals: 2, maxSeconds: 120 }, 140_000);
    t.diagnostic(JSON.stringify({ status: r.status, seconds: r.seconds, value: r.value, error: r.error }));
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.notEqual(r.value.stoppedBecause, "night");
    assert.ok((r.value.killed.cow ?? 0) >= 1, JSON.stringify(r.value.killed));
  });
});
