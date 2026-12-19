// Round 20a5 (docs/phases/20a5.md; the owner's word of 2026-12-05, his 162: "yes, a round; not in bunker for all walls"):
// 20a4's step to the nook's middle (caveFlight.ts offNookMiddle, caveFlightKnobs.nookMiddle) in every caller of 19c's dig-in
// (reflexes.ts digIntoWall), not only the flight from shooters' (`nookMiddleAll`). The pure half: which callers take the step, and
// on z19c-s3's place (the fixture 19c-z19c-s3-cave, read offline from the death world) the held flight's nook two steps west of the
// junction, where the step in against its back leaves the bot 0.2 off the cell's middle by a hair (bunker's own walk from there).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { CAVE_MOUTH_FIGHTS, caveFlightKnobs, caveNookPlan, mouthAgainWanted, offCellMiddle, offNookMiddle } from "./caveFlight";
import { readSite, siteLookup } from "./testing/siteFixture";

function withKnobs<T>(set: Partial<typeof caveFlightKnobs>, f: () => T): T {
  const was = { ...caveFlightKnobs };
  Object.assign(caveFlightKnobs, set);
  try {
    return f();
  } finally {
    Object.assign(caveFlightKnobs, was);
  }
}

test("20a5 the knob: off by default (merged off at the review, the owner decides), beside 20a4's", () => {
  assert.equal(caveFlightKnobs.nookMiddleAll, false);
  assert.equal(caveFlightKnobs.nookMiddle, true);
  assert.equal(caveFlightKnobs.mouthAgain, true);
});

test("20a5 mouthAgainWanted: after the sneak, a striker come into the mouth's cell fought there while fewer than CAVE_MOUTH_FIGHTS were (the drill's `nook` flee 8: two fought, the third zombie in the mouth at the walls)", () => {
  // The drill's rep: two fights done, a zombie in the mouth's cell after the sneak.
  assert.equal(mouthAgainWanted(2, true), true);
  // None in the mouth's cell (flightWay20a's `stand` 2: zombies at hand only): the walls at once.
  assert.equal(mouthAgainWanted(2, false), false);
  // The mouth's fights used up (19c's three): the walls, as before.
  assert.equal(mouthAgainWanted(CAVE_MOUTH_FIGHTS, true), false);
  assert.equal(mouthAgainWanted(0, true), true);
  // The knob off: the fix's first form, the walls right after the sneak.
  withKnobs({ mouthAgain: false }, () => assert.equal(mouthAgainWanted(2, true), false));
});

test("20a5 offNookMiddle by caller: the flight from shooters' as 20a4 built it; the other callers with nookMiddleAll on; nookMiddle off, none", () => {
  const stand = { x: -8588, z: -19187 };
  // Against the back of a nook dug west (stepInto: 0.2 behind the middle, the rock holds the body's side at stand.x + 0.3).
  const back = { x: -8588 + 0.3, z: -19186.5 };
  assert.ok(offCellMiddle(back, stand) > 0.2, "bunker's own walk would start from here");
  // The other callers (shooterFlight false): the step with the knob on, none with it off (the line: 20a4's).
  withKnobs({ nookMiddleAll: true }, () => assert.equal(offNookMiddle(back, stand, false), true));
  withKnobs({ nookMiddleAll: false }, () => assert.equal(offNookMiddle(back, stand, false), false));
  // The flight from shooters' (the default, 20a4's call): the step whatever nookMiddleAll says.
  assert.equal(offNookMiddle(back, stand), true);
  withKnobs({ nookMiddleAll: false }, () => assert.equal(offNookMiddle(back, stand, true), true));
  // 20a4's knob off: none for any caller (the line before 20a4).
  withKnobs({ nookMiddle: false }, () => {
    assert.equal(offNookMiddle(back, stand, true), false);
    assert.equal(offNookMiddle(back, stand, false), false);
  });
  withKnobs({ nookMiddleAll: true }, () => {
    // Near the middle or gone from the nook: none for any caller.
    assert.equal(offNookMiddle({ x: -8587.5, z: -19186.5 }, stand, false), false);
    assert.equal(offNookMiddle({ x: -8585.5, z: -19186.5 }, stand, false), false);
    // Knocked into the mouth's cell (1 off the middle, within 1.5): the step back into the nook.
    assert.equal(offNookMiddle({ x: -8586.5, z: -19186.5 }, stand, false), true);
  });
});

test("20a5 z19c-s3's junction: the held flight's nook two steps west, dug west, its back 0.2 off its middle by a hair", () => {
  const look = siteLookup(readSite("19c-z19c-s3-cave"));
  const lookup = (x: number, y: number, z: number) => look(new Vec3(x, y, z));
  const digMs = (c: { x: number; y: number; z: number }): number => (lookup(c.x, c.y, c.z)?.boundingBox === "block" ? 400 : 0);
  // caveDigIn19c.itest.ts's `held`: the bot at the junction, the zombies at hand.
  const nook = caveNookPlan(lookup, { x: -8585, y: 30, z: -19187 }, [{ x: -8585.5, y: 30, z: -19185.5 }, { x: -8585.5, y: 30, z: -19187.5 }], digMs);
  assert.ok(nook);
  assert.deepEqual(nook.plan.stand, { x: -8588, y: 30, z: -19187 });
  assert.deepEqual({ dx: nook.plan.dx, dz: nook.plan.dz }, { dx: -1, dz: 0 });
  // The step in (endermanGroup.ts stepInto) aims 0.2 behind the middle; the rock at x -8589 stops the body (half 0.3 wide) there.
  const s = nook.plan.stand;
  assert.equal(lookup(s.x - 1, s.y, s.z)?.boundingBox, "block");
  const atBack = { x: s.x - 1 + 1 + 0.3, z: s.z + 0.5 };
  assert.ok(offCellMiddle(atBack, s) > 0.2);
  withKnobs({ nookMiddleAll: true }, () => assert.equal(offNookMiddle(atBack, s, false), true));
});
