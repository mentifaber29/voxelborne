// Server tests of phase 6f: the chicken watcher between programs (every chicken round about, not a
// chick, not with a zombie near) and cutting into a program's walk; the range measured (a hunt's
// seconds at 8 to 32 blocks); and the facts the archery pack says, from the game: a skeleton's arrows
// cannot be picked up and the bot's own can (the gathering walks over them), a cobweb mined with a
// sword gives string, gravel gives flint about 1 time in 10 (the pack's helper flintFromGravel). 11l: the watcher runs
// only in an End run (bowLock.ts setEndRun): its tests set the mode; outside one, no hunt (CHICKEN_WATCH=on or not).
// Run with: MC_SERVER=<n> tsx --test src/body/chickens.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { shippedPacks } from "../brain/packs/library";
import { setEndRun } from "./bowLock";
import { huntChickens } from "./chickens";
import { inventoryCount } from "./items";
import { goTo } from "./nav";
import { nearbyEntities } from "./observe";
import { inGround, ownArrowsInGround } from "./ownArrows";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const reflexEvents = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));
const chickensAlive = (): number => nearbyEntities(arena.bot, { name: "chicken", maxDistance: 80 }).length;

/** A long strip in the sky for the walks and the ranges: x X0-4..X0+64, z Z0-8..Z0+8, a grass floor at Y-1. */
const X0 = 10200;
const Y = 200;
const Z0 = 10200;
const STRIP = { lo: { x: X0 - 5, y: Y - 2, z: Z0 - 9 }, hi: { x: X0 + 65, y: Y + 6, z: Z0 + 9 } };

async function buildStrip(): Promise<void> {
  await h.run(`forceload add ${STRIP.lo.x} ${STRIP.lo.z} ${STRIP.hi.x} ${STRIP.hi.z}`);
  for (let attempt = 0; attempt < 50; attempt++) {
    const r = await h.run(`fill ${STRIP.lo.x} ${STRIP.lo.y} ${STRIP.lo.z} ${STRIP.hi.x} ${STRIP.hi.y} ${STRIP.hi.z} minecraft:barrier outline`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) break;
    await sleep(200);
  }
  await h.fill({ x: STRIP.lo.x + 1, y: Y, z: STRIP.lo.z + 1 }, { x: STRIP.hi.x - 1, y: STRIP.hi.y - 1, z: STRIP.hi.z - 1 }, "air");
  await h.fill({ x: STRIP.lo.x + 1, y: Y - 1, z: STRIP.lo.z + 1 }, { x: STRIP.hi.x - 1, y: Y - 1, z: STRIP.hi.z - 1 }, "grass_block");
}

