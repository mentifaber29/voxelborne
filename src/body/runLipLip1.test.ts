// Round lip1 (docs/phases/lip1.md): the way out of a run of water that carries a body to lava (runLip.ts), pure.
// Toby on 2026-12-11 in the owner's own world: held at a lava lake's lip by the water of its portal's cast for two and a half
// minutes. The owner's word: out by itself, against the run as a rule, else a block into the lava at the lip and over it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { waterPullsIntoLava, type CellInfo, type Lookup } from "./lavaFlow";
import { COVER_MOST, coverCell, noWayOutOfRun, outOfRunFirst, runEnd, runLipKnobs, runStand, runStart, runWayOut } from "./runLip";

const EMPTY = new Set(["air", "cave_air", "lava", "water", "fire"]);
const at = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);
type Cells = Record<string, string>;

function world(cells: Cells): Lookup {
  return (p: Vec3): CellInfo => {
    const raw = cells[at(p.x, p.y, p.z)] ?? "air";
    const [name, level] = raw.split(":");
    return { name, boundingBox: EMPTY.has(name) ? "empty" : "block", metadata: level ? Number(level) : 0 };
  };
}

function fill(c: Cells, a: [number, number, number], b: [number, number, number], name: string): void {
  for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) c[at(x, y, z)] = name;
}

/** A source's sheet on a floor: its levels by the steps from the source, 7 the thinnest, over `on` only. */
function sheet(c: Cells, source: [number, number, number], on: (x: number, z: number) => boolean): void {
  for (let x = source[0] - 7; x <= source[0] + 7; x++) {
    for (let z = source[2] - 7; z <= source[2] + 7; z++) {
      const d = Math.abs(x - source[0]) + Math.abs(z - source[2]);
      if (d <= 7 && on(x, z)) c[at(x, source[1], z)] = d === 0 ? "water" : `water:${d}`;
    }
  }
}

/**
 * The cast's place in kind: a floor of obsidian (its top at y 1) from x 0 east, the lake's lava west of it level with the floor,
 * a source at (7, 1, 0) and its sheet over the floor, its thin end (level 7) at the lip, (0, 1, 0).
 */
function lipSite(extra: Cells = {}): Lookup {
  const c: Cells = {};
  fill(c, [-8, -1, -8], [16, -1, 8], "stone");
  fill(c, [-8, 0, -8], [-1, 0, 8], "lava");
  fill(c, [0, 0, -8], [16, 0, 8], "obsidian");
  sheet(c, [7, 1, 0], (x) => x >= 0);
  return world({ ...c, ...extra });
}

/**
 * An island in a lake: a floor of 3 by 3 (x 0..2, z 0..2, its top at y 1), a source in its middle and its water over all of it,
 * lava round it level with the floor, and a shore of stone from x 5 east (two lava cells between).
 */
function islandSite(extra: Cells = {}): Lookup {
  const c: Cells = {};
  fill(c, [-6, -1, -6], [12, -1, 8], "stone");
  fill(c, [-6, 0, -6], [4, 0, 8], "lava");
  fill(c, [0, 0, 0], [2, 0, 2], "obsidian");
  fill(c, [5, 0, -6], [12, 0, 8], "stone");
  sheet(c, [1, 1, 1], (x, z) => x >= 0 && x <= 2 && z >= 0 && z <= 2);
  return world({ ...c, ...extra });
}

const cells = (way: { cells: Vec3[] } | null): string => (way ? way.cells.map((c) => `${c.x},${c.y},${c.z}`).join(" ") : "none");

