// Integration tests for the Nether primitives: buckets, flint and steel, portals, armour, the
// lava-safe pathfinder and the Nether reflex rules. Same server and arena as body.itest.ts.
// Run with: npm run test:body
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { mine } from "./blocks";
import { attack } from "./combat";
import { ActionError } from "./errors";
import { inventoryCount, wearArmor } from "./items";
import { goTo } from "./nav";
import { blockAt, nearbyEntities, observe } from "./observe";
import { enterPortal } from "./portal";
import { openArena, type Arena } from "./testing/arena";
import { useOn } from "./use";
import { ironReserveKnobs } from "./ironReserve";
import { summonArmed } from "./testing/spawnHand";

// 14s3: their kits carry no iron; they pin their rounds' cases, not the gate's reserve (netherGate14s3.itest.ts's).
ironReserveKnobs.gate = false;

let arena: Arena;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function eventually(check: () => boolean, what: string, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() >= deadline) assert.fail(`timed out waiting for: ${what}`);
    await sleep(50);
  }
}

async function give(item: string, count = 1): Promise<void> {
  const had = inventoryCount(arena.bot, item);
  await arena.cmd(`give {bot} minecraft:${item} ${count}`);
  await eventually(() => inventoryCount(arena.bot, item) === had + count, `${count} ${item} in inventory`);
}

