// Round 17j (docs/phases/17j.md): after the lava, burning, the bar kept full with the most saturating food, and walled in with
// dangerous mobs about while it burns and is low (burnMeal.ts lavaBurnKnobs), on z17a-s1's numbers and its landing's fixture.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { REPLACEABLE } from "./blocks";
import type { Bot } from "mineflayer";
import { BURN_MARGIN, LAVA_FIRE_MS, burnMealWhy, burningAfterLava, lavaMealWhy, lavaWallsWhy } from "./burnMeal";
import { chooseFood } from "./food";
import { planWalls } from "./walls";
import { readSite, siteLookup } from "./testing/siteFixture";

test("17j burningAfterLava: burning with the last touch of lava within the lava's burn", () => {
  assert.equal(burningAfterLava(true, 0), true);
  assert.equal(burningAfterLava(true, LAVA_FIRE_MS), true);
  // The flag goes a moment late: the slack.
  assert.equal(burningAfterLava(true, LAVA_FIRE_MS + 900), true);
  assert.equal(burningAfterLava(true, LAVA_FIRE_MS + 1500), false);
  // Not burning, no touch known (a blaze's fire, a ghast's ball, a fire block).
  assert.equal(burningAfterLava(false, 1000), false);
  assert.equal(burningAfterLava(true, null), false);
});

test("17j lavaMealWhy: z17a-s1 out of the lava at 9.4: the bar kept full once it is under 20, whatever the fire's hurt to come", () => {
  // escape_lava's pearl landed 1.4 s after the last touch: 9.4 health, food 20 (no meal fits a full bar).
  const run = { burning: true, sinceLavaMs: 1700, health: 9.4, food: 20, hasFood: true };
  assert.equal(lavaMealWhy(run, true), null);
  // The body's own heal at a full bar (1 in 4 s at no saturation) took the bar to 19 at -10.5 s: the meal now.
  assert.match(lavaMealWhy({ ...run, health: 9.5, food: 19, sinceLavaMs: 2900 }, true) ?? "", /the bar kept full with the most saturating food/);
  assert.ok(lavaMealWhy({ ...run, food: 17 }, true));
  // 16v's rule waits for the fire's hurt to come within BURN_MARGIN of the health; this one does not.
  const high = { burning: true, health: 18, food: 19, toCome: 13, hasFood: true };
  assert.ok(18 - 13 > BURN_MARGIN);
  assert.equal(burnMealWhy(high, true), null);
  assert.ok(lavaMealWhy({ burning: true, sinceLavaMs: 2000, health: 18, food: 19, hasFood: true }, true));
  // Not hurt, no food, the burn not the lava's (or over), not burning, the knob off.
  assert.equal(lavaMealWhy({ ...run, food: 19, health: 20 }, true), null);
  assert.equal(lavaMealWhy({ ...run, food: 19, hasFood: false }, true), null);
  assert.equal(lavaMealWhy({ ...run, food: 19, sinceLavaMs: null }, true), null);
  assert.equal(lavaMealWhy({ ...run, food: 19, sinceLavaMs: 20000 }, true), null);
  assert.equal(lavaMealWhy({ ...run, food: 19, burning: false }, true), null);
  assert.equal(lavaMealWhy({ ...run, food: 19 }, false), null);
});

test("17j lavaWallsWhy: burning after the lava at the flight's health with a hostile about, the walls able to close", () => {
  const cube = { name: "magma_cube", distance: 4.6 };
  const run = { burning: true, sinceLavaMs: 2000, health: 9.4, fleeAt: 12, mob: cube, canWall: true };
  assert.match(lavaWallsWhy(run, true) ?? "", /walled in while it burns/);
  // At the flight's health (12 alight) still; above it, none.
  assert.ok(lavaWallsWhy({ ...run, health: 12 }, true));
  assert.equal(lavaWallsWhy({ ...run, health: 12.5 }, true), null);
  // No hostile counted, no walls to close, the burn not the lava's, the knob off.
  assert.equal(lavaWallsWhy({ ...run, mob: null }, true), null);
  assert.equal(lavaWallsWhy({ ...run, canWall: false }, true), null);
  assert.equal(lavaWallsWhy({ ...run, sinceLavaMs: null }, true), null);
  assert.equal(lavaWallsWhy({ ...run, burning: false }, true), null);
  assert.equal(lavaWallsWhy(run, false), null);
});

test("17j: z17a-s1's landing (fixture 17j-z17a-s1-landing): the walls can close there with six blocks", () => {
  const look = siteLookup(readSite("17j-z17a-s1-landing"));
  const lookup = (x: number, y: number, z: number) => look(new Vec3(x, y, z));
  // The pearl's landing (-2080.5, 38.1, 109.4): basalt under the feet, the shelf's step north and west, the drop south.
  assert.equal(look(new Vec3(-2081, 37, 109))?.name, "basalt");
  assert.equal(look(new Vec3(-2081, 38, 109))?.name, "air");
  assert.equal(look(new Vec3(-2081, 31, 114))?.name, "lava");
  const plan = planWalls(lookup, { x: -2081, y: 38, z: 109 }, [], (n) => REPLACEABLE.has(n));
  assert.equal(plan.canClose, true, plan.why);
  assert.equal(plan.toFill, 6, plan.why);
  assert.deepEqual(plan.sides.map((s) => `${s.name} ${s.state}`), ["east fill", "west closed", "south fill", "north fill"]);
});

test("17j: the meal while burning is the one with the most saturation in all (the owner's word: a porkchop's 12.8 before a golden apple's 9.6)", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const registry = require("prismarine-registry")("1.21.11");
  // 1.21.11's data: saturationRatio is twice the food's whole saturation (the order of chooseFood "saturation").
  assert.equal(registry.foodsByName.cooked_porkchop.saturationRatio, 25.6);
  assert.equal(registry.foodsByName.golden_apple.saturationRatio, 19.2);
  const botWith = (names: string[], food = 19): Bot => ({ food, registry, inventory: { slots: [...Array(9).fill(null), ...names.map((name) => ({ name, count: 1 }))] } }) as unknown as Bot;
  // The whole saturation: golden carrot 14.4, porkchop and steak 12.8, rabbit stew 12, mutton 9.6, golden apple 9.6 (fewer
  // points), chicken 7.2, bread 6, sweet berries 0.4.
  const order = ["sweet_berries", "bread", "cooked_chicken", "golden_apple", "cooked_mutton", "rabbit_stew", "cooked_porkchop", "golden_carrot"];
  for (let i = 1; i <= order.length; i++) assert.equal(chooseFood(botWith(order.slice(0, i)), false, "saturation"), order[i - 1], order.slice(0, i).join(", "));
  assert.equal(chooseFood(botWith(["golden_apple", "cooked_porkchop"]), false, "saturation"), "cooked_porkchop");
  // The plain meal's own choice (the least overshoot of the gap) stays as it was: at 19 the bread.
  assert.equal(chooseFood(botWith(["cooked_porkchop", "bread"])), "bread");
});
