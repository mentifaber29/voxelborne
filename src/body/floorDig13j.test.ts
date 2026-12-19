// Round 13j (docs/phases/13j.md): the dig of the block that holds the bot up (floorDig.ts), the owner's "Only the digging":
// not over a fall of more than 3 onto ground, lava or the void; water breaks the fall. And the plan's first step that
// digs it from on top (z12b-s8, 13b): the step to the cell beside it first (stepAsideCell, walkOn.ts stepAsideFromTheFloor).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { floorDigKnobs, floorDigRefusal, stepAsideCell, underFeet, type FloorRead } from "./floorDig";
import { stepAsideFromTheFloor } from "./walkOn";

const FULL = new Set(["stone", "deepslate", "gravel", "dirt", "cobblestone"]);
/** Built cells: "x,y,z" to a name; below `ground` stone, else air. */
const world = (cells: Record<string, string>, ground = -100): FloorRead => (p) => {
  const name = cells[`${p.x},${p.y},${p.z}`] ?? (p.y <= ground ? "stone" : "air");
  return { name, full: FULL.has(name) };
};
const ON = { x: 0.5, y: 11, z: 0.5 };
const FLOOR = { x: 0, y: 10, z: 0 };

test("underFeet (13j): the block under the feet alone, the fall to the ground, water, lava or the void under it", () => {
  assert.deepEqual(underFeet(ON, FLOOR, world({ "0,10,0": "stone" }, 2), -64), { only: true, into: "ground", fall: 8 });
  assert.deepEqual(underFeet(ON, FLOOR, world({ "0,10,0": "stone", "0,7,0": "water" }, 2), -64), { only: true, into: "water", fall: 3 });
  assert.deepEqual(underFeet(ON, FLOOR, world({ "0,10,0": "stone", "0,8,0": "lava" }, 2), -64), { only: true, into: "lava", fall: 2 });
  assert.equal(underFeet(ON, FLOOR, world({ "0,10,0": "stone" }), 0)?.into, "void");
  // Not under the feet's cell, or another block under the box holds the bot up too.
  assert.equal(underFeet(ON, { x: 1, y: 10, z: 0 }, world({}), -64), null);
  assert.equal(underFeet({ x: 0.9, y: 11, z: 0.5 }, FLOOR, world({ "0,10,0": "stone", "1,10,0": "stone" }, 2), -64), null);
  assert.equal(underFeet(ON, { x: 0, y: 9, z: 0 }, world({}), -64), null);
});

test("floorDigRefusal (13j): more than 3 onto ground, lava, the void and an unloaded column refused; 3, water, a block beside allowed", () => {
  const dig = (cells: Record<string, string>, ground: number, minY = -64): string | null => floorDigRefusal(ON, FLOOR, "stone", world(cells, ground), minY);
  // 13b's: the shaft's floor over the cave, 17 down.
  assert.match(dig({ "0,10,0": "stone" }, -7) ?? "", /holds the bot up, with 16 blocks of air under it: a fall of 17/);
  assert.equal(dig({ "0,10,0": "stone" }, 7), null, "a fall of 3 (no harm)");
  assert.match(dig({ "0,10,0": "stone" }, 6) ?? "", /a fall of 4/);
  // 19b (floorDig19b.test.ts): water no longer breaks a fall of 4 or more; 13j's way with floorDigKnobs.water off.
  const water = floorDigKnobs.water;
  try {
    floorDigKnobs.water = false;
    assert.equal(dig({ "0,10,0": "stone", "0,4,0": "water" }, -10), null, "water breaks the fall (13j)");
    floorDigKnobs.water = true;
    assert.match(dig({ "0,10,0": "stone", "0,4,0": "water" }, -10) ?? "", /5 blocks of air under it and water at their bottom: a fall of 6/, "19b");
  } finally {
    floorDigKnobs.water = water;
  }
  assert.match(dig({ "0,10,0": "stone", "0,9,0": "lava" }, 8) ?? "", /lava 0 under it/);
  assert.match(dig({ "0,10,0": "stone", "0,8,0": "lava" }, 7) ?? "", /lava 1 under it/, "lava a block down, its floor one more: no hurt, still lava");
  assert.match(dig({ "0,10,0": "stone" }, -100, 5) ?? "", /the void/);
  assert.match(floorDigRefusal(ON, FLOOR, "stone", (p) => (p.y < 8 ? null : world({ "0,10,0": "stone" })(p)), -64) ?? "", /no ground known/);
  assert.equal(floorDigRefusal({ x: 0.9, y: 11, z: 0.5 }, FLOOR, "stone", world({ "0,10,0": "stone", "1,10,0": "stone" }, -7), -64), null, "the block beside holds the bot up");
});

