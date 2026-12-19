// Round snow1 (docs/phases/snow1.md): powder snow in xh1's crosshair rule (crosshair.ts powderSnowKnobs): its outline a full cube,
// met at once from inside, broken on the way by a click; off, left out as xh1 had it.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { installLookFirst, lookToward, toPacket } from "./aim";
import { breaksBefore } from "./fightLook";
import { outlineOf, outlineOnLine, planHit, plantClick, powderSnowKnobs, type CellBlock, type OutlineHit } from "./crosshair";
import { boxOfEntity, directionOf, lookAtPoint } from "./neutralSwing";

const was = powderSnowKnobs.on;
afterEach(() => {
  powderSnowKnobs.on = was;
});

const snow: CellBlock = { name: "powder_snow", shapes: [], getProperties: () => ({}) };
const world = (cells: Record<string, CellBlock>) => (x: number, y: number, z: number): CellBlock | null => cells[`${x},${y},${z}`] ?? null;

test("snow1: powder snow's outline is a full cube, met at once from inside; off, none", () => {
  powderSnowKnobs.on = true;
  assert.deepEqual(outlineOf(snow), [[0, 0, 0, 1, 1, 1]]);
  // The bot in a column of it, its eyes in the upper cell: the line meets that cell at once.
  const column = world({ "0,0,0": snow, "0,1,0": snow });
  const inside = outlineOnLine(column, new Vec3(0.5, 1.62, 0.5), new Vec3(0.5, 0.5, 2.5));
  assert.equal(inside?.name, "powder_snow");
  assert.equal(inside?.distance, 0);
  assert.deepEqual(inside?.cell, new Vec3(0, 1, 0));
  // A cell of it between: met on its face.
  const between = outlineOnLine(world({ "0,1,1": snow }), new Vec3(0.5, 1.62, 0.5), new Vec3(0.5, 1.62, 2.5));
  assert.ok(between && Math.abs(between.distance - 0.5) < 1e-9);
  powderSnowKnobs.on = false;
  assert.equal(outlineOf(snow), null);
  assert.equal(outlineOnLine(column, new Vec3(0.5, 1.62, 0.5), new Vec3(0.5, 0.5, 2.5)), null);
});

test("snow1: a click breaks powder snow on the way (0.25 hard); off, it holds as xh1 had it", () => {
  powderSnowKnobs.on = true;
  assert.equal(plantClick("powder_snow", 0.25), true);
  assert.equal(plantClick("snow_block", 0.2), false, "a snow block is no plant");
  powderSnowKnobs.on = false;
  assert.equal(plantClick("powder_snow", 0.25), false);
});

test("snow1: a hit from inside powder snow is the click on it; from outside, the snow in the cell between", () => {
  powderSnowKnobs.on = true;
  const eyes = new Vec3(0.5, 1.62, 0.5);
  const pig = boxOfEntity({ position: new Vec3(0.5, 0, 2.5), width: 0.9, height: 0.9 });
  const asked = lookAtPoint(eyes, new Vec3(0.5, 0.45, 2.5));
  const breaks = (h: OutlineHit): boolean => plantClick(h.name, 0.25);
  const outline = (at: ReturnType<typeof world>) => (from: Vec3, to: Vec3) => outlineOnLine(at, from, to);
  const inside = planHit(eyes, pig, directionOf(asked.yaw, asked.pitch), null, outline(world({ "0,0,0": snow, "0,1,0": snow })), () => true, breaks);
  assert.equal(inside.kind, "break");
  if (inside.kind === "break") assert.deepEqual(inside.plant.cell, new Vec3(0, 1, 0));
  const wall = planHit(eyes, pig, directionOf(asked.yaw, asked.pitch), null, outline(world({ "0,0,1": snow, "0,1,1": snow })), () => true, breaks);
  assert.equal(wall.kind, "break");
  // Off: nothing in the way, the hit as asked (through it).
  powderSnowKnobs.on = false;
  assert.equal(planHit(eyes, pig, directionOf(asked.yaw, asked.pitch), null, outline(world({ "0,0,1": snow, "0,1,1": snow })), () => true, breaks).kind, "asIs");
});

test("snow1 with xh2c: the fight's gate takes the powder snow the eyes are in as the click's block, met at 0", () => {
  powderSnowKnobs.on = true;
  const writes: unknown[] = [];
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0.5, 64, 0.5), yaw: 0, pitch: 0, height: 1.8, eyeHeight: 1.62 },
    _client: { write: (...a: unknown[]) => void writes.push(a) },
    blockAt: (p: Vec3) => ({ name: p.x === 0 && p.z === 0 && (p.y === 64 || p.y === 65) ? "powder_snow" : "air", shapes: [], getProperties: () => ({}) }),
    world: { raycast: () => null },
    entities: {},
    registry: { blocksByName: { powder_snow: { hardness: 0.25 } } }
  }) as unknown as Bot;
  installLookFirst(bot);
  const eyes = new Vec3(0.5, 65.62, 0.5);
  const pig = { id: 3, name: "pig", position: new Vec3(0.5, 64, 2.5), width: 0.9, height: 0.9, isValid: true } as unknown as Entity;
  (bot as unknown as { _client: { write: (n: string, p: Record<string, unknown>) => void } })._client.write("position_look", { x: 0.5, y: 64, z: 0.5, ...toPacket(lookToward(eyes, new Vec3(0.5, 64.45, 2.5))) });
  const hit = breaksBefore(bot, pig);
  assert.equal(hit?.name, "powder_snow");
  assert.equal(hit?.distance, 0);
  powderSnowKnobs.on = false;
  assert.equal(breaksBefore(bot, pig), null, "left out: nothing in the way");
});
