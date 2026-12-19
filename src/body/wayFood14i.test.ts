// 14i (the owner's word of 2026-11-29): with no food at all on the walk to the stronghold, the End's 24 gathered first
// (wayFood.ts gatherOnTheWay): what is no food at all, when a leg gathers, and when a gathering ends or goes on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { GATHER_SECONDS } from "./gatherFood";
import { END_MEALS, WAY_GATHER_AGAIN_MS, WAY_GATHER_MIN_MS, WAY_GATHER_MS, noFoodAtAll, wayFoodHold, wayGatherEnds, wayGatherHold, type WayGatherState } from "./wayFood";

/** On a leg of the End run's walk by day in full iron and a shield, nothing carried to eat, a whole call's time left. */
const leg: WayGatherState = { endRun: true, dimension: "overworld", meals: 0, raw: 0, day: true, fullGear: true, underground: false, room: true, unsafe: null, noFood: true, open: false, running: false, sinceLast: Infinity, timeLeft: 530_000 };

test("14i: no food at all is under one meal and no raw meat; the last-resort foods (rotten flesh, raw chicken) aside", () => {
  assert.equal(noFoodAtAll({}), true);
  assert.equal(noFoodAtAll({ rotten_flesh: 5, spider_eye: 2 }), true);
  assert.equal(noFoodAtAll({ chicken: 2, rotten_flesh: 1 }), true);
  // A berry or two and an apple are under one meal (8z's points: 0.4 and 0.8).
  assert.equal(noFoodAtAll({ sweet_berries: 2 }), true);
  assert.equal(noFoodAtAll({ apple: 1 }), true);
  // One meal, or any raw meat or fish the body cooks, is food.
  assert.equal(noFoodAtAll({ cooked_beef: 1 }), false);
  assert.equal(noFoodAtAll({ bread: 1 }), false);
  assert.equal(noFoodAtAll({ beef: 1 }), false);
  assert.equal(noFoodAtAll({ cod: 1, chicken: 3 }), false);
  // Ores to smelt are no food.
  assert.equal(noFoodAtAll({ raw_iron: 9, raw_gold: 3 }), true);
});

test("14i: with no food at all on a leg of the End run's walk, by day or at night in full gear, the leg gathers", () => {
  assert.equal(wayGatherHold(leg), null);
  assert.equal(wayGatherHold({ ...leg, day: false }), null);
  assert.equal(wayGatherHold({ ...leg, day: true, fullGear: false }), null);
  assert.equal(wayGatherHold({ ...leg, meals: 0.8 }), null);
  // 13y's hunt holds there too (under the End's 24): the gathering comes first on the leg.
  assert.equal(wayFoodHold(leg), null);
});

test("14i: food carried, 13y's hunt only; a gathering cut before goes on, food or not, until the End's 24", () => {
  assert.equal(wayGatherHold({ ...leg, noFood: false, meals: 5 }), "food carried");
  assert.equal(wayGatherHold({ ...leg, noFood: false, meals: 12 }), "food carried");
  assert.equal(wayGatherHold({ ...leg, noFood: false, meals: 6, raw: 4, open: true }), null);
  assert.match(wayGatherHold({ ...leg, noFood: false, meals: 20, raw: 4, open: true }) ?? "", /the End's 24 meals carried/);
  assert.equal(END_MEALS, 24);
});

test("14i: only in a run for the dragon, in the overworld, at the surface, with the gathering's rules; the knob off is 13y's line", () => {
  assert.equal(wayGatherHold(leg, { gather: false }), "off");
  assert.equal(wayGatherHold({ ...leg, endRun: false }), "not a run for the dragon");
  assert.equal(wayGatherHold({ ...leg, dimension: "the_nether" }), "not in the overworld");
  assert.equal(wayGatherHold({ ...leg, dimension: "the_end" }), "not in the overworld");
  assert.equal(wayGatherHold({ ...leg, day: false, fullGear: false }), "night, not in full gear");
  assert.equal(wayGatherHold({ ...leg, underground: true }), "below ground");
  assert.equal(wayGatherHold({ ...leg, unsafe: "creeper 9 blocks away" }), "creeper 9 blocks away");
  assert.equal(wayGatherHold({ ...leg, unsafe: "health 6/20" }), "health 6/20");
  // A gathering cut before keeps the same rules.
  assert.equal(wayGatherHold({ ...leg, open: true, underground: true }), "below ground");
  assert.equal(wayGatherHold({ ...leg, open: true, day: false, fullGear: false }), "night, not in full gear");
});

test("14i: one at a time: not while one runs, not again within 5 minutes of the last one's end, not on the search's last minute", () => {
  assert.equal(wayGatherHold({ ...leg, running: true }), "a gathering running");
  assert.equal(wayGatherHold({ ...leg, running: true, open: true }), "a gathering running");
  assert.match(wayGatherHold({ ...leg, sinceLast: 120_000 }) ?? "", /ended 120 s ago/);
  assert.equal(wayGatherHold({ ...leg, sinceLast: WAY_GATHER_AGAIN_MS }), null);
  assert.equal(WAY_GATHER_AGAIN_MS, 300_000);
  // One cut before goes on whenever its leg comes (no wait for it).
  assert.equal(wayGatherHold({ ...leg, open: true, noFood: false, meals: 3, sinceLast: 10_000 }), null);
  assert.equal(wayGatherHold({ ...leg, timeLeft: WAY_GATHER_MIN_MS - 1 }), "the search's time");
  assert.equal(wayGatherHold({ ...leg, timeLeft: WAY_GATHER_MIN_MS }), null);
});

test("14i: a gathering ends at the 24 carried, at its own stop or with its whole call's time had; cut by a reflex or the search's time it goes on", () => {
  assert.equal(WAY_GATHER_MS, GATHER_SECONDS * 1000);
  const cut = { meals: 6, raw: 5, spentMs: 200_000 };
  // The search's time, or a reflex (the call threw, no stop): on at the next leg.
  assert.equal(wayGatherEnds({ ...cut, stoppedBecause: "time" }), false);
  assert.equal(wayGatherEnds({ ...cut }), false);
  // Its own stops end it.
  for (const why of ["target", "night", "danger: zombie 6 blocks away", "steps", "too hurt to hunt (health 7/20, under 8) and nothing to heal with", "inventory full: no slot for the food, and nothing thrown out", "in the water, and no land to get out onto in reach of a swim"]) {
    assert.equal(wayGatherEnds({ ...cut, stoppedBecause: why }), true, why);
  }
  // The 24 with the raw counted, as 13y counts them, even when cut.
  assert.equal(wayGatherEnds({ meals: 14, raw: 10, spentMs: 100_000 }), true);
  assert.equal(wayGatherEnds({ meals: 23.6, raw: 0, spentMs: 100_000, stoppedBecause: "time" }), false);
  // Its whole time had (a call's 540 s, less the minute a go-on needs): ended, found or not.
  assert.equal(wayGatherEnds({ meals: 0, raw: 0, spentMs: WAY_GATHER_MS - WAY_GATHER_MIN_MS + 1, stoppedBecause: "time" }), true);
  assert.equal(wayGatherEnds({ meals: 0, raw: 0, spentMs: WAY_GATHER_MS - WAY_GATHER_MIN_MS - 1, stoppedBecause: "time" }), false);
});