test("stepAsideCell (13j): z12b-s8's plan step 'dig (4857, 16, 17946), a block under it' with the bot on it: the open cell beside it on rock", () => {
  // The shaft over the cave: the cells under the shaft's floor at y 15 open from x 4856; south of the bot's cell the
  // column (4857, 16..18, 17947) dug, its floor (4857, 15, 17947) stone.
  const cells: Record<string, string> = {};
  for (let x = 4850; x <= 4862; x++) for (let z = 17942; z <= 17950; z++) {
    for (let y = 16; y <= 19; y++) cells[`${x},${y},${z}`] = "stone";
    cells[`${x},15,${z}`] = x >= 4856 && z <= 17946 ? "air" : "stone";
  }
  for (let x = 4855; x <= 4859; x++) cells[`${x},17,17946`] = "air";
  for (let x = 4855; x <= 4858; x++) cells[`${x},18,17946`] = "air";
  for (let y = 16; y <= 18; y++) cells[`4857,${y},17947`] = "air";
  const read: FloorRead = (p) => {
    const name = cells[`${p.x},${p.y},${p.z}`] ?? (p.y < 15 ? (p.y < 0 ? "deepslate" : "air") : "stone");
    return { name, full: FULL.has(name) };
  };
  const bot = { x: 4857.5, y: 17, z: 17946.5 };
  const support = { x: 4857, y: 16, z: 17946 };
  assert.match(floorDigRefusal(bot, support, "stone", read, -64) ?? "", /a fall of 17/);
  const step = { x: 4857, y: 16, z: 17946, toBreak: [support], toPlace: [{ x: 4857, y: 15, z: 17947, dx: 0, dy: 0, dz: -1 }] };
  assert.deepEqual(stepAsideCell(step, support, read, bot), { x: 4857, y: 16, z: 17947 });
  // The column not dug: no cell beside.
  for (let y = 16; y <= 18; y++) cells[`4857,${y},17947`] = "stone";
  assert.equal(stepAsideCell(step, support, read, bot), null);
});

test("stepAsideFromTheFloor (13j): the plugin's plan with the bot on its first step's dig gets the step beside first; else it is emptied; a plan from the side is left", () => {
  const cells: Record<string, string> = { "0,10,0": "stone", "0,10,1": "stone", "0,11,1": "air", "0,12,1": "air" };
  const read = world(cells, -20);
  const blockAt = (p: Vec3): { name: string; boundingBox: string } => {
    const b = read(p);
    return { name: b?.name ?? "air", boundingBox: b?.full ? "block" : "empty" };
  };
  const bot = Object.assign(new EventEmitter(), { entity: { position: new Vec3(0.5, 11, 0.5) }, blockAt, game: { minY: -64 } });
  stepAsideFromTheFloor(bot as never);
  // The cell south (0, 10, 1) has stone under it at (0, 9, 1)? No: only air under it (ground -20): no floor that holds.
  const plan = (): { path: Array<{ x: number; y: number; z: number; toBreak: Vec3Like[]; toPlace: unknown[] }> } => ({ path: [{ x: 0, y: 10, z: 0, toBreak: [{ x: 0, y: 10, z: 0 }], toPlace: [] }] });
  const held: string[] = [];
  bot.on("floor_dig_held", (w: string) => held.push(w));
  const a = plan();
  bot.emit("path_update", a);
  assert.equal(a.path.length, 0, "no cell beside on a floor: not taken");
  // A floor under the cell south, at its height one down: (0, 10, 1) is the cell, (0, 9, 1) its floor.
  cells["0,9,1"] = "stone";
  cells["0,10,1"] = "air";
  cells["0,11,1"] = "air";
  const b = plan();
  bot.emit("path_update", b);
  assert.equal(b.path.length, 2);
  assert.deepEqual([b.path[0].x, b.path[0].y, b.path[0].z], [0.5, 10, 1.5]);
  assert.equal(b.path[0].toBreak.length, 0);
  // The plugin's own Move: a Vec3 (its walk calls path[0].minus, its straight-line test distances).
  assert.equal(typeof (b.path[0] as unknown as Vec3).minus, "function");
  assert.ok(b.path[0] instanceof Vec3);
  assert.match(held[0], /digs 0,10,0 under the feet over a fall: not taken/);
  // The bot beside the cell (in (0, 10, 1)): the dig is no floor of its; the plan as it is.
  bot.entity.position = new Vec3(0.5, 10, 1.5);
  const c = plan();
  bot.emit("path_update", c);
  assert.equal(c.path.length, 1);
});