test("lip1 runStand, coverCell and runEnd: where a body walks, where a block gives it a floor, where a way out ends", () => {
  const w = lipSite({ [at(3, 0, 5)]: "magma_block", [at(4, 1, 5)]: "fire", [at(5, 1, 5)]: "stone", [at(6, 2, 5)]: "stone" });
  // In the sheet and on the dry floor beside it; not on magma, in fire, in a block, under a block at the head, over the lake.
  assert.equal(runStand(w, V(0, 1, 0)), true);
  assert.equal(runStand(w, V(2, 1, 5)), true);
  for (const c of [V(3, 1, 5), V(4, 1, 5), V(5, 1, 5), V(6, 1, 5), V(-1, 1, 0)]) assert.equal(runStand(w, c), false, c.toString());
  // Not in water two deep.
  const deep = world({ [at(0, 0, 0)]: "stone", [at(0, 1, 0)]: "water", [at(0, 2, 0)]: "water" });
  assert.equal(runStand(deep, V(0, 1, 0)), false);
  // A block gives the cell over the lake a floor: into the lava level with the floor; over a lake one lower into the air over it.
  assert.deepEqual(coverCell(w, V(-1, 1, 0)), V(-1, 0, 0));
  const lower = world({ [at(0, 0, 0)]: "stone", [at(1, -1, 0)]: "lava" });
  assert.deepEqual(coverCell(lower, V(1, 1, 0)), V(1, 0, 0));
  // Not over a drop with no lava under it, nor where the cell already has a floor.
  assert.equal(coverCell(world({ [at(0, 0, 0)]: "stone" }), V(1, 1, 0)), null);
  assert.equal(coverCell(w, V(2, 1, 5)), null);
  // A way ends on dry floor with no lava beside it; at the lip's side never; in the run never; in the source's own cell (no push).
  assert.equal(runEnd(w, V(2, 1, 5)), "dry");
  assert.equal(runEnd(w, V(0, 1, 4)), null);
  assert.ok(waterPullsIntoLava(w, { x: 2.5, y: 1, z: 0.5 }));
  assert.equal(runEnd(w, V(2, 1, 0)), null);
  assert.equal(runEnd(w, V(7, 1, 0)), "still");
});

test("lip1 at the lip of the cast's run: out on foot, up the run and sideways out of the sheet to dry floor clear of the lava", () => {
  const w = lipSite();
  // Held at the lip, the box half out over the lake (lavaGuardLip1.test.ts: where the guard's sneak holds it).
  const pos = { x: -0.29, y: 1, z: 0.5 };
  assert.ok(waterPullsIntoLava(w, pos));
  assert.deepEqual(runStart(w, pos), V(0, 1, 0));
  const way = runWayOut(w, pos, { blocks: 64 });
  assert.ok(way);
  // No block is used where a way on foot is there, and the way keeps off the lip's side: a cell up the run first.
  assert.deepEqual(way.cover, []);
  assert.equal(way.dry, true);
  assert.equal(cells(way), "1,1,0 1,1,1 1,1,2");
  assert.equal(runEnd(w, way.cells[way.cells.length - 1]), "dry");
  // The same with no block carried.
  assert.equal(cells(runWayOut(w, pos)), "1,1,0 1,1,1 1,1,2");
});

test("lip1 the sheet walled in at its sides: the way goes up the run, past the source, to the dry floor behind it", () => {
  // Walls two high along both sides of the run's lane (z -1 and 1) from the lip to x 9: the only way out is east.
  const walls: Cells = {};
  fill(walls, [0, 1, -1], [9, 2, -1], "stone");
  fill(walls, [0, 1, 1], [9, 2, 1], "stone");
  const c: Cells = {};
  fill(c, [-8, -1, -8], [16, -1, 8], "stone");
  fill(c, [-8, 0, -8], [-1, 0, 8], "lava");
  fill(c, [0, 0, -8], [16, 0, 8], "obsidian");
  for (let x = 0; x <= 14; x++) c[at(x, 1, 0)] = x === 7 ? "water" : `water:${Math.abs(x - 7)}`;
  const w = world({ ...c, ...walls });
  const way = runWayOut(w, { x: 0.3, y: 1, z: 0.5 });
  assert.ok(way);
  assert.deepEqual(way.cover, []);
  // East of the source the water runs east, to no lava: a cell there would end the way only if no dry one were to be had. The
  // first dry floor clear of the lava is past the walls' east end, beside the lane.
  assert.equal(way.dry, true);
  assert.deepEqual(way.cells[way.cells.length - 1], V(10, 1, 1));
  assert.ok(way.cells.every((cell, i) => i === 0 || cell.distanceTo(way.cells[i - 1]) === 1));
});

