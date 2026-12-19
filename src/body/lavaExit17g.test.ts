// Round 17g (docs/phases/17g.md): out of lava the shortest way to the edge and out there, built up against the wall at an edge
// that is not level with the lava, another way where neither works (the owner's word, 2026-12-02). Without a server: z17c-s3's
// place (fixtures/sites/17g-z17c-s3-sea, read offline from its death world), z17f-s7's open sea (17g-z17f-s7-sea), and the pools
// the server test builds (lavaExit17g.itest.ts), each with the round's switches off (the line) and on (the fix).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { edgeSpot, escapeGround, footingsFromLava, lavaExitKnobs, lavaTopOver, planWays, pillarPlan, riseFromLava, stillLava, swimClear, topPillarCell, touchAcross, type Way, type WayOptions } from "./lavaEscape";
import { isLava, isSolid, type CellInfo, type Lookup } from "./lavaFlow";
import { readSite, siteLookup } from "./testing/siteFixture";

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);
const show = (w: Way): string =>
  `${w.kind}${"target" in w ? ` ${w.target}` : ""}${w.kind === "wall" ? ` ${w.cells.map(String).join(" ")}` : ""}${w.kind === "edge" ? ` ${w.plan.spot} ${w.plan.push}${w.plan.lip ? ` lip ${w.plan.lip}` : ""}` : ""}`;
const opts = (more: Partial<WayOptions> = {}): WayOptions => ({ blocks: true, maxPillar: 3, digMs: () => 600, dimension: "the_nether", pearls: 0, ...more });

const ON = { ...lavaExitKnobs };
function line<T>(f: () => T): T {
  for (const k of Object.keys(lavaExitKnobs) as Array<keyof typeof lavaExitKnobs>) lavaExitKnobs[k] = false;
  try {
    return f();
  } finally {
    Object.assign(lavaExitKnobs, ON);
  }
}
afterEach(() => {
  Object.assign(lavaExitKnobs, ON);
});

const EMPTY = new Set(["air", "cave_air", "lava", "fire"]);
/** A world from a function of the cell: a name, "lava" a source. */
function world(at: (p: Vec3) => string): Lookup {
  return (p: Vec3): CellInfo => {
    const name = at(p);
    return { name, boundingBox: EMPTY.has(name) ? "empty" : "block", metadata: 0 };
  };
}
const ring = (p: Vec3): number => Math.max(Math.abs(p.x), Math.abs(p.z));

/** The server test's deep pool: lava 5 by 5 (|x|, |z| up to 2) from y -2 to its top at 0, the floor at -3, its rim one over it (basalt to y 1 round it). */
const DEEP = world((p) => (p.y <= -3 ? "basalt" : ring(p) <= 2 ? (p.y <= 0 ? "lava" : "air") : p.y <= 1 ? "basalt" : "air"));
/** The server test's level pool: the same, the floor round it at the lava's top (basalt to y 0). */
const LEVEL = world((p) => (p.y <= -3 ? "basalt" : ring(p) <= 2 ? (p.y <= 0 ? "lava" : "air") : p.y <= 0 ? "basalt" : "air"));
/**
 * The server test's overhang: lava under x -3..1, z -2..2 from y -2 to 0; open over x -2..1, z -1..1; the rim at y 1 over its west
 * column and its north and south rows (lava under it), basalt elsewhere to y 1 (the east side x 2 a wall from the floor up).
 */
const OVERHANG = world((p) => {
  if (p.y <= -3) return "basalt";
  const lava = p.x >= -3 && p.x <= 1 && Math.abs(p.z) <= 2;
  if (p.y <= 0) return lava ? "lava" : "basalt";
  if (p.y === 1) return p.x >= -2 && p.x <= 1 && Math.abs(p.z) <= 1 ? "air" : "basalt";
  return "air";
});

