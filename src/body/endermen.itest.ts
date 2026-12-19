// Server tests of round 6k: the enderman watcher. Between programs an enderman in sight is taken on
// (looked in the eyes; caught in a boat placed in its way, or fought with the shield and the sword when
// it comes) and its pearl picked up, the boat picked up again; not while another mob is hostile (in
// sight, near, or one that hit the bot), not at low health, without armour, or two side by side; a
// fight stopped the moment another mob turns up; a program's walk cut for one near its way and run
// again; the game's facts the trap rests on (in a boat an enderman does not teleport, and its blow ends
// 1.82 off the boat's middle); and the cost measured (seconds, health, pearls, boats) for the plain
// kill, the shield and the trap, in the arena (open ground, trees, a slope, soul sand), on a platform
// at 16 to 48 blocks, and at real places by the world's spawn. At midnight (an enderman in daylight
// under the sky teleports off), the weather clear. Boats counted in and out in every test.
// 11l: the hunt of calm endermen runs only in an End run (bowLock.ts setEndRun): set for the file's watcher tests; the
// describe "11l: outside an End run" holds it off: no hunt (ENDERMAN_WATCH=on or not), the defence and mc.attack as ever.
// Run with: MC_SERVER=<n> tsx --test --test-timeout=300000 src/body/endermen.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { boatCount } from "./boatDrop";
import { setEndRun } from "./bowLock";
import { callsInFlight } from "./calls";
import { boatsOut, heldLog, huntEnderman, leftBoats } from "./endermen";
import { endermanAngry } from "./gaze";
import { inventoryCount } from "./items";
import { nearKnobs } from "./nearEnderman";
import { nearbyEntities } from "./observe";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const reflexEvents = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));
const endermen = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === "enderman" && (e as { health?: number }).health !== 0);
const pearlsLying = (): number => nearbyEntities(arena.bot, { kind: "item", maxDistance: 64 }).filter((e) => e.item?.name === "ender_pearl").length;
const boatsLying = (): number => Object.values(arena.bot.entities).filter((e) => /_boat$/.test(e.name ?? "")).length;
const r1 = (v: number): number => Math.round(v * 10) / 10;

/**
 * A floor of barrier east of the arena (nothing spawns on barrier), for the longer ranges: x
 * PX0..PX1, z PZ0..PZ1, the bot's feet at Y. Within 100 blocks of the arena's centre, so generated
 * on every server the arena tests ran on (view distance 10).
 */
const Y = 200;
const PX0 = 8216;
const PX1 = 8290;
const PZ0 = 8185;
const PZ1 = 8215;
const PLATFORM = `x=${PX0 - 2},y=${Y - 3},z=${PZ0 - 2},dx=${PX1 - PX0 + 4},dy=40,dz=${PZ1 - PZ0 + 4}`;

async function fill(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const r = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) return;
    await sleep(200);
  }
  throw new Error(`could not fill ${block} at ${lo.x},${lo.y},${lo.z}`);
}

async function buildPlatform(): Promise<void> {
  await h.run(`forceload add ${PX0} ${PZ0} ${PX1} ${PZ1}`);
  await fill({ x: PX0, y: Y, z: PZ0 }, { x: PX1, y: Y + 7, z: PZ1 }, "air");
  await fill({ x: PX0, y: Y - 1, z: PZ0 }, { x: PX1, y: Y - 1, z: PZ1 }, "barrier");
}

/** The kit the runs carry: iron armour, an iron sword, three shields (one in the off hand), two boats, food, blocks. */
async function kit(options: { shield?: boolean; boats?: number } = {}): Promise<void> {
  await h.wearIron();
  await h.give("iron_sword");
  if (options.shield !== false) await h.give("shield", 3);
  if ((options.boats ?? 2) > 0) await h.give("oak_boat", options.boats ?? 2);
  await h.give("cooked_beef", 16);
  await h.give("cobblestone", 32);
  if (options.shield !== false) {
    await readyShield(arena.bot);
    await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 5000);
  }
}

/** Midnight, clear, health and hunger full. */
async function night(): Promise<void> {
  await arena.cmd("time set 18000");
  await arena.cmd("weather clear");
  await heal();
}

async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "health and food full", 5000);
}

