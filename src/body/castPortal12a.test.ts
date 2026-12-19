// Round 12a (docs/phases/12a.md), without a server: the bucket-cast portal with one bucket. The owner (2026-11-27):
// "for the portal cast he needs only one water bucket: he places it at the edge for the first obsidian, then the bucket
// is free and can be filled with lava; when he sets the water again at the top of the helper pillar the bucket is free
// again for lava, casts the rest and at the end takes the water back up."
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { AGE_HEARD_EVERY, castBucketLedger, castBucketsMissing, castMissing, helperMayGo, LAVA_SPREAD_TICKS, lavaBeforeTheWater, lavaFromHere, noteLavaFailed, waterBackAtOnce, type CastBuckets } from "./castPortal";
import { kitNeeds } from "./betterSword";

const kit = (water: number, empty = 0, lava = 0): CastBuckets => ({ water, empty, lava });

/** A bot carrying `items` (name, count), no world: castMissing reads the inventory and, when told, nothing else. */
function carrying(items: Array<[string, number]>): Bot {
  return { inventory: { items: () => items.map(([name, count]) => ({ name, count })) } } as unknown as Bot;
}

test("12a: castMissing with one bucket: a water bucket alone is the cast's whole kit of buckets; an empty one with still water in sight too", () => {
  const rest: Array<[string, number]> = [["flint_and_steel", 1], ["cobblestone", 64]];
  assert.deepEqual(castMissing(carrying([["water_bucket", 1], ...rest])), [], "the water bucket alone: nothing missing (z11f-s5's kit)");
  assert.deepEqual(castMissing(carrying([["bucket", 1], ...rest]), { waterNear: true }), [], "an empty bucket and water in sight: the cast fills it itself");
  assert.deepEqual(castMissing(carrying([["water_bucket", 1], ["bucket", 1], ...rest])), [], "the line's two: still whole");
  const dry = castMissing(carrying([["bucket", 1], ...rest]), { waterNear: false });
  assert.equal(dry.length, 1);
  assert.match(dry[0], /^a water_bucket \(the empty bucket filled at still water: none in sight here\)$/);
  const none = castMissing(carrying(rest));
  assert.deepEqual(none, ["a water_bucket (one bucket does the whole cast)"]);
  // Never the line's second bucket.
  for (const inv of [[["water_bucket", 1]], [["bucket", 1]], [["lava_bucket", 1]], []] as Array<Array<[string, number]>>) {
    for (const m of castMissing(carrying([...inv, ...rest]), { waterNear: false })) assert.doesNotMatch(m, /empty bucket \(for the lava\)|two buckets/);
  }
  // The rest of the kit as before.
  assert.deepEqual(castMissing(carrying([["water_bucket", 1]])), ["flint_and_steel", "8 more helper blocks (cobblestone, dirt, netherrack...; 8 wanted)"]);
});

test("12a: castBucketsMissing (pure): water, or empty with water near; a lava bucket alone is no water bucket", () => {
  assert.equal(castBucketsMissing(kit(1), false), null);
  assert.equal(castBucketsMissing(kit(0, 1), true), null);
  assert.match(castBucketsMissing(kit(0, 1), false) ?? "", /none in sight/);
  assert.match(castBucketsMissing(kit(0, 0, 1), true) ?? "", /lava_bucket emptied/);
  assert.match(castBucketsMissing(kit(0), true) ?? "", /one bucket does the whole cast/);
});

test("12a: step 9's lava before the water only with a bucket to spare; the water set aside goes back at once when it took the only bucket", () => {
  // At step 9 with one bucket: it is empty (step 4 poured its lava), and it takes the water up from (1,1,1).
  assert.equal(lavaBeforeTheWater(kit(0, 1), true), false, "one bucket: it takes the water");
  assert.equal(lavaBeforeTheWater(kit(0, 2), true), true, "the line's two: one filled with lava first");
  assert.equal(lavaBeforeTheWater(kit(0, 1, 1), true), false, "lava carried already");
  assert.equal(lavaBeforeTheWater(kit(1, 1), false), true, "a frame come back to with the water carried: the empty one for lava");
  assert.equal(lavaBeforeTheWater(kit(1, 0), false), false, "the water carried and no other bucket");
  assert.equal(waterBackAtOnce(kit(1, 0, 0)), true, "the water took the only bucket");
  assert.equal(waterBackAtOnce(kit(1, 1, 0)), false, "an empty one left for the lava");
  assert.equal(waterBackAtOnce(kit(1, 0, 1)), false);
});

test("12a: the sequence with one water bucket at an edge, a 3-long edge and a room: every fill finds an empty bucket, the bot leaves with its water bucket", () => {
  for (const [site, lava] of [[{ deep: true }, 6], [{}, 8], [{ three: true }, 9], [{ room: true }, 10]] as Array<[Parameters<typeof castBucketLedger>[1], number]>) {
    const { steps, lava: n } = castBucketLedger(kit(1), site);
    assert.equal(n, lava, JSON.stringify(site));
    // Never more than the one bucket, in any state.
    for (const s of steps) assert.equal(s.buckets.water + s.buckets.empty + s.buckets.lava, 1, s.step);
    // The water first: step 2 frees the bucket for the lava.
    assert.equal(steps[0].act, "pour water");
    assert.deepEqual(steps[0].buckets, kit(0, 1));
    // Step 9: the water taken up from where it stands (a source at (1,1,1)) and set at (0,1,4): free again.
    const up = steps.findIndex((s) => s.step === "9 the water up from (1,1,1)");
    assert.ok(up > 0 && steps[up + 1].step === "9 the water into (0,1,4)", "taken up, then set");
    assert.deepEqual(steps[up - 1].buckets, kit(0, 1), "the bucket empty when it takes the water");
    assert.deepEqual(steps[up + 1].buckets, kit(0, 1));
    assert.equal(steps.some((s) => s.step === "9 lava before the water runs"), false, "one bucket: no lava before the water");
    // The end: the water back up, the bucket full of water as it came.
    assert.deepEqual(steps[steps.length - 1], { step: "11 the water back from (0,1,4)", act: "take water", buckets: kit(1) });
  }
});

