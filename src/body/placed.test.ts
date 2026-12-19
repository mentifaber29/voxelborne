// The list of blocks the body placed, and what the cleanup after a fight takes from it (5l).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Bot } from "mineflayer";
import { EventEmitter } from "node:events";
import { CLEANUP_WITHIN, cellsUnderBox, cleanupPlan, columnsFromTheTop, forgetPlaced, groundUnder, holdsBackLiquid, notePlaced, pillarUnder, placedBlocks, placedKnobs, recordPlacements, type PlacedBlock, ownToDigBack, ownToTidy, siteTidy, tidyBuildSite, wayOut } from "./placed";
import { setReacting } from "./reacting";

/** A world: netherrack at y 63 and below, air above, plus the listed blocks. */
function world(blocks: Record<string, string>) {
  return (p: Vec3) => {
    const name = blocks[`${p.x},${p.y},${p.z}`] ?? (p.y <= 63 ? "netherrack" : "air");
    return { name, boundingBox: ["air", "lava", "water", "fire"].includes(name) ? "empty" : "block" };
  };
}

const entry = (x: number, y: number, z: number, by: string | null, more: Partial<PlacedBlock> = {}): PlacedBlock => ({ x, y, z, name: "cobblestone", dimension: "the_nether", at: 0, by, scaffold: false, ...more });

test("after a break-off: its eight walls are dug back nearest first; not the block under the feet, not the program's stand, not one holding back lava, nor one far off or gone (5l)", () => {
  // The bot at (0, 64, 0) walled in: four sides at the feet and at the head.
  const walls = [
    [1, 64, 0],
    [-1, 64, 0],
    [0, 64, 1],
    [0, 64, -1],
    [1, 65, 0],
    [-1, 65, 0],
    [0, 65, 1],
    [0, 65, -1]
  ];
  const blocks: Record<string, string> = {};
  for (const [x, y, z] of walls) blocks[`${x},${y},${z}`] = "cobblestone";
  // A block it bridged with under its feet, the program's own stand, one by lava, one far off, one already dug, one in the overworld.
  Object.assign(blocks, { "0,63,0": "cobblestone", "4,64,4": "cobblestone", "-3,64,0": "cobblestone", "-4,64,0": "lava", "20,64,0": "cobblestone", "3,64,0": "air", "0,64,3": "cobblestone" });
  const list = [
    ...walls.map(([x, y, z]) => entry(x, y, z, "break_off")),
    entry(0, 63, 0, "flee", { scaffold: true }),
    entry(4, 64, 4, null),
    entry(-3, 64, 0, "take_cover"),
    entry(20, 64, 0, "break_off"),
    entry(3, 64, 0, "break_off"),
    entry(0, 64, 3, "break_off", { dimension: "overworld" })
  ];
  const plan = cleanupPlan(list, world(blocks), new Vec3(0, 64, 0), cellsUnderBox({ x: 0.5, y: 64, z: 0.5 }), "the_nether");
  assert.equal(plan.length, 8, plan.map(String).join(" "));
  assert.deepEqual(
    plan.map((p) => `${p.x},${p.y},${p.z}`).sort(),
    walls.map(([x, y, z]) => `${x},${y},${z}`).sort(),
    "the eight walls and nothing else"
  );
  // Nearest first (from the middle of the feet's cell): the four at the feet's level, then the four at the head's.
  assert.ok(plan.slice(0, 4).every((p) => p.y === 64), "the feet level's four first");
  assert.ok(CLEANUP_WITHIN >= 4.5, "a block in reach from where it stands is within");
  // One it gave up on is skipped.
  assert.equal(cleanupPlan(list, world(blocks), new Vec3(0, 64, 0), cellsUnderBox({ x: 0.5, y: 64, z: 0.5 }), "the_nether", { skip: new Set(["1,64,0"]) }).length, 7);
  assert.ok(holdsBackLiquid(world(blocks), new Vec3(-3, 64, 0)));
});