async function setBlock(pos: Vec3Like, block: string): Promise<void> {
  await arena.cmd(`execute in minecraft:overworld run setblock ${pos.x} ${pos.y} ${pos.z} minecraft:${block}`);
  await eventually(() => blockAt(arena.bot, pos)?.name === block.replace(/\[.*$/, ""), `${block} at ${pos.x},${pos.y},${pos.z}`);
}

async function fill(lo: Vec3Like, hi: Vec3Like, block: string): Promise<void> {
  await arena.cmd(`execute in minecraft:overworld run fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
}

const nameAt = (pos: Vec3Like): string | undefined => blockAt(arena.bot, pos)?.name;
const dimension = (): string => normalizeDimension(arena.bot.game?.dimension);

/** An obsidian frame 4 wide and 5 high standing on the floor, along x at z = 3; the opening is x 4..5, y 1..3. */
async function buildFrame(): Promise<Vec3Like> {
  await fill(arena.at(3, 0, 3), arena.at(6, 4, 3), "obsidian");
  await fill(arena.at(4, 1, 3), arena.at(5, 3, 3), "air");
  await eventually(() => nameAt(arena.at(6, 4, 3)) === "obsidian" && nameAt(arena.at(4, 2, 3)) === "air", "the frame");
  return arena.at(4, 1, 3);
}

before(async () => {
  arena = await openArena("NetherTestBot");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  // A reaction still running from the last test would steer the bot and report into the next one.
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

describe("using items on blocks", () => {
  test("a bucket takes a water source, and the full bucket pours it out again", async () => {
    const source = arena.at(3, 0, 0);
    await setBlock(source, "water");
    await give("bucket");
    const filled = await useOn(arena.body.context(new AbortController().signal), "bucket", source);
    assert.equal(filled.before, "water");
    assert.equal(filled.item.after, "water_bucket");
    assert.equal(inventoryCount(arena.bot, "water_bucket"), 1);
    assert.ok((filled.changed["water -> air"] ?? 0) >= 1, JSON.stringify(filled.changed));

    const target = arena.at(-3, 0, 0);
    const poured = await useOn(arena.body.context(new AbortController().signal), "water_bucket", target);
    assert.equal(poured.after, "water");
    assert.equal(poured.item.after, "bucket");
    assert.equal(inventoryCount(arena.bot, "bucket"), 1);
    assert.ok((poured.changed["air -> water"] ?? 0) >= 1, JSON.stringify(poured.changed));
  });

  test("lava into a bucket and back, water on it makes obsidian, and the diamond pickaxe mines it", async () => {
    const hole = arena.at(3, -1, 0);
    await setBlock(hole, "lava");
    await give("bucket");
    await give("water_bucket");
    await give("diamond_pickaxe");
    const ctx = arena.body.context(new AbortController().signal);
    const taken = await useOn(ctx, "bucket", hole);
    assert.equal(taken.item.after, "lava_bucket");
    assert.equal(taken.after, "air");
    const back = await useOn(ctx, "lava_bucket", hole);
    assert.equal(back.after, "lava");

    // Above the lava nothing solid touches the cell; beside it on the floor the water flows over the lava.
    await assert.rejects(useOn(ctx, "water_bucket", arena.at(3, 0, 0)), (e: unknown) => e instanceof ActionError && e.code === "cannot_place");
    const beside = arena.at(2, 0, 0);
    const doused = await useOn(ctx, "water_bucket", beside);
    assert.equal(doused.changed["lava -> obsidian"], 1, JSON.stringify(doused.changed));
    assert.equal(nameAt(hole), "obsidian");
    const retaken = await useOn(ctx, "bucket", beside);
    assert.equal(retaken.item.after, "water_bucket");

    const started = Date.now();
    const dug = await mine(ctx, hole);
    assert.equal(dug.collected.obsidian, 1, JSON.stringify(dug));
    const took = Date.now() - started;
    // 9.4 s in the game; the game data used to make it 75 s (see fixPickaxeMaterials).
    assert.ok(took > 8000 && took < 20000, `obsidian took ${took} ms with a diamond pickaxe`);
  });

  test("digs to the end with the head under water, five times slower", async () => {
    // A glass tube full of water around the bot; the block to dig is the floor under it.
    await fill(arena.at(-1, 0, -1), arena.at(1, 2, 1), "glass");
    await fill(arena.at(0, 0, 0), arena.at(0, 2, 0), "water");
    await setBlock(arena.at(0, -1, 0), "cobblestone");
    await give("wooden_pickaxe");
    await eventually(() => nameAt(arena.at(0, 1, 0)) === "water", "water at the head");
    await sleep(1500);
    const started = Date.now();
    const dug = await mine(arena.body.context(new AbortController().signal), arena.at(0, -1, 0));
    assert.equal(dug.mined.name, "cobblestone");
    // 1.5 s dry; under water 7.5 s, more than the old limit of the dry time plus 5 s.
    assert.ok(Date.now() - started > 6500, `took ${Date.now() - started} ms`);
  });

  test("refuses what cannot work: flowing water, an occupied cell", async () => {
    await give("bucket");
    await give("water_bucket");
    const ctx = arena.body.context(new AbortController().signal);
    await assert.rejects(useOn(ctx, "bucket", arena.at(2, 0, 0)), (e: unknown) => e instanceof ActionError && e.code === "invalid_argument" && /not water or lava/.test(e.message));
    await assert.rejects(useOn(ctx, "water_bucket", arena.at(2, -1, 0)), (e: unknown) => e instanceof ActionError && e.code === "cannot_place");
  });

  test("flint and steel at the bottom of an obsidian frame lights a portal", async () => {
    const opening = await buildFrame();
    await give("flint_and_steel");
    const lit = await useOn(arena.body.context(new AbortController().signal), "flint_and_steel", opening);
    assert.equal(lit.after, "nether_portal");
    assert.equal(lit.changed["air -> nether_portal"], 6, JSON.stringify(lit.changed));
    assert.equal(lit.item.after, "flint_and_steel");
  });
});

/** 6a: the full set for the way in (the owner's rule): iron armour with a golden helmet worn, a stone sword, a pickaxe, a shield, food, a boat. */
async function netherKit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await give("stone_sword");
  await give("wooden_pickaxe");
  await give("shield");
  await give("bread", 32);
  await give("oak_boat");
  await eventually(() => arena.bot.inventory.slots[5]?.name === "golden_helmet" && arena.bot.inventory.slots[8]?.name === "iron_boots", "the armour worn");
}

describe("portals", () => {
  test("goes into the Nether and back through the same portal, and says where both ends are", async () => {
    const opening = await buildFrame();
    await netherKit();
    await give("flint_and_steel");
    const ctx = arena.body.context(new AbortController().signal);
    await useOn(ctx, "flint_and_steel", opening);
    const cursor = arena.body.events.cursor();

    const there = await enterPortal(ctx);
    assert.equal(dimension(), "the_nether");
    assert.equal(there.from.dimension, "overworld");
    assert.equal(there.to.dimension, "the_nether");
    assert.ok(Math.hypot(there.from.position.x - (opening.x + 0.5), there.from.position.z - (opening.z + 0.5)) < 2, JSON.stringify(there.from));
    const trip = arena.body.events.since(cursor).find((e) => e.type === "dimension");
    assert.ok(trip && trip.type === "dimension" && trip.from === "overworld" && trip.to === "the_nether", JSON.stringify(arena.body.events.since(cursor)));
    assert.ok(!arena.body.events.since(cursor).some((e) => e.type === "respawn"), "a trip is not a respawn");

    const home = await enterPortal(ctx);
    assert.equal(dimension(), "overworld");
    assert.equal(home.to.dimension, "overworld");
    assert.ok(Math.hypot(home.to.position.x - (opening.x + 0.5), home.to.position.z - (opening.z + 0.5)) < 3, `back at the arena portal: ${JSON.stringify(home.to)}`);
  });

  test("6a: bare, mc.enterPortal into the Nether is refused (missing_kit), naming what is missing and what to make; the bot stays in the overworld", async () => {
    const opening = await buildFrame();
    await give("flint_and_steel");
    // r1 R190's way back in: iron boots, one shield, stone tools, no golden helmet, no food.
    await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
    await give("shield");
    await give("stone_sword");
    await give("stone_pickaxe");
    const ctx = arena.body.context(new AbortController().signal);
    await useOn(ctx, "flint_and_steel", opening);
    await assert.rejects(enterPortal(ctx), (e: unknown) => {
      assert.ok(e instanceof ActionError && e.code === "missing_kit", String(e));
      // 11s (the owner's word, 2026-11-27): no golden helmet in the set; without one the refusal says it is the Nether's.
      assert.match(e.message, /: no chestplate, no leggings, no food and no boat\. Make first: iron chestplate from 8 iron ingots, worn;.* No golden helmet is needed for the way in: /);
      // The cooking fire's makings joined the kit's short list (the owner's word of 2026-11-22, db4715c).
      assert.deepEqual(e.data.short, ["1 shield of the kit's 3", "no furnace (nor 8 cobblestone for one) and no coal for its fire (Nether wood does not burn)"]);
      return true;
    });
    assert.equal(dimension(), "overworld");
  });

  test("6a: bare, walked into the portal (goTo, reflexes on): the bot steps out before the portal takes it; with the full set the same walk takes it through, and home bare it is not stepped out on arrival", async () => {
    const opening = await buildFrame();
    await give("flint_and_steel");
    await give("cooked_beef", 2);
    const ctx = arena.body.context(new AbortController().signal);
    await useOn(ctx, "flint_and_steel", opening);
    const cursor = arena.body.events.cursor();
    const reactions: string[] = [];
    const onStart = (data: { name: string; why: string }): void => {
      reactions.push(`${data.name}: ${data.why}`);
    };
    arena.bot.on("reaction_start" as never, onStart as never);
    arena.body.reflexes.start();
    try {
      // The walk into the opening and a wait there longer than a portal needs (4 s).
      const walk = await arena.body.runProgram(`await mc.goTo(${JSON.stringify(opening)}, { range: 0 }); await mc.wait(7000); return mc.observe().dimension;`, { timeoutMs: 30000 });
      await arena.body.reflexes.settled();
      const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      assert.equal(dimension(), "overworld", `${walk.status} ${JSON.stringify(walk.value ?? walk.error)}; ${lines.join(" | ")}`);
      // 6n: the words since 6l ("only 2 of 32 food (2 of it cooked meat)"); the test had "only 2 food" and failed on the line too. 6o: the gate at 16.
      // 11s: no golden helmet among what is missing.
      assert.ok(reactions.some((r) => /^out_of_portal: in a nether portal in the overworld without the full set: no chestplate, no leggings, no boots, no sword, no pickaxe, no shield, only 2 of 16 food \(2 of it cooked meat\), no boat/.test(r)), reactions.join(" | "));
      assert.ok(lines.some((l) => /^out_of_portal: .*stepped out of it; not into the Nether without the full set/.test(l)), lines.join(" | "));
      // With the full set the same walk is a trip.
      await netherKit();
      await arena.body.runProgram(`await mc.goTo(${JSON.stringify(opening)}, { range: 0 }); await mc.wait(7000); return mc.observe().dimension;`, { timeoutMs: 30000 });
      await eventually(() => dimension() === "the_nether", "in the Nether", 20000);
      // Home with nothing (a death's case: the kit lost): the arrival portal is not stepped out of by the reflex.
      await arena.cmd("clear {bot}");
      await eventually(() => arena.bot.inventory.items().length === 0 && !arena.bot.inventory.slots[5], "the kit gone");
      const back = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
      assert.equal(back.status, "ok", JSON.stringify(back.error));
      assert.equal(dimension(), "overworld");
      const after = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      assert.equal(after.filter((l) => l.startsWith("out_of_portal")).length, 1, after.join(" | "));
    } finally {
      arena.bot.removeListener("reaction_start" as never, onStart as never);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
  });

  test("11s: the full set with an iron helmet and no gold at all goes into the Nether (the golden helmet is out of the gate), the iron helmet still worn there", async () => {
    const opening = await buildFrame();
    for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
      await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
    }
    for (const [item, n] of [["stone_sword", 1], ["wooden_pickaxe", 1], ["shield", 1], ["bread", 32], ["oak_boat", 1], ["flint_and_steel", 1]] as Array<[string, number]>) await give(item, n);
    await eventually(() => arena.bot.inventory.slots[5]?.name === "iron_helmet" && arena.bot.inventory.slots[8]?.name === "iron_boots", "the armour worn");
    assert.ok(!arena.bot.inventory.items().some((i) => i.name.startsWith("gold")), "no gold carried");
    const ctx = arena.body.context(new AbortController().signal);
    await useOn(ctx, "flint_and_steel", opening);
    const trip = await enterPortal(ctx);
    assert.equal(dimension(), "the_nether");
    assert.equal(trip.to.dimension, "the_nether");
    assert.equal(arena.bot.inventory.slots[5]?.name, "iron_helmet");
    const home = await enterPortal(ctx);
    assert.equal(home.to.dimension, "overworld");
  });

  test("without a portal nearby it says how to build one", async () => {
    await assert.rejects(enterPortal(arena.body.context(new AbortController().signal)), (e: unknown) => e instanceof ActionError && e.code === "not_found" && /obsidian frame/.test(e.message));
  });
});

describe("armour", () => {
  test("wears the best piece for every slot, and one golden piece when asked", async () => {
    for (const item of ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots", "golden_helmet", "leather_boots"]) await give(item);
    const ctx = arena.body.context(new AbortController().signal);
    const worn = await wearArmor(ctx);
    assert.deepEqual(worn.worn, { head: "iron_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" });
    assert.equal(worn.changed.length, 4);
    await eventually(() => observe(arena.bot).armor.chest === "iron_chestplate", "the observation shows the armour");

    const pig = arena.at(3, 0, 0);
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, its kind's stance (hostile, neutral with gold) is the test, not its hand).
    await summonArmed(arena.cmd, `execute in minecraft:overworld run summon minecraft:piglin ${pig.x} ${pig.y} ${pig.z} {NoAI:1b,IsImmuneToZombification:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "piglin" }).length === 1, "the piglin");
    assert.equal(nearbyEntities(arena.bot, { name: "piglin" })[0].kind, "hostile", "without gold a piglin attacks");

    const gold = await wearArmor(ctx, { gold: true });
    assert.equal(gold.worn.head, "golden_helmet");
    assert.deepEqual(gold.changed, ["golden_helmet"]);
    await eventually(() => observe(arena.bot).armor.head === "golden_helmet", "the golden helmet on");
    assert.equal(nearbyEntities(arena.bot, { name: "piglin" })[0].kind, "neutral", "with gold it leaves the bot alone");
  });
});

