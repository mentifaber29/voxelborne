// Round 25a2 (docs/phases/25a2.md; z25d at 93.1 min in a fortress corridor, 25a's open points 3 and 6 and its question 1): the pure
// halves. (1) walls.ts wallClickStays: a side's click stays where the bot stands only over a drop (`narrow`): z25d's north and south
// cells beside its pillar's top, not a side over floor (14u's z13n north side, left open by 25a's stay on every side). (2) walls.ts
// offStandOf: the walls' stand left by a fall of 2 or more into another column (z25d: 3 down into the corridor beside the wither
// skeleton), not the cell's own column (follow), a knock beside it (8v5) or a step of one. (3) pillarUp.ts handBackWords: a program
// that waited while a pillar's hold on top was under way is handed back unrun while the bot stands on that top with them below.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { handBackWords, notePillarTop, pillarBackKnobs, type PillarHold } from "./pillarUp";
import { OFF_STAND_DROP, offStandOf, wallClickStays, wallFallKnobs, wallStayKnobs, type CellLookup } from "./walls";

const stay = { ...wallStayKnobs };
const fall = wallFallKnobs.answer;
const back = pillarBackKnobs.handBack;
afterEach(() => {
  Object.assign(wallStayKnobs, stay);
  wallFallKnobs.answer = fall;
  pillarBackKnobs.handBack = back;
});

test("25a2: the knobs on by default", () => {
  assert.equal(stay.narrow, process.env.WALLSTAY25A2?.trim().toLowerCase() !== "off");
  assert.equal(fall, process.env.WALLFALL25A2?.trim().toLowerCase() !== "off");
  assert.equal(back, process.env.PILLARBACK25A2?.trim().toLowerCase() !== "off");
  assert.equal(OFF_STAND_DROP, 2);
});

/** z25d's corridor at (99, 65): floor y 67, the interior y 68..71, the roof y 72 with its cell (99, 72, 65) dug; the pillar 68..70. */
function corridor(): CellLookup {
  const solid = { name: "nether_bricks", boundingBox: "block" };
  const rack = { name: "netherrack", boundingBox: "block" };
  const air = { name: "air", boundingBox: "empty" };
  return (x, y, z) => {
    if (x === 99 && z === 65 && y >= 68 && y <= 70) return rack;
    if (x === 99 && z === 65 && y === 72) return air;
    if (y <= 67 || y === 72 || z <= 63 || z >= 67) return y >= 73 ? air : solid;
    return air;
  };
}

/** Flat ground (the floor's top at y 63, the feet at 64) with a step down east of x 10 (the floor at 62) and a drop west of x -1. */
function ledge(): CellLookup {
  const solid = { name: "stone", boundingBox: "block" };
  const air = { name: "air", boundingBox: "empty" };
  return (x, y) => {
    if (x < -1) return air;
    if (x > 10) return y <= 62 ? solid : air;
    return y <= 63 ? solid : air;
  };
}

test("25a2 wallClickStays: z25d's north and south cells over the corridor stay; with narrow off every side; with stay off none", () => {
  const feet = { x: 99, y: 71, z: 65 };
  const on = { stay: true, narrow: true };
  assert.equal(wallClickStays(corridor(), feet, { x: 99, y: 71, z: 64 }, on), true, "the north cell, its column 3 over the floor");
  assert.equal(wallClickStays(corridor(), feet, { x: 99, y: 71, z: 66 }, on), true, "the south cell");
  assert.equal(wallClickStays(corridor(), feet, { x: 99, y: 72, z: 64 }, on), true, "the north head cell: the same column");
  assert.equal(wallClickStays(corridor(), feet, { x: 99, y: 71, z: 64 }, { stay: true, narrow: false }), true, "25a's stay on every side");
  assert.equal(wallClickStays(corridor(), feet, { x: 99, y: 71, z: 64 }, { stay: false, narrow: true }), false, "the line");
});

test("25a2 wallClickStays: a side over floor walks to click as before 25a; a step down's base cell too; a ledge's open side stays", () => {
  const on = { stay: true, narrow: true };
  const feet = { x: 0, y: 64, z: 0 };
  assert.equal(wallClickStays(ledge(), feet, { x: 0, y: 64, z: -1 }, on), false, "north over floor (z13n's open side)");
  assert.equal(wallClickStays(ledge(), feet, { x: 0, y: 65, z: -1 }, on), false, "its head cell");
  assert.equal(wallClickStays(ledge(), feet, { x: -1, y: 64, z: 0 }, on), false, "west at the ledge's last column: floor under it");
  assert.equal(wallClickStays(ledge(), { x: -1, y: 64, z: 0 }, { x: -2, y: 64, z: 0 }, on), true, "the cell over the drop beside the ledge");
  assert.equal(wallClickStays(ledge(), { x: 10, y: 64, z: 0 }, { x: 11, y: 63, z: 0 }, on), false, "a step down's base cell (floor 2 under the feet)");
  assert.equal(wallClickStays(ledge(), { x: 10, y: 64, z: 0 }, { x: 11, y: 64, z: 0 }, on), false, "the feet cell over that base");
});