test("lip1 an island in the lake, its floor all under the run: blocks into the lava at the lip, and over them to the shore", () => {
  const w = islandSite();
  const pos = { x: 2.7, y: 1, z: 1.5 };
  assert.ok(waterPullsIntoLava(w, pos));
  const way = runWayOut(w, pos, { blocks: 8 });
  assert.ok(way);
  assert.equal(cells(way), "3,1,1 4,1,1 5,1,1 6,1,1");
  assert.deepEqual(way.cover, [V(3, 1, 1), V(4, 1, 1)]);
  assert.equal(way.dry, true);
  // One block carried: not enough for the two cells; no block: none either. Then the water that runs to no lava, the source's cell.
  for (const blocks of [1, 0]) {
    const still = runWayOut(w, pos, { blocks });
    assert.ok(still);
    assert.equal(cells(still), "1,1,1");
    assert.equal(still.dry, false);
    assert.deepEqual(still.cover, []);
  }
  // A lake wider than the blocks a way may cover: no way over it.
  assert.ok(COVER_MOST < 9);
  const wide: Cells = {};
  fill(wide, [5, 0, -6], [12, 0, 8], "lava");
  assert.equal(cells(runWayOut(islandSite(wide), pos, { blocks: 64 })), "1,1,1");
});

test("lip1 steps: up a bank out of the water where there is room to jump, down a step; never from a cell with a roof at the head", () => {
  // The run's lane walled in as above, but with a bank one higher at its north side at x 3 (dry, clear of the lava).
  const c: Cells = {};
  fill(c, [-8, -1, -8], [16, -1, 8], "stone");
  fill(c, [-8, 0, -8], [-1, 0, 8], "lava");
  fill(c, [0, 0, -8], [16, 0, 8], "obsidian");
  for (let x = 0; x <= 14; x++) c[at(x, 1, 0)] = x === 7 ? "water" : `water:${Math.abs(x - 7)}`;
  fill(c, [0, 1, 1], [14, 2, 1], "stone");
  fill(c, [0, 1, -1], [14, 1, -1], "stone");
  fill(c, [0, 2, -1], [2, 2, -1], "stone");
  fill(c, [4, 2, -1], [14, 2, -1], "stone");
  const pos = { x: 0.3, y: 1, z: 0.5 };
  // The bank's top at (3, 2, -1): three cells up the run and one step up.
  assert.equal(cells(runWayOut(world(c), pos)), "1,1,0 2,1,0 3,1,0 3,2,-1");
  // A roof over the run's cell there: no room to jump from it; the long way east instead.
  const roofed = runWayOut(world({ ...c, [at(3, 3, 0)]: "stone" }), pos);
  assert.ok(roofed);
  assert.notDeepEqual(roofed.cells[roofed.cells.length - 1], V(3, 2, -1));
  // A step down out of the run to a dry floor one lower.
  const d: Cells = {};
  fill(d, [-8, -2, -8], [16, -2, 8], "stone");
  fill(d, [-8, -1, -8], [-1, 0, 8], "lava");
  fill(d, [0, -1, -8], [16, 0, 8], "obsidian");
  for (let x = 0; x <= 14; x++) d[at(x, 1, 0)] = x === 7 ? "water" : `water:${Math.abs(x - 7)}`;
  fill(d, [0, 1, 1], [14, 2, 1], "stone");
  fill(d, [0, 1, -1], [14, 2, -1], "stone");
  d[at(3, 1, -1)] = "air";
  d[at(3, 2, -1)] = "air";
  fill(d, [3, 0, -3], [3, 0, -1], "air");
  fill(d, [3, 1, -3], [3, 2, -2], "air");
  const down = runWayOut(world(d), pos);
  assert.ok(down);
  assert.equal(cells(down), "1,1,0 2,1,0 3,1,0 3,0,-1");
});

