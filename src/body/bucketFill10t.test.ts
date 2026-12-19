// Round 10t (docs/phases/10t.md), without a server: the water bucket kept full. When the body fills an empty bucket
// (bucketFill.ts judgeBucketFill: between programs, cutting a walk or a wait, never the cast or the model's own bucket
// work, not in the Nether (11f: in the End only the clutch's own water), not in danger, not with no source in sight, not with a water or a lava bucket
// carried); the stand's reach; the water the bot poured itself left alone (use.ts); and 7p's quiet moment leaving an
// empty bucket alone to it (earlyGear.ts gearViewOf).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { FILL_SIGHT, OWN_BUCKET_PROGRAM, bucketsOf, fillWouldDrop, judgeBucketFill, reachesWater, type BucketFillWatch } from "./bucketFill";
import { earlyGearPlan, gearViewOf } from "./earlyGear";
import { OWN_POUR_KEEP_MS, notePoured, pouredLately } from "./use";

const WATER = { x: 108, y: 63, z: 0 };

/** Between programs, calm, one empty bucket, still water in sight 8 off: the fill's case. */
function watch(over: Partial<BucketFillWatch> = {}): BucketFillWatch & { asked: string[] } {
  const asked: string[] = [];
  return {
    dimension: "overworld",
    buckets: { empty: 1, water: 0, lava: 0 },
    wouldDrop: false,
    busy: false,
    calls: [],
    ownBucket: false,
    free: true,
    fighting: false,
    now: 1_000_000,
    cutQuietUntil: 0,
    unsafe: () => {
      asked.push("unsafe");
      return null;
    },
    water: () => {
      asked.push("water");
      return { at: WATER, distance: 8.2 };
    },
    ...over,
    asked
  };
}

test("10t: an empty bucket alone, water in sight 8 off, calm, between programs: filled there", () => {
  const call = judgeBucketFill(watch());
  assert.ok(call);
  assert.equal(call.cut, false);
  assert.deepEqual(call.at, WATER);
  assert.match(call.why, /an empty bucket carried, no water bucket: still water in sight at \(108, 63, 0\), 8 blocks away$/);
  // Two empty (the model's second made before the first was filled, z10f-s3): one filled, the other the cast's for the lava.
  assert.ok(judgeBucketFill(watch({ buckets: { empty: 2, water: 0, lava: 0 } })));
});

test("10t: a water bucket or a lava bucket carried: nothing changes (the second bucket stays empty for the lava)", () => {
  assert.equal(judgeBucketFill(watch({ buckets: { empty: 1, water: 1, lava: 0 } })), null, "the cast's second bucket stays empty");
  assert.equal(judgeBucketFill(watch({ buckets: { empty: 0, water: 1, lava: 0 } })), null);
  assert.equal(judgeBucketFill(watch({ buckets: { empty: 1, water: 0, lava: 1 } })), null, "a lava bucket is the model's or the cast's");
  assert.equal(judgeBucketFill(watch({ buckets: { empty: 0, water: 0, lava: 0 } })), null, "no bucket: none is made here");
});

test("10t: not in the Nether; nothing costly asked there. 11f: the End is judged (only the clutch's own water is looked for there, waterInSight)", () => {
  const w = watch({ dimension: "the_nether" });
  assert.equal(judgeBucketFill(w), null);
  assert.deepEqual(w.asked, [], "the_nether: no look for water or danger");
  assert.ok(judgeBucketFill(watch({ dimension: "the_end" })), "the End: the clutch's water left lying");
  assert.equal(judgeBucketFill(watch({ dimension: "the_end", water: () => null })), null, "the End without it: nothing");
});

test("10t: in danger (a hostile near, a hurt, fire): not now; no source in sight: not now", () => {
  const near = watch({ unsafe: () => "zombie 5 blocks away" });
  assert.equal(judgeBucketFill(near), null);
  assert.deepEqual(near.asked, [], "the water is not looked for in danger");
  assert.equal(judgeBucketFill(watch({ unsafe: () => "burning" })), null);
  assert.equal(judgeBucketFill(watch({ water: () => null })), null, "no source in sight");
  assert.equal(judgeBucketFill(watch({ fighting: true })), null, "a fight");
  assert.equal(judgeBucketFill(watch({ free: false })), null, "the body not free (in the air, in water, a dig, the hand held)");
  assert.equal(judgeBucketFill(watch({ wouldDrop: true })), null, "the filled bucket would drop");
});

