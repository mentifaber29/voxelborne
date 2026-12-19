// Round 20d without a server (docs/phases/20d.md): the owner's formula of 2026-12-04 (helmetAhead.ts), the golden helmet
// replaced in time by its uses left against the Nether time still expected, with z20g-s8's numbers (the trace of main
// 58b554ce, server 8) and the contrasts the owner named: at the portal at the end, a fresh helmet, a long visit ahead.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import {
  GOLDEN_HELMET_USES,
  MIN_PER_PEARL,
  RENEW_AHEAD_MIN,
  RENEW_LEAST_MIN,
  WALK_PER_MIN,
  WEAR_PER_MIN,
  forgetHelmetAhead,
  helmetAheadKnobs,
  helmetAheadNow,
  helmetAheadOf,
  restMinutesOf,
  wearRateOf
} from "./helmetAhead";
import { GOLD_AIM, nuggetRoomOf, renewStep, renewStepWords } from "./netherGold";
import { keepNetherPortal, resetWarpedForest } from "./warpedForest";

/** z20g-s8's visit: its portal at (496, 68, -1002), the helmet made of the Nether's nuggets at 101.59 (77 uses). */
const PORTAL = { x: 496, y: 68, z: -1002 };
const way = (x: number, z: number): number => Math.hypot(PORTAL.x + 0.5 - x, PORTAL.z + 0.5 - z);
/** The equipment record's share (two places) to uses: 0.01 is 1 use of 77, 0.17 is 13, 0.21 is 16. */
const uses = (share: number): number => Math.round(share * GOLDEN_HELMET_USES);

const knobsWere = { ...helmetAheadKnobs };
afterEach(() => Object.assign(helmetAheadKnobs, knobsWere));

test("20d: z20g-s8 at 193.6 (1 % left, 7 rods, 5 pearls, 1,002 blocks from the portal) was long due", () => {
  // The run's own wear: 76 uses from 101.59 to 193.59 (0.83 a minute).
  const rate = (GOLDEN_HELMET_USES - 1) / (193.59 - 101.59);
  const a = helmetAheadOf({ worn: uses(0.01), spares: 0, rate, rods: 7, pearls: 5, way: way(1238.5, -1675.5) });
  assert.equal(a.due, true, a.why);
  assert.equal(a.rodsShort, 0);
  assert.equal(a.pearlsShort, 9);
  // 9 pearls at 5.3 and 1,002 blocks at 64 a minute: about 63 minutes still in the Nether, some 52 uses, 1 carried.
  assert.ok(a.restMin > 60 && a.restMin < 66, String(a.restMin));
  assert.ok(a.needUses > 50, String(a.needUses));
  assert.equal(a.haveUses, 1);
  // What it really had: the helmet broke 0.64 min later (194.23); the bot was still in the Nether at its death 11.8 min
  // later (205.44), 3 pearls short and 950 blocks from the portal: more than the 1 use would carry, as the formula says.
  assert.ok(a.lifeMin < 194.23 - 193.59 + 1);
  assert.ok(a.restMin > 205.44 - 193.59);
});

test("20d: in z20g-s8 the formula comes due at 170.83 (13 uses), 23.4 min before the break; at 170.74 (16) not yet", () => {
  // The own wear read from 101.59: 64 uses in 69.24 min at 170.83 (0.92 a minute), over WEAR_PER_MIN.
  const at83 = helmetAheadOf({ worn: uses(0.17), spares: 0, rate: (GOLDEN_HELMET_USES - uses(0.17)) / (170.83 - 101.59), rods: 7, pearls: 2, way: way(1190.5, -1710.5) });
  assert.equal(at83.due, true, at83.why);
  assert.ok(at83.lifeMin <= RENEW_AHEAD_MIN);
  assert.equal(at83.pearlsShort, 12);
  assert.ok(at83.restMin > 75, String(at83.restMin));
  const at74 = helmetAheadOf({ worn: uses(0.21), spares: 0, rate: (GOLDEN_HELMET_USES - uses(0.21)) / (170.74 - 101.59), rods: 7, pearls: 2, way: way(1189.5, -1710.5) });
  assert.equal(at74.due, false, at74.why);
  assert.match(at74.why, /a new one from 15 min/);
});

test("20d: at the portal at the end (all done) the old one goes out with the bot, however worn", () => {
  const a = helmetAheadOf({ worn: 1, spares: 0, rate: 0.9, rods: 7, pearls: 14, way: 6 });
  assert.equal(a.due, false);
  assert.ok(a.restMin <= RENEW_LEAST_MIN);
  assert.match(a.why, /out with this one/);
  // Still all done, the way back up to RENEW_LEAST_MIN's walk: out; past it the way back counts as Nether time.
  assert.equal(helmetAheadOf({ worn: 1, spares: 0, rate: 0.9, rods: 7, pearls: 14, way: RENEW_LEAST_MIN * WALK_PER_MIN - 10 }).due, false);
  const far = helmetAheadOf({ worn: 5, spares: 0, rate: 0.8, rods: 7, pearls: 14, way: 1000 });
  assert.equal(far.due, true, far.why);
  assert.equal(far.pearlsShort, 0);
});