test("lip1 the look before the body is taken: with a way out nothing is said; with none the model is told what holds it and what gets it out", () => {
  // The run in a lane (walls two high at its sides and behind its source), the lake two wide, a shore of stone west of it.
  const lane: Cells = {};
  fill(lane, [0, 1, -1], [8, 2, -1], "stone");
  fill(lane, [0, 1, 1], [8, 2, 1], "stone");
  fill(lane, [8, 1, 0], [8, 2, 0], "stone");
  fill(lane, [-8, 0, -8], [-3, 0, 8], "stone");
  const body = (w: Lookup, blocks: number): Parameters<typeof noWayOutOfRun>[0] =>
    ({ blockAt: (p: Vec3) => w(p), entity: { position: V(0.5, 1, 0.5) }, inventory: { items: () => (blocks > 0 ? [{ name: "cobblestone", count: blocks }] : []) } }) as never;
  const pull = waterPullsIntoLava(lipSite(lane), { x: 0.5, y: 1, z: 0.5 });
  assert.ok(pull);
  // In the open a way on foot; in the lane a way over the lava with blocks carried.
  assert.equal(noWayOutOfRun(body(lipSite(), 0), pull), null);
  assert.equal(noWayOutOfRun(body(lipSite(lane), 16), pull), null);
  // In the lane with none: no way, and the words.
  assert.equal(
    noWayOutOfRun(body(lipSite(lane), 0), pull),
    `standing in water that runs into the lava at (${pull.lava.x}, ${pull.lava.y}, ${pull.lava.z}), ${pull.blocks} blocks on; no way out of it found within 12 blocks (on foot through water one deep; no blocks carried to cover the lava with): held at the edge by a sneak meanwhile. Dig or build a way out from here (mc.mine, mc.place), or take the water's source up with a bucket`
  );
});

test("lip1 a walk's first step: nothing where the body is in no run to lava, where no way leads out of it on foot, or with the knob off", async () => {
  const lane: Cells = {};
  fill(lane, [0, 1, -1], [8, 2, -1], "stone");
  fill(lane, [0, 1, 1], [8, 2, 1], "stone");
  fill(lane, [8, 1, 0], [8, 2, 0], "stone");
  fill(lane, [-8, 0, -8], [-3, 0, 8], "stone");
  // A bot that fails the test at the first key pressed: the step that walks is the server test's.
  const ctx = (w: Lookup, pos: Vec3, inWater: boolean): Parameters<typeof outOfRunFirst>[0] =>
    ({
      signal: new AbortController().signal,
      bot: {
        blockAt: (p: Vec3) => w(p),
        entity: { position: pos, isInWater: inWater, onGround: true },
        inventory: { items: () => [{ name: "cobblestone", count: 16 }] },
        setControlState: () => assert.fail("a key pressed"),
        clearControlStates: () => assert.fail("the keys cleared")
      }
    }) as never;
  // Dry floor beside the sheet; still water with no lava near.
  assert.equal(await outOfRunFirst(ctx(lipSite(), V(1.5, 1, 4.5), false)), null);
  const pool: Cells = {};
  fill(pool, [-4, 0, -4], [4, 0, 4], "stone");
  pool[at(0, 1, 0)] = "water";
  assert.equal(await outOfRunFirst(ctx(world(pool), V(0.5, 1, 0.5), true)), null);
  // Between walls with the lake at the run's end: no way on foot (the blocks carried are the reaction's, not a walk's).
  assert.ok(waterPullsIntoLava(lipSite(lane), { x: 0.5, y: 1, z: 0.5 }));
  assert.equal(await outOfRunFirst(ctx(lipSite(lane), V(0.5, 1, 0.5), true)), null);
  // In the open, where a way on foot is there: nothing with the knob off.
  assert.ok(runWayOut(lipSite(), V(0.5, 1, 0.5), { blocks: 0 }));
  runLipKnobs.first = false;
  try {
    assert.equal(await outOfRunFirst(ctx(lipSite(), V(0.5, 1, 0.5), true)), null);
  } finally {
    runLipKnobs.first = true;
  }
});
