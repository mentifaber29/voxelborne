// Whether a death's things are gone at once (phase 5i, the user's rule): in the lava itself yes,
// burned outside it no, a fall that ended in lava yes, the void yes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { deathLoss } from "./deathLoss";

test("dead in the lava: burned, by the death line or by the feet in lava", () => {
  assert.equal(deathLoss("EvalBot tried to swim in lava", true), "burned");
  assert.equal(deathLoss("EvalBot tried to swim in lava", undefined), "burned", "the line alone");
  assert.equal(deathLoss("EvalBot tried to swim in lava to escape Blaze", false), "burned");
  assert.equal(deathLoss(undefined, true), "burned", "the feet alone, no line yet");
});

test("burned outside the lava: they lie there", () => {
  assert.equal(deathLoss("EvalBot burned to death", false), null);
  assert.equal(deathLoss("EvalBot was burned to a crisp while fighting Blaze", false), null);
  assert.equal(deathLoss("EvalBot went up in flames", false), null);
  assert.equal(deathLoss("EvalBot walked into fire while fighting Blaze", false), null);
  assert.equal(deathLoss("EvalBot was fireballed by Blaze", false), null);
});

test("a fall onto lava: burned; a fall onto ground or a hit off an edge: they lie there; the void: gone", () => {
  assert.equal(deathLoss("EvalBot fell from a high place", true), "burned");
  assert.equal(deathLoss("EvalBot was doomed to fall", true), "burned");
  assert.equal(deathLoss("EvalBot was doomed to fall", false), null);
  assert.equal(deathLoss("EvalBot hit the ground too hard", false), null);
  assert.equal(deathLoss("EvalBot fell out of the world", false), "void");
});

test("the program's death error and the death notice agree (5j): a fire death's things lie there, the lava's burned", async () => {
  const { describeDeath, lossByDeathLine } = await import("./body");
  const at = { x: 1, y: 64, z: 2 };
  assert.equal(lossByDeathLine("EvalBot went up in flames"), null);
  assert.equal(lossByDeathLine("EvalBot walked into fire while fighting Blaze"), null);
  assert.equal(lossByDeathLine("EvalBot tried to swim in lava"), "burned");
  assert.equal(lossByDeathLine("EvalBot fell from a high place", true), "burned");
  assert.match(describeDeath({ position: at, dimension: "the_nether", carried: { bow: 1 }, message: "EvalBot went up in flames" }), /What it carried \(bow 1\) lies at \(1, 64, 2\) for about five minutes\./);
  assert.match(describeDeath({ position: at, dimension: "the_nether", carried: { bow: 1 }, message: "EvalBot tried to swim in lava" }), /burned in the lava at \(1, 64, 2\): gone\./);
  assert.match(describeDeath({ position: at, dimension: "the_nether", carried: { bow: 1 }, message: "EvalBot fell from a high place", inLava: true }), /burned in the lava/);
});
