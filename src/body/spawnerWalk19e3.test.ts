// Round 19e3 (docs/phases/19e3.md), part 2: the walk out of a fortress standing by a blaze spawner (the owner's word of 2026-12-04
// on 19e2's question 4). The gate (spawnerWalkWhy: the walk out's lock, a spawner within SPAWNER_NEAR, a blaze known
// within BLAZE_NEAR), the quick plan's take (takeQuickPlan) and the lock's reading on a fake bot (foodOutBlazes.ts walkOutLockOf:
// FOOD OUT or all the rods, in the Nether). Pure, no server; the walk itself is fortressFood19e.itest.ts's arm "walk".
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { walkOutLockOf } from "./foodOutBlazes";
import { forgetOutLatch } from "./netherOut";
import { BLAZE_NEAR, QUICK_PLANS, QUICK_PLAN_MS, SPAWNER_NEAR, WALLS_OUT_HEALTH, leavesWalls, spawnerWalkOf, spawnerWalkWhy, takeQuickPlan, wallsLeftOf } from "./spawnerWalk";
import { noteNetherArrival } from "./warpedForest";

type Slot = { name: string; count: number } | null;

test("19e3: the walk counts as by a blaze spawner with the walk out's lock, a spawner and a blaze about, and only then", () => {
  const by = { lock: "FOOD OUT", spawner: 4.1, blaze: 3 };
  assert.equal(spawnerWalkWhy(by), "FOOD OUT, a spawner 4.1 off, a blaze 3.0 off");
  assert.match(spawnerWalkWhy({ ...by, lock: "all the rods" }) ?? "", /^all the rods, /);
  assert.equal(spawnerWalkWhy({ ...by, lock: null }), null, "no FOOD OUT, not all the rods: as before");
  assert.equal(spawnerWalkWhy({ ...by, spawner: null }), null, "no spawner near: as before");
  assert.equal(spawnerWalkWhy({ ...by, blaze: null }), null, "no blaze known: as before");
  assert.notEqual(spawnerWalkWhy({ ...by, spawner: SPAWNER_NEAR, blaze: BLAZE_NEAR }), null, "at the limits");
  assert.equal(spawnerWalkWhy({ ...by, spawner: SPAWNER_NEAR + 0.1 }), null);
  assert.equal(spawnerWalkWhy({ ...by, blaze: BLAZE_NEAR + 0.1 }), null);
});

test("19e3: the whole-way plan by the spawner taken at QUICK_PLAN_MS when its way so far is worth walking, QUICK_PLANS a walk", () => {
  const ask = { why: "FOOD OUT, a spawner 4.1 off, a blaze 3.0 off", elapsedMs: QUICK_PLAN_MS, worth: true, taken: 0 };
  assert.equal(takeQuickPlan(ask), true);
  assert.equal(takeQuickPlan({ ...ask, elapsedMs: QUICK_PLAN_MS - 1 }), false, "planned on until QUICK_PLAN_MS");
  assert.equal(takeQuickPlan({ ...ask, worth: false }), false, "a way that does not get clearly closer: planned on (to the 10 s, as before)");
  assert.equal(takeQuickPlan({ ...ask, why: null }), false, "not by a spawner: the plan as before");
  assert.equal(takeQuickPlan({ ...ask, taken: QUICK_PLANS - 1 }), true);
  assert.equal(takeQuickPlan({ ...ask, taken: QUICK_PLANS }), false, "QUICK_PLANS a walk at most");
});

test("19e3: roof_up leaves the walls to the walk out, healed, by a spawner; as before below WALLS_OUT_HEALTH or with no walk out", () => {
  const out = { lock: "FOOD OUT", walking: true, health: 20, spawner: 9.1 };
  assert.equal(leavesWalls(out), true, "the drill's smoke: walled in 9.1 off spawner B at health 20, the walk to the portal under way");
  assert.equal(leavesWalls({ ...out, lock: "all the rods" }), true);
  assert.equal(leavesWalls({ ...out, health: WALLS_OUT_HEALTH }), true);
  assert.equal(leavesWalls({ ...out, health: WALLS_OUT_HEALTH - 0.5 }), false, "not healed: the walls' roof as before");
  assert.equal(leavesWalls({ ...out, walking: false }), false, "no walk out under way (between programs, another call): as before");
  assert.equal(leavesWalls({ ...out, lock: null }), false, "no FOOD OUT, not all the rods: as before");
  assert.equal(leavesWalls({ ...out, spawner: null }), false, "no spawner near: as before");
  assert.equal(leavesWalls({ ...out, spawner: SPAWNER_NEAR + 0.1 }), false);
});

/** A bot in the Nether at (2, 70, 2) with `rods` blaze rods and `meals` cooked beef, the visit's portal 640 south (the mark 14). */
function fakeBot(rods: number, meals: number): { bot: Bot; slots: Slot[]; game: { dimension: string } } {
  const slots: Slot[] = new Array(46).fill(null);
  if (meals > 0) slots[36] = { name: "cooked_beef", count: meals };
  if (rods > 0) slots[37] = { name: "blaze_rod", count: rods };
  const game = { dimension: "the_nether" };
  const bot = Object.assign(new EventEmitter(), { game, entity: { position: new Vec3(2, 70, 2) }, entities: {}, inventory: { slots, items: () => slots.filter(Boolean) } }) as unknown as Bot;
  noteNetherArrival(bot, { x: 0, y: 64, z: 640 });
  forgetOutLatch(bot);
  return { bot, slots, game };
}

test("19e3: the walk out's lock: FOOD OUT (outLatched) or all the rods, in the Nether only", () => {
  const { bot, slots, game } = fakeBot(7, 20);
  assert.equal(walkOutLockOf(bot), "all the rods", "7 rods, 20 meals");
  slots[37] = { name: "blaze_rod", count: 6 };
  assert.equal(walkOutLockOf(bot), null, "6 rods, 20 meals: none");
  slots[38] = { name: "blaze_powder", count: 2 };
  assert.equal(walkOutLockOf(bot), "all the rods", "6 rods and 2 powder: 7 by the stage counter (14l's)");
  slots[38] = null;
  slots[36] = { name: "cooked_beef", count: 3 };
  forgetOutLatch(bot);
  assert.equal(walkOutLockOf(bot), "FOOD OUT", "3 meals 640 from the portal: FOOD OUT");
  game.dimension = "overworld";
  assert.equal(walkOutLockOf(bot), null, "out of the Nether");
  game.dimension = "the_nether";
  assert.equal(spawnerWalkOf(bot), null, "no blaze about: not by a blaze spawner");
  (bot as unknown as { health: number }).health = 20;
  assert.equal(wallsLeftOf(bot, true), null, "no spawner near (none found): the walls' roof as before");
  assert.equal(wallsLeftOf(bot, false), null, "no walk out: as before");
});
