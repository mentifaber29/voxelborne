// chk2 (the owner's word of 2026-12-10: pillaring up has to work as it always did): a block over the next column, where the
// box reaches beside its own, at the height the head rises into in the jump, told before the jump (pillar.ts ceilingBeside).
// lookAudit8b's pillarUp7h and pillarUp7hKnock stood 0.295 off the middle in a hall two high, only their own column's
// ceiling dug, and each jump rose 0.20.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { ceilingBeside } from "./pillar";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const STONE = BlockFor.fromProperties("stone", {}, 0);
const AIR = BlockFor.fromProperties("air", {}, 0);

/** A floor under y 64, a hall two high (y 64 and 65), stone from y 66 up but in the cells given (dug). */
function hall(dug: Array<[number, number, number]>): (p: Vec3) => Block {
  const open = new Set(dug.map(([x, y, z]) => `${x},${y},${z}`));
  return (p) => {
    const y = Math.floor(p.y);
    if (open.has(`${Math.floor(p.x)},${y},${Math.floor(p.z)}`)) return AIR;
    return y < 64 || y >= 66 ? STONE : AIR;
  };
}
const FEET = { x: 0, y: 64, z: 0 };
const OWN_DUG: Array<[number, number, number]> = [[0, 66, 0], [0, 67, 0]];

test("chk2: in the middle of its cell nothing beside the head; 0.295 off it the next column's ceiling", () => {
  const world = hall(OWN_DUG);
  assert.equal(ceilingBeside(world, { x: 0.5, y: 64, z: 0.5 }, FEET), null);
  // Up to 0.2 off the middle the box stays in its own column.
  assert.equal(ceilingBeside(world, { x: 0.69, y: 64, z: 0.31 }, FEET), null);
  // lookAudit8b's start: 0.295 east of the middle, the box 0.095 into the column east.
  assert.deepEqual(ceilingBeside(world, { x: 0.795, y: 64, z: 0.5 }, FEET), new Vec3(1, 66, 0));
  assert.deepEqual(ceilingBeside(world, { x: 0.205, y: 64, z: 0.5 }, FEET), new Vec3(-1, 66, 0));
  // Off toward a corner: one of the three columns beside it.
  assert.ok(ceilingBeside(world, { x: 0.79, y: 64, z: 0.79 }, FEET));
});

test("chk2: the next column dug too, or open sky: nothing in the way", () => {
  assert.equal(ceilingBeside(hall([...OWN_DUG, [1, 66, 0]]), { x: 0.795, y: 64, z: 0.5 }, FEET), null);
  const sky = (p: Vec3): Block => (Math.floor(p.y) < 64 ? STONE : AIR);
  assert.equal(ceilingBeside(sky, { x: 0.795, y: 64, z: 0.795 }, FEET), null);
});
