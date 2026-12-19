// Round 12h (docs/phases/12h.md): the walls' meal while burning. z11h-s1 at -7.4 s: walled in at health 6.8, burning 1 a
// second, food 17, the walls' meal the smallest for the gap (8z): a raw porkchop (1.8 saturation), the bar full after it and no
// second meal, dead 6 s later. 12b's rule (the meal that heals while burning at 14 or under) for the walls' own meal too.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { watchHealthLoss } from "./breakOff";
import { chooseFood } from "./food";
import { BURN_MEAL_HEALTH } from "./ghastPin";
import { wallsMealFood } from "./reflexes";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const registry = require("prismarine-registry")("1.21.11");

/** The run's foods at -7.4 s (food 17), its health falling to `health` (the fire's tick a moment ago), alight or not. */
function bot(health: number, burning: boolean, items: Record<string, number> = { cooked_beef: 39, cooked_mutton: 15, cooked_porkchop: 9, porkchop: 3 }): never {
  const slots: Array<{ name: string; count: number } | null> = [null, null, null, null, null];
  for (const [name, count] of Object.entries(items)) slots.push({ name, count });
  const b = Object.assign(new EventEmitter(), { registry, health: 20, food: 17, entity: { metadata: [burning ? 1 : 0] }, inventory: { slots } });
  watchHealthLoss(b as never);
  b.health = health + 1;
  b.emit("health");
  b.health = health;
  b.emit("health");
  return b as never;
}

test("the walls' meal while burning at 14 or under: the most saturation, not the gap's raw porkchop (12h, z11h-s1)", () => {
  assert.equal(BURN_MEAL_HEALTH, 14);
  const run = bot(6.8, true);
  // The line's: the smallest for the gap of 3.
  assert.equal(chooseFood(run), "porkchop");
  // Now: a cooked meat of 12.8 saturation (cooked beef and cooked porkchop give the same).
  const food = wallsMealFood(run);
  assert.ok(food === "cooked_beef" || food === "cooked_porkchop", String(food));
  // At 14 still, at 14.5 not (the gap's rule again).
  assert.ok(wallsMealFood(bot(14, true)) !== undefined);
  assert.equal(wallsMealFood(bot(14.5, true)), undefined);
  // Only raw porkchops carried: those (the most saturation there is).
  assert.equal(wallsMealFood(bot(6.8, true, { porkchop: 3 })), "porkchop");
});

test("the walls' meal not burning: none named, eat's own choice by the gap as before (12h)", () => {
  assert.equal(wallsMealFood(bot(6.8, false)), undefined);
  assert.equal(chooseFood(bot(6.8, false)), "porkchop");
});