test("20d: a fresh helmet at the visit's start does not last the whole visit, but is not replaced before its last 15 minutes", () => {
  const a = helmetAheadOf({ worn: GOLDEN_HELMET_USES, spares: 0, rate: WEAR_PER_MIN, rods: 0, pearls: 0, way: 0 });
  assert.ok(a.needUses > GOLDEN_HELMET_USES, String(a.needUses));
  assert.equal(a.due, false);
  assert.ok(a.lifeMin > RENEW_AHEAD_MIN);
});

test("20d: a long visit ahead: the helmet is begun anew once its wear left is RENEW_AHEAD_MIN or less", () => {
  const s = { spares: 0, rate: WEAR_PER_MIN, rods: 0, pearls: 0, way: 40 };
  assert.equal(helmetAheadOf({ ...s, worn: 30 }).due, false);
  assert.equal(helmetAheadOf({ ...s, worn: 13 }).due, false);
  assert.equal(helmetAheadOf({ ...s, worn: 12 }).due, true);
  // A faster own wear brings it sooner (0.92 a minute: 13 uses are 14 minutes).
  assert.equal(helmetAheadOf({ ...s, worn: 13, rate: 0.92 }).due, true);
  // A slower own wear than the runs' median does not put it off: the median is the least.
  assert.equal(helmetAheadOf({ ...s, worn: 12, rate: 0.3 }).due, true);
});

test("20d: a spare carried counts: with it the uses last, and the body puts it on when the worn one breaks", () => {
  const a = helmetAheadOf({ worn: 2, spares: GOLDEN_HELMET_USES, rate: 0.82, rods: 7, pearls: 5, way: 1002 });
  assert.equal(a.due, false, a.why);
  // The worn-out one carried after a renewal adds its few uses, not a helmet's.
  assert.equal(helmetAheadOf({ worn: 10, spares: 12, rate: 0.82, rods: 7, pearls: 5, way: 1002 }).due, true);
});

test("20d: the pace: rods and pearls short at the measured minutes, pearls only while under the 14 (pearl1; 12 before), no portal known: no way", () => {
  assert.equal(restMinutesOf(0, 1, 0), MIN_PER_PEARL);
  assert.equal(restMinutesOf(0, 0, WALK_PER_MIN), 1);
  assert.equal(helmetAheadOf({ worn: 10, spares: 0, rate: 0.8, rods: 7, pearls: 14, way: null }).restMin, 0);
  assert.equal(helmetAheadOf({ worn: 10, spares: 0, rate: 0.8, rods: 7, pearls: 12, way: null }).pearlsShort, 2);
  assert.equal(helmetAheadOf({ worn: 10, spares: 0, rate: 0.8, rods: 7, pearls: 11, way: null }).pearlsShort, 3);
  assert.equal(helmetAheadOf({ worn: 10, spares: 0, rate: 0.8, rods: 3, pearls: 14, way: null }).rodsShort, 4);
});

test("20d: the own wear counts after WEAR_SAMPLE_MIN; a fresher helmet or a new visit starts the count again", () => {
  const bot = {} as never;
  const t0 = 1_000_000;
  assert.equal(wearRateOf(bot, 1, 77, t0), null);
  assert.equal(wearRateOf(bot, 1, 70, t0 + 5 * 60_000), null);
  assert.equal(wearRateOf(bot, 1, 65, t0 + 10 * 60_000), 1.2);
  // A new helmet (more uses than the last read): from now.
  assert.equal(wearRateOf(bot, 1, 77, t0 + 11 * 60_000), null);
  assert.equal(wearRateOf(bot, 1, 69, t0 + 21 * 60_000), 0.8);
  // A new visit: from now.
  assert.equal(wearRateOf(bot, 2, 60, t0 + 22 * 60_000), null);
});

/** A bot as helmetAheadNow reads it: the Nether, the slots (5 the head; 9 to 44 carried), the place. */
function fakeBot(head: { name: string; used: number } | null, carried: Array<{ name: string; count?: number; used?: number }>, at: { x: number; z: number }): never {
  const item = (name: string, count = 1, used?: number) => ({ name, count, ...(used !== undefined ? { maxDurability: GOLDEN_HELMET_USES, durabilityUsed: used } : {}) });
  const slots: unknown[] = new Array(46).fill(null);
  if (head) slots[5] = item(head.name, 1, head.used);
  carried.forEach((c, i) => (slots[9 + i] = item(c.name, c.count ?? 1, c.used)));
  return { entity: { position: new Vec3(at.x, 34, at.z) }, inventory: { slots, inventoryStart: 9, inventoryEnd: 45 }, game: { dimension: "the_nether" } } as never;
}