test("standing on the edge of two blocks, both are kept; and the column under them (5l)", () => {
  const blocks = { "0,63,0": "cobblestone", "1,63,0": "cobblestone", "0,62,0": "cobblestone" };
  const list = [entry(0, 63, 0, "flee"), entry(1, 63, 0, "flee"), entry(0, 62, 0, "flee")];
  const under = cellsUnderBox({ x: 0.95, y: 64, z: 0.5 });
  assert.deepEqual(under.map((c) => `${c.x},${c.y},${c.z}`).sort(), ["0,63,0", "1,63,0"]);
  assert.deepEqual(cleanupPlan(list, world(blocks), new Vec3(0, 64, 0), under, "the_nether"), []);
});

test("the climb's pillar under the feet comes down from the top while each has a floor; the ground is found past the body's own blocks (5l)", () => {
  // A climb of three on netherrack: blocks at 64, 65, 66, the feet at 67.
  const blocks = { "0,64,0": "cobblestone", "0,65,0": "cobblestone", "0,66,0": "cobblestone" };
  const mine = new Set(["0,64,0", "0,65,0", "0,66,0"]);
  const isMine = (p: Vec3): boolean => mine.has(`${p.x},${p.y},${p.z}`);
  assert.deepEqual(
    pillarUnder(world(blocks), isMine, new Vec3(0, 67, 0)).map((p) => p.y),
    [66, 65, 64],
    "top down"
  );
  assert.equal(groundUnder(world(blocks), isMine, new Vec3(0, 67, 0)), 64, "the ground: the netherrack's top");
  assert.equal(groundUnder(world(blocks), () => false, new Vec3(0, 67, 0)), 67, "counted as ground when not the body's");
  // In the air over its pillar (a jump): the same ground.
  assert.equal(groundUnder(world(blocks), isMine, new Vec3(0, 68, 0)), 64);
  // A program's block in the column stops the way down there.
  const mixed = new Set(["0,66,0", "0,65,0"]);
  assert.deepEqual(pillarUnder(world(blocks), (p) => mixed.has(`${p.x},${p.y},${p.z}`), new Vec3(0, 67, 0)).map((p) => p.y), [66, 65]);
  // Lava beside a block of the pillar: not dug.
  assert.deepEqual(pillarUnder(world({ ...blocks, "1,65,0": "lava" }), isMine, new Vec3(0, 67, 0)).map((p) => p.y), [66]);
  // A pillar over a drop (air under its lowest): the lowest is not dug.
  const hanging = { "0,70,0": "cobblestone", "0,71,0": "cobblestone" };
  const hangingMine = new Set(["0,70,0", "0,71,0"]);
  assert.deepEqual(pillarUnder(world(hanging), (p) => hangingMine.has(`${p.x},${p.y},${p.z}`), new Vec3(0, 72, 0)).map((p) => p.y), [71]);
});

test("the list: a block placed again replaces its entry, a dug one goes, the oldest go past 400 (5l)", () => {
  const bot = {} as Bot;
  notePlaced(bot, entry(1, 64, 0, "break_off"));
  notePlaced(bot, entry(1, 64, 0, "climb_away"));
  assert.equal(placedBlocks(bot).length, 1);
  assert.equal(placedBlocks(bot)[0].by, "climb_away");
  forgetPlaced(bot, { x: 1, y: 64, z: 0 });
  assert.equal(placedBlocks(bot).length, 0);
  for (let i = 0; i < 450; i++) notePlaced(bot, entry(i, 64, 0, "flee"));
  assert.equal(placedBlocks(bot).length, 400);
  assert.equal(placedBlocks(bot)[0].x, 50);
});

