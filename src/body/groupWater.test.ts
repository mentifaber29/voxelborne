// old3 (docs/phases/old3.md): the crowd's flight looks for 7d's way through the water first (groupWater.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { groupWaterWanted } from "./groupWater";

test("old3: a crowd at hand run from looks for the water's way first; a wave, a group without a crowd, no flight or the knob off do not", () => {
  assert.equal(groupWaterWanted({ flee: true, crowd: 4 }, true), true);
  assert.equal(groupWaterWanted({ flee: true, crowd: 4, wave: 3 }, true), false);
  assert.equal(groupWaterWanted({ flee: true }, true), false);
  assert.equal(groupWaterWanted({ flee: false, crowd: 3 }, true), false);
  assert.equal(groupWaterWanted({ flee: true, crowd: 4 }, false), false);
});
