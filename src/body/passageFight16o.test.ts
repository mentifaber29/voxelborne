// Round 16o (docs/phases/16o.md): z16f-s7's death (line ad423e5a, server 7, 53.1 min, "slain by Zombie" at (-13687, 69,
// -1881)). Offline, on the fixture of its stair (16o-z16f-s7-stair, read from server 7's world saved after the death): the
// break-off's own reading of the place (no cell back at the stair's foot; the pillar "4 up, out of their reach, the floor
// beside it 2 over its own, 3 of the ceiling dug first"), the decision of the fight when stuck (passageFight.ts stuckInPassage), and
// the place before the stair that the reproduction lays (testing/stair16o.ts beforeTheStair).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { COLUMN_UP, STUCK_BELOW, inColumn, passageKnobs, stuckInPassage, type StuckMob } from "./passageFight";
import { backOffCell, planPillar } from "./pillarUp";
import { STAIR16O, STAIR_CELLS, STAIR_FOOT, STAIR_TOP, beforeTheStair } from "./testing/stair16o";
import { readSite, siteLookup } from "./testing/siteFixture";
import type { CellLookup } from "./walls";

const place = siteLookup(readSite(STAIR16O));
const lookup: CellLookup = (x, y, z) => place(new Vec3(x, y, z));
const at = (x: number, y: number, z: number): string => place(new Vec3(x, y, z))?.name ?? "none";
const X = STAIR_FOOT.x;

test("16o: the stair as the run left it: the model's digDown along +z from the surface at z -1888 (feet 75) to its foot at z -1882 (feet 69), one wide below the surface, the step ahead not dug", () => {
  // Each step's feet and head free, its floor under it (z -1887 feet 74 down to z -1882 feet 69).
  for (let z = -1887; z <= -1882; z++) {
    const feet = 74 - (z + 1887);
    assert.notEqual(at(X, feet - 1, z), "air", `the floor of the step at z ${z}`);
    for (const y of [feet, feet + 1]) assert.equal(at(X, y, z), "air", `the step at z ${z}, y ${y}`);
    // One wide below the surface (from z -1885): rock both sides at the feet and the head.
    if (z >= -1885) for (const dx of [-1, 1]) for (const y of [feet, feet + 1]) assert.notEqual(at(X + dx, y, z), "air", `the wall beside z ${z} at x ${X + dx}, y ${y}`);
  }
  // The step ahead of its foot not dug; rock over the foot's head.
  for (const y of [69, 70, 71]) assert.notEqual(at(X, y, -1881), "air", `the step ahead at y ${y}`);
  assert.notEqual(at(X, 72, -1882), "air", "the ceiling over the foot");
});

test("16o: the break-off's reading at the foot, as the run's words: no cell back (7h's back-off), the pillar 4 up, the floor beside it 2 over its own, 3 of the ceiling dug first", () => {
  // The zombie on the step above (north, -z): the cell back would be the undug step ahead.
  assert.equal(backOffCell(lookup, STAIR_FOOT, { dx: 0, dz: -1 }), null);
  const pillar = planPillar(lookup, STAIR_FOOT, [{ name: "zombie", height: 1.95 }], { carried: 395, digMs: () => 600 });
  assert.ok(pillar.ok);
  assert.equal(pillar.why, "4 up, out of their reach, the floor beside it 2 over its own, 3 of the ceiling dug first");
  assert.equal(pillar.floor, 71);
});

/** The zombie where the run's break-off read it (its feet on the step above's edge, its box 0.4 into the bot's column). */
const RUN_ZOMBIE: StuckMob = { id: 10728, name: "zombie", x: -13687.5, y: 70, z: -1881.9, width: 0.6, height: 1.95 };
const mob = (over: Partial<StuckMob>): StuckMob => ({ ...RUN_ZOMBIE, ...over });

test("16o stuckInPassage: under 12 in a one-wide passage, the zombie in the bot's own column: fought; off its column, walls that go up, 12 or more, a drowned: the line", () => {
  const read = (over: Partial<Parameters<typeof stuckInPassage>[0]> = {}) => stuckInPassage({ health: 7.9, passage: true, wallsIn: false, feet: STAIR_FOOT, mobs: [RUN_ZOMBIE], ...over });
  // The run: health 7.9, its zombie on the step above with its box over the foot's column.
  assert.ok(inColumn(STAIR_FOOT, RUN_ZOMBIE));
  assert.equal(read()?.id, 10728);
  // The reproduction's flight (drill-2, a line rep): the zombie down in the bot's own cell, 0.2 off.
  assert.equal(read({ feet: { x: -13688, y: 68, z: -1881 }, mobs: [mob({ x: -13687.3, y: 68.6, z: -1880.3 })] })?.id, 10728);
  assert.equal(read({ health: STUCK_BELOW - 0.1 })?.id, 10728);
  assert.equal(read({ health: STUCK_BELOW }), null, "12 or more: the line");
  // Pressed in at the same level ahead (a flat one-wide tunnel), and a husk or a zombie villager the same.
  assert.equal(read({ mobs: [mob({ y: 69, z: -1880.9 })] })?.id, 10728);
  assert.equal(read({ mobs: [mob({ name: "husk" })] })?.name, "husk");
  // Off its column: on the step above's middle (its box from -1883.0 to -1882.4), or a cell beside: the climb and the walls are
  // still to be had there, the line.
  assert.equal(read({ mobs: [mob({ z: -1882.7 })] }), null);
  assert.equal(read({ mobs: [mob({ x: -13686.5 })] }), null);
  // Over the column's top (feet + COLUMN_UP), or under the feet: not in it.
  assert.equal(read({ mobs: [mob({ y: STAIR_FOOT.y + COLUMN_UP })] }), null);
  assert.equal(read({ mobs: [mob({ y: STAIR_FOOT.y - 2 })] }), null);
  // The one in the column fought, not the nearest off it.
  assert.equal(read({ mobs: [mob({ id: 1, z: -1882.7 }), mob({ id: 2 })] })?.id, 2);
  // Walls that go up (7h's back-off, the passage closed with no cell held): the line's. Not a one-wide passage, or not only the
  // plain kind about: the line's.
  assert.equal(read({ wallsIn: true }), null);
  assert.equal(read({ passage: false }), null);
  // A drowned is run from, always (the owner's word).
  assert.equal(read({ mobs: [mob({ name: "drowned" })] }), null);
  passageKnobs.stuck = false;
  try {
    assert.equal(read(), null, "the switch off: the line");
  } finally {
    passageKnobs.stuck = true;
  }
});

test("16o: the place before the stair (beforeTheStair): its 18 cells filled again, the dirt and the stone as the run's inventory says, the start on the snow", () => {
  const before = siteLookup(beforeTheStair());
  const dug = STAIR_CELLS.filter((c) => c.state !== "minecraft:snow[layers=1]");
  assert.equal(dug.length, 18);
  assert.equal(dug.filter((c) => /dirt|grass_block/.test(c.state)).length, 10, "dirt 0 to 10 (the grass block's drop among them)");
  assert.equal(dug.filter((c) => c.state === "minecraft:stone").length, 8, "cobblestone 387 to 395");
  for (const c of dug) assert.equal(before(new Vec3(c.x, c.y, c.z))?.boundingBox, "block", `${c.x},${c.y},${c.z} filled`);
  assert.equal(before(new Vec3(STAIR_TOP.x, STAIR_TOP.y, STAIR_TOP.z))?.name, "snow", "the start on the snow");
});