test("25a2 offStandOf: a fall of 2 or more into another column leaves the stand; the cell, its column, a knock beside, a step of one do not", () => {
  const feet = { x: 99, y: 71, z: 65 };
  // z25d at 5589.9 s: "recentre_kept: in the air at 99.20,64.30", landed in the corridor at y 68.
  assert.equal(offStandOf(feet, { x: 99.2, y: 68, z: 64.3 }, true, true), "fell 3 off its stand to (99, 68, 64)");
  assert.equal(offStandOf(feet, { x: 99.2, y: 68, z: 64.3 }, false, true), null, "still in the air");
  assert.equal(offStandOf(feet, { x: 99.2, y: 68, z: 64.3 }, true, false), null, "the line");
  assert.equal(offStandOf(feet, { x: 99.5, y: 71, z: 65.5 }, true, true), null, "in its cell");
  assert.equal(offStandOf(feet, { x: 99.5, y: 68, z: 65.5 }, true, true), null, "down its own column: follow's");
  assert.equal(offStandOf(feet, { x: 99.5, y: 71, z: 64.2 }, true, true), null, "a knock beside at its height: 8v5's");
  assert.equal(offStandOf(feet, { x: 101.5, y: 71, z: 65.5 }, true, true), null, "a walk to click on its height");
  assert.equal(offStandOf(feet, { x: 100.5, y: 70, z: 65.5 }, true, true), null, "a step of one down");
  assert.equal(offStandOf(feet, { x: 100.5, y: 69, z: 65.5 }, true, true), "fell 2 off its stand to (100, 69, 65)");
});

test("25a2 handBackWords: on the top with them below, the hold under way or ended in the wait: handed back with where the bot is", () => {
  const top = { x: 99, y: 72, z: 65 };
  const hold = (begun: number, ended: number | null): PillarHold => ({ begun, ended, top });
  const below = ["wither_skeleton 2.1 off", "wither_skeleton 3.5 off"];
  const words = handBackWords({ hold: hold(100, null), waitFrom: 50, feet: top, health: 18.3, below }, true);
  assert.equal(words, "not run: it was written before the bot went up a pillar out of their reach; it stands on the pillar's top at (99, 72, 65), health 18/20, wither_skeleton 2.1 off, wither_skeleton 3.5 off below. Decide the next step from there.");
  assert.ok(words && !/reflex/.test(words), "no reflex's hint after it (render.ts: 'run the remaining part again')");
  assert.notEqual(handBackWords({ hold: hold(10, 120), waitFrom: 50, feet: top, health: 18, below }, true), null, "the hold ended during the wait");
  assert.equal(handBackWords({ hold: hold(10, 40), waitFrom: 50, feet: top, health: 18, below }, true), null, "the hold over before the program was sent");
  assert.equal(handBackWords({ hold: hold(100, null), waitFrom: 50, feet: top, health: 18, below: [] }, true), null, "nobody below: it runs");
  assert.equal(handBackWords({ hold: hold(100, null), waitFrom: 50, feet: { x: 99, y: 68, z: 65 }, health: 18, below }, true), null, "off the top");
  assert.equal(handBackWords({ hold: null, waitFrom: 50, feet: top, health: 18, below }, true), null, "no hold");
  assert.equal(handBackWords({ hold: hold(100, null), waitFrom: 50, feet: top, health: 18, below }, false), null, "the line");
});

test("25a2 notePillarTop: the hold's top and times kept (begun, then ended)", () => {
  const bot = { entity: { position: new Vec3(99.5, 72, 65.5) } } as unknown as Bot;
  const t0 = Date.now();
  notePillarTop(bot, true, { x: 99, y: 72, z: 65 });
  notePillarTop(bot, false);
  const words = handBackWords({ hold: { begun: t0, ended: Date.now(), top: { x: 99, y: 72, z: 65 } }, waitFrom: t0, feet: { x: 99, y: 72, z: 65 }, health: 12, below: ["zombie 1.5 off"] }, true);
  assert.match(words ?? "", /health 12\/20, zombie 1\.5 off below/);
});
