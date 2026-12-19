// Round 8h (z2f-s2, drowned at 46.19 min in a flooded cavern with a bubble column over magma, 3 blocks under the air it
// had left 30 s before): at the run's own place (the fixture read from server 2's region file), the look for the nearest
// air as far as the air lasts (swim.ts planToAir), the swim's follower aiming only where its box fits (clearLine), no way
// through a column over magma (the swim's plan, the short way), the dive under a ceiling counted or refused
// (diveUnderCeiling), the last swim to air on the health (airPocket.ts drowningSeconds), the observation's line.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { renderObservation } from "../brain/render";
import { fakeObservation } from "../brain/testing/fakeBody";
import { drowningSeconds } from "./airPocket";
import { columnPull, magmaColumnLine, pullOnBody } from "./breathing";
import { boxFits, shortWayToAir } from "./shortAir";
import { boxOpenAt, clearLine, diveUnderCeiling, eyesWet, laneTarget, planSwim, planToAir, waterOverTarget } from "./swim";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
const data = require("minecraft-data")("1.21.11") as { itemsByName: Record<string, { id: number }> };
/* eslint-enable @typescript-eslint/no-require-imports */

const look = siteLookup(readSite("8h-z2f-cavern"));
const blockAt = (p: Vec3): Block | null => look(p) as unknown as Block | null;

/** The last air reaction's start (45.92 min), the pocket's air, the column over magma, where the box stuck (the hurts). */
const SPOT = new Vec3(10655.3, 23.2, 9769.5);
const POCKET = new Vec3(10650.5, 21.5, 9777.5);
const COLUMN = new Vec3(10645.5, 14, 9775.5);
const STUCK = new Vec3(10652.3, 17.8, 9775.7);

const items = (names: Array<[string, number]>): Array<{ name: string; type: number; count: number }> => names.map(([name, count]) => ({ name, type: data.itemsByName[name].id, count }));
const RUN_ITEMS = items([["iron_pickaxe", 1], ["stone_pickaxe", 1], ["cobblestone", 64], ["oak_planks", 5], ["crafting_table", 1]]);

function botAt(p: Vec3, air = 20, lookup: (q: Vec3) => Block | null = blockAt, carried = RUN_ITEMS): Bot {
  return { blockAt: lookup, entity: { position: p, onGround: false, effects: {} }, inventory: { items: () => carried }, oxygenLevel: air } as unknown as Bot;
}

const inColumn = (c: Vec3): boolean => pullOnBody(blockAt, { x: c.x + 0.5, y: c.y, z: c.z + 0.5 }) === "down";

test("8h: the fixture holds the run's place: the column over magma, the pocket's air over the open water column, the lip at the head's height", () => {
  assert.equal(columnPull(blockAt(new Vec3(10645, 14, 9775))), "down");
  assert.equal(columnPull(blockAt(new Vec3(10646, 14, 9774))), "down");
  assert.equal(blockAt(new Vec3(10645, -3, 9775))?.name, "magma_block");
  assert.equal(blockAt(new Vec3(10650, 23, 9777))?.name, "air");
  for (let y = 17; y <= 22; y++) assert.equal(blockAt(new Vec3(10650, y, 9777))?.name, "water", `water at y ${y}`);
  // The lip: stone over the way at the head's height, the way under it at y 16 and 17.
  assert.equal(blockAt(new Vec3(10652, 18, 9776))?.boundingBox, "block");
  assert.equal(blockAt(new Vec3(10651, 18, 9775))?.boundingBox, "block");
  assert.equal(blockAt(new Vec3(10651, 16, 9776))?.name, "water");
});

test("8h: from the last reaction's start the look for the nearest air finds the way 4.3 s off within the air and the hurts (3000 cells did not)", async () => {
  const bot = botAt(SPOT, 6);
  assert.equal(await planToAir(bot, 4), null, "not within the quick look's 4 s");
  const plan = await planToAir(bot, 6.5);
  assert.ok(plan, "a way within the air left and 2 s of hurt");
  assert.ok(plan.seconds > 4 && plan.seconds < 5, `${plan.seconds}`);
  const end = plan.cells[plan.cells.length - 1];
  assert.deepEqual([end.x, end.z], [10650, 9777]);
  assert.ok(!eyesWet(blockAt, end));
  // Under the lip, then up the open column.
  assert.ok(plan.cells.some((c) => c.y === 16 && c.x <= 10651 && c.z >= 9775), plan.cells.map(String).join(" "));
  // The line's budget missed it.
  const before = await planSwim(blockAt, SPOT, SPOT, (c) => !eyesWet(blockAt, c), { maxNodes: 3000, maxMs: 400, wetFactor: 1, maxSeconds: 6.5 });
  assert.equal(before, null);
});

