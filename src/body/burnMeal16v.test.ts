// Round 16v (docs/phases/16v.md): the meal first while burning (burnMeal.ts) on z16a-s1r's numbers; 12w's way down the column
// only with the time for it (ghastColumn.ts columnInTime).
import assert from "node:assert/strict";
import { test } from "node:test";
import { BURN_MARGIN, FIRE_UNKNOWN_MS, burnMealKnobs, burnMealWhy, fireHurtToCome } from "./burnMeal";
import { Vec3 } from "vec3";
import { COLUMN_DIG_MS, COLUMN_IN_TIME_MS, COLUMN_OFF_DEPTH, columnDepth, columnInTime, columnKnobs } from "./ghastColumn";
import { readSite, siteLookup } from "./testing/siteFixture";

test("16v fireHurtToCome: 1 a second of the burn left after the last touch of lava (15 s) or a fire block (8 s)", () => {
  assert.equal(fireHurtToCome(false, 0, 0), 0);
  // Out of the lava now: the game's 15 s.
  assert.equal(fireHurtToCome(true, 0, null), 15);
  // The run: escape_lava's step out 0.2 s after its last touch, 13 health.
  assert.equal(fireHurtToCome(true, 200, null), 15);
  assert.equal(fireHurtToCome(true, 6500, null), 9);
  // A fire block's 8 s; the longer burn counts.
  assert.equal(fireHurtToCome(true, null, 2000), 6);
  assert.equal(fireHurtToCome(true, 10000, 1000), 7);
  assert.equal(fireHurtToCome(true, 3000, 1000), 12);
  // At the end of the burn, still burning by the flag: 1.
  assert.equal(fireHurtToCome(true, 15400, null), 1);
  // Burning with no touch within its burn (a ghast's ball, a blaze's): a fire block's.
  assert.equal(fireHurtToCome(true, null, null), FIRE_UNKNOWN_MS / 1000);
  assert.equal(fireHurtToCome(true, 60000, null), FIRE_UNKNOWN_MS / 1000);
});

test("16v burnMealWhy: burning with the fire's hurt to come at the health, under a full bar, food carried", () => {
  const run = { burning: true, health: 13.6, food: 15, toCome: 15, hasFood: true };
  // z16a-s1r out of the lava at 13.6, food 15, 15 to come: the meal (the fire alone takes 15).
  assert.match(burnMealWhy(run, true) ?? "", /the meal that heals first/);
  // The run's second break_off at 5.5 with about 8 to come.
  assert.ok(burnMealWhy({ ...run, health: 5.5, toCome: 8 }, true));
  // Within the margin over the fire's hurt: the meal; beyond it, the plain meal's rules.
  assert.ok(burnMealWhy({ ...run, health: 15 + BURN_MARGIN }, true));
  assert.equal(burnMealWhy({ ...run, health: 15 + BURN_MARGIN + 0.5 }, true), null);
  assert.equal(burnMealWhy({ ...run, health: 20 }, true), null);
  // A full bar heals by itself (no meal fits), none carried, not burning, the knob off.
  assert.equal(burnMealWhy({ ...run, food: 20 }, true), null);
  assert.equal(burnMealWhy({ ...run, hasFood: false }, true), null);
  assert.equal(burnMealWhy({ ...run, burning: false }, true), null);
  assert.equal(burnMealWhy(run, false), null);
  assert.equal(burnMealKnobs.meal, true);
  assert.equal(burnMealKnobs.quiet, true);
});

test("16v columnInTime: a column of one block first only with the ball's burst far enough off for a dig and the swing", () => {
  assert.ok(COLUMN_IN_TIME_MS > COLUMN_DIG_MS);
  // The drill at the pool's rim (one block down, the pool beside stops a second): under a ball due in about a second, the hit back.
  assert.equal(columnInTime(1000, 1, true), false);
  assert.equal(columnInTime(COLUMN_IN_TIME_MS - 1, 1, true), false);
  assert.equal(columnInTime(COLUMN_IN_TIME_MS, 1, true), true);
  // 12w's pillar (17 down to its slope): the column first, whatever the ball's time, as 12w had it.
  assert.equal(columnInTime(0, COLUMN_OFF_DEPTH, true), true);
  assert.equal(columnInTime(400, 17, true), true);
  // The knob off: 12w's rule as it was.
  assert.equal(columnInTime(0, 1, false), true);
  assert.equal(columnKnobs.inTime, true);
});

test("16v columnDepth: one block at z16a-s1r's stand by the pool (its lava beside stops a second), none on flat ground", () => {
  const f = siteLookup(readSite("16v-z16a-s1r-delta"));
  const lookup = (p: Vec3) => f(p) as never;
  const resistance = (name: string): number => (name === "basalt" ? 4.2 : name === "netherrack" ? 0.4 : 6);
  // The run's stand after fight_cubes (-181.8, 60, 2134.2): the cell north open down to the pool.
  assert.equal(columnDepth(lookup, new Vec3(-182, 60, 2134), 20, resistance), 1);
});
