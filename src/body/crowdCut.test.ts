// old3 (docs/phases/old3.md): the carry of 5r's crowd cut into the next tick's group read (crowdCut.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { CROWD_CUT_CARRY_MS, crowdCutCarried, crowdCutCarries, crowdCutWide } from "./crowdCut";

test("old3: 5r's cut is carried for a crowd at hand, not for a wave nor for a group without a crowd, nor with the knob off", () => {
  assert.equal(crowdCutCarried({ crowd: 3 }, true), true);
  assert.equal(crowdCutCarried({ crowd: 4, wave: 3 }, true), false);
  assert.equal(crowdCutCarried({}, true), false);
  assert.equal(crowdCutCarried({ crowd: 3 }, false), false);
});

test("old3: a crowd cut is carried within CROWD_CUT_CARRY_MS of it only", () => {
  const cut = 10_000;
  assert.equal(crowdCutCarries(cut, cut + 250, true), true);
  assert.equal(crowdCutCarries(cut, cut + CROWD_CUT_CARRY_MS, true), true);
  assert.equal(crowdCutCarries(cut, cut + CROWD_CUT_CARRY_MS + 1, true), false);
  assert.equal(crowdCutCarries(null, cut, true), false);
  assert.equal(crowdCutCarries(cut, cut + 250, false), false);
});

test("old3: the tick's flight goes by its own read where it flees, else by the carried cut's read, within the window only", async () => {
  const { flightRead } = await import("./crowdCut");
  const own = { flee: false, tag: "own" };
  const fleeing = { flee: true, tag: "fleeing" };
  const cut = { flee: true, tag: "cut" };
  assert.equal(flightRead(fleeing, cut, 0, 250, true).tag, "fleeing");
  assert.equal(flightRead(own, cut, 0, 250, true).tag, "cut");
  assert.equal(flightRead(own, cut, 0, CROWD_CUT_CARRY_MS + 1, true).tag, "own");
  assert.equal(flightRead(own, null, 0, 250, true).tag, "own");
  assert.equal(flightRead(own, cut, null, 250, true).tag, "own");
  assert.equal(flightRead(own, cut, 0, 250, false).tag, "own");
});

test("old3: 5r's cut reads the crowd wider only while the defend runs, and not with the knob off", () => {
  assert.equal(crowdCutWide("defend", true), true);
  assert.equal(crowdCutWide("fight_close", true), false);
  assert.equal(crowdCutWide("guard", true), false);
  assert.equal(crowdCutWide(undefined, true), false);
  assert.equal(crowdCutWide("defend", false), false);
});
