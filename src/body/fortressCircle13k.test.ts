// 13k: the straight run when the fortress search's legs keep turning in one place (fortressSearch.ts circling, runHop).
import assert from "node:assert/strict";
import { test } from "node:test";
import { CIRCLE_RADIUS, CIRCLE_TURNS, RUN_CLIMB, RUN_Y, circling, headingVector, runHop, type StraightRun } from "./fortressSearch";

/** z11z-s3's leg turns at 194 to 206 minutes (the dead ends' places in its trace, x and z). */
const Z11Z_TURNS = [
  { x: -2147, z: 540 },
  { x: -2144, z: 597 },
  { x: -2157, z: 617 },
  { x: -2121, z: 565 },
  { x: -2162, z: 581 },
  { x: -2149, z: 568 },
  { x: -2122, z: 695 },
  { x: -2136, z: 587 },
  { x: -2116, z: 588 },
  { x: -2149, z: 630 },
  { x: -2136, z: 584 },
  { x: -2151, z: 606 },
  { x: -2123, z: 602 },
  { x: -2163, z: 580 },
  { x: -2165, z: 547 }
];

test("circling: z11z-s3's last six turns (and the bot there) lie within 64 of their middle; legs that ran apart do not", () => {
  assert.equal(CIRCLE_TURNS, 6);
  assert.equal(circling(Z11Z_TURNS, { x: -2150, z: 604 }), true);
  assert.equal(circling(Z11Z_TURNS.slice(0, 5), { x: -2150, z: 604 }), false, "fewer than six turns: no circle yet");
  // An expanding square's turns, 160 and 320 apart: no circle.
  const square = [
    { x: 0, z: 0 },
    { x: 0, z: -160 },
    { x: 160, z: -160 },
    { x: 160, z: 160 },
    { x: -160, z: 160 },
    { x: -160, z: -320 }
  ];
  assert.equal(circling(square, { x: 320, z: -320 }), false);
  // Six turns in one place, but the bot has left it since (a long walk): no circle.
  const place = Array.from({ length: 6 }, (_, i) => ({ x: i * 10, z: i * 5 }));
  assert.equal(circling(place, { x: 25, z: 12 }), true);
  assert.equal(circling(place, { x: 25 + 2 * CIRCLE_RADIUS, z: 12 }), false);
});

test("runHop: 24 on along the run's bearing, toward the run's height by 8 at most, 45 degrees aside when told", () => {
  const run: StraightRun = { heading: 2, from: { x: 0, z: 0 }, fails: 0, side: 0 };
  // From y 41 (z11z-s3's dead ends were at 33 to 47): up by RUN_CLIMB toward RUN_Y.
  const low = runHop(run, { x: 0.5, y: 41, z: 0.5 });
  assert.deepEqual({ x: low.x, z: low.z, heading: low.heading }, { x: 24, z: 0, heading: 2 });
  assert.equal(low.y, 41 + RUN_CLIMB);
  // At the run's height: level.
  assert.equal(runHop(run, { x: 0.5, y: RUN_Y, z: 0.5 }).y, RUN_Y);
  // From high up: down by 8 at most.
  assert.equal(runHop(run, { x: 0.5, y: 90, z: 0.5 }).y, 90 - RUN_CLIMB);
  // Aside: either side of east.
  const v = headingVector(3);
  const right = runHop({ ...run, side: 1 }, { x: 0.5, y: RUN_Y, z: 0.5 });
  assert.equal(right.heading, 3);
  assert.deepEqual({ x: right.x, z: right.z }, { x: Math.floor(0.5 + v.x * 24), z: Math.floor(0.5 + v.z * 24) });
  assert.equal(runHop({ ...run, side: -1 }, { x: 0.5, y: RUN_Y, z: 0.5 }).heading, 1);
});

test("nextRunWay: on the same bearing unless its ground is searched more; never straight back; out of a delta first", async () => {
  const { nextRunWay, RUN_SLACK } = await import("./fortressSearch");
  const none = [0, 0, 0, 0, 0, 0, 0, 0];
  assert.equal(nextRunWay(none, 2, false), 2, "nothing searched: straight on");
  assert.equal(nextRunWay(none, 2, true), 3, "the run ended without a way on: 45 degrees right first");
  // z11z-s3's shares at 194 min (north 0, north-east 0, east 0, south-east 15, south 77, south-west 83, west 66, north-west 9):
  // heading west, the ground west searched: round to north-west (the first way within the slack of the least).
  const z11z = [0, 0, 0, 0.15, 0.77, 0.83, 0.66, 0.09];
  assert.equal(nextRunWay(z11z, 6, false), 7);
  // Heading south into searched ground, north unsearched but straight back: the first way round within the slack, west.
  assert.equal(nextRunWay([0, 0.5, 0.5, 0.9, 0.9, 0.9, 0.5, 0.5], 4, false), 6);
  const backOnly = [0, 1, 1, 1, 1, 1, 1, 1];
  assert.notEqual(nextRunWay(backOnly, 4, false), 0, "north is straight back from south: not taken");
  assert.ok(RUN_SLACK > 0 && RUN_SLACK < 0.5);
  // A delta's ways out first (12o).
  assert.equal(nextRunWay(none, 2, false, [6, 1]), 1);
  // The owner's word on the delta: through the delta, not round in it: a way out behind the bearing (west, south-west of east)
  // is no reason to turn; within 90 degrees it is (south).
  assert.equal(nextRunWay(none, 2, false, [6, 5]), 2);
  assert.equal(nextRunWay(none, 2, false, [4]), 4);
});

test("runProgress: a run that goes no RUN_STEP further along its bearing in RUN_STALE rounds is stale; going on clears it", async () => {
  const { runProgress, RUN_STALE, RUN_STEP } = await import("./fortressSearch");
  const run: StraightRun = { heading: 2, from: { x: 0, z: 0 }, fails: 0, side: 0 };
  // The fix's first tree at (-6144, -9217): 60 along, then walks round the lava sea's shore (along 62, 58, 64, 61).
  assert.equal(runProgress(run, 60), false);
  assert.equal(run.best, 60);
  const shore = [62, 58, 64, 61].map((a) => runProgress(run, a));
  assert.deepEqual(shore, [false, false, false, true], `stale after ${RUN_STALE} rounds`);
  assert.equal(runProgress(run, 60 + RUN_STEP + 1), false, "on along it: not stale");
  assert.equal(run.stale, 0);
});

test("the Nether search asks the model only with MC_NETHER_NAVIGATOR=model (the owner's word, 13k)", async () => {
  const { netherNavigatorWanted } = await import("./searchChoice");
  assert.equal(netherNavigatorWanted({}), false);
  assert.equal(netherNavigatorWanted({ MC_NETHER_NAVIGATOR: "model" }), true);
  assert.equal(netherNavigatorWanted({ MC_NETHER_NAVIGATOR: "off" }), false);
});

test("the owner's word on a short lava bridge: a straight run's walks to the floors in sight may bridge over lava (runKnobs); the blocks carried counted as the bridge counts them", async () => {
  const { runKnobs, carriedBlocks } = await import("./fortressSearch");
  assert.equal(runKnobs.vantageBridges, true);
  const items = [
    { name: "cobblestone", count: 64 },
    { name: "netherrack", count: 20 },
    { name: "iron_pickaxe", count: 1 },
    { name: "cobblestone", count: 30 }
  ];
  const bot = { inventory: { items: () => items } } as unknown as Parameters<typeof carriedBlocks>[0];
  assert.equal(carriedBlocks(bot), 114);
});
