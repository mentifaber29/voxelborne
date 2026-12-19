// 12v (z11s-s5, docs/phases/12v.md): the blaze cage's call fills a bar under 18 before the way in (the owner: "it goes into
// the cage with full health"; under 18 the game heals nothing). z11s-s5 called it at health 20 and food 17.
import assert from "node:assert/strict";
import { test } from "node:test";
import { startMealWhy } from "./blazeCage";

test("12v: the bar under 18 at the call is filled before going in, from 18 not (z11s-s5: food 17)", () => {
  // The run's call: health 20, food 17, no saturation.
  assert.match(startMealWhy(17) ?? "", /^the bar at 17, under 18 the game heals nothing: filled before going in/);
  assert.notEqual(startMealWhy(0), null);
  assert.notEqual(startMealWhy(12), null);
  // From 18 the game heals: the cage's own meals as before (when hurt, nothing at hand).
  assert.equal(startMealWhy(18), null);
  assert.equal(startMealWhy(19), null);
  assert.equal(startMealWhy(20), null);
});
