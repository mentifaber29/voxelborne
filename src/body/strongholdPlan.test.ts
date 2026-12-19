// 12e: the stronghold search's pure parts (strongholdPlan.ts), on the throws of z11f-s5r (line c39660f, server 5,
// seed mcagent-eval), whose stronghold's locate point is (3680, 11376).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ANGLE_SIGMA,
  across,
  behindAThrow,
  fitLines,
  legToward,
  crossingSpot,
  nearestCorner,
  nextSpiral,
  readEye,
  secondSpot,
  shortChance,
  snapCorner,
  startColumn,
  throwAllowed,
  STRONGHOLD_BLOCKS,
  type EyeLine,
  type XZ
} from "./strongholdPlan";

const CORNER = { x: 3680, z: 11376 };

/** A throw's line from `from` straight at `to` (the eye flies at the corner). */
function lineAt(from: XZ, to: XZ = CORNER, turn = 0): EyeLine {
  const a = Math.atan2(to.z - from.z, to.x - from.x) + turn;
  return { from, dir: { x: Math.cos(a), z: Math.sin(a) } };
}

test("an eye's flight: 12 across is a line toward the stronghold; shorter, it went to the locate point (z11f-s5r's dive at 5 h 29 min)", () => {
  // Throw 1 of z11f-s5r: 12 blocks east and 8 up, a line.
  const one = readEye({ from: { x: 2099.5, y: 64.9, z: 11300.5 }, to: { x: 2111.5, y: 72.9, z: 11301.1 } });
  assert.equal(one.near, null);
  assert.equal(one.dove, false);
  assert.ok(Math.abs(one.travel - 12) < 0.1);
  assert.ok(one.line && Math.abs(one.line.dir.x - 0.9987) < 0.001);
  // At the site (3665.5, 32.9, 11376.5), 4 h 37 min: 12 across, still a line (the corner 14.5 east).
  assert.equal(readEye({ from: { x: 3665.5, y: 32.9, z: 11376.5 }, to: { x: 3677.5, y: 40.9, z: 11376.1 } }).near, null);
  // The dive: from (3675.5, 26.9, 11373.7) down to (3680, 14.8, 11376), 5 across: the corner itself.
  const dive = readEye({ from: { x: 3675.5, y: 26.9, z: 11373.7 }, to: { x: 3680, y: 14.8, z: 11376 } });
  assert.deepEqual(dive.near, CORNER);
  assert.equal(dive.dove, true);
  // Its start: the staircase 2 to 6 east and south of the corner, its middle column at 4, 4.
  assert.deepEqual(startColumn(dive.near!), { x: 3684, z: 11380 });
  // From below y 0 the eye goes up to the point, no dive, still the corner.
  const below = readEye({ from: { x: 3683.5, y: -30, z: 11381.5 }, to: { x: 3680.2, y: -21, z: 11375.9 } });
  assert.deepEqual(below.near, CORNER);
  assert.equal(below.dove, false);
  // A flight that did not move: no line.
  assert.equal(readEye({ from: { x: 0, y: 0, z: 0 }, to: { x: 0.1, y: 5, z: 0.1 } }).line, null);
});

test("the crossing: z11f-s5r's throws 1 and 3 rounded to 3 places gave (3669, 11376), 11 off; unrounded the fit is on the corner", () => {
  const rounded: EyeLine[] = [
    { from: { x: 2099.5, z: 11300.5 }, dir: { x: 0.999, z: 0.048 } },
    { from: { x: 2077.4, z: 11460.4 }, dir: { x: 0.999, z: -0.053 } }
  ];
  const r = fitLines(rounded)!;
  assert.ok(Math.abs(r.x - 3669) < 2 && Math.abs(r.z - 11376) < 2, JSON.stringify(r));
  const exact = fitLines([lineAt({ x: 2099.5, z: 11300.5 }), lineAt({ x: 2077.4, z: 11460.4 })])!;
  assert.ok(Math.hypot(exact.x - CORNER.x, exact.z - CORNER.z) < 0.01, JSON.stringify(exact));
  // 160 across at 1,600 off: the error lies along the lines, a block or two; across them a fraction: the corner is sure
  // from the two throws (the third z11f-s5r's model threw, and those at the site, were not needed).
  assert.ok(exact.sdMajor > 0.5 && exact.sdMajor < 2.5, `sd ${exact.sdMajor}`);
  assert.ok(exact.sdMinor < 0.3, `sd ${exact.sdMinor}`);
  assert.deepEqual(snapCorner(exact), CORNER);
  assert.ok(Math.abs(exact.axis.x) > 0.99, "the worst axis runs east-west, along the lines");
  assert.ok(exact.along.every((t) => t > 1500));
  assert.equal(behindAThrow(exact), false);
  // Parallel lines: none.
  assert.equal(fitLines([lineAt({ x: 0, z: 0 }, { x: 100, z: 0 }), lineAt({ x: 0, z: 50 }, { x: 100, z: 50 })]), null);
  assert.equal(fitLines([lineAt({ x: 0, z: 0 })]), null);
  // A point behind a throw: the lines are not of one stronghold.
  const away = fitLines([lineAt({ x: 0, z: 0 }, { x: 100, z: 100 }), { from: { x: 200, z: 0 }, dir: { x: 0.7071, z: -0.7071 } }])!;
  assert.equal(behindAThrow(away), true);
});

