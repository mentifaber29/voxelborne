// Round 14y (docs/phases/14y.md): the owner's word on z14h-s5's drowning (2026-11-30): "yes, when he has no direct way to
// air or it is too far away he should place the door even if it is further than 2.5 blocks. And best place it only
// when he is at the target block". Here, offline on 14t's fixture of the place at the death (testing/cave14t.ts): the
// door's reach as far as the air and the health last (doorReachLast), and that deep beside the bot (doorSpot's
// acrossDown), at the run's two spots; the line's answers beside them.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { ABOVE_SPOT, LAST_SPOT } from "./testing/cave14t";
import { readSite, siteLookup } from "./testing/siteFixture";
import { doorReach, doorReachLast, doorSpot } from "./underwater";

const death = siteLookup(readSite("14t-z14h-s5-cave")) as unknown as (p: Vec3) => Block | null;
const at = (s: { cell: Vec3; own: boolean } | null): string => (s ? `(${s.cell.x}, ${s.cell.y}, ${s.cell.z})${s.own ? " own" : ""}` : "none");

test("the reach: as far as the air and the health last (8h's last way), at most 8; the line's at 0 air 2.5", () => {
  assert.equal(doorReach(0), 2.5);
  assert.equal(doorReachLast(0, 17.8), 8, "the run's -8.9 s: 0 air, 17.8 health");
  assert.equal(doorReachLast(0, 4), 2.5, "no health to spend: as the line");
  assert.equal(doorReachLast(0, 6), 2.5, "a second of drowning: the sink less the 2 s kept, under 2.5");
  assert.ok(Math.abs(doorReachLast(0, 10) - 4.5) < 1e-9, "3 s of drowning: 1 s of sink with shift");
  assert.equal(doorReachLast(20, 20), doorReach(20), "full air: the line's 8");
  assert.equal(doorReachLast(8, 20), doorReach(8));
});

test("the run's -8.9 s spot (over the rock 6.2 under the feet, 0 air, 17.8 health): no door on the line, its own column with the reach", () => {
  assert.equal(at(doorSpot(death, ABOVE_SPOT, doorReach(0))), "none");
  const reach = doorReachLast(0, 17.8);
  assert.equal(at(doorSpot(death, ABOVE_SPOT, reach, reach)), "(-16820, 41, 7452) own");
});

test("the run's -18.1 s spot (8 of 20, the own column's floor 15 under): none on the line, the floor 7 down and 2 aside with the reach beside too", () => {
  assert.equal(at(doorSpot(death, LAST_SPOT, doorReach(8))), "none", "the line: the cells beside looked at 2 down");
  assert.equal(at(doorSpot(death, LAST_SPOT, 8)), "none", "the reach alone: the own column's floor is 15 under");
  assert.equal(at(doorSpot(death, LAST_SPOT, 8, 8)), "(-16825, 40, 7450)");
});

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const water = BlockFor.fromProperties("water", { level: 0 }, 0);
const stone = BlockFor.fromProperties("stone", {}, 0);
const magma = BlockFor.fromProperties("magma_block", {}, 0);

test("deeper beside than the line's 2: only a cell whose column is open from the bot's height down to it", () => {
  // Water over a stone bed at 0 (the own column's floor 11 under the feet, past the reach); the bot floating at (0.5, 12,
  // 0.5); a block at (2, 4, 0), its top 7 under the feet.
  const world = (roof: boolean) => (p: Vec3): Block => {
    if (p.y <= 0) return stone;
    if (p.x === 2 && p.y === 4 && p.z === 0) return stone;
    if (roof && p.x === 2 && p.y === 9 && p.z === 0) return magma;
    return water;
  };
  const feet = { x: 0.5, y: 12, z: 0.5 };
  assert.equal(at(doorSpot(world(false), feet, 8, 8)), "(2, 5, 0)", "the column over it open");
  assert.equal(at(doorSpot(world(true), feet, 8, 8)), "none", "magma in its column at 9 (no floor for a door itself): not that one");
  assert.equal(at(doorSpot(world(false), feet, 8)), "none", "the line's 2 down beside");
});
