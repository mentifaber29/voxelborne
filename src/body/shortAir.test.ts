// 6w: the short way to air for the whole box, on the blocks of z1k A's drowning (testing/fixtures/sites/
// 6w-z1k-aquifer.json.gz: the aquifer its digDown opened at y 3, the stair's air behind a lip of granite).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { airOver, boxFits, ducksUnder, lipOnWay, shortWayToAir, type ShortLookup } from "./shortAir";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const stone = BlockFor.fromProperties("stone", {}, 0);

function siteWorld(name: string): ShortLookup {
  const inner = siteLookup(readSite(name));
  return (p) => (inner(p) as unknown as Block | null) ?? stone;
}

test("z1k A (150.7 min): from where the head pressed against the lip, down a cell, under it, and up into the stair's air", () => {
  const world = siteWorld("6w-z1k-aquifer");
  // Where the line's air reaction held the bot until it drowned (the run's and the server test's).
  const way = shortWayToAir(world, new Vec3(8844.7, 2.6, 843.7));
  assert.ok(way, "a way");
  const end = way[way.length - 1];
  assert.ok(airOver(world, end), `air over the end ${end}`);
  assert.ok(Math.abs(end.x - 8846) <= 1 && end.z === 843, `the stair's foot: ${end}`);
  // Under the lip at (8845, 4, 843): the box's cells there at feet 2 (2 and 3), not at 3 (3 and the lip's 4).
  assert.ok(way.some((c) => c.x === 8845 && c.y === 2 && c.z === 843), way.map((c) => `${c.x},${c.y},${c.z}`).join(" "));
  assert.ok(!way.some((c) => c.x === 8845 && c.y === 3 && c.z === 843), "never with the head in the lip's cell");
  assert.ok(way.length - 1 <= 5, `${way.length - 1} cells`);
  assert.ok(lipOnWay(world, way), "under a lip");
  // From where the run's last air reaction began, 5 off under the roof: a way too, short enough.
  const far = shortWayToAir(world, new Vec3(8841.4, 3.2, 845.5));
  assert.ok(far && far.length - 1 <= 10, far ? `${far.length - 1} cells` : "none");
  assert.ok(lipOnWay(world, far));
  assert.ok(ducksUnder(world, far, 3.2), "down, then under the lip: the short way before the swim's plan");
  // From where the line's reaction pressed the head on the lip (feet 2.6, the lip's step at 2): more than half a block
  // down to go, a duck; with the feet already at 2.2 (a box pressed up a little), the swim's plan first.
  assert.ok(lipOnWay(world, way) && ducksUnder(world, way, 2.6) && !ducksUnder(world, way, 2.2));
});

test("the box's fit and the air over it: the feet's cell and the head's", () => {
  const world = siteWorld("6w-z1k-aquifer");
  assert.equal(boxFits(world, new Vec3(8845, 3, 843)), false, "the head in the lip");
  assert.equal(boxFits(world, new Vec3(8845, 2, 843)), true);
  assert.equal(airOver(world, new Vec3(8846, 3, 843)), true, "the stair's foot: water, air over it");
  assert.equal(airOver(world, new Vec3(8844, 2, 843)), false);
});

test("no lip on a way in open water: the swim's plan first, as before", () => {
  // Water from y 1 to 10 over stone, air from 11: the way is straight up, nothing over it.
  const look: ShortLookup = (p) => BlockFor.fromProperties(p.y <= 0 ? "stone" : p.y <= 10 ? "water" : "air", p.y > 0 && p.y <= 10 ? { level: 0 } : {}, 0);
  const way = shortWayToAir(look, new Vec3(0.5, 7.2, 0.5));
  assert.ok(way && way.length >= 2, "a way up");
  assert.equal(lipOnWay(look, way), false);
  assert.equal(ducksUnder(look, way, 7.2), false);
});