test("8h: the follower aims only where the box fits: from where the run's box stuck under the lip, not past it, but down under it", () => {
  // Every cell past the lip (south and west of it at y 17) is out of a straight line for the box from there.
  for (const c of [new Vec3(10650, 17, 9777), new Vec3(10650, 17, 9776), new Vec3(10651, 16, 9776)]) assert.equal(clearLine(blockAt, STUCK, c, true), false, `${c}`);
  // Down in its own column first, away from the corner it touches: the box fits all the way.
  assert.equal(clearLine(blockAt, STUCK, new Vec3(10652, 16, 9775), true), true);
  assert.equal(clearLine(blockAt, new Vec3(10652.5, 17.8, 9775.5), new Vec3(10652, 16, 9775), true), true);
  // From there under the lip.
  const under = new Vec3(10652.5, 16.05, 9775.5);
  assert.equal(clearLine(blockAt, under, new Vec3(10651, 16, 9775), true), true);
  assert.equal(boxOpenAt(blockAt, { x: 10652.3, y: 17.8, z: 9776.2 }), false, "the box at the lip's height south of the corner");
  assert.equal(boxOpenAt(blockAt, { x: 10652.3, y: 16.1, z: 9776.2 }), true, "and under it");
});

test("8h: the box's line is the air reaction's only: for every other swim the line is the point's, as on the line", () => {
  // From the run's stuck box the point's line past the lip passes (the follower of a goTo or a flight aims there as before).
  assert.equal(clearLine(blockAt, STUCK, new Vec3(10650, 17, 9777)), true);
  assert.equal(clearLine(blockAt, STUCK, new Vec3(10650, 17, 9777), true), false);
});

test("8h: a box off the way's lane is steered back into it, a little on along it: toward the way, never off to the cell it drifted into", () => {
  // The drills' box pressed against the corner past the lip, at the step south into the open column.
  const back = laneTarget(new Vec3(10650, 17, 9776), new Vec3(10650, 17, 9777), { x: 10650.78, y: 16.9, z: 9776.5 });
  assert.ok(back);
  assert.ok(Math.abs(back.x - 10650.5) < 1e-9 && back.z > 9776.5 && back.z <= 9777.5, `${back}`);
  // A box drifted a cell east of the step down under the lip: back west to the lane, not into its own cell's middle.
  const west = laneTarget(new Vec3(10652, 17, 9774), new Vec3(10652, 16, 9775), { x: 10653.08, y: 16.93, z: 9774.39 });
  assert.ok(west && west.x === 10652.5, `${west}`);
  // In the lane: no steering of its own.
  assert.equal(laneTarget(new Vec3(10650, 17, 9776), new Vec3(10650, 17, 9777), { x: 10650.55, y: 17, z: 9777 }), null);
  // From the lane's middle the box takes the step south in a straight line, past the lip's corner.
  assert.equal(clearLine(blockAt, new Vec3(10650.55, 17, 9776.6), new Vec3(10650, 17, 9777), true), true);
  assert.equal(clearLine(blockAt, new Vec3(10650.78, 16.9, 9776.5), new Vec3(10650, 17, 9777), true), false);
});

test("8h: no way runs through a bubble column over magma: a plan from inside one steps out sideways, a goTo to one ends beside it", async () => {
  const out = await planToAir(botAt(COLUMN), 8);
  assert.ok(out);
  assert.ok(inColumn(out.cells[0]), "it starts in the column");
  assert.ok(out.cells.slice(1).every((c) => !inColumn(c)), out.cells.map(String).join(" "));
  assert.equal(out.cells[1].y, out.cells[0].y, "out sideways, not up or down the column");
  const isGoal = (c: Vec3): boolean => Math.hypot(c.x + 0.5 - 10645, c.y - 14, c.z + 0.5 - 9775) <= 1;
  const to = await planSwim(blockAt, POCKET, { x: 10645, y: 14, z: 9775 }, isGoal, { wetFactor: 1.2 });
  assert.ok(to);
  assert.ok(to.cells.every((c) => !inColumn(c)), to.cells.map(String).join(" "));
  // The short way neither.
  assert.equal(boxFits(blockAt, new Vec3(10645, 14, 9775)), false);
  assert.equal(boxFits(blockAt, new Vec3(10644, 14, 9775)), true);
  const short = shortWayToAir(blockAt, new Vec3(10646, 16, 9775));
  if (short) assert.ok(short.every((c) => !inColumn(c)));
});

