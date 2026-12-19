// The break-off's memory (5n): the health lost in the last 5 s, and an earlier break-off's walls to
// step back into.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { FAST_LOSS, FAST_LOSS_MS, REUSE_MIN_WALLS, REUSE_WITHIN, lossWithin, reusableCell, wallsStanding, type WalledCell } from "./breakOff";

test("the health lost: the drops within the window summed, older ones not (5n)", () => {
  assert.equal(FAST_LOSS, 6);
  assert.equal(FAST_LOSS_MS, 5000);
  const now = 100_000;
  // 5l's run J at 2.72 min: one fireball (1.7) in the 5 s before the break-off at health 16.
  assert.equal(lossWithin([{ t: now - 6000, d: 3 }, { t: now - 100, d: 1.7 }], 5000, now), 1.7);
  // Burning (1 a second) and two fireballs: falling fast.
  const burning = [0, 1, 2, 3, 4].map((s) => ({ t: now - s * 1000, d: 1 })).concat([{ t: now - 1500, d: 1.6 }, { t: now - 3500, d: 1.6 }]);
  assert.equal(lossWithin(burning, 5000, now), 8.2);
  assert.ok(lossWithin(burning, 5000, now) >= FAST_LOSS);
  assert.equal(lossWithin([], 5000, now), 0);
});

/** A world of air over a stone floor at y 63, with the given solid blocks. */
function world(solid: Array<[number, number, number]>, extra: Record<string, string> = {}): (p: Vec3) => { name: string; boundingBox: string } {
  const set = new Set(solid.map(([x, y, z]) => `${x},${y},${z}`));
  return (p) => {
    const k = `${p.x},${p.y},${p.z}`;
    if (extra[k]) return { name: extra[k], boundingBox: extra[k] === "lava" || extra[k] === "fire" ? "empty" : "block" };
    if (p.y <= 63 || set.has(k)) return { name: p.y <= 63 ? "netherrack" : "cobblestone", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
}

/** The 8 wall cells round (x, 64, z), less the ones named open. */
function walls(x: number, z: number, open: Array<[number, number, number]> = []): Array<[number, number, number]> {
  const cells: Array<[number, number, number]> = [];
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1]) cells.push([x + dx, 64 + dy, z + dz]);
  return cells.filter(([a, b, c]) => !open.some(([d, e, f]) => a === d && b === e && c === f));
}

const cell = (x: number, z: number, dimension = "the_nether"): WalledCell => ({ x, y: 64, z, dimension, at: 0 });

test("an earlier break-off's walls near by are stepped back into, the nearest (5n)", () => {
  assert.equal(REUSE_WITHIN, 8);
  assert.equal(REUSE_MIN_WALLS, 4);
  // Two old cells, one side of each dug open (the way the program left them): 6 of 8 standing.
  const lookup = world([...walls(3, 0, [[4, 64, 0], [4, 65, 0]]), ...walls(-6, 0, [[-7, 64, 0], [-7, 65, 0]])]);
  assert.equal(wallsStanding(lookup, new Vec3(3, 64, 0)), 6);
  const found = reusableCell([cell(-6, 0), cell(3, 0)], lookup, new Vec3(0, 64, 0), "the_nether");
  assert.ok(found);
  assert.deepEqual([found.cell.x, found.cell.y, found.cell.z, found.walls, Math.round(found.distance)], [3, 64, 0, 6, 3]);
});

test("not one too far, too few walls, in the other dimension, blocked, over lava or fire, or the bot in one already (5n)", () => {
  const here = new Vec3(0, 64, 0);
  // 9 across: too far.
  assert.equal(reusableCell([cell(9, 0)], world(walls(9, 0)), here, "the_nether"), null);
  // 3 of 8 left standing.
  assert.equal(reusableCell([cell(3, 0)], world(walls(3, 0).slice(0, 3)), here, "the_nether"), null);
  // In the overworld's list only.
  assert.equal(reusableCell([cell(3, 0, "overworld")], world(walls(3, 0)), here, "the_nether"), null);
  // Its cell filled since.
  assert.equal(reusableCell([cell(3, 0)], world([...walls(3, 0), [3, 64, 0]]), here, "the_nether"), null);
  // Fire in it, lava for a floor.
  assert.equal(reusableCell([cell(3, 0)], world(walls(3, 0), { "3,64,0": "fire" }), here, "the_nether"), null);
  assert.equal(reusableCell([cell(3, 0)], world(walls(3, 0), { "3,63,0": "magma_block" }), here, "the_nether"), null);
  // The bot stands in one: nothing to walk to (the open sides are placed where it stands).
  assert.equal(reusableCell([cell(0, 0), cell(3, 0)], world([...walls(0, 0), ...walls(3, 0)]), here, "the_nether"), null);
  // 3 up: not on its level.
  assert.equal(reusableCell([{ ...cell(2, 0), y: 67 }], world([]), here, "the_nether"), null);
});
