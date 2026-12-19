// Round 19e (docs/phases/19e.md): FOOD OUT locks a fortress as all the rods do (bastion.ts fortressFoodKnobs), the owner's word
// of 2026-12-03 on z19g-s8: "At FOOD OUT he leaves the fortress as fast as possible, as when he has all the blaze rods, without
// seeking fights, and the fortress is then locked. But make sure it does not stay locked when he comes back into the Nether
// later with more food." The lock on at FOOD OUT (14l's cooloff: acting once out), off with the meals back over the mark and on
// the next entry with more; mc.goTo's walk out first (fortressFoodLeaving) only at FOOD OUT, from inside, to a place outside;
// the words. Pure, no server.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import {
  GoalOutOfZones,
  bastionZones,
  forgetBastions,
  fortressCooling,
  fortressFoodKnobs,
  fortressFoodLeaving,
  fortressLockOf,
  fortressZonesOf,
  fortressRefusal,
  fortressZoneText,
  noteFortressBlocks,
  noteFortressCells,
  refuseIntoBastion,
  withFortressAllowed,
  zoneAt,
  zoneText,
  type BastionZone
} from "./bastion";
import { forgetOutLatch, outLatched } from "./netherOut";
import { Z19G_SEEN_CELLS } from "./testing/z19gSeen";
import { noteNetherArrival } from "./warpedForest";

type Slot = { name: string; count: number } | null;

/** A bot in the Nether at (2, 70, 2) on a fortress's bricks (0..1, 64, 0), `meals` cooked beef, `rods` blaze rods, the visit's portal 640 south (the mark 14). */
function fakeBot(meals: number, rods = 0): { bot: Bot; slots: Slot[]; position: Vec3 } {
  const slots: Slot[] = new Array(46).fill(null);
  if (meals > 0) slots[36] = { name: "cooked_beef", count: meals };
  if (rods > 0) slots[37] = { name: "blaze_rod", count: rods };
  const position = new Vec3(2, 70, 2);
  const bot = { game: { dimension: "the_nether" }, entity: { position }, inventory: { slots, items: () => slots.filter(Boolean) } } as unknown as Bot;
  noteNetherArrival(bot, { x: 0, y: 64, z: 640 });
  forgetBastions(bot);
  forgetOutLatch(bot);
  noteFortressBlocks(bot, [
    { x: 0, y: 64, z: 0, name: "nether_bricks" },
    { x: 1, y: 64, z: 0, name: "nether_bricks" }
  ]);
  return { bot, slots, position };
}

test("19e: FOOD OUT locks the fortress as all the rods do: not while inside (the cooloff), acting once out, refused into it with its own words", () => {
  const { bot, position } = fakeBot(7);
  assert.deepEqual(outLatched(bot), { mark: 14 }, "7 meals 640 blocks from the portal: under the mark of 14");
  const t0 = 10_000;
  assert.equal(bastionZones(bot, t0).length, 0, "inside the fortress: the cooloff, as with the rods");
  assert.equal(fortressCooling(bot, t0 + 300).length, 1);
  assert.equal(fortressLockOf(bot, t0 + 600), "food");
  // Out of it: the zone acts, back in too.
  position.x = 80;
  assert.equal(bastionZones(bot, t0 + 1000).length, 1);
  position.x = 60;
  assert.throws(() => refuseIntoBastion(bot, { x: 2, z: 2 }, "goTo (2, 2)", false), (e: Error) => /FOOD OUT/.test(e.message) && /opens again once the meals are back over the mark/.test(e.message) && !/blaze rods carried/.test(e.message));
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 2, z: 2 }, "goTo (2, 2)", { fortress: true }), "{fortress: true}: meant");
  position.x = 2;
  assert.equal(bastionZones(bot, t0 + 2000).length, 1);
  assert.equal(fortressCooling(bot, t0 + 3000).length, 0);
  // The fortress's own calls keep no zone, as with the rods.
  return withFortressAllowed(bot, async () => assert.equal(bastionZones(bot, t0 + 4000).length, 0));
});

test("19e: the lock lifted once the meals are back over the mark (Nether food), and on the next entry with more food; again on an entry under the mark", () => {
  const { bot, slots, position } = fakeBot(7);
  const t0 = 10_000;
  position.x = 80;
  assert.equal(bastionZones(bot, t0).length, 1);
  // Nether food (a hoglin's meat) over the mark: off, the next read.
  slots[38] = { name: "cooked_porkchop", count: 8 };
  assert.equal(outLatched(bot), null);
  assert.equal(bastionZones(bot, t0 + 1000).length, 0);
  assert.equal(fortressLockOf(bot, t0 + 2000), null);
  // Under it again on the same visit: on again (out of it: at once).
  slots[38] = null;
  assert.equal(bastionZones(bot, t0 + 3000).length, 1);
  // Out for food and back into the Nether with more: a new visit, nothing latched, the fortress open.
  slots[36] = { name: "cooked_beef", count: 24 };
  noteNetherArrival(bot, { x: 0, y: 64, z: 640 });
  position.x = 2;
  assert.equal(outLatched(bot), null);
  assert.equal(bastionZones(bot, t0 + 4000).length, 0);
  assert.equal(fortressCooling(bot, t0 + 5000).length, 0, "nothing to leave either");
  assert.equal(fortressLockOf(bot, t0 + 6000), null);
  // Back in under the mark: FOOD OUT from the start, the lock with it.
  slots[36] = { name: "cooked_beef", count: 9 };
  noteNetherArrival(bot, { x: 0, y: 64, z: 640 });
  assert.equal(fortressLockOf(bot, t0 + 7000), "food");
  assert.equal(fortressCooling(bot, t0 + 7500).length, 1);
});

