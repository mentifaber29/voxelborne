// w14: the digging tools a build takes from a chest (supply.ts toolsToTake). The taking itself needs a
// server (supply.itest.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { keepClear } from "../body/keepClear";
import { Supply, isFurniture, roomFor, stacksOf, supplyKnobs, toolsToTake } from "./supply";

test("a builder with no tools takes a shovel, a pickaxe and an axe from the chest, the best of each kind", () => {
  const chest = { stone_shovel: 6, wooden_shovel: 1, stone_pickaxe: 10, iron_pickaxe: 1, stone_axe: 10, cobblestone: 64, stone_sword: 5 };
  assert.deepEqual(toolsToTake([], chest), { stone_shovel: 1, iron_pickaxe: 1, stone_axe: 1 });
});

test("only the kinds it lacks: a pickaxe is no axe, and one carried is enough", () => {
  const chest = { stone_shovel: 6, stone_pickaxe: 10, stone_axe: 10 };
  assert.deepEqual(toolsToTake(["wooden_pickaxe", "dirt"], chest), { stone_shovel: 1, stone_axe: 1 }, "a pickaxe carried, though a worse one");
  assert.deepEqual(toolsToTake(["stone_pickaxe"], { stone_pickaxe: 3 }), {}, "no axe in the chest: the pickaxe there is none");
  assert.deepEqual(toolsToTake(["stone_shovel", "stone_pickaxe", "stone_axe"], chest), {});
});

test("a chest without tools gives none, and an emptied stack is not there", () => {
  assert.deepEqual(toolsToTake([], { cobblestone: 64, birch_planks: 32 }), {});
  assert.deepEqual(toolsToTake([], { stone_shovel: 0, stone_axe: 2 }), { stone_axe: 1 });
});

// ct24: the castle town of 2026-12-01. A church of 1,811 blocks: its builder's inventory was full after
// the site's chests, and the chest loop walked on to every chest it knew of, a hundred blocks off.
test("with the inventory full nothing of the bill fits, and no further chest is walked to", () => {
  const stack = (): number => 64;
  assert.equal(roomFor({ stone_bricks: 400 }, { stone_bricks: 640 }, stack, 0), false, "whole stacks carried, no slot free");
  assert.equal(roomFor({ stone_bricks: 400 }, { stone_bricks: 650 }, stack, 0), true, "a stack carried has room");
  assert.equal(roomFor({ stone_bricks: 400 }, {}, stack, 2), true, "a free slot");
  assert.equal(roomFor({ stone_bricks: 400 }, {}, stack, -1), false, "the slots kept for drops are not room");
  assert.equal(roomFor({}, {}, stack, 5), false, "nothing needed");
  assert.equal(roomFor({ oak_door: 3 }, { oak_door: 16 }, () => 16, 0), false);
});

test("the stacks spoils take: the chests read so far have the room or the next one is read", () => {
  assert.equal(stacksOf({ dirt: 65, egg: 1 }, (item) => (item === "egg" ? 16 : 64)), 3);
  assert.equal(stacksOf({}, () => 64), 0);
});

test("ct43: two chests in a row out of reach, and no further chest is walked to for a while", async () => {
  // The castle town of 2026-12-02: a builder that could get nowhere tried 14 chests before its build and again after it.
  const chests = [1, 2, 3, 4, 5].map((i) => new Vec3(400 + i, 68, -1056));
  const bot = {
    entity: { position: new Vec3(426, 67, -1037) },
    registry: { blocksByName: { chest: { id: 1 }, barrel: { id: 2 } }, itemsByName: {} },
    findBlocks: () => chests,
    inventory: { items: () => [{ name: "cobblestone", count: 640 }], emptySlotCount: () => 0 },
    blockAt: () => null
  };
  const events: Array<Record<string, unknown>> = [];
  const supply = new Supply(bot as never, { log: (e) => events.push(e) });
  const ctx = { bot, signal: new AbortController().signal } as never;
  await supply.storeSpoils(ctx, {}, []);
  await supply.storeSpoils(ctx, {}, []);
  assert.equal(events.filter((e) => e.type === "supply_unread").length, 2, "two tried, then none: not five, and not again at once");
  assert.equal(events.filter((e) => e.type === "supply_no_walks").length, 1);
});

