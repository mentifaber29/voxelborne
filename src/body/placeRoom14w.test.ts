// 14w (placeRoom.ts): the room for a crafting table and the bed, never none (z14d-s4's snowy plain, 216.4 and 217.1 min).
import assert from "node:assert/strict";
import { test } from "node:test";
import { bedSpots, judgeBed, type BedState } from "./nightBed";
import { bedRoomKnobs, freeForPlacing, roomPlan, thinCover, type RoomBlock, type RoomLook } from "./placeRoom";

const HARD: Record<string, number | null> = { stone: 1.5, dirt: 0.5, grass_block: 0.6, snow_block: 0.2, sand: 0.5, gravel: 0.6, bedrock: null, water: 100, oak_log: 2, deepslate: 3, obsidian: 50 };
const FULL = /^(stone|dirt|grass_block|snow_block|sand|gravel|bedrock|oak_log|deepslate|obsidian|chest)$/;

/** A world of named cells; anything not named is air above y 0 and stone at y 0 and under (the ground's top at y 0). */
function world(cells: Record<string, string>, groundTop = 0): RoomLook {
  return (x, y, z) => {
    const name = cells[`${x},${y},${z}`] ?? (y <= groundTop ? "stone" : "air");
    const [n, layers] = name.split(":");
    const b: RoomBlock = { name: n, full: FULL.test(n), hardness: n === "air" || n === "snow" || n === "short_grass" ? 0 : HARD[n] ?? 0.5 };
    if (layers) b.layers = Number(layers);
    return b;
  };
}

test("14w: thin cover is room: a snow layer of one and the plants a placed block replaces; two layers of snow and the liquids not", () => {
  assert.equal(thinCover("snow", 1), true);
  assert.equal(thinCover("snow"), true, "no layers read: the game's natural snow, one");
  assert.equal(thinCover("snow", 2), false, "two layers the game keeps (only more snow goes in)");
  for (const n of ["short_grass", "tall_grass", "fern", "leaf_litter", "dead_bush", "short_dry_grass"]) assert.equal(thinCover(n), true, n);
  for (const n of ["water", "lava", "fire", "snow_block", "dirt", "air", "seagrass"]) assert.equal(thinCover(n), false, n);
  const snow = { name: "snow", getProperties: () => ({ layers: 1 }) };
  assert.equal(freeForPlacing(snow), true);
  assert.equal(freeForPlacing({ name: "snow", getProperties: () => ({ layers: 3 }) }), false);
  bedRoomKnobs.thin = false;
  try {
    assert.equal(freeForPlacing(snow), false, "the knob off: air only, the line");
    assert.equal(freeForPlacing({ name: "air" }), true);
  } finally {
    bedRoomKnobs.thin = true;
  }
});

test("14w: z14d-s4's snowy plain: every cell round the bot a snow layer on grass; the bed's spots there (the line: none)", () => {
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string; layers?: number } => {
    if (y <= 67) return { name: "grass_block", boundingBox: "block" };
    if (y === 68) return { name: "snow", boundingBox: "empty", layers: 1 };
    return { name: "air", boundingBox: "empty" };
  };
  const feet = { x: -12829, y: 68, z: -5733 };
  const spots = bedSpots(lookup, feet);
  assert.ok(spots.length >= 4, `spots on the snow: ${spots.length}`);
  assert.deepEqual(spots[0], { foot: { x: -12828, y: 68, z: -5733 }, head: { x: -12827, y: 68, z: -5733 } });
  bedRoomKnobs.thin = false;
  try {
    assert.equal(bedSpots(lookup, feet).length, 0, "the line: snow was no room for the bed");
  } finally {
    bedRoomKnobs.thin = true;
  }
});

