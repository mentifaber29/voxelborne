// Round xh1 (docs/phases/xh1.md): the crosshair's outlines (crosshair.ts, outlineShapes.ts): shapes as the 1.21.11 client gives
// them, the position's offset, the cells walked in order, which blocks a click breaks on the way, and a hit's plan.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { offsetXZ, outlineAt, outlineOf, outlineOnLine, planHit, plantClick, type CellBlock, type OutlineHit } from "./crosshair";
import { boxOfEntity, directionOf, lookAtPoint } from "./neutralSwing";

const plain = (name: string, props: Record<string, unknown> = {}, shapes: unknown[] = []): CellBlock => ({ name, shapes, getProperties: () => props });

function world(cells: Record<string, CellBlock>): (x: number, y: number, z: number) => CellBlock | null {
  return (x, y, z) => cells[`${x},${y},${z}`] ?? null;
}

test("xh1: the client's XZ offset of a flower matches the probe's positions (relative to (0, 0, 0), where it is -0.25, -0.25)", () => {
  const samples: Array<[number, number, number, number]> = [
    [1, 0, 0.366667, 0.233333],
    [0, 1, 0, 0.333333],
    [3, 5, 0.333333, 0.066667],
    [-7, 11, 0.466667, 0.5],
    [100, -37, 0.166667, 0.333333],
    [-85, -189, 0.1, 0.033333],
    [12, -3, 0.2, 0.333333]
  ];
  assert.deepEqual(offsetXZ(0, 0), [-0.25, -0.25]);
  for (const [x, z, dx, dz] of samples) {
    const [ox, oz] = offsetXZ(x, z);
    assert.ok(Math.abs(ox + 0.25 - dx) < 1e-5, `x at ${x},${z}: ${ox}`);
    assert.ok(Math.abs(oz + 0.25 - dz) < 1e-5, `z at ${x},${z}: ${oz}`);
  }
});

test("xh1: outlines by state as the probe read them", () => {
  assert.deepEqual(outlineOf(plain("short_grass")), [[0.125, 0, 0.125, 0.875, 0.8125, 0.875]]);
  assert.deepEqual(outlineOf(plain("tall_grass", { half: "upper" })), [[0, 0, 0, 1, 1, 1]]);
  assert.deepEqual(outlineOf(plain("wheat", { age: 3 })), [[0, 0, 0, 1, 0.5, 1]]);
  assert.deepEqual(outlineOf(plain("torch")), [[0.375, 0, 0.375, 0.625, 0.625, 0.625]]);
  assert.deepEqual(outlineOf(plain("wall_torch", { facing: "north" })), [[0.34375, 0.1875, 0.6875, 0.65625, 0.8125, 1]]);
  // A vine on its north side only (the union of its parts), and the state with no side (its table's own).
  assert.deepEqual(outlineOf(plain("vine", { north: true, east: false, south: false, west: false, up: false })), [[0, 0, 0, 1, 1, 0.0625]]);
  assert.deepEqual(outlineOf(plain("vine", { north: false, east: false, south: false, west: false, up: false })), [[0, 0, 0, 1, 1, 1]]);
  // A block with a collision shape in this state is the raycast's (snow of two layers), and the left out are none.
  assert.equal(outlineOf(plain("snow", { layers: 2 }, [[0, 0, 0, 1, 0.125, 1]])), null);
  assert.deepEqual(outlineOf(plain("snow", { layers: 1 })), [[0, 0, 0, 1, 0.125, 1]]);
  assert.equal(outlineOf(plain("cobweb")), null);
  assert.equal(outlineOf(plain("nether_portal", { axis: "x" })), null);
  assert.equal(outlineOf(plain("stone", {}, [[0, 0, 0, 1, 1, 1]])), null);
  // A flower is set off by its position: at (0, 0, 0) its box is 0.25 to the north-west.
  const [box] = outlineAt(plain("dandelion"), 0, 64, 0) ?? [];
  assert.ok(box && Math.abs(box.min.x - 0.0625) < 1e-9 && Math.abs(box.max.z - 0.4375) < 1e-9 && box.max.y === 64.625);
});

