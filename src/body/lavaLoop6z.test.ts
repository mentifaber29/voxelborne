// 6z: the water's run at a lava edge (z1m-open-s7, the line 52b6d4d, 54.5 min), on the geometry the
// server test builds (lavaLoop6z.itest.ts): the floor (obsidian) at y 0 from x 0 east, the lake's top
// (lava, 2 deep) from x -1 west and at (0, 0, +-1), one water source at (7, 1, 0) running 7 cells
// (its level the distance from the source), so its last cell (0, 1, 0) is level 7 beside the lava.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { boxPush, waterFlow, waterPullsIntoLava, type CellInfo, type Lookup } from "./lavaFlow";
import { clearFooting, edgeLava, planWays, type WayOptions } from "./lavaEscape";
import { readSite, siteLookup } from "./testing/siteFixture";

const EMPTY = new Set(["air", "cave_air", "lava", "water", "fire"]);
const at = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);

function world(cells: Record<string, string>, fill = "air"): Lookup {
  return (p: Vec3): CellInfo => {
    const raw = cells[at(p.x, p.y, p.z)] ?? fill;
    const [name, level] = raw.split(":");
    return { name, boundingBox: EMPTY.has(name) ? "empty" : "block", metadata: level ? Number(level) : 0 };
  };
}

/** The run's place: `extra` over it (a cell covered, the water gone). */
function runSite(extra: Record<string, string> = {}): Lookup {
  const c: Record<string, string> = {};
  for (let x = -8; x <= 15; x++) {
    for (let z = -9; z <= 9; z++) {
      for (let y = -4; y <= -2; y++) c[at(x, y, z)] = "deepslate";
      if (x <= 0) c[at(x, -1, z)] = "lava";
      else c[at(x, -1, z)] = "deepslate";
      c[at(x, 0, z)] = x <= -1 ? "lava" : "obsidian";
      const d = Math.abs(x - 7) + Math.abs(z);
      if (x >= 0 && d <= 7) c[at(x, 1, z)] = `water:${d}`;
    }
  }
  c[at(0, 0, 1)] = "lava";
  c[at(0, 0, -1)] = "lava";
  return world({ ...c, ...extra });
}
const opts = (more: Partial<WayOptions> = {}): WayOptions => ({ blocks: true, maxPillar: 3, digMs: () => 600, ...more });

test("6z: the water's push down the run, as the client's physics has it: west along the run, diagonal at its side tongue", () => {
  const w = runSite();
  const end = waterFlow(w, V(0, 1, 0));
  assert.ok(end.x < -0.99 && Math.abs(end.z) < 1e-9, `${end}`);
  const side = waterFlow(w, V(1, 1, 1));
  assert.ok(side.x < -0.7 && side.z > 0.7, `${side}`);
  // A source alone in a basin pushes nowhere; out of water nothing does.
  assert.deepEqual(waterFlow(world({ [at(0, 0, 0)]: "water" }, "stone"), V(0, 0, 0)).toArray(), [0, 0, 0]);
  assert.deepEqual(boxPush(w, { x: 0.5, y: 2, z: 0.5 }).toArray(), [0, 0, 0]);
});

test("6z: the run carries a bot standing in it into the lava past its last cell (the lake's top one lower), from its end and from upstream", () => {
  const w = runSite();
  const atEnd = waterPullsIntoLava(w, { x: 0.5, y: 1, z: 0.5 });
  assert.ok(atEnd, "at the run's end");
  assert.deepEqual(atEnd.lava.toArray(), [-1, 0, 0]);
  assert.deepEqual(atEnd.from.toArray(), [0, 1, 0]);
  assert.ok(atEnd.blocks <= 1, `${atEnd.blocks}`);
  // From two cells upstream (where the model's goTo left the run's bot): the same cell, 3 blocks on.
  const upstream = waterPullsIntoLava(w, { x: 2.5, y: 1, z: 0.5 });
  assert.deepEqual(upstream?.lava.toArray(), [-1, 0, 0]);
  assert.ok((upstream?.blocks ?? 0) > 2.5, `${upstream?.blocks}`);
  // Pushed to the edge already (the box over the lava's cell, the floor's last 0.1 under it).
  assert.deepEqual(waterPullsIntoLava(w, { x: -0.2, y: 1, z: 0.5 })?.lava.toArray(), [-1, 0, 0]);
});