test("10t: into a program's walk or wait it cuts once; never the cast, the model's own bucket work, a dig or a craft", () => {
  const walk = judgeBucketFill(watch({ busy: true, calls: ["goTo"] }));
  assert.ok(walk);
  assert.equal(walk.cut, true);
  assert.match(walk.why, /cutting into the program's goTo$/);
  assert.ok(judgeBucketFill(watch({ busy: true, calls: ["wait"] }))?.cut);
  assert.ok(judgeBucketFill(watch({ busy: true, calls: ["collect"] }))?.cut);
  // During mc.castPortal: the cast pours water and scoops lava with the buckets through its one call.
  const cast = watch({ busy: true, calls: ["castPortal"] });
  assert.equal(judgeBucketFill(cast), null, "not during the cast");
  assert.deepEqual(cast.asked, []);
  assert.equal(judgeBucketFill(watch({ busy: true, calls: ["useOn"] })), null, "not during a useOn");
  assert.equal(judgeBucketFill(watch({ busy: true, calls: ["goTo"], ownBucket: true })), null, "not a program that names a bucket or the cast");
  for (const calls of [["stripMine"], ["craft"], ["gatherFood"], ["goTo", "castPortal"], []]) assert.equal(judgeBucketFill(watch({ busy: true, calls })), null, calls.join(",") || "between calls");
  assert.equal(judgeBucketFill(watch({ busy: true, calls: ["goTo"], cutQuietUntil: 1_000_001 })), null, "a cut not again within its pause");
});

test("10t: the program's own bucket work, by its code", () => {
  for (const code of ['await mc.useOn("bucket", p)', 'await mc.useOn("water_bucket", p)', "return await mc.castPortal({maxSeconds:480});", 'await mc.goTo(lake); await mc.castPortal()']) assert.ok(OWN_BUCKET_PROGRAM.test(code), code);
  for (const code of ["await mc.goTo({x:1,y:2,z:3})", 'await mc.collect("oak_log", 8)', "await mc.wait(30000)"]) assert.ok(!OWN_BUCKET_PROGRAM.test(code), code);
});

test("10t: the filled bucket would drop only from a stack of two or more with no slot free (castPortal's fillLosesBucket)", () => {
  assert.equal(fillWouldDrop([{ name: "bucket", count: 2 }], 0), true);
  assert.equal(fillWouldDrop([{ name: "bucket", count: 2 }], 1), false);
  assert.equal(fillWouldDrop([{ name: "bucket", count: 1 }, { name: "bucket", count: 1 }], 0), false, "each alone turns in its slot");
});

test("10t: a stand reaches the water's top from beside it or a bank over it, not from its own cell nor 5 off", () => {
  assert.equal(reachesWater({ x: 1, y: 64, z: 0 }, { x: 0, y: 64, z: 0 }), true, "beside it at its level");
  assert.equal(reachesWater({ x: 2, y: 64, z: 0 }, { x: 0, y: 63, z: 0 }), true, "on the bank 2 off, the water one down");
  assert.equal(reachesWater({ x: 1, y: 66, z: 0 }, { x: 0, y: 63, z: 0 }), true, "on a bank 3 over it");
  assert.equal(reachesWater({ x: 0, y: 64, z: 0 }, { x: 0, y: 64, z: 0 }), false, "in it");
  assert.equal(reachesWater({ x: 5, y: 64, z: 0 }, { x: 0, y: 64, z: 0 }), false, "5 off");
  assert.ok(FILL_SIGHT >= 9, "the brief's 8 off from the eyes is in range");
});

test("10t: water the bot poured itself (useOn) is left alone for a while; the latest 64 pours kept", () => {
  const bot = {} as Bot;
  const cell = { x: 4, y: 64, z: -2 };
  assert.equal(pouredLately(bot, cell, 0), false);
  notePoured(bot, cell, 1000);
  assert.equal(pouredLately(bot, cell, 1000 + OWN_POUR_KEEP_MS - 1), true);
  assert.equal(pouredLately(bot, cell, 1000 + OWN_POUR_KEEP_MS), false, "after the keep");
  assert.equal(pouredLately(bot, { x: 4, y: 64, z: -1 }, 1001), false, "another cell");
  for (let i = 0; i < 64; i++) notePoured(bot, { x: 100 + i, y: 64, z: 0 }, 2000);
  assert.equal(pouredLately(bot, cell, 2000), false, "the oldest went past 64");
  assert.equal(pouredLately(bot, { x: 163, y: 64, z: 0 }, 2000), true);
});

/** A bot of slots and a little world: water at `water` (a still source, open over it), stone at y 63 and below, air above. */
function gearBot(items: Array<[string, number]>, water = new Vec3(3, 63, 0), dimension = "overworld"): Bot {
  const slots: unknown[] = new Array(46).fill(null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count, maxDurability: 0, slot: 9 + i }));
  const cell = (name: string, box: string, props: Record<string, unknown> = {}) => ({ name, boundingBox: box, getProperties: () => props });
  return {
    inventory: { slots, inventoryStart: 9, inventoryEnd: 45, items: () => slots.slice(9, 45).filter(Boolean) },
    registry: { blocksByName: { water: { id: 1 }, crafting_table: { id: 2 } } },
    game: { dimension },
    entity: { position: new Vec3(0.5, 64, 0.5), onGround: true },
    findBlock: () => null,
    findBlocks: (o: { matching: number }) => (o.matching === 1 ? [water] : []),
    blockAt: (p: Vec3) => (p.equals(water) ? cell("water", "empty", { level: 0 }) : p.y >= 64 ? cell("air", "empty") : cell("stone", "block"))
  } as unknown as Bot;
}

test("10t: the quiet moment (7p) leaves an empty bucket alone to the fill; a bucket it makes and one beside a lava bucket stay its own", () => {
  const alone = gearViewOf(gearBot([["bucket", 1], ["iron_pickaxe", 1], ["shield", 1]]));
  assert.equal(alone.waterNear, null, "an empty bucket alone: bucketFill.ts's");
  assert.equal(earlyGearPlan(alone).plan?.bucket ?? null, null);
  const besideLava = gearViewOf(gearBot([["bucket", 1], ["lava_bucket", 1], ["iron_pickaxe", 1], ["shield", 1]]));
  assert.deepEqual(besideLava.waterNear, { x: 3, y: 63, z: 0 }, "beside a lava bucket: 7p's as before");
  const make = gearViewOf(gearBot([["iron_ingot", 3], ["iron_pickaxe", 1], ["shield", 1], ["crafting_table", 1]]));
  assert.deepEqual(make.waterNear, { x: 3, y: 63, z: 0 }, "a bucket made now: made and filled in the moment, as before");
  assert.deepEqual(bucketsOf(gearBot([["bucket", 2], ["water_bucket", 1], ["lava_bucket", 1]])), { empty: 2, water: 1, lava: 1 });
});
