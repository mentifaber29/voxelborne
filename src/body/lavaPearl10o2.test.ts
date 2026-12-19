// Round 10o2 (docs/phases/10o2.md): the pearl out of the lava (lavaPearl.ts, lavaEscape.ts's "pearl" way), without a
// server: the pearl's flight, the landings, the aim at z10f-s3's landing in the lava sea (the fixture 10o-z10f-ledge),
// and that the way comes only when nothing else does.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { lavaExitKnobs, planWays, type WayOptions } from "./lavaEscape";
import type { CellInfo, Lookup } from "./lavaFlow";
import { aimPearl, arrivesOnLanding, lookDirection, PEARL_REACH, PEARL_SPEED, pearlAimKnobs, pearlFlight, pearlLandable } from "./lavaPearl";
import { pearlThrowRefusal, PEARLS_KEPT } from "./pearlsKept";
import { readSite, siteLookup } from "./testing/siteFixture";

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);
const FULL = [[0, 0, 0, 1, 1, 1]];

/** A world of names ("x,y,z" -> name), the rest air. */
function world(cells: Record<string, string>, rest: (p: Vec3) => string = () => "air"): Lookup {
  return (p) => {
    const name = cells[`${p.x},${p.y},${p.z}`] ?? rest(p);
    const empty = name === "air" || name === "lava" || name === "water" || name === "fire";
    const shapes = empty ? [] : name === "soul_sand" ? [[0, 0, 0, 1, 0.875, 1]] : FULL;
    return { name, boundingBox: empty ? "empty" : "block", shapes } as CellInfo;
  };
}

const ledge = (): Lookup => siteLookup(readSite("10o-z10f-ledge")) as unknown as Lookup;
/** z10f-s3 in the lava sea: the escape's first line "at (-1376, 31, 2135)", the body at (-1375.5, 31.2, 2135.7). */
const LANDED = { x: -1375.5, y: 31.2, z: 2135.7 };
const EYES = { x: LANDED.x, y: LANDED.y + 1.62, z: LANDED.z };

/** 14v: the line's aim (lavaPearl.ts pearlAimKnobs.spread off), as this round recorded it. */
function lineAim<T>(f: () => T): T {
  const was = pearlAimKnobs.spread;
  pearlAimKnobs.spread = false;
  try {
    return f();
  } finally {
    pearlAimKnobs.spread = was;
  }
}

test("10o2: a pearl's flight: gravity and drag as the server's, through lava, onto a floor's top or a wall's side", () => {
  // Flat over an endless floor at y 63 (top 64), from 65.5: it comes down on the floor's top, 13 out (10 ticks).
  const floor = world({}, (p) => (p.y === 63 ? "stone" : "air"));
  const flat = pearlFlight(floor, V(0.5, 65.5, 0.5), lookDirection(0, 0).scaled(PEARL_SPEED));
  assert.ok(flat);
  assert.equal(flat.face, "top");
  assert.equal(flat.at.y, 64);
  assert.ok(flat.at.z < -12 && flat.at.z > -15, `north (yaw 0), out ${flat.at.z}`);
  // Lava is no box: through a lava layer onto the floor under it.
  const lava = world({}, (p) => (p.y === 63 ? "stone" : p.y === 64 ? "lava" : "air"));
  assert.equal(pearlFlight(lava, V(0.5, 65.5, 0.5), lookDirection(0, 0).scaled(PEARL_SPEED))!.at.y, 64);
  // A wall 5 north: its side.
  const wall = world({}, (p) => (p.y === 63 || (p.z === -5 && p.y < 70) ? "stone" : "air"));
  const side = pearlFlight(wall, V(0.5, 65.5, 0.5), lookDirection(0, 0).scaled(PEARL_SPEED))!;
  assert.equal(side.face, "side");
  assert.equal(side.at.z, -4);
});