describe("the lava-safe pathfinder", () => {
  /** A lava channel in the floor at x 2..4, across the arena except for a stone crossing at z 10..12 when `gap`. */
  async function channel(gap: boolean): Promise<void> {
    await fill(arena.at(2, -1, -12), arena.at(4, -1, gap ? 9 : 12), "lava");
    await eventually(() => nameAt(arena.at(3, -1, 0)) === "lava" && nameAt(arena.at(3, -1, gap ? 9 : 12)) === "lava", "the lava channel");
  }

  test("walks around a lava channel instead of bridging it, although it carries blocks", async () => {
    await channel(true);
    await give("cobblestone", 64);
    const samples: Vec3Like[] = [];
    const sampler = setInterval(() => samples.push(arena.bot.entity.position.clone()), 50);
    try {
      await goTo(arena.body.context(new AbortController().signal), arena.at(8, 0, 0), { range: 1, timeoutMs: 60000 });
    } finally {
      clearInterval(sampler);
    }
    const overLava = samples.filter((p) => p.x >= arena.origin.x + 2 && p.x < arena.origin.x + 5 && p.z < arena.origin.z + 10);
    assert.equal(overLava.length, 0, `crossed above the lava at ${JSON.stringify(overLava[0])}`);
    assert.equal(inventoryCount(arena.bot, "cobblestone"), 64, "placed no blocks");
  });

  // 11t, the owner's rule (2026-11-27: "'not reachable' does not exist in Minecraft ... are bridges over lava forbidden?";
  // the standing rule of 10j: never unreachable unless vanilla forbids the way): a calm walk with no way round bridges the
  // channel and walks over it (walkLegs.ts: the goal within 32 is its own leg, and the leg's plan with lava bridges comes
  // before the straight built leg). That plan's bridge stands a block above the lava at least (5q, nav.ts bridgeableCell),
  // so over lava at the floor's level it steps a block up on the shore and lays three blocks over the channel's cells; the
  // straight built leg, had the plan none, would put its blocks into them. Until 11t this test said "unreachable, not a
  // bridge".
  test("with no way around, a calm walk bridges the lava channel (three blocks along one row) and gets there", async () => {
    await channel(false);
    await give("cobblestone", 64);
    let burned = false;
    const onTick = (): void => {
      if ((arena.bot.entity as unknown as { isInLava?: boolean }).isInLava) burned = true;
    };
    // The walk's legs and bridges, for the assertions' messages.
    const said: string[] = [];
    const onSaid = (what: string): void => {
      said.push(what.slice(0, 200));
    };
    arena.bot.on("physicsTick", onTick);
    arena.bot.on("walk_leg" as never, onSaid as never);
    arena.bot.on("lava_bridge" as never, onSaid as never);
    try {
      await goTo(arena.body.context(new AbortController().signal), arena.at(8, 0, 0), { range: 1, timeoutMs: 60000 });
    } finally {
      arena.bot.removeListener("physicsTick", onTick);
      arena.bot.removeListener("walk_leg" as never, onSaid as never);
      arena.bot.removeListener("lava_bridge" as never, onSaid as never);
    }
    console.log(`11t channel: ${said.join(" / ")}`);
    assert.ok(arena.bot.entity.position.x >= arena.origin.x + 7, `across: at x ${arena.bot.entity.position.x - arena.origin.x}`);
    assert.equal(burned, false, "never in the lava");
    const placed = 64 - inventoryCount(arena.bot, "cobblestone");
    assert.ok(placed >= 3 && placed <= 6, `the channel's cells filled: ${placed} placed`);
    // The channel bridged along one row: a bridge a block over its cells (y 0: the plan with lava bridges, a step up at the
    // shore, then three blocks over the lava, the lava left as it was; the server runs of 9e91cdf and eafe7e9), or its cells
    // filled (y -1: the straight built leg).
    const rows = Array.from({ length: 25 }, (_, i) => i - 12).filter((dz) => [-1, 0].some((dy) => [2, 3, 4].every((dx) => nameAt(arena.at(dx, dy, dz)) === "cobblestone")));
    const where = [-1, 0].map((dy) => `y${dy}: ` + Array.from({ length: 7 }, (_, i) => i - 3).map((dz) => [1, 2, 3, 4, 5].map((dx) => (nameAt(arena.at(dx, dy, dz)) ?? "?").slice(0, 4)).join(",")).join(" | ")).join("; ");
    assert.ok(rows.length >= 1, `the channel bridged along one row (its cells filled, or a block over each): ${where}`);
  });
});

