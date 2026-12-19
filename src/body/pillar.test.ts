// 6m: no pillar from water. A player in water deeper than 0.4 over its feet swims up when it holds the
// space bar and cannot place a block under its own feet; in z1g's gully mc.pillar(8) did so 5 times at
// the foot of a waterfall (testing/fixtures/sites/6m-z1g-basin.json.gz) and made the seat it was stuck on.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { SWIM_UP_DEPTH, inWaterForPillar, lowBlockUnderFeet, waterOverFeet } from "./pillar";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */

type World = (p: Vec3) => Block | null;
const block = (name: string, props: Record<string, unknown> = {}): Block => BlockFor.fromProperties(name, props, 0);
const STONE = block("stone");
const AIR = block("air");

/** Stone up to y 63, air above, and the given cells. */
function world(cells: Array<[number, number, number, Block]>): World {
  const set = new Map(cells.map(([x, y, z, b]) => [`${x},${y},${z}`, b]));
  return (p) => set.get(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`) ?? (p.y < 64 ? STONE : AIR);
}
const water = (level: number): Block => block("water", { level });

test("6m: the water over the feet as the game measures it for the jump", () => {
  const feet = { x: 0.5, y: 64, z: 0.5 };
  assert.equal(waterOverFeet(world([]), feet), 0);
  // A source: 8/9 of the cell; with another over it, the whole cell and 8/9 of the next.
  assert.ok(Math.abs(waterOverFeet(world([[0, 64, 0, water(0)]]), feet) - 8 / 9) < 1e-9);
  assert.ok(Math.abs(waterOverFeet(world([[0, 64, 0, water(0)], [0, 65, 0, water(0)]]), feet) - 17 / 9) < 1e-9);
  // Flowing water by its level: level 4 is 4/9 (over the threshold), level 6 is 2/9 (under it).
  assert.ok(waterOverFeet(world([[0, 64, 0, water(4)]]), feet) > SWIM_UP_DEPTH);
  assert.ok(waterOverFeet(world([[0, 64, 0, water(6)]]), feet) < SWIM_UP_DEPTH);
  // Falling water (level 8) without water over it: 8/9, as a source.
  assert.ok(Math.abs(waterOverFeet(world([[0, 64, 0, water(8)]]), feet) - 8 / 9) < 1e-9);
});

test("6m: no jump and place under the feet in water deeper than 0.4; in a thin film or dry, as before", () => {
  const feet = { x: 0.5, y: 64, z: 0.5 };
  assert.match(inWaterForPillar(world([[0, 64, 0, water(0)]]), feet) ?? "", /the feet are in water .*swims up/);
  assert.match(inWaterForPillar(world([[0, 64, 0, water(8)]]), feet) ?? "", /in water/);
  assert.equal(inWaterForPillar(world([[0, 64, 0, water(6)]]), feet), null);
  assert.equal(inWaterForPillar(world([]), feet), null);
  // The box (0.6 wide) off the middle reaches into the cell beside, and the water there counts too.
  assert.match(inWaterForPillar(world([[1, 64, 0, water(0)]]), { x: 0.8, y: 64, z: 0.5 }) ?? "", /in water/);
  assert.equal(inWaterForPillar(world([[1, 64, 0, water(0)]]), { x: 0.6, y: 64, z: 0.5 }), null);
});

test("6m: z1g's gully (the fixture): refused at the foot of the falls, as before on the dry bank", () => {
  const at = siteLookup(readSite("6m-z1g-basin")) as unknown as World;
  // The foot of the falls, east of the pillar's first block, in the falling water on the stream's bed.
  assert.equal(at(new Vec3(-1983, 121, -11200))?.name, "water");
  assert.match(inWaterForPillar(at, { x: -1982.5, y: 121, z: -11199.5 }) ?? "", /in water/);
  // The seat from 2299 s on (y 126, on the block set into the first seat's feet cell): the feet in the
  // stream's water, level 2.
  assert.match(inWaterForPillar(at, { x: -1983.5, y: 126, z: -11200.5 }) ?? "", /in water/);
  // The bank the goTos reached, (-1986.5, 127, -11200.1): the box within x -1987, dry.
  assert.equal(inWaterForPillar(at, { x: -1986.5, y: 127, z: -11200.1 }), null);
});

test("w18: no block is set under feet that stand on a slab, a stair's low half, a carpet or a bed", () => {
  const slab = block("birch_slab", { type: "bottom", waterlogged: false });
  // The town hall's platform: a bottom slab at y 64, the feet half a block up in its own cell.
  assert.match(lowBlockUnderFeet(world([[0, 64, 0, slab]]), { x: 0.5, y: 64.5, z: 0.5 }) ?? "", /on birch_slab at \(0, 64, 0\), which is lower than a full block: no block can be set under the feet/);
  const stair = block("cobblestone_stairs", { facing: "north", half: "bottom", shape: "straight", waterlogged: false });
  assert.match(lowBlockUnderFeet(world([[0, 64, 0, stair]]), { x: 0.5, y: 64.5, z: 0.5 }) ?? "", /on cobblestone_stairs/);
  assert.match(lowBlockUnderFeet(world([[0, 64, 0, block("white_carpet")]]), { x: 0.5, y: 64.0625, z: 0.5 }) ?? "", /on white_carpet/);
  assert.match(lowBlockUnderFeet(world([[0, 64, 0, block("red_bed", { facing: "north", part: "foot", occupied: false })]]), { x: 0.5, y: 64.5625, z: 0.5 }) ?? "", /on red_bed/);
});

test("w18: from a full block, a top slab, a stair's high half, soul sand, farmland and a chest the pillar goes up as before", () => {
  // A full block under the feet, nothing in their cell.
  assert.equal(lowBlockUnderFeet(world([]), { x: 0.5, y: 64, z: 0.5 }), null);
  // A top slab is a full block's height: the feet in the cell over it.
  assert.equal(lowBlockUnderFeet(world([[0, 64, 0, block("birch_slab", { type: "top", waterlogged: false })]]), { x: 0.5, y: 65, z: 0.5 }), null);
  const stair = block("cobblestone_stairs", { facing: "north", half: "bottom", shape: "straight", waterlogged: false });
  assert.equal(lowBlockUnderFeet(world([[0, 64, 0, stair]]), { x: 0.5, y: 65, z: 0.5 }), null);
  // 4m: soul sand (0.875), farmland (0.9375) and a chest (0.875) hold the feet near enough to the next cell.
  assert.equal(lowBlockUnderFeet(world([[0, 64, 0, block("soul_sand")]]), { x: 0.5, y: 64.875, z: 0.5 }), null);
  assert.equal(lowBlockUnderFeet(world([[0, 64, 0, block("farmland", { moisture: 0 })]]), { x: 0.5, y: 64.9375, z: 0.5 }), null);
  assert.equal(lowBlockUnderFeet(world([[0, 64, 0, block("chest", { facing: "north", type: "single", waterlogged: false })]]), { x: 0.5, y: 64.875, z: 0.5 }), null);
  // In the air over a slab (a jump), or inside a block just set into the feet's cell (the server lifts the bot next): not on it.
  assert.equal(lowBlockUnderFeet(world([[0, 64, 0, block("birch_slab", { type: "bottom", waterlogged: false })]]), { x: 0.5, y: 64.8, z: 0.5 }), null);
  assert.equal(lowBlockUnderFeet(world([[0, 64, 0, block("cobblestone")]]), { x: 0.5, y: 64.3, z: 0.5 }), null);
  // Grass in the feet's cell holds nothing up.
  assert.equal(lowBlockUnderFeet(world([[0, 64, 0, block("short_grass")]]), { x: 0.5, y: 64.5, z: 0.5 }), null);
});