test("14w: the table's room where nothing is free: a block cleared beside the feet, on solid ground, the cheapest side", () => {
  // The bot in a pit 2 deep (feet at y 1... the ground's top at 2): the wall cells beside the feet dirt, one side stone.
  const look = world({ "1,1,0": "stone", "-1,1,0": "dirt", "0,1,1": "dirt", "0,1,-1": "dirt" }, 2);
  // feet at y 1 with the cells at y 1 and 2 round it solid (the ground's top at 2), open over the head.
  const feet = { x: 0, y: 1, z: 0 };
  const lookHole: RoomLook = (x, y, z) => (x === 0 && z === 0 && y >= 1 ? { name: "air", full: false, hardness: 0 } : look(x, y, z));
  const plan = roomPlan(lookHole, feet, false, true);
  assert.ok(plan);
  assert.equal(plan.down, 0);
  assert.deepEqual(plan.cells, [{ x: -1, y: 1, z: 0 }], "the dirt side, cheaper than the stone");
  assert.deepEqual(plan.dig, [{ x: -1, y: 1, z: 0 }]);
  // No pickaxe: stone is not dug by hand; dirt is.
  assert.deepEqual(roomPlan(lookHole, feet, false, false)?.cells, [{ x: -1, y: 1, z: 0 }]);
  const allStone: RoomLook = (x, y, z) => (x === 0 && z === 0 && y >= 1 ? { name: "air", full: false, hardness: 0 } : { name: "stone", full: true, hardness: 1.5 });
  assert.equal(roomPlan(allStone, feet, false, false), null, "stone all round and no pickaxe: none (the owner's rule: never stone by hand)");
  assert.deepEqual(roomPlan(allStone, feet, false, true)?.cells, [{ x: 1, y: 1, z: 0 }], "with a pickaxe the stone");
});

test("14w: the bed's room in a pit: the two cells and the two over them cleared; nothing with water beside it, nothing falling in", () => {
  // The bot in a 1x1 well two deep (the ground's top at y 2, feet at y 1): the bed needs 4 digs on a side.
  const inWell = (cells: Record<string, string>): RoomLook => {
    const w = world(cells, 2);
    return (x, y, z) => (x === 0 && z === 0 && y >= 1 ? { name: "air", full: false, hardness: 0 } : w(x, y, z));
  };
  const feet = { x: 0, y: 1, z: 0 };
  const plan = roomPlan(inWell({}), feet, true, true);
  assert.ok(plan);
  assert.equal(plan.down, 0);
  assert.deepEqual(plan.cells, [{ x: 1, y: 1, z: 0 }, { x: 2, y: 1, z: 0 }]);
  assert.equal(plan.dig.length, 4);
  assert.deepEqual(plan.dig[0], { x: 1, y: 2, z: 0 }, "top down, near first");
  // Water beside the east side's head cell: that side is left, the next taken.
  const wet = roomPlan(inWell({ "3,1,0": "water" }), feet, true, true);
  assert.deepEqual(wet?.cells, [{ x: -1, y: 1, z: 0 }, { x: -2, y: 1, z: 0 }]);
  // Gravel over the east side's columns: it would fall in.
  const gravel = roomPlan(inWell({ "1,3,0": "gravel" }), feet, true, true);
  assert.deepEqual(gravel?.cells[0], { x: -1, y: 1, z: 0 });
  // A chest in the way is not dug.
  const chest = roomPlan(inWell({ "1,1,0": "chest" }), feet, true, true);
  assert.deepEqual(chest?.cells[0], { x: -1, y: 1, z: 0 });
  // The spawn's room refused: that side left.
  const refused = roomPlan(inWell({}), feet, true, true, (c) => c.x > 0);
  assert.deepEqual(refused?.cells[0], { x: -1, y: 1, z: 0 });
});

test("14w: the short hole: no room at the feet's level (a peak one wide), the floor dug one down and the room made from there", () => {
  // A one-wide peak: the bot on the top block at y 10 (feet at 11), air beside it at 11 and 10, the mountain's stone under 9.
  const look: RoomLook = (x, y, z) => {
    if (x === 0 && z === 0) return y <= 10 ? { name: "stone", full: true, hardness: 1.5 } : { name: "air", full: false, hardness: 0 };
    if (y <= 9) return { name: "stone", full: true, hardness: 1.5 };
    return { name: "air", full: false, hardness: 0 };
  };
  const feet = { x: 0, y: 11, z: 0 };
  // At the feet's level the cells beside stand over air (y 10 beside is air): no ground. One down, the room is in the stone.
  const plan = roomPlan(look, feet, false, true);
  assert.ok(plan, "a room by the short hole");
  assert.equal(plan.down, 1);
  assert.deepEqual(plan.cells, [{ x: 1, y: 10, z: 0 }]);
  assert.deepEqual(plan.dig, [], "the cell beside the hole's floor is air over the stone: the table goes there");
  const bed = roomPlan(look, feet, true, true);
  assert.equal(bed?.down, 1);
  assert.deepEqual(bed?.cells, [{ x: 1, y: 10, z: 0 }, { x: 2, y: 10, z: 0 }]);
  // A pillar's top (air all round down to the ground far below): no room; a block in open water: none.
  const pillar: RoomLook = (x, y, z) => (x === 0 && z === 0 && y <= 10 ? { name: "cobblestone", full: true, hardness: 2 } : y <= 0 ? { name: "stone", full: true, hardness: 1.5 } : { name: "air", full: false, hardness: 0 });
  assert.equal(roomPlan(pillar, feet, false, true), null);
  const island: RoomLook = (x, y, z) => (x === 0 && z === 0 && y <= 10 ? { name: "dirt", full: true, hardness: 0.5 } : y <= 10 ? { name: "water", full: false, hardness: 100 } : { name: "air", full: false, hardness: 0 });
  assert.equal(roomPlan(island, feet, false, true), null);
});

