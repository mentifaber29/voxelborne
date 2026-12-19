// 14f: the fortress walked from inside (fortressTour.ts): the graph's flags on z13q-s7's fortress, the order of the goals,
// what is walked and never a goal again, the failed parts, the legs; and the tour simulated on the fixtures (tourSim.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { onFortressFloor } from "./fortressAccess";
import { cellKey, extendLeg, failGoal, goalsLeft, inferNear, legEnd, markVisited, newTour, planTour, rimCell, roofCell, setTouring, tourKnobs, tourShotsOnly, TOUR_RECENT_MS, type Tour } from "./fortressTour";
import { readSite, siteLookup } from "./testing/siteFixture";
import { simulateTour } from "./testing/tourSim";

const SITE = "14f-z13q-s7-fortress";
const lookup = siteLookup(readSite(SITE)) as unknown as Parameters<typeof roofCell>[0];

/** A tour of these cells (feet), none walked: a plain floor of nether bricks, no roofs or rims. */
function tourOf(cells: Array<[number, number, number]>): Tour {
  const tour = newTour();
  for (const [x, y, z] of cells) tour.cells.set(cellKey(x, y, z), { x, y, z, roof: false, rim: false });
  return tour;
}

/** A corridor along x from x0 to x1 at z, 1 wide, at y. */
const corridor = (x0: number, x1: number, y: number, z: number): Array<[number, number, number]> => Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, y, z] as [number, number, number]);

test("roofCell and rimCell (14f) on z13q-s7's fortress: the castle's top over its corridors a roof, the bridge's lanes none, its wall tops rims", () => {
  // The castle's top at y 72 over its corridor at 67 (z -2128 to -2126): every cell of it a roof (z13q-s7 walked there at 167 to 171 min).
  let top = 0;
  let roofs = 0;
  for (let x = -2224; x <= -2195; x++) {
    for (let z = -2128; z <= -2120; z++) {
      if (!onFortressFloor(lookup, x, 72, z)) continue;
      top++;
      if (roofCell(lookup, x, 72, z)) roofs++;
    }
  }
  assert.ok(top > 100, `${top} cells on the castle's top`);
  assert.equal(roofs, top);
  // The main bridge's lanes (y 68, x -2275 to -2273) over its arches: no roof, no rim; its walls' tops (x -2276, -2272) rims.
  for (let z = -2148; z <= -2105; z++) {
    for (let x = -2275; x <= -2273; x++) {
      if (!onFortressFloor(lookup, x, 68, z)) continue;
      assert.equal(roofCell(lookup, x, 68, z), false, `lane ${x},68,${z}`);
      assert.equal(rimCell(lookup, x, 68, z), false, `lane ${x},68,${z}`);
    }
    for (const x of [-2276, -2272]) if (onFortressFloor(lookup, x, 69, z)) assert.equal(rimCell(lookup, x, 69, z), true, `wall top ${x},69,${z}`);
  }
  // The bridge in the netherrack at 74 to the throne at 77 (the run's spawner (-2261, 77, -2066)): an upper floor, no roof.
  for (let z = -2090; z <= -2072; z++) assert.equal(roofCell(lookup, -2261, 74, z), false, `-2261,74,${z}`);
});

test("planTour (14f): the nearest cell not walked by the way along the floors; walked cells are never goals; nothing left, null", () => {
  // A corridor along x at z 0 from 0 to 30, a side branch at x 10 along z 1 to 12.
  const tour = tourOf([...corridor(0, 30, 64, 0), ...Array.from({ length: 12 }, (_, i) => [10, 64, i + 1] as [number, number, number])]);
  const feet = { x: 0.5, y: 64, z: 0.5 };
  markVisited(tour, feet);
  const plan = planTour(tour, feet, 0, "nearest")!;
  assert.ok(plan.path && plan.path.length > 1);
  assert.deepEqual([plan.target.x, plan.target.z], [4, 0]);
  // Walk the whole corridor and the branch: nothing left.
  for (let x = 0; x <= 30; x++) markVisited(tour, { x: x + 0.5, y: 64, z: 0.5 });
  for (let z = 1; z <= 12; z++) markVisited(tour, { x: 10.5, y: 64, z: z + 0.5 });
  assert.equal(goalsLeft(tour, 0), 0);
  assert.equal(planTour(tour, { x: 30.5, y: 64, z: 0.5 }, 0), null);
});

