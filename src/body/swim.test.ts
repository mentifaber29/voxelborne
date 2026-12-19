// The way under water (4o, part C): the swim's plan through water cells, its wet stretches and its
// door stops, in worlds built in memory.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Bot } from "mineflayer";
import { doorStops, eyesWet, GoalDownTo, groundAt, nearestLand, surfaceAt, swimWorse, waterRun, planSwim, seaBedAt, stepSeconds, stopsFor, swimmable, underSeaBed, wetStretches } from "./swim";

const block = (name: string): Block => ({ name, boundingBox: name === "water" || name === "air" ? "empty" : "block", getProperties: () => ({}) }) as unknown as Block;

/** A basin 15 by 15, water from y 1 to 30 over stone, barrier walls; `roof` puts stone at y 10 over z <= 4. */
function basin(roof = false): (p: Vec3) => Block {
  return (p: Vec3) => {
    if (Math.abs(p.x) > 7 || Math.abs(p.z) > 7) return block(p.y > 30 ? "air" : "barrier");
    if (p.y <= 0) return block("stone");
    if (roof && p.y === 10 && p.z <= 4) return block("stone");
    return block(p.y <= 30 ? "water" : "air");
  };
}

test("a step's seconds: swimming under water across 3.8 and down 4.5, at the surface across 1.9", () => {
  assert.ok(Math.abs(stepSeconds(1, 0, 0, true) - 1 / 3.8) < 1e-9);
  assert.ok(Math.abs(stepSeconds(0, -1, 0, true) - 1 / 4.5) < 1e-9);
  assert.ok(Math.abs(stepSeconds(0, 1, 0, true) - 1 / 3.5) < 1e-9);
  assert.ok(Math.abs(stepSeconds(1, 0, 0, false) - 1 / 1.9) < 1e-9);
  // At the surface down goes after across (shift slows the swim across).
  assert.ok(Math.abs(stepSeconds(1, -1, 0, false) - (1 / 1.9 + 1 / 4.5)) < 1e-9);
});

test("the eyes: in air floating at the surface (the feet in the cell under the top water), in water one lower", () => {
  const w = basin();
  assert.equal(eyesWet(w, new Vec3(0, 29, 0)), false);
  assert.equal(eyesWet(w, new Vec3(0, 28, 0)), true);
  assert.equal(swimmable(w, new Vec3(0, 15, 0)), true);
  assert.equal(swimmable(w, new Vec3(0, 0, 0)), false);
});

test("the plan from the surface to a cell on the floor 29 down: one wet stretch of the dive's seconds", async () => {
  const w = basin();
  const plan = await planSwim(w, new Vec3(-5.5, 29, -5.5), { x: 5.5, y: 1, z: 5.5 }, (c) => c.x === 5 && c.y === 1 && c.z === 5);
  assert.ok(plan, "a plan");
  assert.deepEqual(plan.cells[plan.cells.length - 1], new Vec3(5, 1, 5));
  const stretches = wetStretches(w, plan.cells);
  assert.equal(stretches.length, 1);
  // 28 down and 10 across, swimming: about 6 to 9 s.
  assert.ok(stretches[0].seconds > 5 && stretches[0].seconds < 10, String(stretches[0].seconds));
});