test("ct45: a barrel inside a planned building's box is furniture: the supply walks to the chest beside the site, not to it", async () => {
  // town3-s7: the gardener's house (388..397, 66..74, -1043..-1034) stood with five barrels in it,
  // and each one was walked to as a store by every build near.
  const house = new Vec3(396, 68, -1037);
  const loft = new Vec3(392, 71, -1036);
  const store = new Vec3(382, 69, -1042);
  keepClear("plan_ct45", [{ name: "gardener-house", min: { x: 388, z: -1043 }, max: { x: 397, z: -1034 }, guard: { minY: 66, maxY: 74 } }]);
  try {
    assert.equal(isFurniture(house), true);
    assert.equal(isFurniture(loft), true);
    assert.equal(isFurniture(store), false, "beside the house");
    assert.equal(isFurniture(new Vec3(396, 75, -1037)), false, "over its roof");
    const bot = {
      entity: { position: new Vec3(390, 67, -1046) },
      registry: { blocksByName: { chest: { id: 1 }, barrel: { id: 2 } }, itemsByName: {} },
      findBlocks: () => [house, loft, store],
      inventory: { items: () => [{ name: "cobblestone", count: 640 }], emptySlotCount: () => 0 },
      blockAt: () => null
    };
    const events: Array<Record<string, unknown>> = [];
    const supply = new Supply(bot as never, { log: (e) => events.push(e) });
    const ctx = { bot, signal: new AbortController().signal } as never;
    await supply.storeSpoils(ctx, {}, []);
    assert.deepEqual(events.filter((e) => e.type === "supply_unread").map((e) => e.chest), ["382,69,-1042"], "only the chest beside the site is tried");
    // A place the model named is its owner's word, inside a building too.
    const named = new Supply(bot as never, { log: (e) => events.push(e) });
    named.addPlace(house);
    events.length = 0;
    await named.storeSpoils(ctx, {}, []);
    assert.equal(events.filter((e) => e.type === "supply_unread").length, 2, "tried until two in a row were out of reach (ct43)");
    assert.ok(events.some((e) => e.type === "supply_unread" && e.chest === "396,68,-1037"), "the barrel that was named among them");
    assert.ok(!events.some((e) => e.chest === "392,71,-1036"), "ct47: not the house's other barrel, five blocks from the one named");
    // ct47, town4-s7: the district's middle named, as a builder's task names it: no barrel of a house near it is a store for that.
    const middle = new Supply(bot as never, { log: (e) => events.push(e) });
    middle.addPlace(new Vec3(390, 67, -1046));
    events.length = 0;
    await middle.storeSpoils(ctx, {}, []);
    assert.deepEqual(events.filter((e) => e.type === "supply_unread").map((e) => e.chest), ["382,69,-1042"], "only the chest beside the site");
  } finally {
    keepClear("plan_ct45", []);
  }
});

test("store1: a chest under a full block is no store: not walked to, said once; the open chest beside the site is", async () => {
  // The beach village of 2026-12-08: the buried treasure at (153, 59, 41) under the beach's sand, 20 blocks from the site.
  const buried = new Vec3(153, 59, 41);
  const store = new Vec3(138, 64, 27);
  const full = { name: "sand", boundingBox: "block", transparent: false, shapes: [[0, 0, 0, 1, 1, 1]] };
  const chest = { name: "chest", boundingBox: "block", shapes: [[0.0625, 0, 0.0625, 0.9375, 0.875, 0.9375]], getProperties: () => ({ type: "single", facing: "north" }) };
  const bot = {
    entity: { position: new Vec3(151, 63, 43) },
    registry: { blocksByName: { chest: { id: 1 }, barrel: { id: 2 } }, itemsByName: {} },
    findBlocks: () => [buried, store],
    inventory: { items: () => [{ name: "cobblestone", count: 640 }], emptySlotCount: () => 0 },
    blockAt: (p: Vec3) => (p.equals(buried) || p.equals(store) ? chest : p.equals(buried.offset(0, 1, 0)) ? full : null)
  };
  const events: Array<Record<string, unknown>> = [];
  const supply = new Supply(bot as never, { log: (e) => events.push(e) });
  const ctx = { bot, signal: new AbortController().signal } as never;
  await supply.storeSpoils(ctx, {}, []);
  await supply.storeSpoils(ctx, {}, []);
  assert.deepEqual(events.filter((e) => e.type === "supply_shut"), [{ type: "supply_shut", chest: "153,59,41", by: "sand", at: "153,60,41" }], "said once");
  assert.deepEqual(events.filter((e) => e.type === "supply_unread").map((e) => e.chest), ["138,64,27"], "only the open chest is tried");
  // A place the model names does not open it either.
  const named = new Supply(bot as never, { log: (e) => events.push(e) });
  named.addPlace(buried);
  events.length = 0;
  await named.storeSpoils(ctx, {}, []);
  assert.ok(!events.some((e) => e.type === "supply_unread" && e.chest === "153,59,41"));
  // The knob off: the line before, the buried chest is the nearest and walked to first.
  supplyKnobs.shutChests = false;
  try {
    const line = new Supply(bot as never, { log: (e) => events.push(e) });
    events.length = 0;
    await line.storeSpoils(ctx, {}, []);
    assert.equal(events.filter((e) => e.type === "supply_unread")[0]?.chest, "153,59,41");
    assert.equal(events.filter((e) => e.type === "supply_shut").length, 0);
  } finally {
    supplyKnobs.shutChests = true;
  }
});