test("planTour (14f): the goal walked to so far is kept while about as near (no swing between two)", () => {
  const tour = tourOf(corridor(-20, 20, 64, 0));
  markVisited(tour, { x: 0.5, y: 64, z: 0.5 });
  const first = planTour(tour, { x: 0.5, y: 64, z: 0.5 }, 0)!;
  tour.target = cellKey(first.target.x, first.target.y, first.target.z);
  // One step the other way: the other end is as near now, the goal stays.
  const again = planTour(tour, { x: (first.target.x > 0 ? -1 : 1) + 0.5, y: 64, z: 0.5 }, 0)!;
  assert.equal(cellKey(again.target.x, again.target.y, again.target.z), tour.target);
});

test("planTour (14f): the pie chart's ground pulls the order (tourKnobs.toward), every goal still a goal", () => {
  // From a junction at x 0: west to -12, east to 12; the ground the readings leave 40 west.
  const tour = tourOf(corridor(-12, 12, 64, 0));
  markVisited(tour, { x: 0.5, y: 64, z: 0.5 });
  const east = planTour(tour, { x: 0.5, y: 64, z: 0.5 }, 0, "nearest", { x: 40, z: 0 })!;
  const west = planTour(tour, { x: 0.5, y: 64, z: 0.5 }, 0, "nearest", { x: -40, z: 0 })!;
  assert.ok(east.target.x > 0, `${east.target.x}`);
  assert.ok(west.target.x < 0, `${west.target.x}`);
});

test("markVisited (14f): a step above the feet is not walked by passing (the stair's next step is seen from on it)", () => {
  const tour = tourOf([[0, 64, 0], [1, 65, 0], [2, 66, 0], [3, 66, 0]]);
  markVisited(tour, { x: 0.5, y: 64, z: 0.5 });
  assert.equal(tour.visited.has(cellKey(0, 64, 0)), true);
  assert.equal(tour.visited.has(cellKey(1, 65, 0)), false);
  const plan = planTour(tour, { x: 0.5, y: 64, z: 0.5 }, 0)!;
  assert.deepEqual([plan.target.x, plan.target.y], [1, 65]);
});

test("failGoal (14f): a goal not reached is left for the others, its leg's end not walked through; tried again after RETRY_MS, twice at most", () => {
  // Two corridors from a junction at x 0: west to -12, east to 12.
  const tour = tourOf(corridor(-12, 12, 64, 0));
  markVisited(tour, { x: 0.5, y: 64, z: 0.5 });
  const plan = planTour(tour, { x: 0.5, y: 64, z: 0.5 }, 0)!;
  const side = Math.sign(plan.target.x);
  failGoal(tour, { x: plan.target.x + side, y: 64, z: 0 }, 0, true);
  failGoal(tour, plan.target, 0);
  const next = planTour(tour, { x: 0.5, y: 64, z: 0.5 }, 1000)!;
  assert.equal(Math.sign(next.target.x), -side, "the other side first");
  // Once the other side is walked, the failed one again (after RETRY_MS, or at once when nothing else is left).
  for (let x = -12; x <= 12; x++) if (Math.sign(x) === -side) markVisited(tour, { x: x + 0.5, y: 64, z: 0.5 });
  const retry = planTour(tour, { x: 0.5, y: 64, z: 0.5 }, 2000)!;
  assert.equal(Math.sign(retry.target.x), side);
  failGoal(tour, retry.target, 2000);
  failGoal(tour, retry.target, 3000);
  assert.equal(tour.failed.get(cellKey(retry.target.x, 64, 0))!.n >= 2, true);
});

test("planTour (14f): a part the floors do not lead to is gone to across from the floor nearest it", () => {
  // A corridor 0..10 at z 0 (walked), another 0..10 at z 8 not joined to it.
  const tour = tourOf([...corridor(0, 10, 64, 0), ...corridor(0, 10, 64, 8)]);
  for (let x = 0; x <= 10; x++) markVisited(tour, { x: x + 0.5, y: 64, z: 0.5 });
  const plan = planTour(tour, { x: 0.5, y: 64, z: 0.5 }, 0)!;
  assert.equal(plan.target.z, 8);
  // From where the bot stands the nearest goal is straight across (z 8, x 0..2): the way across from here.
  assert.equal(plan.path, null);
  // From the corridor's far end, a goal near it.
  const far = planTour(tour, { x: 10.5, y: 64, z: 0.5 }, 0)!;
  assert.ok(far.target.x >= 8, `${far.target.x}`);
});

