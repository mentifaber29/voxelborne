// The boat descent's mechanics, measured on the server (5t): a player in a boat driven off a
// Nether ledge 5, 10, 20, 40 and 80 blocks onto netherrack, blackstone, soul sand, basalt and magma
// (health before and after, the boat whole or broken, what it drops), into lava (with fire
// resistance, the damage counted; without, how fast the lava hurts) and into or beside fire. Each
// ride prints one line "BOATFALL {...}". Not a server test (about ten minutes): run it on one server
// of the pool with
//   tsx --test src/body/boatFall.series.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import type { Vec3Like } from "../core/worldState";
import { boatDescentFrom, boatWorldOf, botView } from "./boatDrop";
import { planRide } from "./boatPhysics";
import { openArena, type Arena } from "./testing/arena";
import { SHAFT, buildShaft, fillNether, releaseShaft, shaftEdge } from "./testing/boatShaft";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;

const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

interface Measured {
  h: number;
  floor: string;
  fireRes: boolean;
  healthBefore: number;
  healthAfter: number;
  lowest: number;
  height: number | null;
  landedAt: Vec3Like | null;
  boatWhole: boolean;
  thrownOut: boolean;
  boatBack: boolean;
  dropsAtLanding: string[];
  onFire: boolean;
  error?: string;
  healthTrace?: string;
}

/** The entity flags' fire bit: the bot is burning. */
const burning = (): boolean => ((((arena.bot.entity as unknown as { metadata?: unknown[] }).metadata?.[0] as number | undefined) ?? 0) & 0x01) !== 0;

