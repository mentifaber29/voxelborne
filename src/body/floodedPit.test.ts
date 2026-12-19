// shaft1 (the beach village, 2026-12-08; docs/phases/shaft1.md): the way out of a flooded pit, its pure half on worlds
// built in memory. Leo's pit: a stair his builder's walk dug down under a beach, the water of a pocket beside it run in,
// the banks of sand; he drowned at its floor after 6.5 minutes ("cannot swim there: no way through the water to there",
// 85 times). Dieter's: the same pit 37 s later, shut under the two dirt of his own foundation, no air over any of its water.
//   npx tsx --test src/body/floodedPit.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { LID_MAX, MAX_FALLS, PIT_CELLS, lidToOpen, planSwim, stepToDig, waterTop } from "./swim";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */

type World = (p: Vec3) => Block | null;
const made = new Map<string, Block>();
const block = (name: string): Block => {
  let b = made.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    made.set(name, b);
  }
  return b;
};
const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** `ground` up to y 63, air over it; `cells` in it, by "x,y,z": block name. */
function world(cells: Record<string, string>, ground = "stone"): World {
  return (p) => block(cells[key(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))] ?? (p.y < 64 ? ground : "air"));
}

/**
 * A shaft one across at (0, z 0) in `ground`: water from y 56 to `top`, air over it up to the ground's top at y 63 (the
 * rim's stand at y 64). With `arm` the water goes on west along the floor (x -1, y 56 to 57), under the ground.
 */
function shaft(top: number, ground = "stone", more: Record<string, string> = {}, arm = false): World {
  const cells: Record<string, string> = {};
  for (let y = 56; y <= 63; y++) cells[key(0, y, 0)] = y <= top ? "water" : "air";
  if (arm) for (const y of [56, 57]) cells[key(-1, y, 0)] = "water";
  return world({ ...cells, ...more }, ground);
}

test("shaft1: from a shaft's floor no step to dig is in sight; from the water's top there is, and the swim reaches that top", async () => {
  // Water 5 deep (y 56 to 60), three of air over it (61 to 63), the rim's stand at 64: a bank three over the water's top.
  const at = shaft(60);
  const floor = new Vec3(0.5, 56.1, 0.5);
  assert.equal(stepToDig(at, floor, { x: 6, y: 64, z: 0.5 }), null, "the look round the floor's cell goes two up");
  const up = await planSwim(at, floor, { x: 6, y: 64, z: 0.5 }, (c) => waterTop(at, c), { maxNodes: 6000, maxMs: 3000 });
  assert.ok(up, "a way up the water");
  const top = up.cells[up.cells.length - 1];
  assert.deepEqual(top, new Vec3(0, 60, 0));
  assert.equal(waterTop(at, new Vec3(0, 59, 0)), false);
  const step = stepToDig(at, top.offset(0.5, 0.4, 0.5), { x: 6, y: 64, z: 0.5 });
  assert.ok(step);
  // On the target's side (east), the wall's two cells over the water's top level; the stand one over the water's top.
  assert.deepEqual(step.water, new Vec3(0, 60, 0));
  assert.deepEqual(step.stand, new Vec3(1, 61, 0));
  assert.deepEqual(step.dig.map((c) => key(c.x, c.y, c.z)), ["1,61,0", "1,62,0"]);
  assert.equal(step.falls, undefined);
});

test("shaft1: a step under sand: the sand over it counted and dug as it comes down; not with water or lava on or beside it, not more than MAX_FALLS", () => {
  const from = new Vec3(0.5, 60.4, 0.5);
  const toward = { x: 6, y: 64, z: 0.5 };
  // A beach: sand all the way up. The step's two cells (61, 62) and one more over them (63), air over that.
  const beach = shaft(60, "sand");
  const step = stepToDig(beach, from, toward);
  assert.ok(step);
  assert.deepEqual(step.stand, new Vec3(1, 61, 0));
  assert.equal(step.falls, 1);
  // Before shaft1 (the knob off): no step into such a bank on any side.
  assert.equal(stepToDig(beach, from, toward, 4, false), null);
  // Water on the sand over the east step (the sea beside the pit): not that side; the others still.
  const sea = shaft(60, "sand", { [key(1, 64, 0)]: "water" });
  const other = stepToDig(sea, from, toward);
  assert.ok(other);
  assert.notDeepEqual(other.stand, new Vec3(1, 61, 0));
  // Water beside the sand that would come down: not that side either.
  const beside = stepToDig(shaft(60, "sand", { [key(2, 63, 0)]: "water" }), from, toward);
  assert.ok(beside);
  assert.notDeepEqual(beside.stand, new Vec3(1, 61, 0));
  // Sand higher over every bank than is dug down (a dune): none.
  const dune: Record<string, string> = {};
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) for (let y = 64; y <= 64 + MAX_FALLS; y++) if (x !== 0 || z !== 0) dune[key(x, y, z)] = "sand";
  assert.equal(stepToDig(shaft(60, "sand", dune), from, toward), null);
  // Stone with one gravel over the step on the target's side: the side beside it, where nothing comes down; gravel over
  // all four: a step, one to come down.
  const gravel = stepToDig(shaft(60, "stone", { [key(1, 63, 0)]: "gravel" }), from, toward);
  assert.ok(gravel);
  assert.deepEqual([gravel.stand.x, gravel.falls], [0, undefined]);
  const round = { [key(1, 63, 0)]: "gravel", [key(-1, 63, 0)]: "gravel", [key(0, 63, 1)]: "gravel", [key(0, 63, -1)]: "gravel" };
  assert.equal(stepToDig(shaft(60, "stone", round), from, toward)?.falls, 1);
});

