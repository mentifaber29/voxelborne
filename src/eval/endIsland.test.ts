import assert from "node:assert/strict";
import { test } from "node:test";
import { ISLAND_CEILING, ISLAND_TOP, ISLAND_X0, ISLAND_Y0, ISLAND_Z0, ISLAND_SIZE, chunksNotArrived, islandDiff, islandReference, referenceEndStone, type IslandCell } from "./endIsland";

test("the island reference holds the main island: end stone under the arrival platform and round the portal, none above 66", () => {
  const reference = islandReference();
  assert.equal(reference.length, ISLAND_SIZE * ISLAND_SIZE);
  // Under the arrival platform (obsidian at y 48) the island's underside is end stone.
  assert.equal(referenceEndStone(100, 47, 0, reference), true);
  // The ground beside a pillar's foot, and air high above it.
  let top = -1;
  for (let y = ISLAND_Y0; y <= ISLAND_TOP; y++) if (referenceEndStone(30, y, 30, reference)) top = y;
  assert.ok(top >= 55 && top <= ISLAND_TOP, `ground at (30, 30): ${top}`);
  assert.equal(referenceEndStone(30, ISLAND_TOP + 1, 30, reference), false);
  // Off the island: nothing.
  assert.equal(referenceEndStone(ISLAND_X0 + ISLAND_SIZE, 60, 0, reference), false);
});

test("a dug pit and a placed tower come out as two boxes to fill, and other blocks are left alone", () => {
  const reference = islandReference();
  let top = -1;
  for (let y = ISLAND_Y0; y <= ISLAND_TOP; y++) if (referenceEndStone(30, y, 30, reference)) top = y;
  // A pit two wide and three deep at (30..31, 30), an end stone tower at (40, 40) up to 80, and
  // obsidian where the reference has end stone (a pillar's foot): only the first two are fixed.
  const read = (x: number, y: number, z: number): IslandCell | null => {
    if ((x === 30 || x === 31) && z === 30 && y > top - 3 && y <= top) return "air";
    if (x === 40 && z === 40 && y > ISLAND_TOP && y <= 80) return "end_stone";
    if (x === 50 && z === 0 && y === 50) return "other";
    return referenceEndStone(x, y, z, reference) ? "end_stone" : "air";
  };
  const diff = islandDiff(read, reference);
  assert.equal(diff.unread, 0);
  assert.equal(diff.added, 6);
  assert.equal(diff.removed, 80 - ISLAND_TOP);
  assert.deepEqual(
    diff.fixes.map((f) => `${f.block} x ${f.x0}..${f.x1} z ${f.z} y ${f.y0}..${f.y1}`).sort(),
    [`air x 40..40 z 40 y ${ISLAND_TOP + 1}..80`, `end_stone x 30..31 z 30 y ${top - 2}..${top}`].sort()
  );
});

test("a chunk that reads as air where the island has end stone has not arrived: mineflayer makes an empty column before the blocks come", () => {
  const reference = islandReference();
  // Chunk (1, 1) is x 16..31, z 16..31, full of island; (-7, -7) lies off its edge.
  const asTheReference = (x: number, y: number, z: number): IslandCell => (referenceEndStone(x, y, z, reference) ? "end_stone" : "air");
  assert.deepEqual(chunksNotArrived(asTheReference, reference), []);
  const emptyColumn = (x: number, y: number, z: number): IslandCell => (Math.floor(x / 16) === 1 && Math.floor(z / 16) === 1 ? "air" : asTheReference(x, y, z));
  assert.deepEqual(chunksNotArrived(emptyColumn, reference), ["1,1"]);
  const unknown = (x: number, y: number, z: number): IslandCell | null => (Math.floor(x / 16) === 1 && Math.floor(z / 16) === 1 ? null : asTheReference(x, y, z));
  assert.deepEqual(chunksNotArrived(unknown, reference), ["1,1"]);
  // A pit dug into it is no missing chunk.
  const pit = (x: number, y: number, z: number): IslandCell => (x >= 20 && x <= 22 && z >= 20 && z <= 22 && y >= 55 ? "air" : asTheReference(x, y, z));
  assert.deepEqual(chunksNotArrived(pit, reference), []);
});

test("columns whose chunk is not at the client are left out and counted", () => {
  const reference = islandReference();
  const read = (x: number, y: number, z: number): IslandCell | null => (z === ISLAND_Z0 ? null : referenceEndStone(x, y, z, reference) ? "end_stone" : "air");
  const diff = islandDiff(read, reference);
  assert.equal(diff.unread, ISLAND_SIZE);
  assert.equal(diff.fixes.length, 0);
  assert.ok(ISLAND_CEILING > ISLAND_TOP);
});