test("under the roof: in at the south edge, along under it; the door stops along the floor, none in open water", async () => {
  const w = basin(true);
  const goal = { x: 6.5, y: 1, z: -5.5 };
  const plan = await planSwim(w, new Vec3(-5.5, 29, 6.5), goal, (c) => Math.hypot(c.x + 0.5 - goal.x, c.y - goal.y, c.z + 0.5 - goal.z) <= 1, { floorBias: 0.4 });
  assert.ok(plan, "a plan");
  // Past the roof's height (y 10, the body's head cell too) only in the opening (z 5 to 7).
  assert.ok(plan.cells.filter((c) => c.y >= 9 && c.y <= 10).every((c) => c.z >= 5), "down only through the opening");
  const [stretch] = wetStretches(w, plan.cells);
  // With a first breath that lasts the way down (7 s) but not the way along the floor, a stop on the floor.
  assert.ok(stretch.seconds > 7, String(stretch.seconds));
  const stops = doorStops(w, plan.cells, stretch, 7);
  assert.ok(stops && stops.length >= 1, JSON.stringify(stops));
  assert.ok(stops.every((i) => plan.cells[i].y <= 3), "the stops near the floor");
  // With a breath of 3 s it cannot get down to anything to stand a door on: no plan of stops.
  assert.equal(doorStops(w, plan.cells, stretch, 3), null);
  // A plan 15 above the floor all the way: no spot to stand a door on.
  const mid = [new Vec3(-5, 15, 0), new Vec3(-4, 15, 0), new Vec3(-3, 15, 0), new Vec3(-2, 15, 0)];
  assert.equal(doorStops(w, mid, { from: 0, to: 3 }, 0.1), null);
});

test("stops for a stretch: none within the air, one per 11 s beyond it", () => {
  assert.equal(stopsFor(10), 0);
  assert.equal(stopsFor(12), 1);
  assert.equal(stopsFor(23), 2);
  assert.equal(stopsFor(5, 3), 1);
});

test("the nearest land: a shore 30 out east over the sea, none within 20, and the sea bed under the water", () => {
  // The sea's surface at 62, its bed at 40; land (stone to 64) from x 30 on.
  const world = (p: Vec3): Block => {
    if (p.x >= 30) return block(p.y <= 64 ? "stone" : "air");
    if (p.y <= 40) return block("stone");
    return block(p.y <= 62 ? "water" : "air");
  };
  const bot = { entity: { position: new Vec3(0.5, 62, 0.5) }, blockAt: world } as unknown as Bot;
  const land = nearestLand(bot, 60);
  assert.ok(land && land.distance >= 29 && land.distance <= 31, JSON.stringify(land));
  assert.equal(land.position.y, 65);
  assert.equal(nearestLand(bot, 20), null);
  assert.equal(seaBedAt(world, 0, 0, 62), 40);
});

test("under a sea bed: a room in the ground with the sea over it is; one under land, or water in a cave, is not", () => {
  // The sea from 41 to 62 over stone; a room (air) at 10 to 12; at x 30 and on land to 64.
  const world = (p: Vec3): Block => {
    if (p.y >= 10 && p.y <= 12 && Math.abs(p.z) <= 1) return block("air");
    if (p.x >= 30) return block(p.y <= 64 ? "stone" : "air");
    if (p.y <= 40) return block("stone");
    return block(p.y <= 62 ? "water" : "air");
  };
  assert.equal(underSeaBed(world, new Vec3(0, 11, 0)), true);
  assert.equal(underSeaBed(world, new Vec3(0, 30, 0)), true);
  assert.equal(underSeaBed(world, new Vec3(35, 11, 0)), false);
  assert.equal(underSeaBed(world, new Vec3(0, 50, 0)), false, "in the water itself it is a swim");
});

test("a tunnel's leg down: done at its height or lower in the column (a fall into a room below), not beside it or above", () => {
  const g = new GoalDownTo(10, 67, 5);
  assert.equal(g.isEnd(new Vec3(10, 67, 5)), true);
  assert.equal(g.isEnd(new Vec3(10, 66, 5)), true, "on a portal frame 0.8 under the leg's end");
  assert.equal(g.isEnd(new Vec3(11, 64, 4)), true, "slipped a block aside in the fall");
  assert.equal(g.isEnd(new Vec3(10, 68, 5)), false);
  assert.equal(g.isEnd(new Vec3(13, 66, 5)), false);
  assert.equal(g.heuristic(new Vec3(10, 60, 5)), 0);
  assert.equal(g.heuristic(new Vec3(10, 70, 5)), 3);
});