const sea = siteLookup(readSite("17g-z17c-s3-sea")) as unknown as Lookup;
/** z17c-s3: where its escape planned its first way (the feet's cell and the body), and the cell it fell in at. */
const SUNK = V(52, 30, -2193);
const SUNK_AT = { x: 52.8, y: 30.4, z: -2192.1 };
const ENTRY = V(53, 31, -2192);
const ENTRY_AT = { x: 53.0, y: 31.4, z: -2192.0 };
/** The basalt ledge the bot stood on (its feet at y 33), over the sea's lava; the walk's footing level with the lava 4 east. */
const LEDGE = V(54, 32, -2191);
const NOTCH = V(56, 32, -2193);

test("17g z17c-s3's place: the lava sea's top at y 31, the ledge one over it with lava under it, a footing level with the lava 4 east", () => {
  assert.ok(isSolid(sea(LEDGE)) && isLava(sea(LEDGE.offset(0, -1, 0))), "the ledge overhangs the sea");
  assert.equal(lavaTopOver(sea, SUNK), 31);
  assert.equal(lavaTopOver(sea, V(52, 29, -2193)), 31);
  for (let y = 24; y <= 31; y++) assert.ok(isLava(sea(V(52, y, -2192))) || isSolid(sea(V(52, y, -2192))), `${y}`);
  assert.ok(stillLava(sea, SUNK), "the sea's lava a source");
  // The ledge's top (feet y 33) is one over the lava's top: no footing a body in the lava gets onto (the lift out of a liquid at a
  // wall takes the feet to about 32.3); the footing level with the lava (feet y 32) is.
  const rise = riseFromLava(sea, SUNK);
  assert.equal(rise, 2);
  const found = footingsFromLava(sea, SUNK, rise, 6).map((f) => f.cell.toString());
  assert.ok(found.includes(NOTCH.toString()), found.join(" "));
  assert.ok(!found.includes(LEDGE.offset(0, 1, 0).toString()), "the ledge's top is no footing from the lava");
});

test("17g z17c-s3's ways: the line's first a wall no cell of which has a face; the fix's a block under the ledge's lip and the build-up against it (1.2 across where the walk's footing is 2.9); without the lip the walk first", () => {
  const lineWays = line(() => planWays(sea, SUNK, opts({ here: SUNK_AT })));
  assert.deepEqual(lineWays.map((w) => w.kind), ["wall", "walk", "shore", "away"], lineWays.map(show).join(" | "));
  const wall = lineWays[0];
  assert.ok(wall.kind === "wall");
  for (const c of wall.cells) for (const d of [V(1, 0, 0), V(-1, 0, 0), V(0, 0, 1), V(0, 0, -1), V(0, 1, 0), V(0, -1, 0)]) assert.ok(!isSolid(sea(c.plus(d))), `no face at ${c}: ${c.plus(d)}`);
  for (const [feet, here] of [[SUNK, SUNK_AT], [ENTRY, ENTRY_AT]] as const) {
    const ways = planWays(sea, feet, opts({ here }));
    assert.ok(!ways.some((w) => w.kind === "wall"), ways.map(show).join(" | "));
    const first = ways[0];
    assert.ok(first.kind === "edge" && first.plan.spot.equals(V(53, 31, -2191)) && first.plan.push.equals(V(1, 0, 0)) && first.plan.lip?.equals(V(54, 31, -2191)), ways.map(show).join(" | "));
    assert.ok(first.plan.reach < 1.8 && touchAcross(here, NOTCH) > 2.6, `${first.plan.reach} against ${touchAcross(here, NOTCH)}`);
    assert.equal(show(ways[1]), `walk ${NOTCH}`, ways.map(show).join(" | "));
    // Without the lip: the walk first, the build-up at the netherrack wall east after it.
    lavaExitKnobs.lip = false;
    const noLip = planWays(sea, feet, opts({ here }));
    lavaExitKnobs.lip = true;
    assert.equal(show(noLip[0]), `walk ${NOTCH}`, noLip.map(show).join(" | "));
    const edge = noLip.find((w) => w.kind === "edge");
    assert.ok(edge && edge.kind === "edge" && edge.plan.spot.equals(V(55, 31, -2192)) && edge.plan.push.equals(V(1, 0, 0)) && edge.plan.lip === null, noLip.map(show).join(" | "));
  }
});