/** The bot at the strip's west end, the strip empty of mobs and items. */
async function toStrip(): Promise<void> {
  await h.run(`kill @e[type=!minecraft:player,x=${STRIP.lo.x},y=${STRIP.lo.y},z=${STRIP.lo.z},dx=${STRIP.hi.x - STRIP.lo.x},dy=20,dz=${STRIP.hi.z - STRIP.lo.z}]`);
  await h.run(`tp ${arena.bot.username} ${X0 + 0.5} ${Y} ${Z0 + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(X0 + 0.5, Y, Z0 + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot at the strip", 10000);
  await eventually(() => arena.bot.blockAt(new Vec3(X0 + 40, Y - 1, Z0))?.name === "grass_block", "the strip at the client", 10000);
  // Again with the bot there: a forceloaded chunk's entities load after its blocks (a skeleton of an
  // earlier run survived the first kill and fought the bot on the next run's walk).
  await sleep(500);
  await h.run(`kill @e[type=!minecraft:player,x=${STRIP.lo.x},y=${STRIP.lo.y},z=${STRIP.lo.z},dx=${STRIP.hi.x - STRIP.lo.x},dy=20,dz=${STRIP.hi.z - STRIP.lo.z}]`);
  await sleep(300);
}

async function chickenAt(x: number, z: number, nbt = ""): Promise<void> {
  await h.run(`summon minecraft:chicken ${x + 0.5} ${Y} ${z + 0.5}${nbt ? ` ${nbt}` : ""}`);
}

before(async () => {
  arena = await openArena("ChickenTestBot");
  await buildStrip();
});

after(async () => {
  arena?.body.reflexes.stop();
  delete process.env.CHICKEN_WATCH;
  if (arena) setEndRun(arena.bot, false);
  await h.run(`forceload remove ${STRIP.lo.x} ${STRIP.lo.z} ${STRIP.hi.x} ${STRIP.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  delete process.env.CHICKEN_WATCH;
  // 11l: no End run unless a test's describe sets one (the archery facts shoot: the bow lock would hold them).
  setEndRun(arena.bot, false);
  await arena.reset();
});

describe("the chicken watcher", () => {
  // 11l, the owner's word: the watcher is the End run's (a dragon goal sets the mode at a task's start).
  beforeEach(() => setEndRun(arena.bot, true));

  test("between programs: every chicken round about killed, the feathers and the meat picked up", async (t) => {
    await h.give("iron_sword");
    for (const [dx, dz] of [[4, 0], [-6, 3], [2, -8], [9, 6]]) {
      const p = arena.at(dx, 0, dz);
      await h.run(`summon minecraft:chicken ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
    }
    await eventually(() => chickensAlive() === 4, "4 chickens");
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    arena.body.reflexes.start();
    await eventually(() => chickensAlive() === 0, "every chicken killed", 60000);
    await eventually(() => inventoryCount(arena.bot, "chicken") === 4, "4 raw chicken picked up", 10000);
    await arena.body.reflexes.settled();
    const said = { seconds: (Date.now() - t0) / 1000, feathers: inventoryCount(arena.bot, "feather"), chicken: inventoryCount(arena.bot, "chicken"), events: reflexEvents(cursor).filter((e) => e.name === "chickens") };
    t.diagnostic(JSON.stringify(said));
    assert.ok(said.events.length >= 1, JSON.stringify(said));
    assert.match(said.events[0].detail, /chickens? in sight, the nearest .*; killed \d chickens?/);
    // 0 to 2 feathers each; on the item ground, none left lying.
    assert.equal(nearbyEntities(arena.bot, { name: "item", maxDistance: 20 }).filter((e) => e.item?.name === "feather").length, 0, "no feather left lying");
  });

  test("a chick is left alone; the grown chicken beside it is not", async () => {
    await h.give("iron_sword");
    const a = arena.at(5, 0, 0);
    const b = arena.at(6, 0, 2);
    await h.run(`summon minecraft:chicken ${a.x + 0.5} ${a.y} ${a.z + 0.5} {Age:-24000}`);
    await h.run(`summon minecraft:chicken ${b.x + 0.5} ${b.y} ${b.z + 0.5}`);
    await eventually(() => chickensAlive() === 2, "a chick and a chicken");
    arena.body.reflexes.start();
    await eventually(() => chickensAlive() === 1, "the grown one killed", 30000);
    await sleep(5000);
    assert.equal(chickensAlive(), 1, "the chick lives");
    assert.equal(inventoryCount(arena.bot, "chicken"), 1);
  });

  test("with a zombie near: no hunt; once it is gone, the hunt", async () => {
    await h.give("iron_sword");
    const z = arena.at(-7, 0, 0);
    const c = arena.at(5, 0, 0);
    await h.run(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await h.run(`summon minecraft:chicken ${c.x + 0.5} ${c.y} ${c.z + 0.5}`);
    await eventually(() => chickensAlive() === 1 && nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "a zombie and a chicken");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await sleep(8000);
    assert.equal(chickensAlive(), 1, "the chicken lives while the zombie stands 7 off");
    assert.ok(!reflexEvents(cursor).some((e) => e.name === "chickens"), JSON.stringify(reflexEvents(cursor)));
    await h.run(`kill @e[type=minecraft:zombie,x=${z.x},y=${z.y},z=${z.z},distance=..4]`);
    await eventually(() => chickensAlive() === 0, "the chicken killed once the zombie is gone", 30000);
  });

  test("a program walking the strip: the chickens near its way killed (the walk cut), the feathers taken, the walk run again until it arrives", async (t) => {
    await h.give("iron_sword");
    await toStrip();
    const spots = [[10, 4], [20, -4], [30, 5], [40, -3], [50, 4]];
    for (const [dx, dz] of spots) await chickenAt(X0 + dx, Z0 + dz);
    await eventually(() => chickensAlive() === spots.length, "the chickens along the strip", 8000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const t0 = Date.now();
    const runs: Array<{ status: string; error?: string }> = [];
    let arrived = false;
    for (let i = 0; i < 10 && !arrived; i++) {
      const r = await arena.body.runProgram(`return await mc.goTo({ x: ${X0 + 60}, y: ${Y}, z: ${Z0} }, { range: 1, timeoutMs: 60000 });`, { timeoutMs: 70000 });
      runs.push({ status: r.status, ...(r.error ? { error: r.error.message.slice(0, 160) } : {}) });
      arrived = r.status === "ok";
    }
    await arena.body.reflexes.settled();
    await sleep(3000);
    await arena.body.reflexes.settled();
    const left = nearbyEntities(arena.bot, { name: "chicken", maxDistance: 80 }).map((e) => ({ at: e.position, distance: e.distance }));
    const hunts = reflexEvents(cursor).filter((e) => e.name === "chickens").map((e) => e.detail);
    const said = { seconds: (Date.now() - t0) / 1000, runs, alive: chickensAlive(), chicken: inventoryCount(arena.bot, "chicken"), feathers: inventoryCount(arena.bot, "feather"), left, hunts, bot: arena.bot.entity.position };
    t.diagnostic(JSON.stringify(said));
    assert.ok(arrived, JSON.stringify(said));
    assert.equal(said.alive, 0, JSON.stringify(said));
    assert.equal(said.chicken, spots.length, JSON.stringify(said));
    assert.ok(runs.some((r) => r.status === "interrupted" && /reflex chickens/.test(r.error ?? "")), JSON.stringify(said));
  });

  test("measured for the record, the between mode: the walk is not cut; what it passed beyond 24 is left", async (t) => {
    process.env.CHICKEN_WATCH = "between";
    await h.give("iron_sword");
    await toStrip();
    const spots = [[10, 4], [20, -4], [30, 5], [40, -3], [50, 4]];
    for (const [dx, dz] of spots) await chickenAt(X0 + dx, Z0 + dz, "{NoAI:1b}");
    await eventually(() => chickensAlive() === spots.length, "the chickens along the strip", 8000);
    arena.body.reflexes.start();
    const r = await arena.body.runProgram(`return await mc.goTo({ x: ${X0 + 60}, y: ${Y}, z: ${Z0} }, { range: 1, timeoutMs: 60000 });`, { timeoutMs: 70000 });
    await sleep(1000);
    await arena.body.reflexes.settled();
    await sleep(2000);
    await arena.body.reflexes.settled();
    const said = { status: r.status, alive: chickensAlive(), chicken: inventoryCount(arena.bot, "chicken") };
    t.diagnostic(JSON.stringify(said));
    assert.equal(r.status, "ok", JSON.stringify(said));
    // From the end (x+60) the ones at 40 and 50 are within 24, those at 10 to 30 are not.
    assert.ok(said.alive >= 2 && said.alive <= 3, JSON.stringify(said));
  });

  test("the range measured: a hunt's seconds for one chicken 8, 16, 24 and 30 blocks off on open ground (a chicken is drawn within 32)", async (t) => {
    await h.give("iron_sword");
    const rows: Array<{ distance: number; seconds: number; text: string }> = [];
    for (const d of [8, 16, 24, 30, 8, 16, 24, 30]) {
      await toStrip();
      await chickenAt(X0 + d, Z0);
      await eventually(() => chickensAlive() === 1, "the chicken", 8000);
      const t0 = Date.now();
      const text = await huntChickens(arena.body.context(), { range: 40 });
      rows.push({ distance: d, seconds: Math.round((Date.now() - t0) / 100) / 10, text });
    }
    t.diagnostic(JSON.stringify(rows));
    assert.ok(rows.every((r) => /killed 1 chicken/.test(r.text)), JSON.stringify(rows));
  });
});

describe("11l: outside an End run", () => {
  test("no hunt, CHICKEN_WATCH unset or on; once the mode is set, the hunt", async (t) => {
    await h.give("iron_sword");
    for (const [dx, dz] of [[4, 0], [-6, 3]]) {
      const p = arena.at(dx, 0, dz);
      await h.run(`summon minecraft:chicken ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
    }
    await eventually(() => chickensAlive() === 2, "2 chickens");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await sleep(10000);
    const unset = { alive: chickensAlive(), hunts: reflexEvents(cursor).filter((e) => e.name === "chickens").length };
    process.env.CHICKEN_WATCH = "on";
    await sleep(8000);
    const on = { alive: chickensAlive(), hunts: reflexEvents(cursor).filter((e) => e.name === "chickens").length };
    delete process.env.CHICKEN_WATCH;
    t.diagnostic(JSON.stringify({ unset, on }));
    assert.deepEqual(unset, { alive: 2, hunts: 0 }, "no hunt outside an End run");
    assert.deepEqual(on, { alive: 2, hunts: 0 }, "CHICKEN_WATCH=on forces nothing outside an End run");
    // The mode set while the reflexes run (as a dragon task's start does): the hunt at once.
    setEndRun(arena.bot, true);
    await eventually(() => chickensAlive() === 0, "both chickens killed once the mode is set", 60000);
    await arena.body.reflexes.settled();
    arena.body.reflexes.stop();
    assert.ok(reflexEvents(cursor).some((e) => e.name === "chickens"));
  });
});

describe("the facts of the archery pack, from the game", () => {
  test("a skeleton's arrows in the ground cannot be picked up (pickup 0); the bot's own can (pickup 1), and the gathering walks over it", async (t) => {
    // On the strip, the skeleton 16 off (more misses than at 9: in the arena's first try its arrows hit the bot).
    await toStrip();
    await arena.cmd("effect give {bot} minecraft:resistance 90 255 true");
    const sx = X0 + 16;
    let spawned = 0;
    const onSpawn = (e: { name?: string }): void => {
      if (e.name === "arrow") spawned++;
    };
    arena.bot.on("entitySpawn", onSpawn);
    // Summoned without NBT, so the game equips it as a spawn does (a summon with NBT skips that: the first
    // tries' skeleton had no bow and shot nothing in 60 s); then kept from burning.
    await summonArmed(h.run, `summon minecraft:skeleton ${sx + 0.5} ${Y} ${Z0 + 0.5}`);
    await h.run(`effect give @e[type=minecraft:skeleton,x=${sx},y=${Y},z=${Z0},distance=..3] minecraft:fire_resistance 300 0 true`);
    const inTheGround = (): number => Object.values(arena.bot.entities).filter((e) => e.name === "arrow" && inGround(e)).length;
    try {
      await eventually(() => inTheGround() >= 2, `two of the skeleton's arrows in the ground (arrows seen so far: ${spawned})`, 60000);
    } catch (error) {
      t.diagnostic(JSON.stringify({ spawned, inGround: inTheGround(), arrows: Object.values(arena.bot.entities).filter((e) => e.name === "arrow").map((e) => ({ m: (e.metadata as unknown[]).slice(8, 11), v: e.velocity })) }));
      throw error;
    } finally {
      arena.bot.removeListener("entitySpawn", onSpawn);
    }
    await h.run(`kill @e[type=minecraft:skeleton,x=${sx},y=${Y},z=${Z0},distance=..12]`);
    await sleep(1000);
    const box = `x=${X0},y=${Y},z=${Z0},distance=..40`;
    const disallowed = await h.run(`execute if entity @e[type=minecraft:arrow,${box},nbt={pickup:0b}]`);
    const allowed = await h.run(`execute if entity @e[type=minecraft:arrow,${box},nbt={pickup:1b}]`);
    // Walked over, the skeleton's arrows stay where they are: none comes into the inventory.
    const arrows = Object.values(arena.bot.entities).filter((e) => e.name === "arrow" && inGround(e) && e.position.y < Y + 1);
    for (const a of arrows.slice(0, 3)) await goTo(arena.body.context(), { x: a.position.x, y: Y, z: a.position.z }, { range: 0, timeoutMs: 10000 }).catch(() => undefined);
    await sleep(1000);
    const skeleton = { spawned, disallowed, allowed, walkedOver: Math.min(3, arrows.length), carried: inventoryCount(arena.bot, "arrow"), ownSeen: ownArrowsInGround(arena.bot).length, stillLying: Object.values(arena.bot.entities).filter((e) => e.name === "arrow").length };
    t.diagnostic(JSON.stringify(skeleton));
    assert.match(disallowed, /Test passed/, JSON.stringify(skeleton));
    assert.equal(skeleton.carried, 0, JSON.stringify(skeleton));
    assert.equal(skeleton.ownSeen, 0, "none of them the bot's own");
    // The bot's own: one shot into the floor 8 blocks east.
    await arena.reset();
    await h.give("bow");
    await h.give("arrow", 4);
    const bow = arena.bot.inventory.items().find((i) => i.name === "bow")!;
    await arena.bot.equip(bow, "hand");
    await arena.bot.lookAt(new Vec3(arena.origin.x + 8.5, arena.origin.y, arena.origin.z + 0.5), true);
    arena.bot.activateItem();
    await sleep(1200);
    arena.bot.deactivateItem();
    await eventually(() => ownArrowsInGround(arena.bot).length === 1, "the bot's own arrow in the ground, known as its own", 8000);
    const own = await h.run(`execute if entity @e[type=minecraft:arrow,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..20,nbt={pickup:1b}]`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => inventoryCount(arena.bot, "arrow") === 4, "the arrow picked up again by the gathering", 20000);
    t.diagnostic(JSON.stringify({ own, gather: reflexEvents(cursor).filter((e) => e.name === "gather") }));
    assert.match(own, /Test passed/);
  });

  test("a cobweb mined with a sword gives string; carrying shears too", async (t) => {
    const at = arena.at(2, 0, 0);
    await h.give("iron_sword");
    await h.setBlock(at, "cobweb");
    await arena.body.api().mine(at);
    await sleep(500);
    const withSword = inventoryCount(arena.bot, "string");
    await h.give("shears");
    await h.setBlock(at, "cobweb");
    await arena.body.api().mine(at);
    await sleep(500);
    const withShears = { string: inventoryCount(arena.bot, "string") - withSword, cobweb: inventoryCount(arena.bot, "cobweb") };
    t.diagnostic(JSON.stringify({ withSword, withShears }));
    assert.equal(withSword, 1);
    // 6f, after the first runs (the body took the shears, and they gave the cobweb): the sword first.
    assert.deepEqual(withShears, { string: 1, cobweb: 0 });
  });

  test("flint from gravel: the pack's helper places and mines it again until the flint is there (about 1 in 10)", async (t) => {
    await h.give("iron_shovel");
    await h.give("gravel", 64);
    const helpers = shippedPacks().get("archery")!.helpers;
    const t0 = Date.now();
    const r = await arena.body.runProgram("return await helpers.flintFromGravel(5);", { timeoutMs: 300000, helpers });
    const value = r.value as { flint: number; gravel: number; rounds: number; why?: string } | undefined;
    const said = { status: r.status, error: r.error?.message, value, seconds: (Date.now() - t0) / 1000, logs: r.logs.slice(0, 5) };
    t.diagnostic(JSON.stringify(said));
    assert.equal(r.status, "ok", JSON.stringify(said));
    assert.ok(value && (value.flint >= 5 || value.gravel === 0), JSON.stringify(said));
    assert.ok(value && value.rounds >= value.flint, JSON.stringify(said));
  });
});
