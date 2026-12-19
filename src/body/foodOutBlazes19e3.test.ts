// Round 19e3 (docs/phases/19e3.md), part 1: the rods' walk out (14l, all the rods in hand) gets 19e2's blaze rule (the owner's word
// of 2026-12-04 on 19e2's question 3): with all 7 rods carried in the Nether, on the program's mc.goTo and on the
// hunt's walk out of the fortress first (pearlHunt.ts leaveFortress, noteWalkOut), a blaze at hand is not the defend's, the guard's
// shield beside the walk, 19e2's fallback (struck with no block of way for WALK_ON_MS). The decision (standsBackFrom) and its
// reading on a fake bot (standBackOf: the rods by runItems.ts rodsOf, the walk out noted). Pure, no server.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { WALK_ON_MS, foodOutBlazeKnobs, forgetStandBack, noteWalkOut, standBackOf, standsBackFrom, walkingOutNow, type StandBackRead } from "./foodOutBlazes";
import { forgetOutLatch } from "./netherOut";
import { trackAttackers } from "./threats";
import { noteNetherArrival } from "./warpedForest";

type Slot = { name: string; count: number } | null;

const rodsWalk: StandBackRead = { on: true, name: "blaze", foodOut: false, walking: true, rods: true, walkingOut: false, struck: false, stillMs: 0 };

test("19e3: with all the rods the defend stands back from a blaze at hand on mc.goTo and on the hunt's walk out, and only there", () => {
  assert.equal(standsBackFrom(rodsWalk), true, "all the rods, a program's mc.goTo");
  assert.equal(standsBackFrom({ ...rodsWalk, walking: false, walkingOut: true }), true, "all the rods, the hunt's walk out of the fortress first");
  assert.equal(standsBackFrom({ ...rodsWalk, walking: false, walkingOut: false }), false, "all the rods, no walk out: as before (gatherFood, collect, the hunt's search)");
  assert.equal(standsBackFrom({ ...rodsWalk, rods: false }), false, "not all the rods (or the knob off), no FOOD OUT: as before");
  assert.equal(standsBackFrom({ ...rodsWalk, rods: undefined }), false, "19e2's reading without the rods: as before");
  assert.equal(standsBackFrom({ ...rodsWalk, name: "wither_skeleton" }), false, "another kind: the defend's as before");
  assert.equal(standsBackFrom({ ...rodsWalk, on: false }), false, "19e2's knob off: the line");
  // FOOD OUT keeps to the program's mc.goTo (the owner's word: its other moving calls as they are).
  assert.equal(standsBackFrom({ ...rodsWalk, rods: false, foodOut: true, walking: false, walkingOut: true }), false, "FOOD OUT on the hunt's walk out alone: as before");
  assert.equal(standsBackFrom({ ...rodsWalk, rods: false, foodOut: true }), true, "FOOD OUT on mc.goTo: 19e2's");
});

test("19e3: 19e2's fallback holds on the rods' walk out: struck with no block of way for WALK_ON_MS, the defend's", () => {
  assert.equal(standsBackFrom({ ...rodsWalk, struck: true, stillMs: WALK_ON_MS }), true);
  assert.equal(standsBackFrom({ ...rodsWalk, struck: true, stillMs: WALK_ON_MS + 1 }), false);
  assert.equal(standsBackFrom({ ...rodsWalk, walking: false, walkingOut: true, struck: true, stillMs: WALK_ON_MS + 1 }), false);
});

/** A bot in the Nether at (2, 70, 2) with `rods` blaze rods and `meals` cooked beef, the visit's portal 640 south (the mark 14). */
function fakeBot(rods: number, meals: number): { bot: Bot; slots: Slot[]; game: { dimension: string }; told: string[] } {
  const slots: Slot[] = new Array(46).fill(null);
  if (meals > 0) slots[36] = { name: "cooked_beef", count: meals };
  if (rods > 0) slots[37] = { name: "blaze_rod", count: rods };
  const told: string[] = [];
  const game = { dimension: "the_nether" };
  const bot = Object.assign(new EventEmitter(), { game, entity: { position: new Vec3(2, 70, 2) }, entities: {}, inventory: { slots, items: () => slots.filter(Boolean) } }) as unknown as Bot;
  (bot as unknown as EventEmitter).on("food_out_blaze", (what: string) => told.push(what));
  noteNetherArrival(bot, { x: 0, y: 64, z: 640 });
  forgetOutLatch(bot);
  forgetStandBack(bot);
  trackAttackers(bot);
  return { bot, slots, game, told };
}

const blaze = { id: 7, name: "blaze", distance: 2.4 };

test("19e3: the reading: all the rods in the Nether on mc.goTo or the walk out; not with fewer, not out of the Nether, not with the knob off", () => {
  const { bot, slots, game, told } = fakeBot(7, 20);
  const t0 = Date.now();
  assert.equal(standBackOf(bot, true, t0, t0)(blaze), true, "7 rods, 20 meals (no FOOD OUT), mc.goTo");
  assert.match(told[0], /^all the rods \(mc\.goTo\): a blaze #7 2\.4 blocks away left to the walk at \(2\.0, 70\.0, 2\.0\)/);
  forgetStandBack(bot);
  assert.equal(standBackOf(bot, false, t0, t0 + 250, true)(blaze), true, "the hunt's walk out");
  assert.match(told[1], /^all the rods \(the hunt's walk out\): a blaze #7/);
  assert.equal(standBackOf(bot, false, t0, t0 + 500, false)(blaze), false, "no walk: as before");
  assert.equal(standBackOf(bot, true, t0, t0 + 500)({ id: 8, name: "wither_skeleton", distance: 2 }), false, "a wither skeleton: as before");
  const was = foodOutBlazeKnobs.rods;
  foodOutBlazeKnobs.rods = false;
  try {
    assert.equal(standBackOf(bot, true, t0, t0 + 750)(blaze), false, "the knob off: 19e2's line (no FOOD OUT here)");
  } finally {
    foodOutBlazeKnobs.rods = was;
  }
  game.dimension = "overworld";
  assert.equal(standBackOf(bot, true, t0, t0 + 1000)(blaze), false, "out of the Nether");
  game.dimension = "the_nether";
  slots[37] = { name: "blaze_rod", count: 6 };
  assert.equal(standBackOf(bot, true, t0, t0 + 1250)(blaze), false, "6 rods: as before");
  slots[38] = { name: "blaze_powder", count: 2 };
  assert.equal(standBackOf(bot, true, t0, t0 + 1500)(blaze), true, "6 rods and 2 powder: 7 by the stage counter (14l's lock)");
});

test("19e3: the hunt's walk out noted while under way (pearlHunt.ts leaveFortress)", () => {
  const { bot } = fakeBot(7, 20);
  assert.equal(walkingOutNow(bot), false);
  noteWalkOut(bot, true);
  assert.equal(walkingOutNow(bot), true);
  noteWalkOut(bot, true);
  noteWalkOut(bot, false);
  assert.equal(walkingOutNow(bot), true, "one still under way");
  noteWalkOut(bot, false);
  assert.equal(walkingOutNow(bot), false);
  noteWalkOut(bot, false);
  assert.equal(walkingOutNow(bot), false, "never below none");
});