test("the surface for a leg: the water the bot is level with, not water over a ceiling or under the ground", () => {
  // A lake: water 101 to 103 over stone at 100; a barrier at 108 with an old sea's water over it (109 to 130).
  const lake = (p: Vec3): Block => block(p.y <= 100 ? "stone" : p.y <= 103 ? "water" : p.y < 108 ? "air" : p.y === 108 ? "barrier" : "water");
  assert.equal(surfaceAt(lake, 0, 0, 104), 103, "from a shore at 104: down to the lake's top");
  assert.equal(surfaceAt(lake, 0, 0, 101), 103, "from the lake's floor: up to its top");
  // Land: stone to 103 with a cave of water at 90 to 95 under it.
  const land = (p: Vec3): Block => block(p.y > 103 ? "air" : p.y >= 90 && p.y <= 95 ? "water" : "stone");
  assert.equal(surfaceAt(land, 0, 0, 104), null);
});

test("the ground on a shore for the last leg: the standing place nearest the bot's height, not a roof over it", () => {
  // A shore: stone to y 68 (stand at 69), air to 73, a barrier roof at 74 (stand on it at 75).
  const shore = (p: Vec3): Block => block(p.y <= 68 ? "stone" : p.y < 74 ? "air" : p.y === 74 ? "barrier" : "air");
  assert.equal(groundAt(shore, 0, 0, 69), 69);
  assert.equal(groundAt(shore, 0, 0, 68.4), 69, "from the water's top, the shore's top a block up");
});

test("across water by default: the stretch of water on the way; the swim the worse way with a drowned near it or lava by it", () => {
  // A channel: water from x 3 to 32 at y 1 to 8 over stone, shores of stone to y 8 either side.
  const channel = (lava = false) => (p: Vec3): Block => {
    if (lava && p.x === 15 && p.y === 8 && p.z === 1) return block("lava");
    if (p.y <= 0) return block("stone");
    if (p.y <= 8) return block(p.x >= 3 && p.x <= 32 ? "water" : "stone");
    return block("air");
  };
  const bot = (world: (p: Vec3) => Block, entities: Record<number, object> = {}, isDay = true): Bot => ({ entity: { position: new Vec3(0.5, 9, 0.5) }, blockAt: world, entities, time: { isDay } }) as unknown as Bot;
  const far = { x: 35.5, y: 9, z: 0.5 };
  assert.equal(waterRun(bot(channel()), far), 30);
  assert.equal(swimWorse(bot(channel()), far), null);
  assert.match(swimWorse(bot(channel(), { 5: { name: "drowned", position: new Vec3(20, 5, 4) } }), far) ?? "", /drowned in the water 4 from the way/);
  assert.equal(swimWorse(bot(channel(), { 5: { name: "drowned", position: new Vec3(20, 5, 14) } }), far), null, "14 off the way");
  assert.match(swimWorse(bot(channel(true)), far) ?? "", /lava by the way/);
  // 6d: at night a drowned in the water within 32 of the bot, off the way or not.
  assert.match(swimWorse(bot(channel(), { 5: { name: "drowned", position: new Vec3(20, 5, 14) } }, false), far) ?? "", /night, a drowned in the water 24 off/);
  assert.equal(swimWorse(bot(channel(), { 5: { name: "drowned", position: new Vec3(30, 5, 30) } }, false), far), null, "41 off at night");
});

test("the eyes under a ceiling: in water when the head's cell is water under a block (a flooded tunnel two high)", () => {
  const tunnel = (p: Vec3): Block => block(p.y === 1 || p.y === 2 ? "water" : "stone");
  assert.equal(eyesWet(tunnel, new Vec3(0, 1, 0)), true);
  const open = (p: Vec3): Block => block(p.y <= 2 ? "water" : "air");
  assert.equal(eyesWet(open, new Vec3(0, 1, 0)), false, "floating at the surface: the eyes over the water");
});