test("the recorder: a placement under a reaction is listed with it, one by the program with none; a listed block that changes leaves the list (5l)", async () => {
  const world = new Map<string, string>();
  const bot = Object.assign(new EventEmitter(), {
    heldItem: { name: "cobblestone" },
    game: { dimension: "minecraft:the_nether" },
    blockAt: (p: Vec3) => ({ name: world.get(`${p.x},${p.y},${p.z}`) ?? "air", position: p }),
    _genericPlace: async (reference: { position: Vec3 }, face: Vec3) => {
      const dest = reference.position.plus(face);
      world.set(`${dest.x},${dest.y},${dest.z}`, "cobblestone");
    }
  }) as unknown as Bot & { _genericPlace(reference: { position: Vec3 }, face: Vec3): Promise<void> };
  recordPlacements(bot);
  setReacting(bot, "break_off", 64);
  await bot._genericPlace({ position: new Vec3(1, 63, 0) }, new Vec3(0, 1, 0));
  setReacting(bot, null);
  await bot._genericPlace({ position: new Vec3(5, 63, 0) }, new Vec3(0, 1, 0));
  assert.deepEqual(
    placedBlocks(bot).map((e) => [e.x, e.y, e.z, e.by, e.dimension]),
    [
      [1, 64, 0, "break_off", "the_nether"],
      [5, 64, 0, null, "the_nether"]
    ]
  );
  // The same block reported again stays; dug (air) or filled over with something else, it goes.
  (bot as unknown as EventEmitter).emit("blockUpdate", null, { position: new Vec3(1, 64, 0), name: "cobblestone" });
  assert.equal(placedBlocks(bot).length, 2);
  (bot as unknown as EventEmitter).emit("blockUpdate", null, { position: new Vec3(1, 64, 0), name: "air" });
  (bot as unknown as EventEmitter).emit("blockUpdate", null, { position: new Vec3(5, 64, 0), name: "stone" });
  assert.equal(placedBlocks(bot).length, 0);
});

test("w16: on a building site a program's helper blocks are the body's to take down too; elsewhere only a reaction's", () => {
  const bot = {} as never;
  const tower = entry(3, 64, 0, null, { scaffold: true, helper: true, dimension: "overworld", name: "dirt" });
  const step = entry(4, 64, 0, null, { helper: true, dimension: "overworld", name: "dirt" });
  const chest = entry(5, 64, 0, null, { dimension: "overworld", name: "chest" });
  const cover = entry(6, 64, 0, "break_off", { dimension: "overworld" });
  assert.deepEqual([tower, step, chest, cover].map((e) => ownToTidy(bot, e)), [false, false, false, true], "a survival task: a program's blocks are the model's");
  tidyBuildSite(bot, true);
  try {
    assert.equal(siteTidy(bot), true);
    assert.deepEqual([tower, step, chest, cover].map((e) => ownToTidy(bot, e)), [true, true, false, true], "the walk's tower and a pillar's step; never what mc.place set");
    const blocks: Record<string, string> = { "3,64,0": "dirt", "4,64,0": "dirt", "5,64,0": "chest", "6,64,0": "cobblestone" };
    const plan = cleanupPlan([tower, step, chest, cover], world(blocks), new Vec3(0, 64, 0), cellsUnderBox({ x: 0.5, y: 64, z: 0.5 }), "overworld", { within: 24, own: (e) => ownToTidy(bot, e) });
    assert.deepEqual(plan.map((p) => p.x), [3, 4, 6], "nearest first, the chest left");
  } finally {
    tidyBuildSite(bot, false);
  }
  assert.equal(siteTidy(bot), false);
});