test("19e: the knob off (the line): FOOD OUT keeps no zone; with all the rods 14l's lock and words as before", () => {
  const was = { ...fortressFoodKnobs };
  try {
    fortressFoodKnobs.lock = false;
    const { bot, position } = fakeBot(7);
    position.x = 80;
    assert.equal(bastionZones(bot, 10_000).length, 0);
    assert.equal(fortressLockOf(bot, 11_000), null);
  } finally {
    Object.assign(fortressFoodKnobs, was);
  }
  const { bot, position } = fakeBot(30, 7);
  position.x = 80;
  assert.equal(bastionZones(bot, 10_000).length, 1);
  assert.equal(fortressLockOf(bot, 11_000), "rods");
  position.x = 60;
  assert.throws(() => refuseIntoBastion(bot, { x: 2, z: 2 }, "goTo (2, 2)", false), (e: Error) => /with all 7 blaze rods carried/.test(e.message) && !/FOOD OUT/.test(e.message));
});

test("19e: mc.goTo's walk out first (fortressFoodKnobs.leave, off by default) only at FOOD OUT, from inside a fortress whose zone does not act yet, to a place outside it", () => {
  assert.equal(fortressFoodKnobs.leave, false, "off by default: the walk to the nearest place outside led into the fortress's unseen parts on z19g-s8's place");
  const leaveWas = fortressFoodKnobs.leave;
  fortressFoodKnobs.leave = true;
  try {
    const outside = { x: 80, z: 2 };
    const inside = { x: 6, z: 6 };
    {
      const { bot, position } = fakeBot(7);
      assert.equal(fortressFoodLeaving(bot, outside, 10_000).length, 1);
      assert.equal(fortressFoodLeaving(bot, inside, 10_300).length, 0, "a walk about in it: none");
      const was = { ...fortressFoodKnobs };
      try {
        fortressFoodKnobs.leave = false;
        assert.equal(fortressFoodLeaving(bot, outside, 10_600).length, 0, "the knob off");
      } finally {
        Object.assign(fortressFoodKnobs, was);
      }
      // Out of it: the zone acts, nothing to leave.
      position.x = 80;
      assert.equal(fortressFoodLeaving(bot, { x: 200, z: 2 }, 11_000).length, 0);
    }
    // All the rods, no FOOD OUT: 14l's hunt leaves, mc.goTo walks the plain way as before.
    const { bot } = fakeBot(30, 7);
    assert.equal(fortressCooling(bot, 10_000).length, 1);
    assert.equal(fortressFoodLeaving(bot, outside, 10_300).length, 0);
    // All the rods and FOOD OUT: out first.
    const both = fakeBot(7, 7);
    assert.equal(fortressFoodLeaving(both.bot, outside, 10_000).length, 1);
    assert.equal(fortressLockOf(both.bot, 10_300), "rods", "the rods' lock the lasting one");
  } finally {
    fortressFoodKnobs.leave = leaveWas;
  }
  // Off (the default): none.
  const { bot: off } = fakeBot(7);
  assert.equal(fortressFoodLeaving(off, { x: 80, z: 2 }, 10_000).length, 0);
});

test("19e: at FOOD OUT from inside the fortress (the cooloff) a walk deeper or on along it is refused, out of it not; not with the knob off, not with the rods alone", () => {
  // Bricks along x 0..40 at z 0: the bot on them at (2, 70, 2).
  const along = Array.from({ length: 41 }, (_, x) => ({ x, y: 64, z: 0, name: "nether_bricks" }));
  const make = (meals: number, rods: number): Bot => {
    const { bot } = fakeBot(meals, rods);
    noteFortressBlocks(bot, along);
    return bot;
  };
  const bot = make(7, 0);
  // The clock's own time here (refuseIntoBastion reads it): the cooloff's 300 s not over.
  assert.equal(bastionZones(bot).length, 0, "the cooloff: not acting");
  assert.throws(() => refuseIntoBastion(bot, { x: 30, z: 1 }, "goTo (30, 1)", false), (e: Error) => /^goTo \(30, 1\): deeper into the nether fortress .*FOOD OUT.*Out of it first/.test(e.message));
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 30, z: 1 }, "goTo (30, 1)", { fortress: true }), "meant");
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 6, z: 2 }, "goTo (6, 2)", false), "a step aside");
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 2, z: 80 }, "goTo (2, 80)", false), "out of it");
  const was = { ...fortressFoodKnobs };
  try {
    fortressFoodKnobs.refuse = false;
    assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 30, z: 1 }, "goTo (30, 1)", false), "the knob off");
  } finally {
    Object.assign(fortressFoodKnobs, was);
  }
  const rods = make(30, 7);
  assert.equal(fortressCooling(rods).length, 1);
  assert.doesNotThrow(() => refuseIntoBastion(rods, { x: 30, z: 1 }, "goTo (30, 1)", false), "all the rods, the cooloff: 14l's plain walk");
});