test("legEnd (14f): a leg as far as the way runs straight, at most LEG_STEPS", () => {
  const straight = corridor(0, 30, 64, 0).map(([x, y, z]) => ({ x, y, z, roof: false, rim: false }));
  assert.equal(legEnd(straight).steps, 16);
  // Round a corner after 5: the leg ends about there.
  const corner = [...corridor(0, 5, 64, 0), ...Array.from({ length: 10 }, (_, i) => [5, 64, i + 1] as [number, number, number])].map(([x, y, z]) => ({ x, y, z, roof: false, rim: false }));
  const leg = legEnd(corner);
  assert.ok(leg.steps >= 5 && leg.steps <= 9, `${leg.steps}`);
});

test("extendLeg (14f): a leg that reaches its goal goes on along the goals straight beyond it, not past a walked or failed cell", () => {
  const tour = tourOf(corridor(0, 30, 64, 0));
  markVisited(tour, { x: 0.5, y: 64, z: 0.5 });
  const plan = planTour(tour, { x: 0.5, y: 64, z: 0.5 }, 0)!;
  const leg = extendLeg(tour, plan.path!, legEnd(plan.path!));
  assert.equal(leg.steps, 16);
  assert.equal(leg.cell.x, 16);
  failGoal(tour, { x: 12, y: 64, z: 0 }, 0);
  const short = extendLeg(tour, plan.path!, legEnd(plan.path!));
  assert.ok(short.cell.x < 10, `${short.cell.x}`);
});

test("inferNear (14f): by a wall's brick seen from outside, the corridor's floor behind it, once per bin", () => {
  const tour = newTour();
  // The castle's corridor at feet 67 along z -2128 to -2126 (x -2224 to -2195): its south wall at z -2125 seen from outside.
  assert.equal(inferNear(tour, lookup, { x: -2210, y: 68, z: -2125 }), true);
  const cell = [...tour.cells.values()][0];
  assert.equal(cell.inferred, true);
  assert.ok(Math.abs(cell.z - -2125) <= 4 && cell.y >= 63 && cell.y <= 70, `${cell.x},${cell.y},${cell.z}`);
  assert.equal(inferNear(tour, lookup, { x: -2210, y: 68, z: -2125 }), false);
});

test("tourShotsOnly (14f): while the tour walks and TOUR_RECENT_MS after, by the knob", () => {
  const bot = {} as never;
  assert.equal(tourShotsOnly(bot), false);
  setTouring(bot, true);
  assert.equal(tourShotsOnly(bot), true);
  setTouring(bot, false);
  assert.equal(tourShotsOnly(bot, Date.now() + TOUR_RECENT_MS - 1000), true);
  assert.equal(tourShotsOnly(bot, Date.now() + TOUR_RECENT_MS + 1000), false);
  tourKnobs.shotsOnly = false;
  setTouring(bot, true);
  assert.equal(tourShotsOnly(bot), false);
  tourKnobs.shotsOnly = true;
});

test("the tour simulated on z13q-s7's fortress (14f): from the run's crossing and from its castle corridor a spawner in sight, few steps over walked floor", () => {
  // From the main bridge at the crossing (the run at 179.5 min): the west throne's spawner behind the lava, across the wall top.
  const crossing = simulateTour(SITE, { x: -2274, y: 68, z: -2101 }, "nearest");
  assert.equal(crossing.spawner, "-2293,71,-2116");
  assert.ok(crossing.walkedToSpawner! <= 900, `${crossing.walkedToSpawner}`);
  assert.ok(crossing.revisits / crossing.steps < 0.4, `${crossing.revisits} of ${crossing.steps}`);
  // From the castle's corridor at 67: up its stairs to the corridor at 74 and the bridge throne's spawner.
  const castle = simulateTour(SITE, { x: -2220, y: 67, z: -2093 }, "nearest");
  assert.equal(castle.spawner, "-2261,77,-2066");
  assert.ok(castle.walkedToSpawner! <= 200, `${castle.walkedToSpawner}`);
  void Vec3;
});