test("xh1: the line's first outline, cells in order; inside one at the start it is met at once; a cell skipped", () => {
  const at = world({ "0,0,1": plain("short_grass"), "0,0,2": plain("tall_grass", { half: "lower" }), "0,1,0": plain("tall_grass", { half: "upper" }) });
  // Over the grass (its top 0.8125): nothing; down into it: the grass, before the tall grass behind.
  assert.equal(outlineOnLine(at, new Vec3(0.5, 0.9, 0.2), new Vec3(0.5, 0.9, 1.9)), null);
  const low = outlineOnLine(at, new Vec3(0.5, 0.5, 0.9), new Vec3(0.5, 0.5, 2.9));
  assert.equal(low?.name, "short_grass");
  assert.ok(low && Math.abs(low.distance - 0.225) < 1e-9);
  assert.equal(outlineOnLine(at, new Vec3(0.5, 0.5, 0.9), new Vec3(0.5, 0.5, 2.9), (c) => c.z === 1)?.name, "tall_grass");
  const inside = outlineOnLine(at, new Vec3(0.5, 1.62, 0.5), new Vec3(3.5, 1.62, 0.5));
  assert.equal(inside?.distance, 0);
  // Negative directions walk too.
  assert.equal(outlineOnLine(at, new Vec3(0.5, 0.5, 3.4), new Vec3(0.5, 0.5, 0.95))?.name, "tall_grass");
});

test("xh1: a click breaks plants on the way, not torches, rails, redstone or tripwire", () => {
  for (const [name, hardness] of [["short_grass", 0], ["tall_grass", 0], ["dandelion", 0], ["oak_sapling", 0], ["wheat", 0], ["sugar_cane", 0], ["kelp_plant", 0], ["seagrass", 0], ["tall_seagrass", 0], ["vine", 0.2], ["glow_lichen", 0.2], ["snow", 0.1], ["sweet_berry_bush", 0], ["fire", 0], ["brain_coral_fan", 0], ["pale_moss_carpet", 0.1]] as const) {
    assert.equal(plantClick(name, hardness), true, name);
  }
  for (const [name, hardness] of [["torch", 0], ["wall_torch", 0], ["redstone_wire", 0], ["tripwire", 0], ["rail", 0.7], ["oak_sign", 1], ["lever", 0.5], ["stone_button", 0.5], ["white_banner", 1], ["cobweb", 4], ["bedrock", -1]] as const) {
    assert.equal(plantClick(name, hardness), false, name);
  }
  assert.equal(plantClick("short_grass", undefined), false);
});

test("xh1: a hit's plan: a chicken in grass is the grass's click; past a low plant the look is turned; a torch before it holds", () => {
  const eyes = new Vec3(0.5, 1.62, 0.5);
  const free = (): boolean => true;
  const breaks = (h: OutlineHit): boolean => plantClick(h.name, 0);
  // A chicken (0.4 wide, 0.7 high) in the middle of a grass cell two blocks off: the grass (0.8125 high) covers all of it.
  const chicken = boxOfEntity({ position: new Vec3(0.5, 0, 2.5), width: 0.4, height: 0.7 });
  const grassy = world({ "0,0,2": plain("short_grass") });
  const outline = (at: typeof grassy) => (from: Vec3, to: Vec3) => outlineOnLine(at, from, to);
  const asked = lookAtPoint(eyes, new Vec3(0.5, 0.35, 2.5));
  const plan = planHit(eyes, chicken, directionOf(asked.yaw, asked.pitch), null, outline(grassy), free, breaks);
  assert.equal(plan.kind, "break");
  // A torch there instead: held.
  const torch = world({ "0,0,2": plain("torch") });
  const small = boxOfEntity({ position: new Vec3(0.5, 0, 2.5), width: 0.2, height: 0.5 });
  assert.equal(planHit(eyes, small, directionOf(asked.yaw, asked.pitch), null, outline(torch), free, (h) => plantClick(h.name, 0)).kind, "held");
  // A pig (0.9 high) in the grass: its top stands out; the look asked at its feet is turned to a part the crosshair meets first.
  const pig = boxOfEntity({ position: new Vec3(0.5, 0, 2.5), width: 0.9, height: 0.9 });
  const low = lookAtPoint(eyes, new Vec3(0.5, 0.1, 2.3));
  const turned = planHit(eyes, pig, directionOf(low.yaw, low.pitch), null, outline(world({ "0,0,1": plain("tall_grass", { half: "lower" }), "0,0,2": plain("short_grass") })), free, breaks);
  assert.equal(turned.kind, "turn");
  if (turned.kind === "turn") assert.equal(outlineOnLine(world({ "0,0,1": plain("tall_grass", { half: "lower" }), "0,0,2": plain("short_grass") }), eyes, turned.point), null);
  // Nothing in the way: as asked.
  assert.equal(planHit(eyes, pig, directionOf(asked.yaw, asked.pitch), null, outline(world({})), free, breaks).kind, "asIs");
});
