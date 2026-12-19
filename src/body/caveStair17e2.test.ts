// Round 17e2 (docs/phases/17e2.md), offline on z17d-s5's place before the model's second mc.digDown (testing/stair17e2.ts):
// why 13n2's cave rule did not stop that stair. Not the start's space (the junction is no cave's: no space was taken out), but
// the order: at the 8th step north the floor under the step is the cave's top and open 5 down, so stepHazard's "an open drop of
// more than 3" (filled with a block, the fill's place walking to a face only the cave shows) and the cave rule (caveAtStep) meet
// at the same step, and the fill came first (descend.ts stairCaveKnobs.beforeFill: the cave rule first).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { caveCellTest, inCaveAt } from "./bareCave";
import { caveFlightKnobs } from "./caveFlight";
import { caveAtStep, stairCaveKnobs } from "./descend";
import { siteLookup } from "./testing/siteFixture";
import { JUNCTION, beforeTheSecondStair } from "./testing/stair17e2";

const look = siteLookup(beforeTheSecondStair());
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => look(new Vec3(x, y, z));
const isCave = caveCellTest(lookup);
const open = (x: number, y: number, z: number): boolean => lookup(x, y, z)?.boundingBox === "empty";

test("17e2: the second stair began at no cave's cell: 13n2's start space took nothing out", () => {
  assert.equal(inCaveAt(isCave, lookup, JUNCTION.x, JUNCTION.y, JUNCTION.z), false);
});

test("17e2: north from the junction the cave rule finds nothing for 7 steps, then the cave's top under the 8th step, an open drop of 5", () => {
  let feet = new Vec3(-7887, 56, 13563);
  const stair = [feet.clone()];
  const own = (c: Vec3): boolean => stair.some((s) => s.x === c.x && s.z === c.z && c.y >= s.y && c.y <= s.y + 2);
  for (let step = 1; step <= 7; step++) {
    const ahead = feet.offset(0, 0, -1);
    assert.equal(caveAtStep(isCave, ahead, own), null, `step ${step} from feet ${feet.y} at z ${feet.z}`);
    assert.equal(inCaveAt(isCave, lookup, feet.x + 0.5, feet.y, feet.z + 0.5), false, `the body on the stair at step ${step}`);
    feet = ahead.offset(0, -1, 0);
    stair.push(feet.clone());
  }
  assert.deepEqual([feet.x, feet.y, feet.z], [-7887, 49, 13556], "where the run's stair stood at 3162 s");
  const ahead = feet.offset(0, 0, -1);
  const into = caveAtStep(isCave, ahead, own);
  assert.ok(into, "the 8th step breaks into the cave");
  assert.deepEqual([into.x, into.y, into.z], [-7887, 47, 13555], "its floor cell, the cave's top");
  // stepHazard's drop: the floor and the 4 under it open, solid under them (more than MAX_DROP 3: "fillable", a floor laid).
  for (let y = 47; y >= 43; y--) assert.ok(open(-7887, y, 13555), `open at y ${y}`);
  assert.equal(open(-7887, 42, 13555), false);
  // The faces a block for that floor could be placed against: none from the stair, the cave's own only (the fill's walk went
  // there through the first stair's opening, 49 nodes "through the open cave" on the server).
  assert.equal(open(-7887, 48, 13555), false, "the step's own cell over it, not dug yet");
});

test("17e2: the switches on by default", () => {
  assert.equal(stairCaveKnobs.beforeFill, process.env.DIGDOWN_CAVE_BEFORE_FILL?.trim().toLowerCase() !== "off");
  assert.equal(caveFlightKnobs.pillar, process.env.CAVE17E_PILLAR?.trim().toLowerCase() !== "off");
});
