// Round 16p (docs/phases/16p.md): the strip mine's stair started again a few blocks on (stripPlan.ts restartWhy,
// restartStand, restartWays), in memory. z16f-s7 (the line ad423e5a): its stair stopped at an open cave at y 33, at water
// round its step at y 53 and y 62, on a perch at its start, and each stop ended the call. Which stops start the stair again
// (the run's own words), the stand a few blocks on (the n-th n x 5 off every stop so far, the nearest walk), the ways
// from it (away from the stops, never the way back up the stair), and the real places of the fixtures as the server test
// lays them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { caveCellTest } from "./bareCave";
import { siteLookup, readSite } from "./testing/siteFixture";
import { COMPASS, RESTART_AWAY, STAIR_LEG, STAIR_RESTARTS, compassOf, restartStand, restartWays, restartWhy, type Dir, type StandCandidate } from "./stripPlan";
import { PICKAXE_RESERVE } from "./caves";

test("16p: the run's stops of the stair that start it again, and those that do not", () => {
  // 20.9 min: water all round at y 53 (digDown's words, its tried).
  const water = {
    stoppedBecause: "every direction is blocked here: north: water at (-13022, 51, -1219); south: water at (-13022, 51, -1218); east: water at (-13021, 51, -1218); west: water at (-13022, 51, -1218); go back up the stair a few steps and dig down from there another way",
    tried: [{ problem: "water at (-13022, 51, -1219)" }, { problem: "water at (-13022, 51, -1218)" }, { problem: "water at (-13021, 51, -1218)" }, { problem: "water at (-13022, 51, -1218)" }]
  };
  assert.equal(restartWhy(water), "water");
  // 15.5 min: the step refused at an open cave out of full gear (10d's cave on the result).
  assert.equal(restartWhy({ stoppedBecause: "could not step down to (-12978, 32, -1259) (missing_kit: step down to (-12978, 32, -1259): refused, its way goes into an open cave at (-12978, 32, -1259) ...)", cave: true }), "cave");
  // 31.5 min: digDown's refusal at the start on a perch, and its stop on a perch on the way.
  assert.equal(restartWhy({ error: { code: "cannot_dig", message: "digDown digs a staircase into the ground, and the bot stands on a perch with a fall of up to 4 blocks on 2 sides: come down first (mc.pillar(-n) digs down a tower, goTo walks off a bridge)" } }), "perch");
  assert.equal(restartWhy({ stoppedBecause: "the bot stands on a perch with a fall of up to 5 blocks on 2 sides, where a step down would be a fall" }), "perch");
  // The server test's water62 (a cave under the new stair's foot at y 45): open space under the step every way, its floors
  // laid and still open.
  assert.equal(restartWhy({ stoppedBecause: "every direction is blocked here: south: an open drop of more than 3 blocks below (-13354, 45, -1524); north: an open drop of more than 3 blocks below (-13353, 44, -1525); east: ...", tried: [{ problem: "an open drop of more than 3 blocks below (-13354, 45, -1524)" }, { problem: "an open drop of more than 3 blocks below (-13353, 44, -1525)" }, { problem: "an open drop of more than 3 blocks below (-13352, 44, -1524)" }, { problem: "lava below (-13354, 44, -1524)" }] }), "drop");
  // Not this round's: lava all round, the step limit, an attack, a step that did not happen, other errors.
  assert.equal(restartWhy({ stoppedBecause: "every direction is blocked here: north: lava at (1, 2, 3); south: lava at (1, 2, 4); east: lava below (2, 1, 3); west: lava at (0, 2, 3)", tried: [{ problem: "lava at (1, 2, 3)" }, { problem: "lava at (1, 2, 4)" }, { problem: "lava below (2, 1, 3)" }, { problem: "lava at (0, 2, 3)" }] }), null);
  assert.equal(restartWhy({ stoppedBecause: "the step limit of 10" }), null);
  assert.equal(restartWhy({ stoppedBecause: "under attack: 2 hits by zombie in 1.2 s ..." }), null);
  assert.equal(restartWhy({ stoppedBecause: "could not step down to (1, 2, 3) (failed: no path)" }), null);
  assert.equal(restartWhy({ error: { code: "timeout", message: "digging stone did not finish within 6 s" } }), null);
  assert.equal(restartWhy({ error: { code: "cannot_dig", message: "bedrock at (1, -60, 3) cannot be dug" } }), null);
  // Water among lava and drops: the water's.
  assert.equal(restartWhy({ stoppedBecause: "every direction is blocked here: north: lava at (1, 2, 3); south: water at (1, 1, 4)", tried: [{ problem: "lava at (1, 2, 3)" }, { problem: "water at (1, 1, 4)" }] }), "water");
});