test("12a: the room's row: lava only at its two ends, each as the scheme turns it (the middle two were the helper's and the water's)", () => {
  const room = castBucketLedger(kit(1), { room: true }).steps.map((s) => `${s.step}: ${s.act}`);
  assert.deepEqual(room.slice(0, 5), ["2 water into (1,1,1): pour water", "2 the room's (1,0,1): fill lava", "2 the room's (1,0,1): pour lava", "3 the room's (1,3,1): fill lava", "3 the room's (1,3,1): pour lava"]);
  const three = castBucketLedger(kit(1), { three: true }).steps.map((s) => s.step);
  assert.deepEqual(three.slice(0, 3), ["2 water into (1,1,1)", "3 the edge made 4 long", "3 the edge made 4 long"], "the 3-long edge made 4 after the water, the helper still between");
});

test("12a: two buckets (the line's kit) still do: the second one filled with lava before step 9's water runs, one less fetch after it", () => {
  const one = castBucketLedger(kit(1), {});
  const two = castBucketLedger(kit(1, 1), {});
  assert.equal(two.lava, one.lava);
  assert.ok(two.steps.some((s) => s.step === "9 lava before the water runs"));
  const after = (l: typeof one): number => l.steps.slice(l.steps.findIndex((s) => s.step === "9 the water into (0,1,4)")).filter((s) => s.act === "fill lava").length;
  assert.equal(after(one), 6);
  assert.equal(after(two), 5);
  assert.deepEqual(two.steps[two.steps.length - 1].buckets, kit(1, 1));
  // No bucket at all: the first step finds none.
  assert.throws(() => castBucketLedger(kit(0), {}), /2 water into \(1,1,1\): no water bucket/);
});

test("12a: the row's end poured after step 2 has its first spread before the helper goes (server 7: the helper's cell cobblestone again, (1,3,1) lava)", () => {
  assert.equal(LAVA_SPREAD_TICKS, 30, "lava's spread delay in the overworld");
  assert.equal(AGE_HEARD_EVERY, 20, "the server sends the world's age once a second");
  assert.equal(helperMayGo(0), false);
  assert.equal(helperMayGo(LAVA_SPREAD_TICKS), false, "30 heard: the pour may lie 19 before the age heard then");
  assert.equal(helperMayGo(49), false);
  assert.equal(helperMayGo(50), true);
  // Every pour tick, every reading of the age after it, every later reading: whenever the helper may go by the ages heard,
  // more than the lava's 30 ticks have gone by since the pour (its first spread has run), and the dig comes after that.
  const heard = (t: number): number => Math.floor(t / AGE_HEARD_EVERY) * AGE_HEARD_EVERY;
  for (let pour = 0; pour < 60; pour++) {
    for (let read = pour; read <= pour + 15; read++) {
      for (let now = read; now <= read + 120; now++) {
        if (helperMayGo(heard(now) - heard(read))) assert.ok(now - pour > LAVA_SPREAD_TICKS, `poured at ${pour}, read at ${read}, now ${now}`);
      }
    }
  }
  // And it does go: at most about 70 ticks (3.5 s) after the pour.
  for (let pour = 0; pour < 60; pour++) {
    let now = pour;
    while (!helperMayGo(heard(now) - heard(pour))) now++;
    assert.ok(now - pour <= LAVA_SPREAD_TICKS + 2 * AGE_HEARD_EVERY, `poured at ${pour}: may go at ${now}`);
  }
});

test("12a: a fill that changed nothing counts against its cell: twice, and the next cell in reach is filled (castCave9c.itest 10)", () => {
  // Nearest first, as fetchLava sorts them: (1,8,1) by the stand, then (1,9,1), the cell the stand was dug out for.
  const cells = ["(1,8,1)", "(1,9,1)", "(1,6,1)"];
  const failed = new Map<string, number>();
  const all = (): boolean => true;
  assert.equal(lavaFromHere(cells, failed, all), "(1,8,1)");
  noteLavaFailed(failed, "(1,8,1)");
  assert.equal(lavaFromHere(cells, failed, all), "(1,8,1)", "once: tried again");
  noteLavaFailed(failed, "(1,8,1)");
  assert.equal(lavaFromHere(cells, failed, all), "(1,9,1)", "twice: the next, not eight tries at the same cell");
  assert.equal(lavaFromHere(cells, failed, (p) => p !== "(1,9,1)"), "(1,6,1)", "in reach only");
  for (const c of ["(1,9,1)", "(1,9,1)", "(1,6,1)", "(1,6,1)"]) noteLavaFailed(failed, c);
  assert.equal(lavaFromHere(cells, failed, all), undefined, "none left from here: a stand is looked for");
  assert.deepEqual([...failed.entries()], [["(1,8,1)", 2], ["(1,9,1)", 2], ["(1,6,1)", 2]]);
});

test("12a: the kit's iron keeps one bucket, not two (betterSword's kitNeeds)", () => {
  const worn = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 3, flint_and_steel: 1, iron_pickaxe: 1 };
  assert.equal(kitNeeds({ ...worn, water_bucket: 1 }).iron, 0);
  assert.equal(kitNeeds(worn).iron, 3);
});
