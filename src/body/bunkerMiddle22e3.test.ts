// Round 22e3 (docs/phases/22e3.md): the pure decision of bunker's sneak to the middle (bunkerMiddle.ts bunkerSneakWanted), on the
// offsets the round's first job logged at bunker's plan in z22e's nook (spawnerCave22e.itest.ts `nook`, 22e2's fix): reps 2 and 4
// over the edge after the walk (0.27 west, 0.28 north; rep 2's west side refused three times as the bot's own body), reps 1 and
// 3 within it (0.10, 0.12); the drill's case `edgerun` (the run in up the step) left the line's body 0.21 to 0.25 off in 7 of 8.
// Over KNOCK_OFF the box is in the next cell, the click there refused (wayOut.ts placeRefusal); within it no column but the
// cell's own, and no sneak (the owner's 162: bunker's walk stays for all other walls).
import assert from "node:assert/strict";
import { test } from "node:test";
import { bunkerMiddleKnobs, bunkerSneakWanted } from "./bunkerMiddle";
import { KNOCK_OFF } from "./walls";
import { boxColumns, placeRefusal } from "./wayOut";

/** The walls' cell of rep 2 (1037, -11, -92) and the bot's spot at `dx`, `dz` off its middle. */
const FEET = { x: 1037, y: -11, z: -92 };
const at = (dx: number, dz: number) => ({ x: FEET.x + 0.5 + dx, y: FEET.y, z: FEET.z + 0.5 + dz });
const air = () => ({ name: "air" }) as never;

function withKnob<T>(on: boolean, f: () => T): T {
  const was = bunkerMiddleKnobs.on;
  bunkerMiddleKnobs.on = on;
  try {
    return f();
  } finally {
    bunkerMiddleKnobs.on = was;
  }
}

test("22e3: the knob is on by default (BUNKER22E3=off is the line)", () => {
  if (process.env.BUNKER22E3 === undefined) assert.equal(bunkerMiddleKnobs.on, true);
});

test("22e3 bunkerSneakWanted: the box over the cell's edge after bunker's walk (z22e's nook, reps 2 and 4) takes the sneak; within KNOCK_OFF (reps 1 and 3) none", () => {
  withKnob(true, () => {
    assert.equal(bunkerSneakWanted(at(-0.27, 0), FEET, true), true, "rep 2: 0.27 west");
    assert.equal(bunkerSneakWanted(at(0.12, -0.28), FEET, true), true, "rep 4: 0.28 north");
    assert.equal(bunkerSneakWanted(at(-0.21, 0), FEET, true), true, "the case edgerun's line: 0.21 west, three clicks refused");
    assert.equal(bunkerSneakWanted(at(0, 0.1), FEET, true), false, "rep 1: 0.10");
    assert.equal(bunkerSneakWanted(at(0.12, 0), FEET, true), false, "rep 3: 0.12");
    assert.equal(bunkerSneakWanted(at(KNOCK_OFF - 0.01, -(KNOCK_OFF - 0.01)), FEET, true), false, "just within KNOCK_OFF: still in its cell");
  });
});

test("22e3 bunkerSneakWanted: not in the air (the walk's landing first), and the knob off is the line", () => {
  withKnob(true, () => assert.equal(bunkerSneakWanted(at(-0.27, 0), FEET, false), false));
  withKnob(false, () => {
    assert.equal(bunkerSneakWanted(at(-0.27, 0), FEET, true), false);
    assert.equal(bunkerSneakWanted(at(0.12, -0.28), FEET, true), false);
  });
});

test("22e3: over KNOCK_OFF the body is in the next cell and a click there is refused as the bot's own body (rep 2's west side); within it only its own column", () => {
  const west = { x: FEET.x - 1, y: FEET.y, z: FEET.z };
  assert.deepEqual(boxColumns(at(-0.27, 0)).sort(), [[FEET.x - 1, FEET.z], [FEET.x, FEET.z]].sort());
  assert.match(placeRefusal(air, at(-0.27, 0), west) ?? "", /is where the bot's own body is/);
  assert.deepEqual(boxColumns(at(-KNOCK_OFF, 0)), [[FEET.x, FEET.z]]);
  assert.equal(placeRefusal(air, at(-KNOCK_OFF, 0), west), null);
  assert.equal(placeRefusal(air, at(-0.12, 0), west), null);
});