const bedState = (over: Partial<BedState> = {}): BedState => ({
  mode: "on",
  dimension: "overworld",
  time: 12600,
  thunder: false,
  surface: true,
  busy: true,
  calls: ["findStronghold"],
  free: true,
  fighting: false,
  caged: false,
  wet: false,
  riding: false,
  sleeping: false,
  now: 1000,
  quietUntil: 0,
  cutQuietUntil: 0,
  use: "makings",
  monstersNear: 0,
  ...over
});

test("14w: the bed first: it cuts into the stronghold search's walk at nightfall (z14d-s4: 5.7 min later, after the flights, on the line)", () => {
  const call = judgeBed(bedState());
  assert.ok(call);
  assert.equal(call.cut, true);
  assert.match(call.why, /cutting into the program's findStronghold/);
  assert.equal(judgeBed(bedState({ calls: ["findStronghold", "stripMine"] })), null, "with a call that is no walk, not");
  assert.equal(judgeBed(bedState({ monstersNear: 1 })), null, "the game's rule: no monster within 8");
  bedRoomKnobs.first = false;
  try {
    assert.equal(judgeBed(bedState()), null, "the knob off: the line (only a wait, a goTo, a collect)");
    assert.ok(judgeBed(bedState({ calls: ["goTo"] })));
  } finally {
    bedRoomKnobs.first = true;
  }
});

test("14w: a peaked ridge one wide (the owner's narrow ridge): no two cells in a row on ground beside the feet nor one down; two down they are", () => {
  // The ridge runs north-south, its top block at y -1 - |z| (the bot on the peak, feet at y 0), air east and west down to y -20.
  const look: RoomLook = (x, y, z) => (x === 0 && y <= -1 - Math.abs(z) && y > -20 ? { name: "dirt", full: true, hardness: 0.5 } : y <= -20 ? { name: "stone", full: true, hardness: 1.5 } : { name: "air", full: false, hardness: 0 });
  const feet = { x: 0, y: 0, z: 0 };
  const bed = roomPlan(look, feet, true, false);
  assert.ok(bed, "a room by a hole two down");
  assert.equal(bed.down, 2);
  assert.deepEqual(bed.cells, [{ x: 0, y: -2, z: 1 }, { x: 0, y: -2, z: 2 }]);
  assert.deepEqual(bed.dig, [{ x: 0, y: -2, z: 1 }], "the ridge's next step down dug; the one after it is the ground's own level");
  // The table: a free cell is there already one down beside the peak (placeNearby's own); the plan finds the cheapest too.
  assert.equal(roomPlan(look, feet, false, false)?.down, 1);
});

test("14w: a station's free cell in a passage one block wide is the way itself: the room digs into the wall beside instead", () => {
  // cook.itest's tunnel: one wide along x, two high, stone round it, the arena's floor under it.
  const look: RoomLook = (x, y, z) => {
    if (y < 0) return { name: "stone", full: true, hardness: 1.5 };
    if (z === 0 && y <= 1) return { name: "air", full: false, hardness: 0 };
    if (Math.abs(z) === 1 && y <= 2) return { name: "stone", full: true, hardness: 1.5 };
    if (z === 0 && y === 2) return { name: "stone", full: true, hardness: 1.5 };
    return { name: "air", full: false, hardness: 0 };
  };
  const plan = roomPlan(look, { x: 0, y: 0, z: 0 }, false, true);
  assert.ok(plan);
  assert.equal(plan.cells[0].x, 0, "not along the tunnel");
  assert.deepEqual(plan.dig, plan.cells, "a wall cell dug");
});
