// The book of items worth picking up, and which of them the gather reflex walks to (5l).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Bot } from "mineflayer";
import { ALWAYS_WORTH, DESPAWN_MS, GATHER_AGE_MS, GATHER_WAY, cheapWay, gatherPlan, goalItems, groundItems, groundLine, lootOnGround, wantItems, watchLoot, type Loot } from "./loot";

/** A bot with item entities: id, item name, count, position. */
function fakeBot() {
  const emitter = new EventEmitter();
  const entities: Record<number, unknown> = {};
  const bot = Object.assign(emitter, {
    entity: { position: new Vec3(0, 64, 0) },
    entities,
    game: { dimension: "minecraft:the_nether" }
  }) as unknown as Bot;
  const drop = (id: number, name: string, count: number, at: Vec3): void => {
    const entity = { id, name: "item", position: at, getDroppedItem: () => ({ name, count }) };
    entities[id] = entity;
    emitter.emit("entitySpawn", entity);
  };
  const gone = (id: number): void => {
    const entity = entities[id];
    delete entities[id];
    emitter.emit("entityGone", entity);
  };
  return { bot, drop, gone, emitter, entities };
}

test("the book: rods, pearls and the goal's items lying in sight are kept with when they were first seen; a picked-up one goes, one gone far out of sight is remembered until its despawn (5l)", () => {
  const { bot, drop, gone, emitter, entities } = fakeBot();
  watchLoot(bot);
  wantItems(bot, ["minecraft:gold_ingot"]);
  drop(1, "blaze_rod", 1, new Vec3(3, 64, 0));
  drop(2, "netherrack", 5, new Vec3(1, 64, 0));
  drop(3, "gold_ingot", 2, new Vec3(0, 64, 6));
  drop(4, "ender_pearl", 1, new Vec3(50, 64, 0));
  const seen = lootOnGround(bot);
  assert.deepEqual(seen.map((l) => [l.name, l.count, l.goal]).sort(), [["blaze_rod", 1, false], ["ender_pearl", 1, false], ["gold_ingot", 2, true]], "not the netherrack");
  assert.ok(ALWAYS_WORTH.has("blaze_rod") && ALWAYS_WORTH.has("ender_pearl"));
  // Picked up: gone from the book.
  emitter.emit("playerCollect", bot.entity, entities[1]);
  gone(1);
  // Out of the client's range (beyond 40): remembered, with where it was.
  gone(4);
  const after = lootOnGround(bot);
  assert.deepEqual(after.map((l) => l.name).sort(), ["ender_pearl", "gold_ingot"]);
  assert.equal(after.find((l) => l.name === "ender_pearl")?.remembered, true);
  // Remembered ones are named in the observation, not walked to; after the despawn not even named.
  assert.deepEqual(gatherPlan(after, bot.entity.position, Date.now()).map((l) => l.name), ["gold_ingot"]);
  assert.match(groundLine(groundItems(bot)), /^ON THE GROUND, worth picking up: gold_ingot x2 at \(0, 64, 6\) 6 blocks away, seen 0 s ago \(gone within 5:00\); ender_pearl x1 at \(50, 64, 0\) 50 blocks away, seen 0 s ago \(gone within 5:00\), out of sight now\./);
  assert.deepEqual(lootOnGround(bot, Date.now() + DESPAWN_MS).map((l) => l.name), ["gold_ingot"], "the remembered pearl despawned");
  // An item gone near the bot (burnt, merged): not remembered.
  drop(5, "blaze_rod", 1, new Vec3(2, 64, 2));
  gone(5);
  assert.ok(!lootOnGround(bot).some((l) => l.id === 5));
});