test("6z: no pull where the run ends on a floor (the lava covered), at its side tongue (onto dry floor), in still water, or out of water", () => {
  assert.equal(waterPullsIntoLava(runSite({ [at(-1, 0, 0)]: "cobblestone" }), { x: 0.5, y: 1, z: 0.5 }), null);
  assert.equal(waterPullsIntoLava(runSite(), { x: 1.5, y: 1, z: 1.5 }), null);
  const pool = world({ [at(0, 0, 0)]: "stone", [at(1, 0, 0)]: "stone", [at(0, 1, 0)]: "water", [at(1, 1, 0)]: "water", [at(-1, 0, 0)]: "lava" }, "air");
  assert.equal(waterPullsIntoLava(pool, { x: 0.5, y: 1, z: 0.5 }), null);
  assert.equal(waterPullsIntoLava(runSite(), { x: 0.5, y: 1, z: 4.5 }), null);
});

test("6z: in the lava at the run's end with blocks: the pillar (its block into the lava under the feet) before the step onto the run's end; without blocks a footing the run does not carry back from", () => {
  const w = runSite();
  const feet = V(-1, 0, 0);
  const ways = planWays(w, feet, opts());
  assert.equal(ways[0].kind, "pillar", JSON.stringify(ways));
  assert.deepEqual(ways[1].kind === "step" ? ways[1].target.toArray() : ways[1].kind, [0, 1, 0], JSON.stringify(ways));
  // The lake 4 deep (no pillar under the climb rule): the step onto the run's end, its lava covered once out.
  const deep = planWays(w, feet, opts({ maxPillar: 0 }));
  assert.equal(deep[0].kind, "step");
  // No blocks to cover it with: a footing off the run first (its side tongue runs onto dry floor).
  const bare = planWays(w, feet, opts({ blocks: false }));
  assert.equal(bare[0].kind, "walk", JSON.stringify(bare));
  const target = bare[0].kind === "walk" ? bare[0].target : V(0, 0, 0);
  assert.equal(waterPullsIntoLava(w, target.offset(0.5, 0, 0.5)), null);
  assert.ok(!(target.x === 0 && target.z === 0));
});

test("6z: the lava to cover out at the run's end: where the run carries it first, the cell escaped from, then the edge's cells beside the box", () => {
  const w = runSite();
  const pos = { x: 0.5, y: 1, z: 0.5 };
  const cells = edgeLava(w, pos, V(-1, 0, 0), waterPullsIntoLava(w, pos));
  assert.deepEqual(cells[0].toArray(), [-1, 0, 0]);
  const keys = cells.map(String);
  for (const c of ["(0, 0, 1)", "(0, 0, -1)", "(-1, 0, 1)", "(-1, 0, -1)"]) assert.ok(keys.includes(c), `${c} in ${keys}`);
  assert.equal(new Set(keys).size, keys.length);
  // Nothing under the box's own floor, nothing out of the ring.
  assert.ok(!keys.includes("(0, 0, 0)") && !keys.includes("(-2, 0, 0)"), `${keys}`);
});

test("6z: the walk clear of the edge goes to no footing the run carries back into the lava", () => {
  const w = runSite({ [at(-1, 0, 0)]: "cobblestone" });
  // On the covered cell at the edge: the run's cells east of it end on the cobblestone now, so they count.
  const clear = clearFooting(w, V(-1, 1, 0), new Vec3(-0.5, 1, 0.5), "overworld", 3);
  assert.ok(clear, "a footing");
  assert.equal(waterPullsIntoLava(w, clear.cell.offset(0.5, 0, 0.5)), null);
  // Uncovered, from the run's end: no footing in the run's last cells, which carry it in.
  const open = runSite();
  const c2 = clearFooting(open, V(0, 1, 0), new Vec3(0.5, 1, 0.5), "overworld", 3);
  if (c2) assert.equal(waterPullsIntoLava(open, c2.cell.offset(0.5, 0, 0.5)), null, `${c2.cell}`);
});

test("6z: 6d's death at p1's lake (the pour's water standing over the shore and the wall, server 4's region files): both footings beside the lava cell are the run's, which carries the bot back into it; the pillar first", () => {
  const look = siteLookup(readSite("p1lake-run")) as unknown as Lookup;
  const lava = V(-2509, -55, 6351);
  for (const footing of [V(-2509, -54, 6352), V(-2508, -54, 6351)]) {
    assert.equal(look(footing)?.name, "water");
    assert.deepEqual(waterPullsIntoLava(look, footing.offset(0.5, 0, 0.5))?.lava.toArray(), lava.toArray(), `${footing}`);
  }
  const ways = planWays(look, lava, opts());
  assert.equal(ways[0].kind, "pillar", JSON.stringify(ways.map((w) => w.kind)));
  assert.equal(ways[1].kind, "step");
});
