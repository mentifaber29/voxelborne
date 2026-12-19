// Round 22d2 (docs/phases/22d2.md): the walks into a fireball's cloud in 22d's drill (its open points 5 and 6) and the enderman
// left unanswered in the portal fight (the coordinator's review of 22d), as pure decisions, each against its knob's line: a step
// deeper into a cloud from its room (breath.ts deeperIn, breathKnobs.noDeeper), a step down into one (stepDownIntoCloud,
// breathKnobs.stepDown), the sprint's first jump under one (fireball.ts jumpIntoCloud, sprintKnobs.underCloud), an item in or
// by one as a gathering's goal (loot.ts gatherPlan, gatherKnobs.clearOfClouds) and the striker the portal fight answers first
// (dragonFight.ts portalStrikerFought, portalFightKnobs.striker). The pathfinder's own planning with them: cloudPaths.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { BREATH_FORBIDDEN, BREATH_STEP_COST, breathKnobs, cloudStepCost, deeperIn, inCloud, stepDownIntoCloud, type BreathCloud } from "./breath";
import { jumpIntoCloud } from "./fireball";
import { gatherPlan, type Loot } from "./loot";
import { portalStrikerFought } from "./dragonFight";

/** A fireball's cloud (it grows 4 in 30 s) of this radius at (x, y, z). */
const fireball = (x: number, y: number, z: number, radius: number): BreathCloud => ({ id: 7, position: new Vec3(x, y, z), radius, growth: 4 / 30 });

/** Runs `f` with breathKnobs.noDeeper set to `on`, and puts it back. */
function noDeeper<T>(on: boolean, f: () => T): T {
  const was = breathKnobs.noDeeper;
  breathKnobs.noDeeper = on;
  try {
    return f();
  } finally {
    breathKnobs.noDeeper = was;
  }
}

test("22d2 noDeeper: from a cloud's room, out of the cloud, no step deeper into its reach (eval line run 4 at 282.7 s)", () => {
  // The cloud 39521 at (7.1, 61, 4.5), radius about 6.1 when the walk to the waiting spot began; the bot at (11.7, 61, -0.3),
  // 6.65 from its middle: in its room, out of it; the way's landing at (7, 61, -1), 5.0 from its middle.
  const c = fireball(7.1, 61, 4.5, 6.1);
  const feet = { x: 11.7, y: 61, z: -0.3 };
  assert.ok(!inCloud(c, feet), "the bot out of the cloud");
  const landing = { x: 7, y: 61, z: -1 };
  assert.ok(deeperIn(c, { x: 7.5, y: 61, z: -0.5 }, feet));
  assert.equal(noDeeper(false, () => cloudStepCost([c], landing, feet)), BREATH_STEP_COST, "the line: 20 a step, so the way went in");
  assert.equal(noDeeper(true, () => cloudStepCost([c], landing, feet)), BREATH_FORBIDDEN);
  // The room's cells no deeper than the feet: 20 a step, as before.
  assert.equal(noDeeper(true, () => cloudStepCost([c], { x: 12, y: 61, z: 0 }, feet)), BREATH_STEP_COST);
  // In the cloud: its way out as before, a step deeper too costs 20 (the way out may need one).
  const inside = { x: 9.5, y: 61, z: 0.5 };
  assert.ok(inCloud(c, inside));
  assert.equal(noDeeper(true, () => cloudStepCost([c], { x: 8, y: 61, z: 1 }, inside)), BREATH_STEP_COST);
  // Over its flat box (the fight's own blocks at 61, the feet at 62): out of it, as before.
  assert.equal(noDeeper(true, () => cloudStepCost([c], { x: 9, y: 62, z: -1 }, feet)), 0);
  // Far off: forbidden either way, as before.
  assert.equal(noDeeper(false, () => cloudStepCost([c], landing, { x: 20, y: 61, z: -0.3 })), BREATH_FORBIDDEN);
});

test("22d2 noDeeper: the walk back after a dodge, in the room of the fresh cloud where the fireball burst (z22d line run 4 at 576 s)", () => {
  // A fresh cloud (radius 3) at the waiting spot; the dodge left the bot 4.1 from where it burst; the spot 0.8 from its middle.
  const c = fireball(15.1, 61.2, 0, 3);
  const feet = { x: 11, y: 61, z: 0.3 };
  assert.ok(!inCloud(c, feet));
  const toSpot = { x: 14, y: 61, z: 0 };
  assert.equal(noDeeper(false, () => cloudStepCost([c], toSpot, feet)), BREATH_STEP_COST);
  assert.equal(noDeeper(true, () => cloudStepCost([c], toSpot, feet)), BREATH_FORBIDDEN);
});