test("shaft1: the lid over water with no air over it: Dieter's pit, the two dirt of the foundation dug from the floor under them", () => {
  // The dug stair's water (150 to 151, 56 to 60, 41) under a beach, as far as the trace tells it; the foundation's two
  // dirt at (151, 61 to 62, 41) over its top cell, air at (151, 63, 41).
  const cells: Record<string, string> = {};
  for (const y of [57, 58, 59, 60]) cells[key(151, y, 41)] = "water";
  for (const y of [56, 57, 58]) cells[key(150, y, 41)] = "water";
  for (const y of [57, 58]) cells[key(151, y, 42)] = "water";
  cells[key(151, 61, 41)] = "dirt";
  cells[key(151, 62, 41)] = "dirt";
  cells[key(151, 63, 41)] = "air";
  const pit = world(cells, "sandstone");
  // From where the six goTo began: (150.3, 57.2, 41.5).
  const lid = lidToOpen(pit, { x: 150.3, y: 57.2, z: 41.5 });
  assert.ok(lid);
  assert.deepEqual(lid.head, new Vec3(151, 60, 41));
  assert.deepEqual(lid.dig.map((c) => key(c.x, c.y, c.z)), ["151,61,41", "151,62,41"]);
  // The floor under the lid at (151, 57, 41): the eyes at 58.6, the lid's under side 2.4 over them.
  assert.deepEqual(lid.floor, new Vec3(151, 57, 41));
  // With the lid gone the same water has a top, and nothing more is dug over it.
  const opened = world({ ...cells, [key(151, 61, 41)]: "air", [key(151, 62, 41)]: "air" }, "sandstone");
  assert.equal(lidToOpen(opened, { x: 150.3, y: 57.2, z: 41.5 }), null);
  assert.equal(waterTop(opened, new Vec3(151, 60, 41)), true);
});

test("shaft1: no lid is dug that is too thick, falls, has water beside it, or lies over a flooded cave; a deep column is dug afloat", () => {
  const from = { x: 0.5, y: 56.2, z: 0.5 };
  const shut = (lid: Record<string, string>, top = 60): World => shaft(top, "stone", { ...lid });
  // One block, air over it: dug, from the floor when it is in reach (water 2 deep, and 5 deep still), afloat when it
  // is not (7 deep: the lid's under side 5.4 over the eyes).
  for (const top of [57, 60]) {
    const shallow = lidToOpen(shut({ [key(0, top + 1, 0)]: "stone" }, top), from);
    assert.ok(shallow);
    assert.deepEqual([shallow.dig.length, shallow.floor && key(shallow.floor.x, shallow.floor.y, shallow.floor.z)], [1, "0,56,0"]);
  }
  const deep = lidToOpen(shut({ [key(0, 63, 0)]: "stone" }, 62), from);
  assert.ok(deep);
  assert.deepEqual([deep.dig.length, deep.floor], [1, null]);
  // LID_MAX blocks with air over them: dug; one more: not.
  const thick: Record<string, string> = {};
  for (let k = 1; k <= LID_MAX; k++) thick[key(0, 57 + k, 0)] = "stone";
  assert.equal(lidToOpen(shut(thick, 57), from)?.dig.length, LID_MAX);
  assert.equal(lidToOpen(shut({ ...thick, [key(0, 58 + LID_MAX, 0)]: "stone" }, 57), from), null);
  // Sand as the lid (it would come down the water onto the bot), or over it.
  assert.equal(lidToOpen(shut({ [key(0, 58, 0)]: "stone", [key(0, 59, 0)]: "sand" }, 57), from), null);
  // Water beside the lid's block: it would come in.
  assert.equal(lidToOpen(shut({ [key(0, 58, 0)]: "stone", [key(1, 58, 0)]: "water" }, 57), from), null);
  // Obsidian: not dug.
  assert.equal(lidToOpen(shut({ [key(0, 58, 0)]: "obsidian" }, 57), from), null);
  // A flooded cave (more water than a pit's): the air reflex's ways, not this.
  const cave: Record<string, string> = { [key(0, 58, 0)]: "stone" };
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (const y of [56, 57]) cave[key(x, y, z)] = "water";
  assert.ok(25 * 25 * 2 > PIT_CELLS);
  assert.equal(lidToOpen(world({ ...cave, [key(0, 59, 0)]: "air" }), from), null);
  // The thinnest lid of two, though the other is nearer: the arm's roof is the whole ground (not dug), the shaft's one block.
  const two = lidToOpen(shaft(57, "stone", { [key(0, 58, 0)]: "stone" }, true), { x: -0.5, y: 56.2, z: 0.5 });
  assert.ok(two);
  assert.deepEqual(two.head, new Vec3(0, 57, 0));
});
