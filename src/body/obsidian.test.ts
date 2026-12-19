// mc.obsidian's rules (5k): where to pour, which obsidian is safe to mine, where to stand to pour.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { pourCells, roomFor, safeToMine, standCells, waterNear } from "./obsidian";

type Cell = { name: string; boundingBox: string };
/** Stone up to y 0 (feet at 1) over x -10..10, z -10..10; `blocks` on top of that; air elsewhere. */
const world = (blocks: Record<string, string>) => (p: Vec3): Cell | null => {
  const name = blocks[`${p.x},${p.y},${p.z}`] ?? (p.y <= 0 && Math.abs(p.x) <= 10 && Math.abs(p.z) <= 10 ? "stone" : "air");
  return { name, boundingBox: ["air", "lava", "water"].includes(name) ? "empty" : "block" } as Cell;
};

/** A 2 by 2 pool of still lava at y 0, x 3..4, z 0..1 (stone under it). */
const POOL = { "3,0,0": "lava", "4,0,0": "lava", "3,0,1": "lava", "4,0,1": "lava" };

test("the pour cell is on the shore a block above the lava, beside it; obsidian with lava beside it is not mined", () => {
  const blockAt = world(POOL) as never;
  const cells = pourCells(blockAt, [new Vec3(3, 0, 0)], new Vec3(0, 1, 0));
  assert.deepEqual(cells.map((c) => c.toString()), ["(2, 1, 0)", "(3, 1, -1)"]);
  const mined = world({ ...POOL, "3,0,0": "obsidian" }) as never;
  assert.equal(safeToMine(mined, new Vec3(3, 0, 0)), false, "lava beside it");
  const alone = world({ "3,0,0": "obsidian" }) as never;
  assert.equal(safeToMine(alone, new Vec3(3, 0, 0)), true);
  // A pool two deep: the top layer turned, lava left under it (batch 5, r1a: a death in the hole).
  const overLava = world({ "3,1,0": "obsidian", "3,0,0": "lava" }) as never;
  assert.equal(safeToMine(overLava, new Vec3(3, 1, 0)), false, "lava under it");
});

test("where to stand to pour: 2 or 3 off the pour cell at its level, firm ground round it, no lava beside it; never at an edge (n1's hillside)", () => {
  const w = new Vec3(2, 1, 0);
  const flat = standCells(world(POOL) as never, w, new Vec3(0, 1, 0));
  assert.ok(flat.length > 0);
  assert.equal(flat[0].toString(), "(0, 1, 0)", "the nearest to the bot first");
  for (const c of flat) {
    const d = Math.max(Math.abs(c.x - w.x), Math.abs(c.z - w.z));
    assert.ok(d >= 2 && d <= 3 && c.y === w.y, `${c} is 2 or 3 off at the level`);
    assert.ok(c.x <= 1 || c.x >= 6 || Math.abs(c.z - 0.5) > 2, `${c} is not beside the lava`);
  }
  // n1: a drop of 5 right west of x 0: the cells at x 0 stand at an edge, x -1 has no floor.
  const cliff: Record<string, string> = { ...POOL };
  for (let z = -10; z <= 10; z++) for (let y = -4; y <= 0; y++) for (let x = -10; x <= -1; x++) cliff[`${x},${y},${z}`] = "air";
  const atCliff = standCells(world(cliff) as never, w, new Vec3(0, 1, 0));
  assert.ok(atCliff.every((c) => c.x >= 1), `none at the edge: ${atCliff.join(" ")}`);
  assert.ok(atCliff.length > 0, "still somewhere to stand (along the shore)");
});

test("room for the obsidian (5m2: mc.obsidian with no free slot mined drops it could not take up): a free slot, or a stack of obsidian under 64", () => {
  assert.equal(roomFor(0, [{ name: "cobblestone", count: 64 }]), false);
  assert.equal(roomFor(1, []), true);
  assert.equal(roomFor(0, [{ name: "obsidian", count: 63 }]), true);
  assert.equal(roomFor(0, [{ name: "obsidian", count: 64 }]), false);
});

test("6d: the pour's water near the bot or the pour cell (a block up or down, within 4) keeps it standing; none, or further, does not", () => {
  const water = new Set(["5,64,0", "0,65,3"]);
  const at = (p: Vec3) => ({ name: water.has(`${p.x},${p.y},${p.z}`) ? "water" : "air", boundingBox: "empty" }) as never;
  assert.equal(waterNear(at, [new Vec3(0, 64, 0)]), true, "water at (0, 65, 3): 3 off, a block up");
  assert.equal(waterNear(at, [new Vec3(10, 64, 10)]), false);
  assert.equal(waterNear(at, [new Vec3(9, 64, 0)]), true, "4 off");
  assert.equal(waterNear(at, [new Vec3(10, 64, 0)]), false, "5 off");
});