test("16p: the stand a few blocks on: the n-th n x 5 off every stop so far, the nearest walk that fits", () => {
  // A stair north from (0, 70, 0): its feet's cells one north and one down a step; the stop at its foot (0, 50, -20).
  const stair: StandCandidate[] = [];
  for (let k = 0; k <= 20; k++) stair.push({ at: { x: 0, y: 70 - k, z: -k }, walk: 20 - k });
  const stop = { x: 0, y: 50, z: -20 };
  const all = (): boolean => true;
  assert.equal(RESTART_AWAY, 5);
  assert.deepEqual(restartStand(stair, stop, [], 1, all)?.at, { x: 0, y: 55, z: -15 });
  assert.deepEqual(restartStand(stair, stop, [], 2, all)?.at, { x: 0, y: 60, z: -10 });
  assert.deepEqual(restartStand(stair, stop, [], 3, all)?.at, { x: 0, y: 65, z: -5 });
  // Too short a stair for the n-th: none (the caller walks up to its top and looks round from there).
  assert.equal(restartStand(stair, stop, [], 5, all), null);
  // A stop before at (0, 56, -14): the stands within n x 5 of it are out too (the second new start 10 off both).
  assert.deepEqual(restartStand(stair, stop, [{ x: 0, y: 56, z: -14 }], 1, all)?.at, { x: 0, y: 61, z: -9 });
  assert.deepEqual(restartStand(stair, stop, [{ x: 0, y: 56, z: -14 }], 2, all)?.at, { x: 0, y: 66, z: -4 });
  // What does not fit (a perch, no floor, at the level) is passed over.
  assert.deepEqual(restartStand(stair, stop, [], 1, (p) => p.y !== 55)?.at, { x: 0, y: 56, z: -14 });
  // Off the stair on open ground: the nearest walk wins, not the nearest place.
  const ground: StandCandidate[] = [{ at: { x: 6, y: 70, z: -20 }, walk: 30 }, { at: { x: -7, y: 70, z: -18 }, walk: 9 }];
  assert.deepEqual(restartStand(ground, stop, [], 1, all)?.at, { x: -7, y: 70, z: -18 });
});

test("16p: the new stair's ways: away from the stops, never toward them, never the way back up its stair", () => {
  // On the stair north, 5 steps back up from the stop: south is the way back up (its floor the step's over it), north toward
  // the stop: east and west, the stair's sides.
  const stop = { x: 0, y: 50, z: -20 };
  const stand = { x: 0, y: 55, z: -15 };
  const backUnder = (w: Dir): boolean => w.x === COMPASS.south.x && w.z === COMPASS.south.z;
  assert.deepEqual(restartWays(stand, [stop], backUnder).map(compassOf).sort(), ["east", "west"]);
  // A second stop east of the first: west first, east toward it no more.
  const ways2 = restartWays({ x: 0, y: 60, z: -10 }, [stop, { x: 6, y: 50, z: -15 }], backUnder).map(compassOf);
  assert.equal(ways2[0], "west");
  assert.ok(!ways2.includes("south") && !ways2.includes("north"), ways2.join(","));
  // The server test's water62: from (-13354, 56, -1535), the stops (-13342, 62, -1543) and the cave's (-13353, 45, -1525) 10
  // south: south (98 degrees from the middle's away, let through by awayWays) heads at the second; west first, south never.
  const w62 = restartWays({ x: -13354, y: 56, z: -1535 }, [{ x: -13342, y: 62, z: -1543 }, { x: -13353, y: 45, z: -1525 }], () => false).map(compassOf);
  assert.equal(w62[0], "west");
  assert.ok(!w62.includes("south") && !w62.includes("east"), w62.join(","));
  // On open ground (no stair): straight away from the stop first.
  assert.deepEqual(restartWays({ x: 8, y: 70, z: 0 }, [{ x: 0, y: 69, z: 0 }], () => false).map(compassOf)[0], "east");
});