test("19e: the words: FOOD OUT's own, the rods' unchanged", () => {
  const zone: BastionZone = { kind: "fortress", x: -796, z: 468, radius: 172, brutes: 0, blocks: 16303, gilded: false, since: 0 };
  const food = fortressZoneText(zone, "food");
  assert.match(food, /^the nether fortress about \(-796, 468\) \(16303 of its blocks seen\): FOOD OUT, the meals under the mark of the way back/);
  assert.match(food, /The body keeps 24 blocks clear of its blocks now: the walks go round it, the flights and searches keep out of it, and mc\.goTo into it or deeper in is refused/);
  assert.match(food, /Walk on out to the portal, no fight sought; it opens again once the meals are back over the mark$/);
  assert.equal(zoneText(zone, "food"), food);
  assert.match(zoneText(zone), /with all 7 blaze rods carried its work is done/);
  assert.equal(zoneText(zone), fortressZoneText(zone, "rods"));
  assert.match(fortressRefusal(zone, "goTo (-805, 560)", false, "food"), /^goTo \(-805, 560\): into the nether fortress about \(-796, 468\) \(24 blocks round its 16303 blocks seen\): FOOD OUT, .*Go round it \(a place outside it\), or pass \{fortress: true\}/);
  assert.match(fortressRefusal(zone, "goTo (-805, 560)", true, "food"), /deeper into .*Out of it first/);
  assert.match(fortressRefusal(zone, "goTo (-805, 560)"), /with all 7 blaze rods carried its wither skeletons and blazes are only danger/);
});

test("19e: z19g-s8's fortress as its eyes saw it: the cage and the second spawner in it, the portal outside; the nearest place outside from the run's detour lies past the second spawner", () => {
  const zones = fortressZonesOf(Z19G_SEEN_CELLS.map((c) => ({ ...c, at: 0 })), 1);
  assert.equal(zones.length, 1);
  const cageExit = { x: -818.5, y: 56, z: 512.4 };
  assert.ok(zoneAt(zones, cageExit));
  assert.ok(zoneAt(zones, { x: -805, z: 560 }), "the second spawner the way to the portal passed");
  assert.ok(zoneAt(zones, { x: -804, z: 562 }), "where the run died");
  assert.equal(zoneAt(zones, { x: -682, z: 598 }), null, "the portal");
  // The walk out (the hunt's GoalOutOfZones) from the cage: west, 36 off.
  const out = new GoalOutOfZones(zones, cageExit);
  assert.deepEqual({ x: out.x, z: out.z }, { x: -854, z: 514 });
  assert.equal(zoneAt(zones, { x: out.x!, z: out.z! }), null);
  // From where the run's own detour ended (235.75 min): south-west, 25 west of the second spawner, into the fortress's parts
  // its eyes had not seen (the server test's fix arm with the walk out chased that edge for 300 s, 28 fights).
  const detour = new GoalOutOfZones(zones, { x: -794.5, y: 55, z: 530.5 });
  assert.deepEqual({ x: detour.x, z: detour.z }, { x: -830, z: 566 });
  // At the FOOD OUT (7 meals, the portal 160 off: the mark 8) on the bridge where the cubes had cut the walk: the run's detour
  // into the fortress's middle refused (on along it), the walk to the portal not.
  const slots: Slot[] = new Array(46).fill(null);
  slots[36] = { name: "cooked_beef", count: 4 };
  slots[37] = { name: "cooked_porkchop", count: 3 };
  const bot = { game: { dimension: "the_nether" }, entity: { position: new Vec3(-789.5, 55, 508.5) }, inventory: { slots, items: () => slots.filter(Boolean) } } as unknown as Bot;
  noteNetherArrival(bot, { x: -682, y: 71, z: 598 });
  forgetBastions(bot);
  forgetOutLatch(bot);
  noteFortressCells(bot, Z19G_SEEN_CELLS);
  assert.ok(outLatched(bot));
  assert.throws(() => refuseIntoBastion(bot, { x: -790, y: 55, z: 530 }, "goTo (-790, 530)", false), /goTo \(-790, 530\): deeper into the nether fortress about \(-796, 468\) .*FOOD OUT/);
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: -682, y: 71, z: 598 }, "goTo (-682, 598)", false));
});