test("17g edgeSpot at z17c-s3: not under the ledge (no room over the lava there), not where the wall's top is a footing level with the lava (the walk's); with the lip the cell beside the lava under the ledge", () => {
  const spot = edgeSpot(sea, ENTRY, ENTRY_AT, 6, null, 0, false);
  assert.ok(spot);
  assert.deepEqual([spot.spot.toString(), spot.push.toString(), spot.ring, spot.lip], ["(55, 31, -2192)", "(1, 0, 0)", 2, null]);
  assert.ok(Math.abs(spot.length - Math.hypot(2.5, 0.5)) < 1e-9);
  assert.ok(Math.abs(spot.reach - touchAcross(ENTRY_AT, V(56, 31, -2192))) < 1e-9);
  // Beside the notch: its east block's top is the footing level with the lava (the walk gets out there), no wall to build against.
  assert.equal(edgeSpot(sea, V(55, 31, -2193), { x: 55.5, y: 31.4, z: -2192.5 }, 0, null, 0, false), null);
  // Under the ledge: the stand is the ledge.
  assert.equal(edgeSpot(sea, V(54, 31, -2191), { x: 54.5, y: 31.4, z: -2190.5 }, 0), null);
  // The climb rule's top under the stand (y 32): none.
  assert.equal(edgeSpot(sea, ENTRY, ENTRY_AT, 6, 31), null);
  // The lip: the lava under the ledge (54, 31, -2191), the ledge over it; the spot west of it, open over it.
  const lip = edgeSpot(sea, ENTRY, ENTRY_AT, 6);
  assert.ok(lip && lip.lip, JSON.stringify(lip));
  assert.deepEqual([lip.spot.toString(), lip.push.toString(), lip.lip.toString()], ["(53, 31, -2191)", "(1, 0, 0)", "(54, 31, -2191)"]);
  assert.ok(isLava(sea(lip.lip)) && isSolid(sea(lip.lip.offset(0, 1, 0))));
});

test("17g escapeGround: the climb rule's ground in the lava no lower than the stand over its top (z17c-s3: the sea's floor 27 under a top at 31)", () => {
  assert.equal(escapeGround(27, 31), 32);
  assert.equal(escapeGround(33, 31), 33);
  assert.equal(escapeGround(null, 31), null);
  assert.equal(escapeGround(27, null), 27);
  assert.equal(escapeGround(27, 31, false), 27, "the line");
});

test("17g the deep pool from its middle: the line has no way to its walls (a shore, the press), the fix swims 2 to the nearest wall and builds up there", () => {
  const feet = V(0, 0, 0);
  const here = { x: 0.5, y: 0.2, z: 0.5 };
  assert.equal(pillarPlan(DEEP, feet, 3), null, "no wall beside the feet");
  assert.deepEqual(footingsFromLava(DEEP, feet, riseFromLava(DEEP, feet), 16), [], "the rim's top one over the lava: none");
  const lineWays = line(() => planWays(DEEP, feet, opts({ here })));
  assert.ok(!lineWays.some((w) => w.kind === "edge" || w.kind === "pillar"), lineWays.map(show).join(" | "));
  const ways = planWays(DEEP, feet, opts({ here }));
  const first = ways[0];
  assert.ok(first.kind === "edge" && first.plan.ring === 2 && first.plan.length === 2, ways.map(show).join(" | "));
  assert.ok(isSolid(DEEP(first.plan.spot.plus(first.plan.push))) && ring(first.plan.spot.plus(first.plan.push)) === 3, show(first));
  // Sunk to its floor: the same (the swim rises a block a block across).
  const floor = planWays(DEEP, V(0, -2, 0), opts({ here: { x: 0.5, y: -2, z: 0.5 } }));
  assert.equal(floor[0].kind, "edge", floor.map(show).join(" | "));
  // No blocks: no edge.
  assert.ok(!planWays(DEEP, feet, opts({ here, blocks: false })).some((w) => w.kind === "edge"));
});