test("16p: the stair's legs wear a pickaxe by less than the strip mine's reserve, and the new starts are bounded", () => {
  // Three cells a step: a leg of STAIR_LEG steps digs at most 3 x STAIR_LEG blocks, under PICKAXE_RESERVE (40) left before it.
  assert.ok(3 * STAIR_LEG < PICKAXE_RESERVE, `${3 * STAIR_LEG} >= ${PICKAXE_RESERVE}`);
  assert.equal(STAIR_RESTARTS, 3);
});

test("16p: the fixtures hold the run's places: the stair's cave at y 33, the water under y 53 and y 62, the perch", () => {
  // The cave (15.5 min): the refused step's cells filled again (10d: cobblestone) at (-12978, 32..33, -1259), the stair open
  // from the server test's start (-12978, 43, -1254) down, an open cave under its foot (8u's test, as the walk veto reads it).
  const cave = readSite("16p-z16f-s7-cave");
  const lc = siteLookup(cave);
  const name = (l: ReturnType<typeof siteLookup>, x: number, y: number, z: number): string | undefined => l(new Vec3(x, y, z))?.name;
  assert.equal(name(lc, -12978, 33, -1259), "cobblestone");
  assert.equal(name(lc, -12978, 32, -1259), "cobblestone");
  for (const y of [43, 44, 45]) assert.equal(name(lc, -12978, y, -1254), "air", `(-12978, ${y}, -1254)`);
  const isCave = caveCellTest((x, y, z) => lc(new Vec3(x, y, z)));
  let caveCells = 0;
  for (let y = 25; y <= 31; y++) for (let z = -1264; z <= -1252; z++) for (let x = -12985; x <= -12972; x++) if (isCave(x, y, z)) caveCells++;
  assert.ok(caveCells > 200, `${caveCells} cave cells under the stair's foot`);
  // The water at y 53 (20.9 min): the stair's foot (-13022, 53, -1218) dry, water at y 51 under every way.
  const w53 = siteLookup(readSite("16p-z16f-s7-water53"));
  assert.equal(name(w53, -13022, 53, -1218), "air");
  for (const [x, z] of [[-13022, -1219], [-13022, -1218], [-13021, -1218]]) assert.equal(name(w53, x, 51, z), "water", `(${x}, 51, ${z})`);
  // The water at y 62 (30.4 min): the stream beside the stair's foot.
  const w62 = siteLookup(readSite("16p-z16f-s7-water62"));
  assert.equal(name(w62, -13344, 62, -1543), "water");
  // The perch (31.5 min): snow over dirt at (-13428, 69, -1431), a fall of 4 or more on two sides; the run's later stair
  // from (-13430, 69, -1437) not in the place (put back as the seed makes it).
  const perch = siteLookup(readSite("16p-z16f-s7-perch"));
  assert.equal(name(perch, -13428, 68, -1431), "grass_block");
  const open = (x: number, y: number, z: number): boolean => perch(new Vec3(x, y, z))?.boundingBox === "empty";
  let falls = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const [x, z] = [-13428 + dx, -1431 + dz];
    if (!open(x, 69, z) || !open(x, 70, z)) continue;
    let drop = 0;
    while (drop < 64 && open(x, 68 - drop, z)) drop++;
    if (drop + 1 >= 4) falls++;
  }
  assert.ok(falls >= 2, `a fall of 4 or more on ${falls} sides`);
  assert.notEqual(name(perch, -13430, 60, -1446), "air");
});