async function summonEnderman(p: { x: number; y: number; z: number }, nbt = "{PersistenceRequired:1b}"): Promise<Entity> {
  const known = new Set(endermen().map((e) => e.id));
  await h.run(`summon minecraft:enderman ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  let found: Entity | undefined;
  await eventually(() => (found = endermen().find((e) => !known.has(e.id))) !== undefined, `the enderman at ${p.x},${p.y},${p.z}`, 8000);
  return found!;
}

/** Health down to `to` with the hunger bar below 18 (no regeneration meanwhile). */
async function lowHealth(to: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => arena.bot.food <= 15, "food down", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd(`damage {bot} ${Math.round(arena.bot.health - to)} minecraft:generic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`);
}

interface Kill {
  way: string;
  distance: number;
  seconds: number;
  killed: boolean;
  caught: boolean;
  pearl: boolean;
  lowest: number;
  boats: number;
  text: string;
}

/** One hunt run directly (reflexes off), measured: the lowest health, the time, the pearl, the boats after. */
async function measuredHunt(way: string, e: Entity): Promise<Kill> {
  const distance = r1(e.position.distanceTo(arena.bot.entity.position));
  const pearlsBefore = inventoryCount(arena.bot, "ender_pearl");
  let lowest = arena.bot.health;
  const track = (): void => {
    lowest = Math.min(lowest, arena.bot.health);
  };
  arena.bot.on("health", track);
  const t0 = Date.now();
  let text = "";
  try {
    text = await huntEnderman(arena.body.context(), { target: e.id, distance, cut: false });
  } catch (error) {
    text = `threw: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    arena.bot.removeListener("health", track);
  }
  await sleep(500);
  // A boat a stopped fight left: fetched as the watcher's later reaction does.
  for (const boat of leftBoats(arena.bot)) await huntEnderman(arena.body.context(), { target: boat, distance: 0, cut: false, kind: "boat" }).catch(() => undefined);
  return { way, distance, seconds: r1((Date.now() - t0) / 1000), killed: /killed the enderman/.test(text), caught: /caught in a boat/.test(text), pearl: inventoryCount(arena.bot, "ender_pearl") > pearlsBefore, lowest: r1(lowest), boats: boatCount(arena.bot), text: text.slice(0, 260) };
}