describe("fighting", () => {
  test("never builds towards a mob out of reach: no tower, no bridge, it waits on the ground", async () => {
    await give("iron_sword");
    await give("cobblestone", 64);
    // Five up: out of reach even from right below (eyes at 1.6, reach 3).
    const spot = arena.at(3, 5, 0);
    await arena.cmd(`execute in minecraft:overworld run summon minecraft:zombie ${spot.x} ${spot.y} ${spot.z} {NoAI:1b,NoGravity:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the floating zombie");
    const [zombie] = nearbyEntities(arena.bot, { name: "zombie" });
    const started = Date.now();
    await assert.rejects(attack(arena.body.context(new AbortController().signal), zombie.id, { timeoutMs: 30000 }), (e: unknown) => e instanceof ActionError && e.code === "unreachable");
    assert.ok(Date.now() - started < 15000, `gave up after ${Date.now() - started} ms, not at the time limit`);
    assert.equal(inventoryCount(arena.bot, "cobblestone"), 64, "placed no blocks");
    assert.ok(arena.bot.entity.position.y < arena.origin.y + 0.5, `still on the floor: y ${arena.bot.entity.position.y}`);
  });
});

describe("Nether reflexes", () => {
  test("a zombified piglin next to an armed bot is left alone until it attacks", async () => {
    await give("iron_sword");
    const spot = arena.at(2, 0, 0);
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, it is left alone by its kind (neutral) until it attacks; its hand plays no part).
    await summonArmed(arena.cmd, `execute in minecraft:overworld run summon minecraft:zombified_piglin ${spot.x} ${spot.y} ${spot.z} {NoAI:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombified_piglin" }).length === 1, "the zombified piglin");
    assert.equal(nearbyEntities(arena.bot, { name: "zombified_piglin" })[0].kind, "neutral");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await sleep(3000);
    const early = arena.body.events.since(cursor).filter((e) => e.type === "reflex" && e.name === "defend");
    assert.equal(early.length, 0, `attacked a neutral mob: ${JSON.stringify(early)}`);
    assert.equal(nearbyEntities(arena.bot, { name: "zombified_piglin" }).length, 1, "still alive");

    // It hits the bot: from now on it is fought.
    // "nearest" from where the command runs: the arena, not the world spawn, where portals spawn zombified piglins of their own.
    await arena.cmd(`execute in minecraft:overworld positioned ${spot.x} ${spot.y} ${spot.z} run damage {bot} 2 minecraft:mob_attack by @e[type=minecraft:zombified_piglin,limit=1,sort=nearest,distance=..8]`);
    await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "defend"), "the defend reflex", 20000);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombified_piglin" }).length === 0, "the zombified piglin killed", 20000);
  });

  test("shot at by a blaze from afar, the bot takes cover behind a wall instead of chasing it", async () => {
    await give("iron_sword");
    for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
      await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
    }
    // A wall west of the bot, the blaze far to the east: behind the wall is out of its sight.
    await fill(arena.at(-2, 0, -2), arena.at(-2, 3, 2), "stone");
    const spot = arena.at(11, 3, 0);
    await arena.cmd(`execute in minecraft:overworld run summon minecraft:blaze ${spot.x} ${spot.y} ${spot.z}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "blaze" }).length === 1, "the blaze");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    // A take_cover that a fire at the feet broke off (the out_of_fire reflex first, as it should since
    // 5i counts fire the body touches from the next cell) is no answer either way: the next one is.
    const reaction = () => arena.body.events.since(cursor).find((e) => e.type === "reflex" && (e.name === "take_cover" || e.name === "defend") && !/stopped: standing in fire/.test(e.detail));
    await eventually(() => reaction() !== undefined, "a reaction to the blaze", 45000);
    const first = reaction();
    if (!first || first.type !== "reflex") return assert.fail("no reflex");
    if (first.name === "defend") {
      // The blaze came within 8 blocks first: then it is fought like any mob, but never chased from afar.
      assert.match(first.detail, /blaze/);
      assert.doesNotMatch(first.detail, /from \d+(\.\d+)? blocks/, `chased from afar: ${first.detail}`);
      return;
    }
    assert.match(first.detail, /shot at by blaze .*out of its sight/, first.detail);
    assert.ok(arena.bot.entity.position.x < arena.origin.x - 2, `behind the wall: x ${arena.bot.entity.position.x}`);
  });

  test("a fight that is being lost is broken off for a flight", async () => {
    await give("wooden_sword");
    const spot = arena.at(2, 0, 0);
    await arena.cmd(`execute in minecraft:overworld run summon minecraft:zombie ${spot.x} ${spot.y} ${spot.z} {NoAI:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => arena.body.activity.fighting, "the defend reflex fighting", 8000);
    await arena.cmd("damage {bot} 14 minecraft:generic");
    await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "flee"), "a flight after the fight was broken off", 15000);
    // Only the fight and the flight matter here (a hit from the test before can add a take_cover).
    const reflexes = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && (e.name === "defend" || e.name === "flee") ? [e.name] : []));
    assert.deepEqual(reflexes.slice(0, 2), ["defend", "flee"], JSON.stringify(arena.body.events.since(cursor)));
    assert.ok(nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie was not fought to the end");
  });

  test("withering, the bot runs from a fight it would take at full health", async () => {
    await give("iron_sword");
    await arena.cmd("effect give {bot} minecraft:wither 20 0");
    await arena.cmd("damage {bot} 9 minecraft:generic");
    await eventually(() => arena.bot.health <= 11.5 && arena.bot.health > 8, `health 11 (now ${arena.bot.health})`);
    const spot = arena.at(2, 0, 0);
    await arena.cmd(`execute in minecraft:overworld run summon minecraft:zombie ${spot.x} ${spot.y} ${spot.z} {NoAI:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && (e.name === "flee" || e.name === "defend")), "a reflex", 15000);
    const first = arena.body.events.since(cursor).find((e) => e.type === "reflex");
    assert.ok(first && first.type === "reflex" && first.name === "flee", JSON.stringify(first));
  });

  test("standing in fire, the bot steps out of it", async () => {
    await setBlock(arena.at(0, -1, 0), "netherrack");
    await setBlock(arena.at(0, 0, 0), "fire");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "out_of_fire"), "the out_of_fire reflex", 8000);
    const feet = arena.bot.entity.position.floored();
    assert.notEqual(nameAt(feet), "fire");
  });
});