test("17g the deep pool at its floor beside the east wall: the pillar first in both; the fix's one block at the lava's top", () => {
  const feet = V(2, -2, 0);
  const plan = pillarPlan(DEEP, feet, 3);
  assert.ok(plan && plan.steps === 3 && plan.push.equals(V(1, 0, 0)), JSON.stringify(plan));
  assert.equal(planWays(DEEP, feet, opts({ here: { x: 2.6, y: -2, z: 0.5 } }))[0].kind, "pillar");
  assert.equal(line(() => planWays(DEEP, feet, opts({ here: { x: 2.6, y: -2, z: 0.5 } }))[0].kind), "pillar");
  assert.deepEqual(topPillarCell(DEEP, feet, plan)?.toArray(), [2, 0, 0]);
  assert.equal(topPillarCell(DEEP, feet, plan, false), null, "the line: a block a level");
  // At the lava's top already: a pillar of one, the line's way.
  const one = pillarPlan(DEEP, V(2, 0, 0), 3);
  assert.ok(one && one.steps === 1 && topPillarCell(DEEP, V(2, 0, 0), one) === null);
  // A step over a cell that is no lava (r1's shaft: air over the feet, lava beside the cell over them): the line's way.
  const shaft = world((p) => (p.x === 0 && p.z === 0 ? (p.y === 0 ? "lava" : p.y > 0 ? "air" : "stone") : p.x === -1 && p.z === 0 && p.y === 1 ? "lava" : "stone"));
  const sp = pillarPlan(shaft, V(0, 0, 0), 3);
  assert.ok(sp && sp.steps === 2, JSON.stringify(sp));
  assert.equal(topPillarCell(shaft, V(0, 0, 0), sp), null);
});

test("17g the level pool: every wall's top a footing level with the lava, no edge to build at: the walk out, as the line", () => {
  const feet = V(0, 0, 0);
  const here = { x: 0.5, y: 0.2, z: 0.5 };
  assert.equal(edgeSpot(LEVEL, feet, here, 16), null);
  const ways = planWays(LEVEL, feet, opts({ here }));
  const lineWays = line(() => planWays(LEVEL, feet, opts({ here })));
  assert.equal(ways[0].kind, "walk", ways.map(show).join(" | "));
  assert.equal(show(ways[0]), show(lineWays[0]));
  assert.ok(!ways.some((w) => w.kind === "edge" || w.kind === "wall"));
});

test("17g the overhang: no wall at the lava's top under the near rim; the line presses into the overhang; the fix's lip: a block under the rim beside the body, the build-up against it; without the lip the swim to the east wall", () => {
  const feet = V(-2, 0, 0);
  const here = { x: -1.5, y: 0.2, z: 0.5 };
  const lineWays = line(() => planWays(OVERHANG, feet, opts({ here })));
  assert.deepEqual(lineWays.map((w) => w.kind), ["away"], lineWays.map(show).join(" | "));
  assert.ok(lineWays[0].kind === "away" && lineWays[0].dir?.equals(V(-1, 0, 0)), "towards the overhang west");
  const ways = planWays(OVERHANG, feet, opts({ here }));
  assert.deepEqual(ways.map((w) => w.kind), ["edge", "away"], ways.map(show).join(" | "));
  const lip = ways[0];
  assert.ok(lip.kind === "edge" && lip.plan.spot.equals(V(-2, 0, 0)) && lip.plan.push.equals(V(-1, 0, 0)) && lip.plan.lip?.equals(V(-3, 0, 0)) && lip.plan.ring === 0, show(lip));
  lavaExitKnobs.lip = false;
  const noLip = planWays(OVERHANG, feet, opts({ here }));
  lavaExitKnobs.lip = true;
  assert.deepEqual(noLip.map((w) => w.kind), ["edge", "away"], noLip.map(show).join(" | "));
  const edge = noLip[0];
  assert.ok(edge.kind === "edge" && edge.plan.spot.equals(V(1, 0, 0)) && edge.plan.push.equals(V(1, 0, 0)) && edge.plan.length === 3 && edge.plan.lip === null, show(edge));
  // Nothing at the lava's top under the rim (west, north, south) to build at without the lip.
  for (const c of [V(-3, 0, 0), V(-2, 0, 1), V(0, 0, -1), V(-2, 0, 2)]) assert.equal(edgeSpot(OVERHANG, c, { x: c.x + 0.5, y: 0.2, z: c.z + 0.5 }, 0, null, 0, false), null, `${c}`);
});