async function ride(h: number, floor: string, opts: { fireRes?: boolean; fire?: "on" | "beside"; watchLavaMs?: number } = {}): Promise<Measured> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 30 0 true");
  const top = await buildShaft(arena, h, floor);
  // Still burning from a ride before (lava 15 s, fire 8 s): out first, on the ledge away from it, under fire resistance, so its hurt is not counted here.
  const until = Date.now() + 20000;
  while (burning() && Date.now() < until) await sleep(250);
  assert.ok(!burning(), "the fire from the ride before is out");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("give {bot} minecraft:oak_boat 1");
  await arena.cmd("give {bot} minecraft:iron_sword 1");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  if (opts.fireRes) await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  await eventually(() => bot.inventory.items().some((i) => i.name === "oak_boat") && bot.inventory.items().some((i) => i.name === "iron_sword"), "boat and sword", 5000);
  await sleep(600);
  const edge = shaftEdge(top);
  if (floor === "magma_block") {
    // A magma patch round the landing, as the Nether has them, with netherrack beyond it to step off onto.
    const y = SHAFT.floorY;
    await fillNether(arena, { x: SHAFT.x0 + 1, y, z: SHAFT.z0 + 1 }, { x: SHAFT.x1 - 1, y, z: SHAFT.z1 - 1 }, "minecraft:netherrack");
    await fillNether(arena, { x: SHAFT.ledgeX + 1, y, z: SHAFT.z - 3 }, { x: SHAFT.ledgeX + 6, y, z: SHAFT.z + 3 }, "minecraft:magma_block");
    await sleep(300);
  }
  if (opts.fire) {
    // Where the boat will come to rest, from the same ticks as the ride: fire on it, or round it.
    const plan = planRide({ x: edge.aim.x, y: edge.aim.y, z: edge.aim.z, yaw: edge.yaw }, boatWorldOf(botView(bot, false)), { maxTicks: 600 });
    const rest = plan.landing!;
    const lo = { x: Math.floor(rest.x - 0.6875), z: Math.floor(rest.z - 0.6875) };
    const hi = { x: Math.floor(rest.x + 0.6875), z: Math.floor(rest.z + 0.6875) };
    const y = SHAFT.floorY + 1;
    if (opts.fire === "on") await fillNether(arena, { x: lo.x, y, z: lo.z }, { x: hi.x, y, z: hi.z }, "minecraft:fire");
    else {
      await fillNether(arena, { x: lo.x - 1, y, z: lo.z - 1 }, { x: hi.x + 1, y, z: hi.z + 1 }, "minecraft:fire");
      await fillNether(arena, { x: lo.x, y, z: lo.z }, { x: hi.x, y, z: hi.z }, "minecraft:air");
    }
    await sleep(500);
  }
  const healthBefore = bot.health;
  let lowest = bot.health;
  const trace: string[] = [];
  const t0 = Date.now();
  const onHealth = (): void => {
    lowest = Math.min(lowest, bot.health);
    trace.push(`${((Date.now() - t0) / 1000).toFixed(1)}:${Math.round(bot.health * 10) / 10}`);
  };
  bot.on("health", onHealth);
  // What appears near the landing before the bot's own hit (a boat broken by the fall would drop planks and sticks, or itself).
  const drops: string[] = [];
  let boatId: number | null = null;
  let boatGoneAt = 0;
  let firstHitAt = 0;
  const onSpawn = (e: Entity): void => {
    if (/_boat$/.test(e.name ?? "") && boatId === null) boatId = e.id;
    if (e.name === "item" && e.position.y < top - 2) {
      setTimeout(() => {
        const item = (e as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
        drops.push(`${item?.name ?? "?"}x${item?.count ?? "?"}${firstHitAt && Date.now() > firstHitAt ? " (after the hit)" : ""}`);
      }, 200);
    }
  };
  const onGone = (e: Entity): void => {
    if (e.id === boatId && !boatGoneAt) boatGoneAt = Date.now();
  };
  const onSwing = (): void => {
    if (!firstHitAt) firstHitAt = Date.now();
  };
  bot.on("entitySpawn", onSpawn);
  bot.on("entityGone", onGone);
  const origAttack = bot.attack;
  bot.attack = ((target: Entity, swing?: boolean) => {
    onSwing();
    return (origAttack as (t: Entity, s?: boolean) => void).call(bot, target, swing);
  }) as typeof bot.attack;
  let result: Awaited<ReturnType<typeof boatDescentFrom>> | null = null;
  let error: string | undefined;
  try {
    result = await boatDescentFrom(arena.body.context(), edge, { check: false });
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  if (opts.watchLavaMs) {
    // In the lava without fire resistance: how fast it hurts, then out before it kills.
    const until = Date.now() + opts.watchLavaMs;
    while (Date.now() < until && bot.health > 8) await sleep(50);
    await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
    await nether(`tp ${bot.username} ${SHAFT.ledgeX - 0.5} ${top} ${SHAFT.z + 0.5}`);
    await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  }
  await sleep(1500);
  bot.removeListener("health", onHealth);
  bot.removeListener("entitySpawn", onSpawn);
  bot.removeListener("entityGone", onGone);
  bot.attack = origAttack;
  const onFire = burning();
  const boatWhole = boatId !== null && (!boatGoneAt || (firstHitAt > 0 && boatGoneAt >= firstHitAt));
  return {
    h,
    floor,
    fireRes: !!opts.fireRes,
    healthBefore,
    healthAfter: Math.round(bot.health * 10) / 10,
    lowest: Math.round(lowest * 10) / 10,
    height: result?.height ?? null,
    landedAt: result?.landedAt ?? null,
    boatWhole,
    thrownOut: result?.thrownOut ?? false,
    boatBack: result?.boatBack ?? false,
    dropsAtLanding: drops,
    onFire,
    ...(error ? { error } : {}),
    healthTrace: trace.join(" ")
  };
}

before(async () => {
  arena = await openArena("BoatFallBot");
});

after(async () => {
  await releaseShaft(arena);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const all: Measured[] = [];
const line = (m: Measured): void => {
  all.push(m);
  console.log(`BOATFALL ${JSON.stringify(m)}`);
};

describe("onto solid ground", () => {
  for (const floor of ["netherrack", "blackstone", "soul_sand", "basalt", "magma_block"]) {
    for (const h of [5, 10, 20, 40, 80]) {
      test(`${h} onto ${floor}: no damage, the boat whole and back`, async () => {
        const m = await ride(h, floor);
        line(m);
        assert.ok(!m.error, m.error);
        assert.equal(m.lowest, m.healthBefore, `health ${m.healthBefore} -> lowest ${m.lowest}: ${m.healthTrace}`);
        assert.ok(m.boatWhole && !m.thrownOut, `the boat broke: ${JSON.stringify(m)}`);
        assert.ok(m.boatBack, `the boat not back: ${JSON.stringify(m)}`);
      });
    }
  }
});

describe("fire", () => {
  test("10 onto a floor on fire where the boat lands", async () => {
    const m = await ride(10, "netherrack", { fire: "on" });
    line(m);
  });
  test("10 onto a floor with fire round the landing, not under it", async () => {
    const m = await ride(10, "netherrack", { fire: "beside" });
    line(m);
  });
});

describe("into lava", () => {
  for (const h of [10, 40]) {
    test(`${h} into lava, fire resistance on: what it costs and what becomes of the boat`, async () => {
      const m = await ride(h, "lava", { fireRes: true });
      line(m);
    });
  }
  test("10 into lava, no fire resistance: how fast the lava hurts (taken out at health 8)", async () => {
    const m = await ride(10, "lava", { watchLavaMs: 6000 });
    line(m);
    assert.ok(m.lowest < m.healthBefore, `the lava hurt: ${m.healthTrace}`);
  });
});

test("the table", () => {
  for (const m of all) console.log(`TABLE ${m.floor.padEnd(12)} ${String(m.h).padStart(3)} fireRes=${m.fireRes ? 1 : 0} health ${m.healthBefore}->${m.healthAfter} (lowest ${m.lowest}) height ${m.height} whole=${m.boatWhole} out=${m.thrownOut} back=${m.boatBack} drops=${m.dropsAtLanding.join(",") || "-"}${m.error ? ` error=${m.error}` : ""}`);
});

