// 6m: out of the water onto the land, on z1g's gully (testing/fixtures/sites/6m-z1g-basin.json.gz, the
// place as the run left it) and on worlds built in memory: which cells are dry and clear of the stream,
// the swim's plan out onto the bank where the swim to the target up the bank has none, and the step a
// player digs into a bank too high to climb out onto.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { boxInWater, clearOfWater, dryStand, planSwim, stepToDig } from "./swim";
import { holdsWater } from "./breathing";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */

type World = (p: Vec3) => Block | null;
const gully = (): World => siteLookup(readSite("6m-z1g-basin")) as unknown as World;
const block = (name: string, props: Record<string, unknown> = {}): Block => BlockFor.fromProperties(name, props, 0);

/** Stone up to y 63, air above; `cells` over that, by "x,y,z". */
function world(cells: Map<string, Block>): World {
  const stone = block("stone");
  const air = block("air");
  return (p) => cells.get(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`) ?? (p.y < 64 ? stone : air);
}

/**
 * A pool x 0..4, z 0..4, 3 deep (water at y 61..63, its top cell 63, open air over it), dug into the
 * stone; the stone round it ends at y 63 (a bank one high: its stand cells at 64), or with `bank` blocks
 * of dirt on it at y 64.. on the west side (x -1), higher.
 */
function pool(bank = 0, over = "air"): World {
  const cells = new Map<string, Block>();
  const water = block("water", { level: 0 });
  for (let x = 0; x <= 4; x++) for (let z = 0; z <= 4; z++) for (let y = 61; y <= 63; y++) cells.set(`${x},${y},${z}`, water);
  for (let z = -1; z <= 5; z++) for (let k = 0; k < bank; k++) cells.set(`-1,${64 + k},${z}`, block("dirt"));
  if (bank > 0) for (let z = -1; z <= 5; z++) cells.set(`-1,${64 + bank},${z}`, block(over));
  return world(cells);
}

test("6m: the gully's cells: the bank dry, the stream beside it not clear of the water, the seat in it", () => {
  const at = gully();
  // The bank the goTos reached, (-1986.5, 127, -11200.1): its box within x -1987, on grass and stone.
  assert.equal(boxInWater(at, { x: -1986.5, y: 127, z: -11200.1 }), false);
  // 0.3 further east its box reaches into (-1986, 127, -11201), the stream's water (level 2, over the falls).
  assert.equal(boxInWater(at, { x: -1986.2, y: 127, z: -11200.4 }), true);
  assert.ok(dryStand(at, new Vec3(-1987, 127, -11201)));
  assert.ok(!clearOfWater(at, new Vec3(-1987, 127, -11201)), "the stream at (-1986, 127, -11201) beside it");
  assert.ok(clearOfWater(at, new Vec3(-1987, 127, -11200)));
  // The seat from 2299 s on, on the bot's block at (-1984, 125, -11201): the feet in the stream's water.
  assert.equal(boxInWater(at, { x: -1983.5, y: 126, z: -11200.5 }), true);
  assert.ok(!dryStand(at, new Vec3(-1984, 126, -11201)));
});

test("6m: from the seat the swim's plan has no way to the land up the bank, and one out onto the bank", async () => {
  const at = gully();
  const seat = new Vec3(-1983.5, 126, -11200.5);
  const target = { x: -1992, y: 130, z: -11200 };
  // goUnderWater's goal (within the range of the target, 1): up a dry slope, beyond the swim's plan.
  const near = (c: Vec3): boolean => Math.hypot(c.x + 0.5 - target.x, c.y - target.y, c.z + 0.5 - target.z) <= 1;
  assert.equal(await planSwim(at, seat, target, near, { maxNodes: 30000, maxMs: 3000 }), null);
  // Out of the water: to the nearest cell clear of it, the way to the target.
  const out = await planSwim(at, seat, target, (c) => clearOfWater(at, c), { maxNodes: 6000, maxMs: 3000 });
  assert.ok(out, "a way out onto the bank");
  const end = out.cells[out.cells.length - 1];
  assert.ok(clearOfWater(at, end), `${end}`);
  // As the run left it, the nearest such cell is on the bot's own blocks at y 126 over the falls (1684 s),
  // which join the western bank: (-1984, 127, -11200). Its box at the middle touches no water.
  assert.deepEqual(end, new Vec3(-1984, 127, -11200));
  assert.equal(boxInWater(at, end.offset(0.5, 0, 0.5)), false);
  // Its first cells in the water, its last on dry ground.
  assert.ok(holdsWater(at(out.cells[0])) || holdsWater(at(out.cells[0].offset(0, 1, 0))));
});

test("6m: a bank one high is climbed out onto by the swim's plan; a step is dug only into a higher one", async () => {
  const from = new Vec3(2.5, 62.2, 2.5);
  const toward = { x: -6, y: 64, z: 2.5 };
  // One high: the plan up over the water and across onto the bank, no step to dig.
  const low = pool(0);
  const up = await planSwim(low, from, toward, (c) => clearOfWater(low, c), { maxNodes: 6000, maxMs: 3000 });
  assert.ok(up);
  const end = up.cells[up.cells.length - 1];
  assert.equal(end.y, 64);
  assert.equal(stepToDig(low, from, toward), null);
  // Two high on the west (a block of dirt on the stone at y 64): no plan out on that side; the step dug
  // there, from the water's top beside it, is the dirt over the water's top cell (and no more: air over it).
  const high = pool(1);
  const west = await planSwim(high, from, toward, (c) => c.x === -1 && c.z >= 0 && c.z <= 4 && dryStand(high, c), { maxNodes: 6000, maxMs: 3000 });
  assert.equal(west, null);
  const step = stepToDig(high, from, toward);
  assert.ok(step);
  assert.equal(step.water.y, 63);
  assert.equal(step.water.x, 0);
  assert.deepEqual(step.dig.map((c) => `${c.x},${c.y},${c.z}`), [`-1,64,${step.water.z}`]);
  assert.deepEqual(step.stand, new Vec3(-1, 64, step.water.z));
  // Three high: the two cells of the body dug.
  const higher = pool(2);
  const step2 = stepToDig(higher, from, toward);
  assert.ok(step2);
  assert.deepEqual(step2.dig.map((c) => c.y), [64, 65]);
  // Gravel over the step falls into it: none there before shaft1; since then a step all the same, the gravel dug as it
  // comes down (floodedPit.test.ts).
  assert.equal(stepToDig(pool(2, "gravel"), from, toward, 4, false), null);
  assert.equal(stepToDig(pool(2, "gravel"), from, toward)?.falls, 1);
});