test("10o2: a landing is a dry full floor with two cells of air, no magma, no lava at its height (a shore's edge is one)", () => {
  const ok = world({ "0,63,0": "stone" });
  assert.equal(pearlLandable(ok, V(0, 64, 0)), true);
  assert.equal(pearlLandable(world({ "0,63,0": "soul_sand" }), V(0, 64, 0)), true, "soul sand (7/8 high) holds");
  assert.equal(pearlLandable(world({ "0,63,0": "magma_block" }), V(0, 64, 0)), false);
  assert.equal(pearlLandable(world({ "0,63,0": "stone", "0,65,0": "stone" }), V(0, 64, 0)), false, "one cell of air");
  assert.equal(pearlLandable(world({ "0,63,0": "stone", "0,64,0": "water" }), V(0, 64, 0)), false, "wet");
  assert.equal(pearlLandable(world({ "0,63,0": "stone", "1,63,1": "lava" }), V(0, 64, 0)), true, "lava beside the floor, under the feet: a lava sea's shore");
  assert.equal(pearlLandable(world({ "0,63,0": "stone", "1,65,0": "lava" }), V(0, 64, 0)), false, "lava beside the head");
  assert.equal(pearlLandable(world({ "0,63,0": "stone", "1,64,0": "lava" }), V(0, 64, 0)), false, "lava beside");
  assert.equal(pearlLandable(world({}), V(0, 64, 0)), false, "no floor");
});

test("10o2: z10f-s3 in the lava sea: the aim at the nearest landing without a rim, its throw coming down on it, also a little off (the line's; 14v's holds from all three)", () => {
  const at = ledge();
  const aim = lineAim(() => aimPearl(at, EYES));
  assert.ok(aim, "a landing a throw reaches");
  assert.equal(aim.safe, true, "no rim beside it");
  assert.equal(aim.holds, true, "with the throw's spread");
  assert.ok(aim.distance <= PEARL_REACH && aim.distance > 10, `${aim.distance.toFixed(1)} off`);
  assert.ok(pearlLandable(at, aim.cell));
  // Its own flight on the fixture: on the landing's floor, a body's box on it.
  const hit = pearlFlight(at, V(EYES.x, EYES.y - 0.1, EYES.z), lookDirection(aim.yaw, aim.pitch).scaled(PEARL_SPEED))!;
  assert.equal(hit.face, "top");
  assert.deepEqual([hit.block.x, hit.block.y + 1, hit.block.z], [aim.cell.x, aim.cell.y, aim.cell.z]);
  assert.ok(hit.ticks < 30, `${hit.ticks} ticks in the air`);
  // 10x: the body is put where the pearl was a tick before the hit; it comes down on a landing from there too.
  assert.ok(arrivesOnLanding(at, hit.from), `put at ${hit.from}`);
  assert.deepEqual([aim.arrive.x, aim.arrive.y, aim.arrive.z], [hit.from.x, hit.from.y, hit.from.z]);
  // From where it drifted while the lava burnt it (the run: (-1374.6, 31.5, 2135.9) to (-1372, 31.4, 2136.5)): still one.
  for (const p of [V(-1374.6, 31.5, 2135.9), V(-1372, 31.4, 2136.5)]) assert.ok(lineAim(() => aimPearl(at, { x: p.x, y: p.y + 1.62, z: p.z })), `from ${p}`);
  // 14v (the knob on): from all three an aim every draw of the throw's spread lands (the line's from the last held not: about
  // 45 % of the server's throws there land), the body put over a landing, no longer in the air than the line's.
  for (const p of [V(LANDED.x, LANDED.y, LANDED.z), V(-1374.6, 31.5, 2135.9), V(-1372, 31.4, 2136.5)]) {
    const fix = aimPearl(at, { x: p.x, y: p.y + 1.62, z: p.z });
    assert.ok(fix && fix.holds && fix.share === 1, `from ${p}: ${JSON.stringify(fix)}`);
    assert.ok(arrivesOnLanding(at, fix.arrive), `put at ${fix.arrive}`);
    assert.ok(fix.ticks <= 15, `${fix.ticks} ticks`);
  }
});

const opts = (o: Partial<WayOptions> = {}): WayOptions => ({ blocks: true, maxPillar: 3, digMs: () => 500, dimension: "the_nether", ...o });