test("20d: the bot's own reading: z20g-s8's kit at 193.6 (the helmet worn, 22 nuggets, 7 rods, 5 pearls, the visit's portal kept)", () => {
  const bot = fakeBot({ name: "golden_helmet", used: GOLDEN_HELMET_USES - 1 }, [{ name: "gold_nugget", count: 22 }, { name: "blaze_rod", count: 7 }, { name: "ender_pearl", count: 5 }, { name: "iron_helmet" }], { x: 1238.5, z: -1675.5 });
  keepNetherPortal(bot, PORTAL);
  try {
    const a = helmetAheadNow(bot);
    assert.ok(a, "a reading");
    assert.equal(a.due, true, a.why);
    assert.equal(a.worn, 1);
    assert.equal(a.way, 1002);
    helmetAheadKnobs.ahead = "off";
    assert.equal(helmetAheadNow(bot), null);
  } finally {
    forgetHelmetAhead(bot);
    resetWarpedForest(bot);
  }
});

test("20d: no golden helmet worn (the iron one), or a spare carried: nothing for the formula, or not due", () => {
  const iron = fakeBot({ name: "iron_helmet", used: 0 }, [{ name: "blaze_rod", count: 7 }], { x: 0, z: 0 });
  assert.equal(helmetAheadNow(iron), null);
  const spare = fakeBot({ name: "golden_helmet", used: 75 }, [{ name: "golden_helmet", used: 0 }, { name: "blaze_rod", count: 7 }, { name: "ender_pearl", count: 5 }], { x: 1238.5, z: -1675.5 });
  keepNetherPortal(spare, PORTAL);
  try {
    const a = helmetAheadNow(spare);
    assert.ok(a);
    assert.equal(a.haveUses, 2 + GOLDEN_HELMET_USES);
    assert.equal(a.due, false, a.why);
  } finally {
    forgetHelmetAhead(spare);
    resetWarpedForest(spare);
  }
});

test("20d: the renewal's step: 5 ingots' worth makes it (the nuggets first), less is short; its words", () => {
  const view = (carried: Record<string, number>) => ({ dimension: "the_nether", worn: { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, carried, pickaxe: true });
  const short = renewStep(view({ gold_nugget: 22 }));
  assert.deepEqual(short, { kind: "short", worth: 2 });
  const make = renewStep(view({ gold_nugget: 45 }));
  assert.equal(make.kind, "make");
  assert.equal(make.kind === "make" && make.fromNuggets, GOLD_AIM);
  const mixed = renewStep(view({ gold_nugget: 27, gold_ingot: 2 }));
  assert.equal(mixed.kind === "make" && mixed.fromNuggets, 3);
  const a = helmetAheadOf({ worn: 13, spares: 0, rate: 0.92, rods: 7, pearls: 2, way: 991 });
  assert.match(renewStepWords(a, short), /^the golden helmet has 13 uses left .*a new one now, before it breaks, 2 of 5 gold ingots' worth: the nether_gold_ore in sight mined first$/);
  assert.match(renewStepWords(a, make), /a golden_helmet made of 45 gold_nugget and put on over it$/);
});

test("20d: the nuggets a full inventory still takes: the room in the nugget stacks carried (z20g-s8's 22: 42 more), a free slot's 64", () => {
  const full = fakeBot({ name: "golden_helmet", used: 65 }, [...Array.from({ length: 35 }, () => ({ name: "netherrack", count: 64 })), { name: "gold_nugget", count: 22 }], { x: 0, z: 0 });
  assert.equal(nuggetRoomOf(full), 42);
  // The helmet's 45 wants 23 more of the 22: they fit, so the strip goes on with the slots full (stripMine.ts fullOk).
  assert.ok(nuggetRoomOf(full) >= GOLD_AIM * 9 - 22);
  const none = fakeBot({ name: "golden_helmet", used: 65 }, Array.from({ length: 36 }, () => ({ name: "netherrack", count: 64 })), { x: 0, z: 0 });
  assert.equal(nuggetRoomOf(none), 0);
  const one = fakeBot({ name: "golden_helmet", used: 65 }, Array.from({ length: 35 }, () => ({ name: "netherrack", count: 64 })), { x: 0, z: 0 });
  assert.equal(nuggetRoomOf(one), 64);
});