test("22d2 stepDown: a diagonal step down and a dig down that land in a cloud the bot is not in (eval F runs 4 and 2)", () => {
  // eval F run 4 at 414 s: the bot at feet 64 a block over the middle of the cloud 53761 (4.1, 63, 7.8), radius 6; the step from
  // (2, 64, 6) diagonally down to (3, 63, 5).
  const c = fireball(4.1, 63, 7.8, 6);
  const feet = { x: 2.6, y: 64, z: 6.5 };
  assert.ok(!inCloud(c, feet), "over its flat box");
  assert.equal(stepDownIntoCloud([c], { x: 2, y: 64, z: 6 }, { x: 3, y: 63, z: 5 }, feet), true);
  assert.equal(stepDownIntoCloud([c], { x: 2, y: 64, z: 6 }, { x: 3, y: 64, z: 5 }, feet), false, "on the level: the pathfinder's own cells");
  assert.equal(stepDownIntoCloud([c], { x: 2, y: 64, z: 6 }, { x: 3, y: 65, z: 5 }, feet), false, "up");
  assert.equal(stepDownIntoCloud([c], { x: 20, y: 64, z: 6 }, { x: 21, y: 63, z: 5 }, feet), false, "far from it");
  assert.equal(stepDownIntoCloud([c], { x: 2, y: 64, z: 6 }, { x: 3, y: 63, z: 5 }, { x: 3.5, y: 63, z: 6.5 }), false, "in it already: its way out");
  // A dig down off a pillar at 65 beside the cloud 51997 (7.3, 62, -7.1), radius 3.8 (eval F run 2 at 82 s): through 62.
  const d = fireball(7.3, 62, -7.1, 3.8);
  assert.equal(stepDownIntoCloud([d], { x: 9, y: 65, z: -9 }, { x: 9, y: 61, z: -9 }, { x: 9, y: 65, z: -8.6 }), true);
  assert.equal(stepDownIntoCloud([d], { x: 9, y: 65, z: -9 }, { x: 9, y: 64, z: -9 }, { x: 9, y: 65, z: -8.6 }), false, "a block down, over its box");
});

test("22d2 underCloud: the sprint's first jump under a cloud lying 2 up lifts the body into its reach (eval F run 4 at 211.6 s)", () => {
  // The cloud 53531 at (6.4, 63, -7.3), radius 4, on the slope; the bot at (9.6, 61, -6.8), 3.2 across, 2 under its y.
  const c = fireball(6.4, 63, -7.3, 4);
  const feet = { x: 9.6, y: 61, z: -6.8 };
  assert.ok(!inCloud(c, feet), "standing: out of it, under its box");
  assert.ok(inCloud(c, { ...feet, y: 61.4 }), "feet at 61.4, as at the hurt: in it");
  assert.equal(jumpIntoCloud([c], feet), true);
  assert.equal(jumpIntoCloud([c], { ...feet, y: 59 }), false, "4 under it: the jump's top stays under its box");
  assert.equal(jumpIntoCloud([c], { x: 16, y: 61, z: -6.8 }), false, "beside it, out of its radius");
  assert.equal(jumpIntoCloud([c], { x: 7, y: 63, z: -7 }), false, "in it: its own way out");
  assert.equal(jumpIntoCloud([], feet), false);
});

test("22d2 clearOfClouds: an item in a cloud or by a growing one is no gathering's goal; one clear of them is (z21a line run 1)", () => {
  const now = 1_000_000;
  const item = (id: number, x: number, y: number, z: number): Loot => ({ id, name: "ender_pearl", count: 1, position: { x: x + 0.5, y, z: z + 0.5 }, dimension: "the_end", seenAt: now - 5000, goal: false });
  // 399.3 s: the item at (-11, 62, 2), 2.8 from the middle of the cloud 55633 (-12.2, 62, 0.3), radius 6.1; 447.1 s: at (-11, 63,
  // 9), 4.6 from the middle of the cloud 55719 (-6.3, 63, 7.7), radius 3.5 and growing. One clear of both, at (0, 62, -14).
  const inIt = item(1, -11, 62, 2);
  const byIt = item(2, -11, 63, 9);
  const clear = item(3, 0, 62, -14);
  const here = { x: -6.2, y: 62, z: -10.6 };
  const clouds = [fireball(-12.2, 62, 0.3, 6.1), fireball(-6.3, 63, 7.7, 3.5)];
  assert.deepEqual(gatherPlan([inIt, byIt, clear], here, now).map((l) => l.id).sort(), [1, 2, 3], "the line: all three");
  assert.deepEqual(gatherPlan([inIt, byIt, clear], here, now, new Map(), clouds).map((l) => l.id), [3]);
  // Two under a cloud's y or one over it: out of it (breath.ts clearOf).
  assert.deepEqual(gatherPlan([item(4, -11, 60, 2), item(5, -11, 64, 2)], here, now, new Map(), clouds).map((l) => l.id).sort(), [4, 5]);
});

test("22d2 striker: the portal fight fights a mob at hand that struck first, with a shield; never the dragon", () => {
  assert.equal(portalStrikerFought({ name: "enderman" }, true, true), true);
  assert.equal(portalStrikerFought({ name: "endermite" }, true, true), true);
  assert.equal(portalStrikerFought({ name: "ender_dragon" }, true, true), false);
  assert.equal(portalStrikerFought({ name: "enderman" }, false, true), false, "no shield carried: the line's");
  assert.equal(portalStrikerFought({ name: "enderman" }, true, false), false, "the knob off: the line's");
  assert.equal(portalStrikerFought(null, true, true), false);
});