test("17g stillWall: no wall in still lava, nor of cells with nothing beside them to place against; a fall's (running lava) as before", () => {
  // A pool of sources, a rock beside the cell beside the head: the line walls it off, the fix not (the feet's source never runs dry).
  const pool = world((p) => (p.y < -1 ? "stone" : p.x === 1 && p.y === 1 && p.z === 1 ? "stone" : p.y <= 3 ? "lava" : "air"));
  assert.ok(line(() => planWays(pool, V(0, 0, 0), opts())).some((w) => w.kind === "wall"));
  assert.ok(!planWays(pool, V(0, 0, 0), opts()).some((w) => w.kind === "wall"));
  // Running lava at the feet (a fall's, level 8), the cells beside the head open lava with a rock beside one of them: that one only.
  const fall: Lookup = (p) => {
    const name = p.x === 0 && p.z === 0 && p.y >= 0 && p.y <= 3 ? "lava" : (p.x === 2 && p.y === 1 && p.z === 0) || p.y < 0 ? "stone" : p.y >= 0 && p.y <= 1 && ring(p) === 1 ? "lava" : "air";
    return { name, boundingBox: EMPTY.has(name) ? "empty" : "block", metadata: 0, getProperties: () => ({ level: p.x === 0 && p.z === 0 ? 8 : 0 }) } as CellInfo;
  };
  assert.equal(stillLava(fall, V(0, 0, 0)), false);
  const walls = planWays(fall, V(0, 0, 0), opts()).find((w) => w.kind === "wall");
  assert.ok(walls && walls.kind === "wall", "a wall still");
  const lineWall = line(() => planWays(fall, V(0, 0, 0), opts()).find((w) => w.kind === "wall"));
  assert.ok(lineWall && lineWall.kind === "wall" && walls.cells.length < lineWall.cells.length && walls.cells.some((c) => c.equals(V(1, 1, 0))), `${walls.cells.join(" ")} of ${lineWall && lineWall.kind === "wall" ? lineWall.cells.join(" ") : ""}`);
  assert.ok(!planWays(fall, V(0, 0, 0), opts()).some((w) => w.kind === "edge"), "no edge in running lava");
});