test("the corner from a fit: snapped only when the error leaves no doubt which chunk corner it is", () => {
  const sure = { x: 3682.4, z: 11374.9, sdMajor: 1, sdMinor: 0.2, axis: { x: 1, z: 0 }, along: [] };
  assert.deepEqual(snapCorner(sure), CORNER);
  assert.equal(snapCorner({ ...sure, sdMajor: 3 }), null, "2.4 off and 3 sd: 2.4 + 7.5 > 7");
  assert.equal(snapCorner({ ...sure, x: 3687.5, sdMajor: 0.1 }), null, "7.5 off a corner: half way to the next");
  assert.deepEqual(nearestCorner({ x: 3687.5, z: 11369 }), CORNER);
  // Three throws as the search makes them: the first far west, the second 106 ahead and 106 aside, the third near the
  // crossing off its worst axis; the corner comes out sure.
  const first = lineAt({ x: 2100, z: 11300 });
  const s2 = secondSpot(first, 1);
  assert.ok(Math.abs(across(first, s2) - 106.1) < 0.5, `across ${across(first, s2)}`);
  const two = fitLines([first, lineAt(s2)])!;
  const s3 = crossingSpot(two, s2);
  const off = Math.hypot(s3.x - two.x, s3.z - two.z);
  assert.ok(off >= 4 && off <= 16, `off ${off}`);
  // The third line as the eye flies it (its error at 30 blocks is nothing): the fit is sure.
  const three = fitLines([first, lineAt(s2), lineAt(s3)])!;
  assert.deepEqual(snapCorner(three), CORNER, JSON.stringify(three));
});

test("the fit's error is honest: lines turned by the sigma leave the point within its 2.5 sd", () => {
  // 1,000 line pairs with errors of ANGLE_SIGMA at random: the miss along the worst axis within 2.5 sd in 98 % or more.
  let seed = 7;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const gauss = (): number => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  let inside = 0;
  for (let i = 0; i < 1000; i++) {
    const first = lineAt({ x: 2100, z: 11300 }, CORNER, gauss() * ANGLE_SIGMA);
    const second = lineAt(secondSpot(lineAt({ x: 2100, z: 11300 }), 1), CORNER, gauss() * ANGLE_SIGMA);
    const f = fitLines([first, second])!;
    const miss = Math.abs((CORNER.x - f.x) * f.axis.x + (CORNER.z - f.z) * f.axis.z);
    if (miss <= 2.5 * f.sdMajor) inside++;
  }
  assert.ok(inside >= 980, `${inside} of 1000 within 2.5 sd`);
});

test("the second throw's spot: ahead and to the side at 45 degrees; the legs toward the crossing", () => {
  const first: EyeLine = { from: { x: 0, z: 0 }, dir: { x: 1, z: 0 } };
  const left = secondSpot(first, 1);
  const right = secondSpot(first, -1);
  assert.ok(Math.abs(left.x - 106.07) < 0.01 && Math.abs(left.z - 106.07) < 0.01, JSON.stringify(left));
  assert.ok(Math.abs(right.z + 106.07) < 0.01);
  assert.deepEqual(legToward({ x: 0, z: 0 }, { x: 1000, z: 0 }), { x: 160, z: 0 });
  assert.deepEqual(legToward({ x: 0, z: 0 }, { x: 30, z: 40 }), { x: 30, z: 40 });
});

test("the eyes: the pack's chances (6k) and the throw budget (12 always left for the frames past the needed throws)", () => {
  // 6k's numbers for the owner: two throws, 12 eyes short 1 in 9, 13 1 in 90, 14 never; three: 1 in 6, 1 in 31, 1 in 440.
  assert.ok(Math.abs(1 / shortChance(12, 2) - 9) < 1, `${1 / shortChance(12, 2)}`);
  assert.ok(Math.abs(1 / shortChance(13, 2) - 90) < 10, `${1 / shortChance(13, 2)}`);
  assert.equal(shortChance(14, 2), 0);
  assert.ok(Math.abs(1 / shortChance(12, 3) - 6) < 1);
  assert.ok(Math.abs(1 / shortChance(13, 3) - 31) < 3);
  assert.ok(Math.abs(1 / shortChance(14, 3) - 440) < 40, `${1 / shortChance(14, 3)}`);
  // A throw past the needed ones costs nothing while 13 are carried: 12 are left when it breaks.
  assert.equal(shortChance(13, 1) - shortChance(13, 0), 0);
  assert.equal(throwAllowed(13, false), true);
  assert.equal(throwAllowed(12, false), false);
  assert.equal(throwAllowed(12, true), true);
  assert.equal(throwAllowed(0, true), false);
});

test("the spiral's ways and the stronghold's blocks", () => {
  assert.deepEqual(["north", "east", "south", "west"].map(nextSpiral), ["east", "south", "west", "north"]);
  for (const name of ["stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "infested_stone_bricks", "iron_bars", "oak_door", "end_portal_frame"]) assert.ok(STRONGHOLD_BLOCKS.has(name), name);
  for (const name of ["stone", "deepslate", "deepslate_bricks", "polished_blackstone_bricks", "cobblestone"]) assert.ok(!STRONGHOLD_BLOCKS.has(name), name);
});
