// Round 18k (docs/phases/18k.md): the pure halves of wallGap.ts: sealed for the tick, the program's stand.
import assert from "node:assert/strict";
import { test } from "node:test";
import { programStand, sealedForTick } from "./wallGap";

test("18k: sealed for the tick only with no known hostile in reach (knob on); the line's reading with the knob off", () => {
  let asked = 0;
  const inReach = (): boolean => {
    asked += 1;
    return true;
  };
  assert.equal(sealedForTick(true, inReach, true), false, "a blaze in reach through the fence's corner: not sealed");
  assert.equal(sealedForTick(true, () => false, true), true, "nothing in reach: sealed as before");
  assert.equal(sealedForTick(true, inReach, false), true, "the knob off: sealedIn's reading (the line)");
  asked = 0;
  assert.equal(sealedForTick(false, inReach, true), false);
  assert.equal(asked, 0, "the reach read only when the blocks seal the bot");
});

test("18k: walls shut all round with a mob in reach through a gap are no program's stand (knob on); 5j's stand as before", () => {
  assert.equal(programStand(true, true, false, true), true, "helpers.blazeStand's stand: open toward the spawner, the program fights");
  assert.equal(programStand(true, true, true, true), false, "z18f-s7: mc.wait in the break-off's walls, a blaze through the fence's corner");
  assert.equal(programStand(true, true, true, false), true, "the knob off: the line");
  assert.equal(programStand(false, true, true, true), false, "no program: no stand");
});
