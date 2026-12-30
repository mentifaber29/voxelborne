import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3 } from "vec3";
import type { Block } from "prismarine-block";
import { diagonalAgainstCurrent } from "./currentCorner";

/** A floor of stone at y 0, water of the levels named at y 1 ("x,z": level, 0 a source), holes in the floor. */
function world(levels: Record<string, number>, holes: string[] = []) {
  return (p: Vec3): Block | null => {
    const key = `${p.x},${p.z}`;
    if (p.y === 0) return { name: holes.includes(key) ? "air" : "stone", boundingBox: holes.includes(key) ? "empty" : "block" } as Block;
    if (p.y === 1 && key in levels) return { name: "water", boundingBox: "empty", getProperties: () => ({ level: levels[key] }) } as unknown as Block;
    return { name: "air", boundingBox: "empty" } as Block;
  };
}
const NODE = { x: 0, y: 1, z: 0 };
const DIR = { x: -1, z: -1 };
/** The cells (dx, dy, dz) that are rock. */
const rock = (...cells: string[]) => (dx: number, dy: number, dz: number): boolean => cells.includes(`${dx},${dy},${dz}`);
const RUN = { "0,0": 6, "0,-1": 5, "-1,-1": 4 };

test("star1: past a closed corner in running water no diagonal, whichever side is closed and at the head too", () => {
  assert.equal(diagonalAgainstCurrent(world(RUN), rock("-1,0,0", "-1,1,0"), NODE, DIR), true);
  assert.equal(diagonalAgainstCurrent(world(RUN), rock("-1,1,0"), NODE, DIR), true);
  assert.equal(diagonalAgainstCurrent(world({ "0,0": 6, "-1,0": 5, "-1,-1": 4 }), rock("0,0,-1", "0,1,-1"), NODE, DIR), true);
});

test("star1: running water in one of the three cells is enough", () => {
  for (const cell of ["0,0", "0,-1", "-1,-1"]) assert.equal(diagonalAgainstCurrent(world({ [cell]: 7 }), rock("-1,0,0"), NODE, DIR), true, cell);
});

test("star1: dry ground and still water as before", () => {
  assert.equal(diagonalAgainstCurrent(world({}), rock("-1,0,0"), NODE, DIR), false);
  assert.equal(diagonalAgainstCurrent(world({ "0,0": 0, "0,-1": 0, "-1,-1": 0 }), rock("-1,0,0"), NODE, DIR), false);
});

test("star1: both sides open, or both closed, as before", () => {
  assert.equal(diagonalAgainstCurrent(world(RUN), rock(), NODE, DIR), false);
  assert.equal(diagonalAgainstCurrent(world(RUN), rock("-1,0,0", "0,0,-1"), NODE, DIR), false);
});

test("star1: the open side without a floor is no way round: as before", () => {
  assert.equal(diagonalAgainstCurrent(world(RUN, ["0,-1"]), rock("-1,0,0"), NODE, DIR), false);
});
