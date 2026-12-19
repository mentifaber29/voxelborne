import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { columnPull, eyeWater, holdsWater, pullOnBody, waterTop, wayOutOfColumn } from "./breathing";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mcData = require("minecraft-data")("1.21.11");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const registry = require("prismarine-registry")("1.21.11");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockClass = require("prismarine-block")(registry) as { fromStateId(id: number, biome: number): Block };

function blockOf(name: string, p: Vec3): Block {
  const [base, state] = name.split("[");
  const data = mcData.blocksByName[base];
  let id = data.defaultState as number;
  if (state) {
    const wanted = Object.fromEntries(state.replace("]", "").split(",").map((kv) => kv.split("=")));
    for (let s = data.minStateId as number; s <= (data.maxStateId as number); s++) {
      const props = (BlockClass.fromStateId(s, 0) as Block & { getProperties(): Record<string, unknown> }).getProperties();
      if (Object.entries(wanted).every(([k, v]) => String(props[k]) === v)) {
        id = s;
        break;
      }
    }
  }
  const b = BlockClass.fromStateId(id, 0);
  b.position = p;
  return b;
}

/** A column of blocks at x 0, z 0 from y 60 up, the rest stone below 60 and air above. */
function world(column: string[], beside: (p: Vec3) => string | null = () => null) {
  return (p: Vec3): Block => {
    const q = p.floored();
    const own = beside(q);
    if (own) return blockOf(own, q);
    if (q.x === 0 && q.z === 0 && q.y >= 60 && q.y < 60 + column.length) return blockOf(column[q.y - 60], q);
    return blockOf(q.y < 60 ? "stone" : "air", q);
  };
}

const feet = new Vec3(0.5, 60, 0.5);

test("water at the eyes counts in seagrass, kelp, waterlogged blocks and flowing water, as the game counts it", () => {
  assert.equal(eyeWater(world(["water", "water", "water"]), feet).losesAir, true);
  assert.equal(eyeWater(world(["water", "seagrass", "water"]), feet).losesAir, true, "seagrass at the eyes");
  assert.equal(eyeWater(world(["tall_seagrass[half=lower]", "tall_seagrass[half=upper]", "water"]), feet).losesAir, true);
  assert.equal(eyeWater(world(["kelp_plant", "kelp_plant", "kelp"]), feet).losesAir, true, "kelp at the eyes");
  assert.equal(eyeWater(world(["water", "oak_slab[type=bottom,waterlogged=true]", "water"]), feet).inWater, true, "waterlogged");
  // Before 4h only a plain `water` block counted: the other stream's bot drowned with seagrass or kelp at its eyes.
  assert.ok(holdsWater(world(["seagrass"])(new Vec3(0, 60, 0))));
});

test("the eyes above the water's surface breathe: a source 8/9 high, flowing water lower", () => {
  // Feet at 60, eyes at 61.62: a source at 61 stands to 61.89, over the eyes' probe at 61.51.
  assert.equal(eyeWater(world(["water", "water"]), feet).losesAir, true);
  // Flowing water of level 4 at 61 stands to 61.44: under the probe, so the eyes are out.
  assert.equal(eyeWater(world(["water", "water[level=4]"]), feet).losesAir, false);
  assert.ok(Math.abs((waterTop(world(["water", "water[level=4]"]), new Vec3(0, 61, 0)) ?? 0) - (61 + 4 / 9)) < 1e-9);
  assert.equal(waterTop(world(["water", "water"]), new Vec3(0, 60, 0)), 61, "full with water above it");
  assert.equal(eyeWater(world(["water", "air"]), feet).losesAir, false, "head out of the water");
});

test("in a bubble column the game gives air: no loss there; magma's pulls down, soul sand's up", () => {
  const down = world(["bubble_column[drag=true]", "bubble_column[drag=true]", "bubble_column[drag=true]"]);
  const up = world(["bubble_column[drag=false]", "bubble_column[drag=false]", "bubble_column[drag=false]"]);
  assert.equal(eyeWater(down, feet).inWater, true);
  assert.equal(eyeWater(down, feet).losesAir, false);
  assert.equal(columnPull(down(new Vec3(0, 61, 0))), "down");
  assert.equal(columnPull(up(new Vec3(0, 61, 0))), "up");
  assert.equal(pullOnBody(down, feet), "down");
  assert.equal(pullOnBody(up, feet), "up");
  assert.equal(pullOnBody(world(["water", "water"]), feet), null);
});

test("out of a column that pulls down: into the water beside it, the most open above first", () => {
  const column = ["bubble_column[drag=true]", "bubble_column[drag=true]", "bubble_column[drag=true]", "bubble_column[drag=true]"];
  // Water east of the column up to 64, stone west, a stone lid over the water south at 62.
  const beside = (p: Vec3): string | null => {
    if (p.x === 1 && p.z === 0) return p.y >= 60 && p.y < 64 ? "water" : null;
    if (p.x === -1 && p.z === 0) return p.y >= 60 ? "stone" : null;
    if (p.x === 0 && p.z === 1) return p.y === 60 || p.y === 61 ? "water" : p.y === 62 ? "stone" : null;
    if (p.x === 0 && p.z === -1) return p.y >= 60 ? "stone" : null;
    return null;
  };
  const out = wayOutOfColumn(world(column, beside), feet);
  assert.deepEqual(out, new Vec3(1, 60, 0));
  assert.equal(wayOutOfColumn(world(column, (p) => (p.x !== 0 || p.z !== 0) && p.y >= 60 ? "stone" : null), feet), null, "walled in");
});

test("a bot 0.1 into the cell beside a column still has its box in it: still pulled down", () => {
  const column = ["bubble_column[drag=true]", "bubble_column[drag=true]", "bubble_column[drag=true]"];
  const besideWater = (p: Vec3): string | null => (p.x === 1 && p.z === 0 && p.y >= 60 && p.y < 63 ? "water" : null);
  const w = world(column, besideWater);
  // The review's failures: at x 1.1 (the column spans x 0 to 1), the box from 0.8 to 1.4.
  assert.equal(pullOnBody(w, new Vec3(1.1, 60, 0.5)), "down");
  assert.equal(pullOnBody(w, new Vec3(1.4, 60, 0.5)), null, "clear once the box is out of it");
});