test("which are walked to: near and recent enough by their kind, the goal's with more slack, nearest first, none just failed (5l)", () => {
  const now = 1_000_000;
  const at = (x: number, z: number) => ({ x, y: 64, z });
  const loot = (id: number, name: string, x: number, z: number, ageMs: number, goal = false): Loot => ({ id, name, count: 1, position: at(x, z), dimension: "the_nether", seenAt: now - ageMs, goal });
  const items = [
    loot(1, "blaze_rod", 10, 0, 30_000),
    loot(2, "ender_pearl", 0, 5, 30_000),
    loot(3, "diamond", 28, 0, 30_000),
    loot(4, "blaze_rod", 28, 0, 30_000, true),
    loot(5, "emerald", 3, 0, GATHER_AGE_MS.worth + 1000),
    loot(6, "blaze_rod", 3, 3, GATHER_AGE_MS.worth + 1000, true),
    loot(7, "blaze_rod", 2, 0, GATHER_AGE_MS.goal + 1000, true),
    loot(8, "blaze_rod", 40, 0, 1000, true)
  ];
  assert.deepEqual([GATHER_WAY.worth, GATHER_WAY.goal], [24, 32]);
  assert.deepEqual([GATHER_AGE_MS.worth, GATHER_AGE_MS.goal], [180_000, 240_000]);
  assert.deepEqual(
    gatherPlan(items, at(0, 0), now).map((l) => l.id),
    [6, 2, 1, 4],
    "the pearl at 5, the rod at 10; the goal's rod at 28 but not the diamond there; the goal's rod at 3.5 min, not the emerald; none past 4 min nor at 40"
  );
  assert.deepEqual(gatherPlan(items, at(0, 0), now, new Map([[2, now - 1000]])).map((l) => l.id), [6, 1, 4], "one a walk just failed to get");
  assert.deepEqual(gatherPlan(items, at(0, 0), now, new Map([[2, now - 61_000]])).map((l) => l.id), [6, 2, 1, 4], "tried again after a minute");
  // The way: its length within the kind's bound and no costly digging or building on it.
  assert.ok(cheapWay(20, 26, false));
  assert.ok(!cheapWay(26, 30, false) && cheapWay(26, 30, true), "26 blocks: the goal's only");
  assert.ok(!cheapWay(10, 40, true), "a way of 10 that digs or builds a lot (cost 40)");
});

test("the goal's items from a success condition: an inventory count, in all or any too; not a wildcard (5l)", () => {
  assert.deepEqual(goalItems({ type: "inventory", item: "blaze_rod", min: 7 }), ["blaze_rod"]);
  assert.deepEqual(goalItems({ type: "all", of: [{ type: "inventory", item: "minecraft:ender_pearl", min: 12 }, { type: "dimension", name: "the_nether" }] }), ["ender_pearl"]);
  assert.deepEqual(goalItems({ type: "inventory", item: "*_log", min: 4 }), []);
  assert.deepEqual(goalItems({ type: "dimension", name: "the_end" }), []);
});

test("what the bot throws out itself (a gift) is not gathered back (5l)", async () => {
  const { bot, drop } = fakeBot();
  (bot as unknown as { toss: () => Promise<void> }).toss = async () => undefined;
  watchLoot(bot);
  await (bot as unknown as { toss: () => Promise<void> }).toss();
  drop(9, "ender_pearl", 2, new Vec3(1, 65, 0));
  drop(10, "blaze_rod", 1, new Vec3(12, 64, 0));
  assert.deepEqual(lootOnGround(bot).map((l) => l.id), [10], "the pearls it threw by itself are not loot; a rod 12 off is");
});

test("what the bot dropped dying is not gathered by the body: the death watch judges it (5l: a death by a fortress counts as lost)", () => {
  const { bot, drop, emitter } = fakeBot();
  watchLoot(bot);
  emitter.emit("death");
  drop(20, "blaze_rod", 3, new Vec3(0.5, 64, 1));
  (bot as unknown as { entity: { position: Vec3 } }).entity.position = new Vec3(100, 70, 100);
  drop(21, "blaze_rod", 1, new Vec3(101, 70, 100));
  assert.deepEqual(lootOnGround(bot).map((l) => l.id), [21], "the rods at the death spot are not loot; one by the respawn is");
});
