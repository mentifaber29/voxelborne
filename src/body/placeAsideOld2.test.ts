// old2 (placeAside.ts, docs/phases/old2.md): 7i's refusal before mc.place's walk gives way to the walk aside for the bot's own
// feet or head cell on dry ground; the way up out of the water stays refused before the walk, and so does a place with stayPut.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { stepsAside } from "./placeAside";
import { placeRefusal } from "./wayOut";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const cache = new Map<string, Block>();
function make(name: string): Block {
  let b = cache.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    cache.set(name, b);
  }
  return b;
}

type BlockAt = (p: Vec3) => Block | null;

/** Stone up to y 59, the cells given by "x,y,z", air elsewhere. */
function world(cells: Record<string, string>): BlockAt {
  return (p) => make(cells[`${p.x},${p.y},${p.z}`] ?? (p.y <= 59 ? "stone" : "air"));
}

test("old2: on dry ground the feet's and the head's cell give way to the walk aside; the click's check still refuses them", () => {
  const dry = world({});
  const feet = new Vec3(0.5, 60, 0.5);
  for (const y of [60, 61]) {
    const cell = { x: 0, y, z: 0 };
    assert.match(placeRefusal(dry, feet, cell) ?? "", /own body/, "7i's refusal stands where the bot is");
    assert.equal(stepsAside(dry, feet, cell, false, true), true, `y ${y}: the walk aside`);
    assert.equal(stepsAside(dry, feet, cell, false, false), false, `y ${y}: the line (knob off) refuses`);
    assert.equal(stepsAside(dry, feet, cell, true, true), false, `y ${y}: stayPut, no walk: refused`);
  }
  // Over the head or under the feet: not the body; beside it in the next column the box touches: not the column it stands in.
  assert.equal(stepsAside(dry, feet, { x: 0, y: 62, z: 0 }, false, true), false);
  assert.equal(stepsAside(dry, new Vec3(0.9, 60, 0.5), { x: 1, y: 60, z: 0 }, false, true), false, "the box's other column: as 7i");
});

test("old2: in the water the way up stays refused before the walk", () => {
  const cells: Record<string, string> = {};
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (const y of [60, 61]) cells[`${x},${y},${z}`] = "water";
  const deep = world(cells);
  const feet = new Vec3(0.5, 60, 0.5);
  assert.equal(stepsAside(deep, feet, { x: 0, y: 60, z: 0 }, false, true), false);
  assert.equal(stepsAside(deep, feet, { x: 0, y: 61, z: 0 }, false, true), false);
});