test("8h: the dive to the run's dry nook under the cavern's floor: under a ceiling, counted as under water all the way, within a breath", async () => {
  const over = waterOverTarget(blockAt, { x: 10655, y: 5, z: 9769 });
  assert.deepEqual(over, { bed: 7, top: 24, ceiling: true });
  // A target in the water is no dive's.
  assert.equal(waterOverTarget(blockAt, { x: 10647, y: 5, z: 9772 }), null);
  const r = await diveUnderCeiling(botAt(POCKET), { x: 10655, y: 5, z: 9769 });
  assert.ok(r && "note" in r, JSON.stringify(r));
  assert.match(r.note, /under a ceiling at y 25/);
  assert.match(r.note, /no breath at its top/);
});

/** A flooded passage under a ceiling (x 0 to 40, water y 1 to 4, the ceiling at 5), air over its west end, a room under its far floor. */
function passage(p: Vec3): Block | null {
  const { x, y, z } = p.floored();
  const state = ((): string => {
    if (z < 0 || z > 2 || x < -1 || x > 41) return "stone";
    if (x === 0 && y >= 3 && y <= 4) return "air";
    if (x >= 0 && x <= 40 && y >= 1 && y <= 4) return "water";
    if (x === 38 && z === 1 && y >= -3 && y <= -2) return "air";
    return "stone";
  })();
  return BlockFor.fromProperties(state, state === "water" ? { level: 0 } : {}, 0);
}

test("8h: a dive under a ceiling longer than a breath is refused with its seconds and the ways round it; with a door it goes", async () => {
  const target = { x: 38, y: -3, z: 1 };
  assert.deepEqual(waterOverTarget(passage, target), { bed: 0, top: 4, ceiling: true });
  const r = await diveUnderCeiling(botAt(new Vec3(0.5, 2.2, 1.5), 20, passage), target);
  assert.ok(r && "refused" in r, JSON.stringify(r));
  assert.match(r.refused, /^diving to \(38, -3, 1\): the water over its column is under a ceiling at y 5/);
  assert.match(r.refused, /the air lasts 15 s/);
  assert.match(r.refused, /a door gives a breath at every stop \(none carried/);
  assert.match(r.refused, /from dry ground/);
  const withDoor = await diveUnderCeiling(botAt(new Vec3(0.5, 2.2, 1.5), 20, passage, [...RUN_ITEMS, ...items([["oak_door", 1]])]), target);
  assert.ok(withDoor && "note" in withDoor, JSON.stringify(withDoor));
  // Open water over the column (no ceiling): the dive as before.
  const open = (p: Vec3): Block | null => (p.floored().y === 5 && p.floored().x >= 0 && p.floored().x <= 40 && p.floored().z >= 0 && p.floored().z <= 2 ? BlockFor.fromProperties("air", {}, 0) : passage(p));
  assert.equal(await diveUnderCeiling(botAt(new Vec3(0.5, 2.2, 1.5), 20, open), target), null);
});

test("8h: the last swim to air runs on the health: 8 s more at 20 health, none at 4", () => {
  assert.equal(drowningSeconds(20), 8);
  assert.equal(drowningSeconds(10), 3);
  assert.equal(drowningSeconds(4), 0);
  assert.equal(drowningSeconds(2), 0);
});

test("8h: the observation says what a bubble column over magma does; not for one over soul sand, nor for water", () => {
  const at = { x: 10645, y: 14, z: 9775 };
  const line = magmaColumnLine(blockAt(new Vec3(10645, 14, 9775)), at);
  assert.ok(line);
  assert.match(line, /^BUBBLE COLUMN over magma at \(10645, 14, 9775\): it pulls a swimmer down/);
  assert.match(line, /no way up or out/);
  assert.equal(magmaColumnLine(BlockFor.fromProperties("bubble_column", { drag: false }, 0), at), null);
  assert.equal(magmaColumnLine(blockAt(new Vec3(10650, 20, 9777)), at), null);
  const text = renderObservation(fakeObservation({ column: line }));
  assert.ok(text.includes(line));
  assert.ok(!renderObservation(fakeObservation({})).includes("BUBBLE COLUMN"));
});
