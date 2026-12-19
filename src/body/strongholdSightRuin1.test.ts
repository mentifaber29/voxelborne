// ruin1 (docs/phases/ruin1.md): an ocean ruin's brick is wet, the stronghold's stay dry, on tobycm7-18's own blocks (read from
// the run's recording at 1700 s into its piece): the ruin's chiseled brick the watcher took for the stronghold at
// 161.6 min, the brick of findStronghold's later look at it, a brick of the ruin sunk into the sea bed, and two bricks of the
// real stronghold under the start's column (a corridor's wall, and its top under the flooded cave).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import type { Vec3 } from "vec3";
import { strongholdSign, strongholdSightKnobs, wetAt, WET_ABOVE } from "./strongholdSight";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */

type Cell = { at: [number, number, number]; name: string; sides: string[]; above: Array<[number, string]> };

/** A world of the cell, its six sides (+x, -x, +y, -y, +z, -z) and its column above as the recording has them; nothing else. */
function worldOf(cell: Cell): (p: Vec3) => Block | null {
  const [x, y, z] = cell.at;
  const names = new Map<string, string>([[`${x},${y},${z}`, cell.name]]);
  const sides: Array<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  sides.forEach(([dx, dy, dz], i) => names.set(`${x + dx},${y + dy},${z + dz}`, cell.sides[i]));
  for (const [ay, name] of cell.above) names.set(`${x},${ay},${z}`, name);
  return (p: Vec3) => {
    const name = names.get(`${p.x},${p.y},${p.z}`);
    if (!name) return null;
    const [bare, waterlogged] = name.split("*");
    // A property not named is its first value in fromProperties (a stair waterlogged): named either way.
    return BlockFor.fromProperties(bare, bare === "water" ? { level: 0 } : { waterlogged: waterlogged !== undefined }, 0);
  };
}

const column = (from: number, names: string[]): Array<[number, string]> => names.map((n, i) => [from + i, n]);
const repeat = (n: number, name: string): string[] => Array.from({ length: n }, () => name);

/** The ruin's chiseled brick the watcher took for the stronghold (161.57 min, from (1340, 61, -171)): kelp on three sides. */
const SEEN: Cell = {
  at: [1381, 34, -202],
  name: "chiseled_stone_bricks",
  sides: ["chiseled_stone_bricks", "kelp_plant", "kelp_plant", "mossy_stone_bricks", "chiseled_stone_bricks", "kelp_plant"],
  above: column(35, [...repeat(8, "kelp_plant"), "kelp", ...repeat(7, "water")])
};
/** findStronghold's look at 169.96 min: a mossy brick in gravel with kelp on its top. */
const SEEN_AGAIN: Cell = {
  at: [1379, 32, -201],
  name: "mossy_stone_bricks",
  sides: ["gravel", "gravel", "kelp_plant", "cracked_stone_bricks", "polished_granite", "gravel"],
  above: column(33, [...repeat(10, "kelp_plant"), "kelp", ...repeat(5, "water")])
};
/** A brick of the ruin sunk into the sea bed: stone and bricks round it, kelp 9 above (one of its 169 bricks with no water beside). */
const SUNK: Cell = {
  at: [1381, 26, -201],
  name: "stone_bricks",
  sides: ["chiseled_stone_bricks", "stone_bricks", "stone", "stone", "cracked_stone_bricks", "mossy_stone_bricks"],
  above: column(27, [...repeat(6, "stone"), "gravel", "chiseled_stone_bricks", "kelp_plant", "kelp", ...repeat(6, "water")])
};
/** The real stronghold's corridor wall 9 west of the start's column (1316, -140): the corridor's air below it, rock above. */
const CORRIDOR: Cell = {
  at: [1307, 7, -140],
  name: "stone_bricks",
  sides: ["stone_bricks", "stone_bricks", "stone", "cave_air", "mossy_stone_bricks", "stone_bricks"],
  above: column(8, ["stone", ...repeat(4, "gravel"), ...repeat(11, "stone")])
};
/** The stronghold's top right under the start's column: the flooded cave's water 14 above it. */
const TOP: Cell = {
  at: [1316, 13, -141],
  name: "stone_bricks",
  sides: ["stone_bricks", "stone_bricks", "stone", "cave_air", "stone_bricks", "stone_bricks"],
  above: column(14, [...repeat(6, "stone"), "copper_ore", ...repeat(6, "stone"), ...repeat(3, "water")])
};

const sign = (cell: Cell): boolean => strongholdSign(cell.name.split("*")[0], cell.at[1], wetAt(worldOf(cell), { x: cell.at[0], y: cell.at[1], z: cell.at[2] }));

test("tobycm7-18's ruin: the brick taken for the stronghold, the one looked at again and one sunk into the sea bed are wet; the line took all three for dry", () => {
  try {
    for (const cell of [SEEN, SEEN_AGAIN, SUNK]) {
      strongholdSightKnobs.wet = false;
      assert.equal(sign(cell), true, `the line: ${cell.name} at ${cell.at.join(", ")} a stronghold's`);
      strongholdSightKnobs.wet = true;
      assert.equal(sign(cell), false, `ruin1: ${cell.name} at ${cell.at.join(", ")} an ocean ruin's`);
    }
  } finally {
    strongholdSightKnobs.wet = true;
  }
});

test("tobycm7-18's stronghold stays dry: a corridor's wall, and its top with the flooded cave's water 14 above it", () => {
  assert.equal(WET_ABOVE, 12);
  assert.equal(sign(CORRIDOR), true);
  assert.equal(sign(TOP), true);
  // Water within WET_ABOVE over the top would be a sunk ruin's: the cave's water 12 above it.
  const nearer: Cell = { ...TOP, above: column(14, [...repeat(10, "stone"), ...repeat(3, "water")]) };
  assert.equal(sign(nearer), false);
});

test("water as the game counts it: seagrass, a bubble column, a waterlogged stair beside or the brick waterlogged itself", () => {
  const dry: Cell = { at: [0, 20, 0], name: "stone_bricks", sides: repeat(6, "stone"), above: [] };
  assert.equal(sign(dry), true);
  for (const wet of ["seagrass", "tall_seagrass", "bubble_column", "kelp", "water", "stone_brick_stairs*wl"]) {
    assert.equal(sign({ ...dry, sides: ["stone", "stone", "stone", "stone", "stone", wet] }), false, wet);
  }
  assert.equal(sign({ ...dry, name: "stone_brick_stairs*wl" }), false, "a waterlogged stair itself");
  assert.equal(sign({ ...dry, name: "stone_brick_stairs" }), true, "a stair in the dry");
});