test("ct35: on a building site a helper tower comes down from its top, so that nothing is left hanging; a fight's walls as before", () => {
  const bot = {} as never;
  // A tower of dirt six high, two blocks east of the bot, and a bridge block beside it: the walk's own.
  const tower = [64, 65, 66, 67, 68, 69].map((y) => entry(2, y, 0, null, { scaffold: true, helper: true, dimension: "overworld", name: "dirt" }));
  const bridge = entry(3, 64, 0, null, { scaffold: true, helper: true, dimension: "overworld", name: "dirt" });
  const blocks: Record<string, string> = Object.fromEntries([...tower, bridge].map((e) => [`${e.x},${e.y},${e.z}`, "dirt"]));
  tidyBuildSite(bot, true);
  try {
    const args = [[...tower, bridge], world(blocks), new Vec3(0, 64, 0), cellsUnderBox({ x: 0.5, y: 64, z: 0.5 }), "overworld"] as const;
    const before = cleanupPlan(...args, { within: 24, own: (e) => ownToTidy(bot, e) });
    assert.deepEqual([before[0]!.y, before.length], [64, 7], "nearest first: the tower's foot, and what is out of reach above stays");
    const plan = cleanupPlan(...args, { within: 24, own: (e) => ownToTidy(bot, e), topFirst: true });
    assert.equal(plan.length, 7, "every block of it, as before");
    assert.deepEqual(plan.filter((p) => p.x === 2).map((p) => p.y), [69, 68, 67, 66, 65, 64], "the tower from its top");
    assert.deepEqual([plan[0]!.x, plan[0]!.y], [2, 69]);
    // The top given up on (the skip list): the rest still comes down, the next one first.
    const skipped = cleanupPlan(...args, { within: 24, own: (e) => ownToTidy(bot, e), topFirst: true, skip: new Set(["2,69,0"]) });
    assert.deepEqual(skipped.filter((p) => p.x === 2).map((p) => p.y), [68, 67, 66, 65, 64]);
  } finally {
    tidyBuildSite(bot, false);
  }
  // The order alone: each column's cells keep their places in the plan.
  const mixed = [new Vec3(1, 64, 0), new Vec3(5, 64, 0), new Vec3(1, 65, 0), new Vec3(5, 66, 0), new Vec3(1, 66, 0)];
  assert.deepEqual(columnsFromTheTop(mixed).map((p) => `${p.x},${p.y}`), ["1,66", "5,66", "1,65", "5,64", "1,64"]);
});

test("hole1: the blocks of the climb out from below ground are the way out, never taken down (Dieter, 2026-12-08: dig_out up, clean_up dug its step, down again, every 20 s)", () => {
  const bot = {} as never;
  // The climb's step as the recorder lists it: by the reaction, and a helper (the pathfinder's own, or a pillar's step).
  const step = entry(175, 53, 82, "dig_out", { scaffold: true, helper: true, dimension: "overworld", name: "dirt" });
  const column = entry(175, 54, 81, "dig_out", { helper: true, dimension: "overworld", name: "dirt" });
  const cover = entry(176, 53, 82, "break_off", { dimension: "overworld" });
  const tower = entry(177, 53, 82, null, { scaffold: true, helper: true, dimension: "overworld", name: "dirt" });
  assert.deepEqual([step, column, cover, tower].map(wayOut), [true, true, false, false]);
  assert.deepEqual([step, column, cover, tower].map((e) => ownToTidy(bot, e)), [false, false, true, false], "no pillar of the climb comes down under the feet");
  assert.deepEqual([step, column, cover, tower].map((e) => ownToDigBack(bot, e)), [false, false, true, false]);
  tidyBuildSite(bot, true);
  try {
    assert.deepEqual([step, column, cover, tower].map((e) => ownToTidy(bot, e)), [false, false, true, true], "on a building site too: a program's tower goes, the climb's blocks stay");
    assert.deepEqual([step, column, cover, tower].map((e) => ownToDigBack(bot, e)), [false, false, true, true]);
    const blocks: Record<string, string> = { "175,53,82": "dirt", "175,54,81": "dirt", "176,53,82": "cobblestone", "177,53,82": "dirt" };
    const plan = cleanupPlan([step, column, cover, tower], world(blocks), new Vec3(175, 60, 83), cellsUnderBox({ x: 175.5, y: 60, z: 83.4 }), "overworld", { within: 24, own: (e) => ownToDigBack(bot, e) });
    assert.deepEqual(plan.map((p) => p.x), [176, 177], "the plan from where Dieter stood at y 60: nothing of the climb in it");
    placedKnobs.wayOutKept = false;
    assert.deepEqual([step, column].map((e) => ownToDigBack(bot, e)), [true, true], "the knob off: the line before");
    assert.deepEqual([step, column].map((e) => ownToTidy(bot, e)), [true, true]);
  } finally {
    placedKnobs.wayOutKept = true;
    tidyBuildSite(bot, false);
  }
});
