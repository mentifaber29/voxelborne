// Round 19e2 (docs/phases/19e2.md): on the FOOD OUT walk the defend keeps off blazes, the shield only (foodOutBlazes.ts), the
// owner's yes of 2026-12-04 to 19e's open point 2 (z19g-s8: 11 of the 23 cuts from the FOOD OUT to the death were the defend at
// a blaze within 3.5, "went out of reach after 1 hits"). The decision (standsBackFrom) and its reading on a fake bot
// (standBackOf: FOOD OUT by netherOut.ts outLatched, the walk, a blaze's strike, the walk getting no block on). Pure, no server.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { STRUCK_MS, WALK_ON_MS, foodOutBlazeKnobs, forgetStandBack, standBackOf, standsBackFrom, type StandBackRead } from "./foodOutBlazes";
import { forgetOutLatch } from "./netherOut";
import { trackAttackers } from "./threats";
import { noteNetherArrival } from "./warpedForest";

type Slot = { name: string; count: number } | null;

const base: StandBackRead = { on: true, name: "blaze", foodOut: true, walking: true, struck: false, stillMs: 0 };

test("19e2: the defend stands back from a blaze at hand on the FOOD OUT walk, and only then", () => {
  assert.equal(standsBackFrom(base), true, "a blaze, FOOD OUT, a program walking");
  assert.equal(standsBackFrom({ ...base, on: false }), false, "the knob off: the line");
  assert.equal(standsBackFrom({ ...base, name: "wither_skeleton" }), false, "another kind: the defend's as before");
  assert.equal(standsBackFrom({ ...base, name: "magma_cube" }), false);
  assert.equal(standsBackFrom({ ...base, name: "skeleton" }), false);
  assert.equal(standsBackFrom({ ...base, foodOut: false }), false, "no FOOD OUT: as before");
  assert.equal(standsBackFrom({ ...base, walking: false }), false, "between programs or a program that does not walk: as before");
});

test("19e2: a blaze striking at hand with no way on is the defend's (the shield rule), one that strikes beside a walk going on is not", () => {
  assert.equal(standsBackFrom({ ...base, struck: true, stillMs: 400 }), true, "struck, the walk on: the walk carries the bot off");
  assert.equal(standsBackFrom({ ...base, struck: true, stillMs: WALK_ON_MS }), true, "at the limit: still on");
  assert.equal(standsBackFrom({ ...base, struck: true, stillMs: WALK_ON_MS + 1 }), false, "struck, no block on: fought as before");
  assert.equal(standsBackFrom({ ...base, struck: false, stillMs: 60_000 }), true, "not striking, the walk standing: the shield beside it");
});

/** A bot in the Nether at (2, 70, 2), `meals` cooked beef, the visit's portal 640 south (the mark 14), an emitter for its events. */
function fakeBot(meals: number): { bot: Bot; slots: Slot[]; game: { dimension: string }; told: string[] } {
  const slots: Slot[] = new Array(46).fill(null);
  if (meals > 0) slots[36] = { name: "cooked_beef", count: meals };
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

const blaze = { id: 7, name: "blaze", distance: 2.8 };

test("19e2: the reading: FOOD OUT in the Nether and a walk; not over the mark, not out of the Nether, not with the knob off", () => {
  const { bot, slots, game, told } = fakeBot(7);
  const t0 = Date.now();
  assert.equal(standBackOf(bot, true, t0, t0)(blaze), true, "7 meals 640 from the portal (the mark 14), walking");
  assert.equal(told.length, 1, "told in the trace once");
  assert.match(told[0], /FOOD OUT: a blaze #7 2\.8 blocks away left to the walk at \(2\.0, 70\.0, 2\.0\)/);
  assert.equal(standBackOf(bot, true, t0, t0 + 250)(blaze), true);
  assert.equal(told.length, 1, "not told again within 5 s");
  assert.equal(standBackOf(bot, false, t0, t0 + 500)(blaze), false, "not walking: as before");
  assert.equal(standBackOf(bot, true, t0, t0 + 500)({ id: 8, name: "wither_skeleton", distance: 2 }), false, "a wither skeleton: as before");
  const was = foodOutBlazeKnobs.standBack;
  foodOutBlazeKnobs.standBack = false;
  try {
    assert.equal(standBackOf(bot, true, t0, t0 + 750)(blaze), false, "the knob off");
  } finally {
    foodOutBlazeKnobs.standBack = was;
  }
  game.dimension = "overworld";
  assert.equal(standBackOf(bot, true, t0, t0 + 1000)(blaze), false, "out of the Nether");
  game.dimension = "the_nether";
  // Nether food over the mark: the latch lifted, as 19e's lock.
  slots[37] = { name: "cooked_porkchop", count: 8 };
  assert.equal(standBackOf(bot, true, t0, t0 + 1250)(blaze), false, "the meals back over the mark");
  const over = fakeBot(20);
  assert.equal(standBackOf(over.bot, true, t0, t0)(blaze), false, "20 meals: no FOOD OUT");
});

test("19e2: the reading: a blaze that struck the bot while the walk gets no block on for WALK_ON_MS of its being at hand is the defend's", () => {
  const { bot } = fakeBot(7);
  const t0 = Date.now();
  // The blaze strikes (its punch: the server's hurt with the blaze as its source).
  (bot as unknown as EventEmitter).emit("entityHurt", bot.entity, { id: 7, name: "blaze", type: "hostile" });
  const walkedAt = t0 - 10_000;
  // The stretch begins at the first tick it is stood back from: the walk's standing counts from there.
  assert.equal(standBackOf(bot, true, walkedAt, t0)(blaze), true, "first met: stood back");
  let back = true;
  for (let t = t0 + 250; t <= t0 + WALK_ON_MS; t += 250) back = standBackOf(bot, true, walkedAt, t)(blaze);
  assert.equal(back, true, "within WALK_ON_MS: stood back");
  assert.equal(standBackOf(bot, true, walkedAt, t0 + WALK_ON_MS + 250)(blaze), false, "struck and no block on since: the defend's");
  // A block walked: on again.
  assert.equal(standBackOf(bot, true, t0 + WALK_ON_MS + 300, t0 + WALK_ON_MS + 500)(blaze), true, "a block walked: stood back again");
  // A gap in the ticks (another reaction, a program's end) begins a new stretch.
  assert.equal(standBackOf(bot, true, walkedAt, t0 + WALK_ON_MS + 2000)(blaze), true, "a new stretch");
  // Not struck within STRUCK_MS: stood back however long the walk stands.
  assert.equal(standBackOf(bot, true, walkedAt, Date.now() + STRUCK_MS + 1000)(blaze), true, "the strike too old");
});