test("17g swimClear: a wall at the top's level and over it stops the swim; a block deeper down (the lift carries the body up it), a rim over lava (under it), a footing level with the lava (out there) do not", () => {
  const open = world((p) => (p.y < -3 ? "stone" : p.y <= 0 ? "lava" : "air"));
  assert.ok(swimClear(open, { x: 0.5, y: -2, z: 0.5 }, { x: 4.5, y: 0, z: 0.5 }, 0));
  // A wall two high from the top (at y 0 and 1) across the way: stopped.
  const wall = world((p) => (p.x === 2 && p.y >= -3 && p.y <= 1 ? "stone" : p.y < -3 ? "stone" : p.y <= 0 ? "lava" : "air"));
  assert.equal(swimClear(wall, { x: 0.5, y: 0, z: 0.5 }, { x: 4.5, y: 0, z: 0.5 }, 0), false);
  // A step of the pool's floor (y -2 and under from x 2): no stop.
  const step = world((p) => (p.x >= 2 && p.y <= -2 ? "stone" : p.y < -3 ? "stone" : p.y <= 0 ? "lava" : "air"));
  assert.ok(swimClear(step, { x: 0.5, y: -3, z: 0.5 }, { x: 4.5, y: 0, z: 0.5 }, 0));
  // A rim over the lava at the head's level (y 1 at x 2), lava under it: under it.
  const rim = world((p) => (p.x === 2 && p.y === 1 ? "stone" : p.y < -3 ? "stone" : p.y <= 0 ? "lava" : "air"));
  assert.ok(swimClear(rim, { x: 0.5, y: 0, z: 0.5 }, { x: 4.5, y: 0, z: 0.5 }, 0));
  // The same rim with its column solid under it to the top (a wall rising one over the lava): stopped.
  const rimWall = world((p) => (p.x === 2 && p.y >= -3 && p.y <= 1 ? "stone" : p.y < -3 ? "stone" : p.y <= 0 ? "lava" : "air"));
  assert.equal(swimClear(rimWall, { x: 0.5, y: 0, z: 0.5 }, { x: 4.5, y: 0, z: 0.5 }, 0), false);
  // A rock at the top with nothing over it: a footing level with the lava (the body gets out onto it).
  const rock = world((p) => (p.x === 2 && p.z === 0 && p.y === 0 ? "stone" : p.y < -3 ? "stone" : p.y <= 0 ? "lava" : "air"));
  assert.ok(swimClear(rock, { x: 0.5, y: 0, z: 0.5 }, { x: 4.5, y: 0, z: 0.5 }, 0));
});

test("17g z17f-s7's open sea, 8 under its top: the line walls off nothing and presses towards the sea's floor; the fix swims for the nearest wall at its top (9.5 off: out of reach at its health)", () => {
  const f7 = siteLookup(readSite("17g-z17f-s7-sea")) as unknown as Lookup;
  const feet = V(-2071, 24, 2342);
  const here = { x: -2070.3, y: 24.2, z: 2342.4 };
  assert.equal(lavaTopOver(f7, feet), 31);
  const lineWays = line(() => planWays(f7, feet, opts({ here })));
  assert.deepEqual(lineWays.map((w) => w.kind), ["wall", "away"], lineWays.map(show).join(" | "));
  const ways = planWays(f7, feet, opts({ here }));
  assert.deepEqual(ways.map((w) => w.kind), ["edge", "away"], ways.map(show).join(" | "));
  const edge = ways[0];
  assert.ok(edge.kind === "edge" && edge.plan.ring === 8 && edge.plan.length > 9 && edge.plan.length < 10, show(edge));
});

test("17g touchAcross: across to where the box (0.6 wide) meets a cell's column; 0 in it or touching it", () => {
  assert.equal(touchAcross({ x: 0.5, y: 0, z: 0.5 }, V(0, 0, 0)), 0);
  assert.equal(touchAcross({ x: 2.7, y: 0, z: 0.5 }, V(3, 0, 0)), 0);
  assert.ok(Math.abs(touchAcross({ x: 0.5, y: 0, z: 0.5 }, V(3, 0, 0)) - 2.2) < 1e-9);
  assert.ok(Math.abs(touchAcross({ x: 0.5, y: 0, z: 0.5 }, V(3, 0, 3)) - Math.hypot(2.2, 2.2)) < 1e-9);
  // z17c-s3 from where the escape planned first: the lip under the ledge 1.2, the walk's footing 2.9.
  assert.ok(Math.abs(touchAcross(SUNK_AT, V(54, 31, -2191)) - Math.hypot(0.9, 0.8)) < 1e-9);
  assert.ok(Math.abs(touchAcross(SUNK_AT, NOTCH) - 2.9) < 1e-9);
});
