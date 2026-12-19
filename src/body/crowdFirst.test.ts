// Round chk3 (docs/phases/chk3.md): the guard gives way to the crowd's break-off only where the break-off holds, and only with
// the knob on (off: the guard first, as before chk3).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { crowdFirstKnobs, guardGivesWay } from "./crowdFirst";

afterEach(() => {
  crowdFirstKnobs.overGuard = true;
});

test("chk3: the guard gives way to the crowd's break-off where it holds", () => {
  assert.equal(guardGivesWay(true), true, "the break-off holds: its walls first");
  assert.equal(guardGivesWay(false), false, "it does not hold (one shooter known, no walls to put up): the guard as before");
  crowdFirstKnobs.overGuard = false;
  assert.equal(guardGivesWay(true), false, "the line of before: the guard first");
});