test("10o2, 10x: the pearl first whenever one is carried (the owner's word, 2026-11-26): z10f-s3's landing with pearls, without; a wall with a face; a footing beside", () => {
  const at = ledge();
  const feet = V(-1376, 31, 2135);
  // 17g (lavaExitKnobs, docs/phases/17g.md): the line's ways with the round's switches off; with them on no wall in the sea's still
  // lava (nothing under the bot runs dry walled off) and the edge way to the nearest wall at the sea's top within 16 before the press.
  const line = <T>(f: () => T): T => {
    const was = { ...lavaExitKnobs };
    lavaExitKnobs.stillWall = false;
    lavaExitKnobs.edge = false;
    try {
      return f();
    } finally {
      Object.assign(lavaExitKnobs, was);
    }
  };
  assert.deepEqual(line(() => planWays(at, feet, opts({ pearls: 2 })).map((w) => w.kind)), ["pearl", "away"], "no footing, no wall, no face, no shore: the pearl, then the press");
  assert.deepEqual(line(() => planWays(at, feet, opts({ pearls: 0 })).map((w) => w.kind)), ["away"], "none carried: the press as before");
  assert.deepEqual(line(() => planWays(at, feet, opts()).map((w) => w.kind)), ["away"], "not said: none");
  assert.deepEqual(planWays(at, feet, opts({ pearls: 2 })).map((w) => w.kind), ["pearl", "edge", "away"], "17g: the pearl, the edge, the press");
  // Sunk under the lava's top (the server test's first try: feet at y 29, lava over the head): the pearl first, the wall and
  // the press after it (the line; 17g: no wall).
  const sunk = V(-1376, 29, 2135);
  assert.deepEqual(line(() => planWays(at, sunk, opts({ pearls: 2 })).map((w) => w.kind)), ["pearl", "wall", "away"]);
  assert.deepEqual(line(() => planWays(at, sunk, opts({ pearls: 0 })).map((w) => w.kind)), ["wall", "away"], "none carried: as before");
  assert.deepEqual(planWays(at, sunk, opts({ pearls: 2 })).map((w) => w.kind), ["pearl", "edge", "away"], "17g: no wall in still lava");
  // Sunk in a lava sea three over the feet, a rock beside the cell over the head (no footing on it: lava over it): the wall
  // has a face; 10o2 tried it before the pearl, since 10x the pearl first, the wall after it (17g: in the line; none in the
  // sea's still lava with stillWall).
  const deep = world({ "1,2,0": "stone" }, (p) => (p.y < -1 ? "stone" : p.y <= 3 ? "lava" : "air"));
  const withFace = line(() => planWays(deep, V(0, 0, 0), opts({ pearls: 2, digMs: () => Infinity })).map((w) => w.kind));
  assert.ok(withFace[0] === "pearl" && withFace.includes("wall"), withFace.join(", "));
  assert.ok(!planWays(deep, V(0, 0, 0), opts({ pearls: 2, digMs: () => Infinity })).some((w) => w.kind === "wall"), "17g: no wall in still lava");
  assert.ok(!planWays(deep, V(0, 0, 0), opts({ pearls: 0, digMs: () => Infinity })).some((w) => w.kind === "pearl"), "none carried: no pearl");
  // A footing one up beside (5z's lava lake case): 10o2 stepped out and threw none; since 10x the pearl first, the step after it.
  const lake = world({ "1,0,0": "air", "1,-1,0": "stone" }, (p) => (p.y < 0 ? "stone" : p.y === 0 && !(p.x === 1 && p.z === 0) ? "lava" : "air"));
  const kinds = planWays(lake, V(0, 0, 0), opts({ pearls: 5 })).map((w) => w.kind);
  assert.deepEqual(kinds.slice(0, 2), ["pearl", "step"], kinds.join(", "));
  assert.equal(planWays(lake, V(0, 0, 0), opts({ pearls: 0 }))[0].kind, "step", "none carried: the step as before");
});

test("10o2: the program's throws keep the floor as before (9g): only the escape's own throw goes under it", () => {
  const state = { endRun: true, endEntered: false, dimension: "the_nether", pearls: 2, eyes: 0 };
  assert.match(pearlThrowRefusal(state) ?? "", /not thrown/);
  assert.equal(pearlThrowRefusal({ ...state, pearls: PEARLS_KEPT + 1 }), null);
});
