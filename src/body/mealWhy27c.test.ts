// Round 27c (docs/phases/27c.md): why a body's meal ended with nothing eaten, for the trace's meal_end (food.ts mealEndWhy,
// mealWhyKnobs.trace). z27c's 39 such meals said nothing: the reflexes' meal routine swallowed the reason.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mealEndWhy, mealWhyKnobs } from "./food";

test("mealEndWhy (pure): a cut's reason first, else the error the meal ended with (27c)", () => {
  assert.equal(mealWhyKnobs.trace, process.env.MEALWHY27C?.trim().toLowerCase() !== "off");
  // z27c's cuts (reflexes.ts mealCut's words, the unanswered hit's and a reaction's that took over).
  assert.equal(mealEndWhy("blaze 3.2 blocks away, in reach", new Error("aborted")), "cut: blaze 3.2 blocks away, in reach");
  assert.equal(mealEndWhy("hit with no answer", new Error("aborted")), "cut: hit with no answer");
  assert.equal(mealEndWhy(new Error("fight_cubes: a magma cube at hand"), null), "cut: fight_cubes: a magma cube at hand");
  // Not cut: the error. z27c's two fatal meals (eat_burning's) ended so, as would a body's meal after the stale use.
  assert.equal(mealEndWhy(null, new Error("eating cooked_porkchop failed: Promise timed out.")), "eating cooked_porkchop failed: Promise timed out.");
  assert.equal(mealEndWhy(undefined, "no safe food in the inventory"), "no safe food in the inventory");
  assert.equal(mealEndWhy(null, new Error("x".repeat(300))).length, 160);
});
