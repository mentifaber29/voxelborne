// Round 13a (z12a-s8, 2026-11-28: bare with a wooden sword at night, slain by a drowned at the water's edge of a badlands
// lake): the flight's land (waterThreats.ts landNear) gives the water at the foot of a bank one over the water's top (its
// stand at top + 2, which the swim's plan never gets onto), as it did for a step's bank (10q); at the death's place
// (testing/fixtures/sites/13a-z12a-s8-shore.json.gz, read from server 8's region files after the run) that foot is the bot's
// own cell, so the flight goes to the way out at once; the way out's plan (swim.ts) finds the beach from there.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { clearOfWater, planSwim } from "./swim";
import { readSite, siteLookup } from "./testing/siteFixture";
import { landNear } from "./waterThreats";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */

type World = (p: Vec3) => Block | null;
const cache = new Map<string, Block>();
function make(name: string): Block {
  let b = cache.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    cache.set(name, b);
  }
  return b;
}

/** A lake (x -4..4, z -4..20), its water's top at 62; its east bank (x 5 on) a floor at `east` (its stand one over it), the rest stone to 66. */
function lake(east: number): World {
  return (p) => {
    if (p.y <= 50) return make("stone");
    if (p.x >= 5) return make(p.y <= east ? "stone" : "air");
    const inside = Math.abs(p.x) <= 4 && p.z >= -4 && p.z <= 20;
    if (!inside) return make(p.y <= 66 ? "stone" : "air");
    return make(p.y <= 62 ? "water" : "air");
  };
}

test("13a a bank one over the water's top: the pick carries the water at its foot; a bank level with the water none", () => {
  // The east bank's floor at 63 (the stand at 64, top + 2): from the middle, 4 off; the foot the last water before it.
  const high = landNear(lake(63), { x: 0.5, y: 62.2, z: 8.5 }, 62, [], 28, { step: true });
  assert.ok(high, "land");
  assert.equal(Math.floor(high!.at.x) >= 5, true, JSON.stringify(high));
  assert.equal(high!.step, undefined, "no step: the bank is one over, not two");
  assert.deepEqual(high!.water, { x: 4.5, y: 62, z: 8.5 }, JSON.stringify(high));
  // Beside the bank: the foot is the bot's own cell.
  const beside = landNear(lake(63), { x: 4.7, y: 62.2, z: 8.5 }, 62, [], 28);
  assert.deepEqual(beside!.water, { x: 4.5, y: 62, z: 8.5 }, JSON.stringify(beside));
  // The floor at the water's top (the stand at 63, top + 1): the swim gets onto it, no foot given (as before).
  const level = landNear(lake(62), { x: 0.5, y: 62.2, z: 8.5 }, 62, [], 28);
  assert.ok(level && Math.floor(level.at.x) >= 5, JSON.stringify(level));
  assert.equal(level!.water, undefined, JSON.stringify(level));
});

test("13a the death's place (fixture 13a-z12a-s8-shore): at the water's edge and in the corner the bank a block off, its foot the bot's own cell; the way out's plan finds the beach", async () => {
  const site = siteLookup(readSite("13a-z12a-s8-shore")) as unknown as World;
  // The corner of (-19938, 62, -18563): the water's top cell; terracotta and red sand over the water's top west and north.
  assert.equal(site(new Vec3(-19938, 62, -18563))?.name, "water");
  assert.equal(site(new Vec3(-19938, 63, -18563))?.name, "air");
  assert.equal(site(new Vec3(-19938, 63, -18564))?.name, "red_sand");
  assert.equal(site(new Vec3(-19938, 64, -18564))?.name, "air");
  // -7.6 s, the second flight's start at the edge (the drowned 2.5 off): the bank west a block off (the stand at 64).
  const edge = { x: -19937.1, y: 62.9, z: -18561.7 };
  const fromEdge = landNear(site, edge, 62, [{ x: -19936.1, y: 60.9, z: -18560.5 }], 28, { step: true });
  assert.ok(fromEdge, "land from the edge");
  assert.equal(fromEdge!.distance, 1, JSON.stringify(fromEdge));
  assert.deepEqual(fromEdge!.water, { x: -19937.5, y: 62, z: -18561.5 }, JSON.stringify(fromEdge));
  // -6.5 s to the death, the corner (the first blow knocked the bot there): the bank north a block off.
  const corner = { x: -19937.7, y: 61.9, z: -18562.7 };
  const fromCorner = landNear(site, corner, 62, [{ x: -19936.3, y: 61.4, z: -18561.3 }], 28, { step: true });
  assert.ok(fromCorner, "land from the corner");
  assert.deepEqual(fromCorner!.water, { x: -19937.5, y: 62, z: -18562.5 }, JSON.stringify(fromCorner));
  // The line's swim to the stand: no way (what it planned in place, jump held, while the drowned struck).
  const toStand = fromCorner!.at;
  const isGoal = (c: Vec3): boolean => Math.hypot(c.x + 0.5 - toStand.x, c.y - toStand.y, c.z + 0.5 - toStand.z) <= 1;
  assert.equal(await planSwim(site as never, new Vec3(corner.x, corner.y, corner.z), toStand, isGoal, { wetFactor: 4, maxNodes: 20000 }), null);
  // The way out's plan (outOfWater: a cell clear of the water toward the land): the beach 3 east, level with the water.
  const out = await planSwim(site as never, new Vec3(corner.x, corner.y, corner.z), toStand, (c) => clearOfWater(site as never, c), { maxNodes: 6000, maxMs: 800 });
  assert.ok(out, "a way out");
  const end = out!.cells[out!.cells.length - 1];
  assert.ok(end.y === 63 && end.x >= -19936, `onto the beach: ${end}`);
});