before(async () => {
  arena = await openArena("EndermanTestBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  delete process.env.ENDERMAN_WATCH;
  if (arena) setEndRun(arena.bot, false);
  delete process.env.ENDERMAN_TRAP;
  await h.run(`kill @e[type=!minecraft:player,${PLATFORM}]`).catch(() => undefined);
  await h.run(`forceload remove ${PX0} ${PZ0} ${PX1} ${PZ1}`).catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  delete process.env.ENDERMAN_WATCH;
  delete process.env.ENDERMAN_TRAP;
  // 11l, the owner's word: the hunt is the End run's (a dragon goal sets the mode at a task's start); no bow here, so the
  // bow lock it also sets holds nothing.
  setEndRun(arena.bot, true);
  // An enderman a test left alive (a fight stopped, one that teleported off the arena) would count in the next test.
  await h.run(`kill @e[type=minecraft:enderman,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..256]`).catch(() => undefined);
  await arena.reset();
  await kit();
  await night();
});

describe("the game's facts the trap rests on", () => {
  test("an enderman in a boat stays in it when hurt from no living source (out of one it teleports), and its blow ends about 1.82 off the boat's middle", async (t) => {
    const b = arena.at(4, 0, 0);
    const known = new Set(endermen().map((e) => e.id));
    await h.run(`summon minecraft:oak_boat ${b.x + 0.5} ${b.y} ${b.z + 0.5} {Passengers:[{id:"minecraft:enderman",PersistenceRequired:1b}]}`);
    let e: Entity | undefined;
    await eventually(() => (e = endermen().find((x) => !known.has(x.id))) !== undefined, "the enderman in the boat", 8000);
    const start = e!.position.clone();
    // Hurt by no living source (as rain or a cactus): out of a boat an enderman teleports 9 times in 10.
    for (let i = 0; i < 5; i++) {
      await h.run(`damage @e[type=minecraft:enderman,limit=1,sort=nearest,x=${b.x},y=${b.y},z=${b.z}] 1 minecraft:generic`);
      await sleep(400);
    }
    const stayed = e!.position.distanceTo(start);
    // Provoked by a hit from 2.5 off the boat's middle, then 5 s there, then 5 s at 1.2.
    await arena.cmd(`tp {bot} ${b.x + 0.5 - 2.5} ${b.y} ${b.z + 0.5} -90 0`);
    await sleep(800);
    await arena.bot.lookAt(e!.position.offset(0, 1.2, 0), true);
    try {
      arena.bot.attack(e!);
    } catch {
      await h.run(`damage @e[type=minecraft:enderman,limit=1,sort=nearest,x=${b.x},y=${b.y},z=${b.z}] 1 minecraft:player_attack by ${arena.bot.username}`);
    }
    await sleep(500);
    await heal();
    // 10n: the lowest health in each 5 s, not the health at their end: a blow's knockback (read since 10n, as a player's
    // client takes it) throws the bot from 1.2 to 2.0 to 2.3 off, out of its reach, and the health grows back within the 5 s.
    let lowest = arena.bot.health;
    const onHealth = (): void => {
      lowest = Math.min(lowest, arena.bot.health);
    };
    arena.bot.on("health", onHealth);
    const far = arena.bot.health;
    lowest = far;
    await sleep(5000);
    const farLost = far - lowest;
    await arena.cmd(`tp {bot} ${b.x + 0.5 - 1.2} ${b.y} ${b.z + 0.5} -90 0`);
    const near = arena.bot.health;
    lowest = near;
    await sleep(5000);
    const nearLost = near - lowest;
    arena.bot.removeListener("health", onHealth);
    // A control: one out of a boat hurt the same way.
    const free = await summonEnderman(arena.at(-8, 0, 6));
    const freeStart = free.position.clone();
    for (let i = 0; i < 3; i++) {
      await h.run(`damage @e[type=minecraft:enderman,limit=1,sort=nearest,x=${arena.at(-8, 0, 6).x},y=${b.y},z=${arena.at(-8, 0, 6).z}] 1 minecraft:generic`);
      await sleep(400);
    }
    const freeMoved = arena.bot.entities[free.id] ? free.position.distanceTo(freeStart) : 99;
    const said = { stayed: r1(stayed), farLost: r1(farLost), nearLost: r1(nearLost), freeMoved: r1(freeMoved) };
    t.diagnostic(JSON.stringify(said));
    assert.ok(stayed < 1, `in the boat it stayed: ${JSON.stringify(said)}`);
    assert.ok(farLost < 0.5, `no blow at 2.5 off the boat: ${JSON.stringify(said)}`);
    assert.ok(nearLost > 0.5, `a blow at 1.2 off the boat: ${JSON.stringify(said)}`);
    // The control (one out of a boat teleports when so hurt) is noted, not asserted: 9 in 10 a hurt, it moved 11.4 and 0 in two runs.
  });
});

describe("the enderman watcher", () => {
  test("between programs: an enderman in sight taken on and killed (the boat trap, else the shield), each pearl picked up, the boats back (up to 5, until one dropped a pearl)", async (t) => {
    const kills: Array<{ distance: number; seconds: number; text: string; pearl: boolean; held: string[] }> = [];
    const spots = [[10, 0], [-9, 6], [0, -11], [8, 8], [-10, -4]];
    arena.body.reflexes.start();
    try {
      for (const [dx, dz] of spots) {
        await heal();
        await sleep(5500);
        const cursor = arena.body.events.cursor();
        const e = await summonEnderman(arena.at(dx, 0, dz));
        const distance = Math.round(e.position.distanceTo(arena.bot.entity.position));
        const pearlsBefore = inventoryCount(arena.bot, "ender_pearl");
        const t0 = Date.now();
        try {
          await eventually(() => !endermen().some((x) => x.id === e.id), "the enderman dead or gone", 60000);
          await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 30000);
        } finally {
          const text = reflexEvents(cursor).filter((x) => x.name === "endermen").map((x) => x.detail).join(" | ");
          kills.push({ distance, seconds: r1((Date.now() - t0) / 1000), text: text.slice(0, 400), pearl: inventoryCount(arena.bot, "ender_pearl") > pearlsBefore, held: heldLog(arena.bot).slice(-5) });
        }
        assert.equal(pearlsLying(), 0, `no pearl left lying: ${JSON.stringify(kills)}`);
        if (kills.some((k) => k.pearl) && kills.length >= 3) break;
      }
      await sleep(3000);
      await eventually(() => arena.body.reflexes.reacting === null, "the boat fetched", 30000).catch(() => undefined);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      t.diagnostic(JSON.stringify({ kills, boats: boatCount(arena.bot), out: boatsOut(arena.bot), lying: boatsLying() }));
    }
    assert.ok(kills.every((k) => /killed the enderman/.test(k.text)), JSON.stringify(kills));
    assert.ok(kills.some((k) => k.pearl), `a pearl in ${kills.length} kills: ${JSON.stringify(kills)}`);
    assert.equal(inventoryCount(arena.bot, "ender_pearl"), kills.filter((k) => k.pearl).length);
    assert.equal(boatCount(arena.bot), 2, "both boats back");
    assert.equal(boatsLying(), 0, "no boat left in the arena");
  });

  test("the three ways measured in the arena, 3 endermen each 10 to 12 off: the plain kill (no shield, no trap), the shield, the trap", async (t) => {
    const rows: Kill[] = [];
    const spots = [[11, 0], [0, -11], [-8, 8]];
    for (const way of ["plain", "shield", "trap"]) {
      await arena.reset();
      await kit({ shield: way !== "plain", boats: way === "trap" ? 2 : 0 });
      await night();
      process.env.ENDERMAN_TRAP = way === "trap" ? "on" : "off";
      for (const [dx, dz] of spots) {
        await arena.cmd(`tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
        await heal();
        const e = await summonEnderman(arena.at(dx, 0, dz));
        rows.push(await measuredHunt(way, e));
        await h.run(`kill @e[type=minecraft:enderman,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..40]`);
      }
    }
    delete process.env.ENDERMAN_TRAP;
    t.diagnostic(JSON.stringify(rows));
    // Every one killed (6k: 9 of 9 since the shield fight's look keeps off their eyes); the trap's catches
    // are measured, not asserted (in the arena 0 of 12 over four runs walked into the boat in their way).
    assert.ok(rows.filter((r) => r.killed).length >= 8, JSON.stringify(rows));
    assert.ok(rows.filter((r) => r.way === "trap" && r.caught).every((r) => r.lowest >= 18), `no harm from a caught one: ${JSON.stringify(rows)}`);
    assert.ok(rows.filter((r) => r.way === "trap").every((r) => r.boats === 2), `the boats back after each trap: ${JSON.stringify(rows)}`);
  });

  test("terrain: trees between, a slope up to it, soul sand on the way, no boat carried: the trap where it fits, given up at once where not, the kill goes on; boats back", async (t) => {
    const rows: Kill[] = [];
    // Trees: three oak trunks with leaves on the line to the enderman.
    const trees = async (): Promise<void> => {
      for (const [dx, dz] of [[3, 1], [5, -1], [7, 1]]) {
        await h.fill(arena.at(dx - 1, 3, dz - 1), arena.at(dx + 1, 4, dz + 1), "oak_leaves[persistent=true]");
        await h.fill(arena.at(dx, 0, dz), arena.at(dx, 3, dz), "oak_log");
      }
    };
    // A slope: a stair of stone rising toward it, 1 a block from 2 to 6 east, then a top 5 up.
    const slope = async (): Promise<void> => {
      for (let i = 0; i < 5; i++) await h.fill(arena.at(2 + i, 0, -3), arena.at(2 + i, i, 3), "stone");
      await h.fill(arena.at(7, 0, -3), arena.at(11, 4, 3), "stone");
    };
    // Soul sand on the way (its top is not flat: no boat on it by the trap's rule).
    const soulSand = async (): Promise<void> => {
      await h.fill(arena.at(1, -1, -3), arena.at(6, -1, 3), "soul_sand");
    };
    for (const [name, build, boats, ex, ey] of [
      ["trees", trees, 2, 11, 0],
      ["slope", slope, 2, 10, 5],
      ["soul sand", soulSand, 2, 10, 0],
      ["no boat", async () => undefined, 0, 10, 0]
    ] as Array<[string, () => Promise<void>, number, number, number]>) {
      await arena.reset();
      await kit({ boats });
      await night();
      await build();
      await sleep(500);
      const e = await summonEnderman(arena.at(ex, ey, 0));
      const row = await measuredHunt(name, e);
      rows.push({ ...row, boats: boatCount(arena.bot) });
      assert.equal(boatCount(arena.bot), boats, `${name}: the boats back: ${JSON.stringify(rows)}`);
      assert.equal(boatsLying(), 0, `${name}: no boat lying: ${JSON.stringify(rows)}`);
    }
    t.diagnostic(JSON.stringify(rows));
    assert.ok(rows.filter((r) => r.killed).length >= 3, JSON.stringify(rows));
    assert.ok(rows.find((r) => r.way === "soul sand")!.killed, `soul sand: the trap given up, the kill went on: ${JSON.stringify(rows)}`);
    assert.ok(rows.find((r) => r.way === "no boat")!.killed, `no boat: the kill went on: ${JSON.stringify(rows)}`);
  });

  test("with a zombie near, or one in sight further off: no fight; once it is gone, the fight", async (t) => {
    const seen: Record<string, unknown> = {};
    const noFight = async (what: string, setup: () => Promise<void>, clear: () => Promise<void>): Promise<void> => {
      await arena.reset();
      await kit();
      await night();
      await setup();
      const e = await summonEnderman(arena.at(9, 0, 3));
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      try {
        await sleep(8000);
        seen[what] = { held: heldLog(arena.bot).slice(-3), events: reflexEvents(cursor).map((x) => `${x.name}: ${x.detail.slice(0, 120)}`) };
        assert.ok(endermen().some((x) => x.id === e.id), `${what}: the enderman lives: ${JSON.stringify(seen)}`);
        assert.ok(!reflexEvents(cursor).some((x) => x.name === "endermen"), `${what}: ${JSON.stringify(seen)}`);
        await clear();
        await eventually(() => !endermen().some((x) => x.id === e.id), `${what}: the enderman killed once the other is gone`, 60000);
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
    };
    const zombieAt = async (dx: number, dz: number): Promise<void> => {
      const z = arena.at(dx, 0, dz);
      await h.run(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
      await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie");
    };
    const killZombies = async (): Promise<void> => {
      await h.run(`kill @e[type=minecraft:zombie,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..30]`);
    };
    try {
      await noFight("a zombie 7 off", () => zombieAt(-7, 0), killZombies);
      // In sight 11 off, beyond the old rule's 10 (the owner's: none hostile in sight).
      await noFight("a zombie in sight 11 off", () => zombieAt(-11, 0), killZombies);
    } finally {
      t.diagnostic(JSON.stringify(seen));
    }
  });

  test("a fight stopped the moment another mob turns up (a zombie in sight 12 off): the reflexes have the bot", async (t) => {
    process.env.ENDERMAN_TRAP = "off";
    await summonEnderman(arena.at(11, 0, 0));
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    let said: unknown;
    try {
      // Once the hunt is under way, the zombie.
      await eventually(() => arena.body.reflexes.reacting === "endermen", "the hunt under way", 15000);
      await sleep(1500);
      const z = arena.at(-12, 0, 0);
      await h.run(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {PersistenceRequired:1b}`);
      await eventually(() => reflexEvents(cursor).some((x) => x.name === "endermen"), "the hunt over", 20000);
      said = reflexEvents(cursor).map((x) => `${x.name}: ${x.detail.slice(0, 200)}`);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      delete process.env.ENDERMAN_TRAP;
      t.diagnostic(JSON.stringify(said));
    }
    const hunt = reflexEvents(cursor).find((x) => x.name === "endermen")!.detail;
    assert.ok(/stopped: zombie/.test(hunt) || /killed the enderman/.test(hunt), hunt);
  });

  test("at low health (10): no fight; nor without armour; two side by side: not on the line, taken with near1", async (t) => {
    const seen: Record<string, unknown> = {};
    const quiet = async (what: string): Promise<void> => {
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      try {
        await sleep(8000);
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const events = reflexEvents(cursor);
      seen[what] = { events: events.map((x) => x.name), held: heldLog(arena.bot).slice(-3) };
      assert.ok(!events.some((x) => x.name === "endermen"), `${what}: ${JSON.stringify(seen)}`);
    };
    await summonEnderman(arena.at(9, 0, 3));
    await lowHealth(10);
    await quiet("low health");
    assert.equal(endermen().length, 1);

    await arena.reset();
    await night();
    await h.give("iron_sword");
    await summonEnderman(arena.at(9, 0, 3));
    await quiet("no armour");

    await arena.reset();
    await kit();
    await night();
    // Held where they stand (NoAI): two endermen side by side wander apart within seconds. near1 (nearEnderman.ts `group`,
    // the owner's word of 2026-12-16): two side by side are taken as one alone; the line (6k) held back, and is kept here.
    await summonEnderman(arena.at(9, 0, 3), "{PersistenceRequired:1b,NoAI:1b}");
    await summonEnderman(arena.at(9, 0, 5), "{PersistenceRequired:1b,NoAI:1b}");
    const groupWas = nearKnobs.group;
    nearKnobs.group = false;
    try {
      await quiet("two side by side (the line)");
    } finally {
      nearKnobs.group = groupWas;
    }
    assert.equal(endermen().length, 2);
    // near1: the same two taken (a fight begun at one of them).
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await eventually(() => reflexEvents(cursor).some((x) => x.name === "endermen"), "near1: one of the two taken", 15000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    seen["two side by side (near1)"] = { held: heldLog(arena.bot).slice(-3) };
    t.diagnostic(JSON.stringify(seen));
  });

  test("a program walking across the arena: cut for the enderman near its way, the enderman killed, the walk run again until it arrives", async (t) => {
    const start = arena.at(-10, 0, -10);
    await arena.cmd(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5}`);
    await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(start.x + 0.5, start.y, start.z + 0.5)) < 0.5, "the bot at the corner", 5000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const goal = arena.at(10, 0, 10);
    const walk = (): Promise<{ status: string; error?: { message: string } }> =>
      arena.body.runProgram(`return await mc.goTo({ x: ${goal.x}, y: ${goal.y}, z: ${goal.z} }, { range: 1, timeoutMs: 40000 });`, { timeoutMs: 60000 });
    const runs: Array<{ status: string; error?: string }> = [];
    const t0 = Date.now();
    try {
      // The enderman comes once the walk is under way (else the watcher would take it before the program).
      const first = walk();
      await eventually(() => callsInFlight(arena.bot).includes("goTo"), "the walk under way", 10000);
      await summonEnderman(arena.at(4, 0, -4));
      let r = await first;
      runs.push({ status: r.status, ...(r.error ? { error: r.error.message.slice(0, 160) } : {}) });
      for (let i = 0; i < 6 && r.status !== "ok"; i++) {
        r = await walk();
        runs.push({ status: r.status, ...(r.error ? { error: r.error.message.slice(0, 160) } : {}) });
      }
      await sleep(2000);
      await eventually(() => arena.body.reflexes.reacting === null, "the reactions over", 30000).catch(() => undefined);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const fights = reflexEvents(cursor).filter((x) => x.name === "endermen").map((x) => x.detail);
    const said = { seconds: (Date.now() - t0) / 1000, runs, fights, alive: endermen().length, pearls: inventoryCount(arena.bot, "ender_pearl"), boats: boatCount(arena.bot) };
    t.diagnostic(JSON.stringify(said));
    assert.ok(runs.some((r) => r.status === "interrupted" && /reflex endermen/.test(r.error ?? "")), JSON.stringify(said));
    assert.equal(said.alive, 0, JSON.stringify(said));
    assert.equal(runs[runs.length - 1].status, "ok", JSON.stringify(said));
  });

  test("the model's mc.attack on an enderman: the watcher's way; refused while a zombie is in sight", async (t) => {
    const z = arena.at(-11, 0, 0);
    await h.run(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    const e = await summonEnderman(arena.at(9, 0, 3), "{PersistenceRequired:1b,NoAI:1b}");
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie");
    const refused = await arena.body.runProgram(`return await mc.attack(${e.id});`, { timeoutMs: 30000 });
    await h.run(`kill @e[type=minecraft:zombie,x=${z.x},y=${z.y},z=${z.z},distance=..4]`);
    await h.run(`data merge entity @e[type=minecraft:enderman,limit=1,sort=nearest,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z}] {NoAI:0b}`);
    await sleep(1000);
    const done = await arena.body.runProgram(`return await mc.attack({ name: "enderman" });`, { timeoutMs: 90000 });
    await sleep(1000);
    const said = { refused: refused.status === "error" ? refused.error?.message : refused.status, done: done.status === "ok" ? done.value : done.error?.message, boats: boatCount(arena.bot), lying: boatsLying() };
    t.diagnostic(JSON.stringify(said));
    assert.equal(refused.status, "error", JSON.stringify(said));
    assert.match(refused.error?.message ?? "", /while another mob is hostile/);
    assert.equal(done.status, "ok", JSON.stringify(said));
    assert.equal(said.boats, 2, JSON.stringify(said));
  });

  test("measured for the record, on the platform: a walk of 66 blocks past an enderman 12 off its line near the start, cut (on) or not (between)", async (t) => {
    await buildPlatform();
    const rows: Array<{ mode: string; seconds: number; runs: string[]; killed: boolean; fights: string[] }> = [];
    for (const mode of ["between", "on"]) {
      process.env.ENDERMAN_WATCH = mode;
      await h.run(`kill @e[type=!minecraft:player,${PLATFORM}]`);
      await arena.cmd(`tp {bot} ${PX0 + 2.5} ${Y} ${(PZ0 + PZ1) / 2 + 0.5} -90 0`);
      await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(PX0 + 2.5, Y, (PZ0 + PZ1) / 2 + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot on the platform", 10000);
      await heal();
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const walk = (): Promise<{ status: string; error?: { message: string } }> =>
        arena.body.runProgram(`return await mc.goTo({ x: ${PX1 - 3}, y: ${Y}, z: ${(PZ0 + PZ1) / 2} }, { range: 1, timeoutMs: 60000 });`, { timeoutMs: 70000 });
      const runs: string[] = [];
      const t0 = Date.now();
      let e: Entity | undefined;
      try {
        const first = walk();
        await eventually(() => callsInFlight(arena.bot).includes("goTo"), "the walk under way", 10000);
        e = await summonEnderman({ x: PX0 + 14, y: Y, z: Math.floor((PZ0 + PZ1) / 2) + 12 });
        let r = await first;
        runs.push(r.status);
        for (let i = 0; i < 5 && r.status !== "ok"; i++) {
          r = await walk();
          runs.push(r.status);
        }
        await sleep(2000);
        await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 60000).catch(() => undefined);
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        delete process.env.ENDERMAN_WATCH;
      }
      const fights = reflexEvents(cursor).filter((x) => x.name === "endermen").map((x) => x.detail.slice(0, 200));
      rows.push({ mode, seconds: r1((Date.now() - t0) / 1000), runs, killed: !!e && !endermen().some((x) => x.id === e!.id), fights });
    }
    t.diagnostic(JSON.stringify(rows));
    assert.ok(rows.find((r) => r.mode === "on")?.runs.includes("interrupted"), JSON.stringify(rows));
    assert.ok(!rows.find((r) => r.mode === "between")?.runs.includes("interrupted"), JSON.stringify(rows));
  });

  test("the cost measured on the platform: an enderman 16, 24, 32 and 48 blocks off, the trap on (shield and boats) and the shield alone", async (t) => {
    await buildPlatform();
    const rows: Kill[] = [];
    for (const [i, d] of [16, 24, 32, 48, 16, 24, 32, 48].entries()) {
      const way = i < 4 ? "trap" : "shield";
      process.env.ENDERMAN_TRAP = way === "trap" ? "on" : "off";
      // Everything round the platform, below it too (an enderman that teleported off it stays angry 30 s).
      await h.run(`kill @e[type=!minecraft:player,type=!minecraft:oak_boat,x=${(PX0 + PX1) / 2},y=${Y},z=${(PZ0 + PZ1) / 2},distance=..160]`);
      await arena.cmd(`tp {bot} ${PX0 + 3.5} ${Y} ${(PZ0 + PZ1) / 2 + 0.5} -90 0`);
      await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(PX0 + 3.5, Y, (PZ0 + PZ1) / 2 + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot on the platform", 10000);
      await heal();
      const e = await summonEnderman({ x: PX0 + 3 + d, y: Y, z: Math.floor((PZ0 + PZ1) / 2) });
      rows.push(await measuredHunt(way, e));
    }
    delete process.env.ENDERMAN_TRAP;
    t.diagnostic(JSON.stringify(rows));
    assert.ok(rows.filter((r) => r.killed).length >= 6, JSON.stringify(rows));
    // Both back (one more when an earlier run's boat lay on the platform: picked up too).
    assert.ok(boatCount(arena.bot) >= 2, `the boats back: ${JSON.stringify(rows)}`);
  });

  // Skipped: the world's middle is ocean on this seed (spreadplayers left the bot swimming at 0,0 in three
  // runs); the counted runs (a warped forest, the overworld at night) are the real places (docs/phases/6k.md).
  test.skip("at real places by the world's spawn, at night: an enderman 12 off on the ground as it is, the watcher's own rules deciding (reflexes on), boats back", async (t) => {
    const rows: Array<{ place: string; killed: boolean; held: string[]; fights: string[]; boats: number; health: number }> = [];
    // Places near the world's middle (dry land found by spreadplayers within 40 of each), which every
    // run's start generated; the hunt is the watcher's (in water, with a mob in sight, it holds back).
    const places = [[0, 0], [40, 24], [-36, 30]];
    try {
      for (const [px, pz] of places) {
        await arena.cmd(`spreadplayers ${px} ${pz} 0 40 false {bot}`);
        await sleep(3000);
        await eventually(() => arena.bot.entity.onGround, `the bot on the ground near ${px},${pz}`, 15000);
        await arena.cmd("execute in minecraft:overworld at {bot} run kill @e[type=!minecraft:player,type=!minecraft:item,distance=..64]").catch(() => undefined);
        if (boatCount(arena.bot) < 2 || !arena.bot.inventory.items().some((i) => i.name === "iron_sword")) {
          await arena.cmd("clear {bot}");
          await kit();
        }
        await heal();
        const known = new Set(endermen().map((e) => e.id));
        await arena.cmd("execute in minecraft:overworld at {bot} run summon minecraft:enderman ~12 ~ ~ {PersistenceRequired:1b,Tags:[\"real6k\"]}");
        await arena.cmd("execute in minecraft:overworld at {bot} run spreadplayers ~12 ~ 0 4 false @e[type=minecraft:enderman,tag=real6k,limit=1]");
        let e: Entity | undefined;
        await eventually(() => (e = endermen().find((x) => !known.has(x.id))) !== undefined, "the enderman on the ground", 10000);
        const cursor = arena.body.events.cursor();
        arena.body.reflexes.start();
        try {
          await eventually(() => !endermen().some((x) => x.id === e!.id), "the enderman dead", 45000).catch(() => undefined);
          await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 30000).catch(() => undefined);
          await sleep(6000);
          await eventually(() => arena.body.reflexes.reacting === null, "the boat fetched", 30000).catch(() => undefined);
        } finally {
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
        }
        rows.push({ place: `${px},${pz}`, killed: !endermen().some((x) => x.id === e!.id), held: heldLog(arena.bot).slice(-3), fights: reflexEvents(cursor).map((x) => `${x.name}: ${x.detail.slice(0, 160)}`), boats: boatCount(arena.bot), health: r1(arena.bot.health) });
        await arena.cmd("execute in minecraft:overworld run kill @e[type=minecraft:enderman,tag=real6k]").catch(() => undefined);
      }
    } finally {
      t.diagnostic(JSON.stringify(rows));
      await arena.reset();
    }
    assert.ok(rows.filter((r) => r.killed).length >= 2, JSON.stringify(rows));
    assert.ok(rows.every((r) => r.health > 0), `no death: ${JSON.stringify(rows)}`);
  });
});

describe("11l: outside an End run", () => {
  beforeEach(() => setEndRun(arena.bot, false));

  test("a calm enderman alone in sight, armed, the reflexes on: no hunt, ENDERMAN_WATCH unset or on; once the mode is set, the hunt", async (t) => {
    // Held in place (no AI) while the watcher is weighed, so it stays in sight; its AI back before the mode is set.
    const e = await summonEnderman(arena.at(10, 0, 0), "{PersistenceRequired:1b,NoAI:1b}");
    // The watcher's notes of an enderman seen or held back from: outside an End run it looks at none, so notes none.
    let notes = 0;
    const onNote = (data: Record<string, unknown>): void => {
      if ("seen" in data || "held" in data) notes += 1;
    };
    arena.bot.on("enderman_watch" as never, onNote as never);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await sleep(10000);
      const unset = { hunts: reflexEvents(cursor).filter((x) => x.name === "endermen").length, alive: endermen().some((x) => x.id === e.id), notes };
      process.env.ENDERMAN_WATCH = "on";
      await sleep(8000);
      const on = { hunts: reflexEvents(cursor).filter((x) => x.name === "endermen").length, alive: endermen().some((x) => x.id === e.id), notes };
      delete process.env.ENDERMAN_WATCH;
      const entity = arena.bot.entities[e.id];
      const angry = entity ? endermanAngry(arena.bot, entity) : null;
      t.diagnostic(JSON.stringify({ unset, on, angry }));
      assert.deepEqual(unset, { hunts: 0, alive: true, notes: 0 }, "no hunt outside an End run (the watcher looks at none)");
      assert.deepEqual(on, { hunts: 0, alive: true, notes: 0 }, "ENDERMAN_WATCH=on forces nothing outside an End run");
      assert.equal(angry, false, "it stays calm");
      // The mode set while the reflexes run (as a dragon task's start does): the hunt.
      await h.run(`data merge entity @e[type=minecraft:enderman,limit=1,sort=nearest,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z}] {NoAI:0b}`);
      setEndRun(arena.bot, true);
      await eventually(() => reflexEvents(cursor).some((x) => x.name === "endermen"), "the hunt once the mode is set", 60000);
      await eventually(() => !endermen().some((x) => x.id === e.id), "the enderman dead or gone", 60000);
      await sleep(3000);
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over, the boat fetched", 30000).catch(() => undefined);
    } finally {
      arena.bot.removeListener("enderman_watch" as never, onNote as never);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const text = reflexEvents(cursor).filter((x) => x.name === "endermen").map((x) => x.detail).join(" | ");
    t.diagnostic(JSON.stringify({ text: text.slice(0, 400), boats: boatCount(arena.bot), lying: boatsLying() }));
    assert.match(text, /killed the enderman/);
    assert.equal(boatCount(arena.bot), 2, "both boats back");
  });

  test("an angry enderman: the reflexes fight it in any task (the defence is every agent's), not the watcher; its pearl not left lying", async (t) => {
    const e = await summonEnderman(arena.at(2, 0, 0));
    const sword = arena.bot.inventory.items().find((i) => i.name === "iron_sword");
    if (sword) await arena.bot.equip(sword, "hand");
    await arena.bot.lookAt(e.position.offset(0, 1.5, 0), true);
    arena.bot.attack(e);
    await eventually(() => nearbyEntities(arena.bot, { name: "enderman", maxDistance: 16 })[0]?.kind === "hostile", "the enderman angry", 5000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await eventually(() => !endermen().some((x) => x.id === e.id), "the angry enderman dead or gone", 60000);
      await sleep(2000);
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 30000).catch(() => undefined);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const events = reflexEvents(cursor).map((x) => `${x.name}: ${x.detail.slice(0, 160)}`);
    t.diagnostic(JSON.stringify({ events, health: arena.bot.health, pearls: inventoryCount(arena.bot, "ender_pearl"), lying: pearlsLying() }));
    assert.ok(!events.some((x) => x.startsWith("endermen:")), "not the watcher's hunt");
    assert.ok(events.some((x) => /^(defend|answer_hit|fight_close|climb_away):/.test(x)), JSON.stringify(events));
    assert.equal(pearlsLying(), 0, "no pearl left lying (10g: a kill's pearl picked up in any task)");
  });

  test("the model's mc.attack on an enderman: the watcher's way in any task (the trap, the shield), the boats back", async (t) => {
    const e = await summonEnderman(arena.at(9, 0, 3), "{PersistenceRequired:1b,NoAI:1b}");
    await h.run(`data merge entity @e[type=minecraft:enderman,limit=1,sort=nearest,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z}] {NoAI:0b}`);
    await sleep(1000);
    const done = await arena.body.runProgram(`return await mc.attack(${e.id});`, { timeoutMs: 90000 });
    // A boat its trap left (a fight stopped) is fetched by the watcher's fetch, every agent's.
    arena.body.reflexes.start();
    try {
      await sleep(3000);
      await eventually(() => arena.body.reflexes.reacting === null, "nothing left to fetch", 30000).catch(() => undefined);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const said = { done: done.status === "ok" ? done.value : done.error?.message, boats: boatCount(arena.bot), lying: boatsLying(), pearlsLying: pearlsLying() };
    t.diagnostic(JSON.stringify(said));
    assert.equal(done.status, "ok", JSON.stringify(said));
    assert.equal(said.boats, 2, JSON.stringify(said));
    assert.equal(said.lying, 0, JSON.stringify(said));
  });
});
